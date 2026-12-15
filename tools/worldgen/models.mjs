// Poly Haven CC0-modellen -> geoptimaliseerde GLB (meshopt-vereenvoudiging, WebP 512, meshopt-compressie).
//
//   node tools/worldgen/models.mjs
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP} from '@gltf-transform/extensions';
import {weld, simplify, reorder, quantize, dedup, prune, textureCompress, flatten, join, getBounds} from '@gltf-transform/functions';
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
  // politiebureau Doelwater: kantoorinrichting (hergebruik openbare CC0-bibliotheek)
  {id: 'office_desk', asset: 'metal_office_desk', ratio: 0.12},
  {id: 'drawer_cabinet', asset: 'drawer_cabinet', ratio: 0.3},
  {id: 'potted_plant', asset: 'potted_plant_01', ratio: 0.2},
  {id: 'potted_plant2', asset: 'potted_plant_02', ratio: 0.2},
  {id: 'steel_shelves', asset: 'steel_frame_shelves_01', ratio: 0.3},
  {id: 'desk_lamp', asset: 'desk_lamp_arm_01', ratio: 0.3},
  {id: 'wall_clock', asset: 'wall_clock', ratio: 0.3},
  {id: 'extinguisher', asset: 'korean_fire_extinguisher_01', ratio: 0.3},
  {id: 'sofa', asset: 'Sofa_01', ratio: 0.2},
  {id: 'coffee_table', asset: 'CoffeeTable_01', ratio: 0.3},
  {id: 'school_chair', asset: 'SchoolChair_01', ratio: 0.3},
  {id: 'security_camera', asset: 'security_camera_01', ratio: 0.3},
  {id: 'cardboard_box', asset: 'cardboard_box_01', ratio: 0.08},
  {id: 'laptop', asset: 'classic_laptop', ratio: 0.3},
  // ontbrak in de openbare bibliotheek: eigen Meshy-generaties (meshy-6-lite preview, 5 credits per stuk)
  {id: 'office_chair', meshy: 'ergonomische bureaustoel', task: '01a2747d-53ea-7683-a100-84af5d2e81a8', ratio: 0.22, error: 0.02},
  {id: 'monitor', meshy: 'beeldscherm met toetsenbord en muis', task: '01a2747e-8c39-7308-bbd5-9cb0f12ef0ce', ratio: 0.3, error: 0.02},
  {id: 'locker', meshy: 'stalen lockerkast', task: '01a2747d-9e60-74b1-a6a4-afabb38ff727', ratio: 0.6},
  {id: 'cell_toilet', meshy: 'rvs celtoilet', task: '01a2747e-955f-753b-9446-46423ce68b87', ratio: 0.6},
  {id: 'water_cooler', meshy: 'waterkoeler', task: '01a2747e-a4eb-71eb-8eae-3167ba780104', ratio: 0.6},
  {id: 'copier', meshy: 'kopieerapparaat', task: '01a2747d-b862-7316-9fe5-1d238727f7ab', ratio: 0.5},
  // Sketchfab (fase D/E): `height` = werkelijke hoogte in m (modellen hebben willekeurige eenheden)
  {id: 'amsterdammertje', sketchfab: 'cd54b7c41a104b49ab74d2aca7907869', height: .82, ratio: 1},
  {id: 'dutch_bike', sketchfab: '1967bfe65c164c589351985e7becc8b8', height: 1.12, ratio: .045, error: .04},
  {id: 'nl_traffic_light', sketchfab: '51e10b3176ed4554bcc5ce306f8de3ee', height: 3.4, ratio: .35, error: .01},
  {id: 'bike_signpost', sketchfab: '9a2ef4d6f4494d5db9f8ec7e1248fc99', height: 2.6, ratio: 1},
  {id: 'bike_rack', sketchfab: '597656d383f94bca8fa098905a126ee1', height: .8, ratio: .25, error: .01},
  {id: 'bus_shelter', sketchfab: '2904d92a65b947e7bed44319bc320e84', height: 2.6, ratio: .6},
  {id: 'kebab_shop', sketchfab: 'f459501a39da45ac903136fb927b3a10', height: 3.2, ratio: .3, error: .01, tex: 1024},
  {id: 'chips_shelf', sketchfab: '4e4ccc3074f0474bbfa23611c46a4029', height: 1.9, ratio: .12, error: .01},
  {id: 'groceries', sketchfab: '46d7eb7049ac4becae4258518f86818d', ratio: .4},
  {id: 'cash_register', sketchfab: '1efcbed7fd124a89a9265c693d91b655', height: .35, ratio: .4},
  {id: 'display_case', sketchfab: '2b777f898a3d4ee9bf124390f0440b31', height: 1.3, ratio: .6},
  {id: 'display_fridge', sketchfab: '02db5309fbb24c3888841b483c85f485', height: 2.0, ratio: 1},
  {id: 'pub_counter', sketchfab: 'e3fe5390541649a0bb4dee299e3b07e7', height: 1.1, ratio: .5},
  {id: 'beer_bar', sketchfab: 'e4d0a82b0d6e47e09697276f3e62a246', height: 2.4, ratio: .5},
  {id: 'atm', sketchfab: '22ca75eb5e0d4ee0a02c5b5100a55006', height: 1.75, ratio: .5},
  {id: 'shopping_cart', sketchfab: '96534b56f0d9487db08f00f1f9301fa1', height: 1.0, ratio: 1},
  {id: 'market_stall', sketchfab: 'cb20f7fb78f84347a1bb3b72403c9944', height: 2.6, ratio: 1},
  {id: 'pallets', sketchfab: '18fbfb830f294b44aa8dff530cc2ea12', ratio: 1},
  {id: 'cake_display', sketchfab: '867570f94d654385bb9750248849892b', height: 1.3, ratio: .4},
  // fase F: eigen Meshy text-to-3D (preview + refine met PBR-textuur), taken in tools/meshy/props.json
  ...[['doner_grill', 'verticale dönergrill met vleeskegel', 1.0], ['espresso_machine', 'espressomachine (twee groepen)', .52], ['bread_rack', 'broodrek met broden', 2.0],
    ['clothes_rack', 'kledingrek met kleding', 1.6], ['pharmacy_shelf', 'drogisterijschap', 2.0], ['fruit_stand', 'groente- en fruitkraam met kratten', 1.0],
    ['scooter', 'geparkeerde snorscooter', 1.15], ['wheelie_bin', 'grijze kliko met groen deksel', 1.07], ['underground_bin', 'inwerpzuil ondergrondse container', 1.25],
    ['bar_taps', 'tapzuil met drie kranen', .55]].map(([id, meshy, height]) => ({id, meshy, height, ratio: 1, tex: 1024, refine: true})),
];
const LICENSE_IDS = {'cc0': 'CC0', 'by': 'CC-BY', 'by-sa': 'CC-BY-SA', 'by-nc': 'CC-BY-NC', 'by-nc-sa': 'CC-BY-NC-SA', 'by-nd': 'CC-BY-ND', 'by-nc-nd': 'CC-BY-NC-ND', 'st': 'Sketchfab-Standard'};
// Sketchfab: modelinfo + GLB (de API-token wordt door de netwerkproxy toegevoegd; SKETCHFAB_TOKEN mag een placeholder zijn)
async function sketchfabDoc(io, uid) {
  const auth = {Authorization: 'Token ' + (process.env.SKETCHFAB_TOKEN || 'proxy-injected')};
  const info = JSON.parse((await fetchCached(`https://api.sketchfab.com/v3/models/${uid}`, {sub: 'sketchfab'})).toString());
  const file = path.join(ensureDir(path.join(CACHE, 'sketchfab')), uid + '.glb');
  if (!fs.existsSync(file)) {
    let dl = null;
    for (let i = 0; i < 8; i++) { // Sketchfab begrenst het aantal downloads per minuut
      dl = await (await fetch(`https://api.sketchfab.com/v3/models/${uid}/download`, {headers: auth})).json();
      if (!/too many/i.test(dl.detail || '')) break;
      await new Promise(r => setTimeout(r, 20000 * (i + 1)));
    }
    if (!dl.glb?.url) throw new Error('geen GLB-download voor ' + uid + ': ' + JSON.stringify(dl).slice(0, 200));
    fs.writeFileSync(file, Buffer.from(await (await fetch(dl.glb.url)).arrayBuffer()));
  }
  return {doc: await io.read(file), info};
}
// schaal naar werkelijke hoogte (m) via een nieuwe wortelknoop
function scaleTo(doc, height) {
  const scene = doc.getRoot().getDefaultScene() || doc.getRoot().listScenes()[0];
  const b = getBounds(scene), h = b.max[1] - b.min[1];
  if (!(h > 0)) return 1;
  const k = height / h, root = doc.createNode('schaal').setScale([k, k, k]);
  for (const c of scene.listChildren()) { scene.removeChild(c); root.addChild(c); }
  scene.addChild(root);
  return k;
}

