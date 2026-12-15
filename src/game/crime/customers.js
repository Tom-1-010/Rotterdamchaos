/* NPC-klanten: persoonlijkheden, stemming, behoeften, relaties, individuele
   budgetten en cooldowns. Puur en deterministisch via de spel-RNG. */
import {CRIME_CONFIG, nextRng, rngInt, rngPick} from './crime-config.js';
import {getProduct, productValue, productsForLevel} from './data/products.js';
import {CUSTOMER_NAMES, getContact} from './data/contacts.js';

export const PERSONALITIES = ['vriendelijk', 'ongeduldig', 'achterdochtig', 'spontaan', 'arrogant', 'nerveus', 'agressief', 'rustig', 'zakelijk', 'onbetrouwbaar', 'loyalistisch', 'opportunistisch'];

export const EMOTION_STATES = ['neutraal', 'vriendelijk', 'geinteresseerd', 'ongeduldig', 'geirriteerd', 'boos', 'intimiderend', 'agressief', 'bang', 'in_paniek', 'vluchtend', 'gewond', 'herstellend'];

export const PERSONALITY_MODS = {
  vriendelijk: {patience: 1, trust: 8, aggression: -10, loyalty: 6, priceTolerance: 0.02, haggle: 0.85, opening: 0.95},
  ongeduldig: {patience: -2, trust: 0, aggression: 4, loyalty: -2, priceTolerance: -0.02, haggle: 1.1, opening: 0.9},
  achterdochtig: {patience: 0, trust: -14, aggression: 2, loyalty: -4, priceTolerance: -0.05, haggle: 1.15, opening: 0.82},
  spontaan: {patience: 0, trust: 4, aggression: 0, loyalty: 2, priceTolerance: 0.04, haggle: 0.75, opening: 0.98},
  arrogant: {patience: -1, trust: -6, aggression: 8, loyalty: -2, priceTolerance: 0.03, haggle: 1.2, opening: 0.88},
  nerveus: {patience: -1, trust: -8, aggression: -4, loyalty: 0, priceTolerance: -0.03, haggle: 0.8, opening: 0.92},
  agressief: {patience: -2, trust: -10, aggression: 32, loyalty: -4, priceTolerance: 0, haggle: 1.1, opening: 0.86},
  rustig: {patience: 2, trust: 4, aggression: -8, loyalty: 4, priceTolerance: 0.01, haggle: 0.9, opening: 0.94},
  zakelijk: {patience: 1, trust: 2, aggression: -2, loyalty: 2, priceTolerance: 0.02, haggle: 1.05, opening: 0.9},
  onbetrouwbaar: {patience: 0, trust: -12, aggression: 6, loyalty: -18, priceTolerance: 0, haggle: 1.15, opening: 0.8},
  loyalistisch: {patience: 1, trust: 12, aggression: -4, loyalty: 20, priceTolerance: 0.03, haggle: 0.85, opening: 0.97},
  opportunistisch: {patience: 0, trust: -4, aggression: 2, loyalty: -8, priceTolerance: 0.05, haggle: 1.2, opening: 0.85},
};

export function ensureMarket(state) {
  state.market ??= {demand: {}, soldToday: 0, day: 1, guestSales: 0};
  state.market.demand ??= {};
  return state.market;
}

export function etatForMood(mood) {
  return EMOTION_STATES.includes(mood) ? mood : 'neutraal';
}

export function makeProfile({id, name, age = 30, personality = 'zakelijk', faction = null, relation = 25, budget = 120, life = null}) {
  const mod = PERSONALITY_MODS[personality] || PERSONALITY_MODS.zakelijk;
  const p = {
    id, name, age: Math.max(18, Math.round(age)), personality, faction,
    patience: 5 + mod.patience, maxPatience: Math.max(3, 5 + mod.patience),
    trust: 35 + mod.trust, reliability: 55 + mod.loyalty * 0.5, aggression: Math.max(0, 25 + mod.aggression),
    stress: 25, loyalty: 45 + mod.loyalty, budget: Math.max(0, Math.round(budget)),
    relation: Math.max(-100, Math.min(100, relation)), interactions: 0, purchaseCount: 0, spent: 0,
    mood: 'neutraal', conflictMemory: 0, lastSaleAt: -1e9, cooldownUntil: 0, lastProduct: null,
    priceTolerance: mod.priceTolerance, haggle: mod.haggle, opening: mod.opening,
    preferences: null, active: true, adult: true,
  };
  if (life) applyLifeNeeds(p, life);
  return p;
}

