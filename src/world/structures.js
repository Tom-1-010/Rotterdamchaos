// Meerlaagse, begaanbare gebouwen (puur: geen three/DOM, testbaar in Node).
//
// Een structuur is een gebouw dat de game zelf nabouwt in plaats van het fotogrammetriemodel:
//  - footprint: buitencontour (lokale meters, x oost, z zuid); binnen deze contour wordt het fotomodel
//    tot `cullTop` weggesneden en gelden de pandcontour-botsingen niet meer (de structuur heeft eigen wanden);
//  - slabs: vloeren {poly, y, holes?: [poly]} — horizontale loopvlakken op hoogte y (gaten = trapgaten);
//  - ramps: hellingen/trappen {a:[x,z], b:[x,z], w, y0, y1} — strook met breedte w van a (hoogte y0) naar b (y1);
//  - walls: [ax, az, bx, bz, y0, y1] — wandsegment dat alleen botst voor voeten tussen y0 en y1;
//  - zones: {name, poly, y0, y1} — benoemde ruimtes (toasts / spelstatus).
// Hoogtekeuze: het hoogste loopvlak dat niet meer dan STEP boven de huidige hoogte ligt (zoals brugdekken).
export const STEP = 0.9;
const CELL = 6;

export function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
export function distToPolyEdge(x, z, poly) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ax = poly[j][0], az = poly[j][1], dx = poly[i][0] - ax, dz = poly[i][1] - az, L = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L));
    best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return best;
}
export function polyArea(poly) {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  return s / 2;
}
// Delen van segment a→b die binnen de polygoon liggen (voor wanden die tot de gevel lopen).
export function clipSegment(a, b, poly) {
  const ts = [0, 1], dx = b[0] - a[0], dz = b[1] - a[1];
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const cx = poly[j][0], cz = poly[j][1], ex = poly[i][0] - cx, ez = poly[i][1] - cz;
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((cx - a[0]) * ez - (cz - a[1]) * ex) / den, u = ((cx - a[0]) * dz - (cz - a[1]) * dx) / den;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
  }
  ts.sort((p, q) => p - q);
  const out = [];
  for (let k = 0; k < ts.length - 1; k++) {
    const t0 = ts[k], t1 = ts[k + 1];
    if (t1 - t0 < 1e-6) continue;
    const tm = (t0 + t1) / 2;
    if (pointInPoly(a[0] + dx * tm, a[1] + dz * tm, poly)) out.push([[a[0] + dx * t0, a[1] + dz * t0], [a[0] + dx * t1, a[1] + dz * t1]]);
  }
  // aaneengesloten stukken samenvoegen
  const merged = [];
  for (const s of out) {
    const last = merged[merged.length - 1];
    if (last && Math.hypot(last[1][0] - s[0][0], last[1][1] - s[0][1]) < 1e-6) last[1] = s[1]; else merged.push(s);
  }
  return merged;
}
// Rechthoek als polygoon: midden (cx,cz), richting (ux,uz) (eenheidsvector), halve lengte hl, halve breedte hw.
export function rectPoly(cx, cz, ux, uz, hl, hw) {
  const vx = -uz, vz = ux;
  return [[cx - ux * hl - vx * hw, cz - uz * hl - vz * hw], [cx + ux * hl - vx * hw, cz + uz * hl - vz * hw],
    [cx + ux * hl + vx * hw, cz + uz * hl + vz * hw], [cx - ux * hl + vx * hw, cz - uz * hl + vz * hw]];
}
function bboxOf(poly) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return [x0, z0, x1, z1];
}
const inBox = (b, x, z, pad = 0) => x >= b[0] - pad && x <= b[2] + pad && z >= b[1] - pad && z <= b[3] + pad;

// hoogte op een helling (NaN buiten de strook)
export function rampHeight(r, x, z) {
  const dx = r.b[0] - r.a[0], dz = r.b[1] - r.a[1], L2 = dx * dx + dz * dz;
  const t = ((x - r.a[0]) * dx + (z - r.a[1]) * dz) / L2;
  if (t < -0.04 || t > 1.04) return NaN;
  const L = Math.sqrt(L2), off = ((x - r.a[0]) * -dz + (z - r.a[1]) * dx) / L;
  if (Math.abs(off) > r.w / 2) return NaN;
  return r.y0 + (r.y1 - r.y0) * Math.max(0, Math.min(1, t));
}

