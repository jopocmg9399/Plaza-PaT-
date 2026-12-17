import { Store, Product, Category, Promotion } from '../types';
import {
  calculateWholesaleUnitPrice,
  calculateWholesaleSavingsSummary,
  getEffectiveWholesaleTiersForPackaging,
  getUnitsPerPackaging,
  roundToExactCurrency,
  auditCatalogProductsPricing
} from './wholesalePricing';
import { getProductActivePromotion, calculateProductPriceWithPromo } from './promotionEngine';
import { sanitizeDemoProductData } from './productImageSanitizer';

export interface PublicWholesaleTierSummary {
  minPackages: number;
  equivalentUnits: number;
  pricePerUnit: number;
  pricePerPackage: number;
  unitDiscount: number;
  totalSavings: number;
  savingsPercent: number;
}

export interface PublicPackagingOptionSummary {
  id: string;
  name: string;
  unitsPerPackage: number;
  unitPriceForOnePackage: number;
  pricePerPackage: number;
  wholesaleTiers: PublicWholesaleTierSummary[];
}

export interface PublicAgentProduct {
  id: string;
  sku: string;
  name: string;
  description: string;
  category: string;
  brand?: string;
  weightContent?: string;
  price: number;
  regularPrice: number;
  currency: string;
  stock: number;
  availability: 'InStock' | 'OutOfStock';
  image?: string;
  url: string;
  catalogUrl: string;
  promotion?: {
    label: string;
    discountedUnitPrice: number;
    originalUnitPrice: number;
    note?: string;
  };
  unitWholesaleTiers: PublicWholesaleTierSummary[];
  packagingOptions: PublicPackagingOptionSummary[];
}

export interface PublicAgentStoreSummary {
  id: string;
  name: string;
  slug: string;
  description: string;
  url: string;
  agentFeedJsonUrl: string;
  agentFeedMarkdownUrl: string;
  location: {
    province: string;
    municipality: string;
    locality: string;
    address: string;
    coordinates?: { lat: number; lng: number };
  };
  currencies: string[];
  mainCurrency: string;
  exchangeRates?: Record<string, number>;
  paymentMethods: string[];
  whatsappNumber?: string;
  phone?: string;
  delivery: {
    enabled: boolean;
    places?: string;
    baseFee?: number;
    feePerKm?: number;
    freeThreshold?: number;
  };
  rating?: number;
  reviewCount?: number;
  verified: boolean;
  productCount?: number;
}

/**
 * Sanitiza estrictamente un producto eliminando TODO dato interno/financiero confidencial:
 * costos de adquisición, márgenes protegidos, fletes prorrateados, proveedores y márgenes de ofertas.
 */
export function sanitizePublicAgentProduct<T extends Partial<Product>>(product: T): T {
  if (!product) return product;
  const clone = sanitizeDemoProductData({ ...product } as Product) as any;

  delete clone.cost;
  delete clone.baseCost;
  delete clone.proratedFreight;
  delete clone.consignmentAgreedCost;
  delete clone.consignmentPaidUnits;
  delete clone.consignmentSoldUnits;
  delete clone.supplierId;
  delete clone.supplierName;
  delete clone.lotNumber;
  delete clone.protectedMargin;
  delete clone.minProfitMargin;
  delete clone.targetProfitMargin;
  delete clone.customMarginEnabled;
  delete clone.marginCalculationMode;
  delete clone.discountStepAmount;
  delete clone.minDiscountStepPercent;

  if (clone.specialOffer && typeof clone.specialOffer === 'object') {
    const { offerMarginPercent: _omp, ...publicOffer } = clone.specialOffer;
    clone.specialOffer = publicOffer;
  }

  if (Array.isArray(clone.packagingOptions)) {
    clone.packagingOptions = clone.packagingOptions.map((pack: any) => {
      const { targetProfitMargin: _pm, margin: _m, profitPerPackage: _ppp, ...safePack } = pack || {};
      return safePack;
    });
  }

  if (Array.isArray(clone.wholesaleTiers)) {
    clone.wholesaleTiers = clone.wholesaleTiers.map((tier: any) => {
      const { margin: _tm, profitPerUnit: _tppu, ...safeTier } = tier || {};
      return safeTier;
    });
  }

  return clone as T;
}

