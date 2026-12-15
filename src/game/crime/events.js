/* Dynamische gebeurtenissen: voorwaarden, kansen, cooldowns en gevolgen.
   Kansen worden alleen op vaste simulatietijdstippen gerold (nooit per frame). */
import {CRIME_CONFIG, nextRng, rngInt, rngPick} from './crime-config.js';
import {EVENTS, EVENT_BY_ID} from './data/events.js';
import {adjustReputation} from './reputation.js';
import {addXp} from './career.js';
import {recordFinance, payCost} from './transactions.js';
import {adjustFactionRelation} from './rivalries.js';
import {queueMessage, createBusinessNotification, ensurePhone} from './phone.js';
import {forceFault, forcePause} from './production.js';
import {getOwnedBusiness, getBusinessDef} from './businesses.js';
import {ensureEmployees, staffForBusiness} from './employees.js';
import {getProduct} from './data/products.js';
import {takeProduct} from './products.js';

export function ensureEvents(state) {
  state.events ??= {log: [], cooldowns: {}, active: [], count: 0};
  const e = state.events;
  e.log ??= []; e.cooldowns ??= {}; e.active ??= []; e.count ??= 0;
  return e;
}

function ownedBusinesses(state) {
  return Object.entries(state.businesses || {}).filter(([, b]) => b?.owned);
}

function activeEmployees(state) {
  return Object.values(ensureEmployees(state)).filter(e => e && e.status !== 'ontslagen');
}

export function conditionMet(state, ev, ctx = {}) {
  const c = ev.condition || {};
  const level = state.level || 1;
  if (ev.minLevel && level < ev.minLevel) return false;
  if (c.minLevel && level < c.minLevel) return false;
  if (c.maxLevel && level > c.maxLevel) return false;
  const biz = ownedBusinesses(state);
  if (c.minBusinesses && biz.length < c.minBusinesses) return false;
  if (c.hasEmployees && !activeEmployees(state).length) return false;
  if (c.hasActiveProduction) {
    const active = biz.some(([, b]) => (b.machines || []).some(m => m.batch && ['bezig', 'gepauzeerd', 'storing'].includes(m.batch.status)));
    if (!active) return false;
  }
  if (c.hasGoods) {
    const inv = ctx.inventory;
    if (!inv?.lots?.some(l => !l.expired && l.qty > 0)) return false;
  }
  if (c.minSuspicion && (state.suspicion || 0) < c.minSuspicion) return false;
  if (c.maxSuspicion !== undefined && (state.suspicion || 0) > c.maxSuspicion) return false;
  if (c.minNotoriety && (state.notoriety || 0) < c.minNotoriety) return false;
  if (c.minMissions && (state.missions?.completed?.length || 0) < c.minMissions) return false;
  if (c.faction && c.factionRelationMin !== undefined) {
    const f = state.factions?.[c.faction];
    if (!f || f.relation < c.factionRelationMin) return false;
  }
  if (c.requiresContact) {
    if (!ensurePhone(state).contacts.some(x => x.id === c.requiresContact)) return false;
  }
  if (c.productStockMin) {
    const inv = ctx.inventory;
    const have = inv?.lots?.filter(l => !l.expired && l.product === c.productStockMin.product).reduce((s, l) => s + l.qty, 0) || 0;
    if (have < c.productStockMin.qty) return false;
  }
  return true;
}

