/* Pure carrosserie-geometrie (geen DOM/canvas): lofts, panelen en ruiten.
 * Wordt zowel door de Node-assetbouwer als door de runtime-fallback gebruikt.
 * Coördinaten: +z = vooruit, +x = rechts, y = omhoog, midden van de auto op 0. */
import * as THREE from 'three';

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Bovenlijn (dak, voorruit, motorkap) als functie van f = z-fractie vanaf achter. */
export function topLine(s, f) {
  const {H, hoodF, hoodR, cowl, roofF, roofR, tailTop, tail, bootLen} = s;
  const nose = 1 - .012;
  if (f >= cowl) {
    const t = (f - cowl) / (nose - cowl);
    let y = lerp(hoodR, hoodF, Math.pow(t, 1.6));
    if (f > nose) y = hoodF - (f - nose) / (1 - nose) * .06;
    return y;
  }
  if (f >= roofF) {
    const t = (f - roofF) / (cowl - roofF);
    return lerp(H, hoodR + .02, Math.pow(t, 1.15)) - Math.sin(t * Math.PI) * .025;
  }
  if (f >= roofR) {
    const t = (f - roofR) / (roofF - roofR);
    return H - .025 + Math.sin(t * Math.PI) * .025 - (1 - t) * .015;
  }
  if (bootLen > 0) {
    const deck = bootLen + tail;
    if (f >= deck) { const t = (roofR - f) / (roofR - deck); return lerp(H - .04, tailTop + .02, Math.pow(t, .9)); }
    if (f >= tail) return tailTop + .02 - (deck - f) / deck * .03;
    const t = (tail - f) / tail; return tailTop - t * t * .12;
  }
  if (f >= tail) { const t = (roofR - f) / (roofR - tail); return lerp(H - .04, tailTop, Math.pow(t, 1.4)); }
  const t = (tail - f) / tail; return tailTop - t * t * .16;
}

export function bottomLine(s, f) {
  const lo = s.sill - .1;
  const front = smooth(.9, 1, f), rear = smooth(.1, 0, f);
  return lo + .04 + (front + rear) * .06;
}

export function halfWidth(s, f) {
  const W = s.W / 2;
  let k = 1;
  if (f > .86) k -= .2 * Math.pow((f - .86) / .14, 2.2);
  if (f < .09) k -= .16 * Math.pow((.09 - f) / .09, 2.2);
  return W * k;
}

/** Halve breedte van de flank op hoogte y (volgt de tumblehome van de loft). */
export function sideX(s, f, y) {
  const hw = halfWidth(s, f), yt = topLine(s, f), yb = bottomLine(s, f);
  const belt = Math.min(s.belt + (1 - f) * .03, yt - .02);
  if (y <= belt) {
    const t = Math.max(0, Math.min(1, (y - yb) / Math.max(.01, belt - yb)));
    const bulge = 1 - Math.pow((t - .45) / .55, 2) * .06;
    const tuck = (1 - smooth(0, .22, t)) * .1;
    return hw * bulge - tuck;
  }
  const t = Math.max(0, Math.min(1, (y - belt) / Math.max(.02, yt - belt)));
  return hw * lerp(.955, .80, Math.pow(t, 1.1));
}

/** Z-positie van een fractie langs de lengte. */
export const zAt = (s, f) => f * s.L - s.L / 2;

/** Wielas-posities (voor/achter) voor deze carrosserie. */
export function axleZ(s) {
  const axF = s.L / 2 - (s.L - s.wb) / 2 * (s.kind === 'van' ? .78 : .9);
  return {axF, axR: axF - s.wb};
}

const RING = {bottom: 3, lower: 9, upper: 7, roof: 6};
function ringPoints(s, f, out, q = 1) {
  const hw = halfWidth(s, f), yb = bottomLine(s, f), yt = topLine(s, f);
  const belt = Math.min(s.belt + (1 - f) * .03, yt - .02);
  const lower = Math.max(4, Math.round(RING.lower * q));
  const upper = Math.max(4, Math.round(RING.upper * q));
  const roof = Math.max(3, Math.round(RING.roof * q));
  const pts = out; pts.length = 0;
  for (let i = 0; i < RING.bottom; i++) { const t = i / RING.bottom; pts.push([t * (hw - .1), yb, 'b']); }
  for (let i = 0; i <= lower; i++) {
    const t = i / lower, y = lerp(yb, belt, t);
    const bulge = 1 - Math.pow((t - .45) / .55, 2) * .06;
    const tuck = (1 - smooth(0, .22, t)) * .1;
    pts.push([hw * bulge - tuck, y, 'l']);
  }
  const roofR = Math.min(.1, Math.max(.01, (yt - belt) * .35));
  const glassTop = yt - roofR;
  for (let i = 1; i <= upper; i++) {
    const t = i / upper, y = lerp(belt, glassTop, t);
    pts.push([hw * lerp(.955, .80, Math.pow(t, 1.1)), y, 'u']);
  }
  const xr = hw * .80;
  for (let i = 1; i <= roof; i++) {
    const a = i / roof * Math.PI / 2;
    pts.push([xr * Math.cos(a), glassTop + Math.sin(a) * roofR, 'r']);
  }
  return pts;
}

