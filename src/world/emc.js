import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {STYLES,layoutWall,hash01,inside,wallFrame} from './facade.js';
import {loadEmcData,EMC_URL} from './emc-data.js';
import {mulberry32} from '../engine/random.js';
import {RW} from './realworld.js';

/* Erasmus MC — echte 3D BAG LoD 2.2-geometrie + parametrische gevels.
   Per gebouw (WorldRegistry-object, proc 'emc.building', props.pand = pand-id):
     • romp  : gevelvlakken met een gevel-shader (raster, glas, borstwering, betonreliëf, verwering, nachtverlichting)
     • detail: 3D-instances (ramen, borstweringen, stijlen, vinnen, dorpels) binnen `detailDistance` van de camera
     • dak   : dakvlak (PBR) + geïnstancede dakopbouwen (installaties)
   De fotomodel-driehoeken van 3D Rotterdam binnen de BAG-voetafdrukken worden bij het laden weggesneden (realworld.js). */
const TURL = import.meta.env.BASE_URL + 'textures/';
export const EMC_PROC = 'emc.building';
const U = {uNight: {value: 0}};               // gedeelde uniform: nacht 0..1
const built = new Set();                     // actieve gebouwen (voor update)
const texLoader = new THREE.TextureLoader();
const texCache = new Map();
function tex(name, suffix, srgb) {
  const k = name + suffix;
  if (texCache.has(k)) return texCache.get(k);
  const t = texLoader.load(`${TURL}${name}_${suffix}.webp`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(k, t); return t;
}
const signMats = new Set();
let signNightK = -99, signNightCount = -1;
export function setEmcNight(k) {
  U.uNight.value = k;
  if (Math.abs(k - signNightK) < .01 && signMats.size === signNightCount) return;
  signNightK = k; signNightCount = signMats.size;
  for (const m of signMats) m.emissiveIntensity = .15 + k * 1.3;
}

/* GLSL-hash identiek aan hash01() in facade.js (zodat ver/dichtbij dezelfde ramen verlichten) */
const GLSL_HASH = `
float emcHash(int a, int b, int c) {
  uint h = uint(a) * 374761393u + uint(b) * 668265263u + uint(c) * 2147483647u;
  h = (h ^ (h >> 13u)) * 1274126177u; h ^= h >> 16u;
  return float(h) / 4294967296.;
}
float emcN(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  float a=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5453), b=fract(sin(dot(i+vec2(1,0),vec2(127.1,311.7)))*43758.5453);
  float c=fract(sin(dot(i+vec2(0,1),vec2(127.1,311.7)))*43758.5453), d=fract(sin(dot(i+vec2(1,1),vec2(127.1,311.7)))*43758.5453);
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }`;

/** Rompmateriaal met gevelraster (zelfde regels als layoutWall): venster, borstwering, verwering, nacht. */
function shellMaterial(st, seed) {
  const m = new THREE.MeshStandardMaterial({color: st.wall, roughness: 1, metalness: 0, envMapIntensity: .75});
  if (st.tex) {
    m.map = tex(st.tex, 'diff', true); m.normalMap = tex(st.tex, 'nor', false);
    m.roughnessMap = m.aoMap = tex(st.tex, 'arm', false); m.aoMapIntensity = .7; m.normalScale = new THREE.Vector2(.8, .8);
  }
  const g = new THREE.Color(st.glass), pn = new THREE.Color(st.panel);
  m.userData.u = {
    uFloor: {value: st.floor}, uGround: {value: st.ground}, uSill: {value: st.sill}, uHead: {value: st.head}, uGSill: {value: st.gSill ?? st.sill}, uGHead: {value: st.gHead ?? st.head}, uOpenU: {value: st.openU},
    uGlass: {value: new THREE.Vector3(g.r, g.g, g.b)}, uGlassRough: {value: st.glassRough}, uLit: {value: st.lit}, uSeed: {value: seed | 0},
    uPanel: {value: new THREE.Vector3(pn.r, pn.g, pn.b)}
  };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, m.userData.u, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 fpar;\nvarying vec4 vFpar;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFpar = fpar;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec4 vFpar;
uniform float uFloor, uGround, uSill, uHead, uGSill, uGHead, uOpenU, uGlassRough, uLit, uNight; uniform int uSeed; uniform vec3 uGlass, uPanel;
float eWin = 0.; float eLit = 0.;
${GLSL_HASH}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      if (vFpar.w > .5 && uOpenU > .01) {
        float bay = vFpar.z, cu = vFpar.x / bay, fu = fract(cu), v = vFpar.y;
        float inG = step(v, uGround);
        float rowH = mix(uFloor, uGround, inG);
        float row = inG > .5 ? 0. : 1. + floor((v - uGround) / uFloor);
        float vin = inG > .5 ? v : v - uGround - (row - 1.) * uFloor;
        float sillV = min(inG > .5 ? uGSill : uSill, rowH * .4), wh = max(.2, rowH - sillV - (inG > .5 ? uGHead : uHead));
        float pu = max(fwidth(cu), 1e-4), pv = max(fwidth(vin), 1e-3), eU = .5 * uOpenU;
        float mu = smoothstep(.5 - eU - pu, .5 - eU + pu, fu) * (1. - smoothstep(.5 + eU - pu, .5 + eU + pu, fu));
        float mv = smoothstep(sillV - pv, sillV + pv, vin) * (1. - smoothstep(sillV + wh - pv, sillV + wh + pv, vin));
        eWin = mu * mv;
        float edge = min(min(fu - (.5 - eU), (.5 + eU) - fu) * bay, min(vin - sillV, sillV + wh - vin));
        vec3 gl = uGlass * mix(.55, 1., smoothstep(0., .22, edge));        // schaduw in de negge
        diffuseColor.rgb = mix(diffuseColor.rgb, gl, eWin);
        // verwering: regenstrepen onder dorpels/profielen, vuil bij de begane grond
        float streak = emcN(vec2(vFpar.x * 2.3, 3.)) * smoothstep(0., .6, sillV - vin + .6) * (1. - eWin);
        diffuseColor.rgb *= 1. - .10 * streak - .08 * (1. - smoothstep(0., 3., v));
        float lit = step(emcHash(uSeed, int(row), int(floor(cu))), uLit);
        eLit = eWin * lit;
      }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, uGlassRough, eWin);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, .5, eWin);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += eLit * uNight * vec3(1., .78, .5) * 1.5;');
  };
  m.customProgramCacheKey = () => 'emc-shell';
  return m;
}

