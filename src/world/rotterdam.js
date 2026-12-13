// Rotterdamse landmarks: Erasmusbrug, Willemsbrug, Kop van Zuid (De Rotterdam, Hotel New York,
// KPN Toren, Maastoren, Montevideo), Euromast, Markthal, Kubuswoningen met Blaaktoren, Witte Huis,
// Rotterdam Centraal, De Kuip, molen De Distilleerketel en een RET-tram over de Erasmusbrug.
import * as THREE from 'three';

let C; // context met helpers uit main.js
const animated = [];

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({color, roughness: .6, envMapIntensity: .35, ...o});

function mesh(geo, m, x, y, z, parent, shadow = true) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = shadow; o.receiveShadow = true;
  (parent || C.scene).add(o);
  return o;
}
function boxM(w, h, d, m, x, y, z, parent, shadow) { return mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, parent, shadow); }
// cilinder tussen twee punten (kabels, staven)
function rod(a, b, r, m, parent, seg = 5) {
  const dir = new THREE.Vector3().subVectors(b, a), len = dir.length();
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), m);
  o.position.copy(a).addScaledVector(dir, .5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  (parent || C.scene).add(o);
  return o;
}

/* ---------- gevel-texturen ---------- */
function curtainWallTex(base, frame, lit, cols = 8, rows = 12, opts = {}) {
  return C.canvasTex(256, 384, (x, w, h) => {
    x.fillStyle = frame; x.fillRect(0, 0, w, h);
    const cw = w / cols, rh = h / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const v = Math.random();
      x.fillStyle = v < .15 ? lit : base;
      x.globalAlpha = .75 + Math.random() * .25;
      x.fillRect(c * cw + (opts.gap ?? 2), r * rh + (opts.gap ?? 2), cw - (opts.gap ?? 2) * 2, rh - (opts.band ?? 5));
    }
    x.globalAlpha = 1;
  });
}
function nightWindows(base, frame, cols, rows) {
  return C.canvasTex(256, 384, (x, w, h) => {
    x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
    const cw = w / cols, rh = h / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (Math.random() < .45) { x.fillStyle = Math.random() < .5 ? '#ffd9a0' : '#fff1d6'; x.fillRect(c * cw + 2, r * rh + 2, cw - 4, rh - 5); }
    }
  });
}
function towerMat(base, frame, lit, cols, rows, repX = 1, repY = 1, extra = {}) {
  const map = curtainWallTex(base, frame, lit, cols, rows);
  const em = nightWindows(base, frame, cols, rows);
  map.repeat.set(repX, repY); em.repeat.set(repX, repY);
  const m = new THREE.MeshStandardMaterial({map, emissiveMap: em, emissive: 0xffc27a, emissiveIntensity: .06, roughness: .25, metalness: .45, envMapIntensity: .9, ...extra});
  C.windowMats.push(m);
  return m;
}

