import test from 'node:test';
import assert from 'node:assert/strict';
import {vehicleMenuTarget} from '../../src/game/vehicle-target.js';
import {nearestEntry} from '../../src/game/item-target.js';

const car = (x = 0, z = 0, yaw = 0, len = 4.28, wid = 1.79) => ({group:{position:{x, y:0, z}}, yaw, len, wid, wrecked:false});
const at = (x, z) => ({group:{position:{x, y:0, z}}, yaw:0, mode:'foot'});

test('flanken: voor- of achterdeur aan de kant van de speler', () => {
  const v = car(0, 0);
  assert.equal(vehicleMenuTarget({player: at(1.6, 1.2), vehicles: [v]}).part, 'doorFR');
  assert.equal(vehicleMenuTarget({player: at(1.6, -1.2), vehicles: [v]}).part, 'doorRR');
  assert.equal(vehicleMenuTarget({player: at(-1.6, .3), vehicles: [v]}).part, 'doorFL');
  assert.equal(vehicleMenuTarget({player: at(-1.6, -2.2), vehicles: [v]}).part, 'doorRL');
});

test('achter of voor de wagen: kofferbak respectievelijk motorkap', () => {
  const v = car(0, 0);
  assert.equal(vehicleMenuTarget({player: at(0, 5), vehicles: [v]}).part, 'trunk');
  assert.equal(vehicleMenuTarget({player: at(0, -5), vehicles: [v]}).part, 'hood');
});

test('gedraaide wagen: lokaal frame volgt de yaw', () => {
  const v = car(0, 0, Math.PI / 2);
  assert.equal(vehicleMenuTarget({player: at(5, 0), vehicles: [v]}).part, 'trunk');
  assert.equal(vehicleMenuTarget({player: at(-5, 0), vehicles: [v]}).part, 'hood');
  assert.equal(vehicleMenuTarget({player: at(2, -1.5), vehicles: [v]}).part, 'doorFR');
});

test('te ver weg of een wrak: geen doel', () => {
  assert.equal(vehicleMenuTarget({player: at(12, 0), vehicles: [car(0, 0)]}), null);
  assert.equal(vehicleMenuTarget({player: at(2, 0), vehicles: [{...car(0, 0), wrecked: true}]}), null);
});

test('dichtstbijzijnde voorwerp binnen de pakstraal', () => {
  const list = [{id: 'a', position: {x: 2.0, z: 0}}, {id: 'b', position: {x: .6, z: .4}}, {id: 'c', position: {x: 12, z: 0}}];
  assert.equal(nearestEntry(list, {x: 0, z: 0}).id, 'b');
  assert.equal(nearestEntry(list, {x: 12, z: 0}, .5).id, 'c');
  assert.equal(nearestEntry([], {x: 0, z: 0}), null);
});
