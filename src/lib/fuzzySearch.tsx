import React from 'react';
import { Product } from '../types';

/**
 * Normaliza texto para búsqueda:
 * - Pasa a minúsculas
 * - Remueve tildes / diacríticos (á -> a, é -> e, etc.)
 * - Conserva ñ
 * - Limpia puntuación redundante
 */
export function normalizeText(text?: string | null): string {
  if (!text || typeof text !== 'string') return '';
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\sñÑ]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalización fonética ligera orientada al español y habla cubana:
 * - v -> b
 * - z -> s
 * - ce/ci -> se/si
 * - ll -> y
 * - h muda eliminada
 */
export function phoneticSpanish(text?: string | null): string {
  const norm = normalizeText(text);
  if (!norm) return '';
  return norm
    .replace(/v/g, 'b')
    .replace(/z/g, 's')
    .replace(/c([ei])/g, 's$1')
    .replace(/ll/g, 'y')
    .replace(/rr/g, 'r')
    .replace(/ss/g, 's')
    .replace(/cc/g, 'c')
    .replace(/h/g, '')
    .replace(/k/g, 'c')
    .replace(/q([ue])/g, 'c$1');
}

/**
 * Distancia Damerau-Levenshtein optimizada (maneja inserciones, borrados,
 * sustituciones y transposiciones de letras adyacentes como 'leceh' -> 'leche').
 */
export function damerauLevenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const al = a.length;
  const bl = b.length;
  const d: number[][] = [];

  for (let i = 0; i <= al; i++) {
    d[i] = [i];
  }
  for (let j = 0; j <= bl; j++) {
    d[0][j] = j;
  }

  for (let i = 1; i <= al; i++) {
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(
        d[i - 1][j] + 1,       // Borrado
        d[i][j - 1] + 1,       // Inserción
        d[i - 1][j - 1] + cost // Sustitución
      );

      // Transposición adyacente
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }

  return d[al][bl];
}

/**
 * Evalúa la coincidencia difusa entre un token buscado y un token destino
 */
export function matchToken(
  targetToken: string,
  queryToken: string
): { matches: boolean; score: number } {
  if (!targetToken || !queryToken) return { matches: false, score: 0 };

  // 1. Coincidencia exacta
  if (targetToken === queryToken) {
    return { matches: true, score: 100 };
  }

  // 2. Prefijo (e.g. 'arr' -> 'arroz')
  if (targetToken.startsWith(queryToken)) {
    const ratio = queryToken.length / targetToken.length;
    return { matches: true, score: 85 + Math.round(ratio * 15) };
  }

  // 3. Subcadena interna (ej. 'cuba' en 'cervezacubana', solo >= 4 caracteres para evitar falsos positivos en búsquedas cortas como 'Liz')
  if (queryToken.length >= 4 && targetToken.includes(queryToken)) {
    return { matches: true, score: 70 };
  }

  // 4. Coincidencia Fonética (e.g. 'servesa' -> 'cerveza', 'biberes' -> 'víveres')
  const pTarget = phoneticSpanish(targetToken);
  const pQuery = phoneticSpanish(queryToken);
  if (pTarget === pQuery) {
    return { matches: true, score: 80 };
  }
  if (pTarget.startsWith(pQuery) && pQuery.length >= 3) {
    return { matches: true, score: 70 };
  }

  // 5. Tolerancia difusa estricta por distancia de edición (evita falsos positivos como 'pollo' -> 'polvo' o 'jamón' -> 'jabón')
  const qLen = queryToken.length;
  if (qLen >= 5) {
    const distance = damerauLevenshtein(targetToken, queryToken);

    if (qLen <= 6) {
      // Para palabras de 5-6 letras, solo permitir transposición adyacente real (mismas letras, ej: 'leceh' -> 'leche', 'plolo' -> 'pollo')
      const isSameLetters =
        targetToken.length === qLen &&
        targetToken.split('').sort().join('') === queryToken.split('').sort().join('');
      if (distance === 1 && isSameLetters) {
        return { matches: true, score: 62 };
      }
    } else {
      // Para palabras largas (>= 7 letras), tolerar 1 error (o 2 en >= 10 letras conservando letra inicial fonética)
      const maxAllowedDistance = qLen >= 10 ? 2 : 1;
      if (distance <= maxAllowedDistance) {
        const sameStart = distance === 1 || pTarget[0] === pQuery[0];
        if (sameStart) {
          const penalty = distance * 18;
          const score = Math.max(35, 75 - penalty);
          return { matches: true, score };
        }
      }
    }

    // Prefijo difuso solo para palabras >= 6 letras conservando letra inicial fonética
    if (qLen >= 6 && targetToken.length > qLen && pTarget[0] === pQuery[0]) {
      const targetPrefix = targetToken.substring(0, qLen);
      const prefixDistance = damerauLevenshtein(targetPrefix, queryToken);
      if (prefixDistance <= 1) {
        return { matches: true, score: 60 };
      }
    }
  }

  return { matches: false, score: 0 };
}

