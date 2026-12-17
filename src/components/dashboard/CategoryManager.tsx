import React, { useState, useEffect, useMemo } from 'react';
import { 
  collection, 
  query, 
  where, 
  getDocs, 
  doc, 
  setDoc, 
  deleteDoc, 
  updateDoc 
} from 'firebase/firestore';
import { db } from '../../firebase';
import { Category, Product } from '../../types';
import { PLATFORM_CATEGORIES, PlatformCategory, matchPlatformCategory } from '../../data/platformCategories';
import { 
  getCategoriesFromOfflineCache, 
  saveCategoriesToOfflineCache, 
  addCategoryToStoreCache,
  updateCategoryInStoreCache,
  deleteCategoryFromStoreCache,
  seedPlatformCategoriesToStore,
  getProductsFromOfflineCache,
  saveProductsToOfflineCache,
  getAllStoresFromOfflineCache,
  getLocalUserStores
} from '../../utils/offlineCache';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { 
  Layers, 
  Plus, 
  Edit2, 
  Trash2, 
  Search, 
  Sparkles, 
  Check, 
  CheckCircle2, 
  X, 
  RefreshCw, 
  Package, 
  AlertTriangle, 
  Info,
  ShieldCheck,
  ShoppingBag,
  Store as StoreIcon,
  Tag,
  ArrowRight,
  SlidersHorizontal,
  ChevronRight,
  Database
} from 'lucide-react';
import { toast } from 'sonner';
import { 
  seedMasterCategoriesIfEmpty, 
  subscribeToMasterCategories, 
  DEFAULT_MASTER_CATEGORIES 
} from '../../services/masterCategoriesService';
import { MasterCategory } from '../../types';

interface CategoryManagerProps {
  storeId?: string;
  storeName?: string;
  onClose?: () => void;
}

