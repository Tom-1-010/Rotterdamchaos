import test from 'node:test';
import assert from 'node:assert/strict';
import {createCrimeSystem} from '../../src/game/crime/crime-system.js';
import {CRIME_CONFIG, createCrimeState} from '../../src/game/crime/crime-config.js';
import {DIALOGUES, DIALOGUE_COUNT, pickDialogue} from '../../src/game/crime/data/dialogues.js';
import {EVENTS, EVENT_COUNT, EVENT_CATEGORIES} from '../../src/game/crime/data/events.js';
import {MISSIONS, getMission} from '../../src/game/crime/data/missions.js';
import {PRODUCTS, getProduct} from '../../src/game/crime/data/products.js';
import {BUSINESS_LOCATIONS} from '../../src/game/crime/data/locations.js';
import {UPGRADES} from '../../src/game/crime/data/upgrades.js';
import {FACTIONS} from '../../src/game/crime/data/factions.js';
import {createWallet} from '../../src/game/money.js';
import {Inventory} from '../../src/game/inventory.js';
import {createLife} from '../../src/game/life.js';
import * as products from '../../src/game/crime/products.js';
import * as transactions from '../../src/game/crime/transactions.js';
import * as consequences from '../../src/game/crime/consequences.js';
import * as aggression from '../../src/game/crime/aggression.js';
import * as negotiation from '../../src/game/crime/negotiations.js';
import * as customers from '../../src/game/crime/customers.js';
import * as production from '../../src/game/crime/production.js';
import * as businesses from '../../src/game/crime/businesses.js';
import * as employees from '../../src/game/crime/employees.js';
import * as phone from '../../src/game/crime/phone.js';
import * as eventCore from '../../src/game/crime/events.js';
import * as missions from '../../src/game/crime/missions.js';
import {VehicleInventory} from '../../src/vehicles/inventory.js';

function setup(seed = 7, extra = {}) {
  const wallet = createWallet(extra.balance ?? 250);
  const inv = new Inventory([]);
  const hooks = {
    getPlayerPos: () => ({x: 0, z: 0}), locationPosition: a => ({x: a === 'garage' ? 10 : 0, z: 0}),
    playGesture: () => {}, showSubtitle: () => {}, showToast: () => {}, addCrime: () => {}, markDirty: () => {},
    onNotify: () => {}, playSound: () => {}, damagePlayer: () => {}, closeOverlays: () => {}, saveGame: () => {},
    ...extra.hooks,
  };
  const crime = createCrimeSystem({wallet, inventory: inv, seed, hooks});
  return {crime, wallet, inv, hooks};
}
function fakePed(x = 0, z = 2.5) {
  return {group: {position: {x, y: 0, z}}, life: createLife(() => .5), state: 'walk', isCop: false, pauseT: 0};
}
function sellFirst(crime, {accept = true} = {}) {
  const ped = fakePed();
  const conv = crime.startConversation(ped);
  assert.equal(conv.ok, true);
  const off = crime.offerToSession(conv.sessionId, {productId: 'green', qty: 1});
  assert.equal(off.ok, true);
  const neg = crime.negotiateSession(conv.sessionId, accept ? 'accept' : 'reject', {});
  if (!accept) return {conv, neg, ped};
  assert.equal(neg.outcome, 'accepted');
  const sale = crime.confirmSale(conv.sessionId);
  return {conv, neg, sale, ped};
}

test('catalogus: 8 fictieve producten, 10 bedrijven, upgrades, 5 facties, 10 niveaus', () => {
  assert.equal(PRODUCTS.length, 8);
  for (const p of PRODUCTS) {
    for (const k of ['id', 'name', 'category', 'rarity', 'baseValue', 'demand', 'weight', 'icon', 'model', 'unlockLevel', 'produceMinutes', 'produceCost', 'riskClass', 'shelfLifeMin', 'recipe']) assert.ok(p[k] !== undefined, `${p.id}.${k}`);
    assert.ok(p.description.length > 20);
    assert.ok(!/meth|heroïne|heroine|cocaïne|cocaine|wietplant|kweken/i.test(p.description), 'geen realistische productinstructies');
  }
  assert.equal(BUSINESS_LOCATIONS.length, 10);
  assert.equal(UPGRADES.length, 10);
  for (const u of UPGRADES) assert.ok(u.baseCost > 0 && u.maxLevel >= 1 && u.description);
  assert.equal(FACTIONS.length, 5);
  assert.equal(CRIME_CONFIG.career.levels.length, 10);
});

