#!/usr/bin/env node
/* Bouwt de Meshy-politie-assets uit tools/meshy/raw/ (zie tools/meshy/manifest.json):
 *   - public/assets/vehicle/meshy/politie_vito/*.glb  (LOD0/1/2, wielen los: wheel_FL/FR/RL/RR) + registry-record `rc.politie_vito`
 *   - public/models/people/Politie_Agent_{M,V}.glb     (gerigd, WebP, Meshopt)
 *   - public/models/anim/politie_{m,v}_{idle,walk,run}.json   (THREE.AnimationClip-JSON)
 * Gebruik: node scripts/build-politie-assets.mjs [--only van|agents]
 * Deterministisch: geen willekeur; alleen geometrie-/texturebewerkingen. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {Document, NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS, EXTMeshoptCompression} from '@gltf-transform/extensions';
import {weld, simplify, dedup, prune, quantize, textureCompress, getBounds} from '@gltf-transform/functions';
import {MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier} from 'meshoptimizer';
import sharp from 'sharp';
import {ROOT, loadRegistry, saveRegistry} from './lib/assets.mjs';
import {BODY_PRESETS} from '../src/vehicles/catalog.js';

const RAW = path.join(ROOT, 'tools/meshy/raw');
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder});
const kb = n => (n / 1024).toFixed(0) + ' kB';

/* ------------------------------------------------------------------ */
/* Bus                                                                  */
/* ------------------------------------------------------------------ */
// Maten Mercedes-Benz Vito W447 lang (zelfde als catalogusmodel mercedes_vito)
const VITO = {L: 5.14, wb: 3.20};
// Wielen in de Meshy-mesh (eenheidsruimte, neus = −x): gemeten uit de onderste tegels van de banden
const WHEEL_CX = {front: -0.619, rear: 0.556};
const WHEEL_R = 0.128, WHEEL_INNER_Z = 0.22;

function readMesh(doc) {
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  return {
    P: prim.getAttribute('POSITION').getArray(), N: prim.getAttribute('NORMAL').getArray(),
    UV: prim.getAttribute('TEXCOORD_0').getArray(), I: prim.getIndices().getArray(), material: prim.getMaterial(),
  };
}

/** Maakt een primitive van een driehoekslijst (herindexeert alleen gebruikte vertices), met transformatie. */
function makePrim(doc, buffer, src, tris, xf, offset = [0, 0, 0]) {
  const map = new Map(), P = [], N = [], UV = [], I = [];
  for (const t of tris) for (let k = 0; k < 3; k++) {
    const v = src.I[t * 3 + k];
    let nv = map.get(v);
    if (nv === undefined) {
      nv = map.size; map.set(v, nv);
      const [x, y, z] = xf.p(src.P[v * 3], src.P[v * 3 + 1], src.P[v * 3 + 2]);
      P.push(x - offset[0], y - offset[1], z - offset[2]);
      N.push(...xf.n(src.N[v * 3], src.N[v * 3 + 1], src.N[v * 3 + 2]));
      UV.push(src.UV[v * 2], src.UV[v * 2 + 1]);
    }
    I.push(nv);
  }
  const acc = (type, arr, A) => doc.createAccessor().setType(type).setArray(A.from(arr)).setBuffer(buffer);
  return doc.createPrimitive()
    .setAttribute('POSITION', acc('VEC3', P, Float32Array)).setAttribute('NORMAL', acc('VEC3', N, Float32Array))
    .setAttribute('TEXCOORD_0', acc('VEC2', UV, Float32Array))
    .setIndices(acc('SCALAR', I, Uint32Array)).setMaterial(src.material);
}

