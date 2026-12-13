// Opslagregels voor voertuigcompartimenten: volume, gewicht, afmeting en "niet dubbel aanwezig".
// Puur: één bron van waarheid voor UI, API, NPC-gedrag en tests. Het VoertuigOpslag-object
// (vehicle-storage.js) is de enige die de inventaris muteert.
import {itemDef, newEntryId} from './vehicle-items.js';

const round2 = v => Math.round(v * 100) / 100;
export const FOLD_RATIO = .4; // opgevouwen kleding/bag in het handschoenenkastje

/** Ruimtebeslag van een entry in liter (opgevouwen of niet). */
export function entrySize(entry) {
  const d = itemDef(entry.id);
  return entry.folded && d.foldable ? round2(d.size * FOLD_RATIO) : d.size;
}
export function entryWeight(entry) {
  const d = itemDef(entry.id);
  return round2(d.weight * (entry.qty || 1));
}
/** De kleinste maat (m) bepaalt of iets door een zijdeur/klep past. */
export function minDimension(entry) {
  return Math.min(...itemDef(entry.id).shape);
}

export function allowedInSlot(itemId, slot) {
  const d = itemDef(itemId);
  if (slot?.accepts && !slot.accepts.includes(itemId)) return false;
  if (d.parking && !slot?.parking) return false;
  return true;
}

/** Past het voorwerp nog in de locatie? Geeft {ok, reason} terug (reason in het Nederlands). */
export function fitsIn(slot, usage, entry) {
  const d = itemDef(entry.id);
  const size = entrySize(entry), weight = entryWeight(entry);
  if (slot.volume && usage.volume + size > slot.volume + 1e-6) {
    return {ok: false, reason: `${slot.name} is vol (${Math.round(usage.volume + size)}/${slot.volume} L)`};
  }
  if (slot.weight && usage.weight + weight > slot.weight + 1e-6) {
    return {ok: false, reason: `Te zwaar voor ${slot.name} (${slot.weight} kg)`};
  }
  if (slot.maxLength && Math.min(...d.shape) > slot.maxLength + 1e-6) {
    return {ok: false, reason: `Te groot voor ${slot.name}`};
  }
  return {ok: true};
}

/** Gebruik (L, kg) van één locatie uit de stacks. */
export function slotUsage(entries) {
  let volume = 0, weight = 0;
  for (const e of entries) { volume += entrySize(e) * (e.qty || 1); weight += entryWeight(e); }
  return {volume: round2(volume), weight: round2(weight)};
}

/** Voegt een stack samen met een bestaande stack van hetzelfde voorwerp (zelfde verborgen plek). */
export function mergeStack(entries, entry, maxStack = 8) {
  const target = entries.find(e => e.id === entry.id && e.hidden === entry.hidden && (e.folded || false) === (entry.folded || false) && !e.frozen);
  if (target && (target.qty || 1) + entry.qty <= maxStack && (entry.qty || 1) > 1) {
    target.qty = (target.qty || 1) + entry.qty;
    return {entry: target, merged: true};
  }
  return {entry, merged: false};
}

export function makeEntry(itemId, qty = 1, opts = {}) {
  const d = itemDef(itemId);
  return {
    uid: opts.uid || newEntryId(),
    id: itemId,
    qty: Math.max(1, Math.floor(qty)),
    hidden: !!opts.hidden,
    hint: opts.hint || (d.legal === 'illegal' ? 'verdacht' : ''),
    folded: !!opts.folded,
    value: opts.value ?? (d.money ? 50 * qty : 0),
    serial: opts.serial || null,
    frozen: !!opts.frozen,
  };
}
