import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Menu,
  MessageCircle,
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
import VpnStatusButton from '../components/VpnStatusButton';
import SEO from '../components/SEO';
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

  const fundadorMonthly = fundadorPlan?.monthlyPriceCUP ?? 1900;
  const estandarMonthly = estandarPlan?.monthlyPriceCUP ?? 2500;
  const proMonthly = proPlan?.monthlyPriceCUP ?? 4500;

  const formatCup = (val: number) =>
    val.toLocaleString('es-ES').replace(/,/g, '.');

  const displayHost =
    typeof window !== 'undefined' && window.location.host
      ? window.location.host
      : 'pati-plaza-digital.ai.studio';

  const handleCreateStore = async () => {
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
  };

  const benefits = [
    {
      title: 'Catálogo con link propio',
      desc: 'Tu cliente abre, ve precios y elige. Sin instalar nada y sin pedirte fotos una por una.',
    },
    {
      title: 'Stock que no miente',
      desc: 'Cada pedido descuenta. Lo agotado se apaga solo, así no vendes lo que ya no tienes.',
    },
    {
      title: 'Precio por mayor automático',
      desc: 'Escalas por caja, fardo, saco y pallet. El cliente ve la suya sin que negocies cada vez.',
    },
    {
      title: 'Pedidos con total calculado',
      desc: 'Se acabó sacar cuentas a mano. El pedido llega armado, con subtotal, descuento y total.',
    },
    {
      title: 'Ticket y factura en PDF',
      desc: 'Comprobante de cada venta al cerrarla. Tu respaldo cuando alguien reclama.',
    },
    {
      title: 'Funciona con internet intermitente',
      desc: 'El pedido queda en cola y se sincroniza cuando vuelve la señal. No pierdes la venta.',
    },
  ];

  const steps = [
    {
      num: 1,
      title: 'Cargas tus productos',
      desc: 'Con nuestra guía. Cinco productos bastan para arrancar.',
    },
    {
      num: 2,
      title: 'Compartes tu link',
      desc: 'En tus estados, en tus grupos, en tu WhatsApp de siempre.',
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
      a: 'No. Se usa desde el navegador del teléfono o de la computadora, sin ocupar almacenamiento.',
    },
    {
      q: '¿Necesito internet todo el día?',
      a: 'No. Funciona con conexión intermitente: el pedido queda en cola y se sincroniza cuando vuelve la señal.',
    },
    {
      q: '¿Quién carga los productos?',
      a: 'Tú, con nuestra guía: cinco productos se cargan en unos quince minutos. Es tu catálogo y tus precios, y conviene que los controles tú.',
    },
    {
      q: '¿Cómo se paga?',
      a: 'Por Transfermóvil o Enzona, por adelantado del mes. No hace falta tarjeta internacional ni contrato.',
    },
    {
      q: '¿Dónde están?',
      a: 'Nuestra dirección administrativa es Playa Santa Lucía, Nuevitas, Camagüey. No tenemos punto de venta: la atención, las altas y el soporte se hacen por WhatsApp, de lunes a sábado.',
    },
  ];

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#FFFCF5] dark:bg-slate-950 text-[#111827] dark:text-slate-100 font-sans selection:bg-amber-500 selection:text-white">
      <SEO
        title="PaTí Plaza Digital — Todo tu negocio, en un link"
        description="PaTí es la plaza digital para negocios que venden en Cuba: catálogo con link, stock al día y pedidos con el total calculado. Se usa desde el navegador, sin descargar nada."
        keywords={[
          'PaTí Plaza Digital',
          'PaTí+',
          'tiendas en Cuba',
          'catálogo por WhatsApp',
          'Mipymes Cuba',
          'mayoristas Cuba',
        ]}
      />

      {/* TOP HEADER */}
      <header className="sticky top-0 z-50 h-16 bg-[#F9F4E8]/95 dark:bg-slate-900/95 backdrop-blur-md border-b-2 border-[#FDE68A] dark:border-amber-500/25">
        <div className="max-w-3xl mx-auto px-5 h-full flex items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-lg"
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
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#D97706] text-white font-display font-bold text-sm shrink-0">
                PaTí
              </span>
            )}
            <span className="font-display font-bold text-base tracking-tight text-[#111827] dark:text-slate-100 whitespace-nowrap shrink-0">
              PaTí
            </span>
          </Link>

          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-5 text-xs font-semibold text-[#6C3C0C] dark:text-amber-300"
          >
            <Link
              to="/"
              className="hover:text-[#D97706] dark:hover:text-amber-200 transition-colors whitespace-nowrap shrink-0"
            >
              Plaza
            </Link>
            <a
              href="#beneficios"
              className="hover:text-[#D97706] dark:hover:text-amber-200 transition-colors whitespace-nowrap shrink-0"
            >
              Beneficios
            </a>
            <a
              href="#oferta"
              className="hover:text-[#D97706] dark:hover:text-amber-200 transition-colors whitespace-nowrap shrink-0"
            >
              Oferta
            </a>
            <a
              href="#preguntas"
              className="hover:text-[#D97706] dark:hover:text-amber-200 transition-colors whitespace-nowrap shrink-0"
            >
              Preguntas
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <span className="md:hidden text-[11px] font-bold uppercase tracking-[0.08em] text-[#D97706] dark:text-amber-400 whitespace-nowrap">
              Toda Cuba
            </span>
            <Button
              type="button"
              onClick={handleCreateStore}
              className="hidden sm:inline-flex h-9 px-3.5 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white font-bold text-xs whitespace-nowrap shrink-0 shadow-[0_3px_0_#92400E] active:translate-y-[1px]"
            >
              Abrir mi tienda
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Abrir menú"
              className="md:hidden h-9 w-9 rounded-lg border-[#FDE68A] dark:border-amber-500/30 bg-white/70 dark:bg-slate-800 shrink-0"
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
              Toda Cuba · Catálogo web, stock y pedidos por WhatsApp.
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto p-4 space-y-2">
            {[
              { href: '#beneficios', label: 'Lo que gana tu negocio' },
              { href: '#pantallas', label: 'Cómo se ve por dentro' },
              { href: '#pasos', label: 'Cómo empiezas' },
              { href: '#oferta', label: 'Oferta de lanzamiento' },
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

            <Link
              to="/"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center justify-between px-3.5 py-3 rounded-xl bg-[#F9F4E8] dark:bg-amber-500/10 border border-[#FDE68A] dark:border-amber-500/30 text-sm font-bold text-[#6C3C0C] dark:text-amber-300 min-h-[44px]"
            >
              <span>Explorar toda la Plaza</span>
              <StoreIcon className="h-4 w-4 text-[#D97706] shrink-0" />
            </Link>

            <Button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                handleCreateStore();
              }}
              className="w-full h-12 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white font-bold text-sm mt-2"
            >
              Abrir mi tienda
            </Button>

            <div className="pt-4 mt-3 border-t border-[#FDE68A] dark:border-amber-500/20 flex flex-wrap items-center gap-2">
              <ThemeToggle />
              <PWAInstallButton variant="header" />
              <VpnStatusButton variant="header" />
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
              className="absolute inset-0 bg-gradient-to-b from-[#FFFCF5]/88 via-[#FFFCF5]/94 to-[#FFFCF5]/98 dark:from-slate-900/90 dark:via-slate-900/95 dark:to-slate-950/98 pointer-events-none"
            />

            <div className="relative z-10 px-5 py-7 sm:px-8 sm:py-9">
              <div className="text-xs font-bold uppercase tracking-[0.08em] text-[#D97706] dark:text-amber-400">
                Para Mipymes, TCP y mayoristas · Toda Cuba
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
                PaTí es la plaza digital donde tu negocio vende sin cargar
                cuarenta fotos por WhatsApp. Tu catálogo con precios, tu stock
                al día y los pedidos con el total ya calculado, en una página
                que tus clientes abren desde el móvil.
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

                <a
                  href={WHATSAPP_ADVISOR_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 font-bold text-base px-6 py-3.5 rounded-[14px] bg-[#25D366] hover:bg-[#1EBE5D] text-white transition-colors"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" />
                  <span>Hablar por WhatsApp</span>
                </a>
              </div>

              <p className="text-[13px] text-[#374151] dark:text-slate-400 mt-3">
                Se usa desde el navegador. Sin descargar nada. 14 días de
                prueba.
              </p>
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

        {/* SECTION 2: HOW IT LOOKS INSIDE (2 REAL SCREEN CARDS) */}
        <section id="pantallas" className="scroll-mt-20 py-7">
          <h2 className="font-display text-xl sm:text-[26px] font-bold tracking-tight text-[#111827] dark:text-white mb-1.5">
            Cómo se ve por dentro
          </h2>
          <p className="text-[15px] text-[#374151] dark:text-slate-400 mb-4.5">
            Tres pantallas del mismo link: catálogo, pedido y ticket.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <figure className="m-0 rounded-[20px] overflow-hidden border-2 border-[#D97706] dark:border-amber-500/60 bg-white dark:bg-slate-900 shadow-[0_10px_26px_rgba(108,60,12,0.12)] dark:shadow-none">
              {!catalogImgFailed ? (
                <img
                  src={landingCatalogImg}
                  alt="Catálogo de una tienda en PaTí visto desde el móvil"
                  referrerPolicy="no-referrer"
                  onError={() => setCatalogImgFailed(true)}
                  className="w-full h-[200px] object-cover block"
                />
              ) : (
                <div className="w-full h-[200px] bg-gradient-to-br from-[#F9F4E8] to-[#FDE68A]/50 dark:from-slate-800 dark:to-amber-950/40 flex items-center justify-center text-[#6C3C0C] dark:text-amber-300 font-display font-bold">
                  Vista de Catálogo Móvil
                </div>
              )}
              <figcaption className="relative -mt-10 mx-2.5 mb-2.5 bg-[#FFFCF5]/92 dark:bg-slate-900/92 backdrop-blur-sm border border-[#FDE68A] dark:border-amber-500/30 rounded-[14px] px-3 py-2.5">
                <b className="block text-[15px] font-display font-bold text-[#111827] dark:text-white">
                  Tu catálogo
                </b>
                <span className="block text-[13px] text-[#374151] dark:text-slate-300 leading-snug mt-0.5">
                  Fotos, precio al detal y precio por mayor. Se abre en el
                  navegador, sin instalar nada.
                </span>
              </figcaption>
            </figure>

            <figure className="m-0 rounded-[20px] overflow-hidden border-2 border-[#D97706] dark:border-amber-500/60 bg-white dark:bg-slate-900 shadow-[0_10px_26px_rgba(108,60,12,0.12)] dark:shadow-none">
              {!orderImgFailed ? (
                <img
                  src={landingOrderImg}
                  alt="Pedido por caja y saco en una tienda mayorista"
                  referrerPolicy="no-referrer"
                  onError={() => setOrderImgFailed(true)}
                  className="w-full h-[200px] object-cover block"
                />
              ) : (
                <div className="w-full h-[200px] bg-gradient-to-br from-[#F9F4E8] to-[#FDE68A]/50 dark:from-slate-800 dark:to-amber-950/40 flex items-center justify-center text-[#6C3C0C] dark:text-amber-300 font-display font-bold">
                  Pedido Mayorista Calculado
                </div>
              )}
              <figcaption className="relative -mt-10 mx-2.5 mb-2.5 bg-[#FFFCF5]/92 dark:bg-slate-900/92 backdrop-blur-sm border border-[#FDE68A] dark:border-amber-500/30 rounded-[14px] px-3 py-2.5">
                <b className="block text-[15px] font-display font-bold text-[#111827] dark:text-white">
                  Tu pedido
                </b>
                <span className="block text-[13px] text-[#374151] dark:text-slate-300 leading-snug mt-0.5">
                  El cliente elige, ve su escala y el total se calcula solo. A
                  ti te llega armado.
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

        {/* SECTION 4: PLAN FUNDADOR LAUNCH OFFER */}
        <section id="oferta" className="scroll-mt-20 py-7">
          <h2 className="font-display text-xl sm:text-[26px] font-bold tracking-tight text-[#111827] dark:text-white mb-1.5">
            Oferta de lanzamiento
          </h2>
          <p className="text-[15px] text-[#374151] dark:text-slate-400 mb-4.5">
            Plan Fundador, hasta el{' '}
            {fundadorOffer.isAvailable
              ? fundadorOffer.endsAtDateStr || '31 de enero de 2027'
              : '31 de enero de 2027'}
            .
          </p>

          <div className="bg-white dark:bg-slate-900 border-2 border-[#FDE68A] dark:border-amber-500/35 rounded-[22px] p-5.5 sm:p-6">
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

            {/* Clean unboxed typographic metadata strip (replaces pills cleanly) */}
            <div className="mt-4 pt-3.5 border-t border-[#FDE68A] dark:border-amber-500/20 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] font-semibold text-[#6C3C0C] dark:text-amber-300">
              <span>
                Alta hasta el{' '}
                {fundadorOffer.endsAtDateStr || '31 de enero de 2027'}
              </span>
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
              Sin tarjeta internacional. Sin contrato. Se paga por adelantado
              del mes, por Transfermóvil o Enzona.
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-3">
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
        </section>

        {/* SECTION 5: DEMO PREVIEW, SAMPLE TICKET & WHATSAPP BUBBLE */}
        <section id="demo" className="scroll-mt-20 py-7">
          <div className="bg-[#F9F4E8] dark:bg-slate-900 rounded-[18px] p-5 sm:p-6 border border-[#FDE68A] dark:border-amber-500/30">
            <h2 className="font-display text-[19px] sm:text-xl font-bold text-[#111827] dark:text-white mb-1.5">
              Míralo antes de decidir
            </h2>
            <p className="text-[15px] text-[#374151] dark:text-slate-300 mb-4 leading-relaxed">
              Hay tiendas de prueba abiertas. Entra, toca el catálogo y haz un
              pedido sin crear cuenta.
            </p>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                to={`/store/${TRIAL_STORE_SLUG}`}
                className="inline-flex items-center justify-center gap-2 font-bold text-[15px] px-5 py-3 rounded-[14px] border-2 border-[#FDE68A] dark:border-amber-500/40 bg-white/80 dark:bg-slate-800/80 text-[#6C3C0C] dark:text-amber-300 hover:border-[#D97706] transition-colors"
              >
                <span>Ver la tienda de prueba</span>
                <ExternalLink className="h-4 w-4 shrink-0" />
              </Link>

              <Link
                to="/"
                className="inline-flex items-center justify-center gap-1.5 font-semibold text-sm px-4 py-3 rounded-[14px] text-[#6C3C0C] dark:text-amber-300 hover:underline underline-offset-4"
              >
                <StoreIcon className="h-4 w-4 shrink-0" />
                <span>Explorar toda la Plaza</span>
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
      <footer className="bg-[#F9F4E8] dark:bg-slate-900 border-t-2 border-[#FDE68A] dark:border-amber-500/25 mt-4 py-7">
        <div className="max-w-3xl mx-auto px-5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
            <Link to="/" className="inline-flex items-center gap-2">
              {!logoImgFailed ? (
                <img
                  src={landingLogoImg}
                  alt="PaTí Plaza Digital"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoImgFailed(true)}
                  className="h-[34px] w-auto rounded-lg object-contain"
                />
              ) : (
                <span className="inline-flex h-8 px-2.5 items-center justify-center rounded-lg bg-[#D97706] text-white font-display font-bold text-sm">
                  PaTí
                </span>
              )}
            </Link>

            <div className="flex items-center gap-2">
              <VpnStatusButton variant="header" />
              <PWAInstallButton variant="header" />
              <ThemeToggle />
            </div>
          </div>

          <p className="text-[13px] text-[#374151] dark:text-slate-300">
            <Link
              to="/"
              className="font-bold text-[#6C3C0C] dark:text-amber-300 hover:underline underline-offset-4"
            >
              {displayHost}
            </Link>
            {' · '}
            <Link
              to="/nosotros"
              className="font-semibold text-[#6C3C0C] dark:text-amber-300 hover:underline underline-offset-4"
            >
              Sobre nosotros
            </Link>
          </p>

          <p className="text-[13px] text-[#374151] dark:text-slate-300">
            WhatsApp y teléfono:{' '}
            <a
              href={WHATSAPP_DIRECT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[#6C3C0C] dark:text-amber-300 hover:underline underline-offset-4"
            >
              +53 5466 1605
            </a>{' '}
            · lunes a sábado
          </p>

          <p className="text-[13px] text-[#374151] dark:text-slate-400">
            Dirección administrativa: Playa Santa Lucía, Nuevitas, Camagüey.
          </p>

          <p className="pt-2 text-[13px] font-bold text-[#D97706] dark:text-amber-400">
            PaTí, Pa Mí, Pa Todos.
          </p>
        </div>
      </footer>
    </div>
  );
}