test('dialogen: minimaal 250 unieke Nederlandse regels en slimme selectie', () => {
  assert.ok(DIALOGUE_COUNT >= 250, 'aantal=' + DIALOGUE_COUNT);
  const all = Object.values(DIALOGUES).flat();
  assert.equal(new Set(all).size, all.length, 'geen dubbele regels');
  assert.ok(Object.keys(DIALOGUES).length >= 18);
  const state = createCrimeState({seed: 1});
  let last = null;
  for (let i = 0; i < 30; i++) {
    const l = pickDialogue('greeting', () => Math.random(), {personality: 'zakelijk', state, key: 'test'});
    assert.ok(l.text && l.text !== last, 'geen directe herhaling');
    last = l.text;
    assert.ok(all.includes(l.text));
  }
  const angry = pickDialogue('refusal', () => .1, {personality: 'agressief', mood: 'boos', state, key: 'a'});
  assert.ok(['anger', 'refusal'].includes(angry.category));
});

test('gebeurtenissen: 60+ definities, 13 categorieën, voorwaarden, cooldown en keuzes', () => {
  assert.ok(EVENT_COUNT >= 60, 'aantal=' + EVENT_COUNT);
  assert.ok(EVENT_CATEGORIES.length >= 13);
  const ids = new Set(EVENTS.map(e => e.id));
  assert.equal(ids.size, EVENTS.length);
  const {crime, wallet} = setup(11);
  crime.state.level = 2;
  crime.addGoods('green', 2, 60);
  const before = wallet.balance;
  const r = crime.triggerEvent('klant_refund');
  assert.equal(r.ok, true);
  assert.ok(r.active, 'keuzegebeurtenis wordt openstaand');
  assert.equal(crime.eventsView().active.length, 1);
  const res = crime.resolveDecision(crime.eventsView().active[0].id, 'pay');
  assert.equal(res.ok, true);
  assert.equal(wallet.balance, before - 30);
  const r2 = crime.triggerEvent('klant_refund');
  assert.equal(r2.ok, false, 'cooldown voorkomt directe herhaling');
  assert.ok(crime.triggerEvent('klant_refund').reason === 'cooldown');
});

test('missies: 30 missies, 10 hoofdstukken en verplichte velden', () => {
  assert.equal(MISSIONS.length, 30);
  const chapters = new Set(MISSIONS.map(m => m.chapter));
  assert.equal(chapters.size, 10);
  for (const m of MISSIONS) {
    for (const k of ['id', 'title', 'intro', 'giver', 'dialogues', 'requires', 'objectives', 'reward', 'failConditions', 'outcomes', 'reputation']) assert.ok(m[k] !== undefined, `${m.id}.${k}`);
    assert.ok(m.objectives.length >= 1);
    assert.ok(m.dialogues.start && m.dialogues.success);
  }
  const set = new Set(MISSIONS.map(m => m.id));
  assert.equal(set.size, 30);
});

test('carrière: niveau hangt af van XP én mijlpalen, niet alleen geld', () => {
  const state = createCrimeState({seed: 1});
  state.xp = 5000; state.careerProfit = 999999; state.reputation.street = 10; state.reputation.business = 10; state.reputation.reliability = 10;
  const levelOnlyMoney = (() => { const c = createCrimeSystem({wallet: createWallet({balance: 250}), inventory: new Inventory([]), seed: 1}); c.restore({crime: {...state}}); return c.summary().level; })();
  assert.equal(levelOnlyMoney, 1, 'zonder missies/reputatie/panden geen hoog niveau');
  const {crime} = setup(3);
  crime.state.xp = 5000; crime.state.careerProfit = 500000;
  crime.state.reputation = {street: 95, business: 95, reliability: 95};
  crime.state.missions.completed = MISSIONS.slice(0, 26).map(m => m.id);
  crime.state.businesses = Object.fromEntries(BUSINESS_LOCATIONS.slice(0, 6).map(b => [b.id, {owned: true}]));
  const lvl = crime.refreshCareer().level;
  assert.equal(lvl, 9);
  crime.state.missions.completed = MISSIONS.map(m => m.id);
  assert.equal(crime.refreshCareer().level, 10);
});

test('eerste missie, aanspreken, eerste verkoop en inkomsten', () => {
  const {crime, wallet} = setup(21);
  assert.equal(crime.missionsView().available[0].id, 'ch1_m1');
  assert.equal(crime.startMission('ch1_m1').ok, true);
  assert.equal(crime.talkToContact('sanne').talked, true);
  const {sale, neg} = sellFirst(crime);
  assert.equal(sale.ok, true);
  assert.equal(sale.sale.totalPrice, neg.negotiation.agreedPrice);
  assert.ok(wallet.balance > 250);
  assert.equal(crime.missionsView().completed.includes('ch1_m1'), true);
  assert.equal(crime.summary().goods.green.qty, 1, 'één eenheid verkocht van de startvoorraad');
});

