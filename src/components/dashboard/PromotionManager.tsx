import React, { useEffect, useState } from 'react';
import { collection, query, where, getDocs, addDoc, doc, deleteDoc, updateDoc, getDoc, setDoc } from 'firebase/firestore';
import { db, getAuthHeaders } from '../../firebase';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { 
  Tag, 
  Plus, 
  Trash2, 
  Ticket, 
  Copy, 
  Check, 
  Percent, 
  DollarSign, 
  Info, 
  Calendar,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  Layers,
  Star,
  Award,
  Save
} from 'lucide-react';
import { toast } from 'sonner';
import { StoreCoupon, Product, Store } from '../../types';
import { 
  getStoreCouponsFromOfflineCache, 
  saveStoreCouponsToOfflineCache, 
  addCouponToStoreCache, 
  deleteCouponFromStoreCache,
  getProductsFromOfflineCache,
  getStoreFromOfflineCache,
  saveStoreToOfflineCache,
  saveUserStoreLocally
} from '../../utils/offlineCache';
import { getStoreLoyaltyConfig } from '../../utils/loyaltyPoints';

interface PromotionManagerProps {
  storeId?: string;
}

export default function PromotionManager({ storeId }: PromotionManagerProps) {
  const [activeTab, setActiveTab] = useState<'coupons' | 'promotions' | 'bundles' | 'loyalty'>('coupons');
  
  // Coupons state
  const [coupons, setCoupons] = useState<StoreCoupon[]>([]);
  const [loadingCoupons, setLoadingCoupons] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // New Coupon form
  const [couponCode, setCouponCode] = useState('');
  const [discountType, setDiscountType] = useState<'percentage' | 'fixed_cup' | 'fixed_mlc'>('percentage');
  const [discountValue, setDiscountValue] = useState<number>(10);
  const [minPurchaseCUP, setMinPurchaseCUP] = useState<number>(0);
  const [maxUses, setMaxUses] = useState<number>(0);
  const [description, setDescription] = useState('');
  const [expiresAt, setExpiresAt] = useState<string>('');

  // General Promotions state
  const [promos, setPromos] = useState<any[]>([]);
  const [loadingPromos, setLoadingPromos] = useState(true);
  const [promoTitle, setPromoTitle] = useState('');
  const [promoPercent, setPromoPercent] = useState<number>(10);

  // Suggested Bundles state
  const [storeProducts, setStoreProducts] = useState<Product[]>([]);
  const [bundles, setBundles] = useState<NonNullable<Store['settings']['suggestedBundles']>>([]);
  const [bundleTitle, setBundleTitle] = useState('');
  const [bundleDescription, setBundleDescription] = useState('');
  const [selectedBundleProductIds, setSelectedBundleProductIds] = useState<string[]>([]);

  // Per-store Loyalty Points promotion state
  const [storeRecord, setStoreRecord] = useState<Store | null>(null);
  const [loyaltyEnabled, setLoyaltyEnabled] = useState<boolean>(true);
  const [loyaltyPointsPer100CUP, setLoyaltyPointsPer100CUP] = useState<string>('1');
  const [loyaltyCupValuePerPoint, setLoyaltyCupValuePerPoint] = useState<string>('5');
  const [loyaltyMaxRedeemPercent, setLoyaltyMaxRedeemPercent] = useState<string>('30');
  const [savingLoyalty, setSavingLoyalty] = useState<boolean>(false);

  // Load store coupons
  const loadCoupons = async () => {
    if (!storeId) return;
    try {
      setLoadingCoupons(true);
      // 1. Stale: Local cache first for 0ms response
      const cached = getStoreCouponsFromOfflineCache(storeId);
      if (cached.length > 0) {
        setCoupons(cached);
      }

      // 2. Revalidate from Firestore
      try {
        const q = query(collection(db, 'coupons'), where('storeId', '==', storeId));
        const snap = await getDocs(q);
        const list: StoreCoupon[] = [];
        snap.forEach((d) => {
          list.push({ id: d.id, ...d.data() } as StoreCoupon);
        });

        if (list.length > 0) {
          setCoupons(list);
          saveStoreCouponsToOfflineCache(storeId, list);
        } else if (cached.length === 0) {
          // Provide default welcome coupon seed if empty
          const defaultCoupon: StoreCoupon = {
            id: `seed-coupon-${storeId}`,
            storeId,
            code: 'BIENVENIDA10',
            discountType: 'percentage',
            discountValue: 10,
            description: '10% de descuento de bienvenida en tu primera compra',
            minPurchaseCUP: 1000,
            active: true,
            createdAt: Date.now()
          };
          setCoupons([defaultCoupon]);
          saveStoreCouponsToOfflineCache(storeId, [defaultCoupon]);
        }
      } catch (err) {
        console.warn('Aviso: Firestore coupons diferido, usando caché local:', err);
      }
    } finally {
      setLoadingCoupons(false);
    }
  };

  // Load store general promotions
  const loadPromos = async () => {
    if (!storeId) return;
    try {
      setLoadingPromos(true);
      const q = query(collection(db, 'promotions'), where('storeId', '==', storeId));
      const snap = await getDocs(q);
      const list: any[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() }));
      setPromos(list);
    } catch (e) {
      console.warn('Firestore promotions diferido:', e);
    } finally {
      setLoadingPromos(false);
    }
  };

  const loadBundlesAndProducts = async () => {
    if (!storeId) return;
    const cachedProds = getProductsFromOfflineCache(storeId);
    if (cachedProds.length > 0) setStoreProducts(cachedProds);
    const cachedStore = getStoreFromOfflineCache(storeId);
    if (cachedStore?.settings?.suggestedBundles) {
      setBundles(cachedStore.settings.suggestedBundles);
    }
    try {
      const pSnap = await getDocs(query(collection(db, 'products'), where('storeId', '==', storeId)));
      const pList: Product[] = [];
      pSnap.forEach((d) => pList.push({ id: d.id, ...(d.data() as any) } as Product));
      if (pList.length > 0) setStoreProducts(pList);
    } catch {}
  };

  const loadStoreLoyalty = async () => {
    if (!storeId) return;
    const applyFromStore = (s: Store | null | undefined) => {
      if (!s) return;
      setStoreRecord(s);
      const cfg = getStoreLoyaltyConfig(s);
      setLoyaltyEnabled(cfg.enabled);
      setLoyaltyPointsPer100CUP(String(cfg.pointsPer100CUP));
      setLoyaltyCupValuePerPoint(String(cfg.cupValuePerPoint));
      setLoyaltyMaxRedeemPercent(String(cfg.maxRedeemPercent));
    };

    const cachedStore = getStoreFromOfflineCache(storeId);
    if (cachedStore) applyFromStore(cachedStore);

    try {
      const snap = await getDoc(doc(db, 'stores', storeId));
      if (snap.exists()) {
        applyFromStore({ id: snap.id, ...(snap.data() as any) } as Store);
      }
    } catch {}
  };

  useEffect(() => {
    loadCoupons();
    loadPromos();
    loadBundlesAndProducts();
    loadStoreLoyalty();
    const handleStoreSync = () => {
      if (!storeId) return;
      const latest = getStoreFromOfflineCache(storeId);
      if (latest) {
        setStoreRecord(latest);
        const cfg = getStoreLoyaltyConfig(latest);
        setLoyaltyEnabled(cfg.enabled);
        setLoyaltyPointsPer100CUP(String(cfg.pointsPer100CUP));
        setLoyaltyCupValuePerPoint(String(cfg.cupValuePerPoint));
        setLoyaltyMaxRedeemPercent(String(cfg.maxRedeemPercent));
      }
    };
    window.addEventListener('pati_stores_changed', handleStoreSync);
    return () => window.removeEventListener('pati_stores_changed', handleStoreSync);
  }, [storeId]);

  // Handle create coupon
  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId) {
      toast.error('Selecciona una tienda para configurar cupones');
      return;
    }

    const cleanCode = couponCode.trim().toUpperCase().replace(/\s+/g, '');
    if (!cleanCode) {
      toast.error('El código del cupón es obligatorio');
      return;
    }

    if (discountValue <= 0) {
      toast.error('El valor del descuento debe ser mayor que 0');
      return;
    }

    if (discountType === 'percentage' && discountValue > 90) {
      toast.error('El descuento no puede superar el 90% para proteger tu rentabilidad');
      return;
    }

    const newCoupon: StoreCoupon = {
      id: `coupon_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      storeId,
      code: cleanCode,
      discountType,
      discountValue: Number(discountValue),
      minPurchaseCUP: minPurchaseCUP > 0 ? Number(minPurchaseCUP) : undefined,
      maxUses: maxUses > 0 ? Number(maxUses) : undefined,
      usedCount: 0,
      description: description.trim() || `${discountValue}${discountType === 'percentage' ? '%' : ' CUP'} de descuento con código ${cleanCode}`,
      active: true,
      expiresAt: expiresAt ? new Date(expiresAt).getTime() : null,
      createdAt: Date.now()
    };

    try {
      // 1. Optimistic local cache update (0ms)
      const updatedList = addCouponToStoreCache(storeId, newCoupon);
      setCoupons(updatedList);

      // 2. Sync with Firestore
      try {
        const docRef = await addDoc(collection(db, 'coupons'), {
          ...newCoupon,
          storeId
        });
        newCoupon.id = docRef.id;
        addCouponToStoreCache(storeId, newCoupon);
      } catch (err) {
        console.warn('Firestore offline, cupón guardado localmente:', err);
      }

      toast.success(`¡Cupón ${cleanCode} creado con éxito! Tus clientes ya pueden aplicarlo en el Checkout.`);
      setCouponCode('');
      setDescription('');
      setDiscountValue(10);
      setMinPurchaseCUP(0);
      setMaxUses(0);
      setExpiresAt('');
    } catch (e) {
      toast.error('Error al guardar el cupón');
    }
  };

  // Toggle active status of a coupon
  const handleToggleCoupon = async (coupon: StoreCoupon) => {
    if (!storeId) return;
    const updatedStatus = !coupon.active;
    const updatedCoupon = { ...coupon, active: updatedStatus };
    
    // Update local cache
    const updatedList = addCouponToStoreCache(storeId, updatedCoupon);
    setCoupons(updatedList);

    try {
      if (coupon.id.startsWith('coupon_') || coupon.id.startsWith('seed-')) {
        // Local only ID
      } else {
        await updateDoc(doc(db, 'coupons', coupon.id), { active: updatedStatus });
      }
      toast.success(`Cupón ${coupon.code} ${updatedStatus ? 'activado' : 'pausado'}`);
    } catch (e) {
      console.warn('Sync toggle error:', e);
    }
  };

  // Delete coupon
  const handleDeleteCoupon = async (couponId: string) => {
    if (!storeId) return;
    const updated = deleteCouponFromStoreCache(storeId, couponId);
    setCoupons(updated);

    try {
      if (!couponId.startsWith('coupon_') && !couponId.startsWith('seed-')) {
        await deleteDoc(doc(db, 'coupons', couponId));
      }
      toast.success('Cupón eliminado');
    } catch (e) {
      toast.error('Error al eliminar cupón');
    }
  };

  // Copy coupon code
  const handleCopyCode = (code: string, id: string) => {
    navigator.clipboard.writeText(code);
    setCopiedId(id);
    toast.success(`Código "${code}" copiado al portapapeles. ¡Compártelo con tus clientes!`);
    setTimeout(() => setCopiedId(null), 2500);
  };

  // Add generic promotion
  const handleAddPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId || !promoTitle.trim()) return;
    try {
      await addDoc(collection(db, 'promotions'), {
        storeId,
        title: promoTitle.trim(),
        discountPercent: Number(promoPercent),
        active: true,
        createdAt: Date.now(),
      });
      toast.success('Promoción creada');
      setPromoTitle('');
      loadPromos();
    } catch (e) {
      toast.error('Error al crear promoción');
    }
  };

  const handleDeletePromo = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'promotions', id));
      toast.success('Promoción eliminada');
      setPromos((prev) => prev.filter((p) => p.id !== id));
    } catch (e) {
      toast.error('Error al eliminar');
    }
  };

  const persistSuggestedBundles = async (nextBundles: NonNullable<Store['settings']['suggestedBundles']>) => {
    if (!storeId) return;
    setBundles(nextBundles);
    const cached = getStoreFromOfflineCache(storeId);
    if (cached) {
      const updatedStore: Store = {
        ...cached,
        settings: {
          ...(cached.settings || {}),
          suggestedBundles: nextBundles
        }
      };
      saveUserStoreLocally(updatedStore);
      saveStoreToOfflineCache(storeId, updatedStore);
      getAuthHeaders({ 'Content-Type': 'application/json' })
        .then((headers) =>
          fetch('/api/stores', {
            method: 'POST',
            headers,
            body: JSON.stringify(updatedStore)
          })
        )
        .catch(() => {});
    }
    try {
      await setDoc(doc(db, 'stores', storeId), { settings: { suggestedBundles: nextBundles } }, { merge: true });
    } catch {}
  };

  const handleAddBundle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundleTitle.trim() || selectedBundleProductIds.length < 2) {
      toast.error('Ingresa un título y selecciona al menos 2 productos combinables');
      return;
    }
    const newBundle = {
      id: `bundle-${Date.now()}`,
      title: bundleTitle.trim(),
      description: bundleDescription.trim() || undefined,
      productIds: selectedBundleProductIds,
      triggerProductIds: selectedBundleProductIds,
      suggestedProductIds: selectedBundleProductIds,
      active: true
    };
    await persistSuggestedBundles([newBundle, ...bundles]);
    setBundleTitle('');
    setBundleDescription('');
    setSelectedBundleProductIds([]);
    toast.success('Combinación sugerida activada en carrito y detalle de producto');
  };

  const handleDeleteBundle = async (bundleId: string) => {
    await persistSuggestedBundles(bundles.filter((b) => b.id !== bundleId));
    toast.success('Combinación eliminada');
  };

  const handleSaveLoyaltyConfig = async (e?: React.FormEvent, nextEnabledOverride?: boolean) => {
    if (e) e.preventDefault();
    if (!storeId) {
      toast.error('Selecciona una tienda para configurar los puntos');
      return;
    }

    const effectiveEnabled = typeof nextEnabledOverride === 'boolean' ? nextEnabledOverride : loyaltyEnabled;
    const cleanPointsPer100 = Math.max(1, Math.round(Number(loyaltyPointsPer100CUP) || 1));
    const cleanCupValue = Math.max(1, Math.round(Number(loyaltyCupValuePerPoint) || 5));
    const cleanMaxPercent = Math.min(100, Math.max(5, Math.round(Number(loyaltyMaxRedeemPercent) || 30)));

    setLoyaltyEnabled(effectiveEnabled);
    setLoyaltyPointsPer100CUP(String(cleanPointsPer100));
    setLoyaltyCupValuePerPoint(String(cleanCupValue));
    setLoyaltyMaxRedeemPercent(String(cleanMaxPercent));
    setSavingLoyalty(true);

    const nextLoyaltyConfig = {
      enabled: effectiveEnabled,
      pointsPer100CUP: cleanPointsPer100,
      cupValuePerPoint: cleanCupValue,
      maxRedeemPercent: cleanMaxPercent,
    };

    try {
      const cached = getStoreFromOfflineCache(storeId) || storeRecord;
      const targetDocId = cached?.id || storeId;

      if (cached) {
        const updatedStore: Store = {
          ...cached,
          settings: {
            ...(cached.settings || {}),
            loyaltyConfig: nextLoyaltyConfig,
          },
        };
        setStoreRecord(updatedStore);
        saveUserStoreLocally(updatedStore);
        saveStoreToOfflineCache(targetDocId, updatedStore);
        if (cached.slug && cached.slug !== targetDocId) {
          saveStoreToOfflineCache(cached.slug, updatedStore);
        }
        if (storeId !== targetDocId) {
          saveStoreToOfflineCache(storeId, updatedStore);
        }
        getAuthHeaders({ 'Content-Type': 'application/json' })
          .then((headers) =>
            fetch('/api/stores', {
              method: 'POST',
              headers,
              body: JSON.stringify(updatedStore),
            })
          )
          .catch(() => {});
      }

      try {
        await setDoc(
          doc(db, 'stores', targetDocId),
          { settings: { loyaltyConfig: nextLoyaltyConfig }, updatedAt: Date.now() },
          { merge: true }
        );
      } catch (err) {
        console.warn('Firestore loyaltyConfig diferido, guardado localmente:', err);
      }

      if (effectiveEnabled) {
        toast.success(`Promoción por puntos activada: 1 punto = $${cleanCupValue.toLocaleString()} CUP en tu tienda.`);
      } else {
        toast.success('Promoción por puntos desactivada para esta tienda.');
      }
    } finally {
      setSavingLoyalty(false);
    }
  };

  return (
    <div className="space-y-6 w-full max-w-5xl mx-auto pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-primary/10 text-primary">
              <Ticket className="w-6 h-6" />
            </span>
            <div>
              <h1 className="text-2xl font-black tracking-tight text-foreground">
                Cupones y Promociones de la Tienda
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                Configuración soberana de cada tienda: crea códigos promocionales, define descuentos y atrae más compradores.
              </p>
            </div>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex flex-wrap items-center bg-muted/60 p-1 rounded-2xl border border-border shrink-0 self-start sm:self-auto gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('coupons')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'coupons'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Ticket className="w-3.5 h-3.5 text-primary" />
            Cupones ({coupons.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('promotions')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'promotions'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Tag className="w-3.5 h-3.5 text-emerald-600" />
            Ofertas ({promos.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('bundles')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'bundles'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-amber-500" />
            Combinaciones ({bundles.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('loyalty')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'loyalty'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
            Puntos ({loyaltyEnabled ? `$${Number(loyaltyCupValuePerPoint) || 5} CUP` : 'Off'})
          </button>
        </div>
      </div>

      {/* Orientation & Merchant Education Banner */}
      <Card className="bg-gradient-to-r from-primary/5 via-primary/10 to-amber-500/5 border-primary/20 p-4 sm:p-5 rounded-2xl">
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 rounded-xl bg-primary/20 text-primary shrink-0 mt-0.5">
            <Info className="w-5 h-5" />
          </div>
          <div className="space-y-1 text-xs sm:text-sm">
            <h4 className="font-bold text-foreground flex items-center gap-2">
              <span>
                {activeTab === 'loyalty'
                  ? 'Promoción por Puntos de Fidelidad (Valor propio por tienda)'
                  : '¿Cómo funcionan los cupones en tu tienda?'}
              </span>
              <Badge variant="outline" className="text-[10px] bg-background/80 font-black border-primary/30 text-primary uppercase">
                A Decisión del Administrador
              </Badge>
            </h4>
            <p className="text-muted-foreground leading-relaxed">
              {activeTab === 'loyalty' ? (
                <>
                  Tú decides si tu tienda ofrece este tipo de promoción. Al activarla, defines cuántos puntos gana el cliente y <strong>cuántos CUP vale cada punto</strong> exclusivamente dentro de tu comercio.
                </>
              ) : (
                <>
                  Los cupones configurados aquí son <strong>exclusivos de tu comercio</strong>. Cuando un cliente compra en tu catálogo e ingresa el código en la pantalla de <strong>Checkout</strong>, el sistema verifica que el cupón pertenezca a tu tienda y aplica la rebaja calculada antes de emitir el pedido por WhatsApp.
                </>
              )}
            </p>
          </div>
        </div>
      </Card>

      {/* TAB 1: STORE COUPONS MANAGER */}
      {activeTab === 'coupons' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Form to create new coupon */}
          <div className="lg:col-span-5 space-y-4">
            <Card className="p-5 border-border shadow-xs rounded-2xl">
              <div className="flex items-center gap-2 mb-4 pb-3 border-b border-border">
                <Sparkles className="w-4 h-4 text-primary" />
                <h3 className="font-bold text-sm text-foreground">Crear Nuevo Cupón</h3>
              </div>

              <form onSubmit={handleCreateCoupon} className="space-y-4">
                {/* Code */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-foreground">
                    Código del Cupón *
                  </Label>
                  <Input
                    required
                    placeholder="Ej: VERANO15, CLIENTEVIP, OFERTA24"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                    className="font-mono font-black text-sm uppercase rounded-xl tracking-wider"
                  />
                  <p className="text-[10px] text-muted-foreground">
                    Tus clientes escribirán este texto para canjear el descuento.
                  </p>
                </div>

                {/* Discount Type */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-foreground">
                    Tipo de Descuento
                  </Label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDiscountType('percentage')}
                      className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                        discountType === 'percentage'
                          ? 'bg-primary/10 border-primary text-primary shadow-xs'
                          : 'border-border text-muted-foreground hover:bg-muted/50'
                      }`}
                    >
                      <Percent className="w-3.5 h-3.5" />
                      Porcentaje (%)
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountType('fixed_cup')}
                      className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                        discountType === 'fixed_cup'
                          ? 'bg-emerald-500/10 border-emerald-500 text-emerald-600 dark:text-emerald-400 shadow-xs'
                          : 'border-border text-muted-foreground hover:bg-muted/50'
                      }`}
                    >
                      <DollarSign className="w-3.5 h-3.5" />
                      Fijo ($ CUP)
                    </button>
                  </div>
                </div>

                {/* Discount Value */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-foreground">
                    {discountType === 'percentage' ? 'Porcentaje de Rebaja (%) *' : 'Monto de Descuento ($ CUP) *'}
                  </Label>
                  <div className="relative">
                    <Input
                      type="number"
                      required
                      min={1}
                      max={discountType === 'percentage' ? 90 : 50000}
                      value={discountValue || ''}
                      onChange={(e) => setDiscountValue(Number(e.target.value))}
                      className="font-bold text-sm rounded-xl pl-9"
                    />
                    <div className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                      {discountType === 'percentage' ? '%' : '$'}
                    </div>
                  </div>
                </div>

                {/* Min Purchase */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-foreground">
                    Compra Mínima Requerida (Opcional, en CUP)
                  </Label>
                  <Input
                    type="number"
                    min={0}
                    placeholder="0 = Sin mínimo de compra"
                    value={minPurchaseCUP || ''}
                    onChange={(e) => setMinPurchaseCUP(Number(e.target.value))}
                    className="text-xs rounded-xl"
                  />
                  <p className="text-[10px] text-muted-foreground">
                    Ej: $1,500 CUP para que el cupón sea aplicable.
                  </p>
                </div>

                {/* Description */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-foreground">
                    Descripción visible para el comprador
                  </Label>
                  <Input
                    placeholder="Ej: 10% de descuento en víveres y cárnicos"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="text-xs rounded-xl"
                  />
                </div>

                {/* Expiration Date & Usage Limit */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                      Fecha Vencimiento (Opc.)
                    </Label>
                    <Input
                      type="date"
                      value={expiresAt}
                      onChange={(e) => setExpiresAt(e.target.value)}
                      className="text-xs rounded-xl"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-foreground">
                      Límite de Usos (Opc.)
                    </Label>
                    <Input
                      type="number"
                      min={0}
                      placeholder="0 = Ilimitado"
                      value={maxUses || ''}
                      onChange={(e) => setMaxUses(Number(e.target.value))}
                      className="text-xs rounded-xl"
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl gap-1.5 shadow-sm mt-2"
                >
                  <Plus className="w-4 h-4" /> Activar Nuevo Cupón
                </Button>
              </form>
            </Card>
          </div>

          {/* Right Column: List of existing coupons */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                <span>Cupones Activos de la Tienda</span>
                <Badge variant="secondary" className="rounded-full text-xs font-bold px-2 py-0.5">
                  {coupons.length}
                </Badge>
              </h3>
              <span className="text-xs text-muted-foreground">
                Toca el botón copiar para enviar el código a tus clientes
              </span>
            </div>

            {loadingCoupons ? (
              <p className="text-sm text-muted-foreground py-10 text-center">
                Cargando cupones de tu comercio...
              </p>
            ) : coupons.length === 0 ? (
              <Card className="p-8 text-center border-dashed border-2 rounded-2xl bg-muted/20">
                <Ticket className="w-12 h-12 text-muted-foreground/40 mx-auto mb-3" />
                <h4 className="font-bold text-foreground text-sm">No tienes cupones configurados</h4>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                  Crea tu primer código en el formulario para premiar a clientes frecuentes o lanzar promociones.
                </p>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {coupons.map((c) => (
                  <Card
                    key={c.id}
                    className={`p-4 border-2 transition-all rounded-2xl ${
                      c.active
                        ? 'border-border bg-card hover:border-primary/40 shadow-xs'
                        : 'border-border/60 bg-muted/30 opacity-75'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      {/* Left: Code badge and description */}
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-black text-sm tracking-wider px-3 py-1 rounded-xl bg-primary/10 text-primary border border-primary/20">
                            {c.code}
                          </span>
                          <Badge
                            className={`text-[10px] font-black uppercase ${
                              c.active
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                : 'bg-slate-500/10 text-slate-500 border-slate-500/20'
                            }`}
                          >
                            {c.active ? '● Activo' : '○ Pausado'}
                          </Badge>
                          <span className="text-xs font-black text-foreground">
                            {c.discountType === 'percentage'
                              ? `${c.discountValue}% OFF`
                              : `$${c.discountValue} CUP Descuento`}
                          </span>
                        </div>

                        <p className="text-xs text-muted-foreground font-medium">
                          {c.description || 'Descuento aplicable en checkout'}
                        </p>

                        <div className="flex items-center gap-3 text-[10px] text-muted-foreground flex-wrap pt-0.5">
                          {c.minPurchaseCUP && c.minPurchaseCUP > 0 ? (
                            <span>Compra mín: <strong>${c.minPurchaseCUP.toLocaleString()} CUP</strong></span>
                          ) : (
                            <span>Sin compra mínima</span>
                          )}
                          <span>
                            Usos: <strong>{c.usedCount || 0}{c.maxUses ? ` / ${c.maxUses}` : ' (ilimitado)'}</strong>
                          </span>
                          {c.expiresAt && (
                            <span>Vence: <strong>{new Date(c.expiresAt).toLocaleDateString()}</strong></span>
                          )}
                        </div>
                      </div>

                      {/* Right: Actions */}
                      <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleCopyCode(c.code, c.id)}
                          className="h-8 rounded-xl text-xs font-bold gap-1 text-primary border-primary/20 hover:bg-primary/5"
                          title="Copiar código para enviar por WhatsApp"
                        >
                          {copiedId === c.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copiar</span>
                            </>
                          )}
                        </Button>

                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleToggleCoupon(c)}
                          className="h-8 rounded-xl text-xs font-bold text-muted-foreground hover:text-foreground"
                          title={c.active ? 'Pausar cupón' : 'Reactivar cupón'}
                        >
                          {c.active ? (
                            <ToggleRight className="w-5 h-5 text-emerald-600" />
                          ) : (
                            <ToggleLeft className="w-5 h-5 text-muted-foreground" />
                          )}
                        </Button>

                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDeleteCoupon(c.id)}
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive rounded-xl"
                          title="Eliminar cupón definitivamente"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: GENERAL PROMOTIONS */}
      {activeTab === 'promotions' && (
        <div className="space-y-4 max-w-2xl">
          <Card className="p-4 border-border rounded-2xl shadow-xs">
            <h3 className="font-bold text-sm text-foreground mb-3">Crear Oferta de Catálogo</h3>
            <form onSubmit={handleAddPromo} className="flex flex-col sm:flex-row gap-3">
              <Input
                required
                placeholder="Título de la Promoción (ej: Fin de Semana de Descuento)"
                value={promoTitle}
                onChange={(e) => setPromoTitle(e.target.value)}
                className="rounded-xl flex-1 text-xs"
              />
              <Input
                type="number"
                min="1"
                max="90"
                placeholder="% Descuento"
                value={promoPercent || ''}
                onChange={(e) => setPromoPercent(Number(e.target.value))}
                className="rounded-xl w-32 text-xs font-bold"
              />
              <Button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl gap-1 shrink-0 text-xs">
                <Plus className="w-4 h-4" /> Crear Oferta
              </Button>
            </form>
          </Card>

          <div className="space-y-3">
            {loadingPromos ? (
              <p className="text-sm text-muted-foreground py-8 text-center">Cargando promociones...</p>
            ) : promos.length === 0 ? (
              <div className="text-center py-12 bg-muted/20 border border-dashed rounded-2xl">
                <Tag className="w-10 h-10 text-muted-foreground/50 mx-auto mb-2" />
                <p className="text-sm font-semibold text-foreground">No hay promociones activas</p>
              </div>
            ) : (
              promos.map((p) => (
                <Card key={p.id} className="p-4 border-border rounded-2xl shadow-xs">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-bold text-foreground text-sm">{p.title}</h4>
                      <p className="text-xs text-emerald-600 font-bold mt-0.5">{p.discountPercent}% de Descuento</p>
                    </div>
                    <Button variant="ghost" size="icon" onClick={() => handleDeletePromo(p.id)}>
                      <Trash2 className="w-4 h-4 text-muted-foreground hover:text-destructive" />
                    </Button>
                  </div>
                </Card>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SUGGESTED BUNDLES / CROSS-SELLS */}
      {activeTab === 'bundles' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5">
            <Card className="p-5 border-border shadow-xs rounded-2xl space-y-4">
              <div>
                <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                  <Layers className="w-4 h-4 text-amber-500" />
                  Nueva Combinación Sugerida
                </h3>
                <p className="text-xs text-muted-foreground mt-1">
                  Los productos agrupados aquí aparecerán automáticamente como recomendación en "Quienes llevan esto también llevan..." dentro del carrito y ficha del producto.
                </p>
              </div>
              <form onSubmit={handleAddBundle} className="space-y-3">
                <div className="space-y-1">
                  <Label className="text-xs font-bold">Nombre de la Combinación *</Label>
                  <Input
                    required
                    placeholder="Ej: Canasta Básica Cubana, Combo Parrillada"
                    value={bundleTitle}
                    onChange={(e) => setBundleTitle(e.target.value)}
                    className="rounded-xl text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold">Descripción breve (opcional)</Label>
                  <Input
                    placeholder="Ej: Complementos ideales para tu compra semanal"
                    value={bundleDescription}
                    onChange={(e) => setBundleDescription(e.target.value)}
                    className="rounded-xl text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">
                    Selecciona 2 o más productos ({selectedBundleProductIds.length} seleccionados)
                  </Label>
                  <div className="max-h-56 overflow-y-auto space-y-1.5 p-2 rounded-xl border border-border bg-muted/20">
                    {storeProducts.map((p) => {
                      const checked = selectedBundleProductIds.includes(p.id);
                      return (
                        <label
                          key={p.id}
                          className={`flex items-center justify-between gap-2 p-2 rounded-lg text-xs cursor-pointer transition-colors ${
                            checked ? 'bg-primary/10 text-foreground font-bold' : 'hover:bg-muted/50 text-muted-foreground'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedBundleProductIds((prev) => [...prev, p.id]);
                                } else {
                                  setSelectedBundleProductIds((prev) => prev.filter((id) => id !== p.id));
                                }
                              }}
                              className="rounded"
                            />
                            <span className="truncate">{p.name}</span>
                          </div>
                          <span className="shrink-0 font-mono text-[11px]">
                            ${p.price} {p.currency}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
                <Button type="submit" className="w-full rounded-xl font-bold text-xs gap-1.5">
                  <Plus className="w-4 h-4" /> Guardar Combinación Sugerida
                </Button>
              </form>
            </Card>
          </div>

          <div className="lg:col-span-7 space-y-3">
            <h3 className="font-bold text-sm text-foreground">
              Combinaciones Activas ({bundles.length})
            </h3>
            {bundles.length === 0 ? (
              <Card className="p-8 text-center border-dashed border-2 rounded-2xl bg-muted/20">
                <Layers className="w-10 h-10 text-muted-foreground/40 mx-auto mb-2" />
                <p className="text-sm font-semibold text-foreground">Aún no has creado combinaciones manuales</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Mientras tanto, PaTí sugiere automáticamente productos complementarios según categoría e historial de pedidos.
                </p>
              </Card>
            ) : (
              bundles.map((b) => {
                const names = (b.productIds || [])
                  .map((id) => storeProducts.find((p) => p.id === id)?.name || id)
                  .filter(Boolean);
                return (
                  <Card key={b.id} className="p-4 border-border rounded-2xl">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <h4 className="font-bold text-sm text-foreground">{b.title}</h4>
                        {b.description && <p className="text-xs text-muted-foreground">{b.description}</p>}
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {names.map((nm, i) => (
                            <Badge key={i} variant="secondary" className="text-[10px]">
                              {nm}
                            </Badge>
                          ))}
                        </div>
                      </div>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => handleDeleteBundle(b.id)}
                        className="text-muted-foreground hover:text-destructive rounded-xl shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </Card>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 4: LOYALTY POINTS PROMOTION CONFIGURATION */}
      {activeTab === 'loyalty' && (() => {
        const previewPtsPer100 = Math.max(1, Number(loyaltyPointsPer100CUP) || 1);
        const previewCupPerPt = Math.max(1, Number(loyaltyCupValuePerPoint) || 5);
        const previewMaxPct = Math.min(100, Math.max(5, Number(loyaltyMaxRedeemPercent) || 30));
        const samplePurchase = 2000;
        const sampleEarnedPts = Math.floor((samplePurchase / 100) * previewPtsPer100);
        const sampleRewardCUP = sampleEarnedPts * previewCupPerPt;
        const effectiveCashbackPct = Number(((sampleRewardCUP / samplePurchase) * 100).toFixed(1));

        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7">
              <Card className="p-5 border-border shadow-xs rounded-2xl space-y-5">
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-border">
                  <div className="space-y-1">
                    <h3 className="font-black text-base text-foreground flex items-center gap-2">
                      <Star className="w-5 h-5 text-amber-500 fill-amber-500" />
                      Promoción por Puntos de Fidelidad
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Activa este tipo de promoción en tu tienda y establece el valor exacto de cada punto en CUP.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSaveLoyaltyConfig(undefined, !loyaltyEnabled)}
                    disabled={savingLoyalty}
                    className={`px-3.5 py-2 rounded-xl border text-xs font-black flex items-center gap-2 shrink-0 transition-all cursor-pointer ${
                      loyaltyEnabled
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                        : 'bg-muted border-border text-muted-foreground'
                    }`}
                  >
                    {loyaltyEnabled ? (
                      <>
                        <ToggleRight className="w-5 h-5 text-emerald-600" />
                        <span>Activa en esta tienda</span>
                      </>
                    ) : (
                      <>
                        <ToggleLeft className="w-5 h-5 text-muted-foreground" />
                        <span>Desactivada</span>
                      </>
                    )}
                  </button>
                </div>

                {!loyaltyEnabled && (
                  <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 font-medium">
                    Esta tienda no tiene elegida la promoción por puntos en este momento. Los clientes no acumularán ni canjearán puntos aquí hasta que la actives.
                  </div>
                )}

                <form onSubmit={(e) => handleSaveLoyaltyConfig(e)} className="space-y-4">
                  <div className={`space-y-4 transition-opacity ${!loyaltyEnabled ? 'opacity-55' : ''}`}>
                    {/* Point Value in CUP */}
                    <div className="p-4 rounded-2xl bg-amber-500/5 border border-amber-500/20 space-y-2.5">
                      <Label htmlFor="promo-cup-per-point" className="text-xs font-black text-foreground flex items-center justify-between">
                        <span>Valor de cada punto en CUP (1 punto equivale a)</span>
                        <Badge className="bg-amber-500 text-slate-950 font-black text-[11px]">
                          1 pt = ${previewCupPerPt.toLocaleString()} CUP
                        </Badge>
                      </Label>
                      <div className="relative">
                        <Input
                          id="promo-cup-per-point"
                          type="number"
                          min={1}
                          value={loyaltyCupValuePerPoint}
                          onChange={(e) => setLoyaltyCupValuePerPoint(e.target.value)}
                          onBlur={() => setLoyaltyCupValuePerPoint(String(Math.max(1, Math.round(Number(loyaltyCupValuePerPoint) || 5))))}
                          className="font-black text-base rounded-xl pl-8"
                        />
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground font-bold text-sm">$</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-[10px] font-bold text-muted-foreground mr-1">Valores rápidos:</span>
                        {[2, 5, 10, 15, 25, 50].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setLoyaltyCupValuePerPoint(String(preset))}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                              Number(loyaltyCupValuePerPoint) === preset
                                ? 'bg-amber-500 text-slate-950 border-amber-500'
                                : 'bg-background border-border text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            ${preset} CUP
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Points per 100 CUP & Max Redeem % */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="promo-pts-per-100" className="text-xs font-bold text-foreground">
                          Puntos ganados por cada $100 CUP
                        </Label>
                        <Input
                          id="promo-pts-per-100"
                          type="number"
                          min={1}
                          value={loyaltyPointsPer100CUP}
                          onChange={(e) => setLoyaltyPointsPer100CUP(e.target.value)}
                          onBlur={() => setLoyaltyPointsPer100CUP(String(Math.max(1, Math.round(Number(loyaltyPointsPer100CUP) || 1))))}
                          className="font-bold text-sm rounded-xl"
                        />
                        <p className="text-[10px] text-muted-foreground">
                          Ej: 1 punto por cada $100 CUP de compra confirmada.
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="promo-max-redeem-pct" className="text-xs font-bold text-foreground">
                          Tope máximo de canje por pedido (%)
                        </Label>
                        <Input
                          id="promo-max-redeem-pct"
                          type="number"
                          min={5}
                          max={100}
                          value={loyaltyMaxRedeemPercent}
                          onChange={(e) => setLoyaltyMaxRedeemPercent(e.target.value)}
                          onBlur={() =>
                            setLoyaltyMaxRedeemPercent(
                              String(Math.min(100, Math.max(5, Math.round(Number(loyaltyMaxRedeemPercent) || 30))))
                            )
                          }
                          className="font-bold text-sm rounded-xl"
                        />
                        <p className="text-[10px] text-muted-foreground">
                          Protege tu margen limitando cuánto del subtotal se paga con puntos (por defecto 30%).
                        </p>
                      </div>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={savingLoyalty}
                    className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-black rounded-xl gap-2 shadow-sm"
                  >
                    <Save className="w-4 h-4" />
                    {savingLoyalty ? 'Guardando configuración...' : 'Guardar Configuración de Puntos'}
                  </Button>
                </form>
              </Card>
            </div>

            {/* Right column: Real-time Store Simulator */}
            <div className="lg:col-span-5 space-y-4">
              <Card className="p-5 border-amber-500/30 bg-gradient-to-br from-amber-500/10 via-background to-primary/5 rounded-2xl space-y-4">
                <div className="flex items-center gap-2">
                  <Award className="w-5 h-5 text-amber-500 shrink-0" />
                  <h4 className="font-black text-sm text-foreground">
                    Simulador en tu Tienda
                  </h4>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-background/80 border border-border">
                    <span className="text-muted-foreground">Estado de la promoción</span>
                    <Badge
                      className={
                        loyaltyEnabled
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 font-black'
                          : 'bg-slate-500/15 text-slate-500 border-slate-500/30 font-black'
                      }
                    >
                      {loyaltyEnabled ? 'Activa' : 'Inactiva'}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-background/80 border border-border">
                    <span className="text-muted-foreground">Valor por punto en esta tienda</span>
                    <span className="font-black text-amber-600 dark:text-amber-400">
                      ${previewCupPerPt.toLocaleString()} CUP
                    </span>
                  </div>

                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-background/80 border border-border">
                    <span className="text-muted-foreground">Retorno efectivo al cliente</span>
                    <span className="font-black text-foreground">
                      {effectiveCashbackPct}% en puntos
                    </span>
                  </div>

                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-background/80 border border-border">
                    <span className="text-muted-foreground">Tope de canje por pedido</span>
                    <span className="font-black text-foreground">
                      Hasta {previewMaxPct}% del subtotal
                    </span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-background/90 border border-amber-500/25 space-y-1 text-xs">
                  <p className="font-black text-foreground">
                    Ejemplo con compra de ${samplePurchase.toLocaleString()} CUP:
                  </p>
                  {loyaltyEnabled ? (
                    <p className="text-muted-foreground leading-relaxed">
                      Tu cliente gana <strong>+{sampleEarnedPts} puntos</strong>, equivalentes a{' '}
                      <strong className="text-amber-600 dark:text-amber-400">
                        ${sampleRewardCUP.toLocaleString()} CUP
                      </strong>{' '}
                      de descuento para su próximo pedido en tu tienda.
                    </p>
                  ) : (
                    <p className="text-muted-foreground leading-relaxed">
                      Con la promoción desactivada, tu tienda no sumará ni descontará puntos en Carrito ni Checkout.
                    </p>
                  )}
                </div>
              </Card>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
