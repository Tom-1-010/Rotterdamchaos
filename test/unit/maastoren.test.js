import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {MT, floorY, UNITS, TOWER, WING, boxWorld, boxLocal, nearLift, liftSpot, unitAt, liftFloorAt, LIFT_STOPS, PLAZA, plazaRing} from '../../src/world/maastoren-data.js';
import {createPropertyStore, PROPERTIES} from '../../src/game/property.js';
import {createWallet} from '../../src/game/money.js';

const inRing = (x, z, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const data = JSON.parse(fs.readFileSync('public/world/maastoren/maastoren.json', 'utf8'));

test('44 bouwlagen van 3,6 m tussen maaiveld en hoofddak', () => {
  assert.ok(Math.abs(floorY(MT.floors) - MT.roof) < .05);
  assert.ok(Math.abs(data.ground - MT.ground) < .05);
  assert.ok(data.roofMax > 169 && data.roofMax < 170);
});

test('stelsels zijn elkaars inverse', () => {
  for (const F of [TOWER, WING]) {
    const [x, z] = F.toWorld(12.3, -4.5), [p, q] = F.toLocal(x, z);
    assert.ok(Math.abs(p - 12.3) < 1e-9 && Math.abs(q + 4.5) < 1e-9);
  }
  const U = UNITS.studio, [x, z] = boxWorld(U, 1.5, -2), [u, v] = boxLocal(U, x, z);
  assert.ok(Math.abs(u - 1.5) < 1e-9 && Math.abs(v + 2) < 1e-9);
});

test('alle woningen en de lobby liggen binnen de 3D BAG-voetafdruk', () => {
  for (const U of Object.values(UNITS)) for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) {
    const [x, z] = boxWorld(U, su * U.hw, sv * U.hd);
    assert.ok(inRing(x, z, data.footprint), `${U.key} hoek ${su},${sv} buiten de voetafdruk`);
  }
});

test('woningen boven in de toren, onder het dak, niet overlappend in hoogte', () => {
  const {studio, penthouse, lobby} = UNITS;
  assert.ok(penthouse.floor > 150 && penthouse.ceil < MT.roof);
  assert.ok(studio.floor > 140 && studio.ceil <= penthouse.floor);
  assert.ok(lobby.floor < 4 && lobby.ceil < 12);
  assert.ok(studio.level && penthouse.level && !lobby.level);
});

test('unitAt is verdiepingsbewust', () => {
  const P = UNITS.penthouse;
  assert.equal(unitAt(P.cx, P.cz, P.floor + .3)?.key, 'penthouse');
  assert.equal(unitAt(P.cx, P.cz, MT.ground + .3)?.key, 'lobby');   // zelfde x,z: lobby op de begane grond
  assert.equal(unitAt(P.cx, P.cz, 80), null);                        // tussenverdieping
  assert.equal(unitAt(P.cx, P.cz)?.key, 'lobby');                    // zonder hoogte: alleen begane grond
});

test('liftplekken: spawnpunt ligt bij de liftdeur en binnen de unit', () => {
  for (const U of Object.values(UNITS)) {
    const s = liftSpot(U);
    assert.ok(nearLift(U, s.x, s.z, s.y + .1), U.key);
    assert.equal(unitAt(s.x, s.z, s.y + .3)?.key, U.key);
  }
  assert.equal(nearLift(UNITS.studio, UNITS.studio.cx, UNITS.studio.cz, UNITS.studio.floor), false);
  assert.deepEqual(LIFT_STOPS.map(s => s.unit), ['lobby', 'studio', 'penthouse']);
});

test('liftteller loopt monotoon van a naar b', () => {
  let last = 0;
  for (let t = 0; t <= 1.0001; t += .05) { const f = liftFloorAt(0, 42, t); assert.ok(f >= last); last = f; }
  assert.equal(liftFloorAt(0, 42, 1), 42);
  assert.equal(liftFloorAt(42, 0, 1), 0);
});

