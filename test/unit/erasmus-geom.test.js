import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import sharp from 'sharp';
import {nwbChains, centerline, heightProfile, locate, atS, resample, polyLength, PROFILE, HALF_WIDTH} from '../../src/world/erasmus-geom.js';

const roads = JSON.parse(fs.readFileSync('public/world/roads.json', 'utf8')).nodes;
const T = JSON.parse(fs.readFileSync('public/world/terrain.json', 'utf8'));
async function raster(file, mask) {
  const {data} = await sharp(file).ensureAlpha().raw().toBuffer({resolveWithObject: true});
  const o = new Float32Array(T.width * T.height);
  for (let i = 0; i < o.length; i++) { o[i] = (data[i * 4] * 256 + data[i * 4 + 1]) / 100 - 50; if (mask && data[i * 4 + 2] < 128) o[i] = NaN; }
  return (x, z) => o[Math.floor((z - T.z0) / T.cell) * T.width + Math.floor((x - T.x0) / T.cell)];
}

test('synthetisch: hartlijn ligt midden tussen twee rijrichtingen', () => {
  // twee evenwijdige rijbanen (noord→zuid en zuid→noord) op x = ±6
  const nodes = [];
  for (let i = 0; i <= 20; i++) nodes.push([-6, i * 10, 0, 1, i < 20 ? [i + 1] : [], 'Brug']);
  for (let i = 0; i <= 20; i++) nodes.push([6, 200 - i * 10, 0, 1, i < 20 ? [21 + i + 1] : [], 'Brug']);
  const ch = nwbChains(nodes, 'Brug');
  assert.equal(ch.length, 2);
  const st = centerline(nodes, {name: 'Brug', step: 2});
  assert.ok(st.length > 90);
  for (const p of st) assert.ok(Math.abs(p.x) < 1e-6, `x=${p.x}`);
  assert.ok(st[0].z < st[st.length - 1].z, 'noord → zuid');
  const L = locate(st, 3, 101);
  assert.ok(Math.abs(L.o + 3) < 1e-6 || Math.abs(L.o - 3) < 1e-6);
  assert.ok(Math.abs(L.s - st.find(p => Math.abs(p.z - 101) < 1.01).s) < 2.1);
});

test('synthetisch: hoogteprofiel negeert gaten en uitschieters', () => {
  const pts = resample([[0, 0], [0, 400]], 2);
  const st = pts.map((p, i) => ({s: i * 2, x: p[0], z: p[1], dx: 0, dz: 1, rx: -1, rz: 0}));
  const truth = z => 5 + 10 * Math.sin(Math.PI * z / 400);
  const sample = (x, z) => (Math.abs(z - 150) < 3 ? -7 : Math.abs(z - 250) < 2 ? NaN : truth(z));
  const P = heightProfile(st, sample, () => 0);
  for (let i = P.first; i <= P.last; i++) assert.ok(Math.abs(P.h[i] - truth(st[i].z)) < .35, `z=${st[i].z} h=${P.h[i]}`);
  assert.equal(atS(st, [1, 3], 1), 2);
});

test('Erasmusbrug: as volgt de echte NWB-weg, incl. de boog naar het Vasteland', () => {
  const st = centerline(roads);
  assert.ok(st, 'hartlijn gevonden');
  const L = polyLength(st.map(p => [p.x, p.z]));
  assert.ok(L > 700 && L < 900, `lengte ${L}`);
  // noordkant loopt vrijwel zuidwaarts (aanbrug Vasteland), de overspanning zuidoostwaarts
  assert.ok(st[5].dz > .9, 'boog noord');
  const mid = st[Math.floor(st.length / 2)];
  assert.ok(mid.dx > .75 && mid.dz > .45, `richting overspanning ${mid.dx},${mid.dz}`);
  // pyloon (luchtfoto: ±81, 8) ligt op de as
  const P = locate(st, 81, 8);
  assert.ok(Math.abs(P.o) < 3, `pyloon dwars ${P.o}`);
  // dwarsprofiel sluit en is 33,8 m breed
  for (let i = 1; i < PROFILE.length; i++) assert.equal(PROFILE[i][0], PROFILE[i - 1][1]);
  assert.equal(PROFILE[PROFILE.length - 1][1], HALF_WIDTH);
  assert.ok(Math.abs(2 * HALF_WIDTH - 33.8) < .01);
});

test('Erasmusbrug: hoogteprofiel uit het dekraster is glad en realistisch', async () => {
  const deck = await raster('public/world/deck.png', true), ground = await raster('public/world/heights.png', false);
  const st = centerline(roads);
  const P = heightProfile(st, deck, ground);
  assert.ok(P);
  const h = P.h.slice(P.first, P.last + 1);
  const top = Math.max(...h);
  assert.ok(top > 14.5 && top < 16.5, `hoogste punt ${top}`);
  assert.ok(st[P.last].s - st[P.first].s > 550, 'brug over de hele Maas');
  // geen sprongen (gaten/pyloonvoet in de brondata): helling < 5,5 % (basculedeel ±5 %), geen knik > 1 %
  for (let i = 1; i < h.length; i++) assert.ok(Math.abs(h[i] - h[i - 1]) / 2 < .055, `helling bij ${i}`);
  for (let i = 2; i < h.length; i++) assert.ok(Math.abs(h[i] - 2 * h[i - 1] + h[i - 2]) / 2 < .01, `knik bij ${i}`);
});
