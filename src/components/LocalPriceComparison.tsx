import React, { useState, useEffect, useMemo } from 'react';
import { 
  Scale, 
  Search, 
  Store as StoreIcon, 
  TrendingDown, 
  TrendingUp, 
  DollarSign, 
  MapPin, 
  ShoppingCart, 
  Sparkles, 
  ChevronRight, 
  ExternalLink, 
  ArrowUpDown, 
  Filter, 
  BarChart3, 
  LayoutGrid, 
  Table as TableIcon, 
  Tag, 
  Percent, 
  Award, 
  CheckCircle2, 
  AlertCircle, 
  MessageCircle,
  HelpCircle,
  Package,
  Layers,
  Flame,
  Info
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  ReferenceLine, 
  Cell,
  Legend
} from 'recharts';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { PaTiEmblem } from './PlatformLogo';
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription 
} from "@/components/ui/dialog";
import { Product, Store, Currency } from '../types';
import { deduplicateProducts, deduplicateStores, getCanonicalStoreKey } from '../utils/productDeduplication';
import { normalizeOfficialDemoStore, normalizeOfficialDemoCatalogProducts } from '../data/trialStoreData';
import { db } from '../firebase';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { getProxyImageUrl, cleanPackagingName, normalizeSearchText, matchesSearchTokens } from '../lib/utils';
import { isStoreDeleted } from '../utils/offlineCache';
import {
  matchesStoreGeoFilter,
  getMunicipalitiesForProvince,
  findProvinceForMunicipality
} from '../utils/geoSearch';
import { useCart } from '../hooks/useCart';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'motion/react';
import OptimizedImage from './OptimizedImage';

interface LocalPriceComparisonProps {
  initialCategory?: string;
  initialProvince?: string;
  initialMunicipality?: string;
  className?: string;
  stores?: Store[];
  products?: Product[];
  isDialog?: boolean;
  isOpen?: boolean;
  onClose?: () => void;
}

const CATEGORY_PRESETS = [
  { id: 'all', name: 'Todas las Categorías', icon: '🛒' },
  { id: 'alimentos', name: 'Alimentos y Víveres', icon: '🥖', keywords: ['alimento', 'viveres', 'grano', 'arroz', 'aceite', 'azucar', 'frijol', 'pasta', 'harina', 'sal', 'conserva', 'enlatado'] },
  { id: 'carnes', name: 'Carnes y Embutidos', icon: '🥩', keywords: ['carne', 'pollo', 'cerdo', 'res', 'embutido', 'jamon', 'salchicha', 'hamburguesa', 'bacon', 'tocino', 'pescado', 'marisco'] },
  { id: 'bebidas', name: 'Bebidas y Refrescos', icon: '🥤', keywords: ['bebida', 'refresco', 'cerveza', 'malta', 'jugo', 'agua', 'vino', 'ron', 'whisky', 'coctel', 'tukola', 'cristal', 'bucanero'] },
  { id: 'lacteos', name: 'Lácteos y Huevos', icon: '🥛', keywords: ['lacteo', 'leche', 'queso', 'huevo', 'mantequilla', 'yogur', 'helado'] },
  { id: 'aseo', name: 'Aseo y Limpieza', icon: '🧼', keywords: ['aseo', 'limpieza', 'jabon', 'detergente', 'champu', 'pasta', 'desinfectante', 'cloro', 'papel', 'suavizante', 'esponja', 'colonia', 'crema'] },
  { id: 'panaderia', name: 'Panadería y Dulces', icon: '🍰', keywords: ['pan', 'dulce', 'galleta', 'bizcocho', 'torta', 'panaderia', 'reposteria', 'chocolate', 'caramelo'] },
  { id: 'electronica', name: 'Electrónica y Hogar', icon: '📱', keywords: ['electronica', 'hogar', 'bombillo', 'cable', 'cargador', 'celular', 'ventilador', 'bateria', 'electrodomestico'] },
  { id: 'ferreteria', name: 'Ferretería y Útiles', icon: '🛠️', keywords: ['ferreteria', 'herramienta', 'tornillo', 'pintura', 'tuber', 'electric', 'utiles'] }
];

const POPULAR_SEARCH_KEYWORDS = [
  'Aceite', 'Pollo', 'Arroz', 'Detergente', 'Refresco', 'Cerveza', 'Café', 'Huevos', 'Leche', 'Jabón', 'Azúcar', 'Queso'
];

const CHART_COLORS = [
  '#10b981', // Emerald (best price)
  '#06b6d4', // Cyan
  '#3b82f6', // Blue
  '#6366f1', // Indigo
  '#8b5cf6', // Purple
  '#ec4899', // Pink
  '#f59e0b', // Amber
  '#f97316', // Orange
  '#ef4444', // Red
];

const COMPARISON_STOP_WORDS = new Set([
  'de', 'del', 'la', 'el', 'los', 'las', 'en', 'con', 'para', 'por', 'sin', 'al', 'y',
  'extra', 'especial', 'especiales', 'blanco', 'criollo', 'criolla', 'cubano', 'cubana',
  'nacional', 'local', 'fresco', 'fresca', 'comestible', 'refinado', 'refinada', 'girasol',
  'soya', 'polvo', 'liquido', 'concentrado', 'concentrada', 'bolsa', 'paquete', 'lata',
  'botella', 'frasco', 'caja', 'sobre', 'tipo', 'grado', 'seleccionado', 'seleccionada',
  'clasico', 'clasica', 'neutro', 'neutra', 'cremoso', 'cremosa', 'aloe', 'vera',
  'tocador', 'bano', 'personal', 'unidad', 'unidades', 'puro', 'pura', 'natural'
]);

// Helper: Normalize product grouping key across stores (aligning units & stripping marketing adjectives, separated by currency)
function getProductGroupKey(name: string, currency: string = 'CUP'): string {
  const clean = (name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(\d+)\s*(kilogramos?|kilos?|kg)\b/gi, '$1kg')
    .replace(/(\d+)\s*(gramos?|grs?|g)\b/gi, '$1g')
    .replace(/(\d+)\s*(litros?|lts?|lt|l)\b/gi, '$1l')
    .replace(/(\d+)\s*(mililitros?|mls?|ml)\b/gi, '$1ml')
    .replace(/(\d+)\s*(libras?|lbs?|lb)\b/gi, '$1lb')
    .replace(/(\d+)\s*(onzas?|oz)\b/gi, '$1oz')
    .replace(/(\d+)\s*(unidades?|uds?|u)\b/gi, '$1u')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) return `item__${currency}`;

  let tokens = clean
    .split(/\s+/)
    .filter((t) => (t.length > 1 || /^\d/.test(t)) && !COMPARISON_STOP_WORDS.has(t));

  if (tokens.length === 0) {
    tokens = clean.split(/\s+/).filter((t) => t.length > 1);
  }

  // Group standard bath/toilet bar soaps (90g–150g) together across stores
  if (tokens.includes('jabon')) {
    tokens = tokens.map((t) => {
      const m = t.match(/^(\d+)g$/);
      if (m) {
        const grams = Number(m[1]);
        if (grams >= 80 && grams <= 180) return 'barra';
      }
      return t;
    });
  }

  const baseKey = tokens.slice(0, 4).join(' ') || clean;
  return `${baseKey}__${(currency || 'CUP').toUpperCase()}`;
}

