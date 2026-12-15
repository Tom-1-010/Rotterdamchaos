/* Fictieve contacten en personages. Alle personen zijn verzonnen en volwassen. */

export const CONTACTS = [
  {
    id: 'sanne', name: 'Sanne de Vries', age: 34, role: 'fixer', gender: 'f',
    personality: 'zakelijk', faction: 'gouden_meeuw', unlockLevel: 1,
    description: 'Praktische Rotterdamse regelaar die je eerste klussen geeft en belt als er iets speelt.',
    budget: 520, patience: 7, trust: 45, reliability: 75, aggression: 15, loyalty: 55,
    phone: '06-24001101', spawnAt: 'start', greeting: 'greeting',
  },
  {
    id: 'ome_henk', name: 'Ome Henk', age: 58, role: 'supplier', gender: 'm',
    personality: 'rustig', faction: 'gouden_meeuw', unlockLevel: 1,
    description: 'Oude leverancier van fictieve basispakketten. Kort van stof, maar betrouwbaar.',
    budget: 380, patience: 8, trust: 50, reliability: 82, aggression: 8, loyalty: 60,
    phone: '06-24001102', spawnAt: 'garage', greeting: 'greeting',
  },
  {
    id: 'nadia', name: 'Nadia el Amrani', age: 29, role: 'bookkeeper', gender: 'f',
    personality: 'vriendelijk', faction: 'kade_zeven', unlockLevel: 4,
    description: 'Houdt contacten en cijfers bij voor meerdere fictieve groepen. Kent iedereen op de kade.',
    budget: 660, patience: 6, trust: 35, reliability: 70, aggression: 22, loyalty: 45,
    phone: '06-24001103', spawnAt: null, greeting: 'greeting',
  },
  {
    id: 'joost', name: 'Joost van Dijk', age: 41, role: 'rival', gender: 'm',
    personality: 'arrogant', faction: 'noordkant', unlockLevel: 5,
    description: 'Rivaliserende ondernemer met een hoge dunk van zichzelf en een goed lopend netwerk.',
    budget: 900, patience: 4, trust: 18, reliability: 55, aggression: 48, loyalty: 30,
    phone: '06-24001104', spawnAt: null, greeting: 'greeting',
  },
  {
    id: 'tessa', name: 'Tessa Brouwer', age: 26, role: 'customer', gender: 'f',
    personality: 'spontaan', faction: 'lantaarn', unlockLevel: 2,
    description: 'Spontane vaste klant die graag onderhandelt en snel beslist.',
    budget: 240, patience: 5, trust: 30, reliability: 60, aggression: 20, loyalty: 50,
    phone: '06-24001105', spawnAt: null, greeting: 'greeting',
  },
  {
    id: 'bram', name: 'Bram de Wit', age: 37, role: 'customer', gender: 'm',
    personality: 'ongeduldig', faction: 'kade_zeven', unlockLevel: 2,
    description: 'Zakenman die altijd haast heeft en een hekel heeft aan lang wachten.',
    budget: 420, patience: 3, trust: 24, reliability: 58, aggression: 35, loyalty: 35,
    phone: '06-24001106', spawnAt: null, greeting: 'greeting',
  },
  {
    id: 'kelly', name: 'Kelly Vermeer', age: 31, role: 'customer', gender: 'f',
    personality: 'achterdochtig', faction: 'riviergrijs', unlockLevel: 3,
    description: 'Voorzichtig en wantrouwend; let op kwaliteit en prijs voordat ze iets beslist.',
    budget: 560, patience: 6, trust: 15, reliability: 66, aggression: 30, loyalty: 40,
    phone: '06-24001107', spawnAt: null, greeting: 'greeting',
  },
  {
    id: 'dennis', name: 'Dennis Kool', age: 44, role: 'rival', gender: 'm',
    personality: 'agressief', faction: 'noordkant', unlockLevel: 6,
    description: 'Ongeduldige en driftige figuur die snel beledigd is en conflicten niet uit de weg gaat.',
    budget: 700, patience: 2, trust: 12, reliability: 48, aggression: 82, loyalty: 25,
    phone: '06-24001108', spawnAt: null, greeting: 'greeting',
  },
  {
    id: 'youssef', name: 'Youssef Karim', age: 38, role: 'supplier', gender: 'm',
    personality: 'loyalistisch', faction: 'lantaarn', unlockLevel: 4,
    description: 'Loyale zakenpartner die afspraken serieus neemt en personeel goed behandelt.',
    budget: 480, patience: 7, trust: 48, reliability: 84, aggression: 15, loyalty: 78,
    phone: '06-24001109', spawnAt: null, greeting: 'greeting',
  },
  {
    id: 'marieke', name: 'Marieke Jansen', age: 33, role: 'manager', gender: 'f',
    personality: 'zakelijk', faction: 'gouden_meeuw', unlockLevel: 5,
    description: 'Ervaren bedrijfsleider die kandidaten kan screenen en processen op orde houdt.',
    budget: 500, patience: 7, trust: 42, reliability: 80, aggression: 12, loyalty: 64,
    phone: '06-24001110', spawnAt: null, greeting: 'greeting',
  },
  {
    id: 'frank', name: 'Frank van Rijn', age: 49, role: 'rival', gender: 'm',
    personality: 'opportunistisch', faction: 'riviergrijs', unlockLevel: 7,
    description: 'Ziet overal handel in en wisselt net zo makkelijk van kant als het hem uitkomt.',
    budget: 1100, patience: 5, trust: 20, reliability: 52, aggression: 44, loyalty: 22,
    phone: '06-24001111', spawnAt: null, greeting: 'greeting',
  },
  {
    id: 'mevrouw_dekker', name: 'Mevrouw Dekker', age: 62, role: 'landlady', gender: 'f',
    personality: 'nerveus', faction: 'gouden_meeuw', unlockLevel: 3,
    description: 'Beheerder van fictieve bedrijfsruimtes. Maakt zich snel zorgen over regels en overlast.',
    budget: 300, patience: 5, trust: 32, reliability: 70, aggression: 10, loyalty: 50,
    phone: '06-24001112', spawnAt: null, greeting: 'greeting',
  },
];

export const CONTACT_BY_ID = new Map(CONTACTS.map(c => [c.id, c]));
export const CUSTOMER_NAMES = [
  'Daan', 'Lotte', 'Ruben', 'Emma', 'Milan', 'Sanne', 'Lars', 'Nora', 'Jesse', 'Tessa',
  'Bram', 'Fleur', 'Noud', 'Iris', 'Koen', 'Maud', 'Thijs', 'Eva', 'Jeroen', 'Kim',
  'Wesley', 'Denise', 'Rachid', 'Fatima', 'Rick', 'Zoë', 'Dennis', 'Michelle', 'Piet', 'Anouk',
];

export function getContact(id) {
  return CONTACT_BY_ID.get(id) || null;
}
