import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, CheckCircle2, ShoppingBag, User, Phone, MapPin, ReceiptText, Loader2, Store, Truck, Printer, ExternalLink, DollarSign, FileText, Download, Tag, Ticket, Sparkles, X, Check, MessageCircle, Copy, CheckCheck, Coins, Star, PackageSearch, Lock } from "lucide-react";
import { useCart } from '../hooks/useCart';
import { useState, useEffect, useCallback } from 'react';
import { toast } from "sonner";
import { db, handleFirestoreError, OperationType } from '../firebase';
import { collection, addDoc, doc, updateDoc, setDoc, increment, serverTimestamp, writeBatch, query, where, getDocs, limit, getDoc } from 'firebase/firestore';
import { useStoreSettings } from '../hooks/useStoreSettings';
import { ThemeToggle } from '../components/ThemeToggle';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { Currency, StoreSettings } from '../types';

import { cn, getProxyImageUrl, cleanPackagingName, formatBrandUpper } from '../lib/utils';
import { BrandInlineText } from '../components/BrandInlineText';
import { roundToExactCurrency } from '../utils/wholesalePricing';
import { exportSingleOrderPDF } from '../utils/pdfExporter';
import { savePendingOfflineOrder, getStoreCouponsFromOfflineCache, incrementCouponUsedCountInCache, decrementProductStockInOfflineCache } from '../utils/offlineCache';
import { getStoreWhatsAppTarget, generateOrderConfirmationWhatsAppMessage, openWhatsAppOrDemoSimulator, isDemoWhatsAppNumberOrStore, copyWhatsAppMessage } from '../utils/whatsappOrder';
import { getSavedCustomerProfile, saveCustomerProfile } from '../utils/customerAccount';
import { getStoreLoyaltyBalance, calculateMaxRedeemableDiscount, calculatePointsForPurchaseCUP, recordLoyaltyOrderPoints } from '../utils/loyaltyPoints';
import { generateReadableOrderNumber, saveCustomerOrderLocally } from '../utils/orderTracking';
import { getStorePaymentCurrencyOptions, calculateConvertedOrderTotal } from '../utils/paymentConversion';
import { getStoreLaunchState, isStorePubliclyVisible } from '../utils/storeLaunch';
import CheckoutLocationValidator from '../components/CheckoutLocationValidator';
import DeliveryRateCalculator, { DeliveryCalculationResult } from '../components/DeliveryRateCalculator';
import SellerChat from '../components/SellerChat';
import ThermalTicketModal from '../components/ThermalTicketModal';
import PWAInstallButton from '../components/PWAInstallButton';
import VpnStatusButton from '../components/VpnStatusButton';
import { PaTiEmblem, PaTiCartIcon } from '../components/PlatformLogo';
import ShepherdTourButton from '../components/ShepherdTourButton';
import { useShepherdTour } from '../hooks/useShepherdTour';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";

const checkoutSchema = z.object({
  name: z.string().min(3, 'El nombre es muy corto'),
  phone: z.string().min(8, 'El teléfono no es válido'),
  address: z.string().optional(),
  referralCode: z.string().optional(),
  notes: z.string().optional(),
  finalCustomerName: z.string().optional(),
  finalCustomerPhone: z.string().optional(),
  finalCustomerAddress: z.string().optional(),
});

type CheckoutForm = z.infer<typeof checkoutSchema>;

/**
 * Recursively cleans payloads intended for Firestore, converting any undefined
 * values to null so WriteBatch and DocumentReference sets never reject with:
 * "Unsupported field value: undefined"
 */
function sanitizeFirestorePayload<T>(obj: T): T {
  if (obj === undefined) return null as unknown as T;
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    return obj.map(item => sanitizeFirestorePayload(item)) as unknown as T;
  }
  // Preserve Firestore FieldValues (serverTimestamp, increment, etc.) and Timestamps
  if (obj.constructor && (obj.constructor.name === 'FieldValue' || obj.constructor.name === 'Timestamp' || ('_methodName' in (obj as any)))) {
    return obj;
  }
  const cleaned: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined) {
      cleaned[key] = null;
    } else if (value !== null && typeof value === 'object' && !(value instanceof Date) && !(value.constructor && (value.constructor.name === 'FieldValue' || value.constructor.name === 'Timestamp' || ('_methodName' in (value as any))))) {
      cleaned[key] = sanitizeFirestorePayload(value);
    } else {
      cleaned[key] = value;
    }
  }
  return cleaned as T;
}

