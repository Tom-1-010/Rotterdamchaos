// 3D-topografie (3D BGT van Rotterdam) -> grond-chunks, stoepranden, hoogtekaart, watermasker,
// gebouwcontouren (botsing) en een kaartbeeld voor de (mini)kaart.
//
//   node tools/worldgen/topo-build.mjs
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {Document, NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS, EXTMeshoptCompression} from '@gltf-transform/extensions';
import {weld, reorder, quantize, prune} from '@gltf-transform/functions';
import {MeshoptEncoder} from 'meshoptimizer';
import {crawlTileset} from './tiles-crawl.mjs';
import {fetchCached, pool} from './fetch.mjs';
import {parseTile} from './b3dm.mjs';
import {CONFIG, AREA, OUT, ensureDir} from './geo.mjs';

const CS = CONFIG.chunkSize;
const outDir = ensureDir(path.join(OUT, 'ground'));
const CELL = 2;                 // hoogtekaart-resolutie (m)
const CURB = 0.12;              // stoephoogte (m)

// Materiaalklassen (zelfde volgorde als in src/world/realworld.js)
export const SURF = {ASPHALT: 0, KLINKER: 1, TILES: 2, BIKE: 3, GRASS: 4, PLANT: 5, PAVING: 6, RAIL: 7, WATER: 8, WALL: 9, SAND: 10, BUILDING: 11, SKIP: 12};
const RAISED = new Set([SURF.TILES, SURF.GRASS, SURF.PLANT, SURF.PAVING, SURF.SAND]);
const ROADLVL = new Set([SURF.ASPHALT, SURF.KLINKER, SURF.BIKE, SURF.RAIL]);

function classify(a) {
  const K = (a.KLASSE || '').toLowerCase(), F = (a.FUNCTIE || '').toLowerCase(), V = (a.FYSIEKVK || '').toLowerCase();
  const open = V.includes('open'), closed = V.includes('gesloten');
  if (['rivier', 'watervlakte', 'waterloop', 'zee', 'greppel', 'bassin'].some(s => K.includes(s))) return K === 'bassin' ? SURF.SKIP : SURF.WATER;
  if (['hoofdgebouw', 'bijgebouw', 'bebouwing', 'overig bouwwerk'].includes(K)) return SURF.BUILDING;
  if (K === 'overkapping' || K === 'toegangstrap') return SURF.SKIP;
  if (['muurvlak', 'kademuur', 'pijler overbrugging', 'sloof', 'sluis', 'perron', 'damwand', 'walbescherming', 'steiger'].some(s => K.includes(s))) return SURF.WALL;
  if (K.includes('rijwielpad') || F.includes('fietspad')) return SURF.BIKE;
  if (K.includes('spoorbaan') || (K.includes('ov baan') && V.includes('half'))) return SURF.RAIL;
  if (K.includes('rijbaan') || K.includes('ov baan') || K.includes('overweg') || K.includes('parkeerplaats') || K.includes('woonerf') || K.includes('rooster'))
    return open ? SURF.KLINKER : SURF.ASPHALT;
  if (K.includes('voetpad') || K.includes('voetgangersgebied') || K.includes('verkeerseiland')) return SURF.TILES;
  if (K.includes('berm')) return V.includes('groen') ? SURF.GRASS : closed ? SURF.ASPHALT : SURF.PAVING;
  if (K.includes('zand')) return SURF.SAND;
  if (['gras', 'grasland', 'kunstgras', 'groenvoorziening'].some(s => K.includes(s))) return SURF.GRASS;
  if (['heester', 'plantenperk', 'struik', 'rozen', 'bosplantsoen', 'haag', 'onverhard', 'houtwal', 'loofbos', 'transitie', 'onbegroeid'].some(s => K.includes(s))) return SURF.PLANT;
  if (V.includes('groen')) return SURF.GRASS;
  return SURF.PAVING;
}

