// Trams over de echte tramsporen (BGT 'spoor', in props.json als hartlijnen per spoor).
// Losse BGT-stukken worden aan elkaar geknoopt tot doorgaande routes; daarover rijden
// gelede lagevloertrams van drie bakken (±30 m) die stoppen bij abri's naast het spoor.
// Het model is procedureel (loft-doorsnede met neus, ramen- en deurenatlas, draaistellen,
// pantograaf); de huisstijl is fictief. Haltes, haltenamen en (waar OSM ze kent) lijnnummers zijn echt:
// OpenStreetMap-stop_positions via Overture (public/world/osm.json).
import * as THREE from 'three';
import {stopsAlongPath, linesOnRoute, terminus} from './osm-data.js';
import {registerPlaces} from './places.js';

const TRAM_W = 2.4, FLOOR = .32, ROOF = 3.32;
const SECTIONS = [{len: 10.6, nose: 1}, {len: 8.6, nose: 0}, {len: 10.6, nose: -1}]; // nose: 1 voor, -1 achter
const GAP = .62;
const LINES = [['23', 'Beverwaard'], ['25', 'Carnisselande'], ['20', 'Lombardijen'], ['21', 'De Esch'], ['24', 'Holy'], ['7', 'Woudestein'], ['8', 'Spangen'], ['2', 'Charlois']];

/* ---------------- routes uit de BGT-sporen ---------------- */
function buildRoutes(rails) {
  const lines = rails.filter(l => l.length >= 2).map(l => l.map(([x, z]) => ({x, z})));
  const ends = [];
  lines.forEach((l, i) => {
    const n = l.length;
    const a = l[0], a2 = l[1], b = l[n - 1], b2 = l[n - 2];
    const da = Math.hypot(a.x - a2.x, a.z - a2.z) || 1, db = Math.hypot(b.x - b2.x, b.z - b2.z) || 1;
    ends.push({i, end: 0, x: a.x, z: a.z, dx: (a.x - a2.x) / da, dz: (a.z - a2.z) / da});
    ends.push({i, end: 1, x: b.x, z: b.z, dx: (b.x - b2.x) / db, dz: (b.z - b2.z) / db});
  });
  // ruimtelijk raster voor eindpunten
  const G = new Map(), C = 4, key = (x, z) => Math.floor(x / C) + ',' + Math.floor(z / C);
  ends.forEach((e, k) => { const kk = key(e.x, e.z); if (!G.has(kk)) G.set(kk, []); G.get(kk).push(k); });
  const best = ends.map((e, k) => {
    let bk = -1, bs = Infinity;
    const gx = Math.floor(e.x / C), gz = Math.floor(e.z / C);
    for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) for (const k2 of G.get((gx + ox) + ',' + (gz + oz)) || []) {
      const f = ends[k2];
      if (f.i === e.i) continue;
      const d = Math.hypot(f.x - e.x, f.z - e.z);
      if (d > 2.2) continue;
      const dot = e.dx * f.dx + e.dz * f.dz; // uitwaartse richtingen moeten tegengesteld zijn
      if (dot > -.82) continue;
      const s = d + (1 + dot) * 6;
      if (s < bs) { bs = s; bk = k2; }
    }
    return bk;
  });
  const link = ends.map((e, k) => (best[k] >= 0 && best[best[k]] === k) ? best[k] : -1);
  const used = new Uint8Array(lines.length), routes = [];
  const walk = (startEnd) => {
    // begin bij een los eind en volg de koppelingen
    const pts = [];
    let k = startEnd;
    while (k >= 0) {
      const e = ends[k];
      if (used[e.i]) break;
      used[e.i] = 1;
      const l = e.end === 0 ? lines[e.i] : lines[e.i].slice().reverse();
      for (const p of l) { const q = pts[pts.length - 1]; if (!q || Math.hypot(q.x - p.x, q.z - p.z) > .3) pts.push(p); }
      const other = e.end === 0 ? k + 1 : k - 1; // het andere eind van dezelfde lijn
      k = link[other];
    }
    return pts;
  };
  ends.forEach((e, k) => { if (link[k] < 0 && !used[e.i]) routes.push(walk(k)); });
  ends.forEach((e, k) => { if (!used[e.i]) routes.push(walk(k)); });
  return routes.filter(r => polyLen(r) > 260);
}
function polyLen(p) { let s = 0; for (let i = 1; i < p.length; i++) s += Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z); return s; }

