import { Store, Category, Product } from '../types';

export const TRIAL_STORE_ID = 'tienda-prueba-bodega-vedado';
export const TRIAL_STORE_SLUG = 'bodega-criolla-vedado-prueba';
export const TRIAL_OWNER_UID = 'owner_jopocmg9399';
export const TRIAL_OWNER_EMAIL = 'jopocmg9399@gmail.com';
export const TRIAL_WHATSAPP_NUMBER = '5352345678';
const NOW = 1773400000000;
const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

export const TRIAL_STORE_OFFICIAL_NAME = 'PaTí';

export const CANONICAL_DEMO_PRODUCT_IDS = {
  arroz: `prod-${TRIAL_STORE_ID}-1`,
  aceiteGirasol: `prod-${TRIAL_STORE_ID}-2`,
  frijol: `prod-${TRIAL_STORE_ID}-3`,
  pollo: `prod-${TRIAL_STORE_ID}-4`,
  salchichas: `prod-${TRIAL_STORE_ID}-5`,
  detergente: `prod-${TRIAL_STORE_ID}-6`,
  jabon: `prod-${TRIAL_STORE_ID}-7`,
  refresco: `prod-${TRIAL_STORE_ID}-8`,
  malta: `prod-${TRIAL_STORE_ID}-9`,
  aceiteSoya: `prod-${TRIAL_STORE_ID}-10`,
} as const;

const LEGACY_DEMO_PRODUCT_ID_MAP: Record<string, string> = {
  [`prod-arroz-${TRIAL_STORE_ID}`]: CANONICAL_DEMO_PRODUCT_IDS.arroz,
  'prod-arroz-criollo-libra': CANONICAL_DEMO_PRODUCT_IDS.arroz,
  [`prod-aceite-${TRIAL_STORE_ID}`]: CANONICAL_DEMO_PRODUCT_IDS.aceiteGirasol,
  'prod-aceite-girasol-1l': CANONICAL_DEMO_PRODUCT_IDS.aceiteGirasol,
  [`prod-frijol-${TRIAL_STORE_ID}`]: CANONICAL_DEMO_PRODUCT_IDS.frijol,
  'prod-frijol-negro-libra': CANONICAL_DEMO_PRODUCT_IDS.frijol,
  [`prod-pollo-${TRIAL_STORE_ID}`]: CANONICAL_DEMO_PRODUCT_IDS.pollo,
  [`prod-salchicha-${TRIAL_STORE_ID}`]: CANONICAL_DEMO_PRODUCT_IDS.salchichas,
  [`prod-detergente-${TRIAL_STORE_ID}`]: CANONICAL_DEMO_PRODUCT_IDS.detergente,
  'prod-detergente-multiuso': CANONICAL_DEMO_PRODUCT_IDS.detergente,
  [`prod-jabon-${TRIAL_STORE_ID}`]: CANONICAL_DEMO_PRODUCT_IDS.jabon,
  [`prod-refresco-${TRIAL_STORE_ID}`]: CANONICAL_DEMO_PRODUCT_IDS.refresco,
  [`prod-malta-${TRIAL_STORE_ID}`]: CANONICAL_DEMO_PRODUCT_IDS.malta,
};

export function isOfficialDemoStoreIdOrSlug(value?: string | null): boolean {
  const clean = String(value || '').toLowerCase().trim();
  return (
    clean === TRIAL_STORE_ID ||
    clean === TRIAL_STORE_SLUG ||
    clean === 'trial-store-01' ||
    clean === 'bodega-el-guajiro' ||
    clean === 'trial_store_01'
  );
}

export function resolveLegacyDemoProductId(productId?: string | null): string {
  const clean = String(productId || '').trim();
  if (!clean) return '';
  return LEGACY_DEMO_PRODUCT_ID_MAP[clean] || clean;
}

export function isSeededFakeReviewId(id?: string | null): boolean {
  const clean = String(id || '').trim();
  if (!clean) return false;
  return (
    /^rev-(vedado|demo|grocer)-\d+/i.test(clean) ||
    /^prev-(arroz|aceite|frijol|pollo|salchicha|detergente|jabon|refresco|malta)-\d+/i.test(clean)
  );
}

