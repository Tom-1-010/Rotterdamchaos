/* Upgrades per bedrijfspand. Iedere upgrade heeft een prijs, beschrijving,
   maximaal niveau en een aantoonbaar effect in businesses.js. */

export const UPGRADES = [
  {
    id: 'storage', name: 'Grotere opslag', icon: '▣',
    description: 'Uitbreiding van stellingen en kluizen: +60 opslageenheden per niveau.',
    baseCost: 250, costFactor: 1.55, maxLevel: 4,
    effect: {storagePerLevel: 60},
  },
  {
    id: 'workstations', name: 'Extra werkstations', icon: '⚙',
    description: 'Een extra fictief werkstation: +1 gelijktijdige productiebatch per niveau.',
    baseCost: 450, costFactor: 1.6, maxLevel: 3,
    effect: {machinesPerLevel: 1},
  },
  {
    id: 'speed', name: 'Snellere fictieve machines', icon: '⚡',
    description: 'Afgestelde aandrijving: 12% kortere productietijd per niveau.',
    baseCost: 350, costFactor: 1.55, maxLevel: 4,
    effect: {speedPerLevel: 0.12},
  },
  {
    id: 'reliability', name: 'Betere betrouwbaarheid', icon: '⛨',
    description: 'Minder kans op een fictieve storing: 30% minder storingskans per niveau.',
    baseCost: 300, costFactor: 1.5, maxLevel: 3,
    effect: {reliabilityPerLevel: 0.3},
  },
  {
    id: 'quality', name: 'Verbeterde productkwaliteit', icon: '★',
    description: 'Betere kalibratie: +6 kwaliteitspunten op iedere batch per niveau.',
    baseCost: 500, costFactor: 1.6, maxLevel: 4,
    effect: {qualityPerLevel: 6},
  },
  {
    id: 'staff', name: 'Extra personeelsruimte', icon: '♟',
    description: 'Kleedruimte en kluisjes: +2 personeelsplaatsen per niveau.',
    baseCost: 400, costFactor: 1.5, maxLevel: 3,
    effect: {staffPerLevel: 2},
  },
  {
    id: 'interior', name: 'Betere inrichting', icon: '⌂',
    description: 'Nettere werkruimte: +4% klanttevredenheid en +2 kwaliteitspunten per niveau.',
    baseCost: 300, costFactor: 1.5, maxLevel: 2,
    effect: {satisfactionPerLevel: 4, qualityBonusPerLevel: 2},
  },
  {
    id: 'office', name: 'Luxe kantoor', icon: '♛',
    description: 'Representatief kantoor: +2 personeelsplaatsen, +3% klantvertrouwen en een zichtbare zithoek.',
    baseCost: 1200, costFactor: 1.7, maxLevel: 1,
    effect: {staffFlat: 2, satisfactionFlat: 3},
  },
  {
    id: 'automation', name: 'Automatisering', icon: '▤',
    description: 'Fictieve planningsmodule: +15% productiesnelheid en +1 werkstation per niveau.',
    baseCost: 1800, costFactor: 1.7, maxLevel: 2,
    effect: {speedPerLevel: 0.15, machinesPerLevel: 1},
  },
  {
    id: 'maintenance', name: 'Onderhoudscontract', icon: '✚',
    description: 'Vast onderhoud: 40% lagere onderhoudskosten en minder slijtage per niveau.',
    baseCost: 600, costFactor: 1.6, maxLevel: 2,
    effect: {maintenanceDiscountPerLevel: 0.4, reliabilityPerLevel: 0.2},
  },
];

export const UPGRADE_BY_ID = new Map(UPGRADES.map(u => [u.id, u]));

export function getUpgrade(id) {
  return UPGRADE_BY_ID.get(id) || null;
}

export function upgradeCost(upgrade, level) {
  const u = typeof upgrade === 'string' ? getUpgrade(upgrade) : upgrade;
  if (!u) return 0;
  return Math.round(u.baseCost * Math.pow(u.costFactor, level) / 5) * 5;
}
