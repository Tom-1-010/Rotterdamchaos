#!/usr/bin/env node
// Begaanbare winkels: koppelt OSM-zaken (public/world/osm.json, Overture/ODbL) aan de 3D BAG-voetafdruk
// achter de dichtstbijzijnde straatgevel en past daar een binnenruimte in (src/world/shops-plan.js).
// Uitvoer: public/world/shops.json — [{id, name, kind, cx, cz, yaw, hw, hd, door:{u, w}, bag}].
// Runtime: src/world/shops.js (gevel uitgesneden, eigen pui met deur, inrichting met Sketchfab/Poly Haven-modellen).
// Gebruik: node tools/worldgen/shops-build.mjs [--max 60]
import fs from 'node:fs';
import path from 'node:path';
import {rdToWgs84} from '../../src/world/geo-rd.js';
import {lonLatToLocal, ROOT, CACHE} from './geo.mjs';
import {KEEP_PHOTO} from './facade-style.mjs';
import {shopKind, fitRect, inRing, localToWorld} from '../../src/world/shops-plan.js';

const WORLD = path.join(ROOT, 'public/world');
const OSM = JSON.parse(fs.readFileSync(path.join(WORLD, 'osm.json'), 'utf8'));
const MAX = process.argv.includes('--max') ? +process.argv[process.argv.indexOf('--max') + 1] : 60;
// verdeling over soorten (zodat niet alles een snackbar wordt)
const CAP = {super: 9, kebab: 7, snack: 9, cafe: 10, koffie: 8, bakker: 5, winkel: 9, apotheek: 3};

const toLocal = (x, y) => { const w = rdToWgs84(x, y), p = lonLatToLocal(w.lon, w.lat); return [p[0], p[2]]; };
const byId = new Map();
for (const f of fs.readdirSync(path.join(CACHE, '3dbag'))) {
  for (const b of JSON.parse(fs.readFileSync(path.join(CACHE, '3dbag', f), 'utf8')).features) if (!byId.has(b.id)) byId.set(b.id, b);
}
const blds = [];
for (const b of byId.values()) {
  if (/gesloopt|niet gerealiseerd|ingetrokken/i.test(b.a.status || '')) continue;
  if (KEEP_PHOTO[b.id.replace('NL.IMBAG.Pand.', '')]) continue;
  // te laag of met schuin dak tot op de begane grond: geen ruimte voor een winkel van 3,4 m hoog
  const g0 = b.a.b3_h_maaiveld ?? 0;
  let low = Infinity; for (const v of b.vertices) if (v[2] > g0 + .8 && v[2] < low) low = v[2]; // laagste dak-/lijstpunt boven maaiveld
  if (!(low - g0 >= 3.9)) continue;
  const ring = b.lod0[0][0].map(i => toLocal(b.vertices[i][0], b.vertices[i][1]));
  const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]);
  blds.push({id: b.id, ring, min: [Math.min(...xs), Math.min(...zs)], max: [Math.max(...xs), Math.max(...zs)], h: b.a.b3_h_dak_50p ?? b.a.b3_h_maaiveld});
}
const GC = 20, grid = new Map(), gk = (i, j) => i * 100003 + j;
for (const b of blds) for (let i = Math.floor(b.min[0] / GC); i <= Math.floor(b.max[0] / GC); i++) for (let j = Math.floor(b.min[1] / GC); j <= Math.floor(b.max[1] / GC); j++) {
  const k = gk(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(b);
}
const near = (x, z) => { const s = new Set(); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const b of grid.get(gk(Math.floor(x / GC) + i, Math.floor(z / GC) + j)) || []) s.add(b); return [...s]; };
const pandAt = (x, z, skip) => { for (const b of near(x, z)) if (b !== skip && x >= b.min[0] && x <= b.max[0] && z >= b.min[1] && z <= b.max[1] && inRing(x, z, b.ring)) return b; return null; };
const segDist = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz; let t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t); };

// drukte: zaken binnen 120 m (winkelstraten eerst)
const pois = OSM.pois.map(p => ({x: p[0], z: p[1], name: p[2], cat: p[3], kind: shopKind(p[2], p[3])})).filter(p => p.kind);
for (const p of pois) p.busy = pois.reduce((n, q) => n + (Math.abs(q.x - p.x) < 120 && Math.abs(q.z - p.z) < 120 ? 1 : 0), 0);
pois.sort((a, b) => b.busy - a.busy || a.name.localeCompare(b.name));

const out = [], used = {}, taken = [];
const free = (x, z) => !taken.some(t => { const [u, v] = [(x - t.cx) * Math.cos(t.yaw) - (z - t.cz) * Math.sin(t.yaw), (x - t.cx) * Math.sin(t.yaw) + (z - t.cz) * Math.cos(t.yaw)]; return Math.abs(u) < t.hw + .6 && Math.abs(v) < t.hd + .6; });
for (const p of pois) {
  if (out.length >= MAX) break;
  if ((used[p.kind] || 0) >= CAP[p.kind]) continue;
  // dichtstbijzijnde straatrand (punt 1,6 m buiten de rand ligt niet in een ander pand) binnen 12 m
  let best = null;
  for (const b of near(p.x, p.z)) {
    const r = b.ring;
    for (let i = 0; i < r.length - 1; i++) {
      const a = r[i], c = r[i + 1], d = segDist([p.x, p.z], a, c);
      if (d > 12 || (best && d >= best.d)) continue;
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 4) continue;
      const mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2, nx = -(c[1] - a[1]) / L, nz = (c[0] - a[0]) / L;
      const outN = inRing(mx + nx * .6, mz + nz * .6, r) ? -1 : 1;
      if (pandAt(mx + nx * outN * 1.6, mz + nz * outN * 1.6, b)) continue;
      best = {b, a, c, d};
    }
  }
  if (!best) continue;
  const R = fitRect(best.b.ring, best.a, best.c, [p.x, p.z], {ok: (x, z) => free(x, z) && !pandAt(x, z, best.b)});
  if (!R) continue;
  const I = {id: 'shop.' + (out.length + 1), name: p.name, kind: p.kind, ...R, door: {u: 0, w: 1.7}, bag: best.b.id.replace('NL.IMBAG.Pand.', '')};
  // deur naar de zaak toe schuiven als de ruimte breed is
  const [fx, fz] = localToWorld(I, 0, -I.hd);
  const du = (p.x - fx) * Math.cos(I.yaw) - (p.z - fz) * Math.sin(I.yaw);
  I.door.u = Math.round(Math.max(-I.hw + 1.1, Math.min(I.hw - 1.1, du * .5)) * 100) / 100;
  taken.push(I); out.push(I); used[p.kind] = (used[p.kind] || 0) + 1;
}
fs.writeFileSync(path.join(WORLD, 'shops.json'), JSON.stringify({source: 'OSM via Overture (ODbL) + 3D BAG (CC BY 4.0)', shops: out}) + '\n');
console.log('winkels:', out.length, used);
