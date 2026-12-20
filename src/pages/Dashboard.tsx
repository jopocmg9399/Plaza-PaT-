import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { Routes, Route, Link, useLocation, useNavigate, Navigate, useSearchParams } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { 
  LayoutDashboard, 
  Package, 
  ShoppingCart, 
  Settings, 
  LogOut,
  LogIn,
  ArrowLeftRight,
  Menu,
  Store as StoreIcon,
  User as UserIcon,
  Truck,
  Users,
  Sparkles,
  Building2,
  HelpCircle,
  Search as SearchIcon,
  GitBranch,
  Tag,
  MessageCircle,
  Maximize2,
  Minimize2,
  ShieldCheck,
  Megaphone,
  MapPin,
  TrendingUp,
  BarChart3,
  Percent,
  ExternalLink,
  Star,
  Lock,
  MessageSquare,
  Phone
} from "lucide-react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import {
  getEffectiveStorePlanSummary,
  getPlanFeatureAccess,
  getStoreInventoryIntakeAccess,
  getStoreCommissionCollectionStatus,
  buildSubscriptionExpiryAlertPayloads,
  SaasFeatureKey,
} from "../utils/saasPlans";
import { cn, getProxyImageUrl } from "../lib/utils";
import PlanFeatureGate from "../components/dashboard/PlanFeatureGate";

const Overview = lazy(() => import('../components/dashboard/Overview'));
const StoreMetricsRecharts = lazy(() => import('../components/dashboard/StoreMetricsRecharts'));
const ProductManager = lazy(() => import('../components/dashboard/ProductManager'));
const OrderManager = lazy(() => import('../components/dashboard/OrderManager'));
const InventoryManager = lazy(() => import('../components/dashboard/InventoryManager'));
const DispatchManager = lazy(() => import('../components/dashboard/DispatchManager'));
const SettingsManager = lazy(() => import('../components/dashboard/SettingsManager'));
const SupplierManager = lazy(() => import('../components/dashboard/SupplierManager'));
const AffiliateManager = lazy(() => import('../components/dashboard/AffiliateManager'));
const ClientManager = lazy(() => import('../components/dashboard/ClientManager'));
const StoreManager = lazy(() => import('../components/dashboard/StoreManager'));
const StoreCommissionManager = lazy(() => import('../components/dashboard/StoreCommissionManager'));
const MarketSalesExecutiveChart = lazy(() => import('../components/dashboard/MarketSalesExecutiveChart'));
const GlobalExplorer = lazy(() => import('../components/dashboard/GlobalExplorer'));
const PlatformSupport = lazy(() => import('../components/dashboard/PlatformSupport'));
const SellerChatManager = lazy(() => import('../components/dashboard/SellerChatManager'));
const AuditLogManager = lazy(() => import('../components/dashboard/AuditLogManager'));
const MediaLibraryManager = lazy(() => import('../components/dashboard/MediaLibraryManager'));
const PromotionManager = lazy(() => import('../components/dashboard/PromotionManager'));
const MarketingKitManager = lazy(() => import('../components/dashboard/MarketingKitManager'));
const LotAndConsignmentManager = lazy(() => import('../components/dashboard/LotAndConsignmentManager'));
const DailyFinancialClosing = lazy(() => import('../components/dashboard/DailyFinancialClosing'));
const FinancialDashboard = lazy(() => import('../components/dashboard/FinancialDashboard'));
const CategoryManager = lazy(() => import('../components/dashboard/CategoryManager'));
const PricingManager = lazy(() => import('../components/dashboard/PricingManager'));
const ProductProfitabilityAnalytics = lazy(() => import('../components/dashboard/ProductProfitabilityAnalytics'));
const ReviewModerationManager = lazy(() => import('../components/dashboard/ReviewModerationManager'));
import { Images, Boxes, DollarSign, Layers, Calculator } from 'lucide-react';

function DashboardTabLoadingFallback() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[350px] w-full p-8 text-center bg-card/60 backdrop-blur-sm rounded-3xl border border-border">
      <div className="h-8 w-8 rounded-full border-2 border-primary/20 border-t-primary animate-spin mb-3" />
      <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider animate-pulse">
        Cargando módulo de gestión...
      </span>
    </div>
  );
}


import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from '../components/ThemeToggle';
import UserProfileDialog from '../components/UserProfileDialog';
import PWAInstallButton from '../components/PWAInstallButton';
import { useAuth } from '../context/AuthContext';
import { useUserStore, useUserStores } from '../hooks/useStoreSettings';
import { db, logout, loginWithGoogle, switchGoogleAccount, loginAsDemoMerchant, handleFirestoreError, OperationType, getAuthHeaders } from '../firebase';
import { collection, onSnapshot, query, where, doc, addDoc, getDocs, setDoc } from 'firebase/firestore';
import { saveUserStoreLocally, getAllStoresFromOfflineCache, getLocalUserStores, isDemoOrTrialStore, getDemoOrTrialStore } from '../utils/offlineCache';
import { resolveStoreCoordinates } from '../utils/geoSearch';
import { TRIAL_STORE_ID, TRIAL_STORE_SLUG } from '../data/trialStoreData';
import { PlatformSettings, Store } from '../types';
import { toast } from 'sonner';
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { ArrowLeft, Loader2, Store as StoreLucideIcon, FlaskConical, Navigation, Rocket, Eye } from "lucide-react";
import TrialStoresBanner from '../components/TrialStoresBanner';
import TrialStoreManagerModal from '../components/TrialStoreManagerModal';
import WelcomeTutorial from '../components/dashboard/WelcomeTutorial';
import StoreShareModal from '../components/StoreShareModal';
import StoreLaunchBanner from '../components/dashboard/StoreLaunchBanner';
import { getStoreLaunchState, updateStoreMarketVisibility } from '../utils/storeLaunch';
import VpnStatusButton from '../components/VpnStatusButton';
import PlatformLogo, { PaTiEmblem } from '../components/PlatformLogo';
import { Sparkles as SparklesIcon, Check, Copy } from 'lucide-react';

const CUBAN_PROVINCES_MUNICIPALITIES: Record<string, string[]> = {
  'La Habana': [
    'Plaza de la Revolución', 'Playa', 'Centro Habana', 'Habana Vieja', 'Regla',
    'Guanabacoa', 'San Miguel del Padrón', 'Diez de Octubre', 'Cerro', 'Marianao',
    'La Lisa', 'Boyeros', 'Arroyo Naranjo', 'Cotorro', 'Habana del Este'
  ],
  'Pinar del Río': [
    'Pinar del Río', 'Consolación del Sur', 'Viñales', 'Minas de Matahambre', 
    'San Juan y Martínez', 'San Luis', 'Guane', 'Mantua', 'Sandino', 'Los Palacios', 'La Palma'
  ],
  'Artemisa': [
    'Artemisa', 'Bauta', 'Caimito', 'Guanajay', 'Mariel', 'San Antonio de los Baños', 
    'Bahía Honda', 'San Cristóbal', 'Candelaria', 'Alquízar', 'Güira de Melena'
  ],
  'Mayabeque': [
    'San José de las Lajas', 'Bejucal', 'Jaruco', 'Santa Cruz del Norte', 'Madruga', 
    'Nueva Paz', 'San Nicolás', 'Melena del Sur', 'Batabanó', 'Quivicán', 'Güines'
  ],
  'Matanzas': [
    'Matanzas', 'Cárdenas', 'Varadero', 'Jovellanos', 'Limonar', 'Colón', 'Jagüey Grande', 
    'Calimete', 'Martí', 'Pedro Betancourt', 'Unión de Reyes', 'Los Arabos', 'Ciénaga de Zapata'
  ],
  'Cienfuegos': [
    'Cienfuegos', 'Abreus', 'Aguada de Pasajeros', 'Cruces', 'Lajas', 'Palmira', 'Rodas', 'Cumanayagua'
  ],
  'Villa Clara': [
    'Santa Clara', 'Sagua la Grande', 'Caibarién', 'Remedios', 'Camajuaní', 'Placetas', 
    'Ranchuelo', 'Santo Domingo', 'Manicaragua', 'Cifuentes', 'Encrucijada', 'Quemado de Güines', 'Corralillo'
  ],
  'Sancti Spíritus': [
    'Sancti Spíritus', 'Trinidad', 'Cabaiguán', 'Fomento', 'Jatibonico', 'Taguasco', 'Yaguajay', 'La Sierpe'
  ],
  'Ciego de Ávila': [
    'Ciego de Ávila', 'Morón', 'Chambas', 'Florencia', 'Venezuela', 'Baraguá', 'Primero de Enero', 
    'Ciro Redondo', 'Majagua', 'Bolivia'
  ],
  'Camagüey': [
    'Camagüey', 'Nuevitas', 'Florida', 'Vertientes', 'Guáimaro', 'Sibanicú', 'Jimaguayú', 
    'Santa Cruz del Sur', 'Najasa', 'Esmeralda', 'Sierra de Cubitas', 'Minas', 'Céspedes'
  ],
  'Las Tunas': [
    'Las Tunas', 'Puerto Padre', 'Amancio', 'Colombia', 'Jesús Menéndez', 'Majibacoa', 'Manatí', 'Jobabo'
  ],
  'Holguín': [
    'Holguín', 'Banes', 'Gibara', 'Mayarí', 'Moa', 'Sagua de Tánamo', 'Rafael Freyre', 'Calixto García', 
    'Cacocum', 'Baguanos', 'Urbano Noris', 'Cueto', 'Frank País', 'Antilla'
  ],
  'Granma': [
    'Bayamo', 'Manzanillo', 'Jiguaní', 'Cauto Cristo', 'Río Cauto', 'Yara', 'Campechuela', 
    'Media Luna', 'Niquero', 'Pilón', 'Bartolomé Masó', 'Buey Arriba', 'Guisa'
  ],
  'Santiago de Cuba': [
    'Santiago de Cuba', 'Palma Soriano', 'Contramaestre', 'San Luis', 'Songo - La Maya', 
    'Mella', 'Segundo Frente', 'Tercer Frente', 'Guamá'
  ],
  'Guantánamo': [
    'Guantánamo', 'Baracoa', 'Maisí', 'Yateras', 'Imías', 'San Antonio del Sur', 
    'Manuel Tames', 'Caimanera', 'El Salvador', 'Niceto Pérez'
  ],
  'Isla de la Juventud': [
    'Nueva Gerona'
  ]
};

