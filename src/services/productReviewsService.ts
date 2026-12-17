import { Review } from '../types';
import { db } from '../firebase';
import {
  collection,
  query,
  where,
  onSnapshot,
  doc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  setDoc
} from 'firebase/firestore';
import { getSeededReviewsForProduct } from '../data/seededProductReviews';
import { isDemoOrTrialStore, isSeededFakeReviewId } from '../data/trialStoreData';

const LOCAL_PRODUCT_REVIEWS_PREFIX = 'pati_product_reviews_';
const LOCAL_STORE_PRODUCT_REVIEWS_PREFIX = 'pati_store_all_product_reviews_';

export interface ProductRatingSummary {
  average: number;
  count: number;
}

function getReviewTimestamp(r: Review): number {
  if (!r.createdAt) return 0;
  if (typeof r.createdAt === 'number') return r.createdAt;
  if (typeof r.createdAt?.toMillis === 'function') return r.createdAt.toMillis();
  if (typeof r.createdAt?.seconds === 'number') return r.createdAt.seconds * 1000;
  const parsed = new Date(r.createdAt).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

function sanitizeProductReviewList(list: Review[]): Review[] {
  return (Array.isArray(list) ? list : [])
    .filter((r) => r && r.id && !isSeededFakeReviewId(r.id))
    .map((r) => (isDemoOrTrialStore(r.storeId) ? { ...r, verifiedPurchase: false } : r));
}

export function getLocalProductReviews(productId: string): Review[] {
  if (typeof window === 'undefined' || !productId) return [];
  try {
    const raw = localStorage.getItem(`${LOCAL_PRODUCT_REVIEWS_PREFIX}${productId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const clean = sanitizeProductReviewList(parsed);
        if (clean.length !== parsed.length) {
          saveLocalProductReviews(productId, clean);
        }
        return clean;
      }
    }
  } catch {}
  return [];
}

export function saveLocalProductReviews(productId: string, reviews: Review[]) {
  if (typeof window === 'undefined' || !productId) return;
  try {
    localStorage.setItem(`${LOCAL_PRODUCT_REVIEWS_PREFIX}${productId}`, JSON.stringify(reviews));
  } catch {}
}

export function mergeProductReviews(
  productId: string,
  remoteOrLocal: Review[],
  productName?: string
): Review[] {
  const seeded = sanitizeProductReviewList(getSeededReviewsForProduct(productId, productName));
  const localOnly = getLocalProductReviews(productId);
  const remoteClean = sanitizeProductReviewList(remoteOrLocal);
  const map = new Map<string, Review>();

  for (const r of seeded) {
    if (r?.id) map.set(r.id, r);
  }
  for (const r of localOnly) {
    if (r?.id) map.set(r.id, r);
  }
  for (const r of remoteClean) {
    if (!r?.id) continue;
    const existing = map.get(r.id);
    if (!existing) {
      map.set(r.id, r);
    } else {
      const mergedResponse = r.storeResponse?.comment ? r.storeResponse : existing.storeResponse;
      map.set(r.id, {
        ...existing,
        ...r,
        ...(mergedResponse ? { storeResponse: mergedResponse } : {}),
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => getReviewTimestamp(b) - getReviewTimestamp(a));
}

export function calculateProductRatingSummary(reviews: Review[]): ProductRatingSummary {
  if (!reviews || reviews.length === 0) {
    return { average: 0, count: 0 };
  }
  const sum = reviews.reduce((acc, r) => acc + (Number(r.rating) || 5), 0);
  const average = Number((sum / reviews.length).toFixed(1));
  return { average, count: reviews.length };
}

/**
 * Single source of truth synchronous helper used by ProductCard & ProductDetail initial render.
 */
export function getUnifiedProductRatingSync(
  productId: string,
  productName?: string
): ProductRatingSummary {
  const merged = mergeProductReviews(productId, [], productName);
  return calculateProductRatingSummary(merged);
}

/**
 * Subscribes to live product reviews (merged Seeded + LocalStorage + Firestore).
 */
export function subscribeToProductReviews(
  productId: string,
  productName: string | undefined,
  callback: (reviews: Review[], summary: ProductRatingSummary) => void
): () => void {
  const emit = (remoteList: Review[]) => {
    const merged = mergeProductReviews(productId, remoteList, productName);
    callback(merged, calculateProductRatingSummary(merged));
  };

  emit([]);

  const handleLocalUpdate = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    if (!detail?.productId || detail.productId === productId) {
      emit([]);
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('pati_product_reviews_updated', handleLocalUpdate);
  }

  let unsubFirestore = () => {};
  try {
    const q = query(collection(db, 'reviews'), where('productId', '==', productId));
    unsubFirestore = onSnapshot(
      q,
      (snapshot) => {
        const fetched: Review[] = [];
        snapshot.forEach((d) => {
          fetched.push({ id: d.id, ...d.data() } as Review);
        });
        emit(fetched);
      },
      () => {
        emit([]);
      }
    );
  } catch {
    // offline fallback already emitted
  }

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pati_product_reviews_updated', handleLocalUpdate);
    }
    unsubFirestore();
  };
}

/**
 * Subscribes to ALL product reviews for a store (for Dashboard moderation).
 */
export function subscribeToStoreProductReviews(
  storeId: string,
  products: { id: string; name: string }[],
  callback: (reviews: Review[]) => void
): () => void {
  const buildAll = (remoteList: Review[]) => {
    const map = new Map<string, Review>();
    // Include seeded + local reviews for every product in this store
    for (const p of products) {
      const mergedForProd = mergeProductReviews(p.id, [], p.name);
      for (const r of mergedForProd) {
        map.set(r.id, r);
      }
    }
    // Also any extra saved at store-level local cache
    try {
      const raw = localStorage.getItem(`${LOCAL_STORE_PRODUCT_REVIEWS_PREFIX}${storeId}`);
      if (raw) {
        const parsed: Review[] = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((r) => { if (r?.id) map.set(r.id, r); });
        }
      }
    } catch {}
    // Merge Firestore
    for (const r of sanitizeProductReviewList(remoteList)) {
      if (r?.id) map.set(r.id, r);
    }
    callback(Array.from(map.values()).sort((a, b) => getReviewTimestamp(b) - getReviewTimestamp(a)));
  };

  buildAll([]);

  const handleLocalUpdate = () => buildAll([]);
  if (typeof window !== 'undefined') {
    window.addEventListener('pati_product_reviews_updated', handleLocalUpdate);
  }

  let unsubFirestore = () => {};
  try {
    const q = query(collection(db, 'reviews'), where('storeId', '==', storeId));
    unsubFirestore = onSnapshot(
      q,
      (snap) => {
        const remote: Review[] = [];
        snap.forEach((d) => remote.push({ id: d.id, ...d.data() } as Review));
        buildAll(remote);
      },
      () => buildAll([])
    );
  } catch {}

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pati_product_reviews_updated', handleLocalUpdate);
    }
    unsubFirestore();
  };
}

export async function addProductReview(data: {
  productId: string;
  storeId: string;
  userId: string;
  userName: string;
  userEmail?: string;
  rating: number;
  comment: string;
}): Promise<Review> {
  const newReview: Review = {
    id: `prev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    productId: data.productId,
    storeId: data.storeId,
    userId: data.userId || 'anon',
    userName: data.userName.trim() || 'Cliente PaTí',
    userEmail: data.userEmail || '',
    rating: Math.max(1, Math.min(5, Math.round(data.rating || 5))),
    comment: data.comment.trim(),
    createdAt: Date.now(),
    verifiedPurchase: false
  };

  const currentLocal = getLocalProductReviews(data.productId);
  const updatedLocal = [newReview, ...currentLocal];
  saveLocalProductReviews(data.productId, updatedLocal);

  try {
    await setDoc(doc(db, 'reviews', newReview.id), {
      id: newReview.id,
      productId: newReview.productId,
      storeId: newReview.storeId,
      userId: newReview.userId,
      userName: newReview.userName,
      userEmail: newReview.userEmail || '',
      rating: newReview.rating,
      comment: newReview.comment,
      createdAt: serverTimestamp(),
      verifiedPurchase: false
    });
  } catch (err) {
    console.warn('Reseña de producto guardada localmente (Firestore diferido):', err);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('pati_product_reviews_updated', {
        detail: { productId: data.productId, storeId: data.storeId }
      })
    );
  }

  return newReview;
}

export async function replyToProductReview(
  reviewId: string,
  productId: string,
  storeId: string,
  replyText: string,
  existingReview?: Review
): Promise<void> {
  const replyObj = {
    comment: replyText.trim(),
    createdAt: Date.now()
  };

  // Update in local cache (and materialize seeded review locally if replying to a seeded one)
  const currentLocal = getLocalProductReviews(productId);
  const existsInLocal = currentLocal.some((r) => r.id === reviewId);
  const updatedLocal = existsInLocal
    ? currentLocal.map((r) => (r.id === reviewId ? { ...r, storeResponse: replyObj } : r))
    : existingReview
      ? [{ ...existingReview, storeResponse: replyObj }, ...currentLocal]
      : currentLocal;
  saveLocalProductReviews(productId, updatedLocal);

  try {
    if (reviewId.startsWith('prev-')) {
      // Seeded / local review -> upsert in Firestore if permitted
      await setDoc(
        doc(db, 'reviews', reviewId),
        {
          ...(existingReview || { productId, storeId, rating: 5, comment: '' }),
          storeResponse: { comment: replyText.trim(), createdAt: serverTimestamp() }
        },
        { merge: true }
      );
    } else {
      await updateDoc(doc(db, 'reviews', reviewId), {
        storeResponse: {
          comment: replyText.trim(),
          createdAt: serverTimestamp()
        }
      });
    }
  } catch (err) {
    console.warn('Respuesta guardada localmente (Firestore diferido):', err);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('pati_product_reviews_updated', {
        detail: { productId, storeId }
      })
    );
  }
}

export async function deleteProductReview(
  reviewId: string,
  productId: string,
  storeId: string
): Promise<void> {
  const currentLocal = getLocalProductReviews(productId).filter((r) => r.id !== reviewId);
  saveLocalProductReviews(productId, currentLocal);

  try {
    await deleteDoc(doc(db, 'reviews', reviewId));
  } catch (err) {
    console.warn('Eliminación en Firestore diferida:', err);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('pati_product_reviews_updated', {
        detail: { productId, storeId }
      })
    );
  }
}
