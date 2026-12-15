/* Bedrijfslocaties, opslag, upgrades, inkoop en dagelijkse kosten. Puur;
   alle betalingen lopen via de bestaande wallet. */
import {CRIME_CONFIG} from './crime-config.js';
import {BUSINESS_LOCATIONS, getBusinessDef, INTERIOR_VARIANTS} from './data/locations.js';
export {getBusinessDef};
import {UPGRADES, getUpgrade, upgradeCost} from './data/upgrades.js';
import {UPGRADE_BY_ID} from './data/upgrades.js';
import {payCost, receiveMoney} from './transactions.js';
import {snapshotHolder, restoreHolder, addProduct, stockByProduct} from './products.js';
import {addXp} from './career.js';

export function ensureBusinessStore(state) {
  state.businesses ??= {};
  return state.businesses;
}

export function businessEffects(def, biz) {
  const up = biz?.upgrades || {};
  const lv = id => Math.max(0, up[id] || 0);
  const speed = 1 + lv('speed') * 0.12 + lv('automation') * 0.15;
  const faultMock = Math.max(0.12, (1 - lv('reliability') * 0.3) * (1 - (up.maintenance || 0) * 0.2));
  return {
    storageCapacity: def.storageCapacity + lv('storage') * 60,
    machines: def.productionCapacity + lv('workstations') + lv('automation'),
    speed, timeFactor: 1 / speed,
    faultMultiplier: faultMock,
    qualityBonus: lv('quality') * 6 + lv('interior') * 2,
    staffCapacity: def.staffCapacity + lv('staff') * 2 + lv('office') * 2,
    satisfactionBonus: lv('interior') * 4 + lv('office') * 3,
    maintenanceDiscount: Math.min(0.8, lv('maintenance') * 0.4),
    marketBonus: (def.marketBonus || 0) + lv('office') * 0.03,
    automation: lv('automation'),
    hasOffice: lv('office') > 0,
  };
}

export function makeBusinessRuntime(def, clock = 0) {
  const biz = {
    id: def.id, owned: true, level: 1, upgrades: {}, purchasedAt: clock,
    storage: {lots: [], goodsCapacity: def.storageCapacity, nextLotId: 1},
    supplies: {...CRIME_CONFIG.startingSupplies}, machines: [],
    maintenance: 100, lastCostDay: Math.floor(clock / 1440) + 1,
    suspendedUntil: 0, totalProduced: 0, totalRevenue: 0, lastMaintenance: clock,
  };
  syncBusinessMachines(biz, def);
  return biz;
}

export function syncBusinessMachines(biz, def) {
  const eff = businessEffects(def, biz);
  biz.storage.goodsCapacity = eff.storageCapacity;
  biz.machines ??= [];
  while (biz.machines.length < eff.machines) {
    biz.machines.push({id: 'm' + (biz.machines.length + 1), status: 'beschikbaar', batch: null});
  }
  // bij minder machines (nooit door upgrades, wel bij herstel): lege overtollige verwijderen
  while (biz.machines.length > eff.machines && biz.machines.at(-1)?.status === 'beschikbaar' && !biz.machines.at(-1)?.batch) biz.machines.pop();
  for (const m of biz.machines) {
    if (!m.batch) m.status = biz.maintenance <= CRIME_CONFIG.production.maintenanceThreshold ? 'onderhoud' : 'beschikbaar';
    else m.status = m.batch.status;
  }
  return eff;
}

export function getOwnedBusiness(state, id) {
  const b = ensureBusinessStore(state)[id];
  return b?.owned ? b : null;
}

export function ensureBusinessRuntime(state, id, clock = null) {
  const def = getBusinessDef(id);
  if (!def) return null;
  ensureBusinessStore(state);
  const c = clock ?? state.clock ?? 0;
  let biz = state.businesses[id];
  if (!biz) biz = state.businesses[id] = makeBusinessRuntime(def, c);
  biz.storage ??= {lots: [], goodsCapacity: def.storageCapacity, nextLotId: 1};
  biz.storage.lots ??= [];
  biz.supplies ??= {...CRIME_CONFIG.startingSupplies};
  biz.upgrades ??= {};
  biz.machines ??= [];
  biz.maintenance ??= 100;
  biz.lastCostDay ??= Math.floor(c / 1440) + 1;
  // herstel ontbrekende velden na oudere save
  for (const k of ['grondstofA', 'componentB', 'verpakking', 'energie', 'onderdelen']) biz.supplies[k] = Math.max(0, Number(biz.supplies[k]) || 0);
  syncBusinessMachines(biz, def);
  return biz;
}

