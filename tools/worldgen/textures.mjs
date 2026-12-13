// Downloadt CC0 PBR-texturen (Poly Haven, ambientCG) en een HDRI, comprimeert ze voor het web
// (WebP; ARM = AO/roughness/metalness in R/G/B) en schrijft public/textures/manifest.json + CREDITS.
//
//   node tools/worldgen/textures.mjs
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import sharp from 'sharp';
import {fetchCached} from './fetch.mjs';
import {ROOT, CACHE, ensureDir} from './geo.mjs';

const OUTT = ensureDir(path.join(ROOT, 'public', 'textures'));
// id: game-materiaal, size: tegelgrootte in meters, res: uitvoerresolutie
const MATS = [
  // tegelgroottes = werkelijke afmetingen van de gescande oppervlakken (Poly Haven 'dimensions')
  {id: 'asphalt', src: 'polyhaven', asset: 'asphalt_02', size: 3, res: 1024},
  {id: 'asphalt_clean', src: 'polyhaven', asset: 'clean_asphalt', size: 2.1, res: 1024},
  {id: 'klinker', src: 'polyhaven', asset: 'herringbone_pavement', size: 2, res: 1024},
  {id: 'tiles', src: 'polyhaven', asset: 'square_concrete_pavers', size: 1.8, res: 1024},
  // Nederlandse straatbeeld-materialen (ambientCG, CC0)
  {id: 'road', src: 'ambientcg', asset: 'Asphalt020L', size: 4.6, res: 1024},
  {id: 'stoep', src: 'ambientcg', asset: 'PavingStones136', size: 1.2, res: 1024},
  {id: 'klinker_rood', src: 'ambientcg', asset: 'PavingStones135', size: 1.9, res: 1024},
  {id: 'paving', src: 'polyhaven', asset: 'concrete_pavers', size: 2, res: 1024},
  {id: 'plaza', src: 'polyhaven', asset: 'rectangular_paving', size: 3, res: 1024},
  {id: 'grass', src: 'ambientcg', asset: 'Grass004', size: 3, res: 1024},
  {id: 'soil', src: 'polyhaven', asset: 'brown_mud_leaves_01', size: 3, res: 512},
  {id: 'gravel', src: 'polyhaven', asset: 'gravel_stones', size: 2, res: 512},
  {id: 'concrete', src: 'polyhaven', asset: 'brushed_concrete', size: 3, res: 1024},
  {id: 'sand', src: 'polyhaven', asset: 'park_sand', size: 3, res: 512},
  {id: 'granite', src: 'polyhaven', asset: 'granite_tile', size: 1.5, res: 512},
  {id: 'roof_tiles', src: 'polyhaven', asset: 'roof_tiles', size: 3, res: 1024},
  {id: 'roof_flat', src: 'polyhaven', asset: 'tarred_gravel', size: 4, res: 512},
  {id: 'brick', src: 'polyhaven', asset: 'brick_wall_02', size: 2.5, res: 1024},
  {id: 'metal', src: 'ambientcg', asset: 'Metal032', size: 1, res: 512},
  {id: 'bark', src: 'polyhaven', asset: 'bark_brown_02', size: 1.5, res: 512},
  // interieur/gevel De Après Skihut (Stadhuisplein)
  {id: 'wood_planks', src: 'polyhaven', asset: 'wood_planks', size: 2, res: 1024},
  {id: 'wood_floor', src: 'polyhaven', asset: 'wood_floor_deck', size: 2, res: 1024},
];
const HDRI = 'kloofendal_48d_partly_cloudy_puresky';

