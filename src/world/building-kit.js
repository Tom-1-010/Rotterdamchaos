// Bouwhulpen voor nagebouwde panden (three.js): samengevoegde meshes per materiaal, instancing,
// canvastexturen en het renderen van een gecompileerd BuildingPlan (building-plan.js).
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function hash(i) { let x = (i + 1) * 2654435761 >>> 0; x ^= x >>> 13; x = Math.imul(x, 1274126177) >>> 0; return (x >>> 0) / 4294967296; }

// Verzamelt geometrie per materiaal en voegt die bij build() samen tot één mesh per materiaal.
export class Parts {
  constructor() { this.m = new Map(); }
  add(mat, geo, x, y, z, yaw = 0, rx = 0, rz = 0) {
    geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, yaw, rz, 'YXZ')), new THREE.Vector3(1, 1, 1)));
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    if (!this.m.has(mat)) this.m.set(mat, []);
    this.m.get(mat).push(geo.index ? geo.toNonIndexed() : geo);
  }
  box(mat, x, y, z, sx, sy, sz, yaw = 0, uvm = 0) {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    if (uvm) { // UV in meters (planken/vloer lopen door)
      const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
        const X = p.getX(i) + x, Y = p.getY(i) + y, Z = p.getZ(i) + z;
        if (ay > .5) uv.setXY(i, X / uvm, Z / uvm); else if (ax > .5) uv.setXY(i, Z / uvm, Y / uvm); else uv.setXY(i, X / uvm, Y / uvm);
      }
    }
    this.add(mat, g, x, y, z, yaw);
  }
  cyl(mat, x, y, z, r0, r1, h, seg = 10, yaw = 0, rx = 0, rz = 0) { this.add(mat, new THREE.CylinderGeometry(r0, r1, h, seg), x, y, z, yaw, rx, rz); }
  // wandstuk langs a→b (lokale meters), van y0 tot y1, dikte t; UV doorlopend langs de wand
  wall(mat, a, b, y0, y1, t = .2, uvm = 2, off = 0) {
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < .01 || y1 - y0 < .01) return;
    const ux = dx / len, uz = dz / len, nx = -uz, nz = ux;
    const cx = (a[0] + b[0]) / 2 + nx * off, cz = (a[1] + b[1]) / 2 + nz * off, cy = (y0 + y1) / 2;
    const g = new THREE.BoxGeometry(len, y1 - y0, t);
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, s0 = cx * ux + cz * uz;
    for (let i = 0; i < p.count; i++) {
      const X = p.getX(i), Y = p.getY(i) + cy, Z = p.getZ(i);
      if (Math.abs(n.getY(i)) > .5) uv.setXY(i, (X + s0) / uvm, Z / uvm);
      else if (Math.abs(n.getX(i)) > .5) uv.setXY(i, Z / uvm, Y / uvm);
      else uv.setXY(i, (X + s0) / uvm, Y / uvm);
    }
    this.add(mat, g, cx, cy, cz, Math.atan2(-dz, dx));
  }
  // horizontaal vlak (polygoon met gaten); up = bovenkant zichtbaar, anders onderkant
  flat(mat, poly, y, holes = [], up = true, uvm = 2) {
    const shape = new THREE.Shape(poly.map(p => new THREE.Vector2(p[0], up ? -p[1] : p[1])));
    for (const h of holes) shape.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], up ? -p[1] : p[1]))));
    const g = new THREE.ShapeGeometry(shape);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / uvm, uv.getY(i) / uvm);
    g.rotateX(up ? -Math.PI / 2 : Math.PI / 2);
    this.add(mat, g, 0, y, 0);
  }
  build(group, {shadow = true, receive = true, name = ''} = {}) {
    for (const [mat, geos] of this.m) {
      const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
      mesh.castShadow = shadow && !mat.transparent; mesh.receiveShadow = receive; mesh.matrixAutoUpdate = false;
      if (name) mesh.name = name;
      group.add(mesh);
    }
    this.m.clear();
  }
}
export function instances(group, model, items, height = null) {
  if (!model || !items.length) return null;
  const k0 = height ? height / model.height : 1;
  const m = new THREE.InstancedMesh(model.geometry, model.materials, items.length);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3(), E = new THREE.Euler();
  items.forEach((it, i) => { const k = k0 * (it[4] || 1); m.setMatrixAt(i, M.compose(V.set(it[0], it[1], it[2]), Q.setFromEuler(E.set(it[5] || 0, it[3], 0, 'YXZ')), S.set(k, k, k))); });
  m.castShadow = true; m.receiveShadow = true; m.computeBoundingSphere(); m.matrixAutoUpdate = false;
  group.add(m);
  return m;
}
export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Prototype-meubel uit gekleurde dozen → één geometrie met vertexkleuren (voor InstancedMesh)
export function protoGeometry(boxes) {
  const geos = [], col = new THREE.Color();
  for (const [x, y, z, sx, sy, sz, c, kind] of boxes) {
    const g = kind === 'cyl' ? new THREE.CylinderGeometry(sx / 2, sx / 2, sy, 10) : new THREE.BoxGeometry(sx, sy, sz);
    g.translate(x, y, z);
    const n = g.attributes.position.count, cols = new Float32Array(n * 3);
    col.set(c); for (let i = 0; i < n; i++) cols.set([col.r, col.g, col.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    if (g.attributes.uv) g.deleteAttribute('uv');
    geos.push(g.index ? g.toNonIndexed() : g);
  }
  return mergeGeometries(geos);
}
const protoMat = new THREE.MeshStandardMaterial({vertexColors: true, roughness: .65, metalness: .05, envMapIntensity: .6});
export function instanceProto(group, geo, items, {shadow = false, mat = protoMat} = {}) {
  if (!items.length) return null;
  const m = new THREE.InstancedMesh(geo, mat, items.length);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  items.forEach((it, i) => m.setMatrixAt(i, M.compose(V.set(it.x, it.y, it.z), Q.setFromAxisAngle(Y, it.yaw || 0), S.setScalar(it.s || 1))));
  m.castShadow = shadow; m.receiveShadow = true; m.computeBoundingSphere(); m.matrixAutoUpdate = false;
  group.add(m);
  return m;
}

// Tegeltextuur (kleine vierkante tegels met voegen), bijv. de mintgroene gevel van Struijs
export function tileTexture(color, grout, {px = 512, n = 8, jitter = .06, seed = 1} = {}) {
  return canvasTex(px, px, (g, w) => {
    g.fillStyle = grout; g.fillRect(0, 0, w, w);
    const s = w / n, c = new THREE.Color(color);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const h = hash(seed * 1000 + j * n + i) - .5, cc = c.clone().offsetHSL(0, 0, h * jitter);
      g.fillStyle = '#' + cc.getHexString(); g.fillRect(i * s + s * .05, j * s + s * .05, s * .9, s * .9);
      g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(i * s + s * .08, j * s + s * .08, s * .84, s * .12);
    }
  });
}
// Generieke ruis/stuc
export function noiseTexture(color, {px = 256, amp = .06, seed = 3, lines = 0} = {}) {
  return canvasTex(px, px, (g, w) => {
    const c = new THREE.Color(color);
    g.fillStyle = '#' + c.getHexString(); g.fillRect(0, 0, w, w);
    for (let i = 0; i < 2600; i++) {
      const h = hash(seed * 7919 + i), x = hash(i * 3 + seed) * w, y = hash(i * 5 + seed * 3) * w;
      g.fillStyle = h > .5 ? `rgba(255,255,255,${amp})` : `rgba(0,0,0,${amp})`; g.fillRect(x, y, 2 + h * 3, 2 + h * 3);
    }
    if (lines) { g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 2; for (let y = 0; y <= w; y += w / lines) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } }
  });
}
export function stdMat(opts) {
  const m = new THREE.MeshStandardMaterial({roughness: .8, metalness: 0, envMapIntensity: .6, ...opts});
  return m;
}

