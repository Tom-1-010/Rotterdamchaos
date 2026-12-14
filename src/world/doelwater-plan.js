// Politiebureau Doelwater (Doelwater 5, Rotterdam-Centrum) — plattegrond (puur, testbaar).
//
// Bronnen (gemeten, niet geschat):
//  - BAG-panden 0599100000621732 (Doelwater 5, M. Struijs / Gemeentewerken, 1981–1993; 24.625 m² kantoor)
//    en 0599100000631320 (oostvleugel aan het Haagseveer, bouwjaar 1935) via PDOK BAG WFS, omgerekend naar
//    lokale meters (x oost, z zuid) met tools/worldgen/geo.mjs;
//  - 3D BAG: maaiveld 0,14 m NAP, dak 23,3–27,1 m (hoofdbouw), 23,0 m (oostvleugel), 4,7 m (binnenhof);
//  - PDOK-luchtfoto (Actueel_orthoHR): binnenhof, laag hoekblok met dakpaviljoen (zuidwest), ronde toren;
//  - Wikimedia Commons-foto's (gevel): mintgroene tegelgevel, betegelde arcadekolommen langs het Doelwater,
//    glasgevel met magenta kozijnen, roze hoekblok met koperen torentjes en dakpaviljoen, bruine cilinder.
// Het interieur is een interpretatie (geen openbare binnenfoto's van een politiebureau): publieksbalie,
// aangiftekamers, cellencomplex, dienstgarage in de binnenhof, kantoorverdiepingen, binnentuin, dakterras.
import {BuildingPlan} from './building-plan.js';
import {pointInPoly} from './structures.js';

// --- BAG-contouren (lokaal, vereenvoudigd: punten < 0,3 m uit de lijn weggelaten) ---
const a = {
  a1: [-401.96, -1659.2], a2: [-395.3, -1664.97], a3: [-398.52, -1669.39], a4: [-396.28, -1673.83], a5: [-397.62, -1674.89],
  a6: [-399.11, -1676.71], a7: [-402.02, -1681.67], a8: [-403.39, -1683.14], a9: [-406.18, -1684.64], a10: [-410.19, -1684.88],
  a11: [-435.4, -1634.91], a12: [-443.23, -1619.39], a13: [-440.55, -1618.04], a14: [-443.23, -1612.74], a15: [-445.73, -1607.78],
  a16: [-441.4, -1602.61], a17: [-436.08, -1604.17], a18: [-430.46, -1605.82], a19: [-429.54, -1602.97], a20: [-382.19, -1616.93],
  a21: [-383.09, -1619.81], a22: [-377.22, -1621.55], a23: [-375.26, -1622.22],
};
// binnenhof (luchtfoto): A en C liggen op de gedeelde gevel met de oostvleugel
const A = [-400.6, -1657.33], B = [-419.9, -1623.1], C = [-381.8, -1631.25];
// laag hoekblok (zuidwest) met dakterras
const S = [-422.5, -1605.05], Sb = [-422.7, -1609.8], I = [-427.9, -1622.5];

export const DW = {
  name: 'Politiebureau Doelwater', adres: 'Doelwater 5',
  VU: [a.a1, a.a2, a.a3, a.a4, a.a5, a.a6, a.a7, a.a8, a.a9, a.a10, a.a11, a.a12, I, Sb, S, a.a20, a.a21, a.a22, a.a23, C, B, A],
  SWB: [a.a12, a.a13, a.a14, a.a15, a.a16, a.a17, a.a18, a.a19, S, Sb, I],
  E: [[-391.88, -1667.79], [-393.65, -1666.33], a.a2, a.a1, A, C, a.a23, [-373.6, -1616.63], [-370.78, -1607.05], [-369.41, -1602.32],
    [-372.26, -1601.49], [-369.66, -1592.64], [-380.76, -1589.24], [-380.4, -1586.02], [-369.3, -1589.41], [-367.22, -1584.4],
    [-341.17, -1592.1], [-337.85, -1593.09], [-339.88, -1595.89], [-353.92, -1615.33], [-359.78, -1623.4]],
  COURT: [A, B, C],
  // gevellijnen
  west: [a.a12, a.a10],
  south: [a.a19, a.a20],
  // assen van de vleugels (midden van de gang), richting en lokale assen
  axW: {p0: [-434.48, -1614.98], dir: [0.4504, -0.8928]},
  axS: {p0: [-431.89, -1610.93], dir: [0.9592, -0.2828]},
  axE: {p0: [-369.91, -1626.08], dir: [-0.585, -0.811]},
  doors: {
    publiek: [-426, -1604.0], noord: [-408.2, -1684.8], doelwater: [-401, -1611.4], haagseveer: [-346.9, -1605.6],
    poortOost: [-378.02, -1648.59], poortHof: [-388.72, -1640.87], terras: [-425.3, -1616.15],
  },
  levels: null, // gevuld door planDoelwater
};
// hal (publieksbalie): plek waar je na "GEPAKT!" de borg betaalt
DW.hall = {x: -432.5, z: -1610.5, yaw: Math.PI * .9};

