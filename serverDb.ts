import fs from 'fs';
import path from 'path';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore, collection, getDocs, doc, getDoc } from 'firebase/firestore';
import firebaseConfig from './firebase-applet-config.json';
import { Store, Product, Category, StoreReview } from './src/types';
import {
  TRIAL_STORE_ID,
  TRIAL_STORE_SLUG,
  isOfficialDemoStoreIdOrSlug,
  isDemoOrTrialStore,
  isSeededFakeReviewId,
  normalizeOfficialDemoStore,
  normalizeOfficialDemoCatalogProducts
} from './src/data/trialStoreData';
import { deduplicateProducts, deduplicateStores, getCanonicalStoreKey } from './src/utils/productDeduplication';
import { sanitizeDemoProductData } from './src/utils/productImageSanitizer';

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'stores-db.json');

let serverFirestoreDb: ReturnType<typeof getFirestore> | null = null;
function getServerFirestore() {
  if (serverFirestoreDb) return serverFirestoreDb;
  try {
    const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    const rawDatabaseId = (firebaseConfig as any).firestoreDatabaseId;
    const dbId = rawDatabaseId && rawDatabaseId !== '(default)' ? rawDatabaseId : undefined;
    serverFirestoreDb = dbId ? getFirestore(app, dbId) : getFirestore(app);
    return serverFirestoreDb;
  } catch (err) {
    console.warn('[PaTí Sync] Error inicializando Firestore en servidor:', err);
    return null;
  }
}

function sanitizeLegacyProductImages(prod: Product): Product {
  return sanitizeDemoProductData(prod);
}

interface ServerDatabaseStructure {
  stores: Store[];
  categories: Record<string, Category[]>;
  products: Record<string, Product[]>;
  reviews: Record<string, StoreReview[]>;
  platformSettings?: Record<string, any>;
  deletedStoreIds?: string[];
  cleanupEpoch?: number;
}

const PENDING_LOCAL_WRITE_TTL_MS = 120000;
const confirmedFirestoreStoreIds = new Set<string>();
const pendingLocalStoreWrites = new Map<string, number>();
const pendingLocalProductStoreWrites = new Map<string, number>();
const pendingLocalCategoryStoreWrites = new Map<string, number>();
const pendingLocalReviewStoreWrites = new Map<string, number>();

function markPendingWrite(map: Map<string, number>, ...keys: (string | undefined | null)[]) {
  const now = Date.now();
  for (const raw of keys) {
    const clean = String(raw || '').toLowerCase().trim();
    if (clean) {
      map.set(clean, now);
    }
  }
}

function clearPendingWrite(map: Map<string, number>, ...keys: (string | undefined | null)[]) {
  for (const raw of keys) {
    const clean = String(raw || '').toLowerCase().trim();
    if (clean) {
      map.delete(clean);
    }
  }
}

function hasPendingWrite(map: Map<string, number>, now: number, ...keys: (string | undefined | null)[]): boolean {
  for (const raw of keys) {
    const clean = String(raw || '').toLowerCase().trim();
    if (!clean) continue;
    const ts = map.get(clean);
    if (typeof ts === 'number') {
      if (now - ts < PENDING_LOCAL_WRITE_TTL_MS) {
        return true;
      }
      map.delete(clean);
    }
  }
  return false;
}

