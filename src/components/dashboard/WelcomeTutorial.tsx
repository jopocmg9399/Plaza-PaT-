import { useEffect, useRef, useCallback } from 'react';
import { toast } from 'sonner';
import { findVisibleElement } from '../../utils/shepherdTour';

export interface WelcomeTutorialProps {
  userKey?: string;
  storeName?: string;
  isPlatformOwnerView?: boolean;
  isReady: boolean;
  hasBlockingModal?: boolean;
  onNavigate?: (path: string) => void;
  registerStart?: (startFn: () => void) => void;
}

interface WelcomeStepConfig {
  id: string;
  badge: string;
  title: string;
  text: string;
  tip?: string;
  attachTo?: {
    element: string | string[];
    on?: 'top' | 'bottom' | 'left' | 'right' | 'auto';
  };
  navigatePath?: string;
  navigateLabel?: string;
}

function getStorageKey(userKey?: string, isPlatformOwnerView?: boolean): string {
  const cleanUser = (userKey || 'admin')
    .toLowerCase()
    .replace(/[^a-z0-9@._-]/g, '_');
  const scope = isPlatformOwnerView ? 'platform' : 'store';
  return `pati_admin_welcome_seen_${scope}_${cleanUser}`;
}

export default function WelcomeTutorial({
  userKey,
  storeName,
  isPlatformOwnerView = false,
  isReady,
  hasBlockingModal = false,
  onNavigate,
  registerStart,
}: WelcomeTutorialProps) {
  const tourRef = useRef<any>(null);
  const autoStartedKeyRef = useRef<string | null>(null);
  const onNavigateRef = useRef(onNavigate);
  onNavigateRef.current = onNavigate;

  const storageKey = getStorageKey(userKey, isPlatformOwnerView);

  const buildSteps = useCallback((): WelcomeStepConfig[] => {
    if (isPlatformOwnerView) {
      return [
        {
          id: 'platform-welcome',
          badge: 'Primer Inicio • Plaza Central',
          title: '¡Bienvenido al Control Global de PaTí!',
          text: 'Desde este panel supervisas toda la Plaza: tiendas activas, finanzas consolidadas, comisiones y categorías oficiales de Cuba.',
          tip: 'Puedes avanzar paso a paso o volver a abrir esta guía cuando quieras desde "Guía Admin".',
          attachTo: {
            element: ['#tour-dashboard-store-info', '#tour-dashboard-mobile-badge'],
            on: 'bottom',
          },
        },
        {
          id: 'platform-stores',
          badge: 'Gestión de Comercios',
          title: 'Negocios y Tiendas Registradas',
          text: 'Revisa todas las tiendas reales y de prueba de la Plaza, verifica su estado o entra directamente a asistir a cualquier negocio.',
          attachTo: {
            element: ['[data-tour-nav="stores"]', '#tour-dashboard-mobile-menu-btn'],
            on: 'right',
          },
        },
        {
          id: 'platform-finance',
          badge: 'Finanzas y Comisiones',
          title: 'Finanzas, Comisiones y Métricas',
          text: 'Consulta el movimiento económico global, las liquidaciones por tienda y los gráficos de rendimiento.',
          attachTo: {
            element: ['[data-tour-nav="finance"]', '[data-tour-nav="commissions"]', '#tour-dashboard-mobile-menu-btn'],
            on: 'right',
          },
        },
        {
          id: 'platform-settings',
          badge: 'Configuración Global',
          title: 'Parámetros Generales de la Plaza',
          text: 'Actualiza el logotipo, nombre de la plataforma, categorías maestras y avisos de nuevas versiones para todas las tiendas.',
          attachTo: {
            element: ['[data-tour-nav="platform-settings"]', '#tour-dashboard-mobile-menu-btn'],
            on: 'right',
          },
          navigatePath: '/Dashboard/stores',
          navigateLabel: 'Ver Negocios',
        },
      ];
    }

    const displayStore = storeName?.trim() || 'tu tienda';

    return [
      {
        id: 'admin-welcome',
        badge: 'Primer Inicio de Sesión',
        title: `¡Bienvenido al Panel de ${displayStore}!`,
        text: 'Este es tu centro de mando. En menos de 1 minuto te mostramos dónde cargar productos, controlar tu almacén con QR, imprimir tiques térmicos y configurar tus envíos por GPS.',
        tip: 'Puedes saltar en cualquier momento o repetir este recorrido desde "Guía Admin".',
        attachTo: {
          element: ['#tour-dashboard-store-info', '#tour-dashboard-mobile-badge'],
          on: 'bottom',
        },
      },
      {
        id: 'admin-products',
        badge: 'Paso 1 • Catálogo y QR',
        title: 'Catálogo, Empaques y Códigos QR',
        text: 'Crea tus productos con fotos, precios al detalle o por cajas/empaques al mayoreo. También puedes escanear códigos de barras con la cámara o generar etiquetas QR para imprimir.',
        tip: 'Configurar empaques por volumen ayuda a atraer pedidos más grandes.',
        attachTo: {
          element: ['[data-tour-nav="products"]', '#tour-dashboard-products-btn', '#tour-dashboard-mobile-menu-btn'],
          on: 'right',
        },
      },
      {
        id: 'admin-pricing',
        badge: 'Paso 2 • Rentabilidad',
        title: 'Gestión de Precios y Margen Protegido',
        text: 'Ajusta precios y descuentos con tranquilidad: PaTí protege tu ganancia mínima sobre el costo para que ninguna oferta o rebaja te haga vender a pérdida.',
        attachTo: {
          element: ['[data-tour-nav="pricing"]', '#tour-dashboard-pricing-btn', '#tour-dashboard-mobile-menu-btn'],
          on: 'right',
        },
      },
      {
        id: 'admin-inventory',
        badge: 'Paso 3 • Almacén Inteligente',
        title: 'Inventario con Escáner QR y Barras',
        text: 'Controla tus existencias al instante usando la cámara del teléfono o un lector USB. Puedes sumar/restar unidades rápido, vincular códigos nuevos e imprimir etiquetas QR en 58 mm o en hoja.',
        attachTo: {
          element: ['[data-tour-nav="inventory"]', '#tour-dashboard-mobile-menu-btn'],
          on: 'right',
        },
      },
      {
        id: 'admin-orders',
        badge: 'Paso 4 • Ventas y Tickets',
        title: 'Pedidos, Mapa GPS y Tiques Térmicos',
        text: 'Recibe las órdenes de compra, revisa la ubicación exacta del cliente en el mapa e imprime comprobantes térmicos de 58 mm u 80 mm por USB, Bluetooth Directo o RawBT Android.',
        attachTo: {
          element: ['[data-tour-nav="orders"]', '#tour-dashboard-mobile-menu-btn'],
          on: 'right',
        },
      },
      {
        id: 'admin-dispatch',
        badge: 'Paso 5 • Logística y Caja',
        title: 'Despacho de Entregas y Cierre de Día',
        text: 'Coordina a tus mensajeros con enlace directo a la ruta GPS en Google Maps y, al terminar la jornada, cuadra efectivo y transferencias con tu comprobante PDF en Cierre de Día.',
        attachTo: {
          element: ['[data-tour-nav="dispatch"]', '[data-tour-nav="closing"]', '#tour-dashboard-mobile-menu-btn'],
          on: 'right',
        },
      },
      {
        id: 'admin-settings',
        badge: 'Paso 6 • Ajustes Esenciales',
        title: 'Configura tu GPS, Tarifas e Impresora',
        text: 'Fija el punto GPS exacto de tu negocio, define tarifas de entrega a domicilio (por km, fijas o por zonas), tus métodos de pago y el ancho del rollo térmico (58 mm u 80 mm).',
        tip: 'Te recomendamos revisar Configuración antes de compartir tu enlace al público.',
        attachTo: {
          element: ['[data-tour-nav="settings"]', '#tour-dashboard-mobile-menu-btn'],
          on: 'right',
        },
      },
      {
        id: 'admin-preview',
        badge: '¡Todo Listo!',
        title: 'Revisa tu Tienda en Vivo y Empieza a Vender',
        text: 'Usa "Vista Previa Tienda" para comprobar cómo ven tu catálogo los compradores. Cuando necesites repasar este recorrido, pulsa "Guía Admin" en la parte superior.',
        attachTo: {
          element: ['#tour-dashboard-view-store-btn', '#tour-dashboard-mobile-badge', '#tour-dashboard-mobile-menu-btn'],
          on: 'bottom',
        },
        navigatePath: '/Dashboard/settings',
        navigateLabel: 'Ir a Configuración',
      },
    ];
  }, [isPlatformOwnerView, storeName]);

  const markSeen = useCallback(() => {
    try {
      localStorage.setItem(storageKey, 'true');
      localStorage.setItem('shepherd_tour_dashboard_seen', 'true');
    } catch {
      // ignore storage errors
    }
  }, [storageKey]);

  const startTutorial = useCallback(async () => {
    if (tourRef.current && tourRef.current.isActive()) {
      tourRef.current.cancel();
    }

    const steps = buildSteps();
    if (steps.length === 0) return;

    try {
      const { default: Shepherd } = await import('shepherd.js');
      const tour = new Shepherd.Tour({
        useModalOverlay: true,
        exitOnEsc: true,
        keyboardNavigation: true,
        defaultStepOptions: {
          cancelIcon: {
            enabled: true,
            label: 'Cerrar tutorial',
          },
          classes: 'shepherd-theme-custom',
          scrollTo: { behavior: 'smooth', block: 'center' },
          modalOverlayOpeningPadding: 8,
          modalOverlayOpeningRadius: 14,
        },
      });

      let suppressCompleteToast = false;

      tour.on('complete', () => {
        markSeen();
        if (!suppressCompleteToast) {
          toast.success('¡Tutorial completado! Ya conoces las herramientas clave de tu Panel de Control.');
        }
      });

      tour.on('cancel', () => {
        markSeen();
      });

      steps.forEach((step, idx) => {
        const isFirst = idx === 0;
        const isLast = idx === steps.length - 1;

        const buttons: any[] = [];

        if (isFirst) {
          buttons.push({
            text: 'Omitir',
            classes: 'shepherd-button-secondary',
            action: () => tour.cancel(),
          });
        } else {
          buttons.push({
            text: 'Atrás',
            classes: 'shepherd-button-secondary',
            action: () => tour.back(),
          });
        }

        if (isLast && step.navigatePath && onNavigateRef.current) {
          buttons.push({
            text: 'Finalizar',
            classes: 'shepherd-button-secondary',
            action: () => tour.complete(),
          });
          buttons.push({
            text: step.navigateLabel || 'Ir ahora',
            classes: 'shepherd-button-accent',
            action: () => {
              suppressCompleteToast = true;
              markSeen();
              tour.complete();
              onNavigateRef.current?.(step.navigatePath!);
            },
          });
        } else {
          buttons.push({
            text: isFirst ? 'Comenzar recorrido' : isLast ? 'Finalizar' : 'Siguiente',
            classes: 'shepherd-button-primary',
            action: isLast ? () => tour.complete() : () => tour.next(),
          });
        }

        const stepMetaLabel = `${step.badge} • ${idx + 1}/${steps.length}`;
        const htmlText = `
          <div class="shepherd-step-meta">${stepMetaLabel}</div>
          <p>${step.text}</p>
          ${step.tip ? `<div class="shepherd-tip-box">💡 ${step.tip}</div>` : ''}
        `;

        const stepOptions: any = {
          id: step.id,
          title: step.title,
          text: htmlText,
          buttons,
        };

        if (step.attachTo?.element) {
          const targetSelectors = step.attachTo.element;
          const placement = step.attachTo.on || 'auto';
          stepOptions.attachTo = {
            element: () => findVisibleElement(targetSelectors) ?? undefined,
            on: placement,
          };
        }

        tour.addStep(stepOptions);
      });

      tourRef.current = tour;

      setTimeout(() => {
        try {
          tour.start();
        } catch (err) {
          console.warn('Error al iniciar Tutorial de Bienvenida:', err);
        }
      }, 250);
    } catch (err) {
      console.warn('No se pudo cargar Shepherd.js para el tutorial:', err);
    }
  }, [buildSteps, markSeen]);

  // Exponer disparador manual para el botón de cabecera "Guía Admin"
  useEffect(() => {
    registerStart?.(() => {
      void startTutorial();
    });
  }, [registerStart, startTutorial]);

  // Limpiar si el usuario sale del panel con el tutorial abierto
  useEffect(() => {
    return () => {
      if (tourRef.current && tourRef.current.isActive()) {
        try {
          tourRef.current.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Inicio automático en el primer inicio de sesión del administrador (sin superponerse a modales)
  useEffect(() => {
    if (!isReady || hasBlockingModal || autoStartedKeyRef.current === storageKey) return;

    let alreadySeen = false;
    try {
      alreadySeen = localStorage.getItem(storageKey) === 'true';
    } catch {
      alreadySeen = true;
    }

    if (alreadySeen) return;

    const timer = setTimeout(() => {
      try {
        if (localStorage.getItem(storageKey) === 'true') return;
        autoStartedKeyRef.current = storageKey;
        void startTutorial();
      } catch {
        // ignore
      }
    }, 1850);

    return () => clearTimeout(timer);
  }, [isReady, hasBlockingModal, storageKey, startTutorial]);

  return null;
}
