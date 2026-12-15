/* Betreedbare 3D-interieurs (7 varianten) op afgelegen pods, plus deuren in de
   bestaande buitenwereld. Gebruikt gedeelde geometrie/materialen uit props.js,
   InstancedMesh voor dozen en laadt alleen het actieve interieur in de scène. */
import * as THREE from 'three';
import {BUSINESS_LOCATIONS, getBusinessDef} from '../data/locations.js';
import {getProduct} from '../data/products.js';
import {layoutForVariant, pointsForBusiness} from './interaction-points.js';
import {
  addBox, mat, boxGeo, makeProductProp, makeCashBundle, makeCardboardBox, makeCrate,
  makeShelf, makeMachine, makeWorkbench, makeShelfUnit, makeComputerDesk, makePlant, makeSofa, canvasTex,
} from './props.js';

const BIZ_INDEX = new Map(BUSINESS_LOCATIONS.map((b, i) => [b.id, i]));
export function podOriginFor(id) {
  const idx = BIZ_INDEX.get(id) ?? 0;
  return {x: 790 + (idx % 3) * 28, z: 700 + Math.floor(idx / 3) * 22};
}

function circleRectPush(pos, r, c) {
  const cx = Math.max(c.x1, Math.min(pos.x, c.x2));
  const cz = Math.max(c.z1, Math.min(pos.z, c.z2));
  const dx = pos.x - cx, dz = pos.z - cz, d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return false;
  if (d2 > 1e-6) {
    const d = Math.sqrt(d2), push = (r - d) / d;
    pos.x += dx * push; pos.z += dz * push;
  } else {
    const left = pos.x - c.x1, right = c.x2 - pos.x, top = pos.z - c.z1, bot = c.z2 - pos.z;
    const m = Math.min(left, right, top, bot);
    if (m === left) pos.x = c.x1 - r; else if (m === right) pos.x = c.x2 + r;
    else if (m === top) pos.z = c.z1 - r; else pos.z = c.z2 + r;
  }
  return true;
}

function addInstancedBoxes(parent, positions, color = 0xa97c4c) {
  if (!positions.length) return null;
  const geo = boxGeo(1, 1, 1);
  const material = mat(color, {roughness: .92});
  const mesh = new THREE.InstancedMesh(geo, material, positions.length);
  const dummy = new THREE.Object3D();
  positions.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.ry || 0, 0);
    dummy.scale.set(p.w || .5, p.h || .42, p.d || .46);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = true; mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeOutsideSign(def) {
  return canvasTex('crime-sign-' + def.id, 512, 128, (c, w, h) => {
    c.fillStyle = '#11181b'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#d9a441'; c.lineWidth = 6; c.strokeRect(5, 5, w - 10, h - 10);
    c.fillStyle = '#d9a441'; c.font = '700 24px Arial'; c.fillText('BEDRIJFSRUIMTE', 24, 42);
    c.fillStyle = '#f4efe3'; c.font = '700 34px Arial';
    c.fillText(def.name.length > 25 ? def.name.slice(0, 24) + '…' : def.name, 24, 88);
    c.fillStyle = '#8fa2b5'; c.font = '16px Arial'; c.fillText(def.type.toUpperCase(), 360, 42);
  });
}

