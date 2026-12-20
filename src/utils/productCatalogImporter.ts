import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { Currency } from '../types';
import { PLATFORM_CATEGORIES, matchPlatformCategory } from '../data/platformCategories';
import { calculateProtectedFloorPrice } from './financialPricingAlgorithm';
import { getAuthHeaders } from '../firebase';

export type ImportSourceFormat = 'excel' | 'csv' | 'json' | 'whatsapp' | 'whatsapp_zip' | 'ai';

export type CatalogColumnField =
  | 'name'
  | 'price'
  | 'cost'
  | 'currency'
  | 'stock'
  | 'category'
  | 'weightContent'
  | 'sku'
  | 'description'
  | 'image';

export type CatalogColumnMapping = Partial<Record<CatalogColumnField, string>>;

export interface TabularSheetData {
  sheetName: string;
  columns: string[];
  rows: Record<string, unknown>[];
  suggestedMapping: CatalogColumnMapping;
  headerRowIndex: number;
}

export interface ImportedProductDraft {
  tempId: string;
  selected: boolean;
  name: string;
  price: number;
  cost: number;
  currency: Currency;
  stock: number;
  category: string;
  masterCategoryId: string;
  description: string;
  sku: string;
  weightContent: string;
  image: string;
  affiliateCommissionType?: 'percentage' | 'fixed';
  affiliateCommissionRate?: number;
  sourceFormat: ImportSourceFormat;
  warnings: string[];
}

export interface CatalogParseResult {
  drafts: ImportedProductDraft[];
  detectedFormat: ImportSourceFormat;
  detectedColumns?: string[];
  columnMapping?: CatalogColumnMapping;
  rawRows?: Record<string, unknown>[];
  sheets?: TabularSheetData[];
  activeSheetName?: string;
  rawChatTextForAi?: string;
  mediaStats?: {
    zipImagesFound: number;
    zipImagesAttached: number;
    chatFileName?: string;
    messagesParsed?: number;
  };
}

const COLUMN_ALIASES: Record<CatalogColumnField, string[]> = {
  name: [
    'nombre',
    'producto',
    'productos',
    'articulo',
    'articulos',
    'mercancia',
    'denominacion',
    'item',
    'items',
    'titulo',
    'title',
    'name',
    'product',
    'product name',
    'item name',
    'concepto',
    'descripcion corta',
    'detalle producto',
  ],
  price: [
    'precio',
    'precio venta',
    'precio de venta',
    'precio publico',
    'precio unitario',
    'precio cup',
    'precio usd',
    'precio mlc',
    'pvp',
    'venta',
    'importe',
    'valor',
    'tarifa',
    'monto',
    'price',
    'selling price',
    'sale price',
    'unit price',
  ],
  cost: [
    'costo',
    'coste',
    'costo unitario',
    'precio costo',
    'precio de costo',
    'costo compra',
    'compra',
    'precio compra',
    'inversion',
    'cost',
    'basecost',
    'base cost',
    'unit cost',
    'costo cup',
    'costo usd',
  ],
  currency: ['moneda', 'divisa', 'currency', 'curr', 'tipo moneda', 'mon'],
  stock: [
    'stock',
    'cantidad',
    'cant',
    'existencia',
    'existencias',
    'inventario',
    'disponible',
    'disponibilidad',
    'saldo',
    'unidades',
    'qty',
    'quantity',
    'count',
    'almacen',
  ],
  category: [
    'categoria',
    'categorias',
    'rubro',
    'grupo',
    'subgrupo',
    'departamento',
    'familia',
    'linea',
    'seccion',
    'clase',
    'category',
    'type',
    'tipo',
  ],
  weightContent: [
    'peso',
    'contenido',
    'presentacion',
    'formato',
    'medida',
    'unidad',
    'u m',
    'um',
    'unidad de medida',
    'talla',
    'tamano',
    'gramaje',
    'volumen',
    'weight',
    'weightcontent',
    'size',
    'unit',
    'empaque',
  ],
  sku: [
    'sku',
    'codigo',
    'cod',
    'codigo de barras',
    'codigo barras',
    'barcode',
    'ean',
    'upc',
    'ref',
    'referencia',
    'id producto',
    'clave',
  ],
  description: [
    'descripcion',
    'detalle',
    'detalles',
    'notas',
    'nota',
    'observaciones',
    'obs',
    'especificaciones',
    'caracteristicas',
    'comentario',
    'description',
    'notes',
    'summary',
  ],
  image: [
    'imagen',
    'imagenes',
    'foto',
    'fotos',
    'img',
    'url imagen',
    'imagen url',
    'enlace foto',
    'image',
    'imageurl',
    'photo',
    'picture',
    'thumbnail',
  ],
};

function stripBidiMarks(val: string): string {
  return String(val || '')
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[\u00A0\u202F]/g, ' ');
}

function normalizeTextKey(val: string): string {
  return stripBidiMarks(String(val || ''))
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeCurrency(raw?: string | null, fallback: Currency = 'CUP'): Currency {
  const upper = String(raw || '').toUpperCase().trim();
  if (upper.includes('USD') || upper.includes('ZELLE') || upper.includes('DOLAR')) return 'USD';
  if (upper.includes('MLC')) return 'MLC';
  if (upper.includes('CUP') || upper.includes('MN') || upper.includes('PESO')) return 'CUP';
  return fallback;
}

function inferCurrencyFromHeader(headerName?: string): Currency | undefined {
  if (!headerName) return undefined;
  const upper = headerName.toUpperCase();
  if (/\b(USD|ZELLE|D[OÓ]LAR)\b/.test(upper)) return 'USD';
  if (/\bMLC\b/.test(upper)) return 'MLC';
  if (/\b(CUP|MN|PESO)\b/.test(upper)) return 'CUP';
  return undefined;
}

function parseFlexibleNumberAndCurrency(
  rawVal: unknown,
  fallbackCurrency: Currency = 'CUP'
): { value: number; detectedCurrency?: Currency; hasNumeric: boolean } {
  if (typeof rawVal === 'number') {
    const valid = Number.isFinite(rawVal);
    return {
      value: valid ? Math.max(0, Math.round(rawVal * 100) / 100) : 0,
      hasNumeric: valid,
    };
  }
  const str = stripBidiMarks(String(rawVal || '')).trim();
  if (!str) return { value: 0, hasNumeric: false };

  let detectedCurrency: Currency | undefined;
  if (/\b(usd|zelle|d[oó]lar(es)?)\b/i.test(str)) detectedCurrency = 'USD';
  else if (/\bmlc\b/i.test(str)) detectedCurrency = 'MLC';
  else if (/\b(cup|mn|peso[s]?)\b/i.test(str)) detectedCurrency = 'CUP';

  const shorthandMatch = str.match(/^[^\d]*(\d+(?:[.,]\d+)?)\s*(mil|k)\b/i);
  if (shorthandMatch) {
    const baseNum = Number(shorthandMatch[1].replace(',', '.'));
    if (Number.isFinite(baseNum) && baseNum >= 0) {
      return {
        value: Math.round(baseNum * 1000 * 100) / 100,
        detectedCurrency: detectedCurrency || fallbackCurrency,
        hasNumeric: true,
      };
    }
  }

  const normalizedSpaces = /^\s*\$?\s*\d{1,3}(?:\s+\d{3})+(?:[.,]\d{1,2})?\s*(?:cup|mlc|usd|mn|cuc|eur|zelle|pesos?)?\s*$/i.test(str)
    ? str.replace(/\s+(?=\d{3}\b)/g, '')
    : str;

  let numStr = normalizedSpaces.replace(/[^\d.,]/g, '');
  if (!numStr) return { value: 0, detectedCurrency, hasNumeric: false };

  if (numStr.includes(',') && numStr.includes('.')) {
    if (numStr.lastIndexOf(',') > numStr.lastIndexOf('.')) {
      numStr = numStr.replace(/\./g, '').replace(',', '.');
    } else {
      numStr = numStr.replace(/,/g, '');
    }
  } else if (numStr.includes(',')) {
    const parts = numStr.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      numStr = parts[0] + '.' + parts[1];
    } else {
      numStr = numStr.replace(/,/g, '');
    }
  } else if ((numStr.match(/\./g) || []).length > 1) {
    numStr = numStr.replace(/\./g, '');
  } else if (numStr.includes('.')) {
    const parts = numStr.split('.');
    if (parts[1].length === 3 && Number(parts[0]) >= 1) {
      numStr = parts.join('');
    }
  }

  const parsed = Number(numStr);
  const valid = Number.isFinite(parsed) && parsed >= 0;
  return {
    value: valid ? Math.round(parsed * 100) / 100 : 0,
    detectedCurrency: detectedCurrency || fallbackCurrency,
    hasNumeric: valid,
  };
}

function makeTempId(idx: number): string {
  return `imp-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`;
}

export function revalidateDraftList(
  drafts: ImportedProductDraft[],
  existingProductNames: string[] = [],
  protectedMarginPercent: number = 20
): ImportedProductDraft[] {
  const existingSet = new Set(existingProductNames.map(normalizeTextKey).filter(Boolean));
  const seenInBatch = new Map<string, number>();
  drafts.forEach((d) => {
    const key = normalizeTextKey(d.name);
    if (key) seenInBatch.set(key, (seenInBatch.get(key) || 0) + 1);
  });

  return drafts.map((d) => {
    const warnings: string[] = [];
    const cleanName = d.name.trim();
    const normKey = normalizeTextKey(cleanName);

    if (!cleanName) {
      warnings.push('Falta nombre');
    } else {
      if (existingSet.has(normKey)) {
        warnings.push('Ya existe en catálogo');
      } else if ((seenInBatch.get(normKey) || 0) > 1) {
        warnings.push('Repetido en lista');
      }
    }

    if (!Number.isFinite(d.price) || d.price <= 0) {
      warnings.push('Precio en 0');
    }
    if (!Number.isFinite(d.cost) || d.cost <= 0) {
      warnings.push('Sin costo');
    } else if (d.price > 0) {
      const floor = calculateProtectedFloorPrice(d.cost, protectedMarginPercent);
      if (d.price < floor) {
        warnings.push(`Precio < piso (${floor})`);
      }
    }

    const existingOfficial = d.masterCategoryId
      ? PLATFORM_CATEGORIES.find((cat) => cat.id === d.masterCategoryId)
      : undefined;
    const matchedCat = existingOfficial
      ? undefined
      : matchPlatformCategory(cleanName, `${d.category || ''} ${d.description || ''}`);
    const resolvedCategory = d.category?.trim() || existingOfficial?.name || matchedCat?.name || 'Víveres y Granos';
    const resolvedMasterId = existingOfficial?.id || matchedCat?.id || 'plat-cat-viveres';

    return {
      ...d,
      category: resolvedCategory,
      masterCategoryId: resolvedMasterId,
      warnings,
    };
  });
}

function matchColumnAlias(columnName: string, aliases: string[]): number {
  const nk = normalizeTextKey(columnName);
  if (!nk) return 0;
  for (const alias of aliases) {
    const target = normalizeTextKey(alias);
    if (nk === target) return 3;
  }
  for (const alias of aliases) {
    const target = normalizeTextKey(alias);
    if (target.length >= 3 && (nk.includes(target) || target.includes(nk))) return 2;
  }
  return 0;
}

function suggestColumnMapping(columns: string[], rows: Record<string, unknown>[]): CatalogColumnMapping {
  const mapping: CatalogColumnMapping = {};
  const usedCols = new Set<string>();

  const fieldsOrder: CatalogColumnField[] = [
    'name',
    'price',
    'cost',
    'currency',
    'stock',
    'category',
    'weightContent',
    'sku',
    'description',
    'image',
  ];

  // 1. Coincidencia por nombre de encabezado (exacta primero, luego parcial)
  for (const field of fieldsOrder) {
    let bestCol = '';
    let bestScore = 0;
    for (const col of columns) {
      if (usedCols.has(col)) continue;
      const score = matchColumnAlias(col, COLUMN_ALIASES[field]);
      if (score > bestScore) {
        bestScore = score;
        bestCol = col;
      }
    }
    if (bestCol && bestScore > 0) {
      mapping[field] = bestCol;
      usedCols.add(bestCol);
    }
  }

  // 2. Heurística estadística si faltan nombre o precio (ej. tablas sin encabezados o columnas con nombres raros)
  if (rows.length > 0 && (!mapping.name || !mapping.price)) {
    const sample = rows.slice(0, 30);
    const colStats = columns
      .filter((col) => !usedCols.has(col))
      .map((col) => {
        const vals = sample.map((r) => stripBidiMarks(String(r[col] ?? '')).trim()).filter(Boolean);
        let numericCount = 0;
        let currencyTagCount = 0;
        let imageCount = 0;
        let totalLen = 0;
        let avgNumeric = 0;
        for (const v of vals) {
          totalLen += v.length;
          if (/^(CUP|MLC|USD|MN|ZELLE)$/i.test(v)) currencyTagCount++;
          if (/^(https?:\/\/|\/uploads\/|data:image\/)/i.test(v)) imageCount++;
          const numCheck = parseFlexibleNumberAndCurrency(v);
          if (numCheck.hasNumeric && !/[a-zA-Z]{4,}/.test(v.replace(/(cup|mlc|usd|mn|pesos?)/gi, ''))) {
            numericCount++;
            avgNumeric += numCheck.value;
          }
        }
        const count = Math.max(1, vals.length);
        return {
          col,
          nonEmpty: vals.length,
          numericRatio: numericCount / count,
          avgNumeric: numericCount > 0 ? avgNumeric / numericCount : 0,
          currencyRatio: currencyTagCount / count,
          imageRatio: imageCount / count,
          avgLen: totalLen / count,
        };
      })
      .filter((s) => s.nonEmpty > 0);

    if (!mapping.image) {
      const imgCol = colStats.find((s) => s.imageRatio >= 0.5);
      if (imgCol) {
        mapping.image = imgCol.col;
        usedCols.add(imgCol.col);
      }
    }

    if (!mapping.currency) {
      const curCol = colStats.find((s) => s.currencyRatio >= 0.5);
      if (curCol) {
        mapping.currency = curCol.col;
        usedCols.add(curCol.col);
      }
    }

    if (!mapping.name) {
      const textCol = colStats
        .filter((s) => !usedCols.has(s.col) && s.numericRatio < 0.4 && s.currencyRatio < 0.5 && s.imageRatio < 0.5)
        .sort((a, b) => b.nonEmpty * b.avgLen - a.nonEmpty * a.avgLen)[0];
      if (textCol) {
        mapping.name = textCol.col;
        usedCols.add(textCol.col);
      }
    }

    if (!mapping.price) {
      const numCol = colStats
        .filter((s) => !usedCols.has(s.col) && s.numericRatio >= 0.5)
        .sort((a, b) => b.avgNumeric - a.avgNumeric)[0];
      if (numCol) {
        mapping.price = numCol.col;
        usedCols.add(numCol.col);
      }
    }

    if (!mapping.stock) {
      const stockCol = colStats
        .filter((s) => !usedCols.has(s.col) && s.numericRatio >= 0.5)
        .sort((a, b) => a.avgNumeric - b.avgNumeric)[0];
      if (stockCol) {
        mapping.stock = stockCol.col;
        usedCols.add(stockCol.col);
      }
    }
  }

  return mapping;
}

