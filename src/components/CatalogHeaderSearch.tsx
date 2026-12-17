import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { 
  Search, 
  X, 
  Tag, 
  Sparkles, 
  History, 
  Clock, 
  ArrowRight, 
  Package, 
  Layers, 
  TrendingUp, 
  Store as StoreIcon,
  MapPin
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Product, Store } from '../types';
import { cn, matchesSearchTokens } from '../lib/utils';
import { 
  getProductSuggestions, 
  highlightFuzzyMatch, 
  getRecentSearches, 
  saveRecentSearch, 
  clearRecentSearches, 
  POPULAR_SEARCH_SUGGESTIONS 
} from '../lib/fuzzySearch';

export type SearchableProduct = Product & {
  storeName?: string;
  province?: string;
  municipality?: string;
  locality?: string;
  distanceKm?: number | null;
};

interface CatalogHeaderSearchProps {
  products: SearchableProduct[];
  stores?: Store[];
  searchTarget?: 'all' | 'stores' | 'products';
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onSelectCategory?: (category: string) => void;
  onSelectProduct?: (product: SearchableProduct) => void;
  onSelectStore?: (store: Store) => void;
  onSubmitSearch?: () => void;
  submitLabel?: string;
  geoLabel?: string;
  onClearGeoFilter?: () => void;
  fallbackMarketplaceUrl?: string;
  fallbackMarketplaceLabel?: string;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
}

