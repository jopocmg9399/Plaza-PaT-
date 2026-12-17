export type TourType = 'marketplace' | 'catalog' | 'cart' | 'checkout' | 'dashboard';

export const PATI_CONTINUE_ORDER_TOUR_KEY = 'pati_continue_order_tour';

export interface StepItem {
  id: string;
  title: string;
  text: string;
  tip?: string;
  badge?: string;
  attachTo?: {
    element: string | string[];
    on?: 'top' | 'bottom' | 'left' | 'right' | 'auto';
  };
  continueAction?: {
    text: string;
    actionKey: 'continue_to_store' | 'go_to_cart' | 'go_to_checkout';
  };
}

export interface BuildTourOptions {
  onComplete?: () => void;
  onCancel?: () => void;
  onAction?: (actionKey: 'continue_to_store' | 'go_to_cart' | 'go_to_checkout') => void;
}

/**
 * Busca el primer selector visible en el DOM para soportar vistas desktop y móvil
 * sin intentar adjuntar Shepherd a elementos ocultos (display: none).
 */
export function findVisibleElement(selectors: string | string[]): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const list = Array.isArray(selectors) ? selectors : [selectors];

  for (const sel of list) {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    if (
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      (rect.width > 0 || rect.height > 0)
    ) {
      return el;
    }
  }
  return null;
}

export const MARKETPLACE_TOUR_STEPS: StepItem[] = [
  {
    id: 'welcome',
    badge: 'Inicio • Mercados Locales',
    title: '¡Bienvenido a PaTí Plaza Digital!',
    text: 'Aquí encuentras mercados, bodegas y negocios locales de toda Cuba en un solo lugar. Te guiamos en segundos para descubrir tiendas cercanas y hacer tu primer pedido.',
    tip: 'Puedes avanzar paso a paso o cerrar la guía en cualquier momento.'
  },
  {
    id: 'search',
    badge: 'Explorar Productos y Tiendas',
    title: 'Buscador Inteligente en Tiempo Real',
    text: 'Escribe el producto que buscas (arroz, aceite, cerveza, combos...) o el nombre de un comercio para ver dónde está disponible al instante.',
    tip: 'Al elegir un producto del buscador irás directo a la tienda que lo vende.',
    attachTo: {
      element: ['#tour-search-input', '#tour-mobile-search-input'],
      on: 'bottom'
    }
  },
  {
    id: 'gps-nearby',
    badge: 'Mercados Cercanos',
    title: 'Encuentra Tiendas Cerca de Ti (GPS)',
    text: 'Pulsa "Usar mi ubicación GPS" para detectar tu zona y ordenar automáticamente los comercios por cercanía, o filtra manualmente por Occidente, Centro, Oriente o tu provincia.',
    tip: 'Comprar en tiendas cercanas reduce el tiempo y el costo del envío.',
    attachTo: {
      element: ['#tour-gps-near-me-btn', '#regional-filter'],
      on: 'bottom'
    }
  },
  {
    id: 'view-modes',
    badge: 'Mapa y Comparador',
    title: 'Explora en el Mapa o Compara Precios',
    text: 'Usa el botón "Mapa" para ubicar geográficamente los mercados cercanos a tu dirección, o pulsa "Comparar Precios" para ver qué tienda ofrece la mejor tarifa.',
    tip: 'En el Mapa puedes tocar cada pin para ver su distancia y abrir su catálogo.',
    attachTo: {
      element: ['#tour-map-view-btn', '#tour-view-modes'],
      on: 'bottom'
    }
  },
  {
    id: 'first-store',
    badge: 'Tu Primer Pedido',
    title: 'Entra a una Tienda y Haz tu Pedido',
    text: 'Toca cualquier tienda para abrir su catálogo, elegir unidades sueltas o empaques cerrados con descuento por volumen y enviar tu pedido directo por WhatsApp o por la web.',
    tip: '¿Quieres practicar ahora mismo? Pulsa "Ver Tienda y Seguir Guía" para continuar dentro del catálogo.',
    attachTo: {
      element: ['#tour-first-store-card', '#main-platform-content'],
      on: 'top'
    },
    continueAction: {
      text: 'Ver Tienda y Seguir Guía →',
      actionKey: 'continue_to_store'
    }
  }
];

