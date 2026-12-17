import { CustomerProfile, Product } from '../types';

const CUSTOMER_PROFILE_KEY = 'pati_customer_profile';
const CUSTOMER_FAVORITES_KEY = 'pati_customer_favorites';

export interface FavoriteProductEntry {
  productId: string;
  storeId: string;
  storeSlug?: string;
  name: string;
  price: number;
  currency: string;
  image?: string;
  addedAt: number;
}

export function getSavedCustomerProfile(): CustomerProfile {
  if (typeof window === 'undefined') {
    return { name: '', phone: '', address: '', updatedAt: 0 };
  }
  try {
    const raw = localStorage.getItem(CUSTOMER_PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        name: parsed.name || '',
        phone: parsed.phone || '',
        address: parsed.address || '',
        municipality: parsed.municipality || '',
        province: parsed.province || '',
        email: parsed.email || '',
        updatedAt: parsed.updatedAt || Date.now(),
      };
    }
  } catch {}
  return { name: '', phone: '', address: '', updatedAt: 0 };
}

export function saveCustomerProfile(profile: Partial<CustomerProfile>): CustomerProfile {
  const current = getSavedCustomerProfile();
  const next: CustomerProfile = {
    ...current,
    ...profile,
    updatedAt: Date.now(),
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(CUSTOMER_PROFILE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent('pati_customer_profile_updated', { detail: next }));
    } catch {}
  }
  return next;
}

export function getFavoriteProducts(): FavoriteProductEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOMER_FAVORITES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function isProductFavorite(productId: string): boolean {
  return getFavoriteProducts().some((f) => f.productId === productId);
}

export function toggleFavoriteProduct(product: Product, storeSlug?: string): { favorites: FavoriteProductEntry[]; added: boolean } {
  const current = getFavoriteProducts();
  const exists = current.some((f) => f.productId === product.id);
  let next: FavoriteProductEntry[];
  let added = false;

  if (exists) {
    next = current.filter((f) => f.productId !== product.id);
  } else {
    added = true;
    const entry: FavoriteProductEntry = {
      productId: product.id,
      storeId: product.storeId,
      storeSlug: storeSlug || product.storeId,
      name: product.name,
      price: product.price,
      currency: product.currency || 'CUP',
      image: product.image || product.imageUrl || '',
      addedAt: Date.now(),
    };
    next = [entry, ...current].slice(0, 60);
  }

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(CUSTOMER_FAVORITES_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent('pati_favorites_updated', { detail: next }));
    } catch {}
  }

  return { favorites: next, added };
}
