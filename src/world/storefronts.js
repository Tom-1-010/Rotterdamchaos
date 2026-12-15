// Winkelpuien op straatniveau langs de echte pandcontouren (BGT, PDOK).
//
// Een pandgevel krijgt een pui als het contoursegment aan een stoep/plein grenst en het pand
// hoog genoeg is (> 5 m). Per segment: hardstenen plint, aluminium kozijnen met stijlen en
// kalf, glazen etalages met 'interior mapping' (een ingebeelde winkelruimte met achterwand,
// zijwanden, vloer en verlichte plafondpanelen, berekend in de shader; geen extra geometrie),
// een entree met deur en duwstang, een gevelreclamebord en soms een zonneluifel.
// Alles wordt per wereldchunk samengevoegd tot een handvol draw calls.
import * as THREE from 'three';
import {pointGrid} from './osm-data.js';
import {inPlein} from './stadhuisplein.js';
import {terraceSeats} from './places.js';

const SURF = {ASPHALT: 0, KLINKER: 1, TILES: 2, BIKE: 3, PAVING: 6, BUILDING: 11, WATER: 8};
const SHOPS = [
  // [naam, bordkleur, tekstkleur, interieurtype]
  ['Bakkerij De Maas', '#6b3a1e', '#f5e6c8', 0], ['Koffiebar Haven', '#1f2b24', '#e9dcc0', 1], ['Kapsalon Noord', '#111111', '#ffffff', 2],
  ['Apotheek', '#0d7a4a', '#ffffff', 3], ['Fietsenmaker', '#204a7a', '#ffffff', 4], ['Boekhandel Van Dam', '#3a1f3f', '#f2d27a', 5],
  ['Bloemenhuis', '#2e5e2a', '#ffffff', 6], ['Lunchroom', '#8a2a20', '#fff2d8', 1], ['Telecom Shop', '#e0e0e0', '#c81e28', 7],
  ['Snackbar Rotjeknor', '#c8a020', '#1a1a1a', 1], ['Optiek', '#202a3a', '#ffffff', 3], ['Mode & Co', '#000000', '#e8e8e8', 5],
  ['Supermarkt Buurt', '#d23a1c', '#ffffff', 0], ['Makelaar', '#0f3d63', '#ffffff', 7], ['Wijnhandel', '#4a1220', '#e8c890', 6], ['Sportzaak', '#18324f', '#ffd34a', 4],
];
let mats = null;
const night = {f: 0};

