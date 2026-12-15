// Lichtgewicht terrasmeubel (ronde tafel + vier bistrostoelen) voor instancing langs vele
// winkelpuien en op het Stadhuisplein. De originele Poly Haven-set had 5.377 driehoeken per
// tafel; bij honderden terrassen in beeld was dat miljoenen driehoeken. Deze versie is ca. 600
// driehoeken met dezelfde silhouetmaat (tafelhoogte 0,74 m) en een gedeeld vertexkleur-materiaal,
// zodat één InstancedMesh per cluster volstaat.
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const col = c => new THREE.Color(c);

function part(geo, color, x = 0, y = 0, z = 0, ry = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const c = col(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, s = 12) => new THREE.CylinderGeometry(rt, rb, h, s);

export function buildTerraceModel() {
  const P = [];
  // tafel: licht natuursteenblad, donkere rand, smalle poot en zware voet
  P.push(part(cyl(.39, .39, .035, 20), 0xcfc7b6, 0, .74, 0));
  P.push(part(cyl(.40, .40, .022, 20), 0x6a6258, 0, .712, 0));
  P.push(part(cyl(.045, .06, .66, 10), 0x333638, 0, .37, 0));
  P.push(part(cyl(.22, .27, .035, 16), 0x333638, 0, .018, 0));
  // vier bistrostoelen rond de tafel, naar het midden gericht
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + Math.PI / 4;
    const r = .68, cx = Math.sin(a) * r, cz = Math.cos(a) * r;
    // lokale stoel: zitvlak op +z, rug aan de buitenkant (-z)
    const cb = [];
    cb.push(part(box(.36, .03, .36), 0x8a5d3b, 0, .45, 0));             // zitvlak
    cb.push(part(box(.36, .30, .028), 0x8a5d3b, 0, .69, -.17));           // rugleuning
    cb.push(part(box(.025, .42, .025), 0x2f3a35, -.17, .63, -.175));      // rugstijl links
    cb.push(part(box(.025, .42, .025), 0x2f3a35, .17, .63, -.175));       // rugstijl rechts
    cb.push(part(box(.028, .45, .34), 0x2f3a35, -.17, .225, 0));          // zijframe links
    cb.push(part(box(.028, .45, .34), 0x2f3a35, .17, .225, 0));           // zijframe rechts
    cb.push(part(box(.34, .022, .022), 0x2f3a35, 0, .16, .16));           // dwarsbalk voor
    for (const g of cb) { g.rotateY(a + Math.PI); g.translate(cx, 0, cz); }
    P.push(...cb);
  }
  const geometry = mergeGeometries(P, false);
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox;
  geometry.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
  geometry.computeBoundingSphere();
  const material = new THREE.MeshStandardMaterial({vertexColors: true, roughness: .62, metalness: .12, envMapIntensity: .5});
  return {geometry, materials: material, height: bb.max.y - bb.min.y, own: true};
}

export const TERRACE_TRIANGLES = () => buildTerraceModel().geometry.attributes.position.count / 3;
