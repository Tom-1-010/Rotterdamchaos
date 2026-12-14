// Generieke plattegrond voor nagebouwde, meerlaagse panden (puur: geen three/DOM).
//
// Een plan bestaat uit volumes (polygonen die op verdiepingen k0..k1 bestaan), deuren, trappenhuizen,
// gangen met kantoren/cellen, zones en props. compile() leidt daaruit af:
//  - de botsings-/loopdefinitie voor Structures (vloeren met trapgaten, hellingen, wanden per verdieping);
//  - een visuele lijst (gevels met stijl, scheidingswanden, borstweringen, vloeren/daken, trappen, props)
//    die building-kit.js met three.js rendert.
// Coördinaten: lokale meters (x oost, z zuid); levels[k] = vloerhoogte van verdieping k (laatste = dak).
import {stairCore, clipSegment, pointInPoly, rectPoly} from './structures.js';

const EPS = 0.08;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

// delen van a→b die NIET samenvallen met een van de segmenten in `others` (collineair + overlappend)
// geeft [{t0,t1,by}] terug: by = index van het overlappende segment of -1 (vrij)
export function splitByOverlap(a, b, others) {
  const d = sub(b, a), L = Math.hypot(d[0], d[1]);
  if (L < 1e-6) return [];
  const u = [d[0] / L, d[1] / L], cuts = [];
  others.forEach((o, i) => {
    const [c, e] = o;
    const dc = (c[0] - a[0]) * -u[1] + (c[1] - a[1]) * u[0], de = (e[0] - a[0]) * -u[1] + (e[1] - a[1]) * u[0];
    if (Math.abs(dc) > EPS || Math.abs(de) > EPS) return;
    let t0 = ((c[0] - a[0]) * u[0] + (c[1] - a[1]) * u[1]) / L, t1 = ((e[0] - a[0]) * u[0] + (e[1] - a[1]) * u[1]) / L;
    if (t0 > t1) [t0, t1] = [t1, t0];
    t0 = Math.max(0, t0); t1 = Math.min(1, t1);
    if (t1 - t0 > 0.02 / L) cuts.push([t0, t1, i]);
  });
  cuts.sort((p, q) => p[0] - q[0]);
  const out = [];
  let t = 0;
  for (const [t0, t1, i] of cuts) {
    if (t0 > t + 1e-6) out.push({t0: t, t1: t0, by: -1});
    if (t1 > t) { out.push({t0: Math.max(t, t0), t1, by: i}); t = t1; }
  }
  if (t < 1 - 1e-6) out.push({t0: t, t1: 1, by: -1});
  return out.filter(s => (s.t1 - s.t0) * L > 0.05);
}
const edgesOf = poly => poly.map((p, i) => [p, poly[(i + 1) % poly.length]]);

export class BuildingPlan {
  constructor({name, levels, cullTop = Infinity, cullPad = 0.6}) {
    this.name = name; this.levels = levels; this.cullTop = cullTop; this.cullPad = cullPad;
    this.vols = []; this.partitions = []; this.doors = []; this.cores = []; this.wings = []; this.zones = [];
    this.props = []; this.extraWalls = []; this.extraSlabs = []; this.extraRamps = []; this.boxes = [];
  }
  get floors() { return this.levels.length - 1; }
  volume(id, poly, k0, k1, style = {}) { this.vols.push({id, poly, k0, k1, style, i: this.vols.length}); return this; }
  partition(a, b, style = 'interior') { this.partitions.push({a, b, style}); return this; }
  door(d) { this.doors.push({w: 1.1, h: 2.2, kind: 'door', ...d}); return this; }
  core(c) { this.cores.push({len: 5.4, roof: false, ...c}); return this; }
  wing(w) { this.wings.push({corridor: 2.0, spacing: 3.6, sides: [-1, 1], furnish: 'office', ...w}); return this; }
  zone(name, poly, k0, k1 = k0) { this.zones.push({name, poly, y0: this.levels[k0], y1: this.levels[Math.min(k1 + 1, this.levels.length - 1)] + (k1 + 1 >= this.levels.length - 1 ? 3 : 0)}); return this; }
  prop(kind, x, y, z, yaw = 0, s = 1, extra = null) { this.props.push({kind, x, y, z, yaw, s, ...(extra || {})}); return this; }
  // vrij te plaatsen wand: botst op verdieping (y0..y1), rendert met stijl
  wall(a, b, y0, y1, style = 'interior', opts = {}) { this.extraWalls.push({a, b, y0, y1, style, part: opts.part || 'extra', t: opts.t ?? 0.2, collide: opts.collide !== false}); return this; }
  slab(poly, y, kind = 'floor', opts = {}) { this.extraSlabs.push({poly, y, kind, holes: opts.holes || [], ceil: opts.ceil ?? false, thick: opts.thick ?? 0.3}); return this; }
  ramp(r, kind = 'ramp') { this.extraRamps.push({...r, kind}); return this; }
  hole(k, poly) { (this.holesExtra ||= []).push({k, poly}); return this; }
  box(style, x, y, z, sx, sy, sz, yaw = 0, collide = false) { this.boxes.push({style, x, y, z, sx, sy, sz, yaw, collide}); return this; }
  volsAt(k) { return this.vols.filter(v => k >= v.k0 && k <= v.k1); }
  isPartition(a, b) { return this.partitions.find(p => (p.a === a.id && p.b === b.id) || (p.a === b.id && p.b === a.id)); }

