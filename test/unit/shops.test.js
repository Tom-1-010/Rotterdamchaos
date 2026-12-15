import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {shopKind, fitRect, furnish, inRing, localToWorld, SHOP_KINDS} from '../../src/world/shops-plan.js';

test('soort zaak uit naam en OSM-categorie', () => {
  assert.equal(shopKind('Maydonoz Döner Rotterdam', 'eten'), 'kebab');
  assert.equal(shopKind('Albert Heijn', 'super'), 'super');
  assert.equal(shopKind('Bakker Bart', 'eten'), 'bakker');
  assert.equal(shopKind('De Beurs', 'kroeg'), 'cafe');
  assert.equal(shopKind('Starbucks', 'koffie'), 'koffie');
  assert.equal(shopKind('Kunsthal', 'museum'), null);
});

test('binnenruimte past in de voetafdruk achter de gevel', () => {
  const ring = [[0, 0], [12, 0], [12, 15], [0, 15], [0, 0]];
  const R = fitRect(ring, [0, 0], [12, 0], [6, -3]);
  assert.ok(R && R.hw > 3 && R.hd > 3);
  for (const [u, v] of [[-R.hw, -R.hd], [R.hw, -R.hd], [-R.hw, R.hd], [R.hw, R.hd]]) {
    const [x, z] = localToWorld(R, u, v);
    assert.ok(inRing(x, z, ring), `hoek ${u},${v} → ${x},${z} buiten de voetafdruk`);
  }
  // voorgevel ligt aan de straatkant (z ≈ 0), binnen = +z
  const [, zf] = localToWorld(R, 0, -R.hd), [, zb] = localToWorld(R, 0, R.hd);
  assert.ok(zf < 1 && zb > zf);
  assert.equal(fitRect(ring, [0, 0], [2, 0], [1, -1]), null);
});

test('inrichting is deterministisch en blijft binnen de ruimte', () => {
  for (const k of SHOP_KINDS) {
    const a = furnish(k, 4, 6, 'x'), b = furnish(k, 4, 6, 'x');
    assert.deepEqual(a, b);
    assert.ok(a.some(it => it.m || it.box), k + ' heeft inrichting');
    for (const it of a) assert.ok(Math.abs(it.u) <= 4 && Math.abs(it.v) <= 6, k + ' item buiten de ruimte');
  }
});

test('shops.json: unieke ids, deur in de pui', () => {
  const {shops} = JSON.parse(fs.readFileSync(new URL('../../public/world/shops.json', import.meta.url)));
  assert.ok(shops.length >= 30);
  assert.equal(new Set(shops.map(s => s.id)).size, shops.length);
  for (const s of shops) {
    assert.ok(SHOP_KINDS.includes(s.kind));
    assert.ok(Math.abs(s.door.u) + s.door.w / 2 <= s.hw + 1e-6, s.name);
  }
});

test('Kubuswoningen: kubussen raken elkaar, diagonaal verticaal (landmarks/kubus.json)', async () => {
  const {cubeEdge} = await import('../../src/world/kubus.js').catch(() => ({}));
  if (!cubeEdge) return; // three niet laadbaar in deze omgeving
  const d = JSON.parse(fs.readFileSync(new URL('../../public/world/landmarks/kubus.json', import.meta.url)));
  assert.ok(d.cubes.length >= 38 && d.supers.length === 2);
  const a = cubeEdge(d.spacing);
  assert.ok(a > 5.5 && a < 6.8, 'zijde ' + a);
  assert.ok(d.cubes.every(c => Math.abs(c[2] - 25) < .7));
});
