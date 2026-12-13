// 3D Rotterdam (gebouwen/bruggen) -> game-chunks.
// Per chunk van CONFIG.chunkSize m: één GLB met samengevoegde geometrie (lokaal stelsel,
// meshopt-gecomprimeerd) + een textuuratlas. De GLB bevat een kleine atlas (LOD-textuur);
// de scherpe atlas staat ernaast als WebP en wordt in de game pas dichtbij geladen.
//
//   node tools/worldgen/tiles-build.mjs buildings|bridges
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {Document, NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP} from '@gltf-transform/extensions';
import {weld, reorder, quantize, dedup, prune} from '@gltf-transform/functions';
import {MeshoptEncoder} from 'meshoptimizer';
import {crawlTileset} from './tiles-crawl.mjs';
import {fetchCached, pool} from './fetch.mjs';
import {parseTile} from './b3dm.mjs';
import {CONFIG, AREA, OUT, ensureDir, lonLatToLocal} from './geo.mjs';

const which = process.argv[2] || 'buildings';
const CS = CONFIG.chunkSize;
const outDir = ensureDir(path.join(OUT, which));
const HI = +(process.env.HI || 2048), HI_NEAR = +(process.env.HI_NEAR || 4096), LO = +(process.env.LO || 512);
const NEAR_R = +(process.env.NEAR_R || 650); // chunks binnen deze straal rond de oorsprong krijgen HI_NEAR
const R2D = 180 / Math.PI;

function chunkOf(x, z) { return [Math.floor((x - AREA.x[0]) / CS), Math.floor((z - AREA.z[0]) / CS)]; }

async function main() {
  console.log(`[${which}] tegels zoeken…`);
  const leaves = await crawlTileset(CONFIG.tilesets[which]);
  console.log(`[${which}] ${leaves.length} tegels`);
  const chunks = new Map();
  await pool(leaves, 6, async (leaf) => {
    const buf = await fetchCached(leaf.url, {sub: 'tiles'});
    if (!buf) return;
    const tile = parseTile(buf);
    const r = leaf.region;
    const [cx0, , cz0] = lonLatToLocal((r[0] + r[2]) / 2 * R2D, (r[1] + r[3]) / 2 * R2D, 0);
    for (const p of tile.prims) {
      // bodemvlakken van gebouwen weg (nooit zichtbaar)
      const keep = [];
      let sx = 0, sz = 0, n = 0;
      for (let t = 0; t < p.index.length; t += 3) {
        const a = p.index[t], b = p.index[t + 1], c = p.index[t + 2];
        const P = p.position;
        const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
        const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz);
        if (l < 1e-9) continue;
        if (which === 'buildings' && ny / l < -0.97) continue;
        keep.push(a, b, c);
        sx += P[a * 3]; sz += P[a * 3 + 2]; n++;
      }
      if (!keep.length) continue;
      p.index = Uint32Array.from(keep);
      // bruggen: per primitief indelen (lange bruggen over meerdere chunks); gebouwen: per tegel
      const [cx, cz] = which === 'bridges' ? chunkOf(sx / n, sz / n) : chunkOf(cx0, cz0);
      if (cx < 0 || cz < 0 || cx * CS + AREA.x[0] >= AREA.x[1] || cz * CS + AREA.z[0] >= AREA.z[1]) continue;
      const key = `${cx}_${cz}`;
      if (!chunks.has(key)) chunks.set(key, {cx, cz, prims: [], images: []});
      const ch = chunks.get(key);
      if (p.image !== null) {
        ch.images.push(tile.images[p.image]);
        p.image = ch.images.length - 1;
      }
      ch.prims.push(p);
    }
  });
  console.log(`[${which}] ${chunks.size} chunks bouwen…`);
  const manifest = [];
  await MeshoptEncoder.ready;
  let totalBytes = 0;
  for (const ch of [...chunks.values()].sort((a, b) => a.cx - b.cx || a.cz - b.cz)) {
    const info = await buildChunk(ch);
    if (info) { manifest.push(info); totalBytes += info.bytes; }
  }
  fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify({chunkSize: CS, area: AREA, chunks: manifest}));
  console.log(`[${which}] klaar: ${manifest.length} chunks, ${(totalBytes / 1e6).toFixed(1)} MB`);
}

// ---------- atlas ----------
async function packAtlas(images, size) {
  const metas = await Promise.all(images.map(b => sharp(b).metadata()));
  const PAD = 4;
  const tryPack = (s) => {
    const rects = metas.map((m, i) => ({i, w: Math.max(4, Math.round(m.width * s / 4) * 4), h: Math.max(4, Math.round(m.height * s / 4) * 4)}));
    const order = [...rects].sort((a, b) => b.h - a.h);
    let x = 0, y = 0, rowH = 0;
    for (const r of order) {
      const W = r.w + PAD * 2, H = r.h + PAD * 2;
      if (x + W > size) { x = 0; y += rowH; rowH = 0; }
      if (W > size) return null;
      r.x = x + PAD; r.y = y + PAD; x += W; rowH = Math.max(rowH, H);
    }
    if (y + rowH > size) return null;
    return rects;
  };
  const totalArea = metas.reduce((s, m) => s + m.width * m.height, 0);
  let s = Math.min(1, Math.sqrt(size * size * 0.92 / totalArea));
  let rects = null;
  while (!(rects = tryPack(s))) s *= 0.95;
  const comps = await Promise.all(rects.map(async r => ({
    input: await sharp(images[r.i]).resize(r.w, r.h, {fit: 'fill'})
      .extend({top: PAD, bottom: PAD, left: PAD, right: PAD, extendWith: 'copy'}).png().toBuffer(),
    left: r.x - PAD, top: r.y - PAD,
  })));
  const usedH = Math.max(...rects.map(r => r.y + r.h + PAD));
  const H = Math.min(size, 2 ** Math.ceil(Math.log2(usedH)));
  const img = sharp({create: {width: size, height: H, channels: 3, background: {r: 128, g: 128, b: 128}}}).composite(comps);
  const raw = await img.png().toBuffer();
  const uvRects = [];
  for (const r of rects) uvRects[r.i] = [r.x / size, r.y / H, r.w / size, r.h / H];
  return {png: raw, width: size, height: H, uvRects, scale: s};
}