test('onvoldoende voorraad en onvoldoende geld geven geen mutatie', () => {
  const {crime, wallet, inv} = setup(22);
  const st = crime.state;
  // onvoldoende voorraad bij transactie
  const holder = {lots: [], goodsCapacity: 10};
  products.addProduct(holder, 'green', 1, 55, 0);
  const customer = {id: 'c1', name: 'Test', budget: 500, relation: 20, active: true};
  const before = wallet.balance;
  const r = transactions.executeSale({state: st, wallet, holder, customer, productId: 'green', qty: 3, totalPrice: 60, txId: 't-stock'});
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'onvoldoende-voorraad');
  assert.equal(wallet.balance, before);
  // onvoldoende geld voor bedrijfsruimte
  crime.state.level = 3;
  const buy = crime.buyBusiness('garagebox_kop');
  assert.equal(buy.ok, false);
  assert.equal(buy.reason, 'saldo');
  assert.equal(wallet.balance, before);
  // onvoldoende geld voor productie
  wallet.set(1500);
  assert.equal(crime.buyBusiness('garagebox_kop').ok, true);
  wallet.set(0);
  const p = crime.startProduction('garagebox_kop', 'green', 1, .8);
  assert.equal(p.ok, false);
  assert.equal(p.reason, 'saldo');
  assert.equal(crime.state.businesses.garagebox_kop.supplies.grondstofA, CRIME_CONFIG.startingSupplies.grondstofA);
});

test('geannuleerde verkoop en dubbele bevestiging', () => {
  const {crime, wallet} = setup(23);
  const ped = fakePed();
  const conv = crime.startConversation(ped);
  assert.equal(crime.offerToSession(conv.sessionId, {productId: 'green', qty: 1}).ok, true);
  const rej = crime.negotiateSession(conv.sessionId, 'end', {});
  assert.equal(rej.outcome, 'ended');
  const before = wallet.balance;
  assert.equal(crime.confirmSale(conv.sessionId).ok, false);
  assert.equal(wallet.balance, before);
  crime.endConversation(conv.sessionId);
  // dubbele bevestiging via idempotente transactie-id
  const holder = {lots: [], goodsCapacity: 10};
  products.addProduct(holder, 'green', 2, 60, 0);
  const customer = {id: 'c2', name: 'Dubbel', budget: 500, relation: 20, active: true};
  const st = crime.state;
  const first = transactions.executeSale({state: st, wallet, holder, customer, productId: 'green', qty: 1, totalPrice: 25, txId: 'dup-1'});
  assert.equal(first.ok, true);
  const bal = wallet.balance;
  const second = transactions.executeSale({state: st, wallet, holder, customer, productId: 'green', qty: 1, totalPrice: 25, txId: 'dup-1'});
  assert.equal(second.ok, false);
  assert.equal(second.duplicate, true);
  assert.equal(wallet.balance, bal);
  assert.equal(holder.lots.reduce((s, l) => s + l.qty, 0), 1);
});

