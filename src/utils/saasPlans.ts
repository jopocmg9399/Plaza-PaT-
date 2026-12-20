import { PlatformSettings, SaasPlanPricingOverrides, Store } from '../types';

export type SaasPlanId = 'trial' | 'fundador' | 'estandar' | 'pro' | 'diaspora';
export type SaasBillingCycle = 'monthly' | 'annual';
export type SaasPaymentMethod = 'transfermovil' | 'enzona' | 'zelle' | 'cash';

export type SaasFeatureKey =
  | 'core_store'
  | 'promotions'
  | 'product_creation'
  | 'wholesale_packaging'
  | 'protected_pricing'
  | 'finance_reports'
  | 'daily_closing'
  | 'thermal_printing'
  | 'inventory_control'
  | 'lots_consignment'
  | 'affiliates_network'
  | 'gps_dispatch'
  | 'ai_assistant';

export const DEFAULT_COMMISSION_MAX_DAYS = 10;
export const DEFAULT_COMMISSION_ALERT_THRESHOLD_CUP = 1000;

export interface SaasPlanDefinition {
  id: SaasPlanId;
  name: string;
  tagline: string;
  monthlyPriceCUP: number;
  annualPriceCUP: number;
  monthlyPriceUSD: number;
  annualPriceUSD: number;
  primaryCurrency: 'CUP' | 'USD';
  badge: string;
  highlighted?: boolean;
  isLimitedOffer?: boolean;
  isPermanent?: boolean;
  features: string[];
}

export const DEFAULT_FUNDADOR_OFFER_ENDS_AT = new Date('2027-01-31T23:59:59-05:00').getTime();
export const DEFAULT_FUNDADOR_BONUS_MONTHS = 3;

export function addCalendarMonths(baseTimestamp: number, months: number): number {
  const safeMonths = Math.max(0, Math.round(months));
  const d = new Date(baseTimestamp);
  d.setMonth(d.getMonth() + safeMonths);
  return d.getTime();
}

export const DEFAULT_SAAS_PLAN_PRICING: Required<{
  fundador: {
    monthlyPriceCUP: number;
    annualPriceCUP: number;
    offerEnabled: boolean;
    offerEndsAt: number;
    bonusMonths: number;
  };
  estandar: { monthlyPriceCUP: number; annualPriceCUP: number };
  pro: { monthlyPriceCUP: number; annualPriceCUP: number };
  diaspora: { monthlyPriceUSD: number; annualPriceUSD: number };
}> = {
  fundador: {
    monthlyPriceCUP: 1900,
    annualPriceCUP: 19000,
    offerEnabled: true,
    offerEndsAt: DEFAULT_FUNDADOR_OFFER_ENDS_AT,
    bonusMonths: DEFAULT_FUNDADOR_BONUS_MONTHS,
  },
  estandar: { monthlyPriceCUP: 2500, annualPriceCUP: 25000 },
  pro: { monthlyPriceCUP: 4500, annualPriceCUP: 45000 },
  diaspora: { monthlyPriceUSD: 9, annualPriceUSD: 90 },
};

export const SAAS_PLANS: SaasPlanDefinition[] = [
  {
    id: 'trial',
    name: 'Prueba Gratis',
    tagline: '14 días para validar tu catálogo',
    monthlyPriceCUP: 0,
    annualPriceCUP: 0,
    monthlyPriceUSD: 0,
    annualPriceUSD: 0,
    primaryCurrency: 'CUP',
    badge: 'Sin Tarjeta',
    isPermanent: true,
    features: [
      'Hasta 3 tiendas de prueba con productos demo',
      'Enlace directo listo para compartir por WhatsApp',
      'Carrito inteligente con cálculo automático en CUP/MLC/USD',
      'Modo Ahorro de Datos y catálogo visible sin internet',
    ],
  },
  {
    id: 'fundador',
    name: 'Plan Fundador',
    tagline: 'Oferta limitada: Pro + IA hoy y +3 meses extra al cerrar',
    monthlyPriceCUP: DEFAULT_SAAS_PLAN_PRICING.fundador.monthlyPriceCUP,
    annualPriceCUP: DEFAULT_SAAS_PLAN_PRICING.fundador.annualPriceCUP,
    monthlyPriceUSD: 0,
    annualPriceUSD: 0,
    primaryCurrency: 'CUP',
    badge: 'Oferta Pro + 3m Extra',
    highlighted: true,
    isLimitedOffer: true,
    features: [
      'Incluye TODAS las funciones Pro + IA desde el primer día',
      'Al terminar la oferta: mantienes pago como Plan Estándar y sigues como Pro + IA por 3 meses adicionales',
      'Margen Protegido, Inventario, Cierre Diario y Tickets 58/80mm',
      'Lotes/consignación, red de afiliados, despacho GPS y Asistente IA',
      'Precio fundador exclusivo en CUP (Transfermóvil o EnZona)',
    ],
  },
  {
    id: 'estandar',
    name: 'Plan Estándar',
    tagline: 'Operación comercial diaria permanente',
    monthlyPriceCUP: DEFAULT_SAAS_PLAN_PRICING.estandar.monthlyPriceCUP,
    annualPriceCUP: DEFAULT_SAAS_PLAN_PRICING.estandar.annualPriceCUP,
    monthlyPriceUSD: 0,
    annualPriceUSD: 0,
    primaryCurrency: 'CUP',
    badge: 'Permanente Cuba',
    isPermanent: true,
    features: [
      'Catálogo ilimitado con precios por escala y empaques (cajas/sacos)',
      'Motor de Margen Protegido (piso y precio tope anti-pérdida)',
      'Control de inventario, alertas de stock bajo, finanzas y cierre diario',
      'Tickets térmicos Bluetooth/USB 58mm/80mm y facturas PDF',
      'Pago exclusivo en CUP vía Transfermóvil o EnZona',
    ],
  },
  {
    id: 'pro',
    name: 'Plan Pro + IA',
    tagline: 'Mayoristas, distribución y agentes IA',
    monthlyPriceCUP: DEFAULT_SAAS_PLAN_PRICING.pro.monthlyPriceCUP,
    annualPriceCUP: DEFAULT_SAAS_PLAN_PRICING.pro.annualPriceCUP,
    monthlyPriceUSD: 0,
    annualPriceUSD: 0,
    primaryCurrency: 'CUP',
    badge: 'Máximo Control',
    isPermanent: true,
    features: [
      'Todo lo incluido en el Plan Estándar',
      'Lotes de inventario, fletes prorrateados y consignación',
      'Red de afiliados/vendedores y despacho con GPS por km',
      'Asistente IA de precios mayoristas, combos y marketing',
      'Indexación automática para asistentes IA (UCP / MCP / JSON-LD)',
    ],
  },
  {
    id: 'diaspora',
    name: 'Plan Diáspora',
    tagline: 'Tarifa internacional desde el exterior (Pro + IA)',
    monthlyPriceCUP: 0,
    annualPriceCUP: 0,
    monthlyPriceUSD: DEFAULT_SAAS_PLAN_PRICING.diaspora.monthlyPriceUSD,
    annualPriceUSD: DEFAULT_SAAS_PLAN_PRICING.diaspora.annualPriceUSD,
    primaryCurrency: 'USD',
    badge: 'Tarifa Internacional · Zelle',
    isPermanent: true,
    features: [
      'Tarifa internacional exclusiva para activar o patrocinar desde el exterior vía Zelle',
      'Todas las capacidades Pro + IA para tu negocio en Cuba',
      'Supervisión remota de inventario, cierre de caja y márgenes',
      'Soporte prioritario directo para tu equipo administrador en Cuba',
    ],
  },
];

