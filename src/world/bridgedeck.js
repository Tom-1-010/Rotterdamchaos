// Erasmusbrug: gedetailleerd brugdek over het 3D Rotterdam-brugmodel heen.
//
// De as en hoogte komen uit het brugdekraster (3D Rotterdam, 2 m); het dwarsprofiel volgt
// de werkelijke indeling (33,8 m): trambaan in het midden met twee sporen, per richting twee
// rijstroken, een verhoogde strook met vangrail bij de tuiverankering, rood fietspad, voetpad
// en een stalen leuning. Alles is één keer gebouwd (statisch, ~20k driehoeken, enkele draw calls).
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// halve dwarsdoorsnede vanaf de as (meters) — gespiegeld voor beide zijden
const PROFILE = [
  // [van, tot, materiaal, hoogte boven dek]
  [0, 3.25, 'tram', .035],
  [3.25, 3.55, 'curb', .13],
  [3.55, 10.0, 'road', .04],
  [10.0, 11.4, 'anchor', .2],
  [11.4, 14.0, 'bike', .06],
  [14.0, 16.55, 'walk', .16],
  [16.55, 16.9, 'edge', .28],
];

function fitAxis(RW) {
  // middens van het dek per dwarsdoorsnede → rechte lijn (kleinste kwadraten)
  const E = RW.erasmus;
  const pts = [];
  for (let t = -170; t <= 340; t += 4) {
    const cx = E.cx + E.ax * t, cz = E.cz + E.az * t;
    let lo = null, hi = null;
    for (let o = -36; o <= 36; o += 1) {
      const x = cx - E.az * o, z = cz + E.ax * o, d = RW.deckAt(x, z);
      if (d > RW.groundAt(x, z) + 1) { if (lo === null) lo = o; hi = o; }
    }
    if (lo !== null && hi - lo > 24 && hi - lo < 40) pts.push([t, (lo + hi) / 2]);
  }
  // o(t) = a + b t
  let st = 0, so = 0, stt = 0, sto = 0;
  for (const [t, o] of pts) { st += t; so += o; stt += t * t; sto += t * o; }
  const n = pts.length, b = (n * sto - st * so) / (n * stt - st * st), a = (so - b * st) / n;
  // punt en richting van de gecorrigeerde as
  const p0 = {x: E.cx - E.az * a, z: E.cz + E.ax * a};
  const ang = Math.atan(b), ca = Math.cos(ang), sa = Math.sin(ang);
  const ax = E.ax * ca - E.az * sa, az = E.az * ca + E.ax * sa;
  return {p0, ax, az, n};
}