export default function Checkout() {
  const [searchParams] = useSearchParams();
  const { items, totalCUP, totalMLC, clearCart } = useCart();
  const paramStoreId = searchParams.get('storeId');
  const storedLastStoreId = typeof window !== 'undefined' ? (localStorage.getItem('last_store_id') || undefined) : undefined;
  const initialStoreId = items.length > 0 ? items[0].storeId : (paramStoreId || storedLastStoreId);
  const [pinnedStoreId, setPinnedStoreId] = useState<string | undefined>(initialStoreId);

  useEffect(() => {
    if (items.length > 0 && items[0]?.storeId) {
      setPinnedStoreId((prev) => prev || items[0].storeId);
    }
  }, [items]);

  const currentStoreId = pinnedStoreId || (items.length > 0 ? items[0].storeId : undefined) || paramStoreId || storedLastStoreId;
  const { settings, store, loading: settingsLoading } = useStoreSettings(currentStoreId);
  const catalogPath = store?.slug ? `/store/${store.slug}` : '/';
  const { theme } = useTheme();
  useShepherdTour('checkout', false);
  const { user, isAdmin, isPlatformOwner } = useAuth();
  const isStoreOwner = Boolean(
    isAdmin ||
    isPlatformOwner ||
    (user && !(user as any).isAnonymous && Boolean(user.uid) && Boolean(store?.ownerId) && user.uid === store?.ownerId)
  );
  const storeLaunchState = store ? getStoreLaunchState(store) : 'launched';
  const isStoreUnavailableForPublic = Boolean(store && !isStorePubliclyVisible(store) && !isStoreOwner);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [formData, setFormData] = useState<CheckoutForm | null>(null);
  const [deliveryMethod, setDeliveryMethod] = useState<'pickup' | 'delivery'>('pickup');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<'transfer' | 'zelle' | 'cash'>('transfer');
  const [selectedZone, setSelectedZone] = useState<{ name: string, price: number } | null>(null);
  const [deliveryPricingMode, setDeliveryPricingMode] = useState<'distance' | 'zone' | 'fixed' | 'consult'>('distance');
  const [deliveryCalculation, setDeliveryCalculation] = useState<DeliveryCalculationResult | null>(null);

  const handleRateCalculated = useCallback((result: DeliveryCalculationResult) => {
    setDeliveryCalculation((prev) => {
      if (
        prev &&
        prev.distanceKm === result.distanceKm &&
        prev.totalCost === result.totalCost &&
        prev.variableCost === result.variableCost &&
        prev.basePrice === result.basePrice &&
        prev.pricePerKm === result.pricePerKm &&
        prev.currency === result.currency
      ) {
        return prev;
      }
      return result;
    });
  }, []);
  const [customerCoords, setCustomerCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [placedOrder, setPlacedOrder] = useState<any | null>(null);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{
    id?: string;
    code: string;
    discountPercent?: number;
    discountFixedCUP?: number;
    discountFixedMLC?: number;
    description: string;
  } | null>(() => {
    if (!currentStoreId) return null;
    try {
      const raw = sessionStorage.getItem(`pati_applied_coupon_${currentStoreId}`);
      if (!raw) return null;
      const c = JSON.parse(raw);
      return {
        id: c.id,
        code: c.code,
        discountPercent: c.discountType === 'percentage' ? c.discountValue : undefined,
        discountFixedCUP: c.discountType === 'fixed_cup' ? c.discountValue : undefined,
        discountFixedMLC: c.discountType === 'fixed_mlc' ? c.discountValue : undefined,
        description: c.description || 'Cupón aplicado desde el carrito',
      };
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
  const [confirmActionType, setConfirmActionType] = useState<'standard' | 'whatsapp'>('whatsapp');
  const [isCopiedWhatsApp, setIsCopiedWhatsApp] = useState(false);
  const [isThermalModalOpen, setIsThermalModalOpen] = useState(false);
  const navigate = useNavigate();

  const storeWhatsApp = getStoreWhatsAppTarget(settings, store);

  const { register, handleSubmit, setValue, getValues, formState: { errors } } = useForm<CheckoutForm>({
    resolver: zodResolver(checkoutSchema),
  });

  useEffect(() => {
    try {
      const savedCode = localStorage.getItem('pati_referral_code');
      if (savedCode && !getValues('referralCode')) {
        setValue('referralCode', savedCode);
      }
      const savedProf = getSavedCustomerProfile();
      if (savedProf.name && !getValues('name')) setValue('name', savedProf.name);
      if (savedProf.phone && !getValues('phone')) setValue('phone', savedProf.phone);
      if (savedProf.address && !getValues('address')) setValue('address', savedProf.address);
    } catch (e) {}
  }, [setValue, getValues]);

  const s: StoreSettings = settings || ({
    name: '',
    description: '',
    whatsappNumber: '',
    homeDeliveryEnabled: false,
    homeDeliveryPlaces: '',
    homeDeliveryPrice: 0,
    homeDeliveryPriceType: 'by_distance',
    homeDeliveryZones: [],
    homeDeliveryBasePrice: 200,
    homeDeliveryPricePerKm: 50,
    homeDeliveryMaxDistance: 30,
    mainCurrency: 'CUP',
    enabledCurrencies: ['CUP'],
    affiliateSystemEnabled: false,
    affiliateMode: 'recommendation'
  } as unknown as StoreSettings);

  useEffect(() => {
    if (s.homeDeliveryPriceType === 'by_zone') {
      setDeliveryPricingMode('zone');
    } else if (s.homeDeliveryPriceType === 'fixed') {
      setDeliveryPricingMode('fixed');
    } else if (s.homeDeliveryPriceType === 'consult') {
      setDeliveryPricingMode('consult');
    } else {
      setDeliveryPricingMode('distance');
    }
  }, [s.homeDeliveryPriceType]);

  const handlesSetDeliveryMethodCustom = (method: 'pickup' | 'delivery') => {
    setDeliveryMethod(method);
  };

  const getDeliveryCost = () => {
    if (deliveryMethod !== 'delivery') return 0;
    if (deliveryPricingMode === 'distance') {
      return deliveryCalculation
        ? deliveryCalculation.totalCost
        : (s.homeDeliveryBasePrice ?? s.homeDeliveryPrice ?? 200);
    }
    if (deliveryPricingMode === 'zone') {
      return selectedZone ? selectedZone.price : 0;
    }
    if (deliveryPricingMode === 'fixed') {
      return s.homeDeliveryPrice ?? 0;
    }
    return 0; // 'consult' is 0
  };

  const isMLCPrice = s.mainCurrency !== 'CUP';
  const deliveryCostCUP = (!isMLCPrice) ? getDeliveryCost() : 0;
  const deliveryCostMLC = (isMLCPrice) ? getDeliveryCost() : 0;

  const rawTotalCUP = totalCUP;
  const rawTotalMLC = totalMLC;

  let discountAmountCUP = 0;
  let discountAmountMLC = 0;

  if (appliedCoupon) {
    if (appliedCoupon.discountPercent) {
      discountAmountCUP = Math.round(rawTotalCUP * (appliedCoupon.discountPercent / 100));
      discountAmountMLC = Number((rawTotalMLC * (appliedCoupon.discountPercent / 100)).toFixed(2));
    } else {
      if (appliedCoupon.discountFixedCUP) {
        discountAmountCUP = Math.min(rawTotalCUP, appliedCoupon.discountFixedCUP);
      }
      if (appliedCoupon.discountFixedMLC) {
        discountAmountMLC = Math.min(rawTotalMLC, appliedCoupon.discountFixedMLC);
      }
    }
  }

  const discountedSubtotalCUP = Math.max(0, rawTotalCUP - discountAmountCUP);
  const discountedSubtotalMLC = Math.max(0, rawTotalMLC - discountAmountMLC);

  const loyaltyBalance = currentStoreId ? getStoreLoyaltyBalance(currentStoreId) : 0;
  const maxLoyaltyRedemption = calculateMaxRedeemableDiscount(loyaltyBalance, discountedSubtotalCUP, store);
  const appliedLoyaltyPoints = useLoyaltyPoints ? maxLoyaltyRedemption.maxPoints : 0;
  const loyaltyDiscountCUP = useLoyaltyPoints ? maxLoyaltyRedemption.discountCUP : 0;

  const finalTotalCUP = Math.max(0, discountedSubtotalCUP - loyaltyDiscountCUP) + deliveryCostCUP;
  const finalTotalMLC = discountedSubtotalMLC + deliveryCostMLC;
  const estimatedPointsEarned = calculatePointsForPurchaseCUP(finalTotalCUP, store);

  const currencyOptions = getStorePaymentCurrencyOptions(s);
  const conversionResult = calculateConvertedOrderTotal({
    totalCUP: finalTotalCUP,
    totalMLC: finalTotalMLC,
    targetCurrency: preferredCurrency,
    settings: s,
  });

  const handleApplyCouponCode = async (codeToApply?: string) => {
    const cleanCode = (codeToApply || couponInput).trim().toUpperCase();
    if (!cleanCode) {
      toast.error('Por favor, ingresa un código de cupón');
      return;
    }

    // Check only real Store-Specific coupons configured by the store owner (no hardcoded/fake promo codes)
    let storeCoupon: any = null;
    if (currentStoreId) {
      const localCoupons = getStoreCouponsFromOfflineCache(currentStoreId);
      const matchLocal = localCoupons.find(c => c.code.toUpperCase() === cleanCode);
      if (matchLocal) {
        storeCoupon = matchLocal;
      } else {
        try {
          const q = query(
            collection(db, 'coupons'),
            where('storeId', '==', currentStoreId),
            where('code', '==', cleanCode),
            limit(1)
          );
          const snap = await getDocs(q);
          if (!snap.empty) {
            storeCoupon = { id: snap.docs[0].id, ...snap.docs[0].data() } as any;
          }
        } catch (e) {
          console.warn('Firestore coupon lookup deferred:', e);
        }
      }
    }

    if (!storeCoupon) {
      toast.error(`El cupón "${cleanCode}" no existe en esta tienda o ha expirado.`);
      return;
    }

    if (storeCoupon.active === false) {
      toast.error(`El cupón ${cleanCode} está temporalmente pausado por la tienda.`);
      return;
    }
    if (storeCoupon.expiresAt && Date.now() > storeCoupon.expiresAt) {
      toast.error(`El cupón ${cleanCode} ha vencido.`);
      return;
    }
    if (storeCoupon.maxUses && Number(storeCoupon.usedCount || 0) >= Number(storeCoupon.maxUses)) {
      toast.error(`El cupón ${cleanCode} ya alcanzó su límite máximo de usos.`);
      return;
    }
    if (storeCoupon.minPurchaseCUP && rawTotalCUP < storeCoupon.minPurchaseCUP) {
      toast.error(`Este cupón requiere una compra mínima de $${storeCoupon.minPurchaseCUP.toLocaleString()} CUP (tu subtotal actual es $${rawTotalCUP.toLocaleString()} CUP).`);
      return;
    }

    if (storeCoupon.discountType === 'percentage') {
      const nextCoupon = {
        id: storeCoupon.id,
        code: cleanCode,
        discountPercent: storeCoupon.discountValue,
        description: storeCoupon.description || `${storeCoupon.discountValue}% de descuento en tu compra`
      };
      setAppliedCoupon(nextCoupon);
      toast.success(`¡Cupón ${cleanCode} (${storeCoupon.discountValue}% OFF) aplicado con éxito!`, { icon: '🎉' });
    } else if (storeCoupon.discountType === 'fixed_cup') {
      const nextCoupon = {
        id: storeCoupon.id,
        code: cleanCode,
        discountFixedCUP: storeCoupon.discountValue,
        description: storeCoupon.description || `$${storeCoupon.discountValue} CUP de descuento`
      };
      setAppliedCoupon(nextCoupon);
      toast.success(`¡Cupón ${cleanCode} ($${storeCoupon.discountValue} CUP de descuento) aplicado con éxito!`, { icon: '🎉' });
    } else if (storeCoupon.discountType === 'fixed_mlc') {
      const nextCoupon = {
        id: storeCoupon.id,
        code: cleanCode,
        discountFixedMLC: storeCoupon.discountValue,
        description: storeCoupon.description || `$${storeCoupon.discountValue} MLC de descuento`
      };
      setAppliedCoupon(nextCoupon);
      toast.success(`¡Cupón ${cleanCode} ($${storeCoupon.discountValue} MLC de descuento) aplicado con éxito!`, { icon: '🎉' });
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponInput('');
    if (currentStoreId) {
      try {
        sessionStorage.removeItem(`pati_applied_coupon_${currentStoreId}`);
      } catch {}
    }
    toast.info('Cupón removido');
  };

  const handlePrintInvoice = (order: any) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      toast.error('Por favor, permite las ventanas emergentes para poder imprimir.');
      return;
    }

    const itemsRows = order.items.map((item: any) => `
      <tr>
        <td style="padding: 10px 0; border-bottom: 1px solid #eee; text-transform: uppercase; font-size: 11px; font-weight: bold;">
          ${item.quantity}x ${item.name}
          ${item.packagingName ? `<br/><span style="font-size: 10px; color: #666; font-weight: normal;">EMPAQUE: ${cleanPackagingName(item.packagingName).toUpperCase()}</span>` : ''}
        </td>
        <td style="padding: 10px 0; border-bottom: 1px solid #eee; text-align: right; font-size: 11px; font-weight: bold; font-family: monospace;">
          $${roundToExactCurrency(item.price * (item.packagingQuantity || 1) * item.quantity).toLocaleString()} ${item.currency}
        </td>
      </tr>
    `).join('');

    const deliveryCostText = order.deliveryMethod === 'delivery'
      ? (typeof order.deliveryCost === 'number' 
          ? `$${order.deliveryCost.toLocaleString()} ${order.deliveryCostCurrency || 'CUP'}${order.deliveryDistanceKm ? ` (${order.deliveryDistanceKm} km: Base $${order.deliveryBasePrice} + $${order.deliveryPricePerKm}/km)` : ''}` 
          : 'A Consultar')
      : 'Gratis (Recogida)';

    const totalCUPText = order.totalCUP > 0 ? `
              <div class="totals-row" style="font-size: 18px; color: #000; font-weight: 950; margin-top: 10px; display: flex; justify-content: space-between;">
                <span>TOTAL CUP:</span>
                <span>$${order.totalCUP.toLocaleString()} CUP</span>
              </div>` : '';

    const totalMLCText = order.totalMLC > 0 ? `
              <div class="totals-row" style="font-size: 18px; color: #10b981; font-weight: 950; margin-top: 5px; display: flex; justify-content: space-between;">
                <span>TOTAL MLC:</span>
                <span>$${order.totalMLC.toLocaleString()} MLC</span>
              </div>` : '';

    const content = `
      <html>
        <head>
          <title>Factura #${order.id.substring(0, 8).toUpperCase()}</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; color: #1e293b; padding: 30px; margin: 0; }
            .invoice-box { max-width: 420px; margin: auto; border: 2px solid #f1f5f9; padding: 25px; border-radius: 24px; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.05); }
            h2 { text-transform: uppercase; font-style: italic; font-weight: 900; letter-spacing: -0.05em; margin: 0 0 5px 0; font-size: 22px; }
            .date { font-size: 11px; color: #64748b; margin-bottom: 25px; font-weight: bold; text-transform: uppercase; }
            table { width: 100%; border-collapse: collapse; margin-top: 10px; }
            .totals { margin-top: 25px; padding-top: 15px; border-top: 2px solid #e2e8f0; }
            .totals-row { display: flex; justify-content: space-between; margin-bottom: 8px; font-weight: bold; font-size: 12px; }
            .footer { margin-top: 35px; text-align: center; font-size: 10px; color: #94a3b8; text-transform: uppercase; font-weight: 900; letter-spacing: 0.15em; border-top: 1px dashed #e2e8f0; pt-20px; padding-top: 15px; }
            @media print {
              body { padding: 0; }
              .invoice-box { border: none; box-shadow: none; padding: 10px; max-width: 100%; }
            }
          </style>
        </head>
        <body>
          <div class="invoice-box">
            <h2>${formatBrandUpper(s.name || 'Factura de Compra')}</h2>
            <div class="date">Factura #${order.id.substring(0, 8).toUpperCase()} - ${new Date().toLocaleDateString('es-ES')}</div>
            
            <div style="margin-bottom: 20px; font-size: 10px; font-weight: 900; text-transform: uppercase; background: #f8fafc; padding: 12px; border-radius: 16px; border: 1px solid #f1f5f9; line-height: 1.6;">
              <div style="color: #64748b;">MÉTODO: ${order.deliveryMethod === 'delivery' ? 'ENTREGA A DOMICILIO' : 'RECOGIDA EN TIENDA'}</div>
              <div style="color: #64748b;">TELÉFONO: ${order.customerPhone}</div>
              <div style="color: #64748b;">DIRECCIÓN: ${order.customerAddress}</div>
            </div>

            <table>
              <thead>
                <tr>
                  <th style="text-align: left; font-size: 9px; color: #94a3b8; text-transform: uppercase; border-bottom: 2px solid #f1f5f9; padding-bottom: 8px; font-weight: 900;">Producto</th>
                  <th style="text-align: right; font-size: 9px; color: #94a3b8; text-transform: uppercase; border-bottom: 2px solid #f1f5f9; padding-bottom: 8px; font-weight: 900;">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                ${itemsRows}
              </tbody>
            </table>

            <div class="totals">
              <div class="totals-row" style="color: #64748b;">
                <span>ENVÍO:</span>
                <span>${deliveryCostText}</span>
              </div>
              ${totalCUPText}
              ${totalMLCText}
            </div>

            <div class="footer">*** ¡GRACIAS POR SU COMPRA! ***</div>
          </div>
          <script>
            window.onload = function() {
              window.print();
              setTimeout(function() { window.close(); }, 800);
            }
          </script>
        </body>
      </html>
    `;

    printWindow.document.write(content);
    printWindow.document.close();
  };

  const getOrderWhatsAppMessage = (order: any) => {
    return generateOrderConfirmationWhatsAppMessage({
      orderId: order.id,
      orderNumber: order.orderNumber,
      storeName: s.name || store?.name || 'Tienda PaTí',
      items: order.items || items,
      subtotalCUP: order.subtotalCUP ?? rawTotalCUP,
      subtotalMLC: order.subtotalMLC ?? rawTotalMLC,
      discountCUP: order.discountCUP ?? discountAmountCUP,
      discountMLC: order.discountMLC ?? discountAmountMLC,
      loyaltyPointsUsed: order.loyaltyPointsUsed ?? appliedLoyaltyPoints,
      loyaltyDiscountCUP: order.loyaltyDiscountCUP ?? loyaltyDiscountCUP,
      loyaltyPointsEarned: order.loyaltyPointsEarned ?? estimatedPointsEarned,
      couponCode: order.couponCode || (appliedCoupon ? appliedCoupon.code : null),
      deliveryMethod: order.deliveryMethod || deliveryMethod,
      deliveryCost: order.deliveryCost,
      deliveryCostCurrency: order.deliveryCostCurrency || s.mainCurrency || 'CUP',
      deliveryDistanceKm: order.deliveryDistanceKm,
      deliveryZoneName: order.deliveryZoneName,
      totalCUP: order.totalCUP ?? finalTotalCUP,
      totalMLC: order.totalMLC ?? finalTotalMLC,
      paymentCurrency: order.paymentCurrency,
      convertedTotal: order.convertedTotal,
      appliedExchangeRate: order.appliedExchangeRate,
      paymentMethod: order.paymentMethod || selectedPaymentMethod,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      customerAddress: order.customerAddress,
      notes: order.notes,
      isOfflinePending: order.isOfflinePending,
      managerName: order.managerName,
      managerPhone: order.managerPhone,
      referralCode: order.referralCode,
      affiliateMode: order.affiliateMode,
    });
  };

  const handleSendWhatsAppInvoice = (order: any) => {
    const text = getOrderWhatsAppMessage(order);
    const targetPhone = storeWhatsApp.phone || (s.whatsappNumber ? s.whatsappNumber.replace(/[^0-9]/g, '') : null) || (order.customerPhone ? order.customerPhone.replace(/[^0-9]/g, '') : null);

    if (!targetPhone) {
      toast.info("No hay número de WhatsApp registrado para la tienda. Copiamos el mensaje para que lo compartas.");
      copyWhatsAppMessage(text);
      return;
    }

    const res = openWhatsAppOrDemoSimulator({
      phone: targetPhone,
      message: text,
      store: { id: order.storeId || currentStoreId, slug: store?.slug, name: s.name } as any,
      storeName: s.name,
      orderNumber: order.orderNumber || order.id,
      totalCUP: order.totalCUP,
      totalMLC: order.totalMLC,
      paymentMethod: order.paymentMethod,
      deliveryMethod: order.deliveryMethod,
      kind: 'order',
    });
    if (res.handledAsDemo) {
      toast.success("Mostrando respuesta demostrativa en el Simulador WhatsApp", { icon: '💬' });
    } else if (res.opened) {
      toast.success("¡Abriendo WhatsApp con los datos de tu pedido!", { icon: '💬' });
    }
  };

  const handleCopyWhatsAppMessage = async (order: any) => {
    const text = getOrderWhatsAppMessage(order);
    const success = await copyWhatsAppMessage(text);
    if (success) {
      setIsCopiedWhatsApp(true);
      toast.success("¡Mensaje de pedido copiado! Puedes pegarlo en cualquier chat de WhatsApp.", { icon: '📋' });
      setTimeout(() => setIsCopiedWhatsApp(false), 3000);
    } else {
      toast.error("No se pudo copiar automáticamente al portapapeles.");
    }
  };

  const handleSendWhatsAppCommissionInvoice = (order: any) => {
    const rate = s.commissionRate || 5;
    const cupCommission = (order.totalCUP || 0) * rate / 100;
    const mlcCommission = (order.totalMLC || 0) * rate / 100;

    const totalCUPText = order.totalCUP > 0 ? `💵 *COMISIÓN CUP:*  $${cupCommission.toLocaleString()} CUP` : '';
    const totalMLCText = order.totalMLC > 0 ? `💳 *COMISIÓN MLC:*  $${mlcCommission.toLocaleString()} MLC` : '';

    const managerNameText = order.managerName || order.customerName;

    const lines = [
      `🧾 *FACTURA DE COMISIÓN (SOCIO)*`,
      `━━━━━━━━━━━━━━━━━━━━━━━━`,
      `💼 *Socio / Gestor:*  ${managerNameText}`,
      `🔑 *Código Socio:*     ${order.referralCode || 'Sin código'}`,
      `🛒 *Tienda:*           ${s.name}`,
      `────────────────────────`,
      `📄 *Órden:*           #${order.id.substring(0, 8).toUpperCase()}`,
      `👤 *Cliente Final:*   ${order.customerName}`,
      `🚚 *Tipo Entrega:*    ${order.deliveryMethod === 'delivery' ? 'Domicilio' : 'Recogida'}`,
      `━━━━━━━━━━━━━━━━━━━━━━━━`,
      `💰 *RESUMEN DE VENTA:*`,
      `────────────────────────`,
      order.totalCUP > 0 ? `🔹 Total Venta CUP: $${order.totalCUP.toLocaleString()} CUP` : '',
      order.totalMLC > 0 ? `🔹 Total Venta MLC: $${order.totalMLC.toLocaleString()} MLC` : '',
      `🔹 Porcentaje:      ${rate}%`,
      `━━━━━━━━━━━━━━━━━━━━━━━━`,
      `💵 *LIQUIDAR COMISIÓN:*`,
      `────────────────────────`,
    ];

    if (totalCUPText) lines.push(totalCUPText);
    if (totalMLCText) lines.push(totalMLCText);

    lines.push(
      `━━━━━━━━━━━━━━━━━━━━━━━━`,
      `🙏 ¡Gracias por tu tremenda gestión, asere!`,
      `🚀 PaTí - Tu negocio en tus manos`
    );

    const text = lines.filter(Boolean).join('\n');
    const encodedText = encodeURIComponent(text);

    // Target Phone is the manager's phone, or the customer's phone if there is no specific managerPhone
    const targetPhone = order.managerPhone || order.customerPhone || s.whatsappNumber || '';
    const cleanPhone = targetPhone.replace(/[^0-9]/g, '');
    const prefixedPhone = cleanPhone.length === 8 ? `53${cleanPhone}` : cleanPhone;

    window.open(`https://wa.me/${prefixedPhone}?text=${encodedText}`, '_blank');
  };

  const processCheckoutForm = (data: CheckoutForm, actionType: 'standard' | 'whatsapp' = 'whatsapp') => {
    if (isStoreUnavailableForPublic) {
      toast.error(
        storeLaunchState === 'draft'
          ? 'Esta tienda está en preparación y aún no acepta pedidos públicos.'
          : 'Esta tienda está pausada o suspendida y no acepta pedidos públicos.'
      );
      return;
    }
    if (items.length === 0) {
      toast.error("El carrito está vacío");
      return;
    }

    const isDrop = s.affiliateSystemEnabled && s.affiliateMode === 'direct_sale';

    if (isDrop) {
      if (!data.referralCode || data.referralCode.trim() === '') {
        toast.error("Por favor, ingrese su Código de Socio / Gestor.");
        return;
      }
      if (!data.finalCustomerName || data.finalCustomerName.trim().length < 3) {
        toast.error("Por favor, ingrese el Nombre Completo del Cliente Final.");
        return;
      }
      if (!data.finalCustomerPhone || data.finalCustomerPhone.trim().length < 8) {
        toast.error("Por favor, ingrese el Teléfono del Cliente Final.");
        return;
      }
      if (deliveryMethod === 'delivery' && (!data.finalCustomerAddress || data.finalCustomerAddress.trim().length < 5)) {
        toast.error("Por favor, ingrese la Dirección de Entrega del Cliente Final.");
        return;
      }
      if (deliveryMethod === 'pickup') {
        data.finalCustomerAddress = data.finalCustomerAddress?.trim() || '';
      }
      // Populate standard address field while preserving what the customer typed
      data.address = data.finalCustomerAddress;
    } else {
      if (deliveryMethod === 'delivery' && (!data.address || data.address.trim().length < 5)) {
        toast.error("Por favor, ingrese la Dirección de Entrega completa.");
        return;
      }
      if (deliveryMethod === 'pickup') {
        data.address = data.address?.trim() || '';
      }
    }

    setFormData(data);
    setConfirmActionType(actionType);
    setIsConfirmModalOpen(true);
  };

  const onSubmit = (data: CheckoutForm) => {
    processCheckoutForm(data, confirmActionType || 'whatsapp');
  };

  const finalizeOrderSubmission = (completedOrderObj: any, actionType: 'standard' | 'whatsapp') => {
    setIsConfirmModalOpen(false);
    setPlacedOrder(completedOrderObj);
    setIsSuccess(true);
    clearCart();

    // Save customer profile for future convenience & persist order locally for Seguir mi Pedido
    saveCustomerProfile({
      name: completedOrderObj.customerName || '',
      phone: completedOrderObj.customerPhone || '',
      address: completedOrderObj.customerAddress || '',
    });
    saveCustomerOrderLocally(completedOrderObj);

    if (completedOrderObj.storeId) {
      recordLoyaltyOrderPoints({
        storeId: completedOrderObj.storeId,
        storeName: completedOrderObj.storeName || s.name || 'Tienda PaTí',
        orderNumber: completedOrderObj.orderNumber || completedOrderObj.id,
        pointsEarned: Number(completedOrderObj.loyaltyPointsEarned || 0),
        pointsRedeemed: Number(completedOrderObj.loyaltyPointsUsed || 0),
        discountCUP: Number(completedOrderObj.loyaltyDiscountCUP || 0),
      });

      if (completedOrderObj.couponCode) {
        incrementCouponUsedCountInCache(completedOrderObj.storeId, completedOrderObj.couponCode);
      }

      try {
        sessionStorage.removeItem(`pati_applied_coupon_${completedOrderObj.storeId}`);
        sessionStorage.removeItem(`pati_use_loyalty_${completedOrderObj.storeId}`);
        sessionStorage.removeItem(`pati_payment_currency_${completedOrderObj.storeId}`);
      } catch {}
    }

    if (actionType === 'whatsapp') {
      const waMsg = getOrderWhatsAppMessage(completedOrderObj);
      const targetPhone = storeWhatsApp.phone || (s.whatsappNumber ? s.whatsappNumber.replace(/[^0-9]/g, '') : null);
      if (targetPhone) {
        const res = openWhatsAppOrDemoSimulator({
          phone: targetPhone,
          message: waMsg,
          store: { id: completedOrderObj.storeId || currentStoreId, slug: store?.slug, name: s.name } as any,
          storeName: s.name,
          orderNumber: completedOrderObj.orderNumber || completedOrderObj.id,
          totalCUP: completedOrderObj.totalCUP,
          totalMLC: completedOrderObj.totalMLC,
          paymentMethod: completedOrderObj.paymentMethod,
          deliveryMethod: completedOrderObj.deliveryMethod,
          kind: 'order',
        });
        if (res.handledAsDemo) {
          toast.success("¡Pedido Demo confirmado! Mostrando respuesta simulada en WhatsApp...", {
            icon: '💬',
            duration: 6000
          });
        } else {
          toast.success("¡Pedido confirmado! Abriendo WhatsApp para enviar los detalles a la tienda...", {
            icon: '💬',
            duration: 6000
          });
        }
      } else {
        copyWhatsAppMessage(waMsg);
        toast.info("¡Pedido confirmado! La tienda no tiene número de WhatsApp configurado; copiamos los detalles a tu portapapeles para que los envíes.", {
          icon: '📋',
          duration: 7000
        });
      }
    } else {
      toast.success("¡Pedido registrado exitosamente en la plataforma!");
    }
  };

  const handleConfirmOrder = async (overrideAction?: 'standard' | 'whatsapp') => {
    const chosenAction = overrideAction || confirmActionType || 'whatsapp';
    const activeFormData = formData || getValues();
    const effectiveStoreId = currentStoreId || (items.length > 0 ? items[0].storeId : null) || (paramStoreId || storedLastStoreId);

    if (isSubmitting) return;

    if (!effectiveStoreId) {
      toast.error("No se pudo identificar la tienda para procesar el pedido.");
      setIsConfirmModalOpen(false);
      return;
    }

    if (!activeFormData || !activeFormData.name || !activeFormData.phone) {
      toast.error("Por favor completa los datos de contacto.");
      setIsConfirmModalOpen(false);
      return;
    }

    setIsSubmitting(true);
    let completedOrderObj: any = null;

    // Helper to prevent any Firestore query from hanging indefinitely
    const withTimeout = <T,>(promise: Promise<T>, ms: number, fallbackValue: T): Promise<T> => {
      return Promise.race([
        promise,
        new Promise<T>((resolve) => setTimeout(() => resolve(fallbackValue), ms))
      ]);
    };

    try {
      // Retrieve platform-wide fidelity category thresholds with timeout
      let vipThresholdCUP = 15000;
      let vipThresholdMLC = 150;
      let vipThresholdOrders = 10;
      let oroThresholdCUP = 6000;
      let oroThresholdMLC = 60;
      let oroThresholdOrders = 5;
      let plataThresholdCUP = 2000;
      let plataThresholdMLC = 20;
      let plataThresholdOrders = 2;

      if (typeof navigator === 'undefined' || navigator.onLine) {
        try {
          const platDoc = await withTimeout(
            getDoc(doc(db, 'platform_settings', 'global')),
            1500,
            null
          );
          if (platDoc && platDoc.exists()) {
            const pData = platDoc.data();
            vipThresholdCUP = pData.vipMinCUP ?? 15000;
            vipThresholdMLC = pData.vipMinMLC ?? 150;
            vipThresholdOrders = pData.vipMinOrders ?? 10;
            oroThresholdCUP = pData.oroMinCUP ?? 6000;
            oroThresholdMLC = pData.oroMinMLC ?? 60;
            oroThresholdOrders = pData.oroMinOrders ?? 5;
            plataThresholdCUP = pData.plataMinCUP ?? 2000;
            plataThresholdMLC = pData.plataMinMLC ?? 20;
            plataThresholdOrders = pData.plataMinOrders ?? 2;
          }
        } catch (e) {
          console.warn("Fidelity thresholds not reachable, using defaults:", e);
        }
      }

      // Support Dropshipping: distinguish between buyer (gestor) and final customer (recipient)
      const isDropshipping = s.affiliateSystemEnabled && s.affiliateMode === 'direct_sale';

      const customerPhone = (isDropshipping && activeFormData.finalCustomerPhone) 
        ? activeFormData.finalCustomerPhone 
        : activeFormData.phone;
        
      const customerName = (isDropshipping && activeFormData.finalCustomerName)
        ? activeFormData.finalCustomerName
        : activeFormData.name;
        
      const customerAddress = (isDropshipping && activeFormData.finalCustomerAddress)
        ? activeFormData.finalCustomerAddress
        : activeFormData.address;

      const calculatedDeliveryCost = deliveryMethod === 'delivery' 
        ? (deliveryPricingMode === 'distance'
            ? (deliveryCalculation ? deliveryCalculation.totalCost : (s.homeDeliveryBasePrice ?? s.homeDeliveryPrice ?? 200))
            : (deliveryPricingMode === 'fixed'
                ? (s.homeDeliveryPrice ?? 0)
                : (deliveryPricingMode === 'zone'
                    ? (selectedZone ? selectedZone.price : 0)
                    : 'consult')))
        : 0;

      // Readable order number + loyalty & conversion metadata
      const orderNumber = generateReadableOrderNumber();
      const orderDataPayload = {
        orderNumber,
        storeId: effectiveStoreId,
        storeOwnerId: store?.ownerId || '',
        storeName: s.name || store?.name || 'Tienda PaTí',
        storeSlug: store?.slug || effectiveStoreId,
        userId: user?.uid || null,
        userEmail: user?.email || null,
        customerName: customerName || 'Cliente',
        customerPhone: customerPhone || '',
        customerAddress: customerAddress || '',
        customerCoordinates: (deliveryMethod === 'delivery' && customerCoords) ? customerCoords : null,
        notes: activeFormData.notes || '',
        items: items.map(item => ({
          productId: item.productId,
          storeId: item.storeId,
          name: item.name,
          price: item.price,
          currency: item.currency,
          quantity: item.quantity,
          packagingName: item.packagingName || null,
          packagingQuantity: item.packagingQuantity || null
        })),
        subtotalCUP: rawTotalCUP,
        subtotalMLC: rawTotalMLC,
        discountCUP: discountAmountCUP,
        discountMLC: discountAmountMLC,
        couponCode: appliedCoupon ? appliedCoupon.code : null,
        loyaltyPointsUsed: appliedLoyaltyPoints,
        loyaltyDiscountCUP: loyaltyDiscountCUP,
        loyaltyPointsEarned: estimatedPointsEarned,
        paymentCurrency: conversionResult.isConverted ? conversionResult.paymentCurrency : null,
        convertedTotal: conversionResult.isConverted ? conversionResult.convertedTotal : null,
        appliedExchangeRate: conversionResult.isConverted ? conversionResult.appliedExchangeRate : null,
        totalCUP: finalTotalCUP,
        totalMLC: finalTotalMLC,
        deliveryMethod,
        deliveryCost: calculatedDeliveryCost,
        deliveryPricingMode: deliveryMethod === 'delivery' ? deliveryPricingMode : null,
        deliveryDistanceKm: (deliveryMethod === 'delivery' && deliveryPricingMode === 'distance') ? (deliveryCalculation?.distanceKm ?? null) : null,
        deliveryBasePrice: (deliveryMethod === 'delivery' && deliveryPricingMode === 'distance') ? (deliveryCalculation?.basePrice ?? null) : null,
        deliveryPricePerKm: (deliveryMethod === 'delivery' && deliveryPricingMode === 'distance') ? (deliveryCalculation?.pricePerKm ?? null) : null,
        deliveryBreakdownText: (deliveryMethod === 'delivery' && deliveryPricingMode === 'distance') ? (deliveryCalculation?.breakdownText ?? null) : null,
        deliveryZoneName: (deliveryMethod === 'delivery' && deliveryPricingMode === 'zone' && selectedZone) ? selectedZone.name : null,
        deliveryCostCurrency: s.mainCurrency || 'CUP',
        status: 'pendiente',
        trackingHistory: [{ status: 'pendiente', timestamp: Date.now(), note: 'Pedido recibido en plataforma' }],
        paymentMethod: selectedPaymentMethod,
        referralCode: activeFormData.referralCode || null,
        affiliateMode: s.affiliateMode || 'recommendation',
        managerName: isDropshipping ? (activeFormData.name || null) : null,
        managerPhone: isDropshipping ? (activeFormData.phone || null) : null,
      };

      // If user is offline, save directly to local queue and finish immediately
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const pending = savePendingOfflineOrder(effectiveStoreId, sanitizeFirestorePayload(orderDataPayload), items);
        completedOrderObj = {
          id: pending.tempId,
          ...sanitizeFirestorePayload(orderDataPayload),
          createdAt: { seconds: Math.floor(Date.now() / 1000) },
          isOfflinePending: true
        };
        finalizeOrderSubmission(completedOrderObj, chosenAction);
        return;
      }

      // Look up client by phone number with timeout
      let clientSnapshot: any = null;
      try {
        const clientQuery = query(
          collection(db, 'clients'),
          where('storeId', '==', effectiveStoreId),
          where('phone', '==', customerPhone),
          limit(1)
        );
        clientSnapshot = await withTimeout(getDocs(clientQuery), 2000, null);
      } catch (e) {
        console.warn("Client lookup timed out or failed:", e);
      }

      const batch = writeBatch(db);
      const orderRef = doc(collection(db, 'orders'));
      const orderData = sanitizeFirestorePayload({
        ...orderDataPayload,
        createdAt: serverTimestamp()
      });

      completedOrderObj = {
        id: orderRef.id,
        ...sanitizeFirestorePayload(orderDataPayload),
        createdAt: { seconds: Math.floor(Date.now() / 1000) }
      };

      // 1. Calculate and save/update client info
      let clientRef;
      let nextOrders = 1;
      let nextSpentCUP = finalTotalCUP;
      let nextSpentMLC = finalTotalMLC;
      let isNewClient = true;

      if (clientSnapshot && !clientSnapshot.empty) {
        const clientDoc = clientSnapshot.docs[0];
        clientRef = doc(db, 'clients', clientDoc.id);
        const clientData = clientDoc.data();
        nextOrders = (clientData.totalOrders || 0) + 1;
        nextSpentCUP = (clientData.totalSpentCUP || 0) + finalTotalCUP;
        nextSpentMLC = (clientData.totalSpentMLC || 0) + finalTotalMLC;
        isNewClient = false;
      } else {
        clientRef = doc(collection(db, 'clients'));
      }

      const calculateTier = (cup: number, mlc: number, count: number) => {
        if (cup > vipThresholdCUP || mlc > vipThresholdMLC || count >= vipThresholdOrders) return 'VIP';
        if (cup > oroThresholdCUP || mlc > oroThresholdMLC || count >= oroThresholdOrders) return 'Oro';
        if (cup > plataThresholdCUP || mlc > plataThresholdMLC || count >= plataThresholdOrders) return 'Plata';
        return 'Bronce';
      };

      const clientTier = calculateTier(nextSpentCUP, nextSpentMLC, nextOrders);

      const clientPayload: any = {
        storeId: effectiveStoreId || null,
        storeOwnerId: store?.ownerId || '',
        name: customerName || 'Cliente',
        contactName: customerName || 'Cliente',
        phone: customerPhone || '',
        address: customerAddress || '',
        active: true,
        totalOrders: nextOrders,
        totalSpentCUP: nextSpentCUP,
        totalSpentMLC: nextSpentMLC,
        tier: clientTier,
        lastPurchaseAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };

      // 1. Direct and guaranteed order save with timeout
      await withTimeout(setDoc(orderRef, orderData), 3000, null);

      // 1a. Public non-PII tracking projection for guest order tracking without exposing orders PII
      try {
        const phoneTail = String(customerPhone || '').replace(/\D/g, '').slice(-8);
        await withTimeout(
          setDoc(doc(db, 'order_tracking', orderNumber), {
            orderNumber,
            storeId: effectiveStoreId,
            storeOwnerId: store?.ownerId || '',
            storeName: s.name || store?.name || 'Tienda PaTí',
            status: 'pendiente',
            phoneTail,
            totalCUP: finalTotalCUP,
            totalMLC: finalTotalMLC,
            deliveryMethod,
            updatedAt: serverTimestamp()
          }),
          1500,
          null
        );
      } catch (trackErr) {
        console.warn('Order tracking projection non-blocking:', trackErr);
      }

      // 1b. Increment real coupon usage counter if applied
      if (appliedCoupon?.id && !appliedCoupon.id.startsWith('coupon_') && !appliedCoupon.id.startsWith('seed-')) {
        try {
          await withTimeout(
            updateDoc(doc(db, 'coupons', appliedCoupon.id), { usedCount: increment(1) }),
            1500,
            null
          );
        } catch (cupErr) {
          console.warn("Coupon usedCount update non-blocking:", cupErr);
        }
      }

      // 2. Save/update client stats non-blockingly
      try {
        if (clientRef) {
          if (isNewClient) {
            clientPayload.createdAt = serverTimestamp();
            clientPayload.notes = 'Creado automáticamente al realizar compra';
            clientPayload.categories = [];
            await withTimeout(setDoc(clientRef, sanitizeFirestorePayload(clientPayload)), 1500, null);
          } else {
            await withTimeout(updateDoc(clientRef, sanitizeFirestorePayload(clientPayload)), 1500, null);
          }
        }
      } catch (clientErr) {
        console.warn("Client stats update failed non-blockingly:", clientErr);
      }
      
      // 3. Update stock for each item in background if authorized
      if (user) {
        try {
          const stockBatch = writeBatch(db);
          for (const item of items) {
            const productRef = doc(db, 'products', item.productId);
            const multiplier = Number(item.packagingQuantity || 1);
            const unitsToSubtract = Number(item.quantity) * multiplier;
            stockBatch.update(productRef, {
              stock: increment(-unitsToSubtract),
              lastStockUpdate: serverTimestamp()
            });

            const entryRef = doc(collection(db, 'inventory_entries'));
            stockBatch.set(entryRef, sanitizeFirestorePayload({
              storeId: effectiveStoreId || item.storeId || '',
              storeOwnerId: store?.ownerId || '',
              productId: item.productId,
              productName: item.name,
              type: 'out',
              quantity: Number(item.quantity),
              multiplier: multiplier,
              totalUnits: unitsToSubtract,
              formatName: item.packagingName || 'Unidad',
              notes: `Venta: Pedido automático`,
              createdAt: serverTimestamp(),
              currency: item.currency || 'CUP',
              cost: 0 
            }));
          }
          await withTimeout(stockBatch.commit(), 2000, null);
        } catch (stockErr) {
          console.warn("Stock batch update error non-blockingly:", stockErr);
        }
      }

      // Mantener sincronizado el stock en caché local y servidor para coherencia inmediata entre Panel y Catálogo
      if (effectiveStoreId) {
        decrementProductStockInOfflineCache(effectiveStoreId, items);
      }

      if (completedOrderObj) {
        finalizeOrderSubmission(completedOrderObj, chosenAction);
      }
    } catch (error) {
      console.warn("Checkout online commit fell back to offline/local queue:", error);

      // Save order offline as fallback if network transaction fails or times out
      try {
        const isDropshipping = s.affiliateSystemEnabled && s.affiliateMode === 'direct_sale';
        const customerPhone = (isDropshipping && activeFormData.finalCustomerPhone) 
          ? activeFormData.finalCustomerPhone 
          : activeFormData.phone;
        const customerName = (isDropshipping && activeFormData.finalCustomerName)
          ? activeFormData.finalCustomerName
          : activeFormData.name;
        const customerAddress = (isDropshipping && activeFormData.finalCustomerAddress)
          ? activeFormData.finalCustomerAddress
          : activeFormData.address;

        const calculatedDeliveryCost = deliveryMethod === 'delivery' 
          ? (deliveryPricingMode === 'distance'
              ? (deliveryCalculation ? deliveryCalculation.totalCost : (s.homeDeliveryBasePrice ?? s.homeDeliveryPrice ?? 200))
              : (deliveryPricingMode === 'fixed'
                  ? (s.homeDeliveryPrice ?? 0)
                  : (deliveryPricingMode === 'zone'
                      ? (selectedZone ? selectedZone.price : 0)
                      : 'consult')))
          : 0;

        const fallbackOrderNumber = generateReadableOrderNumber();
        const orderFallback = sanitizeFirestorePayload({
          orderNumber: fallbackOrderNumber,
          storeId: effectiveStoreId,
          storeName: s.name || store?.name || 'Tienda PaTí',
          userId: user?.uid || null,
          userEmail: user?.email || null,
          customerName: customerName || 'Cliente',
          customerPhone: customerPhone || '',
          customerAddress: customerAddress || '',
          customerCoordinates: (deliveryMethod === 'delivery' && customerCoords) ? customerCoords : null,
          notes: activeFormData.notes || '',
          items: items.map(item => ({
            productId: item.productId,
            storeId: item.storeId,
            name: item.name,
            price: item.price,
            currency: item.currency,
            quantity: item.quantity,
            packagingName: item.packagingName || null,
            packagingQuantity: item.packagingQuantity || null
          })),
          subtotalCUP: rawTotalCUP,
          subtotalMLC: rawTotalMLC,
          discountCUP: discountAmountCUP,
          discountMLC: discountAmountMLC,
          couponCode: appliedCoupon ? appliedCoupon.code : null,
          totalCUP: finalTotalCUP,
          totalMLC: finalTotalMLC,
          deliveryMethod,
          deliveryCost: calculatedDeliveryCost,
          deliveryPricingMode: deliveryMethod === 'delivery' ? deliveryPricingMode : null,
          deliveryDistanceKm: (deliveryMethod === 'delivery' && deliveryPricingMode === 'distance') ? (deliveryCalculation?.distanceKm ?? null) : null,
          deliveryBasePrice: (deliveryMethod === 'delivery' && deliveryPricingMode === 'distance') ? (deliveryCalculation?.basePrice ?? null) : null,
          deliveryPricePerKm: (deliveryMethod === 'delivery' && deliveryPricingMode === 'distance') ? (deliveryCalculation?.pricePerKm ?? null) : null,
          deliveryBreakdownText: (deliveryMethod === 'delivery' && deliveryPricingMode === 'distance') ? (deliveryCalculation?.breakdownText ?? null) : null,
          deliveryZoneName: (deliveryMethod === 'delivery' && deliveryPricingMode === 'zone' && selectedZone) ? selectedZone.name : null,
          deliveryCostCurrency: s.mainCurrency || 'CUP',
          status: 'pendiente',
          paymentMethod: selectedPaymentMethod,
          referralCode: activeFormData.referralCode || null,
          affiliateMode: s.affiliateMode || 'recommendation',
          managerName: isDropshipping ? (activeFormData.name || null) : null,
          managerPhone: isDropshipping ? (activeFormData.phone || null) : null,
        });

        const pending = savePendingOfflineOrder(effectiveStoreId, orderFallback, items);
        if (effectiveStoreId) {
          decrementProductStockInOfflineCache(effectiveStoreId, items);
        }
        completedOrderObj = {
          id: pending.tempId,
          ...orderFallback,
          createdAt: { seconds: Math.floor(Date.now() / 1000) },
          isOfflinePending: true
        };
        finalizeOrderSubmission(completedOrderObj, chosenAction);
      } catch (err) {
        console.error("Firestore error fallback failed:", err);
        // Even in unexpected edge conditions, complete order for customer without blocking
        const emergencyId = 'ped_' + Math.random().toString(36).substring(2, 9).toUpperCase();
        if (effectiveStoreId) {
          decrementProductStockInOfflineCache(effectiveStoreId, items);
        }
        completedOrderObj = {
          id: emergencyId,
          storeId: effectiveStoreId,
          customerName: activeFormData.name || 'Cliente',
          customerPhone: activeFormData.phone || '',
          customerAddress: activeFormData.address || '',
          items,
          totalCUP: finalTotalCUP,
          totalMLC: finalTotalMLC,
          deliveryMethod,
          paymentMethod: selectedPaymentMethod,
          createdAt: { seconds: Math.floor(Date.now() / 1000) },
        };
        finalizeOrderSubmission(completedOrderObj, chosenAction);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isSuccess) {
    return (
      <div className="min-h-screen w-full max-w-full overflow-x-clip bg-background text-foreground flex flex-col">
        <header className="sticky top-0 z-50 w-full max-w-full border-b bg-background/80 backdrop-blur-md">
          <div className="w-full max-w-7xl flex h-16 sm:h-20 items-center justify-between gap-2 px-3 sm:px-6 mx-auto">
            <Link to="/plaza" className="flex items-center gap-3 group min-w-0">
            {s.logo ? (
              <div className="h-10 w-10 sm:h-14 sm:w-14 aspect-square rounded-xl sm:rounded-2xl border border-border bg-card p-1 shadow-sm group-hover:scale-105 transition-transform shrink-0 flex items-center justify-center overflow-hidden">
                <img src={getProxyImageUrl(s.logo)} alt={s.name} className="h-full w-full object-contain" referrerPolicy="no-referrer" />
              </div>
            ) : (
                <div className="bg-primary p-2 rounded-xl shrink-0">
                  <Store className="h-6 w-6 text-white" />
                </div>
              )}
            </Link>
            <div className="flex items-center gap-2 sm:gap-4 shrink-0">
              <div className="hidden sm:block">
                <PWAInstallButton variant="header" />
              </div>
              <ThemeToggle />
            </div>
          </div>
        </header>
        <div className="flex-1 w-full py-16 sm:py-20 px-3 sm:px-6 max-w-md mx-auto text-center flex flex-col items-center justify-center">
          <div className="bg-green-100 h-20 w-20 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 className="h-10 w-10 text-green-600" />
          </div>
          <h1 className="text-3xl font-black text-foreground mb-2 tracking-tighter italic">¡Pedido Recibido!</h1>
          <p className="text-muted-foreground mb-4 font-medium">
            Gracias por tu compra en {s.name}. Nos pondremos en contacto contigo pronto {s.whatsappNumber ? `por WhatsApp (${s.whatsappNumber}) o teléfono` : 'por vía telefónica'} para coordinar el pago y la entrega.
          </p>

          {isDemoWhatsAppNumberOrStore(s.whatsappNumber, { id: currentStoreId, slug: store?.slug }) && (
            <div className="w-full p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-left text-xs text-amber-950 dark:text-amber-200 mb-5 leading-relaxed">
              <strong>Modo Demo vs. Tienda REAL:</strong> Este pedido se guardó localmente para que pruebes el comprobante y el seguimiento (<span className="font-mono font-bold">#{placedOrder?.orderNumber || 'PATI-DEMO'}</span>) sin cobro ni inventario real. En una <strong>Tienda REAL</strong>, se notifica al instante al comerciante, se descuenta stock real y se actualiza el estado de entrega en vivo.
            </div>
          )}

          {placedOrder && (
            <Card className="w-full border-2 border-slate-100 dark:border-slate-800 rounded-[2rem] p-6 mb-8 text-left bg-white dark:bg-slate-950 shadow-sm animate-in fade-in duration-300">
              <div className="flex justify-between items-start border-b pb-4 mb-4 border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="font-black text-xs text-slate-400 uppercase tracking-widest leading-none mb-1">Tu Factura</h3>
                  <span className="font-black text-xs text-primary uppercase">Orden #{placedOrder.orderNumber || placedOrder.id.substring(0, 8).toUpperCase()}</span>
                </div>
                <Badge className="bg-emerald-100/80 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-400 border-none font-black text-[9px] uppercase tracking-wider py-1 px-2 rounded-lg">RECIBIDO</Badge>
              </div>

              <div className="space-y-4 text-xs font-semibold text-slate-600 dark:text-slate-400 mb-6 border-b pb-4 border-slate-100 dark:border-slate-800">
                <div className="flex justify-between gap-2 min-w-0">
                  <span className="text-slate-400 uppercase text-[9px] font-black tracking-wider shrink-0">Cliente:</span>
                  <span className="text-slate-900 dark:text-white uppercase font-black min-w-0 text-right break-words">{placedOrder.customerName}</span>
                </div>
                <div className="flex justify-between gap-2 min-w-0">
                  <span className="text-slate-400 uppercase text-[9px] font-black tracking-wider shrink-0">Teléfono:</span>
                  <span className="font-black text-slate-900 dark:text-white min-w-0 text-right break-words">{placedOrder.customerPhone}</span>
                </div>
                <div className="flex justify-between gap-2 text-right min-w-0">
                  <span className="text-slate-400 uppercase text-[9px] font-black tracking-wider shrink-0">
                    {placedOrder.deliveryMethod === 'pickup' ? 'Entrega / Dir.:' : 'Dirección:'}
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white uppercase italic text-[11px] min-w-0 flex-1 text-right break-words">
                    {placedOrder.deliveryMethod === 'pickup'
                      ? (placedOrder.customerAddress ? `Recogida en tienda · ${placedOrder.customerAddress}` : 'Recogida en tienda')
                      : (placedOrder.customerAddress || 'Sin especificar')}
                  </span>
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <Button 
                  onClick={() => handleSendWhatsAppInvoice(placedOrder)}
                  className="w-full rounded-xl min-h-12 h-auto py-2.5 px-4 whitespace-normal text-center leading-tight bg-[#25D366] hover:bg-[#20BD5A] text-white font-black uppercase text-[11px] tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-[#25D366]/25 transition-all active:scale-95 cursor-pointer"
                >
                  <MessageCircle className="h-4 w-4 fill-white text-white shrink-0" />
                  <span>Enviar Detalles a la Tienda por WhatsApp</span>
                </Button>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <Button 
                    onClick={() => handleCopyWhatsAppMessage(placedOrder)}
                    variant="outline"
                    className="w-full rounded-xl h-11 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-black uppercase text-[10px] tracking-wider flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    {isCopiedWhatsApp ? (
                      <>
                        <CheckCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                        <span className="text-emerald-600">¡Copiado!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4 text-slate-500 shrink-0" />
                        <span>Copiar Mensaje</span>
                      </>
                    )}
                  </Button>

                  <Button 
                    onClick={() => handlePrintInvoice(placedOrder)}
                    className="w-full rounded-xl h-11 bg-slate-950 hover:bg-slate-900 text-white font-black uppercase text-[10px] tracking-wider flex items-center justify-center gap-1.5 shadow cursor-pointer"
                  >
                    <Printer className="h-4 w-4 text-indigo-400" />
                    Imprimir
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <Button 
                    onClick={() => {
                      exportSingleOrderPDF(placedOrder, s.name || 'Mi Tienda', s?.logo || store?.logo || store?.settings?.logo);
                      toast.success('¡Recibo de compra en PDF descargado!');
                    }}
                    variant="outline"
                    className="w-full rounded-xl h-11 border-indigo-200 dark:border-indigo-900/60 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 font-black uppercase text-[10px] tracking-wider flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    Recibo PDF
                  </Button>
                  <Button 
                    onClick={() => setIsThermalModalOpen(true)}
                    variant="outline"
                    className="w-full rounded-xl h-11 border-amber-500/30 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 font-black uppercase text-[10px] tracking-wider flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer"
                  >
                    <Printer className="h-4 w-4" />
                    Ticket 58/80mm
                  </Button>
                </div>
              </div>

              {placedOrder.referralCode && (
                <div className="mt-3">
                  <Button 
                    onClick={() => handleSendWhatsAppCommissionInvoice(placedOrder)}
                    className="w-full rounded-xl h-11 bg-amber-500 hover:bg-amber-600 text-white font-black uppercase text-[10px] tracking-wider flex items-center justify-center gap-1.5 shadow transition-all active:scale-95 duration-200"
                  >
                    <DollarSign className="h-4 w-4" />
                    Enviar Factura de Comisión a Socio
                  </Button>
                </div>
              )}
            </Card>
          )}

          <div className="flex flex-col sm:flex-row gap-3 w-full mt-4">
            <Button 
              size="lg" 
              variant="outline"
              className="flex-1 font-black h-12 rounded-2xl border-border gap-2"
              nativeButton={false}
              render={<Link to={`/seguir-pedido?order=${encodeURIComponent(placedOrder?.orderNumber || placedOrder?.id || '')}`} />}
            >
              <PackageSearch className="h-4 w-4 text-primary" />
              Seguir mi Pedido
            </Button>
            <Button 
              size="lg" 
              className="flex-1 font-black h-12 rounded-2xl shadow-xl shadow-primary/20 active:scale-95 transition-all"
              nativeButton={false}
              render={<Link to={catalogPath} />}
            >
              Volver al Catálogo
            </Button>
          </div>
        </div>

        <ThermalTicketModal
          isOpen={isThermalModalOpen}
          onClose={() => setIsThermalModalOpen(false)}
          order={placedOrder}
          storeSettings={s}
          storeName={s.name || store?.name}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-background text-foreground flex flex-col">
      <header className="sticky top-0 z-50 w-full max-w-full border-b bg-background/80 backdrop-blur-md mb-6 sm:mb-8">
        <div className="w-full max-w-7xl flex h-16 sm:h-20 items-center justify-between gap-2 px-3 sm:px-6 mx-auto">
          <Link to={catalogPath} className="flex items-center gap-2.5 sm:gap-3 group min-w-0 flex-1">
            {s.logo ? (
              <div className="h-10 w-10 sm:h-14 sm:w-14 aspect-square rounded-xl sm:rounded-2xl border border-border bg-card p-1 shadow-sm group-hover:scale-105 transition-transform shrink-0 flex items-center justify-center overflow-hidden">
                <img src={getProxyImageUrl(s.logo)} alt={s.name} className="h-full w-full object-contain" referrerPolicy="no-referrer" />
              </div>
            ) : (
              <div className="bg-primary p-2 rounded-xl shrink-0">
                <Store className="h-6 w-6 text-white" />
              </div>
            )}
            <div className="flex flex-col min-w-0">
              <span className="text-xs sm:text-sm font-black uppercase tracking-tight group-hover:text-primary transition-colors truncate"><BrandInlineText text={s.name || 'Tienda'} /></span>
              <span className="text-[9px] text-muted-foreground uppercase font-bold flex items-center gap-1 truncate">
                <Store className="h-2.5 w-2.5 text-amber-500 shrink-0" />
                <span className="truncate">Tienda en Plaza <span className="normal-case">PaTí</span></span>
              </span>
            </div>
          </Link>
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <div className="hidden md:block">
              <VpnStatusButton variant="header" />
            </div>
            <div className="hidden md:block">
              <PWAInstallButton variant="header" />
            </div>
            <ShepherdTourButton tourType="checkout" variant="header" label="Guía" className="hidden sm:inline-flex" />
            <ThemeToggle />
            {currentStoreId && (
              <SellerChat 
                storeId={currentStoreId} 
                storeName={s.name || 'Tienda'} 
                storeLogo={s.logo} 
                whatsappNumber={s.whatsappNumber}
                store={store}
              />
            )}
            <Button 
              variant="outline" 
              size="sm" 
              className="rounded-xl sm:rounded-2xl font-bold text-foreground border-border hover:bg-muted px-2.5 sm:px-4 h-9 sm:h-10 gap-1.5 shadow-xs transition-all active:scale-95 shrink-0 whitespace-nowrap"
              nativeButton={false}
              render={<Link to="/Cart" />}
            >
              <ArrowLeft className="h-4 w-4 text-amber-500 shrink-0" />
              <span className="hidden sm:inline">Volver al Carrito</span>
              <span className="sm:hidden text-xs">Carrito</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl px-3 sm:px-6 mx-auto pb-20">
        {isStoreUnavailableForPublic && (
          <div className="mb-6 p-4 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center gap-3 text-xs font-black text-amber-800 dark:text-amber-300">
            <Lock className="w-5 h-5 text-amber-600 shrink-0" />
            <span>
              {storeLaunchState === 'draft'
                ? 'Esta tienda está en preparación y aún no acepta pedidos públicos.'
                : 'Esta tienda está pausada o suspendida temporalmente y no acepta pedidos públicos.'}
            </span>
          </div>
        )}
        <div className="flex items-center gap-4 mb-6 sm:mb-8">
          <h1 className="text-3xl sm:text-4xl font-black text-foreground tracking-tighter break-words">Finalizar Compra</h1>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
          <div className="space-y-6">
            <Card className="border-none bg-card shadow-sm rounded-[2rem]">
              <CardHeader className="pb-2">
                <CardTitle className="text-xl font-black">
                  {s.affiliateSystemEnabled && s.affiliateMode === 'direct_sale' ? 'Tus Datos (Gestor / Socio)' : 'Tus Datos'}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form id="checkout-form" onSubmit={handleSubmit(onSubmit)} className="space-y-5">
                  <div className="space-y-2">
                    <Label htmlFor="name" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">
                      {s.affiliateSystemEnabled && s.affiliateMode === 'direct_sale' ? 'Tu Nombre (Gestor)' : 'Nombre Completo'}
                    </Label>
                    <Input 
                      id="name" 
                      placeholder={s.affiliateSystemEnabled && s.affiliateMode === 'direct_sale' ? "Tu nombre o apodo de socio" : "Ej. Juan Pérez"} 
                      {...register('name')}
                      className={cn(
                        "h-12 bg-muted/50 border-border rounded-xl px-4 font-medium",
                        errors.name && 'border-destructive ring-destructive/20'
                      )}
                    />
                    {errors.name && <p className="text-[10px] text-destructive font-bold ml-1">{errors.name.message}</p>}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="phone" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">
                      {s.affiliateSystemEnabled && s.affiliateMode === 'direct_sale' ? 'Tu Teléfono (Gestor)' : 'Teléfono / WhatsApp'}
                    </Label>
                    <Input 
                      id="phone" 
                      placeholder="Ej. +53 52345678" 
                      {...register('phone')}
                      className={cn(
                        "h-12 bg-muted/50 border-border rounded-xl px-4 font-medium",
                        errors.phone && 'border-destructive ring-destructive/20'
                      )}
                    />
                    {errors.phone && <p className="text-[10px] text-destructive font-bold ml-1">{errors.phone.message}</p>}
                  </div>
                  {!(s.affiliateSystemEnabled && s.affiliateMode === 'direct_sale') && (
                    <div className="space-y-2">
                      <Label htmlFor="address" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Dirección de Entrega</Label>
                      <Input 
                        id="address" 
                        placeholder="Calle, No, Entre calles, Municipio" 
                        {...register('address')}
                        className={cn(
                          "h-12 bg-muted/50 border-border rounded-xl px-4 font-medium",
                          errors.address && 'border-destructive ring-destructive/20'
                        )}
                      />
                      {errors.address && <p className="text-[10px] text-destructive font-bold ml-1">{errors.address.message}</p>}
                      <p className="text-[10px] text-muted-foreground font-semibold italic ml-1">
                        {deliveryMethod === 'pickup' 
                          ? "* Recogida en tienda activa. Si escribiste tu dirección, se conservará intacta en tu pedido." 
                          : "* Especifica tu dirección completa para la entrega a domicilio."}
                      </p>
                    </div>
                  )}

                  {s.homeDeliveryEnabled !== false && (
                    <div className="space-y-4 p-5 sm:p-6 bg-slate-50 dark:bg-slate-900/60 border-2 border-slate-200 dark:border-slate-800 rounded-3xl shadow-sm">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-border/60">
                        <div>
                          <Label className="text-sm font-black uppercase tracking-wider text-foreground">
                            ¿Cómo deseas recibir tu compra?
                          </Label>
                          <p className="text-xs text-muted-foreground font-semibold mt-0.5">
                            Selecciona una de las dos opciones para continuar:
                          </p>
                        </div>
                        <div className={cn(
                          "inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider shadow-sm border-2",
                          deliveryMethod === 'delivery'
                            ? "bg-amber-500 text-slate-950 border-amber-600"
                            : "bg-emerald-600 text-white border-emerald-700"
                        )}>
                          <span>Opción activa:</span>
                          <span>{deliveryMethod === 'delivery' ? '🚚 Envío a Casa' : '📦 Recogida en Tienda'}</span>
                        </div>
                      </div>
                      
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
                        {/* Opción 1: Recogida en Tienda */}
                        <button
                          id="btn-delivery-pickup"
                          type="button"
                          className={cn(
                            "relative flex flex-col items-start p-4 sm:p-5 rounded-2xl border-3 transition-all text-left gap-3 cursor-pointer",
                            deliveryMethod === 'pickup'
                              ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-600 dark:border-emerald-400 shadow-xl ring-4 ring-emerald-500/20 text-slate-950 dark:text-white"
                              : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-emerald-500/60 hover:bg-emerald-50/20"
                          )}
                          onClick={() => handlesSetDeliveryMethodCustom('pickup')}
                        >
                          <div className="w-full flex items-center justify-between">
                            <div className={cn(
                              "p-2.5 rounded-xl flex items-center justify-center transition-colors",
                              deliveryMethod === 'pickup' ? "bg-emerald-600 text-white shadow-md" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                            )}>
                              <MapPin className="h-6 w-6 stroke-[2.5]" />
                            </div>
                            <div className="flex items-center">
                              {deliveryMethod === 'pickup' ? (
                                <span className="flex items-center gap-1.5 bg-emerald-600 text-white text-xs font-black uppercase tracking-wider px-3 py-1 rounded-full shadow-md animate-in zoom-in-75 duration-150">
                                  <Check className="h-4 w-4 stroke-[3]" /> Seleccionado
                                </span>
                              ) : (
                                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 px-2.5 py-1 rounded-full border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800">
                                  Elegir esta opción
                                </span>
                              )}
                            </div>
                          </div>
                          
                          <div>
                            <span className={cn(
                              "font-black text-base block leading-tight",
                              deliveryMethod === 'pickup' ? "text-emerald-700 dark:text-emerald-300" : "text-slate-900 dark:text-slate-100"
                            )}>
                              Recogida en Tienda
                            </span>
                            <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 mt-1 block uppercase tracking-wide">
                              GRATIS • Sin costo adicional
                            </span>
                          </div>
                          
                          <p className="text-xs text-muted-foreground font-medium leading-relaxed">
                            Retiras tu pedido directamente en el local físico o tienda. No pagarás gastos de mensajería.
                          </p>
                        </button>
                        
                        {/* Opción 2: Envío a Casa / A Domicilio */}
                        <button
                          id="btn-delivery-home"
                          type="button"
                          className={cn(
                            "relative flex flex-col items-start p-4 sm:p-5 rounded-2xl border-3 transition-all text-left gap-3 cursor-pointer",
                            deliveryMethod === 'delivery'
                              ? "bg-amber-50 dark:bg-amber-950/40 border-amber-500 dark:border-amber-400 shadow-xl ring-4 ring-amber-500/20 text-slate-950 dark:text-white"
                              : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-amber-500/60 hover:bg-amber-50/20"
                          )}
                          onClick={() => handlesSetDeliveryMethodCustom('delivery')}
                        >
                          <div className="w-full flex items-center justify-between">
                            <div className={cn(
                              "p-2.5 rounded-xl flex items-center justify-center transition-colors",
                              deliveryMethod === 'delivery' ? "bg-amber-500 text-slate-950 shadow-md" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                            )}>
                              <Truck className="h-6 w-6 stroke-[2.5]" />
                            </div>
                            <div className="flex items-center">
                              {deliveryMethod === 'delivery' ? (
                                <span className="flex items-center gap-1.5 bg-amber-500 text-slate-950 text-xs font-black uppercase tracking-wider px-3 py-1 rounded-full shadow-md animate-in zoom-in-75 duration-150">
                                  <Check className="h-4 w-4 stroke-[3]" /> Seleccionado
                                </span>
                              ) : (
                                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 px-2.5 py-1 rounded-full border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800">
                                  Elegir esta opción
                                </span>
                              )}
                            </div>
                          </div>
                          
                          <div>
                            <span className={cn(
                              "font-black text-base block leading-tight",
                              deliveryMethod === 'delivery' ? "text-amber-700 dark:text-amber-300" : "text-slate-900 dark:text-slate-100"
                            )}>
                              Envío a Casa / Domicilio
                            </span>
                            <span className="text-xs font-black text-amber-700 dark:text-amber-300 mt-1 block">
                              {deliveryPricingMode === 'distance'
                                ? `Base $${(s.homeDeliveryBasePrice ?? 200).toLocaleString()} + $${s.homeDeliveryPricePerKm ?? 50}/km`
                                : s.homeDeliveryPriceType === 'fixed' 
                                ? `$${(s.homeDeliveryPrice ?? 0).toLocaleString()} ${s.mainCurrency || 'CUP'}` 
                                : (s.homeDeliveryPriceType === 'by_zone' ? (selectedZone ? `$${selectedZone.price.toLocaleString()} (${selectedZone.name})` : 'Varias Zonas') : 'Por Consultar')}
                            </span>
                          </div>
                          
                          <p className="text-xs text-muted-foreground font-medium leading-relaxed">
                            Un mensajero te lleva el pedido directamente a la dirección especificada en tu pedido.
                          </p>
                        </button>
                      </div>

                      {deliveryMethod === 'delivery' && (
                        <div className="mt-4 space-y-4 animate-in slide-in-from-top-2 duration-200">
                          {/* Selector de modo si la tienda tiene zonas configuradas */}
                          {s.homeDeliveryZones && s.homeDeliveryZones.length > 0 && (
                            <div className="flex items-center p-1 bg-muted rounded-xl gap-1 text-xs font-bold">
                              <button
                                type="button"
                                onClick={() => setDeliveryPricingMode('distance')}
                                className={cn(
                                  "flex-1 py-1.5 px-3 rounded-lg transition-all text-center flex items-center justify-center gap-1.5",
                                  deliveryPricingMode === 'distance'
                                    ? "bg-card text-foreground shadow-sm font-black"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                <Truck className="h-3.5 w-3.5 text-amber-500" />
                                <span>Por Distancia (Km)</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeliveryPricingMode('zone')}
                                className={cn(
                                  "flex-1 py-1.5 px-3 rounded-lg transition-all text-center flex items-center justify-center gap-1.5",
                                  deliveryPricingMode === 'zone'
                                    ? "bg-card text-foreground shadow-sm font-black"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                <MapPin className="h-3.5 w-3.5 text-primary" />
                                <span>Por Zona / Municipio</span>
                              </button>
                            </div>
                          )}

                          {/* Modo Distancia (Km) */}
                          {deliveryPricingMode === 'distance' && (
                            <DeliveryRateCalculator
                              basePrice={s.homeDeliveryBasePrice ?? s.homeDeliveryPrice ?? 200}
                              pricePerKm={s.homeDeliveryPricePerKm ?? 50}
                              currency={s.mainCurrency || 'CUP'}
                              maxDistanceKm={s.homeDeliveryMaxDistance ?? 30}
                              storeLocation={store?.location}
                              customerCoordinates={customerCoords}
                              onRateCalculated={handleRateCalculated}
                            />
                          )}

                          {/* Modo Zonas */}
                          {deliveryPricingMode === 'zone' && s.homeDeliveryZones && s.homeDeliveryZones.length > 0 && (
                            <div className="space-y-2 p-4 bg-[#F59E0B]/5 rounded-xl border border-[#F59E0B]/15">
                              <Label htmlFor="delivery-zone" className="text-[10px] font-black uppercase tracking-widest text-[#F59E0B] ml-1">Elegir Zona / Reparto de Entrega</Label>
                              <select
                                id="delivery-zone"
                                className="w-full h-11 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 text-xs font-black uppercase text-foreground focus:ring-2 focus:ring-[#F59E0B] outline-none"
                                value={selectedZone?.name || ''}
                                onChange={(e) => {
                                  const zone = (s.homeDeliveryZones || []).find((z: any) => z.name === e.target.value);
                                  setSelectedZone(zone || null);
                                }}
                              >
                                <option value="">-- Elige tu Zona / Municipio --</option>
                                {(s.homeDeliveryZones || []).map((zone: any) => (
                                  <option key={zone.name} value={zone.name}>
                                    {zone.name} (+${zone.price.toLocaleString()} {s.mainCurrency || 'CUP'})
                                  </option>
                                ))}
                              </select>
                              <p className="text-[9px] text-[#F59E0B] font-bold uppercase italic px-1">
                                * El costo de esta zona se sumará automáticamente al total de tu factura.
                              </p>
                            </div>
                          )}

                          {/* Validador de Dirección y Detección GPS */}
                          <CheckoutLocationValidator
                            homeDeliveryZones={s.homeDeliveryZones}
                            initialAddress={getValues('address') || ''}
                            onAddressChange={(newAddr) => setValue('address', newAddr)}
                            onLocationValidated={(locResult) => {
                              if (locResult.coordinates) {
                                setCustomerCoords(locResult.coordinates);
                              }
                              if (locResult.matchedZone && s.homeDeliveryZones) {
                                const foundZone = s.homeDeliveryZones.find((z: any) => z.name.toLowerCase() === locResult.matchedZone?.toLowerCase());
                                if (foundZone) setSelectedZone(foundZone);
                              }
                            }}
                          />

                          <div className="p-4 bg-[#F59E0B]/5 rounded-2xl text-xs space-y-2 border border-[#F59E0B]/10">
                            <span className="font-black text-[9px] uppercase tracking-widest text-[#F59E0B] block">Cobertura de Envío:</span>
                            <p className="text-muted-foreground font-medium whitespace-pre-line leading-relaxed italic">
                              {deliveryPricingMode === 'distance'
                                ? `Tarifa base $${(s.homeDeliveryBasePrice ?? 200).toLocaleString()} ${s.mainCurrency || 'CUP'} + $${s.homeDeliveryPricePerKm ?? 50}/km recorrido (radio máx. ${s.homeDeliveryMaxDistance ?? 30} km).`
                                : s.homeDeliveryPriceType === 'by_zone' && s.homeDeliveryZones && s.homeDeliveryZones.length > 0
                                ? s.homeDeliveryZones.map((z: any) => `${z.name} ($${z.price})`).join(', ')
                                : `"${s.homeDeliveryPlaces || 'Zonas a consultar con el vendedor'}"`}
                            </p>
                            {s.homeDeliveryPriceType === 'consult' && (
                              <p className="text-[10px] text-amber-600 dark:text-amber-500 font-bold uppercase mt-2">
                                * El costo exacto se definirá vía WhatsApp al coordinar la compra.
                              </p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {s.affiliateSystemEnabled && (
                    <div className="space-y-4 p-4 bg-amber-50/50 dark:bg-amber-900/10 rounded-2xl border border-amber-100 dark:border-amber-900/30">
                      <div>
                        <Label htmlFor="referralCode" className="text-[10px] font-black uppercase tracking-widest text-amber-600 ml-1">
                          {s.affiliateMode === 'direct_sale' ? 'Código de Socio / Gestor' : 'Código de Invitación (Opcional)'}
                        </Label>
                        <Input 
                          id="referralCode" 
                          placeholder={s.affiliateMode === 'direct_sale' ? "TU CÓDIGO DE GESTOR" : "Socio123..."}
                          {...register('referralCode')}
                          className="h-10 bg-white border-amber-100 rounded-xl px-4 font-bold uppercase text-xs mt-1"
                        />
                        <p className="text-[9px] text-amber-500 font-bold uppercase italic px-1 mt-1">
                          {s.affiliateMode === 'direct_sale' 
                            ? '* Obligatorio si compras para un cliente final' 
                            : '* Introduce el código si alguien te recomendó'}
                        </p>
                      </div>

                      {s.affiliateMode === 'direct_sale' && (
                        <div className="space-y-3 pt-3 border-t border-amber-100/50 dark:border-amber-900/50 animate-in fade-in duration-300">
                          <span className="text-xs font-black uppercase tracking-widest text-[#F59E0B] block">
                            📦 Datos del Cliente Final (Entrega)
                          </span>
                          
                          <div className="space-y-1">
                            <Label htmlFor="finalCustomerName" className="text-[9px] font-black uppercase tracking-widest text-slate-500 ml-1">
                              Nombre Completo del Cliente Final
                            </Label>
                            <Input 
                              id="finalCustomerName" 
                              placeholder="Ej. María Rodríguez" 
                              {...register('finalCustomerName')}
                              className="h-10 bg-white border-slate-200 rounded-xl px-4 font-bold text-xs"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label htmlFor="finalCustomerPhone" className="text-[9px] font-black uppercase tracking-widest text-slate-500 ml-1">
                              Teléfono / WhatsApp de Entrega
                            </Label>
                            <Input 
                              id="finalCustomerPhone" 
                              placeholder="Ej. +53 58765432" 
                              {...register('finalCustomerPhone')}
                              className="h-10 bg-white border-slate-200 rounded-xl px-4 font-bold text-xs"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label htmlFor="finalCustomerAddress" className="text-[9px] font-black uppercase tracking-widest text-slate-500 ml-1">
                              Dirección de Entrega del Cliente Final
                            </Label>
                            <Input 
                              id="finalCustomerAddress" 
                              placeholder="Calle, No, Entre calles, Municipio (o especifique recogida)" 
                              {...register('finalCustomerAddress')}
                              className="h-10 bg-white border-slate-200 rounded-xl px-4 font-bold text-xs"
                            />
                            <p className="text-[9px] text-slate-400 font-semibold italic ml-1 leading-tight">
                              * Donde la tienda debe entregar. Deja vacío si se recoge directamente.
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label htmlFor="notes" className="text-xs font-bold uppercase tracking-widest text-muted-foreground ml-1">Notas adicionales (opcional)</Label>
                    <Input 
                      id="notes" 
                      placeholder="Ej. Tocar el timbre fuerte" 
                      {...register('notes')}
                      className="h-12 bg-muted/50 border-border rounded-xl px-4 font-medium"
                    />
                  </div>
                </form>
              </CardContent>
            </Card>

            <Card className="border-none bg-accent/5 shadow-sm rounded-[2rem]">
              <CardHeader className="pb-2">
                <CardTitle className="text-lg font-black uppercase tracking-tighter text-accent-foreground flex items-center justify-between">
                  <span>Método de Pago</span>
                  <Badge variant="outline" className="font-bold border-amber-500/30 text-amber-600 bg-amber-50 dark:bg-amber-950/20 text-[10px]">
                    Formas de Pago
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground space-y-4">
                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase tracking-widest text-foreground ml-1">
                    Selecciona tu forma de pago preferida:
                  </Label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedPaymentMethod('transfer')}
                      className={cn(
                        "p-3 rounded-2xl border-2 font-black text-xs flex flex-col items-center justify-center gap-1.5 transition-all",
                        selectedPaymentMethod === 'transfer'
                          ? "bg-primary/10 border-primary text-primary shadow-sm"
                          : "bg-background border-slate-200 dark:border-slate-800 text-slate-500 hover:border-slate-300"
                      )}
                    >
                      <ReceiptText className="h-5 w-5" />
                      <span>Transferencia</span>
                      <span className="text-[9px] font-bold text-slate-400">Transfermóvil / Enzona</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedPaymentMethod('zelle')}
                      className={cn(
                        "p-3 rounded-2xl border-2 font-black text-xs flex flex-col items-center justify-center gap-1.5 transition-all",
                        selectedPaymentMethod === 'zelle'
                          ? "bg-amber-500/10 border-amber-500 text-amber-600 dark:text-amber-400 shadow-sm"
                          : "bg-background border-slate-200 dark:border-slate-800 text-slate-500 hover:border-slate-300"
                      )}
                    >
                      <DollarSign className="h-5 w-5 text-amber-500" />
                      <span>Zelle (USD)</span>
                      <span className="text-[9px] font-bold text-slate-400">Dólares Zelle Directo</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedPaymentMethod('cash')}
                      className={cn(
                        "p-3 rounded-2xl border-2 font-black text-xs flex flex-col items-center justify-center gap-1.5 transition-all",
                        selectedPaymentMethod === 'cash'
                          ? "bg-emerald-500/10 border-emerald-500 text-emerald-600 dark:text-emerald-400 shadow-sm"
                          : "bg-background border-slate-200 dark:border-slate-800 text-slate-500 hover:border-slate-300"
                      )}
                    >
                      <ShoppingBag className="h-5 w-5 text-emerald-500" />
                      <span>Efectivo</span>
                      <span className="text-[9px] font-bold text-slate-400">Pago en Mano</span>
                    </button>
                  </div>
                </div>

                {selectedPaymentMethod === 'zelle' && (
                  <div className="space-y-2 p-4 bg-amber-50 dark:bg-amber-950/30 rounded-2xl border border-amber-200 dark:border-amber-900/50 text-foreground animate-in fade-in duration-200">
                    <p className="font-black border-b border-amber-200/60 dark:border-amber-900/60 pb-1 text-xs uppercase tracking-widest text-amber-700 dark:text-amber-400 flex items-center gap-2">
                      <DollarSign className="h-4 w-4 text-amber-500" />
                      <span>Procedimiento de Pago ZELLE:</span>
                    </p>
                    {s.zelleAccount && (
                      <p className="text-xs font-black text-amber-800 dark:text-amber-300">
                        Cuenta Zelle oficial: {s.zelleAccount}
                      </p>
                    )}
                    <p className="whitespace-pre-wrap text-xs leading-relaxed font-medium">
                      {s.zelleInstructions || 'Realiza tu pago vía Zelle en USD según las instrucciones de la tienda. Confirma los detalles vía WhatsApp antes de transferir.'}
                    </p>
                  </div>
                )}

                {selectedPaymentMethod === 'transfer' && (
                  <div className="space-y-2 p-4 bg-primary/5 rounded-2xl border border-primary/10 text-foreground animate-in fade-in duration-200">
                    <p className="font-black border-b border-primary/20 pb-1 text-xs uppercase tracking-widest text-primary">Instrucciones de Transferencia Bancaria (CUP / MLC):</p>
                    <p className="whitespace-pre-wrap text-xs leading-relaxed font-medium">{s.cupPaymentInstructions || 'Transferir vía Transfermóvil o Enzona a la cuenta bancaria de la tienda.'}</p>
                    {totalMLC > 0 && s.mlcPaymentInstructions && (
                      <p className="whitespace-pre-wrap text-xs leading-relaxed font-medium mt-2 pt-2 border-t border-primary/10">{s.mlcPaymentInstructions}</p>
                    )}
                  </div>
                )}

                {selectedPaymentMethod === 'cash' && (
                  <div className="space-y-2 p-4 bg-emerald-50 dark:bg-emerald-950/30 rounded-2xl border border-emerald-200 dark:border-emerald-900/50 text-foreground animate-in fade-in duration-200">
                    <p className="font-black border-b border-emerald-200/60 dark:border-emerald-900/60 pb-1 text-xs uppercase tracking-widest text-emerald-700 dark:text-emerald-400">Pago en Efectivo (Cash):</p>
                    <p className="whitespace-pre-wrap text-xs leading-relaxed font-medium">Puedes realizar el pago en efectivo directamente al repartidor o al momento de recoger la mercancía en la tienda.</p>
                  </div>
                )}

                <div className="pt-4 border-t border-accent/10">
                  <p className="font-bold text-foreground mb-1 text-xs uppercase tracking-tighter italic">
                    ¿Cómo funciona el proceso?
                  </p>
                  <p className="text-xs leading-relaxed">
                    Al confirmar, recibiremos tu solicitud indicando que pagarás por <span className="font-black uppercase text-primary">{selectedPaymentMethod === 'zelle' ? 'Zelle (USD)' : selectedPaymentMethod === 'cash' ? 'Efectivo' : 'Transferencia'}</span>. Te contactaremos por <span className="font-bold text-primary">WhatsApp ({s.whatsappNumber})</span> para coordinar.
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-6">
            <Card className="border-none bg-card shadow-xl rounded-[2.5rem] overflow-hidden sticky top-28">
              <div className="bg-primary p-6 text-primary-foreground">
                <CardTitle className="text-2xl font-black tracking-tighter">Resumen del Pedido</CardTitle>
              </div>
              <CardContent className="p-8 space-y-6">
                <div className="max-h-60 overflow-y-auto space-y-4 pr-2">
                  {items.map((item) => (
                    <div key={`${item.productId}-${item.packagingName || 'base'}`} className="flex justify-between items-start gap-4">
                      <div className="flex flex-col">
                        <span className="text-foreground font-bold text-sm leading-tight">
                          {item.quantity}x {item.name}
                        </span>
                        {item.packagingName && (
                          <span className="text-[9px] text-primary font-black uppercase tracking-widest mt-0.5">
                            {cleanPackagingName(item.packagingName)}
                          </span>
                        )}
                      </div>
                      <span className="font-black text-sm whitespace-nowrap">
                        {roundToExactCurrency(item.price * (item.packagingQuantity || 1) * item.quantity).toLocaleString()} <span className="text-[9px]">{item.currency}</span>
                      </span>
                    </div>
                  ))}
                </div>
                <div className="border-t border-border pt-6 space-y-3">
                  {(rawTotalCUP > 0 || rawTotalMLC > 0) && (
                    <div className="flex justify-between items-center text-xs font-bold text-muted-foreground pb-2 border-b border-dashed border-border/50">
                      <span>Subtotal</span>
                      <span>
                        {rawTotalCUP > 0 && `$${rawTotalCUP.toLocaleString()} CUP `}
                        {rawTotalMLC > 0 && `$${rawTotalMLC.toLocaleString()} MLC`}
                      </span>
                    </div>
                  )}

                  {appliedCoupon && (discountAmountCUP > 0 || discountAmountMLC > 0) && (
                    <div className="flex justify-between items-center text-xs font-black text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 rounded-lg border border-emerald-100 dark:border-emerald-900/50">
                      <span className="flex items-center gap-1">
                        <Tag className="h-3 w-3" /> Cupón ({appliedCoupon.code})
                      </span>
                      <span>
                        {discountAmountCUP > 0 && `- $${discountAmountCUP.toLocaleString()} CUP `}
                        {discountAmountMLC > 0 && `- $${discountAmountMLC.toLocaleString()} MLC`}
                      </span>
                    </div>
                  )}

                  {/* Modalidad de Entrega */}
                  <div className="flex justify-between items-center text-xs font-bold text-muted-foreground pb-2 border-b border-dashed border-border/50">
                    <span>Modalidad de Entrega</span>
                    <span className={cn(
                      "font-black flex items-center gap-1",
                      deliveryMethod === 'delivery' ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"
                    )}>
                      {deliveryMethod === 'delivery' ? '🚚 Envío a Casa' : '📦 Recogida (Gratis)'}
                    </span>
                  </div>

                  {deliveryMethod === 'delivery' && (
                    <div className="flex justify-between items-center text-xs font-bold text-muted-foreground pb-2 border-b border-dashed border-border/50 animate-in fade-in">
                      <span>
                        Costo de Envío{' '}
                        {deliveryPricingMode === 'distance' && deliveryCalculation
                          ? `(${deliveryCalculation.distanceKm.toFixed(1)} km)`
                          : selectedZone
                          ? `(${selectedZone.name})`
                          : ''}
                      </span>
                      <span className="font-black text-foreground">
                        {deliveryPricingMode === 'distance'
                          ? `$${(deliveryCalculation ? deliveryCalculation.totalCost : (s.homeDeliveryBasePrice || s.homeDeliveryPrice || 200)).toLocaleString()} ${s.mainCurrency || 'CUP'}`
                          : deliveryPricingMode === 'fixed'
                          ? `$${(s.homeDeliveryPrice || 0).toLocaleString()} ${s.mainCurrency || 'CUP'}`
                          : deliveryPricingMode === 'zone'
                          ? (selectedZone 
                              ? `$${selectedZone.price.toLocaleString()} ${s.mainCurrency || 'CUP'}`
                              : 'Elige una Zona')
                          : 'A consultar'}
                      </span>
                    </div>
                  )}

                  {finalTotalCUP > 0 && (
                    <div className="flex justify-between items-center font-black text-xl pt-2">
                      <span className="text-muted-foreground text-xs uppercase tracking-widest">Total CUP</span>
                      <span className="text-foreground">{finalTotalCUP.toLocaleString()} <span className="text-sm">CUP</span></span>
                    </div>
                  )}
                  {finalTotalMLC > 0 && (
                    <div className="flex justify-between items-center font-black text-xl pt-2">
                      <span className="text-muted-foreground text-xs uppercase tracking-widest">Total MLC</span>
                      <span className="text-foreground">{finalTotalMLC.toLocaleString()} <span className="text-sm">MLC</span></span>
                    </div>
                  )}
                  {finalTotalCUP === 0 && finalTotalMLC === 0 && (
                    <div className="flex justify-between items-center font-black text-xl pt-2">
                      <span className="text-muted-foreground text-xs uppercase tracking-widest">Total</span>
                      <span className="text-foreground">0 <span className="text-sm">CUP</span></span>
                    </div>
                  )}

                  {/* Loyalty Points Toggle + Global Store Currency Payment Selector */}
                  {loyaltyBalance > 0 && maxLoyaltyRedemption.maxPoints > 0 && (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-black text-amber-800 dark:text-amber-300 flex items-center gap-1">
                          <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" /> {loyaltyBalance} pts disponibles
                        </span>
                        <span className="text-[10px] text-amber-700 dark:text-amber-400">
                          Canjear {maxLoyaltyRedemption.maxPoints} pts (-${maxLoyaltyRedemption.discountCUP.toLocaleString()} CUP · 1 pt = ${maxLoyaltyRedemption.cupValuePerPoint.toLocaleString()} CUP)
                        </span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant={useLoyaltyPoints ? 'default' : 'outline'}
                        onClick={() => {
                          const next = !useLoyaltyPoints;
                          setUseLoyaltyPoints(next);
                          if (currentStoreId) sessionStorage.setItem(`pati_use_loyalty_${currentStoreId}`, String(next));
                        }}
                        className="h-7 text-[10px] font-black rounded-lg shrink-0"
                      >
                        {useLoyaltyPoints ? 'Aplicado ✓' : 'Canjear'}
                      </Button>
                    </div>
                  )}
                  {estimatedPointsEarned > 0 && (
                    <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400 text-center">
                      🌟 Ganarás +{estimatedPointsEarned} puntos PaTí al confirmar (1 pt = ${maxLoyaltyRedemption.cupValuePerPoint.toLocaleString()} CUP en {s.name})
                    </p>
                  )}

                  <div className="p-3.5 rounded-2xl bg-indigo-500/5 border border-indigo-500/20 space-y-2">
                    <Label htmlFor="checkout-payment-currency" className="text-[10px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                      <Coins className="h-3.5 w-3.5" /> Moneda de Pago Preferida (Tasa Tienda)
                    </Label>
                    <select
                      id="checkout-payment-currency"
                      value={preferredCurrency}
                      onChange={(e) => {
                        const val = e.target.value as Currency | 'NATIVE';
                        setPreferredCurrency(val);
                        if (currentStoreId) sessionStorage.setItem(`pati_payment_currency_${currentStoreId}`, val);
                      }}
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
                      <div className="flex items-center justify-between text-xs font-black text-indigo-700 dark:text-indigo-300 pt-1">
                        <span>Equivalente convertido:</span>
                        <span className="text-base">${conversionResult.convertedTotal.toLocaleString()} {conversionResult.paymentCurrency}</span>
                      </div>
                    )}
                  </div>
                </div>
                <Button 
                  id="btn-checkout-submit-whatsapp"
                  type="button"
                  onClick={() => {
                    if (isStoreUnavailableForPublic) {
                      toast.error('Esta tienda aún no acepta pedidos públicos.');
                      return;
                    }
                    handleSubmit((data) => processCheckoutForm(data, 'whatsapp'))();
                  }}
                  disabled={isSubmitting || isStoreUnavailableForPublic}
                  className="w-full min-h-14 h-auto py-3 px-4 whitespace-normal text-center leading-tight text-sm sm:text-base font-black mt-4 rounded-2xl bg-[#25D366] hover:bg-[#20BD5A] text-white shadow-xl shadow-[#25D366]/25 hover:shadow-2xl hover:shadow-[#25D366]/35 active:scale-95 transition-all flex items-center justify-center gap-2.5 cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin shrink-0" />
                      <span>Procesando pedido...</span>
                    </>
                  ) : (
                    <>
                      <MessageCircle className="h-5 w-5 fill-white text-white shrink-0" />
                      <span>Confirmar y Enviar por WhatsApp</span>
                    </>
                  )}
                </Button>

                <Button 
                  id="btn-checkout-submit-platform"
                  type="button"
                  variant="outline"
                  onClick={() => {
                    if (isStoreUnavailableForPublic) {
                      toast.error('Esta tienda aún no acepta pedidos públicos.');
                      return;
                    }
                    handleSubmit((data) => processCheckoutForm(data, 'standard'))();
                  }}
                  disabled={isSubmitting || isStoreUnavailableForPublic}
                  className="w-full min-h-11 h-auto py-2.5 px-4 whitespace-normal text-center leading-tight text-xs font-black mt-2 rounded-2xl border-border hover:bg-muted/80 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Confirmar sólo en la Plataforma Web</span>
                </Button>

                <div className="text-center pt-1">
                  <span className="text-[10px] text-muted-foreground font-bold uppercase tracking-[0.2em] break-words">Compra Segura • <BrandInlineText text={s.name} /></span>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>

      <Dialog open={isConfirmModalOpen} onOpenChange={setIsConfirmModalOpen}>
        <DialogContent className="w-[95vw] max-w-[calc(100vw-1rem)] sm:max-w-[600px] max-h-[92dvh] overflow-y-auto overflow-x-hidden rounded-3xl sm:rounded-[2.5rem] p-4 sm:p-7">
          <DialogHeader className="pr-8 min-w-0">
            <div className="flex items-center gap-3 mb-1 min-w-0">
              <PaTiEmblem size="sm" className="h-11 w-11 sm:h-12 sm:w-12 shrink-0" />
              <div className="min-w-0 flex-1">
                <DialogTitle className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight leading-tight break-words">
                  Confirmación de tu Pedido PaTí
                </DialogTitle>
                <DialogDescription className="text-xs font-semibold text-slate-500 mt-0.5 leading-snug">
                  Revisa los productos, aplica tu cupón de descuento y confirma la compra.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {formData && (
            <div className="space-y-5 py-2 min-w-0 max-w-full">
              {/* Resumen Detallado de Productos */}
              <div className="space-y-3 bg-slate-50 dark:bg-slate-900/60 p-3.5 sm:p-5 rounded-2xl border border-slate-100 dark:border-slate-800 min-w-0">
                <h4 className="text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest flex items-center gap-2 flex-wrap">
                  <PaTiEmblem size="xs" className="h-4 w-4 rounded shrink-0" />
                  <span>Detalle del Carrito <span className="normal-case">PaTí</span> ({items.reduce((acc, i) => acc + i.quantity, 0)} productos)</span>
                </h4>
                <div className="max-h-52 overflow-y-auto space-y-2.5 pr-1 divide-y divide-slate-100 dark:divide-slate-800/80 min-w-0">
                  {items.map((item, idx) => (
                    <div key={idx} className="pt-2 first:pt-0 flex justify-between items-start gap-2 text-xs sm:text-sm min-w-0">
                      <div className="flex flex-col pr-2 min-w-0 flex-1">
                        <span className="font-bold text-slate-800 dark:text-slate-200 break-words">
                          {item.quantity}x {item.name}
                        </span>
                        {item.packagingName && (
                          <span className="text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-400 break-words">
                            Empaque: {cleanPackagingName(item.packagingName)}
                          </span>
                        )}
                        <span className="text-[10px] text-slate-400 font-medium">
                          ${item.price.toLocaleString()} {item.currency} c/u
                        </span>
                      </div>
                      <span className="font-black text-slate-900 dark:text-white whitespace-nowrap shrink-0">
                        ${roundToExactCurrency(item.price * (item.packagingQuantity || 1) * item.quantity).toLocaleString()} <span className="text-[10px]">{item.currency}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Sección de Cupones de Descuento Simulados */}
              <div className="p-3.5 sm:p-5 rounded-2xl bg-gradient-to-br from-indigo-50/60 to-purple-50/60 dark:from-indigo-950/30 dark:to-purple-950/30 border border-indigo-100 dark:border-indigo-900/40 space-y-3 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-black text-indigo-900 dark:text-indigo-300 uppercase tracking-widest flex items-center gap-2">
                    <Tag className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span>Cupón de Descuento</span>
                  </h4>
                  <Badge variant="outline" className="text-[9px] font-black uppercase bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 shrink-0">
                    Promociones <span className="normal-case">PaTí</span>
                  </Badge>
                </div>

                {appliedCoupon ? (
                  <div className="flex items-center justify-between gap-2 p-3 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl min-w-0">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="p-1.5 bg-emerald-500 text-white rounded-lg shrink-0">
                        <Check className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-black text-xs text-emerald-900 dark:text-emerald-200 uppercase break-all">
                            CUPÓN: {appliedCoupon.code}
                          </span>
                          <Badge className="bg-emerald-600 text-white font-black text-[9px] uppercase px-1.5 py-0 shrink-0">
                            {appliedCoupon.discountPercent
                              ? `-${appliedCoupon.discountPercent}%`
                              : appliedCoupon.discountFixedMLC
                              ? `-$${appliedCoupon.discountFixedMLC} MLC`
                              : `-$${appliedCoupon.discountFixedCUP || 0} CUP`}
                          </Badge>
                        </div>
                        <p className="text-[10px] text-emerald-700 dark:text-emerald-400 font-medium break-words">
                          {appliedCoupon.description}
                        </p>
                      </div>
                    </div>
                    <Button 
                      type="button" 
                      variant="ghost" 
                      size="sm" 
                      onClick={handleRemoveCoupon} 
                      className="h-8 w-8 p-0 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 rounded-lg shrink-0"
                      title="Quitar cupón"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex flex-col sm:flex-row gap-2 min-w-0">
                      <Input
                        placeholder="Ingresa el código de cupón de la tienda"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleApplyCouponCode();
                          }
                        }}
                        className="h-10 min-w-0 flex-1 bg-white dark:bg-slate-900 border-indigo-200 dark:border-indigo-900/60 rounded-xl px-3 text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white"
                      />
                      <Button
                        type="button"
                        onClick={() => handleApplyCouponCode()}
                        className="h-10 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl px-4 shrink-0 shadow-sm w-full sm:w-auto"
                      >
                        Aplicar
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* Datos del Cliente y Forma de Envío */}
              <div className="grid grid-cols-1 gap-3 bg-slate-50 dark:bg-slate-900/60 p-3.5 sm:p-4 rounded-2xl border border-slate-100 dark:border-slate-800 text-xs min-w-0">
                <h4 className="text-[11px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest flex items-center gap-2">
                  <User className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                  <span>Datos de Entrega y Cliente</span>
                </h4>
                <div className="space-y-1.5 text-slate-700 dark:text-slate-300 min-w-0">
                  <div className="flex justify-between items-start gap-2 min-w-0">
                    <span className="text-slate-400 font-bold uppercase text-[10px] shrink-0">Cliente:</span>
                    <span className="font-bold text-slate-900 dark:text-white min-w-0 text-right break-words">{formData.name}</span>
                  </div>
                  <div className="flex justify-between items-start gap-2 min-w-0">
                    <span className="text-slate-400 font-bold uppercase text-[10px] shrink-0">Teléfono:</span>
                    <span className="font-bold text-slate-900 dark:text-white min-w-0 text-right break-words">{formData.phone}</span>
                  </div>
                  <div className="flex justify-between items-start gap-2 min-w-0">
                    <span className="text-slate-400 font-bold uppercase text-[10px] shrink-0">Dirección:</span>
                    <span className="font-bold text-slate-900 dark:text-white italic min-w-0 flex-1 text-right break-words">
                      {formData.address}
                    </span>
                  </div>
                  <div className="flex justify-between items-start gap-2 pt-1 border-t border-slate-200/60 dark:border-slate-800 min-w-0">
                    <span className="text-slate-400 font-bold uppercase text-[10px] shrink-0">Modalidad:</span>
                    <span className="font-black text-indigo-600 dark:text-indigo-400 uppercase min-w-0 text-right break-words">
                      {deliveryMethod === 'delivery' ? `Domicilio ${selectedZone ? `(${selectedZone.name})` : ''}` : 'Recogida en Tienda'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Totales y Desglose Financiero */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2 min-w-0">
                {/* Subtotal */}
                {(rawTotalCUP > 0 || rawTotalMLC > 0) && (
                  <div className="flex justify-between items-center gap-2 text-xs text-slate-500 font-semibold min-w-0">
                    <span>Subtotal de Productos</span>
                    <span className="text-right whitespace-nowrap shrink-0">
                      {rawTotalCUP > 0 && `$${rawTotalCUP.toLocaleString()} CUP `}
                      {rawTotalMLC > 0 && `$${rawTotalMLC.toLocaleString()} MLC`}
                    </span>
                  </div>
                )}

                {/* Descuento por Cupón */}
                {appliedCoupon && (discountAmountCUP > 0 || discountAmountMLC > 0) && (
                  <div className="flex justify-between items-center gap-2 text-xs font-black text-emerald-600 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30 px-3 py-1.5 rounded-lg border border-emerald-100 dark:border-emerald-900/40 min-w-0">
                    <span className="flex items-center gap-1 min-w-0 truncate">
                      <Tag className="h-3 w-3 shrink-0" /> Descuento ({appliedCoupon.code})
                    </span>
                    <span className="whitespace-nowrap shrink-0">
                      {discountAmountCUP > 0 && `- $${discountAmountCUP.toLocaleString()} CUP `}
                      {discountAmountMLC > 0 && `- $${discountAmountMLC.toLocaleString()} MLC`}
                    </span>
                  </div>
                )}

                {loyaltyDiscountCUP > 0 && (
                  <div className="flex justify-between items-center gap-2 text-xs font-black text-amber-600 dark:text-amber-400 bg-amber-50/50 dark:bg-amber-950/30 px-3 py-1.5 rounded-lg border border-amber-100 dark:border-amber-900/40 min-w-0">
                    <span className="flex items-center gap-1 min-w-0 truncate">
                      <Star className="h-3 w-3 fill-amber-500 text-amber-500 shrink-0" /> Puntos PaTí ({appliedLoyaltyPoints} pts)
                    </span>
                    <span className="whitespace-nowrap shrink-0">- ${loyaltyDiscountCUP.toLocaleString()} CUP</span>
                  </div>
                )}

                {/* Costo de Envío */}
                {deliveryMethod === 'delivery' && (
                  <div className="flex justify-between items-center gap-2 text-xs text-slate-500 font-semibold min-w-0">
                    <span className="min-w-0 break-words">
                      Costo de Envío{' '}
                      {deliveryPricingMode === 'distance' && deliveryCalculation
                        ? `(${deliveryCalculation.distanceKm.toFixed(1)} km)`
                        : selectedZone
                        ? `(${selectedZone.name})`
                        : ''}
                    </span>
                    <span className="font-bold text-foreground whitespace-nowrap shrink-0">
                      {deliveryPricingMode === 'distance'
                        ? `$${(deliveryCalculation ? deliveryCalculation.totalCost : (s.homeDeliveryBasePrice ?? s.homeDeliveryPrice ?? 200)).toLocaleString()} ${s.mainCurrency || 'CUP'}`
                        : deliveryPricingMode === 'fixed'
                        ? `$${(s.homeDeliveryPrice ?? 0).toLocaleString()} ${s.mainCurrency || 'CUP'}`
                        : deliveryPricingMode === 'zone'
                        ? (selectedZone ? `$${selectedZone.price.toLocaleString()} ${s.mainCurrency || 'CUP'}` : 'Seleccionar Zona')
                        : 'A Consultar'}
                    </span>
                  </div>
                )}

                {/* Gran Total */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap justify-between items-center gap-2 min-w-0">
                  <span className="text-sm sm:text-base font-black text-slate-900 dark:text-white uppercase tracking-tight">
                    Total Final a Pagar
                  </span>
                  <div className="text-right ml-auto">
                    {finalTotalCUP > 0 && (
                      <div className="text-lg sm:text-xl font-black text-indigo-600 dark:text-indigo-400">
                        ${finalTotalCUP.toLocaleString()} <span className="text-xs">CUP</span>
                      </div>
                    )}
                    {finalTotalMLC > 0 && (
                      <div className="text-lg sm:text-xl font-black text-emerald-600 dark:text-emerald-400">
                        ${finalTotalMLC.toLocaleString()} <span className="text-xs">MLC</span>
                      </div>
                    )}
                    {conversionResult.isConverted && conversionResult.convertedTotal > 0 && (
                      <div className="text-xs sm:text-sm font-black text-amber-600 dark:text-amber-400 mt-0.5">
                        Pago en {conversionResult.paymentCurrency}: ${conversionResult.convertedTotal.toLocaleString()} {conversionResult.paymentCurrency}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {formData.notes && (
                <div className="bg-amber-50 dark:bg-amber-950/30 p-3 rounded-xl border border-amber-200/60 dark:border-amber-900/40 italic text-xs text-amber-800 dark:text-amber-300 break-words">
                  <span className="font-bold flex items-center gap-1 mb-0.5 not-italic">
                    <ReceiptText className="h-3.5 w-3.5 text-amber-600 shrink-0" /> Nota especial:
                  </span>
                  "{formData.notes}"
                </div>
              )}

              {/* WhatsApp confirmation status indicator */}
              <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80 flex items-start gap-3 min-w-0">
                <div className="p-2 rounded-xl bg-[#25D366] text-white shrink-0 mt-0.5 shadow-xs">
                  <MessageCircle className="h-4 w-4 fill-white text-white" />
                </div>
                <div className="space-y-0.5 text-xs min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-black text-emerald-900 dark:text-emerald-200 uppercase tracking-wide">
                      Confirmación Vía WhatsApp
                    </span>
                    <Badge className="bg-[#25D366] hover:bg-[#20ba5a] text-white font-black text-[9px] uppercase px-1.5 py-0 border-none shrink-0">
                      Recomendado en Cuba
                    </Badge>
                  </div>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium leading-relaxed break-words">
                    {storeWhatsApp.hasWhatsApp 
                      ? `Al confirmar, se abrirá WhatsApp con el mensaje preformateado y todo el detalle del carrito hacia la tienda (${storeWhatsApp.displayPhone || s.whatsappNumber}).`
                      : `Tu pedido se registrará y podrás enviar o copiar el mensaje preformateado con todos los detalles de tu carrito.`}
                  </p>
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="w-full min-w-0 flex flex-col gap-2.5 pt-4 border-t border-slate-100 dark:border-slate-800 sm:flex-col sm:items-stretch">
            <Button 
              id="btn-modal-confirm-whatsapp"
              onClick={() => handleConfirmOrder('whatsapp')} 
              disabled={isSubmitting} 
              className="w-full rounded-xl min-h-11 h-auto py-2.5 px-4 whitespace-normal text-center leading-tight font-black text-xs uppercase tracking-wider bg-[#25D366] hover:bg-[#20BD5A] text-white shadow-lg shadow-[#25D366]/25 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  <span>Procesando pedido...</span>
                </>
              ) : (
                <>
                  <MessageCircle className="h-4 w-4 fill-white text-white shrink-0" />
                  <span>Confirmar y Enviar por WhatsApp</span>
                </>
              )}
            </Button>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
              <Button 
                variant="outline" 
                onClick={() => setIsConfirmModalOpen(false)} 
                disabled={isSubmitting}
                className="w-full rounded-xl min-h-10 h-auto py-2 px-3 whitespace-normal text-center text-xs font-bold border-slate-200 dark:border-slate-800 cursor-pointer"
              >
                Corregir Datos
              </Button>
              <Button 
                id="btn-modal-confirm-platform"
                variant="secondary"
                onClick={() => handleConfirmOrder('standard')} 
                disabled={isSubmitting} 
                className="w-full rounded-xl min-h-10 h-auto py-2 px-3 whitespace-normal text-center text-xs font-bold cursor-pointer"
              >
                Solo en Plataforma
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
