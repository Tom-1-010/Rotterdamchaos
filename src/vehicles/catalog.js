/* Universele voertuigcatalogus voor Rotterdamchaos.
 *
 * Eén definitie per model. De Asset Pipeline gebruikt dit bestand voor:
 *  - het bouwen/exporteren van GLB's (scripts/build-vehicle-assets.mjs),
 *  - het genereren van registry-records (licentie, afmetingen, LOD's, onderdelen),
 *  - de runtime-rig (wielposities, deurscharnieren, stoelen, verlichting, geluid),
 *  - de Vehicle Studio in de World Editor.
 *
 * Nieuwe modellen toevoegen = één object hier + een GLB met de standaard
 * knooppuntnamen (zie STANDARD_PARTS). Er is geen nieuwe systeemlogica nodig.
 *
 * Maten in meters, massa in kg, snelheid in m/s (1 m/s = 3,6 km/h).
 * De afmetingen zijn gebaseerd op de fabrieksopgaven van de genoemde generatie.
 */

/** Standaard knooppuntnamen in ieder voertuig-GLB. De rig zoekt deze namen. */
export const STANDARD_PARTS = {
  root: 'vehicle',
  body: 'body',
  doors: ['door_FL', 'door_FR', 'door_RL', 'door_RR'],
  hood: 'hood',
  trunk: 'trunk',
  wheels: ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR'],
  wheelSpin: ['wheel_FL_spin', 'wheel_FR_spin', 'wheel_RL_spin', 'wheel_RR_spin'],
  mirrors: ['mirror_L', 'mirror_R'],
  lights: ['headlight_L', 'headlight_R', 'taillight_L', 'taillight_R', 'indicator_FL', 'indicator_FR', 'indicator_RL', 'indicator_RR', 'reverse_L', 'reverse_R', 'plate_light'],
  anchors: ['plate_front', 'plate_rear', 'seat_FL', 'seat_FR', 'seat_RL', 'seat_RR', 'seat_RC', 'steering_wheel'],
  materials: {paint: 'paint', glass: 'glass', trim: 'trim', chrome: 'chrome', tire: 'tire', rim: 'rim', interior: 'interior', fabric: 'fabric', headlight: 'headlight', taillight: 'taillight', indicator: 'indicator', reverse: 'reverse', badge: 'badge'},
};

/** Standaard Europeanen: veel grijs, zwart, wit en blauw; incidenteel rood/groen. */
export const EU_PAINTS = [
  0x1b1d21, 0x1b1d21, 0x24262a, 0x2a2d31, 0x3c4045, 0x5d6166, 0x8e9296, 0xb7babd,
  0xd9dadb, 0xeef0f0, 0xf4f4f2, 0x1f2f4d, 0x2b4d78, 0x55708c, 0x6e1d1d, 0x8f2a24,
  0x2f4a3c, 0x6a5a48, 0x9a8c74, 0xa7472c, 0x3a3f52, 0xc9b48a,
];

