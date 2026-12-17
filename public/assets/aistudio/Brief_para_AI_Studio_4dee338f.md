# PaTi Plaza Digital — Brief de mejora para AI Studio

**Contexto:** PaTi es una plataforma de tiendas online para comercios locales en Cuba (pagos por Transfermóvil/EnZona, Zelle y efectivo; pedidos coordinados por WhatsApp; precios en CUP/MLC). La tienda de prueba evaluada es «Bodegn Miramar». La evaluación se hizo recorriendo la tienda con sesión de administrador, viendo tanto la vista de cliente como los elementos de administración que hoy se exponen en ella. Objetivo: corregir lo que falla, separar roles y añadir las funcionalidades que marcan las tendencias actuales del comercio electrónico (catálogo legible por asistentes de IA, personalización, comercio social y checkout móvil).

---

## PROMPT LISTO PARA PEGAR EN AI STUDIO

> Actúa como arquitecto y desarrollador senior de esta plataforma de tiendas online (PaTi Plaza Digital). Antes de cambiar nada, revisa el código actual y dime qué partes ya cumplen cada punto y cuáles no. Después aplica los cambios en este orden de prioridad, manteniendo el diseño visual actual, el rendimiento en móvil y todo lo que ya funciona (buscador en vivo, comparador, variantes y escalas de mayoreo, modo oscuro, guía de primer pedido, catálogo descargable).
>
> **1. Separación estricta de roles (crítico).** La vista pública de la tienda no debe mostrar ningún elemento de administración a un visitante: ni el aviso «MODO TIENDA DE PRUEBA» con los botones CREAR PRODUCTO / CARGAR PRODUCTOS DE EJEMPLO / PANEL TIENDA, ni «ADMINISTRAR TIENDA», ni «Moderar Reseñas», ni el perfil con «SuperAdmin Plaza / Dashboard / Crear Nueva Tienda», ni el asistente saludando como «Administrador». Todo eso solo debe renderizarse si la sesión tiene rol de administrador o dueño de tienda, y la vista de cliente debe tener su propia cuenta («Mi Cuenta» de cliente: mis pedidos, mis datos, mis favoritos). Además, la tienda pública debe poder abrirse sin iniciar sesión en Google: el catálogo es público; el login solo se pide al administrar o al consultar pedidos.
>
> **2. Integridad de datos (crítico).** Las valoraciones deben salir de una única fuente: hoy la tarjeta del Arroz Criollo muestra 4,9 estrellas con 18 opiniones, pero su panel de reseñas dice «5,0 • 0 opiniones». Las existencias deben ser un valor único y consistente: hoy el arroz muestra 120 unidades en una carga y 250 en otra sin ventas de por medio. Corrige también: la foto del Refresco TuKola es una lata de Coca-Cola; el correo de Zelle de ejemplo «zelle.pagos@ejemplo.com» debe sustituirse por un campo configurable por tienda, validado y nunca con datos de ejemplo en producción; y el nombre de la tienda debe ser «Bodega Miramar» (hoy «Bodegn Miramar»), incluida la URL amigable.
>
> **3. Ficha de producto completa.** Hoy el producto solo existe como tarjeta con la descripción truncada. Crea una página de producto por artículo (URL propia y compartible) con: descripción completa, galería de varias fotos con zoom, especificaciones (peso/contenido, marca, fecha de caducidad cuando aplique, ingredientes o información nutricional en víveres), existencias en tiempo real, variantes y escalas de mayoreo (que ya existen), reseñas reales del producto, y datos estructurados (schema.org/Product con precio, moneda y disponibilidad) para que buscadores y asistentes de IA puedan leer y recomendar el catálogo.
>
> **4. Recomendaciones y personalización.** Añade «Productos relacionados» en cada ficha (misma categoría y compras frecuentes conjuntas), «Los que llevan esto también llevan…» en ficha y carrito, y «Vistos recientemente» guardado en el navegador del cliente. En el panel de la tienda, una sección de combinaciones sugeridas editables por el dueño.
>
> **5. Asistente de IA para el cliente.** El asistente PaTí que ve el cliente debe ser un asistente de compra, no de administración: responde sobre productos, precios, existencias, envíos y formas de pago usando el catálogo real de la tienda, y puede armar un pedido («¿qué tienes para una comida de domingo para cuatro personas?»). El asistente de gestión (márgenes, escalas, cierre de caja) queda solo en el panel del administrador. El chat de la tienda debe responder automáticamente las preguntas frecuentes (envíos hoy, Transfermóvil/EnZona, tiempo de entrega) y solo escalar a un humano cuando no sepa responder, en lugar de limitarse a «un vendedor está revisando tu consulta».
>
> **6. Checkout y pedidos reales.** El coste de envío debe calcularse desde la dirección del cliente o por zonas de reparto definidas por la tienda, no con un deslizador manual de kilómetros estimado por el cliente (mantén la tarifa base + por km como regla interna). Al confirmar un pedido: genera número de pedido, pantalla de confirmación con resumen y botón de WhatsApp con el mensaje ya redactado, y guarda el pedido en «Mis pedidos» del cliente con estados (recibido, en preparación, en camino, entregado) consultables sin registro, solo con teléfono y número de pedido. El campo «Código de Invitación» debe convertirse en cupones de descuento reales, creables desde el panel (porcentaje o monto, vigencia, uso máximo), aplicados y visibles ya en el carrito.
>
> **7. Comercio social y confianza.** Añade en el pie y en la ficha de tienda los enlaces a redes sociales que el dueño configure (Facebook, Instagram) y un botón «Compartir» por producto (WhatsApp, Facebook, copiar enlace). Crea páginas de políticas editables desde el panel: envíos y entregas, devoluciones y privacidad, enlazadas en el pie y en el checkout. Añade un programa de fidelidad sencillo: puntos por compra canjeables por descuento, visibles en la cuenta del cliente. Y haz real el selector de moneda: si la tienda anuncia «CUP / MLC», el cliente debe poder ver los precios en ambas monedas con la tasa que el dueño configure; si no, retira la mención a MLC.
>
> **8. Panel del administrador (lo que hoy se ve mezclado, bien hecho).** Consolida en el panel privado: gestión de productos y existencias con alertas de stock bajo, moderación de reseñas, configuración de Zelle y métodos de pago, zonas y tarifas de envío, cupones, tasa CUP/MLC, redes sociales, y un resumen de ventas y pedidos del día. Lo que el asistente de gestión ya promete (protección de margen, escalas de mayoreo, cierre de caja, control financiero) debe existir de verdad en el panel.
>
> Para cada punto, indícame: qué archivos o componentes tocaste, qué cambió exactamente y cómo puedo probarlo en la tienda de prueba. Si algún punto ya está cumplido en el código, dímelo y no lo dupliques. No elimines funcionalidades existentes sin avisarme antes.

