/* Verhaallijnen: 30 missies in 10 hoofdstukken met meerdere doelstellingen,
   keuzes en meerdere eindes. Gebruikt de bestaande missie-HUD/markers via hooks. */
import {CRIME_CONFIG} from './crime-config.js';
import {MISSIONS, MISSION_BY_ID, getMission, chapterTitle} from './data/missions.js';
import {adjustReputation} from './reputation.js';
import {addXp, levelName} from './career.js';
import {recordFinance} from './transactions.js';
import {applyEffects} from './events.js';

export function ensureMissions(state) {
  state.missions ??= {active: null, completed: [], progress: 0, unlocked: 1, choices: {}, endings: [], failures: 0};
  const m = state.missions;
  m.completed ??= []; m.choices ??= {}; m.endings ??= []; m.unlocked ??= 1; m.progress ??= 0; m.failures ??= 0;
  return m;
}

export function ownedBusinessCount(state) {
  return Object.values(state.businesses || {}).filter(b => b?.owned).length;
}

export function requirementsMet(state, def) {
  const r = def.requires || {};
  if (r.level && (state.level || 1) < r.level) return false;
  if (r.completed && !r.completed.every(id => state.missions?.completed?.includes(id))) return false;
  if (r.businesses && ownedBusinessCount(state) < r.businesses) return false;
  return true;
}

export function missionAvailable(state, def) {
  ensureMissions(state);
  if (!def) return false;
  if (state.missions.completed.includes(def.id)) return false;
  return requirementsMet(state, def);
}

export function availableMissions(state) {
  ensureMissions(state);
  return MISSIONS.filter(def => missionAvailable(state, def)).sort((a, b) => (a.chapter - b.chapter) || (a.order - b.order));
}

export function startMission(state, missionId) {
  const m = ensureMissions(state);
  if (m.active) return {ok: false, reason: 'bezig', active: m.active.id};
  const def = getMission(missionId);
  if (!def) return {ok: false, reason: 'onbekend'};
  if (!missionAvailable(state, def)) return {ok: false, reason: 'voorwaarde'};
  const active = {
    id: def.id, startedAt: state.clock || 0, status: 'bezig',
    timeLeftMin: def.timeLimitMin || 0,
    objectives: def.objectives.map(o => ({...o, progress: 0, done: false})),
    choiceMade: null,
  };
  // doelstellingen die op de huidige staat gebaseerd zijn meteen bijwerken
  for (const obj of active.objectives) {
    if (obj.type === 'buyBusiness' && obj.count) {
      obj.progress = Math.min(obj.count, ownedBusinessCount(state));
      obj.done = obj.progress >= obj.count;
    }
  }
  m.active = active;
  return {ok: true, mission: active, def};
}

function objectiveRequirement(obj) {
  if (obj.type === 'sell' || obj.type === 'produce' || obj.type === 'collect') return obj.qty || 1;
  if (obj.type === 'earn') return obj.amount || 1;
  if (obj.type === 'hire') return obj.count || 1;
  if (obj.type === 'buyBusiness') return obj.count || 1;
  return 1;
}

export function recordMissionEvent(state, type, data = {}, ctx = {}) {
  const m = ensureMissions(state);
  const active = m.active;
  if (!active || active.status !== 'bezig') return null;
  const def = getMission(active.id);
  if (!def) return null;
  let changed = false;
  for (const obj of active.objectives) {
    if (obj.done) continue;
    let match = false, inc = 0;
    if (type === 'sale') {
      if (obj.type === 'sell' && (!obj.product || obj.product === data.productId)) { match = true; inc = data.qty || 1; }
      else if (obj.type === 'earn') { match = true; inc = data.totalPrice || 0; }
    } else if (type === 'produce' && obj.type === 'produce' && (!obj.product || obj.product === data.productId)) {
      match = true; inc = data.qty || 1;
    } else if (type === 'collect' && obj.type === 'collect' && (!obj.product || obj.product === data.productId)) {
      match = true; inc = data.qty || 1;
    } else if (type === 'hire' && obj.type === 'hire') { match = true; inc = 1; }
    else if (type === 'upgrade' && obj.type === 'upgrade') { match = true; inc = 1; }
    else if (type === 'buySupplies' && obj.type === 'buySupplies') { match = true; inc = 1; }
    else if (type === 'wholesale' && obj.type === 'wholesale') { match = true; inc = 1; }
    else if (type === 'upgrade' && obj.type === 'businessLevel') { match = true; inc = 1; }
    else if (type === 'conflict' && obj.type === 'conflict') { match = true; inc = 1; }
    else if (type === 'police' && obj.type === 'police') { match = true; inc = 1; }
    else if (type === 'talk' && obj.type === 'talk' && obj.contact === data.contactId) { match = true; inc = 1; }
    else if (type === 'buyBusiness' && obj.type === 'buyBusiness' && !obj.count) { match = true; inc = 1; }
    if (!match) continue;
    obj.progress = Math.min(objectiveRequirement(obj), (obj.progress || 0) + inc);
    if (obj.progress >= objectiveRequirement(obj)) obj.done = true;
    changed = true;
  }
  if (changed) return evaluateMissionCompletion(state, ctx);
  return {changed: false};
}

