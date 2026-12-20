import React from 'react';
import { 
  X, 
  Scale, 
  Check, 
  Package, 
  Tag, 
  TrendingDown, 
  AlertCircle, 
  AlertTriangle,
  Info,
  Trash2,
  Sparkles
} from 'lucide-react';
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Product } from '../types';
import OptimizedImage from './OptimizedImage';
import { useCart } from '../hooks/useCart';
import { toast } from 'sonner';
import { PaTiEmblem } from './PlatformLogo';
import { calculateWholesaleSavingsSummary } from '../utils/wholesalePricing';

interface ProductComparisonModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  onRemoveProduct: (productId: string) => void;
  onClearAll: () => void;
}

export default function ProductComparisonModal({
  isOpen,
  onClose,
  products,
  onRemoveProduct,
  onClearAll
}: ProductComparisonModalProps) {
  const { addItem } = useCart();

  const handleAddToCart = (product: Product) => {
    addItem(product);
    toast.success(`Añadido ${product.name} al carrito`, {
      icon: '🛒'
    });
  };

  if (products.length === 0) return null;

  const isSingleProduct = products.length === 1;
  const comparableCurrencies = new Set(products.map((p) => p.currency || 'CUP'));
  const canHighlightCheapest = products.length >= 2 && comparableCurrencies.size === 1;
  const lowestPrice = canHighlightCheapest
    ? Math.min(...products.map((p) => Number(p.price) || 0))
    : null;
  const gridColsClass =
    products.length === 1
      ? 'grid-cols-1 sm:grid-cols-[170px_1fr]'
      : products.length === 2
        ? 'min-w-[540px] grid-cols-[160px_1fr_1fr]'
        : 'min-w-[680px] grid-cols-[160px_1fr_1fr_1fr]';

  return (
    <Dialog open={isOpen} onOpenChange={(open: boolean) => !open && onClose()}>
      <DialogContent className="w-[95vw] max-w-full sm:max-w-5xl max-h-[90dvh] overflow-y-auto overflow-x-hidden bg-white dark:bg-slate-950 border-2 border-slate-200 dark:border-slate-800 rounded-3xl sm:rounded-[2.5rem] p-4 sm:p-8 shadow-2xl">
        <DialogHeader className="space-y-2 border-b border-slate-100 dark:border-slate-800/80 pb-6 pr-8 w-full max-w-full min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 w-full max-w-full">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-3 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-2xl border border-amber-500/20 shrink-0">
                <Scale className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-xl sm:text-2xl font-black uppercase tracking-tight text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                  <span>{isSingleProduct ? 'Ficha del Producto Seleccionado' : 'Comparativa de Productos'}</span>
                  <Badge className="bg-amber-500 text-slate-950 font-black text-[10px] px-2 py-0.5 rounded-full shrink-0">
                    {products.length}/3
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                  {isSingleProduct
                    ? 'Selecciona al menos 2 productos en el catálogo para comparar precios, disponibilidad y presentaciones lado a lado.'
                    : 'Compara precios, disponibilidad y presentaciones lado a lado para tomar la mejor decisión de compra.'}
                </DialogDescription>
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={onClearAll}
              className="text-xs font-bold text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-900/50 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-xl px-3 w-full sm:w-auto shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5 mr-1.5" />
              Limpiar todo
            </Button>
          </div>
        </DialogHeader>

        {isSingleProduct && (
          <div className="mt-4 p-3.5 sm:p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
              <Info className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-black">Solo hay 1 producto en el comparador</p>
                <p className="text-[11px] opacity-85 mt-0.5">
                  Para ver la comparativa de precios y ahorro entre opciones, añade un segundo producto usando el botón <span className="font-bold">Comparar</span> en el catálogo.
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={onClose}
              className="rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs shrink-0 w-full sm:w-auto"
            >
              Elegir otro producto
            </Button>
          </div>
        )}

        {/* COMPARISON GRID TABLE */}
        <div className="pt-6 overflow-x-auto w-full max-w-full pretty-scrollbar-x">
          <div className={`grid gap-4 sm:divide-x divide-slate-100 dark:divide-slate-800 ${gridColsClass}`}>
            {/* ROW LABELS COLUMN */}
            <div className="hidden sm:block space-y-6 pr-4 pt-4 text-xs font-black uppercase text-slate-400 tracking-wider">
              <div className="h-48 flex items-end font-extrabold text-slate-900 dark:text-white text-sm">
                Producto
              </div>
              <div className="py-2 border-t border-slate-100 dark:border-slate-800">
                Precio Unitario
              </div>
              <div className="py-2 border-t border-slate-100 dark:border-slate-800">
                Categoría
              </div>
              <div className="py-2 border-t border-slate-100 dark:border-slate-800">
                Disponibilidad
              </div>
              <div className="py-2 border-t border-slate-100 dark:border-slate-800">
                Presentaciones / Empaque
              </div>
              <div className="py-2 border-t border-slate-100 dark:border-slate-800">
                Escala de Descuentos
              </div>
              <div className="py-2 border-t border-slate-100 dark:border-slate-800">
                Descripción
              </div>
              <div className="py-2 border-t border-slate-100 dark:border-slate-800">
                Acción
              </div>
            </div>

            {/* PRODUCT COLUMNS */}
            {products.map((product) => {
              const isCheapest = lowestPrice !== null && Number(product.price) === lowestPrice;
              const priceDiff = lowestPrice !== null ? (Number(product.price) || 0) - lowestPrice : 0;

              return (
              <div key={product.id} className="sm:pl-4 space-y-5 relative flex flex-col justify-between">
                {/* Remove button */}
                <button
                  onClick={() => onRemoveProduct(product.id)}
                  className="absolute top-0 right-0 p-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-all z-10"
                  title="Quitar de la comparativa"
                >
                  <X className="h-4 w-4" />
                </button>

                {/* PRODUCT HEADER */}
                <div className="h-48 flex flex-col justify-between pt-2">
                  <div className="h-28 w-28 mx-auto bg-slate-100 dark:bg-slate-900 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-sm shrink-0">
                    <OptimizedImage
                      src={product.image}
                      alt={product.name}
                      fallbackSeed={product.id}
                      width={200}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="text-center space-y-1 min-w-0">
                    {isCheapest && (
                      <Badge className="bg-emerald-600 text-white font-black text-[9px] uppercase px-2 py-0.5 rounded-full">
                        🏆 Más Económico
                      </Badge>
                    )}
                    <h4
                      className="font-extrabold text-sm text-slate-900 dark:text-white uppercase tracking-tight leading-snug break-words [overflow-wrap:anywhere] max-h-12 overflow-y-auto px-1"
                      title={product.name}
                    >
                      {product.name}
                    </h4>
                  </div>
                </div>

                {/* PRECIO */}
                <div className="py-2 border-t border-slate-100 dark:border-slate-800">
                  <span className="sm:hidden block text-[10px] font-black uppercase text-slate-400 mb-0.5">Precio</span>
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className={`font-mono font-black text-base ${isCheapest ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                      ${product.price?.toLocaleString()} {product.currency || 'CUP'}
                    </span>
                    {priceDiff > 0 && (
                      <span className="text-[11px] font-bold text-rose-500">
                        (+${priceDiff.toLocaleString()} {product.currency || 'CUP'})
                      </span>
                    )}
                  </div>
                </div>

                {/* CATEGORÍA */}
                <div className="py-2 border-t border-slate-100 dark:border-slate-800">
                  <span className="sm:hidden block text-[10px] font-black uppercase text-slate-400 mb-1">Categoría</span>
                  <Badge className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[10px] uppercase">
                    {product.category || 'General'}
                  </Badge>
                </div>

                {/* STOCK */}
                <div className="py-2 border-t border-slate-100 dark:border-slate-800">
                  <span className="sm:hidden block text-[10px] font-black uppercase text-slate-400 mb-1">Disponibilidad</span>
                  {product.stock > 0 ? (
                    product.stock <= 5 ? (
                      <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-black text-[10px] animate-pulse">
                        <AlertTriangle className="h-3 w-3 mr-1 text-amber-500 shrink-0" />
                        ⚡ ¡Por agotarse! ({product.stock} u.)
                      </Badge>
                    ) : (
                      <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-black text-[10px]">
                        <Check className="h-3 w-3 mr-1" />
                        {product.stock} UMS disponibles
                      </Badge>
                    )
                  ) : (
                    <Badge className="bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 font-black text-[10px]">
                      Agotado
                    </Badge>
                  )}
                </div>

                {/* PRESENTACIÓN / EMPAQUES */}
                <div className="py-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <span className="sm:hidden block text-[10px] font-black uppercase text-slate-400 mb-1">Empaques</span>
                  {product.packagingOptions && product.packagingOptions.length > 0 ? (
                    <div className="space-y-1">
                      {product.packagingOptions.map((opt, idx) => (
                        <div key={idx} className="bg-slate-50 dark:bg-slate-900/80 p-2 rounded-xl text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                          <span className="font-bold text-amber-600 dark:text-amber-400">{opt.name}:</span> {opt.quantity} u. por empaque
                        </div>
                      ))}
                    </div>
                  ) : (
                    <span className="text-slate-400 italic text-[11px]">Unidad Estándar</span>
                  )}
                </div>

                {/* ESCALA DE DESCUENTOS POR VOLUMEN */}
                <div className="py-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <span className="sm:hidden block text-[10px] font-black uppercase text-slate-400 mb-1">Mayoreo</span>
                  {product.wholesaleTiers && product.wholesaleTiers.length > 0 ? (
                    <div className="space-y-1">
                      {product.wholesaleTiers.map((tier, i) => {
                        const sav = calculateWholesaleSavingsSummary(product.price, tier.pricePerUnit, tier.minPackages);
                        return (
                          <div key={`comp-tier-${product.id}-${tier.id || i}-${i}`} className="flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">
                            <TrendingDown className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              ≥ {tier.minPackages} u. → ${tier.pricePerUnit?.toLocaleString()}/u
                              {sav.totalSavings > 0 ? ` (-$${sav.unitDiscount.toLocaleString()} p/u · Ahorras $${sav.totalSavings.toLocaleString()})` : ''}
                            </span>
                          </div>
                        );
                      })}
                      {product.packagingOptions && product.packagingOptions.length > 0 && (
                        <span className="text-[10px] text-muted-foreground block italic pt-0.5">
                          ✓ Aplica automáticamente a sus {product.packagingOptions.length} empaque(s) por volumen
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-slate-400 italic text-[11px]">Sin precio al por mayor</span>
                  )}
                </div>

                {/* DESCRIPCIÓN */}
                <div className="py-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed font-medium line-clamp-3">
                  {product.description || 'Sin descripción detallada.'}
                </div>

                {/* ACCIÓN DE COMPRA */}
                <div className="py-2 border-t border-slate-100 dark:border-slate-800 pt-4">
                  <Button
                    onClick={() => handleAddToCart(product)}
                    disabled={product.stock <= 0}
                    className="w-full bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs uppercase tracking-wider rounded-2xl h-11 gap-2 shadow-md hover:scale-[1.02] active:scale-95 transition-all"
                  >
                    <PaTiEmblem size="xs" className="h-5 w-5 rounded-md" />
                    Añadir al Carrito <span className="normal-case">PaTí</span>
                  </Button>
                </div>
              </div>
            );
            })}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
