// Straatmeubilair, bomen, verkeerslichten, fietsen, wegmarkeringen en tramrails per wereldchunk.
// Posities komen uit de BGT (PDOK) en de wegengraaf (NWB); alles wordt geïnstancieerd.
import * as THREE from 'three';
import {signalNodes, pointGrid, internalArm, crossingOnArm, stopLineSide} from './osm-data.js';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const SURF = {ASPHALT: 0, KLINKER: 1, TILES: 2, BIKE: 3, GRASS: 4, PLANT: 5, PAVING: 6, WATER: 8, BUILDING: 11};
let buckets = null, nodeGrid = null, NG = 40, RWr = null;
const night = {lamp: null, signal: [], f: 0};
let lib = null;

function hash(i) { let x = (i + 1) * 2654435761 >>> 0; x ^= x >>> 13; x = Math.imul(x, 1274126177) >>> 0; return (x >>> 0) / 4294967296; }
function colorize(geo, hex) {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}
function part(geo, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
  return colorize(g, hex);
}
const merge = parts => mergeGeometries(parts, false);
const cyl = (rt, rb, h, s = 8) => new THREE.CylinderGeometry(rt, rb, h, s);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

/* ---------- bibliotheek ---------- */
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function leafTexture(hues) {
  return canvasTex(512, 512, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    for (let i = 0; i < 1300; i++) {
      const px = Math.random() * w, py = Math.random() * h;
      const r = Math.hypot(px - w / 2, py - h / 2) / (w / 2);
      if (r > 1 && Math.random() < .85) continue;
      const [hh, s, l] = hues[Math.floor(Math.random() * hues.length)];
      x.fillStyle = `hsl(${hh + Math.random() * 14 - 7},${s}%,${l + Math.random() * 14 - 7}%)`;
      x.save(); x.translate(px, py); x.rotate(Math.random() * 6.28);
      x.beginPath(); x.ellipse(0, 0, 7 + Math.random() * 6, 3.5 + Math.random() * 2.5, 0, 0, 6.28); x.fill();
      x.restore();
    }
  });
}
function makeTree(seed, kind) {
  // stam + gesteltakken (cilinders) en kruin van bladkaarten met naar buiten wijzende normalen
  let r = seed * 9301 + 49297;
  const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  const H = 10, trunkH = kind === 2 ? 2.4 : 3.2;
  const wood = [part(cyl(.17, .26, trunkH, 8), 0xffffff, 0, trunkH / 2, 0)];
  const crownY = trunkH + (H - trunkH) * .48, crownR = kind === 1 ? 3.2 : kind === 2 ? 4.2 : 3.7, crownH = (H - trunkH) * .55;
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * 6.28 + rnd(), len = 2.2 + rnd() * 1.6, tilt = .55 + rnd() * .35;
    const g = cyl(.05, .12, len, 5);
    g.translate(0, len / 2, 0);
    g.rotateZ(tilt); g.rotateY(a);
    g.translate(0, trunkH - .2, 0);
    wood.push(part(g, 0xffffff));
  }
  const top = cyl(.06, .15, H - trunkH - 1, 6); top.translate(0, trunkH + (H - trunkH - 1) / 2, 0);
  wood.push(part(top, 0xffffff));
  const leaves = [];
  const N = 46;
  for (let i = 0; i < N; i++) {
    const u = rnd() * 6.28, v = Math.acos(2 * rnd() - 1), rr = Math.cbrt(rnd()) * .85 + .15;
    const ox = Math.sin(v) * Math.cos(u) * crownR * rr, oz = Math.sin(v) * Math.sin(u) * crownR * rr, oy = Math.cos(v) * crownH * rr;
    const s = 2.3 + rnd() * 1.4;
    const q = new THREE.PlaneGeometry(s, s);
    q.rotateY(rnd() * 6.28); q.rotateX((rnd() - .5) * 1.2);
    q.translate(ox, crownY + oy, oz);
    // normalen vanuit het kruinmiddelpunt (zachte bolvormige belichting)
    const p = q.attributes.position, n = q.attributes.normal, col = new Float32Array(p.count * 3);
    for (let k = 0; k < p.count; k++) {
      const dx = p.getX(k), dy = (p.getY(k) - crownY) * crownR / crownH, dz = p.getZ(k), l = Math.hypot(dx, dy, dz) || 1;
      n.setXYZ(k, dx / l, dy / l, dz / l);
      const shade = .55 + .45 * Math.min(1, l / crownR) * (.7 + .3 * (dy / l * .5 + .5));
      col[k * 3] = col[k * 3 + 1] = col[k * 3 + 2] = shade;
    }
    q.setAttribute('color', new THREE.BufferAttribute(col, 3));
    leaves.push(q);
  }
  return {wood: merge(wood), leaves: mergeGeometries(leaves, false)};
}
function makeLamp() {
  // moderne Rotterdamse lichtmast: conische mast ~7 m, korte arm, plat LED-armatuur
  const pole = merge([
    part(cyl(.055, .1, 7, 10), 0x8a8e90, 0, 3.5, 0),
    part(cyl(.13, .13, .5, 10), 0x6a6e70, 0, .25, 0),
    part(cyl(.035, .035, .9, 6), 0x8a8e90, .42, 6.95, 0, 0, 0, Math.PI / 2 - .12),
  ]);
  const head = part(box(.62, .09, .26), 0x2a2c2e, .9, 7.02, 0);
  const lens = part(box(.5, .02, .2), 0xffffff, .9, 6.97, 0);
  // lichtvlek op straat (additief, alleen 's nachts zichtbaar)
  const pool = new THREE.PlaneGeometry(15, 15).rotateX(-Math.PI / 2).translate(1.4, .09, 0);
  return {pole, head, lens, pool};
}
function makeSignal() {
  const pole = merge([part(cyl(.06, .06, 3.3, 10), 0x7c8084, 0, 1.65, 0), part(box(.12, .12, .12), 0x7c8084, 0, 3.3, 0)]);
  const housing = merge([
    part(box(.3, .95, .22), 0x101112, 0, 2.75, 0),
    part(box(.36, 1.05, .02), 0xd8d8d0, 0, 2.75, -.12), // reflecterend achterbord
    ...[0, 1, 2].map(i => part(box(.26, .05, .14), 0x101112, 0, 3.07 - i * .32, .14)),
  ]);
  const lamps = [0, 1, 2].map(i => part(new THREE.CircleGeometry(.1, 14), 0xffffff, 0, 3.07 - i * .32 - .06, .113));
  return {pole, housing, lamps};
}
function makeBike() {
  const P = [];
  const wheel = (z) => { const t = new THREE.TorusGeometry(.33, .025, 6, 22); t.rotateY(Math.PI / 2); return part(t, 0x1a1a1a, 0, .35, z); };
  P.push(wheel(-.52), wheel(.52));
  const tube = (ax, ay, az, bx, by, bz, r = .018, col = 0xffffff) => {
    const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz), d = b.clone().sub(a), L = d.length();
    const g = cyl(r, r, L, 5);
    g.applyMatrix4(new THREE.Matrix4().compose(a.clone().addScaledVector(d, .5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)));
    return colorize(g.toNonIndexed(), col);
  };
  // omafiets: lage instap, rechte stuurpen, bagagedrager
  P.push(tube(0, .35, -.52, 0, .55, -.05), tube(0, .55, -.05, 0, .9, -.1), tube(0, .35, -.52, 0, .9, -.1));
  P.push(tube(0, .35, .52, 0, 1.0, .42), tube(0, .55, -.05, 0, .82, .42, .022));
  P.push(tube(-.28, 1.06, .38, .28, 1.06, .38, .014, 0x222222), tube(0, 1.0, .42, 0, 1.06, .38));
  P.push(part(box(.16, .05, .26), 0x222222, 0, .95, -.12));
  P.push(part(box(.16, .02, .4), 0x333333, 0, .74, -.62));
  P.push(tube(0, .74, -.42, 0, .35, -.52, .012), part(box(.06, .3, .5), 0x1a1a1a, .06, .62, -.1)); // kettingkast
  for (const g of P) { if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); }
  return merge(P);
}
function makeShelter() {
  const frame = merge([
    ...[[-1.9, -.55], [1.9, -.55], [-1.9, .65], [1.9, .65]].map(([x, z]) => part(box(.07, 2.45, .07), 0x3c4246, x, 1.22, z)),
    part(box(4, .1, 1.45), 0x2e3438, 0, 2.5, .05),
    part(box(1.25, 1.85, .14), 0x2e3438, 1.75, 1.15, -.55),
    part(box(1.8, .06, .38), 0x55504a, -.6, .5, -.36),
  ]);
  const glass = merge([part(box(2.6, 2, .02), 0xffffff, -.6, 1.25, -.55), part(box(.02, 2, 1.1), 0xffffff, -1.9, 1.25, .05)]);
  const ad = part(new THREE.PlaneGeometry(1.1, 1.7), 0xffffff, 1.75, 1.15, -.475);
  return {frame, glass, ad};
}
function makeGuidepost() {
  const pole = part(cyl(.05, .05, 3, 8), 0xe8e8e8, 0, 1.5, 0);
  const blades = merge([part(box(1.1, .22, .03), 0xffffff, .55, 2.75, 0), part(box(1.1, .22, .03), 0xffffff, .55, 2.45, 0, 0, .5, 0)]);
  return {pole, blades};
}
function bladeTexture() {
  return canvasTex(256, 64, (x, w, h) => {
    x.fillStyle = '#f4f4f0'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#c8202a'; x.lineWidth = 4; x.strokeRect(3, 3, w - 6, h - 6);
    x.fillStyle = '#c8202a'; x.font = 'bold 30px Arial'; x.textBaseline = 'middle';
    x.fillText('Centrum  ➜', 18, h / 2 + 1);
  });
}
function posterTexture() {
  return canvasTex(512, 256, (x, w, h) => {
    const cols = ['#d63a2f', '#1f5c99', '#f2c230', '#2d7d46', '#7a2f8f', '#e8742a', '#202020'];
    for (let i = 0; i < 4; i++) {
      x.fillStyle = cols[Math.floor(Math.random() * cols.length)];
      x.fillRect(i * w / 4, 0, w / 4, h);
      x.fillStyle = 'rgba(255,255,255,.9)'; x.font = 'bold 22px Arial';
      x.fillText(['KUNSTHAL', 'NTR', 'DE DOELEN', 'FEYENOORD', 'BOIJMANS', 'LUXOR'][Math.floor(Math.random() * 6)], i * w / 4 + 8, 40 + Math.random() * 40);
      x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(i * w / 4 + 8, 140, w / 4 - 16, 90);
    }
  });
}
function adPanelTexture() {
  return canvasTex(256, 384, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#1d2f4a'); g.addColorStop(1, '#c84d2c');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = '#fff'; x.font = 'bold 36px Arial'; x.fillText('ROTTERDAM', 20, 70);
    x.font = '22px Arial'; x.fillText('make it happen.', 22, 105);
    x.fillStyle = 'rgba(255,255,255,.85)'; x.fillRect(20, 300, 120, 40);
  });
}
function buildLib(RW) {
  const vc = (o = {}) => new THREE.MeshStandardMaterial({vertexColors: true, roughness: .6, metalness: .3, envMapIntensity: .6, ...o});
  const barkMat = RW.pbr('bark', {color: 0x8a7a68, size: 1.2});
  const leafSets = [
    [[95, 38, 30], [100, 42, 36], [88, 34, 26], [105, 30, 42]],   // linde
    [[82, 36, 30], [90, 30, 24], [76, 40, 34]],                   // plataan
    [[110, 30, 26], [118, 26, 32], [102, 36, 22]],                // esdoorn/eik
  ];
  const trees = [0, 1, 2].map(k => {
    const g = makeTree(k * 31 + 7, k);
    const lm = new THREE.MeshStandardMaterial({map: leafTexture(leafSets[k]), alphaTest: .42, side: THREE.DoubleSide, vertexColors: true, roughness: .82, envMapIntensity: .35});
    // bladeren vlak bij de camera wegsnijden (camera kan niet in een kruin 'vastzitten')
    lm.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLeafW;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n#ifdef USE_INSTANCING\nvLeafW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvLeafW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLeafW;')
        .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\nif (distance(vLeafW, cameraPosition) < 4.5) discard;');
    };
    return {wood: g.wood, leaves: g.leaves, barkMat, leafMat: lm};
  });
  const lamp = makeLamp();
  night.lamp = new THREE.MeshStandardMaterial({color: 0xffffff, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: .3});
  {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,214,150,1)'); g.addColorStop(.35, 'rgba(255,196,120,.55)'); g.addColorStop(1, 'rgba(255,180,100,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    night.pool = new THREE.MeshBasicMaterial({map: t, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4});
    night.pool.visible = false;
  }
  const sig = makeSignal();
  const sigMats = () => [0xff2a1a, 0xffb000, 0x22ff66].map(c => new THREE.MeshStandardMaterial({color: 0x111111, emissive: c, emissiveIntensity: 0, roughness: .3}));
  night.signal = sigMats(); night.signalB = sigMats();
  const sh = makeShelter();
  const gp = makeGuidepost();
  const tex = {blade: bladeTexture(), poster: posterTexture(), adpanel: adPanelTexture()};
  const lineMat = new THREE.MeshStandardMaterial({color: 0xf2f2ee, roughness: .7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, envMapIntensity: .4});
  const railMat = new THREE.MeshStandardMaterial({color: 0xb8bcc0, roughness: .25, metalness: .95, envMapIntensity: 1});
  const grooveMat = new THREE.MeshStandardMaterial({color: 0x1c1c1c, roughness: .9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1});
  lib = {
    vc, trees, lamp, sig, sh, gp, tex, lineMat, railMat, grooveMat,
    metal: vc(), plastic: vc({metalness: 0, roughness: .55}),
    bollard: merge([part(cyl(.07, .08, .9, 10), 0x2a2d30, 0, .45, 0), part(cyl(.09, .09, .06, 10), 0x6d1a1a, 0, .78, 0), part(new THREE.SphereGeometry(.07, 8, 5, 0, 6.28, 0, 1.6), 0x2a2d30, 0, .9, 0)]),
    container: merge([part(box(1, 1.15, 1), 0x7d8487, 0, .58, 0), part(box(1.04, .1, 1.04), 0x5e6468, 0, 1.18, 0), part(box(.5, .25, .05), 0x1b1d1f, 0, .95, .5)]),
    locker: merge([part(new THREE.CylinderGeometry(.75, .75, 2, 12, 1, false, 0, Math.PI), 0x3d4a44, 0, 0, 0, 0, 0, Math.PI / 2), part(box(2, .08, 1.5), 0x2f3833, 0, 0, 0)].map(g => { g.translate(0, .02, 0); return g; })),
    meter: merge([part(cyl(.04, .04, 1.1, 8), 0x55595c, 0, .55, 0), part(box(.32, .5, .22), 0x2f5d8a, 0, 1.3, 0)]),
    flag: merge([part(cyl(.04, .07, 8, 8), 0xf0f0f0, 0, 4, 0)]),
    adcol: {body: part(cyl(.6, .6, 2.5, 18), 0xffffff, 0, 1.45, 0), cap: merge([part(cyl(.68, .62, .25, 18), 0x24433a, 0, 2.8, 0), part(new THREE.SphereGeometry(.3, 10, 6, 0, 6.28, 0, 1.6), 0x24433a, 0, 2.9, 0), part(cyl(.65, .65, .2, 18), 0x24433a, 0, .1, 0)])},
    bike: makeBike(),
    // fietsnietje (omgekeerde U van verzinkt staal, 0,75 m hoog)
    rack: merge([part(new THREE.TorusGeometry(.3, .026, 6, 14, Math.PI), 0xa9aeb2, 0, .45, 0, 0, Math.PI / 2, 0),
      part(cyl(.026, .026, .45, 6), 0xa9aeb2, 0, .225, -.3), part(cyl(.026, .026, .45, 6), 0xa9aeb2, 0, .225, .3)]),
    bikeMat: new THREE.MeshStandardMaterial({vertexColors: true, roughness: .45, metalness: .4, envMapIntensity: .7}),
  };
}

