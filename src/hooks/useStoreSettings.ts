import { useState, useEffect } from 'react';
import { doc, onSnapshot, collection, query, where, getDocs, limit } from 'firebase/firestore';
import { db } from '../firebase';
import { StoreSettings, Store } from '../types';
import { 
  getStoreFromOfflineCache, 
  getLocalUserStores, 
  getAllStoresFromOfflineCache,
  isStoreDeleted
} from '../utils/offlineCache';
import { normalizeOfficialDemoStore } from '../data/trialStoreData';

export function useStoreSettings(storeId?: string) {
  const findLocally = (id?: string): Store | null => {
    if (!id || isStoreDeleted(id)) return null;
    const all = getAllStoresFromOfflineCache();
    const match = all.find(s => (s.id === id || s.slug === id) && !isStoreDeleted(s));
    if (match) return normalizeOfficialDemoStore(match);
    const userLocals = getLocalUserStores();
    const userMatch = userLocals.find(s => (s.id === id || s.slug === id) && !isStoreDeleted(s));
    if (userMatch) return normalizeOfficialDemoStore(userMatch);
    const cachedDirect = getStoreFromOfflineCache(id);
    return cachedDirect && !isStoreDeleted(cachedDirect) ? normalizeOfficialDemoStore(cachedDirect) : null;
  };

  const [store, setStore] = useState<Store | null>(() => findLocally(storeId));
  const [settings, setSettings] = useState<StoreSettings | null>(() => findLocally(storeId)?.settings || null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(storeId) && !findLocally(storeId));

  useEffect(() => {
    if (!storeId) {
      setStore(null);
      setSettings(null);
      setLoading(false);
      return;
    }

    let isActive = true;

    // STALE: check local cache first (0ms synchronous)
    const syncFromLocal = () => {
      if (!isActive) return;
      const localMatch = findLocally(storeId);
      if (localMatch) {
        setStore(localMatch);
        setSettings(localMatch.settings);
        setLoading(false);
      }
    };

    const match = findLocally(storeId);
    if (match) {
      setStore(match);
      setSettings(match.settings);
      setLoading(false);
    } else {
      setLoading(true);
    }

    window.addEventListener('pati_stores_changed', syncFromLocal);

    const unsubscribe = onSnapshot(doc(db, 'stores', storeId), async (snapshot) => {
      if (!isActive) return;
      if (snapshot.exists()) {
        const storeData = normalizeOfficialDemoStore({ ...(snapshot.data() as Store), id: snapshot.id });
        setStore(storeData);
        setSettings(storeData.settings);
        setLoading(false);
        return;
      }

      // Fallback: storeId passed to Cart/Checkout might be a store slug
      try {
        const slugQuery = query(collection(db, 'stores'), where('slug', '==', storeId), limit(1));
        const slugSnap = await getDocs(slugQuery);
        if (!isActive) return;
        if (!slugSnap.empty) {
          const docSnap = slugSnap.docs[0];
          const storeData = normalizeOfficialDemoStore({ ...(docSnap.data() as Store), id: docSnap.id });
          setStore(storeData);
          setSettings(storeData.settings);
          setLoading(false);
          return;
        }
      } catch (_slugErr) {
        // Ignore and fall back to local cache check below
      }

      if (!isActive) return;
      if (!match) {
        setStore(null);
        setSettings(null);
      }
      setLoading(false);
    }, (_error) => {
      if (!isActive) return;
      // Graceful offline fallback
      setLoading(false);
    });

    return () => {
      isActive = false;
      window.removeEventListener('pati_stores_changed', syncFromLocal);
      unsubscribe();
    };
  }, [storeId]);

  return { settings, store, loading };
}