export function isDemoOrTrialStore(
  storeOrId?: { id?: string | null; slug?: string | null; isTrial?: boolean } | string | null
): boolean {
  if (!storeOrId) return false;
  if (typeof storeOrId === 'string') {
    const clean = storeOrId.toLowerCase().trim();
    return (
      isOfficialDemoStoreIdOrSlug(clean) ||
      clean === 'tienda-demo-pati' ||
      clean === 'supermercado-central' ||
      clean === 'el-grocer-store' ||
      clean.startsWith('trial-') ||
      clean.startsWith('demo_')
    );
  }
  return Boolean(
    storeOrId.isTrial ||
    isOfficialDemoStoreIdOrSlug(storeOrId.id) ||
    isOfficialDemoStoreIdOrSlug(storeOrId.slug) ||
    isDemoOrTrialStore(storeOrId.id || '') ||
    isDemoOrTrialStore(storeOrId.slug || '')
  );
}

export function normalizeOfficialDemoStore(store: Store): Store {
  if (!store) return store;
  const isOfficialTrial =
    isOfficialDemoStoreIdOrSlug(store.id) ||
    isOfficialDemoStoreIdOrSlug(store.slug);
  if (!isOfficialTrial) return store;

  const isLegacyName = (val?: string) =>
    !val || val.toLowerCase().includes('bodega criolla');

  const normalizedName = isLegacyName(store.name) ? TRIAL_STORE_OFFICIAL_NAME : store.name;
  const normalizedSettingsName = isLegacyName(store.settings?.name)
    ? normalizedName
    : store.settings?.name;

  const normalizeBundleIds = (ids?: string[]) =>
    Array.isArray(ids)
      ? Array.from(new Set(ids.map((id) => LEGACY_DEMO_PRODUCT_ID_MAP[id] || id)))
      : ids;

  return {
    ...store,
    name: normalizedName,
    isVerified: false,
    isTrial: true,
    settings: store.settings
      ? {
          ...store.settings,
          name: normalizedSettingsName,
          suggestedBundles: Array.isArray(store.settings.suggestedBundles)
            ? store.settings.suggestedBundles.map((b) => ({
                ...b,
                productIds: normalizeBundleIds(b.productIds) || [],
              }))
            : store.settings.suggestedBundles,
        }
      : store.settings
  };
}

