import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { getProxyImageUrl } from '../lib/utils';
import { scoreProductFuzzy } from '../lib/fuzzySearch';
import { sanitizeProductImageUrl } from '../utils/productImageSanitizer';
import { db } from '../firebase';
import { collection, getDocs, query, limit } from 'firebase/firestore';
import { Store, Product, Category } from '../types';
import {
  getAllStoresFromOfflineCache,
  saveAllStoresToOfflineCache,
  getProductsFromOfflineCache,
  saveProductsToOfflineCache,
  getCategoriesFromOfflineCache,
  saveCategoriesToOfflineCache,
  saveMarketProductsToOfflineCache,
  getMarketProductsFromOfflineCache,
  getMarketCatalogMeta,
  precacheCatalogAssets,
  syncPendingOfflineOrders,
  getPendingOfflineOrders,
  isStoreDeleted,
  reconcileDeletedStoresFromServer
} from '../utils/offlineCache';
import { 
  WifiOff, 
  Zap, 
  RefreshCw, 
  CheckCircle2, 
  AlertCircle,
  CloudDownload, 
  Database, 
  SlidersHorizontal, 
  X, 
  Signal, 
  Package, 
  Layers
} from 'lucide-react';
import { toast } from 'sonner';

export interface CachedMarketProduct {
  id: string;
  name: string;
  description?: string;
  price: number;
  cost?: number;
  currency: string;
  category?: string;
  stock: number;
  image?: string;
  storeId: string;
  storeName?: string;
  storeSlug?: string;
  storePhone?: string;
  province?: string;
  municipality?: string;
  stockType?: 'own' | 'consignment';
  packagingOptions?: any[];
  wholesaleTiers?: any[];
  updatedAt?: number;
}

export type ConnectionQuality = 'good' | 'slow' | 'offline';

interface DataSaverContextType {
  // Data saver toggles
  isDataSaverEnabled: boolean;
  toggleDataSaver: () => void;
  setDataSaverEnabled: (enabled: boolean) => void;
  autoDataSaver: boolean;
  setAutoDataSaver: (auto: boolean) => void;
  
  // Network connection status
  isOnline: boolean;
  connectionQuality: ConnectionQuality;
  
  // Image URL optimization
  getOptimizedImageUrl: (url?: string, fallbackSeed?: string) => string;
  
  // Cached catalog data
  cachedMarketProducts: CachedMarketProduct[];
  cachedStores: Store[];
  isSyncing: boolean;
  lastSyncTime: Date | null;
  cacheStats: {
    totalProducts: number;
    totalStores: number;
    lastUpdated: string;
    pendingOrdersCount: number;
    isStale: boolean;
  };

  // Actions
  syncMarketCatalog: (force?: boolean) => Promise<{ success: boolean; count: number; error?: string }>;
  getCachedProductsForStore: (storeId: string) => Product[];
  getCachedCategoriesForStore: (storeId: string) => Category[];
  saveStoreProductsToCache: (storeId: string, products: Product[], categories?: Category[]) => void;
  downloadCatalogForOffline: () => Promise<void>;
  searchCatalogOffline: (
    term: string, 
    filters?: { province?: string; category?: string; onlyInStock?: boolean; maxPrice?: number }
  ) => CachedMarketProduct[];
  
  // UI helpers
  openOfflineModal: () => void;
}

const DataSaverContext = createContext<DataSaverContextType>({
  isDataSaverEnabled: false,
  toggleDataSaver: () => {},
  setDataSaverEnabled: () => {},
  autoDataSaver: true,
  setAutoDataSaver: () => {},
  isOnline: true,
  connectionQuality: 'good',
  getOptimizedImageUrl: (url) => url || '',
  cachedMarketProducts: [],
  cachedStores: [],
  isSyncing: false,
  lastSyncTime: null,
  cacheStats: {
    totalProducts: 0,
    totalStores: 0,
    lastUpdated: 'Nunca',
    pendingOrdersCount: 0,
    isStale: true
  },
  syncMarketCatalog: async () => ({ success: false, count: 0 }),
  getCachedProductsForStore: () => [],
  getCachedCategoriesForStore: () => [],
  saveStoreProductsToCache: () => {},
  downloadCatalogForOffline: async () => {},
  searchCatalogOffline: () => [],
  openOfflineModal: () => {}
});

