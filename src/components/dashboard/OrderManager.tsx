import React, { useEffect, useState, useMemo } from 'react';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../../firebase';
import { Order, OrderStatus } from '../../types';
import {
  getSavedCustomerOrders,
  syncOrderStatusUpdate,
  normalizeOrderStatusLabel
} from '../../utils/orderTracking';
import { getStoreFromOfflineCache } from '../../utils/offlineCache';
import {
  exportDailyOrdersReportPDF,
  filterOrdersForDate,
  getLocalDateKey,
  getOrderTimestampMs
} from '../../utils/pdfExporter';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  ShoppingBag,
  CheckCircle,
  Clock,
  Truck,
  PackageCheck,
  XCircle,
  FileDown,
  Calendar,
  Loader2,
  Printer,
  MapPin
} from 'lucide-react';
import { toast } from 'sonner';
import ThermalTicketModal from '../ThermalTicketModal';

interface OrderManagerProps {
  storeId?: string;
  storeName?: string;
  canPrintThermal?: boolean;
}

const ORDER_STATUS_ACTIONS: { value: OrderStatus; label: string }[] = [
  { value: 'pendiente', label: 'Recibido' },
  { value: 'preparando', label: 'En preparación' },
  { value: 'en_camino', label: 'En camino' },
  { value: 'entregado', label: 'Entregado' },
  { value: 'cancelado', label: 'Cancelado' },
];

