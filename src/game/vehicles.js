// Gedetailleerde voertuigmodellen voor moderne Europese auto's, bestelbussen, bakwagens en stadsbussen.
//
// Elke carrosserie is een gemodelleerde loft: per doorsnede langs de lengteas
// (onderkant, gordellijn, dak/motorkap, breedte, tumblehome) ontstaat een gesloten profiel.
// Wielkasten worden uit de zijwand gesneden en met een kuipvoering gesloten.
// Ruiten, stijlen, dak, grille, lampunits, deurnaden en handgrepen komen uit
// een per type getekende detailatlas (diffuus-override + lichtmasker), zodat
// het model als één draw call met clearcoat-lak rendert. Banden (lathe-profiel
// met loopvlak), lichtmetalen velgen, remschijven, spiegels, kentekens,
// ruitenwissers, dakrails, taxi- en politie-uitrusting zijn echte geometrie.
//
// Geometrie en atlassen worden per type één keer gebouwd en gedeeld; alleen de
// lak-materialen zijn per voertuig (kleur + lampintensiteit).
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {snapPanels} from './vehicle-panels.js';
import {panelGeometry} from './planes.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

/* ------------------------------------------------------------------ */
/* Specificaties (maten in meters, gebaseerd op gangbare EU-modellen)  */
/* ------------------------------------------------------------------ */
// z-posities als fractie van de lengte vanaf de achterkant (0) naar de voorkant (1)
export const SPECS = {
  // compacte stadsauto (klasse A, bv. VW up!/Kia Picanto)
  compact: {L: 3.62, W: 1.65, H: 1.49, wb: 2.42, r: .30, sill: .30, belt: .94, hoodF: .70, hoodR: .90, cowl: .74, roofF: .58, roofR: .15, tailTop: 1.02, tail: .03, bootLen: 0, glassF: .76, glassR: .06, kind: 'hatch', max: 25, acc: 10},
  // hatchback (klasse C, bv. VW Golf/Opel Astra)
  hatch: {L: 4.28, W: 1.79, H: 1.46, wb: 2.63, r: .32, sill: .30, belt: .95, hoodF: .68, hoodR: .91, cowl: .70, roofF: .55, roofR: .14, tailTop: 1.02, tail: .03, bootLen: 0, glassF: .72, glassR: .06, kind: 'hatch', max: 30, acc: 12},
  // sedan/liftback (klasse D, bv. Skoda Octavia/Audi A4)
  sedan: {L: 4.69, W: 1.83, H: 1.45, wb: 2.82, r: .33, sill: .30, belt: .96, hoodF: .66, hoodR: .90, cowl: .71, roofF: .56, roofR: .27, tailTop: 1.00, tail: .04, bootLen: .13, glassF: .73, glassR: .17, kind: 'sedan', max: 33, acc: 13},
  // stationwagon (bv. VW Passat Variant)
  estate: {L: 4.77, W: 1.83, H: 1.50, wb: 2.79, r: .33, sill: .31, belt: .97, hoodF: .66, hoodR: .91, cowl: .72, roofF: .58, roofR: .07, tailTop: 1.04, tail: .025, bootLen: 0, glassF: .74, glassR: .05, kind: 'estate', max: 32, acc: 12},
  // SUV/crossover (bv. VW Tiguan/Kia Sportage)
  suv: {L: 4.51, W: 1.86, H: 1.66, wb: 2.68, r: .36, sill: .40, belt: 1.10, hoodF: .82, hoodR: 1.06, cowl: .70, roofF: .56, roofR: .10, tailTop: 1.16, tail: .03, bootLen: 0, glassF: .72, glassR: .06, trunkHinge: 1.1, kind: 'estate', max: 31, acc: 12},
  // elektrische liftback (taxi; bv. Tesla Model 3/Toyota Prius-silhouet)
  taxi: {L: 4.70, W: 1.85, H: 1.44, wb: 2.88, r: .33, sill: .29, belt: .95, hoodF: .64, hoodR: .86, cowl: .70, roofF: .55, roofR: .25, tailTop: .99, tail: .035, bootLen: .12, glassF: .73, glassR: .16, trunkHinge: 1.0, kind: 'sedan', max: 32, acc: 14},
  // sportcoupé (missiewagen)
  sports: {L: 4.52, W: 1.90, H: 1.30, wb: 2.45, r: .34, sill: .26, belt: .82, hoodF: .58, hoodR: .76, cowl: .66, roofF: .50, roofR: .22, tailTop: .90, tail: .04, bootLen: .14, glassF: .68, glassR: .20, trunkHinge: .92, kind: 'sedan', max: 44, acc: 19},
  // bestelbus (bv. VW Transporter/Mercedes Vito)
  van: {L: 5.00, W: 1.93, H: 1.97, wb: 3.00, r: .34, sill: .38, belt: 1.12, hoodF: .80, hoodR: 1.06, cowl: .83, roofF: .74, roofR: .02, tailTop: 1.90, tail: .02, bootLen: 0, glassF: .85, glassR: .02, kind: 'van', max: 27, acc: 10},
  // bakwagen (cabover, bv. DAF LF met laadbak)
  truck: {L: 8.20, W: 2.45, H: 3.40, wb: 4.60, r: .48, sill: .55, belt: 1.55, kind: 'truck', max: 20, acc: 7},
  // stadsbus 12 m (lage vloer)
  bus: {L: 12.0, W: 2.55, H: 3.10, wb: 5.90, r: .50, sill: .32, belt: 1.15, kind: 'bus', max: 17, acc: 5.5},
};
export const TYPE_NAMES = {compact: 'stadsauto', hatch: 'hatchback', sedan: 'sedan', estate: 'stationwagon', suv: 'SUV', taxi: 'taxi', sports: 'sportwagen', van: 'bestelbus', truck: 'vrachtwagen', bus: 'stadsbus'};
// realistische lakkleuren (verdeling zoals op Nederlandse wegen: veel grijs, zwart, wit, blauw)
export const PAINTS = [0x1b1d21, 0x1b1d21, 0x2a2d31, 0x3c4045, 0x5d6166, 0x8e9296, 0xb7babd, 0xd9dadb, 0xeef0f0, 0xf4f4f2,
  0x1f2f4d, 0x2b4d78, 0x55708c, 0x6e1d1d, 0x8f2a24, 0x2f4a3c, 0x6a5a48, 0x9a8c74, 0xa7472c, 0x3a3f52];

/* ------------------------------------------------------------------ */
/* Profielfuncties                                                     */
/* ------------------------------------------------------------------ */
// bovenlijn (dak, voorruit, motorkap) als functie van f = z-fractie vanaf achter
function topLine(s, f) {
  const {H, hoodF, hoodR, cowl, roofF, roofR, tailTop, tail, bootLen} = s;
  const nose = 1 - .012;
  if (f >= cowl) {
    // motorkap: van de neus omhoog naar de voorruitvoet, licht bol
    const t = (f - cowl) / (nose - cowl);
    let y = lerp(hoodR, hoodF, Math.pow(t, 1.6));
    if (f > nose) y = hoodF - (f - nose) / (1 - nose) * .06;
    return y;
  }
  if (f >= roofF) {
    // voorruit: hellend, licht gebogen
    const t = (f - roofF) / (cowl - roofF);
    return lerp(H, hoodR + .02, Math.pow(t, 1.15)) - Math.sin(t * Math.PI) * .025;
  }
  if (f >= roofR) {
    // dak met lichte welving
    const t = (f - roofR) / (roofF - roofR);
    return H - .025 + Math.sin(t * Math.PI) * .025 - (1 - t) * .015;
  }
  // achterzijde: hatch (steil), liftback/sedan (achterruit + kofferklep)
  if (bootLen > 0) {
    const deck = bootLen + tail;
    if (f >= deck) { const t = (roofR - f) / (roofR - deck); return lerp(H - .04, tailTop + .02, Math.pow(t, .9)); }
    if (f >= tail) return tailTop + .02 - (deck - f) / deck * .03;
    const t = (tail - f) / tail; return tailTop - t * t * .12;
  }
  if (f >= tail) { const t = (roofR - f) / (roofR - tail); return lerp(H - .04, tailTop, Math.pow(t, 1.4)); }
  const t = (tail - f) / tail; return tailTop - t * t * .16;
}
function bottomLine(s, f) {
  // bumpers iets lager en naar binnen afgerond, sill ertussen
  const lo = s.sill - .1;
  const front = smooth(.9, 1, f), rear = smooth(.1, 0, f);
  return lo + .04 + (front + rear) * .06;
}
// halve breedte in bovenaanzicht (afgeronde neus en kont)
function halfWidth(s, f) {
  // afgeronde hoeken in bovenaanzicht: voor sterker dan achter
  const W = s.W / 2;
  let k = 1;
  if (f > .86) k -= .2 * Math.pow((f - .86) / .14, 2.2);
  if (f < .09) k -= .16 * Math.pow((.09 - f) / .09, 2.2);
  return W * k;
}
/* ------------------------------------------------------------------ */
/* Carrosserie-loft                                                    */
/* ------------------------------------------------------------------ */
// ringindeling (rechterhelft, van onder-midden naar dak-midden)
const RING = {bottom: 3, lower: 9, upper: 7, roof: 6};
function ringPoints(s, f, out) {
  const hw = halfWidth(s, f), yb = bottomLine(s, f), yt = topLine(s, f);
  const belt = Math.min(s.belt + (1 - f) * .03, yt - .02);
  const pts = out; pts.length = 0;
  // bodem: van midden naar de rand
  for (let i = 0; i < RING.bottom; i++) { const t = i / RING.bottom; pts.push([t * (hw - .1), yb, 'b']); }
  // onderzijde/flank: bolling met grootste breedte op ~45%, ronde overgang naar de bodem
  for (let i = 0; i <= RING.lower; i++) {
    const t = i / RING.lower, y = lerp(yb, belt, t);
    const bulge = 1 - Math.pow((t - .45) / .55, 2) * .06;
    const tuck = (1 - smooth(0, .22, t)) * .1;
    pts.push([hw * bulge - tuck, y, 'l']);
  }
  // kas (ruiten): tumblehome tot aan de dakrand
  const roofR = Math.min(.1, Math.max(.01, (yt - belt) * .35));
  const glassTop = yt - roofR;
  for (let i = 1; i <= RING.upper; i++) {
    const t = i / RING.upper, y = lerp(belt, glassTop, t);
    pts.push([hw * lerp(.955, .80, Math.pow(t, 1.1)), y, 'u']);
  }
  // dakwelving naar het midden
  const xr = hw * .80;
  for (let i = 1; i <= RING.roof; i++) {
    const a = i / RING.roof * Math.PI / 2;
    pts.push([xr * Math.cos(a), glassTop + Math.sin(a) * roofR, 'r']);
  }
  return pts;
}

