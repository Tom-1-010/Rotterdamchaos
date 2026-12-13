// Fietsers: Nederlandse stadsfiets (omafiets/opafiets) met een Rocketbox-persoon erop.
// De persoon speelt de zit-animatie; daarbovenop trappen de benen procedureel rond de
// trapas en reiken de armen naar het stuur (botrotaties om de zijwaartse as van de fiets).
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const WHEEL_R = .34, WB = 1.12; // wielstraal, wielbasis
let lib = null;
function tubeGeo(a, b, r) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  const g = new THREE.CylinderGeometry(r, r, L, 7, 1);
  g.applyMatrix4(new THREE.Matrix4().compose(a.clone().addScaledVector(d, .5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)));
  return g;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function initLib() {
  if (lib) return lib;
  // wiel: band + velg + spaken (één geometrie, roteert als geheel)
  const tyre = new THREE.TorusGeometry(WHEEL_R - .02, .022, 8, 32); tyre.rotateY(Math.PI / 2);
  const rim = new THREE.TorusGeometry(WHEEL_R - .05, .009, 4, 32); rim.rotateY(Math.PI / 2);
  const spokes = [];
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * Math.PI * 2, side = i % 2 ? .02 : -.02;
    spokes.push(tubeGeo(V(side, 0, 0), V(0, Math.cos(a) * (WHEEL_R - .05), Math.sin(a) * (WHEEL_R - .05)), .0022));
  }
  const hub = new THREE.CylinderGeometry(.025, .025, .09, 8); hub.rotateZ(Math.PI / 2);
  const wheelDark = mergeGeometries([tyre]);
  const wheelMetal = mergeGeometries([rim, ...spokes, hub]);
  // frame (lage instap) en vaste delen; z+ is voor
  const rear = V(0, WHEEL_R, -WB / 2), front = V(0, WHEEL_R, WB / 2), bb = V(0, .3, -.1);
  const seatTop = V(0, .86, -.28), headTop = V(0, .98, .4), headBot = V(0, .74, .46);
  const frame = mergeGeometries([
    tubeGeo(bb, seatTop, .02), tubeGeo(bb, headBot, .024), tubeGeo(V(0, .42, -.05), V(0, .82, .43), .02), // lage instap: twee buizen
    tubeGeo(headBot, headTop, .022),
    tubeGeo(V(.05, WHEEL_R, -WB / 2), bb.clone().setX(.04), .012), tubeGeo(V(-.05, WHEEL_R, -WB / 2), bb.clone().setX(-.04), .012), // liggende achtervork
    tubeGeo(V(.05, WHEEL_R, -WB / 2), V(.02, .8, -.27), .011), tubeGeo(V(-.05, WHEEL_R, -WB / 2), V(-.02, .8, -.27), .011), // staande achtervork
    tubeGeo(V(.045, WHEEL_R, WB / 2), V(.02, .76, .45), .013), tubeGeo(V(-.045, WHEEL_R, WB / 2), V(-.02, .76, .45), .013), // voorvork
    tubeGeo(V(0, .98, .4), V(0, 1.06, .33), .016), // stuurpen
    tubeGeo(V(-.28, 1.06, .24), V(.28, 1.06, .24), .013), tubeGeo(V(-.28, 1.06, .24), V(-.22, 1.07, .34), .013), tubeGeo(V(.28, 1.06, .24), V(.22, 1.07, .34), .013),
    tubeGeo(V(0, .86, -.28), V(0, .93, -.3), .013), // zadelpen
  ]);
  const black = mergeGeometries([
    (() => { const g = new THREE.BoxGeometry(.17, .06, .27); g.translate(0, .96, -.32); return g; })(), // zadel
    (() => { const g = new THREE.BoxGeometry(.06, .3, .5); g.translate(.07, .34, -.33); return g; })(),   // kettingkast
    (() => { const g = new THREE.CylinderGeometry(.018, .018, .12, 6); g.rotateZ(Math.PI / 2); g.translate(-.3, 1.06, .24); return g; })(), // handvatten
    (() => { const g = new THREE.CylinderGeometry(.018, .018, .12, 6); g.rotateZ(Math.PI / 2); g.translate(.3, 1.06, .24); return g; })(),
  ]);
  // spatborden (halve buizen) en bagagedrager
  const fender = (cz) => { const g = new THREE.TorusGeometry(WHEEL_R + .03, .03, 4, 20, Math.PI * .9); g.rotateY(Math.PI / 2); g.rotateX(cz < 0 ? Math.PI * .02 : Math.PI * .1); g.translate(0, WHEEL_R, cz); g.scale(.9, 1, 1); return g; };
  const rack = mergeGeometries([
    (() => { const g = new THREE.BoxGeometry(.16, .015, .42); g.translate(0, .8, -.52); return g; })(),
    tubeGeo(V(.07, .8, -.7), V(.05, WHEEL_R, -WB / 2), .007), tubeGeo(V(-.07, .8, -.7), V(-.05, WHEEL_R, -WB / 2), .007),
  ]);
  const lampGeo = new THREE.CylinderGeometry(.035, .03, .07, 10); lampGeo.rotateX(Math.PI / 2); lampGeo.translate(0, .82, .52);
  const crankGeo = mergeGeometries([
    (() => { const g = new THREE.BoxGeometry(.02, .02, .34); return g; })(),
    (() => { const g = new THREE.BoxGeometry(.1, .025, .06); g.translate(.06, 0, .17); return g; })(),
    (() => { const g = new THREE.BoxGeometry(.1, .025, .06); g.translate(-.06, 0, -.17); return g; })(),
  ]);
  lib = {
    wheelDark, wheelMetal, frame, black, fenders: mergeGeometries([fender(-WB / 2), fender(WB / 2)]), rack, lampGeo, crankGeo,
    dark: new THREE.MeshStandardMaterial({color: 0x111214, roughness: .85}),
    metal: new THREE.MeshStandardMaterial({color: 0xb9bcc0, roughness: .3, metalness: .9}),
    lamp: new THREE.MeshStandardMaterial({color: 0xeeeeee, emissive: 0xfff4d8, emissiveIntensity: 0, roughness: .3}),
    frameMats: new Map(),
  };
  return lib;
}
const FRAME_COLORS = [0x15171a, 0x15171a, 0x15171a, 0x24324a, 0x4a1c1c, 0x2d4635, 0xd8d4c8, 0x6f7276, 0x38506a, 0x8a6b4a];
export function makeBicycle(color) {
  const L = initLib();
  if (color === undefined) color = FRAME_COLORS[Math.floor(Math.random() * FRAME_COLORS.length)];
  let fm = L.frameMats.get(color);
  if (!fm) { fm = new THREE.MeshPhysicalMaterial({color, roughness: .35, metalness: .3, clearcoat: .7, clearcoatRoughness: .2}); L.frameMats.set(color, fm); }
  const g = new THREE.Group();
  const add = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; g.add(m); return m; };
  add(L.frame, fm); add(L.black, L.dark); add(L.fenders, fm); add(L.rack, L.dark); add(L.lampGeo, L.lamp, false);
  const wheels = [];
  for (const z of [-WB / 2, WB / 2]) {
    const w = new THREE.Group(); w.position.set(0, WHEEL_R, z);
    const a = new THREE.Mesh(L.wheelDark, L.dark), b = new THREE.Mesh(L.wheelMetal, L.metal);
    a.castShadow = true; w.add(a, b); g.add(w); wheels.push(w);
  }
  const crank = new THREE.Mesh(L.crankGeo, L.metal); crank.position.set(0, .3, -.1); g.add(crank);
  g.userData.bike = {wheels, crank};
  return g;
}
export function setBikeNight(f) { if (lib) lib.lamp.emissiveIntensity = f * 2.5; }

