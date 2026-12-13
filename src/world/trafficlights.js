// Nederlandse verkeerslichten: donkergrijze paal, driekleurenlantaarn (rood boven, geel midden,
// groen onder, lens 200 mm) met zwart achterbord met witte rand en kappen, een fietslicht met
// fietssymbool eronder en een voetgangerslicht (rood/groen poppetje) met gele drukknopkast.
// Echt werkende regeling: twee assen (x / z), groen -> geel -> alles rood, per kruispunt een offset.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const STOP_LINE = 12.5;   // afstand stopstreep tot kruispuntmidden
const LATERAL = 9.0;      // afstand paal tot wegmidden van de naderende rijbaan
const CYCLE = 29, G_LEN = 10, Y_LEN = 2.5, R_CLEAR = 2;
const COL = { red: 0xff2a1a, yellow: 0xffa800, green: 0x20ff6a };

const junctions = new Map(); // "x,z" -> {x,z,off,state:{x,z},axes:{x:{...mats},z:{...}},group}
let scene = null, matBody = null, matWhite = null, matPole = null, matYellow = null;
let bikeTex = null, pedRedTex = null, pedGreenTex = null;

function tintGeo(g, hex) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const box = (w, h, d, x, y, z, hex) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return tintGeo(g, hex); };
const cyl = (r, h, x, y, z, hex, seg = 8) => { const g = new THREE.CylinderGeometry(r, r, h, seg); g.translate(x, y, z); return tintGeo(g, hex); };
function mergeList(list) {
  const clean = list.map(g => {
    g = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    return g;
  });
  return mergeGeometries(clean, false);
}
function canvasTex(draw) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#000'; x.strokeStyle = '#000'; x.lineCap = 'round'; x.lineJoin = 'round';
  draw(x);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function makeTextures() {
  // fiets (zijaanzicht) - zwart op wit; de lensmateriaalkleur kleurt het witte deel
  bikeTex = canvasTex(x => {
    x.lineWidth = 7;
    for (const cx of [38, 90]) { x.beginPath(); x.arc(cx, 82, 21, 0, Math.PI * 2); x.stroke(); }
    x.beginPath(); x.moveTo(38, 82); x.lineTo(58, 52); x.lineTo(84, 52); x.lineTo(90, 82); x.moveTo(58, 52); x.lineTo(66, 82); x.lineTo(38, 82); x.stroke();
    x.beginPath(); x.moveTo(84, 52); x.lineTo(80, 38); x.lineTo(94, 38); x.stroke();
    x.beginPath(); x.moveTo(52, 46); x.lineTo(66, 46); x.stroke();
  });
  const person = (walk) => canvasTex(x => {
    x.beginPath(); x.arc(64, 22, 10, 0, Math.PI * 2); x.fill();
    x.lineWidth = 12;
    x.beginPath(); x.moveTo(64, 36); x.lineTo(64, 78); x.stroke();
    x.lineWidth = 9;
    if (walk) { // lopend
      x.beginPath(); x.moveTo(64, 78); x.lineTo(46, 118); x.moveTo(64, 78); x.lineTo(84, 116); x.moveTo(64, 44); x.lineTo(46, 70); x.moveTo(64, 44); x.lineTo(84, 66); x.stroke();
    } else {    // staand
      x.beginPath(); x.moveTo(64, 78); x.lineTo(54, 118); x.moveTo(64, 78); x.lineTo(74, 118); x.moveTo(64, 44); x.lineTo(50, 78); x.moveTo(64, 44); x.lineTo(78, 78); x.stroke();
    }
  });
  pedRedTex = person(false); pedGreenTex = person(true);
}
function lensMat(color, map) {
  const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: .02, roughness: .25, metalness: 0 });
  if (map) { m.map = map; m.emissiveMap = map; }
  m.userData.base = new THREE.Color(color);
  return m;
}