export default function CategoryManager({ storeId: propStoreId, storeName: propStoreName, onClose }: CategoryManagerProps) {
  const [selectedStoreId, setSelectedStoreId] = useState<string>(propStoreId || '');
  const [availableStores, setAvailableStores] = useState<any[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchFilter, setSearchFilter] = useState('');
  const [masterCategories, setMasterCategories] = useState<MasterCategory[]>(DEFAULT_MASTER_CATEGORIES);
  const [isSyncingMaster, setIsSyncingMaster] = useState(false);
  
  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [categoryFormData, setCategoryFormData] = useState({
    name: '',
    description: '',
    color: '#0284c7',
    isPlatformStandard: false,
    platformCategoryId: '',
    masterCategoryId: ''
  });

  const [showPlatformCatalogModal, setShowPlatformCatalogModal] = useState(false);
  const [selectedPlatformIds, setSelectedPlatformIds] = useState<string[]>([]);
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null);
  const [showHomogenizeModal, setShowHomogenizeModal] = useState(false);

  // Subscribe to master categories from Firestore
  useEffect(() => {
    const unsub = subscribeToMasterCategories((cats) => {
      if (cats && cats.length > 0) {
        setMasterCategories(cats);
      }
    });
    return () => unsub();
  }, []);

  // Sync propStoreId
  useEffect(() => {
    if (propStoreId) {
      setSelectedStoreId(propStoreId);
    }
  } , [propStoreId]);

  // Load stores list
  useEffect(() => {
    const offlineStores = getAllStoresFromOfflineCache();
    const localUserStores = getLocalUserStores();
    const map = new Map<string, any>();
    offlineStores.forEach(s => { if (s?.id) map.set(s.id, s); });
    localUserStores.forEach(s => { if (s?.id && !map.has(s.id)) map.set(s.id, s); });
    const list = Array.from(map.values());
    setAvailableStores(list);
    if (!selectedStoreId && list.length > 0) {
      setSelectedStoreId(list[0].id);
    }
  }, []);

  const effectiveStoreId = selectedStoreId || propStoreId || availableStores[0]?.id || '';
  const currentStore = availableStores.find(s => s.id === effectiveStoreId);
  const effectiveStoreName = currentStore?.name || propStoreName || 'Mi Tienda';

  // Load categories and products for this store
  const loadData = async () => {
    if (!effectiveStoreId) return;
    setLoading(true);

    // 1. Instant cache load
    const cachedCats = getCategoriesFromOfflineCache(effectiveStoreId);
    const cachedProds = getProductsFromOfflineCache(effectiveStoreId);
    setCategories(cachedCats);
    setProducts(cachedProds);
    setLoading(false);

    // 2. Tolerant remote load in background
    try {
      const qCats = query(collection(db, 'categories'), where('storeId', '==', effectiveStoreId));
      const snapCats = await getDocs(qCats);
      if (!snapCats.empty) {
        const remoteCats: Category[] = [];
        snapCats.forEach(docSnap => remoteCats.push({ id: docSnap.id, ...(docSnap.data() as any) }));
        setCategories(remoteCats);
        saveCategoriesToOfflineCache(effectiveStoreId, remoteCats);
      } else if (cachedCats.length === 0) {
        // If no categories exist yet, seed initial platform categories
        const initial = seedPlatformCategoriesToStore(effectiveStoreId, [
          'plat-cat-viveres',
          'plat-cat-carnicos',
          'plat-cat-aseo-personal',
          'plat-cat-bebidas'
        ]);
        setCategories(initial);
      }
    } catch (err) {
      console.warn('Carga remota de categorías diferida:', err);
    }
  };

  useEffect(() => {
    loadData();

    const handleCatsChanged = (e: any) => {
      if (e.detail?.storeId === effectiveStoreId && e.detail?.categories) {
        setCategories(e.detail.categories);
      }
    };
    const handleProdsChanged = (e: any) => {
      if (e.detail?.storeId === effectiveStoreId && e.detail?.products) {
        setProducts(e.detail.products);
      }
    };

    window.addEventListener('pati_categories_changed', handleCatsChanged);
    window.addEventListener('pati_products_changed', handleProdsChanged);
    return () => {
      window.removeEventListener('pati_categories_changed', handleCatsChanged);
      window.removeEventListener('pati_products_changed', handleProdsChanged);
    };
  }, [effectiveStoreId]);

  // Product counts per category
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    products.forEach(p => {
      const cat = (p.category || '').trim().toLowerCase();
      if (cat) {
        counts.set(cat, (counts.get(cat) || 0) + 1);
      }
    });
    return counts;
  }, [products]);

  // Detected non-standard categories in products for homogenization
  const nonStandardSuggestions = useMemo(() => {
    const suggestions: { currentCategory: string; count: number; suggestedOfficial: PlatformCategory }[] = [];
    const platformNamesSet = new Set(PLATFORM_CATEGORIES.map(c => c.name.toLowerCase()));
    
    categoryCounts.forEach((count, catLower) => {
      if (!platformNamesSet.has(catLower)) {
        // Find matching official platform category
        const match = matchPlatformCategory(catLower);
        if (match) {
          // Find original casing from products
          const sampleProd = products.find(p => p.category?.trim().toLowerCase() === catLower);
          suggestions.push({
            currentCategory: sampleProd?.category || catLower,
            count,
            suggestedOfficial: match
          });
        }
      }
    });

    return suggestions;
  }, [categoryCounts, products]);

  // Filtered categories
  const filteredCategories = useMemo(() => {
    if (!searchFilter.trim()) return categories;
    const q = searchFilter.toLowerCase();
    return categories.filter(c => 
      c.name.toLowerCase().includes(q) || 
      (c.description && c.description.toLowerCase().includes(q))
    );
  }, [categories, searchFilter]);

  // Handlers
  const handleOpenCreate = () => {
    setEditingCategory(null);
    setCategoryFormData({
      name: '',
      description: '',
      color: '#0284c7',
      isPlatformStandard: false,
      platformCategoryId: '',
      masterCategoryId: ''
    });
    setShowCreateModal(true);
  };

  const handleOpenEdit = (cat: Category) => {
    setEditingCategory(cat);
    setCategoryFormData({
      name: cat.name,
      description: cat.description || '',
      color: cat.color || '#0284c7',
      isPlatformStandard: !!cat.isPlatformStandard,
      platformCategoryId: cat.platformCategoryId || '',
      masterCategoryId: cat.masterCategoryId || cat.platformCategoryId || ''
    });
    setShowCreateModal(true);
  };

  const handleSaveCategory = async () => {
    if (!categoryFormData.name.trim()) {
      toast.error('El nombre de la categoría es obligatorio');
      return;
    }
    if (!effectiveStoreId) {
      toast.error('Selecciona una tienda para gestionar sus categorías');
      return;
    }

    const trimmedName = categoryFormData.name.trim();
    // Check if it matches a platform category
    const matchedPlatform = matchPlatformCategory(trimmedName);

    try {
      if (editingCategory) {
        const oldName = editingCategory.name;
        const updatedCat: Category = {
          ...editingCategory,
          name: trimmedName,
          description: categoryFormData.description.trim(),
          color: categoryFormData.color,
          isPlatformStandard: !!matchedPlatform,
          platformCategoryId: matchedPlatform?.id || editingCategory.platformCategoryId,
          masterCategoryId: matchedPlatform?.id || editingCategory.masterCategoryId
        };

        // 1. Update local cache immediately
        const updatedList = updateCategoryInStoreCache(effectiveStoreId, updatedCat);
        setCategories(updatedList);

        // Update products with this category if renamed
        if (oldName.toLowerCase() !== trimmedName.toLowerCase()) {
          const updatedProds = products.map(p => {
            if (p.category?.toLowerCase() === oldName.toLowerCase()) {
              return { 
                ...p, 
                category: trimmedName,
                masterCategoryId: matchedPlatform?.id || p.masterCategoryId
              };
            }
            return p;
          });
          saveProductsToOfflineCache(effectiveStoreId, updatedProds);
          setProducts(updatedProds);
        }

        setShowCreateModal(false);
        toast.success(`Categoría "${trimmedName}" actualizada`);

        // 2. Async remote sync
        (async () => {
          try {
            await setDoc(doc(db, 'categories', editingCategory.id), {
              ...updatedCat,
              updatedAt: Date.now()
            }, { merge: true });
          } catch (e) {
            console.warn('Sync diferido de categoría:', e);
          }
        })();
      } else {
        const newCatId = `cat-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
        const newCat: Category = {
          id: newCatId,
          storeId: effectiveStoreId,
          name: trimmedName,
          description: categoryFormData.description.trim() || `Categoría de productos ${trimmedName}`,
          color: categoryFormData.color,
          isPlatformStandard: !!matchedPlatform,
          platformCategoryId: matchedPlatform?.id,
          masterCategoryId: matchedPlatform?.id,
          createdAt: Date.now()
        };

        // 1. Instant local update
        const updatedList = addCategoryToStoreCache(effectiveStoreId, newCat);
        setCategories(updatedList);
        setShowCreateModal(false);
        toast.success(`Categoría "${trimmedName}" añadida al catálogo`);

        // 2. Async remote sync
        (async () => {
          try {
            await setDoc(doc(db, 'categories', newCatId), newCat);
          } catch (e) {
            console.warn('Sync diferido de nueva categoría:', e);
          }
        })();
      }
    } catch (err) {
      console.error('Error guardando categoría:', err);
      toast.error('Error al guardar la categoría');
    }
  };

  const executeDeleteCategory = async (cat: Category) => {
    if (!cat || !effectiveStoreId) return;
    const catId = cat.id;
    setCategoryToDelete(null);

    // Instant local removal
    const updatedList = deleteCategoryFromStoreCache(effectiveStoreId, catId);
    setCategories(updatedList);
    toast.success(`Categoría "${cat.name}" eliminada`);

    // Async remote deletion
    (async () => {
      try {
        await deleteDoc(doc(db, 'categories', catId));
      } catch (err) {
        console.warn('Eliminación remota diferida:', err);
      }
    })();
  };

  const handleAdoptPlatformCategories = (selectedIds: string[]) => {
    if (!effectiveStoreId || selectedIds.length === 0) return;
    setShowPlatformCatalogModal(false);

    // Seed instantly to local cache
    const updated = seedPlatformCategoriesToStore(effectiveStoreId, selectedIds);
    setCategories(updated);
    toast.success(`¡Se agregaron ${selectedIds.length} categorías oficiales de la plataforma a tu tienda!`);

    // Async remote sync
    (async () => {
      try {
        const added = updated.filter(c => selectedIds.some(id => c.platformCategoryId === id));
        for (const cat of added) {
          await setDoc(doc(db, 'categories', cat.id), cat);
        }
      } catch (err) {
        console.warn('Sincronización remota diferida de categorías:', err);
      }
    })();
  };

  const handleSyncMasterCategories = async () => {
    setIsSyncingMaster(true);
    try {
      const synced = await seedMasterCategoriesIfEmpty(true);
      setMasterCategories(synced);
      toast.success(`Catálogo Maestro de ${synced.length} categorías sincronizado con la nube`);
    } catch (e) {
      toast.error('No se pudo completar la sincronización');
    } finally {
      setIsSyncingMaster(false);
    }
  };

  const handleApplyHomogenization = (currentCatName: string, officialName: string) => {
    if (!effectiveStoreId) return;

    // 1. Ensure official category exists in store categories
    const officialPlat = PLATFORM_CATEGORIES.find(c => c.name === officialName);
    if (officialPlat) {
      seedPlatformCategoriesToStore(effectiveStoreId, [officialPlat.id]);
    }

    // 2. Update all products that have currentCatName to officialName and set masterCategoryId
    const updatedProducts = products.map(p => {
      if (p.category?.trim().toLowerCase() === currentCatName.trim().toLowerCase()) {
        return { 
          ...p, 
          category: officialName,
          masterCategoryId: officialPlat?.id || p.masterCategoryId 
        };
      }
      return p;
    });

    saveProductsToOfflineCache(effectiveStoreId, updatedProducts);
    setProducts(updatedProducts);

    // Update categories list to ensure the official one is shown
    const updatedCats = getCategoriesFromOfflineCache(effectiveStoreId);
    setCategories(updatedCats);

    toast.success(`Productos actualizados a la categoría oficial "${officialName}"`);

    // 3. Sync to firestore in background
    (async () => {
      try {
        for (const p of updatedProducts) {
          if (p.category === officialName) {
            await setDoc(
              doc(db, 'products', p.id), 
              { category: officialName, masterCategoryId: officialPlat?.id || null }, 
              { merge: true }
            );
          }
        }
      } catch (e) {
        console.warn('Homogenización remota en background:', e);
      }
    })();
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header & Store Selector */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-card border border-border/80 p-5 rounded-2xl shadow-sm">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-black text-foreground flex items-center gap-2">
                Gestión de Categorías
                <Badge variant="outline" className="text-xs bg-emerald-500/10 text-emerald-600 border-emerald-500/30">
                  Catálogo Homogéneo
                </Badge>
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                Organiza las categorías de tu tienda y aprovecha la lista general oficial de la plataforma.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {availableStores.length > 1 && (
            <div className="flex items-center gap-2 bg-muted/60 px-3 py-1.5 rounded-xl border border-border">
              <StoreIcon className="w-4 h-4 text-muted-foreground" />
              <select
                value={effectiveStoreId}
                onChange={(e) => setSelectedStoreId(e.target.value)}
                className="bg-transparent text-xs font-bold text-foreground outline-none cursor-pointer"
              >
                {availableStores.map(s => (
                  <option key={s.id} value={s.id} className="bg-popover text-foreground">
                    {s.name || s.id}
                  </option>
                ))}
              </select>
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            onClick={handleSyncMasterCategories}
            disabled={isSyncingMaster}
            className="rounded-xl text-xs font-bold gap-1.5 h-9 border-primary/30 text-primary hover:bg-primary/10"
            title="Sincronizar el catálogo maestro de 22 categorías en la nube"
          >
            <Database className={`w-4 h-4 ${isSyncingMaster ? 'animate-spin text-primary' : 'text-primary'}`} />
            <span>{isSyncingMaster ? 'Sincronizando...' : 'Catálogo Central'}</span>
            <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 bg-primary/15 text-primary border-primary/20">
              {masterCategories.length}
            </Badge>
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setSelectedPlatformIds([]);
              setShowPlatformCatalogModal(true);
            }}
            className="rounded-xl text-xs font-bold gap-1.5 h-9 border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10"
          >
            <Sparkles className="w-4 h-4 text-amber-500" />
            <span>Lista General de Plataforma</span>
          </Button>

          <Button
            type="button"
            onClick={handleOpenCreate}
            className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold gap-1.5 h-9 shadow-md shadow-emerald-600/20"
          >
            <Plus className="w-4 h-4" />
            <span>Nueva Categoría</span>
          </Button>

          {onClose && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onClose}
              className="h-9 w-9 rounded-full"
            >
              <X className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>

      {/* Homogeneity Assistant Alert if discrepancies detected */}
      {nonStandardSuggestions.length > 0 && (
        <Card className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                  Asistente de Homogeneidad de Categorías
                </h3>
                <p className="text-xs text-amber-800/80 dark:text-amber-300/80 mt-0.5">
                  Se encontraron <strong>{nonStandardSuggestions.length} nombres no estandarizados</strong> en tus productos. Homologarlos permite que aparezcan en las comparativas de precios de toda la plataforma.
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => setShowHomogenizeModal(true)}
              className="bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shrink-0 gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Ver y Homologar ({nonStandardSuggestions.length})</span>
            </Button>
          </div>
        </Card>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl bg-card border border-border/80">
          <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Total Categorías</p>
          <p className="text-2xl font-black text-foreground mt-1">{categories.length}</p>
          <p className="text-[10px] text-muted-foreground mt-0.5">En {effectiveStoreName}</p>
        </div>
        <div className="p-4 rounded-xl bg-card border border-border/80">
          <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Oficiales Plataforma</p>
          <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {categories.filter(c => c.isPlatformStandard || matchPlatformCategory(c.name)).length}
          </p>
          <p className="text-[10px] text-muted-foreground mt-0.5">Estandarizadas</p>
        </div>
        <div className="p-4 rounded-xl bg-card border border-border/80">
          <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Personalizadas</p>
          <p className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
            {categories.filter(c => !c.isPlatformStandard && !matchPlatformCategory(c.name)).length}
          </p>
          <p className="text-[10px] text-muted-foreground mt-0.5">Exclusivas de tu tienda</p>
        </div>
        <div className="p-4 rounded-xl bg-card border border-border/80">
          <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Productos en Catálogo</p>
          <p className="text-2xl font-black text-foreground mt-1">{products.length}</p>
          <p className="text-[10px] text-muted-foreground mt-0.5">Distribuidos en categorías</p>
        </div>
      </div>

      {/* Search & Actions Bar */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
          <Input
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder="Buscar entre las categorías de la tienda..."
            className="pl-9 h-10 rounded-xl bg-card border-border"
          />
          {searchFilter && (
            <button
              onClick={() => setSearchFilter('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Categories Grid */}
      {loading ? (
        <div className="text-center py-12 space-y-3">
          <div className="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-muted-foreground">Cargando categorías...</p>
        </div>
      ) : filteredCategories.length === 0 ? (
        <div className="text-center py-12 bg-card border border-dashed border-border rounded-2xl p-8 space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-muted flex items-center justify-center mx-auto text-muted-foreground">
            <Layers className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-bold text-base text-foreground">No se encontraron categorías</h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
              Puedes adoptar las categorías recomendadas de la plataforma o crear categorías personalizadas para tu tienda.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Button
              type="button"
              onClick={() => setShowPlatformCatalogModal(true)}
              className="bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold gap-2"
            >
              <Sparkles className="w-4 h-4" />
              <span>Explorar Lista General de Plataforma</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handleOpenCreate}
              className="rounded-xl text-xs font-bold"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Crear Categoría
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredCategories.map((cat) => {
            const productCount = categoryCounts.get(cat.name.trim().toLowerCase()) || 0;
            const isPlatform = cat.isPlatformStandard || matchPlatformCategory(cat.name);
            const officialMatch = matchPlatformCategory(cat.name);

            return (
              <Card 
                key={cat.id} 
                className="p-4 bg-card border border-border/80 hover:border-border transition-all duration-150 rounded-2xl flex flex-col justify-between group shadow-sm hover:shadow-md"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div 
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 font-bold text-xs"
                        style={{ backgroundColor: cat.color || officialMatch?.color || '#0284c7' }}
                      >
                        <Tag className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-bold text-sm text-foreground truncate group-hover:text-primary transition-colors">
                          {cat.name}
                        </h4>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          {isPlatform ? (
                            <Badge variant="outline" className="text-[10px] font-bold bg-emerald-500/10 text-emerald-600 border-emerald-500/30 px-1.5 py-0">
                              Oficial Plataforma
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] font-bold bg-amber-500/10 text-amber-600 border-amber-500/30 px-1.5 py-0">
                              Personalizada
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleOpenEdit(cat)}
                        className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground"
                        title="Editar categoría"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setCategoryToDelete(cat)}
                        className="h-7 w-7 rounded-lg text-rose-500 hover:text-rose-600 hover:bg-rose-500/10"
                        title="Eliminar categoría"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>

                  <p className="text-xs text-muted-foreground line-clamp-2 min-h-[32px]">
                    {cat.description || officialMatch?.description || 'Sin descripción detallada.'}
                  </p>
                </div>

                <div className="pt-3 mt-3 border-t border-border flex items-center justify-between text-xs">
                  <span className="font-medium text-muted-foreground flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5" />
                    <strong>{productCount}</strong> {productCount === 1 ? 'producto' : 'productos'}
                  </span>
                  
                  <span className="text-[11px] text-muted-foreground/80">
                    ID: {cat.id.substring(0, 8)}...
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Platform General Categories Catalog Modal */}
      {showPlatformCatalogModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in duration-200">
          <Card className="w-full max-w-3xl p-4 sm:p-6 bg-card border border-border shadow-2xl rounded-2xl max-h-[90dvh] overflow-x-hidden flex flex-col space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-foreground">
                    Lista General Oficial de la Plataforma
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Estandariza tu tienda seleccionando las categorías oficiales diseñadas para el mercado
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setShowPlatformCatalogModal(false)}
                className="h-8 w-8 rounded-full"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            <div className="flex items-center justify-between gap-3 text-xs bg-muted/40 p-3 rounded-xl border border-border shrink-0">
              <span>
                Seleccionadas: <strong>{selectedPlatformIds.length}</strong> de {PLATFORM_CATEGORIES.length} categorías
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (selectedPlatformIds.length === PLATFORM_CATEGORIES.length) {
                      setSelectedPlatformIds([]);
                    } else {
                      setSelectedPlatformIds(PLATFORM_CATEGORIES.map(c => c.id));
                    }
                  }}
                  className="rounded-lg text-xs font-semibold h-7"
                >
                  {selectedPlatformIds.length === PLATFORM_CATEGORIES.length ? 'Deseleccionar Todas' : 'Seleccionar Todas'}
                </Button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {PLATFORM_CATEGORIES.map((pCat) => {
                  const alreadyInStore = categories.some(
                    c => c.name.toLowerCase().trim() === pCat.name.toLowerCase().trim() || c.platformCategoryId === pCat.id
                  );
                  const isSelected = selectedPlatformIds.includes(pCat.id);

                  return (
                    <div
                      key={pCat.id}
                      onClick={() => {
                        if (alreadyInStore) return;
                        if (isSelected) {
                          setSelectedPlatformIds(prev => prev.filter(id => id !== pCat.id));
                        } else {
                          setSelectedPlatformIds(prev => [...prev, pCat.id]);
                        }
                      }}
                      className={`p-3 rounded-xl border transition-all text-left flex items-start justify-between gap-3 ${
                        alreadyInStore 
                          ? 'bg-muted/30 border-border/50 opacity-60 cursor-default'
                          : isSelected
                            ? 'bg-amber-500/10 border-amber-500 shadow-sm cursor-pointer'
                            : 'bg-card border-border hover:border-muted-foreground/40 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div 
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0 font-bold text-xs"
                          style={{ backgroundColor: pCat.color }}
                        >
                          <Tag className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-foreground truncate">
                            {pCat.name}
                          </p>
                          <p className="text-[11px] text-muted-foreground line-clamp-2 mt-0.5">
                            {pCat.description}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0">
                        {alreadyInStore ? (
                          <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-600 border-emerald-500/30">
                            Activa
                          </Badge>
                        ) : isSelected ? (
                          <div className="w-5 h-5 rounded-full bg-amber-500 text-white flex items-center justify-center text-xs">
                            <Check className="w-3 h-3" />
                          </div>
                        ) : (
                          <div className="w-5 h-5 rounded-full border border-border" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border shrink-0">
              <span className="text-xs text-muted-foreground min-w-0">
                Las categorías seleccionadas se agregarán a tu tienda para que puedas asociar productos de inmediato.
              </span>
              <div className="flex flex-wrap items-center gap-2 ml-auto">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowPlatformCatalogModal(false)}
                  className="rounded-xl text-xs font-bold"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  onClick={() => handleAdoptPlatformCategories(selectedPlatformIds)}
                  disabled={selectedPlatformIds.length === 0}
                  className="bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold gap-2 px-4 shadow-md shadow-amber-600/20 whitespace-normal h-auto min-h-9 py-2"
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>Agregar {selectedPlatformIds.length} Categorías</span>
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Create / Edit Category Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in duration-200">
          <Card className="w-full max-w-md max-h-[90dvh] overflow-y-auto overflow-x-hidden p-5 sm:p-6 bg-card border border-border shadow-2xl rounded-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-foreground">
                    {editingCategory ? 'Editar Categoría' : 'Nueva Categoría'}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {effectiveStoreName}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setShowCreateModal(false)}
                className="h-8 w-8 rounded-full"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="text-xs font-bold text-foreground">Nombre de la Categoría *</label>
                <Input
                  value={categoryFormData.name}
                  onChange={(e) => setCategoryFormData({ ...categoryFormData, name: e.target.value })}
                  placeholder="Ej. Víveres y Granos, Ferretería, Aseo..."
                  className="mt-1 rounded-xl text-sm font-semibold"
                />
                {/* Platform match pill preview */}
                {categoryFormData.name.trim() && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px]">
                    {matchPlatformCategory(categoryFormData.name) ? (
                      <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-bold">
                        <CheckCircle2 className="w-3 h-3" /> Coincide con la categoría oficial "{matchPlatformCategory(categoryFormData.name)?.name}"
                      </span>
                    ) : (
                      <span className="text-amber-600 dark:text-amber-400 flex items-center gap-1">
                        <Info className="w-3 h-3" /> Se creará como categoría personalizada para tu tienda
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-bold text-foreground">Descripción Opcional</label>
                <Textarea
                  value={categoryFormData.description}
                  onChange={(e) => setCategoryFormData({ ...categoryFormData, description: e.target.value })}
                  placeholder="Productos que componen esta categoría..."
                  rows={3}
                  className="mt-1 rounded-xl text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground">Color de Identificación</label>
                <div className="flex items-center gap-2 mt-1.5">
                  {['#d97706', '#ca8a04', '#e11d48', '#0284c7', '#059669', '#7c3aed', '#db2777', '#57534e'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCategoryFormData({ ...categoryFormData, color: c })}
                      className={`w-7 h-7 rounded-full transition-transform ${categoryFormData.color === c ? 'scale-125 ring-2 ring-foreground ring-offset-2' : 'hover:scale-110'}`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-border">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowCreateModal(false)}
                className="rounded-xl text-xs font-bold"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={handleSaveCategory}
                className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold px-4"
              >
                {editingCategory ? 'Guardar Cambios' : 'Crear Categoría'}
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Homogenization Modal */}
      {showHomogenizeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in duration-200">
          <Card className="w-full max-w-xl p-4 sm:p-6 bg-card border border-border shadow-2xl rounded-2xl max-h-[90dvh] overflow-x-hidden flex flex-col space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-foreground">
                    Homogeneizar Categorías con la Plataforma
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Actualiza nombres dispersos a la lista estándar oficial
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setShowHomogenizeModal(false)}
                className="h-8 w-8 rounded-full"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {nonStandardSuggestions.map((sug, idx) => (
                <div 
                  key={idx}
                  className="p-3.5 rounded-xl bg-muted/40 border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-rose-600 dark:text-rose-400 line-through">
                        "{sug.currentCategory}"
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      <span className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        "{sug.suggestedOfficial.name}"
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Afecta a <strong>{sug.count}</strong> productos en tu catálogo
                    </p>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleApplyHomogenization(sug.currentCategory, sug.suggestedOfficial.name)}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold gap-1.5 shrink-0"
                  >
                    <span>Homologar</span>
                  </Button>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end pt-3 border-t border-border shrink-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowHomogenizeModal(false)}
                className="rounded-xl text-xs font-bold"
              >
                Cerrar
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Delete Category Confirmation Dialog */}
      {categoryToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in duration-200">
          <Card className="w-full max-w-md max-h-[90dvh] overflow-y-auto overflow-x-hidden p-5 sm:p-6 bg-card border border-border shadow-2xl rounded-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-black text-foreground break-words">
                  ¿Eliminar categoría "{categoryToDelete.name}"?
                </h3>
                <p className="text-xs text-muted-foreground mt-1">
                  Se quitará de la lista de categorías activas de tu tienda. Los productos que tenían asignada esta categoría conservarán su nombre hasta que los reasignes.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCategoryToDelete(null)}
                className="rounded-xl text-xs font-bold"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={() => executeDeleteCategory(categoryToDelete)}
                className="bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold px-4 shadow-md shadow-rose-600/20"
              >
                Eliminar Categoría
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
