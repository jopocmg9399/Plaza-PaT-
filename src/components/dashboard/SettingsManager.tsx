import React, { useEffect, useState } from 'react';
import { doc, getDoc, setDoc, collection, query, where, getDocs, limit } from 'firebase/firestore';
import { db, getAuthHeaders } from '../../firebase';
import { useAuth } from '../../context/AuthContext';
import { 
  getStoreFromOfflineCache, 
  saveStoreToOfflineCache, 
  saveUserStoreLocally, 
  saveAllStoresToOfflineCache 
} from '../../utils/offlineCache';
import { Store } from '../../types';
import { MAX_PROTECTED_MARGIN, clampProtectedMargin } from '../../utils/financialPricingAlgorithm';
import { processAndUploadImage, IMAGE_TARGET_SPECS } from '../../utils/imageOptimizer';
import { CUBAN_PROVINCES_MUNICIPALITIES } from '../../data/cubanLocations';
import { resolveStoreCoordinates } from '../../utils/geoSearch';
import {
  DEFAULT_SAAS_PLAN_PRICING,
  DEFAULT_COMMISSION_MAX_DAYS,
  DEFAULT_COMMISSION_ALERT_THRESHOLD_CUP,
  getFundadorOfferStatus,
  normalizeSaasPlanPricingOverrides,
} from '../../utils/saasPlans';
import SubscriptionBillingCard from './SubscriptionBillingCard';
import StoreLaunchBanner from './StoreLaunchBanner';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { 
  Truck, 
  MapPin, 
  Calculator, 
  Info, 
  ShieldCheck, 
  TrendingUp, 
  Percent, 
  DollarSign, 
  Sparkles, 
  Building2, 
  BadgePercent, 
  CheckCircle2, 
  ArrowRight, 
  Lock,
  Image as ImageIcon,
  Upload,
  Link2,
  Trash2,
  Camera,
  Eye,
  Users,
  Mail,
  Phone,
  MessageCircle,
  Send,
  HelpCircle,
  CreditCard,
  Star,
  FileText,
  Globe,
  Plus,
  Navigation,
  Printer,
  Compass
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';

interface SettingsManagerProps {
  platformMode?: boolean;
  storeId?: string;
}

export default function SettingsManager({ platformMode = false, storeId }: SettingsManagerProps) {
  const { user, isPlatformOwner, isAdmin: isPlatformAdmin } = useAuth();
  const [storeData, setStoreData] = useState<any>(() => storeId ? getStoreFromOfflineCache(storeId) : null);
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDetectingGps, setIsDetectingGps] = useState(false);
  const [newZoneName, setNewZoneName] = useState('');
  const [newZonePrice, setNewZonePrice] = useState<number>(300);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    phone: '',
    whatsappNumber: '',
    address: '',
    province: 'La Habana',
    municipality: 'Plaza de la Revolución',
    locality: '',
    coordLat: '',
    coordLng: '',
    mainCurrency: 'CUP',
    cupPaymentInstructions: '',
    mlcPaymentInstructions: '',
    zelleAccount: '',
    zelleInstructions: '',
    transferInstructions: '',
    exchangeRates: {
      USD: 320,
      MLC: 270,
      EUR: 340,
      ZELLE: 320,
    },
    commissionRate: 5, // 5% standard platform commission
    defaultCommissionMaxDays: DEFAULT_COMMISSION_MAX_DAYS,
    defaultCommissionAlertThresholdCUP: DEFAULT_COMMISSION_ALERT_THRESHOLD_CUP,
    homeDeliveryEnabled: true,
    homeDeliveryPriceType: 'by_distance' as 'fixed' | 'by_zone' | 'by_distance' | 'consult',
    homeDeliveryBasePrice: 200,
    homeDeliveryPricePerKm: 50,
    homeDeliveryMaxDistance: 30,
    homeDeliveryPrice: 200,
    homeDeliveryPlaces: '',
    homeDeliveryZones: [] as { id: string; name: string; price: number; currency: string }[],
    thermalPaperWidth: '58mm' as '58mm' | '80mm',
    thermalFooterMessage: 'Gracias por su compra en PaTí',
    thermalTaxId: '',
    lowStockThreshold: 5,
    loyaltyEnabled: true,
    loyaltyPointsPer100CUP: 1,
    loyaltyCupValuePerPoint: 5,
    loyaltyMaxRedeemPercent: 30,
    socialFacebook: '',
    socialInstagram: '',
    socialWhatsapp: '',
    shippingPolicy: '',
    returnPolicy: '',
    privacyPolicy: '',
    protectedMarginEnabled: true,
    defaultProfitMargin: 30, // 30% default target margin (max 50%)
    minProfitMargin: 15,     // 15% minimum safety floor (max 50%)
    defaultCeilingMarginPercent: 40, // 40% default target margin for suggested ceiling price
    marginCalculationMode: 'margin' as 'margin' | 'markup',
    autoApplyProtectedPrice: true,
    logo: '',
    banner: '',
    storeImage: '',
    aboutMission: '',
    aboutStory: '',
    aboutValues: '',
    supportPhone: '+53 5466-1605',
    supportWhatsapp: '+53 5466-1605',
    supportTelegram: '@PaTiSoporteOficial',
    supportEmail: 'ventasymercadeo.pati@gmail.com',
    supportAddress: 'Calle Línea y L, Vedado, Plaza de la Revolución, La Habana, Cuba',
    platformTransferCard: '',
    platformTransferPhone: '+53 5466-1605',
    platformEnzonaAccount: '',
    platformZelleAccount: '',
    platformBillingWhatsapp: '+53 5466-1605',
    saasPlanPricing: DEFAULT_SAAS_PLAN_PRICING,
  });

  // Determinar si el usuario actual es administrador autorizado de esta tienda
  const isStoreAdmin = Boolean(
    isPlatformOwner ||
    isPlatformAdmin ||
    (user && (
      (storeData && user.uid === storeData.ownerId) ||
      (storeData && storeData.ownerPhone && user.email === storeData.ownerPhone)
    ))
  );

  useEffect(() => {
    async function loadSettings() {
      try {
        setLoading(true);

        // 1. Cargar desde memoria local inmediata
        if (storeId) {
          const cached = getStoreFromOfflineCache(storeId);
          if (cached) {
            setStoreData(cached);
            setFormData((prev) => ({
              ...prev,
              name: cached.name || prev.name,
              description: cached.settings?.description || cached.description || prev.description,
              phone: cached.settings?.phone || cached.ownerPhone || prev.phone,
              whatsappNumber: cached.settings?.whatsappNumber || cached.ownerPhone || prev.whatsappNumber,
              address: cached.location?.address || cached.settings?.address || prev.address,
              province: cached.location?.province || prev.province,
              municipality: cached.location?.municipality || prev.municipality,
              locality: cached.location?.locality || prev.locality,
              coordLat: typeof cached.location?.coordinates?.lat === 'number' ? String(cached.location.coordinates.lat) : prev.coordLat,
              coordLng: typeof cached.location?.coordinates?.lng === 'number' ? String(cached.location.coordinates.lng) : prev.coordLng,
              mainCurrency: cached.settings?.mainCurrency || prev.mainCurrency,
              cupPaymentInstructions: cached.settings?.cupPaymentInstructions || prev.cupPaymentInstructions,
              mlcPaymentInstructions: cached.settings?.mlcPaymentInstructions || prev.mlcPaymentInstructions,
              zelleAccount: cached.settings?.zelleAccount || prev.zelleAccount,
              zelleInstructions: cached.settings?.zelleInstructions || prev.zelleInstructions,
              transferInstructions: cached.settings?.transferInstructions || prev.transferInstructions,
              exchangeRates: {
                USD: Number(cached.settings?.exchangeRates?.USD) || prev.exchangeRates.USD,
                MLC: Number(cached.settings?.exchangeRates?.MLC) || prev.exchangeRates.MLC,
                EUR: Number(cached.settings?.exchangeRates?.EUR) || prev.exchangeRates.EUR,
                ZELLE: Number(cached.settings?.exchangeRates?.ZELLE) || prev.exchangeRates.ZELLE,
              },
              commissionRate: cached.commissionRate ?? cached.settings?.commissionRate ?? prev.commissionRate,
              homeDeliveryEnabled: cached.settings?.homeDeliveryEnabled ?? prev.homeDeliveryEnabled,
              homeDeliveryPriceType: (cached.settings?.homeDeliveryPriceType as any) || prev.homeDeliveryPriceType,
              homeDeliveryBasePrice: cached.settings?.homeDeliveryBasePrice ?? prev.homeDeliveryBasePrice,
              homeDeliveryPricePerKm: cached.settings?.homeDeliveryPricePerKm ?? prev.homeDeliveryPricePerKm,
              homeDeliveryMaxDistance: cached.settings?.homeDeliveryMaxDistance ?? prev.homeDeliveryMaxDistance,
              homeDeliveryPrice: cached.settings?.homeDeliveryPrice ?? prev.homeDeliveryPrice,
              homeDeliveryPlaces: cached.settings?.homeDeliveryPlaces || prev.homeDeliveryPlaces,
              homeDeliveryZones: Array.isArray(cached.settings?.homeDeliveryZones) ? cached.settings.homeDeliveryZones : prev.homeDeliveryZones,
              thermalPaperWidth: (cached.settings?.thermalPaperWidth === '80mm' ? '80mm' : prev.thermalPaperWidth),
              thermalFooterMessage: cached.settings?.thermalFooterMessage || prev.thermalFooterMessage,
              thermalTaxId: cached.settings?.thermalTaxId || prev.thermalTaxId,
              lowStockThreshold: cached.settings?.lowStockThreshold ?? prev.lowStockThreshold,
              loyaltyEnabled: cached.settings?.loyaltyConfig?.enabled ?? prev.loyaltyEnabled,
              loyaltyPointsPer100CUP: cached.settings?.loyaltyConfig?.pointsPer100CUP ?? prev.loyaltyPointsPer100CUP,
              loyaltyCupValuePerPoint: cached.settings?.loyaltyConfig?.cupValuePerPoint ?? prev.loyaltyCupValuePerPoint,
              loyaltyMaxRedeemPercent: cached.settings?.loyaltyConfig?.maxRedeemPercent ?? prev.loyaltyMaxRedeemPercent,
              socialFacebook: cached.settings?.socialLinks?.facebook || prev.socialFacebook,
              socialInstagram: cached.settings?.socialLinks?.instagram || prev.socialInstagram,
              socialWhatsapp: cached.settings?.socialLinks?.whatsapp || prev.socialWhatsapp,
              shippingPolicy: cached.settings?.policies?.shippingPolicy || prev.shippingPolicy,
              returnPolicy: cached.settings?.policies?.returnPolicy || prev.returnPolicy,
              privacyPolicy: cached.settings?.policies?.privacyPolicy || prev.privacyPolicy,
              protectedMarginEnabled: cached.settings?.protectedMarginEnabled ?? prev.protectedMarginEnabled,
              defaultProfitMargin: clampProtectedMargin(cached.settings?.defaultProfitMargin ?? prev.defaultProfitMargin),
              minProfitMargin: clampProtectedMargin(cached.settings?.minProfitMargin ?? prev.minProfitMargin),
              defaultCeilingMarginPercent: cached.settings?.defaultCeilingMarginPercent ?? prev.defaultCeilingMarginPercent ?? 40,
              logo: cached.logo || cached.settings?.logo || prev.logo || '',
              banner: cached.banner || cached.settings?.banner || prev.banner || '',
              storeImage: cached.storeImage || cached.settings?.storeImage || prev.storeImage || '',
            }));
          }
        } else if (platformMode) {
          try {
            const raw = localStorage.getItem('pati_platform_settings');
            if (raw) {
              const parsed = JSON.parse(raw);
              setFormData((prev) => ({
                ...prev,
                ...parsed,
                defaultCommissionMaxDays:
                  typeof parsed?.defaultCommissionMaxDays === 'number'
                    ? parsed.defaultCommissionMaxDays
                    : prev.defaultCommissionMaxDays,
                defaultCommissionAlertThresholdCUP:
                  typeof parsed?.defaultCommissionAlertThresholdCUP === 'number'
                    ? parsed.defaultCommissionAlertThresholdCUP
                    : prev.defaultCommissionAlertThresholdCUP,
                saasPlanPricing: normalizeSaasPlanPricingOverrides(parsed?.saasPlanPricing),
              }));
            }
          } catch {}
        }

        // 2. Cargar desde servidor Express o Firestore
        if (platformMode) {
          try {
            const res = await fetch('/api/platform-settings');
            if (res.ok) {
              const data = await res.json();
              setFormData((prev) => ({
                ...prev,
                ...data,
                defaultCommissionMaxDays:
                  typeof data?.defaultCommissionMaxDays === 'number'
                    ? data.defaultCommissionMaxDays
                    : prev.defaultCommissionMaxDays,
                defaultCommissionAlertThresholdCUP:
                  typeof data?.defaultCommissionAlertThresholdCUP === 'number'
                    ? data.defaultCommissionAlertThresholdCUP
                    : prev.defaultCommissionAlertThresholdCUP,
                saasPlanPricing: normalizeSaasPlanPricingOverrides(data?.saasPlanPricing),
              }));
            }
          } catch {}

          try {
            const globalSnap = await getDoc(doc(db, 'platform_settings', 'global'));
            if (globalSnap.exists()) {
              const gData = globalSnap.data();
              setFormData((prev) => ({
                ...prev,
                ...gData,
                defaultCommissionMaxDays:
                  typeof gData?.defaultCommissionMaxDays === 'number'
                    ? gData.defaultCommissionMaxDays
                    : prev.defaultCommissionMaxDays,
                defaultCommissionAlertThresholdCUP:
                  typeof gData?.defaultCommissionAlertThresholdCUP === 'number'
                    ? gData.defaultCommissionAlertThresholdCUP
                    : prev.defaultCommissionAlertThresholdCUP,
                saasPlanPricing: normalizeSaasPlanPricingOverrides(gData?.saasPlanPricing || prev.saasPlanPricing),
              }));
            } else {
              const legacySnap = await getDoc(doc(db, 'platform_settings', 'general'));
              if (legacySnap.exists()) {
                const lData = legacySnap.data();
                setFormData((prev) => ({
                  ...prev,
                  ...lData,
                  defaultCommissionMaxDays:
                    typeof lData?.defaultCommissionMaxDays === 'number'
                      ? lData.defaultCommissionMaxDays
                      : prev.defaultCommissionMaxDays,
                  defaultCommissionAlertThresholdCUP:
                    typeof lData?.defaultCommissionAlertThresholdCUP === 'number'
                      ? lData.defaultCommissionAlertThresholdCUP
                      : prev.defaultCommissionAlertThresholdCUP,
                  saasPlanPricing: normalizeSaasPlanPricingOverrides(lData?.saasPlanPricing || prev.saasPlanPricing),
                }));
              }
            }
          } catch (e) {
            console.warn('Aviso al consultar platform_settings en la nube:', e);
          }
        } else if (storeId) {
          try {
            const res = await fetch(`/api/stores/${encodeURIComponent(storeId)}`);
            if (res.ok) {
              const serverStore = await res.json();
              if (serverStore) {
                setFormData((prev) => ({
                  ...prev,
                  name: serverStore.name || prev.name,
                  description: serverStore.settings?.description || serverStore.description || prev.description,
                  phone: serverStore.settings?.phone || serverStore.ownerPhone || prev.phone,
                  whatsappNumber: serverStore.settings?.whatsappNumber || serverStore.ownerPhone || prev.whatsappNumber,
                  address: serverStore.location?.address || serverStore.settings?.address || prev.address,
                  province: serverStore.location?.province || prev.province,
                  municipality: serverStore.location?.municipality || prev.municipality,
                  locality: serverStore.location?.locality || prev.locality,
                  coordLat: typeof serverStore.location?.coordinates?.lat === 'number' ? String(serverStore.location.coordinates.lat) : prev.coordLat,
                  coordLng: typeof serverStore.location?.coordinates?.lng === 'number' ? String(serverStore.location.coordinates.lng) : prev.coordLng,
                  mainCurrency: serverStore.settings?.mainCurrency || prev.mainCurrency,
                  commissionRate: serverStore.commissionRate ?? serverStore.settings?.commissionRate ?? prev.commissionRate,
                  homeDeliveryEnabled: serverStore.settings?.homeDeliveryEnabled ?? prev.homeDeliveryEnabled,
                  homeDeliveryPriceType: (serverStore.settings?.homeDeliveryPriceType as any) || prev.homeDeliveryPriceType,
                  homeDeliveryBasePrice: serverStore.settings?.homeDeliveryBasePrice ?? prev.homeDeliveryBasePrice,
                  homeDeliveryPricePerKm: serverStore.settings?.homeDeliveryPricePerKm ?? prev.homeDeliveryPricePerKm,
                  homeDeliveryMaxDistance: serverStore.settings?.homeDeliveryMaxDistance ?? prev.homeDeliveryMaxDistance,
                  homeDeliveryPrice: serverStore.settings?.homeDeliveryPrice ?? prev.homeDeliveryPrice,
                  homeDeliveryPlaces: serverStore.settings?.homeDeliveryPlaces || prev.homeDeliveryPlaces,
                  homeDeliveryZones: Array.isArray(serverStore.settings?.homeDeliveryZones) ? serverStore.settings.homeDeliveryZones : prev.homeDeliveryZones,
                  thermalPaperWidth: (serverStore.settings?.thermalPaperWidth === '80mm' ? '80mm' : prev.thermalPaperWidth),
                  thermalFooterMessage: serverStore.settings?.thermalFooterMessage || prev.thermalFooterMessage,
                  thermalTaxId: serverStore.settings?.thermalTaxId || prev.thermalTaxId,
                  protectedMarginEnabled: serverStore.settings?.protectedMarginEnabled ?? prev.protectedMarginEnabled,
                  defaultProfitMargin: clampProtectedMargin(serverStore.settings?.defaultProfitMargin ?? prev.defaultProfitMargin),
                  minProfitMargin: clampProtectedMargin(serverStore.settings?.minProfitMargin ?? prev.minProfitMargin),
                  defaultCeilingMarginPercent: serverStore.settings?.defaultCeilingMarginPercent ?? prev.defaultCeilingMarginPercent ?? 40,
                  logo: serverStore.logo || serverStore.settings?.logo || prev.logo || '',
                  banner: serverStore.banner || serverStore.settings?.banner || prev.banner || '',
                  storeImage: serverStore.storeImage || serverStore.settings?.storeImage || prev.storeImage || '',
                }));
                setStoreData(serverStore);
              }
            }
          } catch {}

          try {
            let firestoreData: any = null;
            const snap = await getDoc(doc(db, 'stores', storeId));
            if (snap.exists()) {
              firestoreData = { id: snap.id, ...snap.data() };
            } else {
              // Si no existe con ese ID exacto, buscar por slug
              const qSlug = query(collection(db, 'stores'), where('slug', '==', storeId), limit(1));
              const slugSnap = await getDocs(qSlug);
              if (!slugSnap.empty) {
                firestoreData = { id: slugSnap.docs[0].id, ...slugSnap.docs[0].data() };
              }
            }

            if (firestoreData) {
              const data = firestoreData;
              setStoreData(data);
              setFormData((prev) => ({
                ...prev,
                name: data.name || prev.name,
                description: data.settings?.description || data.description || prev.description,
                phone: data.settings?.phone || data.ownerPhone || prev.phone,
                whatsappNumber: data.settings?.whatsappNumber || data.ownerPhone || prev.whatsappNumber,
                address: data.location?.address || data.settings?.address || prev.address,
                province: data.location?.province || prev.province,
                municipality: data.location?.municipality || prev.municipality,
                locality: data.location?.locality || prev.locality,
                coordLat: typeof data.location?.coordinates?.lat === 'number' ? String(data.location.coordinates.lat) : prev.coordLat,
                coordLng: typeof data.location?.coordinates?.lng === 'number' ? String(data.location.coordinates.lng) : prev.coordLng,
                mainCurrency: data.settings?.mainCurrency || prev.mainCurrency,
                cupPaymentInstructions: data.settings?.cupPaymentInstructions || prev.cupPaymentInstructions,
                mlcPaymentInstructions: data.settings?.mlcPaymentInstructions || prev.mlcPaymentInstructions,
                zelleAccount: data.settings?.zelleAccount || prev.zelleAccount,
                zelleInstructions: data.settings?.zelleInstructions || prev.zelleInstructions,
                transferInstructions: data.settings?.transferInstructions || prev.transferInstructions,
                exchangeRates: {
                  USD: Number(data.settings?.exchangeRates?.USD) || prev.exchangeRates.USD,
                  MLC: Number(data.settings?.exchangeRates?.MLC) || prev.exchangeRates.MLC,
                  EUR: Number(data.settings?.exchangeRates?.EUR) || prev.exchangeRates.EUR,
                  ZELLE: Number(data.settings?.exchangeRates?.ZELLE) || prev.exchangeRates.ZELLE,
                },
                commissionRate: data.commissionRate ?? data.settings?.commissionRate ?? prev.commissionRate ?? 5,
                homeDeliveryEnabled: data.settings?.homeDeliveryEnabled !== undefined ? data.settings.homeDeliveryEnabled : prev.homeDeliveryEnabled,
                homeDeliveryPriceType: data.settings?.homeDeliveryPriceType || prev.homeDeliveryPriceType,
                homeDeliveryBasePrice: data.settings?.homeDeliveryBasePrice ?? prev.homeDeliveryBasePrice,
                homeDeliveryPricePerKm: data.settings?.homeDeliveryPricePerKm ?? prev.homeDeliveryPricePerKm,
                homeDeliveryMaxDistance: data.settings?.homeDeliveryMaxDistance ?? prev.homeDeliveryMaxDistance,
                homeDeliveryPrice: data.settings?.homeDeliveryPrice ?? prev.homeDeliveryPrice,
                homeDeliveryPlaces: data.settings?.homeDeliveryPlaces || prev.homeDeliveryPlaces,
                homeDeliveryZones: Array.isArray(data.settings?.homeDeliveryZones) ? data.settings.homeDeliveryZones : prev.homeDeliveryZones,
                thermalPaperWidth: (data.settings?.thermalPaperWidth === '80mm' ? '80mm' : prev.thermalPaperWidth),
                thermalFooterMessage: data.settings?.thermalFooterMessage || prev.thermalFooterMessage,
                thermalTaxId: data.settings?.thermalTaxId || prev.thermalTaxId,
                lowStockThreshold: data.settings?.lowStockThreshold ?? prev.lowStockThreshold,
                loyaltyEnabled: data.settings?.loyaltyConfig?.enabled !== undefined ? data.settings.loyaltyConfig.enabled : prev.loyaltyEnabled,
                loyaltyPointsPer100CUP: data.settings?.loyaltyConfig?.pointsPer100CUP ?? prev.loyaltyPointsPer100CUP,
                loyaltyCupValuePerPoint: data.settings?.loyaltyConfig?.cupValuePerPoint ?? prev.loyaltyCupValuePerPoint,
                loyaltyMaxRedeemPercent: data.settings?.loyaltyConfig?.maxRedeemPercent ?? prev.loyaltyMaxRedeemPercent,
                socialFacebook: data.settings?.socialLinks?.facebook || prev.socialFacebook,
                socialInstagram: data.settings?.socialLinks?.instagram || prev.socialInstagram,
                socialWhatsapp: data.settings?.socialLinks?.whatsapp || prev.socialWhatsapp,
                shippingPolicy: data.settings?.policies?.shippingPolicy || prev.shippingPolicy,
                returnPolicy: data.settings?.policies?.returnPolicy || prev.returnPolicy,
                privacyPolicy: data.settings?.policies?.privacyPolicy || prev.privacyPolicy,
                protectedMarginEnabled: data.settings?.protectedMarginEnabled !== undefined ? data.settings.protectedMarginEnabled : prev.protectedMarginEnabled,
                defaultProfitMargin: clampProtectedMargin(data.settings?.defaultProfitMargin ?? prev.defaultProfitMargin),
                minProfitMargin: clampProtectedMargin(data.settings?.minProfitMargin ?? prev.minProfitMargin),
                defaultCeilingMarginPercent: data.settings?.defaultCeilingMarginPercent ?? prev.defaultCeilingMarginPercent ?? 40,
                marginCalculationMode: data.settings?.marginCalculationMode || prev.marginCalculationMode,
                autoApplyProtectedPrice: data.settings?.autoApplyProtectedPrice !== undefined ? data.settings.autoApplyProtectedPrice : prev.autoApplyProtectedPrice,
                logo: data.logo || data.settings?.logo || data['settings.logo'] || prev.logo || '',
                banner: data.banner || data.settings?.banner || data['settings.banner'] || prev.banner || '',
                storeImage: data.storeImage || data.settings?.storeImage || data['settings.storeImage'] || prev.storeImage || '',
              }));
            }
          } catch (e) {
            console.warn('Aviso leyendo tienda en Firestore:', e);
          }
        }
      } catch (e) {
        console.warn('Configuración cargada desde caché local / estado actual:', e);
      } finally {
        setLoading(false);
      }
    }
    loadSettings();
    const handleSyncLoyalty = () => {
      if (platformMode || !storeId) return;
      const latest = getStoreFromOfflineCache(storeId);
      if (latest?.settings?.loyaltyConfig) {
        const cfg = latest.settings.loyaltyConfig;
        setFormData((prev) => ({
          ...prev,
          loyaltyEnabled: cfg.enabled !== false,
          loyaltyPointsPer100CUP: Number(cfg.pointsPer100CUP) > 0 ? Number(cfg.pointsPer100CUP) : prev.loyaltyPointsPer100CUP,
          loyaltyCupValuePerPoint: Number(cfg.cupValuePerPoint) > 0 ? Number(cfg.cupValuePerPoint) : prev.loyaltyCupValuePerPoint,
          loyaltyMaxRedeemPercent: Number(cfg.maxRedeemPercent) >= 5 ? Number(cfg.maxRedeemPercent) : prev.loyaltyMaxRedeemPercent,
        }));
      }
    };
    window.addEventListener('pati_stores_changed', handleSyncLoyalty);
    return () => window.removeEventListener('pati_stores_changed', handleSyncLoyalty);
  }, [platformMode, storeId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);

    try {
      if (platformMode) {
        const normalizedPayload = {
          ...formData,
          defaultCommissionMaxDays: Math.max(
            1,
            Math.min(180, Math.round(Number(formData.defaultCommissionMaxDays) || DEFAULT_COMMISSION_MAX_DAYS))
          ),
          defaultCommissionAlertThresholdCUP: Math.max(
            0,
            Math.round(
              Number.isFinite(Number(formData.defaultCommissionAlertThresholdCUP))
                ? Number(formData.defaultCommissionAlertThresholdCUP)
                : DEFAULT_COMMISSION_ALERT_THRESHOLD_CUP
            )
          ),
          saasPlanPricing: normalizeSaasPlanPricingOverrides(formData.saasPlanPricing),
        };

        // 1. Guardar en localStorage y notificar componentes reactivos
        try {
          localStorage.setItem('pati_platform_settings', JSON.stringify(normalizedPayload));
        } catch {}
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('pati_platform_settings_changed', { detail: normalizedPayload }));
        }

        // 2. Guardar en servidor express
        try {
          const authHeaders = await getAuthHeaders({ 'Content-Type': 'application/json' });
          await fetch('/api/platform-settings', {
            method: 'POST',
            headers: authHeaders,
            body: JSON.stringify(normalizedPayload),
          });
        } catch {}

        // 3. Guardar en Firestore con timeout (documento global consistente con toda la app)
        try {
          await Promise.race([
            setDoc(doc(db, 'platform_settings', 'global'), normalizedPayload, { merge: true }),
            new Promise((resolve) => setTimeout(() => resolve('timeout'), 3500))
          ]);
        } catch (fsErr) {
          console.warn('Sincronización en la nube diferida:', fsErr);
        }

        toast.success('¡Configuración y tarifas de la Plaza actualizadas con éxito!');
      } else if (storeId) {
        const commRate = Number(formData.commissionRate) >= 0 ? Number(formData.commissionRate) : 5;
        const cached = getStoreFromOfflineCache(storeId);
        const targetDocId = (storeData && storeData.id) ? storeData.id : storeId;
        const targetSlug = storeData?.slug || cached?.slug || (storeId.startsWith('store-') ? storeId.replace('store-', '') : storeId);

        // Configuración exhaustiva mapeada tanto a nivel plano como en settings para máxima compatibilidad
        const storeSettings = {
          ...(cached?.settings || {}),
          ...(storeData?.settings || {}),
          name: formData.name,
          description: formData.description,
          phone: formData.phone,
          whatsappNumber: formData.whatsappNumber,
          address: formData.address,
          mainCurrency: formData.mainCurrency || 'CUP',
          cupPaymentInstructions: formData.cupPaymentInstructions || '',
          mlcPaymentInstructions: formData.mlcPaymentInstructions || '',
          zelleAccount: formData.zelleAccount || '',
          zelleInstructions: formData.zelleInstructions || '',
          transferInstructions: formData.transferInstructions || '',
          exchangeRates: {
            CUP: 1,
            USD: Number(formData.exchangeRates.USD) || 320,
            MLC: Number(formData.exchangeRates.MLC) || 270,
            EUR: Number(formData.exchangeRates.EUR) || 340,
            ZELLE: Number(formData.exchangeRates.ZELLE) || 320,
          },
          commissionRate: commRate,
          logo: formData.logo || '',
          banner: formData.banner || '',
          storeImage: formData.storeImage || '',
          homeDeliveryEnabled: Boolean(formData.homeDeliveryEnabled),
          homeDeliveryPriceType: formData.homeDeliveryPriceType,
          homeDeliveryBasePrice: Number(formData.homeDeliveryBasePrice) || 0,
          homeDeliveryPricePerKm: Number(formData.homeDeliveryPricePerKm) || 0,
          homeDeliveryMaxDistance: Number(formData.homeDeliveryMaxDistance) || 30,
          homeDeliveryPrice: Number(formData.homeDeliveryPrice) || 0,
          homeDeliveryPlaces: formData.homeDeliveryPlaces || '',
          homeDeliveryZones: formData.homeDeliveryZones || [],
          thermalPaperWidth: formData.thermalPaperWidth || '58mm',
          thermalFooterMessage: formData.thermalFooterMessage || 'Gracias por su compra en PaTí',
          thermalTaxId: formData.thermalTaxId || '',
          lowStockThreshold: Math.max(1, Number(formData.lowStockThreshold) || 5),
          loyaltyConfig: {
            enabled: Boolean(formData.loyaltyEnabled),
            pointsPer100CUP: Math.max(1, Number(formData.loyaltyPointsPer100CUP) || 1),
            cupValuePerPoint: Math.max(1, Number(formData.loyaltyCupValuePerPoint) || 5),
            maxRedeemPercent: Math.min(100, Math.max(5, Number(formData.loyaltyMaxRedeemPercent) || 30)),
          },
          socialLinks: {
            facebook: formData.socialFacebook || '',
            instagram: formData.socialInstagram || '',
            whatsapp: formData.socialWhatsapp || '',
          },
          policies: {
            shippingPolicy: formData.shippingPolicy || '',
            returnPolicy: formData.returnPolicy || '',
            privacyPolicy: formData.privacyPolicy || '',
          },
          protectedMarginEnabled: Boolean(formData.protectedMarginEnabled),
          defaultProfitMargin: clampProtectedMargin(Number(formData.defaultProfitMargin) || 30),
          minProfitMargin: clampProtectedMargin(Number(formData.minProfitMargin) || 15),
          defaultCeilingMarginPercent: Math.max(15, Number(formData.defaultCeilingMarginPercent) || 40),
          marginCalculationMode: formData.marginCalculationMode,
          autoApplyProtectedPrice: Boolean(formData.autoApplyProtectedPrice),
        };

        const parsedLat = parseFloat(String(formData.coordLat || '').replace(',', '.'));
        const parsedLng = parseFloat(String(formData.coordLng || '').replace(',', '.'));
        const hasValidManualCoords = Number.isFinite(parsedLat) && Number.isFinite(parsedLng) && parsedLat !== 0 && parsedLng !== 0;

        const locationPayload: Store['location'] = {
          province: formData.province || cached?.location?.province || 'La Habana',
          municipality: formData.municipality || cached?.location?.municipality || 'Plaza de la Revolución',
          locality: formData.locality ?? cached?.location?.locality ?? '',
          address: formData.address || '',
        };

        if (hasValidManualCoords) {
          locationPayload.coordinates = { lat: Number(parsedLat.toFixed(6)), lng: Number(parsedLng.toFixed(6)) };
        } else {
          const fallbackCoords = resolveStoreCoordinates({ location: locationPayload } as any);
          if (fallbackCoords) {
            locationPayload.coordinates = fallbackCoords;
          }
        }

        const updatedStore: Store = {
          ...(cached || {}),
          ...(storeData || {}),
          id: targetDocId,
          slug: targetSlug,
          name: formData.name,
          description: formData.description,
          commissionRate: commRate,
          logo: formData.logo || '',
          banner: formData.banner || '',
          storeImage: formData.storeImage || '',
          location: locationPayload,
          settings: storeSettings,
          active: storeData?.active !== undefined ? storeData.active : false,
          launchedAt: storeData?.launchedAt ?? null,
          ownerPhone: formData.phone || formData.whatsappNumber || storeData?.ownerPhone || ''
        };

        // 1. Guardar en memoria caché local reactiva (disponibilidad instantánea en toda la app)
        saveUserStoreLocally(updatedStore);
        saveStoreToOfflineCache(targetDocId, updatedStore);
        if (targetSlug && targetSlug !== targetDocId) {
          saveStoreToOfflineCache(targetSlug, updatedStore);
        }
        if (storeId !== targetDocId && storeId !== targetSlug) {
          saveStoreToOfflineCache(storeId, updatedStore);
        }
        saveAllStoresToOfflineCache([updatedStore]);

        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('pati_stores_changed', { detail: updatedStore }));
        }

        // 2. Guardar en servidor local Express para sincronización multi-dispositivo
        try {
          const authHeaders = await getAuthHeaders({ 'Content-Type': 'application/json' });
          await fetch('/api/stores', {
            method: 'POST',
            headers: authHeaders,
            body: JSON.stringify(updatedStore),
          });
        } catch (servErr) {
          console.warn('Sincronización en servidor local diferida:', servErr);
        }

        // 3. Guardar en Firestore con mapeo plano y anidado (sin notación de puntos inválida en setDoc)
        try {
          const firestorePayload: any = {
            name: formData.name,
            description: formData.description,
            logo: formData.logo || '',
            banner: formData.banner || '',
            storeImage: formData.storeImage || '',
            location: locationPayload,
            settings: storeSettings,
            ownerPhone: formData.phone || formData.whatsappNumber || storeData?.ownerPhone || '',
            updatedAt: Date.now()
          };
          if (isPlatformOwner) {
            firestorePayload.commissionRate = commRate;
          }

          if (targetSlug) firestorePayload.slug = targetSlug;
          if (storeData?.ownerId || cached?.ownerId) firestorePayload.ownerId = storeData?.ownerId || cached?.ownerId;

          const saveCloudPromises: Promise<any>[] = [
            setDoc(doc(db, 'stores', targetDocId), firestorePayload, { merge: true })
          ];
          if (targetSlug && targetSlug !== targetDocId) {
            saveCloudPromises.push(setDoc(doc(db, 'stores', targetSlug), firestorePayload, { merge: true }));
          }

          await Promise.race([
            Promise.all(saveCloudPromises),
            new Promise((resolve) => setTimeout(() => resolve('timeout'), 4000))
          ]);
        } catch (fsErr) {
          console.warn('Aviso: guardado en la nube diferido por baja cobertura:', fsErr);
        }

        setStoreData(updatedStore);
        toast.success('¡Ajustes e identidad visual de la tienda guardados correctamente!');
      } else {
        toast.info('Selecciona o carga una tienda para guardar los ajustes.');
      }
    } catch (e: any) {
      console.error('Error al guardar ajustes:', e);
      toast.error('No se pudieron guardar los ajustes. Verifica los datos.');
    } finally {
      setIsSaving(false);
    }
  };

  // Compresión en lienzo HTML5 para optimizar megas y respetar cuotas de Firestore y localStorage
  const compressImageFile = (file: File, maxWidth: number, maxHeight: number, quality: number = 0.82): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          let width = img.width;
          let height = img.height;

          if (width > maxWidth || height > maxHeight) {
            const ratio = Math.min(maxWidth / width, maxHeight / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(e.target?.result as string);
            return;
          }

          ctx.drawImage(img, 0, 0, width, height);
          const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
          resolve(compressedDataUrl);
        };
        img.onerror = () => resolve(e.target?.result as string);
        img.src = e.target?.result as string;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  const handleImageFileUpload = async (field: 'logo' | 'banner' | 'storeImage', e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const spec = IMAGE_TARGET_SPECS[field];
    try {
      toast.loading(`Optimizando y redimensionando ${spec.label} al formato ${spec.recommendedRatioText}...`, { id: 'img-upload' });
      const { finalUrl } = await processAndUploadImage(file, field, storeId || 'store');
      setFormData(prev => ({ ...prev, [field]: finalUrl }));

      // Auto-persistencia inmediata en caché local y servidor para que no se pierda si se cambia de pestaña
      if (storeId) {
        const targetId = (storeData && storeData.id) ? storeData.id : storeId;
        const targetSlug = storeData?.slug || (storeId.startsWith('store-') ? storeId.replace('store-', '') : storeId);
        const autoStore: Store = {
          ...(storeData || {}),
          id: targetId,
          slug: targetSlug,
          name: formData.name || storeData?.name || 'PaTí',
          [field]: finalUrl,
          settings: {
            ...(storeData?.settings || {}),
            [field]: finalUrl
          }
        } as Store;
        saveStoreToOfflineCache(targetId, autoStore);
        if (targetSlug && targetSlug !== targetId) {
          saveStoreToOfflineCache(targetSlug, autoStore);
        }
        getAuthHeaders({ 'Content-Type': 'application/json' })
          .then((headers) =>
            fetch('/api/stores', {
              method: 'POST',
              headers,
              body: JSON.stringify(autoStore)
            })
          )
          .catch(() => {});

        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('pati_stores_changed', { detail: autoStore }));
        }
      }

      toast.success(`¡${spec.label} optimizado y guardado con éxito!`, { id: 'img-upload' });
    } catch (err: any) {
      console.error('Error optimizando imagen:', err);
      toast.error(err?.message || `Error al procesar ${spec.label}.`, { id: 'img-upload' });
    } finally {
      // Limpiar input para permitir seleccionar el mismo archivo de nuevo si se desea
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-black tracking-tight text-foreground">
            {platformMode ? 'Configuración de la Plaza PaTí' : 'Configuración de la Tienda'}
          </h1>
          <Badge variant="outline" className="text-xs font-bold bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30">
            {platformMode ? 'Modo Plaza' : 'Modo Tienda'}
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground mt-1">
          Ajusta datos de contacto, comisión del negocio, tarifas de mensajería y márgenes de ganancia.
        </p>
      </div>

      {!platformMode && storeId && storeData && (
        <StoreLaunchBanner
          variant="settings-card"
          store={storeData}
          onStoreUpdated={(updated) => setStoreData(updated)}
        />
      )}

      {!platformMode && storeId && (
        <SubscriptionBillingCard
          store={storeData}
          onStoreUpdated={(updated) => setStoreData(updated)}
        />
      )}

      <Card className="rounded-3xl border-border shadow-sm">
        <CardContent className="p-6 sm:p-8">
          <form onSubmit={handleSave} className="space-y-6">
            
            {/* 1. SECCIÓN DE DATOS GENERALES */}
            <div className="space-y-4">
              <h3 className="text-sm font-black uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                <Building2 className="w-4 h-4 text-amber-500" />
                Datos del Negocio
              </h3>

              <div>
                <label className="text-xs font-bold text-foreground">Nombre de la Tienda o Plaza</label>
                <Input
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Ej: Tienda PaTí Vedado"
                  className="mt-1 rounded-xl"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground">Descripción Comercial</label>
                <Textarea
                  rows={3}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Describe los productos, servicios y especialidades de tu negocio..."
                  className="mt-1 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-foreground">Teléfono de Contacto</label>
                  <Input
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+53 5xxxxxxx"
                    className="mt-1 rounded-xl"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-foreground">WhatsApp para Pedidos</label>
                  <Input
                    value={formData.whatsappNumber}
                    onChange={(e) => setFormData({ ...formData, whatsappNumber: e.target.value })}
                    placeholder="+53 5xxxxxxx"
                    className="mt-1 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-foreground">Dirección Física o Municipio</label>
                <Input
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder="Ej: Calle 23 e/ L y M, Vedado, Plaza de la Revolución"
                  className="mt-1 rounded-xl"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground">Instrucciones de Pago CUP (Transfermóvil / EnZona)</label>
                <Textarea
                  rows={2}
                  value={formData.cupPaymentInstructions}
                  onChange={(e) => setFormData({ ...formData, cupPaymentInstructions: e.target.value })}
                  placeholder="Indica número de tarjeta BPA/BANDEC/Metropolitano o teléfono para confirmar pagos por transferencias..."
                  className="mt-1 rounded-xl"
                />
              </div>

              {!platformMode && (
                <div className="p-4 rounded-2xl bg-muted/40 border border-border space-y-4">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-primary" />
                      Zelle, MLC & Tasas de Conversión de Pago Global
                    </h4>
                    <Badge variant="outline" className="text-[10px] font-bold">
                      Opcional para pago total en Carrito/Checkout
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-foreground">Cuenta Zelle Oficial (Correo o Teléfono)</label>
                      <Input
                        value={formData.zelleAccount}
                        onChange={(e) => setFormData({ ...formData, zelleAccount: e.target.value })}
                        placeholder="Ej: pagos@tutienda.com o +1 305..."
                        className="mt-1 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-foreground">Nota o Titular Zelle</label>
                      <Input
                        value={formData.zelleInstructions}
                        onChange={(e) => setFormData({ ...formData, zelleInstructions: e.target.value })}
                        placeholder="Ej: Enviar captura con número de orden"
                        className="mt-1 rounded-xl"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-foreground">Instrucciones Pago MLC (opcional)</label>
                    <Input
                      value={formData.mlcPaymentInstructions}
                      onChange={(e) => setFormData({ ...formData, mlcPaymentInstructions: e.target.value })}
                      placeholder="Tarjeta MLC o condiciones de cobro en divisa"
                      className="mt-1 rounded-xl"
                    />
                  </div>

                  <div className="pt-2 border-t border-border/60 space-y-2">
                    <p className="text-[11px] text-muted-foreground">
                      Cada producto se muestra en la moneda con la que entra al catálogo. Estas tasas globales (respecto a 1 unidad en CUP) solo se usan si el comprador elige <strong>pagar el pedido completo en otra moneda</strong> dentro del Carrito o Checkout:
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="text-[11px] font-bold text-muted-foreground">1 USD = CUP</label>
                        <Input
                          type="number"
                          min={1}
                          value={formData.exchangeRates.USD}
                          onChange={(e) => setFormData({
                            ...formData,
                            exchangeRates: { ...formData.exchangeRates, USD: Number(e.target.value) || 320 }
                          })}
                          className="mt-1 rounded-xl font-bold text-xs"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-muted-foreground">1 MLC = CUP</label>
                        <Input
                          type="number"
                          min={1}
                          value={formData.exchangeRates.MLC}
                          onChange={(e) => setFormData({
                            ...formData,
                            exchangeRates: { ...formData.exchangeRates, MLC: Number(e.target.value) || 270 }
                          })}
                          className="mt-1 rounded-xl font-bold text-xs"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-muted-foreground">1 EUR = CUP</label>
                        <Input
                          type="number"
                          min={1}
                          value={formData.exchangeRates.EUR}
                          onChange={(e) => setFormData({
                            ...formData,
                            exchangeRates: { ...formData.exchangeRates, EUR: Number(e.target.value) || 340 }
                          })}
                          className="mt-1 rounded-xl font-bold text-xs"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-muted-foreground">1 Zelle = CUP</label>
                        <Input
                          type="number"
                          min={1}
                          value={formData.exchangeRates.ZELLE}
                          onChange={(e) => setFormData({
                            ...formData,
                            exchangeRates: { ...formData.exchangeRates, ZELLE: Number(e.target.value) || 320 }
                          })}
                          className="mt-1 rounded-xl font-bold text-xs"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* SECCIÓN DE IDENTIDAD VISUAL: LOGO, BANNER E IMAGEN DESTACADA */}
            <div className="pt-5 border-t border-border space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-amber-500" />
                    Identidad Visual: Logo, Banner y Foto de Portada
                  </h3>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Al subir un archivo local, PaTí lo recorta y optimiza automáticamente a las medidas ideales de cada espacio de tu tarjeta y catálogo.
                  </p>
                </div>
                <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30 w-fit shrink-0">
                  Subida Local o Enlace Web
                </Badge>
              </div>

              {/* Resumen visual de medidas recomendadas por espacio */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3.5 rounded-2xl bg-card border border-border text-[11px]">
                <div className="space-y-0.5">
                  <p className="font-black text-foreground">1. Logo · 400 × 400 px</p>
                  <p className="text-muted-foreground">Proporción 1:1 cuadrada. Va junto al nombre en el encabezado y buscador.</p>
                </div>
                <div className="space-y-0.5">
                  <p className="font-black text-foreground">2. Banner · 1200 × 500 px</p>
                  <p className="text-muted-foreground">Proporción 2.4:1 panorámica. Ocupa la franja superior de tu tarjeta y catálogo.</p>
                </div>
                <div className="space-y-0.5">
                  <p className="font-black text-foreground">3. Portada · 800 × 600 px</p>
                  <p className="text-muted-foreground">Proporción 4:3 horizontal. Se muestra como marca de agua en el centro de la tarjeta.</p>
                </div>
              </div>

              {/* 1. LOGO DE LA TIENDA */}
              <div className="p-4 rounded-2xl bg-muted/40 border border-border space-y-3">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="h-14 w-14 aspect-square rounded-2xl bg-background border border-border p-1 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
                      {formData.logo ? (
                        <img src={formData.logo} alt="Logo" className="h-full w-full object-contain rounded-xl" />
                      ) : (
                        <ImageIcon className="h-6 w-6 text-muted-foreground/40" />
                      )}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="text-xs font-black text-foreground block">Logo de la Tienda / Negocio</label>
                        <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                          {IMAGE_TARGET_SPECS.logo.recommendedRatioText}
                        </span>
                      </div>
                      <span className="text-[11px] text-muted-foreground block">
                        Espacio en tarjeta: recuadro cuadrado del encabezado junto al título. Usa imagen centrada o fondo transparente.
                      </span>
                    </div>
                  </div>

                  {formData.logo && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setFormData({ ...formData, logo: '' })}
                      className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 h-8 gap-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Quitar Logo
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
                      <span>Examinar dispositivo</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleImageFileUpload('logo', e)}
                      />
                    </label>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                      O pegar enlace web (URL):
                    </label>
                    <Input
                      value={formData.logo}
                      onChange={(e) => setFormData({ ...formData, logo: e.target.value })}
                      placeholder="https://ejemplo.com/logo.png"
                      className="h-9 text-xs rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {/* 2. BANNER PANORÁMICO DE CABECERA */}
              <div className="p-4 rounded-2xl bg-muted/40 border border-border space-y-3">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="text-xs font-black text-foreground block">Banner Panorámico de Tienda</label>
                      <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                        {IMAGE_TARGET_SPECS.banner.recommendedRatioText}
                      </span>
                    </div>
                    <span className="text-[11px] text-muted-foreground block">
                      Espacio en tarjeta: franja superior limpia sobre el encabezado y portada ancha del catálogo. Evita textos muy pegados a los bordes.
                    </span>
                  </div>

                  {formData.banner && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setFormData({ ...formData, banner: '' })}
                      className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 h-8 gap-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Quitar Banner
                    </Button>
                  )}
                </div>

                {formData.banner && (
                  <div className="w-full aspect-[12/5] max-h-40 rounded-xl overflow-hidden border border-border bg-background relative shadow-xs">
                    <img src={formData.banner} alt="Banner" className="w-full h-full object-cover" />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                      Subir archivo desde PC / Móvil:
                    </label>
                    <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-dashed border-border bg-background hover:bg-muted cursor-pointer transition-colors text-xs font-bold text-foreground">
                      <Upload className="h-3.5 w-3.5 text-amber-500" />
                      <span>Examinar banner local</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleImageFileUpload('banner', e)}
                      />
                    </label>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                      O pegar enlace web (URL):
                    </label>
                    <Input
                      value={formData.banner}
                      onChange={(e) => setFormData({ ...formData, banner: e.target.value })}
                      placeholder="https://ejemplo.com/banner.jpg"
                      className="h-9 text-xs rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {/* 3. IMAGEN DESTACADA / PORTADA / FACHADA (storeImage) */}
              <div className="p-4 rounded-2xl bg-muted/40 border border-border space-y-3">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-20 aspect-[4/3] rounded-xl bg-background border border-border p-1 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
                      {formData.storeImage ? (
                        <img src={formData.storeImage} alt="Fachada o portada" className="h-full w-full object-cover rounded-lg" />
                      ) : (
                        <Camera className="h-6 w-6 text-muted-foreground/40" />
                      )}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="text-xs font-black text-foreground block">Foto de Portada / Imagen Destacada</label>
                        <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                          {IMAGE_TARGET_SPECS.storeImage.recommendedRatioText}
                        </span>
                      </div>
                      <span className="text-[11px] text-muted-foreground block">
                        Espacio en tarjeta: marca de agua suave en el centro de la tarjeta (debajo de ubicación y descripción). Se recomienda fotografía real del local o surtido.
                      </span>
                    </div>
                  </div>

                  {formData.storeImage && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setFormData({ ...formData, storeImage: '' })}
                      className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 h-8 gap-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Quitar Imagen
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
                      <span>Examinar imagen local</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleImageFileUpload('storeImage', e)}
                      />
                    </label>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                      O pegar enlace web (URL):
                    </label>
                    <Input
                      value={formData.storeImage}
                      onChange={(e) => setFormData({ ...formData, storeImage: e.target.value })}
                      placeholder="https://ejemplo.com/fachada.jpg"
                      className="h-9 text-xs rounded-xl"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 3. SECCIÓN DESTACADA: COMISIÓN DE LA TIENDA / TASA DE PLATAFORMA */}
            <div className="pt-5 border-t border-border space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <div className="p-2 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400">
                      <BadgePercent className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-black text-foreground flex items-center gap-2">
                        {platformMode ? 'Tasa de Comisión Predeterminada de la Plaza' : 'Tasa de Comisión de la Tienda'}
                        <Badge variant="outline" className="text-[10px] bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-300 dark:border-purple-800">
                          {formData.commissionRate || 5}% Pactado
                        </Badge>
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {platformMode
                          ? 'Comisión base asignada por defecto a las tiendas de la plataforma PaTí. Puedes personalizar cada una de forma individual.'
                          : 'Porcentaje de comisión que retiene la plataforma sobre el volumen total de ventas de esta tienda.'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-4 bg-purple-50/60 dark:bg-purple-950/20 rounded-2xl border border-purple-200/70 dark:border-purple-800/60 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <label className="text-xs font-bold text-foreground">
                      Porcentaje de Comisión (%)
                    </label>
                    <p className="text-[11px] text-muted-foreground">
                      Rango recomendado entre 3% y 15% según el tipo de producto y logística.
                    </p>
                  </div>
                  <div className="w-36 relative">
                    <Input
                      type="number"
                      min={0}
                      max={50}
                      step={0.5}
                      value={formData.commissionRate}
                      onChange={(e) => setFormData({ ...formData, commissionRate: Number(e.target.value) })}
                      className="rounded-xl font-black text-lg text-center pr-8 border-purple-300 dark:border-purple-700 focus:ring-purple-500"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 font-black text-sm text-purple-600 dark:text-purple-400 pointer-events-none">
                      %
                    </span>
                  </div>
                </div>

                {/* Simulador Interactivo de Comisión */}
                <div className="pt-2 border-t border-purple-200/50 dark:border-purple-800/40 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-background border border-border">
                    <span className="text-[10px] text-muted-foreground block font-medium">Ejemplo Venta Bruta:</span>
                    <span className="text-sm font-black text-foreground">$1,000 CUP</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-background border border-emerald-500/20">
                    <span className="text-[10px] text-emerald-700 dark:text-emerald-400 block font-medium">Neto para la Tienda:</span>
                    <span className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                      ${Math.round(1000 * (1 - (formData.commissionRate || 5) / 100)).toLocaleString()} CUP
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-background border border-purple-500/20">
                    <span className="text-[10px] text-purple-700 dark:text-purple-400 block font-medium">Comisión PaTí ({formData.commissionRate || 5}%):</span>
                    <span className="text-sm font-black text-purple-600 dark:text-purple-400">
                      ${Math.round(1000 * ((formData.commissionRate || 5) / 100)).toLocaleString()} CUP
                    </span>
                  </div>
                </div>

                {/* Política Global de Plazo y Monto Umbral de Cobro (solo plataforma) */}
                {platformMode && (
                  <div className="pt-3 border-t border-purple-200/50 dark:border-purple-800/40 grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-background border border-purple-200/70 dark:border-purple-800/50 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold text-foreground">
                          Plazo Máx. desde Último Pago (días)
                        </label>
                        <Badge variant="outline" className="text-[10px] font-bold">
                          Base: {DEFAULT_COMMISSION_MAX_DAYS}d
                        </Badge>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {[7, 10, 15, 30].map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setFormData({ ...formData, defaultCommissionMaxDays: d })}
                            className={`px-2 py-1 rounded-lg text-[11px] font-black border ${
                              Number(formData.defaultCommissionMaxDays) === d
                                ? 'bg-purple-600 text-white border-purple-600'
                                : 'bg-muted/50 border-border text-foreground'
                            }`}
                          >
                            {d}d
                          </button>
                        ))}
                        <Input
                          type="number"
                          min={1}
                          max={180}
                          value={formData.defaultCommissionMaxDays}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              defaultCommissionMaxDays: Math.max(1, Math.min(180, Number(e.target.value) || 1)),
                            })
                          }
                          className="h-8 w-20 rounded-xl font-black text-center text-xs"
                        />
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Días máximos permitidos desde la última liquidación antes de exigir cobro (anulable por tienda).
                      </p>
                    </div>

                    <div className="p-3 rounded-xl bg-background border border-purple-200/70 dark:border-purple-800/50 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold text-foreground">
                          Monto Umbral de Cobro / Alerta (CUP)
                        </label>
                        <Badge variant="outline" className="text-[10px] font-bold">
                          {Number(formData.defaultCommissionAlertThresholdCUP) === 0
                            ? 'Solo por días'
                            : `$${Number(formData.defaultCommissionAlertThresholdCUP || 0).toLocaleString()} CUP`}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {[0, 500, 1000, 2500, 5000].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setFormData({ ...formData, defaultCommissionAlertThresholdCUP: amt })}
                            className={`px-2 py-1 rounded-lg text-[11px] font-black border ${
                              Number(formData.defaultCommissionAlertThresholdCUP) === amt
                                ? 'bg-purple-600 text-white border-purple-600'
                                : 'bg-muted/50 border-border text-foreground'
                            }`}
                          >
                            {amt === 0 ? 'Sin mínimo' : `$${amt.toLocaleString()}`}
                          </button>
                        ))}
                        <Input
                          type="number"
                          min={0}
                          step={100}
                          value={formData.defaultCommissionAlertThresholdCUP}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              defaultCommissionAlertThresholdCUP: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="h-8 w-24 rounded-xl font-black text-center text-xs"
                        />
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Si el saldo pendiente alcanza este monto antes del plazo (0 = solo controlar por días), se activa alerta de cobro.
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                  <Info className="w-3.5 h-3.5 text-purple-500 shrink-0" />
                  <span>
                    <strong>¿Dónde más se gestiona?</strong> También puedes observar el comportamiento por período y ajustar plazos/montos por tienda desde <strong>Tiendas Alojadas</strong> y <strong>Finanzas & Comisiones</strong>.
                  </span>
                </div>
              </div>
            </div>

            {/* 3. SECCIÓN DE ENVÍOS Y MENSAJERÍA */}
            {!platformMode && (
              <div className="pt-5 border-t border-border space-y-4">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-black flex items-center gap-2 text-foreground">
                      <Truck className="w-4 h-4 text-amber-500" />
                      Tarifas de Entrega a Domicilio y Mensajería
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Configura el cálculo por kilómetro (Tarifa Base + Costo/Km) para cobros precisos al cliente.
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      className="sr-only peer"
                      checked={formData.homeDeliveryEnabled}
                      onChange={(e) => setFormData({ ...formData, homeDeliveryEnabled: e.target.checked })}
                    />
                    <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                </div>

                {formData.homeDeliveryEnabled && (
                  <div className="p-4 bg-muted/40 rounded-2xl border border-border space-y-4 animate-in fade-in">
                    <div>
                      <label className="text-xs font-bold text-foreground">Modelo de Cobro de Envío</label>
                      <select
                        value={formData.homeDeliveryPriceType}
                        onChange={(e: any) => setFormData({ ...formData, homeDeliveryPriceType: e.target.value })}
                        className="w-full mt-1.5 h-10 bg-background border border-border rounded-xl px-3 text-xs font-bold text-foreground focus:ring-2 focus:ring-amber-500 outline-none"
                      >
                        <option value="by_distance">Tarifa por Kilómetros (Tarifa Base + Costo por Km) [Recomendado]</option>
                        <option value="fixed">Tarifa Fija Única</option>
                        <option value="by_zone">Por Zonas o Municipios</option>
                        <option value="consult">A Consultar con el Vendedor</option>
                      </select>
                    </div>

                    {formData.homeDeliveryPriceType === 'by_distance' && (
                      <div className="space-y-3 pt-2">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="text-xs font-semibold text-muted-foreground">Tarifa Base Mínima ($)</label>
                            <Input
                              type="number"
                              min={0}
                              value={formData.homeDeliveryBasePrice}
                              onChange={(e) => setFormData({ ...formData, homeDeliveryBasePrice: Number(e.target.value) || 0 })}
                              className="mt-1 rounded-xl font-bold"
                              placeholder="200"
                            />
                            <span className="text-[10px] text-muted-foreground">Costo de salida/arranque</span>
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-muted-foreground">Costo por Kilómetro ($/km)</label>
                            <Input
                              type="number"
                              min={0}
                              value={formData.homeDeliveryPricePerKm}
                              onChange={(e) => setFormData({ ...formData, homeDeliveryPricePerKm: Number(e.target.value) || 0 })}
                              className="mt-1 rounded-xl font-bold"
                              placeholder="50"
                            />
                            <span className="text-[10px] text-muted-foreground">Variable por distancia</span>
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-muted-foreground">Distancia Máxima (km)</label>
                            <Input
                              type="number"
                              min={1}
                              value={formData.homeDeliveryMaxDistance}
                              onChange={(e) => setFormData({ ...formData, homeDeliveryMaxDistance: Number(e.target.value) || 30 })}
                              className="mt-1 rounded-xl font-bold"
                              placeholder="30"
                            />
                            <span className="text-[10px] text-muted-foreground">Límite de cobertura</span>
                          </div>
                        </div>

                        {/* Visualizador de la fórmula */}
                        <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-start gap-2.5 text-xs">
                          <Calculator className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                          <div className="space-y-0.5">
                            <span className="font-bold text-amber-800 dark:text-amber-300">
                              Fórmula: Total Envío = ${formData.homeDeliveryBasePrice} + (Distancia en Km × ${formData.homeDeliveryPricePerKm})
                            </span>
                            <p className="text-[11px] text-muted-foreground">
                              Ejemplo: Un pedido a 5.0 km cobrará: ${formData.homeDeliveryBasePrice} + (5 × ${formData.homeDeliveryPricePerKm}) = ${(Number(formData.homeDeliveryBasePrice) + 5 * Number(formData.homeDeliveryPricePerKm)).toLocaleString()} {formData.mainCurrency}.
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    {formData.homeDeliveryPriceType === 'fixed' && (
                      <div>
                        <label className="text-xs font-semibold text-muted-foreground">Tarifa Fija de Entrega ($)</label>
                        <Input
                          type="number"
                          min={0}
                          value={formData.homeDeliveryPrice}
                          onChange={(e) => setFormData({ ...formData, homeDeliveryPrice: Number(e.target.value) || 0 })}
                          className="mt-1 rounded-xl font-bold"
                          placeholder="200"
                        />
                      </div>
                    )}

                    <div>
                      <label className="text-xs font-semibold text-muted-foreground">Descripción o Zonas de Cobertura</label>
                      <Input
                        value={formData.homeDeliveryPlaces}
                        onChange={(e) => setFormData({ ...formData, homeDeliveryPlaces: e.target.value })}
                        placeholder="Ej: Toda La Habana, Playa, Vedado, Cerro..."
                        className="mt-1 rounded-xl"
                      />
                    </div>

                    {/* Zonas de entrega nombradas */}
                    <div className="pt-3 border-t border-border/60 space-y-2.5">
                      <label className="text-xs font-bold text-foreground block">
                        Zonas de Entrega con Tarifa Específica ({formData.homeDeliveryZones.length})
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <Input
                          value={newZoneName}
                          onChange={(e) => setNewZoneName(e.target.value)}
                          placeholder="Ej: Vedado / Centro Habana"
                          className="rounded-xl text-xs flex-1"
                        />
                        <Input
                          type="number"
                          min={0}
                          value={newZonePrice}
                          onChange={(e) => setNewZonePrice(Number(e.target.value) || 0)}
                          placeholder="Tarifa CUP"
                          className="rounded-xl text-xs w-full sm:w-32 font-bold"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            const trimmed = newZoneName.trim();
                            if (!trimmed) {
                              toast.error('Escribe el nombre de la zona');
                              return;
                            }
                            setFormData({
                              ...formData,
                              homeDeliveryZones: [
                                ...formData.homeDeliveryZones,
                                { id: `zone-${Date.now()}`, name: trimmed, price: Number(newZonePrice) || 0, currency: formData.mainCurrency || 'CUP' }
                              ]
                            });
                            setNewZoneName('');
                          }}
                          className="rounded-xl text-xs font-bold gap-1 shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" /> Añadir Zona
                        </Button>
                      </div>
                      {formData.homeDeliveryZones.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {formData.homeDeliveryZones.map((z) => (
                            <div key={z.id} className="flex items-center justify-between px-3 py-2 rounded-xl bg-background border border-border text-xs">
                              <div>
                                <span className="font-bold text-foreground block">{z.name}</span>
                                <span className="text-[11px] text-emerald-600 font-black">${Number(z.price).toLocaleString()} {z.currency || 'CUP'}</span>
                              </div>
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                onClick={() => setFormData({
                                  ...formData,
                                  homeDeliveryZones: formData.homeDeliveryZones.filter((item) => item.id !== z.id)
                                })}
                                className="h-7 w-7 text-rose-500"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Ubicación y Punto GPS de la Tienda para cálculo por Kilómetro */}
                    <div className="pt-4 border-t border-border/60 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <label className="text-xs font-black text-foreground flex items-center gap-1.5">
                            <Compass className="w-4 h-4 text-emerald-600" />
                            Punto GPS y Ubicación Territorial de la Tienda
                          </label>
                          <p className="text-[11px] text-muted-foreground">
                            Punto de partida desde donde se mide la distancia exacta hasta la casa de cada comprador.
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isDetectingGps}
                            onClick={() => {
                              if (!navigator.geolocation) {
                                toast.error('Tu navegador no soporta geolocalización GPS');
                                return;
                              }
                              setIsDetectingGps(true);
                              navigator.geolocation.getCurrentPosition(
                                (pos) => {
                                  setIsDetectingGps(false);
                                  setFormData((prev) => ({
                                    ...prev,
                                    coordLat: pos.coords.latitude.toFixed(6),
                                    coordLng: pos.coords.longitude.toFixed(6),
                                  }));
                                  toast.success('GPS actual de tu tienda capturado. Recuerda presionar "Guardar Cambios".');
                                },
                                () => {
                                  setIsDetectingGps(false);
                                  toast.error('No se pudo obtener el GPS. Puedes elegir municipio y usar su centro o escribir coordenadas.');
                                },
                                { enableHighAccuracy: true, timeout: 9000 }
                              );
                            }}
                            className="h-8 rounded-xl text-[11px] font-bold gap-1 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            {isDetectingGps ? 'Detectando...' : 'Detectar GPS aquí'}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              const resolved = resolveStoreCoordinates({
                                location: {
                                  province: formData.province,
                                  municipality: formData.municipality,
                                  locality: formData.locality,
                                },
                              } as any);
                              if (resolved) {
                                setFormData((prev) => ({
                                  ...prev,
                                  coordLat: resolved.lat.toFixed(6),
                                  coordLng: resolved.lng.toFixed(6),
                                }));
                                toast.success(`Centrado en ${formData.municipality || formData.province}`);
                              } else {
                                toast.error('No encontramos coordenadas para ese municipio');
                              }
                            }}
                            className="h-8 rounded-xl text-[11px] font-bold gap-1"
                          >
                            <MapPin className="w-3.5 h-3.5 text-amber-500" />
                            Centrar en Municipio
                          </Button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="text-[11px] font-bold text-muted-foreground">Provincia</label>
                          <select
                            value={formData.province}
                            onChange={(e) => {
                              const nextProv = e.target.value;
                              const nextMunis = CUBAN_PROVINCES_MUNICIPALITIES[nextProv] || [];
                              setFormData({
                                ...formData,
                                province: nextProv,
                                municipality: nextMunis[0] || '',
                              });
                            }}
                            className="w-full mt-1 h-9 bg-background border border-border rounded-xl px-2.5 text-xs font-bold text-foreground"
                          >
                            {Object.keys(CUBAN_PROVINCES_MUNICIPALITIES).map((prov) => (
                              <option key={prov} value={prov}>{prov}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-muted-foreground">Municipio</label>
                          <select
                            value={formData.municipality}
                            onChange={(e) => setFormData({ ...formData, municipality: e.target.value })}
                            className="w-full mt-1 h-9 bg-background border border-border rounded-xl px-2.5 text-xs font-bold text-foreground"
                          >
                            {(CUBAN_PROVINCES_MUNICIPALITIES[formData.province] || [formData.municipality]).map((muni) => (
                              <option key={muni} value={muni}>{muni}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-muted-foreground">Localidad / Reparto</label>
                          <Input
                            value={formData.locality}
                            onChange={(e) => setFormData({ ...formData, locality: e.target.value })}
                            placeholder="Ej: Vedado"
                            className="mt-1 h-9 rounded-xl text-xs"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="text-[11px] font-bold text-muted-foreground">Latitud GPS de la Tienda</label>
                          <Input
                            value={formData.coordLat}
                            onChange={(e) => setFormData({ ...formData, coordLat: e.target.value })}
                            placeholder="Ej: 23.136500"
                            className="mt-1 h-9 rounded-xl font-mono text-xs"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-muted-foreground">Longitud GPS de la Tienda</label>
                          <Input
                            value={formData.coordLng}
                            onChange={(e) => setFormData({ ...formData, coordLng: e.target.value })}
                            placeholder="Ej: -82.383000"
                            className="mt-1 h-9 rounded-xl font-mono text-xs"
                          />
                        </div>
                      </div>

                      {formData.coordLat && formData.coordLng && (
                        <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold flex items-center justify-between bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3 py-2">
                          <span>Punto GPS configurado ({formData.coordLat}, {formData.coordLng})</span>
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${formData.coordLat},${formData.coordLng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline font-bold"
                          >
                            Verificar en Mapa
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 4. SECCIÓN DE MARGEN DE GANANCIA PROTEGIDO Y PRECIO TOPE SUPERIOR */}
            {!platformMode && (
              <div className="pt-5 border-t border-border space-y-4">
                {!isStoreAdmin ? (
                  <div className="p-4 bg-muted/40 rounded-2xl border border-dashed border-border flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                      <Lock className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-black text-foreground">Modelo Financiero & Márgenes Protegidos</h4>
                        <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 text-[9px] font-black uppercase">
                          Solo Administrador Titular
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        Los costos, el margen de ganancia protegido (máximo 50%) y la propuesta de precio tope superior son información confidencial de la administración. Solo el administrador titular de esta tienda tiene autorización para ver y editar estos parámetros.
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-black flex items-center gap-2 text-foreground">
                            <ShieldCheck className="w-4 h-4 text-emerald-600" />
                            Modelo Financiero: Margen Protegido & Precio Tope
                          </h3>
                          <Badge className="bg-emerald-600 text-white text-[9px] font-black uppercase">
                            Solo Administrador
                          </Badge>
                          <Badge className="bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-500/30 text-[9px] font-black uppercase">
                            Tope Máx 50%
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Garantiza un suelo inviolable de rentabilidad (máximo 50%) y la propuesta de precio tope superior para ventas, empaques y mayoreo.
                        </p>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          className="sr-only peer"
                          checked={formData.protectedMarginEnabled}
                          onChange={(e) => setFormData({ ...formData, protectedMarginEnabled: e.target.checked })}
                        />
                        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                      </label>
                    </div>

                    {formData.protectedMarginEnabled && (
                      <div className="p-4 bg-muted/40 rounded-2xl border border-border space-y-4 animate-in fade-in">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          {/* 1. Margen Suelo Protegido (Max 50%) */}
                          <div>
                            <div className="flex items-center justify-between">
                              <label className="text-xs font-bold text-foreground">Margen Suelo Protegido (%)</label>
                              <Badge className="bg-amber-500/20 text-amber-600 dark:text-amber-300 border-none text-[8px] py-0 px-1 font-bold">
                                Máx 50%
                              </Badge>
                            </div>
                            <div className="relative mt-1">
                              <Percent className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-emerald-600" />
                              <Input
                                type="number"
                                min={1}
                                max={50}
                                step={0.5}
                                value={formData.minProfitMargin}
                                onChange={(e) => {
                                  const clamped = clampProtectedMargin(Number(e.target.value));
                                  setFormData({ ...formData, minProfitMargin: clamped });
                                }}
                                className="pl-9 font-bold text-base rounded-xl"
                                placeholder="15"
                              />
                            </div>
                            <div className="flex items-center gap-1 mt-1.5">
                              {[15, 20, 30, 50].map((preset) => (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() => setFormData({ ...formData, minProfitMargin: preset })}
                                  className={`text-[9px] font-black px-1.5 py-0.5 rounded transition-colors ${
                                    formData.minProfitMargin === preset
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-muted hover:bg-muted-foreground/20 text-foreground'
                                  }`}
                                >
                                  {preset}%
                                </button>
                              ))}
                            </div>
                            <span className="text-[10px] text-muted-foreground block mt-1">Suelo inviolable para no trabajar a pérdida.</span>
                          </div>

                          {/* 2. Margen Objetivo Regular (Max 50%) */}
                          <div>
                            <div className="flex items-center justify-between">
                              <label className="text-xs font-bold text-foreground">Margen Objetivo Regular (%)</label>
                              <Badge className="bg-amber-500/20 text-amber-600 dark:text-amber-300 border-none text-[8px] py-0 px-1 font-bold">
                                Máx 50%
                              </Badge>
                            </div>
                            <div className="relative mt-1">
                              <Percent className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                              <Input
                                type="number"
                                min={1}
                                max={50}
                                step={0.5}
                                value={formData.defaultProfitMargin}
                                onChange={(e) => {
                                  const clamped = clampProtectedMargin(Number(e.target.value));
                                  setFormData({ ...formData, defaultProfitMargin: clamped });
                                }}
                                className="pl-9 font-bold text-base rounded-xl"
                                placeholder="30"
                              />
                            </div>
                            <div className="flex items-center gap-1 mt-1.5">
                              {[20, 25, 30, 40, 50].map((preset) => (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() => setFormData({ ...formData, defaultProfitMargin: preset })}
                                  className={`text-[9px] font-black px-1.5 py-0.5 rounded transition-colors ${
                                    formData.defaultProfitMargin === preset
                                      ? 'bg-primary text-primary-foreground'
                                      : 'bg-muted hover:bg-muted-foreground/20 text-foreground'
                                  }`}
                                >
                                  {preset}%
                                </button>
                              ))}
                            </div>
                            <span className="text-[10px] text-muted-foreground block mt-1">Margen comercial estándar de catálogo.</span>
                          </div>

                          {/* 3. Margen al Precio Tope Superior */}
                          <div>
                            <div className="flex items-center justify-between">
                              <label className="text-xs font-bold text-foreground">Margen al Precio Tope (%)</label>
                              <Badge className="bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 border-none text-[8px] py-0 px-1 font-bold">
                                P_tope
                              </Badge>
                            </div>
                            <div className="relative mt-1">
                              <TrendingUp className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-indigo-500" />
                              <Input
                                type="number"
                                min={20}
                                max={80}
                                step={1}
                                value={formData.defaultCeilingMarginPercent}
                                onChange={(e) => setFormData({ ...formData, defaultCeilingMarginPercent: Math.max(15, Number(e.target.value) || 40) })}
                                className="pl-9 font-bold text-base rounded-xl"
                                placeholder="40"
                              />
                            </div>
                            <div className="flex items-center gap-1 mt-1.5">
                              {[35, 40, 50, 60].map((preset) => (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() => setFormData({ ...formData, defaultCeilingMarginPercent: preset })}
                                  className={`text-[9px] font-black px-1.5 py-0.5 rounded transition-colors ${
                                    formData.defaultCeilingMarginPercent === preset
                                      ? 'bg-indigo-600 text-white'
                                      : 'bg-muted hover:bg-muted-foreground/20 text-foreground'
                                  }`}
                                >
                                  {preset}%
                                </button>
                              ))}
                            </div>
                            <span className="text-[10px] text-muted-foreground block mt-1">Define el tope superior para dejar margen a escalas.</span>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                          <div>
                            <label className="text-xs font-bold text-foreground">Modalidad de Cálculo Financiero</label>
                            <select
                              value={formData.marginCalculationMode}
                              onChange={(e: any) => setFormData({ ...formData, marginCalculationMode: e.target.value })}
                              className="w-full mt-1.5 h-10 bg-background border border-border rounded-xl px-3 text-xs font-bold text-foreground focus:ring-2 focus:ring-emerald-500 outline-none"
                            >
                              <option value="margin">Margen Comercial sobre Venta: (Precio - Costo) / Precio [Estándar Internacional]</option>
                              <option value="markup">Margen sobre Costo / Recargo (Markup): (Precio - Costo) / Costo</option>
                            </select>
                          </div>

                          <div className="flex items-center gap-3 pt-6">
                            <label className="relative inline-flex items-center cursor-pointer shrink-0">
                              <input
                                type="checkbox"
                                className="sr-only peer"
                                checked={formData.autoApplyProtectedPrice}
                                onChange={(e) => setFormData({ ...formData, autoApplyProtectedPrice: e.target.checked })}
                              />
                              <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                            </label>
                            <div>
                              <span className="text-xs font-bold text-foreground block">Auto-aplicar precio piso al ingresar costo</span>
                              <span className="text-[10px] text-muted-foreground">Evita fijar precios por debajo del suelo protegido por error</span>
                            </div>
                          </div>
                        </div>

                        {/* Simulador Interactivo de Rentabilidad */}
                        {(() => {
                          const testCost = 1000;
                          const protMargin = clampProtectedMargin(formData.minProfitMargin || 15);
                          const ceilMargin = Math.max(protMargin + 5, Number(formData.defaultCeilingMarginPercent) || 40);
                          const floorPrice = formData.marginCalculationMode === 'margin'
                            ? Math.ceil(testCost / (1 - protMargin / 100))
                            : Math.ceil(testCost * (1 + protMargin / 100));
                          const ceilingPrice = formData.marginCalculationMode === 'margin'
                            ? Math.ceil(testCost / (1 - ceilMargin / 100))
                            : Math.ceil(testCost * (1 + ceilMargin / 100));
                          const profitFloor = Math.max(0, floorPrice - testCost);
                          const marginGap = Math.max(0, ceilingPrice - floorPrice);

                          return (
                            <div className="p-4 bg-emerald-500/10 border border-emerald-500/25 rounded-2xl space-y-3">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-black uppercase text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                                  <Sparkles className="w-4 h-4 text-emerald-600" />
                                  Simulador Actuarial (Costo de Ejemplo: $1,000 CUP)
                                </span>
                                <Badge className="bg-emerald-600 text-white text-[9px] font-black uppercase">
                                  Modelo Activo
                                </Badge>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                                <div className="p-2.5 bg-card rounded-xl border border-border">
                                  <span className="text-[10px] text-muted-foreground font-semibold block">Precio Piso Protegido:</span>
                                  <span className="font-black text-sm text-emerald-600 dark:text-emerald-400">
                                    ${floorPrice.toLocaleString()} CUP
                                  </span>
                                  <span className="text-[9px] text-muted-foreground block mt-0.5">Suelo mínimo inviolable</span>
                                </div>
                                <div className="p-2.5 bg-card rounded-xl border border-border">
                                  <span className="text-[10px] text-muted-foreground font-semibold block">Ganancia Mínima:</span>
                                  <span className="font-black text-sm text-emerald-600 dark:text-emerald-400">
                                    +${profitFloor.toLocaleString()} CUP
                                  </span>
                                  <span className="text-[9px] text-muted-foreground block mt-0.5">Margen {protMargin}% garantizado</span>
                                </div>
                                <div className="p-2.5 bg-card rounded-xl border border-border">
                                  <span className="text-[10px] text-muted-foreground font-semibold block">Precio Tope Superior:</span>
                                  <span className="font-black text-sm text-indigo-600 dark:text-indigo-400">
                                    ${ceilingPrice.toLocaleString()} CUP
                                  </span>
                                  <span className="text-[9px] text-muted-foreground block mt-0.5">Tope minorista ({ceilMargin}%)</span>
                                </div>
                                <div className="p-2.5 bg-card rounded-xl border border-border">
                                  <span className="text-[10px] text-muted-foreground font-semibold block">Colchón de Descuentos:</span>
                                  <span className="font-black text-sm text-amber-600 dark:text-amber-400">
                                    ${marginGap.toLocaleString()} CUP
                                  </span>
                                  <span className="text-[9px] text-muted-foreground block mt-0.5">Para mayoreo y empaques</span>
                                </div>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* 5. INVENTARIO, FIDELIDAD, POLÍTICAS Y REDES (MODO TIENDA) */}
            {!platformMode && (
              <div className="pt-5 border-t border-border space-y-5">
                {/* Stock Alert & Loyalty */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-2xl bg-muted/40 border border-border space-y-2">
                    <label className="text-xs font-black text-foreground block">
                      Umbral de Alerta de Stock Bajo
                    </label>
                    <Input
                      type="number"
                      min={1}
                      max={100}
                      value={formData.lowStockThreshold}
                      onChange={(e) => setFormData({ ...formData, lowStockThreshold: Math.max(1, Number(e.target.value) || 5) })}
                      className="rounded-xl font-bold"
                    />
                    <span className="text-[11px] text-muted-foreground block">
                      Te avisaremos en Inicio y Almacén cuando queden estas o menos unidades.
                    </span>
                  </div>

                  <div className="p-4 rounded-2xl bg-muted/40 border border-border space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-black text-foreground flex items-center gap-1.5">
                        <Star className="w-4 h-4 text-amber-500" /> Puntos de Fidelidad PaTí
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formData.loyaltyEnabled}
                          onChange={(e) => setFormData({ ...formData, loyaltyEnabled: e.target.checked })}
                          className="rounded"
                        />
                        <span>{formData.loyaltyEnabled ? 'Activa' : 'Inactiva'}</span>
                      </label>
                    </div>
                    <div className={`grid grid-cols-3 gap-2 transition-opacity ${!formData.loyaltyEnabled ? 'opacity-55' : ''}`}>
                      <div>
                        <label className="text-[10px] font-bold text-muted-foreground block">Pts / $100 CUP</label>
                        <Input
                          type="number"
                          min={1}
                          value={formData.loyaltyPointsPer100CUP === 0 ? '' : formData.loyaltyPointsPer100CUP}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              loyaltyPointsPer100CUP: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)),
                            })
                          }
                          onBlur={() =>
                            setFormData((prev) => ({
                              ...prev,
                              loyaltyPointsPer100CUP: Math.max(1, Math.round(Number(prev.loyaltyPointsPer100CUP) || 1)),
                            }))
                          }
                          className="rounded-xl text-xs font-bold mt-0.5"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-muted-foreground block">Valor 1 Pt (CUP)</label>
                        <Input
                          type="number"
                          min={1}
                          value={formData.loyaltyCupValuePerPoint === 0 ? '' : formData.loyaltyCupValuePerPoint}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              loyaltyCupValuePerPoint: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)),
                            })
                          }
                          onBlur={() =>
                            setFormData((prev) => ({
                              ...prev,
                              loyaltyCupValuePerPoint: Math.max(1, Math.round(Number(prev.loyaltyCupValuePerPoint) || 5)),
                            }))
                          }
                          className="rounded-xl text-xs font-bold mt-0.5"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-muted-foreground block">Tope canje (%)</label>
                        <Input
                          type="number"
                          min={5}
                          max={100}
                          value={formData.loyaltyMaxRedeemPercent === 0 ? '' : formData.loyaltyMaxRedeemPercent}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              loyaltyMaxRedeemPercent: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)),
                            })
                          }
                          onBlur={() =>
                            setFormData((prev) => ({
                              ...prev,
                              loyaltyMaxRedeemPercent: Math.min(100, Math.max(5, Math.round(Number(prev.loyaltyMaxRedeemPercent) || 30))),
                            }))
                          }
                          className="rounded-xl text-xs font-bold mt-0.5"
                        />
                      </div>
                    </div>
                    <span className="text-[10px] text-muted-foreground block">
                      {formData.loyaltyEnabled
                        ? `1 punto vale $${Math.max(1, Number(formData.loyaltyCupValuePerPoint) || 5).toLocaleString()} CUP en esta tienda (también configurable en Promociones → Puntos).`
                        : 'Promoción por puntos desactivada en esta tienda.'}
                    </span>
                  </div>
                </div>

                {/* Store Policies */}
                <div className="p-4 rounded-2xl bg-muted/40 border border-border space-y-3">
                  <h4 className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-2">
                    <FileText className="w-4 h-4 text-primary" />
                    Políticas Legales y de Servicio (/store/.../politicas/...)
                  </h4>
                  <div className="space-y-2.5">
                    <div>
                      <label className="text-xs font-bold text-foreground">Política de Envíos y Entregas</label>
                      <Textarea
                        rows={2}
                        value={formData.shippingPolicy}
                        onChange={(e) => setFormData({ ...formData, shippingPolicy: e.target.value })}
                        placeholder="Horarios de despacho, cobertura municipal y condiciones de entrega..."
                        className="mt-1 rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-foreground">Política de Devoluciones y Garantías</label>
                      <Textarea
                        rows={2}
                        value={formData.returnPolicy}
                        onChange={(e) => setFormData({ ...formData, returnPolicy: e.target.value })}
                        placeholder="Condiciones y plazos para cambios o reclamaciones..."
                        className="mt-1 rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-foreground">Política de Privacidad</label>
                      <Textarea
                        rows={2}
                        value={formData.privacyPolicy}
                        onChange={(e) => setFormData({ ...formData, privacyPolicy: e.target.value })}
                        placeholder="Uso exclusivo de datos de contacto para entregas y fidelidad..."
                        className="mt-1 rounded-xl text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* Social Links */}
                <div className="p-4 rounded-2xl bg-muted/40 border border-border space-y-3">
                  <h4 className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-2">
                    <Globe className="w-4 h-4 text-emerald-600" />
                    Redes Sociales de la Tienda
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-muted-foreground">Instagram</label>
                      <Input
                        value={formData.socialInstagram}
                        onChange={(e) => setFormData({ ...formData, socialInstagram: e.target.value })}
                        placeholder="@tutienda o URL"
                        className="mt-1 rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-muted-foreground">Facebook</label>
                      <Input
                        value={formData.socialFacebook}
                        onChange={(e) => setFormData({ ...formData, socialFacebook: e.target.value })}
                        placeholder="https://facebook.com/..."
                        className="mt-1 rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-muted-foreground">Canal / Grupo WhatsApp</label>
                      <Input
                        value={formData.socialWhatsapp}
                        onChange={(e) => setFormData({ ...formData, socialWhatsapp: e.target.value })}
                        placeholder="https://wa.me/..."
                        className="mt-1 rounded-xl text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* Impresora Térmica y Formato de Tickets */}
                <div className="p-4 rounded-2xl bg-muted/40 border border-border space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-2">
                      <Printer className="w-4 h-4 text-amber-500" />
                      Impresora Térmica y Formato de Tickets
                    </h4>
                    <Badge variant="outline" className="text-[10px] font-bold">
                      USB / Bluetooth / RawBT Android
                    </Badge>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-muted-foreground">Ancho de Papel Predeterminado</label>
                      <select
                        value={formData.thermalPaperWidth}
                        onChange={(e: any) => setFormData({ ...formData, thermalPaperWidth: e.target.value })}
                        className="w-full mt-1 h-9 bg-background border border-border rounded-xl px-2.5 text-xs font-bold text-foreground"
                      >
                        <option value="58mm">Rollo 58mm (Portátil Bluetooth / 32 columnas)</option>
                        <option value="80mm">Rollo 80mm (Mostrador / 48 columnas)</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-muted-foreground">NIT / Registro / Licencia (Opcional en Ticket)</label>
                      <Input
                        value={formData.thermalTaxId}
                        onChange={(e) => setFormData({ ...formData, thermalTaxId: e.target.value })}
                        placeholder="Ej: NIT 1234567890"
                        className="mt-1 h-9 rounded-xl text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-muted-foreground">Mensaje de Despedida / Garantía al Pie del Ticket</label>
                    <Input
                      value={formData.thermalFooterMessage}
                      onChange={(e) => setFormData({ ...formData, thermalFooterMessage: e.target.value })}
                      placeholder="Ej: Gracias por su compra. Revise su mercancía al recibir."
                      className="mt-1 h-9 rounded-xl text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* SECCIÓN DE NOSOTROS Y CANALES OFICIALES DE LA PLATAFORMA (MODO PLAZA) */}
            {platformMode && (
              <div className="pt-5 border-t border-border space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                    <Users className="w-4 h-4 text-amber-500" />
                    Página 'Nosotros', Misión y Contactos Oficiales
                  </h3>
                  <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30">
                    Visible en /nosotros
                  </Badge>
                </div>

                <div>
                  <label className="text-xs font-bold text-foreground">Misión de PaTí</label>
                  <Textarea
                    rows={3}
                    value={formData.aboutMission}
                    onChange={(e) => setFormData({ ...formData, aboutMission: e.target.value })}
                    placeholder="Misión social y comercial de la plataforma para Cuba..."
                    className="mt-1 rounded-xl"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-foreground">Historia y Valores</label>
                  <Textarea
                    rows={3}
                    value={formData.aboutStory}
                    onChange={(e) => setFormData({ ...formData, aboutStory: e.target.value })}
                    placeholder="Historia del proyecto y compromiso con el pueblo cubano..."
                    className="mt-1 rounded-xl"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-foreground">WhatsApp Oficial de Soporte</label>
                    <Input
                      value={formData.supportWhatsapp}
                      onChange={(e) => setFormData({ ...formData, supportWhatsapp: e.target.value })}
                      placeholder="+53 5466-1605"
                      className="mt-1 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-foreground">Teléfono Directo de Soporte</label>
                    <Input
                      value={formData.supportPhone}
                      onChange={(e) => setFormData({ ...formData, supportPhone: e.target.value })}
                      placeholder="+53 5466-1605"
                      className="mt-1 rounded-xl"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-foreground">Canal de Telegram Oficial</label>
                    <Input
                      value={formData.supportTelegram}
                      onChange={(e) => setFormData({ ...formData, supportTelegram: e.target.value })}
                      placeholder="@PaTiSoporteOficial"
                      className="mt-1 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-foreground">Correo Electrónico de Dirección</label>
                    <Input
                      value={formData.supportEmail}
                      onChange={(e) => setFormData({ ...formData, supportEmail: e.target.value })}
                      placeholder="ventasymercadeo.pati@gmail.com"
                      className="mt-1 rounded-xl"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-foreground">Dirección de Sede / Punto de Contacto</label>
                  <Input
                    value={formData.supportAddress}
                    onChange={(e) => setFormData({ ...formData, supportAddress: e.target.value })}
                    placeholder="Calle Línea y L, Vedado, Plaza de la Revolución, La Habana, Cuba"
                    className="mt-1 rounded-xl"
                  />
                </div>

                {/* Cuentas oficiales de cobro SaaS para suscripciones y liquidaciones */}
                <div className="pt-4 border-t border-border/60 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                      <CreditCard className="w-4 h-4 text-emerald-600" />
                      Cuentas de Cobro SaaS de la Plaza (Planes Fundador / Pro / Diáspora)
                    </h4>
                    <Badge variant="outline" className="text-[10px] font-bold">
                      Visible al comerciante al pagar su plan
                    </Badge>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-foreground">Tarjeta Transfermóvil (CUP)</label>
                      <Input
                        value={formData.platformTransferCard}
                        onChange={(e) => setFormData({ ...formData, platformTransferCard: e.target.value })}
                        placeholder="9225 xxxx xxxx xxxx"
                        className="mt-1 rounded-xl font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-foreground">Teléfono Transfermóvil (+53)</label>
                      <Input
                        value={formData.platformTransferPhone}
                        onChange={(e) => setFormData({ ...formData, platformTransferPhone: e.target.value })}
                        placeholder="+53 5466-1605"
                        className="mt-1 rounded-xl font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-foreground">Cuenta / Usuario EnZona</label>
                      <Input
                        value={formData.platformEnzonaAccount}
                        onChange={(e) => setFormData({ ...formData, platformEnzonaAccount: e.target.value })}
                        placeholder="usuario@enzona o tarjeta"
                        className="mt-1 rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-foreground">Cuenta Zelle (Plan Diáspora $9 USD)</label>
                      <Input
                        value={formData.platformZelleAccount}
                        onChange={(e) => setFormData({ ...formData, platformZelleAccount: e.target.value })}
                        placeholder="correo o teléfono Zelle USA"
                        className="mt-1 rounded-xl text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-foreground">WhatsApp Oficial de Facturación / Comprobantes</label>
                    <Input
                      value={formData.platformBillingWhatsapp}
                      onChange={(e) => setFormData({ ...formData, platformBillingWhatsapp: e.target.value })}
                      placeholder="+53 5466-1605"
                      className="mt-1 rounded-xl font-mono text-xs"
                    />
                  </div>
                </div>

                {/* Tarifas Oficiales Editables de Planes SaaS */}
                <div className="pt-4 border-t border-border/60 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <h4 className="text-xs font-black uppercase tracking-wider text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-amber-500" />
                        Tarifas Oficiales de Planes SaaS (Modificables)
                      </h4>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Actualiza los precios mensuales y anuales. Se reflejan al instante en PaTí+, en el cobro de tiendas y en las alertas de vencimiento.
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setFormData({
                          ...formData,
                          saasPlanPricing: DEFAULT_SAAS_PLAN_PRICING,
                        })
                      }
                      className="h-8 rounded-xl text-[11px] font-bold"
                    >
                      Restaurar base
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                    {/* Plan Fundador (Oferta Pro + IA con fecha de caducidad) */}
                    {(() => {
                      const offerStatus = getFundadorOfferStatus(formData.saasPlanPricing);
                      const dObj = new Date(offerStatus.endsAt);
                      const dateInputValue = `${dObj.getFullYear()}-${String(dObj.getMonth() + 1).padStart(2, '0')}-${String(dObj.getDate()).padStart(2, '0')}`;
                      return (
                        <div className="p-3.5 rounded-2xl bg-amber-500/5 border border-amber-500/35 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black text-foreground">Plan Fundador (Pro+IA)</span>
                            <Badge className={`text-[9px] font-black ${offerStatus.isAvailable ? 'bg-amber-500 text-slate-950' : 'bg-rose-600 text-white'}`}>
                              {offerStatus.isAvailable ? 'OFERTA ACTIVA' : 'CADUCADA'}
                            </Badge>
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-muted-foreground block">Mensual (CUP)</label>
                            <Input
                              type="number"
                              min={0}
                              step={50}
                              value={formData.saasPlanPricing?.fundador?.monthlyPriceCUP ?? 1900}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  saasPlanPricing: {
                                    ...formData.saasPlanPricing,
                                    fundador: {
                                      ...formData.saasPlanPricing.fundador,
                                      monthlyPriceCUP: Math.max(0, Number(e.target.value) || 0),
                                    },
                                  },
                                })
                              }
                              className="mt-1 h-9 rounded-xl font-black text-xs tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-muted-foreground block">Anual (CUP)</label>
                            <Input
                              type="number"
                              min={0}
                              step={100}
                              value={formData.saasPlanPricing?.fundador?.annualPriceCUP ?? 19000}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  saasPlanPricing: {
                                    ...formData.saasPlanPricing,
                                    fundador: {
                                      ...formData.saasPlanPricing.fundador,
                                      annualPriceCUP: Math.max(0, Number(e.target.value) || 0),
                                    },
                                  },
                                })
                              }
                              className="mt-1 h-9 rounded-xl font-black text-xs tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-muted-foreground block">
                              Fecha de caducidad oferta
                            </label>
                            <Input
                              type="date"
                              value={dateInputValue}
                              onChange={(e) => {
                                if (!e.target.value) return;
                                const parsed = new Date(`${e.target.value}T23:59:59`).getTime();
                                if (!Number.isFinite(parsed)) return;
                                setFormData({
                                  ...formData,
                                  saasPlanPricing: {
                                    ...formData.saasPlanPricing,
                                    fundador: {
                                      ...formData.saasPlanPricing.fundador,
                                      offerEndsAt: parsed,
                                    },
                                  },
                                });
                              }}
                              className="mt-1 h-9 rounded-xl font-bold text-xs"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-muted-foreground block">
                              Meses Pro+IA extra al cerrar
                            </label>
                            <Input
                              type="number"
                              min={0}
                              max={24}
                              step={1}
                              value={formData.saasPlanPricing?.fundador?.bonusMonths ?? 3}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  saasPlanPricing: {
                                    ...formData.saasPlanPricing,
                                    fundador: {
                                      ...formData.saasPlanPricing.fundador,
                                      bonusMonths: Math.min(24, Math.max(0, Number(e.target.value) || 0)),
                                    },
                                  },
                                })
                              }
                              className="mt-1 h-9 rounded-xl font-black text-xs tabular-nums"
                            />
                            <p className="text-[10px] text-amber-700 dark:text-amber-300 mt-1 leading-snug">
                              Al cerrar ({offerStatus.endsAtDateStr}), pagan tarifa Estándar y siguen como Pro+IA hasta {offerStatus.bonusEndsAtDateStr}.
                            </p>
                          </div>
                          <label className="flex items-center justify-between gap-2 pt-1 text-[11px] font-bold text-foreground cursor-pointer">
                            <span>Permitir nuevas altas</span>
                            <input
                              type="checkbox"
                              checked={formData.saasPlanPricing?.fundador?.offerEnabled !== false}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  saasPlanPricing: {
                                    ...formData.saasPlanPricing,
                                    fundador: {
                                      ...formData.saasPlanPricing.fundador,
                                      offerEnabled: e.target.checked,
                                    },
                                  },
                                })
                              }
                              className="h-4 w-4 accent-amber-500 rounded"
                            />
                          </label>
                        </div>
                      );
                    })()}

                    {/* Plan Estándar (Permanente) */}
                    <div className="p-3.5 rounded-2xl bg-muted/40 border border-border space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-foreground">Plan Estándar</span>
                        <Badge variant="outline" className="text-[9px] font-black">Permanente CUP</Badge>
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-muted-foreground block">Mensual (CUP)</label>
                        <Input
                          type="number"
                          min={0}
                          step={50}
                          value={formData.saasPlanPricing?.estandar?.monthlyPriceCUP ?? 2500}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              saasPlanPricing: {
                                ...formData.saasPlanPricing,
                                estandar: {
                                  ...formData.saasPlanPricing?.estandar,
                                  monthlyPriceCUP: Math.max(0, Number(e.target.value) || 0),
                                },
                              },
                            })
                          }
                          className="mt-1 h-9 rounded-xl font-black text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-muted-foreground block">Anual (CUP)</label>
                        <Input
                          type="number"
                          min={0}
                          step={100}
                          value={formData.saasPlanPricing?.estandar?.annualPriceCUP ?? 25000}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              saasPlanPricing: {
                                ...formData.saasPlanPricing,
                                estandar: {
                                  ...formData.saasPlanPricing?.estandar,
                                  annualPriceCUP: Math.max(0, Number(e.target.value) || 0),
                                },
                              },
                            })
                          }
                          className="mt-1 h-9 rounded-xl font-black text-xs tabular-nums"
                        />
                      </div>
                      <p className="text-[10px] text-muted-foreground leading-snug pt-1">
                        Incluye Margen Protegido, Escalas, Inventario, Cierre Diario y Tickets 58/80mm.
                      </p>
                    </div>

                    {/* Plan Pro + IA */}
                    <div className="p-3.5 rounded-2xl bg-muted/40 border border-border space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-foreground">Plan Pro + IA</span>
                        <Badge variant="outline" className="text-[9px] font-black">CUP</Badge>
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-muted-foreground block">Mensual (CUP)</label>
                        <Input
                          type="number"
                          min={0}
                          step={50}
                          value={formData.saasPlanPricing?.pro?.monthlyPriceCUP ?? 4500}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              saasPlanPricing: {
                                ...formData.saasPlanPricing,
                                pro: {
                                  ...formData.saasPlanPricing.pro,
                                  monthlyPriceCUP: Math.max(0, Number(e.target.value) || 0),
                                },
                              },
                            })
                          }
                          className="mt-1 h-9 rounded-xl font-black text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-muted-foreground block">Anual (CUP)</label>
                        <Input
                          type="number"
                          min={0}
                          step={100}
                          value={formData.saasPlanPricing?.pro?.annualPriceCUP ?? 45000}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              saasPlanPricing: {
                                ...formData.saasPlanPricing,
                                pro: {
                                  ...formData.saasPlanPricing.pro,
                                  annualPriceCUP: Math.max(0, Number(e.target.value) || 0),
                                },
                              },
                            })
                          }
                          className="mt-1 h-9 rounded-xl font-black text-xs tabular-nums"
                        />
                      </div>
                      <p className="text-[10px] text-muted-foreground leading-snug pt-1">
                        Precio regular permanente al cerrar la oferta Fundador.
                      </p>
                    </div>

                    {/* Plan Diáspora */}
                    <div className="p-3.5 rounded-2xl bg-muted/40 border border-border space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-foreground">Plan Diáspora</span>
                        <Badge className="bg-emerald-600 text-white text-[9px] font-black">Tarifa Intl · USD</Badge>
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-muted-foreground block">Mensual (USD)</label>
                        <Input
                          type="number"
                          min={0}
                          step={1}
                          value={formData.saasPlanPricing?.diaspora?.monthlyPriceUSD ?? 9}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              saasPlanPricing: {
                                ...formData.saasPlanPricing,
                                diaspora: {
                                  ...formData.saasPlanPricing.diaspora,
                                  monthlyPriceUSD: Math.max(0, Number(e.target.value) || 0),
                                },
                              },
                            })
                          }
                          className="mt-1 h-9 rounded-xl font-black text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-muted-foreground block">Anual (USD)</label>
                        <Input
                          type="number"
                          min={0}
                          step={1}
                          value={formData.saasPlanPricing?.diaspora?.annualPriceUSD ?? 90}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              saasPlanPricing: {
                                ...formData.saasPlanPricing,
                                diaspora: {
                                  ...formData.saasPlanPricing.diaspora,
                                  annualPriceUSD: Math.max(0, Number(e.target.value) || 0),
                                },
                              },
                            })
                          }
                          className="mt-1 h-9 rounded-xl font-black text-xs tabular-nums"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* BOTÓN DE GUARDADO PRINCIPAL */}
            <div className="pt-4 flex items-center justify-between gap-4 border-t border-border">
              <span className="text-xs text-muted-foreground flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                Los cambios se guardan localmente y se sincronizan con la nube.
              </span>
              <Button 
                type="submit" 
                disabled={isSaving}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl px-6 h-11 shadow-md shadow-emerald-600/20"
              >
                {isSaving ? 'Guardando...' : 'Guardar Cambios'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
