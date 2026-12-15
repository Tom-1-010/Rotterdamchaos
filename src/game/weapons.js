// Wapens: pure data en logica (geen three/DOM), zodat het in Node testbaar is.
// Vuurwapens schieten hitscan-pellets; de wereld/effecten leven in main.js.

export const WEAPONS = {
  fists: {
    id: 'fists', slot: 7, order: 0, name: 'Vuisten', category: 'Gevecht', kind: 'melee',
    icon: 'M7 13V8a1.5 1.5 0 0 1 3 0v3M10 11V6a1.5 1.5 0 0 1 3 0v5M13 11V7a1.5 1.5 0 0 1 3 0v6M16 11a1.5 1.5 0 0 1 3 1v4c0 3-2 5-5 5h-2c-2 0-4-1-5-3l-3-5a1.5 1.5 0 0 1 2-2l3 2',
    description: 'Mep uitdelen met je blote handen.'
  },
  pistol: {
    id: 'pistol', slot: 1, order: 1, name: 'Pistool', category: 'Vuurwapen', kind: 'gun',
    icon: 'M4 6h15v5h-4l-1 2H10L9 11H4ZM5 15l1-4h4l-1 4ZM18 11l1 6M8 8h7M19 15l1 4',
    description: 'Semi-automatisch pistool. Nauwkeurig op middellange afstand.',
    damage: 34, pellets: 1, magSize: 12, startReserve: 36, maxReserve: 108,
    fireRate: .27, auto: false, spread: .013, moveSpread: .012, recoil: .05,
    range: 80, reloadTime: 1.35, muzzle: .24, crime: 14, sound: 'pistol'
  },
  shotgun: {
    id: 'shotgun', slot: 3, order: 2, name: 'Pomp shotgun', category: 'Vuurwapen', kind: 'gun',
    icon: 'M2 16l14-6 5-2M5 18l11-4M9 12l3 4M2 16l3 2M18 6l3 2M6 14l4 2M11 10l1 2',
    description: 'Zes losse patronen met hagel. Dodelijk dichtbij, traag ertussen.',
    damage: 11, pellets: 8, magSize: 6, startReserve: 18, maxReserve: 54,
    fireRate: .9, auto: false, spread: .075, moveSpread: .02, recoil: .16,
    range: 26, reloadTime: 2.1, muzzle: .82, crime: 26, sound: 'shotgun'
  },
  smg: {
    id: 'smg', slot: 5, order: 3, name: 'Uzi', category: 'Vuurwapen', kind: 'gun',
    icon: 'M4 7h13v6h-6v4H7v-4H4ZM17 9h4M8 13v4M7 17h4M15 13v3M6 9h8',
    description: 'Compacte machinepistool. Snel, maar onnauwkeurig op afstand.',
    damage: 15, pellets: 1, magSize: 30, startReserve: 90, maxReserve: 270,
    fireRate: .095, auto: true, spread: .034, moveSpread: .02, recoil: .022,
    range: 55, reloadTime: 1.55, muzzle: .34, crime: 16, sound: 'smg'
  }
};

export const WEAPON_ORDER = ['fists', 'pistol', 'shotgun', 'smg'];
const intIn = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, Math.floor(+v))) : d);