function mapMappedRowToDraft(
  row: Record<string, unknown>,
  idx: number,
  mapping: CatalogColumnMapping,
  sourceFormat: ImportSourceFormat,
  defaultCurrency: Currency
): ImportedProductDraft | null {
  const getVal = (field: CatalogColumnField): unknown => {
    const col = mapping[field];
    return col ? row[col] : undefined;
  };

  let rawName = getVal('name');
  if (!String(rawName ?? '').trim()) {
    // Último recurso: usar el primer texto legible de la fila si no había columna mapeada
    for (const [k, v] of Object.entries(row)) {
      if (Object.values(mapping).includes(k)) continue;
      const s = stripBidiMarks(String(v ?? '')).trim();
      if (s && s.length >= 2 && Number.isNaN(Number(s))) {
        rawName = s;
        break;
      }
    }
  }
  const name = stripBidiMarks(String(rawName ?? '')).trim();

  const priceHeaderCur = inferCurrencyFromHeader(mapping.price);
  const rawPrice = getVal('price');
  const rawCurrency = getVal('currency');
  const explicitCurrency = rawCurrency
    ? normalizeCurrency(String(rawCurrency), priceHeaderCur || defaultCurrency)
    : priceHeaderCur;
  const priceParsed = parseFlexibleNumberAndCurrency(rawPrice, explicitCurrency || defaultCurrency);

  const costHeaderCur = inferCurrencyFromHeader(mapping.cost);
  const rawCost = getVal('cost');
  const costParsed = parseFlexibleNumberAndCurrency(rawCost, explicitCurrency || costHeaderCur || defaultCurrency);

  const rawStock = getVal('stock');
  const stockParsed = parseFlexibleNumberAndCurrency(rawStock);
  const stockNum = stockParsed.hasNumeric ? Math.max(0, Math.round(stockParsed.value)) : 10;

  const rawCategory = stripBidiMarks(String(getVal('category') ?? '')).trim();
  const rawDesc = stripBidiMarks(String(getVal('description') ?? '')).trim();
  const rawSku = stripBidiMarks(String(getVal('sku') ?? '')).trim();
  let rawWeight = stripBidiMarks(String(getVal('weightContent') ?? '')).trim();
  const rawImage = stripBidiMarks(String(getVal('image') ?? '')).trim();

  // Ignorar filas totales o resumen típicas de Excel ("Total:", "Subtotal", etc.)
  if (/^(total|subtotal|suma|resumen|iva|impuesto|gran total)[:\s]*$/i.test(name)) {
    return null;
  }

  if (!name && priceParsed.value <= 0) {
    return null;
  }

  if (!rawWeight && name) {
    const weightMatch = name.match(/\b(\d+(?:[.,]\d+)?\s*(?:kg|g|gr|lb|lbs|l|lt|ml|oz|u|unid(?:ades)?))\b/i);
    if (weightMatch) rawWeight = weightMatch[1];
  }

  const matched = matchPlatformCategory(name, `${rawCategory} ${rawDesc}`);
  const finalCurrency = explicitCurrency || priceParsed.detectedCurrency || defaultCurrency;
  const safeImage =
    rawImage.startsWith('http') || rawImage.startsWith('/uploads/') || rawImage.startsWith('data:image/')
      ? rawImage
      : '';

  return {
    tempId: makeTempId(idx),
    selected: Boolean(name && priceParsed.value > 0),
    name: name || `Producto #${idx + 1}`,
    price: priceParsed.value,
    cost: costParsed.value,
    currency: finalCurrency,
    stock: Number.isFinite(stockNum) ? stockNum : 10,
    category: rawCategory || matched?.name || 'Víveres y Granos',
    masterCategoryId: matched?.id || 'plat-cat-viveres',
    description: rawDesc,
    sku: rawSku,
    weightContent: rawWeight,
    image: safeImage,
    sourceFormat,
    warnings: [],
  };
}

export function remapTabularRowsToDrafts(
  rows: Record<string, unknown>[],
  mapping: CatalogColumnMapping,
  sourceFormat: ImportSourceFormat,
  defaultCurrency: Currency = 'CUP',
  existingProductNames: string[] = [],
  protectedMarginPercent: number = 20
): ImportedProductDraft[] {
  const drafts = rows
    .map((row, idx) => mapMappedRowToDraft(row, idx, mapping, sourceFormat, defaultCurrency))
    .filter((x): x is ImportedProductDraft => x !== null);
  return revalidateDraftList(drafts, existingProductNames, protectedMarginPercent);
}

function detectHeaderRowIndex(grid: unknown[][]): { headerRowIndex: number; hasExplicitHeaders: boolean } {
  const maxScan = Math.min(grid.length, 25);
  let bestIdx = 0;
  let bestScore = -1;

  const allAliases = Object.values(COLUMN_ALIASES).flat();

  for (let i = 0; i < maxScan; i++) {
    const row = Array.isArray(grid[i]) ? grid[i] : [];
    const cells = row.map((c) => stripBidiMarks(String(c ?? '')).trim()).filter(Boolean);
    if (cells.length < 2) continue;

    let keywordHits = 0;
    let shortStringCells = 0;
    for (const cell of cells) {
      if (matchColumnAlias(cell, allAliases) > 0) {
        keywordHits += 1;
      }
      if (cell.length <= 36 && Number.isNaN(Number(cell.replace(/[$.,\s]/g, '')))) {
        shortStringCells += 1;
      }
    }

    // Bonus si la fila siguiente tiene datos numéricos
    let nextRowNumericBonus = 0;
    if (i + 1 < grid.length && Array.isArray(grid[i + 1])) {
      const nextCells = grid[i + 1].map((c) => String(c ?? '').trim()).filter(Boolean);
      if (nextCells.some((c) => parseFlexibleNumberAndCurrency(c).hasNumeric)) {
        nextRowNumericBonus = 1.5;
      }
    }

    const totalScore = keywordHits * 4 + (shortStringCells === cells.length ? 2 : 0) + nextRowNumericBonus;
    if (keywordHits >= 1 && totalScore > bestScore) {
      bestScore = totalScore;
      bestIdx = i;
    }
  }

  if (bestScore >= 4) {
    return { headerRowIndex: bestIdx, hasExplicitHeaders: true };
  }

  // Buscar primera fila con >= 2 celdas para tablas sin encabezados
  for (let i = 0; i < maxScan; i++) {
    const row = Array.isArray(grid[i]) ? grid[i] : [];
    const cells = row.map((c) => stripBidiMarks(String(c ?? '')).trim()).filter(Boolean);
    if (cells.length >= 2) {
      return { headerRowIndex: i, hasExplicitHeaders: false };
    }
  }

  return { headerRowIndex: 0, hasExplicitHeaders: false };
}

function parseGridToTabularSheet(sheetName: string, rawGrid: unknown[][]): TabularSheetData | null {
  const nonEmptyGrid = rawGrid.filter(
    (row) => Array.isArray(row) && row.some((c) => stripBidiMarks(String(c ?? '')).trim() !== '')
  );
  if (nonEmptyGrid.length === 0) return null;

  const { headerRowIndex, hasExplicitHeaders } = detectHeaderRowIndex(nonEmptyGrid);
  let maxCols = 1;
  for (let r = headerRowIndex; r < nonEmptyGrid.length; r++) {
    const row = nonEmptyGrid[r];
    if (!Array.isArray(row)) continue;
    const scanLimit = Math.min(row.length - 1, 250);
    for (let c = scanLimit; c >= maxCols; c--) {
      if (stripBidiMarks(String(row[c] ?? '')).trim() !== '') {
        maxCols = c + 1;
        break;
      }
    }
  }
  maxCols = Math.min(maxCols, 200);

  const columns: string[] = [];
  const usedNames = new Map<string, number>();

  if (hasExplicitHeaders) {
    const headerCells = nonEmptyGrid[headerRowIndex] || [];
    for (let c = 0; c < maxCols; c++) {
      let label = stripBidiMarks(String(headerCells[c] ?? '')).trim();
      if (!label) label = `Columna ${c + 1}`;
      const count = usedNames.get(label) || 0;
      usedNames.set(label, count + 1);
      if (count > 0) label = `${label} (${count + 1})`;
      columns.push(label);
    }
  } else {
    for (let c = 0; c < maxCols; c++) {
      columns.push(`Columna ${c + 1}`);
    }
  }

  const dataStartIdx = hasExplicitHeaders ? headerRowIndex + 1 : headerRowIndex;
  const rows: Record<string, unknown>[] = [];
  for (let r = dataStartIdx; r < nonEmptyGrid.length; r++) {
    const rawRow = nonEmptyGrid[r] || [];
    const obj: Record<string, unknown> = {};
    let hasValue = false;
    for (let c = 0; c < columns.length; c++) {
      const val = rawRow[c] ?? '';
      if (stripBidiMarks(String(val)).trim() !== '') hasValue = true;
      obj[columns[c]] = val;
    }
    if (hasValue) rows.push(obj);
  }

  if (rows.length === 0) return null;

  const suggestedMapping = suggestColumnMapping(columns, rows);
  return {
    sheetName,
    columns,
    rows,
    suggestedMapping,
    headerRowIndex,
  };
}

function parseHtmlTableFallback(htmlText: string): TabularSheetData | null {
  if (!/<table/i.test(htmlText) && !/<tr/i.test(htmlText)) return null;
  try {
    const doc = new DOMParser().parseFromString(htmlText, 'text/html');
    const tables = Array.from(doc.querySelectorAll('table'));
    let bestSheet: TabularSheetData | null = null;
    tables.forEach((table, idx) => {
      const grid: unknown[][] = [];
      table.querySelectorAll('tr').forEach((tr) => {
        const cells = Array.from(tr.querySelectorAll('th,td')).map((td) => (td.textContent || '').trim());
        if (cells.some(Boolean)) grid.push(cells);
      });
      const candidate = parseGridToTabularSheet(`Tabla ${idx + 1}`, grid);
      if (candidate && (!bestSheet || candidate.rows.length > bestSheet.rows.length)) {
        bestSheet = candidate;
      }
    });
    return bestSheet;
  } catch {
    return null;
  }
}

function flattenJsonObject(obj: Record<string, unknown>, prefix = '', depth = 0): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix} ${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v) && depth < 2) {
      Object.assign(out, flattenJsonObject(v as Record<string, unknown>, key, depth + 1));
    } else if (Array.isArray(v) && v.length > 0 && typeof v[0] === 'string') {
      out[key] = v[0];
    } else if (!Array.isArray(v)) {
      out[key] = v;
    }
  }
  return out;
}

function extractBestArrayFromJson(parsed: unknown): Record<string, unknown>[] {
  const candidates: Record<string, unknown>[][] = [];

  const visit = (node: unknown, depth: number) => {
    if (!node || depth > 5) return;
    if (Array.isArray(node)) {
      const objItems = node.filter((x) => x && typeof x === 'object' && !Array.isArray(x)) as Record<string, unknown>[];
      if (objItems.length > 0) {
        candidates.push(objItems.map((o) => flattenJsonObject(o)));
      } else if (node.length > 1 && Array.isArray(node[0])) {
        // Array de arrays estilo matriz CSV en JSON
        const sheet = parseGridToTabularSheet('JSON', node as unknown[][]);
        if (sheet && sheet.rows.length > 0) {
          candidates.push(sheet.rows);
        }
      }
      return;
    }
    if (typeof node === 'object') {
      const rec = node as Record<string, unknown>;
      for (const val of Object.values(rec)) {
        if (val && typeof val === 'object') {
          visit(val, depth + 1);
        }
      }
      // Diccionario directo { "Aceite 1L": 950 } o { "Aceite 1L": { precio: 950 } }
      const entries = Object.entries(rec);
      if (entries.length >= 2 && entries.every(([, v]) => typeof v === 'number' || typeof v === 'string')) {
        candidates.push(entries.map(([k, v]) => ({ Nombre: k, Precio: v })));
      } else if (entries.length >= 2 && entries.every(([, v]) => v && typeof v === 'object' && !Array.isArray(v))) {
        candidates.push(
          entries.map(([k, v]) => flattenJsonObject({ Nombre: k, ...(v as Record<string, unknown>) }))
        );
      }
    }
  };

  visit(parsed, 0);
  if (candidates.length === 0) return [];

  // Elegir el arreglo con mayor cantidad de filas con posibles campos de producto
  candidates.sort((a, b) => b.length - a.length);
  return candidates[0];
}

