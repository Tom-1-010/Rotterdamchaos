// Panden rond het Stadhuisplein: eigen replica's in plaats van het (wazige) 3D Rotterdam-fotomodel.
// Geometrie: 3D BAG LoD 2.2 (CC BY 4.0, 3DGI et al.) via tools/stadhuisplein/build.mjs → public/world/stadhuisplein/panden.json.
// Gevelstijlen: bepaald op Mapillary-straatbeelden 2016–2025 (zie docs/STADHUISPLEIN.md): kleuren, traveebreedte,
// verdiepingshoogte, raamverhouding, borstweringen, plint (winkelpui/arcade/horeca), luifels en betonskelet-reliëf.
// Muren dragen (u, y) in meters; hier krijgen ze per stijl een UV zodat traveeën precies op de gevelbreedte passen.
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {prepareZones} from './emc-data.js';

export const PANDEN_URL = ((import.meta.env && import.meta.env.BASE_URL) || '/') + 'world/stadhuisplein/panden.json';
let data = null;
export const pandRings = () => (data ? data.panden.map(p => p.ring) : []);
/** Laadt panden.json; geeft uitsnijzones (voetafdrukken) terug voor het fotomodel, of null. */
export async function loadPleinPanden(url = PANDEN_URL) {
  try {
    const r = await fetch(url); if (!r.ok) throw new Error(r.status);
    data = await r.json();
    return prepareZones(data.panden.map(p => ({ring: p.ring})), .9);
  } catch (e) { console.warn('stadhuisplein-panden niet geladen', e.message); return null; }
}

/* ---------------- stijlen (maten in m, naar Mapillary) ---------------- */
// bay = traveebreedte, floor = verdiepingshoogte, win = [onderkant, hoogte] van het raam binnen de verdieping,
// winW = raambreedte als fractie van de travee, frame = skelet/gevelkleur, spandrel = borstwering, glass = glas,
// mull = kozijnkleur, ribbon = doorlopende raamstrook, cols/beams = 3D-reliëf {w,d}, plinth = puitype.
export const STYLES = {
  zuid: {bay: 1.75, floor: 3.35, win: [1.0, 1.85], winW: .8, frame: '#b9ae98', spandrel: '#7a4a3f', granite: true, glass: '#31465a', mull: '#1d2124',
    cols: {w: .26, d: .2}, beams: {h: .3, d: .16}, plinth: 'zuid', canopy: {y: 3.9, d: 1.5, h: .32, color: '#26292c'}},
  toren: {bay: 1.8, floor: 3.4, win: [.95, 1.95], winW: .78, frame: '#a29e95', spandrel: '#8c887f', glass: '#2b3946', mull: '#2a2d30',
    cols: {w: .22, d: .18}, beams: {h: .26, d: .12}, plinth: 'bank'},
  lijnbaan: {bay: 2.4, floor: 3.6, win: [1.0, 1.7], winW: .97, ribbon: true, frame: '#aaa69d', spandrel: '#b3afa6', glass: '#24303a', mull: '#3a3d40',
    plinth: 'arcade'},
  glasdoos: {bay: 1.5, floor: 3.4, win: [.35, 2.75], winW: .96, ribbon: true, frame: '#cdc9c0', spandrel: '#d4d0c7', glass: '#3b4f5e', mull: '#c4c6c8',
    plinth: 'glas'},
  witraster: {bay: 1.6, floor: 3.1, win: [.9, 1.75], winW: .86, frame: '#dcdad3', spandrel: '#d2d0c9', glass: '#46596a', mull: '#d9dadb',
    cols: {w: .2, d: .32}, beams: {h: .22, d: .32}, plinth: 'horeca'},
  wit: {bay: 1.25, floor: 3.1, win: [1.05, 1.45], winW: .93, ribbon: true, frame: '#dedcd5', spandrel: '#d6d4cd', glass: '#4b5d6c', mull: '#e4e4e2',
    beams: {h: .12, d: .08}, plinth: 'horeca'},
  raster: {bay: 1.8, floor: 3.5, win: [.75, 2.1], winW: .8, frame: '#e1e0db', spandrel: '#d8d7d2', glass: '#4f6b6b', mull: '#c9cbcb',
    cols: {w: .3, d: .34}, beams: {h: .34, d: .3}, plinth: 'arcade2'},
};
const TB = 8, TF = 4; // textuurtegel: 8 traveeën × 4 verdiepingen (variatie in verlichting/zonwering)

