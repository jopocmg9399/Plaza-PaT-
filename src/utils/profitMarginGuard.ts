import { StoreSettings, Product, WholesaleTier } from '../types';

export interface MarginEvaluationResult {
  cost: number;
  price: number;
  profitAmount: number;
  currentMarginPercent: number;
  targetMarginPercent: number;
  minMarginPercent: number;
  status: 'healthy' | 'warning' | 'danger';
  isUnderCost: boolean;
  suggestedPrice: number;
  badgeLabel: string;
  badgeColor: 'emerald' | 'amber' | 'rose';
  message: string;
}

export const DEFAULT_TARGET_MARGIN = 30; // 30% default target margin
export const DEFAULT_MIN_MARGIN = 15;    // 15% minimum safety floor margin
export const MAX_PROTECTED_MARGIN = 50;   // Límite estricto superior de margen protegido (50%)

/**
 * Calcula el porcentaje de margen de ganancia real.
 * Por defecto usa Margen Comercial sobre Precio de Venta: ((Precio - Costo) / Precio) * 100
 */
export function calculateMarginPercent(cost: number, price: number, mode: 'margin' | 'markup' = 'margin'): number {
  if (price <= 0 || cost < 0) return 0;
  if (mode === 'markup') {
    if (cost === 0) return 100;
    return Number((((price - cost) / cost) * 100).toFixed(1));
  }
  return Number((((price - cost) / price) * 100).toFixed(1));
}

/**
 * Calcula el precio de venta recomendado a partir del costo y del margen deseado.
 */
export function calculatePriceFromMargin(
  cost: number,
  marginPercent: number,
  mode: 'margin' | 'markup' = 'margin',
  roundToFriendly: boolean = true
): number {
  if (cost <= 0) return 0;
  let rawPrice = cost;

  if (mode === 'markup') {
    rawPrice = cost * (1 + marginPercent / 100);
  } else {
    // Margen sobre venta: Precio = Costo / (1 - Margen%)
    if (marginPercent >= 99) {
      rawPrice = cost * 2;
    } else {
      rawPrice = cost / (1 - marginPercent / 100);
    }
  }

  if (!roundToFriendly) {
    return Math.round(rawPrice);
  }

  // Redondeo amigable para precios en CUP / divisas
  if (rawPrice >= 500) {
    return Math.ceil(rawPrice / 10) * 10; // Múltiplos de 10
  }
  if (rawPrice >= 50) {
    return Math.ceil(rawPrice / 5) * 5;   // Múltiplos de 5
  }
  return Math.ceil(rawPrice);
}

/**
 * Obtiene los márgenes de ganancia objetivos y mínimos efectivos para un producto,
 * considerando la jerarquía: Producto Individual (si está personalizado) > Tienda General > Valores Predeterminados
 */
export function getEffectiveMargins(
  storeSettings?: StoreSettings,
  product?: Partial<Product>
): {
  targetMargin: number;
  minMargin: number;
  isCustom: boolean;
  mode: 'margin' | 'markup';
} {
  const storeTarget = storeSettings?.defaultProfitMargin ?? DEFAULT_TARGET_MARGIN;
  const storeMin = Math.min(MAX_PROTECTED_MARGIN, Math.max(1, storeSettings?.minProfitMargin ?? DEFAULT_MIN_MARGIN));
  const mode = storeSettings?.marginCalculationMode || 'margin';

  if (product?.customMarginEnabled && typeof product?.targetProfitMargin === 'number' && product.targetProfitMargin > 0) {
    return {
      targetMargin: product.targetProfitMargin,
      minMargin: Math.min(MAX_PROTECTED_MARGIN, Math.max(1, product.minProfitMargin ?? Math.max(5, product.targetProfitMargin * 0.5))),
      isCustom: true,
      mode
    };
  }

  return {
    targetMargin: storeTarget,
    minMargin: storeMin,
    isCustom: false,
    mode
  };
}

/**
 * Evalúa en tiempo real si el precio de un producto respeta el margen protegido.
 */