function cleanBaseUrl(baseUrl?: string): string {
  if (!baseUrl) return '';
  return baseUrl.replace(/\/+$/, '');
}

function resolveAbsoluteImage(img: string | undefined | null, baseUrl: string): string | undefined {
  if (!img || typeof img !== 'string') return undefined;
  const trimmed = img.trim();
  if (!trimmed || trimmed === 'undefined' || trimmed === 'null') return undefined;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('/') && baseUrl) return `${baseUrl}${trimmed}`;
  return trimmed;
}

export function buildAgentStoreSummary(
  store: Store,
  baseUrl: string = '',
  productCount?: number
): PublicAgentStoreSummary {
  const origin = cleanBaseUrl(baseUrl);
  const slug = store.slug || store.id;
  const s = store.settings || ({} as Store['settings']);
  const currencies = Array.isArray(s.enabledCurrencies) && s.enabledCurrencies.length > 0
    ? s.enabledCurrencies
    : [s.mainCurrency || 'CUP'];

  return {
    id: store.id,
    name: store.name || s.name || 'Tienda PaTí',
    slug,
    description: store.description || s.description || 'Catálogo local en PaTí Plaza Digital',
    url: `${origin}/store/${encodeURIComponent(slug)}`,
    agentFeedJsonUrl: `${origin}/api/ai/stores/${encodeURIComponent(slug)}?format=json`,
    agentFeedMarkdownUrl: `${origin}/api/ai/stores/${encodeURIComponent(slug)}?format=markdown`,
    location: {
      province: store.location?.province || '',
      municipality: store.location?.municipality || '',
      locality: store.location?.locality || '',
      address: store.location?.address || s.address || '',
      ...(store.location?.coordinates ? { coordinates: store.location.coordinates } : {})
    },
    currencies,
    mainCurrency: s.mainCurrency || currencies[0] || 'CUP',
    exchangeRates: s.exchangeRates || { CUP: 1, MLC: 320, USD: 330 },
    paymentMethods: Array.isArray(s.activePaymentMethods) && s.activePaymentMethods.length > 0
      ? s.activePaymentMethods
      : ['cash', 'transfer'],
    whatsappNumber: s.whatsappNumber || store.ownerPhone || undefined,
    phone: s.phone || store.ownerPhone || undefined,
    delivery: {
      enabled: s.homeDeliveryEnabled !== false,
      places: s.homeDeliveryPlaces || undefined,
      baseFee: s.homeDeliveryBasePrice ?? s.deliveryFee,
      feePerKm: s.homeDeliveryPricePerKm ?? s.deliveryFeePerKm,
      freeThreshold: s.freeDeliveryThreshold
    },
    rating: store.rating,
    reviewCount: store.reviewCount,
    verified: Boolean(store.isVerified),
    ...(typeof productCount === 'number' ? { productCount } : {})
  };
}