async function buildVan() {
  const src0 = await io.read(path.join(RAW, 'politie_vito.glb'));
  const src = readMesh(src0);
  const nV = src.P.length / 3;
  let minX = 9, maxX = -9, minY = 9, maxY = -9, minZ = 9, maxZ = -9;
  for (let i = 0; i < nV; i++) {
    const x = src.P[i * 3], y = src.P[i * 3 + 1], z = src.P[i * 3 + 2];
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  const s = VITO.L / (maxX - minX), cx = (minX + maxX) / 2;
  // draai 90° om y zodat de neus (−x in de bron) naar +z gaat; geen spiegeling (belettering blijft leesbaar)
  const xf = {
    p: (x, y, z) => [z * s, (y - minY) * s, -(x - cx) * s],
    n: (x, y, z) => [z, y, -x],
  };
  const wheelCenter = side => {
    const mx = side === 'front' ? WHEEL_CX.front : WHEEL_CX.rear, my = minY + WHEEL_R;
    return [mx, my];
  };
  const triCount = src.I.length / 3;
  const wheelTris = {FL: [], FR: [], RL: [], RR: []}, bodyTris = [];
  const [fx, fy] = wheelCenter('front'), [rx, ry] = wheelCenter('rear');
  for (let t = 0; t < triCount; t++) {
    const a = src.I[t * 3], b = src.I[t * 3 + 1], c = src.I[t * 3 + 2];
    const cxm = (src.P[a * 3] + src.P[b * 3] + src.P[c * 3]) / 3, cym = (src.P[a * 3 + 1] + src.P[b * 3 + 1] + src.P[c * 3 + 1]) / 3, czm = (src.P[a * 3 + 2] + src.P[b * 3 + 2] + src.P[c * 3 + 2]) / 3;
    let slot = null;
    if (Math.abs(czm) > WHEEL_INNER_Z) {
      const dF = Math.hypot(cxm - fx, cym - fy), dR = Math.hypot(cxm - rx, cym - ry);
      const ax = dF <= WHEEL_R + 0.004 ? 'F' : dR <= WHEEL_R + 0.004 ? 'R' : null;
      // L = x<0 (bron-z<0 wordt game-x<0)
      if (ax) slot = ax + (czm < 0 ? 'L' : 'R');
    }
    (slot ? wheelTris[slot] : bodyTris).push(t);
  }
  const counts = Object.fromEntries(Object.entries(wheelTris).map(([k, v]) => [k, v.length]));
  console.log('bus: driehoeken body', bodyTris.length, 'wielen', counts);

  const roofY = (0.356 - minY) * s; // dakhoogte zonder zwaailichtbalk/antenne
  const R = WHEEL_R * s;
  const wy = WHEEL_R * s;
  const wz = {F: -(fx - cx) * s, R: -(rx - cx) * s};

  /** Bouwt één LOD-document. split=true: wielen als eigen knopen met draaipunt. */
  async function lod({split, ratio, error, texBase, texOther}) {
    const doc = await io.read(path.join(RAW, 'politie_vito.glb'));
    const root = doc.getRoot();
    const buffer = root.listBuffers()[0];
    const old = readMesh(doc);
    const scene = root.listScenes()[0];
    for (const n of root.listNodes()) n.dispose();
    for (const m of root.listMeshes()) m.dispose();
    const body = doc.createMesh('body').addPrimitive(makePrim(doc, buffer, old, split ? bodyTris : [...Array(triCount).keys()], xf));
    scene.addChild(doc.createNode('body').setMesh(body));
    if (split) {
      for (const [slot, tris] of Object.entries(wheelTris)) {
        const ax = slot[0];
        const sideX = slot[1] === 'L' ? -1 : 1;
        // wielmiddelpunt in gamecoördinaten: x = zijde (±track/2), y = straal, z = as
        const tris2 = tris;
        let sx = 0, cnt = 0;
        for (const t of tris2) for (let k = 0; k < 3; k++) { sx += Math.abs(src.P[src.I[t * 3 + k] * 3 + 2]); cnt++; }
        const trackHalf = (sx / cnt) * s; // gemiddelde tegelafstand tot de middenlijn (band-oppervlak)
        const centre = [sideX * trackHalf, wy, wz[ax]];
        const mesh = doc.createMesh('wheel_' + slot).addPrimitive(makePrim(doc, buffer, old, tris2, xf, centre));
        const pivot = doc.createNode('wheel_' + slot).setTranslation(centre);
        const spin = doc.createNode('wheel_' + slot + '_spin').setMesh(mesh);
        pivot.addChild(spin); scene.addChild(pivot);
      }
      // stoelen (lege knopen, door build-pipeline behouden): positie bestuurder/bijrijder/achterbank
      const seatY = 0.55;
      for (const [name, p] of Object.entries({seat_FL: [-0.40, seatY, 0.95], seat_FR: [0.40, seatY, 0.95], seat_RL: [-0.42, seatY, -0.35], seat_RC: [0, seatY, -0.35], seat_RR: [0.42, seatY, -0.35]})) scene.addChild(doc.createNode(name).setTranslation(p));
    }
    await doc.transform(weld(), simplify({simplifier: MeshoptSimplifier, ratio, error, lockBorder: false}), dedup(), prune({keepLeaves: true}));
    await doc.transform(
      textureCompress({encoder: sharp, targetFormat: 'webp', resize: [texBase, texBase], slots: /baseColor/, quality: 88}),
      textureCompress({encoder: sharp, targetFormat: 'webp', resize: [texOther, texOther], slots: /^(?!baseColor)/, quality: 80}),
      quantize({quantizePosition: 14, quantizeTexcoord: 14}),
    );
    // De mesh is nu één materiaal met vaste livrei: laat het materiaal 'livery' heten
    for (const m of root.listMaterials()) m.setName('livery').setRoughnessFactor(1).setMetallicFactor(1);
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method: EXTMeshoptCompression.EncoderMethod.QUANTIZE});
    return doc;
  }

  const dir = path.join(ROOT, 'public/assets/vehicle/meshy/politie_vito');
  await fs.mkdir(dir, {recursive: true});
  const lods = [
    {name: 'politie_vito.glb', split: true, ratio: 0.38, error: 0.004, texBase: 2048, texOther: 1024, distance: 0},
    {name: 'politie_vito.lod1.glb', split: true, ratio: 0.13, error: 0.02, texBase: 1024, texOther: 512, distance: 38},
    {name: 'politie_vito.lod2.glb', split: false, ratio: 0.045, error: 0.06, texBase: 512, texOther: 256, distance: 95},
  ];
  const out = [];
  let dims = null, texBytes = 0;
  for (const l of lods) {
    const doc = await lod(l);
    const file = path.join(dir, l.name);
    await io.write(file, doc);
    const root = doc.getRoot();
    let tris = 0;
    for (const m of root.listMeshes()) for (const p of m.listPrimitives()) tris += p.getIndices().getCount() / 3;
    const size = (await fs.stat(file)).size;
    out.push({file: `assets/vehicle/meshy/politie_vito/${l.name}`, distance: l.distance, triangles: Math.round(tris), drawCalls: root.listMeshes().length});
    if (!dims) {
      const bb = getBounds(root.listScenes()[0]);
      // breedte = carrosserie zonder spiegels (Vito 1,93 m); spiegels steken buiten de botsingsbox
      dims = {width: 1.95, height: +(bb.max[1] - bb.min[1]).toFixed(2), depth: +(bb.max[2] - bb.min[2]).toFixed(2)};
      texBytes = root.listTextures().reduce((a, t) => a + (t.getImage()?.byteLength || 0), 0);
      console.log('bus LOD0 bounds', dims, 'tris', Math.round(tris));
    }
    console.log('bus', l.name, Math.round(tris), 'tris', kb(size));
  }
  const body = {...BODY_PRESETS.vanL, L: VITO.L, wb: VITO.wb, W: dims.width, H: +roofY.toFixed(2), r: +R.toFixed(3)};
  const record = {
    id: 'rc.politie_vito', category: 'vehicle', name: 'Mercedes-Benz Vito (Nederlandse politie, Meshy)',
    source: {provider: 'meshy', url: 'https://www.meshy.ai', author: 'Gegenereerd met Meshy AI (image-to-3D) uit door de projecteigenaar aangeleverde referentiefoto’s; nabewerkt door Rotterdamchaos', retrieved: '2026-12-14'},
    license: {id: 'Meshy-Generated', url: 'https://docs.meshy.ai/en/support/license', attribution: 'Meshy AI (generatie onder abonnement van de projecteigenaar)'},
    files: {main: out[0].file}, dimensions: dims, lods: out,
    colliders: [{type: 'box', size: [dims.width, dims.height, dims.depth], offset: [0, dims.height / 2, 0]}],
    textures: [], materials: ['livery'], animations: [],
    vehicle: {
      model: 'politie_vito', brand: 'Mercedes-Benz', modelName: 'Vito (Politie)', generation: 'W447', year: 2019, class: 'vanL',
      dimensions: dims, wheelbase: VITO.wb, wheelRadius: +R.toFixed(3), seats: 5, doors: 4, trunkL: 0, inventoryL: 1800, commercial: false,
      engine: {type: 'diesel', label: '2.0 CDI 190', cylinders: 4, idleHz: 30, hzPerMs: 2.7, filter: 190, torque: 1.22},
      maxSpeed: 32, accel: 10.5, mass: 2200, grip: 0.95, steerLock: 0.47, brake: 1.05, badge: 'mercedes', plate: 'yellow',
      police: true, fixedLivery: true, body,
    },
    tags: ['vehicle', 'voertuig', 'politie', 'nederland', 'bus', 'diesel', 'mercedes', 'meshy'],
    cost: {triangles: out[0].triangles, drawCalls: out[0].drawCalls, textureBytes: texBytes, fileBytes: (await Promise.all(out.map(o => fs.stat(path.join(ROOT, 'public', o.file))))).reduce((a, f) => a + f.size, 0)},
  };
  const reg = await loadRegistry();
  const {warnings} = reg.register(record, {});
  await saveRegistry(reg);
  console.log('bus: registry-record rc.politie_vito', warnings?.length ? warnings : '');
}

