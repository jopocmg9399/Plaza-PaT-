import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { SaasPlanPricingOverrides, Store } from '../../types';
import {
  SaasFeatureKey,
  getEffectiveStorePlanSummary,
  getFundadorOfferStatus,
  getPlanFeatureAccess,
  getSaasPlanById,
} from '../../utils/saasPlans';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Check, Clock, Lock, MessageSquare, Sparkles, ArrowRight } from 'lucide-react';

interface PlanFeatureGateProps {
  store: Partial<Store> | null | undefined;
  featureKey: SaasFeatureKey;
  moduleTitle: string;
  isAdminBypass?: boolean;
  children: React.ReactNode;
}

export default function PlanFeatureGate({
  store,
  featureKey,
  moduleTitle,
  isAdminBypass = false,
  children,
}: PlanFeatureGateProps) {
  const navigate = useNavigate();
  const [pricingOverrides, setPricingOverrides] = useState<SaasPlanPricingOverrides | null>(null);
  const [supportPhone, setSupportPhone] = useState('+53 5466-1605');

  const access = getPlanFeatureAccess(store, featureKey, isAdminBypass, pricingOverrides);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/platform-settings');
        if (res.ok) {
          const data = await res.json();
          if (active && data) {
            if (data.saasPlanPricing) setPricingOverrides(data.saasPlanPricing);
            if (data.platformBillingWhatsapp || data.supportWhatsapp) {
              setSupportPhone(data.platformBillingWhatsapp || data.supportWhatsapp);
            }
          }
        }
      } catch {}
      try {
        const snap = await getDoc(doc(db, 'platform_settings', 'global'));
        if (snap.exists() && active) {
          const d = snap.data() as any;
          if (d?.saasPlanPricing) setPricingOverrides(d.saasPlanPricing);
          if (d?.platformBillingWhatsapp || d?.supportWhatsapp) {
            setSupportPhone(d.platformBillingWhatsapp || d.supportWhatsapp);
          }
        }
      } catch {}
    })();
    return () => {
      active = false;
    };
  }, [access.allowed]);

  if (access.allowed) {
    return <>{children}</>;
  }

  const currentSummary = getEffectiveStorePlanSummary(store, pricingOverrides);
  const requiredPlan = getSaasPlanById(access.requiredPlanId, pricingOverrides);
  const fundadorPlan = getSaasPlanById('fundador', pricingOverrides);
  const estandarPlan = getSaasPlanById('estandar', pricingOverrides);
  const fundadorOffer = getFundadorOfferStatus(pricingOverrides);
  const priceDisplay =
    requiredPlan.primaryCurrency === 'USD'
      ? `$${requiredPlan.monthlyPriceUSD} USD/mes`
      : `$${requiredPlan.monthlyPriceCUP.toLocaleString()} CUP/mes`;

  const cleanPhone = supportPhone.replace(/\D/g, '');
  const targetPhone = cleanPhone.startsWith('53') ? cleanPhone : `53${cleanPhone}`;
  const waText = encodeURIComponent(
    `Hola PaTí, quiero activar el ${requiredPlan.name} (${priceDisplay}) para mi tienda "${
      store?.name || 'Mi Negocio'
    }" y desbloquear "${moduleTitle}".`
  );

  return (
    <div className="max-w-3xl mx-auto py-8 px-2 sm:px-4">
      <Card className="rounded-3xl border-2 border-amber-500/35 bg-card shadow-xl overflow-hidden">
        <CardContent className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-5">
            <div className="flex items-start gap-3.5">
              <div className="h-12 w-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-600 flex items-center justify-center shrink-0">
                <Lock className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className="bg-amber-500 text-slate-950 font-black text-[10px] uppercase">
                    Requiere {requiredPlan.name}
                  </Badge>
                  <Badge variant="outline" className="text-[10px] font-bold">
                    Plan Actual: {currentSummary.statusLabel}
                  </Badge>
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-foreground tracking-tight">
                  {moduleTitle}
                </h2>
              </div>
            </div>

            <div className="text-left sm:text-right shrink-0">
              <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground block">
                Desde
              </span>
              <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                {priceDisplay}
              </span>
            </div>
          </div>

          <p className="text-sm text-muted-foreground leading-relaxed">{access.reason}</p>

          {fundadorOffer.isAvailable && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/35 flex items-start gap-2.5 text-xs">
              <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-black text-amber-800 dark:text-amber-300">
                  Oferta Fundador hasta {fundadorOffer.endsAtDateStr} ({fundadorOffer.daysRemaining} días) · Bono +{fundadorOffer.bonusMonths} meses Pro+IA
                </div>
                <p className="text-muted-foreground">
                  Activa hoy el <strong>Plan Fundador por ${fundadorPlan.monthlyPriceCUP.toLocaleString()} CUP/mes</strong>: disfrutas <strong>Plan Pro + IA</strong> de inmediato y, al cerrar la oferta, tu tienda renueva con tarifa de <strong>Plan Estándar (${estandarPlan.monthlyPriceCUP.toLocaleString()} CUP/mes)</strong> manteniendo funciones Pro + IA por <strong>{fundadorOffer.bonusMonths} meses adicionales</strong> (hasta {fundadorOffer.bonusEndsAtDateStr}).
                </p>
              </div>
            </div>
          )}

          <div className="p-4 rounded-2xl bg-muted/40 border border-border space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-foreground">
              <Sparkles className="w-4 h-4 text-amber-500" />
              Lo que desbloqueas con {requiredPlan.name}:
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-muted-foreground">
              {requiredPlan.features.map((feat, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <Button
              type="button"
              onClick={() => navigate('/Dashboard/settings#suscripcion')}
              className="flex-1 h-11 rounded-2xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs uppercase tracking-wider gap-2 shadow-lg shadow-amber-500/20"
            >
              <span>Actualizar / Reportar Pago</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => window.open(`https://wa.me/${targetPhone}?text=${waText}`, '_blank')}
              className="h-11 px-5 rounded-2xl border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 font-bold text-xs gap-2"
            >
              <MessageSquare className="w-4 h-4" />
              <span>Activar por WhatsApp</span>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
