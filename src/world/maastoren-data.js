/* Maastoren (Wilhelminakade 1, Kop van Zuid) — maten, stelsels en indeling. Pure module (geen three/DOM).
   Bron: 3D BAG LoD 2.2, pand NL.IMBAG.Pand.0599100000754173 (CC BY 4.0, 3DGI et al.): maaiveld 3,72 m NAP,
   hoofddak 162,1 m, kroon (glazen skylobby boven het dak) 169,6 m, lage schijf 108,8 m, middenblok 45 m,
   parkeerpodium 12–19 m. 44 bouwlagen van 3,6 m (162,1 − 3,7 = 158,4 = 44 × 3,6).
   Stelsels (lokale meters, x oost, z zuid):
     toren   : as langs de lange gevels (36,76° vanaf +x richting +z), oorsprong `origin`
     vleugel : de westvleugel van de hoge schijf staat 19,5° verder gedraaid (gemeten op de dakcontour)
   Interieurs volgen de conventie van RW.addInterior: {cx, cz, yaw, hw, hd}; lokaal u langs de voorgevel,
   v naar binnen (−v = voorgevel). */

const D2R = Math.PI / 180;
export const MT = {
  name: 'Maastoren', adres: 'Wilhelminakade 1', pand: 'NL.IMBAG.Pand.0599100000754173',
  origin: [510, 25],
  ang: 36.76 * D2R,
  wingAng: (36.76 + 19.5) * D2R,
  ground: 3.72,
  roof: 162.1,
  crown: 169.6,
  floorH: 3.6,
  floors: 44,
  url: 'world/maastoren/maastoren.json',
};
export const floorY = n => MT.ground + n * MT.floorH;

/** Stelsel {o:[x,z], ang}: (p,q) → wereld en terug. */
export function frame(ang, o = MT.origin) {
  const c = Math.cos(ang), s = Math.sin(ang);
  return {
    ang, o,
    toWorld: (p, q) => [o[0] + p * c - q * s, o[1] + p * s + q * c],
    toLocal: (x, z) => { const dx = x - o[0], dz = z - o[1]; return [dx * c + dz * s, -dx * s + dz * c]; },
    dir: (dp, dq) => [dp * c - dq * s, dp * s + dq * c],
  };
}
export const TOWER = frame(MT.ang);
export const WING = frame(MT.wingAng);

/** Rechthoek [p0,p1]×[q0,q1] in een stelsel → interieurdoos met de voorgevel aan kant `front` ('-p','+p','-q','+q'). */
export function boxFromRect(F, [p0, p1], [q0, q1], front) {
  const [cx, cz] = F.toWorld((p0 + p1) / 2, (q0 + q1) / 2);
  const ax = front[1], sgn = front[0] === '-' ? 1 : -1; // binnenwaarts = weg van de voorgevel
  const din = ax === 'p' ? F.dir(sgn, 0) : F.dir(0, sgn);
  const along = ax === 'p' ? (q1 - q0) / 2 : (p1 - p0) / 2, deep = ax === 'p' ? (p1 - p0) / 2 : (q1 - q0) / 2;
  return {cx, cz, yaw: Math.atan2(din[0], din[1]), hw: along, hd: deep};
}
/** Lokaal (u,v) van een interieurdoos ↔ wereld (zelfde formules als RW.interiorWorld/interiorLocal). */
export const boxWorld = (B, u, v) => { const c = Math.cos(B.yaw), s = Math.sin(B.yaw); return [B.cx + u * c + v * s, B.cz - u * s + v * c]; };
export const boxLocal = (B, x, z) => { const dx = x - B.cx, dz = z - B.cz, c = Math.cos(B.yaw), s = Math.sin(B.yaw); return [dx * c - dz * s, dx * s + dz * c]; };

