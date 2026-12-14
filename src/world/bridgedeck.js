// Erasmusbrug: gedetailleerd brugdek over het 3D Rotterdam-brugmodel heen.
//
// De as en het hoogteprofiel komen uit RW.erasmusAxis (realworld.js + erasmus-geom.js): het midden
// tussen de twee NWB-rijrichtingen, met het gladgestreken brugdekraster als NAP-hoogte. Het dek loopt
// van de noordelijke kademuur/basculevoeg tot het zuidelijke landhoofd; de gebogen aanbrug aan de
// noordkant blijft het fotomodel. Het dwarsprofiel (33,8 m) is opgemeten op de PDOK-luchtfoto: trambaan
// in het midden met twee sporen, per richting twee rijstroken, verhoogde strook met tuiverankeringen en
// mast/lantaarns (die ook de bovenleiding van de tram dragen), rood fietspad, voetpad en een stalen
// leuning met spijlen. Statisch, ~enkele tientallen draw calls (alles samengevoegd of geïnstancieerd).
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {PROFILE, HALF_WIDTH, LANE_LINES, TRACK_CENTERS, GAUGE} from './erasmus-geom.js';

const MAST_SPACING = 15;       // m, alleen als de BGT geen lichtmasten op de brug kent
const MAST_O = 10.25;          // dwarsafstand mast (verhoogde strook)
const BASCULE_JOINT = 251;     // s (m) van de voeg tussen basculeklep en tuibrug: over de volle breedte een naad in het dekraster

