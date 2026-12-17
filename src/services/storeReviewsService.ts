import { StoreReview } from '../types';
import { db, getAuthHeaders } from '../firebase';
import { 
  collection, 
  query, 
  where, 
  onSnapshot, 
  doc, 
  setDoc,
  updateDoc, 
  serverTimestamp 
} from 'firebase/firestore';
import { getInitialStoreReviews } from '../data/seededStoreReviews';
import { isDemoOrTrialStore, isSeededFakeReviewId } from '../data/trialStoreData';

const LOCAL_STORAGE_KEY_PREFIX = 'pati_store_reviews_';

function getStoreReviewTimestamp(r: StoreReview): number {
  if (!r?.createdAt) return 0;
  if (typeof r.createdAt === 'number') return r.createdAt;
  if (typeof r.createdAt?.toMillis === 'function') return r.createdAt.toMillis();
  if (typeof r.createdAt?.seconds === 'number') return r.createdAt.seconds * 1000;
  const parsed = new Date(r.createdAt).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

function sanitizeStoreReviewList(storeId: string, list: StoreReview[]): StoreReview[] {
  const isDemo = isDemoOrTrialStore(storeId);
  return (Array.isArray(list) ? list : [])
    .filter((r) => r && r.id && !isSeededFakeReviewId(r.id))
    .map((r) => (isDemo ? { ...r, verifiedPurchase: false } : r));
}

export function getLocalStoreReviews(storeId: string, storeSlug?: string): StoreReview[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_STORAGE_KEY_PREFIX}${storeId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const clean = sanitizeStoreReviewList(storeId, parsed);
        if (clean.length !== parsed.length) {
          saveLocalStoreReviews(storeId, clean);
        }
        return clean;
      }
    }
  } catch {
    // ignore
  }
  return getInitialStoreReviews(storeId, storeSlug);
}

export function saveLocalStoreReviews(storeId: string, reviews: StoreReview[]) {
  try {
    localStorage.setItem(`${LOCAL_STORAGE_KEY_PREFIX}${storeId}`, JSON.stringify(reviews));
  } catch {
    // ignore
  }
}

export interface StoreRatingSummary {
  average: number;
  count: number;
  distribution: {
    5: number;
    4: number;
    3: number;
    2: number;
    1: number;
  };
  recommendationRate: number; // percentage (0 - 100)
}

export function calculateStoreRating(reviews: StoreReview[]): StoreRatingSummary {
  if (!reviews || reviews.length === 0) {
    return {
      average: 0,
      count: 0,
      distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
      recommendationRate: 0
    };
  }

  const distribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let sum = 0;
  let positiveCount = 0;

  for (const r of reviews) {
    const star = Math.max(1, Math.min(5, Math.round(r.rating || 5))) as 1 | 2 | 3 | 4 | 5;
    distribution[star] = (distribution[star] || 0) + 1;
    sum += r.rating || 5;
    if (r.rating >= 4) {
      positiveCount++;
    }
  }

  const average = Number((sum / reviews.length).toFixed(1));
  const recommendationRate = Math.round((positiveCount / reviews.length) * 100);

  return {
    average,
    count: reviews.length,
    distribution,
    recommendationRate
  };
}

