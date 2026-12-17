import React, { useState, useRef, useEffect } from 'react';
import { 
  Sparkles, 
  Download, 
  Smartphone, 
  HelpCircle, 
  Compass, 
  User, 
  ChevronDown, 
  Share2,
  PackageSearch,
  LayoutDashboard,
  Sun,
  Moon,
  Bot
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '../lib/utils';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useTheme } from '../context/ThemeContext';
import { toast } from 'sonner';

interface StoreHeaderOptionsMenuProps {
  storeName?: string;
  onPrecacheOffline: () => void;
  onOpenWalkthrough?: () => void;
  onOpenTour?: () => void;
  onOpenProfile?: () => void;
  onOpenAgentMode?: () => void;
  adminUrl?: string;
  showThemeToggle?: boolean;
  className?: string;
}

export default function StoreHeaderOptionsMenu({
  storeName = 'esta tienda',
  onPrecacheOffline,
  onOpenWalkthrough,
  onOpenTour,
  onOpenProfile,
  onOpenAgentMode,
  adminUrl,
  showThemeToggle = false,
  className = ''
}: StoreHeaderOptionsMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { isInstalled, triggerInstall, hasNativePrompt } = usePWAInstall();
  const { theme, toggleTheme } = useTheme();

  // Close when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const handleInstallApp = async () => {
    setIsOpen(false);
    if (hasNativePrompt) {
      const res = await triggerInstall();
      if (res === 'accepted') {
        toast.success('¡Instalación de la app iniciada!');
        return;
      }
    }
    // Si no hay prompt nativo, disparar el walkthrough o modal PWA
    if (onOpenWalkthrough) {
      onOpenWalkthrough();
    } else {
      toast.info('Para instalar en tu móvil: abre el menú del navegador y selecciona "Agregar a la pantalla principal".', {
        icon: '📱'
      });
    }
  };

  const handleDownload = () => {
    setIsOpen(false);
    onPrecacheOffline();
  };

  const handleShare = async () => {
    setIsOpen(false);
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Catálogo de ${storeName} en PaTí`,
          text: `Mira los productos y precios de ${storeName} en PaTí. Pedidos directos por WhatsApp.`,
          url: window.location.href
        });
        toast.success('¡Enlace compartido!');
      } catch {
        // User cancelled share
      }
    } else {
      try {
        await navigator.clipboard.writeText(window.location.href);
        toast.success('¡Enlace de la tienda copiado al portapapeles!');
      } catch {
        toast.info('Copia la URL de tu navegador para compartir la tienda.');
      }
    }
  };

  return (
    <div className={cn("relative inline-block text-left", className)} ref={menuRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          "h-9 sm:h-10 px-2.5 sm:px-3 rounded-2xl border transition-all active:scale-95 flex items-center gap-1.5 text-xs font-bold shadow-xs select-none",
          isOpen 
            ? "bg-primary text-primary-foreground border-primary shadow-sm" 
            : "bg-muted/70 hover:bg-muted text-foreground border-border/80"
        )}
        title="Opciones, guías y herramientas de la tienda"
        aria-expanded={isOpen}
      >
        <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
        <span className="hidden lg:inline">Opciones</span>
        <ChevronDown className={cn("w-3 h-3 opacity-70 transition-transform duration-200", isOpen && "rotate-180")} />
      </button>

      {isOpen && (
        <div 
          className="absolute right-0 mt-2 w-64 sm:w-72 rounded-2xl bg-card border border-border shadow-2xl py-2 z-50 animate-in fade-in zoom-in-95 duration-150 origin-top-right focus:outline-none"
          role="menu"
        >
          <div className="px-3.5 py-1.5 border-b border-border/60 mb-1">
            <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
              Herramientas y Ayuda
            </p>
            <p className="text-xs font-bold text-foreground truncate mt-0.5">
              {storeName}
            </p>
          </div>

          {/* 1. Instalar App Móvil */}
          <button
            type="button"
            onClick={handleInstallApp}
            className="w-full text-left px-3.5 py-2 hover:bg-muted/80 flex items-center gap-3 text-xs font-semibold text-foreground transition-colors"
            role="menuitem"
          >
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="font-bold">Instalar App Móvil</span>
                {isInstalled && (
                  <span className="text-[9px] font-black text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-1.5 py-0.2 rounded-md">
                    Activa
                  </span>
                )}
              </div>
              <p className="text-[10px] text-muted-foreground truncate">Acceso rápido sin gastar megas</p>
            </div>
          </button>

          {/* 2. Descargar Catálogo Offline */}
          <button
            type="button"
            onClick={handleDownload}
            className="w-full text-left px-3.5 py-2 hover:bg-muted/80 flex items-center gap-3 text-xs font-semibold text-foreground transition-colors"
            role="menuitem"
          >
            <div className="w-8 h-8 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Download className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="font-bold">Descargar Catálogo</span>
              <p className="text-[10px] text-muted-foreground truncate">Navega y pide 100% sin internet</p>
            </div>
          </button>

          {/* 3. Guía Rápida */}
          {onOpenTour && (
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onOpenTour();
              }}
              className="w-full text-left px-3.5 py-2 hover:bg-muted/80 flex items-center gap-3 text-xs font-semibold text-foreground transition-colors"
              role="menuitem"
            >
              <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Compass className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="font-bold">Guía Rápida del Catálogo</span>
                <p className="text-[10px] text-muted-foreground truncate">Paso a paso de cómo ordenar</p>
              </div>
            </button>
          )}

          {/* 4. ¿Cómo Comprar? */}
          {onOpenWalkthrough && (
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onOpenWalkthrough();
              }}
              className="w-full text-left px-3.5 py-2 hover:bg-muted/80 flex items-center gap-3 text-xs font-semibold text-foreground transition-colors"
              role="menuitem"
            >
              <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <HelpCircle className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="font-bold">¿Cómo Comprar en PaTí?</span>
                <p className="text-[10px] text-muted-foreground truncate">Precios por mayor y envíos</p>
              </div>
            </button>
          )}

          {/* 5. Seguir Pedido */}
          <Link
            to="/seguir-pedido"
            onClick={() => setIsOpen(false)}
            className="w-full text-left px-3.5 py-2 hover:bg-muted/80 flex items-center gap-3 text-xs font-semibold text-foreground transition-colors"
            role="menuitem"
          >
            <div className="w-8 h-8 rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
              <PackageSearch className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="font-bold">Seguir mi Pedido</span>
              <p className="text-[10px] text-muted-foreground truncate">Consulta el estado en tiempo real</p>
            </div>
          </Link>

          {/* 6. Compartir Tienda */}
          <button
            type="button"
            onClick={handleShare}
            className="w-full text-left px-3.5 py-2 hover:bg-muted/80 flex items-center gap-3 text-xs font-semibold text-foreground transition-colors"
            role="menuitem"
          >
            <div className="w-8 h-8 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Share2 className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="font-bold">Compartir Tienda</span>
              <p className="text-[10px] text-muted-foreground truncate">Enviar enlace a WhatsApp o amigos</p>
            </div>
          </button>

          {/* 6B. Modo Agente IA (JSON-LD / Markdown / WebMCP) */}
          {onOpenAgentMode && (
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onOpenAgentMode();
              }}
              className="w-full text-left px-3.5 py-2 hover:bg-muted/80 flex items-center gap-3 text-xs font-semibold text-foreground transition-colors"
              role="menuitem"
            >
              <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="font-bold">Vista IA / Feed Agentes</span>
                <p className="text-[10px] text-muted-foreground truncate">Markdown, JSON-LD y WebMCP</p>
              </div>
            </button>
          )}

          {/* 7. Administrar tienda (accesible desde móvil sin saturar cabecera) */}
          {adminUrl && (
            <div className="border-t border-border/60 mt-1 pt-1 lg:hidden">
              <Link
                to={adminUrl}
                onClick={() => setIsOpen(false)}
                className="w-full text-left px-3.5 py-2 hover:bg-muted/80 flex items-center gap-3 text-xs font-semibold text-foreground transition-colors"
                role="menuitem"
              >
                <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <LayoutDashboard className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="font-bold">Administrar Tienda</span>
                  <p className="text-[10px] text-muted-foreground truncate">Ir al panel de propietario</p>
                </div>
              </Link>
            </div>
          )}

          {/* 8. Cambio de tema claro/oscuro accesible en pantallas pequeñas */}
          {showThemeToggle && (
            <div className="border-t border-border/60 mt-1 pt-1 lg:hidden">
              <button
                type="button"
                onClick={() => {
                  toggleTheme();
                  setIsOpen(false);
                }}
                className="w-full text-left px-3.5 py-2 hover:bg-muted/80 flex items-center gap-3 text-xs font-semibold text-foreground transition-colors"
                role="menuitem"
              >
                <div className="w-8 h-8 rounded-xl bg-slate-500/15 text-foreground flex items-center justify-center shrink-0">
                  {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-indigo-500" />}
                </div>
                <div className="min-w-0 flex-1">
                  <span className="font-bold">
                    {theme === 'dark' ? 'Cambiar a Modo Claro' : 'Cambiar a Modo Oscuro'}
                  </span>
                  <p className="text-[10px] text-muted-foreground truncate">Apariencia visual del catálogo</p>
                </div>
              </button>
            </div>
          )}

          {/* 9. Perfil si procede */}
          {onOpenProfile && (
            <div className="border-t border-border/60 mt-1 pt-1">
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onOpenProfile();
                }}
                className="w-full text-left px-3.5 py-2 hover:bg-muted/80 flex items-center gap-3 text-xs font-semibold text-foreground transition-colors"
                role="menuitem"
              >
                <div className="w-8 h-8 rounded-xl bg-muted text-foreground flex items-center justify-center shrink-0">
                  <User className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="font-bold">Mi Cuenta y Sesión</span>
                  <p className="text-[10px] text-muted-foreground truncate">Acceso de administrador y perfil</p>
                </div>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
