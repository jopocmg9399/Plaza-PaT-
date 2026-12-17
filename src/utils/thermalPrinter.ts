import { Order, StoreSettings } from '../types';
import { cleanPackagingName, formatBrandUpper } from '../lib/utils';

export type ThermalPaperWidth = '58mm' | '80mm';

export interface ThermalReceiptOptions {
  storeName?: string;
  storePhone?: string;
  storeAddress?: string;
  footerText?: string;
  taxId?: string;
  paperWidth?: ThermalPaperWidth;
}

function stripAccentsForEscPos(text: string): string {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

function getCols(width: ThermalPaperWidth): number {
  return width === '80mm' ? 48 : 32;
}

function padLine(left: string, right: string, cols: number): string {
  const cleanLeft = stripAccentsForEscPos(left);
  const cleanRight = stripAccentsForEscPos(right);
  if (cleanLeft.length + cleanRight.length + 1 <= cols) {
    return cleanLeft + ' '.repeat(cols - cleanLeft.length - cleanRight.length) + cleanRight;
  }
  const maxLeft = Math.max(4, cols - cleanRight.length - 1);
  return `${cleanLeft.slice(0, maxLeft)} ${cleanRight}`;
}

function centerText(text: string, cols: number): string {
  const clean = stripAccentsForEscPos(text).trim();
  if (clean.length >= cols) return clean.slice(0, cols);
  const pad = Math.floor((cols - clean.length) / 2);
  return ' '.repeat(pad) + clean;
}

function wrapText(text: string, cols: number): string[] {
  const clean = stripAccentsForEscPos(text).trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word.slice(0, cols);
    } else if (current.length + 1 + word.length <= cols) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word.slice(0, cols);
    }
  }
  if (current) lines.push(current);
  return lines;
}

function formatDateFromOrder(order: any): string {
  try {
    if (order?.createdAt?.toDate) {
      return order.createdAt.toDate().toLocaleString('es-ES');
    }
    if (order?.createdAt?.seconds) {
      return new Date(order.createdAt.seconds * 1000).toLocaleString('es-ES');
    }
    if (typeof order?.createdAt === 'number') {
      return new Date(order.createdAt).toLocaleString('es-ES');
    }
  } catch {}
  return new Date().toLocaleString('es-ES');
}

function resolvePaymentLabel(method?: string): string {
  const m = (method || '').toLowerCase();
  if (m === 'transfer') return 'Transferencia';
  if (m === 'cash') return 'Efectivo';
  if (m === 'zelle') return 'Zelle';
  return method || 'Efectivo';
}

