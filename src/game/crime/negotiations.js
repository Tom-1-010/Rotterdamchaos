/* Onderhandelingen met fictieve klanten. Puur state-machine; transacties worden
   pas uitgevoerd na expliciete bevestiging via transactions.js. */
import {CRIME_CONFIG, nextRng} from './crime-config.js';
import {getProduct} from './data/products.js';
import {pickDialogue} from './data/dialogues.js';
import {moodFromAggression} from './customers.js';

const round2 = n => Math.round(n * 100) / 100;
const round5 = n => Math.max(1, Math.round(n / 5) * 5);

export function createNegotiation(state, {customer, order, product, quality = 60, clock = null}) {
  const def = typeof product === 'string' ? getProduct(product) : product;
  if (!def) throw new Error('onbekend product');
  const now = clock ?? state.clock ?? 0;
  const patience = Math.max(1, Math.min(8, customer.patience || CRIME_CONFIG.negotiation.basePatience));
  const neg = {
    id: 'neg_' + (state.seq++),
    customerId: customer.id, contactId: customer.contactId || null, customerName: customer.name,
    productId: def.id, productName: def.name, qty: order.qty, quality,
    fairValue: order.fairValue, openingOffer: order.offeredTotal, npcOffer: order.offeredTotal,
    maxTotal: order.maxTotal, agreedPrice: null, status: 'open',
    patience, maxPatience: patience, round: 0, history: [],
    createdAt: now, expiresAt: now + 60, lastLine: null,
  };
  const line = pickDialogue('ordering', () => nextRng(state), {personality: customer.personality, mood: customer.mood, key: 'order:' + customer.id, state});
  neg.lastLine = line.text;
  neg.history.push({actor: 'npc', action: 'order', price: neg.npcOffer, qty: neg.qty, text: line.text});
  return neg;
}

function applyAggression(customer, amount) {
  customer.aggression = Math.max(0, Math.min(100, (customer.aggression || 20) + amount));
  customer.mood = moodFromAggression(customer.aggression);
  return customer.mood;
}

function finish(neg, status, outcome, extra = {}) {
  neg.status = status;
  neg.outcome = outcome;
  return {neg, outcome, ...extra};
}

function priceCeiling(neg, customer) {
  const patienceRatio = neg.maxPatience ? neg.patience / neg.maxPatience : 0;
  const moodFactor = customer.mood === 'boos' || customer.mood === 'agressief' ? 0.9 : customer.mood === 'geïrriteerd' ? 0.95 : 1;
  const relationFactor = 0.96 + Math.max(-30, Math.min(30, customer.relation ?? 25)) / 300;
  return neg.maxTotal * (0.94 + patienceRatio * 0.08) * moodFactor * relationFactor;
}

function personalityCounterChance(customer) {
  switch (customer.personality) {
    case 'agressief': return 0.35;
    case 'arrogant': return 0.4;
    case 'ongeduldig': return 0.38;
    case 'nerveus': return 0.65;
    case 'spontaan': return 0.72;
    case 'vriendelijk': return 0.66;
    case 'loyalistisch': return 0.68;
    case 'zakelijk': return 0.55;
    case 'achterdochtig': return 0.46;
    default: return CRIME_CONFIG.negotiation.counterAcceptChance;
  }
}

function makeLine(state, neg, customer, category, key) {
  const l = pickDialogue(category, () => nextRng(state), {personality: customer.personality, mood: customer.mood, key: key || ('neg:' + customer.id), state});
  neg.lastLine = l.text;
  neg.history.push({actor: 'npc', action: category, price: neg.npcOffer, qty: neg.qty, text: l.text});
  return l.text;
}

