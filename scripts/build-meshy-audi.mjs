#!/usr/bin/env node
/* Bouwt het voertuigmodel `audi_rs3` uit een door Meshy (image-to-3d) gegenereerde mesh.
 *
 *   node scripts/build-meshy-audi.mjs --raw <model.glb> [--task <meshy-task-id>] [--preview <dir>]
 *
 * Invoer: de ruwe Meshy-GLB (1,6 M driehoeken, één samengesmolten mesh met baked textuur).
 * Uitvoer (public/assets/vehicle/rotterdamchaos/audi_rs3/):
 *   audi_rs3.glb / .lod1.glb / .lod2.glb   (Meshopt) + meshy_{base,normal,mr}.webp
 *   en het registerrecord in public/assets/registry.json.
 *
 * Wat er gebeurt:
 *   1. draaien/schalen naar spelcoördinaten (+z voor, lengte 4,389 m, wielen op y=0);
 *   2. wielen uit de volledige mesh knippen (cilinder om de assen) → losse draaipunten;
 *   3. rest versimpelen naar een fijne classificatiemesh en per driehoek indelen in
 *      ruiten, deuren, motorkap, achterklep, spiegels en lichten (geometrie + textuurkleur);
 *   4. elk onderdeel apart versimpelen (rand vergrendeld → geen naden) en als benoemd
 *      knooppunt in de standaard voertuig-GLB zetten. Het interieur (dashboard, stoelen,
 *      stuur, motorruimte, kofferruimte) komt uit de parametrische auteur
 *      (src/vehicles/authoring.js) en is zichtbaar door de transparante ruiten en deuropeningen;
 *   5. LOD1 (merged + wielen) en LOD2 (alles één mesh).
 * De textuur wordt als WebP naast de GLB gezet en door de runtime op het materiaal
 * `meshy_body` gelegd (zie src/vehicles/runtime.js), zodat LOD's één textuur delen. */
import fs from 'node:fs/promises';
import path from 'node:path';
import * as THREE from 'three';
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';
import {Document, NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import sharp from 'sharp';
import {createCanvas, ImageData as NapiImageData} from '@napi-rs/canvas';
import {getVehicleDef} from '../src/vehicles/catalog.js';
import {buildVehicleScene, buildVehicleMetadata} from '../src/vehicles/authoring.js';
import {ROOT, optimizeModel} from './lib/assets.mjs';
import {
  readRawModel, toGameSpace, decodeTexture, sampleLuma, extract, compact, simplifyMesh,
  translated, triCentroid, triNormal, triUV,
} from './lib/meshy-car.mjs';

const args = process.argv.slice(2);
const arg = (k, d = null) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const RAW = arg('--raw');
const TASK = arg('--task', '');
const PREVIEW = arg('--preview');
const ID = 'audi_rs3';
if (!RAW) { console.error('gebruik: node scripts/build-meshy-audi.mjs --raw <model.glb> [--task id] [--preview map]'); process.exit(2); }
const OUT = path.join(ROOT, 'public/assets/vehicle/rotterdamchaos', ID);
const REGISTRY = path.join(ROOT, 'public/assets/registry.json');
const def = getVehicleDef(ID);

// GLTFExporter gebruikt FileReader; Node heeft die niet standaard.
globalThis.FileReader = class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then(b => { this.result = b; this.onloadend?.(); }); }
  readAsDataURL(blob) { blob.arrayBuffer().then(b => { this.result = 'data:' + (blob.type || 'application/octet-stream') + ';base64,' + Buffer.from(b).toString('base64'); this.onloadend?.(); }); }
};

// authoring.js maakt een 1×1-canvas voor materiaaltexturen; in Node via @napi-rs/canvas.
function nodeCanvas() {
  const c = createCanvas(1, 1);
  c.convertToBlob = async ({type = 'image/png'} = {}) => new Blob([c.toBuffer('image/png')], {type});
  c.toBlob = (cb, type = 'image/png') => c.convertToBlob({type}).then(cb);
  return c;
}
globalThis.document = {createElement: tag => { if (tag !== 'canvas') throw new Error('alleen canvas in de assetbouwer'); return nodeCanvas(); }};
globalThis.ImageData = NapiImageData;

