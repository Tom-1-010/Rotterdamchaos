import test from 'node:test';
import assert from 'node:assert/strict';
import {createWallet, formatEuro, START_BALANCE, MAX_BALANCE} from '../../src/game/money.js';

test('startsaldo en formatteren', () => {
  const w = createWallet();
  assert.equal(w.balance, START_BALANCE);
  assert.match(formatEuro(1234.5), /^€1\.234,50$/);
  assert.equal(formatEuro(250), '€250');
  assert.equal(formatEuro(-5), '-€5');
});

test('earn / spend / canAfford', () => {
  const w = createWallet({balance: 100});
  assert.equal(w.earn(50, 'loon'), 50);
  assert.equal(w.balance, 150);
  assert.equal(w.spend(200), false);
  assert.equal(w.balance, 150);
  assert.equal(w.spend(150, 'fiets'), true);
  assert.equal(w.balance, 0);
  assert.equal(w.canAfford(0.01), false);
  assert.equal(w.earn(-5), 0);
  assert.equal(w.spend(0), false);
});

test('geen float-fouten', () => {
  const w = createWallet({balance: 0});
  for (let i = 0; i < 10; i++) w.earn(0.1);
  assert.equal(w.balance, 1);
  w.spend(0.3);
  assert.equal(w.balance, 0.7);
});

test('take gaat nooit onder nul; maximum wordt afgekapt', () => {
  const w = createWallet({balance: 30});
  assert.equal(w.take(100, 'boete'), 30);
  assert.equal(w.balance, 0);
  const r = createWallet({balance: MAX_BALANCE - 5});
  assert.equal(r.earn(20), 5);
  assert.equal(r.balance, MAX_BALANCE);
});

test('transfer atomair, ledger en listeners', () => {
  const a = createWallet({balance: 100}), b = createWallet({balance: 0});
  const seen = [];
  a.onChange((e) => seen.push(e.type));
  assert.equal(a.transfer(500, b), false);
  assert.equal(a.transfer(40, b, 'winkel'), true);
  assert.equal(a.balance, 60);
  assert.equal(b.balance, 40);
  assert.deepEqual(seen, ['out']);
  assert.equal(a.history()[0].reason, 'winkel');
});

test('set klemt en ongeldige invoer wordt 0', () => {
  const w = createWallet();
  w.set(-10); assert.equal(w.balance, 0);
  w.set('abc'); assert.equal(w.balance, 0);
  w.set(1e12); assert.equal(w.balance, MAX_BALANCE);
});
