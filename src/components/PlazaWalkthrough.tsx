import React, { useState, useEffect } from 'react';
import { 
  Store, 
  Search, 
  Scale, 
  ShoppingCart, 
  MessageCircle, 
  X, 
  ChevronRight, 
  ChevronLeft, 
  CheckCircle2, 
  Sparkles, 
  HelpCircle,
  MapPin,
  Truck,
  CreditCard,
  Banknote,
  Boxes,
  ArrowRight
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PaTiCartMedallion } from './PlatformLogo';

interface PlazaWalkthroughProps {
  isOpen?: boolean;
  onClose?: () => void;
  launcherVariant?: 'header' | 'hero' | 'button' | 'none';
  className?: string;
  autoOpenForNewUsers?: boolean;
}

interface StepData {
  step: number;
  title: string;
  subtitle: string;
  description: string;
  tip: string;
  icon: React.ReactNode;
  accentColor: string;
  renderInteractiveVisual: () => React.ReactNode;
}

export default function PlazaWalkthrough({
  isOpen: controlledIsOpen,
  onClose: controlledOnClose,
  launcherVariant = 'header',
  className = '',
  autoOpenForNewUsers = false
}: PlazaWalkthroughProps) {
  const [internalIsOpen, setInternalIsOpen] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);

  const isModalOpen = controlledIsOpen !== undefined ? controlledIsOpen : internalIsOpen;

  const handleOpen = () => {
    setCurrentStep(0);
    if (controlledIsOpen === undefined) {
      setInternalIsOpen(true);
    }
  };

  const handleClose = () => {
    localStorage.setItem('pati_walkthrough_seen', 'true');
    if (controlledOnClose) {
      controlledOnClose();
    } else {
      setInternalIsOpen(false);
    }
  };

  // Auto-lanzamiento en la primera visita (suave y ligero)
  useEffect(() => {
    if (!autoOpenForNewUsers) return;
    const hasSeen = localStorage.getItem('pati_walkthrough_seen');
    if (!hasSeen) {
      const timer = setTimeout(() => {
        handleOpen();
      }, 1400);
      return () => clearTimeout(timer);
    }
  }, [autoOpenForNewUsers]);

  // Manejo de teclado (Escape para cerrar, Flechas para navegar)
  useEffect(() => {
    if (!isModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
      if (e.key === 'ArrowRight') handleNext();
      if (e.key === 'ArrowLeft') handlePrev();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isModalOpen, currentStep]);

  const steps: StepData[] = [
    {
      step: 1,
      title: "Bienvenido a PaTí",
      subtitle: "Tu Plaza Digital en Cuba",
      description: "PaTí reúne tiendas, cafeterías, ferreterías y negocios locales de toda Cuba en un solo lugar. Explora productos, compara precios y compra directo sin contraseñas ni registros engorrosos.",
      tip: "Entras, eliges tus productos y compras directo con el comercio.",
      icon: <Store className="w-6 h-6 text-amber-500" />,
      accentColor: "amber",
      renderInteractiveVisual: () => (
        <div className="bg-slate-900 text-white rounded-2xl p-4 border border-slate-700/80 shadow-md space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-xs font-black tracking-wide text-amber-400">Plaza Digital Activa</span>
            </div>
            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Toda Cuba</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-left">
            <div className="bg-slate-800/80 p-2.5 rounded-xl border border-slate-700">
              <div className="text-[11px] font-black text-amber-300">🏪 Tiendas Locales</div>
              <div className="text-[10px] text-slate-300 mt-0.5">Alimentos, aseo, hogar y más</div>
            </div>
            <div className="bg-slate-800/80 p-2.5 rounded-xl border border-slate-700">
              <div className="text-[11px] font-black text-emerald-300">⚡ Sin Registros</div>
              <div className="text-[10px] text-slate-300 mt-0.5">Compras rápidas y directas</div>
            </div>
          </div>
        </div>
      )
    },
    {
      step: 2,
      title: "Encuentra lo que buscas",
      subtitle: "Buscador y comercios cercanos",
      description: "Escribe lo que necesitas (arroz, aceite, café, herramientas) o selecciona tu provincia y municipio en el selector para ver los negocios que entregan directamente en tu zona.",
      tip: "Filtra por tu localidad para recibir tus pedidos más rápido y con menor costo de flete.",
      icon: <Search className="w-6 h-6 text-blue-500" />,
      accentColor: "blue",
      renderInteractiveVisual: () => (
        <div className="bg-slate-900 text-white rounded-2xl p-4 border border-slate-700/80 shadow-md space-y-3">
          {/* Mini buscador interactivo simulado */}
          <div className="bg-slate-800 p-2 rounded-xl flex items-center gap-2 border border-slate-700">
            <Search className="w-4 h-4 text-blue-400 shrink-0" />
            <span className="text-xs font-semibold text-slate-300">Busca: arroz, café, pollo...</span>
          </div>
          {/* Chips de ubicación */}
          <div className="flex items-center gap-1.5 overflow-x-auto text-[11px]">
            <span className="px-2.5 py-1 rounded-lg bg-blue-600 text-white font-black flex items-center gap-1">
              <MapPin className="w-3 h-3" /> Tu Municipio
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 font-bold border border-slate-700">
              🛵 Entrega a domicilio
            </span>
          </div>
        </div>
      )
    },
    {
      step: 3,
      title: "Compara y ahorra por mayor",
      subtitle: "Precios claros y empaques económicos",
      description: "Consulta precios transparentes en Pesos Cubanos (CUP) o MLC. Muchos comercios ofrecen formatos al por mayor (cajas, paquetes, sacos) para pagar menos por cada unidad.",
      tip: "Comprar por empaque completo te garantiza el mejor precio por unidad.",
      icon: <Scale className="w-6 h-6 text-emerald-500" />,
      accentColor: "emerald",
      renderInteractiveVisual: () => (
        <div className="bg-slate-900 text-white rounded-2xl p-4 border border-slate-700/80 shadow-md space-y-2.5 text-left">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-400">Ejemplo de Ahorro:</div>
          <div className="flex items-center justify-between p-2 rounded-xl bg-slate-800/90 border border-slate-700">
            <div>
              <div className="text-xs font-bold text-white">Por unidad suelta</div>
              <div className="text-[10px] text-slate-400">1 unidad</div>
            </div>
            <span className="text-xs font-black text-amber-400">$350 CUP</span>
          </div>
          <div className="flex items-center justify-between p-2 rounded-xl bg-emerald-950/80 border border-emerald-500/40">
            <div className="flex items-center gap-1.5">
              <Boxes className="w-3.5 h-3.5 text-emerald-400" />
              <div>
                <div className="text-xs font-black text-emerald-300">Caja cerrada (Mayoreo)</div>
                <div className="text-[10px] text-emerald-400/80">A partir de 1 caja</div>
              </div>
            </div>
            <span className="text-xs font-black text-emerald-300">$290 CUP c/u</span>
          </div>
        </div>
      )
    },
    {
      step: 4,
      title: "Tu Carrito PaTí",
      subtitle: "Siempre visible arriba a la derecha",
      description: "Al presionar 'Agregar', tus artículos se guardan en tu Carrito PaTí. Lo encuentras siempre en la esquina superior derecha de la pantalla. Toca el carrito cuando quieras revisar tu orden y flete.",
      tip: "El medallón del carrito siempre muestra tu total acumulado y cantidad de productos.",
      icon: <ShoppingCart className="w-6 h-6 text-amber-500" />,
      accentColor: "amber",
      renderInteractiveVisual: () => (
        <div className="bg-slate-900 text-white rounded-2xl p-4 border border-slate-700/80 shadow-md space-y-3">
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-800 border border-amber-500/40">
            <div className="flex items-center gap-2">
              <PaTiCartMedallion className="w-8 h-8 rounded-lg" count={3} />
              <div className="text-left">
                <div className="text-xs font-black text-white">Carrito PaTí</div>
                <div className="text-[10px] text-amber-400 font-bold">$1,250 CUP • 3 artículos</div>
              </div>
            </div>
            <span className="text-[10px] font-black bg-amber-500 text-slate-950 px-2 py-0.5 rounded-md">
              Arriba a la derecha ↗
            </span>
          </div>
          <p className="text-[11px] text-slate-400 text-left">
            Haz clic en el carrito para ver el desglose antes de enviar tu pedido.
          </p>
        </div>
      )
    },
    {
      step: 5,
      title: "Pide directo por WhatsApp",
      subtitle: "Entrega a tu puerta y pagos cómodos",
      description: "Al tocar 'Enviar Pedido por WhatsApp', tu lista se envía completa y ordenada al comerciante. Coordinan la entrega a domicilio y pagas a tu gusto: Efectivo al recibir, Transfermóvil o EnZona.",
      tip: "¡Sin trámites complicados! Trato directo con personas de confianza en Cuba.",
      icon: <MessageCircle className="w-6 h-6 text-emerald-500" />,
      accentColor: "emerald",
      renderInteractiveVisual: () => (
        <div className="bg-slate-900 text-white rounded-2xl p-4 border border-slate-700/80 shadow-md space-y-3">
          <div className="p-2.5 rounded-xl bg-emerald-600 text-white flex items-center justify-center gap-2 font-black text-xs shadow-md">
            <MessageCircle className="w-4 h-4 fill-white" />
            <span>Enviar Pedido por WhatsApp</span>
          </div>
          <div className="flex items-center justify-around pt-1 text-[10px] font-bold text-slate-300">
            <span className="flex items-center gap-1">
              <Banknote className="w-3.5 h-3.5 text-emerald-400" /> Efectivo
            </span>
            <span className="flex items-center gap-1">
              <CreditCard className="w-3.5 h-3.5 text-blue-400" /> Transfermóvil
            </span>
            <span className="flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-purple-400" /> EnZona
            </span>
          </div>
        </div>
      )
    }
  ];

  const current = steps[currentStep];

  const handleNext = () => {
    if (currentStep < steps.length - 1) {
      setCurrentStep(prev => prev + 1);
    } else {
      handleClose();
    }
  };

  const handlePrev = () => {
    if (currentStep > 0) {
      setCurrentStep(prev => prev - 1);
    }
  };

  return (
    <>
      {/* Botón Lanzador Integrado */}
      {launcherVariant === 'header' && (
        <Button
          variant="ghost"
          size="sm"
          onClick={handleOpen}
          className={`rounded-xl sm:rounded-2xl h-9 sm:h-11 px-2.5 sm:px-3.5 font-black text-[9px] sm:text-[10px] uppercase tracking-wider gap-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-500/30 transition-all active:scale-95 shadow-xs ${className}`}
          title="Ver tutorial de cómo comprar en la Plaza Digital"
        >
          <HelpCircle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
          <span className="hidden sm:inline">¿Cómo comprar?</span>
          <span className="sm:hidden">Guía</span>
        </Button>
      )}

      {launcherVariant === 'hero' && (
        <button
          type="button"
          onClick={handleOpen}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 font-extrabold text-xs border border-amber-500/30 transition-all active:scale-95 ${className}`}
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-500" />
          <span>Aprende a comprar en 1 minuto</span>
        </button>
      )}

      {/* Modal Interactivo Ligero */}
      {isModalOpen && (
        <div 
          className="fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-labelledby="walkthrough-title"
        >
          <div 
            className="bg-card text-card-foreground border-2 border-border/80 rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[92vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header del Tutorial */}
            <div className="p-4 sm:p-5 border-b border-border/70 flex items-center justify-between bg-muted/40 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black shadow-xs shrink-0">
                  {current.icon}
                </div>
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400">
                    Guía de Compra • Paso {current.step} de {steps.length}
                  </span>
                  <h3 id="walkthrough-title" className="text-base sm:text-lg font-black text-foreground tracking-tight leading-tight">
                    {current.title}
                  </h3>
                </div>
              </div>

              <button
                type="button"
                onClick={handleClose}
                className="w-8 h-8 rounded-full bg-muted hover:bg-muted/80 text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
                title="Cerrar tutorial"
                aria-label="Cerrar tutorial"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Barra de Progreso Visual */}
            <div className="w-full bg-muted h-1 shrink-0">
              <div 
                className="bg-amber-500 h-1 transition-all duration-300"
                style={{ width: `${(current.step / steps.length) * 100}%` }}
              />
            </div>

            {/* Contenido Principal */}
            <div className="p-5 sm:p-6 space-y-4 overflow-y-auto">
              <div>
                <span className="text-xs font-bold text-muted-foreground block mb-1">
                  {current.subtitle}
                </span>
                <p className="text-sm sm:text-base leading-relaxed text-foreground/90 font-medium">
                  {current.description}
                </p>
              </div>

              {/* Visualización Interactiva Dinámica */}
              <div className="pt-1">
                {current.renderInteractiveVisual()}
              </div>

              {/* Consejo / Tip Práctico */}
              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                <span className="font-black text-amber-600 dark:text-amber-400 shrink-0">💡 Consejo:</span>
                <span className="font-semibold">{current.tip}</span>
              </div>
            </div>

            {/* Footer con Navegación Clara */}
            <div className="p-4 sm:p-5 border-t border-border/70 bg-muted/30 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
              {/* Indicadores de Puntos Clicables */}
              <div className="flex items-center gap-1.5 order-2 sm:order-1">
                {steps.map((s, idx) => (
                  <button
                    key={s.step}
                    type="button"
                    onClick={() => setCurrentStep(idx)}
                    className={`h-2 rounded-full transition-all ${
                      currentStep === idx 
                        ? 'w-6 bg-amber-500' 
                        : 'w-2 bg-muted-foreground/30 hover:bg-muted-foreground/60'
                    }`}
                    title={`Ir al paso ${s.step}: ${s.title}`}
                    aria-label={`Ir al paso ${s.step}`}
                  />
                ))}
              </div>

              {/* Botones de Acción */}
              <div className="flex items-center gap-2 w-full sm:w-auto justify-end order-1 sm:order-2">
                {currentStep > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handlePrev}
                    className="rounded-xl font-bold text-xs h-10 px-3.5 border-border hover:bg-muted"
                  >
                    <ChevronLeft className="w-4 h-4 mr-1" />
                    <span>Atrás</span>
                  </Button>
                )}

                <Button
                  size="sm"
                  onClick={handleNext}
                  className="rounded-xl font-black text-xs uppercase tracking-wider h-10 px-5 bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-md active:scale-95 transition-all gap-1.5"
                >
                  <span>{currentStep === steps.length - 1 ? '¡Comenzar a Comprar!' : 'Siguiente'}</span>
                  {currentStep === steps.length - 1 ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <ChevronRight className="w-4 h-4" />
                  )}
                </Button>
              </div>
            </div>

            {/* Enlace para saltar sin rodeos */}
            <div className="px-5 pb-3 text-center bg-muted/30">
              <button
                type="button"
                onClick={handleClose}
                className="text-[11px] font-bold text-muted-foreground hover:text-foreground underline transition-colors"
              >
                Saltar tutorial y explorar directamente
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