// rechthoeken binnen de gevels (35 cm binnen de 3D BAG-contour)
const WING_RECT = [[-30.6, -4.4], [-4.6, 8.1]];
export const UNITS = {
  lobby: {
    key: 'lobby', name: 'Maastoren — lobby', floorN: 0, ceilH: 7.2,
    ...boxFromRect(WING, ...WING_RECT, '-p'), door: {u: 0, w: 4.2},
  },
  studio: {
    key: 'studio', property: 'maastoren.studio', name: 'Rivierstudio', floorN: 40, ceilH: 3.0, level: true,
    ...boxFromRect(TOWER, [0.5, 14.3], [-7.4, -0.4], '-q'), door: null,
  },
  penthouse: {
    key: 'penthouse', property: 'maastoren.penthouse', name: 'Maas Penthouse', floorN: 42, ceilH: 6.6, level: true,
    ...boxFromRect(WING, ...WING_RECT, '-p'), door: null,
  },
};
for (const U of Object.values(UNITS)) {
  U.floor = floorY(U.floorN) + (U.floorN === 0 ? .02 : 0);
  U.ceil = U.floor + U.ceilH;
  // liftdeur in de achterwand (v = +hd), midden; spelerpositie 1,4 m ervoor
  U.lift = {u: U.key === 'studio' ? 3.2 : 0, v: U.hd - 1.4};
}
// Plattegronden in lokale (u,v)-meters. walls: [u0,v0,u1,v1] (botsing + bouw), boxes: vaste meubels [u0,v0,u1,v1,label]
// (botsing), rooms: labels voor de plattegrond in de UI, bed: slaapplek (opslaan/uitrusten).
UNITS.penthouse.privV = 4;        // achter v = 4: privévertrekken met verlaagd plafond (galerij erboven)
UNITS.penthouse.privCeil = 3.3;
UNITS.penthouse.walls = [
  [-6.35, 4, -0.9, 4], [0.9, 4, 6.35, 4],                          // voorwanden slaapkamer / werkkamer
  [-0.9, 4, -0.9, 9.0], [-0.9, 10.2, -0.9, 13.1],                   // gang west (deur slaapkamer)
  [0.9, 4, 0.9, 5.2], [0.9, 6.3, 0.9, 10.6], [0.9, 11.7, 0.9, 13.1], // gang oost (deuren werkkamer, badkamer)
  [-6.35, 10.5, -2.6, 10.5], [-1.6, 10.5, -0.9, 10.5],              // inloopkast
  [0.9, 8.5, 6.35, 8.5],                                            // werkkamer | badkamer
];
UNITS.penthouse.boxes = [
  [1.05, 3.3, 6.3, 3.98, 'keuken'], [2.0, .6, 5.4, 1.6, 'kookeiland'], [-4.1, -.3, -2.5, 1.3, 'eettafel'],
  [3.6, -11.8, 5.85, -10.2, 'vleugel'], [-3.05, 5.9, -.95, 7.7, 'bed'], [4.35, 9.95, 6.2, 11.7, 'bad'],
  [1.4, 8.55, 4.6, 9.15, 'wastafel'], [2.0, 7.6, 4.2, 8.45, 'bureau'],
];
UNITS.penthouse.rooms = [
  {u: -.5, v: -8.5, name: 'Woonkamer · vide 6,4 m'}, {u: -1.2, v: .8, name: 'Keuken & eten'},
  {u: -3.6, v: 7.6, name: 'Master suite'}, {u: -3.6, v: 11.8, name: 'Inloopkast'},
  {u: 3.6, v: 6.2, name: 'Werkkamer'}, {u: 3.6, v: 11.0, name: 'Badkamer'}, {u: 0, v: 12.3, name: 'Lift'},
];
UNITS.penthouse.bed = {u: -3.5, v: 5.25};
UNITS.penthouse.windows = ['-v', '-u', '+u'];

UNITS.studio.walls = [[-6.9, .4, -3.6, .4], [-3.6, .4, -3.6, .9], [-3.6, 1.9, -3.6, 3.5]];
UNITS.studio.boxes = [
  [-3.3, 2.85, 1.7, 3.5, 'keuken'], [-6.85, -2.6, -4.75, -.8, 'bed'], [-1.9, 1.05, .3, 1.6, 'bar'],
];
UNITS.studio.rooms = [
  {u: 3.6, v: -1, name: 'Woonkamer'}, {u: -1, v: 2.2, name: 'Keuken'}, {u: -5.6, v: -1.7, name: 'Slapen'},
  {u: -5.3, v: 2, name: 'Badkamer'}, {u: 3.2, v: 2.8, name: 'Lift'},
];
UNITS.studio.bed = {u: -4.2, v: -1.7};
UNITS.studio.windows = ['-v', '+u'];