const WHATSAPP_LABEL_ONLY_REGEX =
  /^(?:precio(?:\s+de\s+venta|\s+p[úu]blico|\s+unitario|\s+al\s+por\s+mayor|\s+mayorista|\s+detalle|\s+x\s*\w+)?|p\/?v|pvp|valor|monto|importe|price|oferta|promo(?:ci[oó]n)?|costo|coste|compra|p\/?c|comisi[oó]n|comision|comi?|ganancia|tu\s+ganancia|ganan|ganas|gestor|pago\s+gestor|al\s+gestor|para\s+ti|te\s+llevas|vendedor|margen|stock|disp(?:onible|onibles)?|cant(?:idad)?|exist(?:encia|encias)?|descripci[oó]n|descripcion|detalles?|notas?|observaciones?|env[ií]o|domicilio|mensajer[ií]a|transporte|entrega|mayor|mayorista|al\s+por\s+mayor|detalle|por\s+unidad|c\/u|total|subtotal|ahora|antes)$/i;

const WHATSAPP_COMMISSION_LABEL_REGEX =
  /\b(?:comisi[oó]n(?:\s+(?:de|por)\s+(?:venta|gestor|vendedor|producto|cada\s+uno|c\/u|unidad))?|comision(?:\s+(?:de|por)\s+(?:venta|gestor|vendedor|producto))?|comi\b|com\.|tu\s+ganancia|te\s+llevas|ganancia(?:\s+(?:del|de|para\s+el|por)\s+(?:gestor|vendedor|venta|ti))?|para\s+(?:el\s+)?gestor|para\s+ti|pago\s+(?:al\s+)?gestor|al\s+gestor|margen\s+gestor|porcentaje\s+gestor|(?:x|por)\s+vender)\b/i;

const WHATSAPP_SHIPPING_LINE_REGEX =
  /^(?:domicilio|env[ií]o|mensajer[ií]a|transporte|delivery|flete|costo\s+de\s+env[ií]o|precio\s+de\s+env[ií]o|tarifa\s+de\s+env[ií]o)\b\s*[:=\-]?\s*/i;

const WHATSAPP_CONTACT_NOISE_REGEX =
  /^(?:hola|buenos\s+d[ií]as|buenas\s+tardes|buenas\s+noches|saludos|bendiciones|gracias|whatsapp|wsp|tel[eé]fono|telf?|cel(?:ular)?|contacto|llamar(?:\s+al)?|escribir(?:\s+al)?|escr[ií]benos|info(?:rmaci[oó]n)?\s+(?:al|por)\s+(?:privado|dm|whatsapp)|interesad[oa]s?\s+(?:al|por)\s+privado|ubicaci[oó]n|direcci[oó]n|horario|transferm[oó]vil|enzona|aceptamos\s+pagos?|pago\s+(?:en|por)|disponible\s+en|lista\s+de\s+precios|cat[aá]logo|precios?\s+sujetos?\s+a\s+cambio|actualizado)\b/i;

const WHATSAPP_LEADING_PRODUCT_LABEL_REGEX =
  /^(?:producto|nombre(?:\s+del\s+producto)?|art[ií]culo|item|t[ií]tulo|titulo|mercanc[ií]a|se\s+vende|vendo|venta\s+de|oferta\s*(?:de|del)?|promo(?:ci[oó]n)?\s*(?:de|del)?|disponible|nuevo)\s*[:=\-]\s*/i;

const WHATSAPP_DESC_LABEL_REGEX =
  /^(?:descripci[oó]n|descripcion|detalles?|caracter[ií]sticas?|especificaciones?|notas?|observaciones?|incluye|contiene|info|presentaci[oó]n|formato)\s*[:=\-]\s*/i;

const WHATSAPP_CURRENCY_TOKEN_PATTERN = '(?:CUP|MLC|USD|MN|CUC|EUR|ZELLE|PESOS?)';

