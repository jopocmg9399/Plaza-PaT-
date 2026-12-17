import React, { useEffect, useMemo, useState } from 'react';
import { StoreReview, Review, Product } from '../../types';
import {
  subscribeToStoreReviews,
  addStoreOwnerResponse,
  generateCommercialReviewResponse
} from '../../services/storeReviewsService';
import {
  subscribeToStoreProductReviews,
  replyToProductReview,
  deleteProductReview
} from '../../services/productReviewsService';
import { getProductsFromOfflineCache } from '../../utils/offlineCache';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../../firebase';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Star, MessageSquare, Sparkles, Send, Trash2, Store as StoreIcon, Package, Filter } from 'lucide-react';
import { toast } from 'sonner';

interface ReviewModerationManagerProps {
  storeId?: string;
  storeName?: string;
  storeSlug?: string;
}

export default function ReviewModerationManager({
  storeId,
  storeName = 'Tu Tienda',
  storeSlug
}: ReviewModerationManagerProps) {
  const [activeTab, setActiveTab] = useState<'store' | 'products'>('store');
  const [onlyPending, setOnlyPending] = useState(false);
  const [onlyLowRating, setOnlyLowRating] = useState(false);

  const [storeReviews, setStoreReviews] = useState<StoreReview[]>([]);
  const [productReviews, setProductReviews] = useState<Review[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [draftReplies, setDraftReplies] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  useEffect(() => {
    if (!storeId) return;
    const unsubStore = subscribeToStoreReviews(storeId, storeSlug, (list) => {
      setStoreReviews(list);
    });
    return () => unsubStore();
  }, [storeId, storeSlug]);

  useEffect(() => {
    if (!storeId) return;
    const cached = getProductsFromOfflineCache(storeId);
    if (cached.length > 0) setProducts(cached);

    getDocs(query(collection(db, 'products'), where('storeId', '==', storeId)))
      .then((snap) => {
        const list: Product[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...(d.data() as any) } as Product));
        if (list.length > 0) setProducts(list);
      })
      .catch(() => {});
  }, [storeId]);

  useEffect(() => {
    if (!storeId) return;
    const miniProducts = products.map((p) => ({ id: p.id, name: p.name }));
    const unsubProd = subscribeToStoreProductReviews(storeId, miniProducts, (list) => {
      setProductReviews(list);
    });
    return () => unsubProd();
  }, [storeId, products]);

  const productNameMap = useMemo(() => {
    const map = new Map<string, string>();
    products.forEach((p) => map.set(p.id, p.name));
    return map;
  }, [products]);

  const filteredStoreReviews = useMemo(() => {
    return storeReviews.filter((r) => {
      if (onlyPending && r.storeResponse?.comment) return false;
      if (onlyLowRating && (r.rating || 5) > 3) return false;
      return true;
    });
  }, [storeReviews, onlyPending, onlyLowRating]);

  const filteredProductReviews = useMemo(() => {
    return productReviews.filter((r) => {
      if (onlyPending && r.storeResponse?.comment) return false;
      if (onlyLowRating && (r.rating || 5) > 3) return false;
      return true;
    });
  }, [productReviews, onlyPending, onlyLowRating]);

  const handleSendStoreReply = async (review: StoreReview) => {
    if (!storeId) return;
    const text = (draftReplies[review.id] || '').trim();
    if (!text) {
      toast.error('Escribe o genera una respuesta antes de enviar');
      return;
    }
    setSubmittingId(review.id);
    try {
      await addStoreOwnerResponse(review.id, storeId, text);
      setDraftReplies((prev) => ({ ...prev, [review.id]: '' }));
      toast.success('Respuesta comercial publicada en la reseña de la tienda');
    } catch {
      toast.error('No se pudo guardar la respuesta');
    } finally {
      setSubmittingId(null);
    }
  };

  const handleSendProductReply = async (review: Review) => {
    if (!storeId) return;
    const text = (draftReplies[review.id] || '').trim();
    if (!text) {
      toast.error('Escribe una respuesta antes de enviar');
      return;
    }
    setSubmittingId(review.id);
    try {
      await replyToProductReview(review.id, review.productId, storeId, text, review);
      setDraftReplies((prev) => ({ ...prev, [review.id]: '' }));
      toast.success('Respuesta publicada en la reseña del producto');
    } catch {
      toast.error('No se pudo publicar la respuesta');
    } finally {
      setSubmittingId(null);
    }
  };

  const handleDeleteProductReview = async (review: Review) => {
    if (!storeId) return;
    try {
      await deleteProductReview(review.id, review.productId, storeId);
      toast.success('Reseña eliminada de la moderación');
    } catch {
      toast.error('Error al eliminar reseña');
    }
  };

  return (
    <div className="space-y-6 w-full max-w-5xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-foreground flex items-center gap-2">
            <Star className="w-6 h-6 text-amber-500 fill-amber-500" />
            Moderación de Reseñas
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Responde con cortesía comercial, atiende alertas de baja calificación y modera opiniones de productos.
          </p>
        </div>

        <div className="flex items-center bg-muted/60 p-1 rounded-2xl border border-border self-start">
          <button
            type="button"
            onClick={() => setActiveTab('store')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
              activeTab === 'store' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground'
            }`}
          >
            <StoreIcon className="w-3.5 h-3.5 text-primary" />
            Tienda ({storeReviews.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('products')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
              activeTab === 'products' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground'
            }`}
          >
            <Package className="w-3.5 h-3.5 text-emerald-600" />
            Productos ({productReviews.length})
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-muted-foreground flex items-center gap-1 mr-1">
          <Filter className="w-3.5 h-3.5" /> Filtros:
        </span>
        <Button
          type="button"
          size="sm"
          variant={onlyPending ? 'default' : 'outline'}
          onClick={() => setOnlyPending((p) => !p)}
          className="rounded-xl text-xs font-bold h-8"
        >
          Sin responder
        </Button>
        <Button
          type="button"
          size="sm"
          variant={onlyLowRating ? 'default' : 'outline'}
          onClick={() => setOnlyLowRating((p) => !p)}
          className="rounded-xl text-xs font-bold h-8"
        >
          Solo ≤ 3 estrellas
        </Button>
      </div>

      {/* Store Reviews Tab */}
      {activeTab === 'store' && (
        <div className="space-y-3">
          {filteredStoreReviews.length === 0 ? (
            <Card className="p-8 text-center border-dashed rounded-2xl bg-muted/20">
              <MessageSquare className="w-10 h-10 text-muted-foreground/40 mx-auto mb-2" />
              <p className="text-sm font-semibold text-foreground">No hay reseñas de tienda con este filtro</p>
            </Card>
          ) : (
            filteredStoreReviews.map((rev) => (
              <Card key={rev.id} className="p-4 sm:p-5 border-border rounded-2xl space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-foreground">{rev.userName || 'Cliente'}</span>
                    <div className="flex items-center gap-0.5 text-amber-500">
                      {Array.from({ length: 5 }).map((_, idx) => (
                        <Star
                          key={idx}
                          className={`w-3.5 h-3.5 ${idx < (rev.rating || 5) ? 'fill-amber-500' : 'text-muted-foreground/30'}`}
                        />
                      ))}
                    </div>
                    {(rev.rating || 5) <= 3 && (
                      <Badge className="bg-rose-500/15 text-rose-600 border-rose-500/20 text-[10px]">
                        Atención prioritaria
                      </Badge>
                    )}
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    {rev.createdAt ? new Date(typeof rev.createdAt === 'number' ? rev.createdAt : Date.now()).toLocaleDateString() : ''}
                  </span>
                </div>

                <p className="text-sm text-foreground/90">{rev.comment}</p>

                {rev.storeResponse?.comment ? (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs space-y-1">
                    <span className="font-black text-emerald-700 dark:text-emerald-300 block">Respuesta de la Tienda:</span>
                    <p className="text-foreground/90">{rev.storeResponse.comment}</p>
                  </div>
                ) : (
                  <div className="space-y-2 pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-muted-foreground">Responder al cliente:</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const suggestion = generateCommercialReviewResponse(rev, storeName);
                          setDraftReplies((prev) => ({ ...prev, [rev.id]: suggestion }));
                        }}
                        className="h-7 rounded-lg text-[11px] font-bold gap-1 text-amber-600 border-amber-500/30"
                      >
                        <Sparkles className="w-3 h-3" /> Sugerir respuesta amable
                      </Button>
                    </div>
                    <Textarea
                      rows={2}
                      placeholder="Escribe una respuesta profesional y empática..."
                      value={draftReplies[rev.id] || ''}
                      onChange={(e) => setDraftReplies((prev) => ({ ...prev, [rev.id]: e.target.value }))}
                      className="text-xs rounded-xl"
                    />
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        size="sm"
                        disabled={submittingId === rev.id}
                        onClick={() => handleSendStoreReply(rev)}
                        className="rounded-xl text-xs font-bold gap-1.5"
                      >
                        <Send className="w-3.5 h-3.5" /> Publicar Respuesta
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            ))
          )}
        </div>
      )}

      {/* Product Reviews Tab */}
      {activeTab === 'products' && (
        <div className="space-y-3">
          {filteredProductReviews.length === 0 ? (
            <Card className="p-8 text-center border-dashed rounded-2xl bg-muted/20">
              <Package className="w-10 h-10 text-muted-foreground/40 mx-auto mb-2" />
              <p className="text-sm font-semibold text-foreground">No hay reseñas de productos con este filtro</p>
            </Card>
          ) : (
            filteredProductReviews.map((rev) => (
              <Card key={rev.id} className="p-4 sm:p-5 border-border rounded-2xl space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <Badge variant="outline" className="text-[10px] font-bold text-primary border-primary/20">
                      {productNameMap.get(rev.productId) || `Producto ${rev.productId}`}
                    </Badge>
                    <div className="flex items-center gap-2 pt-1">
                      <span className="font-bold text-sm text-foreground">{rev.userName || 'Cliente'}</span>
                      <div className="flex items-center gap-0.5 text-amber-500">
                        {Array.from({ length: 5 }).map((_, idx) => (
                          <Star
                            key={idx}
                            className={`w-3.5 h-3.5 ${idx < (rev.rating || 5) ? 'fill-amber-500' : 'text-muted-foreground/30'}`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDeleteProductReview(rev)}
                    className="h-8 text-xs text-muted-foreground hover:text-destructive self-start sm:self-center"
                    title="Eliminar reseña"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>

                <p className="text-sm text-foreground/90">{rev.comment}</p>

                {rev.storeResponse?.comment ? (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs space-y-1">
                    <span className="font-black text-emerald-700 dark:text-emerald-300 block">Respuesta publicada:</span>
                    <p className="text-foreground/90">{rev.storeResponse.comment}</p>
                  </div>
                ) : (
                  <div className="space-y-2 pt-1">
                    <Textarea
                      rows={2}
                      placeholder="Responder a esta opinión del producto..."
                      value={draftReplies[rev.id] || ''}
                      onChange={(e) => setDraftReplies((prev) => ({ ...prev, [rev.id]: e.target.value }))}
                      className="text-xs rounded-xl"
                    />
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        size="sm"
                        disabled={submittingId === rev.id}
                        onClick={() => handleSendProductReply(rev)}
                        className="rounded-xl text-xs font-bold gap-1.5"
                      >
                        <Send className="w-3.5 h-3.5" /> Publicar Respuesta
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            ))
          )}
        </div>
      )}
    </div>
  );
}