export function negotiate(state, neg, customer, action, payload = {}) {
  if (!neg || neg.status !== 'open') return {ok: false, reason: 'afgesloten', neg, outcome: 'ended'};
  const def = getProduct(neg.productId);
  if (!def) return {ok: false, reason: 'onbekend-product', neg};
  neg.round++;
  const rand = () => nextRng(state);

  if (action === 'accept') {
    neg.agreedPrice = round2(neg.npcOffer);
    neg.status = 'agreed';
    neg.outcome = 'accepted';
    customer.relation = Math.max(-100, Math.min(100, (customer.relation ?? 25) + 1));
    customer.patience = Math.max(1, customer.patience - 1);
    const text = makeLine(state, neg, customer, 'happy', 'happy:' + customer.id);
    neg.history.push({actor: 'player', action: 'accept', price: neg.agreedPrice, qty: neg.qty, text: 'Akkoord.'});
    return {ok: true, outcome: 'accepted', neg, price: neg.agreedPrice, qty: neg.qty, text, needsConfirmation: true};
  }

  if (action === 'counter' || action === 'quantity') {
    let qty = parseInt(payload.qty ?? neg.qty, 10);
    if (!Number.isFinite(qty) || qty < 1) return {ok: false, reason: 'aantal', neg, outcome: 'open'};
    qty = Math.min(qty, 99);
    let advance;
    if (payload.totalPrice !== undefined) advance = round2(Number(payload.totalPrice));
    else if (payload.unitPrice !== undefined) advance = round2(Number(payload.unitPrice) * qty);
    else advance = round2(neg.npcOffer);
    if (!(advance > 0)) return {ok: false, reason: 'prijs', neg, outcome: 'open'};
    const customerMax = priceCeiling(neg, customer) * (qty / Math.max(1, neg.qty - qty + qty)) * (def.demand >= 0 ? 1 : 1);
    // Bij grotere aantallen schaalt de totale prijs mee; de klant beoordeelt de totaalprijs tegen zijn budget en voorkeur.
    const ceilingTotal = customerMax * (qty / Math.max(1, neg.qty));
    const unitCeiling = ceilingTotal / Math.max(1, qty);
    const unitAsk = advance / qty;
    const openingUnit = neg.openingOffer / Math.max(1, neg.qty);
    const fairUnit = Math.max(1, neg.fairValue / Math.max(1, neg.qty));
    const patienceRatio = neg.patience / Math.max(1, neg.maxPatience);

    // Genegeerde/extreme vraag of belediging → escalatie, maar geleidelijk per persoonlijkheid.
    const extreme = unitAsk > fairUnit * (CRIME_CONFIG.negotiation.insultThreshold + (customer.personality === 'arrogant' ? -0.08 : 0));
    const overBudget = advance > customer.budget * 1.05 && qty <= neg.qty;
    if (overBudget || extreme) {
      neg.patience = Math.max(0, neg.patience - 1);
      const aggroAdd = customer.personality === 'agressief' ? 24 : customer.personality === 'arrogant' ? 14 : customer.personality === 'achterdochtig' ? 10 : 7;
      const mood = applyAggression(customer, aggroAdd);
      pickDialogue('refusal', () => nextRng(state), {personality: customer.personality, mood, key: 'refuse:' + customer.id, state});
      const walk = customer.aggression >= CRIME_CONFIG.aggression.leaveThreshold || neg.patience <= 0 || customer.personality === 'ongeduldig';
      const conflict = customer.aggression >= CRIME_CONFIG.aggression.attackThreshold;
      const cat = conflict || walk ? (conflict ? 'conflict' : 'anger') : 'refusal';
      const text = makeLine(state, neg, customer, cat, cat + ':' + customer.id);
      neg.status = conflict ? 'conflict' : walk ? 'walkaway' : 'open';
      neg.outcome = conflict ? 'conflict' : walk ? 'walkaway' : 'refused';
      neg.history.push({actor: 'player', action: 'counter', price: advance, qty, text: `€${advance} voor ${qty}`});
      customer.relation = Math.max(-100, Math.min(100, (customer.relation ?? 25) - (conflict ? 12 : walk ? 5 : 2)));
      return {ok: true, outcome: neg.outcome, neg, text, walkAway: walk || conflict, conflict, mood, price: advance, qty};
    }

    // Realistisch tegenvoorstel: accepteer of doe een tegenbod.
    const acceptChance = personalityCounterChance(customer) * (0.65 + patienceRatio * 0.35);
    const likelyAccept = unitAsk <= unitCeiling * (0.98 + (customer.priceTolerance || 0));
    if (likelyAccept && (unitAsk <= unitCeiling * 0.9 || rand() < acceptChance)) {
      neg.qty = qty;
      neg.agreedPrice = round2(advance);
      neg.status = 'agreed';
      neg.outcome = 'accepted';
      const text = makeLine(state, neg, customer, 'happy', 'agree:' + customer.id);
      neg.history.push({actor: 'player', action: 'counter', price: neg.agreedPrice, qty, text: `€${advance} voor ${qty}`});
      return {ok: true, outcome: 'accepted', neg, price: neg.agreedPrice, qty, text, needsConfirmation: true};
    }

    // Klant doet een tegenbod tussen zijn vorige bod en het hoogste dat hij wil betalen.
    neg.patience = Math.max(0, neg.patience - (customer.personality === 'ongeduldig' ? 2 : 1));
    if (neg.patience <= 0) {
      neg.status = 'walkaway';
      neg.outcome = 'walkaway';
      customer.mood = 'geïrriteerd';
      const text = makeLine(state, neg, customer, 'impatience', 'leave:' + customer.id);
      neg.history.push({actor: 'player', action: 'counter', price: advance, qty, text: `€${advance} voor ${qty}`});
      return {ok: true, outcome: 'walkaway', neg, text, walkAway: true, price: advance, qty};
    }
    const counterUnit = Math.min(unitCeiling, Math.max(openingUnit, (Math.max(openingUnit, unitAsk) + unitCeiling) / 2));
    const sameQty = qty === neg.qty;
    neg.qty = qty;
    neg.maxTotal = Math.round(unitCeiling * qty * 100) / 100;
    neg.npcOffer = round5(counterUnit * qty);
    neg.history.push({actor: 'player', action: 'counter', price: advance, qty, text: `€${advance} voor ${qty}`});
    const text = makeLine(state, neg, customer, 'negotiation', 'counter:' + customer.id);
    neg.history.push({actor: 'npc', action: 'counter', price: neg.npcOffer, qty, text});
    customer.mood = customer.patience <= 1 ? 'ongeduldig' : customer.mood;
    return {
      ok: true, outcome: 'countered', neg, text, price: neg.npcOffer, qty: neg.qty,
      sameQty, patience: neg.patience, mood: customer.mood,
    };
  }

  if (action === 'reject') {
    neg.status = 'rejected';
    neg.outcome = 'rejected';
    const mood = applyAggression(customer, customer.personality === 'agressief' ? 12 : 4);
    customer.relation = Math.max(-100, Math.min(100, (customer.relation ?? 25) - 2));
    const text = makeLine(state, neg, customer, customer.aggression >= 55 ? 'anger' : 'refusal', 'reject:' + customer.id);
    neg.history.push({actor: 'player', action: 'reject', price: 0, qty: neg.qty, text: 'Nee, bedankt.'});
    return {ok: true, outcome: 'rejected', neg, text, mood, walkAway: customer.aggression >= CRIME_CONFIG.aggression.leaveThreshold};
  }

  if (action === 'end') {
    neg.status = 'ended';
    neg.outcome = 'ended';
    const text = makeLine(state, neg, customer, 'greeting', 'bye:' + customer.id);
    neg.history.push({actor: 'player', action: 'end', price: 0, qty: neg.qty, text: 'Ik stop ermee.'});
    return {ok: true, outcome: 'ended', neg, text};
  }

  if (action === 'wait') {
    neg.patience = Math.max(0, neg.patience - (customer.personality === 'ongeduldig' ? 2 : 1));
    if (neg.patience <= 0) {
      neg.status = 'walkaway';
      neg.outcome = 'walkaway';
      const text = makeLine(state, neg, customer, 'impatience', 'impatient:' + customer.id);
      return {ok: true, outcome: 'walkaway', neg, text, walkAway: true};
    }
    const text = makeLine(state, neg, customer, 'impatience', 'wait:' + customer.id);
    return {ok: true, outcome: 'open', neg, text, patience: neg.patience};
  }

  return {ok: false, reason: 'onbekende-actie', neg, outcome: 'open'};
}