export const useDataSaver = () => useContext(DataSaverContext);

export const DataSaverProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // 1. Connection State
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  });

  const [connectionQuality, setConnectionQuality] = useState<ConnectionQuality>('good');

  // Detect network speed / data saver preference from browser
  const detectConnectionQuality = useCallback(() => {
    if (typeof navigator === 'undefined') return 'good';
    if (!navigator.onLine) return 'offline';

    const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
    if (conn) {
      if (conn.saveData) return 'slow';
      if (conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g' || conn.effectiveType === '3g') {
        return 'slow';
      }
      if (conn.rtt && conn.rtt > 600) return 'slow';
    }
    return 'good';
  }, []);

  // 2. Data Saver state
  const [isDataSaverEnabled, setIsDataSaverEnabledState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('pati_data_saver_mode');
      return saved ? JSON.parse(saved) === true : false;
    } catch {
      return false;
    }
  });

  const [autoDataSaver, setAutoDataSaverState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('pati_auto_data_saver');
      return saved !== null ? JSON.parse(saved) === true : true;
    } catch {
      return true;
    }
  });

  const setDataSaverEnabled = (enabled: boolean) => {
    setIsDataSaverEnabledState(enabled);
    try {
      localStorage.setItem('pati_data_saver_mode', JSON.stringify(enabled));
    } catch (e) {
      console.error('Error saving data saver preference', e);
    }
  };

  const toggleDataSaver = () => {
    setDataSaverEnabled(!isDataSaverEnabled);
  };

  const setAutoDataSaver = (auto: boolean) => {
    setAutoDataSaverState(auto);
    try {
      localStorage.setItem('pati_auto_data_saver', JSON.stringify(auto));
    } catch (e) {
      console.error('Error saving auto data saver preference', e);
    }
  };

  // 3. Cached Catalog state
  const [cachedMarketProducts, setCachedMarketProducts] = useState<CachedMarketProduct[]>(() => {
    return getMarketProductsFromOfflineCache();
  });

  const [cachedStores, setCachedStores] = useState<Store[]>(() => {
    return getAllStoresFromOfflineCache();
  });

  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(() => {
    const meta = getMarketCatalogMeta();
    return meta ? new Date(meta.lastSync) : null;
  });

  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [isNoticeDismissed, setIsNoticeDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('pati_offline_floating_dismissed') === 'true';
    } catch {
      return false;
    }
  });
  const [pendingOrdersCount, setPendingOrdersCount] = useState<number>(0);
  const lastNetworkToastRef = useRef<{ status: boolean | null; at: number }>({
    status: typeof navigator !== 'undefined' ? navigator.onLine : null,
    at: 0,
  });

  const dismissFloatingNotice = useCallback(() => {
    setIsNoticeDismissed(true);
    try {
      sessionStorage.setItem('pati_offline_floating_dismissed', 'true');
    } catch {
      // ignore
    }
  }, []);

  // Ping activo para validar conectividad real sin falsos positivos
  const checkRealConnectivity = useCallback(() => {
    fetch('/api/ping', { cache: 'no-store' })
      .then((res) => {
        if (res.ok) {
          setIsOnline(true);
        }
      })
      .catch(() => {
        // Fallback silencioso
      });
  }, []);

  useEffect(() => {
    checkRealConnectivity();
    const interval = setInterval(checkRealConnectivity, 25000);
    return () => clearInterval(interval);
  }, [checkRealConnectivity]);

  // Auto-dismiss floating offline notice after 8 seconds so it doesn't block the screen
  useEffect(() => {
    if (!isOnline && !isNoticeDismissed) {
      const timer = setTimeout(() => {
        dismissFloatingNotice();
      }, 8000);
      return () => clearTimeout(timer);
    }
  }, [isOnline, isNoticeDismissed, dismissFloatingNotice]);

  const handleManualRefresh = async () => {
    try {
      const r = await syncMarketCatalog(true);
      if (r.success) {
        toast.success(`Catálogo actualizado (${r.count} productos disponibles)`);
      } else {
        toast.error('No se pudo actualizar el catálogo en este momento.');
      }
    } catch (err: any) {
      toast.error('Error de red al actualizar catálogo');
    }
  };

  // Monitor online/offline events & network status changes
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      const q = detectConnectionQuality();
      setConnectionQuality(q);
      setIsNoticeDismissed(false);

      const now = Date.now();
      if (lastNetworkToastRef.current.status !== true || now - lastNetworkToastRef.current.at > 4000) {
        lastNetworkToastRef.current = { status: true, at: now };
        toast.success('Conexión restablecida. Catálogo en línea.', {
          id: 'network-status',
          duration: 3000,
        });
      }
      // Auto-sync any offline orders
      syncPendingOfflineOrders().then((synced) => {
        if (synced > 0) {
          updatePendingOrdersCount();
        }
      });
      // Background sync market catalog
      syncMarketCatalog(false);
    };

    const handleOffline = () => {
      setIsOnline(false);
      setConnectionQuality('offline');
      setIsNoticeDismissed(false);

      const now = Date.now();
      if (lastNetworkToastRef.current.status !== false || now - lastNetworkToastRef.current.at > 4000) {
        lastNetworkToastRef.current = { status: false, at: now };
        toast.warning('Sin conexión. Navegando con el catálogo guardado.', {
          id: 'network-status',
          duration: 4500,
        });
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Initial check
    const currentQ = detectConnectionQuality();
    setConnectionQuality(currentQ);

    // If autoDataSaver is true and connection is slow/offline, enable data saver
    if (autoDataSaver && (currentQ === 'slow' || currentQ === 'offline')) {
      if (!isDataSaverEnabled) {
        setIsDataSaverEnabledState(true);
      }
    }

    const conn = (navigator as any).connection;
    const handleConnChange = () => {
      const q = detectConnectionQuality();
      setConnectionQuality(q);
      if (autoDataSaver && q === 'slow') {
        setIsDataSaverEnabledState(true);
      }
    };
    if (conn && conn.addEventListener) {
      conn.addEventListener('change', handleConnChange);
    }

    updatePendingOrdersCount();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (conn && conn.removeEventListener) {
        conn.removeEventListener('change', handleConnChange);
      }
    };
  }, [autoDataSaver, detectConnectionQuality]);

  const updatePendingOrdersCount = () => {
    try {
      const orders = getPendingOfflineOrders();
      setPendingOrdersCount(orders.length);
    } catch {
      setPendingOrdersCount(0);
    }
  };

  // 4. Synchronization Strategy
  const syncMarketCatalog = useCallback(async (force: boolean = false): Promise<{ success: boolean; count: number; error?: string }> => {
    if (isSyncing) return { success: false, count: cachedMarketProducts.length };
    
    // If offline and not forced, load from existing offline cache immediately
    if (typeof navigator !== 'undefined' && !navigator.onLine && !force) {
      const offlineProds = getMarketProductsFromOfflineCache();
      const offlineStores = getAllStoresFromOfflineCache();
      setCachedMarketProducts(offlineProds);
      setCachedStores(offlineStores);
      return { success: true, count: offlineProds.length };
    }

    setIsSyncing(true);
    try {
      // 0. Reconcile deletions & authoritative server stores
      let serverStores: Store[] = [];
      try {
        const [delRes, srvRes] = await Promise.all([
          fetch('/api/stores/deleted-ids', { cache: 'no-store' }).catch(() => null),
          fetch('/api/stores', { cache: 'no-store' }).catch(() => null),
        ]);
        if (srvRes && srvRes.ok) {
          const json = await srvRes.json();
          if (Array.isArray(json)) serverStores = json;
        }
        if (delRes && delRes.ok) {
          const delJson = await delRes.json();
          reconcileDeletedStoresFromServer(
            delJson?.deletedStoreIds || [],
            delJson?.cleanupEpoch,
            serverStores
          );
        }
      } catch {}

      const storeMap = new Map<string, Store>();

      // 1. Collect non-deleted stores from offline cache and server first
      const existingOfflineStores = getAllStoresFromOfflineCache();
      existingOfflineStores.forEach((st) => {
        if (st && st.id && !isStoreDeleted(st)) storeMap.set(st.id, st);
      });
      serverStores.forEach((st) => {
        if (st && st.id && !isStoreDeleted(st)) storeMap.set(st.id, st);
      });

      // 2. Fetch stores from Firestore if online
      if (navigator.onLine) {
        try {
          const storeSnap = await getDocs(query(collection(db, 'stores'), limit(100)));
          storeSnap.forEach((docSnap) => {
            const st = docSnap.data() as any;
            if (isStoreDeleted({ id: docSnap.id, slug: st.slug } as Store)) return;
            storeMap.set(docSnap.id, {
              id: docSnap.id,
              ...st,
              name: st.name || 'Tienda',
              slug: st.slug || docSnap.id
            });
          });
        } catch (storeErr) {
          console.warn('Lectura de tiendas online limitada; utilizando almacenamiento local:', storeErr);
        }
      }

      const allStoresList = Array.from(storeMap.values()).filter(
        (s) => !isStoreDeleted(s) && s.active !== false && s.status !== 'suspended' && s.status !== 'disabled'
      );
      saveAllStoresToOfflineCache(allStoresList);
      setCachedStores(allStoresList);

      // 3. Products aggregation
      const productsMap = new Map<string, CachedMarketProduct>();

      // Load products from offline cache of all known stores first
      allStoresList.forEach((st) => {
        if (st.id) {
          const localProds = getProductsFromOfflineCache(st.id);
          localProds.forEach((p: any) => {
            productsMap.set(p.id, {
              id: p.id,
              name: p.name || 'Producto',
              description: p.description || '',
              price: Number(p.price) || 0,
              cost: Number(p.cost) || 0,
              currency: p.currency || (st.settings?.mainCurrency as any) || 'CUP',
              category: p.category || 'General',
              stock: Number(p.stock) || 0,
              image: p.image || p.imageUrl || '',
              storeId: st.id,
              storeName: st.name,
              storeSlug: st.slug || st.id,
              storePhone: (st as any).contactPhone || (st as any).phone || '',
              province: st.location?.province || 'La Habana',
              municipality: st.location?.municipality || '',
              stockType: p.stockType || 'own',
              packagingOptions: p.packagingOptions || [],
              wholesaleTiers: p.wholesaleTiers || [],
              updatedAt: p.updatedAt || p.createdAt || Date.now()
            });
          });
        }
      });

      // Load from global Firestore products if online (only for active non-deleted stores)
      if (navigator.onLine) {
        try {
          const prodSnap = await getDocs(query(collection(db, 'products'), limit(300)));
          prodSnap.forEach((docSnap) => {
            const p = docSnap.data() as any;
            if (!p.storeId || isStoreDeleted(p.storeId)) return;
            const st = storeMap.get(p.storeId);
            if (!st || st.active === false || st.status === 'suspended' || st.status === 'disabled') {
              return;
            }

            productsMap.set(docSnap.id, {
              id: docSnap.id,
              name: p.name || 'Producto',
              description: p.description || '',
              price: Number(p.price) || 0,
              cost: Number(p.cost) || 0,
              currency: p.currency || (st?.settings?.mainCurrency as any) || 'CUP',
              category: p.category || 'General',
              stock: Number(p.stock) || 0,
              image: p.image || p.imageUrl || '',
              storeId: p.storeId || '',
              storeName: st.name || 'Tienda',
              storeSlug: st.slug || p.storeId,
              storePhone: st.settings?.whatsappNumber || st.settings?.phone || st.ownerPhone || '',
              province: st.location?.province || 'La Habana',
              municipality: st.location?.municipality || '',
              stockType: p.stockType || 'own',
              packagingOptions: p.packagingOptions || [],
              wholesaleTiers: p.wholesaleTiers || [],
              updatedAt: p.updatedAt || p.createdAt || Date.now()
            });
          });
        } catch (prodErr) {
          console.warn('Lectura de productos online limitada; utilizando almacenamiento local:', prodErr);
        }
      }

      // If map is completely empty, fallback to previously saved marketplace cache
      if (productsMap.size === 0) {
        const fallback = getMarketProductsFromOfflineCache();
        fallback.forEach((p) => productsMap.set(p.id, p));
      }

      const finalProductList = Array.from(productsMap.values());
      saveMarketProductsToOfflineCache(finalProductList);
      setCachedMarketProducts(finalProductList);
      
      const now = new Date();
      setLastSyncTime(now);
      
      return { success: true, count: finalProductList.length };
    } catch (e: any) {
      console.error('Error sincronizando catálogo para uso offline:', e);
      // Fallback to offline
      const local = getMarketProductsFromOfflineCache();
      setCachedMarketProducts(local);
      return { success: false, count: local.length, error: e?.message };
    } finally {
      setIsSyncing(false);
    }
  }, [isSyncing, cachedMarketProducts.length]);

  // Initial load once on mount
  useEffect(() => {
    const existing = getMarketProductsFromOfflineCache();
    if (existing.length === 0) {
      syncMarketCatalog(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Download entire catalog for offline usage (including images)
  const downloadCatalogForOffline = async () => {
    try {
      setIsSyncing(true);
      
      const res = await syncMarketCatalog(true);
      
      // Cache assets for all cached products
      const stores = getAllStoresFromOfflineCache();
      for (const st of stores) {
        const prods = getProductsFromOfflineCache(st.id);
        if (prods.length > 0) {
          await precacheCatalogAssets(
            prods,
            (st.logo || st.settings?.logo) || undefined,
            (st.storeImage || st.settings?.storeImage) || undefined,
            st.slug
          );
        }
      }
      
      toast.success(`¡Catálogo guardado! ${res.count} productos y ${stores.length} tiendas listos para navegar sin conexión.`);
    } catch (err: any) {
      toast.error('No se pudo descargar el catálogo completo para offline.');
    } finally {
      setIsSyncing(false);
    }
  };

  // Helper getters for store-specific products and categories
  const getCachedProductsForStore = useCallback((storeId: string): Product[] => {
    return getProductsFromOfflineCache(storeId);
  }, []);

  const getCachedCategoriesForStore = useCallback((storeId: string): Category[] => {
    return getCategoriesFromOfflineCache(storeId);
  }, []);

  const saveStoreProductsToCache = useCallback((storeId: string, products: Product[], categories?: Category[]) => {
    saveProductsToOfflineCache(storeId, products);
    if (categories) {
      saveCategoriesToOfflineCache(storeId, categories);
    }
  }, []);

  // Offline search engine with Fuzzy Matching
  const searchCatalogOffline = useCallback((
    term: string,
    filters?: { province?: string; category?: string; onlyInStock?: boolean; maxPrice?: number }
  ): CachedMarketProduct[] => {
    let list = cachedMarketProducts;
    if (!list || list.length === 0) {
      list = getMarketProductsFromOfflineCache();
    }

    if (term && term.trim()) {
      const q = term.trim();
      const scored: { item: CachedMarketProduct; score: number }[] = [];

      for (const p of list) {
        const fuzzyRes = scoreProductFuzzy({
          id: p.id,
          name: p.name,
          category: p.category,
          description: p.description,
          packagingOptions: p.packagingOptions,
          stock: p.stock,
          storeName: p.storeName
        }, q);

        if (fuzzyRes) {
          scored.push({ item: p, score: fuzzyRes.score });
        } else {
          // Chequeo de ubicación
          const locMatch = 
            (p.province && p.province.toLowerCase().includes(q.toLowerCase())) ||
            (p.municipality && p.municipality.toLowerCase().includes(q.toLowerCase()));
          if (locMatch) {
            scored.push({ item: p, score: 50 });
          }
        }
      }

      scored.sort((a, b) => b.score - a.score);
      list = scored.map(s => s.item);
    }

    if (filters?.province && filters.province !== 'Todas') {
      list = list.filter((p) => p.province === filters.province);
    }

    if (filters?.category && filters.category !== 'Todas') {
      list = list.filter((p) => p.category?.toLowerCase() === filters.category?.toLowerCase());
    }

    if (filters?.onlyInStock) {
      list = list.filter((p) => p.stock > 0);
    }

    if (filters?.maxPrice && filters.maxPrice > 0) {
      list = list.filter((p) => p.price <= filters.maxPrice!);
    }

    return list;
  }, [cachedMarketProducts]);

  // Optimized image URL generator
  const getOptimizedImageUrl = useCallback((url?: string, _fallbackSeed?: string): string => {
    const cleanInput = sanitizeProductImageUrl(url);
    const rawUrl = getProxyImageUrl(cleanInput);
    if (!rawUrl) {
      return '';
    }

    // In offline mode, if not in cache, fallback
    if (!isOnline) {
      // Use cached image or lightweight proxy if possible
      if (rawUrl.includes('unsplash.com')) {
        return `${rawUrl.split('?')[0]}?w=160&q=40`;
      }
      return rawUrl;
    }

    if (!isDataSaverEnabled) {
      return rawUrl;
    }

    if (rawUrl.includes('googleusercontent.com')) {
      const baseUrl = rawUrl.split('=')[0];
      return `${baseUrl}=w180-h180-c`;
    }
    if (rawUrl.includes('picsum.photos')) {
      return rawUrl.replace(/\/\d+\/\d+/, '/140/140');
    }
    if (rawUrl.includes('unsplash.com')) {
      const base = rawUrl.split('?')[0];
      return `${base}?w=180&q=45&auto=format`;
    }
    return rawUrl;
  }, [isOnline, isDataSaverEnabled]);

  // Statistics
  const cacheStats = useMemo(() => {
    const meta = getMarketCatalogMeta();
    const isStale = meta ? Date.now() - meta.lastSync > 1000 * 60 * 60 * 24 : true; // > 24 hours
    const lastUpdated = lastSyncTime 
      ? `${lastSyncTime.toLocaleDateString()} ${lastSyncTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      : 'Nunca';

    return {
      totalProducts: cachedMarketProducts.length,
      totalStores: cachedStores.length,
      lastUpdated,
      pendingOrdersCount,
      isStale
    };
  }, [cachedMarketProducts.length, cachedStores.length, lastSyncTime, pendingOrdersCount]);

  const openOfflineModal = () => setIsModalOpen(true);

  return (
    <DataSaverContext.Provider
      value={{
        isDataSaverEnabled,
        toggleDataSaver,
        setDataSaverEnabled,
        autoDataSaver,
        setAutoDataSaver,
        isOnline,
        connectionQuality,
        getOptimizedImageUrl,
        cachedMarketProducts,
        cachedStores,
        isSyncing,
        lastSyncTime,
        cacheStats,
        syncMarketCatalog,
        getCachedProductsForStore,
        getCachedCategoriesForStore,
        saveStoreProductsToCache,
        downloadCatalogForOffline,
        searchCatalogOffline,
        openOfflineModal
      }}
    >
      {children}

      {/* Floating Offline Notification Banner (Solo cuando está verdaderamente sin conexión) */}
      {!isOnline && !isNoticeDismissed && (
        <div 
          id="offline-connectivity-banner"
          className="fixed bottom-3 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-md z-40 bg-card/95 backdrop-blur-md border border-amber-500/30 dark:border-amber-500/40 rounded-2xl p-3 shadow-xl text-xs text-foreground flex items-center justify-between gap-3 animate-in slide-in-from-bottom-3 duration-200"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0 text-amber-600 dark:text-amber-400">
              <WifiOff className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-foreground text-xs flex items-center gap-1.5 truncate">
                <span>Navegación Sin Conexión</span>
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              </div>
              <p className="text-[11px] text-muted-foreground truncate">
                Catálogo guardado localmente: {cachedMarketProducts.length} productos disponibles
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={openOfflineModal}
              className="px-2.5 py-1 text-[11px] font-bold bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 rounded-lg transition-colors border border-amber-500/20"
            >
              Gestionar
            </button>
            <button
              type="button"
              onClick={dismissFloatingNotice}
              className="p-1 text-muted-foreground hover:text-foreground rounded-lg transition-colors"
              title="Ocultar aviso"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Offline & DataSaver Management Dialog / Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-card border border-border rounded-3xl w-full max-w-md max-h-[90dvh] overflow-y-auto overflow-x-hidden p-4 sm:p-6 shadow-2xl space-y-5 animate-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-foreground">
                    Caché y Navegación Offline
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Estrategia de resiliencia ante cortes o datos móviles lentos en Cuba
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Connection Status Box */}
            <div className="p-3.5 rounded-2xl bg-muted/40 border border-border/80 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground font-medium">Estado de Conexión:</span>
                <span className="font-bold flex items-center gap-1.5 text-foreground">
                  <span className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-rose-500 animate-ping'}`} />
                  {isOnline ? 'Conectado a Internet' : 'Desconectado (Modo Offline)'}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground font-medium">Calidad de Red:</span>
                <span className="font-bold text-foreground uppercase text-[11px]">
                  {connectionQuality === 'good' ? 'Buena (4G / WiFi)' : connectionQuality === 'slow' ? 'Lenta (2G / 3G)' : 'Sin Red'}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground font-medium">Productos en Caché Local:</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  {cachedMarketProducts.length} productos ({cachedStores.length} tiendas)
                </span>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground font-medium">Última Sincronización:</span>
                <span className="font-bold text-muted-foreground text-[11px]">
                  {cacheStats.lastUpdated}
                </span>
              </div>

              {pendingOrdersCount > 0 && (
                <div className="mt-2 pt-2 border-t border-border flex items-center justify-between text-xs text-amber-600 dark:text-amber-400 font-bold">
                  <span>Pedidos pendientes por sincronizar:</span>
                  <span className="px-2 py-0.5 bg-amber-500/20 rounded-full">{pendingOrdersCount}</span>
                </div>
              )}
            </div>

            {/* Toggles */}
            <div className="space-y-3">
              <label className="flex items-center justify-between p-3 rounded-2xl bg-card border border-border/70 hover:border-border cursor-pointer transition-colors">
                <div className="space-y-0.5 pr-3">
                  <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-amber-500" />
                    Modo Ahorro de Datos Extremo
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Carga imágenes ultra-comprimidas para consumir hasta un 70% menos megas en redes móviles.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={isDataSaverEnabled}
                  onChange={(e) => setDataSaverEnabled(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-border"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-2xl bg-card border border-border/70 hover:border-border cursor-pointer transition-colors">
                <div className="space-y-0.5 pr-3">
                  <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-blue-500" />
                    Ahorro Automático Inteligente
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Activar automáticamente cuando el navegador detecte red móvil lenta (2G/3G) o ahorro de datos del sistema.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={autoDataSaver}
                  onChange={(e) => setAutoDataSaver(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-border"
                />
              </label>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2 pt-2">
              <button
                type="button"
                onClick={() => downloadCatalogForOffline()}
                disabled={isSyncing}
                className="w-full h-11 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-50"
              >
                {isSyncing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Sincronizando catálogo en memoria local...</span>
                  </>
                ) : (
                  <>
                    <CloudDownload className="w-4 h-4" />
                    <span>Descargar Todo el Catálogo para Uso Offline</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleManualRefresh}
                  disabled={isSyncing}
                  className="flex-1 h-10 rounded-xl border-2 border-primary/40 bg-primary/10 hover:bg-primary/20 text-xs font-black text-primary flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Refrescando...' : 'Refrescar'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 h-10 rounded-xl bg-muted hover:bg-muted/80 text-xs font-bold text-foreground flex items-center justify-center transition-colors border border-border"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </DataSaverContext.Provider>
  );
};
