import { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { cn, getProxyImageUrl, formatLocation, cleanPackagingName, matchesSearchTokens, normalizeSearchText } from '../lib/utils';
import { scoreProductFuzzy } from '../lib/fuzzySearch';
import { sanitizeDemoProductData } from '../utils/productImageSanitizer';
import SellerChat from '../components/SellerChat';
import VpnStatusButton from '../components/VpnStatusButton';
import { 
  LayoutDashboard, 
  Search, 
  LogIn, 
  User, 
  Filter,
  X,
  ChevronDown,
  ChevronUp,
  MessageCircle,
  Phone,
  Store as StoreIcon,
  MapPin,
  Mail,
  Loader2,
  Moon,
  Sun,
  Calendar,
  AlertTriangle,
  ArrowLeft,
  LogOut,
  Wifi,
  WifiOff,
  Download,
  Zap,
  Star,
  MessageSquare,
  Plus,
  ShieldCheck,
  Ban,
  Heart,
  Share2,
  Eye,
  PackageSearch,
  FileText,
  Bot,
  Lock,
  Rocket
} from "lucide-react";
import ProductReviewsModal from '../components/ProductReviewsModal';
import { Link } from 'react-router-dom';
import { useCart } from '../hooks/useCart';
import { Product, StoreSettings, Category, Store, Promotion } from '../types';
import { db, loginWithGoogle, logout, OperationType, handleFirestoreError } from '../firebase';
import { getProductActivePromotion, calculateProductPriceWithPromo, isPromotionActive } from '../utils/promotionEngine';
import { Gift, Percent, Sparkles, Tag, TrendingDown, Clock, Flame } from 'lucide-react';
import { getUnifiedProductRatingSync } from '../services/productReviewsService';
import { isProductFavorite, toggleFavoriteProduct } from '../utils/customerAccount';
import { getRecentlyViewedProducts } from '../utils/recommendations';
import { collection, onSnapshot, query, where, orderBy, getDocs, limit, doc, getDoc } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import ShepherdTourButton from '../components/ShepherdTourButton';
import { useShepherdTour } from '../hooks/useShepherdTour';
import { PATI_CONTINUE_ORDER_TOUR_KEY } from '../utils/shepherdTour';
import { useDataSaver } from '../context/DataSaverContext';
import UserProfileDialog from '../components/UserProfileDialog';
import PWAInstallButton from '../components/PWAInstallButton';
import QuickTourGuide from '../components/QuickTourGuide';
import CatalogHeaderSearch from '../components/CatalogHeaderSearch';
import FloatingComparisonBar from '../components/FloatingComparisonBar';
import ProductComparisonModal from '../components/ProductComparisonModal';
import SEO from '../components/SEO';
import { ThemeToggle } from '../components/ThemeToggle';
import OptimizedImage from '../components/OptimizedImage';
import { Scale } from 'lucide-react';
import { toast } from 'sonner';
import AIAssistant from '../components/AIAssistant';
import FloatingQuickContact from '../components/FloatingQuickContact';
import PlazaWalkthrough from '../components/PlazaWalkthrough';
import StoreHeaderOptionsMenu from '../components/StoreHeaderOptionsMenu';
import ResponsiveLayoutWrapper from '../components/layout/ResponsiveLayoutWrapper';
import PlatformLogo, { PaTiEmblem, PaTiPlusCoin, PaTiCartIcon } from '../components/PlatformLogo';
import { TRIAL_STORE_ID, TRIAL_STORE_SLUG, normalizeOfficialDemoStore, normalizeOfficialDemoCatalogProducts } from '../data/trialStoreData';
import {
  calculateWholesaleUnitPrice,
  calculateWholesaleSavingsSummary,
  getEffectiveWholesaleTiersForPackaging,
  getUnitsPerPackaging,
  roundToExactCurrency,
  auditCatalogProductsPricing
} from '../utils/wholesalePricing';
import { sanitizeProductForCustomer } from '../utils/profitMarginGuard';
import { deduplicateProducts, normalizeProductName } from '../utils/productDeduplication';
import { syncCatalogWithSW } from '../registerSW';
import {
  saveStoreToOfflineCache,
  getStoreFromOfflineCache,
  saveProductsToOfflineCache,
  getProductsFromOfflineCache,
  saveCategoriesToOfflineCache,
  getCategoriesFromOfflineCache,
  precacheCatalogAssets,
  seedSampleProductsToStore,
  isDemoOrTrialStore,
  getDemoOrTrialStore,
  isStoreDeleted
} from '../utils/offlineCache';
import TrialStoreCatalogBanner from '../components/TrialStoreCatalogBanner';
import TrialStoreQuickProductModal from '../components/TrialStoreQuickProductModal';
import StoreReviewsModal from '../components/StoreReviewsModal';
import StoreReviewsSection from '../components/StoreReviewsSection';
import AgentCatalogModal from '../components/AgentCatalogModal';
import { isDemoWhatsAppNumberOrStore, openWhatsAppOrDemoSimulator } from '../utils/whatsappOrder';
import { buildStoreSchemaOrgGraph } from '../utils/agentCatalogSerializer';
import { registerCatalogWebMcpTools } from '../utils/webMcpCatalogTools';
import { subscribeToStoreReviews, calculateStoreRating, StoreRatingSummary } from '../services/storeReviewsService';
import { getStoreLaunchState, updateStoreMarketVisibility } from '../utils/storeLaunch';

const WhatsAppIcon = ({ className }: { className?: string }) => (
  <svg 
    viewBox="0 0 24 24" 
    className={className} 
    fill="currentColor" 
    xmlns="http://www.w3.org/2000/svg"
  >
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
  </svg>
);
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

export default function Catalog() {
  const { storeSlug: rawStoreSlug } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const storeSlug = rawStoreSlug || TRIAL_STORE_SLUG;
  const { items: cartItems, count, totalCUP: cartTotalCUP, totalMLC: cartTotalMLC, addToCart, removeFromCart, setActiveStoreId } = useCart();
  const { user, loading: authLoading, isAdmin, isPlatformOwner } = useAuth();
  const { theme } = useTheme();
  const { 
    isDataSaverEnabled, 
    isOnline, 
    openOfflineModal, 
    downloadCatalogForOffline,
    saveStoreProductsToCache 
  } = useDataSaver();

  const [store, setStore] = useState<Store | null>(null);
  const [loadingStore, setLoadingStore] = useState(true);
  const [isLaunchingStorefront, setIsLaunchingStorefront] = useState(false);

  useEffect(() => {
    setActiveStoreId(store?.id || null);
    return () => setActiveStoreId(null);
  }, [store?.id, setActiveStoreId]);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [officialCategories, setOfficialCategories] = useState<Category[]>([]);
  const [productsRaw, setProductsRaw] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [isAgentModeOpen, setIsAgentModeOpen] = useState(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const m = (sp.get('mode') || sp.get('format') || '').toLowerCase();
      return m === 'ai' || m === 'agent';
    } catch {
      return false;
    }
  });

  // Tour & Walkthrough controllers
  const { startTour: startCatalogTour } = useShepherdTour('catalog', false, {
    isReady: !loadingStore && !loadingProducts,
    onAction: (actionKey) => {
      if (actionKey === 'go_to_cart') {
        try {
          sessionStorage.setItem(PATI_CONTINUE_ORDER_TOUR_KEY, 'cart');
        } catch {}
        navigate(store?.id ? `/cart?storeId=${store.id}` : '/cart');
      }
    }
  });
  const [isWalkthroughOpen, setIsWalkthroughOpen] = useState(false);
  const [isDataSaverDismissed, setIsDataSaverDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('pati_datasaver_banner_dismissed') === 'true';
    } catch {
      return false;
    }
  });
  const setProducts = useCallback((action: React.SetStateAction<Product[]>) => {
    setProductsRaw((prev) => {
      const next = typeof action === 'function' ? action(prev) : action;
      const audit = auditCatalogProductsPricing(next);
      const sanitized = audit.sanitizedProducts.map(sanitizeProductForCustomer);
      if (store?.id) {
        syncCatalogWithSW(store.id, store, sanitized, officialCategories);
      }
      return sanitized;
    });
  }, [store, officialCategories]);
  const products = productsRaw;

  useEffect(() => {
    if (store?.id && products.length > 0) {
      syncCatalogWithSW(store.id, store, products, officialCategories);
    }
  }, [store?.id, products.length, officialCategories]);
  const [platformLogo, setPlatformLogo] = useState<string>('');

  useEffect(() => {
    const unsubPlat = onSnapshot(
      doc(db, 'platform_settings', 'global'),
      (snap) => {
        if (snap.exists()) {
          const rawLogo = snap.data().logo || '';
          setPlatformLogo(rawLogo === '/pati_cart_logo.png' || rawLogo === '/pati_store_cart.jpg' ? '/assets/aistudio/logo_PaTi_7fc268d3.png' : rawLogo);
        }
      },
      (_err) => {
        // Silently preserve offline or fallback logo
      }
    );
    return unsubPlat;
  }, []);
  
  // Advanced filters state
  const [priceRange, setPriceRange] = useState<[number, number]>([0, 50000]);
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [sortBy, setSortBy] = useState<'reciente' | 'precio-asc' | 'precio-desc'>('reciente');
  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false);
  const [isOfflineBannerDismissed, setIsOfflineBannerDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('pati_offline_banner_dismissed') === 'true';
    } catch {
      return false;
    }
  });

  const checkActualConnectivity = () => {
    fetch('/api/ping')
      .then(res => {
        if (res.ok) {
          setIsOffline(false);
          setIsOfflineBannerDismissed(true);
        }
      })
      .catch(() => {});
  };
  const [activeReferralCode, setActiveReferralCode] = useState<string | null>(null);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [isQuickProductModalOpen, setIsQuickProductModalOpen] = useState(false);
  
  // Store Reviews state & summary
  const [isStoreReviewsModalOpen, setIsStoreReviewsModalOpen] = useState(false);
  const [storeReviewsWriteMode, setStoreReviewsWriteMode] = useState(false);
  const [storeRatingSummary, setStoreRatingSummary] = useState<StoreRatingSummary>({
    average: 0,
    count: 0,
    distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
    recommendationRate: 0
  });

  useEffect(() => {
    if (!store?.id) return;
    const unsubReviews = subscribeToStoreReviews(store.id, store.slug, (list) => {
      setStoreRatingSummary(calculateStoreRating(list));
    });
    return () => unsubReviews();
  }, [store?.id, store?.slug]);

  // Sincronizar ?mode=ai / ?format=ai en URL
  useEffect(() => {
    const modeParam = (searchParams.get('mode') || searchParams.get('format') || '').toLowerCase();
    if (modeParam === 'ai' || modeParam === 'agent') {
      setIsAgentModeOpen(true);
    }
  }, [searchParams]);

  // Registrar herramientas WebMCP (navigator.modelContext) para navegadores y asistentes autónomos
  useEffect(() => {
    if (!store || loadingStore) return;
    const unregister = registerCatalogWebMcpTools({
      store,
      products,
      promotions,
      cartItems,
      cartTotalCUP,
      cartTotalMLC,
      cartCount: count,
      addToCart,
      removeFromCart,
      openCheckoutReview: () => navigate('/Cart')
    });
    return unregister;
  }, [store, loadingStore, products, promotions, cartItems, cartTotalCUP, cartTotalMLC, count, addToCart, removeFromCart, navigate]);

  useEffect(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const refCode = urlParams.get('ref') || urlParams.get('aff');
      if (refCode) {
        const codeClean = refCode.toUpperCase().trim();
        localStorage.setItem('pati_referral_code', codeClean);
        setActiveReferralCode(codeClean);
      } else {
        const saved = localStorage.getItem('pati_referral_code');
        if (saved) setActiveReferralCode(saved);
      }
    } catch (e) {}
  }, []);

  // Product Comparison State
  const [comparisonList, setComparisonList] = useState<Product[]>([]);
  const [isComparisonOpen, setIsComparisonOpen] = useState(false);

  // Reviews Modal State
  const [reviewModalProduct, setReviewModalProduct] = useState<Product | null>(null);

  const handleToggleCompare = (product: Product) => {
    setComparisonList((prev) => {
      const exists = prev.some((p) => p.id === product.id);
      if (exists) {
        toast.info(`Removido "${product.name}" de la comparativa`);
        return prev.filter((p) => p.id !== product.id);
      }
      if (prev.length >= 3) {
        toast.error('¡Asere, solo puedes comparar hasta 3 productos a la vez!');
        return prev;
      }
      toast.success(`Añadido "${product.name}" a la comparativa (${prev.length + 1}/3)`);
      return [...prev, product];
    });
  };

  const handleRemoveCompare = (productId: string) => {
    setComparisonList((prev) => prev.filter((p) => p.id !== productId));
  };

  const handleClearCompare = () => {
    setComparisonList([]);
    setIsComparisonOpen(false);
    toast.info('Comparativa vaciada');
  };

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

  // Fetch store by slug (Estrategia Stale-While-Revalidate con respaldo offline instantáneo)
  useEffect(() => {
    if (!storeSlug) return;
    
    // 1. STALE: Carga instantánea desde caché local o tienda de prueba para respuesta en 0ms
    const rawCachedStore =
      getStoreFromOfflineCache(storeSlug) ||
      (isDemoOrTrialStore(storeSlug) && !isStoreDeleted(storeSlug) ? getDemoOrTrialStore(storeSlug) : null);
    const cachedStore = rawCachedStore ? normalizeOfficialDemoStore(rawCachedStore) : null;
    if (cachedStore) {
      setStore(cachedStore);
      setLoadingStore(false);

      // Pre-cargar productos y categorías del caché de esta tienda
      const cachedProds = getProductsFromOfflineCache(cachedStore.id);
      if (cachedProds && cachedProds.length > 0) {
        setProducts(cachedProds);
        setLoadingProducts(false);
      }
      const cachedCats = getCategoriesFromOfflineCache(cachedStore.id);
      if (cachedCats && cachedCats.length > 0) {
        setOfficialCategories(cachedCats);
      }
    } else {
      setLoadingStore(true);
    }

    // 2. REVALIDATE: Escuchar cambios en vivo desde Firestore / Red
    const q = query(collection(db, 'stores'), where('slug', '==', storeSlug), limit(1));
    const unsubscribe = onSnapshot(q, async (snapshot) => {
      if (!snapshot.empty) {
        const storeData = normalizeOfficialDemoStore({ id: snapshot.docs[0].id, ...snapshot.docs[0].data() } as Store);
        setStore(storeData);
        saveStoreToOfflineCache(storeSlug, storeData);
        if (storeData.id) saveStoreToOfflineCache(storeData.id, storeData);
        if (storeData.slug) saveStoreToOfflineCache(storeData.slug, storeData);
      } else {
        // Fallback 1: Si no coincide por slug, verificar si storeSlug es el ID directo del documento
        if (typeof navigator === 'undefined' || navigator.onLine) {
          try {
            const directDoc = await getDoc(doc(db, 'stores', storeSlug));
            if (directDoc.exists()) {
              const storeData = normalizeOfficialDemoStore({ id: directDoc.id, ...directDoc.data() } as Store);
              setStore(storeData);
              saveStoreToOfflineCache(storeSlug, storeData);
              if (storeData.slug) saveStoreToOfflineCache(storeData.slug, storeData);
              setLoadingStore(false);
              return;
            }
          } catch (_docErr) {}
        }

        // Fallback 2: Consultar al servidor Express /api/stores/:slug
        try {
          const sRes = await fetch(`/api/stores/${encodeURIComponent(storeSlug)}`);
          if (sRes.ok) {
            const rawServerStore = await sRes.json();
            const serverStore = rawServerStore ? normalizeOfficialDemoStore(rawServerStore) : rawServerStore;
            if (serverStore && serverStore.id) {
              setStore(serverStore);
              saveStoreToOfflineCache(storeSlug, serverStore);
              if (serverStore.slug) saveStoreToOfflineCache(serverStore.slug, serverStore);
              const cachedProds = getProductsFromOfflineCache(serverStore.id);
              if (cachedProds && cachedProds.length > 0) setProducts(cachedProds);
              const cachedCats = getCategoriesFromOfflineCache(serverStore.id);
              if (cachedCats && cachedCats.length > 0) setOfficialCategories(cachedCats);
              setLoadingStore(false);
              return;
            }
          }
        } catch (_sErr) {}

        // Fallback 3: Solo si corresponde oficialmente a la tienda demo (y no fue eliminada)
        if (cachedStore && !isStoreDeleted(cachedStore)) {
          // Mantener la tienda cargada de la caché
        } else {
          const fromCache = getStoreFromOfflineCache(storeSlug);
          const rawDemoStore = fromCache || (isDemoOrTrialStore(storeSlug) && !isStoreDeleted(storeSlug) ? getDemoOrTrialStore(storeSlug) : null);
          const demoStore = rawDemoStore ? normalizeOfficialDemoStore(rawDemoStore) : null;
          if (demoStore && !isStoreDeleted(demoStore)) {
            setStore(demoStore);
            saveStoreToOfflineCache(storeSlug, demoStore);
            const cachedProds = getProductsFromOfflineCache(demoStore.id);
            if (cachedProds && cachedProds.length > 0) setProducts(cachedProds);
            const cachedCats = getCategoriesFromOfflineCache(demoStore.id);
            if (cachedCats && cachedCats.length > 0) setOfficialCategories(cachedCats);
          } else {
            setStore(null);
          }
        }
      }
      setLoadingStore(false);
    }, async (_err) => {
      // Si falla Firestore (por conexión o reglas), consultar servidor o caché
      try {
        const sRes = await fetch(`/api/stores/${encodeURIComponent(storeSlug)}`);
        if (sRes.ok) {
          const rawServerStore = await sRes.json();
          const serverStore = rawServerStore ? normalizeOfficialDemoStore(rawServerStore) : rawServerStore;
          if (serverStore && serverStore.id && !isStoreDeleted(serverStore)) {
            setStore(serverStore);
            saveStoreToOfflineCache(storeSlug, serverStore);
            if (serverStore.slug) saveStoreToOfflineCache(serverStore.slug, serverStore);
            const cachedProds = getProductsFromOfflineCache(serverStore.id);
            if (cachedProds && cachedProds.length > 0) setProducts(cachedProds);
            const cachedCats = getCategoriesFromOfflineCache(serverStore.id);
            if (cachedCats && cachedCats.length > 0) setOfficialCategories(cachedCats);
            setLoadingStore(false);
            return;
          }
        }
      } catch (_sErr) {}

      const fromCache = getStoreFromOfflineCache(storeSlug);
      const rawFallbackStore = fromCache || (isDemoOrTrialStore(storeSlug) && !isStoreDeleted(storeSlug) ? getDemoOrTrialStore(storeSlug) : null);
      const fallbackStore = rawFallbackStore ? normalizeOfficialDemoStore(rawFallbackStore) : null;
      if (fallbackStore && !isStoreDeleted(fallbackStore)) {
        setStore(fallbackStore);
        const cachedProds = getProductsFromOfflineCache(fallbackStore.id);
        if (cachedProds && cachedProds.length > 0) setProducts(cachedProds);
        const cachedCats = getCategoriesFromOfflineCache(fallbackStore.id);
        if (cachedCats && cachedCats.length > 0) setOfficialCategories(cachedCats);
      } else {
        setStore(null);
      }
      setLoadingStore(false);
    });

    return () => unsubscribe();
  }, [storeSlug]);

  // Fetch products and categories for this store (Estrategia Stale-While-Revalidate)
  useEffect(() => {
    if (!store?.id) return;

    // 1. STALE: Si tenemos productos en caché y la lista en memoria está vacía, presentarlos de inmediato
    const cachedProds = getProductsFromOfflineCache(store.id);
    if (cachedProds && cachedProds.length > 0 && products.length === 0) {
      setProducts(cachedProds);
      setLoadingProducts(false);
    }

    const cachedCats = getCategoriesFromOfflineCache(store.id);
    if (cachedCats && cachedCats.length > 0 && officialCategories.length === 0) {
      setOfficialCategories(cachedCats);
    }

    // 2. REVALIDATE: Obtener la versión más fresca desde la red (sin requerir índice compuesto)
    const qProducts = query(
      collection(db, 'products'),
      where('storeId', '==', store.id)
    );

    const unsubscribeProducts = onSnapshot(qProducts, async (snapshot) => {
      if (!snapshot.empty) {
        const productsData = snapshot.docs
          .map(doc => ({
            id: doc.id,
            ...doc.data()
          })) as Product[];
        
        const activeProducts = deduplicateProducts(
          normalizeOfficialDemoCatalogProducts(
            productsData.filter(p => p.active !== false),
            store.id
          )
            .map(p => sanitizeDemoProductData(p))
            .sort((a, b) => {
              const tA = (a.createdAt as any)?.toMillis?.() || (a.createdAt ? new Date(a.createdAt as any).getTime() : 0);
              const tB = (b.createdAt as any)?.toMillis?.() || (b.createdAt ? new Date(b.createdAt as any).getTime() : 0);
              return tB - tA;
            })
        );

        setProducts(activeProducts);
        saveProductsToOfflineCache(store.id, activeProducts);
        precacheCatalogAssets(
          activeProducts, 
          store.logo || store.settings?.logo,
          (store.storeImage || store.settings?.storeImage) || undefined,
          store.slug
        );
      } else {
        // Consultar productos del servidor
        try {
          const pRes = await fetch(`/api/stores/${encodeURIComponent(store.id)}/products`);
          if (pRes.ok) {
            const sProds = await pRes.json();
            if (Array.isArray(sProds) && sProds.length > 0) {
              const cleanProds = deduplicateProducts(
                normalizeOfficialDemoCatalogProducts(sProds, store.id).map((p: Product) => sanitizeDemoProductData(p))
              );
              setProducts(cleanProds);
              saveProductsToOfflineCache(store.id, cleanProds);
              setLoadingProducts(false);
              return;
            }
          }
        } catch (_pErr) {}

        const cachedProdsFallback = deduplicateProducts(
          normalizeOfficialDemoCatalogProducts(getProductsFromOfflineCache(store.id), store.id).map(p => sanitizeDemoProductData(p))
        );
        if (cachedProdsFallback && cachedProdsFallback.length > 0) {
          setProducts(cachedProdsFallback);
        }
      }
      setLoadingProducts(false);
    }, async (_error) => {
      try {
        const pRes = await fetch(`/api/stores/${encodeURIComponent(store.id)}/products`);
        if (pRes.ok) {
          const sProds = await pRes.json();
          if (Array.isArray(sProds) && sProds.length > 0) {
            const cleanProds = deduplicateProducts(
              normalizeOfficialDemoCatalogProducts(sProds, store.id).map((p: Product) => sanitizeDemoProductData(p))
            );
            setProducts(cleanProds);
            saveProductsToOfflineCache(store.id, cleanProds);
            setLoadingProducts(false);
            return;
          }
        }
      } catch (_pErr) {}

      const cachedProdsFallback = deduplicateProducts(
        normalizeOfficialDemoCatalogProducts(getProductsFromOfflineCache(store.id), store.id).map(p => sanitizeDemoProductData(p))
      );
      setProducts(cachedProdsFallback);
      setLoadingProducts(false);
    });

    const qCats = query(
      collection(db, 'categories'), 
      where('storeId', '==', store.id),
      orderBy('name', 'asc')
    );
    const unsubscribeCats = onSnapshot(qCats, async (snapshot) => {
      if (!snapshot.empty) {
        const catsData = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as Category[];
        setOfficialCategories(catsData);
        saveCategoriesToOfflineCache(store.id, catsData);
      } else {
        try {
          const cRes = await fetch(`/api/stores/${encodeURIComponent(store.id)}/categories`);
          if (cRes.ok) {
            const sCats = await cRes.json();
            if (Array.isArray(sCats) && sCats.length > 0) {
              setOfficialCategories(sCats);
              saveCategoriesToOfflineCache(store.id, sCats);
              return;
            }
          }
        } catch (_cErr) {}

        const cachedCatsFallback = getCategoriesFromOfflineCache(store.id);
        if (cachedCatsFallback && cachedCatsFallback.length > 0) {
          setOfficialCategories(cachedCatsFallback);
        }
      }
    }, async (_err) => {
      try {
        const cRes = await fetch(`/api/stores/${encodeURIComponent(store.id)}/categories`);
        if (cRes.ok) {
          const sCats = await cRes.json();
          if (Array.isArray(sCats) && sCats.length > 0) {
            setOfficialCategories(sCats);
            saveCategoriesToOfflineCache(store.id, sCats);
            return;
          }
        }
      } catch (_cErr) {}

      const cachedCatsFallback = getCategoriesFromOfflineCache(store.id);
      setOfficialCategories(cachedCatsFallback);
    });

    const qPromos = query(
      collection(db, 'promotions'),
      where('storeId', '==', store.id)
    );
    const unsubscribePromos = onSnapshot(qPromos, (snapshot) => {
      const list = snapshot.docs.map(d => ({
        id: d.id,
        ...d.data()
      })) as Promotion[];
      setPromotions(list);
    }, (_err) => {});

    const handleLocalProductsChanged = (e: any) => {
      if (e.detail?.storeId === store.id && e.detail?.products) {
        setProducts(e.detail.products);
        setLoadingProducts(false);
      }
    };
    window.addEventListener('pati_products_changed', handleLocalProductsChanged);

    return () => {
      window.removeEventListener('pati_products_changed', handleLocalProductsChanged);
      unsubscribeProducts();
      unsubscribeCats();
      unsubscribePromos();
    };
  }, [store?.id, storeSlug]);

  const handlePrecacheOffline = () => {
    if (products.length === 0) {
      toast.error('No hay productos para precargar');
      return;
    }
    if (store) {
      saveStoreToOfflineCache(store.slug, store);
      saveStoreToOfflineCache(store.id, store);
      saveProductsToOfflineCache(store.id, products);
      if (officialCategories.length > 0) {
        saveCategoriesToOfflineCache(store.id, officialCategories);
      }
    }
    precacheCatalogAssets(
      products, 
      store?.logo || store?.settings?.logo,
      (store?.storeImage || store?.settings?.storeImage) || undefined,
      store?.slug
    );
    toast.success('¡Catálogo guardado en tu dispositivo!', {
      description: `${products.length} productos e imágenes listos para consultar y comprar sin conexión.`,
      icon: '⚡'
    });
  };

  const categories = officialCategories.length > 0 
    ? Array.from(new Set(officialCategories.map(c => c.name)))
    : Array.from(new Set(products.map(p => {
        const cat = p.category || 'Sin Categoría';
        return cat.charAt(0).toUpperCase() + cat.slice(1).toLowerCase();
      })));

  const maxPrice = products.length > 0 ? Math.max(...products.map(p => p.price)) : 50000;

  const filteredProducts = useMemo(() => {
    const hasSearch = Boolean(search && search.trim().length > 0);
    const listWithScores: { product: Product; score: number; isPrimary: boolean; isDescriptionOnly: boolean }[] = [];

    for (const p of products) {
      let score = 100;
      let isPrimary = true;
      let isDescriptionOnly = false;

      if (hasSearch) {
        const fuzzyResult = scoreProductFuzzy(p, search);
        if (!fuzzyResult) continue; // Descartar si no coincide difusamente
        score = fuzzyResult.score;
        isPrimary =
          fuzzyResult.matchedField === 'name' ||
          fuzzyResult.matchedField === 'category' ||
          fuzzyResult.matchedField === 'packaging';
        isDescriptionOnly = fuzzyResult.matchedField === 'description';
      }

      // Si no hay búsqueda o si el producto coincide con la categoría seleccionada
      const matchesCategory = !selectedCategory ||
        hasSearch ||
        (p.category && normalizeSearchText(p.category) === normalizeSearchText(selectedCategory));

      if (!matchesCategory) continue;

      const matchesPrice = hasSearch || ((p.price || 0) >= priceRange[0] && (p.price || 0) <= priceRange[1]);
      if (!matchesPrice) continue;

      const matchesStock = !onlyInStock || (p.stock || 0) > 0;
      if (!matchesStock) continue;

      listWithScores.push({ product: p, score, isPrimary, isDescriptionOnly });
    }

    const hasPrimaryMatch = hasSearch && listWithScores.some((item) => item.isPrimary);
    const filteredList = hasPrimaryMatch
      ? listWithScores.filter((item) => !item.isDescriptionOnly)
      : listWithScores;

    // Ordenamiento: si hay búsqueda activa y el usuario está en orden 'reciente', priorizar relevancia difusa
    if (hasSearch && sortBy === 'reciente') {
      filteredList.sort((a, b) => b.score - a.score);
    } else if (sortBy === 'precio-asc') {
      filteredList.sort((a, b) => a.product.price - b.product.price);
    } else if (sortBy === 'precio-desc') {
      filteredList.sort((a, b) => b.product.price - a.product.price);
    }

    return deduplicateProducts(filteredList.map((item) => item.product));
  }, [products, search, selectedCategory, priceRange, onlyInStock, sortBy]);

  const handleLogin = async () => {
    try {
      await loginWithGoogle();
      toast.success('Sesión iniciada');
    } catch (error) {
      toast.error('Error al iniciar sesión');
    }
  };

  const resetFilters = () => {
    setSearch('');
    setSelectedCategory(null);
    setPriceRange([0, maxPrice]);
    setOnlyInStock(false);
    setSortBy('reciente');
  };

  const siteOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const resolvedStoreSlug = store?.slug || storeSlug || store?.id || '';
  const resolvedStoreName = store?.name || store?.settings?.name || 'PaTí';

  const storeSchemaGraph = useMemo(() => {
    if (!store) return null;
    return buildStoreSchemaOrgGraph(store, products, siteOrigin, {
      promotions,
      ratingAverage: storeRatingSummary.average,
      ratingCount: storeRatingSummary.count,
      limitItems: 80
    });
  }, [store, products, siteOrigin, promotions, storeRatingSummary.average, storeRatingSummary.count]);

  const storeAlternateLinks = useMemo(() => {
    if (!store) return undefined;
    return [
      {
        type: 'text/markdown',
        href: `${siteOrigin}/api/ai/stores/${encodeURIComponent(resolvedStoreSlug)}?format=markdown`,
        title: `${resolvedStoreName} — Catálogo Markdown para IA`
      },
      {
        type: 'application/json',
        href: `${siteOrigin}/api/ai/stores/${encodeURIComponent(resolvedStoreSlug)}?format=json`,
        title: `${resolvedStoreName} — Feed JSON para Agentes`
      },
      {
        type: 'text/plain',
        href: `${siteOrigin}/llms.txt`,
        title: 'PaTí Plaza Digital — llms.txt'
      }
    ];
  }, [store, siteOrigin, resolvedStoreSlug, resolvedStoreName]);

  const storeLaunchStateEarly = store ? getStoreLaunchState(store) : 'launched';
  const isWaitingOwnerAuthOnDraft = Boolean(
    store && (storeLaunchStateEarly === 'draft' || storeLaunchStateEarly === 'paused') && authLoading
  );

  if (loadingStore || isWaitingOwnerAuthOnDraft) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-12 w-12 animate-spin text-primary" />
          <p className="font-bold text-muted-foreground uppercase tracking-widest text-xs">Ubicando tienda...</p>
        </div>
      </div>
    );
  }

  if (!store) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background text-foreground px-6 py-12 text-center">
        <div className="bg-primary/5 p-8 rounded-[2.5rem] border border-primary/10 max-w-md shadow-inner mb-6">
          <StoreIcon className="h-16 w-16 text-primary mx-auto mb-4" />
          <h2 className="text-2xl font-black tracking-tight mb-2 uppercase">Tienda no encontrada, asere</h2>
          <p className="text-muted-foreground font-medium text-sm">
            Esta tienda no existe o se ha mudado. ¡Pero no te preocupes! Puedes explorar nuestra tienda de prueba en vivo para ver cómo funciona el catálogo digital o volver a la plataforma.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center gap-3">
          <Button 
            size="lg"
            className="font-black px-8 h-12 rounded-2xl shadow-xl shadow-primary/20 hover:scale-105 transition-transform"
            render={<Link to={`/store/${TRIAL_STORE_SLUG}`} />}
            nativeButton={false}
          >
            <Sparkles className="h-4 w-4 mr-2" />
            Probar Tienda Demo en Vivo
          </Button>
          <Button 
            size="lg"
            variant="outline"
            className="font-black px-8 h-12 rounded-2xl"
            render={<Link to="/plaza" />}
            nativeButton={false}
          >
            Volver a la Plaza
          </Button>
        </div>
      </div>
    );
  }

  const isBodega = !store.slug || store.slug.includes('bodega') || (store.name || '').toLowerCase().includes('bodega') || Boolean(store.isTrial);

  const resolveStoreAsset = (val?: string | null, fallback: string = '') => {
    if (!val || typeof val !== 'string' || !val.trim() || val === '/icon.svg' || val === 'undefined' || val === 'null') {
      return fallback;
    }
    return val.trim();
  };

  const storeName = store.name || store.settings?.name || 'PaTí';
  const storeDesc = store.description || store.settings?.description || '';
  const storeLogo = resolveStoreAsset(store.logo || store.settings?.logo, isBodega ? '/bodega_criolla_logo.png' : '/assets/aistudio/logo_PaTi_7fc268d3.png');
  const storeBanner = resolveStoreAsset(store.banner || store.settings?.banner, isBodega ? '/bodega_criolla_banner.jpg' : 'https://images.unsplash.com/photo-1534723452868-45d110168457?w=1200&q=80');
  const storeImage = resolveStoreAsset(store.storeImage || store.settings?.storeImage, isBodega ? '/bodega_criolla_destacada.jpg' : '/assets/aistudio/logo_PaTi_7fc268d3.png');
  const s = {
    ...(store.settings || {}),
    name: storeName,
    description: storeDesc,
    logo: storeLogo,
    banner: storeBanner,
    storeImage: storeImage
  };
  const locationStr = formatLocation(store.location);
  const storeGeoSearchUrl = (() => {
    const params = new URLSearchParams();
    if (store.location?.province) params.set('province', store.location.province);
    if (store.location?.municipality) params.set('municipality', store.location.municipality);
    if (search.trim()) {
      params.set('q', search.trim());
      params.set('target', 'products');
    }
    const qs = params.toString();
    return qs ? `/plaza?${qs}` : '/plaza';
  })();
  const storeGeoZoneUrl = (() => {
    const params = new URLSearchParams();
    if (store.location?.province) params.set('province', store.location.province);
    if (store.location?.municipality) params.set('municipality', store.location.municipality);
    const qs = params.toString();
    return qs ? `/plaza?${qs}` : '/plaza';
  })();
  const fallbackMarketplaceLabel = store.location?.municipality
    ? `Buscar en otros mercados de ${store.location.municipality}`
    : store.location?.province
      ? `Buscar en mercados de ${store.location.province}`
      : 'Buscar en toda la Plaza PaTí';
  const singleProduct = filteredProducts.length === 1 ? filteredProducts[0] : null;
  const isStoreOwner = Boolean(
    isAdmin ||
    isPlatformOwner ||
    (user && !(user as any).isAnonymous && Boolean(user.uid) && Boolean(store?.ownerId) && user.uid === store?.ownerId)
  );
  const storeLaunchState = getStoreLaunchState(store);

  if ((storeLaunchState === 'draft' || storeLaunchState === 'paused') && !isStoreOwner) {
    const rawWa = s.socialLinks?.whatsapp || s.whatsappNumber || store.ownerPhone || '';
    const cleanWa = rawWa.replace(/\D/g, '');
    const normalizedWa = cleanWa ? (cleanWa.startsWith('53') || cleanWa.length > 10 ? cleanWa : `53${cleanWa}`) : '';
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background text-foreground px-6 py-12 text-center">
        <SEO
          title={`${storeName} — ${storeLaunchState === 'draft' ? 'En Preparación' : 'Pausada'} | PaTí`}
          description={`${storeName} está preparando su catálogo en PaTí Plaza Digital.`}
          image={storeLogo}
          type="website"
        />
        <div className="bg-amber-500/5 p-8 sm:p-10 rounded-[2.5rem] border border-amber-500/25 max-w-lg shadow-sm mb-6 space-y-4">
          <div className="h-20 w-20 mx-auto rounded-3xl bg-white dark:bg-slate-900 border border-border p-2 shadow-md flex items-center justify-center overflow-hidden">
            <img
              src={getProxyImageUrl(storeLogo)}
              alt={storeName}
              className="h-full w-full object-contain"
              referrerPolicy="no-referrer"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = '/assets/aistudio/logo_PaTi_7fc268d3.png';
              }}
            />
          </div>
          <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-black uppercase text-[10px] tracking-wider px-3 py-1">
            <Lock className="h-3 w-3 mr-1.5 inline" />
            {storeLaunchState === 'draft' ? 'Tienda en Preparación · Próximamente' : 'Tienda Pausada Temporalmente'}
          </Badge>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground">{storeName}</h1>
          {locationStr && (
            <p className="text-xs font-bold text-muted-foreground flex items-center justify-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-amber-500 shrink-0" />
              <span>{locationStr}</span>
            </p>
          )}
          <p className="text-sm text-muted-foreground leading-relaxed">
            {storeLaunchState === 'draft'
              ? 'El administrador de este negocio está cargando sus productos, configurando precios, pagos y entregas antes de salir oficialmente al mercado.'
              : 'Esta tienda fue pausada temporalmente por su administrador para actualizar su catálogo o tarifas.'}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center gap-3">
          {normalizedWa && (
            <a
              href={`https://wa.me/${normalizedWa}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 h-11 px-6 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider shadow-md"
            >
              <WhatsAppIcon className="h-4 w-4" />
              <span>Consultar por WhatsApp</span>
            </a>
          )}
          <Button
            size="lg"
            variant="outline"
            className="font-black px-8 h-11 rounded-2xl"
            render={<Link to="/plaza" />}
            nativeButton={false}
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Volver a la Plaza Central
          </Button>
        </div>
      </div>
    );
  }

  const effectiveStoreSlug = store.slug || storeSlug || store.id;
  const recentlyViewed = getRecentlyViewedProducts(store.id, products, undefined, 6);

  const handleCloseAgentMode = () => {
    setIsAgentModeOpen(false);
    if (searchParams.has('mode') || searchParams.has('format')) {
      const next = new URLSearchParams(searchParams);
      next.delete('mode');
      if (next.get('format') === 'ai' || next.get('format') === 'agent') {
        next.delete('format');
      }
      setSearchParams(next, { replace: true });
    }
  };

  return (
    <ResponsiveLayoutWrapper
      header={
        <>
          <SEO
            title={`${storeName} | PaTí Plaza Digital`}
            description={storeDesc || `Compra productos de calidad en ${storeName}. Entregas locales en ${locationStr || 'Cuba'}.`}
            image={storeBanner || storeLogo}
            type="website"
            schemaData={storeSchemaGraph}
            alternateLinks={storeAlternateLinks}
          />
          <div className="w-full max-w-7xl mx-auto flex h-16 sm:h-20 items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 lg:flex-initial">
            <Link 
              to="/plaza"
              className="h-9 sm:h-11 px-2.5 sm:px-3.5 flex items-center gap-1.5 rounded-2xl bg-muted/70 hover:bg-muted transition-all active:scale-95 text-foreground border border-border/70 shrink-0 shadow-xs"
              title="Volver a la Plaza Central de comercios de Cuba"
            >
              <ArrowLeft className="h-4 w-4 text-amber-500 shrink-0" />
              <span className="text-xs font-bold hidden sm:inline">Plaza Central</span>
              <span className="text-xs font-bold sm:hidden">Plaza</span>
            </Link>
            <Link to={`/store/${storeSlug}`} className="flex items-center gap-2 sm:gap-3 group min-w-0 flex-1 sm:max-w-[240px]">
              <div className="h-9 w-9 sm:h-11 sm:w-11 aspect-square p-1 bg-white dark:bg-slate-900 rounded-xl sm:rounded-2xl shadow-md border border-slate-200 dark:border-slate-800 group-hover:scale-105 transition-transform shrink-0 flex items-center justify-center overflow-hidden">
                <img 
                  src={getProxyImageUrl(storeLogo)} 
                  alt={storeName} 
                  className="h-full w-full object-contain select-none" 
                  referrerPolicy="no-referrer" 
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = '/bodega_criolla_logo.png';
                  }}
                />
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <span className="font-black text-xs sm:text-base tracking-tight leading-none group-hover:text-primary transition-colors truncate">{storeName}</span>
                <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                  <span className="text-[8px] sm:text-[10px] font-bold text-muted-foreground uppercase tracking-wider truncate" title={locationStr}>
                    {locationStr || 'Cuba'}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsStoreReviewsModalOpen(true);
                    }}
                    className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded-md bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 font-extrabold text-[9px] shrink-0 transition-colors"
                    title="Ver opiniones y reseñas de esta tienda"
                  >
                    <Star className="h-2.5 w-2.5 fill-amber-500 text-amber-500 shrink-0" />
                    <span>{storeRatingSummary.count > 0 ? storeRatingSummary.average.toFixed(1) : 'Nueva'}</span>
                  </button>
                </div>
              </div>
            </Link>
          </div>

          {/* HEADER AUTOCOMPLETE LIVE SEARCH */}
          <div className="hidden lg:flex flex-1 max-w-xs xl:max-w-md mx-4">
            <CatalogHeaderSearch
              products={products}
              searchQuery={search}
              onSearchChange={setSearch}
              onSelectCategory={(cat) => setSelectedCategory(cat)}
              geoLabel={locationStr || undefined}
              fallbackMarketplaceUrl={storeGeoSearchUrl}
              fallbackMarketplaceLabel={fallbackMarketplaceLabel}
              placeholder="Buscar producto o categoría..."
            />
          </div>
          
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <div className="hidden xl:inline-flex">
              <VpnStatusButton variant="header" />
            </div>

            <div className="hidden lg:inline-flex">
              <ThemeToggle />
            </div>

            {store && (
              <SellerChat 
                storeId={store.id} 
                storeName={store.name} 
                storeLogo={store.logo || store.settings?.logo} 
                whatsappNumber={store.settings?.whatsappNumber || store.ownerPhone}
                store={store}
              />
            )}

            {/* Menú de utilidades consolidado: PWA, catálogo offline, tour, guía de compra, vista IA y acciones móviles */}
            <StoreHeaderOptionsMenu
              storeName={store?.name}
              onPrecacheOffline={handlePrecacheOffline}
              onOpenWalkthrough={() => setIsWalkthroughOpen(true)}
              onOpenTour={() => {
                if (startCatalogTour) startCatalogTour();
              }}
              onOpenAgentMode={() => setIsAgentModeOpen(true)}
              adminUrl={isStoreOwner ? `/Dashboard?manageStoreId=${store?.id}` : undefined}
              showThemeToggle={true}
            />

            {/* Botón Administrar si es el propietario de la tienda (en lg+, en móvil vive en StoreHeaderOptionsMenu) */}
            {isStoreOwner && (
              <Button 
                variant="outline" 
                size="sm"
                className="hidden lg:inline-flex rounded-2xl h-10 gap-1.5 border-2 border-amber-300/60 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 font-black uppercase text-[10px] tracking-wider px-3 shadow-xs"
                render={<Link to={`/Dashboard?manageStoreId=${store?.id}`} />}
                nativeButton={false}
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                <span>Administrar</span>
              </Button>
            )}

            {/* Perfil de Usuario */}
            <UserProfileDialog />
          </div>
          </div>
        </>
      }
      subHeaderBanner={
        <>
          {isDataSaverEnabled && !isDataSaverDismissed && (
            <div className="bg-amber-500/10 border-b border-amber-500/30 px-3 sm:px-6 py-1.5 text-center flex items-center justify-between gap-2 text-amber-800 dark:text-amber-300 text-xs font-bold transition-all max-w-7xl mx-auto w-full">
              <div className="flex items-center gap-2 truncate">
                <Zap className="h-4 w-4 text-amber-500 animate-pulse shrink-0" />
                <span className="truncate">Modo Ahorro de Datos activo: imágenes optimizadas para economizar megas.</span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button 
                  type="button" 
                  onClick={openOfflineModal} 
                  className="underline text-[11px] hover:text-amber-950 dark:hover:text-white transition-colors"
                >
                  Ajustes
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsDataSaverDismissed(true);
                    try {
                      sessionStorage.setItem('pati_datasaver_banner_dismissed', 'true');
                    } catch {}
                  }}
                  className="p-1 rounded-md hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 transition-colors"
                  title="Cerrar aviso"
                  aria-label="Cerrar aviso de ahorro de datos"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {(isOffline || !isOnline) && !isOfflineBannerDismissed && (
            <div className="bg-amber-500/15 border-b border-amber-500/30 px-3 sm:px-6 py-2.5 text-center flex flex-col sm:flex-row items-center justify-between gap-2 text-amber-800 dark:text-amber-300 text-xs font-bold transition-all max-w-7xl mx-auto w-full">
              <div className="flex items-center gap-2 text-left">
                <WifiOff className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>Navegando con catálogo guardado localmente ({products.length} productos disponibles). Tu carrito se mantiene activo.</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={checkActualConnectivity}
                  className="text-[11px] underline hover:text-amber-950 dark:hover:text-white"
                >
                  Comprobar red
                </button>
                <Link 
                  to="/Cart" 
                  className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-black text-[11px] shadow-sm transition-colors flex items-center gap-1.5"
                >
                  <span>Ver Carrito ({count})</span>
                </Link>
                <button 
                  type="button" 
                  onClick={openOfflineModal} 
                  className="underline text-[11px] hover:text-amber-950 dark:hover:text-white"
                >
                  Ajustes de datos
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsOfflineBannerDismissed(true);
                    try {
                      sessionStorage.setItem('pati_offline_banner_dismissed', 'true');
                    } catch {}
                  }}
                  className="p-1 hover:bg-amber-500/20 rounded-md transition-colors ml-1"
                  title="Cerrar aviso"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {activeReferralCode && (
            <div className="bg-gradient-to-r from-amber-600 to-amber-700 text-white px-3 sm:px-6 py-2.5 text-center flex items-center justify-between shadow-md w-full max-w-full">
              <div className="flex items-center gap-2 max-w-7xl mx-auto w-full justify-between">
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider">
                  <Zap className="h-4 w-4 text-amber-300 animate-bounce" />
                  <span>🛍️ Atendido por Vendedor / Gestor Comercial: <strong className="underline text-amber-200">{activeReferralCode}</strong></span>
                </div>
                <button 
                  onClick={() => {
                    localStorage.removeItem('pati_referral_code');
                    setActiveReferralCode(null);
                    toast.info('Código de gestor removido de la sesión');
                  }}
                  className="text-[10px] font-bold uppercase underline text-amber-200 hover:text-white"
                >
                  Cambiar
                </button>
              </div>
            </div>
          )}
        </>
      }
      bottomDock={
        <div className="w-full max-w-lg mx-auto flex items-center justify-center gap-2 pointer-events-none">
          <div className="flex items-center gap-2 p-1.5 sm:p-2 rounded-full bg-background/90 dark:bg-slate-950/90 backdrop-blur-xl border border-border/80 shadow-2xl pointer-events-auto">
            {/* 1. WHATSAPP TIENDA */}
            <FloatingQuickContact store={store} docked />

            {/* Separador sutil */}
            <div className="h-5 w-px bg-border/60" />

            {/* 2. ASISTENTE PaTí */}
            <AIAssistant 
              docked
              position="bottom-center"
              products={products} 
              storeInfo={store} 
              isAdmin={isStoreOwner} 
            />
          </div>
        </div>
      }
    >
      <div className="flex-1 max-w-7xl mx-auto pt-6 sm:pt-8 px-3 sm:px-6 w-full max-w-full">
        {/* Barra de Vista Previa Privada para el Administrador antes del lanzamiento */}
        {store && (storeLaunchState === 'draft' || storeLaunchState === 'paused') && isStoreOwner && (
          <div className="mb-6 p-4 sm:p-5 rounded-3xl bg-amber-500/15 border-2 border-amber-500/40 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-sm">
            <div className="flex items-start gap-3 min-w-0">
              <div className="p-2.5 rounded-2xl bg-amber-500 text-slate-950 shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs sm:text-sm font-black uppercase tracking-wide text-amber-950 dark:text-amber-200">
                    Modo Vista Previa Privada · {storeLaunchState === 'draft' ? 'En Preparación' : 'Pausada'}
                  </span>
                  <Badge variant="outline" className="text-[10px] font-bold border-amber-600/40 text-amber-900 dark:text-amber-200">
                    Oculta al público
                  </Badge>
                </div>
                <p className="text-xs text-amber-900/90 dark:text-amber-200/90 leading-relaxed">
                  Solo tú puedes ver este catálogo ahora mismo. Sube tus productos, revisa precios y entregas, y pulsa lanzar cuando decidas salir al mercado.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => navigate(`/Dashboard?manageStoreId=${encodeURIComponent(store.id)}`)}
                className="h-9 px-3.5 rounded-xl text-xs font-bold border-amber-600/35 bg-background/80"
              >
                <LayoutDashboard className="w-3.5 h-3.5 mr-1.5" />
                Ir al Panel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isLaunchingStorefront}
                onClick={async () => {
                  setIsLaunchingStorefront(true);
                  try {
                    const updated = await updateStoreMarketVisibility({ store, action: 'launch' });
                    setStore(updated);
                    toast.success(`¡"${updated.name}" ya salió al mercado! Ahora todos los compradores pueden verla y hacer pedidos.`);
                  } catch (err: any) {
                    toast.error(err?.message || 'No se pudo lanzar la tienda.');
                  } finally {
                    setIsLaunchingStorefront(false);
                  }
                }}
                className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider gap-1.5 shadow-md"
              >
                {isLaunchingStorefront ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Rocket className="w-3.5 h-3.5" />
                )}
                <span>{isLaunchingStorefront ? 'Publicando...' : 'Lanzar al Mercado'}</span>
              </Button>
            </div>
          </div>
        )}

        {/* Banner de Suspensión Temporal / Mediación */}
        {store && store.status === 'suspended' && (
          <div className="mb-8 p-5 sm:p-6 rounded-3xl bg-amber-500/10 border-2 border-amber-500/30 text-amber-950 dark:text-amber-200 shadow-sm animate-in fade-in">
            <div className="flex items-start gap-4">
              <div className="p-3 bg-amber-500/20 text-amber-600 dark:text-amber-400 rounded-2xl shrink-0">
                <AlertTriangle className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base sm:text-lg font-black text-amber-900 dark:text-amber-300">
                  Comercio Temporalmente Pausado en Proceso de Mediación
                </h3>
                <p className="text-xs sm:text-sm text-amber-800 dark:text-amber-200/90 leading-relaxed font-medium">
                  Esta tienda se encuentra pausada temporalmente por la administración de PaTí mientras se formaliza la solución o acuerdo entre las partes. La recepción de pedidos está en pausa.
                </p>
                {store.suspensionReason && (
                  <p className="text-xs text-amber-700 dark:text-amber-300 font-bold mt-2 bg-amber-500/15 p-2 rounded-xl">
                    Nota de mediación: {store.suspensionReason}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Banner de Tienda Inhabilitada */}
        {store && store.status === 'disabled' && (
          <div className="mb-8 p-5 sm:p-6 rounded-3xl bg-rose-500/10 border-2 border-rose-500/30 text-rose-950 dark:text-rose-200 shadow-sm animate-in fade-in">
            <div className="flex items-start gap-4">
              <div className="p-3 bg-rose-500/20 text-rose-600 dark:text-rose-400 rounded-2xl shrink-0">
                <Ban className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base sm:text-lg font-black text-rose-900 dark:text-rose-300">
                  Tienda Inhabilitada
                </h3>
                <p className="text-xs sm:text-sm text-rose-800 dark:text-rose-200/90 leading-relaxed font-medium">
                  Este comercio ha sido inhabilitado por la plataforma. Para más información contacta a la administración de PaTí.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Banner de Tienda de Prueba con Acciones para Crear y Sembrar Productos (Solo Propietario/Admin) */}
        {store && store.isTrial && isStoreOwner && (
          <TrialStoreCatalogBanner
            store={store}
            productCount={products.length}
            onProductCreated={(newProd) => {
              setProducts((prev) => deduplicateProducts([newProd, ...prev]));
              if (newProd.category && !officialCategories.some((c) => c.name.toLowerCase() === newProd.category.toLowerCase())) {
                setOfficialCategories((prev) => [
                  ...prev,
                  {
                    id: `cat-${Date.now()}`,
                    storeId: store.id,
                    name: newProd.category,
                    description: newProd.category,
                    createdAt: Date.now(),
                  },
                ]);
              }
            }}
            onCatalogSeeded={(seededProds) => {
              setProducts(seededProds);
              const cachedCats = getCategoriesFromOfflineCache(store.id);
              if (cachedCats && cachedCats.length > 0) {
                setOfficialCategories(cachedCats);
              }
            }}
          />
        )}

        {/* Banner de Tienda Elegante y Proporcional */}
        <div className="relative mb-8 sm:mb-10 rounded-3xl sm:rounded-[2.5rem] overflow-hidden bg-slate-900 border border-border shadow-xl group">
          {/* Imagen de fondo panorámica */}
          <div className="absolute inset-0">
            <img 
              src={getProxyImageUrl(storeBanner)} 
              alt={storeName} 
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-1000" 
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = '/bodega_criolla_banner.jpg';
              }}
            />
            {/* Scrim degradado para legibilidad perfecta */}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/75 to-black/35 backdrop-blur-[1px]" />
          </div>

          <div className="relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-6 p-6 sm:p-8 md:p-10 min-h-[220px] sm:min-h-[260px]">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 sm:gap-6 text-white max-w-3xl">
              {/* Logo / Avatar de la tienda */}
              <div className="h-20 w-20 sm:h-24 sm:w-24 aspect-square p-2 bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl shadow-2xl border-2 border-white/20 shrink-0 overflow-hidden flex items-center justify-center">
                <img 
                  src={getProxyImageUrl(storeLogo)} 
                  alt={storeName} 
                  className="h-full w-full object-contain rounded-xl select-none" 
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = '/bodega_criolla_logo.png';
                  }}
                />
              </div>

              {/* Título y detalles informativos */}
              <div className="flex flex-col">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  {Boolean(store.isVerified) && !store.isTrial && !isDemoOrTrialStore(store.id) && (
                    <Badge className="bg-amber-500/90 hover:bg-amber-500 text-slate-950 border-none px-3 py-0.5 text-[10px] font-black tracking-wider uppercase rounded-full shadow-sm">
                      Tienda Local Oficial
                    </Badge>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsStoreReviewsModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-black/50 hover:bg-black/70 backdrop-blur-md border border-amber-400/30 text-amber-300 hover:text-white transition-all text-[11px] font-black shadow-sm cursor-pointer active:scale-95"
                    title="Ver calificaciones de clientes o dejar una opinión"
                  >
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400 shrink-0" />
                    {storeRatingSummary.count > 0 ? (
                      <>
                        <span>{storeRatingSummary.average.toFixed(1)}</span>
                        <span className="text-white/80 font-normal">({storeRatingSummary.count} {storeRatingSummary.count === 1 ? 'opinión' : 'opiniones'})</span>
                        <span className="text-amber-300 font-bold ml-1 hover:underline">★ Ver reseñas</span>
                      </>
                    ) : (
                      <>
                        <span className="text-white/85 font-semibold">Sin reseñas aún</span>
                        <span className="text-amber-300 font-bold ml-1 hover:underline">★ Opinar</span>
                      </>
                    )}
                  </button>
                  {store.location && (
                    <Link
                      to={storeGeoZoneUrl}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-200 hover:text-white font-medium px-2.5 py-0.5 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-sm transition-colors"
                      title="Ver otros mercados locales en esta zona"
                    >
                      <MapPin className="h-3 w-3 text-amber-400 shrink-0" />
                      <span>{locationStr}</span>
                    </Link>
                  )}
                </div>

                <h1 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight text-white leading-tight mb-2">
                  {storeName}
                </h1>

                {storeDesc && storeDesc.trim() ? (
                  <p className="text-slate-200 text-sm sm:text-base font-normal max-w-xl line-clamp-2 leading-relaxed">
                    {storeDesc}
                  </p>
                ) : (
                  <p className="text-slate-300 text-sm sm:text-base font-normal max-w-xl line-clamp-2 leading-relaxed">
                    Catálogo oficial con entregas rápidas y precios transparentes por producto.
                  </p>
                )}

                {s.homeDeliveryPlaces && s.homeDeliveryPlaces.trim() && (
                  <p className="text-[11px] text-emerald-300/90 font-semibold mt-1.5 flex items-center gap-1.5">
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span>Entregas locales: {s.homeDeliveryPlaces}</span>
                  </p>
                )}

                {/* Redes Sociales y Enlaces Directos de la Tienda */}
                {(s.socialLinks?.facebook || s.socialLinks?.instagram || s.socialLinks?.whatsapp || s.whatsappNumber) && (
                  <div className="flex flex-wrap items-center gap-2 mt-3">
                    {s.socialLinks?.facebook && (
                      <a
                        href={s.socialLinks.facebook.startsWith('http') ? s.socialLinks.facebook : `https://facebook.com/${s.socialLinks.facebook}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1 rounded-xl bg-white/10 hover:bg-blue-600/80 text-white text-[10px] font-bold transition-colors border border-white/15"
                      >
                        Facebook
                      </a>
                    )}
                    {s.socialLinks?.instagram && (
                      <a
                        href={s.socialLinks.instagram.startsWith('http') ? s.socialLinks.instagram : `https://instagram.com/${s.socialLinks.instagram.replace('@', '')}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1 rounded-xl bg-white/10 hover:bg-pink-600/80 text-white text-[10px] font-bold transition-colors border border-white/15"
                      >
                        Instagram
                      </a>
                    )}
                    {(s.socialLinks?.whatsapp || s.whatsappNumber) && (() => {
                      const rawWa = s.socialLinks?.whatsapp || s.whatsappNumber || '';
                      const cleanWa = rawWa.replace(/\D/g, '');
                      const normalizedWa = cleanWa.startsWith('53') || cleanWa.length > 10 ? cleanWa : `53${cleanWa}`;
                      const isDemoWa = isDemoWhatsAppNumberOrStore(normalizedWa, store);
                      return (
                      <a
                        href={`https://wa.me/${normalizedWa}`}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => {
                          if (isDemoWa) {
                            e.preventDefault();
                            openWhatsAppOrDemoSimulator({
                              phone: normalizedWa,
                              message: `Hola ${storeName}, vengo del catálogo PaTí y quiero consultar sobre productos y precios por mayor.`,
                              store,
                              storeName,
                              kind: 'inquiry',
                            });
                          }
                        }}
                        className="px-2.5 py-1 rounded-xl bg-emerald-500/20 hover:bg-emerald-600 text-emerald-200 hover:text-white text-[10px] font-bold transition-colors border border-emerald-400/30 flex items-center gap-1"
                      >
                        <WhatsAppIcon className="h-3 w-3" />
                        <span>{isDemoWa ? 'WhatsApp Demo' : 'WhatsApp'}</span>
                      </a>
                      );
                    })()}
                  </div>
                )}
              </div>
            </div>

            {/* Imagen Destacada & Distintivos de confianza */}
            <div className="flex items-center gap-3 shrink-0 flex-wrap">
              {storeImage && (
                <div className="flex items-center gap-2.5 p-1.5 pr-3 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 text-white shadow-lg group-hover:border-white/40 transition-colors">
                  <div className="h-12 w-16 sm:h-14 sm:w-20 rounded-xl overflow-hidden bg-slate-800 shrink-0 border border-white/20">
                    <img 
                      src={getProxyImageUrl(storeImage)} 
                      alt="Imagen destacada de la tienda" 
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = '/bodega_criolla_destacada.jpg';
                      }}
                    />
                  </div>
                  <div className="flex flex-col">
                    {store.featured && !store.isTrial && (
                      <span className="text-[10px] uppercase tracking-wider font-extrabold text-amber-300">Destacada</span>
                    )}
                    <span className="text-xs font-black text-white">Comercio Local</span>
                  </div>
                </div>
              )}
              {Boolean(store.isVerified) && !store.isTrial && !isDemoOrTrialStore(store.id) && (
                <div className="hidden lg:flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white/10 backdrop-blur-md border border-white/10 text-white text-xs font-bold">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  <span>Comercio Verificado</span>
                </div>
              )}
              <div className="hidden lg:flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white/10 backdrop-blur-md border border-white/10 text-white text-xs font-bold">
                <StoreIcon className="h-4 w-4 text-amber-400" />
                <span>{products.length} Productos</span>
              </div>
              <Link
                to="/patiplus"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-2xl pati-gold-shine bg-gradient-to-r from-amber-300/95 via-yellow-400/95 to-amber-500/95 hover:from-amber-200 hover:to-amber-400 text-slate-950 border border-amber-200 shadow-[0_0_18px_rgba(251,191,36,0.45)] text-[11px] font-black transition-all hover:scale-105"
                title="Comercio impulsado por tecnología PaTí+ para negocios"
              >
                <PaTiPlusCoin size={22} className="w-5.5 h-5.5 shrink-0" />
                <span>Impulsada por <span className="font-black">PLUS</span></span>
              </Link>
            </div>
          </div>
        </div>

        {/* PROMOTIONS SHOWCASE BANNER */}
        {(() => {
          const activePromos = promotions.filter(isPromotionActive);
          if (activePromos.length === 0) return null;

          return (
            <div className="mb-10 p-6 rounded-[2.5rem] bg-gradient-to-r from-amber-500/15 via-rose-500/10 to-primary/15 border-2 border-amber-500/30 shadow-lg relative overflow-hidden">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
                <div className="flex items-center gap-3.5">
                  <div className="h-12 w-12 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center font-black shadow-md shrink-0 animate-bounce">
                    <Sparkles className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-950">
                        🔥 Ofertas Especiales Activas
                      </span>
                      <span className="text-xs font-bold text-muted-foreground hidden sm:inline">
                        • Aplicación Automática en Catálogo y Carrito
                      </span>
                    </div>
                    <h2 className="text-lg md:text-xl font-black text-foreground uppercase tracking-tight mt-0.5">
                      ¡Aprovecha nuestras promociones por tiempo limitado!
                    </h2>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activePromos.map(promo => (
                    <Badge 
                      key={promo.id} 
                      className={cn(
                        "px-3 py-1.5 rounded-xl font-black text-xs uppercase tracking-wider shadow-sm border-none flex items-center gap-1.5",
                        promo.badgeColor === 'rose' ? "bg-rose-500 text-white" :
                        promo.badgeColor === 'emerald' ? "bg-emerald-500 text-white" :
                        promo.badgeColor === 'cyan' ? "bg-cyan-500 text-slate-950" :
                        promo.badgeColor === 'indigo' ? "bg-indigo-500 text-white" :
                        "bg-amber-500 text-slate-950"
                      )}
                    >
                      {promo.type === 'flash_sale' && <Zap className="h-3.5 w-3.5" />}
                      {promo.type === '2x1' && <Gift className="h-3.5 w-3.5" />}
                      {promo.type === '3x2' && <Sparkles className="h-3.5 w-3.5" />}
                      {(promo.type === 'percentage' || promo.type === 'fixed_discount') && <Tag className="h-3.5 w-3.5" />}
                      <span>{promo.bannerText || promo.name}</span>
                    </Badge>
                  ))}
                </div>
              </div>
            </div>
          );
        })()}

        <div className="flex flex-col gap-6 mb-10">
          <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
            <div id="tour-catalog-search" className="w-full md:max-w-md">
              <CatalogHeaderSearch
                products={products}
                searchQuery={search}
                onSearchChange={setSearch}
                onSelectCategory={(cat) => setSelectedCategory(cat)}
                geoLabel={locationStr || undefined}
                fallbackMarketplaceUrl={storeGeoSearchUrl}
                fallbackMarketplaceLabel={fallbackMarketplaceLabel}
                placeholder="¿Qué estás buscando hoy? (ej. Saco de Cebolla, Cristal)..."
              />
            </div>
            
            <div className="flex items-center gap-2 w-full md:w-auto">
              <Select value={sortBy} onValueChange={(v: any) => setSortBy(v)}>
                <SelectTrigger className="flex-1 sm:w-[180px] sm:flex-initial h-12 bg-white dark:bg-slate-900 rounded-2xl border-slate-200 dark:border-slate-800">
                  <SelectValue placeholder="Ordenar por" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="reciente">Más recientes</SelectItem>
                  <SelectItem value="precio-asc">Precio: Menor a Mayor</SelectItem>
                  <SelectItem value="precio-desc">Precio: Mayor a Menor</SelectItem>
                </SelectContent>
              </Select>

              <Sheet>
                <SheetTrigger render={
                  <Button variant="outline" className="h-12 gap-2 bg-white dark:bg-slate-900 rounded-2xl border-slate-200 dark:border-slate-800 hover:bg-slate-50" nativeButton={false} />
                }>
                  <Filter className="h-4 w-4" />
                  <span className="hidden sm:inline">Filtros</span>
                </SheetTrigger>
                <SheetContent className="rounded-l-3xl">
                  <SheetHeader>
                    <SheetTitle className="text-2xl font-black">Filtros Avanzados</SheetTitle>
                    <SheetDescription>
                      Personaliza tu búsqueda en {s.name}.
                    </SheetDescription>
                  </SheetHeader>
                  
                  <div className="py-8 space-y-10">
                    <div className="space-y-6">
                      <div className="flex justify-between items-center">
                        <Label className="text-lg font-bold">Rango de Precio</Label>
                        <Badge variant="outline" className="font-mono">
                          {priceRange[0]} - {priceRange[1]}
                        </Badge>
                      </div>
                      <Slider
                        defaultValue={[0, 50000]}
                        max={50000}
                        step={10}
                        value={priceRange}
                        onValueChange={(value) => setPriceRange(value as [number, number])}
                        className="py-4"
                      />
                    </div>

                    <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800">
                      <div className="space-y-0.5">
                        <Label htmlFor="stock" className="text-base font-bold cursor-pointer">Solo en Stock</Label>
                        <p className="text-xs text-slate-500">Ocultar productos agotados</p>
                      </div>
                      <Checkbox 
                        id="stock" 
                        checked={onlyInStock}
                        onCheckedChange={(checked) => setOnlyInStock(checked as boolean)}
                        className="h-6 w-6 rounded-lg"
                      />
                    </div>

                    <Button 
                      variant="outline" 
                      className="w-full h-12 rounded-2xl font-bold border-slate-200" 
                      onClick={resetFilters}
                    >
                      Limpiar Filtros
                    </Button>
                  </div>
                </SheetContent>
              </Sheet>
            </div>
          </div>
          
          <div id="tour-catalog-categories" className="relative md:sticky md:top-20 z-30 md:z-40 px-1 sm:px-4 py-2 bg-background/95 backdrop-blur-sm border-y mb-2 overflow-x-clip">
            <div className="relative max-w-full group">
              <div className="flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap gap-2 justify-start pb-1 pt-1 px-1 sm:px-4">
                <Button 
                  variant={selectedCategory === null ? "default" : "outline"} 
                  onClick={() => setSelectedCategory(null)}
                  className={cn(
                    "rounded-full px-5 sm:px-6 h-9 sm:h-10 font-bold transition-all duration-300 shrink-0 whitespace-nowrap uppercase text-[10px] tracking-widest",
                    selectedCategory === null 
                      ? "bg-primary text-white shadow-lg shadow-primary/20" 
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-primary/40"
                  )}
                >
                  ✨ Todos
                </Button>
                {categories.map(cat => (
                   <Button 
                    key={cat}
                    variant={selectedCategory === cat ? "default" : "outline"} 
                    onClick={() => setSelectedCategory(cat)}
                    className={cn(
                      "rounded-full px-5 sm:px-6 h-9 sm:h-10 font-bold transition-all duration-300 shrink-0 whitespace-nowrap uppercase text-[10px] tracking-widest",
                      selectedCategory === cat 
                        ? "bg-primary text-white shadow-lg shadow-primary/20" 
                        : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-primary/40"
                    )}
                  >
                    {cat}
                  </Button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {loadingProducts ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8">
            {[1, 2, 3, 4, 5, 6, 7, 8].map(i => (
              <div key={i} className="space-y-4">
                <div className="aspect-square rounded-[3rem] bg-slate-200 dark:bg-slate-800 animate-pulse" />
                <div className="h-4 w-2/3 bg-slate-200 dark:bg-slate-800 animate-pulse rounded" />
                <div className="h-4 w-1/2 bg-slate-200 dark:bg-slate-800 animate-pulse rounded" />
              </div>
            ))}
          </div>
        ) : filteredProducts.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8">
            {filteredProducts.map((product, pIdx) => (
              <ProductCard 
                key={`${product.id}-${product.stock}`} 
                product={product} 
                storeSlug={effectiveStoreSlug}
                storeName={storeName}
                addToCart={addToCart} 
                settings={s as any}
                platformLogo={platformLogo}
                promotions={promotions}
                isComparing={comparisonList.some(p => p.id === product.id)}
                onToggleCompare={() => handleToggleCompare(product)}
                onOpenReviews={() => setReviewModalProduct(product)}
                isFirst={pIdx === 0}
              />
            ))}
          </div>
        ) : (
          <div className="text-center py-20 px-6 bg-white dark:bg-slate-900 rounded-[3rem] border-2 border-dashed border-slate-200 dark:border-slate-800">
            <div className="bg-amber-500/10 h-20 w-20 rounded-full flex items-center justify-center mx-auto mb-5 text-amber-600 dark:text-amber-400">
              <Sparkles className="h-10 w-10 animate-pulse" />
            </div>
            <h3 className="text-2xl font-black text-slate-900 dark:text-white uppercase tracking-tight">
              {store.isTrial && isStoreOwner ? 'Catálogo de Prueba Listo' : 'No encontramos coincidencias'}
            </h3>
            <p className="text-slate-500 dark:text-slate-400 mt-2 font-medium max-w-md mx-auto">
              {store.isTrial && isStoreOwner
                ? 'Esta tienda de prueba está lista para recibir productos. Agrega tu primer producto manualmente o carga el catálogo de muestra con 1 toque.'
                : `Parece que por ahora no tenemos resultados para esa búsqueda en ${s.name}.`}
            </p>
            {store.isTrial && isStoreOwner ? (
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Button 
                  onClick={() => setIsQuickProductModalOpen(true)}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl px-5 h-11 shadow-lg shadow-emerald-600/20"
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Crear Producto Ahora
                </Button>
                <Button 
                  variant="outline"
                  onClick={() => {
                    const res = seedSampleProductsToStore(store.id);
                    setProducts(res.products);
                    toast.success(`¡Se cargaron ${res.products.length} productos de ejemplo al catálogo! 🎉`);
                  }}
                  className="border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold rounded-2xl px-5 h-11"
                >
                  <Sparkles className="h-4 w-4 mr-2 text-amber-500" />
                  Cargar Catálogo de Muestra
                </Button>
              </div>
            ) : (
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Button variant="outline" onClick={resetFilters} className="rounded-xl font-bold">
                  Ver todo el catálogo
                </Button>
                <Link
                  to={storeGeoSearchUrl}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 px-4 h-10 text-xs font-bold whitespace-nowrap transition-colors"
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  <span>{fallbackMarketplaceLabel}</span>
                </Link>
              </div>
            )}
          </div>
        )}

        {/* SECCIÓN DE VISTOS RECIENTEMENTE */}
        {recentlyViewed.length > 0 && (
          <section className="my-10 sm:my-12">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-primary" />
                <h2 className="text-lg sm:text-xl font-black uppercase tracking-tight text-foreground">
                  Vistos recientemente
                </h2>
              </div>
              <span className="text-[11px] font-bold text-muted-foreground">
                Tus últimos productos explorados
              </span>
            </div>
            <div className="flex gap-4 overflow-x-auto pb-3 no-scrollbar">
              {recentlyViewed.map((rv) => (
                <Link
                  key={rv.id}
                  to={`/store/${effectiveStoreSlug}/product/${rv.id}`}
                  className="min-w-[180px] max-w-[180px] rounded-2xl bg-card border border-border/80 p-3 hover:border-primary/40 hover:shadow-md transition-all shrink-0 flex flex-col gap-2"
                >
                  <div className="aspect-square rounded-xl overflow-hidden bg-muted">
                    <OptimizedImage
                      src={rv.image || ''}
                      alt={rv.name}
                      fallbackSeed={rv.id}
                      width={240}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <p className="text-xs font-black line-clamp-2 text-foreground leading-tight">{rv.name}</p>
                  <p className="text-xs font-black text-primary mt-auto">
                    ${rv.price.toLocaleString()} {rv.currency}
                  </p>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* SECCIÓN DE RESEÑAS Y VALORACIONES DE LA TIENDA */}
        {store && (
          <StoreReviewsSection
            store={store}
            onOpenReviewsModal={(writeMode) => {
              setStoreReviewsWriteMode(!!writeMode);
              setIsStoreReviewsModalOpen(true);
            }}
            isStoreOwner={isStoreOwner}
          />
        )}
      </div>

      <footer className="bg-card border-t py-12 sm:py-16 pb-28 sm:pb-32 px-3 sm:px-6 w-full max-w-full">
        <div className="w-full max-w-7xl mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-12 text-center md:text-left">
            <div className="space-y-4">
              <div className="flex items-center justify-center md:justify-start gap-4 mb-6">
                <div className="h-12 w-12 bg-primary rounded-2xl flex items-center justify-center shadow-lg shadow-primary/20">
                   <StoreIcon className="text-white h-7 w-7" />
                </div>
                <span className="text-xl font-black tracking-tighter">{s.name}</span>
              </div>
              <p className="text-muted-foreground text-sm font-medium leading-relaxed italic">
                "{s.description}"
              </p>
            </div>
              <div className="flex flex-col gap-3 font-bold text-slate-600 dark:text-slate-400">
                <h4 className="text-[10px] font-black uppercase tracking-[3px] text-primary mb-1">Enlaces Útiles</h4>
                <Link 
                  to={`/?province=${encodeURIComponent(store?.location?.province || '')}&municipality=${encodeURIComponent(store?.location?.municipality || '')}&highlightStore=${encodeURIComponent(store?.slug || store?.id || '')}&view=map`}
                  className="hover:text-primary transition-colors text-sm font-bold uppercase tracking-widest px-1 flex items-center gap-2"
                >
                  <MapPin className="h-4 w-4 text-primary" />
                  <span>Volver a la Plaza & Mapa</span>
                </Link>
                {isStoreOwner && (
                  <Link to={`/Dashboard?manageStoreId=${store.id}`} className="flex items-center gap-2 p-3 bg-amber-500/10 text-amber-600 rounded-xl hover:bg-amber-500/20 transition-all border border-amber-500/20 group">
                    <LayoutDashboard className="h-4 w-4 group-hover:rotate-12 transition-transform" />
                    <span className="text-xs font-black uppercase tracking-widest">Administrar Tienda</span>
                  </Link>
                )}
                <Link to="/Cart" className="hover:text-primary transition-colors text-sm font-bold uppercase tracking-widest px-1 mt-1">Mi Carrito</Link>
                <Link to="/seguir-pedido" className="hover:text-primary transition-colors text-sm font-bold uppercase tracking-widest px-1 flex items-center gap-2">
                  <PackageSearch className="h-4 w-4 text-teal-500" />
                  <span>Seguir mi Pedido</span>
                </Link>
                <div className="pt-2 border-t border-border/50 flex flex-wrap gap-3 text-[11px]">
                  <Link to={`/store/${effectiveStoreSlug}/politicas/envios`} className="hover:text-primary underline flex items-center gap-1">
                    <FileText className="h-3 w-3" /> Envíos
                  </Link>
                  <Link to={`/store/${effectiveStoreSlug}/politicas/devoluciones`} className="hover:text-primary underline">
                    Devoluciones
                  </Link>
                  <Link to={`/store/${effectiveStoreSlug}/politicas/privacidad`} className="hover:text-primary underline">
                    Privacidad
                  </Link>
                  <button
                    type="button"
                    onClick={() => setIsAgentModeOpen(true)}
                    className="hover:text-primary underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Bot className="h-3 w-3" /> Vista IA / Agentes
                  </button>
                </div>
                <a 
                  href={`https://wa.me/${(s.whatsappNumber || '').replace(/\D/g, '')}`} 
                  onClick={(e) => {
                    const rawWa = s.whatsappNumber || '';
                    const cleanWa = rawWa.replace(/\D/g, '');
                    const normalizedWa = cleanWa.startsWith('53') || cleanWa.length > 10 ? cleanWa : `53${cleanWa}`;
                    if (isDemoWhatsAppNumberOrStore(normalizedWa, store)) {
                      e.preventDefault();
                      openWhatsAppOrDemoSimulator({
                        phone: normalizedWa,
                        message: `Hola ${storeName}, necesito atención directa desde la tienda demo.`,
                        store,
                        storeName,
                        kind: 'inquiry',
                      });
                    }
                  }}
                  className="flex items-center gap-2 hover:text-primary transition-colors text-sm font-black uppercase tracking-widest px-3 py-2.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-xl border border-emerald-500/20 w-fit transition-all mt-1" 
                  target="_blank" 
                  rel="noreferrer"
                >
                  <WhatsAppIcon className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Atención Directa</span>
                </a>
              </div>
              <div className="space-y-6">
                <h4 className="text-[10px] font-black uppercase tracking-[3px] text-primary mb-2">Contacto Local</h4>
                <div className="flex items-center justify-center md:justify-end gap-3">
                  <Phone className="h-5 w-5 text-primary" />
                  <span className="font-bold text-sm">{s.phone}</span>
                </div>
                <div className="flex items-center justify-center md:justify-end gap-3 text-right min-w-0 max-w-full">
                  <div className="h-10 w-10 bg-primary/10 rounded-xl flex items-center justify-center shrink-0">
                    <MapPin className="h-5 w-5 text-primary" />
                  </div>
                  <span className="font-black text-[10px] uppercase tracking-tight leading-tight text-right flex flex-col items-end min-w-0 max-w-[calc(100%-3rem)]" title={formatLocation(store.location)}>
                    <span className="truncate max-w-full">{formatLocation(store.location)}</span>
                  </span>
                </div>
                {(s.socialLinks?.facebook || s.socialLinks?.instagram) && (
                  <div className="flex items-center justify-center md:justify-end gap-2">
                    {s.socialLinks.facebook && (
                      <a
                        href={s.socialLinks.facebook.startsWith('http') ? s.socialLinks.facebook : `https://facebook.com/${s.socialLinks.facebook}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-bold text-muted-foreground hover:text-primary underline"
                      >
                        Facebook
                      </a>
                    )}
                    {s.socialLinks.instagram && (
                      <a
                        href={s.socialLinks.instagram.startsWith('http') ? s.socialLinks.instagram : `https://instagram.com/${s.socialLinks.instagram.replace('@', '')}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-bold text-muted-foreground hover:text-primary underline"
                      >
                        Instagram
                      </a>
                    )}
                  </div>
                )}
              </div>
          </div>
          <div className="mt-16 pt-8 border-t dark:border-slate-800 flex flex-col md:flex-row items-center justify-between gap-6">
             <Link
               to="/patiplus"
               className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-2xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-400/40 shadow-[0_0_14px_rgba(251,191,36,0.2)] transition-all group"
             >
                <PaTiPlusCoin size={26} className="w-6.5 h-6.5 shrink-0 group-hover:scale-105 transition-transform" />
                <span className="text-[10px] font-black tracking-[2px] text-foreground">
                  PLUS: <span className="uppercase text-amber-600 dark:text-amber-300">Tecnología de Élite para Negocios</span>
                </span>
             </Link>
             <p className="text-[10px] font-bold text-muted-foreground">© 2026 {s.name}. Todos los derechos reservados.</p>
          </div>
        </div>
      </footer>
      
      {/* Floating Comparison Bar & Modal */}
      <FloatingComparisonBar
        comparisonList={comparisonList}
        onOpenModal={() => setIsComparisonOpen(true)}
        onRemoveProduct={handleRemoveCompare}
        onClearAll={handleClearCompare}
      />

      <ProductComparisonModal
        isOpen={isComparisonOpen}
        onClose={() => setIsComparisonOpen(false)}
        products={comparisonList}
        onRemoveProduct={handleRemoveCompare}
        onClearAll={handleClearCompare}
      />

      <ProductReviewsModal
        product={reviewModalProduct}
        isOpen={!!reviewModalProduct}
        onClose={() => setReviewModalProduct(null)}
        isStoreOwner={isStoreOwner}
      />

      <StoreReviewsModal
        store={store}
        isOpen={isStoreReviewsModalOpen}
        onClose={() => {
          setIsStoreReviewsModalOpen(false);
          setStoreReviewsWriteMode(false);
        }}
        isStoreOwner={isStoreOwner}
        initialWriteOpen={storeReviewsWriteMode}
      />

      {/* Modal de creación rápida para tiendas de prueba (Solo Propietario/Admin) */}
      {store && store.isTrial && isStoreOwner && (
        <TrialStoreQuickProductModal
          isOpen={isQuickProductModalOpen}
          onClose={() => setIsQuickProductModalOpen(false)}
          store={store}
          onProductCreated={(newProd) => {
            setProducts((prev) => deduplicateProducts([newProd, ...prev]));
            if (newProd.category && !officialCategories.some((c) => c.name.toLowerCase() === newProd.category.toLowerCase())) {
              setOfficialCategories((prev) => [
                ...prev,
                {
                  id: `cat-${Date.now()}`,
                  storeId: store.id,
                  name: newProd.category,
                  description: newProd.category,
                  createdAt: Date.now(),
                },
              ]);
            }
          }}
        />
      )}

      {/* GUÍA DE COMPRA PaTí (Activada desde menú de opciones) */}
      <PlazaWalkthrough 
        isOpen={isWalkthroughOpen} 
        onClose={() => setIsWalkthroughOpen(false)} 
        launcherVariant="none" 
        autoOpenForNewUsers={false} 
      />

      {/* INSPECTOR / MODO PARA ASISTENTES DE COMPRAS IA */}
      <AgentCatalogModal
        isOpen={isAgentModeOpen}
        onClose={handleCloseAgentMode}
        store={store}
        products={filteredProducts.length > 0 ? filteredProducts : products}
        categories={officialCategories}
        promotions={promotions}
        ratingAverage={storeRatingSummary.average}
        ratingCount={storeRatingSummary.count}
        activeSearch={search.trim() || undefined}
      />
    </ResponsiveLayoutWrapper>
  );
}

interface ProductCardProps {
  key?: string;
  product: Product;
  storeSlug: string;
  storeName: string;
  addToCart: any;
  settings: StoreSettings;
  platformLogo?: string;
  promotions?: Promotion[];
  isComparing?: boolean;
  onToggleCompare?: () => void;
  onOpenReviews?: () => void;
  isFirst?: boolean;
}

function ProductCard({ product, storeSlug, storeName, addToCart, settings, platformLogo, promotions = [], isComparing = false, onToggleCompare, onOpenReviews, isFirst = false }: ProductCardProps) {
  const { items: cartItems } = useCart();
  const { isDataSaverEnabled, getOptimizedImageUrl } = useDataSaver();
  const [loadHighRes, setLoadHighRes] = useState(false);
  const [selectedOptionId, setSelectedOptionId] = useState<string>('base');
  const [quantity, setQuantity] = useState<number | string>(1);
  const [isFavorite, setIsFavorite] = useState<boolean>(() => isProductFavorite(product.id));
  const [liveRating, setLiveRating] = useState(() => getUnifiedProductRatingSync(product.id, product.name));
  const selectedPacking = selectedOptionId === 'base' ? null : product.packagingOptions?.find(o => o.id === selectedOptionId);

  useEffect(() => {
    setLiveRating(getUnifiedProductRatingSync(product.id, product.name));
    const handleReviewsUpdated = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail?.productId || detail.productId === product.id) {
        setLiveRating(getUnifiedProductRatingSync(product.id, product.name));
      }
    };
    const handleFavoritesUpdated = () => setIsFavorite(isProductFavorite(product.id));
    window.addEventListener('pati_product_reviews_updated', handleReviewsUpdated);
    window.addEventListener('pati_favorites_updated', handleFavoritesUpdated);
    return () => {
      window.removeEventListener('pati_product_reviews_updated', handleReviewsUpdated);
      window.removeEventListener('pati_favorites_updated', handleFavoritesUpdated);
    };
  }, [product.id, product.name]);

  const productDetailUrl = `/store/${storeSlug}/product/${product.id}`;

  const handleShareProduct = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const shareUrl = `${window.location.origin}${productDetailUrl}`;
    const shareText = `Mira ${product.name} ($${product.price.toLocaleString()} ${product.currency}) en ${storeName} • PaTí`;
    if (navigator.share) {
      try {
        await navigator.share({ title: product.name, text: shareText, url: shareUrl });
        return;
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success('Enlace del producto copiado para compartir por WhatsApp o Facebook');
    } catch {
      window.open(`https://wa.me/?text=${encodeURIComponent(`${shareText}\n${shareUrl}`)}`, '_blank', 'noopener,noreferrer');
    }
  };

  const handleToggleFavorite = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const res = toggleFavoriteProduct(product, storeSlug);
    setIsFavorite(res.added);
    toast.success(res.added ? `${product.name} guardado en Favoritos` : `${product.name} removido de Favoritos`);
  };
  
  // Calculate active promotion for this product
  const numQuantity = typeof quantity === 'number' ? quantity : (parseInt(quantity as string, 10) || 1);
  const activePromo = getProductActivePromotion(product, promotions);
  const promoCalc = calculateProductPriceWithPromo(product, activePromo, numQuantity, settings);

  const imageUrl = loadHighRes || !isDataSaverEnabled 
    ? (product.image || '') 
    : getOptimizedImageUrl(product.image, product.id);

  const packagingUnits = selectedPacking ? getUnitsPerPackaging(selectedPacking, product.packagingOptions) : 1;
  const reachableOptions = product.packagingOptions?.filter(opt => getUnitsPerPackaging(opt, product.packagingOptions) <= product.stock) || [];

  // Escalas de mayoreo efectivas: aplican tanto a unidades individuales como al volumen total de cada empaque
  const effectiveWholesaleTiers = getEffectiveWholesaleTiersForPackaging(
    product,
    selectedPacking,
    product.packagingOptions
  );

  const wholesaleCalc = calculateWholesaleUnitPrice(
    product,
    selectedPacking,
    numQuantity,
    promoCalc.hasPromo ? promoCalc.discountedPrice : undefined,
    product.packagingOptions
  );

  useEffect(() => {
    // If current selected option is no longer reachable, reset to base safely
    setSelectedOptionId((prev) => {
      if (prev !== 'base' && !reachableOptions.some(o => o.id === prev)) {
        return 'base';
      }
      return prev;
    });
  }, [product.stock, reachableOptions.length]);

  const unitPrice = wholesaleCalc.unitPrice;
  const safeQty = Number(quantity) > 0 ? Number(quantity) : 1;
  const safePackagingUnits = packagingUnits > 0 ? packagingUnits : 1;
  const totalPrice = wholesaleCalc.totalPrice;
  const regularBasePrice = (product.ceilingPrice && product.ceilingPrice > product.price) 
    ? product.ceilingPrice 
    : (product.price || 0);
  const originalTotalPrice = roundToExactCurrency(regularBasePrice * safePackagingUnits * safeQty);
  const isWholesaleDiscounted = wholesaleCalc.totalSavings > 0;
  const isSpecialOfferDiscounted = Boolean(product.specialOffer?.isActive || (product.ceilingPrice && product.ceilingPrice > product.price));
  const isDiscounted = isWholesaleDiscounted || (promoCalc.hasPromo && totalPrice < originalTotalPrice) || (isSpecialOfferDiscounted && totalPrice < originalTotalPrice);

  return (
    <Card id={`product-${product.id}`} data-tour={isFirst ? 'first-product-card' : undefined} className="overflow-hidden flex flex-col min-w-0 border-0 bg-white dark:bg-slate-900 rounded-[2.5rem] shadow-sm hover:shadow-2xl transition-all duration-300 hover:-translate-y-1 active:scale-[0.99] group h-full">
      <div className="aspect-square bg-slate-100 dark:bg-slate-800 relative overflow-hidden flex-shrink-0">
        <Link to={productDetailUrl} className="block w-full h-full" title={`Ver ficha completa de ${product.name}`}>
          <OptimizedImage 
            src={imageUrl} 
            alt={product.name}
            fallbackSeed={product.id}
            width={500}
            className="w-full h-full group-hover:scale-110 transition-transform duration-700"
          />
        </Link>
        <div className="absolute top-4 left-4 z-10 flex flex-col gap-1.5 items-start">
          <Badge className="bg-slate-900/50 backdrop-blur-md text-white font-black border-none rounded-xl px-3 py-1 text-[9px] uppercase tracking-wider">
            {product.category}
          </Badge>

          {/* SPECIAL OFFER BADGE (Suppressed for Supermercado Central and internal labels) */}
          {product.specialOffer?.isActive &&
            product.storeId !== 'tienda-demo-pati' &&
            product.id !== 'prod-demo-2' &&
            product.specialOffer.type !== 'slow_moving' && (() => {
            const rawOfferLabel = String(product.specialOffer.badgeLabel || '');
            if (/lento\s*movimiento|rotaci[oó]n|estrateg|oferta\s*destacada|precio\s*especial/i.test(rawOfferLabel)) {
              return null;
            }
            const cleanOfferLabel = /venci/i.test(rawOfferLabel)
              ? '⏳ Últimas Unidades'
              : (rawOfferLabel || '🔥 Rebaja');
            return (
              <Badge className={cn(
                "font-black text-[9px] uppercase tracking-wider px-2.5 py-1 rounded-xl shadow-lg border flex items-center gap-1",
                product.specialOffer.badgeColor === 'rose' ? "bg-rose-500 text-white border-rose-400" :
                product.specialOffer.badgeColor === 'purple' ? "bg-purple-600 text-white border-purple-400" :
                "bg-amber-500 text-slate-950 border-amber-300"
              )}>
                {product.specialOffer.type === 'near_expiry' && <Clock className="h-3 w-3" />}
                {product.specialOffer.type === 'clearance' && <Flame className="h-3 w-3" />}
                <span>{cleanOfferLabel}</span>
              </Badge>
            );
          })()}

          {/* ACTIVE PROMOTION BADGE OVER IMAGE */}
          {promoCalc.hasPromo && (
            <Badge className={cn(
              "font-black text-[9px] uppercase tracking-wider px-2.5 py-1 rounded-xl shadow-lg border flex items-center gap-1 animate-pulse",
              promoCalc.badgeColor === 'rose' ? "bg-rose-500 text-white border-rose-400" :
              promoCalc.badgeColor === 'emerald' ? "bg-emerald-500 text-white border-emerald-400" :
              promoCalc.badgeColor === 'cyan' ? "bg-cyan-400 text-slate-950 border-cyan-300" :
              promoCalc.badgeColor === 'indigo' ? "bg-indigo-500 text-white border-indigo-400" :
              "bg-amber-500 text-slate-950 border-amber-300"
            )}>
              {promoCalc.promoType === 'flash_sale' && <Zap className="h-3 w-3" />}
              {promoCalc.promoType === '2x1' && <Gift className="h-3 w-3" />}
              {promoCalc.promoType === '3x2' && <Sparkles className="h-3 w-3" />}
              {(promoCalc.promoType === 'percentage' || promoCalc.promoType === 'fixed_discount') && <Tag className="h-3 w-3" />}
              <span>{promoCalc.badgeLabel}</span>
            </Badge>
          )}
        </div>

        {/* FAVORITE, SHARE & LOW STOCK ACTIONS TOP RIGHT */}
        <div className="absolute top-4 right-4 z-10 flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggleFavorite}
              className={cn(
                "h-8 w-8 rounded-xl backdrop-blur-md flex items-center justify-center shadow-md transition-all active:scale-90",
                isFavorite
                  ? "bg-rose-500 text-white"
                  : "bg-slate-900/55 hover:bg-slate-900/80 text-white"
              )}
              title={isFavorite ? "Quitar de favoritos" : "Guardar en favoritos"}
              aria-label="Favorito"
            >
              <Heart className={cn("h-3.5 w-3.5", isFavorite && "fill-current")} />
            </button>
            <button
              type="button"
              onClick={handleShareProduct}
              className="h-8 w-8 rounded-xl backdrop-blur-md bg-slate-900/55 hover:bg-slate-900/80 text-white flex items-center justify-center shadow-md transition-all active:scale-90"
              title="Compartir producto"
              aria-label="Compartir producto"
            >
              <Share2 className="h-3.5 w-3.5" />
            </button>
          </div>
          {product.stock > 0 && product.stock <= (settings?.lowStockThreshold ?? 5) && (
            <Badge className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-black border-2 border-amber-300 rounded-xl px-2.5 py-1 text-[9px] uppercase tracking-wider animate-pulse flex items-center gap-1 shadow-xl">
              <AlertTriangle className="h-3.5 w-3.5 text-slate-950 shrink-0" />
              <span>¡Quedan {product.stock}!</span>
            </Badge>
          )}
        </div>

        {isDataSaverEnabled && (
          <div className="absolute top-14 right-4 flex flex-col items-end gap-1 z-10">
            {!loadHighRes ? (
              <button 
                type="button"
                onClick={(e) => { 
                  e.stopPropagation(); 
                  setLoadHighRes(true); 
                  toast.success('Cargando imagen en alta resolución');
                }} 
                className="bg-amber-500/90 hover:bg-amber-600 text-white font-black text-[8px] uppercase tracking-wider px-2 py-1 rounded-xl backdrop-blur-md shadow-md flex items-center gap-1 transition-all active:scale-95"
                title="Cargar esta imagen en alta resolución"
              >
                <Zap className="h-2.5 w-2.5" /> Ver HD
              </button>
            ) : (
              <Badge className="bg-emerald-600 text-white font-black text-[8px] uppercase px-2 py-0.5 rounded-xl">
                HD Cargado
              </Badge>
            )}
          </div>
        )}

        {/* Rating & Reviews Badge Button (Unified Source of Truth) */}
        <div className="absolute bottom-4 left-4 z-10">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenReviews?.();
            }}
            className="px-2.5 py-1.5 rounded-xl font-black text-[9px] uppercase tracking-wider backdrop-blur-md bg-amber-500/90 hover:bg-amber-500 text-slate-950 flex items-center gap-1 shadow-md transition-all active:scale-95"
            title="Ver o agregar opiniones de clientes"
          >
            <Star className="h-3 w-3 fill-slate-950" />
            <span>{liveRating.count > 0 ? `${liveRating.average.toFixed(1)} (${liveRating.count})` : 'Reseñas'}</span>
          </button>
        </div>

        {/* Comparison Button */}
        {onToggleCompare && (
          <div className="absolute bottom-4 right-4 z-10">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleCompare();
              }}
              className={cn(
                "px-2.5 py-1.5 rounded-xl font-black text-[9px] uppercase tracking-wider backdrop-blur-md flex items-center gap-1.5 shadow-md transition-all active:scale-95",
                isComparing
                  ? "bg-amber-500 text-slate-950 ring-2 ring-amber-400 font-extrabold"
                  : "bg-slate-900/65 hover:bg-slate-900/90 text-white"
              )}
              title={isComparing ? "Quitar de la comparativa" : "Comparar este producto"}
            >
              <Scale className="h-3 w-3" />
              <span>{isComparing ? 'Comparando' : 'Comparar'}</span>
            </button>
          </div>
        )}
        {product.stock <= 0 && (
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center pointer-events-none">
            <Badge variant="destructive" className="font-black px-6 rounded-full uppercase text-[10px] tracking-widest">Agotado</Badge>
          </div>
        )}
      </div>
      <CardHeader className="p-6 pb-2 min-w-0">
        <div className="flex items-start justify-between gap-2 min-w-0">
          <Link to={productDetailUrl} className="group/title flex-1 min-w-0" title={product.name}>
            <h3 className="text-lg font-black text-slate-800 dark:text-white leading-[1.15] mb-1 tracking-tight break-words [overflow-wrap:anywhere] max-h-[4.25rem] overflow-y-auto pr-1 group-hover:text-primary group-hover/title:underline transition-colors">{product.name}</h3>
          </Link>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 italic font-medium leading-relaxed">
          {product.description}
        </p>
        <Link
          to={productDetailUrl}
          className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-primary hover:underline mt-1 w-fit"
        >
          <Eye className="h-3 w-3" />
          <span>Ver ficha completa</span>
        </Link>

        {/* PROMOTION SPECIAL ANNOUNCEMENT PILL */}
        {promoCalc.hasPromo && !(product.storeId === 'tienda-demo-pati' && promoCalc.promoType === 'special_offer') && (
          <div className="mt-2.5 p-2 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-between text-[10px] font-bold">
            <span className="text-primary flex items-center gap-1 font-black uppercase">
              <Sparkles className="h-3 w-3" />
              {promoCalc.promoName || 'Promoción'}
            </span>
            {promoCalc.bonusText ? (
              <span className="text-emerald-600 dark:text-emerald-400 font-extrabold">{promoCalc.bonusText}</span>
            ) : isDiscounted ? (
              <span className="text-rose-600 dark:text-rose-400 font-extrabold">Ahorras ${(originalTotalPrice - totalPrice).toLocaleString()} {product.currency}</span>
            ) : null}
          </div>
        )}

        {/* REAL-TIME INVENTORY ALERT BANNER IN CATALOG */}
        {product.stock > 0 && product.stock <= (settings?.lowStockThreshold ?? 5) ? (
          <div className="mt-3 bg-amber-500/15 border border-amber-500/40 text-amber-900 dark:text-amber-300 rounded-2xl p-2.5 flex items-center gap-2 text-[10px] font-black uppercase tracking-wider animate-pulse shadow-sm">
            <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
            <span>⚡ ¡Solo quedan {product.stock} {product.stock === 1 ? 'unidad' : 'unidades'} disponibles!</span>
          </div>
        ) : product.stock > (settings?.lowStockThreshold ?? 5) ? (
          <div className="mt-2 text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping"></span>
            <span>{product.stock} unidades disponibles</span>
          </div>
        ) : (
          <div className="mt-2 bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 rounded-2xl p-2.5 flex items-center gap-2 text-[10px] font-black uppercase tracking-wider">
            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
            <span>🚨 Producto Agotado</span>
          </div>
        )}
      </CardHeader>
      <CardContent className="p-6 pt-0 flex-1 flex flex-col justify-between">
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b dark:border-slate-800 pb-4">
             <div className="flex flex-col">
                {isDiscounted && (
                  <div className="flex items-center gap-1.5 text-xs text-slate-400 line-through font-bold">
                    <span>${originalTotalPrice.toLocaleString()}</span>
                    <span>{product.currency}</span>
                  </div>
                )}
                <div className="flex items-baseline gap-1">
                  <span className={cn(
                    "text-2xl font-black leading-none",
                    isDiscounted ? "text-primary" : "text-slate-900 dark:text-white"
                  )}>
                    {totalPrice.toLocaleString()}
                  </span>
                  <span className="text-[10px] font-black text-primary uppercase">{product.currency}</span>
                </div>
                <div className="flex flex-col mt-1">
                  <span className="text-[10px] font-bold text-slate-400 capitalize">{quantity} {selectedPacking ? cleanPackagingName(selectedPacking.name) : 'Unid.'}</span>
                  <div className="flex items-center gap-1.5 flex-wrap mt-1">
                    <span className="text-[9px] font-black text-indigo-500 bg-indigo-50 dark:bg-indigo-900/20 px-1.5 py-0.5 rounded-md w-fit">
                       ${wholesaleCalc.unitPrice.toLocaleString()} {product.currency} p/u
                    </span>
                    {wholesaleCalc.unitPrice < regularBasePrice && (
                      <span className="text-[9px] font-bold text-slate-400 line-through">
                        ${regularBasePrice.toLocaleString()} {product.currency} p/u
                      </span>
                    )}
                  </div>
                  {wholesaleCalc.reachedTier && (
                    <span className="text-[9px] font-black text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-500/20 px-1.5 py-0.5 rounded-md w-fit mt-1 flex items-center gap-1">
                      <TrendingDown className="w-2.5 h-2.5" />
                      Mayoreo: {wholesaleCalc.tierSource === 'base' ? `Volumen (${wholesaleCalc.totalUnits} u.)` : 'Por Empaque'} (-{wholesaleCalc.discountPercent}%)
                    </span>
                  )}
                </div>
             </div>
             <div className="flex items-center bg-slate-50 dark:bg-slate-800 rounded-xl p-1 gap-1">
               <Button 
                variant="ghost" 
                size="icon" 
                className="h-7 w-7 rounded-lg text-slate-500"
                onClick={() => setQuantity(prev => Math.max(1, (Number(prev) || 1) - 1))}
               >
                <ChevronDown className="h-3 w-3" />
               </Button>
               <input 
                  type="number" 
                  min={1}
                  className="w-12 text-center font-black text-xs bg-transparent border-none outline-none focus:ring-0 p-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" 
                  value={quantity === '' ? '' : (isNaN(Number(quantity)) ? 1 : quantity)}
                  onChange={(e) => {
                    let rawVal = e.target.value;
                    if (rawVal === '') {
                      setQuantity('' as any);
                      return;
                    }
                    if (/^0+[1-9]/.test(rawVal)) {
                      rawVal = rawVal.replace(/^0+/, '');
                      e.target.value = rawVal;
                    }
                    const val = parseInt(rawVal, 10);
                    const units = packagingUnits > 0 ? packagingUnits : 1;
                    const stock = typeof product.stock === 'number' && !isNaN(product.stock) ? product.stock : 9999;
                    if (!isNaN(val) && val >= 1) {
                      if (val * units <= stock) {
                        setQuantity(val);
                      } else {
                        const maxPackages = Math.floor(stock / units);
                        setQuantity(Math.max(1, isNaN(maxPackages) ? 1 : maxPackages));
                      }
                    }
                  }}
                  onBlur={() => {
                    if (quantity === '' || isNaN(Number(quantity)) || Number(quantity) < 1) {
                      setQuantity(1);
                    }
                  }}
               />
               <Button 
                variant="ghost" 
                size="icon" 
                className="h-7 w-7 rounded-lg text-slate-500"
                onClick={() => setQuantity(prev => {
                  const cur = Number(prev) || 1;
                  const next = cur + 1;
                  const units = packagingUnits > 0 ? packagingUnits : 1;
                  const stock = typeof product.stock === 'number' && !isNaN(product.stock) ? product.stock : 9999;
                  if (next * units <= stock) return next;
                  return cur;
                })}
               >
                <ChevronUp className="h-3 w-3" />
               </Button>
             </div>
          </div>
          
          <div data-tour={isFirst ? 'first-product-packaging' : undefined} className="flex flex-wrap gap-2">
             <Button
                variant={selectedOptionId === 'base' ? "default" : "outline"}
                size="sm"
                className={cn(
                   "h-8 rounded-xl px-3 text-[9px] font-black uppercase tracking-tight",
                   selectedOptionId === 'base' ? "bg-slate-900 dark:bg-white dark:text-slate-900" : "bg-transparent border-slate-200 dark:border-slate-800 text-slate-500"
                )}
                onClick={() => {
                  setSelectedOptionId('base');
                  setQuantity(1);
                }}
              >
                Unid.
              </Button>
              {reachableOptions.map(opt => (
                <Button
                  key={opt.id}
                  variant={selectedOptionId === opt.id ? "default" : "outline"}
                  size="sm"
                  className={cn(
                     "h-8 rounded-xl px-3 text-[9px] font-black uppercase tracking-tight",
                     selectedOptionId === opt.id ? "bg-primary text-white" : "bg-transparent border-slate-200 dark:border-slate-800 text-slate-500"
                  )}
                  onClick={() => {
                    setSelectedOptionId(opt.id);
                    setQuantity(1);
                  }}
                >
                  {cleanPackagingName(opt.name)}
                </Button>
              ))}
          </div>

          {/* Wholesale Tiers Display - Aplica a unidades y a volúmenes de empaque */}
          {effectiveWholesaleTiers.length > 0 && (() => {
            const activeTier = effectiveWholesaleTiers
              .slice()
              .reverse()
              .find(t => numQuantity >= t.minPackages);
            const activeTierId = activeTier ? activeTier.id : null;

            return (
              <div className="bg-slate-50 dark:bg-slate-900/50 rounded-2xl p-4 border border-slate-100 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-[9px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <TrendingDown className="w-3.5 h-3.5 text-emerald-600" />
                    Escalas de Mayoreo {selectedPacking ? `(${cleanPackagingName(selectedPacking.name)} • ${packagingUnits} u.)` : '(Unidad)'}
                  </p>
                  {wholesaleCalc.totalSavings > 0 && (
                    <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[9px] font-black uppercase px-2 py-0.5">
                      Ahorras: ${wholesaleCalc.totalSavings.toLocaleString()} {product.currency}
                    </Badge>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-1.5">
                  {effectiveWholesaleTiers.map((tier, tIdx) => {
                    const isActive = activeTierId === tier.id;
                    const packLabel = selectedPacking ? cleanPackagingName(selectedPacking.name) : 'Unid.';
                    const savingsSummary = calculateWholesaleSavingsSummary(
                      product.price,
                      tier.pricePerUnit,
                      tier.equivalentUnits
                    );
                    return (
                      <div 
                        key={`cat-tier-${tier.id || tier.minPackages}-${tIdx}`} 
                        onClick={() => setQuantity(tier.minPackages)}
                        className={cn(
                          "flex items-center justify-between px-3 py-2.5 rounded-xl border transition-all cursor-pointer select-none",
                          isActive 
                            ? "bg-primary/10 border-primary/45 scale-[1.01] shadow-sm ring-1 ring-primary/20" 
                            : "bg-white dark:bg-slate-800 border-slate-100 dark:border-slate-800 hover:border-primary/30 hover:bg-slate-100/50 dark:hover:bg-slate-800/80"
                        )}
                      >
                        <div className="flex items-center gap-2.5">
                          <div className={cn(
                            "h-4 w-4 rounded-full border flex items-center justify-center shrink-0 transition-all",
                            isActive ? "border-primary bg-primary text-white" : "border-slate-300 dark:border-slate-700 bg-transparent"
                          )}>
                            {isActive && (
                              <div className="h-1.5 w-1.5 rounded-full bg-white" />
                            )}
                          </div>
                          <div className="flex flex-col">
                            <span className={cn(
                              "text-[10px] font-black uppercase text-left flex items-center gap-1",
                              isActive ? "text-primary" : "text-slate-700 dark:text-slate-200"
                            )}>
                              {tier.minPackages}+ {packLabel}
                              {tier.equivalentUnits > tier.minPackages && (
                                <span className="text-[8px] font-normal text-muted-foreground lowercase">
                                  ({tier.equivalentUnits.toLocaleString()} u. totales)
                                </span>
                              )}
                            </span>
                            {selectedPacking && (
                              <span className="text-[9px] text-muted-foreground font-semibold">
                                ${tier.pricePerPackage.toLocaleString()} {product.currency} / {packLabel.toLowerCase()}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-col items-end">
                          <div className="flex items-baseline gap-1">
                            <span className="text-sm font-black text-slate-900 dark:text-white">{tier.pricePerUnit.toLocaleString()}</span>
                            <span className="text-[8px] font-black text-slate-400 uppercase italic">c/u</span>
                          </div>
                          {savingsSummary.totalSavings > 0 && (
                            <span className="text-[9px] font-black text-emerald-600 dark:text-emerald-400 text-right">
                              -${savingsSummary.unitDiscount.toLocaleString()} p/u · Ahorras ${savingsSummary.totalSavings.toLocaleString()} {product.currency}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      </CardContent>
      <CardFooter className="p-4 sm:p-6 pt-0">
         <Button 
            data-tour={isFirst ? 'first-product-add-btn' : undefined}
            className="w-full min-h-12 h-auto py-2.5 rounded-2xl font-black text-[10px] uppercase tracking-widest shadow-lg shadow-primary/20 active:scale-95 transition-all flex items-center justify-center gap-2 px-4 whitespace-normal text-center" 
            onClick={() => {
              const packagingId = selectedPacking?.id || 'base';
              const normName = normalizeProductName(product.name);
              const prevMatch = cartItems.find(
                (i) =>
                  i.optionId === packagingId &&
                  (i.productId === product.id || (Boolean(normName) && normalizeProductName(i.name) === normName))
              );
              const nextQtyInCart = (prevMatch ? Number(prevMatch.quantity) || 0 : 0) + numQuantity;
              addToCart(
                product, 
                selectedPacking ? ({ ...selectedPacking, quantity: packagingUnits } as any) : undefined, 
                numQuantity,
                promoCalc.hasPromo ? {
                  discountedPrice: unitPrice,
                  badgeLabel: promoCalc.badgeLabel,
                  promoType: promoCalc.promoType,
                  isTwoForOne: promoCalc.isTwoForOne,
                  isThreeForTwo: promoCalc.isThreeForTwo
                } : undefined
              );
              const unitName = selectedPacking
                ? cleanPackagingName(selectedPacking.name)
                : numQuantity === 1
                ? 'unidad'
                : 'unidades';
              toast.success(
                prevMatch
                  ? `¡Sumamos ${numQuantity} ${unitName} de ${product.name}! Total en carrito: ${nextQtyInCart}.`
                  : `¡Listo asere! Agregamos ${numQuantity} ${unitName} al carrito con éxito.`
              );
              setQuantity(1);
              setSelectedOptionId('base');
            }}
            disabled={product.stock <= 0}
          >
            {product.stock > 0 ? (
              <span className="flex items-center justify-center gap-2">
                <PaTiEmblem size="xs" className="h-6 w-6 rounded-md group-hover:rotate-12 group-hover:scale-105 transition-transform" />
                <span>Añadir al Carrito</span>
              </span>
            ) : 'Sin Existencias'}
          </Button>
      </CardFooter>
    </Card>
  );
}
