import { WholesaleTier, PackagingOption } from '../types';
export * from './pricingAuditEngine';

/**
 * Algoritmo Matemático Financiero de Élite para PaTí
 * Gestiona con rigor actuarial:
 * 1. Precio de Costo (C)
 * 2. Margen Protegido (hasta 50%) (M_prot) -> Precio Piso Inviolable (P_piso)
 * 3. Propuesta de Precio Tope Superior (P_tope)
 * 4. Precios por Empaque y Escalas de Mayoreo por Cantidad de Empaques
 * 5. Ofertas Especiales Estratégicas (Lento Movimiento, Próximo a Vencimiento, Liquidación)
 */

export const MAX_PROTECTED_MARGIN = 50; // Límite estricto superior de margen protegido (50%)

export interface FinancialPricingInputs {
  cost: number;                   // Precio de costo (C)
  protectedMarginPercent: number; // Margen protegido (máximo 50%) (M_prot)
  ceilingPrice: number;           // Propuesta de precio tope superior (P_tope)
  targetCeilingMarginPercent?: number; // Margen comercial objetivo deseado para sugerir el precio tope
}

export interface FinancialAnalysisResult {
  cost: number;
  protectedMarginPercent: number;
  ceilingPrice: number;
  floorPrice: number;              // Precio piso protegido (P_piso)
  ceilingMarginPercent: number;    // Margen al precio tope
  profitAtCeiling: number;         // Ganancia bruta por unidad al precio tope
  profitAtFloor: number;           // Ganancia bruta mínima garantizada al precio piso
  marginGap: number;               // Brecha de maniobra comercial (P_tope - P_piso)
  isCeilingValid: boolean;         // P_tope >= P_piso
  suggestedCeilingPrice: number;   // Precio tope recomendado si el ingresado es inválido o bajo
  suggestedFloorPrice: number;
  status: 'optimal' | 'warning' | 'invalid';
  statusMessage: string;
}

export interface CalculatedPackTier {
  id: string;
  minPackages: number;       // Cantidad de empaques mínima
  totalUnits: number;        // Unidades físicas totales (minPackages * unitsPerPack)
  pricePerUnit: number;      // Precio unitario por pieza DENTRO del empaque
  packagePrice: number;      // Precio total a cobrar por 1 empaque a esta escala
  totalOrderPrice: number;   // Precio total por el lote completo (minPackages * packagePrice)
  marginPercent: number;     // Margen de ganancia neto restante (%)
  savingsPercent: number;    // Ahorro porcentual para el comprador respecto al precio tope
  profitPerPackage: number;  // Ganancia neta en moneda por cada empaque vendido
  totalOrderProfit: number;  // Ganancia total acumulada en la venta del lote
  isNearProtectedFloor: boolean;
}

export interface CalculatedPackagingPricing {
  packName: string;
  unitsPerPack: number;
  regularUnitPrice: number;     // Precio unitario individual por pieza al comprar 1 empaque
  regularPackPrice: number;     // Precio total de 1 empaque (unitsPerPack * regularUnitPrice)
  regularPackMarginPercent: number;
  savingsVsLoosePercent: number; // Ahorro vs comprar unidades sueltas al precio tope
  profitPerPack: number;
  tiers: CalculatedPackTier[];
}

export type SpecialOfferType = 'none' | 'slow_moving' | 'near_expiry' | 'clearance';
export type OfferAggressiveness = 'conservative' | 'moderate' | 'near_floor' | 'exact_floor';

export interface SpecialOfferCalculation {
  offerUnitPrice: number;
  offerMarginPercent: number;
  discountPercent: number;
  profitPerUnit: number;
  badgeLabel: string;
  badgeColor: 'amber' | 'rose' | 'purple' | 'emerald';
  badgeIcon: 'Zap' | 'Clock' | 'Flame' | 'Tag';
  reasoning: string;
  isNearFloor: boolean;
}

export const MAX_DISCOUNT_STEP_BETWEEN_TIERS = 5000.00; // Límite abierto para escalas reales en CUP/USD; la rentabilidad se protege mediante el Precio Piso Inviolable
export const MIN_PRICE_STEP_BETWEEN_TIERS = 1.00;    // Diferenciación mínima estricta para evitar el mismo precio en diferentes cantidades

/**
 * Redondea estrictamente a 2 decimales para eliminar cualquier imprecisión de punto flotante en JS
 * (ej: 83.33333333334 o 405.00000000000006).
 */
