// Parkeergarage Meent (Binnenrotte 15, Rotterdam-Centrum) — plattegrond (puur, testbaar).
//
// Bronnen: BAG-pand 0599100000609914 (bouwjaar 1981; verblijfsobject Binnenrotte 15, 13.311 m², overige
// gebruiksfunctie = parkeergarage, ±538 plaatsen volgens de gemeentelijke garagelijst), 3D BAG (maaiveld
// −0,30 m NAP, podium/dakvloer 5,08 m, woningen tot 13,6 m; 5 bouwlagen) en de PDOK-luchtfoto: twee
// parkeerdekken onder een podium met trapsgewijs geschakelde woningen met zonnepanelen.
// Het garage-interieur (vakken, kolommen, helling, trappenhuizen) is een interpretatie volgens de
// gangbare maatvoering (vak 2,5 × 5 m, rijbaan 6 m, kolomraster 7,5 m).
import {BuildingPlan} from './building-plan.js';

// lokale as van het complex (hoofdas uit de BAG-contour, PCA)
export const MG = {
  name: 'Parkeergarage Meent', adres: 'Binnenrotte 15',
  C: [-267.54, -1670.53], U: [0.6651, 0.7468], V: [-0.7468, 0.6651],
  // BAG-contour in (u, v)
  ringUV: [[24.2, -28.3], [24.1, -31.2], [13.4, -30.6], [13.5, -27.7], [3.7, -27.2], [3.6, -30.1], [-7.2, -29.5], [-7, -26.6], [-16.7, -26.1], [-16.8, -29],
    [-27.5, -28.4], [-27.4, -25.5], [-37.2, -25], [-37.3, -27.9], [-48, -27.3], [-47.8, -24.4], [-57.5, -23.9], [-57.7, -26.5], [-68.3, -26.2], [-68.1, -23.3],
    [-67.1, -4.8], [-66.9, -1.7], [-68.6, -1.5], [-69, -4.4], [-71.2, -4.1], [-69.7, 7.5], [-67.8, 7.2], [-67.3, 14.2], [-66.1, 14.1], [-65.2, 30.4],
    [-54.7, 29.9], [-54.8, 27], [-45.1, 26.5], [-45, 29.4], [-34.3, 28.8], [-34.4, 25.9], [-24.7, 25.4], [-24.5, 28.3], [-13.8, 27.7], [-13.9, 24.8],
    [-4.3, 24.3], [-4.1, 27.2], [6.6, 26.6], [6.4, 23.7], [16.3, 23.2], [16.4, 26.1], [27.1, 25.5], [27, 22.6], [36.6, 22.1], [36.8, 25],
    [47.5, 24.4], [47.3, 21.5], [57.1, 21], [57.3, 23.9], [67.9, 23.3], [67.1, 9.3], [68.4, 9.2], [67.9, -0.3], [69.9, -0.4], [70.2, -12.1],
    [68, -12], [67.9, -9.2], [66.1, -9.1], [65, -30.5], [64.7, -33.4], [54.2, -32.8], [54.4, -29.9], [44.5, -29.4], [44.4, -32.3], [33.8, -31.7], [33.9, -28.8]],
  // indeling dekken (v-banden): vakken / rijbanen
  rows: [[-26, -21, 1], [-15, -10, -1], [-10, -5, 1], [1, 6, -1], [6, 11, 1], [16.5, 21, -1]], // [v0, v1, kant van de rijbaan (+1 = rijbaan aan v1-zijde)]
  aisles: [[-21, -15], [-5, 1], [11, 16.5]],
  bayU: [-58.75, 58.75], bayW: 2.5,
  ramp: {u0: 12, u1: 36, v0: -10, v1: -5},
  entry: {u0: -15.35, u1: -8.35, u: -11.85},
  levels: null,
};
export const W = (u, v) => [MG.C[0] + MG.U[0] * u + MG.V[0] * v, MG.C[1] + MG.U[1] * u + MG.V[1] * v];
const yawU = Math.atan2(MG.U[0], MG.U[1]), yawV = Math.atan2(MG.V[0], MG.V[1]);
const rectUV = (u0, u1, v0, v1) => [W(u0, v0), W(u1, v0), W(u1, v1), W(u0, v1)];

