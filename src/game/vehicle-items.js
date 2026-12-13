// Voorwerpencatalogus voor voertuigopslag en zakken. Fictief: geen echte smokkeltechnieken,
// alleen abstracte opbergplekken ("verborgen vak", "onder de bekleding") als spelmechanisme.
// Puur (geen three/DOM).
//
// legal:  'legal' | 'suspect' | 'illegal'
// size:   ruimtebeslag in Liter
// shape:  afmetingindicatie (l x b x h in m) voor de regel "past dit door de opening / op de vloer"

export const ITEM_CATALOG = {
  backpack: {name: 'Rugzak', size: 28, weight: 2.5, shape: [.55, .4, .22], legal: 'legal', visual: 'box', color: 0x2b3238, label: 'bag'},
  handbag: {name: 'Handtas', size: 9, weight: .8, shape: [.35, .28, .14], legal: 'legal', visual: 'box', color: 0x6b2438, label: 'bag', hiddenCapable: true, foldable: true},
  shopping1: {name: 'Boodschappentas', size: 18, weight: 3.2, shape: [.4, .32, .3], legal: 'legal', visual: 'bag', color: 0xe8e2d2, label: 'boodschappen'},
  shopping2: {name: 'Krat boodschappen', size: 32, weight: 6, shape: [.5, .35, .32], legal: 'legal', visual: 'crate', color: 0x2e6a3e, label: 'boodschappen'},
  suitcase: {name: 'Koffer', size: 68, weight: 5, shape: [.72, .5, .28], legal: 'legal', visual: 'suitcase', color: 0x1f2a44, label: 'koffer'},
  suitcaseLarge: {name: 'Grote koffer', size: 110, weight: 8, shape: [.85, .6, .32], legal: 'legal', visual: 'suitcase', color: 0x4a4f58, label: 'koffer'},
  toolbox: {name: 'Gereedschapskist', size: 38, weight: 11, shape: [.62, .34, .3], legal: 'legal', visual: 'toolbox', color: 0xb4321e, label: 'gereedschap'},
  jack: {name: 'Krik', size: 14, weight: 9, shape: [.55, .2, .2], legal: 'legal', visual: 'box', color: 0x3a3d42},
  wrench: {name: 'Moment-gaffel', size: 3, weight: 1.2, shape: [.4, .05, .05], legal: 'legal', visual: 'box', color: 0x9aa0a6},
  documents: {name: 'Envelop met papieren', size: 1, weight: .2, shape: [.23, .01, .32], legal: 'legal', visual: 'documents', color: 0xf2efe6, label: 'documenten'},
  dossier: {name: 'Dossier', size: 3, weight: .6, shape: [.31, .04, .44], legal: 'legal', visual: 'documents', color: 0xd9cf9b, label: 'documenten'},
  wallet: {name: 'Portemonnee', size: .5, weight: .2, shape: [.12, .03, .1], legal: 'legal', visual: 'box', color: 0x2a211a, label: 'geld'},
  cash: {name: 'Geldbundel', size: .4, weight: .1, shape: [.16, .04, .08], legal: 'legal', visual: 'cash', money: true, hiddenCapable: true, label: 'geld'},
  policeVest: {name: 'Kogelvest (politie)', size: 24, weight: 4, shape: [.6, .35, .18], legal: 'legal', visual: 'vest', color: 0x18234a, label: 'politie-uitrusting', police: true},
  policeRadio: {name: 'Politieportofoon', size: 1.2, weight: .5, shape: [.06, .2, .05], legal: 'legal', visual: 'box', color: 0x111318, police: true, hiddenCapable: true, foldable: true},
  evidenceBag: {name: 'Bewijszak', size: 2.5, weight: .4, shape: [.3, .15, .2], legal: 'legal', visual: 'bag', color: 0xdad2a8, police: true, hiddenCapable: true, foldable: true},
  medkit: {name: 'EHBO-koffer', size: 16, weight: 3, shape: [.4, .28, .22], legal: 'legal', visual: 'medkit', color: 0xf1f2f0, label: 'medisch'},
  defibrillator: {name: 'AED', size: 9, weight: 2.6, shape: [.28, .3, .2], legal: 'legal', visual: 'medkit', color: 0xf4c80a, label: 'medisch'},
  stretcherBag: {name: 'Brancardtas', size: 45, weight: 6, shape: [.9, .2, .3], legal: 'legal', visual: 'bag', color: 0x9c1f28, label: 'medisch'},
  cigarettes: {name: 'Slik dozen sigaretten', size: 2, weight: .6, shape: [.3, .12, .2], legal: 'illegal', visual: 'box', color: 0xc9b98a, label: 'contraband', contraband: 14},
  vapes: {name: 'Doos vapes', size: 3, weight: .5, shape: [.4, .2, .18], legal: 'illegal', visual: 'box', color: 0x2f4b7c, label: 'contraband', contraband: 10},
  knockoffs: {name: 'Namaakhorloges', size: 1.5, weight: .4, shape: [.25, .12, .15], legal: 'illegal', visual: 'case', color: 0x7a6a2f, label: 'contraband', contraband: 18},
  fireworks: {name: 'Kist illegaal vuurwerk', size: 40, weight: 9, shape: [.6, .32, .3], legal: 'illegal', visual: 'crate', color: 0xb52c22, label: 'contraband', contraband: 24},
  customBox: {name: 'Dichte doos (merkloos)', size: 24, weight: 6, shape: [.5, .4, .35], legal: 'suspect', visual: 'box', color: 0x8a7c5c, label: 'verdacht', contraband: 0, hiddenCapable: true, foldable: true},
  boltCutter: {name: 'Boltang', size: 4, weight: 1.8, shape: [.6, .16, .05], legal: 'suspect', visual: 'box', color: 0x6a2020, label: 'verdacht'},
  fakePlate: {name: 'Kentekenplaat (los)', size: .8, weight: .3, shape: [.52, .11, .02], legal: 'suspect', visual: 'documents', color: 0xf2c300, hiddenCapable: true, label: 'verdacht'},
};
export const ITEM_IDS = Object.keys(ITEM_CATALOG);

export function itemDef(id) {
  const d = ITEM_CATALOG[id];
  if (!d) throw new Error('Onbekend voorwerp: ' + id);
  return d;
}

// Volumiekeurige uuid voor nieuwe stacks (per permanent id, nooit hergebruikt binnen een save).
let idSeq = 0;
export function newEntryId(prefix = 'e') {
  idSeq = (idSeq + 1) % 0xfffff;
  return `${prefix}${Date.now().toString(36).slice(-6)}${idSeq.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

export const LEGAL_RANK = {legal: 0, suspect: 1, illegal: 2};
export const LEVEL_NAMES = ['legale', 'verdachte', 'verboden'];
export function offenceLabel(id) {
  const d = itemDef(id);
  const kind = d.contraband > 0 ? 'marktvondst' : d.contraband < 0 ? 'diefstalgoed' : 'contraband';
  return `${d.name} (${kind})`;
}
