/* Politiegevolgen en pakkans als expliciete, centraal geconfigureerde
   spelmechaniek. Kansen worden alleen op acties/gebeurtenissen gerold, nooit
   per renderframe, en gebruiken de persistente spel-RNG. */
import {CRIME_CONFIG, nextRng} from './crime-config.js';
import {getProduct} from './data/products.js';
import {adjustReputation, applyArrestReputation, witnessStatus, ensureReputation} from './reputation.js';
import {takeProduct} from './products.js';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

export function ensureConsequences(state) {
  state.consequences ??= {};
  const c = state.consequences;
  c.pending ??= []; c.witnesses ??= 0; c.lastRiskAt ??= -1e9; c.riskRolls ??= [];
  c.arrestedAt ??= null; c.arrestGuard ??= null; c.fines ??= {}; c.confiscated ??= [];
  return c;
}

export function computeRiskChance(state, eventType, {product = null, witnesses = 0} = {}) {
  ensureReputation(state);
  ensureConsequences(state);
  const cfg = CRIME_CONFIG.risk;
  const ev = cfg.events[eventType] || cfg.events.sale;
  const def = product ? (typeof product === 'string' ? getProduct(product) : product) : null;
  const riskFactor = def ? cfg.productRisk[def.riskClass] ?? 1 : 1;
  let chance = ev.baseChance * (0.55 + riskFactor * 0.25);
  chance += state.suspicion / 100 * 0.22;
  chance += state.notoriety / 100 * 0.12;
  chance += clamp(witnesses / 8, 0, 1) * cfg.witnessReportChance;
  if ((state.finance?.sales?.length || 0) <= 1) chance *= 0.25; // eerste kennismaking is wat milder
  if (state.level >= 8) chance *= 1.12;
  return clamp(chance, 0, 0.88);
}

export function riskCooldownReady(state, eventType, clock) {
  const cfg = CRIME_CONFIG.risk;
  const ev = cfg.events[eventType] || cfg.events.sale;
  const c = ensureConsequences(state);
  const last = c.lastRiskAt;
  if (clock - last < ev.cooldownMin) return false;
  const hour = Math.floor(clock / 60);
  const rolls = c.riskRolls.filter(r => Math.floor(r / 60) === hour);
  if (rolls.length >= cfg.maxRiskRollsPerHour) return false;
  return true;
}

/** Centrale kansberekening per expliciete actie. Retourneert het resultaat zonder mutatie. */
export function rollPoliceRisk(state, eventType, {product = null, witnesses = 0, clock = null, force = null} = {}) {
  ensureConsequences(state);
  const now = clock ?? state.clock ?? 0;
  const cfg = CRIME_CONFIG.risk;
  const ev = cfg.events[eventType] || cfg.events.sale;
  if (!riskCooldownReady(state, eventType, now)) return {triggered: false, reason: 'cooldown'};
  const chance = computeRiskChance(state, eventType, {product, witnesses});
  const roll = force != null ? force : nextRng(state);
  state.consequences.lastRiskAt = now;
  state.consequences.riskRolls.push(now);
  if (state.consequences.riskRolls.length > 40) state.consequences.riskRolls.shift();
  if (roll >= chance) return {triggered: false, chance, roll, suspicionGain: 0};
  const suspicion = state.suspicion;
  const severity = clamp((suspicion + state.notoriety * 0.6) / 100, 0, 1);
  let outcome = 'witness_report';
  if (severity >= 0.72 && nextRng(state) < 0.45) outcome = 'fine';
  else if (severity >= 0.88 && nextRng(state) < 0.35) outcome = 'arrest';
  else if (severity >= 0.55) outcome = 'police_stop';
  const fine = Math.round(cfg.fineBase + state.notoriety * cfg.finePerNotoriety);
  return {
    triggered: true, chance, roll, outcome, severity,
    addWantedPoints: outcome === 'witness_report' ? Math.round(55 + severity * 80)
      : outcome === 'police_stop' ? Math.round(45 + severity * 70)
      : outcome === 'arrest' ? 200 : 0,
    fine, confiscate: outcome === 'fine' || outcome === 'arrest' ? nextRng(state) < cfg.confiscateChance : false,
    suspicionGain: Math.round(4 + (product ? (CRIME_CONFIG.risk.productRisk[product.riskClass] || 1) : 1) * 3 + severity * 6),
    notorietyGain: outcome === 'witness_report' || outcome === 'police_stop' ? 1 : 0,
    witness: witnesses > 0,
  };
}

export function applyRiskOutcome(state, result) {
  ensureReputation(state);
  ensureConsequences(state);
  if (!result?.triggered) return {ok: false};
  const c = state.consequences;
  if (result.suspicionGain) state.suspicion = Math.max(0, Math.min(100, (state.suspicion || 0) + result.suspicionGain));
  if (result.notorietyGain) state.notoriety = Math.max(0, Math.min(100, (state.notoriety || 0) + result.notorietyGain));
  if (result.witness) c.witnesses = Math.min(9, (c.witnesses || 0) + 1);
  c.incidents = (c.incidents || 0) + 1;
  return {ok: true, outcome: result.outcome, suspicion: state.suspicion, notoriety: state.notoriety, witness: witnessStatus(state)};
}

