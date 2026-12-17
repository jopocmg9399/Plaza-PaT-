import { Review } from '../types';

/**
 * Los productos demo comienzan sin reseñas inventadas ni sellos de compra verificada.
 */
export const SEEDED_PRODUCT_REVIEWS: Record<string, Review[]> = {};

export function getSeededReviewsForProduct(_productId: string, _productName?: string): Review[] {
  return [];
}
