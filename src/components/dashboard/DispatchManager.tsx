import React, { useEffect, useState } from 'react';
import { collection, query, where, getDocs, doc, updateDoc, getDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { 
  Truck, CheckCircle2, MapPin, Phone, FileText, AlertTriangle, 
  PackageCheck, Clock, ShieldCheck, Download, RefreshCw, Eye,
  Printer, Navigation
} from 'lucide-react';
import { toast } from 'sonner';
import { exportDispatchInvoicePDF } from '../../utils/pdfExporter';
import { getStoreFromOfflineCache } from '../../utils/offlineCache';
import ThermalTicketModal from '../ThermalTicketModal';
import { Order, Product } from '../../types';

interface DispatchManagerProps {
  storeId?: string;
  storeName?: string;
}

export default function DispatchManager({ storeId, storeName = 'Mi Negocio' }: DispatchManagerProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [productsMap, setProductsMap] = useState<Record<string, Product>>({});
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'pending' | 'in_transit' | 'delivered'>('pending');
  const [selectedOrderForPreDispatch, setSelectedOrderForPreDispatch] = useState<Order | null>(null);
  const [dispatcherName, setDispatcherName] = useState('Mensajería Oficial');
  const [verifierName, setVerifierName] = useState('Administrador de Almacén');
  const [isProcessing, setIsProcessing] = useState(false);
  const [ticketOrder, setTicketOrder] = useState<Order | null>(null);
  const cachedStore = storeId ? getStoreFromOfflineCache(storeId) : null;

  const loadData = async (showToast = false) => {
    if (!storeId) return;
    try {
      setLoading(true);
      if (showToast) {
        toast.info('Consultando pedidos y almacén...', {
          description: 'Sincronizando órdenes e inventario en tiempo real.'
        });
      }
      // 1. Fetch Orders
      const q = query(
        collection(db, 'orders'),
        where('storeId', '==', storeId)
      );
      const snap = await getDocs(q);
      const list: Order[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() } as Order));
      list.sort((a, b) => {
        const timeA = typeof a.createdAt === 'number' ? a.createdAt : (a.createdAt?.toMillis ? a.createdAt.toMillis() : 0);
        const timeB = typeof b.createdAt === 'number' ? b.createdAt : (b.createdAt?.toMillis ? b.createdAt.toMillis() : 0);
        return timeB - timeA;
      });
      setOrders(list);

      // 2. Fetch Products to have live inventory for verification
      const prodQuery = query(collection(db, 'products'), where('storeId', '==', storeId));
      const prodSnap = await getDocs(prodQuery);
      const pMap: Record<string, Product> = {};
      prodSnap.forEach((d) => {
        const prod = { id: d.id, ...d.data() } as Product;
        pMap[d.id] = prod;
        if (prod.name) pMap[prod.name.toLowerCase().trim()] = prod;
      });
      setProductsMap(pMap);

      if (showToast) {
        toast.success('¡Despacho actualizado con éxito!', {
          description: `${list.length} pedidos sincronizados.`
        });
      }
    } catch (e) {
      console.error('Error al cargar órdenes y productos de despacho:', e);
      if (showToast) {
        toast.error('Error al actualizar órdenes de despacho');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(false);
  }, [storeId]);

  const pendingRequests = orders.filter((o) => !o.status || o.status === 'pendiente' || o.status === 'preparando');
  const inTransitDispatches = orders.filter((o) => o.status === 'en_camino');
  const deliveredOrders = orders.filter((o) => o.status === 'entregado');

  const checkItemStock = (item: any) => {
    const key = item.productId || item.name?.toLowerCase().trim();
    const prod = productsMap[key];
    const availableStock = prod?.stock ?? 99;
    const requestedQty = Number(item.quantity) || 1;
    const isAvailable = availableStock >= requestedQty;
    return {
      availableStock,
      requestedQty,
      isAvailable,
    };
  };

  const confirmPreDispatch = async (order: Order) => {
    if (!storeId || !order.id) return;
    try {
      setIsProcessing(true);

      // 1. Deduct stock for all items
      for (const item of order.items || []) {
        const key = item.productId || item.name?.toLowerCase().trim();
        const prod = productsMap[key];
        if (prod && prod.id) {
          const newStock = Math.max(0, (prod.stock || 0) - (Number(item.quantity) || 1));
          try {
            await updateDoc(doc(db, 'products', prod.id), { stock: newStock });
            // Update local map
            setProductsMap((prev) => ({
              ...prev,
              [prod.id]: { ...prod, stock: newStock },
              [prod.name.toLowerCase().trim()]: { ...prod, stock: newStock },
            }));
          } catch (err) {
            console.warn(`No se pudo actualizar stock de ${prod.name}:`, err);
          }
        }
      }

      // 2. Mark order as 'en_camino' with pre-dispatch verification metadata
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'en_camino',
        preDispatchedAt: Date.now(),
        verifiedBy: verifierName,
        dispatcherName: dispatcherName,
      });

      // 3. Emit Factura de Despacho (PDF)
      exportDispatchInvoicePDF(order, storeName, dispatcherName, verifierName);

      toast.success('¡Pre-despacho verificado! Factura de Despacho emitida en PDF y pedido puesto en ruta.');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('pati_products_changed', { detail: { storeId } }));
      }
      
      setOrders((prev) =>
        prev.map((o) => (o.id === order.id ? { ...o, status: 'en_camino' } : o))
      );
      setSelectedOrderForPreDispatch(null);
    } catch (e) {
      console.error(e);
      toast.error('Error al procesar el pre-despacho');
    } finally {
      setIsProcessing(false);
    }
  };

  const markDelivered = async (id: string) => {
    try {
      await updateDoc(doc(db, 'orders', id), { 
        status: 'entregado',
        deliveredAt: Date.now()
      });
      toast.success('Despacho marcado como entregado satisfactoriamente.');
      setOrders((prev) =>
        prev.map((o) => (o.id === id ? { ...o, status: 'entregado' } : o))
      );
    } catch (e) {
      toast.error('Error al actualizar entrega');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-foreground flex items-center gap-2">
            <span>Pre-Despacho & Facturación de Entrega</span>
            <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 text-xs font-bold">
              Control Físico
            </Badge>
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Verifica el stock real en almacén antes de despachar y emite la Factura de Despacho en PDF.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => loadData(true)}
          disabled={loading}
          className="rounded-xl text-xs font-bold gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Actualizando...' : 'Actualizar'}
        </Button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-border pb-2">
        <Button
          variant={activeTab === 'pending' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveTab('pending')}
          className="rounded-xl text-xs font-bold gap-1.5"
        >
          <Clock className="w-3.5 h-3.5" />
          Solicitudes Pendientes ({pendingRequests.length})
        </Button>
        <Button
          variant={activeTab === 'in_transit' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveTab('in_transit')}
          className="rounded-xl text-xs font-bold gap-1.5"
        >
          <Truck className="w-3.5 h-3.5" />
          En Ruta de Despacho ({inTransitDispatches.length})
        </Button>
        <Button
          variant={activeTab === 'delivered' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveTab('delivered')}
          className="rounded-xl text-xs font-bold gap-1.5"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          Entregados ({deliveredOrders.length})
        </Button>
      </div>

      {/* Tab Content: Solicitudes Pendientes (Pre-Despacho) */}
      {activeTab === 'pending' && (
        <div className="space-y-4">
          {loading ? (
            <p className="text-sm text-muted-foreground py-8 text-center">Cargando solicitudes...</p>
          ) : pendingRequests.length === 0 ? (
            <div className="text-center py-12 bg-muted/20 border border-dashed rounded-2xl">
              <PackageCheck className="w-10 h-10 text-muted-foreground/50 mx-auto mb-2" />
              <p className="text-sm font-semibold text-foreground">No hay solicitudes pendientes de pre-despacho</p>
              <p className="text-xs text-muted-foreground mt-1">Todos los pedidos entrantes ya han sido procesados.</p>
            </div>
          ) : (
            pendingRequests.map((ord) => {
              const allStockOk = (ord.items || []).every((it) => checkItemStock(it).isAvailable);
              return (
                <Card key={ord.id} className="p-4 sm:p-5 border border-border bg-card">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-xs text-muted-foreground">
                          #{ord.id?.slice(0, 8).toUpperCase()}
                        </span>
                        <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-600 border-amber-500/30">
                          Solicitud Pendiente
                        </Badge>
                        <Badge variant="outline" className={allStockOk ? "text-[10px] bg-emerald-500/10 text-emerald-600 border-emerald-500/30" : "text-[10px] bg-rose-500/10 text-rose-600 border-rose-500/30"}>
                          {allStockOk ? 'Stock Verificado Disponible' : 'Revisar Existencias'}
                        </Badge>
                      </div>

                      <div>
                        <h4 className="font-bold text-sm text-foreground">
                          {ord.customerName || 'Cliente'} • {ord.customerPhone || 'Sin teléfono'}
                        </h4>
                        <p className="text-xs text-muted-foreground flex items-center flex-wrap gap-2 mt-0.5">
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-emerald-600 shrink-0" />
                            {ord.customerAddress || 'Recogida en tienda'}
                          </span>
                          {ord.deliveryDistanceKm ? (
                            <span className="text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 rounded">
                              {ord.deliveryDistanceKm} km
                            </span>
                          ) : null}
                          {ord.deliveryZoneName ? (
                            <span className="text-[10px] font-bold bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 px-1.5 py-0.5 rounded">
                              {ord.deliveryZoneName}
                            </span>
                          ) : null}
                          {ord.customerCoordinates?.lat && ord.customerCoordinates?.lng ? (
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${ord.customerCoordinates.lat},${ord.customerCoordinates.lng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                            >
                              <Navigation className="w-3 h-3" />
                              Ruta GPS
                            </a>
                          ) : null}
                        </p>
                      </div>

                      {/* Items Preview */}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(ord.items || []).map((it, idx) => {
                          const stockInfo = checkItemStock(it);
                          return (
                            <span 
                              key={idx} 
                              className={`text-[10px] px-2 py-0.5 rounded-md font-medium border ${
                                stockInfo.isAvailable 
                                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-border'
                                  : 'bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-900'
                              }`}
                            >
                              {it.quantity}x {it.name} {stockInfo.isAvailable ? '✓' : '⚠️ Faltan unidades'}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 self-end lg:self-center">
                      <div className="text-right">
                        <span className="text-base font-black text-foreground block">
                          ${(ord.totalCUP || ord.total || 0).toLocaleString()} CUP
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {ord.paymentMethod || 'Efectivo contra entrega'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setTicketOrder(ord)}
                          className="rounded-xl text-xs font-bold gap-1 border-amber-500/30 text-amber-700 dark:text-amber-300"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Ticket
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => setSelectedOrderForPreDispatch(ord)}
                          className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs gap-1.5 rounded-xl shadow-sm"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          Pre-despachar (Verificar Stock)
                        </Button>
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* Tab Content: En Ruta de Despacho */}
      {activeTab === 'in_transit' && (
        <div className="space-y-4">
          {inTransitDispatches.length === 0 ? (
            <div className="text-center py-12 bg-muted/20 border border-dashed rounded-2xl">
              <Truck className="w-10 h-10 text-muted-foreground/50 mx-auto mb-2" />
              <p className="text-sm font-semibold text-foreground">No hay despachos en tránsito</p>
              <p className="text-xs text-muted-foreground mt-1">
                Cuando pre-despaches un pedido y emitas su factura, aparecerá aquí para seguimiento de entrega.
              </p>
            </div>
          ) : (
            inTransitDispatches.map((disp) => (
              <Card key={disp.id} className="p-4 sm:p-5 border border-border bg-card">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <Badge className="bg-blue-500/10 text-blue-600 border-blue-500/30 text-[10px] font-bold">
                        En Camino / Despachado
                      </Badge>
                      <span className="font-mono text-xs text-muted-foreground">
                        #{disp.id?.slice(0, 8).toUpperCase()}
                      </span>
                    </div>

                    <h4 className="font-bold text-sm text-foreground">
                      {disp.customerName || 'Cliente'} ({disp.customerPhone || 'N/A'})
                    </h4>

                    <p className="text-xs text-muted-foreground flex items-center flex-wrap gap-2">
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-emerald-600 shrink-0" />
                        {disp.customerAddress || 'Entrega en tienda'}
                      </span>
                      {disp.customerCoordinates?.lat && disp.customerCoordinates?.lng ? (
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${disp.customerCoordinates.lat},${disp.customerCoordinates.lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                        >
                          <Navigation className="w-3 h-3" />
                          Abrir GPS en Mapa
                        </a>
                      ) : null}
                    </p>

                    <p className="text-[10px] text-muted-foreground">
                      Importe a cobrar: <strong className="text-foreground">${(disp.totalCUP || disp.total || 0).toLocaleString()} CUP</strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setTicketOrder(disp)}
                      className="rounded-xl text-xs font-bold gap-1 border-amber-500/30 text-amber-700 dark:text-amber-300"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Ticket
                    </Button>

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => exportDispatchInvoicePDF(disp, storeName)}
                      className="rounded-xl text-xs font-bold gap-1"
                      title="Descargar Factura de Despacho"
                    >
                      <Download className="w-3.5 h-3.5 text-slate-600" />
                      Factura PDF
                    </Button>

                    <Button
                      size="sm"
                      onClick={() => markDelivered(disp.id!)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1.5 rounded-xl shadow-sm"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Marcar Entregado
                    </Button>
                  </div>
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {/* Tab Content: Entregados */}
      {activeTab === 'delivered' && (
        <div className="space-y-3">
          {deliveredOrders.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">No hay órdenes entregadas aún.</p>
          ) : (
            deliveredOrders.slice(0, 20).map((ord) => (
              <Card key={ord.id} className="p-4 border border-border/70 opacity-90">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span className="font-bold text-sm text-foreground">{ord.customerName}</span>
                      <span className="text-xs font-mono text-muted-foreground">#{ord.id?.slice(0, 8)}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      ${(ord.totalCUP || ord.total || 0).toLocaleString()} CUP • {ord.deliveryMethod === 'delivery' ? 'Domicilio' : 'En Tienda'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setTicketOrder(ord)}
                      className="text-xs font-bold gap-1 rounded-xl"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Ticket
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => exportDispatchInvoicePDF(ord, storeName)}
                      className="text-xs font-bold text-muted-foreground gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Comprobante
                    </Button>
                  </div>
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {/* MODAL DE PRE-DESPACHO Y VERIFICACIÓN DE STOCK */}
      {selectedOrderForPreDispatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-card border-2 border-border rounded-3xl shadow-2xl max-w-xl w-full max-h-[90dvh] overflow-y-auto overflow-x-hidden p-4 sm:p-6 space-y-5 animate-scale-in">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                  <PackageCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-foreground">
                    Verificación de Stock en Almacén
                  </h3>
                  <p className="text-xs text-muted-foreground font-mono">
                    Pedido #{selectedOrderForPreDispatch.id?.slice(0, 8).toUpperCase()}
                  </p>
                </div>
              </div>
              <Badge className="bg-emerald-500/10 text-emerald-600 border-none font-bold text-xs">
                Pre-Despacho
              </Badge>
            </div>

            {/* Checklist of Items */}
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              <span className="text-[10px] font-black uppercase text-muted-foreground tracking-wider">
                Comprobación de Existencias Físicas:
              </span>
              {(selectedOrderForPreDispatch.items || []).map((item, idx) => {
                const stockCheck = checkItemStock(item);
                return (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-3 rounded-xl border border-border bg-muted/30 text-xs"
                  >
                    <div>
                      <h5 className="font-bold text-foreground">{item.name}</h5>
                      <span className="text-muted-foreground text-[11px]">
                        Solicitado: <strong>{stockCheck.requestedQty}</strong> unid. • Stock actual: <strong>{stockCheck.availableStock}</strong>
                      </span>
                    </div>

                    <div>
                      {stockCheck.isAvailable ? (
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-600 bg-emerald-500/10 px-2 py-0.5 rounded-full text-[10px]">
                          <CheckCircle2 className="w-3 h-3" /> Stock OK
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-bold text-rose-600 bg-rose-500/10 px-2 py-0.5 rounded-full text-[10px]">
                          <AlertTriangle className="w-3 h-3" /> Faltante
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Dispatcher and Verifier inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                  Verificado por:
                </label>
                <Input
                  value={verifierName}
                  onChange={(e) => setVerifierName(e.target.value)}
                  className="rounded-xl text-xs h-9"
                  placeholder="Nombre de quien revisa"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                  Mensajero / Repartidor:
                </label>
                <Input
                  value={dispatcherName}
                  onChange={(e) => setDispatcherName(e.target.value)}
                  className="rounded-xl text-xs h-9"
                  placeholder="Nombre del mensajero"
                />
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-col-reverse sm:flex-row flex-wrap items-stretch sm:items-center gap-2 pt-3 border-t border-border">
              <Button
                variant="outline"
                onClick={() => setSelectedOrderForPreDispatch(null)}
                className="flex-1 min-h-10 h-auto py-2 rounded-xl text-xs font-bold"
              >
                Cancelar
              </Button>

              <Button
                disabled={isProcessing}
                onClick={() => confirmPreDispatch(selectedOrderForPreDispatch)}
                className="flex-1 min-h-10 h-auto py-2 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black uppercase tracking-wider gap-1.5 shadow-md shadow-emerald-600/20 whitespace-normal text-center"
              >
                <FileText className="w-4 h-4 shrink-0" />
                <span>{isProcessing ? 'Procesando...' : 'Emitir Factura PDF & Despachar'}</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      <ThermalTicketModal
        isOpen={Boolean(ticketOrder)}
        onClose={() => setTicketOrder(null)}
        order={ticketOrder}
        storeSettings={cachedStore?.settings}
        storeName={storeName}
      />
    </div>
  );
}