export function applyEffects(state, effects = {}, ctx = {}) {
  const {wallet, inventory, hooks = {}, eventId = 'event'} = ctx;
  const applied = [];
  const clock = state.clock || 0;
  if (effects.money) {
    const a = Math.round(effects.money);
    if (a > 0) {
      if (wallet?.earn) {
        const got = wallet.earn(a, `gebeurtenis: ${eventId}`);
        if (got) recordFinance(state, {amount: got, type: 'gebeurtenis', category: 'overig', note: `Gebeurtenis: ${eventId}`});
      }
      applied.push({type: 'money', amount: a});
    } else if (a < 0) {
      if (wallet?.take) {
        const paid = wallet.take(-a, `gebeurtenis: ${eventId}`);
        if (paid) recordFinance(state, {amount: -paid, type: 'gebeurtenis', category: 'overig', note: `Gebeurtenis: ${eventId}`});
      }
      applied.push({type: 'money', amount: a});
    }
  }
  const repChanges = {};
  for (const k of ['street', 'business', 'reliability']) {
    const key = 'rep' + k[0].toUpperCase() + k.slice(1);
    if (effects[key]) repChanges[k] = (repChanges[k] || 0) + effects[key];
    if (effects.reputation?.[k]) repChanges[k] = (repChanges[k] || 0) + effects.reputation[k];
  }
  const rep = adjustReputation(state, {
    reputation: repChanges,
    satisfaction: effects.satisfaction || 0,
    suspicion: effects.suspicion || 0,
    notoriety: effects.notoriety || 0,
  });
  if (Object.keys(repChanges).length || effects.satisfaction || effects.suspicion || effects.notoriety) {
    applied.push({type: 'reputation', ...repChanges, satisfaction: effects.satisfaction || 0, suspicion: effects.suspicion || 0});
  }
  if (effects.xp) { const lvl = addXp(state, effects.xp); applied.push({type: 'xp', amount: effects.xp, levelUp: lvl.up}); }
  if (effects.factionRelation) {
    for (const [id, delta] of Object.entries(effects.factionRelation)) {
      const r = adjustFactionRelation(state, id, delta);
      if (r) applied.push({type: 'faction', ...r});
    }
  }
  if (effects.employeeSick) {
    const emps = activeEmployees(state).filter(e => e.status === 'actief');
    const emp = rngPick(state, emps);
    if (emp) {
      emp.status = 'ziek'; emp.sickUntil = clock + 1440; emp.motivation = Math.max(0, emp.motivation - 4);
      applied.push({type: 'employee_sick', employeeId: emp.id, name: emp.name});
      ctx.hooks?.onNotification?.({title: 'Personeel', text: `${emp.name} meldt zich ziek.`, type: 'staff'});
    }
  }
  if (effects.employeeMorale) {
    const emps = activeEmployees(state);
    const emp = rngPick(state, emps);
    if (emp) {
      emp.motivation = Math.max(0, Math.min(100, emp.motivation + effects.employeeMorale));
      emp.loyalty = Math.max(0, Math.min(100, emp.loyalty + Math.round(effects.employeeMorale * 0.5)));
      applied.push({type: 'employee_morale', employeeId: emp.id, delta: effects.employeeMorale});
    }
  }
  if (effects.employeeQuit) {
    const emps = activeEmployees(state);
    const emp = rngPick(state, emps);
    if (emp) { const keep = {...emp}; delete state.employees[emp.id]; applied.push({type: 'employee_quit', name: keep.name}); }
  }
  if (effects.productionFault) {
    const biz = ownedBusinesses(state).map(([id, b]) => ({id, b})).find(({b}) => (b.machines || []).some(m => m.status === 'bezig'));
    if (biz) {
      const m = biz.b.machines.find(m => m.status === 'bezig');
      const r = forceFault(biz.b, m?.id, clock);
      if (r.ok) applied.push({type: 'production_fault', businessId: biz.id, machineId: r.machine.id});
    }
  }
  if (effects.productionPause) {
    const biz = ownedBusinesses(state).find(([, b]) => (b.machines || []).some(m => m.status === 'bezig'));
    if (biz) {
      const r = forcePause(biz[1], clock);
      if (r.ok) applied.push({type: 'production_pause', businessId: biz[0]});
    }
  }
  if (effects.loseGoods && inventory) {
    const target = effects.loseGoods;
    if (!target.product) {
      const lot = (inventory.lots || []).find(l => !l.expired && l.qty > 0);
      if (lot) {
        const r = takeProduct(inventory, lot.product, Math.min(lot.qty, target.qty || 1), {});
        if (r.ok) applied.push({type: 'lose_goods', product: lot.product, qty: r.qty});
      }
    } else {
      const r = takeProduct(inventory, target.product, target.qty || 1, {});
      if (r.ok) applied.push({type: 'lose_goods', product: target.product, qty: r.qty});
    }
  }
  if (effects.fine) {
    const fine = Math.round(35 + (state.notoriety || 0) * 0.5);
    const key = `event_fine:${eventId}:${clock}`;
    state.consequences ??= {fines: {}}; state.consequences.fines ??= {};
    if (!state.consequences.fines[key]) {
      const paid = wallet?.take ? wallet.take(fine, 'boete: ' + eventId) : 0;
      state.consequences.fines[key] = {amount: fine, paid, at: clock, note: 'gebeurtenis'};
      if (paid) recordFinance(state, {amount: -paid, type: 'boete', category: 'kosten', note: `Boete (${eventId})`});
      applied.push({type: 'fine', amount: paid});
    }
  }
  if (effects.offerBusiness) {
    const next = Object.values(state.businesses || {}).length ? null : null;
    state.flags ??= {};
    state.flags.businessOffer = {at: clock, expiresAt: clock + 360};
    applied.push({type: 'offer_business'});
  }
  if (effects.message) {
    const m = effects.message;
    const from = m.from || 'sanne';
    const delay = m.delayMin ?? (2 + rngInt(state, 0, 6));
    queueMessage(state, {from, text: m.text || '', delayMin: delay, options: m.options || null});
    applied.push({type: 'message', from, text: m.text});
  }
  if (effects.flags) {
    state.flags ??= {};
    Object.assign(state.flags, effects.flags);
  }
  if (effects.unlockContact) {
    queueMessage(state, {from: effects.unlockContact, delayMin: 2 + rngInt(state, 0, 5), text: 'Hoi, ik heb je nummer gekregen. Laten we kennismaken.'});
  }
  return applied;
}

