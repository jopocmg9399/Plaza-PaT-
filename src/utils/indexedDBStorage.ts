/**
 * PaTí - Motor de Persistencia Offline Avanzado con IndexedDB y Sincronización Automática con Firestore
 * 
 * Permite:
 * 1. Almacenar el carrito de compras en IndexedDB con tolerancia a cuotas y límites de almacenamiento móvil.
 * 2. Guardar pedidos realizados sin conexión en una cola persistente de IndexedDB.
 * 3. Sincronizar automáticamente pedidos y carrito con Cloud Firestore y el servidor cuando se recupera la conexión.
 */

import { CartItem } from '../types';
import { db } from '../firebase';
import { 
  collection, 
  doc, 
  setDoc, 
  getDocs, 
  query, 
  where, 
  limit, 
  writeBatch, 
  serverTimestamp 
} from 'firebase/firestore';
import { toast } from 'sonner';

export interface PendingOfflineOrder {
  tempId: string;
  storeId: string;
  orderData: any;
  items: any[];
  createdAt: number;
  syncAttempts?: number;
  lastAttemptAt?: number;
}

const DB_NAME = 'PatiOfflineDB';
const DB_VERSION = 3;

const STORES = {
  CART: 'cart_items',
  PENDING_ORDERS: 'pending_orders',
  METADATA: 'offline_metadata'
} as const;

let dbPromise: Promise<IDBDatabase> | null = null;

/**
 * Abre y mantiene la conexión a la base de datos IndexedDB
 */
export function openPatiDB(): Promise<IDBDatabase> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.reject(new Error('IndexedDB no está disponible en este entorno.'));
  }

  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise((resolve, reject) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onblocked = () => {
        console.warn('[IndexedDB] Conexión en espera: otra pestaña mantiene abierta una versión antigua.');
      };

      request.onupgradeneeded = (event) => {
        const idb = request.result;
        
        // 1. Almacén para ítems individuales del carrito
        if (!idb.objectStoreNames.contains(STORES.CART)) {
          const cartStore = idb.createObjectStore(STORES.CART, { keyPath: 'cartKey' });
          cartStore.createIndex('storeId', 'storeId', { unique: false });
          cartStore.createIndex('updatedAt', 'updatedAt', { unique: false });
        }

        // 2. Almacén para pedidos en cola sin conexión
        if (!idb.objectStoreNames.contains(STORES.PENDING_ORDERS)) {
          const orderStore = idb.createObjectStore(STORES.PENDING_ORDERS, { keyPath: 'tempId' });
          orderStore.createIndex('storeId', 'storeId', { unique: false });
          orderStore.createIndex('createdAt', 'createdAt', { unique: false });
          orderStore.createIndex('syncAttempts', 'syncAttempts', { unique: false });
        }

        // 3. Metadatos generales (última tienda, timestamp, etc.)
        if (!idb.objectStoreNames.contains(STORES.METADATA)) {
          idb.createObjectStore(STORES.METADATA, { keyPath: 'key' });
        }
      };

      request.onsuccess = () => {
        const idb = request.result;
        idb.onclose = () => {
          dbPromise = null;
        };
        resolve(idb);
      };

      request.onerror = () => {
        dbPromise = null;
        reject(request.error || new Error('Error al abrir IndexedDB'));
      };
    } catch (err) {
      dbPromise = null;
      reject(err);
    }
  });

  return dbPromise;
}

// ==========================================
// SECCIÓN 1: PERSISTENCIA DEL CARRITO EN INDEXEDDB
// ==========================================

export interface IndexedDBCartRecord {
  cartKey: string;
  item: CartItem;
  storeId: string;
  updatedAt: number;
}

/**
 * Guarda los ítems actuales del carrito en IndexedDB
 */