export class WeaponState {
  constructor(saved) {
    this.cooldown = 0;
    this.reloading = false;
    this.reloadT = 0;
    this.resetDefault();
    if (saved) this.restore(saved);
  }
  resetDefault() {
    this.equipped = 'fists';
    this.cooldown = 0;
    this.reloading = false;
    this.reloadT = 0;
    this.weapons = {};
    for (const id of WEAPON_ORDER) {
      const d = WEAPONS[id];
      this.weapons[id] = d.kind === 'gun' ? { owned: false, mag: 0, reserve: 0 } : { owned: true };
    }
    this.weapons.pistol = { owned: true, mag: WEAPONS.pistol.magSize, reserve: WEAPONS.pistol.startReserve };
    return this;
  }
  def(id = this.equipped) { return WEAPONS[id]; }
  owns(id) { return !!this.weapons[id]?.owned; }
  get(id = this.equipped) { return this.weapons[id]; }
  totalAmmo(id) {
    const w = this.weapons[id];
    return w && WEAPONS[id]?.kind === 'gun' ? w.mag + w.reserve : 0;
  }
  equip(id) {
    if (!this.owns(id)) return false;
    this.equipped = id;
    this.reloading = false;
    this.reloadT = 0;
    return true;
  }
  cycle(dir = 1) {
    const owned = WEAPON_ORDER.filter(id => this.owns(id));
    if (!owned.length) return this.equipped;
    const i = owned.indexOf(this.equipped);
    const next = owned[(i + (dir < 0 ? -1 : 1) + owned.length) % owned.length];
    this.equip(next);
    return next;
  }
  /** Trekt de trekker over. Geeft null bij cooldown/melee, {empty:true} bij leeg magazijn. */
  fire() {
    const d = this.def();
    if (d.kind !== 'gun') return null;
    if (this.reloading || this.cooldown > 0) return null;
    const w = this.weapons[d.id];
    if (w.mag <= 0) { this.cooldown = .25; return { id: d.id, def: d, empty: true, mag: 0 }; }
    w.mag--;
    this.cooldown = d.fireRate;
    return { id: d.id, def: d, mag: w.mag };
  }
  startReload() {
    const d = this.def();
    if (d.kind !== 'gun' || this.reloading) return false;
    const w = this.weapons[d.id];
    if (w.mag >= d.magSize || w.reserve <= 0) return false;
    this.reloading = true;
    this.reloadT = d.reloadTime;
    return true;
  }
  /** Werkt cooldown en herladen bij; geeft de id terug als er zojuist herladen is. */
  step(dt) {
    let reloaded = null;
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.reloading) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        const d = this.def(), w = this.weapons[d.id];
        const take = Math.min(d.magSize - w.mag, w.reserve);
        w.mag += take; w.reserve -= take;
        this.reloading = false; this.reloadT = 0;
        reloaded = d.id;
      }
    }
    return reloaded;
  }
  /** Nieuwe wapenpickup: eerst unlocken (met vol magazijn), daarna extra patronen. */
  addWeapon(id) {
    const d = WEAPONS[id];
    if (!d || d.kind !== 'gun') return { id, added: false, ammo: 0, equipped: false };
    const w = this.weapons[id];
    if (!w.owned) {
      w.owned = true; w.mag = d.magSize; w.reserve = 0;
      this.equip(id);
      return { id, added: true, ammo: d.magSize, equipped: true };
    }
    const add = Math.min(d.startReserve, d.maxReserve - w.reserve);
    w.reserve += add;
    return { id, added: false, ammo: add, equipped: this.equipped === id };
  }
  /** Patroondoos: vult het gekozen/uitgeruste vuurwapen (of het pistool) bij. */
  addAmmo(amount = 24, id = null) {
    const n = Math.max(0, Math.floor(+amount || 0));
    if (!n) return { id: null, added: 0, reserve: 0 };
    let target = id && WEAPONS[id]?.kind === 'gun' && this.owns(id) ? id : null;
    if (!target) target = this.def().kind === 'gun' && this.owns(this.equipped) ? this.equipped : null;
    if (!target) target = WEAPON_ORDER.find(k => WEAPONS[k].kind === 'gun' && this.owns(k)) || null;
    if (!target) return { id: null, added: 0, reserve: 0 };
    const d = WEAPONS[target], w = this.weapons[target];
    const add = Math.max(0, Math.min(n, d.maxReserve - w.reserve));
    w.reserve += add;
    return { id: target, added: add, reserve: w.reserve };
  }
  snapshot() {
    const weapons = {};
    for (const id of WEAPON_ORDER) {
      const d = WEAPONS[id], w = this.weapons[id];
      if (d.kind === 'gun' && w.owned) weapons[id] = { owned: true, mag: w.mag, reserve: w.reserve };
    }
    return { equipped: this.equipped, weapons };
  }
  restore(saved) {
    this.resetDefault();
    if (!saved || typeof saved !== 'object' || !saved.weapons || typeof saved.weapons !== 'object') return this;
    const src = saved.weapons;
    let any = false;
    for (const id of WEAPON_ORDER) {
      const d = WEAPONS[id];
      if (d.kind !== 'gun') continue;
      const s = src[id];
      if (s && typeof s === 'object') {
        any = true;
        const owned = !!s.owned;
        this.weapons[id] = owned
          ? { owned: true, mag: intIn(s.mag, 0, d.magSize, 0), reserve: intIn(s.reserve, 0, d.maxReserve, 0) }
          : { owned: false, mag: 0, reserve: 0 };
      } else {
        this.weapons[id] = { owned: false, mag: 0, reserve: 0 };
      }
    }
    if (!any) return this.resetDefault();
    if (typeof saved.equipped === 'string' && this.owns(saved.equipped)) this.equipped = saved.equipped;
    else this.equipped = WEAPON_ORDER.find(id => this.owns(id)) || 'fists';
    return this;
  }
  summary() {
    const weapons = {};
    for (const id of WEAPON_ORDER) {
      const d = WEAPONS[id], w = this.weapons[id];
      weapons[id] = d.kind === 'gun'
        ? { owned: w.owned, mag: w.owned ? w.mag : 0, reserve: w.owned ? w.reserve : 0, magSize: d.magSize }
        : { owned: true };
    }
    return {
      equipped: this.equipped, reloading: this.reloading, reloadT: +Math.max(0, this.reloadT).toFixed(3),
      cooldown: +Math.max(0, this.cooldown).toFixed(3), weapons
    };
  }
}

