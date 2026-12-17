import { Product, Store } from '../types';
import { getSavedCustomerOrders } from './orderTracking';

const RECENTLY_VIEWED_PREFIX = 'pati_recently_viewed_';

interface RecentlyViewedEntry {
  productId: string;
  viewedAt: number;
}

export function recordRecentlyViewed(storeId: string, productId: string) {
  if (typeof window === 'undefined' || !storeId || !productId) return;
  try {
    const key = `${RECENTLY_VIEWED_PREFIX}${storeId}`;
    const raw = localStorage.getItem(key);
    const list: RecentlyViewedEntry[] = raw ? JSON.parse(raw) : [];
    const filtered = (Array.isArray(list) ? list : []).filter((item) => item.productId !== productId);
    const next = [{ productId, viewedAt: Date.now() }, ...filtered].slice(0, 12);
    localStorage.setItem(key, JSON.stringify(next));
  } catch {}
}

export function getRecentlyViewedProducts(
  storeId: string,
  allProducts: Product[],
  excludeProductId?: string,
  limit = 6
): Product[] {
  if (typeof window === 'undefined' || !storeId || !Array.isArray(allProducts) || allProducts.length === 0) {
    return [];
  }
  try {
    const key = `${RECENTLY_VIEWED_PREFIX}${storeId}`;
    const raw = localStorage.getItem(key);
    const list: RecentlyViewedEntry[] = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];

    const byId = new Map<string, Product>(allProducts.map((p) => [p.id, p]));
    const resolved: Product[] = [];
    for (const entry of list) {
      if (entry.productId === excludeProductId) continue;
      const prod = byId.get(entry.productId);
      if (prod) {
        resolved.push(prod);
      }
      if (resolved.length >= limit) break;
    }
    return resolved;
  } catch {
    return [];
  }
}

export function getRelatedProducts(
  product: Product,
  allProducts: Product[],
  limit = 4
): Product[] {
  if (!product || !Array.isArray(allProducts)) return [];
  const sameCategory = allProducts.filter(
    (p) => p.id !== product.id && p.stock > 0 && p.category?.toLowerCase() === product.category?.toLowerCase()
  );
  const others = allProducts.filter(
    (p) => p.id !== product.id && p.stock > 0 && p.category?.toLowerCase() !== product.category?.toLowerCase()
  );
  return [...sameCategory, ...others].slice(0, limit);
}

/**
 * Recommends complementary products based on:
 * 1) Store owner's suggestedBundles in settings
 * 2) Historical order co-occurrence
 * 3) Cuban grocery/pantry affinity rules
 */
export function getAlsoBoughtProducts(
  targetProducts: Product[],
  allProducts: Product[],
  store?: Store | null,
  limit = 4
): Product[] {
  if (!Array.isArray(targetProducts) || targetProducts.length === 0 || !Array.isArray(allProducts)) {
    return [];
  }

  const targetIds = new Set(targetProducts.map((p) => p.id));
  const byId = new Map<string, Product>(allProducts.filter((p) => p.stock > 0).map((p) => [p.id, p]));
  const scores = new Map<string, number>();

  const bumpScore = (prodId: string, weight: number) => {
    if (targetIds.has(prodId) || !byId.has(prodId)) return;
    scores.set(prodId, (scores.get(prodId) || 0) + weight);
  };

  // 1) Owner-curated bundles from store.settings.suggestedBundles
  const bundles = store?.settings?.suggestedBundles || [];
  for (const bundle of bundles) {
    if (bundle.active === false) continue;
    const triggers = bundle.triggerProductIds && bundle.triggerProductIds.length > 0
      ? bundle.triggerProductIds
      : bundle.productIds || [];
    const suggested = bundle.suggestedProductIds && bundle.suggestedProductIds.length > 0
      ? bundle.suggestedProductIds
      : bundle.productIds || [];
    const matchesTrigger =
      triggers.length === 0 || triggers.some((id) => targetIds.has(id));
    if (matchesTrigger && Array.isArray(suggested)) {
      suggested.forEach((id) => bumpScore(id, 50));
    }
  }

  // 2) Order co-occurrence from customer's past orders
  const orders = getSavedCustomerOrders();
  for (const ord of orders) {
    const itemIds = (ord.items || []).map((it) => it.productId);
    if (itemIds.some((id) => targetIds.has(id))) {
      itemIds.forEach((id) => bumpScore(id, 20));
    }
  }

  // 3) Smart complementary category & Cuban pantry pairings
  const targetText = targetProducts.map((p) => `${p.name} ${p.category}`.toLowerCase()).join(' ');
  const isFoodBasket = /(arroz|frijol|aceite|pollo|cerdo|picadillo|pasta|huevo|leche|despensa|cárnico)/.test(targetText);
  const isBeverageOnly = /(refresco|tukola|cerveza|agua|jugo|bebida)/.test(targetText) && !isFoodBasket;

  for (const candidate of allProducts) {
    if (candidate.stock <= 0 || targetIds.has(candidate.id)) continue;
    const candText = `${candidate.name} ${candidate.category}`.toLowerCase();

    if (targetText.includes('arroz') && /(frijol|aceite|pollo|picadillo)/.test(candText)) {
      bumpScore(candidate.id, 18);
    } else if (/(pollo|picadillo|cerdo|cárnico)/.test(targetText) && /(arroz|aceite|frijol|tukola|refresco)/.test(candText)) {
      bumpScore(candidate.id, 16);
    } else if (isFoodBasket && /(bebida|refresco|tukola|aseo|detergente|jabón)/.test(candText)) {
      bumpScore(candidate.id, 12);
    } else if (isBeverageOnly && /(arroz|pollo|picadillo|galleta|snack|despensa)/.test(candText)) {
      bumpScore(candidate.id, 12);
    } else {
      const sameCategory = targetProducts.some((t) => t.category === candidate.category);
      bumpScore(candidate.id, sameCategory ? 4 : 7);
    }
  }

  return Array.from(scores.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => byId.get(id)!)
    .filter(Boolean)
    .slice(0, limit);
}
