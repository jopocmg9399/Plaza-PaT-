import React, { useState, useEffect } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { 
  Download, 
  Smartphone, 
  Laptop, 
  Share, 
  PlusSquare, 
  CheckCircle2, 
  Zap, 
  WifiOff, 
  Sparkles,
  MoreVertical,
  Layers,
  ArrowRight,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  RefreshCw,
  HardDrive,
  Eye,
  ShieldCheck,
  ExternalLink,
  ShoppingCart,
  Store,
  Tag,
  Package,
  MessageSquare,
  QrCode,
  CheckCheck,
  Clock,
  ChevronRight,
  TrendingUp,
  Battery,
  Wifi,
  Signal,
  CreditCard
} from 'lucide-react';
import { cn } from '../lib/utils';
import { toast } from 'sonner';
import PlatformLogo, { PaTiEmblem } from './PlatformLogo';

interface PWAInstallButtonProps {
  className?: string;
  variant?: 'header' | 'compact' | 'pill' | 'banner';
  storeName?: string;
  showTextOnMobile?: boolean;
}

export default function PWAInstallButton({
  className,
  variant = 'header',
  storeName,
  showTextOnMobile = false
}: PWAInstallButtonProps) {
  const { 
    isInstalled, 
    isStandalone, 
    isIOS, 
    isAndroid, 
    triggerInstall, 
    hasNativePrompt,
    isFullscreen,
    toggleFullscreen,
    cacheStats,
    fetchCacheStats,
    clearImageCache,
    copyAppShareLink
  } = usePWAInstall();

  const [isOpen, setIsOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'install' | 'preview'>('install');
  const [deviceTab, setDeviceTab] = useState<string>(isIOS ? 'ios' : isAndroid ? 'android' : 'desktop');
  const [copied, setCopied] = useState(false);
  const [isPreloadingImages, setIsPreloadingImages] = useState(false);

  // Estados interactivos para el simulador de teléfono
  const [simulatorView, setSimulatorView] = useState<'catalog' | 'wholesale' | 'whatsapp' | 'offline'>('catalog');
  const [simulatedCartCount, setSimulatedCartCount] = useState<number>(2);
  const [simulatedCategory, setSimulatedCategory] = useState<string>('Todos');

  useEffect(() => {
    if (isOpen) {
      fetchCacheStats();
    }
  }, [isOpen, fetchCacheStats]);

  const handleButtonClick = async () => {
    if (hasNativePrompt) {
      const result = await triggerInstall();
      if (result === 'accepted') {
        toast.success('¡Instalación iniciada con éxito!');
        return;
      }
    }
    // Open the comprehensive interactive modal
    setIsOpen(true);
  };

  const handleInstallNow = async () => {
    if (hasNativePrompt) {
      const result = await triggerInstall();
      if (result === 'accepted') {
        setIsOpen(false);
      }
    } else {
      toast.info('Sigue los 3 pasos en pantalla según tu dispositivo para añadir el icono a tu pantalla de inicio.', {
        icon: '📱'
      });
      setModalTab('install');
    }
  };

  const handleCopyLink = async () => {
    const success = await copyAppShareLink();
    if (success) {
      setCopied(true);
      toast.success('¡Enlace de la aplicación móvil copiado al portapapeles!');
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handlePreloadCatalog = () => {
    setIsPreloadingImages(true);
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      const docImages = Array.from(document.querySelectorAll('img'))
        .map(img => img.src)
        .filter(src => src && !src.startsWith('data:'));
      
      navigator.serviceWorker.controller.postMessage({
        type: 'PRECACHE_URLS',
        urls: docImages
      });

      setTimeout(() => {
        setIsPreloadingImages(false);
        fetchCacheStats();
      toast.success('¡Imágenes y catálogo guardados para ver sin internet!', { icon: '⚡' });
      }, 1200);
    } else {
      setTimeout(() => {
        setIsPreloadingImages(false);
        toast.info('Las imágenes del catálogo se guardan solas para ayudarte a ahorrar datos.');
      }, 800);
    }
  };

  const activeStoreTitle = storeName || 'PaTí Plaza Digital';

  return (
    <>
      {/* HEADER VARIANT */}
      {variant === 'header' && (
        <Button
          onClick={handleButtonClick}
          variant="outline"
          size="sm"
          className={cn(
            "relative rounded-2xl h-10 sm:h-11 px-3 sm:px-4 border-amber-500/30 hover:border-amber-500 bg-amber-500/10 hover:bg-amber-500/20 text-amber-900 dark:text-amber-300 font-bold text-xs transition-all active:scale-95 shadow-sm flex items-center gap-2 group",
            isInstalled && "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20",
            className
          )}
          title={isInstalled ? "PaTí está instalada en tu dispositivo" : "Instalar PaTí / Ver aplicación móvil"}
        >
          {isInstalled ? (
            <>
              <PaTiEmblem size="xs" className="scale-90" />
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span className="hidden sm:inline">App Instalada</span>
              <span className="inline sm:hidden font-black">App</span>
            </>
          ) : (
            <>
              <div className="relative flex items-center justify-center">
                <PaTiEmblem size="xs" className="group-hover:scale-110 transition-transform" />
                <span className="absolute -top-1 -right-1 flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                </span>
              </div>
              <span className={cn("hidden sm:inline font-bold tracking-tight", showTextOnMobile && "inline")}>
                Instalar App
              </span>
              <span className={cn("inline sm:hidden text-[10px] font-black uppercase", showTextOnMobile && "hidden")}>
                App
              </span>
            </>
          )}
        </Button>
      )}

      {/* COMPACT VARIANT */}
      {variant === 'compact' && (
        <Button
          onClick={handleButtonClick}
          variant="outline"
          size="icon"
          className={cn(
            "relative rounded-2xl h-10 w-10 border-amber-500/30 hover:border-amber-500 bg-amber-500/10 hover:bg-amber-500/20 text-amber-900 dark:text-amber-300 transition-all active:scale-95 shadow-sm flex items-center justify-center",
            isInstalled && "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
            className
          )}
          title="Instalar aplicación móvil"
        >
          {isInstalled ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <PaTiEmblem size="xs" className="animate-pulse" />
          )}
        </Button>
      )}

      {/* PILL / HERO VARIANT */}
      {variant === 'pill' && (
        <button
          onClick={handleButtonClick}
          className={cn(
            "w-full sm:w-auto h-11 sm:h-12 px-5 sm:px-6 rounded-2xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2.5 shadow-lg transition-all hover:scale-105 active:scale-95",
            isInstalled
              ? "bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-300 border-2 border-emerald-500/40 shadow-emerald-500/10"
              : "bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white shadow-emerald-600/20 border-2 border-emerald-400/30",
            className
          )}
        >
          <div className="w-5 h-5 rounded-lg overflow-hidden shrink-0 border border-white/40 shadow-sm bg-white flex items-center justify-center p-0.5">
            <img src="/assets/aistudio/logo_PaTi_7fc268d3.png" alt="PaTí" className="w-full h-full object-contain" />
          </div>
          {isInstalled ? (
            <>
              <CheckCircle2 className="h-4 w-4 text-emerald-300" />
              <span>App Móvil Activa</span>
            </>
          ) : (
            <>
              <Download className="h-4 w-4 animate-bounce text-amber-300" />
              <span>Instalar App Móvil Ligera</span>
            </>
          )}
        </button>
      )}

      {/* BANNER VARIANT */}
      {variant === 'banner' && !isInstalled && (
        <div className={cn(
          "bg-gradient-to-r from-amber-500/15 via-primary/10 to-amber-500/15 border border-amber-500/30 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm",
          className
        )}>
          <div className="flex items-center gap-3 text-center sm:text-left min-w-0 flex-1">
            <div className="h-12 w-12 rounded-2xl bg-amber-500/20 flex items-center justify-center shrink-0 border border-amber-500/30">
              <Smartphone className="h-6 w-6 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-black text-slate-900 dark:text-white tracking-tight flex items-center justify-center sm:justify-start flex-wrap gap-2">
                <span>Pon PaTí en tu teléfono</span>
                <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-700 dark:text-amber-300 py-0 shrink-0">Acceso rápido</Badge>
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 break-words">
                Ábrela directo desde tu pantalla, ahorra datos y revisa el catálogo incluso sin internet.
              </p>
            </div>
          </div>
          <Button
            onClick={handleButtonClick}
            className="w-full sm:w-auto rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs uppercase px-5 h-10 shrink-0 shadow-md shadow-amber-600/20"
          >
            <Download className="mr-2 h-4 w-4" /> Instalar Ahora
          </Button>
        </div>
      )}

      {/* INTERACTIVE MOBILE APP INSTALL MODAL */}
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="w-[95vw] max-w-5xl lg:max-w-6xl h-[92dvh] max-h-[92dvh] flex flex-col p-3.5 sm:p-6 lg:p-7 rounded-3xl sm:rounded-[2.5rem] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto">
          {/* Top Header */}
          <DialogHeader className="shrink-0 space-y-2 border-b border-slate-100 dark:border-slate-800/80 pb-3 sm:pb-4 pr-8 min-w-0 text-left">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 min-w-0">
              <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1 w-full">
                <PlatformLogo variant="pwa" size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <DialogTitle className="text-sm sm:text-xl font-black tracking-tight text-slate-900 dark:text-white leading-snug break-words [overflow-wrap:anywhere]">
                      {activeStoreTitle} · App en tu teléfono
                    </DialogTitle>
                    <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 text-[10px] font-bold shrink-0">
                      Acceso directo
                    </Badge>
                  </div>
                  <DialogDescription className="text-xs text-slate-500 dark:text-slate-400 leading-snug mt-0.5 break-words">
                    Guárdala en tu pantalla en segundos, <strong>sin descargar nada de tiendas</strong>, ahorrando datos y haciendo pedidos directo por WhatsApp.
                  </DialogDescription>
                </div>
              </div>

              {/* Status pill */}
              <div className="flex items-center gap-2 self-start sm:self-center shrink-0 flex-wrap">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 whitespace-nowrap">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                  {isStandalone ? 'Abierta como app' : 'Lista para guardar'}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={toggleFullscreen}
                  className="h-8 rounded-xl text-xs font-bold gap-1.5 border-slate-200 dark:border-slate-800 hidden sm:flex"
                  title="Modo pantalla completa"
                >
                  {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  <span>{isFullscreen ? 'Salir' : 'Pantalla completa'}</span>
                </Button>
              </div>
            </div>

            {/* TAB SELECTOR */}
            <div className="mt-2 grid grid-cols-2 gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-2xl border border-slate-200/60 dark:border-slate-800 w-full min-w-0">
              <button
                onClick={() => setModalTab('install')}
                className={cn(
                  "min-w-0 py-2 px-2 sm:px-3 rounded-xl text-[11px] sm:text-xs font-black tracking-tight transition-all flex items-center justify-center gap-1.5",
                  modalTab === 'install'
                    ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm border border-slate-200/40 dark:border-slate-700"
                    : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
                )}
              >
                <Download className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-amber-500 shrink-0" />
                <span className="truncate">Cómo instalar</span>
              </button>
              <button
                onClick={() => setModalTab('preview')}
                className={cn(
                  "min-w-0 py-2 px-2 sm:px-3 rounded-xl text-[11px] sm:text-xs font-black tracking-tight transition-all flex items-center justify-center gap-1.5",
                  modalTab === 'preview'
                    ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm border border-slate-200/40 dark:border-slate-700"
                    : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
                )}
              >
                <Smartphone className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-indigo-500 shrink-0" />
                <span className="truncate">Ver cómo se ve</span>
              </button>
            </div>
          </DialogHeader>

          {/* MAIN MODAL BODY - SCROLLABLE & WELL CONTAINED */}
          <div className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden py-3 sm:py-4 pr-0.5 sm:pr-1 space-y-4 pretty-scrollbar">

            {/* ========================================================================= */}
            {/* TAB: VISTA PREVIA & VENTAJAS                                              */}
            {/* ========================================================================= */}
            {modalTab === 'preview' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start animate-in fade-in duration-200 min-w-0">
                
                {/* COLUMNA IZQUIERDA: VISTA PREVIA DE TELÉFONO */}
                <div className="lg:col-span-5 flex flex-col items-center w-full min-w-0">
                  
                  {/* Selector de Vistas del Teléfono */}
                  <div className="w-full max-w-[340px] mb-2.5 flex items-center justify-between gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase">
                    <button
                      onClick={() => setSimulatorView('catalog')}
                      className={cn(
                        "flex-1 py-1 px-1.5 rounded-xl transition-all text-center",
                        simulatorView === 'catalog'
                          ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-bold"
                          : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
                      )}
                    >
                      Catálogo
                    </button>
                    <button
                      onClick={() => setSimulatorView('wholesale')}
                      className={cn(
                        "flex-1 py-1 px-1.5 rounded-xl transition-all text-center",
                        simulatorView === 'wholesale'
                          ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-bold"
                          : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
                      )}
                    >
                      Escalas
                    </button>
                    <button
                      onClick={() => setSimulatorView('whatsapp')}
                      className={cn(
                        "flex-1 py-1 px-1.5 rounded-xl transition-all text-center",
                        simulatorView === 'whatsapp'
                          ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-bold"
                          : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
                      )}
                    >
                      WhatsApp
                    </button>
                    <button
                      onClick={() => setSimulatorView('offline')}
                      className={cn(
                        "flex-1 py-1 px-1.5 rounded-xl transition-all text-center",
                        simulatorView === 'offline'
                          ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-bold"
                          : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
                      )}
                    >
                      Sin red
                    </button>
                  </div>

                  {/* FRAME DE SMARTPHONE REALISTA */}
                  <div className="w-full max-w-[340px] bg-slate-950 rounded-[2.8rem] p-3 border-4 border-slate-800 shadow-2xl relative ring-1 ring-slate-700/50 flex flex-col h-[520px]">
                    
                    {/* Dynamic Island / Notch */}
                    <div className="w-28 h-4 bg-slate-900 rounded-full mx-auto mb-2 flex items-center justify-between px-3 shrink-0">
                      <div className="h-2 w-2 rounded-full bg-slate-800 ring-1 ring-slate-700" />
                      <div className="h-1.5 w-8 rounded-full bg-slate-950" />
                      <div className="h-1.5 w-1.5 rounded-full bg-emerald-500/70" />
                    </div>

                    {/* Status Bar */}
                    <div className="flex items-center justify-between px-3 pb-2 text-[9px] text-slate-400 font-mono shrink-0">
                      <span>9:41</span>
                      <div className="flex items-center gap-1.5">
                        <Signal className="h-2.5 w-2.5 text-slate-300" />
                        <Wifi className="h-2.5 w-2.5 text-slate-300" />
                        <Battery className="h-3 w-3 text-emerald-400" />
                      </div>
                    </div>

                    {/* PANTALLA DEL TELÉFONO INTERACTIVA */}
                    <div className="bg-slate-900 rounded-[2rem] overflow-hidden border border-slate-800 text-white flex-1 min-h-0 flex flex-col justify-between select-none">
                      
                      {/* Top Bar de la App en el móvil */}
                      <div className="p-3 bg-slate-950/80 backdrop-blur border-b border-slate-800/80 flex items-center justify-between shrink-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="h-7 w-7 rounded-lg overflow-hidden border border-white/20 bg-white flex items-center justify-center p-0.5 shrink-0">
                            <img src="/assets/aistudio/logo_PaTi_7fc268d3.png" alt="PaTí" className="w-full h-full object-contain" />
                          </div>
                          <div className="leading-tight min-w-0">
                            <div className="flex items-center gap-1">
                              <span className="text-[11px] font-black uppercase truncate max-w-[120px] text-white">
                                {activeStoreTitle}
                              </span>
                              <CheckCircle2 className="h-3 w-3 text-amber-400 shrink-0" />
                            </div>
                            <span className="text-[8px] text-emerald-400 font-bold block truncate">● Abierto · Cuba</span>
                          </div>
                        </div>
                        
                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="relative p-1.5 rounded-lg bg-slate-800 text-slate-300">
                            <ShoppingCart className="h-3.5 w-3.5" />
                            {simulatedCartCount > 0 && (
                              <span className="absolute -top-1 -right-1 h-3.5 w-3.5 rounded-full bg-amber-500 text-white font-black text-[8px] flex items-center justify-center animate-pulse">
                                {simulatedCartCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* CONTENIDO INTERACTIVO SEGÚN PESTAÑA - SCROLLABLE DENTRO DE LA PANTALLA */}
                      <div className="p-3 flex-1 min-h-0 flex flex-col gap-2.5 overflow-y-auto pretty-scrollbar">
                        
                        {/* 1. VISTA CATÁLOGO (IMÁGENES DISTINTAS Y REALES DE PRODUCTOS) */}
                        {simulatorView === 'catalog' && (
                          <div className="space-y-2 animate-in fade-in duration-150">
                            {/* Search bar simulation */}
                            <div className="h-7 rounded-xl bg-slate-950 border border-slate-800 px-2.5 flex items-center gap-1.5 text-[9px] text-slate-400">
                              <span className="text-slate-500">🔍</span>
                              <span className="truncate">Buscar arroz, aceite, empaques...</span>
                            </div>

                            {/* Chips de Categorías */}
                            <div className="flex gap-1 overflow-x-auto pb-0.5 pretty-scrollbar-x text-[8px] font-bold">
                              {['Todos', '🔥 Ofertas', '📦 Cajas', '🌾 Granos'].map((cat) => (
                                <button
                                  key={cat}
                                  onClick={() => setSimulatedCategory(cat)}
                                  className={cn(
                                    "px-2 py-0.5 rounded-full shrink-0 transition-colors whitespace-nowrap",
                                    simulatedCategory === cat
                                      ? "bg-amber-500 text-slate-950 font-black"
                                      : "bg-slate-800 text-slate-300"
                                  )}
                                >
                                  {cat}
                                </button>
                              ))}
                            </div>

                            {/* Banner sin conexión */}
                            <div className="p-1.5 rounded-xl bg-indigo-950/60 border border-indigo-800/60 flex items-center justify-between text-[8px] text-indigo-200 gap-1 min-w-0">
                              <span className="flex items-center gap-1 font-bold truncate">
                                <Zap className="h-2.5 w-2.5 text-amber-400 shrink-0" /> Ahorro de datos
                              </span>
                              <span className="text-emerald-400 font-mono shrink-0">Sin red</span>
                            </div>

                            {/* Micro Tarjetas de Producto con IMÁGENES DIFERENTES */}
                            <div className="grid grid-cols-2 gap-2">
                              {/* Producto 1: Arroz Criollo Extra con foto de arroz */}
                              <div className="p-2 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col justify-between">
                                <div className="space-y-1">
                                  <div className="h-14 rounded-lg bg-slate-800 overflow-hidden relative">
                                    <img 
                                      src="https://images.unsplash.com/photo-1586201375761-83865001e31c?w=600&q=80" 
                                      alt="Arroz Criollo Especial" 
                                      className="w-full h-full object-cover" 
                                    />
                                    <span className="absolute top-1 left-1 px-1 py-0.2 rounded bg-amber-500 text-slate-950 text-[7px] font-black uppercase">
                                      -$5.00
                                    </span>
                                  </div>
                                  <div className="text-[9px] font-bold text-white truncate">Arroz Extra 50 lbs</div>
                                  <div className="text-[8px] text-amber-400 font-mono font-bold">$420 CUP</div>
                                  <div className="text-[7px] text-slate-400 truncate">Caja (24 unid)</div>
                                </div>
                                <button 
                                  onClick={() => {
                                    setSimulatedCartCount(c => c + 1);
                                    toast.success('Producto agregado al carrito simulado');
                                  }}
                                  className="mt-1.5 w-full py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[8px] uppercase tracking-wider transition-transform active:scale-95"
                                >
                                  + Añadir
                                </button>
                              </div>

                              {/* Producto 2: Aceite Vegetal con foto de aceite vegetal */}
                              <div className="p-2 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col justify-between">
                                <div className="space-y-1">
                                  <div className="h-14 rounded-lg bg-slate-800 overflow-hidden relative">
                                    <img 
                                      src="https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600&q=80" 
                                      alt="Aceite Vegetal Comestible" 
                                      className="w-full h-full object-cover" 
                                    />
                                    <span className="absolute top-1 left-1 px-1 py-0.2 rounded bg-emerald-500 text-slate-950 text-[7px] font-black uppercase">
                                      Mayorista
                                    </span>
                                  </div>
                                  <div className="text-[9px] font-bold text-white truncate">Aceite Vegetal 1L</div>
                                  <div className="text-[8px] text-emerald-400 font-mono font-bold">$850 CUP</div>
                                  <div className="text-[7px] text-slate-400 truncate">Bulto (12 unid)</div>
                                </div>
                                <button 
                                  onClick={() => {
                                    setSimulatedCartCount(c => c + 1);
                                    toast.success('Producto agregado al carrito simulado');
                                  }}
                                  className="mt-1.5 w-full py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-black text-[8px] uppercase tracking-wider transition-transform active:scale-95"
                                >
                                  + Añadir
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* 2. VISTA ESCALAS MAYORISTAS - ENFOCADA 100% EN AHORRO AL CLIENTE SIN MÁRGENES TÉCNICOS */}
                        {simulatorView === 'wholesale' && (
                          <div className="space-y-2 animate-in fade-in duration-150">
                            <div className="text-[10px] font-black text-amber-400 uppercase tracking-tight flex items-center justify-between">
                              <span>Escalas de Ahorro</span>
                              <Badge className="bg-amber-500/20 text-amber-300 text-[7px] py-0">Precios por Mayor</Badge>
                            </div>
                            <p className="text-[8px] text-slate-300 leading-tight">
                              A mayor cantidad de empaques o cajas compradas, menor es el precio unitario final para que ahorres más en tu compra.
                            </p>
                            
                            <div className="space-y-1.5">
                              <div className="p-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-[8px]">
                                <div>
                                  <span className="font-bold text-white block">Estuche (6 u.)</span>
                                  <span className="text-slate-400">Desde 2 cajas</span>
                                </div>
                                <div className="text-right">
                                  <span className="text-emerald-400 font-bold font-mono">$425 CUP/u</span>
                                  <span className="text-[7px] text-slate-400 block">Precio preferencial</span>
                                </div>
                              </div>

                              <div className="p-2 rounded-xl bg-slate-950 border border-amber-500/30 flex items-center justify-between text-[8px]">
                                <div>
                                  <span className="font-bold text-amber-300 block">Caja (24 u.)</span>
                                  <span className="text-slate-400">Desde 5 cajas</span>
                                </div>
                                <div className="text-right">
                                  <span className="text-amber-400 font-bold font-mono">$420 CUP/u</span>
                                  <span className="text-[7px] text-emerald-400 block">-$5.00 Ahorro por unid</span>
                                </div>
                              </div>

                              <div className="p-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-[8px]">
                                <div>
                                  <span className="font-bold text-white block">Pallet (48 u.)</span>
                                  <span className="text-slate-400">Desde 10 cajas</span>
                                </div>
                                <div className="text-right">
                                  <span className="text-emerald-400 font-bold font-mono">$415 CUP/u</span>
                                  <span className="text-[7px] text-amber-400 block">-$10.00 Ahorro por unid</span>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* 3. VISTA WHATSAPP */}
                        {simulatorView === 'whatsapp' && (
                          <div className="space-y-2 animate-in fade-in duration-150">
                            <div className="p-2 rounded-xl bg-emerald-950/40 border border-emerald-800/40 text-[9px] text-emerald-300 flex items-center gap-1.5">
                              <MessageSquare className="h-3 w-3 text-emerald-400 shrink-0" />
                              <span className="font-bold truncate">Pedido 1-Clic a WhatsApp</span>
                            </div>
                            
                            <div className="p-2.5 rounded-xl bg-emerald-950/20 border border-emerald-900/40 text-[8px] text-slate-200 font-mono space-y-1">
                              <div className="text-emerald-400 font-bold truncate">👋 ¡Nuevo Pedido PaTí!</div>
                              <div className="truncate">📍 Entrega: Calle 23, Vedado</div>
                              <div className="truncate">🛒 1x Caja Arroz 50 lbs ($10,080 CUP)</div>
                              <div className="truncate">🛒 2x Bulto Aceite 1L ($20,400 CUP)</div>
                              <div className="border-t border-emerald-800/40 pt-1 text-amber-400 font-bold truncate">
                                💰 Total: $30,480 CUP
                              </div>
                              <div className="text-slate-400 truncate">💳 Pago: Transfermóvil al recibir</div>
                            </div>

                            <button 
                              onClick={() => toast.success('Simulación: Pedido enviado a WhatsApp')}
                              className="w-full py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[9px] flex items-center justify-center gap-1 shadow-sm"
                            >
                              <ExternalLink className="h-2.5 w-2.5" /> Enviar Pedido a WhatsApp
                            </button>
                          </div>
                        )}

                        {/* 4. VISTA OFFLINE */}
                        {simulatorView === 'offline' && (
                          <div className="space-y-2 animate-in fade-in duration-150">
                            <div className="p-2 rounded-xl bg-indigo-950/40 border border-indigo-800/40 text-[9px] text-indigo-300 flex items-center gap-1.5">
                              <WifiOff className="h-3 w-3 text-indigo-400 shrink-0" />
                              <span className="font-bold">Navegación Sin Saldo ETECSA</span>
                            </div>
                            <div className="p-2 rounded-xl bg-slate-950 border border-slate-800 text-[8px] text-slate-300 space-y-1.5">
                              <div className="flex items-center justify-between">
                                <span>Fotos en Teléfono:</span>
                                <span className="font-mono text-emerald-400 font-bold">Guardadas</span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span>Catálogo Completo:</span>
                                <span className="font-mono text-emerald-400 font-bold">Sincronizado</span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span>Gasto de Megas:</span>
                                <span className="font-mono text-amber-400 font-bold">0.00 MB</span>
                              </div>
                            </div>
                            <div className="text-[7.5px] text-slate-400 leading-tight">
                              Los clientes pueden abrir tu tienda en la guagua o durante cortes de datos sin que la pantalla se quede en blanco.
                            </div>
                          </div>
                        )}

                      </div>

                      {/* Bottom Navigation Bar del móvil */}
                      <div className="p-2 bg-slate-950 border-t border-slate-800 flex items-center justify-around text-[7px] text-slate-400 font-bold shrink-0">
                        <button onClick={() => setSimulatorView('catalog')} className={cn("flex flex-col items-center gap-0.5", simulatorView === 'catalog' && "text-amber-400")}>
                          <Store className="h-3 w-3" /> Inicio
                        </button>
                        <button onClick={() => setSimulatorView('wholesale')} className={cn("flex flex-col items-center gap-0.5", simulatorView === 'wholesale' && "text-amber-400")}>
                          <Package className="h-3 w-3" /> Escalas
                        </button>
                        <button onClick={() => setSimulatorView('whatsapp')} className={cn("flex flex-col items-center gap-0.5", simulatorView === 'whatsapp' && "text-amber-400")}>
                          <MessageSquare className="h-3 w-3" /> Pedidos
                        </button>
                        <button onClick={() => setSimulatorView('offline')} className={cn("flex flex-col items-center gap-0.5", simulatorView === 'offline' && "text-amber-400")}>
                          <Zap className="h-3 w-3" /> Sin red
                        </button>
                      </div>

                    </div>

                    {/* Bottom Home Indicator */}
                    <div className="w-20 h-1 bg-slate-700 rounded-full mx-auto mt-2 shrink-0" />
                  </div>
                  
                  <span className="text-[10px] text-slate-400 mt-2 font-medium">
                    Simulador interactivo en tiempo real
                  </span>
                </div>

                {/* COLUMNA DERECHA: DISTRIBUCIÓN INTEGRAL DE LA INFORMACIÓN (lg:col-span-7) */}
                <div className="lg:col-span-7 space-y-4 min-w-0">
                  
                  {/* Encabezado y Valor Estratégico */}
                  <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-500/10 via-primary/5 to-indigo-500/10 border border-amber-500/20 space-y-2 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <Sparkles className="h-4 w-4 text-amber-500 shrink-0" />
                      <h4 className="text-sm sm:text-base font-black tracking-tight text-slate-900 dark:text-white break-words">
                        ¿Por qué te conviene guardarla en tu teléfono?
                      </h4>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                      En vez de descargar una aplicación pesada que llena la memoria y pide VPN, guardas la tienda con <strong>1 toque en tu pantalla de inicio</strong> y la usas igual que cualquier otra app.
                    </p>
                  </div>

                  {/* MATRIZ DE 4 VENTAJAS */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                    
                    {/* Pilar 1 */}
                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-1.5 transition-all hover:border-amber-500/40 min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="h-7 w-7 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                          <Zap className="h-4 w-4" />
                        </div>
                        <span className="text-xs font-black text-slate-900 dark:text-white break-words">Abre al instante</span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug break-words">
                        No ocupa espacio en tu memoria ni te hace esperar descargas largas en tiendas de apps.
                      </p>
                    </div>

                    {/* Pilar 2 */}
                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-1.5 transition-all hover:border-indigo-500/40 min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="h-7 w-7 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                          <WifiOff className="h-4 w-4" />
                        </div>
                        <span className="text-xs font-black text-slate-900 dark:text-white break-words">Funciona sin internet</span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug break-words">
                        Las fotos y precios se guardan en tu teléfono para que puedas ver el catálogo cuando quieras sin gastar saldo.
                      </p>
                    </div>

                    {/* Pilar 3 */}
                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-1.5 transition-all hover:border-emerald-500/40 min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="h-7 w-7 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                          <Package className="h-4 w-4" />
                        </div>
                        <span className="text-xs font-black text-slate-900 dark:text-white break-words">Ahorro por volumen</span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug break-words">
                        Compra por unidad o en cajas completas con descuentos automáticos según la cantidad.
                      </p>
                    </div>

                    {/* Pilar 4 */}
                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-1.5 transition-all hover:border-teal-500/40 min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="h-7 w-7 rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                          <CreditCard className="h-4 w-4" />
                        </div>
                        <span className="text-xs font-black text-slate-900 dark:text-white break-words">WhatsApp + Transfermóvil</span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug break-words">
                        Envía tu pedido listo con el total en CUP o MLC y coordina el pago fácil por Transfermóvil o EnZona.
                      </p>
                    </div>

                  </div>

                  {/* COMPARATIVA SIMPLE */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-2 overflow-hidden min-w-0">
                    <span className="text-[11px] font-black tracking-tight text-slate-700 dark:text-slate-300 block break-words">
                      ¿Cuál es la diferencia frente a descargar una app?
                    </span>
                    
                    <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-[10px] text-center font-bold min-w-0">
                      <div className="p-2 rounded-xl bg-white dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 text-slate-500 min-w-0 break-words leading-tight flex items-center justify-center">
                        Ventaja
                      </div>
                      <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 min-w-0 break-words leading-tight flex items-center justify-center">
                        ✨ PaTí Ligera
                      </div>
                      <div className="p-2 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 min-w-0 break-words leading-tight flex items-center justify-center">
                        App común
                      </div>

                      {/* Fila 1 */}
                      <div className="p-1.5 rounded-lg bg-white/40 dark:bg-slate-800/40 text-slate-600 dark:text-slate-400 text-left font-medium min-w-0 break-words leading-tight">
                        Espacio
                      </div>
                      <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-mono min-w-0 break-words leading-tight">
                        &lt; 1 MB
                      </div>
                      <div className="p-1.5 rounded-lg bg-rose-500/5 text-rose-600 dark:text-rose-400 font-mono min-w-0 break-words leading-tight">
                        60 - 120 MB
                      </div>

                      {/* Fila 2 */}
                      <div className="p-1.5 rounded-lg bg-white/40 dark:bg-slate-800/40 text-slate-600 dark:text-slate-400 text-left font-medium min-w-0 break-words leading-tight">
                        Instalación
                      </div>
                      <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 min-w-0 break-words leading-tight">
                        1 toque directo
                      </div>
                      <div className="p-1.5 rounded-lg bg-rose-500/5 text-rose-600 dark:text-rose-400 min-w-0 break-words leading-tight">
                        Tienda + VPN
                      </div>

                      {/* Fila 3 */}
                      <div className="p-1.5 rounded-lg bg-white/40 dark:bg-slate-800/40 text-slate-600 dark:text-slate-400 text-left font-medium min-w-0 break-words leading-tight">
                        Sin saldo
                      </div>
                      <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 min-w-0 break-words leading-tight">
                        Ves el catálogo
                      </div>
                      <div className="p-1.5 rounded-lg bg-rose-500/5 text-rose-600 dark:text-rose-400 min-w-0 break-words leading-tight">
                        No abre
                      </div>
                    </div>
                  </div>

                  {/* BARRA DE ACCIONES PRINCIPALES */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 min-w-0">
                    <Button
                      onClick={handleInstallNow}
                      className="h-11 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs tracking-tight shadow-lg shadow-amber-600/30 flex items-center justify-center gap-2 transition-transform active:scale-95 min-w-0"
                    >
                      <Download className="h-4 w-4 shrink-0" />
                      <span className="truncate">{isInstalled ? 'App ya guardada' : 'Guardar en mi teléfono'}</span>
                    </Button>
                    
                    <Button
                      onClick={handleCopyLink}
                      variant="outline"
                      className="h-11 rounded-2xl border-slate-200 dark:border-slate-800 text-xs font-bold gap-2 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 min-w-0"
                    >
                      {copied ? <Check className="h-4 w-4 text-emerald-500 shrink-0" /> : <Copy className="h-4 w-4 text-slate-500 shrink-0" />}
                      <span className="truncate">{copied ? '¡Enlace copiado!' : 'Copiar enlace'}</span>
                    </Button>
                  </div>

                </div>

              </div>
            )}

            {/* ========================================================================= */}
            {/* TAB: GUÍA DE INSTALACIÓN RÁPIDA (FILLS FULL WIDTH IN 2 COLUMNS) */}
            {/* ========================================================================= */}
            {modalTab === 'install' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start animate-in fade-in duration-200 min-w-0">
                
                {/* Columna Izquierda: Guía paso a paso por dispositivo */}
                <div className="lg:col-span-7 space-y-4 min-w-0 w-full">
                  <div className="flex items-start justify-between gap-2 flex-wrap min-w-0">
                    <div className="min-w-0 flex-1">
                      <h4 className="text-sm font-black tracking-tight text-slate-900 dark:text-white break-words">
                        Cómo guardarla según tu dispositivo
                      </h4>
                      <p className="text-xs text-slate-500 break-words">
                        Sin descargar nada de Google Play ni App Store. Añade el ícono a tu pantalla en segundos.
                      </p>
                    </div>
                    {isInstalled && (
                      <Badge className="bg-emerald-500 text-white text-[10px] py-1 px-2.5 shrink-0">
                        ¡Ya guardada!
                      </Badge>
                    )}
                  </div>

                  <Tabs value={deviceTab} onValueChange={setDeviceTab} className="w-full min-w-0">
                    <TabsList className="grid grid-cols-3 bg-slate-100 dark:bg-slate-900 p-1 rounded-2xl h-10 w-full min-w-0">
                      <TabsTrigger value="android" className="min-w-0 px-1.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-bold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-800 truncate">
                        <Smartphone className="h-3.5 w-3.5 mr-1 text-emerald-500 shrink-0" /> Android
                      </TabsTrigger>
                      <TabsTrigger value="ios" className="min-w-0 px-1.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-bold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-800 truncate">
                        <Smartphone className="h-3.5 w-3.5 mr-1 text-blue-500 shrink-0" /> <span className="sm:hidden">iPhone</span><span className="hidden sm:inline">iPhone / iPad</span>
                      </TabsTrigger>
                      <TabsTrigger value="desktop" className="min-w-0 px-1.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-bold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-800 truncate">
                        <Laptop className="h-3.5 w-3.5 mr-1 text-indigo-500 shrink-0" /> <span className="sm:hidden">PC</span><span className="hidden sm:inline">PC / Mac</span>
                      </TabsTrigger>
                    </TabsList>

                    {/* ANDROID STEPS */}
                    <TabsContent value="android" className="pt-3 space-y-2.5">
                      <div className="flex items-start gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 min-w-0">
                        <div className="h-6 w-6 rounded-lg bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-black text-xs shrink-0">1</div>
                        <div className="min-w-0 flex-1 break-words">
                          <strong className="text-slate-900 dark:text-white block mb-0.5">Abre en Google Chrome</strong>
                          Toca el menú de los 3 puntos <MoreVertical className="inline h-3.5 w-3.5 text-slate-500" /> en la esquina superior derecha.
                        </div>
                      </div>
                      
                      <div className="flex items-start gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 min-w-0">
                        <div className="h-6 w-6 rounded-lg bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-black text-xs shrink-0">2</div>
                        <div className="min-w-0 flex-1 break-words">
                          <strong className="text-slate-900 dark:text-white block mb-0.5">Toca "Instalar aplicación"</strong>
                          Si no ves esa opción, busca <span className="font-semibold text-amber-600 dark:text-amber-400">"Añadir a la pantalla principal"</span>.
                        </div>
                      </div>

                      <div className="flex items-start gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 min-w-0">
                        <div className="h-6 w-6 rounded-lg bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-black text-xs shrink-0">3</div>
                        <div className="min-w-0 flex-1 break-words">
                          <strong className="text-slate-900 dark:text-white block mb-0.5">¡Listo! Ya queda en tu pantalla</strong>
                          Verás el ícono junto a tus otras apps y abrirá directo a pantalla completa.
                        </div>
                      </div>
                    </TabsContent>

                    {/* IOS SAFARI STEPS */}
                    <TabsContent value="ios" className="pt-3 space-y-2.5">
                      <div className="flex items-start gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 min-w-0">
                        <div className="h-6 w-6 rounded-lg bg-blue-500/20 text-blue-700 dark:text-blue-300 flex items-center justify-center font-black text-xs shrink-0">1</div>
                        <div className="min-w-0 flex-1 break-words">
                          <strong className="text-slate-900 dark:text-white block mb-0.5">Abre en Safari</strong>
                          Toca el botón <span className="font-semibold text-blue-600 dark:text-blue-400">Compartir</span> (<Share className="inline h-3.5 w-3.5 text-blue-500" /> en la barra inferior).
                        </div>
                      </div>

                      <div className="flex items-start gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 min-w-0">
                        <div className="h-6 w-6 rounded-lg bg-blue-500/20 text-blue-700 dark:text-blue-300 flex items-center justify-center font-black text-xs shrink-0">2</div>
                        <div className="min-w-0 flex-1 break-words">
                          <strong className="text-slate-900 dark:text-white block mb-0.5">Toca "Añadir a pantalla de inicio"</strong>
                          Desliza hacia abajo en el menú y presiona el ícono con el signo más (<PlusSquare className="inline h-3.5 w-3.5 text-slate-500" />).
                        </div>
                      </div>

                      <div className="flex items-start gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 min-w-0">
                        <div className="h-6 w-6 rounded-lg bg-blue-500/20 text-blue-700 dark:text-blue-300 flex items-center justify-center font-black text-xs shrink-0">3</div>
                        <div className="min-w-0 flex-1 break-words">
                          <strong className="text-slate-900 dark:text-white block mb-0.5">Pulsa "Añadir" arriba a la derecha</strong>
                          Tendrás el acceso directo en tu pantalla para entrar en un toque.
                        </div>
                      </div>
                    </TabsContent>

                    {/* DESKTOP STEPS */}
                    <TabsContent value="desktop" className="pt-3 space-y-2.5">
                      <div className="flex items-start gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 min-w-0">
                        <div className="h-6 w-6 rounded-lg bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-black text-xs shrink-0">1</div>
                        <div className="min-w-0 flex-1 break-words">
                          <strong className="text-slate-900 dark:text-white block mb-0.5">Botón en la barra de direcciones</strong>
                          En Chrome, Edge o Brave, haz clic en el ícono <Download className="inline h-3.5 w-3.5 text-indigo-500" /> a la derecha de la dirección web.
                        </div>
                      </div>

                      <div className="flex items-start gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 min-w-0">
                        <div className="h-6 w-6 rounded-lg bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-black text-xs shrink-0">2</div>
                        <div className="min-w-0 flex-1 break-words">
                          <strong className="text-slate-900 dark:text-white block mb-0.5">Confirma para guardarla</strong>
                          Se abrirá en su propia ventana con acceso rápido en tu computadora.
                        </div>
                      </div>
                    </TabsContent>
                  </Tabs>

                  {/* Acciones de Instalación */}
                  <div className="pt-2 min-w-0">
                    {hasNativePrompt && !isInstalled ? (
                      <Button
                        onClick={handleInstallNow}
                        className="w-full h-11 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs tracking-tight shadow-lg shadow-amber-600/30 flex items-center justify-center gap-2"
                      >
                        <Download className="h-4 w-4 shrink-0" />
                        <span className="truncate">Guardar en 1 toque</span>
                      </Button>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <Button
                          onClick={handleCopyLink}
                          variant="outline"
                          className="h-11 rounded-2xl border-slate-200 dark:border-slate-800 text-xs font-bold gap-2 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 min-w-0"
                        >
                          {copied ? <Check className="h-4 w-4 text-emerald-500 shrink-0" /> : <Copy className="h-4 w-4 text-slate-500 shrink-0" />}
                          <span className="truncate">{copied ? '¡Enlace copiado!' : 'Copiar enlace'}</span>
                        </Button>
                        <Button
                          onClick={toggleFullscreen}
                          className="h-11 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-2 shadow-md shadow-indigo-600/20 min-w-0"
                        >
                          {isFullscreen ? <Minimize2 className="h-4 w-4 shrink-0" /> : <Maximize2 className="h-4 w-4 shrink-0" />}
                          <span className="truncate">{isFullscreen ? 'Salir de pantalla' : 'Pantalla completa'}</span>
                        </Button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Columna Derecha: Compartir & Beneficios */}
                <div className="lg:col-span-5 space-y-4 min-w-0 w-full">
                  
                  {/* Tarjeta de Compartir */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-3 min-w-0">
                    <div className="flex items-center gap-2 text-slate-900 dark:text-white font-black text-xs tracking-tight">
                      <QrCode className="h-4 w-4 text-amber-500 shrink-0" />
                      <span>Comparte este enlace</span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed break-words">
                      Envíalo por WhatsApp o Telegram para que tus amigos y clientes abran la tienda y la guarden en su teléfono.
                    </p>

                    <div className="p-2.5 sm:p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 min-w-0">
                      <div className="truncate text-xs font-mono text-slate-600 dark:text-slate-300 min-w-0 flex-1">
                        {typeof window !== 'undefined' ? window.location.origin : 'https://pati.cu'}
                      </div>
                      <Button
                        size="sm"
                        onClick={handleCopyLink}
                        className="rounded-lg h-7 text-[10px] font-bold shrink-0 bg-amber-500 hover:bg-amber-600 text-slate-950"
                      >
                        {copied ? 'Listo' : 'Copiar'}
                      </Button>
                    </div>
                  </div>

                  {/* Checklist en lenguaje natural */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-2.5 min-w-0">
                    <span className="text-xs font-black tracking-tight text-slate-800 dark:text-white block">
                      ¿Qué incluye?
                    </span>
                    
                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white dark:bg-slate-800/80 border border-slate-100 dark:border-slate-700/60 min-w-0">
                        <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium min-w-0 flex-1 leading-tight">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                          <span className="break-words">Abre a pantalla completa</span>
                        </span>
                        <Badge className="bg-emerald-500/10 text-emerald-600 text-[9px] py-0 shrink-0">Listo</Badge>
                      </div>

                      <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white dark:bg-slate-800/80 border border-slate-100 dark:border-slate-700/60 min-w-0">
                        <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium min-w-0 flex-1 leading-tight">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                          <span className="break-words">Catálogo visible sin internet</span>
                        </span>
                        <Badge className="bg-emerald-500/10 text-emerald-600 text-[9px] py-0 shrink-0">Listo</Badge>
                      </div>

                      <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white dark:bg-slate-800/80 border border-slate-100 dark:border-slate-700/60 min-w-0">
                        <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium min-w-0 flex-1 leading-tight">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                          <span className="break-words">Carrito y pedidos guardados</span>
                        </span>
                        <Badge className="bg-emerald-500/10 text-emerald-600 text-[9px] py-0 shrink-0">Seguro</Badge>
                      </div>
                    </div>
                  </div>

                </div>

              </div>
            )}

          </div>

          {/* Footer */}
          <div className="shrink-0 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 text-xs text-slate-500 min-w-0">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span className="font-semibold text-[11px] text-slate-500 dark:text-slate-400 break-words">
                PaTí Plaza Digital · Compra fácil y rápida
              </span>
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsOpen(false)}
              className="h-8 px-4 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white shrink-0"
            >
              Cerrar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

