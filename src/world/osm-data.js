// Pure hulpfuncties voor public/world/osm.json (Overture/OpenStreetMap-data, zie tools/worldgen/osm-build.mjs).
// Geen three/DOM: getest in test/unit/osm-data.test.js.

// Ruimtelijk raster voor punten [x, z, …]
export function pointGrid(points, cell = 25) {
  const g = new Map();
  points.forEach((p, i) => {
    const k = Math.floor(p[0] / cell) + ',' + Math.floor(p[1] / cell);
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(i);
  });
  return {
    cell, points, cells: g,
    // index van het dichtstbijzijnde punt binnen r, of -1
    nearest(x, z, r) {
      let best = -1, bd = r * r;
      const gx = Math.floor(x / cell), gz = Math.floor(z / cell), span = Math.ceil(r / cell);
      for (let dx = -span; dx <= span; dx++) for (let dz = -span; dz <= span; dz++) for (const i of g.get((gx + dx) + ',' + (gz + dz)) || []) {
        const p = points[i], d = (p[0] - x) ** 2 + (p[1] - z) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      return best;
    },
  };
}

// Knopen van het NWB-wegennet (roads.json: [x, z, y, lane, [uit], naam]) met een echt verkeerslicht.
// Een knoop krijgt lichten als hij een kruispunt is (≥ 3 takken) en er binnen `radius` m een
// OSM highway=traffic_signals ligt. Per OSM-licht tellen alleen de knopen die het dichtst bij liggen
// binnen dezelfde kruising, zodat één kruispunt niet dubbel geregeld wordt.
export function signalNodes(roads, signals, radius = 22) {
  const und = roads.map(() => new Set());
  roads.forEach((n, i) => n[4].forEach(j => { und[i].add(j); und[j].add(i); }));
  const grid = pointGrid(signals, 25), out = new Set();
  roads.forEach((n, i) => {
    if (und[i].size < 3) return;
    if (grid.nearest(n[0], n[1], radius) >= 0) out.add(i);
  });
  // naburige kruispuntknopen (< 9 m, zelfde kruising) samenvoegen: houd de knoop met de meeste takken
  for (const i of [...out]) {
    if (!out.has(i)) continue;
    for (const j of und[i]) {
      if (j === i || !out.has(j)) continue;
      const a = roads[i], b = roads[j];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 9) out.delete(und[j].size > und[i].size ? i : j);
      if (!out.has(i)) break;
    }
  }
  return out;
}

// Kruissnelheid (m/s) voor een knoop uit OSM maxspeed; null als onbekend of als osm.json niet bij roads.json hoort.
export function nodeSpeedMS(osm, roadsCount, i) {
  if (!osm || !osm.nodeSpeed || osm.roadsCount !== roadsCount) return null;
  const kmh = osm.nodeSpeed[i];
  return kmh > 0 ? kmh / 3.6 : null;
}

// Haltes langs een herbemonsterd pad (p = Float32Array [x,y,z]*n, 1 m stap).
// Geeft [{i, name, lines:[…]}] gesorteerd op i; per naam niet vaker dan elke `gap` meter.
export function stopsAlongPath(path, tramStops, maxDist = 7, gap = 60) {
  const grid = pointGrid(tramStops, 20), hits = [];
  for (let i = 0; i < path.n; i += 2) {
    const k = grid.nearest(path.p[i * 3], path.p[i * 3 + 2], maxDist);
    if (k < 0) continue;
    const st = tramStops[k];
    const prev = hits[hits.length - 1];
    if (prev && prev.name === st[2] && i - prev.i < gap) {
      // dichterbij? dan dit punt nemen
      const dPrev = Math.hypot(path.p[prev.i * 3] - st[0], path.p[prev.i * 3 + 2] - st[1]);
      const dNow = Math.hypot(path.p[i * 3] - st[0], path.p[i * 3 + 2] - st[1]);
      if (dNow < dPrev) prev.i = i;
      continue;
    }
    if (hits.some(h => h.name === st[2] && Math.abs(h.i - i) < gap)) continue;
    hits.push({i, name: st[2], lines: st[3] ? st[3].split(';').filter(Boolean) : []});
  }
  return hits;
}

// Lijnnummers die langs een route voorkomen, meest genoemde eerst.
export function linesOnRoute(stops) {
  const c = new Map();
  for (const s of stops) for (const l of s.lines) c.set(l, (c.get(l) || 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'nl', {numeric: true})).map(e => e[0]);
}