export default function OrderManager({ storeId, storeName, canPrintThermal = true }: OrderManagerProps) {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateKey());
  const [viewScope, setViewScope] = useState<'all' | 'day'>('all');
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  const [ticketOrder, setTicketOrder] = useState<any | null>(null);

  const cachedStore = useMemo(
    () => (storeId ? getStoreFromOfflineCache(storeId) : null),
    [storeId]
  );

  const effectiveStoreName = useMemo(() => {
    if (storeName) return storeName;
    if (cachedStore?.name) return cachedStore.name;
    return 'Mi Tienda PaTí';
  }, [storeName, cachedStore]);

  const loadOrders = async () => {
    if (!storeId) return;
    try {
      setLoading(true);
      const localOrders = getSavedCustomerOrders().filter((o) => o.storeId === storeId);
      const mergedMap = new Map<string, any>();
      localOrders.forEach((o) => {
        if (o?.id) mergedMap.set(o.id, o);
      });

      try {
        const q = query(collection(db, 'orders'), where('storeId', '==', storeId));
        const snap = await getDocs(q);
        snap.forEach((d) => {
          mergedMap.set(d.id, { id: d.id, ...d.data() });
        });
      } catch (e) {
        console.warn('Firestore orders deferred, using local orders:', e);
      }

      const list = Array.from(mergedMap.values()).sort((a, b) => {
        return getOrderTimestampMs(b.createdAt) - getOrderTimestampMs(a.createdAt);
      });
      setOrders(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
  }, [storeId]);

  const ordersForSelectedDate = useMemo(
    () => filterOrdersForDate<Order>(orders, selectedDate),
    [orders, selectedDate]
  );

  const displayedOrders = useMemo(
    () => (viewScope === 'day' ? ordersForSelectedDate : orders),
    [viewScope, ordersForSelectedDate, orders]
  );

  const todayRevenueCUP = useMemo(
    () =>
      ordersForSelectedDate
        .filter((o) => o.status !== 'cancelado' && o.status !== 'cancelled')
        .reduce((sum, o) => sum + Number(o.totalCUP ?? o.total ?? 0), 0),
    [ordersForSelectedDate]
  );

  const handleDownloadDailyPDF = async () => {
    if (!canPrintThermal) {
      toast.error('Los reportes diarios en PDF están incluidos desde el Plan Estándar. Actualiza tu plan en Configuración → Suscripción.');
      return;
    }
    setIsExportingPDF(true);
    try {
      const res = await exportDailyOrdersReportPDF({
        storeName: effectiveStoreName,
        orders,
        dateKey: selectedDate,
      });
      if (res.ordersIncluded > 0) {
        toast.success(`Reporte PDF descargado con ${res.ordersIncluded} pedido(s) (${res.filename})`);
      } else {
        toast.info(`Reporte PDF generado para ${selectedDate} (0 pedidos registrados en esa fecha)`);
      }
    } catch (err) {
      console.error('Error al generar reporte PDF de pedidos:', err);
      toast.error('No se pudo generar el reporte PDF de pedidos.');
    } finally {
      setIsExportingPDF(false);
    }
  };

  const updateStatus = async (orderId: string, orderNumber: string | undefined, status: OrderStatus) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status } : o))
    );
    try {
      await syncOrderStatusUpdate(orderId, orderNumber, status);
      const info = normalizeOrderStatusLabel(status);
      toast.success(`Pedido actualizado a "${info.label}"`);
    } catch {
      toast.error('Error al actualizar pedido');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-foreground">
            Bandeja de Pedidos
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Supervisa pedidos entrantes, avanza el estado de preparación/envío y descarga el reporte PDF diario.
          </p>
        </div>

        {/* Barra de Reporte Diario en PDF */}
        <div className="flex flex-wrap items-center gap-2 bg-card border border-border rounded-2xl p-2 shadow-xs">
          <div className="flex items-center gap-1.5 bg-muted/60 border border-border rounded-xl px-2.5 h-9">
            <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <input
              type="date"
              aria-label="Fecha del reporte de pedidos"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              className="bg-transparent text-xs font-bold text-foreground focus:outline-none cursor-pointer"
            />
          </div>

          <div className="flex items-center gap-1 bg-muted/50 p-0.5 rounded-xl border border-border">
            <Button
              type="button"
              size="sm"
              variant={viewScope === 'all' ? 'default' : 'ghost'}
              onClick={() => setViewScope('all')}
              className="h-8 px-2.5 rounded-lg text-[11px] font-bold"
            >
              Todos ({orders.length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={viewScope === 'day' ? 'default' : 'ghost'}
              onClick={() => setViewScope('day')}
              className="h-8 px-2.5 rounded-lg text-[11px] font-bold"
            >
              Del día ({ordersForSelectedDate.length})
            </Button>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={handleDownloadDailyPDF}
            disabled={isExportingPDF || loading}
            className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs gap-1.5 shadow-sm cursor-pointer"
          >
            {isExportingPDF ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5" />
            )}
            <span>
              {isExportingPDF
                ? 'Generando PDF...'
                : canPrintThermal
                ? `Reporte PDF del Día (${ordersForSelectedDate.length})`
                : `Reporte PDF (Estándar)`}
            </span>
          </Button>
        </div>
      </div>

      {/* Mini resumen del día seleccionado */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className="p-3.5 border border-border bg-card flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase text-muted-foreground block">
              Pedidos ({selectedDate === getLocalDateKey() ? 'Hoy' : selectedDate})
            </span>
            <span className="text-xl font-black text-foreground">{ordersForSelectedDate.length}</span>
          </div>
          <ShoppingBag className="w-5 h-5 text-primary opacity-75" />
        </Card>
        <Card className="p-3.5 border border-border bg-card flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase text-muted-foreground block">
              Ventas Válidas del Día
            </span>
            <span className="text-xl font-black text-emerald-600 dark:text-emerald-400">
              ${todayRevenueCUP.toLocaleString()} CUP
            </span>
          </div>
          <CheckCircle className="w-5 h-5 text-emerald-500 opacity-75" />
        </Card>
        <Card className="p-3.5 border border-border bg-card flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase text-muted-foreground block">
              Total Histórico
            </span>
            <span className="text-xl font-black text-foreground">{orders.length}</span>
          </div>
          <Clock className="w-5 h-5 text-amber-500 opacity-75" />
        </Card>
      </div>

      <div className="space-y-3">
        {loading && orders.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8 text-center">Cargando pedidos...</p>
        ) : displayedOrders.length === 0 ? (
          <div className="text-center py-12 bg-muted/20 border border-dashed rounded-2xl">
            <ShoppingBag className="w-10 h-10 text-muted-foreground/50 mx-auto mb-2" />
            <p className="text-sm font-semibold text-foreground">
              {viewScope === 'day'
                ? `No hay pedidos registrados para el ${selectedDate}`
                : 'Aún no hay pedidos registrados'}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {viewScope === 'day'
                ? 'Puedes cambiar la fecha arriba, ver todos los pedidos o descargar el acta diaria en PDF.'
                : 'Los nuevos pedidos de los clientes aparecerán aquí automáticamente.'}
            </p>
          </div>
        ) : (
          displayedOrders.map((ord) => {
            const statusMeta = normalizeOrderStatusLabel(ord.status);
            return (
              <Card key={ord.id} className="p-4 border border-border">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-black text-primary bg-primary/10 px-2 py-0.5 rounded-md">
                        {ord.orderNumber || `#${ord.id.slice(0, 8).toUpperCase()}`}
                      </span>
                      <Badge variant="outline" className="capitalize text-[10px] font-bold">
                        {statusMeta.label}
                      </Badge>
                      {ord.couponCode && (
                        <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20 text-[10px]">
                          Cupón: {ord.couponCode}
                        </Badge>
                      )}
                      {ord.loyaltyPointsUsed > 0 && (
                        <Badge className="bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20 text-[10px]">
                          Canje: {ord.loyaltyPointsUsed} pts (-${ord.loyaltyDiscountCUP || 0} CUP)
                        </Badge>
                      )}
                    </div>
                    <h4 className="font-bold text-foreground text-sm">
                      {ord.customerName || 'Cliente'} • {ord.customerPhone || 'Sin teléfono'}
                    </h4>
                    <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-2">
                      <span>{ord.customerAddress || 'Recogida en tienda'} • {Array.isArray(ord.items) ? ord.items.length : 0} ítem(s)</span>
                      {ord.deliveryDistanceKm ? (
                        <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-500/10 px-1.5 py-0.5 rounded">
                          {ord.deliveryDistanceKm} km
                        </span>
                      ) : null}
                      {ord.deliveryZoneName ? (
                        <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 px-1.5 py-0.5 rounded">
                          Zona: {ord.deliveryZoneName}
                        </span>
                      ) : null}
                      {ord.customerCoordinates?.lat && ord.customerCoordinates?.lng ? (
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${ord.customerCoordinates.lat},${ord.customerCoordinates.lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                        >
                          <MapPin className="w-3 h-3" />
                          Ver GPS en Mapa
                        </a>
                      ) : null}
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="sm:text-right">
                      <span className="text-lg font-black text-foreground block">
                        ${(ord.totalCUP ?? ord.total ?? 0).toLocaleString()} CUP
                      </span>
                      {ord.paymentCurrency && ord.convertedTotal ? (
                        <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 block">
                          Pago global: {ord.convertedTotal} {ord.paymentCurrency}
                        </span>
                      ) : null}
                      <span className="text-[10px] text-muted-foreground">
                        {ord.paymentMethod || 'Efectivo'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (!canPrintThermal) {
                            toast.error('Los tickets térmicos 58mm/80mm están disponibles desde el Plan Estándar. Actívalo en Configuración → Suscripción.');
                            return;
                          }
                          setTicketOrder(ord);
                        }}
                        className="text-[11px] h-8 px-2.5 rounded-xl border-amber-500/30 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 font-bold gap-1"
                        title={canPrintThermal ? 'Imprimir ticket térmico de 58mm o 80mm' : 'Disponible desde Plan Estándar'}
                      >
                        <Printer className="w-3 h-3" />
                        <span>{canPrintThermal ? 'Ticket' : 'Ticket (Estándar)'}</span>
                      </Button>
                      {ORDER_STATUS_ACTIONS.map((act) => {
                        const isCurrent = (ord.status || 'pendiente') === act.value;
                        return (
                          <Button
                            key={act.value}
                            size="sm"
                            variant={isCurrent ? 'default' : 'outline'}
                            onClick={() => updateStatus(ord.id, ord.orderNumber, act.value)}
                            className={`text-[11px] h-8 px-2.5 rounded-xl ${
                              isCurrent && act.value === 'entregado'
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                : isCurrent && act.value === 'cancelado'
                                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                : ''
                            }`}
                          >
                            {act.value === 'pendiente' && <Clock className="w-3 h-3 mr-1" />}
                            {act.value === 'preparando' && <PackageCheck className="w-3 h-3 mr-1" />}
                            {act.value === 'en_camino' && <Truck className="w-3 h-3 mr-1" />}
                            {act.value === 'entregado' && <CheckCircle className="w-3 h-3 mr-1" />}
                            {act.value === 'cancelado' && <XCircle className="w-3 h-3 mr-1" />}
                            {act.label}
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </Card>
            );
          })
        )}
      </div>

      <ThermalTicketModal
        isOpen={Boolean(ticketOrder)}
        onClose={() => setTicketOrder(null)}
        order={ticketOrder}
        storeSettings={cachedStore?.settings}
        storeName={effectiveStoreName}
      />
    </div>
  );
}