function buildCarBody(s) {
  const L = s.L, N = 72; // doorsneden
  const stations = [];
  for (let i = 0; i <= N; i++) {
    // dichter bij de uiteinden en wielkasten
    let f = i / N; f = f - Math.sin(f * Math.PI * 2) * .015;
    stations.push(Math.min(1, Math.max(0, f)));
  }
  const ring = [];
  const rows = stations.map(f => { ringPoints(s, f, ring); return ring.map(p => [p[0], p[1], f * L - L / 2, p[2]]); });
  const M = rows[0].length;
  // wielkasten
  const axF = s.L / 2 - (s.L - s.wb) / 2 * (s.kind === 'van' ? .78 : .9), axR = axF - s.wb;
  s.axF = axF; s.axR = axR;
  const archR = s.r + .06, archY = s.r;
  const inArch = (z, y) => Math.min(Math.hypot(z - axF, y - archY), Math.hypot(z - axR, y - archY));
  // per kwart (rechterhelft) twee driehoeken; we bouwen niet-geïndexeerd met per-driehoek projectie-UV
  const P = [], U = [], G = [];
  const pushTri = (a, b, c, region) => {
    // projectie op basis van de driehoeksnormaal: zijkant (z,y), voor/achter (x,y), boven (x,z)
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    for (const p of [a, b, c]) {
      P.push(p[0], p[1], p[2]);
      let u, v;
      if (Math.abs(nz) > .72 && region !== 'r') {
        // voor- (u .5-1, v .5-.75) of achteraanzicht (u .5-1, v .75-1)
        u = .5 + (p[0] / s.W + .5) * .5; v = (nz > 0 ? .5 : .75) + Math.min(1, p[1] / (s.H * 1.02)) * .25;
      } else if (ny > .62 && region !== 'l' && region !== 'b') {
        // bovenaanzicht (u 0-.5, v .5-1)
        u = (p[0] / s.W + .5) * .5; v = .5 + (p[2] / L + .5) * .5;
      } else {
        // zijaanzicht (u 0-1, v 0-.5)
        u = p[2] / L + .5; v = Math.min(1, p[1] / (s.H * 1.02)) * .5;
      }
      U.push(u, v);
    }
  };
  for (let i = 0; i < N; i++) {
    const A = rows[i], B = rows[i + 1];
    for (let k = 0; k < M - 1; k++) {
      const a = A[k], b = A[k + 1], c = B[k + 1], d = B[k];
      const reg = a[3] === 'b' && b[3] !== 'b' ? 'l' : b[3];
      const cz = (a[2] + c[2]) / 2, cy = (a[1] + c[1]) / 2;
      for (const sx of [1, -1]) {
        const m = p => [p[0] * sx, p[1], p[2]];
        if (sx < 0) { pushTri(m(a), m(c), m(b), reg); pushTri(m(a), m(d), m(c), reg); }
        else { pushTri(m(a), m(b), m(c), reg); pushTri(m(a), m(c), m(d), reg); }
      }
    }
  }
  // wielkasten: punten bij de boog exact op de cirkel, punten erbinnen verzonken (donkere kuip)
  const band = L / N * .55;
  for (let i = 0; i < P.length; i += 3) {
    const y = P[i + 1], z = P[i + 2], ax = Math.abs(P[i]);
    if (ax < s.W * .25) continue;
    for (const az of [axF, axR]) {
      const dz = z - az, dy = y - archY, d = Math.hypot(dz, dy);
      if (d > archR + band) continue;
      if (d >= archR - band) {
        // op de boog leggen (alleen bovenste helft; onder de as loopt de boog recht naar beneden)
        if (dy > -.05) { const k = archR / (d || 1); P[i + 2] = az + dz * k; P[i + 1] = archY + dy * k; }
        else P[i + 2] = az + Math.sign(dz) * archR;
      } else {
        // binnen de boog: naar binnen (kuip), bodem iets omhoog
        P[i] = Math.sign(P[i]) * Math.min(ax, s.W / 2 - s.r * .9);
        if (dy < 0) P[i + 1] = Math.max(y, archY - .02);
      }
    }
  }
  // kopse kanten (neus en achterkant) dichtmaken met een waaier
  for (const [row, flip] of [[rows[0], true], [rows[N], false]]) {
    const cx = 0, cy = row.reduce((a, p) => a + p[1], 0) / row.length, cz = row[0][2];
    for (const sx of [1, -1]) for (let k = 0; k < M - 1; k++) {
      const a = [row[k][0] * sx, row[k][1], cz], b = [row[k + 1][0] * sx, row[k + 1][1], cz], c = [cx, cy, cz];
      ((sx > 0) !== flip) ? pushTri(a, b, c, 'l') : pushTri(a, c, b, 'l');
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.computeVertexNormals();
  smoothNormals(geo);
  return geo;
}
// niet-geïndexeerde geometrie: normalen middelen over gelijke posities (gladde lak, scherpe randen blijven bij grote hoek)
function smoothNormals(geo, crease = .55) {
  const p = geo.attributes.position, n = geo.attributes.normal, map = new Map();
  const key = i => `${Math.round(p.getX(i) * 400)}_${Math.round(p.getY(i) * 400)}_${Math.round(p.getZ(i) * 400)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i); if (!map.has(k)) map.set(k, []); map.get(k).push(i); }
  const out = new Float32Array(n.count * 3), v = new THREE.Vector3(), w = new THREE.Vector3(), acc = new THREE.Vector3();
  for (const list of map.values()) for (const i of list) {
    v.fromBufferAttribute(n, i); acc.set(0, 0, 0);
    for (const j of list) { w.fromBufferAttribute(n, j); if (w.dot(v) > crease) acc.add(w); }
    acc.normalize(); out[i * 3] = acc.x; out[i * 3 + 1] = acc.y; out[i * 3 + 2] = acc.z;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(out, 3));
}

/* ------------------------------------------------------------------ */
/* Detailatlas: diffuus-override (rgb + alpha = mate van override),     */
/* lichtmasker (R koplamp/DRL, G achterlicht, B knipper/achteruit),     */
/* ruwheid (G) / metaal (B)                                            */
/* ------------------------------------------------------------------ */
const ATLAS = 1024;
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function rr(x, X, Y, W, H, R) { x.beginPath(); x.roundRect ? x.roundRect(X, Y, W, H, R) : x.rect(X, Y, W, H); }
function makeAtlas(s) {
  const S = ATLAS, dc = canvas(S, S), lc = canvas(S, S), mc = canvas(S, S);
  const d = dc.getContext('2d'), l = lc.getContext('2d'), m = mc.getContext('2d');
  d.clearRect(0, 0, S, S); l.fillStyle = '#000'; l.fillRect(0, 0, S, S);
  // ruwheid/metaal basis: lak (ruw .32, metaal .35 = metallic lak)
  m.fillStyle = 'rgb(0,82,90)'; m.fillRect(0, 0, S, S);
  const L = s.L, H = s.H * 1.02, W = s.W;
  // zijaanzicht: px = (z/L+.5)*S ; py = S - (y/H)*S/2  (v 0 onder → canvas onder van bovenste helft? v=0 → y canvas = S)
  // three.js flipY=true: v=0 is onderkant van het canvas
  const sx = z => (z / L + .5) * S, sy = y => S - (y / H) * (S / 2);
  const fx = x => (.5 + (x / W + .5) * .5) * S; // voor/achter: u .5-1
  const fyF = y => S - (.5 + y / H * .25) * S, fyR = y => S - (.75 + y / H * .25) * S;
  const tx = x => ((x / W + .5) * .5) * S, tz = z => S - (.5 + (z / L + .5) * .5) * S; // bovenaanzicht
  const trim = (ctx, col) => { ctx.fillStyle = col; };
  const isCar = s.kind !== 'van';
  // ---------- ZIJKANT ----------
  // ruiten: tussen gordellijn en daklijn, tussen voorruitvoet en achterruit (glas: donker, glanzend, licht metallic)
  const zAt = f => f * L - L / 2;
  const glassF = zAt(s.glassF), glassR = zAt(s.glassR);
  const beltY = s.belt + .02;
  // ruitvorm per kolom volgen we met topLine
  d.save();
  d.beginPath();
  const steps = 60;
  const glassTopAt = z => { const f = (z + L / 2) / L; return Math.max(beltY, topLine(s, f) - .055); };
  for (let i = 0; i <= steps; i++) { const z = lerp(glassR, glassF, i / steps); i ? d.lineTo(sx(z), sy(glassTopAt(z))) : d.moveTo(sx(z), sy(glassTopAt(z))); }
  d.lineTo(sx(glassF), sy(beltY)); d.lineTo(sx(glassR), sy(beltY)); d.closePath();
  d.fillStyle = 'rgba(16,22,28,1)'; d.fill();
  // zwarte rubberrand/chroomlijst rond het glas
  d.lineWidth = 5; d.strokeStyle = s.kind === 'sports' ? 'rgba(20,20,22,1)' : 'rgba(150,154,158,1)'; d.stroke();
  d.restore();
  m.save(); m.beginPath();
  for (let i = 0; i <= steps; i++) { const z = lerp(glassR, glassF, i / steps); i ? m.lineTo(sx(z), sy(glassTopAt(z))) : m.moveTo(sx(z), sy(glassTopAt(z))); }
  m.lineTo(sx(glassF), sy(beltY)); m.lineTo(sx(glassR), sy(beltY)); m.closePath();
  m.fillStyle = 'rgb(0,12,0)'; m.fill(); m.restore();
  // stijlen: B-stijl (zwart, glanzend), C/D-stijl in lakkleur bij hatch/estate
  const doorSplit = s.kind === 'van' ? zAt(.66) : zAt(lerp(s.glassR, s.glassF, .52));
  d.fillStyle = 'rgba(14,14,16,1)';
  d.fillRect(sx(doorSplit) - 7, sy(s.H), 14, sy(beltY) - sy(s.H));
  if (s.kind === 'hatch' || s.kind === 'estate' || s.kind === 'van') {
    // C-stijl: lak (override alpha 0 = lakkleur) over een deel van het glas
    const cz0 = zAt(s.glassR + (s.kind === 'estate' ? .035 : .0)), cz1 = zAt(s.glassR + (s.kind === 'hatch' ? .13 : .05));
    d.save(); d.globalCompositeOperation = 'destination-out';
    d.beginPath(); d.moveTo(sx(cz0), sy(beltY)); d.lineTo(sx(cz1 + .15), sy(beltY));
    d.lineTo(sx(cz1 - .05), sy(s.H)); d.lineTo(sx(cz0 - .2), sy(s.H)); d.closePath(); d.fill(); d.restore();
    if (s.kind === 'estate') { // extra D-ruit: kleine stijl
      const zz = zAt(lerp(s.glassR, s.glassF, .25));
      d.fillStyle = 'rgba(14,14,16,1)'; d.fillRect(sx(zz) - 5, sy(s.H), 10, sy(beltY) - sy(s.H));
    }
  }
  // deurnaden (donkere lijn, 2 px), dorpel, handgrepen, tankklep, zijknipper
  d.strokeStyle = 'rgba(10,10,10,.85)'; d.lineWidth = 2.2;
  const doors = doorEdges(s);
  for (const z of doors) { d.beginPath(); d.moveTo(sx(z), sy(s.sill + .02)); d.quadraticCurveTo(sx(z + .04), sy((s.sill + beltY) / 2), sx(z), sy(beltY)); d.stroke(); }
  if (s.kind === 'van') { // schuifdeur: verticale naad achter de passagiersdeur
    const zsm = zAt(.36);
    d.beginPath(); d.moveTo(sx(zsm), sy(s.sill + .02)); d.lineTo(sx(zsm), sy(beltY)); d.stroke();
  }
  // onderste deurrand
  d.beginPath(); d.moveTo(sx(doors[0]), sy(s.sill + .06)); d.lineTo(sx(doors[doors.length - 1]), sy(s.sill + .06)); d.stroke();
  // dorpel/side skirt kunststof
  d.fillStyle = 'rgba(22,23,25,1)'; d.fillRect(sx(-L / 2), sy(s.sill + .02), S, sy(0) - sy(s.sill + .02));
  m.fillStyle = 'rgb(0,170,0)'; m.fillRect(sx(-L / 2), sy(s.sill + .02), S, sy(0) - sy(s.sill + .02));
  // karakterlijn: subtiele lichte/donkere band
  const cl = s.belt - .14;
  d.fillStyle = 'rgba(255,255,255,.0)';
  const gline = d.createLinearGradient(0, sy(cl + .02), 0, sy(cl - .02));
  // (alpha-override alleen als tint: gebruik gedeeltelijke alpha zodat lak doorschijnt)
  gline.addColorStop(0, 'rgba(255,255,255,0)'); gline.addColorStop(.5, 'rgba(0,0,0,.18)'); gline.addColorStop(1, 'rgba(255,255,255,0)');
  d.fillStyle = gline; d.fillRect(sx(-L / 2 + .3), sy(cl + .02), sx(L / 2 - .4) - sx(-L / 2 + .3), sy(cl - .02) - sy(cl + .02));
  // handgrepen
  for (const z of (s.kind === 'van' ? [zAt(.78), zAt(.64)] : s.kind === 'sports' ? [doors[0] - .25] : [doors[0] - .28, doors[1] - .28])) {
    rr(d, sx(z) - 14, sy(beltY - .11) - 4, 28, 8, 4); d.fillStyle = 'rgba(30,30,32,.9)'; d.fill();
    d.fillStyle = 'rgba(190,192,196,.6)'; d.fillRect(sx(z) - 12, sy(beltY - .11) - 4, 24, 2);
  }
  // tankklep
  rr(d, sx(zAt(.2)) - 11, sy(beltY - .12) - 12, 22, 24, 4); d.strokeStyle = 'rgba(10,10,10,.7)'; d.lineWidth = 1.5; d.stroke();
  // zijknipper bij voorwiel
  rr(d, sx(s.axF + .55) - 7, sy(s.belt - .2) - 3, 14, 6, 3); d.fillStyle = 'rgba(210,120,20,1)'; d.fill();
  l.fillStyle = 'rgb(0,0,255)'; l.fillRect(sx(s.axF + .55) - 7, sy(s.belt - .2) - 3, 14, 6);
  // wielkuipen (verzonken deel) donker
  for (const az of [s.axF, s.axR]) {
    d.beginPath(); d.arc(sx(az), sy(s.r), (s.r + .055) / L * S, 0, Math.PI * 2); d.fillStyle = 'rgba(12,12,13,1)'; d.fill();
    m.fillStyle = 'rgb(0,240,0)'; m.beginPath(); m.arc(sx(az), sy(s.r), (s.r + .055) / L * S, 0, Math.PI * 2); m.fill();
  }
  // wielkast-rand (kunststof lip bij SUV)
  if (s === SPECS.suv) {
    d.strokeStyle = 'rgba(25,25,27,1)'; d.lineWidth = 16;
    for (const az of [s.axF, s.axR]) { d.beginPath(); d.arc(sx(az), sy(s.r), (s.r + .1) / L * S, Math.PI, 2 * Math.PI); d.stroke(); }
  }
  // ---------- VOORKANT ----------
  const hY = s.hoodF - .15; // hoogte koplampen
  const hw = W / 2;
  // grille
  const gW = s.kind === 'van' ? W * .55 : W * .42, gTop = s.hoodF - .24, gBot = Math.max(s.sill + .02, s.hoodF - .4);
  rr(d, fx(-gW / 2), fyF(gTop), fx(gW / 2) - fx(-gW / 2), fyF(gBot) - fyF(gTop), 10); d.fillStyle = 'rgba(14,15,17,1)'; d.fill();
  d.strokeStyle = s.kind === 'taxi' ? 'rgba(20,20,22,1)' : 'rgba(170,174,178,1)'; d.lineWidth = 4; d.stroke();
  d.strokeStyle = 'rgba(55,57,60,1)'; d.lineWidth = 1.5;
  for (let yy = fyF(gTop) + 6; yy < fyF(gBot) - 3; yy += 7) { d.beginPath(); d.moveTo(fx(-gW / 2) + 5, yy); d.lineTo(fx(gW / 2) - 5, yy); d.stroke(); }
  // onderste luchtinlaat en mistlampen
  const iY = s.sill + .1;
  rr(d, fx(-W * .36), fyF(iY + .12), fx(W * .36) - fx(-W * .36), fyF(iY) - fyF(iY + .12), 12); d.fillStyle = 'rgba(16,17,19,1)'; d.fill();
  m.fillStyle = 'rgb(0,190,0)'; m.fillRect(fx(-W * .36), fyF(iY + .12), fx(W * .36) - fx(-W * .36), fyF(iY) - fyF(iY + .12));
  // logo
  d.beginPath(); d.arc(fx(0), fyF((gTop + gBot) / 2), 9, 0, 7); d.fillStyle = 'rgba(200,204,208,1)'; d.fill();
  // koplampen: gestileerde LED-units met DRL-strip
  for (const side of [-1, 1]) {
    const x0 = side * (gW / 2 + .02), x1 = side * (hw * .8 - .03);
    const a = Math.min(fx(x0), fx(x1)), b = Math.max(fx(x0), fx(x1));
    const top = fyF(hY + .07), bot = fyF(hY - .06);
    d.beginPath();
    if (side > 0) { d.moveTo(a, top + 6); d.lineTo(b, top - 4); d.lineTo(b - 4, bot); d.lineTo(a + 6, bot); }
    else { d.moveTo(b, top + 6); d.lineTo(a, top - 4); d.lineTo(a + 4, bot); d.lineTo(b - 6, bot); }
    d.closePath(); d.fillStyle = 'rgba(70,76,84,1)'; d.fill(); d.strokeStyle = 'rgba(20,20,22,1)'; d.lineWidth = 3; d.stroke();
    // reflector-chroom en lenzen
    const cx1 = lerp(a, b, side > 0 ? .3 : .7), cx2 = lerp(a, b, side > 0 ? .62 : .38), cy = (top + bot) / 2 + 2;
    for (const cx of [cx1, cx2]) { d.beginPath(); d.arc(cx, cy, (bot - top) * .3, 0, 7); d.fillStyle = 'rgba(205,210,216,1)'; d.fill(); d.beginPath(); d.arc(cx, cy, (bot - top) * .16, 0, 7); d.fillStyle = 'rgba(245,248,252,1)'; d.fill(); }
    // DRL: lijn langs de bovenrand
    d.strokeStyle = 'rgba(245,248,255,1)'; d.lineWidth = 3;
    d.beginPath(); side > 0 ? (d.moveTo(a + 4, top + 9), d.lineTo(b - 3, top)) : (d.moveTo(b - 4, top + 9), d.lineTo(a + 3, top)); d.stroke();
    // lichtmasker
    l.fillStyle = 'rgb(255,0,0)';
    for (const cx of [cx1, cx2]) { l.beginPath(); l.arc(cx, cy, (bot - top) * .3, 0, 7); l.fill(); }
    l.strokeStyle = 'rgb(255,0,0)'; l.lineWidth = 4; l.beginPath(); side > 0 ? (l.moveTo(a + 4, top + 9), l.lineTo(b - 3, top)) : (l.moveTo(b - 4, top + 9), l.lineTo(a + 3, top)); l.stroke();
    m.fillStyle = 'rgb(0,10,180)'; m.fillRect(a, top - 4, b - a, bot - top + 8);
  }
  // kentekenplaatvlak voor (donker kader; de plaat zelf is geometrie)
  // ---------- ACHTERKANT ----------
  const tY = Math.min(s.tailTop - .1, s.belt + .02), tH = .13;
  for (const side of [-1, 1]) {
    const x0 = side * (hw * .82 - .02), x1 = side * (hw * (s.kind === 'van' ? .6 : .42));
    const a = Math.min(fx(x0), fx(x1)), b = Math.max(fx(x0), fx(x1));
    rr(d, a, fyR(tY + tH / 2), b - a, fyR(tY - tH / 2) - fyR(tY + tH / 2), 6); d.fillStyle = 'rgba(120,10,14,1)'; d.fill();
    d.strokeStyle = 'rgba(30,8,10,1)'; d.lineWidth = 3; d.stroke();
    // LED-lijnen
    d.strokeStyle = 'rgba(255,60,60,1)'; d.lineWidth = 3;
    d.beginPath(); d.moveTo(a + 6, fyR(tY + .025)); d.lineTo(b - 6, fyR(tY + .025)); d.stroke();
    // achteruitrijlicht (wit) en knipper (oranje)
    const wx = side > 0 ? a + 8 : b - 26;
    d.fillStyle = 'rgba(230,232,236,1)'; d.fillRect(wx, fyR(tY - .02), 18, 7);
    d.fillStyle = 'rgba(220,120,30,1)'; d.fillRect(wx, fyR(tY - .045), 18, 6);
    l.fillStyle = 'rgb(0,255,0)'; l.fillRect(a + 3, fyR(tY + tH / 2) + 3, b - a - 6, fyR(tY - tH / 2) - fyR(tY + tH / 2) - 6);
    m.fillStyle = 'rgb(0,20,0)'; m.fillRect(a, fyR(tY + tH / 2), b - a, fyR(tY - tH / 2) - fyR(tY + tH / 2));
  }
  // lichtbalk tussen de achterlichten (modern) bij sedan/taxi
  if (s.kind === 'sedan') {
    d.fillStyle = 'rgba(110,8,12,1)'; d.fillRect(fx(-hw * .5), fyR(tY + .02), fx(hw * .5) - fx(-hw * .5), 6);
    l.fillStyle = 'rgb(0,200,0)'; l.fillRect(fx(-hw * .5), fyR(tY + .02), fx(hw * .5) - fx(-hw * .5), 6);
  }
  // achterbumper: zwarte diffusor en reflectoren
  d.fillStyle = 'rgba(20,21,23,1)'; d.fillRect(fx(-hw * .7), fyR(s.sill + .02), fx(hw * .7) - fx(-hw * .7), fyR(s.sill - .1) - fyR(s.sill + .02));
  for (const side of [-1, 1]) { d.fillStyle = 'rgba(150,10,10,1)'; d.fillRect(fx(side * hw * .78) - 12, fyR(s.sill + .12), 24, 5); }
  // achterruit (hatch/estate/van: grote ruit in de klep)
  if (s.kind === 'hatch' || s.kind === 'estate' || s.kind === 'van') {
    const top = s.H - .06, bot = Math.max(tY + tH / 2 + .05, s.tailTop + (s.kind === 'van' ? -.95 : -.0));
    const ww = hw * .78;
    rr(d, fx(-ww), fyR(top), fx(ww) - fx(-ww), fyR(bot) - fyR(top), 14); d.fillStyle = 'rgba(16,22,28,1)'; d.fill();
    m.fillStyle = 'rgb(0,12,0)'; m.fillRect(fx(-ww), fyR(top), fx(ww) - fx(-ww), fyR(bot) - fyR(top));
    // derde remlicht
    d.fillStyle = 'rgba(140,10,14,1)'; d.fillRect(fx(-.18), fyR(top + .015), fx(.18) - fx(-.18), 5);
    l.fillStyle = 'rgb(0,255,0)'; l.fillRect(fx(-.18), fyR(top + .015), fx(.18) - fx(-.18), 5);
  }
  // ---------- BOVENAANZICHT: voorruit, dak (zwart panoramadak bij sommige), achterruit ----------
  const roofF = zAt(s.roofF), roofR = zAt(s.roofR), cowl = zAt(s.cowl);
  // voorruit
  d.fillStyle = 'rgba(16,22,28,1)';
  d.beginPath(); d.moveTo(tx(-hw * .78), tz(roofF - .02)); d.lineTo(tx(hw * .78), tz(roofF - .02)); d.lineTo(tx(hw * .86), tz(cowl - .03)); d.lineTo(tx(-hw * .86), tz(cowl - .03)); d.closePath(); d.fill();
  m.fillStyle = 'rgb(0,12,0)'; m.beginPath(); m.moveTo(tx(-hw * .78), tz(roofF - .02)); m.lineTo(tx(hw * .78), tz(roofF - .02)); m.lineTo(tx(hw * .86), tz(cowl - .03)); m.lineTo(tx(-hw * .86), tz(cowl - .03)); m.closePath(); m.fill();
  // ruitenwisservak
  d.fillStyle = 'rgba(18,18,20,1)'; d.fillRect(tx(-hw * .9), tz(cowl + .02), tx(hw * .9) - tx(-hw * .9), tz(cowl - .04) - tz(cowl + .02));
  // achterruit (sedan/taxi/sport: hellende ruit tussen dak en kofferklep)
  if (s.kind === 'sedan') {
    const deck = zAt(s.bootLen + s.tail);
    d.fillStyle = 'rgba(16,22,28,1)'; d.fillRect(tx(-hw * .74), tz(roofR + .02), tx(hw * .74) - tx(-hw * .74), tz(deck + .06) - tz(roofR + .02));
    m.fillStyle = 'rgb(0,12,0)'; m.fillRect(tx(-hw * .74), tz(roofR + .02), tx(hw * .74) - tx(-hw * .74), tz(deck + .06) - tz(roofR + .02));
  }
  if (s.kind === 'hatch' || s.kind === 'estate') {
    d.fillStyle = 'rgba(16,22,28,1)'; d.fillRect(tx(-hw * .74), tz(roofR + .02), tx(hw * .74) - tx(-hw * .74), tz(zAt(s.tail + .02)) - tz(roofR + .02));
  }
  // panoramadak (zwart glas) bij taxi en een deel van de sedans
  if (s === SPECS.taxi) { d.fillStyle = 'rgba(14,18,22,1)'; d.fillRect(tx(-hw * .7), tz(roofF - .05), tx(hw * .7) - tx(-hw * .7), tz(roofR + .05) - tz(roofF - .05)); }
  // motorkapnaad
  d.strokeStyle = 'rgba(10,10,10,.7)'; d.lineWidth = 2;
  d.beginPath(); d.moveTo(tx(-hw * .9), tz(L / 2 - .12)); d.lineTo(tx(hw * .9), tz(L / 2 - .12)); d.stroke();
  const mk = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return {diffuse: mk(dc, true), lights: mk(lc, false), rm: mk(mc, false)};
}

/* ------------------------------------------------------------------ */
/* Lakmateriaal met detail-override en lampkanalen                     */
/* ------------------------------------------------------------------ */
function paintMaterial(atlas, color, opts = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    color, map: atlas.diffuse, roughnessMap: atlas.rm, metalnessMap: atlas.rm, roughness: 1, metalness: 1,
    clearcoat: opts.clearcoat ?? 1, clearcoatRoughness: .06, envMapIntensity: 1.0,
    emissive: 0xffffff, emissiveMap: atlas.lights,
  });
  const u = {headI: {value: .25}, tailI: {value: .35}, blinkI: {value: 0}};
  m.userData.u = u;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float headI;\nuniform float tailI;\nuniform float blinkI;')
      // detailatlas als override van de lakkleur (alpha = hoeveel override)
      .replace('#include <map_fragment>', `#ifdef USE_MAP\n vec4 dT = texture2D(map, vMapUv);\n diffuseColor.rgb = mix(diffuseColor.rgb, dT.rgb, dT.a);\n#endif`)
      .replace('#include <emissivemap_fragment>', `#ifdef USE_EMISSIVEMAP\n vec3 lM = texture2D(emissiveMap, vEmissiveMapUv).rgb;\n totalEmissiveRadiance = lM.r * vec3(1.0, .95, .86) * headI + lM.g * vec3(1.0, .05, .04) * tailI + lM.b * vec3(1.0, .45, .05) * blinkI;\n#endif`);
  };
  m.customProgramCacheKey = () => 'carpaint';
  return m;
}
// proxy zodat de bestaande game-code 'headMat.emissiveIntensity = x' kan blijven gebruiken
function lampProxy(u, key) { return {get emissiveIntensity() { return u[key].value; }, set emissiveIntensity(v) { u[key].value = v; }}; }
function glassPaneMat() {
  if (!shared.glassPanel) shared.glassPanel = new THREE.MeshPhysicalMaterial({color: 0x0b1117, roughness: .05, metalness: 0, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.35, transparent: true, opacity: .55});
  return shared.glassPanel;
}
function interiorMat(color = 0x1c1e21) {
  const k = 'int' + color;
  return shared[k] || (shared[k] = new THREE.MeshStandardMaterial({color, roughness: .92, metalness: 0, envMapIntensity: .25}));
}

/* ------------------------------------------------------------------ */
/* Panelen met draaipunt (deuren, kap, klep, ruiten, vakken)           */
/* ------------------------------------------------------------------ */
// Panelen: de omtrek staat in (t, y), t langs de auto vanaf het midden (-L/2..L/2) en y de hoogte
// boven de as. De dikte zit in de andere richting (x voor deuren/ruiten, z voor kap en klep). De vlakke
// UV's verwijzen rechtstreeks naar het zij- of bovenaanzicht in de gedeelde lak-atlas, zodat lak, naden
// en het donkere dorpelband precies doorlopen op de draaiende panelen (dezelfde atlas = zelfde materiaal).
const PANEL_SHELL = .026;
function sideUv(s, z, y) {
  const H = s.H * 1.02, L = s.L;
  return [Math.min(.999, Math.max(.001, (z + L / 2) / L)), Math.min(.495, Math.max(.001, y / H * .5))];
}
// vlakke UV's: per hoekpunt het aanzicht dat bij de richting van de normaal hoort (three.js-flipY meegerekend)
function paneUv(geo, s, mode) {
  const pos = geo.attributes.position, nrm = geo.attributes.normal, uv = new Float32Array(pos.count * 2);
  const H = s.H * 1.02, L = s.L, W = s.W;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ny = nrm.getY(i);
    if (mode === 'side') {
      // zijaanzicht (u 0-1 over de lengte, v 0-.5 over de hoogte), horizontale randen iets donkerder
      const u = Math.min(.999, Math.max(.001, (z + L / 2) / L));
      const v = Math.min(.495, Math.max(.001, ny > .8 ? .004 : ny < -.8 ? .09 : y / H * .5));
      uv[i * 2] = u; uv[i * 2 + 1] = v;
    } else if (mode === 'top') {
      // bovenaanzicht (u 0-.5 over de breedte, v .5-1 over de lengte)
      const u = Math.min(.499, Math.max(.001, (x / W + .5) * .5));
      const v = Math.min(.999, Math.max(.501, .5 + (z / L + .5) * .5));
      uv[i * 2] = u; uv[i * 2 + 1] = v;
    } else {
      // achteraanzicht (u .5-1 over de breedte, v .75-1 over de hoogte)
      const u = Math.min(.999, Math.max(.501, .5 + (x / W + .5) * .5));
      const v = Math.min(.999, Math.max(.751, .75 + Math.min(1, y / H) * .25));
      uv[i * 2] = u; uv[i * 2 + 1] = v;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}
// ruitpaneel langs de flank (tussen gordellijn en dakrand), met dezelfde UV's als het glas in de atlas
function windowGeo(s, z0, z1) {
  const segs = 6, P = [], U = [], I = [];
  for (let i = 0; i <= segs; i++) {
    const tt = lerp(z0, z1, i / segs), f = (tt + s.L / 2) / s.L;
    P.push(0, s.belt + .02, tt, 0, topLine(s, f) - .045, tt);
    const u = (tt + s.L / 2) / s.L;
    U.push(u, (s.belt + .02) / (s.H * 1.02) * .5, u, (topLine(s, f) - .045) / (s.H * 1.02) * .5);
  }
  for (let i = 0; i < segs; i++) { const a = i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I); g.computeVertexNormals();
  return g;
}
// deuren: de vaste breuklijnen van de deurnaden (t = z), zodat naad en draaiend blad exact samenvallen
export function doorEdges(s) {
  const zAt = f => f * s.L - s.L / 2;
  const split = zAt(lerp(s.glassR, s.glassF, .52));
  if (s.kind === 'van') return [zAt(.80), zAt(.51), zAt(.18)];
  if (s.kind === 'sports') return [zAt(s.glassF - .04), split];
  if (s.L < 3.8) return [zAt(s.glassF - .04), split, zAt(s.glassR + .1)];
  return [zAt(s.glassF - .04), split, zAt(s.glassR + .06)];
}
// draaiende bladen: sleutel + t-bereik (achter → voor)
function doorRanges(s) {
  const e = doorEdges(s);
  if (s.kind === 'sports') return [{key: 'doorFL', t0: e[0], t1: e[0] + s.L * .16}];
  return [{key: 'doorRL', t0: e[2] + .02, t1: e[1] - .02}, {key: 'doorFL', t0: e[1] + .02, t1: e[0] - .02}];
}

/* ------------------------------------------------------------------ */
/* Wielen                                                              */
const shared = {};
function wheelParts(r, width, style) {
  const key = `${r}_${width}_${style}`;
  if (shared[key]) return shared[key];
  // band: lathe-profiel (velgrand → wang → loopvlak → wang)
  const rim = r * .64, prof = [];
  const w2 = width / 2;
  const pts = [[rim * .98, -w2 * .82], [rim * 1.04, -w2 * .96], [r * .86, -w2], [r * .96, -w2 * .9], [r, -w2 * .7], [r, w2 * .7], [r * .96, w2 * .9], [r * .86, w2], [rim * 1.04, w2 * .96], [rim * .98, w2 * .82]];
  for (const [x, y] of pts) prof.push(new THREE.Vector2(x, y));
  const tire = new THREE.LatheGeometry(prof, 36);
  tire.rotateZ(Math.PI / 2); // as langs X
  // loopvlakgroeven via UV-strepen (bump in materiaal)
  const rimParts = [];
  // velgbed (diep) + rand
  const barrel = new THREE.CylinderGeometry(rim * .97, rim * .97, width * .78, 28, 1, true); barrel.rotateZ(Math.PI / 2);
  rimParts.push(barrel);
  const lip = new THREE.TorusGeometry(rim * .99, .012, 6, 32); lip.rotateY(Math.PI / 2); lip.translate(w2 * .8, 0, 0);
  rimParts.push(lip);
  // spaken
  const spokes = style === 'van' ? 6 : style === 'sport' ? 10 : 5;
  const hubR = rim * .24;
  for (let i = 0; i < spokes; i++) {
    const a = i / spokes * Math.PI * 2;
    const sw = style === 'sport' ? .028 : style === 'van' ? .055 : .06;
    const sp = new THREE.BoxGeometry(.03, rim - hubR, sw);
    sp.translate(w2 * .66, hubR + (rim - hubR) / 2, 0);
    // licht concaaf: spaak kantelt naar binnen
    sp.rotateZ(0); sp.rotateX(a);
    rimParts.push(sp);
    if (style !== 'van') { // dubbele spaak
      const sp2 = sp.clone(); sp2.rotateX(Math.PI / spokes * .28); rimParts.push(sp2);
    }
  }
  const hub = new THREE.CylinderGeometry(hubR, hubR * 1.1, .05, 16); hub.rotateZ(Math.PI / 2); hub.translate(w2 * .68, 0, 0);
  rimParts.push(hub);
  const cap = new THREE.CylinderGeometry(hubR * .5, hubR * .5, .02, 12); cap.rotateZ(Math.PI / 2); cap.translate(w2 * .7, 0, 0);
  rimParts.push(cap);
  const rimGeo = mergeGeometries(rimParts.map(g => { const gg = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(gg.attributes)) if (!['position', 'normal'].includes(k)) gg.deleteAttribute(k); return gg; }));
  // remschijf + klauw (draaien niet mee met de velg: zitten op de pivot)
  const disc = new THREE.CylinderGeometry(rim * .78, rim * .78, .025, 24); disc.rotateZ(Math.PI / 2); disc.translate(w2 * .2, 0, 0);
  const caliper = new THREE.BoxGeometry(.06, .12, .16); caliper.translate(w2 * .35, rim * .55, -rim * .25);
  // band-materiaal met loopvlak (canvas-bump)
  if (!shared.tireMat) {
    const c = canvas(64, 256), x = c.getContext('2d');
    x.fillStyle = '#808080'; x.fillRect(0, 0, 64, 256);
    for (let yy = 0; yy < 256; yy += 8) { x.fillStyle = '#303030'; x.fillRect(0, yy, 64, 3); }
    x.fillStyle = '#202020'; x.fillRect(18, 0, 4, 256); x.fillRect(42, 0, 4, 256);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
    shared.tireMat = new THREE.MeshStandardMaterial({color: 0x17181a, roughness: .92, metalness: 0, bumpMap: t, bumpScale: 1.2, envMapIntensity: .35});
    shared.rimMats = {
      alloy: new THREE.MeshStandardMaterial({color: 0xc4c8cc, roughness: .22, metalness: 1, envMapIntensity: 1.1}),
      dark: new THREE.MeshStandardMaterial({color: 0x2a2c30, roughness: .3, metalness: .85, envMapIntensity: 1}),
      steel: new THREE.MeshStandardMaterial({color: 0x8d9196, roughness: .45, metalness: .8, envMapIntensity: .8}),
    };
    shared.discMat = new THREE.MeshStandardMaterial({color: 0x56585c, roughness: .55, metalness: .9});
    shared.caliperMat = new THREE.MeshStandardMaterial({color: 0x404246, roughness: .5, metalness: .4});
  }
  shared[key] = {tire, rim: rimGeo, disc, caliper};
  return shared[key];
}
function makeWheel(parent, x, y, z, front, r, width, style, rimMat) {
  const pivot = new THREE.Group(); pivot.position.set(x, y, z); parent.add(pivot);
  const side = Math.sign(x) || 1;
  const holder = new THREE.Group(); holder.scale.x = side; pivot.add(holder); // velgvoorkant naar buiten
  const P = wheelParts(r, width, style);
  const disc = new THREE.Mesh(P.disc, shared.discMat); holder.add(disc);
  const cal = new THREE.Mesh(P.caliper, shared.caliperMat); holder.add(cal);
  const spin = new THREE.Group(); holder.add(spin);
  const tire = new THREE.Mesh(P.tire, shared.tireMat); tire.castShadow = true; spin.add(tire);
  const rim = new THREE.Mesh(P.rim, rimMat); spin.add(rim);
  return {pivot, spin, front};
}

/* ------------------------------------------------------------------ */
/* Kentekenplaten (NL: geel, taxi: blauw), spiegels, kleine onderdelen  */
/* ------------------------------------------------------------------ */
const plateMats = {yellow: [], blue: []};
function plateMaterial(kind = 'yellow') {
  const list = plateMats[kind];
  if (list.length < 14) {
    const L = 'BDFGHJKLNPRSTVXZ', r = n => Array.from({length: n}, () => L[Math.floor(Math.random() * L.length)]).join(''), d = n => Array.from({length: n}, () => Math.floor(Math.random() * 10)).join('');
    const fmts = [() => `${r(2)}-${d(3)}-${r(1)}`, () => `${d(1)}-${r(3)}-${d(2)}`, () => `${r(1)}-${d(3)}-${r(2)}`, () => `${r(3)}-${d(2)}-${r(1)}`, () => `${d(2)}-${r(3)}-${d(1)}`];
    const c = canvas(512, 112), x = c.getContext('2d');
    x.fillStyle = kind === 'blue' ? '#6fb4e8' : '#f2c300'; x.fillRect(0, 0, 512, 112);
    x.fillStyle = '#163f9c'; x.fillRect(0, 0, 56, 112);
    x.fillStyle = '#f2c300'; x.font = 'bold 30px Arial'; x.textAlign = 'center'; x.fillText('NL', 28, 96);
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; x.beginPath(); x.arc(28 + Math.cos(a) * 15, 36 + Math.sin(a) * 15, 2.4, 0, 7); x.fill(); }
    x.fillStyle = '#121212'; x.font = 'bold 78px "Arial Narrow", Arial, sans-serif'; x.textBaseline = 'middle';
    x.fillText(pick(fmts)(), 286, 60);
    x.strokeStyle = '#121212'; x.lineWidth = 5; x.strokeRect(3, 3, 506, 106);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    list.push(new THREE.MeshStandardMaterial({map: t, roughness: .35, metalness: .15, envMapIntensity: .7}));
  }
  return pick(list);
}
const plateGeo = new THREE.PlaneGeometry(.52, .114);
function mirrorGeo() {
  if (shared.mirror) return shared.mirror;
  const arm = new THREE.BoxGeometry(.08, .05, .1); arm.translate(.04, 0, 0);
  const housing = new THREE.SphereGeometry(.1, 12, 8); housing.scale(1.1, .62, .55); housing.translate(.14, .03, -.02);
  const g = mergeGeometries([arm.toNonIndexed(), housing.toNonIndexed()].map(gg => { for (const k of Object.keys(gg.attributes)) if (!['position', 'normal'].includes(k)) gg.deleteAttribute(k); return gg; }));
  return (shared.mirror = g);
}
function darkMat() { return shared.dark || (shared.dark = new THREE.MeshStandardMaterial({color: 0x18191b, roughness: .55, metalness: .1, envMapIntensity: .5})); }
function chromeMat() { return shared.chrome || (shared.chrome = new THREE.MeshStandardMaterial({color: 0xd8dadc, roughness: .12, metalness: 1, envMapIntensity: 1.2})); }
function linerMat() { return shared.liner || (shared.liner = new THREE.MeshStandardMaterial({color: 0x0d0d0e, roughness: .95, side: THREE.DoubleSide})); }

