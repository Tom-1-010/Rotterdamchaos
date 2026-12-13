// Echte Rotterdamse wereld uit public/world (gegenereerd door tools/worldgen):
//  - gebouwen en bruggen: 3D Rotterdam (getextureerde LOD2-modellen, per 250 m-chunk, scherpe atlas dichtbij)
//  - grond: 3D BGT (rijbaan, klinkers, stoep met stoepranden, fietspad, gras, water) met PBR-materialen
//  - hoogte/water/dek/daken: rasters van 2 m; botsing: BGT-pandcontouren
//  - straatmeubilair en bomen op de echte BGT-posities (PDOK), parkeervakken uit de BGT
import * as THREE from 'three';
import {glazing} from './glazing.js';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {RGBELoader} from 'three/examples/jsm/loaders/RGBELoader.js';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {buildProps, updatePropsNight} from './streetprops.js';
import {loadEmcData, EMC_URL, prepareZones, cullGeometry} from './emc-data.js';
import {services, buildStorefronts, updateStorefrontsNight} from './storefronts.js';

const BASE = (import.meta.env && import.meta.env.BASE_URL) || '/';
const WURL = BASE + 'world/', TURL = BASE + 'textures/', MURL = BASE + 'models/props/';
export const SURF = {ASPHALT: 0, KLINKER: 1, TILES: 2, BIKE: 3, GRASS: 4, PLANT: 5, PAVING: 6, RAIL: 7, WATER: 8, WALL: 9, SAND: 10, BUILDING: 11, CURB: 13};

export const RW = {
  wetness: {value:0},
  ready: false, area: null, waterLevel: 0, roads: null, parking: [], props: null, labels: [], mapImage: null,
  chunks: new Map(), stats: {buildings: 0, ground: 0, hiTex: 0, emcCulled: 0}, emcZones: null,
};
let T = null, ground, deck, water, roof, surf;
let segs, segGrid, segGW, segGH, segStamp, stampId = 1;
const SEG_CELL = 12;
let scene = null, renderer = null, aniso = 4;
const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const texLoader = new THREE.TextureLoader();

/* ---------------- rasters ---------------- */
async function loadRaster(url) {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob, {colorSpaceConversion: 'none', premultiplyAlpha: 'none'});
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const x = c.getContext('2d', {willReadFrequently: true});
  x.drawImage(bmp, 0, 0);
  return {w: bmp.width, h: bmp.height, data: x.getImageData(0, 0, bmp.width, bmp.height).data};
}
function decodeHeights(r, hasMaskInB, out, mask) {
  const n = r.w * r.h, d = r.data;
  for (let i = 0; i < n; i++) {
    const v = (d[i * 4] * 256 + d[i * 4 + 1]) / 100 - 50;
    if (mask) mask[i] = d[i * 4 + 2] > 127 ? 1 : 0;
    out[i] = hasMaskInB && d[i * 4 + 2] < 128 ? NaN : v;
  }
}
const cellI = x => Math.floor((x - T.x0) / T.cell), cellJ = z => Math.floor((z - T.z0) / T.cell);
function inGrid(i, j) { return i >= 0 && j >= 0 && i < T.width && j < T.height; }
function gAt(i, j) { i = Math.max(0, Math.min(T.width - 1, i)); j = Math.max(0, Math.min(T.height - 1, j)); return ground[j * T.width + i]; }
RW.groundAt = (x, z) => {
  if (!T) return 0;
  const fx = (x - T.x0) / T.cell - .5, fz = (z - T.z0) / T.cell - .5;
  const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
  const a = gAt(i, j), b = gAt(i + 1, j), c = gAt(i, j + 1), d = gAt(i + 1, j + 1);
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
};
RW.deckAt = (x, z) => {
  if (!T) return NaN;
  const i = cellI(x), j = cellJ(z);
  if (!inGrid(i, j)) return NaN;
  const v = deck[j * T.width + i];
  if (!isNaN(v)) {
    // zacht interpoleren met buren die ook dek hebben
    const fx = (x - T.x0) / T.cell - .5, fz = (z - T.z0) / T.cell - .5;
    const i0 = Math.floor(fx), j0 = Math.floor(fz), tx = fx - i0, tz = fz - j0;
    let s = 0, w = 0;
    for (const [di, dj, ww] of [[0, 0, (1 - tx) * (1 - tz)], [1, 0, tx * (1 - tz)], [0, 1, (1 - tx) * tz], [1, 1, tx * tz]]) {
      const ii = i0 + di, jj = j0 + dj;
      if (!inGrid(ii, jj)) continue;
      const dv = deck[jj * T.width + ii];
      if (!isNaN(dv)) { s += dv * ww; w += ww; }
    }
    return w > 0 ? s / w : v;
  }
  // één cel uitbreiden (randen van het dek)
  let best = NaN;
  for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (!inGrid(i + di, j + dj)) continue;
    const dv = deck[(j + dj) * T.width + i + di];
    if (!isNaN(dv) && !(best >= dv)) best = dv;
  }
  return best;
};
// Hoogte van het oppervlak waar iets op y staat (brugdek of maaiveld)
RW.height = (x, z, y) => {
  let g = RW.groundAt(x, z);
  if (g < RW.waterLevel && RW.water(x, z)) g = RW.waterLevel;
  if (y !== undefined) {
    const d = RW.deckAt(x, z);
    if (d > g + .25 && y > d - 1.7) return d;
  }
  return g;
};
RW.onDeck = (x, z, y) => { const d = RW.deckAt(x, z); return d > RW.groundAt(x, z) + .25 && y > d - 1.7; };
RW.water = (x, z, y) => {
  if (!T) return false;
  const i = cellI(x), j = cellJ(z);
  if (!inGrid(i, j)) return true;
  if (!water[j * T.width + i]) return false;
  if (y !== undefined && RW.onDeck(x, z, y)) return false;
  return true;
};
RW.surf = (x, z) => {
  const i = cellI(x), j = cellJ(z);
  return inGrid(i, j) ? surf[j * T.width + i] : 255;
};
RW.roofAt = (x, z) => {
  const i = cellI(x), j = cellJ(z);
  return inGrid(i, j) ? roof[j * T.width + i] : NaN;
};
// massief gebouw op deze plek (BGT-pand met dak ruim boven maaiveld)
RW.solidAt = (x, z) => {
  const i = cellI(x), j = cellJ(z);
  if (!inGrid(i, j)) return true;
  const k = j * T.width + i;
  return surf[k] === SURF.BUILDING && roof[k] > ground[k] + 2.5;
};
RW.inBounds = (x, z, pad = 0) => T && x > T.x0 + pad && z > T.z0 + pad && x < T.x0 + T.width * T.cell - pad && z < T.z0 + T.height * T.cell - pad;

