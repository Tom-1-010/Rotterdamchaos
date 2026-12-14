// Politiebureau Doelwater: registratie (botsing/loopvlakken vóór het laden van de gebouwchunks) en
// bouw van exterieur en interieur uit het plan in doelwater-plan.js.
import * as THREE from 'three';
import {DW, planDoelwater} from './doelwater-plan.js';
import {Parts, instances, canvasTex, renderPlan, protoGeometry, instanceProto, tileTexture, noiseTexture, stdMat, nearDetail, hash} from './building-kit.js';

let compiled = null, group = null, lod = null;
export function doelwaterLOD(cam) { if (lod) lod(cam); }
export const doelwaterInfo = {built: false};
export {DW};

export function registerDoelwater(RW) {
  if (!RW.addStructure || compiled) return;
  const g0 = RW.groundAt(DW.doors.publiek[0], DW.doors.publiek[1] + 1.5);
  const plan = planDoelwater(isNaN(g0) ? 0.15 : g0);
  compiled = plan.compile();
  DW.structure = RW.addStructure(compiled.structure);
  DW.hall.y = DW.levels[0];
  // oude straatvakken binnen de contour weg; dienstvakken in de binnenhof erbij
  if (Array.isArray(RW.parking)) {
    RW.parking = RW.parking.filter(p => RW.structures.at(p[0], p[1], 0) !== DW.structure);
    for (const s of DW.courtSlots || []) RW.parking.push([s.x, s.z, s.yaw, s.y]);
  }
}

