/**
 * PaTí - Plaza Digital Cuba
 * Service Worker PWA de Alto Rendimiento (Estrategia 'Stale-While-Revalidate' + Respaldo Offline 0ms)
 * 
 * Permite cargar el catálogo de productos, tiendas, carrito y navegación de forma instantánea
 * incluso cuando no hay conexión a internet o la red móvil es inestable.
 */

const VERSION = 'v12.4.0';
const SHELL_CACHE = `pati-shell-${VERSION}`;
const CATALOG_CACHE = `pati-catalog-${VERSION}`;
const IMAGE_CACHE = `pati-images-${VERSION}`;
const STATIC_CACHE = `pati-static-${VERSION}`;

// 1. Archivos ligeros esenciales del cascarón para navegación sin conexión (< 200 KB)
// Imágenes pesadas (512px/1024px) se cachean bajo demanda para no saturar conexiones móviles al arrancar.
const ESSENTIAL_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/favicon-32x32.png',
  '/favicon-16x16.png',
  '/pwa-192x192.png',
  '/assets/aistudio/logo_PaTi_7fc268d3.png'
];

// Límite de elementos en caché de imágenes para cuidar la memoria del teléfono
const MAX_IMAGE_CACHE_ENTRIES = 120;

async function pruneCache(cacheName, maxItems) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length > maxItems) {
      const itemsToDelete = keys.slice(0, keys.length - maxItems);
      await Promise.all(itemsToDelete.map((key) => cache.delete(key)));
    }
  } catch (_e) {}
}

// Datos de catálogo base de respaldo garantizado para navegación sin conexión
const DEFAULT_OFFLINE_STORE = {
  id: 'tienda-prueba-bodega-vedado',
  slug: 'bodega-criolla-vedado-prueba',
  name: 'PaTí',
  description: 'Tienda de prueba oficial PaTí de víveres, aseo y bebidas con atención personalizada y pedidos directos vía WhatsApp en La Habana.',
  logo: '/bodega_criolla_logo.png',
  banner: '/bodega_criolla_banner.jpg',
  ownerPhone: '5352345678',
  active: true,
  isVerified: false,
  isTrial: true,
  currency: 'CUP',
  location: {
    province: 'La Habana',
    municipality: 'Plaza de la Revolución',
    locality: 'Vedado',
    address: 'Calle 23 e/ L y M, Edificio 45, Vedado, La Habana'
  },
  settings: {
    name: 'PaTí',
    whatsappNumber: '5352345678',
    mainCurrency: 'CUP',
    deliveryRatePerKm: 45,
    minDeliveryFee: 200
  }
};

