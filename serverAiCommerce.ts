import { Express, Request, Response, NextFunction } from 'express';
import {
  getAllServerStores,
  getServerStoreBySlugOrId,
  getServerProducts,
  getServerCategories,
  getServerReviews,
  syncServerDatabaseFromFirestore
} from './serverDb';
import { renderDynamicSitemapXml } from './serverSeo';
import {
  buildAgentProductOffer,
  buildAgentStoreSummary,
  buildStoreAgentJson,
  buildStoreSchemaOrgGraph,
  renderLlmsTxt,
  renderPlazaCatalogMarkdown,
  renderStoreCatalogMarkdown,
  renderUcpManifest,
  sanitizePublicAgentProduct
} from './src/utils/agentCatalogSerializer';
import {
  calculateWholesaleUnitPrice,
  getUnitsPerPackaging,
  roundToExactCurrency
} from './src/utils/wholesalePricing';
import { normalizeSearchText, matchesSearchTokens } from './src/lib/utils';
import { deduplicateProducts, deduplicateStores } from './src/utils/productDeduplication';
import { PackagingOption, Product, Store } from './src/types';

type OutputFormat = 'json' | 'markdown' | 'jsonld';

function resolveRequestBaseUrl(req: Request): string {
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

function resolveRequestedFormat(req: Request, allowImplicitHtmlSkip: boolean): OutputFormat | null {
  const rawFormat = String(req.query.format || req.query.output || '').toLowerCase().trim();
  if (rawFormat === 'md' || rawFormat === 'markdown') return 'markdown';
  if (rawFormat === 'jsonld' || rawFormat === 'schema') return 'jsonld';
  if (rawFormat === 'json') return 'json';

  const accept = String(req.headers.accept || '').toLowerCase();
  const wantsHtml = accept.includes('text/html') || accept.includes('application/xhtml+xml');
  if (allowImplicitHtmlSkip && (wantsHtml || !accept || accept.includes('*/*'))) {
    // Only auto-negotiate on HTML page routes when the caller explicitly requests machine formats without text/html
    if (!accept.includes('text/markdown') && !accept.includes('application/ld+json') && accept !== 'application/json') {
      return null;
    }
  }

  if (accept.includes('text/markdown') || accept.includes('text/x-markdown')) return 'markdown';
  if (accept.includes('application/ld+json')) return 'jsonld';
  if (accept.includes('application/json') && !wantsHtml) return 'json';

  return allowImplicitHtmlSkip ? null : 'json';
}

function getAllActiveStoresWithProducts() {
  const stores = deduplicateStores(getAllServerStores()).filter(
    (s) => s && s.active !== false && s.status !== 'suspended' && s.status !== 'disabled'
  );
  const productsByStore: Record<string, Product[]> = {};
  for (const st of stores) {
    productsByStore[st.id] = deduplicateProducts(
      getServerProducts(st.id).filter((p) => p && p.active !== false),
      stores
    ).map(sanitizePublicAgentProduct);
  }
  return { stores, productsByStore };
}

function filterStoreProducts(
  products: Product[],
  opts: { q?: string; category?: string; inStockOnly?: boolean; maxPrice?: number }
): Product[] {
  return products.filter((p) => {
    if (!p || p.active === false) return false;
    if (opts.inStockOnly && (Number(p.stock) || 0) <= 0) return false;
    if (opts.maxPrice && opts.maxPrice > 0 && (Number(p.price) || 0) > opts.maxPrice) return false;
    if (opts.category && normalizeSearchText(p.category) !== normalizeSearchText(opts.category)) {
      return false;
    }
    if (opts.q && !matchesSearchTokens([p.name, p.category, p.description, p.brand, p.sku], opts.q)) {
      return false;
    }
    return true;
  });
}

function filterStoresByGeo(stores: Store[], province?: string, municipality?: string): Store[] {
  return stores.filter((st) => {
    if (province && normalizeSearchText(province) !== 'todas') {
      if (!normalizeSearchText(st.location?.province).includes(normalizeSearchText(province))) {
        return false;
      }
    }
    if (municipality && normalizeSearchText(municipality) !== 'todos') {
      const mNorm = normalizeSearchText(municipality);
      const locNorm = normalizeSearchText(`${st.location?.municipality || ''} ${st.location?.locality || ''}`);
      if (!locNorm.includes(mNorm)) {
        return false;
      }
    }
    return true;
  });
}

function sendStoreResponse(
  res: Response,
  store: Store,
  products: Product[],
  baseUrl: string,
  format: OutputFormat,
  filters?: { q?: string; category?: string; inStockOnly?: boolean; maxPrice?: number }
) {
  const categories = getServerCategories(store.id);
  const reviews = getServerReviews(store.id, store.slug);
  const ratingAverage =
    reviews.length > 0
      ? reviews.reduce((acc, r) => acc + (Number(r.rating) || 0), 0) / reviews.length
      : 0;

  res.setHeader('Vary', 'Accept');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Agent-Commerce', 'PaTi-UCP-WebMCP/1.0');

  if (format === 'markdown') {
    const md = renderStoreCatalogMarkdown(store, products, baseUrl, filters);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    return res.send(md);
  }

  if (format === 'jsonld') {
    const jsonld = buildStoreSchemaOrgGraph(store, products, baseUrl, {
      ratingAverage,
      ratingCount: reviews.length
    });
    res.setHeader('Content-Type', 'application/ld+json; charset=utf-8');
    return res.json(jsonld);
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.json(buildStoreAgentJson(store, products, baseUrl, categories));
}

export function registerAiCommerceRoutes(app: Express) {
  // 1. robots.txt amigable para buscadores y agentes de IA
  app.get('/robots.txt', (req: Request, res: Response) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const lines = [
      'User-agent: *',
      'Allow: /',
      'Disallow: /Dashboard',
      'Disallow: /dashboard',
      'Disallow: /panel',
      'Disallow: /admin',
      'Disallow: /Cart',
      'Disallow: /cart',
      'Disallow: /carrito',
      'Disallow: /Checkout',
      'Disallow: /checkout',
      '',
      'User-agent: OAI-SearchBot',
      'Allow: /',
      '',
      'User-agent: ChatGPT-User',
      'Allow: /',
      '',
      'User-agent: ClaudeBot',
      'Allow: /',
      '',
      'User-agent: PerplexityBot',
      'Allow: /',
      '',
      'User-agent: Google-Extended',
      'Allow: /',
      '',
      `Sitemap: ${baseUrl}/sitemap.xml`,
      '',
      `# Descubrimiento para Asistentes de Compras IA`,
      `# LLMs-Txt: ${baseUrl}/llms.txt`,
      `# UCP-Manifest: ${baseUrl}/.well-known/ucp`
    ];
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.send(lines.join('\n'));
  });

  // 1b. /sitemap.xml dinámico con tiendas y productos activos
  app.get('/sitemap.xml', async (req: Request, res: Response) => {
    try {
      const baseUrl = resolveRequestBaseUrl(req);
      const xml = await renderDynamicSitemapXml(baseUrl);
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.send(xml);
    } catch (err: any) {
      return res.status(500).send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>');
    }
  });

  // 2. /llms.txt y /agents.md — Índice oficial para LLM crawlers y agentes autónomos
  app.get(['/llms.txt', '/agents.md'], async (req: Request, res: Response) => {
    try {
      await syncServerDatabaseFromFirestore(true);
      const baseUrl = resolveRequestBaseUrl(req);
      const { stores, productsByStore } = getAllActiveStoresWithProducts();
      const content = renderLlmsTxt(stores, productsByStore, baseUrl);
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      return res.send(content);
    } catch (err: any) {
      return res.status(500).send('# Error generando llms.txt\n' + (err?.message || ''));
    }
  });

  // 3. /.well-known/ucp y /.well-known/ai-plugin.json — Universal Commerce Protocol
  app.get(['/.well-known/ucp', '/.well-known/ucp.json', '/.well-known/ai-plugin.json'], async (req: Request, res: Response) => {
    try {
      await syncServerDatabaseFromFirestore(true);
      const baseUrl = resolveRequestBaseUrl(req);
      const { stores } = getAllActiveStoresWithProducts();
      const manifest = renderUcpManifest(stores, baseUrl);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      return res.json(manifest);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Error generando manifiesto UCP' });
    }
  });

  // 4. GET /api/ai/catalog — Búsqueda estructurada multi-tienda o filtrada por tienda/ubicación/producto
  app.get('/api/ai/catalog', async (req: Request, res: Response) => {
    try {
      await syncServerDatabaseFromFirestore(true);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const baseUrl = resolveRequestBaseUrl(req);
      const format = resolveRequestedFormat(req, false) || 'json';
      const storeFilter = String(req.query.store || '').trim();
      const q = String(req.query.q || '').trim() || undefined;
      const category = String(req.query.category || '').trim() || undefined;
      const province = String(req.query.province || '').trim() || undefined;
      const municipality = String(req.query.municipality || '').trim() || undefined;
      const inStockOnly = String(req.query.inStock || '').toLowerCase() === 'true';
      const maxPriceRaw = Number(req.query.maxPrice);
      const maxPrice = !isNaN(maxPriceRaw) && maxPriceRaw > 0 ? maxPriceRaw : undefined;

      if (storeFilter) {
        const store = getServerStoreBySlugOrId(storeFilter);
        if (!store || store.active === false || store.status === 'suspended' || store.status === 'disabled') {
          return res.status(404).json({ error: 'Tienda no encontrada o inactiva' });
        }
        const prods = filterStoreProducts(getServerProducts(store.id).map(sanitizePublicAgentProduct), {
          q,
          category,
          inStockOnly,
          maxPrice
        });
        return sendStoreResponse(res, store, prods, baseUrl, format, { q, category, inStockOnly, maxPrice });
      }

      const { stores, productsByStore } = getAllActiveStoresWithProducts();
      const geoStores = filterStoresByGeo(stores, province, municipality);
      const filteredProductsByStore: Record<string, Product[]> = {};
      const matchedStores: Store[] = [];

      for (const st of geoStores) {
        const filtered = filterStoreProducts(productsByStore[st.id] || [], {
          q,
          category,
          inStockOnly,
          maxPrice
        });
        // Si hay búsqueda por producto/categoría, incluir solo tiendas con coincidencias
        if ((q || category || maxPrice || inStockOnly) && filtered.length === 0) {
          continue;
        }
        matchedStores.push(st);
        filteredProductsByStore[st.id] = filtered;
      }

      res.setHeader('Vary', 'Accept');
      res.setHeader('X-Agent-Commerce', 'PaTi-UCP-WebMCP/1.0');

      if (format === 'markdown') {
        const md = renderPlazaCatalogMarkdown(matchedStores, filteredProductsByStore, baseUrl, {
          q,
          province,
          municipality,
          category
        });
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        return res.send(md);
      }

      if (format === 'jsonld') {
        const jsonld = {
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: 'PaTí Plaza Digital — Catálogo Multi-Tienda',
          numberOfItems: matchedStores.length,
          itemListElement: matchedStores.map((st, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            item: buildStoreSchemaOrgGraph(st, filteredProductsByStore[st.id] || [], baseUrl, {
              limitItems: 25
            })['@graph'][0]
          }))
        };
        res.setHeader('Content-Type', 'application/ld+json; charset=utf-8');
        return res.json(jsonld);
      }

      const items = matchedStores.flatMap((st) =>
        (filteredProductsByStore[st.id] || []).map((p) => ({
          storeId: st.id,
          storeSlug: st.slug || st.id,
          storeName: st.name,
          province: st.location?.province || '',
          municipality: st.location?.municipality || '',
          ...buildAgentProductOffer(p, st, baseUrl)
        }))
      );

      return res.json({
        protocol: 'pati-agent-commerce/v1',
        generatedAt: new Date().toISOString(),
        filters: { q, category, province, municipality, inStockOnly, maxPrice },
        storesCount: matchedStores.length,
        productsCount: items.length,
        stores: matchedStores.map((st) =>
          buildAgentStoreSummary(st, baseUrl, (filteredProductsByStore[st.id] || []).length)
        ),
        items
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Error consultando catálogo para IA' });
    }
  });

  // 5. GET /api/ai/stores/:slugOrId — Feed directo por tienda
  app.get('/api/ai/stores/:slugOrId', async (req: Request, res: Response) => {
    try {
      await syncServerDatabaseFromFirestore(true);
      const baseUrl = resolveRequestBaseUrl(req);
      const format = resolveRequestedFormat(req, false) || 'json';
      const store = getServerStoreBySlugOrId(req.params.slugOrId);
      if (!store || store.active === false || store.status === 'suspended' || store.status === 'disabled') {
        return res.status(404).json({ error: 'Tienda no encontrada o inactiva' });
      }

      const q = String(req.query.q || '').trim() || undefined;
      const category = String(req.query.category || '').trim() || undefined;
      const inStockOnly = String(req.query.inStock || '').toLowerCase() === 'true';
      const maxPriceRaw = Number(req.query.maxPrice);
      const maxPrice = !isNaN(maxPriceRaw) && maxPriceRaw > 0 ? maxPriceRaw : undefined;

      const prods = filterStoreProducts(getServerProducts(store.id).map(sanitizePublicAgentProduct), {
        q,
        category,
        inStockOnly,
        maxPrice
      });

      return sendStoreResponse(res, store, prods, baseUrl, format, { q, category, inStockOnly, maxPrice });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Error obteniendo catálogo de tienda para IA' });
    }
  });

  // 6. POST /api/ai/quote — Cotizador determinista e idempotente de mayoreo/empaques e inventario
  app.post('/api/ai/quote', async (req: Request, res: Response) => {
    try {
      await syncServerDatabaseFromFirestore(true);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const baseUrl = resolveRequestBaseUrl(req);
      const { storeId, storeSlug, items } = req.body || {};

      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({
          error: 'Se requiere un arreglo no vacío en "items": [{ productId, quantity, packagingId? }].'
        });
      }

      let store = (storeId || storeSlug) ? getServerStoreBySlugOrId(String(storeId || storeSlug)) : null;

      // Si no se especificó tienda, inferirla del primer productId encontrado
      if (!store) {
        const allStores = getAllServerStores();
        const firstPid = String(items[0]?.productId || '').trim();
        for (const candidate of allStores) {
          const prods = getServerProducts(candidate.id);
          if (prods.some((p) => p.id === firstPid)) {
            store = candidate;
            break;
          }
        }
      }

      if (!store) {
        return res.status(404).json({ error: 'No se pudo identificar la tienda para cotizar.' });
      }

      const rawStoreProducts = getServerProducts(store.id).map(sanitizePublicAgentProduct);
      const exchangeRates: Record<string, number> = store.settings?.exchangeRates || { CUP: 1, MLC: 320, USD: 330 };

      // Pre-calcular unidades acumuladas por producto para aplicar el motor unificado de mayoreo
      const unitsByProduct = new Map<string, number>();
      const resolvedLines: Array<{
        raw: any;
        product: Product | null;
        packaging: PackagingOption | null;
        qty: number;
        unitsPerPkg: number;
      }> = [];

      for (const line of items) {
        const pid = String(line?.productId || '').trim();
        const product =
          rawStoreProducts.find((p) => p.id === pid || normalizeSearchText(p.name) === normalizeSearchText(pid)) ||
          null;
        const qty = Math.max(1, Math.round(Number(line?.quantity) || 1));

        let packaging: PackagingOption | null = null;
        if (product && (line?.packagingId || line?.packagingName)) {
          const pIdQuery = String(line.packagingId || '').trim();
          const pNameQuery = normalizeSearchText(String(line.packagingName || ''));
          packaging =
            (product.packagingOptions || []).find(
              (opt) =>
                (pIdQuery && opt.id === pIdQuery) ||
                (pNameQuery && normalizeSearchText(opt.name).includes(pNameQuery))
            ) || null;
        }

        const unitsPerPkg = product ? getUnitsPerPackaging(packaging, product.packagingOptions) : 1;
        if (product) {
          unitsByProduct.set(product.id, (unitsByProduct.get(product.id) || 0) + qty * unitsPerPkg);
        }

        resolvedLines.push({ raw: line, product, packaging, qty, unitsPerPkg });
      }

      const warnings: string[] = [];
      const quotedItems: any[] = [];
      const totalsByCurrency: Record<string, number> = {};
      let estimatedTotalCUP = 0;
      let totalSavingsCUP = 0;

      for (const entry of resolvedLines) {
        if (!entry.product) {
          warnings.push(`Producto no encontrado en ${store.name}: ${entry.raw?.productId || 'desconocido'}`);
          quotedItems.push({
            requestedProductId: entry.raw?.productId || null,
            found: false,
            inStock: false
          });
          continue;
        }

        const p = entry.product;
        const combinedUnits = unitsByProduct.get(p.id) || entry.qty * entry.unitsPerPkg;
        const calc = calculateWholesaleUnitPrice(
          p,
          entry.packaging,
          entry.qty,
          undefined,
          p.packagingOptions,
          combinedUnits
        );

        const requestedTotalUnits = entry.qty * entry.unitsPerPkg;
        const stockAvailable = Math.max(0, Number(p.stock) || 0);
        const inStock = stockAvailable >= requestedTotalUnits;

        if (!inStock) {
          warnings.push(
            `Stock insuficiente para "${p.name}": solicitadas ${requestedTotalUnits} u., disponibles ${stockAvailable} u.`
          );
        }

        const currency = p.currency || store.settings?.mainCurrency || 'CUP';
        totalsByCurrency[currency] = roundToExactCurrency((totalsByCurrency[currency] || 0) + calc.totalPrice);
        const rate = currency === 'CUP' ? 1 : Number(exchangeRates[currency]) || 1;
        estimatedTotalCUP = roundToExactCurrency(estimatedTotalCUP + calc.totalPrice * rate);
        totalSavingsCUP = roundToExactCurrency(totalSavingsCUP + calc.totalSavings * rate);

        quotedItems.push({
          found: true,
          productId: p.id,
          name: p.name,
          category: p.category,
          packagingId: entry.packaging?.id || 'base',
          packagingName: entry.packaging?.name || 'Unidad',
          unitsPerPackage: entry.unitsPerPkg,
          requestedPackages: entry.qty,
          totalPhysicalUnits: requestedTotalUnits,
          inStock,
          stockAvailable,
          currency,
          regularUnitPrice: roundToExactCurrency(p.price || 0),
          appliedUnitPrice: calc.unitPrice,
          packagePrice: calc.packPrice,
          lineTotal: calc.totalPrice,
          wholesaleSavings: calc.totalSavings,
          discountPercent: calc.discountPercent,
          wholesaleApplied: Boolean(calc.reachedTier) || calc.totalSavings > 0,
          productUrl: `${baseUrl}/store/${encodeURIComponent(store.slug || store.id)}/product/${encodeURIComponent(p.id)}`
        });
      }

      const whatsappRaw = (store.settings?.whatsappNumber || store.ownerPhone || '').replace(/\D/g, '');
      const storeSummary = buildAgentStoreSummary(store, baseUrl, rawStoreProducts.length);

      return res.json({
        protocol: 'pati-agent-commerce/v1',
        type: 'wholesale_quote',
        idempotent: true,
        requiresHumanConfirmation: true,
        store: {
          id: storeSummary.id,
          slug: storeSummary.slug,
          name: storeSummary.name,
          location: storeSummary.location,
          paymentMethods: storeSummary.paymentMethods,
          currencies: storeSummary.currencies,
          exchangeRates
        },
        items: quotedItems,
        totalsByCurrency,
        estimatedTotalCUP,
        totalWholesaleSavingsCUP: totalSavingsCUP,
        allItemsInStock: warnings.length === 0 && quotedItems.every((i) => i.inStock !== false),
        warnings,
        nextSteps: {
          reviewStoreUrl: storeSummary.url,
          humanCartUrl: `${baseUrl}/Cart`,
          whatsappDirectUrl: whatsappRaw ? `https://wa.me/${whatsappRaw}` : undefined,
          instruction:
            'Presenta este desglose al comprador humano para su confirmación final en el Carrito PaTí antes de enviar el pedido por WhatsApp.'
        }
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Error calculando cotización' });
    }
  });

  // 7. Middleware de Negociación de Contenido (Accept header explícito o ?format=json|md|jsonld)
  app.use(async (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET') return next();
    const cleanPath = req.path.replace(/\/+$/, '') || '/';
    const lowerPath = cleanPath.toLowerCase();

    if (
      req.path.startsWith('/api/') ||
      req.path.startsWith('/assets/') ||
      req.path.startsWith('/src/') ||
      req.path.startsWith('/@') ||
      req.path.startsWith('/.well-known/') ||
      req.path.includes('.') ||
      lowerPath === '/seguir-pedido' ||
      lowerPath === '/track-order' ||
      lowerPath === '/cart' ||
      lowerPath === '/carrito' ||
      lowerPath === '/checkout' ||
      lowerPath === '/pati-plus' ||
      lowerPath === '/patiplus' ||
      lowerPath === '/nosotros' ||
      lowerPath === '/about' ||
      lowerPath.startsWith('/dashboard') ||
      lowerPath.startsWith('/panel') ||
      lowerPath.startsWith('/admin')
    ) {
      return next();
    }

    // Si es una navegación humana de navegador y NO trae ?format= explícito, entregar siempre la app SPA HTML
    const explicitFormat = String(req.query.format || req.query.output || '').trim();
    const isBrowserDocumentNav =
      req.headers['sec-fetch-dest'] === 'document' ||
      req.headers['sec-fetch-mode'] === 'navigate' ||
      String(req.headers.accept || '').toLowerCase().includes('text/html');
    if (!explicitFormat && isBrowserDocumentNav) {
      return next();
    }

    const format = resolveRequestedFormat(req, true);
    if (!format) return next();

    await syncServerDatabaseFromFirestore(true);
    const baseUrl = resolveRequestBaseUrl(req);

    // Ruta raíz: Plaza Digital completa
    if (cleanPath === '/') {
      const { stores, productsByStore } = getAllActiveStoresWithProducts();
      const q = String(req.query.q || '').trim() || undefined;
      const province = String(req.query.province || '').trim() || undefined;
      const municipality = String(req.query.municipality || '').trim() || undefined;
      const matchedStores = filterStoresByGeo(stores, province, municipality);
      const filteredMap: Record<string, Product[]> = {};
      for (const st of matchedStores) {
        filteredMap[st.id] = filterStoreProducts(productsByStore[st.id] || [], { q });
      }

      res.setHeader('Vary', 'Accept');
      res.setHeader('X-Agent-Commerce', 'PaTi-UCP-WebMCP/1.0');

      if (format === 'markdown') {
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        return res.send(renderPlazaCatalogMarkdown(matchedStores, filteredMap, baseUrl, { q, province, municipality }));
      }
      if (format === 'jsonld') {
        res.setHeader('Content-Type', 'application/ld+json; charset=utf-8');
        return res.json({
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: 'PaTí Plaza Digital',
          numberOfItems: matchedStores.length,
          itemListElement: matchedStores.map((st, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            url: `${baseUrl}/store/${encodeURIComponent(st.slug || st.id)}`,
            name: st.name
          }))
        });
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.json({
        protocol: 'pati-agent-commerce/v1',
        plaza: 'PaTí Plaza Digital',
        stores: matchedStores.map((st) => buildAgentStoreSummary(st, baseUrl, (filteredMap[st.id] || []).length))
      });
    }

    // Rutas de producto individual: /store/:slug/product/:productId
    const prodMatch = cleanPath.match(/^\/(?:store|tienda)\/([^/]+)\/(?:product|producto)\/([^/]+)$/i);
    if (prodMatch) {
      const [, slugOrId, productId] = prodMatch;
      const store = getServerStoreBySlugOrId(decodeURIComponent(slugOrId));
      if (!store) return next();
      const prods = getServerProducts(store.id).map(sanitizePublicAgentProduct);
      const product = prods.find((p) => p.id === decodeURIComponent(productId));
      if (!product) return next();

      res.setHeader('Vary', 'Accept');
      res.setHeader('X-Agent-Commerce', 'PaTi-UCP-WebMCP/1.0');

      if (format === 'markdown') {
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        return res.send(renderStoreCatalogMarkdown(store, [product], baseUrl));
      }
      if (format === 'jsonld') {
        res.setHeader('Content-Type', 'application/ld+json; charset=utf-8');
        return res.json(buildStoreSchemaOrgGraph(store, [product], baseUrl));
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.json({
        protocol: 'pati-agent-commerce/v1',
        store: buildAgentStoreSummary(store, baseUrl, prods.length),
        product: buildAgentProductOffer(product, store, baseUrl)
      });
    }

    // Rutas de catálogo de tienda: /store/:slug, /pati/:slug, /tienda/:slug, /p/:slug, /preview/:slug
    const storeMatch = cleanPath.match(
      /^\/(?:store|tienda|pati|p|preview|vista-previa|visita-previa)(?:\/([^/]+))?$/i
    );
    if (storeMatch) {
      const slugOrId = storeMatch[1] ? decodeURIComponent(storeMatch[1]) : 'bodega-criolla-vedado-prueba';
      const store = getServerStoreBySlugOrId(slugOrId);
      if (!store) return next();
      const q = String(req.query.q || '').trim() || undefined;
      const category = String(req.query.category || '').trim() || undefined;
      const prods = filterStoreProducts(getServerProducts(store.id).map(sanitizePublicAgentProduct), {
        q,
        category
      });
      return sendStoreResponse(res, store, prods, baseUrl, format, { q, category });
    }

    return next();
  });
}