function archLiners(s) {
  const key = 'arch_' + s.L + s.r;
  if (shared[key]) return shared[key];
  const R = s.r + .06, parts = [];
  for (const az of [s.axF, s.axR]) {
    // half-cilinder (as langs X) over de bovenkant van het wiel
    const g = new THREE.CylinderGeometry(R, R, s.W * .8, 20, 1, true, 0, Math.PI);
    g.rotateZ(Math.PI / 2);
    g.translate(0, s.r, az);
    parts.push(g.toNonIndexed());
    // onderplaat (bodem tussen de wielen, donker)
  }
  const under = new THREE.PlaneGeometry(s.W * .86, s.L * .9); under.rotateX(Math.PI / 2); under.translate(0, s.sill - .06, 0);
  parts.push(under.toNonIndexed());
  for (const gg of parts) for (const k of Object.keys(gg.attributes)) if (!['position', 'normal'].includes(k)) gg.deleteAttribute(k);
  return (shared[key] = mergeGeometries(parts));
}

/* ------------------------------------------------------------------ */
/* Personenauto                                                        */
/* ------------------------------------------------------------------ */
function carAssets(type) {
  const k = 'car_' + type;
  if (shared[k]) return shared[k];
  const s = SPECS[type];
  const body = buildCarBody(s);
  const atlas = makeAtlas(s);
  return (shared[k] = {s, body, atlas, liners: archLiners(s)});
}
// ---- beweegbare panelen (deuren, kap, klep, ruiten, interieurvakken) ----
// Elk paneel: een scharniergroep (positie = draaipunt) met daarin het vlak. Alleen vehicle-panels.js
// wijzigt rotatie/hoogte; physics en besturing raken deze groepen nooit aan.
function partPivot(g, key, pos, axis, maxAngle) {
  const pivot = new THREE.Group();
  pivot.name = 'part:' + key;
  pivot.position.set(...pos);
  pivot.userData.part = key;
  pivot.userData.axis = axis;
  pivot.userData.max = maxAngle;
  g.add(pivot);
  return pivot;
}
function buildCar(type, color, opts) {
  const A = carAssets(type), s = A.s;
  const g = new THREE.Group();
  const paint = paintMaterial(A.atlas, color);
  const body = new THREE.Mesh(A.body, paint); body.castShadow = true; body.receiveShadow = true; g.add(body);
  g.add(new THREE.Mesh(A.liners, linerMat()));
  // spiegels
  const mz = s.L * s.cowl - s.L / 2 - .12, my = s.belt + .1;
  for (const sd of [-1, 1]) {
    const mm = new THREE.Mesh(mirrorGeo(), type === 'taxi' || opts.police ? darkMat() : paint);
    mm.position.set(sd * (halfWidth(s, s.cowl) * .93), my, mz); mm.scale.x = sd; mm.castShadow = true; g.add(mm);
  }
  // kentekens
  const pm = plateMaterial(type === 'taxi' ? 'blue' : 'yellow');
  const pf = new THREE.Mesh(plateGeo, pm); pf.position.set(0, s.sill + .12, s.L / 2 + .012); g.add(pf);
  const pr = new THREE.Mesh(plateGeo, pm); pr.position.set(0, Math.max(s.sill + .25, s.belt - .22), -s.L / 2 - .012); pr.rotation.y = Math.PI; g.add(pr);
  // ruitenwissers
  const wy = topLine(s, s.cowl) + .015, wz = s.L * s.cowl - s.L / 2 - .04;
  for (const wx of [-.25, .35]) {
    const wiper = new THREE.Mesh(shared.wiper || (shared.wiper = new THREE.BoxGeometry(.5, .012, .014)), darkMat());
    wiper.position.set(wx, wy, wz); wiper.rotation.y = .12; g.add(wiper);
  }
  // dakrails bij stationwagon/SUV
  if (s.kind === 'estate') {
    for (const sd of [-1, 1]) {
      const len = s.L * (s.roofF - s.roofR) * .95;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(.035, .04, len), chromeMat());
      rail.position.set(sd * halfWidth(s, .4) * .74, s.H + .005, s.L * (s.roofF + s.roofR) / 2 - s.L / 2); g.add(rail);
    }
  }
  // wielen
  const wheels = [], style = type === 'sports' ? 'sport' : 'std';
  const rimMat = type === 'sports' || opts.police ? (shared.rimMats?.dark || 'dark') : pick(['alloy', 'alloy', 'dark', 'steel']);
  wheelParts(s.r, s.r * .64, style);
  const rm = typeof rimMat === 'string' ? shared.rimMats[rimMat] : (rimMat || shared.rimMats.alloy);
  const track = s.W / 2 - s.r * .32 - .03;
  for (const [wx, wz, front] of [[-track, s.axF, true], [track, s.axF, true], [-track, s.axR, false], [track, s.axR, false]]) wheels.push(makeWheel(g, wx, s.r, wz, front, s.r, s.r * .64, style, rm));
  const panels = buildPanels(g, s, A, type, color);
  // taxi: daklicht
  if (type === 'taxi') g.add(taxiSign(s));
  let lightbar = null;
  if (opts.police) lightbar = policeKit(g, s);
  const u = paint.userData.u;
  g.userData.parts = {wheels, headMat: lampProxy(u, 'headI'), tailMat: lampProxy(u, 'tailI'), blink: lampProxy(u, 'blinkI'), lightbar, cabZ: 0, wheelR: s.r, paint, panels, panelKind: 'car', spec: s};
  snapPanels(g.userData.parts, null);
  return g;
}
function buildPanels(g, s, A, type) {
  const panels = {};
  const hwMid = s.W / 2 - .012;
  const paint = A.paintMat || (A.paintMat = paintMaterial(A.atlas, 0xffffff));
  // ---- deuren (voor de derde stijl; achter bij 4/5-deurs) ----
  const edges = doorEdges(s);
  const ranges = doorRanges(s);
  const four = type !== 'sports';
  for (const r of ranges) {
    const rear = r.key === 'doorRL';
    if (rear && !four) continue;
    const z0 = rear ? edges[2] + .02 : edges[1] + .02, z1 = rear ? edges[1] - .02 : edges[0] - .02;
    for (const side of [1, -1]) {
      const key = rear ? (side > 0 ? 'doorRL' : 'doorRR') : (side > 0 ? 'doorFL' : 'doorFR');
      const fh = halfWidth(s, (z1 + s.L / 2) / s.L);
      const hinge = [side * (fh - .012), s.belt - .05, z1];
      const pivot = partPivot(g, key, hinge, 'y', side > 0 ? (rear ? 1.15 : 1.22) : -(rear ? 1.15 : 1.22));
      const topY = s.belt - .005, botY = s.sill + .015;
      // omtrek in paneelruimte: t vanaf het anker (voorste rand), y boven de as; y eerst
      const outline = [[0, botY], [0, topY]];
      for (let i = 1; i <= 6; i++) { const tt = lerp(z1, z0, i / 6); outline.push([tt - z1, topY]); }
      outline.push([z0 - z1, botY]);
      outline.push([0, botY]);
      const geo = panelGeometry(outline, PANEL_SHELL, (tt, yy) => sideUv(s, z1 + tt, yy));
      // van (t,y) naar het vlak: lengte-as -> z, hoogte -> y, dikte -> x, anker op de deurnaad
      geo.rotateY(-Math.PI / 2);
      geo.translate(side * hwMid, 0, z1 - s.L / 2);
      const mesh = new THREE.Mesh(geo, paint);
      mesh.castShadow = false; mesh.receiveShadow = true; pivot.add(mesh);
      panels[key] = {pivot, kind: 'door', open: 0};
    }
  }
  // ---- motorkap ----
  {
    const zh = s.L * s.cowl - s.L / 2 + .03, nose = s.L / 2 - .012;
    const hy = topLine(s, s.cowl) - .015;
    const pivot = partPivot(g, 'hood', [0, hy, zh], 'x', .8);
    const segs = 8, P = [], I = [];
    for (let i = 0; i <= segs; i++) {
      const z = lerp(nose, zh, i / segs), f = (z + s.L / 2) / s.L;
      const xw = halfWidth(s, f) * .84, y = topLine(s, f) - hy + .008;
      P.push(-xw, y, z - zh, xw, y, z - zh);
    }
    for (let i = 0; i < segs; i++) { const a = i * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setIndex(I); geo.computeVertexNormals();
    paneUv(geo, s, 'top');
    pivot.add(new THREE.Mesh(geo, paint));
    panels.hood = {pivot, kind: 'hood', open: 0};
  }
  // ---- kofferklep ----
  {
    const lidOnly = s.kind === 'sedan';
    const hingeY = lidOnly ? Math.min(s.tailTop, s.H) - .03 : (s.trunkHinge || s.H) - .02;
    const zBack = -s.L / 2 + .012;
    const pivot = partPivot(g, 'trunk', [0, hingeY, zBack], 'x', lidOnly ? 1.0 : 1.45);
    const hw = s.W / 2 * (lidOnly ? .84 : .9);
    const len = lidOnly ? Math.max(.2, (s.belt - hingeY) * 1.5) : Math.max(.3, (s.H - hingeY) * .92);
    const h = lidOnly ? -.02 : .06;
    const geo = new THREE.BoxGeometry(hw * 2, .026, len);
    paneUv(geo, s, lidOnly ? 'top' : 'rear');
    const plate = new THREE.Mesh(geo, paint);
    plate.rotation.x = 0;
    plate.position.set(0, h, len / 2);
    plate.castShadow = true; plate.receiveShadow = true;
    pivot.add(plate);
    if (!lidOnly) {  // achterruit in de klep, beweegt mee
      const glass = new THREE.Mesh(windowGeo(s, zBack + len * .3, zBack + len * .98), glassPaneMat());
      glass.rotation.y = Math.PI; glass.position.set(0, .03, 0); glass.userData.glass = true; pivot.add(glass);
    }
    panels.trunk = {pivot, kind: 'trunk', open: 0};
  }
  // ---- zijruiten (een per deur; glijden verticaal in de deur) ----
  for (const r of ranges) {
    const rear = r.key === 'doorRL';
    if (rear && !four) continue;
    const z0 = rear ? edges[2] + .05 : edges[1] + .05, z1 = rear ? edges[1] - .05 : edges[0] - .05;
    for (const side of [1, -1]) {
      const key = rear ? (side > 0 ? 'windowRL' : 'windowRR') : (side > 0 ? 'windowFL' : 'windowFR');
      const fh = halfWidth(s, (z1 + s.L / 2) / s.L) * .955;
      const pivot = partPivot(g, key, [side * (fh - .03), s.belt + .03, 0], 'y', .02);
      const geo = windowGeo(s, z0, z1);
      if (side < 0) { geo.scale(-1, 1, 1); geo.index.array.reverse(); geo.computeVertexNormals(); }
      const glass = new THREE.Mesh(geo, glassPaneMat());
      glass.userData.glass = true;
      glass.castShadow = false;
      pivot.add(glass);
      panels[key] = {pivot, kind: 'window', open: 0, drop: .4, baseY: pivot.position.y};
    }
  }
  buildInterior(g, s, panels);
  return panels;
}
function buildInterior(g, s, panels) {
  const seatMat = interiorMat(0x24262a), dashMat = interiorMat(0x17181a);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(s.W * .84, .06, s.L * .62), seatMat);
  floor.position.set(0, s.sill + .08, 0); g.add(floor);
  for (const side of [1, -1]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(.5, .12, .52), seatMat);
    seat.position.set(side * s.W * .24, s.belt - .18, s.L * .12); g.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(.5, .52, .12), seatMat);
    back.position.set(side * s.W * .24, s.belt + .1, s.L * .12 - .3); back.rotation.x = .14; g.add(back);
  }
  if (s.L > 3.7) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(s.W * .78, .12, .46), seatMat);
    bench.position.set(0, s.belt - .2, -s.L * .17); g.add(bench);
    const bb = new THREE.Mesh(new THREE.BoxGeometry(s.W * .78, .42, .1), seatMat);
    bb.position.set(0, s.belt + .02, -s.L * .17 - .26); g.add(bb);
  }
  const dash = new THREE.Mesh(new THREE.BoxGeometry(s.W * .88, .16, .34), dashMat);
  dash.position.set(0, s.belt - .08, s.L * .3); g.add(dash);
  const sw = new THREE.Mesh(new THREE.TorusGeometry(.16, .022, 6, 16), dashMat);
  sw.position.set(-s.W * .27, s.belt + .06, s.L * .24); sw.rotation.x = -.35; g.add(sw);
  const boxCol = new THREE.Mesh(new THREE.BoxGeometry(.24, .16, .6), dashMat);
  boxCol.position.set(0, s.belt - .2, s.L * .08); g.add(boxCol);
  // handschoenenkastje in het dashboard, met een klepje dat opent
  const glPos = [s.W * .24, s.belt - .09, s.L * .3 + .17];
  const pocket = new THREE.Mesh(new THREE.BoxGeometry(.42, .19, .05), interiorMat(0x0d0e10));
  pocket.position.set(...glPos); g.add(pocket);
  const gb = partPivot(g, 'glovebox', [glPos[0] + .2, glPos[1] + .09, glPos[2]], 'z', -1.9);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(.4, .18, .018), dashMat);
  lid.position.set(-.2, -.09, 0); gb.add(lid);
  panels.glovebox = {pivot: gb, kind: 'compartment', open: 0};
  // middenconsole met een deksel dat achterover klapt
  const cPos = [0, s.belt - .12, s.L * .08];
  const cb = partPivot(g, 'consoleLid', [0, cPos[1] + .05, cPos[2] + .25], 'x', 1.2);
  const cl = new THREE.Mesh(new THREE.BoxGeometry(.24, .02, .5), dashMat);
  cl.position.set(0, 0, -.25); cb.add(cl);
  panels.consoleLid = {pivot: cb, kind: 'compartment', open: 0};
}
function taxiSign(s) {
  if (!shared.taxiSign) {
    const c = canvas(256, 64), x = c.getContext('2d');
    x.fillStyle = '#f4f4f0'; x.fillRect(0, 0, 256, 64); x.fillStyle = '#1a1a1a'; x.font = 'bold 44px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('TAXI', 128, 34);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.BoxGeometry(.62, .17, .2);
    shared.taxiSign = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .35, roughness: .4}));
  }
  const m = shared.taxiSign.clone(); m.rotation.y = Math.PI / 2; m.position.set(0, s.H + .09, s.L * (s.roofF * .4 + s.roofR * .6) - s.L / 2); return m;
}
// Nederlandse politiestriping (Battenburg blauw/geel-oranje) en lichtbalk
function policeKit(g, s) {
  if (!shared.policeTex) {
    const c = canvas(1024, 128), x = c.getContext('2d');
    // blauw/wit blokpatroon met oranje-gele bies
    for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? '#f4f6f8' : '#1c3f94'; x.fillRect(i * 64, 20, 64, 88); }
    x.fillStyle = '#f39200'; x.fillRect(0, 0, 1024, 20); x.fillRect(0, 108, 1024, 20);
    x.fillStyle = '#1c3f94'; x.font = 'bold 54px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#f4f6f8'; x.fillRect(360, 20, 300, 88); x.fillStyle = '#1c3f94'; x.fillText('POLITIE', 510, 66);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    shared.policeTex = new THREE.MeshStandardMaterial({map: t, roughness: .3, metalness: .1, envMapIntensity: .8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, transparent: false});
  }
  // striping als dunne strook die de flank volgt
  for (const sd of [-1, 1]) {
    const z0 = -s.L / 2 + .25, z1 = s.L / 2 - .3, n = 24, P = [], U = [];
    for (let i = 0; i <= n; i++) {
      const z = lerp(z0, z1, i / n), f = (z + s.L / 2) / s.L, hw = halfWidth(s, f) * (1 - Math.pow((.62 - .45) / .55, 2) * .06) + .004;
      const y0 = lerp(bottomLine(s, f), s.belt, .38), y1 = lerp(bottomLine(s, f), s.belt, .82);
      P.push(sd * hw, y0, z, sd * hw, y1, z); U.push(i / n, 0, i / n, 1);
    }
    const idx = [];
    for (let i = 0; i < n; i++) { const a = i * 2; sd > 0 ? idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) : idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    // wielkasten uitsparen: alleen tussen de wielen (verticale strook boven de wielen is hoog genoeg)
    g.add(new THREE.Mesh(geo, shared.policeTex));
  }
  const lightbar = new THREE.Group(); lightbar.position.set(0, s.H + .06, s.L * ((s.roofF + s.roofR) / 2 + .05) - s.L / 2); g.add(lightbar);
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.2, .08, .32), darkMat()); lightbar.add(base);
  const redM = new THREE.MeshStandardMaterial({color: 0x1a3aff, emissive: 0x1a3aff, emissiveIntensity: .3, transparent: true, opacity: .85, roughness: .2});
  const blueM = new THREE.MeshStandardMaterial({color: 0x2266ff, emissive: 0x2266ff, emissiveIntensity: .3, transparent: true, opacity: .85, roughness: .2});
  const l1 = new THREE.Mesh(new THREE.BoxGeometry(.52, .1, .28), redM); l1.position.set(-.31, .08, 0); lightbar.add(l1);
  const l2 = new THREE.Mesh(new THREE.BoxGeometry(.52, .1, .28), blueM); l2.position.set(.31, .08, 0); lightbar.add(l2);
  // gloed rond de zwaailichten (additief, zichtbaar bij daglicht)
  const glowGeo = new THREE.SphereGeometry(.42, 10, 8);
  const mkGlow = (x, c) => { const m = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({color: c, transparent: true, opacity: .04, blending: THREE.AdditiveBlending, depthWrite: false})); m.position.set(x, .08, 0); m.scale.set(1, .45, .8); lightbar.add(m); return m; };
  lightbar.userData = {redM, blueM, glowR: mkGlow(-.31, 0x2a4cff), glowB: mkGlow(.31, 0x3d7bff)};
  return lightbar;
}