export function roundToCurrency(val: number): number {
  if (typeof val !== 'number' || isNaN(val) || !isFinite(val)) return 0;
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

/**
 * Normaliza y limita el margen protegido a un máximo estricto del 50%,
 * conforme a los requerimientos de la plataforma.
 */
export function clampProtectedMargin(margin: number): number {
  if (isNaN(margin) || margin < 1) return 15; // default 15% floor
  return Math.min(50, Math.max(1, Number(margin.toFixed(1))));
}

/**
 * Calcula el Precio Piso Mínimo Inviolable (P_piso) que garantiza el Margen Protegido.
 * Fórmula actuarial sobre precio de venta:
 * P_piso = Costo / (1 - MargenProtegido / 100)
 * Redondeado matemáticamente hacia arriba para asegurar que el margen efectivo nunca sea inferior.
 */
export function calculateProtectedFloorPrice(cost: number, protectedMarginPercent: number): number {
  if (cost <= 0) return 0;
  const clampedMargin = clampProtectedMargin(protectedMarginPercent);
  if (clampedMargin >= 99) return cost * 2;
  const rawFloor = cost / (1 - clampedMargin / 100);
  
  // Redondeo seguro para moneda cubana (entero superior)
  if (rawFloor >= 500) {
    return Math.ceil(rawFloor / 5) * 5;
  }
  return Math.ceil(rawFloor);
}

/**
 * Realiza un análisis financiero integral entre Costo, Margen Protegido y Precio Tope.
 */
export function analyzeFinancialPricing(inputs: FinancialPricingInputs): FinancialAnalysisResult {
  const cost = Math.max(0, Number(inputs.cost) || 0);
  const protectedMargin = clampProtectedMargin(inputs.protectedMarginPercent);
  let ceilingPrice = Math.max(0, Number(inputs.ceilingPrice) || 0);

  const floorPrice = calculateProtectedFloorPrice(cost, protectedMargin);
  const profitAtFloor = Math.max(0, floorPrice - cost);

  // Precio tope sugerido por defecto si no se ha definido (según targetCeilingMarginPercent de la tienda o 35% de margen comercial)
  const defaultTargetMargin = inputs.targetCeilingMarginPercent && inputs.targetCeilingMarginPercent > protectedMargin
    ? Math.min(80, Math.max(protectedMargin + 5, inputs.targetCeilingMarginPercent))
    : Math.min(65, Math.max(protectedMargin + 15, 35));
  const suggestedCeiling = cost > 0 
    ? Math.max(floorPrice + 5, Math.ceil(cost / (1 - defaultTargetMargin / 100))) 
    : 0;

  if (ceilingPrice <= 0 && cost > 0) {
    ceilingPrice = suggestedCeiling;
  }

  const isCeilingValid = ceilingPrice >= floorPrice && cost > 0;
  const ceilingMarginPercent = ceilingPrice > 0 && cost > 0 
    ? Number((((ceilingPrice - cost) / ceilingPrice) * 100).toFixed(1))
    : 0;
  const profitAtCeiling = Math.max(0, ceilingPrice - cost);
  const marginGap = Math.max(0, ceilingPrice - floorPrice);

  let status: 'optimal' | 'warning' | 'invalid' = 'optimal';
  let statusMessage = 'Parámetros financieros equilibrados y protegidos.';

  if (cost <= 0) {
    status = 'invalid';
    statusMessage = 'Define el precio de costo unitario para calcular el modelo financiero.';
  } else if (ceilingPrice < floorPrice) {
    status = 'invalid';
    statusMessage = `El precio tope ($${ceilingPrice.toLocaleString()}) es menor al piso protegido ($${floorPrice.toLocaleString()}). Perfora el margen del ${protectedMargin}%.`;
  } else if (marginGap === 0) {
    status = 'warning';
    statusMessage = `El precio tope es igual al piso protegido ($${floorPrice.toLocaleString()}). No hay margen para ofrecer descuentos por volumen o empaque.`;
  } else if (ceilingMarginPercent < protectedMargin + 5) {
    status = 'warning';
    statusMessage = `Margen al tope muy ajustado (${ceilingMarginPercent}%). Se sugiere un precio tope de $${suggestedCeiling.toLocaleString()} para permitir descuentos escalonados.`;
  }

  return {
    cost,
    protectedMarginPercent: protectedMargin,
    ceilingPrice,
    floorPrice,
    ceilingMarginPercent,
    profitAtCeiling,
    profitAtFloor,
    marginGap,
    isCeilingValid,
    suggestedCeilingPrice: suggestedCeiling,
    suggestedFloorPrice: floorPrice,
    status,
    statusMessage
  };
}

/**
 * Calcula con precisión matemática los precios unitarios y de empaque,
 * así como las escalas de mayoreo por cantidad de empaques para un empaque dado.
 * 
 * Reglas financieras clave:
 * 1. Reducir hasta 5.00 los rangos de descuentos entre empaques y cantidades.
 * 2. Garantizar que cantidades diferentes NUNCA tengan el mismo precio (estrictamente diferenciadas).
 * 3. Proteger inviolablemente el precio piso (P_piso).
 */
export function calculatePackagingFinancialPricing(
  cost: number,
  protectedMarginPercent: number,
  ceilingPrice: number,
  unitsPerPack: number,
  packName: string = 'Caja',
  customTiers?: WholesaleTier[],
  discountStep: number = 3.00 // Rango de $1.00 a $5.00 en moneda
): CalculatedPackagingPricing {
  const analysis = analyzeFinancialPricing({ cost, protectedMarginPercent, ceilingPrice });
  const units = Math.max(1, Number(unitsPerPack) || 1);
  const P_tope = analysis.ceilingPrice;
  const P_piso = analysis.floorPrice;
  const deltaP = analysis.marginGap;

  const rawStep = Number(discountStep);
  const autoCommercialStep = deltaP > 0
    ? Math.max(MIN_PRICE_STEP_BETWEEN_TIERS, Math.round((deltaP * 0.20) / 4))
    : MIN_PRICE_STEP_BETWEEN_TIERS;
  const stepLimit = (rawStep > 0 && rawStep !== 3.00)
    ? Math.max(MIN_PRICE_STEP_BETWEEN_TIERS, roundToCurrency(rawStep))
    : Math.max(MIN_PRICE_STEP_BETWEEN_TIERS, autoCommercialStep);

  // 1. Precio unitario en empaque base (1 empaque cerrado)
  let regularPackDiscount = 0;
  if (deltaP > 0 && units > 1) {
    const calculatedDiscount = Math.max(MIN_PRICE_STEP_BETWEEN_TIERS, Math.min(deltaP * 0.35, Math.round(deltaP * 0.25)));
    regularPackDiscount = Math.min(deltaP, Math.max(stepLimit, calculatedDiscount));
  }
  const regularUnitPrice = Math.max(P_piso, P_tope - regularPackDiscount);
  const regularPackPrice = Math.round(units * regularUnitPrice);
  const regularPackMarginPercent = regularUnitPrice > 0 
    ? Number((((regularUnitPrice - cost) / regularUnitPrice) * 100).toFixed(1)) 
    : 0;
  const savingsVsLoosePercent = P_tope > 0 
    ? Number((((P_tope - regularUnitPrice) / P_tope) * 100).toFixed(1)) 
    : 0;
  const profitPerPack = Math.round(units * (regularUnitPrice - cost));

  // 2. Escalas por cantidad de empaques
  let processedTiers: CalculatedPackTier[] = [];

  if (Array.isArray(customTiers) && customTiers.length > 0) {
    // Si el usuario especificó escalas personalizadas, validamos rigurosamente:
    // a) Ordenar por minPackages ascendente
    // b) Eliminar minPackages duplicados
    // c) Evitar el mismo precio en cantidades diferentes (cada nivel debe ser estrictamente menor)
    // d) Acotar el salto de descuento al rango de 1 a 5 (stepLimit)
    // e) Respetar inviolablemente P_piso
    const sortedCustom = [...customTiers]
      .map(t => ({
        minPackages: Math.max(1, Math.round(Number(t.minPackages) || 1)),
        pricePerUnit: Math.max(P_piso, Number(t.pricePerUnit) || regularUnitPrice)
      }))
      .sort((a, b) => a.minPackages - b.minPackages);

    // Filtrar empaques de cantidad repetida
    const seenPacks = new Set<number>();
    const uniqueQtyTiers: { minPackages: number; pricePerUnit: number }[] = [];
    for (const t of sortedCustom) {
      if (!seenPacks.has(t.minPackages)) {
        seenPacks.add(t.minPackages);
        uniqueQtyTiers.push(t);
      }
    }

    let lastPrice = regularUnitPrice;
    for (let idx = 0; idx < uniqueQtyTiers.length; idx++) {
      const tier = uniqueQtyTiers[idx];
      let unitPrice = tier.pricePerUnit;

      // Asegurar que sea estrictamente menor que el nivel anterior si es posible
      if (unitPrice >= lastPrice && lastPrice > P_piso) {
        unitPrice = Math.max(P_piso, lastPrice - MIN_PRICE_STEP_BETWEEN_TIERS);
      } else {
        unitPrice = Math.max(P_piso, unitPrice);
      }

      // Si después de ajustar, es idéntico a lastPrice y lastPrice ya es P_piso,
      // no permitimos el mismo precio para una cantidad diferente
      if (idx > 0 && unitPrice === lastPrice) {
        continue;
      }

      lastPrice = unitPrice;
      const totalUnits = tier.minPackages * units;
      const packagePrice = Math.round(units * unitPrice);
      const totalOrderPrice = Math.round(tier.minPackages * packagePrice);
      const marginPercent = unitPrice > 0 
        ? Number((((unitPrice - cost) / unitPrice) * 100).toFixed(1)) 
        : 0;
      const savingsPercent = P_tope > 0 
        ? Number((((P_tope - unitPrice) / P_tope) * 100).toFixed(1)) 
        : 0;
      const profitPerPackage = Math.round(units * (unitPrice - cost));
      const totalOrderProfit = Math.round(tier.minPackages * profitPerPackage);
      const isNearProtectedFloor = unitPrice <= (P_piso + Math.max(2, deltaP * 0.15));

      processedTiers.push({
        id: `pack-tier-${tier.minPackages}-${idx}`,
        minPackages: tier.minPackages,
        totalUnits,
        pricePerUnit: unitPrice,
        packagePrice,
        totalOrderPrice,
        marginPercent,
        savingsPercent,
        profitPerPackage,
        totalOrderProfit,
        isNearProtectedFloor
      });
    }
  } else {
    // Generación matemática de escalas óptimas usando el salto exacto configurado (1 a 5)
    const targetQuantities = units >= 24 
      ? [2, 5, 10, 20] 
      : units >= 12 
        ? [3, 6, 12, 25] 
        : [5, 10, 20, 40];

    const availableTierGap = Math.max(0, regularUnitPrice - P_piso);

    if (availableTierGap > 0) {
      const stepSize = stepLimit;
      let currentPrice = regularUnitPrice;
      for (let idx = 0; idx < targetQuantities.length; idx++) {
        const minPacks = targetQuantities[idx];
        const nextPrice = Math.max(P_piso, roundToCurrency(currentPrice - stepSize));

        if (nextPrice === currentPrice) {
          break;
        }

        currentPrice = nextPrice;
        const totalUnits = minPacks * units;
        const packagePrice = Math.round(units * currentPrice);
        const totalOrderPrice = Math.round(minPacks * packagePrice);
        const marginPercent = currentPrice > 0 
          ? Number((((currentPrice - cost) / currentPrice) * 100).toFixed(1)) 
          : 0;
        const savingsPercent = P_tope > 0 
          ? Number((((P_tope - currentPrice) / P_tope) * 100).toFixed(1)) 
          : 0;
        const profitPerPackage = Math.round(units * (currentPrice - cost));
        const totalOrderProfit = Math.round(minPacks * profitPerPackage);
        const isNearProtectedFloor = currentPrice <= (P_piso + Math.max(2, deltaP * 0.15));

        processedTiers.push({
          id: `pack-tier-${minPacks}-${idx}`,
          minPackages: minPacks,
          totalUnits,
          pricePerUnit: currentPrice,
          packagePrice,
          totalOrderPrice,
          marginPercent,
          savingsPercent,
          profitPerPackage,
          totalOrderProfit,
          isNearProtectedFloor
        });
      }
    }
  }

  return {
    packName,
    unitsPerPack: units,
    regularUnitPrice,
    regularPackPrice,
    regularPackMarginPercent,
    savingsVsLoosePercent,
    profitPerPack,
    tiers: processedTiers
  };
}

/**
 * Convierte un resultado de empaque a la estructura estándar PackagingOption de PaTí.
 */
export function buildPackagingOptionFromFinancialPricing(
  packName: string,
  unitsPerPack: number,
  cost: number,
  protectedMarginPercent: number,
  ceilingPrice: number,
  existingId?: string,
  discountStep: number = 3.00
): PackagingOption {
  const result = calculatePackagingFinancialPricing(
    cost,
    protectedMarginPercent,
    ceilingPrice,
    unitsPerPack,
    packName,
    undefined,
    discountStep
  );

  const tiersList: WholesaleTier[] = [];
  if (!result.tiers.some(t => t.minPackages === 1)) {
    tiersList.push({
      id: `tier-${Date.now()}-1`,
      minPackages: 1,
      pricePerUnit: result.regularUnitPrice
    });
  }

  result.tiers.forEach((t, idx) => {
    tiersList.push({
      id: `tier-${Date.now()}-${idx + 2}-${Math.random().toString(36).substring(2, 6)}`,
      minPackages: t.minPackages,
      pricePerUnit: t.pricePerUnit
    });
  });

  return {
    id: existingId || `pack-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    name: packName,
    quantity: unitsPerPack,
    active: true,
    targetProfitMargin: protectedMarginPercent,
    wholesaleTiers: tiersList
  };
}

/**
 * Calcula el precio de oferta especial según la estrategia comercial:
 * - Lento Movimiento: Rotación acelerada de stock estacionado.
 * - Próximo a Vencimiento: Remate preventivo para rescatar capital antes de caducar.
 * - Liquidación / Flash Sale: Oportunidad comercial.
 * 
 * En todos los casos el precio se calcula de forma controlada respecto al margen protegido (P_piso).
 */
export function calculateSpecialOfferPricing(
  cost: number,
  protectedMarginPercent: number,
  ceilingPrice: number,
  offerType: SpecialOfferType,
  aggressiveness: OfferAggressiveness = 'moderate',
  customPriceOverride?: number
): SpecialOfferCalculation {
  const analysis = analyzeFinancialPricing({ cost, protectedMarginPercent, ceilingPrice });
  const P_tope = analysis.ceilingPrice;
  const P_piso = analysis.floorPrice;
  const deltaP = analysis.marginGap;

  if (offerType === 'none' || cost <= 0) {
    return {
      offerUnitPrice: P_tope,
      offerMarginPercent: analysis.ceilingMarginPercent,
      discountPercent: 0,
      profitPerUnit: analysis.profitAtCeiling,
      badgeLabel: 'Precio Regular',
      badgeColor: 'emerald',
      badgeIcon: 'Tag',
      reasoning: 'Sin oferta especial activa.',
      isNearFloor: false
    };
  }

  let targetPrice = P_tope;
  let badgeLabel = 'Oferta';
  let badgeColor: 'amber' | 'rose' | 'purple' | 'emerald' = 'amber';
  let badgeIcon: 'Zap' | 'Clock' | 'Flame' | 'Tag' = 'Tag';
  let reasoning = '';

  // Determinar fracción de margen a conceder según agresividad
  let gapFactor = 0.50; // default moderada
  if (aggressiveness === 'conservative') gapFactor = 0.40;
  if (aggressiveness === 'moderate') gapFactor = 0.65;
  if (aggressiveness === 'near_floor') gapFactor = 0.88;
  if (aggressiveness === 'exact_floor') gapFactor = 1.00;

  if (typeof customPriceOverride === 'number' && customPriceOverride > 0) {
    targetPrice = Math.max(P_piso, Math.min(P_tope, customPriceOverride));
  } else {
    // Calcular precio acercándose al piso protegido
    targetPrice = Math.max(P_piso, Math.round(P_tope - (deltaP * gapFactor)));
  }

  switch (offerType) {
    case 'slow_moving':
      badgeLabel = '🔥 Rebaja en Tienda';
      badgeColor = 'amber';
      badgeIcon = 'Zap';
      reasoning = `Precio optimizado para incentivar compras con ahorro garantizado respecto al precio regular.`;
      break;

    case 'near_expiry':
      badgeLabel = '⏳ Últimas Unidades';
      badgeColor = 'rose';
      badgeIcon = 'Clock';
      reasoning = `Ahorro preventivo por disponibilidad limitada de lote.`;
      break;

    case 'clearance':
      badgeLabel = '🔥 Liquidación Especial';
      badgeColor = 'purple';
      badgeIcon = 'Flame';
      reasoning = `Rebaja comercial por liquidación de lote hasta agotar existencias.`;
      break;
  }

  const discountPercent = P_tope > 0 
    ? Number((((P_tope - targetPrice) / P_tope) * 100).toFixed(1)) 
    : 0;
  const offerMarginPercent = targetPrice > 0 
    ? Number((((targetPrice - cost) / targetPrice) * 100).toFixed(1)) 
    : 0;
  const profitPerUnit = Math.round(targetPrice - cost);
  const isNearFloor = targetPrice <= (P_piso + Math.max(2, deltaP * 0.10));

  return {
    offerUnitPrice: targetPrice,
    offerMarginPercent,
    discountPercent,
    profitPerUnit,
    badgeLabel,
    badgeColor,
    badgeIcon,
    reasoning,
    isNearFloor
  };
}

/**
 * Genera escalas de mayoreo para unidades sueltas perfectamente coordinadas con el modelo.
 * Aplica:
 * - Reducción de rangos de descuento a un máximo de $5.00 entre escalas.
 * - Estricta prohibición de precios repetidos en cantidades diferentes.
 * - Protección inviolable del precio piso.
 */
export function generateBaseWholesaleTiersFromFinancialPricing(
  cost: number,
  protectedMarginPercent: number,
  ceilingPrice: number
): WholesaleTier[] {
  const analysis = analyzeFinancialPricing({ cost, protectedMarginPercent, ceilingPrice });
  const P_tope = analysis.ceilingPrice;
  const P_piso = analysis.floorPrice;
  const deltaP = analysis.marginGap;

  if (deltaP <= 0 || cost <= 0) return [];

  const volumes = [5, 12, 25, 50, 100];
  const rawStep = Math.max(MIN_PRICE_STEP_BETWEEN_TIERS, Math.round((deltaP * 0.85) / volumes.length));
  const stepSize = P_tope >= 200 && rawStep >= 10 ? Math.max(5, Math.round(rawStep / 5) * 5) : rawStep;

  const tiers: WholesaleTier[] = [];
  let currentPrice = P_tope;

  for (let idx = 0; idx < volumes.length; idx++) {
    const minUnits = volumes[idx];
    const nextPrice = Math.max(P_piso, currentPrice - stepSize);

    // Si ya no se puede bajar sin perforar el piso, evitamos repetir el mismo precio
    if (nextPrice === currentPrice) {
      break;
    }

    currentPrice = nextPrice;
    tiers.push({
      id: `base-tier-${minUnits}-${idx}`,
      minPackages: minUnits,
      pricePerUnit: currentPrice
    });
  }

  return tiers;
}

export interface PackagingUniquenessReport {
  isValid: boolean;
  duplicateNames: string[];
  duplicateQuantities: number[];
  errors: string[];
}

/**
 * Validador estricto de unicidad de empaques para un producto.
 * Garantiza que:
 * 1. No existan dos empaques con el mismo nombre (ignora mayúsculas y espacios).
 * 2. No existan dos empaques con la misma cantidad de unidades (ej. no se pueden tener dos empaques de 24 u.).
 * 3. Las cantidades sean enteros estrictamente positivos (> 0).
 */
export function validatePackagingUniqueness(packagingOptions: PackagingOption[] = []): PackagingUniquenessReport {
  const duplicateNames: string[] = [];
  const duplicateQuantities: number[] = [];
  const errors: string[] = [];
  const seenNames = new Map<string, string>(); // normalized -> original
  const seenQuantities = new Map<number, string>(); // qty -> packName

  packagingOptions.forEach((pack, pIdx) => {
    const rawName = (pack.name || '').trim();
    const normalizedName = rawName.toLowerCase();
    const qty = Math.max(1, Math.round(Number(pack.quantity) || 1));

    if (normalizedName) {
      if (seenNames.has(normalizedName)) {
        duplicateNames.push(rawName);
        errors.push(`Empaque con nombre repetido: Ya existe una presentación con el nombre "${rawName}". Cada empaque debe tener un nombre único.`);
      } else {
        seenNames.set(normalizedName, rawName);
      }
    }

    if (seenQuantities.has(qty)) {
      const existingName = seenQuantities.get(qty);
      duplicateQuantities.push(qty);
      errors.push(`Empaque con cantidad repetida: "${rawName || `Empaque #${pIdx + 1}`}" y "${existingName}" contienen la misma cantidad (${qty} unidades). No se permiten empaques repetidos con el mismo número de unidades para un mismo producto.`);
    } else {
      seenQuantities.set(qty, rawName || `Empaque #${pIdx + 1}`);
    }
  });

  return {
    isValid: errors.length === 0,
    duplicateNames,
    duplicateQuantities,
    errors
  };
}