export function useUserStore(userId: string | undefined, selectedStoreId?: string | null) {
  const getInitialStore = () => {
    if (!userId) return null;
    const locals = getLocalUserStores(userId);
    if (locals.length > 0) {
      if (selectedStoreId) {
        return locals.find(s => s.id === selectedStoreId || s.slug === selectedStoreId) || locals[0];
      }
      return locals[0];
    }
    return null;
  };

  const [store, setStore] = useState<Store | null>(getInitialStore);
  const [loading, setLoading] = useState(() => Boolean(userId) && !getInitialStore());

  useEffect(() => {
    if (!userId) {
      setStore(null);
      setLoading(false);
      return;
    }

    const syncLocal = () => {
      const locals = getLocalUserStores(userId);
      if (locals.length > 0) {
        if (selectedStoreId) {
          const match = locals.find(s => s.id === selectedStoreId || s.slug === selectedStoreId);
          setStore(match || locals[0]);
        } else {
          setStore(locals[0]);
        }
      } else {
        setStore(null);
      }
      setLoading(false);
    };

    syncLocal();
    window.addEventListener('pati_stores_changed', syncLocal);

    const q = query(collection(db, 'stores'), where('ownerId', '==', userId));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      if (!snapshot.empty) {
        const firestoreStores = snapshot.docs
          .map(d => normalizeOfficialDemoStore({ id: d.id, ...d.data() } as Store))
          .filter(s => !isStoreDeleted(s));
        const locals = getLocalUserStores(userId).map(normalizeOfficialDemoStore).filter(s => !isStoreDeleted(s));
        
        // Merge without duplicating
        const mergedMap = new Map<string, Store>();
        locals.forEach(s => mergedMap.set(s.id, s));
        firestoreStores.forEach(s => mergedMap.set(s.id, s));
        const allStores = Array.from(mergedMap.values());

        if (allStores.length === 0) {
          setStore(null);
        } else if (selectedStoreId) {
          const match = allStores.find(s => s.id === selectedStoreId || s.slug === selectedStoreId);
          setStore(match || allStores[0]);
        } else {
          setStore(allStores[0]);
        }
      } else {
        syncLocal();
      }
      setLoading(false);
    }, (_error) => {
      // Graceful offline fallback
      syncLocal();
      setLoading(false);
    });

    return () => {
      window.removeEventListener('pati_stores_changed', syncLocal);
      unsubscribe();
    };
  }, [userId, selectedStoreId]);

  return { store, loading };
}

export function useUserStores(userId: string | undefined) {
  const readCombinedLocalUserStores = (uid?: string): Store[] => {
    if (!uid) return [];
    const exactLocals = getLocalUserStores(uid);
    const allLocals = getLocalUserStores();
    const deviceSandboxTrials = allLocals.filter(
      (s) =>
        s &&
        !isStoreDeleted(s) &&
        ((s.ownerId && s.ownerId.startsWith('demo_merchant_')) || (s.id && s.id.startsWith('store_') && s.isTrial))
    );
    const merged = new Map<string, Store>();
    exactLocals.forEach((s) => merged.set(s.id, normalizeOfficialDemoStore(s)));
    deviceSandboxTrials.forEach((s) => {
      if (!merged.has(s.id)) merged.set(s.id, normalizeOfficialDemoStore(s));
    });
    return Array.from(merged.values());
  };

  const [stores, setStores] = useState<Store[]>(() => readCombinedLocalUserStores(userId));
  const [loading, setLoading] = useState(Boolean(userId) && stores.length === 0);

  useEffect(() => {
    if (!userId) {
      setStores([]);
      setLoading(false);
      return;
    }

    const syncLocal = () => {
      const locals = readCombinedLocalUserStores(userId);
      setStores(locals);
      setLoading(false);
    };

    syncLocal();
    window.addEventListener('pati_stores_changed', syncLocal);

    const q = query(collection(db, 'stores'), where('ownerId', '==', userId));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      if (!snapshot.empty) {
        const firestoreStores = snapshot.docs
          .map(d => normalizeOfficialDemoStore({ id: d.id, ...d.data() } as Store))
          .filter(s => !isStoreDeleted(s));
        const locals = readCombinedLocalUserStores(userId).filter(s => !isStoreDeleted(s));
        
        const mergedMap = new Map<string, Store>();
        locals.forEach(s => mergedMap.set(s.id, s));
        firestoreStores.forEach(s => mergedMap.set(s.id, s));
        setStores(Array.from(mergedMap.values()));
      } else {
        syncLocal();
      }
      setLoading(false);
    }, (_error) => {
      syncLocal();
      setLoading(false);
    });

    return () => {
      window.removeEventListener('pati_stores_changed', syncLocal);
      unsubscribe();
    };
  }, [userId]);

  return { stores, loading };
}