export const CATALOG_TOUR_STEPS: StepItem[] = [
  {
    id: 'catalog-welcome',
    badge: 'Tu Primer Pedido • Paso 1',
    title: 'Estás en el Catálogo de la Tienda',
    text: 'Aquí puedes ver todos los productos disponibles en tiempo real con su inventario, promociones activas y precios al detalle o por mayor.',
    tip: 'No necesitas crear cuentas complicadas ni contraseñas para pedir.'
  },
  {
    id: 'catalog-categories',
    badge: 'Explorar Catálogo',
    title: 'Filtra por Categoría o Busca Rápido',
    text: 'Usa el buscador o las categorías de colores (Víveres, Cárnicos, Bebidas, Aseo...) para encontrar justo lo que necesitas.',
    attachTo: {
      element: ['#tour-catalog-categories', '#tour-catalog-search'],
      on: 'bottom'
    }
  },
  {
    id: 'catalog-packaging',
    badge: 'Ahorro por Volumen',
    title: 'Elige Unidad o Empaque Cerrado',
    text: 'En cada producto puedes seleccionar "Unid." para llevar suelto o elegir empaques (Caja, Paquete, Saco). Al aumentar la cantidad o elegir una escala mayorista, el descuento se aplica solo.',
    tip: 'Toca cualquier escala de mayoreo para rellenar esa cantidad automáticamente.',
    attachTo: {
      element: ['[data-tour="first-product-packaging"]', '[data-tour="first-product-card"]'],
      on: 'top'
    }
  },
  {
    id: 'catalog-add-cart',
    badge: 'Armar Pedido',
    title: 'Añade Productos al Carrito',
    text: 'Cuando tengas la cantidad y formato deseados, pulsa "Añadir al Carrito". Puedes combinar varios productos de la misma tienda en un solo pedido.',
    attachTo: {
      element: ['[data-tour="first-product-add-btn"]', '[data-tour="first-product-card"]'],
      on: 'top'
    }
  },
  {
    id: 'catalog-cart-btn',
    badge: 'Finalizar Pedido',
    title: 'Abre tu Carrito y Confirma',
    text: 'Cuando estés listo, toca el botón del Carrito para revisar el resumen, elegir recogida o entrega a domicilio y enviar tu pedido directo al comercio.',
    tip: 'Si ya agregaste productos, puedes pasar directo al Carrito para completar la guía.',
    attachTo: {
      element: ['[data-tour="global-floating-cart"]', '[data-tour="catalog-cart-btn-header"]', '[data-tour="catalog-cart-btn-dock"]'],
      on: 'bottom'
    },
    continueAction: {
      text: 'Ir al Carrito →',
      actionKey: 'go_to_cart'
    }
  }
];

export const CART_TOUR_STEPS: StepItem[] = [
  {
    id: 'cart-welcome',
    badge: 'Último Paso',
    title: 'Revisa y Envía tu Primer Pedido',
    text: 'En el carrito verificas todos los artículos seleccionados, las cantidades por empaque y el ahorro total obtenido antes de enviar tu orden.',
  },
  {
    id: 'cart-items',
    badge: 'Control Total',
    title: 'Ajusta Cantidades en Tiempo Real',
    text: 'Suma, resta o elimina productos aquí mismo. El sistema valida el stock disponible de la tienda al instante.',
    attachTo: {
      element: ['#tour-cart-items-container'],
      on: 'top'
    }
  },
  {
    id: 'cart-checkout',
    badge: 'Confirmación Directa',
    title: 'Pide por WhatsApp o Plataforma Web',
    text: 'Pulsa "Pedir Directo por WhatsApp" para enviar tu lista formateada al chat de la tienda al instante, o elige "Cerrar Pedido en la Plataforma" para registrar dirección, zona de envío y método de pago.',
    attachTo: {
      element: ['#tour-cart-whatsapp-btn', '#tour-cart-checkout-btn', '#tour-cart-summary-card'],
      on: 'top'
    },
    continueAction: {
      text: 'Ver Pantalla de Envío →',
      actionKey: 'go_to_checkout'
    }
  }
];

export const CHECKOUT_TOUR_STEPS: StepItem[] = [
  {
    id: 'checkout-form',
    badge: 'Entrega y Contacto',
    title: 'Completa tus Datos de Entrega',
    text: 'Escribe tu nombre y teléfono de contacto, y elige entre Recogida en Tienda o Envío a Domicilio con cálculo automático de tarifa por zona.',
    attachTo: {
      element: ['#checkout-form'],
      on: 'top'
    }
  },
  {
    id: 'checkout-submit',
    badge: 'Confirmar Compra',
    title: '¡Envía tu Pedido!',
    text: 'Verifica el total final y pulsa "Confirmar y Enviar por WhatsApp" (o "Confirmar sólo en la Plataforma Web"). ¡Listo, tu pedido queda registrado al instante!',
    attachTo: {
      element: ['#btn-checkout-submit-whatsapp', '#btn-checkout-submit-platform'],
      on: 'top'
    }
  }
];