export const BODY_PRESETS = {
  compact: {kind: 'hatch', L: 3.95, W: 1.74, H: 1.48, wb: 2.52, r: .30, sill: .30, belt: .95, hoodF: .72, hoodR: .92, cowl: .76, roofF: .58, roofR: .12, tailTop: 1.04, tail: .02, bootLen: 0, glassF: .77, glassR: .04},
  hatch: {kind: 'hatch', L: 4.30, W: 1.79, H: 1.46, wb: 2.64, r: .32, sill: .30, belt: .95, hoodF: .70, hoodR: .91, cowl: .74, roofF: .55, roofR: .14, tailTop: 1.02, tail: .03, bootLen: 0, glassF: .75, glassR: .06},
  liftback: {kind: 'sedan', L: 4.62, W: 1.82, H: 1.46, wb: 2.72, r: .32, sill: .30, belt: .96, hoodF: .68, hoodR: .90, cowl: .72, roofF: .56, roofR: .27, tailTop: 1.01, tail: .03, bootLen: .13, glassF: .74, glassR: .18},
  sedan: {kind: 'sedan', L: 4.72, W: 1.83, H: 1.44, wb: 2.85, r: .33, sill: .30, belt: .96, hoodF: .66, hoodR: .90, cowl: .71, roofF: .56, roofR: .27, tailTop: 1.00, tail: .04, bootLen: .13, glassF: .73, glassR: .17},
  estate: {kind: 'estate', L: 4.78, W: 1.85, H: 1.47, wb: 2.84, r: .33, sill: .31, belt: .97, hoodF: .66, hoodR: .91, cowl: .72, roofF: .58, roofR: .07, tailTop: 1.05, tail: .025, bootLen: 0, glassF: .74, glassR: .05},
  mpv: {kind: 'mpv', L: 4.42, W: 1.80, H: 1.56, wb: 2.73, r: .31, sill: .34, belt: 1.00, hoodF: .76, hoodR: .98, cowl: .72, roofF: .60, roofR: .07, tailTop: 1.17, tail: .02, bootLen: 0, glassF: .78, glassR: .04},
  vanS: {kind: 'van', L: 4.90, W: 1.90, H: 1.97, wb: 3.00, r: .34, sill: .38, belt: 1.12, hoodF: .86, hoodR: 1.10, cowl: .84, roofF: .75, roofR: .02, tailTop: 1.90, tail: .02, bootLen: 0, glassF: .86, glassR: .02},
  vanL: {kind: 'van', L: 5.55, W: 1.94, H: 2.08, wb: 3.30, r: .35, sill: .40, belt: 1.18, hoodF: .92, hoodR: 1.16, cowl: .86, roofF: .78, roofR: .02, tailTop: 2.00, tail: .02, bootLen: 0, glassF: .88, glassR: .02},
  vanXL: {kind: 'van', L: 5.93, W: 2.02, H: 2.44, wb: 3.67, r: .36, sill: .42, belt: 1.24, hoodF: .98, hoodR: 1.30, cowl: .88, roofF: .80, roofR: .02, tailTop: 2.36, tail: .02, bootLen: 0, glassF: .89, glassR: .02},
  suv: {kind: 'estate', L: 4.43, W: 1.84, H: 1.63, wb: 2.67, r: .36, sill: .40, belt: 1.10, hoodF: .86, hoodR: 1.10, cowl: .71, roofF: .57, roofR: .10, tailTop: 1.26, tail: .03, bootLen: 0, glassF: .74, glassR: .06},
};

const B = BODY_PRESETS;

const ENGINES = {
  tsi: {type: 'petrol', label: '1.5 TSI 150', cylinders: 4, idleHz: 42, hzPerMs: 3.6, filter: 310, torque: 1.0},
  tsiLow: {type: 'petrol', label: '1.0 TSI 95', cylinders: 3, idleHz: 36, hzPerMs: 3.1, filter: 280, torque: .82},
  tdi: {type: 'diesel', label: '2.0 TDI 150', cylinders: 4, idleHz: 32, hzPerMs: 2.9, filter: 210, torque: 1.18},
  diesel: {type: 'diesel', label: '2.1 CDI 170', cylinders: 4, idleHz: 30, hzPerMs: 2.7, filter: 190, torque: 1.22},
  six: {type: 'petrol', label: '2.0 320i 184', cylinders: 6, idleHz: 48, hzPerMs: 4.2, filter: 360, torque: 1.12},
  rs5: {type: 'petrol', label: '2.5 TFSI 400 (vijfcilinder)', cylinders: 5, idleHz: 50, hzPerMs: 4.6, filter: 460, torque: 1.42},
  five: {type: 'petrol', label: '2.5 TFSI 340', cylinders: 5, idleHz: 46, hzPerMs: 4.3, filter: 380, torque: 1.28},
  hybrid: {type: 'hybrid', label: '1.8 Hybrid 122', cylinders: 4, idleHz: 38, hzPerMs: 3.2, filter: 300, torque: .95},
  ev: {type: 'ev', label: 'Elektrisch 283', cylinders: 0, idleHz: 900, hzPerMs: 26, filter: 2800, torque: 1.35},
  small: {type: 'petrol', label: '1.0 68', cylinders: 3, idleHz: 34, hzPerMs: 2.9, filter: 260, torque: .72},
  renault: {type: 'petrol', label: '1.0 TCe 90', cylinders: 3, idleHz: 36, hzPerMs: 3.0, filter: 275, torque: .8},
};

