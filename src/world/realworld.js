// Echte Rotterdamse wereld uit public/world (gegenereerd door tools/worldgen):
//  - gebouwen en bruggen: 3D Rotterdam (getextureerde LOD2-modellen, per 250 m-chunk, scherpe atlas dichtbij)
//  - grond: 3D BGT (rijbaan, klinkers, stoep met stoepranden, fietspad, gras, water) met PBR-materialen
//  - hoogte/water/dek/daken: rasters van 2 m; botsing: BGT-pandcontouren
//  - straatmeubilair en bomen op de echte BGT-posities (PDOK), parkeervakken uit de BGT
import * as THREE from 'three';
import {skyMat} from '../engine/stage.js';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {RGBELoader} from 'three/examples/jsm/loaders/RGBELoader.js';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {buildProps, updatePropsNight} from './streetprops.js';
import {loadEmcData, EMC_URL, prepareZones, cullGeometry, cullGeometryBy, inZones} from './emc-data.js';
import {facadeMaterial as bagFacadeMaterial, facadeRoofMaterial, makeMask} from './facades.js';
import {services, buildStorefronts, updateStorefrontsNight} from './storefronts.js';
import {registerStadhuisplein} from './stadhuisplein.js';
import {registerDoelwater} from './doelwater.js';
import {registerMeent} from './meent-garage.js';
import {Structures, pointInPoly as inPoly, distToPolyEdge} from './structures.js';
import {registerMaastoren} from './maastoren.js';
import {registerShops, updateShops, SHOPS} from './shops.js';
import {registerKubus, setKubusNight} from './kubus.js';
import {loadPleinPanden} from './stadhuisplein-panden.js';
import {centerline, heightProfile, locate, atS, HALF_WIDTH} from './erasmus-geom.js';
import {buildTerraceModel} from './terrace-set.js';

const BASE = (import.meta.env && import.meta.env.BASE_URL) || '/';
const WURL = BASE + 'world/', TURL = BASE + 'textures/', MURL = BASE + 'models/props/';
export const SURF = {ASPHALT: 0, KLINKER: 1, TILES: 2, BIKE: 3, GRASS: 4, PLANT: 5, PAVING: 6, RAIL: 7, WATER: 8, WALL: 9, SAND: 10, BUILDING: 11, CURB: 13};

export const RW = {
  ready: false, area: null, waterLevel: 0, roads: null, osm: null, parking: [], props: null, labels: [], mapImage: null,
  chunks: new Map(), stats: {buildings: 0, ground: 0, hiTex: 0, emcCulled: 0}, emcZones: null,
};
let T = null, ground, deck, water, roof, surf;
let segs, segGrid, segGW, segGH, segStamp, stampId = 1;
const SEG_CELL = 12;
let scene = null, renderer = null, aniso = 4;
const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const texLoader = new THREE.TextureLoader();

/* ---------------- rasters ---------------- */
async function loadRaster(url) {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob, {colorSpaceConversion: 'none', premultiplyAlpha: 'none'});
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const x = c.getContext('2d', {willReadFrequently: true});
  x.drawImage(bmp, 0, 0);
  return {w: bmp.width, h: bmp.height, data: x.getImageData(0, 0, bmp.width, bmp.height).data};
}
function decodeHeights(r, hasMaskInB, out, mask) {
  const n = r.w * r.h, d = r.data;
  for (let i = 0; i < n; i++) {
    const v = (d[i * 4] * 256 + d[i * 4 + 1]) / 100 - 50;
    if (mask) mask[i] = d[i * 4 + 2] > 127 ? 1 : 0;
    out[i] = hasMaskInB && d[i * 4 + 2] < 128 ? NaN : v;
  }
}
const cellI = x => Math.floor((x - T.x0) / T.cell), cellJ = z => Math.floor((z - T.z0) / T.cell);
function inGrid(i, j) { return i >= 0 && j >= 0 && i < T.width && j < T.height; }
function gAt(i, j) { i = Math.max(0, Math.min(T.width - 1, i)); j = Math.max(0, Math.min(T.height - 1, j)); return ground[j * T.width + i]; }
RW.groundAt = (x, z) => {
  if (!T) return 0;
  const fx = (x - T.x0) / T.cell - .5, fz = (z - T.z0) / T.cell - .5;
  const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
  const a = gAt(i, j), b = gAt(i + 1, j), c = gAt(i, j + 1), d = gAt(i + 1, j + 1);
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
};
RW.deckAt = (x, z) => {
  if (!T) return NaN;
  const i = cellI(x), j = cellJ(z);
  if (!inGrid(i, j)) return NaN;
  const v = deck[j * T.width + i];
  if (!isNaN(v)) {
    // zacht interpoleren met buren die ook dek hebben
    const fx = (x - T.x0) / T.cell - .5, fz = (z - T.z0) / T.cell - .5;
    const i0 = Math.floor(fx), j0 = Math.floor(fz), tx = fx - i0, tz = fz - j0;
    let s = 0, w = 0;
    for (const [di, dj, ww] of [[0, 0, (1 - tx) * (1 - tz)], [1, 0, tx * (1 - tz)], [0, 1, (1 - tx) * tz], [1, 1, tx * tz]]) {
      const ii = i0 + di, jj = j0 + dj;
      if (!inGrid(ii, jj)) continue;
      const dv = deck[jj * T.width + ii];
      if (!isNaN(dv)) { s += dv * ww; w += ww; }
    }
    return w > 0 ? s / w : v;
  }
  // één cel uitbreiden (randen van het dek)
  let best = NaN;
  for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (!inGrid(i + di, j + dj)) continue;
    const dv = deck[(j + dj) * T.width + i + di];
    if (!isNaN(dv) && !(best >= dv)) best = dv;
  }
  return best;
};
// Hoogte van het oppervlak waar iets op y staat (brugdek of maaiveld)
// Begaanbare platforms (kades/voorpleinen die het terreinraster te laag of als water kent): {ring:[[x,z]…], h, bbox}
RW.platforms = [];
RW.platformAt = (x, z) => {
  let h = -Infinity;
  for (const p of RW.platforms) {
    const b = p.bbox; if (x < b[0] || x > b[2] || z < b[1] || z > b[3] || p.h <= h) continue;
    let inside = false; const r = p.ring;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside; }
    if (inside) h = p.h;
  }
  return h;
};
RW.addPlatform = (ring, h) => { const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]); RW.platforms.push({ring, h, bbox: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]}); };
RW.height = (x, z, y) => {
  if (RW.interiors.length) { const I = RW.interiorAt(x, z, 0, y); if (I) return I.floor; }
  if (RW.structures.list.length) { const h = RW.structures.surface(x, z, y); if (!isNaN(h)) return h; }
  if (RW.platforms.length) { const ph = RW.platformAt(x, z); if (ph > -Infinity) return Math.max(ph, RW.groundAt(x, z)); }
  let g = RW.groundAt(x, z);
  if (g < RW.waterLevel && RW.water(x, z)) g = RW.waterLevel;
  if (y !== undefined) {
    const d = RW.deckAt(x, z);
    if (d > g + .25 && y > d - 1.7) return d;
  }
  return g;
};
RW.onDeck = (x, z, y) => { const d = RW.deckAt(x, z); return d > RW.groundAt(x, z) + .25 && y > d - 1.7; };
RW.water = (x, z, y) => {
  if (!T) return false;
  const i = cellI(x), j = cellJ(z);
  if (!inGrid(i, j)) return true;
  if (!water[j * T.width + i]) return false;
  if (RW.platforms.length && RW.platformAt(x, z) > -Infinity) return false;
  if (y !== undefined && RW.onDeck(x, z, y)) return false;
  return true;
};
RW.surf = (x, z) => {
  const i = cellI(x), j = cellJ(z);
  return inGrid(i, j) ? surf[j * T.width + i] : 255;
};
RW.roofAt = (x, z) => {
  const i = cellI(x), j = cellJ(z);
  return inGrid(i, j) ? roof[j * T.width + i] : NaN;
};
// massief gebouw op deze plek (BGT-pand met dak ruim boven maaiveld)
RW.solidAt = (x, z) => {
  if (RW.interiorAt(x, z)) return false;
  if (RW.structures.list.length && RW.structures.at(x, z)) return false;
  const i = cellI(x), j = cellJ(z);
  if (!inGrid(i, j)) return true;
  const k = j * T.width + i;
  return surf[k] === SURF.BUILDING && roof[k] > ground[k] + 2.5;
};
RW.inBounds = (x, z, pad = 0) => T && x > T.x0 + pad && z > T.z0 + pad && x < T.x0 + T.width * T.cell - pad && z < T.z0 + T.height * T.cell - pad;

/* ---------------- begaanbare interieurs ---------------- */
// Een interieur is een georiënteerde doos in een pand: {cx, cz, yaw, hw (halve breedte langs de gevel),
// hd (halve diepte), floor, ceil, door: {u, w} (deur in de voorgevel op lokale u, breedte w)}.
// Lokaal stelsel: u langs de gevel (+u = rechts gezien van buiten), v naar binnen (−v = voorgevel/buiten).
// Binnen het interieur gelden de eigen wanden als botsing i.p.v. de pandcontouren; de BGT-contour is
// bij de deur open. Losse extra wandsegmenten (bijv. paviljoens) staan in RW.extraSegs.
// Verdiepingen: een interieur met `level: true` (bijv. een woning op 150 m hoogte) telt alleen mee als de
// opgegeven hoogte y tussen vloer en plafond ligt; zonder y bestaat het niet (voetgangers, verkeer, dakraster).
// Een begane-grondinterieur vervalt boven zijn plafond. Een interieur zonder `door` is rondom dicht (lift).
// extraSegs-elementen: [ax, az, bx, bz] (alle hoogtes) of [ax, az, bx, bz, y0, y1] (alleen tussen y0 en y1).
RW.interiors = [];
RW.extraSegs = [];
// Meerlaagse nagebouwde panden (politiebureau Doelwater, parkeergarage Meent): zie structures.js
RW.structures = new Structures();
let segIgnore = null;
RW.addStructure = def => {
  const S = RW.structures.add(def);
  // pandcontouren rond deze footprint uitschakelen: de structuur heeft eigen gevels met deuren
  if (segs) markIgnored(S);
  return S;
};
function markIgnored(S) {
  if (!segIgnore) segIgnore = new Uint8Array(segs.length / 4);
  const fp = S.footprint, near = (x, z) => inPoly(x, z, fp) || distToPolyEdge(x, z, fp) < 1.2;
  for (let s = 0; s < segIgnore.length; s++) {
    const ax = segs[s * 4], az = segs[s * 4 + 1], bx = segs[s * 4 + 2], bz = segs[s * 4 + 3];
    if (ax < S.box[0] - 3 || ax > S.box[2] + 3 || az < S.box[1] - 3 || az > S.box[3] + 3) continue;
    if (near(ax, az) && near(bx, bz) && near((ax + bx) / 2, (az + bz) / 2)) segIgnore[s] = 1;
  }
}
const toLocal = (I, x, z) => { const dx = x - I.cx, dz = z - I.cz, c = Math.cos(I.yaw), s = Math.sin(I.yaw); return [dx * c - dz * s, dx * s + dz * c]; };
const toWorld = (I, u, v) => { const c = Math.cos(I.yaw), s = Math.sin(I.yaw); return [I.cx + u * c + v * s, I.cz - u * s + v * c]; };
const levelOk = (I, y) => I.level ? (y !== undefined && y > I.floor - 1.2 && y < I.ceil + .5) : (y === undefined || y < I.ceil + 1.5);
RW.interiorAt = (x, z, pad = 0, y) => {
  for (const I of RW.interiors) {
    if (!levelOk(I, y)) continue;
    const r = I.r - pad; // omhullende cirkel als snelle voorselectie
    if (Math.abs(x - I.cx) > r || Math.abs(z - I.cz) > r) continue;
    const [u, v] = toLocal(I, x, z); if (Math.abs(u) < I.hw - pad && Math.abs(v) < I.hd - pad) return I;
  }
  return null;
};
RW.interiorLocal = toLocal; RW.interiorWorld = toWorld;
RW.addInterior = I => {
  I.r = Math.hypot(I.hw, I.hd) + .01;
  RW.interiors.push(I);
  // wanden: achter, links, rechts, voorgevel met deuropening
  const W = (u0, v0, u1, v1) => RW.addInteriorWall(I, u0, v0, u1, v1);
  const {hw, hd} = I;
  W(-hw, hd, hw, hd); W(-hw, -hd, -hw, hd); W(hw, -hd, hw, hd);
  if (I.door) {
    const d0 = I.door.u - I.door.w / 2, d1 = I.door.u + I.door.w / 2;
    W(-hw, -hd, d0, -hd); W(d1, -hd, hw, -hd);
    // deurpost-punten (zodat je niet langs de kozijnkant naar binnen glipt)
    I.doorWorld = toWorld(I, I.door.u, -hd);
  } else W(-hw, -hd, hw, -hd);
  return I;
};
// wandsegment in het lokale stelsel van een interieur (binnenwanden, keukenblok, bad …)
RW.addInteriorWall = (I, u0, v0, u1, v1) => {
  const a = toWorld(I, u0, v0), b = toWorld(I, u1, v1);
  RW.extraSegs.push(I.level ? [a[0], a[1], b[0], b[1], I.floor - 1, I.ceil + .5] : [a[0], a[1], b[0], b[1]]);
};
// in de deuropening (smal strookje rond de voorgevel): pandcontouren negeren
function inDoor(x, z) {
  for (const I of RW.interiors) {
    if (!I.door || I.level) continue;
    const [u, v] = toLocal(I, x, z);
    if (Math.abs(u - I.door.u) < I.door.w / 2 && v > -I.hd - (I.doorReach || 2.2) && v < -I.hd + 1.2) return true;
  }
  return false;
}
function pushFromSeg(pos, r, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
  let t = L > 0 ? ((pos.x - ax) * dx + (pos.z - az) * dz) / L : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = ax + dx * t, cz = az + dz * t, ex = pos.x - cx, ez = pos.z - cz, d2 = ex * ex + ez * ez;
  if (d2 >= r * r) return false;
  const d = Math.sqrt(d2);
  if (d > 1e-5) { pos.x += ex / d * (r - d); pos.z += ez / d * (r - d); }
  else { const l = Math.sqrt(L) || 1; pos.x += -dz / l * r; pos.z += dx / l * r; }
  return true;
}

