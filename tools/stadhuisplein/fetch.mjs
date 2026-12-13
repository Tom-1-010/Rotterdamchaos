#!/usr/bin/env node
/* Stadhuisplein — brondata: 3D BAG-panden (api.3dbag.nl, CC BY 4.0) in RD-bbox → data/geo/stadhuisplein/3dbag.json,
   plus PDOK-luchtfoto (CC0, alleen referentie). De API levert per verzoek een eigen `transform`; die bewaren we per feature.
   Gebruik: NODE_USE_ENV_PROXY=1 node tools/stadhuisplein/fetch.mjs */
import fs from 'node:fs';
const dir = 'data/geo/stadhuisplein'; fs.mkdirSync(dir, {recursive: true});
const [x0, y0, x1, y1] = [92288, 437401, 92545, 437584], n = 4, feats = new Map();
for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
  const b = [x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * j / n, x0 + (x1 - x0) * (i + 1) / n, y0 + (y1 - y0) * (j + 1) / n].map(Math.round);
  const r = await fetch(`https://api.3dbag.nl/collections/pand/items?bbox=${b.join(',')}&limit=100`, {headers: {Accept: 'application/json'}});
  if (!r.ok) throw new Error('3dbag ' + r.status);
  const d = await r.json();
  for (const f of d.features) { f.transform = d.metadata.transform; feats.set(f.id, f); }
}
fs.writeFileSync(dir + '/3dbag.json', JSON.stringify({source: '3D BAG api.3dbag.nl (CC BY 4.0, 3DGI et al.)', bbox_rd: [x0, y0, x1, y1], features: [...feats.values()]}));
console.log('3D BAG-panden:', feats.size);
const r = await fetch(`https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0?service=WMS&version=1.3.0&request=GetMap&layers=Actueel_orthoHR&styles=&crs=EPSG:28992&bbox=${x0},${y0},${x1},${y1}&width=1542&height=1098&format=image/jpeg`);
if (r.ok) fs.writeFileSync(dir + '/luchtfoto.jpg', Buffer.from(await r.arrayBuffer()));
