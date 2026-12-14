import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {subtractHole, STYLES} from '../../src/world/stadhuisplein-panden.js';
import {VLOER_POLY} from '../../src/world/stadhuisplein-vloer.js';

const data = JSON.parse(fs.readFileSync(new URL('../../public/world/stadhuisplein/panden.json', import.meta.url), 'utf8'));
const area = poly => { let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; };

test('panden.json: zeven pleinwanden uit 3D BAG met geldige geometrie en bekende stijl', () => {
  assert.equal(data.panden.length, 7);
  assert.match(data.source, /3D BAG/);
  for (const p of data.panden) {
    assert.match(p.id, /^NL\.IMBAG\.Pand\.\d{16}$/);
    assert.ok(STYLES[p.style], 'stijl ' + p.style);
    assert.ok(p.ring.length >= 4 && p.walls.length >= 4 && p.roof.length % 9 === 0);
    assert.ok(p.walls.some(w => w.street), p.id + ' heeft een straatgevel');
    for (const w of p.walls) {
      assert.equal(w.upper.length % 6, 0); assert.equal(w.plinth.length % 6, 0);
      assert.ok(Math.abs(Math.hypot(...w.n) - 1) < .02);
      if (!w.street) assert.equal(w.plinth.length, 0);
      for (let i = 1; i < w.plinth.length; i += 2) assert.ok(w.plinth[i] <= p.ground + .01, 'plint boven plinthoogte');
    }
    assert.ok(p.hmax - p.g > 8 && p.hmax - p.g < 50, 'hoogte ' + p.id);
  }
});

test('gat voor een interieurdeur: stukken samen = driehoek min gat', () => {
  const tri = [[0, 0], [10, 0], [0, 10]];
  const parts = subtractHole(tri, 2, 4, 3);
  const sum = parts.reduce((s, p) => s + area(p), 0);
  assert.ok(Math.abs(sum - (50 - 2 * 3)) < 1e-6, 'oppervlak ' + sum);
  // driehoek geheel buiten het gat blijft intact
  const far = subtractHole([[20, 0], [30, 0], [20, 5]], 2, 4, 3);
  assert.ok(Math.abs(far.reduce((s, p) => s + area(p), 0) - 25) < 1e-6);
});

test('pleinvloer omvat de terrassen', () => {
  const inPoly = (x, z, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
  for (const [x, z] of [[-600, -1485], [-560, -1505], [-640, -1475]]) assert.ok(inPoly(x, z, VLOER_POLY));
});
