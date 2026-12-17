import React, { useState, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Order, StoreSettings } from '../types';
import {
  ThermalPaperWidth,
  buildPlainTextReceipt,
  printThermalReceiptBrowser,
  sendToBluetoothThermalPrinter,
  openRawBtThermalPrint,
} from '../utils/thermalPrinter';
import { Printer, Bluetooth, Copy, Check, Smartphone, Download } from 'lucide-react';
import { toast } from 'sonner';

interface ThermalTicketModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: (Partial<Order> & Record<string, any>) | null;
  storeSettings?: Partial<StoreSettings> | null;
  storeName?: string;
}

export default function ThermalTicketModal({
  isOpen,
  onClose,
  order,
  storeSettings,
  storeName,
}: ThermalTicketModalProps) {
  const [paperWidth, setPaperWidth] = useState<ThermalPaperWidth>(
    storeSettings?.thermalPaperWidth === '80mm' ? '80mm' : '58mm'
  );
  const [isSendingBle, setIsSendingBle] = useState(false);
  const [copied, setCopied] = useState(false);

  const previewText = useMemo(() => {
    if (!order) return '';
    return buildPlainTextReceipt(order, storeSettings, {
      storeName: storeName || storeSettings?.name || order.storeName,
      paperWidth,
    });
  }, [order, storeSettings, storeName, paperWidth]);

  if (!order) return null;

  const orderLabel =
    order.orderNumber ||
    (order.id ? `#${String(order.id).slice(0, 8).toUpperCase()}` : '#TICKET');

  const handleBrowserPrint = () => {
    const ok = printThermalReceiptBrowser(order, storeSettings, {
      storeName: storeName || storeSettings?.name || order.storeName,
      paperWidth,
    });
    if (!ok) {
      toast.error('Por favor permite las ventanas emergentes en tu navegador para abrir la vista de impresión.');
    } else {
      toast.success(`Vista de impresión térmica (${paperWidth}) abierta`);
    }
  };

  const handleBluetoothPrint = async () => {
    setIsSendingBle(true);
    try {
      const res = await sendToBluetoothThermalPrinter(order, storeSettings, {
        storeName: storeName || storeSettings?.name || order.storeName,
        paperWidth,
      });
      if (res.success) {
        toast.success(`Ticket enviado a ${res.deviceName || 'impresora Bluetooth'}`);
      } else if (res.error) {
        toast.info(res.error, { duration: 6000 });
      }
    } finally {
      setIsSendingBle(false);
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(previewText);
      setCopied(true);
      toast.success('Ticket copiado al portapapeles');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('No se pudo copiar el ticket');
    }
  };

  const handleDownloadTxt = () => {
    const blob = new Blob([previewText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ticket-${orderLabel.replace(/[^a-zA-Z0-9_-]/g, '')}-${paperWidth}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Archivo de ticket descargado');
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[95vw] sm:max-w-lg max-h-[92dvh] overflow-y-auto overflow-x-hidden rounded-3xl p-4 sm:p-6">
        <DialogHeader className="pr-8">
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-black">
            <Printer className="w-5 h-5 text-amber-500 shrink-0" />
            <span className="truncate">Ticket Térmico {orderLabel}</span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Formato optimizado para rollos de 58mm y 80mm en impresoras térmicas USB, Bluetooth o servicio de impresión Android.
          </DialogDescription>
        </DialogHeader>

        {/* Paper width selector */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 sm:gap-2 bg-muted/60 p-1 rounded-2xl border border-border">
          <button
            type="button"
            onClick={() => setPaperWidth('58mm')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-black transition-all ${
              paperWidth === '58mm'
                ? 'bg-card text-foreground shadow-sm border border-border'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Rollo 58mm (Portátil · 32 col)
          </button>
          <button
            type="button"
            onClick={() => setPaperWidth('80mm')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-black transition-all ${
              paperWidth === '80mm'
                ? 'bg-card text-foreground shadow-sm border border-border'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Rollo 80mm (Mostrador · 48 col)
          </button>
        </div>

        {/* Live Thermal Paper Preview */}
        <div className="bg-slate-100 dark:bg-slate-900/80 p-3 sm:p-4 rounded-2xl border border-border flex justify-center overflow-x-auto max-w-full">
          <div className="bg-white text-slate-950 p-3 sm:p-4 rounded-lg shadow-md border border-slate-200 max-h-[320px] max-w-full overflow-auto">
            <pre
              className="font-mono leading-snug whitespace-pre m-0"
              style={{ fontSize: paperWidth === '80mm' ? '10.5px' : '11px' }}
            >
              {previewText}
            </pre>
          </div>
        </div>

        {/* Print & Bluetooth Actions */}
        <div className="space-y-2.5 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Button
              type="button"
              onClick={handleBrowserPrint}
              className="min-h-11 h-auto py-2 px-3 rounded-xl font-black text-xs bg-slate-900 hover:bg-slate-800 dark:bg-primary dark:hover:bg-primary/90 text-white gap-2 whitespace-normal text-center"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>Imprimir ({paperWidth} USB / Sistema)</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              disabled={isSendingBle}
              onClick={handleBluetoothPrint}
              className="min-h-11 h-auto py-2 px-3 rounded-xl font-bold text-xs gap-2 border-indigo-500/30 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/10 whitespace-normal text-center"
            >
              <Bluetooth className="w-4 h-4 shrink-0" />
              <span>{isSendingBle ? 'Conectando...' : 'Bluetooth Directo (BLE)'}</span>
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                openRawBtThermalPrint(order, storeSettings, {
                  storeName: storeName || storeSettings?.name || order.storeName,
                  paperWidth,
                });
                toast.info('Enviando ticket a la app RawBT en Android...');
              }}
              className="h-9 rounded-xl text-[11px] font-bold gap-1"
              title="Enviar a impresora Bluetooth clásica en Android mediante la app gratuita RawBT"
            >
              <Smartphone className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className="truncate">RawBT Android</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyText}
              className="h-9 rounded-xl text-[11px] font-bold gap-1"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              ) : (
                <Copy className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{copied ? 'Copiado' : 'Copiar'}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadTxt}
              className="h-9 rounded-xl text-[11px] font-bold gap-1"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Archivo .TXT</span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
