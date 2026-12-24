import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { 
  ArrowLeft, 
  Store, 
  ShieldCheck, 
  Sparkles, 
  Users, 
  HeartHandshake, 
  Phone, 
  MessageCircle, 
  Mail, 
  MapPin, 
  Zap, 
  CheckCircle2, 
  TrendingUp, 
  Package, 
  Globe, 
  Scale, 
  HelpCircle,
  ExternalLink,
  ChevronRight,
  Send,
  Building2,
  Facebook
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import PlatformLogo, { PaTiEmblem } from '../components/PlatformLogo';
import { ThemeToggle } from '../components/ThemeToggle';
import SEO from '../components/SEO';
import { toast } from 'sonner';

interface PlatformAboutSettings {
  name: string;
  description: string;
  aboutMission?: string;
  aboutStory?: string;
  aboutValues?: string;
  supportPhone?: string;
  supportWhatsapp?: string;
  supportTelegram?: string;
  supportEmail?: string;
  supportAddress?: string;
  socialFacebook?: string;
  logo?: string;
  banner?: string;
}

const OFFICIAL_EMAIL = 'ventasymercadeo.pati@gmail.com';
const OFFICIAL_WHATSAPP = '+5354661605';
const OFFICIAL_FACEBOOK = 'https://www.facebook.com/VentasyMercadeo.PaTi?mibextid=ZbWKwL';

const DEFAULT_SETTINGS: PlatformAboutSettings = {
  name: 'PaTí - Plaza de Comercio Digital Soberano',
  description: 'Plataforma comunitaria de comercio electrónico diseñada por y para el pueblo cubano.',
  aboutMission: 'Conectar a bodegas locales, emprendedores, campesinos y familias cubanas a través de una plaza digital resiliente, con soberanía de datos, navegación de ultrabajo consumo (ETECSA) y protección actuarial de precios justos.',
  aboutStory: 'PaTí nace de la necesidad real de los comercios y hogares cubanos de acceder a una herramienta digital rápida, sin bloqueos externos, que funcione incluso cuando falla la conexión a internet. Creemos en una economía de beneficio mutuo: si tu negocio prospera y las familias compran a precios transparentes, Cuba avanza.',
  aboutValues: 'Soberanía tecnológica local, transparencia de precios, protección del margen del comerciante sin especulación, y atención cercana basada en la confianza y el respeto.',
  supportPhone: '+53 5466-1605',
  supportWhatsapp: '+53 5466-1605',
  supportTelegram: '@PaTiSoporteOficial',
  supportEmail: OFFICIAL_EMAIL,
  supportAddress: 'Calle Línea y L, Vedado, Plaza de la Revolución, La Habana, Cuba',
  socialFacebook: OFFICIAL_FACEBOOK,
};

export default function AboutUs() {
  const navigate = useNavigate();
  const [settings, setSettings] = useState<PlatformAboutSettings>(() => {
    try {
      const raw = localStorage.getItem('pati_platform_settings');
      if (raw) {
        return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
      }
    } catch {}
    return DEFAULT_SETTINGS;
  });

  const [inquiryText, setInquiryText] = useState('');
  const [inquiryName, setInquiryName] = useState('');

  useEffect(() => {
    // Cargar ajustes del servidor si están disponibles
    fetch('/api/platform-settings')
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data && typeof data === 'object') {
          setSettings(prev => ({ ...prev, ...data }));
        }
      })
      .catch(() => {});
  }, []);

  const publicEmail =
    settings.supportEmail && settings.supportEmail.trim().toLowerCase() !== 'jopocmg9399@gmail.com'
      ? settings.supportEmail.trim()
      : OFFICIAL_EMAIL;
  const publicFacebook = settings.socialFacebook?.trim() || OFFICIAL_FACEBOOK;
  const publicWhatsapp = settings.supportWhatsapp || settings.supportPhone || OFFICIAL_WHATSAPP;

  const handleSendWhatsAppInquiry = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = publicWhatsapp.replace(/[^0-9]/g, '');
    const message = `Hola equipo de PaTí. Mi nombre es ${inquiryName.trim() || 'un usuario/comerciante'}. Tengo una consulta/sugerencia sobre la plataforma: ${inquiryText.trim() || 'Deseo más información sobre cómo abrir mi tienda o comprar.'}`;
    const url = `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
    toast.success('Abriendo WhatsApp oficial de soporte...');
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-background text-foreground flex flex-col selection:bg-amber-500 selection:text-slate-950">
      <SEO 
        title="Nosotros - PaTí Plaza Digital Cubana"
        description="Conoce la misión, soberanía tecnológica, valores de comercio justo y canales de atención de PaTí para el pueblo cubano."
      />

      {/* TOP HEADER CON RETORNO CLARO A PLAZA O PANTALLA ANTERIOR */}
      <header className="sticky top-0 z-40 bg-background/95 backdrop-blur-md border-b border-border shadow-xs">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 sm:h-20 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            {/* RETORNO PRINCIPAL: Botón visible para regresar */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (window.history.length > 1) {
                  navigate(-1);
                } else {
                  navigate('/');
                }
              }}
              className="rounded-xl sm:rounded-2xl font-bold text-xs h-9 sm:h-11 px-2.5 sm:px-4 bg-muted/50 hover:bg-muted text-foreground border-border/80 gap-1 sm:gap-1.5 transition-all active:scale-95 shadow-xs shrink-0"
              title="Volver a la pantalla anterior"
            >
              <ArrowLeft className="h-4 w-4 text-amber-500 shrink-0" />
              <span className="hidden sm:inline">Volver</span>
            </Button>

            <PlatformLogo variant="default" size="sm" to="/plaza" />
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Link to="/plaza">
              <Button 
                variant="ghost" 
                size="sm"
                className="hidden sm:flex rounded-xl text-xs font-bold gap-1 text-muted-foreground hover:text-foreground"
              >
                <Store className="h-3.5 w-3.5" />
                Explorar Plaza
              </Button>
            </Link>
            <ThemeToggle />
            <Link to="/store/bodega-criolla-vedado-prueba">
              <Button 
                className="rounded-xl sm:rounded-2xl font-black text-[11px] sm:text-xs h-9 sm:h-11 px-2.5 sm:px-5 bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-md shadow-amber-500/20 active:scale-95 transition-all gap-1.5 whitespace-nowrap"
              >
                <Store className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Ver Tienda Demo</span>
                <span className="sm:hidden">Tienda</span>
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* HERO SECTION ESTIMULANTE */}
      <main className="flex-1">
        <section className="relative overflow-hidden pt-20 pb-12 sm:py-20 bg-gradient-to-b from-amber-500/10 via-background to-background border-b border-border">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 text-center space-y-6">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs sm:text-sm font-black uppercase tracking-wider animate-in fade-in duration-500">
              <Sparkles className="h-4 w-4 text-amber-500" />
              <span>Por y Para el Pueblo Cubano • Soberanía Digital</span>
            </div>

            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight text-foreground leading-[1.1]">
              Comercio Digital que Hace Fuerte a la Familia y al Comercio Local
            </h1>

            <p className="text-base sm:text-xl text-muted-foreground max-w-3xl mx-auto leading-relaxed">
              {settings.description || DEFAULT_SETTINGS.description}
            </p>

            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <a 
                href={`https://api.whatsapp.com/send?phone=${(settings.supportWhatsapp || '+5354661605').replace(/[^0-9]/g, '')}&text=${encodeURIComponent('Hola equipo de PaTí, deseo información sobre la plataforma.')}`}
                target="_blank"
                rel="noreferrer"
              >
                <Button 
                  size="lg"
                  className="rounded-2xl h-12 sm:h-14 px-6 sm:px-8 font-black text-sm bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-600/20 gap-2 active:scale-95 transition-all"
                >
                  <MessageCircle className="h-5 w-5" />
                  <span>Contactar por WhatsApp Oficial</span>
                </Button>
              </a>

              <Link to="/vender">
                <Button 
                  size="lg"
                  variant="outline"
                  className="rounded-2xl h-12 sm:h-14 px-6 sm:px-8 font-black text-sm border-2 border-amber-500/40 text-foreground hover:bg-amber-500/10 gap-2 active:scale-95 transition-all"
                >
                  <Store className="h-5 w-5 text-amber-500" />
                  <span>Abrir Mi Tienda en PaTí</span>
                </Button>
              </Link>
            </div>
          </div>
        </section>

        {/* 4 PILARES DE SOBERANÍA Y VALORES */}
        <section className="py-12 sm:py-16 max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center space-y-3 mb-10">
            <h2 className="text-2xl sm:text-3xl font-black text-foreground">
              ¿Por qué PaTí es Diferente?
            </h2>
            <p className="text-sm sm:text-base text-muted-foreground max-w-2xl mx-auto">
              Nuestra plataforma no depende de servidores inaccesibles ni pasarelas extranjeras que rechazan a Cuba. Diseñamos tecnología local para el día a día cubano.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <Card className="rounded-3xl border-border bg-card shadow-xs hover:shadow-md transition-all">
              <CardContent className="p-6 space-y-3">
                <div className="h-12 w-12 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <Zap className="h-6 w-6" />
                </div>
                <h3 className="font-black text-base text-foreground">Ahorro de Megas ETECSA</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Compresión inteligente de imágenes y arquitectura offline. Consulta catálogos y haz pedidos consumiendo una fracción mínima de saldo de datos móviles.
                </p>
              </CardContent>
            </Card>

            <Card className="rounded-3xl border-border bg-card shadow-xs hover:shadow-md transition-all">
              <CardContent className="p-6 space-y-3">
                <div className="h-12 w-12 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Scale className="h-6 w-6" />
                </div>
                <h3 className="font-black text-base text-foreground">Precios Justos y Margen Protegido</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Algoritmo financiero que garantiza que el dueño nunca venda por debajo de su costo de reposición, erradicando la especulación desmedida.
                </p>
              </CardContent>
            </Card>

            <Card className="rounded-3xl border-border bg-card shadow-xs hover:shadow-md transition-all">
              <CardContent className="p-6 space-y-3">
                <div className="h-12 w-12 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <Package className="h-6 w-6" />
                </div>
                <h3 className="font-black text-base text-foreground">Mayoreo y Ahorro Familiar</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Escalas de precios transparentes y decrecientes por cantidad y empaque. Cuanto más volumen compras, más economizas por unidad.
                </p>
              </CardContent>
            </Card>

            <Card className="rounded-3xl border-border bg-card shadow-xs hover:shadow-md transition-all">
              <CardContent className="p-6 space-y-3">
                <div className="h-12 w-12 rounded-2xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                  <HeartHandshake className="h-6 w-6" />
                </div>
                <h3 className="font-black text-base text-foreground">"Nosotros Ganamos Si Tú Ganas"</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Cero costos ocultos ni mensualidades asfixiantes. Nuestra comisión es justa y ligada al éxito comercial real de cada emprendedor.
                </p>
              </CardContent>
            </Card>
          </div>
        </section>

        {/* NUESTRA HISTORIA & MISIÓN */}
        <section className="py-12 bg-muted/30 border-y border-border">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-8">
            <div className="space-y-4">
              <Badge className="bg-amber-500/20 text-amber-700 dark:text-amber-300 border-none font-bold text-xs uppercase px-3 py-1">
                Nuestra Razón de Ser
              </Badge>
              <h2 className="text-2xl sm:text-3xl font-black text-foreground">
                Misión y Compromiso Social
              </h2>
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed whitespace-pre-line">
                {settings.aboutMission || DEFAULT_SETTINGS.aboutMission}
              </p>
            </div>

            <div className="space-y-4 pt-4 border-t border-border/60">
              <h3 className="text-xl font-bold text-foreground">
                Nuestra Historia
              </h3>
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed whitespace-pre-line">
                {settings.aboutStory || DEFAULT_SETTINGS.aboutStory}
              </p>
            </div>
          </div>
        </section>

        {/* CANALES OFICIALES DE ATENCIÓN Y CONTACTO */}
        <section className="py-12 sm:py-16 max-w-5xl mx-auto px-4 sm:px-6">
          <div className="text-center space-y-3 mb-10">
            <h2 className="text-2xl sm:text-3xl font-black text-foreground">
              Generales y Contactos Oficiales
            </h2>
            <p className="text-sm sm:text-base text-muted-foreground max-w-xl mx-auto">
              Estamos a tu entera disposición para resolver cualquier duda, trámite de afiliación o soporte técnico directo.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Tarjeta de Contactos Directos */}
            <Card className="rounded-3xl border-border bg-card shadow-xs">
              <CardContent className="p-6 sm:p-8 space-y-5">
                <h3 className="text-lg font-black text-foreground flex items-center gap-2">
                  <Phone className="h-5 w-5 text-amber-500" />
                  Atención Inmediata
                </h3>

                <div className="space-y-4 text-sm">
                  <div className="flex items-start gap-3">
                    <MessageCircle className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-foreground block">WhatsApp Oficial de Soporte:</span>
                      <a 
                        href={`https://api.whatsapp.com/send?phone=${(settings.supportWhatsapp || '+5354661605').replace(/[^0-9]/g, '')}`} 
                        target="_blank" 
                        rel="noreferrer"
                        className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline flex items-center gap-1"
                      >
                        {settings.supportWhatsapp || '+53 5466-1605'}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                      <span className="text-xs text-muted-foreground">Atención 24/7 todos los días</span>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <Phone className="h-5 w-5 text-blue-500 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-foreground block">Línea Telefónica Directa:</span>
                      <a 
                        href={`tel:${(settings.supportPhone || OFFICIAL_WHATSAPP).replace(/[^+0-9]/g, '')}`} 
                        className="text-foreground font-semibold hover:underline"
                      >
                        {settings.supportPhone || '+53 5466 1605'}
                      </a>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <Facebook className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="font-bold text-foreground block">Página de Facebook Oficial:</span>
                      <a 
                        href={publicFacebook}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 dark:text-blue-400 font-semibold hover:underline inline-flex items-center gap-1 break-words"
                      >
                        VentasyMercadeo.PaTi
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                      </a>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <Send className="h-5 w-5 text-sky-500 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-foreground block">Canal Telegram Oficial:</span>
                      <span className="text-sky-600 dark:text-sky-400 font-semibold">
                        {settings.supportTelegram || '@PaTiSoporteOficial'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <Mail className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="font-bold text-foreground block">Correo Electrónico Oficial:</span>
                      <a 
                        href={`mailto:${publicEmail}`}
                        className="text-foreground font-semibold hover:underline break-all"
                      >
                        {publicEmail}
                      </a>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <MapPin className="h-5 w-5 text-rose-500 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-foreground block">Sede & Punto de Contacto:</span>
                      <span className="text-xs text-muted-foreground">
                        {settings.supportAddress || DEFAULT_SETTINGS.supportAddress}
                      </span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Formulario Rápido de Dudas y Clarificaciones */}
            <Card className="rounded-3xl border-border bg-card shadow-xs">
              <CardContent className="p-6 sm:p-8 space-y-4">
                <h3 className="text-lg font-black text-foreground flex items-center gap-2">
                  <HelpCircle className="h-5 w-5 text-amber-500" />
                  ¿Dudas, Aclaraciones o Sugerencias?
                </h3>
                <p className="text-xs text-muted-foreground">
                  Escríbenos tu mensaje y te contactaremos de inmediato por WhatsApp con la respuesta oficial.
                </p>

                <form onSubmit={handleSendWhatsAppInquiry} className="space-y-3 pt-2">
                  <div>
                    <label className="text-xs font-bold text-foreground">Tu Nombre o Negocio</label>
                    <input 
                      type="text" 
                      value={inquiryName}
                      onChange={(e) => setInquiryName(e.target.value)}
                      placeholder="Ej: Mario de Plaza / Bodega Central"
                      className="w-full mt-1 px-3 py-2 text-xs rounded-xl border border-border bg-background focus:ring-2 focus:ring-amber-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-foreground">Tu Consulta o Inquietud</label>
                    <textarea 
                      rows={4}
                      value={inquiryText}
                      onChange={(e) => setInquiryText(e.target.value)}
                      placeholder="Escribe aquí tu consulta, aclaración sobre pagos, afiliación o compras..."
                      className="w-full mt-1 px-3 py-2 text-xs rounded-xl border border-border bg-background focus:ring-2 focus:ring-amber-500 outline-none resize-none"
                      required
                    />
                  </div>

                  <Button 
                    type="submit"
                    className="w-full rounded-xl font-black text-xs h-11 bg-emerald-600 hover:bg-emerald-700 text-white gap-2 shadow-sm"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Enviar Consulta por WhatsApp
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        </section>
      </main>

      {/* FOOTER PERSISTENTE CON RETORNO A PLAZA */}
      <footer className="bg-muted/40 border-t border-border py-8 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
          <div className="flex items-center gap-3">
            <PaTiEmblem size={32} />
            <div>
              <p className="text-xs font-black text-foreground">Plaza Digital • Soberanía de Comercio Digital</p>
              <p className="text-[10px] text-muted-foreground">Para toda Cuba • Camagüey, Cuba</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/plaza')}
              className="rounded-xl font-bold text-xs h-9 px-4 border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 gap-1.5"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Volver a la Plaza Central</span>
            </Button>
            <Link to="/store/bodega-criolla-vedado-prueba">
              <Button
                variant="default"
                size="sm"
                className="rounded-xl font-bold text-xs h-9 px-4 bg-slate-900 dark:bg-white text-white dark:text-slate-900"
              >
                <span>Visitar Tienda Oficial</span>
              </Button>
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