export function dispatchEvent(state, event, ctx = {}) {
  const e = ensureEvents(state);
  const clock = state.clock || 0;
  e.cooldowns[event.id] = clock + (event.cooldownMin || 120);
  e.count = (e.count || 0) + 1;
  const baseEffects = event.options ? {...(event.effects || {})} : (event.effects || {});
  const applied = applyEffects(state, baseEffects, {...ctx, eventId: event.id});
  const logEntry = {id: event.id, category: event.category, title: event.title, text: event.text, at: clock, choice: !!event.options};
  e.log.unshift(logEntry);
  if (e.log.length > CRIME_CONFIG.events.maxLog) e.log.length = CRIME_CONFIG.events.maxLog;
  let active = null;
  if (event.options?.length) {
    active = {id: 'evt:' + (state.seq++), eventId: event.id, at: clock, expiresAt: clock + 240, title: event.title, text: event.text, options: event.options.map(o => ({id: o.id, label: o.label}))};
    e.active.push(active);
    if (e.active.length > CRIME_CONFIG.events.maxActiveConsequences) e.active.shift();
  }
  const notif = createBusinessNotification(state, {
    title: event.title, text: event.text, type: event.category === 'politie' ? 'police' : event.category === 'personeel' ? 'staff' : 'event',
    contactId: event.category === 'klantproblemen' ? 'sanne' : 'system',
  });
  ctx.hooks?.onEvent?.(event, applied, active, logEntry);
  ctx.hooks?.onNotification?.(notif);
  if (active) ctx.hooks?.onChoiceEvent?.(active);
  return {event, applied, active, logEntry};
}

export function triggerEventById(state, eventId, ctx = {}) {
  const event = EVENT_BY_ID.get(eventId);
  if (!event) return {ok: false, reason: 'onbekend'};
  const e = ensureEvents(state);
  if (!ctx.force && (e.cooldowns[event.id] || 0) > (state.clock || 0)) return {ok: false, reason: 'cooldown'};
  if (!conditionMet(state, event, ctx)) return {ok: false, reason: 'voorwaarde'};
  return {ok: true, ...dispatchEvent(state, event, ctx)};
}