const DEFAULT_OFFLINE_PRODUCTS = [
  {
    id: 'prod-tienda-prueba-bodega-vedado-1',
    storeId: 'tienda-prueba-bodega-vedado',
    name: 'Arroz Criollo Especial Extra (1 kg)',
    category: 'Víveres y Granos',
    price: 450,
    cost: 320,
    stock: 250,
    active: true,
    currency: 'CUP',
    image: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=600&q=80',
    description: 'Arroz grano largo seleccionado. Disponible al detalle, desde 10 kg, Caja x 24 o Saco 55 lb (25 kg).',
    packagingOptions: [
      {
        id: 'pack-arroz-caja-24',
        name: 'Caja x 24 paquetes',
        quantity: 24,
        active: true,
        wholesaleTiers: [
          { id: 'tier-caja-1', minPackages: 1, pricePerUnit: 405 },
          { id: 'tier-caja-5', minPackages: 5, pricePerUnit: 385 }
        ]
      },
      {
        id: 'pack-arroz-saco-50',
        name: 'Saco 55 lb (25 kg)',
        quantity: 25,
        active: true,
        wholesaleTiers: [
          { id: 'tier-saco-1', minPackages: 1, pricePerUnit: 400 },
          { id: 'tier-saco-3', minPackages: 3, pricePerUnit: 390 }
        ]
      }
    ],
    wholesaleTiers: [
      { id: 'tier-arroz-vol-10', minPackages: 10, pricePerUnit: 425 },
      { id: 'tier-arroz-vol-20', minPackages: 20, pricePerUnit: 410 }
    ]
  },
  {
    id: 'prod-tienda-prueba-bodega-vedado-2',
    storeId: 'tienda-prueba-bodega-vedado',
    name: 'Aceite Vegetal de Girasol Refinado (1 Litro)',
    category: 'Víveres y Granos',
    price: 980,
    cost: 760,
    stock: 120,
    active: true,
    currency: 'CUP',
    image: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600&q=80',
    description: 'Aceite de girasol 100% refinado en botella sellada de 1 Litro o Caja x 12 Litros.',
    packagingOptions: [
      {
        id: 'pack-aceite-caja-12',
        name: 'Caja x 12 Litros',
        quantity: 12,
        active: true,
        wholesaleTiers: [
          { id: 'tier-aceite-caja-1', minPackages: 1, pricePerUnit: 900 },
          { id: 'tier-aceite-caja-3', minPackages: 3, pricePerUnit: 865 }
        ]
      }
    ],
    wholesaleTiers: [
      { id: 'tier-aceite-girasol-5', minPackages: 5, pricePerUnit: 945 },
      { id: 'tier-aceite-girasol-10', minPackages: 10, pricePerUnit: 920 }
    ]
  },
  {
    id: 'prod-tienda-prueba-bodega-vedado-10',
    storeId: 'tienda-prueba-bodega-vedado',
    name: 'Aceite Vegetal de Soya Importado (1 Litro)',
    category: 'Víveres y Granos',
    price: 920,
    cost: 720,
    stock: 96,
    active: true,
    currency: 'CUP',
    image: 'https://images.unsplash.com/photo-1620706857370-e1b9770e8bb1?w=600&q=80',
    description: 'Aceite vegetal 100% de soya refinado en botella sellada de 1 Litro o Caja x 12 Litros.',
    packagingOptions: [
      {
        id: 'pack-aceite-soya-caja-12',
        name: 'Caja x 12 Litros',
        quantity: 12,
        active: true,
        wholesaleTiers: [
          { id: 'tier-aceite-soya-caja-1', minPackages: 1, pricePerUnit: 855 },
          { id: 'tier-aceite-soya-caja-3', minPackages: 3, pricePerUnit: 825 }
        ]
      }
    ],
    wholesaleTiers: [
      { id: 'tier-aceite-soya-6', minPackages: 6, pricePerUnit: 885 }
    ]
  },
  {
    id: 'prod-tienda-prueba-bodega-vedado-3',
    storeId: 'tienda-prueba-bodega-vedado',
    name: 'Frijol Negro Seleccionado (Paquete 1 kg)',
    category: 'Víveres y Granos',
    price: 650,
    cost: 480,
    stock: 180,
    active: true,
    currency: 'CUP',
    image: '/frijoles_negros.jpg',
    description: 'Frijol negro de grano brillante, blando y de cocción rápida.'
  },
  {
    id: 'prod-tienda-prueba-bodega-vedado-6',
    storeId: 'tienda-prueba-bodega-vedado',
    name: 'Detergente Multiuso Concentrado (Bolsa 1 kg)',
    category: 'Aseo Personal y Hogar',
    price: 490,
    cost: 330,
    stock: 95,
    active: true,
    currency: 'CUP',
    image: '/detergente_multiuso.jpg',
    description: 'Fórmula activa bio-enzimática con aroma floral y poder quita grasa.'
  }
];

const DEFAULT_OFFLINE_CATEGORIES = [
  { id: 'cat-viveres-tienda-prueba-bodega-vedado', name: 'Víveres y Granos' },
  { id: 'cat-aseo-tienda-prueba-bodega-vedado', name: 'Aseo Personal y Hogar' },
  { id: 'cat-carnicos-tienda-prueba-bodega-vedado', name: 'Cárnicos y Congelados' },
  { id: 'cat-bebidas-tienda-prueba-bodega-vedado', name: 'Bebidas y Refrescos' }
];