export function buildErasmusDeck(scene, RW) {
  if (!RW.erasmus) return null;
  const A = fitAxis(RW);
  if (A.n < 20) return null;
  const rx = -A.az, rz = A.ax; // rechts van de as
  // stations langs de as waar het dek boven het maaiveld ligt
  const st = [];
  for (let t = -200; t <= 420; t += 2) {
    const x = A.p0.x + A.ax * t, z = A.p0.z + A.az * t;
    // mediane dekhoogte over de breedte (ruisbestendig)
    const hs = [];
    for (let o = -12; o <= 12; o += 3) { const d = RW.deckAt(x + rx * o, z + rz * o); if (d > RW.groundAt(x + rx * o, z + rz * o) + .6) hs.push(d); }
    if (hs.length < 6) { if (st.length) break; else continue; }
    hs.sort((a, b) => a - b);
    st.push({t, x, z, h: hs[hs.length >> 1]});
  }
  if (st.length < 20) return null;
  // hoogteprofiel gladstrijken (brugdek is een vloeiende boog)
  for (let pass = 0; pass < 4; pass++) for (let i = 1; i < st.length - 1; i++) st[i].h = (st[i - 1].h + st[i].h * 2 + st[i + 1].h) / 4;
  const T0 = st[0].t;
  const P = {}, push = (k, ...v) => (P[k] = P[k] || {pos: [], uv: []}).pos.push(...v);
  const pushUV = (k, ...v) => P[k].uv.push(...v);
  const at = (s, o, dy) => [s.x + rx * o, s.h + dy, s.z + rz * o];
  // horizontale stroken
  const strip = (key, o0, o1, dy) => {
    for (let i = 0; i < st.length - 1; i++) {
      const a = st[i], b = st[i + 1];
      const p1 = at(a, o0, dy), p2 = at(a, o1, dy), p3 = at(b, o1, dy), p4 = at(b, o0, dy);
      const flip = o1 < o0;
      const tri = flip ? [p1, p3, p2, p1, p4, p3] : [p1, p2, p3, p1, p3, p4];
      for (const p of tri) push(key, ...p);
      const uvs = [[o0, a.t], [o1, a.t], [o1, b.t], [o0, b.t]];
      const order = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
      for (const k of order) pushUV(key, uvs[k][0], uvs[k][1]);
    }
  };
  // verticale wand (stoeprand) op offset o tussen hoogtes y0 en y1, naar buiten wijzend in richting dir
  const wall = (key, o, y0, y1, dir) => {
    for (let i = 0; i < st.length - 1; i++) {
      const a = st[i], b = st[i + 1];
      const p1 = at(a, o, y0), p2 = at(b, o, y0), p3 = at(b, o, y1), p4 = at(a, o, y1);
      const tri = dir > 0 ? [p1, p2, p3, p1, p3, p4] : [p1, p3, p2, p1, p4, p3];
      for (const p of tri) push(key, ...p);
      const uvs = [[a.t, y0], [b.t, y0], [b.t, y1], [a.t, y1]];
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
    // buitenrand naar beneden (dekrand)
    wall('fascia', 16.9 * side, -.9, .28, side);
  }
  // markeringen: rijstrookscheiding (onderbroken 3 m / 9 m), kantstrepen, fietspadstreep
  const line = (o, w, dash, gap, dy) => {
    const L = st[st.length - 1].t - T0;
    for (let s0 = 1; s0 < L - 1; s0 += dash + gap) {
      const s1 = Math.min(L - 1, s0 + dash);
      const i0 = Math.floor(s0 / 2), i1 = Math.min(st.length - 1, Math.ceil(s1 / 2));
      for (let i = i0; i < i1; i++) {
        const a = st[i], b = st[i + 1];
        if (!b) break;
        const p1 = at(a, o - w / 2, dy), p2 = at(a, o + w / 2, dy), p3 = at(b, o + w / 2, dy), p4 = at(b, o - w / 2, dy);
        for (const p of [p1, p2, p3, p1, p3, p4]) push('mark', ...p);
        for (let k = 0; k < 6; k++) pushUV('mark', 0, 0);
      }
    }
  };
  for (const side of [1, -1]) {
    line(6.775 * side, .12, 3, 9, .05);   // deellijn
    line(3.7 * side, .15, 1e4, 0, .05);    // kantstreep links
    line(9.85 * side, .15, 1e4, 0, .05);   // kantstreep rechts
    line(13.95 * side, .1, 1e4, 0, .07);   // scheiding fiets/voet
  }
  // tramrails (normaalspoor 1435 mm), twee sporen op ±1,7 m
  for (const c of [-1.7, 1.7]) for (const g of [-.7175, .7175]) {
    const o = c + g;
    for (let i = 0; i < st.length - 1; i++) {
      const a = st[i], b = st[i + 1];
      for (const [key, w, dy, off] of [['rail', .065, .055, .02], ['groove', .03, .042, -.035]]) {
        const p1 = at(a, o + off - w / 2, dy), p2 = at(a, o + off + w / 2, dy), p3 = at(b, o + off + w / 2, dy), p4 = at(b, o + off - w / 2, dy);
        for (const p of [p1, p2, p3, p1, p3, p4]) push(key, ...p);
        for (let k = 0; k < 6; k++) pushUV(key, 0, 0);
      }
    }
  }
  const mats = deckMaterials(RW);
  const group = new THREE.Group();
  group.name = 'erasmus-deck';
  northAbutment(group, RW);
  for (const [k, d] of Object.entries(P)) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(d.pos, 3));
    const sz = mats[k].userData.tileSize || 2;
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(d.uv.map(v => v / sz), 2));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mats[k]);
    m.receiveShadow = true; m.castShadow = k === 'curbface' || k === 'edge';
    m.matrixAutoUpdate = false;
    group.add(m);
  }
  // leuningen, vangrails, lichtmasten (geïnstancieerd)
  group.add(...railings(st, at, mats));
  scene.add(group);
  RW.erasmusDeck = {axis: A, stations: st};
  return group;
}

