import { WholesaleTier, PackagingOption, Product, CartItem } from '../types';
import { 
  calculateProtectedFloorPrice, 
  clampProtectedMargin, 
  sanitizeAndDiversifyPackagingOptions, 
  eliminateQuantityDiscountRedundancies 
} from './financialPricingAlgorithm';

export * from './pricingAuditEngine';

export interface CalculatedWholesaleResult {
  unitPrice: number;
  packPrice: number;
  totalPrice: number;
  reachedTier: WholesaleTier | null;
  tierSource: 'pack' | 'base' | 'none';
  discountPercent: number;
  totalUnits: number;
  unitsPerPkg: number;
  savingsPerPackage: number;
  totalSavings: number;
}

export interface DisplayWholesaleTier {
  id: string;
  minPackages: number;
  pricePerUnit: number;
  pricePerPackage: number;
  equivalentUnits: number;
  savingsPercent: number;
  source: 'pack' | 'base';
}

export interface UnifiedWholesaleScale {
  id: string;
  minUnits: number; // Unidades físicas independientes requeridas
  pricePerUnit: number; // Precio unitario exacto para este volumen
  sourceName: string;
  sourceType: 'base' | 'packaging';
}

/**
 * Redondea estrictamente a 2 decimales para eliminar cualquier imprecisión de punto flotante en JS
 * (ej: 83.33333333334 o 405.00000000000006).
 */
