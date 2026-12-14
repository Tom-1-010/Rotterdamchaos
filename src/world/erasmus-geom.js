// Erasmusbrug — pure geometrie (geen three/DOM; getest in test/unit/erasmus-geom.test.js).
//
// De as van de brug komt uit de twee rijrichtingen van het NWB ('Erasmusbrug' in roads.json):
// het midden tussen beide rijbaanassen, van het Vasteland (noord, inclusief de boog van de
// aanbrug) tot het Wilhelminaplein (zuid). Het hoogteprofiel komt uit het brugdekraster
// (3D Rotterdam) met uitschieterfilter en glad gestreken, zodat de NAP-hoogte van het rijdek
// een vloeiende lijn is zonder de gaten/sprongen van het fotomodel.
//
// Dwarsprofiel (33,8 m tussen de leuningen) is opgemeten op de PDOK-luchtfoto (8 px/m):
// trambaan in het midden, per richting twee rijstroken, verhoogde strook met de
// tuiverankering en lichtmasten, rood fietspad, voetpad, leuning.

// halve dwarsdoorsnede vanaf de as (m): [van, tot, soort, hoogte boven rijdek]
export const PROFILE = [
  [0, 3.3, 'tram', .03],
  [3.3, 3.6, 'curb', .14],
  [3.6, 9.6, 'road', 0],
  [9.6, 10.9, 'anchor', .2],
  [10.9, 13.1, 'bike', .06],
  [13.1, 16.2, 'walk', .16],
  [16.2, 16.9, 'edge', .28],
];
export const HALF_WIDTH = 16.9;
export const LANE_LINES = [6.6];            // deellijn tussen de twee rijstroken (per richting)
export const TRACK_CENTERS = [-1.75, 1.75]; // twee tramsporen (3,5 m h.o.h., gemeten aan de BGT-railassen)
export const GAUGE = 1.435;

// Lineaire weglijn → lijst [x,z] knopen per richting (roads.json: [x,z,y,lane,[uit],naam]).
export function nwbChains(nodes, name = 'Erasmusbrug') {
  const ids = [];
  for (let i = 0; i < nodes.length; i++) if (nodes[i][5] === name) ids.push(i);
  const set = new Set(ids), indeg = new Map(ids.map(i => [i, 0]));
  for (const i of ids) for (const j of nodes[i][4]) if (set.has(j)) indeg.set(j, indeg.get(j) + 1);
  const chains = [];
  for (const i of ids) {
    if (indeg.get(i) !== 0) continue;
    const c = [i], seen = new Set(c);
    let cur = i;
    for (;;) {
      const nx = nodes[cur][4].find(j => set.has(j) && !seen.has(j));
      if (nx === undefined) break;
      c.push(nx); seen.add(nx); cur = nx;
    }
    if (c.length > 3) chains.push(c.map(k => [nodes[k][0], nodes[k][1]]));
  }
  return chains.sort((a, b) => polyLength(b) - polyLength(a));
}

export function polyLength(p) {
  let L = 0;
  for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return L;
}

// Gelijkmatig herbemonsteren (stap in m).
export function resample(p, step) {
  const out = [p[0].slice()];
  let carry = 0;
  for (let i = 1; i < p.length; i++) {
    const [ax, az] = p[i - 1], [bx, bz] = p[i];
    const L = Math.hypot(bx - ax, bz - az);
    let d = step - carry;
    while (d <= L) { out.push([ax + (bx - ax) * d / L, az + (bz - az) * d / L]); d += step; }
    carry = L - (d - step);
  }
  const last = p[p.length - 1], q = out[out.length - 1];
  if (Math.hypot(last[0] - q[0], last[1] - q[1]) > step * .3) out.push(last.slice());
  return out;
}

// Dichtstbijzijnde punt op een polylijn.
export function closestOnPoly(p, x, z) {
  let best = null;
  for (let i = 1; i < p.length; i++) {
    const [ax, az] = p[i - 1], [bx, bz] = p[i];
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    const qx = ax + dx * t, qz = az + dz * t, d = Math.hypot(x - qx, z - qz);
    if (!best || d < best.d) best = {x: qx, z: qz, d, i, t};
  }
  return best;
}

// Hartlijn: midden tussen de twee rijrichtingen, noord → zuid, herbemonsterd per `step` m.
export function centerline(nodes, {name = 'Erasmusbrug', step = 2, smooth = 3} = {}) {
  const ch = nwbChains(nodes, name);
  if (ch.length < 2) return null;
  let [a, b] = ch;
  // a loopt noord → zuid (z neemt toe)
  if (a[0][1] > a[a.length - 1][1]) a = a.slice().reverse();
  const A = resample(a, step);
  const mid = A.map(([x, z]) => { const q = closestOnPoly(b, x, z); return [(x + q.x) / 2, (z + q.z) / 2, q.d]; });
  // alleen waar beide richtingen naast elkaar liggen (eindknopen van de takken niet meenemen)
  const ok = mid.filter(m => m[2] < 24);
  let pts = resample(ok.map(m => [m[0], m[1]]), step);
  for (let pass = 0; pass < smooth; pass++) pts = pts.map((p, i) => (i === 0 || i === pts.length - 1) ? p : [(pts[i - 1][0] + 2 * p[0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * p[1] + pts[i + 1][1]) / 4]);
  return withFrames(resample(pts, step));
}

// stations met s (m vanaf noord), richting (dx,dz) en rechtsnormaal (rx,rz) — rechts = west/zuidwest-zijde
export function withFrames(pts) {
  const st = [];
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1];
    const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    st.push({s, x: pts[i][0], z: pts[i][1], dx, dz, rx: -dz, rz: dx});
  }
  return st;
}

