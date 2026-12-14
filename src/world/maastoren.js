// Maastoren (Wilhelminakade 1, Kop van Zuid) — eigen replica in plaats van het 3D Rotterdam-fotomodel.
//   • romp     : exacte 3D BAG LoD 2.2-vlakken (public/world/maastoren/maastoren.json, tools/maastoren/build.mjs) met
//                een gevel-shader: aluminium borstweringen die per hoogte verlopen van antraciet naar zilverwit
//                (21 tinten), lintramen met stijlen per 1,8 m, parkeerpodium met lamellen, glazen kroon (skylobby
//                die boven het dak doorloopt) en 's nachts verlichte kantoorramen.
//   • plint    : antraciet natuursteen met twee verdiepingen hoge glazen pui, entree met geometrische glasluifel.
//   • omgeving : naambord, plantenbakken, banken, vlaggenmasten, fietsenrekken en paaltjes voor de entree.
//   • interieur: lobby (receptie, zitgroepen, vier liften, hoogtebord 164,75 m), Rivierstudio (40e) en
//                Maas Penthouse (42e–43e, vide van 6,6 m), volledig ingericht met CC0-meubels (Poly Haven).
// Botsing en hoogte lopen via RW.addInterior (verdiepingsbewust, `level`), de indeling staat in maastoren-data.js.
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {MT, UNITS, boxWorld, unitAt, nearLift, nearBed, unitSegments, ceilAtLocal, boxLocal, PLAZA, plazaRing} from './maastoren-data.js';
import {prepareZones, inZones} from './emc-data.js';
import {hash, Parts, instances, canvasTex} from './parts.js';

const BASE = (import.meta.env && import.meta.env.BASE_URL) || '/';
const PROPS = [
  'sofa_03', 'sofa_02', 'modern_arm_chair_01', 'mid_century_lounge_chair', 'ottoman_01', 'modern_coffee_table_01',
  'modern_coffee_table_02', 'side_table_01', 'side_table_tall_01', 'dining_chair_02', 'round_wooden_table_01',
  'bar_chair_round_01', 'modern_ceiling_lamp_01', 'modern_wooden_cabinet', 'potted_plant_04', 'throw_pillows_01',
  'hanging_picture_frame_01', 'ceramic_vase_01', 'concrete_cat_statue', 'marble_bust_01', 'steel_frame_shelves_03',
  'desk_lamp_arm_01', 'classic_laptop', 'gallinera_chair', 'coffee_table_round_01', 'brass_vase_01',
];
export const mtInfo = {registered: false, built: false, interiors: 0, models: 0, tris: 0, unit: null};
let DATA = null, ZONES = null;
const U = {uNight: {value: 0}};
const groups = {};
let M = null;

/* ---------------- registratie (vóór het laden van de gebouwchunks) ---------------- */
export async function registerMaastoren(RW) {
  if (mtInfo.registered) return ZONES;
  DATA = await fetch(BASE + MT.url).then(r => r.ok ? r.json() : null).catch(() => null);
  if (!DATA) { console.warn('Maastoren-data niet geladen'); return []; }
  ZONES = prepareZones([{ring: DATA.footprint}], .8);
  for (const Ui of Object.values(UNITS)) {
    const I = RW.addInterior({name: Ui.name, cx: Ui.cx, cz: Ui.cz, yaw: Ui.yaw, hw: Ui.hw, hd: Ui.hd, floor: Ui.floor, ceil: Ui.ceil,
      door: Ui.door, level: !!Ui.level, mt: Ui.key});
    if (Ui.privV !== undefined) I.ceilAt = (x, z) => { const [u, v] = boxLocal(Ui, x, z); return ceilAtLocal(Ui, u, v); };
    for (const [u0, v0, u1, v1] of unitSegments(Ui)) RW.addInteriorWall(I, u0, v0, u1, v1);
    Ui.interior = I; mtInfo.interiors++;
  }
  RW.addPlatform?.(plazaRing(), UNITS.lobby.floor);
  mtInfo.registered = true;
  return ZONES;
}