export function createContactProfile(contactId, saved = null) {
  const c = getContact(contactId);
  if (!c) return null;
  const p = makeProfile({
    id: 'contact:' + c.id, name: c.name, age: c.age, personality: c.personality,
    faction: c.faction, relation: saved?.relation ?? 25, budget: c.budget,
  });
  p.patience = c.patience ?? p.patience; p.maxPatience = p.patience;
  p.trust = c.trust ?? p.trust; p.reliability = c.reliability ?? p.reliability;
  p.aggression = c.aggression ?? p.aggression; p.loyalty = c.loyalty ?? p.loyalty;
  p.contactId = c.id; p.role = c.role; p.phone = c.phone;
  if (saved) Object.assign(p, {
    relation: saved.relation ?? p.relation, trust: saved.trust ?? p.trust, interactions: saved.interactions ?? 0,
    purchaseCount: saved.purchaseCount ?? 0, spent: saved.spent ?? 0, mood: saved.mood || 'neutraal',
    conflictMemory: saved.conflictMemory ?? 0, budget: saved.budget ?? p.budget,
    cooldownUntil: saved.cooldownUntil ?? 0, lastSaleAt: saved.lastSaleAt ?? -1e9,
    stress: saved.stress ?? p.stress, loyalty: saved.loyalty ?? p.loyalty, unlocked: saved.unlocked ?? true,
  });
  return p;
}

export function createGuestProfile(state, {name = null, age = null, life = null, id = null, budgetBoost = 0} = {}) {
  ensureMarket(state);
  const personality = rngPick(state, PERSONALITIES);
  const n = name || (rngPick(state, CUSTOMER_NAMES) + ' ' + String.fromCharCode(65 + rngInt(state, 0, 25)) + '.');
  const lvl = state.level || 1;
  const budget = Math.round((70 + lvl * 35 + rngInt(state, 0, 70) + budgetBoost) * (0.8 + nextRng(state) * 0.4));
  const p = makeProfile({id: id || ('guest:' + (state.seq++)), name: n, age: age ?? rngInt(state, 21, 55), personality, relation: 25, budget, life});
  const products = productsForLevel(lvl);
  p.preferences = {};
  for (const prod of products) p.preferences[prod.id] = Math.round((0.6 + nextRng(state) * 0.8) * 100) / 100;
  return p;
}

/** Behoeften, pijn en vermoeidheid uit het bestaande life-systeem beïnvloeden gedrag. */
export function applyLifeNeeds(customer, life) {
  if (!life) return customer;
  const tired = (life.energy ?? 50) < 28;
  const hungry = (life.hunger ?? 0) > 78;
  const thirsty = (life.thirst ?? 0) > 78;
  const hurt = (life.damage ?? 0) >= 25 || !life.conscious;
  if (hurt) {
    customer.mood = life.dead ? 'bang' : 'gewond';
    customer.patience = Math.max(1, customer.patience - 2);
    customer.aggression = Math.max(0, customer.aggression - 12);
  } else if (tired || hungry || thirsty) {
    customer.mood = 'ongeduldig';
    customer.patience = Math.max(1, customer.patience - 1);
  } else if ((life.fear ?? 0) > 0.65) {
    customer.mood = 'nerveus';
    customer.patience = Math.max(1, customer.patience - 1);
  }
  customer.needs = {energy: life.energy ?? 50, hunger: life.hunger ?? 0, thirst: life.thirst ?? 0, health: life.health ?? 100};
  return customer;
}

export function getOrCreateRelation(state, profile) {
  state.npcRelations ??= {};
  const key = profile.contactId ? 'contact:' + profile.contactId : profile.name;
  const saved = state.npcRelations[key];
  if (saved) {
    profile.relation = saved.relation ?? profile.relation;
    profile.trust = saved.trust ?? profile.trust;
    profile.interactions = saved.interactions ?? 0;
    profile.conflictMemory = saved.conflictMemory ?? 0;
    profile.cooldownUntil = saved.cooldownUntil ?? 0;
  }
  return key;
}

export function saveRelation(state, profile) {
  state.npcRelations ??= {};
  const key = profile.contactId ? 'contact:' + profile.contactId : profile.name;
  state.npcRelations[key] = {
    relation: profile.relation, trust: profile.trust, interactions: profile.interactions,
    conflictMemory: profile.conflictMemory, cooldownUntil: profile.cooldownUntil,
    mood: profile.mood, purchaseCount: profile.purchaseCount || 0, spent: profile.spent || 0,
  };
  const keys = Object.keys(state.npcRelations);
  if (keys.length > CRIME_CONFIG.persistence.maxNpcRelations) delete state.npcRelations[keys[0]];
}

export function marketDemandFor(state, productId) {
  const m = ensureMarket(state);
  const base = getProduct(productId)?.demand || 1;
  const saturation = m.demand[productId] ?? 0;
  return Math.max(0.55, Math.min(1.6, base - saturation * 0.015));
}

export function customerInterest(state, customer, productId) {
  const def = getProduct(productId);
  if (!def) return {interested: false, score: 0, reason: 'onbekend'};
  const clock = state.clock || 0;
  if (customer.cooldownUntil && clock < customer.cooldownUntil) return {interested: false, score: 0.1, reason: 'cooldown'};
  if ((state.level || 1) < def.unlockLevel) return {interested: false, score: 0, reason: 'niveau'};
  if (customer.budget < def.baseValue * 0.5) return {interested: false, score: 0.05, reason: 'budget'};
  if (customer.mood === 'gewond' || customer.mood === 'vluchtend' || customer.mood === 'in_paniek') return {interested: false, score: 0.05, reason: 'stemming'};
  const pref = customer.preferences?.[productId] ?? 0.75;
  const relationFactor = 0.55 + ((customer.relation ?? 25) + 100) / 200 * 0.45;
  const aggressionPenalty = customer.aggression > 65 ? 0.85 : 1;
  const score = Math.max(0, Math.min(1.5, pref * relationFactor * aggressionPenalty));
  return {interested: score >= 0.32, score, reason: score < 0.32 ? 'geen-interesse' : 'ok'};
}

