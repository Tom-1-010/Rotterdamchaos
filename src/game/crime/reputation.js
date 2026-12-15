/* Reputatie, tevredenheid, verdenking en criminele bekendheid (0–100). Puur. */
import {CRIME_CONFIG} from './crime-config.js';

const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, Number.isFinite(+v) ? +v : 0));

export function ensureReputation(state) {
  state.reputation ??= {};
  state.reputation.street ??= CRIME_CONFIG.startReputation;
  state.reputation.business ??= CRIME_CONFIG.startReputation;
  state.reputation.reliability ??= CRIME_CONFIG.startReputation;
  state.satisfaction ??= CRIME_CONFIG.startSatisfaction;
  state.suspicion ??= 0;
  state.notoriety ??= 0;
  return state;
}

export function adjustReputation(state, changes = {}) {
  ensureReputation(state);
  const before = {...state.reputation, satisfaction: state.satisfaction, suspicion: state.suspicion, notoriety: state.notoriety};
  const rep = changes.reputation || {};
  for (const k of ['street', 'business', 'reliability']) {
    const delta = changes['rep' + k[0].toUpperCase() + k.slice(1)] ?? rep[k] ?? (typeof changes[k] === 'number' && ['street', 'business', 'reliability'].includes(k) ? changes[k] : 0);
    if (delta) state.reputation[k] = clamp(state.reputation[k] + delta);
  }
  if (changes.satisfaction) state.satisfaction = clamp(state.satisfaction + changes.satisfaction);
  if (changes.suspicion) state.suspicion = clamp(state.suspicion + changes.suspicion);
  if (changes.notoriety) state.notoriety = clamp(state.notoriety + changes.notoriety);
  return {
    reputation: {...state.reputation}, satisfaction: state.satisfaction,
    suspicion: state.suspicion, notoriety: state.notoriety, changed: before,
  };
}

export function reputationScore(state) {
  ensureReputation(state);
  const r = state.reputation;
  // Reputatie telt zwaarder dan alleen geld; alle drie de pijlers wegen mee.
  return Math.round((r.street * 0.36 + r.business * 0.38 + r.reliability * 0.26) * 10) / 10;
}

export function witnessStatus(state) {
  ensureReputation(state);
  const s = state.suspicion;
  const witnesses = state.consequences?.witnesses || 0;
  if (state.arrests > 0 && s >= 55) return {id: 'gezocht', label: 'Gezocht door de politie', level: 3};
  if (witnesses > 0 || s >= 40) return {id: 'gemeld', label: 'Getuige heeft gemeld', level: 2};
  if (s >= 18) return {id: 'opvallend', label: 'Verdachte situatie', level: 1};
  return {id: 'geen', label: 'Geen verdenking', level: 0};
}

export function decaySuspicion(state, gameHours) {
  ensureReputation(state);
  if (!(gameHours > 0)) return 0;
  const before = state.suspicion;
  state.suspicion = clamp(state.suspicion - CRIME_CONFIG.risk.suspicionDecayPerGameHour * gameHours);
  if (state.consequences?.witnesses > 0 && state.suspicion < 15) state.consequences.witnesses = 0;
  return before - state.suspicion;
}

export function registerSaleReputation(state, {price = 0, quality = 50, customer = null, negotiation = 0} = {}) {
  ensureReputation(state);
  const qFactor = quality >= 65 ? 0.9 : quality < 35 ? -0.9 : 0.15;
  const priceFactor = price >= 120 ? 0.5 : price >= 40 ? 0.25 : 0.1;
  adjustReputation(state, {
    reputation: {street: 0.15 + priceFactor * 0.25, business: 0.1 + priceFactor * 0.2, reliability: qFactor * 0.35},
    satisfaction: quality >= 65 ? 1.2 : quality < 35 ? -1.5 : 0.2,
  });
  if (customer) {
    customer.relation = clamp((customer.relation ?? 30) + (quality >= 55 ? 4 : -3) + (negotiation > 0 ? 1 : 0), -100, 100);
  }
}

export function registerMissionReputation(state, rep = {}) {
  ensureReputation(state);
  adjustReputation(state, {reputation: rep});
}

export function applyArrestReputation(state) {
  ensureReputation(state);
  return adjustReputation(state, {
    reputation: {street: -5, business: -7, reliability: -3},
    satisfaction: -4, notoriety: 4, suspicion: -10,
  });
}
