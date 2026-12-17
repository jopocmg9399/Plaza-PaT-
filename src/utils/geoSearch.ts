import { Store } from '../types';
import { normalizeSearchText } from '../lib/utils';
import { CUBAN_PROVINCES_MUNICIPALITIES } from '../data/cubanLocations';

export type GeographicZone = 'all' | 'occidente' | 'centro' | 'oriente' | 'nearby';

export const CUBAN_ZONES: Record<
  'occidente' | 'centro' | 'oriente',
  { name: string; provinces: string[]; description: string }
> = {
  occidente: {
    name: 'Zona Occidental',
    provinces: ['La Habana', 'Matanzas', 'Artemisa', 'Mayabeque', 'Pinar del Río', 'Isla de la Juventud'],
    description: 'La Habana, Matanzas, Artemisa, Mayabeque y Pinar del Río'
  },
  centro: {
    name: 'Zona Central',
    provinces: ['Villa Clara', 'Cienfuegos', 'Sancti Spíritus', 'Ciego de Ávila', 'Camagüey'],
    description: 'Villa Clara, Cienfuegos, Sancti Spíritus, Ciego de Ávila y Camagüey'
  },
  oriente: {
    name: 'Zona Oriental',
    provinces: ['Las Tunas', 'Holguín', 'Granma', 'Santiago de Cuba', 'Guantánamo'],
    description: 'Las Tunas, Holguín, Granma, Santiago de Cuba y Guantánamo'
  }
};

export const PROVINCE_CENTERS: Record<string, [number, number]> = {
  'La Habana': [23.1136, -82.3666],
  'Santiago de Cuba': [20.0208, -75.8267],
  'Camagüey': [21.3808, -77.9169],
  'Holguín': [20.8872, -76.2631],
  'Villa Clara': [22.4069, -79.9647],
  'Matanzas': [23.0411, -81.5775],
  'Cienfuegos': [22.1496, -80.4466],
  'Pinar del Río': [22.4175, -83.6981],
  'Sancti Spíritus': [21.9325, -79.4428],
  'Ciego de Ávila': [21.84, -78.7619],
  'Las Tunas': [20.9599, -76.9544],
  'Granma': [20.3794, -76.6433],
  'Artemisa': [22.8136, -82.7561],
  'Mayabeque': [22.9614, -82.1542],
  'Guantánamo': [20.1444, -75.2092],
  'Isla de la Juventud': [21.8856, -82.8056]
};