/* ------------------------------------------------------------------ */
/* Bestelbus, bakwagen, stadsbus                                       */
/* ------------------------------------------------------------------ */
function boxBody(w, h, l, r = .06) {
  // afgeronde doos (rounded box) als laadbak/busromp
  const shape = new THREE.Shape(), hw = w / 2;
  shape.moveTo(-hw + r, 0); shape.lineTo(hw - r, 0); shape.quadraticCurveTo(hw, 0, hw, r); shape.lineTo(hw, h - r); shape.quadraticCurveTo(hw, h, hw - r, h);
  shape.lineTo(-hw + r, h); shape.quadraticCurveTo(-hw, h, -hw, h - r); shape.lineTo(-hw, r); shape.quadraticCurveTo(-hw, 0, -hw + r, 0);
  const g = new THREE.ExtrudeGeometry(shape, {depth: l, bevelEnabled: true, bevelThickness: r, bevelSize: r * .6, bevelSegments: 3, curveSegments: 4});
  g.translate(0, 0, -l / 2);
  return g;
}
function sideTexture(w, h, draw) {
  const c = canvas(w, h); draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function buildTruck(color) {
  const s = SPECS.truck, g = new THREE.Group();
  const cabL = 2.1, cabH = 2.75, boxL = s.L - cabL - .25, boxH = 2.6;
  // cabine: afgeronde cabover met hellende voorkant
  const cabMat = new THREE.MeshPhysicalMaterial({color, roughness: .35, metalness: .3, clearcoat: .8, clearcoatRoughness: .1, envMapIntensity: .9});
  const cab = new THREE.Mesh(boxBody(s.W, cabH - .6, cabL, .12), cabMat); cab.position.set(0, .7, s.L / 2 - cabL / 2); cab.castShadow = true; g.add(cab);
  // voorruit + zijruiten
  const glass = glassMat();
  const ws = new THREE.Mesh(new THREE.PlaneGeometry(s.W * .9, 1.0), glass); ws.position.set(0, 2.25, s.L / 2 + .07); ws.rotation.x = -.08; g.add(ws);
  for (const sd of [-1, 1]) { const sw = new THREE.Mesh(new THREE.PlaneGeometry(1.0, .85), glass); sw.position.set(sd * (s.W / 2 + .065), 2.2, s.L / 2 - .75); sw.rotation.y = sd * Math.PI / 2; g.add(sw); }
  // grille/bumper/koplampen
  const grille = new THREE.Mesh(new THREE.BoxGeometry(s.W * .7, .7, .05), darkMat()); grille.position.set(0, 1.25, s.L / 2 + .09); g.add(grille);
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(s.W, .35, .25), darkMat()); bumper.position.set(0, .62, s.L / 2 - .02); g.add(bumper);
  const headM = new THREE.MeshStandardMaterial({color: 0xf0f2f4, emissive: 0xfff2d8, emissiveIntensity: .25, roughness: .1});
  for (const sd of [-1, 1]) { const hl = new THREE.Mesh(new THREE.BoxGeometry(.38, .16, .05), headM); hl.position.set(sd * (s.W / 2 - .3), .85, s.L / 2 + .11); g.add(hl); }
  // laadbak met merk
  const tex = sideTexture(1024, 256, (x, w, h) => {
    x.fillStyle = '#eef0f2'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 32) { x.fillStyle = 'rgba(0,0,0,.06)'; x.fillRect(i, 0, 2, h); }
    x.fillStyle = pick(['#1d4e9a', '#b4262c', '#1e6b3b', '#20242a']); x.fillRect(0, h * .62, w, h * .2);
    x.fillStyle = '#20242a'; x.font = 'bold 86px Arial'; x.fillText(pick(['Van Dijk Transport', 'Maasvlakte Logistiek', 'De Vries Koeltransport', 'Havenbedrijf Bouw']), 40, h * .45);
  });
  const boxMat = new THREE.MeshStandardMaterial({map: tex, roughness: .5, metalness: .1, envMapIntensity: .7});
  const box = new THREE.Mesh(new THREE.BoxGeometry(s.W + .04, boxH, boxL), [boxMat, boxMat, new THREE.MeshStandardMaterial({color: 0xe8eaec, roughness: .5}), darkMat(), new THREE.MeshStandardMaterial({color: 0xdfe2e5, roughness: .5}), new THREE.MeshStandardMaterial({color: 0xdfe2e5, roughness: .5})]);
  box.position.set(0, .95 + boxH / 2, -s.L / 2 + boxL / 2 + .1); box.castShadow = true; box.receiveShadow = true; g.add(box);
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(s.W * .7, .3, s.L - .4), darkMat()); chassis.position.set(0, .72, -.1); g.add(chassis);
  // achterlichten
  const tailM = new THREE.MeshStandardMaterial({color: 0x7a0a0e, emissive: 0xff1a10, emissiveIntensity: .35});
  for (const sd of [-1, 1]) { const tl = new THREE.Mesh(new THREE.BoxGeometry(.3, .12, .04), tailM); tl.position.set(sd * (s.W / 2 - .25), .82, -s.L / 2 + .08); g.add(tl); }
  const pr = new THREE.Mesh(plateGeo, plateMaterial()); pr.position.set(0, .8, -s.L / 2 + .07); pr.rotation.y = Math.PI; g.add(pr);
  const pf = new THREE.Mesh(plateGeo, plateMaterial()); pf.position.set(0, .48, s.L / 2 + .11); g.add(pf);
  for (const sd of [-1, 1]) { const mm = new THREE.Mesh(new THREE.BoxGeometry(.06, .4, .2), darkMat()); mm.position.set(sd * (s.W / 2 + .22), 2.1, s.L / 2 - .25); g.add(mm); }
  const wheels = [];
  wheelParts(s.r, .32, 'van');
  for (const [wx, wz, front] of [[-1, s.L / 2 - 1.25, true], [1, s.L / 2 - 1.25, true], [-1, s.L / 2 - 1.25 - s.wb, false], [1, s.L / 2 - 1.25 - s.wb, false]])
    wheels.push(makeWheel(g, wx * (s.W / 2 - .2), s.r, wz, front, s.r, .32, 'van', shared.rimMats.steel));
  g.userData.parts = {wheels, headMat: headM, tailMat: tailM, lightbar: null, cabZ: 2.2, wheelR: s.r};
  return g;
}
function buildBus() {
  const s = SPECS.bus, g = new THREE.Group();
  const tex = sideTexture(2048, 256, (x, w, h) => {
    // wit met donkere ruitband en rode accentlijn (stadsvervoer)
    x.fillStyle = '#eef0f1'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#16191d'; x.fillRect(0, h * .08, w, h * .52);
    for (let i = 0; i < 9; i++) { x.fillStyle = '#2b3138'; x.fillRect(80 + i * 215, h * .1, 8, h * .48); }
    // deuren
    for (const dx of [.12, .5, .84]) { x.fillStyle = '#1b1f24'; x.fillRect(w * dx, h * .08, 150, h * .9); x.fillStyle = '#c9ccd0'; x.fillRect(w * dx + 72, h * .08, 6, h * .9); }
    x.fillStyle = '#d4202a'; x.fillRect(0, h * .66, w, h * .06);
    x.fillStyle = '#20242a'; x.font = 'bold 40px Arial'; x.fillText('Lijn 32  ·  Centraal Station', w * .25, h * .86);
  });
  const sideMat = new THREE.MeshStandardMaterial({map: tex, roughness: .35, metalness: .1, envMapIntensity: .9});
  const endMat = new THREE.MeshStandardMaterial({color: 0xeef0f1, roughness: .4, envMapIntensity: .8});
  const roof = new THREE.MeshStandardMaterial({color: 0xdfe2e5, roughness: .5});
  const body = new THREE.Mesh(new THREE.BoxGeometry(s.W, s.H - .3, s.L), [sideMat, sideMat, roof, darkMat(), endMat, endMat]);
  body.position.y = .3 + (s.H - .3) / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
  // voorruit en bestemmingsdisplay
  const glass = glassMat();
  const ws = new THREE.Mesh(new THREE.PlaneGeometry(s.W * .92, 1.7), glass); ws.position.set(0, 1.85, s.L / 2 + .01); g.add(ws);
  const dispT = sideTexture(512, 64, (x, w, h) => { x.fillStyle = '#0a0a0a'; x.fillRect(0, 0, w, h); x.fillStyle = '#ffb21e'; x.font = 'bold 44px monospace'; x.textBaseline = 'middle'; x.fillText('32  Centraal', 16, 34); });
  const disp = new THREE.Mesh(new THREE.PlaneGeometry(s.W * .8, .26), new THREE.MeshStandardMaterial({map: dispT, emissive: 0xffffff, emissiveMap: dispT, emissiveIntensity: .8}));
  disp.position.set(0, 2.85, s.L / 2 + .02); g.add(disp);
  const headM = new THREE.MeshStandardMaterial({color: 0xf0f2f4, emissive: 0xfff2d8, emissiveIntensity: .25, roughness: .1});
  const tailM = new THREE.MeshStandardMaterial({color: 0x7a0a0e, emissive: 0xff1a10, emissiveIntensity: .35});
  for (const sd of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(.4, .14, .04), headM); hl.position.set(sd * (s.W / 2 - .32), .72, s.L / 2 + .02); g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(.18, .5, .04), tailM); tl.position.set(sd * (s.W / 2 - .15), 1.0, -s.L / 2 - .02); g.add(tl);
  }
  const pr = new THREE.Mesh(plateGeo, plateMaterial()); pr.position.set(0, .7, -s.L / 2 - .02); pr.rotation.y = Math.PI; g.add(pr);
  const wheels = [];
  wheelParts(s.r, .32, 'van');
  const fz = s.L / 2 - 2.7, rz = fz - s.wb;
  for (const [wx, wz, front] of [[-1, fz, true], [1, fz, true], [-1, rz, false], [1, rz, false]]) wheels.push(makeWheel(g, wx * (s.W / 2 - .25), s.r, wz, front, s.r, .32, 'van', shared.rimMats.steel));
  g.userData.parts = {wheels, headMat: headM, tailMat: tailM, lightbar: null, cabZ: 4.5, wheelR: s.r};
  return g;
}
function glassMat() { return shared.glass || (shared.glass = new THREE.MeshPhysicalMaterial({color: 0x10161c, roughness: .04, metalness: 0, clearcoat: 1, envMapIntensity: 1.3})); }