export interface FuzzyProductMatch<T = Product> {
  item: T;
  score: number;
  matchedField: 'name' | 'category' | 'packaging' | 'description' | 'store' | 'location';
  matchedTokenScores: number[];
  didYouMean?: string;
}

/**
 * Puntuación difusa multidimensional de un producto frente a una consulta
 */
export function scoreProductFuzzy<T extends {
  id: string;
  name: string;
  category?: string;
  description?: string;
  packagingOptions?: any[];
  stock?: number;
  storeName?: string;
  province?: string;
  municipality?: string;
  locality?: string;
  distanceKm?: number | null;
  wholesaleTiers?: any[];
}>(
  product: T,
  rawQuery: string
): FuzzyProductMatch<T> | null {
  const normalizedQuery = normalizeText(rawQuery);
  if (!normalizedQuery) return null;

  const queryTokens = normalizedQuery.split(' ').filter(Boolean);
  if (queryTokens.length === 0) return null;

  const normName = normalizeText(product.name);
  const normCategory = normalizeText(product.category || '');
  const normDesc = normalizeText(product.description || '');
  const normStore = normalizeText(product.storeName || '');
  const normMunicipality = normalizeText(product.municipality || '');
  const normLocality = normalizeText(product.locality || '');
  const normProvince = normalizeText(product.province || '');
  const normPackaging = normalizeText(
    product.packagingOptions?.map((p: any) => p?.name || '').join(' ') || ''
  );

  const nameTokens = normName.split(' ').filter(Boolean);
  const categoryTokens = normCategory.split(' ').filter(Boolean);
  const descTokens = normDesc.split(' ').filter(Boolean);
  const packagingTokens = normPackaging.split(' ').filter(Boolean);
  const storeTokens = normStore.split(' ').filter(Boolean);
  const muniTokens = normMunicipality.split(' ').filter(Boolean);
  const localityTokens = normLocality.split(' ').filter(Boolean);
  const provinceTokens = normProvince.split(' ').filter(Boolean);

  // Cada token de la consulta debe tener al menos un match aceptable en el producto o su ubicación
  let totalScore = 0;
  let primaryField: 'name' | 'category' | 'packaging' | 'description' | 'store' | 'location' = 'description';
  const fieldPriority: Record<'name' | 'category' | 'packaging' | 'description' | 'store' | 'location', number> = {
    name: 6,
    category: 5,
    packaging: 4,
    store: 3,
    location: 2,
    description: 1
  };
  const tokenScores: number[] = [];

  for (const qToken of queryTokens) {
    let bestTokenScore = 0;
    let bestField: 'name' | 'category' | 'packaging' | 'description' | 'store' | 'location' = 'description';

    // 1. Evaluar Nombre (Peso: 4.0)
    for (const tToken of nameTokens) {
      const { matches, score } = matchToken(tToken, qToken);
      if (matches && score * 4.0 > bestTokenScore) {
        bestTokenScore = score * 4.0;
        bestField = 'name';
      }
    }

    // 2. Evaluar Categoría (Peso: 2.5)
    for (const tToken of categoryTokens) {
      const { matches, score } = matchToken(tToken, qToken);
      if (matches && score * 2.5 > bestTokenScore) {
        bestTokenScore = score * 2.5;
        bestField = 'category';
      }
    }

    // 3. Evaluar Empaque / Presentación (Peso: 2.2)
    for (const tToken of packagingTokens) {
      const { matches, score } = matchToken(tToken, qToken);
      if (matches && score * 2.2 > bestTokenScore) {
        bestTokenScore = score * 2.2;
        bestField = 'packaging';
      }
    }

    // 4. Evaluar Tienda (Peso: 2.0)
    for (const tToken of storeTokens) {
      const { matches, score } = matchToken(tToken, qToken);
      if (matches && score * 2.0 > bestTokenScore) {
        bestTokenScore = score * 2.0;
        bestField = 'store';
      }
    }

    // 5. Evaluar Ubicación Geográfica: Municipio (Peso: 1.9), Localidad (1.7), Provincia (1.6)
    for (const tToken of muniTokens) {
      const { matches, score } = matchToken(tToken, qToken);
      if (matches && score * 1.9 > bestTokenScore) {
        bestTokenScore = score * 1.9;
        bestField = 'location';
      }
    }
    for (const tToken of localityTokens) {
      const { matches, score } = matchToken(tToken, qToken);
      if (matches && score * 1.7 > bestTokenScore) {
        bestTokenScore = score * 1.7;
        bestField = 'location';
      }
    }
    for (const tToken of provinceTokens) {
      const { matches, score } = matchToken(tToken, qToken);
      if (matches && score * 1.6 > bestTokenScore) {
        bestTokenScore = score * 1.6;
        bestField = 'location';
      }
    }

    // 6. Evaluar Descripción (Peso: 1.0, solo coincidencia exacta o por prefijo para evitar ruido)
    for (const tToken of descTokens) {
      const { matches, score } = matchToken(tToken, qToken);
      if (matches && score >= 85 && score * 1.0 > bestTokenScore) {
        bestTokenScore = score * 1.0;
        bestField = 'description';
      }
    }

    // Si un token de búsqueda no tiene match en ninguna parte del producto, descartar
    if (bestTokenScore < 100) { // umbral mínimo ponderado
      return null;
    }

    tokenScores.push(bestTokenScore);
    totalScore += bestTokenScore;
    if (fieldPriority[bestField] > fieldPriority[primaryField]) {
      primaryField = bestField;
    }
  }

  // Bonificaciones contextuales:
  // - Si el nombre del producto comienza exactamente con la consulta
  if (normName.startsWith(normalizedQuery)) {
    totalScore += 80;
  }
  // - Si el producto tiene inventario disponible
  if (typeof product.stock === 'number' && product.stock > 0) {
    totalScore += 25;
  }
  // - Si tiene escalas de mayoreo o empaques
  if (product.packagingOptions && product.packagingOptions.length > 0) {
    totalScore += 10;
  }
  // - Cercanía geográfica si existe distancia GPS
  if (typeof product.distanceKm === 'number' && !isNaN(product.distanceKm)) {
    if (product.distanceKm <= 5) totalScore += 20;
    else if (product.distanceKm <= 20) totalScore += 10;
    else if (product.distanceKm <= 60) totalScore += 4;
  }

  // Sugerencia de "¿Quisiste decir?" si el nombre es muy similar a la consulta pero no idéntico
  let didYouMean: string | undefined;
  if (normName !== normalizedQuery && damerauLevenshtein(normName, normalizedQuery) <= 2) {
    didYouMean = product.name;
  }

  return {
    item: product,
    score: totalScore,
    matchedField: primaryField,
    matchedTokenScores: tokenScores,
    didYouMean
  };
}

