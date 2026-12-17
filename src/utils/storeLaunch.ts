import { doc, setDoc } from 'firebase/firestore';
import { db, getAuthHeaders } from '../firebase';
import { Product, Store } from '../types';
import {
  saveAllStoresToOfflineCache,
  saveStoreToOfflineCache,
  saveUserStoreLocally,
} from './offlineCache';

export type StoreLaunchState = 'draft' | 'launched' | 'paused' | 'suspended' | 'disabled';

export function getStoreLaunchState(store?: Partial<Store> | null): StoreLaunchState {
  if (!store) return 'draft';
  if (store.status === 'suspended') return 'suspended';
  if (store.status === 'disabled') return 'disabled';
  if (store.active === false) {
    return store.launchedAt ? 'paused' : 'draft';
  }
  return 'launched';
}

export function isStorePubliclyVisible(store?: Partial<Store> | null): boolean {
  if (!store) return false;
  return (
    store.active !== false &&
    store.status !== 'suspended' &&
    store.status !== 'disabled'
  );
}

export interface LaunchChecklistItem {
  id: 'identity' | 'contact' | 'products' | 'logistics';
  label: string;
  detail: string;
  completed: boolean;
  actionPath: string;
  actionLabel: string;
}

export interface StoreLaunchReadiness {
  items: LaunchChecklistItem[];
  completedCount: number;
  totalCount: number;
  activeProductsCount: number;
  allReady: boolean;
  canLaunch: boolean;
  blockedReason?: string;
}

export function computeStoreLaunchReadiness(
  store?: Partial<Store> | null,
  products: Product[] = []
): StoreLaunchReadiness {
  const activeProductsCount = products.filter((p) => p && p.active !== false).length;
  const hasIdentity = Boolean(
    store?.name?.trim() &&
      store?.location?.province?.trim() &&
      store?.location?.municipality?.trim()
  );
  const hasContact = Boolean(
    (store?.ownerPhone && store.ownerPhone.trim().length >= 6) ||
      (store?.settings?.whatsappNumber && store.settings.whatsappNumber.trim().length >= 6)
  );
  const hasProducts = activeProductsCount > 0;
  const hasLogistics = Boolean(
    (Array.isArray(store?.settings?.activePaymentMethods) &&
      store.settings.activePaymentMethods.length > 0) ||
      store?.settings?.cupPaymentInstructions?.trim() ||
      store?.settings?.homeDeliveryEnabled !== undefined
  );

  const items: LaunchChecklistItem[] = [
    {
      id: 'identity',
      label: 'Identidad y ubicación',
      detail: hasIdentity
        ? `${store?.location?.municipality}, ${store?.location?.province}`
        : 'Completa nombre y ubicación de la tienda',
      completed: hasIdentity,
      actionPath: '/Dashboard/settings',
      actionLabel: 'Completar datos',
    },
    {
      id: 'contact',
      label: 'WhatsApp / Teléfono de pedidos',
      detail: hasContact
        ? store?.settings?.whatsappNumber || store?.ownerPhone || 'Configurado'
        : 'Agrega un número para recibir los pedidos',
      completed: hasContact,
      actionPath: '/Dashboard/settings',
      actionLabel: 'Agregar teléfono',
    },
    {
      id: 'products',
      label: 'Catálogo de productos',
      detail: hasProducts
        ? `${activeProductsCount} producto(s) activo(s) listo(s)`
        : 'Crea o importa tus productos antes de salir al mercado',
      completed: hasProducts,
      actionPath: '/Dashboard/products',
      actionLabel: 'Agregar productos',
    },
    {
      id: 'logistics',
      label: 'Pagos y entrega configurados',
      detail: hasLogistics
        ? 'Métodos de pago y envío configurados'
        : 'Revisa tarifas de domicilio y transferencias',
      completed: hasLogistics,
      actionPath: '/Dashboard/settings',
      actionLabel: 'Revisar ajustes',
    },
  ];

  const completedCount = items.filter((i) => i.completed).length;
  const isBlockedByPlatform = store?.status === 'suspended' || store?.status === 'disabled';

  return {
    items,
    completedCount,
    totalCount: items.length,
    activeProductsCount,
    allReady: completedCount === items.length,
    canLaunch: !isBlockedByPlatform,
    blockedReason:
      store?.status === 'suspended'
        ? 'La tienda está suspendida temporalmente por la plataforma.'
        : store?.status === 'disabled'
        ? 'La tienda está inhabilitada por la plataforma.'
        : undefined,
  };
}

export async function updateStoreMarketVisibility({
  store,
  action,
}: {
  store: Store;
  action: 'launch' | 'pause';
}): Promise<Store> {
  if (store.status === 'suspended' || store.status === 'disabled') {
    throw new Error(
      'Esta tienda está suspendida o inhabilitada por la administración y no puede cambiar su visibilidad pública.'
    );
  }

  const now = Date.now();
  const nextActive = action === 'launch';
  const nextLaunchedAt =
    action === 'launch'
      ? store.launchedAt || now
      : store.launchedAt || now;

  let serverUpdatedStore: Store | null = null;
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/stores/${encodeURIComponent(store.id)}/launch`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action }),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      if (res.status === 403 || res.status === 400) {
        throw new Error(errData?.error || 'No tienes permiso para cambiar el estado de lanzamiento.');
      }
    } else {
      const payload = await res.json().catch(() => null);
      if (payload?.store?.id) {
        serverUpdatedStore = payload.store as Store;
      }
    }
  } catch (err: any) {
    if (err?.message && (err.message.includes('permiso') || err.message.includes('suspendida') || err.message.includes('inhabilitada'))) {
      throw err;
    }
  }

  const updatedStore: Store = {
    ...(store || {}),
    ...(serverUpdatedStore || {}),
    active: nextActive,
    launchedAt: serverUpdatedStore?.launchedAt ?? nextLaunchedAt,
    updatedAt: now,
  };

  saveUserStoreLocally(updatedStore);
  saveStoreToOfflineCache(updatedStore.id, updatedStore);
  if (updatedStore.slug && updatedStore.slug !== updatedStore.id) {
    saveStoreToOfflineCache(updatedStore.slug, updatedStore);
  }
  saveAllStoresToOfflineCache([updatedStore]);

  try {
    const cloudPayload = {
      active: nextActive,
      launchedAt: updatedStore.launchedAt,
      updatedAt: now,
    };
    await Promise.race([
      setDoc(doc(db, 'stores', updatedStore.id), cloudPayload, { merge: true }),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);
  } catch (fsErr) {
    console.warn('Sincronización de lanzamiento en Firestore diferida:', fsErr);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('pati_stores_changed', { detail: updatedStore }));
  }

  return updatedStore;
}