/**
 * @typedef {Object} VehicleDef
 */
export const VEHICLES = {
  vw_golf: {
    brand: 'Volkswagen', model: 'Golf', generation: 'Mk8', year: 2020, segment: 'C', style: 'hatch', body: {...B.hatch},
    engine: ENGINES.tsi, maxSpeed: 33, accel: 12.6, mass: 1320, grip: 1.02, steerLock: .52, brake: 1.12,
    seats: 5, doors: 5, trunkL: 381, inventoryL: 42, badge: 'vw', plate: 'yellow',
    tags: ['hatchback', 'benzine', 'nederland', 'volkswagen'], trafficWeight: 9, parkedWeight: 10,
  },
  vw_polo: {
    brand: 'Volkswagen', model: 'Polo', generation: 'AW', year: 2018, segment: 'B', style: 'compact', body: {...B.compact, L: 4.05, W: 1.75, H: 1.45, wb: 2.55, r: .30},
    engine: ENGINES.tsiLow, maxSpeed: 30, accel: 11.2, mass: 1130, grip: 1.0, steerLock: .53, brake: 1.08,
    seats: 5, doors: 5, trunkL: 351, inventoryL: 36, badge: 'vw', plate: 'yellow',
    tags: ['stadsauto', 'benzine', 'nederland', 'volkswagen'], trafficWeight: 8, parkedWeight: 9,
  },
  vw_transporter: {
    brand: 'Volkswagen', model: 'Transporter', generation: 'T6.1', year: 2019, segment: 'bestel', style: 'vanS', body: {...B.vanS},
    engine: ENGINES.tdi, maxSpeed: 29, accel: 9.4, mass: 1980, grip: .94, steerLock: .48, brake: 1.0,
    seats: 3, doors: 4, trunkL: 0, inventoryL: 5800, badge: 'vw', plate: 'yellow', commercial: true,
    tags: ['bestelbus', 'diesel', 'nederland', 'volkswagen'], trafficWeight: 3, parkedWeight: 4,
  },
  volvo_v60: {
    brand: 'Volvo', model: 'V60', generation: 'II', year: 2018, segment: 'D', style: 'estate', body: {...B.estate},
    engine: ENGINES.tsi, maxSpeed: 34, accel: 12.2, mass: 1660, grip: 1.04, steerLock: .50, brake: 1.15,
    seats: 5, doors: 5, trunkL: 529, inventoryL: 52, badge: 'volvo', plate: 'yellow',
    tags: ['stationwagen', 'benzine', 'nederland', 'volvo'], trafficWeight: 4, parkedWeight: 5,
  },
  mercedes_b: {
    brand: 'Mercedes-Benz', model: 'B-Klasse', generation: 'W247', year: 2019, segment: 'MPV', style: 'mpv', body: {...B.mpv},
    engine: ENGINES.tsi, maxSpeed: 32, accel: 11.0, mass: 1490, grip: 1.0, steerLock: .50, brake: 1.1,
    seats: 5, doors: 5, trunkL: 455, inventoryL: 46, badge: 'mercedes', plate: 'yellow',
    tags: ['mpv', 'benzine', 'nederland', 'mercedes'], trafficWeight: 3, parkedWeight: 4,
  },
  mercedes_vito: {
    brand: 'Mercedes-Benz', model: 'Vito', generation: 'W447', year: 2015, segment: 'bestel', style: 'vanL', body: {...B.vanL, L: 5.14, wb: 3.20},
    engine: ENGINES.diesel, maxSpeed: 29, accel: 9.2, mass: 2080, grip: .93, steerLock: .47, brake: 1.0,
    seats: 3, doors: 4, trunkL: 0, inventoryL: 6100, badge: 'mercedes', plate: 'yellow', commercial: true,
    tags: ['bestelbus', 'diesel', 'nederland', 'mercedes'], trafficWeight: 3, parkedWeight: 4,
  },
  mercedes_sprinter: {
    brand: 'Mercedes-Benz', model: 'Sprinter', generation: 'W907', year: 2018, segment: 'groot bestel', style: 'vanXL', body: {...B.vanXL, L: 5.93, wb: 3.67},
    engine: ENGINES.diesel, maxSpeed: 28, accel: 8.2, mass: 2550, grip: .9, steerLock: .44, brake: .98,
    seats: 3, doors: 4, trunkL: 0, inventoryL: 11000, badge: 'mercedes', plate: 'yellow', commercial: true,
    tags: ['bestelbus', 'diesel', 'nederland', 'mercedes'], trafficWeight: 2, parkedWeight: 3,
  },
  bmw_3: {
    brand: 'BMW', model: '3-serie', generation: 'G20', year: 2019, segment: 'D', style: 'sedan', body: {...B.sedan},
    engine: ENGINES.six, maxSpeed: 36, accel: 14.2, mass: 1545, grip: 1.08, steerLock: .51, brake: 1.2,
    seats: 5, doors: 4, trunkL: 480, inventoryL: 48, badge: 'bmw', plate: 'yellow',
    tags: ['sedan', 'benzine', 'nederland', 'bmw'], trafficWeight: 4, parkedWeight: 5,
  },
  audi_a3: {
    brand: 'Audi', model: 'A3', generation: '8Y', year: 2020, segment: 'C', style: 'hatch', body: {...B.hatch, L: 4.34, W: 1.82, wb: 2.64},
    engine: ENGINES.tsi, maxSpeed: 33, accel: 13.2, mass: 1355, grip: 1.05, steerLock: .52, brake: 1.16,
    seats: 5, doors: 5, trunkL: 380, inventoryL: 42, badge: 'audi', plate: 'yellow',
    tags: ['hatchback', 'benzine', 'nederland', 'audi'], trafficWeight: 5, parkedWeight: 6,
  },
  // RS 3 Sportback (8Y facelift, 2024): Daytona-grijs, zwarte honingraatgrille,
  // 19" Y-spaakvelgen, rode remklauwen, dakspoiler, twee ovale uitlaten.
  // `body.sport` schakelt de sportdetails in (authoring.js + detailatlas).
  audi_rs3: {
    brand: 'Audi', model: 'RS 3 Sportback', generation: '8Y facelift', year: 2024, segment: 'C', style: 'hatch',
    body: {...B.hatch, L: 4.389, W: 1.851, H: 1.436, wb: 2.631, r: .335, sill: .27, belt: .93, hoodF: .68, hoodR: .89, glassR: .07, sport: 'rs', plateY: .466, badgeY: .555, plateZF: 2.17, plateYR: .75, plateZR: 2.12},
    engine: ENGINES.rs5, maxSpeed: 42, accel: 17.2, mass: 1575, grip: 1.16, steerLock: .50, brake: 1.32,
    seats: 5, doors: 5, trunkL: 282, inventoryL: 34, badge: 'audi', plate: 'yellow', paint: 0x4a4e52,
    tags: ['hatchback', 'sportauto', 'benzine', 'nederland', 'audi'], trafficWeight: 1, parkedWeight: 1, meshy: true,
  },
  toyota_aygo: {
    brand: 'Toyota', model: 'Aygo X', generation: 'AB70', year: 2022, segment: 'A', style: 'compact', body: {...B.compact, L: 3.70, W: 1.74, H: 1.53, wb: 2.43, r: .30},
    engine: ENGINES.small, maxSpeed: 28, accel: 10.2, mass: 1010, grip: 1.0, steerLock: .55, brake: 1.05,
    seats: 4, doors: 5, trunkL: 231, inventoryL: 26, badge: 'toyota', plate: 'yellow',
    tags: ['stadsauto', 'benzine', 'nederland', 'toyota', 'aygo'], trafficWeight: 5, parkedWeight: 6,
  },
  bmw_1: {
    brand: 'BMW', model: '1-serie', generation: 'F40', year: 2019, segment: 'C', style: 'hatch', body: {...B.hatch, L: 4.32, W: 1.80, H: 1.43, wb: 2.67},
    engine: ENGINES.tsi, maxSpeed: 34, accel: 13.0, mass: 1370, grip: 1.06, steerLock: .52, brake: 1.15,
    seats: 5, doors: 5, trunkL: 380, inventoryL: 40, badge: 'bmw', plate: 'yellow',
    tags: ['hatchback', 'benzine', 'nederland', 'bmw'], trafficWeight: 4, parkedWeight: 5,
  },
  bmw_x1: {
    brand: 'BMW', model: 'X1', generation: 'U11', year: 2022, segment: 'SUV', style: 'suv', body: {...B.suv, L: 4.50, W: 1.85, H: 1.64, wb: 2.69},
    engine: ENGINES.tsi, maxSpeed: 33, accel: 12.0, mass: 1630, grip: 1.02, steerLock: .50, brake: 1.12,
    seats: 5, doors: 5, trunkL: 540, inventoryL: 56, badge: 'bmw', plate: 'yellow',
    tags: ['suv', 'benzine', 'nederland', 'bmw'], trafficWeight: 3, parkedWeight: 4,
  },
  vw_up: {
    brand: 'Volkswagen', model: 'up!', generation: '121', year: 2016, segment: 'A', style: 'compact', body: {...B.compact, L: 3.60, W: 1.65, H: 1.50, wb: 2.42, r: .29},
    engine: ENGINES.small, maxSpeed: 27, accel: 9.6, mass: 960, grip: .98, steerLock: .56, brake: 1.04,
    seats: 4, doors: 5, trunkL: 251, inventoryL: 24, badge: 'vw', plate: 'yellow',
    tags: ['stadsauto', 'benzine', 'nederland', 'volkswagen'], trafficWeight: 6, parkedWeight: 7,
  },
  vw_tiguan: {
    brand: 'Volkswagen', model: 'Tiguan', generation: 'AD1', year: 2020, segment: 'SUV', style: 'suv', body: {...B.suv, L: 4.51, W: 1.84, H: 1.67, wb: 2.68},
    engine: ENGINES.tdi, maxSpeed: 32, accel: 10.6, mass: 1640, grip: 1.0, steerLock: .50, brake: 1.1,
    seats: 5, doors: 5, trunkL: 615, inventoryL: 60, badge: 'vw', plate: 'yellow',
    tags: ['suv', 'diesel', 'nederland', 'volkswagen'], trafficWeight: 5, parkedWeight: 6,
  },
  vw_passat: {
    brand: 'Volkswagen', model: 'Passat Variant', generation: 'B8', year: 2019, segment: 'D', style: 'estate', body: {...B.estate, L: 4.77, W: 1.83, H: 1.52, wb: 2.79},
    engine: ENGINES.tdi, maxSpeed: 34, accel: 11.6, mass: 1580, grip: 1.03, steerLock: .50, brake: 1.12,
    seats: 5, doors: 5, trunkL: 650, inventoryL: 62, badge: 'vw', plate: 'yellow',
    tags: ['stationwagen', 'diesel', 'nederland', 'volkswagen'], trafficWeight: 5, parkedWeight: 6,
  },
  toyota_yaris: {
    brand: 'Toyota', model: 'Yaris', generation: 'XP210', year: 2020, segment: 'B', style: 'compact', body: {...B.compact, L: 3.94, W: 1.75, H: 1.51, wb: 2.51},
    engine: ENGINES.hybrid, maxSpeed: 30, accel: 11.8, mass: 1195, grip: 1.02, steerLock: .54, brake: 1.1,
    seats: 5, doors: 5, trunkL: 286, inventoryL: 32, badge: 'toyota', plate: 'yellow',
    tags: ['stadsauto', 'hybride', 'nederland', 'toyota'], trafficWeight: 6, parkedWeight: 7,
  },
  renault_clio: {
    brand: 'Renault', model: 'Clio', generation: 'V', year: 2019, segment: 'B', style: 'compact', body: {...B.compact, L: 4.05, W: 1.80, H: 1.44, wb: 2.58},
    engine: ENGINES.renault, maxSpeed: 30, accel: 11.4, mass: 1180, grip: 1.0, steerLock: .53, brake: 1.08,
    seats: 5, doors: 5, trunkL: 391, inventoryL: 36, badge: 'renault', plate: 'yellow',
    tags: ['stadsauto', 'benzine', 'nederland', 'renault'], trafficWeight: 7, parkedWeight: 8,
  },
  opel_astra: {
    brand: 'Opel', model: 'Astra', generation: 'K', year: 2015, segment: 'C', style: 'hatch', body: {...B.hatch, L: 4.37, W: 1.81, wb: 2.66},
    engine: ENGINES.tsiLow, maxSpeed: 31, accel: 11.8, mass: 1280, grip: 1.0, steerLock: .52, brake: 1.1,
    seats: 5, doors: 5, trunkL: 370, inventoryL: 40, badge: 'opel', plate: 'yellow',
    tags: ['hatchback', 'benzine', 'nederland', 'opel'], trafficWeight: 5, parkedWeight: 6,
  },
  peugeot_208: {
    brand: 'Peugeot', model: '208', generation: 'II', year: 2019, segment: 'B', style: 'compact', body: {...B.compact, L: 4.06, W: 1.75, H: 1.43, wb: 2.54},
    engine: ENGINES.small, maxSpeed: 30, accel: 11.0, mass: 1150, grip: 1.0, steerLock: .54, brake: 1.08,
    seats: 5, doors: 5, trunkL: 311, inventoryL: 34, badge: 'peugeot', plate: 'yellow',
    tags: ['stadsauto', 'benzine', 'nederland', 'peugeot'], trafficWeight: 5, parkedWeight: 6,
  },
  skoda_octavia: {
    brand: 'Skoda', model: 'Octavia', generation: 'IV', year: 2020, segment: 'D', style: 'liftback', body: {...B.liftback, L: 4.69, W: 1.83, wb: 2.69},
    engine: ENGINES.tdi, maxSpeed: 33, accel: 11.6, mass: 1440, grip: 1.02, steerLock: .51, brake: 1.14,
    seats: 5, doors: 5, trunkL: 600, inventoryL: 58, badge: 'skoda', plate: 'yellow',
    tags: ['liftback', 'diesel', 'nederland', 'skoda'], trafficWeight: 5, parkedWeight: 6,
  },
  ford_focus: {
    brand: 'Ford', model: 'Focus', generation: 'IV', year: 2018, segment: 'C', style: 'hatch', body: {...B.hatch, L: 4.38, W: 1.83, wb: 2.70},
    engine: ENGINES.tsiLow, maxSpeed: 31, accel: 12.0, mass: 1320, grip: 1.01, steerLock: .52, brake: 1.1,
    seats: 5, doors: 5, trunkL: 375, inventoryL: 41, badge: 'ford', plate: 'yellow',
    tags: ['hatchback', 'benzine', 'nederland', 'ford'], trafficWeight: 5, parkedWeight: 6,
  },
  tesla_model3: {
    brand: 'Tesla', model: 'Model 3', generation: 'Refresh', year: 2021, segment: 'D', style: 'sedan', body: {...B.sedan, L: 4.69, W: 1.85, H: 1.44, wb: 2.88, r: .33},
    engine: ENGINES.ev, maxSpeed: 37, accel: 16.8, mass: 1760, grip: 1.08, steerLock: .50, brake: 1.24,
    seats: 5, doors: 4, trunkL: 425, inventoryL: 50, badge: 'tesla', plate: 'yellow',
    tags: ['sedan', 'elektrisch', 'nederland', 'tesla'], trafficWeight: 3, parkedWeight: 4,
  },
  nissan_qashqai: {
    brand: 'Nissan', model: 'Qashqai', generation: 'J12', year: 2021, segment: 'SUV', style: 'suv', body: {...B.suv, L: 4.43, W: 1.84, H: 1.63, wb: 2.67},
    engine: ENGINES.hybrid, maxSpeed: 31, accel: 10.8, mass: 1570, grip: 1.0, steerLock: .49, brake: 1.1,
    seats: 5, doors: 5, trunkL: 504, inventoryL: 54, badge: 'nissan', plate: 'yellow',
    tags: ['suv', 'hybride', 'nederland', 'nissan'], trafficWeight: 4, parkedWeight: 5,
  },
  citroen_c3: {
    brand: 'Citroen', model: 'C3', generation: 'III', year: 2016, segment: 'B', style: 'compact', body: {...B.compact, L: 4.00, W: 1.75, H: 1.47, wb: 2.54},
    engine: ENGINES.small, maxSpeed: 29, accel: 10.6, mass: 1090, grip: .99, steerLock: .54, brake: 1.06,
    seats: 5, doors: 5, trunkL: 300, inventoryL: 33, badge: 'citroen', plate: 'yellow',
    tags: ['stadsauto', 'benzine', 'nederland', 'citroen'], trafficWeight: 4, parkedWeight: 5,
  },
  kia_picanto: {
    brand: 'Kia', model: 'Picanto', generation: 'JA', year: 2017, segment: 'A', style: 'compact', body: {...B.compact, L: 3.60, W: 1.60, H: 1.49, wb: 2.40, r: .28},
    engine: ENGINES.small, maxSpeed: 27, accel: 9.8, mass: 980, grip: .98, steerLock: .56, brake: 1.02,
    seats: 5, doors: 5, trunkL: 255, inventoryL: 28, badge: 'kia', plate: 'yellow',
    tags: ['stadsauto', 'benzine', 'nederland', 'kia'], trafficWeight: 4, parkedWeight: 5,
  },
  fiat_500: {
    brand: 'Fiat', model: '500', generation: '312', year: 2007, segment: 'A', style: 'compact', body: {...B.compact, L: 3.57, W: 1.63, H: 1.49, wb: 2.30, r: .27},
    engine: ENGINES.small, maxSpeed: 26, accel: 9.4, mass: 940, grip: .98, steerLock: .57, brake: 1.0,
    seats: 4, doors: 3, trunkL: 185, inventoryL: 24, badge: 'fiat', plate: 'yellow',
    tags: ['stadsauto', 'benzine', 'nederland', 'fiat'], trafficWeight: 3, parkedWeight: 4,
  },
};

