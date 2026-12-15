/* Abstract fictief productiesysteem met machines, batches, storingen en opslag.
   Gebruikt uitsluitend verzonnen resources (Grondstof A, Component B, Energiepunten,
   Verpakkingseenheden, Machineonderdelen, Kwaliteitspunten) en simulatieklok;
   nooit per-frame kansberekening. Puur/testbaar. */
import {CRIME_CONFIG, nextRng, rngInt} from './crime-config.js';
import {getProduct} from './data/products.js';
import {businessEffects, isBusinessSuspended, getBusinessDef} from './businesses.js';
import {payCost} from './transactions.js';
import {addProduct, canAddLots} from './products.js';
import {addXp} from './career.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function recipeNeeds(product, qty) {
  const def = typeof product === 'string' ? getProduct(product) : product;
  const n = Math.max(1, Math.floor(qty));
  const r = def?.recipe || {};
  return {
    grondstofA: (r.grondstofA || 0) * n,
    componentB: (r.componentB || 0) * n,
    verpakking: (r.verpakking || 0) * n,
    energie: (r.energie || 0) * n + CRIME_CONFIG.economy.productionEnergyPerBatch,
    onderdelen: 0,
  };
}

export function productionCost(product, qty) {
  const def = typeof product === 'string' ? getProduct(product) : product;
  return Math.round((def?.produceCost || 0) * Math.max(1, Math.floor(qty)) * 100) / 100;
}

export function maxBatchFor(biz, def) {
  const eff = businessEffects(def, biz);
  return Math.max(1, Math.min(CRIME_CONFIG.production.maxBatchByCapacity, 2 + eff.machines));
}

export function machineStatusLabel(status) {
  return ({
    uitgeschakeld: 'Uitgeschakeld', beschikbaar: 'Beschikbaar', bezig: 'Bezig', gepauzeerd: 'Gepauzeerd',
    storing: 'Storing', onderhoud: 'Onderhoud nodig', voltooid: 'Voltooid', opslag_vol: 'Opslag vol',
  })[status] || status;
}

export function getMachine(biz, machineId) {
  return biz.machines?.find(m => m.id === machineId) || null;
}

function availableMachine(biz) {
  return biz.machines?.find(m => m.status === 'beschikbaar' && !m.batch) || null;
}

export function startProduction({state, wallet, biz, def, productId, qty = 1, minigameScore = 0.6, clock = null, staffQuality = 0, staffSpeed = 0, staffReliability = 0}) {
  const clockNow = clock ?? state.clock ?? 0;
  const product = getProduct(productId);
  if (!product) return {ok: false, reason: 'onbekend-product'};
  if (!biz || !def) return {ok: false, reason: 'geen-bedrijf'};
  if ((state.level || 1) < product.unlockLevel) return {ok: false, reason: 'niveau', need: product.unlockLevel};
  if (isBusinessSuspended(biz, clockNow)) return {ok: false, reason: 'geschorst'};
  const n = Math.floor(Number(qty) || 0);
  if (n < 1 || n > maxBatchFor(biz, def)) return {ok: false, reason: 'batch', max: maxBatchFor(biz, def)};
  if (biz.maintenance <= CRIME_CONFIG.production.maintenanceThreshold) return {ok: false, reason: 'onderhoud'};
  const machine = availableMachine(biz);
  if (!machine) return {ok: false, reason: 'geen-machine'};
  const needs = recipeNeeds(product, n);
  for (const [k, v] of Object.entries(needs)) {
    if ((biz.supplies?.[k] || 0) < v) return {ok: false, reason: 'grondstof', resource: k, need: v, have: biz.supplies?.[k] || 0};
  }
  const cost = productionCost(product, n);
  if (!wallet.canAfford(cost)) return {ok: false, reason: 'saldo', short: Math.max(0, cost - wallet.balance)};

  // Alle controles klaar: nu pas muteren (atomair).
  const pay = payCost(state, wallet, cost, `productie ${product.name} ×${n}: ${def.name}`, {category: 'productie', type: 'productie'});
  if (!pay.ok) return pay;
  for (const [k, v] of Object.entries(needs)) biz.supplies[k] = Math.max(0, (biz.supplies[k] || 0) - v);
  const eff = businessEffects(def, biz);
  const score = clamp(Number(minigameScore), 0, 1);
  const quality = clamp(
    CRIME_CONFIG.production.qualityBase + score * CRIME_CONFIG.production.qualityMinigameBonus +
    eff.qualityBonus + staffQuality + rngInt(state, -3, 3), 1, 100
  );
  const durationMin = Math.max(1, Math.round(product.produceMinutes * (1 + (n - 1) * 0.35) * eff.timeFactor * (1 - clamp(staffSpeed, 0, 0.35))));
  const faultChance = clamp(CRIME_CONFIG.production.faultBaseChance * eff.faultMultiplier * (1 - clamp(staffReliability, 0, 0.4)), 0.01, 0.9);
  const willFault = nextRng(state) < faultChance;
  const batch = {
    id: 'b' + (state.production?.nextBatchId || 1),
    productId: product.id, productName: product.name, qty: n, quality,
    startedAt: clockNow, readyAt: clockNow + durationMin, durationMin,
    machineId: machine.id, status: 'bezig', faultAt: willFault ? clockNow + durationMin * (0.25 + nextRng(state) * 0.5) : null,
    faulted: false, pausedRemaining: null, cost, minigameScore: score,
  };
  state.production ??= {nextBatchId: 1};
  state.production.nextBatchId = (state.production.nextBatchId || 1) + 1;
  machine.batch = batch;
  machine.status = 'bezig';
  return {ok: true, batch, machine, cost, needs, quality};
}

