// Parkeergarage Meent: registratie (botsing/loopvlakken, parkeervakken) en bouw uit meent-plan.js.
import * as THREE from 'three';
import {MG, planMeent, W} from './meent-plan.js';
import {Parts, canvasTex, renderPlan, protoGeometry, instanceProto, stdMat, nearDetail} from './building-kit.js';

let compiled = null, group = null, lod = null;
export function meentLOD(cam) { if (lod) lod(cam); }
export const meentInfo = {built: false};
export {MG};

export function registerMeent(RW) {
  if (!RW.addStructure || compiled) return;
  const e = W(MG.entry.u, -31);
  const g0 = RW.groundAt(e[0], e[1]);
  const plan = planMeent(isNaN(g0) ? -0.3 : g0);
  compiled = plan.compile();
  MG.structure = RW.addStructure(compiled.structure);
  // parkeervakken in de garage: geparkeerde auto's via het bestaande vakkensysteem ([x, z, yaw, y])
  if (Array.isArray(RW.parking)) RW.parking = RW.parking.filter(p => RW.structures.at(p[0], p[1], 0) !== MG.structure);
  if (Array.isArray(RW.parking)) for (const s of MG.slots) RW.parking.push([s[0], s[1], s[2], s[3]]);
  meentInfo.slots = MG.slots.length;
}

