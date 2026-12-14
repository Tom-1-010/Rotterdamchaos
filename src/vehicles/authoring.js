/* Parametrische voertuig-auteur: bouwt één model met losse, benoemde onderdelen.
 * Wordt door scripts/build-vehicle-assets.mjs gebruikt om echte GLB-assets te exporteren.
 * Dezelfde functie is de runtime-fallback als een asset niet geladen kan worden.
 *
 * Standaardknooppunten (zie catalog.js STANDARD_PARTS) zijn de enige afspraak:
 * een nieuw geïmporteerd model hoeft alleen deze namen te hebben en wordt dan
 * automatisch door de rig bestuurd. */
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {topLine, bottomLine, halfWidth, sideX, zAt, axleZ, buildBodyGeometry, buildPanelShell} from './body.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function physical(name, opts) { const m = new THREE.MeshPhysicalMaterial(opts); m.name = name; return m; }
function standard(name, opts) { const m = new THREE.MeshStandardMaterial(opts); m.name = name; return m; }

let uvKeeper = null;
/** 1×1 witte textuur: dwingt GLTFExporter TEXCOORD_0 af te exporteren.
 *  De runtime vervangt dit materiaal door de echte detailatlas. */
function keepUvTexture() {
  if (uvKeeper) return uvKeeper;
  const c = document.createElement('canvas'); c.width = c.height = 1;
  const x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, 1, 1);
  uvKeeper = new THREE.CanvasTexture(c); uvKeeper.name = 'uv_keep'; return uvKeeper;
}

export function createMaterials() {
  return {
    paint: physical('paint', {color: 0xf2f3f4, roughness: .30, metalness: .42, clearcoat: 1, clearcoatRoughness: .06, envMapIntensity: 1.0, side: THREE.DoubleSide, map: keepUvTexture()}),
    paintPlain: physical('paint_plain', {color: 0xf2f3f4, roughness: .30, metalness: .42, clearcoat: 1, clearcoatRoughness: .06, envMapIntensity: 1.0}),
    glass: physical('glass', {color: 0x121a22, roughness: .035, metalness: .05, clearcoat: 1, clearcoatRoughness: .02, transparent: true, opacity: .58, envMapIntensity: 1.45, side: THREE.DoubleSide}),
    trim: standard('trim', {color: 0x17181b, roughness: .62, metalness: .08, side: THREE.DoubleSide}),
    chrome: standard('chrome', {color: 0xd4d7db, roughness: .12, metalness: 1, envMapIntensity: 1.25}),
    tire: standard('tire', {color: 0x17181a, roughness: .93, metalness: 0, envMapIntensity: .35}),
    rim: standard('rim', {color: 0xc4c8cc, roughness: .22, metalness: 1, envMapIntensity: 1.2}),
    rimDark: standard('rim_dark', {color: 0x2a2c30, roughness: .3, metalness: .85, envMapIntensity: 1}),
    interior: standard('interior', {color: 0x34373c, roughness: .82, metalness: .02, side: THREE.DoubleSide}),
    fabric: standard('fabric', {color: 0x777b82, roughness: .96, metalness: 0, side: THREE.DoubleSide}),
    dash: standard('dash', {color: 0x3a3d42, roughness: .72, metalness: .03, side: THREE.DoubleSide}),
    screen: standard('screen', {color: 0x0b1820, emissive: 0x2b6d8a, emissiveIntensity: .7, roughness: .12, metalness: .1}),
    headlight: standard('headlight', {color: 0xe8efff, emissive: 0xfff2d8, emissiveIntensity: .22, roughness: .08, metalness: .15}),
    drl: standard('drl', {color: 0xffffff, emissive: 0xf4f8ff, emissiveIntensity: .7, roughness: .1}),
    taillight: standard('taillight', {color: 0x7a0b10, emissive: 0xff1a10, emissiveIntensity: .35, roughness: .15, metalness: .1}),
    indicator: standard('indicator', {color: 0xc06a12, emissive: 0xff8a12, emissiveIntensity: .25, roughness: .2, metalness: .05}),
    reverse: standard('reverse', {color: 0xe8eaec, emissive: 0xf2f4f6, emissiveIntensity: .12, roughness: .1}),
    plateLamp: standard('plate_light', {color: 0xf4f4ee, emissive: 0xfff8e8, emissiveIntensity: .25, roughness: .3}),
    badge: standard('badge', {color: 0xffffff, roughness: .28, metalness: .55, side: THREE.DoubleSide}),
    engine: standard('engine', {color: 0x2b2e33, roughness: .55, metalness: .65}),
    engineBay: standard('engine_bay', {color: 0x0e0f11, roughness: .95}),
    cargo: standard('cargo', {color: 0x34373c, roughness: .9}),
    exhaust: standard('exhaust', {color: 0x8d9196, roughness: .38, metalness: .9}),
    policeBlue: standard('police_blue', {color: 0x1c3f94, roughness: .35, metalness: .1}),
    policeWhite: standard('police_white', {color: 0xf4f6f8, roughness: .4, metalness: .05}),
    caliper: standard('caliper', {color: 0xb3141b, roughness: .35, metalness: .25}),
    gloss: standard('gloss_black', {color: 0x0b0c0e, roughness: .14, metalness: .3, envMapIntensity: 1.1}),
    taxiSign: standard('taxi_sign', {color: 0xf4f4f0, emissive: 0xfffef2, emissiveIntensity: .3, roughness: .35}),
  };
}

