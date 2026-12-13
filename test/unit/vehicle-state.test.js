import test from 'node:test';
import assert from 'node:assert/strict';
import {VoertuigOpslag, DAMAGE} from '../../src/game/vehicle-state.js';
import {makeEntry, slotUsage} from '../../src/game/vehicle-storage-rules.js';

const car = (opts = {}) => new VoertuigOpslag('veh-1', 'hatch', opts);

test('voorwerpen toevoegen: volume en gewicht worden gerespecteerd', () => {
  const v = car();
  assert.ok(v.add('trunk', 'suitcase').ok);
  const big = v.add('trunk', 'suitcaseLarge', 12);
  assert.ok(!big.ok, 'kofferbak van een hatch is te klein voor twaalf grote koffers');
  assert.match(big.reason, /vol|zwaar/);
  assert.equal(v.usage('trunk').volume, 68);
  assert.ok(!v.add('glovebox', 'suitcase').ok, 'te veel volume voor het handschoenenkastje');
  assert.ok(v.add('glovebox', 'documents', 2).ok);
  assert.deepEqual(v.usage('glovebox'), {volume: 2, weight: .4});
  assert.ok(!v.add('trunk', 'defibrillator', 20).ok, 'te zwaar');
});

test('stapelen, splitsen en verplaatsen naar een andere locatie', () => {
  const v = car();
  v.add('trunk', 'cash', 3);
  assert.equal(v.slot('trunk').entries.length, 1);
  assert.equal(v.slot('trunk').entries[0].qty, 3);
  const uid = v.slot('trunk').entries[0].uid;
  assert.ok(v.move(uid, 'glovebox').ok);
  assert.equal(v.slot('trunk').entries.length, 0);
  assert.equal(v.slot('glovebox').entries[0].qty, 3);
  const t = v.take(uid, 1);
  assert.equal(t.qty, 1);
  assert.equal(v.findEntry(uid).entry.qty, 2);
  assert.ok(!v.move('bestaatniet', 'trunk').ok);
  assert.equal(makeEntry('cash', 2).qty, 2);
});

test('verborgen voorwerpen zijn niet zichtbaar zonder diepe zoektocht', () => {
  const v = car();
  v.add('glovebox', 'cigarettes', 1, {hidden: true, hint: 'onder de bekleding'});
  v.add('console', 'wallet');
  assert.equal(v.visibleEntries().length, 1);
  assert.equal(v.visibleEntries(null, {deep: true}).length, 2);
});

test('sloten en schade: klem als schade te hoog is, ruit breken werkt ook op slot', () => {
  const v = car({locked: true});
  assert.equal(v.openPart('doorFL').reason, 'Op slot');
  assert.ok(v.openPart('doorFL', {force: true}).ok);
  assert.equal(v.isOpen('doorFL'), true);
  assert.equal(v.isOpen('windowFR'), false);
  assert.ok(v.openPart('windowFR').ok, 'ruiten glijden open (ook op slot)');
  v.damagePart('trunk', DAMAGE.jammed + 1);
  assert.ok(!v.openPart('trunk').ok);
  assert.ok(v.openPart('trunk', {force: true}).ok);
  assert.equal(v.isBroken('trunk'), true);
  assert.ok(!v.closePart('trunk').ok, 'een klemgezette klep sluit niet meer');
  v.damagePart('doorFL', 100);
  assert.ok(!v.closePart('doorFL').ok);
  assert.ok(v.breakGlass('windowRL', 'force').ok);
  assert.equal(v.parts.windowRL.glassBroken, true);
});

test('vergrendelen: centrale vergrendeling en lossen', () => {
  const v = car();
  v.setCentralLock(true);
  assert.equal(v.locked, true);
  assert.equal(v.isLocked('doorRL'), true);
  v.setCentralLock(false);
  assert.equal(v.locked, false);
  assert.equal(v.isLocked('doorRR'), false);
});

test('serialisatie: eigendom, brandstof, onderdelen en inventaris overleven een herlaad', () => {
  const v = car({owner: 'player'});
  v.add('trunk', 'toolbox');
  v.add('passenger', 'shopping1', 2);
  v.openPart('doorFL');
  v.damagePart('hood', 30);
  v.locked = true;
  v.fuel.level = .4;
  v.odometer = 1234.5;
  const json = JSON.parse(JSON.stringify(v.toJSON()));
  const w = car();
  assert.ok(w.load(json));
  assert.equal(w.owner, 'player');
  assert.equal(w.locked, true);
  assert.equal(w.fuel.level, .4);
  assert.equal(w.odometer, 1234.5);
  assert.equal(w.isOpen('doorFL'), true);
  assert.equal(w.parts.hood.damage, 30);
  assert.deepEqual(w.slot('passenger').entries.map(e => [e.id, e.qty]), [['shopping1', 2]]);
  assert.equal(w.slot('trunk').entries[0].id, 'toolbox');
});

test('kapotte save: dubbele uid en onbekend voorwerp worden overgeslagen', () => {
  const v = car();
  v.load({type: 'hatch', storage: {trunk: [
    {uid: 'a', id: 'suitcase', qty: 1},
    {uid: 'a', id: 'suitcase', qty: 1},
    {uid: 'b', id: 'geen-bestaat', qty: 1},
    {uid: 'c', id: 'medkit', qty: 2},
  ]}});
  assert.deepEqual(v.slot('trunk').entries.map(e => e.uid), ['a', 'c']);
});

test('andere voertuigtypen hebben eigen locaties en een vrachtwagen heeft een laadbak', () => {
  const van = new VoertuigOpslag('veh-2', 'van');
  assert.ok(van.slot('cargo'));
  assert.ok(van.add('cargo', 'suitcaseLarge', 6).ok);
  assert.ok(!new VoertuigOpslag('v', 'hatch').load({type: 'van'}));
});

test('slotUsage is consistent', () => {
  const entries = [makeEntry('shopping1', 2)];
  assert.deepEqual(slotUsage(entries), {volume: 36, weight: 6.4});
});
