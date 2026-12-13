// Stadhuisplein (Rotterdam-Centrum), nagebouwd naar de PDOK-luchtfoto (Actueel_orthoHR, 8 px/m) en
// OpenStreetMap/Overture-POI's: de terrasvelden voor de horecarij, de glazen wintertuinen tegen de
// gevel, parasols, terrasschermen, heaters, de ronde boombank bij de Coolsingel, De Après
// Skihut (Stadhuisplein 29) met een eigen chaletgevel en een begaanbaar interieur.
//
// Coördinaten: lokale meters van de hoofdwereld (x oost, z zuid), gemeten op de luchtfoto met de
// BGT-pandcontouren als controle (die vallen er op < 0,5 m op).
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {buildPleinPanden, setPandenNight, pandRings} from './stadhuisplein-panden.js';
import {buildVloer} from './stadhuisplein-vloer.js';

/* ---------------- gemeten geometrie ---------------- */
export const PLEIN = {
  bbox: [-662, -1530, -520, -1455], // [minX, minZ, maxX, maxZ]
  // terrasveld west/midden: voor Bambooz, Get Back, Beau, Café 't Fust, Coconuts en Het Stadhuisplein
  T1: [[-646.8, -1480], [-625.3, -1483.7], [-589.4, -1493.6], [-588.7, -1485.1], [-614.2, -1476.1], [-645.3, -1466.7]],
  // terrasveld noordoost: Amigo, Cornelis Bar & Kitchen, The Grit
  T2: [[-577, -1500.9], [-540.9, -1513], [-539.5, -1504.2], [-575.4, -1492.5]],
  // glazen wintertuinen tegen de gevel (strook van ±3 m)
  WINTERTUIN: [[-625.3, -1483.4], [-581.7, -1499], [-582.6, -1502], [-626.2, -1486.5]],
  monument: [-524.9, -1530.9], // ronde boombank (geen monument: Mapillary 2020)
};
export function inPlein(x, z) { const b = PLEIN.bbox; return x > b[0] && x < b[2] && z > b[1] && z < b[3]; }
export function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
function distToPolyEdge(x, z, poly) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i], dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L));
    best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return best;
}

// De Après Skihut: de 5,5 m brede uitbouw in de BGT-contour van het westblok (tussen Bambooz en
// Get Back). Voorgevel = BGT-segment (-639,5;-1483,7)→(-634,3;-1485,6), 25 cm naar buiten zodat de
// chaletgevel vóór de fotogrammetriegevel ligt.
const P0 = [-636.9, -1484.65], TL = Math.hypot(5.2, -1.9), T = [5.2 / TL, -1.9 / TL];
// interieurstelsel: u-as = -T (naar het westen), v-as = naar binnen (noord)
const YAW = Math.atan2(T[1], -T[0]);
export const SKIHUT = {
  name: 'De Après Skihut', adres: 'Stadhuisplein 29',
  hw: 2.6, hd: 6, yaw: YAW, ceilH: 3.5,
  door: {u: -1.15, w: 1.5},
};
{
  const c = Math.cos(YAW), s = Math.sin(YAW), vin = [s, c];
  const fx = P0[0] - vin[0] * .25, fz = P0[1] - vin[1] * .25;
  SKIHUT.front = [fx, fz];
  SKIHUT.cx = fx + vin[0] * SKIHUT.hd; SKIHUT.cz = fz + vin[1] * SKIHUT.hd;
}

// vrije looproute naar de deur van de Skihut (geen tafels of parasols)
function inDoorPath(x, z) {
  const c = Math.cos(SKIHUT.yaw), s = Math.sin(SKIHUT.yaw), dx = x - SKIHUT.front[0], dz = z - SKIHUT.front[1];
  const u = dx * c - dz * s, f = dx * s + dz * c;
  return Math.abs(u - SKIHUT.door.u) < 2.2 && f > -6.5 && f < .5;
}

/* ---------------- registratie (vóór het laden van de winkelpuien) ---------------- */
export function registerStadhuisplein(RW) {
  if (!RW.addInterior || RW.interiors.some(I => I.name === SKIHUT.name)) return;
  const floor = RW.groundAt(SKIHUT.front[0], SKIHUT.front[1]) + .12;
  RW.addInterior({name: SKIHUT.name, cx: SKIHUT.cx, cz: SKIHUT.cz, yaw: SKIHUT.yaw, hw: SKIHUT.hw, hd: SKIHUT.hd,
    floor, ceil: floor + SKIHUT.ceilH, door: SKIHUT.door});
  SKIHUT.floor = floor;
  // wintertuinen: glaswand aan de pleinkant (W0→W1) met openingen, plus kopse kanten
  const W = PLEIN.WINTERTUIN, a = W[1], b = W[0], wall = (p, q) => RW.extraSegs.push([p[0], p[1], q[0], q[1]]);
  wall(W[0], W[3]); wall(W[1], W[2]);
  const L = Math.hypot(a[0] - b[0], a[1] - b[1]), n = 5, gap = 1.6;
  for (let k = 0; k < n; k++) {
    const t0 = k / n + (k ? gap / 2 / L : 0), t1 = (k + 1) / n - (k < n - 1 ? gap / 2 / L : 0);
    wall([b[0] + (a[0] - b[0]) * t0, b[1] + (a[1] - b[1]) * t0], [b[0] + (a[0] - b[0]) * t1, b[1] + (a[1] - b[1]) * t1]);
  }
}

