// Begaanbare winkels (puur, geen three): soort zaak uit de OSM-naam/-categorie, een binnenruimte die in de
// 3D BAG-voetafdruk past achter de straatgevel, en een deterministische inrichting per soort.
// Gebruikt door tools/worldgen/shops-build.mjs (→ public/world/shops.json) en src/world/shops.js (runtime).
// Lokaal stelsel = RW.addInterior: u langs de gevel, v naar binnen, voorgevel op v = −hd, yaw zó dat
// wereld = (cx + u·cos + v·sin, cz − u·sin + v·cos).

export const SHOP_KINDS = ['super', 'kebab', 'snack', 'cafe', 'koffie', 'bakker', 'winkel', 'apotheek'];

export function shopKind(name = '', cat = '') {
  const n = String(name).toLowerCase();
  if (/kebab|d[oö]ner|shoarma|turk|grill|istanbul|anatol/.test(n)) return 'kebab';
  if (/bakker|bakery|banket|brood|patisser|boulanger|taart|cake/.test(n)) return 'bakker';
  if (/friet|frites|snack|febo|burger|pizza|kapsalon|poké|sushi/.test(n)) return 'snack';
  if (cat === 'super' || /albert heijn|\bah\b|jumbo|lidl|aldi|dirk|spar|plus|coop|vomar|toko|supermarkt/.test(n)) return 'super';
  if (cat === 'kroeg') return 'cafe';
  if (cat === 'koffie') return 'koffie';
  if (cat === 'eten') return 'snack';
  if (cat === 'apotheek') return 'apotheek';
  if (cat === 'winkel') return 'winkel';
  return null;
}

const hashStr = s => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
export const shopHash = hashStr;

export function inRing(x, z, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, zi] = r[i], [xj, zj] = r[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}

export const localToWorld = (I, u, v) => { const c = Math.cos(I.yaw), s = Math.sin(I.yaw); return [I.cx + u * c + v * s, I.cz - u * s + v * c]; };

// Grootste rechthoek achter gevelrand a→b (in voetafdruk `ring`) rond de projectie van punt p.
// ok(x, z) mag extra plekken uitsluiten (andere panden, andere winkels). Geeft null als er geen ruimte is.
export function fitRect(ring, a, b, p, {inset = .35, maxW = 8, maxD = 10, minW = 3.2, minD = 3.5, ok = () => true} = {}) {
  const ex = b[0] - a[0], ez = b[1] - a[1], L = Math.hypot(ex, ez);
  if (L < minW + .8) return null;
  const tx = ex / L, tz = ez / L;
  // binnenwaartse normaal
  let nx = -tz, nz = tx;
  const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
  if (!inRing(mx + nx * .6, mz + nz * .6, ring)) { nx = -nx; nz = -nz; if (!inRing(mx + nx * .6, mz + nz * .6, ring)) return null; }
  // yaw: binnenwaarts = (sin, cos); u-as = (cos, −sin) — die moet gelijk lopen met ±rand
  const yaw = Math.atan2(nx, nz);
  const ux = Math.cos(yaw), uz = -Math.sin(yaw);

  const tp = Math.max(0, Math.min(L, (p[0] - a[0]) * tx + (p[1] - a[1]) * tz));
  const inside = (cx, cz, hw, hd) => {
    for (let u = -hw; u <= hw + 1e-6; u += Math.max(.5, hw / 6)) for (let v = -hd; v <= hd + 1e-6; v += Math.max(.5, hd / 6)) {
      const x = cx + u * ux + v * nx, z = cz + u * uz + v * nz;
      if (!inRing(x, z, ring) || !ok(x, z)) return false;
    }
    return true;
  };
  let best = null;
  for (let w = Math.min(maxW, L - .8); w >= minW; w -= .5) {
    // midden zo dicht mogelijk bij de zaak, maar binnen de rand
    const t = Math.max(w / 2 + .4, Math.min(L - w / 2 - .4, tp));
    for (let d = maxD; d >= minD; d -= .5) {
      if (best && w * d <= best.area) break;
      const fx = a[0] + tx * t + nx * inset, fz = a[1] + tz * t + nz * inset; // midden van de voorgevel
      const cx = fx + nx * d / 2, cz = fz + nz * d / 2;
      if (inside(cx, cz, w / 2, d / 2)) { best = {cx, cz, yaw, hw: w / 2, hd: d / 2, area: w * d}; break; }
    }
  }
  if (!best) return null;
  const r = v => Math.round(v * 100) / 100;
  return {cx: r(best.cx), cz: r(best.cz), yaw: Math.round(best.yaw * 1e4) / 1e4, hw: r(best.hw), hd: r(best.hd)};
}