export function buildPlainTextReceipt(
  order: Partial<Order> & Record<string, any>,
  storeSettings?: Partial<StoreSettings> | null,
  options: ThermalReceiptOptions = {}
): string {
  const width: ThermalPaperWidth =
    options.paperWidth ||
    (storeSettings?.thermalPaperWidth === '80mm' ? '80mm' : '58mm');
  const cols = getCols(width);
  const sep = '-'.repeat(cols);
  const dblSep = '='.repeat(cols);

  const storeName =
    options.storeName ||
    storeSettings?.name ||
    order.storeName ||
    'Tienda PaTí';
  const storePhone = options.storePhone || storeSettings?.whatsappNumber || storeSettings?.phone || '';
  const storeAddress = options.storeAddress || storeSettings?.address || '';
  const taxId = options.taxId || storeSettings?.thermalTaxId || '';
  const footer =
    options.footerText ||
    storeSettings?.thermalFooterMessage ||
    'Gracias por su compra en PaTí';

  const orderNum = order.orderNumber || (order.id ? `#${String(order.id).slice(0, 8).toUpperCase()}` : '#PEDIDO');
  const lines: string[] = [];

  lines.push(centerText(formatBrandUpper(storeName), cols));
  if (taxId) lines.push(centerText(`NIT/ID: ${taxId}`, cols));
  if (storePhone) lines.push(centerText(`Tel: ${storePhone}`, cols));
  if (storeAddress) {
    wrapText(storeAddress, cols).forEach((l) => lines.push(centerText(l, cols)));
  }
  lines.push(dblSep);
  lines.push(padLine('ORDEN:', orderNum, cols));
  lines.push(padLine('FECHA:', formatDateFromOrder(order), cols));
  lines.push(padLine('PAGO:', resolvePaymentLabel(order.paymentMethod), cols));
  lines.push(
    padLine(
      'ENTREGA:',
      order.deliveryMethod === 'delivery' ? 'Domicilio' : 'En Tienda',
      cols
    )
  );
  lines.push(sep);

  lines.push(...wrapText(`Cliente: ${order.customerName || 'Consumidor Final'}`, cols));
  if (order.customerPhone) {
    lines.push(...wrapText(`Tel: ${order.customerPhone}`, cols));
  }
  if (order.deliveryMethod === 'delivery' && order.customerAddress) {
    lines.push(...wrapText(`Dir: ${order.customerAddress}`, cols));
  }
  if (order.deliveryZoneName) {
    lines.push(...wrapText(`Zona: ${order.deliveryZoneName}`, cols));
  }
  if (order.deliveryDistanceKm) {
    lines.push(...wrapText(`Dist. GPS: ${order.deliveryDistanceKm} km`, cols));
  }
  lines.push(sep);
  lines.push(padLine('CANT / PRODUCTO', 'IMPORTE', cols));
  lines.push(sep);

  const items = Array.isArray(order.items) ? order.items : [];
  items.forEach((item: any) => {
    const qty = Number(item.quantity) || 1;
    const pkgMult = Number(item.packagingQuantity || 1);
    const lineTotal = Math.round((Number(item.price) || 0) * pkgMult * qty * 100) / 100;
    const currency = item.currency || 'CUP';
    const pkgSuffix = item.packagingName ? ` (${cleanPackagingName(item.packagingName)})` : '';
    const itemLabel = `${qty}x ${item.name || 'Producto'}${pkgSuffix}`;
    const wrappedName = wrapText(itemLabel, Math.max(12, cols - 12));
    if (wrappedName.length > 0) {
      lines.push(padLine(wrappedName[0], `$${lineTotal.toLocaleString()} ${currency}`, cols));
      for (let i = 1; i < wrappedName.length; i++) {
        lines.push(`  ${wrappedName[i]}`);
      }
    }
  });

  lines.push(sep);

  if (typeof order.subtotalCUP === 'number' && (order.discountCUP || order.loyaltyDiscountCUP)) {
    lines.push(padLine('SUBTOTAL CUP:', `$${order.subtotalCUP.toLocaleString()}`, cols));
  }
  if (Number(order.discountCUP) > 0) {
    lines.push(
      padLine(
        `CUPON ${order.couponCode || ''}:`,
        `-$${Number(order.discountCUP).toLocaleString()}`,
        cols
      )
    );
  }
  if (Number(order.loyaltyDiscountCUP) > 0) {
    lines.push(
      padLine('PUNTOS PaTí:', `-$${Number(order.loyaltyDiscountCUP).toLocaleString()}`, cols)
    );
  }

  if (order.deliveryMethod === 'delivery') {
    const deliveryVal =
      order.deliveryCost === 'consult'
        ? 'A consultar'
        : `$${Number(order.deliveryCost || 0).toLocaleString()} ${order.deliveryCostCurrency || 'CUP'}`;
    lines.push(padLine('ENVIO:', deliveryVal, cols));
  }

  lines.push(dblSep);
  if (Number(order.totalCUP) > 0 || !Number(order.totalMLC)) {
    const totalCupVal = Number(order.totalCUP ?? order.total ?? 0);
    lines.push(padLine('TOTAL CUP:', `$${totalCupVal.toLocaleString()} CUP`, cols));
  }
  if (Number(order.totalMLC) > 0) {
    lines.push(padLine('TOTAL MLC:', `$${Number(order.totalMLC).toLocaleString()} MLC`, cols));
  }
  if (order.paymentCurrency && order.convertedTotal) {
    lines.push(
      padLine(
        `PAGO ${order.paymentCurrency}:`,
        `${order.convertedTotal} ${order.paymentCurrency}`,
        cols
      )
    );
  }
  lines.push(dblSep);

  if (order.notes) {
    lines.push(...wrapText(`Nota: ${order.notes}`, cols));
    lines.push(sep);
  }

  wrapText(footer, cols).forEach((l) => lines.push(centerText(l, cols)));
  lines.push(centerText('*** PaTí Comercio Digital ***', cols));
  lines.push('');
  lines.push('');

  return lines.join('\n');
}

export function buildEscPosReceiptBytes(
  order: Partial<Order> & Record<string, any>,
  storeSettings?: Partial<StoreSettings> | null,
  options: ThermalReceiptOptions = {}
): Uint8Array {
  const plainText = buildPlainTextReceipt(order, storeSettings, options);
  const encoder = new TextEncoder();
  const bodyBytes = encoder.encode(plainText);

  // ESC @ (Init), normal font (ESC M 0), left align (ESC a 0), partial paper cut (GS V 66 3)
  const init = [0x1b, 0x40, 0x1b, 0x4d, 0x00, 0x1b, 0x61, 0x00];
  const cut = [0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x42, 0x03];

  const output = new Uint8Array(init.length + bodyBytes.length + cut.length);
  output.set(init, 0);
  output.set(bodyBytes, init.length);
  output.set(cut, init.length + bodyBytes.length);
  return output;
}

