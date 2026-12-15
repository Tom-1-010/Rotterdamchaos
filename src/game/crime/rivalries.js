/* Vijf fictieve rivaliserende groeperingen met dynamische relaties. Puur. */
import {CRIME_CONFIG, nextRng, rngInt} from './crime-config.js';
import {FACTIONS, getFaction, relationStage} from './data/factions.js';
import {CONTACTS} from './data/contacts.js';

export function ensureFactions(state) {
  state.factions ??= {};
  for (const f of FACTIONS) {
    const cur = state.factions[f.id] || (state.factions[f.id] = {});
    cur.id = f.id;
    cur.relation ??= f.relation;
    cur.reputation ??= f.reputation;
    cur.economy ??= f.economy;
    cur.influence ??= f.influence;
    cur.leader ??= f.leaders[0];
    cur.known ??= true;
  }
  return state.factions;
}

export function adjustFactionRelation(state, factionId, delta) {
  ensureFactions(state);
  const f = state.factions[factionId];
  if (!f || !delta) return null;
  f.relation = Math.max(-100, Math.min(100, f.relation + delta));
  return {id: factionId, relation: f.relation, stage: relationStage(f.relation)};
}

export function adjustAllFactionRelations(state, map) {
  const out = [];
  for (const [id, delta] of Object.entries(map || {})) {
    const r = adjustFactionRelation(state, id, delta);
    if (r) out.push(r);
  }
  return out;
}

export function factionSummary(state, id = null) {
  ensureFactions(state);
  const list = (id ? [getFaction(id)] : FACTIONS).filter(Boolean).map(def => {
    const cur = state.factions[def.id];
    const stage = relationStage(cur.relation);
    const keyContacts = CONTACTS.filter(c => c.faction === def.id).map(c => c.name);
    return {
      ...def, name: def.name, relation: cur.relation, relationStage: stage.id, relationLabel: stage.label,
      reputation: cur.reputation, economy: cur.economy, influence: cur.influence, leaderId: cur.leader,
      known: cur.known, keyContacts,
    };
  });
  return id ? list[0] : list;
}

/** Lichte achtergrondsimulatie: invloed en economie van groepen bewegen langzaam. */
export function advanceFactions(state, minutesPassed, hooks = {}) {
  ensureFactions(state);
  if (!(minutesPassed > 0)) return;
  const hours = minutesPassed / 60;
  for (const f of Object.values(state.factions)) {
    if (nextRng(state) < hours * 0.02) {
      const drift = rngInt(state, -2, 2);
      f.economy = Math.max(10, Math.min(95, f.economy + drift));
      f.influence = Math.max(5, Math.min(95, f.influence + Math.round(drift * 0.5)));
    }
  }
}

export function offerCooperation(state, factionId) {
  const f = state.factions?.[factionId];
  if (!f) return {ok: false, reason: 'onbekend'};
  if (f.relation < -20) return {ok: false, reason: 'vijandig'};
  return {ok: true, factionId, text: 'Samenwerken kan, maar alleen met duidelijke afspraken.'};
}

export function rivalActionEffects(state, factionId, action) {
  ensureFactions(state);
  if (action === 'conflict') {
    const r = adjustFactionRelation(state, factionId, -12);
    adjustFactionRelation(state, 'gouden_meeuw', 2);
    return {ok: true, ...r, note: 'Conflict maakt de verhoudingen gespannen.'};
  }
  if (action === 'cooperate') {
    const r = adjustFactionRelation(state, factionId, 12);
    adjustFactionRelation(state, 'noordkant', -4);
    return {ok: true, ...r, note: 'Samenwerking versterkt je band.'};
  }
  if (action === 'negotiate') {
    const r = adjustFactionRelation(state, factionId, 6);
    return {ok: true, ...r, note: 'Een goed gesprek lucht de relatie op.'};
  }
  if (action === 'ignore') {
    const r = adjustFactionRelation(state, factionId, -4);
    return {ok: true, ...r, note: 'Negeren wordt niet gewaardeerd.'};
  }
  return {ok: false, reason: 'onbekende-actie'};
}

/** Kiest welke fictieve groep een gebeurtenis of klant beïnvloedt. */
export function rivalForEvent(state) {
  ensureFactions(state);
  const list = Object.values(state.factions).filter(f => f.relation < 40);
  if (!list.length) return null;
  return list[Math.min(list.length - 1, Math.floor(nextRng(state) * list.length))]?.id || null;
}

export function relationLabel(value) {
  return relationStage(value).label;
}