const W = Math.ceil((AREA.x[1] - AREA.x[0]) / CELL), H = Math.ceil((AREA.z[1] - AREA.z[0]) / CELL);
const ground = new Float32Array(W * H).fill(NaN);   // laagste begaanbare oppervlak
const deck = new Float32Array(W * H).fill(NaN);     // hoger oppervlak (brugdek), anders NaN
const water = new Uint8Array(W * H);
const mapCls = new Uint8Array(W * H).fill(255);     // klasse voor kaartbeeld (bovenste)

function rasterTri(ax, ay, az, bx, by, bz, cx, cy, cz, fn) {
  const x0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - AREA.x[0]) / CELL)), x1 = Math.min(W - 1, Math.floor((Math.max(ax, bx, cx) - AREA.x[0]) / CELL));
  const z0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - AREA.z[0]) / CELL)), z1 = Math.min(H - 1, Math.floor((Math.max(az, bz, cz) - AREA.z[0]) / CELL));
  const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
  if (Math.abs(d) < 1e-9) return;
  for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
    const px = AREA.x[0] + (i + .5) * CELL, pz = AREA.z[0] + (j + .5) * CELL;
    const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / d;
    const l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / d;
    const l3 = 1 - l1 - l2;
    if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
    fn(j * W + i, l1 * ay + l2 * by + l3 * cy);
  }
}

const q = v => Math.round(v * 100);
const ekey = (x1, z1, x2, z2) => {
  const a = q(x1) + ',' + q(z1), b = q(x2) + ',' + q(z2);
  return a < b ? a + '|' + b : b + '|' + a;
};