function mesh(name, geo, mat, {cast = true, receive = true} = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.name = name; m.castShadow = cast; m.receiveShadow = receive;
  return m;
}
function box(name, w, h, d, mat, pos, rot) {
  const m = mesh(name, new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(...pos); if (rot) m.rotation.set(...rot); return m;
}
function empty(name, pos) { const g = new THREE.Group(); g.name = name; if (pos) g.position.set(...pos); return g; }

function clean(geo, keepUv = false) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && !(keepUv && k === 'uv')) g.deleteAttribute(k);
  return g;
}
function merge(parts, keepUv = false) {
  const gs = parts.map(g => clean(g, keepUv));
  const ready = gs.every(g => !!g.attributes.uv);
  return mergeGeometries(gs.map(g => { if (!ready) g.deleteAttribute('uv'); return g; }));
}

/* ------------------------------------------------------------------ */
/* Wielen                                                              */
/* ------------------------------------------------------------------ */
function wheelGeometry(s, lod, side) {
  const r = s.r, width = s.r * (s.kind === 'van' ? .82 : .70), w2 = width / 2;
  const seg = lod >= 2 ? 10 : lod === 1 ? 16 : 28;
  const rim = r * .64;
  const prof = [[rim * .98, -w2 * .82], [rim * 1.04, -w2 * .96], [r * .86, -w2], [r * .96, -w2 * .9], [r, -w2 * .7], [r, w2 * .7], [r * .96, w2 * .9], [r * .86, w2], [rim * 1.04, w2 * .96], [rim * .98, w2 * .82]];
  const tire = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), seg);
  tire.rotateZ(Math.PI / 2);
  const parts = [tire];
  if (lod < 2) {
    const barrel = new THREE.CylinderGeometry(rim * .97, rim * .97, width * .78, seg, 1, true); barrel.rotateZ(Math.PI / 2);
    parts.push(barrel);
    const lip = new THREE.TorusGeometry(rim * .99, .012, 4, seg); lip.rotateY(Math.PI / 2); lip.translate(side * w2 * .8, 0, 0);
    parts.push(lip);
    const spokes = s.kind === 'van' ? 6 : 5;
    const hubR = rim * .24;
    if (s.sport) {
      // 5 Y-spaken: een korte stam die zich halverwege in twee armen splitst
      const mid = hubR + (rim - hubR) * .42;
      for (let i = 0; i < spokes; i++) {
        const a = i / spokes * Math.PI * 2;
        const stem = new THREE.BoxGeometry(.034, mid - hubR + .02, .062);
        stem.translate(side * w2 * .64, hubR + (mid - hubR) / 2, 0); stem.rotateX(a); parts.push(stem);
        for (const d of [-1, 1]) {
          const len = rim - mid + .01;
          const arm = new THREE.BoxGeometry(.03, len, .036);
          arm.translate(0, len / 2, 0); arm.rotateX(d * .36); arm.translate(side * w2 * .62, mid - .01, 0); arm.rotateX(a);
          parts.push(arm);
        }
      }
    } else for (let i = 0; i < spokes; i++) {
      const a = i / spokes * Math.PI * 2;
      const sw = s.kind === 'van' ? .05 : .055;
      const sp = new THREE.BoxGeometry(.03, rim - hubR, sw);
      sp.translate(side * w2 * .66, hubR + (rim - hubR) / 2, 0); sp.rotateX(a);
      parts.push(sp);
      if (s.kind !== 'van') { const sp2 = sp.clone(); sp2.rotateX(Math.PI / spokes * .28); parts.push(sp2); }
    }
    const hub = new THREE.CylinderGeometry(hubR, hubR * 1.1, .05, 12); hub.rotateZ(Math.PI / 2); hub.translate(side * w2 * .68, 0, 0); parts.push(hub);
  } else {
    const hub = new THREE.CylinderGeometry(rim * .92, rim * .92, width * .5, seg); hub.rotateZ(Math.PI / 2); parts.push(hub);
  }
  const rimGeo = merge(parts.filter(g => g !== tire));
  return {tire, rim: rimGeo, r, width};
}

function buildWheel(name, s, mats, {x, z, front, lod, spinName}) {
  const pivot = empty(name, [x, s.r, z]);
  pivot.userData = {part: 'wheel', front: !!front, side: Math.sign(x), radius: s.r};
  const spin = empty(spinName, [0, 0, 0]);
  const side = Math.sign(x) || 1;
  const W = wheelGeometry(s, lod, side);
  spin.add(mesh(name + '_tire', W.tire, mats.tire));
  spin.add(mesh(name + '_rim', W.rim, s.kind === 'suv' || front === undefined ? mats.rim : mats.rim));
  if (lod === 0) {
    const disc = new THREE.CylinderGeometry(W.r * .72, W.r * .72, .022, 18); disc.rotateZ(Math.PI / 2); disc.translate(side * .04, 0, 0);
    pivot.add(mesh(name + '_disc', disc, mats.chrome));
    const cal = s.sport
      ? box(name + '_caliper', .07, .15, .22, mats.caliper, [side * .065, W.r * .42, -W.r * .38], [-.45, 0, 0])
      : box(name + '_caliper', .06, .12, .16, mats.rimDark, [side * .07, W.r * .5, -W.r * .35]);
    pivot.add(cal);
  }
  pivot.add(spin);
  return pivot;
}

/* ------------------------------------------------------------------ */
/* Deuren                                                              */
/* ------------------------------------------------------------------ */
function doorZones(s, doors) {
  const front = zAt(s, s.glassF - .015);
  const split = zAt(s, lerp(s.glassR, s.glassF, doors <= 3 ? 1 : .52));
  const rear = zAt(s, s.glassR + .10);
  return {front, split, rear};
}