---

## Lista de verificación rápida (para contrastar lo que devuelva AI Studio)

**Imprescindible**
- [ ] La tienda pública se abre sin login de Google y sin rastro de administración para el visitante.
- [ ] Valoraciones y existencias coherentes entre tarjeta, ficha y panel (una sola fuente de datos).
- [ ] Nombre corregido a «Bodega Miramar» y URL acorde.
- [ ] Foto correcta del TuKola y Zelle configurable sin datos de ejemplo.
- [ ] Ficha de producto propia, compartible y con datos estructurados.

**Muy recomendable**
- [ ] Recomendados, «también llevan» y vistos recientemente.
- [ ] Asistente de compra para el cliente; chat que responde preguntas frecuentes.
- [ ] Envío calculado por dirección o zonas; número de pedido y seguimiento.
- [ ] Cupones reales aplicables en el carrito.

**Para competir**
- [ ] Redes sociales y compartir por producto.
- [ ] Políticas de envío, devolución y privacidad.
- [ ] Fidelidad por puntos y selector CUP/MLC real.
- [ ] Panel de administración completo (stock, ventas, moderación, configuración).

*Evaluación realizada el 15 de noviembre de 2026 recorriendo la tienda con sesión de administrador. No se verificó qué ocurre tras confirmar un pedido ni la vista de escritorio ancha.*
