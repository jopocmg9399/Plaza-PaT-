import { Store, Product, Category, StoreCoupon } from '../types';
import { db, getAuthHeaders } from '../firebase';
import { collection, doc, writeBatch, serverTimestamp, increment, query, where, getDocs, limit } from 'firebase/firestore';
import { toast } from 'sonner';
import { 
  SEEDED_TRIAL_STORE, 
  SEEDED_TRIAL_CATEGORIES, 
  SEEDED_TRIAL_PRODUCTS,
  TRIAL_STORE_ID,
  TRIAL_STORE_SLUG,
  TRIAL_OWNER_UID,
  normalizeOfficialDemoStore,
  normalizeOfficialDemoCatalogProducts
} from '../data/trialStoreData';
import { PLATFORM_CATEGORIES } from '../data/platformCategories';
import { deduplicateProducts, deduplicateStores, normalizeProductName } from './productDeduplication';
import { 
  savePendingOrderToIndexedDB, 
  removePendingOrderFromIndexedDB,
  syncPendingOrdersWithFirestore 
} from './indexedDBStorage';
import { sanitizeDemoProductData } from './productImageSanitizer';

const STORE_CACHE_PREFIX = 'pati_offline_store_';
const PRODUCTS_CACHE_PREFIX = 'pati_offline_products_';
const CATS_CACHE_PREFIX = 'pati_offline_cats_';
const PENDING_ORDERS_KEY = 'pati_pending_offline_orders';
const DELETED_PRODUCTS_CACHE_PREFIX = 'pati_deleted_product_ids_';
const ALL_DELETED_PRODUCTS_KEY = 'pati_all_deleted_product_ids';
const COUPONS_CACHE_PREFIX = 'pati_offline_coupons_';

export interface PendingOfflineOrder {
  tempId: string;
  storeId: string;
  orderData: any;
  items: any[];
  createdAt: number;
}

const ALL_STORES_CACHE_KEY = 'pati_all_stores';
const LOCAL_USER_STORES_KEY = 'pati_local_user_stores';
const DELETED_STORES_KEY = 'pati_deleted_store_ids';
const STORE_CLEANUP_EPOCH_KEY = 'pati_store_cleanup_epoch';

export function getDeletedStoreIds(): Set<string> {
  const result = new Set<string>();
  try {
    if (typeof window === 'undefined') return result;
    const raw = localStorage.getItem(DELETED_STORES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        parsed.forEach((id) => {
          if (id) result.add(String(id).toLowerCase().trim());
        });
      }
    }
  } catch (e) {
    console.warn('Error reading deleted store IDs:', e);
  }
  return result;
}

export function isStoreDeleted(storeOrId: Store | string | null | undefined): boolean {
  if (!storeOrId) return false;
  const deleted = getDeletedStoreIds();
  if (deleted.size === 0) return false;
  if (typeof storeOrId === 'string') {
    return deleted.has(storeOrId.toLowerCase().trim());
  }
  const idClean = storeOrId.id ? String(storeOrId.id).toLowerCase().trim() : '';
  const slugClean = storeOrId.slug ? String(storeOrId.slug).toLowerCase().trim() : '';
  return (Boolean(idClean) && deleted.has(idClean)) || (Boolean(slugClean) && deleted.has(slugClean));
}

export function recordDeletedStoreIds(idsOrSlugs: (string | undefined | null)[]) {
  try {
    if (typeof window === 'undefined') return;
    const current = getDeletedStoreIds();
    let added = false;
    idsOrSlugs.forEach((val) => {
      if (val) {
        const clean = String(val).toLowerCase().trim();
        if (clean && !current.has(clean)) {
          current.add(clean);
          added = true;
        }
      }
    });
    if (added || !localStorage.getItem(DELETED_STORES_KEY)) {
      localStorage.setItem(DELETED_STORES_KEY, JSON.stringify(Array.from(current)));
    }
  } catch (e) {
    console.warn('Error recording deleted store IDs:', e);
  }
}

export function unrecordDeletedStoreIds(idsOrSlugs: (string | undefined | null)[]) {
  try {
    if (typeof window === 'undefined') return;
    const current = getDeletedStoreIds();
    let changed = false;
    idsOrSlugs.forEach((val) => {
      if (val) {
        const clean = String(val).toLowerCase().trim();
        if (clean && current.has(clean)) {
          current.delete(clean);
          changed = true;
        }
      }
    });
    if (changed) {
      localStorage.setItem(DELETED_STORES_KEY, JSON.stringify(Array.from(current)));
    }
  } catch (e) {
    console.warn('Error unrecording deleted store IDs:', e);
  }
}

function purgeStoreCachesByIds(idsOrSlugs: Set<string>) {
  if (idsOrSlugs.size === 0 || typeof window === 'undefined') return;
  try {
    const rawUser = localStorage.getItem(LOCAL_USER_STORES_KEY);
    if (rawUser) {
      const parsed: Store[] = JSON.parse(rawUser) || [];
      const filtered = parsed.filter((s) => {
        const sid = (s?.id || '').toLowerCase().trim();
        const sslug = (s?.slug || '').toLowerCase().trim();
        return !idsOrSlugs.has(sid) && (!sslug || !idsOrSlugs.has(sslug));
      });
      localStorage.setItem(LOCAL_USER_STORES_KEY, JSON.stringify(filtered));
    }

    const rawAll = localStorage.getItem(ALL_STORES_CACHE_KEY);
    if (rawAll) {
      const parsed: Store[] = JSON.parse(rawAll) || [];
      const filtered = parsed.filter((s) => {
        const sid = (s?.id || '').toLowerCase().trim();
        const sslug = (s?.slug || '').toLowerCase().trim();
        return !idsOrSlugs.has(sid) && (!sslug || !idsOrSlugs.has(sslug));
      });
      localStorage.setItem(ALL_STORES_CACHE_KEY, JSON.stringify(filtered));
    }

    idsOrSlugs.forEach((key) => {
      if (!key) return;
      localStorage.removeItem(`${STORE_CACHE_PREFIX}${key}`);
      localStorage.removeItem(`${PRODUCTS_CACHE_PREFIX}${key}`);
      localStorage.removeItem(`${CATS_CACHE_PREFIX}${key}`);
      localStorage.removeItem(`${COUPONS_CACHE_PREFIX}${key}`);
    });

    const rawMarket = localStorage.getItem('pati_offline_market_products');
    if (rawMarket) {
      const parsedProds = JSON.parse(rawMarket) || [];
      if (Array.isArray(parsedProds)) {
        const filteredProds = parsedProds.filter((p: any) => {
          const psid = (p?.storeId || '').toLowerCase().trim();
          const psslug = (p?.storeSlug || '').toLowerCase().trim();
          return !idsOrSlugs.has(psid) && (!psslug || !idsOrSlugs.has(psslug));
        });
        if (filteredProds.length !== parsedProds.length) {
          localStorage.setItem('pati_offline_market_products', JSON.stringify(filteredProds));
        }
      }
    }
  } catch (e) {
    console.warn('Error purging store caches:', e);
  }
}