function sanitizePositivePrice(raw: unknown, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
}

function sanitizeOfferTimestamp(raw: unknown, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : fallback;
}

function sanitizeBonusMonths(raw: unknown, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 24 ? Math.round(n) : fallback;
}

export function normalizeSaasPlanPricingOverrides(
  overrides?: SaasPlanPricingOverrides | null
): Required<{
  fundador: {
    monthlyPriceCUP: number;
    annualPriceCUP: number;
    offerEnabled: boolean;
    offerEndsAt: number;
    bonusMonths: number;
  };
  estandar: { monthlyPriceCUP: number; annualPriceCUP: number };
  pro: { monthlyPriceCUP: number; annualPriceCUP: number };
  diaspora: { monthlyPriceUSD: number; annualPriceUSD: number };
}> {
  return {
    fundador: {
      monthlyPriceCUP: sanitizePositivePrice(
        overrides?.fundador?.monthlyPriceCUP,
        DEFAULT_SAAS_PLAN_PRICING.fundador.monthlyPriceCUP
      ),
      annualPriceCUP: sanitizePositivePrice(
        overrides?.fundador?.annualPriceCUP,
        DEFAULT_SAAS_PLAN_PRICING.fundador.annualPriceCUP
      ),
      offerEnabled: overrides?.fundador?.offerEnabled !== false,
      offerEndsAt: sanitizeOfferTimestamp(
        overrides?.fundador?.offerEndsAt,
        DEFAULT_SAAS_PLAN_PRICING.fundador.offerEndsAt
      ),
      bonusMonths: sanitizeBonusMonths(
        overrides?.fundador?.bonusMonths,
        DEFAULT_SAAS_PLAN_PRICING.fundador.bonusMonths
      ),
    },
    estandar: {
      monthlyPriceCUP: sanitizePositivePrice(
        overrides?.estandar?.monthlyPriceCUP,
        DEFAULT_SAAS_PLAN_PRICING.estandar.monthlyPriceCUP
      ),
      annualPriceCUP: sanitizePositivePrice(
        overrides?.estandar?.annualPriceCUP,
        DEFAULT_SAAS_PLAN_PRICING.estandar.annualPriceCUP
      ),
    },
    pro: {
      monthlyPriceCUP: sanitizePositivePrice(
        overrides?.pro?.monthlyPriceCUP,
        DEFAULT_SAAS_PLAN_PRICING.pro.monthlyPriceCUP
      ),
      annualPriceCUP: sanitizePositivePrice(
        overrides?.pro?.annualPriceCUP,
        DEFAULT_SAAS_PLAN_PRICING.pro.annualPriceCUP
      ),
    },
    diaspora: {
      monthlyPriceUSD: sanitizePositivePrice(
        overrides?.diaspora?.monthlyPriceUSD,
        DEFAULT_SAAS_PLAN_PRICING.diaspora.monthlyPriceUSD
      ),
      annualPriceUSD: sanitizePositivePrice(
        overrides?.diaspora?.annualPriceUSD,
        DEFAULT_SAAS_PLAN_PRICING.diaspora.annualPriceUSD
      ),
    },
  };
}

export function getFundadorOfferStatus(overrides?: SaasPlanPricingOverrides | null) {
  const norm = normalizeSaasPlanPricingOverrides(overrides);
  const now = Date.now();
  const offerEnabled = norm.fundador.offerEnabled !== false;
  const endsAt = norm.fundador.offerEndsAt || DEFAULT_FUNDADOR_OFFER_ENDS_AT;
  const bonusMonths = norm.fundador.bonusMonths ?? DEFAULT_FUNDADOR_BONUS_MONTHS;
  const bonusEndsAt = addCalendarMonths(endsAt, bonusMonths);
  const isExpired = !offerEnabled || endsAt <= now;
  const daysRemaining = isExpired
    ? 0
    : Math.max(0, Math.ceil((endsAt - now) / (1000 * 60 * 60 * 24)));

  return {
    offerEnabled,
    endsAt,
    bonusMonths,
    bonusEndsAt,
    isExpired,
    isAvailable: !isExpired,
    daysRemaining,
    endsAtDateStr: new Date(endsAt).toLocaleDateString('es-CU'),
    bonusEndsAtDateStr: new Date(bonusEndsAt).toLocaleDateString('es-CU'),
  };
}

