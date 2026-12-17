import { Store, StoreSettings } from '../types';
import { CartItem } from '../context/CartContext';
import { cleanPackagingName } from '../lib/utils';
import { roundToExactCurrency } from './wholesalePricing';
import { isDemoOrTrialStore, TRIAL_WHATSAPP_NUMBER } from '../data/trialStoreData';

export interface WhatsAppOrderCustomerData {
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  deliveryMethod?: 'pickup' | 'delivery';
  deliveryFee?: number;
  deliveryFeeText?: string;
  deliveryDistanceKm?: number;
  deliveryZoneName?: string;
  paymentMethod?: 'cash' | 'transfer' | 'zelle' | string;
  customerNotes?: string;
  orderId?: string;
  orderNumber?: string;
  couponCode?: string | null;
  discountCUP?: number;
  discountMLC?: number;
  loyaltyPointsUsed?: number;
  loyaltyDiscountCUP?: number;
  loyaltyPointsEarned?: number;
  subtotalCUP?: number;
  subtotalMLC?: number;
  paymentCurrency?: string;
  convertedTotal?: number;
  appliedExchangeRate?: number;
  isOfflinePending?: boolean;
  managerName?: string | null;
  managerPhone?: string | null;
  referralCode?: string | null;
}

export interface OrderConfirmationWhatsAppParams {
  orderId?: string;
  orderNumber?: string;
  storeName: string;
  items: Array<{
    name: string;
    quantity: number;
    price: number;
    currency: string;
    packagingName?: string | null;
    packagingQuantity?: number | null;
    originalPrice?: number;
  }>;
  subtotalCUP?: number;
  subtotalMLC?: number;
  discountCUP?: number;
  discountMLC?: number;
  loyaltyPointsUsed?: number;
  loyaltyDiscountCUP?: number;
  loyaltyPointsEarned?: number;
  couponCode?: string | null;
  deliveryMethod?: 'pickup' | 'delivery' | string;
  deliveryCost?: number | string;
  deliveryCostCurrency?: string;
  deliveryDistanceKm?: number | null;
  deliveryZoneName?: string | null;
  totalCUP: number;
  totalMLC: number;
  paymentCurrency?: string;
  convertedTotal?: number;
  appliedExchangeRate?: number;
  paymentMethod?: string;
  customerName: string;
  customerPhone: string;
  customerAddress?: string;
  notes?: string;
  isOfflinePending?: boolean;
  managerName?: string | null;
  managerPhone?: string | null;
  referralCode?: string | null;
  affiliateMode?: string | null;
}

/**
 * Extracts and formats the WhatsApp contact number for a store from the database.
 * Supports: settings.whatsappNumber, store.whatsapp, ownerPhone, etc.
 * Formats Cuban 8-digit numbers with +53 country code.
 */
export function getStoreWhatsAppTarget(
  settings?: StoreSettings | null,
  store?: Store | null
): {
  phone: string | null;
  displayPhone: string | null;
  hasWhatsApp: boolean;
} {
  const rawNumber =
    settings?.whatsappNumber ||
    (settings as any)?.socialLinks?.whatsapp ||
    (store as any)?.settings?.whatsappNumber ||
    (store as any)?.whatsapp ||
    store?.ownerPhone ||
    settings?.phone ||
    '';

  const cleanDigits = rawNumber.replace(/[^0-9]/g, '');

  if (!cleanDigits) {
    return {
      phone: null,
      displayPhone: null,
      hasWhatsApp: false,
    };
  }

  // Format Cuban numbers: 8 digits starting with 5 (mobile) or 7/ landlines -> prefix with 53
  let finalPhone = cleanDigits;
  if (cleanDigits.length === 8) {
    finalPhone = `53${cleanDigits}`;
  } else if (cleanDigits.startsWith('00')) {
    finalPhone = cleanDigits.substring(2);
  }

  const display = `+${finalPhone}`;

  return {
    phone: finalPhone,
    displayPhone: display,
    hasWhatsApp: true,
  };
}