async function main() {
  await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder': MeshoptEncoder});
  const credits = [], sfRecords = [];
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
  for (const m of MODELS) {
    if (only && !only.includes(m.id)) continue;
    let doc, info = null;
    let sf = null;
    if (m.sketchfab) {
      ({doc, info: sf} = await sketchfabDoc(io, m.sketchfab));
    } else if (m.meshy) { // eigen Meshy-generatie (text-to-3D preview, ongetextureerd): bron-GLB staat in tools/worldgen/meshy/<id>.glb
      doc = await io.read(path.join(ROOT, 'tools', 'worldgen', 'meshy', `${m.id}.glb`));
    } else {
      const files = JSON.parse((await fetchCached(`https://api.polyhaven.com/files/${m.asset}`, {sub: 'ph'})).toString());
      info = JSON.parse((await fetchCached(`https://api.polyhaven.com/info/${m.asset}`, {sub: 'ph'})).toString());
      const g = files.gltf['1k'].gltf;
      const dir = ensureDir(path.join(CACHE, 'models', m.asset));
      fs.writeFileSync(path.join(dir, 'model.gltf'), await fetchCached(g.url, {sub: 'ph'}));
      for (const [rel, f] of Object.entries(g.include)) {
        ensureDir(path.dirname(path.join(dir, rel)));
        fs.writeFileSync(path.join(dir, rel), await fetchCached(f.url, {sub: 'ph'}));
      }
      doc = await io.read(path.join(dir, 'model.gltf'));
    }
    const before = count(doc);
    if (m.height) scaleTo(doc, m.height);
    await doc.transform(
      dedup(), flatten(), join(), weld({}),
      simplify({simplifier: MeshoptSimplifier, ratio: m.ratio, error: m.error || 0.004}),
      textureCompress({encoder: sharp, targetFormat: 'webp', resize: [m.tex || 512, m.tex || 512], quality: 80}),
      reorder({encoder: MeshoptEncoder}), quantize(), prune(),
    );
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method: EXTMeshoptCompression.EncoderMethod.QUANTIZE});
    doc.createExtension(EXTTextureWebP).setRequired(true);
    const glb = await io.writeBinary(doc);
    fs.writeFileSync(path.join(OUTM, `${m.id}.glb`), glb);
    console.log(`[model] ${m.id}: ${before} -> ${count(doc)} driehoeken, ${(glb.length / 1024).toFixed(0)} kB`);
    if (m.refine) { // Meshy-generatie (fase F) ook in het register
      const b = getBounds(doc.getRoot().listScenes()[0]);
      const task = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'meshy', 'props.json'), 'utf8')).props[m.id];
      m.task = task?.refine;
      sfRecords.push({id: 'meshy.' + m.id, category: 'prop', name: m.meshy,
        source: {provider: 'meshy', url: 'https://www.meshy.ai', retrieved: new Date().toISOString().slice(0, 10), author: 'Meshy text-to-3D (projecteigenaar)'},
        license: {id: 'Meshy-Generated', url: 'https://www.meshy.ai/terms-of-use', attribution: `Meshy text-to-3D, taak ${m.task}`},
        files: {main: `models/props/${m.id}.glb`}, tags: ['model', 'meshy', m.id],
        cost: {triangles: count(doc), drawCalls: doc.getRoot().listMaterials().length, textureBytes: doc.getRoot().listTextures().reduce((t, x) => t + (x.getImage()?.byteLength || 0), 0), fileBytes: glb.length},
        dimensions: {width: +(b.max[0] - b.min[0]).toFixed(3), height: +(b.max[1] - b.min[1]).toFixed(3), depth: +(b.max[2] - b.min[2]).toFixed(3)},
        materials: doc.getRoot().listMaterials().map(x => x.getName()), animations: []});
    }
    if (sf) {
      const b = getBounds(doc.getRoot().listScenes()[0]), lic = LICENSE_IDS[sf.license?.slug] || 'Sketchfab-Standard';
      sfRecords.push({id: 'sketchfab.' + m.id, category: 'prop', name: sf.name,
        source: {provider: 'sketchfab', url: sf.viewerUrl, retrieved: new Date().toISOString().slice(0, 10), author: sf.user?.displayName || sf.user?.username},
        license: {id: lic, url: sf.license?.url || '', attribution: `"${sf.name}" door ${sf.user?.displayName || sf.user?.username} (${sf.viewerUrl}), ${sf.license?.label}`},
        files: {main: `models/props/${m.id}.glb`}, tags: ['model', 'sketchfab', m.id],
        cost: {triangles: count(doc), drawCalls: doc.getRoot().listMaterials().length, textureBytes: doc.getRoot().listTextures().reduce((t, x) => t + (x.getImage()?.byteLength || 0), 0), fileBytes: glb.length},
        dimensions: {width: +(b.max[0] - b.min[0]).toFixed(3), height: +(b.max[1] - b.min[1]).toFixed(3), depth: +(b.max[2] - b.min[2]).toFixed(3)},
        materials: doc.getRoot().listMaterials().map(x => x.getName()), animations: []});
    }
    credits.push(sf
      ? `- **${m.id}.glb**: ${sf.name} — Sketchfab (${sf.user?.displayName || sf.user?.username}), ${LICENSE_IDS[sf.license?.slug] || sf.license?.label}, ${sf.viewerUrl}`
      : m.meshy
      ? `- **${m.id}.glb**: ${m.meshy} — eigen generatie met Meshy text-to-3D (taak ${m.task}${m.refine ? ', met PBR-textuur' : ''}); eigendom van de projecteigenaar volgens de Meshy-voorwaarden`
      : `- **${m.id}.glb**: ${info.name} — Poly Haven (${Object.keys(info.authors || {}).join(', ')}), CC0, https://polyhaven.com/a/${m.asset}`);
  }
  // Sketchfab-modellen ook in het assetregister (licentie + maker), zie src/assets/schema.js
  if (sfRecords.length) {
    const RP = path.join(ROOT, 'public', 'assets', 'registry.json'), reg = JSON.parse(fs.readFileSync(RP, 'utf8'));
    for (const rec of sfRecords) { const i = reg.assets.findIndex(a => a.id === rec.id); if (i >= 0) reg.assets[i] = rec; else reg.assets.push(rec); }
    reg.assets.sort((a, b) => a.id.localeCompare(b.id));
    fs.writeFileSync(RP, JSON.stringify(reg, null, 2) + '\n');
  }
  if (only) {
    // bestaande regels behouden, bijgewerkte vervangen
    const old = fs.existsSync(path.join(OUTM, 'CREDITS.md')) ? fs.readFileSync(path.join(OUTM, 'CREDITS.md'), 'utf8').split('\n').filter(l => l.startsWith('- **')) : [];
    const ids = new Set(credits.map(c => c.split('**')[1]));
    credits.unshift(...old.filter(l => !ids.has(l.split('**')[1])));
  }
  fs.writeFileSync(path.join(OUTM, 'CREDITS.md'), `# Rekwisieten\n\nCC0-modellen van Poly Haven, Sketchfab-modellen (licentie per regel; privé/niet-commercieel project) en eigen Meshy-generaties, vereenvoudigd en gecomprimeerd met tools/worldgen/models.mjs.\n\n${credits.join('\n')}\n`);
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
