#!/usr/bin/env node
/* Stadhuisplein — panden rond het plein uit 3D BAG LoD 2.2 (CC BY 4.0, 3DGI et al.) → public/world/stadhuisplein/panden.json
   Bron: data/geo/stadhuisplein/3dbag.json (opgehaald met tools/stadhuisplein/fetch.mjs). Gevelstijlen per pand zijn
   bepaald op Mapillary-straatbeelden (zie docs/STADHUISPLEIN.md); dit script levert alleen geometrie:
   - muren gesplitst op plinthoogte (plint / bovenbouw), getrianguleerd, met UV in meters (u langs de gevel, v = hoogte boven maaiveld)
   - per muur: uitwaartse normaal en of het een straatgevel is (punt 2,5 m buiten de muur ligt in geen enkel pand)
   - daken getrianguleerd; voetafdrukken als uitsnijzones voor het 3D Rotterdam-fotomodel
   Gebruik: node tools/stadhuisplein/build.mjs */
import fs from 'node:fs';
import path from 'node:path';
import {ShapeUtils, Vector2} from 'three';
import {rdToWgs84} from '../../src/world/geo-rd.js';
import {lonLatToLocal, ROOT} from '../worldgen/geo.mjs';
import {PANDEN} from './panden.mjs';

const src = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/geo/stadhuisplein/3dbag.json'), 'utf8'));
const r2 = v => Math.round(v * 100) / 100;
const toLocal = (x, y, h) => { const w = rdToWgs84(x, y), p = lonLatToLocal(w.lon, w.lat); return [r2(p[0]), r2(h), r2(p[2])]; };

// alle voetafdrukken (ook buren) voor de straatgevel-test
const feats = src.features.map(f => {
  const T = f.transform, V = f.vertices.map(v => toLocal(v[0] * T.scale[0] + T.translate[0], v[1] * T.scale[1] + T.translate[1], v[2] * T.scale[2] + T.translate[2]));
  const [id, bld] = Object.entries(f.CityObjects).find(([, o]) => o.type === 'Building');
  const g0 = bld.geometry.find(g => g.lod === '0');
  const ring = g0.boundaries[0][0].map(i => [V[i][0], V[i][2]]);
  const part = Object.values(f.CityObjects).find(o => o.type === 'BuildingPart' && o.geometry?.some(g => g.lod === '2.2'));
  return {id, a: bld.attributes, V, ring, lod22: part?.geometry.find(g => g.lod === '2.2')};
});
const inRing = (x, z, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const inAnyPand = (x, z, skip) => feats.some(f => f !== skip && inRing(x, z, f.ring));

function newell(pts) {
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
  const l = Math.hypot(nx, ny, nz) || 1; return [nx / l, ny / l, nz / l];
}
// polygoon (2D) knippen tegen halfvlak y >= c (keep='above') of y <= c
function clipY(poly, c, above) {
  const out = [], ins = p => above ? p[1] >= c : p[1] <= c;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], ia = ins(a), ib = ins(b);
    if (ia) out.push(a);
    if (ia !== ib) { const t = (c - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, c]); }
  }
  return out.length >= 3 ? out : null;
}
function tri2d(outer, holes = []) {
  const o = outer.map(p => new Vector2(p[0], p[1])), h = holes.map(r => r.map(p => new Vector2(p[0], p[1])));
  if (ShapeUtils.isClockWise(o)) o.reverse();
  for (const r of h) if (!ShapeUtils.isClockWise(r)) r.reverse();
  const faces = ShapeUtils.triangulateShape(o, h), all = [...o, ...h.flat()];
  return faces.map(f => f.map(i => [all[i].x, all[i].y]));
}

const out = {source: '3D BAG (api.3dbag.nl), CC BY 4.0 — 3DGI et al.; gevelstijlen naar Mapillary-straatbeelden (CC BY-SA 4.0)', panden: []};
for (const [suffix, cfg] of Object.entries(PANDEN)) {
  const f = feats.find(q => q.id.endsWith(suffix));
  if (!f?.lod22) { console.error('ontbreekt', suffix); process.exitCode = 1; continue; }
  const g = r2(f.a.b3_h_maaiveld), GH = cfg.ground;
  const walls = [], roof = [];
  const surfaces = f.lod22.boundaries[0], types = f.lod22.semantics.surfaces, vals = f.lod22.semantics.values[0];
  surfaces.forEach((rings, si) => {
    const type = types[vals[si]].type;
    const R = rings.map(r => r.map(i => f.V[i]));
    const n = newell(R[0]);
    if (type === 'RoofSurface' || (type !== 'WallSurface' && n[1] > .3)) {
      // projecteren op xz (daken zijn nooit verticaal)
      for (const t of tri2d(R[0].map(p => [p[0], p[2]]), R.slice(1).map(r => r.map(p => [p[0], p[2]])))) {
        for (const [x, z] of t) { // hoogte terugzoeken via vlakvergelijking
          const p0 = R[0][0], y = n[1] ? p0[1] - (n[0] * (x - p0[0]) + n[2] * (z - p0[2])) / n[1] : p0[1];
          roof.push(r2(x), r2(y), r2(z));
        }
      }
      return;
    }
    if (type !== 'WallSurface') return; // grondvlak
    const hl = Math.hypot(n[0], n[2]); if (hl < .5) return;
    const nx = n[0] / hl, nz = n[2] / hl, ux = nz, uz = -nx; // u-as: van buiten gezien naar rechts
    const o = R[0][0];
    const to2 = p => [(p[0] - o[0]) * ux + (p[2] - o[2]) * uz, p[1] - g];
    const P2 = R[0].map(to2);
    let umin = Infinity, umax = -Infinity, ymax = -Infinity, ymin = Infinity;
    for (const [u, y] of P2) { umin = Math.min(umin, u); umax = Math.max(umax, u); ymax = Math.max(ymax, y); ymin = Math.min(ymin, y); }
    const len = umax - umin; if (len < .3 || ymax - ymin < .3) return;
    const cu = (umin + umax) / 2, cx = o[0] + ux * cu, cz = o[2] + uz * cu;
    const street = !inAnyPand(cx + nx * 2.5, cz + nz * 2.5, null) && !inAnyPand(cx - nx * .6, cz - nz * .6, f) && ymin < 1.5;
    const W = {n: [r2(nx), r2(nz)], len: r2(len), street, base: r2(ymin), top: r2(ymax), o: [r2(o[0] + ux * umin), r2(o[2] + uz * umin)], plinth: [], upper: []};
    const parts = street ? [['plinth', clipY(P2, GH, false)], ['upper', clipY(P2, GH, true)]] : [['upper', P2]];
    for (const [k, poly] of parts) {
      if (!poly) continue;
      for (const t of tri2d(poly)) for (const [u, y] of t) W[k].push(r2(u - umin), r2(y));
    }
    walls.push(W);
  });
  out.panden.push({id: f.id, naam: cfg.naam, style: cfg.style, ground: GH, g, hmax: r2(f.a.b3_h_dak_max), year: f.a.oorspronkelijkbouwjaar, ring: f.ring, walls, roof});
  console.log('✓', f.id, cfg.naam, 'muren', walls.length, 'straat', walls.filter(w => w.street).length, 'dak-dr', roof.length / 9);
}
const dir = path.join(ROOT, 'public/world/stadhuisplein'); fs.mkdirSync(dir, {recursive: true});
fs.writeFileSync(path.join(dir, 'panden.json'), JSON.stringify(out));
console.log('→ public/world/stadhuisplein/panden.json', (fs.statSync(path.join(dir, 'panden.json')).size / 1024).toFixed(0), 'kB');