const towerCache = [];
// Modern hoog gebouw met vliesgevel; UV-herhaling volgt de afmetingen
export function makeGlassTower(x, z, w, d, h, style = 0) {
  const styles = [
    ['#5d7486', '#2b3138', '#a8c4d8'], ['#4a5966', '#d9dcdc', '#8fb0c4'], ['#38424c', '#1b1f24', '#7e97a8'],
    ['#6c8798', '#e8e6e0', '#b9d3e2'], ['#3d4f5c', '#8a8f93', '#93aec0'],
  ];
  const si = style % styles.length;
  if (!towerCache[si]) { const [b, f, l] = styles[si]; towerCache[si] = towerMat(b, f, l, 8, 12); }
  const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv;
  // per vlak de UV schalen: één texturetegel = 12 m breed, 22 m hoog
  for (let face = 0; face < 6; face++) {
    const span = face < 2 ? d : w;
    for (let k = face * 4; k < face * 4 + 4; k++) uv.setXY(k, uv.getX(k) * Math.max(1, Math.round(span / 12)), uv.getY(k) * (face === 2 || face === 3 ? 1 : Math.max(1, Math.round(h / 22))));
  }
  const t = mesh(geo, towerCache[si], x, h / 2, z);
  boxM(w + .6, .8, d + .6, mat(0x2a2e33), x, h + .4, z);
  boxM(w * .4, 2.4, d * .4, mat(0x6b7075), x, h + 2, z);
  boxM(w + .4, 4, d + .4, mat(0x1d2126, {roughness: .3, metalness: .5}), x, 2, z);
  C.addCollider(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
  return t;
}

/* ---------- bruggen ---------- */
function buildErasmusbrug() {
  const g = new THREE.Group(); C.scene.add(g);
  const white = mat(0xf3f4f2, {roughness: .35, metalness: .25, envMapIntensity: .8});
  const cable = mat(0xdfe3e6, {roughness: .3, metalness: .6});
  const bx = -80, pz = 252;
  const deckY = C.groundHeight(bx, pz);
  // De Zwaan: twee schuine poten die boven het dek samenkomen en een geknikte mast
  const base = [[bx - 10.5, pz + 4], [bx + 10.5, pz + 4]];
  const knee = new THREE.Vector3(bx, deckY + 26, pz - 3);
  const top = new THREE.Vector3(bx, deckY + 72, pz + 9);
  for (const [x, z] of base) {
    const a = new THREE.Vector3(x, -1, z);
    rod(a, knee, 1.7, white, g, 8).castShadow = true;
  }
  rod(knee, top, 1.9, white, g, 8).castShadow = true;
  // dwarsligger onder het dek
  boxM(24, 1.6, 5, white, bx, deckY - .9, pz + 3, g);
  // kabels: voorwaarts (naar het noorden) en tuien naar achteren
  for (let i = 0; i < 8; i++) {
    const ta = new THREE.Vector3(bx, deckY + 70 - i * 4.2, pz + 8.2 - i * .9);
    const zf = pz - 16 - i * 7.5;
    for (const s of [-1, 1]) rod(ta, new THREE.Vector3(bx + s * 7.8, C.groundHeight(bx, zf) + .6, zf), .09, cable, g, 4);
  }
  for (let i = 0; i < 2; i++) {
    const ta = new THREE.Vector3(bx, deckY + 66 - i * 6, pz + 8);
    for (const s of [-1, 1]) rod(ta, new THREE.Vector3(bx + s * 5, -0.2, pz + 26 + i * 6), .14, cable, g, 4);
  }
  const sign = C.textPlane('ERASMUSBRUG', 11, 1.4, {bg: '#ffffff', fg: '#1f3c5a', w: 512, h: 72});
  sign.position.set(bx, deckY + 23, pz - 4.4); g.add(sign);
  // poot-colliders
  for (const [x, z] of base) C.addCollider(x - 1.2, z - 1.2, x + 1.2, z + 1.2);
}

function buildWillemsbrug() {
  const g = new THREE.Group(); C.scene.add(g);
  const red = mat(0xc8202a, {roughness: .4, metalness: .35});
  const bx = 160;
  for (const pz of [215, 247]) {
    const y0 = C.groundHeight(bx, pz);
    for (const s of [-1, 1]) {
      boxM(1.6, 34, 1.6, red, bx + s * 9.8, 17 - .5, pz, g);
      // kabelwaaier
      for (let i = 0; i < 4; i++) {
        const top = new THREE.Vector3(bx + s * 9.8, 32 - i * 3, pz);
        for (const dz of [-1, 1]) {
          const z2 = pz + dz * (9 + i * 6);
          rod(top, new THREE.Vector3(bx + s * 8.2, C.groundHeight(bx, z2) + .6, z2), .1, red, g, 4);
        }
      }
    }
    boxM(21, 1.4, 1.6, red, bx, 33, pz, g);
    boxM(21, 1, 1.6, red, bx, y0 - .9, pz, g);
    for (const s of [-1, 1]) C.addCollider(bx + s * 9.8 - .9, pz - .9, bx + s * 9.8 + .9, pz + .9);
  }
}

/* ---------- Kop van Zuid ---------- */
function buildDeRotterdam() {
  // drie torens van elk twee verschoven blokken
  const m1 = towerMat('#7d97a8', '#c9ccca', '#cfe2ee', 10, 16, 2, 3);
  const m2 = towerMat('#6f8a9c', '#b9bdbc', '#cfe2ee', 10, 16, 2, 3);
  const xs = [-60, -40, -20], hs = [[36, 34], [40, 44], [34, 40]];
  xs.forEach((x, i) => {
    const [h1, h2] = hs[i];
    const off = i % 2 ? 2.2 : -2.2;
    boxM(16, h1, 18, m1, x, h1 / 2, 300, null);
    boxM(16, h2, 18, m2, x + off, h1 + h2 / 2, 300 + (i === 1 ? -1.5 : 1.5), null);
    boxM(16.4, .8, 18.4, mat(0x2a2e33), x + off, h1 + h2 + .4, 300 + (i === 1 ? -1.5 : 1.5));
  });
  boxM(62, 8, 20, towerMat('#2f3a44', '#141a1f', '#ffd38a', 12, 3, 3, 1), -40, 4, 300);
  C.addCollider(-69, 290.5, -11, 309.5);
  const s = C.textPlane('DE ROTTERDAM', 14, 1.6, {bg: '#1b2229', fg: '#ffffff', w: 512, h: 64});
  s.position.set(-40, 6.5, 310.3); C.scene.add(s);
}
function buildHotelNewYork() {
  const g = new THREE.Group(); g.position.set(-200, 0, 300); C.scene.add(g);
  const brick = C.facadeMats[0];
  const copper = mat(0x5f9e86, {roughness: .55, metalness: .3});
  const stone = mat(0xd8cdb6, {roughness: .8});
  const body = boxM(36, 15, 18, brick, 0, 7.5, 0, g);
  boxM(36.6, .7, 18.6, stone, 0, 15.3, 0, g);
  boxM(36.6, 1.2, 18.6, stone, 0, 4.2, 0, g);
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0, 1, 1, 4, 1), mat(0x4a3b33, {roughness: .9}));
  roof.scale.set(26, 5, 13); roof.rotation.y = Math.PI / 4; roof.position.set(0, 18, 0); g.add(roof);
  // twee koperen torens met klok
  for (const sx of [-13, 13]) {
    boxM(6, 9, 6, brick, sx, 19.5, 7, g);
    boxM(6.4, .6, 6.4, stone, sx, 24.2, 7, g);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(.4, 4.2, 6, 8), copper);
    cap.position.set(sx, 27.5, 7); cap.castShadow = true; g.add(cap);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(.9, 1.1, 2.2, 8), copper);
    lantern.position.set(sx, 31, 7); g.add(lantern);
    const clock = new THREE.Mesh(new THREE.CircleGeometry(1.7, 24), new THREE.MeshBasicMaterial({color: 0xf2ecd8}));
    clock.position.set(sx, 20.5, 10.05); g.add(clock);
  }
  const s = C.textPlane('HOTEL NEW YORK', 16, 1.6, {bg: '#2a1a12', fg: '#e8c77c', w: 512, h: 64});
  s.position.set(0, 13.2, 9.06); g.add(s);
  C.addCollider(-218, 291, -182, 309);
  void body;
}
function buildKPN() {
  const x = -120, z = 300, h = 52;
  const g = new THREE.Group(); g.position.set(x, 0, z); C.scene.add(g);
  const core = towerMat('#3a4247', '#24292d', '#9fb7c2', 8, 14, 2, 3);
  boxM(22, h, 14, core, 0, h / 2, -1, g);
  // schuine groene lichtgevel (het beroemde schuine vlak met pixels), gestut door een paal
  const facTex = C.canvasTex(256, 512, (c, w, hh) => {
    c.fillStyle = '#20282c'; c.fillRect(0, 0, w, hh);
    for (let yy = 6; yy < hh; yy += 12) for (let xx = 6; xx < w; xx += 12) {
      c.fillStyle = Math.random() < .35 ? '#7cff9b' : '#30413a'; c.beginPath(); c.arc(xx, yy, 3.2, 0, 7); c.fill();
    }
  });
  const facade = new THREE.MeshStandardMaterial({map: facTex, emissiveMap: facTex, emissive: 0x66ff88, emissiveIntensity: .25, roughness: .4, metalness: .3});
  C.windowMats.push(facade);
  const slab = boxM(24, h + 4, 1.2, facade, 0, (h + 4) / 2, 7.2, g);
  slab.rotation.x = .12; slab.position.z = 7.2 + Math.sin(.12) * (h + 4) / 2;
  rod(new THREE.Vector3(0, 0, 22), new THREE.Vector3(0, h * .78, 7.4 + Math.sin(.12) * h * .78), .7, mat(0x9aa2a8, {metalness: .7, roughness: .3}), g, 10);
  C.addCollider(x - 11, z - 8, x + 11, z + 8);
  C.addCollider(x - .8, z + 21.2, x + .8, z + 22.8);
}
function buildMaastoren() {
  const x = 40, z = 300;
  const m = towerMat('#9aa9b2', '#e9eaea', '#d9e8f0', 6, 18, 2, 6);
  boxM(18, 72, 18, m, x, 36, z);
  boxM(14, 16, 14, m, x - 1.5, 80, z - 1.5);
  boxM(9, 8, 9, mat(0xe7e8e6), x - 1.5, 92, z - 1.5);
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(.2, .35, 10, 6), mat(0xcfd2d4, {metalness: .8}));
  ant.position.set(x - 1.5, 101, z - 1.5); C.scene.add(ant);
  C.addCollider(x - 9, z - 9, x + 9, z + 9);
}
function buildMontevideo() {
  const x = -120, z = 360;
  const m = towerMat('#505a63', '#c8c5bd', '#b6c9d4', 8, 16, 2, 4);
  boxM(20, 58, 18, m, x, 29, z);
  const red = mat(0xb5302a, {roughness: .5});
  boxM(14, 9, 12, red, x + 2, 62.5, z);
  boxM(20.4, 1, 18.4, mat(0xefefe9), x, 58.5, z);
  C.addCollider(x - 10, z - 9, x + 10, z + 9);
}
function buildKopVanZuid() {
  buildDeRotterdam(); buildHotelNewYork(); buildKPN(); buildMaastoren(); buildMontevideo();
  // kade-promenade langs de Maas met bomen en banken
  for (let x = -330; x < 330; x += 15) {
    if (Math.abs(x + 80) < 13 || Math.abs(x - 160) < 13) continue;
    C.plantTree(x, 266, .9);
  }
}