/* ---------- indeling per chunk ---------- */
function prepare(RW) {
  RWr = RW;
  buildLib(RW);
  buckets = new Map();
  const CS = RW.chunkSize, x0 = RW.area.x0, z0 = RW.area.z0;
  const key = (x, z) => `${Math.floor((x - x0) / CS)}_${Math.floor((z - z0) / CS)}`;
  const add = (k, type, item) => {
    if (!buckets.has(k)) buckets.set(k, {});
    const b = buckets.get(k);
    (b[type] = b[type] || []).push(item);
  };
  for (const [type, list] of Object.entries(RW.props)) {
    if (type === 'labels') continue;
    if (type === 'rails') {
      for (const line of list) for (let i = 0; i < line.length - 1; i++) {
        const [ax, az] = line[i], [bx, bz] = line[i + 1];
        if (RW.erasmusAt?.((ax + bx) / 2, (az + bz) / 2, .5)) continue;   // Erasmusbrug: eigen rails (bridgedeck.js)
        add(key((ax + bx) / 2, (az + bz) / 2), 'rail', [ax, az, bx, bz]);
      }
      continue;
    }
    list.forEach((p, i) => {
      // BGT-objecten op het Erasmusbrugdek (lichtmasten, slagbomen, kasten…) bouwt bridgedeck.js op dekhoogte
      if (RW.erasmusAt?.(p[0], p[1], .5)) { ((RW.erasmusProps = RW.erasmusProps || {})[type] = RW.erasmusProps[type] || []).push([p[0], p[1]]); return; }
      add(key(p[0], p[1]), type, [p[0], p[1], i]);
    });
  }
  // wegknopen: raster voor richting-lookups, markeringen, verkeerslichten en fietsen
  nodeGrid = new Map();
  const N = RW.roads;
  N.forEach((n, i) => {
    const k = Math.floor(n[0] / NG) + ',' + Math.floor(n[1] / NG);
    if (!nodeGrid.has(k)) nodeGrid.set(k, []);
    nodeGrid.get(k).push(i);
  });
  const undirected = N.map(() => new Set());
  N.forEach((n, i) => n[4].forEach(j => { undirected[i].add(j); undirected[j].add(i); }));
  N.forEach((n, i) => {
    const k = key(n[0], n[1]);
    for (const j of n[4]) {
      const m = N[j];
      const twoWay = m[4].includes(i);
      if (twoWay && i > j) continue;
      add(k, 'edge', [i, j, twoWay]);
    }
    // verkeerslichten op kruispunten van doorgaande wegen
    if (signalJunctions(RW).has(i)) add(k, 'junction', i);
    if (hash(i * 13) < .22) add(k, 'bikes', i);
  });
  RW.undirected = undirected;
  // zebrapaden op de echte OSM-oversteekplaatsen (public/world/osm.json)
  for (const [x, z] of RW.osm?.crossings || []) add(key(x, z), 'zebra', [x, z]);
}
let xGridCache = null;
function crossingGrid(RW) {
  if (xGridCache === null) xGridCache = RW.osm?.crossings?.length ? pointGrid(RW.osm.crossings, 25) : false;
  return xGridCache || null;
}
function nodesNear(x, z) {
  const out = [], gx = Math.floor(x / NG), gz = Math.floor(z / NG);
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const i of nodeGrid.get((gx + dx) + ',' + (gz + dz)) || []) out.push(i);
  return out;
}
export function nearestRoad(x, z) {
  let best = -1, bd = 1e9;
  const gx = Math.floor(x / NG), gz = Math.floor(z / NG);
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    const l = nodeGrid.get((gx + dx) + ',' + (gz + dz));
    if (!l) continue;
    for (const i of l) { const n = RWr.roads[i], d = (n[0] - x) ** 2 + (n[1] - z) ** 2; if (d < bd) { bd = d; best = i; } }
  }
  return best;
}
function roadYaw(x, z) {
  const i = nearestRoad(x, z);
  if (i < 0) return {yaw: hash(Math.floor(x * 7 + z * 3)) * 6.28, toRoad: 0};
  const n = RWr.roads[i], o = n[4][0] ?? [...RWr.undirected[i]][0];
  const m = o !== undefined ? RWr.roads[o] : null;
  const dir = m ? Math.atan2(m[0] - n[0], m[1] - n[1]) : 0;
  // richting naar de weg (loodrecht)
  const toRoad = Math.atan2(n[0] - x, n[1] - z);
  return {yaw: dir, toRoad};
}