/* ---------------- botsing met pandcontouren ---------------- */
function buildSegGrid(buf) {
  const a = new Int16Array(buf);
  segs = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) segs[i] = a[i] / 10;
  segGW = Math.ceil(T.width * T.cell / SEG_CELL); segGH = Math.ceil(T.height * T.cell / SEG_CELL);
  const lists = Array.from({length: segGW * segGH}, () => []);
  const n = segs.length / 4;
  for (let s = 0; s < n; s++) {
    const x1 = segs[s * 4], z1 = segs[s * 4 + 1], x2 = segs[s * 4 + 2], z2 = segs[s * 4 + 3];
    const i0 = Math.floor((Math.min(x1, x2) - T.x0) / SEG_CELL), i1 = Math.floor((Math.max(x1, x2) - T.x0) / SEG_CELL);
    const j0 = Math.floor((Math.min(z1, z2) - T.z0) / SEG_CELL), j1 = Math.floor((Math.max(z1, z2) - T.z0) / SEG_CELL);
    for (let j = Math.max(0, j0); j <= Math.min(segGH - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(segGW - 1, i1); i++) lists[j * segGW + i].push(s);
  }
  segGrid = lists.map(l => Int32Array.from(l));
  segStamp = new Uint32Array(n);
}
// Duwt een cirkel uit pandcontouren; geeft true bij contact.
RW.collideCircle = (pos, r) => {
  if (!segGrid) return false;
  let hit = false;
  for (let iter = 0; iter < 2; iter++) {
    stampId++;
    const i0 = Math.floor((pos.x - r - T.x0) / SEG_CELL), i1 = Math.floor((pos.x + r - T.x0) / SEG_CELL);
    const j0 = Math.floor((pos.z - r - T.z0) / SEG_CELL), j1 = Math.floor((pos.z + r - T.z0) / SEG_CELL);
    let moved = false;
    for (let j = Math.max(0, j0); j <= Math.min(segGH - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(segGW - 1, i1); i++) {
      const list = segGrid[j * segGW + i];
      for (let k = 0; k < list.length; k++) {
        const s = list[k];
        if (segStamp[s] === stampId) continue;
        segStamp[s] = stampId;
        const ax = segs[s * 4], az = segs[s * 4 + 1], bx = segs[s * 4 + 2], bz = segs[s * 4 + 3];
        const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
        let t = L > 0 ? ((pos.x - ax) * dx + (pos.z - az) * dz) / L : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const cx = ax + dx * t, cz = az + dz * t;
        const ex = pos.x - cx, ez = pos.z - cz, d2 = ex * ex + ez * ez;
        if (d2 < r * r) {
          const d = Math.sqrt(d2);
          if (d > 1e-5) { pos.x += ex / d * (r - d); pos.z += ez / d * (r - d); }
          else { const l = Math.sqrt(L) || 1; pos.x += -dz / l * r; pos.z += dx / l * r; }
          hit = moved = true;
        }
      }
    }
    if (!moved) break;
  }
  return hit;
};
// pandcontour-segmenten binnen een rechthoek (voor winkelpuien e.d.)
RW.segmentsIn = (x0, z0, x1, z1) => {
  const out = [], seen = new Set();
  if (!segGrid) return out;
  const i0 = Math.max(0, Math.floor((x0 - T.x0) / SEG_CELL)), i1 = Math.min(segGW - 1, Math.floor((x1 - T.x0) / SEG_CELL));
  const j0 = Math.max(0, Math.floor((z0 - T.z0) / SEG_CELL)), j1 = Math.min(segGH - 1, Math.floor((z1 - T.z0) / SEG_CELL));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const sIdx of segGrid[j * segGW + i]) {
    if (seen.has(sIdx)) continue; seen.add(sIdx);
    const ax = segs[sIdx * 4], az = segs[sIdx * 4 + 1], bx = segs[sIdx * 4 + 2], bz = segs[sIdx * 4 + 3];
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if (mx >= x0 && mx < x1 && mz >= z0 && mz < z1) out.push([ax, az, bx, bz, sIdx]);
  }
  return out;
};
// camera-/zichtlijn: afstand tot het eerste gebouw langs een straal (gebruikt het dakraster)
RW.clipRay = (o, dir, maxDist, pad = .35) => {
  for (let t = .4; t < maxDist; t += .35) {
    const x = o.x + dir.x * t, y = o.y + dir.y * t, z = o.z + dir.z * t;
    if (RW.solidAt(x, z) && y < RW.roofAt(x, z) + .4) return Math.max(.3, t - pad);
  }
  return maxDist;
};
RW.lineOfSight = (a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dz);
  for (let t = 2; t < L - 1; t += 1.5) {
    const k = t / L, x = a.x + dx * k, z = a.z + dz * k, y = a.y + dy * k;
    if (RW.solidAt(x, z) && y < RW.roofAt(x, z)) return false;
  }
  return true;
};
// eerste stoepcel naast een punt (richting rx,rz): afstand in meters of null
RW.sidewalkOffset = (x, z, rx, rz, min = 1.5, max = 16) => {
  for (let d = min; d <= max; d += .5) {
    const s = RW.surf(x + rx * d, z + rz * d);
    if (s === SURF.TILES || s === SURF.PAVING) return d + .9;
    if (s === SURF.BUILDING || s === SURF.WATER) return null;
  }
  return null;
};

