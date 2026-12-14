/* 3D-modellen van eurobiljetten en -munten + geldstapels voor in de wereld.
   Eigen, gestileerd ontwerp (geen replica van echte biljetten): kleur per coupure, bogen, cijfer,
   sterrenkrans en de microtekst "ROTTERDAMCHAOS". Afmetingen volgen de echte coupures (src/game/euro.js);
   `scale` vergroot ze voor leesbaarheid in het spel. Geometrie/materialen/texturen worden gedeeld (cache). */
import * as THREE from 'three';
import {mulberry32} from '../engine/random.js';
import {breakdown, visiblePieces, isNote, denomLabel} from './euro.js';

const cache = new Map();
const memo = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function tex(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function noteTexture(d) {
  return memo('nt:' + d.id, () => {
    const W = 384, H = Math.round(W * d.h / d.w);
    const c = canvas(W, H), g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, W, H);
    grd.addColorStop(0, d.accent); grd.addColorStop(.45, d.color); grd.addColorStop(1, d.accent);
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 3; g.strokeRect(8, 8, W - 16, H - 16);
    // bogen (gestileerde poort/brug)
    g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 2.2;
    for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(W * .27, H * .88, H * (.2 + i * .1), Math.PI, 0); g.stroke(); }
    // venster + cijfer
    g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(W * .62, H * .16, W * .26, H * .42);
    g.fillStyle = 'rgba(20,20,30,.82)';
    g.font = `800 ${Math.round(H * .56)}px Arial, Helvetica, sans-serif`;
    g.textAlign = 'right'; g.textBaseline = 'alphabetic';
    g.fillText(String(d.cents / 100), W - 22, H * .9);
    g.textAlign = 'left'; g.font = `700 ${Math.round(H * .14)}px Arial, Helvetica, sans-serif`;
    g.fillText('EURO', 20, H * .2);
    g.font = `600 ${Math.round(H * .07)}px Arial, Helvetica, sans-serif`;
    g.fillStyle = 'rgba(20,20,30,.6)'; g.fillText('ROTTERDAMCHAOS', 20, H * .31);
    // sterrenkrans
    g.fillStyle = 'rgba(255,255,255,.8)';
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      g.beginPath(); g.arc(W * .75 + Math.cos(a) * H * .13, H * .37 + Math.sin(a) * H * .13, 2.1, 0, Math.PI * 2); g.fill();
    }
    return tex(c);
  });
}

function coinFaceTexture(d) {
  return memo('cf:' + d.id, () => {
    const S = 128, c = canvas(S, S), g = c.getContext('2d');
    const r = S / 2;
    g.fillStyle = d.ring || d.color; g.beginPath(); g.arc(r, r, r, 0, Math.PI * 2); g.fill();
    if (d.ring) { g.fillStyle = d.color; g.beginPath(); g.arc(r, r, r * .66, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 3;
    g.beginPath(); g.arc(r, r, r - 2, 0, Math.PI * 2); g.stroke();
    if (d.ring) { g.beginPath(); g.arc(r, r, r * .66, 0, Math.PI * 2); g.stroke(); }
    g.fillStyle = 'rgba(40,30,10,.8)';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `800 ${d.cents >= 100 ? 62 : 56}px Arial, Helvetica, sans-serif`;
    g.fillText(d.cents >= 100 ? String(d.cents / 100) : String(d.cents), r, r + 2);
    return tex(c);
  });
}

const noteGeo = (d, thick) => memo(`ng:${d.id}:${thick}`, () => new THREE.BoxGeometry(d.w, thick, d.h));
const coinGeo = (d, height) => memo(`cg:${d.id}:${height}`, () => new THREE.CylinderGeometry(d.d / 2, d.d / 2, height, 20));

const noteMats = (d) => memo('nm:' + d.id, () => {
  const side = new THREE.MeshStandardMaterial({color: d.accent, roughness: .85});
  const top = new THREE.MeshStandardMaterial({map: noteTexture(d), roughness: .8});
  // BoxGeometry-volgorde: +x, -x, +y, -y, +z, -z
  return [side, side, top, side, side, side];
});
const coinMats = (d) => memo('cm:' + d.id, () => {
  const metal = new THREE.MeshStandardMaterial({color: d.color, roughness: .35, metalness: .85});
  const face = new THREE.MeshStandardMaterial({map: coinFaceTexture(d), roughness: .35, metalness: .75});
  return [metal, face, metal]; // CylinderGeometry: zijkant, boven, onder
});

/** Eén biljet (plat, bovenkant +y). */
export function makeNoteMesh(d, {scale = 1, count = 1} = {}) {
  const thick = Math.max(.0008, .0001 * count) * scale;
  const m = new THREE.Mesh(noteGeo(d, thick), noteMats(d));
  m.scale.set(scale, 1, scale);
  m.castShadow = false;
  m.userData.denom = d.id;
  return m;
}

/** Eén munt, plat (bovenkant +y). `count` = aantal opgestapelde munten (toren). */
export function makeCoinMesh(d, {scale = 1, count = 1} = {}) {
  const h = d.t * count * scale;
  const m = new THREE.Mesh(coinGeo(d, h), coinMats(d));
  m.scale.set(scale, 1, scale);
  m.userData.denom = d.id;
  return m;
}

/** Munten zijn echt klein (1–2,6 cm); in de wereld extra vergroot zodat ze zichtbaar blijven. */
const COIN_BOOST = 2.2;

/** Geldstapel voor een bedrag in euro: per coupure één stapel/toren (+ bovenop een losse munt),
    deterministisch uitgelegd. Max `maxPieces` stukken getekend; draw calls ≈ aantal verschillende coupures. */
export function makeCashPile(amount, {scale = 3, maxPieces = 14} = {}) {
  const group = new THREE.Group();
  const parts = visiblePieces(breakdown(amount), maxPieces);
  const rng = mulberry32(Math.round(Number(amount) * 100) || 1);
  const n = parts.length;
  const ring = n <= 1 ? 0 : .18 * scale + n * .02 * scale;
  parts.forEach((p, i) => {
    const a = (i / Math.max(1, n)) * Math.PI * 2 + rng() * .4;
    const holder = new THREE.Group();
    holder.position.set(Math.cos(a) * ring, 0, Math.sin(a) * ring);
    holder.rotation.y = rng() * Math.PI * 2;
    if (isNote(p.denom)) {
      const m = makeNoteMesh(p.denom, {scale, count: p.shown});
      m.position.y = m.geometry.parameters.height / 2;
      holder.add(m);
    } else {
      const tower = makeCoinMesh(p.denom, {scale: scale * COIN_BOOST, count: p.shown});
      tower.position.y = tower.geometry.parameters.height / 2;
      holder.add(tower);
    }
    holder.userData.label = `${p.count}× ${denomLabel(p.denom)}`;
    group.add(holder);
  });
  group.userData.amount = amount;
  group.userData.parts = parts.map((p) => ({id: p.denom.id, count: p.count}));
  return group;
}

/** Geeft gedeelde geometrie/materialen/texturen vrij (bv. bij herstart van de wereld). */
export function disposeEuroModels() {
  for (const v of cache.values()) {
    for (const o of Array.isArray(v) ? v : [v]) o?.dispose?.();
  }
  cache.clear();
}