// herbemonsteren op 1 m met hoogte (continu, zodat een spoor onder een viaduct niet 'opspringt')
function resample(RW, pts) {
  const out = [];
  let acc = 0, yPrev = RW.groundAt(pts[0].x, pts[0].z);
  const push = (x, z) => {
    const y = RW.height(x, z, yPrev + .6);
    yPrev = y;
    out.push(x, y, z);
  };
  push(pts[0].x, pts[0].z);
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.z - a.z);
    let t = 1 - carry;
    while (t <= L) { push(a.x + (b.x - a.x) * t / L, a.z + (b.z - a.z) * t / L); t += 1; }
    carry = L - (t - 1);
    acc += L;
  }
  // hoogte licht gladstrijken (rasterstappen van 2 m)
  const n = out.length / 3, y = new Float32Array(n);
  for (let i = 0; i < n; i++) y[i] = out[i * 3 + 1];
  for (let pass = 0; pass < 3; pass++) for (let i = 1; i < n - 1; i++) y[i] = (y[i - 1] + y[i] * 2 + y[i + 1]) / 4;
  for (let i = 0; i < n; i++) out[i * 3 + 1] = y[i];
  return {p: new Float32Array(out), n};
}
function sampleAt(path, s, out) {
  const n = path.n, f = Math.max(0, Math.min(n - 1.001, s)), i = Math.floor(f), t = f - i, p = path.p;
  out.x = p[i * 3] + (p[i * 3 + 3] - p[i * 3]) * t;
  out.y = p[i * 3 + 1] + (p[i * 3 + 4] - p[i * 3 + 1]) * t;
  out.z = p[i * 3 + 2] + (p[i * 3 + 5] - p[i * 3 + 2]) * t;
  return out;
}
// richtingsverandering per meter rond s (voor afremmen in bochten)
function curvature(path, s) {
  const a = sampleAt(path, s - 6, {}), b = sampleAt(path, s, {}), c = sampleAt(path, s + 6, {});
  const h1 = Math.atan2(b.x - a.x, b.z - a.z), h2 = Math.atan2(c.x - b.x, c.z - b.z);
  let d = h2 - h1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d) / 6;
}

