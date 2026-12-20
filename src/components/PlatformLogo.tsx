import React from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, Smartphone } from 'lucide-react';

// Robust size resolution helper (supports numbers or preset strings)
function resolveSizeStyle(size?: number | string) {
  if (!size) return undefined;
  if (typeof size === 'number') {
    return { width: `${size}px`, height: `${size}px`, maxWidth: `${size}px`, maxHeight: `${size}px` };
  }
  const sizeMap: Record<string, string> = {
    xs: '24px',
    sm: '32px',
    md: '42px',
    lg: '52px',
    xl: '68px',
    '2xl': '84px'
  };
  const resolved = sizeMap[size] || size;
  return { width: resolved, height: resolved, maxWidth: resolved, maxHeight: resolved };
}

export const PATI_OFFICIAL_LOGO_URL = '/assets/aistudio/logo_PaTi_7fc268d3.png';
export const PATI_PLUS_COIN_URL = '/pati_plus_gold_coin_focused.png';

export function PaTiEmblem({ className = "w-7 h-7", size }: { className?: string; size?: number | string }) {
  const sizeStyle = resolveSizeStyle(size);
  return (
    <div 
      className={`inline-flex items-center justify-center rounded-xl bg-white border border-amber-500/40 shadow-sm font-black tracking-tight aspect-square overflow-hidden shrink-0 p-0.5 ${className}`}
      style={sizeStyle}
    >
      <img 
        src={PATI_OFFICIAL_LOGO_URL} 
        alt="Logo Oficial PaTí" 
        className="w-full h-full max-w-full max-h-full object-contain select-none rounded-lg" 
      />
    </div>
  );
}

export function PaTiPlusCoin({ className = "w-7 h-7", size }: { className?: string; size?: number | string }) {
  const sizeStyle = resolveSizeStyle(size);
  return (
    <div 
      className={`relative inline-flex items-center justify-center rounded-full aspect-square overflow-hidden shrink-0 bg-gradient-to-br from-amber-200 via-yellow-300 to-amber-500 ring-2 ring-amber-300/90 shadow-[0_0_16px_rgba(251,191,36,0.55)] p-[1.5px] pati-gold-shine ${className}`}
      style={sizeStyle}
    >
      <img 
        src={PATI_PLUS_COIN_URL} 
        alt="PaTí+ Moneda en Oro Viejo" 
        className="w-full h-full max-w-full max-h-full object-cover rounded-full select-none brightness-110 contrast-105 saturate-115 drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]" 
        onError={(e) => {
          const img = e.currentTarget as HTMLImageElement;
          if (!img.dataset.fallbackTried) {
            img.dataset.fallbackTried = '1';
            img.src = '/pati_plus_gold_coin.png';
          }
        }} 
      />
    </div>
  );
}

export function PaTiCartMedallion({ 
  className = "w-8 h-8", 
  size, 
  showBadge = false, 
  showZeroBadge = false,
  count = 0,
  badgeClassName = ""
}: { 
  className?: string; 
  size?: number | string; 
  showBadge?: boolean; 
  showZeroBadge?: boolean;
  count?: number;
  badgeClassName?: string;
}) {
  const sizeStyle = resolveSizeStyle(size);
  return (
    <div className={`relative inline-flex items-center justify-center shrink-0 aspect-square overflow-visible ${className}`} style={sizeStyle}>
      <div className="w-full h-full rounded-2xl bg-white overflow-hidden flex items-center justify-center p-1 shadow-sm">
        <img
          src={PATI_OFFICIAL_LOGO_URL}
          alt="Carrito PaTí"
          className="w-full h-full max-w-full max-h-full object-contain select-none"
          loading="eager"
        />
      </div>
      {showBadge && (count > 0 || showZeroBadge) && (
        <span className={`absolute -top-2 -right-2 bg-amber-500 text-slate-950 font-black text-xs min-w-[1.5rem] h-[1.5rem] px-1.5 rounded-full flex items-center justify-center shadow-lg border-2 border-background animate-in zoom-in-50 tabular-nums ${badgeClassName}`}>
          {count > 99 ? '99+' : count}
        </span>
      )}
    </div>
  );
}

export function PaTiCartIcon({ className = "w-7 h-7", size }: { className?: string; size?: number | string }) {
  return <PaTiCartMedallion className={className} size={size} />;
}

interface PlatformLogoProps {
  variant?: 'full' | 'sidebar' | 'plus' | 'pwa' | 'compact' | 'default' | 'header';
  size?: 'xs' | 'sm' | 'md' | 'lg' | string;
  to?: string;
  className?: string;
  showSubtitle?: boolean;
}

