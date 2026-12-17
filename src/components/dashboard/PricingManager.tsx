import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Calculator, ShieldCheck, DollarSign, TrendingUp, TrendingDown, 
  AlertTriangle, CheckCircle2, Sparkles, Percent, Lock, EyeOff, 
  Search, Filter, RefreshCw, Save, Check, Box, Tag, Flame, 
  Clock, Zap, HelpCircle, Layers, ArrowRight, ArrowUpDown
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { toast } from 'sonner';
import { cn } from '../../lib/utils';
import { Product, Store, PackagingOption } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../firebase';
import { collection, query, where, getDocs, doc, setDoc } from 'firebase/firestore';
import { 
  getProductsFromOfflineCache, 
  saveProductsToOfflineCache, 
  getAllStoresFromOfflineCache, 
  getLocalUserStores 
} from '../../utils/offlineCache';
import { 
  analyzeFinancialPricing, 
  clampProtectedMargin, 
  calculateProtectedFloorPrice, 
  sanitizeAndDiversifyPackagingOptions, 
  harmonizeProductPricingStructure,
  validatePackagingUniqueness,
  eliminateQuantityDiscountRedundancies,
  roundToCurrency,
  MAX_PROTECTED_MARGIN,
  FinancialAnalysisResult 
} from '../../utils/financialPricingAlgorithm';
import FinancialPricingEngineCard from './FinancialPricingEngineCard';

interface PricingManagerProps {
  storeId?: string;
  storeName?: string;
  isTrial?: boolean;
  platformMode?: boolean;
  onNavigateToCatalog?: () => void;
}

interface ProductPricingRowState {
  cost: number;
  protectedMargin: number;
  ceilingPrice: number;
  isDirty: boolean;
}