async function polyhaven(asset) {
  const files = JSON.parse((await fetchCached(`https://api.polyhaven.com/files/${asset}`, {sub: 'ph'})).toString());
  const info = JSON.parse((await fetchCached(`https://api.polyhaven.com/info/${asset}`, {sub: 'ph'})).toString());
  const pick = (k) => files[k]?.['2k']?.jpg?.url || files[k]?.['2k']?.png?.url || files[k]?.['1k']?.jpg?.url;
  const get = async (k) => { const u = pick(k); return u ? fetchCached(u, {sub: 'ph'}) : null; };
  return {
    diff: await get('Diffuse'), nor: await get('nor_gl'), rough: await get('Rough'), ao: await get('AO'), arm: await get('arm'),
    credit: `${info.name} — Poly Haven (${(Object.keys(info.authors || {})).join(', ')}), CC0, https://polyhaven.com/a/${asset}`,
  };
}
async function ambientcg(asset) {
  const zip = await fetchCached(`https://ambientcg.com/get?file=${asset}_2K-JPG.zip`, {sub: 'acg'});
  const dir = ensureDir(path.join(CACHE, 'acg', asset));
  const zf = path.join(dir, 'a.zip');
  fs.writeFileSync(zf, zip);
  execFileSync('python3', ['-I', '-c', 'import zipfile,sys;zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])', zf, dir]);
  const f = (s) => { const n = fs.readdirSync(dir).find(x => x.includes(s) && x.endsWith('.jpg')); return n ? fs.readFileSync(path.join(dir, n)) : null; };
  return {diff: f('_Color'), nor: f('_NormalGL'), rough: f('_Roughness'), ao: f('_AmbientOcclusion'), metal: f('_Metalness'),
    credit: `${asset} — ambientCG (Lennart Demes), CC0, https://ambientcg.com/a/${asset}`};
}

async function main() {
  // ONLY=id1,id2: alleen deze materialen (bij)werken, rest van het manifest behouden
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
  const manifest = only ? JSON.parse(fs.readFileSync(path.join(OUTT, 'manifest.json'), 'utf8')) : {materials: {}, hdri: null};
  const credits = [];
  for (const m of MATS) {
    if (only && !only.includes(m.id)) { if (manifest.materials[m.id]) manifest.materials[m.id].size = m.size; continue; }
    const t = m.src === 'polyhaven' ? await polyhaven(m.asset) : await ambientcg(m.asset);
    if (!t.diff) { console.warn('geen diffuse voor', m.asset); continue; }
    const R = m.res;
    await sharp(t.diff).resize(R, R).webp({quality: 82}).toFile(path.join(OUTT, `${m.id}_diff.webp`));
    if (t.nor) await sharp(t.nor).resize(R, R).webp({quality: 88}).toFile(path.join(OUTT, `${m.id}_nor.webp`));
    // ARM: R=AO, G=roughness, B=metalness
    const ch = async (buf, def) => buf ? sharp(buf).resize(R, R).greyscale().raw().toBuffer() : Buffer.alloc(R * R, def);
    let ao, rough, metal;
    if (t.arm) {
      const a = await sharp(t.arm).resize(R, R).removeAlpha().raw().toBuffer();
      ao = Buffer.alloc(R * R); rough = Buffer.alloc(R * R); metal = Buffer.alloc(R * R);
      for (let i = 0; i < R * R; i++) { ao[i] = a[i * 3]; rough[i] = a[i * 3 + 1]; metal[i] = a[i * 3 + 2]; }
    } else {
      ao = await ch(t.ao, 255); rough = await ch(t.rough, 200); metal = await ch(t.metal, 0);
    }
    const arm = Buffer.alloc(R * R * 3);
    for (let i = 0; i < R * R; i++) { arm[i * 3] = ao[i]; arm[i * 3 + 1] = rough[i]; arm[i * 3 + 2] = metal[i]; }
    await sharp(arm, {raw: {width: R, height: R, channels: 3}}).webp({quality: 85}).toFile(path.join(OUTT, `${m.id}_arm.webp`));
    manifest.materials[m.id] = {size: m.size, normal: !!t.nor, source: t.credit};
    credits.push(`- **${m.id}**: ${t.credit}`);
    console.log('[tex]', m.id, '<-', m.asset);
  }
  if (only) {
    fs.writeFileSync(path.join(OUTT, 'manifest.json'), JSON.stringify(manifest, null, 1));
    const lines = Object.entries(manifest.materials).map(([k, v]) => `- **${k}**: ${v.source}`);
    lines.push(`- **hemel/HDRI**: ${manifest.hdri.source}`);
    fs.writeFileSync(path.join(OUTT, 'CREDITS.md'), `# Texturen en HDRI\n\nAlle bestanden zijn CC0 (publiek domein) en automatisch gedownload met tools/worldgen/textures.mjs.\n\n${lines.join('\n')}\n`);
    return;
  }
  // HDRI: 1k .hdr voor beeldgebaseerde belichting, 4k LDR (JPEG) als zichtbare lucht
  const files = JSON.parse((await fetchCached(`https://api.polyhaven.com/files/${HDRI}`, {sub: 'ph'})).toString());
  const hdr1 = await fetchCached(files.hdri['1k'].hdr.url, {sub: 'ph'});
  fs.writeFileSync(path.join(OUTT, 'sky_1k.hdr'), hdr1);
  const hdr4 = await fetchCached(files.hdri['4k'].hdr.url, {sub: 'ph'});
  const {w, h, rgb} = decodeHDR(hdr4);
  const ldr = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h * 3; i++) {
    const v = rgb[i] * 0.85;
    const t = v / (1 + v) * 1.25;                       // zachte Reinhard
    ldr[i] = Math.max(0, Math.min(255, Math.round(Math.pow(Math.min(1, t), 1 / 2.2) * 255)));
  }
  await sharp(ldr, {raw: {width: w, height: h, channels: 3}}).resize(4096, 2048).jpeg({quality: 86}).toFile(path.join(OUTT, 'sky_4k.jpg'));
  const info = JSON.parse((await fetchCached(`https://api.polyhaven.com/info/${HDRI}`, {sub: 'ph'})).toString());
  manifest.hdri = {env: 'sky_1k.hdr', background: 'sky_4k.jpg', source: `${info.name} — Poly Haven (${Object.keys(info.authors || {}).join(', ')}), CC0, https://polyhaven.com/a/${HDRI}`};
  credits.push(`- **hemel/HDRI**: ${manifest.hdri.source}`);
  fs.writeFileSync(path.join(OUTT, 'manifest.json'), JSON.stringify(manifest, null, 1));
  fs.writeFileSync(path.join(OUTT, 'CREDITS.md'), `# Texturen en HDRI\n\nAlle bestanden zijn CC0 (publiek domein) en automatisch gedownload met tools/worldgen/textures.mjs.\n\n${credits.join('\n')}\n`);
}

