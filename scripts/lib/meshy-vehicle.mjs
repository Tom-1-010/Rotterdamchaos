/* Pure logica om een kale Meshy-auto-mesh voertuigklaar te maken (geen three/DOM, testbaar in Node):
 *  - oriënteren: langste horizontale as -> +z (vooruit), onderkant op y=0
 *  - schalen naar echte afmetingen
 *  - driehoeken die bij een wielpositie horen splitsen in wheel_FL/FR/RL/RR
 * Conventie (src/vehicles): +z = vooruit, +x = rechts, y = omhoog, FL = links voor (x<0). */

/** Bepaalt rotatie om de y-as (0 of 90 graden) zodat de langste horizontale as op z komt. */
export function orientationFor(bounds) {
  const dx = bounds.max[0] - bounds.min[0], dz = bounds.max[2] - bounds.min[2];
  return dx > dz ? Math.PI / 2 : 0;
}

/** Transformeert positie-array (in place) met rotY, schaal en verschuiving. */
export function transformPositions(pos, {rotY = 0, scale = 1, flip = false, offset = [0, 0, 0]} = {}) {
  const c = Math.cos(rotY), s = Math.sin(rotY), f = flip ? -1 : 1;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    const rx = (c * x + s * z) * f, rz = (-s * x + c * z) * f;
    pos[i] = rx * scale + offset[0]; pos[i + 1] = y * scale + offset[1]; pos[i + 2] = rz * scale + offset[2];
  }
  return pos;
}

export function bboxOf(pos) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = pos[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
  return {min, max};
}

/** Wielmiddelpunten uit afmetingen: {FL,FR,RL,RR: [x,y,z]}. */
export function wheelCenters({W, wb, r, inset = .16}) {
  const x = W / 2 - inset;
  return {FL: [-x, r, wb / 2], FR: [x, r, wb / 2], RL: [-x, r, -wb / 2], RR: [x, r, -wb / 2]};
}

/** Wijst elke driehoek toe aan 'body' of een wiel. Retourneert Array<string> per driehoek. */
export function classifyTriangles(pos, idx, {W, wb, r, reach = 1.08, outer = .36}) {
  const centers = wheelCenters({W, wb, r});
  const out = [];
  for (let t = 0; t < idx.length; t += 3) {
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < 3; k++) { const v = idx[t + k] * 3; cx += pos[v]; cy += pos[v + 1]; cz += pos[v + 2]; }
    cx /= 3; cy /= 3; cz /= 3;
    let hit = 'body';
    for (const [name, c] of Object.entries(centers)) {
      const side = Math.sign(c[0]);
      if (side * cx < W / 2 - outer) continue;               // te ver naar het midden: carrosserie/onderstel
      if (Math.hypot(cy - c[1], cz - c[2]) <= r * reach) { hit = name; break; }
    }
    out.push(hit);
  }
  return out;
}

/** Splitst een primitive in groepen met gecompacteerde indices. attrs: {naam: {array, size}}. */
export function splitPrimitive(attrs, idx, labels) {
  const groups = new Map();
  for (let t = 0; t < labels.length; t++) {
    const l = labels[t];
    if (!groups.has(l)) groups.set(l, {map: new Map(), indices: [], order: []});
    const g = groups.get(l);
    for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k];
      if (!g.map.has(v)) { g.map.set(v, g.order.length); g.order.push(v); }
      g.indices.push(g.map.get(v));
    }
  }
  const res = {};
  for (const [l, g] of groups) {
    res[l] = {indices: Uint32Array.from(g.indices), attrs: {}};
    for (const [name, {array, size}] of Object.entries(attrs)) {
      const a = new array.constructor(g.order.length * size);
      g.order.forEach((v, i) => { for (let k = 0; k < size; k++) a[i * size + k] = array[v * size + k]; });
      res[l].attrs[name] = {array: a, size};
    }
  }
  return res;
}

/** Verschuift positie-array zodat het wielmiddelpunt de oorsprong wordt (voor draaiing). */
export function recenter(pos, center) {
  for (let i = 0; i < pos.length; i += 3) { pos[i] -= center[0]; pos[i + 1] -= center[1]; pos[i + 2] -= center[2]; }
  return pos;
}