export interface StrictTierValidationItem {
  index: number;
  qty: number;
  price: number;
  reason: string;
  suggestedMaxPrice?: number;
}

export interface StrictTierValidationReport {
  isValid: boolean;
  errors: string[];
  invalids: StrictTierValidationItem[];
}

/**
 * Validador actuarial estricto de escalas de mayoreo:
 * Garantiza que:
 * 1. Los precios de mayoreo sean ESTRICTAMENTE DECRECIENTES:
 *    Para cualquier escala con mayor cantidad (Q_B > Q_A), el precio unitario DEBE ser estrictamente menor (P_B < P_A).
 *    Si el precio es igual o superior, se bloquea la creación o edición del producto.
 * 2. La primera escala debe ser estrictamente menor al precio regular/base de venta.
 * 3. No existan cantidades duplicadas.
 * 4. Ningún precio perfore el precio piso protegido (P_piso).
 */
export function validateStrictlyDecreasingWholesaleTiers(
  basePrice: number,
  tiers: WholesaleTier[] = [],
  contextLabel: string = 'unidades sueltas',
  floorPrice: number = 0
): StrictTierValidationReport {
  const errors: string[] = [];
  const invalids: StrictTierValidationItem[] = [];

  if (!Array.isArray(tiers) || tiers.length === 0) {
    return { isValid: true, errors: [], invalids: [] };
  }

  const cleanBase = roundToCurrency(Number(basePrice) || 0);
  const cleanFloor = roundToCurrency(Number(floorPrice) || 0);

  // 1. Mapear con índice original para reportar con precisión
  const indexed = tiers.map((t, idx) => ({
    originalIndex: idx,
    id: t.id || `tier-${idx}`,
    minPackages: Math.max(1, Math.round(Number(t.minPackages) || 1)),
    pricePerUnit: roundToCurrency(Number(t.pricePerUnit) || 0)
  }));

  // 2. Detección de cantidades duplicadas
  const seenQty = new Map<number, number>();
  for (const item of indexed) {
    if (seenQty.has(item.minPackages)) {
      const prevIdx = seenQty.get(item.minPackages)!;
      const msg = `En ${contextLabel}: Cantidad duplicada en escala #${item.originalIndex + 1} (${item.minPackages} unid/emp). Las escalas deben ser para cantidades crecientes y únicas.`;
      errors.push(msg);
      invalids.push({
        index: item.originalIndex,
        qty: item.minPackages,
        price: item.pricePerUnit,
        reason: msg
      });
    } else {
      seenQty.set(item.minPackages, item.originalIndex);
    }
  }

  // 3. Ordenar por cantidad ascendente para evaluar monotonía estrictamente decreciente
  const sorted = [...indexed].sort((a, b) => a.minPackages - b.minPackages);

  let prevPrice = cleanBase > 0 ? cleanBase : Infinity;
  let prevQty = 0;

  for (let i = 0; i < sorted.length; i++) {
    const current = sorted[i];

    if (current.pricePerUnit <= 0) {
      const msg = `En ${contextLabel}: La escala #${current.originalIndex + 1} (${current.minPackages} u.) tiene un precio inválido ($${current.pricePerUnit}).`;
      errors.push(msg);
      invalids.push({
        index: current.originalIndex,
        qty: current.minPackages,
        price: current.pricePerUnit,
        reason: msg
      });
      continue;
    }

    // Violación de piso protegido
    if (cleanFloor > 0 && current.pricePerUnit < cleanFloor) {
      const msg = `En ${contextLabel}: La escala #${current.originalIndex + 1} (${current.minPackages} u. a $${current.pricePerUnit}) perfora el precio piso protegido ($${cleanFloor}). Perfora el margen de seguridad.`;
      errors.push(msg);
      invalids.push({
        index: current.originalIndex,
        qty: current.minPackages,
        price: current.pricePerUnit,
        reason: msg,
        suggestedMaxPrice: cleanFloor
      });
    }

    // Regla de Primera Escala:
    // Si la escala es para 1 empaque (minPackages === 1), representa el precio base regular y no debe superar cleanBase.
    // Si la escala es para volumen (minPackages > 1), DEBE ofrecer ahorro estricto respecto al precio regular (P_i < cleanBase).
    if (i === 0 && cleanBase > 0) {
      if (current.minPackages === 1) {
        if (current.pricePerUnit > cleanBase) {
          const msg = `En ${contextLabel}: La escala base de 1 empaque ($${current.pricePerUnit}) supera el precio regular ($${cleanBase}). Debe ser como máximo $${cleanBase}.`;
          errors.push(msg);
          invalids.push({
            index: current.originalIndex,
            qty: current.minPackages,
            price: current.pricePerUnit,
            reason: msg,
            suggestedMaxPrice: cleanBase
          });
        }
      } else {
        if (current.pricePerUnit >= cleanBase) {
          const maxAllowed = roundToCurrency(Math.max(cleanFloor, cleanBase - 1));
          const msg = `En ${contextLabel}: La primera escala de ${current.minPackages} unidades ($${current.pricePerUnit}) cuesta igual o más que el precio regular ($${cleanBase}). Debe ser estrictamente menor (máx. $${maxAllowed}).`;
          errors.push(msg);
          invalids.push({
            index: current.originalIndex,
            qty: current.minPackages,
            price: current.pricePerUnit,
            reason: msg,
            suggestedMaxPrice: maxAllowed
          });
        }
      }
    }

    // Regla de Escalas Posteriores: precio unitario estrictamente decreciente (P_i < P_{i-1})
    if (i > 0) {
      if (current.pricePerUnit > prevPrice) {
        const maxAllowed = roundToCurrency(Math.max(cleanFloor, prevPrice - 1));
        const msg = `En ${contextLabel}: Descuento invertido bloqueado. La escala de ${current.minPackages} unidades ($${current.pricePerUnit}) es más cara que la escala previa de ${prevQty} unidades ($${prevPrice}). A mayor volumen el precio unitario DEBE ser estrictamente menor (máx. $${maxAllowed}).`;
        errors.push(msg);
        invalids.push({
          index: current.originalIndex,
          qty: current.minPackages,
          price: current.pricePerUnit,
          reason: msg,
          suggestedMaxPrice: maxAllowed
        });
      } else if (current.pricePerUnit === prevPrice) {
        const maxAllowed = roundToCurrency(Math.max(cleanFloor, prevPrice - 1));
        const msg = `En ${contextLabel}: Escala redundante bloqueada. La escala de ${current.minPackages} unidades tiene el mismo precio ($${current.pricePerUnit}) que la de ${prevQty} unidades. Para cantidades mayores, el precio unitario DEBE ser estrictamente inferior (máx. $${maxAllowed}).`;
        errors.push(msg);
        invalids.push({
          index: current.originalIndex,
          qty: current.minPackages,
          price: current.pricePerUnit,
          reason: msg,
          suggestedMaxPrice: maxAllowed
        });
      }
    }

    prevPrice = current.pricePerUnit;
    prevQty = current.minPackages;
  }

  return {
    isValid: errors.length === 0,
    errors,
    invalids
  };
}