/**
 * Realiza búsqueda difusa sobre una lista de productos y los retorna ordenados por relevancia
 */
export function fuzzySearchProducts<T extends {
  id: string;
  name: string;
  category?: string;
  description?: string;
  packagingOptions?: any[];
  stock?: number;
  storeName?: string;
  province?: string;
  municipality?: string;
  locality?: string;
  distanceKm?: number | null;
  wholesaleTiers?: any[];
}>(
  products: T[],
  query: string,
  minScoreThreshold: number = 60
): T[] {
  const trimmed = query ? query.trim() : '';
  if (!trimmed) return products;

  const matches: FuzzyProductMatch<T>[] = [];

  for (const product of products) {
    const res = scoreProductFuzzy(product, trimmed);
    if (res && res.score >= minScoreThreshold) {
      matches.push(res);
    }
  }

  const hasPrimaryMatch = matches.some(
    (m) => m.matchedField === 'name' || m.matchedField === 'category' || m.matchedField === 'packaging'
  );
  const filteredMatches = hasPrimaryMatch
    ? matches.filter((m) => m.matchedField !== 'description')
    : matches;

  // Ordenar de mayor a menor puntuación de relevancia
  filteredMatches.sort((a, b) => b.score - a.score);

  return filteredMatches.map((m) => m.item);
}

