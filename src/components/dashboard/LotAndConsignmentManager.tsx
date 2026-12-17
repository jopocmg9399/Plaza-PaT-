import React, { useState, useEffect } from 'react';
import { collection, query, where, getDocs, addDoc, doc, updateDoc } from 'firebase/firestore';
import { db, auth } from '../../firebase';
import { 
  Boxes, Plus, DollarSign, Truck, FileSpreadsheet, CheckCircle2, 
  Clock, AlertCircle, Trash2, ArrowRight, ShieldAlert, Package,
  Layers, RefreshCw, Calculator, UserCheck
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { 
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue 
} from '@/components/ui/select';
import { toast } from 'sonner';
import { Product, Supplier, InventoryLot, InventoryLotItem, SupplierPayable } from '../../types';

interface LotAndConsignmentManagerProps {
  storeId?: string;
  storeName?: string;
}

export default function LotAndConsignmentManager({ storeId, storeName = 'Mi Tienda' }: LotAndConsignmentManagerProps) {
  const [activeSubTab, setActiveSubTab] = useState<'lots' | 'consignments' | 'payables'>('lots');
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [lots, setLots] = useState<InventoryLot[]>([]);
  const [payables, setPayables] = useState<SupplierPayable[]>([]);
  const [loading, setLoading] = useState(true);

  // New Lot Form State
  const [isCreatingLot, setIsCreatingLot] = useState(false);
  const [lotNumber, setLotNumber] = useState(`LOTE-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 900) + 100)}`);
  const [lotDate, setLotDate] = useState(new Date().toISOString().split('T')[0]);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('');
  const [customSupplierName, setCustomSupplierName] = useState('');
  const [stockType, setStockType] = useState<'own' | 'consignment'>('own');
  const [totalFreightCUP, setTotalFreightCUP] = useState<number>(0);
  const [lotNotes, setLotNotes] = useState('');
  
  // Lot items lines
  const [lotLines, setLotLines] = useState<Array<{
    productId: string;
    productName: string;
    units: number;
    baseCostPerUnit: number;
    retailPrice: number;
  }>>([
    { productId: '', productName: '', units: 10, baseCostPerUnit: 100, retailPrice: 150 }
  ]);

  const loadAllData = async (showToast = false) => {
    if (!storeId) return;
    try {
      setLoading(true);
      if (showToast) {
        toast.info('Sincronizando lotes y consignaciones...', {
          description: 'Cargando inventario y proveedores en tiempo real.'
        });
      }

      // 1. Fetch Products
      const prodQ = query(collection(db, 'products'), where('storeId', '==', storeId));
      const prodSnap = await getDocs(prodQ);
      const prodList: Product[] = [];
      prodSnap.forEach((d) => prodList.push({ id: d.id, ...d.data() } as Product));
      setProducts(prodList);

      // 2. Fetch Suppliers
      const suppQ = query(collection(db, 'suppliers'), where('storeId', '==', storeId));
      const suppSnap = await getDocs(suppQ);
      const suppList: Supplier[] = [];
      suppSnap.forEach((d) => suppList.push({ id: d.id, ...d.data() } as Supplier));
      setSuppliers(suppList);

      // 3. Fetch Inventory Lots
      const lotsQ = query(collection(db, 'inventory_lots'), where('storeId', '==', storeId));
      const lotsSnap = await getDocs(lotsQ);
      const lotsList: InventoryLot[] = [];
      lotsSnap.forEach((d) => lotsList.push({ id: d.id, ...d.data() } as InventoryLot));
      lotsList.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      setLots(lotsList);

      // 4. Fetch Supplier Payables
      const payQ = query(collection(db, 'supplier_payables'), where('storeId', '==', storeId));
      const paySnap = await getDocs(payQ);
      const payList: SupplierPayable[] = [];
      paySnap.forEach((d) => payList.push({ id: d.id, ...d.data() } as SupplierPayable));
      payList.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      setPayables(payList);

      if (showToast) {
        toast.success('¡Lotes e inventario actualizados!', {
          description: `${lotsList.length} lotes y ${suppList.length} proveedores al día.`
        });
      }
    } catch (e) {
      console.error('Error al cargar datos de lotes y consignación:', e);
      if (showToast) {
        toast.error('Error al recargar lotes');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllData(false);
  }, [storeId]);

  // Prorating Calculation
  const totalUnits = lotLines.reduce((sum, item) => sum + (Number(item.units) || 0), 0);
  const totalPurchaseCost = lotLines.reduce((sum, item) => sum + ((Number(item.units) || 0) * (Number(item.baseCostPerUnit) || 0)), 0);
  const proratedFreightPerUnit = totalUnits > 0 ? (Number(totalFreightCUP) || 0) / totalUnits : 0;
  const totalCostWithFreight = totalPurchaseCost + (Number(totalFreightCUP) || 0);

  const addLotLine = () => {
    setLotLines((prev) => [
      ...prev,
      { productId: '', productName: '', units: 1, baseCostPerUnit: 0, retailPrice: 0 }
    ]);
  };

  const removeLotLine = (index: number) => {
    if (lotLines.length <= 1) return;
    setLotLines((prev) => prev.filter((_, idx) => idx !== index));
  };

  const updateLotLine = (index: number, field: string, value: any) => {
    setLotLines((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      
      // Auto fill name and cost if product selected
      if (field === 'productId') {
        const found = products.find((p) => p.id === value);
        if (found) {
          updated[index].productName = found.name;
          updated[index].baseCostPerUnit = found.cost || 0;
          updated[index].retailPrice = found.price || 0;
        }
      }
      return updated;
    });
  };

  const handleSaveLot = async () => {
    if (!storeId) return;
    if (lotLines.length === 0 || totalUnits <= 0) {
      toast.error('Agrega al menos un producto y una cantidad válida');
      return;
    }

    const supplierObj = suppliers.find((s) => s.id === selectedSupplierId);
    const resolvedSupplierName = supplierObj ? supplierObj.name : (customSupplierName || 'Proveedor General');

    try {
      // 1. Build lot items with prorated costs
      const lotItems: InventoryLotItem[] = lotLines.map((line) => {
        const finalCost = (Number(line.baseCostPerUnit) || 0) + proratedFreightPerUnit;
        return {
          productId: line.productId,
          productName: line.productName || 'Producto',
          units: Number(line.units) || 0,
          baseCostPerUnit: Number(line.baseCostPerUnit) || 0,
          proratedFreightPerUnit: Math.round(proratedFreightPerUnit * 100) / 100,
          finalCostPerUnit: Math.round(finalCost * 100) / 100,
          retailPrice: Number(line.retailPrice) || 0,
          subtotalCost: Math.round(finalCost * (Number(line.units) || 0) * 100) / 100,
        };
      });

      const newLot: Omit<InventoryLot, 'id'> = {
        storeId,
        lotNumber,
        date: lotDate,
        supplierId: selectedSupplierId || undefined,
        supplierName: resolvedSupplierName,
        stockType,
        totalFreightCUP: Number(totalFreightCUP) || 0,
        notes: lotNotes,
        items: lotItems,
        totalUnits,
        totalPurchaseCostCUP: totalPurchaseCost,
        totalCostWithFreightCUP: totalCostWithFreight,
        paymentStatus: stockType === 'own' ? 'pending' : 'pending',
        paidAmountCUP: 0,
        createdAt: Date.now(),
      };

      const docRef = await addDoc(collection(db, 'inventory_lots'), {
        ...newLot,
        storeOwnerId: auth.currentUser?.uid || '',
      });

      // 2. Update each Product: increase stock and apply prorated real cost
      for (const item of lotItems) {
        if (item.productId) {
          const existingProd = products.find((p) => p.id === item.productId);
          if (existingProd) {
            const currentStock = existingProd.stock || 0;
            const newStock = currentStock + item.units;
            
            // Weighted average cost or latest prorated cost
            const updatedCost = item.finalCostPerUnit;

            await updateDoc(doc(db, 'products', item.productId), {
              stock: newStock,
              cost: updatedCost,
              baseCost: item.baseCostPerUnit,
              proratedFreight: item.proratedFreightPerUnit,
              stockType: stockType,
              supplierId: selectedSupplierId || null,
              supplierName: resolvedSupplierName,
              lotNumber: lotNumber,
              updatedAt: Date.now(),
            });
          }
        }
      }

      // 3. Create Accounts Payable record for the supplier
      const newPayable: Omit<SupplierPayable, 'id'> = {
        storeId,
        supplierId: selectedSupplierId || '',
        supplierName: resolvedSupplierName,
        lotId: docRef.id,
        lotNumber,
        stockType,
        concept: stockType === 'own' 
          ? `Lote ${lotNumber} (Compra Propia con flete prorrateado)`
          : `Lote ${lotNumber} (Consignación - Liquidar al vender)`,
        totalDueCUP: stockType === 'own' ? totalCostWithFreight : 0, // Consignment accumulates as sold
        paidAmountCUP: 0,
        balanceDueCUP: stockType === 'own' ? totalCostWithFreight : 0,
        status: 'pending',
        createdAt: Date.now(),
      };
      await addDoc(collection(db, 'supplier_payables'), {
        ...newPayable,
        storeOwnerId: auth.currentUser?.uid || '',
      });

      toast.success(`¡Lote ${lotNumber} recibido con éxito! Flete prorrateado a $${proratedFreightPerUnit.toFixed(2)} CUP por unidad.`);
      setIsCreatingLot(false);
      // Reset form
      setLotNumber(`LOTE-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 900) + 100)}`);
      setLotLines([{ productId: '', productName: '', units: 10, baseCostPerUnit: 100, retailPrice: 150 }]);
      setTotalFreightCUP(0);
      loadAllData();
    } catch (err) {
      console.error(err);
      toast.error('Error al guardar el lote de inventario');
    }
  };

  // Consignment Liquidation Handler
  const handleLiquidateConsignment = async (product: Product, unitsToPay: number, unitCost: number) => {
    if (!storeId || !product.id || unitsToPay <= 0) return;
    const totalAmount = unitsToPay * unitCost;

    try {
      const currentPaid = product.consignmentPaidUnits || 0;
      const newPaidUnits = currentPaid + unitsToPay;

      await updateDoc(doc(db, 'products', product.id), {
        consignmentPaidUnits: newPaidUnits,
      });

      // Register payment in supplier payables
      await addDoc(collection(db, 'supplier_payables'), {
        storeId,
        storeOwnerId: auth.currentUser?.uid || '',
        supplierId: product.supplierId || '',
        supplierName: product.supplierName || 'Proveedor Consignación',
        stockType: 'consignment',
        concept: `Liquidación por venta de ${unitsToPay} unid. de ${product.name}`,
        totalDueCUP: totalAmount,
        paidAmountCUP: totalAmount,
        balanceDueCUP: 0,
        status: 'paid',
        createdAt: Date.now(),
      });

      toast.success(`Liquidación registrada: $${totalAmount.toLocaleString()} CUP pagados al proveedor por ${unitsToPay} unidades vendidas.`);
      loadAllData();
    } catch (e) {
      toast.error('Error al registrar liquidación');
    }
  };

  // Products on consignment
  const consignmentProducts = products.filter((p) => p.stockType === 'consignment');

  // Supplier Payables stats
  const totalPendingDebtCUP = payables
    .filter((p) => p.status !== 'paid')
    .reduce((sum, p) => sum + (p.balanceDueCUP || 0), 0);

  const totalPaidDebtCUP = payables.reduce((sum, p) => sum + (p.paidAmountCUP || 0), 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-foreground flex items-center gap-2">
            <span>Lotes, Fletes & Consignación</span>
            <Badge className="bg-primary/10 text-primary border-primary/20 text-xs font-bold">
              Gestión Avanzada
            </Badge>
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Recepción por lotes con prorrateo de flete, productos en consignación vs propios y control de cuentas por pagar.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => loadAllData(true)}
            disabled={loading}
            className="rounded-xl text-xs font-bold gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Recargando...' : 'Recargar'}
          </Button>

          <Button
            onClick={() => setIsCreatingLot(true)}
            size="sm"
            className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs gap-1.5 rounded-xl shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Nueva Recepción de Lote
          </Button>
        </div>
      </div>

      {/* Sub tabs */}
      <div className="flex items-center gap-2 border-b border-border pb-2">
        <Button
          variant={activeSubTab === 'lots' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveSubTab('lots')}
          className="rounded-xl text-xs font-bold gap-1.5"
        >
          <Boxes className="w-3.5 h-3.5" />
          Lotes Recibidos ({lots.length})
        </Button>
        <Button
          variant={activeSubTab === 'consignments' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveSubTab('consignments')}
          className="rounded-xl text-xs font-bold gap-1.5"
        >
          <UserCheck className="w-3.5 h-3.5" />
          Liquidación de Consignación ({consignmentProducts.length})
        </Button>
        <Button
          variant={activeSubTab === 'payables' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveSubTab('payables')}
          className="rounded-xl text-xs font-bold gap-1.5"
        >
          <DollarSign className="w-3.5 h-3.5" />
          Cuentas por Pagar Proveedores (${totalPendingDebtCUP.toLocaleString()} CUP)
        </Button>
      </div>

      {/* TAB 1: LOTES RECIBIDOS */}
      {activeSubTab === 'lots' && (
        <div className="space-y-4">
          {lots.length === 0 ? (
            <div className="text-center py-12 bg-muted/20 border border-dashed rounded-2xl">
              <Boxes className="w-10 h-10 text-muted-foreground/50 mx-auto mb-2" />
              <p className="text-sm font-semibold text-foreground">No se han registrado lotes de mercancía</p>
              <p className="text-xs text-muted-foreground mt-1">
                Haz clic en "Nueva Recepción de Lote" para ingresar mercancías y prorratear el costo de flete.
              </p>
            </div>
          ) : (
            lots.map((lot) => (
              <Card key={lot.id} className="p-4 sm:p-5 border border-border bg-card">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-border pb-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-sm text-foreground">{lot.lotNumber}</span>
                      <Badge className={lot.stockType === 'consignment' ? 'bg-amber-500/10 text-amber-600 border-amber-500/30 text-[10px]' : 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-[10px]'}>
                        {lot.stockType === 'consignment' ? 'En Consignación' : 'Producto Propio'}
                      </Badge>
                      <span className="text-xs text-muted-foreground">Fecha: {lot.date}</span>
                    </div>
                    <p className="text-xs font-bold text-foreground">
                      Proveedor: <span className="text-primary">{lot.supplierName}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-4 text-xs">
                    <div>
                      <span className="text-muted-foreground block text-[10px] uppercase font-bold">Unidades Totales</span>
                      <strong className="text-foreground text-sm">{lot.totalUnits}</strong>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[10px] uppercase font-bold">Flete Total</span>
                      <strong className="text-foreground text-sm">${lot.totalFreightCUP?.toLocaleString()} CUP</strong>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[10px] uppercase font-bold">Costo Total Compra</span>
                      <strong className="text-emerald-600 text-sm">${lot.totalCostWithFreightCUP?.toLocaleString()} CUP</strong>
                    </div>
                  </div>
                </div>

                {/* Items in the lot */}
                <div className="pt-3 overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="text-[10px] uppercase text-muted-foreground font-black border-b border-border">
                        <th className="pb-1.5">Producto</th>
                        <th className="pb-1.5 text-center">Unidades</th>
                        <th className="pb-1.5 text-right">Costo Base</th>
                        <th className="pb-1.5 text-right">Flete Prorrateado</th>
                        <th className="pb-1.5 text-right">Costo Real Unitario</th>
                        <th className="pb-1.5 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/40 font-medium">
                      {(lot.items || []).map((it, idx) => (
                        <tr key={idx} className="hover:bg-muted/20">
                          <td className="py-2 font-bold text-foreground">{it.productName}</td>
                          <td className="py-2 text-center">{it.units}</td>
                          <td className="py-2 text-right">${it.baseCostPerUnit} CUP</td>
                          <td className="py-2 text-right text-amber-600 font-bold">+${it.proratedFreightPerUnit} CUP</td>
                          <td className="py-2 text-right text-emerald-600 font-bold">${it.finalCostPerUnit} CUP</td>
                          <td className="py-2 text-right font-black text-foreground">${it.subtotalCost?.toLocaleString()} CUP</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {/* TAB 2: LIQUIDACIÓN DE CONSIGNACIÓN */}
      {activeSubTab === 'consignments' && (
        <div className="space-y-4">
          <Card className="p-4 bg-amber-500/5 border border-amber-500/20">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-bold text-foreground">¿Cómo funciona la Consignación en el negocio?</h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Los productos en consignación no generan deuda inmediata. El pago al proveedor se liquida 
                  <strong> única y exclusivamente por las unidades que hayan sido efectivamente vendidas</strong> al cliente final.
                </p>
              </div>
            </div>
          </Card>

          {consignmentProducts.length === 0 ? (
            <div className="text-center py-12 bg-muted/20 border border-dashed rounded-2xl">
              <UserCheck className="w-10 h-10 text-muted-foreground/50 mx-auto mb-2" />
              <p className="text-sm font-semibold text-foreground">No hay productos en consignación activos</p>
              <p className="text-xs text-muted-foreground mt-1">
                Al ingresar un lote seleccionando "En Consignación", los productos aparecerán aquí para control de liquidación.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {consignmentProducts.map((p) => {
                const stock = p.stock || 0;
                const costPactado = p.cost || p.baseCost || 0;
                const paidUnits = p.consignmentPaidUnits || 0;
                const soldUnits = p.consignmentSoldUnits || Math.max(0, 50 - stock); // Estimated sold from original lot
                const pendingUnitsToPay = Math.max(0, soldUnits - paidUnits);
                const pendingAmountToPay = pendingUnitsToPay * costPactado;

                return (
                  <Card key={p.id} className="p-4 border border-border bg-card space-y-3">
                    <div className="flex items-center justify-between border-b border-border pb-2">
                      <div>
                        <h4 className="font-bold text-sm text-foreground">{p.name}</h4>
                        <span className="text-xs text-muted-foreground">
                          Proveedor: {p.supplierName || 'No asignado'}
                        </span>
                      </div>
                      <Badge className="bg-amber-500/10 text-amber-600 text-[10px] font-bold">
                        Consignación
                      </Badge>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                      <div className="p-2 rounded-xl bg-muted/40">
                        <span className="text-[10px] text-muted-foreground uppercase font-bold block">En Stock</span>
                        <strong className="text-foreground text-sm">{stock}</strong>
                      </div>
                      <div className="p-2 rounded-xl bg-muted/40">
                        <span className="text-[10px] text-muted-foreground uppercase font-bold block">Vendidas</span>
                        <strong className="text-emerald-600 text-sm">{soldUnits}</strong>
                      </div>
                      <div className="p-2 rounded-xl bg-muted/40">
                        <span className="text-[10px] text-muted-foreground uppercase font-bold block">Por Liquidar</span>
                        <strong className="text-rose-600 text-sm">{pendingUnitsToPay}</strong>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1">
                      <span className="text-muted-foreground">
                        Costo Pactado: <strong>${costPactado} CUP</strong>
                      </span>
                      <span className="text-sm font-black text-foreground">
                        A Pagar: <strong className="text-rose-600">${pendingAmountToPay.toLocaleString()} CUP</strong>
                      </span>
                    </div>

                    <Button
                      size="sm"
                      disabled={pendingUnitsToPay <= 0}
                      onClick={() => handleLiquidateConsignment(p, pendingUnitsToPay, costPactado)}
                      className="w-full bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Liquidar {pendingUnitsToPay} Unidades Vendidas
                    </Button>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CUENTAS POR PAGAR A PROVEEDORES */}
      {activeSubTab === 'payables' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Card className="p-4 border border-rose-500/20 bg-rose-500/5">
              <span className="text-xs font-bold text-rose-600 uppercase">Deuda Pendiente con Proveedores</span>
              <h3 className="text-2xl font-black text-rose-700 dark:text-rose-400 mt-1">
                ${totalPendingDebtCUP.toLocaleString()} CUP
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Obligaciones por lotes propios y liquidaciones por pagar.
              </p>
            </Card>

            <Card className="p-4 border border-emerald-500/20 bg-emerald-500/5">
              <span className="text-xs font-bold text-emerald-600 uppercase">Total Liquidado / Pagado</span>
              <h3 className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-1">
                ${totalPaidDebtCUP.toLocaleString()} CUP
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Historial de pagos efectuados a proveedores.
              </p>
            </Card>
          </div>

          {payables.length === 0 ? (
            <div className="text-center py-12 bg-muted/20 border border-dashed rounded-2xl">
              <DollarSign className="w-10 h-10 text-muted-foreground/50 mx-auto mb-2" />
              <p className="text-sm font-semibold text-foreground">No hay cuentas por pagar registradas</p>
              <p className="text-xs text-muted-foreground mt-1">Todas las obligaciones se encuentran saldadas al día.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {payables.map((pay) => (
                <Card key={pay.id} className="p-4 border border-border bg-card">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-foreground">{pay.supplierName}</span>
                        <Badge className={pay.status === 'paid' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600'}>
                          {pay.status === 'paid' ? 'Saldado' : 'Pendiente'}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">{pay.concept}</p>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <span className="text-sm font-black text-foreground block">
                          ${pay.totalDueCUP?.toLocaleString()} CUP
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          Pagado: ${pay.paidAmountCUP?.toLocaleString()} CUP
                        </span>
                      </div>

                      {pay.status !== 'paid' && (
                        <Button
                          size="sm"
                          onClick={async () => {
                            try {
                              await updateDoc(doc(db, 'supplier_payables', pay.id), {
                                status: 'paid',
                                paidAmountCUP: pay.totalDueCUP,
                                balanceDueCUP: 0,
                              });
                              toast.success('Cuenta marcada como saldada.');
                              loadAllData();
                            } catch (e) {
                              toast.error('Error al actualizar cuenta');
                            }
                          }}
                          className="rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          Marcar Pagado
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL: RECEPCIÓN DE LOTE DE MERCANCÍAS */}
      {isCreatingLot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-card border-2 border-border rounded-3xl shadow-2xl max-w-2xl w-full p-4 sm:p-6 space-y-5 max-h-[90dvh] overflow-y-auto overflow-x-hidden animate-scale-in">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                  <Boxes className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-foreground">
                    Recepción de Lote & Prorrateo de Transporte
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Ingresa mercancía, asigna flete y el sistema calculará el costo unitario real.
                  </p>
                </div>
              </div>
            </div>

            {/* General Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-muted-foreground">Código de Lote</label>
                <Input 
                  value={lotNumber} 
                  onChange={(e) => setLotNumber(e.target.value)} 
                  className="rounded-xl text-xs h-9 font-mono font-bold" 
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-muted-foreground">Fecha de Recepción</label>
                <Input 
                  type="date"
                  value={lotDate} 
                  onChange={(e) => setLotDate(e.target.value)} 
                  className="rounded-xl text-xs h-9" 
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-muted-foreground">Proveedor</label>
                <Select value={selectedSupplierId} onValueChange={setSelectedSupplierId}>
                  <SelectTrigger className="rounded-xl text-xs h-9">
                    <SelectValue placeholder="Seleccionar proveedor registrado..." />
                  </SelectTrigger>
                  <SelectContent>
                    {suppliers.map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                    ))}
                    <SelectItem value="other">Otro Proveedor (Especificar)</SelectItem>
                  </SelectContent>
                </Select>
                {selectedSupplierId === 'other' && (
                  <Input 
                    placeholder="Nombre del proveedor" 
                    value={customSupplierName} 
                    onChange={(e) => setCustomSupplierName(e.target.value)}
                    className="rounded-xl text-xs h-8 mt-1" 
                  />
                )}
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-muted-foreground">Modalidad de Adquisición</label>
                <Select value={stockType} onValueChange={(val: any) => setStockType(val)}>
                  <SelectTrigger className="rounded-xl text-xs h-9 font-bold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="own">Producto Propio (Pago total al recibir)</SelectItem>
                    <SelectItem value="consignment">En Consignación (Se liquida al venderse)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Freight Prorating Section */}
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-amber-600 font-bold text-xs">
                  <Truck className="w-4 h-4" />
                  <span>Prorrateo de Costo de Flete / Transporte</span>
                </div>
                <Badge className="bg-amber-500 text-slate-950 font-black text-[10px]">
                  Flete por unidad: ${proratedFreightPerUnit.toFixed(2)} CUP
                </Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-black uppercase text-muted-foreground">Costo Total del Flete (CUP)</label>
                  <Input
                    type="number"
                    value={totalFreightCUP || ''}
                    onChange={(e) => setTotalFreightCUP(Number(e.target.value))}
                    placeholder="Ej. 2500 CUP"
                    className="rounded-xl text-xs h-9 bg-background font-bold text-amber-600"
                  />
                </div>
                <div className="text-xs text-muted-foreground flex flex-col justify-center">
                  <span>El monto del transporte se reparte automáticamente entre las <strong>{totalUnits} unidades</strong> recibidas en este lote.</span>
                </div>
              </div>
            </div>

            {/* Product Lines */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase text-foreground">Productos del Lote</span>
                <Button 
                  size="sm" 
                  variant="outline" 
                  onClick={addLotLine}
                  className="rounded-xl text-[11px] font-bold h-7 gap-1"
                >
                  <Plus className="w-3 h-3" />
                  Agregar Fila
                </Button>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {lotLines.map((line, idx) => {
                  const itemFinalCost = (Number(line.baseCostPerUnit) || 0) + proratedFreightPerUnit;
                  return (
                    <div key={idx} className="p-3 rounded-xl border border-border bg-muted/20 space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <div className="sm:col-span-5">
                          <Select 
                            value={line.productId} 
                            onValueChange={(val) => updateLotLine(idx, 'productId', val)}
                          >
                            <SelectTrigger className="rounded-xl text-xs h-8">
                              <SelectValue placeholder="Seleccionar producto..." />
                            </SelectTrigger>
                            <SelectContent>
                              {products.map((p) => (
                                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="sm:col-span-2">
                          <Input
                            type="number"
                            placeholder="Cant."
                            value={line.units || ''}
                            onChange={(e) => updateLotLine(idx, 'units', Number(e.target.value))}
                            className="rounded-xl text-xs h-8"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <Input
                            type="number"
                            placeholder="Costo Unit."
                            value={line.baseCostPerUnit || ''}
                            onChange={(e) => updateLotLine(idx, 'baseCostPerUnit', Number(e.target.value))}
                            className="rounded-xl text-xs h-8"
                          />
                        </div>

                        <div className="sm:col-span-2 text-right">
                          <span className="text-[11px] font-bold text-emerald-600 block">
                            ${itemFinalCost.toFixed(1)} CUP
                          </span>
                          <span className="text-[9px] text-muted-foreground block">
                            Costo c/flete
                          </span>
                        </div>

                        <div className="sm:col-span-1 text-center">
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => removeLotLine(idx)}
                            disabled={lotLines.length <= 1}
                            className="h-7 w-7 text-rose-500 hover:text-rose-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Total summary */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-muted/40 border border-border text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-muted-foreground">Unidades: <strong>{totalUnits}</strong></span>
                <span className="mx-1">•</span>
                <span className="text-muted-foreground">Subtotal Compra: <strong>${totalPurchaseCost.toLocaleString()} CUP</strong></span>
              </div>
              <div>
                <span className="text-sm font-black text-foreground">
                  Total Lote (con Flete): <strong className="text-emerald-600">${totalCostWithFreight.toLocaleString()} CUP</strong>
                </span>
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-col-reverse sm:flex-row flex-wrap items-stretch sm:items-center gap-2 pt-2 border-t border-border">
              <Button
                variant="outline"
                onClick={() => setIsCreatingLot(false)}
                className="flex-1 min-h-10 h-auto py-2 rounded-xl text-xs font-bold"
              >
                Cancelar
              </Button>

              <Button
                onClick={handleSaveLot}
                className="flex-1 min-h-10 h-auto py-2 px-4 bg-primary hover:bg-primary/90 text-primary-foreground font-black text-xs uppercase tracking-wider rounded-xl shadow-sm whitespace-normal text-center"
              >
                Guardar Lote & Actualizar Inventario
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
