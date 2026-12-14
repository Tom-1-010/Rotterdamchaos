#!/usr/bin/env node
/* Bouwt de Rotterdamchaos-voertuigassets:
 *   node scripts/build-vehicle-assets.mjs [--only vw_golf,audi_a3] [--no-meshopt]
 *
 * Per model: LOD0/LOD1/LOD2 als GLB met losse, benoemde onderdelen (deuren,
 * motorkap, klep, wielen, interieur, verlichting, spiegels, draaipunten).
 * Daarna: glTF-Transform (dedup/prune/weld/quantize) + Meshopt. De gedeelde
 * WebP-texturen (badges, bandenprofiel, interieurstof) worden hier ook gemaakt.
 *
 * De voertuigen zijn eigen werk (CC0): parametrische carrosserieën en
 * onderdelen, geen uit games geëxtraheerde assets. Zie docs/vehicles.md. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as THREE from 'three';
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';
import sharp from 'sharp';
import {createCanvas, ImageData as NapiImageData} from '@napi-rs/canvas';
import {VEHICLES, getVehicleDef, VEHICLE_IDS} from '../src/vehicles/catalog.js';
import {buildVehicleScene, buildVehicleMetadata} from '../src/vehicles/authoring.js';
import {makeAtlas} from '../src/game/vehicles.js';
import {axleZ} from '../src/vehicles/body.js';
import {ROOT, optimizeModel} from './lib/assets.mjs';

const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;
const useMeshopt = !args.includes('--no-meshopt');
const ASSET_ROOT = path.join(ROOT, 'public/assets/vehicle/rotterdamchaos');
const SHARED = path.join(ASSET_ROOT, '_shared');
const REGISTRY = path.join(ROOT, 'public/assets/registry.json');
const today = new Date().toISOString().slice(0, 10);
const atlasKeep = [];

// GLTFExporter gebruikt FileReader; Node heeft die niet standaard.
globalThis.FileReader = class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then(b => { this.result = b; this.onloadend?.(); }); }
  readAsDataURL(blob) { blob.arrayBuffer().then(b => { this.result = 'data:' + (blob.type || 'application/octet-stream') + ';base64,' + Buffer.from(b).toString('base64'); this.onloadend?.(); }); }
};
// makeAtlas() uit game/vehicles.js gebruikt de Canvas-API; in Node leveren we die via @napi-rs/canvas.
function nodeCanvas() {
  const c = createCanvas(1, 1);
  c.convertToBlob = async ({type = 'image/png'} = {}) => new Blob([c.toBuffer('image/png')], {type});
  c.toBlob = (cb, type = 'image/png') => c.convertToBlob({type}).then(cb);
  return c;
}
globalThis.document = {createElement: tag => { if (tag !== 'canvas') throw new Error('alleen canvas in de assetbouwer'); return nodeCanvas(); }};
globalThis.ImageData = NapiImageData;

const BRAND_LABEL = {
  vw: 'Volkswagen', volvo: 'Volvo', mercedes: 'Mercedes-Benz', bmw: 'BMW', audi: 'Audi',
  toyota: 'Toyota', renault: 'Renault', opel: 'Opel', peugeot: 'Peugeot', skoda: 'Skoda',
  ford: 'Ford', tesla: 'TESLA', nissan: 'Nissan', citroen: 'Citroën', kia: 'KIA', fiat: 'FIAT',
};
const BADGE_COLOR = {vw: '#1b3a6b', volvo: '#1c2b45', mercedes: '#1a1a1a', bmw: '#1b3a6b', audi: '#111', toyota: '#b3161c', renault: '#d8b21a', opel: '#c9b400', peugeot: '#1c1c1c', skoda: '#1b5e3b', ford: '#1b3a6b', tesla: '#b3161c', nissan: '#1b3a6b', citroen: '#a3141c', kia: '#1b1b1b', fiat: '#8f1d24'};

async function svgWebp(svg, file, size) {
  await sharp(Buffer.from(svg)).resize(size, size, {fit: 'contain', background: {r: 0, g: 0, b: 0, alpha: 0}}).webp({quality: 88, alphaQuality: 90}).toFile(file);
}
async function writeTextures() {
  await fs.mkdir(path.join(SHARED, 'badges'), {recursive: true});
  // bandenprofiel: donkere groeven op rubber
  const tread = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#8a8a8a"/>${Array.from({length: 16}, (_, i) => `<rect x="0" y="${i * 16}" width="256" height="7" fill="#2d2d2d"/>`).join('')}<rect x="36" y="0" width="5" height="256" fill="#242424"/><rect x="190" y="0" width="5" height="256" fill="#242424"/></svg>`;
  await svgWebp(tread, path.join(SHARED, 'tire_tread.webp'), 256);
  // interieurstof: fijne keperbinding
  let weave = '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#6b6e74"/>';
  for (let i = 0; i < 32; i++) { weave += `<rect x="${i * 8}" y="0" width="3" height="256" fill="#5a5d63"/>`; weave += `<rect x="0" y="${i * 8}" width="256" height="3" fill="#777b82"/>`; }
  weave += '</svg>';
  await svgWebp(weave, path.join(SHARED, 'fabric.webp'), 256);
  for (const [id, label] of Object.entries(BRAND_LABEL)) {
    const color = BADGE_COLOR[id] || '#222';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect x="10" y="10" width="236" height="236" rx="118" fill="#f4f4f2"/><circle cx="128" cy="92" r="58" fill="none" stroke="${color}" stroke-width="12"/><text x="128" y="176" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="34" font-weight="700" fill="${color}">${label}</text></svg>`;
    await svgWebp(svg, path.join(SHARED, 'badges', id + '.webp'), 256);
  }
}

/** Detailatlas per model: ramen, naden, grille en lampmaskers als WebP.
 *  Zo blijft de carrosserie één rustig oppervlak en zijn deuren/motorkap dunne panelen. */
