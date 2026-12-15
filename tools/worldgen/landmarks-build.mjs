#!/usr/bin/env node
// Fase C: gegevens voor nagebouwde landmarks uit 3D BAG LoD 2.2 (CC BY 4.0, 3DGI et al.).
// Kubuswoningen (Piet Blom, 1984): toppen van de gekantelde kubussen = lokale maxima van het dak (25,0 m NAP,
// hart-op-hart 8,7 m in een zeshoekig raster), twee 'superkubussen' tot 31,1 m. → public/world/landmarks/kubus.json
import fs from 'node:fs';
import path from 'node:path';
import {rdToWgs84} from '../../src/world/geo-rd.js';
import {lonLatToLocal, ROOT, CACHE} from './geo.mjs';

const toLocal = (x, y) => { const w = rdToWgs84(x, y), p = lonLatToLocal(w.lon, w.lat); return [p[0], p[2]]; };
const r2 = v => Math.round(v * 100) / 100;
let B = null;
for (const f of fs.readdirSync(path.join(CACHE, '3dbag'))) {
  B = JSON.parse(fs.readFileSync(path.join(CACHE, '3dbag', f), 'utf8')).features.find(b => b.id === 'NL.IMBAG.Pand.0599100000701291');
  if (B) break;
}
if (!B) throw new Error('Kubuswoningen niet in de 3D BAG-cache (rc geo / bag-fetch.mjs)');
const V = B.vertices.filter(v => v[2] > 17 && v[2] < 35);
const tips = [];
for (const v of V) {
  if (V.some(w => w !== v && Math.hypot(w[0] - v[0], w[1] - v[1]) < 4.5 && w[2] > v[2] + .01)) continue;
  if (tips.some(t => Math.hypot(t[0] - v[0], t[1] - v[1]) < 3)) continue;
  tips.push(v);
}
const cubes = tips.filter(t => Math.abs(t[2] - 25) < .6).map(t => ({p: toLocal(t[0], t[1]), top: t[2]}));
const supers = [];
for (const t of tips.filter(t => t[2] > 30)) {
  const s = supers.find(q => Math.hypot(q.rd[0] - t[0], q.rd[1] - t[1]) < 10);
  if (s) { s.rd = [(s.rd[0] + t[0]) / 2, (s.rd[1] + t[1]) / 2]; s.n++; } else supers.push({rd: [t[0], t[1]], top: t[2], n: 1});
}
// toppen op 25 m die bij een superkubus horen (zijhoeken) vallen af
for (let i = cubes.length - 1; i >= 0; i--) if (supers.some(s => { const q = toLocal(...s.rd); return Math.hypot(q[0] - cubes[i].p[0], q[1] - cubes[i].p[1]) < 8; })) cubes.splice(i, 1);
// rijrichting van het raster: gemiddelde richting naar de dichtstbijzijnde buur
let ax = 0, az = 0;
for (const c of cubes) {
  let best = null;
  for (const d of cubes) if (d !== c) { const L = Math.hypot(d.p[0] - c.p[0], d.p[1] - c.p[1]); if (L > 6 && (!best || L < best.L)) best = {L, d}; }
  if (!best) continue;
  let a = Math.atan2(best.d.p[1] - c.p[1], best.d.p[0] - c.p[0]); a = ((a % (Math.PI / 3)) + Math.PI / 3) % (Math.PI / 3); // 60°-symmetrie
  ax += Math.cos(a * 6); az += Math.sin(a * 6);
}
const rowAngle = Math.atan2(az, ax) / 6;
// alleen toppen op het zeshoekige raster (hart-op-hart 8,66 m) zijn woonkubussen
{
  const S = 8.66, e1 = [Math.cos(rowAngle) * S, Math.sin(rowAngle) * S], e2 = [Math.cos(rowAngle + Math.PI / 3) * S, Math.sin(rowAngle + Math.PI / 3) * S];
  const o = cubes[0].p, det = e1[0] * e2[1] - e1[1] * e2[0];
  for (let k = cubes.length - 1; k >= 0; k--) {
    const dx = cubes[k].p[0] - o[0], dz = cubes[k].p[1] - o[1];
    const I = Math.round((dx * e2[1] - dz * e2[0]) / det), J = Math.round((e1[0] * dz - e1[1] * dx) / det);
    if (Math.hypot(dx - I * e1[0] - J * e2[0], dz - I * e1[1] - J * e2[1]) > .9) cubes.splice(k, 1);
  }
}
const ground = B.a.b3_h_maaiveld;
const ring = B.lod0[0][0].map(i => toLocal(B.vertices[i][0], B.vertices[i][1]).map(r2));
const out = {source: '3D BAG LoD 2.2 (CC BY 4.0, 3DGI et al.), pand 0599100000701291', ground: r2(ground), rowAngle: +rowAngle.toFixed(4),
  spacing: 8.7, cubes: cubes.map(c => [r2(c.p[0]), r2(c.p[1]), r2(c.top)]), supers: supers.map(s => [...toLocal(...s.rd).map(r2), r2(s.top)]), ring};
fs.writeFileSync(path.join(ROOT, 'public/world/landmarks/kubus.json'), JSON.stringify(out) + '\n');
console.log('kubussen', out.cubes.length, 'superkubussen', out.supers.length, 'rijhoek', (rowAngle * 180 / Math.PI).toFixed(1));