function buildDoor(s, mats, {side, id, z0, z1, lod, front, solid}) {
  const hingeY = (s.sill + s.belt) / 2;
  const f0 = (z0 + s.L / 2) / s.L;
  const pivot = empty(id, [side * sideX(s, f0, hingeY), hingeY, z0]);
  pivot.userData = {part: 'door', side, hinge: 'y', openAngle: -side * 1.12, closed: true, z0, z1};
  const yBot = s.sill + .055;
  // het deurpaneel loopt door tot de daklijn; de detailatlas schildert het raam,
  // de stijl en de deurnaad, zodat het gesloten model rustig en realistisch blijft.
  const geo = buildPanelShell(lod >= 2 ? 3 : 5, lod >= 2 ? 3 : 5, (u, v) => {
    const z = lerp(z0, z1, u), f = (z + s.L / 2) / s.L, top = topLine(s, f) - .015;
    const y = lerp(yBot, top, v);
    return new THREE.Vector3(side * (sideX(s, f, y) + .008), y, z).sub(pivot.position);
  }, () => [-side * .042, 0, 0], (u, v) => {
    const z = lerp(z0, z1, u), f = (z + s.L / 2) / s.L, top = topLine(s, f) - .015;
    const y = lerp(yBot, top, v);
    return [z / s.L + .5, Math.min(1, y / (s.H * 1.02)) * .5];
  });
  pivot.add(mesh(id + '_skin', geo, mats.paint));
  // deurkaart (binnenkant), zichtbaar bij open deur
  if (lod === 0) {
    const fcard = ((z0 + z1) / 2 + s.L / 2) / s.L;
    const card = box(id + '_card', .025, s.belt - s.sill - .18, Math.abs(z1 - z0) * .72, mats.fabric, [side * (sideX(s, fcard, s.belt - .2) - .05) - pivot.position.x, (s.sill + s.belt) / 2 - .05 - pivot.position.y, (z0 + z1) / 2 - pivot.position.z]);
    pivot.add(card);
  }
  // handgreep
  if (lod === 0) {
    const hz = lerp(z0, z1, .70), f = (hz + s.L / 2) / s.L;
    pivot.add(box(id + '_handle', .03, .045, .18, mats.chrome, [side * (sideX(s, f, s.belt - .09) + .02) - pivot.position.x, s.belt - .09 - pivot.position.y, hz - pivot.position.z]));
  }
  return pivot;
}


/* ------------------------------------------------------------------ */
/* Motorkap, kofferklep, motorruimte                                    */
/* ------------------------------------------------------------------ */
function buildHood(s, mats, {lod}) {
  const zHinge = zAt(s, s.cowl) - .015, zNose = s.L / 2 - .025;
  const yH = topLine(s, s.cowl) + .012;
  const pivot = empty('hood', [0, yH, zHinge]);
  pivot.userData = {part: 'hood', hinge: 'x', openAngle: -.92, closed: true};
  const geo = buildPanelShell(lod >= 2 ? 3 : 6, lod >= 2 ? 2 : 4, (u, v) => {
    const f = lerp(s.cowl, 1 - .012, u), z = zAt(s, f), hw = halfWidth(s, f) * .86;
    const x = lerp(-hw, hw, v);
    return new THREE.Vector3(x, topLine(s, f) + .012, z).sub(pivot.position);
  }, () => [0, -.035, 0], (u, v) => {
    const f = lerp(s.cowl, 1 - .012, u), z = zAt(s, f), hw = halfWidth(s, f) * .86;
    const x = lerp(-hw, hw, v);
    return [(x / s.W + .5) * .5, .5 + (z / s.L + .5) * .5];
  });
  pivot.add(mesh('hood_skin', geo, mats.paint));
  return pivot;
}

function buildEngineBay(s, mats, {lod}) {
  const g = empty('engine_bay', [0, 0, 0]);
  const z0 = zAt(s, s.cowl) + .02, z1 = s.L / 2 - .10;
  const y0 = s.sill + .06, y1 = Math.max(y0 + .1, Math.min(s.hoodF, s.hoodR) - .10);
  g.add(box('engine_bay_box', s.W * .68, y1 - y0, Math.abs(z1 - z0), mats.engineBay, [0, (y0 + y1) / 2, (z0 + z1) / 2]));
  if (lod === 0) {
    g.add(box('engine_block', .52, .22, .46, mats.engine, [0, y0 + .17, z1 - .38]));
    g.add(box('engine_cover', .40, .05, .30, mats.trim, [0, y0 + .30, z1 - .38]));
    g.add(box('battery', .22, .16, .18, mats.trim, [-s.W * .22, y0 + .14, z1 - .55]));
    g.add(box('fluid_tank', .16, .12, .20, mats.chrome, [s.W * .24, y0 + .17, z1 - .55]));
    for (const sd of [-1, 1]) g.add(box('bay_wall', .03, y1 - y0, Math.abs(z1 - z0), mats.engineBay, [sd * s.W * .33, (y0 + y1) / 2, (z0 + z1) / 2]));
  }
  return g;
}