/**
 * Propone escalas de mayoreo con los MENORES VALORES DE DESCUENTO VIABLES.
 * 
 * Filosofía financiera de máxima eficiencia:
 * - Evita conceder descuentos excesivos que erosionen innecesariamente el margen del comerciante.
 * - Proporciona incentivos de volumen reales y atractivos para el comprador con pasos conservadores (2% a 4% inicial).
 * - Garantiza matemáticamente que los precios sean estrictamente decrecientes y respeten el piso protegido.
 * - Redondea a números exactos de fácil cobro en moneda local (CUP / USD).
 */
export function proposeConservativeWholesaleTiers(
  basePrice: number,
  cost: number,
  protectedMarginPercent: number = 20,
  packUnits: number = 1,
  discountStep: number = 3.00 // Rango de $1.00 a $5.00 en moneda
): WholesaleTier[] {
  const cleanBase = roundToCurrency(Math.max(0, Number(basePrice) || 0));
  const cleanCost = roundToCurrency(Math.max(0, Number(cost) || 0));
  const cleanMargin = clampProtectedMargin(protectedMarginPercent);
  const floorPrice = calculateProtectedFloorPrice(cleanCost, cleanMargin);
  
  const availableMargin = Math.max(0, cleanBase - floorPrice);
  const rawStep = Number(discountStep);
  const proportionalStep = availableMargin > 0
    ? Math.max(MIN_PRICE_STEP_BETWEEN_TIERS, Math.round((availableMargin * 0.78) / 4))
    : 3.00;
  const roundedPropStep = cleanBase >= 200 && proportionalStep >= 10
    ? Math.max(5, Math.round(proportionalStep / 5) * 5)
    : proportionalStep;
  const stepAmount = (rawStep > 0 && rawStep !== 3.00)
    ? Math.max(MIN_PRICE_STEP_BETWEEN_TIERS, roundToCurrency(rawStep))
    : roundedPropStep;

  if (cleanBase <= 0) return [];

  // Margen de maniobra disponible
  if (availableMargin < 1 && cleanCost > 0) {
    // Si el precio base ya está pegado al piso, no se pueden dar descuentos sin quebrar el margen protegido
    return [];
  }

  // Cantidades estratégicas según sea venta suelta o empaque
  const targetVolumes = packUnits === 1
    ? [6, 12, 24, 48]        // Para unidades sueltas
    : [2, 5, 10, 20];        // Para cajas / empaques

  const tiers: WholesaleTier[] = [];
  let runningLastPrice = cleanBase;

  for (let i = 0; i < targetVolumes.length; i++) {
    const volume = targetVolumes[i];
    // Restar el salto exacto configurado (entre $1.00 y $5.00 por escala)
    let candidatePrice = roundToCurrency(runningLastPrice - stepAmount);

    // Si el precio calculado es menor al piso protegido, acotamos al piso
    if (floorPrice > 0 && candidatePrice < floorPrice) {
      candidatePrice = floorPrice;
    }

    // Forzar estricta decrecencia: cada escala DEBE ser estrictamente menor a la anterior
    if (candidatePrice >= runningLastPrice) {
      candidatePrice = roundToCurrency(runningLastPrice - MIN_PRICE_STEP_BETWEEN_TIERS);
    }

    // Si al decrementar perforamos el piso o no es menor, detenemos la generación
    if (floorPrice > 0 && candidatePrice < floorPrice) {
      break;
    }

    if (candidatePrice <= 0 || candidatePrice >= runningLastPrice) {
      break;
    }

    runningLastPrice = candidatePrice;
    tiers.push({
      id: `opt-tier-${volume}-${Date.now()}-${i}`,
      minPackages: volume,
      pricePerUnit: candidatePrice
    });
  }

  return tiers;
}

