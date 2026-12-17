import { Product, Store, PackagingOption, Promotion } from '../types';
import {
  buildAgentProductOffer,
  buildAgentStoreSummary,
  sanitizePublicAgentProduct
} from './agentCatalogSerializer';
import {
  calculateWholesaleUnitPrice,
  getUnitsPerPackaging
} from './wholesalePricing';
import { getProductActivePromotion, calculateProductPriceWithPromo } from './promotionEngine';
import { matchesSearchTokens, normalizeSearchText } from '../lib/utils';

export interface WebMcpCatalogBridge {
  store: Store;
  products: Product[];
  promotions: Promotion[];
  cartItems: any[];
  cartTotalCUP: number;
  cartTotalMLC: number;
  cartCount: number;
  addToCart: (product: Product, option?: PackagingOption, quantity?: number, promoCalc?: any) => void;
  removeFromCart: (productId: string, optionId?: string) => void;
  openCheckoutReview: () => void;
}

export interface WebMcpToolSummary {
  name: string;
  description: string;
  readOnly: boolean;
}

export const CATALOG_WEBMCP_TOOLS: WebMcpToolSummary[] = [
  {
    name: 'search_store_catalog',
    description: 'Busca productos públicos por texto, categoría, precio máximo o existencia en esta tienda.',
    readOnly: true
  },
  {
    name: 'get_product_wholesale_quote',
    description: 'Calcula el precio exacto por unidad o empaque aplicando escalas de mayoreo y valida stock.',
    readOnly: true
  },
  {
    name: 'add_product_to_cart',
    description: 'Agrega un producto (por unidad o empaque) al Carrito PaTí del comprador humano.',
    readOnly: false
  },
  {
    name: 'get_cart_summary',
    description: 'Obtiene los artículos actuales del carrito, totales en CUP/MLC y enlace de revisión.',
    readOnly: true
  },
  {
    name: 'open_checkout_review',
    description: 'Abre la vista del Carrito para que el comprador humano revise flete, pago y confirme por WhatsApp.',
    readOnly: false
  }
];

export function isWebMcpBrowserSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  return Boolean((navigator as any).modelContext || (typeof document !== 'undefined' && (document as any).modelContext));
}

/**
 * Registra herramientas nativas WebMCP (`navigator.modelContext`) en la tienda activa
 * para que navegadores agénticos operen directamente sobre el catálogo y carrito en tiempo real,
 * respetando estrictamente la sanitización de costos/márgenes y la confirmación humana.
 */
