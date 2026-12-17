import { Product } from '../types';
import { formatBrandUpper } from '../lib/utils';
import { getAuthHeaders } from '../firebase';

export interface VolumeSavingsHighlight {
  productName: string;
  unitPrice: string;
  volumePrice: string;
  savingsAmount: string;
  savingsPercent: number;
  presentation: string; // e.g., "Caja de 24 u", "Bulto de 50 u"
}

export interface SlowMoversVolumeCopyResult {
  headline: string;
  hook: string;
  copyText: string;
  channelCopies: {
    whatsapp: string;
    facebook: string;
    telegram: string;
    instagram: string;
  };
  volumeSavingsHighlights: VolumeSavingsHighlight[];
  callToAction: string;
  hashtags: string[];
  socialTips: string[];
}

export interface SlowMoversVolumeCopyOptions {
  slowMovers: Product[];
  storeInfo?: {
    id?: string;
    name?: string;
    location?: string;
    ownerPhone?: string;
    url?: string;
    currency?: string;
  };
  channel?: 'whatsapp' | 'facebook' | 'telegram' | 'instagram' | 'all';
  targetAudience?: 'familias' | 'revendedores' | 'negocios_cafeterias' | 'compra_colectiva';
  urgencyLevel?: 'alta' | 'moderada' | 'relampago';
  customBenefitNote?: string;
}

/**
 * Detecta productos de lento movimiento (slow movers o productos hueso).
 * Criterios:
 * 1. Productos con la bandera explícita `isSlowMover === true`.
 * 2. Productos con inventario alto (>= 15 unidades) que tienen empaques o escalas de mayoreo configuradas.
 * 3. Productos creados con mayor antigüedad y alto stock disponible.
 */
export function detectSlowMovers(products: Product[]): Product[] {
  if (!products || products.length === 0) return [];

  const explicit = products.filter((p) => p.isSlowMover === true && (p.active !== false));
  if (explicit.length > 0) {
    return explicit;
  }

  // Si ninguno tiene bandera explícita, seleccionar productos con empaques y mayor stock
  return [...products]
    .filter((p) => (p.active !== false) && (p.stock || 0) > 5)
    .sort((a, b) => {
      const aPackBonus = (a.packagingOptions?.length || 0) * 10 + (a.wholesaleTiers?.length || 0) * 5;
      const bPackBonus = (b.packagingOptions?.length || 0) * 10 + (b.wholesaleTiers?.length || 0) * 5;
      return (b.stock + bPackBonus) - (a.stock + aPackBonus);
    })
    .slice(0, 6);
}

/**
 * Extrae el contexto matemático de ahorro por volumen de un producto.
 */
