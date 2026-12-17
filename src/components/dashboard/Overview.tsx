import React, { useEffect, useState } from 'react';
import { collection, query, where, getDocs, limit } from 'firebase/firestore';
import { db } from '../../firebase';
import { Store, Order, Product } from '../../types';
import {
  getAllStoresFromOfflineCache,
  getLocalUserStores,
  getProductsFromOfflineCache,
  getStoreFromOfflineCache
} from '../../utils/offlineCache';
import { getSavedCustomerOrders } from '../../utils/orderTracking';
import { exportDailyOrdersReportPDF, getLocalDateKey } from '../../utils/pdfExporter';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  ShoppingCart, Package, DollarSign, TrendingUp,
  Store as StoreIcon, Percent, Box, Calendar, AlertTriangle, ArrowRight, FileDown, Loader2
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import MarketSalesExecutiveChart from './MarketSalesExecutiveChart';
import { getStoreLaunchState, StoreLaunchState } from '../../utils/storeLaunch';

interface OverviewProps {
  platformMode?: boolean;
  storeId?: string;
  storeName?: string;
}

function getTimestampMs(val: any): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof val?.toMillis === 'function') return val.toMillis();
  if (typeof val?.seconds === 'number') return val.seconds * 1000;
  const parsed = new Date(val).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