function ensureDataDirectory() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function normalizeSlugToken(value?: string | null): string {
  return String(value || '')
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function isIdOrSlugDeleted(deletedIds: string[], storeOrSlugOrId?: Store | string | null): boolean {
  if (!storeOrSlugOrId || !Array.isArray(deletedIds) || deletedIds.length === 0) return false;
  const set = new Set(deletedIds.map((v) => String(v).toLowerCase().trim()).filter(Boolean));
  if (typeof storeOrSlugOrId === 'string') {
    return set.has(storeOrSlugOrId.toLowerCase().trim());
  }
  const idClean = storeOrSlugOrId.id ? String(storeOrSlugOrId.id).toLowerCase().trim() : '';
  const slugClean = storeOrSlugOrId.slug ? String(storeOrSlugOrId.slug).toLowerCase().trim() : '';
  return (Boolean(idClean) && set.has(idClean)) || (Boolean(slugClean) && set.has(slugClean));
}

function buildStoreIdResolver(stores: Store[]): (rawStoreId?: string | null) => string {
  const exactMap = new Map<string, string>();
  for (const st of stores) {
    if (!st || !st.id) continue;
    exactMap.set(st.id.toLowerCase().trim(), st.id);
    if (st.slug) {
      exactMap.set(st.slug.toLowerCase().trim(), st.id);
      const normSlug = normalizeSlugToken(st.slug);
      if (normSlug) exactMap.set(normSlug, st.id);
    }
    const canonical = getCanonicalStoreKey(st.id, stores);
    if (canonical && canonical !== 'generic') {
      exactMap.set(canonical, st.id);
    }
  }

  return (rawStoreId?: string | null): string => {
    const raw = String(rawStoreId || '').trim();
    if (!raw) return '';
    const lower = raw.toLowerCase();
    const direct = exactMap.get(lower);
    if (direct) return direct;
    const norm = normalizeSlugToken(lower);
    if (norm && exactMap.has(norm)) return exactMap.get(norm)!;
    const canonical = getCanonicalStoreKey(lower, stores);
    if (canonical && exactMap.has(canonical)) return exactMap.get(canonical)!;
    return raw;
  };
}

function deduplicateStoreProductsPreservingStoreId(
  products: Product[],
  targetStoreId: string,
  allStores: Store[]
): Product[] {
  if (!Array.isArray(products) || products.length === 0) return [];
  const demoNormalized = isOfficialDemoStoreIdOrSlug(targetStoreId)
    ? normalizeOfficialDemoCatalogProducts(products, targetStoreId)
    : products;
  const deduped = deduplicateProducts(demoNormalized.map(sanitizeLegacyProductImages), allStores);
  return deduped.map((p) => {
    const nextStoreId =
      targetStoreId && p.storeId && p.storeId.toLowerCase() === targetStoreId.toLowerCase()
        ? targetStoreId
        : p.storeId || targetStoreId;
    return nextStoreId !== p.storeId ? { ...p, storeId: nextStoreId } : p;
  });
}

function getInitialDatabase(): ServerDatabaseStructure {
  return {
    stores: [],
    categories: {},
    products: {},
    reviews: {},
    deletedStoreIds: ['store-el-grocer', 'el-grocer'],
    cleanupEpoch: Date.now()
  };
}

let memoryDb: ServerDatabaseStructure | null = null;

function loadDatabase(): ServerDatabaseStructure {
  if (memoryDb) return memoryDb;
  ensureDataDirectory();
  if (fs.existsSync(DB_FILE)) {
    try {
      const content = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(content);
      if (parsed && Array.isArray(parsed.stores)) {
        if (!parsed.categories || typeof parsed.categories !== 'object') {
          parsed.categories = {};
        }
        if (!parsed.products || typeof parsed.products !== 'object') {
          parsed.products = {};
        }
        if (!parsed.reviews || typeof parsed.reviews !== 'object') {
          parsed.reviews = {};
        }
        if (!Array.isArray(parsed.deletedStoreIds)) {
          parsed.deletedStoreIds = [];
        }
        if (typeof parsed.cleanupEpoch !== 'number') {
          parsed.cleanupEpoch = Date.now();
        }
        let dirty = false;

        const beforeCount = parsed.stores.length;
        parsed.stores = deduplicateStores(
          parsed.stores
            .filter((s: Store) => s && s.id && !isIdOrSlugDeleted(parsed.deletedStoreIds, s))
            .map((s: Store) => {
              const normalized = normalizeOfficialDemoStore(s);
              if (normalized.name !== s.name || normalized.settings?.name !== s.settings?.name) {
                dirty = true;
              }
              return normalized;
            })
        );
        if (parsed.stores.length !== beforeCount) {
          dirty = true;
        }

        for (const storeId of Object.keys(parsed.products)) {
          const list = parsed.products[storeId];
          if (Array.isArray(list) && list.length > 0) {
            const sanitizedList = list.map(sanitizeLegacyProductImages);
            if (sanitizedList.some((p: Product, i: number) => p !== list[i])) {
              parsed.products[storeId] = sanitizedList;
              dirty = true;
            }
          }
        }

        memoryDb = parsed;
        if (dirty) {
          persistDatabase();
        }
        return memoryDb!;
      }
    } catch (err) {
      console.warn('Advertencia leyendo stores-db.json, inicializando limpio:', err);
    }
  }

  memoryDb = getInitialDatabase();
  persistDatabase();
  return memoryDb;
}

function persistDatabase() {
  if (!memoryDb) return;
  try {
    ensureDataDirectory();
    fs.writeFileSync(DB_FILE, JSON.stringify(memoryDb, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error escribiendo stores-db.json:', err);
  }
}

export function getAllServerStores(): Store[] {
  const db = loadDatabase();
  const deletedIds = db.deletedStoreIds || [];
  return deduplicateStores(
    db.stores.filter((s) => s && s.id && !isIdOrSlugDeleted(deletedIds, s))
  );
}

export function getDeletedServerStoreIds(): { deletedStoreIds: string[]; cleanupEpoch: number } {
  const db = loadDatabase();
  return {
    deletedStoreIds: Array.isArray(db.deletedStoreIds) ? db.deletedStoreIds : [],
    cleanupEpoch: typeof db.cleanupEpoch === 'number' ? db.cleanupEpoch : 0
  };
}

export function deleteServerStore(
  slugOrId: string,
  altSlug?: string
): { deleted: boolean; deletedStoreIds: string[]; cleanupEpoch: number } {
  const db = loadDatabase();
  const cleanId = String(slugOrId || '').trim().toLowerCase();
  const cleanAlt = String(altSlug || '').trim().toLowerCase();
  if (!cleanId && !cleanAlt) {
    return {
      deleted: false,
      deletedStoreIds: db.deletedStoreIds || [],
      cleanupEpoch: db.cleanupEpoch || Date.now()
    };
  }

  if (!Array.isArray(db.deletedStoreIds)) {
    db.deletedStoreIds = [];
  }

  const keysToDelete = new Set<string>();
  if (cleanId) keysToDelete.add(cleanId);
  if (cleanAlt) keysToDelete.add(cleanAlt);

  const remainingStores: Store[] = [];
  let deletedAny = false;

  for (const s of db.stores) {
    const sId = (s.id || '').toLowerCase().trim();
    const sSlug = (s.slug || '').toLowerCase().trim();
    const matches = (sId && keysToDelete.has(sId)) || (sSlug && keysToDelete.has(sSlug));

    if (matches) {
      deletedAny = true;
      if (s.id) keysToDelete.add(s.id.toLowerCase().trim());
      if (s.slug) keysToDelete.add(s.slug.toLowerCase().trim());
      if (s.id) {
        delete db.products[s.id];
        delete db.categories[s.id];
        delete db.reviews[s.id];
      }
      if (s.slug && s.slug !== s.id) {
        delete db.products[s.slug];
        delete db.categories[s.slug];
        delete db.reviews[s.slug];
      }
    } else {
      remainingStores.push(s);
    }
  }

  for (const key of keysToDelete) {
    delete db.products[key];
    delete db.categories[key];
    delete db.reviews[key];
    clearPendingWrite(pendingLocalStoreWrites, key);
    clearPendingWrite(pendingLocalProductStoreWrites, key);
    clearPendingWrite(pendingLocalCategoryStoreWrites, key);
    clearPendingWrite(pendingLocalReviewStoreWrites, key);
  }

  const deletedSet = new Set(db.deletedStoreIds.map((v) => String(v).toLowerCase().trim()));
  keysToDelete.forEach((k) => deletedSet.add(k));
  db.deletedStoreIds = Array.from(deletedSet);
  db.stores = remainingStores;
  db.cleanupEpoch = Date.now();

  persistDatabase();
  invalidateFirestoreSyncCache();
  return {
    deleted: deletedAny || keysToDelete.size > 0,
    deletedStoreIds: db.deletedStoreIds,
    cleanupEpoch: db.cleanupEpoch
  };
}

export function getServerStoreBySlugOrId(slugOrId: string): Store | null {
  if (!slugOrId) return null;
  const db = loadDatabase();
  const clean = slugOrId.toLowerCase().trim();
  const normalizedSlug = normalizeSlugToken(clean);
  const deletedIds = db.deletedStoreIds || [];

  if (isIdOrSlugDeleted(deletedIds, clean)) {
    return null;
  }

  const found = db.stores.find((s) => {
    const sid = (s.id || '').toLowerCase().trim();
    const sslug = (s.slug || '').toLowerCase().trim();
    const sslugNorm = normalizeSlugToken(sslug);
    const snameNorm = normalizeSlugToken(s.name || s.settings?.name || '');
    return (
      sid === clean ||
      sslug === clean ||
      (normalizedSlug && (sslugNorm === normalizedSlug || snameNorm === normalizedSlug || sid === normalizedSlug))
    );
  });
  if (found) return found;

  if (clean === TRIAL_STORE_ID.toLowerCase() || clean === TRIAL_STORE_SLUG.toLowerCase()) {
    const trialMatch = db.stores.find((s) => s.id === TRIAL_STORE_ID || s.slug === TRIAL_STORE_SLUG);
    if (trialMatch) return trialMatch;
  }

  return null;
}

export function saveServerStore(store: Store): Store {
  const db = loadDatabase();
  const baseNormalized = normalizeOfficialDemoStore(store);
  const normalizedStore: Store = {
    ...baseNormalized,
    logo: baseNormalized.logo || baseNormalized.settings?.logo || '',
    banner: baseNormalized.banner || baseNormalized.settings?.banner || '',
    storeImage: baseNormalized.storeImage || baseNormalized.settings?.storeImage || '',
    settings: {
      ...(baseNormalized.settings || {}),
      logo: baseNormalized.logo || baseNormalized.settings?.logo || '',
      banner: baseNormalized.banner || baseNormalized.settings?.banner || '',
      storeImage: baseNormalized.storeImage || baseNormalized.settings?.storeImage || ''
    }
  };

  if (Array.isArray(db.deletedStoreIds) && db.deletedStoreIds.length > 0) {
    const idLow = (store.id || '').toLowerCase().trim();
    const slugLow = (store.slug || '').toLowerCase().trim();
    db.deletedStoreIds = db.deletedStoreIds.filter((d) => {
      const dl = String(d).toLowerCase().trim();
      return dl !== idLow && dl !== slugLow;
    });
  }

  const index = db.stores.findIndex((s) => s.id === store.id || (s.slug && s.slug === store.slug));
  if (index >= 0) {
    db.stores[index] = {
      ...db.stores[index],
      ...normalizedStore,
      settings: {
        ...(db.stores[index].settings || {}),
        ...(normalizedStore.settings || {})
      }
    };
  } else {
    db.stores.unshift(normalizedStore);
  }

  if (!db.categories[store.id]) {
    db.categories[store.id] = [];
  }
  if (!db.products[store.id]) {
    db.products[store.id] = [];
  }

  markPendingWrite(pendingLocalStoreWrites, normalizedStore.id, normalizedStore.slug);
  persistDatabase();
  invalidateFirestoreSyncCache();
  return normalizedStore;
}

function collectStoreCollectionEntries<T>(
  record: Record<string, T[]>,
  storeId: string,
  resolvedStore: Store | null
): T[] {
  const candidateKeys = new Set<string>();
  const addKey = (k?: string | null) => {
    const clean = String(k || '').trim().toLowerCase();
    if (clean) candidateKeys.add(clean);
  };
  addKey(storeId);
  addKey(resolvedStore?.id);
  addKey(resolvedStore?.slug);

  const collected: T[] = [];
  for (const existingKey of Object.keys(record || {})) {
    if (candidateKeys.has(existingKey.toLowerCase().trim())) {
      const entries = record[existingKey];
      if (Array.isArray(entries) && entries.length > 0) {
        collected.push(...entries);
      }
    }
  }
  return collected;
}

export function getServerProducts(storeId: string): Product[] {
  const db = loadDatabase();
  if (isIdOrSlugDeleted(db.deletedStoreIds || [], storeId)) {
    return [];
  }
  const resolved = getServerStoreBySlugOrId(storeId);
  if (resolved && isIdOrSlugDeleted(db.deletedStoreIds || [], resolved)) {
    return [];
  }

  const collected = collectStoreCollectionEntries(db.products, storeId, resolved);
  const canonicalTargetId = resolved?.id || storeId;
  return deduplicateStoreProductsPreservingStoreId(collected, canonicalTargetId, db.stores);
}

export function saveServerProducts(storeId: string, products: Product[]) {
  const db = loadDatabase();
  const resolved = getServerStoreBySlugOrId(storeId);
  const canonicalId = resolved?.id || storeId;
  const sanitized = deduplicateStoreProductsPreservingStoreId(products, canonicalId, db.stores);
  db.products[canonicalId] = sanitized;
  if (storeId !== canonicalId && db.products[storeId]) {
    delete db.products[storeId];
  }
  markPendingWrite(pendingLocalProductStoreWrites, canonicalId, storeId, resolved?.slug);
  persistDatabase();
  invalidateFirestoreSyncCache();
}

export function decrementServerProductStock(
  storeId: string,
  items: { productId: string; quantity: number; packagingQuantity?: number }[]
): number {
  const db = loadDatabase();
  const resolved = getServerStoreBySlugOrId(storeId);
  const canonicalId = resolved?.id || storeId;
  const list = db.products[canonicalId];
  if (!Array.isArray(list) || list.length === 0) {
    return 0;
  }

  const decMap = new Map<string, number>();
  for (const item of items) {
    const pid = typeof item?.productId === 'string' ? item.productId.trim() : '';
    const qty = Number(item?.quantity);
    const pkgQty = Number(item?.packagingQuantity ?? 1);
    if (!pid || !Number.isFinite(qty) || qty <= 0 || qty > 10000) continue;
    if (!Number.isFinite(pkgQty) || pkgQty <= 0 || pkgQty > 10000) continue;
    const dec = qty * pkgQty;
    decMap.set(pid, (decMap.get(pid) || 0) + dec);
  }

  if (decMap.size === 0) return 0;

  let updatedCount = 0;
  db.products[canonicalId] = list.map((prod) => {
    const dec = decMap.get(prod.id);
    if (!dec) return prod;
    const currentStock = Math.max(0, Number(prod.stock || 0));
    const nextStock = Math.max(0, currentStock - dec);
    updatedCount++;
    return {
      ...prod,
      stock: nextStock,
      updatedAt: Date.now()
    };
  });

  if (updatedCount > 0) {
    markPendingWrite(pendingLocalProductStoreWrites, canonicalId, storeId, resolved?.slug);
    persistDatabase();
    invalidateFirestoreSyncCache();
  }
  return updatedCount;
}

export function getServerCategories(storeId: string): Category[] {
  const db = loadDatabase();
  if (isIdOrSlugDeleted(db.deletedStoreIds || [], storeId)) {
    return [];
  }
  const resolved = getServerStoreBySlugOrId(storeId);
  if (resolved && isIdOrSlugDeleted(db.deletedStoreIds || [], resolved)) {
    return [];
  }

  const collected = collectStoreCollectionEntries(db.categories, storeId, resolved);
  const byId = new Map<string, Category>();
  for (const cat of collected) {
    if (cat && cat.id && !byId.has(cat.id)) {
      byId.set(cat.id, cat);
    }
  }
  return Array.from(byId.values());
}

export function saveServerCategories(storeId: string, categories: Category[]) {
  const db = loadDatabase();
  const resolved = getServerStoreBySlugOrId(storeId);
  const canonicalId = resolved?.id || storeId;
  db.categories[canonicalId] = categories;
  markPendingWrite(pendingLocalCategoryStoreWrites, canonicalId, storeId, resolved?.slug);
  persistDatabase();
  invalidateFirestoreSyncCache();
}

export function getAllServerMarketProducts(): Product[] {
  const db = loadDatabase();
  const activeStores = getAllServerStores().filter(
    (s) => s && s.id && s.active !== false && s.status !== 'suspended' && s.status !== 'disabled'
  );
  const all: Product[] = [];
  for (const st of activeStores) {
    const prods = getServerProducts(st.id).filter((p) => p && p.active !== false);
    all.push(...prods);
  }
  return deduplicateProducts(all, activeStores);
}

export function getServerReviews(storeId: string, storeSlug?: string): StoreReview[] {
  const db = loadDatabase();
  if (!db.reviews) db.reviews = {};
  const resolved = getServerStoreBySlugOrId(storeId) || (storeSlug ? getServerStoreBySlugOrId(storeSlug) : null);
  const collected = collectStoreCollectionEntries(db.reviews, storeId, resolved);
  if (storeSlug && db.reviews[storeSlug] && (!resolved || resolved.slug !== storeSlug)) {
    collected.push(...db.reviews[storeSlug]);
  }

  const isDemo = isDemoOrTrialStore(resolved || storeId);
  const byId = new Map<string, StoreReview>();
  for (const rev of collected) {
    if (rev && rev.id && !isSeededFakeReviewId(rev.id) && !byId.has(rev.id)) {
      byId.set(rev.id, isDemo ? { ...rev, verifiedPurchase: false } : rev);
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    const timeA = (a.createdAt as any)?.toMillis ? (a.createdAt as any).toMillis() : Number(a.createdAt) || 0;
    const timeB = (b.createdAt as any)?.toMillis ? (b.createdAt as any).toMillis() : Number(b.createdAt) || 0;
    return timeB - timeA;
  });
}

export function saveServerReview(storeId: string, review: StoreReview): StoreReview {
  const db = loadDatabase();
  if (!db.reviews) db.reviews = {};
  const resolved = getServerStoreBySlugOrId(storeId);
  const canonicalId = resolved?.id || storeId;
  if (!db.reviews[canonicalId]) {
    db.reviews[canonicalId] = [];
  }
  const existingIdx = db.reviews[canonicalId].findIndex((r) => r.id === review.id);
  if (existingIdx >= 0) {
    db.reviews[canonicalId][existingIdx] = { ...db.reviews[canonicalId][existingIdx], ...review };
  } else {
    db.reviews[canonicalId].unshift(review);
  }
  markPendingWrite(pendingLocalReviewStoreWrites, canonicalId, storeId, resolved?.slug);
  persistDatabase();
  invalidateFirestoreSyncCache();
  return review;
}

export function getAllServerReviewsSummary(): Record<string, { average: number; count: number }> {
  const summary: Record<string, { average: number; count: number }> = {};
  const stores = getAllServerStores();
  for (const st of stores) {
    const revs = getServerReviews(st.id, st.slug);
    if (revs.length > 0) {
      const sum = revs.reduce((acc, r) => acc + (Number(r.rating) || 5), 0);
      const avg = Number((sum / revs.length).toFixed(1));
      summary[st.id] = { average: avg, count: revs.length };
      if (st.slug) summary[st.slug] = { average: avg, count: revs.length };
    } else {
      summary[st.id] = { average: 0, count: 0 };
      if (st.slug) summary[st.slug] = { average: 0, count: 0 };
    }
  }
  return summary;
}

let lastFirestoreSyncAt = 0;
let syncGeneration = 0;
let inFlightSyncGeneration = -1;
let inFlightFirestoreSync: Promise<void> | null = null;
const FIRESTORE_SYNC_TTL_MS = 2000;

export function invalidateFirestoreSyncCache() {
  lastFirestoreSyncAt = 0;
  syncGeneration++;
}

async function runFirestoreSyncOnce(): Promise<void> {
  const fsDb = getServerFirestore();
  if (!fsDb) return;
  const localDb = loadDatabase();
  const deletedIds = localDb.deletedStoreIds || [];
  const now = Date.now();
  const prevSnapshotJson = JSON.stringify({
    stores: localDb.stores,
    categories: localDb.categories,
    products: localDb.products,
    reviews: localDb.reviews,
    platformSettings: localDb.platformSettings
  });

  try {
    const [storesSnap, productsSnap, categoriesSnap, reviewsSnap, legacyReviewsSnap, settingsSnap] = await Promise.all([
      getDocs(collection(fsDb, 'stores')).catch((err) => {
        console.warn('[PaTí Sync] Error consultando stores en Firestore:', err?.message || err);
        return null;
      }),
      getDocs(collection(fsDb, 'products')).catch((err) => {
        console.warn('[PaTí Sync] Error consultando products en Firestore:', err?.message || err);
        return null;
      }),
      getDocs(collection(fsDb, 'categories')).catch((err) => {
        console.warn('[PaTí Sync] Error consultando categories en Firestore:', err?.message || err);
        return null;
      }),
      getDocs(collection(fsDb, 'store_reviews')).catch((err) => {
        console.warn('[PaTí Sync] Error consultando store_reviews en Firestore:', err?.message || err);
        return null;
      }),
      getDocs(collection(fsDb, 'reviews')).catch(() => null),
      getDoc(doc(fsDb, 'platform_settings', 'global')).catch(() => null)
    ]);

    // 1. Tiendas: fuente autoritativa Firestore
    if (storesSnap !== null) {
      const fsStores: Store[] = [];
      const fsKeys = new Set<string>();

      storesSnap.docs.forEach((d) => {
        const raw = { id: d.id, ...(d.data() as any) } as Store;
        const st = normalizeOfficialDemoStore(raw);
        if (!isIdOrSlugDeleted(deletedIds, st)) {
          fsStores.push(st);
          const idKey = st.id.toLowerCase().trim();
          confirmedFirestoreStoreIds.add(idKey);
          fsKeys.add(idKey);
          if (st.slug) fsKeys.add(st.slug.toLowerCase().trim());
          clearPendingWrite(pendingLocalStoreWrites, st.id, st.slug);
        }
      });

      const pendingStores: Store[] = [];
      for (const localSt of localDb.stores) {
        if (!localSt || !localSt.id || isIdOrSlugDeleted(deletedIds, localSt)) continue;
        const idLow = localSt.id.toLowerCase().trim();
        const slugLow = (localSt.slug || '').toLowerCase().trim();
        if (fsKeys.has(idLow) || (slugLow && fsKeys.has(slugLow))) continue;
        const isUnconfirmedUserStore =
          (idLow.startsWith('store_') || Boolean(localSt.isTrial)) &&
          !confirmedFirestoreStoreIds.has(idLow);
        if (hasPendingWrite(pendingLocalStoreWrites, now, localSt.id, localSt.slug) || isUnconfirmedUserStore) {
          pendingStores.push(normalizeOfficialDemoStore(localSt));
        }
      }

      localDb.stores = deduplicateStores([...fsStores, ...pendingStores]);
    }

    const resolveStoreId = buildStoreIdResolver(localDb.stores);
    const activeKnownIds = new Set(localDb.stores.map((s) => s.id));

    // 2. Productos: fuente autoritativa Firestore (incluye 0 productos cuando la tienda está vacía o se eliminan productos)
    if (productsSnap !== null) {
      const fsProductsByStore: Record<string, Product[]> = {};
      productsSnap.docs.forEach((d) => {
        const rawProd = sanitizeLegacyProductImages({ id: d.id, ...(d.data() as any) } as Product);
        if (!rawProd.storeId) return;
        const resolvedId = resolveStoreId(rawProd.storeId);
        if (isIdOrSlugDeleted(deletedIds, rawProd.storeId) || isIdOrSlugDeleted(deletedIds, resolvedId)) {
          return;
        }
        const bucketId = resolvedId || rawProd.storeId;
        if (!fsProductsByStore[bucketId]) fsProductsByStore[bucketId] = [];
        fsProductsByStore[bucketId].push(
          bucketId !== rawProd.storeId ? { ...rawProd, storeId: bucketId } : rawProd
        );
      });

      const nextProducts: Record<string, Product[]> = {};
      for (const [stId, prods] of Object.entries(fsProductsByStore)) {
        nextProducts[stId] = deduplicateStoreProductsPreservingStoreId(prods, stId, localDb.stores);
        clearPendingWrite(pendingLocalProductStoreWrites, stId);
      }

      for (const st of localDb.stores) {
        if (nextProducts[st.id]) continue;
        if (hasPendingWrite(pendingLocalProductStoreWrites, now, st.id, st.slug)) {
          const existing = collectStoreCollectionEntries(localDb.products, st.id, st);
          nextProducts[st.id] = deduplicateStoreProductsPreservingStoreId(existing, st.id, localDb.stores);
        } else {
          nextProducts[st.id] = [];
        }
      }

      // Conservar solo escrituras locales recientes de tiendas aún en tránsito
      for (const existingKey of Object.keys(localDb.products || {})) {
        if (nextProducts[existingKey] || activeKnownIds.has(existingKey)) continue;
        if (hasPendingWrite(pendingLocalProductStoreWrites, now, existingKey)) {
          nextProducts[existingKey] = deduplicateStoreProductsPreservingStoreId(
            localDb.products[existingKey],
            existingKey,
            localDb.stores
          );
        }
      }

      localDb.products = nextProducts;
    }

    // 3. Categorías: fuente autoritativa Firestore
    if (categoriesSnap !== null) {
      const fsCatsByStore: Record<string, Category[]> = {};
      categoriesSnap.docs.forEach((d) => {
        const rawCat = { id: d.id, ...(d.data() as any) } as Category;
        if (!rawCat.storeId) return;
        const resolvedId = resolveStoreId(rawCat.storeId);
        if (isIdOrSlugDeleted(deletedIds, rawCat.storeId) || isIdOrSlugDeleted(deletedIds, resolvedId)) {
          return;
        }
        const bucketId = resolvedId || rawCat.storeId;
        if (!fsCatsByStore[bucketId]) fsCatsByStore[bucketId] = [];
        fsCatsByStore[bucketId].push(
          bucketId !== rawCat.storeId ? { ...rawCat, storeId: bucketId } : rawCat
        );
      });

      const nextCategories: Record<string, Category[]> = {};
      for (const [stId, cats] of Object.entries(fsCatsByStore)) {
        nextCategories[stId] = cats;
        clearPendingWrite(pendingLocalCategoryStoreWrites, stId);
      }
      for (const st of localDb.stores) {
        if (nextCategories[st.id]) continue;
        if (hasPendingWrite(pendingLocalCategoryStoreWrites, now, st.id, st.slug)) {
          nextCategories[st.id] = collectStoreCollectionEntries(localDb.categories, st.id, st);
        } else {
          nextCategories[st.id] = [];
        }
      }
      localDb.categories = nextCategories;
    }

    // 4. Reseñas: fuente autoritativa Firestore
    if (reviewsSnap !== null || legacyReviewsSnap !== null) {
      const fsReviewsByStore: Record<string, StoreReview[]> = {};
      const seenReviewIds = new Set<string>();

      const ingestSnap = (snap: typeof reviewsSnap) => {
        if (!snap) return;
        snap.docs.forEach((d) => {
          if (seenReviewIds.has(d.id)) return;
          const rawRev = { id: d.id, ...(d.data() as any) } as StoreReview;
          if (!rawRev.storeId) return;
          const resolvedId = resolveStoreId(rawRev.storeId);
          if (isIdOrSlugDeleted(deletedIds, rawRev.storeId) || isIdOrSlugDeleted(deletedIds, resolvedId)) {
            return;
          }
          seenReviewIds.add(d.id);
          const bucketId = resolvedId || rawRev.storeId;
          if (!fsReviewsByStore[bucketId]) fsReviewsByStore[bucketId] = [];
          fsReviewsByStore[bucketId].push(
            bucketId !== rawRev.storeId ? { ...rawRev, storeId: bucketId } : rawRev
          );
        });
      };

      ingestSnap(reviewsSnap);
      ingestSnap(legacyReviewsSnap);

      const nextReviews: Record<string, StoreReview[]> = {};
      for (const [stId, revs] of Object.entries(fsReviewsByStore)) {
        nextReviews[stId] = revs;
        clearPendingWrite(pendingLocalReviewStoreWrites, stId);
      }
      for (const st of localDb.stores) {
        if (nextReviews[st.id]) continue;
        if (hasPendingWrite(pendingLocalReviewStoreWrites, now, st.id, st.slug)) {
          nextReviews[st.id] = collectStoreCollectionEntries(localDb.reviews, st.id, st);
        } else {
          nextReviews[st.id] = [];
        }
      }
      localDb.reviews = nextReviews;
    }

    // 5. Configuración global
    if (settingsSnap !== null && settingsSnap.exists()) {
      localDb.platformSettings = {
        ...(localDb.platformSettings || {}),
        ...(settingsSnap.data() as any)
      };
    }

    const nextSnapshotJson = JSON.stringify({
      stores: localDb.stores,
      categories: localDb.categories,
      products: localDb.products,
      reviews: localDb.reviews,
      platformSettings: localDb.platformSettings
    });
    if (nextSnapshotJson !== prevSnapshotJson) {
      persistDatabase();
    }
    lastFirestoreSyncAt = Date.now();
  } catch (err) {
    console.warn('[PaTí Sync] Aviso sincronizando Firestore en servidor:', err);
  }
}

export async function syncServerDatabaseFromFirestore(force: boolean = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastFirestoreSyncAt < FIRESTORE_SYNC_TTL_MS) {
    return;
  }

  if (inFlightFirestoreSync) {
    const startedGen = inFlightSyncGeneration;
    await inFlightFirestoreSync;
    // Si force=true o la caché fue invalidada mientras corría el sync anterior, ejecutar uno nuevo
    if (!force && startedGen === syncGeneration) {
      return;
    }
    if (Date.now() - lastFirestoreSyncAt < 250 && startedGen === syncGeneration) {
      return;
    }
  }

  const currentGen = syncGeneration;
  inFlightSyncGeneration = currentGen;
  inFlightFirestoreSync = runFirestoreSyncOnce().finally(() => {
    inFlightFirestoreSync = null;
  });

  return inFlightFirestoreSync;
}

export function replyServerReview(storeId: string, reviewId: string, replyComment: string): boolean {
  const db = loadDatabase();
  const resolved = getServerStoreBySlugOrId(storeId);
  const canonicalId = resolved?.id || storeId;
  const list = db.reviews?.[canonicalId] || db.reviews?.[storeId];
  if (!list) return false;
  const target = list.find((r) => r.id === reviewId);
  if (target) {
    target.storeResponse = {
      comment: replyComment,
      createdAt: Date.now()
    };
    markPendingWrite(pendingLocalReviewStoreWrites, canonicalId, storeId, resolved?.slug);
    persistDatabase();
    invalidateFirestoreSyncCache();
    return true;
  }
  return false;
}

export function getServerPlatformSettings(): Record<string, any> {
  const db = loadDatabase();
  const defaults = {
    name: 'PaTí - Plaza de Comercio',
    description: 'Plataforma de comercio electrónico cubano.',
    commissionRate: 5,
    defaultCommissionMaxDays: 10,
    defaultCommissionAlertThresholdCUP: 1000,
    mainCurrency: 'CUP',
    cupPaymentInstructions: 'Transfermóvil o EnZona al número oficial de la plataforma.',
    phone: '+53 50000000',
    whatsappNumber: '+53 50000000',
    address: 'La Habana, Cuba'
  };
  return {
    ...defaults,
    ...(db.platformSettings || {}),
  };
}

export function saveServerPlatformSettings(settings: Record<string, any>): Record<string, any> {
  const db = loadDatabase();
  db.platformSettings = {
    ...(db.platformSettings || {}),
    ...settings,
    updatedAt: Date.now()
  };
  persistDatabase();
  invalidateFirestoreSyncCache();
  return db.platformSettings;
}
