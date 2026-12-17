import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { collection, query, where, getDocs, doc, updateDoc, addDoc, setDoc } from 'firebase/firestore';
import { db, getAuthHeaders } from '../../firebase';
import { Store, Order, Product, SupplierPayable } from '../../types';
import { getAllStoresFromOfflineCache, getLocalUserStores, getStoreFromOfflineCache, saveStoreToOfflineCache } from '../../utils/offlineCache';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { 
  DollarSign, TrendingUp, Wallet, ArrowUpRight, ArrowDownRight, 
  Store as StoreIcon, Calendar, Filter, Download, RefreshCw, 
  CheckCircle2, Clock, AlertCircle, Sparkles, Building2, 
  CreditCard, Banknote, ShieldCheck, ChevronRight, HelpCircle, 
  Search, Percent, Send, FileSpreadsheet
} from 'lucide-react';
import { 
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, 
  CartesianGrid, AreaChart, Area, Legend, PieChart, Pie, Cell 
} from 'recharts';
import { toast } from 'sonner';
import { exportFinancialDashboardPDF } from '../../utils/pdfExporter';

export type CurrencyFilter = 'CUP' | 'EUR' | 'USD';
export type PeriodFilter = 'today' | 'yesterday' | '7days' | 'month' | 'custom' | 'all';

interface FinancialDashboardProps {
  platformMode?: boolean;
  storeId?: string;
  storeName?: string;
}

interface StoreCommissionSummary {
  storeId: string;
  storeName: string;
  storeSlug: string;
  ownerName: string;
  ownerPhone: string;
  province: string;
  municipality: string;
  commissionRate: number;
  totalSales: number;
  platformCommission: number;
  netPayoutToStore: number;
  ordersCount: number;
  settledCommission: number;
  pendingCommission: number;
  liquidityCash: number;
  liquidityDigital: number;
  liquidityForeign: number;
}