export function evaluateMissionCompletion(state, ctx = {}) {
  const m = ensureMissions(state);
  const active = m.active;
  if (!active || active.status === 'keuze') return {changed: false};
  const def = getMission(active.id);
  for (const obj of active.objectives) {
    if (obj.done) continue;
    if (obj.type === 'buyBusiness' && obj.count && ownedBusinessCount(state) >= obj.count) {
      obj.progress = obj.count; obj.done = true;
    }
  }
  if (!active.objectives.every(o => o.done)) return {changed: true, done: false};
  if (def.choices && !active.choiceMade) {
    active.status = 'keuze';
    return {changed: true, needsChoice: true, mission: active, choices: def.choices.map(c => ({id: c.id, label: c.label}))};
  }
  return finalizeMission(state, ctx);
}

export function chooseMissionOption(state, optionId, ctx = {}) {
  const m = ensureMissions(state);
  const active = m.active;
  if (!active || active.status !== 'keuze') return {ok: false, reason: 'geen-keuze'};
  const def = getMission(active.id);
  const opt = def.choices?.find(c => c.id === optionId);
  if (!opt) return {ok: false, reason: 'onbekende-keuze'};
  const applied = applyEffects(state, opt.effects || {}, {...ctx, eventId: 'missie:' + def.id + ':' + optionId});
  active.choiceMade = optionId;
  m.choices[def.id] = optionId;
  state.choices ??= {};
  state.choices[def.id] = optionId;
  const result = finalizeMission(state, ctx);
  return {ok: true, optionId, applied, ...result};
}

export function finalizeMission(state, ctx = {}) {
  const m = ensureMissions(state);
  const active = m.active;
  if (!active) return {changed: false};
  const def = getMission(active.id);
  if (!def) { m.active = null; return {changed: false}; }
  const reward = def.reward || {};
  const {wallet, hooks = {}} = ctx;
  if (reward.money && wallet?.earn) {
    const got = wallet.earn(reward.money, 'missie: ' + def.title);
    if (got) recordFinance(state, {amount: got, type: 'missie', category: 'omzet', note: 'Missie: ' + def.title});
  }
  if (reward.rep) {
    adjustReputation(state, {reputation: {street: reward.rep * 0.5, business: reward.rep * 0.5}});
  }
  if (def.reputation) adjustReputation(state, {reputation: def.reputation});
  if (!active.choiceMade && def.choices?.length) {
    m.choices[def.id] = def.choices[0].id;
    state.choices ??= {}; state.choices[def.id] = def.choices[0].id;
  }
  if (!m.completed.includes(def.id)) m.completed.push(def.id);
  m.progress = m.completed.length;
  const levelInfo = addXp(state, (reward.xp || 0) + CRIME_CONFIG.career.xp.mission);
  m.unlocked = Math.max(m.unlocked || 1, Math.min(10, def.chapter + (def.order >= 3 ? 1 : 0)));
  m.active = null;
  const ending = m.completed.length >= MISSIONS.length ? computeEnding(state) : null;
  if (ending && !m.endings.some(e => e.id === ending.id)) m.endings.push(ending);
  if (hooks.onMissionComplete) hooks.onMissionComplete(def, {reward, levelUp: levelInfo.up, level: levelInfo.level, ending});
  return {changed: true, completed: true, mission: def, reward, levelUp: levelInfo.up, ending};
}

export function failMission(state, reason = 'mislukt', ctx = {}) {
  const m = ensureMissions(state);
  const active = m.active;
  if (!active) return {ok: false};
  const def = getMission(active.id);
  adjustReputation(state, {reputation: {reliability: -CRIME_CONFIG.missions.failTimeoutPenaltyRep}});
  m.failures = (m.failures || 0) + 1;
  m.active = null;
  ctx.hooks?.onMissionFail?.(def, reason);
  return {ok: true, reason, mission: def};
}