export function buildAgentProductOffer(
  rawProduct: Product,
  store: Pick<Store, 'id' | 'slug' | 'settings'>,
  baseUrl: string = '',
  promotions?: Promotion[]
): PublicAgentProduct {
  const product = sanitizePublicAgentProduct(rawProduct);
  const origin = cleanBaseUrl(baseUrl);
  const slug = store.slug || store.id;
  const activePromo = getProductActivePromotion(product as Product, promotions);
  const promoCalc = calculateProductPriceWithPromo(product as Product, activePromo, 1, store.settings);

  const regularPrice = roundToExactCurrency(
    product.ceilingPrice && product.ceilingPrice > (product.price || 0)
      ? product.ceilingPrice
      : product.price || 0
  );
  const effectiveBasePrice = roundToExactCurrency(
    promoCalc.hasPromo && promoCalc.discountedPrice > 0 && promoCalc.discountedPrice < (product.price || 0)
      ? promoCalc.discountedPrice
      : product.price || 0
  );

  const unitTiers = getEffectiveWholesaleTiersForPackaging(
    product,
    null,
    product.packagingOptions
  ).map((t) => {
    const sav = calculateWholesaleSavingsSummary(effectiveBasePrice, t.pricePerUnit, t.equivalentUnits);
    return {
      minPackages: t.minPackages,
      equivalentUnits: t.equivalentUnits,
      pricePerUnit: t.pricePerUnit,
      pricePerPackage: t.pricePerPackage,
      unitDiscount: sav.unitDiscount,
      totalSavings: sav.totalSavings,
      savingsPercent: t.savingsPercent
    };
  });

  const activePackaging = (product.packagingOptions || []).filter((o) => o && o.active !== false);
  const packagingOptions: PublicPackagingOptionSummary[] = activePackaging.map((opt) => {
    const units = getUnitsPerPackaging(opt, product.packagingOptions);
    const singleCalc = calculateWholesaleUnitPrice(
      product,
      opt,
      1,
      promoCalc.hasPromo ? promoCalc.discountedPrice : undefined,
      product.packagingOptions
    );
    const tiers = getEffectiveWholesaleTiersForPackaging(
      product,
      opt,
      product.packagingOptions
    ).map((t) => {
      const sav = calculateWholesaleSavingsSummary(effectiveBasePrice, t.pricePerUnit, t.equivalentUnits);
      return {
        minPackages: t.minPackages,
        equivalentUnits: t.equivalentUnits,
        pricePerUnit: t.pricePerUnit,
        pricePerPackage: t.pricePerPackage,
        unitDiscount: sav.unitDiscount,
        totalSavings: sav.totalSavings,
        savingsPercent: t.savingsPercent
      };
    });

    return {
      id: opt.id,
      name: opt.name,
      unitsPerPackage: units,
      unitPriceForOnePackage: singleCalc.unitPrice,
      pricePerPackage: singleCalc.packPrice,
      wholesaleTiers: tiers
    };
  });

  const stockNum = Math.max(0, Number(product.stock) || 0);

  return {
    id: product.id,
    sku: product.sku || product.id,
    name: product.name,
    description: product.description || '',
    category: product.category || 'General',
    ...(product.brand ? { brand: product.brand } : {}),
    ...(product.weightContent ? { weightContent: product.weightContent } : {}),
    price: effectiveBasePrice,
    regularPrice,
    currency: product.currency || store.settings?.mainCurrency || 'CUP',
    stock: stockNum,
    availability: stockNum > 0 ? 'InStock' : 'OutOfStock',
    image: resolveAbsoluteImage(product.image || product.imageUrl, origin),
    url: `${origin}/store/${encodeURIComponent(slug)}/product/${encodeURIComponent(product.id)}`,
    catalogUrl: `${origin}/store/${encodeURIComponent(slug)}#product-${encodeURIComponent(product.id)}`,
    ...(promoCalc.hasPromo
      ? {
          promotion: {
            label: promoCalc.badgeLabel || promoCalc.promoName || 'Oferta',
            discountedUnitPrice: effectiveBasePrice,
            originalUnitPrice: regularPrice,
            note: promoCalc.bonusText
          }
        }
      : {}),
    unitWholesaleTiers: unitTiers,
    packagingOptions
  };
}

/**
 * Construye el grafo completo Schema.org JSON-LD (Store + ItemList + Product + Offer + UnitPriceSpecification)
 * apto para buscadores, LLM crawlers y navegadores agénticos.
 */