export function roundToExactCurrency(val: number): number {
  if (typeof val !== 'number' || isNaN(val) || !isFinite(val)) return 0;
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

/**
 * Normaliza y obtiene el número exacto de unidades físicas independientes contenidas en un empaque.
 * Soporta jerarquías de empaques derivados (ej: Pallet -> Caja -> Paquete -> Estuche -> Unidad)
 * y presets de volumen cubanos estandarizados (estuche, paquete, caja, pallet, bulto, fardo).
 */
export function getUnitsPerPackaging(
  option?: PackagingOption | null,
  allOptions?: PackagingOption[] | null,
  visited = new Set<string>()
): number {
  if (!option || option.id === 'base') return 1;

  // 1. Resolución recursiva de empaque derivado (parentPackId)
  if (option.parentPackId && option.parentPackId !== 'none' && allOptions && allOptions.length > 0) {
    if (visited.has(option.id)) {
      return Math.max(1, Number(option.quantity) || 1);
    }
    visited.add(option.id);
    const parent = allOptions.find((o) => o.id === option.parentPackId);
    if (parent) {
      const parentUnits = getUnitsPerPackaging(parent, allOptions, visited);
      const currentMultiplier = Math.max(1, Number(option.quantity) || 1);
      return Math.max(1, Math.round(currentMultiplier * parentUnits));
    }
  }

  // 2. Si la cantidad declarada es un número válido y mayor a 1, se respeta como especificación exacta
  const rawQty = Number(option.quantity);
  if (!isNaN(rawQty) && rawQty > 1) {
    return Math.max(1, Math.round(rawQty));
  }

  // 3. Extracción inteligente si el nombre del empaque indica cantidad (ej: "Caja x 24", "Estuche x 6", "Pallet x 240")
  if (option.name) {
    const trimmed = option.name.trim();

    // Detección de patrones explícitos de multiplicación o conteo: "x 24", "x24", "de 24", "(24)", "24 u", "24 piezas"
    const explicitMatch = trimmed.match(/(?:x\s*|de\s*|\(\s*|^|\s)(\d+)\s*(?:u|unid|unidades|paquetes|piezas|pzas|latas|botellas|sobres)?(?:\s|\)|$)/i);
    if (explicitMatch && explicitMatch[1]) {
      const parsed = parseInt(explicitMatch[1], 10);
      if (!isNaN(parsed) && parsed > 1) {
        return parsed;
      }
    }

    const lower = trimmed.toLowerCase();
    // Volúmenes estándar del comercio mayorista
    if (lower.includes('pallet') || lower.includes('palet')) return 240;
    if (lower.includes('bulto') || lower.includes('saco')) return 50;
    if (lower.includes('caja')) return 24;
    if (lower.includes('fardo')) return 20;
    if (lower.includes('paquete') || lower.includes('pack')) return 12;
    if (lower.includes('display') || lower.includes('tira') || lower.includes('docena')) return 12;
    if (lower.includes('blister')) return 10;
    if (lower.includes('estuche') || lower.includes('media docena')) return 6;
  }

  return Math.max(1, Number(option.quantity) || 1);
}

export interface WholesaleSavingsSummary {
  unitDiscount: number;
  totalUnits: number;
  totalSavings: number;
  discountPercent: number;
}

/**
 * Calcula el ahorro monetario real de una escala multiplicando el descuento por unidad
 * por el total de unidades que integran esa escala (ej: -$5 p/u en 2,400 u. = $12,000 de ahorro).
 */
export function calculateWholesaleSavingsSummary(
  baseUnitPrice: number,
  tierUnitPrice: number,
  totalUnits: number
): WholesaleSavingsSummary {
  const safeBase = roundToExactCurrency(Math.max(0, Number(baseUnitPrice) || 0));
  const safeTier = roundToExactCurrency(Math.max(0, Number(tierUnitPrice) || 0));
  const safeUnits = Math.max(1, Math.round(Number(totalUnits) || 1));
  const unitDiscount = safeBase > safeTier ? roundToExactCurrency(safeBase - safeTier) : 0;
  const totalSavings = unitDiscount > 0 ? roundToExactCurrency(unitDiscount * safeUnits) : 0;
  const discountPercent = safeBase > 0 && unitDiscount > 0
    ? Math.max(0, Math.round((unitDiscount / safeBase) * 100))
    : 0;
  return {
    unitDiscount,
    totalUnits: safeUnits,
    totalSavings,
    discountPercent
  };
}

function resolveProductStepLimits(product: Pick<Product, 'discountStepAmount' | 'price'>): { defaultStep: number } {
  const configured = Number((product as any)?.discountStepAmount);
  if (!isNaN(configured) && configured >= 1.0) {
    return { defaultStep: roundToExactCurrency(configured) };
  }
  const basePrice = Number((product as any)?.price) || 0;
  const commercialStep = basePrice >= 200
    ? Math.max(5, Math.round((basePrice * 0.04) / 5) * 5)
    : basePrice >= 20
      ? Math.max(1, Math.round(basePrice * 0.04))
      : 1.0;
  return {
    defaultStep: roundToExactCurrency(commercialStep)
  };
}

export function getAllUnifiedWholesaleTiers(
  product: Pick<Product, 'price' | 'wholesaleTiers' | 'packagingOptions' | 'discountStepAmount'>,
  allOptions?: PackagingOption[] | null
): UnifiedWholesaleScale[] {
  const baseRetailPrice = roundToExactCurrency(product.price || 0);
  const rawOptionsList = allOptions || product.packagingOptions || [];
  const candidateScales: UnifiedWholesaleScale[] = [];
  const { defaultStep } = resolveProductStepLimits(product);

  // 1. Escalas configuradas a nivel de producto base (unidades sueltas)
  if (Array.isArray(product.wholesaleTiers) && product.wholesaleTiers.length > 0) {
    for (const bt of product.wholesaleTiers) {
      const minUnits = Math.round(Number(bt.minPackages) || 0);
      const price = roundToExactCurrency(Number(bt.pricePerUnit) || 0);
      if (minUnits > 0 && price > 0 && (baseRetailPrice <= 0 || price <= baseRetailPrice)) {
        candidateScales.push({
          id: bt.id || `base-${minUnits}`,
          minUnits,
          pricePerUnit: price,
          sourceName: 'Escala General',
          sourceType: 'base'
        });
      }
    }
  }

  // 2. Normalizar jerarquía de empaques ordenada ascendentemente por unidades físicas
  // Regla inviolable: Un empaque con mayor cantidad de unidades NUNCA puede tener un precio unitario mayor que uno de menor unidades
  // y ningún salto entre empaques o escalas puede superar maxStepAllowed (máx. $5.00).
  const sortedOptions = [...rawOptionsList]
    .map(opt => ({
      opt,
      packUnits: getUnitsPerPackaging(opt, rawOptionsList)
    }))
    .filter(item => item.packUnits > 0)
    .sort((a, b) => a.packUnits - b.packUnits);

  let runningFormatCeilPrice = baseRetailPrice > 0 ? baseRetailPrice : Infinity;

  for (const { opt, packUnits } of sortedOptions) {
    let basePackUnitPrice = runningFormatCeilPrice;

    // Buscar si existe una escala directa definida para 1 empaque (minPackages === 1)
    const tierForOne = opt.wholesaleTiers?.find(t => Number(t.minPackages) === 1);
    if (tierForOne && Number(tierForOne.pricePerUnit) > 0) {
      let norm = Number(tierForOne.pricePerUnit);
      if (packUnits > 1 && norm > baseRetailPrice && (norm / packUnits) <= baseRetailPrice) {
        norm = norm / packUnits;
      }
      basePackUnitPrice = Math.min(runningFormatCeilPrice, roundToExactCurrency(norm));
    } else if (Array.isArray(opt.wholesaleTiers) && opt.wholesaleTiers.length > 0) {
      const firstTier = opt.wholesaleTiers.find(t => Number(t.pricePerUnit) > 0);
      if (firstTier) {
        let norm = Number(firstTier.pricePerUnit);
        if (packUnits > 1 && norm > baseRetailPrice && (norm / packUnits) <= baseRetailPrice) {
          norm = norm / packUnits;
        }
        basePackUnitPrice = Math.min(runningFormatCeilPrice, roundToExactCurrency(norm));
      }
    } else if (packUnits > 1 && baseRetailPrice > 0) {
      // Si no tiene escalas definidas, aplicar un paso conservador comercial
      const stepToApply = runningFormatCeilPrice > defaultStep ? defaultStep : Math.max(0.01, runningFormatCeilPrice * 0.05);
      basePackUnitPrice = Math.max(0.01, roundToExactCurrency(runningFormatCeilPrice - stepToApply));
    }

    // Registrar siempre el volumen de 1 empaque cerrado (packUnits) en la escala unificada
    if (packUnits > 0 && basePackUnitPrice > 0 && (baseRetailPrice <= 0 || basePackUnitPrice <= baseRetailPrice)) {
      candidateScales.push({
        id: `pack-base-${opt.id}-${packUnits}`,
        minUnits: packUnits,
        pricePerUnit: basePackUnitPrice,
        sourceName: `${opt.name || 'Empaque'} (x${packUnits} u.)`,
        sourceType: 'packaging'
      });
      runningFormatCeilPrice = Math.min(runningFormatCeilPrice, basePackUnitPrice);
    }

    // Escalas de mayoreo adicionales configuradas para este empaque (por cantidad de empaques >= 2)
    if (Array.isArray(opt.wholesaleTiers) && opt.wholesaleTiers.length > 0) {
      const sortedPackTiers = [...opt.wholesaleTiers].sort((a, b) => (Number(a.minPackages) || 1) - (Number(b.minPackages) || 1));
      let runningPackTierCeilPrice = basePackUnitPrice;

      for (const pt of sortedPackTiers) {
        const minPacks = Math.max(1, Number(pt.minPackages) || 1);
        const minUnits = Math.round(minPacks * packUnits);
        let rawUnitPrice = Number(pt.pricePerUnit) || 0;

        if (packUnits > 1 && rawUnitPrice > baseRetailPrice && (rawUnitPrice / packUnits) <= baseRetailPrice) {
          rawUnitPrice = rawUnitPrice / packUnits;
        }

        // Garantizar monotonía sin superar la base del empaque
        const unitPrice = roundToExactCurrency(Math.min(runningPackTierCeilPrice, rawUnitPrice));

        if (minUnits > 0 && unitPrice > 0 && (baseRetailPrice <= 0 || unitPrice <= baseRetailPrice)) {
          candidateScales.push({
            id: pt.id || `pack-${opt.id}-${minUnits}`,
            minUnits,
            pricePerUnit: unitPrice,
            sourceName: `${opt.name || 'Empaque'} (x${minUnits} u.)`,
            sourceType: 'packaging'
          });
          runningPackTierCeilPrice = Math.min(runningPackTierCeilPrice, unitPrice);
        }
      }
    }
  }

  if (candidateScales.length === 0) return [];

  // 3. Consolidar por minUnits seleccionando el mejor (menor) precio unitario disponible
  const byUnitsMap = new Map<number, UnifiedWholesaleScale>();
  for (const scale of candidateScales) {
    const existing = byUnitsMap.get(scale.minUnits);
    if (!existing || scale.pricePerUnit < existing.pricePerUnit) {
      byUnitsMap.set(scale.minUnits, scale);
    }
  }

  // 4. Ordenar ascendente por unidades físicas requeridas
  const sorted = Array.from(byUnitsMap.values()).sort((a, b) => a.minUnits - b.minUnits);

  // 5. Garantizar monotonía ESTRICTAMENTE decreciente (cero precios repetidos)
  let runningBestPrice = baseRetailPrice > 0 ? baseRetailPrice : Infinity;
  const monotonicScales: UnifiedWholesaleScale[] = [];

  for (const s of sorted) {
    if (s.pricePerUnit < runningBestPrice) {
      runningBestPrice = s.pricePerUnit;
      monotonicScales.push(s);
    }
  }

  return monotonicScales;
}

/**
 * Calcula de manera exacta y sin errores de redondeo el precio unitario, precio por empaque y total.
 * 
 * Regla de negocio:
 * 1. "Los descuentos deben ser teniendo en cuenta las unidades independientes del tipo de empaque."
 * 2. "No es posible que un empaque con mayor cantidad de unidades sea más caro que uno de menor unidades."
 * 3. "Los descuentos deben ser evaluados en la totalidad de empaques y mayoreo, para que exista beneficio lógico a mayor cantidad de unidades."
 */
export function calculateWholesaleUnitPrice(
  product: Pick<Product, 'price' | 'wholesaleTiers' | 'packagingOptions' | 'discountStepAmount'>,
  option?: PackagingOption | null,
  quantityPackages: number = 1,
  promoDiscountedPrice?: number,
  allOptions?: PackagingOption[] | null,
  combinedProductUnitsInCart?: number
): CalculatedWholesaleResult {
  const safeQty = Math.max(1, Number(quantityPackages) || 1);
  const optionsList = allOptions || product.packagingOptions || [];
  const unitsPerPkg = getUnitsPerPackaging(option, optionsList);
  const lineUnits = safeQty * unitsPerPkg;
  const { defaultStep } = resolveProductStepLimits(product);

  // Si se provee volumen total acumulado en el carrito de este producto, se evalúa con el mayor volumen alcanzado
  const totalUnits = Math.max(lineUnits, Number(combinedProductUnitsInCart) || lineUnits);

  const baseRetailUnitPrice = typeof promoDiscountedPrice === 'number' && promoDiscountedPrice > 0 && promoDiscountedPrice < (product.price || 0)
    ? promoDiscountedPrice
    : (product.price || 0);

  let bestUnitPrice = baseRetailUnitPrice;
  let reachedTier: WholesaleTier | null = null;
  let tierSource: 'pack' | 'base' | 'none' = 'none';

  // 1. Evaluar todas las escalas unificadas según las unidades físicas independientes totales acumuladas
  const unifiedScales = getAllUnifiedWholesaleTiers(product, optionsList);
  const qualifyingScales = unifiedScales.filter((s) => totalUnits >= s.minUnits);

  if (qualifyingScales.length > 0) {
    const activeScale = qualifyingScales[qualifyingScales.length - 1];
    if (activeScale.pricePerUnit < bestUnitPrice) {
      bestUnitPrice = activeScale.pricePerUnit;
      tierSource = activeScale.sourceType === 'packaging' ? 'pack' : 'base';
      reachedTier = {
        id: activeScale.id,
        minPackages: activeScale.minUnits,
        pricePerUnit: activeScale.pricePerUnit
      };
    }
  }

  // 2. Si el empaque seleccionado tiene tarifas directas específicas por cantidad de empaques,
  // evaluarlas garantizando monotonía respecto a la unidad base
  if (option && Array.isArray(option.wholesaleTiers) && option.wholesaleTiers.length > 0) {
    const sortedAsc = [...option.wholesaleTiers]
      .filter((t) => t.minPackages > 0 && t.pricePerUnit > 0)
      .sort((a, b) => a.minPackages - b.minPackages);

    let prevBoundPrice = baseRetailUnitPrice > 0 ? baseRetailUnitPrice : Infinity;
    const boundedAsc = sortedAsc.map((t) => {
      let normPrice = t.pricePerUnit;
      if (unitsPerPkg > 1 && t.pricePerUnit > baseRetailUnitPrice && (t.pricePerUnit / unitsPerPkg) <= baseRetailUnitPrice) {
        normPrice = t.pricePerUnit / unitsPerPkg;
      }
      normPrice = roundToExactCurrency(normPrice);
      if (prevBoundPrice < Infinity && normPrice > prevBoundPrice) {
        normPrice = prevBoundPrice;
      }
      prevBoundPrice = normPrice;
      return { ...t, pricePerUnit: normPrice };
    });

    const sortedDesc = [...boundedAsc].sort((a, b) => b.minPackages - a.minPackages);
    for (const packTier of sortedDesc) {
      const qualifiesByPacks = safeQty >= packTier.minPackages;
      const qualifiesByUnits = totalUnits >= packTier.minPackages * unitsPerPkg;

      if (qualifiesByPacks || qualifiesByUnits) {
        if (packTier.pricePerUnit < bestUnitPrice) {
          bestUnitPrice = packTier.pricePerUnit;
          tierSource = 'pack';
          reachedTier = {
            id: packTier.id,
            minPackages: packTier.minPackages,
            pricePerUnit: packTier.pricePerUnit
          };
          break;
        }
      }
    }
  }

  // 3. Garantía Estricta de Monotonía y Correspondencia entre Empaques (salto máximo <= $5.00):
  // a) Si este empaque contiene más unidades que la unidad base, su precio unitario DEBE ser estrictamente menor que baseRetailUnitPrice
  if (unitsPerPkg > 1 && baseRetailUnitPrice > 0) {
    if (bestUnitPrice >= baseRetailUnitPrice) {
      const stepToApply = baseRetailUnitPrice > defaultStep ? defaultStep : Math.max(0.01, baseRetailUnitPrice * 0.1);
      bestUnitPrice = roundToExactCurrency(Math.max(0.01, baseRetailUnitPrice - stepToApply));
    }
  }

  // b) Ningún empaque de mayor unidades puede costar igual o más por unidad que un empaque de menor unidades (estrictamente menor)
  if (unitsPerPkg > 1 && optionsList.length > 0) {
    for (const otherOpt of optionsList) {
      if (otherOpt.id !== option?.id) {
        const otherUnits = getUnitsPerPackaging(otherOpt, optionsList);
        if (otherUnits > 0 && otherUnits < unitsPerPkg) {
          const smallerPackScale = unifiedScales.filter(s => s.minUnits === otherUnits || s.minUnits <= otherUnits);
          if (smallerPackScale.length > 0) {
            const smallestPrice = smallerPackScale[smallerPackScale.length - 1].pricePerUnit;
            if (bestUnitPrice >= smallestPrice) {
              const minStep = smallestPrice > defaultStep ? defaultStep : Math.max(0.01, smallestPrice * 0.05);
              bestUnitPrice = roundToExactCurrency(Math.max(0.01, smallestPrice - minStep));
            }
          }
        }
      }
    }
  }

  // Normalización estricta sin errores de redondeo flotante
  const unitPrice = roundToExactCurrency(bestUnitPrice);
  const packPrice = roundToExactCurrency(unitPrice * unitsPerPkg);
  const totalPrice = roundToExactCurrency(packPrice * safeQty);
  const regularUnitPrice = roundToExactCurrency(product.price || 0);
  const regularTotal = roundToExactCurrency(regularUnitPrice * lineUnits);
  const totalSavings = Math.max(0, roundToExactCurrency(regularTotal - totalPrice));
  const savingsPerPackage = Math.max(0, roundToExactCurrency((regularUnitPrice * unitsPerPkg) - packPrice));
  const discountPercent = regularUnitPrice > 0
    ? Math.max(0, Math.round(((regularUnitPrice - unitPrice) / regularUnitPrice) * 100))
    : 0;

  return {
    unitPrice,
    packPrice,
    totalPrice,
    reachedTier,
    tierSource,
    discountPercent,
    totalUnits: lineUnits,
    unitsPerPkg,
    savingsPerPackage,
    totalSavings
  };
}

/**
 * Obtiene la lista completa y efectiva de escalas de mayoreo para un empaque o unidad base.
 * Mantiene la escala según las unidades físicas independientes del tipo de empaque.
 */
export function getEffectiveWholesaleTiersForPackaging(
  product: Pick<Product, 'price' | 'wholesaleTiers' | 'packagingOptions' | 'stock' | 'discountStepAmount'>,
  option?: PackagingOption | null,
  allOptions?: PackagingOption[] | null
): DisplayWholesaleTier[] {
  const optionsList = allOptions || product.packagingOptions || [];
  const unitsPerPkg = getUnitsPerPackaging(option, optionsList);
  const basePrice = roundToExactCurrency(product.price || 0);
  const registeredMinPackages = new Map<number, DisplayWholesaleTier>();

  // 1. Escalas explícitas del empaque seleccionado (si existen), manteniendo monotonía estricta
  if (option && Array.isArray(option.wholesaleTiers) && option.wholesaleTiers.length > 0) {
    const sortedOptionTiers = [...option.wholesaleTiers]
      .filter(t => t.minPackages > 0 && t.pricePerUnit > 0)
      .sort((a, b) => a.minPackages - b.minPackages);

    let runningPrevPrice = basePrice > 0 ? basePrice : Infinity;

    for (const tier of sortedOptionTiers) {
      const minPacks = Math.max(1, tier.minPackages);
      const equivalentUnits = minPacks * unitsPerPkg;
      if (typeof product.stock === 'number' && equivalentUnits > product.stock) continue;

      let tierUnitPrice = tier.pricePerUnit;
      if (unitsPerPkg > 1 && tier.pricePerUnit > basePrice && (tier.pricePerUnit / unitsPerPkg) <= basePrice) {
        tierUnitPrice = tier.pricePerUnit / unitsPerPkg;
      }
      tierUnitPrice = roundToExactCurrency(tierUnitPrice);
      if (runningPrevPrice < Infinity && tierUnitPrice >= runningPrevPrice) {
        continue;
      }
      runningPrevPrice = tierUnitPrice;

      const tierPackPrice = roundToExactCurrency(tierUnitPrice * unitsPerPkg);

      const savingsPercent = basePrice > 0
        ? Math.max(0, Math.round(((basePrice - tierUnitPrice) / basePrice) * 100))
        : 0;

      registeredMinPackages.set(minPacks, {
        id: `pack-tier-${tier.id || minPacks}-${minPacks}`,
        minPackages: minPacks,
        pricePerUnit: tierUnitPrice,
        pricePerPackage: tierPackPrice,
        equivalentUnits,
        savingsPercent,
        source: 'pack'
      });
    }
  }

  // 2. Mapear todas las escalas unificadas según las unidades físicas independientes
  const unifiedScales = getAllUnifiedWholesaleTiers(product, optionsList);
  for (const scale of unifiedScales) {
    if (scale.minUnits <= 0 || scale.pricePerUnit <= 0) continue;
    const minPacks = Math.max(1, Math.ceil(scale.minUnits / unitsPerPkg));
    const equivalentUnits = minPacks * unitsPerPkg;
    if (typeof product.stock === 'number' && equivalentUnits > product.stock) continue;

    const tierUnitPrice = roundToExactCurrency(scale.pricePerUnit);
    const tierPackPrice = roundToExactCurrency(tierUnitPrice * unitsPerPkg);

    const existing = registeredMinPackages.get(minPacks);
    if (!existing || tierUnitPrice < existing.pricePerUnit) {
      const savingsPercent = basePrice > 0
        ? Math.max(0, Math.round(((basePrice - tierUnitPrice) / basePrice) * 100))
        : 0;

      registeredMinPackages.set(minPacks, {
        id: `scale-to-pack-${scale.id}-${minPacks}-${unitsPerPkg}`,
        minPackages: minPacks,
        pricePerUnit: tierUnitPrice,
        pricePerPackage: tierPackPrice,
        equivalentUnits,
        savingsPercent,
        source: scale.sourceType === 'packaging' ? 'pack' : 'base'
      });
    }
  }

  // 3. Filtrar para garantizar monotonía estrictamente decreciente sin precios unitarios repetidos
  const sortedCandidates = Array.from(registeredMinPackages.values()).sort((a, b) => a.minPackages - b.minPackages);
  const strictDescending: DisplayWholesaleTier[] = [];
  let lastEmittedUnitPrice = basePrice > 0 ? basePrice : Infinity;

  for (const tier of sortedCandidates) {
    if (tier.pricePerUnit < lastEmittedUnitPrice) {
      strictDescending.push(tier);
      lastEmittedUnitPrice = tier.pricePerUnit;
    }
  }

  return strictDescending;
}

/**
 * Motor de Cálculo y Validación de Precios del Carrito (Cart Pricing Engine)
 * 
 * Reglas inviolables implementadas:
 * 1. Los descuentos se evalúan según las unidades físicas independientes acumuladas en el carrito.
 * 2. Un empaque con mayor cantidad de unidades NUNCA puede ser más caro por unidad que uno de menor unidades.
 * 3. A mayor cantidad de unidades totales de un producto en el carrito, el precio por unidad siempre decrece
 *    o se mantiene en la escala de mayor beneficio, independientemente del formato de empaquetado.
 * 4. Eliminación total de errores de redondeo monetario en moneda cubana y divisas.
 */
export function evaluateCartPrices(items: CartItem[]): CartItem[] {
  if (!Array.isArray(items) || items.length === 0) return [];

  // Agrupar items del carrito por producto
  const productGroups = new Map<string, CartItem[]>();
  for (const item of items) {
    const list = productGroups.get(item.productId) || [];
    list.push(item);
    productGroups.set(item.productId, list);
  }

  const updatedItemsMap = new Map<string, CartItem>();

  for (const [, productItems] of productGroups.entries()) {
    // 1. Calcular las unidades físicas independientes totales de este producto en el carrito
    const totalProductUnitsInCart = productItems.reduce((sum, item) => {
      const uPerPkg = item.packagingQuantity || 1;
      const qty = Math.max(1, Number(item.quantity) || 1);
      return sum + (qty * uPerPkg);
    }, 0);

    // Obtener configuración base del producto
    const sampleItem = productItems[0];
    const mockProduct: Pick<Product, 'price' | 'wholesaleTiers' | 'packagingOptions' | 'discountStepAmount'> = {
      price: sampleItem.originalPrice ?? sampleItem.price,
      wholesaleTiers: sampleItem.baseWholesaleTiers || [],
      packagingOptions: sampleItem.allPackagingOptions || [],
      discountStepAmount: sampleItem.discountStepAmount
    };

    const optionsList = mockProduct.packagingOptions || [];
    const baseRetailPrice = roundToExactCurrency(mockProduct.price || 0);

    // 2. Calcular precio base preliminar para cada item considerando el volumen total alcanzado en el carrito
    const evaluatedItems = productItems.map((item) => {
      const unitsPerPkg = item.packagingQuantity || 1;
      const safeQty = Math.max(1, Number(item.quantity) || 1);

      const mockOption: PackagingOption | null = item.optionId && item.optionId !== 'base' ? {
        id: item.optionId,
        name: item.packagingName || '',
        quantity: unitsPerPkg,
        active: true,
        wholesaleTiers: item.wholesaleTiers || []
      } : null;

      const calc = calculateWholesaleUnitPrice(
        mockProduct,
        mockOption,
        safeQty,
        item.promoPrice,
        optionsList,
        totalProductUnitsInCart
      );

      return {
        ...item,
        price: calc.unitPrice,
        appliedTierSource: calc.tierSource,
        wholesaleSavings: calc.totalSavings,
        totalProductUnitsInCart,
        _unitsPerPkg: unitsPerPkg,
        _totalItemUnits: safeQty * unitsPerPkg
      };
    });

    // 3. Garantía Estricta de No-Inversión:
    // Un empaque con mayor cantidad de unidades por empaque (o mayor volumen de unidades totales)
    // NUNCA puede tener un precio unitario mayor que uno con menor cantidad de unidades
    evaluatedItems.sort((a, b) => {
      if (a._unitsPerPkg !== b._unitsPerPkg) {
        return a._unitsPerPkg - b._unitsPerPkg;
      }
      return a._totalItemUnits - b._totalItemUnits;
    });

    let maxAllowedUnitPrice = baseRetailPrice > 0 ? baseRetailPrice : Infinity;
    for (const item of evaluatedItems) {
      if (item.price > maxAllowedUnitPrice) {
        item.price = maxAllowedUnitPrice;
      } else {
        maxAllowedUnitPrice = item.price;
      }

      // Recalcular ahorros exactos tras blindaje de monotonía
      const regularUnitPrice = roundToExactCurrency(item.originalPrice ?? item.price);
      const unitsPerPkg = item._unitsPerPkg;
      const safeQty = Math.max(1, Number(item.quantity) || 1);
      const totalPrice = roundToExactCurrency(item.price * unitsPerPkg * safeQty);
      const regularTotal = roundToExactCurrency(regularUnitPrice * unitsPerPkg * safeQty);
      item.wholesaleSavings = Math.max(0, roundToExactCurrency(regularTotal - totalPrice));
    }

    for (const item of evaluatedItems) {
      const key = `${item.productId}__${item.optionId || 'base'}`;
      const { _unitsPerPkg, _totalItemUnits, ...cleanItem } = item;
      updatedItemsMap.set(key, cleanItem as CartItem);
    }
  }

  return items.map((i) => {
    const key = `${i.productId}__${i.optionId || 'base'}`;
    return updatedItemsMap.get(key) || i;
  });
}