function hash(i) { let x = (i + 1) * 2654435761 >>> 0; x ^= x >>> 13; x = Math.imul(x, 1274126177) >>> 0; return (x >>> 0) / 4294967296; }
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// Echte zaken (OpenStreetMap/Overture-POI's in public/world/osm.json): soort → bordkleur, tekst, interieur
const POI_STYLE = {
  eten: ['#8a2a20', '#fff2d8', 1], koffie: ['#1f2b24', '#e9dcc0', 1], kroeg: ['#2a1a10', '#f2d27a', 1], super: ['#d23a1c', '#ffffff', 0],
  winkel: ['#111111', '#f0f0f0', 5], apotheek: ['#0d7a4a', '#ffffff', 3], hotel: ['#0f3d63', '#ffffff', 7], sport: ['#18324f', '#ffd34a', 4],
  galerie: ['#e8e8e8', '#111111', 7], podium: ['#3a1f3f', '#f2d27a', 7], museum: ['#202a3a', '#ffffff', 7], bioscoop: ['#101010', '#e8c040', 7],
  ziekenhuis: ['#0d5a8a', '#ffffff', 3], politie: ['#14286e', '#ffffff', 7],
};
let poiIndex = null;
const chunkSigns = new Set();
function poisFor(RW) {
  if (poiIndex !== null) return poiIndex;
  const list = (RW.osm?.pois || []).filter(p => POI_STYLE[p[3]] && p[2]);
  poiIndex = list.length ? {list, grid: pointGrid(list, 20)} : false;
  return poiIndex;
}
// dichtstbijzijnde zaak vóór een gevelsegment (binnen ±9 m van het segment, aan de pandzijde of op de stoep)
function poiForFacade(P, ax, az, bx, bz, nx, nz, used) {
  const L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L;
  let best = -1, bd = 1e9;
  // rasterquery op vijf steekpunten 3 m achter de gevel (POI's liggen meestal in het pand)
  for (let t = 0; t <= 1.001; t += .25) {
    const px = ax + (bx - ax) * t - nx * 3, pz = az + (bz - az) * t - nz * 3;
    const i = P.grid.nearest(px, pz, 9);
    if (i < 0 || used.has(i)) continue;
    const p = P.list[i], u = (p[0] - ax) * tx + (p[1] - az) * tz, d = (p[0] - ax) * nx + (p[1] - az) * nz;
    if (u < -1.5 || u > L + 1.5 || d > 4 || d < -14) continue;
    const score = Math.abs(d + 3) + Math.max(0, -u, u - L) * 2;
    if (score < bd) { bd = score; best = i; }
  }
  return best;
}
function drawSign(x, X, Y, cw, ch, name, bg, fg) {
  x.fillStyle = bg; x.fillRect(X, Y, cw, ch);
  x.fillStyle = 'rgba(255,255,255,.08)'; x.fillRect(X, Y, cw, ch * .08);
  x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(X, Y + ch * .92, cw, ch * .08);
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
  let fs = ch * .44;
  x.font = `bold ${fs}px "Helvetica Neue", Arial, sans-serif`;
  while (fs > ch * .2 && x.measureText(name).width > cw * .92) { fs -= 2; x.font = `bold ${fs}px "Helvetica Neue", Arial, sans-serif`; }
  x.fillText(name, X + cw / 2, Y + ch * .52);
}
// atlas per chunk met de echte namen (4 x 4 vakken; hetzelfde UV-schema als de generieke atlas)
function chunkSignMaterial(labels) {
  const c = canvas(1024, 256), x = c.getContext('2d');
  labels.forEach(([name, bg, fg], i) => drawSign(x, (i % 4) * 256, Math.floor(i / 4) * 64, 256, 64, name.length > 26 ? name.slice(0, 25) + '…' : name, bg, fg));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = mats.sign.clone(); m.map = m.emissiveMap = t;
  chunkSigns.add(m);
  m.addEventListener('dispose', () => { chunkSigns.delete(m); t.dispose(); });
  return m;
}