export function buildStoreSchemaOrgGraph(
  store: Store,
  products: Product[],
  baseUrl: string = '',
  options?: {
    promotions?: Promotion[];
    ratingAverage?: number;
    ratingCount?: number;
    limitItems?: number;
  }
): Record<string, any> {
  const origin = cleanBaseUrl(baseUrl);
  const slug = store.slug || store.id;
  const storeUrl = `${origin}/store/${encodeURIComponent(slug)}`;
  const summary = buildAgentStoreSummary(store, origin, products.length);
  const maxItems = options?.limitItems ?? 80;
  const auditedProducts = auditCatalogProductsPricing(products).sanitizedProducts;
  const serializedProducts = auditedProducts
    .filter((p) => p && p.active !== false)
    .slice(0, maxItems)
    .map((p) => buildAgentProductOffer(p, store, origin, options?.promotions));

  const paymentAccepted = summary.paymentMethods
    .map((m) =>
      m === 'cash'
        ? 'Efectivo contra entrega'
        : m === 'transfer'
        ? 'Transfermóvil / EnZona'
        : m === 'zelle'
        ? 'Zelle'
        : m
    )
    .join(', ');

  const storeNode: Record<string, any> = {
    '@type': 'Store',
    '@id': `${storeUrl}#store`,
    name: summary.name,
    description: summary.description,
    url: storeUrl,
    image: resolveAbsoluteImage(store.logo || store.settings?.logo, origin),
    telephone: summary.phone || summary.whatsappNumber || undefined,
    currenciesAccepted: summary.currencies.join(', '),
    paymentAccepted,
    address: {
      '@type': 'PostalAddress',
      streetAddress: summary.location.address || undefined,
      addressLocality: summary.location.municipality || summary.location.locality || undefined,
      addressRegion: summary.location.province || undefined,
      addressCountry: 'CU'
    },
    areaServed: [summary.location.municipality, summary.location.province, 'Cuba']
      .filter(Boolean)
      .join(', '),
    potentialAction: {
      '@type': 'SearchAction',
      target: `${origin}/api/ai/stores/${encodeURIComponent(slug)}?q={search_term_string}`,
      'query-input': 'required name=search_term_string'
    }
  };

  if ((options?.ratingCount ?? summary.reviewCount ?? 0) > 0) {
    storeNode.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number((options?.ratingAverage ?? summary.rating ?? 5).toFixed(1)),
      reviewCount: options?.ratingCount ?? summary.reviewCount ?? 1
    };
  }

  const itemListNode = {
    '@type': 'ItemList',
    '@id': `${storeUrl}#catalog`,
    name: `Catálogo de ${summary.name}`,
    numberOfItems: serializedProducts.length,
    itemListElement: serializedProducts.map((p, index) => {
      const priceSpecifications: any[] = [
        {
          '@type': 'UnitPriceSpecification',
          price: p.price,
          priceCurrency: p.currency,
          unitText: 'Unidad'
        }
      ];

      for (const tier of p.unitWholesaleTiers) {
        priceSpecifications.push({
          '@type': 'UnitPriceSpecification',
          price: tier.pricePerUnit,
          priceCurrency: p.currency,
          unitText: `Mayoreo (${tier.equivalentUnits}+ unidades)`,
          eligibleQuantity: {
            '@type': 'QuantitativeValue',
            minValue: tier.equivalentUnits,
            unitCode: 'C62'
          }
        });
      }

      for (const pack of p.packagingOptions) {
        priceSpecifications.push({
          '@type': 'UnitPriceSpecification',
          price: pack.pricePerPackage,
          priceCurrency: p.currency,
          unitText: `${pack.name} (${pack.unitsPerPackage} unidades)`,
          eligibleQuantity: {
            '@type': 'QuantitativeValue',
            minValue: pack.unitsPerPackage,
            unitCode: 'C62'
          }
        });
      }

      return {
        '@type': 'ListItem',
        position: index + 1,
        url: p.url,
        item: {
          '@type': 'Product',
          '@id': `${p.url}#product`,
          sku: p.sku,
          name: p.name,
          description: p.description || `${p.name} disponible en ${summary.name}`,
          category: p.category,
          ...(p.brand ? { brand: { '@type': 'Brand', name: p.brand } } : {}),
          ...(p.image ? { image: p.image } : {}),
          url: p.url,
          offers: {
            '@type': 'Offer',
            url: p.url,
            price: p.price,
            priceCurrency: p.currency,
            availability:
              p.availability === 'InStock'
                ? 'https://schema.org/InStock'
                : 'https://schema.org/OutOfStock',
            inventoryLevel: {
              '@type': 'QuantitativeValue',
              value: p.stock
            },
            priceSpecification: priceSpecifications,
            seller: {
              '@id': `${storeUrl}#store`
            }
          }
        }
      };
    })
  };

  return {
    '@context': 'https://schema.org',
    '@graph': [storeNode, itemListNode]
  };
}