export const DASHBOARD_TOUR_STEPS: StepItem[] = [
  {
    id: 'dashboard-welcome',
    badge: 'Panel de Negocio',
    title: 'Panel de Administración PaTí',
    text: 'Gestiona tus productos, inventario, precios por empaque, pedidos recibidos y kit de marketing desde un solo lugar.',
    attachTo: {
      element: ['#tour-dashboard-store-info'],
      on: 'bottom'
    }
  },
  {
    id: 'dashboard-products',
    badge: 'Catálogo',
    title: 'Carga Productos y Empaques',
    text: 'Crea productos con precios protegidos y escalas de descuento por volumen para atraer pedidos mayoristas.',
    attachTo: {
      element: ['#tour-dashboard-products-btn', '[data-tour-nav="products"]', '#tour-dashboard-mobile-menu-btn'],
      on: 'bottom'
    }
  },
  {
    id: 'dashboard-view-store',
    badge: 'Vista Cliente',
    title: 'Previsualiza tu Tienda Pública',
    text: 'Abre tu tienda en tiempo real tal como la ven tus clientes y comparte el enlace o código QR.',
    attachTo: {
      element: ['#tour-dashboard-view-store-btn', '[data-tour-nav="preview"]', '#tour-dashboard-mobile-menu-btn'],
      on: 'bottom'
    }
  },
  {
    id: 'dashboard-nav',
    badge: 'Herramientas',
    title: 'Navegación del Negocio',
    text: 'Cambia entre Resumen, Productos, Pedidos, Promociones, Reparto y Configuración desde este menú.',
    attachTo: {
      element: ['#tour-dashboard-nav'],
      on: 'right'
    }
  }
];

export async function buildTour(
  tourType: TourType,
  steps: StepItem[],
  options?: BuildTourOptions
) {
  const { default: Shepherd } = await import('shepherd.js');
  const tour = new Shepherd.Tour({
    useModalOverlay: true,
    exitOnEsc: true,
    keyboardNavigation: true,
    defaultStepOptions: {
      cancelIcon: {
        enabled: true,
        label: 'Cerrar guía'
      },
      classes: 'shepherd-theme-custom',
      scrollTo: { behavior: 'smooth', block: 'center' },
      modalOverlayOpeningPadding: 8,
      modalOverlayOpeningRadius: 14
    }
  });

  let suppressEvents = false;

  const markSeen = () => {
    try {
      localStorage.setItem(`shepherd_tour_${tourType}_seen`, 'true');
    } catch {
      // ignore storage quota errors
    }
  };

  tour.on('complete', () => {
    markSeen();
    if (!suppressEvents) {
      options?.onComplete?.();
    }
  });

  tour.on('cancel', () => {
    markSeen();
    if (!suppressEvents) {
      options?.onCancel?.();
    }
  });

  steps.forEach((step, idx) => {
    const isLast = idx === steps.length - 1;
    const isFirst = idx === 0;

    const buttons: any[] = [];

    if (isFirst) {
      buttons.push({
        text: 'Omitir',
        classes: 'shepherd-button-secondary',
        action: () => tour.cancel()
      });
    } else {
      buttons.push({
        text: 'Atrás',
        classes: 'shepherd-button-secondary',
        action: () => tour.back()
      });
    }

    if (step.continueAction && options?.onAction) {
      const actionKey = step.continueAction.actionKey;
      buttons.push({
        text: isLast ? 'Finalizar' : 'Saltar',
        classes: 'shepherd-button-secondary',
        action: () => tour.complete()
      });
      buttons.push({
        text: step.continueAction.text,
        classes: 'shepherd-button-accent',
        action: () => {
          suppressEvents = true;
          markSeen();
          tour.complete();
          options.onAction?.(actionKey);
        }
      });
    } else {
      buttons.push({
        text: isLast ? 'Finalizar' : 'Siguiente',
        classes: 'shepherd-button-primary',
        action: isLast ? () => tour.complete() : () => tour.next()
      });
    }

    const stepMetaLabel = step.badge
      ? `${step.badge} • ${idx + 1}/${steps.length}`
      : `Paso ${idx + 1} de ${steps.length}`;

    const htmlText = `
      <div class="shepherd-step-meta">${stepMetaLabel}</div>
      <p>${step.text}</p>
      ${step.tip ? `<div class="shepherd-tip-box">💡 ${step.tip}</div>` : ''}
    `;

    const stepOptions: any = {
      id: step.id,
      title: step.title,
      text: htmlText,
      buttons
    };

    if (step.attachTo?.element) {
      const targetSelectors = step.attachTo.element;
      const placement = step.attachTo.on || 'bottom';
      stepOptions.attachTo = {
        element: () => findVisibleElement(targetSelectors) ?? undefined,
        on: placement
      };
    }

    tour.addStep(stepOptions);
  });

  return tour;
}