export function canBuyBusiness(state, id) {
  const def = getBusinessDef(id);
  if (!def) return {ok: false, reason: 'onbekend'};
  if (state.businesses?.[id]?.owned) return {ok: false, reason: 'al-eigendom'};
  if ((state.level || 1) < def.unlockLevel) return {ok: false, reason: 'niveau', need: def.unlockLevel};
  return {ok: true, def};
}

export function buyBusiness(state, wallet, id) {
  const check = canBuyBusiness(state, id);
  if (!check.ok) return check;
  const def = check.def;
  if (!wallet.canAfford(def.price)) return {ok: false, reason: 'saldo', short: Math.max(0, def.price - wallet.balance)};
  const pay = payCost(state, wallet, def.price, 'bedrijfsruimte: ' + def.name, {category: 'investering', type: 'aankoop'});
  if (!pay.ok) return pay;
  const biz = ensureBusinessRuntime(state, id, state.clock || 0);
  const levelInfo = addXp(state, CRIME_CONFIG.career.xp.businessBuy);
  return {ok: true, business: biz, def, price: def.price, levelUp: levelInfo.up};
}

export function businessSaleValue(state, id) {
  const def = getBusinessDef(id), biz = getOwnedBusiness(state, id);
  if (!def || !biz) return 0;
  let upgradesValue = 0;
  for (const [uid, lvl] of Object.entries(biz.upgrades || {})) {
    const up = getUpgrade(uid); if (!up) continue;
    for (let i = 0; i < lvl; i++) upgradesValue += upgradeCost(up, i);
  }
  return Math.round(def.price * 0.6 + upgradesValue * 0.35);
}

export function sellBusiness(state, wallet, id) {
  const def = getBusinessDef(id), biz = getOwnedBusiness(state, id);
  if (!def || !biz) return {ok: false, reason: 'geen-eigendom'};
  if (biz.storage?.lots?.some(l => !l.expired && l.qty > 0)) return {ok: false, reason: 'opslag-niet-leeg'};
  const value = businessSaleValue(state, id);
  const res = receiveMoney(state, wallet, value, 'verkoop bedrijfsruimte: ' + def.name, {category: 'investering', type: 'verkoop-bedrijf'});
  if (!res.ok) return res;
  delete state.businesses[id];
  if (state.employees) for (const emp of Object.values(state.employees)) if (emp.businessId === id) emp.businessId = null;
  return {ok: true, value};
}

export function upgradeLevel(biz, upgradeId) {
  return Math.max(0, biz?.upgrades?.[upgradeId] || 0);
}

export function buyUpgrade(state, wallet, bizId, upgradeId) {
  const def = getBusinessDef(bizId), biz = getOwnedBusiness(state, bizId);
  if (!def || !biz) return {ok: false, reason: 'geen-eigendom'};
  const up = getUpgrade(upgradeId);
  if (!up) return {ok: false, reason: 'onbekende-upgrade'};
  const lvl = upgradeLevel(biz, upgradeId);
  if (lvl >= up.maxLevel) return {ok: false, reason: 'max-niveau'};
  const cost = upgradeCost(up, lvl);
  if (!wallet.canAfford(cost)) return {ok: false, reason: 'saldo', short: Math.max(0, cost - wallet.balance)};
  const pay = payCost(state, wallet, cost, `upgrade ${up.name}: ${def.name}`, {category: 'investering', type: 'upgrade'});
  if (!pay.ok) return pay;
  biz.upgrades[upgradeId] = lvl + 1;
  syncBusinessMachines(biz, def);
  const levelInfo = addXp(state, CRIME_CONFIG.career.xp.upgrade);
  return {ok: true, level: lvl + 1, upgrade: up, cost, levelUp: levelInfo.up};
}