const on = (ax, u, v) => { const d = ax.dir, n = [-d[1], d[0]]; return [ax.p0[0] + d[0] * u + n[0] * v, ax.p0[1] + d[1] * u + n[1] * v]; };
const distLine = (p, [q, r]) => { const dx = r[0] - q[0], dz = r[1] - q[1], L = Math.hypot(dx, dz); return Math.abs((p[0] - q[0]) * dz - (p[1] - q[1]) * dx) / L; };

export function planDoelwater(g0 = 0.15) {
  const L = [g0 + 0.12, g0 + 4.62];
  for (let k = 2; k <= 7; k++) L.push(L[k - 1] + 3.3);
  DW.levels = L;
  const plan = new BuildingPlan({name: DW.name, levels: L});
  plan.footprint = [...DW.VU.slice(0, 11), a.a12, a.a13, a.a14, a.a15, a.a16, a.a17, a.a18, a.a19, a.a20, a.a21, a.a22, a.a23,
    [-373.6, -1616.63], [-370.78, -1607.05], [-369.41, -1602.32], [-372.26, -1601.49], [-369.66, -1592.64], [-380.76, -1589.24], [-380.4, -1586.02],
    [-369.3, -1589.41], [-367.22, -1584.4], [-341.17, -1592.1], [-337.85, -1593.09], [-339.88, -1595.89], [-353.92, -1615.33], [-359.78, -1623.4],
    [-391.88, -1667.79], [-393.65, -1666.33]];
  // gevelstijl per wandstuk
  const vuFacade = (p, q, k) => {
    const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    if (distLine(p, DW.west) < .6 && distLine(q, DW.west) < .6) return 'curtain';
    if (k > 0 && (pointInPoly(m[0] + .01, m[1], expand(DW.COURT, .5)))) return 'mintCourt';
    if (k >= 3 && pointInPoly(m[0], m[1], expand(DW.SWB, .5))) return 'mintCourt';
    return k === 0 && distLine(p, DW.south) < .6 && distLine(q, DW.south) < .6 ? 'arcade' : 'mint';
  };
  plan.volume('VU', DW.VU, 0, 6, {facade: vuFacade, roof: 'roof', parapetStyle: 'mint'});
  plan.volume('SWB', DW.SWB, 0, 2, {facade: 'pink', roof: 'terrace', parapet: 1.1, parapetStyle: 'glassRail'});
  plan.volume('E', DW.E, 0, 5, {facade: 'brick', roof: 'roof', parapetStyle: 'brick'});
  plan.volume('COURT', DW.COURT, 0, 0, {facade: 'mintCourt', roof: 'deck', floor: 'garage'});
  plan.partition('VU', 'COURT', 'courtWall').partition('E', 'COURT', 'courtWall');
  // deuren
  const D = DW.doors;
  plan.door({p: D.publiek, k: 0, w: 2.4, h: 2.8, kind: 'glass', name: 'publieksingang'});
  plan.door({p: D.noord, k: 0, w: 2.2, h: 2.8, kind: 'glass', name: 'noordingang'});
  plan.door({p: D.doelwater, k: 0, w: 1.8, h: 2.6, kind: 'glass'});
  plan.door({p: D.haagseveer, k: 0, w: 2.0, h: 2.8, kind: 'oak', name: 'Haagseveer'});
  plan.door({p: D.poortOost, k: 0, w: 4.2, h: 3.8, kind: 'gate'});
  plan.door({p: D.poortHof, k: 0, w: 4.2, h: 3.8, kind: 'gate'});
  plan.door({p: mid(A, B), k: 0, w: 1.2}).door({p: mid(B, C), k: 0, w: 1.2});
  plan.door({p: lerp(B, A, .3), k: 1, w: 1.4, kind: 'glass'}).door({p: lerp(B, A, .7), k: 1, w: 1.4, kind: 'glass'});
  plan.door({p: mid(C, B), k: 1, w: 1.4, kind: 'glass'}).door({p: lerp(C, A, .5), k: 1, w: 1.4, kind: 'glass'});
  plan.door({p: D.terras, k: 3, w: 1.6, kind: 'glass'});
  // gangen met kantoren / cellen
  plan.wing({vol: 'VU', p0: DW.axW.p0, dir: DW.axW.dir, u0: 10.5, u1: 58, spacing: 4, maxDepth: 11.5, floors: [0, 1, 2, 3, 4, 5, 6],
    sides: [{s: -1, u0: 10.5, u1: 58}, {s: 1, u0: 15.8, u1: 54}], furnish: 'office'});
  plan.wing({vol: 'VU', p0: DW.axS.p0, dir: DW.axS.dir, u0: 13, u1: 52, spacing: 3.6, maxDepth: 9.5, floors: [0, 1, 2, 3, 4, 5, 6],
    sides: [{s: 1, u0: 13, u1: 49}, {s: -1, u0: 16.3, u1: 52}], furnish: 'office'});
  plan.wing({vol: 'E', p0: DW.axE.p0, dir: DW.axE.dir, u0: -13, u1: 44, spacing: 3.0, maxDepth: 7.5, floors: [0],
    sides: [{s: 1, u0: -13, u1: 20}, {s: 1, u0: 26, u1: 44}, {s: -1, u0: 10.5, u1: 20}, {s: -1, u0: 26, u1: 41}], furnish: 'cell'});
  plan.wing({vol: 'E', p0: DW.axE.p0, dir: DW.axE.dir, u0: -13.2, u1: 44, spacing: 3.6, maxDepth: 7.5, floors: [1, 2, 3, 4, 5],
    sides: [{s: 1, u0: -13.2, u1: 44}, {s: -1, u0: 10, u1: 41.8}], furnish: 'office'});
  // trappenhuizen (ingang aan de gang, trap haaks op de gang)
  const coreAt = (ax, u, side, k1, roof = true, len = 5.4) => {
    const d = ax.dir, n = [-d[1] * side, d[0] * side];
    const e = on(ax, u, side * 1.0);
    plan.core({c: [e[0] + n[0] * len / 2, e[1] + n[1] * len / 2], u: n, len, k0: 0, k1, roof});
  };
  coreAt(DW.axW, 10.5 + 3.958 * 1.5, -1, 7);
  coreAt(DW.axW, 10.5 + 3.958 * 10.5, -1, 7);
  coreAt(DW.axS, 13 + 3.545 * 9.5, 1, 7);
  { const p = on(DW.axE, -16 - 2.7, 0); plan.core({c: p, u: [-DW.axE.dir[0], -DW.axE.dir[1]], len: 5.4, k0: 0, k1: 6, roof: true}); }
  // zones (namen in beeld bij binnenkomst)
  plan.zone('Publieksbalie', DW.SWB, 0);
  plan.zone('Cellencomplex', DW.E, 0);
  plan.zone('Dienstgarage (binnenhof)', DW.COURT, 0);
  plan.zone('Binnentuin', DW.COURT, 1);
  plan.zone('Dakterras met paviljoen', DW.SWB, 3);
  plan.zone('Dak', DW.VU, 7);
  plan.zone('Dak oostvleugel', DW.E, 6);
  furnishDoelwater(plan, L);
  return plan;
}
function mid(p, q) { return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; }
function lerp(p, q, t) { return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; }
export function expand(poly, d) {
  let cx = 0, cz = 0; for (const p of poly) { cx += p[0]; cz += p[1]; } cx /= poly.length; cz /= poly.length;
  return poly.map(p => { const dx = p[0] - cx, dz = p[1] - cz, l = Math.hypot(dx, dz) || 1; return [p[0] + dx / l * d, p[1] + dz / l * d]; });
}

