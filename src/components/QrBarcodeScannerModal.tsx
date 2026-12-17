import React, { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { QrCode, Camera, CameraOff, Keyboard, Search } from 'lucide-react';

interface QrBarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
  title?: string;
  description?: string;
}

export default function QrBarcodeScannerModal({
  isOpen,
  onClose,
  onDetected,
  title = 'Escáner QR y Código de Barras',
  description = 'Apunta la cámara al código QR o al código de barras (EAN-13 / UPC / Code-128), o usa un lector USB.',
}: QrBarcodeScannerModalProps) {
  const scannerRegionId = useId().replace(/:/g, '_');
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const hasDetectedRef = useRef(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');

  const stopScanner = async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
        await instance.clear();
      } catch {
        // Ignore teardown errors when camera already closed
      }
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopScanner();
      hasDetectedRef.current = false;
      setCameraError(null);
      return;
    }

    let cancelled = false;
    hasDetectedRef.current = false;

    const startTimer = setTimeout(async () => {
      if (cancelled) return;
      const el = document.getElementById(scannerRegionId);
      if (!el) return;

      try {
        setCameraError(null);
        const qr = new Html5Qrcode(scannerRegionId, {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
          ],
          verbose: false,
        });
        scannerRef.current = qr;

        await qr.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 240, height: 240 },
            aspectRatio: 1.0,
          },
          async (decodedText) => {
            if (hasDetectedRef.current || cancelled) return;
            hasDetectedRef.current = true;
            try {
              if (navigator.vibrate) navigator.vibrate(60);
            } catch {}
            await stopScanner();
            onDetected(decodedText.trim());
            onClose();
          },
          () => {
            // Frame without code — keep scanning quietly
          }
        );
        if (!cancelled) {
          setCameraActive(true);
        }
      } catch (err: any) {
        if (!cancelled) {
          setCameraActive(false);
          setCameraError(
            'No pudimos abrir la cámara (permiso denegado o equipo sin cámara). Puedes usar un lector USB o escribir el código abajo.'
          );
        }
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(startTimer);
      stopScanner();
    };
  }, [isOpen, scannerRegionId]);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    await stopScanner();
    setManualCode('');
    onDetected(cleaned);
    onClose();
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          stopScanner();
          onClose();
        }
      }}
    >
      <DialogContent className="w-[95vw] sm:max-w-md max-h-[90dvh] overflow-y-auto overflow-x-hidden rounded-3xl p-4 sm:p-6">
        <DialogHeader className="pr-8">
          <DialogTitle className="flex items-center gap-2 text-base font-black min-w-0">
            <QrCode className="w-5 h-5 text-emerald-500 shrink-0" />
            <span className="truncate">{title}</span>
          </DialogTitle>
          <DialogDescription className="text-xs">{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-border min-h-[260px] flex flex-col items-center justify-center">
            <div id={scannerRegionId} className="w-full" />

            {!cameraActive && !cameraError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-300 p-4 text-center">
                <Camera className="w-8 h-8 animate-pulse text-emerald-400" />
                <span className="text-xs font-semibold">Iniciando cámara trasera...</span>
              </div>
            )}

            {cameraError && (
              <div className="p-5 text-center space-y-2 text-slate-200">
                <CameraOff className="w-8 h-8 text-amber-400 mx-auto" />
                <p className="text-xs leading-relaxed">{cameraError}</p>
              </div>
            )}
          </div>

          <form onSubmit={handleManualSubmit} className="space-y-2 pt-1 border-t border-border">
            <label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5">
              <Keyboard className="w-3.5 h-3.5" />
              Entrada rápida con lector USB o código manual:
            </label>
            <div className="flex flex-wrap sm:flex-nowrap gap-2">
              <Input
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Escanea con lector USB o escribe SKU / Código..."
                className="h-10 rounded-xl text-xs font-mono min-w-0 flex-1"
              />
              <Button type="submit" size="sm" className="h-10 px-4 rounded-xl font-bold text-xs gap-1 shrink-0">
                <Search className="w-3.5 h-3.5" />
                Buscar
              </Button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}