export function evaluateProductMargin(
  cost: number,
  price: number,
  storeSettings?: StoreSettings,
  product?: Partial<Product>
): MarginEvaluationResult {
  const { targetMargin, minMargin, mode, isCustom } = getEffectiveMargins(storeSettings, product);
  const profitAmount = price - cost;
  const isUnderCost = cost > 0 && price < cost;
  const currentMarginPercent = calculateMarginPercent(cost, price, mode);
  const suggestedPrice = calculatePriceFromMargin(cost, targetMargin, mode, true);

  if (cost <= 0) {
    return {
      cost,
      price,
      profitAmount: price,
      currentMarginPercent: 100,
      targetMarginPercent: targetMargin,
      minMarginPercent: minMargin,
      status: 'healthy',
      isUnderCost: false,
      suggestedPrice: price > 0 ? price : 100,
      badgeLabel: 'Sin costo definido',
      badgeColor: 'emerald',
      message: 'Ingresa el costo unitario para calcular el margen protegido de ganancia.'
    };
  }

  if (isUnderCost) {
    return {
      cost,
      price,
      profitAmount,
      currentMarginPercent,
      targetMarginPercent: targetMargin,
      minMarginPercent: minMargin,
      status: 'danger',
      isUnderCost: true,
      suggestedPrice,
      badgeLabel: '🚨 Venta a pérdida',
      badgeColor: 'rose',
      message: `¡Atención! El precio ($${price.toLocaleString()}) es inferior al costo ($${cost.toLocaleString()}). Pierdes $${Math.abs(profitAmount).toLocaleString()} por unidad.`
    };
  }

  if (currentMarginPercent < minMargin) {
    return {
      cost,
      price,
      profitAmount,
      currentMarginPercent,
      targetMarginPercent: targetMargin,
      minMarginPercent: minMargin,
      status: 'danger',
      isUnderCost: false,
      suggestedPrice,
      badgeLabel: '⚠️ Margen desprotegido',
      badgeColor: 'rose',
      message: `Margen actual (${currentMarginPercent}%) inferior al suelo de seguridad protegido (${minMargin}%). Ganancia: $${profitAmount.toLocaleString()} c/u.`
    };
  }

  if (currentMarginPercent < targetMargin) {
    return {
      cost,
      price,
      profitAmount,
      currentMarginPercent,
      targetMarginPercent: targetMargin,
      minMarginPercent: minMargin,
      status: 'warning',
      isUnderCost: false,
      suggestedPrice,
      badgeLabel: '⚡ Margen ajustado',
      badgeColor: 'amber',
      message: `Margen actual (${currentMarginPercent}%) por debajo del objetivo (${targetMargin}%${isCustom ? ' personalizado' : ' de tienda'}). Ganancia: $${profitAmount.toLocaleString()} c/u.`
    };
  }

  return {
    cost,
    price,
    profitAmount,
    currentMarginPercent,
    targetMarginPercent: targetMargin,
    minMarginPercent: minMargin,
    status: 'healthy',
    isUnderCost: false,
    suggestedPrice,
    badgeLabel: '✓ Margen protegido saludable',
    badgeColor: 'emerald',
    message: `¡Excelente! Cumple con el margen protegido (${currentMarginPercent}% vs ${targetMargin}% objetivo). Ganancia neta: $${profitAmount.toLocaleString()} c/u.`
  };
}

/**
 * Valida que las escalas de mayoreo no caigan por debajo del margen mínimo protegido de la tienda.
 */
export function validateWholesaleTiersSafety(
  cost: number,
  tiers: WholesaleTier[],
  storeSettings?: StoreSettings,
  product?: Partial<Product>
): {
  isValid: boolean;
  minPriceAllowed: number;
  conflictingTiers: { tier: WholesaleTier; margin: number }[];
} {
  const { minMargin, mode } = getEffectiveMargins(storeSettings, product);
  const minPriceAllowed = calculatePriceFromMargin(cost, minMargin, mode, false);
  const conflictingTiers: { tier: WholesaleTier; margin: number }[] = [];

  if (cost <= 0 || !tiers || tiers.length === 0) {
    return { isValid: true, minPriceAllowed, conflictingTiers: [] };
  }

  for (const tier of tiers) {
    if (tier.pricePerUnit < minPriceAllowed) {
      const margin = calculateMarginPercent(cost, tier.pricePerUnit, mode);
      conflictingTiers.push({ tier, margin });
    }
  }

  return {
    isValid: conflictingTiers.length === 0,
    minPriceAllowed,
    conflictingTiers
  };
}

/**
 * Sanitiza exhaustivamente un producto para el cliente final en el catálogo público,
 * eliminando por completo costos unitarios, márgenes protegidos internos y métricas financieras confidenciales.
 */
export function sanitizeProductForCustomer<T extends Partial<Product>>(product: T): T {
  if (!product) return product;
  const clone = { ...product };

  // Eliminar datos sensibles de costo y margen interno
  delete (clone as any).cost;
  delete (clone as any).baseCost;
  delete (clone as any).consignmentAgreedCost;
  delete (clone as any).protectedMargin;
  delete (clone as any).minProfitMargin;
  delete (clone as any).targetProfitMargin;
  delete (clone as any).customMarginEnabled;
  delete (clone as any).marginCalculationMode;

  // Sanitizar opciones de empaque
  if (Array.isArray(clone.packagingOptions)) {
    clone.packagingOptions = clone.packagingOptions.map(pack => {
      const pClone = { ...pack };
      delete (pClone as any).targetProfitMargin;
      delete (pClone as any).margin;
      delete (pClone as any).profitPerPackage;
      return pClone;
    });
  }

  // Sanitizar escalas de mayoreo
  if (Array.isArray(clone.wholesaleTiers)) {
    clone.wholesaleTiers = clone.wholesaleTiers.map(tier => {
      const tClone = { ...tier };
      delete (tClone as any).margin;
      delete (tClone as any).profitPerUnit;
      return tClone;
    });
  }

  return clone;
}
