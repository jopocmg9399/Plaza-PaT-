import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Truck, RotateCcw, ShieldCheck, Store } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useStoreSettings } from '../hooks/useStoreSettings';
import { ThemeToggle } from '../components/ThemeToggle';
import SEO from '../components/SEO';

export default function StorePolicyPage() {
  const { storeSlug, policyType } = useParams<{ storeSlug: string; policyType: string }>();
  const { store, settings, loading } = useStoreSettings(storeSlug);

  const s = settings || store?.settings;
  const storeName = s?.name || store?.name || 'Tienda en PaTí';

  const normalizedType = (policyType || 'envios').toLowerCase();

  const meta =
    normalizedType === 'devoluciones'
      ? {
          title: 'Política de Devoluciones y Garantías',
          icon: RotateCcw,
          content:
            s?.policies?.returnPolicy ||
            `En ${storeName} verificamos la calidad y estado de cada producto antes de la entrega. Si algún artículo presenta defectos o no coincide con tu pedido, contáctanos dentro de las primeras 24 horas posteriores a la entrega con tu número de orden para coordinar cambio o devolución.`,
        }
      : normalizedType === 'privacidad'
      ? {
          title: 'Política de Privacidad y Uso de Datos',
          icon: ShieldCheck,
          content:
            s?.policies?.privacyPolicy ||
            `Los datos proporcionados durante tu pedido en ${storeName} (nombre, teléfono, dirección y preferencias) se utilizan exclusivamente para procesar tu compra, coordinar la mensajería y acreditar tus puntos de fidelidad. No vendemos ni compartimos tu información con terceros.`,
        }
      : {
          title: 'Política de Envíos y Entregas',
          icon: Truck,
          content:
            s?.policies?.shippingPolicy ||
            `${storeName} realiza entregas a domicilio según las tarifas y zonas configuradas en la tienda, así como recogida gratuita en el establecimiento. Los horarios y tiempos estimados se coordinan directamente al confirmar el pedido.`,
        };

  const Icon = meta.icon;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-background text-foreground flex flex-col">
      <SEO
        title={`${meta.title} | ${storeName}`}
        description={`Consulta la ${meta.title.toLowerCase()} de ${storeName} en PaTí Plaza Digital.`}
      />
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur-md">
        <div className="max-w-4xl mx-auto h-16 px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-3">
          <div className="min-w-0 flex-1">
            <Link
              to={`/store/${storeSlug || ''}`}
              className="h-9 px-3 rounded-xl bg-muted/70 hover:bg-muted border border-border inline-flex items-center gap-1.5 text-xs font-bold max-w-full min-w-0"
            >
              <ArrowLeft className="h-4 w-4 text-amber-500 shrink-0" />
              <span className="truncate">Volver a {storeName}</span>
            </Link>
          </div>
          <div className="shrink-0">
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-10 space-y-6">
        <Card className="rounded-3xl border border-border shadow-sm">
          <CardHeader className="border-b border-border/60 pb-5">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Icon className="h-6 w-6" />
              </div>
              <div>
                <p className="text-[11px] font-black uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
                  <Store className="h-3.5 w-3.5 text-amber-500" /> {storeName}
                </p>
                <CardTitle className="text-xl sm:text-2xl font-black tracking-tight">{meta.title}</CardTitle>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-6 sm:p-8 space-y-6">
            {loading ? (
              <p className="text-sm text-muted-foreground">Cargando política de la tienda...</p>
            ) : (
              <div className="prose dark:prose-invert max-w-none text-sm sm:text-base leading-relaxed whitespace-pre-line text-foreground/90">
                {meta.content}
              </div>
            )}

            <div className="pt-5 border-t border-border/60 flex flex-wrap gap-2">
              <Button variant={normalizedType === 'envios' ? 'default' : 'outline'} size="sm" className="rounded-xl text-xs font-bold" nativeButton={false} render={<Link to={`/store/${storeSlug}/politicas/envios`} />}>
                Envíos
              </Button>
              <Button variant={normalizedType === 'devoluciones' ? 'default' : 'outline'} size="sm" className="rounded-xl text-xs font-bold" nativeButton={false} render={<Link to={`/store/${storeSlug}/politicas/devoluciones`} />}>
                Devoluciones
              </Button>
              <Button variant={normalizedType === 'privacidad' ? 'default' : 'outline'} size="sm" className="rounded-xl text-xs font-bold" nativeButton={false} render={<Link to={`/store/${storeSlug}/politicas/privacidad`} />}>
                Privacidad
              </Button>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
