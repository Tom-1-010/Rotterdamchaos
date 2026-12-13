// Varend Rotterdam: veerdienst, waterbus en watertaxi's op de echte vaarroutes en opstapplaatsen
// uit OpenStreetMap (via Overture, public/world/osm.json). Modellen zijn procedureel en generiek
// (geen huisstijlen); routes, namen en steigers zijn echt.
import * as THREE from 'three';
import {waterLine} from './osm-data.js';

const boats = [];
let group = null, lib = null, nightF = 0;

function initLib() {
  if (lib) return lib;
  const hullDark = new THREE.MeshStandardMaterial({color: 0x1d2328, roughness: .45, metalness: .25});
  const yellow = new THREE.MeshStandardMaterial({color: 0xf2c418, roughness: .4, metalness: .1});
  const white = new THREE.MeshStandardMaterial({color: 0xeef0f0, roughness: .5, metalness: .05});
  const blue = new THREE.MeshStandardMaterial({color: 0x1f4f8f, roughness: .45});
  const glass = new THREE.MeshStandardMaterial({color: 0x1a2630, roughness: .08, metalness: .6, emissive: 0xffe2b0, emissiveIntensity: 0});
  lib = {hullDark, yellow, white, blue, glass};
  return lib;
}
// romp: geëxtrudeerd bovenaanzicht met spitse boeg (lengte langs +z = vooruit)
function hullGeo(len, w, h, bow = .3) {
  const s = new THREE.Shape();
  const hl = len / 2, hw = w / 2, b = len * bow;
  s.moveTo(-hw, -hl);
  s.lineTo(hw, -hl);
  s.lineTo(hw, hl - b);
  s.quadraticCurveTo(hw, hl, 0, hl);
  s.quadraticCurveTo(-hw, hl, -hw, hl - b);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {depth: h, bevelEnabled: true, bevelSize: .12, bevelThickness: .12, bevelSegments: 2, curveSegments: 10});
  g.rotateX(-Math.PI / 2); // shape-y → -z; extrusie langs +y
  g.rotateY(Math.PI);      // boeg weer naar +z
  return g;
}
let wakeTex = null;
function wakeTexture() {
  if (wakeTex) return wakeTex;
  // V-vormig schuimspoor: twee uitwaaierende boeggolven + schroefwater in het midden, vervagend naar achteren
  const W = 128, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  for (let y = 0; y < H; y++) {
    const t = y / H, spread = .08 + t * .42, fade = Math.pow(1 - t, 1.6);
    for (const side of [-1, 1]) {
      const x = W / 2 + side * spread * W;
      const gr = g.createRadialGradient(x, y, 0, x, y, 5 + t * 6);
      gr.addColorStop(0, `rgba(255,255,255,${.75 * fade})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(x - 12, y - 1, 24, 2);
    }
    const mid = g.createLinearGradient(W / 2 - 14, 0, W / 2 + 14, 0);
    mid.addColorStop(0, 'rgba(255,255,255,0)'); mid.addColorStop(.5, `rgba(255,255,255,${.5 * fade})`); mid.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = mid; g.fillRect(W / 2 - 14, y, 28, 1);
  }
  wakeTex = new THREE.CanvasTexture(c); wakeTex.colorSpace = THREE.SRGBColorSpace;
  return wakeTex;
}
function wake(len, w) {
  const g = new THREE.PlaneGeometry(w * 3.2, len * 2.2);
  g.rotateX(-Math.PI / 2);
  g.translate(0, .05, -len * 1.45);
  const mat = new THREE.MeshBasicMaterial({map: wakeTexture(), transparent: true, depthWrite: false, opacity: .9});
  const m = new THREE.Mesh(g, mat);
  m.renderOrder = 2;
  return m;
}
function makeWatertaxi() {
  const L = initLib(), g = new THREE.Group();
  const hull = new THREE.Mesh(hullGeo(8.6, 2.7, 1.0, .32), L.hullDark); hull.position.y = -.55; hull.castShadow = true; g.add(hull);
  const band = new THREE.Mesh(hullGeo(8.7, 2.76, .22, .32), L.yellow); band.position.y = .3; g.add(band);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.25, 3.4), L.yellow); cabin.position.set(0, 1.12, -.4); cabin.castShadow = true; g.add(cabin);
  const win = new THREE.Mesh(new THREE.BoxGeometry(2.14, .55, 3.0), L.glass); win.position.set(0, 1.3, -.4); g.add(win);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.2, .1, 3.6), L.hullDark); roof.position.set(0, 1.8, -.45); g.add(roof);
  const w = wake(8.6, 2.7); g.add(w);
  g.userData = {wake: w, len: 8.6};
  return g;
}
function makeFerry(len = 24) {
  const L = initLib(), g = new THREE.Group();
  const w = len * .3;
  const hull = new THREE.Mesh(hullGeo(len, w, 1.4, .22), L.white); hull.position.y = -.8; hull.castShadow = true; g.add(hull);
  const stripe = new THREE.Mesh(hullGeo(len * 1.004, w * 1.02, .25, .22), L.blue); stripe.position.y = .05; g.add(stripe);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(w * .82, 2.2, len * .62), L.white); deck.position.set(0, 1.55, -len * .04); deck.castShadow = true; g.add(deck);
  const win = new THREE.Mesh(new THREE.BoxGeometry(w * .84, .9, len * .58), L.glass); win.position.set(0, 1.75, -len * .04); g.add(win);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(w * .5, 1.1, 2.2), L.white); bridge.position.set(0, 3.2, len * .12); g.add(bridge);
  const bwin = new THREE.Mesh(new THREE.BoxGeometry(w * .52, .5, 2.0), L.glass); bwin.position.set(0, 3.3, len * .12); g.add(bwin);
  const wk = wake(len, w); g.add(wk);
  g.userData = {wake: wk, len};
  return g;
}

// pad (lijst [x, z]) → herbemonsterd op 2 m, eindjes over land eraf
function resamplePath(pts, isWater) {
  const out = [];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 2));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) out.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  }
  let a = 0, b = out.length - 1;
  while (a < b && !isWater(out[a][0], out[a][1])) a++;
  while (b > a && !isWater(out[b][0], out[b][1])) b--;
  return out.slice(a, b + 1);
}
function nearestWater(x, z, isWater, r = 40) {
  if (isWater(x, z)) return [x, z];
  for (let d = 3; d <= r; d += 3) for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (isWater(px, pz) && isWater(px + Math.cos(a) * 4, pz + Math.sin(a) * 4)) return [px + Math.cos(a) * 3, pz + Math.sin(a) * 3];
  }
  return null;
}

export function buildBoats(scene, RW, {taxis = 3} = {}) {
  if (!RW.osm) return null;
  const isWater = (x, z) => RW.water(x, z);
  group = new THREE.Group(); group.name = 'boten';
  scene.add(group);
  // vaste diensten
  for (const f of RW.osm.ferries || []) {
    const path = resamplePath(f.pts, isWater);
    if (path.length < 20) continue;
    const veer = /veerdienst/i.test(f.name);
    const m = makeFerry(veer ? 20 : 30);
    group.add(m);
    boats.push({kind: veer ? 'veer' : 'waterbus', name: f.name, mesh: m, path, s: veer ? 0 : path.length * .4, dir: 1, v: 0, vmax: veer ? 5.5 : 9, dwell: veer ? 8 : 0});
  }
  // watertaxi's tussen echte opstapplaatsen; alleen ritten die in een rechte lijn over water gaan
  const piers = (RW.osm.piers || []).map(([x, z, n]) => { const w = nearestWater(x, z, isWater); return w && {x: w[0], z: w[1], name: n}; }).filter(Boolean);
  const legs = [];
  for (let i = 0; i < piers.length; i++) for (let j = 0; j < piers.length; j++) {
    if (i === j) continue;
    const a = piers[i], b = piers[j];
    if (Math.hypot(a.x - b.x, a.z - b.z) > 80 && waterLine(a.x, a.z, b.x, b.z, isWater, 5)) legs.push([i, j]);
  }
  if (legs.length) for (let k = 0; k < taxis; k++) {
    const m = makeWatertaxi();
    group.add(m);
    const [i] = legs[(k * 7) % legs.length];
    const b = {kind: 'watertaxi', name: 'Watertaxi', mesh: m, piers, legs, at: i, to: -1, x: piers[i].x, z: piers[i].z, yaw: 0, v: 0, vmax: 13, dwell: 4 + k * 9};
    boats.push(b);
  }
  for (const b of boats) b.mesh.position.y = RW.waterLevel;
  RW.stats && (RW.stats.boats = boats.length);
  return {boats: boats.length, ferries: boats.filter(b => b.kind !== 'watertaxi').map(b => b.name), piers: piers.map(p => p.name), legs: legs.length};
}

const tmp = new THREE.Vector3();
let clock = 0;
export function updateBoats(dt, camPos) {
  clock += dt;
  const t = clock;
  for (const b of boats) {
    const m = b.mesh;
    if (b.kind === 'watertaxi') updateTaxi(b, dt);
    else {
      const n = b.path.length;
      if (b.dwell > 0) { b.dwell -= dt; b.v = 0; }
      else {
        const toEnd = b.dir > 0 ? (n - 1 - b.s) * 2 : b.s * 2;
        const vT = Math.min(b.vmax, Math.max(.8, Math.sqrt(2 * .35 * toEnd)));
        b.v += Math.sign(vT - b.v) * Math.min(Math.abs(vT - b.v), .5 * dt);
        b.s += b.dir * b.v * dt / 2;
        if (b.s <= 0 || b.s >= n - 1) { b.s = Math.max(0, Math.min(n - 1, b.s)); b.dir = -b.dir; b.dwell = b.kind === 'veer' ? 25 : 40; }
      }
      const i = Math.floor(b.s), f = b.s - i, p = b.path[i], q = b.path[Math.min(n - 1, i + 1)];
      const x = p[0] + (q[0] - p[0]) * f, z = p[1] + (q[1] - p[1]) * f;
      const ahead = b.path[Math.max(0, Math.min(n - 1, i + b.dir * 4))], behind = b.path[Math.max(0, Math.min(n - 1, i - b.dir * 2))];
      const hx = ahead[0] - behind[0], hz = ahead[1] - behind[1];
      b.x = x; b.z = z;
      if (Math.hypot(hx, hz) > .5) { const yaw = Math.atan2(hx, hz); b.yaw = b.yaw === undefined ? yaw : lerpAngle(b.yaw, yaw, Math.min(1, dt * 1.5)); }
      else if (b.yaw === undefined) b.yaw = 0;
    }
    m.position.x = b.x; m.position.z = b.z;
    m.rotation.set(Math.sin(t * 1.3 + b.x) * .015, b.yaw, Math.sin(t * 1.7 + b.z) * .02 + (b.turn || 0));
    const wk = m.userData.wake;
    wk.visible = b.v > 1.2;
    wk.material.opacity = Math.min(.9, b.v / 9);
    m.visible = !camPos || tmp.set(b.x - camPos.x, 0, b.z - camPos.z).lengthSq() < 900 * 900;
  }
}
function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
function updateTaxi(b, dt) {
  if (b.dwell > 0) { b.dwell -= dt; b.v = Math.max(0, b.v - 4 * dt); return; }
  if (b.to < 0) {
    const opts = b.legs.filter(([i]) => i === b.at);
    if (!opts.length) { b.dwell = 30; return; }
    b.to = opts[Math.floor(Math.random() * opts.length)][1];
  }
  const tgt = b.piers[b.to], dx = tgt.x - b.x, dz = tgt.z - b.z, d = Math.hypot(dx, dz);
  const want = Math.atan2(dx, dz);
  const prev = b.yaw;
  b.yaw = lerpAngle(b.yaw, want, Math.min(1, dt * 1.2));
  b.turn = THREE.MathUtils.clamp(-(b.yaw - prev) / Math.max(dt, 1e-3) * .08, -.12, .12); // overhellen in de bocht
  const vT = Math.min(b.vmax, Math.max(1, Math.sqrt(2 * 1.1 * Math.max(0, d - 4))));
  b.v += Math.sign(vT - b.v) * Math.min(Math.abs(vT - b.v), (vT > b.v ? 2.2 : 3.5) * dt);
  b.x += Math.sin(b.yaw) * b.v * dt;
  b.z += Math.cos(b.yaw) * b.v * dt;
  if (d < 5) { b.at = b.to; b.to = -1; b.dwell = 12 + Math.random() * 20; b.turn = 0; }
}
export function setBoatsNight(f) {
  nightF = f;
  if (lib) lib.glass.emissiveIntensity = f * 1.6;
}
export function boatInfo() {
  return boats.map(b => ({kind: b.kind, name: b.name, x: Math.round(b.x), z: Math.round(b.z), v: +b.v.toFixed(1), night: nightF > .5}));
}
