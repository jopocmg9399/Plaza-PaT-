import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { Store } from '../types';
import { Link } from 'react-router-dom';
import { 
  MapPin, 
  ExternalLink, 
  Phone, 
  Store as StoreIcon, 
  CheckCircle2, 
  Compass, 
  Search, 
  Navigation2, 
  Sparkles,
  ArrowRight,
  Truck,
  ArrowUpDown,
  LocateFixed,
  Route,
  Navigation,
  Globe2,
  Clock,
  ShieldCheck,
  Building2
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import L from 'leaflet';
import { normalizeSearchText } from '../lib/utils';
import {
  getMunicipalitiesForProvince,
  findProvinceForMunicipality,
  matchesStoreGeoFilter,
  CUBA_MUNICIPALITY_COORDS
} from '../utils/geoSearch';
import { isDemoOrTrialStore } from '../data/trialStoreData';

export interface InteractiveStoreMapProps {
  stores: Store[];
  initialProvince?: string;
  initialMunicipality?: string;
  selectedStoreId?: string;
  userCoords?: { lat: number; lng: number } | null;
  onUserCoordsDetected?: (coords: { lat: number; lng: number }) => void;
}

// Centros geográficos de las 16 provincias cubanas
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
  'Ciego de Ávila': [21.8400, -78.7619],
  'Las Tunas': [20.9599, -76.9544],
  'Granma': [20.3794, -76.6433],
  'Artemisa': [22.8136, -82.7561],
  'Mayabeque': [22.9614, -82.1542],
  'Guantánamo': [20.1444, -75.2092],
  'Isla de la Juventud': [21.8856, -82.8056]
};