/* ---------- Centrum ---------- */
function buildEuromast() {
  const x = -280, z = 120;
  const g = new THREE.Group(); g.position.set(x, 0, z); C.scene.add(g);
  const conc = mat(0xdedad2, {roughness: .85});
  const glass = towerMat('#2e4554', '#e8e8e2', '#ffe6b0', 24, 2, 1, 1);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 4.4, 62, 16), conc);
  shaft.position.y = 31; shaft.castShadow = true; g.add(shaft);
  // kraaiennest
  const nest = new THREE.Mesh(new THREE.CylinderGeometry(11, 9.5, 5.5, 24), glass);
  nest.position.y = 50; nest.castShadow = true; g.add(nest);
  mesh(new THREE.CylinderGeometry(11.6, 11.6, .8, 24), conc, 0, 53.1, 0, g);
  mesh(new THREE.CylinderGeometry(9.6, 9.6, .8, 24), conc, 0, 47, 0, g);
  // Space Tower met draaiende Euroscoop
  mesh(new THREE.CylinderGeometry(1.6, 2.2, 34, 12), mat(0xcfd2d4, {metalness: .5, roughness: .4}), 0, 79, 0, g);
  const scoop = new THREE.Group(); scoop.position.y = 70; g.add(scoop);
  mesh(new THREE.CylinderGeometry(4.2, 4.2, 3.2, 16), glass, 0, 0, 0, scoop);
  mesh(new THREE.CylinderGeometry(4.5, 4.5, .4, 16), conc, 0, 1.8, 0, scoop);
  animated.push({obj: scoop, type: 'scoop', t: 0});
  mesh(new THREE.CylinderGeometry(.15, .3, 12, 6), mat(0xd23b3b), 0, 102, 0, g);
  const s = C.textPlane('EUROMAST', 10, 1.4, {bg: '#ffffff', fg: '#c0272d', w: 512, h: 72});
  s.position.set(0, 6, 4.5); g.add(s);
  C.addCollider(x - 4.5, z - 4.5, x + 4.5, z + 4.5);
  // Het Park
  const park = new THREE.Mesh(new THREE.BoxGeometry(61, .16, 61), C.grassMat);
  park.position.set(x, .06, z); park.receiveShadow = true; C.scene.add(park);
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2, r = 12 + Math.random() * 16;
    C.plantTree(x + Math.cos(a) * r, z + Math.sin(a) * r, .9 + Math.random() * .4);
  }
}

