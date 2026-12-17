import React, { useState } from 'react';
import { Store } from '../types';
import { db, getAuthHeaders } from '../firebase';
import { doc, updateDoc, deleteDoc } from 'firebase/firestore';
import { promoteLocalTrialStore, deleteLocalStore, isDemoOrTrialStore } from '../utils/offlineCache';
import { TRIAL_STORE_ID, TRIAL_STORE_SLUG, TRIAL_OWNER_UID } from '../data/trialStoreData';
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { 
  FlaskConical, 
  CheckCircle2, 
  Sparkles, 
  Trash2, 
  ArrowRight, 
  Store as StoreIcon, 
  Plus, 
  Calendar,
  AlertTriangle,
  Layers,
  ChevronDown,
  PackagePlus,
  ShoppingCart
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { cn } from '../lib/utils';
import { seedSampleProductsToStore } from '../utils/offlineCache';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

interface TrialStoresBannerProps {
  userStores: Store[];
  currentStore: Store | null;
  onSelectStore: (storeId: string) => void;
  onCreateNewTrial: () => void;
}

export default function TrialStoresBanner({
  userStores,
  currentStore,
  onSelectStore,
  onCreateNewTrial
}: TrialStoresBannerProps) {
  const navigate = useNavigate();
  const [isPromoteDialogOpen, setIsPromoteDialogOpen] = useState(false);
  const [storeToPromote, setStoreToPromote] = useState<Store | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [deleteOthersOnPromote, setDeleteOthersOnPromote] = useState(true);
  const [launchOnPromote, setLaunchOnPromote] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);

  const handleSeedProducts = () => {
    if (!currentStore) return;
    setIsSeeding(true);
    try {
      const res = seedSampleProductsToStore(currentStore.id);
      toast.success(`¡Se agregaron ${res.products.length} productos de prueba al catálogo de ${currentStore.name}!`);
    } catch (e) {
      toast.error('Error al agregar catálogo de prueba');
    } finally {
      setIsSeeding(false);
    }
  };

  // Filter trial vs real stores
  const trialStores = userStores.filter(s => s.isTrial);
  const realStores = userStores.filter(s => !s.isTrial);
  const hasTrialStores = trialStores.length > 0;
  const trialCount = trialStores.length;
  const maxTrials = 3;

  if (userStores.length === 0) return null;

  // Detect official demo / evaluation store so it never displays expiration warnings
  const isOfficialDemo = Boolean(
    currentStore &&
      (currentStore.id === TRIAL_STORE_ID ||
        currentStore.slug === TRIAL_STORE_SLUG ||
        currentStore.ownerId === TRIAL_OWNER_UID ||
        isDemoOrTrialStore(currentStore.id) ||
        isDemoOrTrialStore(currentStore.slug))
  );

  // Calculate days remaining for user-created sandbox trial stores
  const getDaysRemaining = (store: Store) => {
    if (!store.isTrial || !store.trialEndsAt) return null;
    const diff = store.trialEndsAt - Date.now();
    const days = Math.ceil(diff / (1000 * 60 * 60 * 24));
    return days;
  };

  const currentStoreDays = currentStore && !isOfficialDemo ? getDaysRemaining(currentStore) : null;
  const isExpired = !isOfficialDemo && currentStoreDays !== null && currentStoreDays <= 0;

  const handleOpenPromote = (store: Store) => {
    setStoreToPromote(store);
    setLaunchOnPromote(Boolean(store.active && store.launchedAt));
    setIsPromoteDialogOpen(true);
  };

  const handlePromoteToReal = async () => {
    if (!storeToPromote) return;
    setIsProcessing(true);
    try {
      const now = Date.now();
      const shouldBeActive = launchOnPromote ? true : Boolean(storeToPromote.active);
      const nextLaunchedAt = shouldBeActive ? (storeToPromote.launchedAt || now) : (storeToPromote.launchedAt ?? null);

      // 1. Promote chosen store locally first (0ms)
      promoteLocalTrialStore(storeToPromote.id, shouldBeActive);

      // 2. If requested, remove or archive other trial stores locally & on server
      if (deleteOthersOnPromote) {
        const otherTrials = trialStores.filter(s => s.id !== storeToPromote.id);
        for (const other of otherTrials) {
          deleteLocalStore(other.id, other.slug);
          getAuthHeaders()
            .then((headers) =>
              fetch(`/api/stores/${encodeURIComponent(other.id)}?slug=${encodeURIComponent(other.slug || '')}`, {
                method: 'DELETE',
                headers
              })
            )
            .catch(() => {});
        }
      }

      // 3. Sync to Cloud in background / fast timeout
      try {
        await updateDoc(doc(db, 'stores', storeToPromote.id), {
          isTrial: false,
          trialEndsAt: null,
          promotedAt: now,
          active: shouldBeActive,
          launchedAt: nextLaunchedAt,
        });

        if (deleteOthersOnPromote) {
          const otherTrials = trialStores.filter(s => s.id !== storeToPromote.id);
          for (const other of otherTrials) {
            try {
              await deleteDoc(doc(db, 'stores', other.id));
            } catch (delErr) {
              console.warn('Deferred extra trial store removal:', delErr);
            }
          }
        }
      } catch (cloudErr) {
        console.warn('Deferred cloud store promotion:', cloudErr);
      }

      toast.success(
        shouldBeActive
          ? `¡Felicidades asere! "${storeToPromote.name}" es ahora tu Tienda Real Oficial y está publicada en PaTí 🇨🇺🚀`
          : `"${storeToPromote.name}" pasó a Tienda Real en modo preparación. Puedes terminar tus productos y lanzarla al mercado cuando decidas.`
      );
      setIsPromoteDialogOpen(false);
      onSelectStore(storeToPromote.id);
    } catch (err) {
      console.error(err);
      toast.error('No se pudo convertir la tienda de prueba a real.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <>
      <div className="w-full bg-gradient-to-r from-amber-500/10 via-slate-900 to-primary/10 border-b border-amber-500/20 p-3 sm:p-4 text-white">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-3 sm:gap-4">
          
          {/* Left info */}
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0">
              <FlaskConical className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-black text-xs uppercase tracking-wider text-slate-100">
                  {isOfficialDemo ? 'Modo Demostración' : 'Modo Tiendas de Prueba (Sandbox)'}
                </span>
                <Badge className="bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[9px] font-black uppercase">
                  {isOfficialDemo
                    ? `Modo demostración — ${trialCount} de ${maxTrials} tiendas de prueba creadas`
                    : `${trialCount} de ${maxTrials} Tiendas Creadas`}
                </Badge>
                {currentStore?.isTrial && (
                  <Badge className={cn(
                    "text-[9px] font-black uppercase border",
                    isOfficialDemo
                      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                      : isExpired
                      ? "bg-slate-800 text-slate-200 border-slate-600"
                      : "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                  )}>
                    {isOfficialDemo
                      ? 'Evaluación Activa'
                      : isExpired
                      ? 'Periodo de prueba completado'
                      : `⏳ ${currentStoreDays} días de prueba`}
                  </Badge>
                )}
              </div>
              <p className="text-[11px] text-slate-300 font-medium mt-0.5">
                {isOfficialDemo
                  ? 'Entorno de prueba oficial para explorar catálogos, pedidos, estadísticas y configuración antes de abrir tu tienda real.'
                  : 'Crea hasta 3 tiendas para comparar precios, probar catálogos y búsquedas globales. ¡Al terminar, convierte tu preferida a Real!'}
              </p>
            </div>
          </div>

          {/* Right Selector and Actions */}
          <div className="flex items-center gap-2 flex-wrap w-full md:w-auto justify-end">
            
            {/* Store Switcher Select */}
            {userStores.length > 1 && (
              <div className="flex items-center gap-1.5 bg-slate-800/80 border border-slate-700/80 rounded-xl px-2 py-1">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider pl-1">Tienda:</span>
                <select
                  value={currentStore?.id || ''}
                  onChange={(e) => onSelectStore(e.target.value)}
                  className="bg-transparent text-xs font-black text-amber-300 focus:outline-none cursor-pointer pr-2"
                >
                  {userStores.map(s => (
                    <option key={s.id} value={s.id} className="bg-slate-900 text-white font-medium">
                      {s.name} {s.isTrial ? '(Prueba 🧪)' : '(Oficial Real ⭐️)'}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Opciones de Catálogo y Productos para Tienda de Prueba */}
            {currentStore && currentStore.isTrial && (
              <>
                <Button
                  size="sm"
                  onClick={() => navigate('/Dashboard/products')}
                  className="h-8 rounded-xl px-3 text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 gap-1.5 active:scale-95"
                  title="Crear y administrar productos para este catálogo"
                >
                  <PackagePlus className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Crear Productos</span>
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleSeedProducts}
                  disabled={isSeeding}
                  className="h-8 rounded-xl px-3 text-[10px] font-black uppercase tracking-wider bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/30 gap-1.5 active:scale-95"
                  title="Cargar 6 productos populares de prueba (arroz, aceite, café, etc.)"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                  <span>{isSeeding ? 'Cargando...' : 'Catálogo Muestra'}</span>
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate(`/store/${currentStore.slug || currentStore.id}`)}
                  className="h-8 rounded-xl px-3 text-[10px] font-black uppercase tracking-wider bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700 gap-1.5"
                  title="Ver catálogo público de esta tienda"
                >
                  <ShoppingCart className="h-3.5 w-3.5 text-amber-400" />
                  <span>Ver Catálogo</span>
                </Button>
              </>
            )}

            {/* Create Another Trial (up to 3) */}
            {trialCount < maxTrials && (
              <Button
                size="sm"
                variant="outline"
                onClick={onCreateNewTrial}
                className="h-8 rounded-xl px-3 text-[10px] font-black uppercase tracking-wider bg-slate-800/80 hover:bg-slate-700 text-amber-300 border-amber-500/30 gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Nueva Tienda Prueba ({trialCount + 1}/{maxTrials})</span>
              </Button>
            )}

            {/* Promote Active Store Button */}
            {currentStore && currentStore.isTrial && (
              <Button
                size="sm"
                onClick={() => handleOpenPromote(currentStore)}
                className="h-8 rounded-xl px-3 text-[10px] font-black uppercase tracking-wider bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 shadow-md gap-1.5 animate-bounce-subtle font-extrabold"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Pasar a Tienda Real</span>
              </Button>
            )}
          </div>

        </div>
      </div>

      {/* MODAL DE CONVERSIÓN / PASO A TIENDA REAL */}
      <Dialog open={isPromoteDialogOpen} onOpenChange={setIsPromoteDialogOpen}>
        <DialogContent className="w-[95vw] max-w-full sm:max-w-md p-4 sm:p-6 bg-slate-950 text-white border-2 border-amber-500/30 rounded-3xl sm:rounded-[2rem] max-h-[90dvh] overflow-y-auto overflow-x-hidden">
          <DialogHeader className="text-center space-y-3 px-4">
            <div className="h-14 w-14 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center mx-auto">
              <Sparkles className="h-7 w-7" />
            </div>
            <DialogTitle className="text-lg sm:text-xl font-black uppercase tracking-tight text-amber-300">
              Convertir a Tienda Real Oficial 🇨🇺
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-300 font-medium">
              Seleccionaste <strong className="text-white font-bold">"{storeToPromote?.name}"</strong> para dejarla como tu tienda definitiva y operativa en la Plaza Digital PaTí.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 my-2">
            <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-400">Negocio seleccionado:</span>
                <span className="font-black text-amber-300 break-words">{storeToPromote?.name}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-400">Ubicación:</span>
                <span className="font-bold text-slate-200 break-words">{storeToPromote?.location?.municipality}, {storeToPromote?.location?.province}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Estado resultante:</span>
                <Badge className="bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[9px] font-black uppercase">
                  {launchOnPromote ? 'Tienda Oficial En Vivo' : 'Tienda Real en Preparación'}
                </Badge>
              </div>
            </div>

            <div className="p-3 bg-emerald-500/10 rounded-2xl border border-emerald-500/20 flex items-start gap-3">
              <input
                type="checkbox"
                id="launchOnPromote"
                checked={launchOnPromote}
                onChange={(e) => setLaunchOnPromote(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-emerald-500 text-emerald-500 focus:ring-emerald-500 bg-slate-900 cursor-pointer"
              />
              <label htmlFor="launchOnPromote" className="text-xs text-slate-300 font-medium cursor-pointer">
                Lanzar al mercado inmediatamente (si lo desmarcas, seguirá privada para terminar de ajustar productos antes de abrir al público).
              </label>
            </div>

            {trialStores.length > 1 && (
              <div className="p-3 bg-amber-500/10 rounded-2xl border border-amber-500/20 flex items-start gap-3">
                <input
                  type="checkbox"
                  id="deleteOthers"
                  checked={deleteOthersOnPromote}
                  onChange={(e) => setDeleteOthersOnPromote(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-amber-500 text-amber-500 focus:ring-amber-500 bg-slate-900 cursor-pointer"
                />
                <label htmlFor="deleteOthers" className="text-xs text-slate-300 font-medium cursor-pointer">
                  Limpiar y eliminar las otras {trialStores.length - 1} tiendas de prueba restantes para dejar únicamente esta tienda real limpia.
                </label>
              </div>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row flex-wrap gap-2.5 pt-2">
            <Button
              variant="outline"
              onClick={() => setIsPromoteDialogOpen(false)}
              className="flex-1 min-h-11 h-auto py-2 rounded-xl text-xs font-black uppercase tracking-wider border-slate-800 bg-slate-900 text-slate-300 whitespace-normal"
            >
              Cancelar
            </Button>
            <Button
              onClick={handlePromoteToReal}
              disabled={isProcessing}
              className="flex-1 min-h-11 h-auto py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-lg shadow-amber-500/20 whitespace-normal"
            >
              {isProcessing ? 'Activando...' : 'Confirmar y Activar'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
