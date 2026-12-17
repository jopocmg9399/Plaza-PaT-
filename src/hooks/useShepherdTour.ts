import { useEffect, useRef, useCallback } from 'react';
import {
  buildTour,
  StepItem,
  TourType,
  PATI_CONTINUE_ORDER_TOUR_KEY,
  MARKETPLACE_TOUR_STEPS,
  CATALOG_TOUR_STEPS,
  CART_TOUR_STEPS,
  CHECKOUT_TOUR_STEPS,
  DASHBOARD_TOUR_STEPS
} from '../utils/shepherdTour';
import { toast } from 'sonner';

const TOUR_CONFIGS: Record<TourType, StepItem[]> = {
  marketplace: MARKETPLACE_TOUR_STEPS,
  catalog: CATALOG_TOUR_STEPS,
  cart: CART_TOUR_STEPS,
  checkout: CHECKOUT_TOUR_STEPS,
  dashboard: DASHBOARD_TOUR_STEPS
};

export interface UseShepherdTourOptions {
  isReady?: boolean;
  onAction?: (actionKey: 'continue_to_store' | 'go_to_cart' | 'go_to_checkout') => void;
}

export function useShepherdTour(
  tourType: TourType,
  autoStartForNewUsers: boolean = false,
  options?: UseShepherdTourOptions
) {
  const tourInstanceRef = useRef<any>(null);
  const onActionRef = useRef(options?.onAction);
  onActionRef.current = options?.onAction;
  const isReady = options?.isReady ?? true;

  const startTour = useCallback(async () => {
    if (tourInstanceRef.current && tourInstanceRef.current.isActive()) {
      tourInstanceRef.current.cancel();
    }

    const steps = TOUR_CONFIGS[tourType];
    if (!steps || steps.length === 0) return;

    try {
      const tour = await buildTour(tourType, steps, {
        onComplete: () => {
          if (tourType === 'marketplace') {
            toast.success('¡Listo! Ya sabes cómo explorar mercados cercanos y hacer tu primer pedido.');
          } else if (tourType === 'catalog' || tourType === 'cart' || tourType === 'checkout') {
            toast.success('¡Guía completada! Ya estás listo para confirmar tu compra.');
          } else {
            toast.success('¡Guía completada!');
          }
        },
        onAction: (actionKey) => {
          onActionRef.current?.(actionKey);
        }
      });

      tourInstanceRef.current = tour;

      setTimeout(() => {
        try {
          tour.start();
        } catch (err) {
          console.warn('Error starting Shepherd tour:', err);
        }
      }, 350);
    } catch (err) {
      console.warn('Could not initialize tour:', err);
    }
  }, [tourType]);

  // Cleanup active Shepherd overlay if the component unmounts during navigation
  useEffect(() => {
    return () => {
      if (tourInstanceRef.current && tourInstanceRef.current.isActive()) {
        try {
          tourInstanceRef.current.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Auto-start either for first-time visitors OR cross-page guided continuation
  useEffect(() => {
    if (!isReady) return;

    let shouldContinue = false;
    try {
      shouldContinue = sessionStorage.getItem(PATI_CONTINUE_ORDER_TOUR_KEY) === tourType;
    } catch {
      shouldContinue = false;
    }

    if (shouldContinue) {
      try {
        sessionStorage.removeItem(PATI_CONTINUE_ORDER_TOUR_KEY);
      } catch {
        // ignore
      }
      const timer = setTimeout(() => {
        startTour();
      }, 650);
      return () => clearTimeout(timer);
    }

    if (!autoStartForNewUsers) return;

    const storageKey = `shepherd_tour_${tourType}_seen`;
    let hasSeen = false;
    try {
      hasSeen = localStorage.getItem(storageKey) === 'true';
    } catch {
      hasSeen = true;
    }

    if (!hasSeen) {
      const timer = setTimeout(() => {
        try {
          if (localStorage.getItem(storageKey) !== 'true') {
            startTour();
          }
        } catch {
          // ignore
        }
      }, 1200);

      return () => clearTimeout(timer);
    }
  }, [tourType, autoStartForNewUsers, isReady, startTour]);

  return {
    startTour,
    isActive: () => tourInstanceRef.current?.isActive() || false
  };
}