export function doMaintenance(state, wallet, bizId) {
  const def = getBusinessDef(bizId), biz = getOwnedBusiness(state, bizId);
  if (!def || !biz) return {ok: false, reason: 'geen-eigendom'};
  const eff = businessEffects(def, biz);
  const cost = Math.round((40 + (100 - biz.maintenance) * 1.4) * (1 - eff.maintenanceDiscount));
  const pay = payCost(state, wallet, cost, 'onderhoud: ' + def.name, {category: 'kosten', type: 'onderhoud'});
  if (!pay.ok) return pay;
  biz.maintenance = 100;
  biz.lastMaintenance = state.clock || 0;
  for (const m of biz.machines) {
    if (!m.batch) m.status = 'beschikbaar';
    else if (m.batch.status === 'onderhoud') { m.batch.status = 'bezig'; m.status = 'bezig'; }
  }
  syncBusinessMachines(biz, def);
  return {ok: true, cost, maintenance: 100};
}

export function buySupplies(state, wallet, bizId, packId) {
  const def = getBusinessDef(bizId), biz = getOwnedBusiness(state, bizId);
  if (!def || !biz) return {ok: false, reason: 'geen-eigendom'};
  const pack = CRIME_CONFIG.economy.supplyPacks[packId];
  if (!pack) return {ok: false, reason: 'onbekend-pakket'};
  if (!wallet.canAfford(pack.price)) return {ok: false, reason: 'saldo', short: Math.max(0, pack.price - wallet.balance)};
  const pay = payCost(state, wallet, pack.price, `inkoop ${pack.name}: ${def.name}`, {category: 'inkoop', type: 'inkoop'});
  if (!pay.ok) return pay;
  biz.supplies ??= {};
  for (const [k, v] of Object.entries(pack.contents)) biz.supplies[k] = Math.min(999, (biz.supplies[k] || 0) + v);
  return {ok: true, pack, supplies: {...biz.supplies}, cost: pack.price};
}

export function businessStorageStock(biz) {
  return stockByProduct(biz.storage);
}

/** Overdracht tussen bestaande voorraden (speler-inventaris, kofferbak, bedrijfsopslag). */
export function storageHolderFor(state, bizId) {
  const biz = getOwnedBusiness(state, bizId);
  if (!biz) return null;
  const def = getBusinessDef(bizId);
  syncBusinessMachines(biz, def);
  return biz.storage;
}

export function addSupplies(biz, amounts) {
  biz.supplies ??= {};
  for (const [k, v] of Object.entries(amounts || {})) biz.supplies[k] = Math.max(0, Math.round((biz.supplies[k] || 0) + v));
}

export function dailyBusinessCosts(state, wallet, clock, hooks = {}) {
  ensureBusinessStore(state);
  const day = Math.floor(clock / 1440) + 1;
  const result = {charged: 0, suspended: [], details: []};
  for (const [id, biz] of Object.entries(state.businesses)) {
    if (!biz?.owned) continue;
    const def = getBusinessDef(id); if (!def) continue;
    if (biz.lastCostDay >= day) continue;
    const days = Math.min(7, day - biz.lastCostDay);
    biz.lastCostDay = day;
    const eff = businessEffects(def, biz);
    const cost = Math.round((def.maintenancePerDay * (1 - eff.maintenanceDiscount) + (def.rentPerDay || 0)) * days);
    const wear = CRIME_CONFIG.economy.maintenanceWearPerDay * days * (eff.maintenanceDiscount > 0 ? 0.75 : 1);
    biz.maintenance = Math.max(0, biz.maintenance - wear);
    syncBusinessMachines(biz, def);
    if (cost > 0) {
      if (wallet.spend(cost, 'bedrijfskosten: ' + def.name)) {
        result.charged += cost;
        result.details.push({id, cost, type: 'kosten'});
      } else {
        // onvoldoende saldo: betaal wat kan en schors het bedrijf tijdelijk
        const paid = wallet.take(cost, 'bedrijfskosten (deels): ' + def.name);
        result.charged += paid;
        biz.suspendedUntil = clock + 1440;
        result.suspended.push(id);
        hooks.onSuspended?.(id, def, cost - paid);
      }
    }
    if (biz.maintenance <= CRIME_CONFIG.production.maintenanceThreshold) hooks.onMaintenanceNeeded?.(id, def, biz);
  }
  return result;
}

export function isBusinessSuspended(biz, clock = 0) {
  return !!biz && (biz.suspendedUntil || 0) > clock;
}

