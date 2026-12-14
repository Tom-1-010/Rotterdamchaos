import test from 'node:test';
import assert from 'node:assert/strict';
import {orientationFor, transformPositions, bboxOf, wheelCenters, classifyTriangles, splitPrimitive} from '../../scripts/lib/meshy-vehicle.mjs';
import {MeshyClient} from '../../scripts/lib/meshy.mjs';

test('oriëntatie: langste horizontale as wordt z', () => {
  assert.equal(orientationFor({min: [0, 0, 0], max: [4, 1, 2]}), Math.PI / 2);
  assert.equal(orientationFor({min: [0, 0, 0], max: [2, 1, 4]}), 0);
  const p = transformPositions(Float32Array.from([4, 0, 0]), {rotY: Math.PI / 2});
  assert.ok(Math.abs(p[2]) > 3.9 && Math.abs(p[0]) < 1e-6);
});

test('wielen worden gesplitst van de carrosserie', () => {
  const dims = {W: 1.7, wb: 2.4, r: 0.3};
  const c = wheelCenters(dims);
  // één driehoek in het linkervoorwiel (buitenkant), één bovenop de carrosserie
  const pos = Float32Array.from([
    ...[c.FL[0], c.FL[1], c.FL[2]], ...[c.FL[0], c.FL[1] + .1, c.FL[2]], ...[c.FL[0], c.FL[1], c.FL[2] + .1],
    0, 1.2, 0, .1, 1.2, 0, 0, 1.2, .1,
  ]);
  const idx = Uint32Array.from([0, 1, 2, 3, 4, 5]);
  const labels = classifyTriangles(pos, idx, dims);
  assert.deepEqual(labels, ['FL', 'body']);
  const s = splitPrimitive({POSITION: {array: pos, size: 3}}, idx, labels);
  assert.equal(s.FL.indices.length, 3);
  assert.equal(s.body.attrs.POSITION.array.length, 9);
  assert.deepEqual(bboxOf(pos).max[1] > 1.19, true);
});

test('Meshy-client weigert zonder sleutel en bewaakt het creditplafond', async () => {
  assert.throws(() => new MeshyClient({key: ''}), /MESHY_API_KEY/);
  const calls = [];
  const fakeFetch = async (url, o) => { calls.push(o.method + ' ' + url); return {ok: true, text: async () => JSON.stringify(url.endsWith('balance') ? {balance: 500} : {result: 'x'})}; };
  const c = new MeshyClient({key: 'k', cap: 30, fetchImpl: fakeFetch});
  await c.textToMesh('auto'); // 20 <= 30
  c.balance = 480; // 20 uitgegeven; volgende taak (20) zou 40 > 30 zijn
  const f2 = async (url, o) => ({ok: true, text: async () => JSON.stringify(url.endsWith('balance') ? {balance: 480} : {result: 'y'})});
  c.fetch = f2;
  await assert.rejects(() => c.textToMesh('auto2'), /creditplafond/);
});