let M = null;
function mats(RW) {
  if (M) return M;
  const concrete = RW.pbr('concrete', {color: 0xb3afa7, size: 3});
  const grille = new THREE.MeshStandardMaterial({color: 0x3c4146, metalness: .7, roughness: .5, transparent: true, alphaTest: .4, side: THREE.DoubleSide});
  grille.map = canvasTex(128, 128, (g, w) => { g.clearRect(0, 0, w, w); g.strokeStyle = '#ffffff'; g.lineWidth = 7; for (let i = -w; i < w * 2; i += 26) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + w, w); g.stroke(); g.beginPath(); g.moveTo(i + w, 0); g.lineTo(i, w); g.stroke(); } });
  grille.map.repeat.set(1, 1);
  const houseGlass = new THREE.MeshStandardMaterial({color: 0x30393f, roughness: .08, metalness: .5, transparent: true, opacity: .88, envMapIntensity: 1.3, emissive: 0xffc98a, emissiveIntensity: 0});
  const tube = new THREE.MeshStandardMaterial({color: 0xffffff, emissive: 0xf4fbff, emissiveIntensity: 1.4});
  M = {
    concrete, grille, houseGlass, tube,
    concreteIn: (() => { const m = RW.pbr('concrete', {color: 0xc9c5bd, size: 3}).clone(); m.emissive = new THREE.Color(0xeef4ff); m.emissiveIntensity = .12; m.userData.baseEmissive = .12; return m; })(),
    deck: (() => { const m = RW.pbr('asphalt_clean', {color: 0x7a7a78, size: 2.1}).clone(); m.emissive = new THREE.Color(0xeef4ff); m.emissiveIntensity = .05; m.userData.baseEmissive = .05; return m; })(),
    house: RW.pbr('brick', {color: 0x8a6a5c, size: 2.5}), podium: RW.pbr('tiles', {color: 0xaaa399, size: 1.8}), roof: RW.pbr('roof_flat', {color: 0x7d7a74, size: 4}),
    railYellow: stdMat({map: canvasTex(128, 32, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#1c1c1c' : '#f2c21b'; g.beginPath(); g.moveTo(i * 20, h); g.lineTo(i * 20 + 16, 0); g.lineTo(i * 20 + 36, 0); g.lineTo(i * 20 + 20, h); g.fill(); } }), roughness: .6}),
    frame: stdMat({color: 0xe8e4da, roughness: .5}), steel: stdMat({color: 0x55595e, roughness: .4, metalness: .8}),
    brickCap: RW.pbr('granite', {color: 0x9a948a, size: 1.5}), solar: stdMat({color: 0x1b2a44, roughness: .15, metalness: .6, envMapIntensity: 1.4}),
  };
  return M;
}
function styles(m) {
  return {
    garage0: {mat: m.concrete, uvm: 3, win: {spacing: 3.75, w: 2.9, h: 1.0, sill: 1.15, glass: m.grille}},
    garage1: {mat: m.concrete, uvm: 3, win: {spacing: 3.75, w: 2.9, h: 1.1, sill: 1.05, glass: m.grille}},
    podiumRail: {mat: m.house, uvm: 2.5, cap: m.brickCap},
    house: {mat: m.house, uvm: 2.5, win: {spacing: 2.6, w: 1.45, h: 1.55, sill: .85, frame: m.frame, glass: m.houseGlass}},
    garageRail: {mat: m.railYellow, uvm: 1},
    column: {mat: m.concreteIn, uvm: 0},
    interior: {mat: m.concreteIn, uvm: 3}, core: {mat: m.concreteIn, uvm: 3}, rail: {mat: m.steel, uvm: 1}, coreRoof: {mat: m.concrete, uvm: 3},
    stair: {mat: m.concreteIn}, ramp: {mat: m.deck, uvm: 2.1},
    slab_garage: {mat: m.deck, uvm: 2.1}, slab_podium: {mat: m.podium, uvm: 1.8}, slab_houseRoof: {mat: m.roof, uvm: 4}, slab_landing: {mat: m.concreteIn, uvm: 3},
    ceiling: {mat: m.concreteIn, uvm: 3},
  };
}
let PROTO = null;
function protos() {
  if (PROTO) return PROTO;
  PROTO = {
    bay: protoGeometry([[0, .012, -1.25, 5.0, .02, .1, '#f0f0f0'], [-2.45, .012, 0, .1, .02, 2.5, '#f0f0f0']]),
    arrow: protoGeometry([[0, .013, 0, 2.2, .02, .3, '#f0f0f0'], [1.05, .013, .25, .7, .02, .22, '#f0f0f0'], [1.05, .013, -.25, .7, .02, .22, '#f0f0f0']]),
    barrier: protoGeometry([[0, .5, 0, .35, 1.0, .35, '#d8d8d8'], [0, 1.05, 0, .38, .12, .38, '#c22'], [0, 1.0, 1.6, .09, .09, 3.0, '#e33'], [0, 1.0, 2.3, .1, .1, .4, '#fff'], [0, 1.0, .9, .1, .1, .4, '#fff']]),
    ticketPost: protoGeometry([[0, .65, 0, .45, 1.3, .4, '#1d4f91'], [0, 1.05, .21, .3, .2, .01, '#bfe3ff'], [0, .2, 0, .9, .4, .9, '#f2c21b']]),
    payStation: protoGeometry([[0, .85, 0, .7, 1.7, .45, '#1d4f91'], [0, 1.3, .23, .5, .35, .01, '#bfe3ff'], [0, .95, .23, .2, .06, .01, '#222'], [0, 1.85, 0, .74, .3, .49, '#f2c21b']]),
    patio: protoGeometry([[0, .3, 0, 2.4, .6, 2.4, '#8f897f'], [0, .61, 0, 2.2, .04, 2.2, '#4a3a2a'], [0, 1.4, 0, 1.6, 1.4, 1.6, '#4c8a40'], [2.4, .45, 0, 1.6, .06, .45, '#8a6a46'], [2.4, .22, 0, 1.4, .44, .35, '#777']]),
    frontDoor: protoGeometry([[0, 1.1, 0, 1.0, 2.2, .1, '#2f4b6b'], [0, 2.3, -.4, 1.6, .1, .9, '#444'], [.6, 1.6, .05, .25, .18, .04, '#ddd']]),
    planterTree: protoGeometry([[0, .3, 0, 2.6, .6, 2.6, '#8f897f'], [0, 1.6, 0, .2, 2.4, .2, '#5b4632', 'cyl'], [0, 3.3, 0, 2.4, 1.8, 2.4, '#4a8541'], [.3, 4.0, .2, 1.4, 1.1, 1.4, '#58924a']]),
    tube: protoGeometry([[0, 0, 0, .14, .06, 1.5, '#ffffff']]),
  };
  return PROTO;
}

export function buildMeent(scene, RW) {
  if (!RW.ready || group) return meentInfo;
  registerMeent(RW);
  if (!compiled) return meentInfo;
  const m = mats(RW), vis = compiled.visual, L = MG.levels;
  group = new THREE.Group(); group.name = 'meent-garage';
  renderPlan(group, vis, styles(m));
  const P = new Parts();
  // zonnepanelen op de woningdaken
  for (const h of MG.houses) {
    if (!h.solar) continue;
    const top = L[2] + h.floors * 2.85, [a, b, , d] = h.poly;
    const ux = [b[0] - a[0], b[1] - a[1]], vx = [d[0] - a[0], d[1] - a[1]];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      const s = .14 + i * .2, t = .2 + j * .25, x = a[0] + ux[0] * s + vx[0] * t, z = a[1] + ux[1] * s + vx[1] * t;
      P.add(m.solar, new THREE.BoxGeometry(1.7, .05, 1.0), x, top + .35, z, Math.atan2(ux[0], ux[1]) + Math.PI / 2, .3);
    }
  }
  // deuren
  for (const d of vis.doors) {
    if (d.kind === 'open' || !d.placed) continue;
    for (const pl of d.placed) {
      if (pl.part !== 'facade') continue;
      const a = [pl.a[0] + pl.u[0] * (pl.t - d.w / 2), pl.a[1] + pl.u[1] * (pl.t - d.w / 2)], b = [pl.a[0] + pl.u[0] * (pl.t + d.w / 2), pl.a[1] + pl.u[1] * (pl.t + d.w / 2)];
      if (d.kind === 'entry') { // hoogtebalk boven de inrit
        P.wall(m.railYellow, a, b, pl.y0 + 2.1, pl.y0 + 2.4, .35, 1);
      } else {
        P.wall(m.steel, a, [a[0] + pl.u[0] * .08, a[1] + pl.u[1] * .08], pl.y0, pl.y0 + d.h, .35, 1);
        P.wall(m.steel, [b[0] - pl.u[0] * .08, b[1] - pl.u[1] * .08], b, pl.y0, pl.y0 + d.h, .35, 1);
        P.wall(m.steel, a, b, pl.y0 + d.h - .08, pl.y0 + d.h, .35, 1);
      }
    }
  }
  // bord "P Parkeergarage Meent" boven de inrit (buiten) en niveau-borden binnen
  const sm = new THREE.MeshStandardMaterial({roughness: .5, emissive: 0xffffff, emissiveIntensity: .3});
  sm.map = sm.emissiveMap = canvasTex(1024, 256, (g, w, h) => {
    g.fillStyle = '#1d4f91'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(24, 24, 208, 208); g.fillStyle = '#1d4f91';
    g.font = 'bold 200px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('P', 128, 138);
    g.fillStyle = '#fff'; g.textAlign = 'left'; g.font = 'bold 76px Arial, sans-serif'; g.fillText('Parkeergarage', 270, 92); g.fillText('Meent', 270, 180);
    g.font = '36px Arial, sans-serif'; g.fillStyle = '#f2c21b'; g.fillText('max. 2,10 m', 720, 200);
  });
  MG.signMat = sm;
  { const p = W(MG.entry.u, -26.9); P.add(sm, new THREE.PlaneGeometry(5.2, 1.3), p[0], L[0] + 3.3, p[1], Math.atan2(-MG.V[0], -MG.V[1])); }
  const lv = n => { const t = new THREE.MeshStandardMaterial({roughness: .6}); t.map = canvasTex(256, 256, (g, w) => { g.fillStyle = n ? '#2a7a3b' : '#1d4f91'; g.fillRect(0, 0, w, w); g.fillStyle = '#fff'; g.font = 'bold 170px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), w / 2, w / 2 + 10); }); return t; };
  for (let k = 0; k < 2; k++) { const mat = lv(k); for (let u = -45; u <= 45; u += 15) for (const v of [-10, 6]) { const p = W(u, v); for (const s of [1, -1]) P.add(mat, new THREE.PlaneGeometry(.45, .45), p[0] + MG.V[0] * .26 * s, L[k] + 1.7, p[1] + MG.V[1] * .26 * s, Math.atan2(MG.V[0] * s, MG.V[1] * s)); } }
  P.build(group, {name: 'mg-extra'});
  // props
  const pr = protos(), items = {};
  for (const p of vis.props) if (pr[p.kind]) (items[p.kind] ||= []).push(p);
  for (const [k, list] of Object.entries(items)) instanceProto(group, pr[k], list, {mat: k === 'tube' ? m.tube : undefined, shadow: ['planterTree', 'patio'].includes(k)});
  scene.add(group);
  lod = nearDetail(group, 170); lod({x: 1e9, z: 1e9});
  meentInfo.built = true; meentInfo.houses = MG.houses.length; meentInfo.walls = compiled.structure.walls.length;
  return meentInfo;
}
export function setMeentNight(f) {
  if (!M) return;
  M.houseGlass.emissiveIntensity = f * .35;
  if (MG.signMat) MG.signMat.emissiveIntensity = .3 + f * 1.1;
  for (const k of ['concreteIn', 'deck']) M[k].emissiveIntensity = M[k].userData.baseEmissive * (1 + f);
}
let lastKey = null;
export function meentUpdate(pos, RW) {
  const S = MG.structure;
  if (!S) return {ev: null};
  const z = RW.structures.zoneAt(pos.x, pos.y - .1, pos.z), key = z && z.structure === S ? z.zone.name : null;
  const ev = key !== lastKey ? {key, label: key, entered: !lastKey && !!key, left: !!lastKey && !key} : null;
  lastKey = key;
  return {ev};
}