/* ---------- maten uit de gegenereerde mesh (gemeten, zie docs/vehicles.md) ---------- */
const WHEEL_R = 0.331;                 // bandstraal (m)
const AXLE_Z = {F: 1.3265, R: -1.398};  // wielassen (m, vanaf het midden van de lengte)
const SEAM = {front: 0.857, mid: -0.297, rear: -1.269}; // deurnaden (z)
const BELT_Y = 0.98;                   // onderkant zijruiten
const lap0 = Date.now();
const lap = m => console.log(`  ${((Date.now() - lap0) / 1000).toFixed(1)}s ${m}`);

/* ---------- 1. lezen + naar spelcoördinaten ---------- */
const raw = await readRawModel(RAW);
const g = toGameSpace(raw, {length: def.body.L});
const nTri = g.idx.length / 3;
lap(`ruwe mesh gelezen (${nTri} driehoeken, schaal ${g.scale.toFixed(4)})`);

/* ---------- 2. wielen ---------- */
const wheelT = {FL: [], FR: [], RL: [], RR: []}, restT = [];
for (let t = 0; t < nTri; t++) {
  const [x, y, z] = triCentroid(g, t);
  let key = null;
  if (Math.abs(x) > 0.45) {
    for (const [ax, az] of [['F', AXLE_Z.F], ['R', AXLE_Z.R]]) if (Math.hypot(y - WHEEL_R, z - az) <= WHEEL_R + 0.012) key = ax + (x < 0 ? 'L' : 'R');
  }
  if (key) wheelT[key].push(t); else restT.push(t);
}
const wheels = {};
for (const key of Object.keys(wheelT)) {
  const m = extract(g, wheelT[key]);
  let minX = 1e9, maxX = -1e9;
  for (let i = 0; i < m.pos.length; i += 3) { minX = Math.min(minX, m.pos[i]); maxX = Math.max(maxX, m.pos[i]); }
  const pivot = [(minX + maxX) / 2, WHEEL_R, key[0] === 'F' ? AXLE_Z.F : AXLE_Z.R];
  const make = async (tris, opts) => translated(await simplifyMesh(m, tris, opts), pivot);
  wheels[key] = {
    pivot,
    lod0: await make(2400, {error: 0.05}),
    lod1: await make(650, {error: 0.4, uvWeight: 0.2, nrmWeight: 0.3}),
    lod2: await make(220, {error: 0.8, uvWeight: 0.05, nrmWeight: 0.3}),
  };
}
lap('wielen geknipt: ' + Object.entries(wheels).map(([k, w]) => `${k} ${w.lod0.idx.length / 3}`).join(', '));

