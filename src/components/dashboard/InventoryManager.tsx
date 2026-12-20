import React, { useEffect, useState, useMemo } from 'react';
import { collection, query, where, getDocs, doc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { Product, Store, SaasPlanPricingOverrides } from '../../types';
import { getStoreInventoryIntakeAccess } from '../../utils/saasPlans';
import { useAuth } from '../../context/AuthContext';
import {
  getProductsFromOfflineCache,
  saveProductsToOfflineCache,
  getStoreFromOfflineCache
} from '../../utils/offlineCache';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  PackageOpen,
  AlertTriangle,
  QrCode,
  Camera,
  Search,
  Check,
  Link2,
  X,
  Plus,
  Minus,
  Lock
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import QrBarcodeScannerModal from '../QrBarcodeScannerModal';
import ProductQrLabelModal, { getCanonicalProductQrCode } from '../ProductQrLabelModal';

export default function InventoryManager({
  storeId,
  store,
  platformPricing,
}: {
  storeId?: string;
  store?: Partial<Store> | null;
  platformPricing?: SaasPlanPricingOverrides;
}) {
  const { isPlatformOwner, isAdmin } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [showScanner, setShowScanner] = useState(false);
  const [scannedProductId, setScannedProductId] = useState<string | null>(null);
  const [unknownScannedCode, setUnknownScannedCode] = useState<string | null>(null);
  const [linkTargetProductId, setLinkTargetProductId] = useState<string>('');
  const [qrLabelProducts, setQrLabelProducts] = useState<Product[]>([]);
  const [exactStockDraft, setExactStockDraft] = useState<string>('');

  const cachedStore = store || (storeId ? getStoreFromOfflineCache(storeId) : null);
  const lowStockThreshold = Number(cachedStore?.settings?.lowStockThreshold) > 0
    ? Number(cachedStore?.settings?.lowStockThreshold)
    : 5;
  const inventoryIntakeAccess = getStoreInventoryIntakeAccess(
    cachedStore,
    Boolean(isPlatformOwner || isAdmin),
    platformPricing
  );
  const canAddInventory = inventoryIntakeAccess.allowed;

  const notifyProductsChanged = () => {
    if (typeof window !== 'undefined' && storeId) {
      window.dispatchEvent(new CustomEvent('pati_products_changed', { detail: { storeId } }));
    }
  };

  const loadProducts = async () => {
    if (!storeId) return;
    try {
      setLoading(true);
      const localCached = getProductsFromOfflineCache(storeId);
      if (localCached.length > 0) {
        setProducts(localCached);
      }

      const q = query(collection(db, 'products'), where('storeId', '==', storeId));
      const snap = await getDocs(q);
      const list: Product[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...(d.data() as any) }));
      if (list.length > 0) {
        setProducts(list);
        saveProductsToOfflineCache(storeId, list);
      }
    } catch (e) {
      console.warn('Firestore inventory deferred, using local cache:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();
  }, [storeId]);

  const updateStock = async (id: string, newStock: number) => {
    const existingProd = products.find((p) => p.id === id);
    const prevStock = Number(existingProd?.stock || 0);
    const safeStock = Math.max(0, Math.round(newStock));
    if (!canAddInventory && safeStock > prevStock) {
      toast.error(inventoryIntakeAccess.reason);
      return;
    }
    const updatedList = products.map((p) => (p.id === id ? { ...p, stock: safeStock } : p));
    setProducts(updatedList);
    if (storeId) {
      saveProductsToOfflineCache(storeId, updatedList);
    }
    notifyProductsChanged();
    if (scannedProductId === id) {
      setExactStockDraft(String(safeStock));
    }
    try {
      await updateDoc(doc(db, 'products', id), { stock: safeStock });
      toast.success(`Stock actualizado (${safeStock} u.)`);
    } catch (e) {
      console.warn('Stock actualizado localmente (Firestore diferido):', e);
      toast.success(`Stock actualizado localmente (${safeStock} u.)`);
    }
  };

  const findProductByScannedCode = (rawCode: string): Product | undefined => {
    const cleaned = rawCode.trim();
    if (!cleaned) return undefined;
    const strippedPatiId = cleaned.toUpperCase().startsWith('PATI:')
      ? cleaned.slice(5).trim()
      : cleaned;
    const lower = cleaned.toLowerCase();
    const lowerId = strippedPatiId.toLowerCase();

    return products.find((p) => {
      const pSku = (p.sku || '').trim().toLowerCase();
      const pId = (p.id || '').trim().toLowerCase();
      const pCanonical = getCanonicalProductQrCode(p).trim().toLowerCase();
      return (
        pCanonical === lower ||
        (pSku && (pSku === lower || pSku === lowerId)) ||
        pId === lower ||
        pId === lowerId
      );
    });
  };

  const handleCodeDetected = (rawCode: string) => {
    const cleaned = rawCode.trim();
    if (!cleaned) return;
    setSearchTerm(cleaned);
    const matched = findProductByScannedCode(cleaned);
    if (matched) {
      setUnknownScannedCode(null);
      setScannedProductId(matched.id);
      setExactStockDraft(String(matched.stock || 0));
      toast.success(`Producto identificado: ${matched.name}`);
    } else {
      setScannedProductId(null);
      setUnknownScannedCode(cleaned);
      setLinkTargetProductId(products[0]?.id || '');
      toast.info(`Código "${cleaned}" no asignado aún. Puedes vincularlo a un producto.`);
    }
  };

  const handleAssignUnknownCodeAsSku = async () => {
    if (!unknownScannedCode || !linkTargetProductId) return;
    const codeToAssign = unknownScannedCode.trim();
    const updatedList = products.map((p) =>
      p.id === linkTargetProductId ? { ...p, sku: codeToAssign } : p
    );
    setProducts(updatedList);
    if (storeId) {
      saveProductsToOfflineCache(storeId, updatedList);
    }
    notifyProductsChanged();

    const target = updatedList.find((p) => p.id === linkTargetProductId);
    try {
      await updateDoc(doc(db, 'products', linkTargetProductId), { sku: codeToAssign });
      toast.success(`Código "${codeToAssign}" vinculado a ${target?.name || 'producto'}`);
    } catch {
      toast.success(`Código "${codeToAssign}" guardado localmente en ${target?.name || 'producto'}`);
    }
    setUnknownScannedCode(null);
    setScannedProductId(linkTargetProductId);
    setExactStockDraft(String(target?.stock || 0));
  };

  const scannedProduct = useMemo(
    () => (scannedProductId ? products.find((p) => p.id === scannedProductId) || null : null),
    [scannedProductId, products]
  );

  const lowCount = products.filter((p) => (p.stock || 0) <= lowStockThreshold).length;

  const displayedProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return products.filter((p) => {
      if (onlyLowStock && (p.stock || 0) > lowStockThreshold) return false;
      if (!q) return true;
      const stripped = q.startsWith('pati:') ? q.slice(5).trim() : q;
      return (
        (p.name || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(stripped) ||
        (p.id || '').toLowerCase() === stripped
      );
    });
  }, [products, onlyLowStock, lowStockThreshold, searchTerm]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-foreground">Control de Inventario & QR</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Escanea códigos QR/barras con la cámara o lector USB, imprime etiquetas y ajusta existencias (alerta ≤ {lowStockThreshold} u.).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => setShowScanner(true)}
            className="rounded-xl text-xs font-black gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Escanear QR / Barras</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={displayedProducts.length === 0}
            onClick={() => setQrLabelProducts(displayedProducts)}
            className="rounded-xl text-xs font-bold gap-1.5"
          >
            <QrCode className="w-3.5 h-3.5 text-primary" />
            <span>Etiquetas QR ({displayedProducts.length})</span>
          </Button>

          <Button
            type="button"
            variant={onlyLowStock ? 'default' : 'outline'}
            size="sm"
            onClick={() => setOnlyLowStock((prev) => !prev)}
            className="rounded-xl text-xs font-bold gap-1.5"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            <span>Stock Bajo ({lowCount})</span>
          </Button>
          {lowCount > 0 && (
            <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 text-xs font-bold">
              Umbral: ≤ {lowStockThreshold} u.
            </Badge>
          )}
        </div>
      </div>

      {!canAddInventory && (
        <div className="p-4 rounded-2xl border-2 border-rose-500/35 bg-rose-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-black text-rose-800 dark:text-rose-300 block">
                Entradas de Inventario Bloqueadas ({inventoryIntakeAccess.summary.statusLabel})
              </span>
              <span className="text-muted-foreground">
                Puedes seguir vendiendo y rebajando unidades del stock actual, pero no se permite ingresar nuevas unidades hasta renovar tu plan.
              </span>
            </div>
          </div>
          <Link to="/Dashboard/settings#suscripcion" className="shrink-0">
            <Button size="sm" className="h-8 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs">
              Renovar Plan
            </Button>
          </Link>
        </div>
      )}

      {/* Buscador y entrada rápida con lector USB */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (searchTerm.trim()) {
            handleCodeDetected(searchTerm.trim());
          }
        }}
        className="flex flex-col sm:flex-row gap-2"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar producto o disparar código QR / EAN con lector USB y presionar Enter..."
            className="pl-9 pr-9 h-10 rounded-xl text-xs"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setScannedProductId(null);
                setUnknownScannedCode(null);
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <Button type="submit" variant="outline" size="sm" className="h-10 rounded-xl text-xs font-bold px-4">
          Localizar Código
        </Button>
      </form>

      {/* Panel de ajuste rápido para producto escaneado */}
      {scannedProduct && (
        <Card className="p-4 border-2 border-emerald-500/40 bg-emerald-500/5 rounded-2xl space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                <QrCode className="w-3.5 h-3.5" />
                Producto Escaneado • SKU/QR: {getCanonicalProductQrCode(scannedProduct)}
              </span>
              <h3 className="text-base font-black text-foreground mt-0.5">{scannedProduct.name}</h3>
              <p className="text-xs text-muted-foreground">
                Stock actual: <strong className="text-foreground">{scannedProduct.stock || 0}</strong> unidades
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setScannedProductId(null)}
              className="h-7 w-7 rounded-full"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => updateStock(scannedProduct.id, (scannedProduct.stock || 0) - 5)}
              className="h-9 rounded-xl text-xs font-bold"
            >
              -5 u.
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => updateStock(scannedProduct.id, (scannedProduct.stock || 0) - 1)}
              className="h-9 rounded-xl text-xs font-bold"
            >
              <Minus className="w-3.5 h-3.5 mr-1" />1
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!canAddInventory}
              onClick={() => updateStock(scannedProduct.id, (scannedProduct.stock || 0) + 1)}
              className="h-9 rounded-xl text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5 mr-1" />1
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!canAddInventory}
              onClick={() => updateStock(scannedProduct.id, (scannedProduct.stock || 0) + 5)}
              className="h-9 rounded-xl text-xs font-bold"
            >
              +5 u.
            </Button>

            <div className="flex items-center gap-1.5 ml-auto">
              <Input
                type="number"
                min={0}
                max={!canAddInventory ? (scannedProduct.stock || 0) : undefined}
                value={exactStockDraft}
                onChange={(e) => setExactStockDraft(e.target.value)}
                className="w-20 h-9 rounded-xl text-xs font-black text-center"
              />
              <Button
                type="button"
                size="sm"
                onClick={() => updateStock(scannedProduct.id, Number(exactStockDraft) || 0)}
                className="h-9 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                Fijar Stock
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setQrLabelProducts([scannedProduct])}
                className="h-9 rounded-xl text-xs font-bold gap-1"
              >
                <QrCode className="w-3.5 h-3.5" />
                Etiqueta QR
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Panel para vincular código de barras desconocido */}
      {unknownScannedCode && products.length > 0 && (
        <Card className="p-4 border-2 border-amber-500/40 bg-amber-500/5 rounded-2xl space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-300 flex items-center gap-1">
                <Link2 className="w-3.5 h-3.5" />
                Código nuevo detectado: <span className="font-mono">{unknownScannedCode}</span>
              </span>
              <p className="text-xs text-muted-foreground mt-0.5">
                Este código de barras o QR aún no está asignado. Selecciónalo abajo para vincularlo como SKU de un producto existente:
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setUnknownScannedCode(null)}
              className="h-7 w-7 rounded-full"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <select
              value={linkTargetProductId}
              onChange={(e) => setLinkTargetProductId(e.target.value)}
              className="flex-1 h-9 rounded-xl bg-background border border-border px-3 text-xs font-bold text-foreground"
            >
              {products.map((prod) => (
                <option key={prod.id} value={prod.id}>
                  {prod.name} (Stock: {prod.stock || 0}{prod.sku ? ` · SKU actual: ${prod.sku}` : ''})
                </option>
              ))}
            </select>
            <Button
              type="button"
              size="sm"
              onClick={handleAssignUnknownCodeAsSku}
              className="h-9 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 gap-1.5"
            >
              <Link2 className="w-3.5 h-3.5" />
              Vincular Código al Producto
            </Button>
          </div>
        </Card>
      )}

      <div className="space-y-3">
        {loading && products.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8 text-center">Cargando inventario...</p>
        ) : displayedProducts.length === 0 ? (
          <div className="text-center py-12 bg-muted/20 border border-dashed rounded-2xl">
            <PackageOpen className="w-10 h-10 text-muted-foreground/50 mx-auto mb-2" />
            <p className="text-sm font-semibold text-foreground">
              {onlyLowStock ? 'No hay productos con stock bajo' : 'No hay productos que coincidan con la búsqueda'}
            </p>
          </div>
        ) : (
          displayedProducts.map((p) => {
            const isLow = (p.stock || 0) <= lowStockThreshold;
            const isOut = (p.stock || 0) <= 0;
            const canonicalCode = getCanonicalProductQrCode(p);
            return (
              <Card key={p.id} className="p-4 border border-border overflow-hidden">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 min-w-0">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center font-bold text-sm shrink-0">
                      {p.name?.[0] || 'P'}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="font-bold text-foreground text-sm flex items-center gap-2 flex-wrap break-words [overflow-wrap:anywhere]">
                        <span className="min-w-0 break-words [overflow-wrap:anywhere] max-h-12 overflow-y-auto">{p.name}</span>
                        {isOut ? (
                          <span className="inline-flex items-center text-[10px] font-bold text-rose-600 bg-rose-500/10 px-1.5 py-0.5 rounded">
                            <AlertTriangle className="w-3 h-3 mr-1" /> Agotado
                          </span>
                        ) : isLow ? (
                          <span className="inline-flex items-center text-[10px] font-bold text-amber-600 bg-amber-500/10 px-1.5 py-0.5 rounded">
                            <AlertTriangle className="w-3 h-3 mr-1" /> Stock Bajo (≤ {lowStockThreshold})
                          </span>
                        ) : null}
                      </h4>
                      <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-2">
                        <span>{p.category || 'General'}</span>
                        <span className="font-mono text-[10px] bg-muted px-1.5 py-0.5 rounded">
                          {p.sku ? `SKU: ${p.sku}` : canonicalCode}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 sm:gap-3">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setQrLabelProducts([p])}
                      className="h-8 px-2.5 rounded-xl text-[11px] font-bold gap-1"
                      title="Ver e imprimir etiqueta QR del producto"
                    >
                      <QrCode className="w-3.5 h-3.5 text-emerald-600" />
                      <span>QR</span>
                    </Button>

                    <div className="flex items-center gap-2">
                      <Button
                        size="icon"
                        variant="outline"
                        className="h-8 w-8"
                        onClick={() => updateStock(p.id, Math.max(0, (p.stock || 0) - 1))}
                      >
                        -
                      </Button>
                      <span className="w-12 text-center font-black text-sm">{p.stock || 0}</span>
                      <Button
                        size="icon"
                        variant="outline"
                        disabled={!canAddInventory}
                        className="h-8 w-8"
                        onClick={() => updateStock(p.id, (p.stock || 0) + 1)}
                        title={canAddInventory ? 'Agregar 1 unidad' : 'Bloqueado hasta renovar plan'}
                      >
                        +
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })
        )}
      </div>

      <QrBarcodeScannerModal
        isOpen={showScanner}
        onClose={() => setShowScanner(false)}
        onDetected={handleCodeDetected}
      />

      <ProductQrLabelModal
        isOpen={qrLabelProducts.length > 0}
        onClose={() => setQrLabelProducts([])}
        products={qrLabelProducts}
        storeName={cachedStore?.name || 'PaTí'}
      />
    </div>
  );
}