/* ---------------- plan renderen ---------------- */
// styles: naam → {mat, uvm, t?, win?: {spacing, w, h, sill, frame, glass, recess}, win0?, curtain?: {glass, frame, grid, spandrel}}
// Zorgt per wandstuk voor ramen, deurkozijnen, vloeren/plafonds, trappen.
export function renderPlan(group, visual, styles, opts = {}) {
  const P = new Parts(), Pin = new Parts(), G = new Parts();
  const S = name => styles[name] || styles.interior;
  const glassLights = [];
  for (const w of visual.walls) {
    if (w.hidden) continue;
    const st = S(w.style), t = w.t ?? st.t ?? .2;
    const target = w.part === 'facade' || w.part === 'parapet' ? P : Pin;
    const win = w.part === 'facade' && !w.lintel ? (w.k === 0 && st.win0) || st.win : null;
    const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    if (w.part === 'facade' && st.curtain && !w.lintel) { curtainWall(P, G, st, w, len); continue; }
    if (!win || len < win.w + .4) { target.wall(st.mat, w.a, w.b, w.y0, w.y1, t, st.uvm || 2); if (st.cap && w.part === 'parapet') P.wall(st.cap, w.a, w.b, w.y1, w.y1 + .06, t + .06, 1); continue; }
    // gevel met ramen: borstwering, lateistrook, penanten, glas
    const n = Math.max(1, Math.floor(len / win.spacing)), u = [(w.b[0] - w.a[0]) / len, (w.b[1] - w.a[1]) / len];
    const at = s => [w.a[0] + u[0] * s, w.a[1] + u[1] * s];
    const ys = w.y0 + win.sill, ye = Math.min(w.y1 - .25, ys + win.h);
    P.wall(st.mat, w.a, w.b, w.y0, ys, t, st.uvm);
    P.wall(st.mat, w.a, w.b, ye, w.y1, t, st.uvm);
    let s = 0;
    for (let i = 0; i < n; i++) {
      const c = (i + .5) * len / n, s0 = c - win.w / 2, s1 = c + win.w / 2;
      if (s0 > s + .01) P.wall(st.mat, at(s), at(s0), ys, ye, t, st.uvm);
      G.wall(win.glass, at(s0), at(s1), ys, ye, .03, 1, win.recess ?? 0);
      if (win.frame) {
        P.wall(win.frame, at(s0), at(s0 + .06), ys, ye, t * .6, 1, win.recess ?? 0);
        P.wall(win.frame, at(s1 - .06), at(s1), ys, ye, t * .6, 1, win.recess ?? 0);
        P.wall(win.frame, at(s0), at(s1), ys, ys + .07, t * .7, 1, win.recess ?? 0);
        P.wall(win.frame, at(s0), at(s1), ye - .07, ye, t * .6, 1, win.recess ?? 0);
        if (win.mullion) P.wall(win.frame, at(c - .03), at(c + .03), ys, ye, t * .5, 1, win.recess ?? 0);
        if (win.transom) P.wall(win.frame, at(s0), at(s1), ys + win.transom - .03, ys + win.transom + .03, t * .5, 1, win.recess ?? 0);
      }
      if (win.sillMat) P.wall(win.sillMat, at(s0 - .05), at(s1 + .05), ys - .06, ys, t + .12, 1);
      if (st.lit) glassLights.push({a: at(s0), b: at(s1), y0: ys, y1: ye, u, k: w.k});
      s = s1;
    }
    if (len > s + .01) P.wall(st.mat, at(s), w.b, ys, ye, t, st.uvm);
  }
  // vloeren, daken, plafonds
  for (const sl of visual.slabs) {
    const st = styles['slab_' + sl.kind] || styles.slab_floor;
    if (!st) continue;
    (['ground', 'floor', 'landing', 'garage'].includes(sl.kind) ? Pin : P).flat(st.mat, sl.poly, sl.y + .005, sl.holes || [], true, st.uvm || 2);
    if (sl.ceil && styles.ceiling) Pin.flat(styles.ceiling.mat, sl.poly, sl.y - (sl.thick || .3), sl.holes || [], false, styles.ceiling.uvm || 1.2);
    if (sl.kind === 'landing' && styles.ceiling) Pin.flat(styles.ceiling.mat, sl.poly, sl.y - .2, [], false, 1.2);
  }
  // trappen (treden) en hellingen
  for (const r of visual.stairs) {
    const dx = r.b[0] - r.a[0], dz = r.b[1] - r.a[1], len = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz);
    if (r.kind === 'stair') {
      const st = styles.stair || styles.interior, n = Math.max(2, Math.ceil(Math.abs(r.y1 - r.y0) / .18)), rise = (r.y1 - r.y0) / n;
      for (let i = 0; i < n; i++) {
        const t = (i + .5) / n, x = r.a[0] + dx * t, z = r.a[1] + dz * t, top = r.y0 + rise * (i + (rise > 0 ? 1 : 0));
        Pin.box(st.mat, x, top - .11, z, r.w, .22, len / n + .02, yaw);
      }
      // trapboom onder de treden
      const mx = (r.a[0] + r.b[0]) / 2, mz = (r.a[1] + r.b[1]) / 2, pitch = Math.atan2(r.y1 - r.y0, len);
      Pin.add(st.mat, new THREE.BoxGeometry(r.w, .18, Math.hypot(len, r.y1 - r.y0)), mx, (r.y0 + r.y1) / 2 - .25, mz, yaw, -pitch);
    } else {
      const st = styles.ramp || styles.slab_floor, mx = (r.a[0] + r.b[0]) / 2, mz = (r.a[1] + r.b[1]) / 2, pitch = Math.atan2(r.y1 - r.y0, len);
      const g = new THREE.BoxGeometry(r.w, .3, Math.hypot(len, r.y1 - r.y0) + .1);
      const uv = g.attributes.uv, p = g.attributes.position;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / (st.uvm || 3), p.getZ(i) / (st.uvm || 3));
      P.add(st.mat, g, mx, (r.y0 + r.y1) / 2 - .15, mz, yaw, -pitch);
    }
  }
  // losse dozen (kolommen, luifels, dakopbouwen)
  for (const b of visual.boxes) { const st = S(b.style); (b.inside ? Pin : P).box(st.mat, b.x, b.y, b.z, b.sx, b.sy, b.sz, b.yaw, st.uvm || 0); }
  P.build(group, {name: 'exterior'}); Pin.build(group, {shadow: false, name: 'interior'}); G.build(group, {shadow: false, name: 'glass'});
  return {glassLights};
}
function curtainWall(P, G, st, w, len) {
  const c = st.curtain, u = [(w.b[0] - w.a[0]) / len, (w.b[1] - w.a[1]) / len], at = s => [w.a[0] + u[0] * s, w.a[1] + u[1] * s];
  G.wall(c.glass, w.a, w.b, w.y0 + .05, w.y1 - (c.spandrel || .4), .03, 1);
  P.wall(c.spandrelMat || c.frame, w.a, w.b, w.y1 - (c.spandrel || .4), w.y1, (w.t || .3) * .8, 1);
  const n = Math.max(1, Math.round(len / (c.grid || 1.35)));
  for (let i = 0; i <= n; i++) { const s = i * len / n; P.wall(c.frame, at(Math.max(0, s - .04)), at(Math.min(len, s + .04)), w.y0, w.y1 - (c.spandrel || .4), .14, 1); }
  for (const h of c.transoms || [.05, 1.0]) P.wall(c.frame, w.a, w.b, w.y0 + h - .04, w.y0 + h + .04, .12, 1);
}

