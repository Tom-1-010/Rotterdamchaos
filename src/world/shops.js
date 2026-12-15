// Begaanbare winkels in echte panden (fase E): public/world/shops.json (tools/worldgen/shops-build.mjs) koppelt
// OSM-zaken aan een binnenruimte in de 3D BAG-voetafdruk. Hier: interieur registreren (RW.addInterior: botsing,
// vloerhoogte, camera), de gevelshader ter plekke wegsnijden (facades.js setFacadeCuts) en dichtbij een eigen pui
// met deur, naambord, vloer, wanden, plafondlicht en inrichting bouwen (Sketchfab/Poly Haven-modellen, zie
// public/models/props/CREDITS.md). Interieurs worden gestreamd: gebouwd < 70 m, opgeruimd > 110 m.
import * as THREE from 'three';
import {Parts, canvasTex, noiseTexture, tileTexture, stdMat} from './building-kit.js';
import {furnish, shopHash, localToWorld} from './shops-plan.js';
import {setFacadeCuts, MAX_FACADE_CUTS} from './facades.js';
import {inZones} from './emc-data.js';

const BUILD_IN = 70, BUILD_OUT = 110, CUT_R = 160, CEIL_H = 3.4, GLASS_H = 2.75;
export const SHOPS = {list: [], built: 0, building: false};
let RWr = null, sceneR = null, M = null, checkT = 0, night = 0;

const KIND_COLOR = {super: '#0f5fa8', kebab: '#a3201b', snack: '#c4541a', cafe: '#3b2416', koffie: '#2d4a2b', bakker: '#7a4a1f', winkel: '#222831', apotheek: '#1d6e5e'};

export async function registerShops(RW, url) {
  RWr = RW;
  let data;
  try { data = await (await fetch(url)).json(); } catch (e) { console.warn('winkels niet geladen', e); return []; }
  for (const S of data.shops || []) {
    const I = {...S, door: {...S.door}};
    // alleen in panden met de nieuwe gevel (niet in fotomodel-landmarks) en niet over bestaande interieurs/replica's
    if (RW.facadeMask && !RW.facadeMask(I.cx, I.cz)) continue;
    const probe = [[0, 0], [-I.hw, -I.hd], [I.hw, -I.hd], [-I.hw, I.hd], [I.hw, I.hd]].map(([u, v]) => localToWorld(I, u * .9, v * .9));
    if (probe.some(([x, z]) => RW.interiorAt(x, z, -.5) || RW.structures?.zoneAt?.(x, RW.groundAt(x, z) + 1, z) ||
      (RW.emcZones?.length && inZones(x, z, RW.emcZones)) || (RW.pleinZones?.length && inZones(x, z, RW.pleinZones)))) continue;
    const [ox, oz] = localToWorld(I, I.door.u, -I.hd - 1.4);
    I.floor = RW.groundAt(ox, oz) + .06; I.ceil = I.floor + CEIL_H;
    // BGT-contour (met luifel/arcade) ligt soms meters vóór de 3D BAG-gevel: deurcorridor ruimer
    I.doorReach = 6.5;
    I.shop = true; I.layout = furnish(I.kind, I.hw, I.hd, I.id);
    RW.addInterior(I);
    // vaste inrichting als botsing (toonbanken, schappen, koelingen)
    for (const it of I.layout) {
      const w = it.box ? it.box[0] : it.w; if (!w || it.y) continue;
      const d = it.box ? it.box[2] : .7, c = Math.cos(it.yaw || 0), s = Math.sin(it.yaw || 0);
      const corner = (a, b) => [it.u + a * c + b * s, it.v - a * s + b * c];
      const P = [corner(-w / 2, -d / 2), corner(w / 2, -d / 2), corner(w / 2, d / 2), corner(-w / 2, d / 2)];
      for (let k = 0; k < 4; k++) RW.addInteriorWall(I, P[k][0], P[k][1], P[(k + 1) % 4][0], P[(k + 1) % 4][1]);
    }
    SHOPS.list.push(I);
  }
  return SHOPS.list;
}

