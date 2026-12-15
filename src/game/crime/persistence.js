/* Versioned save-schema, migratie van oude savegames en veilig herstellen.
   Voorkomt verdwenen voorraad, dubbele batches, dubbele medewerkers en corrupte
  corrupte savebestanden. Puur/testbaar. */
import {CRIME_CONFIG, createCrimeState} from './crime-config.js';
import {snapshotHolder, restoreHolder} from './products.js';
import {snapshotBusinesses, restoreBusinesses, ensureBusinessStore} from './businesses.js';
import {snapshotEvents, restoreEvents, ensureEvents} from './events.js';
import {ensureMissions} from './missions.js';
import {ensurePhone} from './phone.js';
import {ensureFactions} from './rivalries.js';
import {ensureEmployees} from './employees.js';
import {ensureConsequences} from './consequences.js';
import {ensureReputation} from './reputation.js';
import {ensureMarket} from './customers.js';
import {ensureAggression} from './aggression.js';
import {MISSION_BY_ID} from './data/missions.js';
import {getProduct} from './data/products.js';

export const SAVE_SCHEMA_VERSION = CRIME_CONFIG.saveVersion;

const clone = obj => obj == null ? obj : JSON.parse(JSON.stringify(obj));
const num = (v, d = 0) => Number.isFinite(+v) ? +v : d;
const clampN = (v, a, b, d = a) => Math.max(a, Math.min(b, num(v, d)));

export function snapshotCrime(state, {inventory = null} = {}) {
  const data = clone(state);
  data.version = SAVE_SCHEMA_VERSION;
  data.businesses = snapshotBusinesses(state);
  data.events = snapshotEvents(state);
  if (inventory) data.goods = snapshotHolder(inventory);
  return data;
}

export function buildSaveEnvelope(base, state, inventory) {
  return {
    ...base,
    version: SAVE_SCHEMA_VERSION,
    inventoryGoods: inventory ? inventory.goodsSnapshot?.() ?? snapshotHolder(inventory) : null,
    crime: snapshotCrime(state, {inventory}),
    savedAt: Date.now(),
  };
}

/** Migreert oude saves (zonder crime-sectie) zonder bestaande velden te verliezen. */
export function migrateSave(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {...raw};
  out.version = Math.max(1, Math.floor(num(raw.version, 1)));
  if (!out.crime || typeof out.crime !== 'object') out.crime = null;
  if (out.version < SAVE_SCHEMA_VERSION) out._migratedFrom = out.version;
  out.version = SAVE_SCHEMA_VERSION;
  return out;
}