export class Structures {
  constructor() { this.list = []; }
  add(def) {
    const S = {name: def.name, footprint: def.footprint, cullTop: def.cullTop ?? Infinity, cullPad: def.cullPad ?? 0.6,
      slabs: [], ramps: [], walls: [], zones: [], grid: new Map(), info: def.info || {}, cullExtra: def.cullExtra || null};
    S.box = bboxOf(def.footprint);
    this.list.push(S);
    for (const s of def.slabs || []) this.addSlab(S, s);
    for (const r of def.ramps || []) this.addRamp(S, r);
    for (const w of def.walls || []) this.addWall(S, w);
    for (const z of def.zones || []) this.addZone(S, z);
    return S;
  }
  addSlab(S, s) { S.slabs.push({...s, box: bboxOf(s.poly)}); }
  addRamp(S, r) { S.ramps.push({...r, box: bboxOf([r.a, r.b]).map((v, i) => v + (i < 2 ? -r.w : r.w))}); }
  addZone(S, z) { S.zones.push({...z, box: bboxOf(z.poly)}); }
  addWall(S, w) {
    const k = S.walls.length; S.walls.push(w);
    const i0 = Math.floor(Math.min(w[0], w[2]) / CELL), i1 = Math.floor(Math.max(w[0], w[2]) / CELL);
    const j0 = Math.floor(Math.min(w[1], w[3]) / CELL), j1 = Math.floor(Math.max(w[1], w[3]) / CELL);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const key = i * 100003 + j;
      if (!S.grid.has(key)) S.grid.set(key, []);
      S.grid.get(key).push(k);
    }
  }
  // structuur waarvan de footprint (x,z) bevat (pad > 0 = ruimer)
  at(x, z, pad = 0) {
    for (const S of this.list) {
      if (!inBox(S.box, x, z, Math.max(0, pad))) continue;
      if (pointInPoly(x, z, S.footprint) ? (pad >= 0 || distToPolyEdge(x, z, S.footprint) > -pad) : (pad > 0 && distToPolyEdge(x, z, S.footprint) < pad)) return S;
    }
    return null;
  }
  // ligt dit punt van het fotomodel binnen een nagebouwd pand? (footprint + cullPad, onder cullTop)
  culls(x, y, z) {
    for (const S of this.list) {
      if (y >= S.cullTop || !inBox(S.box, x, z, S.cullPad)) continue;
      if (pointInPoly(x, z, S.footprint) || distToPolyEdge(x, z, S.footprint) < S.cullPad) return true;
      if (S.cullExtra && S.cullExtra.some(p => pointInPoly(x, z, p))) return true;
    }
    return false;
  }
  // alle loopvlakhoogtes op (x,z)
  surfaces(x, z, out = []) {
    for (const S of this.list) {
      if (!inBox(S.box, x, z, 1)) continue;
      for (const s of S.slabs) {
        if (!inBox(s.box, x, z) || !pointInPoly(x, z, s.poly)) continue;
        if (s.holes && s.holes.some(h => pointInPoly(x, z, h))) continue;
        out.push(s.y);
      }
      for (const r of S.ramps) {
        if (!inBox(r.box, x, z)) continue;
        const h = rampHeight(r, x, z);
        if (!isNaN(h)) out.push(h);
      }
    }
    return out;
  }
  // beste loopvlak voor iemand op hoogte y (NaN = geen structuurvlak; y undefined = laagste vlak)
  surface(x, z, y) {
    const list = this.surfaces(x, z);
    if (!list.length) return NaN;
    if (y === undefined) return Math.min(...list);
    let best = NaN;
    for (const h of list) if (h <= y + STEP && !(best >= h)) best = h;
    return best;
  }
  // duwt een cirkel uit de wanden waarvan het y-bereik de voeten (pos.y) bevat
  collide(pos, r) {
    let hit = false;
    const y = pos.y;
    for (const S of this.list) {
      if (!inBox(S.box, pos.x, pos.z, r + 3)) continue;
      const i0 = Math.floor((pos.x - r) / CELL), i1 = Math.floor((pos.x + r) / CELL), j0 = Math.floor((pos.z - r) / CELL), j1 = Math.floor((pos.z + r) / CELL);
      const seen = new Set();
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const list = S.grid.get(i * 100003 + j);
        if (!list) continue;
        for (const k of list) {
          if (seen.has(k)) continue; seen.add(k);
          const w = S.walls[k];
          if (y !== undefined && (y < w[4] - 0.35 || y >= w[5] - 0.2)) continue;
          if (pushFromSeg(pos, r, w[0], w[1], w[2], w[3])) hit = true;
        }
      }
    }
    return hit;
  }
  // benoemde ruimte op (x,y,z)
  zoneAt(x, y, z) {
    for (const S of this.list) {
      if (!inBox(S.box, x, z, 1)) continue;
      for (const zn of S.zones) if (y >= zn.y0 - 0.5 && y < zn.y1 && inBox(zn.box, x, z) && pointInPoly(x, z, zn.poly)) return {structure: S, zone: zn};
    }
    return null;
  }
  // afstand langs een straal tot de eerste wand of vloer/plafond van een structuur (camera)
  rayClip(o, d, maxDist, pad = 0.3) {
    let best = maxDist;
    const ex = o.x + d.x * maxDist, ez = o.z + d.z * maxDist;
    for (const S of this.list) {
      if (!inBox(S.box, o.x, o.z, maxDist) && !inBox(S.box, ex, ez, 1)) continue;
      // wanden
      const x0 = Math.min(o.x, ex), x1 = Math.max(o.x, ex), z0 = Math.min(o.z, ez), z1 = Math.max(o.z, ez), seen = new Set();
      for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) {
        const list = S.grid.get(i * 100003 + j);
        if (!list) continue;
        for (const k of list) {
          if (seen.has(k)) continue; seen.add(k);
          const w = S.walls[k], t = raySeg(o, d, w);
          if (t === null || t >= best) continue;
          const yy = o.y + d.y * t;
          if (yy >= w[4] - 0.1 && yy <= w[5] + 0.1) best = t;
        }
      }
      // vloeren en plafonds (horizontale vlakken)
      if (Math.abs(d.y) > 1e-4) for (const s of S.slabs) {
        const t = (s.y - o.y) / d.y;
        if (t <= 0.05 || t >= best) continue;
        const x = o.x + d.x * t, z = o.z + d.z * t;
        if (!inBox(s.box, x, z) || !pointInPoly(x, z, s.poly) || (s.holes && s.holes.some(h => pointInPoly(x, z, h)))) continue;
        best = t;
      }
    }
    return best < maxDist ? Math.max(0.3, best - pad) : maxDist;
  }
}
function raySeg(o, d, w) {
  const dx = d.x, dz = d.z, ex = w[2] - w[0], ez = w[3] - w[1];
  const den = dx * ez - dz * ex;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((w[0] - o.x) * ez - (w[1] - o.z) * ex) / den, u = ((w[0] - o.x) * dz - (w[1] - o.z) * dx) / den;
  return t > 0 && u >= 0 && u <= 1 ? t : null;
}
export function pushFromSeg(pos, r, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
  let t = L > 0 ? ((pos.x - ax) * dx + (pos.z - az) * dz) / L : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = ax + dx * t, cz = az + dz * t, ex = pos.x - cx, ez = pos.z - cz, d2 = ex * ex + ez * ez;
  if (d2 >= r * r) return false;
  const d = Math.sqrt(d2);
  if (d > 1e-5) { pos.x += ex / d * (r - d); pos.z += ez / d * (r - d); }
  else { const l = Math.sqrt(L) || 1; pos.x += -dz / l * r; pos.z += dx / l * r; }
  return true;
}

