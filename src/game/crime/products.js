/* Fictieve productvoorraad in "lots" (partijen met kwaliteit 1–100).
   Werkt op iedere holder met {lots, goodsCapacity} — in de game is dat de
   bestaande Inventory-instantie (src/game/inventory.js). Puur en testbaar. */
import {CRIME_CONFIG} from './crime-config.js';
import {getProduct} from './data/products.js';

export function nextLotId(holder) {
  holder.nextLotId = Math.max(1, holder.nextLotId || 1);
  return 'L' + (holder.nextLotId++);
}

export function createLot(holder, {product, qty, quality = 50, clock = 0, expiresAt = null}) {
  const def = getProduct(product);
  if (!def) throw new Error('onbekend product ' + product);
  const q = Math.max(1, Math.min(100, Math.round(Number(quality) || 50)));
  const n = Math.floor(Number(qty) || 0);
  if (!(n > 0)) throw new Error('ongeldige hoeveelheid');
  const lot = {
    id: nextLotId(holder), product: def.id, qty: n, quality: q,
    created: clock, expiresAt: expiresAt ?? (def.shelfLifeMin ? clock + def.shelfLifeMin : null),
    expired: false,
  };
  return lot;
}

export function lotWeight(lot) {
  const def = getProduct(lot.product);
  return (def?.weight || 0) * lot.qty;
}

export function holderCapacity(holder) {
  return holder.goodsCapacity ?? CRIME_CONFIG.playerGoodsCapacity;
}

export function totalWeight(holder) {
  return (holder.lots || []).reduce((s, l) => s + lotWeight(l), 0);
}

export function freeWeight(holder) {
  return Math.max(0, holderCapacity(holder) - totalWeight(holder));
}

export function canAddLots(holder, lots) {
  let extra = 0;
  for (const l of lots) extra += lotWeight(l);
  return totalWeight(holder) + extra <= holderCapacity(holder) + 1e-6;
}

export function addLot(holder, lot) {
  if (!lot || !(lot.qty > 0)) return {ok: false, reason: 'leeg'};
  if (!canAddLots(holder, [lot])) return {ok: false, reason: 'vol'};
  holder.lots ??= [];
  // exact gelijke partijen (zelfde product, kwaliteit en houdbaarheid) samenvoegen
  const same = holder.lots.find(l => !l.expired && l.product === lot.product && l.quality === lot.quality && (l.expiresAt ?? null) === (lot.expiresAt ?? null));
  if (same) same.qty += lot.qty;
  else holder.lots.push({
    id: lot.id || nextLotId(holder), product: lot.product, qty: lot.qty, quality: lot.quality,
    created: lot.created ?? 0, expiresAt: lot.expiresAt ?? null, expired: !!lot.expired,
  });
  return {ok: true, lot: same || holder.lots[holder.lots.length - 1]};
}

/** Voegt een nieuwe partij rechtstreeks toe (maakt eerst een lot aan). */
export function addProduct(holder, productId, qty, quality = 50, clock = 0) {
  const def = getProduct(productId);
  if (!def) return {ok: false, reason: 'onbekend-product'};
  const n = Math.floor(Number(qty) || 0);
  if (!(n > 0)) return {ok: false, reason: 'aantal'};
  const lot = createLot(holder, {product: productId, qty: n, quality, clock});
  if (!canAddLots(holder, [lot])) return {ok: false, reason: 'vol'};
  return addLot(holder, lot);
}

export function removeFromLot(holder, lotId, qty = 1) {
  const lots = holder.lots || [];
  const i = lots.findIndex(l => l.id === lotId);
  if (i < 0) return null;
  const lot = lots[i];
  const n = Math.floor(Number(qty) || 0);
  if (!(n > 0) || n > lot.qty) return null;
  const out = {...lot, qty: n};
  lot.qty -= n;
  if (lot.qty <= 0) lots.splice(i, 1);
  return out;
}