/**
 * Reconcile browser localStorage stores with the server's deleted store list & cleanupEpoch
 * so deleted or stale stores are removed across all tabs/browsers.
 */
export function reconcileDeletedStoresFromServer(
  serverDeletedIds: string[] = [],
  cleanupEpoch?: number,
  authoritativeStores?: Store[]
) {
  try {
    if (typeof window === 'undefined') return;
    let changed = false;

    if (Array.isArray(serverDeletedIds) && serverDeletedIds.length > 0) {
      const prevSize = getDeletedStoreIds().size;
      recordDeletedStoreIds(serverDeletedIds);
      const nextSet = getDeletedStoreIds();
      if (nextSet.size !== prevSize) {
        changed = true;
      }
      purgeStoreCachesByIds(nextSet);
    }

    if (typeof cleanupEpoch === 'number' && cleanupEpoch > 0) {
      const prevEpoch = Number(localStorage.getItem(STORE_CLEANUP_EPOCH_KEY) || '0');
      if (cleanupEpoch > prevEpoch) {
        if (Array.isArray(authoritativeStores) && authoritativeStores.length > 0) {
          const allowedKeys = new Set<string>();
          authoritativeStores.forEach((s) => {
            if (s?.id) allowedKeys.add(s.id.toLowerCase().trim());
            if (s?.slug) allowedKeys.add(s.slug.toLowerCase().trim());
          });

          const localUserIds = new Set<string>();
          try {
            const rawLocalUsers = localStorage.getItem(LOCAL_USER_STORES_KEY);
            const arrLocalUsers: Store[] = rawLocalUsers ? JSON.parse(rawLocalUsers) || [] : [];
            arrLocalUsers.forEach((s) => {
              if (s?.id) localUserIds.add(s.id.toLowerCase().trim());
              if (s?.slug) localUserIds.add(s.slug.toLowerCase().trim());
            });
          } catch {}

          const toRemove = new Set<string>();
          const inspectRaw = (storageKey: string) => {
            const raw = localStorage.getItem(storageKey);
            if (!raw) return;
            const arr: Store[] = JSON.parse(raw) || [];
            arr.forEach((s) => {
              const sid = (s?.id || '').toLowerCase().trim();
              const sslug = (s?.slug || '').toLowerCase().trim();
              const isAllowed = (sid && allowedKeys.has(sid)) || (sslug && allowedKeys.has(sslug));
              const isUserOwnedLocal =
                sid.startsWith('store_') ||
                Boolean(s?.isTrial) ||
                (sid && localUserIds.has(sid)) ||
                (sslug && localUserIds.has(sslug));
              if (!isAllowed && !isUserOwnedLocal) {
                if (sid) toRemove.add(sid);
                if (sslug) toRemove.add(sslug);
              }
            });
          };

          inspectRaw(ALL_STORES_CACHE_KEY);

          if (toRemove.size > 0) {
            recordDeletedStoreIds(Array.from(toRemove));
            purgeStoreCachesByIds(toRemove);
            changed = true;
          }
        }
        localStorage.setItem(STORE_CLEANUP_EPOCH_KEY, String(cleanupEpoch));
      }
    }

    if (changed && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pati_stores_changed'));
      window.dispatchEvent(new CustomEvent('pati_products_changed'));
    }
  } catch (e) {
    console.warn('Error reconciling deleted stores from server:', e);
  }
}

/**
 * Persist all platform stores into localStorage for offline browsing of store directory.
 * Respects deleted store IDs so deleted stores never resurrect.
 */
export function saveAllStoresToOfflineCache(stores: Store[]) {
  try {
    const rawExisting = localStorage.getItem(ALL_STORES_CACHE_KEY);
    const existing: Store[] = rawExisting ? JSON.parse(rawExisting) : [];
    const rawUser = localStorage.getItem(LOCAL_USER_STORES_KEY);
    const userStores: Store[] = rawUser ? JSON.parse(rawUser) : [];
    const deletedIds = getDeletedStoreIds();

    const mergedMap = new Map<string, Store>();

    // 1. Keep default trial store ONLY if it hasn't been explicitly deleted
    if (!isStoreDeleted(SEEDED_TRIAL_STORE)) {
      mergedMap.set(SEEDED_TRIAL_STORE.id, SEEDED_TRIAL_STORE);
    }

    // 2. Keep existing cached stores (unless deleted)
    existing.forEach(s => {
      if (s && s.id && !deletedIds.has(s.id.toLowerCase().trim()) && !(s.slug && deletedIds.has(s.slug.toLowerCase().trim()))) {
        mergedMap.set(s.id, normalizeOfficialDemoStore(s));
      }
    });

    // 3. Keep local user stores (unless deleted)
    userStores.forEach(s => {
      if (s && s.id && !deletedIds.has(s.id.toLowerCase().trim()) && !(s.slug && deletedIds.has(s.slug.toLowerCase().trim()))) {
        mergedMap.set(s.id, normalizeOfficialDemoStore(s));
      }
    });

    // 4. Merge incoming stores from Firestore/network (unless deleted)
    stores.forEach(s => {
      if (s && s.id && !deletedIds.has(s.id.toLowerCase().trim()) && !(s.slug && deletedIds.has(s.slug.toLowerCase().trim()))) {
        const prev = mergedMap.get(s.id);
        mergedMap.set(s.id, normalizeOfficialDemoStore({ ...prev, ...s }));
      }
    });

    const finalStores = deduplicateStores(Array.from(mergedMap.values()).map(normalizeOfficialDemoStore));
    const newSerialized = JSON.stringify(finalStores);
    if (rawExisting !== newSerialized) {
      localStorage.setItem(ALL_STORES_CACHE_KEY, newSerialized);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('pati_stores_changed'));
      }
    }
  } catch (e) {
    console.warn('Error saving all stores to offline cache:', e);
  }
}

/**
 * Get all user stores saved locally (excluding deleted stores)
 */
