#!/usr/bin/env node
/* Gevels voor de hele stad: 3D BAG LoD 2.2 (CC BY 4.0, 3DGI et al.) → public/world/facades/<chunk>.glb + index.json + mask.png
   - Muren en daken per pand, gegroepeerd per 250 m-chunk (zelfde sleutels als buildings/ en ground/).
   - Per muur: u/v in meters (u langs de gevel vanaf de linkerhoek, v boven maaiveld) + gevelattributen voor de shader
     (src/world/facades.js): _fa = (muurlengte, stijl, zaad, vlaggen), _fb = (travee, verdieping, plint, gebouwhoogte),
     _fc = gevelkleur (lineair), _fd = (raambreedte, raamhoogte, materiaal, strookramen).
   - Kleur en glasaandeel gemeten op de 3D Rotterdam-fotogevels (zelfde plek, schuine luchtfoto's), daken idem.
   - Scheidingsmuren (tegen een buurpand) worden blind; straatgevels met een OSM-zaak ervoor krijgen een winkelpui.
   - Landmarks met veel ornament (KEEP_PHOTO) houden voorlopig het fotomodel.
   - mask.png (1 m): voetafdrukken (+1 m) van de vervangen panden; daar snijdt de game het fotomodel weg.
   Gebruik: node tools/worldgen/facade-build.mjs   (eerst: NODE_USE_ENV_PROXY=1 node tools/worldgen/bag-fetch.mjs) */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {ShapeUtils, Vector2} from 'three';
import {Document, NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS, EXTMeshoptCompression} from '@gltf-transform/extensions';
import {meshopt, quantize, weld} from '@gltf-transform/functions';
import {MeshoptDecoder, MeshoptEncoder} from 'meshoptimizer';
import {PNG} from 'pngjs';
import {rdToWgs84} from '../../src/world/geo-rd.js';
import {lonLatToLocal, ROOT, CACHE, ensureDir} from './geo.mjs';
import {chooseStyle, robustColor, hash01, STYLE_NAMES} from './facade-style.mjs';

await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder});
const OUTD = ensureDir(path.join(ROOT, 'public/world/facades'));
const WORLD = path.join(ROOT, 'public/world');
const T = JSON.parse(fs.readFileSync(path.join(WORLD, 'terrain.json'), 'utf8'));
const CS = JSON.parse(fs.readFileSync(path.join(WORLD, 'ground/index.json'), 'utf8')).chunkSize;
const OSM = JSON.parse(fs.readFileSync(path.join(WORLD, 'osm.json'), 'utf8'));
const AX0 = T.x0, AZ0 = T.z0, AX1 = T.x0 + T.width * T.cell, AZ1 = T.z0 + T.height * T.cell;
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',') : null;

// Landmarks die (tot fase C) het fotomodel houden: BAG-pand-id's, gecontroleerd op bouwjaar en hoogte
const KEEP_PHOTO = {
  '0599100100007493': 'Markthal (2014)', '0599100000701291': 'Kubuswoningen (1984)', '0599100000642847': 'Blaaktoren/Potlood (1984)',
  '0599100100007430': 'Rotterdam Centraal (2014)', '0599100000701897': 'Stadhuis (1920)', '0599100000767596': 'Postkantoor Coolsingel (1915)',
  '0599100000690521': 'Witte Huis (1897)', '0599100000702379': 'Laurenskerk', '0599100000642881': 'Hotel New York (1901)',
  '0599100000661084': 'Euromast (1960)',
};
const r2 = v => Math.round(v * 100) / 100;
const toLocal = (x, y, h) => { const w = rdToWgs84(x, y), p = lonLatToLocal(w.lon, w.lat); return [p[0], h, p[2]]; };
const lum = c => .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
const srgbToLin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;