export async function saveCartToIndexedDB(items: CartItem[]): Promise<void> {
  try {
    const idb = await openPatiDB();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction([STORES.CART, STORES.METADATA], 'readwrite');
      const cartStore = tx.objectStore(STORES.CART);
      const metaStore = tx.objectStore(STORES.METADATA);

      // Limpiar ítems previos y guardar la lista actual
      const clearReq = cartStore.clear();

      clearReq.onsuccess = () => {
        const now = Date.now();
        if (Array.isArray(items) && items.length > 0) {
          for (const item of items) {
            const cartKey = `${item.productId}_${item.optionId || 'base'}`;
            cartStore.put({
              cartKey,
              item,
              storeId: item.storeId,
              updatedAt: now
            });
          }
        }

        // Guardar metadatos del carrito
        metaStore.put({
          key: 'cart_snapshot',
          itemCount: items?.length || 0,
          lastStoreId: items?.[0]?.storeId || null,
          savedAt: now
        });
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(new Error('Transacción de guardado de carrito abortada.'));
    });
  } catch (err) {
    // Si IndexedDB falla o está deshabilitado en modo privado estricto, continuar con localStorage sin romper la app
    console.warn('[IndexedDB] Aviso al guardar carrito:', err);
  }
}

/**
 * Recupera los ítems del carrito guardados en IndexedDB
 */
export async function getCartFromIndexedDB(): Promise<CartItem[]> {
  try {
    const idb = await openPatiDB();
    return new Promise((resolve) => {
      const tx = idb.transaction([STORES.CART, STORES.METADATA], 'readonly');
      const cartStore = tx.objectStore(STORES.CART);
      const metaStore = tx.objectStore(STORES.METADATA);

      const metaReq = metaStore.get('cart_snapshot');
      
      metaReq.onsuccess = () => {
        const meta = metaReq.result;
        // Si el snapshot indica 0 ítems, respetar carrito vacío
        if (meta && meta.itemCount === 0) {
          resolve([]);
          return;
        }

        const request = cartStore.getAll();
        request.onsuccess = () => {
          const records = request.result as IndexedDBCartRecord[];
          if (Array.isArray(records) && records.length > 0) {
            const items = records.map(r => r.item).filter(Boolean);
            resolve(items);
          } else {
            resolve([]);
          }
        };

        request.onerror = () => resolve([]);
      };

      metaReq.onerror = () => {
        const request = cartStore.getAll();
        request.onsuccess = () => {
          const records = request.result as IndexedDBCartRecord[];
          if (Array.isArray(records) && records.length > 0) {
            resolve(records.map(r => r.item).filter(Boolean));
          } else {
            resolve([]);
          }
        };
        request.onerror = () => resolve([]);
      };
    });
  } catch (err) {
    console.warn('[IndexedDB] Aviso al leer carrito de IndexedDB:', err);
    return [];
  }
}

/**
 * Vacía el carrito en IndexedDB
 */