function normalizeWhatsAppLine(rawLine: string): string {
  let cleaned = stripBidiMarks(String(rawLine || '')).trim();
  cleaned = cleaned
    .replace(
      /^\[?\d{1,4}[\/.-]\d{1,2}[\/.-]\d{1,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?\s*m\.?)?\]?\s*(?:-\s*)?(?:[^:]{1,60}:\s*)?/i,
      ''
    )
    .replace(/<adjunto:\s*[^>]+>/gi, '')
    .replace(/<attached:\s*[^>]+>/gi, '')
    .replace(/\b[^\s]+\.(?:jpg|jpeg|png|webp|gif)\s*\((?:archivo adjunto|file attached)\)/gi, '')
    .replace(/^(?:[\p{Extended_Pictographic}\uFE0F\u200D]|[*_~`•✅☑️🔹🔸📦🛒➡️👉▶️💰💵💸🤝📝📌🏷️📍✨🔥⭐️\-])+\s*/gu, '')
    .replace(/^\d{1,3}\s*[).]\s+(?=[A-Za-zÁÉÍÓÚÑáéíóúñ*])/, '')
    .replace(/[*_~`]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned;
}

function isPureNoiseWhatsAppLine(line: string): boolean {
  if (!line || line.length < 2) return true;
  if (/^<?multimedia omitido>?$/i.test(line) || /^<?media omitted>?$/i.test(line)) return true;
  if (/^https?:\/\//i.test(line)) return true;
  if (
    /^(ver art[ií]culo en whatsapp|view item in whatsapp|art[ií]culo del cat[aá]logo|mensaje reenviado|forwarded)$/i.test(
      line
    )
  ) {
    return true;
  }
  if (/^\+?\d[\d\s\-()]{6,}$/.test(line) && !/(cup|mlc|usd|mn|cuc|pesos?|\$)/i.test(line)) {
    return true;
  }
  if (
    WHATSAPP_CONTACT_NOISE_REGEX.test(line) &&
    line.length < 90 &&
    !/(?:\$\s*\d|\d+\s*(?:cup|mlc|usd|mn|cuc))/i.test(line)
  ) {
    return true;
  }
  if (
    /^(?:hola|buenos\s+d[ií]as|buenas\s+tardes|buenas\s+noches|whatsapp|tel[eé]fono|contacto|domicilio|env[ií]o|entrega|disponible|lista\s+de\s+precios|cat[aá]logo)[:!\s]*$/i.test(
      line
    )
  ) {
    return true;
  }
  // Líneas separadoras (----, ====, ****)
  if (/^[\-=_.*•|/\s]+$/.test(line)) return true;
  return false;
}

const WHATSAPP_PRICE_NUM_PATTERN = '(?:\\d{1,3}(?:[\\s.,]\\d{3})+|\\d+(?:[.,]\\d{1,2})?)';

function parseWhatsAppAmountToken(
  numRaw: string,
  multiplierRaw: string | undefined,
  defaultCurrency: Currency
): number {
  const cleaned = String(numRaw || '').replace(/(\d)\s+(?=\d{3}\b)/g, '$1').trim();
  if (!cleaned) return 0;
  const mult = multiplierRaw && /^(?:mil|k)$/i.test(multiplierRaw.trim()) ? 1000 : 1;
  if (mult === 1000) {
    const base = Number(cleaned.replace(',', '.'));
    return Number.isFinite(base) && base > 0 ? Math.round(base * 1000 * 100) / 100 : 0;
  }
  return parseFlexibleNumberAndCurrency(cleaned, defaultCurrency).value;
}

function extractCommissionFromText(
  text: string,
  defaultCurrency: Currency
): {
  cleaned: string;
  commission?: { type: 'percentage' | 'fixed'; rate: number };
  onlyCommission: boolean;
} {
  let working = text;
  let found: { type: 'percentage' | 'fixed'; rate: number } | undefined;

  // Patrón 1: "Comisión: 200 CUP", "Com. 500", "Comi: 10%", "Tu ganancia: 300", "Para ti 250", "Pago gestor 400", "Al gestor: 300", "Ganas 200"
  const labeledRegex = new RegExp(
    `(?:(?:\\b(?:comisi[oó]n(?:\\s+(?:de|por)\\s+(?:venta|gestor|vendedor|producto|unidad|c\\/u))?|comision(?:\\s+(?:de|por)\\s+(?:venta|gestor|vendedor|producto))?|comi|com(?=[\\s:=\\-])|tu\\s+ganancia|ganancia(?:\\s+(?:del|de|para\\s+el|por)\\s+(?:gestor|vendedor|venta|ti))?|ganan(?:cia)?|ganas|pago\\s+(?:al\\s+)?gestor|al\\s+gestor|para\\s+(?:el\\s+)?gestor|para\\s+ti|gestor|margen\\s+gestor)\\b|\\bcom\\.)\\s*[:=\\-]?\\s*\\$?\\s*(${WHATSAPP_PRICE_NUM_PATTERN})(?:\\s*(mil|k))?\\s*(%|${WHATSAPP_CURRENCY_TOKEN_PATTERN})?(?:\\s*(?:de\\s+comisi[oó]n|por\\s+venta|x\\s*venta|por\\s+vender|x\\s*vender|c\\/u|x\\s*u(?:nidad)?))?)`,
    'gi'
  );
  working = working.replace(labeledRegex, (fullMatch, numRaw: string, multRaw: string | undefined, unitRaw?: string) => {
    // Evitar confundir "com 2" sin delimitador claro dentro de otra frase
    if (/^com\s/i.test(fullMatch.trim()) && !unitRaw && !multRaw && !fullMatch.includes(':')) {
      const nCheck = parseWhatsAppAmountToken(numRaw, multRaw, defaultCurrency);
      if (nCheck < 20) return fullMatch;
    }
    const isPct = unitRaw === '%';
    const parsedNum = isPct
      ? Number(String(numRaw).replace(',', '.'))
      : parseWhatsAppAmountToken(numRaw, multRaw, defaultCurrency);
    if (Number.isFinite(parsedNum) && parsedNum > 0 && !found) {
      found = {
        type: isPct ? 'percentage' : 'fixed',
        rate: parsedNum,
      };
    }
    return ' ';
  });

  // Patrón 1b: "Te llevas 250 CUP" / "Te llevas $200" / "Te llevas 1.5 mil" (requiere moneda, símbolo, mil/k o monto >= 50)
  const teLlevasRegex = new RegExp(
    `(?:\\bte\\s+llevas\\b\\s*[:=\\-]?\\s*(\\$)?\\s*(${WHATSAPP_PRICE_NUM_PATTERN})(?:\\s*(mil|k))?\\s*(%|${WHATSAPP_CURRENCY_TOKEN_PATTERN})?)`,
    'gi'
  );
  working = working.replace(teLlevasRegex, (fullMatch, dollarSign: string | undefined, numRaw: string, multRaw: string | undefined, unitRaw?: string) => {
    const isPct = unitRaw === '%';
    const parsedNum = isPct
      ? Number(String(numRaw).replace(',', '.'))
      : parseWhatsAppAmountToken(numRaw, multRaw, defaultCurrency);
    if (!dollarSign && !unitRaw && !multRaw && parsedNum < 50) {
      return fullMatch;
    }
    if (Number.isFinite(parsedNum) && parsedNum > 0 && !found) {
      found = {
        type: isPct ? 'percentage' : 'fixed',
        rate: parsedNum,
      };
    }
    return ' ';
  });

  // Patrón 2: "10% de comisión", "200 CUP de comisión", "500 x vender", "300 para ti", "200 al gestor", "1.5 mil por vender"
  const trailingRegex = new RegExp(
    `(?:\\$?\\s*(${WHATSAPP_PRICE_NUM_PATTERN})(?:\\s*(mil|k))?\\s*(%|${WHATSAPP_CURRENCY_TOKEN_PATTERN})?\\s+(?:de\\s+(?:comisi[oó]n|comision|ganancia(?:\\s+para\\s+gestor)?)|(?:x|por)\\s+vender|para\\s+(?:ti|el\\s+gestor|gestor)|al\\s+gestor))`,
    'gi'
  );
  working = working.replace(trailingRegex, (_match, numRaw: string, multRaw: string | undefined, unitRaw?: string) => {
    const isPct = unitRaw === '%';
    const parsedNum = isPct
      ? Number(String(numRaw).replace(',', '.'))
      : parseWhatsAppAmountToken(numRaw, multRaw, defaultCurrency);
    if (Number.isFinite(parsedNum) && parsedNum > 0 && !found) {
      found = {
        type: isPct ? 'percentage' : 'fixed',
        rate: parsedNum,
      };
    }
    return ' ';
  });

  // Limpiar restos de etiquetas de comisión sueltas ("Comisión:", "Com.:", "de comisión", etc.)
  working = working
    .replace(/\b(?:comisi[oó]n|comision|comi|ganancia\s+gestor|tu\s+ganancia|pago\s+(?:al\s+)?gestor)\b\s*[:=\-]?\s*/gi, ' ')
    .replace(/(?:^|\s)com\.?\s*[:=\-]\s*/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\-:–—•|,./\s]+|[\-:–—•|,./\s]+$/g, '')
    .trim();

  const onlyCommission = Boolean(found) && (!working || WHATSAPP_LABEL_ONLY_REGEX.test(working) || working.length < 2);
  return { cleaned: working, commission: found, onlyCommission };
}

function normalizeWhatsAppCurrency(raw: string | undefined, fallback: Currency): Currency {
  if (!raw) return fallback;
  const up = raw.toUpperCase();
  if (up === 'PESO' || up === 'PESOS' || up === 'MN' || up === 'CUC') return 'CUP';
  if (up === 'ZELLE') return 'USD';
  return normalizeCurrency(raw, fallback);
}

function cleanProductName(raw: string): string {
  let name = String(raw || '').trim();
  // Quitar etiquetas de campo al inicio ("Producto:", "Nombre:", "Venta de:", etc.)
  name = name.replace(WHATSAPP_LEADING_PRODUCT_LABEL_REGEX, '').trim();
  // Quitar etiquetas de precio/costo/comisión residuales que pudieran quedar pegadas
  name = name
    .replace(/\b(?:precio(?:\s+de\s+venta|\s+p[úu]blico|\s+unitario|\s+al\s+por\s+mayor|\s+mayorista)?|p\/?v|pvp|costo|coste|compra|p\/?c|comisi[oó]n|comision|comi|tu\s+ganancia|te\s+llevas|para\s+ti|pago\s+(?:al\s+)?gestor|al\s+gestor|stock|existencia|descripci[oó]n|descripcion)\s*[:=\-]?\s*(?=$|[|,;/\-])/gi, ' ')
    .replace(/\b(?:disponibles?|disp\.)\s*[:=\-]\s*(?=$|[|,;/\-])/gi, ' ')
    .replace(/\b(?:ahora|antes|c\/u|x\s*u(?:nid(?:ad)?)?|por\s+unidad|cada\s+uno)\b\s*[:=\-]?\s*(?=$|[|,;/\-])/gi, ' ')
    // Quitar paréntesis/corchetes vacíos que quedaron tras remover precio/stock/comisión
    .replace(/\(\s*\)|\[\s*\]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\-:–—•|,./\s]+|[\-:–—•|,./\s]+$/g, '')
    .trim();

  if (WHATSAPP_LABEL_ONLY_REGEX.test(name)) return '';
  if (WHATSAPP_COMMISSION_LABEL_REGEX.test(name) && name.split(/\s+/).length <= 4) return '';
  if (/^\$?\s*[\d.,\s]+(?:mil|k)?\s*(?:cup|mlc|usd|mn|cuc|eur|pesos?)?$/i.test(name)) return '';
  return name;
}

interface ParsedWhatsAppLineResult {
  name: string;
  price: number;
  cost: number;
  stock: number;
  hasExplicitStock: boolean;
  currency: Currency;
  weight: string;
  commission?: { type: 'percentage' | 'fixed'; rate: number };
  inlineDescription: string;
  priceOnly: boolean;
  isMetaOnly: boolean;
  isShippingLine: boolean;
  shippingNote?: string;
}

function extractAllFieldsFromLine(text: string, defaultCurrency: Currency): ParsedWhatsAppLineResult | null {
  let working = text.trim();
  if (!working) return null;

  // Detectar si toda la línea es una tarifa de envío/domicilio (NO es un producto!)
  if (WHATSAPP_SHIPPING_LINE_REGEX.test(working)) {
    return {
      name: '',
      price: 0,
      cost: 0,
      stock: 10,
      hasExplicitStock: false,
      currency: defaultCurrency,
      weight: '',
      inlineDescription: '',
      priceOnly: false,
      isMetaOnly: true,
      isShippingLine: true,
      shippingNote: working,
    };
  }

  // Detectar si la línea inicia con etiqueta explícita de descripción ("Descripción: ...")
  if (WHATSAPP_DESC_LABEL_REGEX.test(working)) {
    const descOnly = working.replace(WHATSAPP_DESC_LABEL_REGEX, '').trim();
    return {
      name: '',
      price: 0,
      cost: 0,
      stock: 10,
      hasExplicitStock: false,
      currency: defaultCurrency,
      weight: '',
      inlineDescription: descOnly,
      priceOnly: false,
      isMetaOnly: true,
      isShippingLine: false,
    };
  }

  // 1) Extraer y remover COMISIÓN primero (evita que caiga en Nombre o sea tomada como Precio)
  const commissionRes = extractCommissionFromText(working, defaultCurrency);
  const commission = commissionRes.commission;
  working = commissionRes.cleaned;

  if (commissionRes.onlyCommission) {
    return {
      name: '',
      price: 0,
      cost: 0,
      stock: 10,
      hasExplicitStock: false,
      currency: defaultCurrency,
      weight: '',
      commission,
      inlineDescription: '',
      priceOnly: false,
      isMetaOnly: true,
      isShippingLine: false,
    };
  }

  // 2) Extraer y remover COSTO
  let cost = 0;
  const costRegex = new RegExp(
    `\\b(?:costo|coste|precio\\s+de\\s+costo|precio\\s+compra|compra|p\\/c)\\b\\s*[:=\\-]?\\s*\\$?\\s*(${WHATSAPP_PRICE_NUM_PATTERN})(?:\\s*(mil|k))?(?:\\s*${WHATSAPP_CURRENCY_TOKEN_PATTERN})?`,
    'gi'
  );
  working = working.replace(costRegex, (_m, numRaw: string, multRaw?: string) => {
    const v = parseWhatsAppAmountToken(numRaw, multRaw, defaultCurrency);
    if (v > 0 && cost === 0) cost = v;
    return ' ';
  });

  // 3) Extraer y remover STOCK / DISPONIBILIDAD (evitando rangos de tallas como "Tallas 38 al 43 disponibles")
  let stock = 10;
  let hasExplicitStock = false;
  const labeledStockMatch = working.match(
    /\b(?:stock|disp(?:onible|onibles)?|cant(?:idad)?|exist(?:encia|encias)?)\b\s*[:=\-]?\s*(\d+)(?:\s*(?:u|unid(?:ades)?|cajas?|bultos?|paq(?:uetes?)?))?/i
  );
  if (labeledStockMatch) {
    stock = Math.max(0, parseInt(labeledStockMatch[1], 10));
    hasExplicitStock = true;
    working = working.replace(labeledStockMatch[0], ' ').trim();
  } else {
    const trailingStockRegex = /(\d+)\s*(?:disp(?:onibles?)?|en\s+stock)\b/gi;
    let trailingStockMatch: RegExpExecArray | null;
    while ((trailingStockMatch = trailingStockRegex.exec(working)) !== null) {
      const beforeStock = working.slice(0, trailingStockMatch.index).trim();
      const isSizeRange =
        /(?:\b(?:tallas?|n[úu]m(?:eros?)?|medidas?|del|al|hasta|entre)\s*$|[-–—/]\s*$|\b(?:tallas?|n[úu]m(?:eros?)?)\b[^|,;]{0,20}$)/i.test(
          beforeStock
        );
      if (!isSizeRange) {
        stock = Math.max(0, parseInt(trailingStockMatch[1], 10));
        hasExplicitStock = true;
        working = (
          working.slice(0, trailingStockMatch.index) +
          ' ' +
          working.slice(trailingStockMatch.index + trailingStockMatch[0].length)
        ).trim();
        break;
      }
    }
  }

  // 4) Buscar segmentos inline separados por "|" (ej. "Aceite 1L | 950 CUP | Botella sellada")
  let inlineDescriptionParts: string[] = [];
  if (working.includes('|')) {
    const segments = working.split('|').map((s) => s.trim()).filter(Boolean);
    if (segments.length >= 2) {
      const keptSegments: string[] = [];
      for (const seg of segments) {
        if (WHATSAPP_DESC_LABEL_REGEX.test(seg)) {
          inlineDescriptionParts.push(seg.replace(WHATSAPP_DESC_LABEL_REGEX, '').trim());
        } else if (WHATSAPP_SHIPPING_LINE_REGEX.test(seg)) {
          inlineDescriptionParts.push(seg);
        } else {
          keptSegments.push(seg);
        }
      }
      working = keptSegments.join(' | ');
    }
  }

  // 5) Extraer TODOS los precios explícitos de la línea y removerlos del nombre
  // Primero detectar si hay un precio con etiqueta explícita ("Precio:", "PVP:", "P/V:", "Ahora:")
  let price = 0;
  let currency: Currency = defaultCurrency;
  let secondaryPriceNotes: string[] = [];

  const labeledPriceRegex = new RegExp(
    `\\b(?:precio(?:\\s+de\\s+venta|\\s+p[úu]blico|\\s+unitario|\\s+detalle)?|p\\/?v|pvp|ahora)\\b\\s*[:=\\-]?\\s*(?:\\$\\s*(${WHATSAPP_PRICE_NUM_PATTERN})(?:\\s*(mil|k))?(?:\\s*(${WHATSAPP_CURRENCY_TOKEN_PATTERN}))?|(${WHATSAPP_PRICE_NUM_PATTERN})(?:\\s*(mil|k))?\\s*(${WHATSAPP_CURRENCY_TOKEN_PATTERN})?)(?:\\s*(?:c\\/u|x\\s*u(?:nid(?:ad)?)?|por\\s+unidad))?`,
    'gi'
  );
  const labeledMatches = [...working.matchAll(labeledPriceRegex)];
  if (labeledMatches.length > 0) {
    for (const m of labeledMatches) {
      const numRaw = m[1] || m[4] || '';
      const multRaw = m[2] || m[5];
      const curRaw = m[3] || m[6];
      if (!numRaw) continue;
      const parsedVal = parseWhatsAppAmountToken(numRaw, multRaw, defaultCurrency);
      if (parsedVal > 0) {
        if (price === 0) {
          price = parsedVal;
          currency = normalizeWhatsAppCurrency(curRaw, defaultCurrency);
        } else {
          secondaryPriceNotes.push(m[0].trim());
        }
        working = working.replace(m[0], ' ');
      }
    }
  }

  // Remover precios tachados/anteriores ("Antes: 3800 CUP" o "Antes: 15 mil") del nombre para que no contaminen
  const oldPriceRegex = new RegExp(
    `\\bantes\\b\\s*[:=\\-]?\\s*\\$?\\s*${WHATSAPP_PRICE_NUM_PATTERN}(?:\\s*(?:mil|k))?(?:\\s*${WHATSAPP_CURRENCY_TOKEN_PATTERN})?`,
    'gi'
  );
  working = working.replace(oldPriceRegex, ' ');

  // Ahora capturar todos los precios restantes con símbolo $, moneda explícita (CUP, MLC, USD, MN, pesos, CUC) o multiplicador "mil" / "k"
  const explicitPriceRegex = new RegExp(
    `(?:^|[\\s\\-:–—(|/])(?:\\$\\s*(${WHATSAPP_PRICE_NUM_PATTERN})(?:\\s*(mil|k))?(?:\\s*(${WHATSAPP_CURRENCY_TOKEN_PATTERN}))?|(${WHATSAPP_PRICE_NUM_PATTERN})(?:\\s*(mil|k))?\\s*(${WHATSAPP_CURRENCY_TOKEN_PATTERN})\\b|(${WHATSAPP_PRICE_NUM_PATTERN})\\s*(mil)\\b|(?:(?<!luz\\s)(?<!led\\s)(?<!color\\s)(?<!blanco\\s))(\\d+(?:[.,]\\d{1,2})?)\\s*(k)\\b)(?:\\s*(?:c\\/u|x\\s*u(?:nid(?:ad)?)?))?`,
    'gi'
  );
  const matches = [...working.matchAll(explicitPriceRegex)];
  if (matches.length > 0) {
    for (const m of matches) {
      const numRaw = m[1] || m[4] || m[7] || m[9] || '';
      const multRaw = m[2] || m[5] || m[8] || m[10];
      const curRaw = m[3] || m[6];
      const parsedVal = parseWhatsAppAmountToken(numRaw, multRaw, defaultCurrency);
      if (parsedVal > 0) {
        if (price === 0) {
          price = parsedVal;
          currency = normalizeWhatsAppCurrency(curRaw, defaultCurrency);
        } else {
          secondaryPriceNotes.push(
            `${parsedVal.toLocaleString()} ${normalizeWhatsAppCurrency(curRaw, defaultCurrency)}`
          );
        }
      }
    }
    // Eliminar TODOS los tokens de precio explícito del nombre
    working = working.replace(explicitPriceRegex, ' ');
  } else if (price === 0) {
    // Fallback: número suelto al final separado por guión/dos puntos/espacios (evitando medidas, voltajes, almacenamiento, tallas y modelos)
    const trailingMatch = working.match(
      /(?:[\-:–—=]\s*|\s{1,})(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*$/
    );
    if (trailingMatch) {
      const beforeNum = working.slice(0, trailingMatch.index).trim();
      const candidateNum = trailingMatch[1];
      const endsWithUnitOrModelLabel =
        /(?:talla|tallas|n[úu]m(?:ero|eros)?|modelo|año|pack\s*x|x|caja\s*de|de|cap(?:acidad)?|#|iphone|samsung|galaxy|redmi|xiaomi|poco|moto|serie|series|gen|usb|ddr|hdmi|calibre|grado|tipo|al|del|a)$/i.test(
          beforeNum
        );
      const isSpacedSpec =
        /\b(?:v|volt(?:ios)?|w|watts?|mah|ah|hz|gb|tb|mb|pulg(?:adas)?|cm|mm|kg|lb|lbs|gr?|ml|lt?|oz|tazas?|pies?|btu|hp|cc|rpm)\s*$/i.test(
          working
        );
      const parsedVal = parseFlexibleNumberAndCurrency(candidateNum, defaultCurrency).value;
      if (!endsWithUnitOrModelLabel && !isSpacedSpec && parsedVal >= 1 && parsedVal <= 10000000) {
        price = parsedVal;
        working = working.slice(0, trailingMatch.index).trim();
      }
    }
  }

  // Si hay precios separados por "|" y uno de los segmentos sobró como descripción
  if (working.includes('|')) {
    const parts = working.split('|').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      working = parts[0];
      inlineDescriptionParts.unshift(...parts.slice(1));
    } else {
      working = parts[0] || '';
    }
  }

  // Si no hubo precio ni costo ni stock ni comisión, esta línea no aporta datos comerciales
  if (price <= 0 && !commission && cost <= 0 && !hasExplicitStock) {
    return null;
  }

  const cleanName = cleanProductName(working);
  const priceOnly = price > 0 && !cleanName;

  // Si solo trajo costo o stock sin nombre ni precio
  if (price <= 0 && !cleanName) {
    return {
      name: '',
      price: 0,
      cost,
      stock,
      hasExplicitStock,
      currency,
      weight: '',
      commission,
      inlineDescription: inlineDescriptionParts.join(' · '),
      priceOnly: false,
      isMetaOnly: true,
      isShippingLine: false,
    };
  }

  if (secondaryPriceNotes.length > 0) {
    inlineDescriptionParts.push(`Ref: ${secondaryPriceNotes.join(' / ')}`);
  }

  const weightMatch = cleanName.match(/\b(\d+(?:[.,]\d+)?\s*(?:kg|g|gr|lb|lbs|l|lt|ml|oz|u|unid(?:ades)?))\b/i);

  return {
    name: cleanName,
    price,
    cost,
    stock,
    hasExplicitStock,
    currency,
    weight: weightMatch ? weightMatch[1] : '',
    commission,
    inlineDescription: inlineDescriptionParts.filter(Boolean).join(' · ').slice(0, 400),
    priceOnly,
    isMetaOnly: false,
    isShippingLine: false,
  };
}

function appendDescriptionLine(existing: string, addition: string): string {
  const cleanAdd = addition
    .replace(WHATSAPP_DESC_LABEL_REGEX, '')
    .replace(/^[\-:–—•|,.\s]+|[\-:–—•|,.\s]+$/g, '')
    .trim();
  if (!cleanAdd || cleanAdd.length < 2) return existing;
  if (existing && existing.toLowerCase().includes(cleanAdd.toLowerCase())) return existing;
  const combined = existing ? `${existing} · ${cleanAdd}` : cleanAdd;
  return combined.slice(0, 400);
}

/**
 * Limpia exportaciones típicas de chats de WhatsApp y parsea listas de productos pegadas
 * (soporta formatos de línea única y bloques multilínea: Título / Descripción / Precio / Comisión / Stock / Costo).
 */
export function parseWhatsAppCatalogText(
  rawText: string,
  defaultCurrency: Currency = 'CUP',
  existingProductNames: string[] = [],
  protectedMarginPercent: number = 20
): ImportedProductDraft[] {
  // Conservar líneas en blanco como separadores de bloque/producto
  const rawLines = stripBidiMarks(String(rawText || ''))
    .replace(/\r\n/g, '\n')
    .split('\n');

  const lines: string[] = [];
  for (const rl of rawLines) {
    if (!rl.trim()) {
      if (lines.length > 0 && lines[lines.length - 1] !== '') {
        lines.push('');
      }
      continue;
    }
    const normalized = normalizeWhatsAppLine(rl);
    if (!isPureNoiseWhatsAppLine(normalized)) {
      lines.push(normalized);
    }
  }

  const drafts: ImportedProductDraft[] = [];
  let pendingTitleLines: string[] = [];
  let pendingDescLines: string[] = [];
  let pendingCommission: { type: 'percentage' | 'fixed'; rate: number } | undefined;
  let pendingCost = 0;
  let pendingStock: number | null = null;
  let afterBlankLine = false;

  const resetPendingMeta = () => {
    pendingTitleLines = [];
    pendingDescLines = [];
    pendingCommission = undefined;
    pendingCost = 0;
    pendingStock = null;
    afterBlankLine = false;
  };

  const flushPendingToLastDraft = () => {
    if (drafts.length === 0) return;
    const last = drafts[drafts.length - 1];
    const leftoverDesc = [...pendingTitleLines, ...pendingDescLines];
    for (const part of leftoverDesc) {
      last.description = appendDescriptionLine(last.description, part);
    }
    if (pendingCommission && !last.affiliateCommissionRate) {
      last.affiliateCommissionType = pendingCommission.type;
      last.affiliateCommissionRate = pendingCommission.rate;
    }
    if (pendingCost > 0 && last.cost <= 0) last.cost = pendingCost;
    if (pendingStock !== null) last.stock = pendingStock;
    resetPendingMeta();
  };

  const nextLineIsPriceOnly = (fromIdx: number): boolean => {
    for (let j = fromIdx + 1; j < Math.min(lines.length, fromIdx + 4); j++) {
      const nxt = lines[j];
      if (!nxt) return false;
      if (WHATSAPP_DESC_LABEL_REGEX.test(nxt) || WHATSAPP_SHIPPING_LINE_REGEX.test(nxt)) continue;
      const nxtParsed = extractAllFieldsFromLine(nxt, defaultCurrency);
      if (nxtParsed?.isMetaOnly) continue;
      if (nxtParsed?.priceOnly) return true;
      if (
        new RegExp(`^\\$?\\s*(${WHATSAPP_PRICE_NUM_PATTERN})(?:\\s*(mil|k))?\\s*(${WHATSAPP_CURRENCY_TOKEN_PATTERN})?$`, 'i').test(
          nxt
        )
      ) {
        return true;
      }
      if (nxtParsed && nxtParsed.name && nxtParsed.price > 0) return false;
    }
    return false;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Separador de párrafo: si ya existe un producto previo y había notas/descripciones sueltas sin precio,
    // adjuntarlas al producto anterior antes de empezar el próximo bloque.
    if (line === '') {
      if (drafts.length > 0 && (pendingTitleLines.length > 0 || pendingDescLines.length > 0 || pendingCommission || pendingCost > 0 || pendingStock !== null)) {
        flushPendingToLastDraft();
      }
      afterBlankLine = true;
      continue;
    }

    // ¿Línea solo de descripción explícita? ("Descripción: ...")
    if (WHATSAPP_DESC_LABEL_REGEX.test(line)) {
      const descText = line.replace(WHATSAPP_DESC_LABEL_REGEX, '').trim();
      if (descText) {
        if (pendingTitleLines.length > 0 || pendingDescLines.length > 0) {
          pendingDescLines.push(descText);
        } else if (drafts.length > 0) {
          drafts[drafts.length - 1].description = appendDescriptionLine(drafts[drafts.length - 1].description, descText);
        } else {
          pendingDescLines.push(descText);
        }
      }
      continue;
    }

    // ¿Línea de envío/domicilio? (no crear producto; adjuntar como nota descriptiva)
    if (WHATSAPP_SHIPPING_LINE_REGEX.test(line)) {
      if (drafts.length > 0 && pendingTitleLines.length === 0) {
        drafts[drafts.length - 1].description = appendDescriptionLine(drafts[drafts.length - 1].description, line);
      } else {
        pendingDescLines.push(line);
      }
      continue;
    }

    const parsed = extractAllFieldsFromLine(line, defaultCurrency);

    // Línea puramente auxiliar (Comisión, Costo, Stock sin nombre ni precio de producto)
    if (parsed && parsed.isMetaOnly) {
      if (pendingTitleLines.length > 0) {
        if (parsed.commission) pendingCommission = parsed.commission;
        if (parsed.cost > 0) pendingCost = parsed.cost;
        if (parsed.hasExplicitStock) pendingStock = parsed.stock;
        if (parsed.inlineDescription) pendingDescLines.push(parsed.inlineDescription);
      } else if (drafts.length > 0) {
        const last = drafts[drafts.length - 1];
        if (parsed.commission) {
          last.affiliateCommissionType = parsed.commission.type;
          last.affiliateCommissionRate = parsed.commission.rate;
        }
        if (parsed.cost > 0) last.cost = parsed.cost;
        if (parsed.hasExplicitStock) last.stock = parsed.stock;
        if (parsed.inlineDescription) {
          last.description = appendDescriptionLine(last.description, parsed.inlineDescription);
        }
      } else {
        if (parsed.commission) pendingCommission = parsed.commission;
        if (parsed.cost > 0) pendingCost = parsed.cost;
        if (parsed.hasExplicitStock) pendingStock = parsed.stock;
      }
      continue;
    }

    // Línea que solo trae precio ("Precio: $3,400 CUP" o "$950 CUP") -> combinar con título y descripción pendientes
    if (parsed && parsed.priceOnly && pendingTitleLines.length > 0) {
      const rawTitle = cleanProductName(pendingTitleLines[0]) || pendingTitleLines[0];
      const extraDesc = [...pendingTitleLines.slice(1), ...pendingDescLines, parsed.inlineDescription]
        .map((s) => s.replace(WHATSAPP_DESC_LABEL_REGEX, '').trim())
        .filter(Boolean)
        .join(' · ')
        .slice(0, 400);
      const weightMatch = rawTitle.match(/\b(\d+(?:[.,]\d+)?\s*(?:kg|g|gr|lb|lbs|l|lt|ml|oz|u|unid(?:ades)?))\b/i);
      const matched = matchPlatformCategory(rawTitle, extraDesc);
      drafts.push({
        tempId: makeTempId(drafts.length),
        selected: parsed.price > 0,
        name: rawTitle,
        price: parsed.price,
        cost: parsed.cost > 0 ? parsed.cost : pendingCost,
        currency: parsed.currency,
        stock: parsed.hasExplicitStock ? parsed.stock : (pendingStock ?? 10),
        category: matched?.name || 'Víveres y Granos',
        masterCategoryId: matched?.id || 'plat-cat-viveres',
        description: extraDesc,
        sku: '',
        weightContent: weightMatch ? weightMatch[1] : '',
        image: '',
        affiliateCommissionType: parsed.commission?.type ?? pendingCommission?.type,
        affiliateCommissionRate: parsed.commission?.rate ?? pendingCommission?.rate,
        sourceFormat: 'whatsapp',
        warnings: [],
      });
      resetPendingMeta();
      continue;
    }

    // Si la línea es solo un número suelto (ej. "950", "12 mil", "18 500 CUP") y hay un título pendiente
    if (!parsed && pendingTitleLines.length > 0) {
      const onlyNum = line.match(
        new RegExp(`^\\$?\\s*(${WHATSAPP_PRICE_NUM_PATTERN})(?:\\s*(mil|k))?\\s*(${WHATSAPP_CURRENCY_TOKEN_PATTERN})?$`, 'i')
      );
      if (onlyNum) {
        const parsedVal = parseWhatsAppAmountToken(onlyNum[1], onlyNum[2], defaultCurrency);
        const cur = normalizeWhatsAppCurrency(onlyNum[3], defaultCurrency);
        if (parsedVal > 0) {
          const rawTitle = cleanProductName(pendingTitleLines[0]) || pendingTitleLines[0];
          const extraDesc = [...pendingTitleLines.slice(1), ...pendingDescLines]
            .map((s) => s.replace(WHATSAPP_DESC_LABEL_REGEX, '').trim())
            .filter(Boolean)
            .join(' · ')
            .slice(0, 400);
          const weightMatch = rawTitle.match(/\b(\d+(?:[.,]\d+)?\s*(?:kg|g|gr|lb|lbs|l|lt|ml|oz|u|unid(?:ades)?))\b/i);
          const matched = matchPlatformCategory(rawTitle, extraDesc);
          drafts.push({
            tempId: makeTempId(drafts.length),
            selected: true,
            name: rawTitle,
            price: parsedVal,
            cost: pendingCost,
            currency: cur,
            stock: pendingStock ?? 10,
            category: matched?.name || 'Víveres y Granos',
            masterCategoryId: matched?.id || 'plat-cat-viveres',
            description: extraDesc,
            sku: '',
            weightContent: weightMatch ? weightMatch[1] : '',
            image: '',
            affiliateCommissionType: pendingCommission?.type,
            affiliateCommissionRate: pendingCommission?.rate,
            sourceFormat: 'whatsapp',
            warnings: [],
          });
          resetPendingMeta();
          continue;
        }
      }
    }

    // Línea con producto completo (Nombre + Precio)
    if (parsed && parsed.name && parsed.name.length >= 2 && parsed.price > 0) {
      // Si había texto pendiente sin precio tras el producto anterior, guardarlo como descripción del anterior
      if (drafts.length > 0 && pendingTitleLines.length > 0) {
        flushPendingToLastDraft();
      }
      const combinedDesc = [parsed.inlineDescription, ...pendingDescLines]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 400);
      const matched = matchPlatformCategory(parsed.name, combinedDesc);
      drafts.push({
        tempId: makeTempId(drafts.length),
        selected: parsed.price > 0,
        name: parsed.name,
        price: parsed.price,
        cost: parsed.cost > 0 ? parsed.cost : pendingCost,
        currency: parsed.currency,
        stock: parsed.hasExplicitStock ? parsed.stock : (pendingStock ?? 10),
        category: matched?.name || 'Víveres y Granos',
        masterCategoryId: matched?.id || 'plat-cat-viveres',
        description: combinedDesc,
        sku: '',
        weightContent: parsed.weight,
        image: '',
        affiliateCommissionType: parsed.commission?.type ?? pendingCommission?.type,
        affiliateCommissionRate: parsed.commission?.rate ?? pendingCommission?.rate,
        sourceFormat: 'whatsapp',
        warnings: [],
      });
      resetPendingMeta();
      continue;
    }

    // Texto descriptivo sin precio
    if (!/^\d+$/.test(line) && line.length >= 3 && line.length <= 200) {
      const startsNewProductBlock = afterBlankLine || nextLineIsPriceOnly(i);
      const looksLikeTrailingDescription =
        !startsNewProductBlock &&
        drafts.length > 0 &&
        pendingTitleLines.length === 0 &&
        (/\b(?:garant[ií]a|entrega|env[ií]o|calidad|sellad[oa]|importad[oa]|fresc[oa]|nuevo|nueva|excelente|color|colores|tallas?|medidas?|incluye|contiene|sabor|vencimiento|origen|hecho|ideal|perfect[oa]|caja\s+de|paquete\s+de|con\s+tapa)\b/i.test(line) ||
          line.length > 48);

      if (looksLikeTrailingDescription) {
        drafts[drafts.length - 1].description = appendDescriptionLine(drafts[drafts.length - 1].description, line);
      } else {
        const cleanedTitleCandidate = cleanProductName(line);
        if (cleanedTitleCandidate && cleanedTitleCandidate.length >= 2) {
          pendingTitleLines.push(cleanedTitleCandidate);
          if (pendingTitleLines.length > 5) {
            const [first, ...rest] = pendingTitleLines;
            pendingDescLines.push(rest[0]);
            pendingTitleLines = [first, ...rest.slice(1)];
          }
        }
      }
      afterBlankLine = false;
    }
  }

  // Si al final del mensaje quedaron notas descriptivas/comisión sueltas tras el último producto, adjuntarlas
  if (drafts.length > 0 && (pendingTitleLines.length > 0 || pendingDescLines.length > 0 || pendingCommission || pendingCost > 0 || pendingStock !== null)) {
    flushPendingToLastDraft();
  }

  return revalidateDraftList(drafts, existingProductNames, protectedMarginPercent);
}