function mergeReviewLists(storeId: string, ...sources: StoreReview[][]): StoreReview[] {
  const map = new Map<string, StoreReview>();
  for (const list of sources) {
    for (const r of sanitizeStoreReviewList(storeId, list)) {
      if (!r?.id) continue;
      const existing = map.get(r.id);
      if (!existing) {
        map.set(r.id, r);
      } else {
        const mergedResponse = r.storeResponse?.comment
          ? r.storeResponse
          : existing.storeResponse;
        const nextCreatedAt =
          getStoreReviewTimestamp(r) > 0
            ? r.createdAt
            : existing.createdAt;
        map.set(r.id, {
          ...existing,
          ...r,
          createdAt: nextCreatedAt,
          ...(mergedResponse ? { storeResponse: mergedResponse } : {}),
        });
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => getStoreReviewTimestamp(b) - getStoreReviewTimestamp(a));
}

export async function fetchAllStoresReviewsSummary(): Promise<Record<string, { average: number; count: number }>> {
  try {
    const res = await fetch('/api/stores/reviews-summary', { cache: 'no-store' });
    if (res.ok) {
      const json = await res.json();
      if (json && typeof json === 'object') return json;
    }
  } catch {
    // fallback silently
  }
  return {};
}

export function subscribeToStoreReviews(
  storeId: string,
  storeSlug: string | undefined,
  callback: (reviews: StoreReview[]) => void
): () => void {
  let serverReviews: StoreReview[] = [];
  let firestoreReviews: StoreReview[] = [];
  let hasServerResponded = false;
  let hasFirestoreResponded = false;
  let active = true;

  const initialLocal = getLocalStoreReviews(storeId, storeSlug);
  callback(initialLocal);

  const emitCombined = () => {
    if (!active) return;
    const localReviews = getLocalStoreReviews(storeId, storeSlug);
    const merged = mergeReviewLists(storeId, localReviews, serverReviews, firestoreReviews);
    if (merged.length > 0) {
      saveLocalStoreReviews(storeId, merged);
      callback(merged);
      return;
    }
    if (hasServerResponded && hasFirestoreResponded) {
      const seeded = getInitialStoreReviews(storeId, storeSlug);
      saveLocalStoreReviews(storeId, seeded);
      callback(seeded);
    }
  };

  const handleLocalUpdate = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    if (!detail?.storeId || detail.storeId === storeId) {
      emitCombined();
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('pati_store_reviews_updated', handleLocalUpdate);
  }

  // Consultar servidor backend transparente en paralelo
  fetch(`/api/stores/${encodeURIComponent(storeId)}/reviews`, { cache: 'no-store' })
    .then(res => res.ok ? res.json() : null)
    .then((fetchedServer) => {
      hasServerResponded = true;
      if (Array.isArray(fetchedServer)) {
        serverReviews = fetchedServer;
      }
      emitCombined();
    })
    .catch(() => {
      hasServerResponded = true;
      emitCombined();
    });

  let unsubscribeFirestore = () => {};
  try {
    const q = query(
      collection(db, 'store_reviews'),
      where('storeId', '==', storeId)
    );

    unsubscribeFirestore = onSnapshot(
      q,
      (snapshot) => {
        hasFirestoreResponded = true;
        const fetched: StoreReview[] = [];
        snapshot.forEach((docSnap) => {
          fetched.push({ id: docSnap.id, ...docSnap.data() } as StoreReview);
        });
        firestoreReviews = fetched;
        emitCombined();
      },
      (error) => {
        console.warn('Advertencia al consultar store_reviews de Firestore, usando caché local:', error);
        hasFirestoreResponded = true;
        emitCombined();
      }
    );
  } catch (err) {
    console.warn('Error inicializando Firestore listener para store_reviews:', err);
    hasFirestoreResponded = true;
    emitCombined();
  }

  return () => {
    active = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener('pati_store_reviews_updated', handleLocalUpdate);
    }
    unsubscribeFirestore();
  };
}

export async function addStoreReview(
  storeId: string,
  data: {
    userId: string;
    userName: string;
    userEmail?: string;
    userAvatar?: string;
    rating: number;
    comment: string;
    tags?: string[];
  }
): Promise<StoreReview> {
  const newReview: StoreReview = {
    id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    storeId,
    userId: data.userId || 'anon',
    userName: data.userName.trim() || 'Cliente PaTí',
    userEmail: data.userEmail || '',
    ...(data.userAvatar ? { userAvatar: data.userAvatar } : {}),
    rating: Math.max(1, Math.min(5, Math.round(data.rating || 5))),
    comment: data.comment.trim(),
    createdAt: Date.now(),
    verifiedPurchase: false,
    tags: Array.isArray(data.tags) ? data.tags : [],
    likes: 0
  };

  // 1. Guardar inmediatamente en localStorage y notificar UI al instante
  const current = getLocalStoreReviews(storeId);
  const updated = [newReview, ...current.filter((r) => r.id !== newReview.id)];
  saveLocalStoreReviews(storeId, updated);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('pati_store_reviews_updated', {
      detail: { storeId, reviews: updated }
    }));
  }

  // 2. Guardar en backend Express con ID unificado
  try {
    await fetch(`/api/stores/${encodeURIComponent(storeId)}/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newReview)
    });
  } catch {
    // fallback local ya garantizado
  }

  // 3. Guardar en Firestore con el mismo ID (setDoc evita duplicados y desincronización de ID)
  try {
    const { storeResponse: _sr, ...firestoreDoc } = newReview as any;
    await setDoc(doc(db, 'store_reviews', newReview.id), {
      ...firestoreDoc,
      createdAt: serverTimestamp()
    });
  } catch (err) {
    console.warn('No se pudo guardar en Firestore (continuando con persistencia local/servidor):', err);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('pati_store_reviews_updated', {
      detail: { storeId, reviews: updated }
    }));
  }

  return newReview;
}

export async function addStoreOwnerResponse(
  reviewId: string,
  storeId: string,
  replyText: string
): Promise<void> {
  const cleanReply = replyText.trim();
  const replyObj = {
    comment: cleanReply,
    createdAt: Date.now()
  };

  // 1. Actualizar localStorage y notificar UI al instante
  const current = getLocalStoreReviews(storeId);
  const updated = current.map(r => r.id === reviewId ? { ...r, storeResponse: replyObj } : r);
  saveLocalStoreReviews(storeId, updated);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('pati_store_reviews_updated', {
      detail: { storeId, reviews: updated }
    }));
  }

  // 2. Actualizar backend Express
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    await fetch(`/api/stores/${encodeURIComponent(storeId)}/reviews/${encodeURIComponent(reviewId)}/reply`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ replyText: cleanReply })
    });
  } catch {
    // continuar con persistencia local / Firestore
  }

  // 3. Actualizar Firestore
  try {
    await updateDoc(doc(db, 'store_reviews', reviewId), {
      storeResponse: {
        comment: cleanReply,
        createdAt: serverTimestamp()
      }
    });
  } catch (err) {
    console.warn('No se pudo actualizar respuesta en Firestore:', err);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('pati_store_reviews_updated', {
      detail: { storeId, reviews: updated }
    }));
  }
}

export type CommercialToneType = 
  | 'gratitude_commercial'     // Reseñas 4 y 5 estrellas: Agradecimiento comercial y fidelización
  | 'proactive_negative'       // Reseñas 1 a 3 estrellas: Atención empática, cero discordia y solución directa
  | 'delivery_logistics'       // Reseñas sobre envíos o empaque
  | 'quality_product';        // Reseñas sobre frescura o calidad

/**
 * Moderador Comercial de Respuestas a Reseñas:
 * Genera respuestas con tono comercial de alta cortesía y agradecimiento,
 * analizando el contenido real del cliente, sin entrar en discordia,
 * y dando atención proactiva y empática inmediata a las valoraciones negativas (1 a 3 estrellas).
 */
export function generateCommercialReviewResponse(
  review: StoreReview,
  storeName: string,
  tone?: CommercialToneType
): string {
  const rating = Number(review.rating) || 5;
  const comment = (review.comment || '').toLowerCase().trim();
  const clientName = review.userName && review.userName !== 'anon' ? review.userName : 'estimado cliente';

  // Si el usuario especificó un tono o si el rating es negativo/regular (1 a 3 estrellas)
  if (tone === 'proactive_negative' || (!tone && rating <= 3)) {
    if (comment.includes('demor') || comment.includes('tard') || comment.includes('entrega') || comment.includes('mensajer')) {
      return `Estimado/a ${clientName}: Muchas gracias por informarnos con tanta claridad. En ${storeName} apreciamos sinceramente tu sinceridad y lamentamos el retraso en la entrega de tu pedido. Queremos compensarte y garantizar que tu próxima entrega sea impecable. Por favor comunícate a nuestro número de contacto o WhatsApp de la tienda para ofrecerte una solución prioritaria. ¡Tu tiempo y satisfacción son lo primero para nosotros!`;
    }

    if (comment.includes('precio') || comment.includes('caro') || comment.includes('cost')) {
      return `Estimado/a ${clientName}: Agradecemos sinceramente tu valoración y opinión sobre nuestros precios. En ${storeName} nos esforzamos por mantener tarifas justas y márgenes protegidos bajo el costo real de reposición en Cuba. Además, contamos con escalas mayoristas y descuentos por empaque que permiten ahorrar más por volumen. Queremos escucharte y ofrecerte la mejor opción comercial en tu próxima compra; por favor escríbenos directamente. ¡Muchas gracias por tu preferencia!`;
    }

    return `Estimado/a ${clientName}: Muchísimas gracias por hacernos saber tu experiencia. En ${storeName} nos tomamos cada comentario con la máxima seriedad y lamentamos de corazón que este pedido no haya cumplido plenamente con el estándar de excelencia que nos exigimos. Queremos resolver cualquier detalle y brindarte una atención preferencial: por favor contáctanos por WhatsApp para atenderte de inmediato. ¡Agradecemos tu confianza y trabajamos para servirte cada día mejor!`;
  }

  if (tone === 'delivery_logistics' || comment.includes('rápido') || comment.includes('puntual') || comment.includes('envío')) {
    return `¡Muchísimas gracias por tu comentario, ${clientName}! En ${storeName} nos complace saber que la entrega y el empaque llegaron en tiempo y forma. Trabajamos constantemente con nuestros mensajeros locales para que recibas tus compras con rapidez y seguridad. ¡Esperamos tener el placer de atenderte nuevamente muy pronto!`;
  }

  // Tono de agradecimiento comercial cálido y fidelización (4 a 5 estrellas)
  return `¡Muchísimas gracias por tu compra y por tus amables palabras, ${clientName}! Para todo el equipo de ${storeName} es un verdadero orgullo saber que disfrutaste de la calidad de nuestros productos y de la atención brindada. Tu satisfacción y fidelidad son nuestra mayor motivación para seguir creciendo en la plaza comercial. ¡Te esperamos pronto en tu próxima compra!`;
}
