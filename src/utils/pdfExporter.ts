import { Order } from '../types';
import { formatBrandUpper } from '../lib/utils';

async function getPdfTools() {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable')
  ]);
  return { jsPDF, autoTable };
}

export async function exportSingleOrderPDF(order: Order, storeName: string, storeLogo?: string | null) {
  const { jsPDF, autoTable } = await getPdfTools();
  const doc = new jsPDF();

  // Header
  doc.setFillColor(30, 41, 59); // Slate 800
  doc.rect(0, 0, 210, 25, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(formatBrandUpper(storeName), 14, 16);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text('COMPROBANTE DE PEDIDO', 196, 16, { align: 'right' });

  // Order & Customer Metadata
  doc.setTextColor(51, 65, 85);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(`Pedido #: ${order.id ? order.id.slice(0, 8).toUpperCase() : 'N/A'}`, 14, 35);

  const orderDate = order.createdAt?.toDate
    ? order.createdAt.toDate().toLocaleString('es-ES')
    : typeof order.createdAt === 'number'
    ? new Date(order.createdAt).toLocaleString('es-ES')
    : new Date().toLocaleString('es-ES');

  doc.setFont('helvetica', 'normal');
  doc.text(`Fecha: ${orderDate}`, 14, 41);
  doc.text(`Estado: ${(order.status || 'Pendiente').toUpperCase()}`, 14, 47);
  doc.text(`Método de Pago: ${order.paymentMethod || 'Efectivo'}`, 14, 53);

  // Customer Info Box
  doc.setFont('helvetica', 'bold');
  doc.text('Datos del Cliente:', 110, 35);
  doc.setFont('helvetica', 'normal');
  doc.text(`Nombre: ${order.customerName || 'Consumidor Final'}`, 110, 41);
  doc.text(`Teléfono: ${order.customerPhone || 'N/A'}`, 110, 47);
  doc.text(`Dirección: ${order.customerAddress || 'Recogida en Tienda'}`, 110, 53);

  if (order.deliveryMethod) {
    doc.text(`Entrega: ${order.deliveryMethod === 'delivery' ? 'A Domicilio' : 'En Tienda'}`, 110, 59);
  }

  // Items Table
  const tableData = (order.items || []).map((item, idx) => {
    const pkg = item.packagingName ? ` (${item.packagingName})` : '';
    const itemTotal = (item.price || 0) * (item.quantity || 1);
    return [
      String(idx + 1),
      `${item.name}${pkg}`,
      String(item.quantity || 1),
      `$${(item.price || 0).toLocaleString()} ${item.currency || 'CUP'}`,
      `$${itemTotal.toLocaleString()} ${item.currency || 'CUP'}`,
    ];
  });

  autoTable(doc, {
    startY: 68,
    head: [['#', 'Producto / Presentación', 'Cant.', 'Precio Unitario', 'Importe']],
    body: tableData,
    theme: 'striped',
    headStyles: {
      fillColor: [79, 70, 229], // Indigo 600
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 9,
    },
    styles: {
      fontSize: 9,
      cellPadding: 3,
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 85 },
      2: { cellWidth: 20, halign: 'center' },
      3: { cellWidth: 35, halign: 'right' },
      4: { cellWidth: 40, halign: 'right' },
    },
  });

  const finalY = (doc as any).lastAutoTable?.finalY || 140;

  // Totals section
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  const totalsY = finalY + 10;

  if (order.subtotalCUP !== undefined && order.discountCUP) {
    doc.text(`Subtotal CUP: $${order.subtotalCUP.toLocaleString()}`, 196, totalsY, { align: 'right' });
    doc.text(`Descuento Cupón: -$${order.discountCUP.toLocaleString()}`, 196, totalsY + 6, { align: 'right' });
  }

  if (order.deliveryCost) {
    doc.text(`Envío a Domicilio: $${Number(order.deliveryCost).toLocaleString()}`, 196, totalsY + 12, { align: 'right' });
  }

  doc.setFontSize(12);
  doc.setTextColor(79, 70, 229);
  doc.text(
    `TOTAL: $${(order.totalCUP || 0).toLocaleString()} CUP${order.totalMLC ? ` + $${order.totalMLC} MLC` : ''}`,
    196,
    totalsY + 20,
    { align: 'right' }
  );

  // Footer note
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'italic');
  doc.text(
    '[ LOGO ] - Plataforma de Comercio y Gestión para Cuba',
    105,
    285,
    { align: 'center' }
  );

  const safeFilename = `recibo-${order.id ? order.id.slice(0, 8) : 'pedido'}.pdf`;
  doc.save(safeFilename);
}