export function businessSummary(state, id) {
  const def = getBusinessDef(id);
  if (!def) return null;
  const biz = getOwnedBusiness(state, id);
  if (!biz) return {...def, owned: false, canBuy: canBuyBusiness(state, id).ok};
  const eff = businessEffects(def, biz);
  const storage = stockByProduct(biz.storage);
  return {
    ...def, ...eff, owned: true, upgrades: {...biz.upgrades}, supplies: {...biz.supplies},
    storageUsed: biz.storage.lots.reduce((s, l) => s + (l.expired ? 0 : l.qty * (1)), 0),
    storageWeight: biz.storage.lots.reduce((s, l) => s + l.qty * (l.product ? 2 : 1), 0),
    storageStock: storage, machines: biz.machines.map(m => ({id: m.id, status: m.status, batch: m.batch ? {...m.batch} : null})),
    maintenance: biz.maintenance, suspended: isBusinessSuspended(biz, state.clock || 0),
    suspendedUntil: biz.suspendedUntil || 0, saleValue: businessSaleValue(state, id),
    production: biz.machines.filter(m => m.batch && m.batch.status === 'voltooid').length,
    lastMaintenance: biz.lastMaintenance,
  };
}

export function listBusinesses(state) {
  return BUSINESS_LOCATIONS.map(def => {
    const biz = state.businesses?.[def.id];
    return {
      ...def, owned: !!biz?.owned, upgrades: biz ? {...biz.upgrades} : {},
      canBuy: canBuyBusiness(state, def.id).ok, unlockLevel: def.unlockLevel,
      suspended: biz ? isBusinessSuspended(biz, state.clock || 0) : false,
    };
  });
}

export function snapshotBusinesses(state) {
  const out = {};
  for (const [id, biz] of Object.entries(state.businesses || {})) {
    out[id] = {
      id: biz.id, owned: !!biz.owned, level: biz.level, upgrades: {...biz.upgrades}, purchasedAt: biz.purchasedAt,
      storage: snapshotHolder(biz.storage), supplies: {...biz.supplies}, machines: (biz.machines || []).map(m => ({id: m.id, status: m.status, batch: m.batch ? {...m.batch} : null})),
      maintenance: biz.maintenance, lastCostDay: biz.lastCostDay, suspendedUntil: biz.suspendedUntil || 0,
      totalProduced: biz.totalProduced || 0, totalRevenue: biz.totalRevenue || 0, lastMaintenance: biz.lastMaintenance || 0,
    };
  }
  return out;
}

export function restoreBusinesses(state, data) {
  state.businesses = {};
  if (!data || typeof data !== 'object') return;
  for (const [id, saved] of Object.entries(data)) {
    const def = getBusinessDef(id);
    if (!def || !saved?.owned) continue;
    const biz = {
      id, owned: true, level: saved.level || 1, upgrades: {...(saved.upgrades || {})}, purchasedAt: saved.purchasedAt || 0,
      storage: {lots: [], goodsCapacity: def.storageCapacity, nextLotId: 1}, supplies: {...CRIME_CONFIG.startingSupplies},
      machines: [], maintenance: Math.max(0, Math.min(100, Number(saved.maintenance ?? 100))),
      lastCostDay: saved.lastCostDay || 1, suspendedUntil: saved.suspendedUntil || 0,
      totalProduced: saved.totalProduced || 0, totalRevenue: saved.totalRevenue || 0, lastMaintenance: saved.lastMaintenance || 0,
    };
    restoreHolder(biz.storage, saved.storage);
    Object.assign(biz.supplies, saved.supplies || {});
    biz.machines = Array.isArray(saved.machines) ? saved.machines.map((m, i) => ({id: m.id || ('m' + (i + 1)), status: m.status || 'beschikbaar', batch: m.batch ? {...m.batch} : null})) : [];
    syncBusinessMachines(biz, def);
    // machines die in een oude save ontbreken weer op beschikbare basis zetten
    for (const m of biz.machines) {
      if (m.batch) m.status = m.batch.status || m.status;
      else m.status = biz.maintenance <= CRIME_CONFIG.production.maintenanceThreshold ? 'onderhoud' : 'beschikbaar';
    }
    state.businesses[id] = biz;
  }
}
