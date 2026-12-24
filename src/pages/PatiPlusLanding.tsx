import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Info,
  Loader2,
  Menu,
  MessageCircle,
  PackageSearch,
  ShoppingBag,
  Store as StoreIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { useAuth } from '../context/AuthContext';
import { loginAsDemoMerchant, loginWithGoogle } from '../firebase';
import { ThemeToggle } from '../components/ThemeToggle';
import PWAInstallButton from '../components/PWAInstallButton';
import SEO from '../components/SEO';
import { finishNavigationProgress, startNavigationProgress } from '../components/NavigationProgressBar';
import { toast } from 'sonner';
import { TRIAL_STORE_SLUG } from '../data/trialStoreData';
import { getFundadorOfferStatus, getSaasPlans } from '../utils/saasPlans';
import { SaasPlanPricingOverrides } from '../types';

import landingHeroImg from '../assets/images/landing_pati_hero.jpg';
import landingLogoImg from '../assets/images/landing_pati_logo.jpg';
import landingCatalogImg from '../assets/images/landing_pati_catalog.jpg';
import landingOrderImg from '../assets/images/landing_pati_order.jpg';

const WHATSAPP_ADVISOR_URL =
  'https://wa.me/5354661605?text=' +
  encodeURIComponent('Hola, quiero abrir mi tienda en PaTí');

const WHATSAPP_DIRECT_URL = 'https://wa.me/5354661605';

