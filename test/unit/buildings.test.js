// Politiebureau Doelwater en parkeergarage Meent: plan is consistent en elke verdieping is lopend bereikbaar.
import test from 'node:test';
import assert from 'node:assert/strict';
import {Structures, pointInPoly} from '../../src/world/structures.js';
import {planDoelwater, DW} from '../../src/world/doelwater-plan.js';
import {planMeent, MG} from '../../src/world/meent-plan.js';

function segCross(ax, az, bx, bz, w) {
  const d = (bx - ax) * (w[3] - w[1]) - (bz - az) * (w[2] - w[0]);
  if (Math.abs(d) < 1e-12) return false;
  const t = ((w[0] - ax) * (w[3] - w[1]) - (w[1] - az) * (w[2] - w[0])) / d;
  const u = ((w[0] - ax) * (bz - az) - (w[1] - az) * (bx - ax)) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}
// loopt (breedte-eerst, raster h) vanaf de straat rond het pand; buiten de contour is de straat vlak op g0
function walk(def, g0, h = 0.45) {
  const st = new Structures(), S = st.add(def);
  const [x0, z0, x1, z1] = [Math.min(...def.footprint.map(p => p[0])) - 4, Math.min(...def.footprint.map(p => p[1])) - 4, Math.max(...def.footprint.map(p => p[0])) + 4, Math.max(...def.footprint.map(p => p[1])) + 4];
  const nx = Math.ceil((x1 - x0) / h), nz = Math.ceil((z1 - z0) / h);
  const X = i => x0 + i * h, Z = j => z0 + j * h;
  const ground = (x, z, y) => { const s = st.surface(x, z, y); return isNaN(s) ? (pointInPoly(x, z, def.footprint) ? NaN : g0) : s; };
  const seen = new Set(), queue = [[0, 0, g0]], reached = [];
  const key = (i, j, y) => i + ',' + j + ',' + Math.round(y * 10);
  seen.add(key(0, 0, g0));
  while (queue.length) {
    const [i, j, y] = queue.pop();
    reached.push([X(i), y, Z(j)]);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a > nx || b > nz) continue;
      const y2 = ground(X(a), Z(b), y + 0.45);
      if (isNaN(y2) || y2 > y + 0.5) continue;
      const k = key(a, b, y2);
      if (seen.has(k)) continue;
      // wand ertussen op voethoogte?
      const mx = (X(i) + X(a)) / 2, mz = (Z(j) + Z(b)) / 2, cell = 6;
      const list = S.grid.get(Math.floor(mx / cell) * 100003 + Math.floor(mz / cell)) || [];
      if (list.some(n => { const w = S.walls[n]; return Math.max(y, y2) >= w[4] - 0.35 && Math.min(y, y2) < w[5] - 0.2 && segCross(X(i), Z(j), X(a), Z(b), w); })) continue;
      seen.add(k); queue.push([a, b, y2]);
    }
  }
  return {st, S, reached};
}

test('Doelwater: plan compileert zonder losse deuren en met alle lagen', () => {
  const plan = planDoelwater(0.15), c = plan.compile();
  assert.equal(DW.levels.length, 8);
  assert.deepEqual(c.visual.doors.filter(d => !d.placed || !d.placed.length).map(d => d.p), []);
  assert.ok(c.structure.walls.length > 1000 && c.structure.slabs.length > 30 && c.structure.ramps.length > 40);
  for (const w of c.structure.walls) assert.ok(w.every(Number.isFinite) && w[5] > w[4]);
  assert.equal(DW.courtSlots.length, 6);
});

test('Doelwater: elke verdieping en het dakterras zijn vanaf de straat te belopen', () => {
  const plan = planDoelwater(0.15), c = plan.compile();
  const {reached, st} = walk(c.structure, DW.levels[0]);
  for (let k = 0; k < DW.levels.length; k++) {
    const L = DW.levels[k];
    assert.ok(reached.some(p => Math.abs(p[1] - L) < 0.12), 'laag ' + k + ' (' + L.toFixed(2) + ') niet bereikt');
  }
  const zones = new Set(reached.map(p => st.zoneAt(p[0], p[1] - .1, p[2])?.zone.name).filter(Boolean));
  for (const z of ['Publieksbalie', 'Cellencomplex', 'Dakterras']) assert.ok([...zones].some(n => n.includes(z)), z + ' niet bereikt: ' + [...zones]);
});

test('Meent: 2 parkeerdekken + podium, vakken liggen op het dek', () => {
  const plan = planMeent(-0.3), c = plan.compile();
  assert.deepEqual(c.visual.doors.filter(d => !d.placed || !d.placed.length).map(d => d.p), []);
  assert.ok(MG.slots.length > 400 && MG.houses.length > 20);
  const st = new Structures(); st.add(c.structure);
  for (const s of MG.slots) assert.ok(Math.abs(st.surface(s[0], s[1], s[3] + .3) - s[3]) < .05, 'vak zweeft: ' + s);
  const {reached} = walk(c.structure, MG.levels[0]);
  for (const L of MG.levels) assert.ok(reached.some(p => Math.abs(p[1] - L) < .12), 'niveau ' + L + ' niet bereikt');
});

test('Meent: helling is berijdbaar (≤ 15 %) en sluit aan op beide dekken', () => {
  const plan = planMeent(-0.3), c = plan.compile(), r = c.structure.ramps.find(x => x.kind === 'ramp' || Math.abs(x.y1 - x.y0) > 2);
  const len = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]);
  assert.ok(Math.abs(r.y1 - r.y0) / len <= .15);
  assert.ok(Math.abs(Math.min(r.y0, r.y1) - MG.levels[0]) < .01 && Math.abs(Math.max(r.y0, r.y1) - MG.levels[1]) < .01);
});

test('looptest is streng: zonder trappen blijft alles op de begane grond', () => {
  const c = planDoelwater(0.15).compile();
  c.structure.ramps = [];
  const {reached} = walk(c.structure, DW.levels[0]);
  assert.ok(!reached.some(p => p[1] > DW.levels[0] + 1));
});