/* ------------------------------------------------------------------ */
/* Agenten                                                              */
/* ------------------------------------------------------------------ */
function clipJSON(doc, name, {loop = true} = {}) {
  const anim = doc.getRoot().listAnimations()[0];
  const tracks = [];
  let duration = 0;
  for (const ch of anim.listChannels()) {
    const path_ = ch.getTargetPath(), node = ch.getTargetNode(), sm = ch.getSampler();
    if (!node || path_ === 'weights' || path_ === 'scale') continue;
    const times = Array.from(sm.getInput().getArray()), values = Array.from(sm.getOutput().getArray());
    duration = Math.max(duration, times[times.length - 1]);
    tracks.push({name: node.getName() + (path_ === 'translation' ? '.position' : '.quaternion'), times: times.map(t => +t.toFixed(4)), values: values.map(v => +v.toFixed(5)), type: path_ === 'translation' ? 'vector' : 'quaternion'});
  }
  return {name, duration: +duration.toFixed(4), tracks, uuid: (h => `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`)(createHash('sha1').update(name).digest('hex')), blendMode: 2500};
}

async function buildAgent(key, outName) {
  const rigDoc = await io.read(path.join(RAW, `agent_${key}_rig.glb`));
  const idle = clipJSON(rigDoc, `politie_${key === 'm' ? 'm' : 'v'}_idle`);
  // rustpose: één keyframe (de rigging levert een 0,03 s lange basislaag)
  idle.duration = 0.03;
  for (const t of idle.tracks) { t.times = [0]; t.values = t.values.slice(0, t.type === 'vector' ? 3 : 4); }
  const outKey = key === 'm' ? 'm' : 'v';
  const clipsDir = path.join(ROOT, 'public/models/anim');
  await fs.mkdir(clipsDir, {recursive: true});
  await fs.writeFile(path.join(clipsDir, `politie_${outKey}_idle.json`), JSON.stringify(idle));
  for (const [file, label] of [['walk', 'walk'], ['run', 'run']]) {
    const d = await io.read(path.join(RAW, `agent_${key}_${file}.glb`));
    const j = clipJSON(d, `politie_${outKey}_${label}`);
    // geen root-motion: Hips blijft op zijn plaats in het vlak (het spel verplaatst de groep zelf)
    const hips = j.tracks.find(t => t.name === 'Hips.position');
    if (hips) { const x0 = hips.values[0], z0 = hips.values[2]; for (let i = 0; i < hips.values.length; i += 3) { hips.values[i] = +(hips.values[i] - x0).toFixed(5); hips.values[i + 2] = +(hips.values[i + 2] - z0).toFixed(5); } }
    await fs.writeFile(path.join(clipsDir, `politie_${outKey}_${label}.json`), JSON.stringify(j));
    console.log('agent', outKey, label, j.duration + 's', j.tracks.length, 'sporen');
  }
  // Model: animaties eruit, mesh vereenvoudigen, texturen naar WebP
  const root = rigDoc.getRoot();
  for (const a of root.listAnimations()) a.dispose();
  await rigDoc.transform(weld(), simplify({simplifier: MeshoptSimplifier, ratio: 0.55, error: 0.002, lockBorder: true}), dedup(), prune({keepLeaves: true}));
  await rigDoc.transform(
    textureCompress({encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], slots: /baseColor/, quality: 88}),
    textureCompress({encoder: sharp, targetFormat: 'webp', resize: [512, 512], slots: /^(?!baseColor)/, quality: 80}),
  );
  for (const m of root.listMaterials()) m.setName('uniform');
  rigDoc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method: EXTMeshoptCompression.EncoderMethod.FILTER});
  const dest = path.join(ROOT, 'public/models/people', outName + '.glb');
  await io.write(dest, rigDoc);
  let tris = 0;
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) tris += p.getIndices().getCount() / 3;
  console.log('agent', outName, Math.round(tris), 'tris', kb((await fs.stat(dest)).size));
}

if (!only || only === 'van') await buildVan();
if (!only || only === 'agents') { await buildAgent('m', 'Politie_Agent_M'); await buildAgent('f', 'Politie_Agent_V'); }