export function expireNegotiation(state, neg, customer, clock = state.clock || 0) {
  if (!neg || neg.status !== 'open') return false;
  if (clock < neg.expiresAt) return false;
  neg.status = 'walkaway';
  neg.outcome = 'walkaway';
  customer.patience = 0;
  customer.mood = 'geïrriteerd';
  const l = pickDialogue('impatience', () => nextRng(state), {personality: customer.personality, mood: customer.mood, key: 'expire:' + customer.id, state});
  neg.lastLine = l.text;
  neg.history.push({actor: 'npc', action: 'walkaway', price: 0, qty: neg.qty, text: l.text});
  customer.relation = Math.max(-100, Math.min(100, (customer.relation ?? 25) - 3));
  return true;
}

export function negotiationSummary(neg, customer = null) {
  if (!neg) return null;
  return {
    id: neg.id, customerName: neg.customerName, productId: neg.productId, productName: neg.productName,
    qty: neg.qty, quality: neg.quality, offer: neg.npcOffer, openingOffer: neg.openingOffer, agreedPrice: neg.agreedPrice,
    fairValue: neg.fairValue, maxTotal: neg.maxTotal, status: neg.status, outcome: neg.outcome || null,
    patience: neg.patience, maxPatience: neg.maxPatience, round: neg.round,
    mood: customer?.mood || 'neutraal', relation: customer?.relation ?? 25,
    lastLine: neg.lastLine, history: neg.history.slice(-8),
    needsConfirmation: neg.status === 'agreed',
  };
}