// Bouwt één lantaarnpaal met alle koppen lokaal (kijkrichting = +z) en geeft statische + lens-geometrie.
function buildPole(axisMats, ped) {
  const body = [], lens = { main: { red: [], yellow: [], green: [] }, bike: { red: [], yellow: [], green: [] }, ped: { red: [], green: [] } };
  const PX = 0;
  // paal 3,6 m, donkergrijs, met voet en kapje
  body.push(cyl(.065, 3.6, PX, 1.8, 0, 0x34383b), cyl(.1, .5, PX, .25, 0, 0x2a2d30), cyl(.07, .06, PX, 3.63, 0, 0x2a2d30));
  // hoofd-lantaarn: zwart huis met achterbord (zwart, witte rand) op 2,35-3,45 m
  const hy = 2.95, hz = .16;
  body.push(box(.34, 1.0, .22, PX, hy, hz, 0x121416));
  body.push(box(.6, 1.3, .03, PX, hy, hz - .115, 0x121416));
  const bw = .045, bwidth = .6, bh = 1.3, bz = hz - .09;
  body.push(box(bwidth, bw, .035, PX, hy + bh / 2 - bw / 2, bz, 0xf1f1ee), box(bwidth, bw, .035, PX, hy - bh / 2 + bw / 2, bz, 0xf1f1ee));
  body.push(box(bw, bh, .035, PX - bwidth / 2 + bw / 2, hy, bz, 0xf1f1ee), box(bw, bh, .035, PX + bwidth / 2 - bw / 2, hy, bz, 0xf1f1ee));
  body.push(box(.12, .1, .12, PX, 2.3, 0, 0x2a2d30)); // bevestiging aan paal
  const ys = { red: hy + .32, yellow: hy, green: hy - .32 };
  for (const k of ['red', 'yellow', 'green']) {
    const g = new THREE.CircleGeometry(.1, 20); g.translate(PX, ys[k], hz + .112); lens.main[k].push(g);
    // kap (zonnekap): halve cilinder + plaatje erboven
    const v = new THREE.CylinderGeometry(.13, .13, .17, 12, 1, true, -Math.PI / 2, Math.PI); v.rotateX(Math.PI / 2); v.translate(PX, ys[k], hz + .2); body.push(tintGeo(v, 0x121416));
    body.push(box(.27, .02, .2, PX, ys[k] + .125, hz + .2, 0x121416));
  }
  // fietslicht: kleiner huis, 1,9-2,3 m, naast/onder de hoofdlantaarn
  const by = 2.1, bz2 = .12;
  body.push(box(.2, .56, .14, PX, by, bz2, 0x121416), box(.3, .66, .025, PX, by, bz2 - .08, 0x121416));
  body.push(box(.3, .02, .03, PX, by + .33, bz2 - .06, 0xf1f1ee), box(.3, .02, .03, PX, by - .33, bz2 - .06, 0xf1f1ee));
  const bys = { red: by + .18, yellow: by, green: by - .18 };
  for (const k of ['red', 'yellow', 'green']) {
    const g = new THREE.CircleGeometry(.07, 16); g.translate(PX, bys[k], bz2 + .072); lens.bike[k].push(g);
    body.push(box(.17, .015, .1, PX, bys[k] + .085, bz2 + .1, 0x121416));
  }
  // voetgangerslicht + drukknop op aparte lage paal ernaast
  if (ped) {
    const ox = .95;
    body.push(cyl(.05, 2.7, ox, 1.35, 0, 0x34383b), cyl(.075, .4, ox, .2, 0, 0x2a2d30));
    body.push(box(.3, .66, .16, ox, 2.35, .08, 0x121416), box(.38, .74, .025, ox, 2.35, -.02, 0x121416));
    body.push(box(.38, .03, .03, ox, 2.35 + .37, -.01, 0xf1f1ee), box(.38, .03, .03, ox, 2.35 - .37, -.01, 0xf1f1ee));
    for (const [k, y] of [['red', 2.53], ['green', 2.17]]) {
      const g = new THREE.CircleGeometry(.105, 20); g.translate(ox, y, .08 + .082); lens.ped[k].push(g);
      body.push(box(.24, .015, .1, ox, y + .12, .17, 0x121416));
    }
    // gele drukknopkast met zwarte knop
    body.push(box(.16, .26, .1, ox, 1.25, .08, 0xf0c400), cyl(.035, .03, ox, 1.3, .14, 0x111111, 10));
  }
  return { body, lens };
}

function placeGeoms(list, x, z, ry) {
  const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z);
  return list.map(g => g.clone().applyMatrix4(m));
}

export function initTrafficLights(sc) {
  scene = sc;
  makeTextures();
  matBody = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .35, envMapIntensity: .6, side: THREE.DoubleSide });
}