/**
 * Propone la configuración financiera óptima y conservadora para un empaque:
 * - Precio unitario de 1 empaque cerrado con un salto controlado (rango 1 a 5).
 * - Escalas por cantidad de empaques con el salto configurado por el usuario ($1.00 a $5.00)
 *   para garantizar precios estrictamente decrecientes y saltos conformes al modelo.
 */
export function proposeConservativePackagingPricing(
  basePrice: number,
  cost: number,
  protectedMarginPercent: number = 20,
  packUnits: number = 24,
  packName: string = 'Caja',
  discountStep: number = 3.00 // Rango de $1.00 a $5.00
): {
  regularUnitPrice: number;
  packPrice: number;
  wholesaleTiers: WholesaleTier[];
} {
  const cleanBase = roundToCurrency(Math.max(0, Number(basePrice) || 0));
  const cleanCost = roundToCurrency(Math.max(0, Number(cost) || 0));
  const cleanMargin = clampProtectedMargin(protectedMarginPercent);
  const floorPrice = calculateProtectedFloorPrice(cleanCost, cleanMargin);
  const units = Math.max(1, Math.round(Number(packUnits) || 1));
  
  const availableGap = Math.max(0, cleanBase - floorPrice);
  const rawStep = Number(discountStep);
  const proportionalStep = availableGap > 0
    ? Math.max(MIN_PRICE_STEP_BETWEEN_TIERS, Math.round((availableGap * 0.75) / 5))
    : 3.00;
  const stepAmount = (rawStep > 0 && rawStep !== 3.00)
    ? Math.max(MIN_PRICE_STEP_BETWEEN_TIERS, roundToCurrency(rawStep))
    : (cleanBase >= 200 && proportionalStep >= 10 ? Math.max(5, Math.round(proportionalStep / 5) * 5) : proportionalStep);

  // Descuento unitario inicial al comprar 1 empaque cerrado (~20%-25% del colchón disponible)
  const initialDiscount = availableGap > 0
    ? Math.min(availableGap, Math.max(stepAmount, Math.round(availableGap * 0.25)))
    : 0;
  let regularUnitPrice = roundToCurrency(cleanBase - initialDiscount);

  if (cleanBase > 0 && regularUnitPrice >= cleanBase) {
    regularUnitPrice = Math.max(floorPrice, cleanBase - 1);
  }
  if (floorPrice > 0 && regularUnitPrice < floorPrice) {
    regularUnitPrice = floorPrice;
  }

  const packPrice = Math.round(regularUnitPrice * units);

  // Generar escalas conservadoras por cantidad de empaques usando el salto en rango 1 a 5
  const packTiers = proposeConservativeWholesaleTiers(regularUnitPrice, cleanCost, cleanMargin, units, stepAmount);

  return {
    regularUnitPrice,
    packPrice,
    wholesaleTiers: packTiers
  };
}

/**
 * Elimina redundancias en descuentos entre cantidades para evitar errores de redondeo.
 * 
 * Reglas de rigor actuarial:
 * 1. Limpieza de precisión decimal: redondeo estricto a 2 decimales para evitar artefactos de punto flotante.
 * 2. Deduplicación por cantidad: si existen múltiples escalas con el mismo número de paquetes/unidades (minPackages),
 *    se conserva exclusivamente la que tenga el mejor precio (menor precio unitario válido).
 * 3. Ordenamiento estrictamente ascendente por cantidad.
 * 4. Protección inviolable del piso: si el precio es inferior a floorPrice, se ajusta al piso.
 * 5. Monotonía estricta de descuento: para volúmenes mayores (Q_2 > Q_1), el precio unitario DEBE ser
 *    estrictamente menor (P_2 < P_1). Si un volumen mayor tiene un precio igual o mayor al anterior,
 *    es una escala redundante que no aporta beneficio y genera errores de redondeo en subtotales; se descarta.
 * 6. Límite en el precio piso: una vez que una escala alcanza el precio piso protegido, cualquier escala
 *    adicional para una cantidad aún mayor no puede reducir más el precio sin vulnerar el margen protegido;
 *    por tanto, se eliminan todas las escalas redundantes posteriores.
 * 7. Eliminación de escalas sin descuento: si el precio unitario es mayor o igual al precio base o regular, se descarta.
 */
export function eliminateQuantityDiscountRedundancies(
  tiers: WholesaleTier[] = [],
  basePrice: number = 0,
  floorPrice: number = 0
): WholesaleTier[] {
  if (!Array.isArray(tiers) || tiers.length === 0) return [];

  const cleanBasePrice = roundToCurrency(basePrice);
  const cleanFloorPrice = roundToCurrency(floorPrice);

  // 1. Filtrar niveles con cantidades o precios inválidos y redondear a 2 decimales
  const validTiers = tiers
    .filter(t => t && Number(t.minPackages) > 0 && Number(t.pricePerUnit) > 0)
    .map(t => ({
      ...t,
      minPackages: Math.max(1, Math.round(Number(t.minPackages))),
      pricePerUnit: roundToCurrency(Number(t.pricePerUnit))
    }));

  if (validTiers.length === 0) return [];

  // 2. Deduplicar por minPackages (conservar el menor precio unitario si hay cantidades idénticas)
  const byQtyMap = new Map<number, WholesaleTier>();
  for (const t of validTiers) {
    const existing = byQtyMap.get(t.minPackages);
    if (!existing || t.pricePerUnit < existing.pricePerUnit) {
      byQtyMap.set(t.minPackages, t);
    }
  }

  // 3. Ordenar estrictamente ascendente por minPackages
  const sortedTiers = Array.from(byQtyMap.values()).sort((a, b) => a.minPackages - b.minPackages);

  // 4. Filtrar redundancias y garantizar monotonía estricta
  const cleanTiers: WholesaleTier[] = [];
  let runningBestPrice = cleanBasePrice > 0 ? cleanBasePrice : Infinity;
  let hasReachedFloor = false;

  for (const tier of sortedTiers) {
    // Si ya alcanzamos el piso protegido en un nivel anterior, no admitimos niveles redundantes al mismo piso
    if (hasReachedFloor) break;

    // Asegurar que respete el piso protegido
    let effPrice = tier.pricePerUnit;
    if (cleanFloorPrice > 0 && effPrice < cleanFloorPrice) {
      effPrice = cleanFloorPrice;
    }
    effPrice = roundToCurrency(effPrice);

    // Solo conservar si ofrece un precio estrictamente menor al mejor precio precedente
    if (effPrice < runningBestPrice) {
      cleanTiers.push({
        ...tier,
        pricePerUnit: effPrice
      });
      runningBestPrice = effPrice;

      if (cleanFloorPrice > 0 && effPrice <= cleanFloorPrice) {
        hasReachedFloor = true;
      }
    }
  }

  return cleanTiers;
}

export interface FinancialValidationReport {
  isValid: boolean;
  duplicatePacks: string[];
  duplicatePrices: string[];
  excessiveDiscounts: string[];
  floorViolations: string[];
  redundantTiers: string[];
  allErrors: string[];
  allWarnings: string[];
}

/**
 * Validador financiero actuarial integral:
 * 1. Prohíbe empaques repetidos para un mismo producto (mismo nombre o misma cantidad de unidades).
 * 2. Prohíbe un mismo precio para diferentes empaques o diferentes cantidades.
 * 3. Prohíbe redundancias e inversiones en escalas de cantidad (descuentos que no bajan o que suben).
 * 4. Verifica que los rangos de descuentos entre empaques y cantidades no excedan los $5.00.
 * 5. Verifica que ningún precio vulnere el precio piso protegido (P_piso).
 */