const DEFAULT_OFFLINE_SETTINGS = {
  platformName: 'PaTí Plaza Digital',
  currency: 'CUP',
  supportedCurrencies: ['CUP', 'MLC', 'USD'],
  offlineEnabled: true
};

// Notifica a las pestañas activas cuando la red trae datos actualizados en segundo plano
function notifyClientsCatalogUpdated(url) {
  self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    clients.forEach((client) => {
      client.postMessage({
        type: 'CATALOG_DATA_UPDATED',
        url,
        timestamp: Date.now()
      });
    });
  }).catch(() => {});
}

// Generador de respuestas JSON de emergencia cuando no hay conexión ni caché previa
function generateOfflineCatalogFallback(requestUrl) {
  const url = new URL(requestUrl);
  const path = url.pathname.toLowerCase();

  let bodyData = null;

  if (path.includes('/products')) {
    bodyData = DEFAULT_OFFLINE_PRODUCTS;
  } else if (path.includes('/categories')) {
    bodyData = DEFAULT_OFFLINE_CATEGORIES;
  } else if (path.includes('/platform-settings')) {
    bodyData = DEFAULT_OFFLINE_SETTINGS;
  } else if (path.includes('/ping')) {
    bodyData = { ok: true, offline: true };
  } else if (path.includes('/stores')) {
    if (path.endsWith('/stores') || path.endsWith('/stores/')) {
      bodyData = [DEFAULT_OFFLINE_STORE];
    } else {
      bodyData = DEFAULT_OFFLINE_STORE;
    }
  } else {
    bodyData = { offline: true, message: 'Catálogo disponible en modo sin conexión.' };
  }

  return new Response(JSON.stringify(bodyData), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-PaTi-Offline-Fallback': 'true'
    }
  });
}

// 2. INSTALACIÓN: Precarga del Shell y catálogo base
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      // A. Precachear Shell de la App
      const shellCache = await caches.open(SHELL_CACHE);
      await Promise.allSettled(
        ESSENTIAL_SHELL_ASSETS.map((asset) =>
          shellCache.add(new Request(asset, { cache: 'reload' })).catch(() => {})
        )
      );

      // B. Precachear datos iniciales de catálogo para respuesta en 0ms
      const catalogCache = await caches.open(CATALOG_CACHE);
      const prePopulateEndpoints = [
        { url: '/api/stores', data: [DEFAULT_OFFLINE_STORE] },
        { url: `/api/stores/${DEFAULT_OFFLINE_STORE.slug}`, data: DEFAULT_OFFLINE_STORE },
        { url: `/api/stores/${DEFAULT_OFFLINE_STORE.id}`, data: DEFAULT_OFFLINE_STORE },
        { url: `/api/products/${DEFAULT_OFFLINE_STORE.id}`, data: DEFAULT_OFFLINE_PRODUCTS },
        { url: `/api/products/${DEFAULT_OFFLINE_STORE.slug}`, data: DEFAULT_OFFLINE_PRODUCTS },
        { url: `/api/stores/${DEFAULT_OFFLINE_STORE.id}/products`, data: DEFAULT_OFFLINE_PRODUCTS },
        { url: `/api/stores/${DEFAULT_OFFLINE_STORE.slug}/products`, data: DEFAULT_OFFLINE_PRODUCTS },
        { url: `/api/stores/${DEFAULT_OFFLINE_STORE.id}/products?scope=public`, data: DEFAULT_OFFLINE_PRODUCTS },
        { url: `/api/stores/${DEFAULT_OFFLINE_STORE.slug}/products?scope=public`, data: DEFAULT_OFFLINE_PRODUCTS },
        { url: `/api/stores/${DEFAULT_OFFLINE_STORE.id}/categories`, data: DEFAULT_OFFLINE_CATEGORIES },
        { url: `/api/stores/${DEFAULT_OFFLINE_STORE.slug}/categories`, data: DEFAULT_OFFLINE_CATEGORIES },
        { url: `/api/categories/${DEFAULT_OFFLINE_STORE.id}`, data: DEFAULT_OFFLINE_CATEGORIES },
        { url: '/api/market-products', data: DEFAULT_OFFLINE_PRODUCTS },
        { url: '/api/market/products', data: DEFAULT_OFFLINE_PRODUCTS },
        { url: '/api/platform-settings', data: DEFAULT_OFFLINE_SETTINGS }
      ];

      await Promise.allSettled(
        prePopulateEndpoints.map(({ url, data }) => {
          const req = new Request(url, { method: 'GET' });
          const res = new Response(JSON.stringify(data), {
            status: 200,
            headers: { 'Content-Type': 'application/json; charset=utf-8' }
          });
          return catalogCache.put(req, res);
        })
      );

      // Activar sin esperar para garantizar instalación inmediata
      return self.skipWaiting();
    })()
  );
});

