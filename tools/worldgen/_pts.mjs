import fs from 'node:fs'; import path from 'node:path'; import sharp from 'sharp';
import {OUT, lonLatToLocal} from './geo.mjs';
const TER = JSON.parse(fs.readFileSync(path.join(OUT, 'terrain.json'), 'utf8'));
const H = await sharp(path.join(OUT, 'heights.png')).raw().toBuffer();
const g = (x, z) => { const i = Math.floor((x - TER.x0) / TER.cell), j = Math.floor((z - TER.z0) / TER.cell), k = (j * TER.width + i) * 4; return +((H[k] * 256 + H[k + 1]) / 100 - 50).toFixed(2); };
const seg = JSON.parse(fs.readFileSync(fs.readdirSync('tools/worldgen/cache/overture').filter(f => f.startsWith('segment')).map(f => 'tools/worldgen/cache/overture/' + f)[0]));
for (const n of ['Lijnbaan', 'Coolsingel', 'Binnenrotte', 'Boompjes']) {
  const s = seg.filter(r => r.names?.primary === n).slice(0, 3);
  for (const r of s) { const pts = r.geometry.coordinates.map(([lo, la]) => { const p = lonLatToLocal(lo, la, 0); return [Math.round(p[0]), Math.round(p[2]), g(p[0], p[2])]; }); console.log(n, r.class, JSON.stringify([pts[0], pts[pts.length - 1]])); }
}
for (const a of process.argv.slice(2)) { const [x, z] = a.split(',').map(Number); console.log('g', x, z, g(x, z)); }
