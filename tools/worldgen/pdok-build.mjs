// PDOK (BGT + NWB) -> straatmeubilair, bomen, tramsporen, straatnamen en wegengraaf.
//
//   node tools/worldgen/pdok-build.mjs
// Bronnen (CC0 / CC-BY 4.0 Kadaster, Rijkswaterstaat):
//   BGT  https://api.pdok.nl/lv/bgt/ogc/v1
//   NWB  https://api.pdok.nl/rws/nationaal-wegenbestand-wegen/ogc/v1
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {fetchCached} from './fetch.mjs';
import {AREA, OUT, areaLonLatBox, lonLatToLocal} from './geo.mjs';

const BOX = areaLonLatBox(AREA, 10);
const bbox = [BOX.west, BOX.south, BOX.east, BOX.north].map(v => v.toFixed(6)).join(',');

async function collect(base, coll, extra = '') {
  let url = `${base}/collections/${coll}/items?f=json&limit=1000&bbox=${bbox}${extra}`;
  const out = [];
  while (url) {
    const buf = await fetchCached(url, {sub: 'pdok'});
    const d = JSON.parse(buf.toString('utf8'));
    out.push(...d.features);
    url = d.links?.find(l => l.rel === 'next')?.href || null;
  }
  return out;
}
const BGT = 'https://api.pdok.nl/lv/bgt/ogc/v1';
const NWB = 'https://api.pdok.nl/rws/nationaal-wegenbestand-wegen/ogc/v1';
const current = f => !f.properties.eind_registratie && (f.properties.status || 'bestaand') === 'bestaand';
const inArea = ([x, , z]) => x >= AREA.x[0] && x <= AREA.x[1] && z >= AREA.z[0] && z <= AREA.z[1];
const loc = ([lon, lat]) => lonLatToLocal(lon, lat, 0);
const r1 = v => Math.round(v * 10) / 10;

// hoogtekaart (zelfde als de game) om knopen op het juiste niveau te leggen
const TER = JSON.parse(fs.readFileSync(path.join(OUT, 'terrain.json'), 'utf8'));
const HGT = await sharp(path.join(OUT, 'heights.png')).raw().toBuffer();
const DECK = await sharp(path.join(OUT, 'deck.png')).raw().toBuffer();
function sample(x, z) {
  const i = Math.max(0, Math.min(TER.width - 1, Math.floor((x - TER.x0) / TER.cell)));
  const j = Math.max(0, Math.min(TER.height - 1, Math.floor((z - TER.z0) / TER.cell)));
  const k = (j * TER.width + i) * 4;
  const g = (HGT[k] * 256 + HGT[k + 1]) / 100 - 50;
  const d = DECK[k + 2] ? (DECK[k] * 256 + DECK[k + 1]) / 100 - 50 : null;
  return {g, d, water: HGT[k + 2] > 0};
}

// Douglas-Peucker
function dp(pts, eps) {
  if (pts.length < 3) return pts;
  const [ax, az] = pts[0], [bx, bz] = pts[pts.length - 1];
  const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1e-9;
  let best = -1, bi = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((pts[i][0] - ax) * dz - (pts[i][1] - az) * dx) / L;
    if (d > best) { best = d; bi = i; }
  }
  if (best < eps) return [pts[0], pts[pts.length - 1]];
  return [...dp(pts.slice(0, bi + 1), eps).slice(0, -1), ...dp(pts.slice(bi), eps)];
}

async function props() {
  const out = {};
  const push = (k, v) => (out[k] = out[k] || []).push(v);
  const types = {};
  const pts = async (coll, map) => {
    const fs_ = (await collect(BGT, coll)).filter(current);
    for (const f of fs_) {
      if (f.geometry?.type !== 'Point') continue;
      const p = loc(f.geometry.coordinates);
      if (!inArea(p)) continue;
      const t = f.properties.plus_type || f.properties.type || '?';
      types[coll + ':' + t] = (types[coll + ':' + t] || 0) + 1;
      const k = map(t, f.properties);
      if (k) push(k, [r1(p[0]), r1(p[2])]);
    }
  };
  await pts('vegetatieobject_punt', t => t === 'boom' ? 'tree' : null);
  await pts('paal', t => ({lichtmast: 'lamp', vlaggenmast: 'flag', 'verkeersregelinstallatiepaal': 'signal', 'telpaal': null}[t] ?? (t.includes('verkeer') ? 'signal' : null)));
  await pts('straatmeubilair', t => ({bolder: 'bollard', fietsenkluis: 'bikelocker', abri: 'shelter', bank: 'bench', fietsenrek: 'bikerack', reclamezuil: 'adcolumn', betaalautomaat: 'meter', lichtpunt: 'walllamp', afvalbak: 'bin', kunstobject: null, 'herdenkingsmonument': null}[t] ?? null));
  await pts('bak', t => ({afvalbak: 'bin', container: 'container'}[t] ?? null));
  await pts('bord', t => ({verkeersbord: 'sign', wegwijzer: 'guidepost', straatnaambord: 'streetsign', 'informatiebord': 'infosign', reclamebord: 'billboard'}[t] ?? null));
  await pts('kast', () => 'cabinet');
  await pts('installatie', t => (t.includes('verkeer') ? 'signal' : null));
  console.log('[pdok] typen', types);

  // tramsporen (lijnen)
  const rails = [];
  for (const f of (await collect(BGT, 'spoor')).filter(current)) {
    const fn = f.properties.functie;
    if (!['tram', 'sneltram'].includes(fn)) continue;
    if (f.properties.relatieve_hoogteligging < 0) continue; // metro in tunnel
    const lines = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [];
    for (const l of lines) {
      const pl = l.map(loc).filter(inArea);
      if (pl.length >= 2) rails.push(dp(pl.map(p => [p[0], p[2]]), 0.06).map(([x, z]) => [+x.toFixed(2), +z.toFixed(2)]));
    }
  }
  out.rails = rails;
  // straatnamen voor de kaart
  const labels = [];
  for (const f of (await collect(BGT, 'openbareruimtelabel')).filter(current)) {
    if (f.geometry?.type !== 'Point') continue;
    const p = loc(f.geometry.coordinates);
    if (!inArea(p)) continue;
    labels.push([r1(p[0]), r1(p[2]), f.properties.openbareruimtenaam, +(f.properties.hoek || 0) / 10, f.properties.openbareruimtetype]);
  }
  out.labels = labels;
  for (const [k, v] of Object.entries(out)) console.log(`[pdok] ${k}: ${v.length}`);
  fs.writeFileSync(path.join(OUT, 'props.json'), JSON.stringify(out));
}