export function buildErasmusDeck(scene, RW) {
  const A = RW.erasmusAxis;
  if (!A) return null;
  const st = [];
  for (let i = A.iFrom; i <= A.iTo; i++) {
    const p = A.st[i];
    if (!isNaN(A.h[i])) st.push({s: p.s, x: p.x, z: p.z, rx: p.rx, rz: p.rz, dx: p.dx, dz: p.dz, h: A.h[i]});
  }
  if (st.length < 20) return null;
  const S0 = st[0].s, S1 = st[st.length - 1].s;
  const P = {}, push = (k, ...v) => (P[k] = P[k] || {pos: [], uv: []}).pos.push(...v);
  const pushUV = (k, ...v) => P[k].uv.push(...v);
  const at = (s, o, dy) => [s.x + s.rx * o, s.h + dy, s.z + s.rz * o];
  // horizontale strook tussen dwarsafstanden o0..o1
  const strip = (key, o0, o1, dy, i0 = 0, i1 = st.length - 1) => {
    for (let i = i0; i < i1; i++) {
      const a = st[i], b = st[i + 1];
      const p1 = at(a, o0, dy), p2 = at(a, o1, dy), p3 = at(b, o1, dy), p4 = at(b, o0, dy);
      const flip = o1 < o0;
      for (const p of (flip ? [p1, p3, p2, p1, p4, p3] : [p1, p2, p3, p1, p3, p4])) push(key, ...p);
      const uvs = [[o0, a.s], [o1, a.s], [o1, b.s], [o0, b.s]];
      for (const k of (flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3])) pushUV(key, uvs[k][0], uvs[k][1]);
    }
  };
  // verticale wand op dwarsafstand o, normaal naar dir (+1 = rechts)
  const wall = (key, o, y0, y1, dir) => {
    for (let i = 0; i < st.length - 1; i++) {
      const a = st[i], b = st[i + 1];
      const p1 = at(a, o, y0), p2 = at(b, o, y0), p3 = at(b, o, y1), p4 = at(a, o, y1);
      for (const p of (dir > 0 ? [p1, p2, p3, p1, p3, p4] : [p1, p3, p2, p1, p4, p3])) push(key, ...p);
      const uvs = [[a.s, y0], [b.s, y0], [b.s, y1], [a.s, y1]];
      for (const k of (dir > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2])) pushUV(key, uvs[k][0], uvs[k][1]);
    }
  };
  for (const side of [1, -1]) {
    let prevY = null;
    for (const [o0, o1, mat, dy] of PROFILE) {
      strip(mat, o0 * side, o1 * side, dy);
      if (prevY !== null && Math.abs(prevY - dy) > .005) wall('curbface', o0 * side, Math.min(prevY, dy), Math.max(prevY, dy), (dy > prevY ? -1 : 1) * side);
      prevY = dy;
    }
    // stalen randligger: buitenkant naar beneden, lichtblauw, met onderrand (kraag)
    wall('fascia', HALF_WIDTH * side, -1.25, .28, side);
    strip('fascia', HALF_WIDTH * side, (HALF_WIDTH - 1.4) * side, -1.25);
  }
  // kopse kanten aan begin en eind (alleen het stuk boven het maaiveld)
  for (const [i, dir] of [[0, -1], [st.length - 1, 1]]) {
    const s = st[i];
    const ground = RW.groundAt(s.x, s.z);
    if (s.h - ground < 1.5) continue;
    const y0 = -Math.min(2.2, s.h - ground), q = [at(s, -HALF_WIDTH, y0), at(s, HALF_WIDTH, y0), at(s, HALF_WIDTH, 0), at(s, -HALF_WIDTH, 0)];
    for (const p of (dir > 0 ? [q[0], q[1], q[2], q[0], q[2], q[3]] : [q[0], q[2], q[1], q[0], q[3], q[2]])) push('fascia', ...p);
    for (let k = 0; k < 6; k++) pushUV('fascia', 0, 0);
  }
  // markeringen (NL: onderbroken deellijn 3 m / 9 m, doorgetrokken kantstrepen)
  const index = s => Math.max(0, Math.min(st.length - 1, Math.round((s - S0) / 2)));
  const line = (o, w, dash, gap, dy, key = 'mark') => {
    for (let s0 = S0 + 1; s0 < S1 - 1; s0 += dash + gap) {
      const s1 = Math.min(S1 - 1, s0 + dash);
      for (let i = index(s0); i < index(s1); i++) {
        const a = st[i], b = st[i + 1];
        const p1 = at(a, o - w / 2, dy), p2 = at(a, o + w / 2, dy), p3 = at(b, o + w / 2, dy), p4 = at(b, o - w / 2, dy);
        for (const p of [p1, p2, p3, p1, p3, p4]) push(key, ...p);
        for (let k = 0; k < 6; k++) pushUV(key, 0, 0);
      }
    }
  };
  for (const side of [1, -1]) {
    for (const o of LANE_LINES) line(o * side, .12, 3, 9, .012);
    line(3.85 * side, .15, 1e4, 0, .012);   // kantstreep naast de trambaan
    line(9.4 * side, .15, 1e4, 0, .012);    // kantstreep rechts
    line(13.05 * side, .1, 1e4, 0, .072);   // scheiding fiets/voet
  }
  // tramrails (normaalspoor), groefrails in de trambaan
  for (const c of TRACK_CENTERS) for (const g of [-GAUGE / 2, GAUGE / 2]) {
    const o = c + g;
    for (let i = 0; i < st.length - 1; i++) {
      const a = st[i], b = st[i + 1];
      for (const [key, w, dy, off] of [['rail', .07, .045, .02], ['groove', .035, .04, -.035]]) {
        const p1 = at(a, o + off - w / 2, dy), p2 = at(a, o + off + w / 2, dy), p3 = at(b, o + off + w / 2, dy), p4 = at(b, o + off - w / 2, dy);
        for (const p of [p1, p2, p3, p1, p3, p4]) push(key, ...p);
        for (let k = 0; k < 6; k++) pushUV(key, 0, 0);
      }
    }
  }
  // dilatatie-/basculevoegen: stalen vingervoegen over de volle breedte
  const joints = [S0 + .8, BASCULE_JOINT, S1 - .8].filter(s => s > S0 && s < S1);
  for (const sj of joints) {
    const i = index(sj), a = st[i];
    for (const [o0, o1, , dy] of PROFILE) for (const side of [1, -1]) {
      const q = [-.35, .35].flatMap(d => [[o0 * side, d], [o1 * side, d]]).map(([o, d]) => { const p = at(a, o, dy + .012); return [p[0] + a.dx * d, p[1], p[2] + a.dz * d]; });
      for (const p of [q[0], q[2], q[1], q[1], q[2], q[3]]) push('joint', ...p);
      for (const p of [q[0], q[1], q[2], q[1], q[3], q[2]]) push('joint', ...p);
      for (let k = 0; k < 12; k++) pushUV('joint', 0, 0);
    }
  }
  const mats = deckMaterials(RW);
  const group = new THREE.Group();
  group.name = 'erasmus-deck';
  for (const [k, d] of Object.entries(P)) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(d.pos, 3));
    const sz = mats[k].userData.tileSize || 2;
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(d.uv.map(v => v / sz), 2));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mats[k]);
    m.receiveShadow = true; m.castShadow = k === 'curbface' || k === 'edge' || k === 'fascia';
    m.matrixAutoUpdate = false;
    group.add(m);
  }
  try { landStrip(A, RW, mats, group); } catch (e) { console.warn('Erasmusbrug-landhoofd', e); }
  const anchors = stayAnchors(A, S0, S1);
  group.add(...furniture(st, at, index, anchors, mats, RW));
  scene.add(group);
  RW.erasmusDeck = {stations: st, from: S0, to: S1, anchors, joints};
  RW.stats.erasmusDeck = {anchors: anchors.length, masts: RW.erasmusMasts || 0, joints: joints.length};
  return group;
}