/* ---------------- botsing met pandcontouren ---------------- */
function buildSegGrid(buf) {
  const a = new Int16Array(buf);
  segs = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) segs[i] = a[i] / 10;
  segGW = Math.ceil(T.width * T.cell / SEG_CELL); segGH = Math.ceil(T.height * T.cell / SEG_CELL);
  const lists = Array.from({length: segGW * segGH}, () => []);
  const n = segs.length / 4;
  for (let s = 0; s < n; s++) {
    const x1 = segs[s * 4], z1 = segs[s * 4 + 1], x2 = segs[s * 4 + 2], z2 = segs[s * 4 + 3];
    const i0 = Math.floor((Math.min(x1, x2) - T.x0) / SEG_CELL), i1 = Math.floor((Math.max(x1, x2) - T.x0) / SEG_CELL);
    const j0 = Math.floor((Math.min(z1, z2) - T.z0) / SEG_CELL), j1 = Math.floor((Math.max(z1, z2) - T.z0) / SEG_CELL);
    for (let j = Math.max(0, j0); j <= Math.min(segGH - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(segGW - 1, i1); i++) lists[j * segGW + i].push(s);
  }
  segGrid = lists.map(l => Int32Array.from(l));
  segStamp = new Uint32Array(n);
}
// Duwt een cirkel uit pandcontouren; geeft true bij contact.
RW.collideCircle = (pos, r) => {
  if (!segGrid) return false;
  let hit = false;
  // eigen wanden (interieurs, paviljoens)
  for (const [ax, az, bx, bz, y0, y1] of RW.extraSegs) {
    if (y0 !== undefined && (pos.y < y0 || pos.y > y1)) continue;
    if (Math.min(ax, bx) - r > pos.x || Math.max(ax, bx) + r < pos.x || Math.min(az, bz) - r > pos.z || Math.max(az, bz) + r < pos.z) continue;
    if (pushFromSeg(pos, r, ax, az, bx, bz)) hit = true;
  }
  // nagebouwde panden: eigen wanden per verdieping
  if (RW.structures.list.length && RW.structures.collide(pos, r)) hit = true;
  // binnen een interieur of in de deur: geen pandcontouren
  if (RW.interiors.length && (RW.interiorAt(pos.x, pos.z, 0, pos.y) || inDoor(pos.x, pos.z))) return hit;
  for (let iter = 0; iter < 2; iter++) {
    stampId++;
    const i0 = Math.floor((pos.x - r - T.x0) / SEG_CELL), i1 = Math.floor((pos.x + r - T.x0) / SEG_CELL);
    const j0 = Math.floor((pos.z - r - T.z0) / SEG_CELL), j1 = Math.floor((pos.z + r - T.z0) / SEG_CELL);
    let moved = false;
    for (let j = Math.max(0, j0); j <= Math.min(segGH - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(segGW - 1, i1); i++) {
      const list = segGrid[j * segGW + i];
      for (let k = 0; k < list.length; k++) {
        const s = list[k];
        if (segStamp[s] === stampId) continue;
        segStamp[s] = stampId;
        if (segIgnore && segIgnore[s]) continue;
        const ax = segs[s * 4], az = segs[s * 4 + 1], bx = segs[s * 4 + 2], bz = segs[s * 4 + 3];
        const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
        let t = L > 0 ? ((pos.x - ax) * dx + (pos.z - az) * dz) / L : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const cx = ax + dx * t, cz = az + dz * t;
        const ex = pos.x - cx, ez = pos.z - cz, d2 = ex * ex + ez * ez;
        if (d2 < r * r) {
          const d = Math.sqrt(d2);
          if (d > 1e-5) { pos.x += ex / d * (r - d); pos.z += ez / d * (r - d); }
          else { const l = Math.sqrt(L) || 1; pos.x += -dz / l * r; pos.z += dx / l * r; }
          hit = moved = true;
        }
      }
    }
    if (!moved) break;
  }
  return hit;
};
// pandcontour-segmenten binnen een rechthoek (voor winkelpuien e.d.)
RW.segmentsIn = (x0, z0, x1, z1) => {
  const out = [], seen = new Set();
  if (!segGrid) return out;
  const i0 = Math.max(0, Math.floor((x0 - T.x0) / SEG_CELL)), i1 = Math.min(segGW - 1, Math.floor((x1 - T.x0) / SEG_CELL));
  const j0 = Math.max(0, Math.floor((z0 - T.z0) / SEG_CELL)), j1 = Math.min(segGH - 1, Math.floor((z1 - T.z0) / SEG_CELL));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const sIdx of segGrid[j * segGW + i]) {
    if (seen.has(sIdx)) continue; seen.add(sIdx);
    const ax = segs[sIdx * 4], az = segs[sIdx * 4 + 1], bx = segs[sIdx * 4 + 2], bz = segs[sIdx * 4 + 3];
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if (mx >= x0 && mx < x1 && mz >= z0 && mz < z1) out.push([ax, az, bx, bz, sIdx]);
  }
  return out;
};
// camera-/zichtlijn: afstand tot het eerste gebouw langs een straal (gebruikt het dakraster)
RW.clipRay = (o, dir, maxDist, pad = .35) => {
  const I = RW.interiors.length ? RW.interiorAt(o.x, o.z, 0, o.y) : null;
  if (I) {
    // binnen: camera blijft in de ruimte (wanden en plafond)
    for (let t = .2; t < maxDist; t += .1) {
      const x = o.x + dir.x * t, y = o.y + dir.y * t, z = o.z + dir.z * t;
      if (RW.interiorAt(x, z, .3, I.level ? I.floor + .5 : undefined) !== I || y > (I.ceilAt ? I.ceilAt(x, z) : I.ceil) - .25 || y < I.floor + .15) return Math.max(.3, t - .1);
    }
    return maxDist;
  }
  // in of op een nagebouwd pand: eigen wanden, vloeren en plafonds
  if (RW.structures.list.length && RW.structures.at(o.x, o.z, 1)) {
    const lim = RW.structures.rayClip(o, dir, maxDist, pad);
    for (let t = .4; t < lim; t += .35) {
      const x = o.x + dir.x * t, y = o.y + dir.y * t, z = o.z + dir.z * t;
      if (!RW.structures.at(x, z) && RW.solidAt(x, z) && y < RW.roofAt(x, z) + .4) return Math.max(.3, t - pad);
    }
    return lim;
  }
  for (let t = .4; t < maxDist; t += .35) {
    const x = o.x + dir.x * t, y = o.y + dir.y * t, z = o.z + dir.z * t;
    if (RW.solidAt(x, z) && y < RW.roofAt(x, z) + .4) return Math.max(.3, t - pad);
  }
  return maxDist;
};
RW.lineOfSight = (a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dz);
  for (let t = 2; t < L - 1; t += 1.5) {
    const k = t / L, x = a.x + dx * k, z = a.z + dz * k, y = a.y + dy * k;
    if (RW.solidAt(x, z) && y < RW.roofAt(x, z)) return false;
  }
  return true;
};
// eerste stoepcel naast een punt (richting rx,rz): afstand in meters of null
RW.sidewalkOffset = (x, z, rx, rz, min = 1.5, max = 16) => {
  for (let d = min; d <= max; d += .5) {
    const s = RW.surf(x + rx * d, z + rz * d);
    if (s === SURF.TILES || s === SURF.PAVING) return d + .9;
    if (s === SURF.BUILDING || s === SURF.WATER) return null;
  }
  return null;
};