/* ---------------- materialen ---------------- */
let M = null;
function mats(RW) {
  if (M) return M;
  const glass = new THREE.MeshStandardMaterial({color: 0x9db8c0, roughness: .06, metalness: .2, transparent: true, opacity: .32, depthWrite: false, envMapIntensity: 1.4});
  const glassWarm = glass.clone(); glassWarm.color.set(0xc7b07a); glassWarm.opacity = .45;
  const mint = stdMat({map: tileTexture('#8ccfbe', '#cfe2db', {n: 8, seed: 2}), roughness: .35, envMapIntensity: .9});
  const pink = stdMat({map: noiseTexture('#e5b2a1', {amp: .05}), roughness: .85});
  const pinkDark = stdMat({map: noiseTexture('#c98a7b', {amp: .05, seed: 5}), roughness: .85});
  const brick = RW.pbr('brick', {color: 0xb88a74, size: 2.5});
  const plaster = stdMat({map: noiseTexture('#e9e6df', {amp: .025, seed: 9}), roughness: .9, emissive: 0xfff4e0, emissiveIntensity: .1});
  const concrete = RW.pbr('concrete', {color: 0xb8b4ac, size: 3});
  const ceiling = stdMat({roughness: .9, emissive: 0xfff6ea, emissiveIntensity: .12});
  ceiling.map = canvasTex(256, 256, (g, w) => { g.fillStyle = '#f1efea'; g.fillRect(0, 0, w, w); g.strokeStyle = '#c9c6bf'; g.lineWidth = 4; g.strokeRect(0, 0, w, w); for (let i = 0; i < 300; i++) { g.fillStyle = 'rgba(0,0,0,.05)'; g.fillRect(hash(i) * w, hash(i + 77) * w, 2, 2); } });
  const lino = stdMat({map: noiseTexture('#a9a79e', {amp: .05, seed: 11}), roughness: .55, emissive: 0xfff4e0, emissiveIntensity: .05});
  const frameGreen = stdMat({color: 0x2f6b5a, roughness: .5, metalness: .4});
  const frameWhite = stdMat({color: 0xf2f0ea, roughness: .5});
  const frameCream = stdMat({color: 0xe6dcc4, roughness: .55});
  const magenta = stdMat({color: 0xc21d6b, roughness: .4, metalness: .3});
  const steel = stdMat({color: 0x4a5056, roughness: .4, metalness: .8});
  const stone = RW.pbr('granite', {color: 0xcfc6b6, size: 1.5});
  const lightPanel = new THREE.MeshStandardMaterial({color: 0xffffff, emissive: 0xfffaf0, emissiveIntensity: .9, roughness: .4});
  M = {glass, glassWarm, mint, pink, pinkDark, brick, plaster, concrete, ceiling, lino, frameGreen, frameWhite, frameCream, magenta, steel, stone, lightPanel,
    wood: RW.pbr('wood_planks', {color: 0x9a7450, size: 2}), deck: RW.pbr('wood_floor', {color: 0x8a6a4a, size: 2}),
    roof: RW.pbr('roof_flat', {color: 0x8f8b84, size: 4}), tiles: RW.pbr('tiles', {color: 0xb9b2a6, size: 1.8}),
    asphalt: RW.pbr('asphalt_clean', {color: 0x6d6d6d, size: 2.1}), granite: RW.pbr('granite', {color: 0x9c958b, size: 1.5}),
    copper: stdMat({color: 0x5f9c86, roughness: .45, metalness: .6}), brown: stdMat({map: noiseTexture('#5a3a2a', {amp: .06, seed: 13, lines: 10}), roughness: .6}),
    black: stdMat({color: 0x1d1f22, roughness: .6}), yellow: stdMat({color: 0xf0c419, roughness: .4}), red: stdMat({color: 0xd2232a, roughness: .4}),
    blue: stdMat({color: 0x1f4fa0, roughness: .4}), orange: stdMat({color: 0xe8692a, roughness: .45}),
  };
  for (const k of ['plaster', 'lino', 'ceiling']) M[k].userData.baseEmissive = M[k].emissiveIntensity;
  return M;
}
function styles(m) {
  const win = (spacing, w, h, sill, frame, extra = {}) => ({spacing, w, h, sill, frame, glass: m.glass, ...extra});
  return {
    mint: {mat: m.mint, uvm: 1.2, win: win(2.7, 1.45, 1.65, .95, m.frameGreen, {mullion: true}), win0: win(2.7, 2.1, 3.3, .3, m.frameGreen, {transom: 2.4})},
    mintCourt: {mat: m.mint, uvm: 1.2, win: win(2.4, 1.6, 1.7, .9, m.frameGreen)},
    arcade: {mat: m.mint, uvm: 1.2, win: win(2.1, 1.85, 3.6, .25, m.frameGreen, {transom: 2.5})},
    curtain: {mat: m.mint, uvm: 1.2, curtain: {glass: m.glassWarm, frame: m.magenta, grid: 1.35, spandrel: .45, transoms: [.05, 1.1, 2.2], spandrelMat: m.magenta}},
    pink: {mat: m.pink, uvm: 2, win: win(1.9, 1.2, 1.6, .95, m.frameWhite, {mullion: true}), win0: win(2.4, 1.7, 2.6, .5, m.frameWhite, {transom: 2.0})},
    pinkDark: {mat: m.pinkDark, uvm: 2},
    brick: {mat: m.brick, uvm: 2.5, win: win(2.25, 1.25, 1.9, .85, m.frameCream, {mullion: true, sillMat: m.stone}), win0: win(2.6, 1.3, 2.3, .9, m.frameCream, {sillMat: m.stone})},
    glassRail: {mat: m.glass, uvm: 1, t: .05, cap: m.steel},
    courtWall: {mat: m.concrete, uvm: 3},
    interior: {mat: m.plaster, uvm: 2},
    core: {mat: m.concrete, uvm: 3},
    rail: {mat: m.steel, uvm: 1},
    coreRoof: {mat: m.concrete, uvm: 3},
    counterWall: {mat: m.wood, uvm: 2},
    stair: {mat: m.concrete},
    slab_floor: {mat: m.lino, uvm: 2}, slab_ground: {mat: m.granite, uvm: 1.5}, slab_garage: {mat: m.asphalt, uvm: 2.1},
    slab_roof: {mat: m.roof, uvm: 4}, slab_terrace: {mat: m.deck, uvm: 2}, slab_deck: {mat: m.tiles, uvm: 1.8}, slab_landing: {mat: m.concrete, uvm: 3},
    ceiling: {mat: m.ceiling, uvm: 1.2},
  };
}

