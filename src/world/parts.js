// Gedeelde bouwhulpen voor handgemaakte plekken (Stadhuisplein, Maastoren): samengevoegde onderdelen per
// materiaal, geïnstancede modellen en canvastexturen. Deterministisch (hash i.p.v. Math.random).
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function hash(i) { let x = (i + 1) * 2654435761 >>> 0; x ^= x >>> 13; x = Math.imul(x, 1274126177) >>> 0; return (x >>> 0) / 4294967296; }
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
  build(group, {shadow = true} = {}) {
    for (const [mat, geos] of this.m) {
      const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
      mesh.castShadow = shadow && !mat.transparent; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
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
  return t;
}