export function updateMissionClock(state, minutesPassed, ctx = {}) {
  const m = ensureMissions(state);
  const active = m.active;
  if (!active) return null;
  if (active.status === 'bezig' && active.timeLeftMin > 0 && minutesPassed > 0) {
    active.timeLeftMin = Math.max(0, active.timeLeftMin - minutesPassed);
    if (active.timeLeftMin <= 0) return failMission(state, 'Tijd om!', ctx);
  }
  return null;
}

export function checkMissionPosition(state, distanceToAnchor, ctx = {}) {
  const m = ensureMissions(state);
  const active = m.active;
  if (!active || active.status !== 'bezig') return null;
  let changed = false;
  for (const obj of active.objectives) {
    if (obj.done || obj.type !== 'goTo') continue;
    if (typeof distanceToAnchor !== 'function') continue;
    const d = distanceToAnchor(obj.anchor);
    if (d !== null && d <= (obj.radius || 12)) { obj.done = true; changed = true; }
  }
  return changed ? evaluateMissionCompletion(state, ctx) : null;
}

export function computeEnding(state) {
  ensureMissions(state);
  const flag = state.flags?.eindkoers || state.choices?.['ch10_m2'] || null;
  let id = 'onafhankelijk';
  if (flag === 'legit' || state.choices?.['ch8_m1'] === 'eerlijk' && state.choices?.['ch10_m2'] === 'legit') id = 'legit';
  else if (flag === 'imperium') id = 'imperium';
  else if (flag === 'loyaliteit' || state.choices?.['ch8_m2'] === 'lantaarn') id = 'loyaliteit';
  else if (state.flags?.bondgenoot === 'noordkant') id = 'imperium';
  else if (state.flags?.eerlijk) id = 'legit';
  const map = {
    legit: {id: 'legit', title: 'De legitieme zakenman', text: 'Je bouwt je bedrijf om tot een nette onderneming. Rotterdam kent je als iemand die zijn woord houdt.'},
    imperium: {id: 'imperium', title: 'Het criminele imperium', text: 'Je netwerk strekt zich uit over de hele stad. Iedereen kent je naam, niemand durft je tegen te spreken.'},
    loyaliteit: {id: 'loyaliteit', title: 'De loyale baas', text: 'Je mensen blijven bij je omdat je voor ze zorgt. Samen bouwen jullie aan een duurzame toekomst.'},
    onafhankelijk: {id: 'onafhankelijk', title: 'De onafhankelijke', text: 'Je koos je eigen weg, zonder je aan iemand te binden. De stad blijft uitdagend.'},
  };
  return map[id] || map.onafhankelijk;
}

export function missionTarget(state, anchors = {}) {
  const active = state.missions?.active;
  if (!active || active.status !== 'bezig') return null;
  const obj = active.objectives.find(o => !o.done);
  if (!obj) return null;
  if (obj.type === 'goTo') return {type: 'anchor', anchor: obj.anchor, radius: obj.radius || 12, label: obj.label};
  if (obj.type === 'talk') {
    const spawnAt = contactsSpawn(obj.contact);
    return {type: 'contact', contact: obj.contact, anchor: spawnAt, radius: 4, label: obj.label};
  }
  return {type: 'objective', label: obj.label};
}

function contactsSpawn(contactId) {
  return ({sanne: 'start', ome_henk: 'garage'})[contactId] || null;
}

export function missionsSummary(state) {
  ensureMissions(state);
  const m = state.missions;
  const activeDef = m.active ? getMission(m.active.id) : null;
  const available = availableMissions(state);
  return {
    active: m.active ? {
      ...m.active, title: activeDef?.title, chapter: activeDef?.chapter,
      chapterTitle: chapterTitle(activeDef?.chapter), intro: activeDef?.intro, giver: activeDef?.giver,
      objectives: m.active.objectives.map(o => ({id: o.id, label: o.label, done: o.done, progress: o.progress, type: o.type})),
      dialogues: activeDef?.dialogues,
      choices: activeDef?.choices ? activeDef.choices.map(c => ({id: c.id, label: c.label})) : null,
    } : null,
    completed: [...m.completed],
    completedCount: m.completed.length,
    total: MISSIONS.length,
    progress: m.progress,
    unlockedChapter: m.unlocked,
    failures: m.failures || 0,
    ending: m.endings[0] || null,
    available: available.slice(0, 6).map(def => ({
      id: def.id, chapter: def.chapter, order: def.order, title: def.title, chapterTitle: chapterTitle(def.chapter),
      giver: def.giver, intro: def.intro, dialogues: def.dialogues, reward: def.reward,
      timeLimitMin: def.timeLimitMin, objectives: def.objectives.map(o => o.label),
      requires: def.requires, choices: def.choices ? def.choices.map(c => ({id: c.id, label: c.label})) : null,
    })),
    choices: {...m.choices},
  };
}