export function isStoreFounderMember(store?: Partial<Store> | null): boolean {
  if (!store) return false;
  if (store.founderLegacy) return true;
  if (store.subscriptionPlan === 'fundador') return true;
  if (
    Array.isArray(store.subscriptionHistory) &&
    store.subscriptionHistory.some(
      (entry) => entry?.planId === 'fundador' && (entry.action === 'approved' || entry.action === 'assigned')
    )
  ) {
    return true;
  }
  return false;
}

export function getSaasPlans(overrides?: SaasPlanPricingOverrides | null): SaasPlanDefinition[] {
  const norm = normalizeSaasPlanPricingOverrides(overrides);
  const bonusMonths = norm.fundador.bonusMonths;
  return SAAS_PLANS.map((plan) => {
    if (plan.id === 'fundador') {
      return {
        ...plan,
        tagline: `Oferta límite: Pro + IA hoy y +${bonusMonths} meses extra al cerrar`,
        badge: `Oferta Pro + ${bonusMonths}m`,
        monthlyPriceCUP: norm.fundador.monthlyPriceCUP,
        annualPriceCUP: norm.fundador.annualPriceCUP,
        features: [
          'Incluye TODAS las funciones Pro + IA desde el primer día',
          `Al terminar la oferta: mantienes pago como Plan Estándar y sigues como Pro + IA por ${bonusMonths} meses adicionales`,
          'Margen Protegido, Inventario, Cierre Diario y Tickets 58/80mm',
          'Lotes/consignación, red de afiliados, despacho GPS y Asistente IA',
          'Precio fundador preferencial en CUP (Transfermóvil o EnZona)',
        ],
      };
    }
    if (plan.id === 'estandar') {
      return {
        ...plan,
        monthlyPriceCUP: norm.estandar.monthlyPriceCUP,
        annualPriceCUP: norm.estandar.annualPriceCUP,
      };
    }
    if (plan.id === 'pro') {
      return {
        ...plan,
        monthlyPriceCUP: norm.pro.monthlyPriceCUP,
        annualPriceCUP: norm.pro.annualPriceCUP,
      };
    }
    if (plan.id === 'diaspora') {
      return {
        ...plan,
        monthlyPriceCUP: 0,
        annualPriceCUP: 0,
        monthlyPriceUSD: norm.diaspora.monthlyPriceUSD,
        annualPriceUSD: norm.diaspora.annualPriceUSD,
      };
    }
    return plan;
  });
}

export function getSaasPlanById(
  planId?: string | null,
  overrides?: SaasPlanPricingOverrides | null
): SaasPlanDefinition {
  const list = getSaasPlans(overrides);
  return list.find((p) => p.id === planId) || list[0];
}

export function computeSaasPlanAmount(
  planId: SaasPlanId,
  cycle: SaasBillingCycle,
  overrides?: SaasPlanPricingOverrides | null,
  discountPercent?: number | null
) {
  const plan = getSaasPlanById(planId, overrides);
  const rawDiscount = Number(discountPercent ?? 0);
  const safeDiscount = Number.isFinite(rawDiscount)
    ? Math.max(0, Math.min(100, Math.round(rawDiscount)))
    : 0;
  const factor = (100 - safeDiscount) / 100;

  const basePriceCUP =
    plan.primaryCurrency === 'CUP'
      ? cycle === 'annual'
        ? plan.annualPriceCUP
        : plan.monthlyPriceCUP
      : 0;
  const basePriceUSD =
    plan.primaryCurrency === 'USD'
      ? cycle === 'annual'
        ? plan.annualPriceUSD
        : plan.monthlyPriceUSD
      : 0;

  const priceCUP = Math.max(0, Math.round(basePriceCUP * factor));
  const priceUSD = Math.max(0, Math.round(basePriceUSD * factor * 100) / 100);

  return {
    plan,
    basePriceCUP,
    basePriceUSD,
    discountPercent: safeDiscount,
    priceCUP,
    priceUSD,
    durationDays: cycle === 'annual' ? 365 : 30,
  };
}