/* ---------------- inrichting ---------------- */
// Items: {m: modelId, u, v, yaw, h} (h = doelhoogte in m) of {box: [w, h, d], mat, u, v, y, yaw}.
// yaw lokaal: 0 = voorkant van het model naar de deur (−v).
export function furnish(kind, hw, hd, seed = 0) {
  const out = [], r = k => hashStr(seed + ':' + k);
  const back = hd - .55, front = -hd;
  const counter = (u, v, w, yaw = 0) => {
    out.push({box: [w, 1.02, .62], mat: 'counter', u, v, y: 0, yaw});
    out.push({box: [w + .06, .05, .7], mat: 'top', u, v, y: 1.02, yaw});
  };
  const lamps = () => { for (let u = -hw + 1.6; u <= hw - 1.2; u += 2.6) for (let v = front + 2; v <= hd - 1; v += 3) out.push({light: true, u, v}); };
  switch (kind) {
    case 'super': {
      out.push({m: 'display_fridge', u: 0, v: back - .1, yaw: 0, w: Math.min(hw * 2 - .6, 6.5)});
      const aisleW = Math.min(3.9, hw * 2 - 3.2);
      for (let v = front + 3.2; v < back - 2; v += 2.3) {
        if (aisleW > 1.5) out.push({m: 'chips_shelf', u: .8, v, yaw: r('s' + v) < .5 ? 0 : Math.PI, w: aisleW});
      }
      // smalle zaak: schappen langs de zijwand
      if (aisleW <= 1.5) for (let v = front + 3.4; v + 1.9 < back - 1; v += 4) out.push({m: 'chips_shelf', u: hw - .45, v: v + 1.9, yaw: -Math.PI / 2, w: 3.8});
      const cu = -hw + .9;
      counter(cu, front + 2.2, 1.6, Math.PI / 2);
      out.push({m: 'cash_register', u: cu, v: front + 2.2, y: 1.07, yaw: -Math.PI / 2, h: .35});
      for (let k = 0; k < 3; k++) out.push({m: 'shopping_cart', u: hw - .55, v: front + .9 + k * .28, yaw: Math.PI / 2, h: 1});
      if (hw * 2 > 6) out.push({m: 'atm', u: -hw + .45, v: front + .7, yaw: Math.PI / 2, h: 1.45});
      if (hw * 2 > 5) out.push({m: 'fruit_stand', u: hw - 1.3, v: front + 2.6, yaw: -Math.PI / 2, w: 1.8});
      break;
    }
    case 'kebab': case 'snack': {
      const w = Math.min(hw * 2 - 1, 4.6);
      counter(0, back - 1.1, w);
      out.push({m: 'display_case', u: -w / 2 + .5, v: back - 1.1, y: 1.07, yaw: 0, h: .55});
      out.push({m: 'cash_register', u: w / 2 - .5, v: back - 1.1, y: 1.07, yaw: 0, h: .35});
      if (kind === 'kebab') out.push({m: 'doner_grill', fallback: 'spit', u: -.6, v: back - .15, yaw: 0, h: 1.0}, {m: 'doner_grill', fallback: 'spit', u: .5, v: back - .15, yaw: 0, h: 1.0});
      else out.push({m: 'display_fridge', u: 0, v: back, yaw: 0, w: Math.min(w, 3.2)});
      for (let v = front + 1.8; v < back - 2.8; v += 2.4) for (let u = -hw + 1.1; u < hw - .9; u += 2.6) {
        out.push({m: 'wood_table', u, v, yaw: 0, h: .75});
        out.push({m: 'stool', u: u - .55, v, yaw: 0, h: .46}, {m: 'stool', u: u + .55, v, yaw: 0, h: .46});
      }
      out.push({m: 'chalkboard', u: hw - .5, v: front + .7, yaw: -Math.PI / 2, h: 1.2});
      break;
    }
    case 'cafe': case 'koffie': {
      const len = Math.min(hd * 2 - 2.4, 6), bu = hw - .75, bv = hd - len / 2 - .4;
      counter(bu, bv, len, Math.PI / 2);
      for (let k = 0; k < Math.floor(len / .75); k++) out.push({m: 'bar_stool', u: bu - .75, v: bv - len / 2 + .45 + k * .75, yaw: 0, h: .78});
      if (kind === 'cafe') out.push({m: 'bar_taps', u: bu, v: bv, y: 1.07, yaw: -Math.PI / 2, h: .55}, {m: 'beer_bar', u: bu, v: bv + len / 2 - .6, y: 1.07, yaw: -Math.PI / 2, h: .55});
      else out.push({m: 'espresso_machine', u: bu, v: bv, y: 1.07, yaw: -Math.PI / 2, h: .5}, {m: 'cake_display', u: bu, v: bv + len / 2 - .5, y: 1.07, yaw: -Math.PI / 2, h: .5}, {m: 'cash_register', u: bu, v: bv - len / 2 + .5, y: 1.07, yaw: -Math.PI / 2, h: .35});
      for (let v = front + 1.6; v < hd - 1.2; v += 2.4) for (let u = -hw + 1.1; u < bu - 1.9; u += 2.6) {
        out.push({m: 'wood_table', u, v, yaw: r(u + ',' + v) * 6.28, h: .75});
        out.push({m: 'stool', u: u - .6, v, yaw: 0, h: .46}, {m: 'stool', u: u + .6, v, yaw: 0, h: .46});
      }
      out.push({m: 'chalkboard', u: -hw + .5, v: front + .7, yaw: Math.PI / 2, h: 1.2}, {m: 'potted_plant', u: -hw + .5, v: hd - .5, yaw: 0, h: 1.2});
      break;
    }
    case 'bakker': {
      const w = Math.min(hw * 2 - 1, 5);
      out.push({m: 'cake_display', u: -w / 4, v: back - 1.3, yaw: 0, w: w / 2});
      out.push({m: 'display_case', u: w / 4, v: back - 1.3, yaw: 0, h: 1.25});
      counter(w / 2 + .2 < hw - .5 ? w / 2 + .2 : hw - .9, back - 1.3, .9);
      out.push({m: 'cash_register', u: w / 2 + .2 < hw - .5 ? w / 2 + .2 : hw - .9, v: back - 1.3, y: 1.07, yaw: 0, h: .35});
      out.push({m: 'bread_rack', u: 0, v: back, yaw: 0, w: Math.min(hw * 2 - .6, 3.2)});
      break;
    }
    case 'apotheek': case 'winkel': default: {
      const w = Math.min(hw * 2 - 1.2, 3.9), fashion = kind === 'winkel' && r('mode') < .5;
      out.push({m: kind === 'apotheek' ? 'pharmacy_shelf' : 'chips_shelf', u: 0, v: back, yaw: kind === 'apotheek' ? 0 : Math.PI, w});
      for (let v = front + 2.4; v < back - 2.2; v += 2.6) {
        if (kind === 'apotheek') out.push({m: 'pharmacy_shelf', u: -hw + .35, v, yaw: Math.PI / 2, w: 2}, {m: 'pharmacy_shelf', u: hw - .35, v, yaw: -Math.PI / 2, w: 2});
        else out.push({m: 'display_case', u: -hw + .7, v, yaw: Math.PI / 2, h: 1.25}, {m: 'display_case', u: hw - .7, v, yaw: -Math.PI / 2, h: 1.25});
        if (fashion && hw > 2.6) out.push({m: 'clothes_rack', u: 0, v, yaw: Math.PI / 2, w: 1.5});
      }
      counter(0, front + 2.2 + (hd > 4 ? 1.2 : 0), Math.min(2, hw), 0);
      out.push({m: 'cash_register', u: .4, v: front + 2.2 + (hd > 4 ? 1.2 : 0), y: 1.07, yaw: Math.PI, h: .35});
      out.push({m: 'potted_plant', u: hw - .5, v: front + .7, yaw: 0, h: 1.1});
    }
  }
  if (['kebab', 'snack', 'koffie', 'bakker'].includes(kind)) out.push({menu: true, u: 0, v: hd - .06, w: Math.min(hw * 2 - 1, 3.6)});
  lamps();
  return out.filter(it => it.light || it.menu || (Math.abs(it.u) < hw && Math.abs(it.v) < hd));
}

export const SHOP_MODELS = ['display_fridge', 'chips_shelf', 'cash_register', 'shopping_cart', 'atm', 'display_case', 'wood_table', 'stool',
  'chalkboard', 'bar_stool', 'beer_bar', 'cake_display', 'potted_plant',
  'doner_grill', 'espresso_machine', 'bread_rack', 'clothes_rack', 'pharmacy_shelf', 'fruit_stand', 'bar_taps'];