function smoothNormals(geo, crease = .55) {
  const p = geo.attributes.position, n = geo.attributes.normal, map = new Map();
  const key = i => `${Math.round(p.getX(i) * 400)}_${Math.round(p.getY(i) * 400)}_${Math.round(p.getZ(i) * 400)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i); if (!map.has(k)) map.set(k, []); map.get(k).push(i); }
  const out = new Float32Array(n.count * 3), v = new THREE.Vector3(), w = new THREE.Vector3(), acc = new THREE.Vector3();
  for (const list of map.values()) for (const i of list) {
    v.fromBufferAttribute(n, i); acc.set(0, 0, 0);
    for (const j of list) { w.fromBufferAttribute(n, j); if (w.dot(v) > crease) acc.add(w); }
    acc.normalize(); out[i * 3] = acc.x; out[i * 3 + 1] = acc.y; out[i * 3 + 2] = acc.z;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(out, 3));
}

/** Gesloten carrosserie-loft met uitgesneden wielkasten. */
export function buildBodyGeometry(s, {stations = 64, quality = 1} = {}) {
  const L = s.L, N = Math.max(20, Math.round(stations));
  const rows = [], ring = [];
  for (let i = 0; i <= N; i++) {
    let f = i / N; f = f - Math.sin(f * Math.PI * 2) * .015;
    const ff = Math.min(1, Math.max(0, f));
    ringPoints(s, ff, ring, quality);
    rows.push(ring.map(p => [p[0], p[1], ff * L - L / 2, p[2]]));
  }
  const M = rows[0].length;
  const {axF, axR} = axleZ(s);
  s.axF = axF; s.axR = axR;
  const archR = s.r + .06, archY = s.r;
  const P = [], U = [];
  const pushTri = (a, b, c, region = 'l') => {
    // echte deuropening: sla zijvlakken binnen de deurzone over, zodat het
    // interieur zichtbaar is als de deur open is (de deur zelf vult het gat).
    if (s.doorCuts && region !== 'b') {
      const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, cz = (a[2] + b[2] + c[2]) / 3;
      const f = (cz + L / 2) / L;
      if (Math.abs(cx) > s.W * .18 && cy > s.sill + .04 && cy < topLine(s, f) - .015 &&
          s.doorCuts.some(cut => cz > cut.z0 + .015 && cz < cut.z1 - .015)) return;
    }
    // projectie-UV's voor de detailatlas (zelfde indeling als game/vehicles.js)
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    for (const p of [a, b, c]) {
      P.push(p[0], p[1], p[2]);
      let u, v;
      if (Math.abs(nz) > .72 && region !== 'r') {
        u = .5 + (p[0] / s.W + .5) * .5; v = (nz > 0 ? .5 : .75) + Math.min(1, p[1] / (s.H * 1.02)) * .25;
      } else if (ny > .62 && region !== 'l' && region !== 'b') {
        u = (p[0] / s.W + .5) * .5; v = .5 + (p[2] / L + .5) * .5;
      } else {
        u = p[2] / L + .5; v = Math.min(1, p[1] / (s.H * 1.02)) * .5;
      }
      U.push(u, v);
    }
  };
  for (let i = 0; i < N; i++) {
    const A = rows[i], B = rows[i + 1];
    for (let k = 0; k < M - 1; k++) {
      const a = A[k], b = A[k + 1], c = B[k + 1], d = B[k];
      const reg = a[3] === 'b' && b[3] !== 'b' ? 'l' : b[3];
      for (const sx of [1, -1]) {
        const m = p => [p[0] * sx, p[1], p[2]];
        if (sx < 0) { pushTri(m(a), m(c), m(b), reg); pushTri(m(a), m(d), m(c), reg); }
        else { pushTri(m(a), m(b), m(c), reg); pushTri(m(a), m(c), m(d), reg); }
      }
    }
  }
  const band = L / N * .55;
  for (let i = 0; i < P.length; i += 3) {
    const y = P[i + 1], z = P[i + 2], ax = Math.abs(P[i]);
    if (ax < s.W * .25) continue;
    for (const az of [axF, axR]) {
      const dz = z - az, dy = y - archY, d = Math.hypot(dz, dy);
      if (d > archR + band) continue;
      if (d >= archR - band) {
        if (dy > -.05) { const k = archR / (d || 1); P[i + 2] = az + dz * k; P[i + 1] = archY + dy * k; }
        else P[i + 2] = az + Math.sign(dz) * archR;
      } else {
        P[i] = Math.sign(P[i]) * Math.min(ax, s.W / 2 - s.r * .9);
        if (dy < 0) P[i + 1] = Math.max(y, archY - .02);
      }
    }
  }
  for (const [row, flip] of [[rows[0], true], [rows[N], false]]) {
    const cx = 0, cy = row.reduce((a, p) => a + p[1], 0) / row.length, cz = row[0][2];
    for (const sx of [1, -1]) for (let k = 0; k < M - 1; k++) {
      const a = [row[k][0] * sx, row[k][1], cz], b = [row[k + 1][0] * sx, row[k + 1][1], cz], c = [cx, cy, cz];
      ((sx > 0) !== flip) ? pushTri(a, b, c, 'l') : pushTri(a, c, b, 'l');
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.computeVertexNormals();
  smoothNormals(geo);
  return geo;
}

/** Dun dubbelzijdig paneel uit een parametrisch grid (deuren, motorkap, klep). */
export function buildPanelShell(nu, nv, pointFn, offsetFn, uvFn = null) {
  const P = [], I = [], U = [];
  const outer = [], inner = [];
  const off = new THREE.Vector3();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv;
    const p = pointFn(u, v);
    off.set(...offsetFn(u, v));
    outer.push(p.clone());
    inner.push(p.clone().add(off));
  }
  const idx = (i, j) => j * (nu + 1) + i;
  const base = 0;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = base + idx(i, j), b = base + idx(i + 1, j), c = base + idx(i + 1, j + 1), d = base + idx(i, j + 1);
    I.push(a, b, c, a, c, d);
  }
  const off2 = outer.length;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = off2 + idx(i, j), b = off2 + idx(i + 1, j), c = off2 + idx(i + 1, j + 1), d = off2 + idx(i, j + 1);
    I.push(a, c, b, a, d, c);
  }
  const pts = [...outer, ...inner];
  for (const p of pts) P.push(p.x, p.y, p.z);
  if (uvFn) {
    for (let k = 0; k < 2; k++) for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const uv = uvFn(i / nu, j / nv); U.push(uv[0], uv[1]);
    }
  }
  // randen dichtzetten
  const edge = (a, b, c, d) => I.push(a, b, c, a, c, d);
  for (let i = 0; i < nu; i++) {
    edge(idx(i, 0), idx(i + 1, 0), off2 + idx(i + 1, 0), off2 + idx(i, 0));
    edge(idx(i + 1, nv), idx(i, nv), off2 + idx(i, nv), off2 + idx(i + 1, nv));
  }
  for (let j = 0; j < nv; j++) {
    edge(idx(0, j + 1), idx(0, j), off2 + idx(0, j), off2 + idx(0, j + 1));
    edge(idx(nu, j), idx(nu, j + 1), off2 + idx(nu, j + 1), off2 + idx(nu, j));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  if (U.length) geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.setIndex(I);
  geo.computeVertexNormals();
  return geo;
}

/** Eenvoudige gebogen ruit op de flank. */
export function buildSideGlass(s, z0, z1, y0, y1, {inset = .008, nu = 5, nv = 3, side = 1} = {}) {
  return buildPanelShell(nu, nv, (u, v) => {
    const z = lerp(z0, z1, u), y = lerp(y0, y1, v);
    const f = (z + s.L / 2) / s.L;
    return new THREE.Vector3(side * (sideX(s, f, y) - inset), y, z);
  }, () => [side * .006, 0, 0]);
}

/** Voorruit of achterruit als gebogen vlak tussen twee lijnen. */
export function buildEndGlass(s, {front = true, nu = 7, nv = 4} = {}) {
  const zTop = front ? zAt(s, s.roofF - .01) : zAt(s, s.roofR + .02);
  const zBot = front ? zAt(s, s.cowl - .02) : zAt(s, s.tail + .03);
  const yTop = front ? s.H - .05 : Math.min(s.H - .05, s.tailTop + .55);
  const yBot = front ? Math.max(s.belt, s.hoodR + .01) : Math.max(s.belt - .02, s.tailTop + .02);
  const wTop = halfWidth(s, front ? s.roofF : s.roofR) * .78;
  const wBot = halfWidth(s, front ? s.cowl : s.tail) * (front ? .86 : .80);
  return buildPanelShell(nu, nv, (u, v) => {
    const y = lerp(yBot, yTop, v);
    const hw = lerp(wBot, wTop, v);
    const x = lerp(-hw, hw, u);
    const z = lerp(zBot, zTop, v) + (front ? Math.sin(u * Math.PI) * -.012 : Math.sin(u * Math.PI) * .012);
    return new THREE.Vector3(x, y, z);
  }, () => [0, 0, front ? .006 : -.006]);
}

/** Vlakke plaat met UV's voor kentekens/badges. */
export function plateGeometry(w = .52, h = .114) {
  return new THREE.PlaneGeometry(w, h);
}