function markthalMuralTex() {
  // Hoorn des Overvloeds: groenten, fruit, bloemen en insecten tegen een blauwe lucht
  return C.canvasTex(1024, 512, (x, w, h) => {
    const sky = x.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#5b9bd8'); sky.addColorStop(1, '#c6e2f5');
    x.fillStyle = sky; x.fillRect(0, 0, w, h);
    const cols = ['#e8352c', '#f5a623', '#ffd23f', '#7ac143', '#3c8d2f', '#c2185b', '#8e44ad', '#ff7043', '#ffeb3b', '#4caf50'];
    for (let i = 0; i < 420; i++) {
      const cx = Math.random() * w, cy = Math.random() * h, r = 8 + Math.random() * 38;
      x.fillStyle = cols[i % cols.length];
      x.beginPath();
      if (i % 4 === 0) x.ellipse(cx, cy, r * 1.6, r * .7, Math.random() * 3, 0, 7);
      else x.arc(cx, cy, r, 0, 7);
      x.fill();
      x.fillStyle = 'rgba(255,255,255,.35)'; x.beginPath(); x.arc(cx - r * .3, cy - r * .3, r * .3, 0, 7); x.fill();
      if (i % 7 === 0) { x.fillStyle = '#2e7d32'; x.beginPath(); x.ellipse(cx + r, cy - r * .4, r * .7, r * .25, .6, 0, 7); x.fill(); }
    }
  });
}
function archShape(halfW, height, steps = 24) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI * i / steps;
    pts.push(new THREE.Vector2(Math.cos(a) * halfW, Math.pow(Math.sin(a), .55) * height));
  }
  return pts;
}
function buildMarkthal() {
  const cx = 120, cz = 120, L = 56, oW = 23, oH = 34, iW = 17.5, iH = 27;
  const g = new THREE.Group(); g.position.set(cx, 0, cz); C.scene.add(g);
  const shape = new THREE.Shape();
  const outer = archShape(oW, oH), inner = archShape(iW, iH).reverse();
  shape.moveTo(outer[0].x, outer[0].y);
  for (const p of outer) shape.lineTo(p.x, p.y);
  shape.lineTo(inner[0].x, inner[0].y);
  for (const p of inner) shape.lineTo(p.x, p.y);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {depth: L, bevelEnabled: false, curveSegments: 4});
  geo.translate(0, 0, -L / 2);
  const shell = towerMat('#56636c', '#b3aea4', '#ffe3a6', 14, 9, 3, 2, {metalness: .2, roughness: .6});
  const muralTex = markthalMuralTex();
  const mural = new THREE.MeshStandardMaterial({map: muralTex, emissiveMap: muralTex, emissive: 0xffffff, emissiveIntensity: .18, roughness: .7, side: THREE.BackSide});
  const hall = new THREE.Mesh(geo, shell); hall.castShadow = hall.receiveShadow = true; g.add(hall);
  // binnenkant met muurschildering
  const ig = new THREE.CylinderGeometry(1, 1, L - .2, 32, 1, true, -Math.PI / 2, Math.PI);
  ig.rotateX(-Math.PI / 2); // as langs z, boog naar boven
  const innerMesh = new THREE.Mesh(ig, mural);
  // vervorm de halve cilinder naar de boogvorm (hoogte iH, zelfde exponent)
  const pos = ig.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const xx = pos.getX(i), yy = pos.getY(i);
    const a = Math.atan2(yy, xx);
    pos.setXY(i, Math.cos(a), Math.pow(Math.max(0, Math.sin(a)), .55) * (iH - .15));
  }
  pos.needsUpdate = true; ig.computeVertexNormals();
  innerMesh.scale.set(iW - .15, 1, 1);
  g.add(innerMesh);
  // glazen kopgevels met kabelnet
  const glassM = new THREE.MeshStandardMaterial({color: 0xbcd6e4, roughness: .05, metalness: .6, transparent: true, opacity: .32, side: THREE.DoubleSide, depthWrite: false});
  const gShape = new THREE.Shape(archShape(iW, iH));
  for (const s of [-1, 1]) {
    const gl = new THREE.Mesh(new THREE.ShapeGeometry(gShape, 4), glassM);
    gl.position.z = s * L / 2; g.add(gl);
    for (let k = -3; k <= 3; k++) boxM(.12, iH * Math.pow(Math.max(0, 1 - (k * 5 / iW) ** 2), .275), .12, mat(0x9aa0a6), k * 5, iH * Math.pow(Math.max(0, 1 - (k * 5 / iW) ** 2), .275) / 2, s * L / 2, g, false);
  }
  // marktkramen binnen
  const awn = [0xc0392b, 0x2e86c1, 0x27ae60, 0xf39c12, 0x8e44ad, 0xd35400];
  for (let i = 0; i < 6; i++) for (const sx of [-6, 6]) {
    const z = -20 + i * 8;
    boxM(5, 1, 3, mat(0x6d4c33), sx, .5, z, g);
    boxM(5.4, .15, 3.6, mat(awn[(i + (sx > 0 ? 3 : 0)) % awn.length]), sx, 2.6, z, g);
    for (const px of [-2.4, 2.4]) boxM(.12, 2.6, .12, mat(0x333333), sx + px, 1.3, z + 1.6, g, false);
    C.addCollider(cx + sx - 2.5, cz + z - 1.5, cx + sx + 2.5, cz + z + 1.5);
  }
  for (const s of [-1, 1]) C.addCollider(cx + s * iW, cz - L / 2, cx + s * oW, cz + L / 2);
  const sign = C.textPlane('MARKTHAL', 12, 1.8, {bg: '#ffffff', fg: '#1b1b1b', w: 512, h: 76});
  sign.position.set(0, iH + 2.5, L / 2 + .1); g.add(sign);
  // plein met Amsterdammertjes
  const plaza = new THREE.Mesh(new THREE.BoxGeometry(61, .15, 61), C.pavementMat);
  plaza.position.set(cx, .055, cz); plaza.receiveShadow = true; C.scene.add(plaza);
  const paal = new THREE.InstancedMesh(new THREE.CylinderGeometry(.08, .1, .9, 8), mat(0x5a1a1d, {roughness: .5}), 40);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 40; i++) {
    const side = i < 20 ? -1 : 1, t = (i % 20) / 19;
    m4.setPosition(cx - 29 + t * 58, .5, cz + side * 30);
    paal.setMatrixAt(i, m4);
  }
  paal.castShadow = true; C.scene.add(paal);
}