async function main() {
  const leaves = await crawlTileset(CONFIG.tilesets.topography);
  console.log(`[ground] ${leaves.length} tegels`);
  // verzamel driehoeken per klasse, met batch-id voor gebouwen
  const tris = [];      // {cls, p:[9], batch}
  await pool(leaves, 6, async (leaf) => {
    const buf = await fetchCached(leaf.url, {sub: 'tiles'});
    if (!buf) return;
    const tile = parseTile(buf);
    const bt = tile.batchTables[0] || {attributes: []};
    const ids = bt.id || [];
    for (const p of tile.prims) {
      for (let t = 0; t < p.index.length; t += 3) {
        const v = [p.index[t], p.index[t + 1], p.index[t + 2]];
        const b = p.batch ? p.batch[v[0]] : 0;
        const a = bt.attributes[b] || {};
        const cls = classify(a);
        if (cls === SURF.SKIP) continue;
        const P = [];
        let inside = false;
        for (const vi of v) {
          const x = p.position[vi * 3], y = p.position[vi * 3 + 1], z = p.position[vi * 3 + 2];
          P.push(x, y, z);
          if (x > AREA.x[0] - 5 && x < AREA.x[1] + 5 && z > AREA.z[0] - 5 && z < AREA.z[1] + 5) inside = true;
        }
        if (!inside) continue;
        tris.push({cls, p: P, id: ids[b] || b, wall: cls === SURF.WALL, park: (a.KLASSE || '').toLowerCase().includes('parkeerplaats')});
      }
    }
  });
  console.log(`[ground] ${tris.length} driehoeken`);

  // ----- stoepen ophogen + stoepranden -----
  // randen per klasse-groep tellen: een rand die precies één keer voorkomt in de verhoogde groep
  // en ook als rand in de wegniveau-groep voorkomt, wordt een stoeprand.
  const raisedEdges = new Map(), roadEdges = new Map();
  for (const t of tris) {
    const g = RAISED.has(t.cls) ? raisedEdges : ROADLVL.has(t.cls) ? roadEdges : null;
    if (!g) continue;
    const P = t.p;
    for (let e = 0; e < 3; e++) {
      const a = e * 3, b = ((e + 1) % 3) * 3;
      const k = ekey(P[a], P[a + 2], P[b], P[b + 2]);
      const cur = g.get(k);
      if (cur) cur.n++; else g.set(k, {n: 1, a: [P[a], P[a + 1], P[a + 2]], b: [P[b], P[b + 1], P[b + 2]], t});
    }
  }
  const curbs = [];
  for (const [k, r] of raisedEdges) {
    if (r.n !== 1) continue;
    const s = roadEdges.get(k);
    if (!s || s.n !== 1) continue;
    curbs.push(r);
  }
  for (const t of tris) if (RAISED.has(t.cls)) { t.p[1] += CURB; t.p[4] += CURB; t.p[7] += CURB; }
  console.log(`[ground] ${curbs.length} stoepranddelen`);

  // ----- raster: hoogte, water, kaart -----
  const walk = tris.filter(t => t.cls !== SURF.BUILDING && t.cls !== SURF.WALL);
  const all = [];
  for (const t of walk) {
    const P = t.p;
    if (t.cls === SURF.WATER) {
      rasterTri(P[0], P[1], P[2], P[3], P[4], P[5], P[6], P[7], P[8], (i) => { water[i] = 1; });
      continue;
    }
    rasterTri(P[0], P[1], P[2], P[3], P[4], P[5], P[6], P[7], P[8], (i, h) => all.push(i, h, t.cls));
  }
  // eerst laagste per cel, daarna alles >3 m daarboven als dek
  for (let k = 0; k < all.length; k += 3) {
    const i = all[k], h = all[k + 1];
    if (!(ground[i] <= h)) ground[i] = h;
  }
  for (let k = 0; k < all.length; k += 3) {
    const i = all[k], h = all[k + 1], c = all[k + 2];
    if (h > ground[i] + 3) { if (!(deck[i] >= h)) deck[i] = h; mapCls[i] = c; }
    else if (isNaN(deck[i]) && (mapCls[i] === 255 || h >= ground[i])) mapCls[i] = c;
  }
  // bruggen (aparte 3D-tileset): laagste naar boven gerichte vlak per cel = rijdek
  await rasterBridges();
  // gebouwen in het kaartbeeld
  for (const t of tris) if (t.cls === SURF.BUILDING) {
    const P = t.p;
    rasterTri(P[0], P[1], P[2], P[3], P[4], P[5], P[6], P[7], P[8], (i) => { mapCls[i] = SURF.BUILDING; });
  }
  // gaten vullen (iteratief gemiddelde van buren) zodat de grond overal gedefinieerd is
  fillHoles(ground);
  const wy = tris.filter(t => t.cls === SURF.WATER).map(t => (t.p[1] + t.p[4] + t.p[7]) / 3).sort((a, b) => a - b);
  const waterLevel = wy.length ? wy[Math.floor(wy.length / 2)] : 0.6;
  console.log(`[ground] waterpeil ~ ${waterLevel.toFixed(2)} m NAP`);

  await writeRasters(waterLevel);
  writeParking(tris);
  writeColliders(tris);
  await writeMap();
  await writeChunks(tris, curbs, waterLevel);
}