/* ---------------- materialen ---------------- */
const matCache = {};
function pbr(id, opts = {}) {
  const key = id + JSON.stringify(opts);
  if (matCache[key]) return matCache[key];
  const info = RW.texManifest?.materials?.[id];
  const load = (suffix, srgb) => {
    const t = texLoader.load(`${TURL}${id}_${suffix}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const m = new THREE.MeshStandardMaterial({color: opts.color ?? 0xffffff, roughness: 1, metalness: opts.metal ? 1 : 0, envMapIntensity: opts.env ?? .55});
  if (info) {
    m.map = load('diff', true);
    m.aoMap = m.roughnessMap = m.metalnessMap = load('arm', false);
    if (!opts.metal) m.metalnessMap = null;
    if (info.normal) { m.normalMap = load('nor', false); m.normalScale = new THREE.Vector2(opts.normal ?? 1, opts.normal ?? 1); }
    m.aoMapIntensity = .8;
  }
  m.userData.tileSize = opts.size ?? info?.size ?? 2;
  if (opts.anti) antiTile(m, opts.anti === 'rot', opts.ground, id === 'road');
  if (opts.polygonOffset) { m.polygonOffset = true; m.polygonOffsetFactor = opts.polygonOffset; m.polygonOffsetUnits = opts.polygonOffset; }
  matCache[key] = m;
  return m;
}
RW.pbr = pbr;
// Anti-tiling: grootschalige toon-/vuilvariatie (waardenruis in wereldruimte via de wereld-UV) en,
// voor isotrope oppervlakken (asfalt, gras, grind), een tweede gedraaide textuurlaag die met ruis
// wordt bijgemengd. Zo verdwijnt het zichtbare herhalingsraster op afstand.
const NOISE_GLSL = `
float rwHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float rwNoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(rwHash(i), rwHash(i + vec2(1, 0)), u.x), mix(rwHash(i + vec2(0, 1)), rwHash(i + vec2(1, 1)), u.x), u.y); }
float rwN1, rwN2;`;
function antiTile(m, rotate, groundSurface, asphalt) {
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + NOISE_GLSL)
      .replace('#include <map_fragment>', `#ifdef USE_MAP
        rwN1 = rwNoise(vMapUv * .11) * .6 + rwNoise(vMapUv * .37 + 7.) * .4;
        rwN2 = rwNoise(vMapUv * 1.7 + 3.);
        vec4 tA = texture2D(map, vMapUv);
        ${rotate ? `vec4 tB = texture2D(map, mat2(.8, -.6, .6, .8) * vMapUv + vec2(.37, .11));
        tA = mix(tA, tB, smoothstep(.3, .7, rwNoise(vMapUv * .23 + 11.)));` : ''}
        tA.rgb *= mix(.84, 1.1, rwN1) * mix(.95, 1.04, rwN2);
        diffuseColor *= tA;
      #endif`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * mix(.82, 1.08, rwN1), .05, 1.);');
    if (!groundSurface) return;
    if (asphalt) {
      sh.uniforms.wet = RW.wetness;
      sh.fragmentShader = 'uniform float wet;\nfloat puddle;\n' + sh.fragmentShader
        .replace('diffuseColor *= tA;', `
          puddle = wet * smoothstep(.57,.71,rwN2*.59+rwN1*.41);
          tA.rgb *= 1. - .24*wet - .21*puddle;
          diffuseColor *= tA;`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          normal = normalize(mix(normal, nonPerturbedNormal, .85*puddle));
          roughnessFactor = mix(roughnessFactor, .105, puddle);
        `);
    }
    sh.uniforms.tileMeters = {value:m.userData.tileSize};
    sh.uniforms.contactMap = {value:RW.contactMap};
    sh.uniforms.contactBounds = {value:new THREE.Vector4(T.x0,T.z0,T.width*T.cell,T.height*T.cell)};
    sh.fragmentShader = 'uniform float tileMeters;\nuniform sampler2D contactMap;\nuniform vec4 contactBounds;\n' +
      sh.fragmentShader.replace('diffuseColor *= tA;', `
        vec2 contactUv = (vMapUv * tileMeters - contactBounds.xy) / contactBounds.zw;
        float contact = texture2D(contactMap, contactUv).r;
        diffuseColor *= tA;
        diffuseColor.rgb *= contact;
      `);
  };
  m.customProgramCacheKey = () => 'anti' + (rotate ? 'R' : 'T') + (groundSurface ? 'ground' : '') + (asphalt ? 'wet' : '');
}
let waterMat = null, waterNormals = [];
function makeWaterNormal(seed) {
  // naadloos golfpatroon (som van sinussen met gehele frequenties) als normalmap
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), img = x.createImageData(S, S);
  const waves = [];
  let r = seed;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 22; k++) waves.push({fx: Math.round((rnd() - .5) * 14), fz: Math.round((rnd() - .5) * 14), a: .3 + rnd(), p: rnd() * 6.28});
  const h = new Float32Array(S * S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    let v = 0;
    for (const w of waves) v += w.a * Math.sin(((i * w.fx + j * w.fz) / S) * 6.2832 + w.p) / (1 + Math.hypot(w.fx, w.fz) * .25);
    h[j * S + i] = v;
  }
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const dx = h[j * S + (i + 1) % S] - h[j * S + (i + S - 1) % S], dz = h[((j + 1) % S) * S + i] - h[((j + S - 1) % S) * S + i];
    const nx = -dx * 2.2, nz = -dz * 2.2, l = Math.hypot(nx, nz, 1);
    const k = (j * S + i) * 4;
    img.data[k] = (nx / l * .5 + .5) * 255; img.data[k + 1] = (nz / l * .5 + .5) * 255; img.data[k + 2] = (1 / l * .5 + .5) * 255; img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function makeWaterMaterial() {
  const n1 = makeWaterNormal(7), n2 = makeWaterNormal(91);
  waterNormals = [];
  // rivierwater: troebel groengrijs, glad met Fresnel-reflectie van de lucht (PMREM) en zonneglinstering
  const m = new THREE.MeshPhysicalMaterial({color: 0x253331, roughness: .17, metalness: 0, normalMap: n1, normalScale: new THREE.Vector2(.55, .55),
    envMapIntensity: .42, ior: 1.333});
  const u = {wTime: {value: 0}, wDetail: {value: n2}};
  m.userData.water = true; m.userData.u = u;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWaterW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWaterW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps)
      .replace('#include <common>', '#include <common>\nvarying vec3 vWaterW;\nuniform float wTime;\nuniform sampler2D wDetail;')
      // drie golfschalen (deining 42 m, golfjes 12 m, rimpels 3 m), kleinste schalen vervagen op afstand (anti-aliasing)
      .replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', `
        vec2 wp = vWaterW.xz;
        float wd = distance(cameraPosition, vWaterW);
        vec2 a = texture2D(normalMap, wp / 42. + wTime * vec2(.0042, .0031)).xy * 2. - 1.;
        vec2 b = texture2D(wDetail, mat2(.8, -.6, .6, .8) * wp / 12. + wTime * vec2(-.011, .0068)).xy * 2. - 1.;
        vec2 c = texture2D(normalMap, wp / 3.1 + wTime * vec2(.021, -.027)).xy * 2. - 1.;
        float f2 = 1. - smoothstep(140., 650., wd), f3 = 1. - smoothstep(18., 70., wd);
        vec3 mapN = normalize(vec3(a * 1.1 + b * .95 * f2 + c * .65 * f3, 1.));`)
      // iets diepere kleur recht naar beneden kijkend, lichter/grijzer aan de horizon (strooiing)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wv = clamp(normalize(cameraPosition - vWaterW).y, 0., 1.);
        diffuseColor.rgb = mix(diffuseColor.rgb * 1.25 + vec3(.02, .03, .03), diffuseColor.rgb * .8, wv);`);
  };
  m.customProgramCacheKey = () => 'rw-water';
  return m;
}
function surfaceMaterial(cls) {
  // kleurtinten neutraliseren de scan-belichting; tegelgrootte = werkelijke maat van het materiaal
  switch (cls) {
    case SURF.ASPHALT: return pbr('road', {color: 0x8a8a8a, size: 4.6, normal: 1, ground:true, anti: 'rot'});
    case SURF.KLINKER: return pbr('klinker_rood', {color: 0xcdbab2, size: 1.9, ground:true, anti: 'tone'});
    case SURF.TILES: return pbr('stoep', {color: 0xa6a5a2, size: 1.2, ground:true, anti: 'tone'});
    case SURF.BIKE: return pbr('road', {color: 0xc7604f, size: 4.6, normal: .9, ground:true, anti: 'rot'});
    case SURF.GRASS: return pbr('grass', {color: 0xd0dcc0, size: 3, ground:true, anti: 'rot'});
    case SURF.PLANT: return pbr('soil', {color: 0xc8c0b0, size: 3, ground:true, anti: 'rot'});
    case SURF.PAVING: return pbr('paving', {color: 0xb4b0a8, size: 1.92, ground:true, anti: 'tone'});
    case SURF.RAIL: return pbr('gravel', {color: 0xbcb4a8, size: 2, ground:true, anti: 'rot'});
    case SURF.WALL: return pbr('granite', {color: 0x8a8782, size: 1.6, anti: 'tone'}); // kademuren: natuursteen
    case SURF.SAND: return pbr('sand', {size: 3, anti: 'rot'});
    case SURF.CURB: return pbr('granite', {color: 0xaaa7a2, size: 1.2});
    case SURF.WATER: return waterMat;
    default: return pbr('paving', {size: 1.92, anti: 'tone'});
  }
}
// wereld-UV: horizontaal (x,z)/tegel; verticaal langs de wand en y
function worldUV(geo, size) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ny = n ? Math.abs(n.getY(i)) : 1;
    if (ny > .6) { uv[i * 2] = p.getX(i) / size; uv[i * 2 + 1] = p.getZ(i) / size; }
    else {
      const nx = n.getX(i), nz = n.getZ(i), l = Math.hypot(nx, nz) || 1;
      uv[i * 2] = (p.getX(i) * -nz / l + p.getZ(i) * nx / l) / size; uv[i * 2 + 1] = p.getY(i) / size;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('uv2', geo.attributes.uv);
}

