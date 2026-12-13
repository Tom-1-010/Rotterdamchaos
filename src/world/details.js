// Realisme-detaillaag: 3D-kozijnen en vensterglas, trapgevels, stoepranden, Nederlands
// straatmeubilair, lantaarnpalen, verkeersborden en bomen met bladkaarten.
// Alles wordt per 80 m-cel als InstancedMesh gebundeld (één draw call per soort per cel) en
// per cel op afstand uitgeschakeld (LOD/culling). Materialen zijn gedeeld.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const CELL = 80;
let scene = null;
const kinds = [];          // {geo, mat, range, shadow, cells: Map(key -> {m:[], c:[]})}
const built = [];          // {mesh, cx, cz, range2}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];

function canvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
// Kleur per vertex zodat één materiaal meerdere tinten (kozijn, steen, rubber…) kan dragen.
function tint(geo, hex) {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}
function bx(w, h, d, x, y, z, hex, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  g.translate(x, y, z); return tint(g, hex);
}
function cy(rt, rb, h, seg, x, y, z, hex, rx = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  if (rx || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)));
  g.translate(x, y, z); return tint(g, hex);
}
function merge(list) {
  const clean = list.map(g => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; });
  return mergeGeometries(clean, false);
}
function kind(geo, mat, { range = 210, shadow = false } = {}) {
  const k = { geo, mat, range, shadow, cells: new Map() };
  kinds.push(k); return k;
}
function put(k, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, color = null) {
  const key = Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
  let cell = k.cells.get(key);
  if (!cell) { cell = { m: [], c: [] }; k.cells.set(key, cell); }
  _e.set(0, ry, 0); _q.setFromEuler(_e); _s.set(sx, sy, sz); _p.set(x, y, z);
  cell.m.push(new THREE.Matrix4().compose(_p, _q, _s));
  if (color != null) cell.c.push(new THREE.Color(color));
}