/* ---------------- meubels (prototypes met vertexkleuren) ---------------- */
let PROTO = null;
function protos() {
  if (PROTO) return PROTO;
  const chair = (x, z, yaw0 = 0) => { const c = Math.cos(yaw0), s = Math.sin(yaw0), R = (px, pz) => [x + px * c + pz * s, z - px * s + pz * c];
    const [bx, bz] = R(0, .28); return [[x, .25, z, .08, .5, .08, '#2a2a2a', 'cyl'], [x, .47, z, .5, .07, .48, '#20252b'], [bx, .78, bz, .48, .55, .06, '#20252b']]; };
  PROTO = {
    workstation: protoGeometry([
      [0, .73, 0, 1.6, .04, .8, '#d8d2c4'], [-.77, .36, 0, .04, .72, .76, '#9aa0a6'], [.77, .36, 0, .04, .72, .76, '#9aa0a6'], [0, .45, -.36, 1.5, .5, .02, '#9aa0a6'],
      [0, 1.0, -.22, .56, .34, .03, '#111'], [0, .82, -.2, .06, .16, .06, '#333'], [.35, .76, .05, .45, .02, .15, '#222'],
      ...chair(0, .55, Math.PI),
    ]),
    cabinet: protoGeometry([[0, .6, 0, .8, 1.2, .45, '#b9bcc0'], [0, 1.21, 0, .82, .02, .47, '#8d9195'], [0, .9, .23, .3, .02, .01, '#555']]),
    cell: protoGeometry([[0, .23, 0, 1.9, .46, .75, '#9b978f'], [0, .47, 0, 1.8, .03, .65, '#2c4f7c'], [.75, .5, .02, .3, .04, .5, '#2c4f7c']]),
    toilet: protoGeometry([[0, .2, 0, .38, .4, .38, '#b8bdc2', 'cyl'], [0, .55, -.18, .4, .5, .08, '#b8bdc2']]),
    counter: protoGeometry([
      [0, .55, .2, 2.0, 1.1, .08, '#2b4f8a'], [0, 1.12, .05, 2.05, .05, .5, '#e6e1d6'], [0, .76, -.25, 2.0, .04, .7, '#d8d2c4'],
      [0, 1.2, -.2, .55, .34, .03, '#111'], [-.6, 1.55, .21, .02, .9, .02, '#bbb'], [.6, 1.55, .21, .02, .9, .02, '#bbb'], [0, 1.6, .21, 1.3, .8, .01, '#cfe3ea'],
      ...chair(0, -.75, 0),
    ]),
    bench: protoGeometry([[0, .44, 0, 1.9, .06, .5, '#3d6fb0'], [0, .7, -.24, 1.9, .5, .05, '#3d6fb0'], [-.85, .22, 0, .06, .44, .45, '#555'], [.85, .22, 0, .06, .44, .45, '#555']]),
    ticket: protoGeometry([[0, .7, 0, .42, 1.4, .32, '#21468a'], [0, 1.15, .17, .3, .22, .01, '#9fd1ff'], [0, .85, .17, .12, .04, .01, '#eee']]),
    plant: protoGeometry([[0, .25, 0, .5, .5, .5, '#6b6b6b', 'cyl'], [0, .85, 0, .75, .8, .75, '#3f7a3a'], [.1, 1.25, .05, .45, .4, .45, '#4f8e45']]),
    bayline: protoGeometry([[0, .012, 0, .12, .02, 5.0, '#f2f2f2'], [0, .012, -2.5, 2.9, .02, .12, '#f2f2f2']]),
    planterBig: protoGeometry([[0, .28, 0, 3.4, .56, 3.4, '#9a958c'], [0, .57, 0, 3.1, .04, 3.1, '#4a3a2a']]),
    tree: protoGeometry([[0, 1.2, 0, .22, 2.4, .22, '#5b4632', 'cyl'], [0, 3.0, 0, 2.6, 2.0, 2.6, '#47803d'], [.4, 3.8, .2, 1.6, 1.2, 1.6, '#558f47']]),
    benchOut: protoGeometry([[0, .45, 0, 1.8, .06, .45, '#8a6a46'], [0, .22, 0, 1.6, .44, .35, '#7d7d7d']]),
    light: protoGeometry([[0, 0, 0, .62, .03, .62, '#ffffff']]),
    shelf: protoGeometry([[0, .9, 0, 1.0, 1.8, .4, '#c8c3b8'], [0, .5, .02, .95, .25, .36, '#4d6a8f'], [0, 1.2, .02, .9, .25, .36, '#8f6b4d']]),
    meetingTable: protoGeometry([[0, .74, 0, 3.2, .05, 1.2, '#cdbfa6'], [-1.3, .37, 0, .08, .74, .9, '#777'], [1.3, .37, 0, .08, .74, .9, '#777']]),
    meeting: protoGeometry([[0, .74, 0, 3.2, .05, 1.2, '#cdbfa6'], [-1.3, .37, 0, .08, .74, .9, '#777'], [1.3, .37, 0, .08, .74, .9, '#777'], ...chair(-.9, .9, Math.PI), ...chair(0, .9, Math.PI), ...chair(.9, .9, Math.PI), ...chair(-.9, -.9), ...chair(0, -.9), ...chair(.9, -.9)]),
  };
  return PROTO;
}

