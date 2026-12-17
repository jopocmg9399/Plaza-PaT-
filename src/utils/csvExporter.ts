import { Store } from '../types';

/**
 * Utility to download formatted CSV files with UTF-8 BOM encoding
 * for seamless compatibility with Microsoft Excel and Google Sheets in Spanish.
 */
export function downloadCSV(filename: string, headers: string[], rows: (string | number | boolean | null | undefined)[][]): void {
  const escapeCell = (val: string | number | boolean | null | undefined): string => {
    if (val === undefined || val === null) return '""';
    const str = String(val).replace(/"/g, '""');
    return `"${str}"`;
  };

  const headerRow = headers.map(escapeCell).join(',');
  const dataRows = rows.map(row => row.map(escapeCell).join(',')).join('\r\n');
  const csvContent = '\uFEFF' + headerRow + '\r\n' + dataRows;

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Exports all registered stores and their commission rates to CSV
 */
export function exportStoresAndCommissionsCSV(stores: Store[]): void {
  const dateStr = new Date().toISOString().slice(0, 10);
  const filename = `pati_comisiones_tiendas_${dateStr}.csv`;

  const headers = [
    'ID de Tienda',
    'Nombre de la Tienda',
    'Slug / Enlace',
    'Comisión Plataforma (%)',
    'Estado',
    'Teléfono',
    'WhatsApp',
    'Dirección / Municipio',
    'Moneda Principal',
    'Envíos a Domicilio',
    'Fecha de Registro'
  ];

  const rows = stores.map((store) => {
    const rate = store.commissionRate ?? store.settings?.commissionRate ?? 5;
    const isTrial = Boolean(store.isTrial);
    const status = !store.active 
      ? 'Inactiva' 
      : isTrial 
        ? 'Prueba (14 días)' 
        : 'Activa';

    const phone = store.ownerPhone || store.settings?.phone || 'No registrado';
    const whatsapp = store.settings?.whatsappNumber || store.ownerPhone || 'No registrado';
    const location = store.location?.address || store.location?.municipality || store.settings?.address || 'Cuba';
    const mainCurrency = store.settings?.mainCurrency || 'CUP';
    const delivery = store.settings?.homeDeliveryEnabled ? 'Habilitado' : 'Deshabilitado';
    
    let createdDate = 'Reciente';
    if (store.createdAt) {
      try {
        const timestamp = typeof store.createdAt === 'number' 
          ? store.createdAt 
          : (store.createdAt as any)?.toMillis?.() || Date.now();
        createdDate = new Date(timestamp).toLocaleDateString('es-ES', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit'
        });
      } catch {}
    }

    return [
      store.id,
      store.name,
      `https://pati.cu/store/${store.slug || store.id}`,
      `${rate}%`,
      status,
      phone,
      whatsapp,
      location,
      mainCurrency,
      delivery,
      createdDate
    ];
  });

  downloadCSV(filename, headers, rows);
}

/**
 * Exports daily and monthly sales volumes to CSV
 */
export function exportSalesMetricsCSV(
  dailyData: Array<{ date: string; ventas: number; comisiones: number; pedidos: number; neto: number }>,
  monthlyData: Array<{ mes: string; ventas: number; comisiones: number; pedidos: number; neto: number }>,
  currency = 'CUP'
): void {
  const dateStr = new Date().toISOString().slice(0, 10);
  const filename = `pati_ventas_mercado_${dateStr}.csv`;

  const headers = [
    'Tipo de Período',
    'Fecha / Mes',
    `Ventas Totales (${currency})`,
    `Comisión Plataforma (${currency})`,
    `Neto para Tiendas (${currency})`,
    'Cantidad de Pedidos',
    `Ticket Promedio (${currency})`
  ];

  const rows: (string | number)[][] = [];

  // Filas diarias
  dailyData.forEach((d) => {
    const avg = d.pedidos > 0 ? Math.round(d.ventas / d.pedidos) : 0;
    rows.push([
      'Diario',
      d.date,
      d.ventas,
      d.comisiones,
      d.neto,
      d.pedidos,
      avg
    ]);
  });

  // Filas mensuales
  monthlyData.forEach((m) => {
    const avg = m.pedidos > 0 ? Math.round(m.ventas / m.pedidos) : 0;
    rows.push([
      'Mensual',
      m.mes,
      m.ventas,
      m.comisiones,
      m.neto,
      m.pedidos,
      avg
    ]);
  });

  downloadCSV(filename, headers, rows);
}