export default function PlatformLogo({
  variant = 'full',
  size = 'md',
  to = '/plaza',
  className = '',
  showSubtitle = true,
}: PlatformLogoProps) {
  const isPlus = variant === 'plus';
  const isPWA = variant === 'pwa';

  const iconSizes: Record<string, string> = {
    xs: 'w-7 h-7 sm:w-8 sm:h-8 rounded-lg',
    sm: 'w-8 h-8 sm:w-10 sm:h-10 rounded-xl',
    md: 'w-9 h-9 sm:w-11 sm:h-11 rounded-xl',
    lg: 'w-12 h-12 sm:w-14 sm:h-14 rounded-2xl',
  };

  const currentIconSize = iconSizes[size] || 'w-9 h-9 sm:w-11 sm:h-11 rounded-xl';

  // Dedicated mobile app logo presentation (icon-only format badge, no technical text)
  if (isPWA) {
    const pwaContent = (
      <div className={`flex flex-col items-center justify-center text-center select-none shrink-0 ${className}`}>
        <div className="relative group">
          <div className="w-12 h-12 sm:w-16 sm:h-16 aspect-square rounded-2xl bg-white p-1.5 shadow-lg shadow-amber-500/15 flex items-center justify-center border-2 border-amber-500/60">
            <img 
              src={PATI_OFFICIAL_LOGO_URL} 
              alt="Logo Oficial PaTí" 
              className="w-full h-full object-contain select-none rounded-lg"
            />
          </div>
          <span
            className="absolute -bottom-1 -right-1 bg-amber-500 text-slate-950 p-1 rounded-full shadow-md border-2 border-background flex items-center justify-center"
            aria-label="Vista en teléfono"
          >
            <Smartphone className="w-3 h-3" />
          </span>
        </div>
      </div>
    );
    return pwaContent;
  }

  const content = (
    <div className={`inline-flex items-center gap-2 sm:gap-2.5 select-none group shrink-0 whitespace-nowrap ${className}`}>
      <div
        className={`relative flex items-center justify-center ${currentIconSize} aspect-square overflow-hidden ${
          isPlus
            ? 'rounded-full bg-gradient-to-br from-amber-200 via-yellow-300 to-amber-500 ring-2 ring-amber-300/90 shadow-[0_0_20px_rgba(251,191,36,0.55)] p-[2px] pati-gold-shine'
            : 'shadow-md shadow-amber-500/15 rounded-xl border border-amber-500/40 bg-white p-0.5'
        } group-hover:scale-105 transition-transform shrink-0`}
      >
        <img 
          src={isPlus ? PATI_PLUS_COIN_URL : PATI_OFFICIAL_LOGO_URL} 
          alt={isPlus ? "PaTí+ Moneda Oro Viejo" : "Logo Oficial PaTí"} 
          className={`w-full h-full max-w-full max-h-full select-none ${
            isPlus
              ? 'object-cover rounded-full brightness-110 contrast-105 saturate-115'
              : 'object-contain rounded-lg'
          }`}
          onError={(e) => {
            if (isPlus) {
              const img = e.currentTarget as HTMLImageElement;
              if (!img.dataset.fallbackTried) {
                img.dataset.fallbackTried = '1';
                img.src = '/pati_plus_gold_coin.png';
              }
            }
          }}
        />
        {isPlus && (
          <span className="absolute -top-0.5 -right-0.5 bg-amber-300 text-slate-950 rounded-full p-0.5 shadow-md ring-1 ring-white/80">
            <Sparkles className="w-2.5 h-2.5 fill-amber-500" />
          </span>
        )}
      </div>

      <div className="flex flex-col min-w-0 shrink-0">
        <div className="flex items-center gap-1.5 leading-none">
          {isPlus ? (
            <span className="text-[10px] sm:text-xs font-black uppercase tracking-wider px-2 py-0.5 rounded bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 text-slate-950 font-mono shadow-sm shadow-amber-500/35 border border-amber-200/80 whitespace-nowrap">
              PLUS
            </span>
          ) : (
            <span className="text-sm sm:text-lg font-black tracking-tight text-foreground font-sans whitespace-nowrap">
              Plaza Digital
            </span>
          )}
        </div>
        {variant !== 'compact' && showSubtitle && (
          <span className="hidden sm:block text-[9px] sm:text-[10px] font-extrabold tracking-wider text-amber-600 dark:text-amber-300 uppercase mt-0.5 whitespace-nowrap">
            {isPlus ? 'Plataforma para Negocios' : 'Comercio Local • Cuba'}
          </span>
        )}
      </div>
    </div>
  );

  if (to) {
    return (
      <Link to={to} className="inline-flex items-center focus:outline-none shrink-0">
        {content}
      </Link>
    );
  }

  return content;
}