interface ParsedWhatsAppMessage {
  sender: string;
  bodyLines: string[];
  attachedImageKeys: string[];
}

function normalizeZipFilenameToken(raw: string): string {
  const clean = stripBidiMarks(raw || '').trim().replace(/^.*[\\/]/, '').toLowerCase();
  return clean;
}

async function compressAndUploadZipImage(
  entry: JSZip.JSZipObject,
  filename: string
): Promise<string> {
  const blob = await entry.async('blob');
  const dataUrl = await new Promise<string>((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(blob);
    img.onload = () => {
      try {
        const maxDim = 900;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        } else {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(blob);
        }
      } catch {
        resolve('');
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    };
    img.src = objectUrl;
  });

  if (!dataUrl) return '';

  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    if ((headers as any).Authorization) {
      const safeName = filename.replace(/\.[^.]+$/, '') + '.jpg';
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers,
        body: JSON.stringify({ filename: safeName, base64: dataUrl }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.url) return String(json.url);
      }
    }
  } catch {
    // Fallback al dataUrl optimizado si está offline o en modo local sin Google
  }

  return dataUrl;
}

function isWhatsAppSystemNotice(text: string): boolean {
  const low = text.toLowerCase();
  return (
    low.includes('cifrados de extremo a extremo') ||
    low.includes('end-to-end encrypted') ||
    low.includes('creó el grupo') ||
    low.includes('created group') ||
    low.includes('añadió a') ||
    low.includes('cambiaste el ícono') ||
    low.includes('eliminaste este mensaje') ||
    low.includes('this message was deleted') ||
    low.includes('se eliminó este mensaje')
  );
}