// uitschieters in het brugdekraster (een laag vlak gekozen i.p.v. het rijdek) vervangen door de mediaan van de buren
function cleanDeck() {
  const W = T.width, H = T.height;
  let fixed = 0;
  // 1) dek onder of op het maaiveld is onzin (naad/voeg in het brugmodel): markeren als gat
  const hole = new Uint8Array(W * H);
  for (let k = 0; k < W * H; k++) if (!isNaN(deck[k]) && deck[k] <= ground[k] + .25) { deck[k] = NaN; hole[k] = 1; }
  // 2) gaten (en smalle naden) vullen vanuit valide buren, een paar rondes
  for (let pass = 0; pass < 4; pass++) {
    const upd = [];
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
      const k = j * W + i;
      if (!isNaN(deck[k])) continue;
      let s = 0, n = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const u = deck[k + dj * W + di]; if (!isNaN(u)) { s += u; n++; } }
      if (n >= (hole[k] ? 2 : 5)) upd.push(k, s / n);
    }
    for (let q = 0; q < upd.length; q += 2) { deck[upd[q]] = upd[q + 1]; fixed++; }
  }
  // 3) resterende uitschieters: mediaan van 5x5
  const out = deck.slice();
  for (let j = 2; j < H - 2; j++) for (let i = 2; i < W - 2; i++) {
    const k = j * W + i, v = deck[k];
    if (isNaN(v)) continue;
    const nb = [];
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const u = deck[k + dj * W + di]; if (!isNaN(u)) nb.push(u); }
    if (nb.length < 6) continue;
    nb.sort((a, b) => a - b);
    const med = nb[nb.length >> 1];
    if (Math.abs(v - med) > 1.2) { out[k] = med; fixed++; }
  }
  deck.set(out);
  RW.stats.deckFixed = fixed;
}