export async function exportDispatchInvoicePDF(
  order: Order, 
  storeName: string, 
  dispatcherName: string = 'Mensajería Oficial',
  verifiedBy: string = 'Administrador de Almacén'
) {
  const { jsPDF, autoTable } = await getPdfTools();
  const doc = new jsPDF();

  // Top Header Banner with Logo Placeholder
  doc.setFillColor(15, 23, 42); // Slate 900
  doc.rect(0, 0, 210, 28, 'F');

  // Draw [ LOGO ] Placeholder Box
  doc.setFillColor(16, 185, 129); // Emerald 500
  doc.roundedRect(14, 5, 24, 18, 3, 3, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text('[ LOGO ]', 26, 16, { align: 'center' });

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(formatBrandUpper(storeName), 43, 14);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text('RED DE COMERCIO LOCAL - CUBA', 43, 20);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(52, 211, 153); // Emerald 400
  doc.text('FACTURA DE DESPACHO Y ENTREGA', 196, 14, { align: 'right' });

  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  doc.text('PRE-DESPACHO VERIFICADO', 196, 20, { align: 'right' });

  // Verification & Dispatch Metadata
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(14, 34, 182, 30, 3, 3, 'F');

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('DATOS DE DESPACHO Y CONTROL:', 20, 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Factura / Guía #: ${order.id ? order.id.slice(0, 8).toUpperCase() : 'DESP-001'}`, 20, 48);
  doc.text(`Fecha de Emisión: ${new Date().toLocaleString('es-ES')}`, 20, 54);
  doc.text(`Verificado en Almacén por: ${verifiedBy}`, 20, 60);

  doc.text(`Destinatario: ${order.customerName || 'Cliente'}`, 110, 48);
  doc.text(`Teléfono / WhatsApp: ${order.customerPhone || 'N/A'}`, 110, 54);
  doc.text(`Dirección Entrega: ${order.customerAddress || 'En Tienda'}`, 110, 60);

  // Table of Items Verified & Dispatched
  const tableData = (order.items || []).map((item, idx) => {
    const pkg = item.packagingName ? ` (${item.packagingName})` : '';
    const itemTotal = (item.price || 0) * (item.quantity || 1);
    return [
      String(idx + 1),
      `${item.name}${pkg}`,
      String(item.quantity || 1),
      'VERIFICADO OK',
      `$${(item.price || 0).toLocaleString()} ${item.currency || 'CUP'}`,
      `$${itemTotal.toLocaleString()} ${item.currency || 'CUP'}`,
    ];
  });

  autoTable(doc, {
    startY: 70,
    head: [['#', 'Producto / Formato', 'Cant.', 'Estado Físico', 'Precio Unit.', 'Subtotal']],
    body: tableData,
    theme: 'striped',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    styles: {
      fontSize: 8.5,
      cellPadding: 3,
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 70 },
      2: { cellWidth: 15, halign: 'center' },
      3: { cellWidth: 32, halign: 'center', textColor: [5, 150, 105], fontStyle: 'bold' },
      4: { cellWidth: 25, halign: 'right' },
      5: { cellWidth: 30, halign: 'right' },
    },
  });

  const finalY = (doc as any).lastAutoTable?.finalY || 130;

  // Financial Settlement Box
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59);

  let curY = finalY + 10;
  if (order.deliveryCost) {
    doc.text(`Tarifa de Transporte / Envío: $${Number(order.deliveryCost).toLocaleString()} CUP`, 196, curY, { align: 'right' });
    curY += 6;
  }

  doc.setFontSize(12);
  doc.setTextColor(16, 185, 129);
  doc.text(
    `TOTAL A COBRAR / LIQUIDAR: $${(order.totalCUP || order.total || 0).toLocaleString()} CUP`,
    196,
    curY + 4,
    { align: 'right' }
  );

  // Signatures block
  const sigY = Math.max(curY + 25, 220);
  doc.setDrawColor(148, 163, 184);
  doc.line(20, sigY, 80, sigY);
  doc.line(130, sigY, 190, sigY);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text('Firma Repartidor / Mensajero', 50, sigY + 5, { align: 'center' });
  doc.text('Firma y Recibido Conforme Cliente', 160, sigY + 5, { align: 'center' });

  // Footer Note with [ LOGO ] placeholder
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    '[ LOGO ] - Factura Oficial de Despacho • Comercio Local Seguro en Cuba',
    105,
    285,
    { align: 'center' }
  );

  doc.save(`factura-despacho-${order.id ? order.id.slice(0, 8) : 'orden'}.pdf`);
}