/* ---------------- 3D BAG inlezen ---------------- */
const byId = new Map();
for (const f of fs.readdirSync(path.join(CACHE, '3dbag'))) {
  for (const b of JSON.parse(fs.readFileSync(path.join(CACHE, '3dbag', f), 'utf8')).features) if (!byId.has(b.id)) byId.set(b.id, b);
}
const blds = [];
for (const b of byId.values()) {
  if (/gesloopt|niet gerealiseerd|ingetrokken/i.test(b.a.status || '')) continue;
  const V = b.vertices.map(v => toLocal(v[0], v[1], v[2]));
  const ring = b.lod0[0][0].map(i => [V[i][0], V[i][2]]);
  let cx = 0, cz = 0; for (const p of ring) { cx += p[0]; cz += p[1]; } cx /= ring.length; cz /= ring.length;
  if (cx < AX0 || cz < AZ0 || cx > AX1 || cz > AZ1) continue;
  const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]);
  blds.push({id: b.id, a: b.a, V, ring, parts: b.parts, cx, cz, min: [Math.min(...xs), Math.min(...zs)], max: [Math.max(...xs), Math.max(...zs)]});
}
console.log('panden in speelgebied:', blds.length);

// ruimtelijk raster van voetafdrukken
const GC = 20, grid = new Map();
const gk = (i, j) => i * 100003 + j;
for (const b of blds) for (let i = Math.floor(b.min[0] / GC); i <= Math.floor(b.max[0] / GC); i++) for (let j = Math.floor(b.min[1] / GC); j <= Math.floor(b.max[1] / GC); j++) {
  const k = gk(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(b);
}
const inRing = (x, z, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const pandAt = (x, z, skip) => { for (const b of grid.get(gk(Math.floor(x / GC), Math.floor(z / GC))) || []) if (b !== skip && x >= b.min[0] && x <= b.max[0] && z >= b.min[1] && z <= b.max[1] && inRing(x, z, b.ring)) return b; return null; };

for (const b of blds) { const k = KEEP_PHOTO[b.id.replace('NL.IMBAG.Pand.', '')]; if (k) { b.keep = k; console.log('fotomodel behouden:', k); } }
if (blds.filter(b => b.keep).length !== Object.keys(KEEP_PHOTO).length) console.warn('niet alle landmarks gevonden');

// OSM-zaken (winkelpuien)
const POI = new Map();
for (const p of OSM.pois || []) { const k = gk(Math.floor(p[0] / GC), Math.floor(p[1] / GC)); if (!POI.has(k)) POI.set(k, []); POI.get(k).push(p); }
const poiNear = (x, z, r) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of POI.get(gk(Math.floor(x / GC) + i, Math.floor(z / GC) + j)) || []) if (Math.hypot(p[0] - x, p[1] - z) < r) return p; return null; };

