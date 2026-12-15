import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WEAPONS, WEAPON_ORDER, createWeaponState, spreadDirections, raySphereHit, rangeFalloff
} from '../../src/game/weapons.js';
import {createInventory} from '../../src/game/inventory.js';

test('standaarduitrusting: vuisten en pistool, pistool met vol magazijn', () => {
  const w = createWeaponState();
  assert.equal(w.equipped, 'fists');
  assert.ok(w.owns('fists'));
  assert.ok(w.owns('pistol'));
  assert.ok(!w.owns('shotgun'));
  assert.ok(!w.owns('smg'));
  const p = w.get('pistol');
  assert.equal(p.mag, WEAPONS.pistol.magSize);
  assert.equal(p.reserve, WEAPONS.pistol.startReserve);
  assert.equal(w.totalAmmo('pistol'), 48);
});

test('vuren: patroon weg, cooldown blokkeert, leeg magazijn en herladen', () => {
  const w = createWeaponState();
  assert.equal(w.fire(), null, 'vuisten vuren niet');
  assert.equal(w.equip('pistol'), true);
  const shot = w.fire();
  assert.equal(shot.id, 'pistol');
  assert.equal(shot.mag, 11);
  assert.equal(w.fire(), null, 'cooldown');
  w.step(WEAPONS.pistol.fireRate);
  assert.equal(w.fire().mag, 10);
  // magazijn leegmaken
  w.step(1);
  w.get('pistol').mag = 0;
  const empty = w.fire();
  assert.equal(empty.empty, true);
  assert.equal(w.startReload(), true);
  assert.equal(w.reloading, true);
  assert.equal(w.fire(), null, 'niet vuren tijdens herladen');
  w.step(WEAPONS.pistol.reloadTime * .5);
  assert.equal(w.reloading, true);
  assert.equal(w.step(WEAPONS.pistol.reloadTime), 'pistol');
  assert.equal(w.reloading, false);
  assert.equal(w.get('pistol').mag, 12);
  assert.equal(w.get('pistol').reserve, 36 - 12);
});

test('gedeeltelijk herladen en niet herladen als magazijn vol is', () => {
  const w = createWeaponState();
  w.equip('pistol');
  w.get('pistol').mag = 10;
  assert.equal(w.startReload(), true);
  w.step(WEAPONS.pistol.reloadTime);
  assert.equal(w.get('pistol').mag, 12);
  assert.equal(w.get('pistol').reserve, 34);
  assert.equal(w.startReload(), false);
  w.get('pistol').reserve = 0; w.get('pistol').mag = 3;
  assert.equal(w.startReload(), false);
});

test('wapen oppakken, wisselen, patroonbijdragen en ammo-cap', () => {
  const w = createWeaponState();
  assert.equal(w.equip('shotgun'), false);
  const got = w.addWeapon('shotgun');
  assert.equal(got.added, true);
  assert.ok(w.owns('shotgun'));
  assert.equal(w.equipped, 'shotgun');
  assert.equal(w.get('shotgun').mag, 6);
  assert.equal(w.get('shotgun').reserve, 0);
  const again = w.addWeapon('shotgun');
  assert.equal(again.added, false);
  assert.equal(again.ammo, WEAPONS.shotgun.startReserve);
  assert.equal(w.get('shotgun').reserve, 18);
  // cyclus over bezette wapens
  const seen = [];
  for (let i = 0; i < 3; i++) seen.push(w.cycle(1));
  assert.deepEqual(seen, ['fists', 'pistol', 'shotgun']);
  assert.equal(w.cycle(-1), 'pistol');
  // patroondoos naar uitgerust wapen
  const a = w.addAmmo(10);
  assert.equal(a.id, 'pistol');
  assert.equal(a.added, 10);
  // cap
  const b = w.addAmmo(9999, 'pistol');
  assert.equal(w.get('pistol').reserve, WEAPONS.pistol.maxReserve);
  assert.ok(b.added > 0);
  assert.equal(w.addAmmo(24, 'smg').added, 0, 'niet bezeten wapen krijgt geen ammo');
});

