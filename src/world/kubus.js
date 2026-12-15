// Fase C — Kubuswoningen (Piet Blom, 1984) als replica i.p.v. het fotomodel (dat kan de overhangende, gekantelde
// kubussen niet weergeven). Posities uit 3D BAG LoD 2.2 (tools/worldgen/landmarks-build.mjs → landmarks/kubus.json):
// kubussen staan op een zeshoekig raster (hart-op-hart 8,66 m), lichaamsdiagonaal verticaal, top op 25,0 m NAP;
// twee superkubussen tot 31,1 m. Zijde volgt uit het raster: de projectie (regelmatige zeshoek) raakt de buren,
// dus omgeschreven straal = 8,66/2/cos30° = 5,0 m en zijde a = 5,0/√(2/3) ≈ 6,1 m.
// Boven 12 m wordt het fotomodel binnen de pandcontour weggesneden (RW.landmarkCuts); de voet (winkels, voetgangersbrug)
// blijft fotomodel.
import * as THREE from 'three';
import {canvasTex} from './building-kit.js';
import {prepareZones} from './emc-data.js';

export const KUBUS = {cubes: 0, supers: 0, group: null};
const CUT_Y = 12, PYLON_R = 1.55;
let mats = null;

export function cubeEdge(spacing) { return spacing / 2 / Math.cos(Math.PI / 6) / Math.sqrt(2 / 3); }

function faceTex(upper) {
  // upper: okergele panelen met een driehoekig dakraam; lower: lichtgrijze gevel met kantelramen
  const map = canvasTex(256, 256, (g, w) => {
    g.fillStyle = upper ? '#d9a514' : '#cfcbc1'; g.fillRect(0, 0, w, w);
    g.strokeStyle = upper ? 'rgba(90,60,0,.35)' : 'rgba(60,60,60,.25)'; g.lineWidth = 2;
    for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(i * w / 8, 0); g.lineTo(i * w / 8, w); g.stroke(); }
    g.fillStyle = '#26313a';
    if (upper) { g.beginPath(); g.moveTo(w * .62, w * .62); g.lineTo(w * .95, w * .62); g.lineTo(w * .95, w * .95); g.fill(); }
    else { g.fillRect(w * .18, w * .55, w * .24, w * .2); g.fillRect(w * .58, w * .55, w * .24, w * .2); g.fillRect(w * .58, w * .2, w * .24, w * .2); }
    g.strokeStyle = '#f1efe9'; g.lineWidth = 5; g.strokeRect(2, 2, w - 4, w - 4);
  });
  const emit = canvasTex(256, 256, (g, w) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, w); g.fillStyle = '#ffcf8a';
    if (upper) { g.beginPath(); g.moveTo(w * .62, w * .62); g.lineTo(w * .95, w * .62); g.lineTo(w * .95, w * .95); g.fill(); }
    else { g.fillRect(w * .18, w * .55, w * .24, w * .2); g.fillRect(w * .58, w * .55, w * .24, w * .2); g.fillRect(w * .58, w * .2, w * .24, w * .2); }
  });
  return new THREE.MeshStandardMaterial({map, emissive: 0xffffff, emissiveMap: emit, emissiveIntensity: 0, roughness: .7, envMapIntensity: .6});
}

// kubus met de lichaamsdiagonaal verticaal en de onderste hoek in de oorsprong; groep 0 = bovenvlakken, 1 = ondervlakken
export function tiltedCube(a, rowAngle) {
  const g = new THREE.BoxGeometry(a, a, a);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 1, 1).normalize(), new THREE.Vector3(0, 1, 0));
  g.applyQuaternion(q);
  // zeshoekhoeken (geprojecteerd) op rijhoek ± 30°, zodat de kubussen hun buren raken
  const v = new THREE.Vector3(a / 2, -a / 2, -a / 2).applyQuaternion(q);
  const az = Math.atan2(v.z, v.x);
  g.rotateY(az - (rowAngle + Math.PI / 6));
  g.translate(0, a * Math.sqrt(3) / 2, 0);
  // groepen per vlak (BoxGeometry: 6 vlakken × 6 indices) naar boven/onder
  const n = g.attributes.normal, idx = g.index, up = [], down = [];
  for (let f = 0; f < 6; f++) (n.getY(idx.getX(f * 6)) > 0 ? up : down).push(...Array.from({length: 6}, (_, k) => idx.getX(f * 6 + k)));
  g.setIndex([...up, ...down]); g.clearGroups(); g.addGroup(0, up.length, 0); g.addGroup(up.length, down.length, 1);
  return g;
}

export async function registerKubus(RW, scene, url) {
  let d;
  try { d = await (await fetch(url)).json(); } catch (e) { console.warn('kubuswoningen niet geladen', e); return; }
  RW.landmarkCuts = RW.landmarkCuts || [];
  RW.landmarkCuts.push({zones: prepareZones([{ring: d.ring}], 1), y0: CUT_Y});
  if (!mats) mats = [faceTex(true), faceTex(false), new THREE.MeshStandardMaterial({color: 0x9a968e, roughness: .85})];
  const a = cubeEdge(d.spacing), diag = a * Math.sqrt(3);
  const group = new THREE.Group(); group.name = 'Kubuswoningen';
  const geo = tiltedCube(a, d.rowAngle);
  const im = new THREE.InstancedMesh(geo, [mats[0], mats[1]], d.cubes.length);
  const pylon = new THREE.CylinderGeometry(PYLON_R, PYLON_R, 1, 6); pylon.rotateY(d.rowAngle); pylon.translate(0, .5, 0);
  const pyl = new THREE.InstancedMesh(pylon, mats[2], d.cubes.length + d.supers.length);
  const M = new THREE.Matrix4(), base = CUT_Y - 1.5;
  d.cubes.forEach(([x, z, top], i) => {
    const y0 = top - diag;
    im.setMatrixAt(i, M.makeTranslation(x, y0, z));
    pyl.setMatrixAt(i, M.makeScale(1, y0 - base + .3, 1).setPosition(x, base, z));
  });
  im.castShadow = im.receiveShadow = true; im.computeBoundingSphere();
  group.add(im);
  d.supers.forEach(([x, z, top], i) => {
    const A = (top - (d.cubes[0]?.[2] ?? 25) + diag) / Math.sqrt(3), y0 = top - A * Math.sqrt(3);
    const m = new THREE.Mesh(tiltedCube(A, d.rowAngle), [mats[0], mats[1]]);
    m.position.set(x, y0, z); m.castShadow = m.receiveShadow = true;
    group.add(m);
    pyl.setMatrixAt(d.cubes.length + i, M.makeScale(1.4, y0 - base + .3, 1.4).setPosition(x, base, z));
  });
  pyl.castShadow = pyl.receiveShadow = true; pyl.computeBoundingSphere();
  group.add(pyl);
  scene.add(group);
  Object.assign(KUBUS, {cubes: d.cubes.length, supers: d.supers.length, group, edge: +a.toFixed(2)});
}
export function setKubusNight(f) { if (mats) for (const m of mats.slice(0, 2)) m.emissiveIntensity = f * 1.4; }