/* ---------------- fotomodel-bemonstering ---------------- */
const photoCache = new Map();
async function photoChunk(key) {
  if (photoCache.has(key)) return photoCache.get(key);
  const p = (async () => {
    const glb = path.join(WORLD, 'buildings', key + '.glb'), hiw = path.join(WORLD, 'buildings', key + '.webp');
    if (!fs.existsSync(glb)) return null;
    const doc = await io.read(glb);
    const tris = [];
    let img = null;
    if (fs.existsSync(hiw)) { const {data, info} = await sharp(hiw).raw().toBuffer({resolveWithObject: true}); img = {data, w: info.width, h: info.height, c: info.channels}; }
    for (const n of doc.getRoot().listNodes()) {
      const m = n.getMesh(); if (!m) continue;
      const M = n.getWorldMatrix();
      for (const pr of m.listPrimitives()) {
        const pos = pr.getAttribute('POSITION'), uv = pr.getAttribute('TEXCOORD_0'), ix = pr.getIndices();
        if (!uv) continue;
        if (!img) { const t = pr.getMaterial()?.getBaseColorTexture(); if (t) { const {data, info} = await sharp(Buffer.from(t.getImage())).raw().toBuffer({resolveWithObject: true}); img = {data, w: info.width, h: info.height, c: info.channels}; } }
        const P = [], U = [], e = [];
        for (let i = 0; i < pos.getCount(); i++) {
          pos.getElement(i, e); P.push([M[0] * e[0] + M[4] * e[1] + M[8] * e[2] + M[12], M[1] * e[0] + M[5] * e[1] + M[9] * e[2] + M[13], M[2] * e[0] + M[6] * e[1] + M[10] * e[2] + M[14]]);
          U.push(uv.getElement(i, []));
        }
        const idx = ix ? ix.getArray() : P.map((_, i) => i);
        for (let i = 0; i < idx.length; i += 3) tris.push([P[idx[i]], P[idx[i + 1]], P[idx[i + 2]], U[idx[i]], U[idx[i + 1]], U[idx[i + 2]]]);
      }
    }
    // raster van driehoeken (xz, 3 m)
    const g = new Map();
    for (const t of tris) {
      const x0 = Math.min(t[0][0], t[1][0], t[2][0]), x1 = Math.max(t[0][0], t[1][0], t[2][0]), z0 = Math.min(t[0][2], t[1][2], t[2][2]), z1 = Math.max(t[0][2], t[1][2], t[2][2]);
      for (let i = Math.floor(x0 / 3); i <= Math.floor(x1 / 3); i++) for (let j = Math.floor(z0 / 3); j <= Math.floor(z1 / 3); j++) { const k = gk(i, j); if (!g.has(k)) g.set(k, []); g.get(k).push(t); }
    }
    return {g, img};
  })();
  photoCache.set(key, p);
  return p;
}
const chunkKey = (x, z) => `${Math.floor((x - AX0) / CS)}_${Math.floor((z - AZ0) / CS)}`;
// straal (o + t·d) tegen driehoek, Möller–Trumbore → [t, b1, b2]
function rayTri(o, d, a, b, c) {
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
  const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2]; if (Math.abs(det) < 1e-9) return null;
  const inv = 1 / det, s = [o[0] - a[0], o[1] - a[1], o[2] - a[2]];
  const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) * inv; if (u < 0 || u > 1) return null;
  const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
  const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) * inv; if (v < 0 || u + v > 1) return null;
  const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) * inv;
  return [t, u, v];
}
async function sample(o, d, maxT) {
  const ph = await photoChunk(chunkKey(o[0], o[2]));
  if (!ph || !ph.img) return null;
  let best = null;
  const seen = new Set();
  for (let s = 0; s <= maxT; s += 1.5) {
    const x = o[0] + d[0] * s, z = o[2] + d[2] * s;
    for (const t of ph.g.get(gk(Math.floor(x / 3), Math.floor(z / 3))) || []) {
      if (seen.has(t)) continue; seen.add(t);
      const h = rayTri(o, d, t[0], t[1], t[2]);
      if (h && h[0] > 0 && h[0] < maxT && (!best || h[0] < best[0])) best = [h[0], h[1], h[2], t];
    }
  }
  if (!best) return null;
  const [, b1, b2, t] = best, b0 = 1 - b1 - b2;
  const u = t[3][0] * b0 + t[4][0] * b1 + t[5][0] * b2, v = t[3][1] * b0 + t[4][1] * b1 + t[5][1] * b2;
  const {data, w, h, c} = ph.img;
  const px = Math.min(w - 1, Math.max(0, Math.floor((u - Math.floor(u)) * w))), py = Math.min(h - 1, Math.max(0, Math.floor((v - Math.floor(v)) * h)));
  const i = (py * w + px) * c;
  return [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255];
}

