/* Financiële administratie en atomaire transacties. Gebruikt uitsluitend de
   bestaande wallet (src/game/money.js) en bestaande Inventory-voorraad. Puur. */
import {CRIME_CONFIG} from './crime-config.js';
import {MAX_BALANCE} from '../money.js';
import {getProduct, productValue} from './data/products.js';
import {takeProduct, returnLots, stockByProduct, removeFromLot} from './products.js';
import {registerSaleReputation} from './reputation.js';
import {addXp} from './career.js';

const round2 = n => Math.round(n * 100) / 100;

export function ensureFinance(state) {
  state.finance ??= {day: 1, dayRevenue: 0, dayCosts: 0, week: 1, weekRevenue: 0, weekCosts: 0, history: [], entries: [], seenTx: []};
  const f = state.finance;
  f.day ??= 1; f.dayRevenue ??= 0; f.dayCosts ??= 0; f.week ??= 1; f.weekRevenue ??= 0; f.weekCosts ??= 0;
  f.history ??= []; f.entries ??= []; f.seenTx ??= [];
  state.totalRevenue ??= 0; state.totalCosts ??= 0; state.careerProfit ??= 0;
  return f;
}

export function nextTxId(state, prefix = 'tx') {
  state.seq = Math.max(1, state.seq || 1);
  return `${prefix}_${state.finance?.day || 1}_${state.seq++}`;
}

/** Verwerkt een dag-/weekovergang (gameklok: 1440 minuten per dag). */
export function advanceFinanceCalendar(state, minutesPassed, fromClock = null) {
  const f = ensureFinance(state);
  if (!(minutesPassed > 0)) return;
  const start = fromClock ?? Math.max(0, (state.clock || 0) - minutesPassed);
  const beforeDay = Math.floor(start / 1440) + 1;
  const afterDay = Math.floor((start + minutesPassed) / 1440) + 1;
  if (afterDay === beforeDay) return;
  for (let d = beforeDay; d < afterDay; d++) {
    f.history.push({day: d, revenue: round2(f.dayRevenue), costs: round2(f.dayCosts), profit: round2(f.dayRevenue - f.dayCosts)});
    if (f.history.length > CRIME_CONFIG.economy.maxHistoryDays) f.history.shift();
    f.dayRevenue = 0; f.dayCosts = 0;
    const nextWeek = Math.floor((d) / 7) + 1;
    if (nextWeek !== f.week) { f.week += 1; f.weekRevenue = 0; f.weekCosts = 0; }
    f.day = d + 1;
  }
}

/** Boekt omzet/kosten in de administratie (zonder wallet-mutatie). */
export function recordFinance(state, {amount, type = 'overig', note = '', category = 'overig', clock = null} = {}) {
  const f = ensureFinance(state);
  const cents = Math.round(Number(amount) * 100);
  if (!Number.isFinite(cents) || cents === 0) return null;
  const value = cents / 100;
  if (value > 0) {
    f.dayRevenue = round2(f.dayRevenue + value);
    f.weekRevenue = round2(f.weekRevenue + value);
    state.totalRevenue = round2((state.totalRevenue || 0) + value);
    if (category !== 'investering') state.careerProfit = round2((state.careerProfit || 0) + value);
  } else {
    const cost = -value;
    f.dayCosts = round2(f.dayCosts + cost);
    f.weekCosts = round2(f.weekCosts + cost);
    state.totalCosts = round2((state.totalCosts || 0) + cost);
    if (category !== 'investering') state.careerProfit = round2((state.careerProfit || 0) - cost);
  }
  const entry = {id: state.seq++, clock: clock ?? state.clock ?? 0, day: f.day, amount: value, type, category, note};
  f.entries.unshift(entry);
  if (f.entries.length > CRIME_CONFIG.economy.maxFinanceHistory) f.entries.length = CRIME_CONFIG.economy.maxFinanceHistory;
  return entry;
}

/** Geeft geld uit via de bestaande wallet en boekt de kosten. */
export function payCost(state, wallet, amount, reason, {category = 'kosten', type = 'kost'} = {}) {
  const a = round2(Number(amount) || 0);
  if (!(a > 0)) return {ok: true, amount: 0};
  if (!wallet.spend(a, reason)) return {ok: false, reason: 'saldo', short: Math.max(0, a - wallet.balance)};
  const entry = recordFinance(state, {amount: -a, type, category, note: reason});
  return {ok: true, amount: a, entry};
}

/** Ontvangt geld via de bestaande wallet (met maximumbewaking) en boekt de omzet. */
export function receiveMoney(state, wallet, amount, reason, {category = 'omzet', type = 'omzet'} = {}) {
  const a = round2(Number(amount) || 0);
  if (!(a > 0)) return {ok: false, reason: 'bedrag'};
  if (wallet.balance + a > MAX_BALANCE + 1e-6) return {ok: false, reason: 'maximum'};
  const got = wallet.earn(a, reason);
  if (got + 1e-9 < a) return {ok: false, reason: 'saldo'};
  const entry = recordFinance(state, {amount: a, type, category, note: reason});
  return {ok: true, amount: a, entry};
}

/**
 * Voert een verkoop atomair uit. Alle controles gebeuren vóór iedere mutatie.
 * Dezelfde transactie-ID kan nooit twee keer betalen.
 */