/* ---------- 3. classificeren ---------- */
const restFull = extract(g, restT);
const fine = await simplifyMesh(restFull, 160000, {error: 0.01});
lap(`classificatiemesh ${fine.idx.length / 3} driehoeken`);
const baseImg = await decodeTexture(raw.textures.base);
const px2g = (px, py) => { const rx = (px - 550) / 700, ry = -0.05 - (py - 350) / 700; return [-rx * g.scale, (ry + 0.3106) * g.scale]; }; // [z,y]
const poly = pts => pts.map(p => px2g(...p));
const GLASS_POLY = [
  poly([[335, 244], [636, 235], [636, 142], [455, 142]]),
  poly([[680, 235], [888, 226], [850, 145], [682, 140]]),
  poly([[872, 152], [990, 222], [910, 222]]),
];
const inPoly = (pt, pl) => { let c = false; for (let i = 0, j = pl.length - 1; i < pl.length; j = i++) { const [xi, yi] = pl[i], [xj, yj] = pl[j]; if (((yi > pt[1]) !== (yj > pt[1])) && (pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi)) c = !c; } return c; };
const WS = [[1.015, 0.977], [0.330, 1.318]]; // voorruit (z,y): voet en bovenrand
const nF = fine.idx.length / 3;
let cls = new Array(nF);
// door-/ruitgrenzen volgen de A- en C-stijl i.p.v. een rechte lijn
const zFront = y => (y < BELT_Y ? SEAM.front : SEAM.front - (y - BELT_Y) / (1.31 - BELT_Y) * (SEAM.front - 0.28));
const zRear = y => (y < BELT_Y ? SEAM.rear : SEAM.rear + (y - BELT_Y) / (1.31 - BELT_Y) * 0.2);
for (let t = 0; t < nF; t++) {
  const [x, y, z] = triCentroid(fine, t), [nx, ny, nz] = triNormal(fine, t), [u, v] = triUV(fine, t);
  const side = x < 0 ? 'L' : 'R';
  const rgb = (() => { const xx = Math.min(baseImg.width - 1, Math.floor((u - Math.floor(u)) * baseImg.width)), yy = Math.min(baseImg.height - 1, Math.floor((v - Math.floor(v)) * baseImg.height)); const o = (yy * baseImg.width + xx) * 3; return [baseImg.data[o], baseImg.data[o + 1], baseImg.data[o + 2]]; })();
  const lum = sampleLuma(baseImg, u, v);
  const sideGlass = Math.abs(x) > 0.55 && Math.abs(nx) > 0.25 && GLASS_POLY.some(p => inPoly([z, y], p));
  const dz = WS[1][0] - WS[0][0], dy = WS[1][1] - WS[0][1], dist = ((z - WS[0][0]) * dy - (y - WS[0][1]) * dz) / Math.hypot(dz, dy);
  let c = 'body';
  if (Math.abs(x) < 0.62 && z > 0.36 && z < 1.0 && Math.abs(dist) < 0.035 && ny > 0.25 && nz > 0.3) c = 'glass';
  else if (z < -1.5 && y > 1.0 && Math.abs(x) < 0.64 && lum < 0.2 && nz < -0.15) c = 'glass';
  else if (z < -1.9 && y > 0.7 && y < 1.1 && Math.abs(x) > 0.1 && rgb[0] > 90 && rgb[1] < rgb[0] * 0.45 && rgb[2] < rgb[0] * 0.5) c = 'taillight';
  else if (Math.abs(x) > 0.885 && y > 0.9 && y < 1.3 && z > 0.55 && z < 1.25) c = 'mirror' + side;
  else if (Math.abs(x) > 0.6 && Math.abs(nx) > 0.25 && Math.sign(nx) === Math.sign(x) && y > 0.264 && y < 1.31 && z < zFront(y) && z > zRear(y) && !(y > BELT_Y && !sideGlass && (z > zFront(y) - 0.04))) {
    c = 'door_' + (z > SEAM.mid ? 'F' : 'R') + side + (sideGlass ? '_glass' : '');
  } else if (sideGlass) c = 'glass';
  else if (ny > 0.7 && y > 0.8 && z > 1.0 && z < 2.05 && Math.abs(x) < 0.65) c = 'hood';
  else if (z < -1.6 && y > 0.9 && Math.abs(x) < 0.74 && (nz < -0.25 || ny > 0.55)) c = 'trunk';
  cls[t] = c;
}
// ruis wegwerken: een driehoek die door ≥2 buren van één andere klasse omringd wordt, neemt die over
{
  const edge = new Map();
  const key = (a, b) => (a < b ? a * 4294967296 + b : b * 4294967296 + a);
  for (let t = 0; t < nF; t++) for (let k = 0; k < 3; k++) {
    const e = key(fine.idx[t * 3 + k], fine.idx[t * 3 + (k + 1) % 3]);
    (edge.get(e) || edge.set(e, []).get(e)).push(t);
  }
  const nb = Array.from({length: nF}, () => []);
  for (const list of edge.values()) if (list.length === 2) { nb[list[0]].push(list[1]); nb[list[1]].push(list[0]); }
  for (let pass = 0; pass < 4; pass++) {
    const next = cls.slice();
    for (let t = 0; t < nF; t++) {
      const count = {};
      for (const o of nb[t]) count[cls[o]] = (count[cls[o]] || 0) + 1;
      let best = null, bc = 0;
      for (const [k, v] of Object.entries(count)) if (v > bc) { best = k; bc = v; }
      if (best && best !== cls[t] && bc >= 2 && !count[cls[t]]) next[t] = best;
    }
    cls = next;
  }
}
const groups = {};
cls.forEach((c, t) => (groups[c] ||= []).push(t));
lap('geclassificeerd: ' + Object.entries(groups).map(([k, v]) => `${k} ${v.length}`).join(', '));