/* ---------------- bouwhulpen ---------------- */
function hash(i) { let x = (i + 1) * 2654435761 >>> 0; x ^= x >>> 13; x = Math.imul(x, 1274126177) >>> 0; return (x >>> 0) / 4294967296; }
class Parts {
  constructor() { this.m = new Map(); }
  add(mat, geo, x, y, z, yaw = 0, rx = 0, rz = 0) {
    geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, yaw, rz, 'YXZ')), new THREE.Vector3(1, 1, 1)));
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    if (!this.m.has(mat)) this.m.set(mat, []);
    this.m.get(mat).push(geo.index ? geo.toNonIndexed() : geo);
  }
  box(mat, x, y, z, sx, sy, sz, yaw = 0, uvm = 0) {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    if (uvm) { // UV in meters (planken/vloer lopen door)
      const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
        const X = p.getX(i) + x, Y = p.getY(i) + y, Z = p.getZ(i) + z;
        if (ay > .5) uv.setXY(i, X / uvm, Z / uvm); else if (ax > .5) uv.setXY(i, Z / uvm, Y / uvm); else uv.setXY(i, X / uvm, Y / uvm);
      }
    }
    this.add(mat, g, x, y, z, yaw);
  }
  cyl(mat, x, y, z, r0, r1, h, seg = 10, yaw = 0, rx = 0, rz = 0) { this.add(mat, new THREE.CylinderGeometry(r0, r1, h, seg), x, y, z, yaw, rx, rz); }
  build(group, {shadow = true} = {}) {
    for (const [mat, geos] of this.m) {
      const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
      mesh.castShadow = shadow && !mat.transparent; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
  }
}
function instances(group, model, items, height = null) {
  if (!model || !items.length) return null;
  const k0 = height ? height / model.height : 1;
  const m = new THREE.InstancedMesh(model.geometry, model.materials, items.length);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3(), E = new THREE.Euler();
  items.forEach((it, i) => { const k = k0 * (it[4] || 1); m.setMatrixAt(i, M.compose(V.set(it[0], it[1], it[2]), Q.setFromEuler(E.set(it[5] || 0, it[3], 0, 'YXZ')), S.set(k, k, k))); });
  m.castShadow = true; m.receiveShadow = true; m.computeBoundingSphere(); m.matrixAutoUpdate = false;
  group.add(m);
  return m;
}
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/* ---------------- materialen ---------------- */
let M = null;
function mats(RW) {
  if (M) return M;
  const warm = (m, k = .22) => { m.emissive = new THREE.Color(0xffb070); m.emissiveMap = m.map || null; m.emissiveIntensity = k; m.userData.baseEmissive = k; return m; };
  const planks = RW.pbr('wood_planks', {color: 0xb08860, size: 2});
  const planksIn = warm(RW.pbr('wood_planks', {color: 0xa47a52, size: 2, env: .35}).clone(), .25);
  const floorIn = warm(RW.pbr('wood_floor', {color: 0x9a7350, size: 2, env: .35}).clone(), .18);
  const darkWood = warm(RW.pbr('wood_planks', {color: 0x5a3b26, size: 2, env: .3}).clone(), .06);
  const sign = new THREE.MeshStandardMaterial({roughness: .5, emissive: 0xffffff, emissiveIntensity: .25});
  sign.map = sign.emissiveMap = canvasTex(1024, 256, (g, w, h) => {
    g.fillStyle = '#3a2414'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) { g.fillStyle = y % 64 ? '#45291a' : '#3a2414'; g.fillRect(0, y, w, 30); }
    g.strokeStyle = '#c9a36a'; g.lineWidth = 8; g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = '#f4e2b8'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 54px Georgia, "Times New Roman", serif'; g.fillText('DE APRÈS', w / 2, 82);
    g.font = 'bold 96px Georgia, "Times New Roman", serif'; g.fillText('SKIHUT', w / 2, 170);
    // bergsilhouet
    g.fillStyle = '#f4e2b8'; g.beginPath(); g.moveTo(60, 200); g.lineTo(120, 110); g.lineTo(150, 150); g.lineTo(190, 90); g.lineTo(250, 200); g.fill();
    g.beginPath(); g.moveTo(w - 250, 200); g.lineTo(w - 190, 90); g.lineTo(w - 150, 150); g.lineTo(w - 120, 110); g.lineTo(w - 60, 200); g.fill();
  });
  const chalk = new THREE.MeshStandardMaterial({roughness: .9});
  chalk.map = canvasTex(256, 384, (g, w, h) => {
    g.fillStyle = '#1c2220'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#eee'; g.textAlign = 'center'; g.font = 'bold 34px "Comic Sans MS", cursive'; g.fillText('APRÈS SKI', w / 2, 52);
    g.font = '24px "Comic Sans MS", cursive';
    ['Glühwein  4,50', 'Jägermeister  3,50', 'Pitcher bier  19,-', 'Bitterballen  7,50', 'Kaasfondue  12,-'].forEach((s, i) => g.fillText(s, w / 2, 110 + i * 46));
    g.fillStyle = '#f4c542'; g.fillText('★ DJ vanaf 22u ★', w / 2, 352);
  });
  const parasolMats = ['#e9e1cf', '#2b2b2e', '#6e1d24', '#1f3550', '#e9e1cf', '#3b4a33'].map(c => new THREE.MeshStandardMaterial({color: c, roughness: .85, side: THREE.DoubleSide}));
  M = {
    planks, planksIn, floorIn, darkWood, sign, chalk, parasolMats,
    steel: new THREE.MeshStandardMaterial({color: 0x2c2f33, roughness: .4, metalness: .8}),
    chrome: new THREE.MeshStandardMaterial({color: 0xd8dadc, roughness: .15, metalness: 1}),
    alu: new THREE.MeshStandardMaterial({color: 0x9da3a8, roughness: .35, metalness: .85}),
    glass: new THREE.MeshStandardMaterial({color: 0x9fb4bd, roughness: .05, metalness: .1, transparent: true, opacity: .22, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.2}),
    stone: RW.pbr('granite', {color: 0x8c8a86, size: 1.5}),
    bronze: new THREE.MeshStandardMaterial({color: 0x5a4632, roughness: .45, metalness: .9}),
    skiRed: new THREE.MeshStandardMaterial({color: 0xc8202a, roughness: .4}),
    skiBlue: new THREE.MeshStandardMaterial({color: 0x1d4f9a, roughness: .4}),
    bottle: new THREE.MeshStandardMaterial({color: 0x2f5a2a, roughness: .1, metalness: .2, emissive: 0x402a10, emissiveIntensity: .4}),
    bulbs: new THREE.MeshBasicMaterial({color: 0xffd28a}),
    heater: new THREE.MeshStandardMaterial({color: 0x6b6f73, roughness: .3, metalness: .9}),
    dart: new THREE.MeshStandardMaterial({roughness: .8}),
  };
  M.dart.map = canvasTex(256, 256, (g, w) => {
    const c = w / 2;
    g.fillStyle = '#111'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 20; i++) {
      const a0 = (i - .5) / 20 * Math.PI * 2, a1 = (i + .5) / 20 * Math.PI * 2;
      for (const [r0, r1, col] of [[0, 100, i % 2 ? '#e8dcc0' : '#151515'], [56, 62, i % 2 ? '#1a7a3a' : '#b81d24'], [94, 100, i % 2 ? '#1a7a3a' : '#b81d24']]) {
        g.beginPath(); g.arc(c, c, r1, a0, a1); g.arc(c, c, r0, a1, a0, true); g.fillStyle = col; g.fill();
      }
    }
    g.fillStyle = '#1a7a3a'; g.beginPath(); g.arc(c, c, 9, 0, 7); g.fill(); g.fillStyle = '#b81d24'; g.beginPath(); g.arc(c, c, 4, 0, 7); g.fill();
  });
  return M;
}