/* ---------------- materialen ---------------- */
const matCache = {};
const baseTexCache = new Map();
// Eén Texture-object per bronbestand: alle kleur-/maatvarianten van een PBR-materiaal delen dezelfde
// GPU-tekstuur (scheelt geheugen, uploads en draw-state-wissels) i.p.v. per variant opnieuw te laden.
function baseTex(id, suffix, srgb) {
  const key = id + '_' + suffix;
  let t = baseTexCache.get(key);
  if (!t) {
    t = texLoader.load(`${TURL}${id}_${suffix}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    baseTexCache.set(key, t);
  }
  return t;
}
function pbr(id, opts = {}) {
  const key = id + JSON.stringify(opts);
  if (matCache[key]) return matCache[key];
  const info = RW.texManifest?.materials?.[id];
  const m = new THREE.MeshStandardMaterial({color: opts.color ?? 0xffffff, roughness: 1, metalness: opts.metal ? 1 : 0, envMapIntensity: opts.env ?? .55});
  if (info) {
    m.map = baseTex(id, 'diff', true);
    m.aoMap = m.roughnessMap = m.metalnessMap = baseTex(id, 'arm', false);
    if (!opts.metal) m.metalnessMap = null;
    if (info.normal) { m.normalMap = baseTex(id, 'nor', false); m.normalScale = new THREE.Vector2(opts.normal ?? 1, opts.normal ?? 1); }
    m.aoMapIntensity = .8;
  }
  m.userData.tileSize = opts.size ?? info?.size ?? 2;
  if (opts.anti) antiTile(m, opts.anti === 'rot');
  if (opts.polygonOffset) { m.polygonOffset = true; m.polygonOffsetFactor = opts.polygonOffset; m.polygonOffsetUnits = opts.polygonOffset; }
  matCache[key] = m;
  return m;
}
RW.pbr = pbr;
// Anti-tiling: grootschalige toon-/vuilvariatie (waardenruis in wereldruimte via de wereld-UV) en,
// voor isotrope oppervlakken (asfalt, gras, grind), een tweede gedraaide textuurlaag die met ruis
// wordt bijgemengd. Zo verdwijnt het zichtbare herhalingsraster op afstand.
const NOISE_GLSL = `
float rwHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float rwNoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(rwHash(i), rwHash(i + vec2(1, 0)), u.x), mix(rwHash(i + vec2(0, 1)), rwHash(i + vec2(1, 1)), u.x), u.y); }
float rwN1, rwN2;`;
// Regen (weather.js): natte, donkere straten met plassen. Gedeeld door alle antiTile-materialen.
const rwWet = {value: 0};
RW.setWet = v => { rwWet.value = v; };
function antiTile(m, rotate) {
  m.onBeforeCompile = sh => {
    sh.uniforms.rwWet = rwWet;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float rwWet;float rwPud;\n' + NOISE_GLSL)
      .replace('#include <map_fragment>', `#ifdef USE_MAP
        rwN1 = rwNoise(vMapUv * .11) * .6 + rwNoise(vMapUv * .37 + 7.) * .4;
        rwN2 = rwNoise(vMapUv * 1.7 + 3.);
        vec4 tA = texture2D(map, vMapUv);
        ${rotate ? `vec4 tB = texture2D(map, mat2(.8, -.6, .6, .8) * vMapUv + vec2(.37, .11));
        tA = mix(tA, tB, smoothstep(.3, .7, rwNoise(vMapUv * .23 + 11.)));` : ''}
        tA.rgb *= mix(.84, 1.1, rwN1) * mix(.95, 1.04, rwN2);
        diffuseColor *= tA;
        // nat: donkerder (water in de poriën) en plassen in de lage delen
        rwPud = rwWet * smoothstep(.56, .7, rwNoise(vMapUv * .19 + 5.) * .7 + rwNoise(vMapUv * .9) * .3);
        diffuseColor.rgb *= mix(1., .58, rwWet) * mix(1., .55, rwPud);
      #endif`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * mix(.82, 1.08, rwN1), .05, 1.);\n#ifdef USE_MAP\nroughnessFactor = mix(roughnessFactor, roughnessFactor * .38, rwWet); roughnessFactor = mix(roughnessFactor, .03, rwPud);\n#endif')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n#ifdef USE_MAP\nnormal = normalize(mix(normal, normalize(vNormal), rwPud));\n#endif');
  };
  m.customProgramCacheKey = () => 'anti2' + (rotate ? 'R' : 'T');
}
let waterMat = null;
function makeWaterMaterial() {
  // Rivierwater: troebel groengrijs, glad met een eigen Fresnel-/luchtreflectie (dezelfde HDRI-hemel
  // als de skyline, zodat water en lucht altijd bij elkaar passen). De golven zijn analytisch in
  // wereldruimte (kruiende sinussen op meerdere schalen): geen herhalende normalmap, dus geen
  // zichtbaar tegelraster op het grote wateroppervlak.
  const flatN = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1, THREE.RGBAFormat);
  flatN.needsUpdate = true;
  const m = new THREE.MeshPhysicalMaterial({color: 0x1b2f30, roughness: .085, metalness: 0, normalMap: flatN, normalScale: new THREE.Vector2(.8, .8),
    envMapIntensity: .8, clearcoat: .15, clearcoatRoughness: .08, ior: 1.333, reflectivity: .5});
  const u = {
    wTime: {value: 0}, wSky: {value: null}, wSkyRot: {value: 0}, wTint: {value: new THREE.Color(1, 1, 1)},
    wHaze: {value: new THREE.Color(0xc4d0da)}, wSunDir: {value: new THREE.Vector3(0, 1, 0)}, wSunCol: {value: new THREE.Color(0xffffff)}, wNight: {value: 0},
  };
  m.userData.water = true; m.userData.u = u;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWaterW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWaterW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWaterW;
      uniform float wTime, wSkyRot, wNight;
      uniform sampler2D wSky;
      uniform vec3 wTint, wHaze, wSunDir, wSunCol;`)
      .replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', `
        vec2 wp = vWaterW.xz;
        float wd = distance(cameraPosition, vWaterW);
        float fMid = 1. - smoothstep(140., 760., wd), fFine = 1. - smoothstep(28., 130., wd), fNear = 1. - smoothstep(7., 42., wd);
        vec2 g = vec2(0.);
        // lange deining (golven van ~48 en ~31 m), gekruid met twee midden- en drie fijne schalen
        g += vec2(.86, .51) * cos(dot(wp, vec2(.86, .51)) * .131 + wTime * .38) * .110;
        g += vec2(-.42, .91) * cos(dot(wp, vec2(-.42, .91)) * .204 + wTime * .51) * .078;
        g += vec2(.65, -.76) * cos(dot(wp, vec2(.65, -.76)) * .37 + wTime * .74 + sin(wp.x * .07) * .6) * .052 * fMid;
        g += vec2(.28, .96) * cos(dot(wp, vec2(.28, .96)) * .66 + wTime * .93 + sin(wp.y * .11) * .7) * .036 * fMid;
        g += vec2(-.88, .47) * cos(dot(wp, vec2(-.88, .47)) * 1.37 + wTime * 1.42 + sin(wp.y * .16) * .8) * .030 * fFine;
        g += vec2(.52, .85) * cos(dot(wp, vec2(.52, .85)) * 2.24 + wTime * 1.87 + sin(wp.x * .23) * .6) * .022 * fFine;
        g += vec2(-.31, -.95) * cos(dot(wp, vec2(-.31, -.95)) * 3.31 + wTime * 2.35) * .014 * fNear;
        vec3 mapN = normalize(vec3(g, 1.));`)
      // diepere kleur recht naar beneden kijkend, iets lichter aan de horizon (strooiing)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wv = clamp(normalize(cameraPosition - vWaterW).y, 0., 1.);
        diffuseColor.rgb = mix(diffuseColor.rgb * 1.2 + vec3(.012, .022, .024), diffuseColor.rgb * .74, wv);`)
      // echte luchtreflectie + Fresnel + zonneglinstering vóór de output/tone-mapping
      .replace('#include <opaque_fragment>', `{
        vec3 Vw = normalize(vWaterW - cameraPosition);
        vec3 wn = normalize(vec3(mapN.x, 1., mapN.y));
        vec3 R = reflect(Vw, wn);
        R.y = max(abs(R.y), .025);
        float az = atan(R.z, R.x) + wSkyRot;
        vec2 suv = vec2(fract(az / 6.2831853 + .5), clamp(asin(clamp(R.y, -1., 1.)) / 3.14159265 + .5, .002, .998));
        vec3 sky = texture2D(wSky, suv).rgb * wTint;
        float ndv = clamp(dot(-Vw, wn), 0., 1.);
        float fres = clamp(.025 + .975 * pow(1. - ndv, 5.), 0., .94);
        float hz = 1. - smoothstep(0., .32, R.y);
        sky = mix(sky, wHaze * .92, hz * .5);
        sky *= mix(1., .2, wNight);
        float sun = pow(max(dot(R, normalize(wSunDir)), 0.), 320.);
        vec3 spec = wSunCol * sun * 4.5 * (1. - wNight) * (1. - hz * .6);
        outgoingLight = mix(outgoingLight, sky, fres * .86) + spec;
        outgoingLight *= mix(.82, 1., smoothstep(.15, .75, ndv));
      }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'rw-water-v2';
  return m;
}
function surfaceMaterial(cls) {
  // kleurtinten neutraliseren de scan-belichting; tegelgrootte = werkelijke maat van het materiaal
  switch (cls) {
    case SURF.ASPHALT: return pbr('road', {color: 0x8a8a8a, size: 4.6, normal: 1, anti: 'rot'});
    case SURF.KLINKER: return pbr('klinker_rood', {color: 0xcdbab2, size: 1.9, anti: 'tone'});
    case SURF.TILES: return pbr('stoep', {color: 0xa2a6c9, size: 1.2, anti: 'tone'});
    case SURF.BIKE: return pbr('road', {color: 0xc7604f, size: 4.6, normal: .9, anti: 'rot'});
    case SURF.GRASS: return pbr('grass', {color: 0xd0dcc0, size: 3, anti: 'rot'});
    case SURF.PLANT: return pbr('soil', {color: 0xc8c0b0, size: 3, anti: 'rot'});
    case SURF.PAVING: return pbr('paving', {color: 0xaeb7bf, size: 1.92, anti: 'tone'});
    case SURF.RAIL: return pbr('gravel', {color: 0xbcb4a8, size: 2, anti: 'rot'});
    case SURF.WALL: return pbr('granite', {color: 0x8a8782, size: 1.6, anti: 'tone'}); // kademuren: natuursteen
    case SURF.SAND: return pbr('sand', {size: 3, anti: 'rot'});
    case SURF.CURB: return pbr('granite', {color: 0xaaa7a2, size: 1.2});
    case SURF.WATER: return waterMat;
    default: return pbr('paving', {size: 1.92, anti: 'tone'});
  }
}
// wereld-UV: horizontaal (x,z)/tegel; verticaal langs de wand en y
function worldUV(geo, size) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ny = n ? Math.abs(n.getY(i)) : 1;
    if (ny > .6) { uv[i * 2] = p.getX(i) / size; uv[i * 2 + 1] = p.getZ(i) / size; }
    else {
      const nx = n.getX(i), nz = n.getZ(i), l = Math.hypot(nx, nz) || 1;
      uv[i * 2] = (p.getX(i) * -nz / l + p.getZ(i) * nx / l) / size; uv[i * 2 + 1] = p.getY(i) / size;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('uv2', geo.attributes.uv);
}

// uitschieters in het brugdekraster (een laag vlak gekozen i.p.v. het rijdek) vervangen door de mediaan van de buren
function cleanDeck() {
  const W = T.width, H = T.height;
  let fixed = 0;
  // 1) dek onder of op het maaiveld is onzin (naad/voeg in het brugmodel): markeren als gat
  const hole = new Uint8Array(W * H);
  for (let k = 0; k < W * H; k++) if (!isNaN(deck[k]) && deck[k] <= ground[k] + .25) { deck[k] = NaN; hole[k] = 1; }
  // 2) gaten (en smalle naden) vullen vanuit valide buren, een paar rondes
  for (let pass = 0; pass < 4; pass++) {
    const upd = [];
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
      const k = j * W + i;
      if (!isNaN(deck[k])) continue;
      let s = 0, n = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const u = deck[k + dj * W + di]; if (!isNaN(u)) { s += u; n++; } }
      if (n >= (hole[k] ? 2 : 5)) upd.push(k, s / n);
    }
    for (let q = 0; q < upd.length; q += 2) { deck[upd[q]] = upd[q + 1]; fixed++; }
  }
  // 3) resterende uitschieters: mediaan van 5x5
  const out = deck.slice();
  for (let j = 2; j < H - 2; j++) for (let i = 2; i < W - 2; i++) {
    const k = j * W + i, v = deck[k];
    if (isNaN(v)) continue;
    const nb = [];
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const u = deck[k + dj * W + di]; if (!isNaN(u)) nb.push(u); }
    if (nb.length < 6) continue;
    nb.sort((a, b) => a - b);
    const med = nb[nb.length >> 1];
    if (Math.abs(v - med) > 1.2) { out[k] = med; fixed++; }
  }
  deck.set(out);
  RW.stats.deckFixed = fixed;
}

/* ---------------- Erasmusbrug: as, hoogteprofiel en rastercorrectie ---------------- */
// De as volgt de twee NWB-rijrichtingen (incl. de boog van de noordelijke aanbrug), het profiel is
// het gladgestreken brugdekraster. Binnen de brug (van de noordelijke kademuur/basculevoeg tot het
// zuidelijke landhoofd) schrijft dit het dek- en maaiveldraster opnieuw, zodat er geen gaten (−2…−7 m)
// en geen 'maaiveld' van de pyloonvoet (10,8 m) boven het rijdek (±8 m) meer zitten.
const ERASMUS_DECK_FROM = 180;   // s (m vanaf het Vasteland): noordelijke kademuur/basculevoeg (gemeten op de PDOK-luchtfoto)
function buildErasmusAxis(nodes, props) {
  let st = centerline(nodes);
  if (!st || st.length < 50) return;
  // De NWB-assen liggen niet exact symmetrisch: centreer op de BGT-lichtmasten, die in paren op de
  // verhoogde strook aan weerszijden staan (gemiddeld ±0,5 m verschoven t.o.v. het NWB-midden).
  const shift = deckShift(st, props?.lamp || []);
  if (shift) st = st.map(p => ({...p, x: p.x + p.rx * shift, z: p.z + p.rz * shift}));
  const P = heightProfile(st, (x, z) => RW.deckAt(x, z), (x, z) => RW.groundAt(x, z));
  if (!P) return;
  const h = P.h, sMax = st[P.last].s;
  const iFrom = st.findIndex(p => p.s >= ERASMUS_DECK_FROM);
  const A = {st, h, first: P.first, last: P.last, iFrom: Math.max(P.first, iFrom), iTo: P.last, sFrom: Math.max(st[P.first].s, ERASMUS_DECK_FROM), sTo: sMax};
  A.heightAt = s => atS(st, h.map(v => (isNaN(v) ? 0 : v)), s);
  RW.erasmusAxis = A;
  // dek- en maaiveldraster langs de hele brug
  const HW = HALF_WIDTH + .6;
  let cells = 0;
  for (let i = A.first; i <= A.last; i++) {
    const p = st[i], hh = h[i], onDeck = i >= A.iFrom;
    // referentiemaaiveld naast de brug (laagste van beide kanten)
    const ref = Math.min(RW.groundAt(p.x + p.rx * (HW + 8), p.z + p.rz * (HW + 8)), RW.groundAt(p.x - p.rx * (HW + 8), p.z - p.rz * (HW + 8)));
    for (let o = -HW; o <= HW; o += .7) for (const a of [-1.2, -.4, .4, 1.2]) {
      const x = p.x + p.rx * o + p.dx * a, z = p.z + p.rz * o + p.dz * a, ci = cellI(x), cj = cellJ(z);
      if (!inGrid(ci, cj)) continue;
      const k = cj * T.width + ci;
      // in de boog alleen bestaande dekcellen corrigeren (vorm komt daar uit het model)
      if (!onDeck && isNaN(deck[k])) continue;
      if (ground[k] > hh - 1.6) ground[k] = Math.min(ref, hh - 3);
      deck[k] = hh; cells++;
    }
  }
  // zuidelijk landhoofd tot het Wilhelminaplein: BGT kent daar alleen 'verharding'; op de luchtfoto loopt het
  // dwarsprofiel van het dek door (trambaan + rijstroken, rood fietspad, stoep). Oppervlakteraster daarnaar zetten;
  // de grondvlakken volgen via RW.surfFix (loadGroundChunk)
  const fix = new Map();
  for (let i = A.last; i < st.length; i++) {
    const p = st[i];
    for (let o = -HALF_WIDTH; o <= HALF_WIDTH; o += .5) for (const a of [-1.2, -.4, .4, 1.2]) {
      const x = p.x + p.rx * o + p.dx * a, z = p.z + p.rz * o + p.dz * a, ci = cellI(x), cj = cellJ(z);
      if (!inGrid(ci, cj)) continue;
      const k = cj * T.width + ci, c = surf[k];
      if (c !== SURF.PAVING && c !== SURF.TILES && c !== SURF.KLINKER && !fix.has(k)) continue;
      const L = locate(st, (ci + .5) * T.cell + T.x0, (cj + .5) * T.cell + T.z0, i), ao = Math.abs(L.o);
      if (L.s < A.sTo - 1) continue;
      const nc = ao < 9.6 ? SURF.ASPHALT : ao < 10.9 ? SURF.PAVING : ao < 13.1 ? SURF.BIKE : SURF.TILES;
      if (!fix.has(k)) fix.set(k, c);
      surf[k] = nc;
    }
  }
  // noordelijk landhoofd (Vasteland tot het fotomodel van de boog): asymmetrisch (tram aan de westkant), dus
  // asfalt tussen de twee NWB-rijrichtingen plus een strookbreedte erbuiten
  const named = nodes.filter(n => n[5] === 'Erasmusbrug');
  for (let i = 0; i < A.iFrom; i++) {
    const p = st[i];
    let lo = 0, hi = 0;
    for (const n of named) {
      const dx = n[0] - p.x, dz = n[1] - p.z, al = dx * p.dx + dz * p.dz, o = dx * p.rx + dz * p.rz;
      if (Math.abs(al) > 8 || Math.abs(o) > 16) continue;
      lo = Math.min(lo, o); hi = Math.max(hi, o);
    }
    if (hi - lo < 4) continue;
    for (let o = lo - 4.5; o <= hi + 4.5; o += .5) for (const a of [-1.2, -.4, .4, 1.2]) {
      const x = p.x + p.rx * o + p.dx * a, z = p.z + p.rz * o + p.dz * a, ci = cellI(x), cj = cellJ(z);
      if (!inGrid(ci, cj)) continue;
      const k = cj * T.width + ci;
      if (surf[k] !== SURF.PAVING) continue;
      fix.set(k, surf[k]); surf[k] = SURF.ASPHALT;
    }
  }
  RW.surfFix = fix;
  // landhoofden: hoogte langs de as uit de NWB-knoophoogtes (BGT-grondvlakken zijn daar verfrommeld, sprongen tot ±2 m)
  const sFirst = st[A.first].s, pts = [[sFirst, h[A.first]], [A.sTo, h[A.last]]];
  for (const n of named) {
    const L = locate(st, n[0], n[1]);
    if (Math.abs(L.o) < 12 && Math.abs(L.along) < 4 && (L.s < sFirst - 3 || L.s > A.sTo + 3)) pts.push([L.s, n[2]]);
  }
  pts.sort((a, b) => a[0] - b[0]);
  const yAt = sv => {
    if (sv <= pts[0][0]) return pts[0][1];
    for (let q = 1; q < pts.length; q++) if (sv <= pts[q][0]) { const [s0, y0] = pts[q - 1], [s1, y1] = pts[q]; return s1 - s0 < .01 ? y1 : y0 + (y1 - y0) * (sv - s0) / (s1 - s0); }
    return pts[pts.length - 1][1];
  };
  // eind van het schone dwarsprofiel op het zuidelijke landhoofd: vlak vóór het eerste OSM-zebrapad van het Wilhelminaplein
  let sEnd = st[st.length - 1].s - 15;
  for (const [cx, cz] of RW.osm?.crossings || []) {
    const L = locate(st, cx, cz);
    if (L.s > A.sTo && Math.abs(L.o) < HALF_WIDTH + 2 && Math.abs(L.along) < 3) sEnd = Math.min(sEnd, L.s - 1.6);
  }
  A.abut = {sFirst, yAt, sEnd};
  let abutCells = 0;
  for (let i = 0; i < st.length; i++) {
    const p = st[i];
    if (p.s > sFirst - 1 && p.s < A.sTo + 1) continue;
    for (let o = -HALF_WIDTH; o <= HALF_WIDTH; o += .5) for (const a of [-1.2, -.4, .4, 1.2]) {
      const x = p.x + p.rx * o + p.dx * a, z = p.z + p.rz * o + p.dz * a, ci = cellI(x), cj = cellJ(z);
      if (!inGrid(ci, cj)) continue;
      const k = cj * T.width + ci;
      if (water[k] || !isNaN(deck[k])) continue;
      const y = yAt(p.s + a) + (Math.abs(o) > 10.9 ? .12 : 0);
      if (Math.abs(ground[k] - y) < 4) { ground[k] = y; abutCells++; }
    }
  }
  // NWB-knopen op de brug: hoogte uit het profiel (bron had −7…−2 m in de voegen)
  let fixedNodes = 0, hint = -1;
  for (const n of nodes) {
    if (n[5] !== 'Erasmusbrug') continue;
    const L = locate(st, n[0], n[1], -1);
    hint = L.i;
    if (Math.abs(L.o) > HW || L.i < A.first || L.i > A.last) continue;
    const hh = A.heightAt(L.s);
    if (Math.abs(n[2] - hh) > .05) { n[2] = +hh.toFixed(2); fixedNodes++; }
  }
  RW.stats.erasmus = {shift: +shift.toFixed(2), stations: st.length, from: +A.sFrom.toFixed(0), to: +A.sTo.toFixed(0), top: +Math.max(...h.filter(v => !isNaN(v))).toFixed(2), cells, fixedNodes, surfFix: fix.size, abutCells, landTo: +sEnd.toFixed(1)};
}
function deckShift(st, lamps) {
  const pos = [], neg = [];
  for (const [x, z] of lamps) {
    const L = locate(st, x, z);
    if (L.s < ERASMUS_DECK_FROM || Math.abs(L.along) > 2.2) continue;
    if (L.o > 8 && L.o < 13.5) pos.push(L.o); else if (L.o < -8 && L.o > -13.5) neg.push(L.o);
  }
  if (pos.length < 5 || neg.length < 5) return 0;
  const med = a => a.sort((p, q) => p - q)[a.length >> 1];
  const sh = (med(pos) + med(neg)) / 2;
  return Math.abs(sh) < 1.5 ? sh : 0;
}
// ligt (x,z) binnen het eigen brugdek? → {s, o, h} of null
RW.erasmusAt = (x, z, pad = 0) => {
  const A = RW.erasmusAxis;
  if (!A) return null;
  const p0 = A.st[A.iFrom], p1 = A.st[A.iTo];
  // snelle voorselectie: binnen de omhullende van het rechte deel
  const mx = (p0.x + p1.x) / 2, mz = (p0.z + p1.z) / 2, R = Math.hypot(p1.x - p0.x, p1.z - p0.z) / 2 + 30;
  if ((x - mx) ** 2 + (z - mz) ** 2 > R * R) return null;
  const L = locate(A.st, x, z);
  if (L.i < A.iFrom || L.i > A.iTo || Math.abs(L.o) > HALF_WIDTH + pad) return null;
  if (L.s < A.sFrom - pad || L.s > A.sTo + pad) return null;
  return {s: L.s, o: L.o, h: A.heightAt(L.s)};
};
// fotomodel van de brug binnen het eigen dek: rijdek, stoepranden en leuningen weg (pyloon, tuien,
// onderzijde en pijlers blijven). Verankeringspunten van de tuien worden onthouden voor bridgedeck.js.
function cullErasmusModel(geo) {
  const A = RW.erasmusAxis;
  if (!A) return 0;
  // tuiverankeringen: vertices van het model vlak boven de verhoogde strook (tuien lopen van hier naar de pyloon)
  A.anchorHits = A.anchorHits || [];
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), E = RW.erasmusAt(x, z, .3);
    if (!E) continue;
    const dy = y - E.h, ao = Math.abs(E.o);
    if (dy > .3 && dy < 3 && ao > 5 && ao < 14) A.anchorHits.push(E.s, E.o, dy);
  }
  return cullTris(geo, (x, y, z, ny) => {
    const E = RW.erasmusAt(x, z, .3);
    if (!E) {
      // zuidelijk landhoofd: eigen dwarsprofiel (bridgedeck.js landStrip) i.p.v. de fotovlakken
      if (!RW.erasmusLand(x, z)) return false;
      const dy = y - RW.erasmusAbut(x, z).y;
      return dy > -1.5 && dy < 1.2;
    }
    const dy = y - E.h, ao = Math.abs(E.o);
    if (dy > -1 && dy < .75) return true;                      // rijdek, stoepen, stoepranden, voegen
    if (dy >= .75 && dy < 1.7 && ao > 15.2) return true;       // buitenleuning van het model
    if (dy >= .75 && dy < 4.5 && Math.abs(ny) > .8) return true; // losse platen boven het dek (pyloonvoet/landhoofd)
    return false;
  });
}
// gebouwentileset: fotomodeldelen van de brug (pijlers, pyloonvoet, basculekelder) krijgen beton;
// platen die boven het rijdek zweven gaan weg. Geeft de betonnen delen als aparte geometrie terug.
function splitErasmusBuildings(geo) {
  const A = RW.erasmusAxis;
  if (!A) return null;
  return extractTris(geo, (x, y, z) => {
    const E = RW.erasmusAt(x, z, 14);
    if (!E || E.s < A.sFrom || E.s > A.sTo - 25) return 0;
    return Math.abs(E.o) <= HALF_WIDTH + .3 && y - E.h > -1 ? -1 : 1;
  });
}
// bruggentileset: pijlerkoppen en fundaties op waterniveau (foto-atlas is daar onbruikbaar) → beton
function splitErasmusPiers(geo) {
  const A = RW.erasmusAxis;
  if (!A) return null;
  return extractTris(geo, (x, y, z) => {
    if (y > 6) return 0;
    const E = RW.erasmusAt(x, z, 26);
    return E && E.s >= A.sFrom - 10 && E.s <= A.sTo ? 1 : 0;
  });
}
// pred → 0 houden, −1 weghalen, 1 eruit halen naar de teruggegeven (beton)geometrie
function extractTris(geo, pred) {
  const pos = geo.attributes.position, idx = geo.index, get = idx ? (i => idx.getX(i)) : (i => i);
  const cls = new Map();
  cullGeometryBy(geo, (x, y, z, t) => { const c = pred(x, y, z); if (c) cls.set(t, c); return false; });
  if (!cls.size) return null;
  const out = [];
  for (const [t, c] of cls) if (c === 1) for (let k = 0; k < 3; k++) { const v = get(t * 3 + k); out.push(pos.getX(v), pos.getY(v), pos.getZ(v)); }
  RW.stats.erasmusBld = (RW.stats.erasmusBld || 0) + cls.size;
  cullGeometryBy(geo, (x, y, z, t) => cls.has(t));
  if (!out.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  worldUV(g, 3);
  return g;
}
// BGT-'pijler'/kademuurvlakken rond de brug hebben verzonnen hoogtes (tot 12,6 m, ook als grote driehoeken
// over het dek heen): vertices boven het rijdek omlaag naar het niveau van de pijlerkoppen (±4,8 m NAP)
function clampErasmusWalls(geo) {
  const A = RW.erasmusAxis, pos = geo.attributes.position;
  if (!A || !pos) return 0;
  let n = 0;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < 5) continue;
    const E = RW.erasmusAt(pos.getX(i), pos.getZ(i), 26);
    if (!E || E.s < A.sFrom || E.s > A.sTo - 20 || y < E.h - 1.8) continue;
    pos.setY(i, 4.8); n++;
  }
  if (n) { pos.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere(); }
  return n;
}
// grond-chunks: BGT-vlakken die door het brugdek steken weghalen, en naast het dek de 'pijler'-vlakken
// met een verzonnen hoogte (10–12 m bij de pyloon; de echte fundaties liggen op ±4,8 m NAP)
function cullErasmusGround(geo) {
  const A = RW.erasmusAxis;
  if (!A) return 0;
  return cullTris(geo, (x, y, z) => {
    if (RW.erasmusLand(x, z)) return true;
    const E = RW.erasmusAt(x, z, 14);
    if (!E || E.s < A.sFrom || E.s > A.sTo) return false;
    if (Math.abs(E.o) <= HALF_WIDTH + .4) return y > E.h - 1.8;
    return E.s < A.sTo - 30 && y > E.h - 1;
  });
}
// driehoeken weghalen op zwaartepunt + normaal-y
function cullTris(geo, pred) {
  const pos = geo.attributes.position;
  if (!pos) return 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  const idx = geo.index, get = idx ? (i => idx.getX(i)) : (i => i);
  return cullGeometryBy(geo, (x, y, z, t) => {
    a.fromBufferAttribute(pos, get(t * 3)); b.fromBufferAttribute(pos, get(t * 3 + 1)); c.fromBufferAttribute(pos, get(t * 3 + 2));
    n.subVectors(c, b).cross(b.clone().sub(a));
    const l = n.length();
    return pred(x, y, z, l > 1e-9 ? n.y / l : 0, t);
  });
}

/* ---------------- laden ---------------- */
const getJSON = async u => (await fetch(u)).json();
export async function loadRealWorld(ctx, onProgress = () => {}) {
  scene = ctx.scene; renderer = ctx.renderer;
  aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const step = (f, label) => onProgress(f, label);
  step(0, 'kaartgegevens');
  T = await getJSON(WURL + 'terrain.json');
  RW.waterLevel = T.waterLevel;
  RW.area = {x0: T.x0, z0: T.z0, x1: T.x0 + T.width * T.cell, z1: T.z0 + T.height * T.cell};
  const [h, d, s, r, colBuf, roads, props, parking, bIndex, brIndex, gIndex, texManifest] = await Promise.all([
    loadRaster(WURL + 'heights.png'), loadRaster(WURL + 'deck.png'), loadRaster(WURL + 'surface.png'), loadRaster(WURL + 'roofs.png'),
    fetch(WURL + 'colliders.bin').then(r => r.arrayBuffer()), getJSON(WURL + 'roads.json'), getJSON(WURL + 'props.json'), getJSON(WURL + 'parking.json'),
    getJSON(WURL + 'buildings/index.json'), getJSON(WURL + 'bridges/index.json'), getJSON(WURL + 'ground/index.json'), getJSON(TURL + 'manifest.json'),
  ]);
  // OSM-laag (Overture): haltes, verkeerslichten, maxsnelheden, veren, POI's — optioneel
  RW.osm = await getJSON(WURL + 'osm.json').catch(() => null);
  const n = T.width * T.height;
  ground = new Float32Array(n); deck = new Float32Array(n); water = new Uint8Array(n); roof = new Float32Array(n); surf = new Uint8Array(n);
  decodeHeights(h, false, ground, water);
  decodeHeights(d, true, deck, null);
  cleanDeck();
  decodeHeights(r, true, roof, null);
  for (let i = 0; i < n; i++) surf[i] = s.data[i * 4];
  buildSegGrid(colBuf);
  try { buildErasmusAxis(roads.nodes, props); } catch (e) { console.warn('Erasmusbrug-as', e); }
  RW.roads = roads.nodes; RW.props = props; RW.labels = props.labels || []; RW.parking = parking; RW.texManifest = texManifest;
  RW.mapImage = await new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = WURL + 'map.webp'; });
  step(.08, 'hemel');
  await loadSky(ctx);
  waterMat = makeWaterMaterial();
  // chunk-administratie
  const CS = gIndex.chunkSize;
  RW.chunkSize = CS;
  const chunk = (cx, cz) => {
    const key = `${cx}_${cz}`;
    if (!RW.chunks.has(key)) RW.chunks.set(key, {key, cx, cz, x: T.x0 + (cx + .5) * CS, z: T.z0 + (cz + .5) * CS, ground: null, gState: 0, far: null, bld: [], hiState: 0});
    return RW.chunks.get(key);
  };
  const nx = Math.ceil(T.width * T.cell / CS), nz = Math.ceil(T.height * T.cell / CS);
  for (let cx = 0; cx < nx; cx++) for (let cz = 0; cz < nz; cz++) chunk(cx, cz);
  for (const c of gIndex.chunks) if (RW.chunks.has(c.key)) RW.chunks.get(c.key).groundFile = c.key + '.glb';
  buildFarTerrain(nx, nz);
  // modellen voor straatmeubilair
  step(.12, 'straatmeubilair');
  RW.models = {};
  await Promise.all(['utility_box', 'trash_can', 'shrub', 'bench', 'terrace_set', 'planter', 'barrel', 'wood_table', 'stool', 'bar_stool', 'hanging_lamp', 'chalkboard',
    // straatmeubilair NL (Sketchfab, licentie per model in registry.json)
    'amsterdammertje', 'bus_shelter', 'bike_signpost', 'scooter', 'wheelie_bin', 'underground_bin',
    // politiebureau Doelwater (Poly Haven CC0 + eigen Meshy-generaties)
    'office_desk', 'drawer_cabinet', 'potted_plant', 'potted_plant2', 'steel_shelves', 'desk_lamp', 'wall_clock', 'extinguisher', 'sofa', 'coffee_table',
    'school_chair', 'cardboard_box', 'laptop', 'office_chair', 'monitor', 'locker', 'cell_toilet', 'water_cooler', 'copier'].map(async id => {
    try { RW.models[id] = extractModel(await gltf.loadAsync(MURL + id + '.glb')); } catch (e) { console.warn('model', id, e); }
  }));
  // Terrasstellen worden honderden keren geïnstanteerd: gebruik het lichte vertexkleurmodel
  // (~470 i.p.v. 5.377 driehoeken per tafel), zie terrace-set.js.
  RW.models.terrace_set = buildTerraceModel();
  // begaanbare interieurs (De Après Skihut) vóór de winkelpuien
  try { registerStadhuisplein(RW); } catch (e) { console.warn('stadhuisplein', e); }
  // meerlaagse begaanbare gebouwen: politiebureau Doelwater en parkeergarage Meent
  try { registerDoelwater(RW); } catch (e) { console.warn('doelwater', e); }
  try { registerMeent(RW); } catch (e) { console.warn('meent', e); }
  // Erasmus MC: uitsnijzones (voetafdrukken) vóór het laden van de gebouwchunks
  // Maastoren: eigen replica + interieurs (lobby, woningen); voetafdruk wordt ook uitgesneden
  let mtZones = [];
  try { mtZones = await registerMaastoren(RW) || []; } catch (e) { console.warn('maastoren', e); }
  { const emc = await loadEmcData(EMC_URL); RW.emcZones = [...(emc?.zones ? prepareZones(emc.zones) : []), ...mtZones]; }
  // Stadhuisplein: eigen replica's van de pleinwanden (3D BAG + Mapillary) i.p.v. fotomodel
  RW.pleinZones = await loadPleinPanden();
  // Kubuswoningen: replica (fase C), fotomodel boven de voet weggesneden
  try { await registerKubus(RW, scene, WURL + 'landmarks/kubus.json'); } catch (e) { console.warn('kubuswoningen', e); }
  // Gevels voor de hele stad (3D BAG + procedurele gevelshader, zie facades.js); ?facades=0 = alleen fotomodel
  RW.facadeIndex = null; RW.facadeMask = null;
  if (typeof location === 'undefined' || new URLSearchParams(location.search).get('facades') !== '0') {
    try {
      const fi = await getJSON(WURL + 'facades/index.json');
      RW.facadeMask = makeMask(await loadRaster(WURL + 'facades/mask.png'), fi.x0, fi.z0);
      RW.facadeIndex = fi;
    } catch (e) { console.warn('gevels niet geladen', e); }
    // begaanbare winkels in echte zaken (shops.js); ?shops=0 = uit
    if (RW.facadeIndex && (typeof location === 'undefined' || new URLSearchParams(location.search).get('shops') !== '0')) {
      try { await registerShops(RW, WURL + 'shops.json'); } catch (e) { console.warn('winkels', e); }
    }
  }
  // bruggen en gebouwen: alles laden (lage textuur) zodat de skyline altijd zichtbaar is
  const jobs = [...brIndex.chunks.map(c => ({kind: 'bridges', c})), ...bIndex.chunks.map(c => ({kind: 'buildings', c})),
    ...(RW.facadeIndex ? RW.facadeIndex.chunks.map(c => ({kind: 'facades', c: {...c, cx: +c.key.split('_')[0], cz: +c.key.split('_')[1]}})) : [])];
  const start = ctx.focus || {x: 0, z: 0};
  jobs.sort((a, b) => Math.hypot(a.c.min[0] + a.c.max[0] - 2 * start.x, a.c.min[2] + a.c.max[2] - 2 * start.z) - Math.hypot(b.c.min[0] + b.c.max[0] - 2 * start.x, b.c.min[2] + b.c.max[2] - 2 * start.z));
  let done = 0;
  const worker = async () => {
    while (jobs.length) {
      const j = jobs.shift();
      try { if (j.kind === 'facades') await loadFacadeChunk(j.c); else await loadBuildingChunk(j.kind, j.c, chunk(j.c.cx, j.c.cz)); } catch (e) { console.warn('chunk', j.kind, j.c.key, e); }
      done++;
      step(.15 + .75 * done / (done + jobs.length), 'gebouwen ' + done);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  RW.ready = true;
  step(1, 'klaar');
}

// Alleen hemel + omgevingslicht (ontwikkelwereld zonder echte stad)
export async function loadSkyOnly(ctx) {
  renderer = ctx.renderer;
  RW.texManifest = await getJSON(TURL + 'manifest.json');
  await loadSky(ctx);
}
async function loadSky(ctx) {
  const m = RW.texManifest.hdri;
  try {
    const hdr = await new RGBELoader().loadAsync(TURL + m.env);
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const pm = new THREE.PMREMGenerator(renderer);
    RW.envMap = pm.fromEquirectangular(hdr).texture;
    hdr.dispose(); pm.dispose();
  } catch (e) { console.warn('HDRI', e); }
  RW.skyTexture = await texLoader.loadAsync(TURL + m.background);
  RW.skyTexture.colorSpace = THREE.SRGBColorSpace;
  RW.skyTexture.mapping = THREE.EquirectangularReflectionMapping;
}

RW.extractModel = g => extractModel(g);
// los propmodel op aanvraag (gedeeld, gecachet): interieurs laden hun inrichting pas als je in de buurt komt
const modelPromises = {};
RW.loadModel = id => RW.models?.[id] ? Promise.resolve(RW.models[id]) : (modelPromises[id] = modelPromises[id] ||
  gltf.loadAsync(MURL + id + '.glb').then(g => (RW.models[id] = extractModel(g))).catch(e => { console.warn('model', id, e); return null; }));
function extractModel(g) {
  const geos = [], mats = [];
  g.scene.updateMatrixWorld(true);
  g.scene.traverse(o => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone();
    for (const k of Object.keys(geo.attributes)) {
      if (!['position', 'normal', 'uv'].includes(k)) { geo.deleteAttribute(k); continue; }
      const at = geo.attributes[k]; // gekwantiseerd (Int16/Uint16, genormaliseerd) → Float32, zodat alles samengevoegd kan worden
      if (at.isInterleavedBufferAttribute || !(at.array instanceof Float32Array) || at.normalized) {
        const f = new Float32Array(at.count * at.itemSize), get = ['getX', 'getY', 'getZ', 'getW'];
        for (let i = 0; i < at.count; i++) for (let c = 0; c < at.itemSize; c++) f[i * at.itemSize + c] = at[get[c]](i);
        geo.setAttribute(k, new THREE.BufferAttribute(f, at.itemSize));
      }
    }
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    geo.applyMatrix4(o.matrixWorld);
    geos.push(geo); mats.push(o.material);
  });
  // alles naar één geometrie met groepen; materialen houden
  const merged = mergeGeometries(geos.map(gg => gg.index ? gg.toNonIndexed() : gg), true);
  merged.computeBoundingBox();
  const bb = merged.boundingBox;
  merged.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
  for (const m of mats) {
    m.envMapIntensity = .6;
    // alleen uv (kanaal 0) blijft bewaard: textures die naar uv1/uv2 wijzen omzetten (anders shaderfout)
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap']) if (m[k]) m[k].channel = 0;
  }
  return {geometry: merged, materials: mats.length === 1 ? mats[0] : mats, height: bb.max.y - bb.min.y};
}

// gekwantiseerde (meshopt/quantize) geometrie → float32 wereldcoördinaten
const _v = new THREE.Vector3(), _nm = new THREE.Matrix3();
function bakeWorld(geo, matrix) {
  const p = geo.attributes.position, pos = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i).applyMatrix4(matrix); pos[i * 3] = _v.x; pos[i * 3 + 1] = _v.y; pos[i * 3 + 2] = _v.z; }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const n = geo.attributes.normal;
  if (n) {
    _nm.getNormalMatrix(matrix);
    const nor = new Float32Array(n.count * 3);
    for (let i = 0; i < n.count; i++) { _v.fromBufferAttribute(n, i).applyMatrix3(_nm).normalize(); nor[i * 3] = _v.x; nor[i * 3 + 1] = _v.y; nor[i * 3 + 2] = _v.z; }
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  }
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  return geo;
}
// fotogrammetrie-gevels hebben belichting ingebakken: een deel van de textuur als 'eigen licht'
const facadeMats = [];
const facadeGlow = {value: .42};
const facadeNight = {value: 0};
// k = ingebakken daglicht-glow; night = 0 (dag) … 1 (nacht) voor verlichte ramen in glasvlakken
let lastFacadeGlow = NaN, lastFacadeNight = NaN;
RW.setFacadeGlow = (k, night = 0) => {
  if (k === lastFacadeGlow && night === lastFacadeNight) return;
  lastFacadeGlow = k; lastFacadeNight = night;
  facadeGlow.value = k; facadeNight.value = night;
  for (const m of facadeMats) m.emissiveIntensity = k;
};
// Fotogevel-materiaal. De luchtfoto-texturen van glazen torens (De Rotterdam, Maastoren, ...) zijn
// bijna zwart: het glas weerspiegelde de lucht boven de camera. Donkere texels op steile wanden
// worden daarom als glas behandeld: lage ruwheid, hoge spiegelreflectie (vliesgevelcoating ~25%)
// en geen ingebakken 'eigen licht'. Lichte texels houden hun fotokleur. Daken blijven mat.
function facadeMaterial(map, kind) {
  const isBuildings = kind !== 'bridges';
  const mat = new THREE.MeshStandardMaterial({map, emissiveMap: map, emissive: isBuildings ? 0xffffff : 0xb4b4b4, emissiveIntensity: .42, color: isBuildings ? 0xf2f2f2 : 0xc8c8c8, roughness: isBuildings ? .86 : .55, metalness: 0, envMapIntensity: .55});
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, {facadeGlow, facadeNight, facadeWindow: {value: isBuildings ? 1 : 0}});
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWallY; varying vec3 vFacW; varying vec3 vFacN;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvWallY = normalize(mat3(modelMatrix) * objectNormal).y; vFacN = normalize(mat3(modelMatrix) * objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFacW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying float vWallY; varying vec3 vFacW; varying vec3 vFacN;
        uniform float facadeGlow, facadeNight, facadeWindow;
        float glassK;
        float fHash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float lumF = dot(diffuseColor.rgb, vec3(.299, .587, .114));
        glassK = smoothstep(.17, .05, lumF) * (1. - smoothstep(.45, .75, abs(vWallY)));
        // vliesgevelraster in wereldruimte (1,75 m traveeën, 3,6 m verdiepingen): geeft de platte
        // spiegelvlakken echte kozijnen, paneelvariaties en 's nachts verlichte ramen. Alleen op
        // gebouwen; bruggen/staalconstructies houden hun fotomateriaal zonder verzonnen ramen.
        vec3 wN = normalize(vFacN);
        vec2 tang = normalize(vec2(-wN.z, wN.x) + vec2(1e-4));
        float uF = dot(vFacW.xz, tang) / 1.75, vF = vFacW.y / 3.6;
        float aaU = max(fwidth(uF), 1e-4), aaV = max(fwidth(vF), 1e-4);
        float fu = fract(uF), fv = fract(vF);
        float paneU = smoothstep(0., aaU * 2.6, min(fu, 1. - fu));
        float paneV = smoothstep(0., aaV * 2.2, min(fv, 1. - fv));
        float pane = mix(1., paneU * mix(1., paneV, .68), facadeWindow);
        float paneVar = .78 + .4 * fHash(floor(vec2(uF, vF)) + 3.7) * facadeWindow + .22 * (1. - facadeWindow);
        vec3 glassCol = mix(diffuseColor.rgb * .55 + vec3(.012, .022, .03), vec3(.02, .028, .034), .55) * paneVar;
        // lichte texels op donkere plekken niet zwart laten worden, glas krijgt een koele diepe tint
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * .72 + vec3(.025, .034, .042), glassK * .55);
        diffuseColor.rgb = mix(diffuseColor.rgb, glassCol, glassK * .9);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.14, .146, .15) * paneVar, glassK * (1. - pane) * .86 * facadeWindow);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, .08, glassK * pane);
        roughnessFactor = mix(roughnessFactor, .55, glassK * (1. - pane) * facadeWindow);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance *= 1. - glassK * .82 * facadeWindow;
        float winLit = step(fHash(floor(vec2(uF, vF)) + 7.3), .34);
        vec3 winGlow = vec3(1., .88, .67) * winLit * glassK * pane * smoothstep(.2, .85, facadeNight) * 1.15 * facadeWindow;
        totalEmissiveRadiance += winGlow;`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = mix(material.specularColor, vec3(.15, .18, .2), glassK);\nmaterial.specularF90 = 1.;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= 1. + glassK * .55 * mix(1., facadeWindow, .8);');
  };
  mat.customProgramCacheKey = () => 'facade-glass-v2';
  return mat;
}