/* ---------- texturen ---------- */
function signAtlas() {
  // 4 x 4 borden van 512 x 96
  const c = canvas(2048, 512), x = c.getContext('2d');
  SHOPS.forEach(([name, bg, fg], i) => {
    const X = (i % 4) * 512, Y = Math.floor(i / 4) * 128;
    x.fillStyle = bg; x.fillRect(X, Y, 512, 128);
    x.fillStyle = 'rgba(255,255,255,.08)'; x.fillRect(X, Y, 512, 10);
    x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(X, Y + 118, 512, 10);
    x.fillStyle = fg; x.font = `bold ${name.length > 14 ? 46 : 56}px "Helvetica Neue", Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(name, X + 256, Y + 66);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function interiorAtlas() {
  // 4 x 2 achterwanden (512 x 384): schappen, toonbank, rekken; gezien door de etalage
  const c = canvas(2048, 768), x = c.getContext('2d');
  const R = (a, b) => a + Math.random() * (b - a);
  for (let k = 0; k < 8; k++) {
    const X = (k % 4) * 512, Y = Math.floor(k / 4) * 384;
    const wall = ['#e9e1d2', '#3b2f28', '#d8d8d4', '#f4f4f2', '#cfd3d6', '#5b3f35', '#e8eadf', '#f0f0f0'][k];
    x.fillStyle = wall; x.fillRect(X, Y, 512, 384);
    if (k === 0 || k === 3 || k === 5 || k === 6) {
      // schappen met producten
      for (let r = 0; r < 4; r++) {
        const sy = Y + 60 + r * 70;
        x.fillStyle = '#7a6a58'; x.fillRect(X + 20, sy + 52, 472, 8);
        for (let px = X + 26; px < X + 486; px += R(10, 26)) {
          const w = R(8, 20), h = R(18, 48);
          x.fillStyle = `hsl(${R(0, 360)},${R(30, 75)}%,${R(35, 70)}%)`; x.fillRect(px, sy + 52 - h, w, h);
        }
      }
    }
    if (k === 1) {
      // koffiebar: toonbank, krijtbord, hanglampen
      x.fillStyle = '#1b1b1b'; x.fillRect(X + 40, Y + 60, 200, 120);
      x.fillStyle = '#e8e8e8'; x.font = '20px Arial'; for (let i = 0; i < 5; i++) x.fillRect(X + 56, Y + 80 + i * 18, R(80, 160), 4);
      x.fillStyle = '#6e4a32'; x.fillRect(X, Y + 250, 512, 134);
      x.fillStyle = '#4a3020'; x.fillRect(X, Y + 245, 512, 10);
      x.fillStyle = '#c0c0c0'; x.fillRect(X + 300, Y + 190, 60, 56);
      for (let i = 0; i < 4; i++) { x.fillStyle = '#ffd890'; x.beginPath(); x.arc(X + 80 + i * 110, Y + 30, 14, 0, 7); x.fill(); }
    }
    if (k === 2) {
      // kapsalon: spiegels en stoelen
      for (let i = 0; i < 3; i++) { x.fillStyle = '#9fb4c0'; x.fillRect(X + 40 + i * 160, Y + 70, 110, 150); x.fillStyle = '#202020'; x.fillRect(X + 60 + i * 160, Y + 240, 70, 90); }
    }
    if (k === 4) {
      // fietsen/sport: rekken met fietsen (cirkels)
      for (let i = 0; i < 6; i++) { x.strokeStyle = '#202020'; x.lineWidth = 5; x.beginPath(); x.arc(X + 50 + i * 80, Y + 300, 30, 0, 7); x.stroke(); x.beginPath(); x.arc(X + 50 + i * 80, Y + 220, 30, 0, 7); x.stroke(); }
      x.fillStyle = '#d23a1c'; x.fillRect(X + 20, Y + 40, 472, 40);
    }
    if (k === 7) {
      // kantoor/makelaar: schermen en balie
      for (let i = 0; i < 6; i++) { x.fillStyle = '#ffffff'; x.fillRect(X + 30 + i * 80, Y + 60, 60, 80); x.fillStyle = '#7aa0c8'; x.fillRect(X + 36 + i * 80, Y + 66, 48, 40); }
      x.fillStyle = '#2a2a2a'; x.fillRect(X + 60, Y + 250, 390, 80);
    }
    // plint/vloerrand
    x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(X, Y + 370, 512, 14);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function awningTexture() {
  const c = canvas(512, 256), x = c.getContext('2d');
  const pairs = [['#1f4e3a', '#e8e2d0'], ['#7a1d1d', '#efe7d6'], ['#20324f', '#e9e9e9'], ['#3a3a3a', '#d9c9a0']];
  pairs.forEach(([a, b], k) => {
    const Y = k * 64;
    for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? b : a; x.fillRect(i * 32, Y, 32, 64); }
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

function makeMats(RW) {
  const glass = new THREE.MeshStandardMaterial({color: 0x050607, roughness: .04, metalness: 0, envMapIntensity: 1.25, emissive: 0xffffff});
  const u = {sfNight: {value: 0}, sfAtlas: {value: interiorAtlas()}};
  glass.userData.u = u;
  glass.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aDir; attribute vec4 aRoom; varying vec4 vDir; varying vec4 vRoom; varying vec2 vPane; varying vec3 vSfW;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      vDir = aDir; vRoom = aRoom; vPane = uv; vSfW = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float sfNight; uniform sampler2D sfAtlas; varying vec4 vDir; varying vec4 vRoom; varying vec2 vPane; varying vec3 vSfW;
      vec3 sfInterior() {
        vec3 V = normalize(vSfW - cameraPosition);
        vec2 t = vDir.xy, n = vDir.zw;
        vec3 d = vec3(dot(V.xz, t), V.y, -dot(V.xz, n));
        float W = vRoom.x, H = vRoom.y, D = vRoom.w;
        vec3 p = vec3(vPane.x, vPane.y, 0.);
        d.z = max(d.z, .05);
        float tx = d.x > 0. ? (W - p.x) / d.x : -p.x / min(d.x, -1e-4);
        float ty = d.y > 0. ? (H - p.y) / d.y : -p.y / min(d.y, -1e-4);
        float tz = D / d.z;
        float tt = min(tx, min(ty, tz));
        vec3 h = p + d * tt;
        float shop = vRoom.z;
        vec3 col;
        if (tt == tz) {
          vec2 a = vec2((mod(shop, 4.) + clamp(h.x / W, .01, .99)) / 4., (floor(shop / 4.) + clamp(h.y / H, .01, .99)) / 2.);
          col = texture2D(sfAtlas, a).rgb;
        } else if (tt == ty) {
          if (d.y < 0.) { vec2 g = floor(h.xz / .6); col = mix(vec3(.42, .4, .37), vec3(.5, .48, .45), mod(g.x + g.y, 2.)); }
          else { vec2 g = fract(h.xz / vec2(1.2, 1.2)); col = (g.x > .2 && g.x < .8 && g.y > .3 && g.y < .7) ? vec3(2.2, 2.1, 1.9) : vec3(.75); }
        } else {
          col = texture2D(sfAtlas, vec2((mod(shop, 4.) + .05 + fract(h.z / D) * .3) / 4., (floor(shop / 4.) + clamp(h.y / H, .01, .99)) / 2.)).rgb * .8;
        }
        // licht neemt af naar achter, warm interieurlicht
        col *= mix(1., .55, clamp(tt / (D * 1.4), 0., 1.)) * vec3(1., .97, .9);
        return col;
      }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float fres = pow(1. - abs(dot(normalize(cameraPosition - vSfW), vec3(vDir.z, 0., vDir.w))), 3.);
        totalEmissiveRadiance = sfInterior() * mix(.42, 1.15, sfNight) * (1. - fres * .7);`);
  };
  glass.customProgramCacheKey = () => 'storefront-glass';
  const sign = new THREE.MeshStandardMaterial({map: signAtlas(), roughness: .45, metalness: .05, envMapIntensity: .6, emissive: 0xffffff, emissiveIntensity: .08});
  sign.emissiveMap = sign.map;
  mats = {
    glass,
    frame: new THREE.MeshStandardMaterial({color: 0x2b2d30, roughness: .38, metalness: .75, envMapIntensity: .9}),
    plinth: RW.pbr('granite', {color: 0x5a5a5c, size: 1.5}),
    sign,
    awning: new THREE.MeshStandardMaterial({map: awningTexture(), roughness: .85, side: THREE.DoubleSide, envMapIntensity: .4}),
  };
  return mats;
}