/* ---------------- materialen ---------------- */
const M = {};
function initMaterials(envSafe) {
  M.joinery = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, envMapIntensity: .35 });
  M.stone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88, envMapIntensity: .2 });
  // Licht spiegelend glas over de getekende ramen: subtiele omgevingsreflecties.
  M.glass = new THREE.MeshStandardMaterial({ color: 0x9fb2bf, roughness: .06, metalness: .9, transparent: true, opacity: .22, depthWrite: false, envMapIntensity: 1.35 });
  M.darkGlass = new THREE.MeshStandardMaterial({ color: 0x1c2328, roughness: .1, metalness: .6, envMapIntensity: 1.1 });
  M.metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .45, metalness: .65, envMapIntensity: .8 });
  M.paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .15, envMapIntensity: .5 });
  M.plastic = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, envMapIntensity: .3 });
  const curbTex = canvas(256, 64, (x, w, h) => {
    x.fillStyle = '#a7a39b'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '40,38,34'},${rnd(.05, .18)})`; x.fillRect(rnd(0, w), rnd(0, h), 2, 2); }
    for (let xx = 0; xx < w; xx += 64) { x.fillStyle = 'rgba(40,38,34,.55)'; x.fillRect(xx, 0, 2, h); }
    x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(0, 0, w, 6);
    x.fillStyle = 'rgba(30,28,24,.25)'; x.fillRect(0, h - 10, w, 10);
  });
  M.curb = new THREE.MeshStandardMaterial({ map: curbTex, roughness: .9, envMapIntensity: .2 });
  M.curbTex = curbTex;
  // Contact-AO: zachte donkere strook op de grond langs gevels (gebakken occlusie).
  const aoTex = canvas(8, 64, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  aoTex.colorSpace = THREE.NoColorSpace; aoTex.wrapS = aoTex.wrapT = THREE.ClampToEdgeWrapping;
  M.ao = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: aoTex, transparent: true, opacity: .42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  // Bladkaart: losse bladeren met alfa, voor kronen die er niet als klodders uitzien.
  const leafTex = canvas(256, 256, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) {
      const cx = w / 2 + (Math.random() - .5) * w * .86, cy = h / 2 + (Math.random() - .5) * h * .86;
      if (Math.hypot(cx - w / 2, cy - h / 2) > w * .45) continue;
      const g = 70 + Math.random() * 70;
      x.fillStyle = `rgb(${g * .62 | 0},${g | 0},${g * .42 | 0})`;
      x.save(); x.translate(cx, cy); x.rotate(Math.random() * Math.PI * 2);
      x.beginPath(); x.ellipse(0, 0, rnd(5, 10), rnd(2.5, 4.5), 0, 0, Math.PI * 2); x.fill();
      x.fillStyle = 'rgba(255,255,230,.12)'; x.beginPath(); x.ellipse(-1, -1, rnd(3, 6), 1.4, 0, 0, Math.PI * 2); x.fill();
      x.restore();
    }
    // takjes
    x.strokeStyle = 'rgba(70,52,36,.8)'; x.lineWidth = 2;
    for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(w / 2, h / 2); x.lineTo(rnd(20, w - 20), rnd(20, h - 20)); x.stroke(); }
  });
  leafTex.wrapS = leafTex.wrapT = THREE.ClampToEdgeWrapping;
  M.leaf = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: .45, side: THREE.DoubleSide, roughness: .85, envMapIntensity: .25, vertexColors: true });
  const bark = canvas(64, 256, (x, w, h) => {
    x.fillStyle = '#5b4e44'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) { x.fillStyle = pick(['#4a3f37', '#6d6157', '#3d332c', '#7a7066']); x.globalAlpha = rnd(.3, .8); x.fillRect(rnd(0, w), rnd(0, h), rnd(1, 4), rnd(20, 90)); }
    x.globalAlpha = 1;
  });
  M.bark = new THREE.MeshStandardMaterial({ map: bark, roughness: 1, envMapIntensity: .15, vertexColors: true });
}

/* ---------------- geometrie-prototypes ---------------- */
const G = {};
const WIN_W = 1.54, WIN_H = 1.76;
function initGeometry() {
  // Houten kozijn met middenstijl en tussendorpel (schaal 1 = 1.54 x 1.76 m).
  const f = .09, d = .11, W = WIN_W, H = WIN_H, white = 0xffffff;
  G.frame = merge([
    bx(W + f * 2, f, d, 0, H / 2 + f / 2, d / 2, white), bx(W + f * 2, f, d, 0, -H / 2 - f / 2, d / 2, white),
    bx(f, H, d, -W / 2 - f / 2, 0, d / 2, white), bx(f, H, d, W / 2 + f / 2, 0, d / 2, white),
    bx(.07, H, .07, 0, 0, .04, white), bx(W, .07, .07, 0, H * .05, .04, white),
  ]);
  // Natuurstenen vensterbank + gemetselde rollaag erboven.
  G.stone = merge([
    bx(W + .42, .1, .26, 0, -H / 2 - .14, .12, 0xcfc9bd),
    bx(W + .36, .26, .07, 0, H / 2 + .22, .03, 0x8b7a6c),
  ]);
  // AO-strook: 1 m lang, 1.8 m diep, v=1 (donker) aan de gevelkant (lokaal z=0), plat op de grond
  G.ao = new THREE.PlaneGeometry(1, 1.8); G.ao.rotateX(-Math.PI / 2); G.ao.translate(0, 0, .9);
  G.glass = new THREE.PlaneGeometry(W, H); G.glass.translate(0, 0, .03);
  // Voordeur met kozijn, bovenlicht, stoep en huisnummerbordje.
  G.door = merge([
    bx(1.25, 2.35, .1, 0, 1.33, .06, 0x2c3a33),
    bx(1.5, .12, .16, 0, 3.0, .08, 0xf2efe6), bx(.12, 2.95, .16, -.69, 1.48, .08, 0xf2efe6), bx(.12, 2.95, .16, .69, 1.48, .08, 0xf2efe6),
    bx(1.25, .08, .16, 0, 2.55, .08, 0xf2efe6),
    bx(1.7, .16, .55, 0, .08, .27, 0x9d978d),
    bx(.06, .3, .03, .45, 1.2, .13, 0xc8a24a),
    bx(.2, .12, .02, 0, 1.75, .12, 0xd8d0b8),
  ]);
  G.doorGlass = new THREE.PlaneGeometry(1.25, .32); G.doorGlass.translate(0, 2.78, .1);
  // Stoeprand (eenheid: 1 m lang).
  G.curb = new THREE.BoxGeometry(1, .2, .26); G.curb.translate(0, .1, 0);
  // Rotterdamse straatpaal (antraciet, witte reflectieband).
  G.bollard = merge([cy(.065, .075, .95, 8, 0, .475, 0, 0x2c2e30), cy(.08, .08, .07, 8, 0, .99, 0, 0x2c2e30), cy(.068, .068, .06, 8, 0, .82, 0, 0xe8e8e2)]);
  // Fiets (Nederlandse omafiets, staand op standaard).
  G.bike = buildBike();
  // Container: rolcontainer (kliko) en ondergrondse afvalzuil.
  G.kliko = merge([
    bx(.58, .95, .72, 0, .55, 0, 0xffffff), bx(.64, .06, .8, 0, 1.05, -.02, 0xffffff),
    cy(.1, .1, .05, 10, -.27, .1, -.32, 0x1a1a1a, 0, Math.PI / 2), cy(.1, .1, .05, 10, .27, .1, -.32, 0x1a1a1a, 0, Math.PI / 2),
  ]);
  G.ugContainer = merge([
    bx(1.6, .04, 1.6, 0, .02, 0, 0x8f8b85), bx(.62, 1.15, .62, 0, .6, 0, 0x5e6a63), bx(.68, .06, .68, 0, 1.2, 0, 0x4b5550),
    bx(.4, .3, .05, 0, .95, .32, 0x2b2f2c), cy(.04, .04, .4, 6, 0, 1.36, 0, 0x4b5550),
  ]);
  // Bank: betonnen poten, houten latten.
  const slats = [];
  for (let i = 0; i < 4; i++) slats.push(bx(1.9, .05, .1, 0, .44, -.18 + i * .12, 0x8a6a4c));
  for (let i = 0; i < 3; i++) slats.push(bx(1.9, .1, .04, 0, .62 + i * .13, -.3, 0x8a6a4c, -.15));
  G.bench = merge([...slats, bx(.12, .44, .5, -.8, .22, -.08, 0x707070), bx(.12, .44, .5, .8, .22, -.08, 0x707070)]);
  // Lantaarnpaal (slank, licht gebogen arm, platte LED-kop).
  const pole = [cy(.07, .12, 7.4, 8, 0, 3.7, 0, 0x6b6f72), cy(.15, .15, .6, 8, 0, .3, 0, 0x55595c)];
  for (let i = 0; i < 6; i++) { const a = i / 6 * .9; pole.push(cy(.05, .05, .42, 6, Math.sin(a) * .9 + .2, 7.35 + Math.cos(a) * .3 - .3, 0, 0x6b6f72, 0, -a - .5)); }
  pole.push(bx(.9, .08, .3, 1.35, 7.18, 0, 0x55595c));
  G.lamp = merge(pole);
  G.lampHead = new THREE.BoxGeometry(.72, .03, .22); G.lampHead.translate(1.35, 7.13, 0);
  // Verkeersbord-paal met ronde schijf (schijf krijgt textuur per bordtype).
  G.signPole = merge([cy(.04, .04, 2.6, 6, 0, 1.3, 0, 0x9aa0a4)]);
  G.signDisc = new THREE.CircleGeometry(.32, 20); G.signDisc.translate(0, 2.35, .05);
  G.signBack = new THREE.CircleGeometry(.32, 20); G.signBack.rotateY(Math.PI); G.signBack.translate(0, 2.35, .04);
  G.signDiamond = new THREE.PlaneGeometry(.5, .5); G.signDiamond.rotateZ(Math.PI / 4); G.signDiamond.translate(0, 2.35, .05);
  G.signRect = new THREE.PlaneGeometry(.55, .55); G.signRect.translate(0, 2.25, .05);
  // Bomen: 3 varianten (stam + takken, kroon van bladkaarten).
  G.trees = [0, 1, 2].map(buildTree);
  // Haag / heester.
  G.hedge = buildHedge();
}
function buildBike() {
  const parts = [], blk = 0x1b1c1e, frameC = 0xffffff, tire = 0x111111;
  const wheel = (z) => {
    const t = new THREE.TorusGeometry(.33, .028, 5, 18); t.rotateY(Math.PI / 2); t.translate(0, .36, z); parts.push(tint(t, tire));
    const r = new THREE.TorusGeometry(.3, .01, 3, 14); r.rotateY(Math.PI / 2); r.translate(0, .36, z); parts.push(tint(r, 0xb8bcbf));
    parts.push(cy(.035, .035, .06, 6, 0, .36, z, 0x777777, 0, Math.PI / 2));
  };
  wheel(-.52); wheel(.52);
  const rod = (y1, z1, y2, z2, r = .022, c = frameC) => {
    const len = Math.hypot(y2 - y1, z2 - z1), g = new THREE.CylinderGeometry(r, r, len, 5);
    g.rotateX(Math.atan2(z2 - z1, y2 - y1)); g.translate(0, (y1 + y2) / 2, (z1 + z2) / 2); parts.push(tint(g, c));
  };
  rod(.36, -.52, .42, -.05); rod(.42, -.05, .9, -.2); rod(.42, -.05, .82, .4); rod(.82, .4, .36, .52); rod(.36, -.52, .88, -.25);
  rod(.82, .4, 1.02, .36); parts.push(bx(.55, .03, .03, 0, 1.02, .34, blk));
  parts.push(bx(.13, .06, .24, 0, .93, -.22, blk));
  parts.push(bx(.24, .03, .4, 0, .72, -.42, blk));                // bagagedrager
  parts.push(bx(.06, .2, .6, .0, .42, -.5, frameC));              // spatbord/jas-beschermer
  parts.push(bx(.18, .1, .08, 0, .9, .5, 0x222222));              // koplamp
  return merge(parts);
}
function buildTree(v) {
  const trunk = [], crown = [];
  const H = [5.2, 6.5, 4.6][v], R = [2.6, 3.0, 2.2][v];
  const t = new THREE.CylinderGeometry(.16, .3, H * .62, 8); t.translate(0, H * .31, 0); trunk.push(tint(t, 0xffffff));
  const branches = [];
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + v, tilt = rnd(.45, .95), len = rnd(1.6, 2.6), y0 = H * rnd(.42, .62);
    const b = new THREE.CylinderGeometry(.035, .1, len, 5); b.translate(0, len / 2, 0); b.rotateZ(tilt); b.rotateY(a); b.translate(0, y0, 0);
    trunk.push(tint(b, 0xffffff));
    branches.push(new THREE.Vector3(-Math.sin(tilt) * len * Math.cos(a), y0 + Math.cos(tilt) * len, Math.sin(tilt) * len * Math.sin(a)));
  }
  const cy0 = H * .78;
  for (let i = 0; i < 150; i++) {
    // punten verdeeld in een afgeplatte ellips, dichter rond de takuiteinden
    let p;
    if (i % 3 === 0) { const b = pick(branches); p = b.clone().add(new THREE.Vector3(rnd(-.8, .8), rnd(-.4, .8), rnd(-.8, .8))); }
    else { const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, r = Math.cbrt(Math.random()) * .9 + .1; p = new THREE.Vector3(Math.sqrt(1 - u * u) * Math.cos(th) * R * r, u * R * .72 * r + cy0, Math.sqrt(1 - u * u) * Math.sin(th) * R * r); }
    const s = rnd(.9, 1.5), q = new THREE.PlaneGeometry(s, s);
    q.rotateX(rnd(-1.2, 1.2)); q.rotateY(rnd(0, Math.PI * 2)); q.rotateZ(rnd(-.5, .5));
    q.translate(p.x, p.y, p.z);
    // normalen naar buiten (bol-belichting) en donkerder binnenin de kroon (nep-AO)
    const n = q.attributes.normal, pos = q.attributes.position, col = new Float32Array(pos.count * 3);
    for (let k = 0; k < pos.count; k++) {
      const dx = pos.getX(k), dy = pos.getY(k) - cy0, dz = pos.getZ(k), l = Math.hypot(dx, dy * 1.3, dz) || 1;
      n.setXYZ(k, dx / l, dy * 1.3 / l, dz / l);
      const ao = THREE.MathUtils.clamp(.45 + .55 * (l / R) + dy / R * .25, .35, 1.08);
      col[k * 3] = ao; col[k * 3 + 1] = ao; col[k * 3 + 2] = ao;
    }
    q.setAttribute('color', new THREE.BufferAttribute(col, 3));
    crown.push(q);
  }
  return { trunk: merge(trunk), crown: merge(crown), h: H };
}
function buildHedge() {
  const list = [];
  for (let i = 0; i < 40; i++) {
    const q = new THREE.PlaneGeometry(.8, .8); q.rotateX(rnd(-1.2, 1.2)); q.rotateY(rnd(0, Math.PI * 2));
    q.translate(rnd(-.9, .9), rnd(.3, .85), rnd(-.35, .35)); tint(q, 0xd8e0d0); list.push(q);
  }
  return merge(list);
}

/* ---------------- verkeersbordteksturen ---------------- */
function signTex(type) {
  return canvas(128, 128, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    if (type === 'max50' || type === 'max30') {
      x.fillStyle = '#fff'; x.beginPath(); x.arc(64, 64, 62, 0, 7); x.fill();
      x.strokeStyle = '#c8102e'; x.lineWidth = 14; x.beginPath(); x.arc(64, 64, 54, 0, 7); x.stroke();
      x.fillStyle = '#111'; x.font = 'bold 54px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(type === 'max50' ? '50' : '30', 64, 68);
    } else if (type === 'fiets') {
      x.fillStyle = '#1a4f9c'; x.beginPath(); x.arc(64, 64, 62, 0, 7); x.fill();
      x.strokeStyle = '#fff'; x.lineWidth = 6; x.beginPath(); x.arc(42, 76, 16, 0, 7); x.stroke(); x.beginPath(); x.arc(86, 76, 16, 0, 7); x.stroke();
      x.beginPath(); x.moveTo(42, 76); x.lineTo(58, 50); x.lineTo(80, 50); x.lineTo(86, 76); x.moveTo(58, 50); x.lineTo(64, 76); x.lineTo(80, 50); x.stroke();
      x.fillStyle = '#fff'; x.beginPath(); x.arc(64, 34, 6, 0, 7); x.fill();
    } else if (type === 'noentry') {
      x.fillStyle = '#c8102e'; x.beginPath(); x.arc(64, 64, 62, 0, 7); x.fill();
      x.fillStyle = '#fff'; x.fillRect(22, 54, 84, 20);
    } else if (type === 'voorrang') {
      x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#f6b800'; x.fillRect(16, 16, w - 32, h - 32);
      x.strokeStyle = '#222'; x.lineWidth = 3; x.strokeRect(2, 2, w - 4, h - 4);
    } else if (type === 'parking') {
      x.fillStyle = '#1a4f9c'; x.fillRect(0, 0, w, h); x.strokeStyle = '#fff'; x.lineWidth = 6; x.strokeRect(6, 6, w - 12, h - 12);
      x.fillStyle = '#fff'; x.font = 'bold 86px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('P', 64, 70);
    }
  });
}

/* ---------------- publieke API ---------------- */
let K = null;
export function initDetails(ctx) {
  scene = ctx.scene;
  initMaterials();
  initGeometry();
  const sm = t => new THREE.MeshStandardMaterial({ map: signTex(t), transparent: true, alphaTest: .4, roughness: .45, envMapIntensity: .6 });
  K = {
    frame: kind(G.frame, M.joinery, { range: 190 }),
    stone: kind(G.stone, M.stone, { range: 170 }),
    glass: kind(G.glass, M.glass, { range: 170 }),
    plinthWin: kind(G.glass, M.darkGlass, { range: 190 }),
    door: kind(G.door, M.joinery, { range: 170 }),
    doorGlass: kind(G.doorGlass, M.darkGlass, { range: 140 }),
    bollard: kind(G.bollard, M.paint, { range: 120 }),
    bike: kind(G.bike, M.metal, { range: 110, shadow: true }),
    kliko: kind(G.kliko, M.plastic, { range: 120, shadow: true }),
    ug: kind(G.ugContainer, M.paint, { range: 140, shadow: true }),
    bench: kind(G.bench, M.stone, { range: 120, shadow: true }),
    lamp: kind(G.lamp, M.metal, { range: 260, shadow: true }),
    lampHead: kind(G.lampHead, ctx.lampHeadMat, { range: 260 }),
    signPole: kind(G.signPole, M.metal, { range: 130 }),
    signBack: kind(G.signBack, new THREE.MeshStandardMaterial({ color: 0x9aa0a4, metalness: .6, roughness: .5 }), { range: 130 }),
    sign: {
      max50: kind(G.signDisc, sm('max50'), { range: 130 }), max30: kind(G.signDisc, sm('max30'), { range: 130 }),
      fiets: kind(G.signDisc, sm('fiets'), { range: 130 }), noentry: kind(G.signDisc, sm('noentry'), { range: 130 }),
      voorrang: kind(G.signDiamond, sm('voorrang'), { range: 130 }), parking: kind(G.signRect, sm('parking'), { range: 130 }),
    },
    trunk: G.trees.map(t => kind(t.trunk, M.bark, { range: 300, shadow: true })),
    crown: G.trees.map(t => kind(t.crown, M.leaf, { range: 300, shadow: true })),
    hedge: kind(G.hedge, M.leaf, { range: 140, shadow: true }),
    ao: kind(G.ao, M.ao, { range: 170 }),
  };
  return K;
}
const FRAME_COLORS = [0xf3f1ea, 0xf3f1ea, 0xf3f1ea, 0xe9e2cf, 0x2b3a33, 0x23272a, 0x5b2b25, 0xf3f1ea];

// Ramen op alle vier gevels van een baksteenpand. Volgt exact het raster van de gevel-UV's
// (1 vak = len/bays m breed, 1 verdieping = 3.25 m vanaf 3.8 m).
export function addBuildingFacades(x, z, w, d, floors, shopFaces, matIdx) {
  const frameCol = FRAME_COLORS[matIdx % FRAME_COLORS.length];
  const faces = [
    { ry: 0, nx: 0, nz: 1, len: w, off: d / 2 }, { ry: Math.PI, nx: 0, nz: -1, len: w, off: d / 2 },
    { ry: Math.PI / 2, nx: 1, nz: 0, len: d, off: w / 2 }, { ry: -Math.PI / 2, nx: -1, nz: 0, len: d, off: w / 2 },
  ];
  for (const f of faces) {
    const bays = Math.max(1, Math.round(f.len / 2.85)), bw = f.len / bays;
    const sx = (bw * .54) / WIN_W;
    const tx = Math.cos(f.ry), tz = -Math.sin(f.ry);       // gevelrichting (lokale +x)
    const ox = x + f.nx * f.off, oz = z + f.nz * f.off;
    for (let j = 0; j < bays; j++) {
      const u = (j + .5) * bw - f.len / 2, px = ox + tx * u, pz = oz + tz * u;
      for (let fl = 0; fl < floors; fl++) {
        const y = 3.8 + fl * 3.25 + 1.82;
        put(K.frame, px, y, pz, f.ry, sx, 1, 1, frameCol);
        put(K.stone, px, y, pz, f.ry, sx, 1, 1);
        put(K.glass, px, y, pz, f.ry, sx, 1, 1);
      }
    }
    const isShop = shopFaces.some(a => Math.abs(Math.sin(a) - f.nx) < .01 && Math.abs(Math.cos(a) - f.nz) < .01);
    if (isShop) continue;
    // plint: voordeur(en) + lage ramen in donker glas
    const doorAt = bays > 2 ? [Math.floor(bays / 2)] : [0];
    if (bays >= 6) doorAt.push(1);
    for (let j = 0; j < bays; j++) {
      const u = (j + .5) * bw - f.len / 2, px = ox + tx * u, pz = oz + tz * u;
      if (doorAt.includes(j)) { put(K.door, px, 0, pz, f.ry, 1, 1, 1, frameCol); put(K.doorGlass, px, 0, pz, f.ry); }
      else {
        put(K.plinthWin, px + f.nx * .02, 2.0, pz + f.nz * .02, f.ry, sx, .95, 1);
        put(K.frame, px, 2.0, pz, f.ry, sx, .95, 1, frameCol);
        put(K.stone, px, 2.0, pz, f.ry, sx, .95, 1);
      }
    }
  }
}
// Stoeprand rond een trottoirplaat + paaltjes, fietsen, containers en banken op de stoep.
export function addSidewalkKit(x1, z1, x2, z2, opts = {}) {
  const y = .05;
  const edges = [
    [x1, z1, x2, z1, 0], [x1, z2, x2, z2, 0], [x1, z1, x1, z2, Math.PI / 2], [x2, z1, x2, z2, Math.PI / 2],
  ];
  for (const [ax, az, bx2, bz, ry] of edges) {
    const len = Math.hypot(bx2 - ax, bz - az);
    put(K.curbKind || (K.curbKind = kind(G.curb, M.curb, { range: 260 })), (ax + bx2) / 2, y, (az + bz) / 2, ry, len, 1, 1);
  }
  if (opts.bare) return;
  const inset = 1.2;
  const sides = [
    { x: (x1 + x2) / 2, z: z1 + inset, len: x2 - x1, ry: 0, along: [1, 0], n: [0, -1] },
    { x: (x1 + x2) / 2, z: z2 - inset, len: x2 - x1, ry: Math.PI, along: [1, 0], n: [0, 1] },
    { x: x1 + inset, z: (z1 + z2) / 2, len: z2 - z1, ry: -Math.PI / 2, along: [0, 1], n: [-1, 0] },
    { x: x2 - inset, z: (z1 + z2) / 2, len: z2 - z1, ry: Math.PI / 2, along: [0, 1], n: [1, 0] },
  ];
  for (const s of sides) {
    const half = s.len / 2 - 6;
    if (half < 4) continue;
    // paaltjes langs de rand, per ~3 m, met gaten
    if (Math.random() < .55) for (let t = -half; t <= half; t += 2.6) {
      if (Math.random() < .25) continue;
      put(K.bollard, s.x + s.along[0] * t + s.n[0] * .55, y + .07, s.z + s.along[1] * t + s.n[1] * .55, 0);
    }
    // fietsen in groepjes tegen de gevelkant
    if (Math.random() < .7) {
      const c = rnd(-half + 2, half - 4), n = 2 + Math.floor(Math.random() * 5);
      for (let i = 0; i < n; i++) {
        const t = c + i * .72;
        put(K.bike, s.x + s.along[0] * t - s.n[0] * 1.6, y + .07, s.z + s.along[1] * t - s.n[1] * 1.6, s.ry + Math.PI / 2 + rnd(-.18, .18), 1, 1, 1,
          pick([0x1c1c1e, 0x1c1c1e, 0x2a3d33, 0x6b1f1f, 0x2b3a55, 0xd8d6d0, 0x7a7d80]));
      }
    }
    // kliko's of ondergrondse container
    const r = Math.random();
    if (r < .35) {
      const t = rnd(-half, half);
      for (let i = 0; i < 2 + Math.floor(Math.random() * 2); i++)
        put(K.kliko, s.x + s.along[0] * (t + i * .7) - s.n[0] * 1.9, y + .07, s.z + s.along[1] * (t + i * .7) - s.n[1] * 1.9, s.ry + rnd(-.2, .2), 1, 1, 1, pick([0x3b4a3d, 0x4a4d50, 0x4a4d50, 0x6a5a2a]));
    } else if (r < .55) {
      const t = rnd(-half, half), px = s.x + s.along[0] * t + s.n[0] * .2, pz = s.z + s.along[1] * t + s.n[1] * .2;
      put(K.ug, px, y + .07, pz, s.ry);
      if (opts.addCollider) opts.addCollider(px - .35, pz - .35, px + .35, pz + .35);
    }
    if (Math.random() < .2) {
      const t = rnd(-half, half), px = s.x + s.along[0] * t - s.n[0] * 1.5, pz = s.z + s.along[1] * t - s.n[1] * 1.5;
      put(K.bench, px, y + .07, pz, s.ry + Math.PI);
    }
  }
}
export function addGroundAO(x, z, w, d, y = .135) {
  put(K.ao, x, y, z + d / 2, 0, w + .6, 1, 1); put(K.ao, x, y, z - d / 2, Math.PI, w + .6, 1, 1);
  put(K.ao, x + w / 2, y, z, Math.PI / 2, d + .6, 1, 1); put(K.ao, x - w / 2, y, z, -Math.PI / 2, d + .6, 1, 1);
}
export function addStreetLamp(x, z, ry) {
  put(K.lamp, x, 0, z, ry); put(K.lampHead, x, 0, z, ry);
}
export function addTrafficSign(x, z, ry, type) {
  put(K.signPole, x, 0, z, ry);
  put(K.sign[type], x, 0, z, ry);
  if (type !== 'voorrang' && type !== 'parking') put(K.signBack, x, 0, z, ry);
}
export function addTree(x, y, z, s = 1, v = -1) {
  const i = v >= 0 ? v : Math.floor(Math.random() * 3), ry = Math.random() * Math.PI * 2;
  const hue = new THREE.Color().setHSL(rnd(.21, .29), rnd(.28, .42), rnd(.42, .55));
  put(K.trunk[i], x, y, z, ry, s, s, s, 0xd8d0c8);
  put(K.crown[i], x, y, z, ry, s, s * rnd(.9, 1.1), s, hue.getHex());
}
export function addHedge(x, z, ry, len) {
  for (let t = -len / 2 + .9; t <= len / 2 - .9; t += 1.7) put(K.hedge, x + Math.cos(ry) * t, .05, z - Math.sin(ry) * t, ry, 1, rnd(.85, 1.2), 1, new THREE.Color().setHSL(rnd(.24, .3), .35, rnd(.3, .4)).getHex());
}
export function finishDetails() {
  for (const k of kinds) {
    for (const [key, cell] of k.cells) {
      if (!cell.m.length) continue;
      const mesh = new THREE.InstancedMesh(k.geo, k.mat, cell.m.length);
      let sx = 0, sz = 0;
      cell.m.forEach((m, i) => { mesh.setMatrixAt(i, m); sx += m.elements[12]; sz += m.elements[14]; });
      if (cell.c.length === cell.m.length) cell.c.forEach((c, i) => mesh.setColorAt(i, c));
      mesh.castShadow = k.shadow; mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      mesh.frustumCulled = true;
      scene.add(mesh);
      built.push({ mesh, cx: sx / cell.m.length, cz: sz / cell.m.length, range2: (k.range + CELL * .7) ** 2 });
    }
    k.cells.clear();
  }
}
// Afstands-culling per cel (LOD 0 = aan, daarbuiten uit; mist verbergt de overgang).
export function updateDetails(camPos, fogFar) {
  const f2 = (fogFar + CELL) ** 2;
  for (const b of built) {
    const dx = b.cx - camPos.x, dz = b.cz - camPos.z, d2 = dx * dx + dz * dz;
    b.mesh.visible = d2 < b.range2 && d2 < f2;
  }
}
export function detailStats() { return { meshes: built.length, instances: built.reduce((a, b) => a + b.mesh.count, 0) }; }
