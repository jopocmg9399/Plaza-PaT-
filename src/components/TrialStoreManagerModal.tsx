import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Store, Plus, CheckCircle, ExternalLink } from 'lucide-react';
import { Store as StoreType } from '../types';

interface TrialStoreManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  userStores: StoreType[];
  currentStore?: StoreType | null;
  onSelectStore: (storeId: string) => void;
  onOpenCreateStore: () => void;
}

export default function TrialStoreManagerModal({
  isOpen,
  onClose,
  userStores = [],
  currentStore,
  onSelectStore,
  onOpenCreateStore,
}: TrialStoreManagerModalProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open: boolean) => !open && onClose()}>
      <DialogContent className="w-[95vw] sm:max-w-lg max-h-[90dvh] overflow-y-auto overflow-x-hidden">
        <DialogHeader className="pr-8">
          <DialogTitle className="flex items-center gap-2">
            <Store className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>Mis Tiendas en PaTí</span>
          </DialogTitle>
          <DialogDescription>
            Gestiona tus tiendas activas, alterna entre ellas o abre una nueva tienda.
          </DialogDescription>
        </DialogHeader>

        <div className="py-3 space-y-3">
          <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
            {userStores.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">
                No tienes tiendas registradas todavía.
              </p>
            ) : (
              userStores.map((st) => {
                const isCurrent = currentStore?.id === st.id;
                const isDraft = st.active === false;
                return (
                  <div
                    key={st.id}
                    className={`flex items-center justify-between gap-2 p-3 rounded-xl border transition-all ${
                      isCurrent
                        ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20'
                        : 'border-border hover:bg-muted/50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 aspect-square rounded-lg bg-card border border-border flex items-center justify-center font-bold text-sm text-foreground overflow-hidden shrink-0 p-0.5">
                        {st.logo ? (
                          <img src={st.logo} alt={st.name} className="w-full h-full object-contain" />
                        ) : (
                          st.name?.[0] || 'T'
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-semibold text-sm truncate">{st.name}</p>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${st.isTrial ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400' : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'}`}>
                            {st.isTrial ? 'Prueba' : 'Oficial'}
                          </span>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${isDraft ? 'bg-slate-500/15 text-slate-600 dark:text-slate-300' : 'bg-primary/15 text-primary'}`}>
                            {isDraft ? 'En Preparación' : 'En Vivo'}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground truncate">/store/{st.slug || st.id}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <a
                        href={`/store/${encodeURIComponent(st.slug || st.id)}`}
                        className="h-8 w-8 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                        title="Ver vista previa"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      {isCurrent ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 px-1.5">
                          <CheckCircle className="w-4 h-4" />
                          Activa
                        </span>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            onSelectStore(st.id);
                            onClose();
                          }}
                        >
                          Administrar
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="pt-2 border-t border-border flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="outline"
              onClick={onClose}
            >
              Cerrar
            </Button>
            <Button
              className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white whitespace-normal h-auto min-h-9 py-2"
              onClick={() => {
                onClose();
                onOpenCreateStore();
              }}
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Crear Nueva Tienda</span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
