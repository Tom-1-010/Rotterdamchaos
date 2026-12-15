/* Geleidelijke emotionele escalatie en conflictbeheersing. Puur; koppelt
   uiteindelijk aan de bestaande health/impact/witness-mechanieken in de game. */
import {CRIME_CONFIG, nextRng} from './crime-config.js';
import {pickDialogue} from './data/dialogues.js';
import {EMOTION_STATES, PERSONALITY_MODS} from './customers.js';

export function ensureAggression(state) {
  state.aggression ??= {npcs: {}, bystanderCooldown: 0, resolvedCount: 0, incidents: 0};
  state.aggression.npcs ??= {};
  return state.aggression;
}

export function emotionFromAggression(aggression, extra = {}) {
  if (extra.panicked) return 'in_paniek';
  if (extra.fleeing) return 'vluchtend';
  if (extra.injured) return 'gewond';
  if (extra.recovering) return 'herstellend';
  if (extra.afraid) return 'bang';
  if (aggression >= 86) return 'agressief';
  if (aggression >= 70) return 'intimiderend';
  if (aggression >= 52) return 'boos';
  if (aggression >= 36) return 'geirriteerd';
  if (aggression >= 22) return 'ongeduldig';
  if (extra.friendly) return 'vriendelijk';
  if (extra.interested) return 'geinteresseerd';
  return 'neutraal';
}

export function npcAggressionState(state, npcId, {personality = 'zakelijk', baseAggression = null} = {}) {
  const a = ensureAggression(state);
  if (!a.npcs[npcId]) {
    const mod = PERSONALITY_MODS[personality] || PERSONALITY_MODS.zakelijk;
    a.npcs[npcId] = {
      id: npcId, personality, aggression: baseAggression ?? Math.max(0, 25 + mod.aggression), stress: 20,
      emotion: 'neutraal', memory: {}, lastTriggerAt: -1e9, chainCount: 0, chainWindowStart: -1e9,
      cooldownUntil: 0, conflictsResolved: 0, lastLine: null,
    };
  }
  return a.npcs[npcId];
}

export function syncNpcEmotion(state, npcId, extra = {}) {
  const a = ensureAggression(state);
  const n = a.npcs[npcId];
  if (!n) return null;
  n.emotion = emotionFromAggression(n.aggression, extra);
  return n.emotion;
}

export function escalateAggression(state, npcId, trigger = 'refusal', opts = {}) {
  const a = ensureAggression(state);
  const n = npcAggressionState(state, npcId, opts);
  const clock = state.clock || 0;
  const cooldown = CRIME_CONFIG.aggression.cooldownMin;
  // Voorkom agressie-lussen: externe trigger binnen cooldown telt maar beperkt.
  if (clock < n.cooldownUntil) return {npcId, emotion: n.emotion, aggression: n.aggression, action: 'none', text: null, suppressed: true};
  n.cooldownUntil = clock + 5;
  const base = CRIME_CONFIG.aggression.triggers[trigger] ?? 8;
  const mod = PERSONALITY_MODS[n.personality] || PERSONALITY_MODS.zakelijk;
  const mult = 1 + (mod.aggression || 0) / 35;
  const delta = Math.max(1, Math.round((base + (opts.extra || 0)) * mult));
  n.aggression = Math.max(0, Math.min(100, n.aggression + delta));
  n.stress = Math.min(100, n.stress + Math.round(delta * 0.5));
  n.memory[trigger] = (n.memory[trigger] || 0) + 1;
  n.lastTriggerAt = clock;
  n.emotion = emotionFromAggression(n.aggression, opts);
  let action = 'gesture';
  if (n.aggression >= CRIME_CONFIG.aggression.attackThreshold) action = 'attack';
  else if (n.aggression >= CRIME_CONFIG.aggression.leaveThreshold) action = 'leave';
  else if (n.aggression >= 45) action = 'warn';
  // Kettingreacties begrenzen: maximaal N escalaties per tijdvenster.
  if (clock - n.chainWindowStart > 180) { n.chainWindowStart = clock; n.chainCount = 0; }
  if (['attack', 'leave', 'warn'].includes(action)) {
    if (n.chainCount >= CRIME_CONFIG.aggression.maxChainReactions) {
      action = 'gesture';
      n.aggression = Math.min(n.aggression, 55);
    } else n.chainCount++;
  }
  let category = action === 'attack' ? 'anger' : action === 'leave' ? 'conflict' : action === 'warn' ? 'anger' : 'complaint';
  const line = pickDialogue(category, () => nextRng(state), {personality: n.personality, mood: n.emotion, key: 'agg:' + npcId, state});
  n.lastLine = line.text;
  return {npcId, emotion: n.emotion, aggression: n.aggression, delta, action, text: line.text, stress: n.stress};
}

