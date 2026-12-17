import {
  getAllServerStores,
  getServerStoreBySlugOrId,
  getServerProducts,
  getServerReviews,
  getServerPlatformSettings,
  syncServerDatabaseFromFirestore,
} from './serverDb';
import {
  buildStoreSchemaOrgGraph,
  sanitizePublicAgentProduct,
} from './src/utils/agentCatalogSerializer';
import { deduplicateProducts, deduplicateStores } from './src/utils/productDeduplication';
import { Product, Store } from './src/types';

export interface ResolvedSeoMetadata {
  title: string;
  description: string;
  canonicalUrl: string;
  ogType: 'website' | 'product' | 'business.business';
  ogImage?: string;
  robots?: string;
  jsonLd?: Record<string, any> | Record<string, any>[];
}

function escapeHtmlAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function safeSerializeJsonLd(data: Record<string, any> | Record<string, any>[]): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function toAbsoluteUrl(rawUrl: string | undefined | null, baseUrl: string, fallbackPath: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed === 'undefined' || trimmed === 'null' || trimmed.startsWith('data:')) {
    return `${cleanBase}${fallbackPath}`;
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (trimmed.startsWith('/')) {
    return `${cleanBase}${trimmed}`;
  }
  return `${cleanBase}/${trimmed}`;
}

function getActiveCatalogStores(): Store[] {
  return deduplicateStores(getAllServerStores()).filter(
    (s) => s && s.active !== false && s.status !== 'suspended' && s.status !== 'disabled'
  );
}

function getActiveStoreProducts(store: Store, allStores: Store[]): Product[] {
  return deduplicateProducts(
    getServerProducts(store.id).filter((p) => p && p.active !== false),
    allStores
  ).map(sanitizePublicAgentProduct);
}