/* ---------- instancing ---------- */
const SHELTER_YAW = 0; // draaiing van het Sketchfab-bushokje t.o.v. het procedurele (open kant naar de weg)
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
function inst(geo, mat, items, {shadow = true, receive = true, colors = null} = {}) {
  if (!items.length) return null;
  const m = new THREE.InstancedMesh(geo, mat, items.length);
  items.forEach((it, i) => {
    _p.set(it[0], it[1], it[2]); _e.set(it[5] || 0, it[3] || 0, 0); _q.setFromEuler(_e); const s = it[4] || 1; _s.set(s, s, s);
    m.setMatrixAt(i, _m.compose(_p, _q, _s));
    if (colors) m.setColorAt(i, colors[i]);
  });
  m.instanceMatrix.needsUpdate = true;
  m.castShadow = shadow; m.receiveShadow = receive;
  m.computeBoundingSphere();
  return m;
}
function modelInst(model, items, shadow = true) {
  if (!model) return null;
  return inst(model.geometry, model.materials, items, {shadow});
}

export function buildProps(ch, RW) {
  if (!buckets) prepare(RW);
  const b = buckets.get(ch.key);
  const g = new THREE.Group();
  const y = (x, z) => RW.groundAt(x, z);
  const add = o => { if (o) { o.matrixAutoUpdate = false; o.updateMatrix(); g.add(o); } };
  if (b) {
    // bomen: drie soorten, variatie in maat en draaiing
    if (b.tree) {
      const per = [[], [], []];
      for (const [x, z, i] of b.tree) {
        if (RW.solidAt(x, z) || RW.water(x, z)) continue;
        const k = Math.floor(hash(i) * 3), s = .75 + hash(i + 99) * .65;
        per[k].push([x, y(x, z) - .05, z, hash(i + 5) * 6.28, s]);
      }
      per.forEach((items, k) => {
        const t = lib.trees[k];
        add(inst(t.wood, t.barkMat, items));
        add(inst(t.leaves, t.leafMat, items));
      });
    }
    if (b.lamp) {
      const items = b.lamp.filter(([x, z]) => !RW.solidAt(x, z)).map(([x, z]) => { const r = roadYaw(x, z); return [x, y(x, z), z, r.toRoad - Math.PI / 2]; });
      add(inst(lib.lamp.pole, lib.metal, items));
      add(inst(lib.lamp.head, lib.metal, items));
      add(inst(lib.lamp.lens, night.lamp, items, {shadow: false}));
      const pool = inst(lib.lamp.pool, night.pool, items, {shadow: false, receive: false});
      if (pool) { pool.renderOrder = 2; add(pool); }
    }
    const simple = (list, geo, mat, yawFn = null, shadow = true) => {
      if (!list) return;
      add(inst(geo, mat, list.filter(([x, z]) => !RW.solidAt(x, z)).map(([x, z, i]) => [x, y(x, z), z, yawFn ? yawFn(x, z, i) : hash(i) * 6.28]), {shadow}));
    };
    const along = (x, z) => roadYaw(x, z).yaw;
    // Amsterdammertjes: Sketchfab-model (zie public/models/props/CREDITS.md), anders procedureel
    if (b.bollard && RW.models.amsterdammertje) add(modelInst(RW.models.amsterdammertje, b.bollard.filter(([x, z]) => !RW.solidAt(x, z)).map(([x, z, i]) => [x, y(x, z), z, hash(i) * 6.28]), false));
    else simple(b.bollard, lib.bollard, lib.metal, null, false);
    // ondergrondse containers: inwerpzuil (Meshy, fase F) als die geladen is
    if (b.container && RW.models.underground_bin) add(modelInst(RW.models.underground_bin, b.container.filter(([x, z]) => !RW.solidAt(x, z)).map(([x, z]) => [x, y(x, z), z, along(x, z)])));
    else simple(b.container, lib.container, lib.metal, along);
    simple(b.bikelocker, lib.locker, lib.metal, along);
    simple(b.meter, lib.meter, lib.metal, along, false);
    simple(b.flag, lib.flag, lib.plastic, null, false);
    if (b.cabinet) add(modelInst(RW.models.utility_box, b.cabinet.filter(([x, z]) => !RW.solidAt(x, z)).map(([x, z]) => [x, y(x, z), z, along(x, z)])));
    if (b.bin) add(modelInst(RW.models.trash_can, b.bin.filter(([x, z]) => !RW.solidAt(x, z)).map(([x, z, i]) => [x, y(x, z), z, hash(i) * 6.28, .9]), false));
    if (b.guidepost && RW.models.bike_signpost) add(modelInst(RW.models.bike_signpost, b.guidepost.map(([x, z]) => [x, y(x, z), z, along(x, z)]), false));
    else if (b.guidepost) {
      const items = b.guidepost.map(([x, z]) => [x, y(x, z), z, along(x, z)]);
      add(inst(lib.gp.pole, lib.metal, items, {shadow: false}));
      if (!lib.bladeMat) lib.bladeMat = new THREE.MeshStandardMaterial({map: lib.tex.blade, roughness: .5});
      add(inst(lib.gp.blades, lib.bladeMat, items, {shadow: false}));
    }
    if (b.adcolumn) {
      const items = b.adcolumn.map(([x, z]) => [x, y(x, z), z, hash(x) * 6.28]);
      if (!lib.posterMat) lib.posterMat = new THREE.MeshStandardMaterial({map: lib.tex.poster, roughness: .7});
      add(inst(lib.adcol.body, lib.posterMat, items));
      add(inst(lib.adcol.cap, lib.metal, items));
    }
    if (b.shelter) {
      const items = b.shelter.map(([x, z]) => { const r = roadYaw(x, z); return [x, y(x, z), z, r.toRoad]; });
      if (RW.models.bus_shelter) add(modelInst(RW.models.bus_shelter, items.map(it => [it[0], it[1], it[2], it[3] + SHELTER_YAW])));
      else {
      if (!lib.glassMat) {
        lib.glassMat = new THREE.MeshPhysicalMaterial({color: 0xdfe8ea, roughness: .05, transmission: 0, transparent: true, opacity: .28, envMapIntensity: 1.2, depthWrite: false});
        lib.adMat = new THREE.MeshStandardMaterial({map: lib.tex.adpanel, emissive: 0xffffff, emissiveMap: lib.tex.adpanel, emissiveIntensity: .25, roughness: .3});
        night.ad = lib.adMat;
      }
      add(inst(lib.sh.frame, lib.metal, items));
      add(inst(lib.sh.glass, lib.glassMat, items, {shadow: false}));
      add(inst(lib.sh.ad, lib.adMat, items, {shadow: false}));
      }
    }
    // verkeerslichten: per binnenkomende tak een paal rechts van de weg, 8 m voor het kruispunt
    if (b.junction) {
      const items = [], itemsB = [];
      for (const i of b.junction) {
        const n = RW.roads[i];
        for (const j of RW.undirected[i]) {
          const m = RW.roads[j];
          if (!m[4].includes(i)) continue; // alleen takken waarover verkeer binnenkomt
          let dx = n[0] - m[0], dz = n[1] - m[1];
          const L = Math.hypot(dx, dz);
          if (L < 12) continue;
          dx /= L; dz /= L;
          const rx = -dz, rz = dx; // rechts van de rijrichting (x oost, z zuid)
          const bx = n[0] - dx * 9, bz = n[1] - dz * 9;
          const off = RW.sidewalkOffset(bx, bz, rx, rz, 2, 14);
          if (off === null) continue;
          const px = bx + rx * (off - .6), pz = bz + rz * (off - .6);
          if (RW.solidAt(px, pz)) continue;
          (Math.abs(dx) > Math.abs(dz) ? items : itemsB).push([px, y(px, pz), pz, Math.atan2(-dx, -dz)]);
        }
      }
      const all = items.concat(itemsB);
      add(inst(lib.sig.pole, lib.metal, all));
      add(inst(lib.sig.housing, lib.metal, all));
      lib.sig.lamps.forEach((geo, k) => { add(inst(geo, night.signal[k], items, {shadow: false})); add(inst(geo, night.signalB[k], itemsB, {shadow: false})); });
    }
    // geparkeerde fietsen in rijtjes op de stoep
    if (b.bikes) {
      const items = [], cols = [], racks = [], scooters = [], bins = [];
      const palette = [0x1c1c1c, 0x1c1c1c, 0x2a3d5c, 0x5a1d1d, 0x2c4a33, 0xd8d4c8, 0x6a6a66, 0x3a2a20];
      for (const i of b.bikes) {
        const n = RW.roads[i], o = RW.roads[n[4][0] ?? [...RW.undirected[i]][0]];
        if (!o) continue;
        let dx = o[0] - n[0], dz = o[1] - n[1];
        const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
        const side = hash(i * 3) < .5 ? 1 : -1, rx = -dz * side, rz = dx * side;
        const off = RW.sidewalkOffset(n[0] + dx * 6, n[1] + dz * 6, rx, rz, 2, 15);
        if (off === null) continue;
        const cnt = 2 + Math.floor(hash(i * 5) * 6);
        for (let k = 0; k < cnt; k++) {
          const px = n[0] + dx * (6 + k * .75) + rx * (off + 1.4), pz = n[1] + dz * (6 + k * .75) + rz * (off + 1.4);
          const s = RW.surf(px, pz);
          if (s !== SURF.TILES && s !== SURF.PAVING) continue;
          items.push([px, y(px, pz), pz, Math.atan2(rx, rz) + (hash(i + k) - .5) * .25, 1, (hash(i * 9 + k) - .5) * .12]);
          if (k % 2 === 0) racks.push([px + dx * .37, y(px, pz), pz + dz * .37, Math.atan2(rx, rz), 1, 0]);
          cols.push(new THREE.Color(palette[Math.floor(hash(i * 11 + k) * palette.length)]));
        }
        // aan het eind van het rijtje soms een scooter, elders een paar kliko's tegen de gevel
        const ex = n[0] + dx * (6 + cnt * .75 + .6) + rx * (off + 1.3), ez = n[1] + dz * (6 + cnt * .75 + .6) + rz * (off + 1.3);
        if (hash(i * 17) < .3 && !RW.solidAt(ex, ez)) scooters.push([ex, y(ex, ez), ez, Math.atan2(rx, rz) + (hash(i * 19) - .5) * .4]);
        if (hash(i * 23) < .25) for (let k = 0; k < 1 + Math.floor(hash(i * 29) * 3); k++) {
          const bx = n[0] - dx * (2 + k * .65) + rx * (off + 3.2), bz = n[1] - dz * (2 + k * .65) + rz * (off + 3.2);
          if (!RW.solidAt(bx, bz) && RW.solidAt(bx + rx * 1.2, bz + rz * 1.2)) bins.push([bx, y(bx, bz), bz, Math.atan2(-rx, -rz) + (hash(i + k * 7) - .5) * .3]);
        }
      }
      add(inst(lib.bike, lib.bikeMat, items, {colors: cols}));
      add(inst(lib.rack, lib.metal, racks));
      if (RW.models.scooter) add(modelInst(RW.models.scooter, scooters));
      if (RW.models.wheelie_bin) add(modelInst(RW.models.wheelie_bin, bins, false));
    }
    // wegmarkeringen: onderbroken middenlijn op tweerichtingswegen met asfalt
    if (b.edge) {
      const P = [];
      for (const [i, j, two] of b.edge) {
        const a = RW.roads[i], c = RW.roads[j];
        const dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz);
        if (L < 4) continue;
        const ux = dx / L, uz = dz / L, rx = -uz, rz = ux;
        const lanes = two ? [0] : [];
        for (const off of lanes) {
          for (let s = 1.5; s < L - 1.5; s += 9) {
            const e = Math.min(L - 1.5, s + 3);
            const x1 = a[0] + ux * s + rx * off, z1 = a[1] + uz * s + rz * off, x2 = a[0] + ux * e + rx * off, z2 = a[1] + uz * e + rz * off;
            if (RW.surf((x1 + x2) / 2, (z1 + z2) / 2) !== SURF.ASPHALT || RW.erasmusLand?.((x1 + x2) / 2, (z1 + z2) / 2)) continue;
            const y1 = RW.height(x1, z1, a[2]) + .02, y2 = RW.height(x2, z2, c[2]) + .02, w = .07;
            P.push(x1 - rx * w, y1, z1 - rz * w, x1 + rx * w, y1, z1 + rz * w, x2 + rx * w, y2, z2 + rz * w,
              x1 - rx * w, y1, z1 - rz * w, x2 + rx * w, y2, z2 + rz * w, x2 - rx * w, y2, z2 - rz * w);
          }
        }
      }
      if (P.length) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
        geo.computeVertexNormals();
        const m = new THREE.Mesh(geo, lib.lineMat); m.receiveShadow = true; add(m);
      }
    }
    // zebrapaden + stopstreep op elke inkomende tak van een kruispunt met verkeerslichten,
    // en kantstrepen langs brede rijbanen (breedte gemeten op het BGT-oppervlakteraster)
    {
      const Z = [];
      const quad = (cx, cz, ux, uz, along0, along1, across0, across1, lift = .028) => {
        const rx = -uz, rz = ux;
        const P = [[along0, across0], [along1, across0], [along1, across1], [along0, across1]].map(([a, c]) => {
          const x = cx + ux * a + rx * c, z = cz + uz * a + rz * c; return [x, RW.height(x, z, 99) + lift, z];
        });
        for (const k of [0, 2, 1, 0, 3, 2]) Z.push(...P[k]);
      };
      const asphaltSpan = (x, z, rx, rz) => {
        let l = 0, r = 0;
        for (let d = .5; d < 14; d += .5) { if (RW.surf(x - rx * d, z - rz * d) !== SURF.ASPHALT) break; l = d; }
        for (let d = .5; d < 14; d += .5) { if (RW.surf(x + rx * d, z + rz * d) !== SURF.ASPHALT) break; r = d; }
        return [l, r];
      };
      const zebraAt = [];
      const sig = signalJunctions(RW);
      const xGrid = crossingGrid(RW);
      // stopstreep 1 m vóór het zebrapad (kant van het kruispunt af), over de rijstroken naar het kruispunt toe
      const stopLine = (x, z, ux, uz, half, l, r, info) => {
        if (!info || !info.side) return;
        const a0 = info.dir > 0 ? half + 1 : -half - 1.35, a1 = a0 + .35;
        const c0 = info.side === 'right' ? .15 : -l + .2, c1 = info.side === 'left' ? -.15 : r - .2;
        if (c1 - c0 > 1.5) quad(x, z, ux, uz, a0, a1, c0, c1);
      };
      if (b.junction) for (const i of b.junction) {
        const n = RW.roads[i];
        for (const j of RW.undirected[i]) {
          const m = RW.roads[j];
          let dx = m[0] - n[0], dz = m[1] - n[1];
          const L = Math.hypot(dx, dz);
          if (L < 16) continue;
          dx /= L; dz /= L;
          // verbindingsstukken binnen één groot kruispunt krijgen geen zebrapad; echte OSM-oversteekplaats op deze tak gaat voor
          if (internalArm(RW.roads, RW.undirected, i, j, 40, sig)) continue;
          if (xGrid && crossingOnArm(xGrid, n[0], n[1], dx, dz)) continue;
          const rx = -dz, rz = dx;
          const cx = n[0] + dx * 7.5, cz = n[1] + dz * 7.5;
          if (RW.surf(cx, cz) !== SURF.ASPHALT) continue;
          const [l, r] = asphaltSpan(cx, cz, rx, rz);
          const w = l + r;
          if (w < 4.5 || w > 22) continue;
          // strepen 0,5 m breed om de 1 m, 3,5 m lang in looprichting = langs de weg
          for (let c = -l + .4; c < r - .45; c += 1.0) quad(cx, cz, dx, dz, -1.75, 1.75, c, c + .5);
          zebraAt.push([cx, cz]);
          stopLine(cx, cz, dx, dz, 1.75, l, r, stopLineSide(RW.roads, i, j, dx, dz, cx, cz, i));
        }
      }
      // OSM-zebrapaden (niet dubbel met die bij verkeerslichten); strepen evenwijdig aan de rijrichting
      if (b.zebra) for (const [x, z] of b.zebra) {
        if (zebraAt.some(([zx, zz]) => (zx - x) ** 2 + (zz - z) ** 2 < 36)) continue;
        if (RW.surf(x, z) !== SURF.ASPHALT) continue;
        // richting: van de wegsegmenten binnen 12 m het segment waarover de oversteek het kortst is
        // (het dichtstbijzijnde segment ligt bij kruispunten vaak op de dwarsweg → scheve zebra midden op de kruising)
        let sd = null, l = 0, r = 0, w = 1e9;
        for (const i of nodesNear(x, z)) {
          const a = RW.roads[i];
          for (const j of RW.undirected[i]) {
            const c = RW.roads[j], dx = c[0] - a[0], dz = c[1] - a[1], L2 = dx * dx + dz * dz;
            if (L2 < 1) continue;
            const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2));
            if (Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) > 12) continue;
            const L = Math.sqrt(L2), ux = dx / L, uz = dz / L;
            const [l1, r1] = asphaltSpan(x, z, -uz, ux);
            if (l1 + r1 < w - .5 || (Math.abs(l1 + r1 - w) <= .5 && sd && Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) < sd.d)) {
              sd = {ux, uz, i, j, d: Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z)}; l = l1; r = r1; w = l1 + r1;
            }
          }
        }
        if (!sd) continue;
        if (w < 3 || w > 22) continue;
        for (let c = -l + .4; c < r - .45; c += 1.0) quad(x, z, sd.ux, sd.uz, -1.5, 1.5, c, c + .5);
        zebraAt.push([x, z]);
        // stopstreep als de oversteek bij een kruispunt met verkeerslichten ligt
        let c = -1, cd = 45 * 45;
        for (const k of nodesNear(x, z)) {
          if (!sig.has(k)) continue;
          const d = (RW.roads[k][0] - x) ** 2 + (RW.roads[k][1] - z) ** 2;
          if (d < cd) { cd = d; c = k; }
        }
        if (c >= 0) stopLine(x, z, sd.ux, sd.uz, 1.5, l, r, stopLineSide(RW.roads, sd.i, sd.j, sd.ux, sd.uz, x, z, c));
      }
      if (b.edge) for (const [i, j, two] of b.edge) {
        const a = RW.roads[i], c = RW.roads[j];
        const dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz);
        if (L < 14) continue;
        const ux = dx / L, uz = dz / L, rx = -uz, rz = ux;
        let k = 0;
        for (let s0 = 6; s0 < L - 6; s0 += 4, k++) {
          const x = a[0] + ux * s0, z = a[1] + uz * s0;
          if (RW.surf(x, z) !== SURF.ASPHALT || RW.erasmusLand?.(x, z)) continue;
          // geen kant- en strookstrepen op het kruispuntvlak zelf
          if (nodesNear(x, z).some(q => RW.undirected[q].size >= 3 && (RW.roads[q][0] - x) ** 2 + (RW.roads[q][1] - z) ** 2 < 144)) continue;
          const [l, r] = asphaltSpan(x, z, rx, rz);
          const w = l + r;
          if (w < 6.5) continue;
          // kantstreep 0,3 m uit de rand, 0,12 m breed, segmenten van 4 m (volgt de bochten)
          quad(x, z, ux, uz, 0, 4, -l + .25, -l + .37);
          quad(x, z, ux, uz, 0, 4, r - .37, r - .25);
          // rijstrookscheiding op eenrichtingsrijbanen (gescheiden rijbanen): stroken van ±3,2 m,
          // onderbroken streep 3 m / 9 m (NL binnen de bebouwde kom), 0,10 m breed
          if (!two && w < 17 && k % 3 === 0) {
            const nl = Math.round((w - .6) / 3.2);
            for (let q = 1; q < nl; q++) { const o = -l + .3 + (w - .6) * q / nl; quad(x, z, ux, uz, 0, 3, o - .05, o + .05); }
          }
        }
      }
      if (Z.length) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Z), 3));
        geo.computeVertexNormals();
        const m = new THREE.Mesh(geo, lib.lineMat); m.receiveShadow = true; add(m);
      }
    }
    // tramrails: twee stalen staven (1435 mm) met groef, iets boven het wegdek
    if (b.rail) {
      const R = [], Gr = [];
      for (const [ax, az, bx, bz] of b.rail) {
        const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
        if (L < .2) continue;
        const ux = dx / L, uz = dz / L, rx = -uz, rz = ux;
        const n = Math.max(1, Math.ceil(L / 4));
        for (let k = 0; k < n; k++) {
          const t0 = k / n, t1 = (k + 1) / n;
          const x1 = ax + dx * t0, z1 = az + dz * t0, x2 = ax + dx * t1, z2 = az + dz * t1;
          const ya = RW.height(x1, z1, 99) , yb = RW.height(x2, z2, 99);
          for (const g of [-.7175, .7175]) {
            const quad = (arr, off, w, h) => {
              const ox = rx * (g + off), oz = rz * (g + off);
              arr.push(x1 + ox - rx * w, ya + h, z1 + oz - rz * w, x1 + ox + rx * w, ya + h, z1 + oz + rz * w, x2 + ox + rx * w, yb + h, z2 + oz + rz * w,
                x1 + ox - rx * w, ya + h, z1 + oz - rz * w, x2 + ox + rx * w, yb + h, z2 + oz + rz * w, x2 + ox - rx * w, yb + h, z2 + oz - rz * w);
            };
            quad(R, .03, .035, .025);
            quad(Gr, -.03, .03, .012);
          }
        }
      }
      for (const [arr, mat] of [[R, lib.railMat], [Gr, lib.grooveMat]]) {
        if (!arr.length) continue;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(arr), 3));
        geo.computeVertexNormals();
        const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; add(m);
      }
    }
  }
  // struiken in plantvakken (BGT-klasse 'heesters/plantenperk')
  if (RW.models.shrub) {
    const items = [], CS = RW.chunkSize;
    const x0 = RW.area.x0 + ch.cx * CS, z0 = RW.area.z0 + ch.cz * CS;
    let k = 0;
    for (let zz = z0 + 1.5; zz < z0 + CS; zz += 3.2) for (let xx = x0 + 1.5; xx < x0 + CS; xx += 3.2) {
      k++;
      if (RW.surf(xx, zz) !== SURF.PLANT) continue;
      const h = hash(k + ch.cx * 7919 + ch.cz * 104729);
      if (h > .55) continue;
      const jx = xx + (hash(k * 3) - .5) * 2, jz = zz + (hash(k * 5) - .5) * 2;
      items.push([jx, y(jx, jz), jz, h * 40, .7 + hash(k * 7) * .7]);
    }
    add(modelInst(RW.models.shrub, items, false));
  }
  return g.children.length ? g : null;
}