UNITS.lobby.walls = [];
UNITS.lobby.windows = ['-v'];
UNITS.lobby.boxes = [[-2.8, 1.1, 2.8, 2.1, 'receptie']];
UNITS.lobby.rooms = [{u: 0, v: -6, name: 'Lobby'}, {u: 0, v: 1.6, name: 'Receptie'}, {u: 0, v: 11.5, name: 'Liften'}];

/** Ceiling op (u,v) in een unit (penthouse: verlaagd boven de privévertrekken). */
export function ceilAtLocal(U, u, v) { return U.privV !== undefined && v > U.privV ? U.floor + U.privCeil : U.ceil; }
/** Staat (x,z,y) naast het bed van een unit? */
export function nearBed(U, x, z, y, r = 1.5) {
  if (!U.bed || (y !== undefined && (y < U.floor - 1 || y > U.ceil))) return false;
  const [u, v] = boxLocal(U, x, z); return Math.hypot(u - U.bed.u, v - U.bed.v) < r;
}
/** Botsdozen + wanden van een unit als segmenten in lokaal (u,v). */
export function unitSegments(U) {
  const out = (U.walls || []).map(w => w.slice(0, 4));
  for (const [u0, v0, u1, v1] of U.boxes || []) out.push([u0, v0, u1, v0], [u1, v0, u1, v1], [u1, v1, u0, v1], [u0, v1, u0, v0]);
  return out;
}

// lobby: vier liften in de achterwand
UNITS.lobby.liftDoors = [-4.2, -1.4, 1.4, 4.2];
UNITS.lobby.lift.u = 0;

/** Voorplein vóór de entree (lobbystelsel): natuurstenen kadeplateau op maaiveldhoogte (3D BAG 3,72 m NAP).
 *  Het terreinraster kent deze strook als water/±0,4 m; het plateau maakt hem begaanbaar. */
export const PLAZA = {u0: -16, u1: 18, v0: -UNITS.lobby.hd - 14, v1: -UNITS.lobby.hd};
export const plazaRing = () => [[PLAZA.u0, PLAZA.v0], [PLAZA.u1, PLAZA.v0], [PLAZA.u1, PLAZA.v1], [PLAZA.u0, PLAZA.v1]].map(([u, v]) => boxWorld(UNITS.lobby, u, v));

export const LIFT_STOPS = [
  {key: 'lobby', label: 'Lobby', floorLabel: '0', unit: 'lobby'},
  {key: 'studio', label: 'Rivierstudio', floorLabel: '40', unit: 'studio', property: 'maastoren.studio'},
  {key: 'penthouse', label: 'Maas Penthouse', floorLabel: '42', unit: 'penthouse', property: 'maastoren.penthouse'},
];

/** Staat (x,z,y) bij de lift van een unit (binnen `r` m van de spelerplek voor de liftdeur)? */
export function nearLift(U, x, z, y, r = 1.6) {
  if (y !== undefined && (y < U.floor - 1 || y > U.ceil)) return false;
  const [u, v] = boxLocal(U, x, z);
  if (U.liftDoors) return v > U.hd - 2.6 && Math.abs(u) < 6;
  return Math.hypot(u - U.lift.u, v - U.lift.v) < r;
}
export function liftSpot(U) { const [x, z] = boxWorld(U, U.lift.u, U.lift.v); return {x, z, y: U.floor, yaw: U.yaw + Math.PI}; }
/** Welke Maastoren-unit bevat (x,z,y)? */
export function unitAt(x, z, y) {
  for (const U of Object.values(UNITS)) {
    if (U.level && (y === undefined || y < U.floor - 1.2 || y > U.ceil + .5)) continue;
    if (!U.level && y !== undefined && y > U.ceil + 1.5) continue;
    const [u, v] = boxLocal(U, x, z);
    if (Math.abs(u) < U.hw && Math.abs(v) < U.hd) return U;
  }
  return null;
}
/** Verdiepingsteller voor de liftanimatie: van verdieping a naar b in `t` (0..1), versnellen/afremmen. */
export function liftFloorAt(a, b, t) {
  const k = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  return Math.round(a + (b - a) * k);
}