async function writeAtlas(def, dir) {
  const s = {...def.body};
  const {axF, axR} = axleZ(s);
  s.axF = axF; s.axR = axR;
  const atlas = makeAtlas(s);
  // @napi-rs/canvas finaliseert canvassen met een V8-external-memory-correctie die
  // op Node 24 kan crashen; houd ze tot procesexit vast (de bouwer is kortlevend).
  atlasKeep.push(atlas.diffuse.image, atlas.lights.image, atlas.rm.image);
  const files = {};
  for (const [role, tex] of [['diffuse', atlas.diffuse], ['lights', atlas.lights], ['rm', atlas.rm]]) {
    const png = tex.image.toBuffer('image/png');
    const file = `atlas_${role}.webp`;
    const buf = await sharp(png).webp({quality: role === 'diffuse' ? 90 : 92, alphaQuality: 92, effort: 4}).toBuffer();
    await fs.writeFile(path.join(dir, file), buf);
    files[role] = {file: `assets/vehicle/rotterdamchaos/${def.id}/${file}`, bytes: buf.length};
  }
  return files;
}

async function exportGLB(scene, file) {
  const exporter = new GLTFExporter();
  const buf = await exporter.parseAsync(scene, {binary: true, onlyVisible: true, trs: false});
  await fs.mkdir(path.dirname(file), {recursive: true});
  await fs.writeFile(file, Buffer.from(buf));
}