async function roads() {
  const fs_ = await collect(NWB, 'wegvakken');
  const nodes = new Map();       // key -> {x,z,y,out:Set,name}
  const keyOf = (x, z) => `${r1(x)},${r1(z)}`;
  const getNode = (p, onDeck) => {
    const k = keyOf(p[0], p[2]);
    let n = nodes.get(k);
    if (!n) {
      const s = sample(p[0], p[2]);
      n = {x: r1(p[0]), z: r1(p[2]), y: +(onDeck && s.d !== null ? s.d : s.g).toFixed(2), out: new Set(), lane: 1.6, names: new Set()};
      nodes.set(k, n);
    }
    return n;
  };
  const named = [];
  for (const f of fs_) {
    const P = f.properties;
    if (!['RB', 'BUS', 'PAR', 'VDF', 'OPR', 'AFR', 'HR', 'NRB', 'PST', 'RP'].includes(P.bst_code)) continue;
    const lines = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const name = P.stt_naam || '';
    const onDeck = +P.rel_hoogte > 0 || /brug/i.test(name);
    for (const l of lines) {
      let pl = l.map(loc);
      // opknippen tot stukken van max. 30 m zodat bochten gevolgd worden
      const pts = [];
      for (let i = 0; i < pl.length; i++) {
        if (i > 0) {
          const a = pl[i - 1], b = pl[i], d = Math.hypot(b[0] - a[0], b[2] - a[2]);
          const n = Math.floor(d / 30);
          for (let k = 1; k <= n; k++) { const t = k / (n + 1); pts.push([a[0] + (b[0] - a[0]) * t, 0, a[2] + (b[2] - a[2]) * t]); }
        }
        pts.push(pl[i]);
      }
      // korte tussenstukken (<6 m) samenvoegen
      const simp = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const a = simp[simp.length - 1], b = pts[i];
        if (Math.hypot(b[0] - a[0], b[2] - a[2]) < 6 && i < pts.length - 1) continue;
        simp.push(b);
      }
      if (simp.length < 2) continue;
      const inside = simp.map(inArea);
      for (let i = 0; i < simp.length - 1; i++) {
        if (!inside[i] || !inside[i + 1]) continue;
        const a = getNode(simp[i], onDeck), b = getNode(simp[i + 1], onDeck);
        if (a === b) continue;
        a.names.add(name); b.names.add(name);
        const oneway = P.rijrichtng === 'H' || P.rijrichtng === 'T';
        if (oneway) { a.lane = Math.min(a.lane, 1.0); b.lane = Math.min(b.lane, 1.0); }
        if (P.rijrichtng === 'T') b.out.add(a); else a.out.add(b);
        if (!oneway) b.out.add(a);
      }
    }
  }
  // grootste sterk samenhangende component (verkeer kan dan nooit vastlopen)
  const list = [...nodes.values()];
  list.forEach((n, i) => { n.i = i; });
  let idx = 0;
  const stack = [], on = new Uint8Array(list.length), low = new Int32Array(list.length), num = new Int32Array(list.length).fill(-1);
  const comps = [];
  // iteratieve Tarjan
  for (const s of list) {
    if (num[s.i] !== -1) continue;
    const work = [[s, [...s.out], 0]];
    num[s.i] = low[s.i] = idx++; stack.push(s); on[s.i] = 1;
    while (work.length) {
      const top = work[work.length - 1];
      const [v, outs] = top;
      if (top[2] < outs.length) {
        const w = outs[top[2]++];
        if (num[w.i] === -1) {
          num[w.i] = low[w.i] = idx++; stack.push(w); on[w.i] = 1;
          work.push([w, [...w.out], 0]);
        } else if (on[w.i]) low[v.i] = Math.min(low[v.i], num[w.i]);
      } else {
        work.pop();
        if (work.length) { const u = work[work.length - 1][0]; low[u.i] = Math.min(low[u.i], low[v.i]); }
        if (low[v.i] === num[v.i]) {
          const c = [];
          let w;
          do { w = stack.pop(); on[w.i] = 0; c.push(w); } while (w !== v);
          comps.push(c);
        }
      }
    }
  }
  comps.sort((a, b) => b.length - a.length);
  const keep = new Set(comps[0]);
  const kept = list.filter(n => keep.has(n));
  const id = new Map(kept.map((n, i) => [n, i]));
  const outNodes = kept.map(n => [n.x, n.z, n.y, n.lane, [...n.out].filter(o => keep.has(o)).map(o => id.get(o)), [...n.names].filter(Boolean)[0] || '']);
  console.log(`[pdok] wegen: ${nodes.size} knopen, grootste component ${kept.length} (${comps.length} componenten)`);
  fs.writeFileSync(path.join(OUT, 'roads.json'), JSON.stringify({format: '[x,z,y,laneOffset,[out],name]', nodes: outNodes}));
}

await props();
await roads();