export function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function printThermalReceiptBrowser(
  order: Partial<Order> & Record<string, any>,
  storeSettings?: Partial<StoreSettings> | null,
  options: ThermalReceiptOptions = {}
): boolean {
  if (typeof window === 'undefined') return false;
  const width: ThermalPaperWidth =
    options.paperWidth ||
    (storeSettings?.thermalPaperWidth === '80mm' ? '80mm' : '58mm');

  const printWindow = window.open('', '_blank', 'width=420,height=680');
  if (!printWindow) {
    return false;
  }

  const receiptText = buildPlainTextReceipt(order, storeSettings, {
    ...options,
    paperWidth: width,
  });

  const widthCss = width === '80mm' ? '80mm' : '58mm';
  const fontSizeCss = width === '80mm' ? '11px' : '10px';
  const orderRef = order.orderNumber || (order.id ? String(order.id).slice(0, 8).toUpperCase() : 'TICKET');

  const html = `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Ticket ${escapeHtml(orderRef)} (${widthCss})</title>
    <style>
      @page {
        size: ${widthCss} auto;
        margin: 0mm;
      }
      * {
        box-sizing: border-box;
      }
      html, body {
        margin: 0;
        padding: 0;
        background: #ffffff;
        color: #000000;
        font-family: "Courier New", Courier, monospace;
      }
      .ticket-wrap {
        width: ${widthCss};
        max-width: 100%;
        margin: 0 auto;
        padding: 3mm 2.5mm 6mm 2.5mm;
      }
      pre {
        margin: 0;
        font-family: "Courier New", Courier, monospace;
        font-size: ${fontSizeCss};
        line-height: 1.32;
        font-weight: 600;
        white-space: pre;
        color: #000000;
      }
      @media screen {
        body {
          background: #f1f5f9;
          padding: 16px;
        }
        .ticket-wrap {
          background: #ffffff;
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
          border-radius: 6px;
        }
      }
    </style>
  </head>
  <body>
    <div class="ticket-wrap">
      <pre>${escapeHtml(receiptText)}</pre>
    </div>
    <script>
      window.onload = function() {
        window.focus();
        window.print();
      };
    </script>
  </body>
</html>`;

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  return true;
}

const KNOWN_BLE_PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
];

export async function sendToBluetoothThermalPrinter(
  order: Partial<Order> & Record<string, any>,
  storeSettings?: Partial<StoreSettings> | null,
  options: ThermalReceiptOptions = {}
): Promise<{ success: boolean; deviceName?: string; error?: string }> {
  const nav = typeof navigator !== 'undefined' ? (navigator as any) : null;
  if (!nav?.bluetooth?.requestDevice) {
    return {
      success: false,
      error:
        'Tu navegador no permite Bluetooth directo desde la web. Usa "Imprimir (USB / Sistema)" o "RawBT (Android)".',
    };
  }

  try {
    const device = await nav.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: KNOWN_BLE_PRINTER_SERVICES,
    });

    if (!device?.gatt) {
      return { success: false, error: 'La impresora seleccionada no soporta conexión GATT.' };
    }

    const server = await device.gatt.connect();
    let writableChar: any = null;

    for (const serviceUuid of KNOWN_BLE_PRINTER_SERVICES) {
      try {
        const service = await server.getPrimaryService(serviceUuid);
        const chars = await service.getCharacteristics();
        const found = chars.find(
          (c: any) => c.properties?.write || c.properties?.writeWithoutResponse
        );
        if (found) {
          writableChar = found;
          break;
        }
      } catch {
        // Service not present on this device
      }
    }

    if (!writableChar && server.getPrimaryServices) {
      const allServices = await server.getPrimaryServices();
      for (const srv of allServices) {
        try {
          const chars = await srv.getCharacteristics();
          const found = chars.find(
            (c: any) => c.properties?.write || c.properties?.writeWithoutResponse
          );
          if (found) {
            writableChar = found;
            break;
          }
        } catch {}
      }
    }

    if (!writableChar) {
      try {
        server.disconnect();
      } catch {}
      return {
        success: false,
        error:
          'Esta impresora Bluetooth usa perfil clásico (SPP) en lugar de BLE. En Android usa el botón "Abrir en RawBT" o "Imprimir (Sistema)".',
      };
    }

    const bytes = buildEscPosReceiptBytes(order, storeSettings, options);
    const chunkSize = 100;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const chunk = bytes.slice(i, i + chunkSize);
      if (writableChar.properties?.writeWithoutResponse && writableChar.writeValueWithoutResponse) {
        await writableChar.writeValueWithoutResponse(chunk);
      } else {
        await writableChar.writeValue(chunk);
      }
      await new Promise((r) => setTimeout(r, 25));
    }

    try {
      server.disconnect();
    } catch {}

    return { success: true, deviceName: device.name || 'Impresora Térmica' };
  } catch (err: any) {
    if (err?.name === 'NotFoundError') {
      return { success: false, error: 'Selección de impresora cancelada.' };
    }
    return {
      success: false,
      error: err?.message || 'No se pudo enviar el ticket por Bluetooth.',
    };
  }
}

export function openRawBtThermalPrint(
  order: Partial<Order> & Record<string, any>,
  storeSettings?: Partial<StoreSettings> | null,
  options: ThermalReceiptOptions = {}
): void {
  const bytes = buildEscPosReceiptBytes(order, storeSettings, options);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);
  window.location.href = `rawbt:base64,${base64}`;
}