/* ---------------- gebouw- en brugchunks ---------------- */
const roofMatFlat = () => pbr('roof_flat', {color: 0x8f8b84, size: 4, anti: 'tone'});
const plainWallMat = () => pbr('concrete', {color: 0x8e8b85, size: 3, anti: 'tone'});
async function loadBuildingChunk(kind, info, ch) {
  const emcZones = kind === 'buildings' ? RW.emcZones : null;
  const g = await gltf.loadAsync(`${WURL}${kind}/${info.key}.glb`);
  g.scene.updateMatrixWorld(true);
  const list = [];
  g.scene.traverse(o => { if (o.isMesh) list.push(o); });
  const root = new THREE.Group();
  for (const src of list) {
    const baked = bakeWorld(src.geometry, src.matrixWorld);
    if (emcZones?.length) RW.stats.emcCulled += cullGeometry(baked, emcZones);   // Erasmus MC: eigen replica i.p.v. fotomodel (emc.js)
    if (kind === 'buildings' && RW.pleinZones?.length) RW.stats.pleinCulled = (RW.stats.pleinCulled || 0) + cullGeometry(baked, RW.pleinZones);
    if (kind === 'bridges' && RW.erasmusAxis) RW.stats.erasmusCulled = (RW.stats.erasmusCulled || 0) + cullErasmusModel(baked);
    if (kind === 'buildings' && RW.erasmusAxis) {
      const conc = splitErasmusBuildings(baked);
      if (conc) { const cm = new THREE.Mesh(conc, pbr('granite', {color: 0x898781, size: 2.2, env: .45, anti: 'tone'})); cm.castShadow = cm.receiveShadow = true; cm.matrixAutoUpdate = false; root.add(cm); }
    }
    if (kind === 'bridges' && RW.erasmusAxis && src.material?.map) {
      const conc = splitErasmusPiers(baked);
      if (conc) { const cm = new THREE.Mesh(conc, pbr('granite', {color: 0x898781, size: 2.2, env: .45, anti: 'tone'})); cm.castShadow = cm.receiveShadow = true; cm.matrixAutoUpdate = false; root.add(cm); }
    }
    // begaanbare interieurs: fotomodel binnen de ruimte (tot net boven het plafond) weghalen
    // nagebouwde landmarks (kubus.js): fotomodel boven y0 binnen de contour weg
    if (kind === 'buildings' && RW.landmarkCuts?.length) for (const L of RW.landmarkCuts) cullGeometryBy(baked, (x, y, z) => y > L.y0 && inZones(x, z, L.zones));
    if (kind === 'buildings' && RW.interiors.length) cullGeometryBy(baked, (x, y, z) => { const I = RW.interiorAt(x, z, -.8); return !!I && y < I.ceil + .4; });
    // nagebouwde panden (structures.js): fotomodel binnen de footprint weghalen
    if (kind === 'buildings' && RW.structures.list.length) RW.stats.structCulled = (RW.stats.structCulled || 0) + cullGeometryBy(baked, (x, y, z) => RW.structures.culls(x, y, z));
    // panden met een nieuwe gevel (facades.js): fotomodel binnen de voetafdruk weghalen
    if (kind === 'buildings' && RW.facadeMask) RW.stats.facadeCulled = (RW.stats.facadeCulled || 0) + cullGeometryBy(baked, (x, y, z) => RW.facadeMask(x, z));
    if (!(baked.index ? baked.index.count : baked.attributes.position.count)) continue;
    const o = new THREE.Mesh(baked, src.material);
    o.matrixAutoUpdate = false;
    root.add(o);
    o.castShadow = true; o.receiveShadow = true;
    const m = o.material;
    if (m.map) {
      m.map.anisotropy = aniso;
      const mat = facadeMaterial(m.map, kind);
      facadeMats.push(mat);
      o.material = mat;
      if (info.hi) { ch.bld.push({mesh: o, mat, lo: m.map, hiUrl: `${WURL}${kind}/${info.hi}`, hi: null}); }
    } else {
      // effen delen: daken (naar boven) krijgen dakbedekking, wanden beton
      const geo = o.geometry;
      if (geo.attributes.color) geo.deleteAttribute('color');
      if (kind === 'bridges') {
        // brugdekken: bovenvlakken per BGT-oppervlakteklasse (asfalt, stoep, fietspad), zijkanten beton/staal
        splitBridge(geo);
        worldUV(geo, 3);
        o.material = bridgeMaterials();
      } else {
        splitByNormal(geo);
        worldUV(geo, 3);
        o.material = [roofMatFlat(), plainWallMat()];
      }
    }
  }
  scene.add(root);
  root.updateMatrixWorld(true);
  RW.stats.buildings++;
}
// Gevelchunk (3D BAG): muren met de procedurele gevelshader, daken met de gemeten dakkleur.
// Dezelfde uitsnijzones als bij het fotomodel gelden ook hier (eigen replica's en begaanbare panden gaan voor).
async function loadFacadeChunk(info) {
  const g = await gltf.loadAsync(`${WURL}facades/${info.key}.glb`);
  g.scene.updateMatrixWorld(true);
  const root = new THREE.Group(); root.name = 'gevels ' + info.key;
  const list = [];
  g.scene.traverse(o => { if (o.isMesh) list.push(o); });
  for (const src of list) {
    const geo = bakeWorld(src.geometry, src.matrixWorld);
    if (RW.emcZones?.length) cullGeometry(geo, RW.emcZones);
    if (RW.pleinZones?.length) cullGeometry(geo, RW.pleinZones);
    // winkels (shops.js) niet: daar snijdt de gevelshader alleen de pui weg, de rest van het pand blijft staan
    if (RW.interiors.length) cullGeometryBy(geo, (x, y, z) => { const I = RW.interiorAt(x, z, -.8); return !!I && !I.shop && y < I.ceil + .4; });
    if (RW.structures.list.length) cullGeometryBy(geo, (x, y, z) => RW.structures.culls(x, y, z));
    if (!(geo.index ? geo.index.count : geo.attributes.position.count)) continue;
    const walls = src.name === 'walls' || src.parent?.name === 'walls' || !!geo.attributes._fa;
    const m = new THREE.Mesh(geo, walls ? bagFacadeMaterial() : facadeRoofMaterial());
    m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false;
    root.add(m);
  }
  scene.add(root);
  root.updateMatrixWorld(true);
  RW.stats.facades = (RW.stats.facades || 0) + 1;
}
// Erasmusbrug: pyloon, tuien en dekranden in het lichtblauw van de brug; overige kunstwerken in beton
const ERASMUS = {cx: -64, cz: -93, ax: .8106, az: .5856, len: 330, half: 26};
RW.erasmus = ERASMUS;
function nearErasmus(x, z) {
  const dx = x - ERASMUS.cx, dz = z - ERASMUS.cz, t = dx * ERASMUS.ax + dz * ERASMUS.az, o = -dx * ERASMUS.az + dz * ERASMUS.ax;
  return t > -300 && t < ERASMUS.len + 80 && Math.abs(o) < 40;
}
let bridgeMats = null;
function bridgeMaterials() {
  if (bridgeMats) return bridgeMats;
  bridgeMats = [
    pbr('asphalt', {color: 0x6f6f6f, size: 6, normal: 1}),                 // 0 rijbaan
    pbr('stoep', {color: 0xa2a6c9, size: 1.2, anti: 'tone'}),             // 1 stoep/plein
    pbr('asphalt_clean', {color: 0x9a4436, size: 5, normal: .8}),          // 2 fietspad (rood)
    pbr('concrete', {color: 0x86847e, size: 3, env: .5, anti: 'tone'}),     // 3 beton (zijkanten, landhoofden)
    new THREE.MeshStandardMaterial({color: 0xa9c3d3, roughness: .38, metalness: .35, envMapIntensity: .9}), // 4 Erasmus-lichtblauw staal
    pbr('concrete', {color: 0x8e8c86, size: 3, env: .5}),                  // 5 beton boven (water/overig)
  ];
  return bridgeMats;
}
function splitBridge(geo) {
  const idx = geo.index ? geo.index.array : null, n = geo.attributes.normal, p = geo.attributes.position;
  const tri = idx ? idx.length / 3 : p.count / 3;
  const lists = [[], [], [], [], [], []];
  for (let t = 0; t < tri; t++) {
    const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
    const ny = (n.getY(a) + n.getY(b) + n.getY(c)) / 3;
    const cx = (p.getX(a) + p.getX(b) + p.getX(c)) / 3, cz = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3, cy = (p.getY(a) + p.getY(b) + p.getY(c)) / 3;
    const er = nearErasmus(cx, cz);
    let k;
    if (ny > .7) {
      const sc = RW.surf(cx, cz);
      k = sc === SURF.ASPHALT ? 0 : sc === SURF.BIKE ? 2 : (sc === SURF.TILES || sc === SURF.PAVING || sc === SURF.KLINKER) ? 1 : 5;
      // hoge vlakken (pyloon-top, tuien) horen niet bij het dek
      if (er && cy > RW.deckAt(cx, cz) + 2.5) k = 4;
    } else k = er && cy > RW.deckAt(cx, cz) + .8 ? 4 : 3;
    lists[k].push(a, b, c);
  }
  const total = lists.reduce((s, l) => s + l.length, 0);
  const all = new (p.count > 65535 ? Uint32Array : Uint16Array)(total);
  geo.clearGroups();
  let off = 0;
  lists.forEach((l, k) => { all.set(l, off); if (l.length) geo.addGroup(off, l.length, k); off += l.length; });
  geo.setIndex(new THREE.BufferAttribute(all, 1));
}
function splitByNormal(geo) {
  const idx = geo.index ? geo.index.array : null, n = geo.attributes.normal, p = geo.attributes.position;
  const tri = idx ? idx.length / 3 : p.count / 3;
  const up = [], side = [];
  for (let t = 0; t < tri; t++) {
    const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
    const ny = (n.getY(a) + n.getY(b) + n.getY(c)) / 3;
    (ny > .55 ? up : side).push(a, b, c);
  }
  const all = new (p.count > 65535 ? Uint32Array : Uint16Array)(up.length + side.length);
  all.set(up, 0); all.set(side, up.length);
  geo.setIndex(new THREE.BufferAttribute(all, 1));
  geo.clearGroups();
  geo.addGroup(0, up.length, 0);
  geo.addGroup(up.length, side.length, 1);
}

