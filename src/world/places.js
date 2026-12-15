// Openbare plekken waar stadsbewoners neerstrijken: terrassen, winkelpuien, tramhaltes,
// bankjes en straathoeken. Pure registratie (geen three/DOM) zodat de wereldbouwers en de
// NPC-planning in Node getest kunnen worden. Wereldchunks horen hun plekken op te ruimen
// wanneer ze ontladen; de NPC's die er zaten, zien `alive === false` en vertrekken.

export const STREET_PLACE_KINDS = ['terrace', 'shop', 'tram', 'bench', 'corner'];
export const TERRACE_CHAIR_RADIUS = .68;

const chunks = new Map(); // chunkKey -> places[]
let serial = 0;

export function resetPlaces() {
  chunks.clear();
  serial = 0;
}

// Registreert alle plekken van een chunk (of vast gebied zoals het Stadhuisplein) opnieuw.
// Oude plekken van dezelfde eigenaar worden als dood gemarkeerd zodat bezette stoelen vrijkomen.
export function registerPlaces(chunkKey, places) {
  for (const old of chunks.get(chunkKey) || []) {
    old.alive = false;
    old.takenBy = null;
  }
  const list = [];
  for (const p of places || []) {
    if (!p || !STREET_PLACE_KINDS.includes(p.kind) || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
    const place = {
      id: ++serial,
      kind: p.kind,
      x: p.x,
      y: Number.isFinite(p.y) ? p.y : 0,
      z: p.z,
      yaw: Number.isFinite(p.yaw) ? p.yaw : 0,
      activity: p.activity || (p.kind === 'terrace' || p.kind === 'bench' ? 'sit' : 'stand'),
      name: p.name || null,
      lines: p.lines || null,
      table: p.table ?? null,
      chunk: chunkKey,
      alive: true,
      takenBy: null,
    };
    list.push(place);
  }
  if (list.length) chunks.set(chunkKey, list);
  else chunks.delete(chunkKey);
  return list;
}

export function clearPlaces(chunkKey) {
  for (const old of chunks.get(chunkKey) || []) {
    old.alive = false;
    old.takenBy = null;
  }
  chunks.delete(chunkKey);
}

export function allPlaces() {
  const out = [];
  for (const list of chunks.values()) for (const p of list) if (p.alive) out.push(p);
  return out;
}

export function placesNear(x, z, radius, kinds = null, out = []) {
  const r2 = radius * radius;
  for (const list of chunks.values()) {
    for (const p of list) {
      if (!p.alive) continue;
      if (kinds && !kinds.includes(p.kind)) continue;
      const dx = p.x - x, dz = p.z - z;
      if (dx * dx + dz * dz <= r2) out.push(p);
    }
  }
  return out;
}

export function placeStats() {
  const kinds = {};
  let total = 0;
  for (const list of chunks.values()) {
    for (const p of list) {
      if (!p.alive) continue;
      kinds[p.kind] = (kinds[p.kind] || 0) + 1;
      total++;
    }
  }
  return {total, kinds, chunks: chunks.size};
}

// Zet een ronde terrastafel om in vier stoelen. De meubelgeometrie (terrace-set.js) plaatst
// de stoelen op 0,68 m rond het tafelblad onder hoeken a = 45° + k*90°; de gast kijkt naar
// het midden van de tafel, dus de wereldrichting is a + tafeldraaiing + 180°.
export function terraceSeats(tables) {
  const seats = [];
  let table = 0;
  for (const t of tables || []) {
    const [x, y, z, yaw = 0] = t;
    if (![x, y, z].every(Number.isFinite)) continue;
    table++;
    for (let k = 0; k < 4; k++) {
      const a = k / 4 * Math.PI * 2 + Math.PI / 4 + yaw;
      seats.push({
        kind: 'terrace',
        x: x + Math.sin(a) * TERRACE_CHAIR_RADIUS,
        y,
        z: z + Math.cos(a) * TERRACE_CHAIR_RADIUS,
        yaw: a + Math.PI,
        activity: 'sit',
        table,
      });
    }
  }
  return seats;
}

function hash(n) {
  let x = (n + 1) * 2654435761 >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 1274126177) >>> 0;
  return (x >>> 0) / 4294967296;
}

// Deterministische "buurtbewoners op de stoep": maximaal `max` plekken per grondvak, op de
// stoep langs een wegsegment, kijkend naar de straat. Zonder aparte assets of colliders.
export function cornerPlaces(RW, ch, max = 2) {
  if (!RW?.roads?.length || !RW.area || !RW.chunkSize) return [];
  const CS = RW.chunkSize;
  const x0 = RW.area.x0 + ch.cx * CS, z0 = RW.area.z0 + ch.cz * CS;
  const nodes = [];
  for (let i = 0; i < RW.roads.length; i++) {
    const n = RW.roads[i];
    if (!n || n[0] < x0 || n[0] >= x0 + CS || n[1] < z0 || n[1] >= z0 + CS || !n[4]?.length) continue;
    nodes.push([hash(i * 37 + 11), i]);
  }
  nodes.sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [, i] of nodes) {
    if (out.length >= max) break;
    const n = RW.roads[i];
    const nb = n[4][Math.floor(hash(i * 19 + 3) * n[4].length)];
    const o = RW.roads[nb];
    if (!o) continue;
    const dx = o[0] - n[0], dz = o[1] - n[1], L = Math.hypot(dx, dz);
    if (L < 8) continue;
    const ux = dx / L, uz = dz / L;
    const t = .3 + hash(i * 31 + 7) * .35;
    const bx = n[0] + ux * L * t, bz = n[1] + uz * L * t;
    const side = hash(i * 53 + 3) < .5 ? -1 : 1;
    const rx = -uz * side, rz = ux * side;
    if (typeof RW.sidewalkOffset !== 'function') continue;
    const off = RW.sidewalkOffset(bx, bz, rx, rz, 1.5, 12);
    if (off == null) continue;
    const x = bx + rx * (off + .35), z = bz + rz * (off + .35);
    if (RW.water?.(x, z) || RW.solidAt?.(x, z) || RW.interiorAt?.(x, z) || RW.structures?.at?.(x, z, 1.5)) continue;
    const s = RW.surf?.(x, z);
    if (![1, 2, 6].includes(s)) continue;
    if (out.some(p => Math.hypot(p.x - x, p.z - z) < 12)) continue;
    const y = RW.groundAt?.(x, z);
    if (!Number.isFinite(y)) continue;
    out.push({kind: 'corner', x, y, z, yaw: Math.atan2(-rx, -rz), activity: 'stand'});
  }
  return out;
}