/* ---------------- model ---------------- */
let lib = null;
function makeLivery() {
  // atlas: u = langs de bak (0 = voorkant), v = hoogte (0 = vloer, 1 = dak); 1024x256
  const W = 1024, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const e = document.createElement('canvas'); e.width = W; e.height = H;
  const ge = e.getContext('2d');
  const r = document.createElement('canvas'); r.width = W; r.height = H;
  const gr = r.getContext('2d'); // ruwheid (G) / metaal (B)
  const Y = v => H - v / (ROOF + .1 - FLOOR) * H; // hoogte (m boven vloer) -> pixel
  // basis: zilverwit met donkere schort en rode band
  g.fillStyle = '#e9ecee'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#3a3e43'; g.fillRect(0, Y(.42), W, H - Y(.42));
  g.fillStyle = '#c8202a'; g.fillRect(0, Y(.86), W, Y(.6) - Y(.86));
  g.fillStyle = '#9aa0a6'; g.fillRect(0, Y(2.96), W, Y(2.5) - Y(2.96)); // dakrand
  g.fillStyle = '#cfd4d8'; g.fillRect(0, 0, W, Y(2.96));
  gr.fillStyle = 'rgb(0,90,0)'; gr.fillRect(0, 0, W, H);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H);
  // zijramen: band 1.05 - 2.62 m; deuren op vaste u-posities per baktype worden in de geometrie bepaald,
  // hier maken we een generieke reeks ramen met stijlen; deuren als donkere glazen vlakken tot de vloer
  const wy0 = Y(2.62), wy1 = Y(1.05);
  const glass = (x0, x1, y0, y1) => {
    const gd = g.createLinearGradient(0, y0, 0, y1);
    gd.addColorStop(0, '#2c3a44'); gd.addColorStop(.5, '#1a242b'); gd.addColorStop(1, '#232f37');
    g.fillStyle = gd; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    gr.fillStyle = 'rgb(0,20,0)'; gr.fillRect(x0, y0, x1 - x0, y1 - y0);
    ge.fillStyle = '#fff1d0'; ge.fillRect(x0, y0, x1 - x0, y1 - y0);
  };
  // bakken: drie stroken naast elkaar (voor, midden, achter), elk 1/3 breedte
  const strip = (k, len, nose, doors) => {
    const x0 = k * W / 3, x1 = (k + 1) * W / 3, px = (x1 - x0) / len;
    const X = m => x0 + m * px;
    // ramen met stijlen
    for (let m = nose ? 2.1 : .35; m < len - .5; m += 1.42) {
      if (doors.some(d => m + 1.3 > d - .1 && m < d + 1.4)) continue;
      glass(X(m), X(m + 1.22), wy0, wy1);
    }
    for (const d of doors) {
      // dubbele schuifdeur met ramen tot laag
      g.fillStyle = '#d6dadd'; g.fillRect(X(d - .06), Y(2.72), X(d + 1.36) - X(d - .06), Y(.08) - Y(2.72));
      glass(X(d + .06), X(d + .6), Y(2.55), Y(.35));
      glass(X(d + .7), X(d + 1.24), Y(2.55), Y(.35));
      g.fillStyle = '#ffb000'; g.fillRect(X(d + .64), Y(1.3), X(d + .66) - X(d + .64) + 2, 6); // deurknop
      g.fillStyle = '#555'; g.fillRect(X(d + .64), Y(2.6), 2, Y(.3) - Y(2.6));
    }
    if (nose) {
      // voorruit + bestemmingsbord in de neus (eerste 1.8 m)
      glass(X(0), X(1.75), Y(2.85), Y(1.15));
      g.fillStyle = '#0d0d0d'; g.fillRect(X(0), Y(3.05), X(1.75) - X(0), Y(2.82) - Y(3.05));
      // (lijnnummer + bestemming staan op een eigen bord per tram, zie makeDestSign)
      // koplampen (in de neusband) en logo
      ge.fillStyle = '#ffffff'; ge.fillRect(X(.1), Y(.86), X(.5) - X(.1), Y(.62) - Y(.86));
      g.fillStyle = '#f4f4f0'; g.fillRect(X(.1), Y(.86), X(.5) - X(.1), Y(.62) - Y(.86));
      // embleem: symmetrisch (beide zijden delen de u-as, tekst zou aan één kant gespiegeld staan)
      const ex = X(4.6), ey = Y(.73);
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(ex, ey, 11, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#c8202a'; g.fillRect(ex - 11, ey - 2.5, 22, 5);
    }
    // bovenlicht/airco-roosters op het dak
    g.fillStyle = '#b8bec3'; for (let m = 1; m < len - 1; m += 2.5) g.fillRect(X(m), 4, X(m + 1.6) - X(m), Y(3.14) - 4);
  };
  strip(0, SECTIONS[0].len, 1, [3.0, 7.4]);
  strip(1, SECTIONS[1].len, 0, [3.6]);
  strip(2, SECTIONS[2].len, 1, [3.0, 7.4]); // achterbak is gespiegeld: zelfde indeling
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const etex = new THREE.CanvasTexture(e); etex.colorSpace = THREE.SRGBColorSpace;
  const rtex = new THREE.CanvasTexture(r);
  return {tex, etex, rtex};
}
// halve doorsnede (x >= 0) van vloer tot dak; laatste punt op de hartlijn
const PROF = [[1.12, FLOOR], [1.2, .6], [1.2, 1.05], [1.2, 2.62], [1.15, 2.96], [1.0, 3.2], [.6, ROOF], [0, ROOF + .02]];
function buildSectionGeo(len, nose, k) {
  // lofted mantel: stations langs z (0 = voor, len = achter), neus versmalt en loopt schuin af
  const st = [];
  const N = Math.ceil(len / .5);
  for (let i = 0; i <= N; i++) st.push(i / N * len);
  if (nose) for (const z of [.05, .15, .3, .5, .75, 1.05, 1.4]) st.push(z);
  st.sort((a, b) => a - b);
  const pos = [], uv = [], idx = [];
  const ring = PROF.length * 2 - 1; // links + rechts, hartlijn gedeeld
  for (const z of st) {
    // neusvorm: breedte en ruitkanteling over de eerste 1.8 m
    const t = nose ? Math.max(0, 1 - z / 1.8) : 0;
    const wS = 1 - .2 * t * t, zTop = z + 0 ; // top schuift terug
    const pts = [];
    for (let j = PROF.length - 1; j >= 1; j--) pts.push([-PROF[j][0], PROF[j][1]]);
    for (const p of PROF) pts.push(p);
    for (const [x, y] of pts) {
      const h = (y - FLOOR) / (ROOF - FLOOR);
      // hoe hoger, hoe verder de neus naar achteren (schuine voorruit)
      const back = nose ? t * t * (h * 1.1 + .1) * .9 : 0;
      const zz = Math.min(len, z + back * (1.8 - z) / 1.8 * 1.0);
      pos.push(x * wS * (1 - .05 * t * h), y - (nose ? t * t * t * .12 * h : 0), zz);
      uv.push((k + zz / len) / 3, (y - FLOOR) / (ROOF + .1 - FLOOR));
    }
  }
  for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < ring - 1; j++) {
    const a = i * ring + j, b = a + 1, c = a + ring, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  // kopvlakken (waaier vanuit het midden)
  const cap = (si, flip, uOff) => {
    const base = pos.length / 3, s0 = si * ring;
    let cx = 0, cy = 0, cz = 0;
    for (let j = 0; j < ring; j++) { cx += pos[(s0 + j) * 3]; cy += pos[(s0 + j) * 3 + 1]; cz += pos[(s0 + j) * 3 + 2]; }
    pos.push(cx / ring, cy / ring, cz / ring); uv.push(uOff, .5);
    for (let j = 0; j < ring; j++) {
      const a = s0 + j, b = s0 + (j + 1) % ring;
      if (flip) idx.push(base, a, b); else idx.push(base, b, a);
    }
  };
  cap(0, false, (k + .01) / 3);
  cap(st.length - 1, true, (k + .99) / 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.translate(0, 0, -len / 2);
  geo.computeVertexNormals();
  return geo;
}
function initLib() {
  if (lib) return lib;
  const {tex, etex, rtex} = makeLivery();
  const body = new THREE.MeshPhysicalMaterial({map: tex, emissiveMap: etex, emissive: 0xffffff, emissiveIntensity: 0, roughnessMap: rtex, roughness: 1, metalness: .1, clearcoat: .6, clearcoatRoughness: .15, envMapIntensity: .8});
  const dark = new THREE.MeshStandardMaterial({color: 0x1d1f22, roughness: .8, metalness: .2});
  const steel = new THREE.MeshStandardMaterial({color: 0x8d9298, roughness: .4, metalness: .8});
  const bellows = new THREE.MeshStandardMaterial({color: 0x232527, roughness: .95});
  const geos = SECTIONS.map((s, k) => buildSectionGeo(s.len, s.nose ? 1 : 0, k));
  // draaistel: frame + 4 wielen
  const bogie = new THREE.Group();
  const fr = new THREE.Mesh(new THREE.BoxGeometry(2.0, .28, 2.1), dark); fr.position.y = .42; bogie.add(fr);
  const wg = new THREE.CylinderGeometry(.33, .33, .14, 18); wg.rotateZ(Math.PI / 2);
  for (const sx of [-.72, .72]) for (const sz of [-.85, .85]) { const w = new THREE.Mesh(wg, steel); w.position.set(sx, .33, sz); bogie.add(w); }
  // pantograaf (ruit-vorm) op de middenbak
  const panto = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, .18, 1.6), dark); base.position.y = ROOF + .1; panto.add(base);
  const arm = new THREE.CylinderGeometry(.025, .025, 1.25, 6);
  for (const [z, rx] of [[-.32, .9], [.32, -.9]]) { const a = new THREE.Mesh(arm, steel); a.position.set(0, ROOF + .62, z); a.rotation.x = rx; panto.add(a); }
  const bow = new THREE.Mesh(new THREE.BoxGeometry(1.5, .05, .12), steel); bow.position.y = ROOF + 1.08; panto.add(bow);
  const roofBox = new THREE.BoxGeometry(1.3, .32, 2.6);
  lib = {body, dark, steel, bellows, geos, bogie, panto, roofBox, bellowGeo: new THREE.BoxGeometry(2.1, 2.7, GAP + .2)};
  return lib;
}
// LED-bestemmingsbord (eigen textuur per tram): lijnnummer + eindhalte
const SIGN_W = 1.5, SIGN_H = .2;
function makeDestSign() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 32;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({map: tex, toneMapped: false});
  return {c, tex, mat, text: ''};
}
function drawDestSign(sign, line, dest) {
  const text = line + '|' + dest;
  if (sign.text === text) return;
  sign.text = text;
  const g = sign.c.getContext('2d');
  g.fillStyle = '#0b0b0b'; g.fillRect(0, 0, 256, 32);
  g.fillStyle = '#ffae2a'; g.textBaseline = 'middle';
  g.font = 'bold 24px sans-serif'; g.fillText(line, 6, 17);
  const lw = g.measureText(line).width + 16;
  g.font = 'bold 19px sans-serif';
  let d = dest, w = 256 - lw - 4;
  while (g.measureText(d).width > w && d.length > 3) d = d.slice(0, -1);
  g.fillText(d, lw, 17);
  sign.tex.needsUpdate = true;
}
let signGeo = null;
function attachSign(mesh, len, sign) {
  if (!signGeo) signGeo = new THREE.PlaneGeometry(SIGN_W, SIGN_H);
  const m = new THREE.Mesh(signGeo, sign.mat);
  // neus loopt boven terug (schuine voorruit): bord net voor het glas, kijkt naar voren (-z)
  m.position.set(0, 2.94, -len / 2 + .84);
  m.rotation.set(-.32, Math.PI, 0);
  mesh.add(m);
}
function buildTram(sign) {
  const L = initLib();
  const secs = SECTIONS.map((s, k) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(L.geos[k], L.body); m.castShadow = true; m.receiveShadow = true;
    if (k === 2) m.rotation.y = Math.PI; // achterbak = gespiegelde voorbak
    if (sign && s.nose) attachSign(m, s.len, sign);
    g.add(m);
    // draaistellen
    for (const z of s.nose ? [-s.len / 2 + 2.4, s.len / 2 - 1.6] : [0]) {
      const b = L.bogie.clone(); b.position.z = k === 2 ? -z : z; b.userData.detail = true; g.add(b);
    }
    // dakopbouw
    const rb = new THREE.Mesh(L.roofBox, L.dark); rb.position.set(0, ROOF + .14, 0); rb.scale.set(1, 1, s.len / 2.6 * .45); g.add(rb);
    if (k === 1) { const pt = L.panto.clone(); pt.userData.detail = true; g.add(pt); }
    if (k > 0) { const bl = new THREE.Mesh(L.bellowGeo, L.bellows); bl.position.set(0, FLOOR + 1.55, -s.len / 2 - GAP / 2); g.add(bl); }
    return g;
  });
  return secs;
}

