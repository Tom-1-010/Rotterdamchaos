// Overture Maps (open data, afgeleid van o.a. OpenStreetMap) uit de openbare S3-bucket.
// Overpass is vanuit de bouwomgeving onbereikbaar; Overture bevat dezelfde OSM-informatie
// (tramroutes met lijnnummers, maximumsnelheden, veerroutes, haltes, POI's) als GeoParquet.
// We lezen alleen de footer + de row groups waarvan de bbox-statistiek het speelgebied raakt
// (HTTP-range-requests via hyparquet), en cachen het resultaat in tools/worldgen/cache/overture/.
//
//   NODE_USE_ENV_PROXY=1 node tools/worldgen/overture.mjs        → cache/overture/<thema>.json
//
// Licenties: Overture transportation/base = ODbL (OpenStreetMap-bijdragers), places = CDLA-Permissive-2.0.
import fs from 'node:fs';
import path from 'node:path';
import {parquetMetadataAsync, parquetReadObjects, asyncBufferFromUrl, cachedAsyncBuffer} from 'hyparquet';
import {compressors} from 'hyparquet-compressors';
import {CACHE, ensureDir, areaLonLatBox} from './geo.mjs';

const BUCKET = 'https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/';
export const RELEASE = process.env.OVERTURE_RELEASE || '2026-11-18.0';
const DIR = ensureDir(path.join(CACHE, 'overture'));

export const THEMES = {
  segment: {path: 'theme=transportation/type=segment',
    columns: ['id', 'names', 'subtype', 'class', 'subclass', 'routes', 'speed_limits', 'rail_flags', 'level_rules', 'geometry']},
  place: {path: 'theme=places/type=place',
    columns: ['id', 'names', 'basic_category', 'taxonomy', 'confidence', 'operating_status', 'brand', 'addresses', 'geometry']},
  infrastructure: {path: 'theme=base/type=infrastructure',
    columns: ['id', 'names', 'subtype', 'class', 'source_tags', 'level', 'height', 'geometry']},
};

async function listKeys(prefix) {
  const keys = [];
  let token = '';
  for (;;) {
    const u = `${BUCKET}?list-type=2&prefix=${encodeURIComponent(prefix)}${token ? '&continuation-token=' + encodeURIComponent(token) : ''}`;
    const xml = await (await fetch(u)).text();
    for (const m of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) if (m[1].endsWith('.parquet')) keys.push(m[1]);
    const t = xml.match(/<NextContinuationToken>([^<]+)</);
    if (!t) break;
    token = t[1];
  }
  return keys;
}

const statOf = (rg, name) => rg.columns.find(c => c.meta_data.path_in_schema.join('.') === name)?.meta_data.statistics;
const num = v => typeof v === 'bigint' ? Number(v) : v;

// Zet BigInts om zodat JSON.stringify werkt.
const plain = v => JSON.parse(JSON.stringify(v, (k, x) => typeof x === 'bigint' ? Number(x) : x));

export async function fetchTheme(name, box) {
  const th = THEMES[name];
  const cacheFile = path.join(DIR, `${name}-${RELEASE}-${box.map(v => v.toFixed(4)).join('_')}.json`);
  if (fs.existsSync(cacheFile)) return JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
  const [lon1, lat1, lon2, lat2] = box;
  const keys = await listKeys(`release/${RELEASE}/${th.path}/`);
  console.log(`${name}: ${keys.length} bestanden`);
  const rows = [];
  for (const key of keys) {
    const file = cachedAsyncBuffer(await asyncBufferFromUrl({url: BUCKET + key}));
    const md = await parquetMetadataAsync(file);
    let start = 0;
    for (const rg of md.row_groups) {
      const n = num(rg.num_rows), s0 = start;
      start += n;
      const xmin = statOf(rg, 'bbox.xmin'), xmax = statOf(rg, 'bbox.xmax'), ymin = statOf(rg, 'bbox.ymin'), ymax = statOf(rg, 'bbox.ymax');
      if (!xmin || !xmax || !ymin || !ymax) continue;
      if (num(xmin.min_value ?? xmin.min) > lon2 || num(xmax.max_value ?? xmax.max) < lon1) continue;
      if (num(ymin.min_value ?? ymin.min) > lat2 || num(ymax.max_value ?? ymax.max) < lat1) continue;
      const objs = await parquetReadObjects({file, columns: [...th.columns, 'bbox'], rowStart: s0, rowEnd: s0 + n, compressors});
      let kept = 0;
      for (const o of objs) {
        const b = o.bbox;
        if (!b || b.xmin > lon2 || b.xmax < lon1 || b.ymin > lat2 || b.ymax < lat1) continue;
        delete o.bbox;
        rows.push(plain(o));
        kept++;
      }
      console.log(`  ${key.split('/').pop().slice(0, 10)} rg ${s0}: ${kept}/${n}`);
    }
  }
  fs.writeFileSync(cacheFile, JSON.stringify(rows));
  console.log(`${name}: ${rows.length} objecten → ${path.relative(process.cwd(), cacheFile)}`);
  return rows;
}

export function overtureBox(pad = 150) {
  const b = areaLonLatBox(undefined, pad);
  return [b.west, b.south, b.east, b.north];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const box = overtureBox();
  console.log('bbox', box);
  const only = process.argv.slice(2);
  for (const name of Object.keys(THEMES)) if (!only.length || only.includes(name)) await fetchTheme(name, box);
}
