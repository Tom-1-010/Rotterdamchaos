// Voertuigtypen: opslaglocaties, onderdelen met draaipunten en standaardwaarden.
// Puur (geen three/DOM) zodat de indeling in Node getest kan worden. De modellen (game/vehicles.js)
// gebruiken dezelfde sleutels voor hun scharnierende kind-meshes: `PIVOTS`.
//
// Maten in meters, in voertuigruimte: x = rechts, y = omhoog (vanaf de grond), z = voren
// (de neus van de wagen ligt op +z, zoals de bestaande modellen).

// Standaardafmetingen per carrosserie (gespiegeld van SPECS in vehicles.js; tests controleren dat
// beide gelijk blijven zolang de geometrie hetzelfde blijft).
export const TYPE_DIMS = {
  compact: {L: 3.62, W: 1.65, H: 1.49, door: .62, cabin: 1.02, bootTop: .32},
  hatch: {L: 4.28, W: 1.79, H: 1.46, door: .72, cabin: 1.08, bootTop: .34},
  sedan: {L: 4.69, W: 1.83, H: 1.45, door: .78, cabin: 1.14, bootTop: .53},
  estate: {L: 4.77, W: 1.83, H: 1.50, door: .80, cabin: 1.16, bootTop: .38},
  suv: {L: 4.51, W: 1.86, H: 1.66, door: .76, cabin: 1.28, bootTop: .55},
  taxi: {L: 4.70, W: 1.85, H: 1.44, door: .78, cabin: 1.14, bootTop: .52},
  sports: {L: 4.52, W: 1.90, H: 1.30, door: .95, cabin: 1.00, bootTop: .42},
  van: {L: 5.00, W: 1.93, H: 1.97, door: .55, cabin: 1.25, bootTop: 1.55},
  truck: {L: 8.20, W: 2.45, H: 3.40, door: .45, cabin: 2.55, bootTop: 2.10},
  bus: {L: 12.0, W: 2.55, H: 3.10, door: .50, cabin: 2.85, bootTop: 2.20},
};

// Standaard opslagconfiguratie in Liter (volume), kilogram en maximale lengte (m) per locatie.
// `visible:true` = voorwerpen worden als fysieke objecten in het interieur getekend.
const CAR_STORAGE = {
  trunk: {name: 'Kofferbak', volume: 480, weight: 90, maxLength: 1.6, visible: true, access: 'rear', hidden: 'trunkFloor'},
  glovebox: {name: 'Handschoenenkastje', volume: 9, weight: 3, maxLength: .45, visible: false, access: 'front'},
  console: {name: 'Middenconsole', volume: 6, weight: 2.5, maxLength: .4, visible: false, access: 'front'},
  passenger: {name: 'Passagiersstoel', volume: 70, weight: 25, maxLength: 1.1, visible: true, access: 'front', hidden: 'underPassengerSeat'},
  rear: {name: 'Achterbank', volume: 120, weight: 40, maxLength: 1.2, visible: true, access: 'rear'},
};
const VAN_STORAGE = {
  ...CAR_STORAGE,
  cargo: {name: 'Laadruimte', volume: 4800, weight: 900, maxLength: 2.6, visible: true, access: 'rear', hidden: 'loadFloor'},
  trunk: {name: 'Kofferbak', volume: 200, weight: 60, maxLength: 1.3, visible: true, access: 'rear', hidden: 'trunkFloor'},
};
const TRUCK_STORAGE = {
  cabin: {name: 'Cabine', volume: 320, weight: 60, maxLength: 1.4, visible: true, access: 'front'},
  cabBox: {name: 'Opbergvak in cabine', volume: 14, weight: 4, maxLength: .5, visible: false, access: 'front'},
  cargo: {name: 'Laadbak', volume: 1200, weight: 900, maxLength: 2.4, visible: true, access: 'rear', hidden: 'loadFloor'},
};
const BUS_STORAGE = {
  ...CAR_STORAGE,
  cargo: {name: 'Bagagecompartiment', volume: 900, weight: 250, maxLength: 1.8, visible: true, access: 'rear'},
};
const PARKING_SLOT = {volume: 1200, weight: 0, maxLength: 3.4, visible: true, access: 'rear', parking: true};

// Standaard draaipunten (scharnierpositie) van de bewegende onderdelen, in voertuigruimte.
export const PIVOTS = {
  doorFL: {hinge: [.86, 1.0, 1.05], axis: 'y', maxAngle: 1.22, openOut: -1},
  doorFR: {hinge: [-.86, 1.0, 1.05], axis: 'y', maxAngle: 1.22, openOut: 1},
  doorRL: {hinge: [.86, 1.0, -.5], axis: 'y', maxAngle: 1.18, openOut: -1},
  doorRR: {hinge: [-.86, 1.0, -.5], axis: 'y', maxAngle: 1.18, openOut: 1},
  hood: {hinge: [0, .78, 2.0], axis: 'x', maxAngle: -.72},
  trunk: {hinge: [0, 1.02, -2.0], axis: 'x', maxAngle: -1.32},
  windowFL: {hinge: [.8, 1.0, .55], axis: 'y', maxAngle: .02},
  windowFR: {hinge: [-.8, 1.0, .55], axis: 'y', maxAngle: .02},
  glovebox: {hinge: [0, .95, 1.55], axis: 'x', maxAngle: .9},
  consoleLid: {hinge: [0, .88, .55], axis: 'x', maxAngle: -1.1},
};