export function eligibleEvents(state, ctx = {}) {
  const e = ensureEvents(state);
  const clock = state.clock || 0;
  return EVENTS.filter(ev => (e.cooldowns[ev.id] || 0) <= clock && conditionMet(state, ev, ctx));
}

export function tickEvents(state, clock, ctx = {}) {
  const e = ensureEvents(state);
  e.nextCheckAt ??= clock + CRIME_CONFIG.events.checkIntervalMin;
  if (clock < e.nextCheckAt) return {triggered: false, waiting: true};
  e.nextCheckAt = clock + CRIME_CONFIG.events.checkIntervalMin;
  if (e.active.length >= CRIME_CONFIG.events.maxActiveConsequences - 1) return {triggered: false, reason: 'wacht-op-keuze'};
  const chance = CRIME_CONFIG.events.baseChance * (state.businesses && Object.keys(state.businesses).length ? 1 : 0.55);
  if (nextRng(state) > chance) return {triggered: false};
  const pool = eligibleEvents(state, ctx);
  if (!pool.length) return {triggered: false, reason: 'geen-geschikte-gebeurtenis'};
  const totalWeight = pool.reduce((s, ev) => s + (ev.weight || 5), 0);
  let pick = nextRng(state) * totalWeight;
  let chosen = pool[0];
  for (const ev of pool) { pick -= (ev.weight || 5); if (pick <= 0) { chosen = ev; break; } }
  return {triggered: true, ...dispatchEvent(state, chosen, ctx)};
}

export function resolveEventOption(state, activeEventId, optionId, ctx = {}) {
  const e = ensureEvents(state);
  const idx = e.active.findIndex(a => a.id === activeEventId || a.eventId === activeEventId);
  if (idx < 0) return {ok: false, reason: 'niet-actief'};
  const active = e.active[idx];
  const def = EVENT_BY_ID.get(active.eventId);
  const option = def?.options?.find(o => o.id === optionId);
  if (!option) return {ok: false, reason: 'onbekende-optie'};
  const applied = applyEffects(state, option.effects || {}, {...ctx, eventId: def.id + ':' + optionId});
  e.active.splice(idx, 1);
  state.consequences ??= {pending: []};
  state.choices ??= {};
  state.choices['event:' + def.id] = option.id;
  return {ok: true, eventId: def.id, optionId, label: option.label, applied};
}

export function eventsSummary(state) {
  const e = ensureEvents(state);
  return {
    active: e.active.map(a => ({...a, options: a.options.map(o => ({...o}))})),
    log: e.log.slice(0, 20).map(l => ({...l})),
    count: e.count || 0,
  };
}

export function snapshotEvents(state) {
  const e = ensureEvents(state);
  return {log: e.log.map(l => ({...l})), cooldowns: {...e.cooldowns}, active: e.active.map(a => ({...a, options: a.options.map(o => ({...o}))})), count: e.count || 0, nextCheckAt: e.nextCheckAt || 0};
}

export function restoreEvents(state, saved) {
  const e = ensureEvents(state);
  e.log = Array.isArray(saved?.log) ? saved.log.filter(Boolean).slice(0, CRIME_CONFIG.events.maxLog).map(l => ({...l})) : [];
  e.cooldowns = saved?.cooldowns && typeof saved.cooldowns === 'object' ? {...saved.cooldowns} : {};
  e.active = Array.isArray(saved?.active) ? saved.active.filter(a => a && a.eventId && Array.isArray(a.options)).slice(-CRIME_CONFIG.events.maxActiveConsequences).map(a => ({...a, options: a.options.map(o => ({...o}))})) : [];
  e.count = saved?.count || 0; e.nextCheckAt = saved?.nextCheckAt || 0;
}
