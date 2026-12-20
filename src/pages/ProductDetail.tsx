import React, { useState, useEffect, useMemo } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { doc, getDoc, collection, query, where, getDocs, limit, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { Product, Store, Promotion, Review } from '../types';
import { useCart } from '../hooks/useCart';
import { useAuth } from '../context/AuthContext';
import { useDataSaver } from '../context/DataSaverContext';
import ResponsiveLayoutWrapper from '../components/layout/ResponsiveLayoutWrapper';
import SEO from '../components/SEO';
import OptimizedImage from '../components/OptimizedImage';
import UserProfileDialog from '../components/UserProfileDialog';
import { ThemeToggle } from '../components/ThemeToggle';
import FloatingQuickContact from '../components/FloatingQuickContact';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  ArrowLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Heart,
  Share2,
  Star,
  AlertTriangle,
  TrendingDown,
  Sparkles,
  Tag,
  Gift,
  Clock,
  Flame,
  Zap,
  ShieldCheck,
  Calendar,
  Package,
  Scale,
  X,
  ZoomIn,
  CheckCircle2,
  Send,
  Store as StoreIcon,
  MessageCircle,
  Loader2,
  Eye,
  Lock
} from 'lucide-react';
import { cn, cleanPackagingName, formatLocation } from '../lib/utils';
import { toast } from 'sonner';
import {
  TRIAL_STORE_SLUG,
  normalizeOfficialDemoStore,
  normalizeOfficialDemoCatalogProducts,
  resolveLegacyDemoProductId
} from '../data/trialStoreData';
import {
  getStoreFromOfflineCache,
  getProductsFromOfflineCache,
  getDemoOrTrialStore,
  isDemoOrTrialStore,
  isStoreDeleted,
  saveStoreToOfflineCache,
  saveProductsToOfflineCache
} from '../utils/offlineCache';
import {
  calculateWholesaleUnitPrice,
  calculateWholesaleSavingsSummary,
  getEffectiveWholesaleTiersForPackaging,
  getUnitsPerPackaging,
  roundToExactCurrency,
  auditCatalogProductsPricing
} from '../utils/wholesalePricing';
import { getProductActivePromotion, calculateProductPriceWithPromo } from '../utils/promotionEngine';
import { sanitizeDemoProductData } from '../utils/productImageSanitizer';
import {
  subscribeToProductReviews,
  addProductReview
} from '../services/productReviewsService';
import { isProductFavorite, toggleFavoriteProduct, getSavedCustomerProfile } from '../utils/customerAccount';
import {
  recordRecentlyViewed,
  getRecentlyViewedProducts,
  getRelatedProducts,
  getAlsoBoughtProducts
} from '../utils/recommendations';
import { getStoreLaunchState, isStorePubliclyVisible } from '../utils/storeLaunch';