export function getLocalUserStores(userId?: string): Store[] {
  try {
    const raw = localStorage.getItem(LOCAL_USER_STORES_KEY);
    let stores: Store[] = (raw ? JSON.parse(raw) : [])
      .map(normalizeOfficialDemoStore)
      .filter((s: Store) => s && s.id && !isStoreDeleted(s));

    // Only ensure seeded trial store if it has NOT been deleted by admin
    if (!isStoreDeleted(SEEDED_TRIAL_STORE) && !stores.some(s => s.id === TRIAL_STORE_ID || s.slug === TRIAL_STORE_SLUG)) {
      stores = [SEEDED_TRIAL_STORE, ...stores];
      try {
        localStorage.setItem(LOCAL_USER_STORES_KEY, JSON.stringify(stores));
      } catch (err) {}
    }

    stores = deduplicateStores(stores);

    if (!userId) return stores;

    const userMatches = stores.filter(s => s.ownerId === userId);
    if (userId === TRIAL_OWNER_UID && !isStoreDeleted(SEEDED_TRIAL_STORE) && !userMatches.some(s => s.id === TRIAL_STORE_ID || s.slug === TRIAL_STORE_SLUG)) {
      return deduplicateStores([...userMatches, SEEDED_TRIAL_STORE]);
    }
    return deduplicateStores(userMatches);
  } catch (e) {
    console.warn('Error reading local user stores:', e);
    if (userId && userId !== TRIAL_OWNER_UID) return [];
    return isStoreDeleted(SEEDED_TRIAL_STORE) ? [] : [SEEDED_TRIAL_STORE];
  }
}

/**
 * Save or update a user store locally with instant reactivity
 */
export function saveUserStoreLocally(store: Store) {
  try {
    // If explicitly creating/saving this store, remove any prior deletion tombstone
    unrecordDeletedStoreIds([store.id, store.slug]);

    // 1. Update user stores
    const raw = localStorage.getItem(LOCAL_USER_STORES_KEY);
    const current: Store[] = raw
      ? JSON.parse(raw)
      : (isStoreDeleted(SEEDED_TRIAL_STORE) ? [] : [SEEDED_TRIAL_STORE]);
    const existingIndex = current.findIndex(s => s.id === store.id || (s.slug && s.slug === store.slug));
    if (existingIndex >= 0) {
      current[existingIndex] = { ...current[existingIndex], ...store };
    } else {
      current.unshift(store);
    }
    localStorage.setItem(LOCAL_USER_STORES_KEY, JSON.stringify(current));

    // 2. Also ensure it exists in all stores cache
    const allRaw = localStorage.getItem(ALL_STORES_CACHE_KEY);
    const all: Store[] = allRaw
      ? JSON.parse(allRaw)
      : (isStoreDeleted(SEEDED_TRIAL_STORE) ? [] : [SEEDED_TRIAL_STORE]);
    const allIdx = all.findIndex(s => s.id === store.id || (s.slug && s.slug === store.slug));
    if (allIdx >= 0) {
      all[allIdx] = { ...all[allIdx], ...store };
    } else {
      all.unshift(store);
    }
    localStorage.setItem(ALL_STORES_CACHE_KEY, JSON.stringify(all));

    // 3. Save by slug AND by id for instant catalog resolution
    if (store.slug) {
      saveStoreToOfflineCache(store.slug, store);
    }
    if (store.id) {
      saveStoreToOfflineCache(store.id, store);
    }

    // Sincronizar en segundo plano con el servidor Express para disponibilidad en cualquier equipo
    if (typeof window !== 'undefined') {
      getAuthHeaders({ 'Content-Type': 'application/json' })
        .then((headers) =>
          fetch('/api/stores', {
            method: 'POST',
            headers,
            body: JSON.stringify(store)
          })
        )
        .catch(() => {});
    }

    // 4. Seed initial categories only if none exist (do not clone Vedado products onto new real/trial stores)
    const existingCats = getCategoriesFromOfflineCache(store.id);
    if (!existingCats || existingCats.length === 0) {
      const demoCats: Category[] = SEEDED_TRIAL_CATEGORIES.map((cat, idx) => ({
        ...cat,
        id: `cat-${store.id}-${idx + 1}`,
        storeId: store.id,
        createdAt: Date.now()
      }));
      saveCategoriesToOfflineCache(store.id, demoCats);
    }

    // 5. Notify the entire app reactively
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pati_stores_changed', { detail: store }));
    }
  } catch (e) {
    console.warn('Error saving user store locally:', e);
  }
}

/**
 * Promote a trial store to official real store locally
 */
export function promoteLocalTrialStore(storeId: string, publishImmediately: boolean = false) {
  try {
    const now = Date.now();
    const stores = getLocalUserStores();
    const updated = stores.map(s => {
      if (s.id === storeId) {
        const nextActive = publishImmediately ? true : s.active;
        return {
          ...s,
          isTrial: false,
          trialEndsAt: null,
          promotedAt: now,
          active: nextActive,
          launchedAt: nextActive ? (s.launchedAt || now) : (s.launchedAt ?? null)
        };
      }
      return s;
    });
    localStorage.setItem(LOCAL_USER_STORES_KEY, JSON.stringify(updated));

    // Also update all stores
    const all = getAllStoresFromOfflineCache();
    const updatedAll = all.map(s => {
      if (s.id === storeId) {
        const nextActive = publishImmediately ? true : s.active;
        return {
          ...s,
          isTrial: false,
          trialEndsAt: null,
          promotedAt: now,
          active: nextActive,
          launchedAt: nextActive ? (s.launchedAt || now) : (s.launchedAt ?? null)
        };
      }
      return s;
    });
    localStorage.setItem(ALL_STORES_CACHE_KEY, JSON.stringify(updatedAll));

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pati_stores_changed'));
    }
  } catch (e) {
    console.warn('Error promoting local trial store:', e);
  }
}

/**
 * Delete a local store permanently (records deletion tombstone and purges all store/product caches)
 */
export function deleteLocalStore(storeId: string, storeSlug?: string) {
  try {
    const keysToDelete = new Set<string>();
    if (storeId) keysToDelete.add(storeId.toLowerCase().trim());
    if (storeSlug) keysToDelete.add(storeSlug.toLowerCase().trim());

    // Look up matching store slug/id in existing caches before deleting so both are tombstoned
    const rawUser = localStorage.getItem(LOCAL_USER_STORES_KEY);
    const rawAll = localStorage.getItem(ALL_STORES_CACHE_KEY);
    [rawUser, rawAll].forEach((raw) => {
      if (!raw) return;
      try {
        const list: Store[] = JSON.parse(raw) || [];
        list.forEach((s) => {
          const sid = (s?.id || '').toLowerCase().trim();
          const sslug = (s?.slug || '').toLowerCase().trim();
          if ((sid && keysToDelete.has(sid)) || (sslug && keysToDelete.has(sslug))) {
            if (sid) keysToDelete.add(sid);
            if (sslug) keysToDelete.add(sslug);
          }
        });
      } catch {}
    });

    if (storeId) keysToDelete.add(storeId);
    if (storeSlug) keysToDelete.add(storeSlug);

    recordDeletedStoreIds(Array.from(keysToDelete));
    purgeStoreCachesByIds(new Set(Array.from(keysToDelete).map(k => k.toLowerCase().trim())));

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pati_stores_changed'));
      window.dispatchEvent(new CustomEvent('pati_products_changed'));
    }
  } catch (e) {
    console.warn('Error deleting local store:', e);
  }
}

