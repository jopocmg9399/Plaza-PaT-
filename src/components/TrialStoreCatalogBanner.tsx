import React, { useState } from 'react';
import { Store, Product, Category } from '../types';
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { 
  FlaskConical, 
  PackagePlus, 
  Sparkles, 
  LayoutDashboard, 
  Layers, 
  CheckCircle2, 
  ArrowRight,
  Info,
  Store as StoreIcon
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { seedSampleProductsToStore } from '../utils/offlineCache';
import TrialStoreQuickProductModal from './TrialStoreQuickProductModal';

interface TrialStoreCatalogBannerProps {
  store: Store;
  productsCount?: number;
  productCount?: number;
  existingCategories?: Category[];
  onProductCreated: (product: Product) => void;
  onCatalogSeeded: (products: Product[]) => void;
}

export default function TrialStoreCatalogBanner({
  store,
  productsCount,
  productCount,
  existingCategories = [],
  onProductCreated,
  onCatalogSeeded
}: TrialStoreCatalogBannerProps) {
  const currentCount = productsCount ?? productCount ?? 0;
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);

  const handleSeedSampleCatalog = () => {
    setIsSeeding(true);
    try {
      const result = seedSampleProductsToStore(store.id);
      onCatalogSeeded(result.products);
      toast.success(`¡Catálogo de prueba cargado con ${result.products.length} productos de muestra! 🛒🇨🇺`);
    } catch (err) {
      console.error('Error sembrando catálogo:', err);
      toast.error('No se pudo sembrar el catálogo de muestra');
    } finally {
      setIsSeeding(false);
    }
  };

  return (
    <>
      {/* Banner Principal Superior de Tienda de Prueba */}
      <div className="mb-8 rounded-3xl bg-gradient-to-r from-slate-900 via-slate-950 to-amber-950/70 border-2 border-amber-500/40 p-4 sm:p-6 text-white shadow-xl relative overflow-hidden">
        {/* Glow de fondo */}
        <div className="absolute -top-10 -right-10 w-48 h-48 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
        
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-6 relative z-10">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="h-12 w-12 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0 shadow-inner">
              <FlaskConical className="h-6 w-6 animate-pulse" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-amber-500 text-slate-950 font-black text-[10px] uppercase tracking-widest px-2.5 py-0.5 shadow-sm">
                  🧪 Modo Tienda de Prueba Activa
                </Badge>
                <span className="text-xs text-amber-300 font-bold hidden sm:inline">
                  • {currentCount} producto{currentCount !== 1 ? 's' : ''} en catálogo
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-black tracking-tight text-white">
                Opciones de Catálogo para: <span className="text-amber-300 underline">{store.name}</span>
              </h2>
              <p className="text-xs text-slate-300 max-w-2xl font-medium">
                Esta es una tienda de demostración. Puedes <strong className="text-white">crear nuevos productos</strong> o <strong className="text-white">cargar artículos de muestra</strong> directamente a este catálogo para verificar compras y pedidos por WhatsApp.
              </p>
            </div>
          </div>

          {/* Botones de Acción Inmediata */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0">
            {/* Botón 1: Crear Producto */}
            <Button
              onClick={() => setIsQuickAddOpen(true)}
              className="rounded-2xl h-10 px-4 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-xs uppercase tracking-wider shadow-lg shadow-amber-500/20 gap-2 active:scale-95 transition-all"
            >
              <PackagePlus className="h-4 w-4" />
              <span>Crear Producto</span>
            </Button>

            {/* Botón 2: Agregar Catálogo de Ejemplo */}
            <Button
              variant="outline"
              onClick={handleSeedSampleCatalog}
              disabled={isSeeding}
              className="rounded-2xl h-10 px-3.5 border-amber-500/40 bg-slate-900/80 hover:bg-slate-800 text-amber-300 font-black text-xs uppercase tracking-wider gap-2 active:scale-95 transition-all"
              title="Carga 6 productos de alta demanda cubana (Arroz, Aceite, Café, Frijoles, etc.)"
            >
              <Sparkles className="h-4 w-4 text-amber-400" />
              <span>{isSeeding ? 'Cargando...' : 'Cargar Productos de Ejemplo'}</span>
            </Button>

            {/* Botón 3: Administrar */}
            <Button
              variant="outline"
              render={<Link to={`/Dashboard/products?manageStoreId=${store.id}`} />}
              nativeButton={false}
              className="rounded-2xl h-10 px-3.5 border-slate-800 bg-slate-900/60 hover:bg-slate-800 text-slate-300 font-bold text-xs uppercase tracking-wider gap-2"
            >
              <LayoutDashboard className="h-3.5 w-3.5 text-slate-400" />
              <span>Panel Tienda</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Modal de Creación Rápida de Producto */}
      <TrialStoreQuickProductModal
        isOpen={isQuickAddOpen}
        onClose={() => setIsQuickAddOpen(false)}
        storeId={store.id}
        storeName={store.name}
        existingCategories={existingCategories}
        onProductCreated={onProductCreated}
      />
    </>
  );
}