export default function ProductDetail() {
  const { storeSlug: rawStoreSlug, productId } = useParams<{ storeSlug?: string; productId: string }>();
  const navigate = useNavigate();
  const { addToCart, setActiveStoreId } = useCart();
  const { user, loading: authLoading, isAdmin, isPlatformOwner } = useAuth();
  const { isDataSaverEnabled, getOptimizedImageUrl } = useDataSaver();

  const [store, setStore] = useState<Store | null>(null);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [product, setProduct] = useState<Product | null>(null);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setActiveStoreId(store?.id || null);
    return () => setActiveStoreId(null);
  }, [store?.id, setActiveStoreId]);

  const [selectedOptionId, setSelectedOptionId] = useState<string>('base');
  const [quantity, setQuantity] = useState<number>(1);
  const [qtyDraft, setQtyDraft] = useState<string | null>(null);
  const [activeImageIndex, setActiveImageIndex] = useState<number>(0);
  const [isZoomOpen, setIsZoomOpen] = useState(false);

  const [isFavorite, setIsFavorite] = useState<boolean>(() => (productId ? isProductFavorite(productId) : false));
  const [reviews, setReviews] = useState<Review[]>([]);
  const [ratingSummary, setRatingSummary] = useState({ average: 0, count: 0 });
  const [reviewName, setReviewName] = useState('');
  const [reviewRating, setReviewRating] = useState<number>(0);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    setReviewName('');
    setReviewRating(0);
    setReviewComment('');
  }, [productId]);

  // Load Store & Product cleanly (Firestore + offline cache fallback)
  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const slugOrId = rawStoreSlug || TRIAL_STORE_SLUG;
        let foundStore: Store | null = getStoreFromOfflineCache(slugOrId);

        if (!isStoreDeleted(slugOrId)) {
          try {
            const qBySlug = query(collection(db, 'stores'), where('slug', '==', slugOrId), limit(1));
            const snapSlug = await getDocs(qBySlug);
            if (!snapSlug.empty) {
              const candidate = { id: snapSlug.docs[0].id, ...snapSlug.docs[0].data() } as Store;
              if (!isStoreDeleted(candidate)) {
                foundStore = candidate;
              }
            } else {
              const byId = await getDoc(doc(db, 'stores', slugOrId));
              if (byId.exists()) {
                const candidate = { id: byId.id, ...byId.data() } as Store;
                if (!isStoreDeleted(candidate)) {
                  foundStore = candidate;
                }
              }
            }
          } catch {}

          if (!foundStore) {
            try {
              const sRes = await fetch(`/api/stores/${encodeURIComponent(slugOrId)}`, { cache: 'no-store' });
              if (sRes.ok) {
                const srvStore = await sRes.json();
                if (srvStore && srvStore.id && !isStoreDeleted(srvStore)) {
                  foundStore = srvStore as Store;
                  saveStoreToOfflineCache(slugOrId, foundStore);
                  if (foundStore.slug) saveStoreToOfflineCache(foundStore.slug, foundStore);
                }
              }
            } catch {}
          }
        }

        if (!foundStore && isDemoOrTrialStore(slugOrId) && !isStoreDeleted(slugOrId)) {
          foundStore = getDemoOrTrialStore(slugOrId);
        }
        if (foundStore) {
          foundStore = normalizeOfficialDemoStore(foundStore);
        }

        if (!active) return;
        setStore(foundStore);

        if (foundStore) {
          let cachedProds = getProductsFromOfflineCache(foundStore.id) || [];
          try {
            const qProds = query(collection(db, 'products'), where('storeId', '==', foundStore.id));
            const snapProds = await getDocs(qProds);
            if (!snapProds.empty) {
              const remoteProds = snapProds.docs.map((d) => ({ id: d.id, ...d.data() } as Product));
              const map = new Map<string, Product>();
              cachedProds.forEach((p) => map.set(p.id, p));
              remoteProds.forEach((p) => map.set(p.id, p));
              cachedProds = Array.from(map.values());
            }
          } catch {}

          // Server fallback for store products (e.g. second store or fresh session)
          try {
            const pRes = await fetch(`/api/stores/${encodeURIComponent(foundStore.id)}/products?scope=public`, { cache: 'no-store' });
            if (pRes.ok) {
              const srvProds = await pRes.json();
              if (Array.isArray(srvProds) && srvProds.length > 0) {
                const map = new Map<string, Product>();
                cachedProds.forEach((p) => map.set(p.id, p));
                srvProds.forEach((p: Product) => {
                  if (p?.id) map.set(p.id, p);
                });
                cachedProds = Array.from(map.values());
                saveProductsToOfflineCache(foundStore.id, cachedProds, foundStore.slug);
              }
            }
          } catch {}

          const resolvedProductId = resolveLegacyDemoProductId(productId);
          // Direct single product lookup fallback if accessed directly by /product/:productId
          let targetProd =
            cachedProds.find((p) => p.id === productId || p.id === resolvedProductId) || null;
          if (!targetProd && productId) {
            try {
              const pDoc = await getDoc(doc(db, 'products', resolvedProductId || productId));
              if (pDoc.exists()) {
                targetProd = { id: pDoc.id, ...pDoc.data() } as Product;
                if (!cachedProds.some((p) => p.id === targetProd!.id)) {
                  cachedProds = [targetProd, ...cachedProds];
                }
              }
            } catch {}
          }

          if (!targetProd && productId) {
            try {
              const mRes = await fetch('/api/market-products', { cache: 'no-store' });
              if (mRes.ok) {
                const marketProds = await mRes.json();
                if (Array.isArray(marketProds)) {
                  const found =
                    marketProds.find(
                      (p: Product) => p?.id === productId || p?.id === resolvedProductId
                    ) || null;
                  if (found) {
                    targetProd = found;
                    if (!cachedProds.some((p) => p.id === found.id)) {
                      cachedProds = [found, ...cachedProds];
                    }
                  }
                }
              }
            } catch {}
          }

          const normalizedDemo = normalizeOfficialDemoCatalogProducts(cachedProds, foundStore.id);
          const sanitizedAll = normalizedDemo.map((p) => sanitizeDemoProductData(p));
          const auditedCatalog = auditCatalogProductsPricing(sanitizedAll);
          const auditedProducts = auditedCatalog.sanitizedProducts;
          const normalizedTarget = targetProd
            ? normalizeOfficialDemoCatalogProducts([targetProd], foundStore.id)[0] || targetProd
            : null;
          const sanitizedTarget =
            (normalizedTarget
              ? auditedProducts.find((p) => p.id === normalizedTarget.id) ||
                auditCatalogProductsPricing([sanitizeDemoProductData(normalizedTarget)]).sanitizedProducts[0]
              : null) ||
            auditedProducts.find((p) => p.id === resolvedProductId) ||
            null;

          if (!active) return;
          setAllProducts(auditedProducts);
          setProduct(sanitizedTarget);

          if (sanitizedTarget && foundStore) {
            recordRecentlyViewed(foundStore.id, sanitizedTarget.id);
          }

          try {
            const qPromos = query(collection(db, 'promotions'), where('storeId', '==', foundStore.id));
            const promoSnap = await getDocs(qPromos);
            if (active && !promoSnap.empty) {
              setPromotions(promoSnap.docs.map((d) => ({ id: d.id, ...d.data() } as Promotion)));
            }
          } catch {}
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [rawStoreSlug, productId]);

  // Reset UI selection when product changes
  useEffect(() => {
    setSelectedOptionId('base');
    setQuantity(1);
    setActiveImageIndex(0);
    if (product?.id) {
      setIsFavorite(isProductFavorite(product.id));
    }
  }, [product?.id]);

  // Unified real-time reviews subscription (matches Catalog card & modal 100%)
  useEffect(() => {
    if (!product?.id) return;
    const unsub = subscribeToProductReviews(product.id, product.name, (list, summary) => {
      setReviews(list);
      setRatingSummary(summary);
    });
    return () => unsub();
  }, [product?.id, product?.name]);

  useEffect(() => {
    if (!product?.id) return;
    const syncFav = () => setIsFavorite(isProductFavorite(product.id));
    window.addEventListener('pati_favorites_updated', syncFav);
    return () => window.removeEventListener('pati_favorites_updated', syncFav);
  }, [product?.id]);

  const galleryImages = useMemo(() => {
    if (!product) return [];
    const list: string[] = [];
    if (product.image) list.push(product.image);
    if (product.imageUrl && !list.includes(product.imageUrl)) list.push(product.imageUrl);
    if (Array.isArray(product.images)) {
      product.images.forEach((img) => {
        if (img && !list.includes(img)) list.push(img);
      });
    }
    return list;
  }, [product]);

  const alsoBought = useMemo(() => {
    if (!product) return [];
    return getAlsoBoughtProducts([product], allProducts, store, 4);
  }, [product, allProducts, store]);

  const relatedProducts = useMemo(() => {
    if (!product) return [];
    return getRelatedProducts(product, allProducts, 4);
  }, [product, allProducts]);

  const recentlyViewed = useMemo(() => {
    if (!store?.id || !product?.id) return [];
    return getRecentlyViewedProducts(store.id, allProducts, product.id, 6);
  }, [store?.id, allProducts, product?.id]);

  if (loading || (store && !isStorePubliclyVisible(store) && authLoading)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background gap-4">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
        <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Cargando ficha del producto...</p>
      </div>
    );
  }

  if (!product || !store) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background px-6 text-center gap-4">
        <Package className="h-16 w-16 text-muted-foreground/40" />
        <h1 className="text-2xl font-black uppercase">Producto no encontrado</h1>
        <p className="text-sm text-muted-foreground max-w-md">
          Este producto pudo haber sido retirado o el enlace no es válido.
        </p>
        <Button onClick={() => navigate(-1)} className="rounded-2xl font-black">
          <ArrowLeft className="h-4 w-4 mr-2" /> Volver al catálogo
        </Button>
      </div>
    );
  }

  const isStoreOwner = Boolean(
    isAdmin ||
    isPlatformOwner ||
    (user && !(user as any).isAnonymous && Boolean(user.uid) && Boolean(store.ownerId) && user.uid === store.ownerId)
  );
  const storeLaunchState = getStoreLaunchState(store);

  if (!isStorePubliclyVisible(store) && !isStoreOwner) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background px-6 text-center gap-4">
        <div className="p-6 rounded-3xl bg-amber-500/10 border border-amber-500/30 max-w-md space-y-3">
          <Lock className="h-12 w-12 text-amber-500 mx-auto" />
          <h1 className="text-xl sm:text-2xl font-black uppercase text-foreground">
            {storeLaunchState === 'draft'
              ? 'Tienda en Preparación'
              : storeLaunchState === 'paused'
              ? 'Tienda Pausada Temporalmente'
              : 'Catálogo No Disponible'}
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {storeLaunchState === 'draft'
              ? `${store.name} aún está preparando su catálogo y configuraciones antes de salir oficialmente al mercado.`
              : `${store.name} no está aceptando visitas públicas en este momento.`}
          </p>
        </div>
        <Button onClick={() => navigate('/')} className="rounded-2xl font-black">
          <ArrowLeft className="h-4 w-4 mr-2" /> Volver a la Plaza Central
        </Button>
      </div>
    );
  }

  const effectiveSlug = store.slug || store.id;
  const catalogPath = `/store/${effectiveSlug}`;
  const settings = store.settings;
  const lowStockLimit = settings?.lowStockThreshold ?? 5;

  const selectedPacking = selectedOptionId === 'base' ? null : product.packagingOptions?.find((o) => o.id === selectedOptionId);
  const packagingUnits = selectedPacking ? getUnitsPerPackaging(selectedPacking, product.packagingOptions) : 1;
  const reachableOptions = product.packagingOptions?.filter((opt) => getUnitsPerPackaging(opt, product.packagingOptions) <= product.stock) || [];
  const effectiveWholesaleTiers = getEffectiveWholesaleTiersForPackaging(product, selectedPacking, product.packagingOptions);

  const activePromo = getProductActivePromotion(product, promotions);
  const promoCalc = calculateProductPriceWithPromo(product, activePromo, quantity, settings);
  const wholesaleCalc = calculateWholesaleUnitPrice(
    product,
    selectedPacking,
    quantity,
    promoCalc.hasPromo ? promoCalc.discountedPrice : undefined,
    product.packagingOptions
  );

  const regularBasePrice = product.ceilingPrice && product.ceilingPrice > product.price ? product.ceilingPrice : product.price;
  const originalTotalPrice = roundToExactCurrency(regularBasePrice * packagingUnits * quantity);
  const isDiscounted = wholesaleCalc.totalPrice < originalTotalPrice || wholesaleCalc.totalSavings > 0;
  const activeImgRaw = galleryImages[activeImageIndex] || galleryImages[0];
  const displayImg = isDataSaverEnabled ? getOptimizedImageUrl(activeImgRaw, product.id) : activeImgRaw;

  const handleAddToCart = () => {
    addToCart(
      product,
      selectedPacking ? ({ ...selectedPacking, quantity: packagingUnits } as any) : undefined,
      quantity,
      promoCalc.hasPromo
        ? {
            discountedPrice: wholesaleCalc.unitPrice,
            badgeLabel: promoCalc.badgeLabel,
            promoType: promoCalc.promoType,
            isTwoForOne: promoCalc.isTwoForOne,
            isThreeForTwo: promoCalc.isThreeForTwo
          }
        : undefined
    );
    const unitName = selectedPacking ? cleanPackagingName(selectedPacking.name) : 'unidades';
    toast.success(`¡Agregamos ${quantity} ${unitName} de ${product.name} al carrito!`);
  };

  const handleShare = async (channel?: 'whatsapp' | 'facebook' | 'copy') => {
    const shareUrl = window.location.href;
    const shareText = `Mira ${product.name} a $${wholesaleCalc.unitPrice.toLocaleString()} ${product.currency} en ${store.name} • PaTí`;
    if (channel === 'whatsapp') {
      window.open(`https://wa.me/?text=${encodeURIComponent(`${shareText}\n${shareUrl}`)}`, '_blank', 'noopener,noreferrer');
      return;
    }
    if (channel === 'facebook') {
      window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`, '_blank', 'noopener,noreferrer');
      return;
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success('Enlace del producto copiado al portapapeles');
    } catch {
      toast.info('Copia la dirección de tu navegador para compartir');
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reviewRating < 1 || reviewRating > 5) {
      toast.error('Por favor selecciona de 1 a 5 estrellas');
      return;
    }
    if (!reviewComment.trim()) {
      toast.error('Escribe tu comentario sobre el producto');
      return;
    }
    setSubmittingReview(true);
    try {
      await addProductReview({
        productId: product.id,
        storeId: store.id,
        userId: user?.uid || `guest-${Date.now()}`,
        userName: reviewName.trim() || 'Cliente PaTí',
        userEmail: user?.email || '',
        rating: reviewRating,
        comment: reviewComment.trim()
      });
      setReviewComment('');
      setReviewName('');
      setReviewRating(0);
      toast.success('¡Gracias! Tu reseña ya está visible.');
    } catch {
      toast.error('No pudimos guardar la reseña en este momento.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const siteOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const productSchema: Record<string, any> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.description,
    image: galleryImages.map((img) => (img.startsWith('/') && siteOrigin ? `${siteOrigin}${img}` : img)),
    sku: product.sku || product.id,
    category: product.category,
    brand: {
      '@type': 'Brand',
      name: product.brand || store.name
    },
    offers: {
      '@type': 'Offer',
      url: `${siteOrigin}/store/${encodeURIComponent(effectiveSlug)}/product/${encodeURIComponent(product.id)}`,
      priceCurrency: product.currency || 'CUP',
      price: wholesaleCalc.unitPrice,
      availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      inventoryLevel: {
        '@type': 'QuantitativeValue',
        value: Math.max(0, Number(product.stock) || 0)
      },
      seller: {
        '@type': 'Store',
        name: store.name,
        url: `${siteOrigin}/pati/${encodeURIComponent(effectiveSlug)}`
      }
    }
  };
  if (ratingSummary.count > 0) {
    productSchema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: ratingSummary.average,
      reviewCount: ratingSummary.count
    };
  }

  return (
    <ResponsiveLayoutWrapper
      header={
        <>
          <SEO
            title={`${product.name} | ${store.name} • PaTí`}
            description={product.description || `Compra ${product.name} en ${store.name}.`}
            image={galleryImages[0]}
            type="product"
            schemaData={productSchema}
            alternateLinks={siteOrigin ? [
              {
                type: 'text/markdown',
                href: `${siteOrigin}/store/${encodeURIComponent(effectiveSlug)}/product/${encodeURIComponent(product.id)}?format=markdown`,
                title: `${product.name} — Ficha Markdown para IA`
              },
              {
                type: 'application/json',
                href: `${siteOrigin}/store/${encodeURIComponent(effectiveSlug)}/product/${encodeURIComponent(product.id)}?format=json`,
                title: `${product.name} — Ficha JSON para Agentes`
              }
            ] : undefined}
          />
          <div className="w-full max-w-7xl mx-auto flex h-16 sm:h-20 items-center justify-between gap-2 sm:gap-3 px-3 sm:px-6">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <Link
                to={catalogPath}
                className="h-9 sm:h-10 px-2.5 sm:px-3 rounded-2xl bg-muted/70 hover:bg-muted border border-border/70 inline-flex items-center gap-1.5 text-xs font-bold min-w-0 max-w-full"
              >
                <ArrowLeft className="h-4 w-4 text-primary shrink-0" />
                <span className="truncate">Volver a {store.name}</span>
              </Link>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <ThemeToggle />
              <UserProfileDialog />
            </div>
          </div>
        </>
      }
      bottomDock={
        <div className="w-full max-w-lg mx-auto flex items-center justify-center gap-2 pointer-events-none">
          <div className="flex items-center gap-2 p-2 rounded-full bg-background/90 backdrop-blur-xl border border-border shadow-2xl pointer-events-auto">
            <FloatingQuickContact store={store} docked />
          </div>
        </div>
      }
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-6 sm:py-10 space-y-12">
        {!isStorePubliclyVisible(store) && isStoreOwner && (
          <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-600 shrink-0" />
              Vista Previa Privada ({storeLaunchState === 'draft' ? 'Tienda en Preparación' : 'Pausada'}) — Solo tú puedes ver esta ficha ahora.
            </span>
            <Link
              to={`/Dashboard?manageStoreId=${encodeURIComponent(store.id)}`}
              className="font-black text-primary hover:underline"
            >
              Ir al Panel para Lanzar →
            </Link>
          </div>
        )}
        {/* Breadcrumbs */}
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-muted-foreground pr-16 sm:pr-0">
          <Link to="/plaza" className="hover:text-primary transition-colors">Plaza Central</Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <Link to={catalogPath} className="hover:text-primary transition-colors">{store.name}</Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="text-foreground font-black truncate max-w-[260px]">{product.name}</span>
        </nav>

        {/* Main Product Section */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* Gallery Column */}
          <div className="lg:col-span-6 space-y-4">
            <div
              onClick={() => setIsZoomOpen(true)}
              className="aspect-square rounded-[2.5rem] overflow-hidden bg-muted border border-border/80 relative group cursor-zoom-in shadow-xl"
            >
              <OptimizedImage
                src={displayImg}
                alt={product.name}
                fallbackSeed={product.id}
                width={900}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute top-4 left-4 flex flex-col gap-2">
                <Badge className="bg-slate-900/75 text-white font-black uppercase text-[10px] px-3 py-1 rounded-xl border-none">
                  {product.category}
                </Badge>
                {promoCalc.hasPromo && (
                  <Badge className="bg-amber-500 text-slate-950 font-black uppercase text-[10px] px-3 py-1 rounded-xl">
                    {promoCalc.badgeLabel}
                  </Badge>
                )}
              </div>
              <div className="absolute bottom-4 right-4 bg-slate-900/70 text-white px-3 py-1.5 rounded-xl text-[10px] font-bold flex items-center gap-1.5 backdrop-blur-md">
                <ZoomIn className="h-3.5 w-3.5" />
                <span>Ampliar foto</span>
              </div>
              {product.stock <= 0 && (
                <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center">
                  <Badge variant="destructive" className="text-sm font-black px-6 py-2 rounded-full uppercase">Agotado</Badge>
                </div>
              )}
            </div>

            {galleryImages.length > 1 && (
              <div className="flex items-center gap-3 overflow-x-auto pb-1">
                {galleryImages.map((img, idx) => (
                  <button
                    key={`${img}-${idx}`}
                    type="button"
                    onClick={() => setActiveImageIndex(idx)}
                    className={cn(
                      'w-20 h-20 rounded-2xl overflow-hidden border-2 transition-all shrink-0 bg-muted',
                      activeImageIndex === idx ? 'border-primary ring-2 ring-primary/30 scale-105' : 'border-border/60 opacity-70 hover:opacity-100'
                    )}
                  >
                    <OptimizedImage src={img} alt={`${product.name} vista ${idx + 1}`} fallbackSeed={product.id} width={200} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Product Info & Purchase Column */}
          <div className="lg:col-span-6 space-y-6">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {product.brand && (
                    <Badge variant="outline" className="font-black text-[10px] uppercase tracking-wider px-2.5 py-0.5">
                      Marca: {product.brand}
                    </Badge>
                  )}
                  {product.weightContent && (
                    <Badge variant="secondary" className="font-bold text-[10px] px-2.5 py-0.5">
                      Contenido: {product.weightContent}
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant={isFavorite ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => {
                      const res = toggleFavoriteProduct(product, effectiveSlug);
                      setIsFavorite(res.added);
                      toast.success(res.added ? 'Guardado en Favoritos' : 'Quitado de Favoritos');
                    }}
                    className={cn('rounded-xl gap-1.5 text-xs font-bold', isFavorite && 'bg-rose-500 hover:bg-rose-600 text-white border-rose-500')}
                  >
                    <Heart className={cn('h-3.5 w-3.5', isFavorite && 'fill-current')} />
                    <span>{isFavorite ? 'En Favoritos' : 'Favorito'}</span>
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => handleShare('whatsapp')} className="rounded-xl gap-1 text-xs font-bold text-emerald-600">
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">WhatsApp</span>
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => handleShare('facebook')} className="rounded-xl gap-1 text-xs font-bold text-blue-600">
                    <Share2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">FB</span>
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => handleShare('copy')} className="rounded-xl text-xs font-bold">
                    Copiar Link
                  </Button>
                </div>
              </div>

              <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-foreground leading-tight break-words [overflow-wrap:anywhere]">
                {product.name}
              </h1>

              {/* Unified Star Rating */}
              <div className="flex items-center gap-3 flex-wrap">
                <a href="#product-reviews" className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 font-black text-xs hover:bg-amber-500/25 transition-colors">
                  <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                  <span>{ratingSummary.count > 0 ? `${ratingSummary.average.toFixed(1)} • ${ratingSummary.count} reseñas` : 'Sin reseñas aún (Sé el primero)'}</span>
                </a>
                {product.stock > 0 && product.stock <= lowStockLimit ? (
                  <Badge className="bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-500/40 font-black text-[10px] uppercase">
                    ⚡ ¡Últimas {product.stock} unidades disponibles!
                  </Badge>
                ) : product.stock > lowStockLimit ? (
                  <span className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4" /> {product.stock} unidades en stock
                  </span>
                ) : (
                  <Badge variant="destructive" className="font-black text-[10px] uppercase">Agotado temporalmente</Badge>
                )}
              </div>

              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed pt-1">
                {product.description}
              </p>
            </div>

            {/* Pricing & Packaging Box */}
            <Card className="p-6 rounded-3xl border-2 border-border bg-card shadow-sm space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
                <div>
                  {isDiscounted && (
                    <div className="text-sm text-muted-foreground line-through font-bold">
                      ${originalTotalPrice.toLocaleString()} {product.currency}
                    </div>
                  )}
                  <div className="flex items-baseline gap-2">
                    <span className="text-4xl font-black text-primary">
                      ${wholesaleCalc.totalPrice.toLocaleString()}
                    </span>
                    <span className="text-sm font-black uppercase text-primary">{product.currency}</span>
                  </div>
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    <span className="text-xs font-black text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded-lg">
                      ${wholesaleCalc.unitPrice.toLocaleString()} {product.currency} p/u
                    </span>
                    {wholesaleCalc.unitPrice < regularBasePrice && (
                      <span className="text-xs text-muted-foreground line-through font-bold">
                        ${regularBasePrice.toLocaleString()} {product.currency} p/u
                      </span>
                    )}
                    {wholesaleCalc.totalSavings > 0 && (
                      <span className="text-xs font-black text-emerald-600 dark:text-emerald-400">
                        Ahorras ${wholesaleCalc.totalSavings.toLocaleString()} {product.currency}
                      </span>
                    )}
                  </div>
                </div>

                {/* Quantity Controls */}
                <div className="flex items-center bg-muted rounded-2xl p-1 gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 rounded-xl"
                    onClick={() => {
                      setQtyDraft(null);
                      setQuantity((q) => Math.max(1, q - 1));
                    }}
                  >
                    <ChevronDown className="h-4 w-4" />
                  </Button>
                  <input
                    type="number"
                    min={1}
                    value={qtyDraft !== null ? qtyDraft : quantity}
                    onFocus={() => setQtyDraft(String(quantity))}
                    onChange={(e) => {
                      let raw = e.target.value;
                      if (/^0+[1-9]/.test(raw)) {
                        raw = raw.replace(/^0+/, '');
                        e.target.value = raw;
                      }
                      setQtyDraft(raw);
                      if (raw === '') return;
                      const parsed = parseInt(raw, 10);
                      if (!isNaN(parsed) && parsed >= 1) {
                        const maxPacks = Math.max(1, Math.floor((product.stock || 1) / packagingUnits));
                        setQuantity(Math.min(parsed, maxPacks));
                      }
                    }}
                    onBlur={() => {
                      const parsed = parseInt(qtyDraft ?? '', 10);
                      const maxPacks = Math.max(1, Math.floor((product.stock || 1) / packagingUnits));
                      if (!isNaN(parsed) && parsed >= 1) {
                        setQuantity(Math.min(parsed, maxPacks));
                      } else {
                        setQuantity(1);
                      }
                      setQtyDraft(null);
                    }}
                    className="w-14 text-center font-black text-sm bg-transparent border-none outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 rounded-xl"
                    onClick={() => {
                      setQtyDraft(null);
                      const maxPacks = Math.max(1, Math.floor((product.stock || 1) / packagingUnits));
                      setQuantity((q) => Math.min(maxPacks, q + 1));
                    }}
                  >
                    <ChevronUp className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {/* Packaging Selector */}
              <div className="space-y-2">
                <p className="text-[11px] font-black uppercase tracking-wider text-muted-foreground">
                  Presentación / Empaque:
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant={selectedOptionId === 'base' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => {
                      setSelectedOptionId('base');
                      setQuantity(1);
                      setQtyDraft(null);
                    }}
                    className="rounded-xl font-black text-xs"
                  >
                    Unidad Individual
                  </Button>
                  {reachableOptions.map((opt) => (
                    <Button
                      key={opt.id}
                      type="button"
                      variant={selectedOptionId === opt.id ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => {
                        setSelectedOptionId(opt.id);
                        setQuantity(1);
                        setQtyDraft(null);
                      }}
                      className="rounded-xl font-black text-xs"
                    >
                      {cleanPackagingName(opt.name)} ({getUnitsPerPackaging(opt, product.packagingOptions)} u.)
                    </Button>
                  ))}
                </div>
              </div>

              {/* Wholesale Tiers */}
              {effectiveWholesaleTiers.length > 0 && (
                <div className="bg-muted/40 rounded-2xl p-4 border border-border space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
                      <TrendingDown className="h-3.5 w-3.5 text-emerald-600" />
                      Escalas de Mayoreo ({selectedPacking ? cleanPackagingName(selectedPacking.name) : 'Unidad'})
                    </p>
                    {wholesaleCalc && wholesaleCalc.totalSavings > 0 && (
                      <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[10px] font-black px-2 py-0.5">
                        Ahorras ${wholesaleCalc.totalSavings.toLocaleString()} {product.currency} en {wholesaleCalc.totalUnits.toLocaleString()} u.
                      </Badge>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {effectiveWholesaleTiers.map((tier, idx) => {
                      const packLabel = selectedPacking ? cleanPackagingName(selectedPacking.name) : 'Unid.';
                      const isActive = quantity >= tier.minPackages;
                      const savingsSummary = calculateWholesaleSavingsSummary(
                        product.price,
                        tier.pricePerUnit,
                        tier.equivalentUnits
                      );
                      return (
                        <button
                          key={`${tier.id}-${idx}`}
                          type="button"
                          onClick={() => setQuantity(tier.minPackages)}
                          className={cn(
                            'p-3 rounded-xl border text-left flex items-center justify-between gap-2 transition-all',
                            isActive ? 'bg-primary/10 border-primary shadow-xs' : 'bg-background border-border hover:border-primary/40'
                          )}
                        >
                          <div>
                            <div className="text-xs font-black">
                              {tier.minPackages}+ {packLabel}{' '}
                              {tier.equivalentUnits > tier.minPackages && (
                                <span className="text-[10px] font-semibold text-muted-foreground">
                                  ({tier.equivalentUnits.toLocaleString()} u.)
                                </span>
                              )}
                            </div>
                            {selectedPacking && (
                              <div className="text-[10px] text-muted-foreground">
                                ${tier.pricePerPackage.toLocaleString()} {product.currency} / {packLabel.toLowerCase()}
                              </div>
                            )}
                          </div>
                          <div className="text-right">
                            <div className="text-sm font-black text-foreground">${tier.pricePerUnit.toLocaleString()} c/u</div>
                            {savingsSummary.totalSavings > 0 && (
                              <div className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                -${savingsSummary.unitDiscount.toLocaleString()} p/u · Ahorras ${savingsSummary.totalSavings.toLocaleString()}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <Button
                type="button"
                size="lg"
                onClick={handleAddToCart}
                disabled={product.stock <= 0}
                className="w-full h-14 rounded-2xl font-black uppercase tracking-wider text-sm shadow-lg shadow-primary/25"
              >
                {product.stock > 0 ? 'Agregar al Carrito' : 'Sin Existencias'}
              </Button>

              <p className="text-[11px] text-muted-foreground text-center font-medium">
                Precio oficial en <strong>{product.currency}</strong>. Si deseas pagar en otra moneda o vía Zelle/Transfermóvil, podrás elegir tu moneda de pago al finalizar en el Carrito.
              </p>
            </Card>

            {/* Technical Specs, Ingredients & Freshness */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {product.sku && (
                <div className="p-3.5 rounded-2xl bg-card border border-border">
                  <span className="text-[10px] font-black uppercase text-muted-foreground block">Código / SKU</span>
                  <span className="text-xs font-bold text-foreground">{product.sku}</span>
                </div>
              )}
              {product.expiryDate && (
                <div className="p-3.5 rounded-2xl bg-card border border-border">
                  <span className="text-[10px] font-black uppercase text-muted-foreground flex items-center gap-1">
                    <Calendar className="h-3 w-3 text-amber-500" /> Fecha de Vencimiento
                  </span>
                  <span className="text-xs font-bold text-foreground">{product.expiryDate}</span>
                </div>
              )}
              {product.ingredients && (
                <div className="sm:col-span-2 p-4 rounded-2xl bg-card border border-border space-y-1">
                  <span className="text-[10px] font-black uppercase text-muted-foreground block">Ingredientes y Composición</span>
                  <p className="text-xs text-foreground/90 leading-relaxed">{product.ingredients}</p>
                </div>
              )}
              {product.nutritionInfo && (
                <div className="sm:col-span-2 p-4 rounded-2xl bg-card border border-border space-y-1">
                  <span className="text-[10px] font-black uppercase text-muted-foreground block">Información Nutricional / Conservación</span>
                  <p className="text-xs text-foreground/90 leading-relaxed">{product.nutritionInfo}</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Cross-sell: Also Bought */}
        {alsoBought.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-500" />
              <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight">
                Los que llevan esto también llevan...
              </h2>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {alsoBought.map((item) => (
                <Card key={item.id} className="p-3 rounded-3xl border border-border flex flex-col gap-2.5 bg-card hover:shadow-lg transition-all">
                  <Link to={`/store/${effectiveSlug}/product/${item.id}`} className="aspect-square rounded-2xl overflow-hidden bg-muted block">
                    <OptimizedImage
                      src={item.image || item.imageUrl || ''}
                      alt={item.name}
                      fallbackSeed={item.id}
                      width={320}
                      className="w-full h-full object-cover"
                    />
                  </Link>
                  <Link to={`/store/${effectiveSlug}/product/${item.id}`} className="font-black text-xs sm:text-sm line-clamp-2 hover:text-primary">
                    {item.name}
                  </Link>
                  <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                    <span className="font-black text-sm text-primary">${item.price.toLocaleString()} {item.currency}</span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        addToCart(item, undefined, 1);
                        toast.success(`+${item.name} añadido al carrito`);
                      }}
                      className="rounded-xl text-[10px] font-black h-8 px-2.5"
                    >
                      + Agregar
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          </section>
        )}

        {/* Related Products */}
        {relatedProducts.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight">Productos relacionados</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {relatedProducts.map((rel) => (
                <Link
                  key={rel.id}
                  to={`/store/${effectiveSlug}/product/${rel.id}`}
                  className="p-3 rounded-3xl border border-border bg-card hover:border-primary/40 hover:shadow-md transition-all flex flex-col gap-2"
                >
                  <div className="aspect-square rounded-2xl overflow-hidden bg-muted">
                    <OptimizedImage
                      src={rel.image || rel.imageUrl || ''}
                      alt={rel.name}
                      fallbackSeed={rel.id}
                      width={320}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <p className="font-black text-xs sm:text-sm line-clamp-2">{rel.name}</p>
                  <p className="font-black text-sm text-primary mt-auto">${rel.price.toLocaleString()} {rel.currency}</p>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Recently Viewed */}
        {recentlyViewed.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-primary" />
              <h2 className="text-lg sm:text-xl font-black uppercase tracking-tight">Vistos recientemente</h2>
            </div>
            <div className="flex gap-4 overflow-x-auto pb-2 no-scrollbar">
              {recentlyViewed.map((rv) => (
                <Link
                  key={rv.id}
                  to={`/store/${effectiveSlug}/product/${rv.id}`}
                  className="min-w-[170px] max-w-[170px] p-3 rounded-2xl border border-border bg-card hover:border-primary/40 shrink-0 flex flex-col gap-2"
                >
                  <div className="aspect-square rounded-xl overflow-hidden bg-muted">
                    <OptimizedImage src={rv.image || ''} alt={rv.name} fallbackSeed={rv.id} width={220} className="w-full h-full object-cover" />
                  </div>
                  <p className="font-black text-xs line-clamp-2">{rv.name}</p>
                  <p className="font-black text-xs text-primary mt-auto">${rv.price.toLocaleString()} {rv.currency}</p>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Unified Product Reviews Section */}
        {(() => {
          const isDemoOrTrial = isDemoOrTrialStore(store.id) || isDemoOrTrialStore(store.slug) || Boolean(store.isTrial);
          return (
        <section id="product-reviews" className="scroll-mt-24 pt-6 border-t border-border grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 space-y-4">
            <h2 className="text-2xl font-black uppercase tracking-tight">Reseñas de Clientes</h2>
            {isDemoOrTrial && (
              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                <strong>Modo Demo:</strong> sin opiniones inventadas ni sellos de compra verificada. En una <strong>Tienda REAL</strong>, solo los clientes con entregas completadas muestran el sello «Compra Verificada».
              </div>
            )}
            <div className="p-5 rounded-3xl bg-card border border-border flex items-center gap-4">
              <div className="text-4xl font-black text-amber-500">{ratingSummary.count > 0 ? ratingSummary.average.toFixed(1) : '—'}</div>
              <div>
                <div className="flex items-center gap-1 text-amber-500">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star key={s} className={cn('h-4 w-4', s <= Math.round(ratingSummary.average) ? 'fill-amber-500 text-amber-500' : 'text-muted-foreground/30')} />
                  ))}
                </div>
                <p className="text-xs font-bold text-muted-foreground mt-1">
                  {ratingSummary.count > 0
                    ? `Basado en ${ratingSummary.count} ${
                        isDemoOrTrial
                          ? ratingSummary.count === 1 ? 'opinión de prueba' : 'opiniones de prueba'
                          : ratingSummary.count === 1 ? 'opinión' : 'opiniones'
                      }`
                    : isDemoOrTrial
                      ? 'Sin opiniones todavía — prueba dejar un comentario'
                      : 'Sin opiniones registradas aún'}
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmitReview} className="p-5 rounded-3xl bg-card border border-border space-y-3">
              <h3 className="text-sm font-black uppercase">Deja tu valoración</h3>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setReviewRating(star)}
                    className="p-1 transition-transform hover:scale-110"
                  >
                    <Star className={cn('h-5 w-5', star <= reviewRating ? 'fill-amber-500 text-amber-500' : 'text-muted-foreground/30')} />
                  </button>
                ))}
              </div>
              <Input
                value={reviewName}
                onChange={(e) => setReviewName(e.target.value)}
                placeholder="Tu nombre (ej. Carlos M.)"
                className="rounded-xl text-xs"
              />
              <Textarea
                rows={3}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="¿Qué te pareció la calidad, frescura o precio?"
                className="rounded-xl text-xs"
              />
              <Button type="submit" disabled={submittingReview} className="w-full rounded-xl font-black text-xs gap-1.5">
                <Send className="h-3.5 w-3.5" />
                <span>{submittingReview ? 'Publicando...' : 'Publicar Reseña'}</span>
              </Button>
            </form>
          </div>

          <div className="lg:col-span-7 space-y-3">
            {reviews.length === 0 ? (
              <div className="p-8 rounded-3xl border border-dashed border-border text-center text-sm text-muted-foreground">
                Aún no hay reseñas para este producto. ¡Comparte tu experiencia primero!
              </div>
            ) : (
              reviews.map((rev) => (
                <div key={rev.id} className="p-4 rounded-2xl bg-card border border-border space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-black text-sm">{rev.userName}</span>
                      {!isDemoOrTrial && rev.verifiedPurchase && (
                        <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-[9px] font-black">
                          Compra Verificada
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5 text-amber-500">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star key={s} className={cn('h-3.5 w-3.5', s <= rev.rating ? 'fill-amber-500 text-amber-500' : 'text-muted-foreground/20')} />
                      ))}
                    </div>
                  </div>
                  <p className="text-xs sm:text-sm text-foreground/90 leading-relaxed">{rev.comment}</p>
                  {rev.storeResponse && (
                    <div className="p-3 rounded-xl bg-primary/5 border border-primary/20 text-xs space-y-0.5">
                      <span className="text-[10px] font-black uppercase text-primary flex items-center gap-1">
                        <StoreIcon className="h-3 w-3" /> Respuesta de {store.name}
                      </span>
                      <p className="italic text-muted-foreground">"{rev.storeResponse.comment}"</p>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
          );
        })()}
      </div>

      {/* Lightbox Modal */}
      {isZoomOpen && (
        <div
          onClick={() => setIsZoomOpen(false)}
          className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setIsZoomOpen(false)}
            className="absolute top-5 right-5 h-10 w-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
            aria-label="Cerrar imagen"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={activeImgRaw}
            alt={product.name}
            className="max-h-[88vh] max-w-[92vw] object-contain rounded-2xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </ResponsiveLayoutWrapper>
  );
}