/* ---------------- materialen ---------------- */
function mats() {
  if (M) return M;
  const lit = (m, k) => { m.emissive = new THREE.Color(0xfff1dc); m.emissiveMap = m.map || null; m.emissiveIntensity = k; m.userData.base = k; return m; };
  M = {
    floorTile: lit(stdMat({map: tileTexture('#d9d6cf', '#a9a59c', {n: 4}), roughness: .35}), .32),
    floorWood: lit(RWr.pbr('wood_floor', {color: 0xa07a56, size: 2, env: .35}).clone(), .25),
    wall: lit(stdMat({map: noiseTexture('#ece8e0', {amp: .03})}), .34),
    ceil: lit(stdMat({color: 0xf2f0ea, roughness: .9}), .4),
    counter: lit(stdMat({map: noiseTexture('#3a3d42', {amp: .05}), roughness: .5}), .12),
    top: lit(stdMat({color: 0xc9c4ba, roughness: .25}), .2),
    frame: stdMat({color: 0x2a2d31, roughness: .35, metalness: .8}),
    glass: new THREE.MeshStandardMaterial({color: 0xa8bcc4, roughness: .04, metalness: .15, transparent: true, opacity: .2, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.4}),
    panel: new THREE.MeshStandardMaterial({color: 0xffffff, emissive: 0xfff6e8, emissiveIntensity: 1.2, roughness: .6}),
    meat: stdMat({color: 0x8a4b22, roughness: .55}),
    steel: stdMat({color: 0xb8bcc0, roughness: .25, metalness: .9}),
    plinth: stdMat({color: 0x3c3f44, roughness: .6}),
  };
  M.lit = [M.floorTile, M.floorWood, M.wall, M.ceil, M.counter, M.top];
  return M;
}
const ACCENT = {super: '#2f6fb3', kebab: '#b8322a', snack: '#d97a1e', cafe: '#4a2e1c', koffie: '#3d5c3a', bakker: '#9a6b3c', winkel: '#5b6470', apotheek: '#2d8a76'};
const accCache = {};
function accentMat(kind) {
  return accCache[kind] || (accCache[kind] = (() => {
    const m = stdMat({map: tileTexture(ACCENT[kind] || '#666', '#e6e2da', {n: 6, jitter: .08}), roughness: .3});
    m.emissive = new THREE.Color(0xfff1dc); m.emissiveMap = m.map; m.emissiveIntensity = .22; m.userData.base = .22;
    M.lit.push(m); return m;
  })());
}
const MENU = {
  kebab: ['Döner broodje  6,50', 'Durum döner  7,50', 'Kapsalon  9,00', 'Lahmacun  4,50', 'Falafel schotel  10,-', 'Ayran  2,00'],
  snack: ['Patat  3,20', 'Frikandel  2,40', 'Kroket  2,60', 'Kapsalon  9,00', 'Bitterballen (8)  5,50', 'Cola  2,50'],
  koffie: ['Espresso  2,90', 'Cappuccino  3,60', 'Flat white  3,90', 'Latte  3,90', 'Thee  2,80', 'Appeltaart  4,50'],
  bakker: ['Volkoren  3,10', 'Krentenbol  0,95', 'Croissant  1,60', 'Appelflap  2,10', 'Tompouce  2,40', 'Slagroomtaart  18,-'],
};
function menuMat(I) {
  const m = new THREE.MeshStandardMaterial({roughness: .5, emissive: 0xffffff, emissiveIntensity: .5});
  m.map = m.emissiveMap = canvasTex(1024, 256, (g, w, h) => {
    g.fillStyle = '#16181b'; g.fillRect(0, 0, w, h);
    g.fillStyle = ACCENT[I.kind] || '#555'; g.fillRect(0, 0, w, 44);
    g.fillStyle = '#fff'; g.font = 'bold 34px Helvetica, Arial, sans-serif'; g.textAlign = 'center'; g.fillText(I.name.toUpperCase(), w / 2, 34);
    g.textAlign = 'left'; g.font = '30px Helvetica, Arial, sans-serif';
    (MENU[I.kind] || []).forEach((t, k) => { const [a, b] = t.split(/\s{2,}/); const x = 40 + (k % 2) * 500, y = 96 + Math.floor(k / 2) * 58; g.fillStyle = '#f2ede2'; g.fillText(a, x, y); g.fillStyle = '#f4c542'; g.textAlign = 'right'; g.fillText(b, x + 440, y); g.textAlign = 'left'; });
  });
  return m;
}
function signMat(I) {
  const m = new THREE.MeshStandardMaterial({roughness: .45, emissive: 0xffffff, emissiveIntensity: .35});
  m.map = m.emissiveMap = canvasTex(1024, 128, (g, w, h) => {
    g.fillStyle = KIND_COLOR[I.kind] || '#222'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, 0, w, 10);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = 74; g.font = `bold ${size}px Helvetica, Arial, sans-serif`;
    while (g.measureText(I.name).width > w - 60 && size > 30) { size -= 4; g.font = `bold ${size}px Helvetica, Arial, sans-serif`; }
    g.fillText(I.name, w / 2, h / 2 + 4);
  });
  m.userData.base = .35;
  return m;
}