test('onderhandeling: tegenbod, wandelen, boosheid en agressie-escalatie', () => {
  const state = createCrimeState({seed: 5});
  const customer = customers.makeProfile({id: 'npc1', name: 'Bram', age: 35, personality: 'ongeduldig', budget: 200, relation: 20});
  customer.personality = 'ongeduldig'; customer.patience = 2; customer.maxPatience = 2;
  const def = getProduct('green');
  const order = customers.createCustomerOrder(state, customer, 'green', {qty: 2, quality: 55});
  assert.equal(order.ok, true);
  const neg = negotiation.createNegotiation(state, {customer, order: order.order, product: def, quality: 55});
  const counter = negotiation.negotiate(state, neg, customer, 'counter', {totalPrice: 25, qty: 2});
  assert.equal(counter.ok, true);
  assert.ok(['countered', 'refused', 'walkaway', 'conflict', 'accepted'].includes(counter.outcome));
  // geduld op: klant loopt weg
  const state2 = createCrimeState({seed: 6, clock: 0});
  const c2 = customers.makeProfile({id: 'npc2', name: 'Dennis', age: 40, personality: 'agressief', budget: 150, relation: 10});
  c2.patience = 1; c2.maxPatience = 1;
  const o2 = customers.createCustomerOrder(state2, c2, 'green', {qty: 1, quality: 55});
  const n2 = negotiation.createNegotiation(state2, {customer: c2, order: o2.order, product: def, quality: 55});
  const wait = negotiation.negotiate(state2, n2, c2, 'wait', {});
  assert.equal(wait.outcome, 'walkaway');
  assert.equal(wait.walkAway, true);
  assert.equal(n2.status, 'walkaway');
  // extreme prijs jaagt klant weg / conflict
  const c3 = customers.makeProfile({id: 'npc3', name: 'Joost', age: 41, personality: 'agressief', budget: 100, relation: 5});
  c3.aggression = 70;
  const o3 = customers.createCustomerOrder(state2, c3, 'green', {qty: 1, quality: 55});
  if (o3.ok) {
    const n3 = negotiation.createNegotiation(state2, {customer: c3, order: o3.order, product: def, quality: 55});
    const bad = negotiation.negotiate(state2, n3, c3, 'counter', {totalPrice: 999, qty: 1});
    assert.ok(['walkaway', 'conflict', 'refused'].includes(bad.outcome));
    assert.ok(c3.aggression >= 70);
  }
  // geleidelijke agressie: eerste trigger is geen directe aanval
  const state3 = createCrimeState({seed: 9, clock: 0});
  const e1 = aggression.escalateAggression(state3, 'x', 'lowball', {personality: 'rustig'});
  assert.notEqual(e1.action, 'attack');
  assert.ok(e1.aggression < CRIME_CONFIG.aggression.attackThreshold);
  const de = aggression.deescalateAggression(state3, 'x', 'apology');
  assert.equal(de.ok, true);
  assert.ok(de.aggression < e1.aggression);
  assert.equal(['watch', 'startle', 'leave', 'call', 'help'].includes(aggression.bystanderReaction({fear: .9, empathy: .1})), true);
});

test('politie: centrale kansen, cooldown, uitsluitend op acties, geen dubbele boetes', () => {
  const state = createCrimeState({seed: 99, clock: 0});
  state.suspicion = 60; state.notoriety = 30;
  const chance = consequences.computeRiskChance(state, 'sale', {product: 'green', witnesses: 1});
  assert.ok(chance > 0 && chance <= 0.88);
  const ok = consequences.rollPoliceRisk(state, 'sale', {product: getProduct('green'), witnesses: 0, clock: 0, force: 0});
  assert.equal(ok.triggered, true, 'force=0 is altijd onder de kans');
  const again = consequences.rollPoliceRisk(state, 'sale', {product: getProduct('green'), witnesses: 0, clock: 0, force: 0});
  assert.equal(again.triggered, false, 'cooldown blokkeert tweede kans binnen hetzelfde moment');
  assert.equal(again.reason, 'cooldown');
  const w = createWallet({balance: 100});
  const f1 = consequences.applyFineOnce(state, w, 40, 'arrest-1');
  assert.equal(f1.paid, 40);
  const f2 = consequences.applyFineOnce(state, w, 40, 'arrest-1');
  assert.equal(f2.duplicate, true);
  assert.equal(f2.paid, 0);
  assert.equal(w.balance, 60);
  // arrestatie idempotent + inbeslagname + schorsing
  const {crime, wallet, inv} = setup(101);
  crime.addGoods('green', 3, 60);
  crime.state.level = 4;
  wallet.set(2000); crime.buyBusiness('garagebox_kop');
  const a1 = crime.onArrest({reason: 'test'});
  assert.equal(a1.ok, true);
  assert.equal(a1.duplicate, false);
  assert.equal(crime.summary().suspicion >= 0, true);
  assert.ok(crime.state.businesses.garagebox_kop.suspendedUntil > crime.state.clock);
  const a2 = crime.onArrest({reason: 'test'});
  assert.equal(a2.duplicate, true);
  assert.equal(crime.state.arrests, 1);
  crime.releaseArrestGuard();
  const state4 = createCrimeState({seed: 1});
  const h = {lots: [], goodsCapacity: 20};
  products.addProduct(h, 'green', 4, 55, 0);
  const conf = consequences.confiscateGoods(state4, h, {chance: 1});
  assert.equal(conf.qty, 4);
  assert.equal(products.stockByProduct(h).green, undefined);
  assert.equal(consequences.confiscateGoods(state4, h, {chance: 1}).qty, 0, 'nooit negatieve voorraad');
});