async function rasterBridges() {
  const leaves = await crawlTileset(CONFIG.tilesets.bridges);
  const top = new Float32Array(W * H).fill(NaN);
  let n = 0;
  for (const leaf of leaves) {
    const buf = await fetchCached(leaf.url, {sub: 'tiles'});
    if (!buf) continue;
    const tile = parseTile(buf);
    for (const p of tile.prims) for (let t = 0; t < p.index.length; t += 3) {
      const P = [];
      for (let k = 0; k < 3; k++) { const vi = p.index[t + k]; P.push(p.position[vi * 3], p.position[vi * 3 + 1], p.position[vi * 3 + 2]); }
      const ux = P[3] - P[0], uy = P[4] - P[1], uz = P[5] - P[2], vx = P[6] - P[0], vy = P[7] - P[1], vz = P[8] - P[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz);
      if (l < 1e-9 || Math.abs(ny / l) < 0.82) continue;   // alleen (bijna) horizontale vlakken
      rasterTri(P[0], P[1], P[2], P[3], P[4], P[5], P[6], P[7], P[8], (i, h) => {
        if (!(top[i] <= h)) top[i] = h;
      });
      n++;
    }
  }
  // Bruggen met beide winding-richtingen: het laagste horizontale vlak kan ook de onderkant zijn.
  // Neem daarom per cel het hoogste vlak binnen 1,6 m boven het laagste (dekdikte), niet de pyloontop.
  const top2 = new Float32Array(W * H).fill(NaN);
  for (const leaf of leaves) {
    const tile = parseTile(await fetchCached(leaf.url, {sub: 'tiles'}));
    for (const p of tile.prims) for (let t = 0; t < p.index.length; t += 3) {
      const P = [];
      for (let k = 0; k < 3; k++) { const vi = p.index[t + k]; P.push(p.position[vi * 3], p.position[vi * 3 + 1], p.position[vi * 3 + 2]); }
      const ux = P[3] - P[0], uy = P[4] - P[1], uz = P[5] - P[2], vx = P[6] - P[0], vy = P[7] - P[1], vz = P[8] - P[2];
      const ny = uz * vx - ux * vz, l = Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx);
      if (l < 1e-9 || Math.abs(ny / l) < 0.82) continue;
      rasterTri(P[0], P[1], P[2], P[3], P[4], P[5], P[6], P[7], P[8], (i, h) => {
        if (h <= top[i] + 1.6 && !(top2[i] >= h)) top2[i] = h;
      });
    }
  }
  let cells = 0;
  for (let i = 0; i < W * H; i++) {
    const h = top2[i];
    if (isNaN(h)) continue;
    const g = ground[i];
    if (!isNaN(g) && h < g + 0.3) { if (h > g) ground[i] = h; continue; } // brug ligt op maaiveld: wordt gewoon grond
    deck[i] = h; mapCls[i] = SURF.ASPHALT; cells++;
  }
  // kleine gaten in het dek dichten (leuningen/voegen)
  for (let pass = 0; pass < 2; pass++) {
    const nd = deck.slice();
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
      const k = j * W + i;
      if (!isNaN(deck[k])) continue;
      let s = 0, c = 0;
      for (const o of [1, -1, W, -W]) if (!isNaN(deck[k + o])) { s += deck[k + o]; c++; }
      if (c >= 3) { nd[k] = s / c; mapCls[k] = SURF.ASPHALT; }
    }
    deck.set(nd);
  }
  console.log(`[ground] bruggen: ${n} vlakken, ${cells} dekcellen`);
}

function fillHoles(arr) {
  let holes = 0;
  for (let i = 0; i < arr.length; i++) if (isNaN(arr[i])) holes++;
  let pass = 0;
  while (holes > 0 && pass < 400) {
    const next = arr.slice();
    holes = 0;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (!isNaN(arr[k])) continue;
      let s = 0, n = 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue;
        const v = arr[jj * W + ii];
        if (!isNaN(v)) { s += v; n++; }
      }
      if (n) next[k] = s / n; else holes++;
    }
    arr.set(next);
    pass++;
  }
  for (let i = 0; i < arr.length; i++) if (isNaN(arr[i])) arr[i] = 1;
}


async function writeRasters(waterLevel) {
  const enc = (h) => Math.max(0, Math.min(65535, Math.round((h + 50) * 100)));
  const a = Buffer.alloc(W * H * 4), b = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const g = enc(ground[i]);
    a[i * 4] = g >> 8; a[i * 4 + 1] = g & 255; a[i * 4 + 2] = water[i] ? 255 : 0; a[i * 4 + 3] = 255;
    const hasDeck = !isNaN(deck[i]);
    const d = hasDeck ? enc(deck[i]) : 0;
    b[i * 4] = d >> 8; b[i * 4 + 1] = d & 255; b[i * 4 + 2] = hasDeck ? 255 : 0; b[i * 4 + 3] = 255;
  }
  await sharp(a, {raw: {width: W, height: H, channels: 4}}).png({compressionLevel: 9}).toFile(path.join(OUT, 'heights.png'));
  await sharp(b, {raw: {width: W, height: H, channels: 4}}).png({compressionLevel: 9}).toFile(path.join(OUT, 'deck.png'));
  fs.writeFileSync(path.join(OUT, 'terrain.json'), JSON.stringify({cell: CELL, width: W, height: H, x0: AREA.x[0], z0: AREA.z[0], encoding: 'RG = (h+50)*100 cm, B = water/deck mask', waterLevel, curb: CURB}));
}