/* ---------------- geometrie ---------------- */
function newell(pts) {
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
  const l = Math.hypot(nx, ny, nz) || 1; return [nx / l, ny / l, nz / l];
}
function tri2d(outer, holes = []) {
  const o = outer.map(p => new Vector2(p[0], p[1])), h = holes.map(r => r.map(p => new Vector2(p[0], p[1])));
  if (ShapeUtils.isClockWise(o)) o.reverse();
  for (const r of h) if (!ShapeUtils.isClockWise(r)) r.reverse();
  const faces = ShapeUtils.triangulateShape(o, h), all = [...o, ...h.flat()];
  return faces.map(f => f.map(i => [all[i].x, all[i].y]));
}
class Buf {
  constructor(attrs) { this.a = Object.fromEntries(attrs.map(([n, k]) => [n, {k, v: []}])); this.n = 0; }
  push(rec) { for (const [n, A] of Object.entries(this.a)) A.v.push(...rec[n]); this.n++; }
}
const chunks = new Map();
const chunkOf = key => {
  if (!chunks.has(key)) chunks.set(key, {
    walls: new Buf([['POSITION', 3], ['NORMAL', 3], ['TEXCOORD_0', 2], ['_FA', 4], ['_FB', 4], ['_FC', 3], ['_FD', 4]]),
    roofs: new Buf([['POSITION', 3], ['NORMAL', 3], ['COLOR_0', 3]]), n: 0, styles: {},
  });
  return chunks.get(key);
};

const stats = {walls: 0, party: 0, shop: 0, roofTris: 0, sampled: 0, kept: 0, styles: {}};
const mask = new Uint8Array(Math.ceil((AX1 - AX0)) * Math.ceil((AZ1 - AZ0)));
const MW = Math.ceil(AX1 - AX0);
function stampMask(ring) {
  const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]);
  for (let z = Math.floor(Math.min(...zs) - 1); z <= Math.ceil(Math.max(...zs) + 1); z++) for (let x = Math.floor(Math.min(...xs) - 1); x <= Math.ceil(Math.max(...xs) + 1); x++) {
    const i = x - AX0, j = z - AZ0; if (i < 0 || j < 0 || i >= MW || j >= AZ1 - AZ0) continue;
    let hit = inRing(x + .5, z + .5, ring);
    if (!hit) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]]) if (inRing(x + .5 + dx * 1.2, z + .5 + dz * 1.2, ring)) { hit = true; break; }
    if (hit) mask[j * MW + i] = 255;
  }
}