// Verkeerslichten: twee assen (overwegend oost-west = A, noord-zuid = B), elk groen 9 s, oranje 3 s, rood 12 s.
export const SIGNAL = {clock: 0};
export function signalState(dx, dz) {
  const t = (SIGNAL.clock + (Math.abs(dx) > Math.abs(dz) ? 0 : 12)) % 24;
  return t < 9 ? 2 : t < 12 ? 1 : 0;
}
let sigSet = null;
// knopen (indices in RW.roads) met verkeerslichten — zelfde selectie als de geplaatste palen
export function signalJunctions(RW) {
  if (sigSet) return sigSet;
  // echte verkeerslichten uit OpenStreetMap (osm.json); zonder die laag de oude schatting
  if (RW.osm && RW.osm.signals && RW.osm.roadsCount === RW.roads.length) return (sigSet = signalNodes(RW.roads, RW.osm.signals));
  const N = RW.roads, und = N.map(() => new Set());
  N.forEach((n, i) => n[4].forEach(j => { und[i].add(j); und[j].add(i); }));
  sigSet = new Set();
  N.forEach((n, i) => { if (und[i].size >= 3 && n[3] < 1.5 && hash(i * 7) < .75) sigSet.add(i); });
  return sigSet;
}
export function updatePropsNight(f, dt = 0) {
  night.f = f;
  SIGNAL.clock = (SIGNAL.clock + dt) % 24;
  if (night.lamp) night.lamp.emissiveIntensity = f * 3.2;
  if (night.pool) { night.pool.opacity = f * .5; night.pool.visible = f > .02; }
  if (night.ad) night.ad.emissiveIntensity = .25 + f * 1.2;
  if (!night.signal.length) return;
  const sa = signalState(1, 0), sb = signalState(0, 1);
  const set = (mats, st) => mats.forEach((m, i) => { m.emissiveIntensity = i === st ? 2.4 + f * 2 : 0; m.color.setHex(i === st ? 0x333333 : 0x111111); });
  set(night.signal, sa); set(night.signalB, sb);
}
