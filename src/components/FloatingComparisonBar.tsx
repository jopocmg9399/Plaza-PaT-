import React from 'react';
import { Button } from '@/components/ui/button';
import { Scale, X, Trash2 } from 'lucide-react';
import { Product } from '../types';

interface FloatingComparisonBarProps {
  comparisonList: Product[];
  onOpenModal: () => void;
  onRemoveProduct: (productId: string) => void;
  onClearAll: () => void;
}

export default function FloatingComparisonBar({
  comparisonList = [],
  onOpenModal,
  onRemoveProduct,
  onClearAll,
}: FloatingComparisonBarProps) {
  if (comparisonList.length === 0) return null;

  return (
    <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 w-[95%] max-w-xl animate-in slide-in-from-bottom-5 duration-300">
      <div className="bg-slate-900/95 dark:bg-slate-900/95 backdrop-blur-md text-white border border-slate-700/80 rounded-2xl p-3 sm:p-4 shadow-2xl flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold truncate flex items-center gap-1.5">
              <span>{comparisonList.length === 1 ? '1 producto en comparador' : 'Comparando'}</span>
              <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 font-black text-[10px]">
                {comparisonList.length}
              </span>
            </div>
            <span className="text-[10px] text-slate-400 hidden sm:inline">
              {comparisonList.length === 1
                ? 'Selecciona 1 producto más para comparar precios lado a lado'
                : 'Compara precios, formatos y presentaciones'}
            </span>
          </div>
        </div>

        {/* Thumbnail preview of items being compared */}
        <div className="hidden sm:flex items-center gap-1.5 overflow-x-auto max-w-[140px]">
          {comparisonList.map((p) => (
            <div key={p.id} className="relative group/thumb shrink-0">
              {p.image ? (
                <img
                  src={p.image}
                  alt={p.name}
                  className="w-8 h-8 rounded-lg object-cover border border-white/20"
                />
              ) : (
                <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center text-[10px] font-bold">
                  {p.name[0]}
                </div>
              )}
              <button
                type="button"
                onClick={() => onRemoveProduct(p.id)}
                className="absolute -top-1 -right-1 bg-rose-600 text-white rounded-full p-0.5 opacity-0 group-hover/thumb:opacity-100 transition-opacity"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            size="sm"
            variant="ghost"
            onClick={onClearAll}
            className="h-8 text-xs text-slate-400 hover:text-white hover:bg-white/10 px-2"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline ml-1">Limpiar</span>
          </Button>

          <Button
            size="sm"
            onClick={onOpenModal}
            className="h-8 px-3.5 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl shadow-md active:scale-95 transition-transform"
          >
            Ver Comparativa
          </Button>
        </div>
      </div>
    </div>
  );
}