/* ---------------- laden ---------------- */
const getJSON = async u => (await fetch(u)).json();
export async function loadRealWorld(ctx, onProgress = () => {}) {
  scene = ctx.scene; renderer = ctx.renderer;
  aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const step = (f, label) => onProgress(f, label);
  step(0, 'kaartgegevens');
  T = await getJSON(WURL + 'terrain.json');
  RW.waterLevel = T.waterLevel;
  RW.area = {x0: T.x0, z0: T.z0, x1: T.x0 + T.width * T.cell, z1: T.z0 + T.height * T.cell};
  const [h, d, s, r, colBuf, roads, props, parking, bIndex, brIndex, gIndex, texManifest] = await Promise.all([
    loadRaster(WURL + 'heights.png'), loadRaster(WURL + 'deck.png'), loadRaster(WURL + 'surface.png'), loadRaster(WURL + 'roofs.png'),
    fetch(WURL + 'colliders.bin').then(r => r.arrayBuffer()), getJSON(WURL + 'roads.json'), getJSON(WURL + 'props.json'), getJSON(WURL + 'parking.json'),
    getJSON(WURL + 'buildings/index.json'), getJSON(WURL + 'bridges/index.json'), getJSON(WURL + 'ground/index.json'), getJSON(TURL + 'manifest.json'),
  ]);
  const n = T.width * T.height;
  ground = new Float32Array(n); deck = new Float32Array(n); water = new Uint8Array(n); roof = new Float32Array(n); surf = new Uint8Array(n);
  decodeHeights(h, false, ground, water);
  decodeHeights(d, true, deck, null);
  cleanDeck();
  decodeHeights(r, true, roof, null);
  for (let i = 0; i < n; i++) surf[i] = s.data[i * 4];
  buildSegGrid(colBuf);
  RW.roads = roads.nodes; RW.props = props; RW.labels = props.labels || []; RW.parking = parking; RW.texManifest = texManifest;
  RW.mapImage = await new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = WURL + 'map.webp'; });
  step(.08, 'hemel');
  await loadSky(ctx);
  RW.contactMap = texLoader.load(WURL+'contact.webp');
  RW.contactMap.flipY = false;
  waterMat = makeWaterMaterial();
  // chunk-administratie
  const CS = gIndex.chunkSize;
  RW.chunkSize = CS;
  const chunk = (cx, cz) => {
    const key = `${cx}_${cz}`;
    if (!RW.chunks.has(key)) RW.chunks.set(key, {key, cx, cz, x: T.x0 + (cx + .5) * CS, z: T.z0 + (cz + .5) * CS, ground: null, gState: 0, far: null, bld: [], hiState: 0});
    return RW.chunks.get(key);
  };
  const nx = Math.ceil(T.width * T.cell / CS), nz = Math.ceil(T.height * T.cell / CS);
  for (let cx = 0; cx < nx; cx++) for (let cz = 0; cz < nz; cz++) chunk(cx, cz);
  for (const c of gIndex.chunks) if (RW.chunks.has(c.key)) RW.chunks.get(c.key).groundFile = c.key + '.glb';
  buildFarTerrain(nx, nz);
  // modellen voor straatmeubilair
  step(.12, 'straatmeubilair');
  RW.models = {};
  await Promise.all(['utility_box', 'trash_can', 'shrub', 'bench', 'terrace_set', 'planter'].map(async id => {
    try { RW.models[id] = extractModel(await gltf.loadAsync(MURL + id + '.glb')); } catch (e) { console.warn('model', id, e); }
  }));
  // Erasmus MC: uitsnijzones (voetafdrukken) vóór het laden van de gebouwchunks
  { const emc = await loadEmcData(EMC_URL); RW.emcZones = emc?.zones ? prepareZones(emc.zones) : null; }
  // bruggen en gebouwen: alles laden (lage textuur) zodat de skyline altijd zichtbaar is
  const jobs = [...brIndex.chunks.map(c => ({kind: 'bridges', c})), ...bIndex.chunks.map(c => ({kind: 'buildings', c}))];
  const start = ctx.focus || {x: 0, z: 0};
  jobs.sort((a, b) => Math.hypot(a.c.min[0] + a.c.max[0] - 2 * start.x, a.c.min[2] + a.c.max[2] - 2 * start.z) - Math.hypot(b.c.min[0] + b.c.max[0] - 2 * start.x, b.c.min[2] + b.c.max[2] - 2 * start.z));
  let done = 0;
  const worker = async () => {
    while (jobs.length) {
      const j = jobs.shift();
      try { await loadBuildingChunk(j.kind, j.c, chunk(j.c.cx, j.c.cz)); } catch (e) { console.warn('chunk', j.kind, j.c.key, e); }
      done++;
      step(.15 + .75 * done / (done + jobs.length), 'gebouwen ' + done);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  RW.ready = true;
  step(1, 'klaar');
}

async function loadSky(ctx) {
  const m = RW.texManifest.hdri;
  try {
    const hdr = await new RGBELoader().loadAsync(TURL + m.env);
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const pm = new THREE.PMREMGenerator(renderer);
    RW.envMap = pm.fromEquirectangular(hdr).texture;
    hdr.dispose(); pm.dispose();
  } catch (e) { console.warn('HDRI', e); }
  RW.skyTexture = await texLoader.loadAsync(TURL + m.background);
  RW.skyTexture.colorSpace = THREE.SRGBColorSpace;
  RW.skyTexture.mapping = THREE.EquirectangularReflectionMapping;
}

function extractModel(g) {
  const geos = [], mats = [];
  g.scene.updateMatrixWorld(true);
  g.scene.traverse(o => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    geos.push(geo); mats.push(o.material);
  });
  // alles naar één geometrie met groepen; materialen houden
  const merged = mergeGeometries(geos.map(gg => gg.index ? gg.toNonIndexed() : gg), true);
  merged.computeBoundingBox();
  const bb = merged.boundingBox;
  merged.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
  for (const m of mats) { m.envMapIntensity = .6; }
  return {geometry: merged, materials: mats.length === 1 ? mats[0] : mats, height: bb.max.y - bb.min.y};
}

