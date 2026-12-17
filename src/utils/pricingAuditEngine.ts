import { Product, PackagingOption, WholesaleTier } from '../types';
import { 
  calculateProtectedFloorPrice, 
  clampProtectedMargin, 
  harmonizeProductPricingStructure
} from './financialPricingAlgorithm';
import { 
  getUnitsPerPackaging, 
  calculateWholesaleUnitPrice, 
  roundToExactCurrency 
} from './wholesalePricing';

export interface PackagingUnitPricingAuditStep {
  formatId: string;
  formatName: string;
  unitsPerPack: number;
  unitPrice: number;
  packPrice: number;
  savingsVsBasePercent: number;
  stepDiscountVsPrevUnitPrice: number;
  isStrictlyMonotonic: boolean;
  isFloorProtected: boolean;
  isBelowBasePrice: boolean;
  source: 'base' | 'packaging';
  issue?: string;
}

export interface PackagingPricingAuditError {
  code: 
    | 'INVERTED_UNIT_PRICE' 
    | 'EQUAL_UNIT_PRICE' 
    | 'EXCEEDS_BASE_PRICE' 
    | 'FLOOR_VIOLATION' 
    | 'DUPLICATE_QUANTITY' 
    | 'TIER_INVERSION';
  message: string;
  severity: 'error' | 'warning';
  smallerFormatName: string;
  smallerFormatUnits: number;
  smallerFormatUnitPrice: number;
  largerFormatName: string;
  largerFormatUnits: number;
  largerFormatUnitPrice: number;
  priceDifference: number;
}

export interface ProductPricingAuditResult {
  productId: string;
  productName: string;
  isValid: boolean;
  hasErrors: boolean;
  hasWarnings: boolean;
  errors: string[];
  warnings: string[];
  structuredErrors: PackagingPricingAuditError[];
  auditSteps: PackagingUnitPricingAuditStep[];
  auditTimestamp: number;
  repairedProduct?: Product;
}

export interface CatalogPricingAuditReport {
  totalAudited: number;
  totalWithErrors: number;
  totalWithWarnings: number;
  isEntireCatalogValid: boolean;
  productAudits: Record<string, ProductPricingAuditResult>;
  errorList: Array<{
    productId: string;
    productName: string;
    error: string;
    details?: PackagingPricingAuditError;
  }>;
  sanitizedProducts: Product[];
  auditedAt: number;
}

/**
 * Corrige y armoniza un producto para garantizar rigurosamente que:
 * 1. Cada empaque con más unidades tenga un precio unitario estrictamente menor que empaques de menor cantidad.
 * 2. Ningún empaque perfore el precio piso protegido si existe costo.
 * 3. Se eliminen empaques con cantidades de unidades duplicadas o redundantes.
 * 4. Se actualicen las escalas de mayoreo internas con precisión de 2 decimales sin errores de redondeo.
 */
export function autoRepairProductPackagingPricing(product: Product): Product {
  if (!product) return product;

  const rawOptions = Array.isArray(product.packagingOptions) ? product.packagingOptions : [];
  const rawWholesale = Array.isArray(product.wholesaleTiers) ? product.wholesaleTiers : [];
  if (rawOptions.length === 0 && rawWholesale.length === 0) {
    return { ...product };
  }

  const cost = Math.max(0, Number(product.cost) || 0);
  const protectedMargin = clampProtectedMargin(Number(product.protectedMargin) || 15);
  const floorPrice = calculateProtectedFloorPrice(cost, protectedMargin);
  const baseRetailPrice = roundToExactCurrency(Number(product.price) || 0);
  const effCeiling = roundToExactCurrency(
    (product.ceilingPrice && product.ceilingPrice > baseRetailPrice)
      ? product.ceilingPrice
      : (baseRetailPrice > 0 ? baseRetailPrice : Math.max(floorPrice + 10, cost * 1.3))
  );

  const normalizedRawOptions = rawOptions
    .filter(o => o.active !== false)
    .map(opt => ({
      ...opt,
      quantity: getUnitsPerPackaging(opt, rawOptions)
    }))
    .filter(opt => opt.quantity > 1);

  const configuredStep = Number(product.discountStepAmount);
  const stepLimit = (!isNaN(configuredStep) && configuredStep >= 1.0 && configuredStep <= 5.0)
    ? roundToExactCurrency(configuredStep)
    : 3.00;

  const harmonized = harmonizeProductPricingStructure({
    packagingOptions: normalizedRawOptions,
    wholesaleTiers: rawWholesale,
    cost,
    protectedMarginPercent: protectedMargin,
    ceilingPrice: baseRetailPrice > 0 ? baseRetailPrice : effCeiling,
    discountStep: stepLimit
  });

  return {
    ...product,
    wholesaleTiers: harmonized.wholesaleTiers,
    packagingOptions: harmonized.packagingOptions
  };
}

