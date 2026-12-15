#!/usr/bin/env node
/* 3D BAG (CC BY 4.0 — 3DGI et al.) voor het hele speelgebied ophalen.
   De OGC-API (api.3dbag.nl) geeft bij grote bbox's onvolledige pagina's terug; daarom gebruiken we de officiële
   downloadtegels (CityJSON, data.3dbag.nl/<versie>/tiles/…). De lijst met tegels die het speelgebied raken staat in
   bag-tiles.json (afgeleid uit data.3dbag.nl/<versie>/tile_index.fgb).
   Per pand bewaren we alleen wat de gevelbouw nodig heeft: LoD 0-voetafdruk, LoD 2.2-solid(s) met semantiek, enkele
   attributen. Uitvoer: tools/worldgen/cache/3dbag/<tegel>.json (niet in git).
   Gebruik: NODE_USE_ENV_PROXY=1 node tools/worldgen/bag-fetch.mjs */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import {AREA, CACHE, HERE, ensureDir, localToLonLat} from './geo.mjs';
import {wgs84ToRD} from '../../src/world/geo-rd.js';

const DIR = ensureDir(path.join(CACHE, '3dbag'));
const RAW = ensureDir(path.join(CACHE, '3dbag-raw'));
const PAD = 80;
const KEEP = ['oorspronkelijkbouwjaar', 'b3_h_maaiveld', 'b3_h_dak_max', 'b3_h_dak_70p', 'b3_h_dak_50p', 'b3_dak_type', 'b3_bouwlagen', 'b3_opp_grond', 'status'];
const LIST = JSON.parse(fs.readFileSync(path.join(HERE, 'bag-tiles.json'), 'utf8'));

/** RD-bbox van het (gedraaide) lokale speelgebied, met marge. */
export function areaRD(area = AREA, pad = PAD) {
  const c = [[area.x[0] - pad, area.z[0] - pad], [area.x[1] + pad, area.z[0] - pad], [area.x[0] - pad, area.z[1] + pad], [area.x[1] + pad, area.z[1] + pad]]
    .map(([x, z]) => { const [lon, lat] = localToLonLat(x, z); return wgs84ToRD(lat, lon); });
  return [Math.min(...c.map(p => p.x)), Math.min(...c.map(p => p.y)), Math.max(...c.map(p => p.x)), Math.max(...c.map(p => p.y))];
}

/** CityJSON-tegel → compacte panden binnen de bbox (vertices per pand opnieuw geïndexeerd, in RD-meters). */
export function stripTile(cj, bbox) {
  const T = cj.transform, V = cj.vertices;
  const rd = i => [V[i][0] * T.scale[0] + T.translate[0], V[i][1] * T.scale[1] + T.translate[1], V[i][2] * T.scale[2] + T.translate[2]];
  const out = [];
  for (const [id, bld] of Object.entries(cj.CityObjects)) {
    if (bld.type !== 'Building') continue;
    const g0 = bld.geometry?.find(g => g.lod === '0');
    const map = new Map(), verts = [];
    const remap = b => Array.isArray(b) ? b.map(remap) : (map.has(b) ? map.get(b) : (map.set(b, verts.length), verts.push(rd(b).map(v => Math.round(v * 1000) / 1000)), verts.length - 1));
    const parts = [];
    for (const cid of bld.children || []) {
      const o = cj.CityObjects[cid];
      const g = o?.geometry?.find(q => q.lod === '2.2');
      if (!g) continue;
      parts.push({boundaries: remap(g.boundaries), semantics: {surfaces: g.semantics?.surfaces?.map(s => ({type: s.type, edge: s.on_footprint_edge})), values: g.semantics?.values}});
    }
    const lod0 = g0 ? remap(g0.boundaries) : null;
    if (!verts.length) continue;
    const xs = verts.map(v => v[0]), ys = verts.map(v => v[1]);
    if (Math.max(...xs) < bbox[0] || Math.min(...xs) > bbox[2] || Math.max(...ys) < bbox[1] || Math.min(...ys) > bbox[3]) continue;
    const a = {};
    for (const k of KEEP) if (bld.attributes?.[k] !== undefined) a[k] = bld.attributes[k];
    out.push({id, vertices: verts, a, lod0, parts});
  }
  return out;
}

async function download(t) {
  const file = path.join(RAW, t.id.replace(/\//g, '-') + '.city.json.gz');
  if (fs.existsSync(file)) return file;
  const [z, x, y] = t.id.split('/');
  const url = `https://data.3dbag.nl/${LIST.version}/tiles/${z}/${x}/${y}/${z}-${x}-${y}.city.json.gz`;
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, {headers: {'User-Agent': 'rotterdam-worldgen/1.0'}});
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const buf = Buffer.from(await r.arrayBuffer());
      const sha = crypto.createHash('sha256').update(buf).digest('hex');
      // fetch pakt Content-Encoding: gzip al uit; de sha256 in de index geldt voor het gz-bestand
      if (sha !== t.sha256 && buf[0] === 0x1f) console.warn('let op: sha256 wijkt af voor', t.id);
      fs.writeFileSync(file, buf);
      return file;
    } catch (e) {
      if (i >= 4) throw e;
      await new Promise(res => setTimeout(res, 2000 * (i + 1) ** 2));
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const bbox = areaRD();
  console.log('speelgebied RD', bbox.map(Math.round).join(','));
  let total = 0;
  for (const t of LIST.tiles) {
    if (t.bbox[2] < bbox[0] || t.bbox[0] > bbox[2] || t.bbox[3] < bbox[1] || t.bbox[1] > bbox[3]) continue;
    const out = path.join(DIR, t.id.replace(/\//g, '-') + '.json');
    if (fs.existsSync(out)) { total += JSON.parse(fs.readFileSync(out, 'utf8')).features.length; continue; }
    const gz = await download(t);
    const raw = fs.readFileSync(gz), cj = JSON.parse((raw[0] === 0x1f && raw[1] === 0x8b ? zlib.gunzipSync(raw) : raw).toString('utf8'));
    const feats = stripTile(cj, bbox);
    fs.writeFileSync(out, JSON.stringify({tile: t.id, features: feats}));
    total += feats.length;
    console.log(t.id, feats.length, 'panden');
  }
  console.log('klaar:', total, 'panden');
}