export const SEEDED_TRIAL_STORE: Store = {
  id: TRIAL_STORE_ID,
  name: TRIAL_STORE_OFFICIAL_NAME,
  slug: TRIAL_STORE_SLUG,
  description: 'Tienda de prueba oficial PaTí de víveres, aseo y bebidas con atención personalizada y pedidos directos vía WhatsApp en La Habana.',
  logo: '/bodega_criolla_logo.png',
  banner: '/bodega_criolla_banner.jpg',
  storeImage: '/bodega_criolla_destacada.jpg',
  ownerId: TRIAL_OWNER_UID,
  ownerName: 'Jorge Pérez (Emprendedor PaTí)',
  ownerPhone: TRIAL_WHATSAPP_NUMBER,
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
  isVerified: false,
  isTrial: true,
  trialEndsAt: NOW + FOURTEEN_DAYS_MS,
  createdAt: NOW,
  settings: {
    name: TRIAL_STORE_OFFICIAL_NAME,
    description: 'Tienda de prueba oficial PaTí de víveres, aseo y bebidas con atención personalizada y pedidos directos vía WhatsApp en La Habana.',
    logo: '/bodega_criolla_logo.png',
    banner: '/bodega_criolla_banner.jpg',
    storeImage: '/bodega_criolla_destacada.jpg',
    phone: TRIAL_WHATSAPP_NUMBER,
    whatsappNumber: TRIAL_WHATSAPP_NUMBER,
    telegramUsername: 'bodega_vedado_cuba',
    address: 'Calle 23 e/ L y M, Edificio 45, Vedado, La Habana',
    email: TRIAL_OWNER_EMAIL,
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
    mainCurrency: 'CUP',
    enabledCurrencies: ['CUP', 'MLC', 'USD', 'EUR'],
    exchangeRates: { CUP: 1, MLC: 325, USD: 335, EUR: 360, ZELLE: 335 },
    activePaymentMethods: ['cash', 'transfer', 'zelle'],
    cupPaymentInstructions: 'Pago en efectivo al mensajero contra entrega, o por transferencia Transfermóvil/EnZona al recibir el resumen por WhatsApp.',
    mlcPaymentInstructions: 'Transferencia a tarjeta magnética MLC (BPA/BANDEC/Metropolitano).',
    zelleAccount: '',
    zelleInstructions: 'Transferencia en USD vía Zelle. Solicita la cuenta Zelle verificada de la tienda al confirmar tu pedido por WhatsApp e indica el # de pedido en la nota.',
    homeDeliveryZones: [
      { id: 'zone-vedado', name: 'Vedado / Plaza', price: 200, estimatedTime: '25 - 40 min' },
      { id: 'zone-nuevo-vedado', name: 'Nuevo Vedado / Puentes Grandes', price: 250, estimatedTime: '30 - 45 min' },
      { id: 'zone-centro-habana', name: 'Centro Habana / Habana Vieja', price: 300, estimatedTime: '35 - 50 min' },
      { id: 'zone-playa', name: 'Miramar / Playa', price: 380, estimatedTime: '40 - 60 min' },
      { id: 'zone-cerro', name: 'Cerro / 10 de Octubre', price: 350, estimatedTime: '40 - 60 min' }
    ],
    lowStockThreshold: 10,
    loyaltyConfig: {
      enabled: true,
      pointsPer100CUP: 1,
      cupValuePerPoint: 5
    },
    policies: {
      shippingPolicy: 'Entregamos en el día para pedidos confirmados antes de las 5:00 PM en La Habana. Zonas cubiertas: Vedado, Nuevo Vedado, Centro Habana, Miramar, Playa y municipios cercanos. El envío es gratis en compras iguales o superiores a $7,500 CUP.',
      returnPolicy: 'Revisamos cada producto antes del despacho. Si algún artículo llega dañado, abierto o diferente a lo solicitado, realiza el reporte dentro de las 24 horas posteriores a la entrega con foto por WhatsApp para reposición inmediata o reembolso.',
      privacyPolicy: 'Tus datos de contacto (nombre, teléfono y dirección de entrega) se utilizan exclusivamente para coordinar el envío y seguimiento de tu pedido en PaTí. No compartimos información personal con terceros ajenos a la entrega.'
    },
    suggestedBundles: [
      {
        id: 'bundle-domingo-familiar',
        title: 'Almuerzo Familiar de Domingo (4 personas)',
        description: 'Arroz Criollo 1 kg, Frijol Negro 1 kg, Pollo Entero 2 kg, Aceite Girasol 1 L y TuKola bien fría.',
        productIds: [
          CANONICAL_DEMO_PRODUCT_IDS.arroz,
          CANONICAL_DEMO_PRODUCT_IDS.frijol,
          CANONICAL_DEMO_PRODUCT_IDS.pollo,
          CANONICAL_DEMO_PRODUCT_IDS.aceiteGirasol,
          CANONICAL_DEMO_PRODUCT_IDS.refresco
        ]
      },
      {
        id: 'bundle-hogar-limpio',
        title: 'Combo Despensa & Aseo del Mes',
        description: 'Arroz, Aceite Vegetal de Soya, Detergente Multiuso 1 kg y Jabón Aloe Vera.',
        productIds: [
          CANONICAL_DEMO_PRODUCT_IDS.arroz,
          CANONICAL_DEMO_PRODUCT_IDS.aceiteSoya,
          CANONICAL_DEMO_PRODUCT_IDS.detergente,
          CANONICAL_DEMO_PRODUCT_IDS.jabon
        ]
      }
    ],
    socialLinks: {
      whatsapp: TRIAL_WHATSAPP_NUMBER,
      facebook: 'https://www.facebook.com/VentasyMercadeo.PaTi?mibextid=ZbWKwL',
      instagram: 'https://instagram.com/patiplazadigital'
    },
    affiliateSystemEnabled: true,
    affiliateMode: 'recommendation',
    defaultCommissionType: 'percentage',
    defaultCommissionRate: 5
  }
};