function extractAttachmentsFromWhatsAppLine(
  line: string,
  zipImageLookup: Map<string, string>
): { cleanedLine: string; imageKeys: string[] } {
  let working = stripBidiMarks(line);
  const foundKeys: string[] = [];

  const registerCandidate = (rawFile: string) => {
    const norm = normalizeZipFilenameToken(rawFile);
    if (!norm) return;
    if (zipImageLookup.has(norm)) {
      foundKeys.push(norm);
      return;
    }
    // Búsqueda flexible por sufijo o nombre contenido (ej. "00000012-PHOTO-...jpg")
    for (const key of zipImageLookup.keys()) {
      if (key.endsWith(norm) || norm.endsWith(key)) {
        foundKeys.push(key);
        return;
      }
    }
  };

  // Formato iOS / WhatsApp Web: <adjunto: 00000012-PHOTO-2026-12-10.jpg>
  working = working.replace(/<(?:adjunto|attached)\s*:\s*([^>]+)>/gi, (_m, fname) => {
    registerCandidate(fname);
    return '';
  });

  // Formato Android ES/EN: IMG-20261210-WA0012.jpg (archivo adjunto) / (file attached)
  working = working.replace(
    /([^\n\r<>:"/\\|?*]+\.(?:jpg|jpeg|png|webp|gif))\s*\((?:archivo adjunto|file attached)\)/gi,
    (_m, fname) => {
      registerCandidate(fname);
      return '';
    }
  );

  // Nombre de archivo exacto del .zip (incluyendo nombres con espacios o acentos como WhatsApp Image ...jpeg)
  for (const [key, origName] of zipImageLookup.entries()) {
    const lowWorking = working.toLowerCase();
    const matchTarget = lowWorking.includes(key) ? key : lowWorking.includes(origName.toLowerCase()) ? origName.toLowerCase() : '';
    if (matchTarget) {
      foundKeys.push(key);
      const idx = lowWorking.indexOf(matchTarget);
      if (idx !== -1) {
        working = (working.slice(0, idx) + working.slice(idx + matchTarget.length)).trim();
      }
    }
  }

  return { cleanedLine: working.trim(), imageKeys: Array.from(new Set(foundKeys)) };
}

function hasMagicBytes(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  for (let i = 0; i < signature.length; i++) {
    if (bytes[offset + i] !== signature[i]) return false;
  }
  return true;
}

function isZipContainerBytes(bytes: Uint8Array): boolean {
  return (
    hasMagicBytes(bytes, [0x50, 0x4b, 0x03, 0x04]) ||
    hasMagicBytes(bytes, [0x50, 0x4b, 0x05, 0x06]) ||
    hasMagicBytes(bytes, [0x50, 0x4b, 0x07, 0x08])
  );
}

function isPdfBytes(bytes: Uint8Array): boolean {
  return hasMagicBytes(bytes, [0x25, 0x50, 0x44, 0x46]); // %PDF
}

function isImageBytes(bytes: Uint8Array): boolean {
  return (
    hasMagicBytes(bytes, [0xff, 0xd8, 0xff]) || // JPEG
    hasMagicBytes(bytes, [0x89, 0x50, 0x4e, 0x47]) || // PNG
    hasMagicBytes(bytes, [0x47, 0x49, 0x46, 0x38]) || // GIF
    (hasMagicBytes(bytes, [0x52, 0x49, 0x46, 0x46]) && hasMagicBytes(bytes, [0x57, 0x45, 0x42, 0x50], 8)) // WEBP
  );
}

function isOle2OfficeBytes(bytes: Uint8Array): boolean {
  return hasMagicBytes(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
}

function isUnsupportedArchiveBytes(bytes: Uint8Array): boolean {
  return (
    hasMagicBytes(bytes, [0x52, 0x61, 0x72, 0x21]) || // RAR
    hasMagicBytes(bytes, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]) || // 7z
    hasMagicBytes(bytes, [0x1f, 0x8b]) // GZIP
  );
}

function hasNullBytes(bytes: Uint8Array, maxScan = 8192): boolean {
  const limit = Math.min(bytes.length, maxScan);
  for (let i = 0; i < limit; i++) {
    if (bytes[i] === 0) return true;
  }
  return false;
}

function countControlChars(text: string, maxScan = 16000): { control: number; replacement: number; scanned: number } {
  const len = Math.min(text.length, maxScan);
  let control = 0;
  let replacement = 0;
  for (let i = 0; i < len; i++) {
    const code = text.charCodeAt(i);
    if (code === 0xfffd) {
      replacement++;
    } else if (
      code <= 0x08 ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f)
    ) {
      control++;
    }
  }
  return { control, replacement, scanned: len };
}

function isLikelyBinaryText(text: string): boolean {
  if (!text) return false;
  const { control, replacement, scanned } = countControlChars(text);
  if (scanned === 0) return false;
  const controlRatio = control / scanned;
  const replacementRatio = replacement / scanned;
  return controlRatio > 0.005 || control >= 8 || replacementRatio > 0.015;
}

function decodeTextBufferSafely(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) return '';

  // Detectar BOM UTF-16LE / UTF-16BE / UTF-8
  if (hasMagicBytes(bytes, [0xff, 0xfe])) {
    const decoded = new TextDecoder('utf-16le', { fatal: false }).decode(bytes);
    if (isLikelyBinaryText(decoded)) {
      throw new Error(
        'El archivo contiene caracteres binarios o está dañado. Usa Excel (.xlsx/.xls), CSV, JSON o exportación de WhatsApp (.zip / .txt).'
      );
    }
    return decoded;
  }
  if (hasMagicBytes(bytes, [0xfe, 0xff])) {
    const decoded = new TextDecoder('utf-16be', { fatal: false }).decode(bytes);
    if (isLikelyBinaryText(decoded)) {
      throw new Error(
        'El archivo contiene caracteres binarios o está dañado. Usa Excel (.xlsx/.xls), CSV, JSON o exportación de WhatsApp (.zip / .txt).'
      );
    }
    return decoded;
  }

  // Archivos de texto UTF-8 / Windows-1252 nunca contienen bytes nulos (0x00)
  if (hasNullBytes(bytes)) {
    throw new Error(
      'No se pudo leer este archivo porque parece un formato binario no compatible o dañado. Usa Excel (.xlsx/.xls), CSV, JSON o exportación de WhatsApp (.zip / .txt).'
    );
  }

  const utf8Text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const stats = countControlChars(utf8Text);

  if (stats.control > 0 && (stats.control / Math.max(1, stats.scanned) > 0.005 || stats.control >= 8)) {
    throw new Error(
      'No se pudo leer este archivo porque parece un formato binario no compatible o dañado. Usa Excel (.xlsx/.xls), CSV, JSON o exportación de WhatsApp (.zip / .txt).'
    );
  }

  // Si hay pocos caracteres inválidos UTF-8 (ej. acentos en CSV guardado en Windows-1252 por Excel), recuperarlos
  if (stats.replacement > 0) {
    if (stats.replacement / Math.max(1, stats.scanned) <= 0.04) {
      const win1252 = new TextDecoder('windows-1252', { fatal: false }).decode(bytes);
      if (!isLikelyBinaryText(win1252)) {
        return win1252;
      }
    }
    throw new Error(
      'El archivo contiene caracteres ilegibles o un formato binario no compatible. Guárdalo como Excel (.xlsx), CSV UTF-8, JSON o .zip de WhatsApp.'
    );
  }

  return utf8Text;
}