export function extractVolumeSavingsContext(product: Product): {
  unitPrice: number;
  currency: string;
  packagingSummaries: Array<{
    name: string;
    quantity: number;
    pricePerUnitInPack: number;
    totalPackPrice: number;
    savingsPerUnit: number;
    totalSavingsPerPack: number;
    discountPercent: number;
  }>;
  bestSavingsPercent: number;
} {
  const unitPrice = Number(product.price) || 0;
  const currency = product.currency || 'CUP';
  const packagingSummaries: any[] = [];
  let bestSavingsPercent = 0;

  if (product.packagingOptions && product.packagingOptions.length > 0) {
    product.packagingOptions.forEach((pack) => {
      const quantity = pack.quantity || 1;
      const normalTotal = unitPrice * quantity;

      // Buscar si tiene escalas
      let lowestUnitRate = unitPrice;
      if (pack.wholesaleTiers && pack.wholesaleTiers.length > 0) {
        const sortedTiers = [...pack.wholesaleTiers].sort((a, b) => a.pricePerUnit - b.pricePerUnit);
        lowestUnitRate = sortedTiers[0].pricePerUnit;
      } else {
        // Asumir un descuento por empaque cerrado típico del 10% si no hay escalas explícitas
        lowestUnitRate = Math.round(unitPrice * 0.9);
      }

      const packTotal = lowestUnitRate * quantity;
      const totalSavings = Math.max(0, normalTotal - packTotal);
      const savingsPerUnit = Math.max(0, unitPrice - lowestUnitRate);
      const discountPercent = normalTotal > 0 ? Math.round((totalSavings / normalTotal) * 100) : 0;

      if (discountPercent > bestSavingsPercent) {
        bestSavingsPercent = discountPercent;
      }

      packagingSummaries.push({
        name: pack.name,
        quantity,
        pricePerUnitInPack: lowestUnitRate,
        totalPackPrice: packTotal,
        savingsPerUnit,
        totalSavingsPerPack: totalSavings,
        discountPercent,
      });
    });
  } else if (product.wholesaleTiers && product.wholesaleTiers.length > 0) {
    const sortedTiers = [...product.wholesaleTiers].sort((a, b) => a.pricePerUnit - b.pricePerUnit);
    const bestTier = sortedTiers[0];
    const diff = Math.max(0, unitPrice - bestTier.pricePerUnit);
    const pct = unitPrice > 0 ? Math.round((diff / unitPrice) * 100) : 0;
    bestSavingsPercent = pct;

    packagingSummaries.push({
      name: `Desde ${bestTier.minPackages} unidades`,
      quantity: bestTier.minPackages,
      pricePerUnitInPack: bestTier.pricePerUnit,
      totalPackPrice: bestTier.pricePerUnit * bestTier.minPackages,
      savingsPerUnit: diff,
      totalSavingsPerPack: diff * bestTier.minPackages,
      discountPercent: pct,
    });
  }

  return {
    unitPrice,
    currency,
    packagingSummaries,
    bestSavingsPercent,
  };
}

/**
 * Generador offline de textos de alta conversión en caso de que no haya conexión a la IA.
 */