/* ---------------- verre grond (kaartbeeld op hoogteraster) ---------------- */
let farMat = null;
function buildFarTerrain(nx, nz) {
  const tex = new THREE.Texture(RW.mapImage);
  tex.needsUpdate = true; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso;
  farMat = new THREE.MeshStandardMaterial({map: tex, color: 0xb8b4ad, roughness: .95, envMapIntensity: .3});
  const CS = RW.chunkSize, STEP = 6.25, N = Math.round(CS / STEP);
  const W = T.width * T.cell, H = T.height * T.cell;
  for (const ch of RW.chunks.values()) {
    const x0 = T.x0 + ch.cx * CS, z0 = T.z0 + ch.cz * CS;
    const pos = new Float32Array((N + 1) * (N + 1) * 3), uv = new Float32Array((N + 1) * (N + 1) * 2);
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const x = x0 + i * STEP, z = z0 + j * STEP, k = j * (N + 1) + i;
      let y = RW.groundAt(x, z);
      if (RW.water(x, z)) y = RW.waterLevel;
      pos[k * 3] = x; pos[k * 3 + 1] = y - .08; pos[k * 3 + 2] = z;
      uv[k * 2] = (x - T.x0) / W; uv[k * 2 + 1] = 1 - (z - T.z0) / H;
    }
    const index = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
      index.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, farMat);
    m.receiveShadow = true;
    scene.add(m);
    ch.far = m;
  }
}

