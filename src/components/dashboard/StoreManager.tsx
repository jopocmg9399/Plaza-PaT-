import React, { useEffect, useState } from 'react';
import { collection, getDocs, doc, updateDoc, deleteDoc, addDoc, query, where, setDoc } from 'firebase/firestore';
import { db, getAuthHeaders } from '../../firebase';
import { Store, Order, PlatformSettings, SaasPlanPricingOverrides, StoreSubscriptionPaymentMethod } from '../../types';
import { 
  getAllStoresFromOfflineCache, 
  getLocalUserStores, 
  updateLocalStoreStatus, 
  deleteLocalStore,
  isStoreDeleted,
  reconcileDeletedStoresFromServer,
  saveAllStoresToOfflineCache
} from '../../utils/offlineCache';
import { exportStoresAndCommissionsCSV } from '../../utils/csvExporter';
import {
  getSaasPlans,
  getSaasPlanById,
  SaasBillingCycle,
  SaasPlanId,
  getEffectiveStorePlanSummary,
  getStoreCommissionCollectionStatus,
  DEFAULT_COMMISSION_MAX_DAYS,
  DEFAULT_COMMISSION_ALERT_THRESHOLD_CUP,
  buildSubscriptionExpiryAlertPayloads,
  buildCommissionAlertPayloads
} from '../../utils/saasPlans';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { 
  Store as StoreIcon, Trash2, ExternalLink, ShieldCheck, 
  Percent, DollarSign, Send, CheckCircle2, Clock, 
  Search, AlertCircle, Phone, MessageSquare, Edit3, X, Download,
  AlertTriangle, PauseCircle, Ban, PlayCircle, ShieldAlert, CreditCard, Sparkles, BellRing, Copy, Gift
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

interface StoreSalesData {
  totalSalesCUP: number;
  totalSalesMLC: number;
  ordersCount: number;
  commissionCUP: number;
  commissionMLC: number;
  settledCommissionCUP: number;
  settledCommissionMLC: number;
  oldestOrderAt?: number | null;
}

export default function StoreManager({ platformMode = true }: { platformMode?: boolean }) {
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [salesMap, setSalesMap] = useState<Record<string, StoreSalesData>>({});

  // Commission Modal States
  const [selectedStoreForCommission, setSelectedStoreForCommission] = useState<Store | null>(null);
  const [editingRate, setEditingRate] = useState<number>(5);

  // Settlement Modal States
  const [settlementStore, setSettlementStore] = useState<Store | null>(null);
  const [settlementAmountCUP, setSettlementAmountCUP] = useState<number>(0);
  const [settlementMethod, setSettlementMethod] = useState<StoreSubscriptionPaymentMethod>('transfermovil');
  const [settlementReference, setSettlementReference] = useState<string>('');
  const [settlementNotes, setSettlementNotes] = useState<string>('');
  const [isProcessingCommission, setIsProcessingCommission] = useState<boolean>(false);

  // Status & Dispute Mediation Modal States
  const [statusStore, setStatusStore] = useState<Store | null>(null);
  const [selectedStatus, setSelectedStatus] = useState<'active' | 'suspended' | 'disabled'>('active');
  const [suspensionReason, setSuspensionReason] = useState<string>('');

  // Delete Store Modal State
  const [storeToDelete, setStoreToDelete] = useState<Store | null>(null);
  const [deleteConfirmationName, setDeleteConfirmationName] = useState<string>('');

  // Status Filter State
  const [statusFilter, setStatusFilter] = useState<
    | 'all'
    | 'active'
    | 'draft'
    | 'suspended'
    | 'disabled'
    | 'trial'
    | 'pending_sub'
    | 'paid_sub'
    | 'expiring_sub'
    | 'pending_comm'
    | 'owed_comm'
    | 'collection_due'
    | 'concession'
  >('all');

  // Dynamic Platform Settings (Pricing + Payment Accounts)
  const [platformSettings, setPlatformSettings] = useState<Partial<PlatformSettings> | null>(null);
  const [sendingAlertKey, setSendingAlertKey] = useState<string | null>(null);

  // Period & Threshold Manifestation Observatory
  const [orderSummaries, setOrderSummaries] = useState<Array<{ storeId: string; totalCUP: number; createdAtMs: number }>>([]);
  const [analysisPeriodDays, setAnalysisPeriodDays] = useState<number>(10);
  const [simMaxDays, setSimMaxDays] = useState<number>(DEFAULT_COMMISSION_MAX_DAYS);
  const [simThresholdCUP, setSimThresholdCUP] = useState<number>(DEFAULT_COMMISSION_ALERT_THRESHOLD_CUP);
  const [simUseOverride, setSimUseOverride] = useState<boolean>(false);
  const [isSavingGlobalCommPolicy, setIsSavingGlobalCommPolicy] = useState<boolean>(false);

  // SaaS Plan Management Modal State
  const [planStore, setPlanStore] = useState<Store | null>(null);
  const [planFormId, setPlanFormId] = useState<SaasPlanId>('fundador');
  const [planFormCycle, setPlanFormCycle] = useState<SaasBillingCycle>('monthly');
  const [planFormDays, setPlanFormDays] = useState<number>(30);
  const [planFormNotes, setPlanFormNotes] = useState<string>('');
  const [isUpdatingPlan, setIsUpdatingPlan] = useState<boolean>(false);

  // Concessions / Grace Periods Modal State (Planes & Comisiones)
  const [concessionStore, setConcessionStore] = useState<Store | null>(null);
  const [concPlanGraceDays, setConcPlanGraceDays] = useState<string>('');
  const [concPlanGraceReason, setConcPlanGraceReason] = useState<string>('');
  const [concPlanDiscount, setConcPlanDiscount] = useState<number>(0);
  const [concPlanNote, setConcPlanNote] = useState<string>('');
  const [concCommWaiveAdd, setConcCommWaiveAdd] = useState<string>('');
  const [concCommGraceDays, setConcCommGraceDays] = useState<string>('');
  const [concCommMaxDays, setConcCommMaxDays] = useState<string>('');
  const [concCommThresholdCUP, setConcCommThresholdCUP] = useState<string>('');
  const [concCommNote, setConcCommNote] = useState<string>('');
  const [isSavingConcession, setIsSavingConcession] = useState<boolean>(false);

  // Reject Payment Reason Modal State (Plan or Commission)
  const [rejectTarget, setRejectTarget] = useState<{ store: Store; kind: 'plan' | 'commission' } | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');

  const loadData = async () => {
    try {
      setLoading(true);
      // 1. Reconcile deleted store IDs and fetch authoritative server stores
      let serverStores: Store[] = [];
      try {
        const [delRes, srvRes, platRes] = await Promise.all([
          fetch('/api/stores/deleted-ids', { cache: 'no-store' }).catch(() => null),
          fetch('/api/stores', { cache: 'no-store' }).catch(() => null),
          fetch('/api/platform-settings', { cache: 'no-store' }).catch(() => null),
        ]);
        if (srvRes && srvRes.ok) {
          const srvJson = await srvRes.json();
          if (Array.isArray(srvJson)) serverStores = srvJson;
        }
        if (platRes && platRes.ok) {
          const platJson = await platRes.json();
          if (platJson) {
            setPlatformSettings(platJson);
            if (!simUseOverride) {
              setSimMaxDays(
                typeof platJson.defaultCommissionMaxDays === 'number'
                  ? platJson.defaultCommissionMaxDays
                  : DEFAULT_COMMISSION_MAX_DAYS
              );
              setSimThresholdCUP(
                typeof platJson.defaultCommissionAlertThresholdCUP === 'number'
                  ? platJson.defaultCommissionAlertThresholdCUP
                  : DEFAULT_COMMISSION_ALERT_THRESHOLD_CUP
              );
            }
          }
        }
        if (delRes && delRes.ok) {
          const delJson = await delRes.json();
          reconcileDeletedStoresFromServer(
            delJson?.deletedStoreIds || [],
            delJson?.cleanupEpoch,
            serverStores
          );
        }
      } catch (srvErr) {
        console.warn('Aviso: sincronización con servidor de tiendas diferida:', srvErr);
      }

      // 2. Fetch live Firestore stores
      let firestoreList: Store[] = [];
      try {
        const storesSnap = await getDocs(collection(db, 'stores'));
        storesSnap.forEach((d) => firestoreList.push({ id: d.id, ...(d.data() as any) }));
      } catch (err) {
        console.warn('Aviso: Firestore stores en StoreManager diferido:', err);
      }

      // 3. Merge server + Firestore + non-deleted local stores without duplicating or resurrecting deleted ones
      const offlineStores = getAllStoresFromOfflineCache();
      const userLocals = getLocalUserStores();
      const mergedMap = new Map<string, Store>();

      const addIfValid = (s: Store) => {
        if (!s || !s.id || isStoreDeleted(s)) return;
        const prev = mergedMap.get(s.id);
        mergedMap.set(s.id, prev ? { ...prev, ...s } : s);
      };

      offlineStores.forEach(addIfValid);
      userLocals.forEach(addIfValid);
      serverStores.forEach(addIfValid);
      firestoreList.forEach(addIfValid);

      const finalList = Array.from(mergedMap.values());
      setStores(finalList);
      saveAllStoresToOfflineCache(finalList);

      // Load and aggregate orders to calculate real sales, commissions and periods per store
      const ordersSnap = await getDocs(collection(db, 'orders')).catch(() => ({ forEach: () => {} }));
      const map: Record<string, StoreSalesData> = {};
      const collectedSummaries: Array<{ storeId: string; totalCUP: number; createdAtMs: number }> = [];

      // Initialize all stores
      finalList.forEach((st) => {
        const settledCUP = (st as any).settledCommissionCUP || 0;
        const settledMLC = (st as any).settledCommissionMLC || 0;

        map[st.id] = {
          totalSalesCUP: 0,
          totalSalesMLC: 0,
          ordersCount: 0,
          commissionCUP: 0,
          commissionMLC: 0,
          settledCommissionCUP: settledCUP,
          settledCommissionMLC: settledMLC,
          oldestOrderAt: null,
        };
      });

      ordersSnap.forEach((oDoc) => {
        const order = oDoc.data() as Order;
        if (order.status === 'cancelled' || order.status === 'cancelado') return;
        const sId = order.storeId;
        if (!sId) return;

        const storeObj = finalList.find((s) => s.id === sId || s.slug === sId);
        const mapKey = storeObj?.id || sId;

        if (!map[mapKey]) {
          map[mapKey] = {
            totalSalesCUP: 0,
            totalSalesMLC: 0,
            ordersCount: 0,
            commissionCUP: 0,
            commissionMLC: 0,
            settledCommissionCUP: 0,
            settledCommissionMLC: 0,
            oldestOrderAt: null,
          };
        }

        const rate = storeObj?.commissionRate || 5;
        const cup = Number(order.totalCUP || (order as any).total || 0);
        const mlc = Number(order.totalMLC || 0);
        const rawCreated = (order as any).createdAt;
        const createdAtMs =
          typeof rawCreated === 'number'
            ? rawCreated
            : typeof rawCreated?.toMillis === 'function'
            ? rawCreated.toMillis()
            : Date.parse(String(rawCreated || '')) || 0;

        const lastSettledAt =
          typeof storeObj?.lastSettlementDate === 'number' ? storeObj.lastSettlementDate : 0;

        if (createdAtMs > 0 && createdAtMs >= lastSettledAt) {
          const prevOldest = map[mapKey].oldestOrderAt;
          if (!prevOldest || createdAtMs < prevOldest) {
            map[mapKey].oldestOrderAt = createdAtMs;
          }
        }

        map[mapKey].totalSalesCUP += cup;
        map[mapKey].totalSalesMLC += mlc;
        map[mapKey].ordersCount += 1;
        map[mapKey].commissionCUP += (cup * rate) / 100;
        map[mapKey].commissionMLC += (mlc * rate) / 100;

        if (createdAtMs > 0) {
          collectedSummaries.push({ storeId: mapKey, totalCUP: cup, createdAtMs });
        }
      });

      setSalesMap(map);
      setOrderSummaries(collectedSummaries);
    } catch (e) {
      console.error('Error al cargar datos de tiendas:', e);
      toast.error('Error al cargar tiendas');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const onPlatChanged = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail) {
        setPlatformSettings((prev) => ({ ...(prev || {}), ...detail }));
        if (typeof detail.defaultCommissionMaxDays === 'number') {
          setSimMaxDays(detail.defaultCommissionMaxDays);
        }
        if (typeof detail.defaultCommissionAlertThresholdCUP === 'number') {
          setSimThresholdCUP(detail.defaultCommissionAlertThresholdCUP);
        }
      }
    };
    window.addEventListener('pati_platform_settings_changed', onPlatChanged);
    return () => window.removeEventListener('pati_platform_settings_changed', onPlatChanged);
  }, []);

  const toggleVerify = async (id: string, current: boolean) => {
    try {
      await updateDoc(doc(db, 'stores', id), { isVerified: !current });
      toast.success('Estado de verificación actualizado');
      setStores((prev) => prev.map((s) => (s.id === id ? { ...s, isVerified: !current } : s)));
    } catch (e) {
      toast.error('Error al actualizar verificación');
    }
  };

  const openStatusModal = (store: Store) => {
    setStatusStore(store);
    setSelectedStatus(store.status || (store.active ? 'active' : 'suspended'));
    setSuspensionReason(store.suspensionReason || '');
  };

  const handleSaveStoreStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusStore) return;
    try {
      const isAct = selectedStatus === 'active';
      // 1. Update in Firestore
      try {
        await updateDoc(doc(db, 'stores', statusStore.id), {
          status: selectedStatus,
          active: isAct,
          suspensionReason: suspensionReason.trim(),
          statusUpdatedAt: Date.now(),
        });
      } catch (err) {
        console.warn('Firestore diferido, actualizando localmente:', err);
      }

      // 2. Update locally
      updateLocalStoreStatus(statusStore.id, selectedStatus, suspensionReason.trim());

      setStores((prev) =>
        prev.map((s) =>
          s.id === statusStore.id
            ? {
                ...s,
                status: selectedStatus,
                active: isAct,
                suspensionReason: suspensionReason.trim(),
                statusUpdatedAt: Date.now(),
              }
            : s
        )
      );

      // 3. Also sync status to Express server
      try {
        const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
        await fetch('/api/stores', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            ...statusStore,
            status: selectedStatus,
            active: isAct,
            suspensionReason: suspensionReason.trim(),
            statusUpdatedAt: Date.now(),
          }),
        });
      } catch {}

      toast.success(
        selectedStatus === 'active'
          ? `Tienda "${statusStore.name}" reactivada con éxito.`
          : selectedStatus === 'suspended'
          ? `Tienda "${statusStore.name}" suspendida por mediación/conflicto.`
          : `Tienda "${statusStore.name}" inhabilitada por la plataforma.`
      );
      setStatusStore(null);
    } catch (e) {
      toast.error('Error al actualizar el estado de la tienda');
    }
  };

  const handleDeleteStoreConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeToDelete) return;
    if (deleteConfirmationName.trim().toLowerCase() !== storeToDelete.name.trim().toLowerCase()) {
      toast.error('El nombre ingresado no coincide con el de la tienda');
      return;
    }

    const targetId = storeToDelete.id;
    const targetSlug = storeToDelete.slug || '';

    try {
      // 1. Delete from Firestore (doc by ID + any docs matching slug)
      try {
        await deleteDoc(doc(db, 'stores', targetId));
        if (targetSlug) {
          const slugMatches = await getDocs(query(collection(db, 'stores'), where('slug', '==', targetSlug)));
          for (const matchDoc of slugMatches.docs) {
            await deleteDoc(matchDoc.ref);
          }
        }
      } catch (err) {
        console.warn('Firestore delete diferido:', err);
      }

      // 2. Delete from Express Server DB (persists tombstone in deletedStoreIds)
      try {
        const headers = await getAuthHeaders();
        await fetch(
          `/api/stores/${encodeURIComponent(targetId)}?slug=${encodeURIComponent(targetSlug)}`,
          { method: 'DELETE', headers }
        );
      } catch (srvErr) {
        console.warn('Server store delete diferido:', srvErr);
      }

      // 3. Delete locally + record permanent local tombstone
      deleteLocalStore(targetId, targetSlug);
      setStores((prev) => prev.filter((s) => s.id !== targetId && (!targetSlug || s.slug !== targetSlug)));

      toast.success(`Tienda "${storeToDelete.name}" eliminada definitivamente`);
      setStoreToDelete(null);
      setDeleteConfirmationName('');
    } catch (e) {
      toast.error('Error al eliminar la tienda');
    }
  };

  const handleUpdateCommissionRate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStoreForCommission) return;

    try {
      await updateDoc(doc(db, 'stores', selectedStoreForCommission.id), {
        commissionRate: Number(editingRate),
      });
      toast.success(`Tasa de comisión ajustada al ${editingRate}%`);
      setStores((prev) =>
        prev.map((s) => (s.id === selectedStoreForCommission.id ? { ...s, commissionRate: Number(editingRate) } : s))
      );
      setSelectedStoreForCommission(null);
      loadData();
    } catch (e) {
      toast.error('Error al actualizar tasa de comisión');
    }
  };

  const syncStoreCommissionFieldsToFirestore = async (updatedStore: Store) => {
    try {
      await updateDoc(doc(db, 'stores', updatedStore.id), {
        settledCommissionCUP: updatedStore.settledCommissionCUP ?? 0,
        lastSettlementDate: updatedStore.lastSettlementDate ?? null,
        lastSettlementNotes: updatedStore.lastSettlementNotes ?? '',
        commissionPaymentPending: updatedStore.commissionPaymentPending ?? null,
        commissionHistory: updatedStore.commissionHistory ?? [],
        commissionWaivedCUP: updatedStore.commissionWaivedCUP ?? 0,
        commissionGraceUntil: updatedStore.commissionGraceUntil ?? null,
        commissionAgreementNote: updatedStore.commissionAgreementNote ?? '',
        updatedAt: Date.now(),
      });
    } catch (fsErr) {
      console.warn('Firestore commission sync diferido:', fsErr);
    }
  };

  const handleRegisterSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settlementStore) return;
    const amt = Math.round(Number(settlementAmountCUP));
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error('Ingresa un monto válido mayor a 0.');
      return;
    }

    setIsProcessingCommission(true);
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/stores/${encodeURIComponent(settlementStore.id)}/commission-verify`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'settle',
          amountCUP: amt,
          method: settlementMethod,
          reference: settlementReference.trim(),
          notes: settlementNotes.trim(),
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.error || 'Error al registrar liquidación');
      const updatedStore: Store = payload.store;

      await syncStoreCommissionFieldsToFirestore(updatedStore);
      try {
        await addDoc(collection(db, 'commission_payments'), {
          storeId: settlementStore.id,
          storeName: settlementStore.name,
          amount: amt,
          currency: 'CUP',
          amountCUP: amt,
          method: settlementMethod,
          reference: settlementReference.trim(),
          notes: settlementNotes.trim(),
          recordedAt: Date.now(),
          recordedBy: 'Admin Plataforma PaTí',
        });
      } catch {}

      const nextStores = stores.map((s) => (s.id === updatedStore.id ? updatedStore : s));
      setStores(nextStores);
      saveAllStoresToOfflineCache(nextStores);
      setSalesMap((prev) => ({
        ...prev,
        [updatedStore.id]: {
          ...(prev[updatedStore.id] || {
            totalSalesCUP: 0,
            totalSalesMLC: 0,
            ordersCount: 0,
            commissionCUP: 0,
            commissionMLC: 0,
            settledCommissionCUP: 0,
            settledCommissionMLC: 0,
          }),
          settledCommissionCUP: Number(updatedStore.settledCommissionCUP || 0),
        },
      }));

      toast.success(`Liquidación registrada: $${amt.toLocaleString()} CUP`);
      setSettlementStore(null);
      setSettlementAmountCUP(0);
      setSettlementReference('');
      setSettlementNotes('');
    } catch (err: any) {
      toast.error(err?.message || 'Error al registrar liquidación');
    } finally {
      setIsProcessingCommission(false);
    }
  };

  const handleVerifyCommissionReport = async (
    targetStore: Store,
    action: 'approve' | 'reject',
    notes?: string
  ) => {
    setIsProcessingCommission(true);
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/stores/${encodeURIComponent(targetStore.id)}/commission-verify`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action,
          notes: notes?.trim(),
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.error || 'Error verificando pago de comisión');
      const updatedStore: Store = payload.store;

      await syncStoreCommissionFieldsToFirestore(updatedStore);
      if (action === 'approve' && payload?.entry?.amountCUP) {
        try {
          await addDoc(collection(db, 'commission_payments'), {
            storeId: targetStore.id,
            storeName: targetStore.name,
            amount: payload.entry.amountCUP,
            currency: 'CUP',
            amountCUP: payload.entry.amountCUP,
            method: payload.entry.method || 'transfermovil',
            reference: payload.entry.reference || '',
            notes: payload.entry.notes || '',
            recordedAt: Date.now(),
            recordedBy: 'Admin Plataforma PaTí',
          });
        } catch {}
      }

      const nextStores = stores.map((s) => (s.id === updatedStore.id ? updatedStore : s));
      setStores(nextStores);
      saveAllStoresToOfflineCache(nextStores);
      setSalesMap((prev) => ({
        ...prev,
        [updatedStore.id]: {
          ...(prev[updatedStore.id] || {
            totalSalesCUP: 0,
            totalSalesMLC: 0,
            ordersCount: 0,
            commissionCUP: 0,
            commissionMLC: 0,
            settledCommissionCUP: 0,
            settledCommissionMLC: 0,
          }),
          settledCommissionCUP: Number(updatedStore.settledCommissionCUP || 0),
        },
      }));

      if (action === 'reject') {
        toast.info(`Comprobante de comisión de "${targetStore.name}" rechazado.`);
      } else {
        toast.success(`Pago de comisión verificado para "${targetStore.name}".`);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error al procesar comprobante de comisión');
    } finally {
      setIsProcessingCommission(false);
    }
  };

  // Send Commission Invoice / Reminder via WhatsApp, SMS or Copy
  const handleSendCommissionAlert = async (st: Store, channel: 'whatsapp' | 'sms' | 'copy') => {
    const sData = salesMap[st.id] || {
      totalSalesCUP: 0,
      totalSalesMLC: 0,
      ordersCount: 0,
      commissionCUP: 0,
      commissionMLC: 0,
      settledCommissionCUP: 0,
      settledCommissionMLC: 0,
    };
    const waivedCUP = Number(st.commissionWaivedCUP || 0);
    const pendingCUP = Math.max(0, sData.commissionCUP - sData.settledCommissionCUP - waivedCUP);
    const originUrl = typeof window !== 'undefined' ? window.location.origin : undefined;

    if (channel === 'copy') {
      const payloads = buildCommissionAlertPayloads({
        store: st,
        totalSalesCUP: sData.totalSalesCUP,
        ordersCount: sData.ordersCount,
        commissionCUP: sData.commissionCUP,
        settledCUP: sData.settledCommissionCUP,
        waivedCUP,
        pendingCUP,
        platformSettings,
        originUrl,
      });
      await navigator.clipboard.writeText(payloads.whatsappMessage);
      toast.success(`Estado de cuenta de "${st.name}" copiado al portapapeles.`);
      return;
    }

    const key = `comm_${st.id}_${channel}`;
    setSendingAlertKey(key);
    try {
      const fallback = buildCommissionAlertPayloads({
        store: st,
        totalSalesCUP: sData.totalSalesCUP,
        ordersCount: sData.ordersCount,
        commissionCUP: sData.commissionCUP,
        settledCUP: sData.settledCommissionCUP,
        waivedCUP,
        pendingCUP,
        platformSettings,
        originUrl,
      });

      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/stores/${encodeURIComponent(st.id)}/commission-alert`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          channel,
          totalSalesCUP: sData.totalSalesCUP,
          ordersCount: sData.ordersCount,
          commissionCUP: sData.commissionCUP,
          settledCUP: sData.settledCommissionCUP,
          waivedCUP,
          pendingCUP,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      const now = Date.now();

      try {
        await updateDoc(doc(db, 'stores', st.id), {
          lastCommissionAlertAt: now,
          lastCommissionAlertChannel: channel,
          updatedAt: now,
        });
      } catch {}

      const nextStores = stores.map((item) =>
        item.id === st.id
          ? { ...(payload?.store || item), lastCommissionAlertAt: now, lastCommissionAlertChannel: channel }
          : item
      );
      setStores(nextStores);
      saveAllStoresToOfflineCache(nextStores);

      if (res.ok && payload?.deliveredViaGateway) {
        toast.success(`Aviso de comisión enviado por ${channel.toUpperCase()} a ${payload.recipientPhone || st.ownerName}.`);
        return;
      }

      const targetUrl = channel === 'whatsapp'
        ? (payload?.whatsappUrl || fallback.whatsappUrl)
        : (payload?.smsUrl || fallback.smsUrl);

      const a = document.createElement('a');
      a.href = targetUrl;
      if (channel === 'whatsapp') {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      document.body.appendChild(a);
      a.click();
      a.remove();

      toast.success(
        channel === 'whatsapp'
          ? `Factura / cobro de comisión listo en WhatsApp para "${st.name}".`
          : `SMS de cobro preparado para "${st.name}".`
      );
    } catch (err: any) {
      toast.error(err?.message || 'Error al preparar alerta de comisión');
    } finally {
      setSendingAlertKey(null);
    }
  };

  const openConcessionModal = (st: Store) => {
    setConcessionStore(st);
    const activeGraceDays =
      typeof st.planGraceUntil === 'number' && st.planGraceUntil > Date.now()
        ? Math.max(1, Math.ceil((st.planGraceUntil - Date.now()) / 86400000))
        : 0;
    setConcPlanGraceDays(activeGraceDays > 0 ? String(activeGraceDays) : '');
    setConcPlanGraceReason(st.planGraceReason || '');
    setConcPlanDiscount(Number(st.planDiscountPercent || 0));
    setConcPlanNote(st.planConcessionNote || '');

    const activeCommDays =
      typeof st.commissionGraceUntil === 'number' && st.commissionGraceUntil > Date.now()
        ? Math.max(1, Math.ceil((st.commissionGraceUntil - Date.now()) / 86400000))
        : 0;
    setConcCommWaiveAdd('');
    setConcCommGraceDays(activeCommDays > 0 ? String(activeCommDays) : '');
    setConcCommMaxDays(typeof st.commissionMaxDays === 'number' ? String(st.commissionMaxDays) : '');
    setConcCommThresholdCUP(
      typeof st.commissionAlertThresholdCUP === 'number' ? String(st.commissionAlertThresholdCUP) : ''
    );
    setConcCommNote(st.commissionAgreementNote || '');
  };

  const handleSaveGlobalCommissionPolicy = async () => {
    setIsSavingGlobalCommPolicy(true);
    try {
      const nextMaxDays = Math.max(1, Math.min(180, Math.round(Number(simMaxDays) || DEFAULT_COMMISSION_MAX_DAYS)));
      const nextThreshold = Math.max(0, Math.round(Number(simThresholdCUP) || 0));
      const payload = {
        ...(platformSettings || {}),
        defaultCommissionMaxDays: nextMaxDays,
        defaultCommissionAlertThresholdCUP: nextThreshold,
      };
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/platform-settings', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || 'Error guardando parámetros globales');
      }
      const saved = await res.json();
      setPlatformSettings(saved);
      setSimUseOverride(false);
      try {
        localStorage.setItem('pati_platform_settings', JSON.stringify(saved));
      } catch {}
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('pati_platform_settings_changed', { detail: saved }));
      }
      try {
        await setDoc(
          doc(db, 'platform_settings', 'global'),
          {
            defaultCommissionMaxDays: nextMaxDays,
            defaultCommissionAlertThresholdCUP: nextThreshold,
            updatedAt: Date.now(),
          },
          { merge: true }
        );
      } catch {}
      toast.success(
        `Regla global guardada: máximo ${nextMaxDays} días desde último pago y umbral de $${nextThreshold.toLocaleString()} CUP.`
      );
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo guardar la regla global');
    } finally {
      setIsSavingGlobalCommPolicy(false);
    }
  };

  const handleSaveConcessions = async (e: React.FormEvent, opts?: { clearPlanGrace?: boolean; clearCommGrace?: boolean }) => {
    e.preventDefault();
    if (!concessionStore) return;
    setIsSavingConcession(true);
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const planRes = await fetch(`/api/stores/${encodeURIComponent(concessionStore.id)}/plan-concession`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          clearGrace: opts?.clearPlanGrace,
          graceDays: concPlanGraceDays === '' ? undefined : Number(concPlanGraceDays),
          graceReason: concPlanGraceReason.trim(),
          discountPercent: concPlanDiscount,
          concessionNote: concPlanNote.trim(),
        }),
      });
      const planPayload = await planRes.json().catch(() => ({}));
      if (!planRes.ok) throw new Error(planPayload?.error || 'Error guardando facilidad de plan');

      const commRes = await fetch(`/api/stores/${encodeURIComponent(concessionStore.id)}/commission-verify`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'concession',
          clearGrace: opts?.clearCommGrace,
          waiveAddCUP: concCommWaiveAdd ? Number(concCommWaiveAdd) : 0,
          graceDays: concCommGraceDays === '' ? undefined : Number(concCommGraceDays),
          commissionMaxDays: concCommMaxDays.trim() === '' ? null : Number(concCommMaxDays),
          commissionAlertThresholdCUP:
            concCommThresholdCUP.trim() === '' ? null : Number(concCommThresholdCUP),
          agreementNote: concCommNote.trim(),
        }),
      });
      const commPayload = await commRes.json().catch(() => ({}));
      if (!commRes.ok) throw new Error(commPayload?.error || 'Error guardando facilidad de comisión');

      const mergedUpdated: Store = {
        ...planPayload.store,
        ...commPayload.store,
        planGraceUntil: planPayload.store.planGraceUntil ?? null,
        planGraceReason: planPayload.store.planGraceReason ?? '',
        planDiscountPercent: planPayload.store.planDiscountPercent ?? 0,
        planConcessionNote: planPayload.store.planConcessionNote ?? '',
        subscriptionHistory: planPayload.store.subscriptionHistory ?? [],
      };

      try {
        await updateDoc(doc(db, 'stores', mergedUpdated.id), {
          planGraceUntil: mergedUpdated.planGraceUntil ?? null,
          planGraceReason: mergedUpdated.planGraceReason ?? '',
          planDiscountPercent: mergedUpdated.planDiscountPercent ?? 0,
          planConcessionNote: mergedUpdated.planConcessionNote ?? '',
          subscriptionHistory: mergedUpdated.subscriptionHistory ?? [],
          commissionWaivedCUP: mergedUpdated.commissionWaivedCUP ?? 0,
          commissionGraceUntil: mergedUpdated.commissionGraceUntil ?? null,
          commissionMaxDays: mergedUpdated.commissionMaxDays ?? null,
          commissionAlertThresholdCUP: mergedUpdated.commissionAlertThresholdCUP ?? null,
          commissionAgreementNote: mergedUpdated.commissionAgreementNote ?? '',
          commissionHistory: mergedUpdated.commissionHistory ?? [],
          updatedAt: Date.now(),
        });
      } catch (fsErr) {
        console.warn('Firestore concession sync diferido:', fsErr);
      }

      const nextStores = stores.map((s) => (s.id === mergedUpdated.id ? mergedUpdated : s));
      setStores(nextStores);
      saveAllStoresToOfflineCache(nextStores);
      toast.success(`Facilidades y prórrogas actualizadas para "${concessionStore.name}".`);
      setConcessionStore(null);
    } catch (err: any) {
      toast.error(err?.message || 'Error al guardar facilidades');
    } finally {
      setIsSavingConcession(false);
    }
  };

  const handleVerifyOrAssignPlan = async (
    targetStore: Store,
    action: 'approve' | 'reject' | 'assign',
    opts?: { planId?: SaasPlanId; cycle?: SaasBillingCycle; durationDays?: number; notes?: string }
  ) => {
    setIsUpdatingPlan(true);
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/stores/${encodeURIComponent(targetStore.id)}/subscription-verify`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action,
          planId: opts?.planId,
          cycle: opts?.cycle,
          durationDays: opts?.durationDays,
          notes: opts?.notes,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload?.error || 'Error actualizando plan SaaS');
      }
      const updatedStore: Store = payload.store;

      // Sincronizar también en Firestore bajo credenciales de admin de plataforma
      try {
        await updateDoc(doc(db, 'stores', targetStore.id), {
          isTrial: updatedStore.isTrial ?? false,
          trialEndsAt: updatedStore.trialEndsAt ?? null,
          subscriptionPlan: updatedStore.subscriptionPlan,
          subscriptionStatus: updatedStore.subscriptionStatus,
          subscriptionCycle: updatedStore.subscriptionCycle,
          subscriptionPriceCUP: updatedStore.subscriptionPriceCUP ?? 0,
          subscriptionPriceUSD: updatedStore.subscriptionPriceUSD ?? 0,
          subscriptionStartedAt: updatedStore.subscriptionStartedAt ?? Date.now(),
          subscriptionExpiresAt: updatedStore.subscriptionExpiresAt ?? null,
          planGraceUntil: updatedStore.planGraceUntil ?? null,
          planGraceReason: updatedStore.planGraceReason ?? '',
          subscriptionPaymentPending: updatedStore.subscriptionPaymentPending ?? null,
          subscriptionHistory: updatedStore.subscriptionHistory ?? [],
          updatedAt: Date.now(),
        });
      } catch (fsErr) {
        console.warn('Firestore plan sync diferido:', fsErr);
      }

      setStores((prev) => prev.map((s) => (s.id === updatedStore.id ? updatedStore : s)));
      saveAllStoresToOfflineCache(stores.map((s) => (s.id === updatedStore.id ? updatedStore : s)));
      setPlanStore(null);

      if (action === 'reject') {
        toast.info(`Comprobante de "${targetStore.name}" marcado como rechazado.`);
      } else {
        toast.success(`Plan SaaS actualizado para "${targetStore.name}".`);
      }
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo procesar el plan SaaS');
    } finally {
      setIsUpdatingPlan(false);
    }
  };

  const handleSendExpiryAlert = async (st: Store, channel: 'whatsapp' | 'sms') => {
    const key = `${st.id}_${channel}`;
    setSendingAlertKey(key);
    try {
      const originUrl = typeof window !== 'undefined' ? window.location.origin : undefined;
      const fallback = buildSubscriptionExpiryAlertPayloads({
        store: st,
        platformSettings,
        originUrl,
      });

      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/stores/${encodeURIComponent(st.id)}/subscription-alert`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ channel }),
      });
      const payload = await res.json().catch(() => ({}));
      const now = Date.now();

      try {
        await updateDoc(doc(db, 'stores', st.id), {
          lastExpiryAlertAt: now,
          lastExpiryAlertChannel: channel,
          updatedAt: now,
        });
      } catch {}

      const nextStores = stores.map((item) =>
        item.id === st.id
          ? { ...(payload?.store || item), lastExpiryAlertAt: now, lastExpiryAlertChannel: channel }
          : item
      );
      setStores(nextStores);
      saveAllStoresToOfflineCache(nextStores);

      if (res.ok && payload?.deliveredViaGateway) {
        toast.success(
          `Alerta de vencimiento enviada por ${channel === 'sms' ? 'SMS' : 'WhatsApp'} a ${payload.recipientPhone || st.ownerName}.`
        );
        return;
      }

      const targetUrl = channel === 'whatsapp'
        ? (payload?.whatsappUrl || fallback.whatsappUrl)
        : (payload?.smsUrl || fallback.smsUrl);

      const a = document.createElement('a');
      a.href = targetUrl;
      if (channel === 'whatsapp') {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      document.body.appendChild(a);
      a.click();
      a.remove();

      toast.success(
        channel === 'whatsapp'
          ? `Alerta de suscripción lista en WhatsApp para "${st.name}".`
          : `Mensaje SMS preparado para "${st.name}".`
      );
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo preparar la alerta de suscripción');
    } finally {
      setSendingAlertKey(null);
    }
  };

  // Platform totals
  const saasPricing: SaasPlanPricingOverrides | undefined = platformSettings?.saasPlanPricing;
  const saasPlans = getSaasPlans(saasPricing);
  const totalStores = stores.length;
  const totalSalesCUP = Object.values(salesMap).reduce((acc, s) => acc + s.totalSalesCUP, 0);
  const totalCommissionCUP = Object.values(salesMap).reduce((acc, s) => acc + s.commissionCUP, 0);
  const totalSettledCUP = Object.values(salesMap).reduce((acc, s) => acc + s.settledCommissionCUP, 0);
  const totalWaivedCUP = stores.reduce((acc, s) => acc + Number(s.commissionWaivedCUP || 0), 0);
  const totalPendingCUP = Math.max(0, totalCommissionCUP - totalSettledCUP - totalWaivedCUP);

  const globalDefaultMaxDays =
    typeof platformSettings?.defaultCommissionMaxDays === 'number' && platformSettings.defaultCommissionMaxDays > 0
      ? platformSettings.defaultCommissionMaxDays
      : DEFAULT_COMMISSION_MAX_DAYS;
  const globalDefaultThresholdCUP =
    typeof platformSettings?.defaultCommissionAlertThresholdCUP === 'number' &&
    platformSettings.defaultCommissionAlertThresholdCUP >= 0
      ? platformSettings.defaultCommissionAlertThresholdCUP
      : DEFAULT_COMMISSION_ALERT_THRESHOLD_CUP;

  const periodCutoffMs = analysisPeriodDays > 0 ? Date.now() - analysisPeriodDays * 86400000 : 0;
  const periodSalesByStore: Record<string, { salesCUP: number; commissionCUP: number; ordersCount: number }> = {};
  let periodTotalSalesCUP = 0;
  let periodTotalCommissionCUP = 0;
  let periodTotalOrders = 0;

  orderSummaries.forEach((o) => {
    if (periodCutoffMs > 0 && o.createdAtMs < periodCutoffMs) return;
    const stObj = stores.find((s) => s.id === o.storeId || s.slug === o.storeId);
    const rate = Number(stObj?.commissionRate ?? 5);
    const comm = (o.totalCUP * rate) / 100;
    if (!periodSalesByStore[o.storeId]) {
      periodSalesByStore[o.storeId] = { salesCUP: 0, commissionCUP: 0, ordersCount: 0 };
    }
    periodSalesByStore[o.storeId].salesCUP += o.totalCUP;
    periodSalesByStore[o.storeId].commissionCUP += comm;
    periodSalesByStore[o.storeId].ordersCount += 1;
    periodTotalSalesCUP += o.totalCUP;
    periodTotalCommissionCUP += comm;
    periodTotalOrders += 1;
  });

  const getStoreCollectionStatusForCard = (st: Store) => {
    const sData = salesMap[st.id];
    const pendingCUP = sData
      ? Math.max(0, sData.commissionCUP - sData.settledCommissionCUP - Number(st.commissionWaivedCUP || 0))
      : 0;
    return getStoreCommissionCollectionStatus({
      store: st,
      pendingCUP,
      oldestOrderAt: sData?.oldestOrderAt ?? null,
      platformSettings,
      overrideMaxDays: simUseOverride ? simMaxDays : null,
      overrideThresholdCUP: simUseOverride ? simThresholdCUP : null,
    });
  };

  const pendingSubVerificationCount = stores.filter((s) => Boolean(s.subscriptionPaymentPending?.reference)).length;
  const pendingCommVerificationCount = stores.filter((s) => Boolean(s.commissionPaymentPending?.reference)).length;
  const owedCommCount = stores.filter((s) => {
    const sData = salesMap[s.id];
    if (!sData) return false;
    return Math.max(0, sData.commissionCUP - sData.settledCommissionCUP - Number(s.commissionWaivedCUP || 0)) > 0;
  }).length;
  const collectionDueStores = stores.filter((s) => getStoreCollectionStatusForCard(s).isCollectionDue);
  const collectionDueCount = collectionDueStores.length;
  const collectionDueTotalCUP = collectionDueStores.reduce(
    (acc, s) => acc + getStoreCollectionStatusForCard(s).pendingCUP,
    0
  );

  const concessionStoresCount = stores.filter((s) => {
    const now = Date.now();
    return Boolean(
      (typeof s.planGraceUntil === 'number' && s.planGraceUntil > now) ||
      Number(s.planDiscountPercent || 0) > 0 ||
      (typeof s.commissionGraceUntil === 'number' && s.commissionGraceUntil > now) ||
      Number(s.commissionWaivedCUP || 0) > 0 ||
      typeof s.commissionMaxDays === 'number' ||
      typeof s.commissionAlertThresholdCUP === 'number'
    );
  }).length;
  const activePaidSubStores = stores.filter(
    (s) => s.subscriptionStatus === 'active' && s.subscriptionPlan && s.subscriptionPlan !== 'trial'
  );
  const expiringOrExpiredStores = stores.filter((s) => {
    const sum = getEffectiveStorePlanSummary(s, saasPricing);
    return !sum.hasPendingPayment && (sum.isExpiringSoon || sum.isExpired);
  });
  const estimatedSaasMrrCUP = activePaidSubStores.reduce((acc, s) => {
    if (s.subscriptionPlan === 'diaspora') return acc;
    const monthlyCUP =
      s.subscriptionCycle === 'annual'
        ? Math.round((Number(s.subscriptionPriceCUP) || 0) / 12)
        : Number(s.subscriptionPriceCUP) || 0;
    return acc + monthlyCUP;
  }, 0);
  const estimatedSaasMrrUSD = activePaidSubStores.reduce((acc, s) => {
    if (s.subscriptionPlan !== 'diaspora') return acc;
    const diasporaMonthlyUSD = getSaasPlanById('diaspora', saasPricing).monthlyPriceUSD;
    const monthlyUSD =
      s.subscriptionCycle === 'annual'
        ? Math.round((Number(s.subscriptionPriceUSD) || diasporaMonthlyUSD * 12) / 12)
        : Number(s.subscriptionPriceUSD) || diasporaMonthlyUSD;
    return acc + monthlyUSD;
  }, 0);

  const filtered = stores.filter((s) => {
    const matchesSearch =
      ((s.name || '').toLowerCase().includes((searchTerm || '').toLowerCase())) ||
      ((s.slug || '').toLowerCase().includes((searchTerm || '').toLowerCase())) ||
      (s.location?.province && s.location.province.toLowerCase().includes((searchTerm || '').toLowerCase())) ||
      (s.ownerName && s.ownerName.toLowerCase().includes((searchTerm || '').toLowerCase()));

    let matchesStatus = true;
    if (statusFilter === 'active') {
      matchesStatus = s.active !== false && s.status !== 'suspended' && s.status !== 'disabled';
    } else if (statusFilter === 'draft') {
      matchesStatus = s.active === false && s.status !== 'suspended' && s.status !== 'disabled';
    } else if (statusFilter === 'suspended') {
      matchesStatus = s.status === 'suspended';
    } else if (statusFilter === 'disabled') {
      matchesStatus = s.status === 'disabled';
    } else if (statusFilter === 'trial') {
      matchesStatus = Boolean(s.isTrial);
    } else if (statusFilter === 'pending_sub') {
      matchesStatus = Boolean(s.subscriptionPaymentPending?.reference);
    } else if (statusFilter === 'paid_sub') {
      matchesStatus = Boolean(s.subscriptionStatus === 'active' && s.subscriptionPlan && s.subscriptionPlan !== 'trial');
    } else if (statusFilter === 'expiring_sub') {
      const sum = getEffectiveStorePlanSummary(s, saasPricing);
      matchesStatus = !sum.hasPendingPayment && (sum.isExpiringSoon || sum.isExpired);
    } else if (statusFilter === 'pending_comm') {
      matchesStatus = Boolean(s.commissionPaymentPending?.reference);
    } else if (statusFilter === 'owed_comm') {
      const sData = salesMap[s.id];
      const pend = sData
        ? Math.max(0, sData.commissionCUP - sData.settledCommissionCUP - Number(s.commissionWaivedCUP || 0))
        : 0;
      matchesStatus = pend > 0;
    } else if (statusFilter === 'collection_due') {
      matchesStatus = getStoreCollectionStatusForCard(s).isCollectionDue;
    } else if (statusFilter === 'concession') {
      const now = Date.now();
      matchesStatus = Boolean(
        (typeof s.planGraceUntil === 'number' && s.planGraceUntil > now) ||
        Number(s.planDiscountPercent || 0) > 0 ||
        (typeof s.commissionGraceUntil === 'number' && s.commissionGraceUntil > now) ||
        Number(s.commissionWaivedCUP || 0) > 0 ||
        typeof s.commissionMaxDays === 'number' ||
        typeof s.commissionAlertThresholdCUP === 'number'
      );
    }

    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      {/* Platform Owner Header */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-foreground flex flex-wrap items-center gap-2">
            <span>Gestor de Tiendas Alojadas y Comisiones</span>
            <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 text-xs font-bold shrink-0">
              Plataforma PaTí
            </Badge>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Supervisa las tiendas alojadas, administra las tasas de comisión por ventas y gestiona los cobros.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link to="/Dashboard/commissions">
            <Button
              variant="outline"
              className="rounded-2xl h-10 text-xs font-bold gap-2 border-purple-500/30 text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/40 whitespace-nowrap"
            >
              <Percent className="h-4 w-4 shrink-0" />
              <span>Tabla Editable de Comisiones</span>
            </Button>
          </Link>

          <Button
            onClick={() => {
              exportStoresAndCommissionsCSV(stores);
              toast.success('Lista de tiendas y comisiones exportada a CSV');
            }}
            className="rounded-2xl h-10 text-xs font-black gap-2 bg-purple-600 hover:bg-purple-700 text-white shadow-md shadow-purple-600/20 whitespace-nowrap"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span>Exportar CSV</span>
          </Button>
        </div>
      </div>

      {/* Platform Financial & Stores Metrics Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <Card className="p-4 border border-border bg-card min-w-0">
          <div className="flex items-center justify-between gap-2 pb-2">
            <span className="text-xs font-bold text-muted-foreground uppercase truncate">Tiendas en Plataforma</span>
            <StoreIcon className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <div className="text-2xl font-black tabular-nums text-foreground">{totalStores}</div>
          <p className="text-xs text-muted-foreground mt-1">
            {stores.filter((s) => s.isVerified).length} verificadas • {stores.filter((s) => s.isTrial).length} en prueba
          </p>
        </Card>

        <Card className="p-4 border border-border bg-card min-w-0">
          <div className="flex items-center justify-between gap-2 pb-2">
            <span className="text-xs font-bold text-muted-foreground uppercase truncate">Ventas de la Red</span>
            <DollarSign className="w-4 h-4 text-blue-600 shrink-0" />
          </div>
          <div className="text-2xl font-black tabular-nums text-foreground">
            ${totalSalesCUP.toLocaleString()} <span className="text-xs font-bold text-muted-foreground">CUP</span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">Transaccionado por comercios</p>
        </Card>

        <Card className="p-4 border border-border bg-card min-w-0">
          <div className="flex items-center justify-between gap-2 pb-2">
            <span className="text-xs font-bold text-muted-foreground uppercase truncate">Comisiones <span className="normal-case">PaTí</span></span>
            <Percent className="w-4 h-4 text-amber-600 shrink-0" />
          </div>
          <div className="text-2xl font-black tabular-nums text-emerald-600 dark:text-emerald-400">
            ${totalCommissionCUP.toLocaleString()} <span className="text-xs font-bold text-muted-foreground">CUP</span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">Ingresos brutos por comisión</p>
        </Card>

        <Card className="p-4 border border-border bg-card min-w-0">
          <div className="flex items-center justify-between gap-2 pb-2">
            <span className="text-xs font-bold text-muted-foreground uppercase truncate">MRR Planes & Por Cobrar</span>
            <CreditCard className="w-4 h-4 text-amber-500 shrink-0" />
          </div>
          <div className="text-2xl font-black tabular-nums text-foreground">
            ${estimatedSaasMrrCUP.toLocaleString()} <span className="text-xs font-bold text-muted-foreground">CUP/mes</span>
            {estimatedSaasMrrUSD > 0 && (
              <span className="ml-2 text-sm font-black text-emerald-600 dark:text-emerald-400">
                + ${estimatedSaasMrrUSD.toLocaleString()} USD
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            {activePaidSubStores.length} planes activos • {pendingSubVerificationCount} pagos por verificar · Comis. pend.: ${totalPendingCUP.toLocaleString()}
          </p>
        </Card>
      </div>

      {/* Observatorio de Comisiones por Período y Monto Configurable */}
      <Card className="p-4 sm:p-5 border border-purple-500/25 bg-card space-y-3.5 rounded-2xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-sm font-black text-foreground flex flex-wrap items-center gap-2">
              <Clock className="w-4 h-4 text-purple-600 shrink-0" />
              <span>Observatorio de Comisiones por Período y Monto Configurable</span>
              <Badge variant="outline" className="text-[10px] font-bold border-purple-500/30 text-purple-700 dark:text-purple-300">
                Global: {globalDefaultMaxDays}d máx. · ${globalDefaultThresholdCUP.toLocaleString()} CUP
              </Badge>
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Ajusta la ventana de tiempo y el monto umbral para ver cómo se comporta la recaudación de la red y exigir cobros.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: '7 días', days: 7 },
              { label: '10 días', days: 10 },
              { label: '15 días', days: 15 },
              { label: '30 días', days: 30 },
              { label: 'Histórico', days: 0 },
            ].map((p) => (
              <button
                key={p.days}
                type="button"
                onClick={() => setAnalysisPeriodDays(p.days)}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-black border transition-all ${
                  analysisPeriodDays === p.days
                    ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                    : 'bg-muted/50 border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-muted/40 border border-border/70">
            <span className="text-[10px] font-bold text-muted-foreground uppercase block">
              Ventas ({analysisPeriodDays > 0 ? `Últimos ${analysisPeriodDays}d` : 'Histórico'})
            </span>
            <span className="text-lg font-black text-foreground tabular-nums">
              ${Math.round(periodTotalSalesCUP).toLocaleString()} CUP
            </span>
            <span className="text-[11px] text-muted-foreground block">
              {periodTotalOrders} pedidos válidos
            </span>
          </div>

          <div className="p-3 rounded-xl bg-muted/40 border border-border/70">
            <span className="text-[10px] font-bold text-muted-foreground uppercase block">
              Comisión Generada ({analysisPeriodDays > 0 ? `${analysisPeriodDays}d` : 'Total'})
            </span>
            <span className="text-lg font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
              ${Math.round(periodTotalCommissionCUP).toLocaleString()} CUP
            </span>
            <span className="text-[11px] text-muted-foreground block">
              Manifestación en período
            </span>
          </div>

          <div className="p-3 rounded-xl bg-muted/40 border border-border/70">
            <span className="text-[10px] font-bold text-muted-foreground uppercase block">
              Exigible Hoy ({simUseOverride ? 'Simulado' : 'Regla Real'})
            </span>
            <span className="text-lg font-black text-rose-600 dark:text-rose-400 tabular-nums">
              ${Math.round(collectionDueTotalCUP).toLocaleString()} CUP
            </span>
            <span className="text-[11px] text-muted-foreground block">
              {collectionDueCount} tienda(s) por cobrar
            </span>
          </div>

          <div className="p-3 rounded-xl bg-purple-500/5 border border-purple-500/25 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-bold text-muted-foreground block">Plazo (días)</label>
                <Input
                  type="number"
                  min={1}
                  max={180}
                  value={simMaxDays}
                  onChange={(e) => {
                    setSimMaxDays(Math.max(1, Math.min(180, Number(e.target.value) || 1)));
                    setSimUseOverride(true);
                  }}
                  className="h-8 text-xs font-black rounded-lg mt-0.5"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-muted-foreground block">Umbral (CUP)</label>
                <Input
                  type="number"
                  min={0}
                  step={100}
                  value={simThresholdCUP}
                  onChange={(e) => {
                    setSimThresholdCUP(Math.max(0, Number(e.target.value) || 0));
                    setSimUseOverride(true);
                  }}
                  className="h-8 text-xs font-black rounded-lg mt-0.5"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                disabled={isSavingGlobalCommPolicy}
                onClick={handleSaveGlobalCommissionPolicy}
                className="h-7 px-2.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[10px] font-black flex-1"
              >
                {isSavingGlobalCommPolicy ? 'Guardando...' : 'Aplicar Global'}
              </Button>
              {simUseOverride && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSimMaxDays(globalDefaultMaxDays);
                    setSimThresholdCUP(globalDefaultThresholdCUP);
                    setSimUseOverride(false);
                  }}
                  className="h-7 px-2 rounded-lg text-[10px] font-bold"
                >
                  Restablecer
                </Button>
              )}
            </div>
          </div>
        </div>
      </Card>

      {/* Search & Status Filter Controls */}
      <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3">
        <div className="relative flex-1 xl:max-w-sm min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por nombre, slug, provincia o dueño..."
            className="pl-9 rounded-xl bg-card text-xs w-full"
          />
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-2xl border border-border overflow-x-auto pretty-scrollbar-x">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              statusFilter === 'all'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Todas ({stores.length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('active')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 whitespace-nowrap ${
              statusFilter === 'active'
                ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
            Activas ({stores.filter(s => s.active !== false && s.status !== 'suspended' && s.status !== 'disabled').length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('draft')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 whitespace-nowrap ${
              statusFilter === 'draft'
                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />
            En Preparación / Pausadas ({stores.filter(s => s.active === false && s.status !== 'suspended' && s.status !== 'disabled').length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('suspended')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 ${
              statusFilter === 'suspended'
                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />
            En Mediación ({stores.filter(s => s.status === 'suspended').length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('disabled')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 ${
              statusFilter === 'disabled'
                ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300 shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" />
            Inhabilitadas ({stores.filter(s => s.status === 'disabled').length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('trial')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 whitespace-nowrap ${
              statusFilter === 'trial'
                ? 'bg-blue-500/20 text-blue-700 dark:text-blue-300 shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" />
            Pruebas ({stores.filter(s => s.isTrial).length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('paid_sub')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 whitespace-nowrap ${
              statusFilter === 'paid_sub'
                ? 'bg-purple-500/20 text-purple-700 dark:text-purple-300 shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-purple-500 inline-block" />
            Plan Pago ({activePaidSubStores.length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('pending_sub')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 whitespace-nowrap ${
              statusFilter === 'pending_sub'
                ? 'bg-amber-500/25 text-amber-800 dark:text-amber-300 shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-amber-500 inline-block animate-pulse" />
            Por Verificar ({pendingSubVerificationCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('expiring_sub')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 whitespace-nowrap ${
              statusFilter === 'expiring_sub'
                ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300 shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" />
            Por Vencer ({expiringOrExpiredStores.length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('pending_comm')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 whitespace-nowrap ${
              statusFilter === 'pending_comm'
                ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-pulse" />
            Comis. Por Verif. ({pendingCommVerificationCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('owed_comm')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 whitespace-nowrap ${
              statusFilter === 'owed_comm'
                ? 'bg-orange-500/20 text-orange-700 dark:text-orange-300 shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-orange-500 inline-block" />
            Saldo Comis. ({owedCommCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('collection_due')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 whitespace-nowrap ${
              statusFilter === 'collection_due'
                ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300 shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-rose-500 inline-block animate-pulse" />
            Por Cobrar / Plazo ({collectionDueCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('concession')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 whitespace-nowrap ${
              statusFilter === 'concession'
                ? 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-indigo-500 inline-block" />
            Facilidades ({concessionStoresCount})
          </button>
        </div>
      </div>

      {/* Summary Alert Strip for Expiring or Expired Subscriptions */}
      {expiringOrExpiredStores.length > 0 && statusFilter !== 'expiring_sub' && (
        <div className="p-3.5 rounded-2xl border border-rose-500/35 bg-rose-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <BellRing className="w-4 h-4 text-rose-500 shrink-0" />
            <span className="font-bold text-foreground">
              Hay {expiringOrExpiredStores.length} tienda(s) con suscripción vencida o por vencer en ≤ 5 días. Envíales alerta por WhatsApp o SMS desde su ficha.
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setStatusFilter('expiring_sub')}
            className="h-8 px-3 rounded-xl border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-500/15 font-black text-[11px] shrink-0"
          >
            Ver Tiendas Por Vencer
          </Button>
        </div>
      )}

      {/* Summary Alert Strip for Commissions Exceeding Deadline or Threshold */}
      {collectionDueCount > 0 && statusFilter !== 'collection_due' && (
        <div className="p-3.5 rounded-2xl border border-amber-500/40 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <DollarSign className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="font-bold text-foreground">
              Hay {collectionDueCount} tienda(s) que alcanzaron su plazo desde último pago o el umbral de comisión (${Math.round(collectionDueTotalCUP).toLocaleString()} CUP por cobrar).
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setStatusFilter('collection_due')}
            className="h-8 px-3 rounded-xl border-amber-500/40 text-amber-800 dark:text-amber-300 hover:bg-amber-500/15 font-black text-[11px] shrink-0"
          >
            Ver Por Cobrar
          </Button>
        </div>
      )}

      {/* Stores List */}
      <div className="space-y-4">
        {loading ? (
          <p className="text-sm text-muted-foreground py-12 text-center font-medium">
            Cargando comercios y comisiones...
          </p>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12 bg-muted/20 border border-dashed rounded-2xl">
            <StoreIcon className="w-10 h-10 text-muted-foreground/50 mx-auto mb-2" />
            <p className="text-sm font-semibold text-foreground">No se encontraron tiendas alojadas</p>
          </div>
        ) : (
          filtered.map((st) => {
            const sData = salesMap[st.id] || {
              totalSalesCUP: 0,
              totalSalesMLC: 0,
              ordersCount: 0,
              commissionCUP: 0,
              commissionMLC: 0,
              settledCommissionCUP: (st as any).settledCommissionCUP || 0,
              settledCommissionMLC: 0,
            };

            const commissionRate = st.commissionRate ?? 5;
            const waivedCUP = Number(st.commissionWaivedCUP || 0);
            const pendingCUP = Math.max(0, sData.commissionCUP - sData.settledCommissionCUP - waivedCUP);
            const commStatus = getStoreCollectionStatusForCard(st);
            const pSalesData = periodSalesByStore[st.id] || { salesCUP: 0, commissionCUP: 0, ordersCount: 0 };

            return (
              <Card key={st.id} className="p-4 sm:p-5 border border-border bg-card shadow-sm rounded-2xl overflow-hidden">
                <div className="flex flex-col gap-4">
                  {/* Top Band: Store Identity & Primary Collection Actions */}
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="w-14 h-14 aspect-square rounded-2xl bg-muted border border-border flex items-center justify-center font-black text-xl overflow-hidden shrink-0 shadow-xs p-1">
                        {(() => {
                          const logoSrc = st.logo || st.settings?.logo || (st.slug?.includes('bodega') || st.id?.includes('bodega') ? '/bodega_criolla_logo.png' : '');
                          return logoSrc ? (
                            <img 
                              src={logoSrc} 
                              alt={st.name} 
                              className="w-full h-full object-contain" 
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).src = '/bodega_criolla_logo.png';
                              }}
                            />
                          ) : (
                            st.name?.[0] || 'T'
                          );
                        })()}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="font-bold text-foreground text-base sm:text-lg leading-tight break-words">{st.name}</h3>
                          {st.isVerified && (
                            <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-[10px] gap-1 font-bold shrink-0">
                              <ShieldCheck className="w-3 h-3" /> Verificada
                            </Badge>
                          )}
                          {st.isTrial && (
                            <Badge variant="outline" className="text-[10px] font-bold border-amber-500/30 text-amber-600 shrink-0">
                              Tienda de Prueba
                            </Badge>
                          )}
                          {(() => {
                            const subSummary = getEffectiveStorePlanSummary(st, saasPricing);
                            const badgeClasses =
                              subSummary.badgeTone === 'emerald'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                : subSummary.badgeTone === 'amber'
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                                : subSummary.badgeTone === 'rose'
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
                                : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30';
                            return (
                              <>
                                <Badge className={`text-[10px] font-bold border shrink-0 gap-1 ${badgeClasses}`}>
                                  <Sparkles className="w-3 h-3" />
                                  {subSummary.statusLabel}
                                  {subSummary.daysRemaining !== null ? ` (${subSummary.daysRemaining}d)` : ''}
                                </Badge>
                                {subSummary.isFounderProBonusActive && subSummary.founderProBonusEndsAtDateStr && (
                                  <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[10px] font-bold shrink-0">
                                    Bono Pro+IA hasta {subSummary.founderProBonusEndsAtDateStr}
                                  </Badge>
                                )}
                                {subSummary.hasActiveGrace && subSummary.planGraceUntilDateStr && (
                                  <Badge className="bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 text-[10px] font-bold shrink-0">
                                    Prórroga hasta {subSummary.planGraceUntilDateStr}
                                  </Badge>
                                )}
                                {subSummary.planDiscountPercent > 0 && (
                                  <Badge className="bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30 text-[10px] font-bold shrink-0">
                                    Desc. Plan -{subSummary.planDiscountPercent}%
                                  </Badge>
                                )}
                              </>
                            );
                          })()}
                          {st.status === 'suspended' ? (
                            <Badge className="bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-[10px] gap-1 font-bold shrink-0">
                              <AlertTriangle className="w-3 h-3" /> Suspendida (En Mediación)
                            </Badge>
                          ) : st.status === 'disabled' ? (
                            <Badge className="bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 text-[10px] gap-1 font-bold shrink-0">
                              <Ban className="w-3 h-3" /> Inhabilitada
                            </Badge>
                          ) : st.active === false && !st.launchedAt ? (
                            <Badge variant="outline" className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35 text-[10px] font-bold shrink-0">
                              En Preparación
                            </Badge>
                          ) : st.active === false ? (
                            <Badge variant="destructive" className="text-[10px] font-bold shrink-0">
                              Pausada
                            </Badge>
                          ) : (
                            <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[10px] font-bold shrink-0">
                              Activa
                            </Badge>
                          )}
                          <Badge
                            variant="outline"
                            className={`text-[10px] font-bold shrink-0 ${
                              commStatus.badgeTone === 'rose'
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35'
                                : commStatus.badgeTone === 'amber'
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35'
                                : commStatus.badgeTone === 'indigo'
                                ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/35'
                                : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                            }`}
                          >
                            {commStatus.statusLabel}
                          </Badge>
                          {(commStatus.isCustomMaxDays || commStatus.isCustomThreshold) && (
                            <Badge variant="outline" className="text-[10px] font-bold border-purple-500/30 text-purple-700 dark:text-purple-300 shrink-0">
                              Regla propia: {commStatus.effectiveMaxDays}d / ${commStatus.effectiveThresholdCUP.toLocaleString()}
                            </Badge>
                          )}
                        </div>

                        {st.subscriptionPaymentPending && (
                          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
                            <div className="space-y-0.5 min-w-0">
                              <span className="font-black text-amber-800 dark:text-amber-300 block">
                                Pago de Plan reportado: {st.subscriptionPaymentPending.planId.toUpperCase()} (
                                {st.subscriptionPaymentPending.cycle === 'annual' ? 'Anual' : 'Mensual'}) ·{' '}
                                {st.subscriptionPaymentPending.currency === 'USD'
                                  ? `$${st.subscriptionPaymentPending.amountUSD} USD`
                                  : `$${st.subscriptionPaymentPending.amountCUP.toLocaleString()} CUP`}
                              </span>
                              <span className="text-muted-foreground block truncate">
                                Método: <strong className="uppercase">{st.subscriptionPaymentPending.method}</strong> · Ref:{' '}
                                <strong className="font-mono text-foreground">{st.subscriptionPaymentPending.reference}</strong>
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <Button
                                size="sm"
                                disabled={isUpdatingPlan}
                                onClick={() => handleVerifyOrAssignPlan(st, 'approve')}
                                className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black"
                              >
                                Aprobar Plan
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={isUpdatingPlan}
                                onClick={() => {
                                  setRejectTarget({ store: st, kind: 'plan' });
                                  setRejectReason('');
                                }}
                                className="h-7 px-2.5 rounded-lg border-rose-500/30 text-rose-600 hover:bg-rose-500/10 text-[11px] font-bold"
                              >
                                Rechazar
                              </Button>
                            </div>
                          </div>
                        )}

                        {st.commissionPaymentPending && (
                          <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
                            <div className="space-y-0.5 min-w-0">
                              <span className="font-black text-emerald-800 dark:text-emerald-300 block">
                                Pago de Comisión reportado: ${Number(st.commissionPaymentPending.amountCUP || 0).toLocaleString()} CUP
                              </span>
                              <span className="text-muted-foreground block truncate">
                                Método: <strong className="uppercase">{st.commissionPaymentPending.method}</strong> · Ref:{' '}
                                <strong className="font-mono text-foreground">{st.commissionPaymentPending.reference}</strong>
                                {st.commissionPaymentPending.notes ? ` · "${st.commissionPaymentPending.notes}"` : ''}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <Button
                                size="sm"
                                disabled={isProcessingCommission}
                                onClick={() => handleVerifyCommissionReport(st, 'approve')}
                                className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black"
                              >
                                Aprobar Cobro
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={isProcessingCommission}
                                onClick={() => {
                                  setRejectTarget({ store: st, kind: 'commission' });
                                  setRejectReason('');
                                }}
                                className="h-7 px-2.5 rounded-lg border-rose-500/30 text-rose-600 hover:bg-rose-500/10 text-[11px] font-bold"
                              >
                                Rechazar
                              </Button>
                            </div>
                          </div>
                        )}

                        {st.suspensionReason && (
                          <div className="text-[11px] bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-300 px-2.5 py-1 rounded-xl flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                            <span className="break-words"><strong>Causa de Mediación / Conflicto:</strong> {st.suspensionReason}</span>
                          </div>
                        )}

                        <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono font-bold text-foreground break-all">/{st.slug}</span>
                          <span aria-hidden="true">•</span>
                          <span>{st.location?.municipality || 'Centro'}, {st.location?.province || 'Cuba'}</span>
                        </p>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          <span>Dueño: <strong className="text-foreground">{st.ownerName || 'Sin asignar'}</strong></span>
                          {st.ownerPhone && (
                            <a href={`tel:${st.ownerPhone}`} className="text-emerald-600 inline-flex items-center gap-1 font-bold hover:underline whitespace-nowrap">
                              <Phone className="w-3 h-3 shrink-0" /> {st.ownerPhone}
                            </a>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Primary Collection Actions */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 gap-2 shrink-0 md:w-48">
                      <Button
                        size="sm"
                        onClick={() => {
                          setSettlementStore(st);
                          setSettlementAmountCUP(pendingCUP);
                          setSettlementMethod('transfermovil');
                          setSettlementReference('');
                          setSettlementNotes('');
                        }}
                        className="w-full h-9 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold gap-1.5 shadow-sm whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Cobrar Comisión</span>
                      </Button>

                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={sendingAlertKey === `comm_${st.id}_whatsapp`}
                          onClick={() => handleSendCommissionAlert(st, 'whatsapp')}
                          className="flex-1 h-8 rounded-xl text-[11px] font-bold gap-1 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 whitespace-nowrap"
                          title="Enviar estado de cuenta y cobro de comisión por WhatsApp"
                        >
                          <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                          <span>WhatsApp</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={sendingAlertKey === `comm_${st.id}_sms`}
                          onClick={() => handleSendCommissionAlert(st, 'sms')}
                          className="h-8 px-2 rounded-xl text-[11px] font-bold border-sky-500/30 text-sky-700 dark:text-sky-300 hover:bg-sky-500/10"
                          title="Enviar cobro de comisión por SMS"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleSendCommissionAlert(st, 'copy')}
                          className="h-8 px-2 rounded-xl text-[11px] font-bold"
                          title="Copiar estado de cuenta de comisiones"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>

                  {/* Middle Band: Full-Width Commission & Financial Status Grid (no squishing) */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 p-3.5 bg-muted/40 border border-border/80 rounded-xl">
                    <div className="min-w-0 space-y-0.5">
                      <span className="text-[11px] font-bold text-muted-foreground uppercase block truncate">Tasa Comisión</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-base sm:text-lg font-black tabular-nums text-foreground">{commissionRate}%</span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStoreForCommission(st);
                            setEditingRate(commissionRate);
                          }}
                          className="text-emerald-600 hover:text-emerald-700 p-1 rounded-md hover:bg-emerald-500/10 transition-colors"
                          title="Cambiar porcentaje de comisión"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <span className="text-[11px] text-muted-foreground block">Por cada venta</span>
                    </div>

                    <div className="min-w-0 space-y-0.5">
                      <span className="text-[11px] font-bold text-muted-foreground uppercase block truncate">Ventas Tienda</span>
                      <span className="text-base sm:text-lg font-black tabular-nums text-foreground block truncate">
                        ${sData.totalSalesCUP.toLocaleString()}
                      </span>
                      <span className="text-[11px] text-muted-foreground block">
                        {sData.ordersCount} {sData.ordersCount === 1 ? 'pedido' : 'pedidos'}
                        {analysisPeriodDays > 0
                          ? ` · ${analysisPeriodDays}d: $${Math.round(pSalesData.salesCUP).toLocaleString()}`
                          : ''}
                      </span>
                    </div>

                    <div className="min-w-0 space-y-0.5">
                      <span className="text-[11px] font-bold text-muted-foreground uppercase block truncate">Comisión Total</span>
                      <span className="text-base sm:text-lg font-black tabular-nums text-emerald-600 dark:text-emerald-400 block truncate">
                        ${sData.commissionCUP.toLocaleString()}
                      </span>
                      <span className="text-[11px] text-muted-foreground block truncate">
                        ${sData.settledCommissionCUP.toLocaleString()} liquidada
                        {waivedCUP > 0 ? ` · -$${waivedCUP.toLocaleString()} cond.` : ''}
                        {analysisPeriodDays > 0
                          ? ` · ${analysisPeriodDays}d: $${Math.round(pSalesData.commissionCUP).toLocaleString()}`
                          : ''}
                      </span>
                    </div>

                    <div className="min-w-0 space-y-0.5">
                      <span className="text-[11px] font-bold text-muted-foreground uppercase block truncate">Por Cobrar</span>
                      <span className={`text-base sm:text-lg font-black tabular-nums block truncate ${pendingCUP > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600'}`}>
                        ${pendingCUP.toLocaleString()}
                      </span>
                      <span className="text-[11px] text-muted-foreground block">
                        {commStatus.inGracePeriod && commStatus.graceUntilDateStr
                          ? `Prórroga: ${commStatus.graceUntilDateStr}`
                          : pendingCUP > 0
                          ? `Plazo: ${commStatus.daysSinceLastSettlement}/${commStatus.effectiveMaxDays}d · Umbral: $${commStatus.effectiveThresholdCUP.toLocaleString()}`
                          : `Límite: ${commStatus.effectiveMaxDays}d`}
                      </span>
                    </div>
                  </div>

                  {/* Bottom Band: Operational Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-border/60">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openStatusModal(st)}
                        className="h-8 px-3 text-xs font-bold gap-1.5 rounded-xl border-amber-500/30 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 whitespace-nowrap"
                        title="Suspender, inhabilitar o reactivar tienda hasta resolver conflicto"
                      >
                        <PauseCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>Estado / Conflicto</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setPlanStore(st);
                          setPlanFormId((st.subscriptionPlan as SaasPlanId) || 'fundador');
                          setPlanFormCycle(st.subscriptionCycle || 'monthly');
                          setPlanFormDays(st.subscriptionCycle === 'annual' ? 365 : 30);
                          setPlanFormNotes('');
                        }}
                        className="h-8 px-3 text-xs font-bold gap-1.5 rounded-xl border-indigo-500/30 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/10 whitespace-nowrap"
                      >
                        <CreditCard className="w-3.5 h-3.5 shrink-0" />
                        <span>Gestionar Plan</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openConcessionModal(st)}
                        className="h-8 px-3 text-xs font-bold gap-1.5 rounded-xl border-purple-500/30 text-purple-700 dark:text-purple-300 hover:bg-purple-500/10 whitespace-nowrap"
                        title="Otorgar prórroga de gracia, descuento en plan, condonación o plazo de comisiones"
                      >
                        <Gift className="w-3.5 h-3.5 shrink-0" />
                        <span>Facilidades / Prórroga</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        disabled={sendingAlertKey === `${st.id}_whatsapp`}
                        onClick={() => handleSendExpiryAlert(st, 'whatsapp')}
                        className="h-8 px-3 text-xs font-bold gap-1.5 rounded-xl border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 whitespace-nowrap"
                        title="Enviar alerta de término / renovación de suscripción por WhatsApp al administrador de la tienda"
                      >
                        <BellRing className="w-3.5 h-3.5 shrink-0" />
                        <span>{sendingAlertKey === `${st.id}_whatsapp` ? 'Enviando...' : 'Alerta WhatsApp'}</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        disabled={sendingAlertKey === `${st.id}_sms`}
                        onClick={() => handleSendExpiryAlert(st, 'sms')}
                        className="h-8 px-3 text-xs font-bold gap-1.5 rounded-xl border-sky-500/30 text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 whitespace-nowrap"
                        title="Enviar alerta de término / renovación de suscripción por SMS al administrador de la tienda"
                      >
                        <Phone className="w-3.5 h-3.5 shrink-0" />
                        <span>{sendingAlertKey === `${st.id}_sms` ? 'Enviando...' : 'Alerta SMS'}</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          const p = buildSubscriptionExpiryAlertPayloads({
                            store: st,
                            platformSettings,
                            originUrl: typeof window !== 'undefined' ? window.location.origin : undefined,
                          });
                          await navigator.clipboard.writeText(p.whatsappMessage);
                          toast.success(`Aviso de suscripción de "${st.name}" copiado.`);
                        }}
                        className="h-8 px-2.5 text-xs font-bold gap-1 rounded-xl whitespace-nowrap"
                        title="Copiar mensaje de renovación para pegar en WhatsApp/Telegram"
                      >
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>Copiar Aviso</span>
                      </Button>

                      {st.lastExpiryAlertAt && (
                        <span className="text-[10px] text-muted-foreground font-medium px-1.5">
                          Últ. aviso plan ({(st.lastExpiryAlertChannel || 'whatsapp').toUpperCase()}): {new Date(st.lastExpiryAlertAt).toLocaleDateString('es-CU')}
                        </span>
                      )}
                      {st.lastCommissionAlertAt && (
                        <span className="text-[10px] text-muted-foreground font-medium px-1.5">
                          Últ. aviso comis. ({(st.lastCommissionAlertChannel || 'whatsapp').toUpperCase()}): {new Date(st.lastCommissionAlertAt).toLocaleDateString('es-CU')}
                        </span>
                      )}

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => toggleVerify(st.id, Boolean(st.isVerified))}
                        className="h-8 px-3 text-xs font-semibold rounded-xl text-muted-foreground hover:text-foreground whitespace-nowrap"
                      >
                        {st.isVerified ? 'Quitar Verif.' : 'Verificar'}
                      </Button>

                      <Link to={`/store/${st.slug || st.id}`} className="shrink-0">
                        <Button size="sm" variant="outline" className="h-8 px-3 text-xs font-semibold gap-1.5 rounded-xl text-muted-foreground hover:text-foreground whitespace-nowrap">
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" /> Ver Tienda
                        </Button>
                      </Link>
                    </div>

                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setStoreToDelete(st);
                        setDeleteConfirmationName('');
                      }}
                      className="h-8 px-2.5 text-xs font-bold rounded-xl text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/50 gap-1.5 whitespace-nowrap"
                      title="Eliminar tienda de la plataforma"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Eliminar</span>
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })
        )}
      </div>

      {/* MODAL: EDIT COMMISSION RATE */}
      {selectedStoreForCommission && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-in fade-in">
          <Card className="w-full max-w-md max-h-[90dvh] overflow-y-auto overflow-x-hidden p-5 sm:p-6 border-2 border-emerald-500/30 bg-card shadow-2xl rounded-2xl">
            <form onSubmit={handleUpdateCommissionRate} className="space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <Percent className="w-5 h-5 text-emerald-600" />
                  <h3 className="font-bold text-base text-foreground">
                    Ajustar Tasa de Comisión
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedStoreForCommission(null)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="text-xs text-muted-foreground">
                Tienda: <strong className="text-foreground">{selectedStoreForCommission.name}</strong>
              </div>

              <div>
                <label className="text-xs font-bold text-foreground">
                  Porcentaje de Comisión por Venta (%)
                </label>
                <div className="relative mt-1">
                  <Input
                    type="number"
                    min="0"
                    max="50"
                    step="0.5"
                    required
                    value={editingRate}
                    onChange={(e) => setEditingRate(Number(e.target.value))}
                    className="h-10 text-base font-black rounded-xl pr-8"
                  />
                  <Percent className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">
                  Este porcentaje se aplicará automáticamente a cada venta realizada por esta tienda en PaTí.
                </p>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedStoreForCommission(null)}
                  className="rounded-xl text-xs font-bold"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold"
                >
                  Guardar Tasa
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* MODAL: REGISTER COMMISSION SETTLEMENT */}
      {settlementStore && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-in fade-in">
          <Card className="w-full max-w-md max-h-[90dvh] overflow-y-auto overflow-x-hidden p-5 sm:p-6 border-2 border-emerald-500/30 bg-card shadow-2xl rounded-2xl">
            <form onSubmit={handleRegisterSettlement} className="space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  <h3 className="font-bold text-base text-foreground">
                    Registrar Cobro / Abono de Comisión
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSettlementStore(null)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="text-xs text-muted-foreground">
                Tienda: <strong className="text-foreground">{settlementStore.name}</strong>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-bold text-foreground">
                    Monto Recibido (CUP)
                  </label>
                  <Input
                    type="number"
                    min="1"
                    required
                    value={settlementAmountCUP}
                    onChange={(e) => setSettlementAmountCUP(Number(e.target.value))}
                    className="h-10 text-base font-black rounded-xl mt-1 text-emerald-600"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-foreground">Método de Cobro</label>
                  <select
                    value={settlementMethod}
                    onChange={(e) => setSettlementMethod(e.target.value as StoreSubscriptionPaymentMethod)}
                    className="w-full mt-1 h-10 rounded-xl bg-background border border-border px-2.5 text-xs font-bold text-foreground"
                  >
                    <option value="transfermovil">Transfermóvil</option>
                    <option value="enzona">EnZona</option>
                    <option value="cash">Efectivo</option>
                    <option value="zelle">Zelle</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-foreground">
                  # de Transacción / Referencia (Opcional)
                </label>
                <Input
                  value={settlementReference}
                  onChange={(e) => setSettlementReference(e.target.value)}
                  placeholder="Ej: TM-849204"
                  className="h-9 text-xs font-mono rounded-xl mt-1"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground">
                  Nota o Acuerdo (Opcional)
                </label>
                <Input
                  value={settlementNotes}
                  onChange={(e) => setSettlementNotes(e.target.value)}
                  placeholder="Ej: Abono parcial quincena / Liquidación total"
                  className="h-9 text-xs rounded-xl mt-1"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSettlementStore(null)}
                  className="rounded-xl text-xs font-bold"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={isProcessingCommission}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold"
                >
                  {isProcessingCommission ? 'Guardando...' : 'Registrar Pago'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* MODAL: CONCESSIONS / GRACE PERIODS (PLANS & COMMISSIONS) */}
      {concessionStore && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-in fade-in">
          <Card className="w-full max-w-xl max-h-[90dvh] overflow-y-auto overflow-x-hidden p-5 sm:p-6 border-2 border-purple-500/30 bg-card shadow-2xl rounded-2xl">
            <form onSubmit={(e) => handleSaveConcessions(e)} className="space-y-5">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <Gift className="w-5 h-5 text-purple-600" />
                  <div>
                    <h3 className="font-bold text-base text-foreground">
                      Facilidades, Prórrogas y Condonaciones
                    </h3>
                    <p className="text-xs text-muted-foreground">{concessionStore.name}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setConcessionStore(null)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Bloque 1: Plan SaaS */}
              <div className="p-4 rounded-2xl bg-indigo-500/5 border border-indigo-500/25 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                    1. Facilidades de Plan SaaS
                  </span>
                  {typeof concessionStore.planGraceUntil === 'number' && concessionStore.planGraceUntil > Date.now() && (
                    <button
                      type="button"
                      onClick={(e) => handleSaveConcessions(e as any, { clearPlanGrace: true })}
                      className="text-[11px] font-bold text-rose-600 hover:underline"
                    >
                      Quitar prórroga activa
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-foreground block">Prórroga de gracia sin corte (días)</label>
                    <div className="flex items-center gap-1 mt-1">
                      {[3, 7, 15, 30].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setConcPlanGraceDays(String(d))}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black border ${
                            concPlanGraceDays === String(d)
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-background border-border text-foreground'
                          }`}
                        >
                          +{d}d
                        </button>
                      ))}
                      <Input
                        type="number"
                        min={0}
                        max={90}
                        value={concPlanGraceDays}
                        onChange={(e) => setConcPlanGraceDays(e.target.value)}
                        placeholder="0"
                        className="h-8 w-16 rounded-lg text-xs font-bold"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-foreground block">Descuento especial en plan (%)</label>
                    <div className="flex items-center gap-1 mt-1">
                      {[0, 25, 50, 100].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setConcPlanDiscount(pct)}
                          className={`px-2 py-1.5 rounded-lg text-[11px] font-black border ${
                            concPlanDiscount === pct
                              ? 'bg-purple-600 text-white border-purple-600'
                              : 'bg-background border-border text-foreground'
                          }`}
                        >
                          {pct === 100 ? 'Cortesía' : `${pct}%`}
                        </button>
                      ))}
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        value={concPlanDiscount}
                        onChange={(e) => setConcPlanDiscount(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                        className="h-8 w-16 rounded-lg text-xs font-bold"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-foreground block">Motivo de prórroga (visible al comercio)</label>
                  <Input
                    value={concPlanGraceReason}
                    onChange={(e) => setConcPlanGraceReason(e.target.value)}
                    placeholder="Ej: Prórroga 7 días por cierre bancario / pago en gestión"
                    className="mt-1 h-9 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-foreground block">Acuerdo comercial / Nota de plan</label>
                  <Input
                    value={concPlanNote}
                    onChange={(e) => setConcPlanNote(e.target.value)}
                    placeholder="Ej: Tarifa preferencial por 3 meses de lanzamiento"
                    className="mt-1 h-9 rounded-xl text-xs"
                  />
                </div>
              </div>

              {/* Bloque 2: Comisiones */}
              <div className="p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/25 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    2. Facilidades de Comisiones (Acumulado condonado: ${Number(concessionStore.commissionWaivedCUP || 0).toLocaleString()} CUP)
                  </span>
                  {typeof concessionStore.commissionGraceUntil === 'number' && concessionStore.commissionGraceUntil > Date.now() && (
                    <button
                      type="button"
                      onClick={(e) => handleSaveConcessions(e as any, { clearCommGrace: true })}
                      className="text-[11px] font-bold text-rose-600 hover:underline"
                    >
                      Quitar plazo
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-foreground block">Condonar / Bonificar adicional (CUP)</label>
                    <Input
                      type="number"
                      min={0}
                      value={concCommWaiveAdd}
                      onChange={(e) => setConcCommWaiveAdd(e.target.value)}
                      placeholder="Ej: 500"
                      className="mt-1 h-9 rounded-xl text-xs font-black"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-foreground block">Plazo límite de pago (días desde hoy)</label>
                    <div className="flex items-center gap-1 mt-1">
                      {[7, 15, 30].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setConcCommGraceDays(String(d))}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black border ${
                            concCommGraceDays === String(d)
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-background border-border text-foreground'
                          }`}
                        >
                          +{d}d
                        </button>
                      ))}
                      <Input
                        type="number"
                        min={0}
                        max={180}
                        value={concCommGraceDays}
                        onChange={(e) => setConcCommGraceDays(e.target.value)}
                        placeholder="0"
                        className="h-8 w-16 rounded-lg text-xs font-bold"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-foreground">
                        Plazo máx. desde último pago (días)
                      </label>
                      {concCommMaxDays !== '' && (
                        <button
                          type="button"
                          onClick={() => setConcCommMaxDays('')}
                          className="text-[10px] font-bold text-purple-600 hover:underline"
                        >
                          Usar global ({globalDefaultMaxDays}d)
                        </button>
                      )}
                    </div>
                    <Input
                      type="number"
                      min={1}
                      max={180}
                      value={concCommMaxDays}
                      onChange={(e) => setConcCommMaxDays(e.target.value)}
                      placeholder={`Global: ${globalDefaultMaxDays} días`}
                      className="mt-1 h-9 rounded-xl text-xs font-bold"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-foreground">
                        Monto umbral de cobro (CUP)
                      </label>
                      {concCommThresholdCUP !== '' && (
                        <button
                          type="button"
                          onClick={() => setConcCommThresholdCUP('')}
                          className="text-[10px] font-bold text-purple-600 hover:underline"
                        >
                          Usar global (${globalDefaultThresholdCUP.toLocaleString()})
                        </button>
                      )}
                    </div>
                    <Input
                      type="number"
                      min={0}
                      step={100}
                      value={concCommThresholdCUP}
                      onChange={(e) => setConcCommThresholdCUP(e.target.value)}
                      placeholder={`Global: $${globalDefaultThresholdCUP.toLocaleString()} CUP`}
                      className="mt-1 h-9 rounded-xl text-xs font-bold"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-foreground block">Acuerdo / Fraccionamiento de comisiones</label>
                  <Input
                    value={concCommNote}
                    onChange={(e) => setConcCommNote(e.target.value)}
                    placeholder="Ej: Pago en 2 cuotas quincenales los días 15 y 30"
                    className="mt-1 h-9 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConcessionStore(null)}
                  className="rounded-xl text-xs font-bold"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={isSavingConcession}
                  className="bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold"
                >
                  {isSavingConcession ? 'Aplicando...' : 'Guardar Facilidades'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* MODAL: REJECT PAYMENT REASON (PLAN OR COMMISSION) */}
      {rejectTarget && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-in fade-in">
          <Card className="w-full max-w-md max-h-[90dvh] overflow-y-auto p-5 border-2 border-rose-500/35 bg-card shadow-2xl rounded-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <h3 className="font-bold text-base text-foreground">
                Rechazar Comprobante de {rejectTarget.kind === 'plan' ? 'Plan SaaS' : 'Comisión'}
              </h3>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Comercio: <strong className="text-foreground">{rejectTarget.store.name}</strong>. El dueño verá este motivo en su panel para corregirlo.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {[
                'Referencia no encontrada en banco',
                'Monto transferido incompleto',
                'Comprobante duplicado',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setRejectReason(preset)}
                  className="px-2.5 py-1 rounded-lg bg-muted hover:bg-muted/80 text-[11px] font-bold text-foreground"
                >
                  {preset}
                </button>
              ))}
            </div>
            <Input
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Escribe el motivo del rechazo..."
              className="h-9 rounded-xl text-xs"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRejectTarget(null)} className="rounded-xl text-xs font-bold">
                Cancelar
              </Button>
              <Button
                type="button"
                disabled={isUpdatingPlan || isProcessingCommission}
                onClick={async () => {
                  const t = rejectTarget;
                  setRejectTarget(null);
                  if (t.kind === 'plan') {
                    await handleVerifyOrAssignPlan(t.store, 'reject', { notes: rejectReason.trim() });
                  } else {
                    await handleVerifyCommissionReport(t.store, 'reject', rejectReason.trim());
                  }
                }}
                className="bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold"
              >
                Confirmar Rechazo
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* MODAL: STORE STATUS & CONFLICT MEDIATION */}
      {statusStore && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-in fade-in">
          <Card className="w-full max-w-lg max-h-[90dvh] overflow-y-auto overflow-x-hidden p-5 sm:p-6 border-2 border-amber-500/30 bg-card shadow-2xl rounded-2xl">
            <form onSubmit={handleSaveStoreStatus} className="space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-amber-600" />
                  <div>
                    <h3 className="font-bold text-base text-foreground">
                      Gestionar Estado y Resolución de Conflictos
                    </h3>
                    <p className="text-xs text-muted-foreground">{statusStore.name}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setStatusStore(null)}
                  className="text-muted-foreground hover:text-foreground p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-foreground block">
                  Estado Operativo en la Plataforma
                </label>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedStatus('active')}
                    className={`p-3 rounded-xl border text-left flex items-start gap-3 transition-all ${
                      selectedStatus === 'active'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 shadow-xs'
                        : 'border-border text-muted-foreground hover:bg-muted/40'
                    }`}
                  >
                    <PlayCircle className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-xs block text-foreground">● Activa y Operando Normal</span>
                      <span className="text-[11px] text-muted-foreground">La tienda recibe pedidos y se muestra en el catálogo público sin restricciones.</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedStatus('suspended')}
                    className={`p-3 rounded-xl border text-left flex items-start gap-3 transition-all ${
                      selectedStatus === 'suspended'
                        ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300 shadow-xs'
                        : 'border-border text-muted-foreground hover:bg-muted/40'
                    }`}
                  >
                    <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-xs block text-amber-600 dark:text-amber-400">⚠️ Suspensión Temporal (En Mediación)</span>
                      <span className="text-[11px] text-muted-foreground">Pausa las ventas temporalmente hasta dar solución al conflicto o discrepancia entre las partes.</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedStatus('disabled')}
                    className={`p-3 rounded-xl border text-left flex items-start gap-3 transition-all ${
                      selectedStatus === 'disabled'
                        ? 'border-rose-500 bg-rose-500/15 text-rose-800 dark:text-rose-300 shadow-xs'
                        : 'border-border text-muted-foreground hover:bg-muted/40'
                    }`}
                  >
                    <Ban className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-xs block text-rose-600 dark:text-rose-400">⛔ Inhabilitada por la Plataforma</span>
                      <span className="text-[11px] text-muted-foreground">Bloqueada indefinidamente por incumplimiento de términos o resolución administrativa.</span>
                    </div>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-foreground block">
                  Causa de la Suspensión o Notas del Conflicto
                </label>
                <textarea
                  value={suspensionReason}
                  onChange={(e) => setSuspensionReason(e.target.value)}
                  placeholder="Ej: En proceso de conciliación por discrepancia de comisiones pendientes, o disputa entre las partes hasta presentar comprobante de liquidación..."
                  rows={3}
                  className="w-full text-xs rounded-xl p-2.5 border border-input bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                />
                <p className="text-[10px] text-muted-foreground">
                  Esta nota quedará registrada en el historial para conocimiento administrativo y constancia de mediación.
                </p>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStatusStore(null)}
                  className="rounded-xl text-xs font-bold"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  className="bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold gap-1"
                >
                  Guardar Estado
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* MODAL: DELETE STORE PERMANENTLY */}
      {storeToDelete && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-in fade-in">
          <Card className="w-full max-w-md max-h-[90dvh] overflow-y-auto overflow-x-hidden p-5 sm:p-6 border-2 border-rose-500/40 bg-card shadow-2xl rounded-2xl">
            <form onSubmit={handleDeleteStoreConfirm} className="space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <Trash2 className="w-5 h-5 text-rose-600" />
                  <h3 className="font-bold text-base text-foreground">
                    Eliminar Tienda Definitivamente
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setStoreToDelete(null)}
                  className="text-muted-foreground hover:text-foreground p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-700 dark:text-rose-300 text-xs leading-relaxed">
                <strong>Atención:</strong> Esta acción es irreversible. Se eliminará el registro de la tienda <strong>"{storeToDelete.name}"</strong> de la plataforma.
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-foreground block">
                  Para confirmar, escribe el nombre exacto de la tienda:
                </label>
                <div className="font-mono text-xs font-black text-rose-600 bg-muted/50 p-2 rounded-lg select-all">
                  {storeToDelete.name}
                </div>
                <Input
                  required
                  value={deleteConfirmationName}
                  onChange={(e) => setDeleteConfirmationName(e.target.value)}
                  placeholder="Escribe el nombre de la tienda aquí..."
                  className="h-10 text-xs rounded-xl mt-1 font-bold"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStoreToDelete(null)}
                  className="rounded-xl text-xs font-bold"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={deleteConfirmationName.trim().toLowerCase() !== storeToDelete.name.trim().toLowerCase()}
                  className="bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold gap-1 disabled:opacity-50 whitespace-normal h-auto min-h-9 py-2"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Eliminar Definitivamente</span>
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* MODAL: MANAGE STORE SAAS SUBSCRIPTION */}
      {planStore && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-in fade-in">
          <Card className="w-full max-w-md max-h-[90dvh] overflow-y-auto overflow-x-hidden p-5 sm:p-6 border-2 border-indigo-500/30 bg-card shadow-2xl rounded-2xl">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleVerifyOrAssignPlan(planStore, 'assign', {
                  planId: planFormId,
                  cycle: planFormCycle,
                  durationDays: planFormDays,
                  notes: planFormNotes,
                });
              }}
              className="space-y-4"
            >
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-indigo-500" />
                  <h3 className="font-bold text-base text-foreground">Asignar / Renovar Plan SaaS</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPlanStore(null)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="text-xs text-muted-foreground">
                Comercio: <strong className="text-foreground">{planStore.name}</strong>
              </div>

              <div>
                <label className="text-xs font-bold text-foreground block">Plan</label>
                <select
                  value={planFormId}
                  onChange={(e) => {
                    const nextPlan = e.target.value as SaasPlanId;
                    setPlanFormId(nextPlan);
                    if (nextPlan === 'trial') setPlanFormDays(14);
                    else setPlanFormDays(planFormCycle === 'annual' ? 365 : 30);
                  }}
                  className="w-full mt-1 h-9 rounded-xl bg-background border border-border px-2.5 text-xs font-bold text-foreground"
                >
                  {saasPlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.primaryCurrency === 'USD' ? `$${p.monthlyPriceUSD} USD` : `$${p.monthlyPriceCUP.toLocaleString()} CUP/mes`})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-bold text-foreground block">Ciclo</label>
                  <select
                    value={planFormCycle}
                    onChange={(e) => {
                      const nextCycle = e.target.value as SaasBillingCycle;
                      setPlanFormCycle(nextCycle);
                      if (planFormId !== 'trial') {
                        setPlanFormDays(nextCycle === 'annual' ? 365 : 30);
                      }
                    }}
                    className="w-full mt-1 h-9 rounded-xl bg-background border border-border px-2.5 text-xs font-bold text-foreground"
                  >
                    <option value="monthly">Mensual</option>
                    <option value="annual">Anual</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-foreground block">Vigencia (días)</label>
                  <Input
                    type="number"
                    min={1}
                    max={730}
                    value={planFormDays}
                    onChange={(e) => setPlanFormDays(Math.max(1, Number(e.target.value) || 30))}
                    className="mt-1 h-9 rounded-xl text-xs font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-foreground block">Nota / Referencia Interna</label>
                <Input
                  value={planFormNotes}
                  onChange={(e) => setPlanFormNotes(e.target.value)}
                  placeholder="Ej: Pago verificado Transfermóvil o cortesía fundador"
                  className="mt-1 h-9 rounded-xl text-xs"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPlanStore(null)}
                  className="rounded-xl text-xs font-bold"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={isUpdatingPlan}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold"
                >
                  {isUpdatingPlan ? 'Aplicando...' : 'Activar Plan'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