/**
 * Generates a structured, elegant WhatsApp purchase summary message
 * ready to send to the store owner from the Cart or early checkout.
 */
export function generateCartWhatsAppSummary({
  storeName,
  items,
  totalCUP,
  totalMLC,
  customerData,
}: {
  storeName: string;
  items: CartItem[];
  totalCUP: number;
  totalMLC: number;
  customerData?: WhatsAppOrderCustomerData;
}): string {
  const now = new Date();
  const dateFormatted = now.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const lines: string[] = [
    `🛒 *¡NUEVO PEDIDO DESDE PLATAFORMA PaTí!* 🇨🇺`,
    `━━━━━━━━━━━━━━━━━━━━━━━━`,
    `🏪 *Tienda:* ${storeName}`,
    (customerData?.orderNumber || customerData?.orderId) ? `📄 *Orden:* #${customerData?.orderNumber || customerData?.orderId?.substring(0, 8).toUpperCase()}${customerData?.isOfflinePending ? ' _(Guardado sin conexión)_' : ''}` : '',
    `📅 *Fecha:* ${dateFormatted}`,
    ``,
    `📦 *RESUMEN DE PRODUCTOS (${items.reduce((acc, i) => acc + i.quantity, 0)} unidades):*`,
    `────────────────────────`,
  ].filter(Boolean);

  items.forEach((item, index) => {
    const pkgName = item.packagingName ? cleanPackagingName(item.packagingName) : '';
    const pkgLabel = pkgName ? ` [${pkgName.toUpperCase()}]` : '';
    const unitsPerPkg = item.packagingQuantity || 1;
    const totalPhysicalUnits = item.quantity * unitsPerPkg;
    const itemTotal = roundToExactCurrency(item.price * unitsPerPkg * item.quantity).toLocaleString();
    const hasWholesaleDiscount = typeof item.originalPrice === 'number' && item.price < item.originalPrice;
    const savingsAmount = hasWholesaleDiscount 
      ? roundToExactCurrency((item.originalPrice! - item.price) * unitsPerPkg * item.quantity).toLocaleString() 
      : null;

    let itemDetails = `${index + 1}. *${item.quantity}x ${item.name}*${pkgLabel}\n` +
      `   • Precio unitario: $${item.price.toLocaleString()} ${item.currency}` +
      (unitsPerPkg > 1 ? ` (${totalPhysicalUnits} unidades físicas)` : '') + `\n` +
      (hasWholesaleDiscount ? `   • ⚡ _Escala Mayoreo aplicada (Reg. $${item.originalPrice?.toLocaleString()} ${item.currency})_\n` : '') +
      `   • Subtotal: *$${itemTotal} ${item.currency}*`;

    if (savingsAmount) {
      itemDetails += `\n   • 💸 *Ahorro por volumen:* $${savingsAmount} ${item.currency}`;
    }

    lines.push(itemDetails);
  });

  lines.push(``);
  lines.push(`━━━━━━━━━━━━━━━━━━━━━━━━`);
  lines.push(`💰 *RESUMEN FINANCIERO:*`);
  lines.push(`────────────────────────`);

  if (customerData?.subtotalCUP && customerData.subtotalCUP > 0) {
    lines.push(`• Subtotal CUP: $${customerData.subtotalCUP.toLocaleString()} CUP`);
  }
  if (customerData?.subtotalMLC && customerData.subtotalMLC > 0) {
    lines.push(`• Subtotal MLC: $${customerData.subtotalMLC.toLocaleString()} MLC`);
  }

  if (customerData?.couponCode && ((customerData.discountCUP || 0) > 0 || (customerData.discountMLC || 0) > 0)) {
    lines.push(`• 🎟️ *Cupón aplicado:* ${customerData.couponCode}`);
    if (customerData.discountCUP && customerData.discountCUP > 0) {
      lines.push(`  └─ Descuento: -$${customerData.discountCUP.toLocaleString()} CUP`);
    }
    if (customerData.discountMLC && customerData.discountMLC > 0) {
      lines.push(`  └─ Descuento: -$${customerData.discountMLC.toLocaleString()} MLC`);
    }
  }

  if (customerData?.loyaltyDiscountCUP && customerData.loyaltyDiscountCUP > 0) {
    lines.push(`• ⭐ *Canje Puntos PaTí:* -${customerData.loyaltyDiscountCUP.toLocaleString()} CUP (${customerData.loyaltyPointsUsed || 0} pts)`);
  }

  if (customerData?.deliveryMethod === 'delivery') {
    let feeDesc = 'Por consultar';
    if (typeof customerData.deliveryFee === 'number') {
      feeDesc = `$${customerData.deliveryFee.toLocaleString()} CUP`;
      if (customerData.deliveryDistanceKm) {
        feeDesc += ` (${customerData.deliveryDistanceKm} km)`;
      } else if (customerData.deliveryZoneName) {
        feeDesc += ` (${customerData.deliveryZoneName})`;
      }
    } else if (customerData.deliveryFeeText) {
      feeDesc = customerData.deliveryFeeText;
    }
    lines.push(`• 🚚 *Costo de Envío:* ${feeDesc}`);
  } else if (customerData?.deliveryMethod === 'pickup') {
    lines.push(`• 📦 *Entrega:* Gratis (Recogida en tienda)`);
  }

  if (totalCUP > 0) {
    lines.push(`💵 *TOTAL FINAL CUP:* *$${totalCUP.toLocaleString()} CUP*`);
  }
  if (totalMLC > 0) {
    lines.push(`💳 *TOTAL FINAL MLC:* *$${totalMLC.toLocaleString()} MLC*`);
  }
  if (customerData?.paymentCurrency && customerData?.convertedTotal && customerData.convertedTotal > 0) {
    const rateNote = customerData.appliedExchangeRate ? ` (Tasa tienda: 1 ${customerData.paymentCurrency} = ${customerData.appliedExchangeRate} CUP)` : '';
    lines.push(`💱 *PAGO EN MONEDA PREFERIDA (${customerData.paymentCurrency}):* *$${customerData.convertedTotal.toLocaleString()} ${customerData.paymentCurrency}*${rateNote}`);
  }

  if (customerData) {
    const {
      customerName,
      customerPhone,
      customerAddress,
      deliveryMethod,
      paymentMethod,
      customerNotes,
      managerName,
      managerPhone,
      referralCode,
    } = customerData;

    const hasAnyCustomerData =
      customerName || customerPhone || customerAddress || deliveryMethod || paymentMethod || customerNotes || managerName;

    if (hasAnyCustomerData) {
      lines.push(``);
      lines.push(`━━━━━━━━━━━━━━━━━━━━━━━━`);
      lines.push(`👤 *DATOS DEL CLIENTE Y ENTREGA:*`);
      lines.push(`────────────────────────`);
      if (customerName) lines.push(`• *Nombre:* ${customerName}`);
      if (customerPhone) lines.push(`• *Teléfono:* ${customerPhone}`);
      if (customerAddress) lines.push(`• *Dirección:* ${customerAddress}`);
      if (deliveryMethod) {
        lines.push(`• *Método de entrega:* ${deliveryMethod === 'delivery' ? 'Entrega a Domicilio' : 'Recogida en Tienda'}`);
      }
      if (paymentMethod) {
        const payLabels: Record<string, string> = {
          transfer: 'Transferencia (Transfermóvil / EnZona)',
          zelle: 'Zelle (USD)',
          cash: 'Efectivo contra entrega',
        };
        lines.push(`• *Forma de pago:* ${payLabels[paymentMethod] || paymentMethod}`);
      }
      if (managerName) {
        lines.push(`• *Gestor / Socio:* ${managerName} (${referralCode || 'Sin código'})`);
        if (managerPhone) lines.push(`• *Teléfono Gestor:* ${managerPhone}`);
      }
      if (customerNotes) {
        lines.push(`• 📝 *Nota especial:* ${customerNotes}`);
      }
    }
  }

  lines.push(``);
  lines.push(`━━━━━━━━━━━━━━━━━━━━━━━━`);
  lines.push(`🇨🇺 *Pedido generado a través de PaTí (Plaza Digital)*`);
  lines.push(`💬 _Por favor confirme disponibilidad de los productos y los datos para entrega._`);

  return lines.join('\n');
}