/* ---------- 4. onderdelen versimpelen ---------- */
const TARGET = {body: 17000, glass: 500, taillight: 300, hood: 1300, trunk: 1500, mirrorL: 350, mirrorR: 350};
const part = async (name, tris, {lock = true} = {}) => {
  if (!groups[name]) return null;
  const m = extract(fine, groups[name]);
  return simplifyMesh(m, tris, {error: 0.02, lockBorder: lock});
};
const parts = {};
for (const name of Object.keys(groups)) {
  const tgt = TARGET[name] ?? (name.endsWith('_glass') ? 350 : name.startsWith('door_') ? 1900 : 800);
  parts[name] = await part(name, tgt);
}
lap('onderdelen versimpeld: ' + Object.entries(parts).map(([k, v]) => `${k} ${v.idx.length / 3}`).join(', '));

/* ---------- 5. basis (interieur) uit de parametrische auteur ---------- */
async function exportScene(scene) {
  const buf = await new GLTFExporter().parseAsync(scene, {binary: true, onlyVisible: true, trs: false});
  const tmp = path.join(OUT, '_base.tmp.glb');
  await fs.writeFile(tmp, Buffer.from(buf));
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(tmp);
  await fs.rm(tmp, {force: true});
  return doc;
}
await fs.mkdir(OUT, {recursive: true});
const doc = await exportScene(buildVehicleScene(def, {lod: 0}));
const sceneRoot = doc.getRoot().getDefaultScene();
const vehicleNode = sceneRoot.listChildren().find(n => n.getName() === 'vehicle') || sceneRoot.listChildren()[0];
const byName = n => vehicleNode.listChildren().find(c => c.getName() === n);
const REMOVE = ['body', 'hood', 'trunk', 'lights', 'mirrors', 'wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR',
  'trim_merged', 'gloss_black_merged', 'paint_plain_merged', 'exhaust_merged', 'badge_merged', 'taillight_merged',
  'reverse_merged', 'indicator_merged', 'plate_light_merged', 'door_FL', 'door_FR', 'door_RL', 'door_RR', 'chrome_merged'];
const oldDoor = {};
for (const n of vehicleNode.listChildren()) {
  if (n.getName().startsWith('door_')) oldDoor[n.getName()] = n;
}
const cards = {}; // binnenpanelen van de deuren (blijven zichtbaar bij open deur)
for (const [k, n] of Object.entries(oldDoor)) cards[k] = n.listChildren().find(c => c.getName().endsWith('_card'));
for (const name of REMOVE) {
  const n = byName(name);
  if (!n) continue;
  if (name.startsWith('door_')) continue; // pas na het hergebruiken van de kaarten
  vehicleNode.removeChild(n);
}
for (const n of ['interior_merged', 'dash_merged', 'screen_merged', 'fabric_merged', 'engine_bay_merged', 'engine_bay', 'bumpers', 'badges']) { const x = byName(n); if (x) vehicleNode.removeChild(x); }
for (const n of vehicleNode.listChildren().filter(c => c.getName() === '_static')) vehicleNode.removeChild(n);
const glassMat = doc.getRoot().listMaterials().find(m => m.getName() === 'glass');
if (!glassMat) throw new Error('basismodel heeft geen glass-materiaal');
const buffer = doc.getRoot().listBuffers()[0];