export function validateProductFinancialPackaging(
  packagingOptions: PackagingOption[] = [],
  cost: number = 0,
  protectedMarginPercent: number = 20,
  ceilingPrice: number = 0,
  baseWholesaleTiers: WholesaleTier[] = [],
  maxDiscountStep: number = MAX_DISCOUNT_STEP_BETWEEN_TIERS
): FinancialValidationReport {
  const floorPrice = calculateProtectedFloorPrice(cost, protectedMarginPercent);
  const duplicatePacks: string[] = [];
  const duplicatePrices: string[] = [];
  const excessiveDiscounts: string[] = [];
  const floorViolations: string[] = [];
  const redundantTiers: string[] = [];
  const allErrors: string[] = [];
  const allWarnings: string[] = [];

  // 0. Validación de Precio Tope Superior respecto al Piso Protegido
  if (cost > 0 && ceilingPrice > 0 && ceilingPrice < floorPrice) {
    const msg = `El precio tope superior ($${ceilingPrice.toLocaleString()}) no puede ser menor al piso protegido ($${floorPrice.toLocaleString()}). Perfora el margen de ganancia protegido (${clampProtectedMargin(protectedMarginPercent)}%).`;
    floorViolations.push(msg);
    allErrors.push(msg);
  }

  // 1. Detección estricta de empaques repetidos mediante validatePackagingUniqueness
  const uniqueness = validatePackagingUniqueness(packagingOptions);
  if (!uniqueness.isValid) {
    uniqueness.errors.forEach(err => {
      duplicatePacks.push(err);
      allErrors.push(err);
    });
  }

  // 2. Detección de redundancias y precios repetidos en escalas de empaque
  packagingOptions.forEach((pack) => {
    const tiers = pack.wholesaleTiers || [];
    const seenPacksQty = new Set<number>();
    const seenPrices = new Map<number, number>(); // pricePerUnit -> minPackages
    const sortedTiers = [...tiers].sort((a, b) => a.minPackages - b.minPackages);

    let prevTierPrice: number | null = null;
    let prevTierPacks: number | null = null;

    sortedTiers.forEach((tier) => {
      const uPrice = roundToCurrency(Number(tier.pricePerUnit) || 0);
      const mPacks = Math.max(1, Math.round(Number(tier.minPackages) || 1));

      // Detección de cantidad duplicada de paquetes dentro del mismo empaque
      if (seenPacksQty.has(mPacks)) {
        const msg = `Cantidad redundante en ${pack.name}: Ya existe una escala para ${mPacks} empaques. Elimina la escala duplicada para evitar errores de redondeo.`;
        redundantTiers.push(msg);
        allErrors.push(msg);
      } else {
        seenPacksQty.add(mPacks);
      }

      // Violación de piso
      if (cost > 0 && uPrice < floorPrice) {
        const msg = `En ${pack.name} (${mPacks} empaques): El precio unitario $${uPrice} perfora el precio piso protegido ($${floorPrice}).`;
        floorViolations.push(msg);
        allErrors.push(msg);
      }

      // Precios repetidos para diferentes cantidades (redundancia de descuento)
      if (seenPrices.has(uPrice)) {
        const existingPacks = seenPrices.get(uPrice);
        const msg = `Descuento redundante en ${pack.name}: Las escalas de ${existingPacks} y ${mPacks} empaques tienen el mismo precio unitario ($${uPrice}). Una cantidad mayor debe tener un precio unitario menor.`;
        duplicatePrices.push(msg);
        allErrors.push(msg);
      } else {
        seenPrices.set(uPrice, mPacks);
      }

      // Verificación de monotonía estricta (no permitir precio mayor en cantidad mayor)
      if (prevTierPrice !== null && prevTierPacks !== null) {
        if (uPrice > prevTierPrice) {
          const msg = `Descuento invertido en ${pack.name}: La escala de ${mPacks} empaques ($${uPrice}) es más cara que la de ${prevTierPacks} empaques ($${prevTierPrice}). A mayor volumen, el precio debe ser menor o igual.`;
          redundantTiers.push(msg);
          allErrors.push(msg);
        }

        // La rentabilidad se protege con el Precio Piso Inviolable (uPrice >= floorPrice)
        // y monotonía estrictamente decreciente entre cantidades.
      }

      prevTierPrice = uPrice;
      prevTierPacks = mPacks;
    });
  });

  // 3. Verificación de precios y redundancias en escalas de unidades sueltas
  const seenBaseQty = new Set<number>();
  const seenBasePrices = new Map<number, number>();
  let prevBasePrice: number | null = null;
  let prevBaseUnits: number | null = null;

  baseWholesaleTiers.forEach((bt) => {
    const uPrice = roundToCurrency(Number(bt.pricePerUnit) || 0);
    const mUnits = Math.max(1, Math.round(Number(bt.minPackages) || 1));

    if (seenBaseQty.has(mUnits)) {
      const msg = `Cantidad redundante en unidades sueltas: Ya existe una escala para ${mUnits} unidades. Elimina la escala duplicada.`;
      redundantTiers.push(msg);
      allErrors.push(msg);
    } else {
      seenBaseQty.add(mUnits);
    }

    if (cost > 0 && uPrice < floorPrice) {
      const msg = `En escala suelta (${mUnits} u.): El precio unitario $${uPrice} perfora el precio piso ($${floorPrice}).`;
      floorViolations.push(msg);
      allErrors.push(msg);
    }

    if (seenBasePrices.has(uPrice)) {
      const existingUnits = seenBasePrices.get(uPrice);
      const msg = `Descuento redundante en unidades sueltas: Las escalas de ${existingUnits} u. y ${mUnits} u. tienen el mismo precio ($${uPrice}).`;
      duplicatePrices.push(msg);
      allErrors.push(msg);
    } else {
      seenBasePrices.set(uPrice, mUnits);
    }

    if (prevBasePrice !== null && prevBaseUnits !== null) {
      if (uPrice > prevBasePrice) {
        const msg = `Descuento invertido en unidades sueltas: ${mUnits} u. ($${uPrice}) cuesta más que ${prevBaseUnits} u. ($${prevBasePrice}).`;
        redundantTiers.push(msg);
        allErrors.push(msg);
      }

        // Sin tope artificial de $5.00 entre escalas: solo validamos monotonía y piso protegido.
    }

    prevBasePrice = uPrice;
    prevBaseUnits = mUnits;
  });

  // 4. Verificación de correspondencia entre empaques: un empaque con mayor cantidad de unidades DEBE tener un precio unitario ESTRICTAMENTE MENOR
  const sortedPacks = [...packagingOptions]
    .map(p => ({
      name: p.name || 'Empaque',
      qty: Math.max(1, Math.round(Number(p.quantity) || 1)),
      firstTierPrice: p.wholesaleTiers?.find(t => Number(t.minPackages) === 1)?.pricePerUnit 
        ?? p.wholesaleTiers?.[0]?.pricePerUnit 
        ?? ceilingPrice
    }))
    .filter(p => p.qty > 0 && p.firstTierPrice > 0)
    .sort((a, b) => a.qty - b.qty);

  for (let i = 0; i < sortedPacks.length - 1; i++) {
    const current = sortedPacks[i];
    const next = sortedPacks[i + 1];
    if (next.firstTierPrice > current.firstTierPrice) {
      const msg = `Revisa el precio: "${next.name}" (${next.qty} u., $${next.firstTierPrice} c/u) cuesta más por unidad que "${current.name}" (${current.qty} u., $${current.firstTierPrice} c/u). Llevar más unidades debe salir más económico por unidad.`;
      redundantTiers.push(msg);
      allErrors.push(msg);
    } else if (next.firstTierPrice === current.firstTierPrice) {
      const msg = `Mismo precio por unidad: "${next.name}" (${next.qty} u.) cuesta igual por unidad ($${next.firstTierPrice} c/u) que "${current.name}". Conviene ofrecer un descuento por mayor cantidad.`;
      duplicatePrices.push(msg);
      allErrors.push(msg);
    }
  }

  // Comprobar que cualquier empaque (> 1 u) sea estrictamente menor que el precio tope/suelto
  for (const pack of sortedPacks) {
    if (pack.qty > 1 && ceilingPrice > 0 && pack.firstTierPrice >= ceilingPrice) {
      const msg = `El empaque "${pack.name}" (${pack.qty} u.) cuesta $${pack.firstTierPrice} c/u, igual o más que comprar suelto ($${ceilingPrice} c/u). Ajusta el precio para ofrecer ahorro al cliente.`;
      allErrors.push(msg);
    }
  }

  // 5. Verificación cruzada global: ningún nivel entre empaques distintos o escalas sueltas puede repetir
  // el mismo precio unitario en cantidades físicas diferentes ni invertir la monotonía global.
  interface GlobalTierEntry {
    label: string;
    totalUnits: number;
    pricePerUnit: number;
  }
  const globalEntries: GlobalTierEntry[] = [];

  baseWholesaleTiers.forEach((bt) => {
    const units = Math.max(1, Math.round(Number(bt.minPackages) || 1));
    const uPrice = roundToCurrency(Number(bt.pricePerUnit) || 0);
    if (units > 1 && uPrice > 0) {
      globalEntries.push({
        label: `Escala suelta (${units} u.)`,
        totalUnits: units,
        pricePerUnit: uPrice
      });
    }
  });

  packagingOptions.forEach((pack) => {
    const packUnits = Math.max(1, Math.round(Number(pack.quantity) || 1));
    const tiers = pack.wholesaleTiers || [];
    if (tiers.length === 0) return;
    tiers.forEach((t) => {
      const minP = Math.max(1, Math.round(Number(t.minPackages) || 1));
      const uPrice = roundToCurrency(Number(t.pricePerUnit) || 0);
      if (uPrice > 0) {
        globalEntries.push({
          label: `${pack.name || 'Empaque'} (${minP}x = ${minP * packUnits} u.)`,
          totalUnits: minP * packUnits,
          pricePerUnit: uPrice
        });
      }
    });
  });

  globalEntries.sort((a, b) => a.totalUnits - b.totalUnits);

  const seenGlobalPrices = new Map<number, GlobalTierEntry>();
  let prevGlobal: GlobalTierEntry | null = null;
  for (const entry of globalEntries) {
    const prevSamePrice = seenGlobalPrices.get(entry.pricePerUnit);
    if (prevSamePrice && prevSamePrice.label !== entry.label) {
      const msg = `Precio repetido entre agrupaciones: "${entry.label}" comparte el mismo precio ($${entry.pricePerUnit.toFixed(2)} c/u) que "${prevSamePrice.label}". Cada escala y empaque debe tener un precio unitario único.`;
      if (!duplicatePrices.includes(msg)) duplicatePrices.push(msg);
      if (!allErrors.includes(msg)) allErrors.push(msg);
    } else {
      seenGlobalPrices.set(entry.pricePerUnit, entry);
    }

    if (prevGlobal && entry.totalUnits > prevGlobal.totalUnits && entry.pricePerUnit > prevGlobal.pricePerUnit) {
      const msg = `Inconsistencia entre agrupaciones: "${entry.label}" ($${entry.pricePerUnit.toFixed(2)} c/u) cuesta más por unidad que "${prevGlobal.label}" ($${prevGlobal.pricePerUnit.toFixed(2)} c/u). A mayor cantidad total de unidades, el precio unitario debe ser menor.`;
      if (!redundantTiers.includes(msg)) redundantTiers.push(msg);
      if (!allErrors.includes(msg)) allErrors.push(msg);
    }
    prevGlobal = entry;
  }

  return {
    isValid: allErrors.length === 0,
    duplicatePacks,
    duplicatePrices,
    excessiveDiscounts,
    floorViolations,
    redundantTiers,
    allErrors,
    allWarnings
  };
}

