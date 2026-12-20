import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { collection, query, where, getDocs, onSnapshot, addDoc, doc, updateDoc, deleteDoc, setDoc } from 'firebase/firestore';
import { db, getAuthHeaders } from '../../firebase';
import { Product, PackagingOption, WholesaleTier, Currency, Store, SaasPlanPricingOverrides } from '../../types';
import { getStoreInventoryIntakeAccess } from '../../utils/saasPlans';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { 
  Plus, Trash2, Edit2, Package, Search, Box, Layers, 
  TrendingDown, Check, X, Sparkles, Tag, DollarSign,
  FlaskConical, ShoppingCart, Store as StoreIcon, ArrowRight, CheckCircle2, ChevronRight,
  Share2, MessageCircle, Copy, Flame, Megaphone, AlertTriangle, AlertCircle, RefreshCw,
  ShieldCheck, Percent, Calculator, Lock, ExternalLink, BarChart3,
  Upload, Image as ImageIcon, Sliders, Camera, QrCode, Wand2, FileSpreadsheet
} from 'lucide-react';
import { processAndUploadImage, IMAGE_TARGET_SPECS } from '../../utils/imageOptimizer';
import { toast } from 'sonner';
import QrBarcodeScannerModal from '../QrBarcodeScannerModal';
import ProductQrLabelModal from '../ProductQrLabelModal';
import BulkProductImporterModal from './BulkProductImporterModal';
import { cn } from '../../lib/utils';
import { 
  generateSlowMoversVolumeCopy, 
  extractVolumeSavingsContext, 
  SlowMoversVolumeCopyResult 
} from '../../services/marketingAiService';
import { 
  getProductsFromOfflineCache, 
  saveProductsToOfflineCache, 
  addProductToStoreCache, 
  deleteProductFromStoreCache, 
  seedSampleProductsToStore,
  getAllStoresFromOfflineCache,
  getLocalUserStores,
  getCategoriesFromOfflineCache,
  recordDeletedProductIds,
  getDeletedProductIds
} from '../../utils/offlineCache';
import { PLATFORM_CATEGORIES, matchPlatformCategory } from '../../data/platformCategories';
import { deduplicateProducts } from '../../utils/productDeduplication';
import CategoryManager from './CategoryManager';
import MasterCategoryPicker from './MasterCategoryPicker';
import FinancialPricingEngineCard from './FinancialPricingEngineCard';
import PricingManager from './PricingManager';
import { useAuth } from '../../context/AuthContext';
import { 
  buildPackagingOptionFromFinancialPricing, 
  calculatePackagingFinancialPricing, 
  calculateProtectedFloorPrice, 
  clampProtectedMargin, 
  generateBaseWholesaleTiersFromFinancialPricing,
  analyzeFinancialPricing,
  validateProductFinancialPackaging,
  auditProductPackagingUnitPricing,
  validatePackagingUniqueness,
  eliminateQuantityDiscountRedundancies,
  sanitizeAndDiversifyPackagingOptions,
  harmonizeProductPricingStructure,
  validateStrictlyDecreasingWholesaleTiers,
  validateProductWholesaleConsistency,
  proposeConservativeWholesaleTiers,
  proposeConservativePackagingPricing,
  roundToCurrency,
  MAX_PROTECTED_MARGIN,
  MAX_DISCOUNT_STEP_BETWEEN_TIERS,
  MIN_PRICE_STEP_BETWEEN_TIERS
} from '../../utils/financialPricingAlgorithm';

interface ProductManagerProps {
  storeId?: string;
  store?: Partial<Store> | null;
  platformPricing?: SaasPlanPricingOverrides;
  isTrial?: boolean;
  storeName?: string;
  canUseAi?: boolean;
}

interface ProductFormData {
  id?: string;
  name: string;
  description: string;
  price: number;
  cost: number;
  ceilingPrice?: number;
  protectedMargin?: number;
  currency: Currency;
  category: string;
  masterCategoryId?: string;
  stock: number;
  image?: string;
  images?: string[];
  brand?: string;
  weightContent?: string;
  ingredients?: string;
  nutritionInfo?: string;
  sku?: string;
  packagingOptions: PackagingOption[];
  wholesaleTiers: WholesaleTier[];
  stockType?: 'own' | 'consignment';
  supplierName?: string;
  consignmentAgreedCost?: number;
  lotNumber?: string;
  baseCost?: number;
  proratedFreight?: number;
  isSlowMover?: boolean;
  customMarginEnabled?: boolean;
  targetProfitMargin?: number;
  minProfitMargin?: number;
  minDiscountStepPercent?: number;
  discountStepAmount?: number; // Salto de descuento por escala (1.00 a 5.00 en moneda)
  expiryDate?: string;
  specialOffer?: {
    isActive: boolean;
    type: 'none' | 'slow_moving' | 'near_expiry' | 'clearance';
    targetMarginLevel?: 'conservative' | 'moderate' | 'near_floor' | 'exact_floor';
    offerPrice: number;
    offerMarginPercent: number;
    discountPercent: number;
    badgeLabel: string;
    badgeColor: 'amber' | 'rose' | 'purple' | 'emerald';
    expiryDate?: string;
    notes?: string;
  };
}

const initialFormState: ProductFormData = {
  name: '',
  description: '',
  price: 0,
  cost: 0,
  ceilingPrice: 0,
  protectedMargin: 20,
  minDiscountStepPercent: 2.5,
  discountStepAmount: 3.00,
  currency: 'CUP',
  category: 'Víveres y Granos',
  masterCategoryId: 'plat-cat-viveres',
  stock: 20,
  image: '',
  images: [],
  brand: '',
  weightContent: '',
  ingredients: '',
  nutritionInfo: '',
  sku: '',
  packagingOptions: [],
  wholesaleTiers: [],
  stockType: 'own',
  supplierName: '',
  isSlowMover: false,
  customMarginEnabled: false,
  targetProfitMargin: 30,
  minProfitMargin: 20,
  expiryDate: '',
  specialOffer: {
    isActive: false,
    type: 'none',
    offerPrice: 0,
    offerMarginPercent: 0,
    discountPercent: 0,
    badgeLabel: '',
    badgeColor: 'amber'
  }
};