function deckMaterials(RW) {
  const pbr = RW.pbr;
  const line = new THREE.MeshStandardMaterial({color: 0xeeeeea, roughness: .62, envMapIntensity: .4, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3});
  const m = {
    road: pbr('asphalt', {color: 0x5e5e5e, size: 6}),
    tram: pbr('asphalt_clean', {color: 0x707070, size: 5}),
    bike: pbr('asphalt_clean', {color: 0x9a4134, size: 5}),
    walk: pbr('tiles', {color: 0xb9b6b0, size: 2.4}),
    curb: pbr('concrete', {color: 0xc8c6c0, size: 1.5}),
    curbface: pbr('concrete', {color: 0xbab8b2, size: 1.5}),
    anchor: pbr('concrete', {color: 0xa8a6a0, size: 2}),
    edge: pbr('concrete', {color: 0xb4b2ac, size: 2}),
    fascia: new THREE.MeshStandardMaterial({color: 0xa9c3d3, roughness: .4, metalness: .35, envMapIntensity: .9}),
    mark: line,
    rail: new THREE.MeshStandardMaterial({color: 0xb7bbbf, roughness: .22, metalness: 1, envMapIntensity: 1.1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}),
    groove: new THREE.MeshStandardMaterial({color: 0x18191a, roughness: .9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}),
  };
  m.fascia.userData.tileSize = 1; m.mark.userData.tileSize = 1; m.rail.userData.tileSize = 1; m.groove.userData.tileSize = 1;
  return m;
}

function railings(st, at, mats) {
  const steel = new THREE.MeshStandardMaterial({color: 0xa9c3d3, roughness: .35, metalness: .6, envMapIntensity: 1});
  const galv = new THREE.MeshStandardMaterial({color: 0xb9bcbf, roughness: .32, metalness: .9, envMapIntensity: 1});
  const out = [];
  // leuningpaal + 3 regels per 2 m-segment (buitenrand), vangrail met palen (binnenrand fietspad)
  const post = new THREE.BoxGeometry(.07, 1.15, .07); post.translate(0, .575, 0);
  const vpost = new THREE.BoxGeometry(.1, .75, .12); vpost.translate(0, .375, 0);
  const posts = [], vposts = [];
  const tubes = {top: [], mid: [], low: [], guard: []};
  for (let i = 0; i < st.length; i++) {
    const a = st[i];
    for (const side of [1, -1]) {
      const p = at(a, 16.72 * side, .28);
      if (i % 1 === 0) posts.push(p);
      const q = at(a, 10.7 * side, .2);
      if (i % 2 === 0) vposts.push(q);
    }
  }
  const yaw = Math.atan2(st[1].x - st[0].x, st[1].z - st[0].z);
  const mk = (geo, mat, list) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), S = new THREE.Vector3(1, 1, 1), V = new THREE.Vector3();
    list.forEach((p, i) => m.setMatrixAt(i, M.compose(V.set(...p), Q, S)));
    m.castShadow = true; m.receiveShadow = true; m.computeBoundingSphere();
    return m;
  };
  out.push(mk(post, steel, posts), mk(vpost, galv, vposts));
  // doorlopende regels als buizen langs de stations
  const tube = (o, dy, r, mat, profile = 'round') => {
    const geos = [];
    for (let i = 0; i < st.length - 1; i++) {
      const a = at(st[i], o, dy), b = at(st[i + 1], o, dy);
      const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va), L = d.length();
      const g = profile === 'round' ? new THREE.CylinderGeometry(r, r, L, 8, 1, true) : new THREE.BoxGeometry(r * 2, .32, L);
      if (profile === 'round') g.applyMatrix4(new THREE.Matrix4().compose(va.clone().addScaledVector(d, .5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)));
      else { g.rotateY(Math.atan2(d.x, d.z)); g.translate(va.x + d.x / 2, va.y + d.y / 2, va.z + d.z / 2); }
      geos.push(g.index ? g.toNonIndexed() : g);
    }
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  };
  for (const side of [1, -1]) {
    out.push(tube(16.72 * side, 1.43, .035, steel), tube(16.72 * side, .95, .015, steel), tube(16.72 * side, .55, .015, steel));
    out.push(tube(10.75 * side, .78, .04, galv, 'box'));
  }
  // lichtmasten op de verankeringsstrook, om de 36 m, beide zijden verspringend
  const lampPole = mergeGeometries([new THREE.CylinderGeometry(.07, .11, 9, 10).translate(0, 4.5, 0).toNonIndexed(), new THREE.BoxGeometry(.9, .1, .3).translate(.4, 9, 0).toNonIndexed()]);
  const lampHead = new THREE.BoxGeometry(.6, .06, .22).translate(.6, 8.94, 0);
  const lamps = [], lampsL = [];
  for (let i = 4; i < st.length - 4; i += 18) for (const side of [1, -1]) {
    const p = at(st[i + (side > 0 ? 0 : 9)] || st[i], 10.15 * side, .2);
    (side > 0 ? lamps : lampsL).push(p);
  }
  const lampMat = new THREE.MeshStandardMaterial({color: 0xffffff, emissive: 0xffe2b0, emissiveIntensity: 0, roughness: .3});
  const place = (geo, mat, list, flip) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw + (flip ? Math.PI : 0), 0)), S = new THREE.Vector3(1, 1, 1), V = new THREE.Vector3();
    list.forEach((p, i) => m.setMatrixAt(i, M.compose(V.set(...p), Q, S)));
    m.castShadow = true; m.computeBoundingSphere(); return m;
  };
  out.push(place(lampPole, galv, lamps, false), place(lampPole, galv, lampsL, true), place(lampHead, lampMat, lamps, false), place(lampHead, lampMat, lampsL, true));
  out.lampMat = lampMat;
  bridgeLampMat = lampMat;
  return out;
}
let bridgeLampMat = null;
export function updateDeckNight(f) { if (bridgeLampMat) bridgeLampMat.emissiveIntensity = f * 3; }

