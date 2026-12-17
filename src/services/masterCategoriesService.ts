import { db } from '../firebase';
import { 
  collection, 
  doc, 
  getDocs, 
  setDoc, 
  writeBatch, 
  onSnapshot, 
  query, 
  orderBy, 
  serverTimestamp 
} from 'firebase/firestore';
import { MasterCategory } from '../types';
import { PLATFORM_CATEGORIES } from '../data/platformCategories';

export const MASTER_CATEGORIES_COLLECTION = 'master_categories';
export const MASTER_CATEGORIES_CACHE_KEY = 'pati_master_categories_cache';

/**
 * Canonical platform master categories seeded with complete metadata,
 * standardized codes, descriptions, and keywords for uniform cross-store categorization.
 */
export const DEFAULT_MASTER_CATEGORIES: MasterCategory[] = PLATFORM_CATEGORIES.map((pc, index) => ({
  id: pc.id,
  code: pc.id.replace('plat-cat-', ''),
  name: pc.name,
  description: pc.description,
  icon: pc.iconName,
  color: pc.color,
  suggestedKeywords: pc.suggestedKeywords,
  sortOrder: index + 1,
  isActive: true,
  createdAt: 1710000000000,
  updatedAt: 1710000000000,
}));

/**
 * Retrieve master categories from localStorage cache for 0ms initial render
 */
export function getCachedMasterCategories(): MasterCategory[] {
  try {
    const raw = localStorage.getItem(MASTER_CATEGORIES_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn('Error reading master categories from localStorage:', e);
  }
  return DEFAULT_MASTER_CATEGORIES;
}

/**
 * Save master categories to localStorage cache
 */
export function setCachedMasterCategories(categories: MasterCategory[]): void {
  try {
    localStorage.setItem(MASTER_CATEGORIES_CACHE_KEY, JSON.stringify(categories));
    window.dispatchEvent(new CustomEvent('pati_master_categories_updated', { detail: { categories } }));
  } catch (e) {
    console.warn('Error saving master categories to localStorage:', e);
  }
}

/**
 * Ensures that the master categories collection in Firestore is initialized.
 * If Firestore doesn't have documents yet, writes the default canonical categories.
 */
export async function seedMasterCategoriesIfEmpty(forceSeed = false): Promise<MasterCategory[]> {
  try {
    const colRef = collection(db, MASTER_CATEGORIES_COLLECTION);
    const snap = await getDocs(colRef);

    if (snap.empty || forceSeed) {
      const batch = writeBatch(db);
      const now = Date.now();

      DEFAULT_MASTER_CATEGORIES.forEach((cat) => {
        const docRef = doc(db, MASTER_CATEGORIES_COLLECTION, cat.id);
        batch.set(docRef, {
          ...cat,
          createdAt: now,
          updatedAt: now,
        }, { merge: true });
      });

      await batch.commit();
      setCachedMasterCategories(DEFAULT_MASTER_CATEGORIES);
      return DEFAULT_MASTER_CATEGORIES;
    }

    // Map existing Firestore categories
    const categories: MasterCategory[] = snap.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        code: data.code || docSnap.id,
        name: data.name || '',
        description: data.description || '',
        icon: data.icon || 'Package',
        color: data.color || '#4f46e5',
        suggestedKeywords: Array.isArray(data.suggestedKeywords) ? data.suggestedKeywords : [],
        sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 99,
        isActive: data.isActive !== false,
        itemCount: data.itemCount || 0,
        createdAt: data.createdAt || Date.now(),
        updatedAt: data.updatedAt || Date.now(),
      };
    }).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));

    setCachedMasterCategories(categories);
    return categories;
  } catch (error) {
    console.warn('Using offline cached master categories due to network/permission:', error);
    return getCachedMasterCategories();
  }
}

/**
 * Real-time subscription to master categories collection in Firestore
 */
export function subscribeToMasterCategories(
  onCategories: (categories: MasterCategory[]) => void,
  onError?: (error: any) => void
): () => void {
  // Immediately provide cached categories
  onCategories(getCachedMasterCategories());

  try {
    const colRef = collection(db, MASTER_CATEGORIES_COLLECTION);
    const q = query(colRef, orderBy('sortOrder', 'asc'));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (snapshot.empty) {
          // If Firestore is empty, auto-seed in background
          seedMasterCategoriesIfEmpty()
            .then((cats) => onCategories(cats))
            .catch(() => onCategories(getCachedMasterCategories()));
          return;
        }

        const items: MasterCategory[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            code: data.code || d.id,
            name: data.name || '',
            description: data.description || '',
            icon: data.icon || 'Package',
            color: data.color || '#4f46e5',
            suggestedKeywords: Array.isArray(data.suggestedKeywords) ? data.suggestedKeywords : [],
            sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 99,
            isActive: data.isActive !== false,
            itemCount: data.itemCount || 0,
            createdAt: data.createdAt || Date.now(),
            updatedAt: data.updatedAt || Date.now(),
          };
        }).filter(c => c.isActive !== false);

        setCachedMasterCategories(items);
        onCategories(items);
      },
      (error) => {
        console.warn('Firestore onSnapshot error on master_categories, serving cached:', error);
        if (onError) onError(error);
        onCategories(getCachedMasterCategories());
      }
    );

    return unsubscribe;
  } catch (err) {
    console.warn('Error setting up onSnapshot for master_categories:', err);
    return () => {};
  }
}

/**
 * Find master category matching a given product name, category name, or keyword
 */
export function findMasterCategoryMatch(
  text: string, 
  masterCategories: MasterCategory[] = getCachedMasterCategories()
): MasterCategory | null {
  if (!text || !text.trim()) return null;
  const clean = text.toLowerCase().trim();

  // 1. Exact match by name or code
  const exact = masterCategories.find(
    (c) => c.name.toLowerCase() === clean || c.code.toLowerCase() === clean
  );
  if (exact) return exact;

  // 2. Partial match by category name
  const partial = masterCategories.find(
    (c) => clean.includes(c.name.toLowerCase()) || c.name.toLowerCase().includes(clean)
  );
  if (partial) return partial;

  // 3. Keyword match
  const byKeyword = masterCategories.find((c) =>
    c.suggestedKeywords?.some((kw) => clean.includes(kw.toLowerCase()))
  );
  return byKeyword || null;
}