/* ---------------- bouwen ---------------- */
async function buildShop(I) {
  const m = mats();
  const g = new THREE.Group(); g.name = 'winkel ' + I.name;
  g.position.set(I.cx, I.floor, I.cz); g.rotation.y = I.yaw; // lokaal: x = u, z = v (yaw zoals RW.addInterior)
  const P = new Parts(), {hw, hd} = I, H = CEIL_H, d0 = I.door.u - I.door.w / 2, d1 = I.door.u + I.door.w / 2;
  const wood = I.kind === 'cafe' || I.kind === 'koffie' || I.kind === 'bakker';
  // vloer, plafond, wanden (binnenkant)
  P.box(wood ? m.floorWood : m.floorTile, 0, -.05, 0, hw * 2, .1, hd * 2, 0, wood ? 2 : 1.2);
  P.box(m.ceil, 0, H + .05, 0, hw * 2, .1, hd * 2);
  P.wall(m.wall, [-hw, hd], [hw, hd], 0, H, .12, 2, -.06);
  // lambrisering / tegelband in de huiskleur van de zaak
  const acc = accentMat(I.kind);
  P.wall(acc, [-hw, hd - .07], [hw, hd - .07], 0, 1.2, .04, 1, -.02);
  P.wall(acc, [-hw + .07, -hd], [-hw + .07, hd], 0, 1.2, .04, 1, .02);
  P.wall(acc, [hw - .07, hd], [hw - .07, -hd], 0, 1.2, .04, 1, .02);
  P.wall(m.wall, [-hw, -hd], [-hw, hd], 0, H, .12, 2, .06);
  P.wall(m.wall, [hw, hd], [hw, -hd], 0, H, .12, 2, .06);
  // pui: glas met stijlen, deuropening, borstwering-plint, kopse dagkanten en een gevelband met naambord
  const v0 = -hd;
  for (const [a, b] of [[-hw, d0], [d1, hw]]) {
    if (b - a < .05) continue;
    P.box(m.glass, (a + b) / 2, .25 + GLASS_H / 2, v0, b - a, GLASS_H, .02);
    for (let u = a; u <= b + 1e-3; u += Math.max(.9, (b - a) / Math.max(1, Math.round((b - a) / 1.8)))) P.box(m.frame, u, .25 + GLASS_H / 2, v0, .07, GLASS_H, .1);
    P.box(m.frame, (a + b) / 2, .2, v0, b - a, .4, .14);
  }
  P.box(m.frame, I.door.u, GLASS_H + .27, v0, I.door.w, .1, .12);
  for (const u of [d0, d1]) P.box(m.frame, u, (GLASS_H + .25) / 2, v0, .1, GLASS_H + .25, .14);
  P.box(m.plinth, 0, GLASS_H + .3 + (H - GLASS_H - .3) / 2 + .05, v0 - .03, hw * 2 + .1, H - GLASS_H - .2, .18);
  P.box(m.plinth, 0, -.6, v0 - .05, hw * 2 + .2, 1.2, .2);
  for (const u of [-hw - .05, hw + .05]) P.box(m.plinth, u, H / 2 - .4, v0 - .2, .1, H + .8, .5); // dagkant tot in de gevellijn
  // plafondpanelen
  const panels = new Parts();
  for (const it of I.layout) if (it.light) panels.box(m.panel, it.u, H - .02, it.v, 1.2, .04, .3);
  for (const it of I.layout) {
    if (it.box) P.box(m[it.mat] || m.counter, it.u, (it.y || 0) + it.box[1] / 2, it.v, it.box[0], it.box[1], it.box[2], it.yaw || 0);
    if (it.spit || (it.fallback === 'spit' && !(await RWr.loadModel(it.m)))) { P.cyl(m.steel, it.u, 1.1, it.v, .02, .02, 1.5, 6); P.cyl(m.meat, it.u, 1.05, it.v, .16, .24, .75, 12); P.box(m.steel, it.u, 1.05, it.v + .35, .6, .9, .05); }
  }
  for (const it of I.layout) if (it.menu) {
    const mb = new THREE.Mesh(new THREE.PlaneGeometry(it.w, .8), menuMat(I));
    mb.position.set(it.u, 2.35, it.v - .05); mb.rotation.y = Math.PI; g.add(mb);
  }
  P.build(g, {shadow: false});
  panels.build(g, {shadow: false});
  // naambord op de gevelband (buitenkant)
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(hw * 2 - .4, 7.5), Math.min(.6, H - GLASS_H - .5)), signMat(I));
  sign.position.set(0, GLASS_H + .3 + (H - GLASS_H - .3) / 2 + .05, v0 - .13); sign.rotation.y = Math.PI; g.add(sign);
  g.userData.sign = sign.material;
  // inrichting: modellen (op aanvraag geladen), schaal op doelhoogte of -breedte
  const ids = [...new Set(I.layout.filter(it => it.m).map(it => it.m))];
  const models = Object.fromEntries(await Promise.all(ids.map(async id => [id, await RWr.loadModel(id)])));
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
  for (const id of ids) {
    const mod = models[id]; if (!mod) continue;
    if (!mod.width) { mod.geometry.computeBoundingBox(); const b = mod.geometry.boundingBox; mod.width = b.max.x - b.min.x; }
    const items = I.layout.filter(it => it.m === id);
    const im = new THREE.InstancedMesh(mod.geometry, mod.materials, items.length);
    items.forEach((it, k) => {
      const s = it.w ? it.w / mod.width : (it.h || mod.height) / mod.height;
      im.setMatrixAt(k, mtx.compose(pv.set(it.u, it.y || 0, it.v), q.setFromEuler(e.set(0, (it.yaw || 0) + Math.PI, 0)), sv.setScalar(s)));
    });
    im.castShadow = false; im.receiveShadow = true; im.computeBoundingSphere();
    g.add(im);
  }
  g.traverse(o => { if (o.isMesh) o.matrixAutoUpdate = true; });
  sceneR.add(g);
  return g;
}
function disposeShop(I) {
  const g = I.group; I.group = null; if (!g) return;
  g.parent?.remove(g);
  g.traverse(o => {
    if (!o.isMesh) return;
    if (!o.isInstancedMesh) o.geometry.dispose(); else o.dispose();
  });
  g.userData.sign?.map?.dispose(); g.userData.sign?.dispose();
  SHOPS.built--;
}