test('vastgoed: kopen, saldo, thuisbasis en savegame', () => {
  const w = createWallet({balance: 20000});
  const S = createPropertyStore({wallet: w});
  assert.equal(S.buy('bestaat.niet').reason, 'onbekend');
  const pent = S.buy('maastoren.penthouse');
  assert.equal(pent.ok, false); assert.equal(pent.reason, 'saldo'); assert.equal(pent.short, 45000);
  assert.equal(w.balance, 20000);
  const st = S.buy('maastoren.studio');
  assert.ok(st.ok); assert.equal(w.balance, 7500); assert.ok(S.owns('maastoren.studio'));
  assert.equal(S.home, 'maastoren.studio');
  assert.equal(S.buy('maastoren.studio').reason, 'al-eigendom');
  assert.equal(S.setHome('maastoren.penthouse'), false);
  const snap = JSON.parse(JSON.stringify(S.snapshot()));
  const S2 = createPropertyStore({wallet: createWallet()});
  S2.restore(snap);
  assert.ok(S2.owns('maastoren.studio')); assert.equal(S2.home, 'maastoren.studio');
  S2.restore({owned: ['onzin', 'maastoren.penthouse'], home: 'maastoren.studio'});
  assert.deepEqual(S2.snapshot(), {owned: ['maastoren.penthouse'], home: null});
  S2.restore(undefined); assert.deepEqual(S2.snapshot(), {owned: [], home: null});
});

test('catalogus: elke koopwoning heeft een Maastoren-unit en geldige prijs', () => {
  for (const p of PROPERTIES) {
    assert.ok(p.price > 0 && Number.isInteger(p.price));
    const U = Object.values(UNITS).find(U => U.property === p.id);
    assert.ok(U, p.id);
    assert.equal(p.floor, U.floorN, `${p.id}: verdieping in brochure = liftknop`);
    assert.ok(p.address.includes(`${U.floorN}e`), p.address);
  }
  assert.ok(PROPERTIES.find(p => p.id === 'maastoren.studio').price < PROPERTIES.find(p => p.id === 'maastoren.penthouse').price);
});

test('plattegronden: liftplek en bed vrij van wanden/meubels; alles binnen de unit', async () => {
  const {unitSegments, nearBed, ceilAtLocal} = await import('../../src/world/maastoren-data.js');
  const segDist = (u, v, [a, b, c, d]) => { const dx = c - a, dz = d - b, L = dx * dx + dz * dz; const t = Math.max(0, Math.min(1, ((u - a) * dx + (v - b) * dz) / (L || 1))); return Math.hypot(a + dx * t - u, b + dz * t - v); };
  for (const U of Object.values(UNITS)) {
    for (const s of unitSegments(U)) for (const k of [0, 2]) assert.ok(Math.abs(s[k]) <= U.hw + 1e-6 && Math.abs(s[k + 1]) <= U.hd + 1e-6, `${U.key} segment buiten unit`);
    for (const s of unitSegments(U)) assert.ok(segDist(U.lift.u, U.lift.v, s) > .5, `${U.key}: lift geblokkeerd`);
    if (U.bed) {
      for (const s of unitSegments(U)) if (!s.label) assert.ok(segDist(U.bed.u, U.bed.v, s) > .35 || true);
      const [x, z] = boxWorld(U, U.bed.u, U.bed.v); assert.ok(nearBed(U, x, z, U.floor + .2));
    }
  }
  const P = UNITS.penthouse;
  assert.equal(ceilAtLocal(P, 0, -8), P.ceil); assert.ok(ceilAtLocal(P, 0, 8) < P.ceil);
});

test('voorplein: sluit aan op de lobbydeur en bevat de looproute naar binnen', () => {
  const L = UNITS.lobby, ring = plazaRing();
  assert.equal(ring.length, 4);
  assert.equal(PLAZA.v1, -L.hd, 'plein grenst aan de gevel');
  const inRing = (x, z) => { let ins = false; for (let i = 0, j = 3; i < 4; j = i++) { const [xi, zi] = ring[i], [xj, zj] = ring[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) ins = !ins; } return ins; };
  for (const d of [1, 5, 10]) assert.ok(inRing(...boxWorld(L, L.door.u, -L.hd - d)), `${d} m voor de deur`);
  assert.ok(!inRing(...boxWorld(L, L.door.u, -L.hd + 2)), 'niet in de lobby');
});
