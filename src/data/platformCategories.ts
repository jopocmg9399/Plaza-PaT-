export interface PlatformCategory {
  id: string;
  name: string;
  description: string;
  iconName: string;
  color: string;
  suggestedKeywords: string[];
}

/**
 * Catálogo General Homogéneo de Categorías de la Plataforma PaTí.
 * Diseñado para estandarizar el comercio minorista y mayorista, optimizar el motor
 * de búsqueda global y la comparación homogénea de precios del mercado.
 */
export const PLATFORM_CATEGORIES: PlatformCategory[] = [
  {
    id: 'plat-cat-viveres',
    name: 'Víveres y Granos',
    description: 'Arroz, frijoles negros/colorados, lentejas, garbanzos, azúcar, sal, harinas, pastas y cereales secos.',
    iconName: 'Package',
    color: '#d97706', // amber-600
    suggestedKeywords: ['arroz', 'frijol', 'frijoles', 'lenteja', 'garbanzo', 'azucar', 'sal', 'harina', 'espagueti', 'codito', 'pasta', 'cereal', 'avena', 'maiz'],
  },
  {
    id: 'plat-cat-aceites',
    name: 'Aceites y Mantecas',
    description: 'Aceite vegetal, girasol, soya, maíz, aceite de oliva, manteca de cerdo y margarina.',
    iconName: 'Droplets',
    color: '#ca8a04', // yellow-600
    suggestedKeywords: ['aceite', 'giracol', 'soya', 'oliva', 'manteca', 'margarina', 'grasa', 'oleo'],
  },
  {
    id: 'plat-cat-carnicos',
    name: 'Cárnicos y Embutidos',
    description: 'Pollo fresco/congelado, cerdo, res, picadillo mixto/res, salchichas, jamón vicky/pierna, mortadella y tocino.',
    iconName: 'Drumstick',
    color: '#e11d48', // rose-600
    suggestedKeywords: ['pollo', 'muslo', 'pechuga', 'cerdo', 'carne', 'res', 'picadillo', 'salchicha', 'perrito', 'jamon', 'mortadella', 'chorizo', 'tocino', 'costilla', 'chuleta'],
  },
  {
    id: 'plat-cat-pescados',
    name: 'Pescados y Mariscos',
    description: 'Pescado entero, filetes de tilapia/basa congelados, atún enlatado, sardinas y mariscos.',
    iconName: 'Fish',
    color: '#0284c7', // sky-600
    suggestedKeywords: ['pescado', 'atun', 'sardina', 'tilapia', 'basa', 'marisco', 'camaron', 'filete', 'conserva'],
  },
  {
    id: 'plat-cat-lacteos',
    name: 'Lácteos y Huevos',
    description: 'Leche en polvo entera/descremada, leche condensada, quesos blanco/gouda, mantequilla, yogur y huevos frescos.',
    iconName: 'Milk',
    color: '#2563eb', // blue-600
    suggestedKeywords: ['leche', 'queso', 'huevo', 'huevos', 'yogur', 'mantequilla', 'condensada', 'evaporada', 'polvo', 'crema', 'gouda'],
  },
  {
    id: 'plat-cat-aseo-personal',
    name: 'Aseo Personal y Belleza',
    description: 'Jabón de baño, champú, acondicionador, pasta dental, desodorantes, toallas sanitarias y afeitado.',
    iconName: 'Sparkles',
    color: '#059669', // emerald-600
    suggestedKeywords: ['jabon', 'shampoo', 'champu', 'colgate', 'dental', 'pasta', 'desodorante', 'toalla', 'sanitaria', 'afeitadora', 'crema', 'locion', 'perfume', 'talco'],
  },
  {
    id: 'plat-cat-limpieza-hogar',
    name: 'Limpieza del Hogar',
    description: 'Detergente en polvo y líquido, cloro/lejía, desinfectante aromático, lavavajillas y esponjas.',
    iconName: 'Waves',
    color: '#0891b2', // cyan-600
    suggestedKeywords: ['detergente', 'cloro', 'lejia', 'desinfectante', 'lavavajillas', 'esponja', 'fregado', 'suavizante', 'ambientador', 'bayetilla', 'jabonera'],
  },
  {
    id: 'plat-cat-bebidas',
    name: 'Bebidas y Refrescos',
    description: 'Refrescos en lata y pomo, maltas clásicas, jugos naturales, néctares y agua mineral embotellada.',
    iconName: 'GlassWater',
    color: '#0d9488', // teal-600
    suggestedKeywords: ['refresco', 'malta', 'jugo', 'nectar', 'agua', 'soda', 'cola', 'naranja', 'limonada', 'bebida', 'hidratante'],
  },
  {
    id: 'plat-cat-cervezas-licores',
    name: 'Cervezas, Vinos y Licores',
    description: 'Cervezas nacionales (Cristal, Bucanero) e importadas, ron cubano, vinos tintos/blancos y licores.',
    iconName: 'Wine',
    color: '#7c3aed', // violet-600
    suggestedKeywords: ['cerveza', 'cristal', 'bucanero', 'heineken', 'ron', 'havana', 'santiago', 'vino', 'licor', 'whisky', 'vodka', 'sidra'],
  },
  {
    id: 'plat-cat-cafe-infusiones',
    name: 'Café, Té e Infusiones',
    description: 'Café tostado y molido cubano, café en grano, café instantáneo, té negro/verde e infusiones naturales.',
    iconName: 'Coffee',
    color: '#c2410c', // orange-700
    suggestedKeywords: ['cafe', 'serrano', 'turquino', 'arriero', 'cubita', 'nescafe', 'infusion', 'te', 'manzanilla', 'tilo'],
  },
  {
    id: 'plat-cat-panaderia',
    name: 'Panadería y Galletas',
    description: 'Pan de molde, galletas dulces rellenas, galletas de soda y sal, tostadas, panqué y repostería.',
    iconName: 'Croissant',
    color: '#b45309', // amber-700
    suggestedKeywords: ['pan', 'galleta', 'galletas', 'tostada', 'bizcocho', 'panque', 'dulce', 'croissant', 'pastel'],
  },
  {
    id: 'plat-cat-snacks-confiteria',
    name: 'Snacks, Confitería y Dulces',
    description: 'Chocolates, bombones, caramelos surtidos, papitas fritas, platanitos, maní salado y confites.',
    iconName: 'Candy',
    color: '#db2777', // pink-600
    suggestedKeywords: ['chocolate', 'bombom', 'caramelo', 'dulce', 'papita', 'platanito', 'mani', 'chicle', 'turron', 'snack'],
  },
  {
    id: 'plat-cat-condimentos-salsas',
    name: 'Condimentos, Salsas y Especias',
    description: 'Puré y salsa de tomate, kétchup, mayonesa, mostaza, sazonadores completos, vinagre, ajo y comino.',
    iconName: 'Flame',
    color: '#dc2626', // red-600
    suggestedKeywords: ['pure', 'tomate', 'ketchup', 'mayonesa', 'mostaza', 'sazon', 'vinagre', 'especias', 'comino', 'oregano', 'caldo', 'soya'],
  },
  {
    id: 'plat-cat-frutas-vegetales',
    name: 'Frutas, Viandas y Vegetales',
    description: 'Plátanos vianda/burro, yuca, malanga, boniato, cebolla, cabezas de ajo, tomates y frutas frescas de estación.',
    iconName: 'Apple',
    color: '#65a30d', // lime-600
    suggestedKeywords: ['platano', 'yuca', 'malanga', 'boniato', 'cebolla', 'ajo', 'tomate', 'fruta', 'pimiento', 'aguacate', 'limon', 'vianda'],
  },
  {
    id: 'plat-cat-ferreteria',
    name: 'Ferretería y Construcción',
    description: 'Herramientas manuales y eléctricas, tornillos, clavos, candados, cerraduras, brochas, pinturas y cemento.',
    iconName: 'Wrench',
    color: '#57534e', // stone-600
    suggestedKeywords: ['ferreteria', 'herramienta', 'tornillo', 'clavo', 'candado', 'cerradura', 'brocha', 'pintura', 'cemento', 'disco', 'martillo'],
  },
  {
    id: 'plat-cat-electricidad',
    name: 'Electricidad e Iluminación',
    description: 'Bombillos LED recargables y estándar, cables eléctricos, tomacorrientes, interruptores, extensiones y cinta aislante.',
    iconName: 'Zap',
    color: '#f59e0b', // amber-500
    suggestedKeywords: ['bombillo', 'led', 'cable', 'tomacorriente', 'enchufe', 'extension', 'interruptor', 'lampara', 'recargable', 'cinta'],
  },
  {
    id: 'plat-cat-electrodomesticos',
    name: 'Electrodomésticos y Hogar',
    description: 'Ollas arroceras y de presión, batidoras, ventiladores recargables, cafeteras eléctricas, sartenes y vajillas.',
    iconName: 'Tv',
    color: '#475569', // slate-600
    suggestedKeywords: ['olla', 'arrocera', 'presion', 'batidora', 'ventilador', 'cafetera', 'sarten', 'plancha', 'fogón', 'cocina', 'electrodomestico'],
  },
  {
    id: 'plat-cat-tecnologia',
    name: 'Tecnología y Telefonía',
    description: 'Cables tipo C y Lightning, cargadores rápidos, audífonos bluetooth, micas de hidrogel, baterías y memorias USB.',
    iconName: 'Smartphone',
    color: '#8b5cf6', // violet-500
    suggestedKeywords: ['celular', 'cargador', 'cable', 'audifono', 'usb', 'memoria', 'microsd', 'powerbank', 'funda', 'mica', 'bluetooth'],
  },
  {
    id: 'plat-cat-automotriz',
    name: 'Automotriz y Motos',
    description: 'Neumáticos de moto y auto, cámaras de aire, aceites de motor 2T/4T, cascos protectores, bujías y luces.',
    iconName: 'Bike',
    color: '#52525b', // zinc-600
    suggestedKeywords: ['moto', 'neumatico', 'goma', 'camara', 'aceite', 'motor', 'casco', 'bujia', 'bombillo', 'freno', 'repuesto'],
  },
  {
    id: 'plat-cat-mascotas',
    name: 'Mascotas y Veterinaria',
    description: 'Alimento balanceado para perros y gatos, champú antipulgas, comederos, collares y accesorios de mascotas.',
    iconName: 'Dog',
    color: '#ea580c', // orange-600
    suggestedKeywords: ['mascota', 'perro', 'gato', 'pienso', 'alimento', 'antipulgas', 'collar', 'correa', 'veterinaria'],
  },
  {
    id: 'plat-cat-farmacia',
    name: 'Farmacia y Bienestar',
    description: 'Vitaminas, suplementos, alcohol antiséptico, algodón, gasas, curitas, termómetros y productos de primeros auxilios.',
    iconName: 'HeartPulse',
    color: '#10b981', // emerald-500
    suggestedKeywords: ['farmacia', 'vitamina', 'alcohol', 'gasas', 'curita', 'algodon', 'termometro', 'primeros', 'auxilios', 'remedio'],
  },
  {
    id: 'plat-cat-ropa-textil',
    name: 'Ropa, Calzado y Textiles',
    description: 'Ropa básica, calzado cómodo, chancletas, medias, juegos de sábanas, toallas de baño y cortinas.',
    iconName: 'Shirt',
    color: '#4f46e5', // indigo-600
    suggestedKeywords: ['ropa', 'zapato', 'calzado', 'chancleta', 'media', 'sabana', 'toalla', 'pantalon', 'pullover', 'camisa'],
  }
];

/**
 * Busca o sugiere la categoría oficial de la plataforma para un texto dado (nombre de producto o categoría libre).
 */
export function matchPlatformCategory(text: string): PlatformCategory | null {
  if (!text || !text.trim()) return null;
  const clean = text.toLowerCase().trim();

  // 1. Coincidencia exacta o parcial de nombre
  const exact = PLATFORM_CATEGORIES.find(
    c => c.name.toLowerCase() === clean || clean.includes(c.name.toLowerCase()) || c.name.toLowerCase().includes(clean)
  );
  if (exact) return exact;

  // 2. Coincidencia por palabras clave
  const byKeyword = PLATFORM_CATEGORIES.find(c =>
    c.suggestedKeywords.some(kw => clean.includes(kw.toLowerCase()))
  );
  return byKeyword || null;
}