export default function LocalPriceComparison({
  initialCategory = 'all',
  initialProvince = 'Todas',
  initialMunicipality = 'Todos',
  className = '',
  stores: propStores,
  products: propProducts,
  isDialog = false,
  isOpen = false,
  onClose
}: LocalPriceComparisonProps) {
  const { addItem } = useCart();
  const [internalStores, setInternalStores] = useState<Store[]>(propStores || []);
  const [internalProducts, setInternalProducts] = useState<Product[]>(propProducts || []);
  const [loading, setLoading] = useState(!propStores || !propProducts);

  // Filters and UI states
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  const [selectedProvince, setSelectedProvince] = useState<string>(initialProvince);
  const [selectedMunicipality, setSelectedMunicipality] = useState<string>(initialMunicipality);
  const [selectedCurrency, setSelectedCurrency] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [comparisonScope, setComparisonScope] = useState<'all' | 'multi_only' | 'single_only'>('all');
  const [sortBy, setSortBy] = useState<'savings' | 'price_asc' | 'price_desc' | 'stores_count'>('savings');
  const [viewMode, setViewMode] = useState<'cards' | 'chart' | 'table'>('cards');
  const [selectedGroupForDetail, setSelectedGroupForDetail] = useState<any | null>(null);

  useEffect(() => {
    setSelectedProvince(initialProvince);
  }, [initialProvince]);

  useEffect(() => {
    setSelectedMunicipality(initialMunicipality);
  }, [initialMunicipality]);

  // Sync external stores/products when provided
  useEffect(() => {
    if (propStores) setInternalStores(propStores);
  }, [propStores]);

  useEffect(() => {
    if (propProducts) setInternalProducts(propProducts);
  }, [propProducts]);

  // Firestore real-time listener + Express API fallback if data not passed as props
  useEffect(() => {
    if (propStores && propProducts) {
      setLoading(false);
      return;
    }

    let isMounted = true;
    setLoading(true);

    // Fetch authoritative server stores & market products for fresh/offline-tolerant sessions
    Promise.all([
      fetch('/api/stores', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null),
      fetch('/api/market-products', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null)
    ]).then(([srvStores, srvProds]) => {
      if (!isMounted) return;
      let cleanStores: Store[] = [];
      if (Array.isArray(srvStores)) {
        cleanStores = deduplicateStores(
          srvStores
            .map((s: Store) => normalizeOfficialDemoStore(s))
            .filter((s: Store) => s?.id && !isStoreDeleted(s) && s.active !== false && s.status !== 'suspended' && s.status !== 'disabled')
        );
        if (cleanStores.length > 0) {
          setInternalStores(prev => {
            const map = new Map<string, Store>();
            prev.forEach(s => map.set(s.id, s));
            cleanStores.forEach(s => map.set(s.id, s));
            return deduplicateStores(Array.from(map.values()));
          });
        }
      }
      if (Array.isArray(srvProds)) {
        const cleanProds = deduplicateProducts(
          normalizeOfficialDemoCatalogProducts(
            srvProds.filter((p: Product) => p?.id && !isStoreDeleted(p.storeId))
          ),
          cleanStores
        );
        if (cleanProds.length > 0) {
          setInternalProducts(prev => {
            const map = new Map<string, Product>();
            prev.forEach(p => map.set(p.id, p));
            cleanProds.forEach(p => map.set(p.id, p));
            return deduplicateProducts(
              normalizeOfficialDemoCatalogProducts(Array.from(map.values())),
              cleanStores
            );
          });
        }
      }
      setLoading(false);
    }).catch(() => {
      if (isMounted) setLoading(false);
    });

    // 1. Fetch active stores from Firestore
    const qStores = query(collection(db, 'stores'), where('active', '==', true));
    const unsubStores = onSnapshot(qStores, (snap) => {
      if (!isMounted) return;
      const storeList = deduplicateStores(
        snap.docs
          .map(doc => normalizeOfficialDemoStore({ id: doc.id, ...doc.data() } as Store))
          .filter(s => !isStoreDeleted(s.id) && s.active !== false && s.status !== 'suspended' && s.status !== 'disabled')
      );
      if (storeList.length > 0) {
        setInternalStores(prev => {
          const map = new Map<string, Store>();
          prev.forEach(s => map.set(s.id, s));
          storeList.forEach(s => map.set(s.id, s));
          return deduplicateStores(Array.from(map.values()));
        });
      }
    }, (err) => console.error("Error fetching stores for price comparison:", err));

    // 2. Fetch active products from Firestore
    const qProducts = query(collection(db, 'products'), where('active', '==', true));
    const unsubProducts = onSnapshot(qProducts, (snap) => {
      if (!isMounted) return;
      const liveProds = normalizeOfficialDemoCatalogProducts(
        snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Product))
      );
      setInternalProducts(prev => {
        const map = new Map<string, Product>();
        prev.forEach(p => map.set(p.id, p));
        liveProds.forEach(p => map.set(p.id, p));
        return deduplicateProducts(normalizeOfficialDemoCatalogProducts(Array.from(map.values())));
      });
      setLoading(false);
    }, (err) => {
      console.error("Error fetching products for price comparison:", err);
      if (isMounted) setLoading(false);
    });

    return () => {
      isMounted = false;
      unsubStores();
      unsubProducts();
    };
  }, [propStores, propProducts]);

  const activeStoresList = useMemo(() => {
    return internalStores.filter(
      (s) => !isStoreDeleted(s.id) && s.active !== false && s.status !== 'suspended' && s.status !== 'disabled'
    );
  }, [internalStores]);

  // Map of stores by ID, slug, and canonical key for reliable lookup
  const storesById = useMemo(() => {
    const map = new Map<string, Store>();
    activeStoresList.forEach(s => {
      if (s.id) map.set(s.id, s);
      if (s.slug) map.set(s.slug, s);
      const canonical = getCanonicalStoreKey(s.id, activeStoresList);
      if (canonical && !map.has(canonical)) map.set(canonical, s);
    });
    return map;
  }, [activeStoresList]);

  const resolveStore = (storeId?: string | null): Store | undefined => {
    if (!storeId) return undefined;
    return (
      storesById.get(storeId) ||
      storesById.get(getCanonicalStoreKey(storeId, activeStoresList))
    );
  };

  // Available provinces list
  const availableProvinces = useMemo(() => {
    const set = new Set<string>();
    activeStoresList.forEach(s => {
      if (s.location?.province) set.add(s.location.province);
    });
    return ['Todas', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'es'))];
  }, [activeStoresList]);

  // Available municipalities list (contextual to province, or active-store municipalities if Todas)
  const availableMunicipalities = useMemo(() => {
    return ['Todos', ...getMunicipalitiesForProvince(selectedProvince, activeStoresList)];
  }, [selectedProvince, activeStoresList]);

  // Filter and group products across stores
  const allGroupedProducts = useMemo(() => {
    // 1. Filter products by active store and location
    const validProducts = deduplicateProducts(internalProducts, activeStoresList).filter(p => {
      if (p.active === false) return false;
      const store = resolveStore(p.storeId);
      if (!store) return false;

      // Geo filter (province + municipality normalized)
      if (!matchesStoreGeoFilter(store, { province: selectedProvince, municipality: selectedMunicipality })) {
        return false;
      }

      // Currency filter
      if (selectedCurrency !== 'ALL' && (p.currency || 'CUP') !== selectedCurrency) {
        return false;
      }

      // Category filter
      if (selectedCategory !== 'all') {
        const categoryPreset = CATEGORY_PRESETS.find(c => c.id === selectedCategory);
        if (categoryPreset && categoryPreset.keywords) {
          const textToMatch = normalizeSearchText(`${p.category || ''} ${p.name || ''} ${p.description || ''}`);
          const matchesKeyword = categoryPreset.keywords.some(kw => textToMatch.includes(kw));
          if (!matchesKeyword) return false;
        } else if (p.category && !normalizeSearchText(p.category).includes(normalizeSearchText(selectedCategory))) {
          return false;
        }
      }

      // Search Query filter (supports product + municipality/province tokens)
      if (searchQuery.trim()) {
        if (!matchesSearchTokens([
          p.name,
          p.category,
          p.description,
          store.name,
          store.location?.municipality,
          store.location?.province,
          store.location?.locality
        ], searchQuery)) {
          return false;
        }
      }

      return true;
    });

    // 2. Group products by normalized name + unit + currency
    const groupsMap = new Map<string, {
      groupKey: string;
      displayName: string;
      category: string;
      image?: string;
      items: {
        product: Product;
        store: Store;
        price: number;
        currency: string;
        stock: number;
      }[];
    }>();

    validProducts.forEach(prod => {
      const store = resolveStore(prod.storeId);
      if (!store) return;

      const prodCurrency = prod.currency || 'CUP';
      const groupKey = getProductGroupKey(prod.name, prodCurrency);
      
      if (!groupsMap.has(groupKey)) {
        groupsMap.set(groupKey, {
          groupKey,
          displayName: prod.name,
          category: prod.category || 'General',
          image: prod.image || prod.imageUrl,
          items: []
        });
      }

      const grp = groupsMap.get(groupKey)!;
      if (!grp.image && (prod.image || prod.imageUrl)) grp.image = prod.image || prod.imageUrl;
      if (prod.name.length < grp.displayName.length) {
        grp.displayName = prod.name;
      }

      grp.items.push({
        product: prod,
        store,
        price: Number(prod.price) || 0,
        currency: prodCurrency,
        stock: Number(prod.stock) || 0
      });
    });

    // 3. Transform groups into rich comparison objects with stats
    const processedGroups = Array.from(groupsMap.values()).map(grp => {
      const sortedItems = [...grp.items].sort((a, b) => a.price - b.price);
      const prices = sortedItems.map(i => i.price);
      
      const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
      const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;
      const sum = prices.reduce((a, b) => a + b, 0);
      const avgPrice = prices.length > 0 ? Math.round(sum / prices.length) : 0;
      
      const maxSavingsAmount = Math.max(0, maxPrice - minPrice);
      const maxSavingsPercent = maxPrice > 0 && maxSavingsAmount > 0 ? Math.round((maxSavingsAmount / maxPrice) * 100) : 0;
      
      const bestDealItem = sortedItems[0];
      const currency = grp.items[0]?.currency || 'CUP';
      const storeCount = new Set(sortedItems.map(i => getCanonicalStoreKey(i.store.id, activeStoresList))).size;

      return {
        ...grp,
        items: sortedItems,
        storeCount,
        minPrice,
        maxPrice,
        avgPrice,
        maxSavingsAmount,
        maxSavingsPercent,
        bestDeal: bestDealItem,
        currency
      };
    });

    const filtered = processedGroups.filter(g => g.items.length > 0);

    // 4. Sort groups according to selected criteria
    return filtered.sort((a, b) => {
      if (sortBy === 'savings') {
        if ((b.storeCount > 1) !== (a.storeCount > 1)) {
          return b.storeCount > 1 ? 1 : -1;
        }
        if (b.maxSavingsAmount !== a.maxSavingsAmount) {
          return b.maxSavingsAmount - a.maxSavingsAmount;
        }
        return b.storeCount - a.storeCount;
      }
      if (sortBy === 'stores_count') {
        if (b.storeCount !== a.storeCount) return b.storeCount - a.storeCount;
        return b.maxSavingsAmount - a.maxSavingsAmount;
      }
      if (sortBy === 'price_asc') {
        return a.minPrice - b.minPrice;
      }
      if (sortBy === 'price_desc') {
        return b.maxPrice - a.maxPrice;
      }
      return 0;
    });
  }, [internalProducts, activeStoresList, storesById, selectedCategory, selectedProvince, selectedMunicipality, selectedCurrency, searchQuery, sortBy]);

  const groupedProducts = useMemo(() => {
    if (comparisonScope === 'multi_only') {
      return allGroupedProducts.filter(g => g.storeCount > 1);
    }
    if (comparisonScope === 'single_only') {
      return allGroupedProducts.filter(g => g.storeCount === 1);
    }
    return allGroupedProducts;
  }, [allGroupedProducts, comparisonScope]);

  const multiStoreGroups = useMemo(
    () => groupedProducts.filter(g => g.storeCount > 1),
    [groupedProducts]
  );

  const singleStoreGroups = useMemo(
    () => groupedProducts.filter(g => g.storeCount === 1),
    [groupedProducts]
  );

  // Global Market Summary Stats for the filtered category/view
  const marketStats = useMemo(() => {
    let multiStoreCount = 0;
    let singleStoreCount = 0;
    let totalPotentialSavings = 0;
    const storeParticipations = new Set<string>();

    allGroupedProducts.forEach(g => {
      if (g.storeCount > 1) {
        multiStoreCount++;
        totalPotentialSavings += g.maxSavingsAmount;
      } else {
        singleStoreCount++;
      }
      g.items.forEach(i => storeParticipations.add(getCanonicalStoreKey(i.store.id, activeStoresList)));
    });

    return {
      totalProducts: allGroupedProducts.length,
      multiStoreCount,
      singleStoreCount,
      totalStores: storeParticipations.size,
      totalPotentialSavings
    };
  }, [allGroupedProducts, activeStoresList]);

  // Handler for direct add to cart
  const handleAddToCart = (product: Product, store: Store, e?: React.MouseEvent) => {
    e?.stopPropagation();
    addItem(product);
    toast.success(`Añadido ${product.name} de ${store.name} al carrito`, {
      icon: '🛒'
    });
  };

  // Content JSX to be rendered standalone or inside a Dialog
  const content = (
    <div className={`space-y-8 ${className}`}>
      {/* HEADER SECTION */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 text-white rounded-[2.5rem] p-6 sm:p-10 relative overflow-hidden shadow-2xl border border-emerald-500/20">
        {/* Glow backdrop */}
        <div className="absolute top-0 right-0 -translate-y-1/2 translate-x-1/4 h-80 w-80 bg-emerald-500/10 rounded-full blur-[90px] pointer-events-none" />
        <div className="absolute bottom-0 left-0 translate-y-1/3 -translate-x-1/4 h-80 w-80 bg-teal-500/10 rounded-full blur-[90px] pointer-events-none" />

        <div className="relative z-10 max-w-4xl">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-black uppercase tracking-widest mb-4">
            <Scale className="h-3.5 w-3.5 text-emerald-400" />
            <span>Radar de Precios Locales • <span className="normal-case">PaTí</span> Market</span>
          </div>

          <h2 className="text-2xl sm:text-4xl lg:text-5xl font-black tracking-tight text-white leading-tight">
            Compara Precios en <span className="text-emerald-400">Tiempo Real</span> entre Tiendas
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 font-medium mt-3 leading-relaxed max-w-2xl">
            Encuentra al instante la tienda más económica para tus productos en tu municipio. Ahorra en cada compra y decide con datos claros de disponibilidad y precios actualizados.
          </p>

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mt-8 pt-6 border-t border-slate-700/60">
            <div className="bg-white/5 backdrop-blur-md rounded-2xl p-3.5 border border-white/10">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Grupos Analizados</span>
              <span className="text-xl sm:text-2xl font-black text-white">{marketStats.totalProducts}</span>
            </div>
            <div className="bg-white/5 backdrop-blur-md rounded-2xl p-3.5 border border-white/10">
              <span className="text-[10px] font-black text-emerald-400 uppercase tracking-wider block">Con Varias Tiendas</span>
              <span className="text-xl sm:text-2xl font-black text-emerald-300">{marketStats.multiStoreCount}</span>
            </div>
            <div className="bg-white/5 backdrop-blur-md rounded-2xl p-3.5 border border-white/10">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Tiendas Comparadas</span>
              <span className="text-xl sm:text-2xl font-black text-white">{marketStats.totalStores}</span>
            </div>
            <div className="bg-white/5 backdrop-blur-md rounded-2xl p-3.5 border border-white/10">
              <span className="text-[10px] font-black text-amber-400 uppercase tracking-wider block">Ahorro Potencial Total</span>
              <span className="text-xl sm:text-2xl font-black text-amber-300">
                ${marketStats.totalPotentialSavings.toLocaleString()} <span className="text-xs">CUP</span>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* FILTER & SEARCH CONTROL BAR */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5">
        {/* Search & Main Dropdowns */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
          {/* Search Input */}
          <div className="sm:col-span-2 lg:col-span-4 relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              id="search-price-comparison-input"
              placeholder="Buscar producto o zona (ej: Aceite, Vedado)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 h-11 rounded-2xl text-xs bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 focus-visible:ring-emerald-500"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                ✕
              </button>
            )}
          </div>

          {/* Province Filter */}
          <div className="lg:col-span-2 min-w-0">
            <Select
              value={selectedProvince}
              onValueChange={(val) => {
                setSelectedProvince(val);
                setSelectedMunicipality('Todos');
              }}
            >
              <SelectTrigger className="h-11 rounded-2xl text-xs font-bold bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 w-full">
                <div className="flex items-center gap-1.5 truncate">
                  <MapPin className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  <span className="truncate">{selectedProvince === 'Todas' ? 'Toda Cuba' : selectedProvince}</span>
                </div>
              </SelectTrigger>
              <SelectContent className="rounded-2xl max-h-64">
                {availableProvinces.map(prov => (
                  <SelectItem key={prov} value={prov} className="text-xs font-bold">
                    {prov === 'Todas' ? 'Toda Cuba' : prov}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Municipality Filter */}
          <div className="lg:col-span-2 min-w-0">
            <Select
              value={selectedMunicipality}
              onValueChange={(val) => {
                setSelectedMunicipality(val);
                if (val !== 'Todos' && selectedProvince === 'Todas') {
                  const inferred = findProvinceForMunicipality(val, activeStoresList);
                  if (inferred) setSelectedProvince(inferred);
                }
              }}
            >
              <SelectTrigger className="h-11 rounded-2xl text-xs font-bold bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 w-full">
                <div className="flex items-center gap-1.5 truncate">
                  <MapPin className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                  <span className="truncate">{selectedMunicipality === 'Todos' ? 'Municipio' : selectedMunicipality}</span>
                </div>
              </SelectTrigger>
              <SelectContent className="rounded-2xl max-h-64">
                {availableMunicipalities.map(muni => (
                  <SelectItem key={muni} value={muni} className="text-xs font-bold">
                    {muni === 'Todos' ? 'Todos los municipios' : muni}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Sort By Dropdown */}
          <div className="lg:col-span-2 min-w-0">
            <Select value={sortBy} onValueChange={(val: any) => setSortBy(val)}>
              <SelectTrigger className="h-11 rounded-2xl text-xs font-bold bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 w-full">
                <div className="flex items-center gap-2 truncate">
                  <ArrowUpDown className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                  <span className="truncate">
                    {sortBy === 'savings' && 'Mayor Ahorro'}
                    {sortBy === 'price_asc' && 'Precio Más Bajo'}
                    {sortBy === 'price_desc' && 'Precio Más Alto'}
                    {sortBy === 'stores_count' && 'Más Tiendas'}
                  </span>
                </div>
              </SelectTrigger>
              <SelectContent className="rounded-2xl">
                <SelectItem value="savings" className="text-xs font-bold">🏆 Mayor Ahorro %</SelectItem>
                <SelectItem value="stores_count" className="text-xs font-bold">🏪 Más Tiendas Disponibles</SelectItem>
                <SelectItem value="price_asc" className="text-xs font-bold">💵 Precio: Menor a Mayor</SelectItem>
                <SelectItem value="price_desc" className="text-xs font-bold">💎 Precio: Mayor a Menor</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* View Mode Buttons */}
          <div className="lg:col-span-2 flex items-center justify-center sm:justify-end gap-1 bg-slate-100 dark:bg-slate-950 p-1 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar">
            <Button
              type="button"
              variant={viewMode === 'cards' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('cards')}
              className={`h-9 px-2.5 rounded-xl text-xs font-black gap-1.5 shrink-0 ${viewMode === 'cards' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}
              title="Vista de Tarjetas"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="lg:hidden xl:inline text-[10px] uppercase tracking-wider">Tarjetas</span>
            </Button>
            <Button
              type="button"
              variant={viewMode === 'chart' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('chart')}
              className={`h-9 px-2.5 rounded-xl text-xs font-black gap-1.5 shrink-0 ${viewMode === 'chart' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}
              title="Gráfica Recharts de Comparativa"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span className="lg:hidden xl:inline text-[10px] uppercase tracking-wider">Gráfica</span>
            </Button>
            <Button
              type="button"
              variant={viewMode === 'table' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('table')}
              className={`h-9 px-2.5 rounded-xl text-xs font-black gap-1.5 shrink-0 ${viewMode === 'table' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}
              title="Tabla Comparativa"
            >
              <TableIcon className="h-3.5 w-3.5" />
              <span className="lg:hidden xl:inline text-[10px] uppercase tracking-wider">Tabla</span>
            </Button>
          </div>
        </div>

        {/* CATEGORY PILLS HORIZONTAL SCROLLER */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2 pretty-scrollbar-x">
          {CATEGORY_PRESETS.map(cat => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-2xl text-xs font-black whitespace-nowrap transition-all duration-200 border shrink-0 ${
                selectedCategory === cat.id
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-md shadow-emerald-600/20 scale-[1.02]'
                  : 'bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400 border-slate-200/80 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span>{cat.icon}</span>
              <span>{cat.name}</span>
            </button>
          ))}
        </div>

        {/* SCOPE & QUICK SEARCH KEYWORDS */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-950 p-1 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar shrink-0">
            <button
              type="button"
              onClick={() => setComparisonScope('all')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-black transition-all whitespace-nowrap cursor-pointer ${
                comparisonScope === 'all'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Todos ({marketStats.totalProducts})
            </button>
            <button
              type="button"
              onClick={() => setComparisonScope('multi_only')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-black transition-all whitespace-nowrap cursor-pointer ${
                comparisonScope === 'multi_only'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Comparables 2+ tiendas ({marketStats.multiStoreCount})
            </button>
            <button
              type="button"
              onClick={() => setComparisonScope('single_only')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-black transition-all whitespace-nowrap cursor-pointer ${
                comparisonScope === 'single_only'
                  ? 'bg-amber-500 text-slate-950 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Precio único · 1 tienda ({marketStats.singleStoreCount})
            </button>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto text-xs min-w-0">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 shrink-0 flex items-center gap-1">
              <Flame className="h-3 w-3 text-amber-500" />
              Más buscados:
            </span>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pretty-scrollbar-x">
              {POPULAR_SEARCH_KEYWORDS.map(kw => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => setSearchQuery(kw)}
                  className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-400 border border-slate-200/60 dark:border-slate-700/60 transition-colors shrink-0 cursor-pointer"
                >
                  {kw}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* RESULTS RENDERING */}
      {loading ? (
        <div className="py-20 text-center space-y-4">
          <div className="h-10 w-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
            Escaneando precios en todas las tiendas locales...
          </p>
        </div>
      ) : groupedProducts.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-12 text-center border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
          <div className="h-16 w-16 bg-slate-100 dark:bg-slate-800 rounded-3xl flex items-center justify-center mx-auto text-slate-400">
            <Search className="h-8 w-8" />
          </div>
          <h3 className="text-lg font-black text-slate-900 dark:text-white">
            No se encontraron productos con estos filtros
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Prueba buscando con términos más generales, cambiando de provincia o seleccionando "Todas las Categorías".
          </p>
          <Button
            variant="outline"
            onClick={() => {
              setSearchQuery('');
              setSelectedCategory('all');
              setSelectedProvince('Todas');
              setSelectedMunicipality('Todos');
              setComparisonScope('all');
            }}
            className="rounded-2xl text-xs font-bold uppercase tracking-wider"
          >
            Restablecer todos los filtros
          </Button>
        </div>
      ) : (
        <>
          {/* VIEW MODE 1: CARDS (DEFAULT) */}
          {viewMode === 'cards' && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
              {groupedProducts.map((grp) => (
                <Card 
                  key={grp.groupKey}
                  className="rounded-3xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900 overflow-hidden shadow-sm hover:shadow-xl hover:border-emerald-500/40 transition-all duration-300 flex flex-col group"
                >
                  {/* Card Header & Product Image */}
                  <div className="p-5 pb-3 border-b border-slate-100 dark:border-slate-800 flex gap-4">
                    <div className="h-20 w-20 rounded-2xl bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0 border border-slate-200/60 dark:border-slate-700 flex items-center justify-center relative">
                      {grp.image ? (
                        <OptimizedImage 
                          src={grp.image} 
                          alt={grp.displayName} 
                          width={160}
                          fallbackSeed={grp.groupKey}
                          className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <Package className="h-8 w-8 text-slate-400" />
                      )}

                      <span
                        className={`absolute bottom-1 right-1 font-black text-[9px] px-1.5 py-0.5 rounded-md shadow-sm z-20 ${
                          grp.storeCount > 1
                            ? 'bg-emerald-600 text-white'
                            : 'bg-amber-500 text-slate-950'
                        }`}
                      >
                        {grp.storeCount === 1 ? '1 tienda' : `${grp.storeCount} tiendas`}
                      </span>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <Badge variant="outline" className="text-[9px] font-black uppercase tracking-wider text-slate-500 border-slate-200 dark:border-slate-700 py-0">
                          {grp.category}
                        </Badge>
                        {grp.maxSavingsPercent > 0 ? (
                          <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 text-[9px] font-black py-0">
                            Ahorra {grp.maxSavingsPercent}%
                          </Badge>
                        ) : grp.storeCount > 1 ? (
                          <Badge className="bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20 text-[9px] font-black py-0">
                            Mismo precio ({grp.storeCount})
                          </Badge>
                        ) : (
                          <Badge className="bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20 text-[9px] font-black py-0">
                            Precio único
                          </Badge>
                        )}
                      </div>
                      <h3
                        className="font-black text-sm text-slate-900 dark:text-white leading-snug break-words [overflow-wrap:anywhere] max-h-12 overflow-y-auto pr-0.5 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors"
                        title={grp.displayName}
                      >
                        {grp.displayName}
                      </h3>
                      
                      <div className="mt-1 flex items-baseline gap-2">
                        <span className="text-xs font-medium text-slate-400">
                          {grp.storeCount === 1
                            ? 'Precio único:'
                            : grp.maxPrice > grp.minPrice
                              ? 'Desde:'
                              : 'Precio:'}
                        </span>
                        <span className="text-base font-black text-emerald-600 dark:text-emerald-400">
                          ${grp.minPrice.toLocaleString()} {grp.currency}
                        </span>
                        {grp.maxPrice > grp.minPrice && (
                          <span className="text-[11px] font-medium text-slate-400 line-through">
                            ${grp.maxPrice.toLocaleString()}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Store Offers List for this product */}
                  <div className="p-5 space-y-3 flex-1 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-400">
                        <span>
                          {grp.storeCount === 1 ? 'Disponible en 1 tienda' : `Ofertas en Tiendas (${grp.items.length})`}
                        </span>
                        <span>Precio / Ubicación</span>
                      </div>

                      <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                        {grp.items.map((item, idx) => {
                          const isBest = idx === 0 && grp.items.length > 1 && grp.maxSavingsAmount > 0;
                          const priceDiff = item.price - grp.minPrice;
                          const showExactProductName =
                            grp.storeCount > 1 &&
                            item.product.name.trim().toLowerCase() !== grp.displayName.trim().toLowerCase();

                          return (
                            <div 
                              key={`${item.store.id}-${item.product.id}`}
                              className={`p-2.5 rounded-2xl border transition-all text-xs flex items-center justify-between ${
                                isBest 
                                  ? 'bg-emerald-500/5 dark:bg-emerald-950/20 border-emerald-500/30' 
                                  : 'bg-slate-50 dark:bg-slate-950/40 border-slate-200/60 dark:border-slate-800'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0 pr-2">
                                <div className="h-8 w-8 aspect-square rounded-xl bg-white dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0 flex items-center justify-center">
                                  {item.store.settings?.logo || item.store.logo ? (
                                    <OptimizedImage 
                                      src={item.store.settings?.logo || item.store.logo} 
                                      alt={item.store.name} 
                                      width={64}
                                      objectFit="contain"
                                      className="h-full w-full object-contain rounded-lg"
                                    />
                                  ) : (
                                    <StoreIcon className="h-4 w-4 text-slate-500" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <Link 
                                      to={`/pati/${item.store.slug}`}
                                      className="font-bold text-slate-900 dark:text-white truncate hover:underline hover:text-primary"
                                    >
                                      {item.store.name}
                                    </Link>
                                    {isBest && (
                                      <span className="bg-emerald-600 text-white font-black text-[8px] uppercase tracking-wider px-1.5 py-0.2 rounded-full shrink-0 flex items-center gap-0.5">
                                        <Award className="h-2.5 w-2.5" /> Mejor Precio
                                      </span>
                                    )}
                                  </div>
                                  {showExactProductName && (
                                    <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold truncate">
                                      {item.product.name}
                                    </p>
                                  )}
                                  <p className="text-[10px] text-slate-400 font-medium truncate flex items-center gap-1">
                                    <MapPin className="h-2.5 w-2.5 text-slate-400 shrink-0" />
                                    {item.store.location?.municipality || 'Centro'}, {item.store.location?.province || 'Cuba'}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <div className="text-right">
                                  <span className="font-black text-sm text-slate-900 dark:text-white">
                                    ${item.price.toLocaleString()}
                                  </span>
                                  <span className="text-[9px] font-bold text-slate-400 ml-1">
                                    {item.currency}
                                  </span>
                                  {priceDiff > 0 && (
                                    <div className="text-[9px] font-bold text-rose-500">
                                      +${priceDiff.toLocaleString()}
                                    </div>
                                  )}
                                </div>

                                <Button
                                  size="icon"
                                  variant="ghost"
                                  onClick={(e) => handleAddToCart(item.product, item.store, e)}
                                  className="h-8 w-8 rounded-xl bg-slate-200/60 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-slate-700 dark:text-slate-200 transition-all shrink-0"
                                  title={`Añadir ${item.product.name} al Carrito PaTí`}
                                >
                                  <PaTiEmblem size="xs" className="h-4 w-4 rounded" />
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Bottom Action */}
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedGroupForDetail(grp)}
                        className="h-8 rounded-xl text-[11px] font-bold text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 gap-1 px-2"
                      >
                        <BarChart3 className="h-3.5 w-3.5" />
                        <span>{grp.storeCount === 1 ? 'Ver Detalle (1 tienda)' : 'Ver Gráfica Detallada'}</span>
                      </Button>

                      {grp.bestDeal && (
                        <Link to={`/pati/${grp.bestDeal.store.slug}`}>
                          <Button
                            size="sm"
                            className="h-8 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[11px] uppercase tracking-wider px-3 gap-1 shadow-sm"
                          >
                            <span>Ir a {grp.bestDeal.store.name}</span>
                            <ChevronRight className="h-3 w-3" />
                          </Button>
                        </Link>
                      )}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {/* VIEW MODE 2: RECHARTS VISUAL COMPARISON SUITE */}
          {viewMode === 'chart' && (
            <div className="space-y-8">
              {multiStoreGroups.length > 0 ? (
                <>
                  {/* Featured Chart of Multi-Store Comparisons */}
                  <Card className="rounded-[2.5rem] p-6 sm:p-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                      <div>
                        <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 text-[10px] font-black uppercase tracking-wider mb-1">
                          Análisis de Dispersión de Precios (2+ Tiendas)
                        </Badge>
                        <h3 className="text-xl font-black text-slate-900 dark:text-white">
                          Comparativa de Precios Mínimos vs. Máximos por Producto
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Visualiza el rango de precios entre tiendas para identificar al instante dónde está el mayor ahorro.
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-bold text-slate-400">
                          Mostrando {Math.min(10, multiStoreGroups.length)} de {multiStoreGroups.length} comparables
                        </span>
                      </div>
                    </div>

                    {/* Recharts Bar Comparison */}
                    <div className="h-80 sm:h-96 w-full pt-4">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={multiStoreGroups.slice(0, 10).map(g => ({
                            name: g.displayName.length > 18 ? g.displayName.substring(0, 16) + '...' : g.displayName,
                            fullName: g.displayName,
                            minPrice: g.minPrice,
                            avgPrice: g.avgPrice,
                            maxPrice: g.maxPrice,
                            savings: g.maxSavingsAmount,
                            bestStore: g.bestDeal?.store.name || '',
                            currency: g.currency,
                            storeCount: g.storeCount
                          }))}
                          margin={{ top: 20, right: 30, left: 20, bottom: 60 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                          <XAxis 
                            dataKey="name" 
                            angle={-30} 
                            textAnchor="end" 
                            interval={0} 
                            tick={{ fontSize: 11, fontWeight: 700 }}
                            stroke="#94a3b8"
                          />
                          <YAxis 
                            tick={{ fontSize: 11, fontWeight: 700 }}
                            stroke="#94a3b8"
                            unit="$"
                          />
                          <Tooltip 
                            content={({ active, payload }) => {
                              if (active && payload && payload.length) {
                                const d = payload[0].payload;
                                return (
                                  <div className="bg-slate-950 text-white p-4 rounded-2xl shadow-xl border border-slate-800 text-xs space-y-1.5 max-w-xs">
                                    <p className="font-black text-sm text-emerald-400">{d.fullName}</p>
                                    <p className="text-[11px] text-slate-400">Disponible en {d.storeCount} tiendas</p>
                                    <div className="pt-2 border-t border-slate-800 space-y-1">
                                      <div className="flex justify-between gap-4">
                                        <span className="text-slate-400">Mejor Precio:</span>
                                        <span className="font-black text-emerald-400">${d.minPrice.toLocaleString()} {d.currency}</span>
                                      </div>
                                      <div className="flex justify-between gap-4">
                                        <span className="text-slate-400">Tienda Líder:</span>
                                        <span className="font-bold text-white truncate max-w-[140px]">{d.bestStore}</span>
                                      </div>
                                      <div className="flex justify-between gap-4">
                                        <span className="text-slate-400">Precio Promedio:</span>
                                        <span className="font-bold text-slate-300">${d.avgPrice.toLocaleString()}</span>
                                      </div>
                                      <div className="flex justify-between gap-4">
                                        <span className="text-slate-400">Precio Más Alto:</span>
                                        <span className="font-bold text-rose-400">${d.maxPrice.toLocaleString()}</span>
                                      </div>
                                      <div className="flex justify-between gap-4 pt-1 border-t border-slate-800 text-amber-400 font-bold">
                                        <span>Ahorro Máximo:</span>
                                        <span>{d.savings > 0 ? `$${d.savings.toLocaleString()} ${d.currency}` : 'Mismo precio'}</span>
                                      </div>
                                    </div>
                                  </div>
                                );
                              }
                              return null;
                            }}
                          />
                          <Legend 
                            verticalAlign="top" 
                            wrapperStyle={{ paddingBottom: '20px', fontSize: '12px', fontWeight: 'bold' }} 
                          />
                          <Bar 
                            dataKey="minPrice" 
                            name="Precio Mínimo (Mejor Oferta)" 
                            fill="#10b981" 
                            radius={[8, 8, 0, 0]} 
                          />
                          <Bar 
                            dataKey="avgPrice" 
                            name="Precio Promedio" 
                            fill="#3b82f6" 
                            radius={[8, 8, 0, 0]} 
                          />
                          <Bar 
                            dataKey="maxPrice" 
                            name="Precio Máximo" 
                            fill="#f43f5e" 
                            radius={[8, 8, 0, 0]} 
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </Card>

                  {/* Grid of Mini Store Comparison Bars */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {multiStoreGroups.slice(0, 6).map((grp) => (
                      <Card key={grp.groupKey} className="rounded-3xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <h4
                              className="font-black text-sm text-slate-900 dark:text-white leading-snug break-words [overflow-wrap:anywhere] max-h-12 overflow-y-auto pr-0.5"
                              title={grp.displayName}
                            >
                              {grp.displayName}
                            </h4>
                            <p className={`text-[11px] font-bold ${grp.maxSavingsAmount > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-sky-600 dark:text-sky-400'}`}>
                              {grp.maxSavingsAmount > 0
                                ? `Ahorras hasta $${grp.maxSavingsAmount.toLocaleString()} ${grp.currency} (${grp.maxSavingsPercent}%)`
                                : `Mismo precio en ${grp.storeCount} tiendas ($${grp.minPrice.toLocaleString()} ${grp.currency})`}
                            </p>
                          </div>
                          <Badge variant="outline" className="text-[10px] font-bold shrink-0">
                            {grp.storeCount} tiendas
                          </Badge>
                        </div>

                        {/* Stores Bar Chart for this product */}
                        <div className="h-44 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                              data={grp.items.map(i => ({
                                storeName: i.store.name,
                                price: i.price,
                                isMin: i.price === grp.minPrice,
                                location: i.store.location?.municipality || 'Local'
                              }))}
                              layout="vertical"
                              margin={{ top: 5, right: 30, left: 60, bottom: 5 }}
                            >
                              <CartesianGrid strokeDasharray="2 2" opacity={0.1} />
                              <XAxis type="number" unit="$" tick={{ fontSize: 10 }} />
                              <YAxis 
                                type="category" 
                                dataKey="storeName" 
                                tick={{ fontSize: 10, fontWeight: 700 }}
                                width={70}
                              />
                              <Tooltip
                                content={({ active, payload }) => {
                                  if (active && payload && payload.length) {
                                    const d = payload[0].payload;
                                    return (
                                      <div className="bg-slate-950 text-white p-2.5 rounded-xl text-xs space-y-1">
                                        <p className="font-bold">{d.storeName} ({d.location})</p>
                                        <p className="font-black text-emerald-400">${d.price.toLocaleString()} {grp.currency}</p>
                                      </div>
                                    );
                                  }
                                  return null;
                                }}
                              />
                              <Bar dataKey="price" radius={[0, 6, 6, 0]}>
                                {grp.items.map((entry, index) => (
                                  <Cell 
                                    key={`cell-${index}`} 
                                    fill={entry.price === grp.minPrice ? '#10b981' : '#64748b'} 
                                  />
                                ))}
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </Card>
                    ))}
                  </div>
                </>
              ) : (
                /* Single-store only view: avoid misleading 3-identical bars */
                <Card className="rounded-[2.5rem] p-6 sm:p-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 text-[10px] font-black uppercase tracking-wider mb-1">
                        Oferta en 1 sola tienda
                      </Badge>
                      <h3 className="text-xl font-black text-slate-900 dark:text-white">
                        Solo 1 tienda ofrece estos productos en la selección actual
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        No hay otra tienda equivalente para calcular dispersión de ahorro, así que mostramos su precio de referencia directo.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {comparisonScope !== 'all' && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setComparisonScope('all')}
                          className="rounded-xl text-xs font-bold"
                        >
                          Ver comparables (2+ tiendas)
                        </Button>
                      )}
                      {(selectedProvince !== 'Todas' || selectedMunicipality !== 'Todos') && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSelectedProvince('Todas');
                            setSelectedMunicipality('Todos');
                          }}
                          className="rounded-xl text-xs font-bold"
                        >
                          Ver toda Cuba
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="h-72 sm:h-80 w-full pt-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={singleStoreGroups.slice(0, 10).map(g => ({
                          name: g.displayName.length > 18 ? g.displayName.substring(0, 16) + '...' : g.displayName,
                          fullName: g.displayName,
                          price: g.minPrice,
                          storeName: g.bestDeal?.store.name || '',
                          currency: g.currency
                        }))}
                        margin={{ top: 15, right: 25, left: 20, bottom: 55 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                        <XAxis
                          dataKey="name"
                          angle={-25}
                          textAnchor="end"
                          interval={0}
                          tick={{ fontSize: 11, fontWeight: 700 }}
                          stroke="#94a3b8"
                        />
                        <YAxis tick={{ fontSize: 11, fontWeight: 700 }} stroke="#94a3b8" unit="$" />
                        <Tooltip
                          content={({ active, payload }) => {
                            if (active && payload && payload.length) {
                              const d = payload[0].payload;
                              return (
                                <div className="bg-slate-950 text-white p-3.5 rounded-2xl shadow-xl border border-slate-800 text-xs space-y-1">
                                  <p className="font-black text-amber-400">{d.fullName}</p>
                                  <p className="text-slate-300">Tienda: <span className="font-bold text-white">{d.storeName}</span></p>
                                  <p className="font-black text-emerald-400">Precio único: ${d.price.toLocaleString()} {d.currency}</p>
                                </div>
                              );
                            }
                            return null;
                          }}
                        />
                        <Bar dataKey="price" name="Precio en tienda" fill="#f59e0b" radius={[8, 8, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
              )}

              {/* Single-store items list when in mixed view */}
              {multiStoreGroups.length > 0 && singleStoreGroups.length > 0 && (
                <Card className="rounded-3xl p-5 sm:p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h4 className="font-black text-sm text-slate-900 dark:text-white">
                        Productos disponibles en una sola tienda ({singleStoreGroups.length})
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Se muestran aparte como referencia de precio único para no distorsionar las gráficas de ahorro.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {singleStoreGroups.slice(0, 9).map((grp) => (
                      <div
                        key={grp.groupKey}
                        className="p-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-xs text-slate-900 dark:text-white truncate">{grp.displayName}</p>
                          <p className="text-[11px] text-slate-500 truncate">{grp.bestDeal?.store.name}</p>
                          <p className="text-xs font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                            ${grp.minPrice.toLocaleString()} {grp.currency}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setSelectedGroupForDetail(grp)}
                          className="h-8 rounded-xl text-[11px] font-bold shrink-0"
                        >
                          Ver Detalle
                        </Button>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          )}

          {/* VIEW MODE 3: DETAILED TABLE */}
          {viewMode === 'table' && (
            <Card className="rounded-[2.5rem] overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <h3 className="font-black text-base text-slate-900 dark:text-white">
                    Matriz Comparativa de Precios por Categoría
                  </h3>
                  <p className="text-xs text-slate-400">
                    Vista compacta para comparar precios mínimos, promedios y tiendas recomendadas.
                  </p>
                </div>
                <Badge className="bg-emerald-600 text-white font-black text-xs">
                  {groupedProducts.length} productos
                </Badge>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200/80 dark:border-slate-800 text-[10px] font-black uppercase tracking-wider text-slate-500">
                      <th className="py-3.5 px-6">Producto</th>
                      <th className="py-3.5 px-4">Categoría</th>
                      <th className="py-3.5 px-4">Mejor Precio</th>
                      <th className="py-3.5 px-4">Tienda Más Barata</th>
                      <th className="py-3.5 px-4">Precio Promedio</th>
                      <th className="py-3.5 px-4">Precio Máximo</th>
                      <th className="py-3.5 px-4">Ahorro Potencial</th>
                      <th className="py-3.5 px-6 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {groupedProducts.map((grp) => (
                      <tr 
                        key={grp.groupKey} 
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3.5 px-6 font-black text-slate-900 dark:text-white flex items-center gap-3">
                          <div className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700">
                            {grp.image ? (
                              <OptimizedImage 
                                src={grp.image} 
                                alt={grp.displayName} 
                                width={80}
                                fallbackSeed={grp.groupKey}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Package className="h-4 w-4 text-slate-400 m-auto mt-2.5" />
                            )}
                          </div>
                          <span className="truncate max-w-[180px] sm:max-w-xs">{grp.displayName}</span>
                        </td>
                        <td className="py-3.5 px-4 text-slate-500 font-medium">
                          {grp.category}
                        </td>
                        <td className="py-3.5 px-4 font-black text-emerald-600 dark:text-emerald-400">
                          ${grp.minPrice.toLocaleString()} {grp.currency}
                        </td>
                        <td className="py-3.5 px-4">
                          {grp.bestDeal ? (
                            <Link 
                              to={`/pati/${grp.bestDeal.store.slug}`}
                              className="font-bold text-slate-900 dark:text-white hover:text-emerald-600 dark:hover:text-emerald-400 hover:underline flex items-center gap-1 truncate max-w-[140px]"
                            >
                              <StoreIcon className="h-3 w-3 text-emerald-600 shrink-0" />
                              <span className="truncate">{grp.bestDeal.store.name}</span>
                            </Link>
                          ) : '-'}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-600 dark:text-slate-300">
                          ${grp.avgPrice.toLocaleString()}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-400">
                          {grp.storeCount > 1 ? `$${grp.maxPrice.toLocaleString()}` : '—'}
                        </td>
                        <td className="py-3.5 px-4">
                          {grp.maxSavingsPercent > 0 ? (
                            <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 text-[10px] font-black">
                              -${grp.maxSavingsAmount.toLocaleString()} ({grp.maxSavingsPercent}%)
                            </Badge>
                          ) : grp.storeCount > 1 ? (
                            <Badge className="bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20 text-[10px] font-black">
                              Mismo precio ({grp.storeCount})
                            </Badge>
                          ) : (
                            <Badge className="bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20 text-[10px] font-black">
                              1 tienda · Precio único
                            </Badge>
                          )}
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setSelectedGroupForDetail(grp)}
                            className="h-8 rounded-xl text-xs font-bold gap-1"
                          >
                            <span>{grp.storeCount === 1 ? 'Ver Detalle' : `Comparar (${grp.storeCount})`}</span>
                            <ChevronRight className="h-3 w-3" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}

      {/* SINGLE PRODUCT DEEP-DIVE MODAL WITH RECHARTS BAR SPREAD */}
      <Dialog 
        open={!!selectedGroupForDetail} 
        onOpenChange={(open: boolean) => !open && setSelectedGroupForDetail(null)}
      >
        <DialogContent className="w-[95vw] max-w-full sm:max-w-3xl max-h-[90dvh] overflow-y-auto overflow-x-hidden rounded-3xl p-4 sm:p-8 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-2xl">
          {selectedGroupForDetail && (
            <div className="space-y-6 min-w-0">
              <DialogHeader className="space-y-2 pb-4 pr-8 border-b border-slate-100 dark:border-slate-800 min-w-0">
                <div className="flex items-start justify-between gap-4 min-w-0">
                  <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                    <div className="h-14 w-14 sm:h-16 sm:w-16 rounded-2xl bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700">
                      {selectedGroupForDetail.image ? (
                        <OptimizedImage 
                          src={selectedGroupForDetail.image} 
                          alt={selectedGroupForDetail.displayName} 
                          width={128}
                          fallbackSeed={selectedGroupForDetail.groupKey}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Package className="h-8 w-8 text-slate-400 m-auto mt-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 text-[9px] font-black uppercase tracking-wider mb-1">
                        {selectedGroupForDetail.category}
                      </Badge>
                      <DialogTitle className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white break-words">
                        {selectedGroupForDetail.displayName}
                      </DialogTitle>
                      <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
                        {selectedGroupForDetail.storeCount === 1
                          ? 'Oferta disponible actualmente en 1 tienda (precio único)'
                          : `Comparativa de precios entre ${selectedGroupForDetail.storeCount} tiendas disponibles`}
                      </DialogDescription>
                    </div>
                  </div>
                </div>
              </DialogHeader>

              {/* Multi-Store Recharts Comparison OR Clean Single-Store Reference Banner */}
              {selectedGroupForDetail.storeCount === 1 ? (
                <div className="bg-amber-500/10 dark:bg-amber-950/20 rounded-2xl p-4 sm:p-5 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <span className="text-[11px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">
                      Producto exclusivo en esta selección (1 tienda)
                    </span>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Actualmente solo{' '}
                      <strong className="text-slate-900 dark:text-white">
                        {selectedGroupForDetail.items[0]?.store.name}
                      </strong>{' '}
                      ofrece este artículo por{' '}
                      <strong className="text-emerald-600 dark:text-emerald-400">
                        ${selectedGroupForDetail.minPrice.toLocaleString()} {selectedGroupForDetail.currency}
                      </strong>
                      . No hay otras tiendas equivalentes para calcular ahorro.
                    </p>
                  </div>
                  {(selectedProvince !== 'Todas' || selectedMunicipality !== 'Todos') && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSelectedProvince('Todas');
                        setSelectedMunicipality('Todos');
                        setSelectedGroupForDetail(null);
                      }}
                      className="rounded-xl text-xs font-bold shrink-0 border-amber-500/40"
                    >
                      Buscar en toda Cuba
                    </Button>
                  )}
                </div>
              ) : (
                <div className="bg-slate-50 dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                      Precios por Tienda Local
                    </span>
                    <span className={`text-xs font-black ${selectedGroupForDetail.maxSavingsAmount > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-sky-600 dark:text-sky-400'}`}>
                      {selectedGroupForDetail.maxSavingsAmount > 0
                        ? `Ahorras hasta $${selectedGroupForDetail.maxSavingsAmount.toLocaleString()} ${selectedGroupForDetail.currency} (${selectedGroupForDetail.maxSavingsPercent}%)`
                        : `Todas las tiendas mantienen el mismo precio ($${selectedGroupForDetail.minPrice.toLocaleString()} ${selectedGroupForDetail.currency})`}
                    </span>
                  </div>

                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={selectedGroupForDetail.items.map((i: any) => ({
                          storeName: i.store.name,
                          price: i.price,
                          currency: i.currency,
                          isLowest: i.price === selectedGroupForDetail.minPrice
                        }))}
                        margin={{ top: 10, right: 20, left: 10, bottom: 25 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                        <XAxis 
                          dataKey="storeName" 
                          tick={{ fontSize: 11, fontWeight: 700 }}
                          stroke="#94a3b8"
                        />
                        <YAxis 
                          unit="$"
                          tick={{ fontSize: 11, fontWeight: 700 }}
                          stroke="#94a3b8"
                        />
                        <Tooltip
                          content={({ active, payload }) => {
                            if (active && payload && payload.length) {
                              const d = payload[0].payload;
                              return (
                                <div className="bg-slate-950 text-white p-3 rounded-xl text-xs space-y-1 shadow-lg">
                                  <p className="font-black text-emerald-400">{d.storeName}</p>
                                  <p className="font-bold">${d.price.toLocaleString()} {d.currency}</p>
                                  {d.isLowest && selectedGroupForDetail.maxSavingsAmount > 0 && (
                                    <Badge className="bg-emerald-500 text-slate-950 font-black text-[9px]">
                                      🏆 Mejor Precio
                                    </Badge>
                                  )}
                                </div>
                              );
                            }
                            return null;
                          }}
                        />
                        {selectedGroupForDetail.maxSavingsAmount > 0 && (
                          <ReferenceLine 
                            y={selectedGroupForDetail.avgPrice} 
                            stroke="#3b82f6" 
                            strokeDasharray="3 3" 
                            label={{ value: `Promedio: $${selectedGroupForDetail.avgPrice}`, fill: '#3b82f6', fontSize: 10, fontWeight: 'bold', position: 'top' }} 
                          />
                        )}
                        <Bar dataKey="price" radius={[8, 8, 0, 0]}>
                          {selectedGroupForDetail.items.map((entry: any, idx: number) => (
                            <Cell 
                              key={`cell-${idx}`} 
                              fill={entry.price === selectedGroupForDetail.minPrice ? '#10b981' : CHART_COLORS[(idx + 1) % CHART_COLORS.length]} 
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Detailed Store Offers List */}
              <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                {selectedGroupForDetail.items.map((item: any, idx: number) => {
                  const isLowest = idx === 0 && selectedGroupForDetail.items.length > 1 && selectedGroupForDetail.maxSavingsAmount > 0;
                  const diff = item.price - selectedGroupForDetail.minPrice;
                  const storePhone = item.store.settings?.whatsappNumber || item.store.ownerPhone || '';
                  const cleanPhone = storePhone.replace(/\D/g, '');
                  const whatsappPhone = cleanPhone.length === 8 ? `53${cleanPhone}` : cleanPhone;
                  const whatsappHref = whatsappPhone
                    ? `https://wa.me/${whatsappPhone}?text=${encodeURIComponent(`Hola ${item.store.name}, vi su producto ${item.product.name} a $${item.price} en PaTí y me interesa comprarlo.`)}`
                    : '';

                  return (
                    <div 
                      key={`${item.store.id}-${item.product.id}`}
                      className={`p-3.5 rounded-2xl border flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 ${
                        isLowest 
                          ? 'bg-emerald-500/10 dark:bg-emerald-950/30 border-emerald-500/30' 
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="h-10 w-10 aspect-square rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700 flex items-center justify-center">
                          {item.store.settings?.logo || item.store.logo ? (
                            <OptimizedImage 
                              src={item.store.settings?.logo || item.store.logo} 
                              alt={item.store.name} 
                              width={80}
                              objectFit="contain"
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <StoreIcon className="h-5 w-5 text-slate-400" />
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <Link
                              to={`/pati/${item.store.slug}`}
                              className="font-black text-sm text-slate-900 dark:text-white truncate hover:underline hover:text-emerald-600 dark:hover:text-emerald-400"
                            >
                              {item.store.name}
                            </Link>
                            {isLowest && (
                              <Badge className="bg-emerald-600 text-white font-black text-[9px]">
                                Mejor Oferta
                              </Badge>
                            )}
                          </div>
                          {selectedGroupForDetail.storeCount > 1 &&
                            item.product.name.trim().toLowerCase() !== selectedGroupForDetail.displayName.trim().toLowerCase() && (
                              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-300 truncate">
                                {item.product.name}
                              </p>
                            )}
                          <p className="text-[11px] text-slate-400 font-medium truncate flex items-center gap-1">
                            <MapPin className="h-3 w-3 text-slate-400" />
                            {item.store.location?.municipality || 'Centro'}, {item.store.location?.province || 'Cuba'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <span className="font-black text-base text-slate-900 dark:text-white">
                            ${item.price.toLocaleString()}
                          </span>
                          <span className="text-[10px] font-bold text-slate-400 ml-1 uppercase">
                            {item.currency}
                          </span>
                          {diff > 0 && (
                            <p className="text-[10px] font-bold text-rose-500">
                              +${diff.toLocaleString()} vs. mejor
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {whatsappHref && (
                            <a
                              href={whatsappHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center h-9 w-9 rounded-xl border border-emerald-200 dark:border-emerald-900/60 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950 transition-colors"
                              title="Contactar por WhatsApp"
                            >
                              <MessageCircle className="h-4 w-4" />
                            </a>
                          )}

                          <Button
                            size="icon"
                            onClick={(e) => handleAddToCart(item.product, item.store, e)}
                            className="h-9 w-9 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white"
                            title="Añadir al carrito"
                          >
                            <PaTiEmblem size="xs" className="h-4 w-4 rounded" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );

  if (isDialog) {
    return (
      <Dialog open={isOpen} onOpenChange={(open: boolean) => !open && onClose?.()}>
        <DialogContent className="w-[95vw] max-w-full sm:max-w-6xl max-h-[92dvh] overflow-y-auto overflow-x-hidden rounded-3xl p-4 sm:p-8 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-2xl">
          {content}
        </DialogContent>
      </Dialog>
    );
  }

  return content;
}
