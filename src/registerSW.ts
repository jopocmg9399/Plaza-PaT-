import { syncPendingOfflineOrders } from './utils/offlineCache';
import { toast } from 'sonner';

let swRegistration: ServiceWorkerRegistration | null = null;

/**
 * Registra el Service Worker de PaTí para habilitar capacidades offline completas,
 * navegación persistente del catálogo y mantenimiento del carrito sin conexión.
 */
export function registerServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  // Registrar después de la carga inicial para no competir con el primer render
  const hadController = Boolean(navigator.serviceWorker.controller);
  const register = () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        swRegistration = registration;
        registration.update().catch(() => {});

        // Comprobar si hay una nueva versión del Service Worker instalándose
        registration.addEventListener('updatefound', () => {
          const installingWorker = registration.installing;
          if (installingWorker) {
            installingWorker.addEventListener('statechange', () => {
              if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
                // Notificar que hay nueva versión y activar de inmediato
                installingWorker.postMessage({ type: 'SKIP_WAITING' });
              }
            });
          }
        });

        // Despachar evento para que componentes reactivos sepan que SW está listo
        window.dispatchEvent(new CustomEvent('pati_sw_registered', { detail: { registration } }));

        // Si estamos online al iniciar, sincronizar pedidos offline previos
        if (navigator.onLine) {
          syncPendingOfflineOrders().catch(() => {});
        }
      })
      .catch((error) => {
        console.warn('[SW] Aviso en registro de Service Worker:', error);
      });

    // Controlar recarga única si una versión previa del Service Worker fue reemplazada
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!refreshing) {
        refreshing = true;
        window.dispatchEvent(new CustomEvent('pati_sw_controller_changed'));
        if (hadController) {
          try {
            const reloadKey = 'pati_sw_reloaded_v12_3_4';
            if (!sessionStorage.getItem(reloadKey)) {
              sessionStorage.setItem(reloadKey, '1');
              window.location.reload();
            }
          } catch {
            // ignore storage restrictions
          }
        }
      }
    });
  };

  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register);
  }

  // Escuchar transiciones de conexión de red
  window.addEventListener('online', () => {
    toast.success('¡Conexión restablecida! Sincronizando catálogo y pedidos pendientes.', {
      id: 'network-status',
      duration: 4000,
      icon: '⚡'
    });
    syncPendingOfflineOrders().catch(() => {});
    window.dispatchEvent(new CustomEvent('pati_network_status_change', { detail: { isOnline: true } }));
  });

  window.addEventListener('offline', () => {
    toast.warning('Modo sin conexión activado. Tu catálogo guardado y carrito siguen 100% operativos.', {
      id: 'network-status',
      duration: 6000,
      icon: '📦'
    });
    window.dispatchEvent(new CustomEvent('pati_network_status_change', { detail: { isOnline: false } }));
  });
}

/**
 * Envía una lista de URLs de imágenes o activos al Service Worker para precachear en fondo
 */
export function precacheUrlsWithSW(urls: string[]) {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  const validUrls = (urls || []).filter((u) => u && typeof u === 'string' && u.startsWith('http'));
  if (validUrls.length === 0) return;

  if (navigator.serviceWorker.controller) {
    navigator.serviceWorker.controller.postMessage({
      type: 'PRECACHE_URLS',
      urls: validUrls
    });
  } else {
    // Si aún no hay controller activo, esperar a que esté listo
    navigator.serviceWorker.ready.then((reg) => {
      if (reg.active) {
        reg.active.postMessage({
          type: 'PRECACHE_URLS',
          urls: validUrls
        });
      }
    }).catch(() => {});
  }
}

/**
 * Sincroniza datos del catálogo directamente con la caché del Service Worker (Stale-While-Revalidate)
 * para garantizar acceso offline 100% inmediato.
 */
export function syncCatalogWithSW(storeId: string, store: any, products: any[], categories?: any[]) {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  const payload = {
    type: 'CACHE_CATALOG_DATA',
    storeId,
    store,
    products,
    categories
  };

  if (navigator.serviceWorker.controller) {
    navigator.serviceWorker.controller.postMessage(payload);
  } else {
    navigator.serviceWorker.ready.then((reg) => {
      if (reg.active) {
        reg.active.postMessage(payload);
      }
    }).catch(() => {});
  }
}

/**
 * Consulta si el Service Worker está activo en la página actual
 */
export function isServiceWorkerActive(): boolean {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return false;
  return Boolean(navigator.serviceWorker.controller);
}

/**
 * Obtiene la referencia a la registración actual
 */
export function getSWRegistration(): ServiceWorkerRegistration | null {
  return swRegistration;
}