export const VEHICLE_IDS = Object.keys(VEHICLES);

/** Definitie voor een geïmporteerd model dat (nog) geen catalogusregel heeft. */
export function defFromRecord(record) {
  const v = record?.vehicle || {};
  const model = v.model || String(record?.id || '').replace(/^rc\./, '');
  if (!model) return null;
  const style = v.class || 'hatch';
  const preset = BODY_PRESETS[style] || BODY_PRESETS.hatch;
  const dim = record.dimensions || v.dimensions || {};
  const body = {...preset, ...(v.body || {}), L: +dim.depth || v.body?.L || preset.L, W: +dim.width || v.body?.W || preset.W, H: +dim.height || v.body?.H || preset.H};
  return {
    ...v, id: model, assetId: record?.id || `rc.${model}`, style, body,
    brand: v.brand || record?.source?.author || 'Onbekend', model: v.modelName || v.model || model, generation: v.generation || '',
    year: v.year || 0, segment: v.segment || 'geïmporteerd', engine: v.engine || {type: 'petrol', label: 'onbekend', cylinders: 4, idleHz: 42, hzPerMs: 3.2, filter: 280},
    maxSpeed: v.maxSpeed || 30, accel: v.accel || 11, mass: v.mass || 1400, grip: v.grip || 1, steerLock: v.steerLock || .5, brake: v.brake || 1,
    seats: v.seats || 5, doors: v.doors?.count || v.doors || 5, trunkL: v.trunkL || 0, inventoryL: v.inventoryL || 40,
    badge: v.badge || 'unknown', plate: v.plate || 'yellow',
    tags: record?.tags || ['vehicle', 'geïmporteerd'],
  };
}