// Trappenhuis met bordes (heen-en-weer): geeft ramps, sparingen en wanden voor één verdiepingssprong.
// c = [x,z] midden van de kern, u = richting van de eerste trap (eenheidsvector), len = lengte van de kern,
// y0 → y1. De kern is 2,6 m breed; de ingang ligt aan de −u-kant.
export function stairCore(c, u, len, y0, y1, w = 1.2) {
  const v = [-u[1], u[0]], half = len / 2, mid = (y0 + y1) / 2, land = 1.3;
  const P = (a, b) => [c[0] + u[0] * a + v[0] * b, c[1] + u[1] * a + v[1] * b];
  const run0 = -half + 0.2, run1 = half - land;
  return {
    ramps: [
      {a: P(run0, -0.65), b: P(run1, -0.65), w, y0, y1: mid},
      {a: P(run1, 0.65), b: P(run0, 0.65), w, y0: mid, y1},
    ],
    landing: {poly: [P(run1 - 0.05, -1.3), P(half, -1.3), P(half, 1.3), P(run1 - 0.05, 1.3)], y: mid},
    hole: [P(run0 + 0.04, -1.3), P(half, -1.3), P(half, 1.3), P(run0 + 0.04, 1.3)],
    rail: [...P(run0 + 0.6, 0), ...P(run1, 0)],
    outline: {P, half, run0, run1, mid, w},
  };
}