export function restoreCrimeState(saved, {inventory = null, seed = 1337} = {}) {
  const migrated = saved ? migrateSave(saved) : null;
  const fresh = createCrimeState({seed});
  if (!migrated?.crime) {
    if (inventory) {
      const savedGoods = migrated?.inventoryGoods || null;
      if (savedGoods) restoreHolder(inventory, savedGoods);
      else { inventory.lots = []; }
    }
    ensureReputation(fresh); ensureMissions(fresh); ensurePhone(fresh); ensureFactions(fresh);
    ensureEmployees(fresh); ensureEvents(fresh); ensureConsequences(fresh); ensureMarket(fresh); ensureAggression(fresh);
    fresh.migrated = !!migrated;
    return fresh;
  }
  const c = migrated.crime;
  const state = Object.assign(fresh, clone(c));
  state.version = SAVE_SCHEMA_VERSION;
  state.seed = num(c.seed, seed) >>> 0;
  state.rng = (num(c.rng, seed) >>> 0) || 1337;
  state.clock = Math.max(0, num(c.clock, 0));
  state.xp = Math.max(0, Math.floor(num(c.xp, 0)));
  state.level = clampN(c.level, 1, 10, 1);
  state.satisfaction = clampN(c.satisfaction, 0, 100, CRIME_CONFIG.startSatisfaction);
  state.suspicion = clampN(c.suspicion, 0, 100, 0);
  state.notoriety = clampN(c.notoriety, 0, 100, 0);
  state.arrests = Math.max(0, Math.floor(num(c.arrests, 0)));
  state.tasksCompleted = Math.max(0, Math.floor(num(c.tasksCompleted, 0)));
  state.totalRevenue = Math.max(0, num(c.totalRevenue, 0));
  state.totalCosts = Math.max(0, num(c.totalCosts, 0));
  state.careerProfit = num(c.careerProfit, 0);
  state.seq = Math.max(1, Math.floor(num(c.seq, 1)));
  ensureReputation(state);
  state.reputation = {
    street: clampN(c.reputation?.street, 0, 100, CRIME_CONFIG.startReputation),
    business: clampN(c.reputation?.business, 0, 100, CRIME_CONFIG.startReputation),
    reliability: clampN(c.reputation?.reliability, 0, 100, CRIME_CONFIG.startReputation),
  };
  state.finance ??= {};
  state.finance.day = Math.max(1, Math.floor(num(state.finance.day, 1)));
  state.finance.week = Math.max(1, Math.floor(num(state.finance.week, 1)));
  state.finance.dayRevenue = Math.max(0, num(state.finance.dayRevenue, 0));
  state.finance.dayCosts = Math.max(0, num(state.finance.dayCosts, 0));
  state.finance.weekRevenue = Math.max(0, num(state.finance.weekRevenue, 0));
  state.finance.weekCosts = Math.max(0, num(state.finance.weekCosts, 0));
  state.finance.history = Array.isArray(state.finance.history) ? state.finance.history.slice(-CRIME_CONFIG.persistence.maxHistoryDays) : [];
  state.finance.entries = Array.isArray(state.finance.entries) ? state.finance.entries.slice(0, CRIME_CONFIG.economy.maxFinanceHistory) : [];
  state.finance.seenTx = Array.isArray(state.finance.seenTx) ? [...new Set(state.finance.seenTx)].slice(-CRIME_CONFIG.economy.maxTransactionHistory) : [];
  state.finance.sales = Array.isArray(state.finance.sales) ? state.finance.sales.slice(-60) : [];

  restoreBusinesses(state, c.businesses);
  ensureBusinessStore(state);

  state.employees = {};
  if (c.employees && typeof c.employees === 'object') {
    const seenNames = new Set();
    for (const [id, emp] of Object.entries(c.employees)) {
      if (!emp || emp.status === 'ontslagen' || !emp.name) continue;
      if (seenNames.has(emp.id || id)) continue;
      seenNames.add(emp.id || id);
      state.employees[emp.id || id] = {
        ...emp, id: emp.id || id, age: Math.max(18, num(emp.age, 25)), salary: Math.max(20, num(emp.salary, 60)),
        skill: clampN(emp.skill, 0, 100, 40), reliability: clampN(emp.reliability, 0, 100, 50),
        loyalty: clampN(emp.loyalty, 0, 100, 50), energy: clampN(emp.energy, 0, 100, 70),
        health: clampN(emp.health, 0, 100, 90), motivation: clampN(emp.motivation, 0, 100, 60),
        stress: clampN(emp.stress, 0, 100, 20), status: emp.status || 'actief',
      };
    }
  }
  ensureEmployees(state);

  state.missions = {active: null, completed: [], progress: 0, unlocked: 1, choices: {}, endings: [], failures: 0, ...(c.missions || {})};
  state.missions.completed = [...new Set((state.missions.completed || []).filter(id => MISSION_BY_ID.has(id)))];
  state.missions.choices = {...(state.missions.choices || {})};
  state.missions.endings = Array.isArray(state.missions.endings) ? state.missions.endings : [];
  if (state.missions.active) {
    const def = MISSION_BY_ID.get(state.missions.active.id);
    if (!def) state.missions.active = null;
    else {
      state.missions.active.objectives = Array.isArray(state.missions.active.objectives)
        ? state.missions.active.objectives.filter(o => def.objectives.some(d => d.id === o.id)).map(o => ({...o, progress: Math.max(0, num(o.progress, 0)), done: !!o.done}))
        : def.objectives.map(o => ({...o, progress: 0, done: false}));
      for (const o of def.objectives) if (!state.missions.active.objectives.some(x => x.id === o.id)) state.missions.active.objectives.push({...o, progress: 0, done: false});
      state.missions.active.timeLeftMin = Math.max(0, num(state.missions.active.timeLeftMin, 0));
    }
  }
  ensureMissions(state);
  state.choices = {...(c.choices || state.missions.choices || {})};

  state.factions = {};
  ensureFactions(state);
  if (c.factions) for (const [id, f] of Object.entries(c.factions)) {
    if (!state.factions[id]) continue;
    state.factions[id].relation = clampN(f.relation, -100, 100, state.factions[id].relation);
    state.factions[id].reputation = clampN(f.reputation, 0, 100, state.factions[id].reputation);
    state.factions[id].economy = clampN(f.economy, 0, 100, state.factions[id].economy);
    state.factions[id].influence = clampN(f.influence, 0, 100, state.factions[id].influence);
  }
  state.contacts = {...(c.contacts || {})};
  state.npcRelations = {};
  if (c.npcRelations && typeof c.npcRelations === 'object') {
    const keys = Object.keys(c.npcRelations).slice(-CRIME_CONFIG.persistence.maxNpcRelations);
    for (const k of keys) state.npcRelations[k] = {...c.npcRelations[k]};
  }
  state.orders = Array.isArray(c.orders) ? c.orders.slice(-20) : [];
  state.phone = c.phone ? clone(c.phone) : {};
  ensurePhone(state);
  state.phone.contacts = Array.isArray(state.phone.contacts) ? state.phone.contacts : [];
  state.phone.threads = state.phone.threads && typeof state.phone.threads === 'object' ? state.phone.threads : {};
  for (const k of Object.keys(state.phone.threads)) {
    state.phone.threads[k] = (state.phone.threads[k] || []).filter(m => m && typeof m.text === 'string').slice(-CRIME_CONFIG.phone.maxThreadMessages);
  }
  state.phone.outbox = Array.isArray(state.phone.outbox) ? state.phone.outbox.filter(m => m && m.from && m.due !== undefined) : [];
  state.phone.appointments = Array.isArray(state.phone.appointments) ? state.phone.appointments : [];
  state.phone.notifications = Array.isArray(state.phone.notifications) ? state.phone.notifications.slice(0, 30) : [];
  state.phone.missedCalls = Array.isArray(state.phone.missedCalls) ? state.phone.missedCalls : [];

  state.events = {};
  restoreEvents(state, c.events);
  state.consequences = {...(c.consequences || {})};
  ensureConsequences(state);
  state.consequences.pending = Array.isArray(state.consequences.pending) ? state.consequences.pending : [];
  state.market = {...(c.market || {})};
  ensureMarket(state);
  state.aggression = {...(c.aggression || {})};
  ensureAggression(state);
  state.aggression.npcs = c.aggression?.npcs && typeof c.aggression.npcs === 'object' ? {...c.aggression.npcs} : {};
  state.production = {nextBatchId: Math.max(1, Math.floor(num(c.production?.nextBatchId, 1)))};
  // dubbele batch-ids in herstelde bedrijven voorkomen
  const seenBatch = new Set();
  for (const biz of Object.values(state.businesses)) {
    for (const m of biz.machines || []) {
      if (m.batch?.id) {
        if (seenBatch.has(m.batch.id)) m.batch.id = 'b' + state.production.nextBatchId++;
        seenBatch.add(m.batch.id);
        if (!getProduct(m.batch.productId)) { m.batch = null; m.status = 'beschikbaar'; }
      }
    }
  }
  state.flags = {introDone: false, firstSaleDone: false, ...(c.flags || {})};
  state.lastTransaction = c.lastTransaction || null;

  // voorraad uit bestaande Inventory of crime-snapshot
  if (inventory) {
    const goods = migrated.inventoryGoods || c.goods;
    if (goods) restoreHolder(inventory, goods);
  }
  state.migrated = !!migrated._migratedFrom;
  return state;
}
