import { Product, Promotion, StoreSettings } from '../types';
import { getEffectiveMargins, calculatePriceFromMargin } from './profitMarginGuard';

export function isPromotionActive(promo: Promotion): boolean {
  if (!promo.active) return false;
  const now = new Date();
  
  if (promo.startDate) {
    const start = new Date(promo.startDate);
    if (!isNaN(start.getTime()) && now < start) return false;
  }
  
  if (promo.endDate) {
    const end = new Date(promo.endDate);
    // End of day if only YYYY-MM-DD
    if (!isNaN(end.getTime())) {
      if (promo.endDate.length === 10) {
        end.setHours(23, 59, 59, 999);
      }
      if (now > end) return false;
    }
  }
  
  return true;
}

export function getProductActivePromotion(
  product: Product,
  promotions?: Promotion[]
): Promotion | null {
  if (!promotions || promotions.length === 0) return null;

  const validPromos = promotions.filter(isPromotionActive);

  // Check specific product promotion first
  const specificPromo = validPromos.find(
    (p) => p.targetProductIds && p.targetProductIds.includes(product.id)
  );
  if (specificPromo) return specificPromo;

  // Check storewide 'all' promotion
  const allPromo = validPromos.find(
    (p) => p.targetProductIds && p.targetProductIds.includes('all')
  );
  return allPromo || null;
}

export interface PromoCalculationResult {
  hasPromo: boolean;
  originalPrice: number;
  discountedPrice: number;
  badgeLabel: string;
  badgeColor: 'amber' | 'emerald' | 'rose' | 'indigo' | 'cyan';
  promoType: string;
  promoName?: string;
  bonusText?: string;
  isTwoForOne: boolean;
  isThreeForTwo: boolean;
}