/* ---------------- simulatie ---------------- */
const trams = [];
let routes = [], stops = [], group = null;
const _a = {}, _b = {};
export function buildTrams(scene, RW, maxTrams = 10) {
  if (!RW.props || !RW.props.rails) return;
  const raw = buildRoutes(RW.props.rails);
  routes = raw.map(r => resample(RW, r));
  const osmStops = RW.osm && RW.osm.tramStops && RW.osm.tramStops.length ? RW.osm.tramStops : null;
  if (osmStops) {
    // echte RET-haltes (OpenStreetMap) op het spoor
    stops = routes.map(path => stopsAlongPath(path, osmStops));
  } else {
    // terugval: abri's (BGT) binnen 7 m van het spoor
    const shel = RW.props.shelter || [];
    stops = routes.map(path => {
      const s = [];
      for (let i = 0; i < path.n; i += 2) {
        const x = path.p[i * 3], z = path.p[i * 3 + 2];
        for (const [sx, sz] of shel) if (Math.abs(sx - x) < 7 && Math.abs(sz - z) < 7 && Math.hypot(sx - x, sz - z) < 7) {
          if (!s.length || i - s[s.length - 1].i > 60) s.push({i, name: null, lines: []});
        }
      }
      return s;
    });
  }
  // lijnnummers: wat OSM langs de route kent, anders de nummers die in het speelgebied voorkomen
  const cityLines = [...new Set((osmStops || []).flatMap(s => s[3] ? s[3].split(';') : []))].sort((a, b) => a.localeCompare(b, 'nl', {numeric: true}));
  const fallback = cityLines.length ? cityLines : LINES.map(l => l[0]);
  group = new THREE.Group(); group.name = 'trams';
  scene.add(group);
  const total = routes.reduce((t, r) => t + r.n, 0);
  let made = 0;
  routes.forEach((path, ri) => {
    const cnt = Math.min(3, Math.max(1, Math.round(path.n / 650)));
    for (let c = 0; c < cnt && made < maxTrams; c++, made++) {
      const own = linesOnRoute(stops[ri]);
      const line = own.length ? own[c % own.length] : fallback[(ri * 3 + c) % fallback.length];
      const sign = makeDestSign();
      const secs = buildTram(sign);
      for (const s of secs) group.add(s);
      const tr = {route: ri, path, s: 40 + (path.n - 80) * (c + .5) / cnt, dir: (c + ri) % 2 ? 1 : -1, v: 0, dwell: 0, secs, lastStop: -1, bell: 0, line, sign, stopName: null};
      updateSign(tr);
      trams.push(tr);
    }
  });
  if (osmStops) buildStopSigns(RW, osmStops);
  if (RW.osm && RW.osm.metro) buildMetroSigns(RW, RW.osm.metro);
  RW.stats && (RW.stats.trams = trams.length);
  return {routes: routes.length, trams: trams.length, meters: total};
}
// obstakels: functie die voor (x, z) true geeft als er iets op het spoor staat
export function updateTrams(dt, camPos, isBlocked) {
  const TOTAL = SECTIONS.reduce((t, s) => t + s.len, 0) + GAP * 2;
  for (const tr of trams) {
    const P = tr.path;
    // stoppen aan het einde van de route: omkeren (tweerichtingstram)
    const head = tr.s + tr.dir * TOTAL / 2;
    if (head < 3 || head > P.n - 4) {
      if (tr.v > .5) tr.v = Math.max(0, tr.v - 3 * dt);
      else { tr.dir = -tr.dir; tr.dwell = 12; tr.v = 0; updateSign(tr); }
    }
    if (tr.dwell > 0) { tr.dwell -= dt; tr.v = 0; }
    else {
      // gewenste snelheid: bocht, halte, obstakel
      let vT = 13;
      const k = curvature(P, head + tr.dir * 10);
      vT = Math.min(vT, Math.sqrt(1.1 / Math.max(k, 1e-3)) * .55);
      for (const st of stops[tr.route]) {
        const si = st.i, d = (si - head) * tr.dir;
        if (d > 0 && d < 70 && si !== tr.lastStop) { vT = Math.min(vT, Math.max(1.2, Math.sqrt(2 * 1.1 * d))); if (d < 1.5) { tr.dwell = 14; tr.lastStop = si; tr.stopName = st.name; vT = 0; } }
      }
      if (isBlocked) for (let d = 3; d < 22; d += 3.5) {
        sampleAt(P, head + tr.dir * d, _a);
        if (isBlocked(_a.x, _a.z)) { vT = Math.min(vT, Math.max(0, (d - 4) * .6)); if (d < 9 && tr.v > 3) tr.bell = 1; break; }
      }
      const acc = vT > tr.v ? 1.0 : 2.2;
      tr.v += Math.sign(vT - tr.v) * Math.min(Math.abs(vT - tr.v), acc * dt);
      tr.s += tr.dir * tr.v * dt;
    }
    // bakken plaatsen: elke bak op het koord tussen zijn twee draaipunten
    let off = TOTAL / 2;
    const near = !camPos || Math.hypot(camPos.x - (P.p[Math.floor(Math.max(0, Math.min(P.n - 1, tr.s))) * 3]), camPos.z - P.p[Math.floor(Math.max(0, Math.min(P.n - 1, tr.s))) * 3 + 2]) < 450;
    for (let k = 0; k < 3; k++) {
      const s = SECTIONS[k], g = tr.secs[k];
      g.visible = near;
      // draaistellen en pantograaf alleen dichtbij (scheelt ±30 draw calls per tram)
      const det = near && camPos && Math.hypot(camPos.x - g.position.x, camPos.z - g.position.z) < 110;
      if (det !== g.userData.det) { g.userData.det = det; for (const c of g.children) if (c.userData.detail) c.visible = det; }
      const sf = tr.s + tr.dir * (off - .2), sb = tr.s + tr.dir * (off - s.len + .2);
      off -= s.len + GAP;
      if (!near) continue;
      sampleAt(P, sf, _a); sampleAt(P, sb, _b);
      g.position.set((_a.x + _b.x) / 2, (_a.y + _b.y) / 2 + .02, (_a.z + _b.z) / 2);
      g.rotation.set(0, Math.atan2(_b.x - _a.x, _b.z - _a.z), 0);
      g.rotateX(Math.atan2(_a.y - _b.y, Math.hypot(_a.x - _b.x, _a.z - _b.z)));
    }
    if (tr.bell > 0) tr.bell -= dt;
  }
  if (stopSigns && camPos) for (const sg of stopSigns.children) sg.visible = Math.abs(sg.position.x - camPos.x) < 160 && Math.abs(sg.position.z - camPos.z) < 160;
}
function updateSign(tr) {
  const dest = terminus(stops[tr.route], tr.dir) || 'Niet instappen';
  drawDestSign(tr.sign, tr.line, dest);
  tr.dest = dest;
}
// testhaak/HUD: lijn, bestemming en laatst bediende halte per tram
export function tramInfo() {
  return trams.map(tr => ({line: tr.line, dest: tr.dest, stop: tr.stopName, x: Math.round(tr.secs[0].position.x), z: Math.round(tr.secs[0].position.z)}));
}
// testhaak: positie + kijkrichting van een haltepaal
export function stopSignPose(name) {
  const g = stopSigns && stopSigns.children.find(c => c.userData.stop === name);
  return g ? {x: g.position.x, y: g.position.y, z: g.position.z, yaw: g.rotation.y} : null;
}
export function tramStopsOnRoutes() { return stops.map(s => s.map(h => h.name)); }