/* ---------- geometrie-bouwer ---------- */
class Buf {
  constructor(extra = false) { this.p = []; this.n = []; this.uv = []; this.extra = extra; this.dir = []; this.room = []; }
  quad(a, b, c, d, n, uvs, dir, room) {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const v = [a, b, c, d][k]; this.p.push(v[0], v[1], v[2]); this.n.push(n[0], n[1], n[2]); this.uv.push(uvs[k][0], uvs[k][1]);
      if (this.extra) { this.dir.push(...dir); this.room.push(...room); }
    }
  }
  geo() {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.extra) { g.setAttribute('aDir', new THREE.Float32BufferAttribute(this.dir, 4)); g.setAttribute('aRoom', new THREE.Float32BufferAttribute(this.room, 4)); }
    g.computeBoundingSphere();
    return g;
  }
}
// doos in lokaal gevelstelsel: u langs de gevel, v omhoog, d naar buiten
function boxLocal(B, F, u0, u1, v0, v1, d0, d1, uvScale = 1, uvRect = null) {
  const P = (u, v, d) => F(u, v, d);
  const [t, n] = [F.t, F.n];
  const faces = [
    // voor (d1), boven (v1), onder, links (u0), rechts (u1)
    [[u0, v0, d1], [u1, v0, d1], [u1, v1, d1], [u0, v1, d1], [n[0], 0, n[1]]],
    [[u0, v1, d1], [u1, v1, d1], [u1, v1, d0], [u0, v1, d0], [0, 1, 0]],
    [[u0, v0, d0], [u1, v0, d0], [u1, v0, d1], [u0, v0, d1], [0, -1, 0]],
    [[u0, v0, d0], [u0, v0, d1], [u0, v1, d1], [u0, v1, d0], [-t[0], 0, -t[1]]],
    [[u1, v0, d1], [u1, v0, d0], [u1, v1, d0], [u1, v1, d1], [t[0], 0, t[1]]],
  ];
  faces.forEach((f, i) => {
    let uvs;
    if (i === 0 && uvRect) uvs = [[uvRect[0], uvRect[1]], [uvRect[2], uvRect[1]], [uvRect[2], uvRect[3]], [uvRect[0], uvRect[3]]];
    else {
      const a = f[0], c = f[2];
      const w = i === 0 ? u1 - u0 : i < 3 ? u1 - u0 : d1 - d0, h = i === 0 ? v1 - v0 : i < 3 ? d1 - d0 : v1 - v0;
      uvs = [[0, 0], [w / uvScale, 0], [w / uvScale, h / uvScale], [0, h / uvScale]];
    }
    B.quad(P(...f[0]), P(...f[1]), P(...f[2]), P(...f[3]), f[4], uvs);
  });
}