export default function PricingManager({
  storeId: propStoreId,
  storeName: propStoreName,
  isTrial: propIsTrial,
  platformMode = false,
  onNavigateToCatalog
}: PricingManagerProps) {
  const { user } = useAuth();
  
  // Tiendas del usuario y resolución de tienda activa
  const [userStores, setUserStores] = useState<Store[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState<string>(propStoreId || '');

  useEffect(() => {
    const localStores = getLocalUserStores(user?.uid);
    const allCached = getAllStoresFromOfflineCache();
    const merged = localStores.length > 0 ? localStores : allCached;
    setUserStores(merged);

    if (!selectedStoreId && merged.length > 0) {
      setSelectedStoreId(propStoreId || merged[0].id);
    }
  }, [user?.uid, propStoreId]);

  const effectiveStoreId = selectedStoreId || propStoreId || userStores[0]?.id || 'trial-store-demo';
  const currentStore = useMemo(() => {
    return userStores.find(s => s.id === effectiveStoreId);
  }, [userStores, effectiveStoreId]);

  const effectiveStoreName = currentStore?.name || propStoreName || 'Mi Negocio';

  // Productos y estado de edición
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [rowStates, setRowStates] = useState<Record<string, ProductPricingRowState>>({});
  const [savingRows, setSavingRows] = useState<Record<string, boolean>>({});

  // Filtros y búsquedas
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'optimal' | 'warning' | 'danger' | 'no_cost'>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Herramientas masivas
  const [bulkMarginPercent, setBulkMarginPercent] = useState<number>(20);
  const [isApplyingBulk, setIsApplyingBulk] = useState(false);

  // Modal para detalle avanzado de empaques y ofertas con FinancialPricingEngineCard
  const [advancedModalProduct, setAdvancedModalProduct] = useState<Product | null>(null);

  // Carga de productos reactiva y sin latencia
  const loadProducts = async () => {
    if (!effectiveStoreId) return;
    setLoading(true);
    try {
      // 1. Local Cache (0ms)
      const cached = getProductsFromOfflineCache(effectiveStoreId);
      if (cached && cached.length > 0) {
        setProducts(cached);
        initializeRowStates(cached);
        setLoading(false);
      }

      // 2. Firestore Sync
      try {
        const q = query(collection(db, 'products'), where('storeId', '==', effectiveStoreId));
        const snap = await getDocs(q);
        if (!snap.empty) {
          const remoteList: Product[] = [];
          snap.forEach(d => remoteList.push({ id: d.id, ...d.data() } as Product));
          setProducts(remoteList);
          initializeRowStates(remoteList);
          saveProductsToOfflineCache(effectiveStoreId, remoteList, currentStore?.slug);
        }
      } catch (remoteErr) {
        console.warn('Sincronización remota diferida en PricingManager:', remoteErr);
      }
    } catch (e) {
      console.error('Error cargando productos en PricingManager:', e);
    } finally {
      setLoading(false);
    }
  };

  const initializeRowStates = (prods: Product[]) => {
    const states: Record<string, ProductPricingRowState> = {};
    const defaultStoreFloor = clampProtectedMargin(currentStore?.settings?.minProfitMargin ?? 20);

    prods.forEach(p => {
      const effCost = Number(p.cost) || 0;
      const effMargin = clampProtectedMargin(p.protectedMargin ?? p.minProfitMargin ?? defaultStoreFloor);
      const effCeiling = Number(p.ceilingPrice) || Number(p.price) || 0;

      states[p.id] = {
        cost: effCost,
        protectedMargin: effMargin,
        ceilingPrice: effCeiling,
        isDirty: false
      };
    });

    setRowStates(states);
  };

  useEffect(() => {
    loadProducts();

    const handleProductsChanged = (e: any) => {
      if (e.detail?.storeId === effectiveStoreId && e.detail?.products) {
        setProducts(e.detail.products);
        initializeRowStates(e.detail.products);
        setLoading(false);
      }
    };

    window.addEventListener('pati_products_changed', handleProductsChanged);
    return () => {
      window.removeEventListener('pati_products_changed', handleProductsChanged);
    };
  }, [effectiveStoreId]);

  // Manejo de cambios en fila
  const handleRowCostChange = (productId: string, newCost: number) => {
    const validCost = Math.max(0, Number(newCost) || 0);
    setRowStates(prev => {
      const current = prev[productId] || { cost: 0, protectedMargin: 20, ceilingPrice: 0, isDirty: false };
      return {
        ...prev,
        [productId]: {
          ...current,
          cost: validCost,
          isDirty: true
        }
      };
    });
  };

  const handleRowMarginChange = (productId: string, newMargin: number) => {
    const clampedMargin = clampProtectedMargin(newMargin);
    setRowStates(prev => {
      const current = prev[productId] || { cost: 0, protectedMargin: 20, ceilingPrice: 0, isDirty: false };
      return {
        ...prev,
        [productId]: {
          ...current,
          protectedMargin: clampedMargin,
          isDirty: true
        }
      };
    });
  };

  const handleRowCeilingChange = (productId: string, newCeiling: number) => {
    const validCeiling = Math.max(0, Number(newCeiling) || 0);
    setRowStates(prev => {
      const current = prev[productId] || { cost: 0, protectedMargin: 20, ceilingPrice: 0, isDirty: false };
      return {
        ...prev,
        [productId]: {
          ...current,
          ceilingPrice: validCeiling,
          isDirty: true
        }
      };
    });
  };

  // Sugerir precio tope óptimo en una fila
  const handleRowSuggestCeiling = (product: Product) => {
    const state = rowStates[product.id] || { 
      cost: product.cost || 0, 
      protectedMargin: product.protectedMargin || 20, 
      ceilingPrice: product.ceilingPrice || product.price || 0,
      isDirty: false
    };

    const analysis = analyzeFinancialPricing({
      cost: state.cost,
      protectedMarginPercent: state.protectedMargin,
      ceilingPrice: state.ceilingPrice,
      targetCeilingMarginPercent: currentStore?.settings?.defaultCeilingMarginPercent || 40
    });

    if (analysis.suggestedCeilingPrice > 0) {
      handleRowCeilingChange(product.id, analysis.suggestedCeilingPrice);
      toast.success(`Precio tope sugerido ($${analysis.suggestedCeilingPrice}) calculado con margen objetivo.`);
    }
  };

  // Alinear precio tope al piso protegido en una fila
  const handleRowAlignToFloor = (product: Product) => {
    const state = rowStates[product.id] || { 
      cost: product.cost || 0, 
      protectedMargin: product.protectedMargin || 20, 
      ceilingPrice: product.ceilingPrice || product.price || 0,
      isDirty: false
    };

    const floor = calculateProtectedFloorPrice(state.cost, state.protectedMargin);
    if (floor > 0) {
      handleRowCeilingChange(product.id, floor);
      toast.info(`Precio tope alineado al piso mínimo inviolable: $${floor}.`);
    }
  };

  // Guardar cambios individuales de una fila
  const handleSaveRow = async (product: Product) => {
    const state = rowStates[product.id];
    if (!state) return;

    setSavingRows(prev => ({ ...prev, [product.id]: true }));

    try {
      const costNum = Math.max(0, Number(state.cost) || 0);
      const protMarginNum = clampProtectedMargin(state.protectedMargin);
      const ceilingNum = Math.max(0, Number(state.ceilingPrice) || 0);
      const floorPrice = calculateProtectedFloorPrice(costNum, protMarginNum);

      if (costNum > 0 && ceilingNum < floorPrice) {
        toast.error(`No se puede guardar: el precio tope ($${ceilingNum}) es menor al piso protegido ($${floorPrice}). Perfora el margen del ${protMarginNum}%.`);
        setSavingRows(prev => ({ ...prev, [product.id]: false }));
        return;
      }

      // Sincronizar empaques y escalas sueltas juntos conservando el salto configurado por producto
      const stepToUse = (product.discountStepAmount && product.discountStepAmount >= 1 && product.discountStepAmount <= 5)
        ? product.discountStepAmount
        : 3.00;
      const harmonized = harmonizeProductPricingStructure({
        packagingOptions: product.packagingOptions || [],
        wholesaleTiers: product.wholesaleTiers || [],
        cost: costNum,
        protectedMarginPercent: protMarginNum,
        ceilingPrice: ceilingNum > 0 ? ceilingNum : floorPrice,
        discountStep: stepToUse
      });
      const sanitizedPacks = harmonized.packagingOptions;
      const sanitizedWholesale = harmonized.wholesaleTiers;

      // Si tiene oferta especial activa, verificar que no perfore el piso
      let updatedSpecialOffer = product.specialOffer;
      let effectiveSellingPrice = ceilingNum > 0 ? ceilingNum : floorPrice;

      if (updatedSpecialOffer?.isActive && updatedSpecialOffer.offerPrice > 0) {
        if (updatedSpecialOffer.offerPrice < floorPrice) {
          updatedSpecialOffer = {
            ...updatedSpecialOffer,
            offerPrice: floorPrice,
            offerMarginPercent: protMarginNum
          };
          effectiveSellingPrice = floorPrice;
        } else {
          effectiveSellingPrice = updatedSpecialOffer.offerPrice;
        }
      }

      const updatedProduct: Product = {
        ...product,
        cost: costNum,
        baseCost: costNum,
        protectedMargin: protMarginNum,
        minProfitMargin: protMarginNum,
        targetProfitMargin: Math.min(50, Math.max(protMarginNum, product.targetProfitMargin || 30)),
        customMarginEnabled: true,
        ceilingPrice: ceilingNum,
        price: effectiveSellingPrice,
        packagingOptions: sanitizedPacks,
        wholesaleTiers: sanitizedWholesale,
        specialOffer: updatedSpecialOffer,
        updatedAt: Date.now()
      };

      // 1. Guardar en memoria y caché local (0ms)
      const nextProducts = products.map(p => p.id === product.id ? updatedProduct : p);
      setProducts(nextProducts);
      saveProductsToOfflineCache(effectiveStoreId, nextProducts, currentStore?.slug);

      // Marcar fila como no sucia
      setRowStates(prev => ({
        ...prev,
        [product.id]: {
          ...state,
          isDirty: false
        }
      }));

      // Disparar evento para catálogo y carrito
      window.dispatchEvent(new CustomEvent('pati_products_changed', {
        detail: { storeId: effectiveStoreId, products: nextProducts }
      }));

      // 2. Persistir en Firestore con tolerancia de tiempo
      try {
        const timeoutPromise = new Promise(resolve => setTimeout(() => resolve('timeout'), 1200));
        await Promise.race([
          setDoc(doc(db, 'products', product.id), updatedProduct as any, { merge: true }),
          timeoutPromise
        ]);
      } catch (remoteErr) {
        console.warn('Persistencia remota en cola diferida:', remoteErr);
      }

      toast.success(`¡Precios de "${product.name}" actualizados y protegidos!`);
    } catch (err) {
      console.error('Error al guardar fila de precios:', err);
      toast.error('Ocurrió un error al guardar los precios');
    } finally {
      setSavingRows(prev => ({ ...prev, [product.id]: false }));
    }
  };

  // Guardar todos los productos modificados
  const handleSaveAllDirty = async () => {
    const dirtyIds = Object.keys(rowStates).filter(id => rowStates[id]?.isDirty);
    if (dirtyIds.length === 0) {
      toast.info('No hay cambios pendientes por guardar.');
      return;
    }

    let successCount = 0;
    for (const id of dirtyIds) {
      const prod = products.find(p => p.id === id);
      if (prod) {
        await handleSaveRow(prod);
        successCount++;
      }
    }

    toast.success(`¡Se guardaron ${successCount} productos con sus parámetros financieros actualizados!`);
  };

  // Acción masiva: Aplicar margen protegido global (limitado estrictamente hasta 50%)
  const handleApplyBulkMargin = async () => {
    const clamped = clampProtectedMargin(bulkMarginPercent);
    setIsApplyingBulk(true);

    try {
      const updatedStates = { ...rowStates };
      const updatedProducts = products.map(prod => {
        const costNum = Number(prod.cost) || 0;
        const currentCeil = rowStates[prod.id]?.ceilingPrice ?? (prod.ceilingPrice || prod.price || 0);
        const floor = calculateProtectedFloorPrice(costNum, clamped);
        
        // Si el precio tope actual quedase por debajo del nuevo piso protegido, elevarlo al piso
        const safeCeil = Math.max(currentCeil, floor);

        updatedStates[prod.id] = {
          cost: costNum,
          protectedMargin: clamped,
          ceilingPrice: safeCeil,
          isDirty: true
        };

        return {
          ...prod,
          protectedMargin: clamped,
          minProfitMargin: clamped,
          targetProfitMargin: Math.max(clamped, prod.targetProfitMargin || 30),
          customMarginEnabled: true,
          ceilingPrice: safeCeil,
          price: (prod.specialOffer?.isActive && prod.specialOffer.offerPrice > 0) ? Math.max(floor, prod.specialOffer.offerPrice) : safeCeil,
          updatedAt: Date.now()
        };
      });

      setRowStates(updatedStates);
      setProducts(updatedProducts);
      saveProductsToOfflineCache(effectiveStoreId, updatedProducts, currentStore?.slug);

      window.dispatchEvent(new CustomEvent('pati_products_changed', {
        detail: { storeId: effectiveStoreId, products: updatedProducts }
      }));

      // Guardar en Firestore en segundo plano
      (async () => {
        try {
          await Promise.allSettled(
            updatedProducts.map(p => setDoc(doc(db, 'products', p.id), p as any, { merge: true }))
          );
        } catch (err) {
          console.warn('Persistencia remota masiva diferida:', err);
        }
      })();

      toast.success(`¡Margen protegido del ${clamped}% aplicado a todos los ${products.length} productos!`);
    } catch (err) {
      console.error('Error aplicando margen masivo:', err);
      toast.error('Error al aplicar margen protegido global');
    } finally {
      setIsApplyingBulk(false);
    }
  };

  // Acción masiva: Alinear todos los productos en riesgo de perforación al piso protegido
  const handleFixAllUnderFloor = async () => {
    const dangerProducts = products.filter(p => {
      const st = rowStates[p.id] || { cost: p.cost || 0, protectedMargin: 20, ceilingPrice: p.price || 0 };
      const floor = calculateProtectedFloorPrice(st.cost, st.protectedMargin);
      return st.cost > 0 && st.ceilingPrice < floor;
    });

    if (dangerProducts.length === 0) {
      toast.success('¡Excelente! No hay productos perforando el margen protegido actualmente.');
      return;
    }

    const updatedStates = { ...rowStates };
    const updatedProducts = products.map(prod => {
      const st = rowStates[prod.id] || { cost: prod.cost || 0, protectedMargin: 20, ceilingPrice: prod.price || 0 };
      const floor = calculateProtectedFloorPrice(st.cost, st.protectedMargin);
      
      if (st.cost > 0 && st.ceilingPrice < floor) {
        updatedStates[prod.id] = {
          ...st,
          ceilingPrice: floor,
          isDirty: false
        };

        return {
          ...prod,
          ceilingPrice: floor,
          price: floor,
          protectedMargin: clampProtectedMargin(st.protectedMargin),
          updatedAt: Date.now()
        };
      }
      return prod;
    });

    setRowStates(updatedStates);
    setProducts(updatedProducts);
    saveProductsToOfflineCache(effectiveStoreId, updatedProducts, currentStore?.slug);

    window.dispatchEvent(new CustomEvent('pati_products_changed', {
      detail: { storeId: effectiveStoreId, products: updatedProducts }
    }));

    (async () => {
      try {
        await Promise.allSettled(
          dangerProducts.map(p => {
            const floor = calculateProtectedFloorPrice(p.cost, p.protectedMargin || 20);
            return setDoc(doc(db, 'products', p.id), { ceilingPrice: floor, price: floor, updatedAt: Date.now() } as any, { merge: true });
          })
        );
      } catch (err) {
        console.warn('Persistencia remota de corrección masiva diferida:', err);
      }
    })();

    toast.success(`¡Se corrigieron ${dangerProducts.length} productos en riesgo elevándolos a su piso protegido!`);
  };

  // Categorías presentes en los productos
  const categoriesList = useMemo(() => {
    const set = new Set<string>();
    products.forEach(p => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set).sort();
  }, [products]);

  // Análisis actuarial global y KPIs ejecutivos
  const financialSummary = useMemo(() => {
    let totalCostAccum = 0;
    let totalCeilingAccum = 0;
    let totalFloorAccum = 0;
    let optimalCount = 0;
    let warningCount = 0;
    let dangerCount = 0;
    let noCostCount = 0;
    let marginSum = 0;
    let validProductsCount = 0;

    products.forEach(p => {
      const st = rowStates[p.id] || { 
        cost: p.cost || 0, 
        protectedMargin: p.protectedMargin || 20, 
        ceilingPrice: p.ceilingPrice || p.price || 0 
      };

      const cost = Math.max(0, st.cost);
      const margin = clampProtectedMargin(st.protectedMargin);
      const ceiling = Math.max(0, st.ceilingPrice);
      const floor = calculateProtectedFloorPrice(cost, margin);

      marginSum += margin;
      validProductsCount++;

      if (cost <= 0) {
        noCostCount++;
      } else if (ceiling < floor) {
        dangerCount++;
      } else if (ceiling - floor <= 5) {
        warningCount++;
      } else {
        optimalCount++;
      }

      const stock = Math.max(1, p.stock || 1);
      totalCostAccum += cost * stock;
      totalFloorAccum += floor * stock;
      totalCeilingAccum += ceiling * stock;
    });

    const avgProtectedMargin = validProductsCount > 0 ? Number((marginSum / validProductsCount).toFixed(1)) : 20;
    const totalPotentialProfit = Math.max(0, totalCeilingAccum - totalCostAccum);
    const totalGuaranteedProfit = Math.max(0, totalFloorAccum - totalCostAccum);

    return {
      totalProducts: products.length,
      optimalCount,
      warningCount,
      dangerCount,
      noCostCount,
      avgProtectedMargin,
      totalCostAccum,
      totalFloorAccum,
      totalCeilingAccum,
      totalPotentialProfit,
      totalGuaranteedProfit,
      hasPendingChanges: Object.values(rowStates).some(r => r?.isDirty)
    };
  }, [products, rowStates]);

  // Filtrado reactivo de filas
  const filteredProducts = useMemo(() => {
    return products.filter(p => {
      const st = rowStates[p.id] || { 
        cost: p.cost || 0, 
        protectedMargin: p.protectedMargin || 20, 
        ceilingPrice: p.ceilingPrice || p.price || 0 
      };

      const cost = Math.max(0, st.cost);
      const margin = clampProtectedMargin(st.protectedMargin);
      const ceiling = Math.max(0, st.ceilingPrice);
      const floor = calculateProtectedFloorPrice(cost, margin);

      // Filtro de término
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const matchesName = p.name.toLowerCase().includes(term);
        const matchesCategory = (p.category || '').toLowerCase().includes(term);
        const matchesSupplier = (p.supplierName || '').toLowerCase().includes(term);
        if (!matchesName && !matchesCategory && !matchesSupplier) return false;
      }

      // Filtro de categoría
      if (selectedCategory !== 'all' && p.category !== selectedCategory) {
        return false;
      }

      // Filtro de estado
      if (statusFilter === 'danger') {
        return cost > 0 && ceiling < floor;
      }
      if (statusFilter === 'warning') {
        return cost > 0 && ceiling >= floor && (ceiling - floor <= 5);
      }
      if (statusFilter === 'optimal') {
        return cost > 0 && ceiling > floor && (ceiling - floor > 5);
      }
      if (statusFilter === 'no_cost') {
        return cost <= 0;
      }

      return true;
    });
  }, [products, rowStates, searchTerm, selectedCategory, statusFilter]);

  return (
    <div className="space-y-6">
      {/* HEADER DE GESTIÓN DE PRECIOS */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="h-10 w-10 rounded-2xl bg-indigo-600/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30 flex items-center justify-center font-black">
              <Calculator className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-foreground">
                  Gestión de Precios & Margen Protegido
                </h1>
                <Badge className="bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[10px] font-black uppercase">
                  Piso Actuarial
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Control estricto de Costo (C), Margen Protegido (hasta 50%) y Propuesta de Precio Tope (P_tope) para <strong>{effectiveStoreName}</strong>.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {userStores.length > 1 && (
            <select
              value={effectiveStoreId}
              onChange={(e) => setSelectedStoreId(e.target.value)}
              className="h-9 px-3 text-xs font-bold rounded-xl bg-card border border-border text-foreground shadow-sm"
            >
              {userStores.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name} {s.isTrial ? '🧪 (Prueba)' : ''}
                </option>
              ))}
            </select>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadProducts}
            disabled={loading}
            className="rounded-xl text-xs font-bold gap-1.5 h-9 bg-card border-border shadow-sm"
            title="Recargar catálogo y actualizar precios"
          >
            <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
            <span>Actualizar</span>
          </Button>

          {onNavigateToCatalog && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onNavigateToCatalog}
              className="rounded-xl text-xs font-bold gap-1.5 h-9 bg-card border-border shadow-sm"
            >
              <Box className="w-3.5 h-3.5 text-primary" />
              <span>Ver en Catálogo</span>
            </Button>
          )}

          {financialSummary.hasPendingChanges && (
            <Button
              type="button"
              size="sm"
              onClick={handleSaveAllDirty}
              className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black gap-1.5 h-9 shadow-md shadow-emerald-600/20"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Guardar Todos los Cambios</span>
            </Button>
          )}
        </div>
      </div>

      {/* AVISO DE CONFIDENCIALIDAD ADMINISTRATIVA EXCLUSIVA */}
      <div className="bg-slate-900 text-white p-4 rounded-2xl border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md">
        <div className="flex items-start sm:items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0">
            <Lock className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                Cálculo Exclusivamente Interno y Confidencial
              </span>
              <Badge className="bg-white/10 text-slate-300 border-none text-[9px] font-bold">
                Solo Administrador
              </Badge>
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
              Los costos unitarios, márgenes protegidos, precios piso y ganancias brutas nunca son expuestos al cliente final. En el catálogo público, el comprador solo visualiza el precio minorista y su ahorro comercial en ofertas o compras por volumen.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 text-[10px] text-slate-400 font-bold bg-black/40 px-3 py-1.5 rounded-xl border border-white/5">
          <EyeOff className="w-3.5 h-3.5 text-emerald-400" />
          <span>Datos Ocultos para el Cliente</span>
        </div>
      </div>

      {/* TARJETAS EJECUTIVAS DE SALUD FINANCIERA */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="rounded-2xl border-border bg-card shadow-sm">
          <CardContent className="p-3.5 space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-[10px] font-black uppercase tracking-wider">Total Productos</span>
              <Layers className="h-3.5 w-3.5 text-primary" />
            </div>
            <div className="text-2xl font-black text-foreground">
              {financialSummary.totalProducts}
            </div>
            <div className="text-[10px] text-muted-foreground">
              Margen prom: <strong>{financialSummary.avgProtectedMargin}%</strong>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-emerald-500/30 bg-emerald-500/5 shadow-sm">
          <CardContent className="p-3.5 space-y-1">
            <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-300">
              <span className="text-[10px] font-black uppercase tracking-wider">Rentabilidad Óptima</span>
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            </div>
            <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
              {financialSummary.optimalCount}
            </div>
            <div className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80 font-medium">
              Con colchón para mayoreo &gt; $5
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-amber-500/30 bg-amber-500/5 shadow-sm">
          <CardContent className="p-3.5 space-y-1">
            <div className="flex items-center justify-between text-amber-700 dark:text-amber-300">
              <span className="text-[10px] font-black uppercase tracking-wider">Margen Ajustado</span>
              <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
            </div>
            <div className="text-2xl font-black text-amber-600 dark:text-amber-400">
              {financialSummary.warningCount}
            </div>
            <div className="text-[10px] text-amber-700/80 dark:text-amber-300/80 font-medium">
              Colchón de rebaja $\le$ $5.00
            </div>
          </CardContent>
        </Card>

        <Card className={cn(
          "rounded-2xl shadow-sm transition-all",
          financialSummary.dangerCount > 0 
            ? "border-rose-500/50 bg-rose-500/10 ring-2 ring-rose-500/20" 
            : "border-border bg-card"
        )}>
          <CardContent className="p-3.5 space-y-1">
            <div className="flex items-center justify-between text-rose-700 dark:text-rose-300">
              <span className="text-[10px] font-black uppercase tracking-wider">Perforan Margen</span>
              <AlertTriangle className="h-3.5 w-3.5 text-rose-500" />
            </div>
            <div className="text-2xl font-black text-rose-600 dark:text-rose-400">
              {financialSummary.dangerCount}
            </div>
            <div className="text-[10px] text-rose-700/80 dark:text-rose-300/80 font-medium">
              {financialSummary.dangerCount > 0 ? '🚨 Requieren corrección' : '✓ 100% protegidos'}
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border bg-card shadow-sm col-span-2 lg:col-span-1">
          <CardContent className="p-3.5 space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-[10px] font-black uppercase tracking-wider">Ganancia Garantizada</span>
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            </div>
            <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 truncate">
              +${financialSummary.totalGuaranteedProfit.toLocaleString()}
            </div>
            <div className="text-[10px] text-muted-foreground">
              Al precio piso del inventario
            </div>
          </CardContent>
        </Card>
      </div>

      {/* HERRAMIENTAS DE AUTOMATIZACIÓN Y ACCIONES MASIVAS */}
      <div className="bg-card border border-border rounded-2xl p-4 space-y-3.5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-500" />
            <h3 className="text-xs font-black uppercase tracking-wider text-foreground">
              Herramientas de Corrección Actuarial Rápida
            </h3>
          </div>

          {financialSummary.dangerCount > 0 && (
            <Button
              type="button"
              size="sm"
              onClick={handleFixAllUnderFloor}
              className="bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold gap-1.5 h-8 shadow-sm"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Corregir {financialSummary.dangerCount} Productos en Riesgo (Elevar a Piso)</span>
            </Button>
          )}
        </div>

        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
          {/* Aplicar Margen Protegido Global */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-muted-foreground">Aplicar Margen Protegido Global:</span>
            <div className="flex items-center gap-1">
              {[15, 20, 25, 30, 50].map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setBulkMarginPercent(preset)}
                  className={cn(
                    "h-7 px-2 text-xs font-bold rounded-lg",
                    bulkMarginPercent === preset && "bg-indigo-600 text-white border-indigo-600"
                  )}
                >
                  {preset}%
                </Button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <Input
                type="number"
                min={1}
                max={50}
                value={bulkMarginPercent}
                onChange={(e) => setBulkMarginPercent(clampProtectedMargin(Number(e.target.value)))}
                className="w-16 h-7 text-xs font-bold rounded-lg text-center bg-background"
              />
              <Button
                type="button"
                size="sm"
                onClick={handleApplyBulkMargin}
                disabled={isApplyingBulk}
                className="h-7 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white px-2.5"
                title="Aplica este margen protegido a todo el catálogo (límite estricto 50%)"
              >
                {isApplyingBulk ? 'Aplicando...' : 'Aplicar a Todos'}
              </Button>
            </div>
          </div>

          <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 self-start md:self-auto">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Límite superior protegido de la plataforma: <strong>50%</strong></span>
          </div>
        </div>
      </div>

      {/* BARRA DE BÚSQUEDA Y FILTROS */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex flex-1 items-center gap-2">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por producto, categoría o proveedor..."
              className="pl-9 h-9 text-xs rounded-xl bg-card border-border"
            />
          </div>

          {categoriesList.length > 0 && (
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="h-9 px-3 text-xs font-bold rounded-xl bg-card border border-border text-foreground shadow-sm"
            >
              <option value="all">Todas las categorías ({categoriesList.length})</option>
              {categoriesList.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          )}
        </div>

        {/* Filtros de Estado */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
          {[
            { id: 'all', label: 'Todos', count: products.length },
            { id: 'optimal', label: 'Óptimos', count: financialSummary.optimalCount },
            { id: 'warning', label: 'Ajustados', count: financialSummary.warningCount },
            { id: 'danger', label: 'Perforan Margen', count: financialSummary.dangerCount },
            { id: 'no_cost', label: 'Sin Costo', count: financialSummary.noCostCount },
          ].map(f => (
            <Button
              key={f.id}
              type="button"
              variant={statusFilter === f.id ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setStatusFilter(f.id as any)}
              className={cn(
                "h-8 px-2.5 text-xs font-bold rounded-xl gap-1 shrink-0",
                statusFilter === f.id ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                f.id === 'danger' && f.count > 0 && statusFilter !== 'danger' && "text-rose-600 dark:text-rose-400 font-black"
              )}
            >
              <span>{f.label}</span>
              <span className="text-[10px] opacity-75">({f.count})</span>
            </Button>
          ))}
        </div>
      </div>

      {/* TABLA PRINCIPAL DE PRECIOS CON CÁLCULO ACTUARIAL EN TIEMPO REAL */}
      <Card className="rounded-2xl border-border bg-card shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/50 border-b border-border text-muted-foreground font-black uppercase text-[10px] tracking-wider">
              <tr>
                <th className="py-3 px-4">Producto</th>
                <th className="py-3 px-3 w-28">1. Costo (C)</th>
                <th className="py-3 px-3 w-32">2. Margen Prot.</th>
                <th className="py-3 px-3 w-28">Piso Inviolable</th>
                <th className="py-3 px-3 w-32">3. Propuesta Tope</th>
                <th className="py-3 px-3">Margen al Tope</th>
                <th className="py-3 px-3">Colchón Rebaja</th>
                <th className="py-3 px-3">Salud Financiera</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-muted-foreground font-medium">
                    Cargando precios de productos...
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-muted-foreground font-medium">
                    No se encontraron productos con los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                filteredProducts.map(product => {
                  const state = rowStates[product.id] || {
                    cost: product.cost || 0,
                    protectedMargin: product.protectedMargin || 20,
                    ceilingPrice: product.ceilingPrice || product.price || 0,
                    isDirty: false
                  };

                  const cost = Math.max(0, state.cost);
                  const protectedMargin = clampProtectedMargin(state.protectedMargin);
                  const ceilingPrice = Math.max(0, state.ceilingPrice);

                  // Análisis actuarial en tiempo real
                  const analysis: FinancialAnalysisResult = analyzeFinancialPricing({
                    cost,
                    protectedMarginPercent: protectedMargin,
                    ceilingPrice,
                    targetCeilingMarginPercent: currentStore?.settings?.defaultCeilingMarginPercent || 40
                  });

                  const isDanger = cost > 0 && ceilingPrice < analysis.floorPrice;
                  const isWarning = cost > 0 && !isDanger && analysis.marginGap <= 5;
                  const isOptimal = cost > 0 && !isDanger && !isWarning;
                  const isNoCost = cost <= 0;
                  const isSaving = savingRows[product.id] || false;

                  return (
                    <tr 
                      key={product.id} 
                      className={cn(
                        "hover:bg-muted/30 transition-colors",
                        isDanger && "bg-rose-500/5",
                        state.isDirty && "bg-amber-500/5"
                      )}
                    >
                      {/* Producto */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-xl bg-muted border border-border overflow-hidden shrink-0 flex items-center justify-center">
                            {product.image ? (
                              <img src={product.image} alt={product.name} className="w-full h-full object-cover" />
                            ) : (
                              <Box className="w-4 h-4 text-muted-foreground" />
                            )}
                          </div>
                          <div className="min-w-0 max-w-[180px] sm:max-w-[220px]">
                            <div className="font-bold text-foreground truncate" title={product.name}>
                              {product.name}
                            </div>
                            <div className="text-[10px] text-muted-foreground flex items-center gap-1.5 flex-wrap">
                              <span>{product.category || 'General'}</span>
                              <span>•</span>
                              <span>Stock: <strong>{product.stock || 0}</strong></span>
                              {product.packagingOptions && product.packagingOptions.length > 0 && (
                                <span className="text-indigo-600 dark:text-indigo-400 font-bold">
                                  ({product.packagingOptions.length} empaques)
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* 1. Costo (C) */}
                      <td className="py-3 px-3">
                        <div className="relative">
                          <DollarSign className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                          <Input
                            type="number"
                            min={0}
                            step="any"
                            value={state.cost || ''}
                            onChange={(e) => handleRowCostChange(product.id, Number(e.target.value))}
                            placeholder="0"
                            className="h-8 pl-7 text-xs font-bold rounded-lg bg-background w-full"
                          />
                        </div>
                      </td>

                      {/* 2. Margen Protegido (%) */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1">
                          <div className="relative flex-1">
                            <Input
                              type="number"
                              min={1}
                              max={50}
                              step={0.5}
                              value={state.protectedMargin}
                              onChange={(e) => handleRowMarginChange(product.id, Number(e.target.value))}
                              className="h-8 pr-6 text-xs font-bold rounded-lg bg-background w-full text-center"
                            />
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground font-bold">
                              %
                            </span>
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => handleRowMarginChange(product.id, 20)}
                            className="h-7 w-7 text-[10px] font-black rounded-md text-muted-foreground hover:text-foreground"
                            title="Restablecer a 20%"
                          >
                            20
                          </Button>
                        </div>
                      </td>

                      {/* Piso Protegido Inviolable */}
                      <td className="py-3 px-3">
                        {cost > 0 ? (
                          <div className="flex flex-col">
                            <span className="font-black text-emerald-600 dark:text-emerald-400 text-xs">
                              ${analysis.floorPrice.toLocaleString()} {product.currency || 'CUP'}
                            </span>
                            <span className="text-[9px] text-muted-foreground">
                              +$ {analysis.profitAtFloor.toLocaleString()} garant.
                            </span>
                          </div>
                        ) : (
                          <span className="text-[10px] text-muted-foreground italic">
                            Requiere costo
                          </span>
                        )}
                      </td>

                      {/* 3. Propuesta de Precio Tope */}
                      <td className="py-3 px-3">
                        <div className="relative">
                          <DollarSign className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                          <Input
                            type="number"
                            min={0}
                            step="any"
                            value={state.ceilingPrice || ''}
                            onChange={(e) => handleRowCeilingChange(product.id, Number(e.target.value))}
                            placeholder={analysis.suggestedCeilingPrice.toString()}
                            className={cn(
                              "h-8 pl-7 text-xs font-bold rounded-lg bg-background w-full",
                              isDanger && "border-rose-500 text-rose-600 font-black ring-1 ring-rose-500/30"
                            )}
                          />
                        </div>
                      </td>

                      {/* Margen al Tope */}
                      <td className="py-3 px-3">
                        {ceilingPrice > 0 && cost > 0 ? (
                          <div className="flex flex-col">
                            <Badge 
                              variant="outline" 
                              className={cn(
                                "w-fit text-[10px] font-black px-1.5 py-0",
                                isDanger ? "border-rose-500 text-rose-600 bg-rose-500/10" :
                                isWarning ? "border-amber-500 text-amber-600 bg-amber-500/10" :
                                "border-emerald-500 text-emerald-600 bg-emerald-500/10"
                              )}
                            >
                              {analysis.ceilingMarginPercent}%
                            </Badge>
                            <span className="text-[9px] text-muted-foreground mt-0.5">
                              +$ {analysis.profitAtCeiling.toLocaleString()} neta
                            </span>
                          </div>
                        ) : (
                          <span className="text-[10px] text-muted-foreground">—</span>
                        )}
                      </td>

                      {/* Colchón de Rebaja (Delta P) */}
                      <td className="py-3 px-3">
                        {cost > 0 ? (
                          <div className="flex flex-col">
                            <span className={cn(
                              "font-bold text-xs",
                              isDanger ? "text-rose-600" :
                              analysis.marginGap > 5 ? "text-emerald-600 dark:text-emerald-400" :
                              "text-amber-600 dark:text-amber-400"
                            )}>
                              {isDanger ? `-${Math.abs(analysis.marginGap)}` : `+$${analysis.marginGap.toLocaleString()}`}
                            </span>
                            <span className="text-[9px] text-muted-foreground">
                              {analysis.marginGap > 5 ? 'Para mayoreo' : analysis.marginGap === 0 ? 'Sin holgura' : 'Ajustado'}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[10px] text-muted-foreground">—</span>
                        )}
                      </td>

                      {/* Salud Financiera */}
                      <td className="py-3 px-3">
                        {isNoCost ? (
                          <Badge variant="outline" className="border-border text-muted-foreground text-[9px] font-bold">
                            Sin Costo
                          </Badge>
                        ) : isDanger ? (
                          <Badge className="bg-rose-500 text-white text-[9px] font-black uppercase tracking-wider animate-pulse flex items-center gap-1">
                            <AlertTriangle className="w-2.5 h-2.5" />
                            Perfora Margen
                          </Badge>
                        ) : isWarning ? (
                          <Badge className="bg-amber-500 text-slate-950 text-[9px] font-black uppercase tracking-wider flex items-center gap-1">
                            <Zap className="w-2.5 h-2.5" />
                            Ajustado
                          </Badge>
                        ) : (
                          <Badge className="bg-emerald-500 text-white text-[9px] font-black uppercase tracking-wider flex items-center gap-1">
                            <Check className="w-2.5 h-2.5" />
                            Óptimo
                          </Badge>
                        )}
                      </td>

                      {/* Acciones Rápidas */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {isDanger && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleRowAlignToFloor(product)}
                              className="h-7 px-2 text-[10px] font-bold border-rose-400 text-rose-600 hover:bg-rose-500/10 rounded-lg"
                              title="Ajustar al piso protegido inviolable"
                            >
                              Alinear Piso
                            </Button>
                          )}

                          {analysis.suggestedCeilingPrice > 0 && ceilingPrice !== analysis.suggestedCeilingPrice && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => handleRowSuggestCeiling(product)}
                              className="h-7 px-2 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 rounded-lg hidden sm:inline-flex"
                              title={`Sugerir precio tope ($${analysis.suggestedCeilingPrice})`}
                            >
                              Sugerir
                            </Button>
                          )}

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setAdvancedModalProduct(product)}
                            className="h-7 px-2 text-[10px] font-bold rounded-lg border-border hover:bg-muted text-muted-foreground hover:text-foreground"
                            title="Configurar empaques y ofertas especiales"
                          >
                            <Box className="w-3 h-3 text-indigo-500 mr-1" />
                            Empaques
                          </Button>

                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleSaveRow(product)}
                            disabled={isSaving || !state.isDirty}
                            className={cn(
                              "h-7 px-2.5 text-xs font-black rounded-lg gap-1 transition-all",
                              state.isDirty 
                                ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm" 
                                : "bg-muted text-muted-foreground opacity-60 hover:opacity-100"
                            )}
                            title={state.isDirty ? "Guardar cambios de este producto" : "Sin cambios"}
                          >
                            {isSaving ? (
                              <RefreshCw className="w-3 h-3 animate-spin" />
                            ) : (
                              <Save className="w-3 h-3" />
                            )}
                            <span className="hidden sm:inline">Guardar</span>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* MODAL AVANZADO CON FINANCIALPRICINGENGINECARD PARA EMPAQUES Y OFERTAS */}
      {advancedModalProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-6 overflow-y-auto animate-in fade-in duration-200">
          <Card className="w-full max-w-3xl my-auto p-4 sm:p-6 border-2 border-indigo-500/40 bg-card shadow-2xl rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-border pb-3 shrink-0 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="w-9 h-9 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-black shrink-0">
                  <Calculator className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-black text-base text-foreground flex items-center gap-2 truncate">
                    <span className="truncate">Afinación Financiera: {advancedModalProduct.name}</span>
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Modela empaques, escalas de mayoreo y ofertas de rotación sin perforar el margen protegido.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setAdvancedModalProduct(null)}
                className="h-8 w-8 rounded-full shrink-0"
              >
                ✕
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto overflow-x-hidden py-3 space-y-4 min-w-0">
              <FinancialPricingEngineCard
                cost={rowStates[advancedModalProduct.id]?.cost ?? (advancedModalProduct.cost || 0)}
                protectedMargin={rowStates[advancedModalProduct.id]?.protectedMargin ?? (advancedModalProduct.protectedMargin || 20)}
                ceilingPrice={rowStates[advancedModalProduct.id]?.ceilingPrice ?? (advancedModalProduct.ceilingPrice || advancedModalProduct.price || 0)}
                currency={advancedModalProduct.currency || 'CUP'}
                storeDefaultCeilingMarginPercent={currentStore?.settings?.defaultCeilingMarginPercent || 40}
                onCostChange={(newCost) => handleRowCostChange(advancedModalProduct.id, newCost)}
                onProtectedMarginChange={(newMargin) => handleRowMarginChange(advancedModalProduct.id, newMargin)}
                onCeilingPriceChange={(newCeiling) => handleRowCeilingChange(advancedModalProduct.id, newCeiling)}
                packagingOptions={advancedModalProduct.packagingOptions || []}
                onPackagingOptionsChange={(newPacks) => {
                  setAdvancedModalProduct(prev => prev ? ({ ...prev, packagingOptions: newPacks }) : null);
                }}
                wholesaleTiers={advancedModalProduct.wholesaleTiers || []}
                onWholesaleTiersChange={(newTiers) => {
                  setAdvancedModalProduct(prev => prev ? ({ ...prev, wholesaleTiers: newTiers }) : null);
                }}
                discountStep={advancedModalProduct.discountStepAmount ?? 3.00}
                specialOffer={advancedModalProduct.specialOffer}
                onSpecialOfferChange={(newOffer) => {
                  setAdvancedModalProduct(prev => prev ? ({ ...prev, specialOffer: newOffer }) : null);
                }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border shrink-0 bg-card mt-2">
              <span className="text-[11px] text-muted-foreground hidden sm:inline">
                {advancedModalProduct.packagingOptions?.length || 0} empaques configurados
              </span>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end ml-auto">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAdvancedModalProduct(null)}
                  className="rounded-xl text-xs font-bold"
                >
                  Cerrar
                </Button>
                <Button
                  type="button"
                  onClick={async () => {
                    if (advancedModalProduct) {
                      await handleSaveRow(advancedModalProduct);
                      setAdvancedModalProduct(null);
                    }
                  }}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black px-5 shadow-sm"
                >
                  Guardar y Aplicar
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