function buildTrunk(s, mats, {lod}) {
  const pivot = empty('trunk', [0, 0, 0]);
  const sedan = s.kind === 'sedan';
  if (sedan) {
    const zHinge = zAt(s, s.bootLen + s.tail);
    const zEnd = -s.L / 2 + .025;
    const y = s.tailTop + .012;
    pivot.position.set(0, y, zHinge);
    pivot.userData = {part: 'trunk', hinge: 'x', openAngle: .95, closed: true};
    const geo = buildPanelShell(lod >= 2 ? 3 : 6, lod >= 2 ? 2 : 3, (u, v) => {
      const z = lerp(zHinge, zEnd, u), f = (z + s.L / 2) / s.L, hw = halfWidth(s, f) * .82;
      const x = lerp(-hw, hw, v);
      return new THREE.Vector3(x, s.tailTop + .012 + (z - zHinge) * .02, z).sub(pivot.position);
    }, () => [0, -.03, 0]);
    pivot.add(mesh('trunk_skin', geo, mats.paintPlain));
    pivot.add(box('trunk_cavity', s.W * .66, .24, Math.abs(zEnd - zHinge) * .9, mats.interior, [0, s.tailTop - .16 - pivot.position.y, (zHinge + zEnd) / 2 - pivot.position.z]));
  } else {
    const zRear = -s.L / 2 + .035;
    const yTop = s.H - .06, yBot = Math.max(s.tailTop - .02, s.belt + .1);
    pivot.position.set(0, yTop, zRear - .01);
    pivot.userData = {part: 'trunk', hinge: 'x', openAngle: 1.05, closed: true};
    const geo = buildPanelShell(lod >= 2 ? 3 : 5, lod >= 2 ? 2 : 4, (u, v) => {
      const x = lerp(-halfWidth(s, .03) * .80, halfWidth(s, .03) * .80, u);
      const y = lerp(yTop, yBot, v);
      const z = zRear + (y - yBot) * .10;
      return new THREE.Vector3(x, y, z).sub(pivot.position);
    }, () => [0, 0, -.03]);
    pivot.add(mesh('trunk_skin', geo, mats.paintPlain));
    if (lod < 2) {
      const glass = buildPanelShell(3, 2, (u, v) => {
        const x = lerp(-halfWidth(s, .05) * .68, halfWidth(s, .05) * .68, u);
        const y = lerp(yTop - .14, yTop - Math.min(.56, (yTop - yBot) * .70), v);
        return new THREE.Vector3(x, y, zRear + .03 + (y - yBot) * .12).sub(pivot.position);
      }, () => [0, 0, -.006]);
      pivot.add(mesh('trunk_glass', glass, mats.glass));
    }
    if (lod === 0) pivot.add(box('trunk_cavity', s.W * .60, .3, .42, mats.interior, [0, yBot - .12 - pivot.position.y, zRear + .2 - pivot.position.z]));
  }
  return pivot;
}

/* ------------------------------------------------------------------ */
/* Interieur                                                           */
/* ------------------------------------------------------------------ */
function seat(mats, x, z, y, w = .46) {
  const g = empty('seat', [x, y, z]);
  g.add(box('seat_cushion', w, .115, .48, mats.fabric, [0, .05, 0]));
  const back = box('seat_back', w, .55, .11, mats.fabric, [0, .34, -.20]); back.rotation.x = -.16; g.add(back);
  g.add(box('seat_head', w * .58, .19, .10, mats.fabric, [0, .68, -.24]));
  return g;
}