/**
 * Función de Auditoría en Tiempo Real del Motor de Precios.
 * 
 * Verifica que para cada producto:
 * 1. El precio unitario sea ESTRICTAMENTE MENOR al incrementar la cantidad de unidades en los empaques.
 * 2. Un empaque con mayor cantidad de unidades NUNCA tenga un precio unitario mayor o igual que uno de menor unidades.
 * 3. Se respete el precio piso inviolable y no existan duplicados de cantidad ni saltos erráticos.
 */
export function auditProductPackagingUnitPricing(product: Product): ProductPricingAuditResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const structuredErrors: PackagingPricingAuditError[] = [];
  const auditSteps: PackagingUnitPricingAuditStep[] = [];
  const productId = product.id || 'temp-product';
  const productName = product.name || 'Producto sin nombre';

  const baseRetailPrice = roundToExactCurrency(Number(product.price) || 0);
  const cost = Math.max(0, Number(product.cost) || 0);
  const protectedMargin = clampProtectedMargin(Number(product.protectedMargin) || 15);
  const floorPrice = calculateProtectedFloorPrice(cost, protectedMargin);

  // 1. Paso base: 1 unidad física
  auditSteps.push({
    formatId: 'base',
    formatName: 'Unidad Suelta',
    unitsPerPack: 1,
    unitPrice: baseRetailPrice,
    packPrice: baseRetailPrice,
    savingsVsBasePercent: 0,
    stepDiscountVsPrevUnitPrice: 0,
    isStrictlyMonotonic: true,
    isFloorProtected: cost <= 0 || baseRetailPrice >= floorPrice,
    isBelowBasePrice: true,
    source: 'base'
  });

  const rawOptions = product.packagingOptions || [];
  const activeOptions = rawOptions.filter(o => o.active !== false);

  if (activeOptions.length > 0) {
    // 2. Comprobar duplicados de cantidad en empaques
    const seenUnits = new Map<number, PackagingOption>();
    for (const opt of activeOptions) {
      const units = getUnitsPerPackaging(opt, activeOptions);
      if (seenUnits.has(units)) {
        const prev = seenUnits.get(units)!;
        const msg = `Empaques con cantidad de unidades duplicada: "${opt.name}" y "${prev.name}" contienen ambas ${units} unidades. Cada empaque debe tener una cantidad diferenciada.`;
        errors.push(msg);
        structuredErrors.push({
          code: 'DUPLICATE_QUANTITY',
          message: msg,
          severity: 'error',
          smallerFormatName: prev.name || 'Empaque A',
          smallerFormatUnits: units,
          smallerFormatUnitPrice: 0,
          largerFormatName: opt.name || 'Empaque B',
          largerFormatUnits: units,
          largerFormatUnitPrice: 0,
          priceDifference: 0
        });
      } else {
        seenUnits.set(units, opt);
      }
    }

    // 3. Normalizar empaques y calcular sus precios unitarios efectivos
    const evaluatedPacks = activeOptions.map((opt) => {
      const units = getUnitsPerPackaging(opt, activeOptions);
      
      // Obtener el precio unitario configurado para 1 empaque cerrado
      let configuredUnitPrice = 0;
      const tier1 = opt.wholesaleTiers?.find(t => Number(t.minPackages) === 1) || opt.wholesaleTiers?.[0];
      if (tier1 && Number(tier1.pricePerUnit) > 0) {
        let rawPrice = Number(tier1.pricePerUnit);
        if (units > 1 && rawPrice > baseRetailPrice && (rawPrice / units) <= baseRetailPrice) {
          rawPrice = rawPrice / units;
        }
        configuredUnitPrice = roundToExactCurrency(rawPrice);
      } else {
        // Calcular con el motor de precios
        const calc = calculateWholesaleUnitPrice(product, opt, 1);
        configuredUnitPrice = calc.unitPrice;
      }

      return {
        opt,
        units,
        unitPrice: configuredUnitPrice,
        packPrice: roundToExactCurrency(configuredUnitPrice * units)
      };
    });

    // Ordenar de menor a mayor unidades
    evaluatedPacks.sort((a, b) => a.units - b.units);

    // 4. Auditoría estricta de monotonía entre la unidad suelta y cada empaque sucesivo
    let prevStep = auditSteps[0]; // Unidad base

    for (const item of evaluatedPacks) {
      const currentUnits = item.units;
      const currentPrice = item.unitPrice;
      const currentName = item.opt.name || `Empaque x${currentUnits}`;
      const savingsVsBase = baseRetailPrice > 0
        ? roundToExactCurrency(((baseRetailPrice - currentPrice) / baseRetailPrice) * 100)
        : 0;
      const stepDiscount = roundToExactCurrency(prevStep.unitPrice - currentPrice);

      let isStrictlyMonotonic = true;
      let isFloorProtected = cost <= 0 || currentPrice >= floorPrice;
      let isBelowBasePrice = baseRetailPrice <= 0 || currentPrice < baseRetailPrice;
      let issueDesc: string | undefined;

      // REGLA FUNDAMENTAL: a mayor cantidad de unidades, el precio unitario DEBE ser estrictamente menor
      if (currentUnits > prevStep.unitsPerPack) {
        if (currentPrice > prevStep.unitPrice) {
          isStrictlyMonotonic = false;
          const diff = roundToExactCurrency(currentPrice - prevStep.unitPrice);
          const msg = `Revisa el precio: "${currentName}" (${currentUnits} u., $${currentPrice.toFixed(2)} c/u) sale más caro por unidad que "${prevStep.formatName}" (${prevStep.unitsPerPack} u., $${prevStep.unitPrice.toFixed(2)} c/u). Llevar más unidades debe salir más económico por unidad.`;
          errors.push(msg);
          structuredErrors.push({
            code: 'INVERTED_UNIT_PRICE',
            message: msg,
            severity: 'error',
            smallerFormatName: prevStep.formatName,
            smallerFormatUnits: prevStep.unitsPerPack,
            smallerFormatUnitPrice: prevStep.unitPrice,
            largerFormatName: currentName,
            largerFormatUnits: currentUnits,
            largerFormatUnitPrice: currentPrice,
            priceDifference: diff
          });
          issueDesc = msg;
        } else if (currentPrice === prevStep.unitPrice) {
          isStrictlyMonotonic = false;
          const msg = `Mismo precio por unidad: "${currentName}" (${currentUnits} u.) cuesta igual por unidad ($${currentPrice.toFixed(2)} c/u) que "${prevStep.formatName}" (${prevStep.unitsPerPack} u.). Conviene ofrecer descuento por mayor volumen.`;
          errors.push(msg);
          structuredErrors.push({
            code: 'EQUAL_UNIT_PRICE',
            message: msg,
            severity: 'error',
            smallerFormatName: prevStep.formatName,
            smallerFormatUnits: prevStep.unitsPerPack,
            smallerFormatUnitPrice: prevStep.unitPrice,
            largerFormatName: currentName,
            largerFormatUnits: currentUnits,
            largerFormatUnitPrice: currentPrice,
            priceDifference: 0
          });
          issueDesc = msg;
        }
      }

      // Verificación de precio tope / unidad suelta
      if (currentUnits > 1 && baseRetailPrice > 0 && currentPrice >= baseRetailPrice) {
        isBelowBasePrice = false;
        const msg = `El empaque "${currentName}" (${currentUnits} u.) cuesta $${currentPrice.toFixed(2)} p/u, igual o superior al precio de la unidad suelta ($${baseRetailPrice.toFixed(2)} p/u). Comprar por empaque cerrado debe garantizar siempre un ahorro unitario.`;
        if (!errors.includes(msg)) {
          errors.push(msg);
          structuredErrors.push({
            code: 'EXCEEDS_BASE_PRICE',
            message: msg,
            severity: 'error',
            smallerFormatName: 'Unidad Suelta',
            smallerFormatUnits: 1,
            smallerFormatUnitPrice: baseRetailPrice,
            largerFormatName: currentName,
            largerFormatUnits: currentUnits,
            largerFormatUnitPrice: currentPrice,
            priceDifference: roundToExactCurrency(currentPrice - baseRetailPrice)
          });
        }
      }

      // Verificación de piso protegido
      if (cost > 0 && currentPrice < floorPrice) {
        isFloorProtected = false;
        const msg = `En "${currentName}": El precio unitario $${currentPrice.toFixed(2)} perfora el precio piso protegido ($${floorPrice.toFixed(2)}), comprometiendo el margen de seguridad.`;
        errors.push(msg);
        structuredErrors.push({
          code: 'FLOOR_VIOLATION',
          message: msg,
          severity: 'error',
          smallerFormatName: 'Precio Piso',
          smallerFormatUnits: currentUnits,
          smallerFormatUnitPrice: floorPrice,
          largerFormatName: currentName,
          largerFormatUnits: currentUnits,
          largerFormatUnitPrice: currentPrice,
          priceDifference: roundToExactCurrency(floorPrice - currentPrice)
        });
      }

      auditSteps.push({
        formatId: item.opt.id,
        formatName: currentName,
        unitsPerPack: currentUnits,
        unitPrice: currentPrice,
        packPrice: item.packPrice,
        savingsVsBasePercent: savingsVsBase,
        stepDiscountVsPrevUnitPrice: stepDiscount,
        isStrictlyMonotonic,
        isFloorProtected,
        isBelowBasePrice,
        source: 'packaging',
        issue: issueDesc
      });

      prevStep = auditSteps[auditSteps.length - 1];
    }

    // 5. Verificar escalas internas de cada empaque
    for (const opt of activeOptions) {
      if (Array.isArray(opt.wholesaleTiers) && opt.wholesaleTiers.length > 1) {
        const sortedTiers = [...opt.wholesaleTiers]
          .map(t => ({
            minPackages: Math.max(1, Math.round(Number(t.minPackages) || 1)),
            pricePerUnit: roundToExactCurrency(Number(t.pricePerUnit) || 0)
          }))
          .sort((a, b) => a.minPackages - b.minPackages);

        for (let i = 0; i < sortedTiers.length - 1; i++) {
          const tA = sortedTiers[i];
          const tB = sortedTiers[i + 1];
          if (tB.pricePerUnit >= tA.pricePerUnit) {
            const msg = `En "${opt.name}": La escala de ${tB.minPackages} empaques ($${tB.pricePerUnit.toFixed(2)} p/u) no es estrictamente menor que la de ${tA.minPackages} empaques ($${tA.pricePerUnit.toFixed(2)} p/u).`;
            errors.push(msg);
            structuredErrors.push({
              code: 'TIER_INVERSION',
              message: msg,
              severity: 'error',
              smallerFormatName: `${opt.name} (${tA.minPackages} emp.)`,
              smallerFormatUnits: tA.minPackages,
              smallerFormatUnitPrice: tA.pricePerUnit,
              largerFormatName: `${opt.name} (${tB.minPackages} emp.)`,
              largerFormatUnits: tB.minPackages,
              largerFormatUnitPrice: tB.pricePerUnit,
              priceDifference: roundToExactCurrency(tB.pricePerUnit - tA.pricePerUnit)
            });
          }
        }
      }
    }
  }

  // 6. Verificar escalas sueltas de mayoreo (estrictamente decrecientes respecto al precio base)
  if (Array.isArray(product.wholesaleTiers) && product.wholesaleTiers.length > 0) {
    const sortedBaseTiers = [...product.wholesaleTiers]
      .map(t => ({
        minPackages: Math.max(1, Math.round(Number(t.minPackages) || 1)),
        pricePerUnit: roundToExactCurrency(Number(t.pricePerUnit) || 0)
      }))
      .sort((a, b) => a.minPackages - b.minPackages);

    let prevPrice = baseRetailPrice > 0 ? baseRetailPrice : Infinity;
    let prevQty = 0;

    for (let i = 0; i < sortedBaseTiers.length; i++) {
      const bt = sortedBaseTiers[i];
      if (i === 0 && baseRetailPrice > 0 && bt.pricePerUnit >= baseRetailPrice) {
        const msg = `En escalas sueltas: La primera escala de ${bt.minPackages} unidades ($${bt.pricePerUnit.toFixed(2)}) cuesta igual o más que el precio regular ($${baseRetailPrice.toFixed(2)}).`;
        errors.push(msg);
        structuredErrors.push({
          code: 'EXCEEDS_BASE_PRICE',
          message: msg,
          severity: 'error',
          smallerFormatName: 'Unidad Suelta',
          smallerFormatUnits: 1,
          smallerFormatUnitPrice: baseRetailPrice,
          largerFormatName: `Escala ${bt.minPackages} u.`,
          largerFormatUnits: bt.minPackages,
          largerFormatUnitPrice: bt.pricePerUnit,
          priceDifference: roundToExactCurrency(bt.pricePerUnit - baseRetailPrice)
        });
      }

      if (i > 0 && bt.pricePerUnit >= prevPrice) {
        const msg = `En escalas sueltas: La escala de ${bt.minPackages} unidades ($${bt.pricePerUnit.toFixed(2)}) no es estrictamente menor que la de ${prevQty} unidades ($${prevPrice.toFixed(2)}).`;
        errors.push(msg);
        structuredErrors.push({
          code: 'TIER_INVERSION',
          message: msg,
          severity: 'error',
          smallerFormatName: `Escala ${prevQty} u.`,
          smallerFormatUnits: prevQty,
          smallerFormatUnitPrice: prevPrice,
          largerFormatName: `Escala ${bt.minPackages} u.`,
          largerFormatUnits: bt.minPackages,
          largerFormatUnitPrice: bt.pricePerUnit,
          priceDifference: roundToExactCurrency(bt.pricePerUnit - prevPrice)
        });
      }

      if (cost > 0 && bt.pricePerUnit < floorPrice) {
        const msg = `En escala suelta (${bt.minPackages} u.): El precio unitario $${bt.pricePerUnit.toFixed(2)} perfora el piso protegido ($${floorPrice.toFixed(2)}).`;
        errors.push(msg);
        structuredErrors.push({
          code: 'FLOOR_VIOLATION',
          message: msg,
          severity: 'error',
          smallerFormatName: 'Precio Piso',
          smallerFormatUnits: bt.minPackages,
          smallerFormatUnitPrice: floorPrice,
          largerFormatName: `Escala ${bt.minPackages} u.`,
          largerFormatUnits: bt.minPackages,
          largerFormatUnitPrice: bt.pricePerUnit,
          priceDifference: roundToExactCurrency(floorPrice - bt.pricePerUnit)
        });
      }

      prevPrice = bt.pricePerUnit;
      prevQty = bt.minPackages;
    }
  }

  // 7. Auditoría cruzada global: ningún nivel entre escalas sueltas y distintos empaques puede repetir el mismo precio unitario o invertir la monotonía global
  interface CrossNode {
    label: string;
    totalUnits: number;
    unitPrice: number;
  }
  const crossNodes: CrossNode[] = [];
  if (Array.isArray(product.wholesaleTiers)) {
    for (const bt of product.wholesaleTiers) {
      const units = Math.max(1, Math.round(Number(bt.minPackages) || 1));
      const uPrice = roundToExactCurrency(Number(bt.pricePerUnit) || 0);
      if (units > 1 && uPrice > 0) {
        crossNodes.push({
          label: `Escala suelta (${units} u.)`,
          totalUnits: units,
          unitPrice: uPrice
        });
      }
    }
  }
  for (const opt of activeOptions) {
    const packUnits = getUnitsPerPackaging(opt, activeOptions);
    if (Array.isArray(opt.wholesaleTiers) && opt.wholesaleTiers.length > 0) {
      for (const t of opt.wholesaleTiers) {
        const minP = Math.max(1, Math.round(Number(t.minPackages) || 1));
        let uPrice = Number(t.pricePerUnit) || 0;
        if (packUnits > 1 && uPrice > baseRetailPrice && (uPrice / packUnits) <= baseRetailPrice) {
          uPrice = uPrice / packUnits;
        }
        uPrice = roundToExactCurrency(uPrice);
        if (uPrice > 0) {
          crossNodes.push({
            label: `${opt.name || 'Empaque'} (${minP}x = ${minP * packUnits} u.)`,
            totalUnits: minP * packUnits,
            unitPrice: uPrice
          });
        }
      }
    }
  }

  crossNodes.sort((a, b) => a.totalUnits - b.totalUnits);
  const seenCrossPrices = new Map<number, CrossNode>();
  let prevCross: CrossNode | null = null;
  for (const node of crossNodes) {
    const samePriceNode = seenCrossPrices.get(node.unitPrice);
    if (samePriceNode && samePriceNode.label !== node.label) {
      const msg = `Precio repetido entre agrupaciones: "${node.label}" comparte el mismo precio ($${node.unitPrice.toFixed(2)} c/u) que "${samePriceNode.label}".`;
      if (!errors.includes(msg)) {
        errors.push(msg);
        structuredErrors.push({
          code: 'EQUAL_UNIT_PRICE',
          message: msg,
          severity: 'error',
          smallerFormatName: samePriceNode.label,
          smallerFormatUnits: samePriceNode.totalUnits,
          smallerFormatUnitPrice: samePriceNode.unitPrice,
          largerFormatName: node.label,
          largerFormatUnits: node.totalUnits,
          largerFormatUnitPrice: node.unitPrice,
          priceDifference: 0
        });
      }
    } else {
      seenCrossPrices.set(node.unitPrice, node);
    }

    if (prevCross && node.totalUnits > prevCross.totalUnits && node.unitPrice > prevCross.unitPrice) {
      const msg = `Inconsistencia entre agrupaciones: "${node.label}" ($${node.unitPrice.toFixed(2)} c/u) cuesta más por unidad que "${prevCross.label}" ($${prevCross.unitPrice.toFixed(2)} c/u).`;
      if (!errors.includes(msg)) {
        errors.push(msg);
        structuredErrors.push({
          code: 'INVERTED_UNIT_PRICE',
          message: msg,
          severity: 'error',
          smallerFormatName: prevCross.label,
          smallerFormatUnits: prevCross.totalUnits,
          smallerFormatUnitPrice: prevCross.unitPrice,
          largerFormatName: node.label,
          largerFormatUnits: node.totalUnits,
          largerFormatUnitPrice: node.unitPrice,
          priceDifference: roundToExactCurrency(node.unitPrice - prevCross.unitPrice)
        });
      }
    }
    prevCross = node;
  }

  const isValid = errors.length === 0;
  const repairedProduct = !isValid ? autoRepairProductPackagingPricing(product) : undefined;

  return {
    productId,
    productName,
    isValid,
    hasErrors: errors.length > 0,
    hasWarnings: warnings.length > 0,
    errors,
    warnings,
    structuredErrors,
    auditSteps,
    auditTimestamp: Date.now(),
    repairedProduct
  };
}