// gekwantiseerde (meshopt/quantize) geometrie → float32 wereldcoördinaten
const _v = new THREE.Vector3(), _nm = new THREE.Matrix3();
function bakeWorld(geo, matrix) {
  const p = geo.attributes.position, pos = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i).applyMatrix4(matrix); pos[i * 3] = _v.x; pos[i * 3 + 1] = _v.y; pos[i * 3 + 2] = _v.z; }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const n = geo.attributes.normal;
  if (n) {
    _nm.getNormalMatrix(matrix);
    const nor = new Float32Array(n.count * 3);
    for (let i = 0; i < n.count; i++) { _v.fromBufferAttribute(n, i).applyMatrix3(_nm).normalize(); nor[i * 3] = _v.x; nor[i * 3 + 1] = _v.y; nor[i * 3 + 2] = _v.z; }
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  }
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  return geo;
}
// fotogrammetrie-gevels hebben belichting ingebakken: een deel van de textuur als 'eigen licht'
const facadeMats = [];
const evening = {value: 0};
RW.setFacadeGlow = k => { for (const m of facadeMats) m.emissiveIntensity = k; };
// Fotogevel-materiaal. De luchtfoto-texturen van glazen torens (De Rotterdam, Maastoren, ...) zijn
// bijna zwart: het glas weerspiegelde de lucht boven de camera. Donkere texels op steile wanden
// worden daarom als glas behandeld: lage ruwheid, hoge spiegelreflectie (vliesgevelcoating ~25%)
// en geen ingebakken 'eigen licht'. Lichte texels houden hun fotokleur. Daken blijven mat.
function facadeMaterial(map, kind) {
  const mat = new THREE.MeshStandardMaterial({map, emissiveMap: map, emissive: kind === 'bridges' ? 0xb4b4b4 : 0xffffff, emissiveIntensity: .42, color: kind === 'bridges' ? 0xc8c8c8 : 0xf2f2f2, roughness: kind === 'bridges' ? .55 : .86, metalness: 0, envMapIntensity: .55});
  mat.onBeforeCompile = sh => {
    glazing(sh, evening, kind === 'buildings');
    if (kind === 'bridges') {
      sh.uniforms.castConcrete = {value:bridgeMaterials()[3].map};
      sh.fragmentShader = 'uniform sampler2D castConcrete;\n'+sh.fragmentShader;
    }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWallY;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvWallY = normalize(mat3(modelMatrix) * objectNormal).y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWallY;\nfloat glassK;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float lumF = dot(diffuseColor.rgb, vec3(.299, .587, .114));
        glassK = (1. - smoothstep(.032, .13, lumF)) * (1. - smoothstep(.45, .75, abs(vWallY)));
        // licht optillen van de donkerste fotodelen (ingebakken schaduw) zodat ze niet zwart 'gaten'
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * .7 + vec3(.069, .089, .107), glassK);
        ${kind === 'bridges' ? `
          vec2 dir = wallNormal.xz/max(length(wallNormal.xz),.001);
          vec2 face = vec2(dot(wallPoint.xz,vec2(dir.y,-dir.x)),wallPoint.y);
          float base = (1.-smoothstep(8.,13.,wallPoint.y))*(1.-smoothstep(.3,.72,abs(vWallY)));
          diffuseColor.rgb = mix(diffuseColor.rgb,texture2D(castConcrete,face/3.).rgb,base);
          glassK *= 1.-base;` : ''}
        applyGlazing(diffuseColor.rgb, glassK);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .19, glassK);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1. - glassK * .85; totalEmissiveRadiance += roomLight;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = mix(material.specularColor, vec3(.105, .135, .165), glassK);\nmaterial.specularF90 = 1.;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= 1. + glassK * .65;');
  };
  mat.customProgramCacheKey = () => 'facade-glass-' + kind;
  return mat;
}