function writeColliders(tris) {
  // contouren van panden: randen die één keer voorkomen binnen hetzelfde pand
  const byId = new Map();
  for (const t of tris) {
    if (t.cls !== SURF.BUILDING) continue;
    let m = byId.get(t.id);
    if (!m) byId.set(t.id, m = new Map());
    const P = t.p;
    for (let e = 0; e < 3; e++) {
      const a = e * 3, b = ((e + 1) % 3) * 3;
      const k = ekey(P[a], P[a + 2], P[b], P[b + 2]);
      const cur = m.get(k);
      if (cur) cur.n++; else m.set(k, {n: 1, s: [P[a], P[a + 2], P[b], P[b + 2]]});
    }
  }
  const segs = [];
  for (const m of byId.values()) for (const r of m.values()) if (r.n === 1) {
    const [x1, z1, x2, z2] = r.s;
    if (Math.hypot(x2 - x1, z2 - z1) < 0.05) continue;
    segs.push(x1, z1, x2, z2);
  }
  // kademuren langs water ook als botsing (lage muur, camera mag erover)
  const buf = Buffer.alloc(segs.length * 2);
  for (let i = 0; i < segs.length; i++) buf.writeInt16LE(Math.round(segs[i] * 10), i * 2);
  fs.writeFileSync(path.join(OUT, 'colliders.bin'), buf);
  console.log(`[ground] ${segs.length / 4} botsingssegmenten van ${byId.size} panden`);
}

// Parkeervakken (BGT 'Parkeerplaats'): per vlak de hoofdas bepalen en auto's langs of haaks plaatsen.
function writeParking(tris) {
  const byId = new Map();
  for (const t of tris) if (t.park) { if (!byId.has(t.id)) byId.set(t.id, []); byId.get(t.id).push(t); }
  const slots = [];
  const inside = (x, z, list) => list.some(t => {
    const P = t.p, d = (P[5] - P[8]) * (P[0] - P[6]) + (P[6] - P[3]) * (P[2] - P[8]);
    if (Math.abs(d) < 1e-9) return false;
    const l1 = ((P[5] - P[8]) * (x - P[6]) + (P[6] - P[3]) * (z - P[8])) / d;
    const l2 = ((P[8] - P[2]) * (x - P[6]) + (P[0] - P[6]) * (z - P[8])) / d;
    return l1 >= -0.01 && l2 >= -0.01 && 1 - l1 - l2 >= -0.01;
  });
  for (const list of byId.values()) {
    // gewogen zwaartepunt + covariantie
    let A = 0, cx = 0, cz = 0;
    const pts = [];
    for (const t of list) {
      const P = t.p, a = Math.abs((P[3] - P[0]) * (P[8] - P[2]) - (P[6] - P[0]) * (P[5] - P[2])) / 2;
      A += a; cx += a * (P[0] + P[3] + P[6]) / 3; cz += a * (P[2] + P[5] + P[8]) / 3;
      pts.push([P[0], P[2]], [P[3], P[5]], [P[6], P[8]]);
    }
    if (A < 8) continue;
    cx /= A; cz /= A;
    let sxx = 0, szz = 0, sxz = 0;
    for (const [x, z] of pts) { sxx += (x - cx) ** 2; szz += (z - cz) ** 2; sxz += (x - cx) * (z - cz); }
    const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz);
    const ux = Math.cos(ang), uz = Math.sin(ang), vx = -uz, vz = ux;
    let umin = 1e9, umax = -1e9, vmin = 1e9, vmax = -1e9;
    for (const [x, z] of pts) {
      const u = (x - cx) * ux + (z - cz) * uz, v = (x - cx) * vx + (z - cz) * vz;
      umin = Math.min(umin, u); umax = Math.max(umax, u); vmin = Math.min(vmin, v); vmax = Math.max(vmax, v);
    }
    const len = umax - umin, wid = vmax - vmin;
    if (len < 4.5 || wid < 1.8) continue;
    const perpendicular = wid > 4.4 && wid < 7;
    const step = perpendicular ? 2.6 : 5.6;
    const vMid = (vmin + vmax) / 2;
    const rows = wid > 9 ? [vmin + 2.5, vmax - 2.5] : [vMid];
    for (const vv of rows) for (let u = umin + step / 2 + 0.4; u < umax - step / 2 + 0.01; u += step) {
      const x = cx + ux * u + vx * vv, z = cz + uz * u + vz * vv;
      if (!inside(x, z, list)) continue;
      const yaw = Math.atan2(ux, uz) + (perpendicular ? Math.PI / 2 : 0);
      const i = Math.floor((x - AREA.x[0]) / CELL), j = Math.floor((z - AREA.z[0]) / CELL);
      const y = ground[j * W + i];
      slots.push([+x.toFixed(2), +z.toFixed(2), +yaw.toFixed(3), +(y || 0).toFixed(2)]);
    }
  }
  fs.writeFileSync(path.join(OUT, 'parking.json'), JSON.stringify(slots));
  console.log(`[ground] ${slots.length} parkeerplekken in ${byId.size} parkeervlakken`);
}