/** Genereert een fictieve bestelling van een klant. */
export function createCustomerOrder(state, customer, productId, {qty = null, quality = 60, maxAvailable = null} = {}) {
  const def = getProduct(productId);
  if (!def) return {ok: false, reason: 'onbekend-product'};
  const interest = customerInterest(state, customer, productId);
  if (!interest.interested) return {ok: false, reason: interest.reason, interested: false};
  const demand = marketDemandFor(state, productId);
  const unitFair = productValue(def, quality, demand);
  const maxUnitsByBudget = Math.max(1, Math.floor(customer.budget / Math.max(1, unitFair * 0.75)));
  const wanted = qty ?? rngInt(state, 1, Math.max(1, Math.min(4, maxUnitsByBudget, def.weight >= 3 ? 2 : 4)));
  let n = Math.max(1, Math.min(wanted, maxUnitsByBudget));
  if (qty == null && maxAvailable != null) n = Math.max(1, Math.min(n, maxAvailable));
  const openingFactor = (CRIME_CONFIG.customerOpeningFactor.min + nextRng(state) * (CRIME_CONFIG.customerOpeningFactor.max - CRIME_CONFIG.customerOpeningFactor.min)) * (customer.opening || 0.9);
  const relationMod = 0.94 + Math.max(-40, Math.min(40, customer.relation ?? 25)) / 200;
  const openingTotal = Math.max(1, Math.round(unitFair * n * openingFactor * relationMod));
  const maxTotal = Math.max(openingTotal, Math.round(unitFair * n * (1.1 + Math.max(-0.08, Math.min(0.18, (customer.relation ?? 25) / 250)) + (customer.priceTolerance || 0))));
  const order = {
    id: 'order:' + (state.seq++), customerId: customer.id, customerName: customer.name,
    productId, productName: def.name, qty: n, qualityHint: quality, offeredTotal: openingTotal,
    unitOffer: Math.round(openingTotal / n * 100) / 100, fairValue: Math.round(unitFair * n * 100) / 100,
    maxTotal, createdAt: state.clock || 0, expiresAt: (state.clock || 0) + 45, mood: customer.mood,
    relation: customer.relation, status: 'open',
  };
  return {ok: true, order};
}

export function markCustomerSale(state, customer, productId, total, {quality = 50} = {}) {
  ensureMarket(state);
  const m = state.market;
  const base = CRIME_CONFIG.economy.baseCustomerCooldownMin;
  const cooldown = Math.max(30, Math.round(base * (0.75 + nextRng(state) * 0.55) * (customer.haggle || 1)));
  customer.cooldownUntil = (state.clock || 0) + cooldown;
  customer.interactions = (customer.interactions || 0) + 1;
  customer.mood = quality >= 40 ? 'vriendelijk' : 'geirriteerd';
  customer.relation = Math.max(-100, Math.min(100, (customer.relation ?? 25) + (quality >= 55 ? 4 : quality < 35 ? -5 : 1)));
  m.soldToday = (m.soldToday || 0) + 1;
  m.guestSales = (m.guestSales || 0) + 1;
  m.demand[productId] = Math.min(14, (m.demand[productId] || 0) + 0.7 + (quality >= 70 ? 0.2 : 0));
  saveRelation(state, customer);
  return cooldown;
}

export function updateMarket(state, minutesPassed) {
  const m = ensureMarket(state);
  if (!(minutesPassed > 0)) return;
  const clock = state.clock || 0;
  const day = Math.floor(clock / 1440) + 1;
  if (day !== m.day) { m.day = day; m.soldToday = 0; m.guestSales = 0; }
  const hours = minutesPassed / 60;
  for (const k of Object.keys(m.demand)) {
    m.demand[k] = Math.max(0, m.demand[k] - CRIME_CONFIG.economy.demandRecoveryPerGameHour * hours * 0.08);
    if (m.demand[k] < 0.01) delete m.demand[k];
  }
}

export function updateCustomerPatience(customer, delta) {
  customer.patience = Math.max(0, customer.patience + delta);
  if (customer.patience <= 0) customer.mood = 'geirriteerd';
  return customer.patience;
}

export function moodFromAggression(aggression) {
  if (aggression >= 85) return 'agressief';
  if (aggression >= 70) return 'intimiderend';
  if (aggression >= 55) return 'boos';
  if (aggression >= 38) return 'geirriteerd';
  if (aggression >= 24) return 'ongeduldig';
  return 'neutraal';
}