test('producten verdelen, combineren, overdragen en verlopen', () => {
  const holder = {lots: [], goodsCapacity: 10};
  products.addProduct(holder, 'green', 4, 60, 0);
  const lot = holder.lots[0];
  const split = products.splitLot(holder, lot.id, 2);
  assert.equal(split.ok, true);
  assert.equal(holder.lots.reduce((s, l) => s + l.qty, 0), 4);
  const comb = products.combineLots(holder, holder.lots[0].id, holder.lots[1].id);
  assert.equal(comb.ok, true);
  assert.equal(holder.lots.length, 1);
  const dest = {lots: [], goodsCapacity: 2};
  const tr = products.transferLots(holder, dest, holder.lots[0].id, 2);
  assert.equal(tr.ok, true);
  assert.equal(products.totalWeight(holder) + products.totalWeight(dest), 4);
  const fail = products.transferLots(holder, dest, holder.lots[0].id, 1);
  assert.equal(fail.ok, false, 'volle bestemming: geen gedeeltelijke overdracht');
  assert.equal(holder.lots[0].qty, 2);
  products.degradeLots(holder, 20000, {clock: 20000, decayPerDay: 2});
  assert.equal(holder.lots[0].expired, true);
  assert.equal(products.canAddLots(holder, [{product: 'green', qty: 100}]), false);
});

test('groothandel, neerleggen en pickup-terugkoppeling', () => {
  const dropped = [];
  const {crime, wallet, inv} = setup(35, {hooks: {dropProduct: lot => dropped.push(lot)}});
  crime.state.level = 2;
  const before = wallet.balance;
  const buy = crime.buyWholesale('purple', 2);
  assert.equal(buy.ok, true);
  assert.ok(wallet.balance < before);
  assert.equal(products.stockByProduct(inv).purple.qty, 2);
  const lot = inv.lots.find(l => l.product === 'purple');
  const drop = crime.dropGoods(lot.id, 1);
  assert.equal(drop.ok, true);
  assert.equal(dropped.length, 1);
  assert.equal(dropped[0].qty, 1);
  assert.equal(products.stockByProduct(inv).purple.qty, 1);
  // niveau te laag voor Crystal Blue (3)
  const denied = crime.buyWholesale('crystal_blue', 1);
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, 'niveau');
  // onvoldoende saldo
  wallet.set(0);
  assert.equal(crime.buyWholesale('green', 1).reason, 'saldo');
});

test('inventariskoppeling: bestaande Inventory en voertuigkofferbak', () => {
  const {crime, inv} = setup(31);
  assert.ok(inv.lots.length > 0, 'startvoorraad in bestaande Inventory');
  const snap = inv.goodsSnapshot();
  assert.equal(snap.lots.length, 1);
  const v = {controls: {inventory: new VehicleInventory({capacityL: 40})}};
  crime.hooks.getVehicleCandidate = () => v;
  const lot = inv.lots[0];
  const moved = crime.transferGoods('inventory', 'vehicle', lot.id, 1);
  assert.equal(moved.ok, true);
  assert.equal(crime.state.goods, undefined);
  assert.ok(v.controls.inventory.items.some(i => i.id.startsWith('good:green')));
  const back = crime.transferGoods('vehicle', 'inventory', v.controls.inventory.items.find(i => i.id.startsWith('good:')).id, 1);
  assert.equal(back.ok, true);
  assert.equal(products.stockByProduct(inv).green.qty, 2);
});

test('bedrijfsruimte kopen, upgrade, inkoop, opslag en verkoop', () => {
  const {crime, wallet} = setup(41);
  crime.state.level = 3;
  // te laag saldo
  assert.equal(crime.buyBusiness('garagebox_kop').reason, 'saldo');
  wallet.set(1200);
  const bought = crime.buyBusiness('garagebox_kop');
  assert.equal(bought.ok, true);
  assert.equal(wallet.balance, 300);
  const view = crime.businessView('garagebox_kop');
  assert.ok(view.owned && view.storageCapacity === 40 && view.machines.length === 1);
  const capBefore = view.storageCapacity;
  const upCost = Math.round(250 / 5) * 5;
  wallet.set(1000);
  const up = crime.buyUpgrade('garagebox_kop', 'storage');
  assert.equal(up.ok, true);
  assert.equal(crime.businessView('garagebox_kop').storageCapacity, capBefore + 60);
  assert.equal(wallet.balance, 1000 - upCost);
  // upgrade zichtbaar in effect
  assert.equal(crime.state.businesses.garagebox_kop.upgrades.storage, 1);
  // inkoop
  const packBefore = crime.businessView('garagebox_kop').supplies.grondstofA;
  const pack = crime.buySupplies('garagebox_kop', 'basis');
  assert.equal(pack.ok, true);
  assert.equal(crime.businessView('garagebox_kop').supplies.grondstofA, packBefore + 8);
  // opslag / verplaatsen
  crime.addGoods('green', 2, 60);
  const lot = crime.getInventoryLots()[0];
  const into = crime.transferGoods('inventory', 'business:garagebox_kop', lot.id, 1);
  assert.equal(into.ok, true);
  assert.equal(crime.storageLots('garagebox_kop').length, 1);
  // verkoop geblokkeerd zolang opslag niet leeg is
  assert.equal(crime.sellBusiness('garagebox_kop').reason, 'opslag-niet-leeg');
  const bizLot = crime.storageLots('garagebox_kop')[0];
  assert.equal(crime.transferGoods('business:garagebox_kop', 'inventory', bizLot.id, 1).ok, true);
  const beforeSell = wallet.balance;
  const sold = crime.sellBusiness('garagebox_kop');
  assert.equal(sold.ok, true);
  assert.ok(wallet.balance > beforeSell);
});