export function buildStoreAgentJson(
  store: Store,
  products: Product[],
  baseUrl: string = '',
  categories?: Category[],
  promotions?: Promotion[]
) {
  const origin = cleanBaseUrl(baseUrl);
  const storeSummary = buildAgentStoreSummary(store, origin, products.length);
  const activeProducts = products
    .filter((p) => p && p.active !== false)
    .map((p) => buildAgentProductOffer(p, store, origin, promotions));

  return {
    protocol: 'pati-agent-commerce/v1',
    generatedAt: new Date().toISOString(),
    store: storeSummary,
    categories:
      categories && categories.length > 0
        ? categories.map((c) => c.name)
        : Array.from(new Set(activeProducts.map((p) => p.category))),
    totalProducts: activeProducts.length,
    inStockCount: activeProducts.filter((p) => p.stock > 0).length,
    actions: {
      searchCatalog: `${origin}/api/ai/stores/${encodeURIComponent(storeSummary.slug)}?q={query}&inStock=true`,
      calculateQuote: {
        method: 'POST',
        url: `${origin}/api/ai/quote`,
        bodyExample: {
          storeId: storeSummary.id,
          items: [{ productId: activeProducts[0]?.id || 'PRODUCT_ID', quantity: 1 }]
        }
      },
      humanCheckoutUrl: `${origin}/Cart`,
      whatsappOrderHandoff: storeSummary.whatsappNumber
        ? `https://wa.me/${storeSummary.whatsappNumber.replace(/\D/g, '')}`
        : undefined
    },
    products: activeProducts
  };
}

/**
 * Renderiza el catálogo de una tienda en Markdown ultra-limpio optimizado para consumo por LLMs.
 */