test('opslaan en herstellen, inclusief oude saves zonder wapens', () => {
  const w = createWeaponState();
  w.addWeapon('smg'); w.equip('smg'); w.get('smg').mag = 17;
  w.addAmmo(11, 'smg');
  const snap = w.snapshot();
  const w2 = createWeaponState();
  w2.restore(snap);
  assert.equal(w2.equipped, 'smg');
  assert.equal(w2.get('smg').owned, true);
  assert.equal(w2.get('smg').mag, 17);
  assert.equal(w2.get('smg').reserve, 11);
  assert.ok(w2.owns('pistol'));
  assert.ok(!w2.owns('shotgun'));
  // ongeldige waarden worden geklemd
  const bad = JSON.parse(JSON.stringify(snap));
  bad.weapons.smg.mag = 9999; bad.weapons.smg.reserve = -5; bad.equipped = 'shotgun';
  w2.restore(bad);
  assert.equal(w2.get('smg').mag, WEAPONS.smg.magSize);
  assert.equal(w2.get('smg').reserve, 0);
  assert.equal(w2.equipped, 'fists', 'niet-bezeten wapen valt terug');
  // oude save: geen wapensleutel
  const w3 = createWeaponState();
  w3.addWeapon('shotgun');
  w3.restore(undefined);
  assert.equal(w3.equipped, 'fists');
  assert.ok(!w3.owns('shotgun'));
  assert.equal(w3.get('pistol').mag, 12);
  w3.restore({ money: 100 });
  assert.ok(w3.owns('pistol'));
  assert.ok(!w3.owns('shotgun'));
});

test('verstrooiing is deterministisch, genormaliseerd en per pellet', () => {
  const rng = (() => { let s = 42; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; })();
  const dir = { x: 0, y: 0, z: 1 };
  const a = spreadDirections(WEAPONS.shotgun, dir, rng);
  const rng2 = (() => { let s = 42; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; })();
  const b = spreadDirections(WEAPONS.shotgun, dir, rng2);
  assert.equal(a.length, 8);
  assert.deepEqual(a, b);
  for (const v of a) {
    assert.ok(Math.abs(Math.hypot(v.x, v.y, v.z) - 1) < 1e-9);
    const ang = Math.acos(Math.max(-1, Math.min(1, v.z)));
    assert.ok(ang <= WEAPONS.shotgun.spread + 1e-6, 'binnen de kegel: ' + ang);
    assert.ok(ang >= 0);
  }
  const single = spreadDirections(WEAPONS.pistol, { x: 1, y: 0, z: 0 }, rng, 0);
  assert.deepEqual(single, [{ x: 1, y: 0, z: 0 }]);
});

test('ray-sphere en afstandsafname', () => {
  const o = { x: 0, y: 1, z: 0 };
  const d = { x: 0, y: 0, z: 1 };
  const t = raySphereHit(o, d, { x: 0, y: 1, z: 10 }, 1);
  assert.ok(Math.abs(t - 9) < 1e-9);
  assert.equal(raySphereHit(o, d, { x: 5, y: 1, z: 10 }, 1), Infinity);
  assert.equal(raySphereHit(o, d, { x: 0, y: 1, z: -10 }, 1), Infinity, 'achter de schutter');
  assert.equal(raySphereHit(o, d, { x: 0, y: 1, z: 0 }, 1), 0, 'binnen de bol');
  assert.equal(rangeFalloff(5, 80), 1);
  assert.ok(rangeFalloff(60, 80) < 1 && rangeFalloff(60, 80) > .55);
  assert.equal(rangeFalloff(80, 80), .55);
});

test('inventaris: wapenitems zijn vluchtig en hebben een ammo-label', () => {
  const noop = () => {};
  const weapons = createWeaponState();
  const item = {
    id: 'w:pistol', slot: 1, name: 'Pistool', category: 'Vuurwapen', model: null, quantity: 48,
    quantityLabel: '12/36', noSave: true, icon: WEAPONS.pistol.icon, description: 'test', action: noop
  };
  const inv = createInventory({ map: noop, radio: noop, objective: noop, eat: noop }, [item]);
  assert.equal(inv.get(1), item);
  assert.equal(inv.snapshot()['w:pistol'], undefined, 'wapens staan in de wapen-save, niet in de inventaris-save');
  inv.snapshot();
  // een niet-gewapende speler ziet het item niet
  item.quantity = 0;
  assert.equal(inv.get(1), null);
  // restore raakt het wapenitem niet aan
  item.quantity = 48;
  inv.restore({ 'w:pistol': 0 });
  assert.equal(item.quantity, 48);
  assert.ok(weapons.owns('pistol'));
});