export function getEffectiveStorePlanSummary(
  store?: Partial<Store> | null,
  overrides?: SaasPlanPricingOverrides | null
) {
  const now = Date.now();
  const planId: SaasPlanId =
    (store?.subscriptionPlan as SaasPlanId) || (store?.isTrial ? 'trial' : 'trial');
  const plan = getSaasPlanById(planId, overrides);
  const fundadorOffer = getFundadorOfferStatus(overrides);
  const hasPendingPayment = Boolean(store?.subscriptionPaymentPending?.reference);
  const expiresAt =
    typeof store?.subscriptionExpiresAt === 'number'
      ? store.subscriptionExpiresAt
      : typeof store?.trialEndsAt === 'number'
      ? store.trialEndsAt
      : null;

  const daysRemaining = expiresAt
    ? Math.max(0, Math.ceil((expiresAt - now) / (1000 * 60 * 60 * 24)))
    : null;

  const planGraceUntil =
    typeof store?.planGraceUntil === 'number' && store.planGraceUntil > 0
      ? store.planGraceUntil
      : null;
  const hasActiveGrace = Boolean(planGraceUntil && planGraceUntil > now);
  const graceDaysRemaining =
    hasActiveGrace && planGraceUntil
      ? Math.max(0, Math.ceil((planGraceUntil - now) / (1000 * 60 * 60 * 24)))
      : 0;
  const planGraceReason = store?.planGraceReason ? String(store.planGraceReason).trim() : '';
  const rawDiscount = Number(store?.planDiscountPercent ?? 0);
  const planDiscountPercent = Number.isFinite(rawDiscount)
    ? Math.max(0, Math.min(100, Math.round(rawDiscount)))
    : 0;
  const planConcessionNote = store?.planConcessionNote ? String(store.planConcessionNote).trim() : '';

  const isPaidPlan = planId !== 'trial';
  let status = store?.subscriptionStatus || (isPaidPlan ? 'active' : 'trial');

  if (expiresAt && expiresAt < now && !hasPendingPayment && !hasActiveGrace && status !== 'active') {
    status = 'expired';
  }
  if (expiresAt && expiresAt < now && !hasActiveGrace && status === 'active' && isPaidPlan) {
    status = 'past_due';
  }

  const isExpired = !hasActiveGrace && (status === 'expired' || status === 'past_due');
  const founderMember = isStoreFounderMember(store);
  const storedBonusEndsAt =
    typeof store?.founderProBonusEndsAt === 'number' && store.founderProBonusEndsAt > 0
      ? store.founderProBonusEndsAt
      : null;
  const effectiveFounderProBonusEndsAt = founderMember
    ? storedBonusEndsAt
      ? Math.max(storedBonusEndsAt, fundadorOffer.bonusEndsAt)
      : fundadorOffer.bonusEndsAt
    : null;

  const isFounderProBonusActive = Boolean(
    founderMember &&
      !isExpired &&
      isPaidPlan &&
      (planId === 'fundador' || planId === 'estandar') &&
      effectiveFounderProBonusEndsAt &&
      now < effectiveFounderProBonusEndsAt
  );

  const founderBonusDaysRemaining =
    isFounderProBonusActive && effectiveFounderProBonusEndsAt
      ? Math.max(0, Math.ceil((effectiveFounderProBonusEndsAt - now) / (1000 * 60 * 60 * 24)))
      : 0;

  const isPayingAsEstandarPostFounder = Boolean(
    founderMember && fundadorOffer.isExpired && (planId === 'fundador' || planId === 'estandar')
  );

  const latestSubHistory =
    Array.isArray(store?.subscriptionHistory) && store.subscriptionHistory.length > 0
      ? store.subscriptionHistory[0]
      : null;
  const lastRejectedEntry =
    !hasPendingPayment && latestSubHistory?.action === 'rejected' ? latestSubHistory : null;

  let statusLabel = 'Prueba Activa';
  let badgeTone: 'emerald' | 'amber' | 'rose' | 'indigo' = 'indigo';

  if (hasPendingPayment) {
    statusLabel = 'Pago Por Verificar';
    badgeTone = 'amber';
  } else if (hasActiveGrace && expiresAt && expiresAt < now) {
    statusLabel = `Prórroga Activa (${graceDaysRemaining}d)`;
    badgeTone = 'amber';
  } else if (status === 'active' && isPaidPlan) {
    if (isFounderProBonusActive && (fundadorOffer.isExpired || planId === 'estandar')) {
      statusLabel = `Estándar · Pro+IA Fundador (${fundadorOffer.bonusMonths}m)`;
    } else {
      statusLabel = `${plan.name} Activo`;
    }
    badgeTone = 'emerald';
  } else if (status === 'past_due') {
    statusLabel = 'Renovación Pendiente';
    badgeTone = 'rose';
  } else if (status === 'expired') {
    statusLabel = 'Prueba Vencida';
    badgeTone = 'rose';
  } else if (isPaidPlan) {
    statusLabel = plan.name;
    badgeTone = 'emerald';
  } else {
    statusLabel = 'Prueba 14 Días';
    badgeTone = daysRemaining !== null && daysRemaining <= 3 ? 'amber' : 'indigo';
  }

  return {
    planId,
    plan,
    status,
    statusLabel,
    badgeTone,
    expiresAt,
    daysRemaining,
    hasPendingPayment,
    isPaidPlan,
    isExpiringSoon: (daysRemaining !== null && daysRemaining <= 5) || (hasActiveGrace && graceDaysRemaining <= 3),
    isExpired,
    hasActiveGrace,
    planGraceUntil,
    planGraceUntilDateStr: planGraceUntil ? new Date(planGraceUntil).toLocaleDateString('es-CU') : null,
    graceDaysRemaining,
    planGraceReason,
    planDiscountPercent,
    planConcessionNote,
    lastRejectedEntry,
    isFounderMember: founderMember,
    founderProBonusEndsAt: effectiveFounderProBonusEndsAt,
    founderProBonusEndsAtDateStr: effectiveFounderProBonusEndsAt
      ? new Date(effectiveFounderProBonusEndsAt).toLocaleDateString('es-CU')
      : null,
    isFounderProBonusActive,
    founderBonusDaysRemaining,
    isPayingAsEstandarPostFounder,
  };
}

export interface SaasFeatureAccessResult {
  allowed: boolean;
  requiredPlanId: SaasPlanId;
  requiredPlanLabel: string;
  reason: string;
}

const ESTANDAR_FEATURES = new Set<SaasFeatureKey>([
  'wholesale_packaging',
  'protected_pricing',
  'finance_reports',
  'daily_closing',
  'thermal_printing',
  'inventory_control',
]);

const PRO_FEATURES = new Set<SaasFeatureKey>([
  'lots_consignment',
  'affiliates_network',
  'gps_dispatch',
  'ai_assistant',
]);

