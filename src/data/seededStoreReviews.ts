import { StoreReview } from '../types';

/**
 * Las tiendas demo y nuevas comienzan limpias, sin reseñas ficticias ni sellos de compra verificada.
 */
export const SEEDED_STORE_REVIEWS: Record<string, StoreReview[]> = {};

export function getInitialStoreReviews(_storeId: string, _storeSlug?: string): StoreReview[] {
  return [];
}
