// Voertuigstatus: vergrendeling, onderdelen, schade, brandstof, motor, eigenaar en de permanente
// inventaris (één object per voertuig, nooit gekopieerd). Puur: geen three/DOM, dus testbaar in Node.
// De visuals (deuren die draaien, geluid, fysieke voorwerpen) leven in vehicle-visuals.js.
import {defaultState, partList, storageSpec} from './vehicle-config.js';
import {entrySize, entryWeight, fitsIn, makeEntry, mergeStack, slotUsage} from './vehicle-storage-rules.js';
const itemDefFor = id => itemDef(id);
import {itemDef} from './vehicle-items.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const round2 = v => Math.round(v * 100) / 100;

// Schadedrempels per onderdeel: boven deze schade opent het niet meer (of zelfs niet met geweld).
export const DAMAGE = {jammed: 55, ruined: 85, breakGlass: 60};

export class VoertuigOpslag {
  constructor(vehicleId, type, {owner = 'nobody', locked = false, fuel = 1, storage = null, parts = null} = {}) {
    this.vehicleId = vehicleId;
    this.type = type;
    this.baseId = vehicleId;
    this.rev = 1;                 // wordt bij elke wijziging opgehoogd (savegame + visuals)
    this.owner = owner;           // 'nobody' | 'player' | 'npc' | 'police'
    this.locked = !!locked;
    this.alarm = false;
    this.fuel = {level: fuel, capacity: 55};
    this.engine = {on: false, health: 100};
    this.odometer = 0;
    this.parts = {};              // key -> {open, locked, broken, glassBroken, damage, target, progress}
    this.storage = {};            // slot -> {id,name,volume,weight,maxLength,visible,access,hidden?,parking?,entries:[]}
    const def = defaultState(type, {owner});
    Object.assign(this.fuel, def.fuel && {level: fuel, capacity: def.fuel.capacity});
    for (const p of partList(type)) this.parts[p.key] = {...def.parts[p.key]};
    const spec = storage || storageSpec(type);
    for (const [id, s] of Object.entries(spec)) {
      this.storage[id] = {id, name: s.name || id, volume: s.volume, weight: s.weight, maxLength: s.maxLength, visible: !!s.visible, access: s.access || 'rear', hidden: s.hidden || null, parking: !!s.parking, entries: []};
    }
    this.searched = {};
    this.dirty = false;
    this.seed = null;             // gevuld door de beheerder bij het spawnen (deterministisch)
  }

  /* ---------------- onderdelen & vergrendeling ---------------- */
  part(key) { return this.parts[key] || null; }
  partKeys() { return Object.keys(this.parts); }
  hasPart(key) { return !!this.parts[key]; }
  partDef(key) { return partList(this.type).find(p => p.key === key) || null; }

