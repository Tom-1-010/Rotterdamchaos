// Overture Maps (OpenStreetMap-afgeleid) → public/world/osm.json
//
//   NODE_USE_ENV_PROXY=1 node tools/worldgen/overture.mjs   # eenmalig downloaden (cache)
//   node tools/worldgen/osm-build.mjs                        # compacte game-data bouwen
//
// Inhoud (lokale meters, x oost, z zuid):
//   tramStops  [x, z, naam, lijnen, perronletter]   echte RET-tramhaltes (OSM stop_position)
//   metro      [x, z, naam]                          metrostations
//   signals    [x, z]                                echte verkeerslichten (highway=traffic_signals)
//   crossings  [x, z]                                zebrapaden
//   nodeSpeed  km/h per knoop van roads.json (0 = onbekend), uit OSM maxspeed
//   ferries    [{name, pts:[[x,z]…]}]                veer- en waterbusroutes, geknipt op het speelgebied
//   piers      [x, z, naam]                          opstapplaatsen watertaxi/waterbus/veer
//   pois       [x, z, naam, soort]                   horeca, hotels, musea, winkels … (kaart + missies)
//   sroutes    [{ref, pts}]                          Rotterdamse stadsroutes (S100 …)
// Licentie: ODbL — © OpenStreetMap-bijdragers via Overture Maps Foundation; places: CDLA-Permissive-2.0.
import fs from 'node:fs';
import path from 'node:path';
import {fetchTheme, overtureBox, RELEASE} from './overture.mjs';
import {AREA, OUT, lonLatToLocal} from './geo.mjs';

const box = overtureBox();
const [segments, infra, places] = await Promise.all(['segment', 'infrastructure', 'place'].map(t => fetchTheme(t, box)));
const r1 = v => Math.round(v * 10) / 10;
const loc = ([lon, lat]) => { const p = lonLatToLocal(lon, lat, 0); return [r1(p[0]), r1(p[2])]; };
const inArea = ([x, z], pad = 0) => x >= AREA.x[0] - pad && x <= AREA.x[1] + pad && z >= AREA.z[0] - pad && z <= AREA.z[1] + pad;
const name = r => r.names?.primary || null;
const tags = r => r.source_tags || {};
function centroid(g) {
  if (g.type === 'Point') return g.coordinates;
  const ring = g.type === 'Polygon' ? g.coordinates[0] : g.type === 'LineString' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates[0][0] : null;
  if (!ring) return null;
  let x = 0, y = 0;
  for (const c of ring) { x += c[0]; y += c[1]; }
  return [x / ring.length, y / ring.length];
}

/* ---------- tramhaltes ---------- */
const isTram = r => { const t = tags(r); return t.tram === 'yes' || t.railway === 'tram_stop'; };
const tramStops = [];
for (const r of infra) {
  if (r.class !== 'stop_position' || !isTram(r) || !name(r)) continue;
  const p = loc(centroid(r.geometry));
  if (!inArea(p)) continue;
  const t = tags(r);
  tramStops.push([...p, name(r).replace(/^Rotterdam Centraal$/, 'Centraal Station'), (t.route_ref || '').replace(/\s/g, ''), t.local_ref || t.ref || '']);
}
tramStops.sort((a, b) => a[2].localeCompare(b[2]) || a[0] - b[0]);

/* ---------- metro ---------- */
const metroByName = new Map();
for (const r of infra) {
  if (r.class !== 'subway_station' || !name(r)) continue;
  const p = loc(centroid(r.geometry));
  if (!inArea(p) || metroByName.has(name(r))) continue;
  metroByName.set(name(r), [...p, name(r)]);
}
const metro = [...metroByName.values()].sort((a, b) => a[2].localeCompare(b[2]));

/* ---------- verkeerslichten / zebra's ---------- */
const pointsOf = cls => infra.filter(r => r.class === cls && r.geometry.type === 'Point').map(r => loc(r.geometry.coordinates)).filter(p => inArea(p))
  .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const signals = pointsOf('traffic_signals');
const crossings = infra.filter(r => r.class === 'crossing' && r.geometry.type === 'Point' && /zebra|marked|uncontrolled/.test(JSON.stringify(tags(r))))
  .map(r => loc(r.geometry.coordinates)).filter(p => inArea(p)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);

/* ---------- maximumsnelheden → NWB-knopen ---------- */
const DRIVE = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'service']);
const G = new Map(), C = 10, gk = (x, z) => Math.floor(x / C) + ',' + Math.floor(z / C);
for (const r of segments) {
  if (r.subtype !== 'road' || !DRIVE.has(r.class) || r.geometry.type !== 'LineString') continue;
  const sl = (r.speed_limits || []).find(s => s.max_speed && !s.when);
  if (!sl) continue;
  const kmh = sl.max_speed.unit === 'mph' ? Math.round(sl.max_speed.value * 1.609) : sl.max_speed.value;
  const pts = r.geometry.coordinates.map(loc);
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 4));
    for (let k = 0; k <= n; k++) {
      const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n, kk = gk(x, z);
      if (!G.has(kk)) G.set(kk, []);
      G.get(kk).push([x, z, kmh]);
    }
  }
}
const roads = JSON.parse(fs.readFileSync(path.join(OUT, 'roads.json'), 'utf8')).nodes;
const nodeSpeed = roads.map(([x, z]) => {
  let best = 0, bd = 12 * 12;
  const gx = Math.floor(x / C), gz = Math.floor(z / C);
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (const [px, pz, v] of G.get((gx + dx) + ',' + (gz + dz)) || []) {
    const d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < bd) { bd = d; best = v; }
  }
  return best;
});

