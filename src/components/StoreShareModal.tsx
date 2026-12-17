import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { 
  Check, 
  Copy, 
  Share2, 
  ExternalLink, 
  Store as StoreIcon, 
  ArrowRight,
  MessageCircle,
  FileSpreadsheet,
  Lock,
  Rocket,
  Eye,
  PackagePlus,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';

interface StoreShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  storeName: string;
  storeSlug: string;
  locationStr?: string;
  isTrial?: boolean;
  isLaunched?: boolean;
  isLaunchingNow?: boolean;
  onLaunchNow?: () => Promise<void> | void;
  onGoToDashboard?: () => void;
  onImportCatalog?: () => void;
  onGoToProducts?: () => void;
}

export default function StoreShareModal({
  isOpen,
  onClose,
  storeName,
  storeSlug,
  locationStr,
  isTrial,
  isLaunched = true,
  isLaunchingNow = false,
  onLaunchNow,
  onGoToDashboard,
  onImportCatalog,
  onGoToProducts,
}: StoreShareModalProps) {
  const [copied, setCopied] = useState(false);

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://pati.cu';
  const officialShareUrl = `${currentOrigin}/store/${storeSlug}`;
  const localPreviewUrl = `/store/${storeSlug}`;

  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(officialShareUrl);
      } else {
        const input = document.createElement('input');
        input.value = officialShareUrl;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopied(true);
      toast.success(
        isLaunched
          ? '¡Enlace de tu tienda copiado con éxito al portapapeles!'
          : 'Enlace de vista previa copiado (solo visible para ti hasta lanzarla).'
      );
      setTimeout(() => setCopied(false), 3000);
    } catch {
      toast.error('No se pudo copiar el enlace automáticamente');
    }
  };

  const handleShareWhatsApp = () => {
    const message = `¡Hola! Te invito a visitar nuestra tienda oficial *${storeName}* en PaTí 🇨🇺.\n\nRevisa nuestro catálogo con precios actualizados y haz tu pedido directo aquí:\n${officialShareUrl}`;
    const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`;
    window.open(whatsappUrl, '_blank');
  };

  const handleShareFacebook = () => {
    const fbUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(officialShareUrl)}`;
    window.open(fbUrl, '_blank', 'width=600,height=500');
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open: boolean) => { if (!open) onClose(); }}>
      <DialogContent className="w-[95vw] sm:max-w-lg max-h-[90dvh] overflow-y-auto overflow-x-hidden p-0 rounded-3xl border border-emerald-500/30 bg-card shadow-2xl mx-auto">
        {/* Header Decorativo */}
        <div
          className={
            isLaunched
              ? "bg-gradient-to-br from-emerald-600 via-teal-700 to-slate-900 text-white p-5 sm:p-7 text-center relative overflow-hidden w-full"
              : "bg-gradient-to-br from-amber-600 via-slate-800 to-slate-950 text-white p-5 sm:p-7 text-center relative overflow-hidden w-full"
          }
        >
          <div className="absolute top-0 right-0 translate-x-8 -translate-y-8 w-36 h-36 bg-white/10 rounded-full blur-2xl pointer-events-none" />
          
          <div className="inline-flex items-center justify-center h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 mb-3 shadow-xl p-1.5 overflow-hidden aspect-square shrink-0">
            <img 
              src="/icon.svg" 
              alt="PaTí Logo" 
              className="w-full h-full max-w-full max-h-full object-contain rounded-xl select-none drop-shadow-md"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = '/logo.svg';
              }}
            />
          </div>

          <div className="flex items-center justify-center gap-2 mb-2 flex-wrap">
            <Badge className="bg-amber-400 text-slate-950 font-black text-[10px] uppercase tracking-widest px-2.5 py-0.5 shadow-sm">
              {!isLaunched
                ? 'En Preparación · Privada'
                : isTrial
                ? 'Tienda de Prueba Activa'
                : 'Tienda Oficial Activa'}
            </Badge>
            {locationStr && (
              <Badge variant="outline" className="text-white border-white/30 font-bold text-[10px]">
                📍 {locationStr}
              </Badge>
            )}
          </div>

          <DialogTitle className="text-lg sm:text-2xl font-black uppercase tracking-tight text-white leading-snug break-words px-2">
            {isLaunched
              ? `¡Tu Tienda "${storeName}" está Lista!`
              : `¡Espacio "${storeName}" Creado!`}
          </DialogTitle>
          <DialogDescription className="text-emerald-100/90 font-medium text-xs mt-2 max-w-sm mx-auto leading-relaxed">
            {isLaunched
              ? 'La plataforma ha generado automáticamente tu enlace exclusivo para que lo compartas con tus clientes por WhatsApp y redes sociales.'
              : 'Tu tienda se creó en modo preparación: todavía no aparece al público. Carga tus productos, ajusta entregas y precios, y decide tú cuándo lanzarla al mercado.'}
          </DialogDescription>
        </div>

        {/* Contenido Principal */}
        <div className="p-4 sm:p-6 space-y-5 w-full min-w-0">
          {/* Caja del Enlace */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-black uppercase tracking-[0.15em] text-muted-foreground flex items-center justify-between gap-2">
              <span>{isLaunched ? 'Enlace Oficial para Clientes' : 'Enlace Reservado (Solo Vista Previa Admin)'}</span>
              {isLaunched ? (
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">✓ Listo para usar</span>
              ) : (
                <span className="text-amber-600 dark:text-amber-400 font-bold inline-flex items-center gap-1">
                  <Lock className="h-3 w-3" /> Aún privada
                </span>
              )}
            </label>
            
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-2 bg-slate-100 dark:bg-slate-900/80 rounded-2xl border border-slate-200 dark:border-slate-800 w-full min-w-0">
              <div className="flex-1 min-w-0 px-3 py-2 text-xs font-mono font-bold text-slate-800 dark:text-slate-200 truncate select-all bg-white dark:bg-slate-950 rounded-xl border border-border/40">
                {officialShareUrl}
              </div>
              <Button
                onClick={handleCopyLink}
                className={`rounded-xl h-10 px-4 font-black uppercase text-xs tracking-wider gap-1.5 shrink-0 transition-all ${
                  copied 
                    ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30' 
                    : 'bg-primary hover:bg-primary/90 text-white'
                }`}
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4" />
                    <span>¡Copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    <span>Copiar</span>
                  </>
                )}
              </Button>
            </div>
          </div>

          {isLaunched ? (
            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-[0.15em] text-muted-foreground">
                Compartir al Instante
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <Button
                  onClick={handleShareWhatsApp}
                  className="h-11 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-slate-950 font-black text-xs uppercase tracking-wider gap-2 shadow-sm w-full"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" />
                  <span className="truncate">Enviar por WhatsApp</span>
                </Button>
                <Button
                  onClick={handleShareFacebook}
                  className="h-11 rounded-xl bg-[#1877F2] hover:bg-[#166fe5] text-white font-black text-xs uppercase tracking-wider gap-2 shadow-sm w-full"
                >
                  <Share2 className="h-4 w-4 shrink-0" />
                  <span className="truncate">Publicar en Facebook</span>
                </Button>
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-border space-y-2.5">
              <p className="text-xs font-black text-foreground flex items-center gap-1.5">
                <PackagePlus className="h-4 w-4 text-emerald-600 shrink-0" />
                Siguiente paso: Prepara tu catálogo y configuraciones
              </p>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Mientras estés en preparación, puedes crear productos, configurar entregas y precios, y revisar la vista previa. Cuando quieras salir al público, pulsa <strong>"Lanzar al Mercado"</strong> en tu panel.
              </p>
              <div className="flex flex-wrap gap-2">
                {onGoToProducts && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      onGoToProducts();
                      onClose();
                    }}
                    className="h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] gap-1.5"
                  >
                    <PackagePlus className="h-3.5 w-3.5" />
                    <span>Crear Productos</span>
                  </Button>
                )}
                {onLaunchNow && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isLaunchingNow}
                    onClick={onLaunchNow}
                    className="h-9 rounded-xl border-emerald-500/40 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] gap-1.5"
                  >
                    {isLaunchingNow ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Lanzando...</span>
                      </>
                    ) : (
                      <>
                        <Rocket className="h-3.5 w-3.5" />
                        <span>Lanzar al Mercado Ahora</span>
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>
          )}

          {onImportCatalog && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-xs font-black text-foreground">
                  ¿Ya tienes tus productos en WhatsApp o Excel?
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Impórtalos de golpe desde listas de WhatsApp, .xlsx, .xls, .csv o JSON.
                </p>
              </div>
              <Button
                type="button"
                onClick={() => {
                  onImportCatalog();
                  onClose();
                }}
                className="h-9 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-[11px] uppercase tracking-wider gap-1.5 shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Importar Catálogo</span>
              </Button>
            </div>
          )}

          {/* Acciones de Navegación */}
          <div className="pt-3 border-t border-border/60 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <Link 
              to={localPreviewUrl} 
              onClick={onClose}
              className="w-full sm:flex-1 min-w-0"
            >
              <Button
                variant="outline"
                className="w-full h-11 rounded-xl border-2 border-border font-black text-xs uppercase tracking-wider gap-2"
              >
                {isLaunched ? (
                  <StoreIcon className="h-4 w-4 text-primary shrink-0" />
                ) : (
                  <Eye className="h-4 w-4 text-amber-500 shrink-0" />
                )}
                <span className="truncate">{isLaunched ? 'Ver Catálogo en Vivo' : 'Vista Previa Tienda'}</span>
                <ExternalLink className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              </Button>
            </Link>

            <Button
              onClick={() => {
                if (onGoToDashboard) onGoToDashboard();
                onClose();
              }}
              className="w-full sm:flex-1 h-11 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 font-black text-xs uppercase tracking-wider px-4 shadow-lg gap-2"
            >
              <span className="truncate">{isLaunched ? 'Administrar Tienda' : 'Ir al Panel y Configurar'}</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}