// Directorio geográfico exhaustivo de municipios, repartos y localidades de Cuba
export const CUBA_GEO_DIRECTORY: Record<string, [number, number]> = {
  // --- LA HABANA ---
  'plaza de la revolucion': [23.1256, -82.3850],
  'vedado': [23.1388, -82.3842],
  'nuevo vedado': [23.1165, -82.3995],
  'playa': [23.0950, -82.4400],
  'miramar': [23.1150, -82.4280],
  'siboney': [23.0850, -82.4650],
  'habana vieja': [23.1360, -82.3530],
  'centro habana': [23.1380, -82.3700],
  'diez de octubre': [23.0900, -82.3600],
  'santos suarez': [23.0980, -82.3650],
  'la vibora': [23.0880, -82.3690],
  'lawton': [23.0910, -82.3520],
  'cerro': [23.1100, -82.3800],
  'marianao': [23.0800, -82.4300],
  'la lisa': [23.0600, -82.4600],
  'san agustin': [23.0550, -82.4780],
  'boyeros': [23.0100, -82.4000],
  'fontanar': [23.0150, -82.4100],
  'arroyo naranjo': [23.0400, -82.3500],
  'habana del este': [23.1600, -82.3000],
  'alamar': [23.1620, -82.2850],
  'cojimar': [23.1650, -82.2980],
  'guanabo': [23.1720, -82.1280],
  'guanabacoa': [23.1100, -82.2900],
  'san miguel del padron': [23.0800, -82.3200],
  'regla': [23.1300, -82.3300],
  'cotorro': [23.0300, -82.2500],

  // --- ARTEMISA ---
  'artemisa': [22.8136, -82.7561],
  'bauta': [22.9825, -82.5489],
  'caimito': [22.9575, -82.5964],
  'san antonio de los banos': [22.8889, -82.4986],
  'guanajay': [22.9264, -82.6881],
  'guira de melena': [22.7981, -82.5047],
  'mariel': [22.9939, -82.7539],
  'alquizar': [22.8067, -82.5828],
  'bahia honda': [22.9039, -83.1639],
  'candelaria': [22.7442, -82.9581],
  'san cristobal': [22.7169, -83.0567],

  // --- MAYABEQUE ---
  'san jose de las lajas': [22.9614, -82.1542],
  'bejucal': [22.9328, -82.3869],
  'guines': [22.8475, -82.0236],
  'jaruco': [23.0431, -82.0094],
  'madruga': [22.9125, -81.8569],
  'melena del sur': [22.7817, -82.1489],
  'nueva paz': [22.7633, -81.7581],
  'quivican': [22.8239, -82.3558],
  'san nicolas': [22.7819, -81.9133],
  'santa cruz del norte': [23.1550, -81.9264],
  'batabano': [22.7192, -82.2900],

  // --- MATANZAS ---
  'matanzas': [23.0411, -81.5775],
  'cardenas': [23.0370, -81.2050],
  'varadero': [23.1536, -81.2514],
  'colon': [22.7200, -80.9000],
  'jovellanos': [22.8108, -81.1978],
  'jaguey grande': [22.5294, -81.1325],
  'calimete': [22.5339, -80.9097],
  'pedro betancourt': [22.7306, -81.2894],
  'perico': [22.7725, -81.0189],
  'union de reyes': [22.8006, -81.5369],
  'cienaga de zapata': [22.2889, -81.1897],
  'los arabos': [22.7417, -80.7158],
  'marti': [22.9525, -80.9167],

  // --- PINAR DEL RÍO ---
  'pinar del rio': [22.4175, -83.6981],
  'vinales': [22.6167, -83.7083],
  'consolacion del sur': [22.5036, -83.5147],
  'sandino': [22.0811, -84.3422],
  'san juan y martinez': [22.2811, -83.8339],
  'la palma': [22.7561, -83.5539],
  'los palacios': [22.5825, -83.2486],
  'guane': [22.2031, -84.0831],
  'mantua': [22.2917, -84.2850],
  'minas de matahambre': [22.5847, -83.9478],
  'san luis pinar del rio': [22.2831, -83.7678],

  // --- CIENFUEGOS ---
  'cienfuegos': [22.1496, -80.4466],
  'cruces': [22.3422, -80.2761],
  'cumanayagua': [22.1528, -80.2011],
  'palmira': [22.2444, -80.3908],
  'rodas': [22.3428, -80.5553],
  'abreus': [22.2806, -80.5678],
  'aguada de pasajeros': [22.3847, -80.8461],
  'lajas': [22.4161, -80.2906],

  // --- VILLA CLARA ---
  'santa clara': [22.4069, -79.9647],
  'sagua la grande': [22.8067, -80.0756],
  'placetas': [22.3150, -79.6550],
  'remedios': [22.4925, -79.5456],
  'caibarien': [22.5186, -79.4678],
  'camajuani': [22.4680, -79.7240],
  'manicaragua': [22.1500, -79.9767],
  'santo domingo': [22.5833, -80.2458],
  'cifuentes': [22.6208, -80.0658],
  'encrucijada': [22.6172, -79.8661],
  'quemado de guines': [22.7900, -80.2558],
  'corralillo': [22.9825, -80.5828],

  // --- SANCTI SPÍRITUS ---
  'sancti spiritus': [21.9325, -79.4428],
  'trinidad': [21.8028, -79.9842],
  'cabaiguan': [22.0839, -79.4953],
  'fomento': [22.1056, -79.7258],
  'jatibonico': [21.9464, -79.1669],
  'taguasco': [22.0258, -79.2658],
  'yaguajay': [22.3306, -79.2369],
  'la sierpe': [21.7608, -79.2431],

  // --- CIEGO DE ÁVILA ---
  'ciego de avila': [21.8400, -78.7619],
  'moron': [22.1092, -78.6275],
  'chambas': [22.1969, -78.9133],
  'ciro redondo': [22.0189, -78.7028],
  'florencia': [22.1475, -78.9669],
  'majagua': [21.9244, -78.9903],
  'primero de enero': [21.9453, -78.4319],
  'venezuela': [21.7347, -78.7911],
  'baragua': [21.6822, -78.6242],
  'bolivia': [22.0758, -78.3503],

  // --- CAMAGÜEY ---
  'camaguey': [21.3808, -77.9169],
  'nuevitas': [21.5456, -77.2644],
  'florida': [21.5270, -78.2230],
  'guaimaro': [21.0580, -77.3480],
  'minas': [21.4880, -77.6060],
  'santa cruz del sur': [20.7180, -77.9960],
  'cespedes': [21.5769, -78.2775],
  'esmeralda': [21.8561, -78.1189],
  'jimaguayu': [21.2667, -77.8300],
  'najasa': [21.0833, -77.7478],
  'sibanicu': [21.2392, -77.5211],
  'sierra de cubitas': [21.7331, -77.7719],
  'vertientes': [21.2589, -78.1489],

  // --- LAS TUNAS ---
  'las tunas': [20.9599, -76.9544],
  'puerto padre': [21.1953, -76.6014],
  'amancio': [20.8208, -77.5844],
  'colombia': [20.9908, -77.4158],
  'jesus menendez': [21.1636, -76.4794],
  'jobabo': [20.9081, -77.2831],
  'majibacoa': [20.9167, -76.7167],
  'manati': [21.3147, -76.9378],

  // --- HOLGUÍN ---
  'holguin': [20.8872, -76.2631],
  'banes': [20.9630, -75.7110],
  'moa': [20.6400, -74.9180],
  'gibara': [21.1070, -76.1310],
  'mayari': [20.6581, -75.6789],
  'antilla': [20.8447, -75.7181],
  'baguanos': [20.7619, -76.0289],
  'cacocum': [20.7439, -76.3242],
  'calixto garcia': [20.8544, -76.6042],
  'cueto': [20.6475, -75.9317],
  'frank pais': [20.6653, -75.2819],
  'rafael freyre': [21.0283, -75.9964],
  'sagua de tanamo': [20.5861, -75.2411],
  'urbano noris': [20.6011, -76.1331],

  // --- GRANMA ---
  'bayamo': [20.3794, -76.6433],
  'manzanillo': [20.3433, -77.1167],
  'jiguani': [20.3708, -76.4258],
  'campechuela': [20.2333, -77.2833],
  'bartolome maso': [20.1686, -76.9428],
  'buey arriba': [20.1736, -76.7492],
  'cauto cristo': [20.5622, -76.4719],
  'guisa': [20.2611, -76.5414],
  'media luna': [20.1444, -77.4361],
  'niquero': [20.0472, -77.5819],
  'pilon': [19.9056, -77.3208],
  'rio cauto': [20.5636, -76.9172],
  'yara': [20.2764, -76.9536],

  // --- SANTIAGO DE CUBA ---
  'santiago de cuba': [20.0208, -75.8267],
  'palma soriano': [20.2140, -75.9930],
  'contramaestre': [20.3000, -76.2400],
  'san luis santiago de cuba': [20.1878, -75.8486],
  'songo la maya': [20.1736, -75.6461],
  'tercer frente': [20.1731, -76.3267],
  'mella': [20.3686, -75.9089],
  'guama': [19.9678, -76.4114],
  'segundo frente': [20.4144, -75.5283],

  // --- GUANTÁNAMO ---
  'guantanamo': [20.1444, -75.2092],
  'baracoa': [20.3444, -74.4958],
  'caimanera': [19.9975, -75.1611],
  'el salvador': [20.2181, -75.2319],
  'imias': [20.0767, -74.6536],
  'maisi': [20.2444, -74.1558],
  'manuel tames': [20.1764, -75.0531],
  'niceto perez': [20.1264, -75.3400],
  'san antonio del sur': [20.0569, -74.8089],
  'yateras': [20.3533, -74.9658],

  // --- ISLA DE LA JUVENTUD ---
  'isla de la juventud': [21.8856, -82.8056],
  'nueva gerona': [21.8856, -82.8056],
  'la fe': [21.7417, -82.7561]
};