export const services = new Set();
export function buildStorefronts(ch, RW) {
  if (!RW.segmentsIn) return null;
  if (!mats) makeMats(RW);
  const CS = RW.chunkSize, x0 = RW.area.x0 + ch.cx * CS, z0 = RW.area.z0 + ch.cz * CS;
  const segs = RW.segmentsIn(x0, z0, x0 + CS, z0 + CS);
  const B = {glass: new Buf(true), frame: new Buf(), plinth: new Buf(), sign: new Buf(), awning: new Buf()};
  const walk = s => s === SURF.TILES || s === SURF.PAVING || s === SURF.KLINKER;
  let count = 0;
  const terr = [], plant = [], browse = [];
  // echte zaaknamen: alleen een eigen bordatlas als er POI's in (de buurt van) dit vak liggen
  const P = poisFor(RW), used = new Set(), labels = [], cellOf = new Map();
  const hasReal = P && P.list.some(p => p[0] > x0 - 10 && p[0] < x0 + CS + 10 && p[1] > z0 - 10 && p[1] < z0 + CS + 10);
  const cellFor = (key, label) => {
    if (cellOf.has(key)) return cellOf.get(key);
    if (labels.length >= 16) return -1;
    labels.push(label); cellOf.set(key, labels.length - 1);
    return labels.length - 1;
  };
  for (let [ax, az, bx, bz, id] of segs) {
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 4.5) continue;
    let tx = (bx - ax) / L, tz = (bz - az) / L;
    // buitenkant bepalen: de kant waar geen pand is; bij omdraaien ook de looprichting omkeren
    // zodat t × omhoog = n (buitenwaarts wijzende vlakken)
    let nx = -tz, nz = tx;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const sA = RW.surf(mx + nx * 1.4, mz + nz * 1.4), sB = RW.surf(mx - nx * 1.4, mz - nz * 1.4);
    if (sA === SURF.BUILDING && sB !== SURF.BUILDING) { [ax, az, bx, bz] = [bx, bz, ax, az]; tx = -tx; tz = -tz; nx = -tz; nz = tx; }
    const front = RW.surf(mx + nx * 1.6, mz + nz * 1.6), front2 = RW.surf(mx + nx * 3, mz + nz * 3);
    if (!walk(front) && !walk(front2)) continue;
    if (RW.surf(mx + nx * .5, mz + nz * .5) === SURF.BUILDING) continue;
    // alleen panden met meerdere bouwlagen; een deel van de gevels krijgt geen pui (woningen, blinde gevels)
    const roof = RW.roofAt(mx - nx * 1.5, mz - nz * 1.5), g0 = RW.groundAt(mx + nx * 1.2, mz + nz * 1.2);
    if (!(roof - g0 > 5.5)) continue;
    // eigen gevels (De Après Skihut) en het Stadhuisplein-terrasveld niet overschrijven
    if (RW.interiorAt && (RW.interiorAt(mx - nx * 1.2, mz - nz * 1.2) || RW.interiorAt(mx + nx * .4, mz + nz * .4))) continue;
    if (RW.structures && (RW.structures.at(mx - nx * 1.2, mz - nz * 1.2, 1.5) || RW.structures.at(mx + nx * .4, mz + nz * .4, 1.5))) continue; // nagebouwde panden (bureau, garage)
    let poi = hasReal ? poiForFacade(P, ax, az, bx, bz, nx, nz, used) : -1;
    if (poi < 0 && inPlein(mx, mz)) continue; // op het Stadhuisplein alleen echte zaken (zie stadhuisplein.js)
    if (poi < 0 && hash(id * 3 + 1) < .22) continue;
    // lokaal stelsel: u langs, v omhoog, d naar buiten (zodat 'oorsprong' bij A op stoephoogte ligt)
    const ox = ax + nx * .1, oz = az + nz * .1;
    // u loopt langs t; zorg dat de rechterhand-regel klopt (t × up = n?)
    const F = (u, v, d) => [ox + tx * u + nx * d, g0 + v, oz + tz * u + nz * d];
    F.t = [tx, tz]; F.n = [nx, nz];
    const shop = Math.floor(hash(id * 7 + 3) * SHOPS.length);
    let inter = SHOPS[shop][3], cell = shop, name = SHOPS[shop][0], kind = null;
    if (hasReal) {
      if (poi >= 0) {
        const p = P.list[poi], st = POI_STYLE[p[3]];
        const c = cellFor('p' + poi, [p[2], st[0], st[1]]);
        if (c >= 0) { used.add(poi); cell = c; inter = st[2]; name = p[2]; kind = p[3]; } else poi = -1;
      }
      if (poi < 0) {
        let c = cellFor('g' + shop, SHOPS[shop]);
        if (c < 0) c = [...cellOf].find(([k]) => k[0] === 'g')?.[1] ?? 0;
        cell = c;
        const lab = labels[c]; name = lab[0];
      }
    }
    const isFood = kind ? ['eten', 'koffie', 'kroeg', 'super'].includes(kind) : [0, 1, 3, 7, 9, 12].includes(shop);
    const mods = Math.max(1, Math.round((L - .6) / 4.2)), w = (L - .6) / mods;
    const H = 2.75, fasc0 = 2.95, fasc1 = 3.6;
    const doorMod = Math.floor(hash(id * 11) * mods);
    for (let k = 0; k < mods; k++) {
      const u0 = .3 + k * w, u1 = u0 + w;
      // plint
      boxLocal(B.plinth, F, u0, u1, 0, .35, -.02, .1, 1);
      // stijlen (kozijn) en bovendorpel
      boxLocal(B.frame, F, u0, u0 + .14, 0, fasc0, -.02, .14);
      if (k === mods - 1) boxLocal(B.frame, F, u1 - .14, u1, 0, fasc0, -.02, .14);
      boxLocal(B.frame, F, u0, u1, H, fasc0, -.02, .13);
      // glas met interieur (deurmodule: smalle etalage + deur)
      const g0u = u0 + .14, g1u = (k === mods - 1 ? u1 - .14 : u1);
      const panes = [];
      if (k === doorMod) {
        const dw = Math.min(1.2, (g1u - g0u) * .45);
        const ds = hash(id + k) < .5 ? g0u : g1u - dw;
        // deur: glas tot de grond, kozijn eromheen, duwstang
        if (isFood || kind === 'apotheek') {
          const [x,y,z]=F(ds+dw/2,0,1.35);
          const site=kind?{x,y,z,name,medical:kind==='apotheek',food:kind==='eten'||kind==='super'||kind==='koffie',drink:kind!=='apotheek'}
            :{x,y,z,name,medical:shop===3,food:shop!==1,drink:shop!==0};
          services.add(site);
          (ch.services??=[]).push(site);
        }
        // voor de deur: een klant die de etalage bekijkt of staat te wachten (geen terras hier)
        { const [bx,by,bz]=F(ds+dw/2,0,1.9);
          browse.push({kind:'shop',x:bx,y:by,z:bz,yaw:Math.atan2(-nx,-nz),name,activity:'stand'}); }
        panes.push([ds, ds + dw, .02, 2.45, 1]);
        boxLocal(B.frame, F, ds - .06, ds, 0, H, -.02, .12); boxLocal(B.frame, F, ds + dw, ds + dw + .06, 0, H, -.02, .12);
        boxLocal(B.frame, F, ds, ds + dw, 2.45, H, -.02, .11);
        boxLocal(B.frame, F, ds + .12, ds + dw - .12, 1.0, 1.05, .08, .13);
        if (ds > g0u + .3) panes.push([g0u, ds - .06, .35, H, 0]);
        if (ds + dw < g1u - .3) panes.push([ds + dw + .06, g1u, .35, H, 0]);
      } else panes.push([g0u, g1u, .35, H, 0]);
      for (const [p0, p1, v0, v1] of panes) {
        const Wp = p1 - p0;
        B.glass.quad(F(p0, v0, .05), F(p1, v0, .05), F(p1, v1, .05), F(p0, v1, .05), [nx, 0, nz],
          [[0, v0], [Wp, v0], [Wp, v1], [0, v1]], [tx, tz, nx, nz], [Wp, H + .45, inter, 4.5]);
      }
      // gevelreclame (doorlopend over de pui, bord per module met naam in het midden)
      const cu = (cell % 4) / 4, cv = 1 - (Math.floor(cell / 4) + 1) / 4;
      const showName = k === Math.floor(mods / 2);
      boxLocal(B.sign, F, u0, u1, fasc0, fasc1, -.02, .2, 1, showName ? [cu + .002, cv + .02, cu + .248, cv + .228] : [cu + .01, cv + .2, cu + .02, cv + .23]);
      // luifel bij een deel van de winkels (horeca/bakker/bloemen)
      if ([0, 1, 6].includes(inter) && hash(id * 5 + k) < .8) {
        const s = Math.floor(hash(id) * 4), vv0 = s / 4 + .01, vv1 = (s + 1) / 4 - .01, rep = (u1 - u0) / 2;
        const a = F(u0 + .05, 2.92, .2), b = F(u1 - .05, 2.92, .2), c = F(u1 - .05, 2.42, 1.55), d = F(u0 + .05, 2.42, 1.55);
        // schuin doek (normaal schuin omhoog/naar buiten)
        const ny = .94, nh = .34;
        B.awning.quad(b, a, d, c, [nx * nh, ny, nz * nh], [[0, vv0], [rep, vv0], [rep, vv1], [0, vv1]]);
        // valletje aan de voorkant
        const e = F(u1 - .05, 2.2, 1.55), f = F(u0 + .05, 2.2, 1.55);
        B.awning.quad(f, e, c, d, [nx, 0, nz], [[0, vv0], [rep, vv0], [rep, vv1], [0, vv1]]);
      }
      // terras (horeca) of plantenbak voor de pui, alleen als er ruim stoep is
      const tx2 = F(( u0 + u1) / 2, 0, 2.6), tx4 = F((u0 + u1) / 2, 0, 4.2);
      const yawF = Math.atan2(nx, nz);
      // niet elk horecamodule krijgt een terras: maximaal 20 per chunk en ~55% kans, anders liepen
      // er honderden tafels per straat (miljoenen driehoeken) en oogde het minder geloofwaardig.
      if ([0, 1].includes(inter) && terr.length < 20 && k !== doorMod && hash(id * 29 + k * 7) < .55 && !inPlein(mx, mz) && walk(RW.surf(tx2[0], tx2[2])) && walk(RW.surf(tx4[0], tx4[2]))) terr.push([tx2[0], RW.groundAt(tx2[0], tx2[2]), tx2[2], yawF + (hash(id + k * 3) - .5) * .4]);
      else if (hash(id * 13 + k) < .25) { const pp = F(u0 + .45, 0, .55); if (walk(RW.surf(pp[0], pp[2]))) plant.push([pp[0], RW.groundAt(pp[0], pp[2]), pp[2], yawF + Math.PI / 2]); }
      count++;
    }
  }
  if (!count) return null;
  const g = new THREE.Group();
  for (const [k, buf] of Object.entries(B)) {
    const geo = buf.geo();
    if (!geo) continue;
    const own = k === 'sign' && hasReal && labels.length;
    const m = new THREE.Mesh(geo, own ? chunkSignMaterial(labels) : mats[k]);
    if (own) m.userData.ownMaterial = true;
    m.castShadow = k === 'awning' || k === 'sign';
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    g.add(m);
  }
  const inst = (model, items, scale = 1) => {
    if (!model || !items.length) return;
    const m = new THREE.InstancedMesh(model.geometry, model.materials, items.length);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(scale, scale, scale), V = new THREE.Vector3(), E = new THREE.Euler();
    items.forEach((it, i) => m.setMatrixAt(i, M.compose(V.set(it[0], it[1], it[2]), Q.setFromEuler(E.set(0, it[3], 0)), S)));
    m.castShadow = true; m.receiveShadow = true; m.computeBoundingSphere(); m.matrixAutoUpdate = false;
    g.add(m);
  };
  inst(RW.models.terrace_set, terr);
  inst(RW.models.planter, plant);
  if (terr.length || browse.length) ch.places = [...(ch.places || []), ...terraceSeats(terr), ...browse];
  return g;
}
export function updateStorefrontsNight(f) {
  night.f = f;
  if (!mats) return;
  mats.glass.userData.u.sfNight.value = f;
  mats.sign.emissiveIntensity = .08 + f * .9;
  for (const m of chunkSigns) m.emissiveIntensity = mats.sign.emissiveIntensity;
}
