import test from 'node:test';
import assert from 'node:assert/strict';
import {VEHICLES, VEHICLE_IDS, getVehicleDef, validateCatalog, weightedVehicle, dutchPlate, STANDARD_PARTS} from '../../src/vehicles/catalog.js';
import {VehicleInventory, defaultVehicleItems} from '../../src/vehicles/inventory.js';
import {VehicleControls} from '../../src/vehicles/interaction.js';

test('catalogus is compleet en consistent', () => {
  const r = validateCatalog();
  assert.deepEqual(r.errors, []);
  assert.ok(r.count >= 12, 'minstens 12 gangbare Nederlandse modellen');
  for (const id of ['vw_golf', 'vw_polo', 'vw_transporter', 'volvo_v60', 'mercedes_b', 'mercedes_vito', 'mercedes_sprinter', 'bmw_3', 'audi_a3', 'toyota_yaris', 'renault_clio']) {
    assert.ok(VEHICLES[id], `model ${id} ontbreekt`);
  }
  assert.equal(new Set(VEHICLE_IDS).size, VEHICLE_IDS.length);
  for (const d of VEHICLE_IDS.map(getVehicleDef)) {
    assert.ok(d.body.L > 3 && d.body.L < 7, d.id + ' lengte');
    assert.ok(d.body.W > 1.4 && d.body.W < 2.2, d.id + ' breedte');
    assert.ok(d.body.H > 1.2 && d.body.H < 2.6, d.id + ' hoogte');
    assert.ok(d.maxSpeed > 20 && d.maxSpeed < 50, d.id + ' snelheid');
    assert.ok(d.inventoryL > 0);
  }
  assert.ok(STANDARD_PARTS.doors.length === 4);
});

test('gewogen modelkeuze en kentekens zijn deterministisch/valide', () => {
  let n = 0; const rnd = () => (n++ % 10) / 10;
  const def = weightedVehicle(['vw_golf', 'volvo_v60'], 'trafficWeight', rnd);
  assert.ok(def?.id);
  for (let i = 0; i < 100; i++) assert.match(dutchPlate(() => i / 100), /^[A-Z0-9]{1,3}-[A-Z0-9]{1,3}-[A-Z0-9]{1,3}$/);
});

test('voertuiginventaris respecteert capaciteit', () => {
  const inv = new VehicleInventory({capacityL: 10, items: defaultVehicleItems({style: 'hatch'})});
  assert.ok(inv.freeL <= 10);
  assert.equal(inv.add({id: 'box', name: 'Doos', weightL: 4}), true);
  assert.throws(() => inv.add({id: 'box', name: 'Doos', weightL: 4}, {qty: 2}));
  assert.equal(inv.find('box').quantity, 1);
  assert.equal(inv.add({id: 'box', name: 'Doos', weightL: 4}), true);
  assert.equal(inv.find('box').quantity, 2);
  assert.equal(inv.usedL, 10);
  inv.remove('box');
  assert.equal(inv.find('box').quantity, 1);
  const snap = inv.snapshot(); inv.clear(); assert.equal(inv.items.length, 0);
  inv.restore(snap); assert.equal(inv.find('box').quantity, 1);
  assert.throws(() => new VehicleInventory({capacityL: 0}));
});

function mockVehicle() {
  const mkNode = angle => ({rotation: {x: 0, y: 0, z: 0}, userData: {openAngle: angle}});
  const parts = {
    doors: [
      {id: 'door_FL', node: mkNode(1.1), openAngle: 1.1},
      {id: 'door_FR', node: mkNode(-1.1), openAngle: -1.1},
      {id: 'door_RL', node: mkNode(1.1), openAngle: 1.1},
      {id: 'door_RR', node: mkNode(-1.1), openAngle: -1.1},
    ],
    hood: {node: mkNode(-1), openAngle: -.92},
    trunk: {node: mkNode(1), openAngle: 1.05},
    mirrors: [{id: 'mirror_L', node: {rotation: {x: 0, y: 0, z: 0}}, side: -1, foldAngle: -1.15}, {id: 'mirror_R', node: {rotation: {x: 0, y: 0, z: 0}}, side: 1, foldAngle: 1.15}],
    wheels: [],
    paintMaterials: [{userData: {baseColor: 0x2b4d78}, color: {setHex() { return this; }, multiplyScalar() { return this; }}}],
    headlightMats: [], taillightMats: [], drlMats: [], reverseMats: [], indicatorMats: {FL: [], FR: [], RL: [], RR: []},
    headMat: {emissiveIntensity: 0}, tailMat: {emissiveIntensity: 0}, blink: {emissiveIntensity: 0},
  };
  const v = {group: {userData: {parts}}, speed: 0, steerVis: 0, health: 100, plate: 'AB-123-C'};
  return {v, parts};
}

test('voertuigbesturing opent deuren, motorkap, klep en verlichting', () => {
  const {v, parts} = mockVehicle();
  const c = new VehicleControls(v, getVehicleDef('vw_golf'));
  assert.equal(c.openDoor('door_FL'), true);
  c.update(.5); assert.ok(parts.doors[0].node.rotation.y > 0);
  c.closeDoor('door_FL'); c.update(.5);
  assert.equal(c.toggleHood(), true); c.update(.5); assert.ok(parts.hood.node.rotation.x < 0);
  assert.equal(c.toggleTrunk(), true); c.update(.5); assert.ok(parts.trunk.node.rotation.x > 0);
  c.setLights(true); assert.equal(c.lightsOn, true); assert.ok(parts.headMat.emissiveIntensity > 0);
  assert.equal(c.setIndicator('left'), 'left'); c.update(.4); assert.equal(c.indicator, 'left');
  assert.equal(c.toggleMirrors(), true); c.update(.5); assert.ok(parts.mirrors[0].node.rotation.y < 0);
  c.impact('front', 40); assert.equal(c.damage.front, 40); assert.ok(c.damage.engine > 0);
  c.wreck(); assert.equal(c.lightsOn, false);
  c.repair(); assert.equal(c.damage.front, 0);
});

test('standaardknooppuntnamen zijn uniek', () => {
  const names = [STANDARD_PARTS.body, ...STANDARD_PARTS.doors, STANDARD_PARTS.hood, STANDARD_PARTS.trunk, ...STANDARD_PARTS.wheels, ...STANDARD_PARTS.mirrors];
  assert.equal(new Set(names).size, names.length);
});

test('Audi RS 3 Sportback: sportvariant met eigen maten, motor en standaardlak', () => {
  const d = getVehicleDef('audi_rs3');
  assert.ok(d, 'audi_rs3 ontbreekt');
  assert.equal(d.body.sport, 'rs');
  assert.ok(Math.abs(d.body.L - 4.389) < .01 && Math.abs(d.body.W - 1.851) < .01 && Math.abs(d.body.wb - 2.631) < .01);
  assert.equal(d.engine.cylinders, 5);
  assert.ok(d.maxSpeed > getVehicleDef('audi_a3').maxSpeed, 'RS 3 sneller dan A3');
  assert.equal(typeof d.paint, 'number');
  assert.ok(d.body.plateY < d.body.badgeY, 'kenteken onder het logo in de grille');
});
