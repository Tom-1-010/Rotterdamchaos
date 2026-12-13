import test from 'node:test';
import assert from 'node:assert/strict';
import {PLEIN, SKIHUT, pointInPoly, inPlein} from '../../src/world/stadhuisplein.js';

test('Stadhuisplein: gemeten vlakken liggen op het plein', () => {
  for (const k of ['T1', 'T2', 'WINTERTUIN']) for (const [x, z] of PLEIN[k]) assert.ok(inPlein(x, z), k);
  assert.ok(pointInPoly(-620, -1475, PLEIN.T1));
  assert.ok(!pointInPoly(-620, -1440, PLEIN.T1));
});

test('De Après Skihut: interieur achter de BGT-uitbouw, POI binnen het pand', () => {
  // voorgevel ligt 25 cm vóór het BGT-segment (-639,5;-1483,7)→(-634,3;-1485,6)
  const d = (() => { const [x, z] = SKIHUT.front, ax = -639.5, az = -1483.7, bx = -634.3, bz = -1485.6;
    const dx = bx - ax, dz = bz - az; return Math.abs((x - ax) * dz - (z - az) * dx) / Math.hypot(dx, dz); })();
  assert.ok(Math.abs(d - .25) < .05, 'afstand voorgevel ' + d);
  // middelpunt ligt binnen (noordelijker dan de gevel) en de OSM-POI (-641,4;-1491,5) binnen 4 m van het interieur
  assert.ok(SKIHUT.cz < SKIHUT.front[1]);
  assert.ok(Math.hypot(SKIHUT.cx + 641.4, SKIHUT.cz + 1491.5) < SKIHUT.hd + 1);
});