export const CUBA_MUNICIPALITY_COORDS: Record<string, [number, number]> = {
  // La Habana
  'plaza de la revolucion': [23.1256, -82.385],
  'vedado': [23.1388, -82.3842],
  'nuevo vedado': [23.1165, -82.3995],
  'playa': [23.095, -82.44],
  'miramar': [23.115, -82.428],
  'habana vieja': [23.136, -82.353],
  'centro habana': [23.138, -82.37],
  'diez de octubre': [23.09, -82.36],
  'cerro': [23.11, -82.38],
  'marianao': [23.08, -82.43],
  'la lisa': [23.06, -82.46],
  'boyeros': [23.01, -82.4],
  'arroyo naranjo': [23.04, -82.35],
  'habana del este': [23.16, -82.3],
  'guanabacoa': [23.11, -82.29],
  'san miguel del padron': [23.08, -82.32],
  'regla': [23.13, -82.33],
  'cotorro': [23.03, -82.25],

  // Artemisa & Mayabeque
  'artemisa': [22.8136, -82.7561],
  'bauta': [22.9825, -82.5489],
  'caimito': [22.9575, -82.5964],
  'san antonio de los banos': [22.8889, -82.4986],
  'guanajay': [22.9264, -82.6881],
  'guira de melena': [22.7981, -82.5047],
  'mariel': [22.9939, -82.7539],
  'san jose de las lajas': [22.9614, -82.1542],
  'bejucal': [22.9328, -82.3869],
  'guines': [22.8475, -82.0236],
  'jaruco': [23.0431, -82.0094],
  'santa cruz del norte': [23.155, -81.9264],

  // Matanzas & Pinar del Río
  'matanzas': [23.0411, -81.5775],
  'cardenas': [23.037, -81.205],
  'varadero': [23.1536, -81.2514],
  'colon': [22.72, -80.9],
  'jovellanos': [22.8108, -81.1978],
  'jaguey grande': [22.5294, -81.1325],
  'pinar del rio': [22.4175, -83.6981],
  'vinales': [22.6167, -83.7083],
  'consolacion del sur': [22.5036, -83.5147],

  // Centro (Villa Clara, Cienfuegos, Sancti Spíritus, Ciego de Ávila, Camagüey)
  'santa clara': [22.4069, -79.9647],
  'sagua la grande': [22.8067, -80.0756],
  'placetas': [22.315, -79.655],
  'remedios': [22.4925, -79.5456],
  'caibarien': [22.5186, -79.4678],
  'camajuani': [22.468, -79.724],
  'manicaragua': [22.15, -79.9767],
  'santo domingo': [22.5833, -80.2458],
  'cifuentes': [22.6208, -80.0658],
  'encrucijada': [22.6172, -79.8661],
  'quemado de guines': [22.79, -80.2558],
  'corralillo': [22.9825, -80.5828],
  'ranchuelo': [22.3361, -80.1133],
  'cienfuegos': [22.1496, -80.4466],
  'cumanayagua': [22.1528, -80.2011],
  'sancti spiritus': [21.9325, -79.4428],
  'trinidad': [21.8028, -79.9842],
  'cabaiguan': [22.0839, -79.4953],
  'ciego de avila': [21.84, -78.7619],
  'moron': [22.1092, -78.6275],
  'camaguey': [21.3808, -77.9169],
  'nuevitas': [21.5456, -77.2644],
  'florida': [21.527, -78.223],

  // Oriente
  'las tunas': [20.9599, -76.9544],
  'puerto padre': [21.1953, -76.6014],
  'holguin': [20.8872, -76.2631],
  'banes': [20.963, -75.711],
  'moa': [20.64, -74.918],
  'gibara': [21.107, -76.131],
  'bayamo': [20.3794, -76.6433],
  'manzanillo': [20.3433, -77.1167],
  'santiago de cuba': [20.0208, -75.8267],
  'palma soriano': [20.214, -75.993],
  'contramaestre': [20.3, -76.24],
  'guantanamo': [20.1444, -75.2092],
  'baracoa': [20.3444, -74.4958],
  'nueva gerona': [21.8856, -82.8056]
};

export function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function detectZoneFromCoords(lat: number, lng: number): 'occidente' | 'centro' | 'oriente' {
  if (lng < -81.0) return 'occidente';
  if (lng < -77.5) return 'centro';
  return 'oriente';
}

/**
 * Resolves valid Cuban coordinates for a store, falling back smoothly from
 * explicit GPS coordinates -> locality -> municipality -> province center.
 */
export function resolveStoreCoordinates(store?: Partial<Store> | null): { lat: number; lng: number } | null {
  if (!store) return null;
  const coords = store.location?.coordinates;
  if (
    coords &&
    typeof coords.lat === 'number' &&
    typeof coords.lng === 'number' &&
    coords.lat >= 19.5 &&
    coords.lat <= 23.9 &&
    coords.lng >= -85.5 &&
    coords.lng <= -74.0
  ) {
    return { lat: coords.lat, lng: coords.lng };
  }

  const localityNorm = normalizeSearchText(store.location?.locality || '');
  const muniNorm = normalizeSearchText(store.location?.municipality || '');
  const provNorm = normalizeSearchText(store.location?.province || '');

  // Handle San Luis ambiguity between Pinar del Río and Santiago de Cuba
  if (muniNorm.includes('san luis')) {
    return provNorm.includes('santiago')
      ? { lat: 20.1878, lng: -75.8486 }
      : { lat: 22.2831, lng: -83.7678 };
  }

  if (localityNorm) {
    for (const [key, pair] of Object.entries(CUBA_MUNICIPALITY_COORDS)) {
      if (localityNorm === key || localityNorm.includes(key)) {
        return { lat: pair[0], lng: pair[1] };
      }
    }
  }

  if (muniNorm) {
    for (const [key, pair] of Object.entries(CUBA_MUNICIPALITY_COORDS)) {
      if (muniNorm === key || muniNorm.includes(key) || key.includes(muniNorm)) {
        return { lat: pair[0], lng: pair[1] };
      }
    }
  }

  if (provNorm) {
    for (const [provName, pair] of Object.entries(PROVINCE_CENTERS)) {
      const nProv = normalizeSearchText(provName);
      if (provNorm === nProv || provNorm.includes(nProv)) {
        return { lat: pair[0], lng: pair[1] };
      }
    }
  }

  return null;
}

