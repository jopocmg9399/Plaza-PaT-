import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

export interface CacheStats {
  imagesCount: number;
  staticCount: number;
  navCount: number;
  version: string;
}

// Global reference for prompt event across renders
let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;

export function usePWAInstall() {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(deferredInstallPrompt);
  const [isInstalled, setIsInstalled] = useState<boolean>(false);
  const [isIOS, setIsIOS] = useState<boolean>(false);
  const [isAndroid, setIsAndroid] = useState<boolean>(false);
  const [isMobile, setIsMobile] = useState<boolean>(false);
  const [isStandalone, setIsStandalone] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [cacheStats, setCacheStats] = useState<CacheStats | null>(null);
  const [isPrecaching, setIsPrecaching] = useState<boolean>(false);

  useEffect(() => {
    // 1. Detect environment
    if (typeof window !== 'undefined') {
      const userAgent = window.navigator.userAgent.toLowerCase();
      const iOSDevice = /iphone|ipad|ipod/.test(userAgent) || 
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const androidDevice = /android/.test(userAgent);
      const mobile = iOSDevice || androidDevice || /mobile|tablet/.test(userAgent);
      
      const standalone = window.matchMedia('(display-mode: standalone)').matches || 
        (window.navigator as any).standalone === true;

      setIsIOS(iOSDevice);
      setIsAndroid(androidDevice);
      setIsMobile(mobile);
      setIsStandalone(standalone);
      setIsInstalled(standalone);

      // Listen for standalone display mode change
      const mediaQuery = window.matchMedia('(display-mode: standalone)');
      const handleModeChange = (e: MediaQueryListEvent) => {
        setIsStandalone(e.matches);
        setIsInstalled(e.matches);
      };
      if (mediaQuery.addEventListener) {
        mediaQuery.addEventListener('change', handleModeChange);
      }

      // 2. Listen for beforeinstallprompt
      const handleBeforeInstallPrompt = (e: Event) => {
        e.preventDefault();
        const promptEvent = e as BeforeInstallPromptEvent;
        deferredInstallPrompt = promptEvent;
        setInstallPrompt(promptEvent);
      };

      // 3. Listen for appinstalled
      const handleAppInstalled = () => {
        deferredInstallPrompt = null;
        setInstallPrompt(null);
        setIsInstalled(true);
        setIsStandalone(true);
        toast.success('¡Qué clase de acierto asere! PaTí ya está instalada en tu dispositivo.', {
          duration: 5000,
          icon: '📱'
        });
      };

      // 4. Listen for SW messages (stats, precache results)
      const handleSWMessage = (event: MessageEvent) => {
        if (event.data) {
          if (event.data.type === 'CACHE_STATS_RESULT') {
            setCacheStats({
              imagesCount: event.data.imagesCount || 0,
              staticCount: event.data.staticCount || 0,
              navCount: event.data.navCount || 0,
              version: event.data.version || 'v10.0.0'
            });
          }
          if (event.data.type === 'PRECACHE_URLS_COMPLETE') {
            setIsPrecaching(false);
            fetchCacheStats();
          }
          if (event.data.type === 'CLEAR_IMAGE_CACHE_COMPLETE') {
            toast.info('Caché de imágenes reiniciado correctamente.');
            fetchCacheStats();
          }
        }
      };

      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('message', handleSWMessage);
        if (navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({ type: 'GET_CACHE_STATS' });
        }
      }

      // Check fullscreen changes
      const handleFullscreenChange = () => {
        setIsFullscreen(!!document.fullscreenElement);
      };
      document.addEventListener('fullscreenchange', handleFullscreenChange);

      window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.addEventListener('appinstalled', handleAppInstalled);

      return () => {
        window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
        window.removeEventListener('appinstalled', handleAppInstalled);
        document.removeEventListener('fullscreenchange', handleFullscreenChange);
        if (mediaQuery.removeEventListener) {
          mediaQuery.removeEventListener('change', handleModeChange);
        }
        if ('serviceWorker' in navigator) {
          navigator.serviceWorker.removeEventListener('message', handleSWMessage);
        }
      };
    }
  }, []);

  const fetchCacheStats = useCallback(() => {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'GET_CACHE_STATS' });
    }
  }, []);

  const triggerInstall = async (): Promise<'accepted' | 'dismissed' | 'manual_required'> => {
    if (installPrompt) {
      try {
        await installPrompt.prompt();
        const choiceResult = await installPrompt.userChoice;
        if (choiceResult.outcome === 'accepted') {
          deferredInstallPrompt = null;
          setInstallPrompt(null);
          setIsInstalled(true);
          return 'accepted';
        } else {
          return 'dismissed';
        }
      } catch (err) {
        console.warn('Error during PWA install prompt:', err);
        return 'manual_required';
      }
    }
    return 'manual_required';
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
        toast.success('¡Modo pantalla completa activado! Simulación de app nativa.');
      } else {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
          setIsFullscreen(false);
        }
      }
    } catch (err) {
      console.warn('Fullscreen no permitido o no compatible:', err);
      toast.info('No se pudo activar pantalla completa en este navegador.');
    }
  };

  const clearImageCache = () => {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_IMAGE_CACHE' });
    }
  };

  const copyAppShareLink = async (customUrl?: string) => {
    try {
      const urlToCopy = customUrl || window.location.href;
      await navigator.clipboard.writeText(urlToCopy);
      toast.success('¡Enlace de PaTí copiado al portapapeles! Puedes abrirlo en tu navegador o compartirlo por WhatsApp.', {
        icon: '📋'
      });
      return true;
    } catch (_e) {
      toast.error('No se pudo copiar el enlace automáticamente.');
      return false;
    }
  };

  return {
    installPrompt,
    isInstalled: isInstalled || isStandalone,
    isStandalone,
    isIOS,
    isAndroid,
    isMobile,
    isFullscreen,
    cacheStats,
    isPrecaching,
    triggerInstall,
    toggleFullscreen,
    fetchCacheStats,
    clearImageCache,
    copyAppShareLink,
    hasNativePrompt: !!installPrompt
  };
}