export default function Overview({ platformMode = false, storeId, storeName }: OverviewProps) {
  const [loading, setLoading] = useState(true);
  const [lowStockThreshold, setLowStockThreshold] = useState(5);
  const [lowStockProducts, setLowStockProducts] = useState<Product[]>([]);
  const [loadedOrders, setLoadedOrders] = useState<Order[]>([]);
  const [storeNamesById, setStoreNamesById] = useState<Record<string, string>>({});
  const [resolvedStoreName, setResolvedStoreName] = useState<string>(storeName || (platformMode ? 'PaTí Plaza Central' : 'Mi Tienda'));
  const [storeLaunchState, setStoreLaunchState] = useState<StoreLaunchState>(() =>
    !platformMode && storeId ? getStoreLaunchState(getStoreFromOfflineCache(storeId)) : 'launched'
  );
  const [isExportingTodayPDF, setIsExportingTodayPDF] = useState(false);
  const [stats, setStats] = useState({
    totalOrders: 0,
    totalProducts: 0,
    totalRevenue: 0,
    totalStores: 0,
    platformCommissions: 0,
    commissionRate: 5,
    pendingCommissions: 0,
    todayOrders: 0,
    todayRevenueCUP: 0,
    todayRevenueMLC: 0,
  });

  useEffect(() => {
    async function loadStats() {
      try {
        setLoading(true);
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);
        const todayMs = startOfToday.getTime();

        if (platformMode) {
          let storesList: Store[] = [];
          try {
            const storesSnap = await getDocs(collection(db, 'stores'));
            storesSnap.forEach((d) => storesList.push({ id: d.id, ...(d.data() as any) }));
          } catch (e) {
            console.warn('Aviso: Consulta Firestore de tiendas en Overview diferida:', e);
          }

          const offlineStores = getAllStoresFromOfflineCache();
          const userLocals = getLocalUserStores();
          const mergedMap = new Map<string, Store>();
          storesList.forEach(s => { if (s?.id) mergedMap.set(s.id, s); });
          offlineStores.forEach(s => { if (s?.id && !mergedMap.has(s.id)) mergedMap.set(s.id, s); });
          userLocals.forEach(s => { if (s?.id && !mergedMap.has(s.id)) mergedMap.set(s.id, s); });
          storesList = Array.from(mergedMap.values());

          const productsSnap = await getDocs(query(collection(db, 'products'), limit(200))).catch(() => ({ size: 0, forEach: () => {} }));
          const ordersSnap = await getDocs(query(collection(db, 'orders'), limit(200))).catch(() => ({ size: 0, forEach: () => {} }));

          let rev = 0;
          let comm = 0;
          let todayOrders = 0;
          let todayRevenueCUP = 0;
          let todayRevenueMLC = 0;
          const seenOrders = new Set<string>();
          const collectedOrders: Order[] = [];
          const namesMap: Record<string, string> = {};
          storesList.forEach((s) => {
            if (s.id) namesMap[s.id] = s.name;
            if (s.slug) namesMap[s.slug] = s.name;
          });

          ordersSnap.forEach((docSnap: any) => {
            const data = { id: docSnap.id, ...docSnap.data() } as Order;
            seenOrders.add(docSnap.id);
            collectedOrders.push(data);
            const orderTotal = data.totalCUP || (data as any).total || 0;
            rev += orderTotal;

            const st = storesList.find((s) => s.id === data.storeId);
            const rate = st?.commissionRate || 5;
            comm += (orderTotal * rate) / 100;

            if (getTimestampMs(data.createdAt) >= todayMs && data.status !== 'cancelado' && data.status !== 'cancelled') {
              todayOrders++;
              todayRevenueCUP += orderTotal;
              todayRevenueMLC += Number(data.totalMLC || 0);
            }
          });

          // Include local saved orders not yet in Firestore
          const localOrders = getSavedCustomerOrders();
          localOrders.forEach((data) => {
            if (seenOrders.has(data.id)) return;
            collectedOrders.push(data as Order);
            const orderTotal = data.totalCUP || data.total || 0;
            rev += orderTotal;
            if (getTimestampMs(data.createdAt) >= todayMs && data.status !== 'cancelado' && data.status !== 'cancelled') {
              todayOrders++;
              todayRevenueCUP += orderTotal;
              todayRevenueMLC += Number(data.totalMLC || 0);
            }
          });

          const settledTotal = storesList.reduce((acc, s) => acc + ((s as any).settledCommissionCUP || 0), 0);

          setStoreNamesById(namesMap);
          setResolvedStoreName('PaTí Plaza Central');
          setLoadedOrders(collectedOrders);
          setStats({
            totalStores: storesList.length,
            totalProducts: productsSnap.size,
            totalOrders: Math.max(ordersSnap.size, seenOrders.size),
            totalRevenue: rev,
            platformCommissions: comm,
            commissionRate: 5,
            pendingCommissions: Math.max(0, comm - settledTotal),
            todayOrders,
            todayRevenueCUP,
            todayRevenueMLC,
          });
        } else if (storeId) {
          const cachedStore = getStoreFromOfflineCache(storeId);
          let rate = cachedStore?.commissionRate || 5;
          let threshold = Number(cachedStore?.settings?.lowStockThreshold) > 0
            ? Number(cachedStore?.settings?.lowStockThreshold)
            : 5;

          const cachedProducts = getProductsFromOfflineCache(storeId);
          const productsMap = new Map<string, Product>();
          cachedProducts.forEach((p) => { if (p?.id) productsMap.set(p.id, p); });

          try {
            const productsSnap = await getDocs(query(collection(db, 'products'), where('storeId', '==', storeId)));
            productsSnap.forEach((d) => {
              productsMap.set(d.id, { id: d.id, ...(d.data() as any) } as Product);
            });
          } catch {}

          const ordersMap = new Map<string, Order>();
          getSavedCustomerOrders()
            .filter((o) => o.storeId === storeId)
            .forEach((o) => { if (o?.id) ordersMap.set(o.id, o); });

          try {
            const ordersSnap = await getDocs(query(collection(db, 'orders'), where('storeId', '==', storeId)));
            ordersSnap.forEach((d) => {
              ordersMap.set(d.id, { id: d.id, ...(d.data() as any) } as Order);
            });
          } catch {}

          let activeName = cachedStore?.name || 'Mi Tienda PaTí';
          let resolvedLaunchState: StoreLaunchState = getStoreLaunchState(cachedStore);
          try {
            const storeSnap = await getDocs(query(collection(db, 'stores'), where('__name__', '==', storeId)));
            storeSnap.forEach((d) => {
              const sData = d.data() as any;
              if (sData.name) activeName = sData.name;
              if (sData.commissionRate) rate = sData.commissionRate;
              if (Number(sData.settings?.lowStockThreshold) > 0) {
                threshold = Number(sData.settings.lowStockThreshold);
              }
              resolvedLaunchState = getStoreLaunchState(sData);
            });
          } catch {}

          setStoreLaunchState(resolvedLaunchState);

          const allProducts = Array.from(productsMap.values());
          const allOrders = Array.from(ordersMap.values());

          let rev = 0;
          let todayOrders = 0;
          let todayRevenueCUP = 0;
          let todayRevenueMLC = 0;

          allOrders.forEach((data) => {
            const orderTotal = data.totalCUP || (data as any).total || 0;
            rev += orderTotal;
            if (getTimestampMs(data.createdAt) >= todayMs && data.status !== 'cancelado' && data.status !== 'cancelled') {
              todayOrders++;
              todayRevenueCUP += orderTotal;
              todayRevenueMLC += Number(data.totalMLC || 0);
            }
          });

          const lowList = allProducts
            .filter((p) => p.active !== false && (p.stock || 0) <= threshold)
            .sort((a, b) => (a.stock || 0) - (b.stock || 0));

          setResolvedStoreName(activeName);
          setLoadedOrders(allOrders);
          setLowStockThreshold(threshold);
          setLowStockProducts(lowList);
          setStats({
            totalStores: 1,
            totalProducts: allProducts.length,
            totalOrders: allOrders.length,
            totalRevenue: rev,
            platformCommissions: (rev * rate) / 100,
            commissionRate: rate,
            pendingCommissions: (rev * rate) / 100,
            todayOrders,
            todayRevenueCUP,
            todayRevenueMLC,
          });
        }
      } catch (e) {
        console.warn('Error loading overview metrics:', e);
      } finally {
        setLoading(false);
      }
    }
    loadStats();
  }, [platformMode, storeId]);

  const handleExportTodayOrdersPDF = async () => {
    setIsExportingTodayPDF(true);
    try {
      const res = await exportDailyOrdersReportPDF({
        storeName: platformMode ? 'PaTí Plaza Central' : resolvedStoreName,
        orders: loadedOrders,
        dateKey: getLocalDateKey(),
        platformMode,
        storeNamesById,
      });
      if (res.ordersIncluded > 0) {
        toast.success(`Reporte PDF de hoy descargado (${res.ordersIncluded} pedidos)`);
      } else {
        toast.info('Reporte PDF de hoy generado (0 pedidos registrados en la fecha actual)');
      }
    } catch (err) {
      console.error('Error al generar PDF de pedidos del día:', err);
      toast.error('No se pudo generar el reporte PDF de pedidos del día.');
    } finally {
      setIsExportingTodayPDF(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-foreground flex items-center gap-2">
            <span>{platformMode ? 'Visión General de la Plaza' : 'Resumen del Negocio'}</span>
            {platformMode ? (
              <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 text-xs font-bold">
                PaTí Cuba
              </Badge>
            ) : (
              <Badge
                className={
                  storeLaunchState === 'draft'
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 text-xs font-bold'
                    : storeLaunchState === 'paused'
                    ? 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30 text-xs font-bold'
                    : storeLaunchState === 'suspended' || storeLaunchState === 'disabled'
                    ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30 text-xs font-bold'
                    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 text-xs font-bold'
                }
              >
                {storeLaunchState === 'draft'
                  ? 'En Preparación'
                  : storeLaunchState === 'paused'
                  ? 'Pausada'
                  : storeLaunchState === 'suspended'
                  ? 'Suspendida'
                  : storeLaunchState === 'disabled'
                  ? 'Inhabilitada'
                  : 'Tienda Activa'}
              </Badge>
            )}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {platformMode
              ? 'Métricas consolidadas de las tiendas alojadas, comisiones por ventas y operaciones en Cuba.'
              : 'Indicadores de tu comercio: ventas de hoy, alertas de inventario, empaques, pedidos y comisiones.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {platformMode && (
            <Link to="commissions">
              <Button variant="outline" className="rounded-xl text-xs font-bold gap-1.5 border-purple-500/30 text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/40">
                <Percent className="w-3.5 h-3.5" />
                Comisiones Tiendas (CSV)
              </Button>
            </Link>
          )}
          <Link to="metrics">
            <Button variant="outline" className="rounded-xl text-xs font-bold gap-1.5 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40">
              <TrendingUp className="w-3.5 h-3.5" />
              Gráficos Recharts
            </Button>
          </Link>
          {platformMode ? (
            <Link to="stores">
              <Button className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold gap-1.5 shadow-sm">
                <StoreIcon className="w-3.5 h-3.5" />
                Gestor de Tiendas
              </Button>
            </Link>
          ) : (
            <Link to="products">
              <Button className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold gap-1.5 shadow-sm">
                <Box className="w-3.5 h-3.5" />
                Gestionar Productos & Empaques
              </Button>
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border border-border bg-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-bold text-muted-foreground uppercase">
              {platformMode ? 'Tiendas Alojadas' : 'Catálogo Activo'}
            </CardTitle>
            {platformMode ? (
              <StoreIcon className="w-4 h-4 text-emerald-600" />
            ) : (
              <Package className="w-4 h-4 text-emerald-600" />
            )}
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-foreground">
              {loading ? '...' : platformMode ? stats.totalStores : stats.totalProducts}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {platformMode ? 'MIPYMES y comercios' : 'Productos con empaques'}
            </p>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-bold text-muted-foreground uppercase">
              Pedidos Recibidos
            </CardTitle>
            <ShoppingCart className="w-4 h-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-foreground">
              {loading ? '...' : stats.totalOrders}
            </div>
            <p className="text-xs text-muted-foreground mt-1">Órdenes procesadas</p>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-bold text-muted-foreground uppercase">
              {platformMode ? 'Ventas en la Red' : 'Ventas Totales'}
            </CardTitle>
            <DollarSign className="w-4 h-4 text-amber-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-foreground">
              {loading ? '...' : `$${stats.totalRevenue.toLocaleString()} CUP`}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {platformMode ? 'Total transaccionado' : 'Ingresos de tu tienda'}
            </p>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-bold text-muted-foreground uppercase">
              {platformMode ? <>Comisiones <span className="normal-case">PaTí</span></> : 'Tasa de Comisión'}
            </CardTitle>
            <Percent className="w-4 h-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
              {loading
                ? '...'
                : platformMode
                ? `$${stats.platformCommissions.toLocaleString()} CUP`
                : `${stats.commissionRate}%`}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {platformMode
                ? `$${stats.pendingCommissions.toLocaleString()} CUP pendientes`
                : `Comisión por venta para PaTí`}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Ventas de Hoy + Alertas de Stock Bajo */}
      <div className={`grid grid-cols-1 ${platformMode ? '' : 'lg:grid-cols-2'} gap-4`}>
        <Card className="border border-emerald-500/25 bg-emerald-500/5">
          <CardHeader className="flex flex-wrap items-center justify-between gap-2 pb-2">
            <div>
              <CardTitle className="text-sm font-black text-foreground flex items-center gap-2">
                <Calendar className="w-4 h-4 text-emerald-600" />
                Ventas y Pedidos de Hoy
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Corte operativo del día actual
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExportTodayOrdersPDF}
                disabled={loading || isExportingTodayPDF}
                className="h-8 px-2.5 rounded-xl text-xs font-bold gap-1.5 border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 cursor-pointer"
              >
                {isExportingTodayPDF ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileDown className="w-3.5 h-3.5" />
                )}
                <span>Reporte PDF Hoy</span>
              </Button>
              {!platformMode && (
                <Link to="orders">
                  <Button variant="ghost" size="sm" className="text-xs font-bold text-emerald-700 dark:text-emerald-300 h-8">
                    Ver pedidos <ArrowRight className="w-3.5 h-3.5 ml-1" />
                  </Button>
                </Link>
              )}
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 pt-1">
            <div className="p-3 rounded-2xl bg-background border border-border">
              <span className="text-[10px] font-bold uppercase text-muted-foreground block">Pedidos Hoy</span>
              <span className="text-2xl font-black text-foreground">{loading ? '...' : stats.todayOrders}</span>
            </div>
            <div className="p-3 rounded-2xl bg-background border border-border">
              <span className="text-[10px] font-bold uppercase text-muted-foreground block">Ingresos Hoy</span>
              <span className="text-xl font-black text-emerald-600 dark:text-emerald-400 block">
                {loading ? '...' : `$${stats.todayRevenueCUP.toLocaleString()} CUP`}
              </span>
              {stats.todayRevenueMLC > 0 && (
                <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                  + ${stats.todayRevenueMLC.toLocaleString()} MLC
                </span>
              )}
            </div>
          </CardContent>
        </Card>

        {!platformMode && (
          <Card className={`border ${lowStockProducts.length > 0 ? 'border-amber-500/40 bg-amber-500/5' : 'border-border bg-card'}`}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <CardTitle className="text-sm font-black text-foreground flex items-center gap-2">
                  <AlertTriangle className={`w-4 h-4 ${lowStockProducts.length > 0 ? 'text-amber-500' : 'text-muted-foreground'}`} />
                  Alertas de Stock Bajo ({lowStockProducts.length})
                </CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Umbral configurado: ≤ {lowStockThreshold} unidades disponibles
                </p>
              </div>
              <Link to="inventory">
                <Button variant="ghost" size="sm" className="text-xs font-bold text-amber-700 dark:text-amber-300 h-8">
                  Reponer <ArrowRight className="w-3.5 h-3.5 ml-1" />
                </Button>
              </Link>
            </CardHeader>
            <CardContent className="pt-1">
              {lowStockProducts.length === 0 ? (
                <div className="p-3 rounded-2xl bg-background border border-border text-xs text-muted-foreground">
                  Todo tu inventario se encuentra por encima del umbral mínimo ({lowStockThreshold} u.).
                </div>
              ) : (
                <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                  {lowStockProducts.slice(0, 5).map((p) => (
                    <div key={p.id} className="flex items-center justify-between p-2 rounded-xl bg-background border border-border text-xs">
                      <span className="font-bold text-foreground truncate pr-2">{p.name}</span>
                      <Badge className={
                        (p.stock || 0) <= 0
                          ? 'bg-rose-500/15 text-rose-600 border-rose-500/30 font-black'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 font-black'
                      }>
                        {(p.stock || 0) <= 0 ? 'Agotado' : `${p.stock} u.`}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Executive Recharts Section */}
      <MarketSalesExecutiveChart
        platformMode={platformMode}
        storeId={storeId}
        storeName={platformMode ? 'PaTí Plaza Global' : (storeName || resolvedStoreName)}
      />

      {/* Quick Action Navigation Panels */}
      <div className="p-6 rounded-2xl border border-border bg-card space-y-3">
        <h3 className="font-bold text-base text-foreground">
          Accesos Rápidos y Administración
        </h3>
        <div className="flex flex-wrap gap-2.5">
          {platformMode ? (
            <>
              <Link to="finance">
                <Button variant="outline" size="sm" className="rounded-xl text-xs font-bold gap-1.5 border-emerald-500/40 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-400">
                  <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
                  Finanzas, Rentabilidad & Comisiones
                </Button>
              </Link>
              <Link to="products">
                <Button variant="outline" size="sm" className="rounded-xl text-xs font-bold gap-1.5 border-amber-500/30 text-amber-600 dark:text-amber-400">
                  <Package className="w-3.5 h-3.5" />
                  Catálogo & Precios por Agrupación
                </Button>
              </Link>
              <Link to="stores">
                <Button variant="outline" size="sm" className="rounded-xl text-xs font-bold gap-1.5 border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
                  <StoreIcon className="w-3.5 h-3.5" />
                  Tiendas & Comisiones
                </Button>
              </Link>
              <Link to="metrics">
                <Button variant="outline" size="sm" className="rounded-xl text-xs font-bold gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5" />
                  Gráficos de Ventas
                </Button>
              </Link>
              <Link to="platform-settings">
                <Button variant="outline" size="sm" className="rounded-xl text-xs font-bold gap-1.5">
                  Ajustes de Plaza PaTí
                </Button>
              </Link>
            </>
          ) : (
            <>
              <Link to="finance">
                <Button variant="outline" size="sm" className="rounded-xl text-xs font-bold gap-1.5 border-emerald-500/40 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-400">
                  <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
                  Finanzas & Rentabilidad Diaria
                </Button>
              </Link>
              <Link to="products">
                <Button variant="outline" size="sm" className="rounded-xl text-xs font-bold gap-1.5 border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
                  <Box className="w-3.5 h-3.5" />
                  Productos & Empaques
                </Button>
              </Link>
              <Link to="orders">
                <Button variant="outline" size="sm" className="rounded-xl text-xs font-bold gap-1.5">
                  <ShoppingCart className="w-3.5 h-3.5" />
                  Bandeja de Pedidos
                </Button>
              </Link>
              <Link to="closing">
                <Button variant="outline" size="sm" className="rounded-xl text-xs font-bold gap-1.5">
                  <DollarSign className="w-3.5 h-3.5 text-amber-500" />
                  Cierre de Día
                </Button>
              </Link>
              <Link to="metrics">
                <Button variant="outline" size="sm" className="rounded-xl text-xs font-bold gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5" />
                  Métricas de Rendimiento
                </Button>
              </Link>
              <Link to="settings">
                <Button variant="outline" size="sm" className="rounded-xl text-xs font-bold gap-1.5">
                  Ajustes de la Tienda
                </Button>
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
