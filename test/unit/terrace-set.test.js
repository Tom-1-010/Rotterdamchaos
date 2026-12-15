import test from 'node:test';
import assert from 'node:assert/strict';
import {buildTerraceModel} from '../../src/world/terrace-set.js';

test('terrasmodel: lichtgewicht, gecentreerd en op tafelhoogte', () => {
  const m = buildTerraceModel();
  const tris = m.geometry.attributes.position.count / 3;
  assert.ok(tris >= 250 && tris <= 800, 'driehoeken ' + tris);
  assert.ok(m.geometry.attributes.color && m.geometry.attributes.normal);
  m.geometry.computeBoundingBox();
  const bb = m.geometry.boundingBox;
  assert.ok(Math.abs(bb.min.y) < 1e-4, 'onderkant op maaiveld');
  assert.ok(Math.abs(bb.min.x + bb.max.x) < 1e-3 && Math.abs(bb.min.z + bb.max.z) < 1e-3, 'gecentreerd in x/z');
  assert.ok(m.height > .75 && m.height < 1.0, 'hoogte ' + m.height);
  assert.equal(m.materials.vertexColors, true);
});