// Zuidelijk landhoofd (dek-einde → Wilhelminaplein): hetzelfde dwarsprofiel op de grond (luchtfoto: trambaan,
// 2×2 rijstroken, rood fietspad, voetpad), hoogte uit de NWB-knopen (A.abut.yAt). De verfrommelde BGT-grond
// daaronder is weggesneden (realworld.js: RW.erasmusLand). Tramrails komen hier uit de BGT (streetprops).
const LAND = PROFILE.map(([o0, o1, k, dy]) => (k === 'anchor' ? [o0, o1, 'curb', .14] : k === 'edge' ? [o0, o1, 'walk', .16] : [o0, o1, k, dy]));
function landStrip(A, RW, mats, group) {
  if (!A.abut) return;
  const st = [];
  for (let i = A.last; i < A.st.length; i++) {
    const p = A.st[i];
    if (p.s > A.abut.sEnd) break;
    st.push({...p, h: A.abut.yAt(p.s)});
  }
  if (st.length < 3) return;
  const P = {}, push = (k, ...v) => (P[k] = P[k] || []).push(...v);
  const at = (a, o, dy) => [a.x + a.rx * o, a.h + dy, a.z + a.rz * o];
  const quad = (k, a, b, o0, o1, dy0, dy1 = dy0, vert = false) => {
    const q = vert ? [at(a, o0, dy0), at(b, o0, dy0), at(b, o0, dy1), at(a, o0, dy1)] : [at(a, o0, dy0), at(a, o1, dy0), at(b, o1, dy0), at(b, o0, dy0)];
    const up = vert ? o1 > 0 : o1 > o0;
    for (const p of (up ? [q[0], q[1], q[2], q[0], q[2], q[3]] : [q[0], q[2], q[1], q[0], q[3], q[2]])) push(k, ...p);
  };
  for (let i = 0; i < st.length - 1; i++) {
    const a = st[i], b = st[i + 1];
    for (const side of [1, -1]) {
      let prev = null;
      for (const [o0, o1, k, dy] of LAND) {
        quad(k, a, b, o0 * side, o1 * side, dy);
        if (prev !== null && Math.abs(prev - dy) > .005) quad('curbface', a, b, o0 * side, (dy > prev ? -1 : 1) * side, Math.min(prev, dy), Math.max(prev, dy), true);
        prev = dy;
      }
      // trottoirband naar het maaiveld aan de buitenkant
      quad('curbface', a, b, HALF_WIDTH * side, side, -.3, .16, true);
    }
  }
  // markeringen: deellijn 3/9, kantstrepen, scheiding fiets/voet (zelfde maten als op het dek)
  const S0 = st[0].s, S1 = st[st.length - 1].s, idx = sv => Math.max(0, Math.min(st.length - 1, Math.round((sv - S0) / 2)));
  const line = (o, w, dash, gap, dy) => {
    for (let s0 = S0 + .5; s0 < S1 - .5; s0 += dash + gap) for (let i = idx(s0); i < idx(Math.min(S1, s0 + dash)); i++) quad('mark', st[i], st[i + 1], o - w / 2, o + w / 2, dy);
  };
  for (const side of [1, -1]) {
    for (const o of LANE_LINES) line(o * side, .12, 3, 9, .012);
    line(3.85 * side, .15, 1e4, 0, .012);
    line(9.4 * side, .15, 1e4, 0, .012);
    line(13.05 * side, .1, 1e4, 0, .172);
  }
  for (const [k, pos] of Object.entries(P)) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    // wereld-UV (x,z) / tegelmaat; wanden langs de as
    const sz = mats[k].userData.tileSize || 2, uv = [];
    for (let v = 0; v < pos.length; v += 3) uv.push(pos[v] / sz, (pos[v + 2] + pos[v + 1]) / sz);
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mats[k]);
    m.receiveShadow = true; m.castShadow = k === 'curbface';
    m.matrixAutoUpdate = false;
    group.add(m);
  }
  RW.stats.erasmusLand = {from: +S0.toFixed(0), to: +S1.toFixed(0)};
}

