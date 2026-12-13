// Vlakke panelen met een expliciete rand- en UV-indeling (deuren, kleppen, ruiten).
// Puur three.js, geen DOM: gebruikt door vehicles.js en testbaar met de node-unit tests via
// buildPanelGeometry's data-only tegenhanger (triangleCount/area helpt bij het controleren op gaten).
import * as THREE from 'three';

/**
 * Omtrek van een paneel extruderen tot een gesloten vlak met een voor- en achterkant.
 * outline: [[t,y], ...] in eenheden, kloksgewijs (kan rechtsom zijn, dan draaien we om)
 * thickness: dikte van de kern langs +n
 * Een gesloten, waterdichte vorm: voorvlak (vlak met n), achtervlak (-n) en de randstrook.
 * UV's worden meegegeven per hoekpunt via uvFn(t, y, side) → [u, v] (side: 1 voorvlak, -1 achtervlak).
 */
export function panelGeometry(outline, thickness, uvFn) {
  let pts = outline.slice();
  const area = signedArea(pts);
  if (area > 0) pts = pts.slice().reverse();
  const n = pts.length;
  const pos = [], uv = [], nrm = [], idx = [];
  const add = (t, y, z, u, v, nx, ny, nz) => { pos.push(t, y, z); uv.push(u, v); nrm.push(nx, ny, nz); return pos.length / 3 - 1; };
  // voor- en achtervlak: driehoeken vanaf hoekpunt 0 (de omtrek is vlak en niet-convex-vrij)
  const front = pts.map(([t, y]) => add(t, y, thickness, ...(uvFn ? uvFn(t, y, 1) : [0, 0]), 0, 0, 1));
  const back = pts.map(([t, y]) => add(t, y, 0, ...(uvFn ? uvFn(t, y, -1) : [0, 0]), 0, 0, -1));
  for (let i = 1; i < n - 1; i++) { idx.push(front[0], front[i], front[i + 1]); idx.push(back[0], back[i + 1], back[i]); }
  // randstrook (vier zijden per segment): t/y-lijnen worden tot zwarte randjes in de texturen getekend
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = add(pts[i][0], pts[i][1], 0, 0, 0, 0, 0, 0), b = add(pts[i][0], pts[i][1], thickness, 0, 0, 0, 0, 0);
    const c = add(pts[j][0], pts[j][1], thickness, 0, 0, 0, 0, 0), d = add(pts[j][0], pts[j][1], 0, 0, 0, 0, 0, 0);
    idx.push(a, b, c, a, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // de vlakke normalen van voor-/achtervlak vastzetten (computeVertexNormals middelt ze met de rand)
  const N = g.attributes.normal;
  for (const i of front) N.setXYZ(i, 0, 0, 1);
  for (const i of back) N.setXYZ(i, 0, 0, -1);
  return g;
}
export function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; a += x1 * y2 - x2 * y1; }
  return a / 2;
}