function hash(i) { let x = (i + 1) * 2654435761 >>> 0; x ^= x >>> 13; x = Math.imul(x, 1274126177) >>> 0; return (x >>> 0) / 4294967296; }
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, srgb) { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }
const shade = (hex, k) => { const c = new THREE.Color(hex); c.multiplyScalar(k); return '#' + c.getHexString(); };
function noise(g, w, h, a, seed) { // fijne korrel (beton/graniet)
  const n = Math.floor(w * h / 60);
  for (let i = 0; i < n; i++) { const r = hash(seed + i * 3); g.fillStyle = r > .5 ? `rgba(255,255,255,${a * hash(i * 7 + seed)})` : `rgba(0,0,0,${a * hash(i * 5 + seed)})`; g.fillRect(hash(i + seed * 9) * w, hash(i * 11 + seed) * h, 2, 2); }
}

/* ---------------- gevel-textuur bovenbouw ---------------- */
function upperTextures(S, seed) {
  const ppm = Math.min(64, 1024 / (S.bay * TB), 1024 / (S.floor * TF));
  const bw = Math.round(S.bay * ppm), fh = Math.round(S.floor * ppm), W = bw * TB, H = fh * TF;
  const [c, g] = canvas(W, H), [ce, ge] = canvas(W, H), [cr, gr] = canvas(W, H);
  g.fillStyle = S.frame; g.fillRect(0, 0, W, H); noise(g, W, H, .05, seed);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H);
  gr.fillStyle = 'rgb(0,225,0)'; gr.fillRect(0, 0, W, H); // G = ruwheid (0,88)
  const wy0 = S.win[0] * ppm, wh = S.win[1] * ppm;
  for (let f = 0; f < TF; f++) {
    const y0 = H - (f + 1) * fh; // canvas-y loopt omlaag; v=0 onderaan
    // borstwering
    const sp = S.granite ? S.spandrel : S.spandrel;
    g.fillStyle = sp; g.fillRect(S.ribbon ? 0 : bw * (1 - S.winW) / 2, y0 + fh - wy0, S.ribbon ? W : W, wy0 * .82);
    if (S.granite) { // roodbruin graniet: gevlamd
      for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${hash(i + f) > .5 ? '40,20,15' : '170,120,100'},.18)`; g.fillRect(hash(i * 3 + f) * W, y0 + fh - wy0 + hash(i * 7) * wy0 * .8, 3, 2); }
    }
    for (let b = 0; b < TB; b++) {
      const id = seed * 131 + f * 17 + b, cw = bw * S.winW, x0 = b * bw + (bw - cw) / 2, wy = y0 + fh - wy0 - wh;
      if (!S.ribbon && S.granite) { g.fillStyle = S.spandrel; g.fillRect(x0, y0 + fh - wy0, cw, wy0 * .8); }
      // glas met lucht-reflectie (verloop) en soms zonwering/gordijn
      const gr2 = g.createLinearGradient(0, wy, 0, wy + wh);
      gr2.addColorStop(0, shade(S.glass, 1.55)); gr2.addColorStop(.45, S.glass); gr2.addColorStop(1, shade(S.glass, .75));
      g.fillStyle = gr2; g.fillRect(x0, wy, cw, wh);
      const blind = hash(id * 5);
      if (blind < .28) { g.fillStyle = blind < .12 ? 'rgba(225,222,210,.85)' : 'rgba(200,205,210,.7)'; g.fillRect(x0, wy, cw, wh * (.25 + hash(id) * .6)); }
      gr.fillStyle = 'rgb(0,20,0)'; gr.fillRect(x0, wy, cw, wh);
      // kozijn + roeden
      g.strokeStyle = S.mull; g.lineWidth = Math.max(2, ppm * .06); g.strokeRect(x0, wy, cw, wh);
      g.fillStyle = S.mull;
      if (S.ribbon) g.fillRect(x0 + cw - 1, wy, Math.max(2, ppm * .05), wh);
      else { g.fillRect(x0 + cw * .5 - 1, wy, Math.max(2, ppm * .045), wh); g.fillRect(x0, wy + wh * .22, cw, Math.max(2, ppm * .04)); }
      // nachtverlichting: ±35 % van de kantoren/woningen brandt
      const lit = hash(id * 13 + 7);
      if (lit < .36) { ge.fillStyle = lit < .1 ? '#ffd9a0' : lit < .25 ? '#fff0d0' : '#cfe0ff'; ge.globalAlpha = .55 + hash(id) * .45; ge.fillRect(x0 + 2, wy + 2, cw - 4, wh - 4); ge.globalAlpha = 1; }
    }
    // verdiepingslijn (schaduwvoeg)
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, y0 + fh - 2, W, 2);
  }
  // lichte vervuiling onderaan elke regel (regenstrepen)
  for (let i = 0; i < W; i += 3) { g.fillStyle = `rgba(60,55,50,${.05 * hash(i + seed)})`; g.fillRect(i, 0, 2, H); }
  return {map: tex(c, true), emissiveMap: tex(ce, true), roughnessMap: tex(cr, false), rep: [S.bay * TB, S.floor * TF]};
}

/* ---------------- plint-textuur (winkelpuien) ---------------- */
const PLW = 7.2; // breedte van een pui-module (m)
function plinthTextures(kind, GH, seed) {
  const ppm = 64, W = Math.round(PLW * ppm), H = Math.round(GH * ppm);
  const [c, g] = canvas(W, H), [ce, ge] = canvas(W, H), [cr, gr] = canvas(W, H);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H); gr.fillStyle = 'rgb(0,200,0)'; gr.fillRect(0, 0, W, H);
  const P = {
    zuid: {pier: '#6b3b31', frame: '#1c1f22', fascia: '#2a2c2f', piers: 1.0, transom: 3.0},   // rood graniet + donkere puien
    bank: {pier: '#8f8b83', frame: '#2b2e31', fascia: '#3a3f44', piers: .8, transom: 3.2},
    arcade: {pier: '#4a4c4f', frame: '#2a2c2e', fascia: '#9c988f', piers: .6, transom: 2.9},
    glas: {pier: '#d7d8d8', frame: '#cfd1d2', fascia: '#cfcbc2', piers: .25, transom: 4.2},
    horeca: {pier: '#d9d7d0', frame: '#3b3530', fascia: '#e9e7e1', piers: .5, transom: 2.8},
    arcade2: {pier: '#2b2f33', frame: '#24282b', fascia: '#2b2f33', piers: .45, transom: 3.6, double: true},
  }[kind] || {pier: '#888', frame: '#333', fascia: '#666', piers: .6, transom: 3};
  g.fillStyle = P.pier; g.fillRect(0, 0, W, H); noise(g, W, H, .08, seed);
  if (kind === 'zuid') for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${hash(i) > .5 ? '30,12,8' : '190,130,110'},.22)`; g.fillRect(hash(i * 3) * W, hash(i * 7) * H, 3, 2); }
  const px = m => m * ppm, yOf = m => H - m * ppm;
  const pw = px(P.piers), gx0 = pw / 2, gx1 = W - pw / 2;
  const top = Math.min(GH - .45, P.double ? GH - .3 : P.transom + .9);
  // glaspui met binnenlicht
  const inner = g.createLinearGradient(0, yOf(top), 0, yOf(0));
  inner.addColorStop(0, '#3d4a54'); inner.addColorStop(.6, '#2a3036'); inner.addColorStop(1, '#4a4038');
  g.fillStyle = inner; g.fillRect(gx0, yOf(top), gx1 - gx0, px(top) - px(.08));
  gr.fillStyle = 'rgb(0,18,0)'; gr.fillRect(gx0, yOf(top), gx1 - gx0, px(top));
  // winkelinhoud: schappen/rekken als vage blokken
  for (let i = 0; i < 14; i++) { const x = gx0 + hash(seed + i) * (gx1 - gx0 - 30), h = px(.6 + hash(i * 3 + seed) * 1.2); g.fillStyle = `hsla(${20 + hash(i * 5 + seed) * 40},12%,${28 + hash(i) * 22}%,.4)`; g.fillRect(x, yOf(.25) - h, 20 + hash(i * 9) * 40, h); }
  // spiegeling bovenin
  g.fillStyle = 'rgba(200,215,230,.18)'; g.beginPath(); g.moveTo(gx0, yOf(top)); g.lineTo(gx0 + px(2.2), yOf(top)); g.lineTo(gx0 + px(.6), yOf(top * .45)); g.lineTo(gx0, yOf(top * .45)); g.fill();
  ge.fillStyle = kind === 'horeca' ? '#ffb870' : '#ffd9a8'; ge.globalAlpha = .6; ge.fillRect(gx0, yOf(top), gx1 - gx0, px(top)); ge.globalAlpha = 1;
  // kozijnen: stijlen om de 1,8 m, kalf op transom, deur in het midden
  g.fillStyle = P.frame; const fw = Math.max(4, px(.08));
  for (let x = gx0; x <= gx1 + 1; x += (gx1 - gx0) / 4) g.fillRect(x - fw / 2, yOf(top), fw, px(top));
  g.fillRect(gx0, yOf(Math.min(P.transom, top - .2)) - fw / 2, gx1 - gx0, fw);
  if (P.double) g.fillRect(gx0, yOf(GH / 2) - fw, gx1 - gx0, fw * 2);
  g.fillRect(gx0, yOf(.12), gx1 - gx0, px(.12));
  const dx = (gx0 + gx1) / 2; g.fillRect(dx - px(.75), yOf(2.25), fw, px(2.25)); g.fillRect(dx + px(.75), yOf(2.25), fw, px(2.25)); g.fillRect(dx - px(.75), yOf(2.25), px(1.5), fw);
  g.fillStyle = '#c9c9c9'; g.fillRect(dx - px(.05), yOf(1.2), px(.1), px(.25)); // deurgreep
  // band boven de pui (gevelband/reclamestrook)
  if (!P.double) { g.fillStyle = P.fascia; g.fillRect(0, yOf(GH), W, px(GH - top)); }
  // rolluikkast bij de zuidwand
  if (kind === 'zuid') { g.fillStyle = '#9a9690'; g.fillRect(gx0, yOf(top) - px(.25), gx1 - gx0, px(.25)); }
  return {map: tex(c, true), emissiveMap: tex(ce, true), roughnessMap: tex(cr, false), rep: [PLW, GH]};
}