/* ------------------------------------------------------------------ */
/* Publiek                                                             */
/* ------------------------------------------------------------------ */
export function makeVehicleModel(type, color, opts = {}) {
  if (type === 'truck') return buildTruck(color ?? 0xe8eaec);
  if (type === 'bus') return buildBus();
  if (!SPECS[type] || SPECS[type].kind === 'truck') type = 'hatch';
  return buildCar(type, color ?? pick(PAINTS), opts);
}
export function randomTrafficType() {
  return pick(['hatch', 'hatch', 'hatch', 'compact', 'compact', 'sedan', 'sedan', 'estate', 'estate', 'suv', 'suv', 'suv', 'taxi', 'van', 'van', 'truck', 'bus']);
}
export function randomParkedType() {
  return pick(['hatch', 'hatch', 'hatch', 'compact', 'compact', 'compact', 'sedan', 'estate', 'estate', 'suv', 'suv', 'van']);
}
export function randomPaint() { return pick(PAINTS); }
// voorladen (bouwt geometrie en atlassen, zodat het eerste spawnen niet hapert)
export function prewarmVehicles() { for (const t of ['compact', 'hatch', 'sedan', 'estate', 'suv', 'taxi', 'sports', 'van']) carAssets(t); wheelParts(.33, .21, 'std'); }