/* ---------- geometrie: gevelvlakken ---------- */
function triangulateWall(uvRings) {
  const v = uvRings[0].map(p => new THREE.Vector2(p[0], p[1])), h = uvRings.slice(1).map(r => r.map(p => new THREE.Vector2(p[0], p[1])));
  try { return THREE.ShapeUtils.triangulateShape(v, h); } catch { return []; }
}
function shellGeometry(layouts, ground) {
  const pos = [], nor = [], uv = [], par = [], idx = [];
  for (const L of layouts) {
    const f = L.frame, uvr = L.rings, tris = triangulateWall(uvr), all = uvr.flat(), o = pos.length / 3;
    for (const [u, y] of all) {
      const w = f.toWorld(u, y);
      pos.push(w[0], w[1], w[2]); nor.push(f.nx, 0, f.nz); uv.push(u / 3, y / 3);
      par.push(u - L.grid.u0, y - ground, L.grid.bay, 1);
    }
    for (const [a, bb, c] of tris) {
      // zorg dat de driehoek naar buiten kijkt
      const A = all[a], B = all[bb], C = all[c];
      const cross = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if (cross > 0) idx.push(o + a, o + bb, o + c); else idx.push(o + a, o + c, o + bb);
    }
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('fpar', new THREE.Float32BufferAttribute(par, 4));
  g.setIndex(idx); g.computeBoundingSphere(); return g;
}
function meshGeometry(p, i, offset, planar) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(p.length), uv = new Float32Array(p.length / 3 * 2);
  for (let k = 0; k < p.length; k += 3) {
    pos[k] = p[k]; pos[k + 1] = p[k + 1]; pos[k + 2] = p[k + 2];
    const wx = p[k] + offset[0], wz = p[k + 2] + offset[1];
    uv[k / 3 * 2] = planar ? wx / 4 : wx / 3; uv[k / 3 * 2 + 1] = planar ? wz / 4 : p[k + 1] / 3;
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(i); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}

/* ---------- gedeelde detailmaterialen en -geometrie ---------- */
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1), UNIT_PLANE = new THREE.PlaneGeometry(1, 1);
const detailMats = new Map();
function detailMaterials(st) {
  const key = JSON.stringify([st.glass, st.frame, st.panel, st.fin?.color, st.glassRough]);
  if (detailMats.has(key)) return detailMats.get(key);
  const glass = new THREE.MeshStandardMaterial({color: st.glass, roughness: st.glassRough, metalness: .5, envMapIntensity: 1.5, emissive: 0xffc27a, emissiveIntensity: 0});
  glass.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLit;\nvarying float vLit;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = aLit;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLit;\nuniform float uNight;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vLit * uNight * vec3(1., .78, .5) * 1.5;');
  };
  glass.customProgramCacheKey = () => 'emc-glass';
  const set = {
    glass,
    panel: new THREE.MeshStandardMaterial({color: 0xffffff, roughness: .72, metalness: 0, envMapIntensity: .6}),
    frame: new THREE.MeshStandardMaterial({color: st.frame, roughness: .38, metalness: .75, envMapIntensity: 1.0}),
    fin: new THREE.MeshStandardMaterial({color: 0xffffff, roughness: st.fin?.wood ? .78 : .8, metalness: 0, envMapIntensity: .55})
  };
  detailMats.set(key, set); return set;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color(), _bx = new THREE.Vector3(), _by = new THREE.Vector3(0, 1, 0), _bz = new THREE.Vector3(), _basis = new THREE.Matrix4();