// 3. ACTIVACIÓN: Purgar cachés antiguas y tomar control inmediato
self.addEventListener('activate', (event) => {
  const currentCaches = [SHELL_CACHE, CATALOG_CACHE, IMAGE_CACHE, STATIC_CACHE];

  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name.startsWith('pati-') && !currentCaches.includes(name))
          .map((obsolete) => caches.delete(obsolete))
      );
    }).then(() => {
      return self.clients.claim();
    })
  );
});

// 4. INTERCEPTACIÓN DE PETICIONES DE RED
self.addEventListener('fetch', (event) => {
  const request = event.request;

  if (request.method !== 'GET') return;
  if (!request.url.startsWith('http')) return;

  const url = new URL(request.url);

  // NUNCA interceptar peticiones a Firebase, Google Auth o APIs externas (evita cortes de WebChannel / LongPolling)
  const isGoogleOrFirebaseApi =
    url.hostname === 'googleapis.com' ||
    url.hostname.endsWith('.googleapis.com') ||
    url.hostname.endsWith('.firebaseapp.com') ||
    url.hostname.endsWith('.firebaseio.com') ||
    url.hostname.endsWith('.google.com') ||
    url.hostname.endsWith('.gstatic.com');

  if (isGoogleOrFirebaseApi) {
    return;
  }

  if (
    url.pathname.startsWith('/api/fs-proxy') ||
    url.pathname.startsWith('/api/ping') ||
    url.pathname.startsWith('/google.firestore.v1.Firestore/') ||
    url.pathname.startsWith('/__') ||
    url.pathname.startsWith('/_aistudio-')
  ) {
    return;
  }

  const isAllowedExternalImage =
    url.origin !== self.location.origin &&
    (url.hostname.includes('unsplash.com') ||
      url.hostname.includes('googleusercontent.com'));

  if (url.origin !== self.location.origin && !isAllowedExternalImage) {
    return;
  }

  // Excluir módulos en caliente del bundler de desarrollo si existen
  if (
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/components/') ||
    url.pathname.startsWith('/lib/') ||
    url.pathname.startsWith('/@') ||
    url.pathname.includes('/node_modules/') ||
    url.searchParams.has('v') ||
    url.searchParams.has('t') ||
    url.searchParams.has('import') ||
    url.pathname.endsWith('.tsx') ||
    url.pathname.endsWith('.ts') ||
    url.pathname.startsWith('/api/ai') ||
    url.pathname === '/llms.txt' ||
    url.pathname === '/agents.md' ||
    url.pathname === '/robots.txt' ||
    url.pathname === '/sitemap.xml' ||
    url.pathname.endsWith('.pdf') ||
    url.pathname === '/manual-procedimientos-pati.html' ||
    url.pathname.startsWith('/.well-known/') ||
    url.searchParams.has('format') ||
    url.searchParams.has('output')
  ) {
    return;
  }

  // =========================================================================
  // ESTRATEGIA 1: CATÁLOGO DE PRODUCTOS Y TIENDAS (Stale-While-Revalidate)
  // Devuelve los productos guardados de inmediato (0ms sin conexión)
  // y actualiza los datos en segundo plano cuando la red responde.
  // =========================================================================
  const isCatalogApi =
    url.pathname.startsWith('/api/stores') ||
    url.pathname.startsWith('/api/products') ||
    url.pathname.startsWith('/api/categories') ||
    url.pathname.startsWith('/api/market-products') ||
    url.pathname.startsWith('/api/market/products') ||
    url.pathname.startsWith('/api/platform-settings');

  if (isCatalogApi) {
    event.respondWith(
      caches.open(CATALOG_CACHE).then(async (cache) => {
        // A. Buscar en caché local (Stale)
        let cachedResponse = await cache.match(request);
        if (!cachedResponse) {
          cachedResponse = await cache.match(request, { ignoreSearch: true });
        }
        if (!cachedResponse) {
          cachedResponse = await cache.match(url.pathname);
        }

        // B. Petición en segundo plano con límite de 2.5s para agilizar respuestas en redes móviles lentas
        const networkFetchPromise = new Promise((resolve) => {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 2500);

          fetch(request, { signal: controller.signal })
            .then((networkResponse) => {
              clearTimeout(timeoutId);
              if (networkResponse && networkResponse.status === 200) {
                // Guardar la versión más reciente en la caché
                cache.put(request, networkResponse.clone()).catch(() => {});
                if (url.search) {
                  cache.put(new Request(url.pathname), networkResponse.clone()).catch(() => {});
                }
                notifyClientsCatalogUpdated(request.url);
              }
              resolve(networkResponse);
            })
            .catch(() => {
              clearTimeout(timeoutId);
              // Si la red falló o se agotó el tiempo:
              if (cachedResponse) {
                resolve(cachedResponse.clone());
              } else {
                resolve(generateOfflineCatalogFallback(request.url));
              }
            });
        });

        // C. Si tenemos datos en caché, responder de inmediato (0ms, 100% sin conexión)
        if (cachedResponse) {
          event.waitUntil(networkFetchPromise);
          return cachedResponse;
        }

        // D. Si no hay datos previos en caché, esperar a la red o al respaldo automático
        return networkFetchPromise;
      })
    );
    return;
  }

  // =========================================================================
  // ESTRATEGIA 2: NAVEGACIÓN Y VISTAS DE PÁGINAS (Network-First con respaldo offline 2.5s)
  // Garantiza recibir el HTML más reciente cuando hay red y usa caché al instante si falla.
  // =========================================================================
  if (request.mode === 'navigate') {
    if (url.pathname.startsWith('/api/')) {
      return;
    }

    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cachedShell = (await cache.match('/index.html')) || (await cache.match('/'));
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2500);

        try {
          const networkResponse = await fetch(request, { signal: controller.signal });
          clearTimeout(timeoutId);
          const ct = (networkResponse.headers.get('content-type') || '').toLowerCase();
          if (networkResponse && networkResponse.status === 200 && ct.includes('text/html')) {
            cache.put('/index.html', networkResponse.clone()).catch(() => {});
          }
          return networkResponse;
        } catch (_err) {
          clearTimeout(timeoutId);
          if (cachedShell) {
            return cachedShell;
          }
          return fetch(request);
        }
      })
    );
    return;
  }

  // =========================================================================
  // ESTRATEGIA 3: IMÁGENES Y FOTOS DE PRODUCTOS (Cache First + Revalidate)
  // Guarda las fotos en el dispositivo para que el catálogo tenga imágenes sin conexión
  // =========================================================================
  const isImageRequest =
    request.destination === 'image' ||
    url.pathname.match(/\.(png|jpg|jpeg|svg|webp|gif|ico)$/i) ||
    url.hostname.includes('unsplash.com') ||
    url.hostname.includes('googleusercontent.com') ||
    url.pathname.startsWith('/uploads/') ||
    url.pathname.startsWith('/api/proxy-image');

  if (isImageRequest) {
    event.respondWith(
      caches.open(IMAGE_CACHE).then(async (cache) => {
        const cachedImg = await cache.match(request);
        if (cachedImg) {
          return cachedImg;
        }

        return fetch(request, { mode: 'no-cors' })
          .then((networkResponse) => {
            if (networkResponse && (networkResponse.status === 200 || networkResponse.type === 'opaque')) {
              cache.put(request, networkResponse.clone()).catch(() => {});
              // Prune cache if exceeded
              pruneCache(IMAGE_CACHE, MAX_IMAGE_CACHE_ENTRIES);
            }
            return networkResponse;
          })
          .catch(async () => {
            // Imagen de respaldo limpia si no hay conexión
            const placeholder = (await cache.match('/assets/aistudio/logo_PaTi_7fc268d3.png')) || (await cache.match('/icon.svg'));
            return placeholder || new Response('', { status: 404 });
          });
      })
    );
    return;
  }

  // =========================================================================
  // ESTRATEGIA 4: ASSETS ESTÁTICOS (JS compilado, CSS, Tipografías)
  // =========================================================================
  const isStatic =
    request.destination === 'script' ||
    request.destination === 'style' ||
    request.destination === 'font' ||
    url.pathname.match(/\.(js|css|woff2?|ttf|eot)$/i) ||
    url.pathname.startsWith('/assets/');

  if (isStatic) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const fetchPromise = fetch(request)
          .then((res) => {
            if (res && res.status === 200) {
              cache.put(request, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);

        if (cached) {
          event.waitUntil(fetchPromise);
          return cached;
        }
        return fetchPromise;
      })
    );
    return;
  }

  // Resto de peticiones generales: Red primero con respaldo en caché
  event.respondWith(
    fetch(request).catch(async () => {
      const match = await caches.match(request);
      return match || new Response('Sin conexión', { status: 503 });
    })
  );
});