/* ---------------- materialen ---------------- */
const mats = {};
const nightMats = [];
function facadeMat(t, env = .9, glow = 1.25) {
  const m = new THREE.MeshStandardMaterial({map: t.map, roughnessMap: t.roughnessMap, roughness: 1, metalness: 0, emissive: 0xffffff, emissiveMap: t.emissiveMap, emissiveIntensity: 0, envMapIntensity: env});
  m.userData.glow = glow; nightMats.push(m); return m;
}
function styleMats(key, GH) {
  const id = key + GH;
  if (mats[id]) return mats[id];
  const S = STYLES[key], seed = Object.keys(STYLES).indexOf(key) + 1;
  const up = upperTextures(S, seed), pl = plinthTextures(S.plinth, GH, seed * 7);
  mats[id] = {S, up, pl, upper: facadeMat(up), plinth: facadeMat(pl, 1.1, .45),
    relief: new THREE.MeshStandardMaterial({color: S.frame, roughness: .85, envMapIntensity: .5})};
  return mats[id];
}

/* ---------------- geometrie ---------------- */
// polygoon (convex) knippen tegen halfvlak a*u + b*y <= c
function clipHalf(poly, a, b, c) {
  const out = [], ins = p => a * p[0] + b * p[1] <= c + 1e-6;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], ip = ins(p), iq = ins(q);
    if (ip) out.push(p);
    if (ip !== iq) { const t = (c - a * p[0] - b * p[1]) / (a * (q[0] - p[0]) + b * (q[1] - p[1])); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out.length >= 3 ? out : null;
}
// driehoek min rechthoekig gat [u0,u1]×[-∞,yc] → convexe stukken
export function subtractHole(tri, u0, u1, yc) {
  const out = [];
  const L = clipHalf(tri, 1, 0, u0); if (L) out.push(L);
  const R = clipHalf(tri, -1, 0, -u1); if (R) out.push(R);
  let M = clipHalf(tri, -1, 0, -u0); if (M) M = clipHalf(M, 1, 0, u1); if (M) M = clipHalf(M, 0, -1, -yc); if (M) out.push(M);
  return out;
}
class Buf {
  constructor() { this.p = []; this.uv = []; this.n = []; }
  tri(a, b, c, ua, ub, uc, n) { this.p.push(...a, ...b, ...c); this.uv.push(...ua, ...ub, ...uc); this.n.push(...n, ...n, ...n); }
  geo() {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
}
function boxGeo(parts, cx, cy, cz, sx, sy, sz, yaw) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(cx, cy, cz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1)));
  parts.push(g);
}