/* ---------------- bouw ---------------- */
export function buildDoelwater(scene, RW) {
  if (!RW.ready || group) return doelwaterInfo;
  registerDoelwater(RW);
  if (!compiled) return doelwaterInfo;
  const m = mats(RW), st = styles(m), L = DW.levels, vis = compiled.visual;
  group = new THREE.Group(); group.name = 'doelwater';
  renderPlan(group, vis, st);
  const P = new Parts(), Pin = new Parts(), G = new Parts();
  // deuren en poorten
  for (const d of vis.doors) {
    if (d.kind === 'open' || !d.placed) continue;
    for (const pl of d.placed) {
      if (pl.part === 'office' || pl.part === 'core' || pl.part === 'rail') continue;
      const a = [pl.a[0] + pl.u[0] * (pl.t - d.w / 2), pl.a[1] + pl.u[1] * (pl.t - d.w / 2)], b = [pl.a[0] + pl.u[0] * (pl.t + d.w / 2), pl.a[1] + pl.u[1] * (pl.t + d.w / 2)];
      const y0 = pl.y0, fr = d.kind === 'glass' || d.kind === 'gate' ? m.frameGreen : d.kind === 'oak' ? m.wood : m.frameWhite;
      const tgt = pl.part === 'facade' ? P : Pin;
      tgt.wall(fr, a, [a[0] + pl.u[0] * .08, a[1] + pl.u[1] * .08], y0, y0 + d.h, (pl.t0 || .2) + .04, 1);
      tgt.wall(fr, [b[0] - pl.u[0] * .08, b[1] - pl.u[1] * .08], b, y0, y0 + d.h, (pl.t0 || .2) + .04, 1);
      tgt.wall(fr, a, b, y0 + d.h - .08, y0 + d.h, (pl.t0 || .2) + .04, 1);
      if (d.kind === 'glass') { // openstaande glazen schuifdeur: panelen naast de opening
        G.wall(m.glass, [a[0] - pl.u[0] * d.w * .45, a[1] - pl.u[1] * d.w * .45], a, y0, y0 + d.h - .08, .03, 1, .12);
        G.wall(m.glass, b, [b[0] + pl.u[0] * d.w * .45, b[1] + pl.u[1] * d.w * .45], y0, y0 + d.h - .08, .03, 1, .12);
      } else if (d.kind === 'gate') { // opgerolde rolpoort
        P.wall(m.steel, a, b, y0 + d.h - .5, y0 + d.h - .08, .5, 1);
      } else { // deurblad half open, naar binnen
        const n = [-pl.u[1], pl.u[0]], hinge = a, ang = .9, leaf = d.w - .1;
        const e = [hinge[0] + (pl.u[0] * Math.cos(ang) + n[0] * Math.sin(ang)) * leaf, hinge[1] + (pl.u[1] * Math.cos(ang) + n[1] * Math.sin(ang)) * leaf];
        Pin.wall(d.kind === 'cell' ? m.steel : d.kind === 'oak' ? m.wood : m.frameWhite, hinge, e, y0, y0 + d.h - .1, .05, 1);
      }
    }
  }
  // meubilair: echte modellen (Poly Haven CC0 + eigen Meshy-generaties) waar beschikbaar, anders prototype-dozen
  const pr = protos(), items = {}, glb = {}, MD = RW.models || {};
  const push = (k, x, y, z, yaw, s = 1) => (items[k] ||= []).push({x, y, z, yaw, s});
  const put = (k, x, y, z, yaw) => { if (MD[k]) (glb[k] ||= []).push([x, y, z, yaw]); return !!MD[k]; };
  const rot = (x, z, yaw, lx, lz) => [x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw)];
  // werkplek: bureau, scherm, bureaustoel (+ soms lamp of laptop); de medewerker kijkt naar lokaal -z
  const station = (x, y, z, yaw, h) => {
    if (!MD.office_desk || !MD.office_chair || !MD.monitor) { push('workstation', x, y, z, yaw); return; }
    put('office_desk', x, y, z, yaw);
    const mo = rot(x, z, yaw, 0, -.15); put('monitor', mo[0], y + .76, mo[1], yaw);
    const ch = rot(x, z, yaw, (h - .5) * .3, .62); put('office_chair', ch[0], y, ch[1], yaw + Math.PI + (h - .5) * .8);
    if (h > .72) { const l = rot(x, z, yaw, .55, -.2); put('desk_lamp', l[0], y + .76, l[1], yaw + 2.4); }
    else if (h < .2) { const l = rot(x, z, yaw, -.45, .05); put('laptop', l[0], y + .76, l[1], yaw); }
  };
  for (const f of vis.furnish) {
    const along = (s, t) => [f.base[0] + f.u[0] * s + f.v[0] * t, f.base[1] + f.u[1] * s + f.v[1] * t];
    const yawOut = Math.atan2(f.v[0], f.v[1]);
    if (f.kind === 'cell') {
      const b = along(f.width / 2, Math.min(f.depth - .5, 3.0)); push('cell', b[0], f.y, b[1], yawOut + Math.PI);
      const t = along(.5, Math.min(f.depth - .4, 3.4));
      if (!put('cell_toilet', t[0], f.y, t[1], yawOut + Math.PI)) push('toilet', t[0], f.y, t[1], yawOut + Math.PI);
      const l = along(f.width / 2, f.depth / 2); push('light', l[0], f.ceil - .01, l[1], 0);
      continue;
    }
    const big = f.depth > 7.5, n = f.width > 3.7 ? 2 : 1, h = hash(Math.round(f.x * 7 + f.z * 13 + f.k * 31)), h2 = hash(Math.round(f.x * 11 + f.z * 5 + f.k * 17));
    if (h < .12 && big) { // vergaderkamer: tafel met stoelen
      const c = along(f.width / 2, f.depth / 2), yaw = yawOut + Math.PI / 2;
      push('meetingTable', c[0], f.y, c[1], yaw);
      for (const [lx, lz, a] of [[-.9, .85, Math.PI], [0, .85, Math.PI], [.9, .85, Math.PI], [-.9, -.85, 0], [0, -.85, 0], [.9, -.85, 0]]) {
        const p = rot(c[0], c[1], yaw, lx, lz); if (!put('office_chair', p[0], f.y, p[1], yaw + a + Math.PI)) push('workstation', p[0], f.y, p[1], yaw);
      }
      const w = along(.5, .5); put('water_cooler', w[0], f.y, w[1], yawOut);
    } else if (h > .86 && h2 < .5) { // print- en archiefruimte
      const c = along(f.width / 2, f.depth - .7); put('copier', c[0], f.y, c[1], yawOut + Math.PI);
      const s1 = along(.45, f.depth * .45); put('steel_shelves', s1[0], f.y, s1[1], yawOut - Math.PI / 2);
      for (let b = 0; b < 3; b++) { const bx = along(f.width - .5, 1.2 + b * .55); put('cardboard_box', bx[0], f.y, bx[1], yawOut + b); }
      const w = along(f.width - .45, f.depth - .5); put('water_cooler', w[0], f.y, w[1], yawOut + Math.PI);
    } else if (h > .86) { // pauzeruimte
      const s1 = along(f.width / 2, f.depth - .6); put('sofa', s1[0], f.y, s1[1], yawOut + Math.PI);
      const t = along(f.width / 2, f.depth - 1.7); put('coffee_table', t[0], f.y, t[1], yawOut);
      const w = along(.45, .6); put('water_cooler', w[0], f.y, w[1], yawOut);
      const p = along(f.width - .45, f.depth - .5); put('potted_plant2', p[0], f.y, p[1], h2 * 6);
    } else {
      for (let i = 0; i < n; i++) {
        const s = f.width * (i + .5) / n, d = along(s, Math.max(1.6, f.depth - 1.3)); station(d[0], f.y, d[1], yawOut, hash(i + h * 97));
        if (big) { const d2 = along(s, Math.max(1.6, f.depth - 3.6)); station(d2[0], f.y, d2[1], yawOut, hash(i + h * 53)); }
      }
      const c = along(f.width - .45, .55), cab = h > .5 ? (h2 > .55 ? 'locker' : 'drawer_cabinet') : 'steel_shelves';
      if (!put(cab, c[0], f.y, c[1], yawOut - Math.PI / 2)) push(h > .5 ? 'cabinet' : 'shelf', c[0], f.y, c[1], yawOut - Math.PI / 2);
    }
    if (h > .7 || h2 > .8) { const p = along(.45, f.depth - .5); if (!put(h2 > .5 ? 'potted_plant' : 'potted_plant2', p[0], f.y, p[1], h * 6)) push('plant', p[0], f.y, p[1], 0, .8); }
    if (h2 < .18) { const e = along(.3, .35); put('extinguisher', e[0], f.y, e[1], yawOut); }
    if (h2 > .6 && h2 < .7) { const wc = along(f.width / 2, .12); put('wall_clock', wc[0], f.y + 2.2, wc[1], yawOut); }
    for (const t of big ? [.33, .7] : [.55]) { const l = along(f.width / 2, f.depth * t); push('light', l[0], f.ceil - .01, l[1], 0); }
  }
  const special = new Set(['logo', 'spire', 'cylinder', 'terraceSet', 'counter']);
  for (const p of vis.props) {
    if (p.kind === 'counter') push('counter', p.x, p.y, p.z, p.yaw);
    else if (p.kind === 'plant' && put(hash(p.x) > .5 ? 'potted_plant' : 'potted_plant2', p.x, p.y, p.z, p.x)) continue;
    else if (!special.has(p.kind) && pr[p.kind]) push(p.kind, p.x, p.y, p.z, p.yaw, p.s);
  }
  // publiekshal: waterkoeler en camera bij de balie
  { const h = DW.hall; put('water_cooler', h.x - 3.2, L[0], h.z + 1.2, h.yaw); }
  for (const [k, list] of Object.entries(items)) {
    if (k === 'light') instanceProto(group, pr.light, list, {mat: m.lightPanel});
    else instanceProto(group, pr[k], list, {shadow: ['tree', 'planterBig', 'benchOut'].includes(k)});
  }
  // echte hoogtes (m) en materialen voor de ongetextureerde Meshy-modellen
  const H = {office_desk: .76, monitor: .5, office_chair: 1.12, desk_lamp: .45, laptop: .25, drawer_cabinet: 1.3, locker: 1.85, steel_shelves: 1.9, cell_toilet: .8,
    water_cooler: 1.3, copier: 1.2, cardboard_box: .35, sofa: .85, coffee_table: .45, potted_plant: 1.1, potted_plant2: 1.3, extinguisher: .55, wall_clock: .35};
  const tint = {office_chair: stdMat({color: 0x23272c, roughness: .7}), monitor: stdMat({color: 0x18191b, roughness: .35, metalness: .3}),
    locker: stdMat({color: 0x8f989f, roughness: .45, metalness: .6}), cell_toilet: stdMat({color: 0xc4c8cc, roughness: .25, metalness: .85}),
    water_cooler: stdMat({color: 0xe9e8e4, roughness: .4}), copier: stdMat({color: 0xd6d5cf, roughness: .5})};
  for (const [k, list] of Object.entries(glb)) {
    const model = tint[k] ? {...MD[k], materials: tint[k]} : MD[k];
    const im = instances(group, model, list, H[k] || null);
    if (im) im.castShadow = false;
  }
  doelwaterInfo.models = Object.fromEntries(Object.entries(glb).map(([k, v]) => [k, v.length]));
  doelwaterInfo.furniture = Object.fromEntries(Object.entries(items).map(([k, v]) => [k, v.length]));
  // terrassets op het dakterras (Poly Haven-model)
  instances(group, RW.models.terrace_set, vis.props.filter(p => p.kind === 'terraceSet').map(p => [p.x, p.y, p.z, p.yaw]));
  // torentjes: koperen spits
  for (const p of vis.props.filter(q => q.kind === 'spire')) P.add(m.copper, new THREE.ConeGeometry(1.05, 2.4, 4), p.x, p.y + 1.2, p.z, p.yaw + Math.PI / 4);
  // bruine cilinder op de ronde hoek
  for (const p of vis.props.filter(q => q.kind === 'cylinder')) {
    P.cyl(m.brown, p.x, p.y + 2.6, p.z, 3.3, 3.3, 5.2, 28);
    P.cyl(m.black, p.x, p.y + 5.3, p.z, 3.45, 3.45, .2, 28);
  }
  // naamletters POLITIE (hoekblok en noordpunt) en blauw bord in de hal
  const letters = new THREE.MeshStandardMaterial({roughness: .4, metalness: .2, emissive: 0xffffff, emissiveIntensity: .15, transparent: true});
  letters.map = letters.emissiveMap = canvasTex(1024, 192, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#c8264a'; g.font = 'bold 150px "Times New Roman", Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('POLITIE', w / 2, h / 2 + 8); });
  DW.lettersMat = letters;
  const sign = (p, q, y, w, h) => { const d = [q[0] - p[0], q[1] - p[1]], l = Math.hypot(...d), u = [d[0] / l, d[1] / l], n = [-u[1], u[0]], c = [(p[0] + q[0]) / 2 - n[0] * .18, (p[1] + q[1]) / 2 - n[1] * .18];
    P.add(letters, new THREE.PlaneGeometry(w, h), c[0], y, c[1], Math.atan2(-n[0], -n[1])); };
  sign([-429.54, -1602.97], [-422.5, -1605.05], L[1] - 1.0, 5.6, 1.05);
  sign([-406.18, -1684.64], [-410.19, -1684.88], L[1] + .4, 3.8, .72);
  sign([-382.19, -1616.93], [-401, -1611.4], L[1] - .9, 4.4, .82);
  for (const p of vis.props.filter(q => q.kind === 'logo')) {
    const lm = new THREE.MeshStandardMaterial({roughness: .5, emissive: 0xffffff, emissiveIntensity: .35});
    lm.map = lm.emissiveMap = canvasTex(1024, 256, (g, w, h) => {
      g.fillStyle = '#16407a'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = 'bold 110px Arial, sans-serif'; g.fillText('POLITIE', w / 2 + 70, 110); g.font = '44px Arial, sans-serif'; g.fillText('Publieksbalie • Doelwater 5', w / 2 + 70, 200);
      g.fillStyle = '#f3c13a'; g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 40 : 90, a = i / 10 * Math.PI * 2 - Math.PI / 2; g.lineTo(150 + Math.cos(a) * r, 128 + Math.sin(a) * r); } g.fill();
    });
    Pin.add(lm, new THREE.PlaneGeometry(4.4, 1.1), p.x, p.y, p.z, p.yaw);
  }
  // dakpaviljoen: kleurige kolommen, zwarte gevelwand, golvend dak, oranje leuning
  {
    const {c, y} = DW.pavilion, cols = [m.yellow, m.red, m.yellow, m.blue, m.red, m.yellow, m.red, m.yellow];
    for (let i = 0; i < 8; i++) { const a = -0.3 + i * 0.42, x = c[0] + Math.cos(a) * 5.0, z = c[1] - Math.sin(a) * 3.6; P.cyl(cols[i], x, y + 1.7, z, .11, .11, 3.4, 10); }
    P.wall(m.black, [c[0] - 3, c[1] - 2.6], [c[0] + 3.4, c[1] - 4.4], y, y + 3.3, .25, 1);
    const roof = new THREE.PlaneGeometry(12.5, 9, 24, 8), pos = roof.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * .45) * .35 + pos.getY(i) * .04);
    roof.computeVertexNormals();
    const rm = m.black.clone(); rm.side = THREE.DoubleSide;
    P.add(rm, roof, c[0] + .5, y + 3.6, c[1] - .8, .15, -Math.PI / 2);
    for (let i = 0; i < 30; i++) { const a = i / 30 * Math.PI * 2, x = c[0] + Math.cos(a) * 5.6, z = c[1] - Math.sin(a) * 4.1; if (Math.sin(a) > .2) P.cyl(m.orange, x, y + 1.0, z, .03, .03, 1.0, 5); }
  }
  // natuurstenen plint en speklagen langs de oostvleugel (Van der Steur, 1935)
  for (const w of vis.walls) {
    if (w.part !== 'facade' || w.style !== 'brick' || w.lintel) continue;
    if (w.k === 0) P.wall(m.stone, w.a, w.b, w.y0 - .1, w.y0 + .9, .42, 1.5);
    P.wall(m.stone, w.a, w.b, w.y1 - .18, w.y1 + .02, .4, 1.5);
  }
  P.build(group, {name: 'dw-ext'}); Pin.build(group, {shadow: false, name: 'dw-int'}); G.build(group, {shadow: false, name: 'dw-glass'});
  scene.add(group);
  lod = nearDetail(group, 170); lod({x: 1e9, z: 1e9});
  doelwaterInfo.built = true;
  doelwaterInfo.walls = compiled.structure.walls.length;
  doelwaterInfo.floors = L.length - 1;
  let tris = 0; group.traverse(o => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); });
  doelwaterInfo.triangles = Math.round(tris);
  return doelwaterInfo;
}
export function setDoelwaterNight(f) {
  if (!M) return;
  for (const k of ['plaster', 'lino', 'ceiling']) M[k].emissiveIntensity = M[k].userData.baseEmissive * (1 + f * 1.8);
  M.lightPanel.emissiveIntensity = .9 + f * 1.6;
  if (DW.lettersMat) DW.lettersMat.emissiveIntensity = .15 + f * .9;
}
// welke ruimte/verdieping (voor toasts)
let lastKey = null;
export function doelwaterUpdate(pos, RW) {
  const S = DW.structure;
  if (!S || !RW.structures) return {ev: null};
  const z = RW.structures.zoneAt(pos.x, pos.y - .1, pos.z), inside = RW.structures.at(pos.x, pos.z) === S;
  let key = null, label = null;
  if (z && z.structure === S) { key = z.zone.name; label = z.zone.name; }
  else if (inside) {
    let k = 0; while (k + 1 < DW.levels.length && pos.y - .2 >= DW.levels[k + 1] - .3) k++;
    key = 'k' + k; label = k === 0 ? 'Begane grond' : k + 'e verdieping';
  }
  const ev = key !== lastKey ? {key, label, entered: !lastKey && !!key, left: !!lastKey && !key} : null;
  lastKey = key;
  return {ev};
}