// Eindbestemming in rijrichting: laatste halte op de route in die richting (of null).
export function terminus(stops, dir) {
  if (!stops.length) return null;
  return dir > 0 ? stops[stops.length - 1].name : stops[0].name;
}

// Volgt de lijn a→b over water? (sample-functie isWater(x, z) → bool)
export function waterLine(ax, az, bx, bz, isWater, step = 6) {
  const L = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.ceil(L / step));
  for (let k = 0; k <= n; k++) if (!isWater(ax + (bx - ax) * k / n, az + (bz - az) * k / n)) return false;
  return true;
}

// Richting van het dichtstbijzijnde wegsegment (NWB-graaf) bij punt (x,z), gezocht vanuit kandidaat-knopen.
// roads[i] = [x, z, y, ..., buren]; und[i] = Set van ongerichte buren. Geeft {ux, uz, d, i, j} of null.
export function nearestSegmentDir(roads, und, candidates, x, z, maxD = 12) {
  let best = null;
  for (const i of candidates) {
    const a = roads[i];
    for (const j of und[i]) {
      const b = roads[j], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz;
      if (L2 < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2));
      const d = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
      if (d < maxD && (!best || d < best.d)) { const L = Math.sqrt(L2); best = {ux: dx / L, uz: dz / L, d, i, j}; }
    }
  }
  return best;
}

// Ligt de tak i→j binnen hetzelfde (meervoudige) kruispunt? Volgt de tak via knopen met 2 takken
// en geeft true als binnen maxD m een andere kruisingsknoop (≥ 3 takken) volgt. Zo krijgen de
// verbindingsstukken tussen de NWB-knopen van één groot kruispunt (Wilhelminaplein, Vasteland) geen zebrapad.
// Met `sig` (Set van geregelde knopen) telt een geregelde knoop tot maxSig m ook als hetzelfde kruispunt.
export function internalArm(roads, und, i, j, maxD = 40, sig = null, maxSig = 55) {
  let prev = i, cur = j, d = 0;
  const lim = sig ? Math.max(maxD, maxSig) : maxD;
  for (let n = 0; n < 50; n++) {
    d += Math.hypot(roads[cur][0] - roads[prev][0], roads[cur][1] - roads[prev][1]);
    if (d > lim) return false;
    if (und[cur].size >= 3) { if (d <= maxD || sig.has(cur)) return true; return false; }
    if (und[cur].size < 2) return false;
    let next = -1;
    for (const k of und[cur]) if (k !== prev) { next = k; break; }
    if (next < 0) return false;
    prev = cur; cur = next;
  }
  return false;
}

// Ligt er een OSM-oversteekplaats op de tak vanaf (x,z) in richting (ux,uz)? (0 < langs < maxAlong, |dwars| < maxLat)
export function crossingOnArm(grid, x, z, ux, uz, maxAlong = 40, maxLat = 9) {
  const cell = grid.cell, span = Math.ceil(maxAlong / cell);
  const gx = Math.floor(x / cell), gz = Math.floor(z / cell);
  for (let dx = -span; dx <= span; dx++) for (let dz = -span; dz <= span; dz++) {
    const list = grid.cells ? grid.cells.get((gx + dx) + ',' + (gz + dz)) : null;
    if (!list) continue;
    for (const k of list) {
      const p = grid.points[k], a = (p[0] - x) * ux + (p[1] - z) * uz, o = (p[0] - x) * -uz + (p[1] - z) * ux;
      if (a > 0 && a < maxAlong && Math.abs(o) < maxLat) return true;
    }
  }
  return false;
}

// Stopstreep vóór een oversteekplaats (x,z) op segment i→j (richting ux,uz) bij kruisingsknoop c.
// Geeft {side, dir}: dir = +1/−1 = de kant (langs u) waar de stopstreep komt (van het kruispunt af),
// side = 'all' (eenrichting naar het kruispunt), 'right' / 'left' (helft t.o.v. rx = −uz, rz = ux) of null.
// Rechts rijden: rechterhand van rijrichting v is (−vz, vx) bij x = oost, z = zuid.
export function stopLineSide(roads, i, j, ux, uz, x, z, c) {
  const tx = roads[c][0] - x, tz = roads[c][1] - z;
  const toward = tx * ux + tz * uz > 0 ? 1 : -1;          // +1: kruispunt ligt in richting u
  const fwd = roads[i][4].includes(j), back = roads[j][4].includes(i);
  const dir = -toward;
  if (fwd && back) return {side: toward > 0 ? 'right' : 'left', dir};
  if ((fwd && toward > 0) || (back && toward < 0)) return {side: 'all', dir};
  return {side: null, dir};
}