let done = 0;
for (const B of blds) {
  if (B.keep) { stats.kept++; continue; }
  const key = chunkKey(B.cx, B.cz);
  if (ONLY && !ONLY.includes(key)) continue;
  const C = chunkOf(key);
  const g0 = B.a.b3_h_maaiveld ?? Math.min(...B.V.map(v => v[1]));
  const top = (B.a.b3_h_dak_max ?? Math.max(...B.V.map(v => v[1]))) - g0;
  // alle muren en daken verzamelen
  const walls = [], roofs = [];
  for (const part of B.parts) {
    const types = part.semantics.surfaces || [], vals = part.semantics.values?.[0] || [];
    part.boundaries[0].forEach((surf, si) => {
      const s = types[vals[si]]; if (!s) return;
      const rings = surf.map(r => r.map(i => B.V[i]));
      if (rings[0].length < 3) return;
      if (s.type === 'WallSurface') walls.push({rings, edge: !!s.edge});
      else if (s.type === 'RoofSurface') roofs.push(rings);
    });
  }
  // ---- kleurbemonstering op het fotomodel ----
  const wallSamples = [], roofSamples = [];
  for (const W of walls) {
    const n = newell(W.rings[0]); if (Math.abs(n[1]) > .5) continue;
    const pts = W.rings[0], ys = pts.map(p => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const len = Math.hypot(pts[0][0] - pts[1][0], pts[0][2] - pts[1][2]);
    const k = Math.min(6, Math.max(1, Math.round(Math.max(len, y1 - y0) / 6)));
    for (let i = 0; i < k; i++) {
      const a = pts[(i * 7) % pts.length], b = pts[(i * 7 + 1) % pts.length], t = .2 + .6 * hash01(B.id, i);
      const px = a[0] + (b[0] - a[0]) * t, pz = a[2] + (b[2] - a[2]) * t, py = y0 + (y1 - y0) * (.25 + .6 * hash01(B.id, i + 50));
      const c = await sample([px + n[0] * 2.5, py, pz + n[2] * 2.5], [-n[0], 0, -n[2]], 5.5);
      if (c) wallSamples.push(c);
    }
  }
  for (const R of roofs.slice(0, 6)) {
    const p = R[0], c = [0, 1, 2].map(k => (p[0][k] + p[1][k] + p[2][k]) / 3);
    const s = await sample([c[0], c[1] + 4, c[2]], [0, -1, 0], 8);
    if (s) roofSamples.push(s);
  }
  stats.sampled += wallSamples.length;
  const {color, glass} = robustColor(wallSamples);
  const roofCol = roofSamples.length ? (() => { const s = roofSamples.map(c => [lum(c), c]).sort((a, b) => a[0] - b[0]); return s[Math.floor(s.length / 2)][1]; })() : [.42, .41, .4];
  const slanted = /slanted/.test(B.a.b3_dak_type || '');
  const S = chooseStyle({year: B.a.oorspronkelijkbouwjaar, height: top, floors: B.a.b3_bouwlagen, color, glass, roofSlanted: slanted, id: B.id});
  stats.styles[STYLE_NAMES[S.style]] = (stats.styles[STYLE_NAMES[S.style]] || 0) + 1;
  const seed = Math.floor(hash01(B.id) * 997);
  const fc = color.map(srgbToLin);
  // ---- muren ----
  for (const W of walls) {
    const n = newell(W.rings[0]);
    if (Math.abs(n[1]) > .7) continue; // (bijna) horizontaal: hoort niet bij de gevel
    const hl = Math.hypot(n[0], n[2]) || 1, ux = n[2] / hl, uz = -n[0] / hl;
    const all = W.rings.flat();
    const us = all.map(p => p[0] * ux + p[2] * uz), umin = Math.min(...us), len = Math.max(...us) - umin;
    if (len < .05) continue;
    const ymin = Math.min(...all.map(p => p[1]));
    // straat- of scheidingsmuur: punt 1,6 m buiten het midden van de muur in een ander pand?
    const base = all[us.indexOf(Math.min(...us))];
    const midx = base[0] + ux * len / 2, midz = base[2] + uz * len / 2;
    const neigh = pandAt(midx + n[0] / hl * 1.6, midz + n[2] / hl * 1.6, B);
    const party = !!neigh && W.edge;
    const street = !party && ymin - g0 < 1.5;
    const shop = street && !!poiNear(midx + n[0] / hl * 4, midz + n[2] / hl * 4, 11);
    if (party) stats.party++; if (shop) stats.shop++;
    const flags = (street ? 1 : 0) + (party ? 2 : 0) + (shop ? 4 : 0) + (S.ribbon ? 8 : 0) + (W.edge ? 16 : 0);
    const u2 = p => [p[0] * ux + p[2] * uz - umin, p[1]];
    const tris = tri2d(W.rings[0].map(u2), W.rings.slice(1).map(r => r.map(u2)));
    const lookup = new Map(W.rings.flat().map(p => [u2(p).join(','), p]));
    for (const t of tris) {
      const P = t.map(q => { const p = lookup.get(q.join(',')); if (!p) return null;
        // onderkant onder het maaiveld doortrekken (geen kieren met het grondmodel)
        const yy = p[1] <= ymin + .05 && ymin - g0 < 1.5 ? p[1] - 1.6 : p[1];
        return [p[0], yy, p[2], q[0], yy - g0]; });
      if (P.some(p => !p)) continue;
      const e1 = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], e2 = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
      const fn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      if (fn[0] * n[0] + fn[1] * n[1] + fn[2] * n[2] < 0) P.reverse();
      for (const p of P) C.walls.push({POSITION: [p[0], p[1], p[2]], NORMAL: n, TEXCOORD_0: [p[3], p[4]], _FA: [len, S.style, seed, flags],
        _FB: [S.bay, S.floorH, S.plinth, top], _FC: fc, _FD: [S.winW, S.winH, S.material, 0]});
    }
    stats.walls++;
  }
  // ---- daken ----
  const rc = roofCol.map(srgbToLin);
  for (const R of roofs) {
    const n = newell(R[0]);
    const ax = Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2; // 2D-projectie: xz (vlak dak) of het meest loodrechte vlak
    const proj = Math.abs(n[1]) > .3 ? (p => [p[0], p[2]]) : ax === 0 ? (p => [p[2], p[1]]) : (p => [p[0], p[1]]);
    const flat = R.map(r => r.map(proj));
    let tris; try { tris = tri2d(flat[0], flat.slice(1)); } catch { continue; }
    const lookup = new Map(R.flat().map(p => [proj(p).join(','), p]));
    const v = hash01(B.id, 3) * .12 - .06;
    const col = rc.map(c => Math.max(0, c * (1 + v)));
    for (const t of tris) {
      const P = t.map(q => lookup.get(q.join(','))); if (P.some(p => !p)) continue;
      const e1 = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], e2 = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
      const fn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      if (fn[1] < 0) P.reverse();
      for (const p of P) C.roofs.push({POSITION: p, NORMAL: n[1] < 0 ? n.map(x => -x) : n, COLOR_0: col});
      stats.roofTris++;
    }
  }
  stampMask(B.ring);
  C.n++;
  C.styles[S.style] = (C.styles[S.style] || 0) + 1;
  if (++done % 500 === 0) console.log(done, 'panden…');
}