function buildKubuswoningen() {
  const cx = 200, cz = 120;
  const g = new THREE.Group(); g.position.set(cx, 0, cz); C.scene.add(g);
  const cubeTex = C.canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#f2c230'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#d9a91c'; x.lineWidth = 4;
    for (let i = 0; i < w; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); }
    x.fillStyle = '#26333d';
    x.fillRect(40, 40, 70, 60); x.fillRect(146, 40, 70, 60); x.fillRect(90, 150, 76, 66);
    x.strokeStyle = '#f8f4e8'; x.lineWidth = 6;
    x.strokeRect(40, 40, 70, 60); x.strokeRect(146, 40, 70, 60); x.strokeRect(90, 150, 76, 66);
  });
  const yellow = new THREE.MeshStandardMaterial({map: cubeTex, roughness: .6});
  const pillarM = mat(0xb9b4ab, {roughness: .9});
  const cubeGeo = new THREE.BoxGeometry(7, 7, 7);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 4, 0, Math.atan(Math.SQRT1_2)));
  for (let row = 0; row < 2; row++) for (let i = 0; i < 6; i++) {
    const x = -22 + i * 8.6 + (row ? 4.3 : 0), z = -8 + row * 9;
    const c = new THREE.Mesh(cubeGeo, yellow);
    c.quaternion.copy(q); c.position.set(x, 12.2, z); c.castShadow = true; g.add(c);
    const p = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 7, 6), pillarM);
    p.position.set(x, 3.5, z); p.castShadow = true; g.add(p);
    C.addCollider(cx + x - 1.5, cz + z - 1.5, cx + x + 1.5, cz + z + 1.5);
  }
  // Blaaktoren ('het Potlood')
  const pot = new THREE.Group(); pot.position.set(18, 0, 20); g.add(pot);
  mesh(new THREE.CylinderGeometry(6, 6, 34, 6), towerMat('#4e5a63', '#c9c3b6', '#ffe2a8', 10, 12, 2, 2), 0, 17, 0, pot);
  mesh(new THREE.ConeGeometry(6.2, 18, 6), mat(0x3e4f5a, {roughness: .5, metalness: .4}), 0, 43, 0, pot);
  C.addCollider(cx + 12, cz + 14, cx + 24, cz + 26);
  const pl = new THREE.Mesh(new THREE.BoxGeometry(61, .15, 61), C.pavementMat);
  pl.position.set(cx, .055, cz); pl.receiveShadow = true; C.scene.add(pl);
}