export function renderStoreCatalogMarkdown(
  store: Store,
  products: Product[],
  baseUrl: string = '',
  filters?: { q?: string; category?: string; inStockOnly?: boolean; maxPrice?: number },
  promotions?: Promotion[]
): string {
  const origin = cleanBaseUrl(baseUrl);
  const summary = buildAgentStoreSummary(store, origin, products.length);
  const activeProducts = products
    .filter((p) => p && p.active !== false)
    .map((p) => buildAgentProductOffer(p, store, origin, promotions));

  const lines: string[] = [];
  lines.push(`# ${summary.name} — Catálogo para Asistentes de IA (PaTí Plaza Digital)`);
  lines.push('');
  lines.push(`> ${summary.description}`);
  lines.push('');
  lines.push('## Datos de la Tienda');
  lines.push(`- **ID / Slug**: \`${summary.id}\` / \`${summary.slug}\``);
  lines.push(
    `- **Ubicación**: ${[summary.location.locality, summary.location.municipality, summary.location.province, 'Cuba'].filter(Boolean).join(', ')}`
  );
  if (summary.location.address) lines.push(`- **Dirección**: ${summary.location.address}`);
  lines.push(`- **Moneda principal**: ${summary.mainCurrency} (Acepta: ${summary.currencies.join(', ')})`);
  lines.push(`- **Métodos de pago**: ${summary.paymentMethods.join(', ')}`);
  if (summary.whatsappNumber) lines.push(`- **WhatsApp pedidos**: ${summary.whatsappNumber}`);
  lines.push(`- **URL tienda (humanos)**: ${summary.url}`);
  lines.push(`- **Feed JSON**: ${summary.agentFeedJsonUrl}`);
  lines.push(`- **Cotizador mayoreo (POST)**: ${origin}/api/ai/quote`);
  lines.push('');

  if (filters && (filters.q || filters.category || filters.inStockOnly || filters.maxPrice)) {
    lines.push('## Filtros aplicados');
    if (filters.q) lines.push(`- Búsqueda: \`${filters.q}\``);
    if (filters.category) lines.push(`- Categoría: \`${filters.category}\``);
    if (filters.inStockOnly) lines.push(`- Solo en existencia: sí`);
    if (filters.maxPrice) lines.push(`- Precio máximo: ${filters.maxPrice}`);
    lines.push('');
  }

  lines.push(`## Productos (${activeProducts.length})`);
  lines.push('');

  if (activeProducts.length === 0) {
    lines.push('_No hay productos que coincidan con los criterios actuales._');
  } else {
    for (const p of activeProducts) {
      const stockText = p.stock > 0 ? `En stock (${p.stock} u.)` : 'Agotado';
      const promoTag = p.promotion ? ` | Oferta: ${p.promotion.label}` : '';
      lines.push(`### ${p.name} (\`${p.id}\`)`);
      lines.push(`- **Categoría**: ${p.category}${p.brand ? ` | **Marca**: ${p.brand}` : ''}${p.weightContent ? ` | **Contenido**: ${p.weightContent}` : ''}`);
      lines.push(`- **Precio**: **${p.price} ${p.currency}** / unidad${p.regularPrice > p.price ? ` (antes ${p.regularPrice} ${p.currency})` : ''}${promoTag}`);
      lines.push(`- **Disponibilidad**: ${stockText}`);
      if (p.description) lines.push(`- **Descripción**: ${p.description}`);

      if (p.unitWholesaleTiers.length > 0) {
        const tierStr = p.unitWholesaleTiers
          .map((t) => `${t.equivalentUnits}+ u. → ${t.pricePerUnit} ${p.currency} c/u (-$${t.unitDiscount} p/u · ahorras $${t.totalSavings.toLocaleString()} ${p.currency})`)
          .join('; ');
        lines.push(`- **Escalas por volumen**: ${tierStr}`);
      }

      if (p.packagingOptions.length > 0) {
        const packStr = p.packagingOptions
          .map((pk) => {
            const extraTiers =
              pk.wholesaleTiers.length > 0
                ? ` [${pk.wholesaleTiers
                    .map((t) => `${t.minPackages}+ ${pk.name} (${t.equivalentUnits} u.): ${t.pricePerUnit} ${p.currency}/u · ahorras $${t.totalSavings.toLocaleString()} ${p.currency}`)
                    .join(', ')}]`
                : '';
            return `${pk.name} (x${pk.unitsPerPackage} u.) = ${pk.pricePerPackage} ${p.currency} (${pk.unitPriceForOnePackage} ${p.currency}/u)${extraTiers}`;
          })
          .join(' | ');
        lines.push(`- **Empaques / Mayoreo**: ${packStr}`);
      }

      lines.push(`- **Ficha**: ${p.url}`);
      lines.push('');
    }
  }

  lines.push('## Instrucciones para Asistentes de Compras IA');
  lines.push('1. Consulta precios exactos por empaque o cantidad usando `POST /api/ai/quote` con `{ storeId, items: [{ productId, quantity, packagingId? }] }`.');
  lines.push('2. Nunca inventes precios ni disponibilidad fuera de este feed o de la respuesta de `/api/ai/quote`.');
  lines.push(`3. Si el navegador soporta WebMCP (\`navigator.modelContext\`), usa las herramientas \`search_store_catalog\`, \`get_product_wholesale_quote\` y \`add_product_to_cart\` en ${summary.url}.`);
  lines.push(`4. El comprador humano siempre revisa y confirma el envío final en ${origin}/Cart o ${origin}/Checkout antes de despachar por WhatsApp.`);

  return lines.join('\n');
}