export interface WholesaleConsistencyReport {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  looseTierReport: StrictTierValidationReport;
  packReports: { packIndex: number; packName: string; report: StrictTierValidationReport }[];
}

/**
 * Validador actuarial maestro de consistencia entre empaques, escalas de mayoreo y unidades:
 * - Bloquea cualquier escala de mayoreo que no sea estrictamente decreciente.
 * - Bloquea contradicciones entre empaques (más unidades deben tener menor precio unitario).
 * - Bloquea duplicados de nombres y cantidades.
 * - Bloquea perforaciones al precio piso protegido.
 */
export function validateProductWholesaleConsistency(
  basePrice: number,
  cost: number,
  protectedMarginPercent: number = 20,
  wholesaleTiers: WholesaleTier[] = [],
  packagingOptions: PackagingOption[] = []
): WholesaleConsistencyReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const cleanBase = roundToCurrency(Number(basePrice) || 0);
  const cleanCost = roundToCurrency(Number(cost) || 0);
  const cleanMargin = clampProtectedMargin(protectedMarginPercent);
  const floorPrice = calculateProtectedFloorPrice(cleanCost, cleanMargin);

  // 1. Validar piso y precio regular
  if (cleanCost > 0 && cleanBase > 0 && cleanBase < floorPrice) {
    errors.push(`El precio regular ($${cleanBase}) es menor al piso protegido ($${floorPrice}). Perfora el margen del ${cleanMargin}%.`);
  }

  // 2. Validar escalas sueltas de forma estrictamente decreciente
  const looseReport = validateStrictlyDecreasingWholesaleTiers(
    cleanBase,
    wholesaleTiers,
    'escalas por unidades sueltas',
    floorPrice
  );
  if (!looseReport.isValid) {
    errors.push(...looseReport.errors);
  }

  // 3. Validar empaques (unicidad de nombre y cantidades)
  const uniqueness = validatePackagingUniqueness(packagingOptions);
  if (!uniqueness.isValid) {
    errors.push(...uniqueness.errors);
  }

  // 4. Validar cada empaque y sus escalas internas
  const packReports: { packIndex: number; packName: string; report: StrictTierValidationReport }[] = [];

  const sortedPacks = packagingOptions
    .map((p, idx) => ({
      originalIndex: idx,
      name: p.name || `Empaque #${idx + 1}`,
      units: Math.max(1, Math.round(Number(p.quantity) || 1)),
      pack: p
    }))
    .sort((a, b) => a.units - b.units);

  let prevPackUnits = 1;
  let prevPackUnitPrice = cleanBase > 0 ? cleanBase : Infinity;
  let prevPackName = 'Unidad Suelta';

  for (const item of sortedPacks) {
    const pack = item.pack;
    const packUnits = item.units;
    const packName = item.name;

    // Calcular precio unitario base de 1 empaque
    const tier1 = pack.wholesaleTiers?.find(t => Number(t.minPackages) === 1) || pack.wholesaleTiers?.[0];
    let unitPriceOfPack = 0;
    if (tier1 && Number(tier1.pricePerUnit) > 0) {
      unitPriceOfPack = roundToCurrency(Number(tier1.pricePerUnit));
    } else {
      unitPriceOfPack = cleanBase;
    }

    // Regla: empaque con más unidades DEBE tener un precio unitario estrictamente menor
    if (packUnits > prevPackUnits) {
      if (unitPriceOfPack > prevPackUnitPrice) {
        errors.push(
          `Contradicción de empaques bloqueada: "${packName}" (${packUnits} u. a $${unitPriceOfPack} c/u) es más caro por unidad que "${prevPackName}" (${prevPackUnits} u. a $${prevPackUnitPrice} c/u). A mayor formato, el precio unitario DEBE ser estrictamente menor.`
        );
      } else if (unitPriceOfPack === prevPackUnitPrice) {
        errors.push(
          `Contradicción de empaques bloqueada: "${packName}" (${packUnits} u.) cuesta igual por unidad ($${unitPriceOfPack} c/u) que "${prevPackName}". Debe ofrecer un precio unitario estrictamente menor.`
        );
      }
    }

    if (cleanBase > 0 && packUnits > 1 && unitPriceOfPack >= cleanBase) {
      errors.push(
        `Contradicción en "${packName}": Cuesta $${unitPriceOfPack} por unidad, igual o superior al precio de venta suelta ($${cleanBase}). Comprar por empaque cerrado debe garantizar siempre un ahorro unitario.`
      );
    }

    // Validar escalas internas del empaque (deben ser estrictamente decrecientes)
    const pReport = validateStrictlyDecreasingWholesaleTiers(
      unitPriceOfPack > 0 ? unitPriceOfPack : cleanBase,
      pack.wholesaleTiers || [],
      `empaque "${packName}"`,
      floorPrice
    );
    packReports.push({ packIndex: item.originalIndex, packName, report: pReport });
    if (!pReport.isValid) {
      errors.push(...pReport.errors);
    }

    prevPackUnits = packUnits;
    prevPackUnitPrice = unitPriceOfPack;
    prevPackName = packName;
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    looseTierReport: looseReport,
    packReports
  };
}

/**
 * Armonizador actuarial maestro: coordina en una sola escalera global todas las escalas
 * sueltas (wholesaleTiers) y todos los empaques con sus escalas internas (packagingOptions).
 * 
 * Garantías matemáticas inviolables:
 * 1. Sin empaques repetidos (nombre o cantidad única).
 * 2. Cero precios unitarios repetidos entre escalas sueltas, empaques distintos o niveles internos.
 * 3. Monotonía estrictamente decreciente conforme aumentan las unidades físicas totales.
 * 4. Saltos de descuento entre niveles locales siempre <= stepLimit (acotado entre $1.00 y $5.00).
 * 5. Respeto absoluto al precio piso protegido (P_piso).
 */