// verankeringspunten van de tuien uit het fotomodel (geclusterd), anders regelmatig verdeeld
function stayAnchors(A, S0, S1) {
  const hits = A.anchorHits || [];
  const bins = new Map();
  for (let k = 0; k < hits.length; k += 3) {
    const s = hits[k], o = hits[k + 1];
    if (s < S0 + 4 || s > S1 - 4) continue;
    const key = `${o > 0 ? 1 : -1}:${Math.round(s)}`;
    const b = bins.get(key) || {n: 0, s: 0, o: 0, side: o > 0 ? 1 : -1};
    b.n++; b.s += s; b.o += o; bins.set(key, b);
  }
  const out = [];
  for (const side of [1, -1]) {
    const list = [...bins.values()].filter(b => b.side === side).map(b => ({s: b.s / b.n, o: b.o / b.n, n: b.n})).sort((a, b) => a.s - b.s);
    let cur = null;
    for (const b of list) {
      if (cur && b.s - cur.s1 < 3) { cur.n += b.n; cur.ws += b.s * b.n; cur.wo += b.o * b.n; cur.s1 = b.s; continue; }
      if (cur) out.push(cur);
      cur = {n: b.n, ws: b.s * b.n, wo: b.o * b.n, s1: b.s, side};
    }
    if (cur) out.push(cur);
  }
  const res = out.filter(c => c.n >= 2).map(c => ({s: c.ws / c.n, o: c.wo / c.n, side: c.side}));
  return res.filter(r => Math.abs(Math.abs(r.o) - MAST_O) < 2.2);
}

function deckMaterials(RW) {
  const pbr = RW.pbr;
  const line = new THREE.MeshStandardMaterial({color: 0xeeeeea, roughness: .62, envMapIntensity: .4, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3});
  const m = {
    road: pbr('asphalt', {color: 0x5a5a5a, size: 6}),
    tram: pbr('asphalt_clean', {color: 0x6b6762, size: 5}),
    bike: pbr('asphalt_clean', {color: 0x9a4134, size: 5}),
    walk: pbr('tiles', {color: 0x9e9c98, size: 2.4}),
    curb: pbr('concrete', {color: 0xc8c6c0, size: 1.5}),
    curbface: pbr('concrete', {color: 0xbab8b2, size: 1.5}),
    anchor: pbr('concrete', {color: 0xa8a6a0, size: 2}),
    edge: new THREE.MeshStandardMaterial({color: 0xa9c3d3, roughness: .4, metalness: .35, envMapIntensity: .9}),
    fascia: new THREE.MeshStandardMaterial({color: 0xa9c3d3, roughness: .4, metalness: .35, envMapIntensity: .9, side: THREE.DoubleSide}),
    mark: line,
    rail: new THREE.MeshStandardMaterial({color: 0xb7bbbf, roughness: .22, metalness: 1, envMapIntensity: 1.1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}),
    groove: new THREE.MeshStandardMaterial({color: 0x18191a, roughness: .9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}),
    joint: new THREE.MeshStandardMaterial({color: 0x3d3f42, roughness: .45, metalness: .85, envMapIntensity: .8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}),
  };
  for (const k of ['edge', 'fascia', 'mark', 'rail', 'groove', 'joint']) m[k].userData.tileSize = 1;
  return m;
}