export function getPlanFeatureAccess(
  store: Partial<Store> | null | undefined,
  featureKey: SaasFeatureKey = 'core_store',
  isPlatformAdminBypass: boolean = false,
  overrides?: SaasPlanPricingOverrides | null
): SaasFeatureAccessResult {
  if (isPlatformAdminBypass) {
    return { allowed: true, requiredPlanId: 'trial', requiredPlanLabel: 'Admin', reason: '' };
  }

  if (featureKey === 'core_store' || featureKey === 'promotions') {
    return { allowed: true, requiredPlanId: 'trial', requiredPlanLabel: 'Prueba Gratis', reason: '' };
  }

  const summary = getEffectiveStorePlanSummary(store, overrides);
  // Plan Fundador incluye Pro+IA durante el lanzamiento y mantiene Pro+IA por 3 meses adicionales tras terminar mientras pague como Estándar
  const hasProTierFeatures =
    summary.planId === 'fundador' ||
    summary.planId === 'pro' ||
    summary.planId === 'diaspora' ||
    summary.isFounderProBonusActive;
  const hasEstandarOrHigher = summary.planId === 'estandar' || hasProTierFeatures;

  // Si la suscripción o prueba venció (y no hay prórroga activa), las funciones pagas requieren renovación
  if (summary.isExpired) {
    const reqPlan: SaasPlanId = PRO_FEATURES.has(featureKey) ? 'pro' : 'estandar';
    return {
      allowed: false,
      requiredPlanId: reqPlan,
      requiredPlanLabel: reqPlan === 'pro' ? 'Pro + IA / Diáspora' : 'Plan Estándar',
      reason: `Tu ${summary.isPaidPlan ? 'plan' : 'prueba de 14 días'} ha vencido. Renueva tu suscripción para continuar usando esta herramienta.`,
    };
  }

  if (ESTANDAR_FEATURES.has(featureKey)) {
    if (hasEstandarOrHigher) {
      return { allowed: true, requiredPlanId: 'estandar', requiredPlanLabel: 'Plan Estándar', reason: '' };
    }
    return {
      allowed: false,
      requiredPlanId: 'estandar',
      requiredPlanLabel: 'Plan Estándar',
      reason: 'Esta herramienta profesional forma parte del Plan Estándar en adelante (Margen Protegido, Inventario, Cierre Diario, Finanzas y Tickets 58/80mm).',
    };
  }

  if (PRO_FEATURES.has(featureKey)) {
    if (hasProTierFeatures) {
      return { allowed: true, requiredPlanId: 'pro', requiredPlanLabel: 'Pro + IA', reason: '' };
    }
    return {
      allowed: false,
      requiredPlanId: 'pro',
      requiredPlanLabel: 'Plan Pro + IA',
      reason: 'Esta función avanzada (Lotes/Consignación, Afiliados, Despacho GPS y Asistente IA) está incluida en Plan Pro + IA, Plan Diáspora y en la oferta limitada del Plan Fundador (+3 meses extra al cerrar).',
    };
  }

  return { allowed: true, requiredPlanId: 'trial', requiredPlanLabel: 'Prueba Gratis', reason: '' };
}

/**
 * Caso 1 (Política PaTí):
 * Si el plan o prueba venció (y no existe prórroga activa ni bypass de plataforma),
 * se permite seguir vendiendo al público con el stock existente, pero queda bloqueado
 * dar de alta nuevos productos o ingresar más inventario.
 */
export function getStoreInventoryIntakeAccess(
  store: Partial<Store> | null | undefined,
  isPlatformAdminBypass: boolean = false,
  overrides?: SaasPlanPricingOverrides | null
) {
  const summary = getEffectiveStorePlanSummary(store, overrides);
  if (isPlatformAdminBypass || !summary.isExpired) {
    return {
      allowed: true,
      summary,
      reason: '',
    };
  }

  return {
    allowed: false,
    summary,
    reason: `Tu ${
      summary.isPaidPlan ? 'plan SaaS' : 'prueba de 14 días'
    } ha vencido. Puedes seguir vendiendo tu stock actual al público, pero dar de alta nuevos productos o ingresar inventario está bloqueado hasta renovar o recibir prórroga.`,
  };
}

export interface StoreCommissionCollectionStatus {
  effectiveMaxDays: number;
  isCustomMaxDays: boolean;
  effectiveThresholdCUP: number;
  isCustomThreshold: boolean;
  pendingCUP: number;
  daysSinceLastSettlement: number;
  daysRemaining: number;
  daysOverdue: number;
  referenceDateMs: number | null;
  inGracePeriod: boolean;
  graceUntilDateStr: string | null;
  isDaysExceeded: boolean;
  isThresholdReached: boolean;
  isCollectionDue: boolean;
  statusLabel: string;
  badgeTone: 'emerald' | 'amber' | 'rose' | 'indigo';
}

