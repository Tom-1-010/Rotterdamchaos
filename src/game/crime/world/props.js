/* Gedeelde 3D-props en materialen voor de fictieve interieurs.
   Alle geometrie en materialen worden gecachet en waar mogelijk geïnstanceerd. */
import * as THREE from 'three';
import {getProduct} from '../data/products.js';

const geoCache = new Map();
const matCache = new Map();
const texCache = new Map();

export function boxGeo(w, h, d) {
  const k = `b:${w}:${h}:${d}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(k);
}
export function cylGeo(rt, rb, h, seg = 12) {
  const k = `c:${rt}:${rb}:${h}:${seg}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.CylinderGeometry(rt, rb, h, seg));
  return geoCache.get(k);
}
export function sphereGeo(r, seg = 12) {
  const k = `s:${r}:${seg}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2)));
  return geoCache.get(k);
}
export function mat(color, opts = {}) {
  const k = `${color}|${opts.roughness ?? .8}|${opts.metalness ?? 0}|${opts.emissive ?? 0}|${opts.emissiveIntensity ?? 1}|${opts.transparent ? opts.opacity : ''}`;
  if (!matCache.has(k)) {
    const m = new THREE.MeshStandardMaterial({
      color, roughness: opts.roughness ?? .8, metalness: opts.metalness ?? 0,
      emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.emissiveIntensity ?? 1,
      transparent: !!opts.transparent, opacity: opts.opacity ?? 1, side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
    matCache.set(k, m);
  }
  return matCache.get(k);
}
export function canvasTex(key, w, h, draw) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

export function addBox(parent, w, h, d, color, x, y, z, opts = {}) {
  const m = new THREE.Mesh(boxGeo(w, h, d), opts.material || mat(color, opts));
  m.position.set(x, y, z);
  m.castShadow = opts.cast ?? true; m.receiveShadow = opts.receive ?? true;
  if (opts.rotY) m.rotation.y = opts.rotY;
  if (opts.rotX) m.rotation.x = opts.rotX;
  if (opts.rotZ) m.rotation.z = opts.rotZ;
  parent.add(m);
  return m;
}

/** Fictief productpakketje voor in de 3D-wereld (interieur/pickup). */
export function makeProductProp(productId, scale = 1) {
  const p = typeof productId === 'string' ? getProduct(productId) : productId;
  const g = new THREE.Group();
  const spec = p?.model || {body: 0x2f7d4a, accent: 0x9fe0a8, shape: 'pouch'};
  const bodyMat = new THREE.MeshStandardMaterial({
    color: spec.body, roughness: .55, metalness: spec.glow ? .25 : .05,
    emissive: spec.glow ? spec.body : 0x000000, emissiveIntensity: spec.glow ? .45 : 0,
  });
  const accentMat = new THREE.MeshStandardMaterial({color: spec.accent, roughness: .4, metalness: .2});
  if (spec.shape === 'crystal' || spec.shape === 'gem') {
    const b = new THREE.Mesh(new THREE.OctahedronGeometry(.24, 0), bodyMat); b.position.y = .25; g.add(b);
    const a = new THREE.Mesh(new THREE.OctahedronGeometry(.1, 0), accentMat); a.position.y = .27; g.add(a);
  } else if (spec.shape === 'tube') {
    const b = new THREE.Mesh(cylGeo(.12, .12, .42, 12), bodyMat); b.position.y = .23; g.add(b);
    const a = new THREE.Mesh(cylGeo(.125, .125, .06, 12), accentMat); a.position.y = .7; g.add(a);
  } else if (spec.shape === 'box') {
    addBox(g, .38, .28, .26, 0, 0, .2, 0, {material: bodyMat});
    addBox(g, .4, .04, .28, 0, 0, .35, 0, {material: accentMat});
    addBox(g, .12, .16, .02, 0, 0, .2, .14, {material: accentMat});
  } else {
    const b = new THREE.Mesh(sphereGeo(.24, 12), bodyMat); b.scale.set(1, 1.15, .72); b.position.y = .27; g.add(b);
    addBox(g, .34, .07, .06, 0, 0, .48, 0, {material: accentMat});
  }
  g.scale.setScalar(scale);
  return g;
}

export function makeCashBundle() {
  const g = new THREE.Group();
  addBox(g, .42, .07, .22, 0x2f8a52, 0, .05, 0, {roughness: .7});
  addBox(g, .4, .015, .06, 0xd9c07a, 0, .09, 0, {roughness: .5});
  addBox(g, .34, .06, .2, 0x3aa862, 0, .12, .01, {roughness: .7, rotY: .15});
  return g;
}

export function makeCardboardBox(i = 0) {
  const g = new THREE.Group();
  const w = .55 + (i % 3) * .12, h = .42 + (i % 2) * .14, d = .48 + (i % 4) * .05;
  addBox(g, w, h, d, 0xa97c4c, 0, h / 2, 0, {roughness: .92});
  addBox(g, w + .02, .04, .05, 0xd8c09c, 0, h * .72, 0, {roughness: .9});
  return g;
}

export function makeCrate() {
  const g = new THREE.Group();
  addBox(g, .78, .5, .58, 0x3f6b53, 0, .25, 0, {roughness: .8, metalness: .1});
  addBox(g, .82, .08, .62, 0x2e4d3d, 0, .54, 0, {roughness: .75});
  addBox(g, .12, .52, .6, 0x263f33, -.33, .26, 0, {roughness: .8});
  addBox(g, .12, .52, .6, 0x263f33, .33, .26, 0, {roughness: .8});
  return g;
}

export function makeShelf(parent, width, height, levels, x = 0, z = 0, rotY = 0) {
  const g = new THREE.Group();
  const metal = mat(0x4b5259, {metalness: .55, roughness: .45});
  addBox(g, .06, height, .45, 0, -width / 2, height / 2, 0, {material: metal});
  addBox(g, .06, height, .45, 0, width / 2, height / 2, 0, {material: metal});
  for (let i = 0; i <= levels; i++) addBox(g, width + .08, .045, .45, 0, 0, i * (height / levels), 0, {material: mat(0x6d757c, {metalness: .4, roughness: .5})});
  // dozen op de planken
  for (let i = 0; i < levels; i++) {
    const count = Math.max(1, Math.floor(width / .62));
    for (let j = 0; j < count; j++) {
      if ((i + j) % 4 === 3) continue;
      const b = makeCardboardBox(i * 5 + j);
      b.position.set(-width / 2 + .35 + j * .62, i * (height / levels) + .045, 0);
      b.scale.setScalar(.78 + ((i + j) % 3) * .06);
      g.add(b);
    }
  }
  g.position.set(x, 0, z); g.rotation.y = rotY;
  parent.add(g);
  return g;
}

export function makeMachine(status = 'beschikbaar', productId = null, scale = 1) {
  const g = new THREE.Group();
  const body = mat(0x3c4652, {metalness: .45, roughness: .5});
  const dark = mat(0x20262e, {metalness: .35, roughness: .6});
  addBox(g, 1.05, 1.05, .72, 0, 0, .525, 0, {material: body});
  addBox(g, 1.12, .12, .78, 0, 0, 1.1, 0, {material: dark});
  addBox(g, .92, .18, .76, 0, 0, .14, 0, {material: dark});
  // deur/raampje
  addBox(g, .34, .62, .03, 0, -.24, .56, .375, {material: mat(0x1a2430, {emissive: status === 'bezig' ? 0x2a7fa0 : 0x10202a, emissiveIntensity: status === 'bezig' ? .45 : .2, metalness: .2, roughness: .3})});
  // statuslampjes
  const statusCol = status === 'bezig' ? 0x47d7ff : status === 'storing' ? 0xff3d3d : status === 'voltooid' ? 0x5cff8a : status === 'onderhoud' ? 0xffc14a : status === 'opslag_vol' ? 0xff8a3d : 0x6f7a86;
  const lampMat = new THREE.MeshStandardMaterial({color: statusCol, emissive: statusCol, emissiveIntensity: status === 'bezig' || status === 'storing' ? 2.4 : .8, roughness: .4});
  addBox(g, .08, .08, .03, 0, .34, .86, .375, {material: lampMat});
  addBox(g, .08, .08, .03, 0, .22, .86, .375, {material: lampMat});
  // fictief interactief scherm
  const scrTex = canvasTex('machine-screen-' + status, 256, 128, (c, w, h) => {
    c.fillStyle = '#0b1a24'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#5bd7ff'; c.font = '700 20px Arial'; c.fillText('FICTIEVE UNIT', 12, 28);
    c.fillStyle = status === 'storing' ? '#ff6b6b' : status === 'bezig' ? '#7dffbf' : '#e8c15a';
    c.font = '700 17px Arial';
    const labels = {bezig: 'CYCLUS ACTIEF', beschikbaar: 'GEREED', storing: 'STORING', voltooid: 'BATCH KLAAR', opslag_vol: 'OPSLAG VOL', onderhoud: 'ONDERHOUD', gepauzeerd: 'GEPAUZEERD'};
    c.fillText(labels[status] || status.toUpperCase(), 12, 62);
    c.fillStyle = '#8fa2b5'; c.font = '14px Arial'; c.fillText('Q-PUNTEN  •  ENERGIE', 12, 96);
    c.fillStyle = '#5bd7ff'; c.fillRect(16, 104, 120 + (status === 'bezig' ? 80 : 20), 6);
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(.38, .19), new THREE.MeshBasicMaterial({map: scrTex}));
  screen.position.set(.25, .62, .373); g.add(screen);
  // fictief productmonster
  if (productId) {
    const pp = makeProductProp(productId, .72);
    pp.position.set(.23, .19, .12); g.add(pp);
  }
  // kabels en ventilatorrooster
  addBox(g, .06, .06, .5, 0, -.56, .12, -.2, {material: mat(0x151515, {roughness: .9})});
  addBox(g, .34, .2, .03, 0, .02, .35, .375, {material: mat(0x10151b, {metalness: .3, roughness: .7})});
  for (let i = 0; i < 4; i++) addBox(g, .28, .015, .035, 0, .02, .28 + i * .045, .378, {material: mat(0x56616d, {metalness: .4})});
  g.scale.setScalar(scale);
  g.userData.statusLamp = lampMat;
  return g;
}

export function makeWorkbench(width = 1.9) {
  const g = new THREE.Group();
  addBox(g, width, .1, .8, 0, 0, .86, 0, {roughness: .7, material: mat(0x75624a, {roughness: .78})});
  addBox(g, .1, .82, .7, 0, -width / 2 + .08, .41, 0, {material: mat(0x3d444a, {metalness: .4, roughness: .55})});
  addBox(g, .1, .82, .7, 0, width / 2 - .08, .41, 0, {material: mat(0x3d444a, {metalness: .4, roughness: .55})});
  addBox(g, width - .18, .05, .68, 0, 0, .33, 0, {material: mat(0x474f56, {metalness: .35, roughness: .6})});
  // kleine fictieve tools en bakjes
  addBox(g, .34, .12, .26, 0, -width / 2 + .35, .97, .06, {roughness: .7, material: mat(0x2f6f9b, {roughness: .55})});
  addBox(g, .12, .22, .12, 0, width / 2 - .4, 1.02, -.1, {roughness: .5, material: mat(0x9b9b9b, {metalness: .5})});
  addBox(g, .26, .05, .3, 0, .1, .94, .12, {roughness: .8, material: mat(0xb08a5a, {roughness: .85})});
  return g;
}

export function makeShelfUnit() {
  const g = new THREE.Group();
  addBox(g, 1.1, 2.05, .46, 0, 0, 1.025, 0, {material: mat(0x4a4f55, {metalness: .4, roughness: .6})});
  addBox(g, .96, .04, .42, 0, 0, .5, 0, {material: mat(0x2b3036, {roughness: .8})});
  addBox(g, .96, .04, .42, 0, 0, 1.05, 0, {material: mat(0x2b3036, {roughness: .8})});
  addBox(g, .96, .04, .42, 0, 0, 1.6, 0, {material: mat(0x2b3036, {roughness: .8})});
  // kastdeurtjes/open vakken (linkerdeur is een draaipunt voor de open-animatie)
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-.46, 1.3, .235);
  addBox(doorPivot, .42, .42, .03, 0, .21, 0, 0, {material: mat(0x5b646e, {metalness: .25, roughness: .6})});
  addBox(doorPivot, .04, .12, .05, 0, .36, 0, .04, {material: mat(0xc9b26b, {metalness: .6, roughness: .35})});
  g.add(doorPivot);
  g.userData.doorPivot = doorPivot;
  addBox(g, .42, .42, .03, 0, .25, 1.3, .235, {material: mat(0x5b646e, {metalness: .25, roughness: .6})});
  return g;
}

export function makeComputerDesk() {
  const g = new THREE.Group();
  addBox(g, 2.0, .1, .85, 0, 0, .78, 0, {material: mat(0x6e583f, {roughness: .7})});
  addBox(g, .1, .74, .7, 0, -.88, .38, 0, {material: mat(0x343a40, {metalness: .35})});
  addBox(g, .1, .74, .7, 0, .88, .38, 0, {material: mat(0x343a40, {metalness: .35})});
  // monitor
  addBox(g, .62, .38, .04, 0, -.2, 1.18, -.12, {material: mat(0x14181e, {roughness: .35})});
  addBox(g, .08, .26, .08, 0, -.2, .91, -.12, {material: mat(0x2a3037, {metalness: .4})});
  addBox(g, .3, .02, .1, 0, -.2, .79, -.12, {material: mat(0x2a3037)});
  const scr = canvasTex('crime-desktop', 320, 192, (c, w, h) => {
    c.fillStyle = '#0a1620'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffca71'; c.font = '700 18px Arial'; c.fillText('ROTTERDAM HANDELSSYSTEEM', 14, 26);
    c.fillStyle = '#8fd6ff'; c.font = '15px Arial';
    ['Voorraad', 'Productie', 'Financiën', 'Personeel', 'Carrière'].forEach((t, i) => c.fillText('› ' + t, 18, 58 + i * 24));
    c.fillStyle = '#7dff9a'; c.fillRect(14, 164, 190, 5);
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(.54, .32), new THREE.MeshBasicMaterial({map: scr}));
  screen.position.set(-.2, 1.185, -.098); g.add(screen);
  // toetsenbord/muis
  addBox(g, .5, .03, .18, 0, -.2, .84, .12, {material: mat(0x23282e, {roughness: .7})});
  addBox(g, .07, .025, .11, 0, .08, .84, .12, {material: mat(0x23282e, {roughness: .7})});
  // bureaustoel
  const chair = new THREE.Group();
  addBox(chair, .5, .08, .5, 0, 0, .48, 0, {material: mat(0x22262b, {roughness: .8})});
  addBox(chair, .5, .55, .08, 0, 0, .8, -.22, {material: mat(0x22262b, {roughness: .8})});
  addBox(chair, .08, .44, .08, 0, 0, .24, 0, {material: mat(0x4a5158, {metalness: .4})});
  chair.position.set(0, 0, .78); chairsAdd(g, chair);
  return g;
}
function chairsAdd(parent, child) { parent.add(child); }

export function makePlant() {
  const g = new THREE.Group();
  const pot = new THREE.Mesh(cylGeo(.18, .13, .3, 10), mat(0x7a6a5a, {roughness: .9}));
  pot.position.y = .15; g.add(pot);
  const leafMat = mat(0x327a4e, {roughness: .8});
  for (let i = 0; i < 5; i++) {
    const leaf = new THREE.Mesh(sphereGeo(.12, 8), leafMat);
    leaf.scale.set(.7, 1.8, .35);
    leaf.position.set(Math.cos(i * 1.3) * .12, .48 + i * .05, Math.sin(i * 1.3) * .12);
    leaf.rotation.z = Math.cos(i * 1.3) * .5; leaf.rotation.x = Math.sin(i * 1.3) * .4;
    g.add(leaf);
  }
  return g;
}

export function makeSofa() {
  const g = new THREE.Group();
  const m = mat(0x3b4b5c, {roughness: .9});
  addBox(g, 1.7, .42, .78, 0, 0, .28, 0, {material: m});
  addBox(g, 1.7, .55, .22, 0, 0, .62, -.32, {material: m});
  addBox(g, .2, .5, .78, 0, -.76, .46, 0, {material: m});
  addBox(g, .2, .5, .78, 0, .76, .46, 0, {material: m});
  addBox(g, .7, .12, .56, 0, -.38, .53, .04, {material: mat(0x51657a, {roughness: .95})});
  addBox(g, .7, .12, .56, 0, .38, .53, .04, {material: mat(0x51657a, {roughness: .95})});
  return g;
}
