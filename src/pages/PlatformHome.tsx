import { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { db, loginWithGoogle, loginAsDemoMerchant, switchGoogleAccount, logout } from '../firebase';
import { collection, onSnapshot, query, where, doc } from 'firebase/firestore';
import { Store, Product } from '../types';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Search, MapPin, ArrowRight, ChevronRight, LayoutGrid, LayoutList, LayoutDashboard, Sparkles as SparklesIcon, LogIn, LogOut, ArrowLeftRight, Map as MapIcon, Compass, Scale, WifiOff, Zap, Navigation, Globe, X, ShoppingBag, Package, PackageSearch, SlidersHorizontal, ArrowUpDown, CheckCircle2, Store as StoreIcon, Layers, Tag, Star, Users, Info, Loader2, Menu, Lock, Rocket, Eye, FlaskConical } from 'lucide-react';
import { calculateStoreRating, getLocalStoreReviews, fetchAllStoresReviewsSummary } from '../services/storeReviewsService';
const InteractiveStoreMap = lazy(() => import('../components/InteractiveStoreMap'));
const LocalPriceComparison = lazy(() => import('../components/LocalPriceComparison'));
import VpnStatusButton from '../components/VpnStatusButton';
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { motion, AnimatePresence } from 'motion/react';
import { ThemeToggle } from '../components/ThemeToggle';
import UserProfileDialog from '../components/UserProfileDialog';
import { getProxyImageUrl, formatLocation, cn, matchesSearchTokens, normalizeSearchText } from '../lib/utils';
import { useAuth } from '../context/AuthContext';
import { toast } from 'sonner';
import SEO from '../components/SEO';
import OptimizedImage from '../components/OptimizedImage';
import { 
  saveAllStoresToOfflineCache, 
  getAllStoresFromOfflineCache, 
  getLocalUserStores, 
  saveProductsToOfflineCache,
  getProductsFromOfflineCache,
  isStoreDeleted,
  reconcileDeletedStoresFromServer,
  deleteLocalStore
} from '../utils/offlineCache';
import { SEEDED_TRIAL_PRODUCTS, TRIAL_STORE_ID, TRIAL_STORE_SLUG, SEEDED_TRIAL_STORE, isOfficialDemoStoreIdOrSlug, normalizeOfficialDemoStore, normalizeOfficialDemoCatalogProducts } from '../data/trialStoreData';
import { deduplicateProducts, deduplicateStores, getCanonicalStoreKey } from '../utils/productDeduplication';
import { sanitizeDemoProductData } from '../utils/productImageSanitizer';
import PWAInstallButton from '../components/PWAInstallButton';
import PlazaWalkthrough from '../components/PlazaWalkthrough';
import PlatformLogo, { PaTiEmblem, PaTiPlusCoin, PaTiCartMedallion, PATI_OFFICIAL_LOGO_URL } from '../components/PlatformLogo';
import { useCart } from '../context/CartContext';
import RegionalLocationSelector, { GeographicZone } from '../components/RegionalLocationSelector';
import {
  matchesStoreGeoFilter,
  getStoreDistanceKm,
  getMunicipalitiesForProvince,
  findProvinceForMunicipality,
  getNearbyFallbackStores
} from '../utils/geoSearch';
import CatalogHeaderSearch, { SearchableProduct } from '../components/CatalogHeaderSearch';
import { scoreProductFuzzy } from '../lib/fuzzySearch';
import ShepherdTourButton from '../components/ShepherdTourButton';
import { useShepherdTour } from '../hooks/useShepherdTour';
import { PATI_CONTINUE_ORDER_TOUR_KEY } from '../utils/shepherdTour';
import { registerPlazaWebMcpTools } from '../utils/webMcpCatalogTools';
import { updateStoreMarketVisibility } from '../utils/storeLaunch';