// Plaatst een kruispunt met lichten voor elke aanrijrichting. dirs = [[dx,dz],...] vanuit het midden.
export function addTrafficLightJunction(x, z, dirs, blocked = () => false) {
  const key = x + ',' + z;
  if (junctions.has(key)) return;
  const axes = {};
  for (const ax of ['x', 'z']) {
    axes[ax] = {
      main: { red: lensMat(COL.red), yellow: lensMat(COL.yellow), green: lensMat(COL.green) },
      bike: { red: lensMat(COL.red, bikeTex), yellow: lensMat(COL.yellow, bikeTex), green: lensMat(COL.green, bikeTex) },
      ped: { red: lensMat(COL.red, pedRedTex), green: lensMat(COL.green, pedGreenTex) },
    };
  }
  const bodyGeoms = [], lensGeoms = { x: { main: {}, bike: {}, ped: {} }, z: { main: {}, bike: {}, ped: {} } };
  const rightOf = { '1,0': [0, 1], '-1,0': [0, -1], '0,1': [-1, 0], '0,-1': [1, 0] };
  let pedDone = { x: false, z: false };
  for (const [dx, dz] of dirs) {
    const r = rightOf[dx + ',' + dz]; if (!r) continue;
    const px = x + dx * STOP_LINE + r[0] * LATERAL, pz = z + dz * STOP_LINE + r[1] * LATERAL;
    if (blocked(px, pz)) continue;
    const ax = dx !== 0 ? 'x' : 'z';
    const ry = Math.atan2(dx, dz);
    const withPed = !pedDone[ax]; pedDone[ax] = true; // één voetgangerspaal per as is genoeg
    const { body, lens } = buildPole(axes[ax], withPed);
    bodyGeoms.push(...placeGeoms(body, px, pz, ry));
    for (const grp of ['main', 'bike', 'ped']) for (const k in lens[grp]) {
      (lensGeoms[ax][grp][k] ||= []).push(...placeGeoms(lens[grp][k], px, pz, ry));
    }
  }
  if (!bodyGeoms.length) return;
  const group = new THREE.Group();
  const bm = new THREE.Mesh(mergeList(bodyGeoms), matBody); bm.castShadow = false; group.add(bm);
  for (const ax of ['x', 'z']) for (const grp of ['main', 'bike', 'ped']) for (const k in lensGeoms[ax][grp]) {
    group.add(new THREE.Mesh(mergeList(lensGeoms[ax][grp][k]), axes[ax][grp][k]));
  }
  group.userData = { cx: x, cz: z };
  scene.add(group);
  const h = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
  junctions.set(key, { x, z, off: h * CYCLE, state: { x: 'red', z: 'red' }, axes, group, lastKey: '' });
}

// Fase van één as op tijdstip t: 'green' | 'yellow' | 'red', plus resterende groentijd.
function phaseOf(t, off, axis) {
  let p = ((t + off) % CYCLE + CYCLE) % CYCLE;
  if (axis === 'z') p = (p + CYCLE / 2) % CYCLE;
  if (p < G_LEN) return ['green', G_LEN - p];
  if (p < G_LEN + Y_LEN) return ['yellow', 0];
  return ['red', 0];
}
const now = () => performance.now() / 1000;

// Status voor het verkeer dat het kruispunt vanaf de gegeven as nadert.
export function getSignal(x, z, axis) {
  const j = junctions.get(x + ',' + z);
  return j ? phaseOf(now(), j.off, axis)[0] : null;
}

function setLens(m, on, night) {
  m.emissiveIntensity = on ? 1.8 + night * 1.6 : 0;
  m.color.copy(m.userData.base).multiplyScalar(on ? 1 : .07);
  m.emissive.copy(m.userData.base);
}

export function updateTrafficLights(camPos, nightFactor = 0, fogFar = 400) {
  const t = now(), f2 = (fogFar + 40) ** 2;
  for (const j of junctions.values()) {
    const dx = j.x - camPos.x, dz = j.z - camPos.z;
    const vis = dx * dx + dz * dz < Math.min(f2, 320 * 320);
    j.group.visible = vis;
    if (!vis) continue;
    const px = phaseOf(t, j.off, 'x'), pz = phaseOf(t, j.off, 'z');
    const key = px[0] + pz[0] + (px[1] > 3) + (pz[1] > 3) + (nightFactor * 10 | 0);
    if (key === j.lastKey) continue;
    j.lastKey = key;
    for (const [ax, own, other] of [['x', px, pz], ['z', pz, px]]) {
      const a = j.axes[ax], s = own[0];
      for (const grp of ['main', 'bike']) {
        setLens(a[grp].red, s === 'red', nightFactor);
        setLens(a[grp].yellow, s === 'yellow', nightFactor);
        setLens(a[grp].green, s === 'green', nightFactor);
      }
      // voetgangers kruisen deze weg als het eigen verkeer rood heeft en de andere as nog > 3 s groen
      const walk = s === 'red' && other[0] === 'green' && other[1] > 3;
      setLens(a.ped.green, walk, nightFactor); setLens(a.ped.red, !walk, nightFactor);
    }
  }
}
export function hasTrafficLights(x, z) { return junctions.has(x + ',' + z); }
export const TL = { STOP_LINE };