function buildWitteHuis() {
  const x = 280, z = 120;
  const g = new THREE.Group(); g.position.set(x, 0, z); C.scene.add(g);
  const tex = C.canvasTex(256, 512, (c, w, h) => {
    c.fillStyle = '#f1efe8'; c.fillRect(0, 0, w, h);
    for (let r = 0; r < 10; r++) for (let k = 0; k < 6; k++) {
      c.fillStyle = '#2d3a42'; c.fillRect(14 + k * 40, 18 + r * 49, 22, 32);
      c.fillStyle = '#d7d2c4'; c.fillRect(10 + k * 40, 50 + r * 49, 30, 4);
    }
  });
  const wm = new THREE.MeshStandardMaterial({map: tex, roughness: .75});
  boxM(22, 40, 22, wm, 0, 20, 0, g);
  boxM(23, 1.2, 23, mat(0xe2ddd0), 0, 40.6, 0, g);
  for (const [sx, sz] of [[-10, -10], [10, -10], [-10, 10], [10, 10]]) {
    mesh(new THREE.CylinderGeometry(1.8, 1.8, 5, 8), mat(0xf1efe8), sx, 43.5, sz, g);
    mesh(new THREE.ConeGeometry(2.3, 4, 8), mat(0x2e3a40), sx, 48, sz, g);
  }
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0, 1, 1, 4), mat(0x33424a, {roughness: .5}));
  roof.scale.set(13, 7, 13); roof.rotation.y = Math.PI / 4; roof.position.y = 44.7; g.add(roof);
  const s = C.textPlane('HET WITTE HUIS', 12, 1.4, {bg: '#f1efe8', fg: '#2d3a42', w: 512, h: 64});
  s.position.set(0, 4.5, 11.06); g.add(s);
  C.addCollider(x - 11, z - 11, x + 11, z + 11);
}

function buildCentraal() {
  // het puntige roestvrijstalen dak van Rotterdam Centraal, aan de zuidkant van het station
  const g = new THREE.Group(); g.position.set(0, 0, -278); C.scene.add(g);
  const steel = mat(0xc7ccd0, {roughness: .25, metalness: .85, envMapIntensity: 1, side: THREE.DoubleSide});
  const wood = mat(0x9b6a3c, {roughness: .7, side: THREE.DoubleSide});
  const A = [-34, 12, 2], B = [34, 12, 2], T = [0, 27, 32], U = [0, 21, 32], Ab = [-34, 11, 2], Bb = [34, 11, 2];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([...A, ...T, ...B], 3));
  geo.computeVertexNormals();
  const top = new THREE.Mesh(geo, steel); top.castShadow = true; g.add(top);
  const geo2 = new THREE.BufferGeometry();
  geo2.setAttribute('position', new THREE.Float32BufferAttribute([...Ab, ...Bb, ...U, ...A, ...Ab, ...U, ...A, ...U, ...T, ...B, ...U, ...Bb, ...B, ...T, ...U], 3));
  geo2.computeVertexNormals();
  g.add(new THREE.Mesh(geo2, wood));
  // glazen entree
  const glass = new THREE.MeshStandardMaterial({color: 0xa8d0e6, roughness: .05, metalness: .6, transparent: true, opacity: .45});
  boxM(30, 10, .4, glass, 0, 5, 10, g, false);
  for (const s of [-1, 1]) rod(new THREE.Vector3(s * 4, 0, 26), new THREE.Vector3(s * 1.5, 21.2, 30), .35, steel, g, 8);
}

