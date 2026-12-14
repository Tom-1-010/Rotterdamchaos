import test from 'node:test';
import assert from 'node:assert/strict';
import {NOTES, COINS, DENOMINATIONS, breakdown, breakdownTotal, visiblePieces, denomLabel, denomById} from '../../src/game/euro.js';

test('alle zeven biljetten en acht munten, aflopend gesorteerd', () => {
  assert.equal(NOTES.length, 7);
  assert.equal(COINS.length, 8);
  const c = DENOMINATIONS.map((d) => d.cents);
  assert.deepEqual(c, [...c].sort((a, b) => b - a));
  assert.equal(new Set(DENOMINATIONS.map((d) => d.id)).size, 15);
});

test('officiële maten kloppen (biljet 5 en 500, munt €2 en 1 cent)', () => {
  assert.equal(denomById('note5').w, .120); assert.equal(denomById('note5').h, .062);
  assert.equal(denomById('note500').w, .160); assert.equal(denomById('note500').h, .082);
  assert.equal(denomById('coin200').d, .02575);
  assert.equal(denomById('coin1').d, .01625);
});

test('breakdown: som exact, gulzig, ongeldig → leeg', () => {
  const b = breakdown(37.88);
  assert.equal(breakdownTotal(b), 37.88);
  assert.deepEqual(b.map((p) => p.denom.id + 'x' + p.count),
    ['note20x1', 'note10x1', 'note5x1', 'coin200x1', 'coin50x1', 'coin20x1', 'coin10x1', 'coin5x1', 'coin2x1', 'coin1x1']);
  for (const x of [0, -3, NaN, 'abc', undefined]) assert.deepEqual(breakdown(x), []);
  for (const x of [1, 5, 60, 80, 0.01, 999.99, 1234.56]) assert.equal(breakdownTotal(breakdown(x)), x);
});

test('visiblePieces beperkt het aantal getekende stukken', () => {
  const v = visiblePieces(breakdown(1500), 4);
  assert.equal(v.reduce((s, p) => s + p.shown, 0), 3); // 3 × €500 (alleen één coupure)
  const w = visiblePieces([{denom: denomById('coin1'), count: 90}], 24);
  assert.equal(w[0].shown, 24); assert.equal(w[0].count, 90);
});

test('labels', () => {
  assert.equal(denomLabel(denomById('note20')), '€20');
  assert.equal(denomLabel(denomById('coin200')), '€2');
  assert.equal(denomLabel(denomById('coin50')), '50 cent');
});