// Interieur en meubels alleen tonen als de camera in de buurt is (scheelt honderdduizenden driehoeken op afstand).
// Geeft een functie (camPos) => void terug die de zichtbaarheid bijwerkt.
export function nearDetail(group, dist = 160) {
  const near = [], cells = [];
  group.traverse(o => { if (o.userData.cell) cells.push(o); else if (o.isInstancedMesh || /(^|-)(int|interior)$/.test(o.name)) near.push(o); });
  const c = new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
  let shown = null;
  return cam => {
    const on = Math.hypot(cam.x - c.x, cam.z - c.z) < dist;
    for (const o of cells) { const q = o.userData.cell; o.visible = on && Math.hypot(cam.x - q.x, cam.z - q.z) < 34 && cam.y > q.y - 2.5 && cam.y < q.y + 6; }
    if (on === shown) return;
    shown = on;
    for (const o of near) o.visible = on;
  };
}

// Meubels per verdieping en cel van `cell` m als aparte InstancedMeshes: nearDetail toont alleen wat bij de camera staat.
export function cellInstances(group, model, items, height, {cell = 24, mat = null} = {}) {
  if (!model || !items.length) return 0;
  const by = new Map();
  for (const it of items) {
    const k = Math.floor(it[0] / cell) + ',' + Math.round(it[1] * 2) + ',' + Math.floor(it[2] / cell);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(it);
  }
  const g = new THREE.Group(), mdl = mat ? {...model, materials: mat} : model;
  for (const list of by.values()) {
    const im = instances(g, mdl, list, height);
    im.castShadow = false;
    let x = 0, z = 0; for (const it of list) { x += it[0]; z += it[2]; }
    im.userData.cell = {x: x / list.length, y: list[0][1], z: z / list.length};
  }
  for (const o of [...g.children]) group.add(o);
  return by.size;
}