// instanced: matrix per station (positie + koers langs de as)
function placeAll(geo, mat, list, shadow = true) {
  const m = new THREE.InstancedMesh(geo, mat, list.length);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(1, 1, 1), V = new THREE.Vector3();
  list.forEach((p, i) => { E.set(0, p.yaw, 0); Q.setFromEuler(E); m.setMatrixAt(i, M.compose(V.set(p.x, p.y, p.z), Q, S.set(1, p.sy || 1, 1))); });
  m.castShadow = shadow; m.receiveShadow = true; m.computeBoundingSphere(); m.matrixAutoUpdate = false;
  return m;
}
// buis/balk langs de stations op (o, dy)
function tube(st, at, o, dy, r, mat, box = false, i0 = 0, i1 = st.length - 1) {
  const geos = [];
  for (let i = i0; i < i1; i++) {
    const va = new THREE.Vector3(...at(st[i], o, dy)), vb = new THREE.Vector3(...at(st[i + 1], o, dy)), d = vb.clone().sub(va), L = d.length();
    let g;
    if (!box) {
      g = new THREE.CylinderGeometry(r, r, L, 6, 1, true);
      g.applyMatrix4(new THREE.Matrix4().compose(va.clone().addScaledVector(d, .5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), new THREE.Vector3(1, 1, 1)));
    } else {
      g = new THREE.BoxGeometry(r * 2, box, L);
      g.applyMatrix4(new THREE.Matrix4().compose(va.clone().addScaledVector(d, .5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.clone().normalize()), new THREE.Vector3(1, 1, 1)));
    }
    geos.push(g.index ? g.toNonIndexed() : g);
  }
  const m = new THREE.Mesh(mergeGeometries(geos), mat);
  m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false;
  return m;
}
// rechte draad tussen twee punten
function wireGeo(a, b, r) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va);
  const g = new THREE.CylinderGeometry(r, r, d.length(), 4, 1, true);
  g.applyMatrix4(new THREE.Matrix4().compose(va.clone().addScaledVector(d, .5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)));
  return g.toNonIndexed();
}