/** Catalogus-item met alle defaults ingevuld. */
export function getVehicleDef(id) {
  const d = VEHICLES[id];
  if (!d) return null;
  return {...d, id, assetId: `rc.${id}`, body: {...d.body}};
}

/** Alle modellen die aan een eis voldoen (bijv. style/segment). */
export function selectVehicles(filter = {}) {
  return VEHICLE_IDS.map(getVehicleDef).filter(v => v &&
    (!filter.style || v.style === filter.style) &&
    (!filter.segment || v.segment === filter.segment) &&
    (!filter.commercial || !!v.commercial === !!filter.commercial) &&
    (!filter.brand || v.brand.toLowerCase() === String(filter.brand).toLowerCase()));
}

/** Deterministisch een model kiezen op basis van een gewicht en een random-bron. */
export function weightedVehicle(ids, weightKey = 'trafficWeight', rnd = Math.random) {
  const defs = ids.map(getVehicleDef).filter(Boolean);
  const total = defs.reduce((s, d) => s + (d[weightKey] || 1), 0);
  let r = rnd() * total;
  for (const d of defs) { r -= d[weightKey] || 1; if (r <= 0) return d; }
  return defs[defs.length - 1] || null;
}

/** Fictief Nederlands kenteken in de officiële sidecode-stijlen. */
export function dutchPlate(rnd = Math.random) {
  const L = 'BDFGHJKLNPRSTVXZ', R = 'BDFGHJKLNPRSTVXZ';
  const letters = n => Array.from({length: n}, () => L[Math.floor(rnd() * L.length)]).join('');
  const digits = n => Array.from({length: n}, () => Math.floor(rnd() * 10)).join('');
  const fmts = [
    () => `${letters(2)}-${digits(3)}-${R[Math.floor(rnd() * R.length)]}`,
    () => `${digits(1)}-${letters(3)}-${digits(2)}`,
    () => `${letters(1)}-${digits(3)}-${letters(2)}`,
    () => `${letters(3)}-${digits(2)}-${letters(1)}`,
    () => `${digits(2)}-${letters(3)}-${digits(1)}`,
  ];
  return fmts[Math.floor(rnd() * fmts.length)]();
}