export function takeProduct(holder, productId, qty = 1, {minQuality = 1, maxQuality = 100, prefer = 'oudste'} = {}) {
  const want = Math.floor(Number(qty) || 0);
  if (!(want > 0)) return {ok: false, reason: 'aantal'};
  const lots = (holder.lots || []).filter(l => l.product === productId && !l.expired && l.quality >= minQuality && l.quality <= maxQuality);
  if (!lots.length) return {ok: false, reason: 'geen-voorraad'};
  const ordered = [...lots].sort((a, b) => prefer === 'kwaliteit' ? b.quality - a.quality : prefer === 'goedkoopste' ? a.quality - b.quality : (a.created - b.created) || (a.id.localeCompare(b.id)));
  const total = ordered.reduce((s, l) => s + l.qty, 0);
  if (total < want) return {ok: false, reason: 'onvoldoende-voorraad', available: total};
  const removed = [];
  let left = want;
  for (const l of ordered) {
    if (left <= 0) break;
    const take = Math.min(left, l.qty);
    const out = removeFromLot(holder, l.id, take);
    if (out) { removed.push(out); left -= take; }
  }
  return {ok: true, lots: removed, qty: want};
}

export function returnLots(holder, lots) {
  const leftovers = [];
  for (const l of lots) {
    const r = addLot(holder, l);
    if (!r.ok) leftovers.push(l);
  }
  return leftovers;
}

export function splitLot(holder, lotId, qty) {
  const lots = holder.lots || [];
  const lot = lots.find(l => l.id === lotId);
  const n = Math.floor(Number(qty) || 0);
  if (!lot || !(n > 0) || n >= lot.qty) return {ok: false, reason: 'aantal'};
  if (!canAddLots(holder, [{...lot, qty: 0}])) return {ok: false, reason: 'vol'};
  lot.qty -= n;
  const part = {...lot, id: nextLotId(holder), qty: n};
  lots.push(part);
  return {ok: true, lot: part, rest: lot};
}

export function combineLots(holder, lotIdA, lotIdB) {
  const lots = holder.lots || [];
  const a = lots.find(l => l.id === lotIdA), b = lots.find(l => l.id === lotIdB);
  if (!a || !b || a === b) return {ok: false, reason: 'onbekend'};
  if (a.product !== b.product) return {ok: false, reason: 'ander-product'};
  if (a.expired || b.expired) return {ok: false, reason: 'verlopen'};
  const totalQty = a.qty + b.qty;
  a.quality = Math.round((a.quality * a.qty + b.quality * b.qty) / totalQty);
  a.qty = totalQty;
  a.expiresAt = a.expiresAt == null ? b.expiresAt : b.expiresAt == null ? a.expiresAt : Math.max(a.expiresAt, b.expiresAt);
  lots.splice(lots.indexOf(b), 1);
  return {ok: true, lot: a};
}

export function discardLot(holder, lotId, qty = null) {
  const lot = (holder.lots || []).find(l => l.id === lotId);
  if (!lot) return {ok: false, reason: 'onbekend'};
  const n = qty == null ? lot.qty : Math.floor(qty);
  if (!(n > 0) || n > lot.qty) return {ok: false, reason: 'aantal'};
  const out = removeFromLot(holder, lotId, n);
  return out ? {ok: true, removed: out} : {ok: false, reason: 'aantal'};
}

/** Atomische overdracht tussen twee houders; bij plaatsgebrek blijft alles bij de bron. */
export function transferLots(source, dest, lotId, qty = null) {
  const lot = (source.lots || []).find(l => l.id === lotId);
  if (!lot) return {ok: false, reason: 'onbekend'};
  const n = qty == null ? lot.qty : Math.floor(Number(qty) || 0);
  if (!(n > 0) || n > lot.qty) return {ok: false, reason: 'aantal'};
  const probe = {...lot, id: 'probe', qty: n};
  if (!canAddLots(dest, [probe])) return {ok: false, reason: 'vol'};
  const removed = removeFromLot(source, lotId, n);
  if (!removed) return {ok: false, reason: 'aantal'};
  const added = addLot(dest, {...removed, id: undefined});
  if (!added.ok) {
    returnLots(source, [removed]);
    return {ok: false, reason: added.reason};
  }
  return {ok: true, moved: n, lot: added.lot};
}