export function getStoreDistanceKm(
  store?: Partial<Store> | null,
  userCoords?: { lat: number; lng: number } | null
): number | null {
  if (!store || !userCoords) return null;
  const resolved = resolveStoreCoordinates(store);
  if (!resolved) return null;
  return calculateDistanceKm(userCoords.lat, userCoords.lng, resolved.lat, resolved.lng);
}

/**
 * Checks whether a store belongs to the selected zone, province and municipality
 * using accent- and case-insensitive normalization.
 */
export function matchesStoreGeoFilter(
  store: Partial<Store> | null | undefined,
  filters: {
    province?: string;
    municipality?: string;
    zone?: GeographicZone;
  }
): boolean {
  if (!store) return false;

  const storeProv = normalizeSearchText(store.location?.province || '');
  const storeMuni = normalizeSearchText(store.location?.municipality || '');
  const storeLocality = normalizeSearchText(store.location?.locality || '');

  // 1. Zone filter
  if (filters.zone && filters.zone !== 'all' && filters.zone !== 'nearby') {
    const allowedProvs = (CUBAN_ZONES[filters.zone]?.provinces || []).map((p) => normalizeSearchText(p));
    if (!storeProv || !allowedProvs.includes(storeProv)) {
      return false;
    }
  }

  // 2. Province filter
  const filterProv = normalizeSearchText(filters.province || '');
  if (filterProv && filterProv !== 'todas' && filterProv !== 'all') {
    if (storeProv !== filterProv) {
      return false;
    }
  }

  // 3. Municipality filter (matches municipality or direct locality name)
  const filterMuni = normalizeSearchText(filters.municipality || '');
  if (filterMuni && filterMuni !== 'todos' && filterMuni !== 'todas' && filterMuni !== 'all') {
    const directMuniMatch = storeMuni === filterMuni;
    const localityMatch = Boolean(storeLocality && storeLocality === filterMuni);
    if (!directMuniMatch && !localityMatch) {
      return false;
    }
  }

  return true;
}

/**
 * Returns whether a store explicitly covers delivery to a given municipality.
 */
export function storeCoversDeliveryMunicipality(
  store: Partial<Store> | null | undefined,
  municipality: string
): boolean {
  const normTarget = normalizeSearchText(municipality);
  if (!store || !normTarget || normTarget === 'todos' || normTarget === 'todas') return false;

  const placesText = normalizeSearchText(store.settings?.homeDeliveryPlaces || '');
  if (placesText && placesText.includes(normTarget)) return true;

  if (Array.isArray(store.settings?.homeDeliveryZones)) {
    return store.settings.homeDeliveryZones.some((z: any) => {
      const zName = normalizeSearchText(typeof z === 'string' ? z : z?.name || z?.municipality || z?.zone || '');
      return zName && (zName === normTarget || zName.includes(normTarget));
    });
  }

  return false;
}

/**
 * Returns the deduplicated list of municipalities for a province (or all active store municipalities if Todas).
 */