export function advanceProduction(state, biz, clock, hooks = {}) {
  const def = getBusinessDef(biz.id);
  let changed = false;
  for (const machine of biz.machines || []) {
    const batch = machine.batch;
    if (!batch) continue;
    if (batch.status === 'bezig' || machine.status === 'bezig') {
      if (batch.faultAt != null && !batch.faulted && clock >= batch.faultAt) {
        batch.faulted = true;
        batch.status = 'storing';
        machine.status = 'storing';
        batch.pausedRemaining = Math.max(1, (batch.readyAt ?? clock) - clock);
        batch.readyAt = null;
        batch.quality = Math.max(1, batch.quality - 3);
        changed = true;
        hooks.onFault?.(biz, machine, batch);
        continue;
      }
      if (batch.readyAt != null && clock >= batch.readyAt) {
        const product = getProduct(batch.productId);
        const fitsStorage = !!product && canAddLots(biz.storage, [{product: batch.productId, qty: batch.qty, quality: batch.quality}]);
        batch.status = fitsStorage ? 'voltooid' : 'opslag_vol';
        machine.status = batch.status;
        batch.readyAt = clock;
        changed = true;
        hooks.onComplete?.(biz, machine, batch, fitsStorage);
      }
    }
  }
  return changed;
}

export function pauseProduction(state, biz, machineId, clock = null) {
  const machine = getMachine(biz, machineId);
  if (!machine?.batch || machine.status !== 'bezig') return {ok: false, reason: 'niet-bezig'};
  const now = clock ?? state.clock ?? 0;
  const b = machine.batch;
  b.pausedRemaining = Math.max(1, b.readyAt - now);
  b.readyAt = null;
  b.status = 'gepauzeerd';
  machine.status = 'gepauzeerd';
  return {ok: true, remaining: b.pausedRemaining};
}

export function resumeProduction(state, biz, machineId, clock = null) {
  const machine = getMachine(biz, machineId);
  if (!machine?.batch || machine.status !== 'gepauzeerd') return {ok: false, reason: 'niet-gepauzeerd'};
  const now = clock ?? state.clock ?? 0;
  const b = machine.batch;
  b.readyAt = now + (b.pausedRemaining ?? b.durationMin);
  b.pausedRemaining = null;
  b.status = 'bezig';
  machine.status = 'bezig';
  return {ok: true, readyAt: b.readyAt};
}