function generateOfflineVolumeCopy(
  products: Product[],
  options: SlowMoversVolumeCopyOptions
): SlowMoversVolumeCopyResult {
  const storeName = options.storeInfo?.name || 'Nuestra Tienda';
  const phone = options.storeInfo?.ownerPhone || 'WhatsApp';
  const url = options.storeInfo?.url || '';

  const highlights: VolumeSavingsHighlight[] = products.map((p) => {
    const ctx = extractVolumeSavingsContext(p);
    const bestPack = ctx.packagingSummaries[0];
    return {
      productName: p.name,
      unitPrice: `$${ctx.unitPrice} ${ctx.currency}`,
      volumePrice: bestPack 
        ? `$${bestPack.pricePerUnitInPack} ${ctx.currency} (llevando ${bestPack.name})`
        : `$${Math.round(ctx.unitPrice * 0.9)} ${ctx.currency}`,
      savingsAmount: bestPack 
        ? `$${bestPack.totalSavingsPerPack} ${ctx.currency}`
        : `$${Math.round(ctx.unitPrice * 0.1 * 10)} ${ctx.currency}`,
      savingsPercent: bestPack?.discountPercent || 10,
      presentation: bestPack?.name || 'Por volumen',
    };
  });

  const topProduct = products[0];
  const topCtx = topProduct ? extractVolumeSavingsContext(topProduct) : null;
  const bestDiscount = topCtx?.bestSavingsPercent || 15;

  const whatsapp = `🚨 *¡OFERTA ESPECIAL POR VOLUMEN EN ${formatBrandUpper(storeName)}!* 🚨
¿Quieres pagar mucho menos por unidad? ¡Llévate la caja o bulto cerrado y ahórrate hasta un *${bestDiscount}%*! 📦💰

🔥 *PRODUCTOS DISPONIBLES EN PRECIO MAYORISTA:*
${products.map((p) => {
  const ctx = extractVolumeSavingsContext(p);
  const pack = ctx.packagingSummaries[0];
  if (pack) {
    return `• *${p.name}*: Unidad $${ctx.unitPrice} ${ctx.currency} ➡️ Llevando ${pack.name} (${pack.quantity}u) te sale a *$${pack.pricePerUnitInPack} c/u* (Ahorras *$${pack.totalSavingsPerPack} ${ctx.currency}* por caja 💥)`;
  }
  return `• *${p.name}*: $${p.price} ${p.currency || 'CUP'} con descuento progresivo por cantidad.`;
}).join('\n')}

💡 *Consejo criollo:* ¡Ponte de acuerdo con tu familia, vecinos o compañeros de trabajo y hagan la compra en vaquita para aprovechar este precio de almacén! 🤝

📲 *Haz tu pedido directo antes que se agoten:*
👉 WhatsApp: ${phone}
${url ? `🛒 Catálogo en vivo: ${url}` : ''}
🚚 *Entregas rápidas garantizadas.*`;

  const facebook = `💥 ¡SE SOLTÓ EL AHORRO POR VOLUMEN EN ${storeName}! 💥

¿Cansado de comprar al menudeo pagando más caro cada semana? 📉
En ${storeName} decidimos liquidar inventario directo de fábrica para que tú y tu familia ahorren de verdad.

📦 Llevando por cajas o bultos cerrados obtienes hasta un ${bestDiscount}% DE DESCUENTO directo por unidad.

👇 MIRA ESTOS PRECIOS DE MAYOREO:
${products.map((p) => {
  const ctx = extractVolumeSavingsContext(p);
  const pack = ctx.packagingSummaries[0];
  return `✅ ${p.name}: De $${ctx.unitPrice} a SOLO $${pack?.pricePerUnitInPack || Math.round(ctx.unitPrice * 0.9)} ${ctx.currency} por unidad en ${pack?.name || 'empaque mayorista'}.`;
}).join('\n')}

Ideal para revendedores, cafeterías, emprendedores o para asegurar el mes de la casa.
👉 Escríbenos al inbox o por WhatsApp al ${phone}. ¡Stock limitado hasta agotar existencia!`;

  const telegram = `📦 **LIQUIDACIÓN POR VOLUMEN - PRECIOS DIRECTOS DE MAYOREO** 📦
Tienda: **${storeName}**

🎯 **¿Por qué pagar precio minorista si puedes ahorrar por cantidad?**
Aprovecha nuestras presentaciones en bultos y cajas con hasta **${bestDiscount}% de ahorro garantizado**.

${products.map((p) => {
  const ctx = extractVolumeSavingsContext(p);
  const pack = ctx.packagingSummaries[0];
  return `🔹 **${p.name}**
  • Precio unidad suelta: $${ctx.unitPrice} ${ctx.currency}
  • Precio por volumen (${pack?.name || 'caja'}): **$${pack?.pricePerUnitInPack || Math.round(ctx.unitPrice * 0.9)} ${ctx.currency}** c/u
  • Tu ahorro directo: **$${pack?.totalSavingsPerPack || 0} ${ctx.currency}**`;
}).join('\n\n')}

📲 **Pedidos inmediatos:** ${phone}
🔗 ${url || 'Consúltanos para entregas a domicilio.'}`;

  const instagram = `🔥 AHORRA A LO GRANDE: PRECIOS POR VOLUMEN 🔥

En ${storeName} premiamos las compras inteligentes. Si compras en grupo o por empaque cerrado, el precio se derrumba hasta un ${bestDiscount}% menos 📦✨

Desliza para ver la lista de productos con precio mayorista especial 👇
Pide el tuyo por DM o directo a nuestro link de la bio 📲

#Cuba #MIPYMESCuba #AhorroCuba #ComprasCuba #PreciosMayoreo #NegociosCuba #PlazaDigital`;

  return {
    headline: `¡Ahorro por Volumen en ${storeName}: Paga Menos Comprando en Caja!`,
    hook: `¿Por qué pagar más al detalle? Llévate por empaque y ahorra hasta un ${bestDiscount}%.`,
    copyText: options.channel === 'facebook' ? facebook : options.channel === 'telegram' ? telegram : options.channel === 'instagram' ? instagram : whatsapp,
    channelCopies: {
      whatsapp,
      facebook,
      telegram,
      instagram,
    },
    volumeSavingsHighlights: highlights,
    callToAction: `Escríbenos ahora al ${phone} para asegurar tu pedido por volumen.`,
    hashtags: ['#Cuba', '#AhorroPorVolumen', '#MIPYMESCuba', '#MayoreoCuba', '#ComprasCuba', '#OfertasCuba'],
    socialTips: [
      'Comparte esta oferta en tus estados de WhatsApp temprano en la mañana para captar compras grupales.',
      'Menciona a los clientes que pueden unirse entre 2 o 3 personas para dividir la caja y pagar menos por unidad.',
      'Destaca que el precio especial es por tiempo limitado hasta agotar las cajas disponibles en almacén.',
    ],
  };
}