/* ---------------- metroborden (RET-stijl rode M) bij echte metrostations ---------------- */
function buildMetroSigns(RW, stations) {
  if (!stopSigns) { stopSigns = new THREE.Group(); stopSigns.name = 'tramhaltes'; group.add(stopSigns); }
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#e3001b'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#fff'; g.font = 'bold 104px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('M', 64, 70);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.MeshStandardMaterial({map: tex, roughness: .5, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: .25});
  const dark = new THREE.MeshStandardMaterial({color: 0x2b2d30, roughness: .6, metalness: .4});
  const pole = new THREE.CylinderGeometry(.06, .06, 3.4, 8); pole.translate(0, 1.7, 0);
  const box = new THREE.BoxGeometry(.9, .9, .14);
  const placed = [];
  const SIDEWALK = new Set([2, 6, 1]); // tegels, bestrating, klinkers (SURF)
  for (const [x, z, name] of stations) {
    // dichtstbijzijnde stoep binnen 30 m (stationspunt ligt vaak boven de ondergrondse hal)
    let best = null;
    for (let d = 0; d <= 30 && !best; d += 1.5) for (let k = 0; k < (d ? 16 : 1); k++) {
      const a = k / 16 * Math.PI * 2, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (SIDEWALK.has(RW.surf(px, pz))) { best = [px, pz]; break; }
    }
    if (!best || placed.some(p => Math.hypot(p[0] - best[0], p[1] - best[1]) < 40)) continue;
    placed.push(best);
    const gg = new THREE.Group();
    gg.position.set(best[0], RW.height(best[0], best[1]), best[1]);
    gg.rotation.y = Math.atan2(x - best[0], z - best[1]) || 0;
    const pm = new THREE.Mesh(pole, dark); pm.castShadow = true; gg.add(pm);
    const bm = new THREE.Mesh(box, [dark, dark, dark, dark, face, face]); bm.position.y = 3.25; bm.castShadow = true; gg.add(bm);
    gg.userData.stop = 'Metro ' + name; gg.userData.metro = face;
    stopSigns.add(gg);
  }
  metroFace = face;
}
let metroFace = null;
/* ---------------- haltepalen met haltenaam ---------------- */
let stopSigns = null;
function stopBoard(name, lines) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = '#f4f4f2'; g.fillRect(0, 0, 256, 160);
  g.fillStyle = '#d4202a'; g.fillRect(0, 0, 256, 44);
  // tramsymbool
  g.fillStyle = '#fff'; g.font = 'bold 30px sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left';
  g.fillText('TRAM', 12, 23);
  g.fillStyle = '#1b1b1b'; g.font = 'bold 34px sans-serif';
  let n = name;
  while (g.measureText(n).width > 236 && n.length > 4) n = n.slice(0, -1);
  g.fillText(n, 10, 76);
  if (lines.length) {
    let x = 10;
    g.font = 'bold 22px sans-serif';
    for (const l of lines.slice(0, 6)) {
      const w = g.measureText(l).width + 14;
      g.fillStyle = '#1b1b1b'; g.fillRect(x, 102, w, 34);
      g.fillStyle = '#fff'; g.fillText(l, x + 7, 120);
      x += w + 6;
    }
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}
function buildStopSigns(RW, osmStops) {
  stopSigns = new THREE.Group(); stopSigns.name = 'tramhaltes';
  group.add(stopSigns);
  const pole = new THREE.CylinderGeometry(.045, .045, 3.0, 8); pole.translate(0, 1.5, 0);
  const board = new THREE.PlaneGeometry(.8, .5);
  const poleMat = new THREE.MeshStandardMaterial({color: 0x6f7378, roughness: .5, metalness: .6});
  const mats = new Map();
  const placed = [];
  const waits = [];
  // dichtstbijzijnde spoorrichting voor het wegzetten naast het spoor
  const near = (x, z) => {
    let best = null, bd = 1e9;
    for (const P of routes) for (let i = 0; i < P.n; i += 3) {
      const d = (P.p[i * 3] - x) ** 2 + (P.p[i * 3 + 2] - z) ** 2;
      if (d < bd) { bd = d; best = [P, i]; }
    }
    return best && bd < 15 * 15 ? best : null;
  };
  const railDist = (x, z) => {
    let bd = 1e9;
    for (const P of routes) for (let i = 0; i < P.n; i += 2) { const d = (P.p[i * 3] - x) ** 2 + (P.p[i * 3 + 2] - z) ** 2; if (d < bd) bd = d; }
    return Math.sqrt(bd);
  };
  for (const [x, z, name, refs] of osmStops) {
    if (placed.some(([px, pz, pn]) => pn === name && Math.hypot(px - x, pz - z) < 8)) continue;
    const hit = near(x, z);
    if (!hit) continue;
    const [P, i] = hit, j = Math.min(P.n - 1, i + 2), i0 = Math.max(0, i - 2);
    const dx = P.p[j * 3] - P.p[i0 * 3], dz = P.p[j * 3 + 2] - P.p[i0 * 3 + 2], L = Math.hypot(dx, dz) || 1;
    const nx = -dz / L, nz = dx / L;
    // kant zonder tweede spoor, 2,6 m uit de hartlijn
    const ax = P.p[i * 3] + nx * 2.6, az = P.p[i * 3 + 2] + nz * 2.6, bx = P.p[i * 3] - nx * 2.6, bz = P.p[i * 3 + 2] - nz * 2.6;
    const [sx, sz] = railDist(ax, az) >= railDist(bx, bz) ? [ax, az] : [bx, bz];
    placed.push([x, z, name]);
    const key = name + '|' + refs;
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({map: stopBoard(name, refs ? refs.split(';') : []), roughness: .6, side: THREE.DoubleSide}));
    const g = new THREE.Group();
    const y = RW.height ? RW.height(sx, sz, P.p[i * 3 + 1] + 1) : P.p[i * 3 + 1];
    g.position.set(sx, y, sz);
    g.rotation.y = Math.atan2(dx, dz) + Math.PI / 2; // bord dwars op het spoor, leesbaar vanaf het perron
    const pm = new THREE.Mesh(pole, poleMat); pm.castShadow = true; g.add(pm);
    const bm = new THREE.Mesh(board, mats.get(key)); bm.position.set(0, 2.55, .06); g.add(bm);
    g.userData.stop = name;
    stopSigns.add(g);
    // passagiers wachten op het perron naast de haltepaal, kijkend naar het spoor
    const fx = Math.cos(g.rotation.y), fz = -Math.sin(g.rotation.y);
    const toward = Math.atan2(P.p[i * 3] - sx, P.p[i * 3 + 2] - sz);
    for (const off of [-1.35, 1.35]) {
      const wx = sx + fx * off, wz = sz + fz * off;
      if (RW.water?.(wx, wz) || RW.solidAt?.(wx, wz) || RW.structures?.at?.(wx, wz, 1.5)) continue;
      if (![1, 2, 6].includes(RW.surf?.(wx, wz))) continue;
      const wy = RW.height ? RW.height(wx, wz, P.p[i * 3 + 1] + 1) : y;
      if (!Number.isFinite(wy)) continue;
      waits.push({kind: 'tram', x: wx, y: wy, z: wz, yaw: toward, name, activity: 'stand'});
    }
  }
  registerPlaces('tramhaltes', waits);
}
// cirkels langs alle trams voor botsingen (x, z, r)
export function tramCircles(out = []) {
  out.length = 0;
  for (const tr of trams) for (let k = 0; k < 3; k++) {
    const g = tr.secs[k], len = SECTIONS[k].len;
    if (!g.visible) continue;
    const fx = Math.sin(g.rotation.y), fz = Math.cos(g.rotation.y);
    for (let d = -len / 2 + 1.2; d <= len / 2 - 1.1; d += 2.1) out.push({x: g.position.x + fx * d, z: g.position.z + fz * d, y: g.position.y, r: 1.25, tram: tr});
  }
  return out;
}
export function setTramNight(f) {
  if (metroFace) metroFace.emissiveIntensity = .25 + f * 1.6;
  if (lib) { lib.body.emissiveIntensity = .04 + f * 1.4; lib.body.envMapIntensity = .8 * (1 - .8 * f); lib.body.clearcoat = .6 * (1 - .7 * f); }
}
export function tramCount() { return trams.length; }
export {buildRoutes, polyLen};
// los model voor de preview-tool
export function previewTram() {
  const g = new THREE.Group(), secs = buildTram();
  let z = -(SECTIONS.reduce((t, s) => t + s.len, 0) + GAP * 2) / 2;
  secs.forEach((s, k) => { z += SECTIONS[k].len / 2; s.position.z = z; z += SECTIONS[k].len / 2 + GAP; g.add(s); });
  return g;
}
// testhaak: zet een tram op het spoorpunt dichtst bij (x, z)
export function placeTramNear(x, z, k = 0) {
  if (!trams.length) return false;
  let best = null, bd = Infinity;
  routes.forEach((P, ri) => { for (let i = 20; i < P.n - 20; i += 2) { const d = Math.hypot(P.p[i * 3] - x, P.p[i * 3 + 2] - z); if (d < bd) { bd = d; best = [ri, i]; } } });
  const tr = trams[k % trams.length];
  tr.route = best[0]; tr.path = routes[best[0]]; tr.s = best[1]; tr.dwell = 0; tr.v = 6;
  return bd;
}