/** Cirkelvormige verstrooiing rond `dir`: één richting per pellet, deterministisch met een rng. */
export function spreadDirections(def, dir, rng = Math.random, spread = def.spread ?? 0) {
  const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
  const fx = dir.x / len, fy = dir.y / len, fz = dir.z / len;
  // orthonormale basis loodrecht op de schietrichting
  let rx, ry, rz;
  if (Math.abs(fy) > .95) { rx = 1; ry = 0; rz = 0; }
  else { rx = fz; ry = 0; rz = -fx; } // cross(fwd, up) = (fz, 0, -fx) voor up=(0,1,0)? cross((fx,fy,fz),(0,1,0)) = (-fz,0,fx); symmetric anyway
  const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
  // up2 = right x fwd
  const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
  const n = Math.max(1, def.pellets || 1);
  const out = [];
  for (let i = 0; i < n; i++) {
    if (spread <= 0 || n === 1 && spread <= 0) { out.push({ x: fx, y: fy, z: fz }); continue; }
    const radius = Math.sqrt(rng()) * Math.tan(spread);
    const theta = rng() * Math.PI * 2;
    const ox = Math.cos(theta) * radius, oy = Math.sin(theta) * radius;
    let vx = fx + rx * ox + ux * oy, vy = fy + ry * ox + uy * oy, vz = fz + rz * ox + uz * oy;
    const vl = Math.hypot(vx, vy, vz) || 1;
    out.push({ x: vx / vl, y: vy / vl, z: vz / vl });
  }
  return out;
}

/** Afstand t van oorsprong tot het eerste snijpunt met een bol, of Infinity. */
export function raySphereHit(origin, dir, center, radius) {
  const ox = origin.x - center.x, oy = origin.y - center.y, oz = origin.z - center.z;
  const b = ox * dir.x + oy * dir.y + oz * dir.z;
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return Infinity;
  const s = Math.sqrt(disc);
  const t = -b - s;
  if (t >= 0) return t;
  const t2 = -b + s;
  return t2 >= 0 ? 0 : Infinity;
}

/** Schade-afname over afstand: vol tot de helft van het bereik, daarna lineair naar 55%. */
export function rangeFalloff(distance, range) {
  if (distance <= range * .5) return 1;
  if (distance >= range) return .55;
  return 1 - .45 * ((distance - range * .5) / (range * .5));
}

export function createWeaponState(saved) { return new WeaponState(saved); }