  isOpen(key) { const p = this.parts[key]; return !!(p && p.open); }
  isLocked(key) {
    const p = this.parts[key], def = this.partDef(key);
    if (!p || !def) return false;
    return !!(p.locked || (def.lock && this.locked));
  }
  isBroken(key) {
    const p = this.parts[key];
    return !!(p && (p.broken || (p.damage || 0) >= DAMAGE.ruined));
  }
  isGlass(key) {
    const def = this.partDef(key);
    return !!(def && def.glass);
  }
  canOpen(key) {
    const p = this.parts[key], def = this.partDef(key);
    if (!p || !def || def.kind === 'mechanical') return {ok: false, reason: 'Dit onderdeel kan niet open'};
    if (p.glassBroken) return {ok: false, reason: 'Het glas is al kapot'};
    if ((p.damage || 0) >= DAMAGE.ruined && !this.isGlass(key)) return {ok: false, reason: 'Dit onderdeel is total loss'};
    if ((p.damage || 0) >= DAMAGE.jammed && !this.isGlass(key)) return {ok: false, reason: 'Het onderdeel zit klem (schade)'};
    if (this.isLocked(key)) return {ok: false, reason: 'Op slot', locked: true};
    if (this.isOpen(key)) return {ok: false, reason: 'Al open'};
    return {ok: true};
  }
  setLock(key, locked) {
    const p = this.parts[key];
    if (!p) return false;
    if (this.isBroken(key)) return false;
    p.locked = !!locked;
    if (!locked) this.locked = this.locked && Object.keys(this.parts).some(k => k !== key && this.parts[k].locked);
    else this.locked = this.locked || partList(this.type).every(d => !d.lock || this.parts[d.key]?.locked);
    this.rev++; this.dirty = true;
    return true;
  }
  /** Centrale vergrendeling: alle slot-onderdelen. */
  setCentralLock(locked) {
    if (this.isBroken('doorFL') && this.isBroken('doorFR')) return {ok: false, reason: 'Geen enkel slot werkt nog'};
    this.locked = !!locked;
    for (const k of this.partKeys()) if (this.partDef(k)?.lock) this.parts[k].locked = !!locked;
    this.rev++; this.dirty = true;
    this.alarm = false;
    return {ok: true};
  }
  /** Doelstand van een onderdeel (0 of 1), ook midden in de animatie. */
  intent(key) { const p = this.parts[key]; return p ? (p.target ?? (p.open ? 1 : 0)) : 0; }
  /** Probeer te openen (met optioneel geweld: force). Geweld breekt het slot en kan schade geven. */
  openPart(key, {force = false, silent = false} = {}) {
    const p = this.parts[key], def = this.partDef(key);
    if (!p || !def) return {ok: false, reason: 'Onbekend onderdeel'};
    if (def.kind === 'mechanical') return {ok: false, reason: 'Dit onderdeel kan niet open'};
    if (this.isGlass(key)) return this.breakGlass(key, force ? 'force' : 'slide');
    if (this.isOpen(key)) return {ok: false, reason: 'Al open'};
    if ((p.damage || 0) >= DAMAGE.ruined) return {ok: false, reason: 'Dit onderdeel is total loss'};
    if ((p.damage || 0) >= DAMAGE.jammed) {
      if (!force) return {ok: false, reason: 'Het onderdeel zit klem (schade)'};
      p.broken = true;
    }
    if (this.isLocked(key)) {
      if (!force) { this.alarm = true; return {ok: false, reason: 'Op slot', locked: true}; }
      p.locked = false;
      p.damage = Math.max(p.damage || 0, DAMAGE.jammed);
      this.alarm = true;
    }
    p.open = true; p.target = 1; p.progress = 0;
    this.rev++; this.dirty = true;
    if (silent) this.alarm = false;
    return {ok: true, forced: force, silently: silent ? false : this.alarm};
  }
  closePart(key) {
    const p = this.parts[key];
    if (!p) return {ok: false, reason: 'Onbekend onderdeel'};
    if (this.isGlass(key)) { p.open = false; p.target = 0; p.progress = 0; this.rev++; return {ok: true}; }
    if (!p.open) return {ok: false, reason: 'Al dicht'};
    if (this.isBroken(key) && !this.isGlass(key)) return {ok: false, reason: 'Het onderdeel hangt scheef; sluit niet meer'};
    p.open = false; p.target = 0; p.progress = 1;
    // dichtdoen kan ook als het (beschadigde) slot nog dicht is: het slot zelf is dan niet aan de beurt
    this.rev++; this.dirty = true;
    return {ok: true};
  }
  breakGlass(key, how = 'force') {
    const p = this.parts[key], def = this.partDef(key);
    if (!p || !def || !def.glass) return {ok: false, reason: 'Dit onderdeel heeft geen ruit'};
    if (p.glassBroken) return {ok: false, reason: 'Het glas is al kapot'};
    p.glassBroken = true; p.open = true; p.broken = true; p.target = 1; p.progress = 1;
    if (def.lock) this.locked = false;
    for (const k of ['doorFL', 'doorFR', 'doorRL', 'doorRR']) if (def.side && this.parts[k] && this.partDef(k)?.side === def.side) { /* binnenkomst via open ruit */ }
    this.rev++; this.dirty = true;
    return {ok: true, how};
  }
  damagePart(key, amount) {
    const p = this.parts[key];
    if (!p) return null;
    p.damage = clamp((p.damage || 0) + amount, 0, 100);
    this.rev++; this.dirty = true;
    return p.damage;
  }
  /** Een nieuwe eigenaar: vergrendelt opnieuw (tenzij de eigenaar de speler is). */
  setOwner(owner) {
    this.owner = owner;
    this.rev++; this.dirty = true;
    return this.locked;
  }
  /** Ruim het meeste op na een klap: niets. Alleen brandstof en motor kennen een status. */
  refuel(amount) {
    this.fuel.level = clamp(this.fuel.level + amount, 0, 1);
    this.rev++; this.dirty = true;
  }
  consumeFuel(dt) {
    if (!this.engine.on) return;
    this.fuel.level = Math.max(0, this.fuel.level - dt * .00006);
    if (this.fuel.level <= 0) this.engine.on = false;
    this.dirty = true;
  }

