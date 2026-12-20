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
    suggestedKeywords: ['arroz', 'frijol', 'frijoles', 'alubia', 'lenteja', 'garbanzo', 'azucar', 'sal', 'harina', 'espagueti', 'espaguetis', 'codito', 'fideo', 'macarron', 'pasta', 'cereal', 'avena', 'maiz', 'chicharo', 'sémola', 'semola', 'maicena', 'gelatina'],
  },
  {
    id: 'plat-cat-aceites',
    name: 'Aceites y Mantecas',
    description: 'Aceite vegetal, girasol, soya, maíz, aceite de oliva, manteca de cerdo y margarina.',
    iconName: 'Droplets',
    color: '#ca8a04', // yellow-600
    suggestedKeywords: ['aceite', 'girasol', 'vegetal', 'soya', 'oliva', 'manteca', 'margarina', 'oleo', 'comestible'],
  },
  {
    id: 'plat-cat-carnicos',
    name: 'Cárnicos y Embutidos',
    description: 'Pollo fresco/congelado, cerdo, res, picadillo mixto/res, salchichas, jamón vicky/pierna, mortadella y tocino.',
    iconName: 'Drumstick',
    color: '#e11d48', // rose-600
    suggestedKeywords: ['pollo', 'muslo', 'pechuga', 'alitas', 'alas', 'cerdo', 'puerco', 'lomo', 'carne', 'res', 'picadillo', 'salchicha', 'salchichon', 'perrito', 'jamon', 'mortadela', 'mortadella', 'chorizo', 'tocino', 'tocineta', 'costilla', 'chuleta', 'pavo', 'embutido', 'hamburguesa', 'bistec', 'masas'],
  },
  {
    id: 'plat-cat-pescados',
    name: 'Pescados y Mariscos',
    description: 'Pescado entero, filetes de tilapia/basa congelados, atún enlatado, sardinas y mariscos.',
    iconName: 'Fish',
    color: '#0284c7', // sky-600
    suggestedKeywords: ['pescado', 'atun', 'sardina', 'tilapia', 'basa', 'marisco', 'camaron', 'langosta', 'pulpo', 'calamar', 'bacalao', 'filete', 'merluza', 'claria', 'tenca'],
  },
  {
    id: 'plat-cat-lacteos',
    name: 'Lácteos y Huevos',
    description: 'Leche en polvo entera/descremada, leche condensada, quesos blanco/gouda, mantequilla, yogur y huevos frescos.',
    iconName: 'Milk',
    color: '#2563eb', // blue-600
    suggestedKeywords: ['leche', 'queso', 'huevo', 'huevos', 'yogur', 'yogurt', 'mantequilla', 'condensada', 'evaporada', 'gouda', 'mozzarella', 'cheddar', 'lacteo', 'natilla', 'carton'],
  },
  {
    id: 'plat-cat-aseo-personal',
    name: 'Aseo Personal y Belleza',
    description: 'Jabón de baño, champú, acondicionador, pasta dental, desodorantes, toallas sanitarias y afeitado.',
    iconName: 'Sparkles',
    color: '#059669', // emerald-600
    suggestedKeywords: ['jabon', 'shampoo', 'champu', 'acondicionador', 'colgate', 'dental', 'cepillo', 'desodorante', 'antitranspirante', 'sanitaria', 'sanitarias', 'afeitadora', 'cuchilla', 'locion', 'perfume', 'colonia', 'talco', 'tinte', 'maquillaje', 'labial', 'rimel', 'esmalte', 'panal', 'panales', 'pamper', 'toallita', 'toallitas', 'higienico', 'crema', 'hidratante', 'shaving'],
  },
  {
    id: 'plat-cat-limpieza-hogar',
    name: 'Limpieza del Hogar',
    description: 'Detergente en polvo y líquido, cloro/lejía, desinfectante aromático, lavavajillas y esponjas.',
    iconName: 'Waves',
    color: '#0891b2', // cyan-600
    suggestedKeywords: ['detergente', 'cloro', 'lejia', 'desinfectante', 'lavavajillas', 'lavaplatos', 'esponja', 'fregado', 'fregona', 'suavizante', 'ambientador', 'bayetilla', 'escoba', 'trapeador', 'cubo', 'limpiador', 'limpieza', 'servilleta', 'servilletas', 'aluminio', 'nylon'],
  },
  {
    id: 'plat-cat-bebidas',
    name: 'Bebidas y Refrescos',
    description: 'Refrescos en lata y pomo, maltas clásicas, jugos naturales, néctares y agua mineral embotellada.',
    iconName: 'GlassWater',
    color: '#0d9488', // teal-600
    suggestedKeywords: ['refresco', 'malta', 'jugo', 'nectar', 'agua', 'soda', 'cola', 'cocacola', 'pepsi', 'fanta', 'sprite', 'limonada', 'bebida', 'hidratante', 'energizante', 'redbull', 'monster', 'gatorade', 'kermato'],
  },
  {
    id: 'plat-cat-cervezas-licores',
    name: 'Cervezas, Vinos y Licores',
    description: 'Cervezas nacionales (Cristal, Bucanero) e importadas, ron cubano, vinos tintos/blancos y licores.',
    iconName: 'Wine',
    color: '#7c3aed', // violet-600
    suggestedKeywords: ['cerveza', 'cristal', 'bucanero', 'heineken', 'corona', 'presidente', 'ron', 'havana', 'santiago', 'vino', 'licor', 'whisky', 'whiskey', 'vodka', 'ginebra', 'tequila', 'sidra', 'aguardiente', 'espumante'],
  },
  {
    id: 'plat-cat-cafe-infusiones',
    name: 'Café, Té e Infusiones',
    description: 'Café tostado y molido cubano, café en grano, café instantáneo, té negro/verde e infusiones naturales.',
    iconName: 'Coffee',
    color: '#c2410c', // orange-700
    suggestedKeywords: ['cafe', 'serrano', 'turquino', 'arriero', 'cubita', 'nescafe', 'expreso', 'espresso', 'cappuccino', 'infusion', 'te', 'manzanilla', 'tilo', 'hierba', 'cacao'],
  },
  {
    id: 'plat-cat-panaderia',
    name: 'Panadería y Galletas',
    description: 'Pan de molde, galletas dulces rellenas, galletas de soda y sal, tostadas, panqué y repostería.',
    iconName: 'Croissant',
    color: '#b45309', // amber-700
    suggestedKeywords: ['pan', 'galleta', 'galletas', 'tostada', 'bizcocho', 'panque', 'cake', 'croissant', 'pastel', 'panetela', 'magdalena', 'muffin', 'barquillo', 'sorbeto', 'saltines'],
  },
  {
    id: 'plat-cat-snacks-confiteria',
    name: 'Snacks, Confitería y Dulces',
    description: 'Chocolates, bombones, caramelos surtidos, papitas fritas, platanitos, maní salado y confites.',
    iconName: 'Candy',
    color: '#db2777', // pink-600
    suggestedKeywords: ['chocolate', 'bombon', 'bombones', 'caramelo', 'caramelos', 'confite', 'confites', 'dulce', 'papita', 'papitas', 'platanito', 'platanitos', 'mani', 'chicle', 'turron', 'snack', 'snacks', 'pelly', 'nutella', 'gomita', 'gomitas', 'paleta'],
  },
  {
    id: 'plat-cat-condimentos-salsas',
    name: 'Condimentos, Salsas y Especias',
    description: 'Puré y salsa de tomate, kétchup, mayonesa, mostaza, sazonadores completos, vinagre, ajo y comino.',
    iconName: 'Flame',
    color: '#dc2626', // red-600
    suggestedKeywords: ['pure', 'salsa', 'ketchup', 'catsup', 'mayonesa', 'mostaza', 'sazon', 'sazonador', 'vinagre', 'especia', 'especias', 'comino', 'oregano', 'caldo', 'consome', 'adobo', 'pimienta', 'curcuma', 'pimenton', 'cubito', 'aceituna', 'alcaparra'],
  },
  {
    id: 'plat-cat-frutas-vegetales',
    name: 'Frutas, Viandas y Vegetales',
    description: 'Plátanos vianda/burro, yuca, malanga, boniato, cebolla, cabezas de ajo, tomates y frutas frescas de estación.',
    iconName: 'Apple',
    color: '#65a30d', // lime-600
    suggestedKeywords: ['platano', 'yuca', 'malanga', 'boniato', 'papa', 'papas', 'cebolla', 'ajo', 'tomate', 'fruta', 'frutas', 'pimiento', 'aji', 'aguacate', 'limon', 'vianda', 'viandas', 'vegetal', 'vegetales', 'zanahoria', 'pepino', 'lechuga', 'col', 'calabaza', 'mango', 'guayaba', 'papaya', 'pina', 'manzana', 'pera', 'uva', 'fresa', 'melon', 'naranja', 'mandarina'],
  },
  {
    id: 'plat-cat-ferreteria',
    name: 'Ferretería y Construcción',
    description: 'Herramientas manuales y eléctricas, tornillos, clavos, candados, cerraduras, brochas, pinturas y cemento.',
    iconName: 'Wrench',
    color: '#57534e', // stone-600
    suggestedKeywords: ['ferreteria', 'herramienta', 'herramientas', 'tornillo', 'clavo', 'candado', 'cerradura', 'llave', 'brocha', 'rodillo', 'pintura', 'cemento', 'disco', 'martillo', 'taladro', 'pulidora', 'alicate', 'destornillador', 'sierra', 'manguera', 'tubo', 'pvc', 'grifo', 'silicona', 'pegamento', 'masilla', 'cemento'],
  },
  {
    id: 'plat-cat-electricidad',
    name: 'Electricidad e Iluminación',
    description: 'Bombillos LED recargables y estándar, cables eléctricos, tomacorrientes, interruptores, extensiones y cinta aislante.',
    iconName: 'Zap',
    color: '#f59e0b', // amber-500
    suggestedKeywords: ['bombillo', 'bombillos', 'led', 'foco', 'reflector', 'linterna', 'cable', 'tomacorriente', 'enchufe', 'extension', 'regleta', 'interruptor', 'breaker', 'lampara', 'solar', 'inversor', 'generador', 'regulador', 'protector', 'voltaje', 'bateria', 'cinta aislante'],
  },
  {
    id: 'plat-cat-electrodomesticos',
    name: 'Electrodomésticos y Hogar',
    description: 'Ollas arroceras y de presión, batidoras, ventiladores recargables, cafeteras eléctricas, sartenes y vajillas.',
    iconName: 'Tv',
    color: '#475569', // slate-600
    suggestedKeywords: ['olla', 'arrocera', 'presion', 'reina', 'batidora', 'licuadora', 'ventilador', 'abanico', 'cafetera', 'sarten', 'plancha', 'fogon', 'estufa', 'horno', 'microondas', 'freidora', 'airfryer', 'tostadora', 'refrigerador', 'nevera', 'freezer', 'congelador', 'lavadora', 'split', 'aire acondicionado', 'televisor', 'tv', 'vajilla', 'termo', 'caldero', 'cacerola', 'cazuela', 'cubierto', 'plato', 'vaso', 'electrodomestico'],
  },
  {
    id: 'plat-cat-tecnologia',
    name: 'Tecnología y Telefonía',
    description: 'Cables tipo C y Lightning, cargadores rápidos, audífonos bluetooth, micas de hidrogel, baterías y memorias USB.',
    iconName: 'Smartphone',
    color: '#8b5cf6', // violet-500
    suggestedKeywords: ['celular', 'telefono', 'smartphone', 'iphone', 'samsung', 'xiaomi', 'redmi', 'tablet', 'ipad', 'laptop', 'computadora', 'monitor', 'teclado', 'mouse', 'cargador', 'audifono', 'audifonos', 'auricular', 'auriculares', 'airpods', 'bocina', 'parlante', 'usb', 'memoria', 'microsd', 'pendrive', 'powerbank', 'funda', 'cover', 'mica', 'bluetooth', 'smartwatch', 'reloj', 'router', 'wifi'],
  },
  {
    id: 'plat-cat-automotriz',
    name: 'Automotriz y Motos',
    description: 'Neumáticos de moto y auto, cámaras de aire, aceites de motor 2T/4T, cascos protectores, bujías y luces.',
    iconName: 'Bike',
    color: '#52525b', // zinc-600
    suggestedKeywords: ['moto', 'motorina', 'moped', 'bicicleta', 'auto', 'carro', 'neumatico', 'llanta', 'goma', 'camara', 'casco', 'bujia', 'freno', 'pastilla', 'repuesto', 'cadena', 'amortiguador', 'espejo', 'lubricante', '2t', '4t', 'refrigerante', 'automotriz', 'bateria carro'],
  },
  {
    id: 'plat-cat-mascotas',
    name: 'Mascotas y Veterinaria',
    description: 'Alimento balanceado para perros y gatos, champú antipulgas, comederos, collares y accesorios de mascotas.',
    iconName: 'Dog',
    color: '#ea580c', // orange-600
    suggestedKeywords: ['mascota', 'mascotas', 'perro', 'perros', 'gato', 'gatos', 'cachorro', 'pienso', 'antipulgas', 'collar', 'correa', 'comedero', 'veterinaria', 'arena gato'],
  },
  {
    id: 'plat-cat-farmacia',
    name: 'Farmacia y Bienestar',
    description: 'Vitaminas, suplementos, alcohol antiséptico, algodón, gasas, curitas, termómetros y productos de primeros auxilios.',
    iconName: 'HeartPulse',
    color: '#10b981', // emerald-500
    suggestedKeywords: ['farmacia', 'vitamina', 'vitaminas', 'suplemento', 'suplementos', 'colageno', 'omega', 'alcohol', 'gasas', 'gasa', 'curita', 'curitas', 'algodon', 'termometro', 'oximetro', 'tensiometro', 'auxilios', 'remedio', 'medicamento', 'analgesico', 'ibuprofeno', 'paracetamol', 'jarabe', 'suero', 'pomada', 'antiseptico', 'mascarilla', 'jeringuilla', 'vendas', 'bloqueador'],
  },
  {
    id: 'plat-cat-ropa-textil',
    name: 'Ropa, Calzado y Textiles',
    description: 'Ropa básica, calzado cómodo, chancletas, medias, juegos de sábanas, toallas de baño y cortinas.',
    iconName: 'Shirt',
    color: '#4f46e5', // indigo-600
    suggestedKeywords: ['ropa', 'zapato', 'zapatos', 'zapatilla', 'zapatillas', 'tenis', 'calzado', 'sandalia', 'sandalias', 'chancleta', 'chancletas', 'bota', 'botas', 'media', 'medias', 'calcetin', 'calcetines', 'sabana', 'sabanas', 'edredon', 'colcha', 'almohada', 'colchon', 'cortina', 'cortinas', 'pantalon', 'jeans', 'short', 'pullover', 'camisa', 'camiseta', 'blusa', 'vestido', 'falda', 'chaqueta', 'abrigo', 'licra', 'boxer', 'intima', 'sostén', 'sosten', 'gorra', 'bolso', 'cartera', 'mochila', 'maleta'],
  }
];

