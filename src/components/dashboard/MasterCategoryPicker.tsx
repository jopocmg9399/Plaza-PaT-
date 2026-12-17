import React, { useState, useMemo, useEffect, useRef } from 'react';
import { MasterCategory } from '../../types';
import { 
  subscribeToMasterCategories, 
  getCachedMasterCategories, 
  findMasterCategoryMatch,
  seedMasterCategoriesIfEmpty
} from '../../services/masterCategoriesService';
import { 
  Search, 
  Check, 
  ChevronDown, 
  Sparkles, 
  Layers, 
  AlertCircle, 
  Info, 
  CheckCircle2, 
  Database,
  ArrowRight
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface MasterCategoryPickerProps {
  value: string; // The category name currently saved
  masterCategoryId?: string;
  productName?: string; // Optional product name to suggest auto-matching
  onChange: (categoryName: string, masterCategoryId: string) => void;
  onOpenCategoryManager?: () => void;
  className?: string;
}

export default function MasterCategoryPicker({
  value,
  masterCategoryId,
  productName = '',
  onChange,
  onOpenCategoryManager,
  className = '',
}: MasterCategoryPickerProps) {
  const [masterCategories, setMasterCategories] = useState<MasterCategory[]>(getCachedMasterCategories);
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSeedingFirestore, setIsSeedingFirestore] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Subscribe to live Firestore master categories
  useEffect(() => {
    const unsubscribe = subscribeToMasterCategories((cats) => {
      if (cats && cats.length > 0) {
        setMasterCategories(cats);
      }
    });
    return () => unsubscribe();
  }, []);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Find currently selected category object
  const selectedCategory = useMemo(() => {
    if (masterCategoryId) {
      const byId = masterCategories.find((c) => c.id === masterCategoryId);
      if (byId) return byId;
    }
    if (value) {
      const byName = masterCategories.find(
        (c) => c.name.toLowerCase().trim() === value.toLowerCase().trim()
      );
      if (byName) return byName;
    }
    return null;
  }, [masterCategories, masterCategoryId, value]);

  // Check if current value is non-standard / legacy
  const isLegacyNonStandard = useMemo(() => {
    if (!value || !value.trim()) return false;
    return !selectedCategory;
  }, [value, selectedCategory]);

  // Smart suggestion based on product name or legacy category
  const suggestedCategory = useMemo(() => {
    if (productName && productName.trim().length > 2) {
      const match = findMasterCategoryMatch(productName, masterCategories);
      if (match && match.id !== selectedCategory?.id) return match;
    }
    if (isLegacyNonStandard && value) {
      const match = findMasterCategoryMatch(value, masterCategories);
      if (match) return match;
    }
    return null;
  }, [productName, value, isLegacyNonStandard, selectedCategory, masterCategories]);

  // Filtered categories according to search
  const filteredCategories = useMemo(() => {
    if (!searchQuery.trim()) return masterCategories;
    const q = searchQuery.toLowerCase().trim();
    return masterCategories.filter((c) => {
      const matchName = c.name.toLowerCase().includes(q);
      const matchDesc = c.description?.toLowerCase().includes(q);
      const matchKeywords = c.suggestedKeywords?.some((kw) => kw.toLowerCase().includes(q));
      return matchName || matchDesc || matchKeywords;
    });
  }, [masterCategories, searchQuery]);

  const handleSelect = (cat: MasterCategory) => {
    onChange(cat.name, cat.id);
    setIsOpen(false);
    setSearchQuery('');
  };

  const handleManualSyncFirestore = async () => {
    setIsSeedingFirestore(true);
    try {
      const seeded = await seedMasterCategoriesIfEmpty(true);
      setMasterCategories(seeded);
    } finally {
      setIsSeedingFirestore(false);
    }
  };

  return (
    <div className={cn("space-y-2", className)} ref={dropdownRef}>
      {/* Header Label with Homogeneity Badge */}
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
          <span>Categoría Maestra Oficial</span>
          {selectedCategory ? (
            <Badge 
              variant="outline" 
              className="text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 px-1.5 py-0 flex items-center gap-1"
            >
              <CheckCircle2 className="w-3 h-3" />
              Homogénea (Oficial)
            </Badge>
          ) : isLegacyNonStandard ? (
            <Badge 
              variant="outline" 
              className="text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30 px-1.5 py-0 flex items-center gap-1"
            >
              <AlertCircle className="w-3 h-3" />
              No estandarizada
            </Badge>
          ) : (
            <Badge 
              variant="outline" 
              className="text-[10px] font-semibold text-muted-foreground border-border px-1.5 py-0"
            >
              Requerida
            </Badge>
          )}
        </label>

        {onOpenCategoryManager && (
          <button
            type="button"
            onClick={onOpenCategoryManager}
            className="text-[11px] text-primary hover:underline font-semibold flex items-center gap-1"
          >
            <Layers className="w-3 h-3" />
            Catálogo Maestro
          </button>
        )}
      </div>

      {/* Legacy Non-Standard Warning Banner with 1-Click Fix */}
      {isLegacyNonStandard && (
        <div className="p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="font-semibold">
              Categoría no homologada: <span className="underline font-bold">"{value}"</span>
            </p>
            <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
              Para garantizar que este producto aparezca en las búsquedas y comparativas de precios de toda la plataforma, selecciona una categoría oficial.
            </p>
            {suggestedCategory && (
              <button
                type="button"
                onClick={() => handleSelect(suggestedCategory)}
                className="mt-2 text-xs font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-500/20 hover:bg-emerald-500/30 px-2.5 py-1 rounded-lg border border-emerald-500/30 flex items-center gap-1.5 transition-colors"
              >
                <Sparkles className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                <span>Homologar a "{suggestedCategory.name}"</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Smart Auto-Suggestion chip based on product name */}
      {!selectedCategory && suggestedCategory && !isLegacyNonStandard && (
        <div className="flex items-center justify-between p-2 bg-primary/5 border border-primary/20 rounded-xl text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-3.5 h-3.5 text-primary shrink-0 animate-pulse" />
            <span className="text-muted-foreground truncate">
              Sugerencia inteligente:
            </span>
            <span className="font-bold text-foreground truncate">
              {suggestedCategory.name}
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleSelect(suggestedCategory)}
            className="text-[11px] font-bold text-primary hover:underline shrink-0 ml-2"
          >
            Aplicar
          </button>
        </div>
      )}

      {/* Main Trigger / Selector Field */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className={cn(
            "w-full flex items-center justify-between p-3 rounded-xl border text-left transition-all text-sm",
            isOpen ? "ring-2 ring-primary border-transparent bg-background shadow-md" : "bg-background hover:bg-muted/40 border-input",
            !selectedCategory && "text-muted-foreground"
          )}
        >
          {selectedCategory ? (
            <div className="flex items-center gap-2.5 min-w-0">
              <span 
                className="w-3.5 h-3.5 rounded-full shrink-0 shadow-sm ring-1 ring-black/10" 
                style={{ backgroundColor: selectedCategory.color }} 
              />
              <div className="min-w-0">
                <p className="font-bold text-foreground text-sm truncate leading-tight">
                  {selectedCategory.name}
                </p>
                <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                  {selectedCategory.description}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-muted-foreground" />
              <span className="font-medium">
                {value ? `Categoría: ${value} (Elegir oficial)` : 'Seleccionar categoría oficial de la plataforma...'}
              </span>
            </div>
          )}

          <div className="flex items-center gap-1.5 shrink-0 ml-2 text-muted-foreground">
            {selectedCategory && (
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/70 hidden sm:inline">
                Cambiar
              </span>
            )}
            <ChevronDown className={cn("w-4 h-4 transition-transform duration-200", isOpen && "rotate-180")} />
          </div>
        </button>

        {/* Dropdown Menu */}
        {isOpen && (
          <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-popover text-popover-foreground border border-border rounded-xl shadow-2xl p-2.5 space-y-2 animate-in fade-in-50 zoom-in-95 duration-150 max-h-[380px] flex flex-col">
            {/* Search filter input inside dropdown */}
            <div className="relative shrink-0">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar categoría oficial por nombre o producto (ej: arroz, detergente)..."
                className="pl-8 text-xs h-9 rounded-lg font-medium"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground text-xs"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Platform Master Banner */}
            <div className="flex items-center justify-between px-1 text-[11px] text-muted-foreground shrink-0 border-b border-border/50 pb-1.5">
              <span className="flex items-center gap-1 font-semibold">
                <Database className="w-3 h-3 text-primary" />
                Catálogo Maestro Homogéneo ({masterCategories.length} categorías)
              </span>
              <button
                type="button"
                onClick={handleManualSyncFirestore}
                disabled={isSeedingFirestore}
                className="text-[10px] text-primary hover:underline disabled:opacity-50"
                title="Sincronizar y verificar categorías maestras"
              >
                {isSeedingFirestore ? 'Sincronizando...' : 'Sincronizar'}
              </button>
            </div>

            {/* List of master categories */}
            <div className="overflow-y-auto space-y-1 pr-1 flex-1 min-h-0">
              {filteredCategories.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground space-y-2">
                  <p>No se encontraron categorías oficiales con "{searchQuery}".</p>
                  <p className="text-[11px]">
                    Para mantener la homogeneidad del mercado, los productos deben pertenecer a una de las categorías maestras predefinidas.
                  </p>
                </div>
              ) : (
                filteredCategories.map((cat) => {
                  const isSelected = selectedCategory?.id === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => handleSelect(cat)}
                      className={cn(
                        "w-full text-left p-2.5 rounded-lg border transition-all flex items-start gap-2.5 group",
                        isSelected
                          ? "bg-primary/10 border-primary text-foreground font-bold shadow-xs"
                          : "bg-background hover:bg-muted/70 border-border text-foreground/90"
                      )}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0 mt-0.5 shadow-xs"
                        style={{ backgroundColor: cat.color }}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-xs font-bold truncate group-hover:text-primary transition-colors">
                            {cat.name}
                          </p>
                          {isSelected && (
                            <Check className="w-4 h-4 text-primary shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground line-clamp-2 mt-0.5 leading-snug font-normal">
                          {cat.description}
                        </p>
                        {cat.suggestedKeywords && cat.suggestedKeywords.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {cat.suggestedKeywords.slice(0, 5).map((kw) => (
                              <span
                                key={kw}
                                className="text-[9px] px-1.5 py-0.2 rounded bg-muted text-muted-foreground font-medium"
                              >
                                {kw}
                              </span>
                            ))}
                            {cat.suggestedKeywords.length > 5 && (
                              <span className="text-[9px] text-muted-foreground/60 font-medium">
                                +{cat.suggestedKeywords.length - 5}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Footer reassurance */}
            <div className="pt-1.5 border-t border-border text-[10px] text-muted-foreground flex items-center gap-1 px-1 shrink-0">
              <Info className="w-3 h-3 shrink-0" />
              <span>Garantiza precios comparables y categorización uniforme en toda la plataforma.</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
