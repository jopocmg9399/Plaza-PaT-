import React, { createContext, useContext, useState, useEffect } from 'react';
import { Product, PackagingOption, WholesaleTier, Currency, CartItem } from '../types';
import { useStoreSettings } from '../hooks/useStoreSettings';
import { calculateWholesaleUnitPrice, roundToExactCurrency, getUnitsPerPackaging, evaluateCartPrices } from '../utils/wholesalePricing';
import { 
  saveCartToIndexedDB, 
  getCartFromIndexedDB, 
  clearCartInIndexedDB,
  initOfflineSyncListeners,
  syncPendingOrdersWithFirestore
} from '../utils/indexedDBStorage';
import { toast } from 'sonner';
import { getCanonicalStoreKey, normalizeProductName } from '../utils/productDeduplication';

export type { CartItem };

interface CartContextType {
  items: CartItem[];
  addToCart: (product: Product, option?: PackagingOption, quantity?: number, promoCalc?: any) => void;
  addItem: (product: Product) => void;
  removeFromCart: (productId: string, optionId?: string) => void;
  updateQuantity: (productId: string, quantity: number, optionId?: string) => void;
  clearCart: () => void;
  totalCUP: number;
  totalMLC: number;
  count: number;
  activeStoreId: string | null;
  setActiveStoreId: (storeId: string | null) => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [activeStoreId, setActiveStoreId] = useState<string | null>(null);
  const [items, setItems] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('cart');
      return saved ? evaluateCartPrices(JSON.parse(saved)) : [];
    } catch (e) {
      return [];
    }
  });

  // 1. Inicializar escuchas automáticas de reconexión y sincronizar con IndexedDB al cargar
  useEffect(() => {
    initOfflineSyncListeners();

    // Recuperar carrito desde IndexedDB si el almacenamiento local está vacío o para garantizar persistencia profunda
    getCartFromIndexedDB().then((idbItems) => {
      if (Array.isArray(idbItems) && idbItems.length > 0) {
        setItems((current) => {
          if (current.length === 0) {
            return evaluateCartPrices(idbItems);
          }
          return current;
        });
      }
    }).catch(() => {});
  }, []);

  // 2. Persistir de forma dual en localStorage (síncrono) y en IndexedDB (asíncrono de alta capacidad)
  useEffect(() => {
    try {
      localStorage.setItem('cart', JSON.stringify(items));
      if (items.length > 0 && items[0].storeId) {
        localStorage.setItem('last_store_id', items[0].storeId);
      }
    } catch (e) {
      // ignore
    }

    // Persistencia robusta en IndexedDB
    saveCartToIndexedDB(items).catch(() => {});
  }, [items]);

  // Sincronización entre pestañas abiertas del navegador
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'cart') {
        try {
          const parsed = e.newValue ? JSON.parse(e.newValue) : [];
          setItems(Array.isArray(parsed) ? evaluateCartPrices(parsed) : []);
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  const addToCart = (product: Product, option?: PackagingOption, quantity: number = 1, promoCalc?: any) => {
    const safeQty = Math.max(1, Number(quantity) || 1);
    const canonicalProductStoreId = getCanonicalStoreKey(product.storeId);
    const targetNormName = normalizeProductName(product.name);
    setItems((prev) => {
      const isDifferentStore =
        prev.length > 0 && getCanonicalStoreKey(prev[0].storeId) !== canonicalProductStoreId;
      const currentItems = isDifferentStore ? [] : prev;
      const packagingId = option?.id || 'base';
      const matchesLine = (i: CartItem) =>
        i.optionId === packagingId &&
        (i.productId === product.id ||
          (Boolean(targetNormName) && normalizeProductName(i.name) === targetNormName));

      const existing = currentItems.find(matchesLine);
      const unitsPerPkg = getUnitsPerPackaging(option, product.packagingOptions);
      const totalQuantity = existing ? (Number(existing.quantity) || 0) + safeQty : safeQty;

      let candidateItems: CartItem[];
      if (existing) {
        candidateItems = currentItems.map((i) =>
          matchesLine(i)
            ? {
                ...i,
                storeId: canonicalProductStoreId !== 'generic' ? canonicalProductStoreId : i.storeId,
                quantity: totalQuantity,
                promoPrice: promoCalc?.discountedPrice ?? i.promoPrice,
                promoBadge: promoCalc?.badgeLabel ?? i.promoBadge,
                promoType: promoCalc?.promoType ?? i.promoType,
                isTwoForOne: promoCalc?.isTwoForOne ?? i.isTwoForOne,
                isThreeForTwo: promoCalc?.isThreeForTwo ?? i.isThreeForTwo
              }
            : i
        );
      } else {
        candidateItems = [
          ...currentItems,
          {
            productId: product.id,
            storeId: canonicalProductStoreId !== 'generic' ? canonicalProductStoreId : product.storeId,
            name: product.name,
            price: product.price,
            currency: product.currency,
            quantity: safeQty,
            optionId: packagingId,
            packagingName: option?.name,
            packagingQuantity: unitsPerPkg,
            image: product.image,
            originalPrice: product.price,
            promoPrice: promoCalc?.discountedPrice,
            promoBadge: promoCalc?.badgeLabel,
            promoType: promoCalc?.promoType,
            isTwoForOne: promoCalc?.isTwoForOne,
            isThreeForTwo: promoCalc?.isThreeForTwo,
            wholesaleTiers: option?.wholesaleTiers || [],
            baseWholesaleTiers: product.wholesaleTiers || [],
            allPackagingOptions: product.packagingOptions || [],
            appliedTierSource: 'none',
            wholesaleSavings: 0,
            discountStepAmount: product.discountStepAmount
          }
        ];
      }

      // El motor de cálculo del carrito evalúa la totalidad de empaques y mayoreo,
      // garantizando monotonía decreciente estricta por volumen de unidades físicas
      return evaluateCartPrices(candidateItems);
    });

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      toast.success('Guardado en el carrito (sin conexión)', {
        description: 'Tus productos quedan almacenados de forma segura en tu dispositivo (IndexedDB).',
        duration: 4000,
        icon: '📦'
      });
    }
  };

  const removeFromCart = (productId: string, optionId?: string) => {
    setItems((prev) => {
      const remaining = prev.filter((i) => !(i.productId === productId && i.optionId === (optionId || 'base')));
      return evaluateCartPrices(remaining);
    });
  };

  const updateQuantity = (productId: string, quantity: number, optionId?: string) => {
    const safeQty = Number(quantity);
    if (isNaN(safeQty) || safeQty <= 0) {
      removeFromCart(productId, optionId);
      return;
    }
    setItems((prev) => {
      const updated = prev.map((i) => {
        if (i.productId === productId && i.optionId === (optionId || 'base')) {
          return { ...i, quantity: safeQty };
        }
        return i;
      });
      return evaluateCartPrices(updated);
    });
  };

  const clearCart = () => {
    setItems([]);
    localStorage.removeItem('cart');
    clearCartInIndexedDB().catch(() => {});
  };

  const activeCartStoreId = items[0]?.storeId;
  const { settings } = useStoreSettings(activeCartStoreId);
  const totalCUP = items.reduce((sum, i) => {
    const itemSubtotal = roundToExactCurrency(i.price * (i.packagingQuantity || 1) * i.quantity);
    if (i.currency === 'CUP') return roundToExactCurrency(sum + itemSubtotal);
    if (settings && (settings as any)?.exchangeRates && (settings as any).exchangeRates[i.currency]) {
      return roundToExactCurrency(sum + roundToExactCurrency(itemSubtotal * (settings as any).exchangeRates[i.currency]));
    }
    return roundToExactCurrency(sum + itemSubtotal);
  }, 0);

  const totalMLC = items.reduce((sum, i) => {
    const itemSubtotal = roundToExactCurrency(i.price * (i.packagingQuantity || 1) * i.quantity);
    if (i.currency === 'MLC' || i.currency === 'USD' || i.currency === 'EUR' || i.currency === 'ZELLE') {
      return roundToExactCurrency(sum + itemSubtotal);
    }
    return sum;
  }, 0);

  const count = items.reduce((sum, i) => sum + Math.max(1, Number(i.quantity) || 1), 0);

  return (
    <CartContext.Provider
      value={{
        items,
        addToCart,
        addItem: (product: Product) => addToCart(product),
        removeFromCart,
        updateQuantity,
        clearCart,
        totalCUP,
        totalMLC,
        count,
        activeStoreId,
        setActiveStoreId
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (context === undefined) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}
