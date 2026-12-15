/* Fictieve bedrijfslocaties en pandtypes. Namen/adressen zijn verzonnen;
   de ankers liggen op toegankelijke plekken in de bestaande Rotterdamse wereld
   (openbare straat/stoep, geen particuliere woning of bestaande onderneming). */

export const BUSINESS_LOCATIONS = [
  {
    id: 'garagebox_kop', name: 'Garagebox Kop van Zuid', type: 'Kleine garagebox',
    address: 'Fictieve kade bij Kop van Zuid', variant: 'garagebox',
    description: 'Compacte garagebox met rolluik, klembord en één fictieve werkbank. Ideaal als eerste opslag.',
    price: 900, rentPerDay: 0, maintenancePerDay: 3,
    storageCapacity: 40, productionCapacity: 1, staffCapacity: 1,
    unlockLevel: 3, anchor: {lat: 51.9050, lon: 4.4954, hint: 'Kop van Zuid'},
    marketBonus: 0.02,
  },
  {
    id: 'berging_maas', name: 'Berging Maaszijde', type: 'Berging',
    address: 'Fictieve binnenplaats aan de Maas', variant: 'berging',
    description: 'Droge berging met stellingen en een aanrecht. Klein maar netjes.',
    price: 1500, rentPerDay: 0, maintenancePerDay: 4,
    storageCapacity: 55, productionCapacity: 1, staffCapacity: 1,
    unlockLevel: 3, anchor: {lat: 51.9082, lon: 4.4928, hint: 'Wilhelminakade'},
    marketBonus: 0.03,
  },
  {
    id: 'appartement_witte', name: 'Appartement Witte Kade', type: 'Appartement',
    address: 'Fictieve bovenwoning aan de Witte Kade', variant: 'appartement',
    description: 'Appartement met bureau, bank en afsluitbare kast. Geschikt voor afspraken op niveau.',
    price: 4200, rentPerDay: 0, maintenancePerDay: 8,
    storageCapacity: 70, productionCapacity: 1, staffCapacity: 2,
    unlockLevel: 4, anchor: {lat: 51.9158, lon: 4.4782, hint: 'Witte de With'},
    marketBonus: 0.06,
  },
  {
    id: 'werkplaats_zuid', name: 'Werkplaats Zuidhoek', type: 'Werkplaats',
    address: 'Fictieve werkplaats aan de Zuidhoek', variant: 'werkplaats',
    description: 'Werkplaats met hefplateau, gereedschapswand en een paar fictieve machines.',
    price: 7500, rentPerDay: 0, maintenancePerDay: 12,
    storageCapacity: 95, productionCapacity: 2, staffCapacity: 2,
    unlockLevel: 5, anchor: {lat: 51.9088, lon: 4.4868, hint: 'Wilhelminakade'},
    marketBonus: 0.05,
  },
  {
    id: 'bedrijfsunit_lloyd', name: 'Bedrijfsunit Lloydhoek', type: 'Bedrijfsunit',
    address: 'Fictieve unit op het Lloydhoek-terrein', variant: 'werkplaats',
    description: 'Afsluitbare bedrijfsunit met kantoorhoek en een laaddeur.',
    price: 12000, rentPerDay: 0, maintenancePerDay: 18,
    storageCapacity: 120, productionCapacity: 2, staffCapacity: 3,
    unlockLevel: 5, anchor: {lat: 51.9040, lon: 4.4880, hint: 'Katendrecht'},
    marketBonus: 0.05,
  },
  {
    id: 'loods_katendrecht', name: 'Kleine loods Katendrecht', type: 'Kleine loods',
    address: 'Fictief pakhuis op Katendrecht', variant: 'loods',
    description: 'Een kleine loods met stalen deuren, stellingen en ruimte voor een paar machines.',
    price: 20000, rentPerDay: 0, maintenancePerDay: 26,
    storageCapacity: 160, productionCapacity: 3, staffCapacity: 4,
    unlockLevel: 6, anchor: {lat: 51.9046, lon: 4.4805, hint: 'Katendrecht'},
    marketBonus: 0.04,
  },
  {
    id: 'loods_parkzijde', name: 'Grote loods Parkzijde', type: 'Grote loods',
    address: 'Fictieve loods bij de Parkzijde', variant: 'loods',
    description: 'Ruime loods met meerdere werkstations en een aparte kantoorruimte.',
    price: 38000, rentPerDay: 0, maintenancePerDay: 44,
    storageCapacity: 240, productionCapacity: 4, staffCapacity: 5,
    unlockLevel: 7, anchor: {lat: 51.9086, lon: 4.4702, hint: 'Westplein'},
    marketBonus: 0.04,
  },
  {
    id: 'pand_oostkade', name: 'Industrieel pand Oostkade', type: 'Industrieel bedrijfspand',
    address: 'Fictief bedrijfspand aan de Oostkade', variant: 'complex',
    description: 'Bedrijfspand met balie, magazijnvloer en meerdere afgesloten productieruimtes.',
    price: 65000, rentPerDay: 0, maintenancePerDay: 68,
    storageCapacity: 320, productionCapacity: 5, staffCapacity: 7,
    unlockLevel: 8, anchor: {lat: 51.9162, lon: 4.4878, hint: 'Oostplein'},
    marketBonus: 0.05,
  },
  {
    id: 'magazijn_eiland', name: 'Magazijn Eilandkade', type: 'Magazijn',
    address: 'Fictief magazijn aan de Eilandkade', variant: 'magazijn',
    description: 'Groot magazijn met laadperrons, stellingen en een afgeschermde productiehoek.',
    price: 95000, rentPerDay: 0, maintenancePerDay: 92,
    storageCapacity: 420, productionCapacity: 6, staffCapacity: 8,
    unlockLevel: 8, anchor: {lat: 51.9135, lon: 4.4990, hint: 'Noordereiland'},
    marketBonus: 0.03,
  },
  {
    id: 'complex_weelde', name: 'Bedrijfscomplex Weelde', type: 'Uitgebreid bedrijfscomplex',
    address: 'Fictief complex aan de Weeldeboulevard', variant: 'complex',
    description: 'Het grootste fictieve bedrijfscomplex: meerdere vleugels, luxe kantoor en volledige automatisering.',
    price: 150000, rentPerDay: 0, maintenancePerDay: 140,
    storageCapacity: 600, productionCapacity: 8, staffCapacity: 12,
    unlockLevel: 10, anchor: {lat: 51.9205, lon: 4.4712, hint: 'Weena'},
    marketBonus: 0.08,
  },
];

export const BUSINESS_BY_ID = new Map(BUSINESS_LOCATIONS.map(b => [b.id, b]));

export function getBusinessDef(id) {
  return BUSINESS_BY_ID.get(id) || null;
}

export const INTERIOR_VARIANTS = ['garagebox', 'berging', 'appartement', 'werkplaats', 'loods', 'magazijn', 'complex'];
