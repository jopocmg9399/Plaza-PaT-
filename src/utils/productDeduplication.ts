import { Product, Store } from '../types';

/**
 * Obtiene la clave canónica de una tienda para unificar identificadores y slugs
 * (ej. 'trial-store-01' y 'bodega-el-guajiro' representan la misma tienda física).
 */
export function getCanonicalStoreKey(storeId?: string | null, knownStores?: Store[]): string {
  if (!storeId) return 'generic';
  const clean = String(storeId).toLowerCase().trim();

  // Alias conocidos de tiendas demo / trial
  if (
    clean === 'trial-store-01' ||
    clean === 'bodega-el-guajiro' ||
    clean === 'trial_store_01' ||
    clean === 'tienda-prueba-bodega-vedado' ||
    clean === 'bodega-criolla-vedado-prueba'
  ) {
    return 'tienda-prueba-bodega-vedado';
  }
  if (clean === 'tienda-demo-pati' || clean === 'supermercado-central') {
    return 'tienda-demo-pati';
  }

  // Si se provee la lista de tiendas o existe en localStorage, resolver slug -> id
  if (knownStores && knownStores.length > 0) {
    const match = knownStores.find(s => 
      s.id.toLowerCase() === clean || 
      (s.slug && s.slug.toLowerCase() === clean)
    );
    if (match && match.id) {
      return match.id.toLowerCase().trim();
    }
  }

  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('pati_all_stores');
      if (raw) {
        const cachedStores = JSON.parse(raw);
        if (Array.isArray(cachedStores)) {
          const match = cachedStores.find((s: any) => 
            s?.id?.toLowerCase?.() === clean || 
            s?.slug?.toLowerCase?.() === clean
          );
          if (match && match.id) {
            return match.id.toLowerCase().trim();
          }
        }
      }
    } catch {}
  }

  return clean;
}

/**
 * Normaliza el nombre de un producto para identificar duplicados semánticos
 * (elimina tildes, signos, mayúsculas, espacios redundantes y unifica unidades de medida).
 */