function buildDeKuip() {
  const cx = 280, cz = 440, rx = 30, rz = 25;
  const g = new THREE.Group(); g.position.set(cx, 0, cz); C.scene.add(g);
  const conc = mat(0xb5b2aa, {roughness: .9, side: THREE.DoubleSide});
  const steel = mat(0xd9dcdc, {roughness: .4, metalness: .6});
  const outer = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 16, 40, 1, true), conc);
  outer.scale.set(rx, 1, rz); outer.position.y = 8; outer.castShadow = true; g.add(outer);
  const stands = new THREE.Mesh(new THREE.CylinderGeometry(1, .62, 14, 40, 1, true), mat(0xa8302c, {roughness: .8, side: THREE.DoubleSide}));
  stands.scale.set(rx - .5, 1, rz - .5); stands.position.y = 8; g.add(stands);
  const roof = new THREE.Mesh(new THREE.RingGeometry(.78, 1.02, 40, 1), mat(0x2a2d31, {side: THREE.DoubleSide}));
  roof.rotation.x = -Math.PI / 2; roof.scale.set(rx, rz, 1); roof.position.y = 16.2; g.add(roof);
  const pitchTex = C.canvasTex(256, 192, (c, w, h) => {
    for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? '#3f8d3a' : '#469a40'; c.fillRect(i * w / 12, 0, w / 12, h); }
    c.strokeStyle = '#f4f4f4'; c.lineWidth = 3; c.strokeRect(8, 8, w - 16, h - 16);
    c.beginPath(); c.moveTo(w / 2, 8); c.lineTo(w / 2, h - 8); c.stroke();
    c.beginPath(); c.arc(w / 2, h / 2, 22, 0, 7); c.stroke();
    c.strokeRect(8, h / 2 - 40, 34, 80); c.strokeRect(w - 42, h / 2 - 40, 34, 80);
  });
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(rx * 1.15, rz * 1.15), new THREE.MeshStandardMaterial({map: pitchTex, roughness: 1}));
  pitch.rotation.x = -Math.PI / 2; pitch.position.y = 1.2; g.add(pitch);
  // stalen trappenhuizen rondom (zo herkenbaar aan De Kuip)
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const tower = boxM(3, 15, 3, steel, Math.cos(a) * (rx + 1.6), 7.5, Math.sin(a) * (rz + 1.6), g);
    tower.rotation.y = -a;
    for (let k = 0; k < 5; k++) {
      const st = boxM(.3, .3, 6, steel, Math.cos(a) * (rx + 3.4), 2 + k * 3, Math.sin(a) * (rz + 3.4), g, false);
      st.rotation.y = -a + Math.PI / 2; st.rotation.x = k % 2 ? .45 : -.45;
    }
  }
  // lichtmasten
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    rod(new THREE.Vector3(sx * rx * .82, 14, sz * rz * .82), new THREE.Vector3(sx * rx * .72, 24, sz * rz * .72), .3, steel, g, 6);
    boxM(4, 2, .6, mat(0xfff6d0, {emissive: 0xfff2c0, emissiveIntensity: .5}), sx * rx * .72, 24.5, sz * rz * .72, g, false);
  }
  const s = C.textPlane('STADION FEIJENOORD', 18, 2.2, {bg: '#c8102e', fg: '#ffffff', sub: 'DE KUIP', w: 1024, h: 140});
  s.position.set(0, 12, rz + .6); g.add(s);
  C.addCollider(cx - rx - 3, cz - rz - 3, cx + rx + 3, cz + rz + 3);
  // parkeerplaats ernaast
  const park = new THREE.Mesh(new THREE.BoxGeometry(61, .14, 61), C.asphaltMat);
  park.position.set(200, .05, 440); park.receiveShadow = true; C.scene.add(park);
}

function buildMolen() {
  // molen De Distilleerketel (Delfshaven)
  const x = -280, z = 40;
  const g = new THREE.Group(); g.position.set(x, 0, z); C.scene.add(g);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 5.6, 16, 8), mat(0x3d3a33, {roughness: .9}));
  body.position.y = 9; body.castShadow = true; g.add(body);
  mesh(new THREE.CylinderGeometry(6.2, 6.4, 3, 8), C.facadeMats[1], 0, 1.5, 0, g);
  boxM(13, .4, 13, mat(0x5b4a3a), 0, 6, 0, g); // stelling
  const cap = new THREE.Mesh(new THREE.SphereGeometry(3.8, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x2f2b26));
  cap.position.y = 17; cap.scale.set(1, .8, 1.2); g.add(cap);
  const sails = new THREE.Group(); sails.position.set(0, 18, 4.6); g.add(sails);
  const wood = mat(0x8a6a48), cloth = mat(0xe9e2cf, {side: THREE.DoubleSide});
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group(); arm.rotation.z = i * Math.PI / 2; sails.add(arm);
    boxM(.4, 13, .4, wood, 0, 6.5, 0, arm);
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 10), cloth);
    sail.position.set(1.4, 7.5, 0); arm.add(sail);
  }
  animated.push({obj: sails, type: 'sails'});
  C.addCollider(x - 6, z - 6, x + 6, z + 6);
  const park = new THREE.Mesh(new THREE.BoxGeometry(61, .16, 61), C.grassMat);
  park.position.set(x, .06, z); park.receiveShadow = true; C.scene.add(park);
  for (let i = 0; i < 6; i++) C.plantTree(x - 24 + i * 9, z + 24, 1);
}