function furniture(st, at, index, anchors, mats, RW) {
  const steel = new THREE.MeshStandardMaterial({color: 0xa9c3d3, roughness: .35, metalness: .6, envMapIntensity: 1});
  const galv = new THREE.MeshStandardMaterial({color: 0xb9bcbf, roughness: .32, metalness: .9, envMapIntensity: 1});
  const dark = new THREE.MeshStandardMaterial({color: 0x2a2c2e, roughness: .5, metalness: .7});
  const out = [];
  const yawOf = s => Math.atan2(s.dx, s.dz);
  // --- buitenleuning: palen om de 2 m, spijlen om de 12 cm, drie regels
  const post = new THREE.BoxGeometry(.08, 1.2, .08).translate(0, .6, 0);
  const bar = new THREE.BoxGeometry(.018, .9, .018).translate(0, .52, 0);
  const posts = [], bars = [];
  for (let i = 0; i < st.length; i++) for (const side of [1, -1]) {
    const a = st[i], p = at(a, (HALF_WIDTH - .18) * side, .28);
    posts.push({x: p[0], y: p[1], z: p[2], yaw: yawOf(a)});
    if (i < st.length - 1) {
      const b = st[i + 1];
      for (let k = 1; k < 16; k++) {
        const t = k / 16, q = at({x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, h: a.h + (b.h - a.h) * t, rx: a.rx, rz: a.rz}, (HALF_WIDTH - .18) * side, .28);
        bars.push({x: q[0], y: q[1], z: q[2], yaw: yawOf(a)});
      }
    }
  }
  out.push(placeAll(post, steel, posts), placeAll(bar, steel, bars, false));
  for (const side of [1, -1]) {
    const o = (HALF_WIDTH - .18) * side;
    out.push(tube(st, at, o, 1.46, .045, steel), tube(st, at, o, 1.0, .02, steel), tube(st, at, o, .38, .02, steel));
  }
  // --- vangrail tussen verhoogde strook en fietspad
  const vpost = new THREE.BoxGeometry(.1, .75, .12).translate(0, .375, 0);
  const vposts = [];
  for (let i = 0; i < st.length; i += 2) for (const side of [1, -1]) { const p = at(st[i], 10.8 * side, .2); vposts.push({x: p[0], y: p[1], z: p[2], yaw: yawOf(st[i])}); }
  out.push(placeAll(vpost, galv, vposts));
  for (const side of [1, -1]) out.push(tube(st, at, 10.82 * side, .62, .03, galv, .32));
  // --- tuiverankeringen: lichtblauwe stalen kast met schuine kop
  if (anchors.length) {
    const box = mergeGeometries([new THREE.BoxGeometry(.9, .9, 2.2).translate(0, .45, 0).toNonIndexed(), new THREE.CylinderGeometry(.2, .26, .6, 10).rotateX(Math.PI / 2).translate(0, .95, .7).toNonIndexed()]);
    const list = anchors.map(a => { const s = st[index(a.s)]; const p = at(s, a.o, .2); return {x: p[0], y: p[1], z: p[2], yaw: yawOf(s)}; });
    out.push(placeAll(box, steel, list));
  }
  // --- masten op de echte BGT-posities (lichtmasten op de verhoogde strook), die ook de dwarsdraden
  //     van de tramleiding dragen; zonder BGT-data om de 15 m tegenover elkaar
  const mast = mergeGeometries([
    new THREE.CylinderGeometry(.09, .14, 9.6, 10).translate(0, 4.8, 0).toNonIndexed(),
    new THREE.CylinderGeometry(.18, .18, .5, 10).translate(0, .25, 0).toNonIndexed(),
    new THREE.BoxGeometry(.08, .08, 2.6).translate(0, 9.4, -1.2).toNonIndexed(), // lantaarnarm naar de rijbaan
  ]);
  const head = new THREE.BoxGeometry(.32, .08, .7).translate(0, 9.32, -2.35);
  const masts = [], heads = [], spans = [], contact = [];
  const S0 = st[0].s, S1 = st[st.length - 1].s;
  let mastPos = (RW.props?.lamp || []).map(([x, z]) => RW.erasmusAt(x, z, .5)).filter(e => e && Math.abs(e.o) > 7 && e.s > S0 + 1 && e.s < S1 - 1).map(e => ({s: e.s, side: e.o > 0 ? 1 : -1}));
  if (mastPos.length < 10) {
    mastPos = [];
    for (let s = S0 + 6; s < S1 - 4; s += MAST_SPACING) mastPos.push({s, side: 1}, {s, side: -1});
  }
  const top = (s, side) => { const a = st[index(s)]; const p = at(a, MAST_O * side, .2); return [p[0], a.h + 7.4, p[2]]; };
  for (const m of mastPos) {
    const a = st[index(m.s)], side = m.side;
    const p = at(a, MAST_O * side, .2);
    // arm wijst naar binnen (rijbaan): lokale −z draait naar de as
    const yaw = Math.atan2(-a.rx * side, -a.rz * side) + Math.PI;
    masts.push({x: p[0], y: p[1], z: p[2], yaw});
    heads.push({x: p[0], y: p[1], z: p[2], yaw});
    // dwarsdraad naar de mast aan de overkant (als die binnen 4 m staat), anders naar het midden
    if (side > 0) {
      const opp = mastPos.find(q => q.side < 0 && Math.abs(q.s - m.s) < 4);
      const A0 = top(m.s, 1), A1 = opp ? top(opp.s, -1) : null;
      if (A1) spans.push(wireGeo(A0, A1, .012));
      for (const c of TRACK_CENTERS) {
        const q = at(a, c, 5.9);
        if (A1) { const t = (MAST_O - c) / (2 * MAST_O); spans.push(wireGeo([A0[0] + (A1[0] - A0[0]) * t, A0[1] + (A1[1] - A0[1]) * t, A0[2] + (A1[2] - A0[2]) * t], q, .008)); }
      }
    }
  }
  RW.erasmusMasts = mastPos.length;
  out.push(placeAll(mast, galv, masts), placeAll(head, galv, heads));
  // rijdraden boven de twee sporen (5,9 m) — doorlopend
  for (const c of TRACK_CENTERS) for (let i = 0; i < st.length - 1; i++) contact.push(wireGeo(at(st[i], c, 5.9), at(st[i + 1], c, 5.9), .007));
  const wires = new THREE.Mesh(mergeGeometries([...spans, ...contact]), dark);
  wires.matrixAutoUpdate = false;
  out.push(wires);
  // lampkappen (emissief 's nachts)
  const lampMat = new THREE.MeshStandardMaterial({color: 0xffffff, emissive: 0xffe2b0, emissiveIntensity: 0, roughness: .3});
  const lens = new THREE.BoxGeometry(.26, .02, .6).translate(0, 9.27, -2.35);
  out.push(placeAll(lens, lampMat, heads, false));
  bridgeLampMat = lampMat;
  // --- slagbomen voor de basculeklep (BGT-posities), arm omhoog; rood-wit gestreept met rode knipperlichten
  const onDeck = list => (RW.props?.[list] || []).map(([x, z]) => RW.erasmusAt(x, z, .5)).filter(Boolean);
  const gates = onDeck('guidepost');
  if (gates.length) {
    const post = mergeGeometries([new THREE.BoxGeometry(.45, 1.15, .45).translate(0, .58, 0).toNonIndexed(), new THREE.BoxGeometry(.5, .5, .3).translate(0, 1.4, 0).toNonIndexed()]);
    const armGeo = [];
    for (let k = 0; k < 8; k++) armGeo.push(new THREE.BoxGeometry(.12, .8, .06).translate(0, 1.2 + k * .8 + .4, .25).toNonIndexed());
    const red = [], white = [];
    armGeo.forEach((g, k) => (k % 2 ? white : red).push(g));
    const light = new THREE.SphereGeometry(.09, 8, 6).translate(.12, 1.45, -.17);
    const light2 = new THREE.SphereGeometry(.09, 8, 6).translate(-.12, 1.45, -.17);
    const list = gates.map(e => { const a = st[index(e.s)], side = e.o > 0 ? 1 : -1, p = at(a, MAST_O * side, .2); return {x: p[0], y: p[1], z: p[2], yaw: Math.atan2(a.dx, a.dz) + (e.s < (S0 + S1) / 2 ? Math.PI : 0)}; });
    const redMat = new THREE.MeshStandardMaterial({color: 0xc8202a, roughness: .5}), whiteMat = new THREE.MeshStandardMaterial({color: 0xf2f2f0, roughness: .5});
    const sigMat = new THREE.MeshStandardMaterial({color: 0x400808, emissive: 0xff2010, emissiveIntensity: .15, roughness: .3});
    out.push(placeAll(post, new THREE.MeshStandardMaterial({color: 0xe8e8e4, roughness: .5, metalness: .2}), list), placeAll(mergeGeometries(red), redMat, list), placeAll(mergeGeometries(white), whiteMat, list), placeAll(mergeGeometries([light.toNonIndexed(), light2.toNonIndexed()]), sigMat, list, false));
  }
  // --- kasten (BGT) en grondspots langs de klep (BGT 'muurlamp') op dekhoogte
  const cabs = onDeck('cabinet').filter(e => Math.abs(e.o) > 3.4);   // niet tussen de tramsporen
  if (cabs.length) {
    const cab = new THREE.BoxGeometry(.9, 1.35, .45).translate(0, .67, 0);
    out.push(placeAll(cab, new THREE.MeshStandardMaterial({color: 0x8d9590, roughness: .6, metalness: .3}), cabs.map(e => { const a = st[index(e.s)], p = at(a, e.o, Math.abs(e.o) < 3.4 ? .03 : .2); return {x: p[0], y: p[1], z: p[2], yaw: Math.atan2(a.dx, a.dz)}; })));
  }
  const spots = onDeck('walllamp');
  if (spots.length) {
    const sp = new THREE.CylinderGeometry(.11, .13, .9, 10).translate(0, .45, 0);
    out.push(placeAll(sp, galv, spots.map(e => { const a = st[index(e.s)], p = at(a, e.o, .2); return {x: p[0], y: p[1], z: p[2], yaw: 0}; })));
  }
  return out;
}
let bridgeLampMat = null;
export function updateDeckNight(f) { if (bridgeLampMat) bridgeLampMat.emissiveIntensity = f * 3; }