async function buildOne(id) {
  const def = getVehicleDef(id);
  if (!def) throw new Error('onbekend model ' + id);
  if (def.meshy) { console.log(`  ${id}: Meshy-model, overgeslagen (zie scripts/build-meshy-audi.mjs)`); return null; }
  const dir = path.join(ASSET_ROOT, id);
  await fs.mkdir(dir, {recursive: true});
  const atlasFiles = await writeAtlas(def, dir);
  const lods = [];
  let metaLod0 = null;
  for (const lod of [0, 1, 2]) {
    const scene = buildVehicleScene(def, {lod});
    const base = `${id}${lod ? '.lod' + lod : ''}`;
    const tmp = path.join(dir, base + '.tmp.glb');
    const out = path.join(dir, base + '.glb');
    await exportGLB(scene, tmp);
    const meta = await optimizeModel(tmp, out, {maxTex: 512, meshopt: useMeshopt});
    await fs.rm(tmp, {force: true});
    lods.push({file: `assets/vehicle/rotterdamchaos/${id}/${base}.glb`, distance: lod === 0 ? 0 : lod === 1 ? 38 : 95, triangles: meta.cost.triangles, drawCalls: meta.cost.drawCalls});
    if (lod === 0) metaLod0 = meta;
    console.log(`  ${id} LOD${lod}: ${meta.cost.triangles} tris, ${meta.cost.drawCalls} draw calls, ${(meta.cost.fileBytes / 1024).toFixed(0)} kB`);
  }
  const meta = metaLod0, vehicle = buildVehicleMetadata(def);
  return {
    id: `rc.${id}`, category: 'vehicle', name: `${def.brand} ${def.model} ${def.generation}`,
    source: {provider: 'rotterdamchaos', url: '', author: 'Rotterdamchaos (eigen parametrisch model)', retrieved: today},
    license: {id: 'CC0', url: 'https://creativecommons.org/publicdomain/zero/1.0/'},
    files: {main: lods[0].file},
    dimensions: {width: +def.body.W.toFixed(3), height: +def.body.H.toFixed(3), depth: +def.body.L.toFixed(3)},
    lods,
    colliders: [{type: 'box', size: [vehicle.dimensions.width, vehicle.dimensions.height, vehicle.dimensions.depth], offset: [0, vehicle.dimensions.height / 2, 0]}],
    textures: [
      {role: 'badge', file: `assets/vehicle/rotterdamchaos/_shared/badges/${def.badge}.webp`},
      {role: 'tire_tread', file: 'assets/vehicle/rotterdamchaos/_shared/tire_tread.webp'},
      {role: 'fabric', file: 'assets/vehicle/rotterdamchaos/_shared/fabric.webp'},
      {role: 'atlas_diffuse', file: atlasFiles.diffuse.file},
      {role: 'atlas_lights', file: atlasFiles.lights.file},
      {role: 'atlas_rm', file: atlasFiles.rm.file},
    ],
    materials: meta.materials,
    animations: [],
    vehicle,
    tags: ['vehicle', 'voertuig', 'nederland', ...def.tags],
    cost: {triangles: meta.cost.triangles, drawCalls: meta.cost.drawCalls, textureBytes: Object.values(atlasFiles).reduce((s, f) => s + f.bytes, 0), fileBytes: 0},
  };
}

async function main() {
  console.log('Voertuigassets bouwen…');
  await writeTextures();
  console.log('  gedeelde WebP-texturen geschreven');
  const ids = only || VEHICLE_IDS;
  const records = [];
  for (const id of ids) {
    if (!VEHICLES[id]) throw new Error('onbekend model ' + id);
    console.log('•', id);
    const rec = await buildOne(id);
    if (rec) records.push(rec);
  }
  // bestandsgrootte per record (alle LOD's)
  for (const r of records) {
    let bytes = 0;
    for (const l of r.lods) { try { bytes += (await fs.stat(path.join(ROOT, 'public', l.file))).size; } catch {} }
    r.cost.fileBytes = bytes;
  }
  const reg = JSON.parse(await fs.readFile(REGISTRY, 'utf8'));
  const byId = new Map(reg.assets.map(a => [a.id, a]));
  for (const r of records) byId.set(r.id, r);
  reg.assets = [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
  await fs.writeFile(REGISTRY, JSON.stringify(reg, null, 2) + '\n');
  console.log(`\n${records.length} voertuigen geregistreerd in public/assets/registry.json`);
  console.log('Licentie: CC0 (eigen werk). Bron en restricties: docs/vehicles.md');
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
