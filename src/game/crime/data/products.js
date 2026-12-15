/* Fictieve productcatalogus. Alle producten, eenheden, recepten en prijzen zijn
   verzonnen spelmechanieken zonder link met echte stoffen of bereidingswijzen. */

export const PRODUCT_CATEGORIES = ['groen', 'paars', 'blauw', 'neon', 'wit', 'rood', 'nacht', 'goud'];

export const PRODUCTS = [
  {
    id: 'green', name: 'Green', category: 'groen', rarity: 'algemeen',
    description: 'Instapproduct in een matgroen zakje. Populair op straat, laagdrempelig en snel verkocht.',
    baseValue: 22, demand: 1.1, weight: 1, qualityRange: [1, 100],
    icon: 'M4 12h16M6 8h12l2 4-2 4H6l-2-4ZM9 8V6h6v2',
    model: {body: 0x2f7d4a, accent: 0x9fe0a8, shape: 'pouch'},
    unlockLevel: 1, produceMinutes: 12, produceCost: 2, riskClass: 'laag',
    shelfLifeMin: 4320, xpPerSale: 6,
    recipe: {grondstofA: 1, componentB: 0, verpakking: 1, energie: 1},
  },
  {
    id: 'purple', name: 'Purple', category: 'paars', rarity: 'bijzonder',
    description: 'Paars glanzend pakketje met een fruitige spelgeur. Iets gewilder dan Green.',
    baseValue: 38, demand: 1.05, weight: 1, qualityRange: [1, 100],
    icon: 'M12 4c4 2 6 6 6 10a6 6 0 0 1-12 0c0-4 2-8 6-10ZM9 14h6M12 8v10',
    model: {body: 0x6a3fa0, accent: 0xd7b4ff, shape: 'pouch'},
    unlockLevel: 2, produceMinutes: 18, produceCost: 5, riskClass: 'matig',
    shelfLifeMin: 5040, xpPerSale: 8,
    recipe: {grondstofA: 2, componentB: 0, verpakking: 1, energie: 1},
  },
  {
    id: 'crystal_blue', name: 'Crystal Blue', category: 'blauw', rarity: 'bijzonder',
    description: 'Helderblauwe kristalverpakking. Gewild bij klanten die iets bijzonders zoeken.',
    baseValue: 64, demand: 1.0, weight: 1, qualityRange: [1, 100],
    icon: 'M12 3l7 6-7 12L5 9ZM5 9h14M12 3v18M9 9l3-6 3 6',
    model: {body: 0x2d7fc4, accent: 0xa9e4ff, shape: 'crystal'},
    unlockLevel: 3, produceMinutes: 26, produceCost: 9, riskClass: 'matig',
    shelfLifeMin: 5760, xpPerSale: 11,
    recipe: {grondstofA: 2, componentB: 1, verpakking: 1, energie: 2},
  },
  {
    id: 'neon', name: 'Neon', category: 'neon', rarity: 'zeldzaam',
    description: 'Felle neonverpakking die oplicht in het donker. Trekt aandacht, ook van omstanders.',
    baseValue: 92, demand: 0.95, weight: 1, qualityRange: [1, 100],
    icon: 'M5 5h14v14H5ZM9 9h6v6H9ZM3 12h2M19 12h2M12 3v2M12 19v2',
    model: {body: 0x1fc7b7, accent: 0xd6ff5c, shape: 'tube', glow: true},
    unlockLevel: 4, produceMinutes: 36, produceCost: 14, riskClass: 'verhoogd',
    shelfLifeMin: 6480, xpPerSale: 14,
    recipe: {grondstofA: 3, componentB: 1, verpakking: 2, energie: 2},
  },
  {
    id: 'white_star', name: 'White Star', category: 'wit', rarity: 'zeldzaam',
    description: 'Witte steruitvoering in een strak doosje. Voor klanten met een groter spelbudget.',
    baseValue: 134, demand: 0.9, weight: 2, qualityRange: [1, 100],
    icon: 'M12 3l2.6 5.8 6.4.7-4.8 4.3 1.3 6.2L12 17l-5.5 3 1.3-6.2L3 9.5l6.4-.7Z',
    model: {body: 0xf2f4f7, accent: 0xffd45c, shape: 'box'},
    unlockLevel: 5, produceMinutes: 48, produceCost: 21, riskClass: 'verhoogd',
    shelfLifeMin: 7200, xpPerSale: 18,
    recipe: {grondstofA: 3, componentB: 2, verpakking: 2, energie: 3},
  },
  {
    id: 'red_diamond', name: 'Red Diamond', category: 'rood', rarity: 'zeldzaam',
    description: 'Robijnrode diamantverpakking. Hoge spelwaarde, grotere aandacht van rivalen.',
    baseValue: 182, demand: 0.85, weight: 2, qualityRange: [1, 100],
    icon: 'M12 3l6 5-6 13L6 8ZM6 8h12M9 8l3-5 3 5M9 13h6',
    model: {body: 0xb3263e, accent: 0xff9aa8, shape: 'gem'},
    unlockLevel: 6, produceMinutes: 62, produceCost: 30, riskClass: 'hoog',
    shelfLifeMin: 7920, xpPerSale: 22,
    recipe: {grondstofA: 4, componentB: 2, verpakking: 2, energie: 3},
  },
  {
    id: 'midnight', name: 'Midnight', category: 'nacht', rarity: 'zeldzaam',
    description: 'Donker nachtpakket met subtiel reliëf. Geliefd bij klanten in het uitgaansleven.',
    baseValue: 246, demand: 0.8, weight: 2, qualityRange: [1, 100],
    icon: 'M15 4a8 8 0 1 0 5 13A7 7 0 0 1 15 4ZM12 9l1 2 2 .3-1.5 1.5.4 2.2L12 14l-1.9 1 .4-2.2L9 11.3 11 11Z',
    model: {body: 0x1a1c2e, accent: 0x7f8cff, shape: 'box'},
    unlockLevel: 7, produceMinutes: 78, produceCost: 42, riskClass: 'hoog',
    shelfLifeMin: 8640, xpPerSale: 26,
    recipe: {grondstofA: 4, componentB: 3, verpakking: 3, energie: 4},
  },
  {
    id: 'gold_edition', name: 'Gold Edition', category: 'goud', rarity: 'legendarisch',
    description: 'Gelimiteerde goudkleurige editie. Het duurste fictieve product in de catalogus.',
    baseValue: 330, demand: 0.75, weight: 3, qualityRange: [1, 100],
    icon: 'M5 8l7-4 7 4-7 12ZM5 8h14M9 12h6M12 4v16',
    model: {body: 0xc79b2f, accent: 0xfff0b0, shape: 'box', glow: true},
    unlockLevel: 8, produceMinutes: 96, produceCost: 58, riskClass: 'extreem',
    shelfLifeMin: 10080, xpPerSale: 32,
    recipe: {grondstofA: 5, componentB: 4, verpakking: 4, energie: 5},
  },
];

export const PRODUCT_BY_ID = new Map(PRODUCTS.map(p => [p.id, p]));

export function getProduct(id) {
  return PRODUCT_BY_ID.get(id) || null;
}

export function productsForLevel(level) {
  return PRODUCTS.filter(p => p.unlockLevel <= level);
}

export function productValue(product, quality, demand = 1) {
  const base = typeof product === 'string' ? getProduct(product) : product;
  if (!base) return 0;
  const q = Math.max(1, Math.min(100, quality ?? 50));
  const factor = 0.65 + q / 100 * 0.7;
  return Math.round(base.baseValue * factor * (demand ?? base.demand) * 100) / 100;
}
