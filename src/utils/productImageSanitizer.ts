import { Product } from '../types';

export function sanitizeProductImageUrl(url?: string | null): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';

  // Eliminar URLs aleatorias de picsum.photos para evitar fotos erróneas (barcos, paisajes, etc.)
  if (trimmed.includes('picsum.photos')) {
    return '';
  }

  // Corregir URLs heredadas rotas o equivocadas del catálogo demo
  if (
    trimmed.includes('photo-1583947215259-38e31be8751f') ||
    trimmed.includes('photo-1585829365295-ab7cd400c167')
  ) {
    return '/detergente_multiuso.jpg';
  }
  if (
    trimmed.includes('photo-1607006314644-88cb2066d120') ||
    trimmed.includes('photo-1607006482602-763321528659')
  ) {
    return '/jabon_bano.jpg';
  }
  if (trimmed.includes('photo-1551462147-ff29053bfc14')) {
    return '/frijoles_negros.jpg';
  }

  return trimmed;
}

export function sanitizeLegacyProductImages<T extends Partial<Product>>(prod: T): T {
  if (!prod) return prod;
  const rawImg = prod.image !== undefined ? prod.image : prod.imageUrl;
  const rawImgUrl = prod.imageUrl !== undefined ? prod.imageUrl : prod.image;
  const nextImage = sanitizeProductImageUrl(rawImg);
  const nextImageUrl = sanitizeProductImageUrl(rawImgUrl);
  const nextImages = Array.isArray(prod.images)
    ? prod.images.map(sanitizeProductImageUrl).filter(Boolean)
    : prod.images;

  const imagesChanged =
    Array.isArray(prod.images) &&
    (nextImages?.length !== prod.images.length ||
      prod.images.some((u, idx) => sanitizeProductImageUrl(u) !== u));

  if (
    nextImage !== (prod.image || '') ||
    nextImageUrl !== (prod.imageUrl || '') ||
    imagesChanged
  ) {
    return {
      ...prod,
      image: nextImage,
      imageUrl: nextImageUrl,
      ...(Array.isArray(prod.images) ? { images: nextImages } : {})
    };
  }
  return prod;
}

export function sanitizeDemoProductData<T extends Partial<Product>>(prod: T): T {
  if (!prod) return prod;
  let cleaned = sanitizeLegacyProductImages(prod);

  // Eliminar etiquetas promocionales internas en Supermercado Central (tienda-demo-pati) y productos demo heredados
  const offerLabel = String(cleaned.specialOffer?.badgeLabel || '');
  const isSupermercadoCentral =
    cleaned.storeId === 'tienda-demo-pati' || cleaned.id === 'prod-demo-2';
  const hasInternalPromoLabel =
    /lento\s*movimiento|rotaci[oó]n|estrateg|oferta\s*destacada|precio\s*especial/i.test(
      offerLabel
    );
  const isLegacyInternalOffer =
    (isSupermercadoCentral &&
      (Boolean(cleaned.specialOffer) || Boolean(cleaned.isSlowMover))) ||
    (cleaned.specialOffer?.type === 'slow_moving' && hasInternalPromoLabel);

  if (isLegacyInternalOffer) {
    const { specialOffer: _removed, isSlowMover: _sm, ceilingPrice: _cp, ...rest } = cleaned as any;
    cleaned = {
      ...rest,
      isSlowMover: false
    } as T;
  }

  // Nunca mostrar calificaciones o conteos de reseñas inventados en la tienda demo oficial
  if (
    cleaned.storeId === 'tienda-prueba-bodega-vedado' ||
    cleaned.storeId === 'tienda-demo-pati'
  ) {
    const { rating: _rating, reviewCount: _reviewCount, ...withoutFakeRating } = cleaned as any;
    cleaned = withoutFakeRating as T;
  }

  return cleaned;
}