  compile() {
    const L = this.levels, nF = this.floors;
    const walls = [], slabs = [], ramps = [], stairs = [];
    // ---------- trappenhuizen ----------
    const coreHoles = []; // per verdieping k: sparingen in de vloer
    for (let k = 0; k <= nF; k++) coreHoles.push([]);
    for (const h of this.holesExtra || []) coreHoles[h.k].push(h.poly);
    for (const c of this.cores) {
      const n = Math.hypot(c.u[0], c.u[1]), u = [c.u[0] / n, c.u[1] / n];
      c.uN = u;
      for (let k = c.k0; k < c.k1; k++) {
        const s = stairCore(c.c, u, c.len, L[k], L[k + 1]);
        ramps.push(...s.ramps); stairs.push(...s.ramps.map(r => ({...r, kind: 'stair'})));
        slabs.push({...s.landing, kind: 'landing', holes: [], ceil: false, thick: 0.2});
        coreHoles[k + 1].push(s.hole);
        const {P, half, run0, run1} = s.outline;
        walls.push({a: P(run0 + 0.6, 0), b: P(run1, 0), y0: L[k], y1: L[k + 1], style: 'core', part: 'rail', k, t: 0.12, collide: true});
      }
      c.entries = [];
      for (let k = c.k0; k <= c.k1; k++) {
        const s = stairCore(c.c, u, c.len, L[k], L[Math.min(k + 1, nF)]), {P, half, run0} = s.outline;
        const top = k === c.k1, y0 = L[k], y1 = top ? L[k] + 2.7 : L[k + 1];
        if (top && !c.roof && k === nF) continue;
        // zijwanden en kopse wand van de kern
        walls.push({a: P(-half, -1.3), b: P(half, -1.3), y0, y1, style: 'core', part: 'core', k, t: 0.2, collide: true});
        walls.push({a: P(-half, 1.3), b: P(half, 1.3), y0, y1, style: 'core', part: 'core', k, t: 0.2, collide: true});
        walls.push({a: P(half, -1.3), b: P(half, 1.3), y0, y1, style: 'core', part: 'core', k, t: 0.2, collide: true});
        if (top) { // geen trap omhoog: de baan van trap 1 afsluiten (hekwerk), op het dak een trappenhuisje
          walls.push({a: P(run0, -1.3), b: P(run0, 0), y0, y1: top && k === nF ? y1 : y0 + 1.1, style: k === nF ? 'core' : 'rail', part: 'rail', k, t: 0.1, collide: true});
          walls.push({a: P(run0, 0), b: P(half - 1.3, 0), y0, y1: y0 + 1.1, style: 'rail', part: 'rail', k, t: 0.1, collide: true});
          if (k === nF) this.boxes.push({style: 'coreRoof', ...mid(P(-half, -1.3), P(half, 1.3)), y: y1 + 0.15, sx: 2.9, sy: 0.3, sz: c.len + 0.3, yaw: Math.atan2(u[0], u[1]), collide: false});
        }
        c.entries.push({k, p: P(-half, 0)});
        // de ingang (−u-kant) opent naar de gang: deuropening in wanden die daar lopen
        this.doors.push({p: P(-half, 0), k, w: 2.6, h: 2.6, kind: 'open', core: true});
        if (k === nF && c.roof) this.doors.push({p: P(-half, 0), k, w: 1.2, h: 2.2, kind: 'door'});
      }
    }
    // ---------- gevels, scheidingswanden en borstweringen ----------
    for (let k = 0; k <= nF; k++) {
      const present = k < nF ? this.volsAt(k) : [], y0 = L[k], y1 = k < nF ? L[k + 1] : L[k] + 1.1;
      const roofs = this.vols.filter(v => v.k1 === k - 1);
      // gevels en interne scheidingen op verdieping k
      for (const v of present) {
        const others = [], owners = [];
        for (const o of present) if (o !== v) for (const e of edgesOf(o.poly)) { others.push(e); owners.push(o); }
        for (const [a, b] of edgesOf(v.poly)) {
          for (const s of splitByOverlap(a, b, others)) {
            const pa = lerp2(a, b, s.t0), pb = lerp2(a, b, s.t1);
            if (s.by < 0) walls.push({a: pa, b: pb, y0, y1, style: (typeof v.style.facade === 'function' ? v.style.facade(pa, pb, k) : v.style.facade) || 'plaster', part: 'facade', vol: v.id, k, t: 0.3, collide: true});
            else {
              const o = owners[s.by], p = this.isPartition(v, o);
              if (p && v.i < o.i) walls.push({a: pa, b: pb, y0, y1, style: p.style, part: 'partition', vol: v.id, k, t: 0.25, collide: true});
            }
          }
        }
      }
      // borstweringen rond daken die op dit niveau liggen
      for (const v of roofs) {
        const others = [];
        for (const o of present) others.push(...edgesOf(o.poly));
        for (const o of roofs) if (o !== v) others.push(...edgesOf(o.poly));
        for (const [a, b] of edgesOf(v.poly)) for (const s of splitByOverlap(a, b, others)) {
          if (s.by >= 0) continue;
          walls.push({a: lerp2(a, b, s.t0), b: lerp2(a, b, s.t1), y0: L[k], y1: L[k] + (v.style.parapet ?? 1.1), style: v.style.parapetStyle || v.style.facade || 'plaster', part: 'parapet', vol: v.id, k, t: 0.3, collide: true});
        }
      }
    }
    // ---------- gangen met kantoren/cellen ----------
    const furnish = [];
    for (const w of this.wings) {
      const n = Math.hypot(w.dir[0], w.dir[1]), u = [w.dir[0] / n, w.dir[1] / n], vv = [-u[1], u[0]];
      const vol = this.vols.find(v => v.id === w.vol), cw = w.corridor / 2;
      const A = (s, t) => [w.p0[0] + u[0] * s + vv[0] * t, w.p0[1] + u[1] * s + vv[1] * t];
      for (const k of w.floors) {
        const y0 = L[k], y1 = L[k + 1], sides = (w.sidesAt && w.sidesAt[k]) || w.sides;
        const nSlots = Math.max(1, Math.round((w.u1 - w.u0) / w.spacing)), sp = (w.u1 - w.u0) / nSlots;
        for (const side of sides) {
          const sideAt = typeof side === 'object' ? side : {s: side};
          const sg = sideAt.s, us = sideAt.u0 ?? w.u0, ue = sideAt.u1 ?? w.u1;
          // gangwand
          for (const seg of clipSegment(A(us, sg * cw), A(ue, sg * cw), vol.poly)) walls.push({a: seg[0], b: seg[1], y0, y1, style: w.wallStyle || 'interior', part: 'corridor', k, t: 0.15, collide: true});
          for (let i = 0; i <= nSlots; i++) {
            const uu = w.u0 + i * sp;
            if (uu < us - 1e-6 || uu > ue + 1e-6) continue;
            const segs = clipSegment(A(uu, sg * cw), A(uu, sg * (w.maxDepth || 40)), vol.poly);
            if (segs.length) walls.push({a: segs[0][0], b: segs[0][1], y0, y1, style: w.wallStyle || 'interior', part: 'office', k, t: 0.12, collide: true});
            if (i === nSlots) continue;
            const um = uu + sp / 2, centre = A(um, sg * (cw + 2.4));
            if (um < us || um > ue) continue;
            // trappenhuis in dit vak? dan geen deur/inrichting
            if (this.cores.some(c => k >= c.k0 && k <= c.k1 && pointInPoly(centre[0], centre[1], rectPoly(c.c[0], c.c[1], c.uN[0], c.uN[1], c.len / 2 + 0.3, 1.6)))) continue;
            if (!pointInPoly(centre[0], centre[1], vol.poly)) continue;
            const dp = A(uu + Math.min(1.0, sp / 2), sg * cw);
            this.doors.push({p: dp, k, w: 0.95, h: 2.15, kind: w.furnish === 'cell' ? 'cell' : 'door', yaw: Math.atan2(vv[0] * sg, vv[1] * sg)});
            const depthSegs = clipSegment(A(um, sg * cw), A(um, sg * (w.maxDepth || 40)), vol.poly), depth = depthSegs.length ? Math.hypot(...sub(depthSegs[0][1], depthSegs[0][0])) : 4;
            furnish.push({kind: w.furnish, k, y: y0, x: centre[0], z: centre[1], yaw: Math.atan2(vv[0] * sg, vv[1] * sg), depth, width: sp, u, v: [vv[0] * sg, vv[1] * sg],
              base: A(uu, sg * cw), ceil: y1 - 0.3});
          }
        }
        // gangverlichting
        for (let s = w.u0 + 1.8; s < w.u1; s += 3.6) { const p = A(s, 0); if (pointInPoly(p[0], p[1], vol.poly)) this.props.push({kind: 'light', x: p[0], y: y1 - 0.31, z: p[1], yaw: Math.atan2(u[0], u[1]), s: 1}); }
      }
    }
    // ---------- deuren uitsnijden ----------
    const wallsOut = [];
    for (const w of walls) {
      const d = sub(w.b, w.a), len = Math.hypot(d[0], d[1]);
      if (len < 0.05) continue;
      const u = [d[0] / len, d[1] / len], gaps = [];
      for (const dr of this.doors) {
        if (w.k !== undefined ? dr.k !== w.k : !(w.y0 >= L[dr.k] - 0.5 && w.y0 < L[dr.k] + 0.5)) continue;
        const t = (dr.p[0] - w.a[0]) * u[0] + (dr.p[1] - w.a[1]) * u[1], off = Math.abs((dr.p[0] - w.a[0]) * -u[1] + (dr.p[1] - w.a[1]) * u[0]);
        if (off > 0.35 || t < -dr.w / 2 || t > len + dr.w / 2) continue;
        gaps.push([Math.max(0, t - dr.w / 2), Math.min(len, t + dr.w / 2), dr]);
        if (!dr.placed) dr.placed = [];
        dr.placed.push({a: w.a, u, t, y0: w.y0, y1: w.y1, part: w.part, style: w.style, t0: w.t});
      }
      gaps.sort((p, q) => p[0] - q[0]);
      let t = 0;
      for (const [g0, g1, dr] of gaps) {
        if (g0 > t + 0.02) wallsOut.push({...w, a: [w.a[0] + u[0] * t, w.a[1] + u[1] * t], b: [w.a[0] + u[0] * g0, w.a[1] + u[1] * g0]});
        // lateien boven de deur (alleen beeld; botst niet met voeten)
        if (w.y1 - w.y0 > dr.h + 0.1 && w.part !== 'parapet' && w.part !== 'rail') wallsOut.push({...w, a: [w.a[0] + u[0] * g0, w.a[1] + u[1] * g0], b: [w.a[0] + u[0] * g1, w.a[1] + u[1] * g1], y0: w.y0 + dr.h, collide: false, lintel: true});
        t = Math.max(t, g1);
      }
      if (len > t + 0.02) wallsOut.push({...w, a: [w.a[0] + u[0] * t, w.a[1] + u[1] * t], b: w.b});
    }
    for (const w of this.extraWalls) wallsOut.push(w);
    // ---------- vloeren en daken ----------
    for (let k = 0; k <= nF; k++) {
      for (const v of this.vols) {
        if (k >= v.k0 && k <= v.k1) slabs.push({poly: v.poly, y: L[k], kind: k === 0 ? (v.style.ground || 'ground') : (v.style.floor || 'floor'), holes: coreHoles[k].filter(h => pointInPoly(...centroid(h), v.poly)), ceil: k > v.k0, vol: v.id, thick: 0.3});
        else if (v.k1 === k - 1) slabs.push({poly: v.poly, y: L[k], kind: v.style.roof || 'roof', holes: coreHoles[k].filter(h => pointInPoly(...centroid(h), v.poly)), ceil: true, vol: v.id, thick: 0.3});
      }
    }
    for (const s of this.extraSlabs) slabs.push(s);
    for (const r of this.extraRamps) { ramps.push(r); stairs.push(r); }
    for (const b of this.boxes) if (b.collide) {
      const P = rectPoly(b.x, b.z, Math.sin(b.yaw), Math.cos(b.yaw), b.sz / 2, b.sx / 2);
      for (let i = 0; i < 4; i++) wallsOut.push({a: P[i], b: P[(i + 1) % 4], y0: b.y - b.sy / 2, y1: b.y + b.sy / 2, style: b.style, part: 'boxcol', collide: true, hidden: true});
    }
    // ---------- buitencontour ----------
    const footprint = this.footprint || this.vols[0].poly;
    const structure = {
      name: this.name, footprint, cullTop: this.cullTop, cullPad: this.cullPad, cullExtra: this.cullExtra || null,
      slabs: slabs.filter(s => s.kind !== 'visual').map(s => ({poly: s.poly, y: s.y, holes: s.holes && s.holes.length ? s.holes : undefined})),
      ramps: ramps.map(r => ({a: r.a, b: r.b, w: r.w, y0: r.y0, y1: r.y1})),
      walls: wallsOut.filter(w => w.collide !== false).map(w => [w.a[0], w.a[1], w.b[0], w.b[1], w.y0, w.y1]),
      zones: this.zones,
      info: {levels: L},
    };
    return {structure, visual: {walls: wallsOut, slabs, stairs, props: this.props, furnish, doors: this.doors, boxes: this.boxes, cores: this.cores}};
  }
}
function mid(a, b) { return {x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2}; }
export function centroid(poly) {
  let x = 0, z = 0;
  for (const p of poly) { x += p[0]; z += p[1]; }
  return [x / poly.length, z / poly.length];
}
