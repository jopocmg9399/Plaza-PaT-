import React, { useState, useEffect, useMemo } from 'react';
import { collection, query, getDocs, limit, where } from 'firebase/firestore';
import { db } from '../../firebase';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { 
  Search, 
  Package, 
  MapPin, 
  Store as StoreIcon, 
  Phone, 
  ExternalLink, 
  Filter, 
  SlidersHorizontal, 
  TrendingDown, 
  Boxes, 
  Sparkles, 
  RefreshCw,
  ShoppingBag,
  ArrowUpDown,
  Tag,
  CheckCircle2,
  WifiOff,
  CloudDownload,
  Zap,
  Database,
  Navigation,
  Loader2
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { getAllStoresFromOfflineCache, getProductsFromOfflineCache } from '../../utils/offlineCache';
import { useDataSaver } from '../../context/DataSaverContext';
import { CUBA_PROVINCES } from '../../utils/cubaLocations';
import {
  GeographicZone,
  CUBAN_ZONES,
  getMunicipalitiesForProvince,
  findProvinceForMunicipality,
  resolveStoreCoordinates,
  calculateDistanceKm
} from '../../utils/geoSearch';
import PlatformLogo from '../PlatformLogo';
import { cn, normalizeSearchText, matchesSearchTokens } from '../../lib/utils';
import { toast } from 'sonner';

interface EnrichedProduct {
  id: string;
  name: string;
  description?: string;
  price: number;
  cost?: number;
  currency: string;
  category?: string;
  stock: number;
  image?: string;
  storeId: string;
  storeName?: string;
  storeSlug?: string;
  storePhone?: string;
  province?: string;
  municipality?: string;
  locality?: string;
  distanceKm?: number | null;
  stockType?: 'own' | 'consignment';
  packagingOptions?: any[];
  wholesaleTiers?: any[];
}

const QUICK_SEARCH_CHIPS = [
  'Arroz',
  'Aceite',
  'Pollo',
  'Café',
  'Cerveza',
  'Detergente',
  'Refresco',
  'Frijoles',
  'Harina',
  'Leche',
  'Azúcar',
  'Jabón'
];

export default function GlobalExplorer() {
  const navigate = useNavigate();
  const { 
    isOnline, 
    isDataSaverEnabled, 
    cachedMarketProducts, 
    syncMarketCatalog, 
    downloadCatalogForOffline, 
    openOfflineModal,
    isSyncing,
    lastSyncTime
  } = useDataSaver();

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedZone, setSelectedZone] = useState<GeographicZone>('all');
  const [selectedProvince, setSelectedProvince] = useState<string>('Todas');
  const [selectedMunicipality, setSelectedMunicipality] = useState<string>('Todos');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todas');
  const [onlyWholesale, setOnlyWholesale] = useState(false);
  const [onlyInStock, setOnlyInStock] = useState(true);
  const [sortBy, setSortBy] = useState<'price_asc' | 'price_desc' | 'stock_desc' | 'name_asc' | 'distance_asc'>('price_asc');
  const [minPrice, setMinPrice] = useState<string>('');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [userGpsCoords, setUserGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [isLocatingGps, setIsLocatingGps] = useState(false);

  // Instantly seed with cached market products for 0ms loading
  const [allProducts, setAllProducts] = useState<EnrichedProduct[]>(() => {
    return (cachedMarketProducts as any[]) || [];
  });
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(lastSyncTime);

  // Reactive synchronization with DataSaver cache
  useEffect(() => {
    if (cachedMarketProducts && cachedMarketProducts.length > 0) {
      setAllProducts(cachedMarketProducts as any[]);
      if (lastSyncTime) setLastUpdated(lastSyncTime);
    }
  }, [cachedMarketProducts, lastSyncTime]);

  // Load products and store metadata using robust multi-layered cache
  const loadMarketplaceCatalog = async (showToast = true) => {
    try {
      setLoading(true);
      if (showToast) {
        toast.info('Actualizando precios y productos del mercado...', {
          description: 'Consultando la base de datos de tiendas en tiempo real.'
        });
      }
      const res = await syncMarketCatalog(true);
      if (res.success) {
        if (showToast) {
          toast.success('¡Mercado actualizado con éxito!', {
            description: `${res.count} productos listos para explorar.`
          });
        }
      }
      setLastUpdated(new Date());
    } catch (e) {
      console.warn('Uso de catálogo en memoria offline:', e);
      if (showToast) {
        toast.error('No se pudo actualizar el mercado', {
          description: 'Mostrando productos guardados en memoria local.'
        });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (allProducts.length === 0) {
      loadMarketplaceCatalog(false);
    }
  }, []);

  // Synthetic stores from active catalog products for municipality lookup
  const catalogStoresForGeo = useMemo(() => {
    const map = new Map<string, any>();
    allProducts.forEach((p) => {
      if (p.storeId && !map.has(p.storeId)) {
        map.set(p.storeId, {
          id: p.storeId,
          name: p.storeName || '',
          location: {
            province: p.province || '',
            municipality: p.municipality || '',
            locality: p.locality || ''
          }
        });
      }
    });
    return Array.from(map.values());
  }, [allProducts]);

  const availableMunicipalities = useMemo(() => {
    return ['Todos', ...getMunicipalitiesForProvince(selectedProvince, catalogStoresForGeo)];
  }, [selectedProvince, catalogStoresForGeo]);

  const handleToggleGpsNearMe = () => {
    if (userGpsCoords) {
      setUserGpsCoords(null);
      if (sortBy === 'distance_asc') setSortBy('price_asc');
      return;
    }
    if (!navigator.geolocation) {
      toast.error('Tu navegador no soporta geolocalización.');
      return;
    }
    setIsLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setSortBy('distance_asc');
        setIsLocatingGps(false);
        toast.success('Ubicación activada: priorizando productos más cercanos');
      },
      () => {
        setIsLocatingGps(false);
        toast.error('No se pudo obtener tu ubicación. Usa el filtro de provincia y municipio.');
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  };

  // Filter and sort products
  const filteredProducts = useMemo(() => {
    let result: EnrichedProduct[] = allProducts.map((p) => {
      if (!userGpsCoords) return p;
      const coords = resolveStoreCoordinates({
        location: {
          province: p.province || '',
          municipality: p.municipality || '',
          locality: p.locality || ''
        }
      });
      const dist = coords
        ? calculateDistanceKm(userGpsCoords.lat, userGpsCoords.lng, coords.lat, coords.lng)
        : null;
      return { ...p, distanceKm: dist };
    });

    // Text search (accent-insensitive multi-token supporting product + municipality/province)
    if (searchTerm.trim()) {
      result = result.filter((p) =>
        matchesSearchTokens([
          p.name,
          p.category,
          p.description,
          p.storeName,
          p.province,
          p.municipality,
          p.locality
        ], searchTerm)
      );
    }

    // Zone filter
    if (selectedZone !== 'all' && selectedZone !== 'nearby') {
      const allowedProvs = (CUBAN_ZONES[selectedZone]?.provinces || []).map((prov) =>
        normalizeSearchText(prov)
      );
      result = result.filter((p) => allowedProvs.includes(normalizeSearchText(p.province || '')));
    }

    // Province filter (accent- and case-insensitive)
    if (selectedProvince !== 'Todas') {
      const targetProv = normalizeSearchText(selectedProvince);
      result = result.filter((p) => normalizeSearchText(p.province || '') === targetProv);
    }

    // Municipality filter
    if (selectedMunicipality !== 'Todos') {
      const targetMuni = normalizeSearchText(selectedMunicipality);
      result = result.filter((p) => {
        const pMuni = normalizeSearchText(p.municipality || '');
        const pLoc = normalizeSearchText(p.locality || '');
        return pMuni === targetMuni || (Boolean(pLoc) && pLoc === targetMuni);
      });
    }

    // Category filter
    if (selectedCategory !== 'Todas') {
      result = result.filter((p) => normalizeSearchText(p.category || '') === normalizeSearchText(selectedCategory));
    }

    // Only in stock
    if (onlyInStock) {
      result = result.filter((p) => p.stock > 0);
    }

    // Only wholesale
    if (onlyWholesale) {
      result = result.filter((p) => {
        const hasBaseTiers = p.wholesaleTiers && p.wholesaleTiers.length > 0;
        const hasPackTiers = p.packagingOptions?.some(
          (po: any) => po.wholesaleTiers && po.wholesaleTiers.length > 0
        );
        const hasPackaging = p.packagingOptions && p.packagingOptions.length > 0;
        return hasBaseTiers || hasPackTiers || hasPackaging;
      });
    }

    // Price range
    const minVal = minPrice ? parseFloat(minPrice) : null;
    const maxVal = maxPrice ? parseFloat(maxPrice) : null;
    if (minVal !== null && !isNaN(minVal)) {
      result = result.filter((p) => p.price >= minVal);
    }
    if (maxVal !== null && !isNaN(maxVal)) {
      result = result.filter((p) => p.price <= maxVal);
    }

    // Sorting
    result.sort((a, b) => {
      if (sortBy === 'distance_asc') {
        const da = a.distanceKm ?? Number.POSITIVE_INFINITY;
        const db = b.distanceKm ?? Number.POSITIVE_INFINITY;
        if (da !== db) return da - db;
        return a.price - b.price;
      }
      if (sortBy === 'price_asc') return a.price - b.price;
      if (sortBy === 'price_desc') return b.price - a.price;
      if (sortBy === 'stock_desc') return b.stock - a.stock;
      if (sortBy === 'name_asc') return a.name.localeCompare(b.name);
      return 0;
    });

    return result;
  }, [
    allProducts,
    searchTerm,
    selectedZone,
    selectedProvince,
    selectedMunicipality,
    selectedCategory,
    onlyInStock,
    onlyWholesale,
    minPrice,
    maxPrice,
    sortBy,
    userGpsCoords
  ]);

  // Unique categories list
  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    allProducts.forEach((p) => {
      if (p.category && p.category.trim()) set.add(p.category.trim());
    });
    return ['Todas', ...Array.from(set)];
  }, [allProducts]);

  // Stats calculation
  const marketStats = useMemo(() => {
    if (filteredProducts.length === 0) return null;
    const prices = filteredProducts.map((p) => p.price).filter((pr) => pr > 0);
    const avgPrice = prices.length > 0 ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length) : 0;
    const minP = prices.length > 0 ? Math.min(...prices) : 0;
    const maxP = prices.length > 0 ? Math.max(...prices) : 0;
    const storesCount = new Set(filteredProducts.map((p) => p.storeId)).size;

    return {
      avgPrice,
      minP,
      maxP,
      storesCount,
    };
  }, [filteredProducts]);

  const handleQuickChip = (term: string) => {
    setSearchTerm(term);
  };

  const handleOrderWhatsApp = (prod: EnrichedProduct) => {
    const phone = prod.storePhone?.replace(/[^0-9]/g, '') || '';
    const cleanPhone = phone.startsWith('53') ? phone : `53${phone}`;
    const text = encodeURIComponent(
      `¡Hola! Vi el producto "${prod.name}" a $${prod.price.toLocaleString()} ${prod.currency} en el catálogo de "${prod.storeName}". ¿Tienen disponibilidad para entrega?`
    );
    window.open(`https://wa.me/${cleanPhone || '5354661605'}?text=${text}`, '_blank');
  };

  return (
    <div className="space-y-6">
      {/* Platform Header with strictly compliant [ LOGO ] */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <PlatformLogo size="sm" showSubtitle={false} />
            <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 text-xs font-bold">
              Buscador Nacional
            </Badge>
          </div>
          <h1 className="text-2xl font-black tracking-tight text-foreground">
            Buscador Global de Productos y Precios
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Explora el inventario en tiempo real de todas las tiendas de Cuba, compara escalas mayoristas y localiza existencias.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <Button
            variant="outline"
            size="sm"
            onClick={openOfflineModal}
            className="rounded-xl text-xs font-bold gap-1.5 h-9 border-amber-500/30 text-amber-700 dark:text-amber-300 bg-amber-500/5 hover:bg-amber-500/15"
          >
            {!isOnline ? (
              <WifiOff className="w-3.5 h-3.5 text-rose-500" />
            ) : isDataSaverEnabled ? (
              <Zap className="w-3.5 h-3.5 text-amber-500" />
            ) : (
              <Database className="w-3.5 h-3.5 text-emerald-500" />
            )}
            <span>{isOnline ? 'Ahorro / Offline' : 'Modo Offline'}</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={downloadCatalogForOffline}
            disabled={isSyncing}
            className="rounded-xl text-xs font-bold gap-1.5 h-9 hidden md:flex"
            title="Guardar catálogo completo en el navegador para consultar sin internet"
          >
            <CloudDownload className={cn("w-3.5 h-3.5 text-emerald-600", isSyncing && "animate-bounce")} />
            <span>{isSyncing ? 'Guardando...' : 'Descargar Catálogo'}</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => loadMarketplaceCatalog(true)}
            disabled={loading || isSyncing}
            className="rounded-xl text-xs font-bold gap-1.5 h-9"
          >
            <RefreshCw className={cn("w-3.5 h-3.5", (loading || isSyncing) && "animate-spin")} />
            {loading || isSyncing ? 'Actualizando...' : 'Refrescar Mercado'}
          </Button>
        </div>
      </div>

      {/* Offline & Data Saver notification banner in Global Explorer */}
      {(!isOnline || isDataSaverEnabled) && (
        <div className="rounded-2xl p-3.5 bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2.5">
            {!isOnline ? (
              <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
            ) : (
              <Zap className="w-4 h-4 text-amber-500 shrink-0" />
            )}
            <span>
              {!isOnline 
                ? `Estás buscando sin conexión. Mostrando ${allProducts.length} productos disponibles en la caché local.`
                : 'Modo Ahorro de Datos activo: optimizando el consumo de megas en las fotos y fichas de productos.'}
            </span>
          </div>
          <button
            type="button"
            onClick={openOfflineModal}
            className="text-xs font-bold underline shrink-0 hover:text-amber-950 dark:hover:text-white"
          >
            Gestionar caché
          </button>
        </div>
      )}

      {/* Main Search Bar & Quick Chips */}
      <div className="space-y-3 bg-card border border-border/80 rounded-2xl p-4 shadow-sm">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por producto, marca, tienda o municipio (ej: Aceite, Cristal, Plaza)..."
              className="pl-10 h-11 text-sm font-medium rounded-xl bg-background"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground font-bold px-1.5 py-0.5 rounded bg-muted"
              >
                Limpiar
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            <select
              value={selectedProvince}
              onChange={(e) => {
                setSelectedProvince(e.target.value);
                setSelectedMunicipality('Todos');
              }}
              aria-label="Filtrar por provincia"
              className="h-11 px-3 rounded-xl border border-input bg-background font-bold text-xs whitespace-nowrap"
            >
              <option value="Todas">Toda Cuba</option>
              {CUBA_PROVINCES.map((prov) => (
                <option key={prov} value={prov}>
                  {prov}
                </option>
              ))}
            </select>

            <select
              value={selectedMunicipality}
              onChange={(e) => {
                const muni = e.target.value;
                setSelectedMunicipality(muni);
                if (muni !== 'Todos' && selectedProvince === 'Todas') {
                  const inferred = findProvinceForMunicipality(muni, catalogStoresForGeo);
                  if (inferred) setSelectedProvince(inferred);
                }
              }}
              aria-label="Filtrar por municipio"
              className="h-11 px-3 rounded-xl border border-input bg-background font-bold text-xs whitespace-nowrap max-w-[175px]"
            >
              {availableMunicipalities.map((muni) => (
                <option key={muni} value={muni}>
                  {muni === 'Todos' ? 'Todos municipios' : muni}
                </option>
              ))}
            </select>

            <Button
              type="button"
              variant={userGpsCoords ? 'default' : 'outline'}
              onClick={handleToggleGpsNearMe}
              disabled={isLocatingGps}
              className={cn(
                'rounded-xl h-11 px-3 gap-1.5 font-bold text-xs whitespace-nowrap shrink-0',
                userGpsCoords && 'bg-emerald-600 hover:bg-emerald-700 text-white'
              )}
              title="Ordenar productos por cercanía GPS"
            >
              {isLocatingGps ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Navigation className="w-4 h-4" />
              )}
              <span>{userGpsCoords ? 'GPS Activo' : 'Cerca de mí'}</span>
            </Button>

            <Button
              type="button"
              variant={showAdvancedFilters ? 'default' : 'outline'}
              onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
              className="rounded-xl h-11 px-4 gap-2 font-bold text-xs whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Filtros</span>
              {(selectedZone !== 'all' || selectedProvince !== 'Todas' || selectedMunicipality !== 'Todos' || selectedCategory !== 'Todas' || onlyWholesale || minPrice || maxPrice || userGpsCoords) && (
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
              )}
            </Button>
          </div>
        </div>

        {/* Quick Tag Chips for rapid search */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
          <span className="text-[11px] font-bold text-muted-foreground uppercase shrink-0 mr-1 flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-amber-500" /> Populares:
          </span>
          {QUICK_SEARCH_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => handleQuickChip(chip)}
              className={cn(
                "px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 transition-all border",
                searchTerm.toLowerCase() === chip.toLowerCase()
                  ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                  : "bg-muted/50 hover:bg-muted text-foreground border-border/60"
              )}
            >
              {chip}
            </button>
          ))}
        </div>

        {/* Advanced Filters Drawer/Box */}
        {showAdvancedFilters && (
          <div className="pt-3 mt-3 border-t border-border grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 animate-in fade-in duration-150">
            {/* Geographic Zone selector */}
            <div>
              <label className="text-[11px] font-bold text-muted-foreground uppercase flex items-center gap-1">
                <MapPin className="w-3 h-3" /> Región de Cuba
              </label>
              <select
                value={selectedZone}
                onChange={(e) => {
                  setSelectedZone(e.target.value as GeographicZone);
                  setSelectedProvince('Todas');
                  setSelectedMunicipality('Todos');
                }}
                className="w-full h-9 px-2.5 mt-1 rounded-xl border border-input bg-background font-bold text-xs"
              >
                <option value="all">Todo el país</option>
                <option value="occidente">{CUBAN_ZONES.occidente.name}</option>
                <option value="centro">{CUBAN_ZONES.centro.name}</option>
                <option value="oriente">{CUBAN_ZONES.oriente.name}</option>
              </select>
            </div>

            {/* Category selector */}
            <div>
              <label className="text-[11px] font-bold text-muted-foreground uppercase flex items-center gap-1">
                <Tag className="w-3 h-3" /> Categoría
              </label>
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="w-full h-9 px-2.5 mt-1 rounded-xl border border-input bg-background font-bold text-xs"
              >
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Price range */}
            <div>
              <label className="text-[11px] font-bold text-muted-foreground uppercase">
                Rango Precio (CUP)
              </label>
              <div className="grid grid-cols-2 gap-1.5 mt-1">
                <Input
                  type="number"
                  placeholder="Mín"
                  value={minPrice}
                  onChange={(e) => setMinPrice(e.target.value)}
                  className="h-9 text-xs rounded-xl"
                />
                <Input
                  type="number"
                  placeholder="Máx"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  className="h-9 text-xs rounded-xl"
                />
              </div>
            </div>

            {/* Sort by */}
            <div>
              <label className="text-[11px] font-bold text-muted-foreground uppercase flex items-center gap-1">
                <ArrowUpDown className="w-3 h-3" /> Ordenar por
              </label>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="w-full h-9 px-2.5 mt-1 rounded-xl border border-input bg-background font-bold text-xs"
              >
                <option value="price_asc">Menor precio primero</option>
                <option value="price_desc">Mayor precio primero</option>
                {userGpsCoords && <option value="distance_asc">Más cercanos primero (GPS)</option>}
                <option value="stock_desc">Mayor stock disponible</option>
                <option value="name_asc">Nombre (A - Z)</option>
              </select>
            </div>

            {/* Checkbox toggles */}
            <div className="sm:col-span-2 md:col-span-4 flex flex-wrap items-center gap-4 pt-1">
              <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-foreground">
                <input
                  type="checkbox"
                  checked={onlyInStock}
                  onChange={(e) => setOnlyInStock(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-border"
                />
                <span>Solo productos con stock disponible</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-foreground">
                <input
                  type="checkbox"
                  checked={onlyWholesale}
                  onChange={(e) => setOnlyWholesale(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-border"
                />
                <span className="flex items-center gap-1">
                  <Boxes className="w-3.5 h-3.5 text-blue-600" />
                  Solo con precios mayoristas / empaques (Caja, Bulto)
                </span>
              </label>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSelectedZone('all');
                  setSelectedProvince('Todas');
                  setSelectedMunicipality('Todos');
                  setSelectedCategory('Todas');
                  setMinPrice('');
                  setMaxPrice('');
                  setOnlyWholesale(false);
                  setOnlyInStock(true);
                  setUserGpsCoords(null);
                  setSortBy('price_asc');
                }}
                className="text-xs text-muted-foreground hover:text-foreground h-7 ml-auto"
              >
                Restablecer Filtros
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Market Benchmark Banner if results exist */}
      {marketStats && filteredProducts.length > 0 && (
        <div className="bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="font-medium text-foreground">
              Se encontraron <strong className="font-bold text-emerald-600 dark:text-emerald-400">{filteredProducts.length}</strong> ofertas en <strong className="font-bold text-foreground">{marketStats.storesCount}</strong> tiendas de Cuba.
            </span>
          </div>

          <div className="flex items-center gap-3 text-[11px] text-muted-foreground font-semibold">
            <span>Precio Promedio: <strong className="text-foreground">${marketStats.avgPrice.toLocaleString()} CUP</strong></span>
            <span>Rango: <strong className="text-foreground">${marketStats.minP.toLocaleString()} - ${marketStats.maxP.toLocaleString()} CUP</strong></span>
          </div>
        </div>
      )}

      {/* Results Grid */}
      {loading ? (
        <div className="text-center py-20 bg-card border border-border rounded-2xl">
          <RefreshCw className="w-8 h-8 text-emerald-600 animate-spin mx-auto mb-3" />
          <p className="text-base font-bold text-foreground">Buscando productos en toda la red de tiendas...</p>
          <p className="text-xs text-muted-foreground mt-1">Conectando inventarios locales y bases de datos regionales.</p>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="text-center py-16 bg-muted/20 border-2 border-dashed border-border rounded-2xl p-6">
          <Package className="w-12 h-12 text-muted-foreground/40 mx-auto mb-2" />
          <h3 className="text-base font-bold text-foreground">No encontramos productos coincidentes</h3>
          <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
            Prueba a buscar con otro término, elimina el filtro de provincia o busca términos más generales como "arroz", "aceite" o "cerveza".
          </p>
          <div className="flex items-center justify-center gap-2 mt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchTerm('');
                setSelectedZone('all');
                setSelectedProvince('Todas');
                setSelectedMunicipality('Todos');
                setSelectedCategory('Todas');
                setOnlyWholesale(false);
                setUserGpsCoords(null);
              }}
              className="rounded-xl text-xs font-bold"
            >
              Ver Todo el Catálogo
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProducts.map((prod) => {
            const hasPackaging = prod.packagingOptions && prod.packagingOptions.length > 0;
            const hasWholesaleTiers =
              (prod.wholesaleTiers && prod.wholesaleTiers.length > 0) ||
              prod.packagingOptions?.some((po: any) => po.wholesaleTiers && po.wholesaleTiers.length > 0);

            return (
              <Card
                key={prod.id}
                className="overflow-hidden border border-border bg-card shadow-sm hover:shadow-md transition-shadow rounded-2xl flex flex-col justify-between group"
              >
                <CardContent className="p-4 space-y-3">
                  {/* Top Store Info & Location */}
                  <div className="flex items-center justify-between gap-2 text-[11px] pb-2 border-b border-border/70 text-muted-foreground">
                    <div className="flex items-center gap-1.5 truncate max-w-[175px]">
                      <StoreIcon className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="font-bold text-foreground truncate">{prod.storeName}</span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 text-[10px] font-semibold tabular-nums">
                      <MapPin className="w-3 h-3 text-rose-500 shrink-0" />
                      <span className="truncate max-w-[120px]">
                        {prod.municipality ? `${prod.municipality}, ` : ''}{prod.province || 'Cuba'}
                      </span>
                      {typeof prod.distanceKm === 'number' && (
                        <span className="text-emerald-600 dark:text-emerald-400 font-black">
                          · {prod.distanceKm} km
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Product Header (Image + Title) */}
                  <div className="flex items-start gap-3">
                    <div className="w-16 h-16 rounded-xl bg-muted border border-border/80 overflow-hidden flex items-center justify-center shrink-0">
                      {prod.image ? (
                        <img
                          src={prod.image}
                          alt={prod.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          onError={(e) => {
                            (e.currentTarget as HTMLElement).style.display = 'none';
                          }}
                        />
                      ) : (
                        <Package className="w-7 h-7 text-muted-foreground/50" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <h4 className="font-bold text-foreground text-sm leading-tight line-clamp-2">
                        {prod.name}
                      </h4>

                      <div className="flex flex-wrap items-center gap-1 mt-1">
                        <span className="text-[10px] uppercase font-bold text-muted-foreground px-1.5 py-0.5 bg-muted rounded">
                          {prod.category || 'General'}
                        </span>

                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[9px] font-bold px-1.5 py-0.5",
                            prod.stock > 0
                              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20"
                              : "bg-rose-500/10 text-rose-700 border-rose-500/20"
                          )}
                        >
                          {prod.stock > 0 ? `${prod.stock} u. disp.` : 'Agotado'}
                        </Badge>
                      </div>
                    </div>
                  </div>

                  {/* Pricing Display */}
                  <div className="pt-2 border-t border-border/70 flex items-baseline justify-between">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                        Precio Detalle
                      </span>
                      <span className="text-lg font-black text-emerald-600 dark:text-emerald-400">
                        ${prod.price.toLocaleString()} {prod.currency || 'CUP'}
                      </span>
                    </div>

                    {prod.stockType === 'consignment' && (
                      <Badge className="bg-purple-500/10 text-purple-600 border-purple-500/20 text-[10px] font-bold">
                        Consignación
                      </Badge>
                    )}
                  </div>

                  {/* Packaging / Wholesale options chips */}
                  {hasPackaging && (
                    <div className="space-y-1 pt-1">
                      <span className="text-[10px] font-bold text-muted-foreground uppercase flex items-center gap-1">
                        <Boxes className="w-3 h-3 text-emerald-600" />
                        Empaques disponibles:
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {prod.packagingOptions?.map((opt: any) => (
                          <Badge
                            key={opt.id}
                            variant="outline"
                            className="text-[10px] font-semibold bg-background border-border"
                          >
                            {opt.name} x{opt.quantity} (${(prod.price * opt.quantity).toLocaleString()})
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {hasWholesaleTiers && (
                    <div className="pt-1">
                      <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 flex items-center gap-1">
                        <TrendingDown className="w-3 h-3" />
                        Descuentos por volumen disponibles
                      </span>
                    </div>
                  )}
                </CardContent>

                {/* Card Actions Footer */}
                <div className="p-3 bg-muted/25 border-t border-border flex items-center justify-between gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const target = prod.storeSlug || prod.storeId;
                      if (target) navigate(`/store/${target}`);
                    }}
                    className="flex-1 rounded-xl text-xs font-bold h-8 gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Ver en Tienda
                  </Button>

                  <Button
                    size="sm"
                    onClick={() => handleOrderWhatsApp(prod)}
                    className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold h-8 gap-1 shadow-sm"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Consultar
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