/**
 * Update local store status (active, suspended, disabled)
 */
export function updateLocalStoreStatus(
  storeId: string, 
  status: 'active' | 'suspended' | 'disabled', 
  suspensionReason?: string
) {
  try {
    const stores = getLocalUserStores();
    const updated = stores.map(s => {
      if (s.id === storeId) {
        return {
          ...s,
          status,
          active: status === 'active',
          suspensionReason: suspensionReason || '',
          statusUpdatedAt: Date.now()
        };
      }
      return s;
    });
    localStorage.setItem(LOCAL_USER_STORES_KEY, JSON.stringify(updated));

    const all = getAllStoresFromOfflineCache();
    const updatedAll = all.map(s => {
      if (s.id === storeId) {
        return {
          ...s,
          status,
          active: status === 'active',
          suspensionReason: suspensionReason || '',
          statusUpdatedAt: Date.now()
        };
      }
      return s;
    });
    localStorage.setItem(ALL_STORES_CACHE_KEY, JSON.stringify(updatedAll));

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pati_stores_changed'));
    }
  } catch (e) {
    console.warn('Error updating local store status:', e);
  }
}

/**
 * Persist store coupons into localStorage
 */
export function saveStoreCouponsToOfflineCache(storeId: string, coupons: StoreCoupon[]) {
  try {
    localStorage.setItem(`${COUPONS_CACHE_PREFIX}${storeId}`, JSON.stringify({
      coupons,
      timestamp: Date.now()
    }));
  } catch (e) {
    console.warn('Error saving coupons to cache:', e);
  }
}

/**
 * Retrieve store coupons from localStorage
 */
