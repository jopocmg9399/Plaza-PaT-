/**
 * Script de Creación de Tienda de Prueba Oficial para PaTí 🇨🇺
 * 
 * Este script inicializa una tienda de prueba completa con:
 * - Documento de tienda (Store) con 'isTrial: true', 'trialEndsAt' (14 días), y configuración completa.
 * - Configuración dedicada de WhatsApp (+5352345678), instrucciones de entrega y pasarelas de pago.
 * - Categorías oficiales de víveres, aseo, cárnicos y bebidas.
 * - Productos de ejemplo con precios minoristas, opciones de empaque (cajas, sacos), descuentos mayoristas e imágenes.
 * 
 * Cumple al 100% con los modelos TypeScript: Store, Product, Category, StoreSettings.
 */

import { initializeApp } from 'firebase/app';
import { getFirestore, doc, setDoc } from 'firebase/firestore';
import fs from 'fs';
import path from 'path';

// Cargar configuración de Firebase
const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
let firebaseConfig: any = {};
if (fs.existsSync(configPath)) {
  firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
}

const app = initializeApp(firebaseConfig);
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId || '(default)');

export const TRIAL_STORE_ID = 'tienda-prueba-bodega-vedado';
export const TRIAL_STORE_SLUG = 'bodega-criolla-vedado-prueba';
const OWNER_UID = 'owner_jopocmg9399';
const OWNER_EMAIL = 'jopocmg9399@gmail.com';
const WHATSAPP_NUMBER = '5352345678';
const NOW = Date.now();
const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

export const trialStoreData = {
  id: TRIAL_STORE_ID,
  name: 'Bodega Criolla Vedado (Tienda de Prueba)',
  slug: TRIAL_STORE_SLUG,
  description: 'Tienda de prueba oficial de víveres, aseo y bebidas con atención personalizada y pedidos directos vía WhatsApp en La Habana.',
  logo: 'https://images.unsplash.com/photo-1578916171728-46686eac8d58?w=300&q=80',
  banner: 'https://images.unsplash.com/photo-1534723452868-45d110168457?w=1200&q=80',
  storeImage: 'https://images.unsplash.com/photo-1578916171728-46686eac8d58?w=800&q=80',
  ownerId: OWNER_UID,
  ownerName: 'Jorge Pérez (Emprendedor PaTí)',
  ownerPhone: WHATSAPP_NUMBER,
  location: {
    province: 'La Habana',
    municipality: 'Plaza de la Revolución',
    locality: 'Vedado',
    address: 'Calle 23 e/ L y M, Edificio 45, Vedado, La Habana',
    coordinates: { lat: 23.1388, lng: -82.3842 }
  },
  commissionRate: 5,
  active: true,
  featured: true,
  isVerified: true,
  isTrial: true,
  trialEndsAt: NOW + FOURTEEN_DAYS_MS,
  createdAt: NOW,
  settings: {
    name: 'Bodega Criolla Vedado (Tienda de Prueba)',
    description: 'Tienda de prueba oficial de víveres, aseo y bebidas con atención personalizada y pedidos directos vía WhatsApp en La Habana.',
    logo: 'https://images.unsplash.com/photo-1578916171728-46686eac8d58?w=300&q=80',
    banner: 'https://images.unsplash.com/photo-1534723452868-45d110168457?w=1200&q=80',
    storeImage: 'https://images.unsplash.com/photo-1578916171728-46686eac8d58?w=800&q=80',
    phone: WHATSAPP_NUMBER,
    whatsappNumber: WHATSAPP_NUMBER,
    telegramUsername: 'bodega_vedado_cuba',
    address: 'Calle 23 e/ L y M, Edificio 45, Vedado, La Habana',
    email: OWNER_EMAIL,
    openingHours: 'Lunes a Sábado: 8:30 AM - 7:30 PM | Domingos: 9:00 AM - 2:00 PM',
    minOrderAmount: 400,
    deliveryFee: 250,
    deliveryFeePerKm: 45,
    freeDeliveryThreshold: 7500,
    homeDeliveryEnabled: true,
    homeDeliveryPlaces: 'Vedado, Nuevo Vedado, Centro Habana, Playa, Miramar',
    homeDeliveryPrice: 250,
    homeDeliveryPriceType: 'distance',
    homeDeliveryBasePrice: 200,
    homeDeliveryPricePerKm: 45,
    homeDeliveryMinDistance: 1,
    homeDeliveryMaxDistance: 25,
    mainCurrency: 'CUP' as const,
    enabledCurrencies: ['CUP', 'MLC', 'USD'] as any,
    exchangeRates: { CUP: 1, MLC: 325, USD: 335, EUR: 360 },
    activePaymentMethods: ['cash', 'transfer', 'zelle'],
    cupPaymentInstructions: 'Pago en efectivo al mensajero contra entrega, o por transferencia Transfermóvil/EnZona al recibir el resumen por WhatsApp.',
    mlcPaymentInstructions: 'Transferencia a tarjeta magnética MLC (BPA/BANDEC/Metropolitano).',
    zelleInstructions: 'Transferencia en USD vía Zelle a zelle.pagos@ejemplo.com con el número de pedido en la nota.',
    socialLinks: {
      whatsapp: WHATSAPP_NUMBER,
      facebook: 'https://facebook.com/bodegavedadocuba',
      instagram: 'https://instagram.com/bodegavedadocuba'
    },
    affiliateSystemEnabled: true,
    affiliateMode: 'recommendation' as const,
    defaultCommissionType: 'percentage' as const,
    defaultCommissionRate: 5
  }
};