export default function PatiPlusLanding() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [saasPlanPricing, setSaasPlanPricing] = useState<
    SaasPlanPricingOverrides | undefined
  >(undefined);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [isCreatingStore, setIsCreatingStore] = useState(false);
  const [activeFooterAction, setActiveFooterAction] = useState<string | null>(null);

  // Zero-Broken-Image fallbacks
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [logoImgFailed, setLogoImgFailed] = useState(false);
  const [catalogImgFailed, setCatalogImgFailed] = useState(false);
  const [orderImgFailed, setOrderImgFailed] = useState(false);

  useEffect(() => {
    fetch('/api/platform-settings')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.saasPlanPricing) setSaasPlanPricing(data.saasPlanPricing);
      })
      .catch(() => {});

    const onPlatChanged = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail?.saasPlanPricing) setSaasPlanPricing(detail.saasPlanPricing);
    };
    window.addEventListener('pati_platform_settings_changed', onPlatChanged);
    return () =>
      window.removeEventListener('pati_platform_settings_changed', onPlatChanged);
  }, []);

  const saasPlans = useMemo(
    () => getSaasPlans(saasPlanPricing),
    [saasPlanPricing]
  );
  const fundadorOffer = useMemo(
    () => getFundadorOfferStatus(saasPlanPricing),
    [saasPlanPricing]
  );

  const trialPlan = useMemo(
    () => saasPlans.find((p) => p.id === 'trial'),
    [saasPlans]
  );
  const fundadorPlan = useMemo(
    () => saasPlans.find((p) => p.id === 'fundador'),
    [saasPlans]
  );
  const estandarPlan = useMemo(
    () => saasPlans.find((p) => p.id === 'estandar'),
    [saasPlans]
  );
  const proPlan = useMemo(
    () => saasPlans.find((p) => p.id === 'pro'),
    [saasPlans]
  );
  const diasporaPlan = useMemo(
    () => saasPlans.find((p) => p.id === 'diaspora'),
    [saasPlans]
  );

  const permanentPlans = useMemo(
    () =>
      [trialPlan, estandarPlan, proPlan, diasporaPlan].filter(
        (p): p is NonNullable<typeof p> => Boolean(p)
      ),
    [trialPlan, estandarPlan, proPlan, diasporaPlan]
  );

  const fundadorMonthly = fundadorPlan?.monthlyPriceCUP ?? 1900;
  const estandarMonthly = estandarPlan?.monthlyPriceCUP ?? 2500;
  const proMonthly = proPlan?.monthlyPriceCUP ?? 4500;

  const fundadorDeadlineLabel = useMemo(() => {
    try {
      return new Date(fundadorOffer.endsAt).toLocaleDateString('es-ES', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    } catch {
      return '31 de enero de 2027';
    }
  }, [fundadorOffer.endsAt]);

  const formatCup = (val: number) =>
    val.toLocaleString('es-ES').replace(/,/g, '.');

  const handleCreateStore = async () => {
    if (isCreatingStore) return;
    setIsCreatingStore(true);
    startNavigationProgress();
    try {
      if (user) {
        navigate('/Dashboard?createStore=true');
        return;
      }
      try {
        const res = await loginWithGoogle();
        if (res?.user) {
          navigate('/Dashboard?createStore=true');
          return;
        }
      } catch {
        // Fallback to 14-day demo merchant flow when Google Sign-In is skipped or unavailable
      }
      const demoRes = loginAsDemoMerchant('Emprendedor Prueba 14D');
      if (demoRes?.user) {
        toast.info('Acceso directo activado: configura tu prueba gratis de 14 días.');
      }
      navigate('/Dashboard?createStore=true');
    } catch {
      finishNavigationProgress();
      setIsCreatingStore(false);
    }
  };

  const benefits = [
    {
      title: 'Catálogo con link propio',
      desc: 'Tu cliente abre, ve precios y elige. Sin instalar nada y sin pedirte fotos una por una.',
    },
    {
      title: 'Stock que no miente',
      desc: 'Cada pedido descuenta del inventario. Lo agotado se marca o apaga solo, así no vendes lo que ya no tienes.',
    },
    {
      title: 'Precio por mayor automático',
      desc: 'Escalas por libra, caja, fardo, saco y pallet. El cliente ve su ahorro al instante sin negociar cada vez.',
    },
    {
      title: 'Pedidos con total calculado',
      desc: 'Se acabó sacar cuentas a mano. El pedido llega armado a tu WhatsApp con subtotal, descuento y total.',
    },
    {
      title: 'Ticket térmico y factura en PDF',
      desc: 'Comprobante de cada venta al cerrarla, en PDF o impresión 58mm/80mm. Tu respaldo cuando alguien reclama.',
    },
    {
      title: 'Ligera para conexión ETECSA',
      desc: 'Consume pocos megas y conserva tu catálogo y carrito aunque la señal sea intermitente. No pierdes la venta.',
    },
  ];

  const steps = [
    {
      num: 1,
      title: 'Cargas tus productos',
      desc: 'Con nuestra guía. Cinco productos bastan para arrancar en minutos.',
    },
    {
      num: 2,
      title: 'Compartes tu link',
      desc: 'En tus estados, en tus grupos y en tu WhatsApp de siempre.',
    },
    {
      num: 3,
      title: 'Te llegan pedidos armados',
      desc: 'Con el total calculado y su ticket. Tú solo confirmas y entregas.',
    },
  ];

  const faqs = [
    {
      q: '¿Tengo que descargar una aplicación?',
      a: 'No. Se usa directo desde el navegador del teléfono o de la computadora, sin ocupar almacenamiento.',
    },
    {
      q: '¿Consume muchos megas o necesita internet todo el día?',
      a: 'No. Está optimizada para redes ETECSA: carga rápido, guarda el catálogo en caché y conserva tu carrito aunque la señal baje.',
    },
    {
      q: '¿Quién carga los productos?',
      a: 'Tú, con nuestra guía: cinco productos se cargan en unos quince minutos. Es tu catálogo y tus precios, y conviene que los controles tú.',
    },
    {
      q: '¿Cómo se paga?',
      a: 'Por Transfermóvil o EnZona, por adelantado del mes (y vía Zelle para quienes patrocinan o pagan desde el exterior con el Plan Diáspora). No hace falta tarjeta internacional ni contrato.',
    },
    {
      q: '¿Los compradores tienen que pagar o registrarse para pedir?',
      a: 'No. Cualquier cliente entra a la Plaza o a tu link, compara precios, arma su pedido y lo envía directo a tu WhatsApp sin crear cuenta ni descargar nada.',
    },
    {
      q: '¿Dónde están?',
      a: 'Desde Camagüey, Cuba para todo el país. La atención, las altas y el soporte se realizan por WhatsApp, correo oficial y Facebook las 24 horas, los 7 días de la semana (24/7).',
    },
  ];

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#FFFCF5] dark:bg-slate-950 text-[#111827] dark:text-slate-100 font-sans selection:bg-amber-500 selection:text-white">
      <SEO
        title="PaTí Plaza Digital — Todo tu negocio, en un link"
        description="PaTí es la plaza digital para negocios y compradores en Cuba: compara precios reales, catálogo con link, stock al día y pedidos con el total calculado."
        keywords={[
          'PaTí Plaza Digital',
          'PaTí+',
          'tiendas en Cuba',
          'catálogo por WhatsApp',
          'comparar precios Cuba',
          'Mipymes Cuba',
          'mayoristas Cuba',
        ]}
      />

      {/* TOP HEADER */}
      <header className="sticky top-0 z-50 h-16 bg-[#F9F4E8]/95 dark:bg-slate-900/95 backdrop-blur-md border-b-2 border-[#FDE68A] dark:border-amber-500/25">
        <div className="max-w-3xl mx-auto px-4 sm:px-5 h-full flex items-center justify-between gap-3">
          <Link
            to="/"
            aria-label="PaTí Plaza Digital"
            className="inline-flex items-center whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-lg"
          >
            {!logoImgFailed ? (
              <img
                src={landingLogoImg}
                alt="PaTí Plaza Digital"
                referrerPolicy="no-referrer"
                onError={() => setLogoImgFailed(true)}
                className="h-9 w-auto rounded-lg object-contain shrink-0"
              />
            ) : (
              <span className="inline-flex h-9 px-2.5 items-center justify-center rounded-lg bg-[#D97706] text-white font-display font-bold text-sm shrink-0">
                PaTí
              </span>
            )}
          </Link>

          <nav
            aria-label="Navegación principal"
            className="hidden md:flex flex-1 items-center justify-evenly max-w-xs text-xs font-semibold text-[#6C3C0C] dark:text-amber-300"
          >
            <a
              href="#beneficios"
              className="hover:text-[#D97706] dark:hover:text-amber-200 transition-colors whitespace-nowrap shrink-0"
            >
              Beneficios
            </a>
            <a
              href="#planes"
              className="hover:text-[#D97706] dark:hover:text-amber-200 transition-colors whitespace-nowrap shrink-0"
            >
              Planes
            </a>
            <a
              href="#preguntas"
              className="hover:text-[#D97706] dark:hover:text-amber-200 transition-colors whitespace-nowrap shrink-0"
            >
              Preguntas
            </a>
          </nav>

          <Link
            to="/plaza"
            className="md:hidden inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl border border-[#D97706] dark:border-amber-500/60 bg-white dark:bg-slate-800 hover:bg-[#F9F4E8] dark:hover:bg-slate-700 text-[#6C3C0C] dark:text-amber-300 font-bold text-xs whitespace-nowrap shrink-0 transition-colors"
          >
            <StoreIcon className="h-3.5 w-3.5 shrink-0" />
            <span>Ver tiendas</span>
          </Link>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/plaza"
              className="hidden md:inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl border border-[#D97706] dark:border-amber-500/60 bg-white dark:bg-slate-800 hover:bg-[#F9F4E8] dark:hover:bg-slate-700 text-[#6C3C0C] dark:text-amber-300 font-bold text-xs whitespace-nowrap shrink-0 transition-colors"
            >
              <StoreIcon className="h-3.5 w-3.5 shrink-0" />
              <span>Ver tiendas</span>
            </Link>
            <Button
              type="button"
              disabled={isCreatingStore}
              onClick={handleCreateStore}
              className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white font-bold text-xs whitespace-nowrap shrink-0 shadow-[0_3px_0_#92400E] active:translate-y-[1px] disabled:opacity-80"
            >
              {isCreatingStore && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />}
              <span>{isCreatingStore ? 'Abriendo...' : 'Abrir mi tienda'}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Abrir menú"
              className="md:hidden h-9 w-9 rounded-lg border-[#FDE68A] dark:border-amber-500/30 bg-white/80 dark:bg-slate-800 shrink-0"
            >
              <Menu className="h-4 w-4 text-[#6C3C0C] dark:text-amber-300" />
            </Button>
          </div>
        </div>
      </header>

      {/* MOBILE NAV SHEET */}
      <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <SheetContent
          side="right"
          className="w-[85vw] max-w-sm p-0 flex flex-col bg-[#FFFCF5] dark:bg-slate-950 border-l border-[#FDE68A] dark:border-amber-500/25"
        >
          <SheetHeader className="p-5 border-b border-[#FDE68A] dark:border-amber-500/25 text-left">
            <SheetTitle className="font-display text-lg font-bold text-[#111827] dark:text-slate-100">
              PaTí Plaza Digital
            </SheetTitle>
            <SheetDescription className="text-xs text-[#374151] dark:text-slate-400">
              Toda Cuba · Tiendas locales, catálogo web y pedidos por WhatsApp.
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto p-4 space-y-2">
            <Link
              to="/plaza"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center justify-between px-3.5 py-3 rounded-xl bg-[#F9F4E8] dark:bg-amber-500/10 border border-[#FDE68A] dark:border-amber-500/30 text-sm font-bold text-[#6C3C0C] dark:text-amber-300 min-h-[44px]"
            >
              <span>Explorar tiendas en la Plaza</span>
              <StoreIcon className="h-4 w-4 text-[#D97706] shrink-0" />
            </Link>

            <Link
              to="/seguir-pedido"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center justify-between px-3.5 py-3 rounded-xl bg-white dark:bg-slate-900 border border-[#FDE68A] dark:border-amber-500/25 text-sm font-semibold text-[#111827] dark:text-slate-100 min-h-[44px]"
            >
              <span>Seguir mi pedido</span>
              <PackageSearch className="h-4 w-4 text-[#D97706] shrink-0" />
            </Link>

            {[
              { href: '#caminos', label: 'Para clientes y vendedores' },
              { href: '#beneficios', label: 'Lo que gana tu negocio' },
              { href: '#pantallas', label: 'Cómo se ve por dentro' },
              { href: '#pasos', label: 'Cómo empiezas' },
              { href: '#planes', label: 'Planes y precios' },
              { href: '#demo', label: 'Ver tienda de prueba' },
              { href: '#preguntas', label: 'Preguntas frecuentes' },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileNavOpen(false)}
                className="flex items-center justify-between px-3.5 py-3 rounded-xl bg-white dark:bg-slate-900 border border-[#FDE68A] dark:border-amber-500/25 text-sm font-semibold text-[#111827] dark:text-slate-100 min-h-[44px]"
              >
                <span>{item.label}</span>
                <ChevronRight className="h-4 w-4 text-[#D97706] shrink-0" />
              </a>
            ))}

            <Button
              type="button"
              disabled={isCreatingStore}
              onClick={() => {
                setMobileNavOpen(false);
                handleCreateStore();
              }}
              className="w-full h-12 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white font-bold text-sm mt-2 inline-flex items-center justify-center gap-2 disabled:opacity-80"
            >
              {isCreatingStore && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
              <span>{isCreatingStore ? 'Abriendo...' : 'Abrir mi tienda'}</span>
            </Button>

            <div className="pt-4 mt-3 border-t border-[#FDE68A] dark:border-amber-500/20 flex flex-wrap items-center gap-2">
              <ThemeToggle className="h-9 w-9 rounded-xl border border-[#FDE68A] dark:border-amber-500/30 bg-white dark:bg-slate-800 text-[#6C3C0C] dark:text-amber-300" />
              <PWAInstallButton variant="header" showTextOnMobile={true} />
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <main className="max-w-3xl mx-auto px-5">
        {/* HERO WITH WARM TRANSLUCENT PHOTOGRAPH BACKDROP */}
        <section className="pt-4 pb-6">
          <div className="relative overflow-hidden rounded-3xl border-2 border-[#FDE68A] dark:border-amber-500/30 bg-white dark:bg-slate-900 shadow-[0_14px_34px_rgba(108,60,12,0.13)] dark:shadow-none">
            {!heroImgFailed && (
              <img
                src={landingHeroImg}
                alt="Negocio local en Cuba operando con PaTí Plaza Digital"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none"
              />
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-b from-[#FFFCF5]/90 via-[#FFFCF5]/95 to-[#FFFCF5]/99 dark:from-slate-900/92 dark:via-slate-900/96 dark:to-slate-950/99 pointer-events-none"
            />

            <div className="relative z-10 px-5 py-7 sm:px-8 sm:py-9">
              <div className="text-xs font-bold uppercase tracking-[0.08em] text-[#D97706] dark:text-amber-400">
                Para Mipymes, TCP, mayoristas y compradores · Toda Cuba
              </div>

              <h1
                className="font-display font-extrabold tracking-tight text-[#111827] dark:text-white leading-[1.08] mt-2 mb-3.5"
                style={{ fontSize: 'clamp(1.9rem, 6vw, 2.9rem)' }}
              >
                Todo tu negocio,
                <br />
                <span className="text-[#D97706] dark:text-amber-400">
                  en un link
                </span>
              </h1>

              <p className="text-base sm:text-[18px] text-[#374151] dark:text-slate-300 leading-relaxed mb-6 max-w-[58ch]">
                PaTí es la plaza digital donde tu negocio vende sin mandar
                cuarenta fotos por WhatsApp, y donde cada cliente encuentra
                productos y precios reales en su municipio sin descargar nada.
              </p>

              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 mb-2">
                <button
                  type="button"
                  onClick={handleCreateStore}
                  className="inline-flex items-center justify-center gap-2 font-bold text-base px-6 py-3.5 rounded-[14px] bg-[#D97706] hover:bg-[#B45309] text-white shadow-[0_6px_0_#B45309] active:translate-y-[2px] active:shadow-[0_4px_0_#B45309] transition-all cursor-pointer"
                >
                  <span>Abrir mi tienda</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </button>

                <Link
                  to="/plaza"
                  className="inline-flex items-center justify-center gap-2 font-bold text-base px-5 py-3.5 rounded-[14px] border-2 border-[#D97706] dark:border-amber-500/60 bg-white/95 dark:bg-slate-800/95 text-[#6C3C0C] dark:text-amber-300 hover:bg-[#F9F4E8] dark:hover:bg-slate-800 transition-colors"
                >
                  <ShoppingBag className="h-4 w-4 shrink-0" />
                  <span>Explorar tiendas</span>
                </Link>

                <a
                  href={WHATSAPP_ADVISOR_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 font-bold text-base px-5 py-3.5 rounded-[14px] bg-[#25D366] hover:bg-[#1EBE5D] text-white transition-colors"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" />
                  <span>WhatsApp</span>
                </a>
              </div>

              <p className="text-[13px] text-[#374151] dark:text-slate-400 mt-3">
                Se usa desde el navegador. Sin descargar nada. 14 días de
                prueba para negocios · Acceso libre para compradores.
              </p>
            </div>
          </div>
        </section>

        {/* SECTION 0: DUAL HOOK FOR BUYERS & SELLERS */}
        <section id="caminos" className="scroll-mt-20 py-6">
          <h2 className="font-display text-xl sm:text-[26px] font-bold tracking-tight text-[#111827] dark:text-white mb-1.5">
            ¿Vienes a comprar o a vender?
          </h2>
          <p className="text-[15px] text-[#374151] dark:text-slate-400 mb-4.5">
            Dos caminos claros dentro de la misma plaza.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Hook 1: Compradores */}
            <div className="bg-[#F9F4E8] dark:bg-slate-900 border-2 border-[#FDE68A] dark:border-amber-500/30 rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#6C3C0C] dark:text-amber-400">
                  Para clientes y revendedores
                </div>
                <h3 className="font-display text-lg font-bold text-[#111827] dark:text-white">
                  Busca, compara y pide directo
                </h3>
                <ul className="space-y-2 text-[14px] text-[#374151] dark:text-slate-300">
                  <li className="flex items-start gap-2">
                    <Check className="h-4 w-4 text-[#D97706] shrink-0 mt-0.5" />
                    <span>
                      Compara precios en CUP, MLC o USD por municipio antes de salir de casa.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="h-4 w-4 text-[#D97706] shrink-0 mt-0.5" />
                    <span>
                      Ahorra comprando por cajas, sacos o fardos con descuento visible.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="h-4 w-4 text-[#D97706] shrink-0 mt-0.5" />
                    <span>
                      Sin crear cuenta ni instalar apps, directo al WhatsApp del comercio.
                    </span>
                  </li>
                </ul>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Link
                  to="/plaza"
                  className="inline-flex items-center justify-center gap-1.5 font-bold text-sm px-4 py-2.5 rounded-xl bg-[#6C3C0C] hover:bg-[#522D09] dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 transition-colors"
                >
                  <StoreIcon className="h-4 w-4 shrink-0" />
                  <span>Ver tiendas activas</span>
                </Link>
                <Link
                  to="/seguir-pedido"
                  className="inline-flex items-center justify-center gap-1.5 font-semibold text-xs px-3 py-2.5 rounded-xl border border-[#FDE68A] dark:border-amber-500/30 bg-white/80 dark:bg-slate-800 text-[#6C3C0C] dark:text-amber-300 hover:border-[#D97706] transition-colors"
                >
                  <PackageSearch className="h-3.5 w-3.5 shrink-0" />
                  <span>Seguir pedido</span>
                </Link>
              </div>
            </div>

            {/* Hook 2: Vendedores */}
            <div className="bg-white dark:bg-slate-900 border-2 border-[#D97706] dark:border-amber-500/50 rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#D97706] dark:text-amber-400">
                  Para negocios, TCP y mayoristas
                </div>
                <h3 className="font-display text-lg font-bold text-[#111827] dark:text-white">
                  Organiza tu catálogo y vende más
                </h3>
                <ul className="space-y-2 text-[14px] text-[#374151] dark:text-slate-300">
                  <li className="flex items-start gap-2">
                    <Check className="h-4 w-4 text-[#25D366] shrink-0 mt-0.5" />
                    <span>
                      Sube tus productos en 15 minutos con enlace propio para compartir.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="h-4 w-4 text-[#25D366] shrink-0 mt-0.5" />
                    <span>
                      Stock en vivo, escalas mayoristas y ticket en cada pedido.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="h-4 w-4 text-[#25D366] shrink-0 mt-0.5" />
                    <span>
                      14 días gratis para comprobar que ahorras tiempo antes de pagar.
                    </span>
                  </li>
                </ul>
              </div>

              <button
                type="button"
                onClick={handleCreateStore}
                className="inline-flex items-center justify-center gap-2 font-bold text-sm px-4 py-2.5 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white transition-colors cursor-pointer w-full sm:w-auto self-start"
              >
                <span>Crear mi tienda gratis</span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </button>
            </div>
          </div>
        </section>

        {/* SECTION 1: 6 CONCRETE BENEFITS */}
        <section id="beneficios" className="scroll-mt-20 py-7">
          <h2 className="font-display text-xl sm:text-[26px] font-bold tracking-tight text-[#111827] dark:text-white mb-1.5">
            Lo que gana tu negocio
          </h2>
          <p className="text-[15px] text-[#374151] dark:text-slate-400 mb-4.5">
            Seis cosas concretas, no promesas.
          </p>

          <ul className="space-y-2.5">
            {benefits.map((item) => (
              <li
                key={item.title}
                className="bg-white dark:bg-slate-900 border border-[#FDE68A] dark:border-amber-500/25 rounded-2xl px-4.5 py-4"
              >
                <b className="block font-display text-base font-bold text-[#111827] dark:text-slate-100 mb-0.5">
                  {item.title}
                </b>
                <span className="block text-[15px] text-[#374151] dark:text-slate-300 leading-relaxed">
                  {item.desc}
                </span>
              </li>
            ))}
          </ul>
        </section>

        {/* SECTION 2: HOW IT LOOKS INSIDE (ORIGINAL LANDING PHOTOS, UNCROPPED) */}
        <section id="pantallas" className="scroll-mt-20 py-7">
          <h2 className="font-display text-xl sm:text-[26px] font-bold tracking-tight text-[#111827] dark:text-white mb-1.5">
            Cómo se ve por dentro
          </h2>
          <p className="text-[15px] text-[#374151] dark:text-slate-400 mb-4.5">
            Catálogo, pedido y ticket dentro del mismo link.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <figure className="m-0 rounded-[20px] overflow-hidden border-2 border-[#D97706] dark:border-amber-500/60 bg-white dark:bg-slate-900 shadow-[0_10px_26px_rgba(108,60,12,0.12)] dark:shadow-none flex flex-col">
              {!catalogImgFailed ? (
                <img
                  src={landingCatalogImg}
                  alt="Catálogo de una tienda en PaTí visto desde el móvil"
                  referrerPolicy="no-referrer"
                  onError={() => setCatalogImgFailed(true)}
                  className="w-full aspect-[31/21] object-cover object-center block"
                />
              ) : (
                <div className="w-full aspect-[31/21] bg-gradient-to-br from-[#F9F4E8] to-[#FDE68A]/50 dark:from-slate-800 dark:to-amber-950/40 flex items-center justify-center text-[#6C3C0C] dark:text-amber-300 font-display font-bold">
                  Vista de Catálogo Móvil
                </div>
              )}
              <figcaption className="bg-[#FFFCF5] dark:bg-slate-900 border-t border-[#FDE68A] dark:border-amber-500/30 px-4 py-3.5 flex-1">
                <b className="block text-[15px] font-display font-bold text-[#111827] dark:text-white">
                  Tu catálogo
                </b>
                <span className="block text-[13px] text-[#374151] dark:text-slate-300 leading-snug mt-0.5">
                  Fotos, precio al detalle y precio por mayor. Se abre directo en el
                  navegador, sin instalar nada.
                </span>
              </figcaption>
            </figure>

            <figure className="m-0 rounded-[20px] overflow-hidden border-2 border-[#D97706] dark:border-amber-500/60 bg-white dark:bg-slate-900 shadow-[0_10px_26px_rgba(108,60,12,0.12)] dark:shadow-none flex flex-col">
              {!orderImgFailed ? (
                <img
                  src={landingOrderImg}
                  alt="Pedido calculado dentro de una tienda en PaTí"
                  referrerPolicy="no-referrer"
                  onError={() => setOrderImgFailed(true)}
                  className="w-full aspect-[31/21] object-cover object-center block"
                />
              ) : (
                <div className="w-full aspect-[31/21] bg-gradient-to-br from-[#F9F4E8] to-[#FDE68A]/50 dark:from-slate-800 dark:to-amber-950/40 flex items-center justify-center text-[#6C3C0C] dark:text-amber-300 font-display font-bold">
                  Pedido Calculado
                </div>
              )}
              <figcaption className="bg-[#FFFCF5] dark:bg-slate-900 border-t border-[#FDE68A] dark:border-amber-500/30 px-4 py-3.5 flex-1">
                <b className="block text-[15px] font-display font-bold text-[#111827] dark:text-white">
                  Tu pedido
                </b>
                <span className="block text-[13px] text-[#374151] dark:text-slate-300 leading-snug mt-0.5">
                  El cliente elige unidades o empaques, ve su escala y el total se
                  calcula solo. A ti te llega armado.
                </span>
              </figcaption>
            </figure>
          </div>
        </section>

        {/* SECTION 3: 3 SIMPLE STEPS */}
        <section id="pasos" className="scroll-mt-20 py-7">
          <h2 className="font-display text-xl sm:text-[26px] font-bold tracking-tight text-[#111827] dark:text-white mb-1.5">
            Cómo empiezas
          </h2>
          <p className="text-[15px] text-[#374151] dark:text-slate-400 mb-4.5">
            Tres pasos y quince minutos.
          </p>

          <div className="grid gap-2.5">
            {steps.map((step) => (
              <div
                key={step.num}
                className="relative bg-white dark:bg-slate-900 border border-[#FDE68A] dark:border-amber-500/25 rounded-2xl py-4 pr-4.5 pl-14"
              >
                <span
                  aria-hidden="true"
                  className="absolute left-4 top-4 w-7 h-7 rounded-full bg-[#D97706] text-white font-display font-extrabold text-[15px] flex items-center justify-center tabular-nums"
                >
                  {step.num}
                </span>
                <b className="block font-display text-base font-bold text-[#111827] dark:text-slate-100 mb-0.5">
                  {step.title}
                </b>
                <span className="block text-[15px] text-[#374151] dark:text-slate-300 leading-relaxed">
                  {step.desc}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION 4: LAUNCH OFFER (WHILE ACTIVE) + PERMANENT PLANS ALWAYS EXPLAINED */}
        <section id="planes" className="scroll-mt-20 py-7 space-y-6">
          {fundadorOffer.isAvailable ? (
            <>
              <div>
                <h2 className="font-display text-xl sm:text-[26px] font-bold tracking-tight text-[#111827] dark:text-white mb-1.5">
                  Oferta de lanzamiento
                </h2>
                <p className="text-[15px] text-[#374151] dark:text-slate-400">
                  Plan Fundador, disponible hasta el {fundadorDeadlineLabel}.
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 border-2 border-[#D97706] dark:border-amber-500/60 rounded-[22px] p-5.5 sm:p-6">
                <div className="text-[#9CA3AF] line-through font-bold text-[17px] tabular-nums">
                  {formatCup(proMonthly)} CUP/mes
                </div>

                <div className="flex items-baseline gap-2 flex-wrap mt-0.5 mb-2.5 tabular-nums">
                  <b
                    className="font-display font-extrabold text-[#D97706] dark:text-amber-400 tracking-tight"
                    style={{ fontSize: 'clamp(2.1rem, 8vw, 2.9rem)' }}
                  >
                    {formatCup(fundadorMonthly)} CUP
                  </b>
                  <span className="text-[15px] font-semibold text-[#374151] dark:text-slate-300">
                    el primer mes
                  </span>
                </div>

                <p className="text-[15px] text-[#6C3C0C] dark:text-amber-200 leading-relaxed">
                  Luego {fundadorOffer.bonusMonths} meses a{' '}
                  <b>{formatCup(estandarMonthly)} CUP</b> (tarifa Estándar){' '}
                  <b>conservando Pro + IA</b>. Después, el plan que tú elijas.
                </p>

                <div className="mt-4 pt-3.5 border-t border-[#FDE68A] dark:border-amber-500/20 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] font-semibold text-[#6C3C0C] dark:text-amber-300">
                  <span>Alta hasta el {fundadorDeadlineLabel}</span>
                  <span aria-hidden="true" className="text-[#D97706]">
                    ·
                  </span>
                  <span>5 plazas por provincia (una por municipio)</span>
                  <span aria-hidden="true" className="text-[#D97706]">
                    ·
                  </span>
                  <span>14 días de prueba</span>
                </div>

                <p className="text-[13px] text-[#374151] dark:text-slate-400 mt-3.5 leading-relaxed">
                  Sin tarjeta internacional. Sin contrato. Se paga por
                  adelantado del mes, por Transfermóvil o EnZona.
                </p>

                <div className="mt-4">
                  <button
                    type="button"
                    onClick={handleCreateStore}
                    className="inline-flex items-center justify-center gap-2 font-bold text-sm px-5 py-3 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white transition-colors cursor-pointer"
                  >
                    <span>Activar Plan Fundador (14 días gratis primero)</span>
                    <ArrowRight className="h-4 w-4 shrink-0" />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div>
              <h2 className="font-display text-xl sm:text-[26px] font-bold tracking-tight text-[#111827] dark:text-white mb-1.5">
                Planes claros, sin contratos
              </h2>
              <p className="text-[15px] text-[#374151] dark:text-slate-400">
                Empieza con 14 días gratis y elige el plan que acompaña tu
                ritmo de ventas.
              </p>
            </div>
          )}

          {/* PERMANENT PLANS (ALWAYS VISIBLE & WELL EXPLAINED, BECOMES PRIMARY WHEN FUNDADOR EXPIRES) */}
          <div className="space-y-3">
            {fundadorOffer.isAvailable && (
              <div>
                <h3 className="font-display text-lg font-bold text-[#111827] dark:text-white">
                  Planes permanentes después del lanzamiento
                </h3>
                <p className="text-[14px] text-[#374151] dark:text-slate-400">
                  Así quedan los planes habituales cuando vence la oferta Fundador, sin letras pequeñas.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {permanentPlans.map((plan) => {
                const isProHighlighted = !fundadorOffer.isAvailable && plan.id === 'pro';
                const isUsd = plan.primaryCurrency === 'USD';
                const mainPrice =
                  plan.id === 'trial'
                    ? '0 CUP'
                    : isUsd
                    ? `$${plan.monthlyPriceUSD} USD`
                    : `${formatCup(plan.monthlyPriceCUP)} CUP`;
                const cycleDesc =
                  plan.id === 'trial'
                    ? '14 días para probar'
                    : isUsd
                    ? `al mes · $${plan.annualPriceUSD} USD/año`
                    : `al mes · ${formatCup(plan.annualPriceCUP)} CUP/año`;

                return (
                  <div
                    key={plan.id}
                    className={`rounded-2xl p-5 flex flex-col justify-between gap-4 bg-white dark:bg-slate-900 ${
                      isProHighlighted
                        ? 'border-2 border-[#D97706] dark:border-amber-500'
                        : 'border border-[#FDE68A] dark:border-amber-500/25'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold uppercase tracking-[0.06em] text-[#D97706] dark:text-amber-400">
                          {plan.badge}
                        </span>
                        <span className="text-[11px] font-semibold text-[#6C3C0C] dark:text-slate-400">
                          {plan.id === 'diaspora'
                            ? 'Zelle'
                            : plan.id === 'trial'
                            ? 'Sin tarjeta'
                            : 'Transfermóvil / EnZona'}
                        </span>
                      </div>

                      <div>
                        <h4 className="font-display text-lg font-bold text-[#111827] dark:text-white">
                          {plan.name}
                        </h4>
                        <p className="text-[13px] text-[#374151] dark:text-slate-400 leading-snug mt-0.5">
                          {plan.tagline}
                        </p>
                      </div>

                      <div className="pb-3 border-b border-[#FDE68A] dark:border-amber-500/20 tabular-nums">
                        <div className="font-display text-2xl font-extrabold text-[#111827] dark:text-white">
                          {mainPrice}
                        </div>
                        <div className="text-xs font-medium text-[#374151] dark:text-slate-400 mt-0.5">
                          {cycleDesc}
                        </div>
                      </div>

                      <ul className="space-y-1.5 text-[13px] text-[#374151] dark:text-slate-300">
                        {plan.features.map((feat, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <Check className="h-3.5 w-3.5 text-[#25D366] shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      onClick={handleCreateStore}
                      className={`w-full py-2.5 px-4 rounded-xl font-bold text-xs transition-colors cursor-pointer ${
                        isProHighlighted
                          ? 'bg-[#D97706] hover:bg-[#B45309] text-white'
                          : 'bg-[#F9F4E8] hover:bg-[#FDE68A]/60 dark:bg-slate-800 dark:hover:bg-slate-700 text-[#6C3C0C] dark:text-amber-300 border border-[#FDE68A] dark:border-amber-500/30'
                      }`}
                    >
                      {plan.id === 'trial'
                        ? 'Empezar 14 días gratis'
                        : `Probar y elegir ${plan.name}`}
                    </button>
                  </div>
                );
              })}
            </div>

            <p className="text-[13px] text-[#374151] dark:text-slate-400 leading-relaxed">
              Nota: para compradores la Plaza es 100% gratis siempre. Los planes
              son solo para dueños de tiendas al terminar sus 14 días de prueba,
              sin comisiones sorpresa por usar tu WhatsApp ni contratos forzosos.
            </p>
          </div>
        </section>

        {/* SECTION 5: DEMO PREVIEW, SAMPLE TICKET & WHATSAPP BUBBLE */}
        <section id="demo" className="scroll-mt-20 py-7">
          <div className="bg-[#F9F4E8] dark:bg-slate-900 rounded-[18px] p-5 sm:p-6 border border-[#FDE68A] dark:border-amber-500/30">
            <h2 className="font-display text-[19px] sm:text-xl font-bold text-[#111827] dark:text-white mb-1.5">
              Míralo antes de decidir
            </h2>
            <p className="text-[15px] text-[#374151] dark:text-slate-300 mb-4 leading-relaxed">
              Hay tiendas reales y una tienda de prueba abiertas. Entra, toca el
              catálogo, compara precios y haz un pedido sin crear cuenta.
            </p>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                to={`/store/${TRIAL_STORE_SLUG}`}
                className="inline-flex items-center justify-center gap-2 font-bold text-[15px] px-5 py-3 rounded-[14px] border-2 border-[#D97706] dark:border-amber-500/50 bg-white/90 dark:bg-slate-800/90 text-[#6C3C0C] dark:text-amber-300 hover:bg-white transition-colors"
              >
                <span>Ver la tienda de prueba</span>
                <ExternalLink className="h-4 w-4 shrink-0" />
              </Link>

              <Link
                to="/plaza"
                className="inline-flex items-center justify-center gap-1.5 font-bold text-sm px-4 py-3 rounded-[14px] bg-[#6C3C0C] hover:bg-[#522D09] dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 transition-colors"
              >
                <StoreIcon className="h-4 w-4 shrink-0" />
                <span>Entrar a la Plaza</span>
              </Link>

              <Link
                to="/seguir-pedido"
                className="inline-flex items-center justify-center gap-1.5 font-semibold text-sm px-3 py-3 rounded-[14px] text-[#6C3C0C] dark:text-amber-300 hover:underline underline-offset-4"
              >
                <PackageSearch className="h-4 w-4 shrink-0" />
                <span>Seguir pedido</span>
              </Link>
            </div>

            {/* Ticket preview */}
            <div className="mt-4 bg-white dark:bg-slate-950 border-2 border-[#D9B87A] dark:border-amber-500/40 rounded-[14px] p-4 max-w-[360px] font-mono tabular-nums">
              <div className="text-[11px] tracking-[0.08em] text-[#9A7A42] dark:text-amber-400 font-bold border-b-2 border-dashed border-[#E7D2A8] dark:border-amber-500/30 pb-2 mb-2.5">
                TICKET · PATI-261215-0421
              </div>
              <div className="flex justify-between text-sm my-1.5 text-[#111827] dark:text-slate-200">
                <span>Arroz 3 lb × 2</span>
                <b>1.040</b>
              </div>
              <div className="flex justify-between text-sm my-1.5 text-[#111827] dark:text-slate-200">
                <span>Jabón × 4</span>
                <b>720</b>
              </div>
              <div className="flex justify-between items-baseline border-t-2 border-dashed border-[#E7D2A8] dark:border-amber-500/30 mt-2.5 pt-2.5">
                <span className="text-[11px] tracking-[0.08em] text-[#9A7A42] dark:text-amber-400 font-bold">
                  TOTAL
                </span>
                <b className="text-[22px] font-extrabold text-[#D97706] dark:text-amber-400">
                  1.760 CUP
                </b>
              </div>
            </div>

            {/* WhatsApp reply bubble */}
            <div className="mt-4 max-w-[340px] bg-[#25D366] text-white rounded-[18px] px-4 py-3 text-[15px] font-semibold shadow-[0_8px_20px_rgba(37,211,102,0.25)]">
              Me llegó tu pedido: 1.760 CUP, ¿para cuándo lo tengo?
              <small className="block text-right font-normal text-[11px] opacity-85 mt-0.5 tabular-nums font-mono">
                12:41
              </small>
            </div>
          </div>
        </section>

        {/* SECTION 6: FAQ */}
        <section id="preguntas" className="scroll-mt-20 py-7 pb-10">
          <h2 className="font-display text-xl sm:text-[26px] font-bold tracking-tight text-[#111827] dark:text-white mb-4">
            Preguntas frecuentes
          </h2>

          <div className="space-y-2">
            {faqs.map((faq, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div
                  key={faq.q}
                  className="bg-white dark:bg-slate-900 border border-[#FDE68A] dark:border-amber-500/25 rounded-[14px] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3 font-display font-bold text-[15px] text-[#111827] dark:text-slate-100 hover:bg-[#F9F4E8]/60 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 text-[#D97706] shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-4 text-[15px] text-[#374151] dark:text-slate-300 leading-relaxed">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="bg-[#F9F4E8] dark:bg-slate-900 border-t-2 border-[#FDE68A] dark:border-amber-500/25 mt-6 py-8">
        <div className="max-w-3xl mx-auto px-4 sm:px-5 space-y-6">
          {/* Fila 1: Marca y utilidades */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/"
              aria-label="Inicio"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="inline-flex items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 active:scale-[0.98] transition-transform"
            >
              {!logoImgFailed ? (
                <img
                  src={landingLogoImg}
                  alt="Logo PaTí Plaza Digital"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoImgFailed(true)}
                  className="h-10 w-auto rounded-lg object-contain"
                />
              ) : (
                <span className="inline-flex h-9 px-3 items-center justify-center rounded-lg bg-[#D97706] text-white font-display font-bold text-sm">
                  PaTí
                </span>
              )}
            </Link>

            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton variant="header" showTextOnMobile={true} />
              <ThemeToggle className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl border border-[#FDE68A] dark:border-amber-500/30 bg-white dark:bg-slate-800 hover:bg-[#FFFCF5] dark:hover:bg-slate-700 text-[#6C3C0C] dark:text-amber-300 shadow-xs active:scale-95 transition-all" />
            </div>
          </div>

          {/* Fila 2: Botones de navegación ordenados */}
          <div className="space-y-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#6C3C0C]/80 dark:text-amber-300/80">
              Explorar y accesos rápidos
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Link
                to="/plaza"
                onClick={() => {
                  setActiveFooterAction('plaza');
                  startNavigationProgress();
                }}
                className="group flex items-center justify-between gap-3 min-h-[50px] px-4 py-3 rounded-2xl bg-[#D97706] hover:bg-[#B45309] text-white font-bold text-sm border border-[#B45309] shadow-[0_3px_0_#92400E] active:translate-y-[1px] active:shadow-[0_1px_0_#92400E] transition-all"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {activeFooterAction === 'plaza' ? (
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  ) : (
                    <StoreIcon className="h-4 w-4 shrink-0" />
                  )}
                  <span className="truncate">
                    {activeFooterAction === 'plaza' ? 'Abriendo la Plaza...' : 'Explorar la Plaza'}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 opacity-90 shrink-0 group-hover:translate-x-0.5 transition-transform" />
              </Link>

              <Link
                to={`/store/${TRIAL_STORE_SLUG}`}
                onClick={() => {
                  setActiveFooterAction('demo');
                  startNavigationProgress();
                }}
                className="group flex items-center justify-between gap-3 min-h-[50px] px-4 py-3 rounded-2xl bg-white dark:bg-slate-800 hover:bg-[#FFFCF5] dark:hover:bg-slate-700/80 text-[#6C3C0C] dark:text-amber-200 font-bold text-sm border-2 border-[#FDE68A] dark:border-amber-500/35 shadow-[0_2px_0_#FDE68A] dark:shadow-none active:translate-y-[1px] transition-all"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {activeFooterAction === 'demo' ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#D97706] shrink-0" />
                  ) : (
                    <ShoppingBag className="h-4 w-4 text-[#D97706] shrink-0" />
                  )}
                  <span className="truncate">
                    {activeFooterAction === 'demo' ? 'Cargando tienda...' : 'Tienda de prueba'}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 text-[#D97706] shrink-0 group-hover:translate-x-0.5 transition-transform" />
              </Link>

              <Link
                to="/nosotros"
                onClick={() => {
                  setActiveFooterAction('nosotros');
                  startNavigationProgress();
                }}
                className="group flex items-center justify-between gap-3 min-h-[50px] px-4 py-3 rounded-2xl bg-white dark:bg-slate-800 hover:bg-[#FFFCF5] dark:hover:bg-slate-700/80 text-[#6C3C0C] dark:text-amber-200 font-bold text-sm border-2 border-[#FDE68A] dark:border-amber-500/35 shadow-[0_2px_0_#FDE68A] dark:shadow-none active:translate-y-[1px] transition-all"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {activeFooterAction === 'nosotros' ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#D97706] shrink-0" />
                  ) : (
                    <Info className="h-4 w-4 text-[#D97706] shrink-0" />
                  )}
                  <span className="truncate">
                    {activeFooterAction === 'nosotros' ? 'Abriendo...' : 'Sobre nosotros'}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 text-[#D97706] shrink-0 group-hover:translate-x-0.5 transition-transform" />
              </Link>

              <Link
                to="/seguir-pedido"
                onClick={() => {
                  setActiveFooterAction('seguir');
                  startNavigationProgress();
                }}
                className="group flex items-center justify-between gap-3 min-h-[50px] px-4 py-3 rounded-2xl bg-white dark:bg-slate-800 hover:bg-[#FFFCF5] dark:hover:bg-slate-700/80 text-[#6C3C0C] dark:text-amber-200 font-bold text-sm border-2 border-[#FDE68A] dark:border-amber-500/35 shadow-[0_2px_0_#FDE68A] dark:shadow-none active:translate-y-[1px] transition-all"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {activeFooterAction === 'seguir' ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#D97706] shrink-0" />
                  ) : (
                    <PackageSearch className="h-4 w-4 text-[#D97706] shrink-0" />
                  )}
                  <span className="truncate">
                    {activeFooterAction === 'seguir' ? 'Abriendo...' : 'Seguir mi pedido'}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 text-[#D97706] shrink-0 group-hover:translate-x-0.5 transition-transform" />
              </Link>
            </div>
          </div>

          {/* Fila 3: Contacto oficial */}
          <div className="p-4 rounded-2xl bg-white/90 dark:bg-slate-800/80 border border-[#FDE68A] dark:border-amber-500/25 flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-sm font-bold text-[#111827] dark:text-slate-100">
                  Atención y soporte directo
                </p>
                <p className="text-xs text-[#374151] dark:text-slate-400">
                  Atención 24/7 · Camagüey, Cuba
                </p>
              </div>
              <a
                href={WHATSAPP_DIRECT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-[0_3px_0_#047857] active:translate-y-[1px] active:shadow-[0_1px_0_#047857] transition-all whitespace-nowrap shrink-0"
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                <span>WhatsApp +53 5466 1605</span>
                <ExternalLink className="h-3.5 w-3.5 opacity-85 shrink-0" />
              </a>
            </div>
            <div className="pt-2.5 border-t border-[#FDE68A]/70 dark:border-amber-500/20 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold text-[#6C3C0C] dark:text-amber-200">
              <a
                href="mailto:ventasymercadeo.pati@gmail.com"
                className="inline-flex items-center gap-1.5 hover:underline break-all"
              >
                <span>Correo: ventasymercadeo.pati@gmail.com</span>
              </a>
              <a
                href="https://www.facebook.com/VentasyMercadeo.PaTi?mibextid=ZbWKwL"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                <span>Facebook Oficial PaTí</span>
                <ExternalLink className="h-3 w-3 shrink-0" />
              </a>
            </div>
          </div>

          {/* Fila 4: Cierre */}
          <div className="pt-4 border-t border-[#FDE68A]/80 dark:border-amber-500/20 flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left">
            <p className="text-[13px] font-bold text-[#D97706] dark:text-amber-400">
              PaTí, Pa Mí, Pa Todos.
            </p>
            <p className="text-xs text-[#374151] dark:text-slate-400">
              Camagüey, Cuba.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