export function getStoreCouponsFromOfflineCache(storeId: string): StoreCoupon[] {
  try {
    const raw = localStorage.getItem(`${COUPONS_CACHE_PREFIX}${storeId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.coupons) ? parsed.coupons : [];
  } catch (e) {
    console.warn('Error reading coupons from cache:', e);
    return [];
  }
}

/**
 * Add or update a coupon in store cache
 */
export function addCouponToStoreCache(storeId: string, coupon: StoreCoupon): StoreCoupon[] {
  try {
    const current = getStoreCouponsFromOfflineCache(storeId);
    const filtered = current.filter(c => c.id !== coupon.id && c.code.toUpperCase() !== coupon.code.toUpperCase());
    const updated = [coupon, ...filtered];
    saveStoreCouponsToOfflineCache(storeId, updated);
    return updated;
  } catch (e) {
    console.warn('Error adding coupon to cache:', e);
    return [];
  }
}

/**
 * Remove a coupon from store cache
 */
export function deleteCouponFromStoreCache(storeId: string, couponId: string): StoreCoupon[] {
  try {
    const current = getStoreCouponsFromOfflineCache(storeId);
    const updated = current.filter(c => c.id !== couponId);
    saveStoreCouponsToOfflineCache(storeId, updated);
    return updated;
  } catch (e) {
    console.warn('Error deleting coupon from cache:', e);
    return [];
  }
}

/**
 * Increment usedCount of a coupon in local store cache
 */
export function incrementCouponUsedCountInCache(storeId: string, code: string) {
  try {
    const cleanCode = code.trim().toUpperCase();
    const current = getStoreCouponsFromOfflineCache(storeId);
    const updated = current.map((c) =>
      c.code.toUpperCase() === cleanCode
        ? { ...c, usedCount: Number(c.usedCount || 0) + 1 }
        : c
    );
    saveStoreCouponsToOfflineCache(storeId, updated);
  } catch (e) {
    console.warn('Error incrementing coupon usage in cache:', e);
  }
}

/**
 * Get all platform stores from localStorage for offline browsing of store directory
 */
export function getAllStoresFromOfflineCache(): Store[] {
  try {
    const raw = localStorage.getItem(ALL_STORES_CACHE_KEY);
    const stores: Store[] = (raw ? JSON.parse(raw) : [])
      .map(normalizeOfficialDemoStore)
      .filter((s: Store) => s && s.id && !isStoreDeleted(s));

    const trialDeleted = isStoreDeleted(SEEDED_TRIAL_STORE);
    const activeTrial = getDemoOrTrialStore(TRIAL_STORE_ID);

    if (stores.length === 0) {
      return trialDeleted ? [] : [activeTrial];
    }

    if (trialDeleted) {
      return deduplicateStores(stores);
    }

    const trialIdx = stores.findIndex(s => s.id === TRIAL_STORE_ID || s.slug === TRIAL_STORE_SLUG);
    if (trialIdx >= 0) {
      // Fusionar asegurando que las imágenes personalizadas o actualizadas no se pierdan
      stores[trialIdx] = normalizeOfficialDemoStore({
        ...activeTrial,
        ...stores[trialIdx],
        settings: { ...(activeTrial.settings || {}), ...(stores[trialIdx].settings || {}) },
        logo: stores[trialIdx].logo || stores[trialIdx].settings?.logo || activeTrial.logo,
        banner: stores[trialIdx].banner || stores[trialIdx].settings?.banner || activeTrial.banner,
        storeImage: stores[trialIdx].storeImage || stores[trialIdx].settings?.storeImage || activeTrial.storeImage
      });
      return deduplicateStores(stores);
    }
    return deduplicateStores([activeTrial, ...stores]);
  } catch (e) {
    console.warn('Error reading all stores from offline cache:', e);
    return isStoreDeleted(SEEDED_TRIAL_STORE) ? [] : [SEEDED_TRIAL_STORE];
  }
}

/**
 * Persist store data into localStorage for instant offline access
 */
export function saveStoreToOfflineCache(slug: string, store: Store) {
  try {
    if (isStoreDeleted(store)) return;
    const payload = JSON.stringify({
      store,
      timestamp: Date.now()
    });

    if (slug) {
      localStorage.setItem(`${STORE_CACHE_PREFIX}${slug}`, payload);
    }
    if (store.id && store.id !== slug) {
      localStorage.setItem(`${STORE_CACHE_PREFIX}${store.id}`, payload);
    }
    if (store.slug && store.slug !== slug && store.slug !== store.id) {
      localStorage.setItem(`${STORE_CACHE_PREFIX}${store.slug}`, payload);
    }

    // Si es la tienda de prueba oficial o de demostración, guardar bajo las claves canónicas
    if (isDemoOrTrialStore(slug) || isDemoOrTrialStore(store.id)) {
      localStorage.setItem(`${STORE_CACHE_PREFIX}${TRIAL_STORE_ID}`, payload);
      localStorage.setItem(`${STORE_CACHE_PREFIX}${TRIAL_STORE_SLUG}`, payload);
    }

    // Sincronizar en el catálogo de todas las tiendas
    try {
      const rawAll = localStorage.getItem(ALL_STORES_CACHE_KEY);
      const allStores: Store[] = rawAll ? JSON.parse(rawAll) : [];
      const idx = allStores.findIndex(s => s.id === store.id || (s.slug && s.slug === store.slug));
      if (idx >= 0) {
        allStores[idx] = { ...allStores[idx], ...store };
      } else {
        allStores.unshift(store);
      }
      localStorage.setItem(ALL_STORES_CACHE_KEY, JSON.stringify(allStores));
    } catch {}

    // Sincronizar de inmediato con la caché del Service Worker (Stale-While-Revalidate)
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: 'CACHE_CATALOG_DATA',
        storeId: store.id,
        store
      });
    }
  } catch (e) {
    console.warn('Error saving store to offline cache:', e);
  }
}

export const TRIAL_STORE_ALIASES = [
  'demo',
  'prueba',
  'tienda-demo',
  'tienda-prueba'
];

/**
 * Check if a slug or storeId corresponds strictly to the official PaTí demo store
 */
export function isDemoOrTrialStore(slugOrId?: string): boolean {
  if (!slugOrId) return false;
  const s = String(slugOrId).toLowerCase().trim();
  if (isStoreDeleted(s)) return false;
  return (
    s === TRIAL_STORE_ID.toLowerCase() ||
    s === TRIAL_STORE_SLUG.toLowerCase() ||
    TRIAL_STORE_ALIASES.includes(s)
  );
}

/**
 * Resolves the official demo store for trial exploration without spawning duplicate stores.
 */
export function getDemoOrTrialStore(slugOrId: string): Store {
  const cleanSlug = String(slugOrId || '').toLowerCase().trim();

  // 1. Revisar si existen datos personalizados previamente guardados en la memoria caché local
  try {
    const keysToCheck = [
      `${STORE_CACHE_PREFIX}${cleanSlug}`,
      `${STORE_CACHE_PREFIX}${TRIAL_STORE_SLUG}`,
      `${STORE_CACHE_PREFIX}${TRIAL_STORE_ID}`
    ];
    for (const key of keysToCheck) {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.store && !isStoreDeleted(parsed.store)) {
          const cached = parsed.store;
          return normalizeOfficialDemoStore({
            ...SEEDED_TRIAL_STORE,
            ...cached,
            settings: { ...(SEEDED_TRIAL_STORE.settings || {}), ...(cached.settings || {}) },
            logo: cached.logo || cached.settings?.logo || SEEDED_TRIAL_STORE.logo,
            banner: cached.banner || cached.settings?.banner || SEEDED_TRIAL_STORE.banner,
            storeImage: cached.storeImage || cached.settings?.storeImage || SEEDED_TRIAL_STORE.storeImage
          });
        }
      }
    }
  } catch (e) {}

  return SEEDED_TRIAL_STORE;
}

/**
 * Load store data from localStorage if offline or instant local-first
 */
export function getStoreFromOfflineCache(slugOrId: string): Store | null {
  try {
    if (!slugOrId || isStoreDeleted(slugOrId)) return null;

    // 1. Direct slug or id cache entry
    const raw = localStorage.getItem(`${STORE_CACHE_PREFIX}${slugOrId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.store && !isStoreDeleted(parsed.store)) return normalizeOfficialDemoStore(parsed.store);
    }

    // 2. Search in all platform stores cache
    const all = getAllStoresFromOfflineCache();
    const matchAll = all.find(s => s.slug === slugOrId || s.id === slugOrId);
    if (matchAll && !isStoreDeleted(matchAll)) return normalizeOfficialDemoStore(matchAll);

    // 3. Search in user local stores
    const userLocals = getLocalUserStores();
    const matchUser = userLocals.find(s => s.slug === slugOrId || s.id === slugOrId);
    if (matchUser && !isStoreDeleted(matchUser)) return normalizeOfficialDemoStore(matchUser);

    // 4. Official trial store aliases only (if not deleted)
    if (isDemoOrTrialStore(slugOrId) && !isStoreDeleted(SEEDED_TRIAL_STORE)) {
      return getDemoOrTrialStore(slugOrId);
    }
    return null;
  } catch (e) {
    console.warn('Error reading store from offline cache:', e);
    if (isDemoOrTrialStore(slugOrId) && !isStoreDeleted(SEEDED_TRIAL_STORE)) {
      return getDemoOrTrialStore(slugOrId);
    }
    return null;
  }
}

/**
 * Record deleted product IDs locally so they are never resurrected by offline Firestore sync or seeds
 */
export function recordDeletedProductIds(storeId: string, productIds: string[]) {
  if (!productIds || productIds.length === 0) return;
  try {
    // 1. Store specific deleted IDs
    const storeKey = `${DELETED_PRODUCTS_CACHE_PREFIX}${storeId}`;
    const rawStore = localStorage.getItem(storeKey);
    const storeDeleted: string[] = rawStore ? JSON.parse(rawStore) : [];
    const storeSet = new Set([...storeDeleted, ...productIds]);
    localStorage.setItem(storeKey, JSON.stringify(Array.from(storeSet)));

    // 2. Global deleted IDs set
    const rawAll = localStorage.getItem(ALL_DELETED_PRODUCTS_KEY);
    const allDeleted: string[] = rawAll ? JSON.parse(rawAll) : [];
    const allSet = new Set([...allDeleted, ...productIds]);
    localStorage.setItem(ALL_DELETED_PRODUCTS_KEY, JSON.stringify(Array.from(allSet)));
  } catch (e) {
    console.warn('Error recording deleted product IDs:', e);
  }
}

/**
 * Get all deleted product IDs for a store (and global)
 */