export function planMeent(g0 = -0.3) {
  const L0 = g0 + 0.06, L = [L0, L0 + 2.65, L0 + 5.3];
  MG.levels = L;
  const plan = new BuildingPlan({name: MG.name, levels: L});
  const ring = MG.ringUV.map(([u, v]) => W(u, v));
  plan.footprint = ring;
  plan.volume('G', ring, 0, 1, {facade: (p, q, k) => (k === 0 ? 'garage0' : 'garage1'), roof: 'podium', ground: 'garage', floor: 'garage', parapet: 1.1, parapetStyle: 'podiumRail'});
  // inrit (noordoostgevel) en voetgangersdeuren
  const entry = W(MG.entry.u, -24);
  MG.entry.p = entry; MG.entry.yaw = yawV;
  plan.door({p: W(MG.entry.u, -26.35), k: 0, w: 7.0, h: 2.4, kind: 'entry', name: 'inrit'});
  plan.door({p: W(50.5, -29.7), k: 0, w: 1.4, h: 2.2, kind: 'steel', name: 'voetgangers NO'});
  plan.door({p: W(-50, 26.75), k: 0, w: 1.4, h: 2.2, kind: 'steel', name: 'voetgangers ZW'});
  // trappenhuizen naar het podium
  plan.core({c: W(56.3, -21 - 2.7), u: [-MG.V[0], -MG.V[1]], len: 5.4, k0: 0, k1: 2, roof: true});
  plan.core({c: W(-56.3, 16.5 + 2.7), u: MG.V, len: 5.4, k0: 0, k1: 2, roof: true});
  // helling tussen de dekken (rij C), sparing in dek 1 en vangrails
  const R = MG.ramp;
  plan.ramp({a: W(R.u0, (R.v0 + R.v1) / 2), b: W(R.u1, (R.v0 + R.v1) / 2), w: R.v1 - R.v0, y0: L[0], y1: L[1]});
  plan.hole(1, rectUV(R.u0 - .1, R.u1 + .02, R.v0, R.v1));
  for (const v of [R.v0, R.v1]) plan.wall(W(R.u0 + 5, v), W(R.u1, v), L[0], L[1], 'garageRail', {t: .25});
  plan.wall(W(R.u1, R.v0), W(R.u1, R.v1), L[0], L[1], 'garageRail', {t: .25});
  for (const v of [R.v0, R.v1]) plan.wall(W(R.u0, v), W(R.u1 - 1.5, v), L[1], L[1] + 1.0, 'garageRail', {t: .25});
  plan.wall(W(R.u0, R.v0), W(R.u0, R.v1), L[1], L[1] + 1.0, 'garageRail', {t: .25});
  // kolommen (raster 7,5 m op de rugzijde van de vakken en langs de gevels)
  for (let u = -52.5; u <= 52.5; u += 7.5) for (const v of [-10, 6]) for (let k = 0; k < 2; k++) {
    const p = W(u, v); plan.box('column', p[0], L[k] + 1.3, p[1], .5, 2.6, .5, yawU, true);
  }
  // parkeervakken (per dek)
  MG.slots = [];
  for (let k = 0; k < 2; k++) for (const [v0, v1, side] of MG.rows) for (let u = MG.bayU[0]; u < MG.bayU[1] - .1; u += MG.bayW) {
    const um = u + MG.bayW / 2;
    if (v0 === R.v0 && um > R.u0 - 2 && um < R.u1 + 2) continue; // helling
    if (k === 0 && v0 === -26 && um > MG.entry.u0 - 1.3 && um < MG.entry.u1 + 1.3) continue; // inrit
    if ((v0 === -26 && um > 53 && um < 59.8) || (v0 === 16.5 && um < -53 && um > -59.8)) continue; // trappenhuizen
    if (k === 0 && ((v0 === -26 && um > 49 && um < 52) || (v0 === 16.5 && um > -51.5 && um < -48.5))) continue; // voetgangersdeuren
    const vm = (v0 + v1) / 2, p = W(um, vm);
    const facing = side > 0 ? yawV : yawV + Math.PI; // neus naar de muur, achterkant naar de rijbaan
    MG.slots.push([+p[0].toFixed(2), +p[1].toFixed(2), +(facing).toFixed(3), +(L[k] + .05).toFixed(2), k]);
    plan.prop('bay', p[0], L[k], p[1], yawU, 1);
  }
  // verlichting (tl-armaturen boven de rijbanen) en pijlen
  for (let k = 0; k < 2; k++) {
    for (const [a0, a1] of MG.aisles) for (let u = -60; u <= 60; u += 5) { const p = W(u, (a0 + a1) / 2); plan.prop('tube', p[0], L[k + 1] - .32, p[1], yawU); }
    for (const um of [-62.5, 62.5]) for (let v = -24; v <= 20; v += 5) { const p = W(um, v); plan.prop('tube', p[0], L[k + 1] - .32, p[1], yawV); }
    for (const [a0, a1] of MG.aisles) for (const u of [-40, -10, 25, 50]) { const p = W(u, (a0 + a1) / 2); plan.prop('arrow', p[0], L[k], p[1], yawU + (a0 === -5 ? Math.PI : 0)); }
  }
  // slagbomen, betaalautomaten, borden
  { const e = MG.entry.u, p = W(e - 1.75, -23.8), q = W(e + 1.75, -23.8); plan.prop('barrier', p[0], L[0], p[1], yawU).prop('barrier', q[0], L[0], q[1], yawU + Math.PI); }
  { const p = W(MG.entry.u + .05, -23.8); plan.prop('ticketPost', p[0], L[0], p[1], yawV + Math.PI); }
  { const p = W(48.3, -25.8); plan.prop('payStation', p[0], L[0], p[1], yawU); }
  { const p = W(-52.2, 21.5); plan.prop('payStation', p[0], L[0], p[1], yawU + Math.PI); }
  // woningen op het podium: getrapt geschakelde blokjes (3 lagen) met patio's, rond een voetgangersstraat
  MG.houses = [];
  const P = L[2], H = 2.85;
  const cellsU = 12, du = 132 / cellsU, vBands = [[-26.5, -16.8], [-14.8, -5.2], [1.4, 11], [13, 22.6]];
  for (let j = 0; j < vBands.length; j++) for (let i = 0; i < cellsU; i++) {
    const u0 = -66 + i * du + .4, u1 = u0 + du - .8, [v0, v1] = vBands[j];
    const patio = (i * 7 + j * 3) % 5 === 2 || ((i + j) % 2 === 1 && (i * 5 + j) % 3 === 0);
    if (patio) { const c = W((u0 + u1) / 2, (v0 + v1) / 2); plan.prop('patio', c[0], P, c[1], yawU); continue; }
    const floors = (i + j) % 3 === 0 ? 2 : 3, shift = ((i + j) % 2 ? 1 : -1) * .9;
    const poly = rectUV(u0, u1, v0 + Math.max(0, shift), v1 + Math.min(0, shift));
    MG.houses.push({poly, floors, solar: (i * 3 + j) % 2 === 0});
    for (let f = 0; f < floors; f++) for (let e = 0; e < 4; e++) plan.wall(poly[e], poly[(e + 1) % 4], P + f * H, P + (f + 1) * H, 'house', {part: 'facade', t: .3, collide: f === 0});
    plan.slab(poly, P + floors * H, 'houseRoof', {ceil: false});
    // voordeur aan de straatzijde
    const dv = j === 1 ? v1 + Math.min(0, shift) : j === 2 ? v0 + Math.max(0, shift) : (j === 0 ? v1 + Math.min(0, shift) : v0 + Math.max(0, shift));
    const d = W((u0 + u1) / 2, dv); plan.prop('frontDoor', d[0], P, d[1], j === 0 || j === 1 ? yawV + Math.PI : yawV);
  }
  // bomen in plantvakken op het podium (voetgangersstraat)
  for (let u = -60; u <= 60; u += 12) { const p = W(u, -2); plan.prop('planterTree', p[0], P, p[1], yawU); }
  plan.zone('Parkeergarage Meent — niveau 0', ring, 0);
  plan.zone('Parkeergarage Meent — niveau 1', ring, 1);
  plan.zone('Podium boven de garage', ring, 2);
  return plan;
}
export {rectUV, yawU, yawV};