function buildInterior(s, def, mats, {lod}) {
  const g = empty('interior');
  if (lod >= 2) return g;
  const zCowl = zAt(s, s.cowl);
  const floorY = s.sill + .035;
  const cabinZ = zAt(s, lerp(s.roofR, s.roofF, .38));
  const seatZF = zAt(s, lerp(s.roofR, s.roofF, .70));
  const seatZR = zAt(s, lerp(s.roofR, s.roofF, .24));
  g.add(box('floor', s.W * .78, .035, s.L * .55, mats.cargo, [0, floorY, (cabinZ + seatZR) / 2]));
  g.add(box('tunnel', .18, .13, s.L * .42, mats.interior, [0, floorY + .06, (cabinZ + seatZR) / 2]));
  // dashboard
  const dashY = s.belt - .02;
  const dash = box('dashboard', s.W * .80, .24, .30, mats.dash, [0, dashY, zCowl - .17]); dash.rotation.x = -.14; g.add(dash);
  g.add(box('dash_top', s.W * .78, .05, .28, mats.dash, [0, dashY + .14, zCowl - .21], [-.18, 0, 0]));
  g.add(box('cluster', .32, .13, .03, mats.screen, [-.37, dashY + .09, zCowl - .30], [0, 0, 0]));
  g.add(box('center_screen', .21, .16, .025, mats.screen, [0, dashY + .04, zCowl - .30]));
  // stuurwiel
  const wheel = new THREE.Group(); wheel.name = 'steering_wheel';
  wheel.position.set(-.37, s.belt + .06, zCowl - .38);
  wheel.rotation.x = -.28;
  const rim = new THREE.TorusGeometry(.17, .022, 6, 20); wheel.add(mesh('steer_rim', rim, mats.interior));
  for (const a of [0, Math.PI * .66, Math.PI * 1.33]) {
    const spoke = box('steer_spoke', .03, .13, .018, mats.interior, [Math.sin(a) * .075, Math.cos(a) * .075, 0], [0, 0, -a]);
    wheel.add(spoke);
  }
  g.add(wheel);
  g.add(box('steer_column', .07, .07, .28, mats.interior, [-.37, s.belt + .02, zCowl - .25], [.25, 0, 0]));
  g.add(box('gear_lever', .035, .10, .035, mats.chrome, [0, floorY + .20, zCowl - .40]));
  // stoelen (LHD: bestuurder links)
  const frontY = floorY + .02;
  const seatX = Math.min(s.W * .23, .40);
  const sfL = seat(mats, -seatX, seatZF, frontY); sfL.name = 'seat_FL';
  const sfR = seat(mats, seatX, seatZF, frontY); sfR.name = 'seat_FR';
  g.add(sfL, sfR);
  if (def.seats >= 4) {
    const benchW = Math.min(s.W * .78, 1.36);
    const bench = empty('seat_RL', [0, frontY + .01, seatZR]);
    bench.add(box('bench_cushion', benchW, .13, .48, mats.fabric, [0, .05, 0]));
    bench.add(box('bench_back', benchW, .52, .12, mats.fabric, [0, .31, -.20], [-.12, 0, 0]));
    for (const x of [-.42, 0, .42]) bench.add(box('bench_head', .24, .18, .10, mats.fabric, [x, .62, -.24]));
    g.add(bench);
    const rc = empty('seat_RR', [.42, frontY + .01, seatZR]); g.add(rc);
    const rl = empty('seat_RC', [0, frontY + .01, seatZR]); g.add(rl);
  }
  // hemel, zonnekleppen, binnenspiegel
  const roofY = s.H - .045;
  g.add(box('headliner', s.W * .70, .02, Math.abs(zAt(s, s.roofF) - zAt(s, s.roofR)) * .80, mats.fabric, [0, roofY, zAt(s, lerp(s.roofR, s.roofF, .5))]));
  g.add(box('dome_light', .16, .018, .09, mats.plateLamp, [0, roofY - .012, zAt(s, lerp(s.roofR, s.roofF, .45))]));
  g.add(box('rearview_mirror', .24, .07, .03, mats.interior, [0, s.H - .12, zAt(s, s.roofF) - .02]));
  for (const sd of [-1, 1]) g.add(box('sun_visor', .28, .02, .16, mats.fabric, [sd * .30, s.H - .10, zAt(s, s.roofF) - .06], [.12, 0, 0]));
  // deurkaarten en binnenwand aan de binnenzijde: door de echte deuropening
  // zie je stof en niet de tegenoverliggende blauwe carrosserie
  if (def.seats >= 4) for (const sd of [-1, 1]) {
    const zc = zAt(s, lerp(s.roofR, s.roofF, .5));
    g.add(box('door_card', .03, .42, s.L * .38, mats.fabric, [sd * (s.W * .42 - .02), s.belt - .25, zc]));
    g.add(box('interior_panel', .022, s.belt - s.sill - .12, Math.abs(zAt(s, s.roofF) - zAt(s, s.roofR)) * .85, mats.fabric, [sd * (s.W * .44), (s.sill + s.belt) / 2 + .01, zc]));
    g.add(box('door_sill', .05, .04, Math.abs(zAt(s, s.roofF) - zAt(s, s.roofR)) * .8, mats.trim, [sd * (s.W * .44), s.sill + .04, zc]));
  }
  // vrachtruimte bij bestelbussen
  if (s.kind === 'van') {
    g.add(box('cargo_floor', s.W * .84, .04, s.L * .48, mats.cargo, [0, s.sill + .06, -s.L * .24]));
    g.add(box('partition', s.W * .78, s.H - s.sill - .18, .04, mats.interior, [0, (s.sill + s.H) / 2, seatZR - .45]));
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* Verlichting, spiegels, bumpers, badges                              */
/* ------------------------------------------------------------------ */
function buildLights(s, mats, {lod}) {
  const g = empty('lights');
  const zF = s.L / 2 - .01, zR = -s.L / 2 + .009;
  const yH = Math.max(s.sill + .35, s.hoodF - .22);
  const yT = Math.max(s.belt + .02, s.tailTop - .22);
  // Koplampen/achterlichten zitten in de detailatlas (emissive masker). Alleen de
  // richtingaanwijzers blijven losse geometrie, zodat links/rechts onafhankelijk knipperen.
  for (const sd of [-1, 1]) {
    const label = sd < 0 ? 'L' : 'R';
    g.add(box('indicator_FL'.replace('L', label), .13, .06, .05, mats.indicator, [sd * (s.W * .43), yH - .01, zF + .004]));
    g.add(box('indicator_RL'.replace('L', label), .11, .065, .045, mats.indicator, [sd * (s.W * .43), yT - .055, zR - .004]));
    if (lod === 0) g.add(box('side_repeater_' + label, .018, .032, .10, mats.indicator, [sd * (s.W / 2 + .004), s.belt - .16, s.axF + .55]));
    // achterlichtunits (de klep bedekt het atlas-masker; losse units blijven zichtbaar)
    g.add(box('taillight_' + label, .26, .14, .04, mats.taillight, [sd * (s.W * .32), yT, -s.L / 2 - .012]));
    g.add(box('reverse_' + label, .08, .04, .035, mats.reverse, [sd * (s.W * .27), yT - .085, -s.L / 2 - .014]));
  }
  g.add(box('plate_light', .16, .022, .025, mats.plateLamp, [0, yT - .13, zR - .008]));
  return g;
}

function buildMirrors(s, mats, {lod}) {
  const g = empty('mirrors');
  const z = zAt(s, s.cowl) - .03, y = s.belt + .13;
  for (const sd of [-1, 1]) {
    const p = empty('mirror_' + (sd < 0 ? 'L' : 'R'), [sd * (halfWidth(s, s.cowl) * .93), y, z]);
    p.userData = {part: 'mirror', side: sd, foldAngle: sd * 1.15, folded: false};
    p.add(box('mirror_arm', .07, .032, .045, mats.trim, [sd * .032, 0, 0]));
    const housing = new THREE.Mesh(new THREE.SphereGeometry(.085, lod >= 2 ? 6 : 10, lod >= 2 ? 4 : 7), s.sport ? mats.gloss : mats.paintPlain);
    housing.name = 'mirror_housing'; housing.scale.set(1.35, .72, .55); housing.position.set(sd * .095, .01, -.01); housing.castShadow = true;
    p.add(housing);
    if (lod === 0) {
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(.13, .075), mats.chrome);
      glass.name = 'mirror_glass'; glass.position.set(sd * .105, .01, -.047); glass.rotation.y = Math.PI;
      p.add(glass);
    }
    g.add(p);
  }
  return g;
}

function buildBumpers(s, mats, {lod}) {
  if (s.sport) return buildSportBumpers(s, mats, {lod});
  const g = empty('bumpers');
  const zF = s.L / 2, zR = -s.L / 2;
  g.add(box('front_bumper', s.W * .94, .22, .12, mats.paintPlain, [0, s.sill + .12, zF - .02]));
  g.add(box('front_lip', s.W * .90, .07, .10, mats.trim, [0, s.sill - .005, zF - .015]));
  g.add(box('grille', s.W * (s.kind === 'van' ? .62 : .44), .17, .035, mats.trim, [0, Math.max(s.sill + .32, s.hoodF - .30), zF + .015]));
  for (let i = 0; i < (lod >= 2 ? 0 : 3); i++) g.add(box('grille_slat', s.W * .40, .012, .012, mats.chrome, [0, Math.max(s.sill + .26, s.hoodF - .36) + i * .045, zF + .036]));
  g.add(box('lower_intake', s.W * .58, .13, .06, mats.trim, [0, s.sill + .03, zF + .005]));
  g.add(box('rear_bumper', s.W * .94, .20, .12, mats.paintPlain, [0, s.sill + .13, zR + .02]));
  g.add(box('rear_diffuser', s.W * .68, .06, .10, mats.trim, [0, s.sill + .01, zR + .005]));
  for (const sd of [-1, 1]) g.add(box('exhaust', .07, .06, .14, mats.exhaust, [sd * s.W * .26, s.sill + .015, zR - .02]));
  // sideskirts
  for (const sd of [-1, 1]) g.add(box('side_skirt', .05, .07, s.L * .45, mats.trim, [sd * (s.W / 2 - .02), s.sill + .01, 0]));
  return g;
}

/** Sportvariant (RS): grote zwarte honingraatgrille, brede zijinlaten met blad,
 *  splitter, sideblades, diffusor met vinnen, twee ovale uitlaten en dakspoiler. */
function buildSportBumpers(s, mats, {lod}) {
  const g = empty('bumpers');
  const zF = s.L / 2, zR = -s.L / 2, W = s.W;
  // voorbumper in lak, iets naar voren voor een agressievere neus
  g.add(box('front_bumper', W * .94, .24, .13, mats.paintPlain, [0, s.sill + .13, zF - .02]));
  // singleframe-grille: trapezium van boxen (breder onder), glanzend zwart
  const gTop = s.hoodF - .07, gBot = s.sill + .05, gH = gTop - gBot, gY = (gTop + gBot) / 2, gz = zF + .03;
  const rows = 4;
  for (let i = 0; i < rows; i++) {
    const t = (i + .5) / rows, y = lerp(gBot, gTop, t), w = W * lerp(.58, .46, t);
    g.add(box('grille', w, gH / rows + .004, .05, mats.gloss, [0, y, gz]));
  }
  g.add(box('grille_frame', W * .48, .028, .06, mats.gloss, [0, gTop, gz + .004]));
  if (lod < 2) {
    // honingraat: diagonale ribben in twee richtingen voor het rooster
    const n = lod === 0 ? 9 : 5;
    for (let i = 0; i < n; i++) for (const d of [-1, 1]) {
      const x = lerp(-W * .2, W * .2, i / (n - 1));
      g.add(box('grille_hex', .016, gH * .92, .012, mats.trim, [x, gY, gz + .029], [0, 0, d * .62]));
    }
  }
  // zijinlaten met horizontaal blad (zwart) en een rand in lak
  for (const sd of [-1, 1]) {
    g.add(box('side_intake', W * .17, .21, .05, mats.gloss, [sd * W * .385, s.sill + .14, zF + .012]));
    g.add(box('intake_blade', W * .19, .025, .07, mats.paintPlain, [sd * W * .385, s.sill + .11, zF + .028]));
    g.add(box('intake_fin', .02, .19, .06, mats.trim, [sd * W * .30, s.sill + .14, zF + .02]));
    // flaplijst onder de koplamp
    g.add(box('canard', W * .16, .03, .09, mats.gloss, [sd * W * .40, s.sill + .27, zF - .005], [0, sd * .12, 0]));
  }
  // splitter
  g.add(box('front_splitter', W * .92, .03, .16, mats.gloss, [0, s.sill - .025, zF - .01]));
  // achterbumper + diffusor met vinnen en twee grote ovale uitlaten
  g.add(box('rear_bumper', W * .95, .22, .13, mats.paintPlain, [0, s.sill + .14, zR + .02]));
  g.add(box('rear_diffuser', W * .80, .12, .12, mats.gloss, [0, s.sill + .02, zR + .005]));
  if (lod < 2) for (const x of [-.18, -.06, .06, .18]) g.add(box('diffuser_fin', .018, .11, .14, mats.trim, [x, s.sill + .03, zR - .005]));
  for (const sd of [-1, 1]) {
    const pipe = new THREE.CylinderGeometry(.062, .062, .16, lod >= 2 ? 8 : 16, 1, true);
    pipe.rotateX(Math.PI / 2); pipe.scale(1.35, .78, 1); pipe.translate(sd * W * .33, s.sill + .03, zR - .03);
    g.add(mesh('exhaust', pipe, mats.exhaust));
    if (lod < 2) {
      const inner = new THREE.CircleGeometry(.054, 14); inner.rotateY(Math.PI); inner.scale(1.35, .78, 1); inner.translate(sd * W * .33, s.sill + .03, zR + .01);
      g.add(mesh('exhaust_inner', inner, mats.engineBay, {cast: false}));
    }
  }
  // sideblades in glanzend zwart + dorpel
  for (const sd of [-1, 1]) {
    g.add(box('side_skirt', .06, .08, s.L * .47, mats.gloss, [sd * (s.W / 2 - .015), s.sill + .005, 0]));
    g.add(box('side_blade', .03, .025, s.L * .40, mats.trim, [sd * (s.W / 2 + .012), s.sill - .03, 0]));
  }
  // dakspoiler boven de achterklep + zwarte dakrails-look
  const roofY = topLine(s, s.roofR) - .01;
  g.add(box('roof_spoiler', s.W * .74, .035, .24, mats.paintPlain, [0, roofY + .02, zAt(s, s.roofR) - .08], [-.12, 0, 0]));
  if (lod < 2) for (const sd of [-1, 1]) g.add(box('spoiler_end', .03, .06, .2, mats.gloss, [sd * s.W * .37, roofY + .01, zAt(s, s.roofR) - .08]));
  return g;
}

function buildBadges(s, mats, {lod}) {
  const g = empty('badges');
  if (lod >= 2) return g;
  const front = new THREE.Mesh(new THREE.PlaneGeometry(.16, .16), mats.badge);
  front.name = 'badge_front'; front.position.set(0, s.badgeY ?? Math.max(s.sill + .33, s.hoodF - .30), s.L / 2 + (s.sport ? .068 : .038)); g.add(front);
  const rear = new THREE.Mesh(new THREE.PlaneGeometry(.14, .14), mats.badge);
  rear.name = 'badge_rear'; rear.position.set(0, s.tailTop - .30, -s.L / 2 - .038); rear.rotation.y = Math.PI; g.add(rear);
  return g;
}

function buildAnchors(s, def) {
  const g = empty('anchors');
  const front = empty('plate_front', [0, s.plateY ?? s.sill + .32, s.L / 2 + .075]);
  const rear = empty('plate_rear', [0, Math.max(s.sill + .34, s.tailTop - .38), -s.L / 2 - .075]); rear.rotation.y = Math.PI;
  g.add(front, rear);
  const seatX = Math.min(s.W * .23, .40);
  const seatY = s.sill + .04, seatZF = zAt(s, lerp(s.roofR, s.roofF, .70)), seatZR = zAt(s, lerp(s.roofR, s.roofF, .24));
  g.add(empty('seat_FL', [-seatX, seatY, seatZF]), empty('seat_FR', [seatX, seatY, seatZF]));
  g.add(empty('seat_RL', [-.42, seatY, seatZR]), empty('seat_RC', [0, seatY, seatZR]), empty('seat_RR', [.42, seatY, seatZR]));
  return g;
}

/* ------------------------------------------------------------------ */
/* Publiek                                                             */
/* ------------------------------------------------------------------ */
export function buildVehicleScene(def, {lod = 0} = {}) {
  const s = {...def.body};
  const mats = createMaterials();
  const root = empty('vehicle');
  root.userData = {
    model: def.id, lod, brand: def.brand, modelName: def.model,
    dimensions: {width: s.W, height: s.H, depth: s.L}, wheelbase: s.wb,
    standard: 'rotterdamchaos-vehicle-1',
  };
  const zones = doorZones(s, def.doors);
  const five = def.doors >= 4;
  // echte uitsparingen in de zijwand; de deurpanelen sluiten ze
  s.doorCuts = five
    ? [{z0: zones.front, z1: zones.split}, {z0: zones.split, z1: zones.rear}]
    : [{z0: zones.front, z1: zones.rear}];
  const bodyMesh = mesh('body', buildBodyGeometry(s, {stations: lod >= 2 ? 26 : lod === 1 ? 48 : 72, quality: lod >= 2 ? .55 : lod === 1 ? .75 : 1}), mats.paint);
  bodyMesh.userData = {part: 'body', paint: true};
  root.add(bodyMesh);

  // deuren
  const doors = [];
  const solidRear = s.kind === 'van' || def.doors === 3;
  for (const side of [-1, 1]) {
    const front = buildDoor(s, mats, {side, id: side < 0 ? 'door_FL' : 'door_FR', z0: zones.front, z1: five ? zones.split : zones.rear, lod, front: true, solid: false});
    doors.push(front);
    if (five) {
      const rear = buildDoor(s, mats, {side, id: side < 0 ? 'door_RL' : 'door_RR', z0: zones.split, z1: zones.rear, lod, front: false, solid: solidRear});
      doors.push(rear);
    }
  }
  root.add(...doors);

  root.add(buildHood(s, mats, {lod}));
  const engine = buildEngineBay(s, mats, {lod});
  root.add(engine);
  root.add(buildTrunk(s, mats, {lod}));
  root.add(buildInterior(s, def, mats, {lod}));
  root.add(buildLights(s, mats, {lod}));
  root.add(buildMirrors(s, mats, {lod}));
  root.add(buildBumpers(s, mats, {lod}));
  root.add(buildBadges(s, mats, {lod}));
  // ruiten, grille en lampen worden door de detailatlas op de carrosserie geschilderd
  // wieldoorgangen
  const {axF, axR} = axleZ(s);
  const track = s.W / 2 - s.r * .30 - .03;
  const wheels = [
    buildWheel('wheel_FL', s, mats, {x: -track, z: axF, front: true, lod, spinName: 'wheel_FL_spin'}),
    buildWheel('wheel_FR', s, mats, {x: track, z: axF, front: true, lod, spinName: 'wheel_FR_spin'}),
    buildWheel('wheel_RL', s, mats, {x: -track, z: axR, front: false, lod, spinName: 'wheel_RL_spin'}),
    buildWheel('wheel_RR', s, mats, {x: track, z: axR, front: false, lod, spinName: 'wheel_RR_spin'}),
  ];
  root.add(...wheels);
  // wielkuipen + zichtbare zwarte wielkastlip
  if (lod === 0) {
    for (const az of [axF, axR]) for (const sd of [-1, 1]) {
      const arch = new THREE.CylinderGeometry(s.r + .06, s.r + .06, .16, 14, 1, true, -.2, Math.PI + .4);
      arch.rotateZ(Math.PI / 2); arch.translate(sd * (s.W / 2 - .12), s.r, az);
      root.add(mesh('arch_liner', arch, mats.trim, {cast: false}));
      const lip = new THREE.TorusGeometry(s.r + .055, .028, 4, 14, Math.PI);
      lip.rotateY(Math.PI / 2); lip.translate(sd * (s.W / 2 - .005), s.r, az);
      root.add(mesh('arch_lip', lip, mats.trim));
      if (s.kind === 'van' || s.kind === 'estate') root.add(box('mudflap', .22, .18, .04, mats.trim, [sd * (s.W / 2 - .10), s.r - .06, az - s.r - .22]));
    }
  }
  root.add(buildAnchors(s, def));
  // draw calls beperken: statische delen per materiaal samenvoegen; op LOD2 alles.
  if (lod >= 2) mergeEverything(root);
  else optimizeStatic(root, {
    animated: ['door_FL', 'door_FR', 'door_RL', 'door_RR', 'hood', 'trunk', 'wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR', 'mirror_L', 'mirror_R', 'steering_wheel'],
    keep: ['body', 'indicator_FL', 'indicator_FR', 'indicator_RL', 'indicator_RR'],
  });
  return root;
}

/* ------------------------------------------------------------------ */
/* Draw-call-optimalisatie: statische delen per materiaal samenvoegen.  */
/* ------------------------------------------------------------------ */
function mergeSafe(geos) {
  const cleanOnes = geos.map(g => g.index ? g.toNonIndexed() : g.clone());
  const allUv = cleanOnes.every(g => !!g.attributes.uv);
  for (const g of cleanOnes) {
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && !(allUv && k === 'uv')) g.deleteAttribute(k);
  }
  return mergeGeometries(cleanOnes);
}