export function normalizeProductName(name?: string | null): string {
  if (!name || typeof name !== 'string') return '';
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Quita tildes
    .replace(/[^\w\sñÑ]/gi, ' ') // Quita caracteres especiales
    // Estandariza unidades de medida: '1 kg' -> '1kg', '500 g' -> '500g', '1 lb' -> '1lb'
    .replace(/(\d+)\s*(kg|kilos|kilo|g|gr|gramos|gramo|lb|lbs|libras|libra|l|lt|lts|litros|litro|ml|oz|u|unidades|unidad|pk|paquetes|paquete)\b/gi, '$1$2')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Evalúa la completitud y calidad de un producto para seleccionar
 * el mejor candidato cuando existen duplicados.
 */
function scoreProductQuality(p: Product): number {
  let score = 0;
  if (!p) return 0;
  if (p.image && !p.image.includes('placeholder')) score += 50;
  if (p.imageUrl && !p.imageUrl.includes('placeholder')) score += 50;
  if (p.packagingOptions && p.packagingOptions.length > 0) score += p.packagingOptions.length * 20;
  if (p.wholesaleTiers && p.wholesaleTiers.length > 0) score += p.wholesaleTiers.length * 20;
  if (typeof p.stock === 'number' && p.stock > 0) score += 30;
  if (p.description && p.description.length > 20) score += 15;
  if (p.category) score += 10;
  
  const created = (p.createdAt as any)?.toMillis?.() || (p.createdAt ? new Date(p.createdAt as any).getTime() : 0);
  const updated = (p.updatedAt as any)?.toMillis?.() || (p.updatedAt ? new Date(p.updatedAt as any).getTime() : 0);
  score += Math.min(20, Math.floor((Math.max(created, updated) || 0) / 100000000000));

  return score;
}

/**
 * Desduplica una lista de productos de manera estricta y segura.
 * Garantiza:
 * 1. Cero duplicados por ID único de producto.
 * 2. Cero duplicados por nombre normalizado dentro de la misma tienda (storeId / slug unificados).
 * 3. En caso de colisión, conserva el registro más completo (con foto, empaques, stock, etc.).
 */
export function deduplicateProducts(products: Product[], knownStores?: Store[]): Product[] {
  if (!Array.isArray(products) || products.length === 0) return [];

  // Paso 1: Desduplicar por ID único
  const byIdMap = new Map<string, Product>();
  for (const prod of products) {
    if (!prod || !prod.id) continue;
    const existing = byIdMap.get(prod.id);
    if (!existing) {
      byIdMap.set(prod.id, prod);
    } else {
      if (scoreProductQuality(prod) > scoreProductQuality(existing)) {
        byIdMap.set(prod.id, prod);
      }
    }
  }

  // Paso 2: Desduplicar por (canonicalStoreKey + normalizedName)
  const byStoreAndName = new Map<string, Product>();
  for (const prod of byIdMap.values()) {
    const storeKey = getCanonicalStoreKey(prod.storeId, knownStores);
    const nameKey = normalizeProductName(prod.name);
    
    // Si no tiene nombre válido, mantenerlo por su id
    if (!nameKey) {
      byStoreAndName.set(`id_${prod.id}`, prod);
      continue;
    }

    const compoundKey = `${storeKey}___${nameKey}`;
    const existing = byStoreAndName.get(compoundKey);
    if (!existing) {
      // Normalizar storeId canónico si estaba asignado a un alias
      const normalizedProd = prod.storeId !== storeKey ? { ...prod, storeId: storeKey } : prod;
      byStoreAndName.set(compoundKey, normalizedProd);
    } else {
      // Si existe un producto duplicado en la misma tienda con el mismo nombre,
      // conservar el de mejor calidad o el más reciente
      if (scoreProductQuality(prod) > scoreProductQuality(existing)) {
        const normalizedProd = prod.storeId !== storeKey ? { ...prod, storeId: storeKey } : prod;
        byStoreAndName.set(compoundKey, normalizedProd);
      }
    }
  }

  return Array.from(byStoreAndName.values());
}

/**
 * Desduplica productos para listados globales de búsqueda (ej. vitrina en Marketplace).
 * Si un mismo producto aparece en la misma tienda con diferentes IDs, se descarta el duplicado.
 */
export function deduplicateSearchResults(products: Product[], knownStores?: Store[]): Product[] {
  return deduplicateProducts(products, knownStores);
}

function scoreStoreCompleteness(s: Store): number {
  let score = 0;
  if (!s) return 0;
  if (s.id === 'tienda-prueba-bodega-vedado' || s.id === 'tienda-demo-pati') score += 100;
  if (s.logo || s.settings?.logo) score += 20;
  if (s.banner || s.settings?.banner) score += 20;
  if (s.storeImage || s.settings?.storeImage) score += 15;
  if (s.location?.municipality) score += 15;
  if (s.location?.province) score += 10;
  if (s.location?.address) score += 10;
  if (s.settings?.whatsappNumber) score += 10;
  if (s.isVerified) score += 10;
  if (s.featured) score += 5;
  const updated = (s.statusUpdatedAt as number) || (s.createdAt as number) || 0;
  score += Math.min(20, Math.floor(updated / 100000000000));
  return score;
}

/**
 * Desduplica una lista de tiendas usando clave canónica (ID + alias + slug),
 * evitando tarjetas duplicadas o conteos inflados por caché local.
 */
export function deduplicateStores(stores: Store[]): Store[] {
  if (!Array.isArray(stores) || stores.length === 0) return [];
  const byCanonicalKey = new Map<string, Store>();

  for (const store of stores) {
    if (!store || !store.id) continue;
    const slugClean = store.slug ? String(store.slug).toLowerCase().trim() : '';
    const canonicalFromId = getCanonicalStoreKey(store.id, stores);
    const canonicalFromSlug = slugClean ? getCanonicalStoreKey(slugClean, stores) : canonicalFromId;
    const key =
      canonicalFromId !== store.id.toLowerCase().trim()
        ? canonicalFromId
        : canonicalFromSlug !== slugClean && canonicalFromSlug !== 'generic'
        ? canonicalFromSlug
        : slugClean || canonicalFromId;

    const existing = byCanonicalKey.get(key);
    if (!existing) {
      byCanonicalKey.set(key, store);
    } else if (scoreStoreCompleteness(store) >= scoreStoreCompleteness(existing)) {
      byCanonicalKey.set(key, {
        ...existing,
        ...store,
        settings: { ...(existing.settings || {}), ...(store.settings || {}) },
        logo: store.logo || store.settings?.logo || existing.logo || existing.settings?.logo || '',
        banner: store.banner || store.settings?.banner || existing.banner || existing.settings?.banner || '',
        storeImage: store.storeImage || store.settings?.storeImage || existing.storeImage || existing.settings?.storeImage || '',
      });
    }
  }

  return Array.from(byCanonicalKey.values());
}