/* ---------- veren, waterbus, watertaxi ---------- */
function clipLine(pts, pad = 80) {
  // houd het langste aaneengesloten stuk binnen het speelgebied (+marge)
  let cur = [], best = [];
  for (const p of pts) {
    if (inArea(p, pad)) cur.push(p);
    else { if (cur.length > best.length) best = cur; cur = []; }
  }
  if (cur.length > best.length) best = cur;
  return best;
}
const ferries = segments.filter(r => r.subtype === 'water' && r.geometry.type === 'LineString')
  .map(r => ({name: name(r) || 'Veerdienst', pts: clipLine(r.geometry.coordinates.map(loc))}))
  .filter(f => f.pts.length >= 2)
  .sort((a, b) => a.name.localeCompare(b.name));
const piers = [];
for (const r of [...infra, ...places]) {
  const n = name(r);
  if (!n || !/watertaxi|waterbus|veerdienst|watershuttle|spido/i.test(n)) continue;
  if (r.basic_category && !/geographic|taxi|transport|ferry/.test(r.basic_category) && !/watertaxi|waterbus/i.test(n)) continue;
  const c = centroid(r.geometry);
  if (!c) continue;
  const p = loc(c);
  if (inArea(p) && !piers.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 25)) piers.push([...p, n]);
}
for (const r of infra) {
  // OSM-perrons van de waterbus ('Rotterdam, Erasmusbrug', 'Rotterdam, Sint Jobshaven')
  const n = name(r);
  if (r.class === 'platform' && n && /^Rotterdam, /.test(n)) {
    const p = loc(centroid(r.geometry));
    if (inArea(p) && !piers.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 25)) piers.push([...p, 'Waterbus ' + n.replace('Rotterdam, ', '')]);
  }
}
piers.sort((a, b) => a[2].localeCompare(b[2]));

/* ---------- POI's ---------- */
const POI_KIND = {
  restaurant: 'eten', casual_eatery: 'eten', fast_food_restaurant: 'eten', pizza_restaurant: 'eten', bakery: 'eten',
  cafe: 'koffie', coffee_shop: 'koffie', bar: 'kroeg', pub: 'kroeg', cocktail_bar: 'kroeg', nightclub: 'club', music_venue: 'podium',
  hotel: 'hotel', museum: 'museum', art_gallery: 'galerie', historic_site: 'monument', landmark_and_historical_building: 'monument',
  theatre: 'theater', theater: 'theater', movie_theater: 'bioscoop', cinema: 'bioscoop', supermarket: 'super', grocery_store: 'super',
  pharmacy: 'apotheek', hospital: 'ziekenhuis', police_station: 'politie', fashion_and_apparel_store: 'winkel', shopping: 'winkel',
  shopping_mall: 'winkel', food_and_beverage_store: 'winkel', church: 'kerk', place_of_worship: 'kerk', park: 'park', sport_or_fitness_facility: 'sport',
};
const pois = [];
const seen = new Set();
for (const r of places) {
  const n = name(r);
  if (!n || r.operating_status && r.operating_status !== 'open') continue;
  if ((r.confidence ?? 0) < .7) continue;
  const cat = r.taxonomy?.primary, kind = POI_KIND[cat] || POI_KIND[r.basic_category];
  if (!kind) continue;
  const p = loc(r.geometry.coordinates);
  if (!inArea(p)) continue;
  const key = n.toLowerCase() + Math.round(p[0] / 30) + ',' + Math.round(p[1] / 30);
  if (seen.has(key)) continue;
  seen.add(key);
  pois.push([...p, n.slice(0, 40), kind]);
}
pois.sort((a, b) => a[2].localeCompare(b[2]) || a[0] - b[0]);

/* ---------- stadsroutes (S100 …) ---------- */
const sMap = new Map();
for (const r of segments) {
  for (const rt of r.routes || []) {
    if (rt.network !== 'NL:S:Rotterdam' || !rt.ref) continue;
    if (!sMap.has(rt.ref)) sMap.set(rt.ref, []);
    sMap.get(rt.ref).push(r.geometry.coordinates.map(loc));
  }
}
const sroutes = [...sMap].sort((a, b) => a[0].localeCompare(b[0], 'nl', {numeric: true}))
  .map(([ref, lines]) => ({ref, lines: lines.map(l => l.filter(p => inArea(p, 20))).filter(l => l.length >= 2)}));

const out = {
  source: `Overture Maps ${RELEASE} (OpenStreetMap-bijdragers, ODbL; places CDLA-Permissive-2.0)`,
  format: {tramStops: '[x,z,naam,lijnen,perron]', metro: '[x,z,naam]', signals: '[x,z]', crossings: '[x,z]', piers: '[x,z,naam]', pois: '[x,z,naam,soort]', nodeSpeed: 'km/h per roads.json-knoop (0 = onbekend)'},
  roadsCount: roads.length,
  tramStops, metro, signals, crossings, nodeSpeed, ferries, piers, pois, sroutes,
};
fs.writeFileSync(path.join(OUT, 'osm.json'), JSON.stringify(out));
const known = nodeSpeed.filter(v => v > 0).length;
console.log(JSON.stringify({tramStops: tramStops.length, metro: metro.length, signals: signals.length, crossings: crossings.length,
  nodeSpeed: `${known}/${roads.length}`, ferries: ferries.map(f => f.name + ':' + f.pts.length), piers: piers.map(p => p[2]), pois: pois.length,
  sroutes: sroutes.map(s => s.ref), kB: Math.round(fs.statSync(path.join(OUT, 'osm.json')).size / 1024)}, null, 1));
