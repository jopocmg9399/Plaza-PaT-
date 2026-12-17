import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, PackageSearch, Search, CheckCircle2, Clock, Truck, PackageCheck, XCircle, Store, MessageCircle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Order } from '../types';
import {
  findOrderForTracking,
  getSavedCustomerOrders,
  normalizeOrderStatusLabel,
} from '../utils/orderTracking';
import { ThemeToggle } from '../components/ThemeToggle';
import PlatformLogo from '../components/PlatformLogo';
import { BrandInlineText } from '../components/BrandInlineText';
import SEO from '../components/SEO';
import { cn } from '../lib/utils';
import { toast } from 'sonner';
import { isDemoOrTrialStore } from '../data/trialStoreData';

const TIMELINE_STEPS = [
  { step: 1, title: 'Recibido', desc: 'La tienda recibió tu pedido', icon: Clock },
  { step: 2, title: 'En preparación', desc: 'Empacando tus productos', icon: PackageCheck },
  { step: 3, title: 'En camino', desc: 'El mensajero va hacia tu dirección', icon: Truck },
  { step: 4, title: 'Entregado', desc: 'Pedido entregado con éxito', icon: CheckCircle2 },
];

export default function TrackOrder() {
  const [searchParams] = useSearchParams();
  const initialOrder = searchParams.get('order') || '';
  const [orderInput, setOrderInput] = useState(initialOrder);
  const [phoneInput, setPhoneInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [trackedOrder, setTrackedOrder] = useState<Order | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [deviceOrders, setDeviceOrders] = useState<Order[]>(() => getSavedCustomerOrders());

  useEffect(() => {
    const refresh = () => setDeviceOrders(getSavedCustomerOrders());
    window.addEventListener('pati_orders_updated', refresh);
    return () => window.removeEventListener('pati_orders_updated', refresh);
  }, []);

  useEffect(() => {
    if (initialOrder && deviceOrders.length > 0 && !trackedOrder) {
      const match = deviceOrders.find(
        (o) =>
          String(o.orderNumber || '').toUpperCase() === initialOrder.toUpperCase() ||
          String(o.id || '').toUpperCase() === initialOrder.toUpperCase()
      );
      if (match) {
        setTrackedOrder(match);
        setOrderInput(match.orderNumber || match.id);
        setPhoneInput(match.customerPhone || '');
      }
    }
  }, [initialOrder, deviceOrders, trackedOrder]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderInput.trim() || !phoneInput.trim()) {
      toast.error('Ingresa el número de orden y el teléfono con el que compraste');
      return;
    }
    setSearching(true);
    setNotFound(false);
    try {
      const result = await findOrderForTracking(orderInput, phoneInput);
      if (result) {
        setTrackedOrder(result);
      } else {
        setTrackedOrder(null);
        setNotFound(true);
      }
    } finally {
      setSearching(false);
    }
  };

  const statusMeta = trackedOrder ? normalizeOrderStatusLabel(trackedOrder.status) : null;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-background text-foreground flex flex-col">
      <SEO
        title="Seguir mi Pedido | PaTí Plaza Digital"
        description="Consulta en tiempo real el estado de tu pedido en cualquier tienda de PaTí usando tu código de orden."
      />
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur-md">
        <div className="max-w-5xl mx-auto h-16 px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <Link
              to="/plaza"
              className="h-9 px-2.5 sm:px-3 rounded-xl bg-muted/70 hover:bg-muted border border-border flex items-center gap-1.5 text-xs font-bold shrink-0"
            >
              <ArrowLeft className="h-4 w-4 text-amber-500 shrink-0" />
              <span>Plaza</span>
            </Link>
            <div className="min-w-0">
              <PlatformLogo variant="default" size="sm" to="/plaza" />
            </div>
          </div>
          <div className="shrink-0">
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 pt-16 pb-10 sm:py-12 space-y-8">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto border border-primary/20">
            <PackageSearch className="h-7 w-7" />
          </div>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight">Seguir mi Pedido</h1>
          <p className="text-sm text-muted-foreground max-w-lg mx-auto">
            Consulta el estado actualizado de tu compra usando tu código de orden (ej. <span className="font-mono font-bold">PATI-261115-1234</span>) y tu teléfono.
          </p>
        </div>

        <Card className="rounded-3xl border border-border shadow-sm">
          <CardContent className="p-5 sm:p-6">
            <form onSubmit={handleSearch} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-5 space-y-1.5">
                <Label htmlFor="track-order-code" className="text-xs font-bold">
                  Número de Orden *
                </Label>
                <Input
                  id="track-order-code"
                  placeholder="Ej. PATI-261115-4821"
                  value={orderInput}
                  onChange={(e) => setOrderInput(e.target.value.toUpperCase())}
                  className="h-11 rounded-xl font-mono font-bold uppercase text-sm"
                />
              </div>
              <div className="sm:col-span-5 space-y-1.5">
                <Label htmlFor="track-order-phone" className="text-xs font-bold">
                  Teléfono del Pedido *
                </Label>
                <Input
                  id="track-order-phone"
                  placeholder="Ej. 52345678"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  className="h-11 rounded-xl text-sm font-semibold"
                />
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" disabled={searching} className="w-full h-11 rounded-xl font-black gap-1.5">
                  <Search className="h-4 w-4" />
                  <span>{searching ? 'Buscando...' : 'Buscar'}</span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {notFound && (
          <Card className="rounded-2xl border-rose-500/30 bg-rose-500/5 p-6 text-center space-y-2">
            <XCircle className="h-8 w-8 text-rose-500 mx-auto" />
            <h3 className="font-black text-base">No encontramos ese pedido</h3>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Verifica que el código de orden y el teléfono coincidan exactamente con los usados al finalizar la compra.
            </p>
          </Card>
        )}

        {trackedOrder && statusMeta && (
          <Card className="rounded-3xl border-2 border-primary/20 shadow-md overflow-hidden">
            <CardHeader className="bg-primary/5 border-b border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                  <BrandInlineText text={trackedOrder.storeName || 'Tienda PaTí'} />
                </p>
                <CardTitle className="text-xl font-black font-mono">
                  #{trackedOrder.orderNumber || trackedOrder.id.substring(0, 8).toUpperCase()}
                </CardTitle>
              </div>
              <Badge
                className={cn(
                  'font-black uppercase text-xs px-3 py-1 rounded-full',
                  statusMeta.step === 0
                    ? 'bg-rose-500/15 text-rose-600 border-rose-500/30'
                    : statusMeta.step === 4
                    ? 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                )}
              >
                {statusMeta.label}
              </Badge>
            </CardHeader>

            <CardContent className="p-6 space-y-6">
              {isDemoOrTrialStore(trackedOrder.storeId || trackedOrder.storeSlug) && (
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-950 dark:text-amber-200 leading-relaxed">
                  <strong>Demo vs. Tienda REAL:</strong> Estás viendo un pedido de demostración guardado en este dispositivo. En una <strong>Tienda REAL</strong>, el comercio actualiza estas etapas desde su Panel y el cliente ve en tiempo real cuándo el pedido pasa a preparación, mensajero en camino y entregado.
                </div>
              )}

              {statusMeta.step === 0 ? (
                <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <XCircle className="h-5 w-5 shrink-0" />
                  <span>Este pedido fue marcado como cancelado. Si tienes dudas, contacta directamente con la tienda.</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  {TIMELINE_STEPS.map((st) => {
                    const Icon = st.icon;
                    const reached = statusMeta.step >= st.step;
                    const active = statusMeta.step === st.step;
                    return (
                      <div
                        key={st.step}
                        className={cn(
                          'p-3.5 rounded-2xl border transition-all',
                          active
                            ? 'bg-primary/10 border-primary shadow-sm'
                            : reached
                            ? 'bg-emerald-500/10 border-emerald-500/30'
                            : 'bg-muted/30 border-border/50 opacity-60'
                        )}
                      >
                        <div className="flex items-center gap-2 mb-1">
                          <Icon
                            className={cn(
                              'h-4 w-4 shrink-0',
                              active ? 'text-primary' : reached ? 'text-emerald-600' : 'text-muted-foreground'
                            )}
                          />
                          <span className="text-xs font-black">{st.title}</span>
                        </div>
                        <p className="text-[11px] text-muted-foreground leading-snug">{st.desc}</p>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs border-t border-border/60 pt-5">
                <div className="space-y-1.5">
                  <h4 className="font-black uppercase text-[10px] tracking-wider text-muted-foreground">Datos de Entrega</h4>
                  <p><strong>Cliente:</strong> {trackedOrder.customerName}</p>
                  <p><strong>Teléfono:</strong> {trackedOrder.customerPhone}</p>
                  <p><strong>Dirección:</strong> {trackedOrder.customerAddress || 'Recogida en tienda'}</p>
                  {trackedOrder.deliveryZoneName && (
                    <p><strong>Zona:</strong> {trackedOrder.deliveryZoneName}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <h4 className="font-black uppercase text-[10px] tracking-wider text-muted-foreground">Productos ({trackedOrder.items?.length || 0})</h4>
                  <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                    {(trackedOrder.items || []).map((it, idx) => (
                      <div key={idx} className="flex justify-between gap-2">
                        <span className="truncate font-semibold">
                          {it.quantity}x {it.name} {it.packagingName ? `(${it.packagingName})` : ''}
                        </span>
                        <span className="font-black whitespace-nowrap">
                          ${(it.price * (it.packagingQuantity || 1) * it.quantity).toLocaleString()} {it.currency}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-border/50 space-y-0.5">
                    {trackedOrder.totalCUP > 0 && (
                      <div className="flex justify-between font-black text-sm">
                        <span>Total CUP:</span>
                        <span>${trackedOrder.totalCUP.toLocaleString()} CUP</span>
                      </div>
                    )}
                    {trackedOrder.totalMLC > 0 && (
                      <div className="flex justify-between font-black text-sm">
                        <span>Total MLC:</span>
                        <span>${trackedOrder.totalMLC.toLocaleString()} MLC</span>
                      </div>
                    )}
                    {trackedOrder.paymentCurrency && trackedOrder.convertedTotal && (
                      <div className="flex justify-between font-black text-xs text-indigo-600 dark:text-indigo-400">
                        <span>Equivalente pagado en {trackedOrder.paymentCurrency}:</span>
                        <span>${trackedOrder.convertedTotal.toLocaleString()} {trackedOrder.paymentCurrency}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                {trackedOrder.storeSlug && (
                  <Button variant="outline" size="sm" className="rounded-xl font-bold gap-1.5" nativeButton={false} render={<Link to={`/store/${trackedOrder.storeSlug}`} />}>
                    <Store className="h-4 w-4 text-primary" />
                    Ir a la tienda
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Recent Device Orders */}
        {deviceOrders.length > 0 && (
          <div className="space-y-3">
            <h2 className="text-sm font-black uppercase tracking-wider text-muted-foreground">
              Pedidos recientes en este dispositivo ({deviceOrders.length})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {deviceOrders.slice(0, 6).map((ord) => {
                const st = normalizeOrderStatusLabel(ord.status);
                return (
                  <Card
                    key={ord.id}
                    onClick={() => {
                      setTrackedOrder(ord);
                      setOrderInput(ord.orderNumber || ord.id);
                      setPhoneInput(ord.customerPhone || '');
                    }}
                    className="rounded-2xl border border-border hover:border-primary/40 cursor-pointer transition-all p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-black text-xs text-primary">
                        #{ord.orderNumber || ord.id.substring(0, 8).toUpperCase()}
                      </span>
                      <Badge variant="secondary" className="text-[10px] font-black uppercase">
                        {st.label}
                      </Badge>
                    </div>
                    <p className="text-xs font-bold text-foreground truncate">{ord.storeName || 'Tienda PaTí'}</p>
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>{ord.items?.length || 0} productos</span>
                      <span className="font-black text-foreground">
                        {ord.totalCUP > 0 ? `$${ord.totalCUP.toLocaleString()} CUP` : `$${(ord.totalMLC || 0).toLocaleString()} MLC`}
                      </span>
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
