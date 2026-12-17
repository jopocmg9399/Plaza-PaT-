import fs from 'node:fs';
import path from 'node:path';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

const OUTPUT_PDF_PATH = path.join(process.cwd(), 'public', 'manual-procedimientos-pati.pdf');

function generateManualPdf() {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;
  let y = 20;

  const COLORS = {
    navy: [15, 23, 42] as [number, number, number],
    primary: [15, 76, 129] as [number, number, number],
    primarySoft: [238, 245, 252] as [number, number, number],
    amber: [180, 83, 9] as [number, number, number],
    amberSoft: [255, 251, 235] as [number, number, number],
    emerald: [4, 120, 87] as [number, number, number],
    emeraldSoft: [236, 253, 245] as [number, number, number],
    slate: [71, 85, 105] as [number, number, number],
    ink: [17, 24, 39] as [number, number, number],
    border: [203, 213, 225] as [number, number, number],
    bgLight: [248, 250, 252] as [number, number, number],
  };

  const ensureSpace = (heightNeeded: number) => {
    if (y + heightNeeded > pageHeight - 18) {
      doc.addPage();
      y = 20;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(16);
    y += 4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(...COLORS.navy);
    doc.text(title, marginX, y);
    y += 2.5;
    doc.setDrawColor(...COLORS.primary);
    doc.setLineWidth(0.7);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 6;
  };

  const addSubTitle = (title: string) => {
    ensureSpace(10);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...COLORS.primary);
    doc.text(title, marginX, y);
    y += 5;
  };

  const addParagraph = (text: string, fontSize = 9.5, indent = 0) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(...COLORS.ink);
    const lines = doc.splitTextToSize(text, contentWidth - indent) as string[];
    const needed = lines.length * (fontSize * 0.43) + 2;
    ensureSpace(needed);
    doc.text(lines, marginX + indent, y);
    y += lines.length * (fontSize * 0.43) + 2.5;
  };

  const addBulletList = (items: Array<{ bold?: string; text: string }>, ordered = false) => {
    items.forEach((item, idx) => {
      const prefix = ordered ? `${idx + 1}. ` : '- ';
      const fullText = item.bold ? `${prefix}${item.bold}: ${item.text}` : `${prefix}${item.text}`;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.2);
      const lines = doc.splitTextToSize(fullText, contentWidth - 4) as string[];
      const needed = lines.length * 4.1 + 1.5;
      ensureSpace(needed);
      doc.setTextColor(...COLORS.ink);
      doc.text(lines, marginX + 4, y);
      y += lines.length * 4.1 + 1.5;
    });
    y += 1.5;
  };

  const addCallout = (
    title: string,
    body: string,
    tone: 'primary' | 'emerald' | 'amber' = 'primary'
  ) => {
    const bg =
      tone === 'emerald'
        ? COLORS.emeraldSoft
        : tone === 'amber'
        ? COLORS.amberSoft
        : COLORS.primarySoft;
    const bar =
      tone === 'emerald'
        ? COLORS.emerald
        : tone === 'amber'
        ? COLORS.amber
        : COLORS.primary;

    doc.setFontSize(9);
    const bodyLines = doc.splitTextToSize(body, contentWidth - 10) as string[];
    const boxHeight = 9 + bodyLines.length * 4 + 4;
    ensureSpace(boxHeight + 3);

    doc.setFillColor(...bg);
    doc.roundedRect(marginX, y, contentWidth, boxHeight, 2, 2, 'F');
    doc.setFillColor(...bar);
    doc.rect(marginX, y, 2.2, boxHeight, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...COLORS.navy);
    doc.text(title, marginX + 5, y + 6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...COLORS.ink);
    doc.text(bodyLines, marginX + 5, y + 11.5);

    y += boxHeight + 4;
  };

  const addPoeHeader = (code: string, title: string, role: string, objective: string) => {
    ensureSpace(26);
    doc.setFillColor(...COLORS.bgLight);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.4);
    doc.roundedRect(marginX, y, contentWidth, 14, 1.8, 1.8, 'FD');

    doc.setFillColor(...COLORS.primary);
    doc.roundedRect(marginX + 3, y + 3, 18, 6.5, 1.2, 1.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(255, 255, 255);
    doc.text(code, marginX + 12, y + 7.4, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.navy);
    doc.text(title, marginX + 24, y + 7.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...COLORS.slate);
    doc.text(`Responsable: ${role}`, marginX + 24, y + 11.8);

    y += 17;
    addCallout('Objetivo Operativo', objective, 'primary');
  };

  // ==================== PORTADA ====================
  doc.setFillColor(...COLORS.navy);
  doc.rect(0, 0, pageWidth, 44, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(251, 191, 36);
  doc.text('DOCUMENTO NORMATIVO Y OPERATIVO OFICIAL', marginX, 14);

  doc.setFontSize(21);
  doc.setTextColor(255, 255, 255);
  doc.text('Manual de Procedimientos Operativos', marginX, 24);
  doc.setFontSize(14);
  doc.setTextColor(226, 232, 240);
  doc.text('PaTi Plaza Digital - Edicion v1.3.0', marginX, 33);

  y = 54;
  addParagraph(
    'Guia estandarizada paso a paso para compradores, duenos de tiendas, MIPYMES, trabajadores por cuenta propia, personal de almacen, cajeros, mensajeros y administracion general de la Plaza. Actualizada con planes SaaS PaTi+, regla de Plan Fundador con 3 meses adicionales Pro+IA, alertas WhatsApp/SMS, precios editables en Admin Global, proxy transparente en la nube para Cuba y arquitectura SEO/IA.'
  );

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Version Liberada', 'Fecha de Emision', 'Ambito de Operacion', 'Estado Documental']],
    body: [['v1.3.0', '8 de diciembre de 2026', 'Comercio Digital en Cuba', 'Aprobado para Operacion']],
    theme: 'grid',
    headStyles: { fillColor: COLORS.primary, textColor: [255, 255, 255], fontSize: 8.5, fontStyle: 'bold' },
    styles: { fontSize: 8.8, cellPadding: 3 },
  });
  y = ((doc as any).lastAutoTable?.finalY || y) + 8;

  // ==================== INDICE ====================
  addSectionTitle('Indice de Procedimientos y Contenidos');
  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Seccion', 'Titulo del Procedimiento / Modulo']],
    body: [
      ['1', 'Proposito, Alcance y Roles de Usuario'],
      ['2 (POE-01)', 'Exploracion de la Plaza, Compra y Seguimiento de Orden (Cliente)'],
      ['3 (POE-02)', 'Acceso Seguro, Equipos Compartidos y Creacion de Tienda'],
      ['4 (POE-03)', 'Configuracion Obligatoria, Identidad Visual, GPS, Pagos e Impresora'],
      ['5 (POE-04)', 'Catalogo, Empaques Mayoristas, Promociones y Margen Protegido'],
      ['6 (POE-05)', 'Control de Almacen con QR, Codigos de Barra y Lotes/Fletes'],
      ['7 (POE-06)', 'Pedidos, Tickets Termicos 58/80 mm y Despacho GPS por km'],
      ['8 (POE-07)', 'Cierre de Dia PDF, Finanzas, Resenas y Auditoria'],
      ['9 (POE-08)', 'Administracion Global, Precios Editables y Alertas WhatsApp/SMS'],
      ['10 (POE-09)', 'Planes PaTi+, Restricciones de Modulos y Bono Fundador (+3 meses)'],
      ['11 (POE-10)', 'Conectividad Cuba, Proxy Transparente, PWA v12.3 y SEO / Agentes IA'],
      ['12', 'Lista de Verificacion Previa a Operacion Publica'],
    ],
    theme: 'striped',
    headStyles: { fillColor: COLORS.navy, textColor: [255, 255, 255], fontSize: 8.5 },
    styles: { fontSize: 8.5, cellPadding: 2.3 },
    columnStyles: { 0: { cellWidth: 28, fontStyle: 'bold' } },
  });
  y = ((doc as any).lastAutoTable?.finalY || y) + 6;

  // ==================== 1. ROLES ====================
  addSectionTitle('1. Proposito, Alcance y Roles de Usuario');
  addParagraph(
    'Este manual establece los procedimientos operativos para operar PaTi Plaza Digital de manera ordenada, rapida y uniforme en toda Cuba. Esta optimizado para la conectividad movil nacional: reduce el consumo de megas mediante compresion y cache inmutable, permite consultar catalogos sin conexion (PWA), coordina ordenes directas por WhatsApp, imprime tickets termicos de 58/80 mm y protege la rentabilidad del comerciante.'
  );

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Rol Operativo', 'Responsabilidad Principal', 'POEs']],
    body: [
      ['Comprador / Cliente Final', 'Explora tiendas por municipio, compara precios, compra al detalle o mayoreo, calcula envio GPS y sigue su orden.', 'POE-01'],
      ['Dueno / Admin de Tienda', 'Crea la tienda, configura identidad visual, pagos, entregas, margen protegido, plan SaaS PaTi+ y supervisa cierres.', 'POE-02, 03, 04, 07, 09'],
      ['Encargado de Almacen', 'Escanea QR o barras con camara o lector USB, vincula codigos, ajusta existencias, registra lotes y etiqueta.', 'POE-05'],
      ['Cajero / Atencion Pedidos', 'Confirma ordenes entrantes, verifica ubicacion GPS y pago e imprime tickets termicos 58/80 mm o recibos.', 'POE-06'],
      ['Mensajero / Repartidor', 'Consulta tablero de despacho, abre la ruta exacta con Ruta GPS y entrega mercancia con comprobante.', 'POE-06'],
      ['Admin Global de la Plaza', 'Supervisa negocios, precios SaaS editables, caducidad Fundador, alertas WhatsApp/SMS, comisiones 5% y auditoria.', 'POE-08, 09, 10'],
    ],
    theme: 'grid',
    headStyles: { fillColor: COLORS.primary, textColor: [255, 255, 255], fontSize: 8.5 },
    styles: { fontSize: 8.3, cellPadding: 2.5 },
    columnStyles: { 0: { cellWidth: 42, fontStyle: 'bold' }, 2: { cellWidth: 28 } },
  });
  y = ((doc as any).lastAutoTable?.finalY || y) + 6;

  // ==================== POE-01 ====================
  addSectionTitle('2. Procedimientos para Compradores');
  addPoeHeader(
    'POE-01',
    'Exploracion de la Plaza, Compra y Seguimiento de Orden',
    'Comprador / Cliente Final',
    'Localizar productos o tiendas cercanas, confirmar el precio total con envio y completar una compra sin necesidad de registro previo.'
  );
  addSubTitle('Paso 1: Buscar y filtrar en la Plaza Central');
  addBulletList(
    [
      { text: 'En la barra superior, escribir el producto o comercio y elegir buscar en Todo, Tiendas o Productos.' },
      { text: 'Filtrar por Provincia, Municipio o pulsar Cerca de mi para ordenar negocios por cercania GPS.' },
      { text: 'Alternar entre Cuadricula/Lista, Mapa Interactivo o Comparador de Precios entre tiendas locales.' },
    ],
    true
  );
  addSubTitle('Paso 2: Navegar una Tienda y Modo Sin Conexion');
  addBulletList(
    [
      { text: 'Entrar por tarjeta o enlace directo compartido por WhatsApp.' },
      { text: 'Seleccionar la moneda de visualizacion (CUP, MLC o USD) desde la cabecera.' },
      { text: 'En Opciones: Descargar Catalogo para acceso offline, Instalar App Movil (PWA) o consultar Vista IA publica.' },
      { text: 'Revisar empaques mayoristas (cajas, sacos, fardos) con descuento por volumen automatico.' },
    ],
    true
  );
  addSubTitle('Paso 3: Carrito PaTi, Envio GPS y Seguimiento');
  addBulletList(
    [
      { text: 'Abrir el Carrito PaTi (arriba a la derecha) y aplicar cupon de descuento si aplica.' },
      { text: 'Elegir recogida en tienda o entrega a domicilio (por km GPS, tarifa fija, zonas o a consultar).' },
      { text: 'Confirmar metodo de pago (Efectivo, Transfermovil, EnZona, MLC / Zelle) y pulsar Enviar Pedido por WhatsApp.' },
      { text: 'Consultar el codigo unico (PATI-...) en Seguir mi Pedido: Recibido -> En preparacion -> En camino -> Entregado.' },
    ],
    true
  );

  // ==================== POE-02 ====================
  addSectionTitle('3. Acceso Seguro, Dispositivos Compartidos y Alta de Tiendas');
  addPoeHeader(
    'POE-02',
    'Inicio/Cierre de Sesion en Equipos Compartidos y Creacion de Tienda',
    'Vendedor / Dueno de Negocio',
    'Garantizar que cada vendedor acceda unicamente a su cuenta y pueda abrir tiendas de prueba u oficiales sin confusion de sesiones.'
  );
  addSubTitle('A. Norma Obligatoria en Equipos Compartidos');
  addBulletList(
    [
      { text: 'Verificar siempre el nombre y correo activos en la cabecera de la Plaza o del Panel.' },
      { text: 'Si aparece otra cuenta, pulsar Cambiar Cuenta antes de operar.' },
      { text: 'Al finalizar la jornada en caja o telefono compartido, pulsar Cerrar Sesion.' },
    ],
    true
  );
  addSubTitle('B. Creacion de Nueva Tienda y Guia Admin');
  addBulletList(
    [
      { text: 'Ir a Crear Tienda o Mis Tiendas, completar nombre, WhatsApp, provincia, municipio, localidad y GPS.' },
      { text: 'Elegir Tienda de Prueba (14 dias, hasta 3 tiendas por usuario) o Tienda Oficial Directa.' },
      { text: 'La primera entrada inicia el Tutorial de Bienvenida; puede repetirse desde Guia Admin en la barra superior.' },
    ],
    true
  );

  // ==================== POE-03 ====================
  addSectionTitle('4. Configuracion Inicial Obligatoria de Tienda');
  addPoeHeader(
    'POE-03',
    'Identidad Visual, GPS del Local, Pagos, Tarifas e Impresora',
    'Dueno / Administrador de Tienda',
    'Dejar correctamente parametrizada la tienda antes de recibir el primer pedido real, respetando medidas visuales y reglas financieras.'
  );

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Espacio en PaTi', 'Medida Recomendada', 'Proporcion', 'Donde se Muestra']],
    body: [
      ['Logo de la Tienda', '400 x 400 px (cuadrado)', '1:1', 'Tarjeta en la Plaza, cabecera del catalogo y buscador.'],
      ['Banner Panoramico', '1200 x 500 px', '2.4:1', 'Franja superior de tarjeta en Plaza y portada ancha.'],
      ['Foto Portada / Destacada', '800 x 600 px (horizontal)', '4:3', 'Marca de agua central en tarjeta detras de la ubicacion.'],
    ],
    theme: 'grid',
    headStyles: { fillColor: COLORS.primary, textColor: [255, 255, 255], fontSize: 8.5 },
    styles: { fontSize: 8.4, cellPadding: 2.5 },
  });
  y = ((doc as any).lastAutoTable?.finalY || y) + 5;

  addSubTitle('Ubicacion, Pagos, Margenes e Impresora Termica');
  addBulletList(
    [
      { text: 'Configurar provincia, municipio, direccion exacta y coordenada GPS (Detectar GPS aqui o Centrar en Municipio).' },
      { text: 'Definir envio por distancia (km), tarifa fija, zonas o a consultar.' },
      { text: 'Activar monedas (CUP, MLC, USD), tasas de cambio y cuentas de pago (Transfermovil, EnZona, Zelle).' },
      { text: 'Establecer Ganancia Objetivo y Margen Minimo Protegido (estrictamente confidencial para clientes).' },
      { text: 'Seleccionar rollo de impresora termica (58 mm u 80 mm), NIT fiscal y pie personalizado del recibo.' },
    ],
    true
  );

  // ==================== POE-04 ====================
  addSectionTitle('5. Gestion de Catalogo, Precios y Promociones');
  addPoeHeader(
    'POE-04',
    'Alta de Productos, Empaques Mayoristas y Suelo de Ganancia',
    'Administrador / Gestor de Catalogo',
    'Mantener un catalogo ordenado, listo para escaneo, con escalas mayoristas claras y precios protegidos contra ventas a perdida.'
  );
  addBulletList(
    [
      { text: 'En Catalogo & Empaques, registrar producto con categoria maestra, foto, costo privado, precio y stock.' },
      { text: 'Asignar SKU mediante Escaneo de camara, generacion Automatica o Etiqueta QR imprimible.' },
      { text: 'Definir Empaques Mayoristas (cajas, sacos, fardos) con escalas decrecientes por volumen.' },
      { text: 'El Motor de Margen Protegido (Plan Estandar+) bloquea cualquier cupon o promo (2x1/3x2) por debajo del Precio Minimo de Seguridad: Costo / (1 - MargenMinimo / 100).' },
    ],
    true
  );
  addCallout(
    'Confidencialidad Comercial Garantizada',
    'El costo de adquisicion, los margenes de proteccion y las utilidades netas nunca se muestran al cliente final ni en las vistas o herramientas para agentes externos.',
    'emerald'
  );

  // ==================== POE-05 ====================
  addSectionTitle('6. Control de Almacen con QR y Codigos de Barra');
  addPoeHeader(
    'POE-05',
    'Conteo Fisico, Vinculacion de Codigos y Etiquetado por Lote',
    'Encargado de Almacen',
    'Actualizar existencias en segundos desde telefono o PC sin errores manuales y controlar costos reales de lotes.'
  );
  addBulletList(
    [
      { text: 'Abrir Almacen (disponible desde Plan Estandar) y usar Camara QR/Barras o lector USB en el buscador.' },
      { text: 'Ajustar stock fisico con los botones rapidos (-5, -1, +1, +5) o conteo directo.' },
      { text: 'Si el codigo de barras del fabricante es nuevo, vincularlo al producto correspondiente con un toque.' },
      { text: 'Imprimir Etiquetas QR individuales o por lote en rollo termico de 58 mm o planilla adhesiva.' },
      { text: 'Registrar recepciones de proveedores y fletes prorrateados en Lotes & Fletes (Plan Pro + IA / Fundador).' },
    ],
    true
  );

  // ==================== POE-06 ====================
  addSectionTitle('7. Pedidos, Tickets Termicos 58/80 mm y Despacho GPS');
  addPoeHeader(
    'POE-06',
    'Recepcion, Facturacion Termica y Entrega a Domicilio',
    'Cajero y Mensajero / Repartidor',
    'Procesar cada orden con trazabilidad completa, descontar almacen al despachar, imprimir el ticket correcto y navegar al punto GPS del comprador.'
  );
  addBulletList(
    [
      { text: 'Revisar pedido en Bandeja de Pedidos, validar pago (Transfermovil/EnZona/Zelle/Efectivo) y verificar GPS.' },
      { text: 'Actualizar estado: Pendiente -> Confirmado -> En camino -> Entregado.' },
      { text: 'Al pasar a Despacho (Plan Pro + IA / Fundador), el inventario se descuenta automaticamente y el mensajero abre Ruta GPS directa.' },
    ],
    true
  );

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Salida de Ticket (58/80 mm)', 'Uso Recomendado (Disponible desde Plan Estandar)']],
    body: [
      ['1. Imprimir 58/80 mm', 'Impresora termica USB o instalada en sistema de escritorio/movil.'],
      ['2. Bluetooth Directo', 'Conexion inalambrica directa desde Chrome o Edge a impresora Bluetooth.'],
      ['3. RawBT Android', 'Impresion directa desde telefonos Android mediante la app RawBT.'],
      ['4. Copiar Texto / 5. .TXT', 'Envio instantaneo del ticket formateado por WhatsApp o respaldo en archivo .TXT.'],
    ],
    theme: 'striped',
    headStyles: { fillColor: COLORS.primary, textColor: [255, 255, 255], fontSize: 8.5 },
    styles: { fontSize: 8.3, cellPadding: 2.4 },
    columnStyles: { 0: { cellWidth: 50, fontStyle: 'bold' } },
  });
  y = ((doc as any).lastAutoTable?.finalY || y) + 6;

  // ==================== POE-07 ====================
  addSectionTitle('8. Cierre de Dia, Finanzas, Resenas y Auditoria');
  addPoeHeader(
    'POE-07',
    'Arqueo Diario, Reporte PDF, Atencion al Cliente y Auditoria',
    'Administrador / Contabilidad del Negocio',
    'Cerrar cada jornada conciliando ingresos reales por metodo de pago y conservar respaldo documental oficial en PDF.'
  );
  addBulletList(
    [
      { bold: 'Cierre Financiero Diario', text: 'desglose automatico por efectivo, Transfermovil, EnZona y MLC/Zelle (detalle vs. mayoreo) con descarga de comprobante timbrado en PDF.' },
      { bold: 'Finanzas, Rentabilidad y Metricas', text: 'analisis de ingresos, egresos, liquidacion de comisiones y articulos mas rentables.' },
      { bold: 'Chat, Resenas y Auditoria', text: 'atencion a clientes, moderacion/respuesta de resenas y registro de movimientos clave.' },
    ],
    true
  );

  // ==================== POE-08 ====================
  addSectionTitle('9. Administracion Global, Precios SaaS y Alertas');
  addPoeHeader(
    'POE-08',
    'Supervision Multi-Tienda, Precios Editables y Alertas WhatsApp / SMS',
    'Propietario / Administracion General de PaTi',
    'Administrar multiples comercios, aprobar suscripciones, ajustar tarifas SaaS sin editar codigo y enviar alertas directas de renovacion.'
  );
  addBulletList(
    [
      { bold: 'Gestion de Negocios y Aprobacion de Pagos', text: 'aprobar o asignar planes manualmente, validar referencias de pago (Transfermovil, EnZona, Zelle, Efectivo), liquidar el 5% de comision de plaza y usar acceso de asistencia.' },
      { bold: 'Precios y Vigencia Fundador Editables', text: 'desde Administracion Global -> Configuracion se editan al instante tarifas mensuales/anuales (CUP y USD), activacion y fecha limite del Plan Fundador y cantidad de meses de bono Pro+IA post-cierre (por defecto 3 meses).' },
      { bold: 'Alertas de Vencimiento por WhatsApp y SMS', text: 'cuando faltan <= 5 dias o el plan vencio, tanto la barra del panel como el gestor de Negocios generan un mensaje listo por WhatsApp o SMS al telefono del administrador con monto, cuentas oficiales, enlace directo de renovacion y detalle del beneficio Fundador.' },
    ],
    true
  );

  // ==================== POE-09 ====================
  addSectionTitle('10. Planes de Suscripcion PaTi+, Restricciones y Bono Fundador');
  addPoeHeader(
    'POE-09',
    'Division Funcional por Plan, Transicion Post-Fundador y Comision 5%',
    'Duenos de Tienda y Administracion Global',
    'Establecer los modulos incluidos por suscripcion, el bloqueo visual y en servidor de funciones no activas y la garantia de 3 meses extra para miembros Fundadores.'
  );

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Plan PaTi+', 'Tarifa Base', 'Vigencia / Regla', 'Modulos Incluidos']],
    body: [
      ['Prueba Gratis', '$0 CUP (14 dias)', 'Validacion sin tarjeta', 'Catalogo publico, link WhatsApp, carrito multi-moneda, promos basicas, Data Saver y PWA offline.'],
      ['Plan Estandar', '$2,500 CUP/mes\n$25,000 CUP/ano', 'Permanente en Cuba', 'Todo lo anterior + escalas/empaques, Margen Protegido, Almacen QR, Finanzas, Cierre Diario PDF y Tickets 58/80mm.'],
      ['Plan Fundador', '$1,900 CUP/mes\n$19,000 CUP/ano', 'Oferta limitada con fecha de caducidad', 'Todas las funciones Pro + IA desde el dia 1. Al terminar la oferta, renueva con tarifa Plan Estandar manteniendo funciones Pro + IA por 3 meses adicionales.'],
      ['Plan Pro + IA', '$4,500 CUP/mes\n$45,000 CUP/ano', 'Permanente Mayoristas', 'Todo Estandar + Lotes/Fletes, Proveedores/Consignacion, Afiliados, Despacho GPS por km, Asistente IA y Feed MCP/UCP.'],
      ['Plan Diaspora', '$9 USD/mes\n$90 USD/ano (Zelle)', 'Tarifa Internacional Exterior', 'Todas las funciones Pro + IA activadas o patrocinadas desde el exterior en USD con soporte prioritario (tarifa internacional separada).'],
    ],
    theme: 'grid',
    headStyles: { fillColor: COLORS.navy, textColor: [255, 255, 255], fontSize: 8.3 },
    styles: { fontSize: 8.1, cellPadding: 2.5 },
    columnStyles: {
      0: { cellWidth: 27, fontStyle: 'bold' },
      1: { cellWidth: 32 },
      2: { cellWidth: 36 },
    },
  });
  y = ((doc as any).lastAutoTable?.finalY || y) + 5;

  addCallout(
    'Independencia entre Suscripcion PaTi+ y Comision del 5%',
    'Las suscripciones mensuales o anuales financian el acceso a la plataforma y sus herramientas avanzadas. NO anulan ni reemplazan la comision del 5% sobre ventas confirmadas de la plaza, la cual se controla aparte en Finanzas.',
    'amber'
  );
  addCallout(
    'Control de Acceso y Seguridad por Plan',
    'Las funciones excluidas muestran candado en el menu lateral y pantalla de actualizacion. En el servidor, las rutas de Asistente IA validan titularidad de la tienda y suscripcion vigente antes de responder.',
    'primary'
  );

  // ==================== POE-10 ====================
  addSectionTitle('11. Conectividad en Cuba, Proxy Transparente, PWA y SEO / IA');
  addPoeHeader(
    'POE-10',
    'Operacion Resiliente en Redes Cubanas, Cache Offline e Indexacion',
    'Plataforma PaTi y Tiendas Activas',
    'Garantizar estabilidad en tiempo real desde Cuba sin errores de desconexion, minimo gasto de datos y descubrimiento organico por buscadores y agentes.'
  );
  addBulletList(
    [
      { bold: 'Proxy Transparente Firestore en la Nube (us-east1)', text: 'las consultas y listeners en tiempo real hacia la base de datos e imagenes externas se canalizan de forma segura por el servidor propio de PaTi (/api/fs-proxy y /api/proxy-image), evitando bloqueos y tiempos de espera de 10 segundos.' },
      { bold: 'Compresion y PWA Offline v12.3.0', text: 'compresion gzip/deflate, cache inmutable de recursos y Service Worker con catalogo pre-cargado y carrito persistente sin conexion.' },
      { bold: 'SEO Dinamico y Descubrimiento IA', text: 'inyeccion en servidor de titulos, meta tags OpenGraph/Twitter, sitemap.xml dinamico, Schema.org JSON-LD por tienda/producto, /llms.txt y herramientas MCP seguras (sin exponer costos ni margenes privados).' },
    ],
    true
  );

  // ==================== 12. CHECKLIST ====================
  addSectionTitle('12. Lista de Verificacion Previa a Operacion Publica');
  addParagraph('Antes de anunciar la tienda o la Plaza al publico general, verificar cada punto:');
  addBulletList([
    { bold: '[ ] Sesion segura', text: 'correo verificado y cierre/cambio de cuenta probado en equipos compartidos.' },
    { bold: '[ ] Identidad visual', text: 'Logo (400x400 px), Banner (1200x500 px) y Foto Portada (800x600 px) visibles sin recortes.' },
    { bold: '[ ] GPS y cobertura', text: 'provincia, municipio, direccion exacta y coordenada GPS comprobados en mapa.' },
    { bold: '[ ] Suscripcion y precios', text: 'plan PaTi+ activo, cuentas oficiales cargadas en Admin Global y alerta WhatsApp/SMS validada.' },
    { bold: '[ ] Flujo de compra y envio', text: 'pedido de prueba calculado con envio y enviado correctamente a WhatsApp.' },
    { bold: '[ ] Impresora termica y QR', text: 'ticket impreso en 58 u 80 mm y escaneo de producto verificado en Almacen.' },
    { bold: '[ ] Seguridad, proxy y SEO', text: 'candados por propietario/plan activos, costos ocultos al publico y conexion estable en la nube.' },
    { bold: '[ ] Soporte oficial activo', text: 'WhatsApp (+53 5466 1605) enlazado en el pie de la Plaza y en Manual y Ayuda.' },
  ]);

  // ==================== FOOTER Y PAGINACION ====================
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    if (i > 1) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...COLORS.slate);
      doc.text('PaTi Plaza Digital - Manual de Procedimientos Operativos v1.3.0', marginX, 10);
      doc.setDrawColor(...COLORS.border);
      doc.setLineWidth(0.2);
      doc.line(marginX, 12, pageWidth - marginX, 12);
    }

    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 12, pageWidth - marginX, pageHeight - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.slate);
    doc.text('PaTi Plaza Digital | Documento Oficial | Diciembre 2026', marginX, pageHeight - 7);
    doc.text(`Pagina ${i} de ${totalPages}`, pageWidth - marginX, pageHeight - 7, { align: 'right' });
  }

  const arrayBuf = doc.output('arraybuffer');
  fs.writeFileSync(OUTPUT_PDF_PATH, Buffer.from(arrayBuf));
  console.log(`PDF generado exitosamente: ${OUTPUT_PDF_PATH} (${fs.statSync(OUTPUT_PDF_PATH).size} bytes, ${totalPages} páginas)`);
}

generateManualPdf();