  /* ---------------- opslag ---------------- */
  slot(id) { return this.storage[id] || null; }
  slotIds() { return Object.keys(this.storage); }
  usage(id) { return slotUsage(this.slot(id)?.entries || []); }
  allEntries(slotId) { return this.slot(slotId)?.entries || []; }
  findEntry(uid) {
    for (const s of Object.values(this.storage)) { const e = s.entries.find(x => x.uid === uid); if (e) return {slot: s, entry: e}; }
    return null;
  }
  /** Voegt toe (of scant): geeft {ok, entry, reason}. */
  tryAdd(slotId, entry, {silent = false} = {}) {
    const s = this.slot(slotId);
    if (!s) return {ok: false, reason: 'Onbekende opslaglocatie'};
    if (s.parking) return {ok: false, reason: 'Losse voorwerpen kunnen dit vak niet in'};
    const use = this.usage(slotId);
    const fit = fitsIn(s, use, entry);
    if (!fit.ok) return fit;
    // een lading qty in één keer: volume én gewicht voor de hele stapel controleren
    if ((entry.qty || 1) > 1) {
      const n = entry.qty;
      const d = itemDefFor(entry.id);
      const totalVol = entrySize(entry) * n, totalWeight = entryWeight(entry) * n;
      if (use.volume + totalVol > s.volume + 1e-6) return {ok: false, reason: `${s.name} is vol (${Math.round(use.volume)}/${s.volume} L)`};
      if (use.weight + totalWeight > s.weight + 1e-6) return {ok: false, reason: `Te zwaar voor ${s.name} (${s.weight} kg)`};
      if (s.maxLength && Math.min(...d.shape) > s.maxLength + 1e-6) return {ok: false, reason: `Te groot voor ${s.name}`};
    }
    const {entry: e, merged} = mergeStack(s.entries, entry);
    if (!merged) s.entries.push(entry);
    if (!silent) this.rev++;
    this.dirty = true;
    return {ok: true, entry: e, merged, slot: s};
  }
  /** Maakt een voorwerp en stopt het in een locatie. */
  add(slotId, itemId, qty = 1, opts = {}) {
    let entry;
    try { entry = makeEntry(itemId, qty, opts); } catch (e) { return {ok: false, reason: e.message}; }
    return this.tryAdd(slotId, entry);
  }
  /** Gewicht van alles in het voertuig bijhouden voor de zichtbaarheid in de bak. */
  take(uid, qty = 1) {
    const found = this.findEntry(uid);
    if (!found) return {ok: false, reason: 'Niet gevonden'};
    const {slot: s, entry} = found;
    if (entry.frozen) return {ok: false, reason: 'Dit voorwerp is in beslag genomen'};
    const n = clamp(qty, 1, entry.qty || 1);
    entry.qty = (entry.qty || 1) - n;
    if (entry.qty <= 0) s.entries.splice(s.entries.indexOf(entry), 1);
    this.rev++; this.dirty = true;
    return {ok: true, slotId: s.id, entry, qty: n};
  }
  move(uid, toSlot) {
    const found = this.findEntry(uid);
    if (!found) return {ok: false, reason: 'Niet gevonden'};
    if (found.slot.id === toSlot) return {ok: false, reason: 'Ligt daar al'};
    const dest = this.slot(toSlot);
    if (!dest) return {ok: false, reason: 'Onbekende opslaglocatie'};
    const entry = found.entry;
    const fit = fitsIn(dest, this.usage(toSlot), entry);
    if (!fit.ok) return fit;
    found.slot.entries.splice(found.slot.entries.indexOf(entry), 1);
    const {entry: e, merged} = mergeStack(dest.entries, entry);
    if (!merged) dest.entries.push(entry);
    this.rev++; this.dirty = true;
    return {ok: true, slotId: toSlot, entry: e};
  }
  /** Alles van een locatie naar een andere locatie of naar buiten (opvangt door de aanroeper). */
  takeAll(slotId, qty = Infinity) {
    const s = this.slot(slotId);
    if (!s) return [];
    const out = [];
    for (const e of [...s.entries]) {
      const n = Math.min(e.qty || 1, qty);
      e.qty = (e.qty || 1) - n;
      if (e.qty <= 0) s.entries.splice(s.entries.indexOf(e), 1);
      out.push({...e, qty: n});
      qty -= n;
      if (qty <= 0) break;
    }
    if (out.length) { this.rev++; this.dirty = true; }
    return out;
  }
  /** Volume dat een grote locatie visueel vult (voor de zichtbare voorwerpen). */
  fill(slotId) {
    const s = this.slot(slotId);
    if (!s) return 0;
    const u = this.usage(slotId);
    return clamp(u.volume / Math.max(1, s.volume), 0, 1);
  }