function hasExcessiveCorruptDraftNames(drafts: ImportedProductDraft[]): boolean {
  if (drafts.length === 0) return false;
  let corrupt = 0;
  for (const d of drafts) {
    const sample = `${d.name || ''} ${d.description || ''}`;
    if (sample.includes('\uFFFD') || /[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(sample)) {
      corrupt++;
    }
  }
  return corrupt / drafts.length >= 0.25 || (drafts.length >= 3 && corrupt >= 3);
}

async function parseWhatsAppZipBuffer(
  buffer: ArrayBuffer,
  defaultCurrency: Currency = 'CUP',
  existingProductNames: string[] = [],
  protectedMarginPercent: number = 20,
  onProgress?: (status: string) => void
): Promise<CatalogParseResult> {
  onProgress?.('Descomprimiendo exportación de WhatsApp...');
  const zip = await JSZip.loadAsync(buffer);

  const imageEntries = new Map<string, { entry: JSZip.JSZipObject; originalName: string }>();
  const textCandidates: Array<{ name: string; entry: JSZip.JSZipObject; priority: number }> = [];

  zip.forEach((relativePath, entry) => {
    if (entry.dir) return;
    if (relativePath.startsWith('__MACOSX/') || relativePath.includes('/.DS_Store')) return;
    const baseName = relativePath.replace(/^.*[\\/]/, '');
    const lowerBase = baseName.toLowerCase();

    if (/\.(jpg|jpeg|png|webp|gif)$/i.test(lowerBase)) {
      imageEntries.set(lowerBase, { entry, originalName: baseName });
    } else if (lowerBase.endsWith('.txt')) {
      let priority = 1;
      if (lowerBase === '_chat.txt') priority = 10;
      else if (lowerBase.includes('whatsapp') || lowerBase.includes('chat')) priority = 7;
      textCandidates.push({ name: relativePath, entry, priority });
    }
  });

  if (textCandidates.length === 0 && imageEntries.size === 0) {
    throw new Error('El archivo .zip no contiene chat .txt ni imágenes compatibles.');
  }

  textCandidates.sort((a, b) => b.priority - a.priority);
  const chosenChat = textCandidates[0];
  let rawChatText = '';
  if (chosenChat) {
    const chatBuf = await chosenChat.entry.async('arraybuffer');
    rawChatText = decodeTextBufferSafely(chatBuf);
  }

  const zipImageLookup = new Map<string, string>();
  imageEntries.forEach((v, k) => zipImageLookup.set(k, v.originalName));

  // Si el zip solo trae imágenes sin chat .txt, crear borradores editables con cada imagen
  if (!rawChatText.trim() && imageEntries.size > 0) {
    const drafts: ImportedProductDraft[] = [];
    let idx = 0;
    for (const [, item] of imageEntries.entries()) {
      onProgress?.(`Procesando imagen ${idx + 1} de ${imageEntries.size}...`);
      const url = await compressAndUploadZipImage(item.entry, item.originalName);
      const friendlyName = item.originalName
        .replace(/\.[^.]+$/, '')
        .replace(/^(?:IMG|PHOTO)-\d{8}-WA\d+/i, '')
        .replace(/[_-]+/g, ' ')
        .trim();
      drafts.push({
        tempId: makeTempId(idx),
        selected: Boolean(friendlyName),
        name: friendlyName || `Producto con Foto #${idx + 1}`,
        price: 0,
        cost: 0,
        currency: defaultCurrency,
        stock: 10,
        category: 'Víveres y Granos',
        masterCategoryId: 'plat-cat-viveres',
        description: '',
        sku: '',
        weightContent: '',
        image: url,
        sourceFormat: 'whatsapp_zip',
        warnings: [],
      });
      idx++;
    }
    return {
      drafts: revalidateDraftList(drafts, existingProductNames, protectedMarginPercent),
      detectedFormat: 'whatsapp_zip',
      mediaStats: {
        zipImagesFound: imageEntries.size,
        zipImagesAttached: drafts.filter((d) => Boolean(d.image)).length,
      },
    };
  }

  onProgress?.('Analizando mensajes y vinculando fotos del chat...');

  // Separar el texto en mensajes cronológicos de WhatsApp
  const msgStartRegex =
    /^\[?(\d{1,4}[\/.-]\d{1,2}[\/.-]\d{1,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?\s*m\.?)?)\]?\s*(?:-\s*)?([^:]{1,60}):\s*(.*)$/i;

  const messages: ParsedWhatsAppMessage[] = [];
  const lines = stripBidiMarks(rawChatText).replace(/\r\n/g, '\n').split('\n');

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(msgStartRegex);
    if (match) {
      const sender = match[2].trim();
      const bodyStart = match[3] || '';
      const { cleanedLine, imageKeys } = extractAttachmentsFromWhatsAppLine(bodyStart, zipImageLookup);
      messages.push({
        sender,
        bodyLines: cleanedLine && !isWhatsAppSystemNotice(cleanedLine) ? [cleanedLine] : [],
        attachedImageKeys: imageKeys,
      });
    } else if (messages.length > 0) {
      const lastMsg = messages[messages.length - 1];
      const { cleanedLine, imageKeys } = extractAttachmentsFromWhatsAppLine(line, zipImageLookup);
      if (imageKeys.length > 0) {
        lastMsg.attachedImageKeys.push(...imageKeys);
      }
      if (cleanedLine && !isWhatsAppSystemNotice(cleanedLine)) {
        lastMsg.bodyLines.push(cleanedLine);
      }
    }
  }

  // Vincular mensajes de imagen sueltos con mensajes de producto cercanos del mismo emisor
  const orphanImagesBeforeText = new Map<number, string[]>();
  const consumedImageMsgIndices = new Set<number>();

  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    const hasImages = msg.attachedImageKeys.length > 0;
    const textBody = msg.bodyLines.join('\n').trim();
    const parsedProductsHere = textBody
      ? parseWhatsAppCatalogText(textBody, defaultCurrency, existingProductNames, protectedMarginPercent)
      : [];

    if (hasImages && parsedProductsHere.length === 0 && (!textBody || textBody.length < 3)) {
      // Buscar el mensaje de texto de producto más cercano hacia adelante (preferido en WhatsApp) o inmediatamente atrás
      let pairedIdx = -1;
      for (let ahead = i + 1; ahead <= Math.min(messages.length - 1, i + 5); ahead++) {
        if (messages[ahead].sender !== msg.sender) continue;
        if (messages[ahead].attachedImageKeys.length > 0) continue;
        const aheadText = messages[ahead].bodyLines.join('\n').trim();
        if (aheadText && parseWhatsAppCatalogText(aheadText, defaultCurrency).length > 0) {
          pairedIdx = ahead;
          break;
        }
      }
      if (pairedIdx === -1 && i > 0 && messages[i - 1].sender === msg.sender && messages[i - 1].attachedImageKeys.length === 0) {
        const prevText = messages[i - 1].bodyLines.join('\n').trim();
        if (prevText && parseWhatsAppCatalogText(prevText, defaultCurrency).length > 0) {
          pairedIdx = i - 1;
        }
      }
      if (pairedIdx !== -1) {
        const existing = orphanImagesBeforeText.get(pairedIdx) || [];
        orphanImagesBeforeText.set(pairedIdx, [...existing, ...msg.attachedImageKeys]);
        consumedImageMsgIndices.add(i);
      }
    }
  }

  // Cache de URLs subidas para no subir dos veces la misma imagen
  const uploadedUrlCache = new Map<string, string>();
  const resolveImageKey = async (key: string): Promise<string> => {
    if (!key) return '';
    if (uploadedUrlCache.has(key)) return uploadedUrlCache.get(key)!;
    const found = imageEntries.get(key);
    if (!found) return '';
    const url = await compressAndUploadZipImage(found.entry, found.originalName);
    uploadedUrlCache.set(key, url);
    return url;
  };

  const drafts: ImportedProductDraft[] = [];
  let attachedCount = 0;

  for (let i = 0; i < messages.length; i++) {
    if (consumedImageMsgIndices.has(i)) continue;
    const msg = messages[i];
    const combinedKeys = Array.from(
      new Set([...msg.attachedImageKeys, ...(orphanImagesBeforeText.get(i) || [])])
    );
    const textBody = msg.bodyLines.join('\n').trim();

    if (!textBody && combinedKeys.length === 0) continue;

    // Caso 1: Mensaje con múltiples líneas donde todas juntas describen UN solo producto con su foto
    let msgDrafts = textBody
      ? parseWhatsAppCatalogText(textBody, defaultCurrency, existingProductNames, protectedMarginPercent)
      : [];

    if (msgDrafts.length === 1 && msg.bodyLines.length > 1) {
      // Incorporar únicamente líneas descriptivas reales (sin repetir nombre, precio, comisión, costo ni stock)
      const draft = msgDrafts[0];
      const existingNameLow = draft.name.toLowerCase();
      const extraDescParts: string[] = [];
      for (const rawLine of msg.bodyLines) {
        const cleaned = normalizeWhatsAppLine(rawLine);
        if (!cleaned || isPureNoiseWhatsAppLine(cleaned)) continue;
        if (cleaned.toLowerCase() === existingNameLow) continue;
        const metaCheck = extractAllFieldsFromLine(cleaned, defaultCurrency);
        if (metaCheck?.isMetaOnly) {
          if (metaCheck.commission && !draft.affiliateCommissionRate) {
            draft.affiliateCommissionType = metaCheck.commission.type;
            draft.affiliateCommissionRate = metaCheck.commission.rate;
          }
          if (metaCheck.cost > 0 && draft.cost <= 0) draft.cost = metaCheck.cost;
          if (metaCheck.hasExplicitStock) draft.stock = metaCheck.stock;
          if (metaCheck.isShippingLine && metaCheck.shippingNote) {
            extraDescParts.push(metaCheck.shippingNote);
          } else if (metaCheck.inlineDescription) {
            extraDescParts.push(metaCheck.inlineDescription);
          }
          continue;
        }
        if (metaCheck?.priceOnly) continue;
        if (metaCheck && metaCheck.price > 0) continue;
        // Evitar duplicar la línea del título si es un subconjunto directo
        if (existingNameLow && cleaned.toLowerCase().includes(existingNameLow) && cleaned.length <= draft.name.length + 12) {
          continue;
        }
        extraDescParts.push(cleaned.replace(WHATSAPP_DESC_LABEL_REGEX, '').trim());
      }
      if (extraDescParts.length > 0 && !draft.description) {
        draft.description = extraDescParts.filter(Boolean).join(' · ').slice(0, 400);
      }
      // Re-evaluar categoría oficial con nombre (peso principal) y descripción completa ensamblada
      const reMatched = matchPlatformCategory(draft.name, draft.description);
      if (reMatched) {
        draft.category = reMatched.name;
        draft.masterCategoryId = reMatched.id;
      }
    }

    // Si había imagen y un texto descriptivo pero sin precio explícito, crear borrador editable con la imagen
    if (msgDrafts.length === 0 && combinedKeys.length > 0) {
      let fallbackCommission: { type: 'percentage' | 'fixed'; rate: number } | undefined;
      const cleanLines: string[] = [];
      for (const rawLine of msg.bodyLines) {
        const cleaned = normalizeWhatsAppLine(rawLine);
        if (!cleaned || isPureNoiseWhatsAppLine(cleaned) || isWhatsAppSystemNotice(cleaned)) continue;
        const commRes = extractCommissionFromText(cleaned, defaultCurrency);
        if (commRes.commission && !fallbackCommission) {
          fallbackCommission = commRes.commission;
        }
        if (commRes.onlyCommission) continue;
        const maybeName = cleanProductName(commRes.cleaned.replace(WHATSAPP_DESC_LABEL_REGEX, ''));
        if (maybeName && maybeName.length >= 2) {
          cleanLines.push(maybeName);
        }
      }
      const cleanTitle = cleanLines[0];
      if (cleanTitle || combinedKeys.length > 0) {
        const key0 = combinedKeys[0];
        const fallbackTitle =
          cleanTitle ||
          (imageEntries.get(key0)?.originalName || '')
            .replace(/\.[^.]+$/, '')
            .replace(/^(?:IMG|PHOTO)-\d{8}-WA\d+/i, '')
            .replace(/[_-]+/g, ' ')
            .trim() ||
          `Producto Foto #${drafts.length + 1}`;
        const fallbackDesc = cleanLines.slice(1).join(' · ').slice(0, 400);
        const matched = matchPlatformCategory(fallbackTitle, fallbackDesc);
        msgDrafts = [
          {
            tempId: makeTempId(drafts.length),
            selected: false,
            name: fallbackTitle.slice(0, 120),
            price: 0,
            cost: 0,
            currency: defaultCurrency,
            stock: 10,
            category: matched?.name || 'Víveres y Granos',
            masterCategoryId: matched?.id || 'plat-cat-viveres',
            description: fallbackDesc,
            sku: '',
            weightContent: '',
            image: '',
            affiliateCommissionType: fallbackCommission?.type,
            affiliateCommissionRate: fallbackCommission?.rate,
            sourceFormat: 'whatsapp_zip',
            warnings: [],
          },
        ];
      }
    }

    if (msgDrafts.length > 0 && combinedKeys.length > 0) {
      for (let dIdx = 0; dIdx < msgDrafts.length; dIdx++) {
        const keyToAttach =
          dIdx < combinedKeys.length ? combinedKeys[dIdx] : msgDrafts.length === 1 ? combinedKeys[0] : '';
        if (keyToAttach) {
          onProgress?.(`Optimizando imagen (${attachedCount + 1})...`);
          const resolvedUrl = await resolveImageKey(keyToAttach);
          if (resolvedUrl) {
            msgDrafts[dIdx].image = resolvedUrl;
            attachedCount++;
          }
        }
        msgDrafts[dIdx].sourceFormat = 'whatsapp_zip';
      }
    } else {
      msgDrafts.forEach((d) => {
        d.sourceFormat = 'whatsapp_zip';
      });
    }

    drafts.push(...msgDrafts);
  }

  return {
    drafts: revalidateDraftList(drafts, existingProductNames, protectedMarginPercent),
    detectedFormat: 'whatsapp_zip',
    rawChatTextForAi: rawChatText.slice(0, 18000),
    mediaStats: {
      zipImagesFound: imageEntries.size,
      zipImagesAttached: attachedCount,
      chatFileName: chosenChat?.name,
      messagesParsed: messages.length,
    },
  };
}

export async function parseWhatsAppZipFile(
  file: File,
  defaultCurrency: Currency = 'CUP',
  existingProductNames: string[] = [],
  protectedMarginPercent: number = 20,
  onProgress?: (status: string) => void
): Promise<CatalogParseResult> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (!isZipContainerBytes(bytes)) {
    throw new Error(
      'El archivo seleccionado no es un .zip válido o está dañado. Verifica la exportación de WhatsApp.'
    );
  }
  return parseWhatsAppZipBuffer(
    buffer,
    defaultCurrency,
    existingProductNames,
    protectedMarginPercent,
    onProgress
  );
}

/**
 * Parsea archivos .zip (WhatsApp + multimedia), .xlsx, .xls, .ods, .csv, .tsv, .json o .txt exportados de WhatsApp.
 */