let group = null;
export const pandenInfo = {built: false, panden: 0, walls: 0, tris: 0};
export function buildPleinPanden(scene, RW) {
  if (!data || group) return pandenInfo;
  group = new THREE.Group(); group.name = 'stadhuisplein-panden';
  const roofBuf = new Buf();
  const perMat = new Map(); // material → Buf
  const reliefParts = new Map(); // material → [geo]
  const bufFor = m => { if (!perMat.has(m)) perMat.set(m, new Buf()); return perMat.get(m); };
  const relFor = m => { if (!reliefParts.has(m)) reliefParts.set(m, []); return reliefParts.get(m); };
  const darkMat = new THREE.MeshStandardMaterial({color: 0x24272a, roughness: .55, metalness: .4});
  for (const P of data.panden) {
    const M = styleMats(P.style, P.ground), S = M.S, GH = P.ground, g0 = P.g;
    for (const W of P.walls) {
      const [nx, nz] = W.n, ux = nz, uz = -nx, [ox, oz] = W.o, n3 = [nx, 0, nz];
      const nb = Math.max(1, Math.round(W.len / S.bay)), kb = (S.bay * nb) / W.len; // traveeën passend op de gevel
      const np = Math.max(1, Math.round(W.len / PLW)), kp = (PLW * np) / W.len;
      const yaw = Math.atan2(nx, nz);
      // gat voor begaanbare interieurs (deur/pui van De Après Skihut) op deze muur
      let hole = null;
      for (const I of RW.interiors || []) {
        const fx = I.doorWorld?.[0], fz = I.doorWorld?.[1]; if (fx === undefined) continue;
        const d = (fx - ox) * nx + (fz - oz) * nz, u = (fx - ox) * ux + (fz - oz) * uz;
        if (Math.abs(d) < 1.5 && u > -I.hw && u < W.len + I.hw) {
          const [cu] = [(I.cx - ox) * ux + (I.cz - oz) * uz];
          hole = [cu - I.hw - .3, cu + I.hw + .3, I.ceil - g0 + 2.8];
        }
      }
      const emit = (arr, mat, uvf) => {
        const B = bufFor(mat);
        for (let i = 0; i < arr.length; i += 6) {
          let polys = [[[arr[i], arr[i + 1]], [arr[i + 2], arr[i + 3]], [arr[i + 4], arr[i + 5]]]];
          if (hole) polys = subtractHole(polys[0], hole[0], hole[1], hole[2]);
          for (const poly of polys) for (let k = 1; k < poly.length - 1; k++) {
            const tri = [poly[0], poly[k], poly[k + 1]];
            if ((tri[1][0] - tri[0][0]) * (tri[2][1] - tri[0][1]) - (tri[2][0] - tri[0][0]) * (tri[1][1] - tri[0][1]) < 0) tri.reverse(); // voorkant naar buiten
            const pts = tri.map(([u, y]) => [ox + ux * u, g0 + y, oz + uz * u]), uvs = tri.map(uvf);
            B.tri(pts[0], pts[1], pts[2], uvs[0], uvs[1], uvs[2], n3);
          }
        }
      };
      emit(W.upper, M.upper, ([u, y]) => [u * kb / M.up.rep[0], (y - GH) / M.up.rep[1]]);
      emit(W.plinth, M.plinth, ([u, y]) => [u * kp / M.pl.rep[0], y / M.pl.rep[1]]);
      pandenInfo.walls++;
      if (!W.street) continue;
      // ---- 3D-reliëf op straatgevels ----
      const top = W.top, bay = W.len / nb, R = relFor(M.relief), y0 = g0 + GH;
      const at = (u, d) => [ox + ux * u + nx * d, oz + uz * u + nz * d];
      if (S.cols && top - GH > 2) for (let b = 0; b <= nb; b++) {
        const u = Math.min(W.len - S.cols.w / 2, Math.max(S.cols.w / 2, b * bay));
        if (hole && u > hole[0] && u < hole[1]) continue;
        const [x, z] = at(u, S.cols.d / 2); boxGeo(R, x, (y0 + g0 + top) / 2, z, S.cols.w, top - GH, S.cols.d, yaw);
      }
      if (S.beams && top - GH > 2) for (let y = GH; y < top - .5; y += S.floor) {
        const [x, z] = at(W.len / 2, S.beams.d / 2); boxGeo(R, x, g0 + y + S.beams.h / 2, z, W.len, S.beams.h, S.beams.d, yaw);
      }
      // dakrand (boeiboord/kopgevel)
      { const [x, z] = at(W.len / 2, .12); boxGeo(R, x, g0 + top - .25, z, W.len + .1, .5, .3, yaw); }
      // plintafsluiting en luifel
      if (!hole) {
        const [x, z] = at(W.len / 2, .1); boxGeo(relFor(darkMat), x, g0 + GH - .12, z, W.len, .24, .22, yaw);
        if (S.canopy) { const c = S.canopy, [cx, cz] = at(W.len / 2, c.d / 2); boxGeo(relFor(darkMat), cx, g0 + c.y, cz, W.len - .4, c.h, c.d, yaw); }
      }
    }
    // dak
    for (let i = 0; i < P.roof.length; i += 9) {
      const a = P.roof.slice(i, i + 3), b = P.roof.slice(i + 3, i + 6), c = P.roof.slice(i + 6, i + 9);
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      if (n[1] < 0) { n = n.map(v => -v); roofBuf.tri(a, c, b, [a[0] / 4, a[2] / 4], [c[0] / 4, c[2] / 4], [b[0] / 4, b[2] / 4], norm(n)); }
      else roofBuf.tri(a, b, c, [a[0] / 4, a[2] / 4], [b[0] / 4, b[2] / 4], [c[0] / 4, c[2] / 4], norm(n));
    }
    pandenInfo.panden++;
  }
  const add = (geo, mat, shadow = true) => {
    if (!geo) return;
    const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m);
    pandenInfo.tris += geo.attributes.position.count / 3;
  };
  for (const [mat, B] of perMat) add(B.geo(), mat);
  for (const [mat, parts] of reliefParts) add(mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g)), mat);
  add(roofBuf.geo(), RW.pbr ? RW.pbr('roof_flat', {color: 0x8f8b84, size: 4}) : new THREE.MeshStandardMaterial({color: 0x8f8b84}));
  scene.add(group);
  pandenInfo.built = true;
  return pandenInfo;
}
function norm(n) { const l = Math.hypot(...n) || 1; return n.map(v => v / l); }

/** Nachtlicht: verlichte ramen en winkelpuien (f = 0 dag … 1 nacht). */
let pandenNightF = -99, pandenNightCount = -1;
export function setPandenNight(f) {
  if (Math.abs(f - pandenNightF) < .01 && nightMats.length === pandenNightCount) return;
  pandenNightF = f; pandenNightCount = nightMats.length;
  for (const m of nightMats) m.emissiveIntensity = f * m.userData.glow;
}