// Normaliza texto para búsqueda y resolución de direcciones
function cleanGeoText(str: string = ''): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Resuelve las coordenadas geográficas exactas de una tienda a partir de:
 * 1. Sus coordenadas GPS explícitas en store.location.coordinates
 * 2. Su dirección física exacta (calle, reparto, localidad)
 * 3. Su municipio
 * 4. Su provincia
 * Con dispersión determinista para que varias tiendas en el mismo municipio nunca se superpongan
 */
export function getStoreCoordinates(store: Store, index: number = 0): [number, number] {
  // 1. Coordenadas explícitas válidas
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
    return [coords.lat, coords.lng];
  }

  // 2. Extracción de textos de ubicación para geolocalización semántica
  const addressText = cleanGeoText(
    `${store.location?.address || ''} ${store.settings?.address || ''} ${store.location?.locality || ''}`
  );
  const muniText = cleanGeoText(store.location?.municipality || '');
  const provText = cleanGeoText(store.location?.province || '');

  let resolvedCoords: [number, number] | null = null;

  // Buscar coincidencia en la dirección física completa (por ejemplo "Vedado", "Miramar", "Varadero", "Trinidad")
  // Manejo especial para San Luis (municipio homónimo en Pinar del Río y Santiago de Cuba)
  if (addressText.includes('san luis') || muniText.includes('san luis')) {
    resolvedCoords = provText.includes('santiago') 
      ? [20.1878, -75.8486] 
      : [22.2831, -83.7678];
  }

  if (!resolvedCoords) {
    for (const [key, latLng] of Object.entries(CUBA_GEO_DIRECTORY)) {
      if (addressText.includes(key)) {
        resolvedCoords = [...latLng];
        break;
      }
    }
  }

  // Si no se halló en la dirección exacta, buscar por municipio
  if (!resolvedCoords && muniText) {
    for (const [key, latLng] of Object.entries(CUBA_GEO_DIRECTORY)) {
      if (muniText === key || muniText.includes(key) || key.includes(muniText)) {
        resolvedCoords = [...latLng];
        break;
      }
    }
  }

  // Si no, buscar por centro de la provincia
  if (!resolvedCoords && store.location?.province) {
    const matchedProv = Object.keys(PROVINCE_CENTERS).find(
      p => cleanGeoText(p) === provText || provText.includes(cleanGeoText(p))
    );
    if (matchedProv) {
      resolvedCoords = [...PROVINCE_CENTERS[matchedProv]];
    }
  }

  // Fallback por defecto: Centro de La Habana
  if (!resolvedCoords) {
    resolvedCoords = [23.1136, -82.3666];
  }

  // Dispersión determinista basada en el identificador único de la tienda
  // para que si varias tiendas están registradas en el mismo municipio o dirección genérica,
  // cada una tenga su pin distinguible (separadas entre 300 y 900 metros)
  const seed = (store.id || store.slug || store.name || `${index}`)
    .split('')
    .reduce((acc, c) => acc + c.charCodeAt(0), 0);
  
  const angle = ((seed * 53) % 360) * (Math.PI / 180);
  const distanceOffset = 0.0035 + (seed % 6) * 0.0018; // ~380m a ~1.2km
  const offsetLat = Math.sin(angle) * distanceOffset;
  const offsetLng = Math.cos(angle) * distanceOffset;

  return [resolvedCoords[0] + offsetLat, resolvedCoords[1] + offsetLng];
}

// Cálculo de distancia precisa en kilómetros según fórmula de Haversine
export function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Radio medio de la Tierra en km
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

// Formateador amigable de distancia respecto a la ubicación del usuario
export function formatFriendlyDistance(distanceKm: number): string {
  if (distanceKm < 1) {
    const meters = Math.round(distanceKm * 1000);
    return `a ${meters} m de ti`;
  }
  return `a ${distanceKm.toFixed(1)} km de ti`;
}

// Marcador SVG personalizado para las tiendas en el mapa
function createStoreMarkerIcon(store: Store, isSelected: boolean, isClosest: boolean) {
  const initial = (store.name || 'T').charAt(0).toUpperCase();
  const logoUrl = store.logo || store.settings?.logo;
  
  let ringClasses = 'border-white dark:border-slate-800 shadow-md';
  let bgClasses = 'bg-emerald-600';
  let pinTriangleColor = 'border-t-emerald-600';

  if (isSelected) {
    ringClasses = 'border-amber-400 ring-4 ring-amber-400/40 scale-110 shadow-2xl';
    bgClasses = 'bg-amber-500';
    pinTriangleColor = 'border-t-amber-500';
  } else if (isClosest) {
    ringClasses = 'border-blue-400 ring-2 ring-blue-400/50 shadow-xl';
    bgClasses = 'bg-blue-600';
    pinTriangleColor = 'border-t-blue-600';
  }

  const html = `
    <div class="relative flex flex-col items-center cursor-pointer transition-all duration-300">
      <div class="w-11 h-11 rounded-2xl ${bgClasses} p-0.5 border-2 ${ringClasses} transition-all">
        <div class="w-full h-full rounded-[14px] bg-slate-950 flex items-center justify-center overflow-hidden">
          ${logoUrl 
            ? `<img src="${logoUrl}" alt="${store.name}" class="w-full h-full object-contain p-1" />`
            : `<span class="text-white font-black text-xs">${initial}</span>`
          }
        </div>
      </div>
      <div class="w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent ${pinTriangleColor} -mt-0.5 border-t-[8px]"></div>
      ${isSelected ? '<div class="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-amber-400 border-2 border-slate-950 animate-ping"></div>' : ''}
      ${isClosest && !isSelected ? '<div class="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-blue-400 border border-slate-950 animate-pulse"></div>' : ''}
    </div>
  `;

  return L.divIcon({
    html,
    className: 'custom-pati-pin',
    iconSize: [44, 52],
    iconAnchor: [22, 50],
    popupAnchor: [0, -48]
  });
}