export async function clearCartInIndexedDB(): Promise<void> {
  try {
    const idb = await openPatiDB();
    return new Promise((resolve) => {
      const tx = idb.transaction([STORES.CART, STORES.METADATA], 'readwrite');
      tx.objectStore(STORES.CART).clear();
      tx.objectStore(STORES.METADATA).put({
        key: 'cart_snapshot',
        itemCount: 0,
        lastStoreId: null,
        savedAt: Date.now()
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (err) {
    console.warn('[IndexedDB] Aviso al limpiar carrito de IndexedDB:', err);
  }
}

// ==========================================
// SECCIÓN 2: COLA DE PEDIDOS SIN CONEXIÓN (PENDING ORDERS)
// ==========================================

/**
 * Guarda un pedido realizado sin conexión en IndexedDB con soporte multi-pestaña y respaldo inmediato
 */
export async function savePendingOrderToIndexedDB(order: PendingOfflineOrder): Promise<void> {
  try {
    const idb = await openPatiDB();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(STORES.PENDING_ORDERS, 'readwrite');
      const orderStore = tx.objectStore(STORES.PENDING_ORDERS);
      const safeOrder: PendingOfflineOrder = {
        ...order,
        syncAttempts: order.syncAttempts || 0,
        createdAt: order.createdAt || Date.now()
      };
      orderStore.put(safeOrder);

      tx.oncomplete = () => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('pati_offline_order_saved', { detail: safeOrder }));
        }
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('[IndexedDB] Aviso al guardar pedido pendiente:', err);
  }
}

/**
 * Obtiene todos los pedidos pendientes en cola de IndexedDB
 */
export async function getPendingOrdersFromIndexedDB(): Promise<PendingOfflineOrder[]> {
  try {
    const idb = await openPatiDB();
    return new Promise((resolve) => {
      const tx = idb.transaction(STORES.PENDING_ORDERS, 'readonly');
      const orderStore = tx.objectStore(STORES.PENDING_ORDERS);
      const request = orderStore.getAll();

      request.onsuccess = () => {
        resolve(request.result || []);
      };

      request.onerror = () => {
        resolve([]);
      };
    });
  } catch (err) {
    console.warn('[IndexedDB] Aviso al leer pedidos pendientes:', err);
    return [];
  }
}

/**
 * Elimina un pedido sincronizado de IndexedDB
 */
export async function removePendingOrderFromIndexedDB(tempId: string): Promise<void> {
  try {
    const idb = await openPatiDB();
    return new Promise((resolve) => {
      const tx = idb.transaction(STORES.PENDING_ORDERS, 'readwrite');
      const orderStore = tx.objectStore(STORES.PENDING_ORDERS);
      orderStore.delete(tempId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (err) {
    console.warn('[IndexedDB] Aviso al eliminar pedido sincronizado:', err);
  }
}

/**
 * Devuelve el total de pedidos pendientes combinando IndexedDB y localStorage
 */
export async function getTotalPendingOfflineOrdersCount(): Promise<number> {
  const fromIDB = await getPendingOrdersFromIndexedDB();
  let fromLocal: any[] = [];
  try {
    const raw = localStorage.getItem('pati_pending_offline_orders');
    if (raw) fromLocal = JSON.parse(raw);
  } catch (e) {}

  const mergedIds = new Set<string>();
  fromIDB.forEach(o => {
    if (o && o.tempId) mergedIds.add(o.tempId);
  });
  fromLocal.forEach(o => {
    if (o && o.tempId) mergedIds.add(o.tempId);
  });
  return mergedIds.size;
}

// ==========================================
// SECCIÓN 3: MOTOR DE SINCRONIZACIÓN AUTOMÁTICA CON FIRESTORE
// ==========================================

let isSyncing = false;

/**
 * Comprueba si existe conexión de red real y activa
 */
async function checkRealNetworkOnline(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), 3000);
  try {
    const res = await fetch('/api/ping', {
      method: 'GET',
      cache: 'no-store',
      signal: controller?.signal,
    });
    return res.ok;
  } catch {
    // Si /api/ping no responde, pero navigator.onLine es true, permitimos intentar sincronizar con Firestore
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sincroniza automáticamente todos los pedidos pendientes de IndexedDB y localStorage con Cloud Firestore
 */
export async function syncPendingOrdersWithFirestore(): Promise<{
  syncedCount: number;
  remainingCount: number;
}> {
  if (isSyncing) {
    return { syncedCount: 0, remainingCount: 0 };
  }

  const isActuallyOnline = await checkRealNetworkOnline();
  if (!isActuallyOnline) {
    return { syncedCount: 0, remainingCount: 0 };
  }

  isSyncing = true;

  try {
    // 1. Obtener pedidos desde IndexedDB
    const idbOrders = await getPendingOrdersFromIndexedDB();

    // 2. Obtener pedidos desde localStorage (para compatibilidad total con registros anteriores)
    let localOrders: PendingOfflineOrder[] = [];
    try {
      const raw = localStorage.getItem('pati_pending_offline_orders');
      if (raw) localOrders = JSON.parse(raw);
    } catch (e) {}

    // 3. Unificar y desduplicar por tempId
    const orderMap = new Map<string, PendingOfflineOrder>();
    for (const ord of [...idbOrders, ...localOrders]) {
      if (ord && ord.tempId) {
        orderMap.set(ord.tempId, ord);
      }
    }

    const allOrdersToSync = Array.from(orderMap.values());
    if (allOrdersToSync.length === 0) {
      isSyncing = false;
      return { syncedCount: 0, remainingCount: 0 };
    }

    console.log(`[IndexedDB Sync] 📡 Iniciando sincronización de ${allOrdersToSync.length} pedido(s) sin conexión con Firestore...`);

    let syncedCount = 0;

    for (const pending of allOrdersToSync) {
      const { tempId, storeId, orderData, items } = pending;
      let orderSyncedSuccessfully = false;

      // 4. Intentar sincronizar con Cloud Firestore
      try {
        const batch = writeBatch(db);
        const orderRef = doc(collection(db, 'orders'));

        const finalOrderData = {
          ...orderData,
          items: orderData.items || items || [],
          offlineSyncedFromTempId: tempId,
          createdAt: serverTimestamp(),
          syncedAt: serverTimestamp()
        };

        // Buscar cliente existente para no duplicar historial
        let clientRef;
        let nextOrders = 1;
        let nextSpentCUP = Number(orderData.totalCUP) || 0;
        let nextSpentMLC = Number(orderData.totalMLC) || 0;
        let isNewClient = true;

        if (orderData.customerPhone) {
          try {
            const clientQuery = query(
              collection(db, 'clients'),
              where('storeId', '==', storeId),
              where('phone', '==', orderData.customerPhone),
              limit(1)
            );
            const clientSnapshot = await Promise.race([
              getDocs(clientQuery),
              new Promise<any>((_, reject) => setTimeout(() => reject(new Error('Client lookup timeout')), 3500))
            ]);

            if (clientSnapshot && !clientSnapshot.empty) {
              const clientDoc = clientSnapshot.docs[0];
              clientRef = doc(db, 'clients', clientDoc.id);
              const cData = clientDoc.data();
              nextOrders = (cData.totalOrders || 0) + 1;
              nextSpentCUP = (cData.totalSpentCUP || 0) + nextSpentCUP;
              nextSpentMLC = (cData.totalSpentMLC || 0) + nextSpentMLC;
              isNewClient = false;
            }
          } catch (cErr) {
            // Continuar con creación estándar si la búsqueda de clientes falla
          }
        }

        if (!clientRef) {
          clientRef = doc(collection(db, 'clients'));
        }

        if (isNewClient) {
          batch.set(clientRef, {
            storeId,
            name: orderData.customerName || 'Cliente',
            phone: orderData.customerPhone || '',
            address: orderData.customerAddress || '',
            totalOrders: nextOrders,
            totalSpentCUP: nextSpentCUP,
            totalSpentMLC: nextSpentMLC,
            createdAt: serverTimestamp(),
            lastOrderDate: serverTimestamp()
          });
        } else {
          batch.update(clientRef, {
            name: orderData.customerName || 'Cliente',
            address: orderData.customerAddress || '',
            totalOrders: nextOrders,
            totalSpentCUP: nextSpentCUP,
            totalSpentMLC: nextSpentMLC,
            lastOrderDate: serverTimestamp()
          });
        }

        // Crear documento del pedido
        batch.set(orderRef, finalOrderData);

        // Registrar entrada de inventario
        const inventoryRef = doc(collection(db, 'inventory_entries'));
        batch.set(inventoryRef, {
          storeId,
          type: 'sale',
          source: 'checkout_offline_sync',
          orderId: orderRef.id,
          tempOfflineId: tempId,
          itemsCount: items?.length || 0,
          totalCUP: nextSpentCUP,
          totalMLC: nextSpentMLC,
          createdAt: serverTimestamp()
        });

        // Ejecutar escritura atómica en Firestore con timeout que RECHAZA en caso de retraso para evitar falsos positivos
        await Promise.race([
          batch.commit(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Tiempo de espera agotado al sincronizar con Firestore')), 9000))
        ]);

        orderSyncedSuccessfully = true;
      } catch (firestoreErr) {
        console.warn(`[IndexedDB Sync] Aviso en sincronización Firestore para pedido ${tempId}:`, firestoreErr);

        // 5. Respaldo secundario en el servidor Express si Firestore no pudo responder
        try {
          const sRes = await Promise.race([
            fetch('/api/orders', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ...orderData,
                tempId,
                items: orderData.items || items || [],
                storeId,
                syncedAt: Date.now()
              })
            }),
            new Promise<Response>((_, reject) => setTimeout(() => reject(new Error('Timeout /api/orders')), 5000))
          ]);
          if (sRes.ok) {
            orderSyncedSuccessfully = true;
          }
        } catch (serverErr) {
          // Mantener orden pendiente para reintento
        }
      }

      // 6. Si se sincronizó de verdad (Firestore o Servidor), eliminar de la cola offline
      if (orderSyncedSuccessfully) {
        await removePendingOrderFromIndexedDB(tempId);
        removePendingOrderFromLocalStorage(tempId);
        syncedCount++;
      } else {
        // Incrementar contador de intentos y hora para reintentar más adelante
        try {
          const idb = await openPatiDB();
          const tx = idb.transaction(STORES.PENDING_ORDERS, 'readwrite');
          tx.objectStore(STORES.PENDING_ORDERS).put({
            ...pending,
            syncAttempts: (pending.syncAttempts || 0) + 1,
            lastAttemptAt: Date.now()
          });
        } catch (e) {}
      }
    }

    const remainingCount = allOrdersToSync.length - syncedCount;

    // 7. Notificar al usuario si se sincronizaron pedidos con éxito
    if (syncedCount > 0) {
      toast.success(`¡Conexión restaurada! Se han sincronizado ${syncedCount} pedido(s) con la nube.`, {
        id: 'offline-orders-synced',
        duration: 5000,
        icon: '☁️'
      });

      // Disparar evento para que componentes como el Carrito o el Dashboard se refresquen
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('pati_offline_orders_synced', {
            detail: { syncedCount, remainingCount }
          })
        );
      }
    }

    return { syncedCount, remainingCount };
  } catch (err) {
    console.error('[IndexedDB Sync] Error general en sincronización:', err);
    return { syncedCount: 0, remainingCount: 0 };
  } finally {
    isSyncing = false;
  }
}

function removePendingOrderFromLocalStorage(tempId: string) {
  try {
    const raw = localStorage.getItem('pati_pending_offline_orders');
    if (raw) {
      const parsed: any[] = JSON.parse(raw);
      const filtered = parsed.filter(o => o.tempId !== tempId);
      localStorage.setItem('pati_pending_offline_orders', JSON.stringify(filtered));
    }
  } catch (e) {}
}

// ==========================================
// SECCIÓN 4: INICIALIZADOR DE ESCUCHAS DE CONEXIÓN
// ==========================================

let listenersInitialized = false;

/**
 * Activa las escuchas de recuperación de conexión automática en segundo plano
 */
export function initOfflineSyncListeners() {
  if (typeof window === 'undefined' || listenersInitialized) return;
  listenersInitialized = true;

  // Escuchar cuando el navegador vuelve a tener red
  window.addEventListener('online', () => {
    console.log('[IndexedDB Sync] 🌐 Conexión detectada. Sincronizando datos automáticamente...');
    setTimeout(() => {
      syncPendingOrdersWithFirestore().catch(() => {});
    }, 1200);
  });

  // Escuchar cuando el usuario regresa a la pestaña (por si la red se reactivó mientras estaba en segundo plano)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && navigator.onLine) {
      syncPendingOrdersWithFirestore().catch(() => {});
    }
  });

  // Si ya estamos online al arrancar, ejecutar una comprobación rápida
  if (navigator.onLine) {
    setTimeout(() => {
      syncPendingOrdersWithFirestore().catch(() => {});
    }, 2500);
  }
}
