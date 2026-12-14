import test from 'node:test';
import assert from 'node:assert/strict';
import {Structures, stairCore, clipSegment, pointInPoly, rampHeight, STEP} from '../../src/world/structures.js';

const sq = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

test('clipSegment knipt een lijn op de contour', () => {
  const poly = sq(0, 0, 10, 10);
  const parts = clipSegment([-5, 5], [15, 5], poly);
  assert.equal(parts.length, 1);
  assert.ok(Math.abs(parts[0][0][0]) < 1e-9 && Math.abs(parts[0][1][0] - 10) < 1e-9);
  // L-vorm: twee stukken
  const L = [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]];
  assert.equal(clipSegment([2, 7], [12, 7], L).length, 1);
  assert.equal(clipSegment([-1, 2], [12, 2], L).length, 1);
  assert.ok(pointInPoly(2, 7, L) && !pointInPoly(7, 7, L));
});

test('loopvlakken: hoogste vlak binnen opstaphoogte, gaten en hellingen', () => {
  const st = new Structures();
  st.add({name: 'test', footprint: sq(0, 0, 20, 20), slabs: [
    {poly: sq(0, 0, 20, 20), y: 0},
    {poly: sq(0, 0, 20, 20), y: 3, holes: [sq(10, 0, 20, 4)]},
  ], ramps: [{a: [10, 2], b: [20, 2], w: 3, y0: 0, y1: 3}]});
  assert.equal(st.surface(5, 5, 0), 0);
  assert.equal(st.surface(5, 5, 3), 3);
  assert.equal(st.surface(5, 5, 3 - STEP - 0.1), 0, 'boven opstaphoogte telt de verdieping niet');
  assert.equal(st.surface(5, 5), 0, 'zonder hoogte: laagste vlak');
  // op de helling (in het gat van de verdieping)
  assert.ok(Math.abs(st.surface(15, 2, 1.5) - 1.5) < 1e-9);
  assert.ok(Math.abs(rampHeight(st.list[0].ramps[0], 15, 2) - 1.5) < 1e-9);
  assert.ok(isNaN(st.surface(30, 30, 0)));
  assert.ok(st.at(5, 5) && !st.at(25, 5) && st.at(20.5, 5, 1));
});

test('wanden botsen alleen op hun eigen verdieping', () => {
  const st = new Structures();
  st.add({name: 'w', footprint: sq(0, 0, 20, 20), walls: [[10, 0, 10, 20, 0, 3]]});
  const p = {x: 9.8, z: 5, y: 0};
  assert.ok(st.collide(p, .5));
  assert.ok(p.x <= 9.5 + 1e-9);
  const q = {x: 9.8, z: 5, y: 3.2};
  assert.ok(!st.collide(q, .5));
  assert.equal(q.x, 9.8);
});

test('camerastraal stopt bij wand en plafond', () => {
  const st = new Structures();
  st.add({name: 'c', footprint: sq(0, 0, 20, 20), slabs: [{poly: sq(0, 0, 20, 20), y: 3}], walls: [[10, 0, 10, 20, 0, 3]]});
  const d = st.rayClip({x: 5, y: 1.5, z: 5}, {x: 1, y: 0, z: 0}, 20, 0);
  assert.ok(Math.abs(d - 5) < 1e-6);
  const up = st.rayClip({x: 5, y: 1.5, z: 5}, {x: 0, y: 1, z: 0}, 20, 0);
  assert.ok(Math.abs(up - 1.5) < 1e-6);
});

test('trappenhuis verbindt twee verdiepingen zonder sprongen', () => {
  const st = new Structures();
  const core = stairCore([10, 10], [1, 0], 7, 0, 3.3);
  st.add({name: 't', footprint: sq(0, 0, 20, 20), slabs: [
    {poly: sq(0, 0, 20, 20), y: 0}, {poly: sq(0, 0, 20, 20), y: 3.3, holes: [core.hole]}, core.landing,
  ], ramps: core.ramps});
  // loop het pad: trap 1 op (v = -0,65), bordes, trap 2 op (v = +0,65), verdieping
  const path = [];
  for (let u = -4; u <= 3.4; u += .1) path.push([10 + u, 10 - .65]);
  for (let v = -.65; v <= .65; v += .1) path.push([10 + 3.3, 10 + v]);
  for (let u = 3.3; u >= -4.5; u -= .1) path.push([10 + u, 10 + .65]);
  let y = 0;
  for (const [x, z] of path) {
    const h = st.surface(x, z, y);
    assert.ok(!isNaN(h), `geen vloer op ${x.toFixed(2)},${z.toFixed(2)}`);
    assert.ok(Math.abs(h - y) < .45, `sprong ${y.toFixed(2)} → ${h.toFixed(2)} op ${x.toFixed(2)},${z.toFixed(2)}`);
    y = h;
  }
  assert.ok(Math.abs(y - 3.3) < 1e-9);
});