export default function CatalogHeaderSearch({
  products = [],
  stores = [],
  searchTarget = 'all',
  searchQuery,
  onSearchChange,
  onSelectCategory,
  onSelectProduct,
  onSelectStore,
  onSubmitSearch,
  submitLabel = 'Buscar',
  geoLabel,
  onClearGeoFilter,
  fallbackMarketplaceUrl,
  fallbackMarketplaceLabel,
  placeholder = 'Buscar productos...',
  className = '',
  inputClassName = ''
}: CatalogHeaderSearchProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Cargar búsquedas recientes
  const reloadRecentSearches = useCallback(() => {
    setRecentSearches(getRecentSearches());
  }, []);

  useEffect(() => {
    reloadRecentSearches();
  }, [reloadRecentSearches]);

  // Coincidencias de tiendas (cuando se proveen tiendas en Plaza Central)
  const matchingStores = useMemo(() => {
    const q = searchQuery.trim();
    if (!q || !stores.length || searchTarget === 'products') return [];
    return stores
      .filter((st) =>
        matchesSearchTokens(
          [
            st.name,
            st.description,
            st.location?.province,
            st.location?.municipality,
            st.location?.locality,
            st.location?.address,
            st.settings?.homeDeliveryPlaces
          ],
          q
        )
      )
      .slice(0, 4);
  }, [stores, searchQuery, searchTarget]);

  // Obtener sugerencias difusas a medida que el usuario escribe
  const suggestions = useMemo(() => {
    if (searchTarget === 'stores') {
      return { products: [], categories: [], didYouMean: null, totalMatches: 0 };
    }
    return getProductSuggestions(products, searchQuery, 6);
  }, [products, searchQuery, searchTarget]);

  // Total de elementos navegables en el dropdown
  const navigableItemsCount = useMemo(() => {
    if (searchQuery.trim().length > 0) {
      let count = matchingStores.length + suggestions.products.length;
      if (suggestions.categories.length > 0) count += suggestions.categories.length;
      if (suggestions.didYouMean) count += 1;
      return count;
    } else {
      return recentSearches.length + Math.min(4, POPULAR_SEARCH_SUGGESTIONS.length);
    }
  }, [searchQuery, matchingStores.length, suggestions, recentSearches]);

  // Manejar clics fuera para cerrar
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Manejar selección de tienda
  const handleSelectStoreItem = (store: Store) => {
    saveRecentSearch(store.name);
    reloadRecentSearches();
    setIsOpen(false);
    setSelectedIndex(-1);
    if (onSelectStore) {
      onSelectStore(store);
    }
  };

  // Manejar selección de producto
  const handleSelectProduct = (product: SearchableProduct) => {
    saveRecentSearch(product.name);
    reloadRecentSearches();
    onSearchChange(product.name);
    setIsOpen(false);
    setSelectedIndex(-1);

    if (onSelectProduct) {
      onSelectProduct(product);
    }

    // Desplazar suavemente hasta el producto en la cuadrícula
    setTimeout(() => {
      const elem = document.getElementById(`product-${product.id}`);
      if (elem) {
        elem.scrollIntoView({ behavior: 'smooth', block: 'center' });
        elem.classList.add('ring-4', 'ring-amber-400', 'transition-all');
        setTimeout(() => {
          elem.classList.remove('ring-4', 'ring-amber-400');
        }, 1800);
      }
    }, 100);
  };

  // Manejar selección de término o categoría
  const handleSelectTerm = (term: string) => {
    saveRecentSearch(term);
    reloadRecentSearches();
    onSearchChange(term);
    setIsOpen(false);
    setSelectedIndex(-1);
  };

  const handleSelectCategory = (catName: string) => {
    saveRecentSearch(catName);
    reloadRecentSearches();
    if (onSelectCategory) {
      onSelectCategory(catName);
      onSearchChange('');
    } else {
      onSearchChange(catName);
    }
    setIsOpen(false);
    setSelectedIndex(-1);
  };

  const handleClearHistory = (e: React.MouseEvent) => {
    e.stopPropagation();
    clearRecentSearches();
    setRecentSearches([]);
  };

  // Navegación accesible por teclado (Flechas, Enter, Escape)
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown') {
        setIsOpen(true);
      } else if (e.key === 'Enter' && onSubmitSearch) {
        if (searchQuery.trim().length > 1) {
          saveRecentSearch(searchQuery.trim());
          reloadRecentSearches();
        }
        onSubmitSearch();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev < navigableItemsCount - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev > 0 ? prev - 1 : navigableItemsCount - 1));
    } else if (e.key === 'Escape') {
      setIsOpen(false);
      setSelectedIndex(-1);
      inputRef.current?.blur();
    } else if (e.key === 'Enter') {
      if (selectedIndex >= 0) {
        e.preventDefault();
        if (searchQuery.trim().length > 0) {
          if (selectedIndex < matchingStores.length) {
            handleSelectStoreItem(matchingStores[selectedIndex]);
          } else {
            const prodIdx = selectedIndex - matchingStores.length;
            if (prodIdx < suggestions.products.length) {
              handleSelectProduct(suggestions.products[prodIdx]);
            } else {
              const catIdx = prodIdx - suggestions.products.length;
              if (catIdx < suggestions.categories.length) {
                handleSelectCategory(suggestions.categories[catIdx].name);
              } else if (suggestions.didYouMean) {
                handleSelectTerm(suggestions.didYouMean);
              }
            }
          }
        } else {
          if (selectedIndex < recentSearches.length) {
            handleSelectTerm(recentSearches[selectedIndex]);
          } else {
            const popIdx = selectedIndex - recentSearches.length;
            if (POPULAR_SEARCH_SUGGESTIONS[popIdx]) {
              handleSelectTerm(POPULAR_SEARCH_SUGGESTIONS[popIdx]);
            }
          }
        }
      } else {
        if (searchQuery.trim().length > 1) {
          saveRecentSearch(searchQuery.trim());
          reloadRecentSearches();
        }
        setIsOpen(false);
        onSubmitSearch?.();
      }
    }
  };

  const hasQuery = searchQuery.trim().length > 0;
  const totalQueryMatches = matchingStores.length + suggestions.totalMatches;

  return (
    <div ref={containerRef} className={cn('relative w-full', className)}>
      {/* Search Input Bar */}
      <div className="relative flex items-center w-full gap-2">
        <div className="relative flex items-center flex-1 min-w-0">
          <Search className="absolute left-3.5 h-4 w-4 text-primary pointer-events-none shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => {
              onSearchChange(e.target.value);
              setIsOpen(true);
              setSelectedIndex(-1);
            }}
            onFocus={() => {
              setIsOpen(true);
              reloadRecentSearches();
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            aria-label="Buscar en el catálogo"
            aria-expanded={isOpen}
            role="combobox"
            className={cn(
              'w-full h-10 sm:h-11 pl-10 pr-9 rounded-xl sm:rounded-2xl bg-muted/60 hover:bg-muted/90 focus:bg-background border border-border/80 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 transition-all shadow-xs',
              inputClassName
            )}
          />

          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                setIsOpen(true);
                setSelectedIndex(-1);
                inputRef.current?.focus();
              }}
              className="absolute right-2.5 p-1 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              title="Limpiar búsqueda"
              aria-label="Limpiar búsqueda"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {onSubmitSearch && (
          <button
            type="button"
            onClick={() => {
              if (searchQuery.trim().length > 1) {
                saveRecentSearch(searchQuery.trim());
                reloadRecentSearches();
              }
              setIsOpen(false);
              onSubmitSearch();
            }}
            className="h-10 sm:h-11 px-4 rounded-xl sm:rounded-2xl font-black text-[11px] sm:text-xs uppercase tracking-wider shrink-0 bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm inline-flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
          >
            <span>{submitLabel}</span>
            <ArrowRight className="h-3.5 w-3.5 hidden sm:inline" />
          </button>
        )}
      </div>

      {/* Real-time Fuzzy Suggestions Dropdown (Guaranteed readable width, never squished) */}
      {isOpen && (
        <div className="absolute top-full left-0 mt-2 w-full min-w-[min(320px,calc(100vw-1.5rem))] sm:min-w-[440px] max-w-[calc(100vw-1.5rem)] p-2.5 bg-popover text-popover-foreground border border-border rounded-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in-50 slide-in-from-top-2 duration-150 max-h-[75vh] sm:max-h-[480px] flex flex-col">
          {geoLabel && (
            <div className="mb-1.5 px-2.5 py-1.5 rounded-xl bg-primary/8 border border-primary/20 flex items-center justify-between gap-2 text-[11px]">
              <span className="flex items-center gap-1.5 font-semibold text-foreground truncate">
                <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
                <span className="truncate">Zona activa: {geoLabel}</span>
              </span>
              {onClearGeoFilter && (
                <button
                  type="button"
                  onClick={() => onClearGeoFilter()}
                  className="text-[10px] font-bold text-primary hover:underline shrink-0 whitespace-nowrap cursor-pointer"
                >
                  Toda Cuba
                </button>
              )}
            </div>
          )}
          
          {/* A. ESTADO CON CONSULTA ACTIVA */}
          {hasQuery ? (
            <div className="overflow-y-auto flex-1 divide-y divide-border/30">
              
              {/* Tiendas Coincidentes */}
              {matchingStores.length > 0 && (
                <div className="pb-2">
                  <div className="text-[10px] font-black text-muted-foreground px-2 py-1 uppercase tracking-wider flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <StoreIcon className="w-3 h-3 text-primary" />
                      <span>Tiendas Coincidentes</span>
                    </span>
                    <span className="text-[9px] font-bold text-primary">
                      {matchingStores.length} tienda{matchingStores.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="space-y-1 pt-1">
                    {matchingStores.map((st, idx) => {
                      const isSelected = selectedIndex === idx;
                      const stLogo = st.logo || st.settings?.logo;
                      return (
                        <button
                          key={`search-sugg-store-${st.id || idx}`}
                          type="button"
                          onClick={() => handleSelectStoreItem(st)}
                          className={cn(
                            'w-full flex items-center gap-3 p-2 rounded-xl transition-all text-left cursor-pointer group',
                            isSelected
                              ? 'bg-primary/15 border border-primary/40'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800/70 border border-transparent'
                          )}
                        >
                          <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-800 overflow-hidden shrink-0 border border-border/60 flex items-center justify-center p-0.5">
                            {stLogo ? (
                              <img src={stLogo} alt={st.name} className="w-full h-full object-contain" />
                            ) : (
                              <StoreIcon className="w-4 h-4 text-primary" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-xs font-extrabold text-foreground truncate group-hover:text-primary transition-colors">
                              {highlightFuzzyMatch(st.name, searchQuery)}
                            </div>
                            <div className="text-[10px] text-muted-foreground flex items-center gap-1 truncate mt-0.5">
                              <MapPin className="w-2.5 h-2.5 text-primary shrink-0" />
                              <span className="truncate">
                                {[st.location?.municipality, st.location?.province].filter(Boolean).join(', ') || 'Cuba'}
                              </span>
                            </div>
                          </div>
                          <ArrowRight className="w-3.5 h-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Sugerencia Did You Mean / ¿Quisiste decir? */}
              {suggestions.didYouMean && (
                <div className="p-2 mb-1 bg-amber-500/10 dark:bg-amber-500/15 border border-amber-500/30 rounded-xl flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs text-amber-900 dark:text-amber-200">
                    <Sparkles className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>¿Quisiste decir: <strong className="underline cursor-pointer" onClick={() => handleSelectTerm(suggestions.didYouMean!)}>{suggestions.didYouMean}</strong>?</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectTerm(suggestions.didYouMean!)}
                    className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-300 hover:underline px-2 py-0.5 rounded-md bg-amber-500/20 shrink-0"
                  >
                    Usar
                  </button>
                </div>
              )}

              {/* Categorías sugeridas */}
              {suggestions.categories.length > 0 && (
                <div className="pb-2">
                  <div className="text-[10px] font-black text-muted-foreground px-2 py-1 uppercase tracking-wider flex items-center gap-1.5">
                    <Tag className="w-3 h-3 text-amber-500" />
                    <span>Categorías Relacionadas</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 px-2 pt-1">
                    {suggestions.categories.map((cat, idx) => {
                      const itemIdx = matchingStores.length + suggestions.products.length + idx;
                      const isSelected = selectedIndex === itemIdx;
                      return (
                        <button
                          key={cat.name}
                          type="button"
                          onClick={() => handleSelectCategory(cat.name)}
                          className={cn(
                            'text-xs font-bold px-2.5 py-1 rounded-xl border transition-all flex items-center gap-1.5 cursor-pointer text-left',
                            isSelected
                              ? 'bg-amber-500 text-white border-amber-500'
                              : 'bg-muted/50 hover:bg-muted text-foreground border-border/60 hover:border-amber-500/40'
                          )}
                        >
                          <span>{highlightFuzzyMatch(cat.name, searchQuery)}</span>
                          <span className={cn('text-[10px] px-1.5 py-0.2 rounded-full font-black', isSelected ? 'bg-black/20 text-white' : 'bg-background text-muted-foreground')}>
                            {cat.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Lista de Productos sugeridos con Búsqueda Difusa */}
              {suggestions.products.length > 0 ? (
                <div className="pt-2">
                  <div className="text-[10px] font-black text-muted-foreground px-2 py-1 uppercase tracking-wider flex items-center justify-between">
                    <span>Productos Coincidentes</span>
                    <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400">
                      {suggestions.totalMatches} encontrado{suggestions.totalMatches === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="space-y-1 pt-1">
                    {suggestions.products.map((p, idx) => {
                      const isSelected = selectedIndex === (matchingStores.length + idx);
                      const inStock = p.stock > 0;
                      const hasWholesale = p.wholesaleTiers && p.wholesaleTiers.length > 0;
                      const hasPackaging = p.packagingOptions && p.packagingOptions.length > 0;

                      return (
                        <button
                          key={`search-sugg-prod-${p.id || idx}-${idx}`}
                          type="button"
                          onClick={() => handleSelectProduct(p)}
                          className={cn(
                            'w-full flex items-center gap-3 p-2 rounded-xl transition-all text-left cursor-pointer group',
                            isSelected
                              ? 'bg-amber-500/15 border border-amber-500/40 dark:bg-amber-500/20'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800/70 border border-transparent'
                          )}
                        >
                          {/* Miniatura del producto */}
                          <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0 border border-border/50 flex items-center justify-center relative">
                            {p.image || p.imageUrl ? (
                              <img
                                src={p.image || p.imageUrl}
                                alt={p.name}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                onError={(e) => {
                                  (e.currentTarget as HTMLImageElement).src = '/icon.svg';
                                }}
                              />
                            ) : (
                              <Package className="w-5 h-5 text-muted-foreground" />
                            )}
                            {!inStock && (
                              <span className="absolute inset-0 bg-black/60 text-white text-[8px] font-black uppercase flex items-center justify-center text-center p-0.5">
                                Agotado
                              </span>
                            )}
                          </div>

                          {/* Detalles del producto */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-bold text-foreground truncate block group-hover:text-primary transition-colors">
                                {highlightFuzzyMatch(p.name, searchQuery)}
                              </span>
                              <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 shrink-0">
                                ${p.price.toLocaleString()} <span className="text-[10px] font-normal">{p.currency || 'CUP'}</span>
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[10px] text-muted-foreground">
                              {p.category && (
                                <span className="truncate max-w-[120px]">
                                  {highlightFuzzyMatch(p.category, searchQuery)}
                                </span>
                              )}
                              {p.storeName && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-semibold text-foreground/80 truncate max-w-[140px]">
                                    {highlightFuzzyMatch(p.storeName, searchQuery)}
                                  </span>
                                </>
                              )}
                              {(p.municipality || p.province) && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-0.5 text-primary/90 font-medium truncate max-w-[160px]">
                                    <MapPin className="w-2.5 h-2.5 shrink-0" />
                                    {highlightFuzzyMatch(
                                      [p.municipality, p.province].filter(Boolean).join(', '),
                                      searchQuery
                                    )}
                                  </span>
                                </>
                              )}
                              {typeof p.distanceKm === 'number' && !isNaN(p.distanceKm) && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                                    ~{p.distanceKm} km
                                  </span>
                                </>
                              )}
                              {hasPackaging && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-amber-600 dark:text-amber-400 font-semibold flex items-center gap-0.5">
                                    <Layers className="w-2.5 h-2.5" />
                                    {p.packagingOptions![0].name}
                                  </span>
                                </>
                              )}
                              {hasWholesale && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-indigo-600 dark:text-indigo-400 font-semibold">
                                    Mayoreo
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          <ArrowRight className="w-3.5 h-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0 hidden sm:block" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : matchingStores.length === 0 ? (
                <div className="py-6 px-4 text-center space-y-2.5">
                  <div className="w-10 h-10 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                    <Search className="w-5 h-5" />
                  </div>
                  <p className="text-xs font-bold text-foreground">
                    No encontramos resultados para "{searchQuery}"{geoLabel ? ` en ${geoLabel}` : ''}
                  </p>
                  <p className="text-[11px] text-muted-foreground max-w-xs mx-auto">
                    Prueba buscando por sinónimos, tienda, categoría (ej. <em>arroz, aceite, cerveza</em>){geoLabel ? ' o amplía el filtro geográfico a toda Cuba' : ''}.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    {geoLabel && onClearGeoFilter && (
                      <button
                        type="button"
                        onClick={() => onClearGeoFilter()}
                        className="px-3 py-1.5 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary text-[11px] font-bold transition-colors cursor-pointer"
                      >
                        Buscar en toda Cuba
                      </button>
                    )}
                    {fallbackMarketplaceUrl && (
                      <Link
                        to={fallbackMarketplaceUrl}
                        onClick={() => setIsOpen(false)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold transition-colors"
                      >
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span>{fallbackMarketplaceLabel || 'Buscar en mercados cercanos'}</span>
                      </Link>
                    )}
                  </div>
                </div>
              ) : null}

              {/* Botón inferior: Ver todos los resultados filtrados */}
              {(totalQueryMatches > 0 || fallbackMarketplaceUrl) && (
                <div className="pt-2 space-y-1.5">
                  {totalQueryMatches > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        saveRecentSearch(searchQuery);
                        reloadRecentSearches();
                        setIsOpen(false);
                        onSubmitSearch?.();
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-500 hover:text-white dark:hover:bg-amber-500 text-xs font-bold text-center transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>Ver todos los resultados ({totalQueryMatches})</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {fallbackMarketplaceUrl && suggestions.totalMatches > 0 && (
                    <Link
                      to={fallbackMarketplaceUrl}
                      onClick={() => setIsOpen(false)}
                      className="w-full py-1.5 px-3 rounded-xl border border-border hover:bg-muted text-[11px] font-semibold text-muted-foreground hover:text-foreground transition-colors flex items-center justify-center gap-1.5"
                    >
                      <MapPin className="w-3 h-3 text-primary shrink-0" />
                      <span>{fallbackMarketplaceLabel || 'Comparar en mercados cercanos'}</span>
                    </Link>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* B. ESTADO INICIAL (SIN CONSULTA): Búsquedas Recientes y Populares */
            <div className="space-y-3 p-1">
              {/* Búsquedas recientes */}
              {recentSearches.length > 0 && (
                <div>
                  <div className="flex items-center justify-between text-[10px] font-black text-muted-foreground px-2 py-1 uppercase tracking-wider">
                    <span className="flex items-center gap-1.5">
                      <History className="w-3 h-3 text-amber-500" />
                      Búsquedas Recientes
                    </span>
                    <button
                      type="button"
                      onClick={handleClearHistory}
                      className="text-[10px] font-bold text-muted-foreground hover:text-rose-500 transition-colors cursor-pointer"
                    >
                      Borrar Historial
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 px-2 pt-1">
                    {recentSearches.map((term, idx) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => handleSelectTerm(term)}
                        className={cn(
                          'text-xs font-medium px-2.5 py-1 rounded-xl bg-muted/60 hover:bg-muted text-foreground border border-border/50 hover:border-amber-500/40 transition-all flex items-center gap-1.5 cursor-pointer',
                          selectedIndex === idx && 'bg-amber-500 text-white border-amber-500'
                        )}
                      >
                        <Clock className="w-3 h-3 opacity-60" />
                        <span>{term}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Tendencias / Sugerencias populares */}
              <div>
                <div className="text-[10px] font-black text-muted-foreground px-2 py-1 uppercase tracking-wider flex items-center gap-1.5">
                  <TrendingUp className="w-3 h-3 text-emerald-500" />
                  <span>Sugerencias Populares</span>
                </div>
                <div className="flex flex-wrap gap-1.5 px-2 pt-1">
                  {POPULAR_SEARCH_SUGGESTIONS.map((term, idx) => {
                    const itemIdx = recentSearches.length + idx;
                    return (
                      <button
                        key={term}
                        type="button"
                        onClick={() => handleSelectTerm(term)}
                        className={cn(
                          'text-xs font-semibold px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-500/10 text-foreground border border-transparent hover:border-amber-500/30 transition-all cursor-pointer',
                          selectedIndex === itemIdx && 'bg-amber-500 text-white'
                        )}
                      >
                        {term}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tip explicativo */}
              <div className="text-[10px] text-muted-foreground/80 px-2 py-1 border-t border-border/40 flex items-center gap-1.5">
                <Sparkles className="w-3 h-3 text-amber-500 shrink-0" />
                <span>Búsqueda difusa inteligente: encuentra productos incluso si hay faltas tipográficas o tildes faltantes.</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
