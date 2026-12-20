import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { Store } from '../types';
import { PaTiCartMedallion } from './PlatformLogo';
import { cn } from '../lib/utils';

interface PaTiCartButtonProps {
  variant?: 'header' | 'floating' | 'badge' | 'compact' | 'dock';
  store?: Store | null;
  className?: string;
}

export default function PaTiCartButton({
  variant = 'floating',
  store,
  className = '',
}: PaTiCartButtonProps) {
  const { count, activeStoreId } = useCart();
  const { pathname } = useLocation();
  const effectiveStoreId = store?.id || activeStoreId;
  const cartUrl = effectiveStoreId ? `/cart?storeId=${effectiveStoreId}` : '/cart';
  const [topOffsetPx, setTopOffsetPx] = useState<number | null>(null);

  useEffect(() => {
    if (variant !== 'floating' && variant !== 'dock') return;

    let ro: ResizeObserver | null = null;
    let observedHeader: Element | null = null;
    let observedBanner: Element | null = null;

    const getHeaderElements = () => ({
      headerEl:
        document.getElementById('app-sticky-header') ||
        document.querySelector('header'),
      subBannerEl: document.getElementById('app-subheader-banner'),
    });

    const attachResizeObserver = (headerEl: Element | null, subBannerEl: Element | null) => {
      if (typeof ResizeObserver === 'undefined') return;
      if (headerEl === observedHeader && subBannerEl === observedBanner) return;
      ro?.disconnect();
      ro = new ResizeObserver(measureHeader);
      if (headerEl) ro.observe(headerEl);
      if (subBannerEl) ro.observe(subBannerEl);
      observedHeader = headerEl;
      observedBanner = subBannerEl;
    };

    const measureHeader = () => {
      const { headerEl, subBannerEl } = getHeaderElements();
      attachResizeObserver(headerEl, subBannerEl);
      if (!headerEl) {
        setTopOffsetPx(78);
        return;
      }
      const rect = headerEl.getBoundingClientRect();
      const bannerRect = subBannerEl ? subBannerEl.getBoundingClientRect() : null;
      const bannerBottom = bannerRect && bannerRect.height > 0 ? bannerRect.bottom : 0;
      const safeBottom = Math.max(rect.bottom, bannerBottom, 0);
      setTopOffsetPx(Math.round(safeBottom + 10));
    };

    measureHeader();
    window.addEventListener('resize', measureHeader, { passive: true });
    window.addEventListener('scroll', measureHeader, { passive: true });

    let mo: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(() => {
        const { headerEl, subBannerEl } = getHeaderElements();
        if (headerEl !== observedHeader || subBannerEl !== observedBanner) {
          measureHeader();
        }
      });
      mo.observe(document.body, { childList: true, subtree: true });
    }

    return () => {
      window.removeEventListener('resize', measureHeader);
      window.removeEventListener('scroll', measureHeader);
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [variant, pathname]);

  // FLOATING & PERSISTENT VARIANT (ARRIBA A LA DERECHA, SIEMPRE DEBAJO DE LA LÍNEA DE MENÚ, SOLO LOGO + CANTIDADES, MÁS GRANDE)
  if (variant === 'floating' || variant === 'dock') {
    return (
      <aside aria-label={`Ver pedido (${count} artículos)`}>
        <Link
          to={cartUrl}
          data-tour="global-floating-cart"
          style={topOffsetPx !== null ? { top: `${topOffsetPx}px` } : undefined}
          className={cn(
            "fixed top-[4.5rem] sm:top-[5.75rem] right-3 sm:right-6 z-40 group inline-flex items-center justify-center p-1 rounded-2xl bg-slate-950/90 dark:bg-slate-900/95 backdrop-blur-md border-2 border-amber-400 shadow-2xl shadow-amber-500/35 hover:shadow-amber-500/55 hover:border-amber-300 hover:scale-105 active:scale-95 transition-all duration-300",
            count > 0 && "ring-4 ring-amber-400/25",
            className
          )}
          aria-label={`Ver pedido (${count} artículos)`}
          title={`${count} ${count === 1 ? 'producto' : 'productos'}`}
        >
          <PaTiCartMedallion
            className="w-14 h-14 sm:w-20 sm:h-20 rounded-2xl"
            showBadge={true}
            showZeroBadge={true}
            count={count}
            badgeClassName={cn(
              "font-black shadow-xl border-2 border-slate-950 dark:border-slate-900 text-xs sm:text-sm min-w-[1.75rem] h-7 sm:min-w-[2.1rem] sm:h-8 px-1.5 -top-2.5 -right-2.5",
              count > 0
                ? "bg-amber-400 text-slate-950"
                : "bg-slate-900 text-white dark:bg-slate-800"
            )}
          />
        </Link>
      </aside>
    );
  }

  // Compact / Header fallback (solo logo + cantidad, sin texto)
  return (
    <Link
      to={cartUrl}
      className={cn(
        "group relative inline-flex items-center justify-center p-1 rounded-2xl bg-white/95 dark:bg-slate-900/95 border-2 border-amber-400 hover:border-amber-300 hover:scale-105 active:scale-95 transition-all duration-200 shadow-md shrink-0",
        className
      )}
      aria-label={`Ver pedido (${count} artículos)`}
      title={`${count} ${count === 1 ? 'producto' : 'productos'}`}
    >
      <PaTiCartMedallion
        className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl"
        showBadge={true}
        showZeroBadge={true}
        count={count}
        badgeClassName={cn(
          "font-black shadow-md border-2 border-slate-950 text-[11px] min-w-[1.45rem] h-[1.45rem] px-1 -top-1.5 -right-1.5",
          count > 0 ? "bg-amber-400 text-slate-950" : "bg-slate-900 text-white"
        )}
      />
    </Link>
  );
}