// ---------- chunk ----------
async function buildChunk(ch) {
  const key = `${ch.cx}_${ch.cz}`;
  const ccx = AREA.x[0] + (ch.cx + .5) * CS, ccz = AREA.z[0] + (ch.cz + .5) * CS;
  const near = Math.hypot(ccx, ccz) < NEAR_R;
  let atlas = null;
  if (ch.images.length) atlas = await packAtlas(ch.images, near ? HI_NEAR : HI);
  // samenvoegen in twee groepen: getextureerd (atlas) en effen (vertexkleur)
  const groups = {tex: {P: [], N: [], U: [], C: [], I: []}, plain: {P: [], N: [], U: [], C: [], I: []}};
  let min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9], tris = 0;
  for (const p of ch.prims) {
    const g = p.image !== null && atlas ? groups.tex : groups.plain;
    const base = g.P.length / 3;
    // alleen gebruikte vertices overnemen
    const remap = new Map();
    for (const vi of p.index) {
      if (!remap.has(vi)) {
        remap.set(vi, base + remap.size);
        const x = p.position[vi * 3], y = p.position[vi * 3 + 1], z = p.position[vi * 3 + 2];
        g.P.push(x, y, z);
        min = [Math.min(min[0], x), Math.min(min[1], y), Math.min(min[2], z)];
        max = [Math.max(max[0], x), Math.max(max[1], y), Math.max(max[2], z)];
        if (p.normal) g.N.push(p.normal[vi * 3], p.normal[vi * 3 + 1], p.normal[vi * 3 + 2]); else g.N.push(0, 1, 0);
        if (g === groups.tex) {
          const [ox, oy, sw, sh] = atlas.uvRects[p.image];
          const u = Math.min(1, Math.max(0, p.uv[vi * 2])), v = Math.min(1, Math.max(0, p.uv[vi * 2 + 1]));
          g.U.push(ox + u * sw, oy + v * sh);
        } else {
          g.C.push(...p.color.slice(0, 3));
        }
      }
      g.I.push(remap.get(vi));
    }
    tris += p.index.length / 3;
  }
  const doc = new Document();
  const buffer = doc.createBuffer();
  const mesh = doc.createMesh(key);
  let loTex = null;
  if (groups.tex.I.length) {
    const lo = await sharp(atlas.png).resize(Math.max(64, Math.round(atlas.width * LO / HI)), Math.max(32, Math.round(atlas.height * LO / HI))).webp({quality: 72}).toBuffer();
    const hi = await sharp(atlas.png).webp({quality: near ? 80 : 76, effort: 5}).toBuffer();
    fs.writeFileSync(path.join(outDir, `${key}.webp`), hi);
    loTex = doc.createTexture('atlas').setImage(lo).setMimeType('image/webp');
  }
  for (const [name, g] of Object.entries(groups)) {
    if (!g.I.length) continue;
    const prim = doc.createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.P)).setBuffer(buffer))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.N)).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(g.P.length / 3 > 65535 ? new Uint32Array(g.I) : new Uint16Array(g.I)).setBuffer(buffer));
    const mat = doc.createMaterial(name).setRoughnessFactor(0.85).setMetallicFactor(0);
    if (name === 'tex') {
      prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(g.U)).setBuffer(buffer));
      mat.setBaseColorTexture(loTex);
    } else {
      prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.C)).setBuffer(buffer));
    }
    prim.setMaterial(mat);
    mesh.addPrimitive(prim);
  }
  const node = doc.createNode(key).setMesh(mesh);
  doc.createScene().addChild(node);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method: EXTMeshoptCompression.EncoderMethod.QUANTIZE});
  if (loTex) doc.createExtension(EXTTextureWebP).setRequired(true);
  await doc.transform(dedup(), weld(), reorder({encoder: MeshoptEncoder}), quantize({quantizePosition: 16, quantizeNormal: 8, quantizeTexcoord: 14}), prune());
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder': MeshoptEncoder});
  const glb = await io.writeBinary(doc);
  fs.writeFileSync(path.join(outDir, `${key}.glb`), glb);
  const hiBytes = fs.existsSync(path.join(outDir, `${key}.webp`)) ? fs.statSync(path.join(outDir, `${key}.webp`)).size : 0;
  const bytes = glb.length + hiBytes;
  console.log(`  ${which} ${key}: ${tris} dr, ${ch.images.length} texturen -> atlas ${atlas ? atlas.width + 'x' + atlas.height + ' s=' + atlas.scale.toFixed(2) : '-'}, ${(glb.length / 1024).toFixed(0)} kB + ${(hiBytes / 1024).toFixed(0)} kB`);
  return {key, cx: ch.cx, cz: ch.cz, min: min.map(v => +v.toFixed(1)), max: max.map(v => +v.toFixed(1)), tris, hi: hiBytes ? `${key}.webp` : null, bytes};
}

main().catch(e => { console.error(e); process.exit(1); });
