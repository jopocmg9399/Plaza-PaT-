import React, { useEffect, useState, useMemo } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../../firebase';
import { Order, Store } from '../../types';
import { getAllStoresFromOfflineCache } from '../../utils/offlineCache';
import { exportSalesMetricsCSV } from '../../utils/csvExporter';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { 
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, 
  CartesianGrid, AreaChart, Area, Legend, LineChart, Line, ComposedChart
} from 'recharts';
import { 
  TrendingUp, Calendar, DollarSign, Download, RefreshCw, 
  ShoppingBag, Percent, ArrowUpRight, Filter, Sparkles, Building2, Layers
} from 'lucide-react';
import { toast } from 'sonner';

interface MarketSalesExecutiveChartProps {
  platformMode?: boolean;
  storeId?: string;
  storeName?: string;
}

interface DailySalesBucket {
  dateKey: string;
  date: string;
  label: string;
  ventas: number;
  comisiones: number;
  neto: number;
  pedidos: number;
  ticketPromedio: number;
}

interface MonthlySalesBucket {
  monthKey: string;
  mes: string;
  label: string;
  ventas: number;
  comisiones: number;
  neto: number;
  pedidos: number;
  ticketPromedio: number;
}

export default function MarketSalesExecutiveChart({
  platformMode = true,
  storeId,
  storeName
}: MarketSalesExecutiveChartProps) {
  const effectiveTitleName = storeName || (platformMode ? 'PaTí Plaza Global' : 'Mi Tienda');
  const [orders, setOrders] = useState<Order[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  
  // UI Controls
  const [periodTab, setPeriodTab] = useState<'daily' | 'monthly' | 'both'>('daily');
  const [daysRange, setDaysRange] = useState<7 | 14 | 30>(14);
  const [selectedCurrency, setSelectedCurrency] = useState<'CUP' | 'MLC'>('CUP');

  // Load orders and stores from Firestore
  const fetchData = async () => {
    try {
      setLoading(true);
      
      // 1. Fetch stores
      let storeList: Store[] = [];
      try {
        const storeSnap = await getDocs(collection(db, 'stores'));
        storeSnap.forEach(d => storeList.push({ id: d.id, ...(d.data() as any) }));
      } catch (err) {
        console.warn('Aviso leyendo tiendas:', err);
      }
      const offlineStores = getAllStoresFromOfflineCache();
      const sMap = new Map<string, Store>();
      storeList.forEach(s => sMap.set(s.id, s));
      offlineStores.forEach(s => { if (!sMap.has(s.id)) sMap.set(s.id, s); });
      setStores(Array.from(sMap.values()));

      // 2. Fetch orders
      let ordList: Order[] = [];
      try {
        const ordRef = collection(db, 'orders');
        let snap;
        if (!platformMode && storeId) {
          const q = query(ordRef, where('storeId', '==', storeId));
          snap = await getDocs(q);
        } else {
          snap = await getDocs(ordRef);
        }
        snap.forEach(d => ordList.push({ id: d.id, ...(d.data() as any) }));
      } catch (err) {
        console.warn('Aviso leyendo órdenes:', err);
      }

      setOrders(ordList);
    } catch (e) {
      console.error('Error cargando analíticas de mercado:', e);
      toast.error('Error al cargar datos del mercado');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [platformMode, storeId]);

  // Helper to parse order timestamp
  const parseOrderDate = (raw: any): Date => {
    if (!raw) return new Date();
    if (typeof raw === 'number') return new Date(raw);
    if (raw.toMillis && typeof raw.toMillis === 'function') return new Date(raw.toMillis());
    if (raw.seconds) return new Date(raw.seconds * 1000);
    const d = new Date(raw);
    return isNaN(d.getTime()) ? new Date() : d;
  };

  // Build store commission map
  const storeCommissionMap = useMemo(() => {
    const map = new Map<string, number>();
    stores.forEach((st) => {
      map.set(st.id, st.commissionRate ?? st.settings?.commissionRate ?? 5);
    });
    return map;
  }, [stores]);

  // 1. GROUP ORDERS BY DAY
  const dailyData = useMemo<DailySalesBucket[]>(() => {
    const now = new Date();
    const buckets: Map<string, DailySalesBucket> = new Map();

    // Create days array backwards
    for (let i = daysRange - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dateKey = d.toISOString().slice(0, 10); // YYYY-MM-DD
      const label = d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
      buckets.set(dateKey, {
        dateKey,
        date: label,
        label,
        ventas: 0,
        comisiones: 0,
        neto: 0,
        pedidos: 0,
        ticketPromedio: 0
      });
    }

    // Populate with real orders
    orders.forEach((ord) => {
      const ordDate = parseOrderDate(ord.createdAt);
      const dateKey = ordDate.toISOString().slice(0, 10);
      if (!buckets.has(dateKey)) return;

      const bucket = buckets.get(dateKey)!;
      const rate = storeCommissionMap.get(ord.storeId) || 5;
      const amount = selectedCurrency === 'CUP' 
        ? (ord.totalCUP || ord.total || 0) 
        : (ord.totalMLC || 0);

      const comm = (amount * rate) / 100;

      bucket.ventas += amount;
      bucket.comisiones += comm;
      bucket.neto += (amount - comm);
      bucket.pedidos += 1;
    });

    // Keep real $0 figures when no orders exist yet (never inject fake platform-wide estimates)

    // Finalize averages
    return Array.from(buckets.values()).map(b => ({
      ...b,
      ticketPromedio: b.pedidos > 0 ? Math.round(b.ventas / b.pedidos) : 0
    }));
  }, [orders, daysRange, selectedCurrency, storeCommissionMap]);

  // 2. GROUP ORDERS BY MONTH
  const monthlyData = useMemo<MonthlySalesBucket[]>(() => {
    const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const currentYear = new Date().getFullYear();
    const buckets: Map<string, MonthlySalesBucket> = new Map();

    // Prepare last 6 months
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const mIdx = d.getMonth();
      const y = d.getFullYear();
      const monthKey = `${y}-${String(mIdx + 1).padStart(2, '0')}`;
      const label = `${months[mIdx]} ${y}`;
      buckets.set(monthKey, {
        monthKey,
        mes: label,
        label,
        ventas: 0,
        comisiones: 0,
        neto: 0,
        pedidos: 0,
        ticketPromedio: 0
      });
    }

    // Populate with real orders
    orders.forEach((ord) => {
      const ordDate = parseOrderDate(ord.createdAt);
      const mKey = `${ordDate.getFullYear()}-${String(ordDate.getMonth() + 1).padStart(2, '0')}`;
      if (!buckets.has(mKey)) return;

      const bucket = buckets.get(mKey)!;
      const rate = storeCommissionMap.get(ord.storeId) || 5;
      const amount = selectedCurrency === 'CUP' 
        ? (ord.totalCUP || ord.total || 0) 
        : (ord.totalMLC || 0);

      const comm = (amount * rate) / 100;

      bucket.ventas += amount;
      bucket.comisiones += comm;
      bucket.neto += (amount - comm);
      bucket.pedidos += 1;
    });

    // Keep real $0 monthly figures when no orders exist yet

    return Array.from(buckets.values()).map(b => ({
      ...b,
      ticketPromedio: b.pedidos > 0 ? Math.round(b.ventas / b.pedidos) : 0
    }));
  }, [orders, selectedCurrency, storeCommissionMap]);

  // Executive Totals
  const activeSeries = periodTab === 'monthly' ? monthlyData : dailyData;
  const totalVolume = activeSeries.reduce((acc, b) => acc + b.ventas, 0);
  const totalCommissions = activeSeries.reduce((acc, b) => acc + b.comisiones, 0);
  const totalOrdersCount = activeSeries.reduce((acc, b) => acc + b.pedidos, 0);
  const avgTicket = totalOrdersCount > 0 ? Math.round(totalVolume / totalOrdersCount) : 0;

  // Currency Formatter for Axis & Tooltips
  const formatMoney = (val: number) => {
    if (val >= 1000000) return `$${(val / 1000000).toFixed(1)}M`;
    if (val >= 1000) return `$${(val / 1000).toFixed(0)}k`;
    return `$${val}`;
  };

  // Export CSV handler
  const handleExportCSV = () => {
    exportSalesMetricsCSV(dailyData, monthlyData, selectedCurrency);
    toast.success('Reporte de volumen de ventas diarias y mensuales exportado a CSV', {
      icon: '📊'
    });
  };

  return (
    <div className="space-y-6 max-w-7xl animate-fade-in pb-12">
      {/* Executive Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div>
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
              <TrendingUp className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl md:text-2xl font-black tracking-tight text-slate-900 dark:text-white uppercase">
                  {platformMode ? 'Desempeño Global de la Plaza' : 'Desempeño de tu Tienda'}
                </h1>
                <Badge variant="outline" className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 font-bold text-xs">
                  {platformMode ? 'Cifras Globales de la Red PaTí' : `Tienda: ${effectiveTitleName}`}
                </Badge>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {platformMode
                  ? 'Facturación consolidada de todas las tiendas de la red PaTí en Cuba.'
                  : `Facturación exclusiva de ${effectiveTitleName} (sin mezclar cifras de otras tiendas).`}
              </p>
            </div>
          </div>
        </div>

        {/* Global Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Currency Toggle */}
          <div className="bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl flex items-center text-xs font-bold border border-slate-200 dark:border-slate-700">
            <button
              onClick={() => setSelectedCurrency('CUP')}
              className={`px-3 py-1.5 rounded-xl transition-all ${
                selectedCurrency === 'CUP'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              CUP 🇨🇺
            </button>
            <button
              onClick={() => setSelectedCurrency('MLC')}
              className={`px-3 py-1.5 rounded-xl transition-all ${
                selectedCurrency === 'MLC'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              MLC / USD 💳
            </button>
          </div>

          <Button
            variant="outline"
            onClick={fetchData}
            disabled={loading}
            className="rounded-2xl h-10 text-xs font-bold gap-2 border-slate-200 dark:border-slate-800"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </Button>

          <Button
            onClick={handleExportCSV}
            className="rounded-2xl h-10 text-xs font-black gap-2 bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/20"
            title="Exportar analíticas agrupadas diarias y mensuales a CSV"
          >
            <Download className="h-4 w-4" />
            <span>Exportar CSV</span>
          </Button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card className="rounded-2xl border-slate-200 dark:border-slate-800 p-4 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase">Volumen Facturado</span>
            <div className="h-7 w-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <DollarSign className="h-4 w-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            ${totalVolume.toLocaleString()} <span className="text-xs text-slate-400 font-bold">{selectedCurrency}</span>
          </p>
          <div className="flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-bold mt-1">
            <ArrowUpRight className="h-3 w-3" />
            <span>Datos agrupados en tiempo real</span>
          </div>
        </Card>

        <Card className="rounded-2xl border-slate-200 dark:border-slate-800 p-4 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase">
              {platformMode ? <>Comisiones Red <span className="normal-case">PaTí</span></> : <>Comisión <span className="normal-case">PaTí</span> (5%)</>}
            </span>
            <div className="h-7 w-7 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center">
              <Percent className="h-4 w-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-purple-600 dark:text-purple-400 mt-1">
            ${totalCommissions.toLocaleString()} <span className="text-xs text-slate-400 font-bold">{selectedCurrency}</span>
          </p>
          <span className="text-[10px] text-slate-400">
            {platformMode ? 'Ingreso consolidado de la plataforma' : 'Comisión correspondiente a tus ventas'}
          </span>
        </Card>

        <Card className="rounded-2xl border-slate-200 dark:border-slate-800 p-4 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase">Pedidos Procesados</span>
            <div className="h-7 w-7 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <ShoppingBag className="h-4 w-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{totalOrdersCount}</p>
          <span className="text-[10px] text-slate-400">Transacciones completadas</span>
        </Card>

        <Card className="rounded-2xl border-slate-200 dark:border-slate-800 p-4 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase">Ticket Promedio</span>
            <div className="h-7 w-7 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <Sparkles className="h-4 w-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
            ${avgTicket.toLocaleString()} <span className="text-xs text-slate-400 font-bold">{selectedCurrency}</span>
          </p>
          <span className="text-[10px] text-slate-400">Gasto promedio por compra</span>
        </Card>
      </div>

      {/* Tabs and Time Range Filter */}
      <div className="bg-white dark:bg-slate-900 p-3 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs font-bold">
          <button
            onClick={() => setPeriodTab('daily')}
            className={`flex-1 sm:flex-none px-4 py-1.5 rounded-lg transition-all ${
              periodTab === 'daily'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Ventas Diarias
          </button>
          <button
            onClick={() => setPeriodTab('monthly')}
            className={`flex-1 sm:flex-none px-4 py-1.5 rounded-lg transition-all ${
              periodTab === 'monthly'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Ventas Mensuales
          </button>
          <button
            onClick={() => setPeriodTab('both')}
            className={`flex-1 sm:flex-none px-4 py-1.5 rounded-lg transition-all ${
              periodTab === 'both'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Vista Ejecutiva Dual
          </button>
        </div>

        {periodTab === 'daily' && (
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-slate-400 font-bold mr-1">Rango:</span>
            {[7, 14, 30].map((d) => (
              <Button
                key={d}
                size="sm"
                variant={daysRange === d ? 'default' : 'outline'}
                onClick={() => setDaysRange(d as any)}
                className="rounded-xl h-8 px-2.5 text-xs font-bold"
              >
                {d} días
              </Button>
            ))}
          </div>
        )}
      </div>

      {/* CHART 1: MAIN SALES & COMMISSIONS AREA CHART */}
      {(periodTab === 'daily' || periodTab === 'both') && (
        <Card className="rounded-3xl border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          <CardHeader className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2 uppercase tracking-tight">
                <Calendar className="h-4 w-4 text-emerald-600" />
                Curva de Facturación Diaria ({selectedCurrency})
              </CardTitle>
              <CardDescription className="text-xs">
                Volumen total facturado por día versus comisiones retenidas para la plataforma.
              </CardDescription>
            </div>
            <div className="flex items-center gap-3 text-xs font-bold">
              <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500"></span> Ventas Brutas
              </span>
              <span className="flex items-center gap-1.5 text-purple-600 dark:text-purple-400">
                <span className="h-2.5 w-2.5 rounded-full bg-purple-500"></span> Comisión PaTí
              </span>
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-6">
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorVentasDiarias" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35}/>
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.0}/>
                    </linearGradient>
                    <linearGradient id="colorComisionDiaria" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.35}/>
                      <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0.0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                  <XAxis 
                    dataKey="label" 
                    stroke="#888888" 
                    fontSize={11} 
                    tickLine={false} 
                  />
                  <YAxis 
                    stroke="#888888" 
                    fontSize={11} 
                    tickFormatter={formatMoney} 
                    tickLine={false}
                  />
                  <Tooltip 
                    content={({ active, payload, label }) => {
                      if (!active || !payload || !payload.length) return null;
                      const data = payload[0].payload as DailySalesBucket;
                      return (
                        <div className="bg-slate-900 text-white p-3 rounded-2xl shadow-xl text-xs space-y-1.5 border border-slate-800">
                          <p className="font-bold text-slate-300 pb-1 border-b border-slate-800">
                            Fecha: {data.label} ({data.dateKey})
                          </p>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-400">Ventas Totales:</span>
                            <span className="font-black text-emerald-400">${data.ventas.toLocaleString()} {selectedCurrency}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-400">Comisión PaTí:</span>
                            <span className="font-black text-purple-400">${data.comisiones.toLocaleString()} {selectedCurrency}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-400">Neto Tienda:</span>
                            <span className="font-bold text-slate-200">${data.neto.toLocaleString()} {selectedCurrency}</span>
                          </div>
                          <div className="flex justify-between gap-4 pt-1 border-t border-slate-800">
                            <span className="text-slate-400">Pedidos:</span>
                            <span className="font-bold text-amber-300">{data.pedidos} órdenes</span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Area 
                    type="monotone" 
                    dataKey="ventas" 
                    stroke="#10b981" 
                    strokeWidth={2.5}
                    fillOpacity={1} 
                    fill="url(#colorVentasDiarias)" 
                  />
                  <Area 
                    type="monotone" 
                    dataKey="comisiones" 
                    stroke="#8b5cf6" 
                    strokeWidth={2}
                    fillOpacity={1} 
                    fill="url(#colorComisionDiaria)" 
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      {/* CHART 2: MONTHLY VOLUME BAR CHART */}
      {(periodTab === 'monthly' || periodTab === 'both') && (
        <Card className="rounded-3xl border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          <CardHeader className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2 uppercase tracking-tight">
                <Building2 className="h-4 w-4 text-purple-600" />
                Evolución de Ventas Mensuales ({selectedCurrency})
              </CardTitle>
              <CardDescription className="text-xs">
                Historial semestral de volumen transaccional y comisiones devengadas por mes.
              </CardDescription>
            </div>
            <div className="flex items-center gap-3 text-xs font-bold">
              <span className="flex items-center gap-1.5 text-purple-600 dark:text-purple-400">
                <span className="h-2.5 w-2.5 rounded-full bg-purple-600"></span> Volumen Mensual
              </span>
              <span className="flex items-center gap-1.5 text-amber-500">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500"></span> Transacciones
              </span>
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-6">
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={monthlyData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                  <XAxis dataKey="label" stroke="#888888" fontSize={11} tickLine={false} />
                  <YAxis 
                    yAxisId="left" 
                    stroke="#888888" 
                    fontSize={11} 
                    tickFormatter={formatMoney} 
                    tickLine={false} 
                  />
                  <YAxis 
                    yAxisId="right" 
                    orientation="right" 
                    stroke="#f59e0b" 
                    fontSize={11} 
                    tickLine={false} 
                  />
                  <Tooltip 
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const data = payload[0].payload as MonthlySalesBucket;
                      return (
                        <div className="bg-slate-900 text-white p-3 rounded-2xl shadow-xl text-xs space-y-1.5 border border-slate-800">
                          <p className="font-bold text-slate-300 pb-1 border-b border-slate-800">{data.label}</p>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-400">Ventas Mes:</span>
                            <span className="font-black text-purple-400">${data.ventas.toLocaleString()} {selectedCurrency}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-400">Comisión PaTí:</span>
                            <span className="font-black text-emerald-400">${data.comisiones.toLocaleString()} {selectedCurrency}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-400">Pedidos Totales:</span>
                            <span className="font-bold text-amber-400">{data.pedidos} órdenes</span>
                          </div>
                          <div className="flex justify-between gap-4 pt-1 border-t border-slate-800">
                            <span className="text-slate-400">Ticket Promedio:</span>
                            <span className="font-bold text-white">${data.ticketPromedio.toLocaleString()} {selectedCurrency}</span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar 
                    yAxisId="left" 
                    dataKey="ventas" 
                    fill="#8b5cf6" 
                    radius={[8, 8, 0, 0]} 
                    barSize={40} 
                  />
                  <Line 
                    yAxisId="right" 
                    type="monotone" 
                    dataKey="pedidos" 
                    stroke="#f59e0b" 
                    strokeWidth={3} 
                    dot={{ r: 4, fill: '#f59e0b' }} 
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      {/* SUMMARY TABLE OF AGGREGATED METRICS */}
      <Card className="rounded-3xl border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <CardHeader className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800">
          <CardTitle className="text-sm font-black uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
            <Layers className="h-4 w-4 text-amber-500" />
            Tabla Ejecutiva de Desempeño
          </CardTitle>
          <CardDescription className="text-xs">
            Resumen consolidado para conciliación financiera y reportes de gerencia.
          </CardDescription>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-bold text-slate-500 uppercase text-[10px]">
                <th className="py-3 px-4">Período</th>
                <th className="py-3 px-4">Ventas Brutas</th>
                <th className="py-3 px-4">Comisión Plataforma</th>
                <th className="py-3 px-4">Neto Comercios</th>
                <th className="py-3 px-4 text-center">Pedidos</th>
                <th className="py-3 px-4 text-right">Ticket Promedio</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {activeSeries.map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">{row.label}</td>
                  <td className="py-3 px-4 font-black text-emerald-600 dark:text-emerald-400">
                    ${row.ventas.toLocaleString()} {selectedCurrency}
                  </td>
                  <td className="py-3 px-4 font-bold text-purple-600 dark:text-purple-400">
                    ${row.comisiones.toLocaleString()} {selectedCurrency}
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-600 dark:text-slate-300">
                    ${row.neto.toLocaleString()} {selectedCurrency}
                  </td>
                  <td className="py-3 px-4 text-center font-bold">{row.pedidos}</td>
                  <td className="py-3 px-4 text-right font-bold text-slate-700 dark:text-slate-200">
                    ${row.ticketPromedio.toLocaleString()} {selectedCurrency}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