/* ---------------- grond-chunks (streaming) ---------------- */
// landhoofden Erasmusbrug: {s,o,y} als (x,z) op een landhoofd ligt (buiten het dek), anders null
RW.erasmusAbut = (x, z) => {
  const A = RW.erasmusAxis;
  if (!A?.abut) return null;
  if (!A.box) {
    A.box = [1e9, 1e9, -1e9, -1e9];
    for (const p of A.st) { A.box[0] = Math.min(A.box[0], p.x); A.box[1] = Math.min(A.box[1], p.z); A.box[2] = Math.max(A.box[2], p.x); A.box[3] = Math.max(A.box[3], p.z); }
  }
  if (x < A.box[0] - 20 || z < A.box[1] - 20 || x > A.box[2] + 20 || z > A.box[3] + 20) return null;
  const L = locate(A.st, x, z);
  if (Math.abs(L.o) > HALF_WIDTH || Math.abs(L.along) > 3) return null;
  if (L.s > A.abut.sFirst - 1 && L.s < A.sTo + 1) return null;
  return {s: L.s, o: L.o, y: A.abut.yAt(L.s) + (Math.abs(L.o) > 10.9 ? .12 : 0)};
};
// op het zuidelijke landhoofd onder het schone dwarsprofiel van bridgedeck.js (tussen dek en Wilhelminaplein)?
RW.erasmusLand = (x, z) => {
  const E = RW.erasmusAbut(x, z);
  return !!E && E.s > RW.erasmusAxis.sTo - .5 && E.s < RW.erasmusAxis.abut.sEnd;
};
function flattenAbutments(geo) {
  const pos = geo.attributes.position;
  let n = 0;
  for (let i = 0; i < pos.count; i++) {
    const E = RW.erasmusAbut(pos.getX(i), pos.getZ(i));
    if (!E || Math.abs(pos.getY(i) - E.y) > 4) continue;
    pos.setY(i, E.y); n++;
  }
  if (n) { pos.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere(); }
  return n;
}
// grondvlakken op cellen van RW.surfFix met een andere klasse eruit halen; geeft [[klasse, geometrie], …]
function reclassGround(geo, cls) {
  const pos = geo.attributes.position, idx = geo.index, get = idx ? (i => idx.getX(i)) : (i => i);
  const by = new Map(), take = new Set();
  cullGeometryBy(geo, (x, y, z, t) => {
    const ci = cellI(x), cj = cellJ(z);
    if (!inGrid(ci, cj)) return false;
    const k = cj * T.width + ci;
    // zuidelijk landhoofd: klasse uit het dwarsprofiel (BGT legt daar ook fietspadstukken op de rijbaan)
    const E = RW.erasmusAbut(x, z);
    let nc = surf[k];
    if (E && E.s > RW.erasmusAxis.sTo) { const ao = Math.abs(E.o); nc = ao < 9.6 ? SURF.ASPHALT : ao < 10.9 ? SURF.PAVING : ao < 13.1 ? SURF.BIKE : SURF.TILES; } else if (!RW.surfFix.has(k)) return false;
    if (nc === cls) return false;
    if (!by.has(nc)) by.set(nc, []);
    const arr = by.get(nc);
    for (let q = 0; q < 3; q++) { const v = get(t * 3 + q); arr.push(pos.getX(v), pos.getY(v), pos.getZ(v)); }
    take.add(t);
    return false;
  });
  if (!take.size) return [];
  cullGeometryBy(geo, (x, y, z, t) => take.has(t));
  return [...by].map(([c, arr]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    g.computeVertexNormals();
    return [c, g];
  });
}
// Zwaarste deel van het streamen (geometrie bakken, meubilair/puien bouwen, in de scène zetten):
// dit doet de browser op de hoofdthread. Daarom bouwen we hooguit één chunk per korte tijd af,
// zodat er geen frame is waarin drie chunks tegelijk verwerkt en geüpload worden.
function finalizeGroundChunk(ch, g) {
  if (ch.gState !== 1) return;
  try {
    const group = new THREE.Group();
    g.scene.updateMatrixWorld(true);
    const list = [];
    g.scene.traverse(o => { if (o.isMesh) list.push(o); });
    for (const o of list) {
      const cls = +(o.material.name || 's6').slice(1);
      const mat = surfaceMaterial(cls);
      const geo = bakeWorld(o.geometry, o.matrixWorld);
      if (RW.erasmusAxis && Math.hypot(ch.x - RW.erasmusAxis.st[RW.erasmusAxis.iFrom].x, ch.z - RW.erasmusAxis.st[RW.erasmusAxis.iFrom].z) < 900) { if (cls === SURF.WALL) clampErasmusWalls(geo); else if (cls !== SURF.WATER) RW.stats.erasmusAbut = (RW.stats.erasmusAbut || 0) + flattenAbutments(geo); RW.stats.erasmusGround = (RW.stats.erasmusGround || 0) + cullErasmusGround(geo); }
      // landhoofd Erasmusbrug: vlakken naar de klasse van het gecorrigeerde oppervlakteraster
      if (RW.surfFix?.size && (cls === SURF.PAVING || cls === SURF.TILES || cls === SURF.KLINKER || cls === SURF.BIKE || cls === SURF.ASPHALT)) {
        for (const [ncls, part] of reclassGround(geo, cls)) {
          const pm = surfaceMaterial(ncls);
          worldUV(part, pm.userData.tileSize || 2);
          const pmesh = new THREE.Mesh(part, pm); pmesh.receiveShadow = true; pmesh.matrixAutoUpdate = false; group.add(pmesh);
        }
      }
      worldUV(geo, cls === SURF.WATER ? 1 : (mat.userData.tileSize || 2)); // water: UV in meters (golfschaal via repeat)
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      mesh.castShadow = cls === SURF.CURB || cls === SURF.WALL;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      o.material.dispose?.();
    }
    // straatmeubilair voor dit vak
    const props = buildProps(ch, RW);
    if (props) group.add(props);
    // winkelpuien op straatniveau
    try { const sf = buildStorefronts(ch, RW); if (sf) group.add(sf); } catch (e) { console.warn('winkelpuien', ch.key, e); }
    scene.add(group);
    ch.ground = group; ch.gState = 2;
    // verre grond blijft als vangnet onder het detail (gaten in de BGT-vlakken), iets verzonken
    if (ch.far) { ch.far.position.y = -.45; ch.far.updateMatrix(); }
    RW.stats.ground++;
  } catch (e) {
    console.warn('grond', ch.key, e);
    ch.gState = 0;
  }
}
async function fetchGroundChunk(ch, queue = false) {
  ch.gState = 1;
  try {
    const g = await gltf.loadAsync(`${WURL}ground/${ch.groundFile}`);
    if (ch.gState !== 1) return; // intussen weer verwijderd
    if (queue) groundReady.push({ch, g});
    else finalizeGroundChunk(ch, g);
  } catch (e) {
    console.warn('grond', ch.key, e);
    if (ch.gState === 1) ch.gState = 0;
  }
}
async function loadGroundChunk(ch) { return fetchGroundChunk(ch, false); }
function unloadGroundChunk(ch) {
  for(const site of ch.services||[])services.delete(site);
  ch.services=null;
  if (ch.ground) {
    scene.remove(ch.ground);
    ch.ground.traverse(o => {
      if (o.isMesh || o.isInstancedMesh) {
        o.geometry.dispose();
        if (o.userData.ownMaterial) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
      }
    });
    ch.ground = null;
    RW.stats.ground--;
  }
  ch.gState = 0;
  if (ch.far) { ch.far.position.y = 0; ch.far.updateMatrix(); }
}

