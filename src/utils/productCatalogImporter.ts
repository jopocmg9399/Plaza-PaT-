import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { Currency } from '../types';
import { matchPlatformCategory } from '../data/platformCategories';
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

  let numStr = str.replace(/[^\d.,]/g, '');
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

    const matchedCat = matchPlatformCategory(`${cleanName} ${d.category || ''} ${d.description || ''}`);
    const resolvedCategory = d.category?.trim() || matchedCat?.name || 'Víveres y Granos';
    const resolvedMasterId = d.masterCategoryId || matchedCat?.id || 'plat-cat-viveres';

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

  const matched = matchPlatformCategory(`${name} ${rawCategory} ${rawDesc}`);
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
  /^(?:precio(?:\s+de\s+venta|\s+p[úu]blico|\s+unitario)?|pvp|valor|monto|importe|price|oferta|promo(?:ci[oó]n)?)$/i;

/**
 * Limpia exportaciones típicas de chats de WhatsApp y parsea listas de productos pegadas
 * (soporta formatos de línea única y bloques multilínea: Título / Descripción / Precio / Stock / Costo).
 */
export function parseWhatsAppCatalogText(
  rawText: string,
  defaultCurrency: Currency = 'CUP',
  existingProductNames: string[] = [],
  protectedMarginPercent: number = 20
): ImportedProductDraft[] {
  const lines = stripBidiMarks(String(rawText || ''))
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => {
      let cleaned = line.trim();
      cleaned = cleaned
        .replace(
          /^\[?\d{1,4}[\/.-]\d{1,2}[\/.-]\d{1,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?\s*m\.?)?\]?\s*(?:-\s*)?(?:[^:]{1,60}:\s*)?/i,
          ''
        )
        .replace(/<adjunto:\s*[^>]+>/gi, '')
        .replace(/<attached:\s*[^>]+>/gi, '')
        .replace(/\b[^\s]+\.(?:jpg|jpeg|png|webp|gif)\s*\((?:archivo adjunto|file attached)\)/gi, '')
        .replace(/^(?:[\p{Extended_Pictographic}\uFE0F\u200D]|[*_~`•✅☑️🔹🔸📦🛒➡️👉▶️\-])+\s*/gu, '')
        .replace(/[*_~`]/g, '')
        .trim();
      return cleaned;
    })
    .filter((line) => {
      if (!line || line.length < 2) return false;
      if (/^<?multimedia omitido>?$/i.test(line) || /^<?media omitted>?$/i.test(line)) return false;
      if (/^https?:\/\//i.test(line)) return false;
      if (
        /^(ver art[ií]culo en whatsapp|view item in whatsapp|art[ií]culo del cat[aá]logo|mensaje reenviado|forwarded)$/i.test(
          line
        )
      ) {
        return false;
      }
      if (/^(hola|buenos d[ií]as|buenas tardes|buenas noches|whatsapp|tel[eé]fono|contacto|domicilio|env[ií]o|entrega|disponible|lista de precios|cat[aá]logo)[:!\s]*$/i.test(line)) {
        return false;
      }
      if (/^\+?\d[\d\s\-()]{6,}$/.test(line) && !/(cup|mlc|usd|\$)/i.test(line)) {
        return false;
      }
      return true;
    });

  const drafts: ImportedProductDraft[] = [];
  let pendingTextLines: string[] = [];

  const extractItemFromLine = (
    text: string
  ): {
    name: string;
    price: number;
    cost: number;
    stock: number;
    hasExplicitStock: boolean;
    currency: Currency;
    weight: string;
    priceOnly: boolean;
  } | null => {
    let working = text;

    let stock = 10;
    let hasExplicitStock = false;
    const stockMatch = working.match(
      /(?:\b(?:stock|disp(?:onible|onibles)?|cant(?:idad)?|exist(?:encia|encias)?)\b\s*[:=]?\s*(\d+))|(?:(\d+)\s*(?:disp(?:onibles?)?|en stock)\b)/i
    );
    if (stockMatch) {
      stock = Math.max(0, parseInt(stockMatch[1] || stockMatch[2] || '10', 10));
      hasExplicitStock = true;
      working = working.replace(stockMatch[0], ' ').trim();
    }

    let cost = 0;
    const costMatch = working.match(/\b(?:costo|compra)\b\s*[:=]?\s*\$?\s*([\d.,]+)/i);
    if (costMatch) {
      cost = parseFlexibleNumberAndCurrency(costMatch[1], defaultCurrency).value;
      working = working.replace(costMatch[0], ' ').trim();
    }

    const explicitPriceRegex = /(?:^|[\s\-:–—(|])(?:\$\s*([\d.,]+)(?:\s*(CUP|MLC|USD|MN))?|([\d.,]+)\s*(CUP|MLC|USD|MN)\b)/gi;
    const matches = [...working.matchAll(explicitPriceRegex)];
    let matchedToken = '';
    let price = 0;
    let currency: Currency = defaultCurrency;

    if (matches.length > 0) {
      const last = matches[matches.length - 1];
      matchedToken = last[0];
      const numRaw = last[1] || last[3] || '0';
      const curRaw = last[2] || last[4];
      const parsed = parseFlexibleNumberAndCurrency(numRaw, defaultCurrency);
      price = parsed.value;
      currency = curRaw ? normalizeCurrency(curRaw, defaultCurrency) : defaultCurrency;
    } else {
      const trailingMatch = working.match(/(?:[\-:–—=]|\s{1,})([\d.,]+)\s*$/);
      if (trailingMatch) {
        const candidateNum = trailingMatch[1];
        const parsed = parseFlexibleNumberAndCurrency(candidateNum, defaultCurrency);
        if (parsed.value > 0) {
          matchedToken = trailingMatch[0];
          price = parsed.value;
        }
      }
    }

    if (price <= 0 && !matchedToken) {
      return null;
    }

    let cleanName = matchedToken
      ? working.slice(0, working.lastIndexOf(matchedToken)) +
        working.slice(working.lastIndexOf(matchedToken) + matchedToken.length)
      : working;
    cleanName = cleanName
      .replace(/^[\-:–—•|,.\s]+|[\-:–—•|,.\s]+$/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    const priceOnly = !cleanName || WHATSAPP_LABEL_ONLY_REGEX.test(cleanName);
    if (priceOnly) {
      cleanName = '';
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
      priceOnly,
    };
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Líneas auxiliares que actualizan el último producto recién creado (ej. "Stock: 25" o "Costo: 1800")
    if (drafts.length > 0 && pendingTextLines.length === 0) {
      const stockOnlyMatch = line.match(
        /^(?:stock|disp(?:onible|onibles)?|cant(?:idad)?|exist(?:encia|encias)?)\s*[:=]?\s*(\d+)\s*(?:u|unid(?:ades)?|cajas?)?$/i
      );
      if (stockOnlyMatch) {
        drafts[drafts.length - 1].stock = Math.max(0, parseInt(stockOnlyMatch[1], 10));
        continue;
      }
      const costOnlyMatch = line.match(/^(?:costo|compra)\s*[:=]?\s*\$?\s*([\d.,]+)(?:\s*(?:CUP|MLC|USD|MN))?$/i);
      if (costOnlyMatch) {
        const parsedCost = parseFlexibleNumberAndCurrency(costOnlyMatch[1], defaultCurrency).value;
        if (parsedCost > 0) drafts[drafts.length - 1].cost = parsedCost;
        continue;
      }
    }

    let parsed = extractItemFromLine(line);
    let extraDescription = '';

    // Si la línea solo tiene precio ("Precio: $3,400 CUP" o "$950 CUP"), tomar título y detalles de las líneas previas pendientes
    if (parsed && parsed.priceOnly && pendingTextLines.length > 0) {
      const titleLine = pendingTextLines[0];
      extraDescription = pendingTextLines.slice(1).join(' · ').slice(0, 400);
      const weightMatch = titleLine.match(/\b(\d+(?:[.,]\d+)?\s*(?:kg|g|gr|lb|lbs|l|lt|ml|oz|u|unid(?:ades)?))\b/i);
      parsed = {
        ...parsed,
        name: titleLine,
        weight: weightMatch ? weightMatch[1] : '',
        priceOnly: false,
      };
      pendingTextLines = [];
    } else if (!parsed && pendingTextLines.length > 0) {
      // Intentar combinar con la última línea de texto pendiente si esta línea es solo un número suelto (ej. "950")
      const onlyNum = line.match(/^\$?\s*([\d.,]+)\s*(CUP|MLC|USD|MN)?$/i);
      if (onlyNum) {
        const titleLine = pendingTextLines[0];
        const combined = `${titleLine} - ${line}`;
        const combinedParsed = extractItemFromLine(combined);
        if (combinedParsed && combinedParsed.name) {
          parsed = combinedParsed;
          extraDescription = pendingTextLines.slice(1).join(' · ').slice(0, 400);
          pendingTextLines = [];
        }
      }
    }

    if (parsed && parsed.name && parsed.name.length >= 2) {
      pendingTextLines = [];
      const matched = matchPlatformCategory(`${parsed.name} ${extraDescription}`);
      drafts.push({
        tempId: makeTempId(drafts.length),
        selected: parsed.price > 0,
        name: parsed.name,
        price: parsed.price,
        cost: parsed.cost,
        currency: parsed.currency,
        stock: parsed.stock,
        category: matched?.name || 'Víveres y Granos',
        masterCategoryId: matched?.id || 'plat-cat-viveres',
        description: extraDescription,
        sku: '',
        weightContent: parsed.weight,
        image: '',
        sourceFormat: 'whatsapp',
        warnings: [],
      });
    } else if (!/^\d+$/.test(line) && line.length >= 3 && line.length <= 120) {
      pendingTextLines.push(line);
      if (pendingTextLines.length > 3) {
        pendingTextLines = pendingTextLines.slice(-3);
      }
    } else {
      pendingTextLines = [];
    }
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
      const firstLine = msg.bodyLines[0]
        .replace(/^(?:[\p{Extended_Pictographic}\uFE0F\u200D]|[*_~`•✅☑️🔹🔸📦🛒➡️👉▶️\-])+\s*/gu, '')
        .replace(/[*_~`]/g, '')
        .trim();
      if (firstLine && firstLine.length >= 3 && !/^\$?\s*\d/.test(firstLine) && !msgDrafts[0].description) {
        const extraLines = msg.bodyLines
          .slice(1)
          .map((l) => l.replace(/[*_~`]/g, '').trim())
          .filter(Boolean)
          .join(' · ');
        if (extraLines && extraLines !== msgDrafts[0].name) {
          msgDrafts[0].description = extraLines.slice(0, 400);
        }
      }
    }

    // Si había imagen y un texto descriptivo pero sin precio explícito, crear borrador editable con la imagen
    if (msgDrafts.length === 0 && combinedKeys.length > 0) {
      const cleanTitle = msg.bodyLines
        .map((l) => l.replace(/[*_~`]/g, '').trim())
        .filter((l) => l.length >= 2 && !isWhatsAppSystemNotice(l))[0];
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
        const matched = matchPlatformCategory(fallbackTitle);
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
            description: msg.bodyLines.slice(1).join(' · ').slice(0, 400),
            sku: '',
            weightContent: '',
            image: '',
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
  const headers = ['Nombre', 'Precio', 'Costo', 'Moneda', 'Stock', 'Categoria', 'Peso', 'SKU', 'Descripcion', 'Imagen'];
  const escapeCell = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const rows = drafts.map((d) =>
    [
      d.name,
      d.price,
      d.cost,
      d.currency,
      d.stock,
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

