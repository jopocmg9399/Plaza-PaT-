import React, { useState, useEffect } from 'react';
import { Store, StoreReview } from '../types';
import { 
  subscribeToStoreReviews, 
  calculateStoreRating, 
  StoreRatingSummary 
} from '../services/storeReviewsService';
import { 
  Star, 
  Sparkles, 
  MessageSquare, 
  ThumbsUp, 
  CheckCircle, 
  ShieldCheck, 
  ArrowRight,
  Store as StoreIcon,
  Clock
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '../lib/utils';
import { isDemoOrTrialStore } from '../data/trialStoreData';

interface StoreReviewsSectionProps {
  store: Store;
  onOpenReviewsModal: (openWrite?: boolean) => void;
  isStoreOwner?: boolean;
}

export default function StoreReviewsSection({
  store,
  onOpenReviewsModal,
  isStoreOwner = false
}: StoreReviewsSectionProps) {
  const [reviews, setReviews] = useState<StoreReview[]>([]);
  const [summary, setSummary] = useState<StoreRatingSummary>({
    average: 0,
    count: 0,
    distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
    recommendationRate: 0
  });
  const isDemoOrTrial = isDemoOrTrialStore(store);

  useEffect(() => {
    if (!store?.id) return;
    const unsub = subscribeToStoreReviews(store.id, store.slug, (list) => {
      setReviews(list);
      setSummary(calculateStoreRating(list));
    });
    return () => unsub();
  }, [store?.id, store?.slug]);

  const displayedReviews = reviews.slice(0, 3);

  return (
    <section id="store-reviews" className="my-12 sm:my-16 scroll-mt-24">
      <div className="rounded-[2.5rem] bg-gradient-to-br from-card via-background to-amber-500/5 border-2 border-border/80 p-6 sm:p-10 shadow-lg relative overflow-hidden">
        {/* Glow decoration */}
        <div className="absolute top-0 right-0 w-80 h-80 bg-amber-500/5 rounded-full blur-3xl pointer-events-none" />

        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-border/60 relative z-10">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[10px] font-black uppercase tracking-wider mb-3">
              <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
              <span>{isDemoOrTrial ? 'Módulo de Reseñas (Demo)' : 'Reputación y Confianza'}</span>
            </div>
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-black text-foreground tracking-tight leading-tight">
              Opiniones sobre {store.name}
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-xl">
              {isDemoOrTrial
                ? 'En esta tienda demo no hay reseñas inventadas ni sellos de compra verificada. En una tienda real, los clientes con entregas completadas dejan valoraciones verificadas.'
                : 'Valoraciones reales de clientes que compran en este negocio a través de PaTí.'}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Button
              onClick={() => onOpenReviewsModal(true)}
              className="rounded-2xl font-black text-xs uppercase tracking-wider h-11 px-5 bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-md gap-1.5 active:scale-95 transition-all"
            >
              <Sparkles className="h-4 w-4" />
              <span>Dejar Reseña</span>
            </Button>
            {isStoreOwner && (
              <Button
                variant="outline"
                onClick={() => onOpenReviewsModal(false)}
                className="rounded-2xl font-bold text-xs h-11 px-4 gap-1.5 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 shadow-xs"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                <span>Moderar Reseñas</span>
              </Button>
            )}
            {reviews.length > 0 && (
              <Button
                variant="outline"
                onClick={() => onOpenReviewsModal(false)}
                className="rounded-2xl font-bold text-xs h-11 px-4 gap-1.5 border-border hover:bg-muted"
              >
                <span>Ver todas ({reviews.length})</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>

        {/* Stats & Rating Breakdown */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 py-8 items-center border-b border-border/60 relative z-10">
          {/* Main Score */}
          <div className="lg:col-span-4 flex items-center gap-5">
            <div className="flex flex-col items-center justify-center p-4 bg-background rounded-3xl border border-border shadow-sm min-w-[110px]">
              <span className="text-4xl sm:text-5xl font-black text-foreground leading-none">
                {summary.count > 0 ? summary.average.toFixed(1) : '—'}
              </span>
              <div className="flex items-center gap-1 text-amber-500 mt-2">
                {[1, 2, 3, 4, 5].map(st => (
                  <Star 
                    key={st} 
                    className={cn(
                      "h-3.5 w-3.5",
                      summary.count > 0 && st <= Math.round(summary.average) ? "fill-amber-500 text-amber-500" : "text-muted-foreground/30"
                    )} 
                  />
                ))}
              </div>
              <span className="text-[10px] font-bold text-muted-foreground mt-1.5">
                {summary.count} {summary.count === 1 ? 'opinión' : 'opiniones'}
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-extrabold text-xs sm:text-sm">
                <ThumbsUp className="h-4 w-4 shrink-0" />
                <span>
                  {summary.count > 0
                    ? `${summary.recommendationRate}% recomienda esta tienda`
                    : 'Sin opiniones todavía'}
                </span>
              </div>
              <p className="text-xs text-muted-foreground font-medium leading-relaxed">
                {summary.count > 0
                  ? 'Calificación basada en entregas, calidad de los productos y atención al cliente.'
                  : 'Puedes dejar una opinión de prueba para experimentar cómo funciona la moderación y respuesta del comercio.'}
              </p>
            </div>
          </div>

          {/* Distribution Bars */}
          <div className="lg:col-span-4 space-y-1.5 text-xs font-bold px-0 lg:px-4">
            {[5, 4, 3, 2, 1].map(stars => {
              const count = summary.distribution[stars as 1|2|3|4|5] || 0;
              const percent = summary.count > 0 ? Math.round((count / summary.count) * 100) : 0;
              return (
                <div key={stars} className="flex items-center gap-2.5">
                  <span className="w-8 text-right text-muted-foreground text-xs">{stars} ★</span>
                  <div className="flex-1 h-2.5 rounded-full bg-muted overflow-hidden">
                    <div 
                      className={cn(
                        "h-full rounded-full transition-all duration-700",
                        stars >= 4 ? "bg-amber-500" : stars === 3 ? "bg-amber-400" : "bg-rose-400"
                      )}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <span className="w-8 text-right text-muted-foreground text-[11px]">{percent}%</span>
                </div>
              );
            })}
          </div>

          {/* Trust Highlights */}
          <div className="lg:col-span-4 grid grid-cols-2 gap-2.5 text-[11px]">
            <div className="p-3 rounded-2xl bg-background border border-border/80 flex flex-col justify-center">
              <span className="font-black text-foreground">⚡ Envíos Locales</span>
              <span className="text-muted-foreground text-[10px] mt-0.5">Entregas directas en el municipio</span>
            </div>
            <div className="p-3 rounded-2xl bg-background border border-border/80 flex flex-col justify-center">
              <span className="font-black text-foreground">🤝 Trato Amable</span>
              <span className="text-muted-foreground text-[10px] mt-0.5">Atención directa por WhatsApp</span>
            </div>
            <div className="p-3 rounded-2xl bg-background border border-border/80 flex flex-col justify-center">
              <span className="font-black text-foreground">💰 Precios Claros</span>
              <span className="text-muted-foreground text-[10px] mt-0.5">Moneda nativa y pago flexible en caja</span>
            </div>
            <div className="p-3 rounded-2xl bg-background border border-border/80 flex flex-col justify-center">
              <span className="font-black text-foreground">🛒 Gran Surtido</span>
              <span className="text-muted-foreground text-[10px] mt-0.5">Víveres, aseo y bebidas</span>
            </div>
          </div>
        </div>

        {/* Featured Review Cards */}
        <div className="pt-8 relative z-10">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {displayedReviews.map((rev) => {
              const dateStr = rev.createdAt?.toMillis 
                ? new Date(rev.createdAt.toMillis()).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
                : typeof rev.createdAt === 'number'
                ? new Date(rev.createdAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
                : 'Reciente';

              return (
                <div
                  key={rev.id}
                  className="p-5 rounded-3xl bg-background border border-border shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {rev.userAvatar ? (
                          <img 
                            src={rev.userAvatar} 
                            alt={rev.userName} 
                            className="h-8 w-8 rounded-xl object-cover border border-border" 
                          />
                        ) : (
                          <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary font-black text-xs flex items-center justify-center">
                            {rev.userName.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <h4 className="text-xs font-black text-foreground line-clamp-1">{rev.userName}</h4>
                          <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                            <Clock className="h-2.5 w-2.5" />
                            {dateStr}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-0.5 text-amber-500">
                        {[1, 2, 3, 4, 5].map(st => (
                          <Star 
                            key={st} 
                            className={cn(
                              "h-3 w-3",
                              st <= rev.rating ? "fill-amber-500 text-amber-500" : "text-muted-foreground/20"
                            )} 
                          />
                        ))}
                      </div>
                    </div>

                    {rev.tags && rev.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {rev.tags.slice(0, 1).map((t, idx) => (
                          <Badge 
                            key={idx} 
                            variant="secondary" 
                            className="text-[9px] font-bold bg-muted text-muted-foreground border-none"
                          >
                            {t}
                          </Badge>
                        ))}
                      </div>
                    )}

                    <p className="text-xs text-foreground/90 font-medium leading-relaxed italic line-clamp-3">
                      "{rev.comment}"
                    </p>
                  </div>

                  {rev.storeResponse && (
                    <div className="p-2.5 rounded-xl bg-primary/5 border border-primary/20 text-[11px] text-foreground/80 space-y-0.5">
                      <span className="text-[9px] font-black uppercase text-primary tracking-wider flex items-center gap-1">
                        <StoreIcon className="h-2.5 w-2.5" />
                        Respuesta de {store.name}
                      </span>
                      <p className="line-clamp-2 text-[10px] italic">
                        "{rev.storeResponse.comment}"
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {reviews.length > 3 && (
            <div className="text-center mt-6">
              <Button
                variant="ghost"
                onClick={() => onOpenReviewsModal(false)}
                className="text-xs font-bold text-primary hover:underline"
              >
                Ver las {reviews.length} opiniones completas →
              </Button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