export function createInteriorWorld({scene, hooks = {}} = {}) {
  let active = null;
  const doors = new Map();
  const doorMarkers = new Map();

  function makeRoom(origin, def, biz, variant, state) {
    const layout = layoutForVariant(variant);
    const group = new THREE.Group();
    group.name = 'crime-interior:' + def.id;
    group.position.set(origin.x, 0, origin.z);
    group.visible = true;
    scene.add(group);
    const {hw, hd, height} = layout;
    const colliders = [];
    const solid = (lx, lz, lw, ld, lh, color, y, opts = {}) => {
      const m = addBox(group, lw, lh ?? .2, ld, color, lx, y ?? (lh ?? .2) / 2, lz, opts);
      if (opts.collider !== false) colliders.push({x1: origin.x + lx - lw / 2, x2: origin.x + lx + lw / 2, z1: origin.z + lz - ld / 2, z2: origin.z + lz + ld / 2});
      return m;
    };
    // vloer en plafond
    addBox(group, hw * 2, .18, hd * 2, 0, 0, -.09, 0, {material: mat(new THREE.Color(layout.floor).getHex(), {roughness: .86})});
    // tegel-/plankdetails
    if (variant === 'appartement' || variant === 'complex') {
      for (let i = -Math.floor(hd) + 1; i < hd; i += 1.0) addBox(group, hw * 2 - .4, .01, .035, 0, 0, .012, i, {material: mat(0x6f5436, {roughness: .85}), cast: false});
    } else if (variant !== 'loods' && variant !== 'magazijn') {
      for (let i = -Math.floor(hw) + 1; i < hw; i += 1.6) addBox(group, .035, .01, hd * 2 - .3, 0, i, .012, 0, {material: mat(0x4f5458, {roughness: .9}), cast: false});
    }
    addBox(group, hw * 2, .14, hd * 2, 0, 0, height + .07, 0, {material: mat(0x4a4e53, {roughness: .9})});
    // wanden
    const wallMat = {material: mat(new THREE.Color(layout.wall).getHex(), {roughness: .9})};
    addBox(group, hw * 2, height, .24, 0, 0, height / 2, hd, wallMat);
    colliders.push({x1: origin.x - hw, x2: origin.x + hw, z1: origin.z + hd - .16, z2: origin.z + hd + .16});
    addBox(group, .24, height, hd * 2, 0, -hw, height / 2, 0, wallMat);
    colliders.push({x1: origin.x - hw - .16, x2: origin.x - hw + .16, z1: origin.z - hd, z2: origin.z + hd});
    addBox(group, .24, height, hd * 2, 0, hw, height / 2, 0, wallMat);
    colliders.push({x1: origin.x + hw - .16, x2: origin.x + hw + .16, z1: origin.z - hd, z2: origin.z + hd});
    // voorgevel met deuropening
    const d0 = layout.door.u - layout.door.w / 2, d1 = layout.door.u + layout.door.w / 2;
    const leftW = d0 + hw, rightW = hw - d1;
    if (leftW > .05) {
      addBox(group, leftW, height, .24, 0, -hw + leftW / 2, height / 2, -hd, wallMat);
      colliders.push({x1: origin.x - hw, x2: origin.x + d0, z1: origin.z - hd - .16, z2: origin.z - hd + .16});
    }
    if (rightW > .05) {
      addBox(group, rightW, height, .24, 0, d1 + rightW / 2, height / 2, -hd, wallMat);
      colliders.push({x1: origin.x + d1, x2: origin.x + hw, z1: origin.z - hd - .16, z2: origin.z - hd + .16});
    }
    // bovenlicht boven de deur
    addBox(group, layout.door.w, height - 2.25, .24, 0, layout.door.u, 2.25 + (height - 2.25) / 2, -hd, wallMat);
    // ontsnappingsbarrière in de deur (alleen via E verlaten)
    colliders.push({x1: origin.x + d0, x2: origin.x + d1, z1: origin.z - hd - .35, z2: origin.z - hd - .05});
    // deur (draaischarnier)
    const doorPivot = new THREE.Group();
    doorPivot.position.set(layout.door.u - layout.door.w / 2, 0, -hd + .02);
    const doorMesh = addBox(doorPivot, layout.door.w, 2.16, .08, 0, layout.door.w / 2, 1.08, 0, {roughness: .7, material: mat(variant === 'garagebox' || variant === 'loods' || variant === 'magazijn' ? 0x5c6872 : 0x6b4c34, {metalness: .15, roughness: .72})});
    addBox(doorPivot, .08, .16, .12, 0, layout.door.w - .18, 1.05, .07, {material: mat(0xc9b26b, {metalness: .6, roughness: .35})});
    group.add(doorPivot);
    // accentstreep / plint
    addBox(group, hw * 2 - .5, .12, .04, 0, 0, .16, hd - .14, {material: mat(new THREE.Color(layout.accent).getHex(), {roughness: .6})});
    addBox(group, hw * 2 - .5, .1, .04, 0, 0, .14, -hd + .14, {material: mat(new THREE.Color(layout.accent).getHex(), {roughness: .6})});

    // verlichting
    const lights = [];
    const fixtures = [];
    const lightSpots = height > 4 ? [[-hw * .4, hd * .35], [hw * .4, hd * .35], [0, -hd * .35]] : [[-hw * .35, 0], [hw * .35, 0]];
    for (const [lx, lz] of lightSpots) {
      addBox(group, 1.0, .06, .24, 0, lx, height - .08, lz, {material: mat(0xf2e7c8, {emissive: 0xffe2ad, emissiveIntensity: 1.6, roughness: .5})});
      fixtures.push(group.children[group.children.length - 1]);
      const pl = new THREE.PointLight(0xffe2b8, 18, Math.max(10, hw + hd + 4), 2);
      pl.position.set(lx, height - .45, lz);
      pl.userData.baseIntensity = 18;
      group.add(pl);
      lights.push(pl);
    }
    let lightOn = true;
    const setLight = on => {
      lightOn = on;
      for (const l of lights) l.intensity = on ? l.userData.baseIntensity : 0;
      for (const f of fixtures) f.material && (f.material.emissiveIntensity = on ? 1.6 : .08);
    };

    // props per layout
    const props = layout.props || [];
    const points = pointsForBusiness(variant, def, biz);
    let shelfCount = 0, crateCount = 0, boxCount = 0, machineCount = 0, screenCount = 0;
    const pointOf = kind => points.find(p => p.kind === kind);

    // werkbank(en)
    const wbPoint = pointOf('workbench') || pointOf('production');
    if (wbPoint) {
      const wb = makeWorkbench(variant === 'loods' || variant === 'magazijn' ? 2.6 : 1.9);
      wb.position.set(wbPoint.u, 0, wbPoint.v);
      wb.rotation.y = wbPoint.v > 0 ? Math.PI : 0;
      group.add(wb);
      colliders.push({x1: origin.x + wbPoint.u - 1.1, x2: origin.x + wbPoint.u + 1.1, z1: origin.z + wbPoint.v - .5, z2: origin.z + wbPoint.v + .5});
      const cash = makeCashBundle(); cash.position.set(wbPoint.u + .4, .94, wbPoint.v + .02); group.add(cash);
    }
    // machines (aantal op basis van business-capaciteit/upgrades, minstens aantal punten)
    const effMachines = Math.max(1, (biz?.machines?.length || Math.min(3, def.productionCapacity || 1)));
    const machinePoints = points.filter(p => p.kind === 'production');
    const desiredMachines = Math.min(6, Math.max(machinePoints.length || props.filter(p => p === 'machine').length || 1, Math.min(4, effMachines)));
    for (let i = 0; i < desiredMachines; i++) {
      const mp = machinePoints[i] || {u: -hw + 1.4 + i * 1.55, v: hd - 1.2};
      const mstate = biz?.machines?.[i]?.status || (effMachines > i ? 'beschikbaar' : 'uitgeschakeld');
      const batchProduct = biz?.machines?.[i]?.batch?.productId || null;
      const machine = makeMachine(mstate, batchProduct, variant === 'garagebox' ? .9 : 1);
      const mu = Math.max(-hw + .85, Math.min(hw - .85, mp.u));
      const mv = Math.max(-hd + .55, Math.min(hd - .8, mp.v));
      machine.position.set(mu, 0, mv);
      machine.rotation.y = mv > 0 ? Math.PI : 0;
      group.add(machine);
      colliders.push({x1: origin.x + mu - .62, x2: origin.x + mu + .62, z1: origin.z + mv - .55, z2: origin.z + mv + .55});
      machine.userData.machineIndex = i;
      machineCount++;
    }
    // stellingen / opslagkasten
    const shelfTarget = Math.max(1, props.filter(p => p === 'shelf').length + (biz?.upgrades?.storage || 0));
    for (let i = 0; i < Math.min(4, shelfTarget); i++) {
      const side = variant === 'loods' || variant === 'magazijn' ? hw - .55 : hw - .5;
      const z = -hd + 1.3 + i * 1.65;
      if (z > hd - .9) break;
      const sh = makeShelf(group, side === hw - .5 ? 1.6 : 1.9, 2.0, 3, 0, 0, 0);
      sh.position.set(side, 0, z); sh.rotation.y = -Math.PI / 2;
      colliders.push({x1: origin.x + side - .35, x2: origin.x + side + .35, z1: origin.z + z - 1.0, z2: origin.z + z + 1.0});
      shelfCount++;
    }
    // opslagkast (open/dicht bij opslagpunt)
    let cabinetPivot = null, cabinetOpen = false;
    const stPoint = pointOf('storage');
    if (stPoint && props.includes('cabinet')) {
      const cab = makeShelfUnit();
      const cu = Math.max(-hw + .6, Math.min(hw - .6, stPoint.u));
      const cv = Math.max(-hd + .6, Math.min(hd - .6, stPoint.v));
      cab.position.set(cu, 0, cv);
      cab.rotation.y = cv > 0 ? Math.PI : 0;
      group.add(cab);
      colliders.push({x1: origin.x + cu - .6, x2: origin.x + cu + .6, z1: origin.z + cv - .32, z2: origin.z + cv + .32});
      cabinetPivot = cab;
    }
    // computer/bureau
    const compPoint = pointOf('computer');
    if (compPoint) {
      const desk = makeComputerDesk();
      const cu = Math.max(-hw + 1.1, Math.min(hw - 1.1, compPoint.u));
      const cv = Math.max(-hd + 1.0, Math.min(hd - .65, compPoint.v));
      desk.position.set(cu, 0, cv);
      desk.rotation.y = cv > 0 ? Math.PI : 0;
      group.add(desk);
      colliders.push({x1: origin.x + cu - 1.05, x2: origin.x + cu + 1.05, z1: origin.z + cv - .5, z2: origin.z + cv + .5});
      const cash = makeCashBundle(); cash.position.set(cu + .62, .82, cv + .2); group.add(cash);
      screenCount++;
    }
    // sofa/plant voor appartement/complex/luxe kantoor
    if (props.includes('sofa') || (biz?.upgrades?.office || 0) > 0) {
      const sofa = makeSofa();
      sofa.position.set(-hw + 1.05, 0, -hd + 2.1);
      sofa.rotation.y = Math.PI / 2;
      group.add(sofa);
      colliders.push({x1: origin.x - hw + .55, x2: origin.x - hw + 1.6, z1: origin.z - hd + 1.2, z2: origin.z - hd + 3.0});
      const p = makePlant(); p.position.set(-hw + .7, 0, -hd + .8); group.add(p);
    }
    if (props.includes('plant')) {
      const p2 = makePlant(); p2.position.set(hw - .8, 0, -hd + .9); group.add(p2);
      if ((biz?.upgrades?.interior || 0) > 0) { const p3 = makePlant(); p3.position.set(-hw + .75, 0, hd - .75); group.add(p3); }
    }
    // transportkratten + kartonnen dozen (instanced)
    const boxInstances = [];
    for (const prop of props) {
      if (prop === 'crates') crateCount++;
      if (prop === 'boxes') boxCount++;
    }
    for (let i = 0; i < crateCount; i++) {
      const cr = makeCrate();
      const u = (i % 2 ? -1 : 1) * (hw - 1.15) + (i % 3) * .15;
      const v = hd - 1.1 - Math.floor(i / 2) * 1.0;
      cr.position.set(u, 0, v); cr.rotation.y = (i * .7) % 1.2;
      group.add(cr);
      colliders.push({x1: origin.x + u - .45, x2: origin.x + u + .45, z1: origin.z + v - .36, z2: origin.z + v + .36});
    }
    for (let i = 0; i < Math.max(6, boxCount * 3 + (biz?.upgrades?.storage || 0) * 3); i++) {
      const u = -hw + 1.0 + (i * 0.73) % Math.max(1, hw * 2 - 2.2);
      const v = hd - .55 - (i % 3) * .55;
      boxInstances.push({x: u, y: .21 + (i % 3) * .02, z: v, w: .42 + (i % 2) * .1, h: .38 + (i % 3) * .08, d: .4, ry: (i * .37) % 1.1});
    }
    addInstancedBoxes(group, boxInstances);
    // interactieve schermen (extra bij automatisering) + kabels/ventilatierooster
    if ((biz?.upgrades?.automation || 0) > 0 || props.includes('screen')) {
      const tex = canvasTex('autoscr-' + variant, 256, 128, (c, w, h) => {
        c.fillStyle = '#0a1620'; c.fillRect(0, 0, w, h);
        c.fillStyle = '#7bd3ff'; c.font = '700 18px Arial'; c.fillText('AUTOMATISCH PLANNEN', 12, 28);
        c.fillStyle = '#7dff9a'; for (let i = 0; i < 5; i++) c.fillRect(16, 42 + i * 14, 90 + i * 22, 6);
      });
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(.5, .26), new THREE.MeshBasicMaterial({map: tex}));
      scr.position.set(hw - .18, 1.7, -hd + 1.2); scr.rotation.y = -Math.PI / 2;
      group.add(scr);
      screenCount++;
    }
    if (props.includes('vent')) {
      addBox(group, .5, .3, .04, 0, hw - .3, height - .75, -hd + .7, {material: mat(0x151a1f, {metalness: .35, roughness: .6}), rotY: -Math.PI / 2});
      for (let i = 0; i < 4; i++) addBox(group, .42, .022, .05, 0, hw - .33, height - .86 + i * .065, -hd + .7, {material: mat(0x5b646d, {metalness: .45}), rotY: -Math.PI / 2});
    }
    if (props.includes('cables')) {
      const cableMat = mat(0x16181b, {roughness: .9});
      addBox(group, hw * 2 - 1, .05, .05, 0, 0, .05, hd - .3, {material: cableMat});
      addBox(group, .05, .05, hd * 2 - 1, 0, hw - .3, .05, 0, {material: cableMat});
      addBox(group, 1.2, .05, .05, 0, -hw + 1.2, height - .35, hd - 1.2, {material: cableMat});
    }
    // lichtschakelaar + markering
    const switchPoint = pointOf('light');
    if (switchPoint) {
      const sw = addBox(group, .12, .18, .05, 0, Math.max(-hw + .2, Math.min(hw - .2, switchPoint.u)), 1.25, Math.max(-hd + .14, Math.min(hd - .14, switchPoint.v)), {material: mat(0xd8d1bd, {roughness: .5})});
      switchPoint.world = {x: origin.x + sw.position.x, z: origin.z + sw.position.z};
    }

    return {
      group, origin, def, bizId: def.id, variant, layout, colliders, points, lights, fixtures,
      setLight, get lightOn() { return lightOn; },
      doorPivot, cabinetPivot, machineCount, shelfCount, boxInstances: boxInstances.length, screenCount,
      upgradeSig: JSON.stringify(biz?.upgrades || {}),
      machineMeshes: group.children.filter(c => c.userData.machineIndex !== undefined),
    };
  }

  function decoratePoints(room) {
    const ringMat = new THREE.MeshBasicMaterial({color: 0xffd86b, transparent: true, opacity: .75, side: THREE.DoubleSide});
    const rings = [];
    for (const p of room.points) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(.32, .42, 24), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(p.u, .035, p.v);
      ring.visible = false;
      room.group.add(ring);
      p.world = {x: room.origin.x + p.u, z: room.origin.z + p.v};
      p.ring = ring;
    }
    // deur-ring apart niet nodig; de deur zelf licht op
  }

  function buildActive(bizId, def, biz, state) {
    const origin = podOriginFor(bizId);
    const variant = def.variant;
    const room = makeRoom(origin, def, biz, variant, state);
    decoratePoints(room);
    const layout = room.layout;
    const spawn = {x: origin.x + layout.spawn.u, z: origin.z + layout.spawn.v, yaw: layout.spawn.yaw || 0};
    active = {...room, spawn, doorOpen: 0, lightOn: true, bizId, def, defId: def.id};
    active.setLight(true);
    return active;
  }

  function disposeActive() {
    if (!active) return;
    scene.remove(active.group);
    active = null;
  }

  const world = {
    get active() { return active; },
    get inside() { return !!active; },
    insideFloorY() { return active ? 0 : null; },
    floorAt(x, z) {
      if (!active) return null;
      const {hw, hd} = active.layout, o = active.origin;
      return Math.abs(x - o.x) <= hw + 2.5 && Math.abs(z - o.z) <= hd + 2.5 ? 0 : null;
    },
    clipCamera(origin, dir, maxDist, pad = .3) {
      if (!active) return maxDist;
      let best = maxDist;
      const ex = origin.x + dir.x * maxDist, ez = origin.z + dir.z * maxDist;
      for (const c of active.colliders) {
        // ray vs 2D AABB (x,z) voor muren/meubels dichtbij
        let tmin = 0, tmax = best;
        for (const [axis, min, max] of [['x', c.x1, c.x2], ['z', c.z1, c.z2]]) {
          const o = origin[axis], d = dir[axis];
          if (Math.abs(d) < 1e-6) { if (o < min || o > max) { tmin = Infinity; break; } continue; }
          let t1 = (min - o) / d, t2 = (max - o) / d;
          if (t1 > t2) [t1, t2] = [t2, t1];
          tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
          if (tmin > tmax) break;
        }
        if (tmin <= tmax && tmin > 0.05 && tmin < best) best = tmin;
      }
      return best < maxDist ? Math.max(0.35, best - pad) : maxDist;
    },
    getDoorAnchor(id) { return doors.get(id) || null; },
    outsideDoors() { return doors; },
    placeOutsideDoors(locations, anchors) {
      for (const loc of locations) {
        const anchor = anchors?.[loc.id];
        if (!anchor) continue;
        doors.set(loc.id, {...anchor});
        const g = new THREE.Group();
        g.position.set(anchor.x, anchor.y ?? 0, anchor.z);
        g.rotation.y = anchor.yaw || 0;
        const frameMat = mat(0x242a2f, {metalness: .4, roughness: .55});
        addBox(g, .12, 2.5, .16, 0, -.75, 1.25, 0, {material: frameMat});
        addBox(g, .12, 2.5, .16, 0, .75, 1.25, 0, {material: frameMat});
        addBox(g, 1.62, .14, .16, 0, 0, 2.52, 0, {material: frameMat});
        addBox(g, 1.36, 2.2, .08, 0, 0, 1.1, 0, {material: mat(0x39444d, {metalness: .25, roughness: .6})});
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.2, .55), new THREE.MeshBasicMaterial({map: makeOutsideSign(loc), transparent: false}));
        sign.position.set(0, 2.95, 0.06); g.add(sign);
        // subtiele vloermarkering
        const ringMat = new THREE.MeshBasicMaterial({color: 0xd9a441, transparent: true, opacity: .5, side: THREE.DoubleSide});
        const ring = new THREE.Mesh(new THREE.RingGeometry(.75, .9, 24), ringMat);
        ring.rotation.x = -Math.PI / 2; ring.position.set(0, .04, 1.6); g.add(ring);
        g.userData.doorId = loc.id; scene.add(g);
        doorMarkers.set(loc.id, {group: g, ring});
      }
      return doors.size;
    },
    nearestOutsideDoor(pos, maxD = 3.2) {
      let best = null, bd = maxD;
      for (const [id, a] of doors) {
        const d = Math.hypot(pos.x - a.x, pos.z - a.z);
        if (d < bd) { bd = d; best = {id, anchor: a, distance: d}; }
      }
      return best;
    },
    enter(bizId, def, biz, state) {
      if (active && active.bizId === bizId && active.upgradeSig === JSON.stringify(biz?.upgrades || {})) return {ok: true, spawn: active.spawn, room: active};
      if (active) disposeActive();
      const room = buildActive(bizId, def, biz, state);
      return {ok: true, spawn: room.spawn, room};
    },
    exit() {
      if (!active) return null;
      const id = active.bizId;
      disposeActive();
      return id;
    },
    refreshActive(biz, def, state) {
      if (!active) return;
      const bizId = active.bizId;
      const savedSpawn = active.spawn;
      disposeActive();
      const room = buildActive(bizId, def, biz, state);
      return room;
    },
    collide(pos, r) {
      if (!active) return false;
      let hit = false;
      for (let iter = 0; iter < 2; iter++) {
        let moved = false;
        for (const c of active.colliders) if (circleRectPush(pos, r, c)) { hit = true; moved = true; }
        if (!moved) break;
      }
      return hit;
    },
    nearestPoint(pos, maxD = 2.3) {
      if (!active) return null;
      let best = null, bd = maxD;
      for (const p of active.points) {
        const d = Math.hypot(pos.x - p.world.x, pos.z - p.world.z);
        if (d < bd) { bd = d; best = {...p, distance: d}; }
      }
      return best;
    },
    toggleLight() {
      if (!active) return null;
      active.lightOn = !active.lightOn;
      active.setLight(active.lightOn);
      return active.lightOn;
    },
    toggleCabinet() {
      if (!active?.cabinetPivot) return false;
      active.cabinetOpen = !active.cabinetOpen;
      const pivot = active.cabinetPivot.userData?.doorPivot;
      if (pivot) pivot.rotation.y = active.cabinetOpen ? -1.15 : 0;
      return active.cabinetOpen;
    },
    employeeSpots() {
      if (!active) return [];
      const pts = active.points;
      const spots = [];
      const src = [...pts.filter(p => p.kind === 'production'), ...pts.filter(p => p.kind === 'workbench'), ...pts.filter(p => p.kind === 'computer'), ...pts.filter(p => p.kind === 'storage')];
      const seen = new Set();
      for (const p of src) {
        const key = Math.round(p.u) + ':' + Math.round(p.v);
        if (seen.has(key)) continue; seen.add(key);
        const u = Math.max(-active.layout.hw + .8, Math.min(active.layout.hw - .8, p.u + (p.v > 0 ? 0 : .8)));
        const v = Math.max(-active.layout.hd + .9, Math.min(active.layout.hd - .9, p.v + (p.v > 0 ? -1.0 : 1.0)));
        spots.push({x: active.origin.x + u, z: active.origin.z + v, yaw: Math.atan2(active.origin.x + p.u - (active.origin.x + u), active.origin.z + p.v - (active.origin.z + v))});
      }
      return spots;
    },
    update(dt, pos, state, crime) {
      // deurmarkeringen ook buiten een interieur bijwerken en verre deuren cullen
      for (const [id, m] of doorMarkers) {
        const a = doors.get(id);
        const d = a ? Math.hypot(pos.x - a.x, pos.z - a.z) : 999;
        m.group.visible = d < 150;
        m.ring.visible = d < 14;
        if (m.ring.visible) m.ring.material.opacity = d < 4 ? .55 + Math.sin((state.clock || 0) * 2) * .15 : .22;
      }
      if (!active) return;
      // deur automatisch open bij naderen
      const exitP = active.points.find(p => p.kind === 'exit');
      const nearExit = exitP && Math.hypot(pos.x - exitP.world.x, pos.z - exitP.world.z) < 2.6;
      const target = nearExit ? 1 : 0;
      active.doorOpen += (target - active.doorOpen) * Math.min(1, dt * 6);
      if (active.doorPivot) active.doorPivot.rotation.y = active.doorOpen * 1.25;
      // highlight alleen dichtbij (max 2.4 m)
      let nearest = null, nd = 2.4;
      for (const p of active.points) {
        const d = Math.hypot(pos.x - p.world.x, pos.z - p.world.z);
        if (d < nd) { nd = d; nearest = p; }
      }
      for (const p of active.points) if (p.ring) p.ring.visible = p === nearest;
      if (nearest?.ring) {
        nearest.ring.material.opacity = .55 + Math.sin((state.clock || 0) * 1.7) * .18;
        const s = 1 + Math.sin((state.clock || 0) * 2.1) * .06;
        nearest.ring.scale.setScalar(s);
      }
      // machine-lampen volgen status
      const biz = state.businesses?.[active.bizId];
      if (biz && crime) {
        for (const mesh of active.machineMeshes) {
          const machine = biz.machines?.[mesh.userData.machineIndex];
          if (!machine) continue;
          const lamp = mesh.userData.statusLamp;
          if (!lamp) continue;
          const col = machine.status === 'bezig' ? 0x47d7ff : machine.status === 'storing' ? 0xff3d3d : machine.status === 'voltooid' ? 0x5cff8a : machine.status === 'onderhoud' ? 0xffc14a : machine.status === 'opslag_vol' ? 0xff8a3d : 0x6f7a86;
          lamp.color.setHex(col); lamp.emissive.setHex(col);
          lamp.emissiveIntensity = machine.status === 'bezig' || machine.status === 'storing' ? 1.8 + Math.sin((state.clock || 0) * .9) * .5 : .8;
        }
        // visuele upgrades live bijwerken
        if (active.upgradeSig !== JSON.stringify(biz.upgrades || {})) {
          this.refreshActive(biz, active.def, state);
        }
      }
      // subtiel flikkeren van niet-bezette lampen
      for (let i = 0; i < active.lights.length; i++) {
        const l = active.lights[i];
        if (l.intensity > 0) l.intensity = l.userData.baseIntensity * (.97 + Math.sin((state.clock || 0) * .5 + i) * .03);
      }
    },
  };
  return world;
}