export function getMunicipalitiesForProvince(province: string, stores: Store[]): string[] {
  const normProv = normalizeSearchText(province);
  if (!normProv || normProv === 'todas' || normProv === 'all') {
    const seen = new Set<string>();
    const activeMunis: string[] = [];
    stores.forEach((s) => {
      const m = s.location?.municipality?.trim();
      const k = normalizeSearchText(m || '');
      if (m && k && !seen.has(k)) {
        seen.add(k);
        activeMunis.push(m);
      }
    });
    return activeMunis.sort((a, b) => a.localeCompare(b, 'es'));
  }

  // Match official province key regardless of accents
  const officialKey = Object.keys(CUBAN_PROVINCES_MUNICIPALITIES).find(
    (k) => normalizeSearchText(k) === normProv
  );
  const baseList = officialKey ? CUBAN_PROVINCES_MUNICIPALITIES[officialKey] : [];

  const fromStores = stores
    .filter((s) => normalizeSearchText(s.location?.province || '') === normProv && s.location?.municipality)
    .map((s) => s.location!.municipality!.trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const combined: string[] = [];

  // Put municipalities that have active stores first when stores exist, followed by remaining municipalities
  const activeSet = new Set(fromStores.map((m) => normalizeSearchText(m)));
  const orderedInputs = [
    ...fromStores,
    ...baseList.filter((m) => activeSet.has(normalizeSearchText(m))),
    ...baseList
  ];

  orderedInputs.forEach((muni) => {
    const k = normalizeSearchText(muni);
    if (k && !seen.has(k)) {
      seen.add(k);
      combined.push(muni);
    }
  });

  return combined;
}

/**
 * Finds the province a given municipality belongs to (checking active stores first, then Cuba directory).
 */
export function findProvinceForMunicipality(municipality: string, stores: Store[] = []): string | null {
  const normMuni = normalizeSearchText(municipality);
  if (!normMuni || normMuni === 'todos' || normMuni === 'todas') return null;

  const storeMatch = stores.find(
    (s) => normalizeSearchText(s.location?.municipality || '') === normMuni && s.location?.province
  );
  if (storeMatch?.location?.province) return storeMatch.location.province;

  for (const [prov, munis] of Object.entries(CUBAN_PROVINCES_MUNICIPALITIES)) {
    if (munis.some((m) => normalizeSearchText(m) === normMuni)) {
      return prov;
    }
  }
  return null;
}

/**
 * Finds nearby / fallback markets when a specific municipality or province yields zero direct results.
 */
export function getNearbyFallbackStores(
  allPublicStores: Store[],
  options: {
    province?: string;
    municipality?: string;
    userCoords?: { lat: number; lng: number } | null;
    excludeStoreIds?: Set<string>;
    limit?: number;
  }
): Array<{ store: Store; reason: string; distanceKm: number | null }> {
  const normProv = normalizeSearchText(options.province || '');
  const normMuni = normalizeSearchText(options.municipality || '');
  const exclude = options.excludeStoreIds || new Set<string>();
  const limit = options.limit ?? 4;

  // Reference point: user GPS or center of requested municipality/province
  let refCoords = options.userCoords || null;
  if (!refCoords && normMuni && normMuni !== 'todos') {
    for (const [key, pair] of Object.entries(CUBA_MUNICIPALITY_COORDS)) {
      if (normMuni === key || normMuni.includes(key)) {
        refCoords = { lat: pair[0], lng: pair[1] };
        break;
      }
    }
  }
  if (!refCoords && normProv && normProv !== 'todas') {
    for (const [provName, pair] of Object.entries(PROVINCE_CENTERS)) {
      if (normalizeSearchText(provName) === normProv) {
        refCoords = { lat: pair[0], lng: pair[1] };
        break;
      }
    }
  }

  const candidates = allPublicStores
    .filter((s) => s?.id && !exclude.has(s.id))
    .map((store) => {
      const sameProvince =
        Boolean(normProv && normProv !== 'todas') &&
        normalizeSearchText(store.location?.province || '') === normProv;
      const deliversThere =
        Boolean(normMuni && normMuni !== 'todos') &&
        storeCoversDeliveryMunicipality(store, options.municipality || '');
      const distanceKm = getStoreDistanceKm(store, refCoords);

      let priority = 0;
      let reason = `Mercado en ${store.location?.municipality || store.location?.province || 'Cuba'}`;
      if (deliversThere) {
        priority += 200;
        reason = `Realiza entregas en ${options.municipality}`;
      } else if (sameProvince) {
        priority += 100;
        reason = `Otro municipio en ${store.location?.province}`;
      }
      if (distanceKm !== null) {
        priority += Math.max(0, 80 - Math.min(80, distanceKm / 10));
      }

      return { store, reason, distanceKm, priority };
    });

  candidates.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
    return 0;
  });

  return candidates.slice(0, limit).map(({ store, reason, distanceKm }) => ({
    store,
    reason,
    distanceKm
  }));
}