export async function parseCatalogFile(
  file: File,
  defaultCurrency: Currency = 'CUP',
  existingProductNames: string[] = [],
  protectedMarginPercent: number = 20,
  onProgress?: (status: string) => void
): Promise<CatalogParseResult> {
  const fileName = (file.name || '').toLowerCase();
  const mimeType = (file.type || '').toLowerCase();
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (bytes.length === 0) {
    throw new Error('El archivo seleccionado está vacío.');
  }

  // Rechazar formatos binarios no tabulares con mensajes claros
  if (isPdfBytes(bytes)) {
    throw new Error(
      'Los archivos PDF no pueden importarse directamente como lista de productos. Exporta tu catálogo a Excel (.xlsx), CSV o desde WhatsApp (.zip / .txt).'
    );
  }
  if (isImageBytes(bytes)) {
    throw new Error(
      'Seleccionaste una imagen suelta. Para importar productos con fotos automáticamente, inclúyelas en un archivo .zip exportado desde WhatsApp.'
    );
  }
  if (isUnsupportedArchiveBytes(bytes)) {
    throw new Error(
      'Este formato comprimido (RAR/7Z/GZIP) no es compatible. Usa un archivo .zip estándar (como el que exporta WhatsApp) o Excel/CSV.'
    );
  }

  const isZip = isZipContainerBytes(bytes);
  const isOle2 = isOle2OfficeBytes(bytes);

  // Inspeccionar contenedores ZIP (incluyendo archivos sin extensión descargados de Android/Drive)
  if (isZip) {
    let zipEntries: string[] = [];
    try {
      const peekZip = await JSZip.loadAsync(buffer);
      peekZip.forEach((relPath, entry) => {
        if (!entry.dir && !relPath.startsWith('__MACOSX/')) {
          zipEntries.push(relPath.toLowerCase());
        }
      });
    } catch {
      throw new Error('El archivo comprimido parece estar dañado o incompleto.');
    }

    const isExcelOpenXml = zipEntries.some(
      (p) => p === 'xl/workbook.xml' || p.startsWith('xl/worksheets/')
    );
    const isOdsSpreadsheet =
      zipEntries.includes('content.xml') &&
      (fileName.endsWith('.ods') || mimeType.includes('opendocument.spreadsheet') || zipEntries.includes('mimetype'));
    const hasWordXml = zipEntries.some((p) => p === 'word/document.xml');
    const hasWhatsAppAssets = zipEntries.some(
      (p) => p.endsWith('.txt') || /\.(jpg|jpeg|png|webp|gif)$/i.test(p)
    );

    if (hasWordXml && !isExcelOpenXml) {
      throw new Error(
        'Los documentos de Word (.docx) no pueden importarse directamente. Copia el texto en "Pegar Chat o Lista" o guárdalo como Excel (.xlsx) / CSV.'
      );
    }

    // Si es un ZIP con chat .txt o fotos (aunque no tenga extensión .zip), procesarlo como WhatsApp ZIP
    if (!isExcelOpenXml && !isOdsSpreadsheet && (fileName.endsWith('.zip') || hasWhatsAppAssets)) {
      return parseWhatsAppZipBuffer(
        buffer,
        defaultCurrency,
        existingProductNames,
        protectedMarginPercent,
        onProgress
      );
    }

    if (!isExcelOpenXml && !isOdsSpreadsheet) {
      throw new Error(
        'El archivo .zip no contiene un chat de WhatsApp (.txt), fotos ni una hoja Excel (.xlsx/.ods) válida.'
      );
    }
  } else if (fileName.endsWith('.zip')) {
    throw new Error(
      'El archivo tiene extensión .zip pero no es un archivo ZIP válido o está dañado.'
    );
  }

  // Archivos de texto de WhatsApp (.txt)
  if (fileName.endsWith('.txt') || (!fileName.includes('.') && mimeType === 'text/plain')) {
    const text = decodeTextBufferSafely(buffer);
    const drafts = parseWhatsAppCatalogText(text, defaultCurrency, existingProductNames, protectedMarginPercent);
    return {
      drafts,
      detectedFormat: 'whatsapp',
      rawChatTextForAi: text.slice(0, 18000),
    };
  }

  // Archivos JSON
  if (fileName.endsWith('.json') || mimeType === 'application/json') {
    const text = decodeTextBufferSafely(buffer);
    const parsed = JSON.parse(text);
    const rows = extractBestArrayFromJson(parsed);
    if (rows.length === 0) {
      return { drafts: [], detectedFormat: 'json' };
    }
    const colSet = new Set<string>();
    rows.forEach((r) => Object.keys(r).forEach((k) => colSet.add(k)));
    const columns = Array.from(colSet);
    const columnMapping = suggestColumnMapping(columns, rows);
    const drafts = remapTabularRowsToDrafts(
      rows,
      columnMapping,
      'json',
      defaultCurrency,
      existingProductNames,
      protectedMarginPercent
    );
    return {
      drafts,
      detectedFormat: 'json',
      detectedColumns: columns,
      columnMapping,
      rawRows: rows,
    };
  }

  const isCsvLike = fileName.endsWith('.csv') || fileName.endsWith('.tsv') || mimeType.includes('csv');
  const format: ImportSourceFormat = isCsvLike ? 'csv' : 'excel';

  // Si NO es ZIP/XLSX/ODS ni OLE2/XLS, verificar primero que sea texto legible y NO basura binaria
  let safeDecodedText: string | null = null;
  if (!isZip && !isOle2) {
    safeDecodedText = decodeTextBufferSafely(buffer);
  }

  const sheets: TabularSheetData[] = [];

  try {
    const workbook = safeDecodedText !== null
      ? XLSX.read(safeDecodedText, { type: 'string', cellDates: true })
      : XLSX.read(buffer, { type: 'array', codepage: 65001, cellDates: true });
    for (const sName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sName];
      if (!sheet) continue;
      const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', blankrows: false });
      const parsedSheet = parseGridToTabularSheet(sName, grid);
      if (parsedSheet) {
        sheets.push(parsedSheet);
      }
    }
  } catch (xlsxErr) {
    console.warn('SheetJS error, intentando fallback de texto/HTML:', xlsxErr);
  }

  // Fallback para archivos .xls exportados como HTML o CSV con separadores especiales (solo si es texto válido)
  if (sheets.length === 0) {
    if (isOle2) {
      throw new Error(
        'No se pudo leer este archivo antiguo de Office (.xls). Ábrelo en Excel o Google Sheets y guárdalo como .xlsx o .csv.'
      );
    }
    if (isZip) {
      throw new Error(
        'No se encontraron hojas de productos válidas en este archivo Excel/ODS. Verifica que no esté vacío ni protegido con contraseña.'
      );
    }
    const text = safeDecodedText ?? decodeTextBufferSafely(buffer);
    const htmlSheet = parseHtmlTableFallback(text);
    if (htmlSheet) {
      sheets.push(htmlSheet);
    } else if (isCsvLike || text.includes(';') || text.includes('\t') || text.includes(',')) {
      const lines = text.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim().length > 0);
      if (lines.length > 0) {
        const firstLine = lines[0];
        const delimiter = [';', '\t', '|', ','].sort(
          (a, b) => (firstLine.split(b).length - 1) - (firstLine.split(a).length - 1)
        )[0];
        const grid = lines.map((l) => l.split(delimiter).map((c) => c.replace(/^"|"$/g, '').trim()));
        const fallbackSheet = parseGridToTabularSheet('Datos', grid);
        if (fallbackSheet) sheets.push(fallbackSheet);
      }
    }
  }

  if (sheets.length === 0) {
    return { drafts: [], detectedFormat: format };
  }

  // Elegir automáticamente la hoja que produzca más productos válidos
  let bestSheet = sheets[0];
  let bestDrafts = remapTabularRowsToDrafts(
    bestSheet.rows,
    bestSheet.suggestedMapping,
    format,
    defaultCurrency,
    existingProductNames,
    protectedMarginPercent
  );

  for (let i = 1; i < sheets.length; i++) {
    const candidate = sheets[i];
    const candidateDrafts = remapTabularRowsToDrafts(
      candidate.rows,
      candidate.suggestedMapping,
      format,
      defaultCurrency,
      existingProductNames,
      protectedMarginPercent
    );
    const candidateValidCount = candidateDrafts.filter((d) => d.name && d.price > 0).length;
    const bestValidCount = bestDrafts.filter((d) => d.name && d.price > 0).length;
    if (candidateValidCount > bestValidCount || (candidateValidCount === bestValidCount && candidateDrafts.length > bestDrafts.length)) {
      bestSheet = candidate;
      bestDrafts = candidateDrafts;
    }
  }

  if (hasExcessiveCorruptDraftNames(bestDrafts)) {
    throw new Error(
      'No se pudo interpretar el contenido de este archivo porque contiene texto corrupto o un formato binario no compatible. Usa Excel (.xlsx), CSV UTF-8, JSON o un .zip válido de WhatsApp.'
    );
  }

  return {
    drafts: bestDrafts,
    detectedFormat: format,
    detectedColumns: bestSheet.columns,
    columnMapping: bestSheet.suggestedMapping,
    rawRows: bestSheet.rows,
    sheets,
    activeSheetName: bestSheet.sheetName,
  };
}

export function downloadExcelCatalogTemplate() {
  const sampleRows = [
    {
      Nombre: 'Aceite de Girasol Puro 1L',
      Precio: 950,
      Costo: 760,
      Moneda: 'CUP',
      Stock: 40,
      Categoria: 'Aceites y Mantecas',
      Peso: '1L',
      SKU: 'ACE-1L-001',
      Descripcion: 'Botella sellada de 1 litro lista para cocinar.',
    },
    {
      Nombre: 'Pollo Cuarto de Muslo (Caja 10 lb)',
      Precio: 3400,
      Costo: 2800,
      Moneda: 'CUP',
      Stock: 25,
      Categoria: 'Cárnicos y Embutidos',
      Peso: '10 lb',
      SKU: 'POL-10LB-002',
      Descripcion: 'Caja congelada importada de primera calidad.',
    },
    {
      Nombre: 'Jabón de Baño Aromático Pack x4',
      Precio: 4.5,
      Costo: 3.4,
      Moneda: 'USD',
      Stock: 60,
      Categoria: 'Aseo Personal y Belleza',
      Peso: '4x125g',
      SKU: 'JAB-4PK-003',
      Descripcion: 'Paquete familiar de 4 unidades.',
    },
  ];
  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Productos PaTi');
  XLSX.writeFile(workbook, 'Plantilla_Catalogo_PaTi.xlsx');
}

export function downloadCsvCatalogTemplate() {
  const headers = ['Nombre', 'Precio', 'Costo', 'Moneda', 'Stock', 'Categoria', 'Peso', 'SKU', 'Descripcion'];
  const rows = [
    ['Aceite de Girasol Puro 1L', '950', '760', 'CUP', '40', 'Aceites y Mantecas', '1L', 'ACE-1L-001', 'Botella sellada de 1 litro'],
    ['Pollo Cuarto de Muslo (Caja 10 lb)', '3400', '2800', 'CUP', '25', 'Cárnicos y Embutidos', '10 lb', 'POL-10LB-002', 'Caja congelada importada'],
  ];
  const csv = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.map((c) => `"${c}"`).join(','))].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Plantilla_Catalogo_PaTi.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Transforma y descarga los productos analizados (por ejemplo desde un .zip o .txt de WhatsApp)
 * en una hoja Excel (.xlsx) limpia y estructurada lista para editar o respaldar.
 */
export function exportDraftsToExcel(drafts: ImportedProductDraft[], fileBaseName = 'Catalogo_Transformado_PaTi') {
  const rows = drafts.map((d) => ({
    Nombre: d.name,
    Precio: d.price,
    Costo: d.cost,
    Moneda: d.currency,
    Stock: d.stock,
    Comision: d.affiliateCommissionRate
      ? d.affiliateCommissionType === 'percentage'
        ? `${d.affiliateCommissionRate}%`
        : d.affiliateCommissionRate
      : '',
    Categoria: d.category,
    Peso: d.weightContent || '',
    SKU: d.sku || '',
    Descripcion: d.description || '',
    Imagen: d.image || '',
  }));
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Catalogo PaTi');
  const safeBase = fileBaseName.replace(/[^a-zA-Z0-9_-]+/g, '_');
  XLSX.writeFile(workbook, `${safeBase}.xlsx`);
}

/**
 * Transforma y descarga los productos analizados en un archivo CSV UTF-8 compatible con Excel.
 */
export function exportDraftsToCsv(drafts: ImportedProductDraft[], fileBaseName = 'Catalogo_Transformado_PaTi') {
  const headers = ['Nombre', 'Precio', 'Costo', 'Moneda', 'Stock', 'Comision', 'Categoria', 'Peso', 'SKU', 'Descripcion', 'Imagen'];
  const escapeCell = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const rows = drafts.map((d) =>
    [
      d.name,
      d.price,
      d.cost,
      d.currency,
      d.stock,
      d.affiliateCommissionRate
        ? d.affiliateCommissionType === 'percentage'
          ? `${d.affiliateCommissionRate}%`
          : d.affiliateCommissionRate
        : '',
      d.category,
      d.weightContent || '',
      d.sku || '',
      d.description || '',
      d.image || '',
    ].map(escapeCell).join(',')
  );
  const csv = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fileBaseName.replace(/[^a-zA-Z0-9_-]+/g, '_')}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