/* ---------------- gebouw- en brugchunks ---------------- */
const roofMatFlat = () => pbr('roof_flat', {color: 0x9a968e, size: 4});
// Alleen de ongetextureerde hoogbouw krijgt een vervangende gevel.
let towerWall;
function plainWallMat(tower) {
  if (!tower) return pbr('concrete', {color: 0xb9b7b0, size: 3, anti: 'tone'});
  if (towerWall) return towerWall;
  towerWall = pbr('concrete', {color: 0xddd8cf, size: 3});
  towerWall.onBeforeCompile = sh => {
    glazing(sh, evening, true);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        float panel = smoothstep(5.,8.,wallPoint.y)*(1.-smoothstep(.2,.5,abs(wallNormal.y)));
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.064,.091,.115),panel);
        applyGlazing(diffuseColor.rgb,panel);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor,.24,panel);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal,nonPerturbedNormal,panel));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += roomLight;`);
  };
  towerWall.customProgramCacheKey = () => 'concrete-tower';
  return towerWall;
}
async function loadBuildingChunk(kind, info, ch) {
  const emcZones = kind === 'buildings' ? RW.emcZones : null;
  const g = await gltf.loadAsync(`${WURL}${kind}/${info.key}.glb`);
  g.scene.updateMatrixWorld(true);
  const list = [];
  g.scene.traverse(o => { if (o.isMesh) list.push(o); });
  const root = new THREE.Group();
  for (const src of list) {
    const baked = bakeWorld(src.geometry, src.matrixWorld);
    if (emcZones?.length) RW.stats.emcCulled += cullGeometry(baked, emcZones);   // Erasmus MC: eigen replica i.p.v. fotomodel (emc.js)
    const o = new THREE.Mesh(baked, src.material);
    o.matrixAutoUpdate = false;
    root.add(o);
    o.castShadow = true; o.receiveShadow = true;
    const m = o.material;
    if (m.map) {
      m.map.anisotropy = aniso;
      const mat = facadeMaterial(m.map, kind);
      facadeMats.push(mat);
      o.material = mat;
      if (info.hi) { ch.bld.push({mesh: o, mat, lo: m.map, hiUrl: `${WURL}${kind}/${info.hi}`, hi: null}); }
    } else {
      // effen delen: daken (naar boven) krijgen dakbedekking, wanden beton
      const geo = o.geometry;
      if (geo.attributes.color) geo.deleteAttribute('color');
      if (kind === 'bridges') {
        // brugdekken: bovenvlakken per BGT-oppervlakteklasse (asfalt, stoep, fietspad), zijkanten beton/staal
        splitBridge(geo);
        worldUV(geo, 3);
        o.material = bridgeMaterials();
      } else {
        splitByNormal(geo);
        worldUV(geo, 3);
        o.material = [roofMatFlat(), plainWallMat(geo.boundingBox.max.y>30)];
      }
    }
  }
  scene.add(root);
  root.updateMatrixWorld(true);
  RW.stats.buildings++;
}
// Erasmusbrug: pyloon, tuien en dekranden in het lichtblauw van de brug; overige kunstwerken in beton
const ERASMUS = {cx: -64, cz: -93, ax: .8106, az: .5856, len: 330, half: 26};
RW.erasmus = ERASMUS;
function nearErasmus(x, z) {
  const dx = x - ERASMUS.cx, dz = z - ERASMUS.cz, t = dx * ERASMUS.ax + dz * ERASMUS.az, o = -dx * ERASMUS.az + dz * ERASMUS.ax;
  return t > -300 && t < ERASMUS.len + 80 && Math.abs(o) < 40;
}
let bridgeMats = null;
function bridgeMaterials() {
  if (bridgeMats) return bridgeMats;
  bridgeMats = [
    pbr('asphalt', {color: 0x6f6f6f, size: 6, normal: 1}),                 // 0 rijbaan
    pbr('stoep', {color: 0xa2a2a0, size: 1.2, anti: 'tone'}),             // 1 stoep/plein
    pbr('asphalt_clean', {color: 0x9a4436, size: 5, normal: .8}),          // 2 fietspad (rood)
    pbr('concrete', {color: 0x86847e, size: 3, env: .5, anti: 'tone'}),     // 3 beton (zijkanten, landhoofden)
    new THREE.MeshStandardMaterial({color: 0xa9c3d3, roughness: .38, metalness: .35, envMapIntensity: .9}), // 4 Erasmus-lichtblauw staal
    pbr('concrete', {color: 0x8e8c86, size: 3, env: .5}),                  // 5 beton boven (water/overig)
  ];
  return bridgeMats;
}
function splitBridge(geo) {
  const idx = geo.index ? geo.index.array : null, n = geo.attributes.normal, p = geo.attributes.position;
  const tri = idx ? idx.length / 3 : p.count / 3;
  const lists = [[], [], [], [], [], []];
  for (let t = 0; t < tri; t++) {
    const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
    const ny = (n.getY(a) + n.getY(b) + n.getY(c)) / 3;
    const cx = (p.getX(a) + p.getX(b) + p.getX(c)) / 3, cz = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3, cy = (p.getY(a) + p.getY(b) + p.getY(c)) / 3;
    const er = nearErasmus(cx, cz);
    let k;
    if (ny > .7) {
      const sc = RW.surf(cx, cz);
      k = sc === SURF.ASPHALT ? 0 : sc === SURF.BIKE ? 2 : (sc === SURF.TILES || sc === SURF.PAVING || sc === SURF.KLINKER) ? 1 : 5;
      // hoge vlakken (pyloon-top, tuien) horen niet bij het dek
      if (er && cy > RW.deckAt(cx, cz) + 2.5) k = 4;
    } else k = er && cy > RW.deckAt(cx, cz) + .8 ? 4 : 3;
    lists[k].push(a, b, c);
  }
  const total = lists.reduce((s, l) => s + l.length, 0);
  const all = new (p.count > 65535 ? Uint32Array : Uint16Array)(total);
  geo.clearGroups();
  let off = 0;
  lists.forEach((l, k) => { all.set(l, off); if (l.length) geo.addGroup(off, l.length, k); off += l.length; });
  geo.setIndex(new THREE.BufferAttribute(all, 1));
}
function splitByNormal(geo) {
  const idx = geo.index ? geo.index.array : null, n = geo.attributes.normal, p = geo.attributes.position;
  const tri = idx ? idx.length / 3 : p.count / 3;
  const up = [], side = [];
  for (let t = 0; t < tri; t++) {
    const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
    const ny = (n.getY(a) + n.getY(b) + n.getY(c)) / 3;
    (ny > .55 ? up : side).push(a, b, c);
  }
  const all = new (p.count > 65535 ? Uint32Array : Uint16Array)(up.length + side.length);
  all.set(up, 0); all.set(side, up.length);
  geo.setIndex(new THREE.BufferAttribute(all, 1));
  geo.clearGroups();
  geo.addGroup(0, up.length, 0);
  geo.addGroup(up.length, side.length, 1);
}

/* ---------------- verre grond (kaartbeeld op hoogteraster) ---------------- */
let farMat = null;
function buildFarTerrain(nx, nz) {
  const tex = new THREE.Texture(RW.mapImage);
  tex.needsUpdate = true; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso;
  farMat = new THREE.MeshStandardMaterial({map: tex, color: 0xb8b4ad, roughness: .95, envMapIntensity: .3});
  const CS = RW.chunkSize, STEP = 6.25, N = Math.round(CS / STEP);
  const W = T.width * T.cell, H = T.height * T.cell;
  for (const ch of RW.chunks.values()) {
    const x0 = T.x0 + ch.cx * CS, z0 = T.z0 + ch.cz * CS;
    const pos = new Float32Array((N + 1) * (N + 1) * 3), uv = new Float32Array((N + 1) * (N + 1) * 2);
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const x = x0 + i * STEP, z = z0 + j * STEP, k = j * (N + 1) + i;
      let y = RW.groundAt(x, z);
      if (RW.water(x, z)) y = RW.waterLevel;
      pos[k * 3] = x; pos[k * 3 + 1] = y - .08; pos[k * 3 + 2] = z;
      uv[k * 2] = (x - T.x0) / W; uv[k * 2 + 1] = 1 - (z - T.z0) / H;
    }
    const index = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
      index.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, farMat);
    m.receiveShadow = true;
    scene.add(m);
    ch.far = m;
  }
}

/* ---------------- grond-chunks (streaming) ---------------- */
async function loadGroundChunk(ch) {
  ch.gState = 1;
  try {
    const g = await gltf.loadAsync(`${WURL}ground/${ch.groundFile}`);
    if (ch.gState !== 1) return; // intussen weer verwijderd
    const group = new THREE.Group();
    g.scene.updateMatrixWorld(true);
    const list = [];
    g.scene.traverse(o => { if (o.isMesh) list.push(o); });
    for (const o of list) {
      const cls = +(o.material.name || 's6').slice(1);
      const mat = surfaceMaterial(cls);
      const geo = bakeWorld(o.geometry, o.matrixWorld);
      worldUV(geo, cls === SURF.WATER ? 1 : (mat.userData.tileSize || 2)); // water: UV in meters (golfschaal via repeat)
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      mesh.castShadow = cls === SURF.CURB || cls === SURF.WALL;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      o.material.dispose?.();
    }
    // straatmeubilair voor dit vak
    const props = buildProps(ch, RW);
    if (props) group.add(props);
    // winkelpuien op straatniveau
    try { const sf = buildStorefronts(ch, RW); if (sf) group.add(sf); } catch (e) { console.warn('winkelpuien', ch.key, e); }
    ch.details = [];
    group.traverse(o => {
      if (!o.userData.range) return;
      ch.details.push(o);
      // Houd bronmatrices intact bij het in- en uitlopen van het vak.
      if (o.isInstancedMesh) {
        o.userData.source = o.instanceMatrix.array.slice();
        if (o.instanceColor) o.userData.colors = o.instanceColor.array.slice();
      }
    });
    scene.add(group);
    ch.ground = group; ch.gState = 2;
    // verre grond blijft als vangnet onder het detail (gaten in de BGT-vlakken), iets verzonken
    if (ch.far) { ch.far.position.y = -.45; ch.far.updateMatrix(); }
    RW.stats.ground++;
  } catch (e) {
    console.warn('grond', ch.key, e);
    ch.gState = 0;
  }
}
function unloadGroundChunk(ch) {
  for(const site of ch.services||[])services.delete(site);
  ch.services=null;
  if (ch.ground) {
    scene.remove(ch.ground);
    ch.ground.traverse(o => {
      if (o.isMesh || o.isLine) {
        if (o.isInstancedMesh) o.dispose();
        if (!o.userData.sharedGeometry) o.geometry.dispose();
        if (o.userData.ownMaterial) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
      }
    });
    ch.details = null;
    ch.ground = null;
    RW.stats.ground--;
  }
  ch.gState = 0;
  if (ch.far) { ch.far.position.y = 0; ch.far.updateMatrix(); }
}

/* ---------------- per frame ---------------- */
let checkT = 0, loading = 0;
const GROUND_IN = 430, GROUND_OUT = 560, HI_IN = 360, HI_OUT = 480;
export function updateRealWorld(camera, dt, t, night = 0) {
  if (!RW.ready) return;
  evening.value = night;
  updatePropsNight(night, dt);
  updateStorefrontsNight(night);
  if (waterMat) waterMat.userData.u.wTime.value = t;
  checkT -= dt;
  if (checkT > 0) return;
  checkT = .25;
  const cx = camera.position.x, cz = camera.position.z;
  const want = [];
  for (const ch of RW.chunks.values()) {
    const d = Math.hypot(ch.x - cx, ch.z - cz) - RW.chunkSize * .5;
    for (const mesh of ch.details || []) {
      const sphere = mesh.boundingSphere;
      mesh.visible = camera.position.distanceToSquared(sphere.center) <
        (sphere.radius + mesh.userData.range) ** 2;
      const source = mesh.userData.source;
      if (!mesh.visible || !source) continue;
      const target = mesh.instanceMatrix;
      const ids = mesh.userData.sourceIds ??= Int32Array.from({length:source.length/16},(_,i)=>i);
      let count = 0, changed = false;
      for (let i = 0; i < source.length; i += 16) {
        const d2 = (source[i+12]-cx)**2 + (source[i+14]-cz)**2;
        if (d2 > mesh.userData.range ** 2) continue;
        const dst = count++ * 16;
        if (ids[dst/16] === i/16) continue;
        ids[dst/16] = i/16;
        changed = true;
        target.array.set(source.subarray(i,i+16), dst);
        if (mesh.instanceColor) {
          const c = i / 16 * 3;
          mesh.instanceColor.array.set(mesh.userData.colors.subarray(c,c+3),dst/16*3);
        }
      }
      mesh.count = count;
      mesh.visible = count > 0;
      if (changed) {
        target.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
    if (ch.groundFile) {
      if (d < GROUND_IN && ch.gState === 0) want.push([d, ch]);
      else if (d > GROUND_OUT && ch.gState === 2) unloadGroundChunk(ch);
      else if (d > GROUND_OUT && ch.gState === 1) ch.gState = 0;
    }
    // scherpe gevelatlas
    if (ch.bld.length) {
      if (d < HI_IN && ch.hiState === 0) {
        ch.hiState = 1;
        for (const b of ch.bld) {
          if (b.hi) continue;
          texLoader.load(b.hiUrl, tex => {
            tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso;
            if (ch.hiState === 0) { tex.dispose(); return; }
            b.hi = tex; b.mat.map = tex; b.mat.needsUpdate = true; RW.stats.hiTex++;
          });
        }
      } else if (d > HI_OUT && ch.hiState === 1) {
        ch.hiState = 0;
        for (const b of ch.bld) if (b.hi) { b.mat.map = b.lo; b.mat.needsUpdate = true; b.hi.dispose(); b.hi = null; RW.stats.hiTex--; }
      }
    }
  }
  want.sort((a, b) => a[0] - b[0]);
  for (const [, ch] of want) {
    if (loading >= 3) break;
    loading++;
    loadGroundChunk(ch).finally(() => loading--);
  }
}
// wacht tot de grond rond een punt geladen is (start van het spel)
export async function preloadAround(x, z, r = 300) {
  const list = [...RW.chunks.values()].filter(ch => ch.groundFile && Math.hypot(ch.x - x, ch.z - z) < r + RW.chunkSize * .5);
  await Promise.all(list.map(ch => ch.gState === 0 ? loadGroundChunk(ch) : null));
}