export async function resolveSeoMetadata(
  reqPath: string,
  baseUrl: string
): Promise<ResolvedSeoMetadata | null> {
  const cleanPath = (reqPath || '/').split('?')[0].replace(/\/+$/, '') || '/';
  const lower = cleanPath.toLowerCase();
  const cleanBase = baseUrl.replace(/\/+$/, '');

  if (
    lower.startsWith('/api/') ||
    lower.startsWith('/assets/') ||
    lower.startsWith('/uploads/') ||
    lower.startsWith('/src/') ||
    lower.startsWith('/@') ||
    lower.startsWith('/.well-known/') ||
    lower.includes('.')
  ) {
    return null;
  }

  // Private / transactional routes: mark noindex so Google focuses on storefronts & landing
  if (
    lower.startsWith('/dashboard') ||
    lower.startsWith('/panel') ||
    lower.startsWith('/admin') ||
    lower === '/cart' ||
    lower === '/carrito' ||
    lower === '/checkout' ||
    lower === '/seguir-pedido' ||
    lower === '/track-order'
  ) {
    return {
      title: 'PaTí Plaza Digital — Gestión y Pedidos',
      description: 'Panel administrativo y confirmación directa de pedidos en PaTí Plaza Digital.',
      canonicalUrl: `${cleanBase}${cleanPath}`,
      ogType: 'website',
      ogImage: `${cleanBase}/assets/aistudio/logo_PaTi_7fc268d3.png`,
      robots: 'noindex, nofollow',
    };
  }

  // Cold-start protection: ensure stores & products are synced before building public metadata
  if (getAllServerStores().length === 0) {
    await syncServerDatabaseFromFirestore(true).catch(() => {});
  } else {
    await syncServerDatabaseFromFirestore(false).catch(() => {});
  }

  const allStores = getActiveCatalogStores();

  // 1. /patiplus landing
  if (lower === '/patiplus' || lower === '/pati-plus') {
    return {
      title: 'PaTí+ (PaTí Plus) — Catálogo WhatsApp y Gestión Mayorista para Cuba',
      description:
        'Digitaliza tu negocio en Cuba con enlace directo por WhatsApp, escalas mayoristas automáticas, margen protegido, despacho GPS y tickets térmicos 58/80mm.',
      canonicalUrl: `${cleanBase}/patiplus`,
      ogType: 'website',
      ogImage: `${cleanBase}/assets/aistudio/logo_PaTi_7fc268d3.png`,
      robots: 'index, follow',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: 'PaTí+ (PaTí Plus)',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web, Android, iOS',
        url: `${cleanBase}/patiplus`,
        description:
          'Sistema comercial para MiPymes, bodegas y mayoristas en Cuba: catálogo web optimizado para ETECSA, pedidos por WhatsApp y control financiero.',
        offers: [
          { '@type': 'Offer', name: 'Prueba Gratis 14 días', price: '0', priceCurrency: 'CUP' },
          { '@type': 'Offer', name: 'Plan Fundador', price: '1900', priceCurrency: 'CUP' },
          { '@type': 'Offer', name: 'Plan Estándar', price: '2500', priceCurrency: 'CUP' },
          { '@type': 'Offer', name: 'Plan Pro + IA', price: '4500', priceCurrency: 'CUP' },
          { '@type': 'Offer', name: 'Plan Diáspora (Tarifa Internacional)', price: '9', priceCurrency: 'USD' },
        ],
      },
    };
  }

  // 2. /nosotros
  if (lower === '/nosotros' || lower === '/about') {
    const settings = getServerPlatformSettings();
    return {
      title: 'Nosotros — PaTí Plaza Digital Cuba',
      description:
        settings?.aboutMission ||
        'Conoce la misión de PaTí Plaza Digital: impulsar el comercio cubano con catálogos ágiles por WhatsApp, transparencia en precios y tecnología ligera.',
      canonicalUrl: `${cleanBase}/nosotros`,
      ogType: 'website',
      ogImage: `${cleanBase}/assets/aistudio/logo_PaTi_7fc268d3.png`,
      robots: 'index, follow',
    };
  }

  // 3. Individual Product Route: /store/:slug/product/:productId
  const prodMatch = cleanPath.match(/^\/(?:store|tienda)\/([^/]+)\/(?:product|producto)\/([^/]+)$/i);
  if (prodMatch) {
    const [, slugOrId, rawProductId] = prodMatch;
    const store = getServerStoreBySlugOrId(decodeURIComponent(slugOrId));
    if (store && store.active !== false && store.status !== 'suspended' && store.status !== 'disabled') {
      const products = getActiveStoreProducts(store, allStores);
      const decodedProdId = decodeURIComponent(rawProductId);
      const product = products.find((p) => p.id === decodedProdId);
      const storeSlug = store.slug || store.id;

      if (product) {
        const currency = product.currency || store.settings?.mainCurrency || 'CUP';
        const priceLabel = `${Number(product.price || 0).toLocaleString()} ${currency}`;
        const locationLabel = [store.location?.municipality, store.location?.province].filter(Boolean).join(', ');
        const ogImage = toAbsoluteUrl(
          product.image || product.imageUrl || store.logo || store.settings?.logo,
          cleanBase,
          '/assets/aistudio/logo_PaTi_7fc268d3.png'
        );
        const canonicalUrl = `${cleanBase}/store/${encodeURIComponent(storeSlug)}/product/${encodeURIComponent(product.id)}`;
        const reviews = getServerReviews(store.id, store.slug);
        const ratingAverage =
          reviews.length > 0
            ? reviews.reduce((acc, r) => acc + (Number(r.rating) || 0), 0) / reviews.length
            : 0;

        return {
          title: `${product.name} — ${priceLabel} | ${store.name} · PaTí`,
          description:
            (product.description && product.description.trim()) ||
            `Compra ${product.name} en ${store.name}${locationLabel ? ` (${locationLabel})` : ''} a ${priceLabel}. Pedido directo por WhatsApp sin descargas.`,
          canonicalUrl,
          ogType: 'product',
          ogImage,
          robots: 'index, follow',
          jsonLd: buildStoreSchemaOrgGraph(store, [product], cleanBase, {
            ratingAverage,
            ratingCount: reviews.length,
          }),
        };
      }
    }
  }

  // 4. Individual Store Route: /store/:slug, /tienda/:slug, /pati/:slug, /p/:slug, /preview/:slug
  const storeMatch = cleanPath.match(
    /^\/(?:store|tienda|pati|p|preview|vista-previa|visita-previa)(?:\/([^/]+))?$/i
  );
  if (storeMatch) {
    const slugOrId = storeMatch[1] ? decodeURIComponent(storeMatch[1]) : 'bodega-criolla-vedado-prueba';
    const store = getServerStoreBySlugOrId(slugOrId);
    if (store) {
      const storeSlug = store.slug || store.id;
      const products = getActiveStoreProducts(store, allStores);
      const locationLabel = [store.location?.municipality, store.location?.province].filter(Boolean).join(', ');
      const reviews = getServerReviews(store.id, store.slug);
      const ratingAverage =
        reviews.length > 0
          ? reviews.reduce((acc, r) => acc + (Number(r.rating) || 0), 0) / reviews.length
          : 0;

      const ogImage = toAbsoluteUrl(
        store.logo || store.settings?.logo || store.banner || store.settings?.banner,
        cleanBase,
        '/assets/aistudio/logo_PaTi_7fc268d3.png'
      );

      return {
        title: `${store.name}${locationLabel ? ` (${locationLabel})` : ''} — Catálogo Online | PaTí`,
        description:
          (store.description && store.description.trim()) ||
          (store.settings?.description && store.settings.description.trim()) ||
          `Explora ${products.length} productos disponibles en ${store.name}${locationLabel ? `, ${locationLabel}` : ''}. Arma tu carrito y envía el pedido directo por WhatsApp.`,
        canonicalUrl: `${cleanBase}/store/${encodeURIComponent(storeSlug)}`,
        ogType: 'business.business',
        ogImage,
        robots:
          store.active === false || store.status === 'suspended' || store.status === 'disabled'
            ? 'noindex, nofollow'
            : 'index, follow',
        jsonLd: buildStoreSchemaOrgGraph(store, products, cleanBase, {
          ratingAverage,
          ratingCount: reviews.length,
          limitItems: 40,
        }),
      };
    }
  }

  // 5. Root Plaza Digital `/`
  const storeItems = allStores.slice(0, 30).map((st, idx) => ({
    '@type': 'ListItem',
    position: idx + 1,
    name: st.name,
    url: `${cleanBase}/store/${encodeURIComponent(st.slug || st.id)}`,
  }));

  return {
    title: 'PaTí Plaza Digital — Tiendas Locales y Catálogos WhatsApp en Cuba',
    description:
      'Explora comercios locales en Cuba, consulta disponibilidad real y precios por escala mayorista, y envía tu pedido directo por WhatsApp sin crear cuenta.',
    canonicalUrl: `${cleanBase}/`,
    ogType: 'website',
    ogImage: `${cleanBase}/assets/aistudio/logo_PaTi_7fc268d3.png`,
    robots: 'index, follow',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'PaTí Plaza Digital',
      url: `${cleanBase}/`,
      description: 'Plaza de catálogos digitales y comercio directo por WhatsApp en Cuba.',
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: storeItems.length,
        itemListElement: storeItems,
      },
    },
  };
}