export function stockByProduct(holder) {
  const out = {};
  for (const lot of holder.lots || []) {
    if (lot.expired) continue;
    const def = getProduct(lot.product);
    if (!def) continue;
    const cur = out[lot.product] || (out[lot.product] = {product: lot.product, name: def.name, qty: 0, weight: 0, qualitySum: 0, lots: 0, avgQuality: 0});
    cur.qty += lot.qty;
    cur.weight += lotWeight(lot);
    cur.qualitySum += lot.quality * lot.qty;
    cur.lots++;
  }
  for (const k in out) {
    const s = out[k];
    s.avgQuality = s.qty ? Math.round(s.qualitySum / s.qty) : 0;
    delete s.qualitySum;
  }
  return out;
}

/** Houdbaarheid en kwaliteitsverloop op basis van gespeelde spelminuten. */
export function degradeLots(holder, minutesPassed, {clock = null, decayPerDay = 1.5} = {}) {
  if (!(minutesPassed > 0)) return 0;
  let changed = 0;
  for (const lot of holder.lots || []) {
    if (lot.expired) continue;
    const days = minutesPassed / 1440;
    if (decayPerDay > 0 && lot.quality > 1 && days > 0) {
      const nq = Math.max(1, lot.quality - days * decayPerDay);
      if (Math.floor(nq) !== lot.quality) { lot.quality = Math.max(1, Math.floor(nq)); changed++; }
    }
    const at = clock ?? lot.created;
    if (lot.expiresAt != null && at > lot.expiresAt) { lot.expired = true; changed++; }
  }
  return changed;
}

export function cleanExpired(holder) {
  const before = holder.lots?.length || 0;
  if (holder.lots) holder.lots = holder.lots.filter(l => !l.expired && l.qty > 0);
  return before - (holder.lots?.length || 0);
}

export function totalGoodsValue(holder) {
  let total = 0;
  for (const lot of holder.lots || []) {
    if (lot.expired) continue;
    const def = getProduct(lot.product);
    if (!def) continue;
    total += def.baseValue * CRIME_CONFIG.qualityPriceFactor(lot.quality) * lot.qty;
  }
  return Math.round(total * 100) / 100;
}

export function snapshotHolder(holder) {
  return {
    capacity: holderCapacity(holder),
    nextLotId: holder.nextLotId || 1,
    lots: (holder.lots || []).map(l => ({...l})),
  };
}

export function restoreHolder(holder, saved) {
  if (!saved || !Array.isArray(saved.lots)) { holder.lots = []; return; }
  holder.lots = saved.lots.filter(l => l && getProduct(l.product) && l.qty > 0).map(l => ({
    id: String(l.id || nextLotId(holder)), product: l.product, qty: Math.floor(l.qty),
    quality: Math.max(1, Math.min(100, Math.round(l.quality ?? 50))),
    created: Number(l.created) || 0, expiresAt: l.expiresAt == null ? null : Number(l.expiresAt),
    expired: !!l.expired,
  }));
  const ids = new Set();
  for (const l of holder.lots) {
    if (ids.has(l.id)) l.id = nextLotId(holder);
    ids.add(l.id);
  }
  holder.nextLotId = Math.max(Number(saved.nextLotId) || 1, ...holder.lots.map(l => (parseInt(String(l.id).replace(/\D/g, ''), 10) || 0) + 1), 1);
  if (saved.capacity && !holder.lockedCapacity) holder.goodsCapacity = Math.max(1, Number(saved.capacity));
}