/* ---------------- per frame ---------------- */
export function updateShops(scene, camera, dt, nightF = 0) {
  sceneR = scene;
  if (!SHOPS.list.length) return;
  if (nightF !== night) { night = nightF; if (M) for (const mm of M.lit) mm.emissiveIntensity = mm.userData.base * (1 + night * .5); }
  checkT -= dt; if (checkT > 0) return; checkT = .4;
  const cx = camera.position.x, cz = camera.position.z;
  const near = [];
  for (const I of SHOPS.list) {
    const d = Math.hypot(I.cx - cx, I.cz - cz);
    if (d < CUT_R) near.push([d, I]);
    if (I.group && d > BUILD_OUT) disposeShop(I);
  }
  near.sort((a, b) => a[0] - b[0]);
  SHOPS.pending = near.filter(([d, I]) => d < BUILD_IN && !I.group).length;
  setFacadeCuts(near.slice(0, MAX_FACADE_CUTS).map(n => n[1]));
  if (!SHOPS.building) {
    const next = near.find(([d, I]) => d < BUILD_IN && !I.group);
    if (next) {
      const I = next[1]; SHOPS.building = true;
      buildShop(I).then(g => { I.group = g; SHOPS.built++; }).catch(e => console.warn('winkel', I.name, e)).finally(() => { SHOPS.building = false; });
    }
  }
  for (const I of SHOPS.list) if (I.group?.userData.sign) I.group.userData.sign.emissiveIntensity = .35 + night * .7;
}
export const shopsInfo = () => ({count: SHOPS.list.length, built: SHOPS.built, names: SHOPS.list.map(I => I.name), hash: shopHash(SHOPS.list.map(I => I.id).join())});
// camerastandpunten voor tests/QA: 'buiten' (pui vanaf de straat) of 'binnen' (vanaf de deur naar achteren)
export function shopCamera(id, mode = 'buiten') {
  const I = SHOPS.list.find(s => s.id === id || s.name === id); if (!I) return null;
  const P = (u, v, y) => { const [x, z] = localToWorld(I, u, v); return [x, I.floor + y, z]; };
  return mode === 'binnen' ? {position: P(I.door.u * .5, -I.hd + .6, 1.65), target: P(0, I.hd, 1.1)}
    : (() => { const [x, z] = localToWorld(I, I.door.u, -I.hd - 9); return {position: [x, RWr.groundAt(x, z) + 1.7, z], target: P(I.door.u, -I.hd, 1.8)}; })();
}
export function shopSpot(id) { const I = SHOPS.list.find(s => s.id === id || s.name === id); return I ? localToWorld(I, I.door.u, -I.hd + 1.2) : null; }
// startpunt op straat recht voor de deur, kijkend naar binnen (smoke-test: naar binnen lopen)
export function shopOutside(id, d = 3) { const I = SHOPS.list.find(s => s.id === id || s.name === id) || (id === undefined ? SHOPS.list[0] : null); if (!I) return null; const [x, z] = localToWorld(I, I.door.u, -I.hd - d); return {x, z, yaw: I.yaw, name: I.name}; }
