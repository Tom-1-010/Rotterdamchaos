// Doorzoeken van een voertuig in fasen: oppervlakkig → vakken → verborgen plekken → diep (met zoektijd,
// ontdekking per voorwerp en een kans dat een verstopte stack verborgen blijft). Puur spelmechanisme:
// de "verborgen plekken" zijn abstracte opbergvakken, geen nabootsing van echte smokkelmethoden.
import {itemDef, LEGAL_RANK} from './vehicle-items.js';

export const SEARCH_MODES = {
  glance: {label: 'Rondkijken', duration: 1.6, step: 1, deep: false, need: 15, skill: 0,
    desc: 'Loopt langs de ruiten en ziet wat open en bloot ligt.'},
  search: {label: 'Doorzoeken', duration: 3.6, step: 2, deep: false, need: 40, skill: .35,
    desc: 'Opent de vakken en kijkt in kofferbak, dashboard en middenconsole.'},
  thorough: {label: 'Grondig doorzoeken', duration: 7.2, step: 3, deep: true, need: 65, skill: .6,
    desc: 'Haalt de bekleding los en kijkt in verborgen vakken.'},
  warrant: {label: 'Politiedoorzoeking', duration: 9.5, step: 4, deep: true, need: 100, skill: .95,
    desc: 'Volledige doorzoeking binnen het fictieve politiesysteem; geen veroordeling zonder bewijs.'},
};
export const MODE_ORDER = ['glance', 'search', 'thorough', 'warrant'];
export const RANK_NAMES = ['legale', 'verdachte', 'verboden'];

/** Mag de zoeker deze fase doen? */
export function canSearch(mode, ctx = {}) {
  const m = SEARCH_MODES[mode];
  if (!m) return {ok: false, reason: 'Onbekende zoekwijze'};
  if ((ctx.skill ?? 0) < m.skill) return {ok: false, reason: 'Hier heb je een politiedoorzoeking voor nodig'};
  if (ctx.consent === false) return {ok: false, reason: 'Zonder toestemming of bewijs mag je niet grondig zoeken'};
  if (m.step >= 3 && ctx.access === false) return {ok: false, reason: 'De vakken zijn op slot of kapot; eerst openen'};
  if ((ctx.searchedLevel ?? 0) >= m.step) return {ok: false, reason: 'Deze fase is al doorzocht'};
  return {ok: true};
}

/**
 * Eén tik van de zoektocht (elke animatie-stap). Geeft nieuwe vondsten terug.
 * @param {object} job {mode, elapsed, perEntry:Map, found:Set, level, revealed:Set}
 * @param {object} state voertuigstatus (met storage)
 */
export function searchTick(job, state, dt, rng = Math.random) {
  const m = SEARCH_MODES[job.mode];
  const events = {stepDone: false, found: [], revealed: []};
  if (!m) return events;
  job.elapsed = (job.elapsed || 0) + dt;
  const slots = Object.values(state.storage);
  for (const s of slots) for (const e of s.entries) {
    if (job.found.has(e.uid)) continue;
    if (e.hidden && !m.deep) continue;
    const d = itemDef(e.id);
    const per = (job.perEntry[e.uid] = (job.perEntry[e.uid] || 0) + dt);
    const base = .5 + (e.hidden ? 1.2 : 0);
    const resist = {legal: .6, suspect: 1.1, illegal: 1.5}[d.legal] || .6;
    const need = Math.min(m.duration * .8, base + resist * (1 - (job.skill ?? 0) * .6));
    if (per >= need) {
      if (e.hidden && d.legal !== 'legal' && rng() < .45) {         // goed verstopt blijft soms onzichtbaar
        job.perEntry[e.uid] = 0;
        continue;
      }
      job.found.add(e.uid);
      events.found.push({slot: s.id, entry: e, hidden: !!e.hidden, rank: LEGAL_RANK[d.legal], legal: d.legal});
    }
  }
  if (job.elapsed >= m.duration) { events.stepDone = true; job.level = Math.max(job.level || 0, m.step); }
  return events;
}
export function startJob(mode, ctx = {}) {
  return {mode, elapsed: 0, perEntry: {}, found: new Set(), revealed: new Set(), skill: ctx.skill ?? 0, level: 0};
}
export function suspicionOf(found) {
  let n = 0, illegal = 0;
  for (const f of found) if (f.legal === 'illegal') { n++; illegal += itemDef(f.entry.id).contraband || 10; }
  return {illegal: n, points: illegal * 4};
}