// Hoogteprofiel: per station de mediaan van het dekraster over de rijbaanbreedte; uitschieters
// t.o.v. de lopende mediaan (venster `win` stations) weg, gaten lineair overbrugd, dan glad.
// sample(x,z) → dekhoogte of NaN; ground(x,z) → maaiveld.
export function heightProfile(st, sample, ground, {win = 9, tol = .7, passes = 6, minAbove = .6} = {}) {
  const raw = st.map(p => {
    const hs = [];
    for (let o = -12; o <= 12; o += 2) {
      const x = p.x + p.rx * o, z = p.z + p.rz * o, d = sample(x, z);
      if (d > ground(x, z) + minAbove) hs.push(d);
    }
    if (hs.length < 4) return NaN;
    hs.sort((a, b) => a - b);
    return hs[hs.length >> 1];
  });
  const h = raw.slice();
  const half = win >> 1;
  for (let i = 0; i < h.length; i++) {
    if (isNaN(raw[i])) continue;
    const nb = [];
    for (let k = Math.max(0, i - half); k <= Math.min(h.length - 1, i + half); k++) if (!isNaN(raw[k])) nb.push(raw[k]);
    nb.sort((a, b) => a - b);
    if (Math.abs(raw[i] - nb[nb.length >> 1]) > tol) h[i] = NaN;
  }
  // brugdeel = langste aaneengesloten reeks met (vrijwel) geldige waarden; kleine gaten mogen
  let first = -1, last = -1, bestLen = 0, runStart = -1, gap = 0;
  for (let i = 0; i <= h.length; i++) {
    const ok = i < h.length && !isNaN(h[i]);
    if (ok) { if (runStart < 0) runStart = i; gap = 0; }
    else if (runStart >= 0) {
      gap++;
      if (gap > 20 || i === h.length) {
        const end = i - gap;
        if (end - runStart > bestLen) { bestLen = end - runStart; first = runStart; last = end; }
        runStart = -1; gap = 0;
      }
    }
  }
  if (first < 0) return null;
  // gaten vullen (lineair)
  let prev = first;
  for (let i = first + 1; i <= last; i++) {
    if (isNaN(h[i])) continue;
    for (let k = prev + 1; k < i; k++) h[k] = h[prev] + (h[i] - h[prev]) * (k - prev) / (i - prev);
    prev = i;
  }
  for (let pass = 0; pass < passes; pass++) {
    const c = h.slice();
    for (let i = first + 1; i < last; i++) h[i] = (c[i - 1] + 2 * c[i] + c[i + 1]) / 4;
  }
  for (let i = 0; i < h.length; i++) if (i < first || i > last) h[i] = NaN;
  return {h, first, last};
}

// Positie op de hartlijn: dichtstbijzijnde station → {i, s, o (dwarsafstand, + = rechts), h}
export function locate(st, x, z, hint = -1) {
  let lo = 0, hi = st.length - 1;
  if (hint < 0 && st.length > 32) {
    // grof (elke 8e) en daarna fijn zoeken
    let ci = 0, cd = Infinity;
    for (let i = 0; i < st.length; i += 8) { const d = (x - st[i].x) ** 2 + (z - st[i].z) ** 2; if (d < cd) { cd = d; ci = i; } }
    hint = ci; lo = Math.max(0, ci - 9); hi = Math.min(st.length - 1, ci + 9);
  } else if (hint >= 0) { lo = Math.max(0, hint - 6); hi = Math.min(st.length - 1, hint + 6); }
  let bi = -1, bd = Infinity;
  for (let i = lo; i <= hi; i++) { const d = (x - st[i].x) ** 2 + (z - st[i].z) ** 2; if (d < bd) { bd = d; bi = i; } }
  const p = st[bi];
  const ds = (x - p.x) * p.dx + (z - p.z) * p.dz, o = (x - p.x) * p.rx + (z - p.z) * p.rz;
  return {i: bi, s: p.s + ds, o, along: ds};
}

// Interpoleer een veld (bv. hoogte) op booglengte s.
export function atS(st, arr, s) {
  if (s <= st[0].s) return arr[0];
  const n = st.length - 1;
  if (s >= st[n].s) return arr[n];
  let lo = 0, hi = n;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (st[m].s <= s) lo = m; else hi = m; }
  const t = (s - st[lo].s) / (st[hi].s - st[lo].s);
  return arr[lo] + (arr[hi] - arr[lo]) * t;
}
