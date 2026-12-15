// Procedurele low-poly wapenmodellen (three.js). Loopt langs +Z (vooruit), oorsprong bij de greep.
import * as THREE from 'three';

const matCache = new Map();
function mat(color, metalness = .55, roughness = .42, extra = {}) {
  const key = `${color}|${metalness}|${roughness}|${extra.emissive || 0}`;
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra }));
  }
  return matCache.get(key);
}
const STEEL = () => mat(0x1d2026, .8, .32);
const STEEL_LIGHT = () => mat(0x3b4048, .7, .35);
const BLACK = () => mat(0x101114, .35, .65);
const WOOD = () => mat(0x5a3b22, .05, .75);
const BRASS = () => mat(0xb2893a, .8, .35);

function add(parent, geo, material, x, y, z, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r, len, r2 = r, seg = 10) => new THREE.CylinderGeometry(r2, r, len, seg);

export function makeWeaponModel(id) {
  const g = new THREE.Group();
  if (id === 'pistol') {
    // pistool: sled, loop, grip, trekkerbeugel
    add(g, box(.034, .046, .195), STEEL(), 0, .022, .075);
    add(g, cyl(.0105, .12, .0105, 10), STEEL_LIGHT(), 0, .026, .225, Math.PI / 2);
    add(g, box(.008, .016, .02), BLACK(), 0, .052, .155);               // korrel
    add(g, box(.014, .012, .03), BLACK(), 0, .048, .04);                 // vizier achter
    add(g, box(.032, .105, .048), BLACK(), 0, -.058, -.035, -.22);       // grip
    add(g, box(.036, .022, .058), WOOD(), 0, -.055, -.034, -.22);        // gripwangen
    add(g, box(.02, .012, .022), BLACK(), 0, -.032, .058);               // trekker
    add(g, box(.032, .008, .052), STEEL_LIGHT(), 0, -.05, .066);         // beugel
    add(g, box(.02, .024, .022), BLACK(), 0, .004, .182);                // mond
  } else if (id === 'shotgun') {
    // pomp-shotgun: lange loop + buis, houten pomp en kolf
    add(g, box(.05, .082, .27), STEEL(), 0, .01, .02);                   // kast
    add(g, cyl(.014, .68, .014, 10), STEEL_LIGHT(), 0, .03, .42, Math.PI / 2);
    add(g, cyl(.013, .55, .013, 10), STEEL_LIGHT(), 0, -.005, .37, Math.PI / 2);
    add(g, cyl(.017, .035, .017, 10), STEEL(), 0, .03, .76, Math.PI / 2); // mond
    add(g, box(.05, .048, .17), WOOD(), 0, -.008, .40);                  // pomp
    for (const z of [.35, .39, .43, .47]) add(g, box(.053, .052, .012), BLACK(), 0, -.008, z);
    add(g, box(.042, .07, .34), WOOD(), 0, -.03, -.25, .13);             // kolf
    add(g, box(.046, .105, .022), BLACK(), 0, -.075, -.43, .13);         // kolfplaat
    add(g, box(.018, .052, .025), WOOD(), 0, -.052, -.025, .22);         // handgreep
    add(g, box(.012, .014, .055), BLACK(), 0, -.022, .075);              // trekker
    add(g, box(.03, .01, .06), STEEL(), 0, -.045, .082);                 // beugel
    add(g, box(.01, .016, .02), BRASS(), 0, .046, .46);                  // korrel
  } else if (id === 'smg') {
    // uzi: compacte kast, korte loop, recht magazijn, klapkolf
    add(g, box(.05, .075, .27), STEEL(), 0, .025, .035);
    add(g, box(.042, .032, .13), STEEL_LIGHT(), 0, .045, .035);          // bovenkant
    add(g, cyl(.011, .17, .011, 10), STEEL_LIGHT(), 0, .03, .25, Math.PI / 2);
    add(g, cyl(.015, .03, .015, 10), BLACK(), 0, .03, .335, Math.PI / 2);
    add(g, box(.036, .17, .048), STEEL(), 0, -.10, .02, .06);            // magazijn
    add(g, box(.038, .10, .046), BLACK(), 0, -.065, -.085, .17);         // handgreep
    add(g, box(.012, .06, .02), BLACK(), 0, -.032, .10);                 // trekker
    add(g, box(.03, .008, .055), STEEL_LIGHT(), 0, -.052, .105);
    add(g, box(.014, .018, .008), BLACK(), 0, .062, .17);                // korrel
    add(g, box(.014, .014, .008), BLACK(), 0, .062, -.07);               // vizier
    add(g, box(.008, .12, .012), STEEL_LIGHT(), .022, -.01, -.21);       // klapkolf stijlen
    add(g, box(.008, .12, .012), STEEL_LIGHT(), -.022, -.01, -.21);
    add(g, box(.052, .012, .018), BLACK(), 0, -.07, -.21);
    add(g, box(.014, .016, .022), BRASS(), 0, .016, .175);               // patroonhuis
  } else {
    return null;
  }
  g.userData.weaponId = id;
  return g;
}
