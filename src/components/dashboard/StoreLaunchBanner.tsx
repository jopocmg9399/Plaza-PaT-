import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Circle,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  Lock,
  PackagePlus,
  PauseCircle,
  Rocket,
  Settings,
  AlertTriangle,
  Loader2,
  PlayCircle,
  Globe,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Product, Store } from '../../types';
import { getProductsFromOfflineCache } from '../../utils/offlineCache';
import {
  computeStoreLaunchReadiness,
  getStoreLaunchState,
  updateStoreMarketVisibility,
} from '../../utils/storeLaunch';
import { toast } from 'sonner';
import { cn } from '../../lib/utils';

interface StoreLaunchBannerProps {
  store: Store;
  variant?: 'banner' | 'settings-card';
  onStoreUpdated?: (updated: Store) => void;
}

export default function StoreLaunchBanner({
  store,
  variant = 'banner',
  onStoreUpdated,
}: StoreLaunchBannerProps) {
  const navigate = useNavigate();
  const [products, setProducts] = useState<Product[]>(() =>
    getProductsFromOfflineCache(store.id) || []
  );
  const [isLaunchModalOpen, setIsLaunchModalOpen] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    setProducts(getProductsFromOfflineCache(store.id) || []);

    let cancelled = false;
    fetch(`/api/stores/${encodeURIComponent(store.id)}/products?scope=admin`, {
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((list) => {
        if (!cancelled && Array.isArray(list) && list.length > 0) {
          setProducts(list);
        }
      })
      .catch(() => {});

    const handleProductsChanged = (e: any) => {
      if (e?.detail?.storeId === store.id && Array.isArray(e?.detail?.products)) {
        setProducts(e.detail.products);
      } else {
        setProducts(getProductsFromOfflineCache(store.id) || []);
      }
    };
    window.addEventListener('pati_products_changed', handleProductsChanged);
    return () => {
      cancelled = true;
      window.removeEventListener('pati_products_changed', handleProductsChanged);
    };
  }, [store.id]);

  const launchState = getStoreLaunchState(store);
  const readiness = computeStoreLaunchReadiness(store, products);
  const previewPath = `/store/${store.slug || store.id}`;

  const handleToggleVisibility = async (action: 'launch' | 'pause') => {
    setIsUpdating(true);
    try {
      const updated = await updateStoreMarketVisibility({ store, action });
      onStoreUpdated?.(updated);
      setIsLaunchModalOpen(false);
      if (action === 'launch') {
        toast.success(
          `¡"${store.name}" ya salió al mercado! Ahora es visible en la Plaza Central y para todos tus clientes.`
        );
      } else {
        toast.info(
          `"${store.name}" pasó a modo pausado. Solo tú puedes verla en Vista Previa mientras realizas ajustes.`
        );
      }
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo actualizar la visibilidad de la tienda.');
    } finally {
      setIsUpdating(false);
    }
  };

  // In dashboard header banner mode, only render when store is not live (draft or paused)
  if (variant === 'banner' && launchState === 'launched') {
    return null;
  }
  if (variant === 'banner' && (launchState === 'suspended' || launchState === 'disabled')) {
    return null;
  }

  return (
    <>
      {variant === 'settings-card' ? (
        <div
          id="lanzamiento-mercado"
          className={cn(
            'p-4 sm:p-5 rounded-3xl border space-y-4',
            launchState === 'draft'
              ? 'border-amber-500/40 bg-amber-500/10'
              : launchState === 'paused'
              ? 'border-slate-400/40 bg-slate-500/10'
              : launchState === 'suspended' || launchState === 'disabled'
              ? 'border-rose-500/40 bg-rose-500/10'
              : 'border-emerald-500/35 bg-emerald-500/10'
          )}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Globe className="w-4 h-4 text-primary shrink-0" />
                <h3 className="text-sm font-black text-foreground">
                  Lanzamiento y Visibilidad Pública en el Mercado
                </h3>
                <Badge
                  className={cn(
                    'text-[10px] font-black uppercase border-none',
                    launchState === 'draft'
                      ? 'bg-amber-500 text-slate-950'
                      : launchState === 'paused'
                      ? 'bg-slate-700 text-white'
                      : launchState === 'suspended' || launchState === 'disabled'
                      ? 'bg-rose-600 text-white'
                      : 'bg-emerald-600 text-white'
                  )}
                >
                  {launchState === 'draft'
                    ? 'En Preparación'
                    : launchState === 'paused'
                    ? 'Pausada'
                    : launchState === 'suspended'
                    ? 'Suspendida por Plataforma'
                    : launchState === 'disabled'
                    ? 'Inhabilitada'
                    : 'En Vivo en el Mercado'}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {launchState === 'draft'
                  ? 'Tu tienda aún es privada: puedes crear productos, configurar entregas, márgenes y probar la vista previa sin que aparezca al público hasta que decidas lanzarla.'
                  : launchState === 'paused'
                  ? 'La tienda ya había sido lanzada pero actualmente está pausada para clientes públicos.'
                  : launchState === 'suspended' || launchState === 'disabled'
                  ? 'El estado operativo fue bloqueado por la administración de PaTí.'
                  : `Tu tienda está publicada y visible en la Plaza Central${
                      store.launchedAt
                        ? ` desde el ${new Date(store.launchedAt).toLocaleDateString('es-CU')}`
                        : ''
                    }.`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link to={previewPath}>
                <Button type="button" size="sm" variant="outline" className="h-9 rounded-xl text-xs font-bold gap-1.5">
                  <Eye className="w-3.5 h-3.5" />
                  <span>{launchState === 'launched' ? 'Ver Tienda Pública' : 'Vista Previa'}</span>
                </Button>
              </Link>

              {(launchState === 'draft' || launchState === 'paused') && (
                <Button
                  type="button"
                  size="sm"
                  disabled={isUpdating}
                  onClick={() => setIsLaunchModalOpen(true)}
                  className="h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black gap-1.5 shadow-sm"
                >
                  <Rocket className="w-3.5 h-3.5" />
                  <span>{launchState === 'draft' ? 'Lanzar al Mercado' : 'Republicar Tienda'}</span>
                </Button>
              )}

              {launchState === 'launched' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isUpdating}
                  onClick={() => handleToggleVisibility('pause')}
                  className="h-9 rounded-xl border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 text-xs font-bold gap-1.5"
                >
                  <PauseCircle className="w-3.5 h-3.5" />
                  <span>{isUpdating ? 'Pausando...' : 'Pausar Visibilidad'}</span>
                </Button>
              )}
            </div>
          </div>

          {(launchState === 'draft' || launchState === 'paused') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-2 border-t border-border/60">
              {readiness.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.actionPath)}
                  className={cn(
                    'p-2.5 rounded-xl border text-left transition-colors flex items-start gap-2',
                    item.completed
                      ? 'bg-emerald-500/10 border-emerald-500/30'
                      : 'bg-background/80 border-border hover:border-amber-500/40'
                  )}
                >
                  {item.completed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="text-[11px] font-black text-foreground truncate">{item.label}</p>
                    <p className="text-[10px] text-muted-foreground line-clamp-2">{item.detail}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="px-3 sm:px-6 md:px-10 pt-3 max-w-7xl mx-auto w-full">
          <div
            className={cn(
              'p-4 rounded-2xl border shadow-sm flex flex-col gap-3',
              launchState === 'draft'
                ? 'border-amber-500/45 bg-gradient-to-r from-amber-500/12 via-amber-500/5 to-emerald-500/10'
                : 'border-slate-400/40 bg-slate-500/10'
            )}
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={cn(
                    'h-10 w-10 rounded-xl flex items-center justify-center shrink-0 border',
                    launchState === 'draft'
                      ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400 border-amber-500/30'
                      : 'bg-slate-500/20 text-slate-600 dark:text-slate-300 border-slate-500/30'
                  )}
                >
                  {launchState === 'draft' ? (
                    <Lock className="w-5 h-5" />
                  ) : (
                    <PauseCircle className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs sm:text-sm font-black text-foreground">
                      {launchState === 'draft'
                        ? 'Tienda en Modo Preparación (Aún oculta al público)'
                        : 'Tienda Pausada Temporalmente (Oculta al público)'}
                    </span>
                    <Badge variant="outline" className="text-[10px] font-bold border-amber-500/40 text-amber-700 dark:text-amber-300">
                      {readiness.completedCount}/{readiness.totalCount} pasos listos · {readiness.activeProductsCount} prod.
                    </Badge>
                  </div>
                  <p className="text-[11px] sm:text-xs text-muted-foreground">
                    {launchState === 'draft'
                      ? 'Crea o importa tus productos, ajusta precios, pagos y entregas. Solo tú puedes ver la tienda en Vista Previa hasta que decidas lanzarla al mercado.'
                      : 'Los clientes no pueden ver ni comprar en la tienda mientras esté pausada. Puedes reanudar cuando quieras.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => navigate('/Dashboard/products')}
                  className="h-9 px-3 rounded-xl text-[11px] font-bold gap-1.5"
                >
                  <PackagePlus className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{readiness.activeProductsCount === 0 ? 'Agregar Productos' : `Productos (${readiness.activeProductsCount})`}</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => navigate('/Dashboard/settings')}
                  className="h-9 px-3 rounded-xl text-[11px] font-bold gap-1.5"
                >
                  <Settings className="w-3.5 h-3.5 text-primary" />
                  <span>Configurar</span>
                </Button>
                <Link to={previewPath}>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-9 px-3 rounded-xl text-[11px] font-bold gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Vista Previa</span>
                  </Button>
                </Link>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setIsLaunchModalOpen(true)}
                  className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black uppercase tracking-wider gap-1.5 shadow-md shadow-emerald-600/20"
                >
                  {launchState === 'draft' ? (
                    <>
                      <Rocket className="w-3.5 h-3.5" />
                      <span>Lanzar al Mercado</span>
                    </>
                  ) : (
                    <>
                      <PlayCircle className="w-3.5 h-3.5" />
                      <span>Publicar Tienda</span>
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Confirmación y Revisión Pre-Lanzamiento */}
      <Dialog open={isLaunchModalOpen} onOpenChange={setIsLaunchModalOpen}>
        <DialogContent className="w-[95vw] sm:max-w-lg max-h-[90dvh] overflow-y-auto rounded-3xl p-5 sm:p-6">
          <DialogHeader className="space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="h-10 w-10 rounded-2xl bg-emerald-500/15 text-emerald-600 flex items-center justify-center shrink-0">
                <Rocket className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base sm:text-lg font-black text-foreground">
                  {launchState === 'draft'
                    ? `Lanzar "${store.name}" al Mercado`
                    : `Publicar "${store.name}" nuevamente`}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Verifica tu lista de preparación antes de hacer la tienda visible a todos los compradores.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-3 my-2">
            <div className="space-y-2">
              {readiness.items.map((item) => (
                <div
                  key={item.id}
                  className={cn(
                    'p-3 rounded-2xl border flex items-center justify-between gap-3',
                    item.completed
                      ? 'bg-emerald-500/8 border-emerald-500/25'
                      : 'bg-amber-500/8 border-amber-500/30'
                  )}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {item.completed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-black text-foreground">{item.label}</p>
                      <p className="text-[11px] text-muted-foreground">{item.detail}</p>
                    </div>
                  </div>
                  {!item.completed && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setIsLaunchModalOpen(false);
                        navigate(item.actionPath);
                      }}
                      className="h-8 px-2.5 rounded-xl text-[11px] font-bold shrink-0"
                    >
                      {item.actionLabel}
                    </Button>
                  )}
                </div>
              ))}
            </div>

            {readiness.activeProductsCount === 0 && (
              <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                <p className="font-black flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  Aún no tienes productos cargados en tu catálogo
                </p>
                <p className="text-[11px] leading-relaxed">
                  Recomendamos agregar o importar al menos un producto antes de salir al mercado para que tus clientes tengan qué comprar desde el primer minuto.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setIsLaunchModalOpen(false);
                      navigate('/Dashboard/products');
                    }}
                    className="h-8 rounded-xl text-[11px] font-bold gap-1"
                  >
                    <PackagePlus className="w-3.5 h-3.5" /> Crear Productos
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setIsLaunchModalOpen(false);
                      navigate('/Dashboard/products?openImport=1');
                    }}
                    className="h-8 rounded-xl text-[11px] font-bold gap-1"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" /> Importar Lista
                  </Button>
                </div>
              </div>
            )}

            <div className="p-3 rounded-2xl bg-muted/50 border border-border text-[11px] text-muted-foreground flex items-center justify-between gap-2">
              <span>Puedes revisar cómo lucirá antes de publicar:</span>
              <Link
                to={previewPath}
                onClick={() => setIsLaunchModalOpen(false)}
                className="font-black text-primary hover:underline inline-flex items-center gap-1 shrink-0"
              >
                <span>Abrir Vista Previa</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsLaunchModalOpen(false)}
              className="flex-1 h-10 rounded-xl text-xs font-bold"
            >
              Seguir Preparando
            </Button>
            <Button
              type="button"
              disabled={isUpdating}
              onClick={() => handleToggleVisibility('launch')}
              className="flex-1 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider gap-1.5 shadow-lg shadow-emerald-600/20"
            >
              {isUpdating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Publicando...</span>
                </>
              ) : (
                <>
                  <Rocket className="w-4 h-4" />
                  <span>Confirmar Lanzamiento</span>
                </>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