function placeInstance(L, e, depth, thick) {
  // element in gevelcoördinaten → matrix (x = langs de gevel, y = omhoog, z = uitwaarts)
  const f = L.frame, w = f.toWorld(e.u, e.y, depth + thick / 2);
  _bx.set(f.ux, 0, f.uz); _bz.set(f.nx, 0, f.nz);
  _basis.makeBasis(_bx, _by, _bz); _q.setFromRotationMatrix(_basis);
  _s.set(e.w, e.h, thick); _p.set(w[0], w[1], w[2]); _m.compose(_p, _q, _s);
  return _m;
}

/** Bouwt het volledige gebouw. */
function buildBuilding(data, o, runtime) {
  const group = new THREE.Group(); group.name = data.name;
  const styleId = o.props.style && STYLES[o.props.style] ? o.props.style : data.style;
  const st = {...STYLES[styleId], ...(o.props.overrides || {})};
  const seed = parseInt(data.short, 10) || 1;
  const cx = o.position[0], cz = o.position[2];   // objectpositie = pandcentrum (verplaatsbaar in de editor)
  // maaiveld: mediaan van het terrein onder de gevels (valt terug op laagste gevelpunt)
  const samples = [];
  for (const w of data.walls) { const p = w.r[0][0]; if (RW.ready) samples.push(RW.groundAt(p[0] + cx, p[2] + cz)); }
  samples.sort((a, b) => a - b);
  const ground = o.props.ground ?? (samples.length ? samples[Math.floor(samples.length * .35)] : data.baseY);
  // gevels indelen (wereldcoördinaten relatief aan het object)
  const layouts = [];
  for (const w of data.walls) {
    const ring3 = w.r.map(r => r.map(p => [p[0], p[1], p[2]]));
    const L = layoutWall(ring3, w.n, st, {ground, seed, minY: ground - .4});
    if (L) layouts.push(L);
  }
  const shellMat = shellMaterial(st, seed);
  const sg = shellGeometry(layouts, ground);
  if (sg) { const m = new THREE.Mesh(sg, shellMat); m.name = 'romp'; m.castShadow = m.receiveShadow = true; group.add(m); }
  // dak
  const roofMat = new THREE.MeshStandardMaterial({color: o.props.roofColor || '#c4c4c0', map: tex('roof_flat', 'diff', true), normalMap: tex('roof_flat', 'nor', false), roughness: .95, envMapIntensity: .4});
  roofMat.map.repeat.set(1, 1);
  if (data.roof.i.length) { const m = new THREE.Mesh(meshGeometry(data.roof.p, data.roof.i, [cx, cz], true), roofMat); m.name = 'dak'; m.castShadow = m.receiveShadow = true; group.add(m); }
  // hellende vlakken (schuine gevels/daken): paneelachtig, in de kleur van het paneel
  if (data.slopes.length) {
    const slopeMat = new THREE.MeshStandardMaterial({color: st.panel, roughness: .55, metalness: .1, envMapIntensity: .8, map: tex('metal', 'diff', true), normalMap: tex('metal', 'nor', false)});
    const geos = data.slopes.map(s => meshGeometry(s.p, s.i, [cx, cz], false));
    const m = new THREE.Mesh(mergeGeometries(geos), slopeMat); m.name = 'hellend'; m.castShadow = m.receiveShadow = true; group.add(m);
  }
  // 3D-detail (instances), alleen zichtbaar binnen detailDistance
  const detail = new THREE.Group(); detail.name = 'gevel-detail'; group.add(detail);
  const dm = detailMaterials(st);
  const by = {glass: [], panel: [], frame: [], fin: []};
  const depth = {glass: .03, panel: 0, sill: 0, mullion: 0, transom: 0, fin: 0};
  for (const L of layouts) for (const e of L.elements) {
    const t = e.kind;
    if (t === 'glass') by.glass.push([L, e]);
    else if (t === 'panel') by.panel.push([L, e]);
    else if (t === 'fin') by.fin.push([L, e]);
    else by.frame.push([L, e]);
  }
  const reveal = st.reveal;
  for (const [kind, list] of Object.entries(by)) {
    if (!list.length) continue;
    const geo = kind === 'glass' ? UNIT_PLANE.clone() : UNIT_BOX;
    const im = new THREE.InstancedMesh(geo, dm[kind], list.length); im.name = 'detail-' + kind;
    if (kind === 'glass') geo.setAttribute('aLit', new THREE.InstancedBufferAttribute(new Float32Array(list.length), 1));
    let i = 0;
    for (const [L, e] of list) {
      let mat4;
      if (kind === 'glass') { mat4 = placeInstance(L, e, depth.glass, 0.0001); geo.attributes.aLit.array[i] = e.lit; }
      else if (kind === 'panel') { const th = Math.max(.05, reveal * .45); mat4 = placeInstance(L, e, 0, th); _c.set(e.accent || st.panel); const v = .94 + hash01(seed, i, 5) * .12; _c.multiplyScalar(v); im.setColorAt(i, _c); }
      else if (kind === 'fin') { const fd = st.fin.d; mat4 = placeInstance(L, e, 0, fd); _c.set(st.fin.color).multiplyScalar(.93 + hash01(seed, i, 9) * .14); im.setColorAt(i, _c); }
      else { const th = e.kind === 'transom' ? reveal * .6 : e.kind === 'sill' ? reveal * .8 : reveal * .45 + .04; mat4 = placeInstance(L, e, 0, th); }
      im.setMatrixAt(i++, mat4);
    }
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = false; im.receiveShadow = true; im.computeBoundingSphere();
    detail.add(im);
  }
  if (o.props.sign) addSign(group, data, o.props.sign, ground);
  // dakopbouwen (installaties): deterministisch verspreid over vlakke daken
  group.add(roofClutter(data, st, seed));
  group.userData.emc = {id: data.id, style: styleId, detail, center: new THREE.Vector3(0, ground + 10, 0), radius: 60 + (data.roofY - ground) * .5,
    detailDistance: o.props.detailDistance ?? 260, instances: layouts.reduce((n, L) => n + L.elements.length, 0), ground};
  return group;
}


