// Dakhoogte-raster uit de 3D-gebouwen (voor cameraclipping en zichtlijnen in de game).
//   node tools/worldgen/roofs.mjs
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {crawlTileset} from './tiles-crawl.mjs';
import {fetchCached, pool} from './fetch.mjs';
import {parseTile} from './b3dm.mjs';
import {CONFIG, OUT} from './geo.mjs';

const T = JSON.parse(fs.readFileSync(path.join(OUT, 'terrain.json'), 'utf8'));
const {cell: CELL, width: W, height: H, x0, z0} = T;
const roof = new Float32Array(W * H).fill(-100);

function rasterTri(P) {
  const xs = [P[0], P[3], P[6]], zs = [P[2], P[5], P[8]];
  const i0 = Math.max(0, Math.floor((Math.min(...xs) - x0) / CELL)), i1 = Math.min(W - 1, Math.floor((Math.max(...xs) - x0) / CELL));
  const j0 = Math.max(0, Math.floor((Math.min(...zs) - z0) / CELL)), j1 = Math.min(H - 1, Math.floor((Math.max(...zs) - z0) / CELL));
  const d = (P[5] - P[8]) * (P[0] - P[6]) + (P[6] - P[3]) * (P[2] - P[8]);
  const maxY = Math.max(P[1], P[4], P[7]);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const px = x0 + (i + .5) * CELL, pz = z0 + (j + .5) * CELL;
    let inside = false;
    if (Math.abs(d) > 1e-9) {
      const l1 = ((P[5] - P[8]) * (px - P[6]) + (P[6] - P[3]) * (pz - P[8])) / d;
      const l2 = ((P[8] - P[2]) * (px - P[6]) + (P[0] - P[6]) * (pz - P[8])) / d;
      inside = l1 >= -0.02 && l2 >= -0.02 && 1 - l1 - l2 >= -0.02;
    }
    // verticale wanden: neem de cel toch mee als het driehoekje er doorheen loopt (dunne gevels)
    if (!inside && Math.abs(d) <= 1e-9) inside = true;
    if (inside && maxY > roof[j * W + i]) roof[j * W + i] = maxY;
  }
}

const leaves = await crawlTileset(CONFIG.tilesets.buildings);
await pool(leaves, 6, async (leaf) => {
  const buf = await fetchCached(leaf.url, {sub: 'tiles'});
  if (!buf) return;
  for (const p of parseTile(buf).prims) for (let t = 0; t < p.index.length; t += 3) {
    const P = [];
    for (let k = 0; k < 3; k++) { const v = p.index[t + k]; P.push(p.position[v * 3], p.position[v * 3 + 1], p.position[v * 3 + 2]); }
    rasterTri(P);
  }
});
const img = Buffer.alloc(W * H * 4);
let n = 0;
for (let i = 0; i < W * H; i++) {
  const v = roof[i] > -50 ? Math.min(65535, Math.round((roof[i] + 50) * 100)) : 0;
  if (v) n++;
  img[i * 4] = v >> 8; img[i * 4 + 1] = v & 255; img[i * 4 + 2] = v ? 255 : 0; img[i * 4 + 3] = 255;
}
await sharp(img, {raw: {width: W, height: H, channels: 4}}).png({compressionLevel: 9}).toFile(path.join(OUT, 'roofs.png'));
console.log(`[roofs] ${n} cellen met bebouwing`);