export default function FinancialDashboard({
  platformMode = false,
  storeId,
  storeName = 'Mi Negocio'
}: FinancialDashboardProps) {
  // State: Filters
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyFilter>('CUP');
  const [currencyMode, setCurrencyMode] = useState<'convert_all' | 'native_only'>('convert_all');
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodFilter>('today');
  const [customDate, setCustomDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [selectedStoreFilter, setSelectedStoreFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Exchange Rates in CUP (Editable)
  const [exchangeRates, setExchangeRates] = useState<{ USD: number; EUR: number; CUP: number }>({
    CUP: 1,
    USD: 350,
    EUR: 380,
  });
  const [isEditingRates, setIsEditingRates] = useState(false);
  const [customUsdRate, setCustomUsdRate] = useState('350');
  const [customEurRate, setCustomEurRate] = useState('380');

  // Raw Data from Firestore / Cache
  const [orders, setOrders] = useState<Order[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [payables, setPayables] = useState<SupplierPayable[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  // Settlement Modal State
  const [settlingStore, setSettlingStore] = useState<StoreCommissionSummary | null>(null);
  const [settlementAmount, setSettlementAmount] = useState<string>('');
  const [settlementNotes, setSettlementNotes] = useState<string>('');
  const [isProcessingSettlement, setIsProcessingSettlement] = useState(false);

  // Rate Edit Modal
  const [editingStoreRate, setEditingStoreRate] = useState<{ storeId: string; storeName: string; currentRate: number } | null>(null);
  const [newRateInput, setNewRateInput] = useState<string>('5');

  // Load Data
  useEffect(() => {
    let isMounted = true;
    async function fetchData() {
      try {
        setLoading(true);

        // 1. Fetch Stores
        let storesList: Store[] = [];
        try {
          const storesSnap = await getDocs(collection(db, 'stores'));
          storesSnap.forEach((d) => storesList.push({ id: d.id, ...(d.data() as any) }));
        } catch (err) {
          console.warn('Carga stores en FinancialDashboard diferida:', err);
        }

        // Merge with local/offline stores
        const offlineStores = getAllStoresFromOfflineCache();
        const userLocals = getLocalUserStores();
        const mergedMap = new Map<string, Store>();
        storesList.forEach((s) => { if (s?.id) mergedMap.set(s.id, s); });
        offlineStores.forEach((s) => { if (s?.id && !mergedMap.has(s.id)) mergedMap.set(s.id, s); });
        userLocals.forEach((s) => { if (s?.id && !mergedMap.has(s.id)) mergedMap.set(s.id, s); });
        const allStores = Array.from(mergedMap.values());
        if (isMounted) setStores(allStores);

        // 2. Fetch Orders
        let ordList: Order[] = [];
        try {
          let ordQuery = collection(db, 'orders');
          if (!platformMode && storeId) {
            const q = query(ordQuery, where('storeId', '==', storeId));
            const ordSnap = await getDocs(q);
            ordSnap.forEach((d) => ordList.push({ id: d.id, ...(d.data() as any) }));
          } else {
            const ordSnap = await getDocs(ordQuery);
            ordSnap.forEach((d) => ordList.push({ id: d.id, ...(d.data() as any) }));
          }
        } catch (ordErr) {
          console.warn('Carga orders en FinancialDashboard diferida:', ordErr);
        }

        if (isMounted) setOrders(ordList);

        // 3. Fetch Products for COGS calculation
        let prodList: Product[] = [];
        try {
          let prodQuery = collection(db, 'products');
          if (!platformMode && storeId) {
            const q = query(prodQuery, where('storeId', '==', storeId));
            const prodSnap = await getDocs(q);
            prodSnap.forEach((d) => prodList.push({ id: d.id, ...(d.data() as any) }));
          } else {
            const prodSnap = await getDocs(prodQuery);
            prodSnap.forEach((d) => prodList.push({ id: d.id, ...(d.data() as any) }));
          }
        } catch (prodErr) {
          console.warn('Carga products diferida:', prodErr);
        }
        if (isMounted) setProducts(prodList);

        // 4. Fetch Supplier Payables (for net daily liquidity balance)
        let payList: SupplierPayable[] = [];
        try {
          let payQuery = collection(db, 'supplier_payables');
          if (!platformMode && storeId) {
            const q = query(payQuery, where('storeId', '==', storeId));
            const paySnap = await getDocs(q);
            paySnap.forEach((d) => payList.push({ id: d.id, ...(d.data() as any) }));
          } else {
            const paySnap = await getDocs(payQuery);
            paySnap.forEach((d) => payList.push({ id: d.id, ...(d.data() as any) }));
          }
        } catch (payErr) {
          console.warn('Carga payables diferida:', payErr);
        }
        if (isMounted) setPayables(payList);

      } catch (globalErr) {
        console.error('Error cargando FinancialDashboard:', globalErr);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    fetchData();
    return () => { isMounted = false; };
  }, [platformMode, storeId, refreshKey]);

  // Currency Conversion Helpers
  const convertAmountToSelectedCurrency = (amountInCUP: number, targetCurr: CurrencyFilter): number => {
    if (targetCurr === 'CUP') return amountInCUP;
    if (targetCurr === 'USD') return amountInCUP / (exchangeRates.USD || 350);
    if (targetCurr === 'EUR') return amountInCUP / (exchangeRates.EUR || 380);
    return amountInCUP;
  };

  const formatCurrency = (val: number, curr: CurrencyFilter = selectedCurrency): string => {
    const symbol = curr === 'EUR' ? '€' : '$';
    const decimals = curr === 'CUP' ? 0 : 2;
    return `${symbol}${val.toLocaleString('es-ES', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })} ${curr}`;
  };

  // Helper to extract order timestamp as Date
  const getOrderDate = (ord: Order): Date => {
    if (typeof ord.createdAt === 'number') return new Date(ord.createdAt);
    if (ord.createdAt?.toDate) return ord.createdAt.toDate();
    return new Date();
  };

  // Filter Orders by Period and Store
  const filteredOrders = useMemo(() => {
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];

    const yesterdayDate = new Date(now);
    yesterdayDate.setDate(now.getDate() - 1);
    const yesterdayStr = yesterdayDate.toISOString().split('T')[0];

    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(now.getDate() - 7);

    const firstDayCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    return orders.filter((ord) => {
      // 1. Store filter
      if (!platformMode && storeId && ord.storeId !== storeId) return false;
      if (platformMode && selectedStoreFilter !== 'all' && ord.storeId !== selectedStoreFilter) return false;

      // 2. Date/Period filter
      const oDate = getOrderDate(ord);
      const oDateStr = oDate.toISOString().split('T')[0];

      if (selectedPeriod === 'today') {
        if (oDateStr !== todayStr) return false;
      } else if (selectedPeriod === 'yesterday') {
        if (oDateStr !== yesterdayStr) return false;
      } else if (selectedPeriod === '7days') {
        if (oDate < sevenDaysAgo) return false;
      } else if (selectedPeriod === 'month') {
        if (oDate < firstDayCurrentMonth) return false;
      } else if (selectedPeriod === 'custom') {
        if (oDateStr !== customDate) return false;
      }

      // 3. Strict Currency Filter (if mode is native_only)
      if (currencyMode === 'native_only') {
        const pMethod = String(ord?.paymentMethod || '').toLowerCase();
        if (selectedCurrency === 'USD') {
          const isUsd = pMethod.includes('usd') || pMethod.includes('zelle') || pMethod.includes('dolar');
          if (!isUsd) return false;
        } else if (selectedCurrency === 'EUR') {
          const isEur = pMethod.includes('eur') || pMethod.includes('euro');
          if (!isEur) return false;
        } else if (selectedCurrency === 'CUP') {
          const isForeign = pMethod.includes('usd') || pMethod.includes('zelle') || pMethod.includes('eur');
          if (isForeign) return false;
        }
      }

      return true;
    });
  }, [orders, selectedPeriod, customDate, selectedStoreFilter, platformMode, storeId, currencyMode, selectedCurrency]);

  // Product map for quick cost lookup
  const productCostMap = useMemo(() => {
    const map = new Map<string, number>();
    products.forEach((p) => {
      const unitCost = p?.cost || (p as any)?.baseCost || (((p?.price || 0) as number) * 0.7);
      if (p?.id) map.set(p.id, unitCost);
      if (p?.name && typeof p.name === 'string') map.set(p.name.toLowerCase().trim(), unitCost);
    });
    return map;
  }, [products]);

  // Core Financial Aggregations
  const financialMetrics = useMemo(() => {
    let grossSalesCUP = 0;
    let totalCogsCUP = 0;
    let totalPlatformCommissionsCUP = 0;
    let totalNetStorePayoutCUP = 0;

    // Daily Liquidity Breakdown (in CUP)
    let liquidityCashCUP = 0;
    let liquidityDigitalCUP = 0;
    let liquidityForeignCUP = 0;
    let collectedImmediateCUP = 0;
    let pendingTransitCUP = 0;

    filteredOrders.forEach((ord) => {
      // Gross sales in base CUP
      const orderTotalCUP = ord.totalCUP || ord.total || 0;
      grossSalesCUP += orderTotalCUP;

      // Store commission rate
      const st = stores.find((s) => s.id === ord.storeId);
      const commRate = st?.commissionRate ?? 5;
      const orderCommCUP = (orderTotalCUP * commRate) / 100;
      totalPlatformCommissionsCUP += orderCommCUP;
      totalNetStorePayoutCUP += (orderTotalCUP - orderCommCUP);

      // COGS from items
      let ordCostCUP = 0;
      if (ord.items && ord.items.length > 0) {
        ord.items.forEach((item) => {
          const itemNameKey = item && item.name && typeof item.name === 'string' ? item.name.toLowerCase().trim() : '';
          const unitCost = (item.productId && productCostMap.get(item.productId)) || 
                           (itemNameKey && productCostMap.get(itemNameKey)) || 
                           ((item.price || 0) * 0.7);
          ordCostCUP += unitCost * (item.quantity || 1);
        });
      } else {
        ordCostCUP = orderTotalCUP * 0.65; // fallback standard 35% gross margin
      }
      totalCogsCUP += ordCostCUP;

      // Liquidity channels
      const method = String(ord?.paymentMethod || '').toLowerCase();
      if (method.includes('transfer') || method.includes('enzona') || method.includes('banco')) {
        liquidityDigitalCUP += orderTotalCUP;
      } else if (method.includes('usd') || method.includes('zelle') || method.includes('eur') || method.includes('remesa')) {
        liquidityForeignCUP += orderTotalCUP;
      } else {
        liquidityCashCUP += orderTotalCUP;
      }

      // Collected vs Pending
      const status = String(ord?.status || '').toLowerCase();
      if (status === 'delivered' || status === 'entregado' || status === 'confirmed' || status === 'preparando') {
        collectedImmediateCUP += orderTotalCUP;
      } else if (status === 'shipped' || status === 'en_camino' || status === 'pending' || status === 'pendiente') {
        pendingTransitCUP += orderTotalCUP;
      }
    });

    // Profitability
    const grossMarginCUP = Math.max(0, grossSalesCUP - totalCogsCUP);
    // If platform mode: net profit for platform is total commissions collected minus basic server overhead (e.g. 10%)
    // If store mode: net profit is Gross Margin minus Platform Commission
    const netProfitCUP = platformMode
      ? totalPlatformCommissionsCUP
      : Math.max(0, grossMarginCUP - totalPlatformCommissionsCUP);

    const netMarginPercent = grossSalesCUP > 0 ? ((netProfitCUP / grossSalesCUP) * 100).toFixed(1) : '0.0';
    const grossMarginPercent = grossSalesCUP > 0 ? ((grossMarginCUP / grossSalesCUP) * 100).toFixed(1) : '0.0';

    // Immediate liquidity ratio
    const totalLiquidityCUP = liquidityCashCUP + liquidityDigitalCUP + liquidityForeignCUP;
    const immediateRatio = totalLiquidityCUP > 0
      ? `${Math.round((collectedImmediateCUP / (totalLiquidityCUP || 1)) * 100)}%`
      : '100%';

    // Convert everything to active currency
    return {
      grossSales: convertAmountToSelectedCurrency(grossSalesCUP, selectedCurrency),
      cogs: convertAmountToSelectedCurrency(totalCogsCUP, selectedCurrency),
      grossMargin: convertAmountToSelectedCurrency(grossMarginCUP, selectedCurrency),
      platformCommissions: convertAmountToSelectedCurrency(totalPlatformCommissionsCUP, selectedCurrency),
      netStorePayout: convertAmountToSelectedCurrency(totalNetStorePayoutCUP, selectedCurrency),
      netProfit: convertAmountToSelectedCurrency(netProfitCUP, selectedCurrency),
      grossMarginPercent,
      netMarginPercent,
      // Liquidity
      liquidityCash: convertAmountToSelectedCurrency(liquidityCashCUP, selectedCurrency),
      liquidityDigital: convertAmountToSelectedCurrency(liquidityDigitalCUP, selectedCurrency),
      liquidityForeign: convertAmountToSelectedCurrency(liquidityForeignCUP, selectedCurrency),
      totalLiquidity: convertAmountToSelectedCurrency(totalLiquidityCUP, selectedCurrency),
      collectedImmediate: convertAmountToSelectedCurrency(collectedImmediateCUP, selectedCurrency),
      pendingTransit: convertAmountToSelectedCurrency(pendingTransitCUP, selectedCurrency),
      immediateRatio,
      ordersCount: filteredOrders.length,
      averageTicket: filteredOrders.length > 0 
        ? convertAmountToSelectedCurrency(grossSalesCUP / filteredOrders.length, selectedCurrency)
        : 0,
    };
  }, [filteredOrders, stores, productCostMap, selectedCurrency, exchangeRates, platformMode]);

  // Automatic Store Commissions Breakdown
  const storeCommissionsList = useMemo(() => {
    const map = new Map<string, StoreCommissionSummary>();

    // Initialize stores
    const targetStores = platformMode 
      ? stores 
      : stores.filter((s) => s.id === storeId);

    targetStores.forEach((st) => {
      map.set(st.id, {
        storeId: st.id,
        storeName: st.name || 'Tienda',
        storeSlug: st.slug || '',
        ownerName: st.ownerName || 'Administrador',
        ownerPhone: st.ownerPhone || '',
        province: st.location?.province || 'Cuba',
        municipality: st.location?.municipality || 'Local',
        commissionRate: st.commissionRate ?? 5,
        totalSales: 0,
        platformCommission: 0,
        netPayoutToStore: 0,
        ordersCount: 0,
        settledCommission: convertAmountToSelectedCurrency((st as any).settledCommissionCUP || 0, selectedCurrency),
        pendingCommission: 0,
        liquidityCash: 0,
        liquidityDigital: 0,
        liquidityForeign: 0,
      });
    });

    filteredOrders.forEach((ord) => {
      const summary = map.get(ord.storeId);
      if (!summary) return;

      const orderTotalCUP = ord.totalCUP || ord.total || 0;
      const convertedTotal = convertAmountToSelectedCurrency(orderTotalCUP, selectedCurrency);
      const commAmount = (convertedTotal * summary.commissionRate) / 100;
      const netPayout = convertedTotal - commAmount;

      summary.totalSales += convertedTotal;
      summary.platformCommission += commAmount;
      summary.netPayoutToStore += netPayout;
      summary.ordersCount += 1;

      const method = String(ord?.paymentMethod || '').toLowerCase();
      if (method.includes('transfer') || method.includes('enzona') || method.includes('banco')) {
        summary.liquidityDigital += convertedTotal;
      } else if (method.includes('usd') || method.includes('zelle') || method.includes('eur')) {
        summary.liquidityForeign += convertedTotal;
      } else {
        summary.liquidityCash += convertedTotal;
      }
    });

    const result = Array.from(map.values());
    result.forEach((st) => {
      st.pendingCommission = Math.max(0, st.platformCommission - st.settledCommission);
    });

    // Sort by sales descending
    return result.sort((a, b) => b.totalSales - a.totalSales);
  }, [stores, filteredOrders, platformMode, storeId, selectedCurrency, exchangeRates]);

  // Chart Data: Rentabilidad diaria
  const chartData = useMemo(() => {
    // Group filtered orders by date
    const dateMap = new Map<string, { date: string; ingresos: number; costos: number; ganancia: number }>();

    // Generate last 7 days keys if 7days or month
    filteredOrders.forEach((ord) => {
      const d = getOrderDate(ord);
      const key = `${d.getDate().toString().padStart(2, '0')}/${(d.getMonth() + 1).toString().padStart(2, '0')}`;
      const totalCUP = ord.totalCUP || ord.total || 0;
      const converted = convertAmountToSelectedCurrency(totalCUP, selectedCurrency);
      const costCUP = totalCUP * 0.65;
      const convertedCost = convertAmountToSelectedCurrency(costCUP, selectedCurrency);
      const convertedProfit = converted - convertedCost;

      const curr = dateMap.get(key) || { date: key, ingresos: 0, costos: 0, ganancia: 0 };
      curr.ingresos += Math.round(converted);
      curr.costos += Math.round(convertedCost);
      curr.ganancia += Math.round(convertedProfit);
      dateMap.set(key, curr);
    });

    const arr = Array.from(dateMap.values());
    if (arr.length === 0) {
      // Mock placeholder points for visual smoothness
      return [
        { date: 'Hoy', ingresos: Math.round(financialMetrics.grossSales), costos: Math.round(financialMetrics.cogs), ganancia: Math.round(financialMetrics.netProfit) }
      ];
    }
    return arr.slice(-7);
  }, [filteredOrders, selectedCurrency, financialMetrics]);

  // Pie Chart Data: Liquidez por Canal
  const liquidityPieData = useMemo(() => {
    return [
      { name: 'Efectivo en Mano', value: Math.round(financialMetrics.liquidityCash), color: '#10b981' },
      { name: 'Transferencias CUP', value: Math.round(financialMetrics.liquidityDigital), color: '#0ea5e9' },
      { name: 'Divisas USD/EUR', value: Math.round(financialMetrics.liquidityForeign), color: '#f59e0b' },
    ].filter((i) => i.value > 0);
  }, [financialMetrics]);

  // Seed sample demo orders for quick visual inspection if 0 orders exist
  const handleSeedDemoFinancialOrders = async () => {
    try {
      setLoading(true);
      const activeStoreTarget = storeId || (stores[0]?.id) || 'tienda-demo-pati';
      const targetStoreName = storeName || (stores[0]?.name) || 'Supermercado Central';

      const demoSamples = [
        {
          storeId: activeStoreTarget,
          customerName: 'Ariadna Valdés',
          customerPhone: '5352123456',
          customerAddress: 'Calle Martí #12, Centro',
          paymentMethod: 'transfer',
          totalCUP: 12500,
          totalMLC: 0,
          total: 12500,
          status: 'delivered' as const,
          createdAt: Date.now() - 3600000 * 2,
          items: [
            { productId: 'p1', storeId: activeStoreTarget, name: 'Aceite Vegetal de Girasol', price: 950, currency: 'CUP' as const, quantity: 4 },
            { productId: 'p2', storeId: activeStoreTarget, name: 'Arroz Extra Grano Largo', price: 450, currency: 'CUP' as const, quantity: 10 },
            { productId: 'p3', storeId: activeStoreTarget, name: 'Café Molido Cubano', price: 650, currency: 'CUP' as const, quantity: 3 }
          ]
        },
        {
          storeId: activeStoreTarget,
          customerName: 'Roberto Gómez',
          customerPhone: '5358765432',
          customerAddress: 'Reparto Camilo Cienfuegos',
          paymentMethod: 'cash',
          totalCUP: 8400,
          totalMLC: 0,
          total: 8400,
          status: 'delivered' as const,
          createdAt: Date.now() - 3600000 * 5,
          items: [
            { productId: 'p4', storeId: activeStoreTarget, name: 'Detergente en Polvo 1kg', price: 850, currency: 'CUP' as const, quantity: 6 },
            { productId: 'p5', storeId: activeStoreTarget, name: 'Jabón de Baño Neutro', price: 180, currency: 'CUP' as const, quantity: 15 }
          ]
        },
        {
          storeId: activeStoreTarget,
          customerName: 'Yusmila Morales',
          customerPhone: '5351112233',
          customerAddress: 'Avenida de los Mártires #89',
          paymentMethod: 'usd_cash',
          totalCUP: 14000,
          totalMLC: 40,
          total: 14000,
          status: 'shipped' as const,
          createdAt: Date.now() - 3600000 * 7,
          items: [
            { productId: 'p1', storeId: activeStoreTarget, name: 'Aceite Vegetal de Girasol', price: 950, currency: 'CUP' as const, quantity: 12 }
          ]
        }
      ];

      for (const ord of demoSamples) {
        await addDoc(collection(db, 'orders'), ord);
      }

      toast.success('¡Órdenes de demostración financieras inyectadas exitosamente!');
      setRefreshKey((k) => k + 1);
    } catch (e) {
      console.error(e);
      toast.error('No se pudieron crear datos de prueba.');
    } finally {
      setLoading(false);
    }
  };

  // Export PDF Report
  const handleExportPDF = () => {
    exportFinancialDashboardPDF({
      title: 'Dashboard Financiero',
      storeOrPlatformName: platformMode ? 'Plaza Central PaTí' : storeName,
      periodLabel: selectedPeriod === 'today' ? 'Hoy' : selectedPeriod === '7days' ? 'Últimos 7 Días' : selectedPeriod === 'month' ? 'Este Mes' : selectedPeriod,
      currency: selectedCurrency,
      grossRevenue: financialMetrics.grossSales,
      cogs: financialMetrics.cogs,
      grossMargin: financialMetrics.grossMargin,
      platformCommissions: financialMetrics.platformCommissions,
      netProfit: financialMetrics.netProfit,
      marginPercent: financialMetrics.netMarginPercent,
      cashOnHand: financialMetrics.liquidityCash,
      digitalBank: financialMetrics.liquidityDigital,
      foreignCurrency: financialMetrics.liquidityForeign,
      totalLiquidity: financialMetrics.totalLiquidity,
      immediateLiquidityRatio: financialMetrics.immediateRatio,
      storeCommissionsList: storeCommissionsList.map((s) => ({
        storeName: s.storeName,
        sales: s.totalSales,
        rate: s.commissionRate,
        commission: s.platformCommission,
        netToStore: s.netPayoutToStore,
        ordersCount: s.ordersCount,
      })),
    });
    toast.success(`Reporte contable en ${selectedCurrency} descargado en PDF.`);
  };

  // Save updated exchange rates
  const handleSaveRates = () => {
    const usd = parseFloat(customUsdRate) || 350;
    const eur = parseFloat(customEurRate) || 380;
    setExchangeRates({ CUP: 1, USD: usd, EUR: eur });
    setIsEditingRates(false);
    toast.success(`Tasas de cambio actualizadas: USD = $${usd} CUP, EUR = $${eur} CUP`);
  };

  // Register a commission settlement
  const handleConfirmSettlement = async () => {
    if (!settlingStore) return;
    const amt = parseFloat(settlementAmount) || 0;
    if (amt <= 0) {
      toast.error('Ingresa un monto válido para liquidar');
      return;
    }

    try {
      setIsProcessingSettlement(true);
      const storeRef = doc(db, 'stores', settlingStore.storeId);
      const prevSettled = (stores.find(s => s.id === settlingStore.storeId) as any)?.settledCommissionCUP || 0;
      // Convert amount back to base CUP for storage
      let amtCUP = amt;
      if (selectedCurrency === 'USD') amtCUP = amt * exchangeRates.USD;
      if (selectedCurrency === 'EUR') amtCUP = amt * exchangeRates.EUR;

      const newTotalSettledCUP = prevSettled + amtCUP;

      await updateDoc(storeRef, {
        settledCommissionCUP: newTotalSettledCUP,
        lastSettlementDate: Date.now(),
        lastSettlementNotes: settlementNotes || `Liquidación en ${selectedCurrency}`,
      });

      // Record in settlements collection
      await addDoc(collection(db, 'commission_payments'), {
        storeId: settlingStore.storeId,
        storeName: settlingStore.storeName,
        amount: amt,
        currency: selectedCurrency,
        amountCUP: amtCUP,
        notes: settlementNotes,
        recordedAt: Date.now(),
        recordedBy: 'Administrador Financiero',
      });

      toast.success(`Liquidación de ${formatCurrency(amt)} registrada para "${settlingStore.storeName}"`);
      setSettlingStore(null);
      setSettlementAmount('');
      setSettlementNotes('');
      setRefreshKey((k) => k + 1);
    } catch (e) {
      console.error(e);
      toast.error('Error al registrar liquidación');
    } finally {
      setIsProcessingSettlement(false);
    }
  };

  // Update commission rate for a store
  const handleSaveStoreCommissionRate = async () => {
    if (!editingStoreRate) return;
    const rate = parseFloat(newRateInput);
    if (isNaN(rate) || rate < 0 || rate > 50) {
      toast.error('La tasa de comisión debe estar entre 0% y 50%');
      return;
    }

    try {
      // 1. Guardar en memoria caché local de inmediato
      const cached = getStoreFromOfflineCache(editingStoreRate.storeId);
      if (cached) {
        cached.commissionRate = rate;
        if (!cached.settings) cached.settings = {} as any;
        cached.settings.commissionRate = rate;
        saveStoreToOfflineCache(editingStoreRate.storeId, cached);
        if (cached.slug) saveStoreToOfflineCache(cached.slug, cached);
      }

      // 2. Sincronizar con servidor Express
      try {
        const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
        await fetch('/api/stores', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            id: editingStoreRate.storeId,
            commissionRate: rate,
            settings: { commissionRate: rate }
          })
        });
      } catch {}

      // 3. Sincronizar en Firestore con setDoc y merge
      try {
        await Promise.race([
          setDoc(doc(db, 'stores', editingStoreRate.storeId), {
            commissionRate: rate,
            'settings.commissionRate': rate,
            updatedAt: Date.now()
          }, { merge: true }),
          new Promise((resolve) => setTimeout(() => resolve('timeout'), 3500))
        ]);
      } catch (fsErr) {
        console.warn('Aviso: guardado en la nube diferido por conectividad:', fsErr);
      }

      toast.success(`Tasa de comisión para "${editingStoreRate.storeName}" actualizada al ${rate}%`);
      setEditingStoreRate(null);
      setRefreshKey(k => k + 1);
    } catch (err) {
      console.error('Error guardando comisión:', err);
      toast.error('Error actualizando la tasa de comisión');
    }
  };

  return (
    <div className="space-y-6 pb-12 animate-fade-in" id="financial-dashboard-container">
      {/* 1. Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 md:p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
              <DollarSign className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl md:text-2xl font-black tracking-tight text-slate-900 dark:text-white uppercase">
                  {platformMode ? 'Finanzas & Rentabilidad Global' : `Finanzas: ${storeName}`}
                </h1>
                <Badge variant="outline" className="bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800 font-bold text-[10px] uppercase">
                  {platformMode ? 'Modo Plaza Multitienda' : 'Modo Tienda'}
                </Badge>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Control de rentabilidad neta, liquidez diaria en caja y conciliación automática de comisiones.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Refresh Button */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setRefreshKey((k) => k + 1);
              toast.success('Métricas financieras actualizadas', {
                description: 'Datos e ingresos sincronizados.'
              });
            }}
            disabled={loading}
            className="rounded-xl h-9 text-xs font-semibold"
            title="Recargar métricas"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </Button>

          {/* Export PDF */}
          <Button
            onClick={handleExportPDF}
            className="rounded-xl h-9 text-xs font-bold bg-slate-900 hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700 text-white shadow-sm flex items-center gap-1.5"
          >
            <Download className="h-3.5 w-3.5" />
            Descargar PDF
          </Button>

          {/* Seed demo data if 0 orders */}
          {orders.length === 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleSeedDemoFinancialOrders}
              className="rounded-xl h-9 text-xs font-bold border-dashed border-amber-300 bg-amber-50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-400 hover:bg-amber-100"
            >
              <Sparkles className="h-3.5 w-3.5 mr-1 text-amber-500" />
              Cargar Pedidos Demo
            </Button>
          )}
        </div>
      </div>

      {/* 2. Filtros Principales: Moneda (CUP/EUR/USD), Período & Tienda */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 bg-white dark:bg-slate-900 p-4 md:p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
        
        {/* Moneda Selector */}
        <div className="lg:col-span-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-350 flex items-center gap-1.5">
              <Banknote className="h-3.5 w-3.5 text-emerald-500" />
              Moneda de Visualización
            </span>
            <button
              onClick={() => setIsEditingRates(!isEditingRates)}
              className="text-[11px] font-semibold text-primary hover:underline flex items-center gap-1"
            >
              <Percent className="h-3 w-3" />
              {isEditingRates ? 'Cerrar Tasas' : 'Ajustar Tasas CADECA'}
            </button>
          </div>

          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800/60 p-1.5 rounded-2xl border border-slate-200/60 dark:border-slate-800">
            {(['CUP', 'USD', 'EUR'] as CurrencyFilter[]).map((curr) => {
              const active = selectedCurrency === curr;
              return (
                <button
                  key={curr}
                  onClick={() => setSelectedCurrency(curr)}
                  className={`flex-1 py-2 rounded-xl text-xs font-black transition-all duration-150 flex items-center justify-center gap-1.5 ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-sm border border-slate-200/50 dark:border-slate-700'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className="text-sm font-black">
                    {curr === 'CUP' ? '🇨🇺' : curr === 'USD' ? '🇺🇸' : '🇪🇺'}
                  </span>
                  <span>{curr}</span>
                </button>
              );
            })}
          </div>

          {/* Mode Toggle: Unified conversion vs strict native transactions */}
          <div className="flex items-center justify-between text-[11px] pt-0.5 text-slate-500 dark:text-slate-400 px-1">
            <div className="flex items-center gap-2">
              <span className="font-medium">Modo:</span>
              <button
                onClick={() => setCurrencyMode(currencyMode === 'convert_all' ? 'native_only' : 'convert_all')}
                className="font-bold underline hover:text-primary transition-colors"
              >
                {currencyMode === 'convert_all' ? '🔄 Convertir todo unificado' : '🎯 Solo órdenes en esta divisa'}
              </button>
            </div>
            <span className="text-[10px] text-slate-400">
              {selectedCurrency === 'USD' && `1 USD = $${exchangeRates.USD} CUP`}
              {selectedCurrency === 'EUR' && `1 EUR = $${exchangeRates.EUR} CUP`}
              {selectedCurrency === 'CUP' && 'Base nacional CUP'}
            </span>
          </div>

          {/* Inline Rate Editor */}
          {isEditingRates && (
            <div className="p-3 bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2.5 mt-2 animate-scale-in">
              <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Tasa de Cambio en CUP (Para conversiones multimoneda precisas):
              </p>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-500">1 USD en CUP</label>
                  <Input
                    type="number"
                    value={customUsdRate}
                    onChange={(e) => setCustomUsdRate(e.target.value)}
                    className="h-8 text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-slate-500">1 EUR en CUP</label>
                  <Input
                    type="number"
                    value={customEurRate}
                    onChange={(e) => setCustomEurRate(e.target.value)}
                    className="h-8 text-xs font-mono font-bold"
                  />
                </div>
              </div>
              <Button
                size="sm"
                onClick={handleSaveRates}
                className="w-full h-7 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl"
              >
                Guardar Tasas Activas
              </Button>
            </div>
          )}
        </div>

        {/* Período Selector */}
        <div className="lg:col-span-4 space-y-2">
          <span className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-350 flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-blue-500" />
            Período Contable
          </span>

          <div className="grid grid-cols-3 gap-1 bg-slate-100 dark:bg-slate-800/60 p-1.5 rounded-2xl border border-slate-200/60 dark:border-slate-800">
            {[
              { id: 'today', label: 'Hoy' },
              { id: 'yesterday', label: 'Ayer' },
              { id: '7days', label: '7 Días' },
              { id: 'month', label: 'Este Mes' },
              { id: 'all', label: 'Todo' },
              { id: 'custom', label: 'Fecha' },
            ].map((p) => {
              const active = selectedPeriod === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => setSelectedPeriod(p.id as PeriodFilter)}
                  className={`py-1.5 rounded-xl text-xs font-bold transition-all duration-150 ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm border border-slate-200/50 dark:border-slate-700'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          {selectedPeriod === 'custom' && (
            <div className="pt-1">
              <Input
                type="date"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                className="h-8 text-xs font-mono font-medium rounded-xl"
              />
            </div>
          )}
        </div>

        {/* Filtro Tienda (en Modo Plataforma) o Info de Tienda */}
        <div className="lg:col-span-3 space-y-2">
          <span className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-350 flex items-center gap-1.5">
            <StoreIcon className="h-3.5 w-3.5 text-purple-500" />
            {platformMode ? 'Filtrar por Tienda' : 'Tienda Activa'}
          </span>

          {platformMode ? (
            <select
              value={selectedStoreFilter}
              onChange={(e) => setSelectedStoreFilter(e.target.value)}
              className="w-full h-10 px-3 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="all">Todas las Tiendas ({stores.length})</option>
              {stores.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name} ({st.commissionRate ?? 5}%)
                </option>
              ))}
            </select>
          ) : (
            <div className="h-10 px-3 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-800 dark:text-slate-200 truncate">{storeName}</span>
              <Badge className="bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300 font-bold text-[10px]">
                {stores.find(s => s.id === storeId)?.commissionRate ?? 5}% com.
              </Badge>
            </div>
          )}

          <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
            <span>Órdenes filtradas:</span>
            <span className="font-black text-slate-900 dark:text-white">{filteredOrders.length}</span>
          </div>
        </div>

      </div>

      {/* 3. Métricas de Rentabilidad (KPI Cards) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-emerald-500" />
            1. Análisis de Rentabilidad y Márgenes
          </h2>
          <Badge className={
            parseFloat(financialMetrics.netMarginPercent) >= 20 
              ? "bg-emerald-500 text-white font-black text-[10px]" 
              : "bg-amber-500 text-white font-black text-[10px]"
          }>
            {parseFloat(financialMetrics.netMarginPercent) >= 20 ? '✨ Rentabilidad Óptima' : '⚡ Margen Moderado'}
          </Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Ingresos Brutos */}
          <Card className="rounded-3xl border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden bg-gradient-to-br from-white to-slate-50/50 dark:from-slate-900 dark:to-slate-900/50">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-bold uppercase tracking-wider">Ingresos Brutos</span>
                <span className="p-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600">
                  <DollarSign className="h-4 w-4" />
                </span>
              </div>
              <CardTitle className="text-2xl font-black text-slate-900 dark:text-white font-mono tracking-tight pt-1">
                {formatCurrency(financialMetrics.grossSales)}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <div className="flex items-center justify-between text-xs text-slate-500 border-t border-slate-100 dark:border-slate-800/80 pt-2.5">
                <span>{financialMetrics.ordersCount} órdenes</span>
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Ticket: {formatCurrency(financialMetrics.averageTicket)}
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Card 2: Costo de Mercancía (COGS) */}
          <Card className="rounded-3xl border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-bold uppercase tracking-wider">Costo Mercancía (COGS)</span>
                <span className="p-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600">
                  <ArrowDownRight className="h-4 w-4" />
                </span>
              </div>
              <CardTitle className="text-2xl font-black text-slate-900 dark:text-white font-mono tracking-tight pt-1">
                {formatCurrency(financialMetrics.cogs)}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <div className="flex items-center justify-between text-xs text-slate-500 border-t border-slate-100 dark:border-slate-800/80 pt-2.5">
                <span>Margen Bruto:</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(financialMetrics.grossMargin)} ({financialMetrics.grossMarginPercent}%)
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Card 3: Comisiones Calculadas */}
          <Card className="rounded-3xl border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-bold uppercase tracking-wider">
                  {platformMode ? 'Comisiones Plataforma' : 'Tarifa de Plataforma'}
                </span>
                <span className="p-1.5 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-600">
                  <Percent className="h-4 w-4" />
                </span>
              </div>
              <CardTitle className="text-2xl font-black text-purple-600 dark:text-purple-400 font-mono tracking-tight pt-1">
                {formatCurrency(financialMetrics.platformCommissions)}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <div className="flex items-center justify-between text-xs text-slate-500 border-t border-slate-100 dark:border-slate-800/80 pt-2.5">
                <span>Neto para Tiendas:</span>
                <span className="font-bold text-slate-800 dark:text-slate-200 font-mono">
                  {formatCurrency(financialMetrics.netStorePayout)}
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Card 4: Rentabilidad / Ganancia Neta */}
          <Card className="rounded-3xl border-emerald-200/80 dark:border-emerald-900/60 shadow-sm overflow-hidden bg-gradient-to-br from-emerald-50/40 to-white dark:from-emerald-950/20 dark:to-slate-900">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-400">
                <span className="font-black uppercase tracking-wider">Rentabilidad Neta</span>
                <span className="p-1.5 rounded-xl bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700">
                  <ArrowUpRight className="h-4 w-4" />
                </span>
              </div>
              <CardTitle className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono tracking-tight pt-1">
                {formatCurrency(financialMetrics.netProfit)}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-350 border-t border-emerald-100 dark:border-emerald-900/40 pt-2.5">
                <span>Margen Neto Real:</span>
                <Badge className="bg-emerald-600 text-white font-black text-[11px] px-2">
                  {financialMetrics.netMarginPercent}%
                </Badge>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* 4. Liquidez Diaria (Cash Flow & Canales de Cobro) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-2">
            <Wallet className="h-4 w-4 text-blue-500" />
            2. Liquidez Diaria y Disponibilidad por Canal
          </h2>
          <span className="text-xs text-slate-500">
            Ratio de Disponibilidad Inmediata: <strong className="text-emerald-600">{financialMetrics.immediateRatio}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Liquidez 1: Efectivo Físico */}
          <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center">
                  <Banknote className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-xs font-bold uppercase text-slate-500">Efectivo Físico en Mano</h3>
                  <p className="text-lg font-black text-slate-900 dark:text-white font-mono">
                    {formatCurrency(financialMetrics.liquidityCash)}
                  </p>
                </div>
              </div>
              <Badge variant="outline" className="text-[10px] font-bold text-emerald-600 border-emerald-200">
                Caja Chica
              </Badge>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Billetes listos para compras urgentes a pie de calle o pagos de fletes inmediatos.
            </p>
          </div>

          {/* Liquidez 2: Banca Digital Nacional */}
          <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center">
                  <CreditCard className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-xs font-bold uppercase text-slate-500">Transfermóvil & EnZona</h3>
                  <p className="text-lg font-black text-slate-900 dark:text-white font-mono">
                    {formatCurrency(financialMetrics.liquidityDigital)}
                  </p>
                </div>
              </div>
              <Badge variant="outline" className="text-[10px] font-bold text-blue-600 border-blue-200">
                Banca CUP
              </Badge>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Fondos electrónicos en tarjetas bancarias BPA / BANDEC / Metropolitano.
            </p>
          </div>

          {/* Liquidez 3: Divisas Fuertes / Remesas */}
          <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center">
                  <DollarSign className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-xs font-bold uppercase text-slate-500">Divisas Fuertes & Remesas</h3>
                  <p className="text-lg font-black text-slate-900 dark:text-white font-mono">
                    {formatCurrency(financialMetrics.liquidityForeign)}
                  </p>
                </div>
              </div>
              <Badge variant="outline" className="text-[10px] font-bold text-amber-600 border-amber-200">
                USD / EUR / Zelle
              </Badge>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Fondos en divisa dura para reposición de inventario importado o proveedores extranjeros.
            </p>
          </div>
        </div>

        {/* Barra de Estado de Cobro */}
        <div className="bg-white dark:bg-slate-900 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            </div>
            <div>
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Fondos Cobrados y Entregados: {formatCurrency(financialMetrics.collectedImmediate)}
              </span>
              <p className="text-[11px] text-slate-500">Disponibilidad asegurada al 100%</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 flex items-center justify-center">
              <Clock className="h-4 w-4" />
            </div>
            <div>
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Flotante Contra Entrega / En Camino: {formatCurrency(financialMetrics.pendingTransit)}
              </span>
              <p className="text-[11px] text-slate-500">Dinero en manos de mensajeros por liquidar</p>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Gráficas Recharts: Rentabilidad en el Tiempo & Distribución de Liquidez */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Gráfico de Barras: Ingresos vs Costos vs Ganancia */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Tendencia de Rentabilidad ({selectedCurrency})
              </h3>
              <p className="text-[11px] text-slate-500">Comparativa de Ingresos, Costo de Mercancía y Margen Neto</p>
            </div>
            <Badge variant="outline" className="text-[10px] font-mono font-bold">
              {selectedCurrency}
            </Badge>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                <XAxis dataKey="date" fontSize={11} stroke="#94a3b8" />
                <YAxis fontSize={11} stroke="#94a3b8" />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: '#0f172a', 
                    borderRadius: '12px', 
                    border: 'none', 
                    fontSize: '11px',
                    color: '#fff' 
                  }} 
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                <Bar dataKey="ingresos" name="Ingresos" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                <Bar dataKey="costos" name="Costo Mercancía" fill="#f43f5e" radius={[6, 6, 0, 0]} />
                <Bar dataKey="ganancia" name="Ganancia Neta" fill="#10b981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Gráfico Circular: Distribución de Liquidez */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div>
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Canales de Liquidez
            </h3>
            <p className="text-[11px] text-slate-500">Composición del dinero disponible</p>
          </div>

          <div className="h-48 w-full flex items-center justify-center">
            {liquidityPieData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={liquidityPieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={70}
                    paddingAngle={5}
                    dataKey="value"
                  >
                    {liquidityPieData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: '#0f172a', 
                      borderRadius: '12px', 
                      border: 'none', 
                      fontSize: '11px',
                      color: '#fff' 
                    }} 
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="text-center text-xs text-slate-400 py-8">
                Sin movimientos de liquidez
              </div>
            )}
          </div>

          <div className="space-y-1.5 pt-1">
            {liquidityPieData.map((item) => (
              <div key={item.name} className="flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="text-slate-600 dark:text-slate-400">{item.name}</span>
                </div>
                <span className="font-bold text-slate-900 dark:text-white font-mono">
                  {formatCurrency(item.value)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 6. Cálculo Automático de Comisiones por Tienda */}
      <div className="bg-white dark:bg-slate-900 p-5 md:p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-purple-600" />
              <h2 className="text-base font-black uppercase tracking-tight text-slate-900 dark:text-white">
                {platformMode ? 'Liquidación de Comisiones por Tienda' : 'Detalle de Comisiones del Negocio'}
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Cálculo automático según la tasa pactada (% de comisión) y desglose de neto liquidable en {selectedCurrency}.
            </p>
          </div>

          {platformMode && (
            <div className="flex items-center gap-2">
              <Link to="/Dashboard/commissions">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 rounded-xl text-xs font-bold gap-1.5 border-purple-500/30 text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/40"
                >
                  <Percent className="h-3.5 w-3.5" />
                  <span>Tabla Editable & CSV</span>
                </Button>
              </Link>
              <div className="relative">
                <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  placeholder="Buscar tienda..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-9 pl-8 text-xs w-48 rounded-xl"
                />
              </div>
            </div>
          )}
        </div>

        {/* Table of Stores & Commissions */}
        <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/80 text-slate-500 dark:text-slate-400 uppercase font-black text-[10px] tracking-wider border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4">Tienda / Negocio</th>
                <th className="py-3 px-4">Ventas ({selectedCurrency})</th>
                <th className="py-3 px-4">Tasa (%)</th>
                <th className="py-3 px-4 text-purple-600 dark:text-purple-400">Comisión Plataforma</th>
                <th className="py-3 px-4 text-emerald-600 dark:text-emerald-400">Neto para la Tienda</th>
                <th className="py-3 px-4">Pedidos</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {storeCommissionsList
                .filter((st) => String(st?.storeName || '').toLowerCase().includes(String(searchTerm || '').toLowerCase()))
                .map((st) => (
                  <tr key={st.storeId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="h-8 w-8 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-600 flex items-center justify-center font-black text-xs">
                          {(st.storeName || 'T').charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <span>{st.storeName || 'Tienda'}</span>
                            {st.storeId === storeId && (
                              <Badge className="bg-primary text-white text-[9px] h-4 font-bold">Activa</Badge>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-400">
                            {st.municipality}, {st.province} • {st.ownerName}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 font-mono font-bold text-slate-900 dark:text-white">
                      {formatCurrency(st.totalSales)}
                    </td>

                    <td className="py-3.5 px-4">
                      <button
                        onClick={() => {
                          setEditingStoreRate({
                            storeId: st.storeId,
                            storeName: st.storeName,
                            currentRate: st.commissionRate
                          });
                          setNewRateInput(String(st.commissionRate));
                        }}
                        className="font-bold px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-purple-100 dark:hover:bg-purple-950/40 text-slate-700 dark:text-slate-300 hover:text-purple-600 transition-all flex items-center gap-1"
                        title="Clic para cambiar porcentaje de comisión"
                      >
                        <span>{st.commissionRate}%</span>
                        <Percent className="h-2.5 w-2.5 opacity-60" />
                      </button>
                    </td>

                    <td className="py-3.5 px-4 font-mono font-bold text-purple-600 dark:text-purple-400">
                      {formatCurrency(st.platformCommission)}
                    </td>

                    <td className="py-3.5 px-4 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(st.netPayoutToStore)}
                    </td>

                    <td className="py-3.5 px-4 text-slate-600 dark:text-slate-400 font-semibold">
                      {st.ordersCount}
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {platformMode && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setSettlingStore(st);
                              setSettlementAmount(st.pendingCommission.toFixed(2));
                            }}
                            className="h-7 px-2 text-[11px] font-bold rounded-xl border-purple-200 text-purple-700 dark:text-purple-300 hover:bg-purple-50"
                          >
                            Liquidar
                          </Button>
                        )}

                        {/* WhatsApp Statement Share */}
                        {st.ownerPhone && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              const cleanPhone = st.ownerPhone.replace(/[^0-9]/g, '');
                              const fullPhone = cleanPhone.length === 8 ? `53${cleanPhone}` : cleanPhone;
                              const message = `*RESUMEN FINANCIERO Y COMISIONES - PaTí* 🇨🇺\n\n` +
                                `🛒 Tienda: *${st.storeName}*\n` +
                                `📅 Período: ${selectedPeriod.toUpperCase()}\n` +
                                `💰 Ventas Totales: ${formatCurrency(st.totalSales)}\n` +
                                `📊 Tasa Comisión: ${st.commissionRate}%\n` +
                                `🏷️ Comisión Plataforma: ${formatCurrency(st.platformCommission)}\n` +
                                `💵 *Neto Liquidable Tienda:* *${formatCurrency(st.netPayoutToStore)}*\n` +
                                `📦 Pedidos: ${st.ordersCount}\n\n` +
                                `¡Cuentas claras y prosperidad para su negocio!`;
                              window.open(`https://wa.me/${fullPhone}?text=${encodeURIComponent(message)}`, '_blank');
                            }}
                            className="h-7 w-7 p-0 rounded-xl text-emerald-600 hover:bg-emerald-50"
                            title="Enviar estado de cuenta por WhatsApp"
                          >
                            <Send className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}

              {storeCommissionsList.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400 text-xs">
                    No se encontraron tiendas o pedidos para el período seleccionado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 7. Modal de Registro de Liquidación */}
      {settlingStore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 dark:bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-md w-full max-h-[90dvh] overflow-y-auto overflow-x-hidden p-5 sm:p-6 shadow-2xl space-y-4 animate-scale-in">
            <div className="flex items-center justify-between border-b pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="h-9 w-9 rounded-xl bg-purple-100 text-purple-600 flex items-center justify-center">
                  <DollarSign className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black uppercase text-slate-900 dark:text-white">Registrar Liquidación</h3>
                  <p className="text-[11px] text-slate-500">{settlingStore.storeName}</p>
                </div>
              </div>
              <Badge className="bg-purple-600 text-white font-bold text-[10px]">
                {selectedCurrency}
              </Badge>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-600 dark:text-slate-400">
                  Monto a Liquidar ({selectedCurrency})
                </label>
                <Input
                  type="number"
                  value={settlementAmount}
                  onChange={(e) => setSettlementAmount(e.target.value)}
                  className="mt-1 font-mono font-bold text-base h-10 rounded-xl"
                  placeholder="0.00"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Comisión total generada: {formatCurrency(settlingStore.platformCommission)}
                </p>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600 dark:text-slate-400">
                  Notas / Referencia del Pago
                </label>
                <Input
                  type="text"
                  value={settlementNotes}
                  onChange={(e) => setSettlementNotes(e.target.value)}
                  placeholder="Ej: Transferencia #48392 a tarjeta de la tienda"
                  className="mt-1 text-xs h-10 rounded-xl"
                />
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row flex-wrap items-stretch sm:items-center gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => setSettlingStore(null)}
                className="flex-1 rounded-xl h-10 text-xs font-bold"
              >
                Cancelar
              </Button>
              <Button
                onClick={handleConfirmSettlement}
                disabled={isProcessingSettlement}
                className="flex-1 rounded-xl h-10 text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white whitespace-normal"
              >
                {isProcessingSettlement ? 'Registrando...' : 'Confirmar Liquidación'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 8. Modal de Edición de Tasa de Comisión */}
      {editingStoreRate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 dark:bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-sm w-full max-h-[90dvh] overflow-y-auto overflow-x-hidden p-5 sm:p-6 shadow-2xl space-y-4 animate-scale-in">
            <div className="flex items-center gap-2 pb-2 border-b dark:border-slate-800">
              <Percent className="h-5 w-5 text-purple-600" />
              <h3 className="text-sm font-black uppercase text-slate-900 dark:text-white">
                Tasa de Comisión
              </h3>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400">
              Modifica el porcentaje de comisión aplicado a <strong>{editingStoreRate.storeName}</strong>:
            </p>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-500">Porcentaje (%)</label>
              <div className="relative">
                <Input
                  type="number"
                  min="0"
                  max="50"
                  step="0.5"
                  value={newRateInput}
                  onChange={(e) => setNewRateInput(e.target.value)}
                  className="font-mono font-bold text-base h-10 rounded-xl pr-8"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 font-bold text-slate-400">%</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => setEditingStoreRate(null)}
                className="flex-1 rounded-xl h-10 text-xs font-bold"
              >
                Cancelar
              </Button>
              <Button
                onClick={handleSaveStoreCommissionRate}
                className="flex-1 rounded-xl h-10 text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white"
              >
                Guardar Tasa
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
