import React, { useState, useEffect } from 'react';
import { collection, query, where, getDocs, addDoc, doc, updateDoc } from 'firebase/firestore';
import { db, auth } from '../../firebase';
import { 
  DollarSign, Calendar, TrendingUp, Download, CheckCircle2, 
  Clock, ArrowUpRight, ShieldCheck, Wallet, RefreshCw, BarChart2
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { exportDailyClosingPDF } from '../../utils/pdfExporter';
import { Order, Product, DailyClose, SupplierPayable } from '../../types';

interface DailyFinancialClosingProps {
  storeId?: string;
  storeName?: string;
}

export default function DailyFinancialClosing({ storeId, storeName = 'Mi Negocio' }: DailyFinancialClosingProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [payables, setPayables] = useState<SupplierPayable[]>([]);
  const [closingHistory, setClosingHistory] = useState<DailyClose[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [closingNotes, setClosingNotes] = useState('');
  const [isSavingClose, setIsSavingClose] = useState(false);

  // Exchange rates for multi-currency reporting (in CUP)
  const [usdRate, setUsdRate] = useState<number>(320);
  const [eurRate, setEurRate] = useState<number>(335);

  const loadData = async () => {
    if (!storeId) return;
    try {
      setLoading(true);

      // 1. Fetch Orders for the store
      const ordQ = query(collection(db, 'orders'), where('storeId', '==', storeId));
      const ordSnap = await getDocs(ordQ);
      const ordList: Order[] = [];
      ordSnap.forEach((d) => ordList.push({ id: d.id, ...d.data() } as Order));
      setOrders(ordList);

      // 2. Fetch Products
      const prodQ = query(collection(db, 'products'), where('storeId', '==', storeId));
      const prodSnap = await getDocs(prodQ);
      const prodList: Product[] = [];
      prodSnap.forEach((d) => prodList.push({ id: d.id, ...d.data() } as Product));
      setProducts(prodList);

      // 3. Fetch Supplier Payables
      const payQ = query(collection(db, 'supplier_payables'), where('storeId', '==', storeId));
      const paySnap = await getDocs(payQ);
      const payList: SupplierPayable[] = [];
      paySnap.forEach((d) => payList.push({ id: d.id, ...d.data() } as SupplierPayable));
      setPayables(payList);

      // 4. Fetch Closing History
      const closeQ = query(collection(db, 'daily_closes'), where('storeId', '==', storeId));
      const closeSnap = await getDocs(closeQ);
      const closeList: DailyClose[] = [];
      closeSnap.forEach((d) => closeList.push({ id: d.id, ...d.data() } as DailyClose));
      closeList.sort((a, b) => {
        const timeA = typeof a.closedAt === 'number' ? a.closedAt : (a.closedAt?.toMillis ? a.closedAt.toMillis() : 0);
        const timeB = typeof b.closedAt === 'number' ? b.closedAt : (b.closedAt?.toMillis ? b.closedAt.toMillis() : 0);
        return timeB - timeA;
      });
      setClosingHistory(closeList);
    } catch (e) {
      console.error('Error al cargar datos financieros:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [storeId]);

  // Filter orders matching selected date
  const ordersForDate = orders.filter((o) => {
    let orderDateStr = '';
    if (typeof o.createdAt === 'number') {
      orderDateStr = new Date(o.createdAt).toISOString().split('T')[0];
    } else if (o.createdAt?.toDate) {
      orderDateStr = o.createdAt.toDate().toISOString().split('T')[0];
    } else {
      orderDateStr = new Date().toISOString().split('T')[0];
    }
    return orderDateStr === selectedDate;
  });

  // Calculate Multi-Currency Totals
  let totalSalesCUP = 0;
  let cashCUP = 0;
  let transferCUP = 0;
  let salesUSD = 0;
  let salesEUR = 0;
  let salesZelle = 0;
  let totalCostCUP = 0;

  ordersForDate.forEach((ord) => {
    const orderTotal = ord.totalCUP || ord.total || 0;
    totalSalesCUP += orderTotal;

    const method = (ord.paymentMethod || '').toLowerCase();
    if (method.includes('transfer') || method.includes('banco') || method.includes('enzona')) {
      transferCUP += orderTotal;
    } else if (method.includes('zelle')) {
      salesZelle += Math.round(orderTotal / usdRate);
    } else if (method.includes('usd') || method.includes('dolar')) {
      salesUSD += Math.round(orderTotal / usdRate);
    } else if (method.includes('eur') || method.includes('euro')) {
      salesEUR += Math.round(orderTotal / eurRate);
    } else {
      cashCUP += orderTotal;
    }

    // Estimate COGS from product costs
    (ord.items || []).forEach((item) => {
      const prod = products.find((p) => p.id === item.productId || p.name === item.name);
      const unitCost = prod?.cost || prod?.baseCost || (item.price * 0.7);
      totalCostCUP += unitCost * (item.quantity || 1);
    });
  });

  // Platform Commission (e.g. 5%)
  const commissionCUP = Math.round(totalSalesCUP * 0.05);
  const grossMarginCUP = Math.max(0, totalSalesCUP - totalCostCUP);
  const netProfitCUP = Math.max(0, grossMarginCUP - commissionCUP);
  const marginPercentage = totalSalesCUP > 0 ? ((netProfitCUP / totalSalesCUP) * 100).toFixed(1) : '0.0';

  // Pending payables
  const pendingPayablesCUP = payables
    .filter((p) => p.status !== 'paid')
    .reduce((sum, p) => sum + (p.balanceDueCUP || 0), 0);

  const handleExportPDF = () => {
    exportDailyClosingPDF({
      storeName,
      dateStr: selectedDate,
      totalSalesCUP,
      cashCUP,
      transferCUP,
      salesUSD,
      salesEUR,
      salesZelle,
      totalCostCUP,
      grossMarginCUP,
      commissionCUP,
      netProfitCUP,
      pendingPayablesCUP,
      ordersCount: ordersForDate.length,
    });
    toast.success('Acta de Cierre de Día generada en PDF con sello oficial [ LOGO ].');
  };

  const handleConfirmDailyClose = async () => {
    if (!storeId) return;
    try {
      setIsSavingClose(true);

      const closeRecord: Omit<DailyClose, 'id'> = {
        storeId,
        closedAt: Date.now(),
        closedBy: 'Administrador de Tienda',
        totalSalesCUP,
        totalSalesMLC: 0,
        ordersCount: ordersForDate.length,
        notes: closingNotes || `Cierre correspondiente a ${selectedDate}`,
        cashCUP,
        transferCUP,
        salesUSD,
        salesEUR,
        salesZelle,
        totalCostCUP,
        grossMarginCUP,
        commissionCUP,
        netProfitCUP,
        pendingPayablesCUP,
        completedOrdersCount: ordersForDate.filter((o) => o.status === 'entregado').length,
        pendingOrdersCount: ordersForDate.filter((o) => o.status === 'pendiente').length,
        orderIdsClosed: ordersForDate.map((o) => o.id!),
      };

      await addDoc(collection(db, 'daily_closes'), {
        ...closeRecord,
        storeOwnerId: auth.currentUser?.uid || '',
      });

      toast.success('¡Cierre de Día guardado y archivado correctamente!');
      loadData();
    } catch (e) {
      console.error(e);
      toast.error('Error al guardar el cierre de día');
    } finally {
      setIsSavingClose(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-foreground flex items-center gap-2">
            <span>Finanzas Multi-Monetarias & Cierre de Día</span>
            <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 text-xs font-bold">
              Contabilidad Automática
            </Badge>
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Control de ingresos en CUP, USD, EUR y Zelle, cálculo de rentabilidad neta y emisión de Acta de Cierre en PDF.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="rounded-xl text-xs h-9 w-40 font-bold"
          />

          <Button
            variant="outline"
            size="sm"
            onClick={loadData}
            className="rounded-xl text-xs font-bold gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </Button>

          <Button
            onClick={handleExportPDF}
            size="sm"
            className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold gap-1.5 shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            Descargar Acta PDF
          </Button>
        </div>
      </div>

      {/* Main KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Sales */}
        <Card className="p-4 border border-border bg-card">
          <div className="flex items-center justify-between text-muted-foreground mb-1">
            <span className="text-[11px] font-black uppercase tracking-wider">Ventas Totales (Día)</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <h3 className="text-2xl font-black text-foreground">
            ${totalSalesCUP.toLocaleString()} <span className="text-xs font-bold text-muted-foreground">CUP</span>
          </h3>
          <p className="text-[11px] text-muted-foreground mt-1">
            {ordersForDate.length} pedidos procesados hoy
          </p>
        </Card>

        {/* Liquidity Cash vs Transfer */}
        <Card className="p-4 border border-border bg-card">
          <div className="flex items-center justify-between text-muted-foreground mb-1">
            <span className="text-[11px] font-black uppercase tracking-wider">Liquidez Disponible</span>
            <Wallet className="w-4 h-4 text-primary" />
          </div>
          <div className="text-sm font-bold text-foreground space-y-0.5">
            <div className="flex justify-between">
              <span className="text-xs text-muted-foreground">Efectivo en Caja:</span>
              <span className="font-mono">${cashCUP.toLocaleString()} CUP</span>
            </div>
            <div className="flex justify-between">
              <span className="text-xs text-muted-foreground">Transferencia:</span>
              <span className="font-mono">${transferCUP.toLocaleString()} CUP</span>
            </div>
          </div>
        </Card>

        {/* Net Profit */}
        <Card className="p-4 border border-emerald-500/20 bg-emerald-500/5">
          <div className="flex items-center justify-between text-emerald-600 mb-1">
            <span className="text-[11px] font-black uppercase tracking-wider">Ganancia Neta Limpia</span>
            <TrendingUp className="w-4 h-4" />
          </div>
          <h3 className="text-2xl font-black text-emerald-700 dark:text-emerald-400">
            ${netProfitCUP.toLocaleString()} <span className="text-xs font-bold text-muted-foreground">CUP</span>
          </h3>
          <p className="text-[11px] text-muted-foreground mt-1">
            Margen de rentabilidad: <strong className="text-emerald-600">{marginPercentage}%</strong>
          </p>
        </Card>

        {/* Accounts Payable */}
        <Card className="p-4 border border-rose-500/20 bg-rose-500/5">
          <div className="flex items-center justify-between text-rose-600 mb-1">
            <span className="text-[11px] font-black uppercase tracking-wider">Deuda Proveedores</span>
            <Clock className="w-4 h-4" />
          </div>
          <h3 className="text-2xl font-black text-rose-700 dark:text-rose-400">
            ${pendingPayablesCUP.toLocaleString()} <span className="text-xs font-bold text-muted-foreground">CUP</span>
          </h3>
          <p className="text-[11px] text-muted-foreground mt-1">
            Pendiente por lotes y consignaciones
          </p>
        </Card>
      </div>

      {/* Multi-Currency & Settlement Table */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Currencies Breakdown */}
        <Card className="p-5 border border-border">
          <CardHeader className="p-0 pb-4">
            <CardTitle className="text-base font-black text-foreground flex items-center justify-between">
              <span>Desglose por Divisas & Métodos de Pago</span>
              <Badge variant="outline" className="text-[10px]">Multi-Monetario</Badge>
            </CardTitle>
            <CardDescription className="text-xs">
              Mapeo de cobros registrados para la fecha seleccionada.
            </CardDescription>
          </CardHeader>

          <div className="space-y-3">
            <div className="flex items-center justify-between p-3 rounded-xl bg-muted/30 border border-border text-xs">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-emerald-500/10 text-emerald-600 font-black flex items-center justify-center text-[10px]">
                  $
                </span>
                <span className="font-bold text-foreground">Pesos Cubanos (CUP Total)</span>
              </div>
              <strong className="font-mono text-sm">${totalSalesCUP.toLocaleString()} CUP</strong>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-muted/30 border border-border text-xs">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-blue-500/10 text-blue-600 font-black flex items-center justify-center text-[10px]">
                  USD
                </span>
                <span className="font-bold text-foreground">Dólares Efectivo (USD)</span>
              </div>
              <strong className="font-mono text-sm">${salesUSD} USD</strong>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-muted/30 border border-border text-xs">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-indigo-500/10 text-indigo-600 font-black flex items-center justify-center text-[10px]">
                  €
                </span>
                <span className="font-bold text-foreground">Euros Efectivo (EUR)</span>
              </div>
              <strong className="font-mono text-sm">€{salesEUR} EUR</strong>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-muted/30 border border-border text-xs">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-purple-500/10 text-purple-600 font-black flex items-center justify-center text-[10px]">
                  Z
                </span>
                <span className="font-bold text-foreground">Cobros por Zelle (USD)</span>
              </div>
              <strong className="font-mono text-sm">${salesZelle} USD</strong>
            </div>
          </div>
        </Card>

        {/* Profitability Calculation Breakdown */}
        <Card className="p-5 border border-border flex flex-col justify-between">
          <div>
            <CardHeader className="p-0 pb-4">
              <CardTitle className="text-base font-black text-foreground flex items-center justify-between">
                <span>Estado de Resultados del Día</span>
                <Badge className="bg-primary/10 text-primary text-[10px]">Contable</Badge>
              </CardTitle>
              <CardDescription className="text-xs">
                Conciliación de ventas contra costos de adquisición y comisiones.
              </CardDescription>
            </CardHeader>

            <div className="space-y-2 text-xs divide-y divide-border/50 font-medium">
              <div className="flex justify-between py-1.5">
                <span className="text-muted-foreground">(+) Ingresos Brutos por Ventas</span>
                <span className="font-mono font-bold text-foreground">${totalSalesCUP.toLocaleString()} CUP</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-muted-foreground">(-) Costo de Mercancías Vendidas (COGS)</span>
                <span className="font-mono text-rose-600">-${totalCostCUP.toLocaleString()} CUP</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="font-bold text-foreground">(=) Margen Bruto Operativo</span>
                <span className="font-mono font-bold text-foreground">${grossMarginCUP.toLocaleString()} CUP</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-muted-foreground">(-) Comisión de Plataforma (5%)</span>
                <span className="font-mono text-amber-600">-${commissionCUP.toLocaleString()} CUP</span>
              </div>
              <div className="flex justify-between py-2 bg-emerald-500/10 px-2 rounded-xl">
                <span className="font-black text-emerald-800 dark:text-emerald-300 text-sm">(=) Ganancia Neta Real</span>
                <span className="font-mono font-black text-emerald-700 dark:text-emerald-400 text-base">
                  ${netProfitCUP.toLocaleString()} CUP
                </span>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-border mt-4">
            <Input
              placeholder="Notas o incidencias del cierre de caja (opcional)..."
              value={closingNotes}
              onChange={(e) => setClosingNotes(e.target.value)}
              className="rounded-xl text-xs h-9 mb-3"
            />

            <Button
              onClick={handleConfirmDailyClose}
              disabled={isSavingClose}
              className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-black text-xs uppercase tracking-wider rounded-xl shadow-sm gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              {isSavingClose ? 'Archivando Cierre...' : 'Cerrar Día y Archivar Registro'}
            </Button>
          </div>
        </Card>
      </div>

      {/* Historical Closings */}
      <Card className="p-5 border border-border">
        <CardHeader className="p-0 pb-4">
          <CardTitle className="text-base font-black text-foreground">
            Historial de Cierres de Día Archivados
          </CardTitle>
          <CardDescription className="text-xs">
            Registro cronológico de cierres contables y de caja de la tienda.
          </CardDescription>
        </CardHeader>

        {closingHistory.length === 0 ? (
          <p className="text-xs text-muted-foreground py-6 text-center">
            No se han registrado cierres anteriores. Los cierres archivados aparecerán en este historial.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="text-[10px] uppercase text-muted-foreground font-black border-b border-border">
                  <th className="pb-2">Fecha y Hora</th>
                  <th className="pb-2 text-center">Pedidos</th>
                  <th className="pb-2 text-right">Ventas CUP</th>
                  <th className="pb-2 text-right">Efectivo Caja</th>
                  <th className="pb-2 text-right">Transferencia</th>
                  <th className="pb-2 text-right">Ganancia Neta</th>
                  <th className="pb-2 text-center">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40 font-medium">
                {closingHistory.map((cl) => {
                  const dateDisplay = typeof cl.closedAt === 'number' 
                    ? new Date(cl.closedAt).toLocaleDateString('es-ES') 
                    : 'Cierre Reciente';
                  return (
                    <tr key={cl.id} className="hover:bg-muted/20">
                      <td className="py-2.5 font-bold text-foreground">{dateDisplay}</td>
                      <td className="py-2.5 text-center">{cl.ordersCount}</td>
                      <td className="py-2.5 text-right font-mono">${(cl.totalSalesCUP || 0).toLocaleString()}</td>
                      <td className="py-2.5 text-right font-mono">${(cl.cashCUP || 0).toLocaleString()}</td>
                      <td className="py-2.5 text-right font-mono">${(cl.transferCUP || 0).toLocaleString()}</td>
                      <td className="py-2.5 text-right font-mono font-bold text-emerald-600">
                        ${(cl.netProfitCUP || 0).toLocaleString()}
                      </td>
                      <td className="py-2.5 text-center">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            exportDailyClosingPDF({
                              storeName,
                              dateStr: dateDisplay,
                              totalSalesCUP: cl.totalSalesCUP || 0,
                              cashCUP: cl.cashCUP || 0,
                              transferCUP: cl.transferCUP || 0,
                              salesUSD: cl.salesUSD || 0,
                              salesEUR: cl.salesEUR || 0,
                              salesZelle: cl.salesZelle || 0,
                              totalCostCUP: cl.totalCostCUP || 0,
                              grossMarginCUP: cl.grossMarginCUP || 0,
                              commissionCUP: cl.commissionCUP || 0,
                              netProfitCUP: cl.netProfitCUP || 0,
                              pendingPayablesCUP: cl.pendingPayablesCUP || 0,
                              ordersCount: cl.ordersCount || 0,
                            });
                          }}
                          className="h-7 px-2 text-[10px] font-bold text-muted-foreground gap-1"
                        >
                          <Download className="w-3 h-3" /> PDF
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
