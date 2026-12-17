import { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { ArrowLeft, Trash2, Plus, Minus, ShoppingBag, Store, AlertTriangle, AlertCircle, MessageCircle, Send, Copy, Check, Phone, ExternalLink, Lock } from "lucide-react";
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { useStoreSettings } from '../hooks/useStoreSettings';
import { cn, getProxyImageUrl, cleanPackagingName } from '../lib/utils';
import { ThemeToggle } from '../components/ThemeToggle';
import { useTheme } from '../context/ThemeContext';
import { toast } from "sonner";
import { Loader2, Moon, Sun } from 'lucide-react';
import { db } from '../firebase';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { Product } from '../types';
import OptimizedImage from '../components/OptimizedImage';
import PWAInstallButton from '../components/PWAInstallButton';
import ShepherdTourButton from '../components/ShepherdTourButton';
import VpnStatusButton from '../components/VpnStatusButton';
import PlatformLogo, { PaTiCartMedallion } from '../components/PlatformLogo';
import { BrandInlineText } from '../components/BrandInlineText';
import { useShepherdTour } from '../hooks/useShepherdTour';
import { PATI_CONTINUE_ORDER_TOUR_KEY } from '../utils/shepherdTour';
import { 
  getStoreWhatsAppTarget, 
  generateCartWhatsAppSummary, 
  openWhatsAppOrDemoSimulator,
  isDemoWhatsAppNumberOrStore,
  WhatsAppOrderCustomerData 
} from '../utils/whatsappOrder';
import { getProductsFromOfflineCache, getStoreCouponsFromOfflineCache } from '../utils/offlineCache';
import { roundToExactCurrency } from '../utils/wholesalePricing';
import { generateReadableOrderNumber, saveCustomerOrderLocally } from '../utils/orderTracking';
import { 
  getTotalPendingOfflineOrdersCount, 
  syncPendingOrdersWithFirestore 
} from '../utils/indexedDBStorage';
import { WifiOff, ShieldCheck, RefreshCw, Cloud, CheckCircle2, TrendingDown, Tag, Ticket, Star, Coins, Sparkles, X } from 'lucide-react';
import { getSavedCustomerProfile, saveCustomerProfile } from '../utils/customerAccount';
import { getStoreLoyaltyBalance, calculateMaxRedeemableDiscount, calculatePointsForPurchaseCUP } from '../utils/loyaltyPoints';
import { getAlsoBoughtProducts } from '../utils/recommendations';
import { getStorePaymentCurrencyOptions, calculateConvertedOrderTotal } from '../utils/paymentConversion';
import { getStoreLaunchState, isStorePubliclyVisible } from '../utils/storeLaunch';
import { Currency, StoreCoupon } from '../types';
import { getDocs } from 'firebase/firestore';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

function CartItemQuantityInput({ item, updateQuantity }: { item: any; updateQuantity: any }) {
  const initialQty = Number(item.quantity);
  const [localVal, setLocalVal] = useState<string>(isNaN(initialQty) || initialQty < 1 ? "1" : String(initialQty));
  const isFocusedRef = useRef(false);

  useEffect(() => {
    if (isFocusedRef.current) return;
    const q = Number(item.quantity);
    setLocalVal(isNaN(q) || q < 1 ? "1" : String(q));
  }, [item.quantity]);

  const handleCommit = (valStr: string) => {
    const parsed = parseInt(valStr, 10);
    if (!isNaN(parsed) && parsed >= 1) {
      updateQuantity(item.productId, parsed, item.optionId);
      setLocalVal(String(parsed));
    } else {
      updateQuantity(item.productId, 1, item.optionId);
      setLocalVal("1");
    }
  };

  return (
    <input 
      type="number" 
      min={1}
      className="w-12 text-center font-black text-base bg-transparent border-none outline-none focus:ring-0 p-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" 
      value={localVal}
      onFocus={() => {
        isFocusedRef.current = true;
      }}
      onChange={(e) => {
        let val = e.target.value;
        if (/^0+[1-9]/.test(val)) {
          val = val.replace(/^0+/, '');
          e.target.value = val;
        }
        setLocalVal(val);
        const parsed = parseInt(val, 10);
        if (!isNaN(parsed) && parsed >= 1) {
          updateQuantity(item.productId, parsed, item.optionId);
        }
      }}
      onBlur={() => {
        isFocusedRef.current = false;
        handleCommit(localVal);
      }}
    />
  );
}

export default function Cart() {
  const navigate = useNavigate();
  const { addToCart, items, updateQuantity, removeFromCart, totalCUP, totalMLC, count, clearCart } = useCart();
  const [searchParams] = useSearchParams();
  const paramStoreId = searchParams.get('storeId');
  const storedLastStoreId = typeof window !== 'undefined' ? (localStorage.getItem('last_store_id') || undefined) : undefined;
  const currentStoreId = items.length > 0 ? items[0].storeId : (paramStoreId || storedLastStoreId);
  const { settings, store, loading: settingsLoading } = useStoreSettings(currentStoreId);
  const { user, isAdmin, isPlatformOwner } = useAuth();
  const { theme } = useTheme();
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);

  // WhatsApp Order States (prefilled from customer profile)
  const [isWhatsAppModalOpen, setIsWhatsAppModalOpen] = useState(false);
  const [isNoWhatsAppAlertOpen, setIsNoWhatsAppAlertOpen] = useState(false);
  const savedProfile = getSavedCustomerProfile();
  const [customerName, setCustomerName] = useState(savedProfile.name || '');
  const [customerPhone, setCustomerPhone] = useState(savedProfile.phone || '');
  const [customerAddress, setCustomerAddress] = useState(savedProfile.address || '');
  const [deliveryMethod, setDeliveryMethod] = useState<'pickup' | 'delivery'>('delivery');
  const [paymentMethod, setPaymentMethod] = useState<'transfer' | 'zelle' | 'cash'>('transfer');
  const [customerNotes, setCustomerNotes] = useState('');
  const [isCopied, setIsCopied] = useState(false);

  // Coupons, Loyalty Points & Global Store Payment Currency
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<StoreCoupon | null>(() => {
    if (!currentStoreId) return null;
    try {
      const raw = sessionStorage.getItem(`pati_applied_coupon_${currentStoreId}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [useLoyaltyPoints, setUseLoyaltyPoints] = useState<boolean>(() => {
    if (!currentStoreId) return false;
    try {
      return sessionStorage.getItem(`pati_use_loyalty_${currentStoreId}`) === 'true';
    } catch {
      return false;
    }
  });
  const [preferredCurrency, setPreferredCurrency] = useState<Currency | 'NATIVE'>(() => {
    if (!currentStoreId) return 'NATIVE';
    try {
      return (sessionStorage.getItem(`pati_payment_currency_${currentStoreId}`) as Currency | 'NATIVE') || 'NATIVE';
    } catch {
      return 'NATIVE';
    }
  });

  // Target WhatsApp number for store configured in database
  const storeWhatsApp = getStoreWhatsAppTarget(settings, store);

  const handleCartTourAction = (actionKey: 'continue_to_store' | 'go_to_cart' | 'go_to_checkout') => {
    if (actionKey === 'go_to_checkout') {
      try {
        sessionStorage.setItem(PATI_CONTINUE_ORDER_TOUR_KEY, 'checkout');
      } catch {}
      navigate(`/Checkout?storeId=${currentStoreId || ''}`);
    }
  };

  useShepherdTour('cart', false, {
    isReady: true,
    onAction: handleCartTourAction
  });

  // Offline network state tracking
  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false);
  const [pendingOrdersCount, setPendingOrdersCount] = useState(0);
  const [isSyncingOrders, setIsSyncingOrders] = useState(false);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    const checkPendingOrders = async () => {
      const count = await getTotalPendingOfflineOrdersCount();
      setPendingOrdersCount(count);
    };
    checkPendingOrders();

    const handleSyncedEvent = () => checkPendingOrders();
    window.addEventListener('pati_offline_orders_synced', handleSyncedEvent);
    window.addEventListener('pati_offline_order_saved', handleSyncedEvent);
    return () => {
      window.removeEventListener('pati_offline_orders_synced', handleSyncedEvent);
      window.removeEventListener('pati_offline_order_saved', handleSyncedEvent);
    };
  }, []);

  const handleManualSync = async () => {
    setIsSyncingOrders(true);
    try {
      const res = await syncPendingOrdersWithFirestore();
      if (res.syncedCount > 0) {
        toast.success(`¡${res.syncedCount} pedido(s) sincronizados exitosamente!`);
      } else if (res.remainingCount === 0) {
        toast.info("Todos los pedidos pendientes ya están sincronizados.");
      }
    } catch (e) {
      toast.error("Error al sincronizar. Se reintentará automáticamente al tener conexión.");
    } finally {
      setIsSyncingOrders(false);
      const count = await getTotalPendingOfflineOrdersCount();
      setPendingOrdersCount(count);
    }
  };

  // Real-time Firestore Product Inventory Map (with offline fallback from local cache)
  const [liveProductsMap, setLiveProductsMap] = useState<Record<string, Product>>(() => {
    if (!currentStoreId) return {};
    const cached = getProductsFromOfflineCache(currentStoreId);
    const map: Record<string, Product> = {};
    cached.forEach(p => { map[p.id] = p; });
    return map;
  });

  useEffect(() => {
    if (!currentStoreId) return;

    // 1. Cargar inventario del caché local inmediatamente para asegurar disponibilidad offline
    const cached = getProductsFromOfflineCache(currentStoreId);
    if (cached && cached.length > 0) {
      const map: Record<string, Product> = {};
      cached.forEach(p => { map[p.id] = p; });
      setLiveProductsMap(prev => ({ ...map, ...prev }));
    }

    // 2. Si hay conexión de red, sincronizar en vivo con Firestore
    if (navigator.onLine) {
      const q = query(collection(db, 'products'), where('storeId', '==', currentStoreId));
      const unsubscribe = onSnapshot(q, (snapshot) => {
        const map: Record<string, Product> = {};
        snapshot.docs.forEach(docSnap => {
          map[docSnap.id] = { id: docSnap.id, ...docSnap.data() } as Product;
        });
        setLiveProductsMap(map);
      }, (err) => {
        console.warn("Stock en vivo de Firestore no disponible; utilizando caché local:", err);
      });
      return () => unsubscribe();
    }
  }, [currentStoreId]);

  const hasInventoryErrors = items.some(item => {
    const p = liveProductsMap[item.productId];
    if (!p) return false;
    // Si estamos sin conexión y el producto existe en el catálogo descargado con stock mayor a cero, permitir pedido
    const unitsRequested = item.quantity * (item.packagingQuantity || 1);
    return p.stock <= 0 || unitsRequested > p.stock;
  });

  // Compute Coupon Discount, Loyalty Points Redemption, and Store Payment Currency Conversion
  let couponDiscountCUP = 0;
  let couponDiscountMLC = 0;
  if (appliedCoupon) {
    if (appliedCoupon.discountType === 'percentage') {
      couponDiscountCUP = Math.round(totalCUP * (appliedCoupon.discountValue / 100));
      couponDiscountMLC = Number((totalMLC * (appliedCoupon.discountValue / 100)).toFixed(2));
    } else if (appliedCoupon.discountType === 'fixed_cup') {
      couponDiscountCUP = Math.min(totalCUP, appliedCoupon.discountValue);
    } else if (appliedCoupon.discountType === 'fixed_mlc') {
      couponDiscountMLC = Math.min(totalMLC, appliedCoupon.discountValue);
    }
  }

  const afterCouponCUP = Math.max(0, totalCUP - couponDiscountCUP);
  const afterCouponMLC = Math.max(0, totalMLC - couponDiscountMLC);

  const loyaltyBalance = currentStoreId ? getStoreLoyaltyBalance(currentStoreId) : 0;
  const maxLoyaltyRedemption = calculateMaxRedeemableDiscount(loyaltyBalance, afterCouponCUP, store);
  const appliedLoyaltyPoints = useLoyaltyPoints ? maxLoyaltyRedemption.maxPoints : 0;
  const loyaltyDiscountCUP = useLoyaltyPoints ? maxLoyaltyRedemption.discountCUP : 0;

  const finalCartCUP = Math.max(0, afterCouponCUP - loyaltyDiscountCUP);
  const finalCartMLC = afterCouponMLC;
  const estimatedPointsEarned = calculatePointsForPurchaseCUP(finalCartCUP, store);

  const currencyOptions = getStorePaymentCurrencyOptions(settings || store?.settings);
  const conversionResult = calculateConvertedOrderTotal({
    totalCUP: finalCartCUP,
    totalMLC: finalCartMLC,
    targetCurrency: preferredCurrency,
    settings: settings || store?.settings,
  });

  const handleApplyCartCoupon = async () => {
    const cleanCode = couponInput.trim().toUpperCase();
    if (!cleanCode || !currentStoreId) {
      toast.error('Ingresa un código de cupón válido');
      return;
    }
    let found: StoreCoupon | undefined = getStoreCouponsFromOfflineCache(currentStoreId).find(
      (c) => c.code.toUpperCase() === cleanCode
    );
    if (!found && navigator.onLine) {
      try {
        const snap = await getDocs(query(collection(db, 'coupons'), where('storeId', '==', currentStoreId)));
        snap.forEach((d) => {
          const data = { id: d.id, ...d.data() } as StoreCoupon;
          if (data.code?.toUpperCase() === cleanCode) found = data;
        });
      } catch {}
    }

    if (!found) {
      toast.error(`El cupón "${cleanCode}" no existe en esta tienda.`);
      return;
    }
    if (found.active === false) {
      toast.error(`El cupón ${cleanCode} está pausado temporalmente.`);
      return;
    }
    if (found.expiresAt && Date.now() > found.expiresAt) {
      toast.error(`El cupón ${cleanCode} ha vencido.`);
      return;
    }
    if (found.maxUses && Number(found.usedCount || 0) >= found.maxUses) {
      toast.error(`El cupón ${cleanCode} ya alcanzó su límite de usos.`);
      return;
    }
    if (found.minPurchaseCUP && totalCUP < found.minPurchaseCUP) {
      toast.error(`Compra mínima requerida: $${found.minPurchaseCUP.toLocaleString()} CUP.`);
      return;
    }

    setAppliedCoupon(found);
    try {
      sessionStorage.setItem(`pati_applied_coupon_${currentStoreId}`, JSON.stringify(found));
    } catch {}
    toast.success(`Cupón ${found.code} aplicado correctamente`);
  };

  const handleRemoveCartCoupon = () => {
    setAppliedCoupon(null);
    setCouponInput('');
    if (currentStoreId) {
      try {
        sessionStorage.removeItem(`pati_applied_coupon_${currentStoreId}`);
      } catch {}
    }
  };

  const handleToggleLoyalty = () => {
    const next = !useLoyaltyPoints;
    setUseLoyaltyPoints(next);
    if (currentStoreId) {
      try {
        sessionStorage.setItem(`pati_use_loyalty_${currentStoreId}`, String(next));
      } catch {}
    }
  };

  const handleSelectPreferredCurrency = (val: Currency | 'NATIVE') => {
    setPreferredCurrency(val);
    if (currentStoreId) {
      try {
        sessionStorage.setItem(`pati_payment_currency_${currentStoreId}`, val);
      } catch {}
    }
  };

  const isStoreOwner = Boolean(
    isAdmin ||
    isPlatformOwner ||
    (user && !(user as any).isAnonymous && Boolean(user.uid) && Boolean(store?.ownerId) && user.uid === store?.ownerId)
  );
  const storeLaunchState = store ? getStoreLaunchState(store) : 'launched';
  const isStoreUnavailableForPublic = Boolean(store && !isStorePubliclyVisible(store) && !isStoreOwner);

  const handleInitiateWhatsAppOrder = () => {
    if (isStoreUnavailableForPublic) {
      toast.error(
        storeLaunchState === 'draft'
          ? 'Esta tienda está en preparación y aún no acepta pedidos públicos.'
          : 'Esta tienda está pausada o no disponible para recibir pedidos en este momento.'
      );
      return;
    }
    if (items.length === 0) {
      toast.error("El carrito está vacío.");
      return;
    }
    if (hasInventoryErrors) {
      toast.error("Tienes artículos con inventario insuficiente. Ajusta las cantidades antes de continuar.");
      return;
    }
    if (settingsLoading && !storeWhatsApp.hasWhatsApp) {
      toast.info("Cargando datos de contacto de la tienda...");
      return;
    }
    if (!storeWhatsApp.hasWhatsApp) {
      setIsNoWhatsAppAlertOpen(true);
      return;
    }
    setIsWhatsAppModalOpen(true);
  };

  const handleSendWhatsAppOrder = () => {
    if (!storeWhatsApp.phone) {
      setIsNoWhatsAppAlertOpen(true);
      return;
    }

    if (customerName.trim() || customerPhone.trim() || customerAddress.trim()) {
      saveCustomerProfile({
        name: customerName.trim(),
        phone: customerPhone.trim(),
        address: customerAddress.trim(),
      });
    }

    const isDemoTarget = isDemoWhatsAppNumberOrStore(storeWhatsApp.phone, currentStoreId || store?.slug);
    const demoOrderNumber = isDemoTarget ? generateReadableOrderNumber() : undefined;

    const customerData: WhatsAppOrderCustomerData = {
      orderNumber: demoOrderNumber,
      customerName: customerName.trim() || undefined,
      customerPhone: customerPhone.trim() || undefined,
      customerAddress: customerAddress.trim() || undefined,
      deliveryMethod,
      paymentMethod,
      customerNotes: customerNotes.trim() || undefined,
      subtotalCUP: totalCUP,
      subtotalMLC: totalMLC,
      couponCode: appliedCoupon?.code || null,
      discountCUP: couponDiscountCUP,
      discountMLC: couponDiscountMLC,
      loyaltyPointsUsed: appliedLoyaltyPoints,
      loyaltyDiscountCUP,
      paymentCurrency: conversionResult.isConverted ? conversionResult.paymentCurrency : undefined,
      convertedTotal: conversionResult.isConverted ? conversionResult.convertedTotal : undefined,
      appliedExchangeRate: conversionResult.isConverted ? conversionResult.appliedExchangeRate : undefined,
    };

    if (isDemoTarget && demoOrderNumber) {
      saveCustomerOrderLocally({
        id: demoOrderNumber,
        orderNumber: demoOrderNumber,
        storeId: currentStoreId || 'tienda-prueba-bodega-vedado',
        storeName: storeDisplayName,
        storeSlug: store?.slug || 'bodega-criolla-vedado-prueba',
        customerName: customerName.trim() || 'Visitante Demo',
        customerPhone: customerPhone.trim() || '52345678',
        customerAddress: deliveryMethod === 'delivery' ? (customerAddress.trim() || 'Vedado, Plaza (Demo)') : 'Recogida en tienda',
        items: items.map((it) => ({
          productId: it.productId,
          name: it.name,
          quantity: it.quantity,
          price: it.price,
          currency: it.currency,
          packagingName: it.packagingName,
          packagingQuantity: it.packagingQuantity,
        })),
        total: finalCartCUP || finalCartMLC,
        totalCUP: finalCartCUP,
        totalMLC: finalCartMLC,
        deliveryMethod,
        paymentMethod,
        status: 'pendiente',
        createdAt: Date.now(),
      } as any);
    }

    const message = generateCartWhatsAppSummary({
      storeName: storeDisplayName,
      items,
      totalCUP: finalCartCUP,
      totalMLC: finalCartMLC,
      customerData,
    });

    const result = openWhatsAppOrDemoSimulator({
      phone: storeWhatsApp.phone,
      message,
      store: { id: currentStoreId || undefined, slug: store?.slug, name: storeDisplayName } as any,
      storeName: storeDisplayName,
      orderNumber: demoOrderNumber,
      totalCUP: finalCartCUP,
      totalMLC: finalCartMLC,
      paymentMethod,
      deliveryMethod,
      kind: 'order',
    });
    setIsWhatsAppModalOpen(false);
    if (result.handledAsDemo) {
      toast.success("Simulador WhatsApp Demo activado", {
        description: `Pedido demostrativo #${demoOrderNumber} enviado al número ficticio ${storeWhatsApp.displayPhone || '+53 5234 5678'}.`,
      });
    } else {
      toast.success("¡Abriendo WhatsApp!", {
        description: `Enviando resumen del pedido a ${storeDisplayName} (${storeWhatsApp.displayPhone}).`,
      });
    }
  };

  const handleCopyWhatsAppMessage = () => {
    const customerData: WhatsAppOrderCustomerData = {
      customerName: customerName.trim() || undefined,
      customerPhone: customerPhone.trim() || undefined,
      customerAddress: customerAddress.trim() || undefined,
      deliveryMethod,
      paymentMethod,
      customerNotes: customerNotes.trim() || undefined,
      subtotalCUP: totalCUP,
      subtotalMLC: totalMLC,
      couponCode: appliedCoupon?.code || null,
      discountCUP: couponDiscountCUP,
      discountMLC: couponDiscountMLC,
      loyaltyPointsUsed: appliedLoyaltyPoints,
      loyaltyDiscountCUP,
      paymentCurrency: conversionResult.isConverted ? conversionResult.paymentCurrency : undefined,
      convertedTotal: conversionResult.isConverted ? conversionResult.convertedTotal : undefined,
      appliedExchangeRate: conversionResult.isConverted ? conversionResult.appliedExchangeRate : undefined,
    };

    const message = generateCartWhatsAppSummary({
      storeName: storeDisplayName,
      items,
      totalCUP: finalCartCUP,
      totalMLC: finalCartMLC,
      customerData,
    });

    navigator.clipboard.writeText(message).then(() => {
      setIsCopied(true);
      toast.success("¡Resumen de compra copiado al portapapeles!", {
        description: "Puedes pegarlo directamente en el chat de WhatsApp de la tienda.",
      });
      setTimeout(() => setIsCopied(false), 3000);
    }).catch(() => {
      toast.error("No se pudo copiar automáticamente al portapapeles.");
    });
  };

  if (settingsLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    );
  }

  const s = settings || {
    logo: store?.settings?.logo || '',
    name: store?.name || 'Tienda',
    description: '',
    whatsappNumber: '',
    phone: '',
  };

  const storeDisplayName = s.name || store?.name || 'la Tienda';
  const catalogPath = store?.slug ? `/store/${store.slug}` : '/';

  if (items.length === 0 || count === 0) {
    return (
      <div className="min-h-screen w-full max-w-full overflow-x-clip bg-background flex flex-col text-foreground">
        <header className="sticky top-0 z-50 w-full max-w-full border-b bg-background/80 backdrop-blur-md">
          <div className="w-full max-w-5xl flex h-16 sm:h-20 items-center justify-between gap-2 px-3 sm:px-6 mx-auto">
            {store ? (
              <Link to={catalogPath} className="flex items-center gap-2.5 sm:gap-3 group min-w-0 flex-1">
                {s.logo ? (
                  <div className="h-10 w-10 sm:h-14 sm:w-14 aspect-square rounded-xl sm:rounded-2xl border border-border bg-card p-1 shadow-sm group-hover:scale-105 transition-transform shrink-0 flex items-center justify-center overflow-hidden">
                    <img 
                      src={getProxyImageUrl(s.logo)} 
                      alt={storeDisplayName} 
                      className="h-full w-full object-contain" 
                      referrerPolicy="no-referrer" 
                    />
                  </div>
                ) : (
                  <div className="h-10 w-10 sm:h-14 sm:w-14 aspect-square rounded-xl sm:rounded-2xl bg-white border border-amber-500/40 shadow-sm p-0.5 flex items-center justify-center overflow-hidden shrink-0 group-hover:scale-105 transition-transform">
                    <img 
                      src="/assets/aistudio/logo_PaTi_7fc268d3.png" 
                      alt={storeDisplayName} 
                      className="h-full w-full object-contain" 
                    />
                  </div>
                )}
                <div className="flex flex-col min-w-0">
                  <span className="text-xs sm:text-sm font-black uppercase tracking-tight group-hover:text-primary transition-colors truncate"><BrandInlineText text={storeDisplayName} /></span>
                  <span className="text-[9px] text-muted-foreground uppercase font-bold flex items-center gap-1 truncate">
                    <Store className="h-2.5 w-2.5 text-amber-500 shrink-0" />
                    <span className="truncate">Tienda en Plaza <span className="normal-case">PaTí</span></span>
                  </span>
                </div>
              </Link>
            ) : (
              <div className="min-w-0 flex-1">
                <PlatformLogo variant="default" size="sm" to="/plaza" />
              </div>
            )}
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <div className="hidden sm:block">
                <VpnStatusButton variant="header" />
              </div>
              <div className="hidden md:flex items-center gap-2">
                <PWAInstallButton variant="header" />
                <ShepherdTourButton tourType="cart" variant="header" label="Guía" />
              </div>
              <ThemeToggle />
            </div>
          </div>
        </header>

        <div className="flex-1 w-full py-16 sm:py-20 px-3 sm:px-6 max-w-2xl mx-auto text-center flex flex-col items-center justify-center">
          <div className="relative group mb-8">
            <div className="absolute -inset-4 rounded-full bg-gradient-to-r from-amber-400/30 via-yellow-500/20 to-amber-600/30 opacity-70 blur-xl group-hover:opacity-100 transition duration-500 animate-pulse" />
            <div className="relative h-36 w-36 sm:h-44 sm:w-44 rounded-full shadow-2xl border-4 border-amber-400/70 flex items-center justify-center bg-card p-2 group-hover:scale-105 transition-transform duration-300">
              <PaTiCartMedallion className="h-full w-full" />
            </div>
          </div>
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-black uppercase tracking-widest mb-3">
            <PaTiCartMedallion className="h-4 w-4" />
            {store ? <>Carrito de <BrandInlineText text={storeDisplayName} /></> : <>Carrito Oficial <span className="normal-case">PaTí</span></>}
          </div>
          <h1 className="text-3xl sm:text-5xl font-black text-foreground mb-4 tracking-tighter">
            {store ? `El carrito de ${storeDisplayName} está vacío` : 'Tu carrito está vacío'}
          </h1>
          <p className="text-muted-foreground mb-10 text-base sm:text-lg font-medium">
            {store 
              ? `Aún no has añadido productos de ${storeDisplayName}. ¡Explora su catálogo y descubre todas sus ofertas!`
              : 'Parece que aún no has añadido nada a tu carrito. ¡Explora las tiendas locales de la plataforma!'}
          </p>
          <Button 
            size="lg" 
            className="font-black px-10 h-14 rounded-2xl shadow-xl shadow-primary/20 active:scale-95 transition-all"
            render={<Link to={catalogPath} />}
            nativeButton={false}
          >
            {store ? `Explorar Catálogo de ${storeDisplayName}` : 'Explorar Tiendas'}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-background flex flex-col text-foreground">
      <header className="sticky top-0 z-50 w-full max-w-full border-b bg-background/80 backdrop-blur-md">
        <div className="w-full max-w-5xl flex h-16 sm:h-20 items-center justify-between gap-2 px-3 sm:px-6 mx-auto">
          {store ? (
            <Link to={catalogPath} className="flex items-center gap-2.5 sm:gap-3 group min-w-0 flex-1">
              {s.logo ? (
                <div className="h-10 w-10 sm:h-14 sm:w-14 aspect-square rounded-xl sm:rounded-2xl border border-border bg-card p-1 shadow-sm group-hover:scale-105 transition-transform shrink-0 flex items-center justify-center overflow-hidden">
                  <img 
                    src={getProxyImageUrl(s.logo)} 
                    alt={storeDisplayName} 
                    className="h-full w-full object-contain" 
                    referrerPolicy="no-referrer" 
                  />
                </div>
              ) : (
                <div className="h-10 w-10 sm:h-14 sm:w-14 aspect-square rounded-xl sm:rounded-2xl bg-white border border-amber-500/40 shadow-sm p-0.5 flex items-center justify-center overflow-hidden shrink-0 group-hover:scale-105 transition-transform">
                  <img 
                    src="/assets/aistudio/logo_PaTi_7fc268d3.png" 
                    alt={storeDisplayName} 
                    className="h-full w-full object-contain" 
                  />
                </div>
              )}
              <div className="flex flex-col min-w-0">
                <span className="text-xs sm:text-sm font-black uppercase tracking-tight group-hover:text-primary transition-colors truncate"><BrandInlineText text={storeDisplayName} /></span>
                <span className="text-[9px] text-muted-foreground uppercase font-bold flex items-center gap-1 truncate">
                  <Store className="h-2.5 w-2.5 text-amber-500 shrink-0" />
                  <span className="truncate">Tienda en Plaza <span className="normal-case">PaTí</span></span>
                </span>
              </div>
            </Link>
          ) : (
            <div className="min-w-0 flex-1">
              <PlatformLogo variant="default" size="sm" to="/plaza" />
            </div>
          )}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <div className="hidden sm:block">
              <VpnStatusButton variant="header" />
            </div>
            <div className="hidden md:flex items-center gap-2">
              <PWAInstallButton variant="header" />
              <ShepherdTourButton tourType="cart" variant="header" label="Guía de Carrito" onAction={handleCartTourAction} />
            </div>
            <ThemeToggle />
            <Button 
              variant="outline" 
              size="sm"
              className="rounded-xl sm:rounded-2xl font-bold text-foreground border-border hover:bg-muted px-2.5 sm:px-4 h-9 sm:h-10 gap-1.5 shadow-xs transition-all active:scale-95 shrink-0 whitespace-nowrap"
              render={<Link to={catalogPath} />}
              nativeButton={false}
            >
              <ArrowLeft className="h-4 w-4 text-amber-500 shrink-0" />
              <span className="hidden sm:inline max-w-[140px] truncate">Volver a {storeDisplayName}</span>
              <span className="sm:hidden text-xs">Volver</span>
            </Button>
          </div>
        </div>
      </header>

      {isOffline && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2.5 text-center flex items-center justify-between gap-2 text-amber-800 dark:text-amber-300 text-xs font-bold transition-all max-w-5xl mx-auto w-full">
          <div className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>Modo sin conexión: Tu carrito permanece guardado de forma segura y se enviará automáticamente al volver la conexión.</span>
          </div>
          <Badge variant="outline" className="text-[10px] font-black uppercase bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40">
            Guardado Local
          </Badge>
        </div>
      )}

      {pendingOrdersCount > 0 && (
        <div className="bg-emerald-500/15 border-b border-emerald-500/30 px-4 py-2.5 text-center flex flex-col sm:flex-row items-center justify-between gap-3 text-emerald-800 dark:text-emerald-300 text-xs font-bold transition-all max-w-5xl mx-auto w-full">
          <div className="flex items-center gap-2 text-left">
            <Cloud className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 animate-pulse" />
            <span>
              Tienes <strong className="underline font-black">{pendingOrdersCount} pedido(s) pendientes de envío</strong>. Se enviarán al negocio automáticamente al detectar conexión.
            </span>
          </div>
          <Button
            size="sm"
            onClick={handleManualSync}
            disabled={isSyncingOrders || isOffline}
            className="h-8 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs uppercase px-4 shrink-0 shadow-sm"
          >
            <RefreshCw className={cn("h-3.5 w-3.5 mr-1.5", isSyncingOrders && "animate-spin")} />
            {isSyncingOrders ? 'Sincronizando...' : isOffline ? 'Esperando conexión...' : 'Sincronizar pedidos'}
          </Button>
        </div>
      )}

      <main className="flex-1 w-full max-w-5xl py-6 sm:py-10 px-3 sm:px-6 mx-auto">
          <div className="flex flex-col items-center justify-center text-center gap-3 mb-6 sm:mb-10 px-2 focus:outline-none">
            <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-card text-foreground border border-amber-400/40 shadow-sm hover:border-amber-400/80 transition-colors">
              <PaTiCartMedallion className="h-6 w-6" />
              {s.logo && (
                <div className="h-6 w-6 aspect-square rounded-full border border-border shrink-0 flex items-center justify-center overflow-hidden bg-card p-0.5">
                  <img 
                    src={getProxyImageUrl(s.logo)} 
                    alt={storeDisplayName} 
                    className="h-full w-full object-contain" 
                    referrerPolicy="no-referrer" 
                  />
                </div>
              )}
              <span className="text-xs font-black uppercase tracking-wider text-foreground">
                {store ? <>Carrito de <BrandInlineText text={storeDisplayName} /></> : <>Carrito Oficial <span className="normal-case">PaTí</span></>}
              </span>
              <span className="text-[10px] text-amber-600 dark:text-amber-400 font-extrabold hidden sm:inline">• Plaza PaTí</span>
            </div>
            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-black text-foreground tracking-tight leading-tight w-full break-words">
              {store ? `Tu Carrito en ${storeDisplayName}` : 'Tu Carrito de Compras'}
            </h1>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 w-full">
              <Badge className="px-4 sm:px-6 py-2 rounded-full text-xs sm:text-sm font-black bg-primary/10 text-primary border-none whitespace-nowrap shadow-sm min-w-0 justify-center">
                {count} {count === 1 ? 'artículo' : 'artículos'}
              </Badge>
              <Button 
                variant="outline" 
                size="sm" 
                className="text-[11px] sm:text-xs font-black text-muted-foreground hover:text-destructive hover:bg-destructive/5 border-dashed border-muted-foreground/40 gap-2 uppercase tracking-widest px-6 h-10 sm:h-11 rounded-2xl transition-all active:scale-95 bg-card/50 w-full sm:w-auto"
                onClick={() => setIsClearModalOpen(true)}
              >
                <Trash2 className="h-4 w-4" /> Vaciar Carrito
              </Button>
            </div>
          </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
          <div id="tour-cart-items-container" className="xl:col-span-2 space-y-6">
            {items.map((item) => {
              const liveProduct = liveProductsMap[item.productId];
              const currentStock = liveProduct ? liveProduct.stock : undefined;
              const unitsRequested = item.quantity * (item.packagingQuantity || 1);
              const isOutOfStock = currentStock !== undefined && currentStock <= 0;
              const isLowStock = currentStock !== undefined && currentStock > 0 && currentStock <= 5;
              const exceedsStock = currentStock !== undefined && currentStock > 0 && unitsRequested > currentStock;

              return (
                <Card key={`${item.productId}-${item.optionId}`} className={cn(
                  "overflow-hidden border-2 transition-all duration-300 rounded-3xl shadow-sm hover:shadow-md",
                  isOutOfStock ? "bg-rose-500/5 border-rose-500/30" :
                  exceedsStock ? "bg-orange-500/5 border-orange-500/30" :
                  isLowStock ? "bg-amber-500/5 border-amber-500/30 ring-1 ring-amber-500/20" :
                  "bg-card border-border"
                )}>
                  <CardContent className="p-6 flex flex-col sm:flex-row gap-6">
                    <div className="h-24 w-24 rounded-2xl bg-muted overflow-hidden flex-shrink-0 border border-border relative">
                      <OptimizedImage 
                        src={item.image} 
                        alt={item.name}
                        width={200}
                        fallbackSeed={item.productId}
                        className="h-full w-full object-cover"
                      />
                      {isOutOfStock && (
                        <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-[1px] flex items-center justify-center p-1 text-center z-20">
                          <span className="text-[9px] font-black uppercase text-rose-400 tracking-wider">Agotado</span>
                        </div>
                      )}
                    </div>
                    <div className="flex-1 flex flex-col justify-between">
                      <div className="flex justify-between items-start">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-black text-lg text-foreground leading-tight">{item.name}</h3>
                            {currentStock !== undefined && (
                              <Badge className={cn(
                                "font-black text-[9px] uppercase tracking-wider px-2 py-0.5 rounded-full border flex items-center gap-1",
                                isOutOfStock ? "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30" :
                                isLowStock ? "bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-500/40 animate-pulse" :
                                "bg-emerald-500/10 text-emerald-600 border-emerald-500/20"
                              )}>
                                <span className={cn("h-1.5 w-1.5 rounded-full", isOutOfStock ? "bg-rose-500" : isLowStock ? "bg-amber-500" : "bg-emerald-500")} />
                                {isOutOfStock ? "Agotado" : isLowStock ? `¡Por Agotarse! (${currentStock} u.)` : `Stock: ${currentStock} u.`}
                              </Badge>
                            )}
                          </div>
                          {item.packagingName ? (
                            <Badge variant="secondary" className="mt-1 bg-primary/10 text-primary border-none font-bold text-[10px] uppercase tracking-widest">
                              {cleanPackagingName(item.packagingName)}
                            </Badge>
                          ) : (
                            <p className="text-xs font-bold text-muted-foreground uppercase tracking-widest mt-1">Unidad Individual</p>
                          )}

                          {/* REAL-TIME INVENTORY ALERT BANNERS */}
                          {isOutOfStock && (
                            <div className="mt-3 bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 p-2.5 rounded-xl flex items-center gap-2 text-[11px] font-black uppercase tracking-wider">
                              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 animate-bounce" />
                              <span>🚨 ¡AGOTADO! Este artículo ya no tiene existencias disponibles en la tienda.</span>
                            </div>
                          )}

                          {isLowStock && !isOutOfStock && (
                            <div className="mt-3 bg-amber-500/15 border border-amber-500/40 text-amber-900 dark:text-amber-200 p-2.5 rounded-xl flex items-center gap-2 text-[11px] font-black uppercase tracking-wider animate-pulse shadow-sm">
                              <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
                              <span>⚡ ¡Pocas unidades! Quedan solo {currentStock} en tienda.</span>
                            </div>
                          )}

                          {exceedsStock && (
                            <div className="mt-3 bg-orange-500/15 border border-orange-500/30 text-orange-900 dark:text-orange-200 p-2.5 rounded-xl flex items-center gap-2 text-[11px] font-black uppercase tracking-wider">
                              <AlertTriangle className="h-4 w-4 text-orange-500 shrink-0" />
                              <span>⚠️ Pides {unitsRequested} unidades, pero solo quedan {currentStock} disponibles. Ajusta la cantidad.</span>
                            </div>
                          )}
                        </div>
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-10 w-10 rounded-xl text-muted-foreground hover:text-destructive hover:bg-destructive/5 shrink-0"
                          onClick={() => removeFromCart(item.productId, item.optionId)}
                        >
                          <Trash2 className="h-5 w-5" />
                        </Button>
                      </div>
                      <div className="flex flex-wrap justify-between items-center gap-3 mt-4">
                        <div className="flex flex-col">
                          <div className="flex items-baseline gap-2 flex-wrap">
                            <span className="text-xl font-black text-foreground">
                              {roundToExactCurrency(item.price * (item.packagingQuantity || 1) * item.quantity).toLocaleString()} <span className="text-xs uppercase">{item.currency}</span>
                            </span>
                            {item.originalPrice && item.price < item.originalPrice && (
                              <span className="text-xs font-bold text-muted-foreground/80 line-through">
                                ${roundToExactCurrency(item.originalPrice * (item.packagingQuantity || 1) * item.quantity).toLocaleString()} {item.currency}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-col mt-0.5">
                            <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">
                              {item.quantity} {cleanPackagingName(item.packagingName) || 'unid.'} x ${roundToExactCurrency(item.price * (item.packagingQuantity || 1)).toLocaleString()} {item.currency}
                            </span>
                            <div className="flex items-center gap-2 flex-wrap mt-0.5">
                              <span className="text-[10px] font-black text-indigo-500 italic">
                                (${roundToExactCurrency(item.price).toLocaleString()} {item.currency} por unidad individual física)
                              </span>
                              {item.originalPrice && item.price < item.originalPrice && (
                                <span className="text-[10px] font-bold text-muted-foreground/80 line-through">
                                  ${roundToExactCurrency(item.originalPrice).toLocaleString()} {item.currency} p/u original
                                </span>
                              )}
                            </div>
                            {item.originalPrice && item.price < item.originalPrice && (() => {
                              const totalUnitsLine = (item.packagingQuantity || 1) * item.quantity;
                              const unitDrop = roundToExactCurrency(item.originalPrice - item.price);
                              const totalDrop = roundToExactCurrency(unitDrop * totalUnitsLine);
                              return (
                                <span className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-lg w-fit mt-1 flex items-center gap-1">
                                  <TrendingDown className="h-3 w-3" />
                                  Mayoreo: -${unitDrop.toLocaleString()} p/u en {totalUnitsLine.toLocaleString()} u. · Ahorras ${totalDrop.toLocaleString()} {item.currency}
                                </span>
                              );
                            })()}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 bg-muted rounded-2xl p-1.5 border border-border">
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            className="h-8 w-8 rounded-xl bg-card shadow-sm hover:bg-primary hover:text-white transition-all"
                            onClick={() => updateQuantity(item.productId, item.quantity - 1, item.optionId)}
                          >
                            <Minus className="h-4 w-4" />
                          </Button>
                          <CartItemQuantityInput item={item} updateQuantity={updateQuantity} />
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            className="h-8 w-8 rounded-xl bg-card shadow-sm hover:bg-primary hover:text-white transition-all"
                            onClick={() => {
                              if (currentStock !== undefined && (item.quantity + 1) * (item.packagingQuantity || 1) > currentStock) {
                                toast.warning(`No puedes añadir más unidades, solo quedan ${currentStock} en el inventario.`);
                                return;
                              }
                              updateQuantity(item.productId, item.quantity + 1, item.optionId);
                            }}
                          >
                            <Plus className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}

            {/* Cross-sell: Los que llevan esto también llevan... */}
            {(() => {
              const allStoreProducts = Object.values(liveProductsMap);
              const cartProductsList = items.map((it) => liveProductsMap[it.productId]).filter(Boolean);
              const alsoBought = getAlsoBoughtProducts(cartProductsList, allStoreProducts, store, 4);
              if (alsoBought.length === 0) return null;
              return (
                <div className="pt-4 border-t border-border/60">
                  <div className="flex items-center gap-2 mb-3">
                    <Sparkles className="h-4 w-4 text-amber-500" />
                    <h3 className="font-black text-sm uppercase tracking-wider text-foreground">
                      Quienes llevan esto también llevan...
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {alsoBought.map((rec) => (
                      <Card key={rec.id} className="rounded-2xl border border-border bg-card/80 p-3 flex items-center gap-3 shadow-xs">
                        <Link to={`/store/${store?.slug || currentStoreId}/product/${rec.id}`} className="h-14 w-14 rounded-xl overflow-hidden bg-muted shrink-0 border border-border">
                          <OptimizedImage src={rec.image || rec.imageUrl || ''} alt={rec.name} width={120} fallbackSeed={rec.id} className="h-full w-full object-cover" />
                        </Link>
                        <div className="flex-1 min-w-0">
                          <Link to={`/store/${store?.slug || currentStoreId}/product/${rec.id}`} className="font-bold text-xs text-foreground hover:text-primary line-clamp-1">
                            {rec.name}
                          </Link>
                          <p className="text-xs font-black text-emerald-600 dark:text-emerald-400">
                            ${rec.price.toLocaleString()} {rec.currency || 'CUP'}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="h-8 rounded-xl text-[11px] font-black shrink-0"
                          onClick={() => {
                            addToCart(rec, undefined, 1);
                            toast.success(`Añadido: ${rec.name}`);
                          }}
                        >
                          <Plus className="h-3.5 w-3.5 mr-1" /> Añadir
                        </Button>
                      </Card>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>

          <div className="xl:col-span-1 w-full">
            <Card id="tour-cart-summary-card" className="sticky top-28 border-none bg-card rounded-[2.5rem] shadow-xl shadow-primary/5 overflow-hidden">
              <div className="bg-primary p-6 text-primary-foreground flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest opacity-80 block mb-1">
                    Resumen del Carrito
                  </span>
                  <h2 className="text-2xl font-black tracking-tighter">Tu Pedido</h2>
                  <p className="opacity-85 text-xs font-medium">{storeDisplayName}</p>
                </div>
                <div className="flex items-center gap-2.5">
                  {s.logo && (
                    <div className="h-11 w-11 aspect-square rounded-2xl bg-white/15 p-1 border border-white/25 shadow-sm shrink-0 flex items-center justify-center overflow-hidden" title={storeDisplayName}>
                      <img 
                        src={getProxyImageUrl(s.logo)} 
                        alt={storeDisplayName} 
                        className="h-full w-full object-contain" 
                        referrerPolicy="no-referrer" 
                      />
                    </div>
                  )}
                  <div className="h-11 w-11 aspect-square rounded-2xl bg-white/15 p-1.5 border border-white/25 shadow-sm shrink-0 flex items-center justify-center overflow-hidden" title="Carrito PaTí">
                    <PaTiCartMedallion className="h-full w-full" />
                  </div>
                </div>
              </div>
              <CardContent className="p-6 sm:p-8">
                <div className="space-y-5">
                  {/* Subtotal original si hay descuentos */}
                  {(couponDiscountCUP > 0 || couponDiscountMLC > 0 || loyaltyDiscountCUP > 0) && (
                    <div className="space-y-1 pb-3 border-b border-dashed border-border text-xs">
                      {totalCUP > 0 && (
                        <div className="flex justify-between text-muted-foreground font-bold">
                          <span>Subtotal CUP</span>
                          <span>${totalCUP.toLocaleString()} CUP</span>
                        </div>
                      )}
                      {totalMLC > 0 && (
                        <div className="flex justify-between text-muted-foreground font-bold">
                          <span>Subtotal MLC</span>
                          <span>${totalMLC.toLocaleString()} MLC</span>
                        </div>
                      )}
                      {appliedCoupon && (couponDiscountCUP > 0 || couponDiscountMLC > 0) && (
                        <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-black">
                          <span>Cupón ({appliedCoupon.code})</span>
                          <span>
                            {couponDiscountCUP > 0 ? `-$${couponDiscountCUP.toLocaleString()} CUP ` : ''}
                            {couponDiscountMLC > 0 ? `-$${couponDiscountMLC.toLocaleString()} MLC` : ''}
                          </span>
                        </div>
                      )}
                      {loyaltyDiscountCUP > 0 && (
                        <div className="flex justify-between text-amber-600 dark:text-amber-400 font-black">
                          <span>Puntos PaTí ({appliedLoyaltyPoints} pts)</span>
                          <span>-${loyaltyDiscountCUP.toLocaleString()} CUP</span>
                        </div>
                      )}
                    </div>
                  )}

                  {finalCartCUP > 0 && (
                    <div className="flex justify-between items-end">
                      <span className="text-muted-foreground font-bold uppercase text-[10px] tracking-widest">Total en CUP</span>
                      <span className="font-black text-2xl text-foreground">{finalCartCUP.toLocaleString()} <span className="text-xs">CUP</span></span>
                    </div>
                  )}
                  {finalCartMLC > 0 && (
                    <div className="flex justify-between items-end">
                      <span className="text-muted-foreground font-bold uppercase text-[10px] tracking-widest">Total en MLC</span>
                      <span className="font-black text-2xl text-foreground">{finalCartMLC.toLocaleString()} <span className="text-xs">MLC</span></span>
                    </div>
                  )}

                  {/* Cupón de descuento de la tienda */}
                  <div className="p-3.5 rounded-2xl bg-muted/40 border border-border/70 space-y-2">
                    <Label className="text-[10px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <Ticket className="h-3.5 w-3.5 text-primary" /> Cupón de Tienda
                    </Label>
                    {appliedCoupon ? (
                      <div className="flex items-center justify-between bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs">
                        <span className="font-black text-emerald-700 dark:text-emerald-300">{appliedCoupon.code}</span>
                        <button type="button" onClick={handleRemoveCartCoupon} className="text-rose-500 hover:text-rose-600" title="Quitar cupón">
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <Input
                          value={couponInput}
                          onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                          placeholder="Ej. BIENVENIDA10"
                          className="h-9 text-xs font-bold uppercase rounded-xl"
                        />
                        <Button type="button" size="sm" onClick={handleApplyCartCoupon} className="h-9 rounded-xl text-xs font-black px-3 shrink-0">
                          Aplicar
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Canje de Puntos PaTí */}
                  {loyaltyBalance > 0 && maxLoyaltyRedemption.maxPoints > 0 && (
                    <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="text-xs font-black text-amber-800 dark:text-amber-300 flex items-center gap-1">
                            <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                            Tienes {loyaltyBalance} puntos en {storeDisplayName}
                          </span>
                          <p className="text-[10px] text-amber-700 dark:text-amber-400">
                            Canjea {maxLoyaltyRedemption.maxPoints} pts = -${maxLoyaltyRedemption.discountCUP.toLocaleString()} CUP (1 pt = ${maxLoyaltyRedemption.cupValuePerPoint.toLocaleString()} CUP)
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant={useLoyaltyPoints ? 'default' : 'outline'}
                          onClick={handleToggleLoyalty}
                          className="h-8 rounded-xl text-[11px] font-black shrink-0"
                        >
                          {useLoyaltyPoints ? 'Canjeado ✓' : 'Usar Puntos'}
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Opción Global de Conversión de Pago de la Tienda */}
                  <div className="p-3.5 rounded-2xl bg-indigo-500/5 border border-indigo-500/20 space-y-2">
                    <Label htmlFor="cart-payment-currency" className="text-[10px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                      <Coins className="h-3.5 w-3.5" /> Moneda de Pago Preferida (Tasa Tienda)
                    </Label>
                    <select
                      id="cart-payment-currency"
                      value={preferredCurrency}
                      onChange={(e) => handleSelectPreferredCurrency(e.target.value as Currency | 'NATIVE')}
                      className="w-full h-9 px-3 rounded-xl border border-input bg-background text-xs font-bold focus:ring-2 focus:ring-primary outline-none"
                    >
                      <option value="NATIVE">Moneda original de cada producto</option>
                      {currencyOptions.map((opt) => (
                        <option key={opt.currency} value={opt.currency}>
                          Pagar todo en {opt.currency} {opt.currency !== 'CUP' ? `(1 ${opt.currency} = ${opt.rateToCUP} CUP)` : ''}
                        </option>
                      ))}
                    </select>
                    {conversionResult.isConverted && conversionResult.convertedTotal > 0 && (
                      <div className="pt-1 flex items-center justify-between text-xs font-black text-indigo-700 dark:text-indigo-300">
                        <span>Total convertido a pagar:</span>
                        <span className="text-sm">${conversionResult.convertedTotal.toLocaleString()} {conversionResult.paymentCurrency}</span>
                      </div>
                    )}
                  </div>

                  {estimatedPointsEarned > 0 && (
                    <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400 text-center">
                      🌟 Ganarás +{estimatedPointsEarned} puntos PaTí al confirmar este pedido (1 pt = ${maxLoyaltyRedemption.cupValuePerPoint.toLocaleString()} CUP en {storeDisplayName})
                    </p>
                  )}
                  
                  <div className="pt-4 space-y-3">
                    {isStoreUnavailableForPublic && (
                      <div className="bg-amber-500/15 border border-amber-500/35 p-4 rounded-2xl mb-3 shadow-sm">
                        <p className="text-xs text-amber-800 dark:text-amber-300 font-black leading-relaxed flex items-center gap-2">
                          <Lock className="h-4 w-4 shrink-0 text-amber-600" />
                          <span>
                            {storeLaunchState === 'draft'
                              ? 'Esta tienda está en preparación y aún no ha salido al mercado público.'
                              : 'Esta tienda está pausada o suspendida temporalmente y no acepta pedidos públicos.'}
                          </span>
                        </p>
                      </div>
                    )}

                    {hasInventoryErrors && (
                      <div className="bg-rose-500/15 border border-rose-500/30 p-4 rounded-2xl mb-4 shadow-sm">
                        <p className="text-xs text-rose-700 dark:text-rose-300 font-black leading-relaxed flex items-center gap-2">
                          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 animate-bounce" />
                          <span>Tienes productos agotados o que superan el inventario disponible. Por favor ajusta las cantidades antes de continuar.</span>
                        </p>
                      </div>
                    )}

                    {storeWhatsApp.hasWhatsApp ? (
                      <>
                        <div className="bg-emerald-500/10 border border-emerald-500/20 p-3.5 rounded-2xl mb-2">
                          <p className="text-[11px] text-emerald-800 dark:text-emerald-300 font-bold leading-relaxed flex items-center gap-1.5">
                            <MessageCircle className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                            <span>Envía tu pedido directo al WhatsApp de {storeDisplayName} para coordinar pago y entrega al instante.</span>
                          </p>
                        </div>

                        {/* Botón Principal: WhatsApp */}
                        <Button 
                          id="tour-cart-whatsapp-btn"
                          type="button"
                          onClick={handleInitiateWhatsAppOrder}
                          disabled={hasInventoryErrors || items.length === 0 || isStoreUnavailableForPublic}
                          className="w-full min-h-14 h-auto py-3 px-4 whitespace-normal text-center leading-tight bg-[#25D366] hover:bg-[#20BD5A] text-white font-black text-sm sm:text-base rounded-2xl shadow-xl shadow-[#25D366]/25 hover:shadow-2xl hover:shadow-[#25D366]/35 active:scale-95 transition-all flex items-center justify-center gap-2.5 cursor-pointer"
                        >
                          <MessageCircle className="h-5 w-5 fill-white text-white shrink-0" />
                          <span>Pedir Directo por WhatsApp</span>
                        </Button>

                        {/* Botón Secundario: Cerrar pedido en plataforma */}
                        <Button 
                          id="tour-cart-checkout-btn"
                          variant="outline"
                          className="w-full min-h-12 h-auto py-2.5 px-4 whitespace-normal text-center leading-tight text-xs font-black rounded-2xl border border-border hover:bg-muted/80 active:scale-95 transition-all cursor-pointer"
                          disabled={hasInventoryErrors || isStoreUnavailableForPublic}
                          nativeButton={false}
                          render={<Link to={(hasInventoryErrors || isStoreUnavailableForPublic) ? '#' : `/Checkout?storeId=${currentStoreId || ''}`} onClick={(e) => {
                            if (isStoreUnavailableForPublic) {
                              e.preventDefault();
                              toast.error("Esta tienda aún no acepta pedidos públicos.");
                            } else if (hasInventoryErrors) {
                              e.preventDefault();
                              toast.error("No puedes continuar con productos agotados o sin suficiente inventario.");
                            }
                          }} />}
                        >
                          Cerrar Pedido en la Plataforma
                        </Button>
                      </>
                    ) : settingsLoading ? (
                      <>
                        <div className="bg-muted/50 border border-border p-3.5 rounded-2xl mb-2">
                          <p className="text-[11px] text-muted-foreground font-bold leading-relaxed flex items-center gap-2">
                            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0 text-primary" />
                            <span>Verificando canal de WhatsApp de {storeDisplayName}...</span>
                          </p>
                        </div>

                        <Button
                          id="tour-cart-whatsapp-btn"
                          type="button"
                          disabled
                          className="w-full min-h-14 h-auto py-3 px-4 whitespace-normal text-center leading-tight bg-muted text-muted-foreground font-black text-sm rounded-2xl flex items-center justify-center gap-2.5 cursor-wait"
                        >
                          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                          <span>Cargando opción de WhatsApp...</span>
                        </Button>

                        <Button 
                          id="tour-cart-checkout-btn"
                          variant="outline"
                          className="w-full min-h-12 h-auto py-2.5 px-4 whitespace-normal text-center leading-tight text-xs font-black rounded-2xl border border-border hover:bg-muted/80 active:scale-95 transition-all cursor-pointer"
                          disabled={hasInventoryErrors || isStoreUnavailableForPublic}
                          nativeButton={false}
                          render={<Link to={(hasInventoryErrors || isStoreUnavailableForPublic) ? '#' : `/Checkout?storeId=${currentStoreId || ''}`} onClick={(e) => {
                            if (isStoreUnavailableForPublic) {
                              e.preventDefault();
                              toast.error("Esta tienda aún no acepta pedidos públicos.");
                            } else if (hasInventoryErrors) {
                              e.preventDefault();
                              toast.error("No puedes continuar con productos agotados o sin suficiente inventario.");
                            }
                          }} />}
                        >
                          Cerrar Pedido en la Plataforma
                        </Button>
                      </>
                    ) : (
                      <>
                        <div className="bg-primary/10 border border-primary/20 p-3.5 rounded-2xl mb-2">
                          <p className="text-[11px] text-foreground font-bold leading-relaxed flex items-center gap-1.5">
                            <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-primary" />
                            <span>La tienda aún no configuró su WhatsApp. Puedes enviar y confirmar tu pedido directamente en la plataforma.</span>
                          </p>
                        </div>

                        {/* Botón Principal: Enviar a cerrar en la plataforma */}
                        <Button 
                          id="tour-cart-checkout-btn"
                          disabled={hasInventoryErrors || items.length === 0 || isStoreUnavailableForPublic}
                          className="w-full min-h-14 h-auto py-3 px-4 whitespace-normal text-center leading-tight bg-primary hover:bg-primary/90 text-primary-foreground font-black text-sm sm:text-base rounded-2xl shadow-xl shadow-primary/25 active:scale-95 transition-all flex items-center justify-center gap-2.5 cursor-pointer"
                          nativeButton={false}
                          render={<Link to={(hasInventoryErrors || isStoreUnavailableForPublic) ? '#' : `/Checkout?storeId=${currentStoreId || ''}`} onClick={(e) => {
                            if (isStoreUnavailableForPublic) {
                              e.preventDefault();
                              toast.error("Esta tienda aún no acepta pedidos públicos.");
                            } else if (hasInventoryErrors) {
                              e.preventDefault();
                              toast.error("No puedes continuar con productos agotados o sin suficiente inventario.");
                            }
                          }} />}
                        >
                          <ShoppingBag className="h-5 w-5 shrink-0" />
                          <span>Enviar a Cerrar Pedido en la Plataforma</span>
                        </Button>
                      </>
                    )}

                    <p className="text-center text-[10px] text-muted-foreground mt-4 font-bold uppercase tracking-widest">
                      Compra Segura • <BrandInlineText text={storeDisplayName} />
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>

      {/* WhatsApp Order Modal Dialog */}
      <Dialog open={isWhatsAppModalOpen} onOpenChange={setIsWhatsAppModalOpen}>
        <DialogContent className="rounded-3xl p-4 sm:p-6 max-w-lg max-h-[90dvh] overflow-y-auto overflow-x-hidden">
          <DialogHeader className="pr-8">
            <div className="flex items-center gap-3 mb-2 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[#25D366]/15 border border-[#25D366]/30 flex items-center justify-center text-[#25D366] shrink-0">
                <MessageCircle className="h-6 w-6 fill-current" />
              </div>
              <div className="min-w-0 flex-1">
                <DialogTitle className="text-lg sm:text-xl font-black text-foreground break-words">
                  Enviar Pedido a WhatsApp
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground break-words">
                  Tienda: <strong className="text-foreground">{storeDisplayName}</strong> • {storeWhatsApp.displayPhone || 'WhatsApp'}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Quick summary banner */}
            <div className="bg-muted/60 p-3.5 rounded-2xl border border-border text-xs space-y-1">
              <div className="flex justify-between font-bold">
                <span className="text-muted-foreground">Artículos en pedido:</span>
                <span>{items.length} {items.length === 1 ? 'producto' : 'productos'}</span>
              </div>
              {finalCartCUP > 0 && (
                <div className="flex justify-between font-black text-foreground">
                  <span>Total en CUP:</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-extrabold text-sm">${finalCartCUP.toLocaleString()} CUP</span>
                </div>
              )}
              {finalCartMLC > 0 && (
                <div className="flex justify-between font-black text-foreground">
                  <span>Total en MLC:</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-extrabold text-sm">${finalCartMLC.toLocaleString()} MLC</span>
                </div>
              )}
              {conversionResult.isConverted && conversionResult.convertedTotal > 0 && (
                <div className="flex justify-between font-black text-indigo-700 dark:text-indigo-300 pt-1 border-t border-border/50">
                  <span>Total a pagar en {conversionResult.paymentCurrency}:</span>
                  <span className="text-sm">${conversionResult.convertedTotal.toLocaleString()} {conversionResult.paymentCurrency}</span>
                </div>
              )}
            </div>

            {isDemoWhatsAppNumberOrStore(storeWhatsApp.phone, currentStoreId || store?.slug) && (
              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-950 dark:text-amber-200 leading-relaxed">
                <strong>Modo Demo ({storeWhatsApp.displayPhone || '+53 5234 5678'}):</strong> al enviar verás el simulador con respuesta automática y código de seguimiento demo. En una <strong>Tienda REAL</strong>, abrirá WhatsApp directo hacia el comerciante.
              </div>
            )}

            {/* Optional Customer Information */}
            <div className="space-y-3">
              <span className="text-[11px] font-black uppercase tracking-wider text-muted-foreground block">
                Datos para la entrega (Opcional pero recomendado):
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="wa-customer-name" className="text-xs font-bold">Tu Nombre:</Label>
                  <Input
                    id="wa-customer-name"
                    placeholder="Ej. Carlos Pérez"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="rounded-xl h-10 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="wa-customer-phone" className="text-xs font-bold">Tu Teléfono:</Label>
                  <Input
                    id="wa-customer-phone"
                    placeholder="Ej. 51234567"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="rounded-xl h-10 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="wa-customer-address" className="text-xs font-bold">Dirección o Municipio:</Label>
                <Input
                  id="wa-customer-address"
                  placeholder="Ej. Calle 23 #456 e/ L y M, Vedado"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  className="rounded-xl h-10 text-sm"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-foreground">Modalidad de Entrega:</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDeliveryMethod('delivery')}
                    className={cn(
                      "flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border-2 font-bold text-xs transition-all",
                      deliveryMethod === 'delivery'
                        ? "bg-amber-500/15 border-amber-500 text-amber-700 dark:text-amber-400 shadow-sm"
                        : "bg-muted/40 border-border text-muted-foreground hover:bg-muted"
                    )}
                  >
                    <span>🚚 A Domicilio</span>
                    {deliveryMethod === 'delivery' && <Check className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeliveryMethod('pickup')}
                    className={cn(
                      "flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border-2 font-bold text-xs transition-all",
                      deliveryMethod === 'pickup'
                        ? "bg-primary/15 border-primary text-primary shadow-sm"
                        : "bg-muted/40 border-border text-muted-foreground hover:bg-muted"
                    )}
                  >
                    <span>📦 En Tienda</span>
                    {deliveryMethod === 'pickup' && <Check className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold">Forma de Pago:</Label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as any)}
                  className="w-full h-10 px-3 rounded-xl border border-input bg-background text-sm font-medium focus:ring-2 focus:ring-primary outline-none"
                >
                  <option value="transfer">Transferencia (Transfermóvil/EnZona)</option>
                  <option value="cash">Efectivo en Entrega</option>
                  <option value="zelle">Zelle (USD)</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="wa-customer-notes" className="text-xs font-bold">Notas o aclaraciones:</Label>
                <Textarea
                  id="wa-customer-notes"
                  placeholder="Ej. Preferiblemente entregar en el horario de la tarde..."
                  value={customerNotes}
                  onChange={(e) => setCustomerNotes(e.target.value)}
                  rows={2}
                  className="rounded-xl text-sm"
                />
              </div>
            </div>
          </div>

          <DialogFooter className="w-full min-w-0 flex flex-col sm:flex-row sm:flex-wrap gap-2 pt-3 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={handleCopyWhatsAppMessage}
              className="rounded-xl min-h-11 h-auto py-2 px-4 text-xs font-bold gap-1.5 w-full sm:w-auto"
            >
              {isCopied ? <Check className="h-4 w-4 text-emerald-600 shrink-0" /> : <Copy className="h-4 w-4 shrink-0" />}
              <span>{isCopied ? '¡Copiado!' : 'Copiar Texto'}</span>
            </Button>

            <Button
              type="button"
              onClick={handleSendWhatsAppOrder}
              className="rounded-xl min-h-11 h-auto py-2 px-4 whitespace-normal text-center bg-[#25D366] hover:bg-[#20BD5A] text-white font-black text-sm gap-2 shadow-lg shadow-[#25D366]/20 w-full sm:flex-1"
            >
              <Send className="h-4 w-4 shrink-0" />
              <span>Abrir WhatsApp y Enviar</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo cuando no hay WhatsApp configurado */}
      <Dialog open={isNoWhatsAppAlertOpen} onOpenChange={setIsNoWhatsAppAlertOpen}>
        <DialogContent className="rounded-3xl p-5 sm:p-7 max-w-md border-border bg-card overflow-x-hidden">
          <DialogHeader className="text-center sm:text-center pr-6">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-3 mx-auto border border-amber-500/20">
              <ShoppingBag className="h-7 w-7" />
            </div>
            <DialogTitle className="text-xl sm:text-2xl font-black text-foreground break-words">
              Atención Directa en Plataforma
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground pt-1.5 leading-relaxed break-words">
              La tienda <strong className="text-foreground font-bold">{storeDisplayName}</strong> aún no configuró su WhatsApp para pedidos directos, pero gestiona sus pedidos directamente a través de nuestra plataforma. Puedes enviar y cerrar tu pedido aquí con confirmación inmediata.
            </DialogDescription>
          </DialogHeader>

          {s.phone && (
            <div className="py-2 min-w-0">
              <a
                href={`tel:${s.phone}`}
                className="flex items-center justify-center gap-2.5 w-full min-w-0 p-3.5 rounded-2xl bg-muted/70 hover:bg-muted font-bold text-sm text-foreground transition-all border border-border"
              >
                <Phone className="h-4 w-4 text-primary shrink-0" />
                <span className="truncate min-w-0">Llamar al teléfono de la tienda: {s.phone}</span>
              </a>
            </div>
          )}

          <DialogFooter className="w-full min-w-0 flex flex-col gap-2.5 pt-3 sm:flex-col sm:items-stretch">
            {/* 1. Enviar a cerrar el pedido en la plataforma */}
            <Button
              className="w-full min-h-12 h-auto py-2.5 px-4 whitespace-normal text-center leading-tight rounded-2xl font-black text-sm bg-primary hover:bg-primary/90 text-primary-foreground shadow-lg shadow-primary/20 flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer"
              nativeButton={false}
              render={<Link to={hasInventoryErrors ? '#' : `/Checkout?storeId=${currentStoreId || ''}`} onClick={() => setIsNoWhatsAppAlertOpen(false)} />}
            >
              <ShoppingBag className="h-4 w-4 shrink-0" />
              <span>Enviar a cerrar el pedido en la plataforma</span>
            </Button>

            {/* 2. Continuar en el carrito */}
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsNoWhatsAppAlertOpen(false)}
              className="w-full h-11 rounded-2xl font-bold text-sm border-border hover:bg-muted transition-all active:scale-95 cursor-pointer"
            >
              Continuar en el carrito
            </Button>

            {/* 3. Cerrar */}
            <Button 
              type="button"
              variant="ghost" 
              onClick={() => setIsNoWhatsAppAlertOpen(false)} 
              className="w-full h-9 rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Clear Cart Confirmation Dialog */}
      <Dialog open={isClearModalOpen} onOpenChange={setIsClearModalOpen}>
        <DialogContent className="rounded-3xl p-5 sm:p-6 max-w-md overflow-x-hidden">
          <DialogHeader className="pr-8">
            <DialogTitle className="text-xl font-black text-foreground">
              ¿Vaciar todo el carrito?
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground pt-1 break-words">
              Se eliminarán todos los artículos de {storeDisplayName} que tienes en tu carrito de compras.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="w-full flex flex-col-reverse sm:flex-row sm:justify-end gap-2 mt-4 pt-3 border-t border-border">
            <Button variant="ghost" onClick={() => setIsClearModalOpen(false)} className="w-full sm:w-auto">
              Cancelar
            </Button>
            <Button 
              variant="destructive" 
              className="w-full sm:w-auto"
              onClick={() => {
                clearCart();
                setIsClearModalOpen(false);
                toast.success("Carrito vaciado correctamente", {
                  description: "Se han eliminado los artículos del carrito.",
                });
              }}
            >
              Vaciar Carrito
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
