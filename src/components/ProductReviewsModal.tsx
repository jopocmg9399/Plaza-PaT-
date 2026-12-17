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
import { Star, CheckCircle, Reply, Loader2 } from 'lucide-react';
import { Product, Review } from '../types';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import {
  subscribeToProductReviews,
  calculateProductRatingSummary,
  addProductReview,
  replyToProductReview,
} from '../services/productReviewsService';
import { isDemoOrTrialStore } from '../data/trialStoreData';

interface ProductReviewsModalProps {
  product: Product | null;
  isOpen: boolean;
  onClose: () => void;
  isStoreOwner?: boolean;
}

export default function ProductReviewsModal({
  product,
  isOpen,
  onClose,
  isStoreOwner = false,
}: ProductReviewsModalProps) {
  const { user } = useAuth();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(false);
  const [newRating, setNewRating] = useState(0);
  const [newComment, setNewComment] = useState('');
  const [authorName, setAuthorName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');

  useEffect(() => {
    setNewRating(0);
    setNewComment('');
    setAuthorName('');
    setReplyingToId(null);
    setReplyText('');
  }, [isOpen, product?.id]);

  useEffect(() => {
    if (!product?.id || !isOpen) return;
    setLoading(true);
    const unsubscribe = subscribeToProductReviews(product.id, product.name, (merged) => {
      setReviews(merged);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [product?.id, product?.name, isOpen]);

  const summary = calculateProductRatingSummary(reviews);
  const isDemoOrTrial = isDemoOrTrialStore(product?.storeId);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product?.id) return;
    if (newRating < 1 || newRating > 5) {
      toast.error('Por favor selecciona de 1 a 5 estrellas');
      return;
    }
    if (!newComment.trim()) {
      toast.error('Por favor escribe tu opinión sobre el producto');
      return;
    }

    setIsSubmitting(true);
    try {
      await addProductReview({
        productId: product.id,
        storeId: product.storeId,
        userId: user?.uid || 'anon',
        userName: authorName.trim() || 'Cliente PaTí',
        userEmail: user?.email || '',
        rating: newRating,
        comment: newComment.trim(),
      });
      toast.success('¡Gracias por tu reseña!');
      setNewComment('');
      setAuthorName('');
      setNewRating(0);
    } catch {
      toast.error('No se pudo guardar la reseña');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendReply = async (rev: Review) => {
    if (!replyText.trim() || !product) return;
    try {
      await replyToProductReview(rev.id, product.id, product.storeId, replyText.trim(), rev);
      toast.success('Respuesta publicada con éxito');
      setReplyingToId(null);
      setReplyText('');
    } catch {
      toast.error('No se pudo guardar la respuesta');
    }
  };

  if (!product) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open: boolean) => !open && onClose()}>
      <DialogContent className="w-[95vw] sm:max-w-lg p-0 overflow-hidden flex flex-col max-h-[90dvh]">
        <DialogHeader className="p-4 sm:p-5 pr-10 border-b border-border bg-muted/30 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            {product.image && (
              <img
                src={product.image}
                alt={product.name}
                className="w-12 h-12 rounded-xl object-cover border border-border shrink-0"
              />
            )}
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-base font-bold text-foreground line-clamp-1">
                Opiniones: {product.name}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground flex flex-wrap items-center gap-2 mt-0.5">
                <span className="flex items-center text-amber-500 font-bold">
                  <Star className="w-3.5 h-3.5 fill-amber-500 mr-1" />
                  {summary.count > 0 ? summary.average.toFixed(1) : 'Sin calificar'}
                </span>
                <span>•</span>
                <span>{summary.count} {summary.count === 1 ? 'opinión' : 'opiniones'}</span>
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-5 space-y-4 min-w-0">
          {isDemoOrTrial && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
              <strong>Modo Demo:</strong> opiniones de prueba sin sellos de compra verificada. En una <strong>Tienda REAL</strong>, las compras completadas habilitan insignias verificadas reales.
            </div>
          )}
          <form onSubmit={handleSubmitReview} className="p-4 rounded-2xl bg-muted/40 border border-border space-y-3">
            <span className="text-xs font-bold text-foreground block">Deja tu opinión sobre este producto</span>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-muted-foreground mr-1">Calificación:</span>
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  type="button"
                  key={star}
                  onClick={() => setNewRating(star)}
                  className="focus:outline-hidden p-0.5 hover:scale-110 transition-transform"
                >
                  <Star
                    className={`w-5 h-5 ${
                      star <= newRating
                        ? 'text-amber-400 fill-amber-400'
                        : 'text-muted-foreground/30'
                    }`}
                  />
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <Input
                placeholder="Tu nombre o apodo"
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                className="rounded-xl text-xs h-9"
              />
              <textarea
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Cuéntanos qué te pareció la calidad, empaque o sabor..."
                rows={2}
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring resize-none"
              />
            </div>

            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                disabled={isSubmitting || !newComment.trim()}
                className="h-8 rounded-xl text-xs font-bold gap-1.5 bg-primary text-primary-foreground"
              >
                {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Publicar Reseña
              </Button>
            </div>
          </form>

          <div className="space-y-3">
            {loading ? (
              <div className="flex justify-center py-6 text-muted-foreground">
                <Loader2 className="w-5 h-5 animate-spin" />
              </div>
            ) : reviews.length === 0 ? (
              <div className="text-center py-6 text-xs text-muted-foreground">
                Aún no hay reseñas para este producto. ¡Sé el primero en dejar una!
              </div>
            ) : (
              reviews.map((rev) => (
                <div key={rev.id} className="p-3.5 rounded-xl border border-border bg-card space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-xs">
                        {rev.userName ? rev.userName[0].toUpperCase() : 'U'}
                      </div>
                      <div>
                        <span className="text-xs font-bold text-foreground block leading-tight">
                          {rev.userName || 'Cliente'}
                        </span>
                        <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                          <div className="flex text-amber-400">
                            {[...Array(5)].map((_, i) => (
                              <Star
                                key={i}
                                className={`w-3 h-3 ${
                                  i < rev.rating ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/30'
                                }`}
                              />
                            ))}
                          </div>
                          {!isDemoOrTrial && rev.verifiedPurchase && (
                            <span className="text-emerald-600 flex items-center gap-0.5 ml-1 font-medium">
                              <CheckCircle className="w-2.5 h-2.5" /> Compra Verificada
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-foreground/90 leading-relaxed pl-9">
                    {rev.comment}
                  </p>

                  {rev.storeResponse && (
                    <div className="mt-2 ml-9 p-2.5 rounded-lg bg-muted/60 border-l-2 border-primary text-xs space-y-1">
                      <span className="font-bold text-[11px] text-primary flex items-center gap-1">
                        <Reply className="w-3 h-3" /> Respuesta de la tienda:
                      </span>
                      <p className="text-muted-foreground text-[11px] leading-relaxed">
                        {rev.storeResponse.comment}
                      </p>
                    </div>
                  )}

                  {isStoreOwner && !rev.storeResponse && (
                    <div className="pl-9 pt-1">
                      {replyingToId === rev.id ? (
                        <div className="space-y-2 mt-1">
                          <textarea
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            placeholder="Escribe tu respuesta como tienda..."
                            rows={2}
                            className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs focus-visible:outline-hidden resize-none"
                          />
                          <div className="flex gap-2 justify-end">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setReplyingToId(null);
                                setReplyText('');
                              }}
                              className="h-7 text-xs"
                            >
                              Cancelar
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => handleSendReply(rev)}
                              className="h-7 text-xs font-bold"
                            >
                              Responder
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setReplyingToId(rev.id)}
                          className="text-[11px] text-primary hover:underline font-semibold flex items-center gap-1"
                        >
                          <Reply className="w-3 h-3" /> Responder como tienda
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
