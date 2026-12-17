import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Product } from '../types';
import { QrCode, Printer, Download } from 'lucide-react';
import { toast } from 'sonner';
import { formatBrandUpper } from '../lib/utils';
import { BrandInlineText } from './BrandInlineText';

export function getCanonicalProductQrCode(product: Product): string {
  const sku = (product.sku || '').trim();
  return sku || `PATI:${product.id}`;
}

interface ProductQrLabelModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  storeName?: string;
}

export default function ProductQrLabelModal({
  isOpen,
  onClose,
  products,
  storeName = 'PaTí',
}: ProductQrLabelModalProps) {
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [labelFormat, setLabelFormat] = useState<'thermal58' | 'sheet'>('thermal58');

  useEffect(() => {
    if (!isOpen || products.length === 0) return;
    let active = true;

    async function generateAll() {
      const next: Record<string, string> = {};
      for (const p of products) {
        try {
          const code = getCanonicalProductQrCode(p);
          next[p.id] = await QRCode.toDataURL(code, {
            width: 240,
            margin: 1,
            color: { dark: '#000000', light: '#ffffff' },
          });
        } catch {}
      }
      if (active) setQrMap(next);
    }
    generateAll();

    return () => {
      active = false;
    };
  }, [isOpen, products]);

  const handlePrintLabels = () => {
    const printWin = window.open('', '_blank', 'width=640,height=720');
    if (!printWin) {
      toast.error('Permite las ventanas emergentes para imprimir las etiquetas QR.');
      return;
    }

    const escapeHtml = (s: string) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const labelsHtml = products
      .map((p) => {
        const code = getCanonicalProductQrCode(p);
        const dataUrl = qrMap[p.id] || '';
        return `
        <div class="label-card">
          ${dataUrl ? `<img src="${dataUrl}" alt="${escapeHtml(code)}" />` : ''}
          <div class="meta">
            <div class="store">${escapeHtml(formatBrandUpper(storeName))}</div>
            <div class="name">${escapeHtml(p.name)}</div>
            <div class="price">$${Number(p.price || 0).toLocaleString()} ${escapeHtml(p.currency || 'CUP')}</div>
            <div class="code">${escapeHtml(code)}</div>
          </div>
        </div>`;
      })
      .join('');

    const isThermal = labelFormat === 'thermal58';

    printWin.document.open();
    printWin.document.write(`<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Etiquetas QR - ${escapeHtml(storeName)}</title>
    <style>
      @page { size: ${isThermal ? '58mm auto' : 'auto'}; margin: ${isThermal ? '2mm' : '8mm'}; }
      body { margin: 0; font-family: Arial, sans-serif; color: #000; background: #fff; }
      .grid {
        display: ${isThermal ? 'flex' : 'grid'};
        flex-direction: column;
        grid-template-columns: repeat(auto-fill, minmax(185px, 1fr));
        gap: ${isThermal ? '6px' : '10px'};
      }
      .label-card {
        display: flex;
        align-items: center;
        gap: 8px;
        border: 1px dashed #94a3b8;
        padding: 6px;
        border-radius: 6px;
        page-break-inside: avoid;
        width: ${isThermal ? '54mm' : 'auto'};
      }
      .label-card img {
        width: ${isThermal ? '62px' : '74px'};
        height: ${isThermal ? '62px' : '74px'};
        flex-shrink: 0;
      }
      .meta { min-width: 0; flex: 1; }
      .store { font-size: 8px; font-weight: bold; text-transform: uppercase; color: #475569; }
      .name { font-size: 11px; font-weight: bold; margin: 2px 0; line-height: 1.15; }
      .price { font-size: 12px; font-weight: 900; }
      .code { font-size: 8.5px; font-family: monospace; color: #334155; word-break: break-all; margin-top: 2px; }
    </style>
  </head>
  <body>
    <div class="grid">${labelsHtml}</div>
    <script>window.onload = function() { window.print(); };</script>
  </body>
</html>`);
    printWin.document.close();
  };

  const singleProduct = products.length === 1 ? products[0] : null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[95vw] sm:max-w-lg max-h-[90dvh] overflow-y-auto overflow-x-hidden rounded-3xl p-4 sm:p-6">
        <DialogHeader className="pr-8">
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-black min-w-0">
            <QrCode className="w-5 h-5 text-emerald-500 shrink-0" />
            <span className="truncate">
              {singleProduct ? `Etiqueta QR: ${singleProduct.name}` : `Etiquetas QR de Inventario (${products.length})`}
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Códigos QR generados sin conexión para etiquetar estantes o mercancía y escanear con cualquier celular.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 sm:gap-2 bg-muted/60 p-1 rounded-2xl border border-border">
          <button
            type="button"
            onClick={() => setLabelFormat('thermal58')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-black transition-all ${
              labelFormat === 'thermal58'
                ? 'bg-card text-foreground shadow-sm border border-border'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Rollo Térmico (58mm)
          </button>
          <button
            type="button"
            onClick={() => setLabelFormat('sheet')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-black transition-all ${
              labelFormat === 'sheet'
                ? 'bg-card text-foreground shadow-sm border border-border'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Hoja Carta / Adhesiva
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[340px] overflow-y-auto p-1">
          {products.map((p) => {
            const code = getCanonicalProductQrCode(p);
            const imgSrc = qrMap[p.id];
            return (
              <div
                key={p.id}
                className="flex items-center gap-3 p-3 rounded-2xl border border-dashed border-border bg-white text-slate-950"
              >
                {imgSrc ? (
                  <img src={imgSrc} alt={code} className="w-16 h-16 shrink-0" />
                ) : (
                  <div className="w-16 h-16 bg-slate-100 animate-pulse rounded-lg shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase text-slate-500 truncate"><BrandInlineText text={storeName} /></p>
                  <p className="text-xs font-black leading-tight line-clamp-2">{p.name}</p>
                  <p className="text-xs font-black text-emerald-700 mt-0.5">
                    ${Number(p.price || 0).toLocaleString()} {p.currency || 'CUP'}
                  </p>
                  <p className="text-[10px] font-mono text-slate-500 truncate">{code}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            type="button"
            onClick={handlePrintLabels}
            className="flex-1 min-w-[180px] min-h-11 h-auto py-2 rounded-xl font-black text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-2 whitespace-normal text-center"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>Imprimir {products.length === 1 ? 'Etiqueta QR' : `${products.length} Etiquetas QR`}</span>
          </Button>
          {singleProduct && qrMap[singleProduct.id] && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const a = document.createElement('a');
                a.href = qrMap[singleProduct.id];
                a.download = `qr-${(singleProduct.sku || singleProduct.id).replace(/[^a-zA-Z0-9_-]/g, '')}.png`;
                a.click();
                toast.success('Imagen QR descargada');
              }}
              className="h-11 rounded-xl font-bold text-xs gap-1.5"
            >
              <Download className="w-4 h-4" />
              PNG
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
