// Poly Haven CC0-modellen -> geoptimaliseerde GLB (meshopt-vereenvoudiging, WebP 512, meshopt-compressie).
//
//   node tools/worldgen/models.mjs
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP} from '@gltf-transform/extensions';
import {weld, simplify, reorder, quantize, dedup, prune, textureCompress, flatten, join} from '@gltf-transform/functions';
import {MeshoptEncoder, MeshoptSimplifier} from 'meshoptimizer';
import {fetchCached} from './fetch.mjs';
import {ROOT, CACHE, ensureDir} from './geo.mjs';

const OUTM = ensureDir(path.join(ROOT, 'public', 'models', 'props'));
// ratio: doelfractie driehoeken
const MODELS = [
  {id: 'utility_box', asset: 'utility_box_01', ratio: 0.35},
  {id: 'trash_can', asset: 'metal_trash_can', ratio: 0.12},
  {id: 'trashbag', asset: 'trashbag', ratio: 0.3},
  {id: 'shrub', asset: 'shrub_03', ratio: 0.15},
  {id: 'bench', asset: 'painted_wooden_bench', ratio: 1},
  {id: 'street_seating', asset: 'modular_street_seating', ratio: 0.12},
  // terrassen en plantenbakken voor horeca-puien
  {id: 'terrace_set', asset: 'outdoor_table_chair_set_01', ratio: 0.25},
  {id: 'planter', asset: 'planter_box_01', ratio: 0.12},
  // De Après Skihut (Stadhuisplein): interieur
  {id: 'barrel', asset: 'wine_barrel_01', ratio: 0.4},
  {id: 'wood_table', asset: 'WoodenTable_02', ratio: 1},
  {id: 'stool', asset: 'painted_wooden_stool', ratio: 1},
  {id: 'bar_stool', asset: 'bar_chair_round_01', ratio: 0.12},
  {id: 'hanging_lamp', asset: 'hanging_industrial_lamp', ratio: 0.25},
  {id: 'chalkboard', asset: 'standing_chalkboard_01', ratio: 1},
];

async function main() {
  await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder': MeshoptEncoder});
  const credits = [];
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
  for (const m of MODELS) {
    if (only && !only.includes(m.id)) continue;
    const files = JSON.parse((await fetchCached(`https://api.polyhaven.com/files/${m.asset}`, {sub: 'ph'})).toString());
    const info = JSON.parse((await fetchCached(`https://api.polyhaven.com/info/${m.asset}`, {sub: 'ph'})).toString());
    const g = files.gltf['1k'].gltf;
    const dir = ensureDir(path.join(CACHE, 'models', m.asset));
    fs.writeFileSync(path.join(dir, 'model.gltf'), await fetchCached(g.url, {sub: 'ph'}));
    for (const [rel, f] of Object.entries(g.include)) {
      ensureDir(path.dirname(path.join(dir, rel)));
      fs.writeFileSync(path.join(dir, rel), await fetchCached(f.url, {sub: 'ph'}));
    }
    const doc = await io.read(path.join(dir, 'model.gltf'));
    const before = count(doc);
    await doc.transform(
      dedup(), flatten(), join(), weld({}),
      simplify({simplifier: MeshoptSimplifier, ratio: m.ratio, error: 0.004}),
      textureCompress({encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 80}),
      reorder({encoder: MeshoptEncoder}), quantize(), prune(),
    );
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method: EXTMeshoptCompression.EncoderMethod.QUANTIZE});
    doc.createExtension(EXTTextureWebP).setRequired(true);
    const glb = await io.writeBinary(doc);
    fs.writeFileSync(path.join(OUTM, `${m.id}.glb`), glb);
    console.log(`[model] ${m.id}: ${before} -> ${count(doc)} driehoeken, ${(glb.length / 1024).toFixed(0)} kB`);
    credits.push(`- **${m.id}.glb**: ${info.name} — Poly Haven (${Object.keys(info.authors || {}).join(', ')}), CC0, https://polyhaven.com/a/${m.asset}`);
  }
  if (only) {
    // bestaande regels behouden, bijgewerkte vervangen
    const old = fs.existsSync(path.join(OUTM, 'CREDITS.md')) ? fs.readFileSync(path.join(OUTM, 'CREDITS.md'), 'utf8').split('\n').filter(l => l.startsWith('- **')) : [];
    const ids = new Set(credits.map(c => c.split('**')[1]));
    credits.unshift(...old.filter(l => !ids.has(l.split('**')[1])));
  }
  fs.writeFileSync(path.join(OUTM, 'CREDITS.md'), `# Rekwisieten\n\nCC0-modellen van Poly Haven, vereenvoudigd en gecomprimeerd met tools/worldgen/models.mjs.\n\n${credits.join('\n')}\n`);
}
function count(doc) {
  let n = 0;
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
    const i = p.getIndices();
    n += (i ? i.getCount() : p.getAttribute('POSITION').getCount()) / 3;
  }
  return Math.round(n);
}
main().catch(e => { console.error(e); process.exit(1); });