async function writeMap() {
  // klasse-raster voor de game (voetgangers zoeken stoepen, auto's herkennen berm/gras)
  const cls = Buffer.alloc(W * H);
  for (let i = 0; i < W * H; i++) cls[i] = water[i] && isNaN(deck[i]) && mapCls[i] !== SURF.BUILDING ? SURF.WATER : mapCls[i];
  await sharp(cls, {raw: {width: W, height: H, channels: 1}}).png({compressionLevel: 9}).toFile(path.join(OUT, 'surface.png'));
  const C = {
    [SURF.ASPHALT]: [58, 60, 64], [SURF.KLINKER]: [84, 80, 78], [SURF.TILES]: [148, 146, 140], [SURF.BIKE]: [128, 62, 56],
    [SURF.GRASS]: [86, 112, 70], [SURF.PLANT]: [70, 92, 58], [SURF.PAVING]: [124, 122, 116], [SURF.RAIL]: [96, 88, 80],
    [SURF.SAND]: [176, 160, 120], [SURF.BUILDING]: [196, 190, 178], 255: [110, 112, 108],
  };
  const img = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) {
    let c = water[i] && isNaN(deck[i]) && mapCls[i] !== SURF.BUILDING ? [52, 86, 112] : (C[mapCls[i]] || C[255]);
    img[i * 3] = c[0]; img[i * 3 + 1] = c[1]; img[i * 3 + 2] = c[2];
  }
  await sharp(img, {raw: {width: W, height: H, channels: 3}}).webp({quality: 85}).toFile(path.join(OUT, 'map.webp'));
}