export function injectSeoMetadataIntoHtml(html: string, metadata: ResolvedSeoMetadata | null): string {
  if (!html) return html;

  let result = html;

  if (!metadata) {
    if (/<\/head>/i.test(result) && !result.includes('__PATI_FS_PROXY__')) {
      result = result.replace(/<\/head>/i, '    <script>window.__PATI_FS_PROXY__=true;</script>\n  </head>');
    }
    return result;
  }

  const safeTitle = escapeHtmlAttr(metadata.title);
  const safeDesc = escapeHtmlAttr(metadata.description);
  const safeCanonical = escapeHtmlAttr(metadata.canonicalUrl);
  const safeOgType = escapeHtmlAttr(metadata.ogType || 'website');
  const safeOgImage = metadata.ogImage ? escapeHtmlAttr(metadata.ogImage) : '';

  if (/<title>[\s\S]*?<\/title>/i.test(result)) {
    result = result.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  }

  if (/<meta\s+name=["']description["'][^>]*>/i.test(result)) {
    result = result.replace(
      /<meta\s+name=["']description["'][^>]*>/i,
      `<meta name="description" content="${safeDesc}" />`
    );
  }

  if (/<meta\s+property=["']og:title["'][^>]*>/i.test(result)) {
    result = result.replace(
      /<meta\s+property=["']og:title["'][^>]*>/i,
      `<meta property="og:title" content="${safeTitle}" />`
    );
  }

  if (/<meta\s+property=["']og:description["'][^>]*>/i.test(result)) {
    result = result.replace(
      /<meta\s+property=["']og:description["'][^>]*>/i,
      `<meta property="og:description" content="${safeDesc}" />`
    );
  }

  // Strip any stale injected block before inserting fresh canonical/OG/Twitter/JSON-LD tags
  result = result.replace(/<!--\s*pati-ssr-seo-start\s*-->[\s\S]*?<!--\s*pati-ssr-seo-end\s*-->/gi, '');

  const extraTags = [
    '<!-- pati-ssr-seo-start -->',
    '<script>window.__PATI_FS_PROXY__=true;</script>',
    `<link rel="canonical" href="${safeCanonical}" />`,
    `<meta property="og:type" content="${safeOgType}" />`,
    `<meta property="og:url" content="${safeCanonical}" />`,
    `<meta property="og:site_name" content="PaTí Plaza Digital" />`,
    safeOgImage ? `<meta property="og:image" content="${safeOgImage}" />` : '',
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
    safeOgImage ? `<meta name="twitter:image" content="${safeOgImage}" />` : '',
    metadata.robots ? `<meta name="robots" content="${escapeHtmlAttr(metadata.robots)}" />` : '',
    metadata.jsonLd
      ? `<script id="pati-ssr-jsonld" type="application/ld+json">${safeSerializeJsonLd(metadata.jsonLd)}</script>`
      : '',
    '<!-- pati-ssr-seo-end -->',
  ]
    .filter(Boolean)
    .join('\n    ');

  if (/<\/head>/i.test(result)) {
    result = result.replace(/<\/head>/i, `    ${extraTags}\n  </head>`);
  }

  return result;
}

function escapeXml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function renderDynamicSitemapXml(baseUrl: string): Promise<string> {
  await syncServerDatabaseFromFirestore(false).catch(() => {});
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const today = new Date().toISOString().split('T')[0];
  const allStores = getActiveCatalogStores();

  const urls: Array<{ loc: string; lastmod: string; changefreq: string; priority: string }> = [
    { loc: `${cleanBase}/`, lastmod: today, changefreq: 'daily', priority: '1.0' },
    { loc: `${cleanBase}/patiplus`, lastmod: today, changefreq: 'weekly', priority: '0.9' },
    { loc: `${cleanBase}/nosotros`, lastmod: today, changefreq: 'monthly', priority: '0.6' },
  ];

  for (const st of allStores) {
    const slug = encodeURIComponent(st.slug || st.id);
    const storeUrl = `${cleanBase}/store/${slug}`;
    const lastModTs = (st as any).updatedAt || st.createdAt;
    const lastmod =
      typeof lastModTs === 'number' && lastModTs > 0
        ? new Date(lastModTs).toISOString().split('T')[0]
        : today;

    urls.push({
      loc: storeUrl,
      lastmod,
      changefreq: 'daily',
      priority: '0.9',
    });

    const prods = getActiveStoreProducts(st, allStores);
    for (const p of prods.slice(0, 250)) {
      const pModTs = p.updatedAt || p.createdAt;
      const pLastmod =
        typeof pModTs === 'number' && pModTs > 0
          ? new Date(pModTs).toISOString().split('T')[0]
          : lastmod;
      urls.push({
        loc: `${storeUrl}/product/${encodeURIComponent(p.id)}`,
        lastmod: pLastmod,
        changefreq: 'weekly',
        priority: '0.8',
      });
    }
  }

  const body = urls
    .map(
      (u) =>
        `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}