export default function PlatformHome() {
  const { user, loading: authLoading, isPlatformOwner } = useAuth();
  const { setActiveStoreId } = useCart();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isSwitchingAccount, setIsSwitchingAccount] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);

  useEffect(() => {
    setActiveStoreId(null);
  }, [setActiveStoreId]);

  const provinceParam = searchParams.get('province');
  const municipalityParam = searchParams.get('municipality');
  const qParam = searchParams.get('q') || searchParams.get('search') || '';
  const targetParam = searchParams.get('target');
  const highlightStoreParam = searchParams.get('highlightStore');
  const viewParam = searchParams.get('view');
  const showMapParam = searchParams.get('showMap');

  const [stores, setStores] = useState<Store[]>(() => getAllStoresFromOfflineCache());
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [hasSettledStores, setHasSettledStores] = useState(false);
  const [hasSettledProducts, setHasSettledProducts] = useState(false);
  const [hasSyncTimedOut, setHasSyncTimedOut] = useState(false);
  const hasSettledMarketSync = (hasSettledStores && hasSettledProducts) || hasSyncTimedOut;
  const [searchTerm, setSearchTerm] = useState(qParam);
  const [searchTarget, setSearchTarget] = useState<'all' | 'stores' | 'products'>(
    targetParam === 'stores' || targetParam === 'products' ? targetParam : 'all'
  );
  const [selectedProductCategory, setSelectedProductCategory] = useState<string>('all');
  const [productSortBy, setProductSortBy] = useState<'relevance' | 'price-asc' | 'price-desc' | 'stock' | 'distance'>('relevance');
  const [selectedProvince, setSelectedProvince] = useState<string>(provinceParam || 'Todas');
  const [selectedMunicipality, setSelectedMunicipality] = useState<string>(municipalityParam || 'Todos');
  const [viewType, setViewType] = useState<'grid' | 'list' | 'map' | 'compare'>(
    (viewParam === 'map' || showMapParam === 'true') ? 'map' : 'grid'
  );
  const [userGpsCoords, setUserGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [selectedZone, setSelectedZone] = useState<GeographicZone>('all');
  const [isNearMeActive, setIsNearMeActive] = useState<boolean>(false);
  const [platformSettings, setPlatformSettings] = useState<any>(null);
  const [headerLogoFailed, setHeaderLogoFailed] = useState(false);
  useEffect(() => {
    setHeaderLogoFailed(false);
  }, [platformSettings?.logo]);
  const [isTutorialOpen, setIsTutorialOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false);
  const [reviewsSummaryMap, setReviewsSummaryMap] = useState<Record<string, { average: number; count: number }>>({});
  const [isOfflineBannerDismissed, setIsOfflineBannerDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('pati_offline_banner_dismissed') === 'true';
    } catch {
      return false;
    }
  });

  const handleGetStoreClick = async () => {
    if (user) {
      navigate('/Dashboard?createStore=true');
      return;
    }
    try {
      const res = await loginWithGoogle();
      if (res?.user) {
        toast.success('¡Sesión iniciada, asere! Vamos a gestionar tu negocio.');
        navigate('/Dashboard?createStore=true');
        return;
      }
    } catch {
      // Fallback a modo prueba sin Google (útil desde redes restringidas)
    }
    const demoRes = loginAsDemoMerchant('Emprendedor Prueba 14D');
    if (demoRes?.user) {
      toast.info('Acceso directo activado: ya puedes crear tu Tienda de Prueba (14 días) sin iniciar sesión con Google.');
      navigate('/Dashboard?createStore=true');
    } else {
      navigate('/Dashboard?createStore=true');
    }
  };

  const handleHeaderSwitchAccount = async () => {
    try {
      setIsSwitchingAccount(true);
      const res = await switchGoogleAccount();
      if (res?.user) {
        toast.success(`Sesión cambiada a ${res.user.displayName || res.user.email}`);
      }
    } catch {
      toast.error('No se pudo cambiar de cuenta en este dispositivo');
    } finally {
      setIsSwitchingAccount(false);
    }
  };

  const handleHeaderLogout = async () => {
    try {
      await logout();
      toast.success('Sesión cerrada correctamente en este dispositivo');
    } catch {
      toast.error('No se pudo cerrar la sesión');
    }
  };

  const checkActualConnectivity = () => {
    fetch('/api/ping')
      .then(res => {
        if (res.ok) {
          setIsOffline(false);
          setIsOfflineBannerDismissed(true);
        }
      })
      .catch(() => {
        // network really is down
      });
  };

  useEffect(() => {
    let isMounted = true;
    const loadSummary = () => {
      fetchAllStoresReviewsSummary()
        .then((map) => {
          if (isMounted && map && typeof map === 'object') {
            setReviewsSummaryMap((prev) => ({ ...prev, ...map }));
          }
        })
        .catch(() => {});
    };

    loadSummary();
    window.addEventListener('pati_store_reviews_updated', loadSummary);

    const unsubRevs = onSnapshot(
      collection(db, 'store_reviews'),
      (snap) => {
        if (!isMounted) return;
        const grouped: Record<string, number[]> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as any;
          const stId = String(data?.storeId || '').trim();
          if (!stId) return;
          if (!grouped[stId]) grouped[stId] = [];
          grouped[stId].push(Math.max(1, Math.min(5, Number(data?.rating) || 5)));
        });
        setReviewsSummaryMap((prev) => {
          const next = { ...prev };
          Object.entries(grouped).forEach(([stId, ratings]) => {
            if (ratings.length > 0) {
              const avg = Number((ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1));
              next[stId] = { average: avg, count: ratings.length };
            }
          });
          return next;
        });
      },
      () => {}
    );

    return () => {
      isMounted = false;
      window.removeEventListener('pati_store_reviews_updated', loadSummary);
      unsubRevs();
    };
  }, []);

  const getStoreRatingSummary = (st: Store) => {
    const unified = reviewsSummaryMap[st.id] || (st.slug ? reviewsSummaryMap[st.slug] : undefined);
    if (unified && unified.count > 0) {
      return unified;
    }
    const revs = getLocalStoreReviews(st.id, st.slug);
    const calc = calculateStoreRating(revs);
    if (calc.count > 0) {
      return { average: calc.average, count: calc.count };
    }
    if (!st.isTrial && !isOfficialDemoStoreIdOrSlug(st.id) && st.id !== 'tienda-demo-pati' && st.rating && st.reviewCount) {
      return { average: st.rating, count: st.reviewCount };
    }
    return { average: 0, count: 0 };
  };

  // Sync with URL query parameters when returning from store or direct link
  useEffect(() => {
    if (provinceParam && provinceParam !== selectedProvince) {
      setSelectedProvince(provinceParam);
    }
    if (municipalityParam && municipalityParam !== selectedMunicipality) {
      setSelectedMunicipality(municipalityParam);
    }
    if (qParam && qParam !== searchTerm) {
      setSearchTerm(qParam);
    }
    if (targetParam === 'stores' || targetParam === 'products' || targetParam === 'all') {
      setSearchTarget(targetParam);
    }
    if (viewParam === 'map' || showMapParam === 'true') {
      setViewType('map');
    }
  }, [provinceParam, municipalityParam, qParam, targetParam, viewParam, showMapParam]);

  const handleSelectProvince = (prov: string) => {
    setSelectedProvince(prov);
    setSelectedMunicipality('Todos');
  };

  const handleClearGeoFilters = () => {
    setSelectedProvince('Todas');
    setSelectedMunicipality('Todos');
    setSelectedZone('all');
    setIsNearMeActive(false);
    if (provinceParam || municipalityParam) {
      setSearchParams({});
    }
  };

  const handleClearAllFilters = () => {
    setSearchTerm('');
    setSelectedProductCategory('all');
    handleClearGeoFilters();
  };

  // Automatic GPS Geolocation on Mobile load
  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.geolocation && !userGpsCoords) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const coords = {
            lat: position.coords.latitude,
            lng: position.coords.longitude
          };
          setUserGpsCoords(coords);
        },
        (_err) => {
          // Silent fallback
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    }
  }, []);

  useEffect(() => {
    checkActualConnectivity();
    const handleOnline = () => {
      setIsOffline(false);
      setIsOfflineBannerDismissed(true);
    };
    const handleOffline = () => {
      setIsOffline(true);
      setIsOfflineBannerDismissed(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => setHasSyncTimedOut(true), 1200);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    const unsubPlat = onSnapshot(
      doc(db, 'platform_settings', 'global'),
      (snap) => {
        if (snap.exists()) {
          setPlatformSettings(snap.data());
        }
      },
      (_err) => {
        // Gracefully keep cached or default platform settings when offline
      }
    );
    return unsubPlat;
  }, []);

  useEffect(() => {
    let isMounted = true;

    const refreshStoresFromLocal = () => {
      if (!isMounted) return;
      const cached = deduplicateStores(getAllStoresFromOfflineCache().filter((s) => !isStoreDeleted(s)));
      setStores(cached);
    };

    refreshStoresFromLocal();
    window.addEventListener('pati_stores_changed', refreshStoresFromLocal);

    // Sync deletions and authoritative server stores across browsers
    Promise.all([
      fetch('/api/stores/deleted-ids', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null),
      fetch('/api/stores', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null),
    ]).then(([delJson, srvStores]) => {
      if (!isMounted) return;
      const validSrvStores: Store[] = Array.isArray(srvStores) ? srvStores : [];
      if (delJson) {
        reconcileDeletedStoresFromServer(
          delJson.deletedStoreIds || [],
          delJson.cleanupEpoch,
          validSrvStores
        );
      }
      if (validSrvStores.length > 0) {
        const mergedMap = new Map<string, Store>();
        getAllStoresFromOfflineCache().forEach((s: Store) => {
          if (s?.id && !isStoreDeleted(s)) mergedMap.set(s.id, normalizeOfficialDemoStore(s));
        });
        validSrvStores.forEach((s: Store) => {
          if (s?.id && !isStoreDeleted(s)) mergedMap.set(s.id, normalizeOfficialDemoStore(s));
        });
        const merged = deduplicateStores(Array.from(mergedMap.values()));
        setStores(merged);
        saveAllStoresToOfflineCache(merged);
      } else {
        refreshStoresFromLocal();
      }
    }).catch(() => {}).finally(() => {
      if (isMounted) setHasSettledStores(true);
    });

    // REVALIDATE: Listen to live stores in Firestore (including status changes & deletions)
    const q = query(collection(db, 'stores'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      if (!isMounted) return;
      snapshot.docChanges().forEach((change) => {
        if (change.type === 'removed') {
          const removedData = change.doc.data() as any;
          deleteLocalStore(change.doc.id, removedData?.slug);
        }
      });

      const storesData = snapshot.docs
        .map(d => normalizeOfficialDemoStore({ id: d.id, ...d.data() } as Store))
        .filter(s => !isStoreDeleted(s));

      // Merge with non-deleted local stores to guarantee newly created stores stay visible offline
      const currentLocals = getAllStoresFromOfflineCache().filter(s => !isStoreDeleted(s));
      const userLocals = getLocalUserStores().filter(s => !isStoreDeleted(s));
      const mergedMap = new Map<string, Store>();

      currentLocals.forEach((s: Store) => { if (s?.id) mergedMap.set(s.id, normalizeOfficialDemoStore(s)); });
      userLocals.forEach((s: Store) => { if (s?.id) mergedMap.set(s.id, normalizeOfficialDemoStore(s)); });
      storesData.forEach((s: Store) => { if (s?.id) mergedMap.set(s.id, normalizeOfficialDemoStore(s)); });

      const finalStores = deduplicateStores(Array.from(mergedMap.values()).map(normalizeOfficialDemoStore));
      setStores(finalStores);
      saveAllStoresToOfflineCache(finalStores);
      setHasSettledStores(true);
    }, (_err) => {
      const cachedStores = deduplicateStores(getAllStoresFromOfflineCache().filter(s => !isStoreDeleted(s)));
      setStores(cachedStores);
      setHasSettledStores(true);
    });

    return () => {
      isMounted = false;
      window.removeEventListener('pati_stores_changed', refreshStoresFromLocal);
      unsubscribe();
    };
  }, []);

  // Synchronize all products across stores (offline cache, server catalog, trial products, and Firestore)
  useEffect(() => {
    let isMounted = true;

    const refreshProductsFromLocal = () => {
      if (!isMounted) return;
      const offlineStores = getAllStoresFromOfflineCache().filter(s => !isStoreDeleted(s));
      const localMap = new Map<string, Product>();

      // Load products for all known active stores in local cache
      offlineStores.forEach(st => {
        if (st?.id) {
          const prods = getProductsFromOfflineCache(st.id);
          prods.forEach(p => {
            if (p?.id) {
              const canonicalStore = getCanonicalStoreKey(p.storeId || st.id, offlineStores);
              localMap.set(p.id, { ...p, storeId: canonicalStore });
            }
          });
        }
      });

      // Ensure official demo store products are included only if the demo store is active/not deleted
      if (!isStoreDeleted(TRIAL_STORE_ID) && !isStoreDeleted(TRIAL_STORE_SLUG)) {
        SEEDED_TRIAL_PRODUCTS.forEach(p => {
          if (p?.id && !localMap.has(p.id)) {
            localMap.set(p.id, { ...p, storeId: TRIAL_STORE_ID });
          }
        });
      }

      const cleanList = deduplicateProducts(
        normalizeOfficialDemoCatalogProducts(Array.from(localMap.values())).map(sanitizeDemoProductData),
        offlineStores
      );
      setAllProducts(cleanList);
    };

    refreshProductsFromLocal();
    window.addEventListener('pati_products_changed', refreshProductsFromLocal);
    window.addEventListener('pati_stores_changed', refreshProductsFromLocal);
    window.addEventListener('pati_market_cache_updated', refreshProductsFromLocal);

    // Authoritative server hydration across all active stores in Cuba/fresh sessions
    fetch('/api/market-products', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then((srvProducts) => {
        if (!isMounted || !Array.isArray(srvProducts)) return;
        const offlineStores = getAllStoresFromOfflineCache().filter(s => !isStoreDeleted(s));
        const activeSrvProducts = normalizeOfficialDemoCatalogProducts(
          srvProducts.filter((p: Product) => p?.id && !isStoreDeleted(p.storeId))
        ).map((p: Product) => sanitizeDemoProductData(p));

        // Synchronize authoritative server products into per-store offline product caches (updating stock & photos cleanly)
        const byStore = new Map<string, Product[]>();
        activeSrvProducts.forEach((p: Product) => {
          const key = getCanonicalStoreKey(p.storeId, offlineStores) || p.storeId;
          if (!key) return;
          if (!byStore.has(key)) byStore.set(key, []);
          byStore.get(key)!.push({ ...p, storeId: key });
        });
        byStore.forEach((prods, stId) => {
          const existing = getProductsFromOfflineCache(stId) || [];
          const matchedStore = offlineStores.find(s => s.id === stId || s.slug === stId);
          if (existing.length === 0) {
            saveProductsToOfflineCache(stId, prods, matchedStore?.slug);
          } else {
            const mergedMap = new Map<string, Product>();
            existing.forEach((ep) => {
              if (ep?.id) mergedMap.set(ep.id, sanitizeDemoProductData(ep));
            });
            prods.forEach((sp) => {
              if (sp?.id) mergedMap.set(sp.id, sp);
            });
            saveProductsToOfflineCache(stId, Array.from(mergedMap.values()), matchedStore?.slug);
          }
        });

        setAllProducts(prev => {
          const legacyFallbackIds = new Set([
            'prod-aceite-girasol-1l',
            'prod-arroz-criollo-libra',
            'prod-detergente-multiuso',
            'prod-frijol-negro-libra'
          ]);
          const srvStoreIds = new Set(
            activeSrvProducts.map((p: Product) => getCanonicalStoreKey(p.storeId, offlineStores) || p.storeId)
          );
          const merged = new Map<string, Product>();
          prev.forEach(p => {
            if (legacyFallbackIds.has(p.id)) return;
            const pStore = getCanonicalStoreKey(p.storeId, offlineStores) || p.storeId;
            if (activeSrvProducts.length > 0 && srvStoreIds.has(pStore)) return;
            merged.set(p.id, sanitizeDemoProductData(p));
          });
          activeSrvProducts.forEach((p: Product) => {
            const canonicalStore = getCanonicalStoreKey(p.storeId, offlineStores) || p.storeId;
            merged.set(p.id, sanitizeDemoProductData({ ...p, storeId: canonicalStore }));
          });
          return deduplicateProducts(
            normalizeOfficialDemoCatalogProducts(Array.from(merged.values())),
            offlineStores
          );
        });
      })
      .catch(() => {})
      .finally(() => {
        if (isMounted) setHasSettledProducts(true);
      });

    // Live subscription to active Firestore products
    const qProds = query(collection(db, 'products'), where('active', '==', true));
    const unsubProds = onSnapshot(qProds, (snapshot) => {
      if (!isMounted) return;
      const offlineStores = getAllStoresFromOfflineCache().filter(s => !isStoreDeleted(s));
      const liveProds = normalizeOfficialDemoCatalogProducts(
        snapshot.docs.map(d => sanitizeDemoProductData({ id: d.id, ...d.data() } as Product))
      );
      setAllProducts(prev => {
        const legacyFallbackIds = new Set([
          'prod-aceite-girasol-1l',
          'prod-arroz-criollo-libra',
          'prod-detergente-multiuso',
          'prod-frijol-negro-libra'
        ]);
        const merged = new Map<string, Product>();
        prev.forEach(p => {
          if (legacyFallbackIds.has(p.id)) return;
          merged.set(p.id, sanitizeDemoProductData(p));
        });
        liveProds.forEach(p => merged.set(p.id, p));
        return deduplicateProducts(
          normalizeOfficialDemoCatalogProducts(Array.from(merged.values())),
          offlineStores
        );
      });
      setHasSettledProducts(true);
    }, (err) => {
      console.warn('Could not listen to live products in PlatformHome:', err);
      setHasSettledProducts(true);
    });

    return () => {
      isMounted = false;
      window.removeEventListener('pati_products_changed', refreshProductsFromLocal);
      window.removeEventListener('pati_stores_changed', refreshProductsFromLocal);
      window.removeEventListener('pati_market_cache_updated', refreshProductsFromLocal);
      unsubProds();
    };
  }, []);

  const storesById = useMemo(() => {
    const map = new Map<string, Store>();
    stores.forEach(s => {
      if (s.id) map.set(s.id, s);
      if (s.slug) map.set(s.slug, s);
    });
    return map;
  }, [stores]);

  const allPublicStores = useMemo(() => {
    return deduplicateStores(
      stores.filter(store => {
        if (!store || isStoreDeleted(store)) {
          return false;
        }
        // Hide suspended, disabled or deactivated stores from the public marketplace
        if (store.status === 'suspended' || store.status === 'disabled' || store.active === false) {
          return false;
        }
        return true;
      })
    );
  }, [stores]);

  const myPrivateOrTrialStores = useMemo(() => {
    const localIds = new Set(
      getLocalUserStores()
        .filter((s) => s && !isStoreDeleted(s) && s.id !== TRIAL_STORE_ID)
        .map((s) => s.id)
    );
    return deduplicateStores(
      stores.filter((store) => {
        if (!store || isStoreDeleted(store) || store.id === TRIAL_STORE_ID) return false;
        const isMine = (user?.uid && store.ownerId === user.uid) || localIds.has(store.id);
        return isMine && (store.active === false || store.isTrial);
      })
    );
  }, [stores, user?.uid]);

  const publicStoresById = useMemo(() => {
    const map = new Map<string, Store>();
    allPublicStores.forEach(s => {
      if (s.id) map.set(s.id, s);
      if (s.slug) map.set(s.slug, s);
    });
    return map;
  }, [allPublicStores]);

  // Only expose products belonging to active, non-deleted public stores, enriched with geo info
  const publicProducts = useMemo<SearchableProduct[]>(() => {
    const deduped = deduplicateProducts(allProducts, allPublicStores);
    return deduped
      .filter((p) => {
        if (!p.storeId || isStoreDeleted(p.storeId)) return false;
        const canonicalKey = getCanonicalStoreKey(p.storeId, allPublicStores);
        return Boolean(publicStoresById.get(p.storeId) || publicStoresById.get(canonicalKey));
      })
      .map((p) => {
        const canonicalKey = getCanonicalStoreKey(p.storeId, allPublicStores);
        const st = publicStoresById.get(p.storeId) || publicStoresById.get(canonicalKey);
        const distanceKm = getStoreDistanceKm(st, userGpsCoords);
        return {
          ...p,
          storeName: st?.name,
          province: st?.location?.province,
          municipality: st?.location?.municipality,
          locality: st?.location?.locality,
          distanceKm
        };
      });
  }, [allProducts, allPublicStores, publicStoresById, userGpsCoords]);

  const geoFilteredPublicProducts = useMemo<SearchableProduct[]>(() => {
    const filtered = publicProducts.filter((p) => {
      const canonicalKey = getCanonicalStoreKey(p.storeId, allPublicStores);
      const store = publicStoresById.get(p.storeId) || publicStoresById.get(canonicalKey);
      return matchesStoreGeoFilter(store, {
        province: selectedProvince,
        municipality: selectedMunicipality,
        zone: selectedZone
      });
    });
    if ((isNearMeActive || selectedZone === 'nearby') && userGpsCoords) {
      return [...filtered].sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
    }
    return filtered;
  }, [
    publicProducts,
    allPublicStores,
    publicStoresById,
    selectedProvince,
    selectedMunicipality,
    selectedZone,
    isNearMeActive,
    userGpsCoords
  ]);

  const activeGeoLabel = useMemo(() => {
    const parts: string[] = [];
    if (selectedMunicipality && selectedMunicipality !== 'Todos') parts.push(selectedMunicipality);
    if (selectedProvince && selectedProvince !== 'Todas') parts.push(selectedProvince);
    if (parts.length === 0 && isNearMeActive) return 'Cerca de mí';
    if (parts.length === 0 && selectedZone !== 'all' && selectedZone !== 'nearby') {
      return selectedZone === 'occidente'
        ? 'Zona Occidental'
        : selectedZone === 'centro'
        ? 'Zona Central'
        : 'Zona Oriental';
    }
    return parts.length > 0 ? parts.join(', ') : undefined;
  }, [selectedProvince, selectedMunicipality, selectedZone, isNearMeActive]);

  // Find products matching the search query across all active public stores using Fuzzy Search
  const matchingProducts = useMemo<SearchableProduct[]>(() => {
    const queryStr = searchTerm.trim();
    if (!queryStr) return publicProducts;

    const results: { product: SearchableProduct; score: number; isPrimary: boolean; isDescriptionOnly: boolean }[] = [];
    publicProducts.forEach((p) => {
      const canonicalKey = getCanonicalStoreKey(p.storeId, allPublicStores);
      const store = publicStoresById.get(p.storeId) || publicStoresById.get(canonicalKey);
      const fuzzyRes = scoreProductFuzzy(p, queryStr);

      if (fuzzyRes) {
        const isPrimary =
          fuzzyRes.matchedField === 'name' ||
          fuzzyRes.matchedField === 'category' ||
          fuzzyRes.matchedField === 'packaging';
        results.push({
          product: p,
          score: fuzzyRes.score,
          isPrimary,
          isDescriptionOnly: fuzzyRes.matchedField === 'description'
        });
      } else {
        const locMatches = matchesSearchTokens(
          [
            store?.name,
            store?.description,
            store?.location?.municipality,
            store?.location?.province,
            store?.location?.locality,
            store?.location?.address,
            store?.settings?.homeDeliveryPlaces
          ],
          queryStr
        );
        if (locMatches) {
          results.push({ product: p, score: 50, isPrimary: false, isDescriptionOnly: false });
        }
      }
    });

    const hasPrimaryMatch = results.some((r) => r.isPrimary);
    const filteredResults = hasPrimaryMatch
      ? results.filter((r) => !r.isDescriptionOnly)
      : results;

    filteredResults.sort((a, b) => b.score - a.score);
    return deduplicateProducts(filteredResults.map((r) => r.product), allPublicStores) as SearchableProduct[];
  }, [publicProducts, searchTerm, publicStoresById, allPublicStores]);

  // Apply geographic filters (zone, province, municipality & GPS proximity) to matching products
  const geoFilteredMatchingProducts = useMemo<SearchableProduct[]>(() => {
    const list = matchingProducts.filter((p) => {
      const canonical = getCanonicalStoreKey(p.storeId, allPublicStores);
      const st = publicStoresById.get(p.storeId) || publicStoresById.get(canonical);
      return matchesStoreGeoFilter(st, {
        province: selectedProvince,
        municipality: selectedMunicipality,
        zone: selectedZone
      });
    });

    if ((isNearMeActive || selectedZone === 'nearby') && userGpsCoords && !searchTerm.trim()) {
      return [...list].sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
    }
    return list;
  }, [
    matchingProducts,
    allPublicStores,
    publicStoresById,
    selectedProvince,
    selectedMunicipality,
    selectedZone,
    isNearMeActive,
    userGpsCoords,
    searchTerm
  ]);

  // Map stores to their matching products (respecting geographic filters)
  const storeMatchingProductsMap = useMemo(() => {
    const map = new Map<string, Product[]>();
    const queryStr = searchTerm.trim();
    if (!queryStr) return map;

    geoFilteredMatchingProducts.forEach((p) => {
      if (!p.storeId) return;
      const canonical = getCanonicalStoreKey(p.storeId, allPublicStores);
      const existing = map.get(canonical) || [];
      existing.push(p);
      map.set(canonical, existing);

      const st = publicStoresById.get(p.storeId) || publicStoresById.get(canonical);
      if (st) {
        if (st.id && st.id !== canonical) {
          const lId = map.get(st.id) || [];
          lId.push(p);
          map.set(st.id, lId);
        }
        if (st.slug) {
          const lSlug = map.get(st.slug) || [];
          lSlug.push(p);
          map.set(st.slug, lSlug);
        }
      }
    });

    map.forEach((prods, key) => {
      map.set(key, deduplicateProducts(prods, allPublicStores));
    });

    return map;
  }, [geoFilteredMatchingProducts, publicStoresById, allPublicStores, searchTerm]);

  // Product categories extracted from deduplicated active catalog
  const productCategories = useMemo(() => {
    const set = new Set<string>();
    geoFilteredPublicProducts.forEach((p) => {
      if (p.category) set.add(p.category.trim());
    });
    return ['all', ...Array.from(set).sort()];
  }, [geoFilteredPublicProducts]);

  // Filtered and sorted products list for Dedicated Products View
  const filteredProductsList = useMemo<SearchableProduct[]>(() => {
    let list = geoFilteredMatchingProducts;
    if (selectedProductCategory !== 'all') {
      list = list.filter((p) => p.category && p.category.toLowerCase() === selectedProductCategory.toLowerCase());
    }

    const sorted = [...list];
    if (productSortBy === 'price-asc') {
      sorted.sort((a, b) => (a.price || 0) - (b.price || 0));
    } else if (productSortBy === 'price-desc') {
      sorted.sort((a, b) => (b.price || 0) - (a.price || 0));
    } else if (productSortBy === 'stock') {
      sorted.sort((a, b) => (b.stock || 0) - (a.stock || 0));
    } else if (productSortBy === 'distance' || ((isNearMeActive || selectedZone === 'nearby') && userGpsCoords)) {
      sorted.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
    }

    return deduplicateProducts(sorted, allPublicStores) as SearchableProduct[];
  }, [
    geoFilteredMatchingProducts,
    selectedProductCategory,
    productSortBy,
    allPublicStores,
    isNearMeActive,
    selectedZone,
    userGpsCoords
  ]);

  const provinces = ['Todas', ...Array.from(new Set(allPublicStores.map((s) => s.location?.province).filter(Boolean) as string[]))];

  const municipalitiesForSelectedProvince = useMemo(() => {
    return getMunicipalitiesForProvince(selectedProvince, allPublicStores);
  }, [selectedProvince, allPublicStores]);

  const filteredStores = useMemo(() => {
    return allPublicStores
      .filter((store) => {
        const hasSearch = Boolean(searchTerm.trim());
        const storeHasProducts =
          storeMatchingProductsMap.has(store.id) || (store.slug && storeMatchingProductsMap.has(store.slug));
        const storeMatchesDirectly = matchesSearchTokens(
          [
            store.name,
            store.description,
            store.location?.municipality,
            store.location?.province,
            store.location?.locality,
            store.location?.address,
            store.settings?.homeDeliveryPlaces
          ],
          searchTerm
        );

        const matchesSearch = !hasSearch || storeMatchesDirectly || storeHasProducts;
        const matchesGeo = matchesStoreGeoFilter(store, {
          province: selectedProvince,
          municipality: selectedMunicipality,
          zone: selectedZone
        });

        return matchesSearch && matchesGeo;
      })
      .sort((a, b) => {
        if ((isNearMeActive || selectedZone === 'nearby') && userGpsCoords) {
          const distA = getStoreDistanceKm(a, userGpsCoords) ?? 9999;
          const distB = getStoreDistanceKm(b, userGpsCoords) ?? 9999;
          return distA - distB;
        }
        return 0;
      });
  }, [
    allPublicStores,
    searchTerm,
    storeMatchingProductsMap,
    selectedProvince,
    selectedMunicipality,
    selectedZone,
    isNearMeActive,
    userGpsCoords
  ]);

  const nearbyFallbackStores = useMemo(() => {
    if (filteredStores.length > 0 && filteredProductsList.length > 0) return [];
    return getNearbyFallbackStores(allPublicStores, {
      province: selectedProvince,
      municipality: selectedMunicipality,
      userCoords: userGpsCoords,
      excludeStoreIds: new Set(filteredStores.map((s) => s.id)),
      limit: 4
    });
  }, [allPublicStores, filteredStores, filteredProductsList.length, selectedProvince, selectedMunicipality, userGpsCoords]);

  // Group stores by province
  const groupedStores = useMemo(() => {
    return selectedProvince === 'Todas'
      ? filteredStores.reduce((acc, store) => {
          const prov = store.location?.province || 'Otras Provincias';
          if (!acc[prov]) acc[prov] = [];
          acc[prov].push(store);
          return acc;
        }, {} as Record<string, Store[]>)
      : { [selectedProvince]: filteredStores };
  }, [selectedProvince, filteredStores]);

  // Shepherd.js Interactive Onboarding Tour (auto-starts once for new users)
  useShepherdTour('marketplace', true, {
    isReady: true,
    onAction: (actionKey) => {
      if (actionKey === 'continue_to_store') {
        try {
          sessionStorage.setItem(PATI_CONTINUE_ORDER_TOUR_KEY, 'catalog');
        } catch {}
        const targetSlug = filteredStores[0]?.slug || allPublicStores[0]?.slug || TRIAL_STORE_SLUG;
        navigate(`/store/${targetSlug}`);
      }
    }
  });

  // WebMCP en Plaza Central (para navegadores con asistentes IA)
  useEffect(() => {
    if (allPublicStores.length === 0) return;
    return registerPlazaWebMcpTools({
      stores: allPublicStores,
      products: allProducts,
      onNavigateToStore: (slugOrId) => navigate(`/pati/${slugOrId}`)
    });
  }, [allPublicStores, allProducts, navigate]);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-background text-foreground font-sans transition-colors duration-500">
      <SEO
        title={`${platformSettings?.name || 'PaTí'} - Directorio de Tiendas y Comercios Locales en Cuba`}
        description="Plataforma multi-tienda para el comercio cubano, con gestión de comisiones, precios por empaque y compras seguras."
        image={
          platformSettings?.logo &&
          !['/pati_cart_logo.png', '/pati_store_cart.jpg', '/pati_cart_badge.jpg', '/pati-logo.png', '/logo.svg'].includes(platformSettings.logo)
            ? getProxyImageUrl(platformSettings.logo)
            : '/assets/aistudio/logo_PaTi_7fc268d3.png'
        }
        type="website"
        keywords={["tiendas Cuba", "comercios locales", "directorio negocios", "catálogo digital", "PaTí Plaza Digital"]}
        alternateLinks={typeof window !== 'undefined' ? [
          { type: 'text/plain', href: `${window.location.origin}/llms.txt`, title: 'PaTí Plaza Digital — llms.txt' },
          { type: 'text/markdown', href: `${window.location.origin}/api/ai/catalog?format=markdown`, title: 'PaTí Plaza — Catálogo Markdown IA' },
          { type: 'application/json', href: `${window.location.origin}/.well-known/ucp`, title: 'PaTí Plaza — UCP Manifest' }
        ] : undefined}
        schemaData={typeof window !== 'undefined' ? {
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'WebSite',
              name: platformSettings?.name || 'PaTí Plaza Digital',
              url: window.location.origin,
              potentialAction: {
                '@type': 'SearchAction',
                target: `${window.location.origin}/api/ai/catalog?q={search_term_string}`,
                'query-input': 'required name=search_term_string'
              }
            },
            {
              '@type': 'ItemList',
              name: 'Tiendas Activas en PaTí Plaza Digital',
              numberOfItems: filteredStores.length,
              itemListElement: filteredStores.slice(0, 20).map((st, idx) => ({
                '@type': 'ListItem',
                position: idx + 1,
                name: st.name,
                url: `${window.location.origin}/store/${st.slug || st.id}`
              }))
            }
          ]
        } : undefined}
      />
      {/* Header Premium (Limpio y sin compresión de buscador) */}
      <header id="app-sticky-header" className="sticky top-0 z-50 bg-card/85 backdrop-blur-xl border-b border-border shadow-sm w-full max-w-full">
        <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 h-16 sm:h-20 flex items-center justify-between gap-2 sm:gap-3">
          {!headerLogoFailed &&
          platformSettings?.logo &&
          !['/pati_cart_logo.png', '/pati_store_cart.jpg', '/pati_cart_badge.jpg', '/pati-logo.png', '/logo.svg', '/assets/aistudio/logo_PaTi_7fc268d3.png'].includes(platformSettings.logo) ? (
            <Link to="/plaza" className="flex items-center gap-2 sm:gap-3 group min-w-0">
              <div className="h-10 w-10 sm:h-12 sm:w-12 aspect-square bg-white rounded-xl sm:rounded-2xl flex items-center justify-center shadow-md border border-amber-500/40 group-hover:scale-105 transition-transform overflow-hidden p-0.5 shrink-0">
                <img
                  src={getProxyImageUrl(platformSettings.logo)}
                  alt="Logo Plaza Digital"
                  className="h-full w-full object-contain rounded-lg"
                  referrerPolicy="no-referrer"
                  onError={() => setHeaderLogoFailed(true)}
                />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-base sm:text-xl font-black tracking-tight text-foreground leading-none truncate">Plaza Digital</span>
                <span className="hidden sm:block text-[10px] font-extrabold text-amber-600 dark:text-amber-300 tracking-wider uppercase truncate mt-0.5">Comercio Local • Cuba</span>
              </div>
            </Link>
          ) : (
            <div className="min-w-0 shrink-0">
              <PlatformLogo variant="default" size="md" to="/plaza" />
            </div>
          )}

          {/* Desktop Navigation Actions (xl+) */}
          <div className="hidden xl:flex items-center gap-1.5 shrink-0">
             <VpnStatusButton variant="header" userGpsCoords={userGpsCoords} />
             <PWAInstallButton variant="header" />
             <ThemeToggle />
             <Link to="/store/bodega-criolla-vedado-prueba">
               <Button 
                 variant="outline"
                 className="rounded-2xl font-black text-[10px] uppercase tracking-wider h-11 px-3.5 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20 shadow-xs transition-all active:scale-95 flex items-center gap-1.5 whitespace-nowrap"
                 title="Ver vista previa del catálogo de la tienda"
               >
                 <StoreIcon className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                 <span>Vista Previa Tienda</span>
               </Button>
             </Link>
             <PlazaWalkthrough launcherVariant="header" />
             <div id="tour-user-profile-btn">
               <UserProfileDialog />
             </div>
             <Link to="/nosotros">
               <Button 
                 variant="outline"
                 className="rounded-2xl font-black text-[10px] uppercase tracking-wider h-11 px-3.5 bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/20 shadow-xs transition-all active:scale-95 flex items-center gap-1.5 whitespace-nowrap"
                 title="Conoce nuestra historia, misión, soberanía comercial y contactos oficiales"
               >
                 <Users className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                 <span>Nosotros</span>
               </Button>
             </Link>
             {user ? (
               <Link to="/Dashboard">
                 <Button 
                   className={cn(
                     "rounded-2xl font-black text-[10px] uppercase tracking-wider h-11 px-4 shadow-sm transition-all active:scale-95 whitespace-nowrap",
                     isPlatformOwner 
                       ? "bg-amber-500 hover:bg-amber-600 text-white shadow-amber-500/20" 
                       : "bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-slate-900/20"
                   )}
                 >
                   <LayoutDashboard className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                   <span>{isPlatformOwner ? 'Administrar Plaza' : 'Administrar Tienda'}</span>
                 </Button>
               </Link>
             ) : (
               <Button 
                 type="button"
                 disabled={isSigningIn}
                 onClick={async () => {
                   try {
                     setIsSigningIn(true);
                     const res = await loginWithGoogle();
                     const signedEmail = (res?.user?.email || '').toLowerCase().trim();
                     if (signedEmail === 'jopocmg9399@gmail.com') {
                       toast.success('Sesión de Administrador de Plaza iniciada. Pulsa "Administrar Plaza".');
                     } else if (res?.user) {
                       toast.success('Sesión iniciada');
                     }
                   } catch {
                     toast.error('Error al iniciar sesión');
                   } finally {
                     setIsSigningIn(false);
                   }
                 }}
                 className="rounded-2xl font-black text-[10px] bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 uppercase tracking-wider h-11 px-4 shadow-sm transition-all whitespace-nowrap"
               >
                 <LogIn className="h-3.5 w-3.5 mr-1.5 shrink-0" /> 
                 <span>{isSigningIn ? 'Conectando...' : 'Entrar'}</span>
               </Button>
             )}
          </div>

          {/* Mobile & Tablet Compact Header Actions (< xl) */}
          <div className="flex xl:hidden items-center gap-1.5 shrink-0">
            <ThemeToggle />
            <div id="tour-user-profile-btn-mobile">
              <UserProfileDialog />
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menú de navegación"
              className="h-10 w-10 rounded-xl border-border bg-muted/60 hover:bg-muted shrink-0"
            >
              <Menu className="h-5 w-5" />
            </Button>
          </div>
        </div>

        {/* Barra de verificación de sesión en el encabezado para dispositivos compartidos */}
        {!authLoading && user && (
          <div className="border-t border-border/70 bg-amber-500/10 overflow-x-clip">
            <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 text-xs">
                <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
                <span className="text-muted-foreground font-semibold shrink-0 hidden sm:inline">
                  Sesión iniciada:
                </span>
                <span className="font-bold text-foreground truncate max-w-full sm:max-w-[240px]">
                  {isPlatformOwner ? 'Administrador de Plaza' : (user.displayName || user.email || 'Cuenta activa')}
                </span>
                {!isPlatformOwner && user.email && user.displayName && (
                  <span className="text-muted-foreground truncate max-w-[190px] md:max-w-[240px] hidden sm:inline">
                    ({user.email})
                  </span>
                )}
                <span className="text-[11px] text-amber-700 dark:text-amber-300 font-medium hidden lg:inline">
                  · ¿Usas un dispositivo compartido?
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto sm:ml-auto">
                <Link to="/Dashboard" className="shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    className={cn(
                      "h-8 px-2.5 sm:px-3 rounded-xl text-[10px] sm:text-[11px] font-black uppercase tracking-wider gap-1.5 shadow-xs whitespace-nowrap",
                      isPlatformOwner
                        ? "bg-amber-500 hover:bg-amber-600 text-white"
                        : "bg-primary hover:bg-primary/90 text-primary-foreground"
                    )}
                  >
                    <LayoutDashboard className="h-3.5 w-3.5 shrink-0" />
                    <span>{isPlatformOwner ? 'Administrar Plaza' : 'Administrar Tienda'}</span>
                  </Button>
                </Link>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSwitchingAccount}
                  onClick={handleHeaderSwitchAccount}
                  className="h-8 px-2.5 sm:px-3 rounded-xl text-[10px] sm:text-[11px] font-bold bg-card hover:bg-secondary border-border gap-1.5 whitespace-nowrap shrink-0"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5 text-primary shrink-0" />
                  <span>{isSwitchingAccount ? 'Cambiando...' : 'Cambiar cuenta'}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleHeaderLogout}
                  className="h-8 px-2.5 sm:px-3 rounded-xl text-[10px] sm:text-[11px] font-bold bg-card hover:bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30 gap-1.5 whitespace-nowrap shrink-0"
                >
                  <LogOut className="h-3.5 w-3.5 shrink-0" />
                  <span>Cerrar sesión</span>
                </Button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Mobile Navigation Drawer (< xl) */}
      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent side="right" className="w-[88vw] max-w-sm p-0 flex flex-col bg-card">
          <SheetHeader className="p-5 border-b border-border text-left">
            <SheetTitle className="text-lg font-black uppercase tracking-tight flex items-center gap-2">
              <PaTiEmblem size={28} />
              <span>Menú de Plaza Digital</span>
            </SheetTitle>
            <SheetDescription className="text-xs">
              Accede a todas las opciones de la plataforma y herramientas locales.
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto p-4 space-y-2">
            <Link
              to="/store/bodega-criolla-vedado-prueba"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-3 p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-bold text-sm hover:bg-emerald-500/20 transition-colors min-h-[48px]"
            >
              <StoreIcon className="h-5 w-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="font-black uppercase text-xs tracking-wider">Vista Previa Tienda Oficial</div>
                <div className="text-[11px] opacity-80 truncate">Explorar catálogo demo PaTí</div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0" />
            </Link>

            <button
              type="button"
              onClick={() => {
                if (!user) loginAsDemoMerchant('Emprendedor Demo');
                setMobileMenuOpen(false);
                navigate(`/Dashboard?manageStoreId=${encodeURIComponent(TRIAL_STORE_ID)}&selectedStoreId=${encodeURIComponent(TRIAL_STORE_ID)}&storeId=active`);
              }}
              className="w-full text-left flex items-center gap-3 p-3 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 text-indigo-700 dark:text-indigo-300 font-bold text-sm hover:bg-indigo-500/20 transition-colors min-h-[48px]"
            >
              <LayoutDashboard className="h-5 w-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="font-black uppercase text-xs tracking-wider">Panel Demo Administrativo</div>
                <div className="text-[11px] opacity-80 truncate">Probar panel sin cuenta Google</div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0" />
            </button>

            <Link
              to="/seguir-pedido"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-3 p-3 rounded-2xl bg-secondary/60 border border-border text-foreground font-bold text-sm hover:bg-secondary transition-colors min-h-[48px]"
            >
              <PackageSearch className="h-5 w-5 text-teal-500 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="font-black text-xs uppercase tracking-wider">Seguir mi Pedido</div>
                <div className="text-[11px] text-muted-foreground truncate">Consulta el estado con tu código</div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </Link>

            <Link
              to="/patiplus"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-3 p-3 rounded-2xl bg-gradient-to-r from-amber-400/20 via-yellow-400/15 to-amber-500/20 border border-amber-400/50 text-foreground font-bold text-sm hover:from-amber-400/30 hover:to-amber-500/30 transition-all min-h-[52px] shadow-sm shadow-amber-500/15 pati-gold-shine"
            >
              <PaTiPlusCoin size={32} className="w-8 h-8 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="font-black text-xs uppercase tracking-wider flex items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-gradient-to-r from-amber-300 to-amber-500 text-slate-950 font-black">PLUS</span>
                  <span>Para Negocios</span>
                </div>
                <div className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold truncate">Crea y escala tu tienda en Cuba</div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-amber-500" />
            </Link>

            <Link
              to="/nosotros"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-3 p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 font-bold text-sm hover:bg-amber-500/20 transition-colors min-h-[48px]"
            >
              <Users className="h-5 w-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="font-black text-xs uppercase tracking-wider">Nosotros</div>
                <div className="text-[11px] opacity-80 truncate">Misión, historia y soporte oficial</div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0" />
            </Link>

            <div className="pt-2 border-t border-border/70 space-y-2">
              <div className="px-1 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                Utilidades y Conexión
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <PlazaWalkthrough launcherVariant="header" />
                <VpnStatusButton variant="header" userGpsCoords={userGpsCoords} />
                <PWAInstallButton variant="header" />
              </div>
            </div>

            <div className="pt-3 border-t border-border/70 space-y-2">
              {user ? (
                <>
                  <div className="px-3 py-2 rounded-xl bg-secondary/50 border border-border/60">
                    <div className="text-[11px] font-bold text-foreground truncate">
                      {isPlatformOwner ? 'Administrador de Plaza' : (user.displayName || 'Mi Cuenta')}
                    </div>
                    {!isPlatformOwner && user.email && (
                      <div className="text-[10px] text-muted-foreground truncate">{user.email}</div>
                    )}
                  </div>
                  <Link
                    to="/Dashboard"
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      "w-full flex items-center justify-center gap-2 h-12 rounded-2xl font-black text-xs uppercase tracking-wider shadow-sm transition-all",
                      isPlatformOwner
                        ? "bg-amber-500 hover:bg-amber-600 text-white"
                        : "bg-primary hover:bg-primary/90 text-primary-foreground"
                    )}
                  >
                    <LayoutDashboard className="h-4 w-4 shrink-0" />
                    <span>{isPlatformOwner ? 'Administrar Plaza' : 'Administrar Tienda'}</span>
                  </Link>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isSwitchingAccount}
                      onClick={async () => {
                        setMobileMenuOpen(false);
                        await handleHeaderSwitchAccount();
                      }}
                      className="h-10 rounded-xl font-bold text-[11px]"
                    >
                      Cambiar cuenta
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={async () => {
                        setMobileMenuOpen(false);
                        await handleHeaderLogout();
                      }}
                      className="h-10 rounded-xl font-bold text-[11px] text-rose-600 border-rose-500/20 hover:bg-rose-500/10"
                    >
                      <LogOut className="h-3.5 w-3.5 mr-1" />
                      Cerrar sesión
                    </Button>
                  </div>
                </>
              ) : (
                <Button
                  type="button"
                  disabled={isSigningIn}
                  onClick={async () => {
                    try {
                      setIsSigningIn(true);
                      const res = await loginWithGoogle('owner');
                      const signedEmail = (res?.user?.email || '').toLowerCase().trim();
                      if (res?.user) {
                        setMobileMenuOpen(false);
                        if (signedEmail === 'jopocmg9399@gmail.com') {
                          toast.success('Sesión de Administrador de Plaza iniciada. Pulsa "Administrar Plaza".');
                        } else {
                          toast.success('Sesión iniciada');
                        }
                      }
                    } catch {
                      toast.error('Error al iniciar sesión');
                    } finally {
                      setIsSigningIn(false);
                    }
                  }}
                  className="w-full h-12 rounded-2xl font-black text-xs uppercase tracking-wider bg-primary text-primary-foreground"
                >
                  <LogIn className="h-4 w-4 mr-2 shrink-0" />
                  <span>{isSigningIn ? 'Conectando con Google...' : 'Entrar / Administrar'}</span>
                </Button>
              )}
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {isOffline && !isOfflineBannerDismissed && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-3 py-2 text-center flex items-center justify-between text-amber-800 dark:text-amber-300 text-xs font-bold transition-all w-full max-w-7xl mx-auto gap-2">
          <div className="flex items-center gap-2 truncate">
            <WifiOff className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="truncate">Modo sin conexión: Mostrando datos guardados localmente.</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={checkActualConnectivity}
              className="text-[11px] underline hover:text-amber-950 dark:hover:text-white"
            >
              Comprobar conexión
            </button>
            <button
              type="button"
              onClick={() => {
                setIsOfflineBannerDismissed(true);
                try {
                  sessionStorage.setItem('pati_offline_banner_dismissed', 'true');
                } catch {
                  // ignore
                }
              }}
              className="p-1 hover:bg-amber-500/20 rounded-md transition-colors"
              title="Cerrar aviso"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Hero Section */}
      <section className="relative pt-20 pb-10 sm:py-16 px-3 sm:px-6 overflow-x-clip w-full max-w-full">
        <div className="max-w-7xl mx-auto w-full">
          <div className="max-w-3xl w-full">
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="inline-flex items-center gap-1.5 px-3 py-1 bg-primary/10 rounded-full text-primary text-[10px] font-black uppercase tracking-wider mb-4 sm:mb-6"
            >
              <SparklesIcon className="h-3 w-3 shrink-0" />
              Tu mercado local, escalado
            </motion.div>
            <motion.h1 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="text-3xl sm:text-5xl md:text-7xl font-black text-slate-900 dark:text-white leading-[1.08] sm:leading-[0.95] mb-4 sm:mb-6 tracking-tight break-words pr-16 sm:pr-0"
            >
              Toda <span className="text-primary italic">Cuba</span> en un solo <span className="underline decoration-primary/30 underline-offset-4 sm:underline-offset-8">mercado</span>.
            </motion.h1>
            <motion.p 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="text-sm sm:text-lg text-slate-600 dark:text-slate-400 font-medium max-w-xl leading-relaxed mb-6 sm:mb-8 break-words"
            >
              Explora las mejores tiendas locales de tu provincia. Calidad garantizada, precios directos y el sabor de lo nuestro. PaTí, Pa Mí, Pa Todos.
            </motion.p>

            {/* Hero Real-Time Discovery Search + Integrated Filters */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.25 }}
              className="relative z-30 mb-8 w-full max-w-3xl"
            >
              <div className="p-3 sm:p-4 rounded-3xl bg-card/95 backdrop-blur-xl border-2 border-primary/30 shadow-2xl shadow-primary/10 transition-all hover:border-primary/50 space-y-3">
                <div id="tour-search-input" className="relative w-full">
                  <CatalogHeaderSearch
                    products={geoFilteredPublicProducts}
                    stores={allPublicStores.filter((st) =>
                      matchesStoreGeoFilter(st, {
                        province: selectedProvince,
                        municipality: selectedMunicipality,
                        zone: selectedZone
                      })
                    )}
                    searchTarget={searchTarget}
                    searchQuery={searchTerm}
                    onSearchChange={setSearchTerm}
                    geoLabel={activeGeoLabel}
                    onClearGeoFilter={handleClearGeoFilters}
                    placeholder="Busca arroz, aceite, cerveza, tiendas o municipios..."
                    inputClassName="h-11 sm:h-12 bg-background/90 border-border text-xs sm:text-sm font-medium rounded-2xl"
                    onSelectCategory={(cat) => {
                      setSearchTarget('products');
                      setSelectedProductCategory(cat);
                      const el = document.getElementById('main-platform-content');
                      if (el) el.scrollIntoView({ behavior: 'smooth' });
                    }}
                    onSelectStore={(st) => {
                      if (st?.slug || st?.id) {
                        navigate(`/store/${st.slug || st.id}`);
                      }
                    }}
                    onSelectProduct={(p) => {
                      const st = publicStoresById.get(p.storeId) || publicStoresById.get(getCanonicalStoreKey(p.storeId, allPublicStores));
                      if (st && st.slug) {
                        navigate(`/store/${st.slug}`);
                      }
                    }}
                    onSubmitSearch={() => {
                      const el = document.getElementById('main-platform-content');
                      if (el) el.scrollIntoView({ behavior: 'smooth' });
                    }}
                  />
                </div>

                {/* Target Switcher & Inline Location Filters */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px]">
                  <div className="flex items-center gap-1 bg-secondary/80 p-0.5 rounded-xl border border-border/80 overflow-x-auto no-scrollbar max-w-full">
                    <button
                      type="button"
                      onClick={() => setSearchTarget('all')}
                      className={cn(
                        "px-2.5 py-1.5 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all whitespace-nowrap shrink-0 cursor-pointer",
                        searchTarget === 'all'
                          ? "bg-primary text-primary-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      ✨ Todo
                    </button>
                    <button
                      type="button"
                      onClick={() => setSearchTarget('stores')}
                      className={cn(
                        "px-2.5 py-1.5 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all whitespace-nowrap shrink-0 cursor-pointer",
                        searchTarget === 'stores'
                          ? "bg-primary text-primary-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      🏪 Tiendas ({filteredStores.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSearchTarget('products')}
                      className={cn(
                        "px-2.5 py-1.5 rounded-lg font-black text-[10px] uppercase tracking-wider transition-all whitespace-nowrap shrink-0 cursor-pointer",
                        searchTarget === 'products'
                          ? "bg-primary text-primary-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      📦 Productos ({geoFilteredMatchingProducts.length})
                    </button>
                  </div>

                  {/* Quick Province & Municipality filters directly in the search module */}
                  <div className="flex flex-wrap items-center gap-1.5 max-w-full">
                    <div className="flex items-center gap-1 bg-background/80 border border-border rounded-xl px-2.5 h-8">
                      <MapPin className="h-3 w-3 text-primary shrink-0" />
                      <select
                        aria-label="Filtrar por provincia desde el buscador"
                        value={selectedProvince}
                        onChange={(e) => handleSelectProvince(e.target.value)}
                        className="bg-transparent text-[10px] font-bold text-foreground focus:outline-none cursor-pointer max-w-[130px] truncate"
                      >
                        {provinces.map((prov) => (
                          <option key={`hero-prov-${prov}`} value={prov} className="bg-background text-foreground">
                            {prov === 'Todas' ? 'Toda Cuba' : prov}
                          </option>
                        ))}
                      </select>
                    </div>

                    {municipalitiesForSelectedProvince.length > 0 && (
                      <div className="flex items-center gap-1 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-2.5 h-8">
                        <select
                          aria-label="Filtrar por municipio desde el buscador"
                          value={selectedMunicipality}
                          onChange={(e) => {
                            const muniVal = e.target.value;
                            if (muniVal !== 'Todos' && selectedProvince === 'Todas') {
                              const inferredProv = findProvinceForMunicipality(muniVal, allPublicStores);
                              if (inferredProv) setSelectedProvince(inferredProv);
                            }
                            setSelectedMunicipality(muniVal);
                            setIsNearMeActive(false);
                          }}
                          className="bg-transparent text-[10px] font-bold text-emerald-700 dark:text-emerald-300 focus:outline-none cursor-pointer max-w-[140px] truncate"
                        >
                          <option value="Todos" className="bg-background text-foreground">
                            Todos los municipios
                          </option>
                          {municipalitiesForSelectedProvince.map((muni) => (
                            <option key={`hero-muni-${muni}`} value={muni} className="bg-background text-foreground">
                              {muni}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="hidden sm:flex items-center gap-1.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 pl-1 shrink-0">
                      <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                      <span>En directo</span>
                    </div>
                  </div>
                </div>

                {/* Quick Search Chips */}
                <div className="flex items-center gap-1.5 overflow-x-auto pretty-scrollbar-x pt-1 border-t border-border/60">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground shrink-0">Populares:</span>
                  {[
                    { label: 'Arroz', icon: '🌾' },
                    { label: 'Aceite', icon: '🌻' },
                    { label: 'Cerveza', icon: '🍺' },
                    { label: 'Pollo', icon: '🍗' },
                    { label: 'Café', icon: '☕' },
                    { label: 'Aseo', icon: '🧼' },
                    { label: 'Refrescos', icon: '🥤' },
                    { label: 'Frijoles', icon: '🫘' },
                  ].map(tag => (
                    <button
                      key={tag.label}
                      type="button"
                      onClick={() => {
                        setSearchTerm(tag.label);
                        const el = document.getElementById('main-platform-content');
                        if (el) el.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className={cn(
                        "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold transition-all shrink-0 border cursor-pointer",
                        searchTerm.toLowerCase() === tag.label.toLowerCase()
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-secondary/60 hover:bg-secondary text-foreground border-border"
                      )}
                    >
                      <span>{tag.icon}</span>
                      <span>{tag.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="flex flex-wrap items-center gap-2.5 sm:gap-3 mb-8 sm:mb-10 w-full"
            >
              <Button
                onClick={() => {
                  setViewType('compare');
                  const el = document.getElementById('main-platform-content');
                  if (el) el.scrollIntoView({ behavior: 'smooth' });
                }}
                className="w-full sm:w-auto h-11 sm:h-12 px-5 sm:px-6 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-emerald-600/30 gap-2 transition-all hover:scale-105 active:scale-95"
              >
                <Scale className="h-4 w-4 shrink-0" />
                <span>Comparar Precios Locales</span>
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setViewType('grid');
                  const el = document.getElementById('main-platform-content');
                  if (el) el.scrollIntoView({ behavior: 'smooth' });
                }}
                className="w-full sm:w-auto h-11 sm:h-12 px-5 sm:px-6 rounded-2xl font-bold text-xs uppercase tracking-wider border-slate-300 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-900 transition-all"
              >
                <span>Explorar Tiendas ({allPublicStores.length})</span>
              </Button>
              <Link to="/patiplus" className="w-full sm:w-auto">
                <Button 
                  className="w-full h-11 sm:h-12 pl-3 pr-5 sm:pl-3.5 sm:pr-6 rounded-2xl pati-gold-shine bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 hover:from-amber-200 hover:via-yellow-300 hover:to-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider border border-amber-200 shadow-[0_0_24px_rgba(251,191,36,0.45)] hover:shadow-[0_0_34px_rgba(251,191,36,0.75)] gap-2.5 transition-all hover:scale-105 active:scale-95"
                >
                  <PaTiPlusCoin size={28} className="w-7 h-7 shrink-0" />
                  <span>Para Negocios (<span className="font-black">PLUS</span>)</span>
                </Button>
              </Link>
              <PWAInstallButton variant="pill" />
              <ShepherdTourButton
                tourType="marketplace"
                variant="hero"
                label="Guía Interactiva: Explorar y Pedir"
                onAction={(actionKey) => {
                  if (actionKey === 'continue_to_store') {
                    try {
                      sessionStorage.setItem(PATI_CONTINUE_ORDER_TOUR_KEY, 'catalog');
                    } catch {}
                    const targetSlug = filteredStores[0]?.slug || allPublicStores[0]?.slug || TRIAL_STORE_SLUG;
                    navigate(`/store/${targetSlug}`);
                  }
                }}
              />
            </motion.div>

            {/* Cuban Business Value Banner */}
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.35 }}
              className="relative overflow-hidden p-3.5 sm:p-4 rounded-3xl bg-gradient-to-r from-amber-400/20 via-yellow-400/12 to-amber-500/20 border-2 border-amber-400/55 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 shadow-[0_0_28px_rgba(251,191,36,0.2)] w-full"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="relative shrink-0">
                  <div className="absolute -inset-1.5 rounded-full bg-amber-400/35 blur-md pointer-events-none" />
                  <PaTiPlusCoin size={52} className="relative w-12 h-12 sm:w-13 sm:h-13 rounded-full shrink-0" />
                </div>
                <div className="min-w-0">
                  <div className="font-black text-xs uppercase text-foreground flex items-center gap-1.5 flex-wrap">
                    <span className="truncate">"Nosotros ganamos si tú ganas"</span>
                    <Badge className="bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 text-slate-950 font-black text-[9px] px-2 py-0 h-4 shrink-0 border border-amber-200 shadow-sm shadow-amber-500/35">PLUS</Badge>
                  </div>
                  <p className="text-[10px] sm:text-[11px] text-foreground/80 dark:text-amber-100/85 font-semibold line-clamp-2">
                    Escalas mayoristas, pedidos automáticos por WhatsApp y modo ahorro ETECSA.
                  </p>
                </div>
              </div>
              <Link to="/patiplus" className="w-full sm:w-auto shrink-0">
                <Button size="sm" className="w-full sm:w-auto h-9 sm:h-10 pl-2.5 pr-4 rounded-xl pati-gold-shine bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 hover:from-amber-200 hover:via-yellow-300 hover:to-amber-400 text-slate-950 font-black text-[10px] uppercase tracking-wider gap-2 border border-amber-200 shadow-[0_0_18px_rgba(251,191,36,0.45)] hover:shadow-[0_0_26px_rgba(251,191,36,0.7)] transition-all">
                  <PaTiPlusCoin size={24} className="w-6 h-6 shrink-0" />
                  <span>Planes para Negocios</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                </Button>
              </Link>
            </motion.div>

            {/* Tienda Demo Oficial de la Plataforma Banner */}
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
              className="p-3.5 sm:p-4 rounded-3xl bg-gradient-to-r from-emerald-500/15 via-primary/10 to-emerald-500/10 border border-emerald-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 shadow-sm w-full"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/30 shadow-xs">
                  <SparklesIcon className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div className="min-w-0">
                  <div className="font-black text-xs uppercase text-foreground flex items-center gap-1.5 flex-wrap">
                    <span className="truncate">Tienda Demo Oficial de la Plataforma</span>
                    <Badge className="bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-black text-[8px] sm:text-[9px] uppercase px-1.5 py-0 h-4 shrink-0">Demo con IA</Badge>
                  </div>
                  <p className="text-[10px] sm:text-[11px] text-muted-foreground font-medium line-clamp-2">
                    Configuraciones completas de empaques, escalas de mayoreo, programa de afiliados y tutoría del Asistente de IA.
                  </p>
                </div>
              </div>
              <Link to={`/store/${TRIAL_STORE_SLUG}`} className="w-full sm:w-auto shrink-0">
                <Button size="sm" className="w-full sm:w-auto h-8 sm:h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10px] uppercase tracking-wider gap-1.5 shadow-md">
                  <span>Probar Tienda Demo</span>
                  <ArrowRight className="h-3 w-3 shrink-0" />
                </Button>
              </Link>
            </motion.div>
          </div>
        </div>

        {/* Decorative elements */}
        <div className="absolute top-0 right-0 -translate-y-1/2 translate-x-1/4 h-[600px] w-[600px] bg-primary/5 rounded-full blur-[120px] pointer-events-none" />
      </section>

      {/* Global Platforms Stats */}
      <section className="bg-card border-y border-border py-10 sm:py-12 px-3 sm:px-6 w-full max-w-full">
        <div className="w-full max-w-7xl mx-auto">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
            <div className="flex flex-col items-center md:items-start">
               <span className="text-3xl md:text-5xl font-black text-foreground tracking-tighter mb-1 tabular-nums">
                 {hasSettledMarketSync ? allPublicStores.length : '—'}
               </span>
               <span className="text-[10px] font-black text-primary uppercase tracking-widest leading-none">Tiendas Activas</span>
            </div>
            <div className="flex flex-col items-center md:items-start">
               <span className="text-3xl md:text-5xl font-black text-foreground tracking-tighter mb-1 tabular-nums">
                 {hasSettledMarketSync ? Math.max(0, provinces.length - 1) : '—'}
               </span>
               <span className="text-[10px] font-black text-primary uppercase tracking-widest leading-none">Provincias</span>
            </div>
            <div className="flex flex-col items-center md:items-start text-center md:text-left">
               <span className="text-3xl md:text-5xl font-black text-foreground tracking-tighter mb-1 tabular-nums">
                 {hasSettledMarketSync ? publicProducts.length : '—'}
               </span>
               <span className="text-[10px] font-black text-primary uppercase tracking-widest leading-none">Productos Únicos</span>
            </div>
            <div className="flex flex-col items-center md:items-start text-center md:text-left">
               <span className="text-3xl md:text-5xl font-black text-foreground tracking-tighter mb-1">
                 24/7
               </span>
               <span className="text-[10px] font-black text-primary uppercase tracking-widest leading-none">Soporte con Clase</span>
            </div>
          </div>
        </div>
      </section>

      {/* Tiendas Guardadas en Preparación o Prueba (Solo visibles para su creador) */}
      {myPrivateOrTrialStores.length > 0 && (
        <section className="w-full max-w-7xl mx-auto px-3 sm:px-6 pt-6">
          <div className="p-4 rounded-3xl border border-amber-500/30 bg-amber-500/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-2xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <FlaskConical className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-foreground">
                    Tus Tiendas Guardadas ({myPrivateOrTrialStores.length})
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Las tiendas en preparación privada solo las ves tú hasta que decidas lanzarlas al público.
                  </p>
                </div>
              </div>
              <Link to="/Dashboard?createStore=true">
                <Button variant="outline" size="sm" className="h-8 rounded-xl text-[10px] font-black uppercase tracking-wider border-amber-500/30">
                  + Nueva Tienda
                </Button>
              </Link>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {myPrivateOrTrialStores.map((st) => {
                const isDraft = st.active === false;
                return (
                  <div key={st.id} className="p-3 rounded-2xl bg-card border border-border flex flex-col justify-between gap-2.5 shadow-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-black text-sm text-foreground truncate">{st.name}</p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {st.location?.municipality || ''}{st.location?.province ? `, ${st.location.province}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1 shrink-0">
                        {st.isTrial && (
                          <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-none text-[9px] font-black">Prueba</Badge>
                        )}
                        <Badge className={cn(
                          "border-none text-[9px] font-black",
                          isDraft ? "bg-slate-500/15 text-slate-700 dark:text-slate-300" : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        )}>
                          {isDraft ? 'En Preparación' : 'En Vivo'}
                        </Badge>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        onClick={() => navigate(`/Dashboard?manageStoreId=${encodeURIComponent(st.id)}&selectedStoreId=${encodeURIComponent(st.id)}&storeId=active`)}
                        className="h-8 flex-1 rounded-xl text-[10px] font-black uppercase tracking-wider gap-1"
                      >
                        <LayoutDashboard className="h-3 w-3" />
                        <span>Administrar</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => navigate(`/store/${encodeURIComponent(st.slug || st.id)}`)}
                        className="h-8 rounded-xl text-[10px] font-black uppercase tracking-wider gap-1"
                      >
                        {isDraft ? <Eye className="h-3 w-3 text-amber-500" /> : <StoreIcon className="h-3 w-3 text-emerald-500" />}
                        <span>{isDraft ? 'Vista Previa' : 'Ver Tienda'}</span>
                      </Button>
                      {isDraft && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            try {
                              await updateStoreMarketVisibility({ store: st, action: 'launch' });
                              toast.success(`¡"${st.name}" ya salió al mercado en vivo! 🚀`);
                            } catch (err: any) {
                              toast.error(err?.message || 'No se pudo publicar la tienda.');
                            }
                          }}
                          className="h-8 rounded-xl text-[10px] font-black uppercase tracking-wider border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 gap-1"
                        >
                          <Rocket className="h-3 w-3" />
                          <span>Lanzar</span>
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Local Locality / Returned from Store Banner */}
      {(provinceParam || municipalityParam) && (
        <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 mb-6">
          <motion.div 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="p-4 rounded-3xl bg-gradient-to-r from-primary/15 via-background to-primary/10 border-2 border-primary/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm"
          >
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center font-black text-lg shrink-0 shadow-md">
                <MapPin className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="font-black text-xs uppercase text-foreground flex items-center gap-2 flex-wrap">
                  <span>📍 Explorando Comercios en {municipalityParam ? `${municipalityParam}, ` : ''}{provinceParam || selectedProvince}</span>
                  <Badge className="bg-primary text-primary-foreground font-black text-[9px] uppercase px-2 py-0.5">LOCALIDAD ACTUAL</Badge>
                </div>
                <p className="text-[11px] text-muted-foreground font-medium truncate">
                  {filteredStores.length} tienda(s) disponible(s) con mapa de cobertura y entrega directa.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
              <Button
                variant={viewType === 'map' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setViewType(viewType === 'map' ? 'grid' : 'map')}
                className="h-9 px-4 rounded-xl text-[10px] font-black uppercase tracking-wider gap-1.5"
              >
                <MapIcon className="h-3.5 w-3.5" />
                <span>{viewType === 'map' ? 'Ver en Rejilla' : 'Ver en Mapa'}</span>
              </Button>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  handleSelectProvince('Todas');
                  setSearchParams({});
                }}
                className="h-9 px-3 rounded-xl text-[10px] font-black uppercase tracking-wider text-muted-foreground hover:text-foreground gap-1"
                title="Ver toda Cuba"
              >
                <X className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Ver Toda Cuba</span>
              </Button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Filter & Real-Time Search Bar (sticky on md+ desktop, non-sticky flow on mobile to avoid covering content) */}
      <div id="main-platform-content" className="relative md:sticky md:top-20 z-30 md:z-40 bg-card/95 backdrop-blur-xl border-y md:border-t-0 border-border py-3 sm:py-4 px-3 sm:px-6 mb-8 sm:mb-12 w-full max-w-full shadow-sm">
        <div className="w-full max-w-7xl mx-auto space-y-3">
          {/* Main Real-Time Search Input with Firestore Sync */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="relative flex-1 min-w-0">
              <div className="relative flex items-center bg-background rounded-2xl border-2 border-border focus-within:border-primary transition-all shadow-xs">
                <Search className="h-4 w-4 ml-3.5 text-primary shrink-0" />
                <Input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Filtrar tiendas o productos en tiempo real (arroz, cerveza, aceite...)..."
                  className="border-0 shadow-none focus-visible:ring-0 text-xs sm:text-sm font-medium h-10 sm:h-11 px-2.5 bg-transparent"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className="p-1.5 mr-1 rounded-full hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
                    title="Limpiar búsqueda"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
                <div className="hidden sm:flex items-center gap-1.5 pr-3 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 border-l border-border pl-2.5 shrink-0">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>En vivo</span>
                </div>
              </div>
            </div>

            {/* Target Filter Switcher (Todo | Tiendas | Productos) */}
            <div className="flex items-center justify-start gap-1.5 bg-secondary/80 p-1 rounded-2xl border border-border shrink-0 overflow-x-auto no-scrollbar max-w-full">
              <Button
                type="button"
                variant={searchTarget === 'all' ? "default" : "ghost"}
                size="sm"
                onClick={() => setSearchTarget('all')}
                className={cn(
                  "rounded-xl px-3 h-8 sm:h-9 font-black text-[10px] sm:text-[11px] uppercase tracking-wider transition-all whitespace-nowrap shrink-0 flex-1 sm:flex-initial",
                  searchTarget === 'all' ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                )}
              >
                ✨ Todo
              </Button>
              <Button
                type="button"
                variant={searchTarget === 'stores' ? "default" : "ghost"}
                size="sm"
                onClick={() => setSearchTarget('stores')}
                className={cn(
                  "rounded-xl px-3 h-8 sm:h-9 font-black text-[10px] sm:text-[11px] uppercase tracking-wider transition-all whitespace-nowrap shrink-0 flex-1 sm:flex-initial",
                  searchTarget === 'stores' ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <StoreIcon className="h-3.5 w-3.5 mr-1 shrink-0" />
                <span>Tiendas{hasSettledMarketSync ? ` (${filteredStores.length})` : ''}</span>
              </Button>
              <Button
                type="button"
                variant={searchTarget === 'products' ? "default" : "ghost"}
                size="sm"
                onClick={() => setSearchTarget('products')}
                className={cn(
                  "rounded-xl px-3 h-8 sm:h-9 font-black text-[10px] sm:text-[11px] uppercase tracking-wider transition-all tabular-nums whitespace-nowrap shrink-0 flex-1 sm:flex-initial",
                  searchTarget === 'products' ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Package className="h-3.5 w-3.5 mr-1 shrink-0" />
                <span>Productos{hasSettledMarketSync ? ` (${geoFilteredMatchingProducts.length})` : ''}</span>
              </Button>
            </div>
          </div>

          {/* Secondary Bar: Provinces, Direct Municipality Selector & View Modes */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-2 border-t border-border/60">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
              <div id="tour-provinces-bar" className="flex items-center gap-2 overflow-x-auto no-scrollbar sm:pretty-scrollbar-x pb-1 max-w-full w-full sm:w-auto">
                {provinces.map(prov => (
                  <Button
                    key={prov}
                    variant={normalizeSearchText(selectedProvince) === normalizeSearchText(prov) ? "default" : "ghost"}
                    size="sm"
                    onClick={() => handleSelectProvince(prov)}
                    className={cn(
                      "rounded-full px-4 h-8 font-black text-[9px] sm:text-[10px] uppercase tracking-wider shrink-0 whitespace-nowrap transition-all",
                      normalizeSearchText(selectedProvince) === normalizeSearchText(prov)
                        ? "bg-primary text-primary-foreground shadow-sm shadow-primary/20" 
                        : "hover:bg-accent/10 border border-border"
                    )}
                  >
                    {prov}
                  </Button>
                ))}
              </div>

              {municipalitiesForSelectedProvince.length > 0 && (
                <div className="flex items-center gap-1.5 bg-emerald-500/10 border border-emerald-500/30 rounded-full px-3 h-8 w-full sm:w-auto max-w-full sm:max-w-[230px] min-w-0 shrink-0">
                  <MapPin className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <select
                    aria-label="Filtrar por municipio"
                    value={selectedMunicipality}
                    onChange={(e) => {
                      const muniVal = e.target.value;
                      if (muniVal !== 'Todos' && selectedProvince === 'Todas') {
                        const inferredProv = findProvinceForMunicipality(muniVal, allPublicStores);
                        if (inferredProv) setSelectedProvince(inferredProv);
                      }
                      setSelectedMunicipality(muniVal);
                      setIsNearMeActive(false);
                    }}
                    className="bg-transparent text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300 focus:outline-none cursor-pointer pr-1 w-full truncate min-w-0"
                  >
                    <option value="Todos" className="bg-background text-foreground">
                      {selectedProvince === 'Todas' ? 'Todos los municipios' : `Todos en ${selectedProvince}`}
                    </option>
                    {municipalitiesForSelectedProvince.map((muni) => (
                      <option key={muni} value={muni} className="bg-background text-foreground">
                        {muni}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeGeoLabel && (
                <button
                  type="button"
                  onClick={handleClearGeoFilters}
                  className="inline-flex items-center gap-1 px-2.5 h-8 rounded-full border border-border text-[10px] font-bold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  title="Quitar filtro geográfico"
                >
                  <X className="h-3 w-3" />
                  <span>Toda Cuba</span>
                </button>
              )}
            </div>

            {searchTarget !== 'products' && (
              <div id="tour-view-modes" className="flex items-center gap-1 bg-secondary/80 p-0.5 rounded-xl border border-border shrink-0 overflow-x-auto no-scrollbar max-w-full">
                <Button 
                    variant={viewType === 'grid' ? 'default' : 'ghost'} 
                    size="sm" 
                    className="rounded-lg px-2.5 h-8 flex items-center gap-1 text-[10px] font-bold whitespace-nowrap shrink-0"
                    onClick={() => setViewType('grid')}
                    title="Vista en rejilla"
                >
                  <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
                  <span>Rejilla</span>
                </Button>
                <Button 
                    variant={viewType === 'list' ? 'default' : 'ghost'} 
                    size="sm" 
                    className="rounded-lg px-2.5 h-8 flex items-center gap-1 text-[10px] font-bold whitespace-nowrap shrink-0"
                    onClick={() => setViewType('list')}
                    title="Vista en lista"
                >
                  <LayoutList className="h-3.5 w-3.5 shrink-0" />
                  <span>Lista</span>
                </Button>
                <Button 
                    id="tour-map-view-btn"
                    variant={viewType === 'map' ? 'default' : 'ghost'} 
                    size="sm" 
                    className={cn(
                      "rounded-lg px-2.5 h-8 flex items-center gap-1 text-[10px] font-bold transition-all whitespace-nowrap shrink-0",
                      viewType === 'map' ? "bg-primary text-primary-foreground font-black shadow-xs" : "text-primary"
                    )}
                    onClick={() => setViewType('map')}
                    title="Mapa interactivo de mercados"
                >
                  <MapIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>Mapa</span>
                </Button>
                <Button 
                    variant={viewType === 'compare' ? 'default' : 'ghost'} 
                    size="sm" 
                    className={cn(
                      "rounded-lg px-2.5 h-8 flex items-center gap-1 text-[10px] font-black transition-all whitespace-nowrap shrink-0",
                      viewType === 'compare' 
                        ? "bg-emerald-600 text-white shadow-xs" 
                        : "text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                    )}
                    onClick={() => setViewType('compare')}
                    title="Comparar precios entre tiendas por categoría"
                >
                  <Scale className="h-3.5 w-3.5 shrink-0" />
                  <span>Comparar Precios</span>
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Stores Display */}
      <main className="w-full max-w-7xl mx-auto px-3 sm:px-6 pb-24 sm:pb-32">
        <div className="mb-6">
          <RegionalLocationSelector
            stores={allPublicStores}
            selectedProvince={selectedProvince}
            onSelectProvince={handleSelectProvince}
            selectedMunicipality={selectedMunicipality}
            onSelectMunicipality={setSelectedMunicipality}
            selectedZone={selectedZone}
            onSelectZone={setSelectedZone}
            userGpsCoords={userGpsCoords}
            onGpsDetected={(coords, detectedZone) => {
              setUserGpsCoords(coords);
              if (detectedZone) setSelectedZone(detectedZone);
            }}
            isNearMeActive={isNearMeActive}
            onToggleNearMe={setIsNearMeActive}
          />
        </div>

        {/* VIEW MODE 1: DEDICATED PRODUCTS DIRECTORY (When searchTarget === 'products') */}
        {searchTarget === 'products' ? (
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-6 mb-16"
          >
            {/* Products Category Filter & Controls */}
            <div className="p-4 sm:p-5 rounded-3xl bg-card border border-border shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base sm:text-lg font-black text-foreground flex items-center gap-2">
                    <Package className="h-5 w-5 text-primary" />
                    <span>Catálogo de Productos en Tiempo Real</span>
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {activeGeoLabel
                      ? `Mostrando productos disponibles en ${activeGeoLabel}.`
                      : 'Precios oficiales y disponibilidad en vivo actualizados al instante.'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-xs font-bold border-primary/30 text-primary bg-primary/10 px-3 py-1 tabular-nums">
                    {filteredProductsList.length} producto{filteredProductsList.length === 1 ? '' : 's'}
                  </Badge>

                  {/* Sort selector */}
                  <div className="flex items-center gap-1 bg-secondary p-1 rounded-xl border border-border text-xs">
                    <ArrowUpDown className="h-3.5 w-3.5 ml-1.5 text-muted-foreground shrink-0" />
                    <select
                      value={productSortBy}
                      onChange={(e: any) => setProductSortBy(e.target.value)}
                      className="bg-transparent text-xs font-bold text-foreground focus:outline-hidden py-1 px-1.5 cursor-pointer"
                    >
                      <option value="relevance">Relevancia</option>
                      {userGpsCoords && <option value="distance">Más cercanos primero</option>}
                      <option value="price-asc">Menor precio</option>
                      <option value="price-desc">Mayor precio</option>
                      <option value="stock">Mayor disponibilidad</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Category Pills */}
              {productCategories.length > 2 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pretty-scrollbar-x pb-1 pt-1">
                  {productCategories.map(cat => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedProductCategory(cat)}
                      className={cn(
                        "px-3 py-1 rounded-full text-[10px] sm:text-[11px] font-bold uppercase tracking-wider shrink-0 transition-all border",
                        selectedProductCategory === cat
                          ? "bg-primary text-primary-foreground border-primary shadow-xs"
                          : "bg-secondary/60 hover:bg-secondary text-muted-foreground hover:text-foreground border-border"
                      )}
                    >
                      {cat === 'all' ? '✨ Todas las categorías' : cat}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Products Grid */}
            {filteredProductsList.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
                {filteredProductsList.map((prod, idx) => {
                  const store = storesById.get(prod.storeId) || storesById.get(getCanonicalStoreKey(prod.storeId, stores));
                  const storeSlug = store?.slug || prod.storeId;
                  const storeName = store?.name || 'Tienda PaTí';
                  const storeProvince = store?.location?.province;
                  const hasWholesale = (prod.wholesaleTiers && prod.wholesaleTiers.length > 0) || (prod.packagingOptions && prod.packagingOptions.some(p => p.wholesaleTiers && p.wholesaleTiers.length > 0));

                  return (
                    <Card
                      key={`marketplace-prod-${prod.id}-${prod.storeId}-${idx}`}
                      className="group overflow-hidden rounded-[2rem] border border-border bg-card hover:shadow-xl hover:border-primary/40 hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between"
                    >
                      <div>
                        {/* Product Image */}
                        <div className="relative aspect-square overflow-hidden bg-secondary">
                          {prod.image ? (
                            <OptimizedImage
                              src={prod.image}
                              alt={prod.name}
                              width={400}
                              className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-500"
                            />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center bg-secondary/50">
                              <Package className="h-12 w-12 text-muted-foreground opacity-30" />
                            </div>
                          )}

                          {prod.category && (
                            <div className="absolute top-3 left-3 z-10">
                              <Badge className="bg-slate-950/70 backdrop-blur-md text-white font-black text-[9px] uppercase tracking-wider border-none px-2.5 py-0.5 rounded-lg">
                                {prod.category}
                              </Badge>
                            </div>
                          )}

                          {hasWholesale && (
                            <div className="absolute top-3 right-3 z-10">
                              <Badge className="bg-amber-500 text-slate-950 font-black text-[8px] sm:text-[9px] uppercase tracking-wider px-2 py-0.5 rounded-lg shadow-sm">
                                ⚡ Mayoreo
                              </Badge>
                            </div>
                          )}
                        </div>

                        {/* Product Details */}
                        <CardContent className="p-4 sm:p-5 space-y-2.5 min-w-0">
                          <h4
                            className="text-sm sm:text-base font-black text-foreground leading-snug break-words [overflow-wrap:anywhere] max-h-[3.25rem] overflow-y-auto pr-0.5 group-hover:text-primary transition-colors"
                            title={prod.name}
                          >
                            {prod.name}
                          </h4>

                          {prod.description && (
                            <p className="text-[11px] text-muted-foreground line-clamp-2 font-medium leading-relaxed italic">
                              "{prod.description}"
                            </p>
                          )}

                          {/* Store Info Badge with Municipality, Province & Distance */}
                          <Link
                            to={`/pati/${storeSlug}`}
                            className="flex flex-col gap-0.5 px-2.5 py-1.5 rounded-xl bg-secondary/80 hover:bg-secondary text-foreground text-[10px] font-bold transition-colors w-full min-w-0 border border-border"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <StoreIcon className="h-3 w-3 text-primary shrink-0" />
                              <span className="truncate">{storeName}</span>
                            </div>
                            {(store?.location?.municipality || storeProvince) && (
                              <div className="flex items-center gap-1 text-muted-foreground text-[9px] min-w-0">
                                <MapPin className="h-2.5 w-2.5 shrink-0 opacity-70" />
                                <span className="truncate">
                                  {[store?.location?.municipality, storeProvince].filter(Boolean).join(', ')}
                                  {typeof prod.distanceKm === 'number' ? ` · ~${prod.distanceKm} km` : ''}
                                </span>
                              </div>
                            )}
                          </Link>

                          {/* Price and Stock */}
                          <div className="flex items-center justify-between pt-1">
                            <div>
                              <div className="text-lg sm:text-xl font-black text-emerald-600 dark:text-emerald-400 leading-none tabular-nums">
                                ${prod.price.toLocaleString()} <span className="text-xs font-bold text-muted-foreground">{prod.currency || 'CUP'}</span>
                              </div>
                              {hasWholesale && (
                                <span className="text-[9px] font-bold text-amber-600 dark:text-amber-400">
                                  Escalas por volumen
                                </span>
                              )}
                            </div>

                            {typeof prod.stock === 'number' && prod.stock > 0 && (
                              <Badge variant="outline" className="text-[9px] font-bold text-muted-foreground border-border tabular-nums">
                                {prod.stock} en stock
                              </Badge>
                            )}
                          </div>
                        </CardContent>
                      </div>

                      {/* Buy Action */}
                      <div className="p-4 pt-0">
                        <Link
                          to={`/pati/${storeSlug}#product-${prod.id}`}
                          className="w-full py-2.5 px-4 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-black text-[10px] sm:text-xs uppercase tracking-wider text-center transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95"
                        >
                          <span>Comprar en {storeName}</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <div className="p-8 sm:p-12 text-center rounded-3xl bg-card border border-border space-y-5">
                <div className="h-16 w-16 bg-muted rounded-full flex items-center justify-center mx-auto text-muted-foreground">
                  <Package className="h-8 w-8" />
                </div>
                <div className="space-y-2">
                  <h4 className="text-lg font-black text-foreground">No se encontraron productos</h4>
                  <p className="text-xs text-muted-foreground max-w-md mx-auto">
                    No hay productos que coincidan {searchTerm ? <>con <strong>"{searchTerm}"</strong></> : 'con la búsqueda'}
                    {activeGeoLabel ? <> en <strong>{activeGeoLabel}</strong></> : ''}.
                  </p>
                </div>

                {nearbyFallbackStores.length > 0 && (
                  <div className="max-w-2xl mx-auto pt-2 text-left">
                    <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-2.5 text-center">
                      Mercados cercanos con catálogo activo
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {nearbyFallbackStores.map(({ store, reason, distanceKm }) => (
                        <Link
                          key={store.id}
                          to={`/pati/${store.slug}`}
                          className="p-3 rounded-2xl bg-secondary/50 hover:bg-secondary border border-border flex items-center justify-between gap-2 transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-black text-foreground truncate">{store.name}</p>
                            <p className="text-[10px] text-muted-foreground truncate">
                              {[store.location?.municipality, store.location?.province].filter(Boolean).join(', ')}
                              {typeof distanceKm === 'number' ? ` · ~${distanceKm} km` : ''} · {reason}
                            </p>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 text-primary shrink-0" />
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-center gap-2">
                  {activeGeoLabel && (
                    <Button
                      variant="default"
                      size="sm"
                      onClick={handleClearGeoFilters}
                      className="rounded-xl font-bold text-xs"
                    >
                      Buscar en toda Cuba
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleClearAllFilters}
                    className="rounded-xl font-bold text-xs"
                  >
                    Limpiar todos los filtros
                  </Button>
                </div>
              </div>
            )}
          </motion.div>
        ) : (
          /* VIEW MODE 2: STORES (OR ALL WITH MATCHING SHOWCASE) */
          <>
            {/* Dynamic Showcase of Products Found in Stores (Filtered Geographically) */}
            {searchTarget === 'all' && searchTerm.trim() && geoFilteredMatchingProducts.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-8 p-4 sm:p-6 rounded-[2rem] bg-card border-2 border-emerald-500/30 shadow-lg shadow-emerald-500/5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="h-9 w-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                      <ShoppingBag className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-black text-foreground">
                        Productos encontrados en tiendas{activeGeoLabel ? ` (${activeGeoLabel})` : ''}
                      </h3>
                      <p className="text-[11px] text-muted-foreground">
                        Se encontraron <strong className="text-emerald-600 dark:text-emerald-400 font-bold tabular-nums">{geoFilteredMatchingProducts.length}</strong> producto{geoFilteredMatchingProducts.length > 1 ? 's' : ''} disponibles para "{searchTerm}"
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-[10px] font-bold border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 tabular-nums">
                      {geoFilteredMatchingProducts.length} disponible{geoFilteredMatchingProducts.length > 1 ? 's' : ''}
                    </Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      type="button"
                      onClick={() => setSearchTarget('products')}
                      className="h-7 px-2.5 rounded-lg text-[10px] font-black uppercase tracking-wider text-emerald-600 border-emerald-500/40 hover:bg-emerald-500/10"
                    >
                      Ver todos
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {geoFilteredMatchingProducts.slice(0, 8).map((prod, pIdx) => {
                    const store = publicStoresById.get(prod.storeId) || publicStoresById.get(getCanonicalStoreKey(prod.storeId, allPublicStores));
                    const storeSlug = store?.slug || prod.storeId;
                    const storeName = store?.name || 'Tienda';
                    const storeLoc = [store?.location?.municipality, store?.location?.province].filter(Boolean).join(', ');
                    return (
                      <div
                        key={`showcase-prod-${prod.id}-${prod.storeId}-${pIdx}`}
                        className="group p-3 rounded-2xl bg-secondary/40 hover:bg-secondary border border-border/80 hover:border-emerald-500/40 transition-all flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-start gap-3">
                          <div className="h-14 w-14 rounded-xl overflow-hidden bg-background border border-border shrink-0 flex items-center justify-center">
                            {prod.image ? (
                              <OptimizedImage
                                src={prod.image}
                                alt={prod.name}
                                width={60}
                                className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                              />
                            ) : (
                              <Package className="h-6 w-6 text-muted-foreground opacity-40" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <h4
                              className="text-xs font-bold text-foreground leading-snug break-words [overflow-wrap:anywhere] max-h-[2.75rem] overflow-y-auto pr-0.5 group-hover:text-primary transition-colors"
                              title={prod.name}
                            >
                              {prod.name}
                            </h4>
                            <div className="text-[10px] text-muted-foreground mt-0.5 truncate">
                              <span className="font-semibold text-foreground">{storeName}</span>
                              {storeLoc ? ` · ${storeLoc}` : ''}
                              {typeof prod.distanceKm === 'number' ? ` · ~${prod.distanceKm} km` : ''}
                            </div>
                            <div className="text-xs font-black text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                              ${prod.price.toLocaleString()} {prod.currency || 'CUP'}
                            </div>
                          </div>
                        </div>

                        <Link
                          to={`/pati/${storeSlug}#product-${prod.id}`}
                          className="w-full py-1.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[10px] uppercase tracking-wider text-center transition-all flex items-center justify-center gap-1.5 shadow-xs"
                        >
                          <span>Ver en {storeName}</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}

        {viewType === 'compare' ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-12"
          >
            <Suspense fallback={
              <div className="h-96 w-full flex flex-col items-center justify-center rounded-3xl bg-card border border-border text-center p-6">
                <Loader2 className="h-8 w-8 animate-spin text-primary mb-3" />
                <span className="text-xs font-black uppercase tracking-wider text-muted-foreground">Cargando comparador de precios...</span>
              </div>
            }>
              <LocalPriceComparison 
                initialProvince={selectedProvince}
                initialMunicipality={selectedMunicipality}
                stores={allPublicStores}
                products={publicProducts}
              />
            </Suspense>
          </motion.div>
        ) : viewType === 'map' ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-12"
          >
            <Suspense fallback={
              <div className="h-[520px] w-full flex flex-col items-center justify-center rounded-3xl bg-card border border-border text-center p-6">
                <Loader2 className="h-8 w-8 animate-spin text-primary mb-3" />
                <span className="text-xs font-black uppercase tracking-wider text-muted-foreground">Cargando mapa interactivo de tiendas...</span>
              </div>
            }>
              <InteractiveStoreMap 
                stores={allPublicStores} 
                initialProvince={selectedProvince}
                initialMunicipality={selectedMunicipality !== 'Todos' ? selectedMunicipality : (municipalityParam || undefined)}
                selectedStoreId={highlightStoreParam || undefined}
                userCoords={userGpsCoords}
                onUserCoordsDetected={(coords) => setUserGpsCoords(coords)}
              />
            </Suspense>
          </motion.div>
        ) : (
          <AnimatePresence mode="popLayout">
          {(Object.entries(groupedStores) as [string, Store[]][]).map(([province, storesInProv], provIdx) => (
            <motion.div 
               key={province}
               layout
               initial={{ opacity: 0, y: 30 }}
               animate={{ opacity: 1, y: 0 }}
               exit={{ opacity: 0, scale: 0.95 }}
               className="mb-20"
            >
              <div className="flex items-center gap-4 mb-8">
                <div className="h-1px bg-slate-200 dark:bg-slate-800 flex-1" />
                <h2 className="text-xs font-black uppercase tracking-[0.4em] text-slate-400 dark:text-slate-600 px-4">{province}</h2>
                <div className="h-1px bg-slate-200 dark:bg-slate-800 flex-1" />
              </div>

              <div className={cn(
                "grid gap-6",
                viewType === 'grid' ? "grid-cols-1 md:grid-cols-2 lg:grid-cols-3" : "grid-cols-1"
              )}>
                {storesInProv.map((store, sIdx) => {
                  const ratingSummary = getStoreRatingSummary(store);
                  const distKm = getStoreDistanceKm(store, userGpsCoords);
                  const isBodega = Boolean(store.slug?.includes('bodega') || store.id?.includes('bodega') || store.isTrial);
                  const logoSrc = store.logo || store.settings?.logo;
                  const fallbackLogo = isBodega ? '/bodega_criolla_logo.png' : undefined;
                  const bannerSrc =
                    store.banner ||
                    store.settings?.banner ||
                    (isBodega ? '/bodega_criolla_banner.jpg' : '');
                  const featuredPhotoSrc =
                    store.storeImage ||
                    store.settings?.storeImage ||
                    (isBodega ? '/bodega_criolla_destacada.jpg' : '') ||
                    bannerSrc;
                  const fullLocStr = formatLocation(store.location) || 'Cuba';
                  const rawAddress = (store.location?.address || store.settings?.address || '').trim();
                  const showDistinctAddress =
                    Boolean(rawAddress) &&
                    !normalizeSearchText(fullLocStr).includes(normalizeSearchText(rawAddress)) &&
                    normalizeSearchText(rawAddress) !== normalizeSearchText(fullLocStr);
                  const matchingProducts =
                    storeMatchingProductsMap.get(store.id) ||
                    (store.slug ? storeMatchingProductsMap.get(store.slug) : undefined) ||
                    [];

                  return (
                  <div 
                    key={store.id} 
                    id={provIdx === 0 && sIdx === 0 ? "tour-first-store-card" : undefined}
                    className="relative h-full"
                  >
                    {viewType === 'grid' ? (
                      /* GRID VIEW CARD */
                      <Card className="group overflow-hidden rounded-3xl border border-border bg-card hover:shadow-xl hover:shadow-primary/10 hover:border-primary/40 hover:-translate-y-1 transition-all duration-300 flex flex-col h-full">
                        {/* 1. Banner Panorámico superior limpio (2.4:1, 1200x500 px) sin recuadros superpuestos */}
                        <Link
                          to={`/store/${store.slug}`}
                          className="relative block w-full aspect-[12/5] max-h-36 overflow-hidden bg-secondary/60 shrink-0 border-b border-border/60"
                        >
                          {bannerSrc ? (
                            <OptimizedImage
                              src={bannerSrc}
                              alt={`Banner de ${store.name}`}
                              width={600}
                              fallbackSeed={store.id}
                              fallbackSrc={isBodega ? '/bodega_criolla_banner.jpg' : undefined}
                              className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-700"
                            />
                          ) : featuredPhotoSrc ? (
                            <OptimizedImage
                              src={featuredPhotoSrc}
                              alt={`Banner de ${store.name}`}
                              width={600}
                              fallbackSeed={store.id}
                              className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-700"
                            />
                          ) : (
                            <div className="h-full w-full bg-gradient-to-r from-secondary via-muted to-secondary flex items-center justify-center">
                              {platformSettings?.logo ? (
                                <OptimizedImage src={platformSettings.logo} alt="" width={72} objectFit="contain" fallbackSrc={PATI_OFFICIAL_LOGO_URL} className="h-12 w-12 object-contain opacity-40" />
                              ) : (
                                <PaTiEmblem size="md" className="opacity-40" />
                              )}
                            </div>
                          )}
                          <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-card/55 to-transparent pointer-events-none" />
                        </Link>

                        {/* 2. Fila de Identidad: Logo (1:1, 400x400 px) + Nombre + Valoración */}
                        <div className="px-5 pt-3.5 pb-3.5 border-b border-border/70 bg-card flex items-center gap-3.5">
                          <Link
                            to={`/store/${store.slug}`}
                            className="h-13 w-13 rounded-2xl bg-secondary/70 border border-border p-1.5 flex items-center justify-center overflow-hidden shrink-0 shadow-xs group-hover:scale-105 transition-transform duration-300"
                          >
                            {logoSrc ? (
                              <OptimizedImage
                                src={logoSrc}
                                alt={store.name}
                                width={64}
                                objectFit="contain"
                                fallbackSrc={fallbackLogo}
                                className="h-full w-full object-contain"
                              />
                            ) : fallbackLogo ? (
                              <img src={fallbackLogo} alt={store.name} className="h-full w-full object-contain" />
                            ) : platformSettings?.logo ? (
                              <OptimizedImage
                                src={platformSettings.logo}
                                alt={store.name}
                                width={64}
                                objectFit="contain"
                                fallbackSrc={PATI_OFFICIAL_LOGO_URL}
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              <PaTiEmblem size="xs" />
                            )}
                          </Link>

                          <div className="min-w-0 flex-1">
                            <Link to={`/store/${store.slug}`}>
                              <h3 className="text-lg sm:text-xl font-black text-foreground leading-snug tracking-tight group-hover:text-primary transition-colors break-words">
                                {store.name}
                              </h3>
                            </Link>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-xs text-muted-foreground">
                              {ratingSummary.count > 0 ? (
                                <>
                                  <span className="inline-flex items-center gap-1 font-bold text-foreground">
                                    <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500 shrink-0" />
                                    <span className="tabular-nums">{ratingSummary.average.toFixed(1)}</span>
                                  </span>
                                  <span className="text-[11px]">
                                    ({ratingSummary.count} {ratingSummary.count === 1 ? 'valoración' : 'valoraciones'})
                                  </span>
                                </>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
                                  <Star className="h-3 w-3 text-amber-500/70 shrink-0" />
                                  <span>Nueva en PaTí (sin reseñas aún)</span>
                                </span>
                              )}
                              {store.featured && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-bold text-amber-600 dark:text-amber-400 text-[11px]">
                                    Destacada
                                  </span>
                                </>
                              )}
                              {typeof distKm === 'number' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums text-[11px]">
                                    ~{distKm} km
                                  </span>
                                </>
                              )}
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-[10px] font-black text-amber-700 dark:text-amber-300 shadow-[0_0_10px_rgba(251,191,36,0.2)]">
                                <PaTiPlusCoin size={14} className="w-3.5 h-3.5 shrink-0" />
                                <span>PLUS</span>
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* 3. Centro de la tarjeta: Foto Destacada / Portada (4:3, 800x600 px) como marca de agua visible + Ubicación completa + Descripción */}
                        <div className="relative flex-1 px-5 py-4 flex flex-col justify-between overflow-hidden min-h-[172px]">
                          {featuredPhotoSrc && (
                            <div className="absolute inset-0 pointer-events-none select-none overflow-hidden" aria-hidden="true">
                              <OptimizedImage
                                src={featuredPhotoSrc}
                                alt=""
                                width={600}
                                fallbackSeed={store.id}
                                fallbackSrc={isBodega ? '/bodega_criolla_destacada.jpg' : undefined}
                                className="h-full w-full object-cover opacity-40 dark:opacity-35 scale-105 group-hover:scale-110 transition-transform duration-700"
                              />
                              <div className="absolute inset-0 bg-gradient-to-b from-card/75 via-card/55 to-card/80 dark:from-card/80 dark:via-card/60 dark:to-card/85" />
                            </div>
                          )}

                          <div className="relative z-10 space-y-3 drop-shadow-[0_1px_1px_rgba(255,255,255,0.6)] dark:drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                            {/* Ubicación completa sin recortes */}
                            <div className="flex items-start gap-2 text-xs">
                              <MapPin className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <p className="font-extrabold text-foreground leading-snug break-words">
                                  {fullLocStr}
                                </p>
                                {showDistinctAddress && (
                                  <p className="text-[11px] font-semibold text-foreground/85 dark:text-slate-200/90 leading-snug break-words">
                                    {rawAddress}
                                  </p>
                                )}
                              </div>
                            </div>

                            {store.description && (
                              <p className="text-sm text-foreground/90 dark:text-slate-100/95 line-clamp-3 font-semibold leading-relaxed">
                                {store.description}
                              </p>
                            )}

                            {matchingProducts.length > 0 && (
                              <div className="pt-1 space-y-1.5 drop-shadow-none">
                                <div className="font-bold flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                                  <SparklesIcon className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                                  <span>Productos coincidentes:</span>
                                </div>
                                <div className="flex flex-wrap gap-1.5 min-w-0">
                                  {matchingProducts.slice(0, 3).map(prod => (
                                      <Link
                                        key={prod.id}
                                        to={`/store/${store.slug}#product-${prod.id}`}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-900 dark:text-emerald-100 text-[11px] font-semibold transition-colors backdrop-blur-xs max-w-full min-w-0"
                                        title={prod.name}
                                      >
                                        <span className="truncate max-w-[125px]">{prod.name}</span>
                                        <span className="font-bold tabular-nums shrink-0">(${prod.price.toLocaleString()} {prod.currency || 'CUP'})</span>
                                      </Link>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* 4. Pie de tarjeta con acción principal */}
                          <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-border/70 bg-card flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 mt-auto relative z-10 min-w-0">
                            <Button
                              className="min-h-11 h-auto py-2 px-5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs tracking-wide shadow-sm active:scale-[0.99] transition-all flex-1 min-w-0 flex items-center justify-center gap-2 whitespace-normal text-center"
                              render={<Link to={`/store/${store.slug}`} />}
                              nativeButton={false}
                            >
                            <PaTiCartMedallion className="w-4 h-4 shrink-0" />
                            <span>Explorar Tienda</span>
                          </Button>
                          {user && (user.uid === store.ownerId || isPlatformOwner) && (
                            <Button
                              variant="outline"
                              className="min-h-11 h-auto py-2 px-4 rounded-xl border border-border bg-secondary/50 hover:bg-secondary text-foreground font-bold text-xs flex-1 sm:flex-none flex items-center justify-center gap-2 whitespace-normal text-center"
                              render={<Link to={`/Dashboard?manageStoreId=${store.id}`} />}
                              nativeButton={false}
                            >
                              <LayoutDashboard className="h-4 w-4 text-primary shrink-0" />
                              <span>Administrar</span>
                            </Button>
                          )}
                        </div>
                      </Card>
                    ) : (
                      /* DISTINCT LIST VIEW ROW */
                      <div className="relative overflow-hidden bg-card border border-border rounded-3xl p-4 sm:p-5 shadow-sm hover:shadow-xl hover:border-primary/50 transition-all duration-300 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 group">
                        {featuredPhotoSrc && (
                          <div className="absolute inset-0 pointer-events-none select-none overflow-hidden" aria-hidden="true">
                            <OptimizedImage
                              src={featuredPhotoSrc}
                              alt=""
                              width={600}
                              fallbackSeed={store.id}
                              fallbackSrc={isBodega ? '/bodega_criolla_destacada.jpg' : undefined}
                              className="h-full w-full object-cover opacity-30 dark:opacity-25"
                            />
                            <div className="absolute inset-0 bg-gradient-to-r from-card/90 via-card/75 to-card/45" />
                          </div>
                        )}

                        {/* Left Info Section */}
                        <div className="relative z-10 flex items-start sm:items-center gap-4 min-w-0 flex-1">
                          <Link to={`/store/${store.slug}`} className="shrink-0 group-hover:scale-105 transition-transform">
                            <div className="h-16 w-16 sm:h-20 sm:w-20 aspect-square bg-secondary/85 rounded-2xl p-2 border border-border shadow-xs flex items-center justify-center overflow-hidden shrink-0">
                              {logoSrc ? (
                                <OptimizedImage src={logoSrc} alt={store.name} width={80} objectFit="contain" fallbackSrc={fallbackLogo} className="h-full w-full object-contain" />
                              ) : fallbackLogo ? (
                                <img src={fallbackLogo} alt={store.name} className="h-full w-full object-contain" />
                              ) : (
                                <PaTiEmblem size="sm" />
                              )}
                            </div>
                          </Link>

                          <div className="space-y-1.5 min-w-0 flex-1 drop-shadow-[0_1px_1px_rgba(255,255,255,0.5)] dark:drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                              <Link to={`/store/${store.slug}`}>
                                <h3 className="text-lg sm:text-xl font-black text-foreground tracking-tight group-hover:text-primary transition-colors break-words">
                                  {store.name}
                                </h3>
                              </Link>

                              {ratingSummary.count > 0 ? (
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-foreground">
                                  <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500 shrink-0" />
                                  <span className="tabular-nums">{ratingSummary.average.toFixed(1)}</span>
                                  <span className="text-muted-foreground font-normal text-[11px]">({ratingSummary.count})</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
                                  <Star className="h-3 w-3 text-amber-500/70 shrink-0" />
                                  <span>Nueva en PaTí</span>
                                </span>
                              )}

                              {store.featured && (
                                <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                                  · Destacada
                                </span>
                              )}

                              {typeof distKm === 'number' && (
                                <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                  · ~{distKm} km
                                </span>
                              )}

                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-[10px] font-black text-amber-700 dark:text-amber-300 shadow-[0_0_10px_rgba(251,191,36,0.2)]">
                                <PaTiPlusCoin size={14} className="w-3.5 h-3.5 shrink-0" />
                                <span>PLUS</span>
                              </span>
                            </div>

                            <div className="flex items-start gap-1.5 text-xs text-foreground font-bold">
                              <MapPin className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                              <span className="break-words leading-snug">
                                {fullLocStr}{showDistinctAddress ? ` — ${rawAddress}` : ''}
                              </span>
                            </div>

                            {store.description && (
                              <p className="text-xs text-foreground/85 dark:text-slate-200 line-clamp-2 font-medium leading-relaxed">
                                {store.description}
                              </p>
                            )}

                            {matchingProducts.length > 0 && (
                              <div className="pt-1 flex flex-wrap items-center gap-1.5 text-xs drop-shadow-none">
                                <span className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1 text-[11px]">
                                  <SparklesIcon className="h-3 w-3" />
                                  Productos:
                                </span>
                                {matchingProducts.slice(0, 3).map(prod => (
                                  <Link
                                    key={prod.id}
                                    to={`/store/${store.slug}#product-${prod.id}`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-900 dark:text-emerald-100 text-[11px] font-semibold transition-colors"
                                  >
                                    <span className="truncate max-w-[120px]">{prod.name}</span>
                                    <span className="font-bold tabular-nums">(${prod.price.toLocaleString()} {prod.currency || 'CUP'})</span>
                                  </Link>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Right Actions Section */}
                        <div className="relative z-10 flex items-center gap-2 w-full lg:w-auto shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-border">
                          <Button
                            className="h-11 px-6 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs tracking-wide shadow-sm active:scale-[0.99] transition-all flex-1 lg:flex-none flex items-center justify-center gap-2"
                            render={<Link to={`/store/${store.slug}`} />}
                            nativeButton={false}
                          >
                            <PaTiCartMedallion className="w-4 h-4 shrink-0" />
                            <span>Explorar Tienda</span>
                          </Button>

                          {user && (user.uid === store.ownerId || isPlatformOwner) && (
                            <Button
                              variant="outline"
                              className="h-11 px-4 rounded-xl border border-border text-foreground hover:bg-secondary font-bold text-xs flex-1 lg:flex-none"
                              render={<Link to={`/Dashboard?manageStoreId=${store.id}`} />}
                              nativeButton={false}
                            >
                              <LayoutDashboard className="mr-1.5 h-3.5 w-3.5 text-primary" />
                              <span>Administrar</span>
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
        )}

        {/* Empty state when no stores match */}
        {viewType !== 'compare' && viewType !== 'map' && filteredStores.length === 0 && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="py-12 px-4 sm:px-6 text-center max-w-2xl mx-auto bg-card border-2 border-dashed border-border rounded-3xl shadow-sm my-6"
          >
            <div className="h-16 w-16 mx-auto mb-4 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
              <Search className="h-8 w-8" />
            </div>
            <h3 className="text-xl font-black text-foreground mb-2">
              No se encontraron tiendas
            </h3>
            <p className="text-sm text-muted-foreground mb-6">
              No encontramos tiendas {searchTerm ? <>para <strong className="text-foreground">"{searchTerm}"</strong></> : ''} {selectedMunicipality !== 'Todos' ? <>en el municipio <strong>{selectedMunicipality}</strong>{selectedProvince !== 'Todas' ? `, ${selectedProvince}` : ''}</> : selectedProvince !== 'Todas' ? <>en la provincia <strong>{selectedProvince}</strong></> : ''}.
            </p>

            {nearbyFallbackStores.length > 0 && (
              <div className="mb-6 text-left">
                <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-3 text-center">
                  Mercados locales cercanos disponibles
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {nearbyFallbackStores.map(({ store, reason, distanceKm }) => (
                    <Link
                      key={store.id}
                      to={`/store/${store.slug}`}
                      className="p-3.5 rounded-2xl bg-secondary/50 hover:bg-secondary border border-border flex items-center justify-between gap-3 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-black text-foreground truncate">{store.name}</p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {[store.location?.municipality, store.location?.province].filter(Boolean).join(', ')}
                          {typeof distanceKm === 'number' ? ` · ~${distanceKm} km` : ''}
                        </p>
                        <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5 truncate">
                          {reason}
                        </p>
                      </div>
                      <ArrowRight className="h-4 w-4 text-primary shrink-0" />
                    </Link>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2.5">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                Búsquedas sugeridas:
              </span>
              <div className="flex flex-wrap justify-center gap-2">
                {['Arroz', 'Aceite', 'Cerveza', 'Café', 'Vedado', 'Habana', 'Sagua'].map(word => (
                  <button
                    key={word}
                    type="button"
                    onClick={() => {
                      setSearchTerm(word);
                      handleClearGeoFilters();
                    }}
                    className="px-3 py-1.5 rounded-xl bg-secondary hover:bg-secondary/80 border border-border text-xs font-semibold text-foreground transition-all hover:scale-105 active:scale-95"
                  >
                    {word}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
              {activeGeoLabel && (
                <Button
                  variant="default"
                  onClick={handleClearGeoFilters}
                  className="rounded-xl text-xs font-bold"
                >
                  Ampliar búsqueda a toda Cuba
                </Button>
              )}
              <Button
                variant="outline"
                onClick={handleClearAllFilters}
                className="rounded-xl text-xs font-bold"
              >
                Limpiar filtros y ver todas las tiendas
              </Button>
            </div>
          </motion.div>
        )}
        </>
        )}
      </main>

      {/* Call to action for owners */}
      <section className="bg-card border-y border-border py-16 sm:py-24 px-3 sm:px-6 text-center overflow-hidden relative shadow-lg w-full max-w-full">
        <div className="w-full max-w-4xl mx-auto relative z-10">
          <h2 className="text-4xl md:text-6xl font-black text-foreground mb-8 tracking-tighter leading-[0.9]">
            ¿Tienes un negocio? <br /> Únete a la <span className="text-primary italic">Plaza Digital</span> más grande de Cuba.
          </h2>
          <p className="text-muted-foreground text-lg font-medium mb-10 max-w-2xl mx-auto">
            Escala tus ventas, gestiona tus envíos y llega a miles de cubanos en todo el país con nuestra tecnología de élite.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
             <Button 
               onClick={handleGetStoreClick}
               className="h-14 px-10 rounded-[1.25rem] bg-primary hover:bg-primary/90 text-primary-foreground font-black uppercase text-xs tracking-widest shadow-xl shadow-primary/20"
             >
               Quiero mi tienda <span className="normal-case">PaTí</span>
             </Button>
             <Button 
               onClick={() => setIsTutorialOpen(true)}
               className="h-14 px-10 rounded-[1.25rem] border border-border bg-transparent text-foreground font-black uppercase text-xs tracking-widest hover:bg-secondary transition-all duration-300"
             >
               Conocer bondades
             </Button>
          </div>
        </div>
        
        {/* Abstract shapes */}
        <div className="absolute top-0 left-0 h-full w-full opacity-10 pointer-events-none">
           <div className="absolute top-1/2 left-0 -translate-y-1/2 -translate-x-1/2 h-96 w-96 border-[40px] border-primary rounded-full" />
           <div className="absolute top-1/2 right-0 -translate-y-1/2 translate-x-1/2 h-64 w-64 border-[30px] border-muted-foreground/30 rounded-full" />
        </div>
      </section>

      {/* Footer Mall */}
      <footer className="bg-card border-t border-border py-12 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3">
            <PlatformLogo variant="default" size="sm" to="/plaza" showSubtitle={false} />
            <p className="text-xs text-muted-foreground">
              © {new Date().getFullYear()} Todos los derechos reservados. · Camagüey, Cuba.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6 text-xs font-semibold text-muted-foreground">
            <Link to="/pati-plus" className="hover:text-foreground transition-colors">
              PaTí Plus
            </Link>
            <button onClick={() => setIsTutorialOpen(true)} className="hover:text-foreground transition-colors">
              Tutorial
            </button>
            <a href="/llms.txt" target="_blank" rel="noopener noreferrer" className="hover:text-foreground transition-colors">
              Índice IA (llms.txt)
            </a>
            <a href="/api/ai/catalog?format=markdown" target="_blank" rel="noopener noreferrer" className="hover:text-foreground transition-colors">
              Feed Agentes
            </a>
            <a href="/manual-procedimientos-pati.pdf" target="_blank" rel="noopener noreferrer" className="hover:text-foreground transition-colors">
              Manual PDF
            </a>
            <a href="https://www.facebook.com/VentasyMercadeo.PaTi?mibextid=ZbWKwL" target="_blank" rel="noopener noreferrer" className="hover:text-foreground transition-colors">
              Facebook
            </a>
            <a href="mailto:ventasymercadeo.pati@gmail.com" className="hover:text-foreground transition-colors break-all">
              ventasymercadeo.pati@gmail.com
            </a>
            <a href="https://wa.me/5354661605" target="_blank" rel="noopener noreferrer" className="hover:text-foreground transition-colors">
              Soporte 24/7 (+53 5466 1605)
            </a>
          </div>
        </div>
      </footer>

      <PlazaWalkthrough 
        isOpen={isTutorialOpen} 
        onClose={() => setIsTutorialOpen(false)} 
        launcherVariant="none"
      />
    </div>
  );
}