export function getDeletedProductIds(storeId?: string): Set<string> {
  const result = new Set<string>();
  try {
    if (typeof window === 'undefined') return result;
    const rawAll = localStorage.getItem(ALL_DELETED_PRODUCTS_KEY);
    if (rawAll) {
      const arr = JSON.parse(rawAll);
      if (Array.isArray(arr)) arr.forEach(id => result.add(id));
    }
    if (storeId) {
      const rawStore = localStorage.getItem(`${DELETED_PRODUCTS_CACHE_PREFIX}${storeId}`);
      if (rawStore) {
        const arr = JSON.parse(rawStore);
        if (Array.isArray(arr)) arr.forEach(id => result.add(id));
      }
    }
  } catch (e) {
    console.warn('Error reading deleted product IDs:', e);
  }
  return result;
}

/**
 * Persist products into localStorage for offline catalog browsing
 */
export function saveProductsToOfflineCache(storeId: string, products: Product[], altStoreId?: string) {
  try {
    const deletedIds = getDeletedProductIds(storeId);
    const normalized = normalizeOfficialDemoCatalogProducts(products, storeId);
    const cleanProducts = deduplicateProducts(
      normalized
        .filter(p => !deletedIds.has(p.id))
        .map(sanitizeDemoProductData)
    );
    const payload = JSON.stringify({
      products: cleanProducts,
      timestamp: Date.now()
    });
    localStorage.setItem(`${PRODUCTS_CACHE_PREFIX}${storeId}`, payload);
    if (altStoreId && altStoreId !== storeId) {
      localStorage.setItem(`${PRODUCTS_CACHE_PREFIX}${altStoreId}`, payload);
    }
    if (storeId === TRIAL_STORE_ID) {
      localStorage.setItem(`${PRODUCTS_CACHE_PREFIX}${TRIAL_STORE_SLUG}`, payload);
    } else if (storeId === TRIAL_STORE_SLUG) {
      localStorage.setItem(`${PRODUCTS_CACHE_PREFIX}${TRIAL_STORE_ID}`, payload);
    }

    // Sincronizar de inmediato con la caché del Service Worker (Stale-While-Revalidate)
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: 'CACHE_CATALOG_DATA',
        storeId,
        products: cleanProducts
      });
    }
  } catch (e) {
    console.warn('Error saving products to offline cache:', e);
  }
}

/**
 * Load products from localStorage if offline
 */
export function getProductsFromOfflineCache(storeId: string): Product[] {
  try {
    const deletedIds = getDeletedProductIds(storeId);
    const raw = localStorage.getItem(`${PRODUCTS_CACHE_PREFIX}${storeId}`);
    if (!raw) {
      if (storeId === TRIAL_STORE_ID || storeId === TRIAL_STORE_SLUG || isDemoOrTrialStore(storeId)) {
        return deduplicateProducts(
          normalizeOfficialDemoCatalogProducts(SEEDED_TRIAL_PRODUCTS, storeId)
            .filter(p => !deletedIds.has(p.id))
            .map(sanitizeDemoProductData)
        );
      }
      return [];
    }
    const parsed = JSON.parse(raw);
    const prods = parsed.products || [];
    if (prods.length === 0 && (storeId === TRIAL_STORE_ID || storeId === TRIAL_STORE_SLUG || isDemoOrTrialStore(storeId))) {
      return deduplicateProducts(
        normalizeOfficialDemoCatalogProducts(SEEDED_TRIAL_PRODUCTS, storeId)
          .filter(p => !deletedIds.has(p.id))
          .map(sanitizeDemoProductData)
      );
    }
    const normalized = normalizeOfficialDemoCatalogProducts(prods, storeId);
    return deduplicateProducts(
      normalized.filter((p: Product) => !deletedIds.has(p.id)).map(sanitizeDemoProductData)
    );
  } catch (e) {
    console.warn('Error reading products from offline cache:', e);
    const deletedIds = getDeletedProductIds(storeId);
    if (storeId === TRIAL_STORE_ID || storeId === TRIAL_STORE_SLUG || isDemoOrTrialStore(storeId)) {
      return deduplicateProducts(
        normalizeOfficialDemoCatalogProducts(SEEDED_TRIAL_PRODUCTS, storeId)
          .filter(p => !deletedIds.has(p.id))
          .map(sanitizeDemoProductData)
      );
    }
    return [];
  }
}

/**
 * Persist categories into localStorage for offline filtering
 */
export function saveCategoriesToOfflineCache(storeId: string, categories: Category[]) {
  try {
    localStorage.setItem(`${CATS_CACHE_PREFIX}${storeId}`, JSON.stringify({
      categories,
      timestamp: Date.now()
    }));
    // Sincronizar de inmediato con la caché del Service Worker (Stale-While-Revalidate)
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: 'CACHE_CATALOG_DATA',
        storeId,
        categories
      });
    }
  } catch (e) {
    console.warn('Error saving categories to offline cache:', e);
  }
}

/**
 * Load categories from localStorage if offline
 */
export function getCategoriesFromOfflineCache(storeId: string): Category[] {
  try {
    const raw = localStorage.getItem(`${CATS_CACHE_PREFIX}${storeId}`);
    if (!raw) {
      if (storeId === TRIAL_STORE_ID || storeId === TRIAL_STORE_SLUG || isDemoOrTrialStore(storeId)) {
        return SEEDED_TRIAL_CATEGORIES;
      }
      return [];
    }
    const parsed = JSON.parse(raw);
    const cats = parsed.categories || [];
    if (cats.length === 0 && (storeId === TRIAL_STORE_ID || storeId === TRIAL_STORE_SLUG || isDemoOrTrialStore(storeId))) {
      return SEEDED_TRIAL_CATEGORIES;
    }
    return cats;
  } catch (e) {
    console.warn('Error reading categories from offline cache:', e);
    if (storeId === TRIAL_STORE_ID || storeId === TRIAL_STORE_SLUG || isDemoOrTrialStore(storeId)) {
      return SEEDED_TRIAL_CATEGORIES;
    }
    return [];
  }
}

/**
 * Add a new category to a store's local category cache
 */
export function addCategoryToStoreCache(storeId: string, category: Category): Category[] {
  try {
    const current = getCategoriesFromOfflineCache(storeId);
    // Prevent duplicate category names
    const exists = current.some(c => (c?.name || '').toLowerCase().trim() === (category?.name || '').toLowerCase().trim());
    if (exists) {
      return current;
    }
    const updated = [...current, category];
    saveCategoriesToOfflineCache(storeId, updated);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pati_categories_changed', { 
        detail: { storeId, categories: updated } 
      }));
    }
    return updated;
  } catch (e) {
    console.warn('Error adding category to cache:', e);
    return [];
  }
}

/**
 * Update an existing category in a store's local cache
 */