test('fictieve productie: starten, tijd overslaan, storing, reparatie, volle opslag en ophalen', () => {
  const {crime, wallet, inv} = setup(51);
  crime.state.level = 3;
  wallet.set(2500);
  assert.equal(crime.buyBusiness('garagebox_kop').ok, true);
  wallet.set(1000);
  const started = crime.startProduction('garagebox_kop', 'green', 1, .8);
  assert.equal(started.ok, true);
  assert.equal(started.batch.status, 'bezig');
  assert.ok(started.batch.quality >= 45 && started.batch.quality <= 100);
  // tijd overslaan (onafhankelijk van frames): batch loopt af
  crime.advanceTime(30);
  const view = crime.productionView('garagebox_kop');
  assert.equal(view.machines[0].status, 'voltooid');
  const collected = crime.collectProduction('garagebox_kop', 'm1', 'inventory');
  assert.equal(collected.ok, true);
  assert.equal(collected.batch.productId, 'green');
  assert.ok(products.stockByProduct(inv).green.qty >= 3);
  assert.equal(crime.productionView('garagebox_kop').machines[0].status, 'beschikbaar');

  // storing forceren en repareren
  wallet.set(1000);
  const started2 = crime.startProduction('garagebox_kop', 'green', 1, .5);
  assert.equal(started2.ok, true);
  const biz = crime.state.businesses.garagebox_kop;
  const fault = production.forceFault(biz, 'm1', crime.state.clock);
  assert.equal(fault.ok, true);
  assert.equal(biz.machines[0].status, 'storing');
  crime.advanceTime(50);
  assert.equal(biz.machines[0].status, 'storing', 'storing pauzeert de batch');
  const rep = crime.repairMachine('garagebox_kop', 'm1');
  assert.equal(rep.ok, true);
  assert.equal(biz.machines[0].status, 'bezig');
  crime.advanceTime(60);
  assert.equal(biz.machines[0].status, 'voltooid');
  assert.equal(crime.collectProduction('garagebox_kop', 'm1', 'storage').ok, true);

  // volle opslag: batch eindigt als opslag_vol
  const store = biz.storage;
  const lotsBefore = store.lots.length;
  // vul de bedrijfsopslag volledig (Green weegt 1 eenheid per stuk)
  const fill = Math.max(1, Math.floor(products.freeWeight(store)));
  const filled = products.addProduct(store, 'green', fill, 60, crime.state.clock);
  assert.equal(filled.ok, true, 'opslag gevuld');
  assert.equal(products.freeWeight(store), 0);
  wallet.set(1000);
  // zorg dat er weer ruimte is voor start (start vereist alleen grondstoffen)
  const started3 = crime.startProduction('garagebox_kop', 'green', 1, .7);
  assert.equal(started3.ok, true);
  if (biz.machines[0].batch) biz.machines[0].batch.faultAt = null;
  crime.advanceTime(30);
  assert.equal(biz.machines[0].status, 'opslag_vol');
  assert.equal(crime.collectProduction('garagebox_kop', 'm1', 'storage').reason, 'vol');
  const collectedToBag = crime.collectProduction('garagebox_kop', 'm1', 'inventory');
  assert.equal(collectedToBag.ok, true, 'speler kan batch altijd in eigen tas ophalen');
  assert.ok(store.lots.length >= lotsBefore);
});

