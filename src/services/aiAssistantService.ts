import { Product, Store } from '../types';
import { getAuthHeaders } from '../firebase';
import { getAllStoresFromOfflineCache, isStoreDeleted } from '../utils/offlineCache';

export function getClientOfflineAssistantResponse(
  userMessage: string,
  products: Product[] = [],
  storeInfo?: any,
  isAdmin: boolean = false,
  knownStores?: Store[]
): string {
  const q = (userMessage || "").toLowerCase();
  const storeName = storeInfo?.name || "nuestra tienda en PaTí";
  const currency = storeInfo?.settings?.enabledCurrencies?.[0] || "CUP";

  // 1. CONSULTAS DE ADMINISTRADOR: ARQUEO Y CIERRE DE CAJA (STRICTLY ADMIN)
  if (isAdmin && (q.includes("arqueo") || q.includes("cierre de caja") || q.includes("cuadre") || q.includes("cuadrar caja"))) {
    return `¡Estimado Administrador! El **Arqueo y Cierre de Caja Diario** en PaTí está diseñado para cuadre perfecto sin discrepancias:

📊 **Pasos en el Panel de Administración (Dashboard)**:
1. Diríjase a la pestaña **"Cierre de Caja"** en su panel administrativo.
2. El sistema totaliza automáticamente los pedidos completados del día desglosados en **${currency}**, divisas y transferencias electrónicas (Transfermóvil / EnZona).
3. Ingrese el conteo físico de efectivo en gaveta: el sistema calcula la diferencia al centavo y emite el balance de auditoría.
4. Puede exportar el reporte consolidado o enviarlo directamente a su registro contable.`;
  }

  // 2. CONSULTAS DE ADMINISTRADOR: ROTACIÓN DE STOCK Y PRODUCTOS LENTOS (STRICTLY ADMIN)
  if (isAdmin && (q.includes("rotación") || q.includes("rotacion") || q.includes("optimizar precios") || q.includes("hueso") || q.includes("lento movimiento"))) {
    return `¡Estimado Administrador! Para acelerar la **Rotación de Stock y Maximizar Rentabilidad**:

⚡ **Estrategias Recomendadas en PaTí**:
1. **Identificar Productos de Lenta Rotación**: Filtre en su inventario artículos con más de 15 días sin movimiento o cercanos a vencimiento.
2. **Promociones y Descuentos Flash**: Cree ofertas temporales o dinámicas 2x1 desde la pestaña **Promociones**, sin perforar nunca el margen de ganancia protegido.
3. **Escalas por Empaque**: Ofrezca bultos o cajas completas con precio especial por volumen para compradores mayoristas o negocios aliados.
4. **Generador de Marketing con IA**: Use la herramienta de redes sociales en su panel para generar textos comerciales persuasivos para WhatsApp y Facebook.`;
  }

  // 3. CONSULTAS SOBRE MARGEN PROTEGIDO O COSTOS INTERNOS
  const asksAboutMarginOrCost = 
    q.includes("margen") || 
    q.includes("costo") || 
    q.includes("ganancia") || 
    q.includes("suelo") || 
    q.includes("piso") ||
    q.includes("cuanto ganas") ||
    q.includes("cuánto ganas") ||
    q.includes("precio de costo") ||
    q.includes("precio costo") ||
    q.includes("margen protegido");

  if (asksAboutMarginOrCost) {
    if (!isAdmin) {
      return `¡Con mucho gusto le oriento, estimado cliente! En ${storeName}, los costos de compra a proveedores y márgenes comerciales son información de gestión contable interna de la administración.

Para nuestros clientes y compradores ofrecemos:
• **Precios Claros y Transparentes**: Mostrados en ${currency} en cada producto del catálogo.
• **Ahorro por Volumen**: Opciones de compra por mayor y empaques completos (cajas, paquetes o sacos) donde a mayor cantidad, menor es el precio por unidad.
• **Compra Inmediata**: Agregue lo que necesite al **Carrito PaTí** (arriba a la derecha) para enviar su pedido por WhatsApp y coordinar su entrega.

¿Desea consultar el precio o las opciones de empaque de algún producto en especial?`;
    }

    return `¡Estimado Administrador! En el ecosistema PaTí, el **Margen de Protección de Ganancias** es la salvaguarda financiera suprema de su negocio:

🛡️ **Reglas Fundamentales del Margen Protegido**:
1. **Tope Legal y Comercial (Hasta 50%)**: El margen se configura hasta un máximo del 50%. Ningún descuento ni escala puede jamás vender por debajo del **Precio Piso Protegido (P_piso)**.
2. **Fórmula de Seguridad**: \`P_piso = Costo / (1 - MargenProtegido%)\`. Si un producto le cuesta $850 CUP y fija un margen de 15%, su precio mínimo inviolable es $1,000 CUP ($150 CUP de ganancia neta garantizada por unidad).
3. **Escalas Decrecientes Seguras**: Al configurar mayoreo, el sistema valida que cada escala de mayor volumen tenga un precio unitario menor que la anterior, pero siempre superior a P_piso.`;
  }

  // 4. PREGUNTA SUGERIDA: PRODUCTOS MÁS VENDIDOS / POPULARES
  if (
    q.includes("más vendidos") || 
    q.includes("mas vendidos") || 
    q.includes("más vendido") || 
    q.includes("vendidos") || 
    q.includes("populares") || 
    q.includes("destacados") || 
    q.includes("lo que más sale") || 
    q.includes("recomendados")
  ) {
    if (products && products.length > 0) {
      const topItems = products.slice(0, 4).map((p: Product) => {
        const price = `$${Number(p.price || 0).toLocaleString()} ${p.currency || currency}`;
        const packaging = p.packagingOptions && p.packagingOptions.length > 0
          ? ` • Empaques: ${p.packagingOptions.map((o: any) => o.name).join(", ")}`
          : "";
        return `• **${p.name}** — ${price} (Stock: ${p.stock ?? "Disponible"}${packaging})`;
      }).join("\n");

      return `¡Con mucho gusto! Estos son algunos de los productos más solicitados y con mayor preferencia en ${storeName}: 🌟🛍️

${topItems}

💡 **¿Cómo pedirlos?**:
Puede agregarlos directamente al **Carrito PaTí** (ubicado arriba a la derecha en su pantalla) para enviarlos por WhatsApp y coordinar su entrega inmediata. ¿Le gustaría saber más sobre alguno de ellos?`;
    }

    return `¡En ${storeName} contamos con una excelente selección de productos de alta rotación! 🌟
Consulte las primeras filas de nuestro catálogo para ver los artículos destacados con precios actualizados en ${currency}. Puede agregarlos al **Carrito PaTí** (arriba a la derecha) para pedir por WhatsApp.`;
  }

  // 5. PREGUNTA SUGERIDA: AHORRO POR COMPRAR EN CANTIDAD O EMPAQUES / MAYOREO
  if (
    q.includes("ahorro") || 
    q.includes("cantidad") || 
    q.includes("empaque") || 
    q.includes("empaques") || 
    q.includes("caja") || 
    q.includes("cajas") || 
    q.includes("fardo") || 
    q.includes("mayoreo") || 
    q.includes("mayor") || 
    q.includes("escalas")
  ) {
    const productsWithPackaging = products.filter((p: Product) => p.packagingOptions && p.packagingOptions.length > 0);

    let packagingExamples = "";
    if (productsWithPackaging.length > 0) {
      packagingExamples = "\n\n📦 **Ejemplos disponibles en esta tienda**:\n" + productsWithPackaging.slice(0, 3).map((p: Product) => {
        const opts = (p.packagingOptions || []).map((o: any) => `${o.name} (${o.quantity} u.)`).join(" / ");
        return `• **${p.name}**: disponible en ${opts}.`;
      }).join("\n");
    }

    return `¡En ${storeName} premiamos su compra en volumen con ahorro directo! 📦🎉

• **Escalas Decrecientes**: Al comprar empaques cerrados (cajas, fardos, paquetes o sacos), el precio por cada unidad baja considerablemente.
• **Precios Claros**: Cada ficha de producto muestra el precio por unidad suelta y la escala con descuento por empaque.
• **Ahorro Familiar o para Negocios**: Ideal para familias que compran el mes completo, cafeterías o comerciantes aliados.${packagingExamples}

Al agregar empaques al **Carrito PaTí** (arriba a la derecha), verá el descuento aplicado automáticamente antes de enviar su pedido a WhatsApp.`;
  }

  // 6. PREGUNTA SUGERIDA: DÓNDE ESTÁ EL CARRITO Y CÓMO PEDIR POR WHATSAPP
  if (
    q.includes("carrito") || 
    q.includes("whatsapp") || 
    q.includes("pedir") || 
    q.includes("ordenar") || 
    q.includes("cómo comprar") || 
    q.includes("como comprar") || 
    q.includes("pasos")
  ) {
    return `¡Comprar en ${storeName} es fácil, seguro y sin registros complicados! 🛒✨

📍 **¿Dónde está el Carrito PaTí?**:
El carrito se encuentra siempre visible en la **esquina superior derecha** de la cabecera (con el medallón dorado de PaTí y el monto acumulado). En teléfonos móviles también lo tiene disponible en la barra inferior.

📲 **Pasos para realizar su pedido en 3 minutos**:
1. Explore el catálogo y toque **"Agregar al Carrito"** en los productos o empaques deseados.
2. Toque el **Carrito PaTí (arriba a la derecha)** para revisar su selección, cantidades y calcular el flete con su dirección.
3. Presione el botón verde **"Confirmar Pedido por WhatsApp"**: se abrirá su WhatsApp con la orden ya redactada y desglosada para que el comerciante le despache de inmediato.`;
  }

  // 7. PREGUNTA SUGERIDA: FORMAS DE PAGO ACEPTADAS
  if (
    q.includes("forma de pago") || 
    q.includes("formas de pago") || 
    q.includes("métodos de pago") || 
    q.includes("metodos de pago") || 
    q.includes("pago") || 
    q.includes("pagos") || 
    q.includes("transfermovil") || 
    q.includes("transfermóvil") || 
    q.includes("enzona") || 
    q.includes("zelle") || 
    q.includes("efectivo") || 
    q.includes("moneda") || 
    q.includes("cup") || 
    q.includes("mlc")
  ) {
    const methods = storeInfo?.settings?.activePaymentMethods?.join(", ") || "Efectivo contra entrega, Transfermóvil, EnZona y Zelle";
    return `En ${storeName} aceptamos las siguientes vías de pago para su total tranquilidad: 💳💵

• **Transferencia electrónica cubana**: Transfermóvil y EnZona (recibe el número de tarjeta al coordinar por WhatsApp).
• **Efectivo contra entrega**: Paga directamente al mensajero cuando reciba sus productos en mano.
• **Monedas habilitadas**: Pesos Cubanos (${currency}) y divisas (MLC/USD según disponibilidad).
• **Vías activas en tienda**: ${methods}.

Al confirmar su compra en el Carrito PaTí, usted elige el método que prefiera antes de enviar el pedido.`;
  }

  // 8. PREGUNTA SUGERIDA: ENTREGA A DOMICILIO Y FLETES
  if (
    q.includes("entrega") || 
    q.includes("domicilio") || 
    q.includes("flete") || 
    q.includes("fletes") || 
    q.includes("envio") || 
    q.includes("envío") || 
    q.includes("envíos") || 
    q.includes("mensajería") || 
    q.includes("mensajero") || 
    q.includes("reparto")
  ) {
    return `¡Contamos con servicio de mensajería y entrega a domicilio rápida! 🛵💨

📍 **¿Cómo funciona el cálculo del flete?**:
1. En el **Carrito PaTí** (arriba a la derecha), ingrese su municipio y dirección.
2. El sistema calcula la distancia real en kilómetros desde ${storeName} hasta su destino y aplica la tarifa correspondiente.
3. El costo del flete se suma de forma transparente a su cuenta para que no haya sorpresas.
4. Al confirmar por WhatsApp, el vendedor le notificará el tiempo estimado de entrega y los datos del mensajero.`;
  }

  // 8B. PLANIFICADOR DE COMPRAS, COMBOS FAMILIARES Y COMIDAS (PARA CLIENTES)
  const isMealOrBundleRequest =
    q.includes("combo") ||
    q.includes("comida") ||
    q.includes("domingo") ||
    q.includes("almuerzo") ||
    q.includes("cena") ||
    q.includes("desayuno") ||
    q.includes("personas") ||
    q.includes("familia") ||
    q.includes("armar") ||
    q.includes("ármame") ||
    q.includes("sugiéreme") ||
    q.includes("sugiereme") ||
    q.includes("aseo") ||
    q.includes("limpieza") ||
    q.includes("canasta") ||
    q.includes("despensa");

  if (!isAdmin && isMealOrBundleRequest && products.length > 0) {
    const inStock = products.filter((p) => (p.stock || 0) > 0);
    const wantsAseo = q.includes("aseo") || q.includes("limpieza") || q.includes("hogar");
    const peopleMatch = q.match(/(\d+)\s*persona/);
    const peopleCount = peopleMatch ? Math.max(1, Math.min(12, parseInt(peopleMatch[1], 10))) : 4;

    const selected: { product: Product; qty: number }[] = [];
    const pickMatch = (regex: RegExp, qty: number) => {
      const found = inStock.find((p) => !selected.some((s) => s.product.id === p.id) && regex.test(`${p.name} ${p.category}`.toLowerCase()));
      if (found) {
        selected.push({ product: found, qty: Math.min(qty, Math.max(1, found.stock)) });
      }
    };

    if (wantsAseo) {
      pickMatch(/(detergente|jabón|jabon|aseo|limpieza)/, peopleCount >= 4 ? 2 : 1);
      pickMatch(/(papel|higiene|crema|pasta dental|cloro)/, 2);
      pickMatch(/(aceite|arroz|frijol)/, 1);
    } else {
      pickMatch(/(pollo|cerdo|picadillo|carne|cárnico)/, peopleCount >= 4 ? 2 : 1);
      pickMatch(/arroz/, peopleCount >= 4 ? 2 : 1);
      pickMatch(/(frijol|grano)/, 1);
      pickMatch(/aceite/, 1);
      pickMatch(/(refresco|tukola|bebida|jugo|cerveza|malta)/, peopleCount >= 4 ? 4 : 2);
    }

    if (selected.length === 0) {
      inStock.slice(0, 3).forEach((p) => selected.push({ product: p, qty: 1 }));
    }

    if (selected.length > 0) {
      const lines = selected
        .map(({ product, qty }) => `• **${qty}x ${product.name}** — $${(product.price * qty).toLocaleString()} ${product.currency}`)
        .join('\n');
      const bundleMarker = `[ADD_BUNDLE:${selected.map((s) => `${s.product.id}:${s.qty}`).join(',')}]`;

      return `¡Con mucho gusto te armo esta selección práctica con inventario disponible en **${storeName}**! 🧺✨\n\n${lines}\n\nPuedes agregar todo este combo directo a tu carrito con el botón de abajo y ajustar las cantidades antes de confirmar por WhatsApp.\n${bundleMarker}`;
    }
  }

  // 9. BÚSQUEDA DE PRODUCTO POR NOMBRE O CATEGORÍA
  const matchingProducts = products.filter((p: Product) => {
    const name = (p.name || "").toLowerCase();
    const cat = (p.category || "").toLowerCase();
    const words = q.split(/\s+/).filter((w: string) => w.length > 2);
    return words.some((w: string) => name.includes(w) || cat.includes(w));
  });

  if (matchingProducts.length > 0) {
    const topMatches = matchingProducts.slice(0, 4).map((p: Product) => {
      const priceText = `$${Number(p.price || 0).toLocaleString()} ${p.currency || currency}`;
      const stockText = p.stock > 0 ? `Stock: ${p.stock} u.` : "Bajo pedido";
      return `• **${p.name}** — ${priceText} (${stockText})`;
    }).join("\n");

    return `¡Encontré estos artículos en el catálogo de ${storeName} que coinciden con su consulta! 🎉

${topMatches}

Puede agregarlos directamente al **Carrito PaTí** (arriba a la derecha) para pedir por WhatsApp. ¿Desea consultar detalles de empaque o mayoreo?`;
  }

  // 9B. CONSULTA DE TIENDAS ACTIVAS POR PROVINCIA / LOGÍSTICA EN CUBA
  const asksStoresOrCoverage =
    q.includes("tienda") ||
    q.includes("tiendas") ||
    q.includes("provincia") ||
    q.includes("camagüey") ||
    q.includes("camaguey") ||
    q.includes("villa clara") ||
    q.includes("sagua") ||
    q.includes("habana") ||
    q.includes("logística") ||
    q.includes("logistica") ||
    q.includes("cobertura") ||
    q.includes("plaza");

  const activeKnownStores = (knownStores && knownStores.length > 0
    ? knownStores
    : getAllStoresFromOfflineCache()
  ).filter((s) => s && !isStoreDeleted(s) && s.active !== false && s.status !== 'suspended' && s.status !== 'disabled');

  if (asksStoresOrCoverage && activeKnownStores.length > 0) {
    const storeLines = activeKnownStores.map((st) => {
      const loc = [st.location?.municipality, st.location?.province].filter(Boolean).join(", ") || "Cuba";
      const delivery = st.settings?.homeDeliveryEnabled === false ? "Recogida en tienda" : "Envío a domicilio y recogida";
      return `• **${st.name}** (${loc}) — ${delivery}`;
    }).join("\n");

    return `En **PaTí Plaza Digital** operamos actualmente con **${activeKnownStores.length} tiendas activas** en diferentes provincias de Cuba:\n\n${storeLines}\n\nPuede explorarlas directamente desde la Plaza Central o filtrar por su provincia y municipio.`;
  }

  // 10. RESPUESTA DE BIENVENIDA Y ORIENTACIÓN
  return `¡Hola! Es un placer atenderle. Soy **PaTí**, su Asistente Virtual Oficial en ${storeName}. 🇨🇺✨

Puedo colaborarle de inmediato con:
• 🛍️ **Más Vendidos**: Pregunte por los productos destacados del día.
• 📦 **Ahorro por Empaque**: Escalas con descuento por compras al por mayor.
• 🛒 **Carrito PaTí**: Ubicado arriba a la derecha para enviar su orden a WhatsApp.
• 💳 **Formas de Pago**: Efectivo, Transfermóvil, EnZona y monedas disponibles.
• 🛵 **Envíos a Domicilio**: Cálculo de fletes transparentes por distancia.

¿En qué producto o consulta le puedo asesorar?`;
}

