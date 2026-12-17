import React from 'react';
import { Button } from '@/components/ui/button';
import { Sparkles, HelpCircle, Compass, Play } from 'lucide-react';
import { useShepherdTour } from '../hooks/useShepherdTour';
import { TourType } from '../utils/shepherdTour';
import { cn } from '../lib/utils';

interface ShepherdTourButtonProps {
  tourType: TourType;
  variant?: 'header' | 'hero' | 'floating' | 'menu' | 'button';
  className?: string;
  label?: string;
  onAction?: (actionKey: 'continue_to_store' | 'go_to_cart' | 'go_to_checkout') => void;
}

export default function ShepherdTourButton({
  tourType,
  variant = 'button',
  className,
  label = 'Tour Guiado',
  onAction
}: ShepherdTourButtonProps) {
  const { startTour } = useShepherdTour(tourType, false, { onAction });

  if (variant === 'header') {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={startTour}
        className={cn(
          "rounded-2xl h-10 px-3.5 font-black text-[10px] uppercase tracking-widest gap-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/20 transition-all active:scale-95 shadow-sm",
          className
        )}
        title="Iniciar Tour Guiado interactivo"
      >
        <Sparkles className="h-3.5 w-3.5 text-amber-500 animate-pulse" />
        <span className="hidden sm:inline">{label}</span>
      </Button>
    );
  }

  if (variant === 'hero') {
    return (
      <Button
        type="button"
        variant="outline"
        onClick={startTour}
        className={cn(
          "w-full sm:w-auto h-11 sm:h-12 px-5 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border-amber-500/40 font-black text-xs uppercase tracking-wider gap-2 transition-all hover:scale-105 active:scale-95 shadow-sm",
          className
        )}
      >
        <Compass className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
        <span>{label}</span>
      </Button>
    );
  }

  if (variant === 'menu') {
    return (
      <button
        type="button"
        onClick={startTour}
        className={cn(
          "w-full flex items-center justify-between p-3 rounded-2xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold text-xs transition-all border border-amber-500/20 group text-left",
          className
        )}
      >
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black shadow-sm group-hover:rotate-12 transition-transform">
            <Compass className="h-4 w-4" />
          </div>
          <div>
            <div className="font-extrabold">{label}</div>
            <div className="text-[10px] opacity-75">Aprende a usar esta pantalla</div>
          </div>
        </div>
        <Play className="h-3.5 w-3.5 opacity-60 group-hover:translate-x-0.5 transition-transform" />
      </button>
    );
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={startTour}
      className={cn("gap-2 rounded-xl text-xs font-bold", className)}
    >
      <HelpCircle className="h-4 w-4 text-amber-500" />
      <span>{label}</span>
    </Button>
  );
}