/** Boete via bestaande wallet, precies één keer per sleutel (voorkomt dubbele boetes). */
export function applyFineOnce(state, wallet, amount, key, note = 'boete') {
  const c = ensureConsequences(state);
  const a = Math.max(0, Math.round(Number(amount) || 0));
  if (!(a > 0)) return {ok: true, paid: 0, duplicate: false};
  if (c.fines[key]) return {ok: true, paid: 0, duplicate: true, previous: c.fines[key]};
  const paid = wallet?.take ? wallet.take(a, note) : 0;
  c.fines[key] = {amount: a, paid, at: state.clock || 0, note};
  return {ok: true, paid, duplicate: false};
}

export function confiscateGoods(state, holder, {chance = 1, rng = null} = {}) {
  ensureConsequences(state);
  const r = rng || Math.random;
  if (!holder?.lots?.length) return {confiscated: [], qty: 0};
  const lots = [...holder.lots];
  const taken = [];
  for (const lot of lots) {
    if (r() < chance) {
      const removed = takeProduct(holder, lot.product, lot.qty, {});
      // takeProduct pakt FIFO over producten; verwijder alleen wat bij deze partij hoort
      if (removed.ok) {
        for (const l of removed.lots) {
          taken.push(l);
          state.consequences.confiscated.push({...l, at: state.clock || 0});
        }
      }
    }
  }
  if (state.consequences.confiscated.length > 40) state.consequences.confiscated.splice(0, state.consequences.confiscated.length - 40);
  return {confiscated: taken, qty: taken.reduce((s, l) => s + l.qty, 0)};
}

export function suspendBusinesses(state, clock, minutes = CRIME_CONFIG.risk.arrestBusinessSuspendMin) {
  const suspended = [];
  state.businesses ??= {};
  for (const [id, biz] of Object.entries(state.businesses)) {
    if (!biz?.owned) continue;
    biz.suspendedUntil = Math.max(biz.suspendedUntil || 0, clock + minutes);
    suspended.push(id);
  }
  return suspended;
}

/**
 * Idempotente arrestatieafhandeling. De cashboete wordt door de bestaande
 * endRun('busted') afgehandeld; hier alleen inbeslagname, schorsing en reputatie.
 */
export function resolveArrest(state, holder, {arrestId = null, clock = null, rng = null} = {}) {
  ensureConsequences(state);
  ensureReputation(state);
  const c = state.consequences;
  const now = clock ?? state.clock ?? 0;
  const id = arrestId || `arrest_${state.arrests + 1}`;
  if (c.arrestGuard?.id === id || c.arrestGuard?.active) {
    return {ok: true, duplicate: true, arrestId: id, confiscated: [], suspended: []};
  }
  c.arrestGuard = {id, active: true, at: now};
  state.arrests = (state.arrests || 0) + 1;
  c.arrestedAt = now;
  c.witnesses = 0;
  const confiscation = confiscateGoods(state, holder, {chance: 0.75, rng: rng || Math.random});
  const suspended = suspendBusinesses(state, now);
  const rep = applyArrestReputation(state);
  c.pending.push({type: 'release', at: now + 120, text: 'Je bent vrijgelaten. Denk aan je zaak.'});
  return {
    ok: true, duplicate: false, arrestId: id, confiscated: confiscation.confiscated,
    confiscatedQty: confiscation.qty, suspended, reputation: rep.reputation,
    releaseAt: now + 120, fineHandledByExisting: true,
  };
}

export function releaseArrestGuard(state) {
  const c = state.consequences;
  if (c?.arrestGuard) c.arrestGuard.active = false;
}

export function processPendingConsequences(state, clock, hooks = {}) {
  ensureConsequences(state);
  const c = state.consequences;
  const due = c.pending.filter(p => (p.at || 0) <= clock);
  c.pending = c.pending.filter(p => (p.at || 0) > clock);
  for (const p of due) hooks.onConsequence?.(p);
  return due;
}

export function recordExternalFine(state, amount, note = 'boete') {
  ensureConsequences(state);
  const c = state.consequences;
  const key = `external_${state.clock || 0}_${Math.round(amount)}`;
  if (c.fines[key]) return {duplicate: true, paid: 0};
  c.fines[key] = {amount, paid: amount, at: state.clock || 0, note, external: true};
  return {duplicate: false, paid: amount};
}

export function suspicionSummary(state) {
  ensureReputation(state);
  return {suspicion: state.suspicion, notoriety: state.notoriety, witness: witnessStatus(state), lastIncidentAt: ensureConsequences(state).lastRiskAt};
}
