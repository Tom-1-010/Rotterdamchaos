// Stadhuisplein — bestrating naar Mapillary (2016–2025): donkergrijze betontegels 30×30 met lichte banden van wisselende
// lengte langs de lengteas van het plein, en donkere boomspiegels (kinderkopjes/rooster) rond de bomen op het plein.
// Een vlak per 2 m-rastercel bovenop de BGT-grond, alleen waar de BGT 'tegels/plein' zegt en buiten de panden.
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// pleinvlak tussen de gevels (lokale meters; Lijnbaan → Coolsingel-stoep)
// (panden zelf vallen af via de voetafdrukken en de BGT-oppervlakteklasse)
export const VLOER_POLY = [[-661, -1452], [-513, -1452], [-513, -1538], [-661, -1538]];
const AXIS = Math.atan2(-1.9, 5.2); // lengteas plein (zelfde richting als de terrasgevel)

function hash(i) { let x = (i + 1) * 2654435761 >>> 0; x ^= x >>> 13; x = Math.imul(x, 1274126177) >>> 0; return (x >>> 0) / 4294967296; }
const inPoly = (x, z, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };

function pavingTexture() {
  const S = 9.6, ppm = 100, N = S * ppm; // tegel van 9,6 m = 32 tegels van 30 cm
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  const t = .3 * ppm;
  for (let j = 0; j < 32; j++) {
    // banden: per rij soms een strook lichte tegels van 3–14 tegels lang
    const band = hash(j * 7 + 1) < .5, b0 = Math.floor(hash(j * 13) * 32), bl = 3 + Math.floor(hash(j * 5 + 2) * 12);
    for (let i = 0; i < 32; i++) {
      const light = band && ((i - b0 + 32) % 32) < bl;
      const v = light ? 126 + hash(i * 31 + j) * 12 : 90 + hash(i * 17 + j * 3) * 14;
      g.fillStyle = `rgb(${v},${v + 1},${v + 3})`; g.fillRect(i * t, j * t, t, t);
      // korrel
      for (let k = 0; k < 10; k++) { g.fillStyle = `rgba(${hash(k + i) > .5 ? 255 : 0},${hash(k + i) > .5 ? 255 : 0},${hash(k + i) > .5 ? 255 : 0},.06)`; g.fillRect(i * t + hash(k * 3 + i + j) * t, j * t + hash(k * 7 + i * j) * t, 2, 2); }
    }
  }
  g.strokeStyle = 'rgba(30,30,30,.55)'; g.lineWidth = 2;
  for (let k = 0; k <= 32; k++) { g.beginPath(); g.moveTo(k * t, 0); g.lineTo(k * t, N); g.stroke(); g.beginPath(); g.moveTo(0, k * t); g.lineTo(N, k * t); g.stroke(); }
  const tx = new THREE.CanvasTexture(c); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
  return {tx, S};
}

export const vloerInfo = {cells: 0, grates: 0};
/** Bouwt de pleinvloer; `zones` = voetafdrukken (ring) van de panden om over te slaan, `trees` = [[x,z],…]. */
export function buildVloer(group, RW, rings = [], trees = []) {
  const {tx, S} = pavingTexture();
  const mat = new THREE.MeshStandardMaterial({map: tx, roughness: .82, envMapIntensity: .4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2});
  const ca = Math.cos(AXIS), sa = Math.sin(AXIS);
  const pos = [], uv = [], cell = 2;
  const okSurf = new Set([1, 2, 6]); // klinker, tegels, plein (SURF in realworld.js)
  for (let x = -662; x < -512; x += cell) for (let z = -1538; z < -1456; z += cell) {
    const cx = x + cell / 2, cz = z + cell / 2;
    if (!inPoly(cx, cz, VLOER_POLY) || rings.some(r => inPoly(cx, cz, r))) continue;
    const sc = RW.surf ? RW.surf(cx, cz) : 2;
    // groen in de boomspiegels (BGT) wordt ook tegel + rooster; elders alleen verharding
    if (!okSurf.has(sc) && !((sc === 4 || sc === 5) && trees.some(([tx, tz]) => Math.abs(tx - cx) < 2.6 && Math.abs(tz - cz) < 2.6))) continue;
    const q = [[x, z], [x + cell, z], [x + cell, z + cell], [x, z + cell]].map(([px, pz]) => [px, RW.groundAt(px, pz) + .015, pz]);
    for (const k of [0, 2, 1, 0, 3, 2]) {
      const [px, py, pz] = q[k]; pos.push(px, py, pz);
      uv.push((px * ca + pz * sa) / S, (-px * sa + pz * ca) / S); // banden langs de pleinas
    }
    vloerInfo.cells++;
  }
  if (pos.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m);
  }
  // boomspiegels: vierkant van donkere kinderkopjes (2,4 m) met stalen rand, gedraaid naar de pleinas
  const cobble = new THREE.MeshStandardMaterial({color: 0x3c3a37, roughness: .95});
  const edge = new THREE.MeshStandardMaterial({color: 0x2a2c2e, roughness: .5, metalness: .6});
  const parts = [], edges = [];
  for (const [x, z] of trees) {
    if (!inPoly(x, z, VLOER_POLY)) continue;
    const y = RW.groundAt(x, z) + .025;
    const g = new THREE.PlaneGeometry(2.4, 2.4, 6, 6); g.rotateX(-Math.PI / 2); g.rotateY(-AXIS);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, (hash(i + x * 10) - .5) * .03);
    g.translate(x, y, z); parts.push(g);
    const e = new THREE.EdgesGeometry(new THREE.BoxGeometry(2.45, .04, 2.45)); e.rotateY(-AXIS); e.translate(x, y, z); edges.push(e);
    vloerInfo.grates++;
  }
  if (parts.length) {
    parts.forEach(g => g.computeVertexNormals());
    const m = new THREE.Mesh(mergeGeometries(parts.map(g => g.toNonIndexed())), cobble); m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m);
    const l = new THREE.LineSegments(mergeGeometries(edges), edge); l.matrixAutoUpdate = false; group.add(l);
  }
  return vloerInfo;
}