function relativeGeometry(root, mesh) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const g = mesh.geometry.clone();
  g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld));
  return g;
}

function mergeDirectByMaterial(root, skipNames = []) {
  const buckets = new Map();
  for (const o of [...root.children]) {
    if (!o.isMesh || skipNames.includes(o.name)) continue;
    const key = Array.isArray(o.material) ? o.material.map(m => m.uuid).join('|') : o.material.uuid;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(o);
  }
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const geos = list.map(o => relativeGeometry(root, o));
    const merged = mergeSafe(geos);
    if (!merged) continue;
    const m = mesh(list[0].material.name + '_merged', merged, list[0].material, {cast: list.some(o => o.castShadow), receive: list.some(o => o.receiveShadow)});
    for (const o of list) o.parent.remove(o);
    root.add(m);
  }
}

/** Verplaats alle niet-geanimeerde meshes naar de root en voeg per materiaal samen. */
function optimizeStatic(root, {animated = [], keep = []} = {}) {
  const skip = new Set(animated);
  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverse(o => { if (!o.isMesh) return; for (let p = o; p && p !== root; p = p.parent) if (skip.has(p.name)) return; meshes.push(o); });
  for (const o of meshes) {
    if (keep.includes(o.name)) continue;
    const g = relativeGeometry(root, o);
    const m = mesh('_static', g, o.material, {cast: o.castShadow, receive: o.receiveShadow});
    o.parent.remove(o);
    root.add(m);
  }
  mergeDirectByMaterial(root, keep);
}