// vaste inrichting: publieksbalie, dienstgarage, binnentuin, dakterras, arcade, torentjes, cilinder
function furnishDoelwater(plan, L) {
  const y0 = L[0];
  // publieksbalie: balie evenwijdig aan de lijn Sb–I, wachtbanken, nummerzuil, schermen
  const bu = [(I[0] - Sb[0]), (I[1] - Sb[1])], bl = Math.hypot(...bu), u = [bu[0] / bl, bu[1] / bl], n = [u[1], -u[0]]; // n wijst naar het westen (hal)
  const yawB = Math.atan2(n[0], n[1]);
  for (let s = 2.2; s < bl - 1.5; s += 2.0) {
    const p = [Sb[0] + u[0] * s + n[0] * 2.6, Sb[1] + u[1] * s + n[1] * 2.6];
    plan.prop('counter', p[0], y0, p[1], yawB);
  }
  plan.box('counterWall', Sb[0] + u[0] * bl / 2 + n[0] * 1.2, y0 + 1.35, Sb[1] + u[1] * bl / 2 + n[1] * 1.2, 0.2, 2.7, bl - 1.2, Math.atan2(u[0], u[1]), true);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const p = [-437.8 + c * 2.6 + r * .4, -1613.5 + r * 2.4 - c * .55];
    plan.prop('bench', p[0], y0, p[1], yawB + Math.PI);
  }
  plan.prop('ticket', -431.4, y0, -1606.8, yawB);
  plan.prop('plant', -443.0, y0, -1606.0, 0).prop('plant', -424.2, y0, -1607.0, 0).prop('plant', -440.6, y0, -1617.5, 0);
  plan.prop('logo', Sb[0] + u[0] * bl / 2 + n[0] * 1.08, y0 + 3.3, Sb[1] + u[1] * bl / 2 + n[1] * 1.08, yawB);
  // dienstgarage in de binnenhof: zes vakken langs de schuine wand, plafondlampen
  const ab = [A[0] - B[0], A[1] - B[1]], abl = Math.hypot(...ab), ua = [ab[0] / abl, ab[1] / abl], na = [-ua[1], ua[0]];
  DW.courtSlots = [];
  for (let k = 0; k < 6; k++) {
    const t = 6 + k * 2.9, p = [B[0] + ua[0] * t + na[0] * 3.4, B[1] + ua[1] * t + na[1] * 3.4];
    DW.courtSlots.push({x: p[0], z: p[1], yaw: Math.atan2(na[0], na[1]), y: y0});
    plan.prop('bayline', p[0] + ua[0] * 1.45, y0, p[1] + ua[1] * 1.45, Math.atan2(na[0], na[1]));
  }
  for (const t of [.25, .5, .75]) for (const s of [.3, .6]) {
    const p = [B[0] + (A[0] - B[0]) * t * (1 - s) + (C[0] - B[0]) * s * t, B[1] + (A[1] - B[1]) * t * (1 - s) + (C[1] - B[1]) * s * t];
    plan.prop('light', p[0], L[1] - .31, p[1], 0);
  }
  // binnentuin op het dek van de dienstgarage
  const cx = (A[0] + B[0] + C[0]) / 3, cz = (A[1] + B[1] + C[1]) / 3;
  plan.prop('planterBig', cx, L[1], cz, 0).prop('tree', cx, L[1] + .55, cz, 0);
  for (const [p, q] of [[A, B], [B, C], [C, A]]) for (const t of [.3, .7]) {
    const m = lerp(p, q, t), d = [cx - m[0], cz - m[1]], l = Math.hypot(...d), at = [m[0] + d[0] / l * 2.2, m[1] + d[1] / l * 2.2];
    plan.prop('benchOut', at[0], L[1], at[1], Math.atan2(d[0], d[1]));
  }
  // dakterras op het hoekblok: paviljoen met kleurige kolommen en golvend dak
  const sw = [-434.5, -1611.5];
  DW.pavilion = {c: sw, r: 5.2, y: L[3]};
  for (let i = 0; i < 6; i++) plan.prop('terraceSet', sw[0] + Math.cos(i * 1.05) * 6.8, L[3], sw[1] + Math.sin(i * 1.05) * 4.8, i);
  // arcadekolommen langs het Doelwater (betegeld, op de rooilijn)
  const [p0, p1] = DW.south, sl = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), us = [(p1[0] - p0[0]) / sl, (p1[1] - p0[1]) / sl], ns = [-us[1], us[0]];
  for (let s = 9; s < sl - 1; s += 4.2) {
    const p = [p0[0] + us[0] * s + ns[0] * .55, p0[1] + us[1] * s + ns[1] * .55];
    if (Math.hypot(p[0] - DW.doors.doelwater[0], p[1] - DW.doors.doelwater[1]) < 1.6) continue;
    plan.box('mint', p[0], y0 + 2.25, p[1], .62, 4.5, .62, Math.atan2(us[0], us[1]), true);
  }
  // torentjes met koperen spits bij de publieksingang
  for (const s of [-2.1, 2.1]) {
    const d = DW.doors.publiek, p = [d[0] + us[0] * s + ns[0] * .95, d[1] + us[1] * s + ns[1] * .95];
    plan.box('pinkDark', p[0], y0 + 3.5, p[1], 1.3, 7, 1.3, Math.atan2(us[0], us[1]), true);
    plan.prop('spire', p[0], y0 + 7, p[1], Math.atan2(us[0], us[1]));
  }
  // bruine cilinder (trappenhuis-opbouw) op de ronde hoek bij de oostvleugel
  plan.prop('cylinder', -382.1, L[7], -1621.9, 0, 1);
}