export async function exportDailyClosingPDF(dailyData: {
  storeName: string;
  dateStr: string;
  totalSalesCUP: number;
  cashCUP: number;
  transferCUP: number;
  salesUSD: number;
  salesEUR: number;
  salesZelle: number;
  totalCostCUP: number;
  grossMarginCUP: number;
  commissionCUP: number;
  netProfitCUP: number;
  pendingPayablesCUP: number;
  ordersCount: number;
}) {
  const { jsPDF, autoTable } = await getPdfTools();
  const doc = new jsPDF();

  // Top Header Banner with Logo Placeholder
  doc.setFillColor(15, 23, 42); // Slate 900
  doc.rect(0, 0, 210, 28, 'F');

  // Draw [ LOGO ] Placeholder Box
  doc.setFillColor(16, 185, 129); // Emerald 500
  doc.roundedRect(14, 5, 24, 18, 3, 3, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text('[ LOGO ]', 26, 16, { align: 'center' });

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(formatBrandUpper(dailyData.storeName), 43, 14);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text('REPORTE FINANCIERO Y CONTROL CONTABLE', 43, 20);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(52, 211, 153);
  doc.text('CIERRE DE DÍA AUTOMÁTICO', 196, 14, { align: 'right' });

  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  doc.text(`Fecha: ${dailyData.dateStr}`, 196, 20, { align: 'right' });

  // Summary Metrics Grid
  autoTable(doc, {
    startY: 35,
    head: [['Concepto Financiero', 'Monto / Valor', 'Observación']],
    body: [
      ['Ventas Totales del Día (Base CUP)', `$${dailyData.totalSalesCUP.toLocaleString()} CUP`, `${dailyData.ordersCount} pedidos completados`],
      ['Liquidez en Efectivo (Caja Física)', `$${dailyData.cashCUP.toLocaleString()} CUP`, 'Dinero disponible en caja'],
      ['Liquidez en Transferencia (Bancos)', `$${dailyData.transferCUP.toLocaleString()} CUP`, 'Transfermóvil / Enzona'],
      ['Cobros en USD Divisa', `$${dailyData.salesUSD.toLocaleString()} USD`, 'Cobro directo en efectivo'],
      ['Cobros en EUR', `€${dailyData.salesEUR.toLocaleString()} EUR`, 'Efectivo divisa europea'],
      ['Cobros en Zelle (USD)', `$${dailyData.salesZelle.toLocaleString()} USD`, 'Transferencia internacional'],
      ['Costo de Mercancías Vendidas (Lotes)', `$${dailyData.totalCostCUP.toLocaleString()} CUP`, 'Incluye flete prorrateado'],
      ['Margen Bruto de Operación', `$${dailyData.grossMarginCUP.toLocaleString()} CUP`, 'Ventas menos costos de lote'],
      ['Comisión de Plataforma', `$${dailyData.commissionCUP.toLocaleString()} CUP`, 'Tarifa de servicio'],
      ['Ganancia Neta del Día', `$${dailyData.netProfitCUP.toLocaleString()} CUP`, 'Rentabilidad limpia'],
      ['Cuentas por Pagar a Proveedores', `$${dailyData.pendingPayablesCUP.toLocaleString()} CUP`, 'Pendiente de liquidación'],
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    styles: { fontSize: 8.5, cellPadding: 3.5 },
  });

  // Footer Note with [ LOGO ] placeholder
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'italic');
  doc.text(
    '[ LOGO ] - Acta de Cierre Diario de Caja y Rentabilidad • Cuba',
    105,
    285,
    { align: 'center' }
  );

  doc.save(`cierre-dia-${dailyData.dateStr.replace(/\//g, '-')}.pdf`);
}

export async function exportFinancialDashboardPDF(data: {
  title: string;
  storeOrPlatformName: string;
  periodLabel: string;
  currency: string;
  grossRevenue: number;
  cogs: number;
  grossMargin: number;
  platformCommissions: number;
  netProfit: number;
  marginPercent: string;
  cashOnHand: number;
  digitalBank: number;
  foreignCurrency: number;
  totalLiquidity: number;
  immediateLiquidityRatio: string;
  storeCommissionsList?: Array<{
    storeName: string;
    sales: number;
    rate: number;
    commission: number;
    netToStore: number;
    ordersCount: number;
  }>;
}) {
  const { jsPDF, autoTable } = await getPdfTools();
  const doc = new jsPDF();
  const symbol = data.currency === 'EUR' ? '€' : '$';

  // Top Header Banner
  doc.setFillColor(15, 23, 42); // Slate 900
  doc.rect(0, 0, 210, 28, 'F');

  // Badge / Logo
  doc.setFillColor(16, 185, 129); // Emerald 500
  doc.roundedRect(14, 6, 26, 16, 3, 3, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text('FINANZAS', 27, 16, { align: 'center' });

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(formatBrandUpper(data.storeOrPlatformName), 45, 14);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text(`INFORME DE RENTABILIDAD, LIQUIDEZ Y COMISIONES (${data.currency})`, 45, 20);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(52, 211, 153);
  doc.text(data.periodLabel.toUpperCase(), 196, 14, { align: 'right' });

  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Generado: ${new Date().toLocaleDateString('es-ES')} ${new Date().toLocaleTimeString('es-ES')}`, 196, 20, { align: 'right' });

  // 1. Rentabilidad Table
  autoTable(doc, {
    startY: 34,
    head: [['Indicador de Rentabilidad', `Monto (${data.currency})`, 'Detalle Contable']],
    body: [
      ['Ingresos Brutos por Ventas', `${symbol}${data.grossRevenue.toLocaleString()} ${data.currency}`, 'Volumen total comercializado'],
      ['Costo de Mercancía Vendida (COGS)', `${symbol}${data.cogs.toLocaleString()} ${data.currency}`, 'Costo base de lote + flete'],
      ['Margen Bruto de Utilidad', `${symbol}${data.grossMargin.toLocaleString()} ${data.currency}`, 'Ingresos menos costos directos'],
      ['Comisiones de Plataforma', `${symbol}${data.platformCommissions.toLocaleString()} ${data.currency}`, 'Tarifa de mediación e infraestructura'],
      ['Rentabilidad / Ganancia Neta', `${symbol}${data.netProfit.toLocaleString()} ${data.currency}`, `Margen Neto Real: ${data.marginPercent}%`],
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
    styles: { fontSize: 8.5, cellPadding: 3 },
  });

  // 2. Liquidez Table
  const lastY1 = (doc as any).lastAutoTable ? (doc as any).lastAutoTable.finalY : 75;
  autoTable(doc, {
    startY: lastY1 + 8,
    head: [['Flujo de Liquidez Diaria', `Monto (${data.currency})`, 'Canal de Disponibilidad']],
    body: [
      ['Efectivo Físico en Caja', `${symbol}${data.cashOnHand.toLocaleString()} ${data.currency}`, 'Billetes en caja listos para compras en mano'],
      ['Banca Digital Nacional', `${symbol}${data.digitalBank.toLocaleString()} ${data.currency}`, 'Transfermóvil / EnZona en tarjetas CUP'],
      ['Divisas / Remesas Fuertes', `${symbol}${data.foreignCurrency.toLocaleString()} ${data.currency}`, 'USD / EUR / Zelle para reposición'],
      ['Liquidez Total Disponible', `${symbol}${data.totalLiquidity.toLocaleString()} ${data.currency}`, `Disponibilidad Inmediata: ${data.immediateLiquidityRatio}`],
    ],
    theme: 'grid',
    headStyles: { fillColor: [16, 185, 129], textColor: [255, 255, 255], fontStyle: 'bold' },
    styles: { fontSize: 8.5, cellPadding: 3 },
  });

  // 3. Comisiones por Tienda (if available)
  if (data.storeCommissionsList && data.storeCommissionsList.length > 0) {
    const lastY2 = (doc as any).lastAutoTable ? (doc as any).lastAutoTable.finalY : 125;
    autoTable(doc, {
      startY: lastY2 + 8,
      head: [['Tienda', `Ventas (${data.currency})`, 'Tasa (%)', `Comisión Plataforma`, `Neto Liquidable Tienda`, 'Pedidos']],
      body: data.storeCommissionsList.map(st => [
        st.storeName,
        `${symbol}${st.sales.toLocaleString()}`,
        `${st.rate}%`,
        `${symbol}${st.commission.toLocaleString()}`,
        `${symbol}${st.netToStore.toLocaleString()}`,
        String(st.ordersCount)
      ]),
      theme: 'grid',
      headStyles: { fillColor: [79, 70, 229], textColor: [255, 255, 255], fontStyle: 'bold' },
      styles: { fontSize: 8, cellPadding: 2.8 },
    });
  }

  // Footer Note
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'italic');
  doc.text(
    'PaTí Sistema Financiero • Informe Auditor Contable y Conciliación Multimoneda',
    105,
    285,
    { align: 'center' }
  );

  doc.save(`dashboard-financiero-${data.currency}-${new Date().toISOString().split('T')[0]}.pdf`);
}

export function getOrderTimestampMs(val: any): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof val?.toMillis === 'function') return val.toMillis();
  if (typeof val?.toDate === 'function') return val.toDate().getTime();
  if (typeof val?.seconds === 'number') return val.seconds * 1000;
  const parsed = new Date(val).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function getLocalDateKey(dateInput: Date | number = new Date()): string {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function filterOrdersForDate<T extends { createdAt?: any }>(
  orders: T[],
  dateKey: string = getLocalDateKey()
): T[] {
  return orders.filter((ord) => {
    const ms = getOrderTimestampMs(ord.createdAt);
    if (!ms) return false;
    return getLocalDateKey(ms) === dateKey;
  });
}

function formatOrderStatusEs(status?: string): string {
  const s = String(status || 'pendiente').toLowerCase();
  if (s === 'pending' || s === 'pendiente') return 'Recibido';
  if (s === 'confirmed' || s === 'preparando') return 'En preparación';
  if (s === 'shipped' || s === 'en_camino') return 'En camino';
  if (s === 'delivered' || s === 'entregado') return 'Entregado';
  if (s === 'cancelled' || s === 'cancelado') return 'Cancelado';
  return s;
}

function formatPaymentMethodEs(method?: string): string {
  const m = String(method || '').toLowerCase();
  if (m === 'transfer' || m.includes('transfer')) return 'Transferencia';
  if (m === 'zelle') return 'Zelle (USD)';
  if (m === 'cash' || m.includes('efectivo') || !m) return 'Efectivo';
  return method || 'Efectivo';
}

export async function exportDailyOrdersReportPDF(options: {
  storeName: string;
  orders: Order[];
  dateKey?: string;
  platformMode?: boolean;
  storeNamesById?: Record<string, string>;
}): Promise<{ ordersIncluded: number; filename: string }> {
  const {
    storeName,
    orders,
    dateKey = getLocalDateKey(),
    platformMode = false,
    storeNamesById = {},
  } = options;

  const { jsPDF, autoTable } = await getPdfTools();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const dailyOrders = filterOrdersForDate(orders, dateKey).sort(
    (a, b) => getOrderTimestampMs(b.createdAt) - getOrderTimestampMs(a.createdAt)
  );

  const isCancelled = (status?: string) => {
    const s = String(status || '').toLowerCase();
    return s === 'cancelado' || s === 'cancelled';
  };

  const activeOrders = dailyOrders.filter((o) => !isCancelled(o.status));
  const cancelledCount = dailyOrders.length - activeOrders.length;

  let deliveredCount = 0;
  let inProgressCount = 0;
  let pendingCount = 0;

  let totalCUP = 0;
  let totalMLC = 0;
  let totalDiscountsCUP = 0;
  let totalDeliveryCUP = 0;
  let cashTotalCUP = 0;
  let transferTotalCUP = 0;
  let zelleTotalCUP = 0;

  activeOrders.forEach((o) => {
    const st = String(o.status || 'pendiente').toLowerCase();
    if (st === 'delivered' || st === 'entregado') deliveredCount++;
    else if (st === 'confirmed' || st === 'preparando' || st === 'shipped' || st === 'en_camino') inProgressCount++;
    else pendingCount++;

    const orderCUP = Number(o.totalCUP ?? o.total ?? 0);
    const orderMLC = Number(o.totalMLC || 0);
    totalCUP += orderCUP;
    totalMLC += orderMLC;
    totalDiscountsCUP += Number(o.discountCUP || 0) + Number(o.loyaltyDiscountCUP || 0);
    if (typeof o.deliveryCost === 'number') {
      totalDeliveryCUP += o.deliveryCost;
    }

    const pm = String(o.paymentMethod || '').toLowerCase();
    if (pm.includes('transfer')) transferTotalCUP += orderCUP;
    else if (pm === 'zelle') zelleTotalCUP += orderCUP;
    else cashTotalCUP += orderCUP;
  });

  const [y, m, d] = dateKey.split('-');
  const displayDate = y && m && d ? `${d}/${m}/${y}` : dateKey;
  const generatedAt = new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

  // Top Header Banner
  doc.setFillColor(15, 23, 42); // Slate 900
  doc.rect(0, 0, 210, 30, 'F');

  doc.setFillColor(16, 185, 129); // Emerald 500
  doc.roundedRect(14, 6, 26, 18, 3, 3, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('PaTí', 27, 14, { align: 'center' });
  doc.setFontSize(6.5);
  doc.text('PEDIDOS', 27, 19.5, { align: 'center' });

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(formatBrandUpper(storeName || 'PaTí'), 45, 14);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  doc.text(
    platformMode ? 'REPORTE DIARIO DE PEDIDOS DE LA RED' : 'REPORTE DE PEDIDOS REALIZADOS EN EL DIA',
    45,
    20.5
  );

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(52, 211, 153);
  doc.text(`FECHA: ${displayDate}`, 196, 14, { align: 'right' });

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  doc.text(`Generado: ${displayDate} • ${generatedAt}`, 196, 20.5, { align: 'right' });

  // Summary KPI Table
  const summaryRows: string[][] = [
    [
      'Total de Pedidos del Dia',
      `${dailyOrders.length} (${activeOrders.length} activos / ${cancelledCount} cancelados)`,
      `Recibidos: ${pendingCount} | En proceso/camino: ${inProgressCount} | Entregados: ${deliveredCount}`,
    ],
    [
      'Ventas Totales Validas (CUP)',
      `$${totalCUP.toLocaleString()} CUP`,
      totalMLC > 0 ? `Adicional en MLC: $${totalMLC.toLocaleString()} MLC` : 'Sin pedidos cancelados incluidos',
    ],
    [
      'Desglose por Metodo de Pago (CUP)',
      `Efectivo: $${cashTotalCUP.toLocaleString()} | Transf.: $${transferTotalCUP.toLocaleString()}`,
      zelleTotalCUP > 0 ? `Zelle (ref. CUP): $${zelleTotalCUP.toLocaleString()}` : 'Pagos registrados en la jornada',
    ],
  ];

  if (totalDeliveryCUP > 0 || totalDiscountsCUP > 0) {
    summaryRows.push([
      'Envios y Descuentos',
      `Envios: $${totalDeliveryCUP.toLocaleString()} CUP`,
      `Descuentos (cupones/puntos): -$${totalDiscountsCUP.toLocaleString()} CUP`,
    ]);
  }

  autoTable(doc, {
    startY: 36,
    head: [['Resumen Ejecutivo del Dia', 'Totales', 'Detalle Operativo']],
    body: summaryRows,
    theme: 'grid',
    headStyles: {
      fillColor: [16, 185, 129],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    styles: {
      fontSize: 8,
      cellPadding: 2.8,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      0: { cellWidth: 55, fontStyle: 'bold' },
      1: { cellWidth: 62 },
      2: { cellWidth: 65 },
    },
  });

  const afterSummaryY = ((doc as any).lastAutoTable?.finalY || 78) + 8;

  if (dailyOrders.length === 0) {
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(14, afterSummaryY, 182, 24, 3, 3, 'F');
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text(`No se registraron pedidos para la fecha ${displayDate}.`, 105, afterSummaryY + 11, {
      align: 'center',
    });
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Cuando ingresen pedidos durante la jornada apareceran desglosados en esta tabla.',
      105,
      afterSummaryY + 17,
      { align: 'center' }
    );
  } else {
    const orderRows = dailyOrders.map((ord, idx) => {
      const ms = getOrderTimestampMs(ord.createdAt);
      const timeStr = ms
        ? new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
        : '--:--';
      const orderCode = ord.orderNumber || `#${(ord.id || '').slice(0, 8).toUpperCase()}`;

      const itemsList = Array.isArray(ord.items) && ord.items.length > 0
        ? ord.items
            .map((item) => {
              const pkg = item.packagingName ? ` (${item.packagingName})` : '';
              return `${item.quantity}x ${item.name}${pkg}`;
            })
            .join('\n')
        : 'Sin detalle de articulos';

      const clientBlock = [
        ord.customerName || 'Cliente',
        ord.customerPhone ? `Tel: ${ord.customerPhone}` : '',
        ord.customerAddress || 'Recogida en tienda',
      ]
        .filter(Boolean)
        .join('\n');

      const deliveryLabel = ord.deliveryMethod === 'delivery' ? 'Domicilio' : 'Recogida';
      const paymentLabel = formatPaymentMethodEs(ord.paymentMethod);

      const cupAmount = Number(ord.totalCUP ?? ord.total ?? 0);
      const mlcAmount = Number(ord.totalMLC || 0);
      let totalStr = `$${cupAmount.toLocaleString()} CUP`;
      if (mlcAmount > 0) {
        totalStr += `\n+ $${mlcAmount.toLocaleString()} MLC`;
      }
      if (ord.paymentCurrency && ord.convertedTotal) {
        totalStr += `\n(${Number(ord.convertedTotal).toLocaleString()} ${ord.paymentCurrency})`;
      }

      if (platformMode) {
        const resolvedStoreName =
          ord.storeName || storeNamesById[ord.storeId] || ord.storeSlug || ord.storeId || 'Tienda';
        return [
          `${idx + 1}. ${orderCode}\n${timeStr}`,
          resolvedStoreName,
          clientBlock,
          itemsList,
          `${deliveryLabel}\n${paymentLabel}`,
          formatOrderStatusEs(ord.status),
          totalStr,
        ];
      }

      return [
        `${idx + 1}. ${orderCode}\n${timeStr}`,
        clientBlock,
        itemsList,
        `${deliveryLabel}\n${paymentLabel}`,
        formatOrderStatusEs(ord.status),
        totalStr,
      ];
    });

    autoTable(doc, {
      startY: afterSummaryY,
      head: platformMode
        ? [['Orden / Hora', 'Tienda', 'Cliente / Entrega', 'Productos', 'Pago / Env.', 'Estado', 'Total']]
        : [['Orden / Hora', 'Cliente / Entrega', 'Productos', 'Pago / Env.', 'Estado', 'Total']],
      body: orderRows,
      theme: 'striped',
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
      },
      styles: {
        fontSize: 7.5,
        cellPadding: 2.5,
        valign: 'top',
        overflow: 'linebreak',
      },
      columnStyles: platformMode
        ? {
            0: { cellWidth: 24, fontStyle: 'bold' },
            1: { cellWidth: 24 },
            2: { cellWidth: 34 },
            3: { cellWidth: 44 },
            4: { cellWidth: 20 },
            5: { cellWidth: 16, halign: 'center' },
            6: { cellWidth: 20, halign: 'right', fontStyle: 'bold' },
          }
        : {
            0: { cellWidth: 26, fontStyle: 'bold' },
            1: { cellWidth: 42 },
            2: { cellWidth: 52 },
            3: { cellWidth: 22 },
            4: { cellWidth: 18, halign: 'center' },
            5: { cellWidth: 22, halign: 'right', fontStyle: 'bold' },
          },
    });
  }

  // Page numbers & footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.setFont('helvetica', 'italic');
    doc.text(
      `PaTí Plaza Digital • Reporte de Pedidos del Dia (${displayDate})`,
      14,
      288
    );
    doc.text(`Pagina ${i} de ${totalPages}`, 196, 288, { align: 'right' });
  }

  const safeStoreSlug = (storeName || 'pati')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'pati';

  const filename = `reporte-pedidos-${safeStoreSlug}-${dateKey}.pdf`;
  doc.save(filename);

  return { ordersIncluded: dailyOrders.length, filename };
}