/** Sanity-check voor de catalogus (unit-testbaar, geen three.js). */
export function validateCatalog() {
  const errors = [];
  for (const [id, d] of Object.entries(VEHICLES)) {
    if (!/^[a-z0-9_]+$/.test(id)) errors.push(`${id}: ongeldige id`);
    const b = d.body || {};
    for (const k of ['L', 'W', 'H', 'wb', 'r']) if (!(b[k] > 0)) errors.push(`${id}: body.${k} ontbreekt`);
    if (b.wb >= b.L) errors.push(`${id}: wielbasis groter dan lengte`);
    if (!(d.maxSpeed > 0) || !(d.accel > 0)) errors.push(`${id}: prestaties ontbreken`);
    if (!(d.mass > 0)) errors.push(`${id}: massa ontbreekt`);
    if (!d.seats || d.seats < 2) errors.push(`${id}: te weinig stoelen`);
    if (!d.engine?.type) errors.push(`${id}: motorprofiel ontbreekt`);
    if (!d.badge) errors.push(`${id}: merklogo ontbreekt`);
    if (!Array.isArray(d.tags) || !d.tags.length) errors.push(`${id}: tags ontbreken`);
  }
  return {ok: errors.length === 0, errors, count: Object.keys(VEHICLES).length};
}