/* ---------- gevelopschrift (openbare belettering) ---------- */
const DIRS = {N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0]};
function addSign(group, data, sg, ground) {
  const dir = DIRS[sg.facing || 'S'], y = ground + (sg.height ?? 12);
  let best = null;
  for (const w of data.walls) {
    if (w.n[0] * dir[0] + w.n[1] * dir[1] < .85) continue;
    const ring3 = w.r.map(r => r.map(p => [p[0], p[1], p[2]])), fr = wallFrame(ring3[0], w.n); if (!fr) continue;
    const uv = ring3.map(r => r.map(fr.toUV)); let u0 = 1e9, u1 = -1e9;
    for (const [u] of uv[0]) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); }
    const L = u1 - u0, uc = (u0 + u1) / 2;
    if (L < (sg.width ?? 12) * .8 || !inside([uc, y], uv) || !inside([uc - (sg.width ?? 12) / 2, y], uv) || !inside([uc + (sg.width ?? 12) / 2, y], uv)) continue;
    if (!best || L > best.L) best = {L, fr, uc};
  }
  if (!best) return;
  const W = sg.width ?? 12, Hh = W / (sg.aspect ?? 6);
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 / (sg.aspect ?? 6));
  const x = c.getContext('2d'); x.font = `700 ${Math.round(c.height * .74)}px "DejaVu Sans", Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = sg.color || '#f4f6f5'; x.fillText(sg.text, c.width / 2, c.height / 2 + 4);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({map, transparent: true, alphaTest: .4, roughness: .4, metalness: .2, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: .15});
  signMats.add(mat);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(W, Hh), mat); m.name = 'opschrift: ' + sg.text;
  const f = best.fr, p = f.toWorld(best.uc, y, .6);
  m.position.set(p[0], p[1], p[2]); m.rotation.y = Math.atan2(f.nx, f.nz);
  group.add(m);
}

function roofClutter(data, st, seed) {
  const g = new THREE.Group(); g.name = 'dakopbouwen';
  const P = data.roof.p, I = data.roof.i, rnd = mulberry32(seed * 7919);
  const tris = [];
  let total = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vz = P[c + 2] - P[a + 2];
    const ar = Math.abs(ux * vz - uz * vx) / 2;
    if (ar < 4) continue; tris.push({a, b, c, ar}); total += ar;
  }
  const n = Math.min(70, Math.floor(total / 140));
  if (!n) return g;
  const items = [];
  for (let k = 0; k < n; k++) {
    let r = rnd() * total, tri = tris[0];
    for (const t of tris) { r -= t.ar; if (r <= 0) { tri = t; break; } }
    let s = rnd(), tt = rnd(); if (s + tt > 1) { s = 1 - s; tt = 1 - tt; }
    const x = P[tri.a] + s * (P[tri.b] - P[tri.a]) + tt * (P[tri.c] - P[tri.a]);
    const y = P[tri.a + 1] + s * (P[tri.b + 1] - P[tri.a + 1]) + tt * (P[tri.c + 1] - P[tri.a + 1]);
    const z = P[tri.a + 2] + s * (P[tri.b + 2] - P[tri.a + 2]) + tt * (P[tri.c + 2] - P[tri.a + 2]);
    const w = 1.6 + rnd() * 3.6, d = 1.4 + rnd() * 2.8, h = .9 + rnd() * 1.7, kind = rnd() < .2 ? 1 : 0;
    items.push({x, y, z, w, d, h, kind, rot: rnd() * Math.PI});
  }
  const box = new THREE.InstancedMesh(UNIT_BOX, new THREE.MeshStandardMaterial({color: '#aeb2b4', roughness: .6, metalness: .35, envMapIntensity: .7}), items.length);
  const cyl = new THREE.InstancedMesh(new THREE.CylinderGeometry(.5, .5, 1, 14), new THREE.MeshStandardMaterial({color: '#9ea4a8', roughness: .45, metalness: .6}), items.length);
  let nb = 0, nc = 0;
  for (const it of items) {
    _q.setFromAxisAngle(_by, it.rot);
    if (it.kind === 0) { _m.compose(_p.set(it.x, it.y + it.h / 2, it.z), _q, _s.set(it.w, it.h, it.d)); box.setMatrixAt(nb++, _m); }
    else { const r = Math.min(it.w, it.d) * .6; _m.compose(_p.set(it.x, it.y + it.h / 2, it.z), _q, _s.set(r, it.h * 1.2, r)); cyl.setMatrixAt(nc++, _m); }
  }
  box.count = nb; cyl.count = nc; box.castShadow = cyl.castShadow = true; box.receiveShadow = cyl.receiveShadow = true;
  box.instanceMatrix.needsUpdate = cyl.instanceMatrix.needsUpdate = true;
  box.computeBoundingSphere(); cyl.computeBoundingSphere();
  g.add(box, cyl); return g;
}

/** Registreert de procedurele bouwer bij de WorldRuntime (editor/rc kunnen gebouwen dan selecteren, verplaatsen, stijl aanpassen). */
export function registerEmc(runtime) {
  runtime.registerProcedural(EMC_PROC, (o) => {
    const group = new THREE.Group();
    loadEmcData(EMC_URL).then(data => {
      const d = data?.buildings.find(b => b.short === o.props.pand || b.id === o.props.pand);
      if (!d) { console.warn('emc: onbekend pand', o.props.pand); return; }
      const inner = buildBuilding(d, o, runtime);
      group.add(inner); group.userData.emcInner = inner; built.add(group);
    });
    group.userData.alive = true; group.userData.onDispose = () => built.delete(group);
    return group;
  });
}
/** Elke frame: detail (instances) alleen dichtbij. */
export function updateEmc(camera) {
  for (const g of built) {
    if (!g.parent) { built.delete(g); continue; }
    const em = g.userData.emcInner?.userData.emc; if (!em) continue;
    const dist = Math.hypot(camera.position.x - (g.position.x + em.center.x), camera.position.z - (g.position.z + em.center.z));
    const on = dist - em.radius < em.detailDistance;
    if (em.detail.visible !== on) em.detail.visible = on;
  }
}
export const emcStats = () => {
  let instances = 0, buildings = 0;
  for (const g of built) { const em = g.userData.emcInner?.userData.emc; if (em) { instances += em.instances; buildings++; } }
  return {buildings, instances};
};