function normalizeCategoryText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function countWholeWordMatches(normalizedText: string, keyword: string): number {
  if (!normalizedText || !keyword) return 0;
  const kw = normalizeCategoryText(keyword);
  if (!kw) return 0;
  // Permitir coincidencia de palabra completa o plural español simple (s / es)
  const pattern = kw.includes(' ')
    ? new RegExp(`(?:^|\\s)${escapeRegExp(kw)}(?:$|\\s)`, 'g')
    : new RegExp(`(?:^|\\s)${escapeRegExp(kw)}(?:s|es)?(?:$|\\s)`, 'g');
  const matches = normalizedText.match(pattern);
  return matches ? matches.length : 0;
}

// Reglas de desambiguación de alta prioridad para frases compuestas frecuentes en Cuba
const COMPOUND_CATEGORY_RULES: Array<{ phrases: string[]; categoryId: string; weight: number }> = [
  { phrases: ['pasta dental', 'pasta de dientes', 'crema dental', 'cepillo dental', 'enjuague bucal', 'hilo dental', 'jabon de bano', 'jabon de tocador', 'papel higienico', 'toalla sanitaria', 'toallas sanitarias', 'toalla humeda', 'toallitas humedas', 'crema facial', 'crema corporal', 'crema de manos', 'crema de peinar', 'crema hidratante', 'desodorante roll on'], categoryId: 'plat-cat-aseo-personal', weight: 14 },
  { phrases: ['aceite de motor', 'aceite motor', 'aceite 2t', 'aceite 4t', 'aceite sintetico', 'aceite transmision', 'aceite hidraulico', 'aceite frenos', 'bateria de moto', 'bateria de carro', 'neumatico de moto', 'camara de moto', 'goma de moto', 'casco de moto'], categoryId: 'plat-cat-automotriz', weight: 16 },
  { phrases: ['aceite vegetal', 'aceite de girasol', 'aceite girasol', 'aceite de soya', 'aceite soya', 'aceite de oliva', 'aceite de maiz', 'manteca de cerdo'], categoryId: 'plat-cat-aceites', weight: 14 },
  { phrases: ['toalla de bano', 'toalla de playa', 'toalla de mano', 'toalla facial', 'juego de sabanas', 'juegos de sabanas', 'juego de toallas', 'ropa interior', 'traje de bano'], categoryId: 'plat-cat-ropa-textil', weight: 14 },
  { phrases: ['olla arrocera', 'olla de presion', 'olla reina', 'olla multifuncion', 'cafetera electrica', 'cafetera italiana', 'plancha de ropa', 'plancha de vapor', 'ventilador recargable', 'ventilador de pie', 'ventilador de mesa', 'ventilador de techo', 'ventilador de pedestal', 'abanico recargable', 'batidora de mano', 'batidora de vaso', 'cocina de induccion', 'fogon electrico', 'fogon de gas', 'aire acondicionado'], categoryId: 'plat-cat-electrodomesticos', weight: 16 },
  { phrases: ['panel solar', 'paneles solares', 'kit solar', 'lampara solar', 'lampara recargable', 'bombillo recargable', 'bombillo led', 'foco led', 'tira led', 'cinta aislante', 'estacion de energia', 'protector de voltaje'], categoryId: 'plat-cat-electricidad', weight: 14 },
  { phrases: ['pure de tomate', 'salsa de tomate', 'salsa soya', 'salsa de soya', 'salsa china', 'salsa inglesa', 'salsa bbq', 'sazon completo', 'cubito de pollo', 'cubito maggi', 'caldo de pollo', 'caldo de res'], categoryId: 'plat-cat-condimentos-salsas', weight: 14 },
  { phrases: ['jabon de lavar', 'detergente liquido', 'detergente en polvo', 'papel aluminio', 'papel de aluminio', 'papel cocina', 'papel toalla', 'bolsa de basura', 'bolsas de basura'], categoryId: 'plat-cat-limpieza-hogar', weight: 14 },
  { phrases: ['cable tipo c', 'cable usb', 'cable lightning', 'cargador rapido', 'cargador tipo c', 'cargador iphone', 'audifonos bluetooth', 'bocina bluetooth', 'memoria usb', 'tarjeta microsd', 'funda de telefono', 'mica de hidrogel', 'power bank'], categoryId: 'plat-cat-tecnologia', weight: 15 },
  { phrases: ['leche en polvo', 'leche condensada', 'leche evaporada', 'queso gouda', 'queso blanco', 'queso crema', 'queso mozzarella', 'carton de huevos'], categoryId: 'plat-cat-lacteos', weight: 14 },
  { phrases: ['alimento para perro', 'alimento para gato', 'comida para perro', 'comida para gato', 'comida de perro', 'comida de gato', 'champu antipulgas', 'collar antipulgas', 'arena para gato'], categoryId: 'plat-cat-mascotas', weight: 15 },
  { phrases: ['cafe molido', 'cafe en grano', 'cafe instantaneo', 'cafe tostado', 'te verde', 'te negro', 'te de manzanilla'], categoryId: 'plat-cat-cafe-infusiones', weight: 14 },
  { phrases: ['picadillo de pollo', 'picadillo de res', 'picadillo mixto', 'pechuga de pollo', 'muslo de pollo', 'cuarto de muslo', 'pierna de cerdo', 'lomo de cerdo', 'carne de res', 'carne de cerdo', 'jamon vicky', 'jamon pierna', 'caja de pollo', 'paquete de salchichas'], categoryId: 'plat-cat-carnicos', weight: 14 },
  { phrases: ['atun en lata', 'atun enlatado', 'sardina en lata', 'filete de pescado', 'filete de tilapia', 'filete de basa', 'camaron pelado'], categoryId: 'plat-cat-pescados', weight: 14 },
  { phrases: ['galleta de sal', 'galleta dulce', 'galletas de soda', 'galletas maria', 'pan de molde', 'pan suave'], categoryId: 'plat-cat-panaderia', weight: 14 },
  { phrases: ['alcohol antiseptico', 'primeros auxilios', 'suero oral', 'vitamina c', 'complejo b', 'bloqueador solar', 'protector solar'], categoryId: 'plat-cat-farmacia', weight: 14 },
];