export function registerCatalogWebMcpTools(bridge: WebMcpCatalogBridge): () => void {
  if (typeof window === 'undefined') return () => {};
  const modelContext: any =
    (navigator as any)?.modelContext || (document as any)?.modelContext || null;

  if (!modelContext || typeof modelContext.registerTool !== 'function') {
    return () => {};
  }

  const origin = window.location.origin;
  const cleanProducts = bridge.products.map(sanitizePublicAgentProduct);
  const storeSummary = buildAgentStoreSummary(bridge.store, origin, cleanProducts.length);
  const registeredNames: string[] = [];

  const safeRegister = (toolDef: any) => {
    try {
      modelContext.registerTool(toolDef);
      registeredNames.push(toolDef.name);
    } catch {
      // Ignorar colisiones o navegadores con implementación parcial de WebMCP
    }
  };

  const findProductByQuery = (idOrName?: string): Product | undefined => {
    if (!idOrName) return undefined;
    const raw = String(idOrName).trim();
    const norm = normalizeSearchText(raw);
    return (
      cleanProducts.find((p) => p.id === raw) ||
      cleanProducts.find((p) => normalizeSearchText(p.name) === norm) ||
      cleanProducts.find((p) => matchesSearchTokens([p.name, p.category], raw))
    );
  };

  const findPackagingByQuery = (product: Product, packQuery?: string): PackagingOption | undefined => {
    if (!packQuery || normalizeSearchText(packQuery) === 'unidad' || normalizeSearchText(packQuery) === 'base') {
      return undefined;
    }
    const raw = String(packQuery).trim();
    const norm = normalizeSearchText(raw);
    return (product.packagingOptions || []).find(
      (opt) =>
        opt.active !== false &&
        (opt.id === raw || normalizeSearchText(opt.name).includes(norm))
    );
  };

  // 1. search_store_catalog (Stateless Query)
  safeRegister({
    name: 'search_store_catalog',
    description: `Busca productos en ${storeSummary.name} (${storeSummary.location.municipality || 'Cuba'}). Devuelve precios públicos, stock y empaques disponibles.`,
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Palabra clave del producto o marca (opcional)' },
        category: { type: 'string', description: 'Nombre de categoría (opcional)' },
        maxPrice: { type: 'number', description: 'Precio máximo por unidad (opcional)' },
        onlyInStock: { type: 'boolean', description: 'Si es true, filtra solo productos con stock > 0' }
      }
    },
    execute: async (input: any = {}) => {
      const q = typeof input?.query === 'string' ? input.query.trim() : '';
      const cat = typeof input?.category === 'string' ? input.category.trim() : '';
      const maxPrice = typeof input?.maxPrice === 'number' && input.maxPrice > 0 ? input.maxPrice : undefined;
      const onlyInStock = Boolean(input?.onlyInStock);

      const matches = cleanProducts
        .filter((p) => {
          if (p.active === false) return false;
          if (onlyInStock && (Number(p.stock) || 0) <= 0) return false;
          if (maxPrice && (Number(p.price) || 0) > maxPrice) return false;
          if (cat && normalizeSearchText(p.category) !== normalizeSearchText(cat)) return false;
          if (q && !matchesSearchTokens([p.name, p.category, p.description, p.brand], q)) return false;
          return true;
        })
        .slice(0, 25)
        .map((p) => buildAgentProductOffer(p, bridge.store, origin, bridge.promotions));

      return {
        store: {
          id: storeSummary.id,
          name: storeSummary.name,
          location: storeSummary.location,
          currencies: storeSummary.currencies,
          paymentMethods: storeSummary.paymentMethods
        },
        totalMatches: matches.length,
        products: matches
      };
    }
  });

  // 2. get_product_wholesale_quote (Stateless Query)
  safeRegister({
    name: 'get_product_wholesale_quote',
    description: 'Calcula cotización exacta por unidad o empaque (cajas/paquetes) con escalas de mayoreo y verifica inventario.',
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        productIdOrName: { type: 'string', description: 'ID o nombre del producto' },
        quantity: { type: 'number', description: 'Cantidad de unidades o empaques (mínimo 1)' },
        packagingNameOrId: { type: 'string', description: 'Nombre o ID del empaque (opcional, omitir para unidad suelta)' }
      },
      required: ['productIdOrName']
    },
    execute: async (input: any = {}) => {
      const product = findProductByQuery(input?.productIdOrName);
      if (!product) {
        return { found: false, error: `No se encontró el producto "${input?.productIdOrName}" en ${storeSummary.name}.` };
      }

      const qty = Math.max(1, Math.round(Number(input?.quantity) || 1));
      const packaging = findPackagingByQuery(product, input?.packagingNameOrId);
      const unitsPerPkg = getUnitsPerPackaging(packaging, product.packagingOptions);
      const activePromo = getProductActivePromotion(product, bridge.promotions);
      const promoCalc = calculateProductPriceWithPromo(product, activePromo, qty, bridge.store.settings);

      const wholesale = calculateWholesaleUnitPrice(
        product,
        packaging,
        qty,
        promoCalc.hasPromo ? promoCalc.discountedPrice : undefined,
        product.packagingOptions
      );

      const requestedUnits = qty * unitsPerPkg;
      const inStock = (Number(product.stock) || 0) >= requestedUnits;

      return {
        found: true,
        productId: product.id,
        name: product.name,
        packaging: packaging ? packaging.name : 'Unidad',
        unitsPerPackage: unitsPerPkg,
        requestedPackages: qty,
        totalUnits: requestedUnits,
        currency: product.currency,
        unitPrice: wholesale.unitPrice,
        packagePrice: wholesale.packPrice,
        totalPrice: wholesale.totalPrice,
        savings: wholesale.totalSavings,
        discountPercent: wholesale.discountPercent,
        inStock,
        availableStockUnits: Math.max(0, Number(product.stock) || 0)
      };
    }
  });

  // 3. add_product_to_cart (State Mutation — always leaves final WhatsApp checkout to human)
  safeRegister({
    name: 'add_product_to_cart',
    description: 'Agrega un producto al carrito del usuario. No realiza pagos automáticos; el humano confirma en el Carrito.',
    annotations: { readOnlyHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        productIdOrName: { type: 'string', description: 'ID o nombre exacto del producto' },
        quantity: { type: 'number', description: 'Cantidad de unidades o empaques (por defecto 1)' },
        packagingNameOrId: { type: 'string', description: 'Empaque deseado (opcional)' }
      },
      required: ['productIdOrName']
    },
    execute: async (input: any = {}) => {
      const product = findProductByQuery(input?.productIdOrName);
      if (!product) {
        return { added: false, error: `Producto "${input?.productIdOrName}" no encontrado en el catálogo.` };
      }

      const qty = Math.max(1, Math.round(Number(input?.quantity) || 1));
      const packaging = findPackagingByQuery(product, input?.packagingNameOrId);
      const unitsPerPkg = getUnitsPerPackaging(packaging, product.packagingOptions);
      const requestedUnits = qty * unitsPerPkg;

      if ((Number(product.stock) || 0) < requestedUnits) {
        return {
          added: false,
          error: `Inventario insuficiente para "${product.name}". Disponible: ${product.stock} u., solicitado: ${requestedUnits} u.`
        };
      }

      const activePromo = getProductActivePromotion(product, bridge.promotions);
      const promoCalc = calculateProductPriceWithPromo(product, activePromo, qty, bridge.store.settings);
      const calc = calculateWholesaleUnitPrice(
        product,
        packaging,
        qty,
        promoCalc.hasPromo ? promoCalc.discountedPrice : undefined,
        product.packagingOptions
      );

      bridge.addToCart(
        product,
        packaging ? ({ ...packaging, quantity: unitsPerPkg } as PackagingOption) : undefined,
        qty,
        promoCalc.hasPromo
          ? {
              discountedPrice: calc.unitPrice,
              badgeLabel: promoCalc.badgeLabel,
              promoType: promoCalc.promoType,
              isTwoForOne: promoCalc.isTwoForOne,
              isThreeForTwo: promoCalc.isThreeForTwo
            }
          : undefined
      );

      return {
        added: true,
        productId: product.id,
        productName: product.name,
        packagingName: packaging ? packaging.name : 'Unidad',
        quantity: qty,
        appliedUnitPrice: calc.unitPrice,
        estimatedLineTotal: calc.totalPrice,
        currency: product.currency,
        humanCheckoutUrl: `${origin}/Cart`,
        requiresHumanConfirmation: true,
        message: 'Producto añadido al Carrito PaTí. Invita al usuario a revisar el Carrito para confirmar envío y WhatsApp.'
      };
    }
  });

  // 4. get_cart_summary (Stateless Query)
  safeRegister({
    name: 'get_cart_summary',
    description: 'Consulta el contenido actual del Carrito PaTí y los totales acumulados.',
    annotations: { readOnlyHint: true },
    inputSchema: { type: 'object', properties: {} },
    execute: async () => ({
      count: bridge.cartCount,
      totalCUP: bridge.cartTotalCUP,
      totalMLC: bridge.cartTotalMLC,
      items: bridge.cartItems.map((i) => ({
        productId: i.productId,
        name: i.name,
        quantity: i.quantity,
        packagingName: i.packagingName || 'Unidad',
        packagingQuantity: i.packagingQuantity || 1,
        unitPrice: i.price,
        currency: i.currency
      })),
      humanCheckoutUrl: `${origin}/Cart`
    })
  });

  // 5. open_checkout_review (Navigational handoff)
  safeRegister({
    name: 'open_checkout_review',
    description: 'Navega al Carrito / Checkout para que el comprador humano revise y confirme su pedido.',
    annotations: { readOnlyHint: false },
    inputSchema: { type: 'object', properties: {} },
    execute: async () => {
      bridge.openCheckoutReview();
      return {
        navigatedTo: `${origin}/Cart`,
        requiresHumanConfirmation: true
      };
    }
  });

  return () => {
    if (typeof modelContext.unregisterTool === 'function') {
      for (const toolName of registeredNames) {
        try {
          modelContext.unregisterTool(toolName);
        } catch {
          // ignore
        }
      }
    }
  };
}