// Marcador distintivo para la posición GPS del usuario
function createUserLocationIcon() {
  const html = `
    <div class="relative flex items-center justify-center cursor-pointer">
      <div class="w-10 h-10 rounded-full bg-blue-500/20 border border-blue-400 animate-ping absolute"></div>
      <div class="w-7 h-7 rounded-full bg-blue-600 border-3 border-white shadow-xl flex items-center justify-center z-10">
        <div class="w-2.5 h-2.5 rounded-full bg-white animate-pulse"></div>
      </div>
      <div class="absolute -bottom-6 bg-slate-950/90 text-blue-300 border border-blue-500/40 text-[9px] font-black px-1.5 py-0.5 rounded-md whitespace-nowrap shadow-md pointer-events-none">
        Tu ubicación
      </div>
    </div>
  `;

  return L.divIcon({
    html,
    className: 'custom-user-location-pin',
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    popupAnchor: [0, -22]
  });
}

export default function InteractiveStoreMap({
  stores,
  initialProvince,
  initialMunicipality,
  selectedStoreId,
  userCoords,
  onUserCoordsDetected,
}: InteractiveStoreMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);

  const [provinceFilter, setProvinceFilter] = useState<string>(initialProvince || 'Todas');
  const [municipalityFilter, setMunicipalityFilter] = useState<string>(initialMunicipality || 'Todos');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [mobileTab, setMobileTab] = useState<'map' | 'list'>('map');
  const [sortByProximity, setSortByProximity] = useState<boolean>(true);
  const [onlyNearMeFilter, setOnlyNearMeFilter] = useState<boolean>(false);
  const [isLocating, setIsLocating] = useState<boolean>(false);

  useEffect(() => {
    setProvinceFilter(initialProvince || 'Todas');
  }, [initialProvince]);

  useEffect(() => {
    setMunicipalityFilter(initialMunicipality || 'Todos');
  }, [initialMunicipality]);

  const availableMunicipalities = useMemo(
    () => getMunicipalitiesForProvince(provinceFilter, stores),
    [provinceFilter, stores]
  );

  // Ubicación del usuario: sincronizada con prop o detectada localmente
  const [myLocation, setMyLocation] = useState<{ lat: number; lng: number } | null>(
    userCoords || null
  );

  // Sincronizar si entra por prop
  useEffect(() => {
    if (userCoords && (!myLocation || myLocation.lat !== userCoords.lat || myLocation.lng !== userCoords.lng)) {
      setMyLocation(userCoords);
    }
  }, [userCoords]);

  // Si no tenemos ubicación del usuario al abrir el mapa, solicitarla automáticamente
  useEffect(() => {
    if (!myLocation && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setMyLocation(coords);
          onUserCoordsDetected?.(coords);
        },
        (_err) => {
          // El usuario puede activar su ubicación manualmente cuando desee
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
      );
    }
  }, [myLocation, onUserCoordsDetected]);

  // Selección de tienda
  const [selectedStore, setSelectedStore] = useState<Store | null>(() => {
    if (selectedStoreId) {
      return stores.find((s) => s.id === selectedStoreId) || stores[0] || null;
    }
    return stores[0] || null;
  });

  // Lista con coordenadas resueltas y distancias calculadas respecto a la ubicación del usuario
  const storesWithDistance = useMemo(() => {
    return stores.map((st, idx) => {
      const coords = getStoreCoordinates(st, idx);
      const distance = myLocation
        ? calculateDistanceKm(myLocation.lat, myLocation.lng, coords[0], coords[1])
        : null;

      return {
        store: st,
        coords,
        distance,
      };
    });
  }, [stores, myLocation]);

  // Tienda más cercana al usuario
  const closestStoreId = useMemo(() => {
    if (!myLocation || storesWithDistance.length === 0) return null;
    let minDistance = Infinity;
    let closestId: string | null = null;
    storesWithDistance.forEach((item) => {
      if (item.distance !== null && item.distance < minDistance) {
        minDistance = item.distance;
        closestId = item.store.id;
      }
    });
    return closestId;
  }, [storesWithDistance, myLocation]);

  // Filtrado y ordenación inteligente de tiendas
  const filteredAndSortedStores = useMemo(() => {
    let result = storesWithDistance.filter(({ store, distance }) => {
      const matchGeo = matchesStoreGeoFilter(store, {
        province: provinceFilter,
        municipality: municipalityFilter
      });

      // Filtro de búsqueda textual en nombre, dirección, municipio, etc.
      const q = searchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        store.name?.toLowerCase().includes(q) ||
        store.location?.municipality?.toLowerCase().includes(q) ||
        store.location?.locality?.toLowerCase().includes(q) ||
        store.location?.address?.toLowerCase().includes(q) ||
        store.location?.province?.toLowerCase().includes(q);

      // Filtro estricto de cercanía (< 25 km) si está activado
      const matchNearMe = !onlyNearMeFilter || (distance !== null && distance <= 25);

      return matchGeo && matchSearch && matchNearMe;
    });

    // Ordenación: Por cercanía relativa a mi ubicación o por nombre
    if (sortByProximity && myLocation) {
      result.sort((a, b) => {
        const distA = a.distance !== null ? a.distance : 99999;
        const distB = b.distance !== null ? b.distance : 99999;
        return distA - distB;
      });
    } else {
      result.sort((a, b) => a.store.name.localeCompare(b.store.name));
    }

    return result;
  }, [storesWithDistance, provinceFilter, municipalityFilter, searchQuery, onlyNearMeFilter, sortByProximity, myLocation]);

  // Sincronizar tienda seleccionada
  useEffect(() => {
    setSelectedStore((prev) => {
      if (filteredAndSortedStores.length > 0) {
        if (!prev || !filteredAndSortedStores.some((item) => item.store.id === prev.id)) {
          return filteredAndSortedStores[0].store;
        }
        return prev;
      }
      return null;
    });
  }, [filteredAndSortedStores]);

  // Inicialización del Mapa Leaflet
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      // Centro inicial de Cuba
      const map = L.map(mapContainerRef.current, {
        center: [21.8, -79.5],
        zoom: 7,
        zoomControl: false,
        attributionControl: true
      });

      // Capa de mosaicos OpenStreetMap
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap | PaTí Plaza Digital',
        maxZoom: 19
      }).addTo(map);

      // Controles de zoom en esquina superior derecha
      L.control.zoom({ position: 'topright' }).addTo(map);

      const markersGroup = L.layerGroup().addTo(map);
      markersLayerRef.current = markersGroup;
      mapInstanceRef.current = map;
    }

    const timer = setTimeout(() => {
      mapInstanceRef.current?.invalidateSize();
    }, 200);

    return () => clearTimeout(timer);
  }, []);

  // Actualización del marcador del usuario en el mapa
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (userMarkerRef.current) {
      userMarkerRef.current.remove();
      userMarkerRef.current = null;
    }

    if (myLocation) {
      const userMarker = L.marker([myLocation.lat, myLocation.lng], {
        icon: createUserLocationIcon(),
        zIndexOffset: 2000,
      }).addTo(map);

      userMarker.bindPopup(
        `<div class="p-2 text-center">
          <div class="font-black text-xs text-blue-600 mb-0.5">📍 Tu ubicación actual</div>
          <div class="text-[11px] text-slate-600">Las distancias y comercios se calculan respecto a este punto.</div>
        </div>`,
        { offset: [0, -15] }
      );

      userMarkerRef.current = userMarker;
    }
  }, [myLocation]);

  // Actualización de pines de todas las tiendas según su dirección
  useEffect(() => {
    const map = mapInstanceRef.current;
    const markersGroup = markersLayerRef.current;
    if (!map || !markersGroup) return;

    markersGroup.clearLayers();

    if (filteredAndSortedStores.length === 0) return;

    const latLngBounds: [number, number][] = [];

    // Incluir posición del usuario en los límites para visualización relativa
    if (myLocation) {
      latLngBounds.push([myLocation.lat, myLocation.lng]);
    }

    filteredAndSortedStores.forEach(({ store: st, coords, distance }) => {
      latLngBounds.push(coords);
      const isSelected = selectedStore?.id === st.id;
      const isClosest = closestStoreId === st.id;

      const marker = L.marker(coords, {
        icon: createStoreMarkerIcon(st, isSelected, isClosest),
        zIndexOffset: isSelected ? 1200 : isClosest ? 1100 : 100,
      });

      marker.on('click', () => {
        setSelectedStore(st);
        map.flyTo(coords, 15, { duration: 0.8 });
      });

      // Tooltip contextual con distancia exacta respecto a mi ubicación
      const distanceNotice = distance !== null
        ? `<div class="text-[10px] text-blue-600 dark:text-blue-400 font-black mt-0.5 flex items-center gap-1">📍 ${formatFriendlyDistance(distance)}</div>`
        : '';

      const addressNotice = st.location?.address 
        ? `<div class="text-[10px] text-slate-500 truncate max-w-[200px]">${st.location.address}</div>`
        : `<div class="text-[10px] text-slate-500">${st.location?.municipality || 'Cuba'}, ${st.location?.province || ''}</div>`;

      marker.bindTooltip(
        `<div class="font-sans px-1.5 py-1 text-left min-w-[130px]">
          <div class="font-black text-xs text-slate-900">${st.name}</div>
          ${addressNotice}
          ${distanceNotice}
        </div>`,
        { direction: 'top', offset: [0, -45] }
      );

      markersGroup.addLayer(marker);
    });

    // Ajustar encuadre del mapa
    if (latLngBounds.length > 0) {
      const normMuni = normalizeSearchText(municipalityFilter);
      const muniCenter =
        municipalityFilter !== 'Todos'
          ? CUBA_MUNICIPALITY_COORDS[normMuni] || CUBA_GEO_DIRECTORY[normMuni]
          : undefined;

      if (muniCenter) {
        map.flyTo(muniCenter, 13, { duration: 0.8 });
      } else if (provinceFilter !== 'Todas' && PROVINCE_CENTERS[provinceFilter]) {
        map.flyTo(PROVINCE_CENTERS[provinceFilter], 11, { duration: 0.8 });
      } else if (latLngBounds.length === 1) {
        map.flyTo(latLngBounds[0], 14, { duration: 0.8 });
      } else {
        const bounds = L.latLngBounds(latLngBounds);
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
      }
    }
  }, [filteredAndSortedStores, selectedStore?.id, provinceFilter, municipalityFilter, myLocation, closestStoreId]);

  // Centrar en toda Cuba
  const handleResetCubaView = () => {
    if (!mapInstanceRef.current) return;
    setProvinceFilter('Todas');
    setMunicipalityFilter('Todos');
    setSearchQuery('');
    setOnlyNearMeFilter(false);
    mapInstanceRef.current.flyTo([21.8, -79.5], 7, { duration: 1 });
  };

  // Volar a la tienda seleccionada
  const handleFlyToStore = (store: Store) => {
    setSelectedStore(store);
    if (!mapInstanceRef.current) return;
    const coords = getStoreCoordinates(store);
    mapInstanceRef.current.flyTo(coords, 15, { duration: 0.8 });
  };

  // Localizar posición del usuario mediante GPS
  const handleLocateMe = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        const userPoint = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setMyLocation(userPoint);
        onUserCoordsDetected?.(userPoint);

        if (mapInstanceRef.current) {
          mapInstanceRef.current.flyTo([userPoint.lat, userPoint.lng], 14, { duration: 1 });
        }
      },
      (err) => {
        setIsLocating(false);
        console.warn('Geolocalización no permitida o no disponible:', err.message);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }, [onUserCoordsDetected]);

  // Coordenadas y distancia de la tienda actualmente seleccionada
  const selectedStoreData = useMemo(() => {
    if (!selectedStore) return null;
    const coords = getStoreCoordinates(selectedStore);
    const distance = myLocation
      ? calculateDistanceKm(myLocation.lat, myLocation.lng, coords[0], coords[1])
      : null;
    return { coords, distance };
  }, [selectedStore, myLocation]);

  return (
    <div className="bg-card border border-border/80 rounded-3xl overflow-hidden shadow-xl flex flex-col">
      
      {/* BARRA SUPERIOR: Filtros y Título */}
      <div className="p-4 sm:p-5 border-b border-border/80 bg-muted/20 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-600/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/30">
            <MapPin className="w-5 h-5 stroke-[2.5]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-black text-base sm:text-lg text-foreground tracking-tight">
                Mapa Geográfico de Tiendas
              </h3>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-black text-xs border border-emerald-500/30">
                {filteredAndSortedStores.length} {filteredAndSortedStores.length === 1 ? 'tienda' : 'tiendas'}
              </span>
            </div>
            <p className="text-xs text-muted-foreground font-medium hidden sm:flex items-center gap-1.5">
              <span>Posicionadas según su dirección real</span>
              {myLocation && (
                <span className="text-blue-600 dark:text-blue-400 font-bold flex items-center gap-1">
                  • Distancias relativas a tu ubicación GPS
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Controles de Filtrado */}
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2 w-full lg:w-auto">
          {/* Selector de Provincia */}
          <div className="relative w-full sm:w-auto min-w-0">
            <select
              aria-label="Filtrar mapa por provincia"
              value={provinceFilter}
              onChange={(e) => {
                setProvinceFilter(e.target.value);
                setMunicipalityFilter('Todos');
              }}
              className="w-full sm:w-auto sm:max-w-[190px] truncate text-xs font-bold px-3 py-2 rounded-xl border border-border bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-xs cursor-pointer pr-7"
            >
              <option value="Todas">Todas las provincias</option>
              {Object.keys(PROVINCE_CENTERS).map((prov) => (
                <option key={prov} value={prov}>
                  {prov}
                </option>
              ))}
            </select>
          </div>

          {/* Selector de Municipio */}
          {availableMunicipalities.length > 0 && (
            <div className="relative w-full sm:w-auto min-w-0">
              <select
                aria-label="Filtrar mapa por municipio"
                value={municipalityFilter}
                onChange={(e) => {
                  const muniVal = e.target.value;
                  if (muniVal !== 'Todos' && provinceFilter === 'Todas') {
                    const inferredProv = findProvinceForMunicipality(muniVal, stores);
                    if (inferredProv) setProvinceFilter(inferredProv);
                  }
                  setMunicipalityFilter(muniVal);
                }}
                className="w-full sm:w-auto sm:max-w-[200px] truncate text-xs font-bold px-3 py-2 rounded-xl border border-emerald-500/40 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-xs cursor-pointer pr-7"
              >
                <option value="Todos">
                  {provinceFilter === 'Todas' ? 'Todos los municipios' : `Todos en ${provinceFilter}`}
                </option>
                {availableMunicipalities.map((muni) => (
                  <option key={muni} value={muni}>
                    {muni}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Buscador de texto */}
          <div className="relative w-full sm:w-auto sm:min-w-[160px] flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por dirección o tienda..."
              className="h-9 sm:h-8 pl-8 w-full text-xs font-semibold rounded-xl bg-background border-border"
            />
          </div>

          {/* Toggle "Cercanas a mí" si hay ubicación */}
          {myLocation && (
            <button
              type="button"
              onClick={() => setOnlyNearMeFilter((prev) => !prev)}
              className={`px-3 py-2 sm:py-1.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 border shrink-0 whitespace-nowrap ${
                onlyNearMeFilter
                  ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                  : 'bg-card text-foreground border-border hover:bg-muted'
              }`}
              title="Mostrar solo tiendas a menos de 25 km de ti"
            >
              <LocateFixed className="w-3.5 h-3.5 shrink-0" />
              <span>Cerca de mí</span>
            </button>
          )}

          {/* Toggle en móviles/tablet: Mapa vs Lista */}
          <div className="flex lg:hidden items-center bg-muted/60 p-0.5 rounded-xl border border-border text-xs w-full sm:w-auto justify-center">
            <button
              type="button"
              onClick={() => setMobileTab('map')}
              className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg font-bold transition-all whitespace-nowrap ${
                mobileTab === 'map'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Mapa
            </button>
            <button
              type="button"
              onClick={() => setMobileTab('list')}
              className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg font-bold transition-all whitespace-nowrap ${
                mobileTab === 'list'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Lista ({filteredAndSortedStores.length})
            </button>
          </div>
        </div>
      </div>

      {/* ÁREA PRINCIPAL: MAPA REAL Y DIRECTORIO */}
      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[460px] sm:min-h-[520px] lg:min-h-[580px] relative">
        
        {/* PANEL LATERAL DE TIENDAS (Desktop o modo Lista en móviles) */}
        <div
          className={`${
            mobileTab === 'list' ? 'block' : 'hidden'
          } lg:block lg:col-span-4 border-r border-border/80 bg-background/80 overflow-y-auto max-h-[520px] lg:max-h-[580px] p-3 space-y-2`}
        >
          <div className="px-2 py-1 flex items-center justify-between text-xs font-bold text-muted-foreground">
            <span>Tiendas ordenadas según tu posición</span>
            {myLocation && (
              <button
                type="button"
                onClick={() => setSortByProximity((prev) => !prev)}
                className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
              >
                <ArrowUpDown className="w-3 h-3" />
                {sortByProximity ? 'Por cercanía' : 'A-Z'}
              </button>
            )}
          </div>

          {filteredAndSortedStores.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <Compass className="w-10 h-10 text-muted-foreground/30 mx-auto" />
              <p className="text-sm font-semibold text-muted-foreground">
                No se encontraron tiendas con estos filtros.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={handleResetCubaView}
                className="text-xs font-bold rounded-xl"
              >
                Ver todas las tiendas
              </Button>
            </div>
          ) : (
            filteredAndSortedStores.map(({ store: st, distance }) => {
              const isSelected = selectedStore?.id === st.id;
              const isClosest = closestStoreId === st.id;
              const logoUrl = st.logo || st.settings?.logo;
              const initial = (st.name || 'T').charAt(0).toUpperCase();

              return (
                <div
                  key={st.id}
                  onClick={() => {
                    handleFlyToStore(st);
                    setMobileTab('map');
                  }}
                  className={`p-3 rounded-2xl border transition-all cursor-pointer group ${
                    isSelected
                      ? 'border-emerald-500 bg-emerald-500/10 shadow-md ring-1 ring-emerald-500/30'
                      : 'border-border/70 hover:border-emerald-500/40 hover:bg-muted/40 bg-card'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {/* Logo Tienda */}
                    <div className="w-12 h-12 rounded-xl bg-slate-950 border border-amber-400/40 flex items-center justify-center shrink-0 overflow-hidden shadow-xs mt-0.5">
                      {logoUrl ? (
                        <img
                          src={logoUrl}
                          alt={st.name}
                          className="w-full h-full object-contain p-1"
                        />
                      ) : (
                        <span className="text-amber-400 font-black text-sm">{initial}</span>
                      )}
                    </div>

                    {/* Datos Tienda */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h4 className="font-black text-sm text-foreground truncate group-hover:text-emerald-600 transition-colors">
                          {st.name}
                        </h4>
                        {st.isVerified && !isDemoOrTrialStore(st) && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        )}
                        {isClosest && (
                          <span className="text-[9px] font-black px-1.5 py-0.2 rounded bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30">
                            Más cercana
                          </span>
                        )}
                      </div>

                      {/* Dirección física exacta de la tienda */}
                      <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5 truncate">
                        <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate">
                          {st.location?.address || `${st.location?.municipality || 'Cuba'}, ${st.location?.province || ''}`}
                        </span>
                      </p>

                      {/* Distancia calculada respecto a la ubicación del usuario */}
                      {distance !== null && (
                        <p className="text-xs font-black text-blue-600 dark:text-blue-400 flex items-center gap-1 mt-1">
                          <Navigation className="w-3 h-3" />
                          <span>{formatFriendlyDistance(distance)}</span>
                        </p>
                      )}

                      <div className="flex items-center gap-1.5 mt-1.5">
                        <span className="text-[10px] font-black px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                          {st.settings?.mainCurrency || 'CUP'}
                        </span>
                        <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5">
                          <Truck className="w-2.5 h-2.5" /> Entrega
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* CONTENEDOR DEL MAPA REAL (Leaflet + OpenStreetMap) */}
        <div
          className={`${
            mobileTab === 'map' ? 'block' : 'hidden'
          } lg:block lg:col-span-8 relative flex flex-col`}
        >
          {/* MAPA LEAFLET INTERACTIVO */}
          <div
            ref={mapContainerRef}
            className="w-full h-[360px] sm:h-[420px] lg:h-[450px] relative z-10 bg-slate-900"
          />

          {/* BOTONES FLOTANTES SOBRE EL MAPA (Reset y Geolocalización) */}
          <div className="absolute top-3 left-3 z-20 flex flex-col gap-2">
            <button
              type="button"
              onClick={handleResetCubaView}
              className="bg-card/95 hover:bg-card text-foreground font-bold text-xs px-3 py-2 rounded-xl shadow-lg border border-border/80 flex items-center gap-2 backdrop-blur-md active:scale-95 transition-all"
              title="Centrar vista en toda Cuba"
            >
              <span>🇨🇺</span>
              <span className="hidden sm:inline">Ver Toda Cuba</span>
            </button>
            <button
              type="button"
              onClick={handleLocateMe}
              disabled={isLocating}
              className={`bg-card/95 hover:bg-card text-foreground font-bold text-xs p-2 sm:px-3 sm:py-2 rounded-xl shadow-lg border border-border/80 flex items-center gap-2 backdrop-blur-md active:scale-95 transition-all ${
                myLocation ? 'text-blue-600 dark:text-blue-400' : ''
              }`}
              title="Ubicar mi posición actual"
            >
              <Navigation2 className={`w-4 h-4 text-blue-500 ${isLocating ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">
                {myLocation ? 'Mi Ubicación Activa' : 'Detectar Mi Ubicación'}
              </span>
            </button>
          </div>

          {/* TIRA RÁPIDA DE TIENDAS EN CHIPS HORIZONTALES */}
          <div className="p-2.5 bg-muted/40 border-t border-border flex items-center gap-2 overflow-x-auto no-scrollbar">
            <span className="text-[11px] font-black uppercase text-muted-foreground shrink-0 pl-1">
              Tiendas:
            </span>
            {filteredAndSortedStores.map(({ store: st, distance }) => {
              const isSelected = selectedStore?.id === st.id;
              const isClosest = closestStoreId === st.id;
              return (
                <button
                  key={`chip-${st.id}`}
                  type="button"
                  onClick={() => handleFlyToStore(st)}
                  className={`px-3 py-1.5 rounded-xl font-bold text-xs whitespace-nowrap flex items-center gap-1.5 transition-all shrink-0 ${
                    isSelected
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : isClosest
                      ? 'bg-blue-600/10 text-blue-600 dark:text-blue-400 border border-blue-500/30 hover:bg-blue-500/20'
                      : 'bg-card text-foreground border border-border/70 hover:bg-muted'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full shrink-0 ${isSelected ? 'bg-amber-400' : isClosest ? 'bg-blue-500' : 'bg-emerald-500'}`} />
                  <span className="truncate max-w-[140px]">{st.name}</span>
                  {distance !== null && (
                    <span className="text-[10px] opacity-80">
                      ({distance < 1 ? `${Math.round(distance * 1000)}m` : `${distance.toFixed(1)}km`})
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* FICHA DETALLADA DE LA TIENDA SELECCIONADA */}
          {selectedStore && (
            <div className="p-4 sm:p-5 bg-card border-t border-border/80 flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                
                {/* Identidad de la Tienda y Dirección */}
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                  <div className="w-14 h-14 rounded-2xl bg-slate-950 border-2 border-amber-400 flex items-center justify-center shrink-0 overflow-hidden shadow-md mt-0.5 sm:mt-0">
                    {selectedStore.logo || selectedStore.settings?.logo ? (
                      <img
                        src={selectedStore.logo || selectedStore.settings?.logo}
                        alt={selectedStore.name}
                        className="w-full h-full object-contain p-1"
                      />
                    ) : (
                      <span className="text-amber-400 font-black text-xl">
                        {(selectedStore.name || 'T').charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-base sm:text-lg font-black text-foreground tracking-tight truncate">
                        {selectedStore.name}
                      </h4>
                      <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-black text-[10px] border-emerald-500/30 shrink-0">
                        Oficial
                      </Badge>
                      {closestStoreId === selectedStore.id && (
                        <Badge className="bg-blue-500/15 text-blue-700 dark:text-blue-300 font-black text-[10px] border-blue-500/30 shrink-0">
                          🌟 Más Cercana a Ti
                        </Badge>
                      )}
                    </div>

                    {/* Dirección real de la tienda */}
                    <p className="text-xs text-muted-foreground font-semibold flex items-center gap-1.5 mt-0.5 truncate">
                      <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="truncate">
                        {selectedStore.location?.address 
                          ? selectedStore.location.address 
                          : `${selectedStore.location?.municipality || 'Cuba'}, ${selectedStore.location?.province || ''}`}
                      </span>
                    </p>

                    {/* Distancia exacta calculada respecto a la ubicación del usuario */}
                    {selectedStoreData?.distance !== null && selectedStoreData?.distance !== undefined && (
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-xs font-black text-blue-600 dark:text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded-md border border-blue-500/20 flex items-center gap-1">
                          <Navigation2 className="w-3 h-3" />
                          <span>{formatFriendlyDistance(selectedStoreData.distance)} de tu ubicación actual</span>
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 mt-1.5">
                      <span className="text-[11px] font-black text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20">
                        {selectedStore.settings?.enabledCurrencies?.join(' • ') || selectedStore.settings?.mainCurrency || 'CUP'}
                      </span>
                      <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20 flex items-center gap-1">
                        <Truck className="w-3 h-3" /> Flete y entrega disponible
                      </span>
                    </div>
                  </div>
                </div>

                {/* BOTONES DE ACCIÓN: RUTA, WHATSAPP Y VISITAR TIENDA */}
                <div className="flex flex-wrap items-center gap-2 shrink-0 pt-2 sm:pt-0">
                  
                  {/* Botón "Cómo llegar / Ver Ruta" con Google Maps o navegación */}
                  {selectedStoreData?.coords && (
                    <a
                      href={
                        myLocation
                          ? `https://www.google.com/maps/dir/?api=1&origin=${myLocation.lat},${myLocation.lng}&destination=${selectedStoreData.coords[0]},${selectedStoreData.coords[1]}`
                          : `https://www.google.com/maps/search/?api=1&query=${selectedStoreData.coords[0]},${selectedStoreData.coords[1]}`
                      }
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-2.5 rounded-xl border border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 font-bold text-xs flex items-center justify-center gap-1.5 transition-all active:scale-95 shadow-xs"
                      title="Abrir indicaciones de ruta en el mapa"
                    >
                      <Route className="w-4 h-4 text-blue-500" />
                      <span className="hidden sm:inline">Cómo llegar</span>
                    </a>
                  )}

                  {/* Botón WhatsApp si tiene número */}
                  {(selectedStore.settings?.whatsappNumber || selectedStore.ownerPhone) && (
                    <a
                      href={`https://wa.me/${(
                        selectedStore.settings?.whatsappNumber || selectedStore.ownerPhone
                      ).replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3.5 py-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold text-xs flex items-center justify-center gap-1.5 transition-all active:scale-95 shadow-xs"
                      title="Contactar directo por WhatsApp"
                    >
                      <Phone className="w-4 h-4 text-emerald-500" />
                      <span className="hidden sm:inline">WhatsApp</span>
                    </a>
                  )}

                  {/* Botón Principal: VISITAR TIENDA */}
                  <Link
                    to={`/pati/${selectedStore.slug || selectedStore.id}`}
                    className="flex-1 sm:flex-initial"
                  >
                    <Button
                      size="default"
                      className="w-full sm:w-auto h-11 px-5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 active:scale-95 transition-all"
                    >
                      <StoreIcon className="w-4 h-4" />
                      <span>Visitar Tienda</span>
                      <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                    </Button>
                  </Link>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