/**
 * Generates an end-to-end formatted confirmation message for an order
 * processed in Checkout, including order number, coupon discounts, and store coordinates.
 */
export function generateOrderConfirmationWhatsAppMessage(params: OrderConfirmationWhatsAppParams): string {
  const {
    orderId,
    orderNumber,
    storeName,
    items,
    subtotalCUP,
    subtotalMLC,
    discountCUP,
    discountMLC,
    loyaltyPointsUsed,
    loyaltyDiscountCUP,
    loyaltyPointsEarned,
    couponCode,
    deliveryMethod,
    deliveryCost,
    deliveryCostCurrency = 'CUP',
    deliveryDistanceKm,
    deliveryZoneName,
    totalCUP,
    totalMLC,
    paymentCurrency,
    convertedTotal,
    appliedExchangeRate,
    paymentMethod,
    customerName,
    customerPhone,
    customerAddress,
    notes,
    isOfflinePending,
    managerName,
    managerPhone,
    referralCode,
  } = params;

  const now = new Date();
  const dateFormatted = now.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const displayOrderNum = orderNumber || (orderId ? orderId.substring(0, 8).toUpperCase() : '');

  const lines: string[] = [
    `🧾 *CONFIRMACIÓN DE PEDIDO - PaTí* 🇨🇺`,
    `━━━━━━━━━━━━━━━━━━━━━━━━`,
    `🏪 *Tienda:* ${storeName}`,
    displayOrderNum ? `📄 *Orden:* #${displayOrderNum}${isOfflinePending ? ' _(Guardado sin conexión)_' : ''}` : '',
    `📅 *Fecha:* ${dateFormatted}`,
    `────────────────────────`,
    `👤 *Cliente:* ${customerName}`,
    `📞 *Teléfono:* ${customerPhone}`,
    customerAddress ? `📍 *Dirección:* ${customerAddress}` : '',
    `🚚 *Modalidad:* ${deliveryMethod === 'delivery' ? 'Entrega a Domicilio' : 'Recogida en Tienda'}`,
  ].filter(Boolean);

  if (paymentMethod) {
    const payLabels: Record<string, string> = {
      transfer: 'Transferencia (Transfermóvil / EnZona)',
      zelle: 'Zelle (USD)',
      cash: 'Efectivo contra entrega',
    };
    lines.push(`💳 *Pago:* ${payLabels[paymentMethod] || paymentMethod}`);
  }

  if (managerName) {
    lines.push(`────────────────────────`);
    lines.push(`💼 *Gestor / Socio:* ${managerName} (${referralCode || 'Sin código'})`);
    if (managerPhone) lines.push(`📞 *Teléfono Gestor:* ${managerPhone}`);
  }

  lines.push(`━━━━━━━━━━━━━━━━━━━━━━━━`);
  lines.push(`📦 *DETALLE DE PRODUCTOS (${items.reduce((acc, i) => acc + i.quantity, 0)} unidades):*`);
  lines.push(`────────────────────────`);

  items.forEach((item, index) => {
    const pkgName = item.packagingName ? cleanPackagingName(item.packagingName) : '';
    const pkgLabel = pkgName ? ` [${pkgName.toUpperCase()}]` : '';
    const unitsPerPkg = item.packagingQuantity || 1;
    const totalPhysicalUnits = item.quantity * unitsPerPkg;
    const itemTotal = roundToExactCurrency(item.price * unitsPerPkg * item.quantity).toLocaleString();

    let row = `${index + 1}. *${item.quantity}x ${item.name}*${pkgLabel}\n` +
      `   └─ Subtotal: *$${itemTotal} ${item.currency}* ($${item.price.toLocaleString()} ${item.currency}/u)`;
    if (unitsPerPkg > 1) {
      row += ` (${totalPhysicalUnits} unidades físicas)`;
    }
    lines.push(row);
  });

  lines.push(`━━━━━━━━━━━━━━━━━━━━━━━━`);
  lines.push(`💰 *RESUMEN DE CUENTA:*`);
  lines.push(`────────────────────────`);

  if (subtotalCUP && subtotalCUP > 0) {
    lines.push(`• Subtotal CUP: $${subtotalCUP.toLocaleString()} CUP`);
  }
  if (subtotalMLC && subtotalMLC > 0) {
    lines.push(`• Subtotal MLC: $${subtotalMLC.toLocaleString()} MLC`);
  }

  if (couponCode && ((discountCUP || 0) > 0 || (discountMLC || 0) > 0)) {
    lines.push(`• 🎟️ *Cupón aplicado:* ${couponCode}`);
    if (discountCUP && discountCUP > 0) {
      lines.push(`  └─ Descuento: -$${discountCUP.toLocaleString()} CUP`);
    }
    if (discountMLC && discountMLC > 0) {
      lines.push(`  └─ Descuento: -$${discountMLC.toLocaleString()} MLC`);
    }
  }

  if (loyaltyDiscountCUP && loyaltyDiscountCUP > 0) {
    lines.push(`• ⭐ *Puntos PaTí canjeados:* -${loyaltyDiscountCUP.toLocaleString()} CUP (${loyaltyPointsUsed || 0} pts)`);
  }

  if (deliveryMethod === 'delivery') {
    let deliveryLabel = 'Por consultar';
    if (typeof deliveryCost === 'number') {
      deliveryLabel = `$${deliveryCost.toLocaleString()} ${deliveryCostCurrency}`;
      if (deliveryDistanceKm) {
        deliveryLabel += ` (${deliveryDistanceKm} km)`;
      } else if (deliveryZoneName) {
        deliveryLabel += ` (${deliveryZoneName})`;
      }
    } else if (deliveryCost) {
      deliveryLabel = String(deliveryCost);
    }
    lines.push(`• 🚚 *Envío:* ${deliveryLabel}`);
  } else {
    lines.push(`• 📦 *Envío:* Gratis (Recogida)`);
  }

  if (totalCUP > 0) {
    lines.push(`💵 *TOTAL FINAL CUP:* *$${totalCUP.toLocaleString()} CUP*`);
  }
  if (totalMLC > 0) {
    lines.push(`💳 *TOTAL FINAL MLC:* *$${totalMLC.toLocaleString()} MLC*`);
  }
  if (paymentCurrency && convertedTotal && convertedTotal > 0) {
    const rateNote = appliedExchangeRate ? ` (Tasa tienda: 1 ${paymentCurrency} = ${appliedExchangeRate} CUP)` : '';
    lines.push(`💱 *EQUIVALENTE EN ${paymentCurrency}:* *$${convertedTotal.toLocaleString()} ${paymentCurrency}*${rateNote}`);
  }
  if (loyaltyPointsEarned && loyaltyPointsEarned > 0) {
    lines.push(`🌟 *Puntos acumulados en este pedido:* +${loyaltyPointsEarned} pts PaTí`);
  }

  if (notes) {
    lines.push(``);
    lines.push(`📝 *Nota especial del cliente:* "${notes}"`);
  }

  lines.push(`━━━━━━━━━━━━━━━━━━━━━━━━`);
  lines.push(`🙏 ¡Gracias por su compra!`);
  lines.push(`💬 _He realizado mi pedido a través de PaTí. Por favor confírmeme cuando comiencen a prepararlo._`);

  return lines.join('\n');
}