export function getStoreCommissionCollectionStatus(params: {
  store?: Partial<Store> | null;
  pendingCUP: number;
  oldestOrderAt?: number | null;
  platformSettings?: Partial<PlatformSettings> | null;
  overrideMaxDays?: number | null;
  overrideThresholdCUP?: number | null;
  nowMs?: number;
}): StoreCommissionCollectionStatus {
  const {
    store,
    pendingCUP: rawPending,
    oldestOrderAt,
    platformSettings,
    overrideMaxDays,
    overrideThresholdCUP,
    nowMs,
  } = params;

  const now = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  const pendingCUP = Math.max(0, Math.round(Number(rawPending) || 0));

  const storeCustomDays =
    typeof store?.commissionMaxDays === 'number' && Number.isFinite(store.commissionMaxDays) && store.commissionMaxDays > 0
      ? Math.round(store.commissionMaxDays)
      : null;
  const globalDays =
    typeof platformSettings?.defaultCommissionMaxDays === 'number' &&
    Number.isFinite(platformSettings.defaultCommissionMaxDays) &&
    platformSettings.defaultCommissionMaxDays > 0
      ? Math.round(platformSettings.defaultCommissionMaxDays)
      : DEFAULT_COMMISSION_MAX_DAYS;
  const effectiveMaxDays =
    typeof overrideMaxDays === 'number' && Number.isFinite(overrideMaxDays) && overrideMaxDays > 0
      ? Math.round(overrideMaxDays)
      : storeCustomDays ?? globalDays;

  const storeCustomThreshold =
    typeof store?.commissionAlertThresholdCUP === 'number' &&
    Number.isFinite(store.commissionAlertThresholdCUP) &&
    store.commissionAlertThresholdCUP >= 0
      ? Math.round(store.commissionAlertThresholdCUP)
      : null;
  const globalThreshold =
    typeof platformSettings?.defaultCommissionAlertThresholdCUP === 'number' &&
    Number.isFinite(platformSettings.defaultCommissionAlertThresholdCUP) &&
    platformSettings.defaultCommissionAlertThresholdCUP >= 0
      ? Math.round(platformSettings.defaultCommissionAlertThresholdCUP)
      : DEFAULT_COMMISSION_ALERT_THRESHOLD_CUP;
  const effectiveThresholdCUP =
    typeof overrideThresholdCUP === 'number' && Number.isFinite(overrideThresholdCUP) && overrideThresholdCUP >= 0
      ? Math.round(overrideThresholdCUP)
      : storeCustomThreshold ?? globalThreshold;

  const lastSettledAt =
    typeof store?.lastSettlementDate === 'number' && store.lastSettlementDate > 0
      ? store.lastSettlementDate
      : null;
  const validOldestOrderAt =
    typeof oldestOrderAt === 'number' && oldestOrderAt > 0 ? oldestOrderAt : null;
  const validCreatedAt =
    typeof store?.createdAt === 'number' && store.createdAt > 0 ? store.createdAt : null;

  const referenceDateMs =
    pendingCUP > 0
      ? lastSettledAt || validOldestOrderAt || validCreatedAt
      : lastSettledAt || null;

  const daysSinceLastSettlement =
    pendingCUP > 0 && referenceDateMs
      ? Math.max(0, Math.floor((now - referenceDateMs) / 86400000))
      : 0;

  const inGracePeriod = Boolean(
    typeof store?.commissionGraceUntil === 'number' && store.commissionGraceUntil > now
  );
  const graceUntilDateStr = inGracePeriod && store?.commissionGraceUntil
    ? new Date(store.commissionGraceUntil).toLocaleDateString('es-CU')
    : null;

  const isDaysExceeded = pendingCUP > 0 && !inGracePeriod && daysSinceLastSettlement >= effectiveMaxDays;
  const isThresholdReached =
    pendingCUP > 0 && effectiveThresholdCUP > 0 && pendingCUP >= effectiveThresholdCUP;
  const isCollectionDue = pendingCUP > 0 && !inGracePeriod && (isDaysExceeded || isThresholdReached);

  const daysRemaining = Math.max(0, effectiveMaxDays - daysSinceLastSettlement);
  const daysOverdue = Math.max(0, daysSinceLastSettlement - effectiveMaxDays);

  let statusLabel = 'Al día';
  let badgeTone: 'emerald' | 'amber' | 'rose' | 'indigo' = 'emerald';

  if (pendingCUP <= 0) {
    statusLabel = 'Al día';
    badgeTone = 'emerald';
  } else if (inGracePeriod) {
    statusLabel = `Prórroga hasta ${graceUntilDateStr}`;
    badgeTone = 'indigo';
  } else if (isDaysExceeded && isThresholdReached) {
    statusLabel = `Plazo (${daysSinceLastSettlement}/${effectiveMaxDays}d) y umbral superados`;
    badgeTone = 'rose';
  } else if (isDaysExceeded) {
    statusLabel = `Plazo vencido (${daysSinceLastSettlement}/${effectiveMaxDays}d)`;
    badgeTone = 'rose';
  } else if (isThresholdReached) {
    statusLabel = `Umbral $${effectiveThresholdCUP.toLocaleString()} CUP alcanzado`;
    badgeTone = 'rose';
  } else if (daysRemaining <= 2) {
    statusLabel = `Por vencer (${daysSinceLastSettlement}/${effectiveMaxDays}d)`;
    badgeTone = 'amber';
  } else {
    statusLabel = `En plazo (${daysSinceLastSettlement}/${effectiveMaxDays}d)`;
    badgeTone = 'emerald';
  }

  return {
    effectiveMaxDays,
    isCustomMaxDays: storeCustomDays !== null,
    effectiveThresholdCUP,
    isCustomThreshold: storeCustomThreshold !== null,
    pendingCUP,
    daysSinceLastSettlement,
    daysRemaining,
    daysOverdue,
    referenceDateMs,
    inGracePeriod,
    graceUntilDateStr,
    isDaysExceeded,
    isThresholdReached,
    isCollectionDue,
    statusLabel,
    badgeTone,
  };
}

