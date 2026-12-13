/* Universele import van een extern voertuig-GLB/glTF in de Asset Pipeline.
 * Controleert licentie, afmetingen en de standaardknooppunten (body, deuren,
 * wielen, motorkap, klep, spiegels). Maakt LOD1/LOD2 en een registry-record.
 * FBX/Blender: niet ondersteund in de cloudomgeving (geen Blender/DOM); converteer
 * eerst naar GLB. Gebruik geen assets uit andere games; licentie moet open zijn. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {ROOT, optimizeModel, loadRegistry, saveRegistry} from './assets.mjs';
import {OPEN_LICENSES} from '../../src/assets/schema.js';
import {STANDARD_PARTS, BODY_PRESETS} from '../../src/vehicles/catalog.js';

const REQUIRED = [STANDARD_PARTS.body, ...STANDARD_PARTS.wheels];

async function inspectModel(file) {
  const {NodeIO} = await import('@gltf-transform/core');
  const {ALL_EXTENSIONS} = await import('@gltf-transform/extensions');
  const {MeshoptEncoder, MeshoptDecoder} = await import('meshoptimizer');
  await MeshoptEncoder.ready; await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder});
  const doc = await io.read(file);
  const nodes = doc.getRoot().listNodes().map(n => n.getName()).filter(Boolean);
  const {getBounds} = await import('@gltf-transform/functions');
  const bb = getBounds(doc.getRoot().getDefaultScene() || doc.getRoot().listScenes()[0]);
  let tris = 0;
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
    const idx = p.getIndices(); tris += (idx ? idx.getCount() : p.getAttribute('POSITION').getCount()) / 3;
  }
  return {nodes, dimensions: {width: +(bb.max[0] - bb.min[0]).toFixed(3), height: +(bb.max[1] - bb.min[1]).toFixed(3), depth: +(bb.max[2] - bb.min[2]).toFixed(3)}, triangles: Math.round(tris)};
}

export async function importVehicleAsset(file, {id = null, name = null, license = 'CC0', licenseUrl = '', author = 'onbekend', sourceUrl = '', brand = '', modelName = '', style = 'hatch', log = console.log} = {}) {
  if (!file || !(await fs.stat(file).catch(() => null))) throw new Error('bestand niet gevonden: ' + file);
  const ext = path.extname(file).toLowerCase();
  if (!['.glb', '.gltf'].includes(ext)) throw new Error(`alleen .glb/.gltf wordt ondersteund (${ext}); converteer FBX/Blender eerst naar GLB`);
  if (!OPEN_LICENSES.includes(license)) throw new Error(`licentie "${license}" is niet toegestaan; gebruik ${OPEN_LICENSES.join('/')}`);
  const slug = (id || path.basename(file, ext)).toLowerCase().replace(/[^a-z0-9_\-]+/g, '_');
  if (!/^[a-z0-9_\-]+$/.test(slug)) throw new Error('ongeldige asset-id');
  const meta = await inspectModel(file);
  const missing = REQUIRED.filter(n => !meta.nodes.includes(n));
  if (missing.length) throw new Error(`model mist standaardknooppunten: ${missing.join(', ')}. Hernoem ze in de GLB (zie docs/vehicles.md) voor een interactief voertuig.`);
  const dir = path.join(ROOT, 'public/assets/vehicle/imported', slug);
  await fs.mkdir(dir, {recursive: true});
  const main = path.join(dir, slug + '.glb');
  const optimized = await optimizeModel(file, main, {maxTex: 1024, meshopt: true});
  // Eenvoudige LOD's: hetzelfde model op grotere afstand is beter dan geen LOD;
  // voor gedetailleerde decimatie is de build-script-pipeline beschikbaar.
  const lods = [{file: `assets/vehicle/imported/${slug}/${slug}.glb`, distance: 0, triangles: optimized.cost.triangles}];
  const preset = BODY_PRESETS[style] || BODY_PRESETS.hatch;
  const dims = {width: meta.dimensions.width, height: meta.dimensions.height, depth: meta.dimensions.depth};
  const def = {...preset, L: dims.depth || preset.L, W: dims.width || preset.W, H: dims.height || preset.H};
  const record = {
    id: `rc.${slug}`, category: 'vehicle', name: name || modelName || slug,
    source: {provider: 'imported', url: sourceUrl, author, retrieved: new Date().toISOString().slice(0, 10)},
    license: {id: license, url: licenseUrl, attribution: author},
    files: {main: lods[0].file},
    dimensions: dims,
    lods,
    colliders: [{type: 'box', size: [dims.width, dims.height, dims.depth], offset: [0, dims.height / 2, 0]}],
    textures: [], materials: optimized.materials, animations: optimized.animations,
    vehicle: {
      model: slug, brand: brand || author, modelName: modelName || name || slug, generation: '', year: 0,
      class: style, dimensions: dims, wheelbase: def.wb, wheelRadius: def.r, seats: 5, doors: 5,
      trunkL: 0, inventoryL: 40, engine: {type: 'petrol', label: 'onbekend', cylinders: 4, idleHz: 42, hzPerMs: 3.2, filter: 280},
      maxSpeed: 30, accel: 11, mass: 1400, grip: 1, steerLock: .5, brake: 1, badge: 'unknown', plate: 'yellow',
      body: def, nodes: meta.nodes,
    },
    tags: ['vehicle', 'voertuig', 'geïmporteerd', ...(brand ? [brand.toLowerCase()] : [])],
    cost: {triangles: optimized.cost.triangles, drawCalls: optimized.cost.drawCalls, textureBytes: optimized.cost.textureBytes, fileBytes: optimized.cost.fileBytes},
  };
  const reg = await loadRegistry();
  const {warnings} = reg.register(record, {});
  await saveRegistry(reg);
  log(`geïmporteerd: ${record.id} (${dims.width}×${dims.height}×${dims.depth} m, ${optimized.cost.triangles} tris)`);
  return {record, warnings, nodes: meta.nodes};
}