export default function Dashboard() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, loading, isPlatformOwner, isAdmin } = useAuth();
  const isPlatformAdminBypass = isPlatformOwner || isAdmin;
  
  // Platform owner might be managing a specific store passed in URL
  const manageStoreId = searchParams.get('manageStoreId');
  const selectedUserStoreId = searchParams.get('selectedStoreId');
  const forceStoreView = !!manageStoreId || searchParams.get('storeId') === 'active';
  const showPlatformOwnerView = isPlatformOwner && !forceStoreView;

  // If platform owner is forcing store view, we use that storeId. Otherwise, use the user's store.
  const effectiveStoreUid = (isPlatformOwner && manageStoreId) ? undefined : user?.uid;
  const { store: userStore, loading: loadingStore } = useUserStore(effectiveStoreUid, selectedUserStoreId);
  const { stores: userStoresList } = useUserStores(user?.uid);
  
  // Initialize targetStore immediately from local cache so store never vanishes or falls back to generic
  const [targetStore, setTargetStore] = useState<any>(() => {
    const idToFind = manageStoreId || selectedUserStoreId;
    if (idToFind) {
      const allLocal = getAllStoresFromOfflineCache();
      const match = allLocal.find((s: Store) => s.id === idToFind || s.slug === idToFind);
      if (match) return match;
      const userLocals = getLocalUserStores();
      const userMatch = userLocals.find((s: Store) => s.id === idToFind || s.slug === idToFind);
      if (userMatch) return userMatch;
      if (isDemoOrTrialStore(idToFind)) {
        return getDemoOrTrialStore(idToFind);
      }
    }
    return null;
  });
  const [loadingTarget, setLoadingTarget] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [isTrialManagerOpen, setIsTrialManagerOpen] = useState(false);

  // Fetch target store if managing a specific one, with 0ms local fallback
  useEffect(() => {
    const idToFind = manageStoreId || selectedUserStoreId;
    if (idToFind) {
      // 1. Stale-first: Immediate local resolution
      const allLocal = getAllStoresFromOfflineCache();
      let match = allLocal.find((s: Store) => s.id === idToFind || s.slug === idToFind);
      if (!match) {
        const userLocals = getLocalUserStores();
        match = userLocals.find((s: Store) => s.id === idToFind || s.slug === idToFind);
      }
      if (!match && isDemoOrTrialStore(idToFind)) {
        match = getDemoOrTrialStore(idToFind);
      }

      if (match) {
        setTargetStore(match);
      } else {
        // Fallback servidor local
        fetch(`/api/stores/${encodeURIComponent(idToFind)}`)
          .then(res => res.ok ? res.json() : null)
          .then(s => { if (s && s.id) setTargetStore(s); })
          .catch(() => {});
      }

      // 2. Revalidate live with Firestore
      setLoadingTarget(true);
      const q = query(collection(db, 'stores'), where('__name__', '==', idToFind));
      const unsub = onSnapshot(q, (snapshot) => {
        if (!snapshot.empty) {
          const docData = { id: snapshot.docs[0].id, ...snapshot.docs[0].data() };
          setTargetStore(docData);
          saveUserStoreLocally(docData as Store);
        }
        setLoadingTarget(false);
      }, (_error) => {
        setLoadingTarget(false);
      });
      return unsub;
    } else {
      setTargetStore(null);
    }
  }, [manageStoreId, selectedUserStoreId]);

  const activeStore = targetStore || userStore;
  const isLoading = loading || (user && (loadingStore || loadingTarget));

  // Store Creation Flow State
  const createStoreParam = searchParams.get('createStore') === 'true';
  const [createStoreName, setCreateStoreName] = useState('');
  const [createStoreSlug, setCreateStoreSlug] = useState('');
  const [createStoreDesc, setCreateStoreDesc] = useState('');
  const [createOwnerPhone, setCreateOwnerPhone] = useState('');
  const [createProvince, setCreateProvince] = useState('La Habana');
  const [createMunicipality, setCreateMunicipality] = useState('Plaza de la Revolución');
  const [createLocality, setCreateLocality] = useState('');
  const [createStoreCoords, setCreateStoreCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [isDetectingCreateGps, setIsDetectingCreateGps] = useState(false);
  const [isTrialStoreType, setIsTrialStoreType] = useState(true);
  const [launchImmediatelyOnCreate, setLaunchImmediatelyOnCreate] = useState(false);
  const [isLaunchingFromShareModal, setIsLaunchingFromShareModal] = useState(false);
  const [isSubmittingStore, setIsSubmittingStore] = useState(false);
  const [createdShareStore, setCreatedShareStore] = useState<{
    name: string;
    slug: string;
    locationStr: string;
    isTrial: boolean;
    storeId: string;
    isLaunched: boolean;
  } | null>(null);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);

  // Calculate current trial count for user
  const userTrials = userStoresList.filter(s => s.isTrial);
  const userRealStores = userStoresList.filter(s => !s.isTrial);
  const canCreateMoreTrials = userTrials.length < 3;

  // Sync municipality options when province changes
  useEffect(() => {
    const availableMunis = CUBAN_PROVINCES_MUNICIPALITIES[createProvince] || [];
    if (availableMunis.length > 0) {
      if (!availableMunis.includes(createMunicipality)) {
        setCreateMunicipality(availableMunis[0]);
      }
    } else {
      setCreateMunicipality('');
    }
  }, [createProvince]);

  // Auto-generate slug from name seamlessly
  useEffect(() => {
    if (createStoreName) {
      const gSlug = createStoreName
        .toLowerCase()
        .trim()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '') // Remove accents
        .replace(/[^a-z0-9\s-]/g, '')    // Remove special chars
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-');
      setCreateStoreSlug(gSlug);
    }
  }, [createStoreName]);

  const handleCreateStoreSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createStoreName.trim() || !createOwnerPhone.trim() || !createMunicipality.trim()) {
      toast.error('¡Oye asere! Rellena el nombre de tu negocio, teléfono y municipio para montar tu tienda.');
      return;
    }

    if (isTrialStoreType && userTrials.length >= 3) {
      toast.error('¡Asere, ya tienes 3 tiendas de prueba creadas! Convierte una a real o elimina una para crear otra.');
      return;
    }

    setIsSubmittingStore(true);
    try {
      // Clean and ensure unique slug automatically
      let finalSlug = (createStoreSlug.trim() || createStoreName.toLowerCase().trim())
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-');

      if (!finalSlug) {
        finalSlug = `tienda-${Math.random().toString(36).substring(2, 7)}`;
      }

      // Check slug uniqueness against local cache first (0ms)
      const existingAll = getAllStoresFromOfflineCache();
      const slugExistsLocally = existingAll.some(s => s.slug === finalSlug);
      if (slugExistsLocally) {
        finalSlug = `${finalSlug}-${Math.floor(100 + Math.random() * 900)}`;
      }

      // Quick non-blocking cloud slug check (max 1.2s timeout)
      try {
        const slugQuery = query(collection(db, 'stores'), where('slug', '==', finalSlug));
        const slugPromise = getDocs(slugQuery);
        const timeoutPromise = new Promise<null>((res) => setTimeout(() => res(null), 1200));
        const slugSnap: any = await Promise.race([slugPromise, timeoutPromise]);
        if (slugSnap && !slugSnap.empty) {
          finalSlug = `${finalSlug}-${Math.floor(100 + Math.random() * 900)}`;
        }
      } catch (slugErr) {
        // Safe fallback to locally verified slug
      }

      const now = Date.now();
      const trialDurationDays = 14;
      const trialEndsAt = isTrialStoreType ? now + (trialDurationDays * 24 * 60 * 60 * 1000) : null;
      const newStoreId = 'store_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 7);

      const resolvedCoords =
        createStoreCoords ||
        resolveStoreCoordinates({
          location: {
            province: createProvince.trim(),
            municipality: createMunicipality.trim(),
            locality: createLocality.trim(),
          },
        } as any);

      const storeData: any = {
        id: newStoreId,
        name: createStoreName.trim(),
        slug: finalSlug,
        description: createStoreDesc.trim(),
        logo: '/icon.svg',
        storeImage: '/icon.svg',
        banner: '/icon.svg',
        ownerId: user?.uid || 'user_owner',
        ownerName: user?.displayName || 'Propietario',
        ownerPhone: createOwnerPhone.trim(),
        location: {
          province: createProvince.trim(),
          municipality: createMunicipality.trim(),
          locality: createLocality.trim(),
          address: `${createLocality ? `${createLocality}, ` : ''}${createMunicipality}, ${createProvince}, Cuba`,
          ...(resolvedCoords ? { coordinates: resolvedCoords } : {}),
        },
        commissionRate: 5,
        active: launchImmediatelyOnCreate,
        launchedAt: launchImmediatelyOnCreate ? now : null,
        featured: false,
        isTrial: isTrialStoreType,
        trialEndsAt: trialEndsAt,
        createdAt: now,
        settings: {
          name: createStoreName.trim(),
          description: createStoreDesc.trim(),
          logo: '/icon.svg',
          banner: '/icon.svg',
          storeImage: '/icon.svg',
          phone: createOwnerPhone.trim(),
          whatsappNumber: createOwnerPhone.replace(/\D/g, ''),
          address: `${createLocality ? `${createLocality}, ` : ''}${createMunicipality}, ${createProvince}, Cuba`,
          email: user?.email || '',
          cupPaymentInstructions: 'Pagar via Transfermóvil',
          mlcPaymentInstructions: 'Pagar via Transferencia MLC',
          mainCurrency: 'CUP',
          enabledCurrencies: ['CUP', 'MLC', 'USD', 'EUR', 'ZELLE'],
          exchangeRates: { 'CUP': 1, 'MLC': 270, 'USD': 320, 'EUR': 340, 'ZELLE': 320 },
          activePaymentMethods: ['transfer', 'cash', 'zelle'],
          affiliateSystemEnabled: false,
          affiliateMode: 'recommendation',
          zelleInstructions: 'Transferir vía Zelle en USD al correo oficial de la tienda.',
          homeDeliveryEnabled: true,
          homeDeliveryPriceType: 'by_distance',
          homeDeliveryBasePrice: 200,
          homeDeliveryPricePerKm: 50,
          homeDeliveryMaxDistance: 30,
          homeDeliveryPrice: 200,
          homeDeliveryPlaces: `${createMunicipality}, ${createProvince}`,
          homeDeliveryZones: [],
          thermalPaperWidth: '58mm',
          thermalFooterMessage: 'Gracias por su compra en PaTí',
        }
      };

      // 1. SAVE LOCALLY IMMEDIATELY (0ms - guarantees store is never stuck!)
      saveUserStoreLocally(storeData);
      setTargetStore(storeData);

      // 2. ATTEMPT SERVER API SYNC (guarantees cross-device availability on any link/tab)
      try {
        const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
        await fetch('/api/stores', {
          method: 'POST',
          headers,
          body: JSON.stringify(storeData)
        });
      } catch (srvErr) {
        console.warn('Server store sync deferred:', srvErr);
      }

      // 3. ATTEMPT CLOUD SYNC IN BACKGROUND / WITH FAST TIMEOUT (non-blocking)
      const cloudSync = async () => {
        try {
          await setDoc(doc(db, 'stores', newStoreId), storeData, { merge: true });
        } catch (cloudErr) {
          console.warn('Deferred / offline cloud store registration:', cloudErr);
        }
      };
      // Give cloud 1.5s max, don't keep user waiting
      await Promise.race([
        cloudSync(),
        new Promise((resolve) => setTimeout(resolve, 1500))
      ]);

      // 3. Clear URL search params so creation form disappears and shows dashboard/store
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('createStore');
      nextParams.set('selectedStoreId', newStoreId);
      nextParams.set('manageStoreId', newStoreId);
      nextParams.set('storeId', 'active');
      setSearchParams(nextParams, { replace: true });

      // 4. Open the official Share / Launch Modal
      setCreatedShareStore({
        name: createStoreName.trim(),
        slug: finalSlug,
        locationStr: `${createMunicipality}, ${createProvince}`,
        isTrial: isTrialStoreType,
        storeId: newStoreId,
        isLaunched: launchImmediatelyOnCreate
      });
      setIsShareModalOpen(true);

      if (!launchImmediatelyOnCreate) {
        toast.success(
          `¡Tienda "${createStoreName.trim()}" creada en Modo Preparación! Crea tus productos, ajusta la configuración y lánzala cuando estés listo.`
        );
      } else if (isTrialStoreType) {
        toast.success(`¡Tienda de prueba "${createStoreName.trim()}" creada y lanzada con 14 días activos! 🇨🇺🚀`);
      } else {
        toast.success('¡Qué clase de negocio, asere! Tu tienda "PaTí" fue creada y ya está en vivo en la Plaza.');
      }
    } catch (error) {
      console.error(error);
      toast.error('No se pudo registrar la tienda, asere.');
    } finally {
      setIsSubmittingStore(false);
    }
  };

  const [platformSettings, setPlatformSettings] = useState<Partial<PlatformSettings> | null>(null);
  const [platformLogo, setPlatformLogo] = useState<string>('');
  const [platformName, setPlatformName] = useState<string>('');
  const [currentPlatformVer, setCurrentPlatformVer] = useState<string>('');
  const [allReleases, setAllReleases] = useState<any[]>([]);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [activeRelease, setActiveRelease] = useState<any | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sendingSelfAlert, setSendingSelfAlert] = useState<'whatsapp' | 'sms' | null>(null);
  const [activeStoreCommMetrics, setActiveStoreCommMetrics] = useState<{
    pendingCUP: number;
    oldestOrderAt: number | null;
  }>({ pendingCUP: 0, oldestOrderAt: null });

  const welcomeTourStartRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    fetch('/api/platform-settings')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setPlatformSettings(data);
      })
      .catch(() => {});

    const onPlatChanged = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail) setPlatformSettings((prev) => ({ ...(prev || {}), ...detail }));
    };
    window.addEventListener('pati_platform_settings_changed', onPlatChanged);

    const unsubPlat = onSnapshot(
      doc(db, 'platform_settings', 'global'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<PlatformSettings>;
          setPlatformSettings((prev) => ({ ...(prev || {}), ...data }));
          setPlatformLogo((data as any)?.logo || '');
          setPlatformName((data as any)?.name || '');
          setCurrentPlatformVer((data as any)?.currentVersion || '1.2.0');
          setAllReleases((data as any)?.releases || []);
        }
      },
      (_err) => {
        // Silently preserve offline dashboard settings
      }
    );
    return () => {
      window.removeEventListener('pati_platform_settings_changed', onPlatChanged);
      unsubPlat();
    };
  }, []);

  // Carga ligera de comisiones pendientes del comercio activo para alertar plazo vencido / umbral
  useEffect(() => {
    let active = true;
    if (showPlatformOwnerView || !activeStore?.id) {
      setActiveStoreCommMetrics({ pendingCUP: 0, oldestOrderAt: null });
      return;
    }
    const lastSettledAt = typeof activeStore.lastSettlementDate === 'number' ? activeStore.lastSettlementDate : 0;
    const rate = Number(activeStore.commissionRate ?? 5);
    const settledCUP = Number(activeStore.settledCommissionCUP || 0);
    const waivedCUP = Number(activeStore.commissionWaivedCUP || 0);

    getDocs(query(collection(db, 'orders'), where('storeId', '==', activeStore.id)))
      .then((snap) => {
        if (!active) return;
        let salesCUP = 0;
        let oldestOrderAt: number | null = null;
        snap.forEach((docSnap) => {
          const ord = docSnap.data() as any;
          if (ord.status === 'cancelled' || ord.status === 'cancelado') return;
          salesCUP += Number(ord.totalCUP || ord.total || 0);
          const rawCreated = ord.createdAt;
          const createdMs =
            typeof rawCreated === 'number'
              ? rawCreated
              : typeof rawCreated?.toMillis === 'function'
              ? rawCreated.toMillis()
              : Date.parse(String(rawCreated || '')) || 0;
          if (createdMs > 0 && createdMs >= lastSettledAt) {
            if (oldestOrderAt === null || createdMs < oldestOrderAt) {
              oldestOrderAt = createdMs;
            }
          }
        });
        const commissionCUP = Math.round((salesCUP * rate) / 100);
        setActiveStoreCommMetrics({
          pendingCUP: Math.max(0, commissionCUP - settledCUP - waivedCUP),
          oldestOrderAt,
        });
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [
    showPlatformOwnerView,
    activeStore?.id,
    activeStore?.commissionRate,
    activeStore?.settledCommissionCUP,
    activeStore?.commissionWaivedCUP,
    activeStore?.lastSettlementDate,
  ]);

  // Notificación automática 1 vez al día si la suscripción/prueba está por vencer o vencida
  useEffect(() => {
    if (showPlatformOwnerView || !activeStore?.id) return;
    const summary = getEffectiveStorePlanSummary(activeStore, platformSettings?.saasPlanPricing);
    if (!summary.isExpiringSoon && !summary.isExpired) return;
    const todayKey = `pati_sub_alert_toast_${activeStore.id}_${new Date().toISOString().slice(0, 10)}`;
    if (typeof window !== 'undefined' && localStorage.getItem(todayKey)) return;
    try {
      localStorage.setItem(todayKey, '1');
    } catch {}
    const msg = summary.isExpired
      ? `Tu suscripción (${summary.plan.name}) en ${activeStore.name} ha vencido. Puedes seguir vendiendo, pero dar alta a productos o inventario está bloqueado hasta renovar.`
      : `Tu plan (${summary.plan.name}) en ${activeStore.name} vence en ${summary.daysRemaining} día(s).`;
    toast.warning(msg, {
      duration: 8000,
      action: {
        label: 'Renovar',
        onClick: () => navigate('/Dashboard/settings#suscripcion'),
      },
    });
  }, [activeStore?.id, activeStore?.subscriptionPlan, activeStore?.subscriptionExpiresAt, activeStore?.trialEndsAt, showPlatformOwnerView, platformSettings?.saasPlanPricing]);

  useEffect(() => {
    if (currentPlatformVer) {
      const lastSeen = localStorage.getItem('pati_last_seen_version');
      if (lastSeen !== currentPlatformVer) {
        // Encontrar noticia de actualización que calce con esta versión, o en su defecto la primera de la lista
        const matchingRel = allReleases.find(r => r.version === currentPlatformVer) || allReleases[0];
        if (matchingRel) {
          setActiveRelease(matchingRel);
          const timer = setTimeout(() => {
            setShowUpdateModal(true);
          }, 1500);
          return () => clearTimeout(timer);
        }
      }
    }
  }, [currentPlatformVer, allReleases]);

  const handleLogout = async () => {
    try {
      await logout();
      toast.success('Sesión cerrada');
      navigate('/');
    } catch (error) {
      toast.error('Error al cerrar sesión');
    }
  };

  const handleSwitchAccount = async () => {
    try {
      const res = await switchGoogleAccount();
      if (res?.user) {
        toast.success(`Sesión cambiada a ${res.user.displayName || res.user.email}`);
        navigate('/Dashboard');
      }
    } catch (error) {
      toast.error('No se pudo cambiar de cuenta');
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!user) {
    const enterDemoPanel = () => {
      const res = loginAsDemoMerchant('Emprendedor Demo');
      if (res?.user) {
        toast.success('Panel Demo Oficial activado. Explora productos, escalas y pedidos de prueba.');
        navigate(`/Dashboard?manageStoreId=${encodeURIComponent(TRIAL_STORE_ID)}&selectedStoreId=${encodeURIComponent(TRIAL_STORE_ID)}&storeId=active`);
      }
    };

    const enterTrialCreation = () => {
      const res = loginAsDemoMerchant('Emprendedor Prueba 14D');
      if (res?.user) {
        toast.success('Acceso directo de Prueba 14 Días activado (sin cuenta Google).');
        navigate('/Dashboard?createStore=true');
      }
    };

    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
        <Card className="w-full max-w-md border border-border shadow-2xl rounded-3xl overflow-hidden bg-card">
          <CardHeader className="text-center pb-4">
            <div className="h-14 w-14 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center mx-auto mb-3">
              <StoreLucideIcon className="h-7 w-7" />
            </div>
            <CardTitle className="text-xl font-black">
              {createStoreParam ? 'Crea tu Tienda de Prueba (14 Días)' : 'Panel de Tienda y Demo PaTí'}
            </CardTitle>
            <CardDescription className="text-xs leading-relaxed">
              {createStoreParam
                ? 'Puedes crear y probar tu tienda de 14 días al instante sin depender de Google, o iniciar sesión con Google para respaldo automático en la nube.'
                : 'Explora el Panel Demo Oficial ya poblado o crea tu tienda de prueba de 14 días sin registro obligatorio. Con Google activas sincronización multi-dispositivo.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {createStoreParam ? (
              <>
                <Button
                  type="button"
                  className="w-full h-11 rounded-xl font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 gap-2 text-xs"
                  onClick={enterTrialCreation}
                >
                  <FlaskConical className="h-4 w-4 shrink-0" />
                  Crear Tienda de Prueba 14 Días (Sin Google)
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full h-11 rounded-xl font-bold border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 gap-2 text-xs"
                  onClick={enterDemoPanel}
                >
                  <StoreLucideIcon className="h-4 w-4 shrink-0" />
                  Explorar Panel Demo Oficial (PaTí Vedado)
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  className="w-full h-11 rounded-xl font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 gap-2 text-xs"
                  onClick={enterDemoPanel}
                >
                  <StoreLucideIcon className="h-4 w-4 shrink-0" />
                  Explorar Panel Demo Oficial (Sin Registro)
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full h-11 rounded-xl font-bold border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 gap-2 text-xs"
                  onClick={enterTrialCreation}
                >
                  <FlaskConical className="h-4 w-4 shrink-0" />
                  Crear Tienda de Prueba 14 Días (Sin Google)
                </Button>
              </>
            )}

            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-[10px] uppercase tracking-wider font-bold">
                <span className="bg-card px-2 text-muted-foreground">O respaldo en la nube</span>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              className="w-full h-11 rounded-xl font-bold border-emerald-600/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 gap-2 text-xs"
              onClick={() => loginWithGoogle('customer')}
            >
              <LogIn className="h-4 w-4" />
              Iniciar Sesión con Google
            </Button>

            <div className="rounded-xl bg-secondary/50 border border-border px-3 py-2.5 text-[11px] text-muted-foreground leading-relaxed">
              <strong className="text-foreground">Modo Demo vs. Tienda Real:</strong> En acceso sin registro guardas todo al instante en este navegador. En una Tienda Real con Google sincronizas inventario y pedidos entre teléfonos.
            </div>

            <Link to="/plaza" className="block pt-1">
              <Button variant="ghost" className="w-full h-10 rounded-xl text-xs font-semibold">
                <ArrowLeft className="h-4 w-4 mr-1.5" />
                Volver al Catálogo Público
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Determinar si entra en flujo de creación de tienda (únicamente si se solicita explícitamente o si es usuario sin tienda ni tienda seleccionada para administrar)
  const isCreatingNewStore = createStoreParam || (!isPlatformOwner && !activeStore && !manageStoreId && !selectedUserStoreId);

  if (isCreatingNewStore) {
    return (
      <div className="min-h-screen w-full max-w-full overflow-x-clip bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-3 sm:p-4 py-8 sm:py-12 md:p-8 relative">
        <div className="w-full max-w-2xl flex flex-wrap items-center justify-between gap-2 mb-4 sm:mb-6">
          <div className="flex items-center gap-2 sm:gap-3">
            <Link to="/plaza">
              <Button variant="outline" className="h-10 rounded-xl px-4 text-xs font-black uppercase tracking-widest bg-white dark:bg-slate-900 border-slate-200">
                <ArrowLeft className="h-4 w-4 mr-2" /> Volver a la Plaza
              </Button>
            </Link>
            <ThemeToggle />
          </div>
          <UserProfileDialog />
        </div>

        <Card className="w-full max-w-2xl border-2 border-slate-100 dark:border-slate-800 shadow-2xl rounded-[2.5rem] overflow-hidden bg-white dark:bg-slate-900">
          <CardHeader className="bg-slate-50/60 dark:bg-slate-800/50 border-b-2 border-slate-100 dark:border-slate-800 p-8 md:p-10 text-center">
            <div className="h-16 w-16 bg-primary/10 rounded-3xl flex items-center justify-center mx-auto mb-4 text-primary animate-pulse">
              <StoreLucideIcon className="h-8 w-8 text-primary" />
            </div>
            <CardTitle className="text-3xl font-black uppercase italic tracking-tighter text-slate-900 dark:text-white">
              Crea tu Tienda <span className="normal-case">PaTí</span> 🇨🇺
            </CardTitle>
            <CardDescription className="text-slate-500 dark:text-slate-400 font-medium mt-2 text-sm max-w-md mx-auto">
              Diseña y lanza tu propia plaza digital de productos en minutos. Llena los datos básicos para configurar tu tienda personalizada.
            </CardDescription>
            {user?.uid?.startsWith('demo_merchant_') && (
              <div className="mt-4 flex flex-col sm:flex-row items-center justify-center gap-2 text-[11px] bg-amber-500/10 border border-amber-500/30 rounded-2xl px-4 py-2.5 text-amber-800 dark:text-amber-300">
                <span>
                  <strong>Prueba 14 Días en modo local:</strong> lista para usar sin cuenta Google.
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 rounded-lg text-[10px] font-black border-amber-500/40"
                  onClick={() => navigate(`/Dashboard?manageStoreId=${encodeURIComponent(TRIAL_STORE_ID)}&selectedStoreId=${encodeURIComponent(TRIAL_STORE_ID)}&storeId=active`)}
                >
                  Ver Panel Demo ya poblado
                </Button>
              </div>
            )}
          </CardHeader>
          <CardContent className="p-8 md:p-10">
            <form onSubmit={handleCreateStoreSubmit} className="space-y-6">
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                
                {/* Store Name */}
                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-slate-500">
                    Nombre de tu Negocio *
                  </Label>
                  <Input
                    required
                    placeholder="e.g. Mi Combo Cubano, El Bodegón Criollo"
                    className="h-12 bg-slate-50 dark:bg-slate-950 border-2 border-slate-150 rounded-2xl font-black text-slate-900 dark:text-white"
                    value={createStoreName}
                    onChange={(e) => setCreateStoreName(e.target.value)}
                  />
                </div>

                {/* Enlace de tu tienda */}
                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-slate-500">
                    Enlace de tu Tienda (Slug Url) *
                  </Label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[10px] font-black text-slate-450 dark:text-slate-400 font-mono">
                      /store/
                    </span>
                    <Input
                      required
                      placeholder="mi-combo-cubano"
                      className="h-12 pl-16 bg-slate-50 dark:bg-slate-950 border-2 border-slate-150 rounded-2xl font-black text-slate-900 dark:text-white font-mono lowercase"
                      value={createStoreSlug}
                      onChange={(e) => {
                        const cleaned = e.target.value
                          .normalize('NFD')
                          .replace(/[\u0300-\u036f]/g, '')
                          .toLowerCase()
                          .replace(/\s+/g, '-')
                          .replace(/[^a-z0-9-]/g, '');
                        setCreateStoreSlug(cleaned);
                      }}
                    />
                  </div>
                </div>

                {/* WhatsApp */}
                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-slate-500">
                    Teléfono / WhatsApp * (sin el +)
                  </Label>
                  <Input
                    required
                    maxLength={15}
                    placeholder="e.g. 5351234567"
                    className="h-12 bg-slate-50 dark:bg-slate-950 border-2 border-slate-150 rounded-2xl font-black text-slate-900 dark:text-white font-mono"
                    value={createOwnerPhone}
                    onChange={(e) => setCreateOwnerPhone(e.target.value.replace(/\D/g, ''))}
                  />
                </div>

                {/* Province */}
                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-slate-500">
                    Provincia *
                  </Label>
                  <select
                    className="flex w-full h-12 bg-slate-50 dark:bg-slate-950 border-2 border-slate-150 dark:border-slate-800 rounded-2xl font-black text-slate-900 dark:text-white text-sm px-4 focus:outline-none focus:ring-0"
                    value={createProvince}
                    onChange={(e) => setCreateProvince(e.target.value)}
                  >
                    {[
                      'La Habana', 'Pinar del Río', 'Artemisa', 'Mayabeque', 'Matanzas', 
                      'Cienfuegos', 'Villa Clara', 'Sancti Spíritus', 'Ciego de Ávila', 
                      'Camagüey', 'Las Tunas', 'Holguín', 'Granma', 'Santiago de Cuba', 
                      'Guantánamo', 'Isla de la Juventud'
                    ].map(prov => (
                      <option key={prov} value={prov}>{prov}</option>
                    ))}
                  </select>
                </div>

                {/* Municipio */}
                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-slate-500">
                    Municipio *
                  </Label>
                  <select
                    className="flex w-full h-12 bg-slate-50 dark:bg-slate-950 border-2 border-slate-150 dark:border-slate-800 rounded-2xl font-black text-slate-900 dark:text-white text-sm px-4 focus:outline-none focus:ring-0"
                    value={createMunicipality}
                    onChange={(e) => setCreateMunicipality(e.target.value)}
                  >
                    {(CUBAN_PROVINCES_MUNICIPALITIES[createProvince] || ['Plaza de la Revolución']).map(muni => (
                      <option key={muni} value={muni}>{muni}</option>
                    ))}
                  </select>
                </div>

                {/* Localidad / Reparto */}
                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-slate-500">
                    Localidad / Reparto (Opcional)
                  </Label>
                  <Input
                    autoComplete="new-locality-field"
                    name="custom_create_locality"
                    placeholder="e.g. Vedado, Reparto San Matías"
                    className="h-12 bg-slate-50 dark:bg-slate-950 border-2 border-slate-150 rounded-2xl font-black text-slate-900 dark:text-white"
                    value={createLocality}
                    onChange={(e) => setCreateLocality(e.target.value)}
                  />
                </div>

                {/* GPS opcional de tienda al crear */}
                <div className="md:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-xs">
                    <span className="font-bold text-foreground block">
                      Punto GPS para calcular envíos por kilómetro
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {createStoreCoords
                        ? `GPS exacto guardado (${createStoreCoords.lat.toFixed(5)}, ${createStoreCoords.lng.toFixed(5)})`
                        : 'Si estás en tu negocio ahora mismo puedes fijar el punto exacto, o usaremos el centro de tu municipio.'}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isDetectingCreateGps}
                    onClick={() => {
                      if (!navigator.geolocation) {
                        toast.error('Tu navegador no soporta GPS');
                        return;
                      }
                      setIsDetectingCreateGps(true);
                      navigator.geolocation.getCurrentPosition(
                        (pos) => {
                          setIsDetectingCreateGps(false);
                          setCreateStoreCoords({
                            lat: Number(pos.coords.latitude.toFixed(6)),
                            lng: Number(pos.coords.longitude.toFixed(6)),
                          });
                          toast.success('Ubicación GPS exacta capturada para tu tienda');
                        },
                        () => {
                          setIsDetectingCreateGps(false);
                          toast.error('No se pudo obtener el GPS ahora. Usaremos el centro municipal.');
                        },
                        { enableHighAccuracy: true, timeout: 8000 }
                      );
                    }}
                    className="h-9 rounded-xl text-xs font-bold gap-1.5 shrink-0"
                  >
                    <Navigation className="w-3.5 h-3.5 text-emerald-600" />
                    {isDetectingCreateGps ? 'Detectando...' : createStoreCoords ? 'Actualizar GPS' : 'Fijar GPS Actual'}
                  </Button>
                </div>

              </div>

              {/* Tipo de Tienda: Prueba (Sandbox) vs Real */}
              <div className="p-5 rounded-3xl bg-slate-100 dark:bg-slate-950 border-2 border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <FlaskConical className="h-5 w-5 text-amber-500" />
                    <div>
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                        Modalidad de la Tienda
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                        Puedes crear hasta 3 tiendas de prueba para testear productos y búsquedas globales.
                      </p>
                    </div>
                  </div>
                  <Badge className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 font-black text-[9px] uppercase">
                    {userTrials.length}/3 Tiendas de Prueba
                  </Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setIsTrialStoreType(true)}
                    disabled={!canCreateMoreTrials}
                    className={cn(
                      "p-4 rounded-2xl border-2 text-left transition-all flex flex-col justify-between",
                      isTrialStoreType 
                        ? "bg-amber-500/10 border-amber-500 text-amber-400 dark:text-amber-300 shadow-md" 
                        : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300",
                      !canCreateMoreTrials && "opacity-50 cursor-not-allowed"
                    )}
                  >
                    <div className="flex items-center justify-between w-full mb-1">
                      <span className="font-black text-xs uppercase tracking-wider text-slate-900 dark:text-white">
                        🧪 Tienda de Prueba (14 Días)
                      </span>
                      {isTrialStoreType && <span className="text-xs font-black text-amber-500">● Seleccionado</span>}
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed font-medium">
                      Ideal para experimentar con catálogos, comparar precios y luego decidir si dejarla como real.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsTrialStoreType(false)}
                    className={cn(
                      "p-4 rounded-2xl border-2 text-left transition-all flex flex-col justify-between",
                      !isTrialStoreType 
                        ? "bg-emerald-500/10 border-emerald-500 text-emerald-400 dark:text-emerald-300 shadow-md" 
                        : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300"
                    )}
                  >
                    <div className="flex items-center justify-between w-full mb-1">
                      <span className="font-black text-xs uppercase tracking-wider text-slate-900 dark:text-white">
                        ⭐️ Tienda Oficial Directa
                      </span>
                      {!isTrialStoreType && <span className="text-xs font-black text-emerald-500">● Seleccionado</span>}
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed font-medium">
                      Negocio real definitivo listo para vender y cobrar comisiones directas a la plataforma.
                    </p>
                  </button>
                </div>
              </div>

              {/* Control de Salida al Mercado */}
              <div className="p-5 rounded-3xl bg-slate-100 dark:bg-slate-950 border-2 border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Rocket className="h-5 w-5 text-emerald-600" />
                    <div>
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                        Control de Lanzamiento al Mercado
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                        Decide si deseas preparar tus productos y ajustes en privado antes de hacer visible la tienda.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setLaunchImmediatelyOnCreate(false)}
                    className={cn(
                      "p-4 rounded-2xl border-2 text-left transition-all flex flex-col justify-between",
                      !launchImmediatelyOnCreate
                        ? "bg-amber-500/10 border-amber-500 shadow-md"
                        : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300"
                    )}
                  >
                    <div className="flex items-center justify-between w-full mb-1">
                      <span className="font-black text-xs uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Lock className="h-3.5 w-3.5 text-amber-500" /> Preparar en Borrador
                      </span>
                      {!launchImmediatelyOnCreate && <span className="text-[10px] font-black text-amber-600 dark:text-amber-400">● Recomendado</span>}
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed font-medium">
                      La tienda se crea privada. Cargas productos, precios, envíos y verificas la Vista Previa antes de salir al mercado.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLaunchImmediatelyOnCreate(true)}
                    className={cn(
                      "p-4 rounded-2xl border-2 text-left transition-all flex flex-col justify-between",
                      launchImmediatelyOnCreate
                        ? "bg-emerald-500/10 border-emerald-500 shadow-md"
                        : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300"
                    )}
                  >
                    <div className="flex items-center justify-between w-full mb-1">
                      <span className="font-black text-xs uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Rocket className="h-3.5 w-3.5 text-emerald-600" /> Lanzar de Inmediato
                      </span>
                      {launchImmediatelyOnCreate && <span className="text-[10px] font-black text-emerald-600 dark:text-emerald-400">● En Vivo</span>}
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed font-medium">
                      Publica la tienda automáticamente en la Plaza Central desde el primer instante.
                    </p>
                  </button>
                </div>
              </div>

              {/* Description */}
              <div className="space-y-2">
                <Label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-slate-500">
                  Descripción o Slogan del Negocio *
                </Label>
                <Textarea
                  required
                  rows={3}
                  placeholder="Explícales a tus clientes qué vendes (e.g., combos cárnicos de excelencia, verduras frescas, aseo nacional e importado)."
                  className="bg-slate-50 dark:bg-slate-950 border-2 border-slate-150 rounded-2xl font-medium text-slate-800 dark:text-slate-200 text-xs p-4"
                  value={createStoreDesc}
                  onChange={(e) => setCreateStoreDesc(e.target.value)}
                />
              </div>

              <div className="flex gap-4 pt-4">
                {activeStore || isPlatformOwner ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1 h-12 rounded-xl text-xs font-black uppercase tracking-widest border border-slate-200"
                    onClick={() => {
                      const nextParams = new URLSearchParams();
                      searchParams.forEach((val, key) => {
                        if (key !== 'createStore') {
                          nextParams.set(key, val);
                        }
                      });
                      setSearchParams(nextParams, { replace: true });
                    }}
                  >
                    Cancelar
                  </Button>
                ) : null}
                <Button
                  type="submit"
                  disabled={isSubmittingStore}
                  className="flex-1 h-12 rounded-xl text-xs font-black uppercase tracking-widest bg-primary hover:bg-primary/90 text-white shadow-xl shadow-primary/20"
                >
                  {isSubmittingStore ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" /> Creando Tu Tienda...
                    </>
                  ) : launchImmediatelyOnCreate ? (
                    <>Crear y Lanzar Tienda <span className="normal-case">PaTí</span> 🚀</>
                  ) : (
                    <>Crear en Preparación (Privada)</>
                  )}
                </Button>
              </div>

            </form>
          </CardContent>
        </Card>

        {createdShareStore && (
          <StoreShareModal
            isOpen={isShareModalOpen}
            onClose={() => {
              setIsShareModalOpen(false);
              const nextParams = new URLSearchParams(searchParams);
              nextParams.delete('createStore');
              if (createdShareStore.storeId) {
                nextParams.set('manageStoreId', createdShareStore.storeId);
                nextParams.set('selectedStoreId', createdShareStore.storeId);
                nextParams.set('storeId', 'active');
              }
              setSearchParams(nextParams, { replace: true });
            }}
            storeName={createdShareStore.name}
            storeSlug={createdShareStore.slug}
            locationStr={createdShareStore.locationStr}
            isTrial={createdShareStore.isTrial}
            isLaunched={createdShareStore.isLaunched}
            isLaunchingNow={isLaunchingFromShareModal}
            onGoToDashboard={() => {
              setIsShareModalOpen(false);
              const nextParams = new URLSearchParams(searchParams);
              nextParams.delete('createStore');
              if (createdShareStore.storeId) {
                nextParams.set('manageStoreId', createdShareStore.storeId);
                nextParams.set('selectedStoreId', createdShareStore.storeId);
                nextParams.set('storeId', 'active');
              }
              setSearchParams(nextParams, { replace: true });
            }}
            onGoToProducts={() => {
              setIsShareModalOpen(false);
              const targetId = createdShareStore.storeId || activeStore?.id || '';
              if (targetId) {
                navigate(`/Dashboard/products?manageStoreId=${encodeURIComponent(targetId)}&selectedStoreId=${encodeURIComponent(targetId)}&storeId=active`);
              } else {
                navigate('/Dashboard/products');
              }
            }}
            onImportCatalog={() => {
              setIsShareModalOpen(false);
              const targetId = createdShareStore.storeId || activeStore?.id || '';
              if (targetId) {
                navigate(`/Dashboard/products?manageStoreId=${encodeURIComponent(targetId)}&selectedStoreId=${encodeURIComponent(targetId)}&storeId=active&openImport=1`);
              } else {
                navigate('/Dashboard/products?openImport=1');
              }
            }}
            onLaunchNow={async () => {
              const targetStoreObj =
                (targetStore?.id === createdShareStore.storeId ? targetStore : null) ||
                userStoresList.find((s) => s.id === createdShareStore.storeId) ||
                getAllStoresFromOfflineCache().find((s) => s.id === createdShareStore.storeId);
              if (!targetStoreObj) return;
              setIsLaunchingFromShareModal(true);
              try {
                const updated = await updateStoreMarketVisibility({ store: targetStoreObj, action: 'launch' });
                setTargetStore(updated);
                setCreatedShareStore((prev) => (prev ? { ...prev, isLaunched: true } : prev));
                toast.success(`¡"${updated.name}" ya salió al mercado en vivo! 🚀`);
              } catch (err: any) {
                toast.error(err?.message || 'No se pudo lanzar la tienda al mercado.');
              } finally {
                setIsLaunchingFromShareModal(false);
              }
            }}
          />
        )}
      </div>
    );
  }

  const previewStorePath = `/store/${activeStore?.slug || activeStore?.id || TRIAL_STORE_SLUG}`;

  const navItems: Array<{
    label: string;
    icon: any;
    path: string;
    featureKey?: SaasFeatureKey;
    planTag?: string;
  }> = showPlatformOwnerView ? [
    { label: 'Inicio', icon: Building2, path: '/Dashboard' },
    { label: 'Vista Previa Tienda', icon: ExternalLink, path: previewStorePath },
    { label: 'Finanzas & Liquidación', icon: DollarSign, path: '/Dashboard/finance' },
    { label: 'Comisiones Tiendas', icon: Percent, path: '/Dashboard/commissions' },
    { label: 'Catálogo & Empaques', icon: Package, path: '/Dashboard/products' },
    { label: 'Gestión de Precios', icon: Calculator, path: '/Dashboard/pricing' },
    { label: 'Categorías', icon: Layers, path: '/Dashboard/categories' },
    { label: 'Métricas Recharts', icon: TrendingUp, path: '/Dashboard/metrics' },
    { label: 'Negocios', icon: StoreIcon, path: '/Dashboard/stores' },
    { label: 'Marketing Kit', icon: Megaphone, path: '/Dashboard/marketing' },
    { label: 'Auditoría', icon: ShieldCheck, path: '/Dashboard/audit' },
    { label: 'Configuración', icon: Settings, path: '/Dashboard/platform-settings' },
    { label: 'Explorador', icon: SearchIcon, path: '/Dashboard/search' },
    { label: 'Soporte', icon: HelpCircle, path: '/Dashboard/help' },
  ] : [
    { label: 'Inicio', icon: LayoutDashboard, path: '/Dashboard', featureKey: 'core_store' },
    { label: 'Vista Previa Tienda', icon: ExternalLink, path: previewStorePath, featureKey: 'core_store' },
    { label: 'Finanzas & Cuadre', icon: DollarSign, path: '/Dashboard/finance', featureKey: 'finance_reports', planTag: 'Estándar' },
    { label: 'Rentabilidad & Precios', icon: BarChart3, path: '/Dashboard/profitability', featureKey: 'protected_pricing', planTag: 'Estándar' },
    { label: 'Métricas Recharts', icon: TrendingUp, path: '/Dashboard/metrics', featureKey: 'finance_reports', planTag: 'Estándar' },
    { label: 'Catálogo & Empaques', icon: Package, path: '/Dashboard/products', featureKey: 'core_store' },
    { label: 'Gestión de Precios', icon: Calculator, path: '/Dashboard/pricing', featureKey: 'protected_pricing', planTag: 'Estándar' },
    { label: 'Categorías', icon: Layers, path: '/Dashboard/categories', featureKey: 'core_store' },
    { label: 'Cupones & Promociones', icon: Tag, path: '/Dashboard/promotions', featureKey: 'promotions' },
    { label: 'Marketing Kit', icon: Megaphone, path: '/Dashboard/marketing', featureKey: 'core_store' },
    { label: 'Chat Clientes', icon: MessageCircle, path: '/Dashboard/chat', featureKey: 'core_store' },
    { label: 'Afiliados', icon: Users, path: '/Dashboard/affiliates', featureKey: 'affiliates_network', planTag: 'Pro+IA' },
    { label: 'Proveedores', icon: Building2, path: '/Dashboard/suppliers', featureKey: 'lots_consignment', planTag: 'Pro+IA' },
    { label: 'Almacén', icon: StoreIcon, path: '/Dashboard/inventory', featureKey: 'inventory_control', planTag: 'Estándar' },
    { label: 'Lotes & Fletes', icon: Boxes, path: '/Dashboard/lots', featureKey: 'lots_consignment', planTag: 'Pro+IA' },
    { label: 'Cierre de Día', icon: DollarSign, path: '/Dashboard/closing', featureKey: 'daily_closing', planTag: 'Estándar' },
    { label: 'Clientes', icon: UserIcon, path: '/Dashboard/clients', featureKey: 'core_store' },
    { label: 'Pedidos', icon: ShoppingCart, path: '/Dashboard/orders', featureKey: 'core_store' },
    { label: 'Despacho', icon: Truck, path: '/Dashboard/dispatch', featureKey: 'gps_dispatch', planTag: 'Pro+IA' },
    { label: 'Reseñas', icon: Star, path: '/Dashboard/reviews', featureKey: 'core_store' },
    { label: 'Multimedia', icon: Images, path: '/Dashboard/media', featureKey: 'core_store' },
    { label: 'Buscador Global', icon: SearchIcon, path: '/Dashboard/search', featureKey: 'core_store' },
    { label: 'Auditoría', icon: ShieldCheck, path: '/Dashboard/audit', featureKey: 'finance_reports', planTag: 'Estándar' },
    { label: 'Configuración', icon: Settings, path: '/Dashboard/settings', featureKey: 'core_store' },
    { label: 'Manual y Ayuda', icon: HelpCircle, path: '/Dashboard/help', featureKey: 'core_store' },
  ];

  const canPrintThermal = getPlanFeatureAccess(activeStore, 'thermal_printing', isPlatformAdminBypass, platformSettings?.saasPlanPricing).allowed;
  const canUseAi = getPlanFeatureAccess(activeStore, 'ai_assistant', isPlatformAdminBypass, platformSettings?.saasPlanPricing).allowed;

  const sidebarSettings = showPlatformOwnerView ? {
    name: 'Admin PaTí: Plaza',
    logo: '/assets/aistudio/logo_PaTi_7fc268d3.png',
  } : activeStore?.settings;

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-950 w-full max-w-full overflow-x-clip">
      <WelcomeTutorial
        userKey={user?.uid || user?.email || undefined}
        storeName={activeStore?.name}
        isPlatformOwnerView={showPlatformOwnerView}
        isReady={!isLoading && !!user && !isCreatingNewStore && (showPlatformOwnerView || !!activeStore)}
        hasBlockingModal={showUpdateModal || isShareModalOpen || isTrialManagerOpen || mobileMenuOpen}
        onNavigate={(path) => {
          const suffix = manageStoreId
            ? `?manageStoreId=${encodeURIComponent(manageStoreId)}`
            : selectedUserStoreId
              ? `?selectedStoreId=${encodeURIComponent(selectedUserStoreId)}`
              : '';
          navigate(`${path}${suffix}`);
        }}
        registerStart={(fn) => {
          welcomeTourStartRef.current = fn;
        }}
      />
      {/* Shared 3-line Hamburger Navigation & Tools Drawer */}
      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent side="left" className="p-0 w-72 max-w-[88vw] border-r-0 rounded-r-3xl">
          <Sidebar
            settings={sidebarSettings}
            navItems={navItems}
            location={location}
            onLogout={handleLogout}
            onSwitchAccount={handleSwitchAccount}
            isAdmin={showPlatformOwnerView}
            activeStore={activeStore}
            isAdminBypass={isPlatformAdminBypass}
            platformPricing={platformSettings?.saasPlanPricing}
            platformLogo={platformLogo}
            platformName={platformName}
            onItemClick={() => setMobileMenuOpen(false)}
            quickTools={
              <div className="pt-3 mt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-1.5">
                <p className="px-3 text-[9px] font-black uppercase tracking-[0.2em] text-slate-400">
                  Herramientas
                </p>
                {userStoresList.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setIsTrialManagerOpen(true);
                    }}
                    className="w-full justify-start gap-2.5 h-10 px-3 rounded-xl text-[10px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                  >
                    <FlaskConical className="h-4 w-4 shrink-0" />
                    <span>Mis Tiendas ({userTrials.length}/3)</span>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const prov = activeStore?.location?.province || '';
                    const muni = activeStore?.location?.municipality || '';
                    const slug = activeStore?.slug || activeStore?.id || '';
                    setMobileMenuOpen(false);
                    navigate(`/?province=${encodeURIComponent(prov)}&municipality=${encodeURIComponent(muni)}&highlightStore=${encodeURIComponent(slug)}&view=map`);
                  }}
                  className="w-full justify-start gap-2.5 h-10 px-3 rounded-xl text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300"
                >
                  <MapPin className="h-4 w-4 text-primary shrink-0" />
                  <span>Plaza & Mapa</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    welcomeTourStartRef.current?.();
                  }}
                  className="w-full justify-start gap-2.5 h-10 px-3 rounded-xl text-[10px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400"
                >
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span>Guía Admin</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const nextState = !isFullScreen;
                    setIsFullScreen(nextState);
                    setMobileMenuOpen(false);
                    toast.info(nextState ? 'Modo Pantalla Completa activado.' : 'Menú lateral restaurado.');
                  }}
                  className="w-full justify-start gap-2.5 h-10 px-3 rounded-xl text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300"
                >
                  {isFullScreen ? <Minimize2 className="h-4 w-4 text-amber-500 shrink-0" /> : <Maximize2 className="h-4 w-4 text-amber-500 shrink-0" />}
                  <span>{isFullScreen ? 'Restaurar Menú Lateral' : 'Pantalla Completa'}</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const latestRel = allReleases[0];
                    setMobileMenuOpen(false);
                    if (latestRel) {
                      setActiveRelease(latestRel);
                      setShowUpdateModal(true);
                    } else {
                      toast.info('No hay novedades registradas de v' + (currentPlatformVer || '1.1.0'));
                    }
                  }}
                  className="w-full justify-start gap-2.5 h-10 px-3 rounded-xl text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300"
                >
                  <GitBranch className="h-4 w-4 text-primary shrink-0" />
                  <span>Novedades PaTí v{currentPlatformVer || '1.1.0'}</span>
                </Button>
                <div className="pt-1 flex flex-wrap items-center gap-2 px-1">
                  <VpnStatusButton variant="header" />
                  <PWAInstallButton variant="header" />
                </div>
              </div>
            }
          />
        </SheetContent>
      </Sheet>

      {/* Desktop Sidebar (xl+ when not fullscreen) */}
      <aside className={cn("hidden xl:block w-64 fixed inset-y-0 z-50 transition-all duration-300", isFullScreen && "xl:hidden")}>
        <Sidebar 
          settings={sidebarSettings} 
          navItems={navItems} 
          location={location} 
          onLogout={handleLogout}
          onSwitchAccount={handleSwitchAccount}
          isAdmin={showPlatformOwnerView}
          activeStore={activeStore}
          isAdminBypass={isPlatformAdminBypass}
          platformPricing={platformSettings?.saasPlanPricing}
          platformLogo={platformLogo}
          platformName={platformName}
        />
      </aside>

      {/* Main Content Area */}
      <div className={cn("flex-1 flex flex-col min-w-0 w-full max-w-full overflow-x-clip transition-all duration-300", isFullScreen ? "xl:pl-0" : "xl:pl-64")}>
        {/* Desktop Top Bar (xl+) - Clean & non-overflowing with 3-line drawer access */}
        <header className="hidden xl:flex h-16 items-center justify-between gap-3 px-6 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border-b dark:border-slate-800 sticky top-0 z-30 transition-colors">
          <div id="tour-dashboard-store-info" className="flex items-center gap-2.5 min-w-0">
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menú de navegación y herramientas"
              title="Abrir menú completo (3 rayas)"
              className={cn(
                "h-9 w-9 rounded-xl border-slate-200 dark:border-slate-700 shrink-0",
                isFullScreen ? "inline-flex" : "2xl:hidden"
              )}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <PlatformLogo variant="header" size="sm" to="/Dashboard" />
            <Badge className="bg-primary/10 text-primary border-none rounded-full px-3 py-1 text-[9px] font-black uppercase tracking-widest max-w-[180px] truncate shrink-0">
              {showPlatformOwnerView ? 'Panel de Plataforma' : `Tienda: ${activeStore?.name}`}
            </Badge>
            {isPlatformOwner && forceStoreView && (
              <Button variant="outline" size="sm" onClick={() => navigate('/Dashboard')} className="h-8 rounded-xl px-3 text-[9px] font-black uppercase tracking-widest bg-white dark:bg-slate-800 border-slate-200 shadow-sm active:scale-95 transition-all shrink-0 whitespace-nowrap">
                ← Control Global
              </Button>
            )}
            {userStoresList.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsTrialManagerOpen(true)}
                className="h-8 rounded-xl px-3 text-[9px] font-black uppercase tracking-widest bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20 hover:bg-amber-500/20 shadow-sm flex items-center gap-1.5 active:scale-95 transition-all shrink-0 whitespace-nowrap"
              >
                <FlaskConical className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                <span>Mis Tiendas ({userStoresList.length})</span>
              </Button>
            )}
            <Button
              id="tour-dashboard-view-store-btn"
              variant="outline"
              size="sm"
              onClick={() => {
                const targetSlug = activeStore?.slug || activeStore?.id || TRIAL_STORE_SLUG;
                navigate(`/store/${targetSlug}`);
              }}
              className="h-8 rounded-xl px-3 text-[9px] font-black uppercase tracking-widest bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25 shadow-sm flex items-center gap-1.5 active:scale-95 transition-all shrink-0 whitespace-nowrap"
              title="Ver vista previa del catálogo"
            >
              {!showPlatformOwnerView && activeStore && getStoreLaunchState(activeStore) !== 'launched' ? (
                <>
                  <Eye className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Vista Previa (Privada)</span>
                </>
              ) : (
                <>
                  <ExternalLink className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Vista Previa Tienda</span>
                </>
              )}
            </Button>
            <Button
              id="tour-dashboard-products-btn"
              variant="outline"
              size="sm"
              onClick={() => navigate('/Dashboard/products')}
              className="hidden 2xl:inline-flex h-8 rounded-xl px-3 text-[9px] font-black uppercase tracking-widest bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/20 shadow-sm items-center gap-1.5 active:scale-95 transition-all shrink-0 whitespace-nowrap"
            >
              <Package className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
              <span>Catálogo</span>
            </Button>
            <Button
              id="tour-dashboard-pricing-btn"
              variant="outline"
              size="sm"
              onClick={() => navigate('/Dashboard/pricing')}
              className="hidden 2xl:inline-flex h-8 rounded-xl px-3 text-[9px] font-black uppercase tracking-widest bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20 hover:bg-indigo-500/20 shadow-sm items-center gap-1.5 active:scale-95 transition-all shrink-0 whitespace-nowrap"
              title="Gestión de Precios, Costos y Margen Protegido"
            >
              <Calculator className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
              <span>Precios</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const prov = activeStore?.location?.province || '';
                const muni = activeStore?.location?.municipality || '';
                const slug = activeStore?.slug || activeStore?.id || '';
                navigate(`/?province=${encodeURIComponent(prov)}&municipality=${encodeURIComponent(muni)}&highlightStore=${encodeURIComponent(slug)}&view=map`);
              }}
              className="hidden 2xl:inline-flex h-8 rounded-xl px-3 text-[9px] font-black uppercase tracking-widest bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-200 shadow-sm items-center gap-1.5 active:scale-95 transition-all shrink-0 whitespace-nowrap"
              title="Ver el mapa de comercios de tu localidad en la Plaza Central"
            >
              <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
              <span>Plaza & Mapa</span>
            </Button>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden 2xl:inline-flex">
              <VpnStatusButton variant="header" />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => welcomeTourStartRef.current?.()}
              className="rounded-xl h-9 px-3 font-black text-[10px] uppercase tracking-widest gap-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/20 transition-all active:scale-95 shadow-sm whitespace-nowrap"
              title="Iniciar Tutorial de Bienvenida del Panel de Control"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-500 shrink-0" />
              <span>Guía Admin</span>
            </Button>

            {/* Fullscreen / Focus Mode Toggle Button */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const nextState = !isFullScreen;
                setIsFullScreen(nextState);
                if (nextState) {
                  toast.success("Modo Pantalla Completa activado. Navegación disponible en el menú de 3 rayas.");
                } else {
                  toast.info("Menú lateral restaurado.");
                }
              }}
              className={cn(
                "h-9 rounded-xl px-3 text-[9px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all shadow-sm active:scale-95 whitespace-nowrap",
                isFullScreen 
                  ? "bg-amber-500 text-slate-950 hover:bg-amber-600 border-amber-400 font-extrabold" 
                  : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700"
              )}
              title={isFullScreen ? "Restaurar Menú Lateral" : "Modo Pantalla Completa (Ocultar Menú)"}
            >
              {isFullScreen ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5 text-slate-950 shrink-0" />
                  <span>Restaurar Menú</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                  <span>Pantalla Completa</span>
                </>
              )}
            </Button>

            <Badge 
              className="hidden 2xl:inline-flex gap-1.5 rounded-full select-none cursor-pointer bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border-none font-black text-[9px] uppercase tracking-wider py-1.5 px-3 transition-colors active:scale-95 duration-200 whitespace-nowrap"
              onClick={() => {
                const latestRel = allReleases[0];
                if (latestRel) {
                  setActiveRelease(latestRel);
                  setShowUpdateModal(true);
                } else {
                  toast.info("No hay novedades registradas de v" + (currentPlatformVer || '1.1.0'));
                }
              }}
            >
              <GitBranch className="h-3 w-3 text-primary shrink-0" /> PaTí v{currentPlatformVer || '1.1.0'}
            </Badge>

            <ThemeToggle />
            <UserProfileDialog />
          </div>
        </header>
        
        {/* Compact Header (< xl): Clean 3-line Hamburger Menu + Essential Controls */}
        <header className="flex xl:hidden h-16 items-center justify-between gap-2 px-3 sm:px-5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b dark:border-slate-800 sticky top-0 z-30 w-full max-w-full">
          <div className="flex items-center gap-2 min-w-0">
            <Button
              id="tour-dashboard-mobile-menu-btn"
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menú de navegación"
              className="h-10 w-10 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 shrink-0"
            >
              <Menu className="h-5 w-5" />
            </Button>
            <PlatformLogo variant="default" size="xs" to="/Dashboard" showSubtitle={false} />
            <Badge id="tour-dashboard-mobile-badge" className="bg-primary/10 text-primary border-none rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wider max-w-[110px] sm:max-w-[180px] truncate shrink-0">
              {showPlatformOwnerView ? 'Plaza' : activeStore?.name}
            </Badge>
            {isPlatformOwner && forceStoreView && (
              <Button variant="outline" size="sm" onClick={() => navigate('/Dashboard')} className="h-8 rounded-lg px-2 text-[9px] font-black uppercase tracking-wider bg-white dark:bg-slate-800 border-slate-200 shadow-sm shrink-0 whitespace-nowrap">
                ← Global
              </Button>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => welcomeTourStartRef.current?.()}
              className="hidden sm:inline-flex rounded-xl h-9 px-2.5 font-black text-[9px] uppercase tracking-widest gap-1 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/20"
              title="Tutorial de Bienvenida"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              <span>Guía</span>
            </Button>
            <ThemeToggle />
            <UserProfileDialog />
          </div>
        </header>

        {/* Banner de Tiendas de Prueba / Sandbox */}
        {(userStoresList.some((s) => s.id !== TRIAL_STORE_ID) || (!showPlatformOwnerView && userStoresList.length > 0)) && (
          <TrialStoresBanner
            userStores={userStoresList}
            currentStore={activeStore}
            onSelectStore={(storeId) => {
              const p = new URLSearchParams(searchParams);
              p.set('selectedStoreId', storeId);
              p.set('manageStoreId', storeId);
              p.set('storeId', 'active');
              setSearchParams(p);
            }}
            onCreateNewTrial={() => {
              const p = new URLSearchParams(searchParams);
              p.set('createStore', 'true');
              setSearchParams(p);
            }}
          />
        )}

        {/* Banner de Lanzamiento Controlado / Preparación (antes de publicar al mercado) */}
        {!showPlatformOwnerView && activeStore && (
          <StoreLaunchBanner
            store={activeStore}
            onStoreUpdated={(updated) => setTargetStore(updated)}
          />
        )}

        {/* Banner de Estado de Suscripción SaaS, Facilidades y Comisiones del Comercio */}
        {!showPlatformOwnerView && activeStore && (() => {
          const planSummary = getEffectiveStorePlanSummary(activeStore, platformSettings?.saasPlanPricing);
          const intakeAccess = getStoreInventoryIntakeAccess(activeStore, isPlatformAdminBypass, platformSettings?.saasPlanPricing);
          const commCollectionStatus = getStoreCommissionCollectionStatus({
            store: activeStore,
            pendingCUP: activeStoreCommMetrics.pendingCUP,
            oldestOrderAt: activeStoreCommMetrics.oldestOrderAt,
            platformSettings,
          });
          const hasCommPending = Boolean(activeStore.commissionPaymentPending?.reference);
          const latestCommHistory =
            Array.isArray(activeStore.commissionHistory) && activeStore.commissionHistory.length > 0
              ? activeStore.commissionHistory[0]
              : null;
          const hasRejectedComm = !hasCommPending && latestCommHistory?.action === 'rejected';
          const hasActiveCommGrace = Boolean(
            typeof activeStore.commissionGraceUntil === 'number' && activeStore.commissionGraceUntil > Date.now()
          );

          const showBanner =
            planSummary.hasPendingPayment ||
            planSummary.isExpiringSoon ||
            planSummary.isExpired ||
            planSummary.hasActiveGrace ||
            Boolean(planSummary.lastRejectedEntry) ||
            planSummary.isFounderProBonusActive ||
            hasCommPending ||
            hasRejectedComm ||
            hasActiveCommGrace ||
            commCollectionStatus.isCollectionDue;
          if (!showBanner) return null;

          const alertPayloads = buildSubscriptionExpiryAlertPayloads({
            store: activeStore,
            platformSettings,
            originUrl: typeof window !== 'undefined' ? window.location.origin : undefined,
          });

          const triggerSelfAlert = async (channel: 'whatsapp' | 'sms') => {
            setSendingSelfAlert(channel);
            try {
              const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
              const res = await fetch(`/api/stores/${encodeURIComponent(activeStore.id)}/subscription-alert`, {
                method: 'POST',
                headers,
                body: JSON.stringify({ channel }),
              });
              const data = await res.json().catch(() => ({}));
              if (res.ok && data?.deliveredViaGateway) {
                toast.success(
                  `Alerta enviada automáticamente por ${channel === 'sms' ? 'SMS' : 'WhatsApp'} a ${data.recipientPhone || 'tu teléfono registrado'}.`
                );
                return;
              }
              const targetUrl = channel === 'whatsapp' ? (data?.whatsappUrl || alertPayloads.whatsappUrl) : (data?.smsUrl || alertPayloads.smsUrl);
              const a = document.createElement('a');
              a.href = targetUrl;
              if (channel === 'whatsapp') {
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
              }
              document.body.appendChild(a);
              a.click();
              a.remove();
              toast.info(
                channel === 'whatsapp'
                  ? 'Recordatorio de renovación listo para enviar por WhatsApp.'
                  : 'Recordatorio SMS preparado en tu app de mensajería.'
              );
            } catch {
              const targetUrl = channel === 'whatsapp' ? alertPayloads.whatsappUrl : alertPayloads.smsUrl;
              const a = document.createElement('a');
              a.href = targetUrl;
              if (channel === 'whatsapp') {
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
              }
              document.body.appendChild(a);
              a.click();
              a.remove();
            } finally {
              setSendingSelfAlert(null);
            }
          };

          return (
            <div className="px-3 sm:px-6 md:px-10 pt-3 max-w-7xl mx-auto w-full space-y-2">
              {(planSummary.hasPendingPayment ||
                planSummary.isExpiringSoon ||
                planSummary.isExpired ||
                planSummary.hasActiveGrace ||
                Boolean(planSummary.lastRejectedEntry) ||
                planSummary.isFounderProBonusActive) && (
                <div className={cn(
                  "p-3 rounded-2xl border flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 text-xs",
                  planSummary.isExpired || planSummary.lastRejectedEntry
                    ? "border-rose-500/40 bg-rose-500/10"
                    : planSummary.hasActiveGrace
                    ? "border-indigo-500/40 bg-indigo-500/10"
                    : "border-amber-500/35 bg-amber-500/10"
                )}>
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles className={cn(
                      "w-4 h-4 shrink-0",
                      planSummary.isExpired || planSummary.lastRejectedEntry
                        ? "text-rose-500"
                        : planSummary.hasActiveGrace
                        ? "text-indigo-500"
                        : "text-amber-500"
                    )} />
                    <span className="font-bold text-foreground">
                      {planSummary.hasPendingPayment
                        ? 'Comprobante de suscripción enviado — pendiente de verificación administrativa.'
                        : planSummary.lastRejectedEntry
                        ? `Comprobante de plan rechazado: ${planSummary.lastRejectedEntry.notes || 'No conciliado'}. Corrige y reenvía.`
                        : planSummary.hasActiveGrace
                        ? `Prórroga de gracia activa hasta el ${planSummary.planGraceUntilDateStr} (${planSummary.graceDaysRemaining}d) — módulos habilitados sin corte.${planSummary.planGraceReason ? ` (${planSummary.planGraceReason})` : ''}`
                        : planSummary.isExpired
                        ? `Tu plan (${planSummary.plan.name}) venció. ${
                            !intakeAccess.allowed
                              ? 'Puedes seguir vendiendo tu stock actual al público, pero dar de alta nuevos productos o ingresar inventario está bloqueado hasta renovar.'
                              : 'Los módulos avanzados están bloqueados hasta renovar.'
                          }`
                        : planSummary.isFounderProBonusActive && !planSummary.isExpiringSoon
                        ? `Miembro Fundador · Tarifa Estándar con funciones Pro + IA activas hasta el ${planSummary.founderProBonusEndsAtDateStr} (${planSummary.daysRemaining ?? 0}d de suscripción).`
                        : `${planSummary.plan.name}: te quedan ${planSummary.daysRemaining} día(s) de vigencia.${planSummary.isFounderProBonusActive ? ` Bono Pro+IA activo hasta ${planSummary.founderProBonusEndsAtDateStr}.` : ''}`}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {(planSummary.isExpiringSoon || planSummary.isExpired || planSummary.hasActiveGrace) && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={sendingSelfAlert !== null}
                          onClick={() => triggerSelfAlert('whatsapp')}
                          className="h-8 px-2.5 rounded-xl border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 font-bold text-[11px] gap-1"
                        >
                          <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                          <span>{sendingSelfAlert === 'whatsapp' ? 'Enviando...' : 'Alerta WhatsApp'}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={sendingSelfAlert !== null}
                          onClick={() => triggerSelfAlert('sms')}
                          className="h-8 px-2.5 rounded-xl border-sky-500/40 text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 font-bold text-[11px] gap-1"
                        >
                          <Phone className="w-3.5 h-3.5 shrink-0" />
                          <span>{sendingSelfAlert === 'sms' ? 'Enviando...' : 'Alerta SMS'}</span>
                        </Button>
                      </>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => navigate('/Dashboard/settings#suscripcion')}
                      className="h-8 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-[11px] shrink-0"
                    >
                      Gestionar Plan SaaS
                    </Button>
                  </div>
                </div>
              )}

              {(hasCommPending || hasRejectedComm || hasActiveCommGrace || commCollectionStatus.isCollectionDue) && (
                <div className={cn(
                  "p-2.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs",
                  hasRejectedComm || (commCollectionStatus.isCollectionDue && !hasCommPending)
                    ? "border-rose-500/40 bg-rose-500/10"
                    : hasCommPending
                    ? "border-amber-500/35 bg-amber-500/10"
                    : "border-indigo-500/35 bg-indigo-500/10"
                )}>
                  <span className="font-bold text-foreground">
                    {hasCommPending
                      ? `Pago de comisión por $${Number(activeStore.commissionPaymentPending?.amountCUP || 0).toLocaleString()} CUP en verificación (Ref: ${activeStore.commissionPaymentPending?.reference}).`
                      : hasRejectedComm
                      ? `Comprobante de comisión rechazado: ${latestCommHistory?.notes || 'No conciliado'}.`
                      : commCollectionStatus.isCollectionDue
                      ? `Cobro de comisión requerido (${commCollectionStatus.statusLabel}): saldo pendiente $${commCollectionStatus.pendingCUP.toLocaleString()} CUP.`
                      : `Acuerdo de comisión activo hasta ${new Date(activeStore.commissionGraceUntil!).toLocaleDateString('es-CU')}.`}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => navigate('/Dashboard/settings#comisiones')}
                    className="h-7 px-3 rounded-xl font-black text-[11px] shrink-0"
                  >
                    Ver Comisiones
                  </Button>
                </div>
              )}
            </div>
          );
        })()}

        <main className="flex-1 p-3 sm:p-6 md:p-10 w-full max-w-7xl mx-auto pb-24 min-w-0 overflow-x-clip">
          <Suspense fallback={<DashboardTabLoadingFallback />}>
            <Routes>
              {showPlatformOwnerView ? (
                <>
                  <Route path="/" element={<Overview platformMode />} />
                  <Route path="finance" element={<FinancialDashboard platformMode storeId={activeStore?.id} storeName="PaTí Plaza Central" />} />
                  <Route path="profitability" element={<ProductProfitabilityAnalytics storeId={activeStore?.id} storeName="PaTí Plaza Central" />} />
                  <Route path="commissions" element={<StoreCommissionManager />} />
                  <Route path="products" element={<ProductManager storeId={activeStore?.id} isTrial={activeStore?.isTrial} storeName={activeStore?.name} store={activeStore} platformPricing={platformSettings?.saasPlanPricing} canUseAi={true} />} />
                  <Route path="pricing" element={<PricingManager storeId={activeStore?.id} isTrial={activeStore?.isTrial} storeName="PaTí Plaza Central" platformMode />} />
                  <Route path="categories" element={<CategoryManager storeId={activeStore?.id} storeName="PaTí Plaza Central" />} />
                  <Route path="metrics" element={<StoreMetricsRecharts platformMode />} />
                  <Route path="stores" element={<StoreManager />} />
                  <Route path="marketing" element={<MarketingKitManager platformMode storeId={activeStore?.id} storeName="PaTí Plaza Central" storeSlug="" canUseAi={true} />} />
                  <Route path="audit" element={<AuditLogManager />} />
                  <Route path="platform-settings" element={<SettingsManager platformMode />} />
                  <Route path="search" element={<GlobalExplorer />} />
                  <Route path="help" element={<PlatformSupport />} />
                  <Route path="*" element={<Navigate to="/Dashboard" replace />} />
                </>
              ) : (
                <>
                  <Route path="/" element={<Overview storeId={activeStore?.id} storeName={activeStore?.name} />} />
                  <Route path="finance" element={
                    <PlanFeatureGate store={activeStore} featureKey="finance_reports" moduleTitle="Finanzas & Cuadre" isAdminBypass={isPlatformAdminBypass}>
                      <FinancialDashboard storeId={activeStore?.id} storeName={activeStore?.name} />
                    </PlanFeatureGate>
                  } />
                  <Route path="profitability" element={
                    <PlanFeatureGate store={activeStore} featureKey="protected_pricing" moduleTitle="Rentabilidad & Precios" isAdminBypass={isPlatformAdminBypass}>
                      <ProductProfitabilityAnalytics storeId={activeStore?.id} storeName={activeStore?.name} />
                    </PlanFeatureGate>
                  } />
                  <Route path="commissions" element={<Navigate to="/Dashboard" replace />} />
                  <Route path="metrics" element={
                    <PlanFeatureGate store={activeStore} featureKey="finance_reports" moduleTitle="Métricas Recharts" isAdminBypass={isPlatformAdminBypass}>
                      <StoreMetricsRecharts storeId={activeStore?.id} storeName={activeStore?.name} />
                    </PlanFeatureGate>
                  } />
                  <Route path="products" element={<ProductManager storeId={activeStore?.id} isTrial={activeStore?.isTrial} storeName={activeStore?.name} store={activeStore} platformPricing={platformSettings?.saasPlanPricing} canUseAi={canUseAi} />} />
                  <Route path="pricing" element={
                    <PlanFeatureGate store={activeStore} featureKey="protected_pricing" moduleTitle="Gestión de Precios y Margen Protegido" isAdminBypass={isPlatformAdminBypass}>
                      <PricingManager storeId={activeStore?.id} isTrial={activeStore?.isTrial} storeName={activeStore?.name} />
                    </PlanFeatureGate>
                  } />
                  <Route path="categories" element={<CategoryManager storeId={activeStore?.id} storeName={activeStore?.name} />} />
                  <Route path="promotions" element={<PromotionManager storeId={activeStore?.id} />} />
                  <Route path="marketing" element={<MarketingKitManager storeId={activeStore?.id} storeName={activeStore?.name} storeSlug={activeStore?.slug} canUseAi={canUseAi} />} />
                  <Route path="chat" element={<SellerChatManager storeId={activeStore?.id || ''} storeName={activeStore?.name || 'Tienda'} />} />
                  <Route path="affiliates" element={
                    <PlanFeatureGate store={activeStore} featureKey="affiliates_network" moduleTitle="Red de Afiliados" isAdminBypass={isPlatformAdminBypass}>
                      <AffiliateManager storeId={activeStore?.id} />
                    </PlanFeatureGate>
                  } />
                  <Route path="suppliers" element={
                    <PlanFeatureGate store={activeStore} featureKey="lots_consignment" moduleTitle="Proveedores y Consignación" isAdminBypass={isPlatformAdminBypass}>
                      <SupplierManager storeId={activeStore?.id} />
                    </PlanFeatureGate>
                  } />
                  <Route path="inventory" element={
                    <PlanFeatureGate store={activeStore} featureKey="inventory_control" moduleTitle="Control de Almacén" isAdminBypass={isPlatformAdminBypass}>
                      <InventoryManager storeId={activeStore?.id} store={activeStore} platformPricing={platformSettings?.saasPlanPricing} />
                    </PlanFeatureGate>
                  } />
                  <Route path="lots" element={
                    <PlanFeatureGate store={activeStore} featureKey="lots_consignment" moduleTitle="Lotes & Fletes Prorrateados" isAdminBypass={isPlatformAdminBypass}>
                      <LotAndConsignmentManager storeId={activeStore?.id} storeName={activeStore?.name} />
                    </PlanFeatureGate>
                  } />
                  <Route path="closing" element={
                    <PlanFeatureGate store={activeStore} featureKey="daily_closing" moduleTitle="Cierre Financiero Diario" isAdminBypass={isPlatformAdminBypass}>
                      <DailyFinancialClosing storeId={activeStore?.id} storeName={activeStore?.name} />
                    </PlanFeatureGate>
                  } />
                  <Route path="orders" element={<OrderManager storeId={activeStore?.id} storeName={activeStore?.name} canPrintThermal={canPrintThermal} />} />
                  <Route path="dispatch" element={
                    <PlanFeatureGate store={activeStore} featureKey="gps_dispatch" moduleTitle="Despacho GPS por Kilómetro" isAdminBypass={isPlatformAdminBypass}>
                      <DispatchManager storeId={activeStore?.id} />
                    </PlanFeatureGate>
                  } />
                  <Route path="reviews" element={<ReviewModerationManager storeId={activeStore?.id} storeName={activeStore?.name} storeSlug={activeStore?.slug} />} />
                  <Route path="clients" element={<ClientManager storeId={activeStore?.id} />} />
                  <Route path="media" element={<MediaLibraryManager storeId={activeStore?.id} />} />
                  <Route path="audit" element={
                    <PlanFeatureGate store={activeStore} featureKey="finance_reports" moduleTitle="Auditoría Operativa" isAdminBypass={isPlatformAdminBypass}>
                      <AuditLogManager storeId={activeStore?.id} />
                    </PlanFeatureGate>
                  } />
                  <Route path="search" element={<GlobalExplorer />} />
                  <Route path="settings" element={<SettingsManager storeId={activeStore?.id} />} />
                  <Route path="help" element={<PlatformSupport />} />
                  <Route path="*" element={<Navigate to="/Dashboard" replace />} />
                </>
              )}
            </Routes>
          </Suspense>
        </main>
      </div>

      {/* Floating Restore Sidebar Button in Full Screen Mode */}
      {isFullScreen && (
        <Button
          onClick={() => {
            setIsFullScreen(false);
            toast.info("Menú lateral restaurado");
          }}
          className="fixed bottom-6 right-6 z-[60] rounded-2xl h-12 px-5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs uppercase tracking-widest shadow-2xl flex items-center gap-2 border-2 border-amber-300 hover:scale-105 transition-all duration-200"
          title="Salir de Pantalla Completa y restaurar navegación"
        >
          <Minimize2 className="h-4 w-4 text-slate-950" />
          <span>Restaurar Menú</span>
        </Button>
      )}

      {/* MODAL DE GESTIÓN DE TIENDAS DE PRUEBA */}
      <TrialStoreManagerModal
        isOpen={isTrialManagerOpen}
        onClose={() => setIsTrialManagerOpen(false)}
        userStores={userStoresList}
        currentStore={activeStore}
        onSelectStore={(storeId) => {
          const p = new URLSearchParams(searchParams);
          p.set('selectedStoreId', storeId);
          p.set('manageStoreId', storeId);
          p.set('storeId', 'active');
          const allCached = getAllStoresFromOfflineCache();
          const match = allCached.find((s: Store) => s.id === storeId || s.slug === storeId);
          if (match) {
            setTargetStore(match);
          } else {
            const userLocals = getLocalUserStores();
            const userMatch = userLocals.find((s: Store) => s.id === storeId || s.slug === storeId);
            if (userMatch) setTargetStore(userMatch);
          }
          setSearchParams(p);
        }}
        onOpenCreateStore={() => {
          const p = new URLSearchParams(searchParams);
          p.set('createStore', 'true');
          setSearchParams(p);
        }}
      />

      {/* DIALOG DE ACTUALIZACIONES (MODAL) */}
      {showUpdateModal && activeRelease && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 dark:bg-slate-950/80 backdrop-blur-md animate-fade-in transition-all">
          <div className="bg-white dark:bg-slate-900 border-2 border-slate-100 dark:border-slate-800 rounded-3xl sm:rounded-[2.5rem] shadow-2xl max-w-lg w-full max-h-[90dvh] overflow-y-auto overflow-x-hidden transform scale-100 transition-all p-5 sm:p-8 md:p-10 space-y-5 sm:space-y-6 animate-scale-in">
            <div className="flex items-center justify-between border-b dark:border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
                  <Sparkles className="h-5 w-5 animate-spin" style={{ animationDuration: '6s' }} />
                </div>
                <div>
                  <Badge className="bg-primary hover:bg-primary text-white font-black uppercase text-[8px] tracking-wider mb-0.5">Novedades en <span className="normal-case">PaTí</span></Badge>
                  <h3 className="text-sm font-black text-slate-800 dark:text-slate-300 font-mono tracking-tighter uppercase leading-none">Versión {activeRelease.version}</h3>
                </div>
              </div>
              <Badge className={cn(
                "hidden sm:flex font-bold text-[8px] uppercase tracking-wider border",
                activeRelease.impact === 'high' ? "bg-red-50 text-red-600 border-red-200 dark:bg-red-950/30 dark:text-red-400" :
                activeRelease.impact === 'medium' ? "bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400" :
                "bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400"
              )}>
                {activeRelease.impact === 'high' ? '⚠️ Importante' : activeRelease.impact === 'medium' ? '💡 Recomendable' : '✅ Menor'}
              </Badge>
            </div>

            <div className="space-y-4">
              <h2 className="text-xl md:text-2xl font-black text-slate-900 dark:text-white uppercase italic tracking-tight leading-snug">
                {activeRelease.title}
              </h2>
              
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium italic">
                ¡Oye asere, mira las bondades de esta actualización! Diseñada con chispa cubana para que impulses las ventas y gestiones tu negocio como un reloj:
              </p>

              <div className="bg-slate-50 dark:bg-slate-950/60 p-6 rounded-[2rem] border border-slate-100 dark:border-slate-800/80 space-y-3 max-h-[220px] overflow-y-auto">
                <ul className="space-y-3 font-medium text-xs text-slate-600 dark:text-slate-350 list-inside">
                  {Array.isArray(activeRelease.features) ? activeRelease.features.map((feat: string, idx: number) => (
                    <li key={idx} className="flex gap-2.5 items-start">
                      <span className="text-primary mt-1 select-none font-bold">🇨🇺</span>
                      <span>{feat}</span>
                    </li>
                  )) : (
                    <li className="flex gap-2.5 items-start">
                      <span className="text-primary mt-1 select-none font-bold">🇨🇺</span>
                      <span>{activeRelease.features}</span>
                    </li>
                  )}
                </ul>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row flex-wrap gap-3 pt-2">
              <Button 
                className="w-full flex-1 font-black text-[10px] tracking-wider min-h-12 h-auto py-2.5 px-4 uppercase rounded-2xl shadow-lg shadow-primary/25 whitespace-normal text-center"
                onClick={() => {
                  localStorage.setItem('pati_last_seen_version', currentPlatformVer);
                  setShowUpdateModal(false);
                  toast.success("¡Viento en popa, asere! Que tengas excelentes ventas.");
                }}
              >
                ¡Está durísimo, vamos a meterle mano! 🚀
              </Button>
              {allReleases.length > 1 && (
                <Button 
                  variant="outline"
                  className="w-full sm:w-auto font-black text-[10px] tracking-wider min-h-12 h-auto py-2.5 px-4 uppercase rounded-2xl border-slate-200 dark:border-slate-800 text-slate-500 whitespace-normal"
                  onClick={() => {
                    const curIndex = allReleases.findIndex(r => r.version === activeRelease.version);
                    const nextIndex = (curIndex + 1) % allReleases.length;
                    setActiveRelease(allReleases[nextIndex]);
                  }}
                >
                  Ver Anterior
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {createdShareStore && (
        <StoreShareModal
          isOpen={isShareModalOpen}
          onClose={() => {
            setIsShareModalOpen(false);
          }}
          storeName={createdShareStore.name}
          storeSlug={createdShareStore.slug}
          locationStr={createdShareStore.locationStr}
          isTrial={createdShareStore.isTrial}
          isLaunched={createdShareStore.isLaunched}
          isLaunchingNow={isLaunchingFromShareModal}
          onGoToDashboard={() => {
            setIsShareModalOpen(false);
          }}
          onGoToProducts={() => {
            setIsShareModalOpen(false);
            const targetId = createdShareStore.storeId || activeStore?.id || '';
            if (targetId) {
              navigate(`/Dashboard/products?manageStoreId=${encodeURIComponent(targetId)}&selectedStoreId=${encodeURIComponent(targetId)}&storeId=active`);
            } else {
              navigate('/Dashboard/products');
            }
          }}
          onImportCatalog={() => {
            setIsShareModalOpen(false);
            const targetId = createdShareStore.storeId || activeStore?.id || '';
            if (targetId) {
              navigate(`/Dashboard/products?manageStoreId=${encodeURIComponent(targetId)}&selectedStoreId=${encodeURIComponent(targetId)}&storeId=active&openImport=1`);
            } else {
              navigate('/Dashboard/products?openImport=1');
            }
          }}
          onLaunchNow={async () => {
            const targetStoreObj =
              (targetStore?.id === createdShareStore.storeId ? targetStore : null) ||
              userStoresList.find((s) => s.id === createdShareStore.storeId) ||
              getAllStoresFromOfflineCache().find((s) => s.id === createdShareStore.storeId);
            if (!targetStoreObj) return;
            setIsLaunchingFromShareModal(true);
            try {
              const updated = await updateStoreMarketVisibility({ store: targetStoreObj, action: 'launch' });
              setTargetStore(updated);
              setCreatedShareStore((prev) => (prev ? { ...prev, isLaunched: true } : prev));
              toast.success(`¡"${updated.name}" ya salió al mercado en vivo! 🚀`);
            } catch (err: any) {
              toast.error(err?.message || 'No se pudo lanzar la tienda al mercado.');
            } finally {
              setIsLaunchingFromShareModal(false);
            }
          }}
        />
      )}
    </div>
  );
}

function Sidebar({ settings, navItems, location, onLogout, onSwitchAccount, isAdmin, activeStore, isAdminBypass, platformPricing, platformLogo, platformName, onItemClick, quickTools }: any) {
  const [searchParams] = useSearchParams();
  const manageStoreId = searchParams.get('manageStoreId');
  const storeIdActive = searchParams.get('storeId') === 'active';
  
  // Construir el sufijo de búsqueda para mantener el contexto de la tienda
  const searchSuffix = manageStoreId 
    ? `?manageStoreId=${manageStoreId}` 
    : (storeIdActive ? '?storeId=active' : '');

  const logoToShow = isAdmin ? platformLogo : settings?.logo;
  const nameToShow = isAdmin ? 'Plaza Digital' : (settings?.name || 'Panel de Tienda');

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r dark:border-slate-800">
      <Link to={`/Dashboard${searchSuffix}`} onClick={onItemClick} className="p-5 flex flex-col items-center text-center gap-2.5 border-b dark:border-slate-800 group shrink-0">
        <div className={cn(
          "h-14 w-14 aspect-square shrink-0 rounded-2xl flex items-center justify-center shadow-lg transition-transform group-hover:scale-105 rotate-2 overflow-hidden bg-white dark:bg-slate-900 border-2 border-slate-100 dark:border-slate-800 p-1.5",
          (!logoToShow) && (isAdmin ? "bg-slate-900 text-white" : "bg-primary text-white")
        )}>
          {logoToShow ? (
            <img
              src={getProxyImageUrl(logoToShow)}
              alt="Logo"
              className="h-full w-full object-contain"
              referrerPolicy="no-referrer"
              onError={(e) => {
                const img = e.currentTarget as HTMLImageElement;
                if (!img.dataset.fallbackTried) {
                  img.dataset.fallbackTried = '1';
                  img.src = '/assets/aistudio/logo_PaTi_7fc268d3.png';
                }
              }}
            />
          ) : (
            <PaTiEmblem size="lg" />
          )}
        </div>
        <div className="flex flex-col">
          <span className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-tighter leading-tight">{nameToShow}</span>
          <span className="text-[9px] font-bold text-slate-400 uppercase tracking-[0.2em]">{isAdmin ? 'Plaza Intelligence' : 'Control Tienda'}</span>
        </div>
      </Link>
      <div id="tour-dashboard-nav" className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto pretty-scrollbar-y min-h-0">
        {navItems.map((item: any) => {
          const isActive = location.pathname === item.path;
          const navTourKey = item.path.startsWith('/Dashboard/')
            ? item.path.replace('/Dashboard/', '')
            : item.path === '/Dashboard'
              ? 'overview'
              : 'preview';
          const access = !isAdmin && item.featureKey
            ? getPlanFeatureAccess(activeStore, item.featureKey, Boolean(isAdminBypass), platformPricing)
            : { allowed: true };
          const isLocked = !access.allowed;
          return (
            <Button
              key={item.path}
              data-tour-nav={navTourKey}
              variant="ghost"
              className={cn(
                "w-full justify-start gap-3 font-black h-10 px-4 rounded-xl transition-all duration-200 uppercase text-[10px] tracking-wider",
                isActive 
                  ? "bg-primary text-white shadow-md shadow-primary/20" 
                  : isLocked
                  ? "text-slate-400 dark:text-slate-500 hover:bg-amber-500/10"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              )}
              render={<Link to={item.path.startsWith('/store') ? item.path : `${item.path}${searchSuffix}`} />}
              nativeButton={false}
              onClick={onItemClick}
              title={isLocked ? `Requiere ${item.planTag || 'plan superior'}` : item.label}
            >
              <item.icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
              {isLocked && (
                <span className="ml-auto inline-flex items-center gap-1 shrink-0">
                  {item.planTag && (
                    <span className="text-[8px] font-black px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 normal-case tracking-normal">
                      {item.planTag}
                    </span>
                  )}
                  <Lock className="h-3 w-3 text-amber-500" />
                </span>
              )}
            </Button>
          );
        })}
        {quickTools}
      </div>
      <div className="p-4 border-t dark:border-slate-800 space-y-2 shrink-0">
        {onSwitchAccount && (
          <Button 
            variant="outline" 
            className="w-full h-9 rounded-xl font-black text-[10px] uppercase tracking-widest border-slate-200 dark:border-slate-800"
            onClick={() => {
              onItemClick?.();
              onSwitchAccount();
            }}
          >
            <ArrowLeftRight className="mr-2 h-3.5 w-3.5 text-primary" /> Cambiar Cuenta
          </Button>
        )}
        <Button 
          variant="outline" 
          className="w-full h-9 rounded-xl font-black text-[10px] uppercase tracking-widest border-slate-200 dark:border-slate-800"
          onClick={() => {
            onItemClick?.();
            onLogout();
          }}
        >
          <LogOut className="mr-2 h-3.5 w-3.5 text-rose-500" /> Cerrar Sesión
        </Button>
        <div className="pt-1 flex justify-center">
          <PlatformLogo variant="sidebar" />
        </div>
      </div>
    </div>
  );
}