test('personeel aannemen, salaris betalen, trainen en ontslaan', () => {
  const {crime, wallet} = setup(61);
  crime.state.level = 6;
  wallet.set(3000);
  assert.equal(crime.buyBusiness('garagebox_kop').ok, true);
  const cands = crime.getCandidates('garagebox_kop');
  assert.ok(cands.length >= 3);
  const cand = cands[0];
  wallet.set(500);
  const hireCost = employees.employeeHireCost(cand);
  const hire = crime.hireEmployee('garagebox_kop', cand.id);
  assert.equal(hire.ok, true);
  assert.equal(hire.hireCost, hireCost);
  assert.equal(wallet.balance, 500 - hireCost);
  assert.equal(crime.employeeList('garagebox_kop').length, 1);
  assert.equal(crime.employeeList('garagebox_kop')[0].status, 'actief');
  const emp = crime.state.employees[hire.employee.id];
  // salaris betalen (week overgang forceren)
  const oldClock = crime.state.clock;
  crime.state.clock = oldClock + 8 * 1440;
  emp.hiredAt = 0; emp.lastPayWeek = 0;
  const before = wallet.balance;
  const paid = crime.paySalariesNow();
  assert.ok(paid.total >= emp.salary);
  assert.ok(wallet.balance <= before - emp.salary);
  crime.state.clock = oldClock;
  // opleiden
  const skillBefore = emp.skill;
  const tr = crime.trainEmployee(emp.id);
  assert.equal(tr.ok, true);
  assert.equal(emp.skill, Math.min(100, skillBefore + CRIME_CONFIG.employees.trainingGain));
  // ontslaan
  const fired = crime.fireEmployee(emp.id);
  assert.equal(fired.ok, true);
  assert.equal(crime.employeeList('garagebox_kop').length, 0);
  // onvoldoende saldo voor aanname
  wallet.set(0);
  const fail = crime.hireEmployee('garagebox_kop', crime.getCandidates('garagebox_kop')[0]);
  assert.equal(fail.ok, false);
  assert.equal(fail.reason, 'saldo');
});

test('opslaan tijdens productie, laden tijdens interactie, tijd overslaan en oude savegames', () => {
  const {crime, wallet} = setup(71);
  crime.state.level = 3;
  wallet.set(2000);
  crime.buyBusiness('garagebox_kop');
  const started = crime.startProduction('garagebox_kop', 'green', 1, .9);
  assert.equal(started.ok, true);
  crime.advanceTime(4);
  // actieve interactie open tijdens opslaan
  const ped = fakePed();
  const conv = crime.startConversation(ped);
  assert.equal(conv.ok, true);
  const payload = crime.savePayload({money: wallet.balance, inventory: {}});
  const wallet2 = createWallet({balance: wallet.balance});
  const inv2 = new Inventory([]);
  const crime2 = createCrimeSystem({wallet: wallet2, inventory: inv2, seed: 999, hooks: crime.hooks});
  crime2.restore(payload);
  assert.equal(crime2.activeSession(), null, 'laden sluit actieve interactie veilig');
  // batch blijft bestaan met dezelfde resterende tijd en geen dubbele batch
  const machines = crime2.state.businesses.garagebox_kop.machines;
  assert.equal(machines.filter(m => m.batch).length, 1);
  assert.equal(machines[0].batch.productId, 'green');
  assert.equal(machines[0].batch.quality, started.batch.quality);
  crime2.advanceTime(40);
  assert.equal(crime2.productionView('garagebox_kop').machines[0].status, 'voltooid');
  assert.equal(crime2.collectProduction('garagebox_kop', 'm1', 'inventory').ok, true);
  // oude savegame zonder crime-sectie blijft werken
  const legacy = {inventory: {sandwich: 2, phone: 1}, money: 321, missionIdx: 2, health: 80, armor: 10, property: {owned: [], home: null}, weapons: {}};
  const crime3 = createCrimeSystem({wallet: createWallet({balance: 321}), inventory: new Inventory([]), seed: 5, hooks: crime.hooks});
  crime3.restore(legacy);
  assert.equal(crime3.summary().level, 1);
  assert.equal(crime3.summary().money, 321);
  assert.ok(crime3.state.migrated, 'oude save gemigreerd');
  assert.ok(crime3.getInventoryLots().length > 0, 'startvoorraad na migratie');
  // nieuwe game reset zonder dubbele voorraad
  const beforeNew = crime3.getInventoryLots().reduce((s, l) => s + l.qty, 0);
  crime3.newGame(5);
  const afterNew = crime3.getInventoryLots().reduce((s, l) => s + l.qty, 0);
  assert.equal(afterNew, beforeNew);
  assert.equal(crime3.state.businesses.garagebox_kop, undefined);
  // corrupte data wordt veilig hersteld
  const corrupt = {crime: {version: 99, xp: 'x', level: 999, businesses: {garagebox_kop: {owned: true, machines: [{id: 'm1', batch: {id: 'b', productId: 'onbekend'}}]}}, employees: {'emp:1': {id: 'emp:1', name: 'A', status: 'actief'}, 'emp:1dup': {id: 'emp:1', name: 'A'}}, missions: {active: {id: 'bestaat-niet'}}}};
  const crime4 = createCrimeSystem({wallet: createWallet(), inventory: new Inventory([]), seed: 1, hooks: crime.hooks});
  crime4.restore(corrupt);
  assert.ok(crime4.summary().level >= 1 && crime4.summary().level <= 10);
  assert.equal(crime4.state.missions.active, null);
  assert.equal(crime4.employeeList().length, 1);
});