/* ---------------- per frame ---------------- */
let checkT = 0, loading = 0;
const GROUND_IN = 430, GROUND_OUT = 560, HI_IN = 360, HI_OUT = 480;
const GROUND_MAX_OUTSTANDING = 4, GROUND_FINALIZE_INTERVAL = .04;
const HI_MAX_INFLIGHT = 3, HI_APPLY_INTERVAL = .04;
const groundReady = [];      // gltf geladen, wacht op verwerking op de hoofdthread
const hiQueue = [], hiReady = [];
let groundFinalizeT = 0, hiInFlight = 0, hiApplyT = 0;
function dropGroundReady(ch) {
  for (let i = groundReady.length - 1; i >= 0; i--) if (groundReady[i].ch === ch) groundReady.splice(i, 1);
}
function cancelHi(ch) {
  ch.hiGen = (ch.hiGen || 0) + 1;
  for (let i = hiQueue.length - 1; i >= 0; i--) if (hiQueue[i].ch === ch) hiQueue.splice(i, 1);
  for (let i = hiReady.length - 1; i >= 0; i--) if (hiReady[i].ch === ch) { hiReady[i].tex.dispose?.(); hiReady.splice(i, 1); }
}
function pumpGround(dt) {
  groundFinalizeT -= dt;
  if (groundFinalizeT > 0 || !groundReady.length) return;
  groundFinalizeT = GROUND_FINALIZE_INTERVAL;
  const item = groundReady.shift();
  if (item.ch.gState === 1) finalizeGroundChunk(item.ch, item.g);
}
function pumpHi(dt) {
  while (hiInFlight < HI_MAX_INFLIGHT && hiQueue.length) {
    const item = hiQueue.shift();
    if (item.ch.hiState !== 1 || item.ch.hiGen !== item.gen || item.b.hi) continue;
    hiInFlight++;
    texLoader.load(item.b.hiUrl, tex => {
      hiInFlight--;
      if (item.ch.hiState !== 1 || item.ch.hiGen !== item.gen || item.b.hi) { tex.dispose?.(); return; }
      tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso;
      hiReady.push({...item, tex});
    }, undefined, () => { hiInFlight--; });
  }
  hiApplyT -= dt;
  if (hiApplyT > 0 || !hiReady.length) return;
  hiApplyT = HI_APPLY_INTERVAL;
  while (hiReady.length) {
    const item = hiReady.shift();
    if (item.ch.hiState !== 1 || item.ch.hiGen !== item.gen || item.b.hi) { item.tex.dispose?.(); continue; }
    // alleen de texture wisselen; het materiaal krijgt geen needsUpdate (voorkomt shader-hercompilatie)
    item.b.hi = item.tex; item.b.mat.map = item.tex; RW.stats.hiTex++;
    break;
  }
}
export function updateRealWorld(camera, dt, t, night = 0) {
  if (!RW.ready) return;
  updatePropsNight(night, dt);
  updateStorefrontsNight(night);
  updateShops(scene, camera, dt, night);
  setKubusNight(night);
  if (waterMat) {
    const u = waterMat.userData.u, su = skyMat.uniforms;
    u.wTime.value = t;
    if (u.wSky.value !== RW.skyTexture) u.wSky.value = RW.skyTexture || null;
    u.wSkyRot.value = su.rot.value;
    u.wTint.value.copy(su.tint.value);
    u.wHaze.value.copy(su.haze.value);
    u.wSunDir.value.copy(su.sunDir.value);
    u.wSunCol.value.copy(su.sunCol.value);
    u.wNight.value = su.night.value;
  }
  // streaming gefaseerd afwerken: hooguit één zware chunk/textuur per interval, niet allemaal in hetzelfde frame
  pumpHi(dt); pumpGround(dt);
  checkT -= dt;
  if (checkT > 0) return;
  checkT = .25;
  const cx = camera.position.x, cz = camera.position.z;
  // Streamingstralen schalen mee met het prestatieprofiel (lage profielen laden minder ver)
  const stream = Math.max(.55, Math.min(1, RW.streamScale ?? 1));
  const groundIn = GROUND_IN * stream, groundOut = GROUND_OUT * stream, hiIn = HI_IN * stream, hiOut = HI_OUT * stream;
  const want = [];
  for (const ch of RW.chunks.values()) {
    const d = Math.hypot(ch.x - cx, ch.z - cz) - RW.chunkSize * .5;
    if (ch.groundFile) {
      if (d < groundIn && ch.gState === 0) want.push([d, ch]);
      else if (d > groundOut && ch.gState === 2) unloadGroundChunk(ch);
      else if (d > groundOut && ch.gState === 1) { ch.gState = 0; dropGroundReady(ch); }
    }
    // scherpe gevelatlas
    if (ch.bld.length) {
      if (d < hiIn && ch.hiState === 0) {
        ch.hiState = 1; ch.hiGen = (ch.hiGen || 0) + 1;
        const gen = ch.hiGen;
        for (const b of ch.bld) if (!b.hi) hiQueue.push({ch, b, gen});
      } else if (d > hiOut && ch.hiState === 1) {
        ch.hiState = 0; cancelHi(ch);
        for (const b of ch.bld) if (b.hi) { b.mat.map = b.lo; b.hi.dispose(); b.hi = null; RW.stats.hiTex--; }
      }
    }
  }
  want.sort((a, b) => a[0] - b[0]);
  // openstaand streamwerk (testhaak: visuele QA wacht tot dit 0 is)
  RW.stats.pending = loading + groundReady.length + want.length + hiQueue.length + hiInFlight + hiReady.length + (SHOPS.pending || 0);
  for (const [, ch] of want) {
    if (loading >= 3 || loading + groundReady.length >= GROUND_MAX_OUTSTANDING) break;
    loading++;
    fetchGroundChunk(ch, true).finally(() => loading--);
  }
}
// wacht tot de grond rond een punt geladen is (start van het spel)
export async function preloadAround(x, z, r = 300) {
  const list = [...RW.chunks.values()].filter(ch => ch.groundFile && Math.hypot(ch.x - x, ch.z - z) < r + RW.chunkSize * .5);
  await Promise.all(list.map(ch => ch.gState === 0 ? loadGroundChunk(ch) : null));
}