export function executeSale({state, wallet, holder, customer, productId, qty, totalPrice, quality = null, txId = null, preference = 'oudste'}) {
  const def = getProduct(productId);
  if (!def) return {ok: false, reason: 'onbekend-product'};
  const n = Math.floor(Number(qty) || 0);
  if (!(n > 0)) return {ok: false, reason: 'aantal'};
  const price = round2(Number(totalPrice));
  if (!(price > 0)) return {ok: false, reason: 'prijs'};
  if (!wallet) return {ok: false, reason: 'geen-wallet'};
  if (!holder) return {ok: false, reason: 'geen-voorraad'};
  const id = txId || nextTxId(state, 'sale');
  const f = ensureFinance(state);
  if (f.seenTx.includes(id)) return {ok: false, reason: 'dubbel', duplicate: true, txId: id};
  if (!customer || customer.active === false) return {ok: false, reason: 'klant-niet-actief'};
  const stock = stockByProduct(holder)[productId];
  if (!stock || stock.qty < n) return {ok: false, reason: 'onvoldoende-voorraad', available: stock?.qty || 0};
  const budget = Number.isFinite(customer.budget) ? customer.budget : Infinity;
  if (price > budget + 1e-6) return {ok: false, reason: 'klant-budget', available: budget};
  if (wallet.balance + price > MAX_BALANCE + 1e-6) return {ok: false, reason: 'maximum'};
  let taken;
  if (quality != null) {
    // Kies de partijen die het dichtst bij de afgesproken kwaliteit liggen (mag uit meerdere partijen).
    const lots = (holder.lots || []).filter(l => l.product === productId && !l.expired)
      .sort((a, b) => Math.abs(a.quality - quality) - Math.abs(b.quality - quality) || (a.created - b.created));
    const totalQty = lots.reduce((s, l) => s + l.qty, 0);
    if (totalQty < n) return {ok: false, reason: 'onvoldoende-voorraad', available: totalQty};
    const picked = [];
    let left = n;
    for (const lot of lots) {
      if (left <= 0) break;
      const take = Math.min(left, lot.qty);
      const out = removeFromLot(holder, lot.id, take);
      if (out) { picked.push(out); left -= take; }
    }
    if (left > 0) { returnLots(holder, picked); return {ok: false, reason: 'onvoldoende-voorraad'}; }
    taken = {ok: true, lots: picked, qty: n};
  } else {
    taken = takeProduct(holder, productId, n, {prefer: preference});
  }
  if (!taken.ok) return {ok: false, reason: taken.reason || 'voorraad'};
  const earned = wallet.earn(price, 'verkoop: ' + def.name);
  if (earned + 1e-9 < price) {
    returnLots(holder, taken.lots);
    return {ok: false, reason: 'betaling-mislukt'};
  }
  const totalQty = taken.lots.reduce((s, l) => s + l.qty, 0);
  const avgQuality = Math.round(taken.lots.reduce((s, l) => s + l.quality * l.qty, 0) / Math.max(1, totalQty));
  const entry = recordFinance(state, {amount: price, type: 'verkoop', category: 'omzet', note: `${def.name} ×${n} (kwaliteit ${avgQuality})`});
  f.seenTx.push(id);
  if (f.seenTx.length > CRIME_CONFIG.economy.maxTransactionHistory) f.seenTx.shift();
  const sale = {
    id, txId: id, clock: state.clock ?? 0, customerId: customer.id || null, customerName: customer.name || 'Klant',
    productId, productName: def.name, qty: n, quality: avgQuality, totalPrice: price, unitPrice: round2(price / n),
    lots: taken.lots, financeEntry: entry,
  };
  state.finance.sales ??= [];
  state.finance.sales.push(sale);
  if (state.finance.sales.length > 60) state.finance.sales.shift();
  state.lastTransaction = sale;
  state.tasksCompleted = (state.tasksCompleted || 0) + 1;
  if (customer.budget !== undefined) customer.budget = Math.max(0, round2(customer.budget - price));
  customer.lastSaleAt = state.clock ?? 0;
  customer.spent = round2((customer.spent || 0) + price);
  customer.purchaseCount = (customer.purchaseCount || 0) + 1;
  customer.lastProduct = productId;
  registerSaleReputation(state, {price, quality: avgQuality, customer, negotiation: 1});
  const xp = (def.xpPerSale || 5) + (n > 1 ? 2 : 0);
  const levelInfo = addXp(state, xp);
  state.flags ??= {};
  state.flags.firstSaleDone = true;
  return {ok: true, sale, xp, levelUp: levelInfo.up, level: levelInfo.level, entry};
}

export function financeSummary(state) {
  const f = ensureFinance(state);
  return {
    day: f.day, week: f.week, dayRevenue: f.dayRevenue, dayCosts: f.dayCosts, dayProfit: round2(f.dayRevenue - f.dayCosts),
    weekRevenue: f.weekRevenue, weekCosts: f.weekCosts, weekProfit: round2(f.weekRevenue - f.weekCosts),
    totalRevenue: state.totalRevenue || 0, totalCosts: state.totalCosts || 0,
    careerProfit: state.careerProfit || 0, history: f.history.slice(-14), entries: f.entries.slice(0, 40),
    lastTransaction: state.lastTransaction || null,
  };
}

export function expectedSaleValue(product, quality, demand = 1) {
  return productValue(product, quality, demand);
}
