import React, { useEffect, useState } from 'react';
import { doc, getDoc, updateDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { db, getAuthHeaders } from '../../firebase';
import { Order, SaasPlanPricingOverrides, Store, StoreSubscriptionPaymentMethod } from '../../types';
import {
  getSaasPlans,
  getFundadorOfferStatus,
  SaasBillingCycle,
  SaasPlanId,
  computeSaasPlanAmount,
  getEffectiveStorePlanSummary,
  getStoreCommissionCollectionStatus,
  DEFAULT_COMMISSION_MAX_DAYS,
  DEFAULT_COMMISSION_ALERT_THRESHOLD_CUP,
} from '../../utils/saasPlans';
import { saveStoreToOfflineCache } from '../../utils/offlineCache';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  DollarSign,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Check,
  AlertTriangle,
  Receipt,
} from 'lucide-react';
import { toast } from 'sonner';

interface SubscriptionBillingCardProps {
  store: Partial<Store> | null;
  onStoreUpdated?: (updatedStore: Store) => void;
}

export default function SubscriptionBillingCard({ store, onStoreUpdated }: SubscriptionBillingCardProps) {
  const [saasPlanPricing, setSaasPlanPricing] = useState<SaasPlanPricingOverrides | undefined>(undefined);
  const summary = getEffectiveStorePlanSummary(store, saasPlanPricing);
  const fundadorOffer = getFundadorOfferStatus(saasPlanPricing);

  const [selectedPlan, setSelectedPlan] = useState<Exclude<SaasPlanId, 'trial'>>(
    summary.planId !== 'trial'
      ? (summary.planId === 'fundador' && !fundadorOffer.isAvailable
          ? 'estandar'
          : (summary.planId as Exclude<SaasPlanId, 'trial'>))
      : fundadorOffer.isAvailable
      ? 'fundador'
      : 'estandar'
  );
  const [cycle, setCycle] = useState<SaasBillingCycle>(store?.subscriptionCycle || 'monthly');
  const [method, setMethod] = useState<StoreSubscriptionPaymentMethod>('transfermovil');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Estado de reporte de pago de comisiones
  const [commAmountCUP, setCommAmountCUP] = useState<string>('');
  const [commMethod, setCommMethod] = useState<StoreSubscriptionPaymentMethod>('transfermovil');
  const [commReference, setCommReference] = useState('');
  const [commNotes, setCommNotes] = useState('');
  const [submittingComm, setSubmittingComm] = useState(false);

  const [platformAccounts, setPlatformAccounts] = useState({
    transferCard: '',
    transferPhone: '+53 5466-1605',
    enzonaAccount: '',
    zelleAccount: '',
    billingWhatsapp: '+53 5466-1605',
    defaultCommissionRate: 5,
    defaultCommissionMaxDays: DEFAULT_COMMISSION_MAX_DAYS,
    defaultCommissionAlertThresholdCUP: DEFAULT_COMMISSION_ALERT_THRESHOLD_CUP,
  });

  const [commissionStats, setCommissionStats] = useState<{
    ordersCount: number;
    totalSalesCUP: number;
    commissionCUP: number;
    settledCUP: number;
    waivedCUP: number;
    oldestUnpaidOrderAt: number | null;
  }>({
    ordersCount: 0,
    totalSalesCUP: 0,
    commissionCUP: 0,
    settledCUP: Number(store?.settledCommissionCUP || 0),
    waivedCUP: Number(store?.commissionWaivedCUP || 0),
    oldestUnpaidOrderAt: null,
  });

  useEffect(() => {
    let active = true;
    const onPlatChanged = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (active && detail?.saasPlanPricing) {
        setSaasPlanPricing(detail.saasPlanPricing);
      }
    };
    window.addEventListener('pati_platform_settings_changed', onPlatChanged);

    async function loadBillingContext() {
      try {
        const res = await fetch('/api/platform-settings');
        if (res.ok) {
          const data = await res.json();
          if (active && data) {
            if (data.saasPlanPricing) setSaasPlanPricing(data.saasPlanPricing);
            setPlatformAccounts({
              transferCard: data.platformTransferCard || '',
              transferPhone: data.platformTransferPhone || data.supportWhatsapp || data.whatsappNumber || '+53 5466-1605',
              enzonaAccount: data.platformEnzonaAccount || '',
              zelleAccount: data.platformZelleAccount || '',
              billingWhatsapp: data.platformBillingWhatsapp || data.supportWhatsapp || data.whatsappNumber || '+53 5466-1605',
              defaultCommissionRate: Number(data.commissionRate) || 5,
              defaultCommissionMaxDays:
                typeof data.defaultCommissionMaxDays === 'number'
                  ? data.defaultCommissionMaxDays
                  : DEFAULT_COMMISSION_MAX_DAYS,
              defaultCommissionAlertThresholdCUP:
                typeof data.defaultCommissionAlertThresholdCUP === 'number'
                  ? data.defaultCommissionAlertThresholdCUP
                  : DEFAULT_COMMISSION_ALERT_THRESHOLD_CUP,
            });
          }
        }
      } catch {}

      try {
        const snap = await getDoc(doc(db, 'platform_settings', 'global'));
        if (snap.exists() && active) {
          const d = snap.data() as any;
          if (d.saasPlanPricing) setSaasPlanPricing(d.saasPlanPricing);
          setPlatformAccounts((prev) => ({
            transferCard: d.platformTransferCard || prev.transferCard,
            transferPhone: d.platformTransferPhone || d.supportWhatsapp || prev.transferPhone,
            enzonaAccount: d.platformEnzonaAccount || prev.enzonaAccount,
            zelleAccount: d.platformZelleAccount || prev.zelleAccount,
            billingWhatsapp: d.platformBillingWhatsapp || d.supportWhatsapp || prev.billingWhatsapp,
            defaultCommissionRate: Number(d.commissionRate) || prev.defaultCommissionRate,
            defaultCommissionMaxDays:
              typeof d.defaultCommissionMaxDays === 'number'
                ? d.defaultCommissionMaxDays
                : prev.defaultCommissionMaxDays,
            defaultCommissionAlertThresholdCUP:
              typeof d.defaultCommissionAlertThresholdCUP === 'number'
                ? d.defaultCommissionAlertThresholdCUP
                : prev.defaultCommissionAlertThresholdCUP,
          }));
        }
      } catch {}

      if (store?.id) {
        try {
          const ordersSnap = await getDocs(
            query(collection(db, 'orders'), where('storeId', '==', store.id))
          );
          let salesCUP = 0;
          let count = 0;
          let oldestUnpaidOrderAt: number | null = null;
          const lastSettledAt = typeof store.lastSettlementDate === 'number' ? store.lastSettlementDate : 0;

          ordersSnap.forEach((docSnap) => {
            const ord = docSnap.data() as Order;
            if (ord.status !== 'cancelled' && ord.status !== 'cancelado') {
              salesCUP += Number(ord.totalCUP || (ord as any).total || 0);
              count += 1;
              const rawCreated = (ord as any).createdAt;
              const createdMs =
                typeof rawCreated === 'number'
                  ? rawCreated
                  : typeof rawCreated?.toMillis === 'function'
                  ? rawCreated.toMillis()
                  : Date.parse(String(rawCreated || '')) || 0;
              if (createdMs > 0 && createdMs >= lastSettledAt) {
                if (oldestUnpaidOrderAt === null || createdMs < oldestUnpaidOrderAt) {
                  oldestUnpaidOrderAt = createdMs;
                }
              }
            }
          });
          const rate = Number(store.commissionRate ?? 5);
          if (active) {
            setCommissionStats({
              ordersCount: count,
              totalSalesCUP: salesCUP,
              commissionCUP: Math.round((salesCUP * rate) / 100),
              settledCUP: Number(store.settledCommissionCUP || 0),
              waivedCUP: Number(store.commissionWaivedCUP || 0),
              oldestUnpaidOrderAt,
            });
          }
        } catch {}
      }
    }
    loadBillingContext();
    return () => {
      active = false;
      window.removeEventListener('pati_platform_settings_changed', onPlatChanged);
    };
  }, [store?.id, store?.commissionRate, store?.settledCommissionCUP, store?.commissionWaivedCUP, store?.lastSettlementDate]);

  useEffect(() => {
    if (selectedPlan === 'fundador' && !fundadorOffer.isAvailable) {
      setSelectedPlan('estandar');
    }
  }, [selectedPlan, fundadorOffer.isAvailable]);

  const saasPlans = getSaasPlans(saasPlanPricing);
  const amountInfo = computeSaasPlanAmount(selectedPlan, cycle, saasPlanPricing, summary.planDiscountPercent);
  const effectiveRate = Number(store?.commissionRate ?? platformAccounts.defaultCommissionRate ?? 5);
  const waivedCUP = Number(store?.commissionWaivedCUP ?? commissionStats.waivedCUP ?? 0);
  const settledCUP = Number(store?.settledCommissionCUP ?? commissionStats.settledCUP ?? 0);
  const pendingCommissionCUP = Math.max(0, commissionStats.commissionCUP - settledCUP - waivedCUP);
  const commStatus = getStoreCommissionCollectionStatus({
    store,
    pendingCUP: pendingCommissionCUP,
    oldestOrderAt: commissionStats.oldestUnpaidOrderAt,
    platformSettings: {
      defaultCommissionMaxDays: platformAccounts.defaultCommissionMaxDays,
      defaultCommissionAlertThresholdCUP: platformAccounts.defaultCommissionAlertThresholdCUP,
    },
  });

  useEffect(() => {
    if (pendingCommissionCUP > 0 && !commAmountCUP) {
      setCommAmountCUP(String(pendingCommissionCUP));
    }
  }, [pendingCommissionCUP]);

  const handleCopyValue = (val: string, label: string) => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    toast.success(`${label} copiado`);
  };

  const handleReportPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!store?.id) {
      toast.error('Guarda primero tu tienda para activar un plan.');
      return;
    }
    const cleanRef = reference.trim();
    if (cleanRef.length < 3) {
      toast.error('Escribe el número de transacción o confirmación bancaria.');
      return;
    }

    setSubmitting(true);
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/stores/${encodeURIComponent(store.id)}/subscription-report`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          planId: selectedPlan,
          cycle,
          method,
          reference: cleanRef,
          notes: notes.trim(),
        }),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload?.error || 'No se pudo registrar el comprobante');
      }

      const pendingRecord = payload.pending;
      const updatedStore: Store = payload.store;

      // Sincronizar también el reporte pendiente hacia Firestore (protegido por reglas)
      try {
        await updateDoc(doc(db, 'stores', store.id), {
          subscriptionPaymentPending: pendingRecord,
          updatedAt: Date.now(),
        });
      } catch {}

      if (updatedStore) {
        saveStoreToOfflineCache(updatedStore.id, updatedStore);
        if (updatedStore.slug && updatedStore.slug !== updatedStore.id) {
          saveStoreToOfflineCache(updatedStore.slug, updatedStore);
        }
        onStoreUpdated?.(updatedStore);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('pati_stores_changed', { detail: updatedStore }));
        }
      }

      setReference('');
      setNotes('');
      toast.success('¡Comprobante reportado! La administración verificará el pago para activar tu plan.');
    } catch (err: any) {
      toast.error(err?.message || 'Error al enviar reporte de pago');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendWhatsAppProof = () => {
    const cleanPhone = (platformAccounts.billingWhatsapp || '+5354661605').replace(/\D/g, '');
    const targetPhone = cleanPhone.startsWith('53') ? cleanPhone : `53${cleanPhone}`;
    const priceLabel =
      amountInfo.plan.primaryCurrency === 'USD'
        ? `$${amountInfo.priceUSD} USD`
        : `$${amountInfo.priceCUP.toLocaleString()} CUP`;
    const refText = reference.trim() || store?.subscriptionPaymentPending?.reference || '(Adjunto captura del pago)';

    const lines = [
      `💳 *COMPROBANTE DE PLAN SaaS — PaTí+*`,
      `━━━━━━━━━━━━━━━━━━━━━━━━`,
      `🏪 *Tienda:* ${store?.name || 'Mi Tienda'} (/${store?.slug || store?.id || ''})`,
      `📦 *Plan:* ${amountInfo.plan.name} (${cycle === 'annual' ? 'Anual' : 'Mensual'})`,
      `💵 *Monto:* ${priceLabel}`,
      `🏦 *Método:* ${method.toUpperCase()}`,
      `🧾 *# Transacción / Ref:* ${refText}`,
      notes.trim() ? `📝 *Nota:* ${notes.trim()}` : '',
      `━━━━━━━━━━━━━━━━━━━━━━━━`,
      `Solicito activación del plan en PaTí Plaza Digital. ¡Gracias!`,
    ].filter(Boolean);

    window.open(`https://wa.me/${targetPhone}?text=${encodeURIComponent(lines.join('\n'))}`, '_blank');
  };

  const handleReportCommissionPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!store?.id) {
      toast.error('Guarda primero tu tienda para reportar pagos de comisión.');
      return;
    }
    const parsedAmt = Math.round(Number(commAmountCUP));
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      toast.error('Ingresa un monto válido en CUP mayor a 0.');
      return;
    }
    const cleanRef = commReference.trim();
    if (cleanRef.length < 3) {
      toast.error('Escribe el número de transacción o referencia del pago de comisión.');
      return;
    }

    setSubmittingComm(true);
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/stores/${encodeURIComponent(store.id)}/commission-report`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          amountCUP: parsedAmt,
          method: commMethod,
          reference: cleanRef,
          notes: commNotes.trim(),
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload?.error || 'No se pudo registrar el comprobante de comisión');
      }

      const pendingRecord = payload.pending;
      const updatedStore: Store = payload.store;

      try {
        await updateDoc(doc(db, 'stores', store.id), {
          commissionPaymentPending: pendingRecord,
          updatedAt: Date.now(),
        });
      } catch {}

      if (updatedStore) {
        saveStoreToOfflineCache(updatedStore.id, updatedStore);
        if (updatedStore.slug && updatedStore.slug !== updatedStore.id) {
          saveStoreToOfflineCache(updatedStore.slug, updatedStore);
        }
        onStoreUpdated?.(updatedStore);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('pati_stores_changed', { detail: updatedStore }));
        }
      }

      setCommReference('');
      setCommNotes('');
      toast.success('¡Comprobante de comisión enviado! La administración verificará el abono.');
    } catch (err: any) {
      toast.error(err?.message || 'Error al reportar pago de comisión');
    } finally {
      setSubmittingComm(false);
    }
  };

  const handleSendCommissionWhatsAppProof = () => {
    const cleanPhone = (platformAccounts.billingWhatsapp || '+5354661605').replace(/\D/g, '');
    const targetPhone = cleanPhone.startsWith('53') ? cleanPhone : `53${cleanPhone}`;
    const amt = Math.round(Number(commAmountCUP)) || pendingCommissionCUP;
    const refText = commReference.trim() || store?.commissionPaymentPending?.reference || '(Adjunto captura del pago)';

    const lines = [
      `🧾 *COMPROBANTE DE COMISIÓN — PaTí+*`,
      `━━━━━━━━━━━━━━━━━━━━━━━━`,
      `🏪 *Tienda:* ${store?.name || 'Mi Tienda'} (/${store?.slug || store?.id || ''})`,
      `💵 *Monto Abonado:* $${amt.toLocaleString()} CUP`,
      `📊 *Saldo Pendiente Actual:* $${pendingCommissionCUP.toLocaleString()} CUP`,
      `🏦 *Método:* ${commMethod.toUpperCase()}`,
      `🧾 *# Transacción / Ref:* ${refText}`,
      commNotes.trim() ? `📝 *Nota:* ${commNotes.trim()}` : '',
      `━━━━━━━━━━━━━━━━━━━━━━━━`,
      `Solicito conciliación de comisión en PaTí Plaza Digital. ¡Gracias!`,
    ].filter(Boolean);

    window.open(`https://wa.me/${targetPhone}?text=${encodeURIComponent(lines.join('\n'))}`, '_blank');
  };

  const toneStyles: Record<string, string> = {
    emerald: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    amber: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    rose: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
    indigo: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
  };

  return (
    <Card id="suscripcion" className="rounded-3xl border-2 border-amber-500/25 shadow-sm overflow-hidden">
      <CardContent className="p-5 sm:p-7 space-y-6">
        {/* Header del Plan Actual */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
              <h2 className="text-base sm:text-lg font-black text-foreground">
                Plan SaaS, Suscripción y Conciliación de Cuenta
              </h2>
              <Badge className={`text-[10px] font-black uppercase border ${toneStyles[summary.badgeTone]}`}>
                {summary.statusLabel}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {summary.expiresAt ? (
                <>
                  Vigencia hasta <strong>{new Date(summary.expiresAt).toLocaleDateString('es-CU')}</strong>
                  {summary.daysRemaining !== null ? ` (${summary.daysRemaining} días restantes)` : ''}
                </>
              ) : (
                'Activa un plan mensual o anual vía Transfermóvil, EnZona o Zelle para operar sin límites.'
              )}
            </p>
          </div>

          <div className="inline-flex items-center p-1 rounded-2xl bg-muted border border-border self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setCycle('monthly')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all ${
                cycle === 'monthly' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground'
              }`}
            >
              Mensual
            </button>
            <button
              type="button"
              onClick={() => setCycle('annual')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1 ${
                cycle === 'annual' ? 'bg-amber-500 text-slate-950 shadow-xs' : 'text-muted-foreground'
              }`}
            >
              <span>Anual</span>
              <span className="text-[9px] font-black uppercase opacity-85">-2 meses</span>
            </button>
          </div>
        </div>

        {/* Alerta de comprobante pendiente de verificación */}
        {store?.subscriptionPaymentPending && (
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3">
            <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <div className="font-black text-amber-800 dark:text-amber-300">
                Pago reportado en espera de verificación administrativa
              </div>
              <p className="text-muted-foreground">
                Plan <strong>{store.subscriptionPaymentPending.planId.toUpperCase()}</strong> ({store.subscriptionPaymentPending.cycle === 'annual' ? 'Anual' : 'Mensual'}) · Método:{' '}
                <strong className="uppercase">{store.subscriptionPaymentPending.method}</strong> · Ref:{' '}
                <strong className="font-mono text-foreground">{store.subscriptionPaymentPending.reference}</strong>
              </p>
            </div>
          </div>
        )}

        {/* Alerta si el último comprobante fue rechazado */}
        {summary.lastRejectedEntry && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/35 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <div className="font-black text-rose-700 dark:text-rose-300">
                El último comprobante reportado fue rechazado ({new Date(summary.lastRejectedEntry.verifiedAt).toLocaleDateString('es-CU')})
              </div>
              <p className="text-muted-foreground">
                Motivo: <strong className="text-foreground">{summary.lastRejectedEntry.notes || 'No conciliado'}</strong>. Verifica tu número de transferencia y vuelve a reportarlo abajo.
              </p>
            </div>
          </div>
        )}

        {/* Banner de Facilidad / Prórroga o Descuento Otorgado al Comercio */}
        {(summary.hasActiveGrace || summary.planDiscountPercent > 0 || summary.planConcessionNote) && (
          <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <div className="font-black text-indigo-800 dark:text-indigo-300">
                Facilidades Comerciales Otorgadas por PaTí
              </div>
              <div className="text-muted-foreground space-y-0.5">
                {summary.hasActiveGrace && (
                  <p>
                    • <strong>Prórroga activa sin corte hasta el {summary.planGraceUntilDateStr}</strong> ({summary.graceDaysRemaining} día(s) restantes)
                    {summary.planGraceReason ? ` — ${summary.planGraceReason}` : ''}
                  </p>
                )}
                {summary.planDiscountPercent > 0 && (
                  <p>
                    • <strong>Tarifa preferencial: {summary.planDiscountPercent}% de descuento</strong> aplicado automáticamente en todos los planes.
                  </p>
                )}
                {summary.planConcessionNote && (
                  <p>
                    • <strong>Acuerdo:</strong> {summary.planConcessionNote}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Promoción Anticipada Plan Fundador o Estado Bono 3 Meses Pro+IA */}
        {summary.isFounderMember ? (
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 flex items-start gap-3">
            <Sparkles className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <div className="font-black text-emerald-800 dark:text-emerald-300">
                Beneficio Miembro Fundador {summary.isFounderProBonusActive ? '· Pro + IA Activo' : ''}
              </div>
              <p className="text-muted-foreground leading-relaxed">
                {summary.isFounderProBonusActive ? (
                  <>
                    Tu tienda conserva actualizaciones a <strong>tarifa de Plan Estándar</strong> y sigue funcionando con <strong>todas las herramientas Plan Pro + IA</strong> hasta el{' '}
                    <strong>{summary.founderProBonusEndsAtDateStr}</strong> ({summary.founderBonusDaysRemaining} días restantes).
                  </>
                ) : (
                  <>
                    Como comercio Fundador mantienes acceso prioritario con actualizaciones a <strong>tarifa de Plan Estándar</strong>.
                  </>
                )}
              </p>
            </div>
          </div>
        ) : (
          fundadorOffer.isAvailable && (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/35 flex items-start gap-3">
              <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <div className="font-black text-amber-800 dark:text-amber-300">
                  ¡Suscríbase antes del {fundadorOffer.endsAtDateStr} y asegure +{fundadorOffer.bonusMonths} meses Pro + IA al precio Estándar!
                </div>
                <p className="text-muted-foreground leading-relaxed">
                  Al elegir <strong>Plan Fundador</strong> ahora obtienes <strong>Pro + IA completo</strong> y, cuando finalice la oferta de lanzamiento, tu tienda continúa pagando tarifa de <strong>Plan Estándar</strong> mientras sigue operando como <strong>Plan Pro + IA por {fundadorOffer.bonusMonths} meses adicionales</strong> (hasta el {fundadorOffer.bonusEndsAtDateStr}).
                </p>
              </div>
            </div>
          )
        )}

        {/* Tarjetas de Planes Pagos */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {saasPlans.filter((p) => p.id !== 'trial').map((plan) => {
            const isFundadorCard = plan.id === 'fundador';
            const isFundadorClosed = isFundadorCard && !fundadorOffer.isAvailable;
            const isFounderEstandarRenewal =
              plan.id === 'estandar' && summary.isFounderMember && !fundadorOffer.isAvailable;
            const isSelected = selectedPlan === plan.id;
            const isCurrent = summary.planId === plan.id && summary.status === 'active';
            const discounted = computeSaasPlanAmount(plan.id as SaasPlanId, cycle, saasPlanPricing, summary.planDiscountPercent);
            const hasDiscount = summary.planDiscountPercent > 0;
            const basePriceLabel =
              plan.primaryCurrency === 'USD'
                ? `$${discounted.basePriceUSD} USD`
                : `$${discounted.basePriceCUP.toLocaleString()} CUP`;
            const priceLabel =
              plan.primaryCurrency === 'USD'
                ? `$${discounted.priceUSD} USD`
                : `$${discounted.priceCUP.toLocaleString()} CUP`;

            return (
              <button
                key={plan.id}
                type="button"
                disabled={isFundadorClosed}
                onClick={() => {
                  if (isFundadorClosed) return;
                  setSelectedPlan(plan.id as Exclude<SaasPlanId, 'trial'>);
                  if (plan.id === 'diaspora') setMethod('zelle');
                  else if (method === 'zelle') setMethod('transfermovil');
                }}
                className={`text-left p-4 rounded-2xl border-2 transition-all flex flex-col justify-between gap-3 ${
                  isFundadorClosed
                    ? 'border-border bg-muted/30 opacity-60 cursor-not-allowed'
                    : isSelected
                    ? 'border-amber-500 bg-amber-500/5 shadow-md'
                    : 'border-border bg-card hover:border-amber-500/40'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <Badge
                      className={`text-[9px] font-black uppercase ${
                        isFundadorClosed
                          ? 'bg-rose-600 text-white'
                          : isFounderEstandarRenewal
                          ? 'bg-emerald-600 text-white'
                          : isCurrent
                          ? 'bg-emerald-600 text-white'
                          : plan.highlighted
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-muted text-foreground'
                      }`}
                    >
                      {isFundadorClosed
                        ? 'Oferta Cerrada'
                        : isFounderEstandarRenewal
                        ? 'Tarifa Fundador'
                        : isCurrent
                        ? 'Plan Actual'
                        : plan.badge}
                    </Badge>
                    {isSelected && !isFundadorClosed && <CheckCircle2 className="w-4 h-4 text-amber-500 shrink-0" />}
                  </div>
                  {isFundadorCard && !isFundadorClosed && (
                    <div className="text-[10px] font-black text-amber-600 dark:text-amber-400 flex items-center gap-1">
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>Vence {fundadorOffer.endsAtDateStr} · +{fundadorOffer.bonusMonths}m Pro</span>
                    </div>
                  )}
                  {isFounderEstandarRenewal && summary.founderProBonusEndsAtDateStr && (
                    <div className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <Sparkles className="w-3 h-3 shrink-0" />
                      <span>Incluye Pro+IA hasta {summary.founderProBonusEndsAtDateStr}</span>
                    </div>
                  )}
                  <div>
                    <h3 className="font-black text-sm text-foreground">{plan.name}</h3>
                    <p className="text-[11px] text-muted-foreground">{plan.tagline}</p>
                  </div>
                  <div className="text-xl font-black text-foreground tabular-nums">
                    {hasDiscount && (
                      <span className="text-xs line-through text-muted-foreground mr-1.5 font-bold">
                        {basePriceLabel}
                      </span>
                    )}
                    {priceLabel}{' '}
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      /{cycle === 'annual' ? 'año' : 'mes'}
                    </span>
                    {hasDiscount && (
                      <Badge className="ml-1.5 bg-indigo-600 text-white text-[9px] font-black">
                        -{summary.planDiscountPercent}%
                      </Badge>
                    )}
                  </div>
                </div>
                <ul className="space-y-1.5 text-[11px] text-muted-foreground">
                  {plan.features.slice(0, 3).map((feat, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </button>
            );
          })}
        </div>

        {/* Datos de Pago + Reporte de Comprobante */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
          <div className="lg:col-span-5 p-4 rounded-2xl bg-muted/40 border border-border space-y-3">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-foreground">
              <CreditCard className="w-4 h-4 text-emerald-600" />
              Cuentas Oficiales de PaTí
            </div>
            <p className="text-[11px] text-muted-foreground">
              Realiza la transferencia del monto del plan y luego registra aquí el número de operación:
            </p>
            <div className="space-y-2 text-xs">
              {platformAccounts.transferCard && (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-background border border-border">
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold text-muted-foreground block">Tarjeta Transfermóvil CUP</span>
                    <span className="font-mono font-black text-foreground truncate block">
                      {platformAccounts.transferCard}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 shrink-0"
                    onClick={() => handleCopyValue(platformAccounts.transferCard, 'Tarjeta CUP')}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </Button>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-background border border-border">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold text-muted-foreground block">Teléfono / Confirmación Transfermóvil</span>
                  <span className="font-mono font-black text-foreground truncate block">
                    {platformAccounts.transferPhone || '+53 5466-1605'}
                  </span>
                </div>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 shrink-0"
                  onClick={() => handleCopyValue(platformAccounts.transferPhone || '+53 5466-1605', 'Teléfono')}
                >
                  <Copy className="w-3.5 h-3.5" />
                </Button>
              </div>
              {platformAccounts.enzonaAccount && (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-background border border-border">
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold text-muted-foreground block">Cuenta EnZona</span>
                    <span className="font-mono font-black text-foreground truncate block">
                      {platformAccounts.enzonaAccount}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 shrink-0"
                    onClick={() => handleCopyValue(platformAccounts.enzonaAccount, 'EnZona')}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </Button>
                </div>
              )}
              {platformAccounts.zelleAccount && (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-background border border-border">
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold text-muted-foreground block">Zelle (Diáspora USD)</span>
                    <span className="font-mono font-black text-foreground truncate block">
                      {platformAccounts.zelleAccount}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 shrink-0"
                    onClick={() => handleCopyValue(platformAccounts.zelleAccount, 'Zelle')}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </Button>
                </div>
              )}
              {!platformAccounts.transferCard && !platformAccounts.enzonaAccount && !platformAccounts.zelleAccount && (
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>Solicita los datos exactos de tarjeta por WhatsApp o reporta tu comprobante abajo.</span>
                </div>
              )}
            </div>
          </div>

          <form onSubmit={handleReportPayment} className="lg:col-span-7 p-4 rounded-2xl bg-muted/40 border border-border space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
                <Receipt className="w-4 h-4 text-amber-500" />
                Reportar Pago de {amountInfo.plan.name}
              </span>
              <span className="text-xs font-black text-emerald-600 dark:text-emerald-400">
                {amountInfo.plan.primaryCurrency === 'USD'
                  ? `$${amountInfo.priceUSD} USD`
                  : `$${amountInfo.priceCUP.toLocaleString()} CUP`}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-bold text-muted-foreground block">Método de Pago</label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as StoreSubscriptionPaymentMethod)}
                  className="w-full mt-1 h-9 rounded-xl bg-background border border-border px-2.5 text-xs font-bold text-foreground"
                >
                  <option value="transfermovil">Transfermóvil (CUP)</option>
                  <option value="enzona">EnZona (CUP)</option>
                  <option value="zelle">Zelle (USD Diáspora)</option>
                  <option value="cash">Efectivo / Liquidación Directa</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-muted-foreground block">
                  # de Transacción o Confirmación *
                </label>
                <Input
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="Ej: TM-8924103 o Zelle #AB12"
                  className="mt-1 h-9 rounded-xl text-xs font-mono font-bold"
                  required
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-muted-foreground block">Nota adicional (Opcional)</label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej: Pagado desde tarjeta acabada en 4412"
                className="mt-1 h-9 rounded-xl text-xs"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <Button
                type="submit"
                disabled={submitting}
                className="flex-1 h-10 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs gap-1.5"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{submitting ? 'Registrando...' : 'Reportar Pago en Plataforma'}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleSendWhatsAppProof}
                className="h-10 rounded-xl border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 font-bold text-xs gap-1.5"
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span>Enviar por WhatsApp</span>
              </Button>
            </div>
          </form>
        </div>

        {/* Historial reciente de Plan SaaS y Facilidades */}
        {Array.isArray(store?.subscriptionHistory) && store.subscriptionHistory.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-muted/30 border border-border/80 space-y-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-muted-foreground block">
              Últimos Movimientos de Suscripción
            </span>
            <div className="space-y-1.5">
              {store.subscriptionHistory.slice(0, 4).map((h) => (
                <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 text-[11px] py-1 border-b border-border/40 last:border-b-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <Badge
                      variant="outline"
                      className={`text-[9px] font-black uppercase ${
                        h.action === 'approved' || h.action === 'assigned'
                          ? 'border-emerald-500/40 text-emerald-600'
                          : h.action === 'rejected'
                          ? 'border-rose-500/40 text-rose-600'
                          : 'border-indigo-500/40 text-indigo-600'
                      }`}
                    >
                      {h.action === 'approved'
                        ? 'Aprobado'
                        : h.action === 'assigned'
                        ? 'Asignado'
                        : h.action === 'rejected'
                        ? 'Rechazado'
                        : 'Facilidad'}
                    </Badge>
                    <span className="font-bold text-foreground truncate">
                      {h.planId.toUpperCase()} {h.reference ? `· Ref ${h.reference}` : ''}
                    </span>
                    {h.notes && <span className="text-muted-foreground truncate">— {h.notes}</span>}
                  </div>
                  <span className="text-[10px] text-muted-foreground shrink-0">
                    {new Date(h.verifiedAt).toLocaleDateString('es-CU')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Conciliación Transparente y Pago de Comisiones por Pedidos */}
        <div id="comisiones" className="p-4 rounded-2xl bg-card border border-border space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
              <DollarSign className="w-4 h-4 text-emerald-600" />
              Conciliación y Pago de Comisiones ({effectiveRate}%)
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                variant="outline"
                className={`text-[10px] font-bold ${
                  commStatus.badgeTone === 'rose'
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                    : commStatus.badgeTone === 'amber'
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    : commStatus.badgeTone === 'indigo'
                    ? 'border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                    : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {commStatus.statusLabel}
              </Badge>
              <Badge variant="outline" className="text-[10px] font-bold">
                {commissionStats.ordersCount} pedidos contabilizados
              </Badge>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground px-3 py-2 rounded-xl bg-muted/40 border border-border/60">
            <span>
              Plazo de liquidación desde último pago:{' '}
              <strong className="text-foreground">
                {commStatus.daysSinceLastSettlement} / {commStatus.effectiveMaxDays} días máx.
              </strong>
              {commStatus.isCustomMaxDays ? ' (asignado a tu tienda)' : ''}
            </span>
            <span>
              Umbral de cobro:{' '}
              <strong className="text-foreground">
                {commStatus.effectiveThresholdCUP > 0
                  ? `$${commStatus.effectiveThresholdCUP.toLocaleString()} CUP`
                  : 'Según plazo en días'}
              </strong>
            </span>
          </div>

          {commStatus.isCollectionDue && !store?.commissionPaymentPending && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-black text-rose-700 dark:text-rose-300 block">
                  {commStatus.isDaysExceeded
                    ? `Superaste el plazo de ${commStatus.effectiveMaxDays} días desde tu último pago de comisiones`
                    : `Alcanzaste el monto umbral de $${commStatus.effectiveThresholdCUP.toLocaleString()} CUP`}
                </span>
                <span className="text-muted-foreground">
                  Liquida o realiza un abono de tus <strong className="text-foreground">${pendingCommissionCUP.toLocaleString()} CUP</strong> pendientes en el formulario de abajo para mantener tu cuenta al día.
                </span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-muted/40">
              <span className="text-[10px] text-muted-foreground block">Ventas Registradas</span>
              <span className="font-black text-foreground tabular-nums">
                ${commissionStats.totalSalesCUP.toLocaleString()} CUP
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-muted/40">
              <span className="text-[10px] text-muted-foreground block">Comisión Calculada</span>
              <span className="font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                ${commissionStats.commissionCUP.toLocaleString()} CUP
              </span>
            </div>
            {waivedCUP > 0 && (
              <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20">
                <span className="text-[10px] text-indigo-700 dark:text-indigo-300 block">Bonificado / Condonado</span>
                <span className="font-black text-indigo-700 dark:text-indigo-300 tabular-nums">
                  -${waivedCUP.toLocaleString()} CUP
                </span>
              </div>
            )}
            <div className="p-2.5 rounded-xl bg-muted/40">
              <span className="text-[10px] text-muted-foreground block">Ya Liquidado</span>
              <span className="font-black text-foreground tabular-nums">
                ${settledCUP.toLocaleString()} CUP
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-muted/40">
              <span className="text-[10px] text-muted-foreground block">Saldo Pendiente</span>
              <span
                className={`font-black tabular-nums ${
                  pendingCommissionCUP > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600'
                }`}
              >
                ${pendingCommissionCUP.toLocaleString()} CUP
              </span>
            </div>
          </div>

          {/* Facilidades / Prórroga de Comisiones */}
          {(typeof store?.commissionGraceUntil === 'number' && store.commissionGraceUntil > Date.now()) || store?.commissionAgreementNote ? (
            <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/25 text-xs flex items-start gap-2">
              <Clock className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-black text-indigo-800 dark:text-indigo-300 block">
                  Acuerdo / Plazo de Liquidación de Comisiones
                </span>
                {typeof store?.commissionGraceUntil === 'number' && store.commissionGraceUntil > Date.now() && (
                  <p className="text-muted-foreground">
                    Plazo vigente hasta el <strong className="text-foreground">{new Date(store.commissionGraceUntil).toLocaleDateString('es-CU')}</strong>.
                  </p>
                )}
                {store?.commissionAgreementNote && (
                  <p className="text-muted-foreground">{store.commissionAgreementNote}</p>
                )}
              </div>
            </div>
          ) : null}

          {/* Comprobante de comisión en espera o rechazado */}
          {store?.commissionPaymentPending ? (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs flex items-start gap-2">
              <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-black text-amber-800 dark:text-amber-300 block">
                  Pago de comisión reportado en verificación: ${Number(store.commissionPaymentPending.amountCUP || 0).toLocaleString()} CUP
                </span>
                <span className="text-muted-foreground">
                  Método: <strong className="uppercase">{store.commissionPaymentPending.method}</strong> · Ref:{' '}
                  <strong className="font-mono text-foreground">{store.commissionPaymentPending.reference}</strong>
                </span>
              </div>
            </div>
          ) : Array.isArray(store?.commissionHistory) && store.commissionHistory[0]?.action === 'rejected' ? (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-black text-rose-700 dark:text-rose-300 block">
                  Último comprobante de comisión rechazado
                </span>
                <span className="text-muted-foreground">
                  {store.commissionHistory[0].notes || 'No conciliado'}. Puedes reportar un nuevo comprobante abajo.
                </span>
              </div>
            </div>
          ) : null}

          {/* Formulario para Reportar Abono / Liquidación de Comisiones */}
          <form onSubmit={handleReportCommissionPayment} className="p-3.5 rounded-2xl bg-muted/40 border border-border space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
                <Receipt className="w-4 h-4 text-emerald-600" />
                Reportar Pago o Abono de Comisión
              </span>
              {pendingCommissionCUP > 0 && (
                <button
                  type="button"
                  onClick={() => setCommAmountCUP(String(pendingCommissionCUP))}
                  className="text-[11px] font-black text-emerald-600 hover:underline"
                >
                  Usar saldo total (${pendingCommissionCUP.toLocaleString()} CUP)
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="text-[11px] font-bold text-muted-foreground block">Monto Abonado (CUP) *</label>
                <Input
                  type="number"
                  min={1}
                  required
                  value={commAmountCUP}
                  onChange={(e) => setCommAmountCUP(e.target.value)}
                  placeholder="Ej: 1500"
                  className="mt-1 h-9 rounded-xl text-xs font-black tabular-nums"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-muted-foreground block">Método</label>
                <select
                  value={commMethod}
                  onChange={(e) => setCommMethod(e.target.value as StoreSubscriptionPaymentMethod)}
                  className="w-full mt-1 h-9 rounded-xl bg-background border border-border px-2.5 text-xs font-bold text-foreground"
                >
                  <option value="transfermovil">Transfermóvil (CUP)</option>
                  <option value="enzona">EnZona (CUP)</option>
                  <option value="zelle">Zelle</option>
                  <option value="cash">Efectivo / Liquidación Directa</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-muted-foreground block"># Transacción / Ref *</label>
                <Input
                  value={commReference}
                  onChange={(e) => setCommReference(e.target.value)}
                  placeholder="Ej: TM-510293"
                  className="mt-1 h-9 rounded-xl text-xs font-mono font-bold"
                  required
                />
              </div>
            </div>

            <div>
              <Input
                value={commNotes}
                onChange={(e) => setCommNotes(e.target.value)}
                placeholder="Nota o acuerdo de abono (Opcional: Ej. Abono quincenal 1 de 2)"
                className="h-9 rounded-xl text-xs"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <Button
                type="submit"
                disabled={submittingComm}
                className="flex-1 h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{submittingComm ? 'Registrando...' : 'Reportar Pago de Comisión'}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleSendCommissionWhatsAppProof}
                className="h-9 rounded-xl border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 font-bold text-xs gap-1.5"
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span>Enviar Comprobante WhatsApp</span>
              </Button>
            </div>
          </form>

          {/* Historial de Comisiones */}
          {Array.isArray(store?.commissionHistory) && store.commissionHistory.length > 0 && (
            <div className="pt-2 border-t border-border/60 space-y-1.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground block">
                Historial de Liquidaciones y Facilidades
              </span>
              {store.commissionHistory.slice(0, 5).map((ch) => (
                <div key={ch.id} className="flex flex-wrap items-center justify-between gap-2 text-[11px] py-1 border-b border-border/40 last:border-b-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <Badge
                      variant="outline"
                      className={`text-[9px] font-black uppercase ${
                        ch.action === 'approved' || ch.action === 'settled'
                          ? 'border-emerald-500/40 text-emerald-600'
                          : ch.action === 'rejected'
                          ? 'border-rose-500/40 text-rose-600'
                          : 'border-indigo-500/40 text-indigo-600'
                      }`}
                    >
                      {ch.action === 'approved'
                        ? 'Aprobado'
                        : ch.action === 'settled'
                        ? 'Liquidado'
                        : ch.action === 'waived'
                        ? 'Condonado'
                        : ch.action === 'rejected'
                        ? 'Rechazado'
                        : 'Facilidad'}
                    </Badge>
                    {typeof ch.amountCUP === 'number' && ch.amountCUP > 0 && (
                      <span className="font-black text-foreground tabular-nums">
                        ${ch.amountCUP.toLocaleString()} CUP
                      </span>
                    )}
                    {ch.reference && <span className="font-mono text-muted-foreground">Ref: {ch.reference}</span>}
                    {ch.notes && <span className="text-muted-foreground truncate">— {ch.notes}</span>}
                  </div>
                  <span className="text-[10px] text-muted-foreground shrink-0">
                    {new Date(ch.recordedAt).toLocaleDateString('es-CU')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