// Radiance RGBE (.hdr) decoder (nieuwe RLE)
function decodeHDR(buf) {
  let off = 0;
  const line = () => { let s = ''; while (buf[off] !== 10) s += String.fromCharCode(buf[off++]); off++; return s; };
  let l;
  while ((l = line()) !== '') {}
  const dims = line().split(' ');
  const h = +dims[1], w = +dims[3];
  const rgb = new Float32Array(w * h * 3);
  const scan = new Uint8Array(w * 4);
  for (let y = 0; y < h; y++) {
    if (buf[off] === 2 && buf[off + 1] === 2) {
      off += 4;
      for (let c = 0; c < 4; c++) {
        let x = 0;
        while (x < w) {
          let n = buf[off++];
          if (n > 128) { n -= 128; const v = buf[off++]; for (let k = 0; k < n; k++) scan[(x++) * 4 + c] = v; }
          else for (let k = 0; k < n; k++) scan[(x++) * 4 + c] = buf[off++];
        }
      }
    } else {
      for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) scan[x * 4 + c] = buf[off++];
    }
    for (let x = 0; x < w; x++) {
      const e = scan[x * 4 + 3];
      const f = e ? Math.pow(2, e - 136) : 0;
      const k = (y * w + x) * 3;
      rgb[k] = scan[x * 4] * f; rgb[k + 1] = scan[x * 4 + 1] * f; rgb[k + 2] = scan[x * 4 + 2] * f;
    }
  }
  return {w, h, rgb};
}

main().catch(e => { console.error(e); process.exit(1); });
