import { Store, Category, Product } from '../types';
import { 
  SEEDED_TRIAL_CATEGORIES, 
  SEEDED_TRIAL_PRODUCTS 
} from './trialStoreData';

export const EL_GROCER_STORE_ID = 'store-el-grocer';
export const EL_GROCER_STORE_SLUG = 'el-grocer';

export const EL_GROCER_STORE: Store = {
  id: EL_GROCER_STORE_ID,
  name: 'El Grocer',
  slug: EL_GROCER_STORE_SLUG,
  description: 'Tienda de prueba oficial El Grocer. Víveres selectos, productos de aseo, bebidas y alimentos de primera necesidad en Cuba con entrega a domicilio y pedidos directos vía WhatsApp.',
  logo: '/pati_cart_logo.png',
  banner: 'https://images.unsplash.com/photo-1534723452868-45d110168457?w=1200&q=80',
  storeImage: 'https://images.unsplash.com/photo-1578916171728-46686eac8d58?w=800&q=80',
  ownerId: 'owner_el_grocer',
  ownerName: 'Jorge Pérez (El Grocer)',
  ownerPhone: '5352345678',
  location: {
    province: 'La Habana',
    municipality: 'Plaza de la Revolución',
    locality: 'Vedado',
    address: 'Calle 23 y L, Vedado, La Habana, Cuba',
    coordinates: { lat: 23.1388, lng: -82.3842 }
  },
  commissionRate: 5,
  active: true,
  featured: true,
  isTrial: true,
  trialEndsAt: 1791599708337,
  createdAt: 1790390108337,
  settings: {
    name: 'El Grocer',
    description: 'Tienda de prueba oficial El Grocer. Víveres selectos, productos de aseo, bebidas y alimentos de primera necesidad.',
    logo: '/pati_cart_logo.png',
    banner: 'https://images.unsplash.com/photo-1534723452868-45d110168457?w=1200&q=80',
    storeImage: 'https://images.unsplash.com/photo-1578916171728-46686eac8d58?w=800&q=80',
    phone: '5352345678',
    whatsappNumber: '5352345678',
    address: 'Calle 23 y L, Vedado, La Habana, Cuba',
    email: 'elgrocer.cuba@gmail.com',
    cupPaymentInstructions: 'Pago en efectivo al mensajero o transferencia Transfermóvil/Enzona contra entrega.',
    mlcPaymentInstructions: 'Transferencia a tarjeta MLC.',
    mainCurrency: 'CUP',
    enabledCurrencies: ['CUP', 'MLC', 'USD', 'EUR'],
    exchangeRates: { CUP: 1, MLC: 325, USD: 335, EUR: 360 },
    activePaymentMethods: ['cash', 'transfer', 'zelle'],
    homeDeliveryBasePrice: 200,
    homeDeliveryPricePerKm: 45,
    homeDeliveryMaxDistance: 25,
    freeDeliveryThreshold: 7000
  }
};

export function getElGrocerCategories(): Category[] {
  return SEEDED_TRIAL_CATEGORIES.map(cat => ({
    ...cat,
    id: `cat-${cat.id.replace(/^cat-/, '')}-${EL_GROCER_STORE_ID}`,
    storeId: EL_GROCER_STORE_ID
  }));
}

export function getElGrocerProducts(): Product[] {
  return SEEDED_TRIAL_PRODUCTS.map(prod => ({
    ...prod,
    id: `prod-${prod.id.replace(/^prod-/, '')}-${EL_GROCER_STORE_ID}`,
    storeId: EL_GROCER_STORE_ID
  }));
}