// botrotatie om een as in wereldruimte (zoals de mep in people.js)
const _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _qw = new THREE.Quaternion(), _ax = new THREE.Vector3();
function rotBone(ch, bone, axisLocal, ang) {
  if (!bone) return;
  _ax.copy(axisLocal).applyQuaternion(ch.group.getWorldQuaternion(_qw)).normalize();
  _q.setFromAxisAngle(_ax, ang);
  bone.parent.getWorldQuaternion(_qp);
  const local = _qp.clone().invert().multiply(_q).multiply(_qp);
  bone.quaternion.premultiply(local);
  bone.updateMatrixWorld(true);
}
const RIGHT = new THREE.Vector3(1, 0, 0), UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, 1);
// na mixer.update aanroepen: trappen (fase in radialen) en stuur vasthouden
export function poseCyclist(ch, phase, lean = 0) {
  const B = ch.bones;
  if (!B || !B.Bip01_L_Thigh) return;
  ch.model.updateMatrixWorld(true);
  // romp iets voorover, armen naar het stuur
  rotBone(ch, B.Bip01_Spine1 || B.Bip01_Spine, RIGHT, .22);
  for (const s of ['L', 'R']) {
    const sg = s === 'L' ? 1 : -1;
    rotBone(ch, B[`Bip01_${s}_UpperArm`], RIGHT, -.5);
    rotBone(ch, B[`Bip01_${s}_UpperArm`], FWD, sg * -.12);
    rotBone(ch, B[`Bip01_${s}_Forearm`], RIGHT, -.12);
  }
  // benen: dij en knie volgen een cirkel rond de trapas (tegenfase links/rechts)
  for (const s of ['L', 'R']) {
    const p = phase + (s === 'L' ? 0 : Math.PI);
    rotBone(ch, B[`Bip01_${s}_Thigh`], RIGHT, .18 + Math.sin(p) * .3);
    rotBone(ch, B[`Bip01_${s}_Calf`], RIGHT, -.2 - Math.cos(p) * .32);
  }
}
export const BIKE = {WHEEL_R, WB, SEAT_Y: .3, SEAT_Z: -.36};