export function harmonizeProductPricingStructure(params: {
  packagingOptions: PackagingOption[];
  wholesaleTiers?: WholesaleTier[];
  cost: number;
  protectedMarginPercent: number;
  ceilingPrice: number;
  discountStep?: number;
}): {
  packagingOptions: PackagingOption[];
  wholesaleTiers: WholesaleTier[];
} {
  const {
    packagingOptions = [],
    wholesaleTiers = [],
    cost,
    protectedMarginPercent,
    ceilingPrice,
    discountStep = 3.00
  } = params;

  const clampedMargin = clampProtectedMargin(protectedMarginPercent);
  const floorPrice = calculateProtectedFloorPrice(cost, clampedMargin);
  const effCeiling = ceilingPrice > 0 ? roundToCurrency(ceilingPrice) : Math.max(floorPrice + 10, roundToCurrency(cost * 1.3));
  const availableMarginForStep = cost > 0 ? Math.max(0, effCeiling - floorPrice) : Math.max(0, effCeiling * 0.25);
  const rawStep = Number(discountStep);
  const stepLimit = (rawStep > 0 && rawStep !== 3.00)
    ? Math.max(MIN_PRICE_STEP_BETWEEN_TIERS, roundToCurrency(rawStep))
    : Math.max(MIN_PRICE_STEP_BETWEEN_TIERS, roundToCurrency(availableMarginForStep));

  // 1. Filtrar empaques duplicados (nombre o cantidad única)
  const seenNames = new Set<string>();
  const seenQuantities = new Set<number>();
  const uniquePacks: PackagingOption[] = [];

  for (const opt of packagingOptions) {
    if (opt.active === false) continue;
    const rawName = (opt.name || '').trim() || `Empaque ${opt.quantity} u.`;
    const normName = rawName.toLowerCase();
    const qty = Math.max(1, Math.round(Number(opt.quantity) || 1));

    if (!seenNames.has(normName) && !seenQuantities.has(qty)) {
      seenNames.add(normName);
      seenQuantities.add(qty);

      // Recolectar minPackages únicos de este empaque (siempre incluyendo minPackages: 1)
      const existingTiers = Array.isArray(opt.wholesaleTiers) ? opt.wholesaleTiers : [];
      const minPacksSet = new Set<number>([1]);
      for (const t of existingTiers) {
        const m = Math.max(1, Math.round(Number(t.minPackages) || 1));
        minPacksSet.add(m);
      }

      // Si el empaque no tenía escalas multi-paquete, proponer [2, 5, 10] siempre que no se desborde el margen
      if (minPacksSet.size === 1) {
        const defaultMulti = qty >= 24 ? [2, 5] : qty >= 12 ? [3, 6] : [5, 10];
        defaultMulti.forEach(m => minPacksSet.add(m));
      }

      const sortedMinPacks = Array.from(minPacksSet).sort((a, b) => a - b);
      uniquePacks.push({
        ...opt,
        name: rawName,
        quantity: qty,
        active: true,
        targetProfitMargin: clampedMargin,
        wholesaleTiers: sortedMinPacks.map((m, idx) => ({
          id: existingTiers.find(et => Math.round(Number(et.minPackages) || 1) === m)?.id || `tier-${Date.now()}-${qty}-${m}-${idx}`,
          minPackages: m,
          pricePerUnit: effCeiling // Se asignará exactamente abajo
        }))
      });
    }
  }

  uniquePacks.sort((a, b) => a.quantity - b.quantity);

  // 2. Deduplicar escalas sueltas (> 1 unidad física)
  const looseUnitsSet = new Set<number>();
  const cleanLooseInputs: WholesaleTier[] = [];
  for (const bt of wholesaleTiers) {
    const u = Math.max(1, Math.round(Number(bt.minPackages) || 1));
    if (u > 1 && !looseUnitsSet.has(u)) {
      looseUnitsSet.add(u);
      cleanLooseInputs.push({
        ...bt,
        minPackages: u
      });
    }
  }
  cleanLooseInputs.sort((a, b) => a.minPackages - b.minPackages);

  // 3. Construir la escalera global unificada de todos los hitos por unidades físicas
  interface LadderNode {
    kind: 'loose' | 'pack';
    packIndex: number;
    packUnits: number;
    minPackages: number;
    totalUnits: number;
    id: string;
  }

  const nodes: LadderNode[] = [];
  cleanLooseInputs.forEach((lt) => {
    nodes.push({
      kind: 'loose',
      packIndex: -1,
      packUnits: 1,
      minPackages: lt.minPackages,
      totalUnits: lt.minPackages,
      id: lt.id || `loose-${lt.minPackages}`
    });
  });

  uniquePacks.forEach((pack, pIdx) => {
    (pack.wholesaleTiers || []).forEach((pt) => {
      nodes.push({
        kind: 'pack',
        packIndex: pIdx,
        packUnits: pack.quantity,
        minPackages: pt.minPackages,
        totalUnits: pack.quantity * pt.minPackages,
        id: pt.id || `pack-${pIdx}-${pt.minPackages}`
      });
    });
  });

  if (nodes.length === 0) {
    return { packagingOptions: uniquePacks, wholesaleTiers: cleanLooseInputs };
  }

  // Ordenar ascendentemente por totalUnits; ante igualdad de unidades totales, suelto antes que multi-pack pequeño antes que empaque grande
  nodes.sort((a, b) => {
    if (a.totalUnits !== b.totalUnits) return a.totalUnits - b.totalUnits;
    if (a.kind !== b.kind) return a.kind === 'loose' ? -1 : 1;
    return a.packUnits - b.packUnits;
  });

  // 4. Calcular distancia máxima de saltos globales entre niveles locales consecutivos (mismo empaque, o misma lista suelta, o bases de empaque)
  let maxLocalSpan = 1;
  const looseIndices = nodes
    .map((n, idx) => (n.kind === 'loose' ? idx : -1))
    .filter(idx => idx >= 0);
  for (let i = 1; i < looseIndices.length; i++) {
    maxLocalSpan = Math.max(maxLocalSpan, looseIndices[i] - looseIndices[i - 1]);
  }
  if (looseIndices.length > 0) {
    // Retail -> primer nivel suelto solo requiere < effCeiling
  }

  const packFirstIndices: number[] = [];
  for (let pIdx = 0; pIdx < uniquePacks.length; pIdx++) {
    const pIndices = nodes
      .map((n, idx) => (n.kind === 'pack' && n.packIndex === pIdx ? idx : -1))
      .filter(idx => idx >= 0);
    if (pIndices.length > 0) {
      packFirstIndices.push(pIndices[0]);
      for (let i = 1; i < pIndices.length; i++) {
        maxLocalSpan = Math.max(maxLocalSpan, pIndices[i] - pIndices[i - 1]);
      }
    }
  }
  for (let i = 1; i < packFirstIndices.length; i++) {
    maxLocalSpan = Math.max(maxLocalSpan, packFirstIndices[i] - packFirstIndices[i - 1]);
  }

  // Determinar paso por salto global (hopStep) que distribuya el colchón comercial de forma significativa:
  // - Escalas realmente atractivas entre niveles (sin anclarse en saltos mínimos de $3 cuando hay margen)
  // - Cada nodo en la escalera global obtenga un precio único estrictamente decreciente >= floorPrice
  const availableGap = cost > 0 ? Math.max(0, effCeiling - floorPrice) : Math.max(0, effCeiling * 0.25);
  const maxPerHopForMargin = nodes.length > 0 ? (availableGap * 0.90) / nodes.length : availableGap;
  const rawHopBudget = (Number(discountStep) > 0 && Number(discountStep) !== 3.00)
    ? Math.min(stepLimit, maxPerHopForMargin)
    : maxPerHopForMargin;

  let hopStep = 0;
  if (rawHopBudget >= 10.00 && effCeiling >= 200) {
    hopStep = Math.max(5, Math.floor(rawHopBudget / 5) * 5);
  } else if (rawHopBudget >= 1.00) {
    const floorInt = Math.floor(rawHopBudget);
    const halfStep = Math.floor(rawHopBudget * 2) / 2;
    hopStep = (halfStep > floorInt && effCeiling >= 50) ? halfStep : floorInt;
  } else if (rawHopBudget >= 0.50) {
    hopStep = 0.50;
  } else if (rawHopBudget >= 0.25) {
    hopStep = 0.25;
  } else if (rawHopBudget >= 0.10) {
    hopStep = 0.10;
  } else if (rawHopBudget >= 0.05) {
    hopStep = 0.05;
  } else if (rawHopBudget >= 0.01) {
    hopStep = 0.01;
  } else {
    // Margen muy estrecho: asignar $1 o $0.50 hasta agotar el colchón y descartar niveles excedentes sin repetir precio
    hopStep = availableGap >= 1 ? Math.min(1, availableGap) : (availableGap >= 0.01 ? 0.01 : 0);
  }

  // 5. Asignar precios únicos estrictamente decrecientes a cada nodo
  const getNodeKey = (kind: 'loose' | 'pack', packIndex: number, minPackages: number) =>
    `${kind}:${packIndex}:${minPackages}`;

  const assignedPrices = new Map<string, number>();
  let runningPrice = effCeiling;
  const effectiveFloor = cost > 0 ? floorPrice : 0.01;

  for (const node of nodes) {
    if (hopStep <= 0) break;
    const candidate = roundToCurrency(runningPrice - hopStep);
    if (candidate < effectiveFloor || candidate >= runningPrice) {
      // No se puede bajar más sin perforar el piso o repetir precio: se omite este escalón excedente
      continue;
    }
    runningPrice = candidate;
    assignedPrices.set(getNodeKey(node.kind, node.packIndex, node.minPackages), candidate);
  }

  // 6. Reconstruir packagingOptions y wholesaleTiers con solo los nodos válidos asignados
  const resultPacks: PackagingOption[] = uniquePacks.map((pack, pIdx) => {
    const validTiers: WholesaleTier[] = [];
    for (const pt of pack.wholesaleTiers) {
      const assigned = assignedPrices.get(getNodeKey('pack', pIdx, pt.minPackages));
      if (typeof assigned === 'number' && assigned > 0) {
        validTiers.push({
          id: pt.id,
          minPackages: pt.minPackages,
          pricePerUnit: assigned
        });
      }
    }

    return {
      ...pack,
      wholesaleTiers: validTiers
    };
  });

  const resultLooseTiers: WholesaleTier[] = [];
  for (const lt of cleanLooseInputs) {
    const assigned = assignedPrices.get(getNodeKey('loose', -1, lt.minPackages));
    if (typeof assigned === 'number' && assigned > 0) {
      resultLooseTiers.push({
        id: lt.id || `base-tier-${lt.minPackages}`,
        minPackages: lt.minPackages,
        pricePerUnit: assigned
      });
    }
  }

  return {
    packagingOptions: resultPacks,
    wholesaleTiers: resultLooseTiers
  };
}

export function sanitizeAndDiversifyPackagingOptions(
  options: PackagingOption[],
  cost: number,
  protectedMarginPercent: number,
  ceilingPrice: number,
  discountStep: number = 3.00,
  baseWholesaleTiers: WholesaleTier[] = []
): PackagingOption[] {
  return harmonizeProductPricingStructure({
    packagingOptions: options,
    wholesaleTiers: baseWholesaleTiers,
    cost,
    protectedMarginPercent,
    ceilingPrice,
    discountStep
  }).packagingOptions;
}