export function calculateProductPriceWithPromo(
  product: Product,
  promo: Promotion | null | undefined,
  quantity: number = 1,
  storeSettings?: StoreSettings
): PromoCalculationResult {
  const basePrice = product.price || 0;

  if (!promo) {
    const rawBadge = String(product.specialOffer?.badgeLabel || '');
    const isSupermercadoCentralOrInternalSlow =
      product.storeId === 'tienda-demo-pati' ||
      product.id === 'prod-demo-2' ||
      (product.specialOffer?.type === 'slow_moving' &&
        /lento\s*movimiento|rotaci[oó]n|estrateg|oferta\s*destacada|precio\s*especial/i.test(rawBadge));

    if (!isSupermercadoCentralOrInternalSlow && product.specialOffer?.isActive && product.specialOffer.offerPrice > 0) {
      const orig = product.ceilingPrice || product.price || 0;
      const offPrice = product.specialOffer.offerPrice;
      const pct = product.specialOffer.discountPercent || (orig > 0 ? Math.round(((orig - offPrice) / orig) * 100) : 0);
      const isSlow = product.specialOffer.type === 'slow_moving';
      const isExpiry = product.specialOffer.type === 'near_expiry';
      const customBadge = product.specialOffer.badgeLabel;
      const cleanCustomBadge =
        customBadge && !/lento\s*movimiento|rotaci[oó]n|estrateg|oferta\s*destacada|precio\s*especial/i.test(customBadge)
          ? customBadge
          : null;
      const badge = isSlow
        ? (cleanCustomBadge || '🔥 REBAJA')
        : isExpiry
          ? '⏳ ÚLTIMAS UNIDADES'
          : (cleanCustomBadge || '🔥 REBAJA');
      const bColor = isSlow ? 'amber' : isExpiry ? 'rose' : (product.specialOffer.badgeColor || 'amber');

      return {
        hasPromo: true,
        promoName: badge,
        originalPrice: orig,
        discountedPrice: offPrice,
        badgeLabel: `${badge} (-${pct}%)`,
        badgeColor: bColor as any,
        promoType: 'special_offer',
        bonusText: isSlow
          ? 'Ahorro directo en catálogo'
          : isExpiry
            ? `Vence ${product.specialOffer.expiryDate || product.expiryDate || 'pronto'}`
            : 'Ahorro directo por tiempo limitado',
        isTwoForOne: false,
        isThreeForTwo: false,
      };
    }

    return {
      hasPromo: false,
      originalPrice: basePrice,
      discountedPrice: basePrice,
      badgeLabel: '',
      badgeColor: 'amber',
      promoType: '',
      isTwoForOne: false,
      isThreeForTwo: false,
    };
  }

  let discountedPrice = basePrice;
  let badgeLabel = promo.name || 'OFERTA';
  let badgeColor: 'amber' | 'emerald' | 'rose' | 'indigo' | 'cyan' = promo.badgeColor || 'amber';
  let bonusText = '';
  let isTwoForOne = false;
  let isThreeForTwo = false;

  switch (promo.type) {
    case 'percentage': {
      const pct = Number(promo.value) || 0;
      discountedPrice = Math.max(0, Math.round(basePrice * (1 - pct / 100)));
      badgeLabel = `-${pct}%`;
      badgeColor = promo.badgeColor || 'rose';
      bonusText = `Ahorras ${pct}% en cada unidad`;
      break;
    }
    case 'fixed_discount': {
      const discount = Number(promo.value) || 0;
      discountedPrice = Math.max(0, basePrice - discount);
      badgeLabel = `-$${discount}`;
      badgeColor = promo.badgeColor || 'emerald';
      bonusText = `Descuento directo de $${discount} por unidad`;
      break;
    }
    case '2x1': {
      isTwoForOne = true;
      badgeLabel = '2x1';
      badgeColor = promo.badgeColor || 'rose';
      bonusText = '¡Llévate 2 y paga sólo 1!';
      // If buying multiples of 2, effective unit price is 50%
      if (quantity >= 2) {
        const freeUnits = Math.floor(quantity / 2);
        const payableUnits = quantity - freeUnits;
        discountedPrice = Math.round((payableUnits * basePrice) / quantity);
      }
      break;
    }
    case '3x2': {
      isThreeForTwo = true;
      badgeLabel = '3x2';
      badgeColor = promo.badgeColor || 'indigo';
      bonusText = '¡Paga 2 y llévate 3!';
      if (quantity >= 3) {
        const freeUnits = Math.floor(quantity / 3);
        const payableUnits = quantity - freeUnits;
        discountedPrice = Math.round((payableUnits * basePrice) / quantity);
      }
      break;
    }
    case 'flash_sale': {
      const pct = Number(promo.value) || 20;
      discountedPrice = Math.max(0, Math.round(basePrice * (1 - pct / 100)));
      badgeLabel = `OFERTA FLASH -${pct}%`;
      badgeColor = promo.badgeColor || 'cyan';
      bonusText = `¡Oferta relámpago por tiempo limitado!`;
      break;
    }
    default:
      break;
  }

  // PROTECCIÓN DE MARGEN DE GANANCIA INVIOLABLE:
  // Ningún descuento, 2x1, flash sale ni oferta puede perforar el costo de adquisición más el margen de ganancia protegido
  if (product.cost && product.cost > 0) {
    const { minMargin, mode } = getEffectiveMargins(storeSettings, product);
    const minPriceAllowed = calculatePriceFromMargin(product.cost, minMargin, mode, false);
    if (discountedPrice < minPriceAllowed) {
      discountedPrice = Math.max(minPriceAllowed, product.cost);
      // El cliente nunca debe ver el porcentaje de margen interno ni la frase técnica del margen protegido
      bonusText = bonusText || '¡Precio especial de oferta garantizado!';
    }
  }

  return {
    hasPromo: true,
    originalPrice: basePrice,
    discountedPrice,
    badgeLabel,
    badgeColor,
    promoType: promo.type,
    promoName: promo.name,
    bonusText,
    isTwoForOne,
    isThreeForTwo,
  };
}