/** LOD2: alles samenvoegen (geen deuren/wielanimatie nodig op afstand). */
function mergeEverything(root) {
  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverse(o => { if (o.isMesh) meshes.push(o); });
  for (const o of meshes) {
    const g = relativeGeometry(root, o);
    const m = mesh('_lod2', g, o.material, {cast: o.castShadow, receive: o.receiveShadow});
    o.parent.remove(o);
    root.add(m);
  }
  mergeDirectByMaterial(root, []);
  for (const c of [...root.children]) if (c.isGroup && c.children.length === 0) root.remove(c);
}

/** Alleen de metadata die de runtime/rig nodig heeft (zonder three.js-objecten). */
export function buildVehicleMetadata(def) {
  const s = def.body, zones = doorZones(s, def.doors), {axF, axR} = axleZ(s);
  const track = s.W / 2 - s.r * .30 - .03;
  return {
    model: def.id, brand: def.brand, modelName: def.model, generation: def.generation, year: def.year,
    class: def.style, dimensions: {width: +s.W.toFixed(3), height: +s.H.toFixed(3), depth: +s.L.toFixed(3)},
    wheelbase: s.wb, track: +(track * 2).toFixed(3), wheelRadius: s.r,
    axles: {front: +axF.toFixed(3), rear: +axR.toFixed(3)},
    doors: {front: +zones.front.toFixed(3), split: +zones.split.toFixed(3), rear: +zones.rear.toFixed(3), count: def.doors},
    seats: def.seats, trunkL: def.trunkL, inventoryL: def.inventoryL, commercial: !!def.commercial,
    engine: def.engine, maxSpeed: def.maxSpeed, accel: def.accel, mass: def.mass, grip: def.grip, steerLock: def.steerLock, brake: def.brake,
    badge: def.badge, plate: def.plate || 'yellow',
  };
}
