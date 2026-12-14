#!/usr/bin/env node
/* Maastoren — bouwt public/world/maastoren/maastoren.json uit 3D BAG LoD 2.2 (data/geo/maastoren/lod22.json).
   - RD (EPSG:28992 + NAP) → lokaal stelsel van de game (x oost, y NAP, z zuid) via src/world/geo*.js
   - wanden (met uv: u = meters langs de wand, v = NAP-hoogte) en daken als driehoekslijsten, relatief aan ORIGIN
   - LoD0-voetafdruk (uitsnijzone voor het 3D Rotterdam-fotomodel)
   Deterministisch, geen netwerk. Ophalen: curl https://api.3dbag.nl/collections/pand/items/NL.IMBAG.Pand.0599100000754173
   Gebruik: node tools/maastoren/build.mjs */
import fs from 'node:fs';
import * as THREE from 'three';
import {rdToWgs84} from '../../src/world/geo-rd.js';
import {ll} from '../../src/world/geo.js';
import {MT, UNITS, boxLocal} from '../../src/world/maastoren-data.js';

const src = JSON.parse(fs.readFileSync('data/geo/maastoren/lod22.json', 'utf8'));
const T = src.transform, F = src.feature;
const toLocal = (x, y, z) => { const w = rdToWgs84(x, y); const [e, s] = ll(w.lat, w.lon); return [e, z, s]; };
const V = F.vertices.map(v => toLocal(v[0] * T.scale[0] + T.translate[0], v[1] * T.scale[1] + T.translate[1], v[2] * T.scale[2] + T.translate[2]));
const r2 = v => Math.round(v * 100) / 100;
function newell(ring) { let nx = 0, ny = 0, nz = 0; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); } const l = Math.hypot(nx, ny, nz) || 1; return [nx / l, ny / l, nz / l]; }
function triangulate(rings, n) {
  const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]); const drop = ay >= ax && ay >= az ? 1 : ax >= az ? 0 : 2;
  const p2 = p => drop === 1 ? new THREE.Vector2(p[0], p[2]) : drop === 0 ? new THREE.Vector2(p[1], p[2]) : new THREE.Vector2(p[0], p[1]);
  const all = rings.flat(); let idx;
  try { idx = THREE.ShapeUtils.triangulateShape(rings[0].map(p2), rings.slice(1).map(r => r.map(p2))); } catch { return []; }
  return idx.map(([a, b, c]) => { const A = all[a], B = all[b], C = all[c]; const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx; return (cx * n[0] + cy * n[1] + cz * n[2]) < 0 ? [A, C, B] : [A, B, C]; });
}
const O = MT.origin, walls = {pos: [], uv: [], top: []}, roofs = {pos: [], h: []};
// Lobby: de gevel tot de bovenkant van de lobby (2 bouwlagen) wordt vervangen door een echte glazen pui
// met natuursteen (maastoren.js). Wandvlakken langs de lobbydoos worden daarom op die hoogte afgesneden.
const L = UNITS.lobby, CUT = L.ceil + .15;
function nearLobby(ring) {
  let n = 0;
  for (const p of ring) { const [u, v] = boxLocal(L, p[0], p[2]); if (Math.abs(u) < L.hw + 1.3 && Math.abs(v) < L.hd + 1.3) n++; }
  return n >= 2;
}
function clipBelow(ring, y0) { // Sutherland–Hodgman: houd het deel met y >= y0
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], ia = a[1] >= y0, ib = b[1] >= y0;
    if (ia) out.push(a);
    if (ia !== ib) { const t = (y0 - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, y0, a[2] + (b[2] - a[2]) * t]); }
  }
  return out;
}
let nClipped = 0;
const part = Object.values(F.CityObjects).find(o => o.type === 'BuildingPart');
const g = part.geometry.find(x => String(x.lod) === '2.2'), sem = g.semantics;
let nWall = 0, nRoof = 0;
g.boundaries[0].forEach((surf, i) => {
  const type = sem.surfaces[sem.values[0][i]].type;
  let rings = surf.map(r => r.map(k => V[k]));
  const n = newell(rings[0]);
  if (type === 'WallSurface' && rings.length === 1 && Math.max(...rings[0].map(p => p[1])) > 25 && nearLobby(rings[0]) && Math.min(...rings[0].map(p => p[1])) < CUT) {
    rings = [clipBelow(rings[0], CUT)]; nClipped++;
    if (rings[0].length < 3) return;
  }
  if (type === 'GroundSurface') return;
  const tris = triangulate(rings, n);
  if (type === 'WallSurface') {
    nWall++;
    const L = Math.hypot(n[0], n[2]) || 1, tx = -n[2] / L, tz = n[0] / L; // horizontale raaklijn
    const top = r2(Math.max(...rings[0].map(p => p[1])));
    for (const t of tris) for (const p of t) { walls.pos.push(r2(p[0] - O[0]), r2(p[1]), r2(p[2] - O[1])); walls.uv.push(r2(p[0] * tx + p[2] * tz), r2(p[1])); walls.top.push(top); }
  } else if (type === 'RoofSurface') {
    nRoof++;
    const top = Math.max(...rings[0].map(p => p[1]));
    for (const t of tris) for (const p of t) { roofs.pos.push(r2(p[0] - O[0]), r2(p[1]), r2(p[2] - O[1])); roofs.h.push(r2(top)); }
  }
});
const bld = Object.values(F.CityObjects).find(o => o.type === 'Building');
const footprint = bld.geometry[0].boundaries[0][0].map(k => [r2(V[k][0]), r2(V[k][2])]);
const at = bld.attributes;
const out = {
  generated: '2026-12-14', source: '3D BAG LoD 2.2 (api.3dbag.nl), CC BY 4.0, 3DGI et al.', pand: src.id,
  crs: 'lokaal ENU (x oost, y NAP, z zuid), oorsprong 51.9090N 4.4860E; pos relatief aan origin',
  origin: O, ground: r2(at.b3_h_maaiveld), roofMax: r2(at.b3_h_dak_max), footprint, walls, roofs,
};
fs.mkdirSync('public/world/maastoren', {recursive: true});
fs.writeFileSync('public/world/maastoren/maastoren.json', JSON.stringify(out));
console.log('wanden', nWall, 'lobby-afgesneden', nClipped, 'daken', nRoof, 'driehoeken', walls.pos.length / 9 + roofs.pos.length / 9, 'bytes', fs.statSync('public/world/maastoren/maastoren.json').size);