async function writeChunks(tris, curbs, waterLevel) {
  await MeshoptEncoder.ready;
  const chunkOf = (x, z) => `${Math.floor((x - AREA.x[0]) / CS)}_${Math.floor((z - AREA.z[0]) / CS)}`;
  const chunks = new Map();
  const add = (key, cls, P) => {
    if (!chunks.has(key)) chunks.set(key, new Map());
    const m = chunks.get(key);
    if (!m.has(cls)) m.set(cls, []);
    const arr = m.get(cls);
    for (let i = 0; i < P.length; i++) arr.push(P[i]);
  };
  for (const t of tris) {
    if (t.cls === SURF.BUILDING) continue;
    const P = t.p;
    const key = chunkOf((P[0] + P[3] + P[6]) / 3, (P[2] + P[5] + P[8]) / 3);
    add(key, t.cls === SURF.WATER ? SURF.WATER : t.cls, P);
  }
  // stoepranden: verticaal vlak van wegrand naar stoeprand + afgeschuinde bovenkant (granieten band)
  const CURB_CLS = 13;
  for (const c of curbs) {
    const [ax, ay, az] = c.a, [bx, by, bz] = c.b;
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
    if (l < 0.02) continue;
    // buitennormaal: weg van het verhoogde vlak (weg ligt aan de andere kant van het zwaartepunt)
    const t = c.t.p, gx = (t[0] + t[3] + t[6]) / 3, gz = (t[2] + t[5] + t[8]) / 3;
    let nx = dz / l, nz = -dx / l;
    if ((gx - ax) * nx + (gz - az) * nz > 0) { nx = -nx; nz = -nz; }
    const w = 0.03;
    const top = CURB, ox = nx * w, oz = nz * w;
    const A0 = [ax + ox, ay - 0.02, az + oz], B0 = [bx + ox, by - 0.02, bz + oz];
    const A1 = [ax + ox, ay + top - 0.02, az + oz], B1 = [bx + ox, by + top - 0.02, bz + oz];
    const A2 = [ax - nx * 0.02, ay + top, az - nz * 0.02], B2 = [bx - nx * 0.02, by + top, bz - nz * 0.02];
    const key = chunkOf((ax + bx) / 2, (az + bz) / 2);
    // quads zo georiënteerd dat de voorkant naar de weg wijst
    const quad = (p, q2, r, s) => {
      // driehoeken p,q2,r en p,r,s ; controleer winding t.o.v. normaal
      const ux = q2[0] - p[0], uy = q2[1] - p[1], uz = q2[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
      const cx = uy * vz - uz * vy, cz = ux * vy - uy * vx, cy = uz * vx - ux * vz;
      const flip = (cx * nx + cz * nz + cy * 0.5) < 0;
      if (!flip) add(key, CURB_CLS, [...p, ...q2, ...r, ...p, ...r, ...s]);
      else add(key, CURB_CLS, [...p, ...r, ...q2, ...p, ...s, ...r]);
    };
    quad(A0, B0, B1, A1);
    quad(A1, B1, B2, A2);
  }
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder': MeshoptEncoder});
  const index = [];
  let total = 0;
  for (const [key, m] of chunks) {
    const doc = new Document();
    const buffer = doc.createBuffer();
    const mesh = doc.createMesh(key);
    let tris = 0;
    for (const [cls, arr] of m) {
      const n = arr.length / 3;
      const pos = new Float32Array(arr);
      const nor = new Float32Array(arr.length);
      for (let i = 0; i < n; i += 3) {
        const a = i * 3, b = a + 3, c = a + 6;
        const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
        const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        // grondvlakken altijd omhoog (BGT-winding is niet consequent)
        if (cls !== 13 && cls !== SURF.WALL && ny < 0) {
          nx = -nx; ny = -ny; nz = -nz;
          for (let k = 0; k < 3; k++) { const tmp = pos[b + k]; pos[b + k] = pos[c + k]; pos[c + k] = tmp; }
        }
        const l = Math.hypot(nx, ny, nz) || 1;
        for (const o of [a, b, c]) { nor[o] = nx / l; nor[o + 1] = ny / l; nor[o + 2] = nz / l; }
      }
      if (cls === SURF.WATER) for (let i = 1; i < pos.length; i += 3) pos[i] = waterLevel;
      const prim = doc.createPrimitive()
        .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(pos).setBuffer(buffer))
        .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(nor).setBuffer(buffer))
        .setMaterial(doc.createMaterial('s' + cls));
      mesh.addPrimitive(prim);
      tris += n / 3;
    }
    doc.createScene().addChild(doc.createNode(key).setMesh(mesh));
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method: EXTMeshoptCompression.EncoderMethod.QUANTIZE});
    await doc.transform(weld({tolerance: 0.0001}), reorder({encoder: MeshoptEncoder}), quantize({quantizePosition: 16, quantizeNormal: 8}), prune());
    const glb = await io.writeBinary(doc);
    fs.writeFileSync(path.join(outDir, key + '.glb'), glb);
    const [cx, cz] = key.split('_').map(Number);
    index.push({key, cx, cz, tris, bytes: glb.length});
    total += glb.length;
  }
  fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify({chunkSize: CS, area: AREA, classes: SURF, curbClass: 13, chunks: index}));
  console.log(`[ground] ${index.length} chunks, ${(total / 1e6).toFixed(1)} MB`);
}

main().catch(e => { console.error(e); process.exit(1); });