/**
 * Realiza una auditoría integral en tiempo real de todo el catálogo antes de mostrarlo.
 * 
 * 1. Audita cada producto individualmente.
 * 2. Detecta cualquier error de configuración donde empaques con mayor cantidad
 *    no tengan un precio unitario estrictamente menor.
 * 3. Provee `sanitizedProducts` con precios corregidos automáticamente para garantizar
 *    que los clientes en el catálogo NUNCA vean anomalías de precios entre empaques.
 * 4. Genera un reporte exhaustivo para los administradores de tienda.
 */
export function auditCatalogProductsPricing(products: Product[]): CatalogPricingAuditReport {
  if (!Array.isArray(products) || products.length === 0) {
    return {
      totalAudited: 0,
      totalWithErrors: 0,
      totalWithWarnings: 0,
      isEntireCatalogValid: true,
      productAudits: {},
      errorList: [],
      sanitizedProducts: [],
      auditedAt: Date.now()
    };
  }

  const productAudits: Record<string, ProductPricingAuditResult> = {};
  const errorList: Array<{
    productId: string;
    productName: string;
    error: string;
    details?: PackagingPricingAuditError;
  }> = [];

  let totalWithErrors = 0;
  let totalWithWarnings = 0;

  const sanitizedProducts: Product[] = products.map((product) => {
    const audit = auditProductPackagingUnitPricing(product);
    productAudits[product.id] = audit;

    if (audit.hasErrors) {
      totalWithErrors++;
      audit.structuredErrors.forEach(err => {
        errorList.push({
          productId: product.id,
          productName: product.name,
          error: err.message,
          details: err
        });
      });

      // Retornar la versión reparada y armonizada automáticamente
      return audit.repairedProduct || product;
    }

    if (audit.hasWarnings) {
      totalWithWarnings++;
    }

    return product;
  });

  const isEntireCatalogValid = totalWithErrors === 0;

  // Registrar en consola informativa si se detectaron errores de configuración
  if (!isEntireCatalogValid) {
    console.warn(
      `[Auditoría de Precios PaTí] Se detectaron ${errorList.length} inconsistencias de configuración de empaques en ${totalWithErrors} productos. Se aplicó armonización actuarial estricta en tiempo real antes de renderizar el catálogo.`
    );
  }

  return {
    totalAudited: products.length,
    totalWithErrors,
    totalWithWarnings,
    isEntireCatalogValid,
    productAudits,
    errorList,
    sanitizedProducts,
    auditedAt: Date.now()
  };
}
