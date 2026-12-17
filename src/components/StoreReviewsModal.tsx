import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { 
  Star, 
  CheckCircle, 
  MessageSquare, 
  Sparkles, 
  Store as StoreIcon, 
  Send, 
  Reply, 
  ShieldCheck, 
  ThumbsUp, 
  Filter,
  User,
  Clock,
  ChevronDown,
  Loader2,
  HeartHandshake,
  Edit3,
  ShieldAlert,
  HelpCircle
} from 'lucide-react';
import { Store, StoreReview } from '../types';
import { useAuth } from '../context/AuthContext';
import { 
  subscribeToStoreReviews, 
  addStoreReview, 
  addStoreOwnerResponse, 
  calculateStoreRating,
  StoreRatingSummary,
  generateCommercialReviewResponse,
  CommercialToneType
} from '../services/storeReviewsService';
import { toast } from 'sonner';
import { cn } from '../lib/utils';
import OptimizedImage from './OptimizedImage';
import { isDemoOrTrialStore } from '../data/trialStoreData';

interface StoreReviewsModalProps {
  store: Store | null;
  isOpen: boolean;
  onClose: () => void;
  isStoreOwner?: boolean;
  initialWriteOpen?: boolean;
}

const AVAILABLE_TAGS = [
  '⚡ Envíos rápidos',
  '💎 Excelente calidad',
  '🤝 Trato amable',
  '💰 Buenos precios',
  '🛒 Gran surtido',
  '🌟 100% Recomendado',
  '📦 Embalaje seguro'
];

const RATING_DESCRIPTIONS: Record<number, string> = {
  1: 'Muy mala experiencia',
  2: 'Regular, puede mejorar',
  3: 'Buena atención',
  4: 'Muy buena experiencia',
  5: '¡Excelente, 100% recomendado!'
};