/* ---------------- bouw ---------------- */
let group = null;
export const pleinInfo = {built: false, tables: 0, parasols: 0};
export function buildStadhuisplein(scene, RW) {
  if (!RW.ready || group) return pleinInfo;
  registerStadhuisplein(RW);
  const m = mats(RW);
  group = new THREE.Group(); group.name = 'stadhuisplein';
  const P = new Parts(), Pin = new Parts(), Pg = new Parts();
  const gy = (x, z) => RW.groundAt(x, z);
  const fy = Math.atan2(-T[0], -T[1]); // terrasrichting (stoelen haaks op de gevel)
  const terr = [], screens = [];
  const along = [T[0], T[1]], across = [T[1], -T[0]]; // langs de gevel / naar het plein (zuid)

  // ---- terrasvelden: tafelsets op een raster evenwijdig aan de gevel, met looppaden ----
  for (const [key, poly, palette] of [['T1', PLEIN.T1, [0, 2, 1, 3, 0, 5]], ['T2', PLEIN.T2, [1, 4, 3]]]) {
    let cx = 0, cz = 0; poly.forEach(p => { cx += p[0]; cz += p[1]; }); cx /= poly.length; cz /= poly.length;
    const parasolCells = new Map();
    for (let i = -16; i <= 16; i++) for (let j = -9; j <= 9; j++) {
      if (i % 5 === 0) continue; // dwars looppad om de vijf rijen
      const x = cx + along[0] * i * 2.25 + across[0] * j * 2.1, z = cz + along[1] * i * 2.25 + across[1] * j * 2.1;
      if (!pointInPoly(x, z, poly) || distToPolyEdge(x, z, poly) < 1.1) continue;
      if (pointInPoly(x, z, PLEIN.WINTERTUIN) || inDoorPath(x, z)) continue;
      const h = hash(i * 131 + j * 7 + key.length);
      if (h < .08) continue; // hier en daar een gat
      terr.push([x, gy(x, z), z, fy + (h - .5) * .5]);
      // parasol per blok van 2 x 2 tafels
      const pk = Math.floor((i + 100) / 2) + ',' + Math.floor((j + 100) / 2);
      if (!parasolCells.has(pk)) parasolCells.set(pk, {x: 0, z: 0, n: 0, band: Math.floor((i + 16) / 5)});
      const c = parasolCells.get(pk); c.x += x; c.z += z; c.n++;
    }
    for (const c of parasolCells.values()) {
      if (c.n < 2) continue;
      if (inDoorPath(c.x / c.n, c.z / c.n)) continue;
      const x = c.x / c.n, z = c.z / c.n, y = gy(x, z), mat = m.parasolMats[palette[c.band % palette.length]];
      parasol(P, m, mat, x, y, z, Math.atan2(along[0], along[1]), 3.6);
      pleinInfo.parasols++;
    }
    // terrasschermen (glas in aluminium kader) langs de pleinzijde, met openingen
    for (let e = 0; e < poly.length; e++) {
      const a = poly[e], b = poly[(e + 1) % poly.length];
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      // alleen randen die van de gevel af liggen (gevel = noordkant, kleinere z)
      const nx = -(b[1] - a[1]), nz = b[0] - a[0];
      if (!pointInPoly(mx - nx * .05, mz - nz * .05, poly)) continue; // normaal naar binnen? dan klopt de oriëntatie
      if (!(nz > 0 || Math.abs(nx) > Math.abs(nz))) continue;
      screens.push([a, b]);
    }
  }
  for (const [a, b] of screens) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(L / 1.8), yaw = Math.atan2(b[0] - a[0], b[1] - a[1]) + Math.PI / 2;
    for (let k = 0; k < n; k++) {
      if (k % 6 === 5) continue; // doorgang
      const t = (k + .5) / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, y = gy(x, z);
      P.box(m.alu, x, y + .75, z, 1.78, 1.5, .05, yaw);
      Pg.box(m.glass, x, y + .78, z, 1.66, 1.34, .02, yaw);
    }
  }
  // heaters tussen de tafels (staande gas-terrasverwarmers)
  terr.forEach((t, k) => {
    if (hash(k * 17 + 3) > .07) return;
    const x = t[0] + across[0] * 1.05, z = t[2] + across[1] * 1.05, y = gy(x, z);
    P.cyl(m.heater, x, y + .35, z, .24, .28, .7, 12);
    P.cyl(m.heater, x, y + 1.35, z, .035, .035, 1.4, 6);
    P.cyl(m.heater, x, y + 2.15, z, .42, .12, .22, 14);
  });

  // ---- wintertuinen: stalen kozijn, glazen pui en dak tegen de gevel ----
  {
    // a→b = pleinzijde (glazen pui), back = naar de gevel
    const W = PLEIN.WINTERTUIN, a = W[0], b = W[1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]) + Math.PI / 2, ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    const back = [W[3][0] - a[0], W[3][1] - a[1]], H = 2.9;
    const nP = Math.round(L / 3);
    for (let k = 0; k <= nP; k++) {
      const x = a[0] + ux * L * k / nP, z = a[1] + uz * L * k / nP, y = gy(x, z);
      P.box(m.steel, x, y + H / 2, z, .12, H, .12, yaw);
      P.box(m.steel, x + back[0] / 2, y + H + .05, z + back[1] / 2, .1, .1, Math.hypot(back[0], back[1]), yaw); // dakligger
    }
    const y0 = gy((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    const cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2;
    P.box(m.steel, cx, y0 + H, cz, L, .14, .14, yaw); // dakrand
    P.box(m.steel, cx, y0 + .15, cz, L, .3, .1, yaw); // plint
    Pg.box(m.glass, cx, y0 + H / 2 + .1, cz, L, H - .5, .03, yaw);
    // glazen dak, licht aflopend naar het plein
    const dept = Math.hypot(back[0], back[1]);
    const roof = new THREE.BoxGeometry(L, .04, dept);
    Pg.add(m.glass, roof, cx + back[0] / 2, y0 + H + .18, cz + back[1] / 2, yaw, -.05);
    for (const e of [[W[3], a], [W[2], b]]) { // kopse kanten
      const ex = (e[0][0] + e[1][0]) / 2, ez = (e[0][1] + e[1][1]) / 2;
      Pg.box(m.glass, ex, y0 + H / 2, ez, .03, H - .2, dept, yaw);
    }
    // naamborden van de echte zaken (OSM/Overture) op de dakrand van de wintertuin
    const names = (RW.osm?.pois || []).filter(p => ['eten', 'koffie', 'kroeg'].includes(p[3])).map(p => {
      const t = ((p[0] - a[0]) * ux + (p[1] - a[1]) * uz) / L, d = Math.abs((p[0] - a[0]) * uz - (p[1] - a[1]) * ux);
      return {p, t, d};
    }).filter(o => o.t > .03 && o.t < .97 && o.d < 9).sort((q, r) => q.t - r.t);
    const placed = [];
    for (const o of names) if (!placed.length || (o.t - placed[placed.length - 1].t) * L > 5.2) placed.push(o);
    if (placed.length) {
      const rows = placed.length, tex = canvasTex(512, 64 * rows, (g, w) => placed.forEach((o, i) => {
        const st = {eten: ['#5a1d18', '#fff1d6'], koffie: ['#1f2b24', '#e9dcc0'], kroeg: ['#1a1a1a', '#f2d27a']}[o.p[3]];
        g.fillStyle = st[0]; g.fillRect(0, i * 64, w, 64);
        g.fillStyle = st[1]; g.textAlign = 'center'; g.textBaseline = 'middle';
        let fs = 34; g.font = `bold ${fs}px "Helvetica Neue", Arial, sans-serif`;
        while (g.measureText(o.p[2]).width > w * .9 && fs > 16) { fs -= 2; g.font = `bold ${fs}px "Helvetica Neue", Arial, sans-serif`; }
        g.fillText(o.p[2], w / 2, i * 64 + 34);
      }));
      const signMat = new THREE.MeshStandardMaterial({map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: .25, roughness: .5});
      M.pleinSigns = signMat;
      placed.forEach((o, i) => {
        const x = a[0] + ux * L * o.t, z = a[1] + uz * L * o.t, g = new THREE.PlaneGeometry(4.2, .55);
        const uv = g.attributes.uv, v0 = 1 - (i + 1) / rows, v1 = 1 - i / rows;
        for (let k = 0; k < uv.count; k++) uv.setY(k, uv.getY(k) > .5 ? v1 : v0);
        // naar het plein gericht (zuidzijde = weg van de achterwand)
        const out = [-back[0] / dept, -back[1] / dept];
        P.add(signMat, g, x + out[0] * .1, y0 + H - .35, z + out[1] * .1, Math.atan2(out[0], out[1]));
      });
      pleinInfo.signs = placed.map(o => o.p[2]);
    }
    // binnen: een rij tafels
    for (let k = 1; k < nP * 2; k += 2) {
      const x = a[0] + ux * L * k / (nP * 2) + back[0] * .5, z = a[1] + uz * L * k / (nP * 2) + back[1] * .5;
      if (hash(k * 5) < .2) continue;
      terr.push([x, gy(x, z), z, yaw]);
    }
  }
  pleinInfo.tables = terr.length;
  instances(group, RW.models.terrace_set, terr);

  // ---- ronde zitbank om de grote boom op de hoek met de Coolsingel (Mapillary 2020: lichte natuursteen, ±0,45 m hoog) ----
  {
    const [x, z] = PLEIN.monument, y = gy(x, z), seg = 40;
    const ring = new THREE.RingGeometry(2.25, 3.05, seg, 1); ring.rotateX(-Math.PI / 2);
    P.add(m.stone, ring, x, y + .46, z);
    P.add(m.stone, new THREE.CylinderGeometry(3.05, 3.05, .46, seg, 1, true), x, y + .23, z);
    const inner = new THREE.CylinderGeometry(2.25, 2.25, .46, seg, 1, true); inner.scale(-1, 1, 1); // binnenkant zichtbaar
    P.add(m.stone, inner, x, y + .23, z);
    // boomspiegel: donker rooster binnen de bank
    const grate = new THREE.CircleGeometry(2.25, seg); grate.rotateX(-Math.PI / 2);
    P.add(m.steel, grate, x, y + .03, z);
    for (let k = 0; k < 16; k++) { const a0 = k / 16 * Math.PI * 2, a1 = (k + 1) / 16 * Math.PI * 2; RW.extraSegs.push([x + Math.cos(a0) * 3.05, z + Math.sin(a0) * 3.05, x + Math.cos(a1) * 3.05, z + Math.sin(a1) * 3.05]); }
  }

  buildSkihut(group, P, Pin, Pg, m, RW);
  try { pleinInfo.panden = buildPleinPanden(scene, RW); } catch (e) { console.warn('stadhuisplein-panden', e); }
  try { pleinInfo.vloer = buildVloer(group, RW, pandRings(), (RW.props?.tree || []).map(t => [t[0], t[1]])); } catch (e) { console.warn('stadhuisplein-vloer', e); }

  P.build(group); Pin.build(group, {shadow: false}); Pg.build(group, {shadow: false});
  scene.add(group);
  pleinInfo.built = true;
  return pleinInfo;
}