export const SEEDED_TRIAL_CATEGORIES: Category[] = [
  {
    id: `cat-viveres-${TRIAL_STORE_ID}`,
    storeId: TRIAL_STORE_ID,
    name: 'Víveres y Granos',
    description: 'Arroz, frijoles, aceites y alimentos esenciales de primera necesidad',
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

export const SEEDED_TRIAL_PRODUCTS: Product[] = [
  {
    id: CANONICAL_DEMO_PRODUCT_IDS.arroz,
    storeId: TRIAL_STORE_ID,
    sku: 'PATI-VIV-001',
    name: 'Arroz Criollo Especial Extra (1 kg)',
    description: 'Arroz grano largo seleccionado, limpio de impurezas y con excelente cocción desgranada. Disponible al detalle, en compras sueltas desde 10 kg, por Caja x 24 paquetes o por Saco de 55 lb (25 kg).',
    brand: 'Selección Criolla',
    weightContent: '1 kg por paquete (Caja x 24 y Saco 55 lb / 25 kg)',
    expiryDate: '2027-06-30',
    ingredients: '100% Arroz blanco grano largo grado extra pulido.',
    nutritionInfo: 'Por cada 100g: 360 kcal • Carbohidratos 79g • Proteínas 7g • Grasas 0.6g • Libre de gluten.',
    price: 450,
    cost: 320,
    discountStepAmount: 15,
    currency: 'CUP',
    category: 'Víveres y Granos',
    stock: 250,
    image: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=600&q=80',
    imageUrl: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=600&q=80',
    images: [
      'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=600&q=80',
      'https://images.unsplash.com/photo-1536304993881-ff6e9eefa2a6?w=600&q=80'
    ],
    active: true,
    createdAt: NOW,
    packagingOptions: [
      {
        id: 'pack-arroz-caja-24',
        name: 'Caja x 24 paquetes',
        quantity: 24,
        active: true,
        wholesaleTiers: [
          { id: 'tier-caja-1', minPackages: 1, pricePerUnit: 405 },
          { id: 'tier-caja-5', minPackages: 5, pricePerUnit: 385 }
        ]
      },
      {
        id: 'pack-arroz-saco-50',
        name: 'Saco 55 lb (25 kg)',
        quantity: 25,
        active: true,
        wholesaleTiers: [
          { id: 'tier-saco-1', minPackages: 1, pricePerUnit: 400 },
          { id: 'tier-saco-3', minPackages: 3, pricePerUnit: 390 }
        ]
      }
    ],
    wholesaleTiers: [
      { id: 'tier-arroz-vol-10', minPackages: 10, pricePerUnit: 425 },
      { id: 'tier-arroz-vol-20', minPackages: 20, pricePerUnit: 410 }
    ]
  },
  {
    id: CANONICAL_DEMO_PRODUCT_IDS.aceiteGirasol,
    storeId: TRIAL_STORE_ID,
    sku: 'PATI-VIV-002',
    name: 'Aceite Vegetal de Girasol Refinado (1 Litro)',
    description: 'Aceite de girasol 100% refinado y libre de colesterol, sabor neutro ideal para freír, guisos y aderezos en botella PET sellada de 1 Litro o caja de 12 botellas.',
    brand: 'Girasol Oro',
    weightContent: '1 Litro (1000 ml) por botella • Caja x 12 Litros',
    expiryDate: '2027-04-15',
    ingredients: 'Aceite vegetal 100% refinado de semilla de girasol, antioxidante natural (tocoferoles).',
    nutritionInfo: 'Por porción (15 ml): 120 kcal • Grasas totales 14g • Colesterol 0mg • Vitamina E 20%.',
    price: 980,
    cost: 760,
    discountStepAmount: 35,
    currency: 'CUP',
    category: 'Víveres y Granos',
    stock: 120,
    image: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600&q=80',
    imageUrl: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600&q=80',
    images: [
      'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600&q=80',
      'https://images.unsplash.com/photo-1620706857370-e1b9770e8bb1?w=600&q=80'
    ],
    active: true,
    createdAt: NOW,
    packagingOptions: [
      {
        id: 'pack-aceite-caja-12',
        name: 'Caja x 12 Litros',
        quantity: 12,
        active: true,
        wholesaleTiers: [
          { id: 'tier-aceite-caja-1', minPackages: 1, pricePerUnit: 900 },
          { id: 'tier-aceite-caja-3', minPackages: 3, pricePerUnit: 865 }
        ]
      }
    ],
    wholesaleTiers: [
      { id: 'tier-aceite-girasol-5', minPackages: 5, pricePerUnit: 945 },
      { id: 'tier-aceite-girasol-10', minPackages: 10, pricePerUnit: 920 }
    ]
  },
  {
    id: CANONICAL_DEMO_PRODUCT_IDS.aceiteSoya,
    storeId: TRIAL_STORE_ID,
    sku: 'PATI-VIV-010',
    name: 'Aceite Vegetal de Soya Importado (1 Litro)',
    description: 'Aceite vegetal 100% de soya refinado en botella sellada de 1 Litro, alto punto de humo y excelente rendimiento para frituras diarias y cocinas comerciales.',
    brand: 'Soya Selecta',
    weightContent: '1 Litro (1000 ml) por botella • Caja x 12 Litros',
    expiryDate: '2027-05-20',
    ingredients: 'Aceite vegetal 100% de soya refinado, antioxidante BHT/ácido cítrico.',
    nutritionInfo: 'Por porción (15 ml): 120 kcal • Grasas poliinsaturadas 8g • Colesterol 0mg.',
    price: 920,
    cost: 720,
    discountStepAmount: 30,
    currency: 'CUP',
    category: 'Víveres y Granos',
    stock: 96,
    image: 'https://images.unsplash.com/photo-1620706857370-e1b9770e8bb1?w=600&q=80',
    imageUrl: 'https://images.unsplash.com/photo-1620706857370-e1b9770e8bb1?w=600&q=80',
    images: [
      'https://images.unsplash.com/photo-1620706857370-e1b9770e8bb1?w=600&q=80',
      'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600&q=80'
    ],
    active: true,
    createdAt: NOW,
    packagingOptions: [
      {
        id: 'pack-aceite-soya-caja-12',
        name: 'Caja x 12 Litros',
        quantity: 12,
        active: true,
        wholesaleTiers: [
          { id: 'tier-aceite-soya-caja-1', minPackages: 1, pricePerUnit: 855 },
          { id: 'tier-aceite-soya-caja-3', minPackages: 3, pricePerUnit: 825 }
        ]
      }
    ],
    wholesaleTiers: [
      { id: 'tier-aceite-soya-6', minPackages: 6, pricePerUnit: 885 }
    ]
  },
  {
    id: CANONICAL_DEMO_PRODUCT_IDS.frijol,
    storeId: TRIAL_STORE_ID,
    sku: 'PATI-VIV-003',
    name: 'Frijol Negro Seleccionado (Paquete 1 kg)',
    description: 'Frijol negro de cosecha seleccionada, grano brillante, blando y de cocción rápida. Especial para preparar el tradicional potaje espeso y congrí cubano con textura cremosa.',
    brand: 'Campo Alegre',
    weightContent: '1 kg (1000 g) neto',
    expiryDate: '2027-08-20',
    ingredients: '100% Frijol negro seco seleccionado.',
    nutritionInfo: 'Por cada 100g: 339 kcal • Proteínas 21g • Fibra dietética 16g • Hierro y potasio natural.',
    price: 650,
    cost: 480,
    currency: 'CUP',
    category: 'Víveres y Granos',
    stock: 180,
    image: '/frijoles_negros.jpg',
    imageUrl: '/frijoles_negros.jpg',
    images: ['/frijoles_negros.jpg'],
    active: true,
    createdAt: NOW
  },
  {
    id: CANONICAL_DEMO_PRODUCT_IDS.pollo,
    storeId: TRIAL_STORE_ID,
    sku: 'PATI-CAR-001',
    name: 'Pollo Entero Grado A Congelado (Paquete 2 kg)',
    description: 'Pollo entero limpio y eviscerado Grado A, congelado en origen para conservar frescura y jugosidad. Entregado respetando la cadena de frío hasta tu domicilio.',
    brand: 'Granja Selecta',
    weightContent: '2 kg (4.4 lb) aproximado por unidad • Caja x 10 unidades (20 kg)',
    expiryDate: '2026-12-30',
    ingredients: 'Carne de pollo entera 100% natural, sin hormonas añadidas.',
    nutritionInfo: 'Por cada 100g: 215 kcal • Proteína 19g • Grasas 15g • Rico en vitamina B6 y fósforo.',
    price: 1850,
    cost: 1450,
    discountStepAmount: 80,
    currency: 'CUP',
    category: 'Cárnicos y Congelados',
    stock: 75,
    image: 'https://images.unsplash.com/photo-1587593810167-a84920ea0781?w=600&q=80',
    imageUrl: 'https://images.unsplash.com/photo-1587593810167-a84920ea0781?w=600&q=80',
    images: ['https://images.unsplash.com/photo-1587593810167-a84920ea0781?w=600&q=80'],
    active: true,
    createdAt: NOW,
    packagingOptions: [
      {
        id: 'pack-pollo-caja-10',
        name: 'Caja x 10 unidades (20 kg)',
        quantity: 10,
        active: true,
        wholesaleTiers: [
          { id: 'tier-pollo-1', minPackages: 1, pricePerUnit: 1720 },
          { id: 'tier-pollo-2', minPackages: 2, pricePerUnit: 1640 }
        ]
      }
    ]
  },
  {
    id: CANONICAL_DEMO_PRODUCT_IDS.salchichas,
    storeId: TRIAL_STORE_ID,
    sku: 'PATI-CAR-002',
    name: 'Salchichas Tipo Viena (Paquete 8 u)',
    description: 'Paquete sellado al vacío con 8 salchichas tiernas de pollo y cerdo especiadas suavemente. Perfectas para desayunos rápidos, perros calientes y meriendas.',
    brand: 'La Estancia',
    weightContent: '340 g (8 unidades)',
    expiryDate: '2026-11-28',
    ingredients: 'Carne mecánicamente separada de pollo, carne de cerdo, agua, almidón, sal y especias naturales.',
    nutritionInfo: 'Por porción (1 salchicha 42g): 110 kcal • Proteína 5g • Sodio 380mg.',
    price: 320,
    cost: 210,
    currency: 'CUP',
    category: 'Cárnicos y Congelados',
    stock: 140,
    image: 'https://images.unsplash.com/photo-1541544741938-0af808871cc0?w=600&q=80',
    imageUrl: 'https://images.unsplash.com/photo-1541544741938-0af808871cc0?w=600&q=80',
    images: ['https://images.unsplash.com/photo-1541544741938-0af808871cc0?w=600&q=80'],
    active: true,
    createdAt: NOW
  },
  {
    id: CANONICAL_DEMO_PRODUCT_IDS.detergente,
    storeId: TRIAL_STORE_ID,
    sku: 'PATI-ASE-001',
    name: 'Detergente Multiuso Concentrado (Bolsa 1 kg)',
    description: 'Fórmula activa bio-enzimática con agradable aroma floral y alto poder quita grasa. Apto para ropa blanca y de color, lavado a mano o lavadora automática.',
    brand: 'Brisa Pura',
    weightContent: '1 kg (rinde hasta 20 lavadas)',
    ingredients: 'Tensoactivos aniónicos biodegradables, bicarbonato de sodio, enzimas limpiadoras y fragancia floral.',
    price: 490,
    cost: 330,
    currency: 'CUP',
    category: 'Aseo Personal y Hogar',
    stock: 95,
    image: '/detergente_multiuso.jpg',
    imageUrl: '/detergente_multiuso.jpg',
    images: ['/detergente_multiuso.jpg'],
    active: true,
    createdAt: NOW
  },
  {
    id: CANONICAL_DEMO_PRODUCT_IDS.jabon,
    storeId: TRIAL_STORE_ID,
    sku: 'PATI-ASE-002',
    name: 'Jabón de Tocador Cremoso Aloe Vera (125 g)',
    description: 'Jabón de baño hidratante con extracto natural de aloe vera y glicerina vegetal que protege y suaviza todo tipo de piel.',
    brand: 'Sábila Care',
    weightContent: '125 g por pastilla • Paquete x 12 unidades',
    ingredients: 'Palmato de sodio, glicerina vegetal, extracto de Aloe Barbadensis y esencia hipoalergénica.',
    price: 160,
    cost: 95,
    discountStepAmount: 10,
    currency: 'CUP',
    category: 'Aseo Personal y Hogar',
    stock: 200,
    image: '/jabon_bano.jpg',
    imageUrl: '/jabon_bano.jpg',
    images: ['/jabon_bano.jpg'],
    active: true,
    createdAt: NOW,
    packagingOptions: [
      {
        id: 'pack-jabon-pack-12',
        name: 'Paquete x 12 jabones',
        quantity: 12,
        active: true,
        wholesaleTiers: [
          { id: 'tier-jabon-1', minPackages: 1, pricePerUnit: 140 },
          { id: 'tier-jabon-3', minPackages: 3, pricePerUnit: 130 }
        ]
      }
    ]
  },
  {
    id: CANONICAL_DEMO_PRODUCT_IDS.refresco,
    storeId: TRIAL_STORE_ID,
    sku: 'PATI-BEB-001',
    name: 'Refresco en Lata TuKola 355 ml',
    description: 'La auténtica cola cubana refrescante en lata de 355 ml, servida bien fría. El acompañante perfecto para tus comidas familiares, fiestas y días calurosos.',
    brand: 'TuKola (Ciego Montero)',
    weightContent: '355 ml por lata • Caja x 24 latas',
    expiryDate: '2027-03-15',
    ingredients: 'Agua carbonatada, azúcar refino de caña, color caramelo, ácido fosfórico, extractos cítricos y cafeína.',
    nutritionInfo: 'Por lata (355 ml): 148 kcal • Azúcares 37g • Sodio 15mg.',
    price: 220,
    cost: 145,
    discountStepAmount: 15,
    currency: 'CUP',
    category: 'Bebidas y Refrescos',
    stock: 300,
    image: '/tukola_cuba.jpg',
    imageUrl: '/tukola_cuba.jpg',
    images: ['/tukola_cuba.jpg'],
    active: true,
    createdAt: NOW,
    packagingOptions: [
      {
        id: 'pack-refresco-caja-24',
        name: 'Caja x 24 latas',
        quantity: 24,
        active: true,
        wholesaleTiers: [
          { id: 'tier-cola-caja-1', minPackages: 1, pricePerUnit: 195 },
          { id: 'tier-cola-caja-5', minPackages: 5, pricePerUnit: 180 }
        ]
      }
    ]
  },
  {
    id: CANONICAL_DEMO_PRODUCT_IDS.malta,
    storeId: TRIAL_STORE_ID,
    sku: 'PATI-BEB-002',
    name: 'Malta Bucanero Clásica (Botella 330 ml)',
    description: 'Bebida de malta nutritiva y energizante elaborada con cebada malteada tostada, con el sabor clásico cubano ideal para acompañar cualquier comida o merienda.',
    brand: 'Bucanero',
    weightContent: '330 ml (botella / lata)',
    expiryDate: '2027-02-28',
    ingredients: 'Agua purificada, malta de cebada, azúcar de caña, lúpulo y caramelo natural.',
    nutritionInfo: 'Por envase (330 ml): 185 kcal • Carbohidratos 43g • Vitaminas del complejo B.',
    price: 260,
    cost: 175,
    currency: 'CUP',
    category: 'Bebidas y Refrescos',
    stock: 160,
    image: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?w=600&q=80',
    imageUrl: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?w=600&q=80',
    images: ['https://images.unsplash.com/photo-1551024709-8f23befc6f87?w=600&q=80'],
    active: true,
    createdAt: NOW
  }
];

const CANONICAL_PRODUCT_BY_ID = new Map<string, Product>(
  SEEDED_TRIAL_PRODUCTS.map((p) => [p.id, p])
);

const LEGACY_TINY_TIER_PRICES = new Set([
  449, 448, 447, 446, 445, 444, 430, 420, 410, 395, 385, 360,
  975, 970, 930, 890, 800,
  1845, 1840, 1750, 1680,
  157, 154, 145, 135,
  217, 214, 200, 185,
]);

function hasLegacyDemoWholesaleData(prod: Product): boolean {
  const pkgBadQty = Array.isArray(prod.packagingOptions) &&
    prod.packagingOptions.some((pkg) => Number(pkg.quantity) === 23);
  const pkgTinyTier = Array.isArray(prod.packagingOptions) &&
    prod.packagingOptions.some((pkg) =>
      Array.isArray(pkg.wholesaleTiers) &&
      pkg.wholesaleTiers.some((t) => LEGACY_TINY_TIER_PRICES.has(Number(t.pricePerUnit)))
    );
  const looseTinyTier = Array.isArray(prod.wholesaleTiers) &&
    prod.wholesaleTiers.some((t) => LEGACY_TINY_TIER_PRICES.has(Number(t.pricePerUnit)));
  return pkgBadQty || pkgTinyTier || looseTinyTier;
}

/**
 * Unifica los productos del catálogo Demo Oficial (PaTí Vedado):
 * - Reemplaza IDs heredados (prod-arroz-*, prod-aceite-*, prod-aceite-girasol-1l) por los canónicos 1..10
 * - Corrige escalas antiguas de 1%–4% o cantidades desalineadas (ej. saco 23 -> 25) garantizando paridad lista/ficha
 * - Elimina reseñas/ratings ficticios heredados en productos demo
 * - Asegura que existan ambos aceites distintos (Girasol Refinado y Soya Importado de 1 Litro) sin duplicados
 */
export function normalizeOfficialDemoCatalogProducts(
  products: Product[],
  targetStoreId?: string | null
): Product[] {
  if (!Array.isArray(products)) return [];
  const targetIsOfficialDemo = targetStoreId ? isOfficialDemoStoreIdOrSlug(targetStoreId) : false;

  const byCanonicalId = new Map<string, Product>();
  const nonOfficialProducts: Product[] = [];

  for (const raw of products) {
    if (!raw || !raw.id) continue;
    const belongsToOfficialDemo = targetIsOfficialDemo || isOfficialDemoStoreIdOrSlug(raw.storeId);
    if (!belongsToOfficialDemo) {
      nonOfficialProducts.push(raw);
      continue;
    }

    const mappedId = LEGACY_DEMO_PRODUCT_ID_MAP[raw.id] || raw.id;
    const canonicalTemplate = CANONICAL_PRODUCT_BY_ID.get(mappedId);
    const { rating: _r, reviewCount: _rc, ...withoutFakeRating } = raw as any;

    let normalizedProd: Product = {
      ...withoutFakeRating,
      id: mappedId,
      storeId: TRIAL_STORE_ID,
    };

    if (canonicalTemplate) {
      const wasLegacyId = mappedId !== raw.id;
      const needsPricingOrNameSync = wasLegacyId || hasLegacyDemoWholesaleData(raw);
      normalizedProd = {
        ...canonicalTemplate,
        ...normalizedProd,
        name:
          mappedId === CANONICAL_DEMO_PRODUCT_IDS.aceiteGirasol &&
          (raw.name?.includes('Comestible Refinado') || raw.name?.includes('Aceite de Girasol Puro'))
            ? canonicalTemplate.name
            : normalizedProd.name || canonicalTemplate.name,
        description: wasLegacyId ? canonicalTemplate.description : (normalizedProd.description || canonicalTemplate.description),
        price: wasLegacyId ? canonicalTemplate.price : normalizedProd.price,
        stock: typeof normalizedProd.stock === 'number' ? normalizedProd.stock : canonicalTemplate.stock,
        packagingOptions: needsPricingOrNameSync
          ? canonicalTemplate.packagingOptions
          : normalizedProd.packagingOptions,
        wholesaleTiers: needsPricingOrNameSync
          ? canonicalTemplate.wholesaleTiers
          : normalizedProd.wholesaleTiers,
        discountStepAmount: needsPricingOrNameSync
          ? canonicalTemplate.discountStepAmount
          : normalizedProd.discountStepAmount,
      };
    }

    const existing = byCanonicalId.get(normalizedProd.id);
    if (!existing) {
      byCanonicalId.set(normalizedProd.id, normalizedProd);
    } else if (raw.id === normalizedProd.id && !LEGACY_DEMO_PRODUCT_ID_MAP[raw.id]) {
      // Priorizar el ID canónico frente a alias heredados cuando coinciden
      byCanonicalId.set(normalizedProd.id, normalizedProd);
    }
  }

  // Asegurar que la tienda demo oficial tenga su segundo aceite distinto (Soya Importado 1 L) si venía de un snapshot de 9 productos
  if (targetIsOfficialDemo && byCanonicalId.size > 0 && !byCanonicalId.has(CANONICAL_DEMO_PRODUCT_IDS.aceiteSoya)) {
    const soyaTemplate = CANONICAL_PRODUCT_BY_ID.get(CANONICAL_DEMO_PRODUCT_IDS.aceiteSoya);
    if (soyaTemplate) {
      byCanonicalId.set(soyaTemplate.id, soyaTemplate);
    }
  }

  // Ordenar productos demo canónicos 1..10 primero de forma estable
  const demoValues = Array.from(byCanonicalId.values()).sort((a, b) => {
    const idxA = SEEDED_TRIAL_PRODUCTS.findIndex((p) => p.id === a.id);
    const idxB = SEEDED_TRIAL_PRODUCTS.findIndex((p) => p.id === b.id);
    if (idxA >= 0 && idxB >= 0) return idxA - idxB;
    if (idxA >= 0) return -1;
    if (idxB >= 0) return 1;
    return a.name.localeCompare(b.name);
  });

  return [...demoValues, ...nonOfficialProducts];
}
