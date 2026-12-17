import { Store } from '../types';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { doc, getDoc, setDoc, getDocs, collection } from 'firebase/firestore';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface LocationCacheItem {
  addressKey: string;
  lat: number;
  lng: number;
  formattedAddress?: string;
  source?: string;
  updatedAt: number;
}

const PROVINCE_COORDINATES: Record<string, LatLng> = {
  'La Habana': { lat: 23.1136, lng: -82.3666 },
  'Santiago de Cuba': { lat: 20.0208, lng: -75.8267 },
  'Camagüey': { lat: 21.3808, lng: -77.9169 },
  'Holguín': { lat: 20.8872, lng: -76.2631 },
  'Santa Clara': { lat: 22.4069, lng: -79.9647 },
  'Villa Clara': { lat: 22.4069, lng: -79.9647 },
  'Guantánamo': { lat: 20.1444, lng: -75.2092 },
  'Matanzas': { lat: 23.0411, lng: -81.5775 },
  'Cienfuegos': { lat: 22.1496, lng: -80.4466 },
  'Pinar del Río': { lat: 22.4175, lng: -83.6981 },
  'Sancti Spíritus': { lat: 21.9325, lng: -79.4428 },
  'Ciego de Ávila': { lat: 21.8400, lng: -78.7619 },
  'Las Tunas': { lat: 20.9599, lng: -76.9544 },
  'Granma': { lat: 20.3794, lng: -76.6433 },
  'Artemisa': { lat: 22.8136, lng: -82.7561 },
  'Mayabeque': { lat: 22.9614, lng: -82.1542 },
  'Isla de la Juventud': { lat: 21.8856, lng: -82.8056 },
};

// In-memory runtime cache layer for fast UI updates
const memoryCache = new Map<string, LocationCacheItem>();

/**
 * Normalizes an address query or store identifier into a clean document ID for Firestore
 */
export function normalizeAddressKey(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 100);
}

/**
 * Gets coordinates for a store based on its province or coordinates
 */
export function getStoreCoordinates(store: Store): LatLng {
  if (store.location?.coordinates?.lat && store.location?.coordinates?.lng) {
    return {
      lat: Number(store.location.coordinates.lat),
      lng: Number(store.location.coordinates.lng),
    };
  }
  const prov = store.location?.province || 'La Habana';
  return PROVINCE_COORDINATES[prov] || { lat: 23.1136, lng: -82.3666 };
}

/**
 * Retrieves cached location from Firestore persistent location_cache collection
 */
export async function getCachedLocationFromFirestore(addressKey: string): Promise<LocationCacheItem | null> {
  const cleanKey = normalizeAddressKey(addressKey);
  if (!cleanKey) return null;

  // 1. Check in-memory cache
  if (memoryCache.has(cleanKey)) {
    return memoryCache.get(cleanKey)!;
  }

  // 2. Check Firestore persistence
  if (typeof navigator === 'undefined' || navigator.onLine) {
    const docRef = doc(db, 'location_cache', cleanKey);
    try {
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const data = snap.data() as LocationCacheItem;
        memoryCache.set(cleanKey, data);
        return data;
      }
    } catch (error) {
      console.warn(`[LocationCache] Error fetching cached location for ${cleanKey}:`, error);
    }
  }

  return null;
}

/**
 * Persists location data to Firestore location_cache collection
 */
export async function saveLocationToFirestoreCache(
  addressKey: string,
  coords: LatLng,
  formattedAddress?: string,
  source = 'geocoded'
): Promise<LocationCacheItem> {
  const cleanKey = normalizeAddressKey(addressKey);
  const cacheItem: LocationCacheItem = {
    addressKey: cleanKey,
    lat: coords.lat,
    lng: coords.lng,
    formattedAddress: formattedAddress || '',
    source,
    updatedAt: Date.now(),
  };

  memoryCache.set(cleanKey, cacheItem);

  const docRef = doc(db, 'location_cache', cleanKey);
  try {
    await setDoc(docRef, cacheItem);
  } catch (error) {
    console.error(`[LocationCache] Failed writing location cache for ${cleanKey}:`, error);
    handleFirestoreError(error, OperationType.WRITE, `location_cache/${cleanKey}`);
  }

  return cacheItem;
}

/**
 * Bulk loads all cached store locations from Firestore at startup
 */
export async function loadAllCachedLocations(): Promise<Map<string, LocationCacheItem>> {
  try {
    const snap = await getDocs(collection(db, 'location_cache'));
    snap.forEach((docSnap: any) => {
      const data = docSnap.data() as LocationCacheItem;
      if (data && data.addressKey) {
        memoryCache.set(data.addressKey, data);
      }
    });
  } catch (error) {
    console.warn('[LocationCache] Error bulk loading location cache:', error);
  }
  return memoryCache;
}

/**
 * Resolves the store coordinates using the persistent Firestore cache
 */
export async function getStoreCoordinatesWithCache(store: Store): Promise<LatLng> {
  if (store.location?.coordinates?.lat && store.location?.coordinates?.lng) {
    return {
      lat: Number(store.location.coordinates.lat),
      lng: Number(store.location.coordinates.lng),
    };
  }

  const muni = store.location?.municipality || '';
  const prov = store.location?.province || '';
  const addressText = [muni, prov, 'Cuba'].filter(Boolean).join(', ');
  const cacheKey = normalizeAddressKey(`store_${store.id}_${addressText}`);

  const cached = await getCachedLocationFromFirestore(cacheKey);
  if (cached) {
    return { lat: cached.lat, lng: cached.lng };
  }

  const fallbackCoords = getStoreCoordinates(store);

  await saveLocationToFirestoreCache(
    cacheKey,
    fallbackCoords,
    addressText,
    'cuba_location_estimation'
  );

  return fallbackCoords;
}