export function buildSubscriptionExpiryAlertPayloads(params: {
  store: Partial<Store>;
  platformSettings?: Partial<PlatformSettings> | null;
  originUrl?: string;
}) {
  const { store, platformSettings, originUrl = 'https://pati-plaza-digital.ai.studio' } = params;
  const pricing = platformSettings?.saasPlanPricing;
  const summary = getEffectiveStorePlanSummary(store, pricing);
  const fundadorOffer = getFundadorOfferStatus(pricing);
  const targetCycle: SaasBillingCycle = store.subscriptionCycle || 'monthly';
  const renewPlanId: SaasPlanId =
    summary.planId === 'trial'
      ? fundadorOffer.isAvailable
        ? 'fundador'
        : 'estandar'
      : summary.isFounderMember && !fundadorOffer.isAvailable && summary.planId === 'fundador'
      ? 'estandar'
      : summary.planId;
  const amount = computeSaasPlanAmount(renewPlanId, targetCycle, pricing, summary.planDiscountPercent);
  const priceText =
    amount.plan.primaryCurrency === 'USD'
      ? `$${amount.priceUSD} USD`
      : `$${amount.priceCUP.toLocaleString()} CUP`;

  const rawPhone = String(store.ownerPhone || store.settings?.whatsappNumber || store.settings?.phone || '').replace(/\D/g, '');
  const cleanPhone = rawPhone ? (rawPhone.startsWith('53') ? rawPhone : `53${rawPhone}`) : '';

  const daysText = summary.hasActiveGrace
    ? `cuenta con PRÓRROGA DE GRACIA hasta el ${summary.planGraceUntilDateStr} (${summary.graceDaysRemaining} día(s))`
    : summary.isExpired
    ? 'HA VENCIDO'
    : summary.daysRemaining === 0
    ? 'VENCE HOY'
    : summary.daysRemaining === 1
    ? 'VENCE MAÑANA (1 día)'
    : `vence en ${summary.daysRemaining} días`;

  const expiryDateStr = summary.expiresAt
    ? new Date(summary.expiresAt).toLocaleDateString('es-CU')
    : 'próximamente';

  const renewUrl = `${originUrl}/Dashboard/settings?selectedStoreId=${encodeURIComponent(store.id || '')}#suscripcion`;

  const transferCard = platformSettings?.platformTransferCard
    ? `Tarjeta CUP: ${platformSettings.platformTransferCard}`
    : '';
  const transferPhone = platformSettings?.platformTransferPhone || '+53 5466-1605';
  const enzona = platformSettings?.platformEnzonaAccount ? `EnZona: ${platformSettings.platformEnzonaAccount}` : '';
  const zelle = platformSettings?.platformZelleAccount ? `Zelle: ${platformSettings.platformZelleAccount}` : '';

  const paymentLines = [
    transferCard,
    `Tel. Transfermóvil: ${transferPhone}`,
    enzona,
    zelle,
  ].filter(Boolean);

  const concessionLine = summary.hasActiveGrace || summary.planDiscountPercent > 0 || summary.planConcessionNote
    ? [
        summary.hasActiveGrace
          ? `🤝 *Prórroga otorgada hasta ${summary.planGraceUntilDateStr}*${summary.planGraceReason ? ` (${summary.planGraceReason})` : ''}.`
          : '',
        summary.planDiscountPercent > 0
          ? `🎁 *Facilidad aplicada:* ${summary.planDiscountPercent}% de descuento preferencial sobre tarifa oficial (${priceText}).`
          : '',
        summary.planConcessionNote ? `📝 *Acuerdo:* ${summary.planConcessionNote}` : '',
      ].filter(Boolean).join('\n')
    : '';

  const founderBonusNote = summary.isFounderMember
    ? summary.founderProBonusEndsAt && Date.now() < summary.founderProBonusEndsAt
      ? `⭐ Beneficio Miembro Fundador: renuevas con tarifa *Plan Estándar (${priceText})* y sigues funcionando como *Plan Pro + IA* hasta el ${summary.founderProBonusEndsAtDateStr}.`
      : `⭐ Beneficio Miembro Fundador: mantienes tu actualización con tarifa de *Plan Estándar (${priceText})*.`
    : summary.planId === 'trial' && fundadorOffer.isAvailable
    ? `🔥 Oferta Fundador hasta el ${fundadorOffer.endsAtDateStr}: activa Pro + IA por *${priceText}* y al cerrar la oferta sigues pagando como Estándar con Pro + IA por *${fundadorOffer.bonusMonths} meses adicionales*.`
    : '';

  const whatsappMessage = [
    `⏰ *ALERTA DE SUSCRIPCIÓN — PaTí Plaza Digital*`,
    `━━━━━━━━━━━━━━━━━━━━━━━━`,
    `Hola *${store.ownerName || 'Administrador'}*,`,
    `Tu tienda *${store.name || 'en PaTí'}* (${summary.plan.name}) *${daysText}* (${expiryDateStr}).`,
    ``,
    `📌 Para mantener activos todos tus módulos avanzados (Margen Protegido, Inventario, Cierre de Caja, Tickets e IA), regulariza tu *${amount.plan.name}* (${targetCycle === 'annual' ? 'Anual' : 'Mensual'}) por *${priceText}*.`,
    concessionLine ? `\n${concessionLine}` : '',
    founderBonusNote ? `\n${founderBonusNote}` : '',
    ``,
    `💳 *Cuentas de pago PaTí:*`,
    ...paymentLines.map((l) => `• ${l}`),
    ``,
    `🔗 Reporta tu # de transacción aquí:`,
    renewUrl,
    `━━━━━━━━━━━━━━━━━━━━━━━━`,
    `Si ya realizaste el pago, por favor responde con la captura o referencia. ¡Gracias!`,
  ].filter(Boolean).join('\n');

  const smsMessage = `PaTi Alerta: Tu tienda "${store.name || 'PaTi'}" (${summary.plan.name}) ${daysText}. Renueva ${amount.plan.name} por ${priceText} via Transfermovil (${transferPhone}) y reporta en tu panel: ${renewUrl}`;

  const whatsappUrl = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(whatsappMessage)}`
    : `https://wa.me/?text=${encodeURIComponent(whatsappMessage)}`;

  const smsUrl = cleanPhone
    ? `sms:+${cleanPhone}?body=${encodeURIComponent(smsMessage)}`
    : `sms:?body=${encodeURIComponent(smsMessage)}`;

  return {
    summary,
    recipientPhone: cleanPhone ? `+${cleanPhone}` : '',
    renewPlan: amount.plan,
    priceText,
    whatsappMessage,
    smsMessage,
    whatsappUrl,
    smsUrl,
    renewUrl,
  };
}