// Noordelijk landhoofd. Hoekpunten uit 3D Rotterdam, bridges/6_7.glb.
// De atlas projecteert de wand bijna verticaal van boven en smeert sterk uit.
function northAbutment(group, RW) {
  const face = new THREE.Group();
  face.name = 'Erasmusbrug • noordwand';
  face.position.set(-140,4.17,-148.87);
  face.rotation.y = Math.atan2(-19.85,-13.94);
  group.add(face);
  const width = Math.hypot(13.94,19.85);
  const panels = [], metal = [];
  function panel(parts,x,y,z,w,h,d) {
    const geo = new THREE.BoxGeometry(w,h,d);
    geo.translate(x,y,z);
    const {position:p,uv} = geo.attributes;
    for(let i=0;i<p.count;i++) {
      uv.setXY(i,p.getX(i)/3,p.getY(i)/3);
      // De bovenkant van het vlak ligt 36 cm terug.
      p.setZ(i,p.getZ(i)-.043*p.getY(i));
    }
    geo.computeVertexNormals();
    parts.push(geo);
  }
  panel(metal,width/2,4.18,.026,width,8.36,.045);
  for(let i=0;i<10;i++)for(let j=0;j<4;j++){
    panel(panels,width*(i+.5)/10,2.08*(j+.5),.09,width/10-.037,2.04,.105);
  }
  panel(metal,width/2,8.31,.16,width,.14,.38);
  panel(metal,width/2,.22,.11,width,.43,.23);
  for(const x of [1.1,width-1.1]){
    panel(metal,x,4.1,.23,.14,8.2,.15);
    for(const y of [.6,3.8,7.6]) panel(metal,x,y,.23,.25,.07,.22);
  }
  const concrete = RW.pbr('concrete',{color:0xffffff,size:3,normal:.7});
  concrete.color.setRGB(1.65,1.8,2.1);
  for(const [parts,mat] of [
    [panels,concrete],
    [metal,new THREE.MeshStandardMaterial({color:0x46525b,roughness:.48,metalness:.48})]
  ]){
    const mesh = new THREE.Mesh(mergeGeometries(parts),mat);
    mesh.receiveShadow = true;
    face.add(mesh);
  }
}