export const trialCategoriesData = [
  {
    id: `cat-viveres-${TRIAL_STORE_ID}`,
    storeId: TRIAL_STORE_ID,
    name: 'Víveres y Granos',
    description: 'Arroz, frijoles, aceite y alimentos esenciales de primera necesidad',
    createdAt: NOW
  },
  {
    id: `cat-aseo-${TRIAL_STORE_ID}`,
    storeId: TRIAL_STORE_ID,
    name: 'Aseo Personal y Hogar',
    description: 'Jabones, detergentes, pastas dentales y desinfectantes',
    createdAt: NOW
  },
  {
    id: `cat-carnicos-${TRIAL_STORE_ID}`,
    storeId: TRIAL_STORE_ID,
    name: 'Cárnicos y Congelados',
    description: 'Pollo fresco, picadillo, salchichas y embutidos',
    createdAt: NOW
  },
  {
    id: `cat-bebidas-${TRIAL_STORE_ID}`,
    storeId: TRIAL_STORE_ID,
    name: 'Bebidas y Refrescos',
    description: 'Refrescos en lata, maltas, jugos y aguas embotelladas',
    createdAt: NOW
  }
];

export const trialProductsData = [
  {
    id: `prod-arroz-${TRIAL_STORE_ID}`,
    storeId: TRIAL_STORE_ID,
    name: 'Arroz Criollo Especial Extra (1 kg)',
    description: 'Arroz grano largo seleccionado, limpio de impurezas. Excelente rendimiento para la cocina familiar cubana. Disponible al detalle, por caja de 24 kg o saco de 50 kg.',
    price: 450,
    cost: 320,
    currency: 'CUP' as const,
    category: 'Víveres y Granos',
    stock: 250,
    image: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=600&q=80',
    imageUrl: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=600&q=80',
    images: ['https://images.unsplash.com/photo-1586201375761-83865001e31c?w=600&q=80'],
    active: true,
    rating: 4.9,
    reviewCount: 18,
    createdAt: NOW,
    packagingOptions: [
      {
        id: 'pack-arroz-caja-24',
        name: 'Caja x 24 paquetes',
        quantity: 24,
        active: true,
        wholesaleTiers: [
          { id: 'tier-caja-1', minPackages: 1, pricePerUnit: 420 },
          { id: 'tier-caja-5', minPackages: 5, pricePerUnit: 395 }
        ]
      },
      {
        id: 'pack-arroz-saco-50',
        name: 'Saco 50 lb (22.6 kg)',
        quantity: 23,
        active: true,
        wholesaleTiers: [
          { id: 'tier-saco-1', minPackages: 1, pricePerUnit: 385 },
          { id: 'tier-saco-3', minPackages: 3, pricePerUnit: 360 }
        ]
      }
    ],
    wholesaleTiers: [
      { id: 'tier-arroz-vol-10', minPackages: 10, pricePerUnit: 430 },
      { id: 'tier-arroz-vol-30', minPackages: 30, pricePerUnit: 410 }
    ]
  },
  {
    id: `prod-aceite-${TRIAL_STORE_ID}`,
    storeId: TRIAL_STORE_ID,
    name: 'Aceite Vegetal Comestible Refinado (1 Litro)',
    description: 'Aceite de girasol refinado y libre de colesterol, ideal para freír y sazonar ensaladas. Presentación en botella PET de 1 L o caja de 12 botellas.',
    price: 980,
    cost: 760,
    currency: 'CUP' as const,
    category: 'Víveres y Granos',
    stock: 120,
    image: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600&q=80',
    imageUrl: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600&q=80',
    images: ['https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600&q=80'],
    active: true,
    rating: 4.8,
    reviewCount: 14,
    createdAt: NOW,
    packagingOptions: [
      {
        id: 'pack-aceite-caja-12',
        name: 'Caja x 12 Litros',
        quantity: 12,
        active: true,
        wholesaleTiers: [
          { id: 'tier-aceite-caja-1', minPackages: 1, pricePerUnit: 930 },
          { id: 'tier-aceite-caja-3', minPackages: 3, pricePerUnit: 890 }
        ]
      }
    ]
  },
  {
    id: `prod-frijol-${TRIAL_STORE_ID}`,
    storeId: TRIAL_STORE_ID,
    name: 'Frijol Negro Seleccionado (Paquete 1 kg)',
    description: 'Frijol negro de grano brillante, blando y de cocción rápida. Ideal para el tradicional potaje y congrí cubano.',
    price: 650,
    cost: 480,
    currency: 'CUP' as const,
    category: 'Víveres y Granos',
    stock: 180,
    image: 'https://images.unsplash.com/photo-1551462147-ff29053bfc14?w=600&q=80',
    imageUrl: 'https://images.unsplash.com/photo-1551462147-ff29053bfc14?w=600&q=80',
    active: true,
    rating: 4.7,
    reviewCount: 9,
    createdAt: NOW
  },
  {
    id: `prod-pollo-${TRIAL_STORE_ID}`,
    storeId: TRIAL_STORE_ID,
    name: 'Pollo Entero Grado A Congelado (Paquete 2 kg)',
    description: 'Pollo entero limpio congelado en origen, jugoso y de alto contenido proteico. Mantiene la cadena de frío garantizada hasta la entrega.',
    price: 1850,
    cost: 1450,
    currency: 'CUP' as const,
    category: 'Cárnicos y Congelados',
    stock: 75,
    image: 'https://images.unsplash.com/photo-1587593810167-a84920ea0781?w=600&q=80',
    imageUrl: 'https://images.unsplash.com/photo-1587593810167-a84920ea0781?w=600&q=80',
    active: true,
    rating: 4.9,
    reviewCount: 22,
    createdAt: NOW,
    packagingOptions: [
      {
        id: 'pack-pollo-caja-10',
        name: 'Caja x 10 unidades (20 kg)',
        quantity: 10,
        active: true,
        wholesaleTiers: [
          { id: 'tier-pollo-1', minPackages: 1, pricePerUnit: 1750 },
          { id: 'tier-pollo-2', minPackages: 2, pricePerUnit: 1680 }
        ]
      }
    ]
  },
  {
    id: `prod-salchicha-${TRIAL_STORE_ID}`,
    storeId: TRIAL_STORE_ID,
    name: 'Salchichas Tipo Viena (Paquete 8 u)',
    description: 'Paquete sellado de salchichas de carne de pollo y cerdo. Perfectas para desayunos, bocaditos y meriendas rápidas.',
    price: 320,
    cost: 210,
    currency: 'CUP' as const,
    category: 'Cárnicos y Congelados',
    stock: 140,
    image: 'https://images.unsplash.com/photo-1541544741938-0af808871cc0?w=600&q=80',
    imageUrl: 'https://images.unsplash.com/photo-1541544741938-0af808871cc0?w=600&q=80',
    active: true,
    rating: 4.6,
    reviewCount: 8,
    createdAt: NOW
  },
  {
    id: `prod-detergente-${TRIAL_STORE_ID}`,
    storeId: TRIAL_STORE_ID,
    name: 'Detergente Multiuso Concentrado (Bolsa 1 kg)',
    description: 'Fórmula activa con aroma floral y poder quita grasa para ropa blanca y de color, así como vajilla y pisos.',
    price: 490,
    cost: 330,
    currency: 'CUP' as const,
    category: 'Aseo Personal y Hogar',
    stock: 95,
    image: 'https://images.unsplash.com/photo-1583947215259-38e31be8751f?w=600&q=80',
    imageUrl: 'https://images.unsplash.com/photo-1583947215259-38e31be8751f?w=600&q=80',
    active: true,
    rating: 4.8,
    reviewCount: 11,
    createdAt: NOW
  },
  {
    id: `prod-jabon-${TRIAL_STORE_ID}`,
    storeId: TRIAL_STORE_ID,
    name: 'Jabón de Tocador Cremoso Aloe Vera (125 g)',
    description: 'Jabón de baño con extracto natural de aloe vera y glicerina para hidratar y proteger la piel de toda la familia.',
    price: 160,
    cost: 95,
    currency: 'CUP' as const,
    category: 'Aseo Personal y Hogar',
    stock: 200,
    image: 'https://images.unsplash.com/photo-1607006314644-88cb2066d120?w=600&q=80',
    imageUrl: 'https://images.unsplash.com/photo-1607006314644-88cb2066d120?w=600&q=80',
    active: true,
    rating: 4.7,
    reviewCount: 16,
    createdAt: NOW,
    packagingOptions: [
      {
        id: 'pack-jabon-pack-12',
        name: 'Paquete x 12 jabones',
        quantity: 12,
        active: true,
        wholesaleTiers: [
          { id: 'tier-jabon-1', minPackages: 1, pricePerUnit: 145 },
          { id: 'tier-jabon-3', minPackages: 3, pricePerUnit: 135 }
        ]
      }
    ]
  },
  {
    id: `prod-refresco-${TRIAL_STORE_ID}`,
    storeId: TRIAL_STORE_ID,
    name: 'Refresco en Lata TuKola 355 ml',
    description: 'La auténtica cola cubana bien fría. Ideal para acompañar comidas y calmar la sed en el calor tropical.',
    price: 220,
    cost: 145,
    currency: 'CUP' as const,
    category: 'Bebidas y Refrescos',
    stock: 300,
    image: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=600&q=80',
    imageUrl: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=600&q=80',
    active: true,
    rating: 5.0,
    reviewCount: 31,
    createdAt: NOW,
    packagingOptions: [
      {
        id: 'pack-refresco-caja-24',
        name: 'Caja x 24 latas',
        quantity: 24,
        active: true,
        wholesaleTiers: [
          { id: 'tier-cola-caja-1', minPackages: 1, pricePerUnit: 200 },
          { id: 'tier-cola-caja-5', minPackages: 5, pricePerUnit: 185 }
        ]
      }
    ]
  },
  {
    id: `prod-malta-${TRIAL_STORE_ID}`,
    storeId: TRIAL_STORE_ID,
    name: 'Malta Bucanero Clásica (Botella 330 ml)',
    description: 'Bebida de malta nutritiva y refrescante con el sabor tradicional cubano.',
    price: 260,
    cost: 175,
    currency: 'CUP' as const,
    category: 'Bebidas y Refrescos',
    stock: 160,
    image: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?w=600&q=80',
    imageUrl: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?w=600&q=80',
    active: true,
    rating: 4.9,
    reviewCount: 15,
    createdAt: NOW
  }
];