export function forceFault(biz, machineId = null, clock = null) {
  const candidates = machineId ? [getMachine(biz, machineId)].filter(Boolean) : (biz.machines || []).filter(m => m.status === 'bezig' || m.status === 'beschikbaar');
  const m = candidates[0];
  if (!m) return {ok: false, reason: 'geen-machine'};
  if (m.batch && m.status === 'bezig') {
    m.batch.faulted = true;
    m.batch.status = 'storing';
    m.batch.pausedRemaining = Math.max(1, (m.batch.readyAt ?? (clock ?? 0)) - (clock ?? 0));
    m.batch.readyAt = null;
    m.batch.quality = Math.max(1, m.batch.quality - 3);
    m.status = 'storing';
  } else if (m.status === 'beschikbaar') {
    m.status = 'storing';
  } else return {ok: false, reason: 'niet-mogelijk'};
  return {ok: true, machine: m, batch: m.batch};
}

export function forcePause(biz, clock = null) {
  const m = (biz.machines || []).find(x => x.status === 'bezig' && x.batch);
  if (!m) return {ok: false, reason: 'geen-batch'};
  return pauseProduction({clock: clock ?? 0, ...{}}, biz, m.id, clock ?? 0);
}

export function repairFault(state, wallet, biz, def, machineId, clock = null) {
  const machine = getMachine(biz, machineId);
  if (!machine || machine.status !== 'storing') return {ok: false, reason: 'geen-storing'};
  const now = clock ?? state.clock ?? 0;
  const cost = CRIME_CONFIG.production.repairCostBase;
  if (!wallet.canAfford(cost)) return {ok: false, reason: 'saldo', short: cost - wallet.balance};
  const pay = payCost(state, wallet, cost, 'reparatie fictieve machine: ' + def.name, {category: 'kosten', type: 'reparatie'});
  if (!pay.ok) return pay;
  if (machine.batch) {
    machine.batch.status = 'bezig';
    machine.batch.readyAt = now + Math.max(1, machine.batch.pausedRemaining ?? machine.batch.durationMin * 0.5);
    machine.batch.pausedRemaining = null;
    machine.status = 'bezig';
  } else {
    machine.status = biz.maintenance <= CRIME_CONFIG.production.maintenanceThreshold ? 'onderhoud' : 'beschikbaar';
  }
  biz.maintenance = Math.max(0, biz.maintenance - 2);
  return {ok: true, cost, machine, batch: machine.batch};
}

export function collectBatch({state, biz, def, machineId, targetHolder, clock = null}) {
  const machine = getMachine(biz, machineId);
  if (!machine?.batch) return {ok: false, reason: 'geen-batch'};
  const batch = machine.batch;
  if (batch.status !== 'voltooid' && batch.status !== 'opslag_vol') return {ok: false, reason: 'niet-klaar'};
  if (!targetHolder) return {ok: false, reason: 'geen-doel'};
  const added = addProduct(targetHolder, batch.productId, batch.qty, batch.quality, clock ?? state.clock ?? 0);
  if (!added.ok) return {ok: false, reason: added.reason || 'vol'};
  machine.batch = null;
  machine.status = biz.maintenance <= CRIME_CONFIG.production.maintenanceThreshold ? 'onderhoud' : (def && isBusinessSuspended(biz, clock ?? state.clock ?? 0) ? 'onderhoud' : 'beschikbaar');
  biz.totalProduced = (biz.totalProduced || 0) + batch.qty;
  const xp = addXp(state, CRIME_CONFIG.career.xp.productionBatch + (batch.qty > 1 ? 3 : 0));
  return {ok: true, lot: added.lot, batch: {...batch}, xpGain: CRIME_CONFIG.career.xp.productionBatch, levelUp: xp.up};
}

export function productionOverview(state, bizId) {
  const def = getBusinessDef(bizId);
  const biz = state.businesses?.[bizId];
  if (!def || !biz) return null;
  const eff = businessEffects(def, biz);
  return {
    businessId: bizId, businessName: def.name, maintenance: biz.maintenance, suspended: isBusinessSuspended(biz, state.clock || 0),
    storage: {lots: (biz.storage?.lots || []).length, goodsCapacity: eff.storageCapacity},
    supplies: {...biz.supplies}, maxBatch: maxBatchFor(biz, def), machines: (biz.machines || []).map(m => ({
      id: m.id, status: m.status, label: machineStatusLabel(m.status),
      batch: m.batch ? {...m.batch, remainingMin: m.batch.status === 'bezig' && m.batch.readyAt != null ? Math.max(0, m.batch.readyAt - (state.clock || 0)) : null} : null,
    })),
  };
}