function parasol(P, m, mat, x, y, z, yaw, size) {
  const h = 2.55, s = size / 2, rise = .55;
  P.cyl(m.steel, x, y + .05, z, .32, .36, .1, 12);
  P.cyl(m.alu, x, y + (h + rise) / 2, z, .03, .03, h + rise, 6);
  // vierkant doek: vier hellende driehoeken (piramide) + valletje
  const geo = new THREE.BufferGeometry();
  const c = [0, h + rise, 0], corners = [[-s, h, -s], [s, h, -s], [s, h, s], [-s, h, s]], pos = [];
  for (let k = 0; k < 4; k++) { const a = corners[k], b = corners[(k + 1) % 4]; pos.push(...c, ...b, ...a); }
  for (let k = 0; k < 4; k++) {
    const a = corners[k], b = corners[(k + 1) % 4], d = .25;
    pos.push(...a, ...b, b[0], b[1] - d, b[2], ...a, b[0], b[1] - d, b[2], a[0], a[1] - d, a[2]);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2));
  geo.computeVertexNormals();
  P.add(mat, geo, x, y, z, yaw);
}

/* ---------------- De Après Skihut ---------------- */
function buildSkihut(group, P, Pin, Pg, m, RW) {
  const S = SKIHUT, c = Math.cos(S.yaw), s = Math.sin(S.yaw), f0 = S.floor;
  // lokaal: u (langs de gevel), f = afstand vanaf de voorgevel naar binnen
  const W = (u, f) => [S.front[0] + u * c + f * s, S.front[1] - u * s + f * c];
  const yawIn = S.yaw; // lokale +z (box-diepte) = naar binnen
  const box = (parts, mat, u, y, f, su, sy, sf, uvm = 0, dyaw = 0) => { const [x, z] = W(u, f); parts.box(mat, x, f0 + y, z, su, sy, sf, yawIn + dyaw, uvm); };
  const D = S.hd * 2, hw = S.hw, H = S.ceilH, du0 = S.door.u - S.door.w / 2, du1 = S.door.u + S.door.w / 2;
  const g0 = RW.groundAt(S.front[0], S.front[1]);

  // ---- chaletgevel (buiten) ----
  const GH = 4.4; // gevelhoogte tot de nok-aanzet
  box(P, m.planks, 0, (g0 - f0) + .1, -.35, hw * 2 + .6, .2, .9, 1.2); // stoeprand/bordes
  // stijlen en regels in donker hout
  for (const u of [-hw - .1, hw + .1, du0 - .08, du1 + .08]) box(P, m.darkWood, u, GH / 2, -.1, .18, GH, .22);
  box(P, m.darkWood, 0, 2.45, -.12, hw * 2 + .2, .16, .2); // kalf boven deur/ramen
  box(P, m.darkWood, 0, .45, -.12, hw * 2 + .2, .12, .2); // borstwering
  // gepotdekselde planken boven de pui en onder de ramen
  box(P, m.planks, 0, (2.55 + GH) / 2, -.06, hw * 2 + .2, GH - 2.55, .12, 1.4);
  for (const [u0, u1] of [[-hw - .05, du0 - .16], [du1 + .16, hw + .05]]) box(P, m.planks, (u0 + u1) / 2, .25, -.06, u1 - u0, .5, .12, 1.4);
  // ramen (glas) met roeden; door het glas zie je het echte interieur
  for (const [u0, u1] of [[-hw, du0 - .16], [du1 + .16, hw]]) {
    if (u1 - u0 < .3) continue;
    box(Pg, m.glass, (u0 + u1) / 2, 1.45, -.02, u1 - u0, 1.9, .02);
    box(P, m.darkWood, (u0 + u1) / 2, 1.45, -.06, .06, 1.9, .06);
    box(P, m.darkWood, (u0 + u1) / 2, 1.45, -.06, u1 - u0, .06, .06);
  }
  // deur: open (naar binnen gedraaid), houten met klein raam
  { const [x, z] = W(du1 - .05, .05 + S.door.w / 2 - .05); P.box(m.darkWood, x, f0 + 1.1, z, .06, 2.2, S.door.w - .1, yawIn + .25); }
  // driehoekige topgevel + overstek (zadeldak met schuine planken)
  {
    const tri = new THREE.Shape([new THREE.Vector2(-hw - .3, 0), new THREE.Vector2(hw + .3, 0), new THREE.Vector2(0, 1.6)]);
    const g = new THREE.ExtrudeGeometry(tri, {depth: .14, bevelEnabled: false});
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 1.4, uv.getY(i) / 1.4);
    const [x, z] = W(0, -.2);
    P.add(m.planks, g, x, f0 + GH, z, yawIn + Math.PI);
    for (const side of [-1, 1]) { // dakschilden (overstek 0,9 m)
      const L = Math.hypot(hw + .7, 1.85);
      const geo = new THREE.BoxGeometry(L, .1, 1.3);
      const ang = Math.atan2(1.85, hw + .7);
      const [rx, rz] = W(side * (hw + .7) / 2, -.45);
      P.add(m.darkWood, geo, rx, f0 + GH + .85, rz, yawIn, 0, side * -ang);
    }
  }
  // bord boven de deur en uithangbord
  box(P, m.sign, 0, 3.15, -.2, 3.2, .8, .06);
  // lichtslinger langs de dakrand
  for (let k = 0; k <= 16; k++) {
    const u = -hw - .3 + (hw * 2 + .6) * k / 16, sag = Math.abs(Math.sin(k / 16 * Math.PI * 4)) * .12;
    box(P, m.bulbs, u, GH - .15 - sag, -.25, .045, .06, .045);
  }
  // twee skiën gekruist naast de deur en twee tonnen buiten
  box(P, m.skiRed, hw - .5, 1.5, -.22, .09, 1.8, .03, 0, 0);
  { const [x, z] = W(hw - .5, -.22); P.box(m.skiBlue, x, f0 + 1.5, z, .09, 1.8, .03, yawIn); }
  const outside = [];
  for (const u of [hw + .9, -hw - .7]) { const [x, z] = W(u, -.9); outside.push([x, RW.groundAt(x, z), z, hash(u * 10) * 6]); }

  // ---- interieur ----
  // vloer, plafond met balken, wanden (eigen dikte zodat de fotogevel er niet doorheen komt)
  box(Pin, m.floorIn, 0, -.06, D / 2, hw * 2, .12, D, 2);
  box(Pin, m.planksIn, 0, H + .05, D / 2, hw * 2, .1, D, 2);
  for (let f = 1; f < D; f += 1.5) box(Pin, m.darkWood, 0, H - .12, f, hw * 2, .22, .2);
  box(Pin, m.planksIn, -hw - .06, H / 2, D / 2, .12, H, D, 2);
  box(Pin, m.planksIn, hw + .06, H / 2, D / 2, .12, H, D, 2);
  box(Pin, m.planksIn, 0, H / 2, D + .06, hw * 2, H, .12, 2);
  box(Pin, m.planksIn, 0, (2.55 + H) / 2, .06, hw * 2, H - 2.55, .12, 2); // binnenkant boven de pui
  // lambrisering onderaan (donker)
  for (const u of [-hw + .02, hw - .02]) box(Pin, m.darkWood, u, .5, D / 2, .04, 1, D);

  // bar langs de westwand (u+)
  const bu = hw - .75, bf0 = 3.2, bf1 = D - 1.2;
  box(Pin, m.darkWood, bu, .55, (bf0 + bf1) / 2, .55, 1.1, bf1 - bf0);
  box(Pin, m.planksIn, bu - .05, 1.12, (bf0 + bf1) / 2, .75, .06, bf1 - bf0 + .1, 1);
  box(Pin, m.chrome, bu - .32, .12, (bf0 + bf1) / 2, .04, .04, bf1 - bf0); // voetsteun
  // taps
  for (let k = 0; k < 3; k++) {
    const f = bf0 + 1.6 + k * .35, [x, z] = W(bu, f);
    Pin.cyl(m.chrome, x, f0 + 1.35, z, .03, .03, .45, 8);
    Pin.box(m.darkWood, x, f0 + 1.62, z, .04, .16, .04, yawIn);
  }
  // achterbar: planken met flessen + spiegelwand
  for (const y of [1.25, 1.65, 2.05]) box(Pin, m.darkWood, hw - .12, y, (bf0 + bf1) / 2, .24, .04, bf1 - bf0);
  const bottles = [];
  for (const y of [1.27, 1.67, 2.07]) for (let f = bf0 + .1; f < bf1 - .1; f += .13 + hash(f * 7 + y) * .08) {
    const [x, z] = W(hw - .14, f); bottles.push([x, f0 + y, z, hash(f * 3 + y)]);
  }
  for (const b of bottles) Pin.cyl(m.bottle, b[0], b[1] + .14, b[2], .035, .04, .28, 6);
  // skiën en een slee aan de achterwand, dartbord + krijtbord aan de oostwand
  for (let k = 0; k < 4; k++) box(Pin, k % 2 ? m.skiBlue : m.skiRed, -1.2 + k * .55, 1.9, D - .03, .09, 1.7, .03, 0, (k % 2 ? .25 : -.25));
  { const [x, z] = W(-hw + .03, 7.2); const g = new THREE.CircleGeometry(.23, 32); Pin.add(m.dart, g, x, f0 + 1.73, z, yawIn - Math.PI / 2); }
  { const [x, z] = W(-hw + .03, 4.4); Pin.add(m.chalk, new THREE.PlaneGeometry(.7, 1.05), x, f0 + 1.55, z, yawIn - Math.PI / 2); }
  // lichtslingers kriskras onder het plafond
  for (let r = 0; r < 4; r++) for (let k = 0; k <= 18; k++) {
    const t = k / 18, f = 1 + t * (D - 2), u = (r % 2 ? 1 : -1) * (hw - .3) * (1 - 2 * t) * (r < 2 ? 1 : .4);
    box(Pin, m.bulbs, u, H - .35 - Math.sin(t * Math.PI * 3) ** 2 * .2, f, .035, .05, .035);
  }
  // meubilair (CC0-modellen van Poly Haven)
  const md = RW.models;
  const at = (u, f, yaw = 0, k = 1) => { const [x, z] = W(u, f); return [x, f0, z, yawIn + yaw, k]; };
  const stools = [], barrels = [], tables = [], lowStools = [], lamps = [];
  for (let f = bf0 + .4; f < bf1 - .2; f += .85) stools.push(at(bu - .7, f, hash(f) * 6));
  barrels.push(at(-hw + .8, 2.2, .4), at(-1.1, 3.6, 1.1), at(-hw + .8, 9.5, 2));
  tables.push(at(-hw + 1.1, 6.0, Math.PI / 2), at(-.6, 10.3, 0));
  for (const [u, f] of [[-hw + .45, 5.4], [-hw + .45, 6.6], [-hw + 1.8, 5.5], [-hw + 1.8, 6.6], [-1.4, 10.3], [.2, 10.3], [-.6, 9.5]]) lowStools.push(at(u, f, hash(u * 9 + f) * 6));
  for (let f = 1.8; f < D - 1; f += 2.4) { lamps.push(at(-.8, f, 0)); }
  instances(group, md.bar_stool, stools, .78);
  instances(group, md.barrel, barrels, .95);
  instances(group, md.wood_table, tables, .76);
  instances(group, md.stool, lowStools, .46);
  const lampInst = instances(group, md.hanging_lamp, lamps.map(l => [l[0], 0, l[2], l[3]]), .9);
  if (lampInst && md.hanging_lamp) { // hangen vanaf het plafond
    const k = .9 / md.hanging_lamp.height, Mx = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), Sx = new THREE.Vector3(k, k, k);
    lamps.forEach((l, i) => lampInst.setMatrixAt(i, Mx.compose(V.set(l[0], f0 + H - .9, l[2]), Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), l[3]), Sx)));
    lampInst.castShadow = false;
  }
  instances(group, md.barrel, outside, .95);
  { const [x, z] = W(S.door.u - 1.3, -1.1); instances(group, md.chalkboard, [[x, RW.groundAt(x, z), z, yawIn + Math.PI + .3]], 1.05); }
  // fallbacks als modellen ontbreken
  if (!md.barrel) for (const b of barrels) Pin.cyl(m.darkWood, b[0], f0 + .45, b[2], .3, .3, .9, 12);
  if (!md.bar_stool) for (const b of stools) Pin.cyl(m.darkWood, b[0], f0 + .38, b[2], .18, .18, .76, 8);
}

/* ---------------- per frame / nacht ---------------- */
export function setPleinNight(f) {
  setPandenNight(f);
  if (!M) return;
  for (const k of ['planksIn', 'floorIn', 'darkWood']) M[k].emissiveIntensity = M[k].userData.baseEmissive * (1 + f * 1.6);
  M.sign.emissiveIntensity = .25 + f * 1.1;
  if (M.pleinSigns) M.pleinSigns.emissiveIntensity = .25 + f * 1.1;
  M.bulbs.color.set(0xffd28a).multiplyScalar(.8 + f * .6);
}
// Ondertitel bij binnenkomst/verlaten (main.js toont hem)
let wasInside = false;
export function pleinUpdate(pos, RW) {
  const I = RW?.interiorAt ? RW.interiorAt(pos.x, pos.z) : null;
  const inside = !!I && I.name === SKIHUT.name;
  const ev = inside !== wasInside ? (inside ? 'enter' : 'leave') : null;
  wasInside = inside;
  return {inside, ev};
}