export async function getAssistantResponse(
  userMessage: string, 
  products: Product[], 
  chatHistory: { role: 'user' | 'model', parts: { text: string }[] }[],
  storeInfo?: any,
  isAdmin: boolean = false
) {
  const knownStores = getAllStoresFromOfflineCache()
    .filter((s) => s && !isStoreDeleted(s) && s.active !== false && s.status !== 'suspended' && s.status !== 'disabled')
    .map((s) => ({
      id: s.id,
      slug: s.slug,
      name: s.name,
      active: s.active,
      status: s.status,
      isTrial: s.isTrial,
      location: s.location,
      settings: {
        homeDeliveryEnabled: s.settings?.homeDeliveryEnabled,
        description: s.settings?.description,
      },
    }));

  try {
    const headers = await getAuthHeaders({ "Content-Type": "application/json" });
    const response = await fetch("/api/gemini/chat", {
      method: "POST",
      headers,
      body: JSON.stringify({
        userMessage,
        products,
        chatHistory,
        storeInfo,
        isAdmin,
        knownStores
      }),
    });

    if (!response.ok) {
      throw new Error(`Error del servidor: ${response.statusText}`);
    }

    const data = await response.json();
    
    if (!data.text) {
      throw new Error("Respuesta vacía del servidor");
    }

    return data.text;
  } catch (error) {
    console.warn("Fallo temporal de API remota, usando motor local PaTí:", error);
    return getClientOfflineAssistantResponse(userMessage, products, storeInfo, isAdmin, knownStores as any);
  }
}