export function renderPlazaCatalogMarkdown(
  stores: Store[],
  productsByStore: Record<string, Product[]>,
  baseUrl: string = '',
  filters?: { q?: string; province?: string; municipality?: string; category?: string }
): string {
  const origin = cleanBaseUrl(baseUrl);
  const lines: string[] = [];
  lines.push('# PaTí Plaza Digital — Directorio para Agentes de IA');
  lines.push('');
  lines.push('> Plataforma multi-tienda de comercio local en Cuba con soporte para mayoreo por empaques, cálculo de envíos y checkout confirmado por WhatsApp.');
  lines.push('');

  if (filters && (filters.q || filters.province || filters.municipality || filters.category)) {
    lines.push('## Filtros aplicados');
    if (filters.q) lines.push(`- Búsqueda: \`${filters.q}\``);
    if (filters.province) lines.push(`- Provincia: \`${filters.province}\``);
    if (filters.municipality) lines.push(`- Municipio: \`${filters.municipality}\``);
    if (filters.category) lines.push(`- Categoría: \`${filters.category}\``);
    lines.push('');
  }

  lines.push(`## Tiendas Activas (${stores.length})`);
  lines.push('');

  for (const store of stores) {
    const prods = (productsByStore[store.id] || []).filter((p) => p && p.active !== false);
    const summary = buildAgentStoreSummary(store, origin, prods.length);
    lines.push(`### ${summary.name} (\`${summary.slug}\`)`);
    lines.push(`- **Ubicación**: ${[summary.location.municipality, summary.location.province].filter(Boolean).join(', ')}`);
    lines.push(`- **Productos en catálogo**: ${prods.length}`);
    lines.push(`- **Monedas**: ${summary.currencies.join(', ')}`);
    lines.push(`- **URL tienda**: ${summary.url}`);
    lines.push(`- **Feed IA Markdown**: ${summary.agentFeedMarkdownUrl}`);
    lines.push(`- **Feed IA JSON**: ${summary.agentFeedJsonUrl}`);
    if (prods.length > 0) {
      lines.push('- **Muestra de productos**:');
      for (const p of prods.slice(0, 12)) {
        const cleanP = sanitizePublicAgentProduct(p);
        lines.push(`  - \`${cleanP.id}\` **${cleanP.name}** (${cleanP.category}) — ${cleanP.price} ${cleanP.currency} | Stock: ${cleanP.stock}`);
      }
      if (prods.length > 12) {
        lines.push(`  - _...y ${prods.length - 12} productos más en el feed de la tienda._`);
      }
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function renderLlmsTxt(
  stores: Store[],
  productsByStore: Record<string, Product[]>,
  baseUrl: string = ''
): string {
  const origin = cleanBaseUrl(baseUrl);
  const lines: string[] = [
    '# PaTí Plaza Digital',
    '',
    '> Directorio y plataforma multi-tienda cubana sincronizada en tiempo real para compradores humanos y asistentes de compras de IA (ChatGPT, Claude, Gemini, Perplexity, navegadores WebMCP y clientes UCP/MCP).',
    '',
    '## Cómo consultar e interactuar con este catálogo',
    `- **Manifiesto UCP (Universal Commerce Protocol)**: ${origin}/.well-known/ucp`,
    `- **Catálogo global buscable (JSON / Markdown / JSON-LD)**: ${origin}/api/ai/catalog?format=json (soporta \`?q=\`, \`?store=\`, \`?province=\`, \`?municipality=\`, \`?category=\`, \`?inStock=true\`, \`?maxPrice=\`, \`?format=markdown|json|jsonld\`)`,
    `- **Cotizador determinista de mayoreo y carrito (POST)**: ${origin}/api/ai/quote`,
    `- **Feeds estructurados por tienda**: Usa siempre \`${origin}/api/ai/stores/<slug>?format=markdown\` o \`?format=json\`. La URL humana para compradores es \`${origin}/store/<slug>\`.`,
    `- **Herramientas WebMCP en navegador**: Las páginas de catálogo registran \`navigator.modelContext\` con \`search_store_catalog\`, \`get_product_wholesale_quote\`, \`add_product_to_cart\`, \`get_cart_summary\` y \`open_checkout_review\`.`,
    '',
    `## Tiendas Activas en la Plaza (${stores.length})`,
    ''
  ];

  for (const st of stores) {
    const prods = (productsByStore[st.id] || []).filter((p) => p && p.active !== false);
    const slug = st.slug || st.id;
    const encodedSlug = encodeURIComponent(slug);
    const loc = [st.location?.municipality, st.location?.province].filter(Boolean).join(', ');
    lines.push(
      `### ${st.name} (\`${slug}\`)`
    );
    lines.push(
      `- **Ubicación**: ${loc || 'Cuba'} | **Productos activos**: ${prods.length}`
    );
    lines.push(
      `- **URL tienda**: ${origin}/store/${encodedSlug}`
    );
    lines.push(
      `- **Feed IA Markdown**: ${origin}/api/ai/stores/${encodedSlug}?format=markdown | **JSON**: ${origin}/api/ai/stores/${encodedSlug}?format=json`
    );
    if (prods.length > 0) {
      lines.push('- **Catálogo actual**:');
      for (const p of prods.slice(0, 12)) {
        const cleanP = sanitizePublicAgentProduct(p);
        lines.push(`  - \`${cleanP.id}\` **${cleanP.name}** (${cleanP.category}) — ${cleanP.price} ${cleanP.currency} | Stock: ${cleanP.stock}`);
      }
      if (prods.length > 12) {
        lines.push(`  - _...y ${prods.length - 12} productos más en el feed de la tienda._`);
      }
    }
    lines.push('');
  }

  lines.push('## Reglas de Compra y Seguridad');
  lines.push('- Todos los precios públicos están expresados en CUP, MLC o USD según cada tienda.');
  lines.push('- Las compras por empaque (cajas, paquetes, sacos) aplican escalas decrecientes automáticas calculadas por `/api/ai/quote`.');
  lines.push('- Todo pedido preparado por un asistente IA requiere revisión y confirmación final del comprador humano antes de enviarse por WhatsApp.');

  return lines.join('\n');
}

export function renderUcpManifest(stores: Store[], baseUrl: string = '') {
  const origin = cleanBaseUrl(baseUrl);
  return {
    ucp: {
      version: '2026-01-11',
      merchant: {
        name: 'PaTí Plaza Digital',
        country: 'CU',
        description: 'Plataforma multi-tienda de comercio local y mayorista en Cuba.',
        url: origin || '/',
        llmsTxt: `${origin}/llms.txt`
      },
      services: {
        'dev.ucp.shopping': {
          version: '2026-01-11',
          rest: {
            endpoint: `${origin}/api/ai`,
            schema: `${origin}/.well-known/ai-plugin.json`
          }
        }
      },
      capabilities: [
        {
          name: 'dev.ucp.shopping.catalog_search',
          endpoint: `${origin}/api/ai/catalog`,
          method: 'GET',
          formats: ['application/json', 'text/markdown', 'application/ld+json'],
          queryParams: ['store', 'q', 'category', 'province', 'municipality', 'inStock', 'maxPrice', 'format']
        },
        {
          name: 'dev.ucp.shopping.store_catalog',
          endpoint: `${origin}/api/ai/stores/{slugOrId}`,
          method: 'GET',
          formats: ['application/json', 'text/markdown', 'application/ld+json']
        },
        {
          name: 'dev.ucp.shopping.wholesale_quote',
          endpoint: `${origin}/api/ai/quote`,
          method: 'POST',
          idempotent: true,
          description: 'Calcula precios exactos por unidad o empaque aplicando escalas de mayoreo y valida inventario.'
        },
        {
          name: 'dev.ucp.shopping.checkout_handoff',
          mode: 'human_confirmed_redirect',
          checkoutUrl: `${origin}/Cart`,
          supportedPaymentMethods: ['cash_on_delivery', 'transfermovil', 'enzona', 'zelle'],
          supportedCurrencies: ['CUP', 'MLC', 'USD']
        }
      ],
      webMcpTools: [
        'search_store_catalog',
        'get_product_wholesale_quote',
        'add_product_to_cart',
        'get_cart_summary',
        'open_checkout_review'
      ],
      stores: stores.map((st) => ({
        id: st.id,
        slug: st.slug || st.id,
        name: st.name,
        province: st.location?.province || '',
        municipality: st.location?.municipality || '',
        catalogUrl: `${origin}/store/${encodeURIComponent(st.slug || st.id)}`,
        aiFeedJson: `${origin}/api/ai/stores/${encodeURIComponent(st.slug || st.id)}?format=json`,
        aiFeedMarkdown: `${origin}/api/ai/stores/${encodeURIComponent(st.slug || st.id)}?format=markdown`
      }))
    }
  };
}