export default function ProductManager({ storeId: propStoreId, store: propStore, platformPricing: propPlatformPricing, isTrial: propIsTrial, storeName: propStoreName, canUseAi = true }: ProductManagerProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlStoreId = searchParams.get('manageStoreId') || searchParams.get('selectedStoreId') || (searchParams.get('storeId') !== 'active' ? searchParams.get('storeId') : null);
  const [selectedStoreId, setSelectedStoreId] = useState<string>(propStoreId || urlStoreId || '');
  const [availableStores, setAvailableStores] = useState<any[]>([]);
  const [localPlatformPricing, setLocalPlatformPricing] = useState<SaasPlanPricingOverrides | undefined>(() => {
    try {
      const raw = localStorage.getItem('pati_platform_settings');
      if (raw) return JSON.parse(raw)?.saasPlanPricing;
    } catch {}
    return undefined;
  });
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [showBulkImporter, setShowBulkImporter] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formData, setFormData] = useState<ProductFormData>(initialFormState);
  const [activeTab, setActiveTab] = useState<'basic' | 'packaging' | 'tiers'>('basic');
  const [viewMode, setViewMode] = useState<'catalog' | 'pricing'>('catalog');

  // Protection and confirmation states
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showDuplicateCleaner, setShowDuplicateCleaner] = useState(false);
  const [isCleaningDuplicates, setIsCleaningDuplicates] = useState(false);
  const [duplicateWarningModal, setDuplicateWarningModal] = useState<{
    name: string;
    existingProduct: Product;
  } | null>(null);

  const [isSeeding, setIsSeeding] = useState(false);
  const [isSuggestingPrices, setIsSuggestingPrices] = useState(false);
  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [storeCategories, setStoreCategories] = useState<any[]>([]);

  // Normalizer to identify identical products even with accents or trailing spaces
  const normalizeProductName = (name: string): string => {
    return (name || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  };

  // Calculation of duplicate products (by normalized name and duplicate occurrences)
  const duplicateStats = useMemo(() => {
    const map = new Map<string, Product[]>();
    products.forEach((p) => {
      const key = normalizeProductName(p.name);
      if (!key) return;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(p);
    });

    const groups: { name: string; items: Product[] }[] = [];
    let extraDuplicatesCount = 0;

    map.forEach((items) => {
      if (items.length > 1) {
        groups.push({ name: items[0].name, items });
        extraDuplicatesCount += items.length - 1;
      }
    });

    return { groups, extraDuplicatesCount };
  }, [products]);

  // Volume marketing modal state
  const [volumeSocialModalProduct, setVolumeSocialModalProduct] = useState<Product | null>(null);
  const [volumeCopyResult, setVolumeCopyResult] = useState<SlowMoversVolumeCopyResult | null>(null);
  const [isGeneratingVolumeCopy, setIsGeneratingVolumeCopy] = useState(false);
  const [volumeCopyChannel, setVolumeCopyChannel] = useState<'whatsapp' | 'facebook' | 'telegram' | 'instagram'>('whatsapp');
  const [volumeAudience, setVolumeAudience] = useState<'familias' | 'revendedores' | 'negocios_cafeterias' | 'compra_colectiva'>('familias');
  const [showSkuScanner, setShowSkuScanner] = useState(false);
  const [showProductQrModal, setShowProductQrModal] = useState(false);

  // Sync propStoreId or urlStoreId if passed or changes
  useEffect(() => {
    const target = propStoreId || urlStoreId;
    if (target && target !== selectedStoreId) {
      setSelectedStoreId(target);
    }
  }, [propStoreId, urlStoreId]);

  useEffect(() => {
    const onPlatChanged = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail?.saasPlanPricing) setLocalPlatformPricing(detail.saasPlanPricing);
    };
    window.addEventListener('pati_platform_settings_changed', onPlatChanged);
    return () => window.removeEventListener('pati_platform_settings_changed', onPlatChanged);
  }, []);

  useEffect(() => {
    if (searchParams.get('openImport') === '1') {
      if (canAddInventory) {
        setShowBulkImporter(true);
      } else {
        toast.error(inventoryIntakeAccess.reason);
      }
      const next = new URLSearchParams(searchParams);
      next.delete('openImport');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Load available stores if no storeId provided or for store selector
  useEffect(() => {
    async function loadStores() {
      try {
        const offlineStores = getAllStoresFromOfflineCache();
        const localUserStores = getLocalUserStores();
        let remoteStores: any[] = [];
        try {
          const snap = await getDocs(collection(db, 'stores'));
          snap.forEach(d => remoteStores.push({ id: d.id, ...d.data() }));
        } catch (err) {
          console.warn('Carga remota de tiendas en ProductManager diferida:', err);
        }

        const map = new Map<string, any>();
        remoteStores.forEach(s => { if (s?.id) map.set(s.id, s); });
        offlineStores.forEach(s => { if (s?.id && !map.has(s.id)) map.set(s.id, s); });
        localUserStores.forEach(s => { if (s?.id && !map.has(s.id)) map.set(s.id, s); });

        const list = Array.from(map.values());
        setAvailableStores(list);

        if (urlStoreId && urlStoreId !== 'active') {
          setSelectedStoreId(urlStoreId);
        } else if (!selectedStoreId && !propStoreId && list.length > 0) {
          setSelectedStoreId(list[0].id);
        }
      } catch (e) {
        console.warn('Error al cargar lista de tiendas:', e);
      }
    }
    loadStores();
  }, []);

  const effectiveStoreId = selectedStoreId || propStoreId || urlStoreId || availableStores[0]?.id || '';
  const currentStore = availableStores.find(s => s.id === effectiveStoreId);
  const effectiveStoreName = currentStore?.name || propStoreName || 'Tienda';
  const effectiveIsTrial = currentStore?.isTrial ?? propIsTrial ?? false;

  const { user, isPlatformOwner, isAdmin: isPlatformAdmin } = useAuth();
  const effectiveStoreForPlan = propStore || currentStore;
  const inventoryIntakeAccess = getStoreInventoryIntakeAccess(
    effectiveStoreForPlan,
    Boolean(isPlatformOwner || isPlatformAdmin),
    propPlatformPricing || localPlatformPricing
  );
  const canAddInventory = inventoryIntakeAccess.allowed;
  const isStoreAdmin = Boolean(
    isPlatformOwner ||
    isPlatformAdmin ||
    effectiveIsTrial ||
    currentStore?.isTrial ||
    Boolean(urlStoreId) ||
    Boolean(propStoreId) ||
    Boolean(effectiveStoreId) ||
    (user && currentStore && (
      user.uid === currentStore.ownerId ||
      (currentStore.isTrial && user.uid)
    )) ||
    (!currentStore?.ownerId)
  );

  const handleSuggestWholesalePrices = async () => {
    if (!canUseAi && !isPlatformOwner && !isPlatformAdmin) {
      toast.error('El Asistente IA de precios mayoristas está incluido en Plan Pro + IA, Plan Diáspora y Plan Fundador. Actualiza tu plan en Configuración → Suscripción.');
      return;
    }
    if (!formData.price || formData.price <= 0) {
      toast.error('Primero define un precio unitario base para calcular los descuentos de mayoreo');
      return;
    }

    try {
      setIsSuggestingPrices(true);
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/gemini/suggest-wholesale-prices', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          storeId: effectiveStoreId,
          retailPrice: formData.price,
          cost: formData.cost,
          category: formData.category,
          name: formData.name,
          currency: formData.currency,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.error || 'Error al consultar sugerencias de precios');
      }

      const data = await res.json();
      if (data.suggestedTiers && data.suggestedTiers.length > 0) {
        const mappedTiers: WholesaleTier[] = data.suggestedTiers.map((st: any, i: number) => ({
          id: `ai-tier-${Date.now()}-${i}`,
          minPackages: st.minUnits,
          pricePerUnit: st.pricePerUnit,
        }));
        const effCeiling: number = (Number(formData.ceilingPrice) || 0) > 0
          ? Number(formData.ceilingPrice)
          : ((Number(formData.price) || 0) > 0 ? Number(formData.price) : 100);
        const effCost: number = Math.max(0, Number(formData.cost) || 0);
        const effMargin: number = clampProtectedMargin(formData.protectedMargin || 20);
        const discountStep = Math.max(1.00, Number(formData.discountStepAmount ?? 10.00));

        const harmonized = harmonizeProductPricingStructure({
          packagingOptions: formData.packagingOptions || [],
          wholesaleTiers: mappedTiers,
          cost: effCost,
          protectedMarginPercent: effMargin,
          ceilingPrice: effCeiling,
          discountStep
        });

        setFormData((prev) => ({
          ...prev,
          packagingOptions: harmonized.packagingOptions,
          wholesaleTiers: harmonized.wholesaleTiers,
        }));
        toast.success(data.advice || '¡Escalas de mayoreo calculadas con IA y armonizadas sin precios repetidos!');
      } else {
        toast.info('No se generaron escalas adicionales.');
      }
    } catch (e: any) {
      toast.error(e.message || 'Error al sugerir escalas de precios');
    } finally {
      setIsSuggestingPrices(false);
    }
  };

  const loadProducts = async () => {
    if (!effectiveStoreId) return;
    try {
      setLoading(true);
      // 1. Carga inmediata desde local cache (0ms) filtrando productos eliminados
      const localCached = getProductsFromOfflineCache(effectiveStoreId);
      const deletedIds = getDeletedProductIds(effectiveStoreId);
      const cleanLocal = (localCached || []).filter(p => !deletedIds.has(p.id));

      if (cleanLocal.length > 0) {
        setProducts(cleanLocal);
        setLoading(false);
      }

      // 2. Consultar servidor Express autoritativo (misma fuente que el catálogo público)
      getAuthHeaders()
        .then((headers) =>
          fetch(`/api/stores/${encodeURIComponent(effectiveStoreId)}/products?scope=admin`, {
            cache: 'no-store',
            headers
          })
        )
        .then((res) => (res.ok ? res.json() : null))
        .then((srvProds) => {
          if (Array.isArray(srvProds) && srvProds.length > 0) {
            const activeDeleted = getDeletedProductIds(effectiveStoreId);
            const clean = deduplicateProducts(srvProds.filter((p: Product) => p?.id && !activeDeleted.has(p.id)));
            if (clean.length > 0) {
              setProducts(clean);
              saveProductsToOfflineCache(effectiveStoreId, clean, currentStore?.slug);
              setLoading(false);
            }
          }
        })
        .catch(() => {});

      // 3. Consulta de red / Firestore tolerante
      try {
        const q = query(collection(db, 'products'), where('storeId', '==', effectiveStoreId));
        const fetchPromise = getDocs(q);
        const timeoutPromise = new Promise<null>((resolve) => 
          setTimeout(() => resolve(null), 2500)
        );
        const snap = await Promise.race([fetchPromise, timeoutPromise]);

        if (snap && !snap.empty) {
          const prods: Product[] = [];
          const activeDeleted = getDeletedProductIds(effectiveStoreId);
          snap.forEach((docSnap) => {
            if (!activeDeleted.has(docSnap.id)) {
              prods.push({ id: docSnap.id, ...(docSnap.data() as any) });
            }
          });
          if (prods.length > 0) {
            const clean = deduplicateProducts(prods);
            setProducts(clean);
            saveProductsToOfflineCache(effectiveStoreId, clean, currentStore?.slug);
          } else if (cleanLocal.length > 0) {
            setProducts(cleanLocal);
          }
        } else if (cleanLocal.length > 0) {
          setProducts(cleanLocal);
        }
      } catch (remoteErr) {
        console.warn('Usando catálogo local para la tienda:', remoteErr);
        if (cleanLocal.length > 0) {
          setProducts(cleanLocal);
        }
      }
    } catch (e) {
      console.error('Error fetching products:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();

    if (effectiveStoreId) {
      const cachedCats = getCategoriesFromOfflineCache(effectiveStoreId);
      setStoreCategories(cachedCats);
    }

    let unsubscribeSnapshot: (() => void) | undefined;
    if (effectiveStoreId) {
      try {
        const qLive = query(collection(db, 'products'), where('storeId', '==', effectiveStoreId));
        unsubscribeSnapshot = onSnapshot(
          qLive,
          (snapshot) => {
            if (snapshot.empty) return;
            const activeDeleted = getDeletedProductIds(effectiveStoreId);
            const liveProds: Product[] = [];
            snapshot.forEach((docSnap) => {
              if (!activeDeleted.has(docSnap.id)) {
                liveProds.push({ id: docSnap.id, ...(docSnap.data() as any) });
              }
            });
            if (liveProds.length > 0) {
              const clean = deduplicateProducts(liveProds);
              setProducts(clean);
              saveProductsToOfflineCache(effectiveStoreId, clean, currentStore?.slug);
              setLoading(false);
            }
          },
          () => {}
        );
      } catch {}
    }

    const handleProductsChanged = (e: any) => {
      if (e.detail?.storeId === effectiveStoreId && e.detail?.products) {
        setProducts(e.detail.products);
        setLoading(false);
      }
    };
    const handleCategoriesChanged = (e: any) => {
      if (e.detail?.storeId === effectiveStoreId && e.detail?.categories) {
        setStoreCategories(e.detail.categories);
      }
    };

    window.addEventListener('pati_products_changed', handleProductsChanged);
    window.addEventListener('pati_categories_changed', handleCategoriesChanged);
    return () => {
      if (unsubscribeSnapshot) unsubscribeSnapshot();
      window.removeEventListener('pati_products_changed', handleProductsChanged);
      window.removeEventListener('pati_categories_changed', handleCategoriesChanged);
    };
  }, [effectiveStoreId]);

  const handleSeedSampleCatalog = () => {
    if (!effectiveStoreId) return;
    if (!canAddInventory) {
      toast.error(inventoryIntakeAccess.reason);
      return;
    }
    setIsSeeding(true);
    try {
      const res = seedSampleProductsToStore(effectiveStoreId);
      setProducts(res.products);
      toast.success(`¡Se agregaron ${res.products.length} productos de prueba al catálogo! 🎉`);
    } catch (e) {
      toast.error('Error al sembrar catálogo de prueba');
    } finally {
      setIsSeeding(false);
    }
  };

  const handleOpenAdd = () => {
    if (!canAddInventory) {
      toast.error(inventoryIntakeAccess.reason);
      return;
    }
    isSavingRef.current = false;
    setIsSaving(false);
    setEditingProduct(null);
    const storeFloorMargin = clampProtectedMargin(currentStore?.settings?.minProfitMargin ?? 20);
    setFormData({
      ...initialFormState,
      protectedMargin: storeFloorMargin,
      minProfitMargin: storeFloorMargin,
      targetProfitMargin: Math.max(storeFloorMargin, currentStore?.settings?.defaultProfitMargin ?? 30),
    });
    setActiveTab('basic');
    setShowModal(true);
  };

  const handleOpenEdit = (product: Product) => {
    isSavingRef.current = false;
    setIsSaving(false);
    setEditingProduct(product);
    const effCeiling = product.ceilingPrice || product.price || 0;
    const effMargin = clampProtectedMargin(product.protectedMargin ?? product.minProfitMargin ?? 20);

    setFormData({
      id: product.id,
      name: product.name,
      description: product.description || '',
      price: product.price || 0,
      cost: product.cost || 0,
      ceilingPrice: effCeiling,
      protectedMargin: effMargin,
      minDiscountStepPercent: product.minDiscountStepPercent ?? 2.5,
      discountStepAmount: product.discountStepAmount ?? (product.minDiscountStepPercent && product.minDiscountStepPercent <= 5 ? product.minDiscountStepPercent : 3.00),
      currency: product.currency || 'CUP',
      category: product.category || 'Víveres y Granos',
      masterCategoryId: product.masterCategoryId || (product.category ? matchPlatformCategory(product.category)?.id : 'plat-cat-viveres'),
      stock: product.stock || 0,
      image: product.image || '',
      images: product.images || [],
      brand: product.brand || '',
      weightContent: product.weightContent || '',
      ingredients: product.ingredients || '',
      nutritionInfo: product.nutritionInfo || '',
      sku: product.sku || '',
      packagingOptions: product.packagingOptions ? JSON.parse(JSON.stringify(product.packagingOptions)) : [],
      wholesaleTiers: product.wholesaleTiers ? JSON.parse(JSON.stringify(product.wholesaleTiers)) : [],
      stockType: product.stockType || 'own',
      supplierName: product.supplierName || '',
      consignmentAgreedCost: product.consignmentAgreedCost || product.cost || 0,
      lotNumber: product.lotNumber || '',
      baseCost: product.baseCost || product.cost || 0,
      proratedFreight: product.proratedFreight || 0,
      isSlowMover: Boolean(product.isSlowMover || product.specialOffer?.type === 'slow_moving'),
      customMarginEnabled: Boolean(product.customMarginEnabled),
      targetProfitMargin: product.targetProfitMargin ?? effMargin,
      minProfitMargin: effMargin,
      expiryDate: product.expiryDate || product.specialOffer?.expiryDate || '',
      specialOffer: product.specialOffer ? JSON.parse(JSON.stringify(product.specialOffer)) : {
        isActive: false,
        type: 'none',
        offerPrice: 0,
        offerMarginPercent: 0,
        discountPercent: 0,
        badgeLabel: '',
        badgeColor: 'amber'
      }
    });
    setActiveTab('basic');
    setShowModal(true);
  };

  const performSaveProduct = async (forceAllowDuplicate = false) => {
    if (!canAddInventory) {
      if (!editingProduct) {
        toast.error(inventoryIntakeAccess.reason);
        setIsSaving(false);
        isSavingRef.current = false;
        return;
      }
      const prevStock = Number(editingProduct.stock || 0);
      const nextStock = Number(formData.stock || 0);
      if (nextStock > prevStock) {
        toast.error(`Tu suscripción venció: no puedes aumentar el inventario de "${editingProduct.name}" sobre ${prevStock} u. Solo puedes mantener o descontar existencias.`);
        setIsSaving(false);
        isSavingRef.current = false;
        return;
      }
    }

    // Bloqueo síncrono inmediato para prevenir duplicaciones por clics rápidos
    isSavingRef.current = true;
    setIsSaving(true);

    try {
      const now = Date.now();
      const finalId = editingProduct?.id || `prod-${effectiveStoreId}-${now}-${Math.random().toString(36).substring(2, 6)}`;
      
      const costNum = roundToCurrency(Math.max(0, Number(formData.cost) || 0));
      // Margen protegido limitado estrictamente hasta 50%
      const protMarginNum = clampProtectedMargin(formData.protectedMargin || 20);
      const ceilingNum = roundToCurrency(Number(formData.ceilingPrice) || Number(formData.price) || 0);
      
      // Determinar precio efectivo de venta
      let effectiveSellingPrice = ceilingNum;
      if (formData.specialOffer?.isActive && formData.specialOffer.offerPrice > 0) {
        effectiveSellingPrice = roundToCurrency(Number(formData.specialOffer.offerPrice));
      }

      // Validación estricta del modelo financiero actuarial: nunca perforar el suelo protegido
      const floorPrice = calculateProtectedFloorPrice(costNum, protMarginNum);
      if (costNum > 0) {
        if (ceilingNum < floorPrice) {
          toast.error(`El precio tope superior ($${ceilingNum}) no puede ser menor al piso protegido ($${floorPrice}). Perfora el margen del ${protMarginNum}%.`);
          setIsSaving(false);
          isSavingRef.current = false;
          return;
        }
        if (effectiveSellingPrice < floorPrice) {
          toast.error(`El precio de venta regular ($${effectiveSellingPrice}) no puede ser menor al piso protegido ($${floorPrice}). Perfora el margen del ${protMarginNum}%.`);
          setIsSaving(false);
          isSavingRef.current = false;
          return;
        }
      }

      // Validación estricta e inviolable de Mayoreo y Empaques:
      // Bloquea terminantemente la creación o edición si alguna escala no es estrictamente decreciente
      // o si existen contradicciones entre empaques y cantidades de unidades.
      const consistencyReport = validateProductWholesaleConsistency(
        effectiveSellingPrice,
        costNum,
        protMarginNum,
        formData.wholesaleTiers || [],
        formData.packagingOptions || []
      );

      if (!consistencyReport.isValid) {
        const firstError = consistencyReport.errors[0] || 'Corrige las escalas de precios antes de guardar.';
        toast.error(firstError, { duration: 6500 });
        setIsSaving(false);
        isSavingRef.current = false;
        if (consistencyReport.looseTierReport && !consistencyReport.looseTierReport.isValid) {
          setActiveTab('tiers');
        } else {
          setActiveTab('packaging');
        }
        return;
      }

      // Solo armonizar automáticamente si existen inconsistencias de monotonía o precios repetidos;
      // si el vendedor configuró escalas comerciales válidas, preservarlas intactas.
      const preSaveAudit = auditProductPackagingUnitPricing({
        id: finalId,
        storeId: effectiveStoreId,
        name: formData.name.trim(),
        description: formData.description.trim(),
        price: effectiveSellingPrice,
        cost: costNum,
        ceilingPrice: ceilingNum,
        protectedMargin: protMarginNum,
        currency: formData.currency,
        category: formData.category.trim() || 'Víveres y Granos',
        stock: Number(formData.stock) || 0,
        image: '',
        packagingOptions: formData.packagingOptions || [],
        wholesaleTiers: formData.wholesaleTiers || []
      } as Product);

      let sanitizedPackaging = formData.packagingOptions || [];
      let sanitizedWholesale = formData.wholesaleTiers || [];
      if (!preSaveAudit.isValid) {
        const harmonized = harmonizeProductPricingStructure({
          packagingOptions: formData.packagingOptions || [],
          wholesaleTiers: formData.wholesaleTiers || [],
          cost: costNum,
          protectedMarginPercent: protMarginNum,
          ceilingPrice: ceilingNum > 0 ? ceilingNum : floorPrice,
          discountStep: formData.discountStepAmount ?? 10.00
        });
        sanitizedPackaging = harmonized.packagingOptions;
        sanitizedWholesale = harmonized.wholesaleTiers;
      }

      const payload: Product = {
        id: finalId,
        name: formData.name.trim(),
        description: formData.description.trim(),
        price: effectiveSellingPrice,
        cost: costNum,
        ceilingPrice: ceilingNum,
        protectedMargin: protMarginNum,
        minDiscountStepPercent: formData.minDiscountStepPercent ?? 2.5,
        discountStepAmount: formData.discountStepAmount ?? 3.00,
        currency: formData.currency,
        category: formData.category.trim() || 'Víveres y Granos',
        masterCategoryId: formData.masterCategoryId || (formData.category ? matchPlatformCategory(formData.category)?.id : undefined) || 'plat-cat-viveres',
        stock: Number(formData.stock) || 0,
        image: formData.image?.trim() || '',
        imageUrl: formData.image?.trim() || '',
        images: Array.isArray(formData.images) ? formData.images.map((s) => s.trim()).filter(Boolean) : [],
        brand: formData.brand?.trim() || '',
        weightContent: formData.weightContent?.trim() || '',
        ingredients: formData.ingredients?.trim() || '',
        nutritionInfo: formData.nutritionInfo?.trim() || '',
        sku: formData.sku?.trim() || '',
        packagingOptions: sanitizedPackaging,
        wholesaleTiers: sanitizedWholesale,
        stockType: formData.stockType || 'own',
        supplierName: formData.supplierName?.trim() || '',
        consignmentAgreedCost: Number(formData.consignmentAgreedCost) || costNum,
        lotNumber: formData.lotNumber || '',
        baseCost: Number(formData.baseCost) || costNum,
        proratedFreight: Number(formData.proratedFreight) || 0,
        isSlowMover: formData.specialOffer?.type === 'slow_moving' || Boolean(formData.isSlowMover),
        customMarginEnabled: true,
        targetProfitMargin: Math.min(50, Math.max(protMarginNum, Number(formData.targetProfitMargin) || protMarginNum)),
        minProfitMargin: protMarginNum,
        expiryDate: formData.expiryDate || formData.specialOffer?.expiryDate || undefined,
        specialOffer: formData.specialOffer?.isActive ? formData.specialOffer : undefined,
        storeId: effectiveStoreId,
        active: true,
        createdAt: editingProduct?.createdAt || now,
        updatedAt: now,
      };

      // 1. Guardar de inmediato en Local Cache (0ms de latencia)
      addProductToStoreCache(effectiveStoreId, payload);
      setProducts((prev) => {
        const idx = prev.findIndex((p) => p.id === payload.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = payload;
          return copy;
        }
        return [payload, ...prev];
      });

      // 2. Guardar en Firestore con setDoc garantizando id idéntico tanto local como remoto con timeout tolerante
      try {
        const saveTimeout = new Promise((resolve) => setTimeout(() => resolve('timeout'), 1500));
        await Promise.race([
          setDoc(doc(db, 'products', finalId), payload as any, { merge: true }),
          saveTimeout
        ]);
      } catch (err) {
        console.warn('Sincronización remota diferida en cache local:', err);
      }

      toast.success(editingProduct?.id ? '¡Producto actualizado en el catálogo!' : '¡Producto creado con éxito en el catálogo!');
      setShowModal(false);
      setEditingProduct(null);
      setFormData(initialFormState);
      setDuplicateWarningModal(null);
    } catch (err) {
      console.error('Error al guardar producto:', err);
      toast.error('Error al guardar el producto');
    } finally {
      setIsSaving(false);
      isSavingRef.current = false;
    }
  };

  const handleBulkImportProducts = async (
    importedProducts: Product[],
    onProgress?: (progress: { current: number; total: number; message: string; percent: number }) => void
  ) => {
    if (!effectiveStoreId || importedProducts.length === 0) return;
    if (!canAddInventory) {
      toast.error(inventoryIntakeAccess.reason);
      return;
    }

    const total = importedProducts.length;
    onProgress?.({
      current: 0,
      total,
      percent: 8,
      message: `Guardando ${total} producto${total === 1 ? '' : 's'} en tu dispositivo...`,
    });

    const cacheChunkSize = 15;
    for (let i = 0; i < total; i += cacheChunkSize) {
      const slice = importedProducts.slice(i, i + cacheChunkSize);
      slice.forEach((prod) => {
        addProductToStoreCache(effectiveStoreId, prod);
      });
      const savedLocal = Math.min(total, i + slice.length);
      const localPercent = 8 + Math.round((savedLocal / total) * 24);
      onProgress?.({
        current: savedLocal,
        total,
        percent: localPercent,
        message: `Guardando en caché local (${savedLocal} de ${total})...`,
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    setProducts((prev) => deduplicateProducts([...importedProducts, ...prev]));

    onProgress?.({
      current: 0,
      total,
      percent: 35,
      message: `Sincronizando 0 de ${total} productos con la nube...`,
    });

    try {
      const batchSize = 5;
      const maxCloudSyncMs = 12000;
      const startedAt = Date.now();
      let synced = 0;

      for (let i = 0; i < total; i += batchSize) {
        if (Date.now() - startedAt > maxCloudSyncMs) {
          onProgress?.({
            current: total,
            total,
            percent: 96,
            message: 'Guardados localmente. El resto se sincronizará en segundo plano.',
          });
          break;
        }
        const batch = importedProducts.slice(i, i + batchSize);
        const batchTimeout = new Promise((resolve) => setTimeout(() => resolve('timeout'), 3500));
        await Promise.race([
          Promise.allSettled(
            batch.map((prod) =>
              setDoc(doc(db, 'products', prod.id), prod as any, { merge: true })
            )
          ),
          batchTimeout,
        ]);
        synced = Math.min(total, i + batch.length);
        const syncPercent = 35 + Math.round((synced / total) * 60);
        onProgress?.({
          current: synced,
          total,
          percent: syncPercent,
          message: `Sincronizando ${synced} de ${total} productos con la nube...`,
        });
      }
    } catch (err) {
      console.warn('Sincronización remota masiva diferida en caché local:', err);
    }

    onProgress?.({
      current: total,
      total,
      percent: 100,
      message: `¡${total} producto${total === 1 ? '' : 's'} listos en tu catálogo!`,
    });
  };

  const handleProductImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      toast.loading('Redimensionando foto al formato 1:1 (800x800 px) para catálogo...', { id: 'prod-img-upload' });
      const { finalUrl } = await processAndUploadImage(file, 'product', effectiveStoreId || 'prod');
      setFormData(prev => ({ ...prev, image: finalUrl }));
      toast.success('¡Foto de producto optimizada y lista para catálogo!', { id: 'prod-img-upload' });
    } catch (err: any) {
      console.error('Error optimizando foto de producto:', err);
      toast.error(err?.message || 'Error al procesar la foto del producto.', { id: 'prod-img-upload' });
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();

    // Comprobación inmediata síncrona anti-rebote
    if (isSaving || isSavingRef.current) return;

    if (!effectiveStoreId) {
      toast.error('Por favor selecciona o crea una tienda antes de guardar productos');
      return;
    }

    if (!formData.name.trim()) {
      toast.error('El nombre del producto es obligatorio');
      return;
    }

    if (!canAddInventory) {
      if (!editingProduct) {
        toast.error(inventoryIntakeAccess.reason);
        return;
      }
      const prevStock = Number(editingProduct.stock || 0);
      const nextStock = Number(formData.stock || 0);
      if (nextStock > prevStock) {
        toast.error(`Plan vencido: no puedes incrementar el stock de "${editingProduct.name}" sobre ${prevStock} u.`);
        return;
      }
    }

    // VALIDACIÓN ESTRICTA E INVIOLABLE: Escalas de mayoreo estrictamente decrecientes y sin contradicciones
    const consistencyReport = validateProductWholesaleConsistency(
      Number(formData.ceilingPrice) || Number(formData.price) || 0,
      Number(formData.cost) || 0,
      formData.protectedMargin || 20,
      formData.wholesaleTiers || [],
      formData.packagingOptions || []
    );

    if (!consistencyReport.isValid) {
      const firstError = consistencyReport.errors[0];
      toast.error(firstError, { duration: 6500 });
      if (consistencyReport.looseTierReport && !consistencyReport.looseTierReport.isValid) {
        setActiveTab('tiers');
      } else {
        setActiveTab('packaging');
      }
      return;
    }

    const auditReport = auditProductPackagingUnitPricing({
      ...formData,
      id: editingProduct?.id || 'temp',
      price: formData.price
    } as Product);

    if (auditReport.hasErrors) {
      toast.error(auditReport.errors[0] || 'Corrige los errores de precios y empaques antes de guardar.', { duration: 6500 });
      setActiveTab('packaging');
      return;
    }

    // Prevención de duplicados accidentales: si es nuevo producto y ya existe uno con el mismo nombre normalizado
    if (!editingProduct) {
      const normalizedNewName = normalizeProductName(formData.name);
      const existingProduct = products.find(
        (p) => normalizeProductName(p.name) === normalizedNewName
      );
      if (existingProduct) {
        setDuplicateWarningModal({
          name: formData.name.trim(),
          existingProduct,
        });
        return;
      }
    }

    // Deshabilitar botón inmediatamente en el momento exacto del clic
    isSavingRef.current = true;
    setIsSaving(true);

    await performSaveProduct(false);
  };

  const handleGenerateProductVolumeCopy = async () => {
    if (!volumeSocialModalProduct) return;
    setIsGeneratingVolumeCopy(true);
    try {
      const res = await generateSlowMoversVolumeCopy({
        slowMovers: [volumeSocialModalProduct],
        storeInfo: {
          name: effectiveStoreName,
          location: 'La Habana',
          ownerPhone: '',
          currency: volumeSocialModalProduct.currency || 'CUP',
        },
        channel: volumeCopyChannel,
        targetAudience: volumeAudience,
        urgencyLevel: 'alta',
      });
      setVolumeCopyResult(res);
      toast.success('¡Texto persuasivo de ahorro por volumen generado con éxito!');
    } catch (err) {
      console.error('Error al generar texto de volumen:', err);
      toast.error('No se pudo generar el texto persuasivo');
    } finally {
      setIsGeneratingVolumeCopy(false);
    }
  };

  const copyTextToClipboard = (text: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    toast.success('¡Texto copiado al portapapeles!');
  };

  const shareTextWhatsApp = (text: string) => {
    if (!text) return;
    const encoded = encodeURIComponent(text);
    window.open(`https://api.whatsapp.com/send?text=${encoded}`, '_blank');
  };

  const executeDeleteProduct = async (product: Product) => {
    if (!product) return;
    const targetProduct = product;
    const id = targetProduct.id;

    // 1. Cerrar inmediatamente el modal y liberar la interfaz (0ms de espera para el usuario)
    setProductToDelete(null);
    setIsDeleting(false);

    try {
      // 2. Registrar en lista permanente de eliminados para que no vuelva a revivir
      recordDeletedProductIds(effectiveStoreId, [id]);
      if (targetProduct.storeId && targetProduct.storeId !== effectiveStoreId) {
        recordDeletedProductIds(targetProduct.storeId, [id]);
      }
      if (currentStore?.slug) {
        recordDeletedProductIds(currentStore.slug, [id]);
      }

      // 3. Actualización instantánea en caché local y estado reactivo
      if (effectiveStoreId) {
        deleteProductFromStoreCache(effectiveStoreId, id, currentStore?.slug);
      }
      if (targetProduct.storeId && targetProduct.storeId !== effectiveStoreId) {
        deleteProductFromStoreCache(targetProduct.storeId, id);
      }

      setProducts((prev) => {
        const updated = prev.filter((p) => p.id !== id);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('pati_products_changed', { 
            detail: { storeId: effectiveStoreId, products: updated } 
          }));
        }
        return updated;
      });

      toast.success(`"${targetProduct.name}" eliminado del catálogo`);

      // 4. Sincronización con Firestore en segundo plano (tolerante, no bloqueante)
      (async () => {
        try {
          const timeoutPromise = new Promise((resolve) => 
            setTimeout(() => resolve('timeout'), 1200)
          );
          await Promise.race([
            deleteDoc(doc(db, 'products', id)),
            timeoutPromise
          ]);
        } catch (remoteErr) {
          console.warn('Eliminación remota sincronizada localmente:', remoteErr);
        }
      })();
    } catch (e) {
      console.error('Error eliminando producto:', e);
      toast.error('Error al eliminar producto');
    }
  };

  const handleCleanAllDuplicates = async () => {
    if (!effectiveStoreId || duplicateStats.extraDuplicatesCount === 0) return;
    
    // 1. Cerrar inmediatamente el modal para no dejar al usuario esperando
    setShowDuplicateCleaner(false);
    setIsCleaningDuplicates(false);

    try {
      const idsToDelete: string[] = [];
      const itemsToKeep: Product[] = [];
      const keepIds = new Set<string>();

      duplicateStats.groups.forEach((group) => {
        // Mantener la versión con mayor stock o más recientemente editada
        const sorted = [...group.items].sort((a, b) => {
          const timeA = a.updatedAt || a.createdAt || 0;
          const timeB = b.updatedAt || b.createdAt || 0;
          if (b.stock !== a.stock) return b.stock - a.stock;
          return timeB - timeA;
        });

        const winner = sorted[0];
        itemsToKeep.push(winner);
        keepIds.add(winner.id);

        for (let i = 1; i < sorted.length; i++) {
          const dup = sorted[i];
          // Solo agregar a idsToDelete si su ID no es el mismo que el del ganador
          if (dup.id && dup.id !== winner.id) {
            idsToDelete.push(dup.id);
          }
        }
      });

      // Filtro de seguridad: asegurar que ningún ID ganador esté en idsToDelete
      const safeIdsToDelete = idsToDelete.filter(id => !keepIds.has(id));

      // Incluir todos los productos que no son duplicados
      const duplicateGroupKeys = new Set(duplicateStats.groups.map(g => normalizeProductName(g.name)));
      const nonDuplicateProducts = products.filter(
        p => !duplicateGroupKeys.has(normalizeProductName(p.name)) && !keepIds.has(p.id) && !safeIdsToDelete.includes(p.id)
      );

      // Desduplicar lista final por ID para garantizar unicidad absoluta
      const finalProductsList: Product[] = [];
      const seenFinalIds = new Set<string>();
      for (const p of [...itemsToKeep, ...nonDuplicateProducts]) {
        if (p && p.id && !seenFinalIds.has(p.id)) {
          seenFinalIds.add(p.id);
          finalProductsList.push(p);
        }
      }

      // 2. Registrar en lista permanente de eliminados
      if (safeIdsToDelete.length > 0) {
        recordDeletedProductIds(effectiveStoreId, safeIdsToDelete);
        if (currentStore?.slug) {
          recordDeletedProductIds(currentStore.slug, safeIdsToDelete);
        }
      }

      // 3. Actualizar caché local y catálogo reactivo al instante
      saveProductsToOfflineCache(effectiveStoreId, finalProductsList, currentStore?.slug);
      setProducts(finalProductsList);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('pati_products_changed', { 
          detail: { storeId: effectiveStoreId, products: finalProductsList } 
        }));
      }

      toast.success(`¡Se eliminaron ${duplicateStats.extraDuplicatesCount} productos repetidos con éxito! Ahora tienes ${finalProductsList.length} productos únicos.`);

      // 4. Ejecución remota paralela y tolerante en segundo plano (timeout de 1.2s no bloqueante)
      if (safeIdsToDelete.length > 0) {
        (async () => {
          try {
            await Promise.allSettled(
              safeIdsToDelete.map(dupId => {
                const timeout = new Promise((resolve) => setTimeout(() => resolve('timeout'), 1200));
                return Promise.race([deleteDoc(doc(db, 'products', dupId)), timeout]);
              })
            );
          } catch (remoteErr) {
            console.warn('Limpieza remota diferida en Firestore:', remoteErr);
          }
        })();
      }
    } catch (err) {
      console.error('Error al limpiar duplicados:', err);
      toast.error('Ocurrió un error al limpiar los duplicados');
    }
  };

  // Helper to add a packaging option using the elite financial pricing algorithm
  const addPackagingOption = (name = 'Caja', quantity = 24) => {
    const packUnits = Math.max(1, Math.round(Number(quantity) || 1));
    const trimmedName = name.trim();
    const normalizedName = trimmedName.toLowerCase();

    // 1. Prohibir empaques repetidos para un mismo producto (mismo nombre o misma cantidad)
    const existingByName = formData.packagingOptions.some(
      (p) => (p.name || '').trim().toLowerCase() === normalizedName
    );
    if (existingByName) {
      toast.error(`Ya existe un empaque con el nombre "${trimmedName}". No se permiten empaques repetidos.`);
      return;
    }

    const existingByQty = formData.packagingOptions.some(
      (p) => Math.max(1, Math.round(Number(p.quantity) || 1)) === packUnits
    );
    if (existingByQty) {
      toast.error(`Ya existe un empaque con ${packUnits} unidades. No se permiten empaques con la misma cantidad para el mismo producto.`);
      return;
    }

    const effCeiling: number = (Number(formData.ceilingPrice) || 0) > 0 
      ? Number(formData.ceilingPrice) 
      : ((Number(formData.price) || 0) > 0 ? Number(formData.price) : 100);
    const effCost: number = Math.max(0, Number(formData.cost) || 0);
    const effMargin: number = clampProtectedMargin(formData.protectedMargin || 20);
    const discountStep = Math.max(1.00, Number(formData.discountStepAmount ?? 10.00));
    const proposed = proposeConservativePackagingPricing(
      effCeiling,
      effCost,
      effMargin,
      packUnits,
      trimmedName,
      discountStep
    );

    const newPack: PackagingOption = {
      id: `pack-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: trimmedName,
      quantity: packUnits,
      active: true,
      targetProfitMargin: effMargin,
      wholesaleTiers: proposed.wholesaleTiers
    };

    const combinedPacks = [...formData.packagingOptions, newPack];
    const harmonized = harmonizeProductPricingStructure({
      packagingOptions: combinedPacks,
      wholesaleTiers: formData.wholesaleTiers || [],
      cost: effCost,
      protectedMarginPercent: effMargin,
      ceilingPrice: effCeiling,
      discountStep
    });

    setFormData((prev) => ({
      ...prev,
      packagingOptions: harmonized.packagingOptions,
      wholesaleTiers: harmonized.wholesaleTiers,
    }));
    toast.success(`Empaque ${trimmedName} (${packUnits} u.) añadido y armonizado con salto de $${discountStep.toFixed(2)} ${formData.currency}.`);
  };

  const recalculateSinglePackagingOption = (packIndex: number) => {
    setFormData((prev) => {
      const updated = prev.packagingOptions.map((p) => ({ ...p }));
      const pack = updated[packIndex];
      if (!pack) return prev;
      const packUnits = Math.max(1, Number(pack.quantity) || 1);
      const effCeiling: number = (Number(prev.ceilingPrice) || 0) > 0 
        ? Number(prev.ceilingPrice) 
        : ((Number(prev.price) || 0) > 0 ? Number(prev.price) : 100);
      const effCost: number = Math.max(0, Number(prev.cost) || 0);
      const effMargin: number = clampProtectedMargin(prev.protectedMargin || 20);
      const discountStep = Math.max(1.00, Number(prev.discountStepAmount ?? 10.00));

      // Regenerar de forma limpia y garantizada con el salto personalizado
      const proposed = proposeConservativePackagingPricing(
        effCeiling,
        effCost,
        effMargin,
        packUnits,
        pack.name,
        discountStep
      );

      updated[packIndex] = {
        ...pack,
        wholesaleTiers: proposed.wholesaleTiers,
        targetProfitMargin: effMargin
      };

      const harmonized = harmonizeProductPricingStructure({
        packagingOptions: updated,
        wholesaleTiers: prev.wholesaleTiers || [],
        cost: effCost,
        protectedMarginPercent: effMargin,
        ceilingPrice: effCeiling,
        discountStep
      });

      toast.success(`Escalas de ${pack.name} (${packUnits} u.) recalculadas con salto de $${discountStep.toFixed(2)} ${prev.currency}. Precios armonizados sin repetidos.`);
      return {
        ...prev,
        packagingOptions: harmonized.packagingOptions,
        wholesaleTiers: harmonized.wholesaleTiers
      };
    });
  };

  const generateBaseTiersFromFinancialModel = () => {
    const effCeiling: number = (Number(formData.ceilingPrice) || 0) > 0 
      ? roundToCurrency(Number(formData.ceilingPrice))
      : ((Number(formData.price) || 0) > 0 ? roundToCurrency(Number(formData.price)) : 100);
    const effCost: number = roundToCurrency(Math.max(0, Number(formData.cost) || 0));
    const effMargin: number = clampProtectedMargin(formData.protectedMargin || 20);
    const floor = calculateProtectedFloorPrice(effCost, effMargin);
    const discountStep = Math.max(1.00, Number(formData.discountStepAmount ?? 10.00));

    const rawGenerated = generateBaseWholesaleTiersFromFinancialPricing(effCost, effMargin, effCeiling);
    const generated = eliminateQuantityDiscountRedundancies(rawGenerated, effCeiling, floor);

    if (generated.length === 0) {
      toast.info('Define un precio tope superior al piso protegido para generar escalas.');
      return;
    }

    const harmonized = harmonizeProductPricingStructure({
      packagingOptions: formData.packagingOptions || [],
      wholesaleTiers: generated,
      cost: effCost,
      protectedMarginPercent: effMargin,
      ceilingPrice: effCeiling,
      discountStep
    });

    setFormData((prev) => ({
      ...prev,
      packagingOptions: harmonized.packagingOptions,
      wholesaleTiers: harmonized.wholesaleTiers
    }));
    toast.success(`Se generaron ${harmonized.wholesaleTiers.length} escalas sueltas armonizadas sin precios repetidos (saltos ≤ $${discountStep.toFixed(2)}).`);
  };

  const removePackagingOption = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      packagingOptions: prev.packagingOptions.filter((_, i) => i !== index),
    }));
  };

  const updatePackagingOption = (index: number, field: keyof PackagingOption, val: any) => {
    setFormData((prev) => {
      const updated = [...prev.packagingOptions];
      if (field === 'name') {
        const normVal = String(val).trim().toLowerCase();
        const duplicate = updated.some((p, i) => i !== index && (p.name || '').trim().toLowerCase() === normVal && normVal.length > 0);
        if (duplicate) {
          toast.warning(`Atención: Ya existe otro empaque con el nombre "${val}". Cada empaque debe tener un nombre único.`);
        }
      }
      if (field === 'quantity') {
        const numQty = Math.max(1, Math.round(Number(val) || 1));
        const duplicate = updated.some((p, i) => i !== index && Math.max(1, Math.round(Number(p.quantity) || 1)) === numQty);
        if (duplicate) {
          toast.warning(`Atención: Ya existe otro empaque con ${numQty} unidades. Cada empaque debe tener una cantidad única.`);
        }
      }
      updated[index] = { ...updated[index], [field]: val };
      return { ...prev, packagingOptions: updated };
    });
  };

  const addWholesaleTierToPack = (packIndex: number) => {
    setFormData((prev) => {
      const updated = [...prev.packagingOptions];
      const pack = updated[packIndex];
      const effCost = Math.max(0, Number(prev.cost) || 0);
      const effMargin = clampProtectedMargin(prev.protectedMargin || 20);
      const floor = calculateProtectedFloorPrice(effCost, effMargin);
      const effCeiling = (Number(prev.ceilingPrice) || 0) > 0 
        ? Number(prev.ceilingPrice) 
        : ((Number(prev.price) || 0) > 0 ? Number(prev.price) : 100);

      const existingMinPacks = pack.wholesaleTiers.map(t => Number(t.minPackages) || 1);
      const maxExisting = existingMinPacks.length > 0 ? Math.max(...existingMinPacks) : 0;
      const nextMin = maxExisting > 0 ? maxExisting + Math.max(2, Math.round(maxExisting * 0.5)) : 2;

      const lastPrice = pack.wholesaleTiers.length > 0 
        ? pack.wholesaleTiers[pack.wholesaleTiers.length - 1].pricePerUnit 
        : effCeiling;
      
      const availableStep = Math.max(0, lastPrice - floor);
      if (availableStep < 1) {
        toast.info(`El último nivel ya está en el límite del precio piso ($${floor}). No se pueden añadir más escalas.`);
        return prev;
      }

      // Reducir el descuento a la unidad para lograr más escalas sin agotar el margen
      const discountStep = Math.max(1, Math.min(2, Math.floor(availableStep / 3)));
      const nextPrice = roundToCurrency(Math.max(floor, lastPrice - discountStep));

      // Comprobar que no duplique precio
      if (nextPrice >= lastPrice || pack.wholesaleTiers.some(t => roundToCurrency(t.pricePerUnit) === nextPrice)) {
        toast.info('No es posible crear más escalas: no hay margen para reducir el precio por unidad sin vulnerar el piso protegido o repetir precios.');
        return prev;
      }

      const candidateTiers = [
        ...pack.wholesaleTiers,
        {
          id: `tier-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          minPackages: nextMin,
          pricePerUnit: nextPrice,
        },
      ];

      pack.wholesaleTiers = eliminateQuantityDiscountRedundancies(candidateTiers, effCeiling, floor);
      return { ...prev, packagingOptions: updated };
    });
  };

  const handleSanitizeAndDiversifyPackaging = () => {
    const effCeiling: number = (Number(formData.ceilingPrice) || 0) > 0 
      ? roundToCurrency(Number(formData.ceilingPrice))
      : ((Number(formData.price) || 0) > 0 ? roundToCurrency(Number(formData.price)) : 100);
    const effCost = roundToCurrency(Math.max(0, Number(formData.cost) || 0));
    const effMargin = clampProtectedMargin(formData.protectedMargin || 20);
    const floor = calculateProtectedFloorPrice(effCost, effMargin);
    const discountStep = Math.max(1.00, Number(formData.discountStepAmount ?? 10.00));

    const harmonized = harmonizeProductPricingStructure({
      packagingOptions: formData.packagingOptions || [],
      wholesaleTiers: formData.wholesaleTiers || [],
      cost: effCost,
      protectedMarginPercent: effMargin,
      ceilingPrice: effCeiling > 0 ? effCeiling : floor,
      discountStep
    });

    setFormData((prev) => ({ 
      ...prev, 
      packagingOptions: harmonized.packagingOptions,
      wholesaleTiers: harmonized.wholesaleTiers 
    }));
    toast.success(`¡Precios armonizados y ajustados con éxito! Se eliminaron todos los precios repetidos respetando el salto de $${discountStep.toFixed(2)} ${formData.currency}.`);
  };

  const removeWholesaleTierFromPack = (packIndex: number, tierIndex: number) => {
    setFormData((prev) => {
      const updated = [...prev.packagingOptions];
      updated[packIndex].wholesaleTiers = updated[packIndex].wholesaleTiers.filter((_, i) => i !== tierIndex);
      return { ...prev, packagingOptions: updated };
    });
  };

  const updateWholesaleTierInPack = (packIndex: number, tierIndex: number, field: keyof WholesaleTier, val: any) => {
    setFormData((prev) => {
      const updated = [...prev.packagingOptions];
      const tiers = [...updated[packIndex].wholesaleTiers];
      const parsedVal = field === 'pricePerUnit' ? roundToCurrency(Number(val) || 0) : val;
      tiers[tierIndex] = { ...tiers[tierIndex], [field]: parsedVal };
      updated[packIndex].wholesaleTiers = tiers;
      return { ...prev, packagingOptions: updated };
    });
  };

  const syncBaseWholesaleTiersToPack = (packIndex: number) => {
    setFormData((prev) => {
      const updated = [...prev.packagingOptions];
      const pack = updated[packIndex];
      const packUnits = Math.max(1, Number(pack.quantity) || 1);
      const effCost = Math.max(0, Number(prev.cost) || 0);
      const effMargin = clampProtectedMargin(prev.protectedMargin || 20);
      const floor = calculateProtectedFloorPrice(effCost, effMargin);
      const effCeiling = (Number(prev.ceilingPrice) || 0) > 0 
        ? Number(prev.ceilingPrice) 
        : ((Number(prev.price) || 0) > 0 ? Number(prev.price) : 100);

      if (prev.wholesaleTiers.length === 0) {
        toast.info("No hay escalas sueltas en el Paso 3. Puedes añadirlas directamente aquí.");
        return prev;
      }

      const newTiers: WholesaleTier[] = prev.wholesaleTiers.map((baseTier, i) => {
        const minPacks = Math.max(1, Math.ceil(baseTier.minPackages / packUnits));
        return {
          id: `pack-sync-${Date.now()}-${minPacks}-${i}-${Math.random().toString(36).substring(2, 6)}`,
          minPackages: minPacks,
          pricePerUnit: roundToCurrency(baseTier.pricePerUnit)
        };
      });

      pack.wholesaleTiers = eliminateQuantityDiscountRedundancies(newTiers, effCeiling, floor);
      toast.success(`Escalas calculadas automáticamente para ${pack.name} (${packUnits} u.) sin redundancias`);
      return { ...prev, packagingOptions: updated };
    });
  };

  // Base unit wholesale tiers (when selling by loose units)
  const addBaseWholesaleTier = () => {
    setFormData((prev) => {
      const effCost = Math.max(0, Number(prev.cost) || 0);
      const effMargin = clampProtectedMargin(prev.protectedMargin || 20);
      const floor = calculateProtectedFloorPrice(effCost, effMargin);
      const basePrice = (Number(prev.ceilingPrice) || 0) > 0 
        ? Number(prev.ceilingPrice) 
        : ((Number(prev.price) || 0) > 0 ? Number(prev.price) : 100);

      const existingTiers = [...prev.wholesaleTiers];
      const maxUnits = existingTiers.length > 0 
        ? Math.max(...existingTiers.map(t => Number(t.minPackages) || 1)) 
        : 0;
      const nextUnits = maxUnits > 0 ? maxUnits + 10 : 10;

      const lastPrice = existingTiers.length > 0 
        ? existingTiers[existingTiers.length - 1].pricePerUnit 
        : basePrice;

      if (lastPrice - 1 < floor) {
        toast.info(`El último nivel ya está en el límite del precio piso ($${floor}). No se pueden añadir más escalas.`);
        return prev;
      }

      const availableRoom = lastPrice - floor;
      // Reducir el descuento a la unidad para lograr más escalas sin agotar el margen
      const step = Math.max(1, Math.min(2, Math.floor(availableRoom / 3)));
      const nextPrice = roundToCurrency(Math.max(floor, lastPrice - step));

      if (nextPrice >= lastPrice || existingTiers.some(t => roundToCurrency(t.pricePerUnit) === nextPrice)) {
        toast.info('No es posible crear más escalas: no hay margen para reducir el precio por unidad sin vulnerar el piso protegido o repetir precios.');
        return prev;
      }

      const updatedTiers = eliminateQuantityDiscountRedundancies(
        [
          ...existingTiers,
          {
            id: `base-tier-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            minPackages: nextUnits,
            pricePerUnit: nextPrice,
          }
        ],
        basePrice,
        floor
      );

      return {
        ...prev,
        wholesaleTiers: updatedTiers
      };
    });
  };

  const removeBaseWholesaleTier = (idx: number) => {
    setFormData((prev) => ({
      ...prev,
      wholesaleTiers: prev.wholesaleTiers.filter((_, i) => i !== idx),
    }));
  };

  const updateBaseWholesaleTier = (idx: number, field: keyof WholesaleTier, val: any) => {
    setFormData((prev) => {
      const updated = [...prev.wholesaleTiers];
      updated[idx] = { ...updated[idx], [field]: val };
      return { ...prev, wholesaleTiers: updated };
    });
  };

  const handleSuggestConservativeBaseTiers = () => {
    const basePrice = (Number(formData.ceilingPrice) || 0) > 0 
      ? Number(formData.ceilingPrice) 
      : ((Number(formData.price) || 0) > 0 ? Number(formData.price) : 0);
    const cost = Math.max(0, Number(formData.cost) || 0);
    const margin = clampProtectedMargin(formData.protectedMargin || 20);

    if (basePrice <= 0) {
      toast.error('Primero define un precio unitario de venta para calcular las escalas');
      return;
    }

    const tiers = proposeConservativeWholesaleTiers(basePrice, cost, margin, 1);
    if (tiers.length === 0) {
      toast.info('El precio base está muy cercano al piso protegido. No hay margen para escalas con descuento sin perforar el piso.');
      return;
    }

    const discountStep = Math.max(1.00, Number(formData.discountStepAmount ?? 10.00));
    const harmonized = harmonizeProductPricingStructure({
      packagingOptions: formData.packagingOptions || [],
      wholesaleTiers: tiers,
      cost,
      protectedMarginPercent: margin,
      ceilingPrice: basePrice,
      discountStep
    });

    setFormData(prev => ({
      ...prev,
      packagingOptions: harmonized.packagingOptions,
      wholesaleTiers: harmonized.wholesaleTiers
    }));
    toast.success(`¡${harmonized.wholesaleTiers.length} escalas sugeridas y armonizadas! Garantizan precios únicos y estrictamente decrecientes.`);
  };

  const applyConservativePackagingTiers = (packIndex: number) => {
    setFormData(prev => {
      const updated = prev.packagingOptions.map((p) => ({ ...p }));
      const pack = updated[packIndex];
      if (!pack) return prev;
      const packUnits = Math.max(1, Number(pack.quantity) || 1);
      const basePrice = (Number(prev.ceilingPrice) || 0) > 0 
        ? Number(prev.ceilingPrice) 
        : ((Number(prev.price) || 0) > 0 ? Number(prev.price) : 0);
      const cost = Math.max(0, Number(prev.cost) || 0);
      const margin = clampProtectedMargin(prev.protectedMargin || 20);
      const discountStep = Math.max(1.00, Number(prev.discountStepAmount ?? 10.00));

      const result = proposeConservativePackagingPricing(basePrice, cost, margin, packUnits, pack.name, discountStep);
      updated[packIndex] = {
        ...pack,
        wholesaleTiers: result.wholesaleTiers
      };

      const harmonized = harmonizeProductPricingStructure({
        packagingOptions: updated,
        wholesaleTiers: prev.wholesaleTiers || [],
        cost,
        protectedMarginPercent: margin,
        ceilingPrice: basePrice,
        discountStep
      });

      toast.success(`Escalas con salto de $${discountStep.toFixed(2)} ${prev.currency} aplicadas y armonizadas para ${pack.name} (${packUnits} u.) sin precios repetidos.`);
      return {
        ...prev,
        packagingOptions: harmonized.packagingOptions,
        wholesaleTiers: harmonized.wholesaleTiers
      };
    });
  };

  const handleUpdateDiscountStep = (newStep: number, applyToAll = false) => {
    const cleanStep = Math.max(1.00, roundToCurrency(newStep));
    setFormData(prev => {
      let updatedPacks = prev.packagingOptions;
      let updatedLoose = prev.wholesaleTiers;
      if (applyToAll && (updatedPacks.length > 0 || updatedLoose.length > 0)) {
        const basePrice = (Number(prev.ceilingPrice) || 0) > 0 
          ? Number(prev.ceilingPrice) 
          : ((Number(prev.price) || 0) > 0 ? Number(prev.price) : 0);
        const cost = Math.max(0, Number(prev.cost) || 0);
        const margin = clampProtectedMargin(prev.protectedMargin || 20);

        const harmonized = harmonizeProductPricingStructure({
          packagingOptions: prev.packagingOptions,
          wholesaleTiers: prev.wholesaleTiers,
          cost,
          protectedMarginPercent: margin,
          ceilingPrice: basePrice,
          discountStep: cleanStep
        });
        updatedPacks = harmonized.packagingOptions;
        updatedLoose = harmonized.wholesaleTiers;
      }
      return {
        ...prev,
        discountStepAmount: cleanStep,
        minDiscountStepPercent: cleanStep,
        packagingOptions: updatedPacks,
        wholesaleTiers: updatedLoose
      };
    });
    if (applyToAll) {
      toast.success(`Salto de $${cleanStep.toFixed(2)} ${formData.currency} aplicado y armonizado en todos los empaques y escalas.`);
    }
  };

  const filtered = products.filter(
    (p) =>
      ((p.name || '').toLowerCase().includes((searchTerm || '').toLowerCase())) ||
      ((p.category || '').toLowerCase().includes((searchTerm || '').toLowerCase()))
  );

  return (
    <div className="space-y-6">
      {/* Switcher: Catálogo vs Módulo de Gestión de Precios */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-2 bg-card rounded-2xl border border-border shadow-sm">
        <div className="flex items-center gap-1.5 p-1 bg-muted/60 rounded-xl">
          <Button
            type="button"
            variant={viewMode === 'catalog' ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setViewMode('catalog')}
            className={cn(
              "rounded-lg text-xs font-bold gap-1.5 h-8",
              viewMode === 'catalog' ? "bg-emerald-600 text-white shadow-sm font-black" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Catálogo & Empaques</span>
          </Button>

          <Button
            type="button"
            variant={viewMode === 'pricing' ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setViewMode('pricing')}
            className={cn(
              "rounded-lg text-xs font-bold gap-1.5 h-8",
              viewMode === 'pricing' 
                ? "bg-indigo-600 text-white shadow-sm font-black" 
                : "text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 font-bold"
            )}
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>Gestión de Precios & Margen Protegido</span>
            <Badge className="bg-amber-500/20 text-amber-600 dark:text-amber-300 border-none text-[9px] px-1 py-0 font-black uppercase">
              Actuarial
            </Badge>
          </Button>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-muted-foreground px-2">
          <Lock className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
          <span>Cálculo exclusivamente interno para el administrador</span>
        </div>
      </div>

      {viewMode === 'pricing' ? (
        <PricingManager
          storeId={effectiveStoreId}
          storeName={effectiveStoreName}
          isTrial={effectiveIsTrial}
          onNavigateToCatalog={() => setViewMode('catalog')}
        />
      ) : (
        <>
          {/* Top Store Selector if multiple stores exist or when accessed from platform dashboard */}
      {availableStores.length > 1 && (
        <div className="p-3 bg-muted/40 border border-border rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <StoreIcon className="w-4 h-4 text-emerald-600" />
            <span>Tienda seleccionada para gestionar productos:</span>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={effectiveStoreId}
              onChange={(e) => setSelectedStoreId(e.target.value)}
              className="h-8 px-3 rounded-lg bg-card border border-border text-xs font-bold text-foreground focus:outline-none focus:ring-1 focus:ring-emerald-500"
            >
              {availableStores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} {s.isTrial ? '🧪 (Prueba)' : ''}
                </option>
              ))}
            </select>
            {effectiveIsTrial && (
              <Badge className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20 text-[10px] font-black uppercase">
                Tienda de Prueba
              </Badge>
            )}
          </div>
        </div>
      )}

      {/* Cuban Packaging & Grouping Banner */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-emerald-500/5 to-transparent border border-emerald-500/30 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start gap-3.5">
          <div className="p-3 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 shrink-0">
            <Box className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-black text-foreground">
                Creación de Productos y Precios por Agrupación
              </h2>
              <Badge className="bg-emerald-600 text-white text-[10px] font-black uppercase tracking-wider">
                Para Cuba
              </Badge>
              <span className="text-xs text-muted-foreground font-semibold">
                • {effectiveStoreName}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-1 max-w-2xl leading-relaxed">
              Configura tus productos con venta al detalle y múltiples presentaciones agrupadas (<strong>Cajas de 12 o 24</strong>, <strong>Bultos de 50</strong>, <strong>Paquetes de 10</strong>). Define escalas con descuentos progresivos para compradores mayoristas y revendedores.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
          <Button
            onClick={handleOpenAdd}
            className={cn(
              "rounded-xl gap-2 font-bold shadow-md text-xs h-10 w-full sm:w-auto",
              canAddInventory
                ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20"
                : "bg-muted text-muted-foreground border border-border hover:bg-muted/80"
            )}
          >
            {canAddInventory ? <Plus className="w-4 h-4" /> : <Lock className="w-4 h-4 text-rose-500" />}
            <span>Crear Producto con Empaques</span>
          </Button>
        </div>
      </div>

      {/* Aviso explícito Caso 1: Plan / Prueba Vencido (permite vender stock actual, bloquea alta de productos/inventario) */}
      {!canAddInventory && (
        <div className="p-4 rounded-2xl border-2 border-rose-500/35 bg-rose-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 min-w-0">
            <Lock className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-black text-rose-800 dark:text-rose-300">
                Alta de Productos e Inventario Bloqueada ({inventoryIntakeAccess.summary.statusLabel})
              </div>
              <p className="text-muted-foreground leading-relaxed">
                Tus clientes <strong>pueden seguir comprando tu catálogo actual</strong> y puedes ajustar precios o rebajar unidades existentes, pero crear nuevos productos, importar lotes o incrementar stock está deshabilitado hasta renovar tu plan o recibir prórroga.
              </p>
            </div>
          </div>
          <Link to="/Dashboard/settings#suscripcion" className="shrink-0">
            <Button size="sm" className="h-9 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs whitespace-nowrap">
              Renovar Plan SaaS
            </Button>
          </Link>
        </div>
      )}

      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-1">
        <div>
          <h1 className="text-xl font-black tracking-tight text-foreground flex items-center gap-2">
            <span>Catálogo de Productos</span>
            <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 text-xs">
              {products.length} {products.length === 1 ? 'producto' : 'productos'}
            </Badge>
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Administra precios individuales, cajas cerradas y escalas de mayoreo en un solo lugar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {effectiveStoreId && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const targetSlug = currentStore?.slug || effectiveStoreId;
                window.location.href = `/store/${targetSlug}`;
              }}
              className="border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 rounded-xl gap-2 font-bold text-xs h-10 shadow-xs active:scale-95 transition-all"
              title="Abrir la vista previa del catálogo público de esta tienda"
            >
              <ExternalLink className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Ver Vista Previa</span>
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            onClick={() => setShowCategoryManager(true)}
            className="border-border rounded-xl gap-2 font-bold text-xs h-10 hover:bg-muted"
            title="Administrar categorías de la tienda y lista general de plataforma"
          >
            <Layers className="w-4 h-4 text-primary" />
            <span>Categorías</span>
            {storeCategories.length > 0 && (
              <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-5 font-bold">
                {storeCategories.length}
              </Badge>
            )}
          </Button>

          <Link to="/Dashboard/profitability">
            <Button
              type="button"
              variant="outline"
              className="border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 rounded-xl gap-2 font-bold text-xs h-10 shadow-xs"
              title="Ver análisis de rentabilidad y desglose por precios otorgados"
            >
              <BarChart3 className="w-4 h-4 text-emerald-600" />
              <span>Rentabilidad & Precios</span>
            </Button>
          </Link>

          {effectiveStoreId && (
            <Button
              variant="outline"
              onClick={handleSeedSampleCatalog}
              disabled={isSeeding}
              className={cn(
                "rounded-xl gap-2 font-bold text-xs h-10",
                canAddInventory
                  ? "border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400"
                  : "border-border bg-muted/40 text-muted-foreground opacity-75"
              )}
              title="Cargar catálogo muestra con 6 productos de prueba"
            >
              {canAddInventory ? <Sparkles className="w-4 h-4 text-amber-500" /> : <Lock className="w-4 h-4 text-rose-500" />}
              <span>{isSeeding ? 'Cargando...' : 'Cargar Productos de Ejemplo'}</span>
            </Button>
          )}

          {effectiveStoreId && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (!canAddInventory) {
                  toast.error(inventoryIntakeAccess.reason);
                  return;
                }
                setShowBulkImporter(true);
              }}
              className={cn(
                "rounded-xl gap-2 font-bold text-xs h-10",
                canAddInventory
                  ? "border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300"
                  : "border-border bg-muted/40 text-muted-foreground opacity-75"
              )}
              title="Importar productos desde WhatsApp, Excel (.xlsx/.xls), CSV, TXT o JSON"
            >
              {canAddInventory ? <FileSpreadsheet className="w-4 h-4 text-indigo-600 dark:text-indigo-400" /> : <Lock className="w-4 h-4 text-rose-500" />}
              <span>Importar Masivo</span>
            </Button>
          )}

          <Button
            onClick={handleOpenAdd}
            className={cn(
              "rounded-xl gap-2 font-bold shadow-md text-xs h-10",
              canAddInventory
                ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20"
                : "bg-muted text-muted-foreground border border-border hover:bg-muted/80"
            )}
          >
            {canAddInventory ? <Plus className="w-4 h-4" /> : <Lock className="w-4 h-4 text-rose-500" />}
            Nuevo Producto
          </Button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por nombre o categoría..."
            className="pl-9 rounded-xl bg-card"
          />
        </div>
        <div className="text-xs text-muted-foreground font-semibold">
          {products.length} {products.length === 1 ? 'producto' : 'productos'} en catálogo
        </div>
      </div>

      {/* Duplicate Alert Banner if duplicate products detected */}
      {duplicateStats.extraDuplicatesCount > 0 && (
        <div className="bg-amber-500/10 border-2 border-amber-500/30 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in duration-200 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-sm font-black text-foreground">
                  Se detectaron {duplicateStats.extraDuplicatesCount} {duplicateStats.extraDuplicatesCount === 1 ? 'producto repetido' : 'productos repetidos'}
                </h4>
                <Badge variant="outline" className="bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40 text-[10px] font-bold">
                  {duplicateStats.groups.length} {duplicateStats.groups.length === 1 ? 'nombre duplicado' : 'nombres duplicados'}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5 max-w-2xl leading-relaxed">
                Se crearon copias iguales al pulsar repetidamente en "crear". Puedes limpiarlas en 1 clic: conservará 1 copia única original de cada producto con el stock actualizado.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
            <Button
              type="button"
              onClick={() => setShowDuplicateCleaner(true)}
              className="bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold gap-1.5 shadow-md shadow-amber-600/20 w-full sm:w-auto"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Limpiar Duplicados Automáticamente</span>
            </Button>
          </div>
        </div>
      )}

      {/* Modal / Form for Add & Edit Product */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-6 overflow-y-auto animate-in fade-in duration-200">
          <Card className="w-full max-w-3xl my-auto p-4 sm:p-6 border-2 border-emerald-500/40 bg-card shadow-2xl rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden">
            <form onSubmit={handleSaveProduct} className="flex flex-col h-full overflow-hidden min-w-0">
              <div className="flex items-center justify-between gap-2 border-b border-border pb-3 shrink-0 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Package className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-black text-base sm:text-lg text-foreground flex flex-wrap items-center gap-2">
                      <span className="truncate max-w-full">{editingProduct ? `Editar: ${editingProduct.name}` : 'Crear Nuevo Producto'}</span>
                      {editingProduct && (
                        <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-[10px] font-bold shrink-0">
                          Modo Edición
                        </Badge>
                      )}
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      {editingProduct ? 'Modifica detalles, empaques y escalas sin duplicar el producto' : 'Agrega un nuevo producto con precios detalle y por empaque'}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    if (!isSaving) {
                      setShowModal(false);
                      setEditingProduct(null);
                    }
                  }}
                  disabled={isSaving}
                  className="h-8 w-8 rounded-full"
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>

              <div className="flex-1 overflow-y-auto py-3 pr-1 space-y-5">

            {/* Navigation Tabs inside Modal */}
            <div className="flex items-center gap-2 border-b border-border pb-2 overflow-x-auto">
              <Button
                type="button"
                variant={activeTab === 'basic' ? 'default' : 'ghost'}
                size="sm"
                onClick={() => setActiveTab('basic')}
                className={`rounded-xl text-xs font-bold gap-1.5 ${
                  activeTab === 'basic' ? 'bg-emerald-600 text-white shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Tag className="w-3.5 h-3.5" />
                <span>1. Datos Básicos y Precio Detalle</span>
              </Button>
              <Button
                type="button"
                variant={activeTab === 'packaging' ? 'default' : 'ghost'}
                size="sm"
                onClick={() => setActiveTab('packaging')}
                className={`rounded-xl text-xs font-bold gap-1.5 ${
                  activeTab === 'packaging' ? 'bg-emerald-600 text-white shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Box className="w-3.5 h-3.5" />
                <span>2. Empaques y Agrupación ({formData.packagingOptions.length})</span>
              </Button>
              <Button
                type="button"
                variant={activeTab === 'tiers' ? 'default' : 'ghost'}
                size="sm"
                onClick={() => setActiveTab('tiers')}
                className={`rounded-xl text-xs font-bold gap-1.5 ${
                  activeTab === 'tiers' ? 'bg-emerald-600 text-white shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <TrendingDown className="w-3.5 h-3.5" />
                <span>3. Escalas Mayoreo por Volumen ({formData.wholesaleTiers.length})</span>
              </Button>
            </div>

            {/* TAB 1: BASIC INFORMATION */}
            {activeTab === 'basic' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-foreground">Nombre del Producto *</label>
                    <Input
                      required
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="Ej: Aceite de Girasol 1L, Arroz Blanco Extra, Cerveza Cristal..."
                      className="rounded-xl mt-1 font-medium"
                    />
                  </div>

                  {/* MOTOR DE PRICING FINANCIERO Y OFERTAS ESPECIALES (EXCLUSIVO ADMINISTRADOR) */}
                  <div className="sm:col-span-2">
                    {isStoreAdmin ? (
                      <FinancialPricingEngineCard
                        cost={formData.cost}
                        protectedMargin={formData.protectedMargin ?? formData.minProfitMargin ?? currentStore?.settings?.minProfitMargin ?? 20}
                        ceilingPrice={formData.ceilingPrice || formData.price}
                        currency={formData.currency}
                        storeDefaultCeilingMarginPercent={currentStore?.settings?.defaultCeilingMarginPercent || 40}
                        onCostChange={(newCost) => setFormData(prev => ({ ...prev, cost: newCost }))}
                        onProtectedMarginChange={(newMargin) => setFormData(prev => ({ 
                          ...prev, 
                          protectedMargin: clampProtectedMargin(newMargin),
                          minProfitMargin: clampProtectedMargin(newMargin),
                          targetProfitMargin: Math.max(clampProtectedMargin(newMargin), prev.targetProfitMargin || 30)
                        }))}
                        onCeilingPriceChange={(newCeiling) => setFormData(prev => ({ 
                          ...prev, 
                          ceilingPrice: newCeiling,
                          price: (!prev.specialOffer || !prev.specialOffer.isActive) ? newCeiling : prev.price
                        }))}
                        packagingOptions={formData.packagingOptions}
                        onPackagingOptionsChange={(newPacks) => setFormData(prev => ({ ...prev, packagingOptions: newPacks }))}
                        wholesaleTiers={formData.wholesaleTiers}
                        onWholesaleTiersChange={(newTiers) => setFormData(prev => ({ ...prev, wholesaleTiers: newTiers }))}
                        discountStep={formData.discountStepAmount ?? 3.00}
                        specialOffer={formData.specialOffer}
                        onSpecialOfferChange={(newOffer) => setFormData(prev => ({ 
                          ...prev, 
                          specialOffer: newOffer,
                          price: (newOffer?.isActive && newOffer.offerPrice > 0) ? newOffer.offerPrice : (prev.ceilingPrice || prev.price)
                        }))}
                        onEffectivePriceChange={(effPrice) => setFormData(prev => ({ ...prev, price: effPrice }))}
                      />
                    ) : (
                      <div className="p-4 bg-muted/40 rounded-2xl border border-border space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                            <DollarSign className="w-4 h-4 text-emerald-600" />
                            <span>Precio de Venta al Detalle ({formData.currency}) *</span>
                          </label>
                          <Badge variant="outline" className="text-[9px] font-bold text-muted-foreground">
                            Solo Administrador: Costos y Margen Protegido
                          </Badge>
                        </div>
                        <Input
                          type="number"
                          min={1}
                          step="any"
                          required
                          value={formData.price || ''}
                          onChange={(e) => {
                            const p = Math.max(0, Number(e.target.value));
                            setFormData(prev => ({ ...prev, price: p, ceilingPrice: p }));
                          }}
                          placeholder="0.00"
                          className="h-10 font-black text-base rounded-xl"
                        />
                        <p className="text-[11px] text-muted-foreground">
                          Los costos, margen de ganancia y precio tope son privados y solo visibles para el dueño del negocio.
                        </p>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="text-xs font-bold text-foreground">Moneda</label>
                    <select
                      value={formData.currency}
                      onChange={(e) => setFormData({ ...formData, currency: e.target.value as Currency })}
                      className="w-full h-10 px-3 mt-1 rounded-xl border border-input bg-background font-bold text-sm"
                    >
                      <option value="CUP">CUP (Pesos Cubanos)</option>
                      <option value="MLC">MLC (Moneda Libremente Convertible)</option>
                      <option value="USD">USD (Dólares)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-foreground">Stock Total en Unidades *</label>
                    <Input
                      type="number"
                      min="0"
                      max={!canAddInventory && editingProduct ? Number(editingProduct.stock || 0) : undefined}
                      value={formData.stock || ''}
                      onChange={(e) => {
                        const rawVal = Number(e.target.value);
                        if (!canAddInventory && editingProduct && rawVal > Number(editingProduct.stock || 0)) {
                          toast.error(`Plan vencido: máximo permitido ${editingProduct.stock || 0} u. (no puedes ingresar inventario).`);
                          setFormData({ ...formData, stock: Number(editingProduct.stock || 0) });
                          return;
                        }
                        setFormData({ ...formData, stock: rawVal });
                      }}
                      placeholder="100"
                      className="rounded-xl mt-1 font-bold"
                    />
                    {!canAddInventory && editingProduct && (
                      <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1">
                        Plan vencido: puedes mantener o rebajar existencias (máx. {editingProduct.stock || 0} u.), pero no agregar más inventario.
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <MasterCategoryPicker
                      value={formData.category}
                      masterCategoryId={formData.masterCategoryId}
                      productName={formData.name}
                      onChange={(categoryName, masterCatId) => {
                        setFormData({
                          ...formData,
                          category: categoryName,
                          masterCategoryId: masterCatId,
                        });
                      }}
                      onOpenCategoryManager={() => setShowCategoryManager(true)}
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-foreground">Modalidad de Inventario</label>
                    <select
                      value={formData.stockType || 'own'}
                      onChange={(e) => setFormData({ ...formData, stockType: e.target.value as any })}
                      className="w-full h-10 px-3 mt-1 rounded-xl border border-input bg-background font-bold text-sm"
                    >
                      <option value="own">Producto Propio (Liquidado al recibir)</option>
                      <option value="consignment">En Consignación (Pagar al vender)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-foreground">Proveedor Asignado</label>
                    <Input
                      value={formData.supplierName || ''}
                      onChange={(e) => setFormData({ ...formData, supplierName: e.target.value })}
                      placeholder="Nombre del proveedor o distribuidor..."
                      className="rounded-xl mt-1"
                    />
                  </div>

                  <div className="sm:col-span-2 p-3.5 rounded-2xl bg-muted/40 border border-border space-y-3">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="h-14 w-14 rounded-2xl bg-background border border-border p-0.5 flex items-center justify-center shrink-0 overflow-hidden shadow-xs aspect-square">
                          {formData.image ? (
                            <img src={formData.image} alt="Vista previa producto" className="h-full w-full object-cover rounded-xl" />
                          ) : (
                            <ImageIcon className="h-6 w-6 text-muted-foreground/40" />
                          )}
                        </div>
                        <div>
                          <label className="text-xs font-black text-foreground block">Foto del Producto (Formato Catálogo)</label>
                          <span className="text-[11px] text-muted-foreground block">
                            Proporción requerida: 1:1 Cuadrado (800x800 px). Se recorta y optimiza automáticamente sin distorsión.
                          </span>
                        </div>
                      </div>

                      {formData.image && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setFormData({ ...formData, image: '' })}
                          className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 h-8 gap-1"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Quitar Foto
                        </Button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                          Subir archivo desde PC / Móvil:
                        </label>
                        <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-dashed border-border bg-background hover:bg-muted cursor-pointer transition-colors text-xs font-bold text-foreground">
                          <Upload className="h-3.5 w-3.5 text-amber-500" />
                          <span>Examinar foto local</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={handleProductImageUpload}
                          />
                        </label>
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                          O pegar enlace web (URL):
                        </label>
                        <Input
                          value={formData.image || ''}
                          onChange={(e) => setFormData({ ...formData, image: e.target.value })}
                          placeholder="https://images.unsplash.com/... o enlace de imagen"
                          className="h-9 text-xs rounded-xl"
                        />
                      </div>
                    </div>
                  </div>

                  {formData.proratedFreight && formData.proratedFreight > 0 ? (
                    <div className="sm:col-span-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-300 flex items-center justify-between">
                      <span>Lote de origen: <strong>{formData.lotNumber || 'LOTE'}</strong> (Flete prorrateado: +${formData.proratedFreight} CUP)</span>
                      <span>Costo base sin flete: ${formData.baseCost || formData.cost} CUP</span>
                    </div>
                  ) : null}

                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-foreground">Descripción del Producto</label>
                    <Textarea
                      rows={2}
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      placeholder="Detalles sobre presentación, peso, ingredientes, calidad..."
                      className="rounded-xl mt-1"
                    />
                  </div>

                  {/* Ficha Técnica Completa (Opcional para Página de Detalle y SEO) */}
                  <div>
                    <label className="text-xs font-bold text-foreground">Marca / Fabricante</label>
                    <Input
                      value={formData.brand || ''}
                      onChange={(e) => setFormData({ ...formData, brand: e.target.value })}
                      placeholder="Ej. PaTí Selección, Nestlé, TuKola..."
                      className="rounded-xl mt-1"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-foreground">Peso / Contenido Neto</label>
                    <Input
                      value={formData.weightContent || ''}
                      onChange={(e) => setFormData({ ...formData, weightContent: e.target.value })}
                      placeholder="Ej. 1 kg, 1.5 Litros, 500 g..."
                      className="rounded-xl mt-1"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-foreground">Código / SKU / Código de Barras</label>
                      {editingProduct && (
                        <button
                          type="button"
                          onClick={() => setShowProductQrModal(true)}
                          className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1"
                        >
                          <QrCode className="w-3 h-3" /> Etiqueta QR
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 mt-1">
                      <Input
                        value={formData.sku || ''}
                        onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                        placeholder="Ej. PATI-ARR-01 o EAN-13"
                        className="rounded-xl font-mono text-xs flex-1"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setShowSkuScanner(true)}
                        className="h-9 px-2.5 rounded-xl text-xs font-bold gap-1 shrink-0"
                        title="Escanear código de barras o QR con cámara"
                      >
                        <Camera className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="hidden sm:inline">Escanear</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const prefix = (formData.name || 'PATI')
                            .normalize('NFD')
                            .replace(/[\u0300-\u036f]/g, '')
                            .replace(/[^a-zA-Z0-9]/g, '')
                            .toUpperCase()
                            .slice(0, 4) || 'PROD';
                          const suffix = Math.random().toString(36).substring(2, 6).toUpperCase();
                          setFormData({ ...formData, sku: `${prefix}-${suffix}` });
                        }}
                        className="h-9 px-2.5 rounded-xl text-xs font-bold gap-1 shrink-0"
                        title="Generar SKU automático"
                      >
                        <Wand2 className="w-3.5 h-3.5 text-amber-500" />
                        <span className="hidden sm:inline">Auto</span>
                      </Button>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-foreground">Fotos Adicionales (URLs separadas por coma)</label>
                    <Input
                      value={(formData.images || []).join(', ')}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          images: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      placeholder="https://... , https://..."
                      className="rounded-xl mt-1"
                    />
                  </div>
                  <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-foreground">Ingredientes / Composición (Opcional)</label>
                      <Textarea
                        rows={2}
                        value={formData.ingredients || ''}
                        onChange={(e) => setFormData({ ...formData, ingredients: e.target.value })}
                        placeholder="Ingredientes o composición detallada..."
                        className="rounded-xl mt-1 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-foreground">Info Nutricional / Conservación (Opcional)</label>
                      <Textarea
                        rows={2}
                        value={formData.nutritionInfo || ''}
                        onChange={(e) => setFormData({ ...formData, nutritionInfo: e.target.value })}
                        placeholder="Calorías, conservación en lugar fresco..."
                        className="rounded-xl mt-1 text-xs"
                      />
                    </div>
                  </div>

                  {/* Slow Mover / Lenta Rotación Flag */}
                  <div className="sm:col-span-2 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <Flame className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <label htmlFor="isSlowMoverToggle" className="text-xs font-bold text-foreground cursor-pointer block">
                          Producto de Lenta Rotación ("Hueso")
                        </label>
                        <p className="text-[11px] text-muted-foreground leading-tight mt-0.5">
                          Prioriza este producto automáticamente en los generadores de anuncios de ahorro por volumen para redes sociales.
                        </p>
                      </div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        id="isSlowMoverToggle"
                        type="checkbox"
                        checked={Boolean(formData.isSlowMover)}
                        onChange={(e) => setFormData({ ...formData, isSlowMover: e.target.checked })}
                        className="sr-only peer"
                      />
                      <div className="w-9 h-5 bg-muted peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-600"></div>
                    </label>
                  </div>

                  {/* Visual Step Transition to Packaging & Grouping */}
                  <div className="sm:col-span-2 p-4 rounded-xl bg-gradient-to-r from-emerald-500/10 via-amber-500/10 to-transparent border border-emerald-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mt-2">
                    <div className="flex items-start gap-2.5">
                      <div className="p-2 rounded-lg bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 shrink-0">
                        <Box className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-foreground">¿Vendes este producto por Agrupación (Cajas, Bultos, Paquetes)?</h4>
                        <p className="text-[11px] text-muted-foreground">
                          {formData.packagingOptions.length > 0 
                            ? `Tienes ${formData.packagingOptions.length} empaque(s) configurado(s). Haz clic aquí para revisar sus precios y escalas de mayoreo.`
                            : 'Configura presentaciones por empaque cerrado y diferentes precios de mayoreo para tus clientes.'}
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      onClick={() => setActiveTab('packaging')}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shrink-0 gap-1.5 shadow-sm"
                    >
                      <span>Configurar Precios por Agrupación ({formData.packagingOptions.length})</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: PACKAGING OPTIONS & GROUPING */}
            {activeTab === 'packaging' && (
              <div className="space-y-4">
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-500/30 rounded-xl text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
                  <Box className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block font-bold">Agrupación por Empaque para Cuba:</strong>
                    Configura presentaciones como <strong>Caja (24 unid)</strong>, <strong>Bulto (50 unid)</strong> o <strong>Paquete (10 unid)</strong>. 
                    El catálogo y el carrito calcularán automáticamente los precios y descuentos por volumen cuando compren por empaques completos.
                  </div>
                </div>

                {/* Sincronización Actuarial de Empaques */}
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-800/40 rounded-xl">
                  <div className="flex items-center gap-2 text-xs">
                    <Calculator className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <div>
                      <span className="font-bold text-slate-800 dark:text-slate-200 block">
                        Modelo Financiero: Empaques y Escalas Diversificadas
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        Costo: ${formData.cost} • Margen Protegido: {formData.protectedMargin ?? 20}% • Tope: ${formData.ceilingPrice || formData.price} • Descuentos acotados hasta $5.00
                      </span>
                    </div>
                  </div>
                  {formData.packagingOptions.length > 0 && (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleSanitizeAndDiversifyPackaging}
                        className="border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/10 rounded-xl text-xs font-bold gap-1.5 h-8 shadow-sm"
                        title="Elimina empaques repetidos y asegura precios únicos con saltos de descuento ≤ $5.00"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                        <span>Optimizar y Evitar Repetidos</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          const effCeiling: number = (Number(formData.ceilingPrice) || 0) > 0 
                            ? Number(formData.ceilingPrice) 
                            : ((Number(formData.price) || 0) > 0 ? Number(formData.price) : 100);
                          const effCost: number = Math.max(0, Number(formData.cost) || 0);
                          const effMargin: number = clampProtectedMargin(formData.protectedMargin || 20);
                          const discountStep = Math.max(1.00, Number(formData.discountStepAmount ?? 10.00));

                          const harmonized = harmonizeProductPricingStructure({
                            packagingOptions: formData.packagingOptions,
                            wholesaleTiers: formData.wholesaleTiers,
                            cost: effCost,
                            protectedMarginPercent: effMargin,
                            ceilingPrice: effCeiling,
                            discountStep
                          });
                          setFormData(prev => ({
                            ...prev,
                            packagingOptions: harmonized.packagingOptions,
                            wholesaleTiers: harmonized.wholesaleTiers
                          }));
                          toast.success(`¡Todos los empaques y escalas recalculados y armonizados con salto de $${discountStep.toFixed(2)} ${formData.currency}! Sin precios repetidos.`);
                        }}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold gap-1.5 h-8 shadow-sm"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Recalcular Todos</span>
                      </Button>
                    </div>
                  )}
                </div>

                {/* Barra de Desplazamiento: Configuración de Salto de Descuento Comercial */}
                <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <Sliders className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-xs font-black text-foreground">
                          Salto de Descuento entre Escalas (Personalizado):
                        </span>
                        <Badge className="bg-emerald-600 text-white font-black text-[11px] px-2 py-0.5">
                          ${(formData.discountStepAmount ?? 10.00).toFixed(2)} {formData.currency} p/u por nivel
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Define cuánto baja el precio unitario entre cada escala de mayoreo, siempre respetando tu margen protegido.
                      </p>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleUpdateDiscountStep(formData.discountStepAmount ?? 10.00, true)}
                      className="h-7 text-xs font-bold text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/10 rounded-lg gap-1 shrink-0 self-start sm:self-auto"
                      title="Recalcula todos los empaques aplicando este salto de descuento"
                    >
                      <Sparkles className="w-3 h-3 text-emerald-600" />
                      Recalcular Todos con este Salto
                    </Button>
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center gap-3">
                      <span className="text-[10px] font-bold text-muted-foreground shrink-0">$1.00</span>
                      <input
                        type="range"
                        min="1.0"
                        max={formData.currency === 'CUP' ? '100' : '25'}
                        step="1"
                        value={Math.min(formData.currency === 'CUP' ? 100 : 25, formData.discountStepAmount ?? 10.0)}
                        onChange={(e) => handleUpdateDiscountStep(parseFloat(e.target.value), false)}
                        className="w-full h-2 bg-muted rounded-lg appearance-none cursor-pointer accent-emerald-600"
                      />
                      <span className="text-[10px] font-bold text-muted-foreground shrink-0">
                        ${formData.currency === 'CUP' ? '100' : '25'} {formData.currency}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[10px] font-bold text-muted-foreground">Preajustes rápidos:</span>
                      {(formData.currency === 'CUP' ? [5, 10, 15, 25, 50] : [1, 3, 5, 10, 15]).map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => handleUpdateDiscountStep(val, false)}
                          className={`px-2 py-0.5 rounded text-[10px] font-black transition-all ${
                            (formData.discountStepAmount ?? 10.0) === val
                              ? 'bg-emerald-600 text-white shadow-2xs'
                              : 'bg-muted/70 hover:bg-muted text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          ${val.toFixed(2)}{val === 15 || val === 5 ? ' (Comercial)' : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Real-time Financial Validation & Pricing Audit Banner (ONLY shown when user sets custom prices violating rules) */}
                {(() => {
                  const valReport = validateProductFinancialPackaging(
                    formData.packagingOptions,
                    formData.cost,
                    formData.protectedMargin || 20,
                    formData.ceilingPrice || formData.price,
                    formData.wholesaleTiers,
                    formData.discountStepAmount ?? 3.00
                  );

                  const auditReport = auditProductPackagingUnitPricing({
                    ...formData,
                    id: editingProduct?.id || 'temp',
                    price: formData.price
                  } as Product);

                  // Deduplicar errores evitando mensajes redundantes para el mismo par de empaques o condición
                  const rawErrors = [...valReport.allErrors, ...auditReport.errors];
                  const seenConflictKeys = new Set<string>();
                  const allCombinedErrors: string[] = [];

                  for (const err of rawErrors) {
                    const samePriceMatch = err.match(/Mismo precio por unidad:\s*"([^"]+)"/i);
                    const invertedMatch = err.match(/cuesta más por unidad que\s*"([^"]+)"/i) || err.match(/sale más caro por unidad que\s*"([^"]+)"/i);
                    const duplicateMatch = err.match(/Empaques con cantidad de unidades duplicada:\s*"([^"]+)"/i);
                    
                    let conflictKey = err;
                    if (samePriceMatch) {
                      conflictKey = `SAME_PRICE_${samePriceMatch[1].trim().toLowerCase()}`;
                    } else if (invertedMatch) {
                      conflictKey = `INVERTED_${invertedMatch[1].trim().toLowerCase()}`;
                    } else if (duplicateMatch) {
                      conflictKey = `DUP_QTY_${duplicateMatch[1].trim().toLowerCase()}`;
                    }

                    if (!seenConflictKeys.has(conflictKey)) {
                      seenConflictKeys.add(conflictKey);
                      allCombinedErrors.push(err);
                    }
                  }

                  // Solo mostrar el análisis de precio y la opción de ajustar si hay errores reales introducidos manualmente
                  if (allCombinedErrors.length === 0) {
                    return null;
                  }

                  return (
                    <div className="p-3.5 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-200 text-xs space-y-2.5 shadow-sm">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 font-bold">
                        <span className="flex items-center gap-1.5 text-rose-700 dark:text-rose-300">
                          <span className="text-base">⚠️</span>
                          Revisa los precios de tus empaques:
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          onClick={handleSanitizeAndDiversifyPackaging}
                          className="h-7 text-xs font-black bg-rose-600 hover:bg-rose-700 text-white rounded-lg px-2.5 shadow-sm gap-1 shrink-0 self-start sm:self-auto"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Ajustar Precios Automáticamente</span>
                        </Button>
                      </div>
                      <ul className="list-disc list-inside space-y-1 text-[11px] leading-relaxed">
                        {allCombinedErrors.map((err, i) => (
                          <li key={`err-${i}`} className="font-medium text-rose-900 dark:text-rose-100">{err}</li>
                        ))}
                      </ul>
                      <div className="text-[11px] bg-rose-500/15 p-2 rounded-lg border border-rose-500/20 text-rose-900 dark:text-rose-200">
                        <span className="font-bold">💡 Solución sugerida: </span>
                        Pulsa <button type="button" onClick={handleSanitizeAndDiversifyPackaging} className="font-bold underline hover:text-rose-950 dark:hover:text-white cursor-pointer inline-flex items-center gap-0.5">"Ajustar Precios Automáticamente"</button> para que el sistema armonice los precios por volumen de forma proporcional garantizando que a mayor volumen el precio unitario sea estrictamente menor, aplicando tu salto configurado (${(formData.discountStepAmount ?? 3.00).toFixed(2)} {formData.currency}) y respetando tu margen protegido.
                      </div>
                    </div>
                  );
                })()}

                {/* Quick Presets with Duplicate Prevention */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-muted-foreground">Añadir Empaque:</span>
                  {[
                    { name: 'Estuche', qty: 6, label: '+ Estuche (6 u)' },
                    { name: 'Paquete', qty: 12, label: '+ Paquete (12 u)' },
                    { name: 'Caja', qty: 24, label: '+ Caja (24 u)' },
                    { name: 'Bulto', qty: 50, label: '+ Bulto (50 u)' },
                    { name: 'Pallet', qty: 240, label: '+ Pallet (240 u)' },
                  ].map((preset) => {
                    const isAlreadyAdded = formData.packagingOptions.some(
                      (p) => (p.name || '').trim().toLowerCase() === preset.name.toLowerCase() ||
                             Math.round(Number(p.quantity) || 1) === preset.qty
                    );

                    return (
                      <Button
                        key={preset.name}
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isAlreadyAdded}
                        onClick={() => addPackagingOption(preset.name, preset.qty)}
                        className={`rounded-xl text-xs font-bold h-7 transition-all ${
                          isAlreadyAdded
                            ? 'opacity-40 cursor-not-allowed bg-muted/50 border-dashed text-muted-foreground'
                            : 'hover:border-emerald-500/50 hover:bg-emerald-500/5'
                        }`}
                        title={isAlreadyAdded ? `Ya existe un empaque con este formato (${preset.qty} u). No se permiten empaques repetidos.` : `Añadir presentación de ${preset.name}`}
                      >
                        {isAlreadyAdded ? `✓ ${preset.name} (${preset.qty} u)` : preset.label}
                      </Button>
                    );
                  })}
                </div>

                {formData.packagingOptions.length === 0 ? (
                  <div className="text-center py-8 border-2 border-dashed border-border rounded-xl">
                    <Box className="w-10 h-10 text-muted-foreground/40 mx-auto mb-2" />
                    <p className="text-sm font-bold text-foreground">No has añadido empaques a este producto</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Usa los botones de arriba para añadir empaques como Cajas o Bultos y vender al por mayor con descuentos por volumen.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {formData.packagingOptions.map((pack, pIdx) => {
                      const packUnits = Math.max(1, Number(pack.quantity) || 1);
                      const effCeiling: number = (Number(formData.ceilingPrice) || 0) > 0 
                        ? Number(formData.ceilingPrice) 
                        : ((Number(formData.price) || 0) > 0 ? Number(formData.price) : 100);
                      const floorPrice = calculateProtectedFloorPrice(formData.cost, formData.protectedMargin || 20);
                      const deltaP = Math.max(0, effCeiling - floorPrice);
                      const tier1 = pack.wholesaleTiers?.find(t => Number(t.minPackages) === 1) || pack.wholesaleTiers?.[0];
                      const regularUnitPrice = (tier1 && Number(tier1.pricePerUnit) > 0)
                        ? Number(tier1.pricePerUnit)
                        : Math.max(floorPrice, Math.round(effCeiling - (deltaP * 0.12)));
                      const basePackPrice = Math.round(packUnits * regularUnitPrice);

                      // Validación estricta de unicidad de empaques
                      const isDuplicateName = formData.packagingOptions.some(
                        (other, oIdx) => oIdx !== pIdx && (other.name || '').trim().toLowerCase() === (pack.name || '').trim().toLowerCase() && (pack.name || '').trim().length > 0
                      );
                      const isDuplicateQty = formData.packagingOptions.some(
                        (other, oIdx) => oIdx !== pIdx && Math.max(1, Math.round(Number(other.quantity) || 1)) === packUnits
                      );

                      return (
                        <Card key={pack.id} className={`p-4 border rounded-xl space-y-3 transition-colors ${
                          isDuplicateName || isDuplicateQty 
                            ? 'border-rose-500/60 bg-rose-500/5' 
                            : 'border-border bg-background/50'
                        }`}>
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border">
                            <div className="flex items-center gap-3 flex-1">
                              <div className={`w-9 h-9 rounded-lg flex items-center justify-center font-black shrink-0 ${
                                isDuplicateName || isDuplicateQty
                                  ? 'bg-rose-500/20 text-rose-600'
                                  : 'bg-emerald-500/10 text-emerald-600'
                              }`}>
                                {pIdx + 1}
                              </div>
                              <div className="grid grid-cols-2 gap-2 flex-1 max-w-md">
                                <div>
                                  <label className="text-[10px] font-bold text-muted-foreground uppercase flex items-center justify-between">
                                    <span>Nombre Empaque</span>
                                    {isDuplicateName && <span className="text-[9px] text-rose-500 font-black">Repetido</span>}
                                  </label>
                                  <Input
                                    value={pack.name}
                                    onChange={(e) => updatePackagingOption(pIdx, 'name', e.target.value)}
                                    placeholder="Ej: Caja, Paquete, Bulto"
                                    className={`h-8 text-xs font-bold mt-0.5 rounded-lg ${
                                      isDuplicateName ? 'border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300' : ''
                                    }`}
                                  />
                                </div>
                                <div>
                                  <label className="text-[10px] font-bold text-muted-foreground uppercase flex items-center justify-between">
                                    <span>Unidades por Empaque</span>
                                    {isDuplicateQty && <span className="text-[9px] text-rose-500 font-black">Repetido</span>}
                                  </label>
                                  <Input
                                    type="number"
                                    min="1"
                                    value={pack.quantity}
                                    onChange={(e) => updatePackagingOption(pIdx, 'quantity', Math.max(1, Number(e.target.value)))}
                                    className={`h-8 text-xs font-bold mt-0.5 rounded-lg ${
                                      isDuplicateQty ? 'border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300' : ''
                                    }`}
                                  />
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 self-end sm:self-center">
                              <div className="text-right">
                                <span className="text-xs font-black text-foreground block">
                                  ${basePackPrice.toLocaleString()} {formData.currency}
                                </span>
                                <span className="text-[10px] text-muted-foreground">
                                  Precio 1 {pack.name} ({packUnits} u) • ${regularUnitPrice} p/u
                                </span>
                              </div>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => applyConservativePackagingTiers(pIdx)}
                                className="h-8 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 border-emerald-400/40 hover:bg-emerald-500/10 rounded-lg gap-1 shadow-sm"
                                title="Aplica escalas con los menores descuentos posibles para este empaque (máxima rentabilidad)"
                              >
                                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                                <span className="hidden sm:inline">Mínimo Descuento</span>
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => recalculateSinglePackagingOption(pIdx)}
                                className="h-8 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 border-indigo-400/30 hover:bg-indigo-500/10 rounded-lg gap-1"
                                title="Recalcula los descuentos por cantidad para este empaque"
                              >
                                <Calculator className="w-3.5 h-3.5 text-indigo-500" />
                                <span className="hidden sm:inline">Recalcular</span>
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => removePackagingOption(pIdx)}
                                className="h-8 w-8 text-rose-500 hover:text-rose-600 hover:bg-rose-500/10 rounded-lg"
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </div>
                          </div>

                          {/* Wholesale Tiers inside this Packaging Option */}
                          <div className="space-y-2 pt-1">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                                <TrendingDown className="w-3.5 h-3.5 text-emerald-600" />
                                Escalas de Precios por Cantidad de {pack.name}{pack.name.trim().toLowerCase().endsWith('s') ? '' : 's'} (Mayoreo):
                              </span>
                              <div className="flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => applyConservativePackagingTiers(pIdx)}
                                  className="text-xs font-bold text-emerald-600 h-6 px-2 hover:bg-emerald-500/10 rounded-md gap-1"
                                >
                                  <ShieldCheck className="w-3 h-3" />
                                  Proponer Mínimo Descuento
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => addWholesaleTierToPack(pIdx)}
                                  className="text-xs font-bold text-emerald-600 h-6 px-2 hover:bg-emerald-500/10 rounded-md"
                                >
                                  + Añadir Nivel
                                </Button>
                              </div>
                            </div>

                            {pack.wholesaleTiers.length === 0 ? (
                              <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-xl p-2.5 text-xs text-muted-foreground space-y-1">
                                <p className="font-bold text-foreground flex items-center gap-1.5">
                                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                                  Sin escalas específicas añadidas
                                </p>
                                <p className="text-[11px] leading-relaxed">
                                  Haz clic en "Mínimo Descuento" para proponer tarifas con el menor descuento viable y precios estrictamente decrecientes sin sacrificar tu margen comercial.
                                </p>
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                {pack.wholesaleTiers.map((tier, tIdx) => {
                                  const totalUnits = tier.minPackages * packUnits;
                                  const tierPackPrice = Math.round(((Number(tier.pricePerUnit) || 0) * packUnits + Number.EPSILON) * 100) / 100;
                                  const totalOrderPrice = Math.round(tier.minPackages * tierPackPrice);
                                  const savingsPercent = effCeiling > 0 
                                    ? Math.round(((effCeiling - tier.pricePerUnit) / effCeiling) * 100) 
                                    : 0;
                                  const marginPct = formData.cost > 0 && tier.pricePerUnit > 0 
                                    ? Math.round(((tier.pricePerUnit - formData.cost) / tier.pricePerUnit) * 100) 
                                    : 0;
                                  const isUnderFloor = formData.cost > 0 && tier.pricePerUnit < floorPrice;
                                  const totalOrderProfit = formData.cost > 0 ? (tier.pricePerUnit - formData.cost) * totalUnits : 0;

                                  const isDuplicatePrice = pack.wholesaleTiers.some(
                                    (other, otIdx) => otIdx !== tIdx && Number(other.pricePerUnit) === Number(tier.pricePerUnit)
                                  );
                                  const isDuplicateQty = pack.wholesaleTiers.some(
                                    (other, otIdx) => otIdx !== tIdx && Number(other.minPackages) === Number(tier.minPackages)
                                  );
                                  const prevTier = tIdx > 0 ? pack.wholesaleTiers[tIdx - 1] : null;
                                  const isExceedingRegular = Number(tier.minPackages) > 1 && regularUnitPrice > 0 && Number(tier.pricePerUnit) >= regularUnitPrice;
                                  const isExceedingBasePack = Number(tier.minPackages) === 1 && regularUnitPrice > 0 && Number(tier.pricePerUnit) > regularUnitPrice;
                                  const isInvertedDiscount = prevTier && Number(tier.pricePerUnit) > Number(prevTier.pricePerUnit);
                                  const isEqualDiscount = prevTier && Number(tier.pricePerUnit) === Number(prevTier.pricePerUnit);
                                  const isStrictlyDecreasingViolation = isExceedingRegular || isExceedingBasePack || isInvertedDiscount || isEqualDiscount;
                                  const maxAllowedPackPrice = prevTier 
                                    ? Math.max(floorPrice, Number(prevTier.pricePerUnit) - 1)
                                    : Math.max(floorPrice, regularUnitPrice - 1);
                                  const discountStep = prevTier ? roundToCurrency(Number(prevTier.pricePerUnit) - Number(tier.pricePerUnit)) : 0;
                                  const isExcessiveStep = discountStep > MAX_DISCOUNT_STEP_BETWEEN_TIERS;

                                  return (
                                    <div 
                                      key={`pack-${pIdx}-tier-${tier.id || tIdx}-${tIdx}`}
                                      className={`p-2.5 bg-card border rounded-xl space-y-1.5 relative group ${
                                        isUnderFloor || isStrictlyDecreasingViolation
                                          ? 'border-rose-500/70 bg-rose-500/5 ring-1 ring-rose-500/30' 
                                          : (isDuplicatePrice || isDuplicateQty) 
                                            ? 'border-amber-500/60 bg-amber-500/5' 
                                            : 'border-border/80'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between">
                                        <div className="flex flex-wrap items-center gap-1">
                                          <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px] font-black border-emerald-500/20">
                                            Desde {tier.minPackages} {pack.name}{tier.minPackages > 1 && !pack.name.trim().toLowerCase().endsWith("s") ? "s" : ""} ({totalUnits} u.)
                                          </Badge>
                                          {isUnderFloor ? (
                                            <Badge className="bg-rose-500 text-white text-[9px] font-black uppercase py-0 px-1">
                                              ⚠️ Perfora Piso (${floorPrice})
                                            </Badge>
                                          ) : isDuplicateQty ? (
                                            <Badge className="bg-rose-500 text-white text-[9px] font-black uppercase py-0 px-1" title="Esta cantidad ya está configurada en otra escala">
                                              ⚠️ Cantidad Repetida
                                            </Badge>
                                          ) : isExceedingRegular ? (
                                            <Badge className="bg-rose-500 text-white text-[9px] font-black uppercase py-0 px-1" title={`Para compras por volumen (más de 1 ${pack.name}), debe costar menos de $${regularUnitPrice}`}>
                                              ⚠️ Debe ser &lt; ${regularUnitPrice}
                                            </Badge>
                                          ) : isExceedingBasePack ? (
                                            <Badge className="bg-rose-500 text-white text-[9px] font-black uppercase py-0 px-1" title={`El precio base no puede superar el precio regular del empaque ($${regularUnitPrice})`}>
                                              ⚠️ Supera Base ($${regularUnitPrice})
                                            </Badge>
                                          ) : isInvertedDiscount ? (
                                            <Badge className="bg-rose-500 text-white text-[9px] font-black uppercase py-0 px-1" title="El precio unitario debe ser estrictamente decreciente">
                                              ⚠️ Descuento Invertido
                                            </Badge>
                                          ) : isEqualDiscount ? (
                                            <Badge className="bg-rose-500 text-white text-[9px] font-black uppercase py-0 px-1" title="Diferencia el precio: mayor cantidad debe tener menor precio">
                                              ⚠️ Precio Repetido
                                            </Badge>
                                          ) : isDuplicatePrice ? (
                                            <Badge className="bg-amber-500 text-white text-[9px] font-black uppercase py-0 px-1" title="Diferencia el precio">
                                              ⚠️ Descuento Redundante
                                            </Badge>
                                          ) : (
                                            <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400">
                                              +{marginPct}% margen
                                            </span>
                                          )}
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => removeWholesaleTierFromPack(pIdx, tIdx)}
                                          className="text-muted-foreground hover:text-rose-500 p-0.5 opacity-60 group-hover:opacity-100"
                                          title="Eliminar escala"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </div>

                                      {/* Precio Principal por Empaque / Caja (Sin truncado ni recortes) */}
                                      <div className="bg-muted/40 p-2 rounded-lg border border-border/80 space-y-1">
                                        <div className="flex items-center justify-between">
                                          <label className="text-[10px] font-black uppercase text-foreground flex items-center gap-1">
                                            <Package className="w-3 h-3 text-emerald-600 shrink-0" />
                                            <span>Precio por {pack.name} ({packUnits} u.):</span>
                                          </label>
                                          <span className="text-[10px] font-black text-emerald-600 dark:text-emerald-400">
                                            ${Math.round(tierPackPrice).toLocaleString()} {formData.currency}
                                          </span>
                                        </div>
                                        <div className="relative">
                                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">$</span>
                                          <Input
                                            type="number"
                                            min="0"
                                            step="any"
                                            value={tierPackPrice}
                                            onChange={(e) => {
                                              const newPackPrice = Math.max(0, Number(e.target.value));
                                              const newUnitPrice = packUnits > 0 
                                                ? (formData.price >= 50 ? Math.round(newPackPrice / packUnits) : Math.round((newPackPrice / packUnits) * 100) / 100)
                                                : newPackPrice;
                                              updateWholesaleTierInPack(pIdx, tIdx, 'pricePerUnit', newUnitPrice);
                                            }}
                                            className={`h-8 pl-6 text-xs font-black rounded-md w-full bg-background ${
                                              isUnderFloor ? 'text-rose-600 border-rose-500 font-black' : 'text-foreground'
                                            }`}
                                            placeholder="Precio total del empaque"
                                          />
                                        </div>
                                        <div className="flex items-center justify-between text-[10px] text-muted-foreground pt-0.5">
                                          <span>= {packUnits} u. × ${tier.pricePerUnit.toLocaleString()} {formData.currency} p/u</span>
                                          {savingsPercent > 0 && (
                                            <span className="text-emerald-600 dark:text-emerald-400 font-black">-{savingsPercent}% ahorro</span>
                                          )}
                                        </div>
                                      </div>

                                      {/* Campos secundarios: Cantidad Mínima y Precio Unitario Equivalente */}
                                      <div className="grid grid-cols-2 gap-2 text-xs pt-0.5">
                                        <div>
                                          <label className="text-[9px] font-bold text-muted-foreground uppercase block">
                                            Mínimo {pack.name}{pack.name.trim().toLowerCase().endsWith("s") ? "" : "s"}
                                          </label>
                                          <Input
                                            type="number"
                                            min="1"
                                            value={tier.minPackages}
                                            onChange={(e) => updateWholesaleTierInPack(pIdx, tIdx, 'minPackages', Math.max(1, Number(e.target.value)))}
                                            className="h-7 text-xs font-bold mt-0.5 rounded-md w-full"
                                          />
                                        </div>
                                        <div>
                                          <label className="text-[9px] font-bold text-muted-foreground uppercase block">
                                            Precio Unit. ({formData.currency}/u)
                                          </label>
                                          <div className="relative">
                                            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-muted-foreground">$</span>
                                            <Input
                                              type="number"
                                              min="0"
                                              step="any"
                                              value={tier.pricePerUnit}
                                              onChange={(e) => updateWholesaleTierInPack(pIdx, tIdx, 'pricePerUnit', Math.max(0, Number(e.target.value)))}
                                              className={`h-7 pl-5 text-xs font-bold mt-0.5 rounded-md w-full ${
                                                isUnderFloor ? 'text-rose-600 font-black' : 'text-emerald-600 dark:text-emerald-400'
                                              }`}
                                            />
                                          </div>
                                        </div>
                                      </div>

                                      {isUnderFloor && (
                                        <div className="flex items-center justify-between text-[9px] text-rose-500 font-bold px-1 pt-0.5">
                                          <span>⚠️ Perfora margen (${floorPrice})</span>
                                          <button
                                            type="button"
                                            onClick={() => updateWholesaleTierInPack(pIdx, tIdx, 'pricePerUnit', floorPrice)}
                                            className="text-amber-500 hover:underline font-black"
                                          >
                                            Ajustar al Piso (${floorPrice})
                                          </button>
                                        </div>
                                      )}

                                      <div className="text-[10px] text-muted-foreground font-semibold flex flex-col gap-0.5 pt-1 border-t border-border/60">
                                        <div className="flex items-center justify-between">
                                          <span>Empaque: <strong>${tierPackPrice.toLocaleString()} {formData.currency}</strong></span>
                                          {savingsPercent > 0 && (
                                            <span className="text-emerald-600 font-bold">-{savingsPercent}% ahorro</span>
                                          )}
                                        </div>
                                        <div className="flex items-center justify-between text-[9px] text-slate-400">
                                          <span>Pedido Total: ${totalOrderPrice.toLocaleString()} {formData.currency}</span>
                                          {totalOrderProfit > 0 && (
                                            <span className="text-indigo-400 font-bold">+${Math.round(totalOrderProfit).toLocaleString()} ganancia</span>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                )}

                {/* Tab 2 Navigation Footer */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-border mt-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setActiveTab('basic')}
                    className="rounded-xl text-xs font-bold w-full sm:w-auto"
                  >
                    ← Volver a Datos Básicos y Precio
                  </Button>
                  <Button
                    type="button"
                    onClick={() => setActiveTab('tiers')}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold gap-1.5 w-full sm:w-auto shadow-sm"
                  >
                    <span>Ir a Paso 3: Escalas Mayoreo Sueltas ({formData.wholesaleTiers.length})</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            )}

            {/* TAB 3: UNIT WHOLESALE TIERS */}
            {activeTab === 'tiers' && (
              <div className="space-y-4">
                <div className="p-3 bg-blue-50 dark:bg-blue-950/30 border border-blue-500/30 rounded-xl text-xs text-blue-900 dark:text-blue-200 flex items-start gap-2">
                  <TrendingDown className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block font-bold">Escalas de Mayoreo por Unidades Sueltas:</strong>
                    Si el cliente no compra por empaque cerrado pero compra grandes cantidades sueltas (ej: 10 unidades, 25 unidades), puedes definir precios especiales escalonados aquí.
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-foreground">
                    Escalas activas para unidades sueltas:
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleSuggestConservativeBaseTiers}
                      className="rounded-xl text-xs font-black gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
                      title="Genera escalas con los menores descuentos posibles para maximizar tu ganancia y garantizar que sean estrictamente decrecientes"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Sugerir Descuentos Mínimos (Máxima Rentabilidad)</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const effCeiling: number = (Number(formData.ceilingPrice) || 0) > 0 
                          ? roundToCurrency(Number(formData.ceilingPrice))
                          : ((Number(formData.price) || 0) > 0 ? roundToCurrency(Number(formData.price)) : 100);
                        const effCost: number = roundToCurrency(Math.max(0, Number(formData.cost) || 0));
                        const effMargin: number = clampProtectedMargin(formData.protectedMargin || 20);
                        const floor = calculateProtectedFloorPrice(effCost, effMargin);
                        const discountStep = Math.max(1.00, Number(formData.discountStepAmount ?? 10.00));

                        const harmonized = harmonizeProductPricingStructure({
                          packagingOptions: formData.packagingOptions,
                          wholesaleTiers: formData.wholesaleTiers,
                          cost: effCost,
                          protectedMarginPercent: effMargin,
                          ceilingPrice: effCeiling > 0 ? effCeiling : floor,
                          discountStep
                        });
                        setFormData((prev) => ({
                          ...prev,
                          packagingOptions: harmonized.packagingOptions,
                          wholesaleTiers: harmonized.wholesaleTiers
                        }));
                        toast.success('¡Escalas y empaques optimizados sin redundancias ni precios repetidos!');
                      }}
                      className="rounded-xl text-xs font-bold gap-1 text-slate-700 dark:text-slate-300 border-border"
                      title="Elimina cantidades duplicadas, precios repetidos y asegura redondeo limpio"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                      <span>Limpiar Redundancias</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={generateBaseTiersFromFinancialModel}
                      className="rounded-xl text-xs font-bold gap-1.5 text-indigo-600 dark:text-indigo-400 border-indigo-500/30 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                      title="Genera descuentos por volumen automáticos según tu costo y margen deseado"
                    >
                      <Calculator className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Calcular Descuentos Automáticos</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleSuggestWholesalePrices}
                      disabled={isSuggestingPrices}
                      className="rounded-xl text-xs font-black gap-1.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 shadow-sm"
                      title="Genera escalas inteligentes protegiendo tu margen comercial"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-slate-950" />
                      {isSuggestingPrices ? 'Calculando con IA...' : 'Sugerir con IA'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={addBaseWholesaleTier}
                      className="rounded-xl text-xs font-bold gap-1 text-blue-600 border-blue-500/30"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Añadir Escala
                    </Button>
                  </div>
                </div>

                {formData.wholesaleTiers.length === 0 ? (
                  <div className="text-center py-6 border-2 border-dashed border-border rounded-xl">
                    <TrendingDown className="w-8 h-8 text-muted-foreground/40 mx-auto mb-1" />
                    <p className="text-xs font-bold text-foreground">Sin escalas por unidades sueltas</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Haz clic en "Sugerir Descuentos Mínimos" para generar escalas rentables con precios estrictamente decrecientes.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {formData.wholesaleTiers.map((tier, idx) => {
                      const regularPrice = Number(formData.price) || 0;
                      const savings = regularPrice > 0 
                        ? Math.round(((regularPrice - tier.pricePerUnit) / regularPrice) * 100) 
                        : 0;

                      const floorPrice = calculateProtectedFloorPrice(formData.cost, formData.protectedMargin || 20);
                      const isUnderFloor = formData.cost > 0 && Number(tier.pricePerUnit) < floorPrice;
                      const isDuplicateQty = formData.wholesaleTiers.some(
                        (other, otIdx) => otIdx !== idx && Number(other.minPackages) === Number(tier.minPackages)
                      );
                      const isDuplicatePrice = formData.wholesaleTiers.some(
                        (other, otIdx) => otIdx !== idx && Number(other.pricePerUnit) === Number(tier.pricePerUnit)
                      );
                      const prevTier = idx > 0 ? formData.wholesaleTiers[idx - 1] : null;
                      const isExceedingRegular = idx === 0 && regularPrice > 0 && Number(tier.pricePerUnit) >= regularPrice;
                      const isInverted = prevTier && Number(tier.pricePerUnit) > Number(prevTier.pricePerUnit);
                      const isEqual = prevTier && Number(tier.pricePerUnit) === Number(prevTier.pricePerUnit);
                      const isNonDecreasing = isExceedingRegular || isInverted || isEqual;
                      const maxAllowedPrice = prevTier 
                        ? Math.max(floorPrice, Number(prevTier.pricePerUnit) - 1)
                        : Math.max(floorPrice, regularPrice - 1);

                      return (
                        <div key={`base-tier-${tier.id || idx}-${idx}`} className={`p-3 bg-card border rounded-xl space-y-2 ${
                          isUnderFloor || isNonDecreasing
                            ? 'border-rose-500/70 bg-rose-500/5 ring-1 ring-rose-500/30' 
                            : (isDuplicatePrice || isDuplicateQty) 
                              ? 'border-amber-500/60 bg-amber-500/5' 
                              : 'border-border'
                        }`}>
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-black text-foreground">Escala #{idx + 1}</span>
                              {isUnderFloor ? (
                                <Badge className="bg-rose-500 text-white text-[9px] font-black uppercase py-0 px-1">
                                  ⚠️ Perfora Piso (${floorPrice})
                                </Badge>
                              ) : isDuplicateQty ? (
                                <Badge className="bg-rose-500 text-white text-[9px] font-black uppercase py-0 px-1">
                                  ⚠️ Cantidad Repetida
                                </Badge>
                              ) : isExceedingRegular ? (
                                <Badge className="bg-rose-500 text-white text-[9px] font-black uppercase py-0 px-1" title="Debe ser estrictamente menor que el precio regular">
                                  ⚠️ Debe ser &lt; ${regularPrice}
                                </Badge>
                              ) : isInverted ? (
                                <Badge className="bg-rose-500 text-white text-[9px] font-black uppercase py-0 px-1" title="El precio debe ser estrictamente decreciente">
                                  ⚠️ Descuento Invertido
                                </Badge>
                              ) : isEqual ? (
                                <Badge className="bg-rose-500 text-white text-[9px] font-black uppercase py-0 px-1" title="Diferencia el precio: mayor cantidad debe tener menor precio">
                                  ⚠️ Precio Repetido
                                </Badge>
                              ) : isDuplicatePrice ? (
                                <Badge className="bg-amber-500 text-white text-[9px] font-black uppercase py-0 px-1">
                                  ⚠️ Descuento Redundante
                                </Badge>
                              ) : null}
                            </div>
                            <button
                              type="button"
                              onClick={() => removeBaseWholesaleTier(idx)}
                              className="text-rose-500 hover:text-rose-700 p-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="text-[10px] font-bold text-muted-foreground uppercase">A partir de (Unid.)</label>
                              <Input
                                type="number"
                                min="2"
                                value={tier.minPackages}
                                onChange={(e) => updateBaseWholesaleTier(idx, 'minPackages', Math.max(1, Number(e.target.value)))}
                                className="h-8 text-xs font-bold mt-1 rounded-lg"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] font-bold text-muted-foreground uppercase">Precio Unitario ({formData.currency})</label>
                              <Input
                                type="number"
                                min="0"
                                step="any"
                                value={tier.pricePerUnit}
                                onChange={(e) => updateBaseWholesaleTier(idx, 'pricePerUnit', Math.max(0, Number(e.target.value)))}
                                className={`h-8 text-xs font-bold mt-1 rounded-lg ${
                                  isUnderFloor || isNonDecreasing ? 'text-rose-600 font-black' : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              />
                            </div>
                          </div>

                          {isUnderFloor && (
                            <div className="flex items-center justify-between text-[9px] text-rose-500 font-bold px-1 pt-0.5">
                              <span>⚠️ Perfora margen (${floorPrice})</span>
                              <button
                                type="button"
                                onClick={() => updateBaseWholesaleTier(idx, 'pricePerUnit', floorPrice)}
                                className="text-amber-500 hover:underline font-black"
                              >
                                Ajustar al Piso (${floorPrice})
                              </button>
                            </div>
                          )}

                          {isNonDecreasing && !isUnderFloor && (
                            <div className="flex items-center justify-between text-[9px] text-rose-500 font-bold px-1 pt-0.5">
                              <span>⚠️ Debe ser menor a ${prevTier ? prevTier.pricePerUnit : regularPrice}</span>
                              <button
                                type="button"
                                onClick={() => updateBaseWholesaleTier(idx, 'pricePerUnit', maxAllowedPrice)}
                                className="text-amber-500 hover:underline font-black"
                              >
                                Corregir a ${maxAllowedPrice}
                              </button>
                            </div>
                          )}

                          {savings > 0 && !isNonDecreasing && (
                            <p className="text-[10px] text-emerald-600 font-bold">
                              Ahorro del {savings}% respecto al precio base (${formData.price} {formData.currency})
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Tab 3 Navigation Footer */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-border mt-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setActiveTab('packaging')}
                    className="rounded-xl text-xs font-bold w-full sm:w-auto"
                  >
                    ← Volver a Empaques y Cajas ({formData.packagingOptions.length})
                  </Button>
                  <Button
                    type="submit"
                    disabled={isSaving}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold px-6 shadow-md shadow-emerald-600/20 w-full sm:w-auto gap-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none transition-all duration-150"
                  >
                    {isSaving ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>{editingProduct ? 'Guardando Cambios...' : 'Creando Producto...'}</span>
                      </>
                    ) : (
                      <span>{editingProduct ? 'Guardar Cambios' : 'Crear Producto Completo'}</span>
                    )}
                  </Button>
                </div>
              </div>
            )}

            </div> {/* End of scrollable form content */}

            {/* Pinned Modal Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border shrink-0 bg-card mt-2">
              <div className="text-xs text-muted-foreground hidden sm:block">
                {formData.packagingOptions.length} empaques • {formData.wholesaleTiers.length} escalas sueltas
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end ml-auto">
                <Button 
                  type="button" 
                  variant="outline" 
                  onClick={() => {
                    if (!isSaving) {
                      setShowModal(false);
                      setEditingProduct(null);
                    }
                  }}
                  disabled={isSaving}
                  className="rounded-xl text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Cancelar
                </Button>
                <Button 
                  type="submit" 
                  disabled={isSaving}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold px-5 shadow-md shadow-emerald-600/20 gap-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none transition-all duration-150 whitespace-normal h-auto min-h-9 py-2"
                >
                  {isSaving ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                      <span>{editingProduct ? 'Guardando Cambios...' : 'Creando Producto...'}</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 shrink-0" />
                      <span>{editingProduct ? 'Guardar Cambios' : 'Crear Producto'}</span>
                    </>
                  )}
                </Button>
              </div>
            </div>
          </form>
        </Card>
      </div>
      )}

      {/* Products Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading ? (
          <p className="text-sm text-muted-foreground col-span-full py-12 text-center font-medium">
            Cargando catálogo de productos...
          </p>
        ) : filtered.length === 0 ? (
          <div className="col-span-full text-center py-16 bg-muted/20 border-2 border-dashed border-border rounded-2xl">
            <Package className="w-12 h-12 text-muted-foreground/40 mx-auto mb-2" />
            <p className="text-base font-bold text-foreground">No se encontraron productos</p>
            <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
              Agrega tu primer producto con opciones de empaque (cajas, bultos, paquetes) para vender tanto al detalle como al por mayor.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 mt-4">
              <Button
                onClick={handleOpenAdd}
                className={cn(
                  "rounded-xl text-xs font-bold gap-2",
                  canAddInventory
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                    : "bg-muted text-muted-foreground border border-border"
                )}
              >
                {canAddInventory ? <Plus className="w-4 h-4" /> : <Lock className="w-4 h-4 text-rose-500" />}
                Crear Producto Ahora
              </Button>

              {effectiveStoreId && (
                <Button
                  variant="outline"
                  onClick={handleSeedSampleCatalog}
                  disabled={isSeeding}
                  className="border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 rounded-xl text-xs font-bold gap-2"
                >
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  <span>{isSeeding ? 'Cargando...' : 'Cargar Productos de Ejemplo'}</span>
                </Button>
              )}
            </div>
          </div>
        ) : (
          filtered.map((prod) => {
            const hasPackaging = prod.packagingOptions && prod.packagingOptions.length > 0;
            const hasWholesale = (prod.wholesaleTiers && prod.wholesaleTiers.length > 0) ||
              prod.packagingOptions?.some((po) => po.wholesaleTiers && po.wholesaleTiers.length > 0);

            return (
              <Card 
                key={prod.id} 
                className="overflow-hidden border border-border bg-card shadow-sm hover:shadow-md transition-shadow rounded-2xl flex flex-col justify-between"
              >
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3 min-w-0">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="w-14 h-14 rounded-xl bg-muted border border-border/80 overflow-hidden flex items-center justify-center shrink-0">
                        {prod.image ? (
                          <img 
                            src={prod.image} 
                            alt={prod.name} 
                            className="w-full h-full object-cover" 
                            onError={(e) => {
                              (e.currentTarget as HTMLElement).style.display = 'none';
                            }}
                          />
                        ) : (
                          <Package className="w-6 h-6 text-muted-foreground/60" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4
                          className="font-bold text-foreground text-base leading-snug break-words [overflow-wrap:anywhere] max-h-14 overflow-y-auto pr-1"
                          title={prod.name}
                        >
                          {prod.name}
                        </h4>
                        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                          <span className="text-[10px] uppercase font-bold text-muted-foreground px-2 py-0.5 bg-muted rounded-full inline-block">
                            {prod.category || 'General'}
                          </span>
                          <span className={cn(
                            "text-[10px] font-bold px-2 py-0.5 rounded-full inline-block",
                            prod.stockType === 'consignment'
                              ? "bg-purple-500/10 text-purple-600 border border-purple-500/20"
                              : "bg-emerald-500/10 text-emerald-600 border border-emerald-500/20"
                          )}>
                            {prod.stockType === 'consignment' ? 'Consignación' : 'Propio'}
                          </span>
                          <span className="text-[10px] font-semibold text-muted-foreground">
                            Stock: <strong className="text-foreground">{prod.stock}</strong> u.
                          </span>
                          {isStoreAdmin && prod.cost > 0 && prod.price > 0 && (
                            <span className={cn(
                              "text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border flex items-center gap-1",
                              Math.round(((prod.price - prod.cost) / prod.price) * 100) >= (prod.targetProfitMargin ?? currentStore?.settings?.defaultProfitMargin ?? 30)
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                : Math.round(((prod.price - prod.cost) / prod.price) * 100) < (prod.minProfitMargin ?? currentStore?.settings?.minProfitMargin ?? 15)
                                  ? "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30 animate-pulse"
                                  : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                            )}>
                              <ShieldCheck className="w-2.5 h-2.5" />
                              <span>Margen: {Math.round(((prod.price - prod.cost) / prod.price) * 100)}%</span>
                              {prod.customMarginEnabled && <span className="opacity-75 font-normal">(ind.)</span>}
                            </span>
                          )}
                          {prod.isSlowMover && (
                            <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 flex items-center gap-0.5">
                              <Flame className="w-3 h-3 text-amber-500" />
                              Lenta Rotación
                            </span>
                          )}
                          {duplicateStats.groups.some(g => g.items.some(item => item.id === prod.id)) && (
                            <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 flex items-center gap-0.5">
                              <AlertTriangle className="w-3 h-3 text-rose-500" />
                              Repetido
                            </span>
                          )}
                        </div>
                        {prod.supplierName && (
                          <p className="text-[10px] text-muted-foreground font-medium mt-0.5">
                            Proveedor: <span className="font-bold text-foreground">{prod.supplierName}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleOpenEdit(prod)}
                        className="text-muted-foreground hover:text-emerald-600 hover:bg-emerald-500/10 h-8 w-8 rounded-lg"
                        title="Editar producto, precios y empaques"
                      >
                        <Edit2 className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setProductToDelete(prod)}
                        className="text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10 h-8 w-8 rounded-lg"
                        title="Eliminar producto del catálogo"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>

                  {prod.description && (
                    <p className="text-xs text-muted-foreground line-clamp-2 italic">
                      {prod.description}
                    </p>
                  )}

                  {/* Packaging Options Badges */}
                  <div className="space-y-1.5 pt-2 border-t border-border/80">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground font-medium">Precio Detalle:</span>
                      <span className="text-base font-black text-emerald-600 dark:text-emerald-400">
                        ${prod.price.toLocaleString()} {prod.currency || 'CUP'}
                      </span>
                    </div>

                    {/* Cálculos Internos de Margen Protegido y Precio Tope (Exclusivo Administrador) */}
                    {isStoreAdmin && prod.cost > 0 && (() => {
                      const effMargin = clampProtectedMargin(prod.protectedMargin ?? prod.minProfitMargin ?? 20);
                      const floor = calculateProtectedFloorPrice(prod.cost, effMargin);
                      const ceil = prod.ceilingPrice || prod.price || 0;
                      const isBreached = ceil < floor;
                      const profitUnit = Math.max(0, ceil - prod.cost);
                      const marginAtCeil = ceil > 0 ? Math.round(((ceil - prod.cost) / ceil) * 100) : 0;

                      return (
                        <div className="p-2.5 rounded-xl bg-slate-900/5 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-[10px] space-y-1 mt-1">
                          <div className="flex items-center justify-between font-bold">
                            <span className="text-muted-foreground flex items-center gap-1">
                              <Lock className="w-2.5 h-2.5 text-indigo-500" />
                              Costo: ${prod.cost} • Prot: {effMargin}%
                            </span>
                            <span className={cn(
                              "font-black px-1.5 py-0.5 rounded text-[9px]",
                              isBreached 
                                ? "bg-rose-500 text-white animate-pulse" 
                                : "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
                            )}>
                              {isBreached ? `🚨 Perfora Piso ($${floor})` : `Piso: $${floor}`}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-muted-foreground pt-0.5">
                            <span>Tope: ${ceil || floor}</span>
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                              Margen: {marginAtCeil}% (+${profitUnit})
                            </span>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Packaging tags */}
                    {hasPackaging ? (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {prod.packagingOptions?.map((opt) => (
                          <Badge 
                            key={opt.id} 
                            variant="outline" 
                            className="text-[10px] font-bold bg-emerald-500/5 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 gap-1"
                          >
                            <Box className="w-3 h-3" />
                            {opt.name} (x{opt.quantity} u.) - ${(prod.price * opt.quantity).toLocaleString()}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[11px] text-muted-foreground italic block">
                        Sin empaques configurados (solo venta individual)
                      </span>
                    )}

                    {hasWholesale && (
                      <div className="pt-1">
                        <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 flex items-center gap-1">
                          <TrendingDown className="w-3 h-3" />
                          Escalas de mayoreo activas
                        </span>
                      </div>
                    )}
                  </div>
                </CardContent>

                <div className="p-3 bg-muted/30 border-t border-border flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-muted-foreground font-medium">
                    {hasPackaging ? `${prod.packagingOptions?.length} empaques configurados` : 'Solo venta individual'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setVolumeSocialModalProduct(prod);
                        setVolumeCopyResult(null);
                      }}
                      className="text-xs font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 h-7 px-2.5 rounded-lg border-amber-500/30 bg-amber-500/5 gap-1"
                      title="Generar anuncio para redes enfocado en ahorro por volumen"
                    >
                      <Megaphone className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>Copy Redes</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        handleOpenEdit(prod);
                        setActiveTab('packaging');
                      }}
                      className="text-xs font-bold text-emerald-600 hover:text-emerald-700 h-7 px-2.5 rounded-lg border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10 gap-1.5"
                    >
                      <Box className="w-3.5 h-3.5" />
                      <span>{hasPackaging ? 'Ajustar Empaques' : '+ Empaques'}</span>
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })
        )}
      </div>

      {/* Modal: Generador de Textos de Redes para Productos de Lento Movimiento y Ahorro por Volumen */}
      {volumeSocialModalProduct && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-card border border-border w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-2xl shadow-xl overflow-hidden my-auto animate-fade-in">
            <div className="p-4 sm:p-5 border-b border-border flex items-center justify-between bg-muted/40">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400">
                  <Flame className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">
                    Generador de Textos para Redes: Ahorro por Volumen
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Optimizado con IA criolla para dar salida a "{volumeSocialModalProduct.name}"
                  </p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  setVolumeSocialModalProduct(null);
                  setVolumeCopyResult(null);
                }}
                className="rounded-full h-8 w-8"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            <div className="p-4 sm:p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              {/* Product summary & savings calculation */}
              {(() => {
                const savingsContext = extractVolumeSavingsContext(volumeSocialModalProduct);
                return (
                  <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div>
                        <span className="text-xs font-bold uppercase text-amber-700 dark:text-amber-300">
                          {volumeSocialModalProduct.isSlowMover ? '🔥 Producto Lenta Rotación (Hueso)' : '📦 Oferta de Volumen'}
                        </span>
                        <h4 className="text-base font-black text-foreground">
                          {volumeSocialModalProduct.name}
                        </h4>
                      </div>
                      <div className="text-right">
                        <span className="text-xs text-muted-foreground block">Precio Detalle</span>
                        <span className="text-base font-black text-emerald-600 dark:text-emerald-400">
                          ${volumeSocialModalProduct.price} {volumeSocialModalProduct.currency || 'CUP'}
                        </span>
                      </div>
                    </div>

                    {savingsContext.packagingSummaries.length > 0 ? (
                      <div className="pt-2 border-t border-amber-500/20 grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {savingsContext.packagingSummaries.map((opt, idx) => (
                          <div key={idx} className="p-2.5 rounded-lg bg-card border border-border text-xs space-y-1">
                            <div className="flex justify-between items-center font-bold">
                              <span>{opt.name} ({opt.quantity} u.)</span>
                              <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px]">
                                {opt.discountPercent}% Descuento
                              </Badge>
                            </div>
                            <div className="text-[11px] text-muted-foreground flex justify-between">
                              <span>Unitario: ${Math.round(opt.pricePerUnitInPack)} CUP</span>
                              <span className="font-bold text-foreground">Total: ${opt.totalPackPrice} CUP</span>
                            </div>
                            <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                              Ahorro cliente: ${Math.round(opt.totalSavingsPerPack)} CUP
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="pt-2 text-xs text-muted-foreground">
                        <em>Aviso: Este producto no tiene empaques configurados aún. El texto se orientará a compras por cantidad para liquidación.</em>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Generation Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="text-xs font-bold text-foreground block mb-1">
                    Canal Principal
                  </label>
                  <select
                    value={volumeCopyChannel}
                    onChange={(e) => setVolumeCopyChannel(e.target.value as any)}
                    className="w-full h-9 rounded-xl border border-input bg-background px-3 text-xs font-semibold"
                  >
                    <option value="whatsapp">WhatsApp (Grupos & Estados)</option>
                    <option value="facebook">Facebook (Marketplace & Grupos)</option>
                    <option value="telegram">Telegram (Canales de Venta)</option>
                    <option value="instagram">Instagram / Revolico</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-foreground block mb-1">
                    Público Objetivo
                  </label>
                  <select
                    value={volumeAudience}
                    onChange={(e) => setVolumeAudience(e.target.value as any)}
                    className="w-full h-9 rounded-xl border border-input bg-background px-3 text-xs font-semibold"
                  >
                    <option value="familias">Familias (Ahorro para el hogar)</option>
                    <option value="revendedores">Revendedores (Margen de ganancia)</option>
                    <option value="negocios_cafeterias">Cafeterías & Negocios</option>
                    <option value="compra_colectiva">Compra Colectiva (Vecinos)</option>
                  </select>
                </div>
              </div>

              <Button
                onClick={handleGenerateProductVolumeCopy}
                disabled={isGeneratingVolumeCopy}
                className="w-full bg-amber-600 hover:bg-amber-700 text-white font-black text-xs uppercase tracking-wider h-11 rounded-xl shadow-md gap-2"
              >
                <Sparkles className="w-4 h-4" />
                {isGeneratingVolumeCopy
                  ? 'Redactando Textos Persuasivos con IA Criolla...'
                  : 'Generar Textos de Redes (Ahorro por Volumen)'}
              </Button>

              {/* Results View */}
              {volumeCopyResult && (
                <div className="mt-4 p-4 rounded-2xl bg-muted/40 border border-border space-y-3 animate-fade-in">
                  <div className="flex items-center justify-between border-b border-border pb-2">
                    <div>
                      <h4 className="font-bold text-sm text-foreground">
                        {volumeCopyResult.headline}
                      </h4>
                      <span className="text-[10px] text-muted-foreground uppercase font-bold">
                        Canal optimizado: {volumeCopyChannel.toUpperCase()}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => copyTextToClipboard(volumeCopyResult.channelCopies[volumeCopyChannel] || volumeCopyResult.channelCopies.whatsapp)}
                        className="rounded-xl text-xs font-bold gap-1 h-8"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copiar
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => shareTextWhatsApp(volumeCopyResult.channelCopies[volumeCopyChannel] || volumeCopyResult.channelCopies.whatsapp)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold gap-1 h-8"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp
                      </Button>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-card border border-border text-xs whitespace-pre-wrap font-sans leading-relaxed text-foreground select-all">
                    {volumeCopyResult.channelCopies[volumeCopyChannel] || volumeCopyResult.channelCopies.whatsapp}
                  </div>

                  {volumeCopyResult.socialTips && volumeCopyResult.socialTips.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-300 font-medium">
                      💡 <strong>Tip Comercial:</strong> {volumeCopyResult.socialTips[0]}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Product Deletion Confirmation Dialog */}
      {productToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in duration-200">
          <Card className="w-full max-w-md max-h-[90dvh] overflow-y-auto overflow-x-hidden p-5 sm:p-6 bg-card border border-border shadow-2xl rounded-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-base font-black text-foreground">
                    ¿Eliminar este producto?
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    Esta acción quitará permanentemente el producto del catálogo y de la tienda online.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                  setProductToDelete(null);
                  setIsDeleting(false);
                }}
                className="h-8 w-8 rounded-full text-muted-foreground hover:text-foreground shrink-0"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            {/* Product Summary */}
            <div className="p-3.5 rounded-xl bg-muted/40 border border-border flex items-center gap-3">
              <div className="w-12 h-12 rounded-lg bg-muted border border-border/80 overflow-hidden flex items-center justify-center shrink-0">
                {productToDelete.image ? (
                  <img src={productToDelete.image} alt={productToDelete.name} className="w-full h-full object-cover" />
                ) : (
                  <Package className="w-5 h-5 text-muted-foreground/60" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="font-bold text-sm text-foreground truncate">
                  {productToDelete.name}
                </h4>
                <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                  <span className="font-black text-emerald-600 dark:text-emerald-400">
                    ${productToDelete.price.toLocaleString()} {productToDelete.currency || 'CUP'}
                  </span>
                  <span>•</span>
                  <span>Stock: {productToDelete.stock} u.</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setProductToDelete(null);
                  setIsDeleting(false);
                }}
                className="rounded-xl text-xs font-bold"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={() => executeDeleteProduct(productToDelete)}
                className="bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold px-4 gap-2 shadow-md shadow-rose-600/20 whitespace-normal h-auto min-h-9 py-2"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>Eliminar Definitivamente</span>
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Batch Duplicate Cleaner Modal */}
      {showDuplicateCleaner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in duration-200">
          <Card className="w-full max-w-xl p-4 sm:p-6 bg-card border border-border shadow-2xl rounded-2xl space-y-4 max-h-[90dvh] overflow-x-hidden flex flex-col">
            <div className="flex items-center justify-between border-b border-border pb-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-black text-foreground truncate">
                    Limpiador de Productos Repetidos
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Elimina copias creadas por clics repetidos conservando 1 original actualizado
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setShowDuplicateCleaner(false)}
                disabled={isCleaningDuplicates}
                className="h-8 w-8 rounded-full shrink-0"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto overflow-x-hidden space-y-3 py-1 pr-1 min-w-0">
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-300">
                Se detectaron <strong>{duplicateStats.extraDuplicatesCount} copias repetidas</strong> en <strong>{duplicateStats.groups.length} productos</strong>. Al limpiar, el sistema mantendrá la copia con mayor inventario o más reciente y eliminará de forma segura todas las repeticiones.
              </div>

              <div className="space-y-2">
                {duplicateStats.groups.map((grp, idx) => (
                  <div key={idx} className="p-3 rounded-xl bg-muted/40 border border-border flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-foreground truncate">
                        {grp.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {grp.items.length} copias creadas • Stock total combinado: {grp.items.reduce((acc, it) => acc + (it.stock || 0), 0)} u.
                      </p>
                    </div>
                    <Badge variant="outline" className="bg-rose-500/10 text-rose-600 border-rose-500/30 text-[11px] font-bold shrink-0">
                      {grp.items.length - 1} a eliminar
                    </Badge>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-border shrink-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowDuplicateCleaner(false)}
                disabled={isCleaningDuplicates}
                className="rounded-xl text-xs font-bold"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={handleCleanAllDuplicates}
                disabled={isCleaningDuplicates}
                className="bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold px-5 gap-2 shadow-md shadow-amber-600/20 whitespace-normal h-auto min-h-9 py-2"
              >
                {isCleaningDuplicates ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                    <span>Eliminando Duplicados...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span>Eliminar {duplicateStats.extraDuplicatesCount} Duplicados Ahora</span>
                  </>
                )}
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Duplicate Warning Dialog when Creating an already existing product */}
      {duplicateWarningModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in duration-200">
          <Card className="w-full max-w-md max-h-[90dvh] overflow-y-auto overflow-x-hidden p-5 sm:p-6 bg-card border border-border shadow-2xl rounded-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-black text-foreground">
                  Producto ya registrado
                </h3>
                <p className="text-xs text-muted-foreground mt-1 break-words">
                  Ya existe un producto llamado <strong>"{duplicateWarningModal.name}"</strong> en esta tienda. Para evitar productos repetidos por múltiples clics, ¿qué deseas hacer?
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <Button
                type="button"
                onClick={() => {
                  const existing = duplicateWarningModal.existingProduct;
                  setDuplicateWarningModal(null);
                  handleOpenEdit(existing);
                }}
                className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold gap-2 justify-center min-h-10 h-auto py-2.5 whitespace-normal text-center"
              >
                <Edit2 className="w-4 h-4 shrink-0" />
                <span>Editar el Producto Existente</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={isSaving || !canAddInventory}
                onClick={async () => {
                  if (!canAddInventory) {
                    toast.error(inventoryIntakeAccess.reason);
                    return;
                  }
                  if (isSaving || isSavingRef.current) return;
                  isSavingRef.current = true;
                  setIsSaving(true);
                  setDuplicateWarningModal(null);
                  await performSaveProduct(true);
                }}
                className="rounded-xl text-xs font-bold text-muted-foreground hover:text-foreground disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none whitespace-normal h-auto min-h-9 py-2"
              >
                {isSaving ? 'Guardando copia...' : 'Crear copia adicional de todos modos'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setDuplicateWarningModal(null)}
                className="rounded-xl text-xs font-semibold text-muted-foreground"
              >
                Cancelar
              </Button>
            </div>
          </Card>
        </div>
      )}
        </>
      )}
      {/* Category Manager Modal */}
      {showCategoryManager && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6 overflow-y-auto animate-in fade-in duration-200">
          <div className="w-full max-w-5xl max-h-[90dvh] overflow-y-auto overflow-x-hidden bg-card rounded-2xl p-4 sm:p-6 shadow-2xl border border-border my-auto">
            <CategoryManager
              storeId={effectiveStoreId}
              storeName={effectiveStoreName}
              onClose={() => setShowCategoryManager(false)}
            />
          </div>
        </div>
      )}

      <QrBarcodeScannerModal
        isOpen={showSkuScanner}
        onClose={() => setShowSkuScanner(false)}
        onDetected={(code) => {
          setFormData((prev) => ({ ...prev, sku: code }));
          toast.success(`Código capturado para SKU: ${code}`);
        }}
        title="Capturar SKU / Código de Barras"
        description="Escanea el código de barras del empaque o QR del fabricante para asignarlo a este producto."
      />

      {editingProduct && (
        <ProductQrLabelModal
          isOpen={showProductQrModal}
          onClose={() => setShowProductQrModal(false)}
          products={[{ ...editingProduct, sku: formData.sku || editingProduct.sku }]}
          storeName={effectiveStoreName}
        />
      )}

      <BulkProductImporterModal
        isOpen={showBulkImporter}
        onClose={() => setShowBulkImporter(false)}
        storeId={effectiveStoreId}
        defaultCurrency={currentStore?.settings?.mainCurrency || 'CUP'}
        defaultProtectedMargin={Number(currentStore?.settings?.minProfitMargin || 20)}
        existingProductNames={products.map((p) => p.name)}
        canUseAi={Boolean(canUseAi || isPlatformOwner || isPlatformAdmin)}
        onImportProducts={handleBulkImportProducts}
      />
    </div>
  );
}