/* ---------------- schrijven ---------------- */
const index = {source: '3D BAG LoD 2.2 (CC BY 4.0, 3DGI et al.) + kleur uit 3D Rotterdam-fotomodel; OSM-zaken (ODbL) voor winkelpuien',
  chunkSize: CS, x0: AX0, z0: AZ0, styles: STYLE_NAMES, kept: Object.values(KEEP_PHOTO), chunks: []};
for (const [key, C] of [...chunks].sort()) {
  const doc = new Document(); const buf = doc.createBuffer(); const scene = doc.createScene(key);
  let bbMin = [1e9, 1e9, 1e9], bbMax = [-1e9, -1e9, -1e9];
  for (const [name, B] of [['walls', C.walls], ['roofs', C.roofs]]) {
    if (!B.n) continue;
    const prim = doc.createPrimitive();
    for (const [attr, A] of Object.entries(B.a)) {
      const arr = new Float32Array(A.v);
      prim.setAttribute(attr, doc.createAccessor().setType(['', 'SCALAR', 'VEC2', 'VEC3', 'VEC4'][A.k]).setArray(arr).setBuffer(buf));
      if (attr === 'POSITION') for (let i = 0; i < arr.length; i += 3) for (let k = 0; k < 3; k++) { bbMin[k] = Math.min(bbMin[k], arr[i + k]); bbMax[k] = Math.max(bbMax[k], arr[i + k]); }
    }
    const mesh = doc.createMesh(name).addPrimitive(prim);
    scene.addChild(doc.createNode(name).setMesh(mesh));
  }
  await doc.transform(weld(), quantize({quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 14, quantizeGeneric: 12, quantizeColor: 8, pattern: /^(POSITION|NORMAL|COLOR_0)$/}), meshopt({encoder: MeshoptEncoder, level: 'medium'}));
  const file = path.join(OUTD, key + '.glb');
  await io.write(file, doc);
  index.chunks.push({key, panden: C.n, wallVerts: C.walls.n, roofVerts: C.roofs.n, min: bbMin.map(r2), max: bbMax.map(r2), bytes: fs.statSync(file).size});
}
if (!ONLY) {
  fs.writeFileSync(path.join(OUTD, 'index.json'), JSON.stringify(index));
  const png = new PNG({width: MW, height: AZ1 - AZ0, colorType: 0, inputHasAlpha: false, bitDepth: 8});
  const data = Buffer.alloc(MW * (AZ1 - AZ0) * 4);
  for (let i = 0; i < mask.length; i++) { data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = mask[i]; data[i * 4 + 3] = 255; }
  png.data = data;
  fs.writeFileSync(path.join(OUTD, 'mask.png'), PNG.sync.write(png, {colorType: 0}));
}
console.log(JSON.stringify(stats));
console.log('chunks:', index.chunks.length, 'bytes:', index.chunks.reduce((s, c) => s + c.bytes, 0));