/**
 * Opens WhatsApp directly in web or app with the encoded message.
 * Falls back to direct location change if popup is blocked by the browser.
 */
export function openWhatsAppWithOrder(phone: string, message: string): boolean {
  const cleanPhone = phone.replace(/[^0-9]/g, '');
  if (!cleanPhone) return false;
  const encodedText = encodeURIComponent(message);
  const url = `https://wa.me/${cleanPhone}?text=${encodedText}`;
  try {
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    if (!win) {
      window.location.href = url;
    }
    return true;
  } catch (e) {
    window.location.href = url;
    return true;
  }
}

export interface DemoWhatsAppPayload {
  phone: string;
  displayPhone?: string;
  message: string;
  storeName: string;
  storeId?: string;
  storeSlug?: string;
  orderNumber?: string;
  totalCUP?: number;
  totalMLC?: number;
  paymentMethod?: string;
  deliveryMethod?: string;
  kind?: 'order' | 'inquiry';
}

export function isDemoWhatsAppNumberOrStore(
  phone?: string | null,
  store?: { id?: string | null; slug?: string | null; isTrial?: boolean } | string | null
): boolean {
  const digits = String(phone || '').replace(/\D/g, '');
  const local8 = digits.slice(-8);
  const demo8 = TRIAL_WHATSAPP_NUMBER.slice(-8);
  if (local8 && local8 === demo8) return true;
  return isDemoOrTrialStore(store);
}