export function deescalateAggression(state, npcId, action = 'apology') {
  const a = ensureAggression(state);
  const n = a.npcs[npcId];
  if (!n) return {ok: false, reason: 'onbekend'};
  const amount = CRIME_CONFIG.aggression.deescalate[action] ?? CRIME_CONFIG.aggression.deescalate.apology;
  n.aggression = Math.max(0, n.aggression - amount);
  n.stress = Math.max(0, n.stress - Math.round(amount * 0.6));
  if (action === 'apology' || action === 'calmTalk') n.conflictsResolved = (n.conflictsResolved || 0) + 1;
  n.emotion = emotionFromAggression(n.aggression, {friendly: n.aggression < 15});
  if (n.aggression < 35 && action !== 'end' && action !== 'walkaway') {
    if (!n.resolvedAt || (state.clock || 0) - n.resolvedAt > 200) {
      n.resolvedAt = state.clock || 0;
      a.resolvedCount = (a.resolvedCount || 0) + 1;
    }
  }
  const line = pickDialogue(n.aggression < 30 ? 'apology' : 'greeting', () => nextRng(state), {personality: n.personality, mood: n.emotion, key: 'deesc:' + npcId, state});
  n.lastLine = line.text;
  return {ok: true, npcId, emotion: n.emotion, aggression: n.aggression, action, text: line.text, resolved: n.aggression < 35};
}

export function calmNpc(state, npcId) {
  const a = ensureAggression(state);
  const n = a.npcs[npcId];
  if (!n) return null;
  n.aggression = Math.max(0, n.aggression - 8);
  n.stress = Math.max(0, n.stress - 10);
  return syncNpcEmotion(state, npcId);
}

export function escalateFromNegotiation(state, customer, outcome) {
  const id = customer.id || customer.contactId || customer.name;
  if (!['walkaway', 'conflict', 'refused'].includes(outcome)) return null;
  const trigger = outcome === 'conflict' ? 'insult' : outcome === 'walkaway' ? 'brokenDeal' : 'lowball';
  const res = escalateAggression(state, id, trigger, {personality: customer.personality});
  customer.aggression = res.aggression;
  customer.mood = res.emotion;
  customer.relation = Math.max(-100, Math.min(100, (customer.relation ?? 25) - (outcome === 'conflict' ? 8 : 3)));
  return res;
}

export function conflictResponse(state, npcId, action) {
  const a = ensureAggression(state);
  const n = a.npcs[npcId];
  if (!n) return {ok: false, reason: 'onbekend'};
  if (['apology', 'calmTalk', 'compensation'].includes(action)) return {ok: true, ...deescalateAggression(state, npcId, action)};
  if (action === 'walkaway' || action === 'end') {
    n.emotion = action === 'walkaway' ? 'vluchtend' : n.emotion;
    n.cooldownUntil = (state.clock || 0) + CRIME_CONFIG.aggression.cooldownMin;
    return {ok: true, ended: true, action, emotion: n.emotion, aggression: n.aggression};
  }
  if (action === 'help') {
    n.aggression = Math.max(0, n.aggression - 12);
    n.emotion = emotionFromAggression(n.aggression, {afraid: true});
    return {ok: true, action, emotion: n.emotion, text: 'Iemand belt hulp, houd even afstand.'};
  }
  return {ok: false, reason: 'onbekende-actie'};
}

/** Omstanders reageren op een conflict; gebruikt de bestaande life-eigenschappen. */
export function bystanderReaction(life, random = Math.random) {
  if (!life) return 'watch';
  if ((life.damage || 0) >= 25 || !life.mobility) return 'help';
  if ((life.fear ?? 0) > 0.72) return 'panic';
  if ((life.empathy ?? 0) > 0.65) return 'help';
  if ((life.empathy ?? 0) > 0.32) return 'call';
  return random() < 0.2 ? 'leave' : 'watch';
}

export function physicalConflictDamage(npc, rng) {
  const strength = 4 + (npc.aggression || 40) / 100 * 8;
  return Math.round(strength + (rng ? rng() * 3 : 0));
}

export function emotionColor(emotion) {
  return ({
    neutraal: '#9fa8b3', vriendelijk: '#7ddc9a', geinteresseerd: '#7bd3ff', ongeduldig: '#e8c15a',
    geirriteerd: '#e89a4a', boos: '#e8614f', intimiderend: '#c44545', agressief: '#ff3b3b',
    bang: '#b9a4e8', in_paniek: '#d68be8', vluchtend: '#a0a0a0', gewond: '#e87a7a', herstellend: '#7ac8c8',
  })[emotion] || '#9fa8b3';
}

export {EMOTION_STATES};