  /* ---------------- doorzoeken & contraband ---------------- */
  /** Zichtbare voorwerpen in een locatie (of alle locaties). Verborgen voorwerpen alleen na een diepe zoektocht. */
  visibleEntries(slotId, {deep = false} = {}) {
    const slots = slotId ? [this.slot(slotId)] : Object.values(this.storage);
    const out = [];
    for (const s of slots) for (const e of s.entries || []) if (!e.hidden || deep) out.push(e);
    return out;
  }
  offences({found = null} = {}) {
    const list = [];
    for (const s of Object.values(this.storage)) for (const e of s.entries) {
      const d = itemDef(e.id);
      if (found && !found.has(e.uid)) continue;
      if (d.legal === 'illegal') list.push({entry: e, slot: s.id, label: d.name, points: d.contraband});
    }
    return list;
  }

  /* ---------------- serialisatie ---------------- */
  toJSON() {
    return {
      v: 1,
      vehicleId: this.vehicleId, type: this.type, owner: this.owner, locked: this.locked, alarm: this.alarm,
      fuel: {...this.fuel}, engine: {...this.engine}, odometer: round2(this.odometer),
      parts: Object.fromEntries(Object.entries(this.parts).map(([k, p]) => [k, {open: !!p.open, locked: !!p.locked, broken: !!p.broken, gb: !!p.glassBroken, dmg: round2(p.damage || 0)}])),
      storage: Object.fromEntries(Object.entries(this.storage).map(([k, s]) => [k, s.entries.map(e => ({...e}))])),
      searched: {...this.searched},
    };
  }
  load(json) {
    if (!json || typeof json !== 'object') return false;
    const t = json.type;
    if (t !== this.type) return false; // een ander model: indeling kan niet gekoppeld worden
    this.owner = json.owner || this.owner;
    this.locked = !!json.locked;
    this.alarm = !!json.alarm;
    if (json.fuel) this.fuel = {level: Number.isFinite(json.fuel.level) ? clamp(json.fuel.level, 0, 1) : this.fuel.level, capacity: json.fuel.capacity || this.fuel.capacity};
    if (json.engine) this.engine = {on: false, health: Number.isFinite(json.engine.health) ? clamp(json.engine.health, 0, 100) : 100};
    this.odometer = Number.isFinite(json.odometer) ? json.odometer : 0;
    for (const [k, p] of Object.entries(json.parts || {})) if (this.parts[k]) {
      const d = this.parts[k];
      d.locked = !!p.locked; d.broken = !!p.broken; d.glassBroken = !!p.gb; d.damage = clamp(p.dmg || 0, 0, 100);
      d.open = !!p.open && !d.broken; d.target = d.open ? 1 : 0; d.progress = d.open ? 1 : 0;
    }
    for (const [k, list] of Object.entries(json.storage || {})) {
      const s = this.storage[k];
      if (!s || !Array.isArray(list)) continue;
      // ongeldige/duplicaat-uid's overslaan; zo kan een kapotte save geen dubbele voorwerpen maken
      const seen = new Set();
      s.entries = list.filter(e => e && typeof e.id === 'string' && itemDefExists(e.id) && !seen.has(e.uid) && seen.add(e.uid))
        .map(e => ({uid: e.uid, id: e.id, qty: Math.max(1, Math.floor(e.qty || 1)), hidden: !!e.hidden, hint: e.hint || '', folded: !!e.folded, value: e.value || 0, serial: e.serial || null, frozen: !!e.frozen}));
    }
    this.searched = {...(json.searched || {})};
    this.rev++; this.dirty = false;
    return true;
  }
  /** Korte samenvatting voor HUD/API. */
  summary() {
    const total = Object.values(this.storage).reduce((a, s) => a + s.entries.reduce((n, e) => n + (e.qty || 1), 0), 0);
    const open = this.partKeys().filter(k => this.parts[k].open);
    return {owner: this.owner, locked: this.locked, alarm: this.alarm, fuel: round2(this.fuel.level), engine: this.engine.on, open, items: total, volume: Object.fromEntries(Object.entries(this.storage).map(([k]) => [k, this.usage(k)]))};
  }
}

function itemDefExists(id) { try { itemDef(id); return true; } catch { return false; } }
export {entrySize, entryWeight};