export function updateCategoryInStoreCache(storeId: string, category: Category): Category[] {
  try {
    const current = getCategoriesFromOfflineCache(storeId);
    const updated = current.map(c => c.id === category.id ? { ...c, ...category } : c);
    saveCategoriesToOfflineCache(storeId, updated);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pati_categories_changed', { 
        detail: { storeId, categories: updated } 
      }));
    }
    return updated;
  } catch (e) {
    console.warn('Error updating category in cache:', e);
    return [];
  }
}

/**
 * Remove a category from a store's local cache
 */
export function deleteCategoryFromStoreCache(storeId: string, categoryId: string): Category[] {
  try {
    const current = getCategoriesFromOfflineCache(storeId);
    const updated = current.filter(c => c.id !== categoryId);
    saveCategoriesToOfflineCache(storeId, updated);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pati_categories_changed', { 
        detail: { storeId, categories: updated } 
      }));
    }
    return updated;
  } catch (e) {
    console.warn('Error deleting category from cache:', e);
    return [];
  }
}

/**
 * Adopt / Seed standard platform categories into a store's catalog for homogeneity
 */
export function seedPlatformCategoriesToStore(storeId: string, selectedPlatformCatIds?: string[]): Category[] {
  try {
    const current = getCategoriesFromOfflineCache(storeId);
    const existingNames = new Set(current.map(c => (c?.name || '').toLowerCase().trim()));

    const targets = selectedPlatformCatIds && selectedPlatformCatIds.length > 0
      ? PLATFORM_CATEGORIES.filter(pc => selectedPlatformCatIds.includes(pc.id))
      : PLATFORM_CATEGORIES;

    const newCategories: Category[] = [];
    targets.forEach((pc) => {
      if (!existingNames.has((pc?.name || '').toLowerCase().trim())) {
        newCategories.push({
          id: `cat-${pc.id.replace('plat-cat-', '')}-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
          storeId,
          name: pc.name,
          description: pc.description,
          icon: pc.iconName,
          color: pc.color,
          isPlatformStandard: true,
          platformCategoryId: pc.id,
          masterCategoryId: pc.id,
          createdAt: Date.now()
        });
      }
    });

    const combined = [...current, ...newCategories];
    saveCategoriesToOfflineCache(storeId, combined);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pati_categories_changed', { 
        detail: { storeId, categories: combined } 
      }));
    }
    return combined;
  } catch (e) {
    console.warn('Error seeding platform categories to store:', e);
    return [];
  }
}

/**
 * Add or update a product in a store's local product cache with instant reactivity
 */
export function addProductToStoreCache(storeId: string, product: Product): Product[] {
  try {
    const current = getProductsFromOfflineCache(storeId);
    const normName = normalizeProductName(product.name);
    const existingIndex = current.findIndex(p => p.id === product.id || (
      normName && normalizeProductName(p.name) === normName
    ));
    let updated: Product[];
    if (existingIndex >= 0) {
      updated = [...current];
      updated[existingIndex] = { ...updated[existingIndex], ...product, id: current[existingIndex].id };
    } else {
      updated = [product, ...current];
    }

    saveProductsToOfflineCache(storeId, updated);

    if (typeof window !== 'undefined') {
      getAuthHeaders({ 'Content-Type': 'application/json' })
        .then((headers) =>
          fetch(`/api/stores/${encodeURIComponent(storeId)}/products`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ products: updated })
          })
        )
        .catch(() => {});
    }

    // Also ensure category exists in categories cache
    if (product.category) {
      const currentCats = getCategoriesFromOfflineCache(storeId);
      if (!currentCats.some(c => (c?.name || '').toLowerCase() === (product.category || '').toLowerCase())) {
        const newCat: Category = {
          id: `cat-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
          storeId,
          name: product.category,
          description: `Categoría ${product.category}`,
          createdAt: Date.now()
        };
        saveCategoriesToOfflineCache(storeId, [...currentCats, newCat]);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pati_products_changed', { detail: { storeId, products: updated } }));
    }

    return updated;
  } catch (e) {
    console.warn('Error adding product to store cache:', e);
    return [product];
  }
}

/**
 * Decrement stock consistently in offline cache and server snapshot when an order is placed
 */
export function decrementProductStockInOfflineCache(
  storeId: string,
  items: { productId: string; quantity: number; packagingQuantity?: number }[]
): Product[] {
  try {
    if (!storeId || !Array.isArray(items) || items.length === 0) return [];
    const current = getProductsFromOfflineCache(storeId);
    if (current.length === 0) return [];

    const decrementMap = new Map<string, number>();
    items.forEach((item) => {
      if (!item?.productId) return;
      const units = Number(item.quantity || 1) * Number(item.packagingQuantity || 1);
      decrementMap.set(item.productId, (decrementMap.get(item.productId) || 0) + units);
    });

    const updated = current.map((p) => {
      const dec = decrementMap.get(p.id);
      if (!dec) return p;
      const nextStock = Math.max(0, Number(p.stock || 0) - dec);
      return { ...p, stock: nextStock, updatedAt: Date.now() };
    });

    saveProductsToOfflineCache(storeId, updated);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pati_products_changed', { detail: { storeId, products: updated } }));
      fetch(`/api/stores/${encodeURIComponent(storeId)}/decrement-stock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items })
      }).catch(() => {});
    }
    return updated;
  } catch (e) {
    console.warn('Error decrementing offline cache stock:', e);
    return [];
  }
}

/**
 * Remove a product from a store's local cache
 */
export function deleteProductFromStoreCache(storeId: string, productId: string, altStoreId?: string): Product[] {
  try {
    recordDeletedProductIds(storeId, [productId]);
    if (altStoreId && altStoreId !== storeId) {
      recordDeletedProductIds(altStoreId, [productId]);
    }
    const current = getProductsFromOfflineCache(storeId);
    const updated = current.filter(p => p.id !== productId);
    saveProductsToOfflineCache(storeId, updated, altStoreId);
    if (typeof window !== 'undefined') {
      getAuthHeaders({ 'Content-Type': 'application/json' })
        .then((headers) =>
          fetch(`/api/stores/${encodeURIComponent(storeId)}/products`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ products: updated })
          })
        )
        .catch(() => {});
      window.dispatchEvent(new CustomEvent('pati_products_changed', { detail: { storeId, products: updated } }));
    }
    return updated;
  } catch (e) {
    console.warn('Error deleting product from store cache:', e);
    return [];
  }
}

/**
 * Seeds a full set of sample products for any store (ideal for trial stores)
 */
export function seedSampleProductsToStore(storeId: string): { products: Product[]; categories: Category[] } {
  try {
    // Generate deterministic IDs mapped to this store to avoid duplicates upon re-seeding
    const sampleCategories: Category[] = SEEDED_TRIAL_CATEGORIES.map((cat, idx) => ({
      ...cat,
      id: `cat-${storeId}-${idx + 1}`,
      storeId
    }));

    const sampleProducts: Product[] = deduplicateProducts(SEEDED_TRIAL_PRODUCTS.map((prod, idx) => sanitizeDemoProductData({
      ...prod,
      id: `prod-${storeId}-${idx + 1}`,
      storeId,
      createdAt: Date.now()
    })));

    saveCategoriesToOfflineCache(storeId, sampleCategories);
    saveProductsToOfflineCache(storeId, sampleProducts);

    if (typeof window !== 'undefined') {
      getAuthHeaders({ 'Content-Type': 'application/json' })
        .then((headers) => {
          fetch(`/api/stores/${encodeURIComponent(storeId)}/categories`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ categories: sampleCategories })
          }).catch(() => {});
          fetch(`/api/stores/${encodeURIComponent(storeId)}/products`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ products: sampleProducts })
          }).catch(() => {});
        })
        .catch(() => {});
      window.dispatchEvent(new CustomEvent('pati_products_changed', { detail: { storeId, products: sampleProducts } }));
    }

    // Try background sync with Firestore if possible
    (async () => {
      try {
        const batch = writeBatch(db);
        for (const cat of sampleCategories) {
          const catRef = doc(db, 'categories', cat.id);
          batch.set(catRef, cat);
        }
        for (const prod of sampleProducts) {
          const prodRef = doc(db, 'products', prod.id);
          batch.set(prodRef, prod);
        }
        await batch.commit();
      } catch (err) {
        console.warn('Syncing sample products to Firestore deferred:', err);
      }
    })();

    return { products: sampleProducts, categories: sampleCategories };
  } catch (e) {
    console.warn('Error seeding sample products to store:', e);
    return { products: [], categories: [] };
  }
}

/**
 * Save an order to offline pending queue when there is no network connection
 */
export function savePendingOfflineOrder(storeId: string, orderData: any, items: any[]): PendingOfflineOrder {
  const tempId = `off_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const pendingOrder: PendingOfflineOrder = {
    tempId,
    storeId,
    orderData,
    items,
    createdAt: Date.now()
  };

  try {
    const existing = getPendingOfflineOrders();
    existing.push(pendingOrder);
    localStorage.setItem(PENDING_ORDERS_KEY, JSON.stringify(existing));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pati_offline_order_saved', { detail: pendingOrder }));
    }
  } catch (e) {
    console.error('Error saving pending offline order to localStorage:', e);
  }

  // Guardado persistente en IndexedDB
  savePendingOrderToIndexedDB(pendingOrder).catch((err) => {
    console.warn('[IndexedDB] Error al guardar pedido pendiente en IndexedDB:', err);
  });

  return pendingOrder;
}

/**
 * Get all queued pending offline orders
 */
export function getPendingOfflineOrders(): PendingOfflineOrder[] {
  try {
    const raw = localStorage.getItem(PENDING_ORDERS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.warn('Error getting pending offline orders:', e);
    return [];
  }
}

/**
 * Remove an order from the offline pending queue once synced
 */
export function removePendingOfflineOrder(tempId: string) {
  try {
    const existing = getPendingOfflineOrders();
    const updated = existing.filter(o => o.tempId !== tempId);
    localStorage.setItem(PENDING_ORDERS_KEY, JSON.stringify(updated));
  } catch (e) {
    console.warn('Error removing pending offline order from localStorage:', e);
  }

  // Eliminar también de IndexedDB
  removePendingOrderFromIndexedDB(tempId).catch(() => {});
}

/**
 * Sync all pending offline orders to Firestore when connection is restored
 */
export async function syncPendingOfflineOrders(): Promise<number> {
  const result = await syncPendingOrdersWithFirestore();
  return result.syncedCount;
}

/**
 * Precaches catalog images and assets into browser cache for offline visual experience
 */
export async function precacheCatalogAssets(
  products: Product[],
  logo?: string,
  storeImage?: string,
  slug?: string
) {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const urlsToCache: string[] = [];
    if (logo && logo.startsWith('http')) urlsToCache.push(logo);
    if (storeImage && storeImage.startsWith('http')) urlsToCache.push(storeImage);
    if (slug) {
      urlsToCache.push(`/store/${slug}`);
      urlsToCache.push(`/tienda/${slug}`);
    }

    for (const p of products) {
      const imgUrl = p.image || p.imageUrl;
      if (imgUrl && typeof imgUrl === 'string' && imgUrl.startsWith('http')) {
        urlsToCache.push(imgUrl);
      }
      if (Array.isArray(p.images)) {
        for (const img of p.images) {
          if (img && typeof img === 'string' && img.startsWith('http')) {
            urlsToCache.push(img);
          }
        }
      }
    }

    const uniqueUrls = Array.from(new Set(urlsToCache));

    // 1. Enviar URLs al Service Worker activo si está disponible
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: 'PRECACHE_URLS',
        urls: uniqueUrls
      });
    }

    // 2. También almacenar directamente en la caché del navegador
    const cache = await caches.open('pati-images-v9.0.0');
    await Promise.allSettled(
      uniqueUrls.map(async (url) => {
        try {
          const match = await cache.match(url);
          if (!match) {
            const res = await fetch(url, { mode: 'no-cors' });
            if (res) await cache.put(url, res);
          }
        } catch {
          // ignore network failures for external images
        }
      })
    );
  } catch (e) {
    console.warn('Error precaching catalog assets:', e);
  }
}

const MARKET_PRODUCTS_CACHE_KEY = 'pati_offline_market_products';
const MARKET_CACHE_META_KEY = 'pati_offline_market_meta';

export function saveMarketProductsToOfflineCache(products: any[]) {
  try {
    localStorage.setItem(MARKET_PRODUCTS_CACHE_KEY, JSON.stringify(products));
    localStorage.setItem(MARKET_CACHE_META_KEY, JSON.stringify({
      lastSync: Date.now(),
      count: products.length,
    }));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pati_market_cache_updated', { detail: { count: products.length } }));
    }
  } catch (e) {
    console.warn('Error saving marketplace products to offline cache:', e);
  }
}

export function getMarketProductsFromOfflineCache(): any[] {
  try {
    const raw = localStorage.getItem(MARKET_PRODUCTS_CACHE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) || [];
  } catch (e) {
    console.warn('Error reading marketplace products from offline cache:', e);
    return [];
  }
}

export function getMarketCatalogMeta(): { lastSync: number; count: number } | null {
  try {
    const raw = localStorage.getItem(MARKET_CACHE_META_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}