export function buildCommissionAlertPayloads(params: {
  store: Partial<Store>;
  totalSalesCUP: number;
  ordersCount: number;
  commissionCUP: number;
  settledCUP: number;
  waivedCUP?: number;
  pendingCUP: number;
  platformSettings?: Partial<PlatformSettings> | null;
  originUrl?: string;
}) {
  const {
    store,
    totalSalesCUP,
    ordersCount,
    commissionCUP,
    settledCUP,
    waivedCUP = 0,
    pendingCUP,
    platformSettings,
    originUrl = 'https://pati-plaza-digital.ai.studio',
  } = params;

  const rate = Number(store.commissionRate ?? platformSettings?.commissionRate ?? 5);
  const rawPhone = String(store.ownerPhone || store.settings?.whatsappNumber || store.settings?.phone || '').replace(/\D/g, '');
  const cleanPhone = rawPhone ? (rawPhone.startsWith('53') ? rawPhone : `53${rawPhone}`) : '';
  const paymentUrl = `${originUrl}/Dashboard/settings?selectedStoreId=${encodeURIComponent(store.id || '')}#comisiones`;

  const transferCard = platformSettings?.platformTransferCard
    ? `Tarjeta CUP: ${platformSettings.platformTransferCard}`
    : '';
  const transferPhone = platformSettings?.platformTransferPhone || '+53 5466-1605';
  const enzona = platformSettings?.platformEnzonaAccount ? `EnZona: ${platformSettings.platformEnzonaAccount}` : '';
  const zelle = platformSettings?.platformZelleAccount ? `Zelle: ${platformSettings.platformZelleAccount}` : '';
  const paymentLines = [
    transferCard,
    `Tel. Transfermóvil: ${transferPhone}`,
    enzona,
    zelle,
  ].filter(Boolean);

  const graceLine =
    typeof store.commissionGraceUntil === 'number' && store.commissionGraceUntil > Date.now()
      ? `🤝 *Facilidad / Plazo acordado:* hasta el ${new Date(store.commissionGraceUntil).toLocaleDateString('es-CU')}.`
      : '';
  const collectionStatus = getStoreCommissionCollectionStatus({
    store,
    pendingCUP,
    platformSettings,
  });
  const policyLine = pendingCUP > 0
    ? `⏳ *Plazo configurado:* ${collectionStatus.daysSinceLastSettlement} / ${collectionStatus.effectiveMaxDays} días desde último pago${
        collectionStatus.effectiveThresholdCUP > 0
          ? ` · Umbral de alerta: $${collectionStatus.effectiveThresholdCUP.toLocaleString()} CUP`
          : ''
      }.`
    : '';
  const agreementLine = store.commissionAgreementNote
    ? `📝 *Acuerdo:* ${store.commissionAgreementNote}`
    : '';

  const whatsappMessage = [
    `🧾 *LIQUIDACIÓN DE COMISIONES — PaTí Plaza Digital*`,
    `━━━━━━━━━━━━━━━━━━━━━━━━`,
    `🏪 *Tienda:* ${store.name || 'Mi Tienda'}`,
    `👤 *Titular:* ${store.ownerName || 'Comerciante'}`,
    `────────────────────────`,
    `📦 Pedidos contabilizados: ${ordersCount}`,
    `💰 Ventas acumuladas: $${Math.round(totalSalesCUP).toLocaleString()} CUP`,
    `🏷️ Tasa pactada: ${rate}%`,
    `💵 Comisión generada: $${Math.round(commissionCUP).toLocaleString()} CUP`,
    waivedCUP > 0 ? `🎁 Condonado / Bonificado: -$${Math.round(waivedCUP).toLocaleString()} CUP` : '',
    `✅ Ya liquidado: $${Math.round(settledCUP).toLocaleString()} CUP`,
    `🔴 *SALDO PENDIENTE:* *$${Math.round(pendingCUP).toLocaleString()} CUP*`,
    policyLine,
    graceLine,
    agreementLine,
    `────────────────────────`,
    `💳 *Cuentas oficiales PaTí para abonar o liquidar:*`,
    ...paymentLines.map((l) => `• ${l}`),
    ``,
    `🔗 Reporta tu abono o liquidación total aquí:`,
    paymentUrl,
  ]
    .filter(Boolean)
    .join('\n');

  const smsMessage = `PaTi Comisiones: Tienda "${store.name || 'PaTi'}" tiene saldo pendiente de $${Math.round(pendingCUP).toLocaleString()} CUP (${rate}%, ${collectionStatus.daysSinceLastSettlement}/${collectionStatus.effectiveMaxDays}d máx.). Transfiere a Transfermovil (${transferPhone}) y reporta en: ${paymentUrl}`;

  const whatsappUrl = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(whatsappMessage)}`
    : `https://wa.me/?text=${encodeURIComponent(whatsappMessage)}`;

  const smsUrl = cleanPhone
    ? `sms:+${cleanPhone}?body=${encodeURIComponent(smsMessage)}`
    : `sms:?body=${encodeURIComponent(smsMessage)}`;

  return {
    recipientPhone: cleanPhone ? `+${cleanPhone}` : '',
    whatsappMessage,
    smsMessage,
    whatsappUrl,
    smsUrl,
    paymentUrl,
  };
}