export interface CategorySuggestion {
  name: string;
  count: number;
}

export interface SearchSuggestionsResult<T = Product> {
  products: T[];
  categories: CategorySuggestion[];
  didYouMean?: string;
  totalMatches: number;
}

/**
 * Obtiene sugerencias ricas a medida que el usuario escribe (productos, categorías y corrección)
 */
export function getProductSuggestions<T extends {
  id: string;
  name: string;
  category?: string;
  description?: string;
  packagingOptions?: any[];
  stock?: number;
  storeName?: string;
  province?: string;
  municipality?: string;
  locality?: string;
  distanceKm?: number | null;
  storeId?: string;
  wholesaleTiers?: any[];
}>(
  products: T[],
  query: string,
  maxProductResults: number = 6
): SearchSuggestionsResult<T> {
  const trimmed = query ? query.trim() : '';
  if (!trimmed) {
    return {
      products: [],
      categories: [],
      totalMatches: 0
    };
  }

  const rawScoredList: FuzzyProductMatch<T>[] = [];

  for (const product of products) {
    const res = scoreProductFuzzy(product, trimmed);
    if (res) {
      rawScoredList.push(res);
    }
  }

  const hasPrimaryMatch = rawScoredList.some(
    (m) => m.matchedField === 'name' || m.matchedField === 'category' || m.matchedField === 'packaging'
  );
  const scoredList = hasPrimaryMatch
    ? rawScoredList.filter((m) => m.matchedField !== 'description')
    : rawScoredList;

  const categoryCounts = new Map<string, number>();
  let bestDidYouMean: string | undefined;
  let bestDidYouMeanScore = 0;

  for (const res of scoredList) {
    if (res.item.category) {
      categoryCounts.set(
        res.item.category,
        (categoryCounts.get(res.item.category) || 0) + 1
      );
    }
    if (res.didYouMean && res.score > bestDidYouMeanScore) {
      bestDidYouMean = res.didYouMean;
      bestDidYouMeanScore = res.score;
    }
  }

  // Ordenar por relevancia
  scoredList.sort((a, b) => b.score - a.score);

  // Asegurar que las sugerencias de productos no repitan artículos idénticos
  const seenKeys = new Set<string>();
  const topProducts: T[] = [];
  for (const m of scoredList) {
    const p = m.item;
    const nameKey = (p.name || '').trim().toLowerCase();
    const compoundKey = `${p.storeId || 'store'}___${nameKey}`;
    const idKey = p.id || compoundKey;

    if (!seenKeys.has(compoundKey) && !seenKeys.has(idKey)) {
      seenKeys.add(compoundKey);
      seenKeys.add(idKey);
      topProducts.push(p);
      if (topProducts.length >= maxProductResults) break;
    }
  }

  // Categorías coincidentes ordenadas por cantidad de productos
  const categories: CategorySuggestion[] = Array.from(categoryCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  return {
    products: topProducts,
    categories,
    didYouMean: bestDidYouMean,
    totalMatches: scoredList.length
  };
}

/**
 * Renderiza texto resaltando las porciones coincidentes de la búsqueda difusa
 */
export function highlightFuzzyMatch(
  text: string,
  query: string,
  highlightClassName: string = 'text-amber-600 dark:text-amber-400 font-black underline decoration-amber-400/60 decoration-2'
): React.ReactNode {
  if (!query || !query.trim() || !text) return text;

  const normalizedQuery = normalizeText(query);
  const queryTokens = normalizedQuery.split(' ').filter((t) => t.length > 0);
  if (queryTokens.length === 0) return text;

  // Construir mapa de índices de caracteres coincidentes
  const normText = normalizeText(text);
  const matchedIndices = new Set<number>();

  for (const qToken of queryTokens) {
    let searchStart = 0;
    while (searchStart < normText.length) {
      const idx = normText.indexOf(qToken, searchStart);
      if (idx !== -1) {
        for (let i = idx; i < idx + qToken.length; i++) {
          matchedIndices.add(i);
        }
        searchStart = idx + 1;
      } else {
        break;
      }
    }

    // Si no hubo coincidencia exacta de subcadena, buscar palabras difusas
    if (matchedIndices.size === 0 && qToken.length >= 3) {
      const textWords = normText.split(' ');
      let currentPos = 0;
      for (const word of textWords) {
        const { matches } = matchToken(word, qToken);
        if (matches) {
          for (let i = currentPos; i < currentPos + word.length; i++) {
            matchedIndices.add(i);
          }
        }
        currentPos += word.length + 1;
      }
    }
  }

  if (matchedIndices.size === 0) return text;

  // Reconstruir los fragmentos sobre el texto original
  const result: React.ReactNode[] = [];
  let currentSegment = '';
  let isMatchingSegment = false;

  for (let i = 0; i < text.length; i++) {
    const isMatch = matchedIndices.has(i);

    if (i === 0) {
      isMatchingSegment = isMatch;
      currentSegment = text[i];
    } else if (isMatch === isMatchingSegment) {
      currentSegment += text[i];
    } else {
      if (isMatchingSegment) {
        result.push(
          <span key={`h-${i}`} className={highlightClassName}>
            {currentSegment}
          </span>
        );
      } else {
        result.push(currentSegment);
      }
      isMatchingSegment = isMatch;
      currentSegment = text[i];
    }
  }

  if (currentSegment) {
    if (isMatchingSegment) {
      result.push(
        <span key="h-last" className={highlightClassName}>
          {currentSegment}
        </span>
      );
    } else {
      result.push(currentSegment);
    }
  }

  return <>{result}</>;
}

// Historial de búsquedas recientes persistido en localStorage
const RECENT_SEARCHES_KEY = 'pati_recent_searches';

export function getRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveRecentSearch(term: string) {
  if (!term || typeof term !== 'string') return;
  const clean = term.trim();
  if (clean.length < 2) return;

  try {
    const current = getRecentSearches();
    const updated = [clean, ...current.filter((item) => typeof item === 'string' && item.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
  } catch {
    // ignorar
  }
}

export function clearRecentSearches() {
  try {
    localStorage.removeItem(RECENT_SEARCHES_KEY);
  } catch {
    // ignorar
  }
}

export const POPULAR_SEARCH_SUGGESTIONS = [
  'Arroz',
  'Aceite Vegetal',
  'Cerveza',
  'Café',
  'Jabón',
  'Pollo',
  'Leche',
  'Azúcar',
  'Harina'
];
