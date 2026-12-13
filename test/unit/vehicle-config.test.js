import test from 'node:test';
import assert from 'node:assert/strict';
import {SPECS} from '../../src/game/vehicles.js';
import {TYPE_DIMS, PART_STORAGE, partList, storageForPart, storageSpec, defaultState, PIVOTS} from '../../src/game/vehicle-config.js';

test('opgeslagen afmetingen per type blijven gelijk aan de voertuiggeometrie', () => {
  for (const [type, dims] of Object.entries(TYPE_DIMS)) {
    const s = SPECS[type];
    assert.ok(s, 'ontbrekend type ' + type);
    assert.equal(dims.L, s.L, type + ' lengte');
    assert.equal(dims.W, s.W, type + ' breedte');
    assert.equal(dims.H, s.H, type + ' hoogte');
  }
});

test('elk type heeft opslaglocaties met volume, gewicht en maximale maat', () => {
  for (const type of Object.keys(TYPE_DIMS)) {
    const spec = storageSpec(type);
    assert.ok(Object.keys(spec).length >= 3, type);
    for (const [id, s] of Object.entries(spec)) {
      if (s.parking) continue;
      assert.ok(s.volume > 0, `${type}.${id} volume`);
      assert.ok(s.weight > 0, `${type}.${id} gewicht`);
      assert.ok(s.maxLength > 0, `${type}.${id} maxLength`);
      assert.ok(s.name, `${type}.${id} naam`);
    }
  }
  assert.ok(storageSpec('van').cargo, 'bestelbus heeft een laadruimte');
  assert.ok(storageSpec('truck').cargo, 'vrachtwagen heeft een laadbak');
  assert.ok(storageSpec('hatch', {parking: true}).parking, 'parkeervakken zijn losse slots');
});

test('onderdeel → opslaglocatie en toegangspoort', () => {
  assert.deepEqual(storageForPart('hatch', 'glovebox'), ['glovebox']);
  assert.deepEqual(storageForPart('hatch', 'trunk'), ['trunk']);
  assert.deepEqual(storageForPart('van', 'trunk'), ['trunk', 'cargo']);
  assert.ok(!storageForPart('hatch', 'doorFL').length);
  assert.ok(PART_STORAGE.hood.length === 0);
});

test('onderdeellijst: slotbare deuren, ruiten met glas, schuifdeur bij bestelbus', () => {
  const car = partList('hatch');
  for (const k of ['doorFL', 'doorFR', 'doorRL', 'doorRR', 'hood', 'trunk', 'windowFL', 'glovebox', 'consoleLid']) assert.ok(car.some(p => p.key === k), k);
  assert.equal(car.find(p => p.key === 'glovebox').lock, true);
  assert.equal(car.find(p => p.key === 'consoleLid').lock, false);
  assert.equal(car.find(p => p.key === 'windowFL').glass, true);
  assert.ok(partList('van').some(p => p.key === 'doorSL'));
  assert.equal(new Set(car.map(p => p.key)).size, car.length);
});

test('standaardstatus: sloten, capaciteit, schade nul', () => {
  const st = defaultState('hatch', {locked: true});
  assert.equal(st.locked, true);
  assert.equal(st.parts.doorFL.locked, true);
  assert.equal(st.parts.consoleLid.locked, false);
  assert.equal(st.parts.doorFL.damage, 0);
  assert.equal(st.fuel.capacity, 55);
  assert.ok(PIVOTS.doorFL.hinge[0] > 0 && PIVOTS.doorFR.hinge[0] < 0);
});