/**
 * Busca o sugiere la categoría oficial de la plataforma para un producto o categoría libre.
 * Prioriza coincidencias exactas de categoría, frases compuestas de desambiguación y palabras
 * completas sin acentos, ponderando el nombre del producto (4x) sobre la descripción (1x).
 */
export function matchPlatformCategory(primaryText: string, secondaryText = ''): PlatformCategory | null {
  const normPrimary = normalizeCategoryText(primaryText);
  const normSecondary = normalizeCategoryText(secondaryText);
  if (!normPrimary && !normSecondary) return null;

  // 1. Coincidencia exacta con el nombre de una categoría oficial (evita falsos positivos con textos cortos)
  if (normPrimary.length >= 4) {
    const exact = PLATFORM_CATEGORIES.find((c) => {
      const catNorm = normalizeCategoryText(c.name);
      return catNorm === normPrimary || (normPrimary.length >= 8 && normPrimary.includes(catNorm));
    });
    if (exact) return exact;
  }

  const scores = new Map<string, number>();
  const addScore = (catId: string, pts: number) => {
    if (pts <= 0) return;
    scores.set(catId, (scores.get(catId) || 0) + pts);
  };

  // 2. Frases compuestas de desambiguación (máxima prioridad)
  for (const rule of COMPOUND_CATEGORY_RULES) {
    for (const phrase of rule.phrases) {
      if (normPrimary && countWholeWordMatches(normPrimary, phrase) > 0) {
        addScore(rule.categoryId, rule.weight * 3);
      } else if (normSecondary && countWholeWordMatches(normSecondary, phrase) > 0) {
        addScore(rule.categoryId, rule.weight);
      }
    }
  }

  // 3. Puntuación ponderada por palabras clave completas (sin falsos substrings como "sal" en "salchicha" o "res" en "colores")
  for (const cat of PLATFORM_CATEGORIES) {
    const catNorm = normalizeCategoryText(cat.name);
    if (normPrimary.length >= 4 && countWholeWordMatches(normPrimary, catNorm) > 0) {
      addScore(cat.id, 20);
    }
    if (normSecondary.length >= 4 && countWholeWordMatches(normSecondary, catNorm) > 0) {
      addScore(cat.id, 6);
    }

    for (const kw of cat.suggestedKeywords) {
      const kwNorm = normalizeCategoryText(kw);
      if (!kwNorm) continue;
      // Palabras muy cortas (<=2 chars como "te", "tv", "2t") solo puntúan fuerte en el nombre principal
      const kwWeight = kwNorm.length <= 2 ? 2 : Math.min(6, Math.max(3, Math.ceil(kwNorm.length / 2)));

      const primaryHits = normPrimary ? countWholeWordMatches(normPrimary, kwNorm) : 0;
      if (primaryHits > 0) {
        addScore(cat.id, kwWeight * 4 * Math.min(2, primaryHits));
      }

      if (kwNorm.length >= 3 && normSecondary) {
        const secondaryHits = countWholeWordMatches(normSecondary, kwNorm);
        if (secondaryHits > 0) {
          addScore(cat.id, kwWeight * Math.min(2, secondaryHits));
        }
      }
    }
  }

  let bestCat: PlatformCategory | null = null;
  let bestScore = 0;
  for (const cat of PLATFORM_CATEGORIES) {
    const score = scores.get(cat.id) || 0;
    if (score > bestScore) {
      bestScore = score;
      bestCat = cat;
    }
  }

  return bestScore > 0 ? bestCat : null;
}