// 5. COMUNICACIÓN Y SINCRONIZACIÓN DIRECTA DESDE LA APLICACIÓN
self.addEventListener('message', async (event) => {
  const data = event.data;
  if (!data) return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  // Estadísticas de caché para el visor e inspector PWA
  if (data.type === 'GET_CACHE_STATS') {
    try {
      const imgCache = await caches.open(IMAGE_CACHE);
      const staticCache = await caches.open(STATIC_CACHE);
      const shellCache = await caches.open(SHELL_CACHE);
      const catalogCache = await caches.open(CATALOG_CACHE);
      const imgKeys = await imgCache.keys();
      const staticKeys = await staticCache.keys();
      const shellKeys = await shellCache.keys();
      const catalogKeys = await catalogCache.keys();

      const reply = {
        type: 'CACHE_STATS_RESULT',
        imagesCount: imgKeys.length,
        staticCount: staticKeys.length,
        navCount: shellKeys.length + catalogKeys.length,
        version: VERSION
      };

      if (event.source && typeof event.source.postMessage === 'function') {
        event.source.postMessage(reply);
      }
    } catch (_e) {}
    return;
  }

  // Limpieza controlada de caché de imágenes
  if (data.type === 'CLEAR_IMAGE_CACHE') {
    try {
      await caches.delete(IMAGE_CACHE);
      await caches.open(IMAGE_CACHE);
      if (event.source && typeof event.source.postMessage === 'function') {
        event.source.postMessage({ type: 'CLEAR_IMAGE_CACHE_COMPLETE' });
      }
    } catch (_e) {}
    return;
  }

  // Limpieza total y reinicio
  if (data.type === 'CLEAR_ALL_CACHES') {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
      if (event.source && typeof event.source.postMessage === 'function') {
        event.source.postMessage({ type: 'CLEAR_ALL_CACHES_COMPLETE' });
      }
    } catch (_e) {}
    return;
  }

  // Sincronizar catálogo directamente desde la aplicación para disponibilidad inmediata sin conexión
  if (data.type === 'CACHE_CATALOG_DATA') {
    try {
      const { storeId, store, products, categories } = data;
      const cache = await caches.open(CATALOG_CACHE);

      if (store) {
        const storeRes = new Response(JSON.stringify(store), {
          status: 200,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
        if (storeId) {
          await cache.put(new Request(`/api/stores/${storeId}`), storeRes.clone());
        }
        if (store.id) {
          await cache.put(new Request(`/api/stores/${store.id}`), storeRes.clone());
        }
        if (store.slug) {
          await cache.put(new Request(`/api/stores/${store.slug}`), storeRes.clone());
        }
      }

      if (Array.isArray(products) && products.length > 0) {
        const prodRes = new Response(JSON.stringify(products), {
          status: 200,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
        if (storeId) {
          await cache.put(new Request(`/api/products/${storeId}`), prodRes.clone());
          await cache.put(new Request(`/api/stores/${storeId}/products`), prodRes.clone());
          await cache.put(new Request(`/api/stores/${storeId}/products?scope=public`), prodRes.clone());
        }
        if (store && store.slug) {
          await cache.put(new Request(`/api/products/${store.slug}`), prodRes.clone());
          await cache.put(new Request(`/api/stores/${store.slug}/products`), prodRes.clone());
          await cache.put(new Request(`/api/stores/${store.slug}/products?scope=public`), prodRes.clone());
        }
        await cache.put(new Request('/api/market-products'), prodRes.clone());
        await cache.put(new Request('/api/market/products'), prodRes.clone());
      }

      if (Array.isArray(categories) && categories.length > 0 && storeId) {
        const catRes = new Response(JSON.stringify(categories), {
          status: 200,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
        await cache.put(new Request(`/api/categories/${storeId}`), catRes.clone());
        await cache.put(new Request(`/api/stores/${storeId}/categories`), catRes.clone());
        if (store && store.slug) {
          await cache.put(new Request(`/api/categories/${store.slug}`), catRes.clone());
          await cache.put(new Request(`/api/stores/${store.slug}/categories`), catRes.clone());
        }
      }
    } catch (err) {
      console.warn('[SW PaTí] Aviso al guardar catálogo en caché:', err);
    }
    return;
  }

  // Precacheo por lotes controlados de URLs de imágenes para no saturar la red móvil
  if (data.type === 'PRECACHE_URLS' || data.type === 'CACHE_URLS') {
    const urls = Array.isArray(data.urls) ? data.urls.filter((u) => u && typeof u === 'string' && u.startsWith('http')) : [];
    const cache = await caches.open(IMAGE_CACHE);

    // Procesar en tandas de 4 simultáneas
    const BATCH_SIZE = 4;
    for (let i = 0; i < urls.length; i += BATCH_SIZE) {
      const batch = urls.slice(i, i + BATCH_SIZE);
      await Promise.allSettled(
        batch.map(async (url) => {
          try {
            const match = await cache.match(url);
            if (!match) {
              const controller = new AbortController();
              const timer = setTimeout(() => controller.abort(), 3000);
              const res = await fetch(url, { mode: 'no-cors', signal: controller.signal });
              clearTimeout(timer);
              if (res) await cache.put(url, res);
            }
          } catch (_e) {}
        })
      );
    }

    pruneCache(IMAGE_CACHE, MAX_IMAGE_CACHE_ENTRIES);

    if (event.source && typeof event.source.postMessage === 'function') {
      event.source.postMessage({ type: 'PRECACHE_URLS_COMPLETE' });
    }
  }
});