const bodyMat = doc.createMaterial('meshy_body').setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(1).setMetallicFactor(1);
const lampMat = (name, color, emissive) => doc.createMaterial(name).setBaseColorFactor([...color, 1]).setEmissiveFactor(emissive).setRoughnessFactor(.25).setMetallicFactor(0);
const tailMat = lampMat('taillight', [0.55, 0.02, 0.02], [0, 0, 0]);
const meshOf = (mesh, mat, name) => {
  const prim = doc.createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(mesh.pos).setBuffer(buffer))
    .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(mesh.nrm).setBuffer(buffer))
    .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(mesh.uv).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(mesh.idx).setBuffer(buffer))
    .setMaterial(mat);
  return doc.createMesh(name).addPrimitive(prim);
};
const addNode = (parent, name, {t = [0, 0, 0], mesh = null, extras = null} = {}) => {
  const n = doc.createNode(name).setTranslation(t);
  if (mesh) n.setMesh(mesh);
  if (extras) n.setExtras(extras);
  parent.addChild(n);
  return n;
};


// eenvoudig interieur, afgestemd op de gemeten cabine van het Meshy-model (m)
{
  const matBy = name => doc.getRoot().listMaterials().find(m => m.getName() === name);
  const mats = {interior: matBy('interior'), fabric: matBy('fabric'), dash: matBy('dash') || matBy('interior')};
  const boxMesh = (name, mat, [x0, x1, y0, y1, z0, z1]) => {
    const P = [], N = [], I = [];
    const faces = [[[1, 0, 0], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [[-1, 0, 0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]],
      [[0, 1, 0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [[0, -1, 0], [x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]],
      [[0, 0, 1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1]], [[0, 0, -1], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]]];
    for (const [nrm, ...v] of faces) { const o = P.length / 3; for (const q of v) { P.push(...q); N.push(...nrm); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    return meshOf({pos: Float32Array.from(P), nrm: Float32Array.from(N), uv: new Float32Array(P.length / 3 * 2), idx: Uint32Array.from(I)}, mat, name);
  };
  const cab = addNode(vehicleNode, 'cabin', {});
  const add = (name, mat, b) => addNode(cab, name, {mesh: boxMesh(name, mat, b)});
  add('floor', mats.interior, [-0.6, 0.6, 0.30, 0.34, -1.85, 0.95]);
  add('dash', mats.dash, [-0.64, 0.64, 0.62, 0.90, 0.70, 0.96]);
  add('dash_top', mats.interior, [-0.62, 0.62, 0.90, 0.96, 0.78, 0.97]);
  add('console', mats.interior, [-0.07, 0.07, 0.34, 0.62, -0.50, 0.72]);
  for (const sx of [-1, 1]) {
    const cx = sx * 0.36;
    add('seat_cushion_' + sx, mats.fabric, [cx - 0.22, cx + 0.22, 0.42, 0.56, -0.50, 0.06]);
    add('seat_back_' + sx, mats.fabric, [cx - 0.22, cx + 0.22, 0.56, 1.10, -0.60, -0.48]);
    add('headrest_' + sx, mats.fabric, [cx - 0.10, cx + 0.10, 1.10, 1.24, -0.60, -0.50]);
  }
  add('bench_cushion', mats.fabric, [-0.58, 0.58, 0.42, 0.54, -1.18, -0.68]);
  add('bench_back', mats.fabric, [-0.58, 0.58, 0.54, 1.08, -1.30, -1.18]);
  for (const sx of [-0.36, 0, 0.36]) add('bench_head_' + sx, mats.fabric, [sx - 0.1, sx + 0.1, 1.08, 1.22, -1.30, -1.20]);
  add('cargo_floor', mats.interior, [-0.62, 0.62, 0.52, 0.56, -2.00, -1.30]);
}

// carrosserie
addNode(vehicleNode, 'body', {mesh: meshOf(parts.body, bodyMat, 'body'), extras: {part: 'body'}});
if (parts.glass) addNode(vehicleNode, 'body_glass', {mesh: meshOf(parts.glass, glassMat, 'body_glass')});
if (parts.taillight) addNode(vehicleNode, 'taillights', {mesh: meshOf(parts.taillight, tailMat, 'taillights')});

// deuren: draaipunt voorkant, scharnier op de y-as
const doorExtras = {};
for (const key of ['FL', 'FR', 'RL', 'RR']) {
  const name = 'door_' + key, skin = parts[name], glass = parts[name + '_glass'];
  const side = key[1] === 'L' ? -1 : 1, front = key[0] === 'F';
  const z0 = front ? SEAM.front : SEAM.mid, z1 = front ? SEAM.mid : SEAM.rear;
  const pivot = [side * 0.80, 0.6, z0 - 0.03];
  const open = side < 0 ? 1.12 : -1.12;
  const node = addNode(vehicleNode, name, {t: pivot, extras: {part: 'door', side, hinge: 'y', openAngle: open, closed: true, z0, z1}});
  if (skin) addNode(node, name + '_skin', {mesh: meshOf(translated(skin, pivot), bodyMat, name + '_skin')});
  if (glass) addNode(node, name + '_glass', {mesh: meshOf(translated(glass, pivot), glassMat, name + '_glass')});
  const card = null; // deurpanelen priemen door de gebogen Meshy-huid; de deur is hol
  if (card) {
    const len = z0 - z1, oldLen = oldDoor[name].getExtras().z0 - oldDoor[name].getExtras().z1;
    const [, cy] = card.getTranslation();
    card.setTranslation([-side * 0.09, cy, -len / 2 + 0.03]).setScale([1, 1, len / oldLen]);
    node.addChild(card);
  }
}
for (const n of Object.values(oldDoor)) vehicleNode.removeChild(n);

// motorkap (scharnier achter) en achterklep (scharnier boven)
if (parts.hood) {
  const pivot = [0, 0.96, 1.0];
  const n = addNode(vehicleNode, 'hood', {t: pivot, extras: {part: 'hood', hinge: 'x', openAngle: -0.92, closed: true}});
  addNode(n, 'hood_skin', {mesh: meshOf(translated(parts.hood, pivot), bodyMat, 'hood_skin')});
}
if (parts.trunk) {
  const pivot = [0, 1.36, -1.6];
  const n = addNode(vehicleNode, 'trunk', {t: pivot, extras: {part: 'trunk', hinge: 'x', openAngle: 1.05, closed: true}});
  addNode(n, 'trunk_skin', {mesh: meshOf(translated(parts.trunk, pivot), bodyMat, 'trunk_skin')});
}
// spiegels (klappen om de voet)
for (const [key, side] of [['L', -1], ['R', 1]]) {
  const m = parts['mirror' + key];
  if (!m) continue;
  const pivot = [side * 0.855, 1.05, 0.70];
  const n = addNode(vehicleNode, 'mirror_' + key, {t: pivot, extras: {part: 'mirror', side, foldAngle: side * 1.15, folded: false}});
  addNode(n, 'mirror_mesh', {mesh: meshOf(translated(m, pivot), bodyMat, 'mirror_' + key)});
}
// wielen: pivot op de as; meshes in lokale coördinaten; spin = lokaal x
for (const [key, w] of Object.entries(wheels)) {
  const node = addNode(vehicleNode, 'wheel_' + key, {t: w.pivot, extras: {part: 'wheel', front: key[0] === 'F', side: key[1] === 'L' ? -1 : 1, radius: WHEEL_R}});
  addNode(node, `wheel_${key}_spin`, {mesh: meshOf(w.lod0, bodyMat, 'wheel_' + key)});
}

/* ---------- 6. textuur ---------- */
const TEX = {base: ['meshy_base.webp', 1024, 82], normal: ['meshy_normal.webp', 1024, 85], mr: ['meshy_mr.webp', 512, 85]};
const texFiles = {};
for (const [role, [file, size, q]] of Object.entries(TEX)) {
  const buf = await sharp(raw.textures[role].data).resize(size, size, {kernel: 'lanczos3'}).webp({quality: q, effort: 5}).toBuffer();
  await fs.writeFile(path.join(OUT, file), buf);
  texFiles[role] = {file: `assets/vehicle/rotterdamchaos/${ID}/${file}`, bytes: buf.length};
}
lap('texturen geschreven: ' + Object.values(texFiles).map(t => (t.bytes / 1024).toFixed(0) + ' kB').join(', '));

/* ---------- 7. LOD0 wegschrijven ---------- */
vehicleNode.setExtras({...(vehicleNode.getExtras() || {}), lod: 0, source: 'meshy'});
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const tmp0 = path.join(OUT, '_lod0.tmp.glb');
await io.write(tmp0, doc);
const lods = [];
const meta0 = await optimizeModel(tmp0, path.join(OUT, `${ID}.glb`), {maxTex: 512, meshopt: true, keepAttributes: true});
await fs.rm(tmp0, {force: true});
lods.push({file: `assets/vehicle/rotterdamchaos/${ID}/${ID}.glb`, distance: 0, triangles: meta0.cost.triangles, drawCalls: meta0.cost.drawCalls});
lap(`LOD0: ${meta0.cost.triangles} driehoeken, ${meta0.cost.drawCalls} draw calls`);

/* ---------- 8. LOD1 / LOD2 (alles in één carrosseriemesh + wielen) ---------- */
const merge = list => {
  let nv = 0, ni = 0;
  for (const m of list) { nv += m.pos.length / 3; ni += m.idx.length; }
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni);
  let vo = 0, io2 = 0;
  for (const m of list) {
    pos.set(m.pos, vo * 3); nrm.set(m.nrm, vo * 3); uv.set(m.uv, vo * 2);
    for (let i = 0; i < m.idx.length; i++) idx[io2 + i] = m.idx[i] + vo;
    vo += m.pos.length / 3; io2 += m.idx.length;
  }
  return {pos, nrm, uv, idx};
};
async function buildLod(level) {
  const d = new Document();
  const buf = d.createBuffer();
  const sc = d.createScene('scene');
  const root = d.createNode('vehicle').setExtras({...(vehicleNode.getExtras() || {}), lod: level});
  sc.addChild(root);
  const mat = d.createMaterial('meshy_body').setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(1).setMetallicFactor(1);
  const mk = (mesh, name) => d.createMesh(name).addPrimitive(d.createPrimitive()
    .setAttribute('POSITION', d.createAccessor().setType('VEC3').setArray(mesh.pos).setBuffer(buf))
    .setAttribute('NORMAL', d.createAccessor().setType('VEC3').setArray(mesh.nrm).setBuffer(buf))
    .setAttribute('TEXCOORD_0', d.createAccessor().setType('VEC2').setArray(mesh.uv).setBuffer(buf))
    .setIndices(d.createAccessor().setType('SCALAR').setArray(mesh.idx).setBuffer(buf)).setMaterial(mat));
  const shell = level === 1
    ? await simplifyMesh(fine, 6500, {error: 0.3, uvWeight: 0.3, nrmWeight: 0.3})
    : await simplifyMesh(fine, 2300, {error: 0.5, uvWeight: 0.05, nrmWeight: 0.3});
  lap(`LOD${level} schil: ${shell.idx.length / 3} driehoeken, wielen ${wheels.FL['lod' + level]?.idx.length / 3}`);
  if (level === 1) {
    root.addChild(d.createNode('body').setMesh(mk(shell, 'body')).setExtras({part: 'body'}));
    for (const [key, w] of Object.entries(wheels)) {
      const n = d.createNode('wheel_' + key).setTranslation(w.pivot).setExtras({part: 'wheel', front: key[0] === 'F', side: key[1] === 'L' ? -1 : 1, radius: WHEEL_R});
      n.addChild(d.createNode(`wheel_${key}_spin`).setMesh(mk(w.lod1, 'wheel_' + key)));
      root.addChild(n);
    }
  } else {
    const wheelMeshes = Object.values(wheels).map(w => ({...w.lod2, pos: Float32Array.from(w.lod2.pos, (v, i) => v + w.pivot[i % 3])}));
    root.addChild(d.createNode('body_merged').setMesh(mk(merge([shell, ...wheelMeshes]), 'body_merged')));
  }
  const tmp = path.join(OUT, `_lod${level}.tmp.glb`);
  await new NodeIO().write(tmp, d);
  const meta = await optimizeModel(tmp, path.join(OUT, `${ID}.lod${level}.glb`), {maxTex: 512, meshopt: true, keepAttributes: true});
  await fs.rm(tmp, {force: true});
  lods.push({file: `assets/vehicle/rotterdamchaos/${ID}/${ID}.lod${level}.glb`, distance: level === 1 ? 38 : 95, triangles: meta.cost.triangles, drawCalls: meta.cost.drawCalls});
  lap(`LOD${level}: ${meta.cost.triangles} driehoeken`);
}
await buildLod(1);
await buildLod(2);

/* ---------- 9. optioneel: voorbeeld-GLB met ingebedde textuur (alleen voor controle) ---------- */
if (PREVIEW) {
  await fs.mkdir(PREVIEW, {recursive: true});
  for (const m of doc.getRoot().listMaterials()) {
    if (m.getName() !== 'meshy_body') continue;
    const tex = (role, name) => doc.createTexture(name).setImage(new Uint8Array(raw.textures[role].data)).setMimeType(raw.textures[role].mime);
    m.setBaseColorTexture(tex('base', 'base')).setNormalTexture(tex('normal', 'normal')).setMetallicRoughnessTexture(tex('mr', 'mr'));
  }
  await io.write(path.join(PREVIEW, `${ID}_preview.glb`), doc);
  lap('voorbeeld geschreven in ' + PREVIEW);
}

/* ---------- 10. register ---------- */
const reg = JSON.parse(await fs.readFile(REGISTRY, 'utf8'));
const old = reg.assets.find(a => a.id === `rc.${ID}`);
const vehicle = buildVehicleMetadata(def);
let bytes = 0;
for (const l of lods) bytes += (await fs.stat(path.join(ROOT, 'public', l.file))).size;
const textureBytes = Object.values(texFiles).reduce((s, t) => s + t.bytes, 0);
const record = {
  ...old,
  id: `rc.${ID}`, category: 'vehicle', name: `${def.brand} ${def.model} ${def.generation}`,
  source: {provider: 'meshy', url: 'https://www.meshy.ai', author: 'Meshy image-to-3d (taak ' + (TASK || 'onbekend') + ') naar foto aangeleverd door de projecteigenaar; bewerkt door Rotterdamchaos', retrieved: new Date().toISOString().slice(0, 10)},
  license: {id: 'Meshy-Pro', url: 'https://www.meshy.ai/terms', attribution: 'Gegenereerd met Meshy (betaald abonnement: eigendom/commercieel gebruik bij de gebruiker). Audi-vormgeving en -logo zijn merkrechten van AUDI AG; de bronfoto is van de projecteigenaar aangeleverd.'},
  files: {main: lods[0].file},
  dimensions: {width: +(def.body.W).toFixed(3), height: +(def.body.H).toFixed(3), depth: +(def.body.L).toFixed(3)},
  lods,
  colliders: [{type: 'box', size: [vehicle.dimensions.width, vehicle.dimensions.height, vehicle.dimensions.depth], offset: [0, vehicle.dimensions.height / 2, 0]}],
  textures: [
    {role: 'tire_tread', file: 'assets/vehicle/rotterdamchaos/_shared/tire_tread.webp'},
    {role: 'fabric', file: 'assets/vehicle/rotterdamchaos/_shared/fabric.webp'},
    {role: 'meshy_base', file: texFiles.base.file}, {role: 'meshy_normal', file: texFiles.normal.file}, {role: 'meshy_mr', file: texFiles.mr.file},
  ],
  materials: meta0.materials,
  vehicle,
  tags: [...new Set([...(old?.tags || []), 'meshy'])],
  cost: {triangles: lods[0].triangles, drawCalls: lods[0].drawCalls, textureBytes, fileBytes: bytes + textureBytes},
};
reg.assets = reg.assets.map(a => (a.id === record.id ? record : a));
await fs.writeFile(REGISTRY, JSON.stringify(reg, null, 2) + '\n');
lap('register bijgewerkt');
process.exit(0);