test('telefoon: vertraagde berichten, antwoorden, gemiste oproep en afspraken', () => {
  const state = createCrimeState({seed: 81, clock: 0});
  phone.ensurePhone(state);
  phone.queueMessage(state, {from: 'sanne', text: 'Testbericht', delayMin: 10, options: ['ok']});
  assert.equal(phone.deliverDueMessages(state, 5).length, 0, 'nog niet bezorgd');
  assert.equal(phone.deliverDueMessages(state, 10).length, 1);
  const thread = state.phone.threads.sanne;
  assert.equal(thread.at(-1).text, 'Testbericht');
  const reply = phone.replyToMessage(state, 'sanne', thread.at(-1).id, 'ok');
  assert.equal(reply.ok, true);
  assert.equal(state.phone.threads.sanne.at(-1).dir, 'out');
  phone.queueIncomingCall(state, {from: 'ome_henk', delayMin: 0, reason: 'Bel me even terug'});
  state.phone.nextDeliveryAt = 0;
  const delivered = phone.deliverDueMessages(state, 11);
  assert.equal(delivered[0].type, 'call');
  assert.ok(state.phone.incomingCall);
  const miss = phone.missCall(state);
  assert.equal(miss.ok, true);
  assert.equal(state.phone.missedCalls.length, 1);
  const ap = phone.createAppointment(state, {with: 'sanne', title: 'Ontmoeting', at: 50, anchor: 'start'}, 0);
  assert.equal(ap.status, 'gepland');
  phone.updateAppointments(state, 100);
  assert.equal(ap.status, 'verlopen');
});

test('reputatie, verdenking, rivalen en missiekeuzes met meerdere eindes', () => {
  const {crime, wallet} = setup(91);
  const r0 = crime.summary().reputation.street;
  crime.state.missions.active = {id: 'ch10_m2', status: 'keuze', objectives: [], timeLeftMin: 0, startedAt: 0, choiceMade: null};
  crime.state.missions.active.objectives = getMission('ch10_m2').objectives.map(o => ({...o, progress: o.type === 'earn' ? 2000 : 10, done: true}));
  const choice = crime.chooseMissionOption('legit');
  assert.equal(choice.ok, true);
  assert.equal(crime.state.choices.ch10_m2, 'legit');
  assert.equal(crime.missionsView().ending?.id || missions.computeEnding(crime.state).id, 'legit');
  // rivalen
  const rel0 = crime.factionsView().find(f => f.id === 'kade_zeven').relation;
  const coop = crime.factionRelation('kade_zeven', 'cooperate');
  assert.equal(coop.ok, true);
  assert.ok(crime.factionsView().find(f => f.id === 'kade_zeven').relation > rel0);
  // missievoortgang via verkoop en reputatieverandering
  const {crime: c2} = setup(92);
  c2.startMission('ch1_m1'); c2.talkToContact('sanne');
  assert.ok(c2.state.reputation.street >= r0);
  assert.ok(wallet.balance >= 250);
  // gebeurtenis-effect op reputatie
  c2.state.level = 5; c2.state.businesses.x = {owned: true};
  const ev = c2.triggerEvent('contact_netwerk');
  assert.equal(ev.ok, true);
  assert.ok(ev.applied.some(a => a.type === 'reputation'));
});

test('productie- en bedrijfsgebeurtenissen, dagkosten en schorsing', () => {
  const {crime, wallet} = setup(111);
  crime.state.level = 3;
  wallet.set(1500);
  crime.buyBusiness('garagebox_kop');
  wallet.set(0);
  crime.advanceTime(1440 + 5);
  assert.ok(crime.state.businesses.garagebox_kop.suspendedUntil > crime.state.clock, 'onbetaalde kosten schorsen tijdelijk');
  wallet.set(500);
  // onderhoud herstelt en schorsing verloopt vanzelf na tijd
  crime.advanceTime(1441);
  const maint = crime.doMaintenance('garagebox_kop');
  assert.equal(maint.ok, true);
  assert.equal(crime.state.businesses.garagebox_kop.maintenance, 100);
});
