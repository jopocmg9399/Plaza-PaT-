import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

const PROGRESS_EVENT_START = 'pati:nav-progress-start';
const PROGRESS_EVENT_DONE = 'pati:nav-progress-done';

/**
 * Triggers the global top navigation progress bar immediately on tap/click
 * or async action start so users on slow/ETECSA connections get instant feedback.
 */
export function startNavigationProgress() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(PROGRESS_EVENT_START));
}

/**
 * Completes and hides the global top navigation progress bar.
 */
export function finishNavigationProgress() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(PROGRESS_EVENT_DONE));
}

export default function NavigationProgressBar() {
  const { pathname, search } = useLocation();
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const activeRef = useRef(false);
  const trickleTimerRef = useRef<number | null>(null);
  const safetyTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const prevRouteRef = useRef(`${pathname}${search}`);

  const clearTimers = () => {
    if (trickleTimerRef.current !== null) {
      window.clearInterval(trickleTimerRef.current);
      trickleTimerRef.current = null;
    }
    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  };

  const begin = () => {
    clearTimers();
    activeRef.current = true;
    setVisible(true);
    setProgress((prev) => (prev > 12 && prev < 90 ? prev : 18));

    trickleTimerRef.current = window.setInterval(() => {
      setProgress((curr) => {
        if (curr >= 88) return curr;
        const step = curr < 45 ? 11 : curr < 70 ? 6 : 2.5;
        return Math.min(88, Number((curr + step).toFixed(1)));
      });
    }, 280);

    // Safety fallback so the bar never hangs indefinitely if navigation is cancelled
    safetyTimerRef.current = window.setTimeout(() => {
      complete();
    }, 10000);
  };

  const complete = () => {
    if (!activeRef.current && !visible) return;
    clearTimers();
    activeRef.current = false;
    setProgress(100);
    hideTimerRef.current = window.setTimeout(() => {
      setVisible(false);
      setProgress(0);
    }, 260);
  };

  useEffect(() => {
    const onStart = () => begin();
    const onDone = () => complete();

    const onDocumentClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target === '_blank' || anchor.hasAttribute('download')) return;

      const rawHref = anchor.getAttribute('href') || '';
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:')) {
        return;
      }

      try {
        const dest = new URL(anchor.href, window.location.origin);
        if (dest.origin !== window.location.origin) return;
        const destRoute = `${dest.pathname}${dest.search}`;
        const currentRoute = `${window.location.pathname}${window.location.search}`;
        if (destRoute === currentRoute) return;
        begin();
      } catch {
        // Ignore malformed URLs
      }
    };

    window.addEventListener(PROGRESS_EVENT_START, onStart);
    window.addEventListener(PROGRESS_EVENT_DONE, onDone);
    document.addEventListener('click', onDocumentClick, true);

    return () => {
      clearTimers();
      window.removeEventListener(PROGRESS_EVENT_START, onStart);
      window.removeEventListener(PROGRESS_EVENT_DONE, onDone);
      document.removeEventListener('click', onDocumentClick, true);
    };
  }, []);

  useEffect(() => {
    const currentRoute = `${pathname}${search}`;
    if (prevRouteRef.current !== currentRoute) {
      prevRouteRef.current = currentRoute;
      if (activeRef.current) {
        complete();
      } else {
        // Brief flash when route changes programmatically without an anchor click
        begin();
        const t = window.setTimeout(() => complete(), 160);
        return () => window.clearTimeout(t);
      }
    }
  }, [pathname, search]);

  if (!visible && progress === 0) return null;

  return (
    <div
      role="progressbar"
      aria-label="Cargando página"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress)}
      className="fixed top-0 inset-x-0 h-[3px] z-[120] pointer-events-none bg-amber-500/15"
    >
      <div
        className="h-full bg-gradient-to-r from-[#D97706] via-amber-400 to-[#F59E0B] shadow-[0_0_10px_rgba(217,119,6,0.7)] transition-all duration-200 ease-out"
        style={{
          width: `${progress}%`,
          opacity: progress >= 100 ? 0.65 : 1,
        }}
      />
    </div>
  );
}