export async function executeSeedTrialStore() {
  console.log('🇨🇺 [PaTí] Iniciando script de creación de Tienda de Prueba...');
  console.log(`📌 ID Tienda: ${TRIAL_STORE_ID}`);
  console.log(`📌 Nombre: ${trialStoreData.name}`);
  console.log(`📌 Slug: ${TRIAL_STORE_SLUG}`);
  console.log(`📌 Contacto WhatsApp configurado: ${WHATSAPP_NUMBER}`);
  console.log(`📌 Es tienda de prueba: ${trialStoreData.isTrial} (Vence en: 14 días)`);
  console.log(`📌 Categorías a crear: ${trialCategoriesData.length}`);
  console.log(`📌 Productos a crear: ${trialProductsData.length}`);

  // 1. Guardar o sincronizar con archivo local de fallback garantizado
  try {
    const dataDir = path.join(process.cwd(), 'src', 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const trialBundle = {
      store: trialStoreData,
      categories: trialCategoriesData,
      products: trialProductsData,
      generatedAt: NOW
    };
    fs.writeFileSync(
      path.join(dataDir, 'seededTrialStore.json'),
      JSON.stringify(trialBundle, null, 2),
      'utf-8'
    );
    console.log('✅ Archivo de respaldo y arranque local guardado en src/data/seededTrialStore.json');
  } catch (err) {
    console.warn('⚠️ No se pudo escribir src/data/seededTrialStore.json:', err);
  }

  // 2. Intentar inserción directa en Firestore
  console.log('☁️ Sincronizando documentos con Cloud Firestore...');
  let firestoreSuccess = false;
  try {
    const storeRef = doc(db, 'stores', TRIAL_STORE_ID);
    const writePromise = setDoc(storeRef, trialStoreData, { merge: true });
    const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Firestore timeout')), 3000));
    
    await Promise.race([writePromise, timeoutPromise]);
    console.log('✅ Documento de Tienda de Prueba creado exitosamente en colección "stores".');

    // Categorías
    for (const cat of trialCategoriesData) {
      const catRef = doc(db, 'categories', cat.id);
      await Promise.race([
        setDoc(catRef, cat, { merge: true }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), 2000))
      ]);
    }
    console.log(`✅ ${trialCategoriesData.length} categorías creadas en colección "categories".`);

    // Productos
    for (const prod of trialProductsData) {
      const prodRef = doc(db, 'products', prod.id);
      await Promise.race([
        setDoc(prodRef, prod, { merge: true }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), 2000))
      ]);
    }
    console.log(`✅ ${trialProductsData.length} productos con empaques y precios creados en colección "products".`);
    firestoreSuccess = true;
  } catch (fsErr: any) {
    console.warn(`ℹ️ Aviso de sincronización con Firestore remoto: ${fsErr?.message || fsErr}.`);
    console.log('💡 La tienda de prueba ha sido empaquetada con soporte local-first inmediato para que funcione sin demoras.');
  }

  console.log('\n=============================================');
  console.log('🎉 RESUMEN DE EJECUCIÓN - TIENDA DE PRUEBA PATÍ');
  console.log('=============================================');
  console.log(`• Tienda: ${trialStoreData.name}`);
  console.log(`• Estado: Modo Prueba (14 días activos)`);
  console.log(`• Enlace del Catálogo: /store/${TRIAL_STORE_SLUG}`);
  console.log(`• WhatsApp de Pedidos: +${WHATSAPP_NUMBER}`);
  console.log(`• Categorías: ${trialCategoriesData.map(c => c.name).join(', ')}`);
  console.log(`• Productos: ${trialProductsData.length} ítems con precios CUP/MLC/USD y opciones por mayor.`);
  console.log('=============================================\n');

  return {
    success: true,
    firestoreSuccess,
    store: trialStoreData,
    categoriesCount: trialCategoriesData.length,
    productsCount: trialProductsData.length
  };
}

// Ejecutar si se llama directamente
if (process.argv[1] && process.argv[1].includes('create-trial-store')) {
  executeSeedTrialStore()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Error fatal al ejecutar script:', err);
      process.exit(1);
    });
}