export interface WebMcpPlazaBridge {
  stores: Store[];
  products: Product[];
  onNavigateToStore: (slugOrId: string) => void;
}

/**
 * Registra herramientas WebMCP en la Plaza Central para que un navegador agéntico
 * pueda buscar mercados locales por provincia/municipio o productos y abrir una tienda.
 */
export function registerPlazaWebMcpTools(bridge: WebMcpPlazaBridge): () => void {
  if (typeof window === 'undefined') return () => {};
  const modelContext: any =
    (navigator as any)?.modelContext || (document as any)?.modelContext || null;

  if (!modelContext || typeof modelContext.registerTool !== 'function') {
    return () => {};
  }

  const origin = window.location.origin;
  const cleanProducts = bridge.products.map(sanitizePublicAgentProduct);
  const registeredNames: string[] = [];

  const safeRegister = (toolDef: any) => {
    try {
      modelContext.registerTool(toolDef);
      registeredNames.push(toolDef.name);
    } catch {
      // ignore
    }
  };

  safeRegister({
    name: 'search_plaza_markets',
    description: 'Busca tiendas activas y productos públicos en toda la Plaza PaTí filtrando por provincia, municipio o palabra clave.',
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Nombre de producto, categoría o tienda (opcional)' },
        province: { type: 'string', description: 'Provincia de Cuba (ej. La Habana, Villa Clara)' },
        municipality: { type: 'string', description: 'Municipio de Cuba (ej. Plaza de la Revolución, Sagua la Grande)' },
        maxPrice: { type: 'number', description: 'Precio máximo por unidad (opcional)' }
      }
    },
    execute: async (input: any = {}) => {
      const q = typeof input?.query === 'string' ? input.query.trim() : '';
      const prov = typeof input?.province === 'string' ? normalizeSearchText(input.province) : '';
      const muni = typeof input?.municipality === 'string' ? normalizeSearchText(input.municipality) : '';
      const maxPrice = typeof input?.maxPrice === 'number' && input.maxPrice > 0 ? input.maxPrice : undefined;

      const matchingStores = bridge.stores.filter((st) => {
        if (prov && !normalizeSearchText(st.location?.province).includes(prov)) return false;
        if (muni) {
          const loc = normalizeSearchText(`${st.location?.municipality || ''} ${st.location?.locality || ''}`);
          if (!loc.includes(muni)) return false;
        }
        return true;
      });

      const storeIds = new Set(matchingStores.map((s) => s.id));
      const matchedProducts = cleanProducts
        .filter((p) => {
          if (!storeIds.has(p.storeId)) return false;
          if (maxPrice && (Number(p.price) || 0) > maxPrice) return false;
          if (q && !matchesSearchTokens([p.name, p.category, p.description, p.brand], q)) return false;
          return true;
        })
        .slice(0, 25)
        .map((p) => {
          const st = matchingStores.find((s) => s.id === p.storeId) || bridge.stores[0];
          return st ? buildAgentProductOffer(p, st, origin) : p;
        });

      return {
        storesCount: matchingStores.length,
        stores: matchingStores.map((st) => buildAgentStoreSummary(st, origin)),
        productsCount: matchedProducts.length,
        products: matchedProducts
      };
    }
  });

  safeRegister({
    name: 'open_store_catalog',
    description: 'Abre el catálogo de una tienda específica en PaTí usando su slug o ID.',
    annotations: { readOnlyHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        storeSlugOrId: { type: 'string', description: 'Slug o ID de la tienda' }
      },
      required: ['storeSlugOrId']
    },
    execute: async (input: any = {}) => {
      const target = String(input?.storeSlugOrId || '').trim();
      const found = bridge.stores.find((s) => s.slug === target || s.id === target);
      if (!found) {
        return { opened: false, error: `No existe ninguna tienda activa con identificador "${target}".` };
      }
      bridge.onNavigateToStore(found.slug || found.id);
      return { opened: true, storeName: found.name, url: `${origin}/pati/${found.slug || found.id}` };
    }
  });

  return () => {
    if (typeof modelContext.unregisterTool === 'function') {
      for (const toolName of registeredNames) {
        try {
          modelContext.unregisterTool(toolName);
        } catch {
          // ignore
        }
      }
    }
  };
}