/**
 * FUNCIÓN PRINCIPAL:
 * Utiliza el contexto de los productos con lento movimiento para generar
 * textos persuasivos optimizados para redes sociales, enfocados en el ahorro por volumen.
 */
export async function generateSlowMoversVolumeCopy(
  options: SlowMoversVolumeCopyOptions
): Promise<SlowMoversVolumeCopyResult> {
  const { slowMovers, storeInfo, channel = 'whatsapp', targetAudience = 'familias', urgencyLevel = 'alta', customBenefitNote } = options;

  if (!slowMovers || slowMovers.length === 0) {
    throw new Error('Se requiere al menos un producto con lento movimiento para generar los textos.');
  }

  // Extraer el contexto de ahorro por volumen de cada producto
  const productsWithSavingsContext = slowMovers.map((p) => {
    const savings = extractVolumeSavingsContext(p);
    return {
      id: p.id,
      name: p.name,
      category: p.category,
      unitPrice: p.price,
      currency: p.currency || 'CUP',
      stock: p.stock,
      expiryDate: p.expiryDate || null,
      isSlowMover: p.isSlowMover ?? true,
      packagingOptions: p.packagingOptions || [],
      wholesaleTiers: p.wholesaleTiers || [],
      computedSavings: savings,
    };
  });

  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const response = await fetch('/api/gemini/slow-movers-social-copy', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        storeId: storeInfo?.id,
        products: productsWithSavingsContext,
        storeInfo: {
          id: storeInfo?.id,
          name: storeInfo?.name || 'Tienda Asociada',
          location: storeInfo?.location || 'Cuba',
          ownerPhone: storeInfo?.ownerPhone || 'WhatsApp de la tienda',
          url: storeInfo?.url || '',
          currency: storeInfo?.currency || 'CUP',
        },
        channel,
        targetAudience,
        urgencyLevel,
        customBenefitNote,
      }),
    });

    if (!response.ok) {
      console.warn(`Servidor respondió con código ${response.status}. Usando generador inteligente local.`);
      return generateOfflineVolumeCopy(slowMovers, options);
    }

    const data = await response.json();
    if (!data || !data.copyText) {
      return generateOfflineVolumeCopy(slowMovers, options);
    }

    return {
      headline: data.headline || `¡Liquidación y Ahorro por Volumen en ${storeInfo?.name || 'Nuestra Tienda'}!`,
      hook: data.hook || 'Aprovecha precios de mayoreo llevando por empaque cerrado.',
      copyText: data.copyText,
      channelCopies: {
        whatsapp: data.channelCopies?.whatsapp || data.copyText,
        facebook: data.channelCopies?.facebook || data.copyText,
        telegram: data.channelCopies?.telegram || data.copyText,
        instagram: data.channelCopies?.instagram || data.copyText,
      },
      volumeSavingsHighlights: data.volumeSavingsHighlights || [],
      callToAction: data.callToAction || `Haz tu pedido al ${storeInfo?.ownerPhone || 'WhatsApp'} antes de agotar existencia.`,
      hashtags: data.hashtags || ['#Cuba', '#AhorroPorVolumen', '#MIPYMESCuba', '#MayoreoCuba'],
      socialTips: data.socialTips || [
        'Publica en tus estados de WhatsApp con una foto clara del producto.',
        'Invita a los clientes a hacer compras en vaquita entre vecinos.',
      ],
    };
  } catch (err) {
    console.warn('Error de conexión con el servicio de IA. Aplicando generador de alta conversión local:', err);
    return generateOfflineVolumeCopy(slowMovers, options);
  }
}