/**
 * Ejecuta el canal WhatsApp:
 * - Si es la tienda Demo Oficial o el número ficticio +53 5234 5678, abre el simulador interactivo Demo.
 * - Si es una tienda real, abre wa.me directo hacia el comerciante.
 */
export function openWhatsAppOrDemoSimulator(params: {
  phone: string;
  message: string;
  store?: Store | null;
  storeName?: string;
  orderNumber?: string;
  totalCUP?: number;
  totalMLC?: number;
  paymentMethod?: string;
  deliveryMethod?: string;
  kind?: 'order' | 'inquiry';
}): { handledAsDemo: boolean; opened: boolean } {
  const cleanPhone = String(params.phone || '').replace(/[^0-9]/g, '');
  const storeName = params.storeName || params.store?.settings?.name || params.store?.name || 'PaTí Demo';

  if (typeof window !== 'undefined' && isDemoWhatsAppNumberOrStore(cleanPhone, params.store)) {
    const normalizedDigits = cleanPhone.length === 8 ? `53${cleanPhone}` : (cleanPhone || TRIAL_WHATSAPP_NUMBER);
    const detail: DemoWhatsAppPayload = {
      phone: normalizedDigits,
      displayPhone: `+${normalizedDigits.slice(0, 2)} ${normalizedDigits.slice(2, 6)} ${normalizedDigits.slice(6)}`.trim(),
      message: params.message,
      storeName,
      storeId: params.store?.id,
      storeSlug: params.store?.slug,
      orderNumber: params.orderNumber,
      totalCUP: params.totalCUP,
      totalMLC: params.totalMLC,
      paymentMethod: params.paymentMethod,
      deliveryMethod: params.deliveryMethod,
      kind: params.kind || (params.orderNumber ? 'order' : 'inquiry'),
    };
    window.dispatchEvent(new CustomEvent('pati_open_demo_whatsapp', { detail }));
    return { handledAsDemo: true, opened: true };
  }

  const opened = openWhatsAppWithOrder(cleanPhone, params.message);
  return { handledAsDemo: false, opened };
}

/**
 * Copies a WhatsApp message to the clipboard with robust fallbacks.
 */
export async function copyWhatsAppMessage(message: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(message);
      return true;
    }
    const textArea = document.createElement('textarea');
    textArea.value = message;
    textArea.style.position = 'fixed';
    textArea.style.opacity = '0';
    document.body.appendChild(textArea);
    textArea.select();
    const successful = document.execCommand('copy');
    document.body.removeChild(textArea);
    return successful;
  } catch (err) {
    console.warn('Copy to clipboard failed:', err);
    return false;
  }
}