/* ---------- RET-tram over de Erasmusbrug ---------- */
let tram = null;
function buildTram() {
  const route = {x: -80, z1: -238, z2: 478};
  const railM = mat(0x55585a, {metalness: .8, roughness: .35});
  // sporen in het midden van de weg
  for (const s of [-.72, .72]) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(.12, .06, route.z2 - route.z1), railM);
    seg.position.set(route.x + s, .08, (route.z1 + route.z2) / 2); C.scene.add(seg);
  }
  const g = new THREE.Group(); C.scene.add(g);
  const body = mat(0xe9ecee, {roughness: .4, metalness: .2});
  const red = mat(0xd4202a, {roughness: .45});
  const win = mat(0x1a2a36, {roughness: .1, metalness: .6});
  for (let i = 0; i < 3; i++) {
    const c = new THREE.Group(); c.position.z = (i - 1) * 10.2; g.add(c);
    boxM(2.6, 2.9, 9.8, body, 0, 1.95, 0, c);
    boxM(2.64, 1.1, 9.4, win, 0, 2.5, 0, c, false);
    boxM(2.64, .45, 9.8, red, 0, .85, 0, c, false);
    boxM(2.4, .25, 9, mat(0x2b2f33), 0, 3.5, 0, c);
  }
  for (const s of [-1, 1]) {
    const nose = boxM(2.5, 2.6, 1.4, body, 0, 1.9, s * 15.8, g);
    nose.scale.set(1, 1, 1);
    boxM(2.3, 1.2, .1, win, 0, 2.5, s * 16.52, g, false);
    const sign = C.textPlane('25  CARNISSE', 1.9, .32, {bg: '#111', fg: '#ffb000', w: 256, h: 44});
    sign.position.set(0, 3.25, s * 16.55); if (s < 0) sign.rotation.y = Math.PI; g.add(sign);
  }
  // pantograaf
  rod(new THREE.Vector3(0, 3.6, -1), new THREE.Vector3(0, 5.2, 1), .05, railM, g, 4);
  boxM(1.6, .08, .1, railM, 0, 5.2, 1, g, false);
  tram = {group: g, route, z: route.z1 + 40, dir: 1, speed: 0, wait: 0, stops: [-160, -40, 120, 300, 400]};
  // tramhaltes met abri
  for (const zs of tram.stops) {
    for (const s of [-1, 1]) {
      const abri = new THREE.Group(); abri.position.set(route.x + s * 2.6, 0, zs); C.scene.add(abri);
      boxM(.1, 2.4, 3.4, new THREE.MeshStandardMaterial({color: 0xbfd8e4, transparent: true, opacity: .4, roughness: .1}), s * .5, 1.2, 0, abri, false);
      boxM(1.2, .1, 3.6, mat(0xd4202a), 0, 2.45, 0, abri, false);
    }
  }
}
function updateTram(dt, ctx) {
  if (!tram) return;
  const t = tram;
  if (t.wait > 0) { t.wait -= dt; t.speed = 0; }
  else {
    // remmen bij haltes en aan het eind van de lijn
    const ahead = t.stops.filter(s => (s - t.z) * t.dir > 0).map(s => Math.abs(s - t.z));
    const end = t.dir > 0 ? t.route.z2 - t.z : t.z - t.route.z1;
    const nextStop = Math.min(end, ...(ahead.length ? ahead : [1e9]));
    const target = nextStop < 30 ? Math.max(1.5, nextStop * .45) : 12;
    t.speed += THREE.MathUtils.clamp(target - t.speed, -4 * dt, 2.2 * dt);
    t.z += t.dir * t.speed * dt;
    if (nextStop < .8) {
      t.wait = end < .8 ? 6 : 4;
      if (end < .8) t.dir *= -1;
    }
  }
  const zf = t.z + t.dir * 14, zb = t.z - t.dir * 14;
  const yf = ctx.groundHeight(t.route.x, zf), yb = ctx.groundHeight(t.route.x, zb);
  t.group.position.set(t.route.x, (yf + yb) / 2, t.z);
  t.group.rotation.set(Math.atan2(yf - yb, 28) * t.dir, t.dir > 0 ? 0 : Math.PI, 0);
  t.group.rotation.order = 'YXZ';
  // aanrijding: duw de speler opzij en doe pijn
  const pp = ctx.playerPos();
  if (pp && Math.abs(pp.x - t.route.x) < 2.1 && Math.abs(pp.z - t.z) < 17 && Math.abs(pp.y - t.group.position.y) < 3) {
    const side = pp.x >= t.route.x ? 1 : -1;
    pp.x = t.route.x + side * 2.2;
    if (t.speed > 3) ctx.onHit(t.speed);
  }
}

export function initRotterdam(ctx) { C = ctx; }
export function buildRotterdam(ctx) {
  C = ctx;
  buildErasmusbrug();
  buildWillemsbrug();
  buildKopVanZuid();
  buildEuromast();
  buildMarkthal();
  buildKubuswoningen();
  buildWitteHuis();
  buildCentraal();
  buildDeKuip();
  buildMolen();
  buildTram();
}
export function updateRotterdam(dt, ctx) {
  for (const a of animated) {
    if (a.type === 'sails') a.obj.rotation.z -= dt * .55;
    else if (a.type === 'scoop') { a.t += dt * .08; a.obj.position.y = 66 + (Math.sin(a.t) * .5 + .5) * 24; a.obj.rotation.y += dt * .2; }
  }
  updateTram(dt, ctx);
}

// Gereserveerde blokken (geen generieke bebouwing)
export const ROTTERDAM_RESERVED = [
  {x1: -240, x2: 80, z1: 282, z2: 318, name: 'kop van zuid'},
  {x1: -150, x2: -90, z1: 330, z2: 390, name: 'montevideo'},
  {x1: -312, x2: -248, z1: 88, z2: 152, name: 'euromast'},
  {x1: -312, x2: -248, z1: 8, z2: 72, name: 'molen'},
  {x1: 88, x2: 152, z1: 88, z2: 152, name: 'markthal'},
  {x1: 168, x2: 232, z1: 88, z2: 152, name: 'kubuswoningen'},
  {x1: 248, x2: 312, z1: 88, z2: 152, name: 'witte huis'},
  {x1: 168, x2: 312, z1: 408, z2: 472, name: 'de kuip'},
];