/* ---------------- materialen ---------------- */
function mats(RW) {
  if (M) return M;
  const std = (o) => new THREE.MeshStandardMaterial({roughness: .8, metalness: 0, envMapIntensity: .7, ...o});
  const warm = (m, k) => { m.emissive = new THREE.Color(0xffc89a); m.emissiveMap = m.map || null; m.emissiveIntensity = 0; m.userData.nightEmissive = k; return m; };
  const marble = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#eeece8'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 26; k++) {
      let x = hash(k * 7) * w, y = 0; g.beginPath(); g.moveTo(x, y);
      g.strokeStyle = `rgba(${110 + hash(k) * 40},${112 + hash(k) * 40},${118 + hash(k) * 40},${.18 + hash(k * 3) * .35})`;
      g.lineWidth = .6 + hash(k * 5) * 2.4;
      while (y < h) { x += (hash(k * 31 + y) - .5) * 60; y += 18 + hash(k + y) * 30; g.lineTo(x, y); }
      g.stroke();
    }
  });
  marble.wrapS = marble.wrapT = THREE.RepeatWrapping;
  const rug = (c1, c2) => canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = c1; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(255,255,255,${hash(i) * .05})`; g.fillRect(hash(i * 3) * w, hash(i * 5) * h, 2, 2); }
    g.strokeStyle = c2; g.lineWidth = 10; g.strokeRect(26, 26, w - 52, h - 52); g.lineWidth = 3; g.strokeRect(46, 46, w - 92, h - 92);
  });
  const art = (seed) => canvasTex(512, 384, (g, w, h) => {
    const pal = [['#e8e2d6', '#1f3a4d', '#c8693d', '#d9b45a', '#5d7a6e'], ['#f1ede4', '#232323', '#b23a2e', '#e0c17a', '#8aa1b1'], ['#ece6da', '#2e4b3f', '#d58f5c', '#3f3a63', '#c9c1b0']][seed % 3];
    g.fillStyle = pal[0]; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) {
      g.fillStyle = pal[1 + (i + seed) % 4]; g.globalAlpha = .55 + hash(seed * 17 + i) * .45;
      const x = hash(seed * 13 + i) * w, y = hash(seed * 29 + i) * h, r = 30 + hash(seed * 7 + i) * 120;
      if (i % 3 === 0) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); } else g.fillRect(x - r, y - r * .3, r * 1.6, r * .6);
    }
    g.globalAlpha = 1;
  });
  const plaque = canvasTex(1024, 512, (g, w, h) => {
    g.fillStyle = '#1b1c1e'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c8a86a'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '300 64px Arial'; g.fillText('M A A S T O R E N', w / 2, 120);
    g.font = '200 210px Arial'; g.fillText('164,75 m', w / 2, 290);
    g.font = '400 34px Arial'; g.fillText('44 VERDIEPINGEN  ·  WILHELMINAKADE 1  ·  2010', w / 2, 440);
    g.fillRect(w / 2 - 160, 190, 320, 3);
  });
  const sign = canvasTex(2048, 256, (g, w, h) => {
    g.fillStyle = '#26282b'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e9e5dc'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '300 150px Arial'; g.fillText('M A A S T O R E N', w / 2, h / 2 + 6);
  });
  const addr = canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = '#26282b'; g.fillRect(0, 0, w, h); g.fillStyle = '#e9e5dc'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '400 54px Arial'; g.fillText('Wilhelminakade 1', w / 2, h / 2);
  });
  const flag = canvasTex(256, 384, (g, w, h) => { // stadsvlag Rotterdam: groen-wit-groen
    g.fillStyle = '#0d7a3a'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(0, h / 3, w, h / 3);
  });
  const screen = canvasTex(512, 288, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1e3346'); gr.addColorStop(.6, '#d98f55'); gr.addColorStop(1, '#2a1c1a');
    g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = '#0c0f14';
    for (let x = 0; x < w; x += 6) { const hh = 30 + hash(x) * 90 + (Math.abs(x - 300) < 20 ? 100 : 0); g.fillRect(x, h - hh, 5, hh); }
  });
  M = {
    stone: RW.pbr('granite', {color: 0x45474a, size: 1.6, env: .5}),
    stoneLight: RW.pbr('granite', {color: 0xb9b6b0, size: 1.4, env: .55}),
    roof: RW.pbr('roof_flat', {color: 0x8b8a86, size: 4}),
    plaza: RW.pbr('paving', {color: 0xd2cec7, size: 2.4, env: .5, polygonOffset: -2}),
    oak: warm(RW.pbr('wood_floor', {color: 0xd6b48c, size: 2.4, env: .55}).clone(), .1),
    walnut: warm(RW.pbr('wood_planks', {color: 0x6a4630, size: 1.5, env: .45}).clone(), .06),
    slats: warm(RW.pbr('wood_planks', {color: 0xb58a5e, size: 1.2, env: .4}).clone(), .12),
    wall: warm(std({color: 0xeeebe5, roughness: .92}), .08),
    wallDark: std({color: 0x2c2e31, roughness: .7}),
    ceiling: warm(std({color: 0xf4f2ee, roughness: .95}), .12),
    marble: warm(std({map: marble, roughness: .22, envMapIntensity: .9}), .06),
    steel: std({color: 0xc4c7ca, roughness: .32, metalness: .9}),
    blackSteel: std({color: 0x1d1e20, roughness: .45, metalness: .7}),
    brass: std({color: 0xc29b55, roughness: .3, metalness: 1}),
    gloss: std({color: 0x08090a, roughness: .08, metalness: .1, envMapIntensity: 1.2}),
    white: std({color: 0xf7f6f3, roughness: .35}),
    cabinet: std({color: 0x34373a, roughness: .55}),
    linen: warm(std({color: 0xe9e4da, roughness: 1}), .05),
    duvet: std({color: 0xa7b0b5, roughness: 1}),
    leather: std({color: 0x5b3a26, roughness: .55}),
    rugA: std({map: rug('#8f8579', '#d8cfc0'), roughness: 1}),
    rugB: std({map: rug('#39434a', '#a6a08f'), roughness: 1}),
    art: [0, 1, 2, 3].map(i => std({map: art(i), roughness: .9})),
    plaque: std({map: plaque, roughness: .5, emissive: 0xffffff, emissiveMap: plaque, emissiveIntensity: .12}),
    sign: std({map: sign, roughness: .4, metalness: .3}),
    addr: std({map: addr, roughness: .4}),
    flag: std({map: flag, roughness: .9, side: THREE.DoubleSide}),
    screen: std({map: screen, emissive: 0xffffff, emissiveMap: screen, emissiveIntensity: .7, roughness: .2}),
    glass: std({color: 0xa8bcc6, roughness: .04, metalness: .25, transparent: true, opacity: .16, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.3}),
    glassCanopy: std({color: 0xd2e0e6, roughness: .05, metalness: .2, transparent: true, opacity: .35, depthWrite: false, side: THREE.DoubleSide}),
    led: new THREE.MeshBasicMaterial({color: 0xffe2b8}),
    lamp: std({color: 0xfff1d6, emissive: 0xffd8a0, emissiveIntensity: .4, roughness: .5}),
    flame: new THREE.MeshBasicMaterial({color: 0xff9a3a, transparent: true, opacity: .85}),
    plant: std({color: 0x3f6b35, roughness: .9}),
    water: std({color: 0x9fc7d4, roughness: .05, metalness: .1, transparent: true, opacity: .55}),
    liftDoor: std({color: 0xb9bcbf, roughness: .25, metalness: .95}),
  };
  for (const a of M.art) a.userData.nightEmissive = 0;
  return M;
}

/* ---------------- gevel-shader ---------------- */
const GLSL = `
float mtH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`;
function facadeMaterial() {
  const m = new THREE.MeshStandardMaterial({color: 0xffffff, roughness: .5, metalness: .5, envMapIntensity: 1});
  const u = {uG: {value: MT.ground}, uRoof: {value: MT.roof}, uFH: {value: MT.floorH}};
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 fac; attribute float ftop; varying vec2 vFac; varying float vTop;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFac = fac; vTop = ftop;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec2 vFac; varying float vTop; uniform float uG, uRoof, uFH, uNight;
float mRough = .5, mMetal = .5; vec3 mEmis = vec3(0.); float mGlass = 0.;
${GLSL}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      {
        float y = vFac.y, u = vFac.x, h = y - uG;
        vec3 ANTH = vec3(.040, .043, .048), SILV = vec3(.62, .64, .66);
        vec3 col; float fu = fract(u / 1.8), bay = floor(u / 1.8);
        float aa = max(fwidth(u / 1.8), 1e-4);
        float mull = 1. - smoothstep(.03, .03 + aa, fu) * (1. - smoothstep(.97 - aa, .97, fu));
        if (vTop < 25.) {                         // parkeerpodium: horizontale aluminium lamellen
          float s = fract(y / .3), a2 = max(fwidth(y / .3), 1e-3);
          float lam = smoothstep(.38 - a2, .38 + a2, s);
          col = mix(vec3(.012), ANTH * 1.35, lam); mRough = .45; mMetal = .65;
          if (h < 3.2) { col = ANTH * .9; mRough = .7; mMetal = 0.; }      // natuursteen plint
        } else if (y > uRoof - .05) {             // glazen kroon (skylobby loopt door boven het dak)
          float m2 = 1. - smoothstep(.04, .04 + aa, fract(u / 1.5)) * (1. - smoothstep(.96 - aa, .96, fract(u / 1.5)));
          col = mix(vec3(.10, .13, .15), SILV, m2); mRough = mix(.03, .3, m2); mMetal = mix(.1, .8, m2); mGlass = 1. - m2;
          mEmis = vec3(1., .93, .8) * .55 * uNight * (1. - m2);
        } else if (h < 7.2) {                     // plint: natuursteen met hoge glazen pui
          float fb = fract(u / 3.6); float gl = step(.14, fb) * step(fb, .86) * step(.35, h) * step(h, 6.9);
          col = mix(ANTH * .95, vec3(.03, .04, .05), gl); mRough = mix(.68, .05, gl); mMetal = 0.; mGlass = gl;
          mEmis = vec3(1., .9, .75) * .7 * uNight * gl;
        } else {
          float fl = floor(h / uFH), fy = fract(h / uFH), af = max(fwidth(h / uFH), 1e-3);
          float t = clamp(h / (uRoof - uG), 0., 1.);
          float tone = floor(t * 21.) / 20. + (mtH(vec2(bay, fl)) - .5) * .035;
          vec3 alu = mix(ANTH, SILV, clamp(tone, 0., 1.));
          float sp = 1. - smoothstep(.31 - af, .31 + af, fy);            // borstwering (1,1 m)
          float panel = max(sp, mull);
          float lit = step(mtH(vec2(bay * .37 + 3., fl)), .36) * step(.36, fy);
          col = mix(vec3(.018, .024, .03), alu, panel);
          mRough = mix(.05, .34, panel); mMetal = mix(.0, .85, panel); mGlass = 1. - panel;
          mEmis = vec3(1., .92, .78) * (.5 + .5 * mtH(vec2(fl, bay))) * .75 * uNight * lit * (1. - panel);
        }
        diffuseColor.rgb = col;
      }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mMetal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += mEmis;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= 1. + mGlass * 1.4;');
  };
  m.customProgramCacheKey = () => 'maastoren-facade';
  return m;
}

function shell(RW) {
  const O = DATA.origin, W = DATA.walls, R = DATA.roofs;
  const g = new THREE.BufferGeometry(), n = W.pos.length / 3;
  const pos = new Float32Array(W.pos.length);
  for (let i = 0; i < n; i++) { pos[i * 3] = W.pos[i * 3] + O[0]; pos[i * 3 + 1] = W.pos[i * 3 + 1]; pos[i * 3 + 2] = W.pos[i * 3 + 2] + O[1]; }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('fac', new THREE.BufferAttribute(new Float32Array(W.uv), 2));
  g.setAttribute('ftop', new THREE.BufferAttribute(new Float32Array(W.top), 1));
  g.computeVertexNormals();
  const walls = new THREE.Mesh(g, facadeMaterial());
  const gr = new THREE.BufferGeometry(), nr = R.pos.length / 3, rp = new Float32Array(R.pos.length), ruv = new Float32Array(nr * 2);
  for (let i = 0; i < nr; i++) {
    rp[i * 3] = R.pos[i * 3] + O[0]; rp[i * 3 + 1] = R.pos[i * 3 + 1]; rp[i * 3 + 2] = R.pos[i * 3 + 2] + O[1];
    ruv[i * 2] = rp[i * 3] / 4; ruv[i * 2 + 1] = rp[i * 3 + 2] / 4;
  }
  gr.setAttribute('position', new THREE.BufferAttribute(rp, 3)); gr.setAttribute('uv', new THREE.BufferAttribute(ruv, 2));
  gr.computeVertexNormals();
  const roofs = new THREE.Mesh(gr, M.roof);
  for (const o of [walls, roofs]) { o.castShadow = true; o.receiveShadow = true; o.matrixAutoUpdate = false; }
  mtInfo.tris += (n + nr) / 3;
  return [walls, roofs];
}

/* ---------------- helpers per unit (lokaal u langs de voorgevel, v naar binnen) ---------------- */
function frameOf(Ui) {
  const f0 = Ui.floor, yaw = Ui.yaw;
  const W = (u, v) => boxWorld(Ui, u, v);
  return {
    f0, yaw, W,
    box: (P, mat, u, y, v, su, sy, sv, uvm = 0, dyaw = 0) => { const [x, z] = W(u, v); P.box(mat, x, f0 + y, z, su, sy, sv, yaw + dyaw, uvm); },
    cyl: (P, mat, u, y, v, r0, r1, h, seg = 16) => { const [x, z] = W(u, v); P.cyl(mat, x, f0 + y, z, r0, r1, h, seg); },
    geo: (P, mat, geo, u, y, v, dyaw = 0, rx = 0, rz = 0) => { const [x, z] = W(u, v); P.add(mat, geo, x, f0 + y, z, yaw + dyaw, rx, rz); },
    // instancing-item; face: richting waarin de voorkant van het model (+z) wijst: '+v','-v','+u','-u' of hoek
    at: (u, v, face = '+v', k = 1, y = 0) => {
      const [x, z] = W(u, v), a = typeof face === 'number' ? face : {'+v': 0, '-v': Math.PI, '+u': Math.PI / 2, '-u': -Math.PI / 2}[face];
      return [x, f0 + y, z, yaw + a, k];
    },
  };
}
// glazen gevel met stijlen (bay) en regels (rails = hoogtes) langs een zijde van de unit
function glazing(F, P, Pg, m, {from, to, side, H, bay = 1.6, rails = []}) {
  // side: '-v' (voorgevel), '+u', '-u'; from/to langs de gevel
  const L = to - from, n = Math.max(1, Math.round(L / bay)), b = L / n;
  for (let i = 0; i <= n; i++) {
    const s = from + i * b;
    if (side === '-v') F.box(P, m.blackSteel, s, H / 2, -F.hd, .06, H, .12);
    else F.box(P, m.blackSteel, F.su * F.hw, H / 2, s, .12, H, .06);
  }
  for (const y of [0.02, ...rails, H - .03]) {
    if (side === '-v') F.box(P, m.blackSteel, (from + to) / 2, y, -F.hd, L, .06, .12);
    else F.box(P, m.blackSteel, F.su * F.hw, y, (from + to) / 2, .12, .06, L);
  }
  if (side === '-v') F.box(Pg, m.glass, (from + to) / 2, H / 2, -F.hd, L, H, .02);
  else F.box(Pg, m.glass, F.su * F.hw, H / 2, (from + to) / 2, .02, H, L);
}
function withSide(F, Ui, su) { return Object.assign(Object.create(F), {hw: Ui.hw, hd: Ui.hd, su}); }

/* ---------------- procedurele meubels ---------------- */
function bed(F, P, m, u, v, face, w = 1.8, l = 2.1) {
  // bed langs u (hoofdeinde aan face '-u' of '+u'): onderstel, matras, dekbed, kussens, hoofdbord
  const d = face === '+u' ? 1 : -1, cu = u;
  F.box(P, m.walnut, cu, .18, v, l, .3, w);
  F.box(P, m.linen, cu, .43, v, l - .04, .22, w - .06, .5);
  F.box(P, m.duvet, cu - d * .25, .56, v, l - .55, .06, w + .02);
  for (const s of [-1, 1]) F.box(P, m.linen, cu + d * (l / 2 - .32), .62, v + s * w / 4, .35, .16, w / 2 - .12);
  F.box(P, m.leather, cu + d * (l / 2 + .05), .62, v, .12, 1.2, w + .3);
}
function kitchenRun(F, P, m, u0, u1, vWall, {tall = 0, upper = true} = {}) {
  // onderkasten langs de wand v = vWall (voorkant naar −v), marmeren blad + achterwand, optioneel hoge kast (oven/koelkast)
  const L = u1 - u0, cu = (u0 + u1) / 2, dv = vWall - .33;
  F.box(P, m.cabinet, cu, .44, dv, L, .88, .62);
  F.box(P, m.marble, cu, .9, dv - .02, L + .02, .04, .66, .9);
  F.box(P, m.marble, cu, 1.25, vWall - .02, L, .66, .02, .9);
  for (let u = u0 + .6; u < u1; u += .6) F.box(P, m.blackSteel, u - .3, .7, dv - .32, .25, .015, .015);
  // spoelbak (staal) en inductiekookplaat
  F.box(P, m.steel, cu - L * .25, .93, dv, .7, .02, .42); F.box(P, m.gloss, cu + L * .22, .925, dv, .72, .01, .5);
  F.cyl(P, m.steel, cu - L * .25, 1.1, dv + .22, .015, .015, .35, 8);
  if (upper) F.box(P, m.walnut, cu, 2.05, vWall - .18, L, .05, .34);
  if (tall) F.box(P, m.cabinet, tall, 1.15, vWall - .33, .7, 2.3, .64);
  if (tall) F.box(P, m.gloss, tall, 1.2, vWall - .66, .6, .55, .02);
}
function grandPiano(F, P, m, u, v, face) {
  // vleugel: klavier aan de voorkant (+z lokaal), kast naar achteren; face = richting van het klavier
  const a = {'+v': 0, '-v': Math.PI, '+u': Math.PI / 2, '-u': -Math.PI / 2}[face], wy = F.yaw + a, c = Math.cos(wy), sn = Math.sin(wy);
  const [x0, z0] = F.W(u, v), at = (dx, dz) => [x0 + dx * c + dz * sn, z0 - dx * sn + dz * c];
  const s = new THREE.Shape();
  s.moveTo(-.75, 0); s.lineTo(.75, 0); s.lineTo(.75, .55);
  s.bezierCurveTo(.75, 1.2, .2, 1.1, .1, 1.5); s.bezierCurveTo(0, 1.95, -.4, 2.05, -.75, 1.9); s.lineTo(-.75, 0);
  const body = new THREE.ExtrudeGeometry(s, {depth: .3, bevelEnabled: true, bevelSize: .02, bevelThickness: .02, bevelSegments: 2, curveSegments: 18});
  body.rotateX(-Math.PI / 2);
  P.add(m.gloss, body, x0, F.f0 + .66, z0, wy);
  const lid = new THREE.ExtrudeGeometry(s, {depth: .02, bevelEnabled: false, curveSegments: 18}); lid.rotateX(-Math.PI / 2);
  P.add(m.gloss, lid, ...(() => { const [x, z] = at(0, -.05); return [x, F.f0 + 1.05, z]; })(), wy, -.5);
  for (const [dx, dz] of [[-.62, -.2], [.62, -.2], [-.4, -1.7]]) { const [x, z] = at(dx, dz); P.cyl(m.gloss, x, F.f0 + .33, z, .05, .04, .66, 10); }
  { const [x, z] = at(0, .12); P.box(m.white, x, F.f0 + .76, z, 1.25, .04, .16, wy); P.box(m.gloss, x, F.f0 + .72, z, 1.4, .1, .24, wy); }
  { const [x, z] = at(0, -.08); P.box(m.gloss, x, F.f0 + 1.05, z, 1.2, .25, .03, wy); }
  { const [x, z] = at(0, -1.0); P.box(m.brass, x, F.f0 + .12, z, .3, .04, .08, wy); }
}
function tub(F, P, m, u, v) {
  const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(.36 + Math.sin(t * Math.PI / 2) * .06 - (t < .1 ? .08 * (1 - t / .1) : 0), t * .6)); }
  const g = new THREE.LatheGeometry(pts, 28); g.scale(1, 1, 2.3);
  F.geo(P, m.white, g, u, 0, v);
  F.cyl(P, m.water, u, .5, v, .33, .33, .02, 24);
}
function pendant(F, P, m, u, v, y, drop) {
  F.cyl(P, m.blackSteel, u, y - drop / 2, v, .006, .006, drop, 4);
  F.cyl(P, m.blackSteel, u, y - drop - .1, v, .05, .22, .2, 18);
  F.cyl(P, m.lamp, u, y - drop - .205, v, .2, .2, .01, 18);
}
function plant(F, P, m, u, v, h = 1.5) {
  F.cyl(P, m.wallDark, u, .25, v, .26, .2, .5, 14);
  const g = new THREE.IcosahedronGeometry(.45, 1); g.scale(1, h / .9, 1);
  F.geo(P, m.plant, g, u, .5 + h / 2, v);
}
function art(F, P, m, i, u, y, v, w, h, side) {
  if (side === '+v' || side === '-v') { F.box(P, m.blackSteel, u, y, v, w + .06, h + .06, .03); F.box(P, m.art[i % 4], u, y, v + (side === '+v' ? .02 : -.02), w, h, .01); }
  else { F.box(P, m.blackSteel, u, y, v, .03, h + .06, w + .06); F.box(P, m.art[i % 4], u + (side === '+u' ? .02 : -.02), y, v, .01, h, w); }
}
function liftDoor(F, P, m, u, vWall, H = 2.4) {
  F.box(P, m.steel, u, H / 2 + .1, vWall - .03, 1.5, H + .2, .06);
  F.box(P, m.liftDoor, u - .28, H / 2, vWall - .07, .54, H, .03);
  F.box(P, m.liftDoor, u + .28, H / 2, vWall - .07, .54, H, .03);
  F.box(P, m.led, u, H + .35, vWall - .07, .5, .08, .02);
  F.box(P, m.steel, u + 1.0, 1.15, vWall - .06, .1, .22, .03);
}

/* ---------------- lobby ---------------- */
function buildLobby(group, RW, md) {
  const Ui = UNITS.lobby, F = frameOf(Ui), m = M, P = new Parts(), Pg = new Parts(), H = Ui.ceilH, {hw, hd} = Ui;
  // vloer (licht natuursteen), wanden, houten lamellenplafond
  F.box(P, m.stoneLight, 0, -.06, 0, hw * 2 + .7, .12, hd * 2 + .7, 1.2);
  F.box(P, m.ceiling, 0, H + .1, 0, hw * 2 + .7, .2, hd * 2 + .7);
  for (let u = -hw + .15; u < hw; u += .3) F.box(P, m.slats, u, H - .08, 0, .08, .16, hd * 2 + .4);
  // gevels: glas waar de lobby aan buiten grenst (2 lagen hoog), elders natuursteen
  const ext = (u, v) => { const [x, z] = F.W(u, v); return !inZones(x, z, ZONES); };
  const Fs = withSide(F, Ui, 0);
  // voorgevel met entree (schuifdeuren open)
  const dw = Ui.door.w / 2;
  for (const [a, b] of [[-hw - .35, -dw], [dw, hw + .35]]) glazing(Fs, P, Pg, m, {from: a, to: b, side: '-v', H, bay: 1.8, rails: [3.6]});
  F.box(P, m.stone, 0, H + .35, -hd, hw * 2 + .8, .7, .3);                 // natuurstenen latei
  F.box(P, m.blackSteel, 0, 3.0, -hd, dw * 2, .25, .2);                    // kozijn boven de deur
  F.box(Pg, m.glass, 0, 5.1, -hd, dw * 2, 4.2, .02);                        // bovenlicht
  for (const s of [-1, 1]) F.box(Pg, m.glass, s * (dw + .55), 1.45, -hd + .15, 1.1, 2.85, .02); // opengeschoven deurvleugels
  for (const s of [-1, 1]) {
    const su = s, Fz = withSide(F, Ui, su);
    let v0 = -hd - .35;
    const step = 1.8;
    for (let v = -hd - .35; v < hd + .35 - .01; v += step) {
      const v1 = Math.min(hd + .35, v + step), out = ext(s * (hw + 1.6), (v + v1) / 2);
      if (out) glazing(Fz, P, Pg, m, {from: v, to: v1, side: s > 0 ? '+u' : '-u', H, bay: 1.8, rails: [3.6]});
      else F.box(P, m.stone, s * (hw + .15), H / 2, (v + v1) / 2, .3, H, v1 - v);
      v0 = v1;
    }
    void v0;
    F.box(P, m.stone, s * (hw + .15), H + .35, 0, .3, .7, hd * 2 + .7);
  }
  // achterwand: donkere natuursteen met vier liften en het hoogtebord
  F.box(P, m.wallDark, 0, H / 2, hd + .1, hw * 2 + .7, H, .2);
  for (const u of Ui.liftDoors) liftDoor(F, P, m, u, hd);
  F.box(P, m.plaque, 0, 4.6, hd - .02, 3.4, 1.7, .02);
  // receptie: lange balie met marmeren blad en eikenhouten front
  F.box(P, m.slats, 0, .55, 1.6, 5.6, 1.1, .9, 1);
  F.box(P, m.marble, 0, 1.12, 1.55, 5.8, .05, 1.05, 1.2);
  F.box(P, m.led, 0, .06, 1.12, 5.4, .03, .02);
  for (const u of [-1.4, 1.4]) { F.box(P, m.gloss, u, 1.38, 1.85, .55, .34, .03); F.box(P, m.blackSteel, u, 1.18, 1.85, .05, .14, .05); }
  // poortjes voor de liften
  for (const u of [-4.5, -2.6, -.9, .9, 2.6, 4.5]) { F.box(P, m.steel, u, .5, 9.4, .16, 1.0, 1.1); F.box(Pg, m.glass, u + .3, .75, 9.4, .02, .7, .8); }
  // zitgroepen op kleden, planten, kunst
  for (const s of [-1, 1]) {
    const cu = s * 3.4, cv = -6.2;
    F.box(P, m.rugB, cu, .01, cv, 3.6, .02, 3.0);
    instances(group, md.sofa_03, [F.at(cu, cv + 1.1, '-v', 1)]);
    instances(group, md.modern_arm_chair_01, [F.at(cu - 1.3, cv - 1.0, '+v', 1), F.at(cu + 1.3, cv - 1.0, '+v', 1)].map(it => (it[3] += s * .35, it)));
    instances(group, md.coffee_table_round_01, [F.at(cu, cv, '+v', .75)]);
    instances(group, md.brass_vase_01, [F.at(cu + .2, cv, '+v', .6, .37)]);
    plant(F, P, m, s * (hw - .8), -hd + 1.2, 2.2); plant(F, P, m, s * (hw - .8), 7.8, 1.8);
    art(F, P, m, s > 0 ? 0 : 2, s * (hw + .02), 3.9, 3.5, 3.0, 2.0, s > 0 ? '-u' : '+u');
  }
  // hanglampen boven de zitgroepen
  for (const s of [-1, 1]) for (const dv of [-1, 1]) pendant(F, P, m, s * 3.4 + dv * .7, H, -6.2, 2.4);
  P.build(group); Pg.build(group, {shadow: false});
  // buiten: geometrische glasluifel boven de entree, naambord, plantenbakken, banken, vlaggen, fietsenrekken, paaltjes
  buildEntrance(group, RW, F, Ui, md);
}
function buildEntrance(group, RW, F, Ui, md) {
  const m = M, P = new Parts(), Pg = new Parts(), hd = Ui.hd;
  const gy = (u, v) => { const [x, z] = F.W(u, v); return Math.max(RW.groundAt(x, z) - F.f0, 0); };   // op het voorplein
  // luifel: gevouwen glasplaat (twee hellende vlakken) op stalen liggers, 4,8 m hoog, 4,5 m uitstekend
  const y0 = 4.9, D = 4.6, Wd = 9.0;
  const tri = (a, b, c, mat, PP) => { const g = new THREE.BufferGeometry(); const pts = [a, b, c].flatMap(([u, y, v]) => { const [x, z] = F.W(u, v); return [x, F.f0 + y, z]; }); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2)); g.computeVertexNormals(); PP.add(mat, g, 0, 0, 0); };
  const A = [-Wd / 2, y0, -hd - .3], B = [Wd / 2, y0, -hd - .3], C = [Wd / 2 + .6, y0 + .55, -hd - D], Dd = [-Wd / 2 - .9, y0 + .25, -hd - D + .6], E = [.8, y0 - .35, -hd - D - .4];
  tri(A, B, E, m.glassCanopy, Pg); tri(B, C, E, m.glassCanopy, Pg); tri(A, E, Dd, m.glassCanopy, Pg);
  const beam = (p, q) => { const [x0, z0] = F.W(p[0], p[2]), [x1, z1] = F.W(q[0], q[2]), L = Math.hypot(x1 - x0, z1 - z0, q[1] - p[1]);
    const g = new THREE.BoxGeometry(.12, .12, L); g.lookAt(new THREE.Vector3(x1 - x0, q[1] - p[1], z1 - z0)); P.add(m.blackSteel, g, (x0 + x1) / 2, F.f0 + (p[1] + q[1]) / 2, (z0 + z1) / 2); };
  for (const [p, q] of [[A, B], [B, C], [C, E], [E, Dd], [Dd, A], [A, E], [B, E]]) beam(p, q);
  for (const p of [C, Dd]) { const g0 = gy(p[0], p[2]); F.cyl(P, m.blackSteel, p[0], (g0 + p[1]) / 2, p[2], .09, .09, p[1] - g0, 12); }
  // voorplein: natuurstenen kadeplateau op lobbyvloer-hoogte, met een kademuur tot onder het water
  { const w = PLAZA.u1 - PLAZA.u0, d = PLAZA.v1 - PLAZA.v0, H = 4.5, S = m.plaza.userData.tileSize || 2.4;
    F.box(P, m.plaza, (PLAZA.u0 + PLAZA.u1) / 2, -H / 2 - .01, (PLAZA.v0 + PLAZA.v1) / 2, w, H, d, S); }
  // naambord (lage natuurstenen sokkel met letters) links van de entree
  { const u = -7.5, v = -hd - 5.5, g0 = gy(u, v); F.box(P, m.stone, u, g0 + .55, v, 5.2, 1.1, .7); F.box(P, m.sign, u, g0 + .62, v - .36, 4.9, .6, .01); F.box(P, m.addr, u + 1.6, g0 + .18, v - .36, 1.4, .3, .01); }
  // vlaggenmasten (stadsvlag), plantenbakken, banken, paaltjes, fietsenrekken
  for (let k = 0; k < 3; k++) {
    const u = 6.2 + k * 1.6, v = -hd - 6.5, g0 = gy(u, v);
    F.cyl(P, m.steel, u, g0 + 4.5, v, .05, .07, 9, 10);
    F.box(P, m.flag, u + .62, g0 + 8.1, v, 1.2, 1.6, .01, 0, Math.PI / 2 * 0);
  }
  const planters = [], benches = [], shrubs = [];
  for (const s of [-1, 1]) for (const dv of [2.5, 9.5]) {
    const u = s * 6.5, v = -hd - dv, g0 = gy(u, v); if (!isFinite(g0)) continue;
    F.box(P, m.stone, u, g0 + .3, v, 2.4, .6, 1.2); F.box(P, m.plant, u, g0 + .66, v, 2.2, .14, 1.0);
    const [x, z] = F.W(u, v); shrubs.push([x - .5, F.f0 + g0 + .6, z, 0, .9], [x + .5, F.f0 + g0 + .6, z, 1, .8]);
    benches.push(F.at(u - s * 1.9, v, s > 0 ? '-u' : '+u', 1, g0));
  }
  void planters;
  instances(group, md.shrub, shrubs, 1.0);
  instances(group, RW.models?.bench, benches, null);
  for (let k = -3; k <= 3; k++) { const u = k * 1.4, v = -hd - 8.2, g0 = gy(u, v); if (Math.abs(k) < 1) continue; F.cyl(P, m.wallDark, u, g0 + .45, v, .08, .1, .9, 10); F.cyl(P, m.steel, u, g0 + .9, v, .1, .1, .04, 10); }
  for (let k = 0; k < 6; k++) { const u = 9.5 + (k % 3) * .8, v = -hd - 2.2 - Math.floor(k / 3) * 2.4, g0 = gy(u, v); const g = new THREE.TorusGeometry(.38, .025, 6, 18, Math.PI); F.geo(P, m.steel, g, u, g0, v, Math.PI / 2); }
  P.build(group); Pg.build(group, {shadow: false});
}

/* ---------------- Rivierstudio (40e verdieping) ---------------- */
function buildStudio(group, RW, md) {
  const Ui = UNITS.studio, F = frameOf(Ui), m = M, P = new Parts(), Pg = new Parts(), {hw, hd} = Ui, H = Ui.ceilH;
  F.box(P, m.oak, 0, -.05, 0, hw * 2, .1, hd * 2, 2);
  F.box(P, m.ceiling, 0, H + .05, 0, hw * 2, .1, hd * 2);
  F.box(P, m.wall, -hw - .06, H / 2, 0, .12, H, hd * 2);           // west: binnenwand
  F.box(P, m.wall, 0, H / 2, hd + .06, hw * 2, H, .12);            // achter: kern
  liftDoor(F, P, m, Ui.lift.u, hd, 2.3);
  // gevels: voorgevel (noordoost, Maas) en oostgevel
  glazing(withSide(F, Ui, 0), P, Pg, m, {from: -hw, to: hw, side: '-v', H, bay: 1.8, rails: [.08]});
  glazing(withSide(F, Ui, 1), P, Pg, m, {from: -hd, to: hd, side: '+u', H, bay: 1.75, rails: [.08]});
  F.box(P, m.led, 0, H - .04, -hd + .12, hw * 2, .02, .05);       // lichtlijn langs het raam
  // badkamer
  F.box(P, m.wall, (-hw - 3.6) / 2, H / 2, .4, hw - 3.6, H, .1);
  F.box(P, m.wall, -3.6, H / 2, .65, .1, H, .5); F.box(P, m.wall, -3.6, H / 2, 2.7, .1, H, 1.6); F.box(P, m.wall, -3.6, 2.6, 1.4, .1, .8, 1.0);
  F.box(P, m.marble, (-hw - 3.6) / 2, .01, 1.95, hw - 3.6 - .1, .02, 3.0, 1);
  F.box(Pg, m.glass, -5.4, 1.1, 1.6, .02, 2.2, 1.3); F.cyl(P, m.steel, -6.5, 2.15, 2.9, .12, .12, .02, 16);   // douche
  F.box(P, m.white, -4.2, .42, 3.2, .4, .4, .55); F.box(P, m.white, -4.2, .8, 3.4, .38, .45, .15);           // toilet
  F.box(P, m.marble, -6.55, .85, 1.0, .5, .06, 1.0); F.box(P, m.white, -6.55, .9, 1.0, .36, .1, .5); F.box(P, m.gloss, -6.84, 1.5, 1.0, .02, .8, .9);
  // slaaphoek
  bed(F, P, m, -5.8, -1.7, '-u', 1.6, 2.1);
  art(F, P, m, 1, -hw + .02, 1.7, -1.7, 1.5, 1.0, '+u');
  instances(group, md.side_table_01, [F.at(-6.5, -.45, '+u', .8)]);
  instances(group, md.ceramic_vase_01, [F.at(-6.5, -.45, '+u', .7, .44)]);
  F.box(P, m.rugA, -4.6, .012, -1.7, 1.4, .02, 2.4);
  // keuken langs de kern + bar
  kitchenRun(F, P, m, -3.3, 1.7, hd, {tall: 1.35});
  F.box(P, m.walnut, -.8, .5, 1.33, 2.2, 1.0, .55, 1); F.box(P, m.marble, -.8, 1.03, 1.3, 2.35, .04, .7, .9);
  instances(group, md.bar_chair_round_01, [F.at(-1.5, .7, '+v', 1), F.at(-.1, .7, '+v', 1)]);
  // woonhoek aan het raam
  F.box(P, m.rugB, 3.6, .012, -1.2, 3.0, .02, 2.2);
  instances(group, md.sofa_02, [F.at(3.6, .25, '-v', 1)]);
  instances(group, md.mid_century_lounge_chair, [F.at(5.6, -1.9, '-u', 1)].map(it => (it[3] += .5, it)));
  instances(group, md.modern_coffee_table_01, [F.at(3.6, -1.15, '+v', 1)]);
  instances(group, md.throw_pillows_01, [F.at(3.6, .3, '-v', .9, .35)]);
  instances(group, md.side_table_tall_01, [F.at(.2, -2.7, '+v', 1)]);
  instances(group, md.gallinera_chair, [F.at(-.5, -2.7, '+u', .95), F.at(.9, -2.7, '-u', .95)]);
  instances(group, md.concrete_cat_statue, [F.at(.2, -2.7, '-v', 1, .76)]);
  plant(F, P, m, 6.3, 2.9, 1.4);
  for (const [u, v] of [[-1, 1.3], [3.6, -1]]) pendant(F, P, m, u, v, H, .9);
  P.build(group); Pg.build(group, {shadow: false});
}

/* ---------------- Maas Penthouse (42e–43e verdieping) ---------------- */
function buildPenthouse(group, RW, md) {
  const Ui = UNITS.penthouse, F = frameOf(Ui), m = M, P = new Parts(), Pg = new Parts(), {hw, hd} = Ui, H = Ui.ceilH, PV = Ui.privV, PH = Ui.privCeil;
  F.box(P, m.oak, 0, -.05, 0, hw * 2, .1, hd * 2, 2.4);
  F.box(P, m.ceiling, 0, H + .05, 0, hw * 2, .1, hd * 2);
  F.box(P, m.wall, 0, H / 2, hd + .06, hw * 2, H, .12);                                   // kern
  // galerij boven de privévertrekken (verlaagd plafond, glazen balustrade, ledlijn)
  F.box(P, m.ceiling, 0, PH + .1, (PV + hd) / 2, hw * 2, .2, hd - PV);
  F.box(P, m.walnut, 0, PH + .26, (PV + hd) / 2, hw * 2, .1, hd - PV, 1.5);
  F.box(Pg, m.glass, 0, PH + .8, PV + .05, hw * 2, 1.0, .02); F.box(P, m.steel, 0, PH + 1.3, PV + .05, hw * 2, .04, .05);
  F.box(P, m.led, 0, PH - .02, PV + .08, hw * 2, .02, .04);
  instances(group, md.steel_frame_shelves_03, [F.at(-3.2, hd - .4, '-v', 1, PH + .3), F.at(3.2, hd - .4, '-v', 1, PH + .3)]);
  instances(group, md.mid_century_lounge_chair, [F.at(-1.2, PV + 1.6, '-v', 1, PH + .3)]);
  // gevels: voorgevel + beide langsgevels over de volle hoogte (regel op de galerijhoogte)
  glazing(withSide(F, Ui, 0), P, Pg, m, {from: -hw, to: hw, side: '-v', H, bay: 1.6, rails: [PH + .2]});
  for (const s of [-1, 1]) glazing(withSide(F, Ui, s), P, Pg, m, {from: -hd, to: hd, side: s > 0 ? '+u' : '-u', H, bay: 1.6, rails: [PH + .2]});
  // binnenwanden (uit de plattegrond), met lambrisering; deuren als openingen
  for (const [u0, v0, u1, v1] of Ui.walls) {
    const L = Math.hypot(u1 - u0, v1 - v0), cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
    if (Math.abs(v1 - v0) < .01) F.box(P, m.wall, cu, PH / 2, cv, L, PH, .12); else F.box(P, m.wall, cu, PH / 2, cv, .12, PH, L);
  }
  // deurkozijnen (zwart staal) boven de openingen
  for (const [u, v0, v1] of [[-.9, 9.0, 10.2], [.9, 5.2, 6.3], [.9, 10.6, 11.7]]) F.box(P, m.blackSteel, u, 2.3, (v0 + v1) / 2, .16, .08, v1 - v0);
  F.box(P, m.wall, -.9, (2.34 + PH) / 2, 9.6, .12, PH - 2.34, 1.2); F.box(P, m.wall, .9, (2.34 + PH) / 2, 5.75, .12, PH - 2.34, 1.1); F.box(P, m.wall, .9, (2.34 + PH) / 2, 11.15, .12, PH - 2.34, 1.1);
  liftDoor(F, P, m, Ui.lift.u, hd, 2.35);
  // ---- woonkamer (vide) ----
  F.box(P, m.rugA, -1.0, .012, -8.4, 5.4, .02, 4.4);
  instances(group, md.sofa_03, [F.at(-1.0, -6.3, '-v', 1)]);
  instances(group, md.throw_pillows_01, [F.at(-1.6, -6.25, '-v', 1, .42), F.at(-.2, -6.25, '-v', .9, .42)]);
  instances(group, md.sofa_02, [F.at(-4.3, -8.6, '+u', 1)]);
  instances(group, md.mid_century_lounge_chair, [F.at(2.0, -9.4, '-u', 1), F.at(2.0, -7.5, '-u', 1)].map((it, i) => (it[3] += i ? .3 : -.3, it)));
  instances(group, md.ottoman_01, [F.at(2.6, -8.45, '-u', .7)]);
  instances(group, md.modern_coffee_table_02, [F.at(-1.0, -8.4, '+v', 1)]);
  instances(group, md.side_table_01, [F.at(-3.0, -6.3, '+v', 1), F.at(1.0, -6.3, '+v', 1)]);
  instances(group, md.ceramic_vase_01, [F.at(-3.0, -6.3, '+v', 1, .55)]);
  instances(group, md.marble_bust_01, [F.at(1.0, -6.3, '-v', 1, .55)]);
  instances(group, md.brass_vase_01, [F.at(-1.3, -8.4, '+v', .7, .37)]);
  grandPiano(F, P, m, 3.7, -11.0, '-u');
  instances(group, md.ottoman_01, [F.at(3.0, -11.0, '+u', .55)]);
  // hangende ronde haard
  F.cyl(P, m.blackSteel, -4.6, (H + 2.3) / 2 + .4, -11.4, .09, .09, H - 2.3 - .6, 10);
  F.cyl(P, m.blackSteel, -4.6, 1.55, -11.4, .14, .55, .7, 24); F.cyl(P, m.blackSteel, -4.6, .9, -11.4, .55, .42, .4, 24);
  F.cyl(P, m.flame, -4.6, 1.12, -11.4, .3, .38, .18, 18);
  // dressoir + groot kunstwerk tegen de slaapkamerwand
  instances(group, md.modern_wooden_cabinet, [F.at(-3.6, PV - .3, '-v', 1)]);
  art(F, P, m, 3, -3.6, 2.0, PV - .07, 2.6, 1.6, '-v');
  plant(F, P, m, -hw + .7, -hd + .8, 2.2); plant(F, P, m, hw - .7, -2.0, 1.8); plant(F, P, m, -hw + .7, -3.2, 1.6);
  instances(group, md.potted_plant_04, [F.at(-1.0, -8.0, '+v', 1.4, .37)]);
  // ---- keuken & eetkamer ----
  kitchenRun(F, P, m, 1.05, 6.3, PV - .02, {tall: 5.75});
  F.box(P, m.walnut, 3.7, .45, 1.1, 3.4, .9, 1.0, 1);
  F.box(P, m.marble, 3.7, .92, 1.1, 3.5, .06, 1.15, .9); F.box(P, m.marble, 2.0, .45, 1.1, .06, .9, 1.15, .9); F.box(P, m.marble, 5.42, .45, 1.1, .06, .9, 1.15, .9);
  instances(group, md.bar_chair_round_01, [2.6, 3.7, 4.8].map(u => F.at(u, .15, '+v', 1)));
  instances(group, md.round_wooden_table_01, [F.at(-3.3, .5, '+v', 1, 0)]);
  instances(group, md.dining_chair_02, [0, 1, 2, 3, 4, 5].map(i => { const a = i / 6 * Math.PI * 2; const it = F.at(-3.3 + Math.sin(a) * 1.05, .5 + Math.cos(a) * 1.05, 0); it[3] = F.yaw + a + Math.PI; return it; }));
  for (const du of [-.5, .5]) pendant(F, P, m, -3.3 + du, .5, H, 3.9);
  for (const u of [2.7, 4.7]) pendant(F, P, m, u, 1.1, H, 4.3);
  // ---- master suite ----
  bed(F, P, m, -2.05, 6.8, '+u', 1.8, 2.1);
  instances(group, md.side_table_01, [F.at(-1.4, 5.5, '-u', .9), F.at(-1.4, 8.1, '-u', .9)]);
  instances(group, md.ceramic_vase_01, [F.at(-1.4, 8.1, '-u', .6, .5)]);
  instances(group, md.modern_arm_chair_01, [F.at(-5.4, 4.9, '+v', 1)].map(it => (it[3] += .6, it)));
  F.box(P, m.rugB, -3.3, .012, 6.8, 2.6, .02, 3.2);
  art(F, P, m, 0, -.98, 1.75, 6.8, 2.0, 1.1, '-u');
  F.box(P, m.walnut, -3.6, 1.2, 12.75, 5.3, 2.4, .6, 1);  // inloopkast: kastwand
  F.box(P, m.walnut, -5.95, 1.2, 11.8, .6, 2.4, 2.4, 1);
  F.box(P, m.leather, -3.5, .23, 11.7, 1.2, .45, .6);
  // ---- werkkamer ----
  F.box(P, m.walnut, 3.1, .74, 8.0, 2.2, .05, .85, 1); for (const s of [-1, 1]) F.box(P, m.blackSteel, 3.1 + s * 1.05, .37, 8.0, .05, .72, .8);
  instances(group, md.gallinera_chair, [F.at(3.1, 7.25, '+v', 1)]);
  instances(group, md.classic_laptop, [F.at(3.1, 8.05, '-v', .6, .765)]);
  instances(group, md.desk_lamp_arm_01, [F.at(4.0, 8.15, '-v', 1, .765)]);
  F.box(P, m.gloss, 3.4, 1.6, PV + .09, 1.9, 1.07, .05); F.box(P, m.screen, 3.4, 1.6, PV + .12, 1.8, 1.0, .01);
  instances(group, md.sofa_02, [F.at(5.6, 6.3, '-u', .85)]);
  // ---- badkamer ----
  F.box(P, m.marble, 3.62, .012, 10.8, 5.4, .02, 4.55, 1.2);
  F.box(P, m.marble, 3.62, 1.3, 13.03, 5.4, 2.6, .02, 1.2);
  tub(F, P, m, 5.25, 10.85);
  F.box(P, m.walnut, 3.0, .6, 8.85, 3.2, .35, .55, 1); F.box(P, m.marble, 3.0, .8, 8.85, 3.25, .05, .6, .9);
  for (const du of [-.75, .75]) { F.cyl(P, m.white, 3.0 + du, .86, 8.85, .2, .17, .1, 20); F.cyl(P, m.steel, 3.0 + du, .98, 8.62, .012, .012, .22, 6); }
  F.box(P, m.gloss, 3.0, 1.75, 8.58, 3.0, 1.1, .02);
  F.box(Pg, m.glass, 1.8, 1.1, 12.0, .02, 2.2, 2.1); F.cyl(P, m.steel, 1.35, 2.2, 12.5, .15, .15, .02, 18);
  F.box(P, m.white, 3.4, .42, 12.75, .4, .4, .55);
  // ---- gang en lift ----
  art(F, P, m, 2, -.83, 1.6, 7.0, .02 + 1.2, 1.4, '+u'); art(F, P, m, 1, .83, 1.6, 8.0, 1.0, 1.2, '-u');
  F.box(P, m.walnut, 0, .4, 4.6, 1.2, .8, .35); instances(group, md.brass_vase_01, [F.at(0, 4.6, '+v', .8, .8)]);
  P.build(group); Pg.build(group, {shadow: false});
}

/* ---------------- bouwen ---------------- */
async function loadModels(RW) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), md = {...(RW.models || {})};
  await Promise.all(PROPS.map(async id => {
    try { md[id] = RW.extractModel(await loader.loadAsync(`${BASE}assets/prop/polyhaven/${id}/${id}.glb`)); mtInfo.models++; } catch (e) { console.warn('maastoren model', id, e.message); }
  }));
  return md;
}
export async function buildMaastoren(scene, RW) {
  if (!DATA || mtInfo.built) return mtInfo;
  mats(RW);
  const md = await loadModels(RW);
  groups.shell = new THREE.Group(); groups.shell.name = 'maastoren';
  for (const o of shell(RW)) groups.shell.add(o);
  scene.add(groups.shell);
  for (const [k, fn] of [['lobby', buildLobby], ['studio', buildStudio], ['penthouse', buildPenthouse]]) {
    const g = new THREE.Group(); g.name = 'maastoren.' + k;
    fn(g, RW, md);
    g.traverse(o => { if (o.isMesh) { o.matrixAutoUpdate = false; o.updateMatrix(); if (k !== 'lobby') o.receiveShadow = false; } });
    groups[k] = g; scene.add(g);
  }
  // nachtverlichting: materialen met nightEmissive
  mtInfo.built = true;
  return mtInfo;
}

/* ---------------- per frame ---------------- */
let night = -1;
export function setMaastorenNight(k) {
  U.uNight.value = k;
  if (!M || Math.abs(k - night) < .02) return;
  night = k;
  for (const mm of Object.values(M)) for (const x of Array.isArray(mm) ? mm : [mm]) if (x.userData?.nightEmissive !== undefined) x.emissiveIntensity = x.userData.nightEmissive * (.6 + k * 2.2);
  M.lamp.emissiveIntensity = .4 + k * 2.2; M.led.color.setHex(0xffe2b8).multiplyScalar(.7 + k * .6); M.plaque.emissiveIntensity = .12 + k * .6;
}
export function updateMaastoren(camera, playerPos) {
  if (!mtInfo.built) return;
  const cu = unitAt(camera.position.x, camera.position.z, camera.position.y), pu = playerPos ? unitAt(playerPos.x, playerPos.z, playerPos.y + .3) : null;
  const d = Math.hypot(camera.position.x - UNITS.lobby.cx, camera.position.z - UNITS.lobby.cz);
  groups.lobby.visible = d < 260 && camera.position.y < 60;
  groups.studio.visible = cu?.key === 'studio' || pu?.key === 'studio';
  groups.penthouse.visible = cu?.key === 'penthouse' || pu?.key === 'penthouse';
  mtInfo.unit = pu?.key || null;
}
/** Wat kan de speler hier doen? {unit, lift, bed} */
export function maastorenSpot(pos) {
  const y = pos.y + .2, Ui = unitAt(pos.x, pos.z, y);
  if (!Ui) return {unit: null, lift: false, bed: false};
  return {unit: Ui.key, property: Ui.property || null, lift: nearLift(Ui, pos.x, pos.z, y), bed: nearBed(Ui, pos.x, pos.z, y)};
}