export default function StoreReviewsModal({
  store,
  isOpen,
  onClose,
  isStoreOwner = false,
  initialWriteOpen = false
}: StoreReviewsModalProps) {
  const { user, isPlatformOwner } = useAuth();
  const [reviews, setReviews] = useState<StoreReview[]>([]);
  const [summary, setSummary] = useState<StoreRatingSummary>({
    average: 0,
    count: 0,
    distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
    recommendationRate: 0
  });
  const isDemoOrTrial = isDemoOrTrialStore(store);

  // Form states (always start completely clean and unselected)
  const [showWriteForm, setShowWriteForm] = useState(Boolean(initialWriteOpen));
  const [rating, setRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [authorName, setAuthorName] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Store reply state
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [isReplying, setIsReplying] = useState(false);

  const resetReviewForm = React.useCallback(() => {
    setRating(0);
    setHoverRating(null);
    setComment('');
    setAuthorName('');
    setSelectedTags([]);
  }, []);

  // Determinar si el usuario actual puede moderar respuestas de la tienda
  const isAuthorizedModerator = Boolean(
    isStoreOwner ||
    isPlatformOwner ||
    (store?.ownerId && user?.uid === store.ownerId) ||
    (store?.ownerPhone && user?.email === store.ownerPhone)
  );

  const handleApplyCommercialTemplate = (rev: StoreReview, tone?: CommercialToneType) => {
    if (!store) return;
    const generated = generateCommercialReviewResponse(rev, store.name, tone);
    setReplyText(generated);
    toast.success('¡Respuesta comercial generada con éxito!');
  };

  // Filter state
  const [filterRating, setFilterRating] = useState<'all' | '5' | '4' | 'with-reply'>('all');

  useEffect(() => {
    if (isOpen) {
      resetReviewForm();
      setFilterRating('all');
      setReplyingToId(null);
      setReplyText('');
      setShowWriteForm(Boolean(initialWriteOpen));
    } else {
      resetReviewForm();
      setShowWriteForm(false);
      setReplyingToId(null);
      setReplyText('');
    }
  }, [isOpen, initialWriteOpen, store?.id, resetReviewForm]);

  useEffect(() => {
    if (!store?.id || !isOpen) return;

    const unsub = subscribeToStoreReviews(store.id, store.slug, (fetched) => {
      setReviews(fetched);
      setSummary(calculateStoreRating(fetched));
    });

    return () => unsub();
  }, [store?.id, store?.slug, isOpen]);

  const handleToggleTag = (tag: string) => {
    setSelectedTags(prev => 
      prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]
    );
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!store?.id) return;
    if (rating < 1 || rating > 5) {
      toast.error('Por favor selecciona de 1 a 5 estrellas');
      return;
    }
    if (!authorName.trim()) {
      toast.error('Por favor escribe tu nombre o alias');
      return;
    }
    if (!comment.trim()) {
      toast.error('Por favor escribe tu opinión sobre la tienda');
      return;
    }

    setIsSubmitting(true);
    try {
      await addStoreReview(store.id, {
        userId: user?.uid || 'anon-client',
        userName: authorName.trim(),
        userEmail: user?.email || '',
        userAvatar: user?.photoURL || undefined,
        rating,
        comment: comment.trim(),
        tags: selectedTags
      });

      toast.success('¡Muchas gracias! Tu reseña ha sido publicada.');
      resetReviewForm();
      setFilterRating('all');
      setShowWriteForm(false);
    } catch (err: any) {
      toast.error('No se pudo enviar la reseña');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendReply = async (reviewId: string) => {
    if (!store?.id || !replyText.trim()) return;

    setIsReplying(true);
    try {
      await addStoreOwnerResponse(reviewId, store.id, replyText.trim());
      toast.success('Respuesta publicada con éxito.');
      setReplyingToId(null);
      setReplyText('');
    } catch (err) {
      toast.error('No se pudo guardar la respuesta');
    } finally {
      setIsReplying(false);
    }
  };

  const filteredReviews = reviews.filter(rev => {
    if (filterRating === 'all') return true;
    if (filterRating === '5') return rev.rating === 5;
    if (filterRating === '4') return rev.rating === 4;
    if (filterRating === 'with-reply') return !!rev.storeResponse;
    return true;
  });

  const activeStarRating = hoverRating !== null ? hoverRating : rating;

  if (!store) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open: boolean) => !open && onClose()}>
      <DialogContent className="w-[95vw] sm:max-w-2xl p-0 overflow-hidden flex flex-col max-h-[90dvh] bg-background border-border">
        {/* Header */}
        <DialogHeader className="p-4 sm:p-6 pr-10 border-b border-border bg-muted/40 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            {store.logo ? (
              <div className="h-12 w-12 aspect-square rounded-2xl bg-white dark:bg-slate-900 p-1 border border-border shadow-sm shrink-0 overflow-hidden flex items-center justify-center">
                <OptimizedImage src={store.logo} alt={store.name} width={50} objectFit="contain" className="h-full w-full object-contain" />
              </div>
            ) : (
              <div className="h-12 w-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <StoreIcon className="h-6 w-6" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-base sm:text-lg font-black text-foreground flex items-center gap-2 min-w-0">
                <span className="truncate">Opiniones de {store.name}</span>
                {store.isVerified && !isDemoOrTrial && (
                  <span title="Tienda verificada">
                    <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
                  </span>
                )}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
                <span>
                  {isDemoOrTrial
                    ? 'Tienda de prueba: aquí puedes probar cómo se reciben y moderan reseñas sin sellos falsos.'
                    : 'Experiencias de clientes y valoraciones de servicio.'}
                </span>
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 space-y-6 min-w-0">
          {isDemoOrTrial && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              <span className="font-black uppercase tracking-wider text-[10px] block mb-0.5">
                Modo Demo · Sin reseñas ni sellos inventados
              </span>
              <strong>En Demo:</strong> puedes publicar y responder comentarios de prueba para ver cómo funciona el moderador comercial, sin mostrar sellos de «Compra Verificada».{' '}
              <strong>En Tienda REAL:</strong> los clientes que completan pedidos reales reciben calificación verificada de compra y respuesta directa del dueño.
            </div>
          )}

          {/* Rating Summary Card */}
          <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-amber-500/10 via-background to-primary/5 border border-amber-500/20 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-6">
            <div className="flex items-center gap-4 text-center sm:text-left">
              <div className="flex flex-col items-center justify-center bg-background rounded-2xl p-3 shadow-sm border border-border min-w-[90px]">
                <span className="text-3xl sm:text-4xl font-black text-foreground leading-none">
                  {summary.count > 0 ? summary.average.toFixed(1) : '—'}
                </span>
                <div className="flex items-center gap-0.5 text-amber-500 mt-1">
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
                <span className="text-[10px] font-bold text-muted-foreground mt-1">
                  {summary.count} {summary.count === 1 ? 'opinión' : 'opiniones'}
                </span>
              </div>

              <div>
                <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-extrabold text-xs sm:text-sm">
                  <ThumbsUp className="h-4 w-4" />
                  <span>
                    {summary.count > 0
                      ? `${summary.recommendationRate}% de clientes satisfechos`
                      : 'Sin valoraciones aún'}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-1 max-w-xs">
                  {summary.count > 0
                    ? 'Calificación global basada en calidad de productos, velocidad de entrega y atención al cliente.'
                    : 'Sé el primero en probar el formulario de opiniones y ver cómo se moderan las respuestas.'}
                </p>
              </div>
            </div>

            {/* Distribution bars */}
            <div className="w-full sm:w-48 space-y-1 text-[10px] font-bold">
              {[5, 4, 3, 2, 1].map(stars => {
                const count = summary.distribution[stars as 1|2|3|4|5] || 0;
                const percent = summary.count > 0 ? Math.round((count / summary.count) * 100) : 0;
                return (
                  <div key={stars} className="flex items-center gap-2">
                    <span className="w-5 text-right text-muted-foreground">{stars}★</span>
                    <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                      <div 
                        className={cn(
                          "h-full rounded-full transition-all",
                          stars >= 4 ? "bg-amber-500" : stars === 3 ? "bg-amber-400" : "bg-rose-400"
                        )}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    <span className="w-7 text-right text-muted-foreground">{percent}%</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Action to Write Review */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              onClick={() => {
                if (!showWriteForm) {
                  resetReviewForm();
                  setShowWriteForm(true);
                } else {
                  resetReviewForm();
                  setShowWriteForm(false);
                }
              }}
              className="rounded-2xl font-black text-xs uppercase tracking-wider gap-2 bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm min-h-11 h-auto py-2 px-5 whitespace-normal"
            >
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>{showWriteForm ? 'Cancelar reseña' : 'Escribir mi opinión'}</span>
            </Button>

            {/* Quick filter tabs */}
            <div className="flex items-center gap-1 bg-muted p-1 rounded-xl text-[10px] font-bold max-w-full overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setFilterRating('all')}
                className={cn(
                  "px-2.5 py-1 rounded-lg transition-all",
                  filterRating === 'all' ? "bg-background text-foreground shadow-xs font-black" : "text-muted-foreground hover:text-foreground"
                )}
              >
                Todas ({reviews.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterRating('5')}
                className={cn(
                  "px-2.5 py-1 rounded-lg transition-all",
                  filterRating === '5' ? "bg-background text-foreground shadow-xs font-black" : "text-muted-foreground hover:text-foreground"
                )}
              >
                5★ ({summary.distribution[5] || 0})
              </button>
              <button
                type="button"
                onClick={() => setFilterRating('with-reply')}
                className={cn(
                  "px-2.5 py-1 rounded-lg transition-all",
                  filterRating === 'with-reply' ? "bg-background text-foreground shadow-xs font-black" : "text-muted-foreground hover:text-foreground"
                )}
              >
                Con respuesta
              </button>
            </div>
          </div>

          {/* Write Review Form Card */}
          {showWriteForm && (
            <form 
              onSubmit={handleSubmitReview}
              className="p-5 sm:p-6 rounded-3xl bg-card border-2 border-primary/30 shadow-lg space-y-4 animate-in fade-in slide-in-from-top-4 duration-300"
            >
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h4 className="text-sm font-black text-foreground uppercase tracking-wider flex items-center gap-2">
                  <Star className="h-4 w-4 text-amber-500 fill-amber-500" />
                  <span>Tu valoración para {store.name}</span>
                </h4>
                <span className="text-[10px] font-bold text-primary bg-primary/10 px-2.5 py-0.5 rounded-full">
                  {RATING_DESCRIPTIONS[activeStarRating] || 'Selecciona de 1 a 5 estrellas'}
                </span>
              </div>

              {/* Star Selector */}
              <div className="flex flex-col gap-1.5 items-center sm:items-start py-1">
                <span className="text-xs font-bold text-foreground">¿Cuántas estrellas le das a este negocio?</span>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setRating(st)}
                      onMouseEnter={() => setHoverRating(st)}
                      onMouseLeave={() => setHoverRating(null)}
                      className="p-1 rounded-xl hover:scale-125 transition-transform active:scale-95 focus:outline-hidden"
                      title={`${st} estrellas`}
                    >
                      <Star 
                        className={cn(
                          "h-7 w-7 sm:h-8 sm:w-8 transition-colors",
                          st <= activeStarRating 
                            ? "fill-amber-500 text-amber-500 drop-shadow-sm" 
                            : "text-muted-foreground/30 hover:text-amber-400"
                        )}
                      />
                    </button>
                  ))}
                </div>
              </div>

              {/* Author name */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-foreground">Tu nombre o alias:</label>
                <Input
                  type="text"
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  placeholder="Ej. Juan de Vedado, Mayelín..."
                  className="rounded-xl text-xs h-10"
                  required
                />
              </div>

              {/* Feedback tags */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-foreground">¿Qué destacarías de la tienda?</label>
                <div className="flex flex-wrap gap-1.5">
                  {AVAILABLE_TAGS.map(tag => {
                    const isSelected = selectedTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleToggleTag(tag)}
                        className={cn(
                          "px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider transition-all border",
                          isSelected 
                            ? "bg-amber-500 text-slate-950 border-amber-600 shadow-xs" 
                            : "bg-muted text-muted-foreground border-transparent hover:text-foreground hover:bg-muted/80"
                        )}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Text comment */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-bold text-foreground">Cuéntanos tu experiencia:</label>
                  <span className="text-[10px] text-muted-foreground">{comment.length}/600</span>
                </div>
                <Textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value.slice(0, 600))}
                  placeholder="Escribe sobre la puntualidad del mensajero, el estado de los víveres, la atención por WhatsApp..."
                  rows={3}
                  className="rounded-xl text-xs resize-none"
                  required
                />
              </div>

              {/* Submit button */}
              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    resetReviewForm();
                    setShowWriteForm(false);
                  }}
                  className="rounded-xl text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-xl font-black text-xs uppercase tracking-wider bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5 h-10 px-5"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Publicando...</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" />
                      <span>Publicar Valoración</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}

          {/* Reviews List */}
          <div className="space-y-3.5">
            <h4 className="text-xs font-black text-muted-foreground uppercase tracking-widest flex items-center justify-between">
              <span>Comentarios Recientes ({filteredReviews.length})</span>
              {filteredReviews.length < reviews.length && (
                <span className="text-primary font-bold lowercase">filtradas</span>
              )}
            </h4>

            {filteredReviews.length === 0 ? (
              <div className="p-8 text-center rounded-3xl bg-muted/30 border border-border space-y-2">
                <MessageSquare className="h-8 w-8 text-muted-foreground/40 mx-auto" />
                <p className="text-xs font-bold text-foreground">Aún no hay reseñas con este filtro</p>
                <p className="text-[11px] text-muted-foreground max-w-xs mx-auto">
                  Sé el primero en compartir tu experiencia de compra en {store.name}.
                </p>
              </div>
            ) : (
              filteredReviews.map((rev) => {
                const dateStr = rev.createdAt?.toMillis 
                  ? new Date(rev.createdAt.toMillis()).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
                  : typeof rev.createdAt === 'number'
                  ? new Date(rev.createdAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
                  : 'Reciente';

                return (
                  <div
                    key={rev.id}
                    className="p-4 sm:p-5 rounded-3xl bg-card border border-border shadow-xs hover:border-border/80 transition-all space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {rev.userAvatar ? (
                          <img 
                            src={rev.userAvatar} 
                            alt={rev.userName} 
                            className="h-10 w-10 rounded-2xl object-cover border border-border shrink-0" 
                          />
                        ) : (
                          <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-primary/20 to-amber-500/20 text-primary font-black text-sm flex items-center justify-center border border-border shrink-0">
                            {rev.userName.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h5 className="text-xs font-black text-foreground">{rev.userName}</h5>
                            {!isDemoOrTrial && rev.verifiedPurchase && (
                              <Badge variant="outline" className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0 h-4">
                                <CheckCircle className="h-2.5 w-2.5 mr-0.5" />
                                Cliente Verificado
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-2 mt-0.5">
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
                            <span className="text-[10px] text-muted-foreground font-medium flex items-center gap-1">
                              <Clock className="h-2.5 w-2.5" />
                              {dateStr}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Tag badges */}
                      {rev.tags && rev.tags.length > 0 && (
                        <div className="hidden sm:flex flex-wrap gap-1 justify-end max-w-xs">
                          {rev.tags.slice(0, 2).map((t, idx) => (
                            <Badge 
                              key={idx} 
                              variant="secondary" 
                              className="text-[9px] font-bold bg-muted/80 text-foreground border-none"
                            >
                              {t}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Review text */}
                    <p className="text-xs sm:text-sm text-foreground/90 font-medium leading-relaxed">
                      "{rev.comment}"
                    </p>

                    {/* Mobile tags */}
                    {rev.tags && rev.tags.length > 0 && (
                      <div className="flex sm:hidden flex-wrap gap-1">
                        {rev.tags.map((t, idx) => (
                          <Badge 
                            key={idx} 
                            variant="secondary" 
                            className="text-[9px] font-bold bg-muted/80 text-foreground border-none"
                          >
                            {t}
                          </Badge>
                        ))}
                      </div>
                    )}

                    {/* Business Owner Response if present */}
                    {rev.storeResponse && (
                      <div className="mt-3 p-3.5 rounded-2xl bg-primary/5 border border-primary/20 space-y-2">
                        <div className="flex items-center justify-between text-[10px] font-black uppercase text-primary tracking-wider">
                          <span className="flex items-center gap-1.5">
                            <StoreIcon className="h-3.5 w-3.5" />
                            Respuesta de {store.name}
                          </span>
                          {!isDemoOrTrial && store.isVerified && (
                            <span className="text-[9px] text-muted-foreground font-semibold flex items-center gap-1">
                              <CheckCircle className="h-2.5 w-2.5 text-emerald-500" />
                              Comercio Verificado
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-foreground/90 font-medium leading-relaxed italic">
                          "{rev.storeResponse.comment}"
                        </p>

                        {isAuthorizedModerator && replyingToId !== rev.id && (
                          <div className="pt-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => {
                                setReplyingToId(rev.id);
                                setReplyText(rev.storeResponse?.comment || '');
                              }}
                              className="text-[10px] font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1"
                            >
                              <Edit3 className="h-3 w-3" />
                              Editar Respuesta Comercial
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Store Moderator Reply Trigger & Full Commercial Moderation UI */}
                    {isAuthorizedModerator && (
                      <div className="pt-1">
                        {replyingToId === rev.id ? (
                          <div className="space-y-3 p-3.5 rounded-2xl bg-muted/50 border-2 border-amber-500/30 animate-in fade-in duration-200 shadow-xs">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
                                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                                Moderador Comercial de Reseñas
                              </span>
                              <Badge variant="outline" className="text-[9px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30">
                                {rev.rating <= 3 ? 'Prioridad: Atención Empática' : 'Fidelización Comercial'}
                              </Badge>
                            </div>

                            {/* Pauta comercial según valoración */}
                            {rev.rating <= 3 ? (
                              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                                <p className="font-bold flex items-center gap-1.5 text-[11px]">
                                  <ShieldAlert className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                  Atención Proactiva a Inconveniente (Sin Discordia)
                                </p>
                                <p className="text-[10px] leading-relaxed opacity-90">
                                  Agradece sinceramente el comentario, mantén empatía absoluta sin justificaciones defensivas, y ofrece solución prioritaria directa por WhatsApp o llamada.
                                </p>
                              </div>
                            ) : (
                              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-800 dark:text-emerald-300">
                                <p className="font-bold flex items-center gap-1.5 text-[11px]">
                                  <HeartHandshake className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  Tono Comercial de Agradecimiento y Respaldo
                                </p>
                                <p className="text-[10px] leading-relaxed opacity-90 mt-0.5">
                                  Agradece la confianza del cliente y motívalo a volver con entusiasmo y calidez cubana.
                                </p>
                              </div>
                            )}

                            {/* Botones de Plantillas Comerciales con 1 Toque */}
                            <div className="space-y-1.5">
                              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                                Generar respuesta comercial asistida con 1 toque:
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleApplyCommercialTemplate(rev)}
                                  className="h-7 text-[10px] font-bold rounded-xl border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 gap-1"
                                >
                                  <Sparkles className="h-3 w-3 text-amber-500" />
                                  🪄 Sugerir Respuesta Conciliadora
                                </Button>

                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleApplyCommercialTemplate(rev, 'proactive_negative')}
                                  className="h-7 text-[10px] font-bold rounded-xl border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20 text-blue-800 dark:text-blue-300 gap-1"
                                >
                                  <ShieldCheck className="h-3 w-3 text-blue-500" />
                                  🤝 Solución a Inconveniente
                                </Button>

                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleApplyCommercialTemplate(rev, 'gratitude_commercial')}
                                  className="h-7 text-[10px] font-bold rounded-xl border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 gap-1"
                                >
                                  <HeartHandshake className="h-3 w-3 text-emerald-500" />
                                  ⭐ Agradecimiento Comercial
                                </Button>

                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleApplyCommercialTemplate(rev, 'delivery_logistics')}
                                  className="h-7 text-[10px] font-bold rounded-xl border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 text-purple-800 dark:text-purple-300 gap-1"
                                >
                                  <Clock className="h-3 w-3 text-purple-500" />
                                  📦 Aclaración Envíos
                                </Button>
                              </div>
                            </div>

                            <Textarea
                              value={replyText}
                              onChange={(e) => setReplyText(e.target.value)}
                              placeholder="Escribe la respuesta oficial con tono comercial, educado y agradecido..."
                              rows={3}
                              className="text-xs rounded-xl bg-background"
                            />

                            <div className="flex items-center justify-between pt-1">
                              <span className="text-[10px] text-muted-foreground">
                                {replyText.length} caracteres
                              </span>
                              <div className="flex items-center gap-2">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    setReplyingToId(null);
                                    setReplyText('');
                                  }}
                                  className="h-7 text-xs rounded-xl"
                                >
                                  Cancelar
                                </Button>
                                <Button
                                  size="sm"
                                  onClick={() => handleSendReply(rev.id)}
                                  disabled={isReplying || !replyText.trim()}
                                  className="h-7 text-xs font-bold gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                                >
                                  {isReplying ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                                  Publicar Respuesta Oficial
                                </Button>
                              </div>
                            </div>
                          </div>
                        ) : !rev.storeResponse && (
                          <button
                            type="button"
                            onClick={() => {
                              setReplyingToId(rev.id);
                              // Autogenerar de entrada para ahorrar tiempo al moderador
                              const auto = generateCommercialReviewResponse(rev, store.name);
                              setReplyText(auto);
                            }}
                            className="text-[10px] font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1.5 py-1 px-2 rounded-lg hover:bg-amber-500/10 transition-colors"
                          >
                            <Reply className="h-3 w-3" />
                            <span>Moderar / Responder a este cliente</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
