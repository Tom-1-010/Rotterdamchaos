// Doorloopt een 3D Tiles 1.0 tileset (3drotterdam.nl) en geeft de fijnste tegels binnen het gebied.
import {fetchCached} from './fetch.mjs';
import {areaLonLatBox, AREA} from './geo.mjs';

const R2D = 180 / Math.PI;
function intersects(region, box) {
  const [w, s, e, n] = region.slice(0, 4).map(v => v * R2D);
  return !(e < box.west || w > box.east || n < box.south || s > box.north);
}

export async function crawlTileset(url, {pad = 30, area = AREA} = {}) {
  const box = areaLonLatBox(area, pad);
  const leaves = [];
  async function loadJson(u) {
    const buf = await fetchCached(u, {sub: 'tiles'});
    return buf ? JSON.parse(buf.toString('utf8')) : null;
  }
  async function walk(node, base) {
    const bv = node.boundingVolume?.region;
    if (bv && !intersects(bv, box)) return;
    const uri = node.content?.uri;
    if (uri && uri.endsWith('.json')) {
      const sub = new URL(uri, base).href;
      const ts = await loadJson(sub);
      if (ts) await walk(ts.root, sub);
      return;
    }
    const kids = node.children || [];
    if (uri && kids.length === 0) {
      const cbv = node.content.boundingVolume?.region || bv;
      if (!cbv || intersects(cbv, box)) leaves.push({url: new URL(uri, base).href, region: cbv, error: node.geometricError});
      return;
    }
    // REPLACE: alleen de fijnste niveaus gebruiken. Een tegel met kinderen wordt vervangen.
    await Promise.all(kids.map(k => walk(k, base)));
  }
  const root = await loadJson(url);
  await walk(root.root, url);
  // dubbele uri's (meerdere ouders) weghalen
  const seen = new Set();
  return leaves.filter(l => !seen.has(l.url) && seen.add(l.url));
}

if (process.argv[1].endsWith('tiles-crawl.mjs')) {
  const {CONFIG} = await import('./geo.mjs');
  const which = process.argv[2] || 'buildings';
  const leaves = await crawlTileset(CONFIG.tilesets[which]);
  const lv = {};
  for (const l of leaves) { const k = l.url.split('/').slice(-3)[0]; lv[k] = (lv[k] || 0) + 1; }
  console.log(which, leaves.length, lv);
}