// Onderdelen die het model ondersteunt, per type. Alles wat niet in het model zit wordt ook in de
// interface verborgen (zie partIds). `glass` = kan breken, `damageable` = schade per onderdeel.
export function partList(type) {
  const base = [
    {key: 'doorFL', label: 'Bestuurdersdeur', kind: 'door', side: 'left', seat: 0, lock: true, glass: false, doorSound: 'door'},
    {key: 'doorFR', label: 'Passagiersdeur', kind: 'door', side: 'right', seat: 1, lock: true, glass: false, doorSound: 'door'},
    {key: 'doorRL', label: 'Achterdeur links', kind: 'door', side: 'left', seat: 2, lock: true, glass: false, doorSound: 'door'},
    {key: 'doorRR', label: 'Achterdeur rechts', kind: 'door', side: 'right', seat: 3, lock: true, glass: false, doorSound: 'door'},
    {key: 'hood', label: 'Motorkap', kind: 'hood', lock: true, doorSound: 'hood'},
    {key: 'trunk', label: 'Kofferbak', kind: 'trunk', lock: true, doorSound: 'trunk'},
  ];
  if (type === 'van') base.push({key: 'doorSL', label: 'Schuifdeur', kind: 'door', side: 'right', seat: 2, lock: true, doorSound: 'slide'});
  base.push(
    {key: 'windowFL', label: 'Raam bestuurder', kind: 'window', side: 'left', glass: true, slide: true},
    {key: 'windowFR', label: 'Raam passagier', kind: 'window', side: 'right', glass: true, slide: true},
    {key: 'windowRL', label: 'Raam achter links', kind: 'window', side: 'left', glass: true, slide: true},
    {key: 'windowRR', label: 'Raam achter rechts', kind: 'window', side: 'right', glass: true, slide: true},
    {key: 'glovebox', label: 'Handschoenenkastje', kind: 'compartment', interior: 'front', lock: true, doorSound: 'small'},
    {key: 'consoleLid', label: 'Middenconsole', kind: 'compartment', interior: 'front', lock: false, doorSound: 'small'},
    {key: 'engine', label: 'Motor', kind: 'mechanical'},
    {key: 'fuel', label: 'Brandstofsysteem', kind: 'mechanical'},
    {key: 'wheels', label: 'Wielen', kind: 'mechanical'},
  );
  return base;
}

// Opslaglocaties per type. De sleutel is permanent: de inventaris wordt nooit opnieuw gemapt.
export function storageSpec(type, opts = {}) {
  let spec;
  if (opts.parking) spec = {parking: PARKING_SLOT};
  else if (type === 'van') spec = VAN_STORAGE;
  else if (type === 'truck') spec = TRUCK_STORAGE;
  else if (type === 'bus') spec = BUS_STORAGE;
  else spec = CAR_STORAGE;
  const out = {};
  for (const id of opts.slots || Object.keys(spec)) out[id] = {...spec[id]};
  return out;
}

// Welke opslaglocatie hoort bij welk onderdeel (voor toegang/doorzoeken).
export const PART_STORAGE = {
  doorFL: [], doorFR: [], doorRL: [], doorRR: [],
  hood: [], trunk: ['trunk', 'cargo', 'parking'],
  windowFL: [], windowFR: [], windowRL: [], windowRR: [],
  glovebox: ['glovebox'], consoleLid: ['console'],
  engine: [], fuel: [], wheels: [],
};
export const STORAGE_DOOR = {trunk: 'trunk', cargo: 'trunk', parking: 'trunk'};

export function storageForPart(type, partKey) {
  const slots = PART_STORAGE[partKey] || [];
  return slots.filter(s => storageSpec(type)[s]);
}

// Standaardstatus van een loeiend nieuw voertuig.
export function defaultState(type, opts = {}) {
  const parts = {};
  for (const p of partList(type)) {
    if (opts.supported && !opts.supported.includes(p.key)) continue;
    parts[p.key] = {open: false, locked: !!(p.lock && opts.locked), broken: false, glassBroken: false, damage: 0, target: 0, progress: 0};
  }
  return {
    owner: opts.owner || 'nobody',
    locked: !!opts.locked,
    alarm: false,
    fuel: {level: opts.fuel ?? 1, capacity: opts.fuelCapacity ?? 55},
    engine: {on: false, health: 100},
    battery: {level: 1},
    odometer: 0,
    parts,
    searched: {},
  };
}
