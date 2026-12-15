/* VehicleLibrary: laadt de voertuigassets uit het AssetRegistry via de bestaande
 * AssetLoader (Meshopt), kloont ze per instantie en bouwt de standaard rig.
 *
 * De bibliotheek kent geen gameplay-state. Ze levert alleen `parts` met
 * benoemde draaipunten, materialen en LOD-niveaus; VehicleControls doet de rest.
 * Een nieuw model toevoegen = catalogusregel + GLB met de standaardnamen. */
import * as THREE from 'three';
import {AssetLoader} from '../assets/loader.js';
import {getVehicleDef, defFromRecord, VEHICLES, weightedVehicle, dutchPlate, VEHICLE_IDS} from './catalog.js';
import {buildVehicleScene, buildVehicleMetadata} from './authoring.js';
import {paintMaterial, lampProxy} from '../game/vehicles.js';

const TYPE_POOL = {
  compact: ['vw_polo', 'toyota_yaris', 'renault_clio', 'peugeot_208', 'citroen_c3', 'kia_picanto', 'fiat_500'],
  hatch: ['vw_golf', 'audi_a3', 'opel_astra', 'ford_focus', 'audi_rs3'],
  sedan: ['bmw_3', 'tesla_model3', 'skoda_octavia'],
  liftback: ['skoda_octavia'],
  estate: ['volvo_v60'],
  mpv: ['mercedes_b'],
  suv: ['nissan_qashqai'],
  van: ['vw_transporter', 'mercedes_vito', 'mercedes_sprinter'],
  taxi: ['skoda_octavia', 'tesla_model3'],
  sports: ['bmw_3', 'audi_rs3'],
  police: ['volvo_v60'],
  truck: [],
  bus: [],
};

// Politie: de Nederlandse Vito-bus (Meshy-asset, alleen als geladen) naast de Volvo V60-combi
const POLICE_VITO = 'politie_vito';

export function pickModelForType(type, {police = false, taxi = false, modelId = null, rnd = Math.random, available = null} = {}) {
  if (modelId && (VEHICLES[modelId] || available?.has(modelId))) return modelId;
  if (police) return available?.has(POLICE_VITO) && rnd() < .6 ? POLICE_VITO : 'volvo_v60';
  if (taxi) return pickModelForType('taxi', {rnd});
  const pool = TYPE_POOL[type] || TYPE_POOL.hatch;
  if (!pool.length) return null;
  const def = weightedVehicle(pool, 'trafficWeight', rnd);
  return def?.id || pool[0];
}

function findMat(scene, name) {
  let found = null;
  scene.traverse(o => { if (found || !o.isMesh) return; for (const m of [].concat(o.material)) if (m?.name === name) { found = m; return; } });
  return found;
}
function applyMap(scene, name, tex, repeat) {
  if (!tex) return;
  const seen = new Set();
  scene.traverse(o => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (!m || m.name !== name || seen.has(m.uuid)) continue;
      seen.add(m.uuid); m.map = tex; m.needsUpdate = true;
      if (repeat) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(repeat[0], repeat[1]); }
    }
  });
}

function plateTexture(text, kind = 'yellow') {
  const c = document.createElement('canvas'); c.width = 512; c.height = 112;
  const x = c.getContext('2d');
  x.fillStyle = kind === 'blue' ? '#6fb4e8' : '#f2c300'; x.fillRect(0, 0, 512, 112);
  x.fillStyle = '#163f9c'; x.fillRect(0, 0, 56, 112);
  x.fillStyle = '#f2c300'; x.font = 'bold 30px Arial'; x.textAlign = 'center'; x.fillText('NL', 28, 96);
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; x.beginPath(); x.arc(28 + Math.cos(a) * 15, 36 + Math.sin(a) * 15, 2.4, 0, 7); x.fill(); }
  x.fillStyle = '#121212'; x.font = 'bold 78px "Arial Narrow", Arial, sans-serif'; x.textBaseline = 'middle'; x.fillText(text, 286, 60);
  x.strokeStyle = '#121212'; x.lineWidth = 5; x.strokeRect(3, 3, 506, 106);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return new THREE.MeshStandardMaterial({map: t, roughness: .35, metalness: .15, envMapIntensity: .7, side: THREE.DoubleSide});
}

function buildPoliceKit(def) {
  const s = def.body, g = new THREE.Group(); g.name = 'police_kit';
  g.position.set(0, s.H + .07, s.L * ((s.roofF + s.roofR) / 2) - s.L / 2);
  const dark = new THREE.MeshStandardMaterial({color: 0x17181b, roughness: .6, metalness: .2});
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, .075, .30), dark); base.name = 'lightbar_base'; g.add(base);
  const redM = new THREE.MeshStandardMaterial({color: 0x1a3aff, emissive: 0x1a3aff, emissiveIntensity: .3, transparent: true, opacity: .9, roughness: .2});
  const blueM = new THREE.MeshStandardMaterial({color: 0x2266ff, emissive: 0x2266ff, emissiveIntensity: .3, transparent: true, opacity: .9, roughness: .2});
  const l1 = new THREE.Mesh(new THREE.BoxGeometry(.48, .10, .26), redM); l1.name = 'lightbar_red'; l1.position.set(-.28, .07, 0); g.add(l1);
  const l2 = new THREE.Mesh(new THREE.BoxGeometry(.48, .10, .26), blueM); l2.name = 'lightbar_blue'; l2.position.set(.28, .07, 0); g.add(l2);
  const glowGeo = new THREE.SphereGeometry(.38, 8, 6);
  const mkGlow = (x, c) => { const m = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({color: c, transparent: true, opacity: .04, blending: THREE.AdditiveBlending, depthWrite: false})); m.position.set(x, .07, 0); m.scale.set(1, .45, .8); g.add(m); return m; };
  g.userData = {redM, blueM, glowR: mkGlow(-.28, 0x2a4cff), glowB: mkGlow(.28, 0x3d7bff)};
  return g;
}

function buildTaxiSign(def) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const x = c.getContext('2d'); x.fillStyle = '#f4f4f0'; x.fillRect(0, 0, 256, 64);
  x.fillStyle = '#1a1a1a'; x.font = 'bold 44px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('TAXI', 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.BoxGeometry(.58, .16, .18), new THREE.MeshStandardMaterial({map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .35, roughness: .4}));
  m.name = 'taxi_sign'; m.position.set(0, def.body.H + .09, def.body.L * (def.body.roofF * .4 + def.body.roofR * .6) - def.body.L / 2);
  return m;
}

export class VehicleLibrary {
  constructor({registry, assetLoader = null, renderer = null, baseUrl = '/'} = {}) {
    this.registry = registry || null;
    this.baseUrl = baseUrl;
    this.renderer = renderer;
    this.loader = assetLoader || (registry ? new AssetLoader({registry, baseUrl, renderer}) : null);
    this.models = new Map();
    this.fallbacks = new Map();
    this.textures = new Map();
    this.errors = [];
    this.ready = false;
  }
  records() {
    if (!this.registry) return [];
    return this.registry.list({category: 'vehicle'}).filter(a => a.vehicle && a.files?.main);
  }
  async _texture(file, {srgb = true, flipY = true} = {}) {
    if (!file) return null;
    if (this.textures.has(file)) return this.textures.get(file);
    const p = new THREE.TextureLoader().loadAsync(this.loader.url(file)).then(t => {
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.flipY = flipY;
      t.anisotropy = Math.min(8, this.renderer?.capabilities?.getMaxAnisotropy?.() || 4);
      return t;
    }).catch(e => { this.errors.push({file, error: e.message}); return null; });
    this.textures.set(file, p);
    return p;
  }
  /** Laadt alle voertuigen + LOD's. Faalt nooit hard: ontbrekende assets vallen terug op de auteur. */
  async preload({ids = null} = {}) {
    const recs = this.records().filter(r => !ids || ids.includes(r.vehicle.model));
    const tireTex = await this._texture('assets/vehicle/rotterdamchaos/_shared/tire_tread.webp');
    const fabricTex = await this._texture('assets/vehicle/rotterdamchaos/_shared/fabric.webp');
    let done = 0;
    for (const rec of recs) {
      const id = rec.vehicle.model;
      try {
        const main = await this.loader.loadModel(rec.id);
        const scenes = [main.scene];
        for (const lod of (rec.lods || []).slice(1)) scenes.push((await this.loader.gltf.loadAsync(this.loader.url(lod.file))).scene);
        const def = getVehicleDef(id) || defFromRecord(rec);
        const proto = {record: rec, def, scenes, paint: findMat(scenes[0], 'paint'), paintPlain: findMat(scenes[0], 'paint_plain'), badge: findMat(scenes[0], 'badge')};
        if (!proto.def) throw new Error('catalogusregel ontbreekt');
        const badgeTex = rec.textures?.find(t => t.role === 'badge')?.file ? await this._texture(rec.textures.find(t => t.role === 'badge').file) : null;
        const texFile = role => rec.textures?.find(t => t.role === role)?.file || null;
        const atlas = {
          diffuse: await this._texture(texFile('atlas_diffuse'), {srgb: true}),
          lights: await this._texture(texFile('atlas_lights'), {srgb: false}),
          rm: await this._texture(texFile('atlas_rm'), {srgb: false}),
        };
        if (atlas.diffuse) atlas.diffuse.anisotropy = 8;
        proto.atlas = atlas;
        // Door Meshy gegenereerde modellen: één gedeelde PBR-set (glTF-UV, dus flipY uit) op materiaal `meshy_body`
        const mb = {map: await this._texture(texFile('meshy_base'), {srgb: true, flipY: false}), normalMap: await this._texture(texFile('meshy_normal'), {srgb: false, flipY: false}), mr: await this._texture(texFile('meshy_mr'), {srgb: false, flipY: false})};
        if (mb.map) for (const scene of scenes) scene.traverse(o => {
          if (!o.isMesh) return;
          for (const m of [].concat(o.material)) {
            if (m?.name !== 'meshy_body') continue;
            m.map = mb.map; m.normalMap = mb.normalMap; m.metalnessMap = mb.mr; m.roughnessMap = mb.mr;
            m.color.setHex(0xffffff); m.metalness = 0.6; m.roughness = 1.8; m.envMapIntensity = 0.45; m.needsUpdate = true;
          }
        });
        for (const scene of scenes) {
          applyMap(scene, 'tire', tireTex, [8, 2]);
          applyMap(scene, 'fabric', fabricTex, [3, 3]);
          if (badgeTex) applyMap(scene, 'badge', badgeTex);
        }
        this.models.set(id, proto);
      } catch (e) {
        this.errors.push({id, error: e.message});
        console.warn('Voertuigasset niet geladen, fallback naar parametrisch model:', id, e.message);
      }
      done++;
      if (done % 5 === 0) await new Promise(r => setTimeout(r, 0));
    }
    this.ready = true;
    return {loaded: this.models.size, total: recs.length, errors: this.errors.length};
  }

  _fallback(id) {
    if (this.fallbacks.has(id)) return this.fallbacks.get(id);
    const def = this.def(id);
    if (!def) return null;
    const scenes = [buildVehicleScene(def, {lod: 0}), buildVehicleScene(def, {lod: 1}), buildVehicleScene(def, {lod: 2})];
    const proto = {record: null, def, scenes, paint: findMat(scenes[0], 'paint'), paintPlain: findMat(scenes[0], 'paint_plain'), badge: findMat(scenes[0], 'badge')};
    this.fallbacks.set(id, proto);
    return proto;
  }

  modelIds() { return [...new Set([...this.models.keys(), ...VEHICLE_IDS])].sort(); }
  has(id) { return this.models.has(id) || !!VEHICLES[id]; }
  def(id) {
    const proto = this.models.get(id);
    if (proto?.def) return proto.def;
    const catalog = getVehicleDef(id);
    if (catalog) return catalog;
    const rec = this.registry?.get?.(`rc.${id}`) || this.records().find(r => r.vehicle?.model === id);
    return rec ? defFromRecord(rec) : null;
  }

  /** Maak een instantie. Retourneert een THREE.Group met `userData.parts` en `vehicleModel`. */
  create(modelId, {color, police = false, taxi = false, plate = null} = {}) {
    const def = this.def(modelId);
    if (!def) throw new Error('onbekend voertuigmodel ' + modelId);
    // standaardlak uit de catalogus (bijv. Daytona-grijs voor de RS 3)
    if (color == null) color = def.paint ?? 0x9aa0a6;
    const proto = this.models.get(modelId) || this._fallback(modelId);
    if (!proto) throw new Error('geen model voor ' + modelId);
    const root = new THREE.Group(); root.name = 'vehicle';
    const inst = {
      paint: proto.atlas?.diffuse ? paintMaterial(proto.atlas, color) : (proto.paint ? proto.paint.clone() : new THREE.MeshPhysicalMaterial({color, roughness: .3, metalness: .42, clearcoat: 1})),
      paintPlain: proto.paintPlain ? proto.paintPlain.clone() : new THREE.MeshPhysicalMaterial({color, roughness: .3, metalness: .42, clearcoat: 1}),
      badge: proto.badge || null,
      lights: {},
      mats: {headlight: [], drl: [], taillight: [], indicator: {FL: [], FR: [], RL: [], RR: []}, reverse: []},
    };
    inst.paint.name = 'paint'; inst.paint.color.setHex(color);
    inst.paint.userData = {...(inst.paint.userData || {}), baseColor: color};
    inst.paintPlain.name = 'paint_plain'; inst.paintPlain.color.setHex(color);
    inst.paintPlain.userData = {...(inst.paintPlain.userData || {}), baseColor: color};
    const cloneMat = (base, key) => {
      if (!inst.lights[key]) { inst.lights[key] = base.clone(); inst.lights[key].name = base.name; }
      return inst.lights[key];
    };
    const applyMaterials = scene => {
      scene.traverse(o => {
        if (!o.isMesh) return;
        const apply = m => {
          if (!m) return m;
          if (m.name === 'paint') return inst.paint;
          if (m.name === 'paint_plain') return inst.paintPlain;
          if (m.name === 'badge') return inst.badge || m;
          if (m.name === 'headlight') { const n = cloneMat(m, 'headlight'); if (!inst.mats.headlight.includes(n)) inst.mats.headlight.push(n); return n; }
          if (m.name === 'drl') { const n = cloneMat(m, 'drl'); if (!inst.mats.drl.includes(n)) inst.mats.drl.push(n); return n; }
          if (m.name === 'taillight') { const n = cloneMat(m, 'taillight'); if (!inst.mats.taillight.includes(n)) inst.mats.taillight.push(n); return n; }
          if (m.name === 'reverse') { const n = cloneMat(m, 'reverse'); if (!inst.mats.reverse.includes(n)) inst.mats.reverse.push(n); return n; }
          if (m.name === 'indicator') {
            const key = /indicator_(FL|FR|RL|RR)/.exec(o.name)?.[1] || (o.position.x < 0 ? 'FL' : 'FR');
            const cacheKey = 'ind_' + key;
            if (!inst.lights[cacheKey]) { inst.lights[cacheKey] = m.clone(); inst.lights[cacheKey].name = 'indicator'; }
            if (!inst.mats.indicator[key].includes(inst.lights[cacheKey])) inst.mats.indicator[key].push(inst.lights[cacheKey]);
            return inst.lights[cacheKey];
          }
          return m;
        };
        o.material = Array.isArray(o.material) ? o.material.map(apply) : apply(o.material);
        o.castShadow = true; o.receiveShadow = true;
      });
    };
    const lodGroups = [];
    for (let l = 0; l < 3; l++) {
      const src = proto.scenes[l] || proto.scenes[0];
      if (!src) continue;
      const clone = src.clone(true);
      clone.name = 'lod' + l; clone.visible = l === 0;
      applyMaterials(clone);
      // LOD2 is ver (> ~80 m): schaduw valt daar niet meer op en de schaduwpas wordt korter
      if (l === 2) clone.traverse(o => { if (o.isMesh) o.castShadow = false; });
      root.add(clone); lodGroups.push(clone);
    }
    const parts = {lodLevel: 0, lodGroups, paintMaterials: [inst.paint, inst.paintPlain], wheelR: def.body.r, cabZ: 0, seatOffsets: {}};
    parts.doors = []; parts.mirrors = []; parts.lights = inst.lights;
    parts.headlightMats = inst.mats.headlight; parts.drlMats = inst.mats.drl; parts.taillightMats = inst.mats.taillight;
    parts.indicatorMats = inst.mats.indicator; parts.reverseMats = inst.mats.reverse;
    const u = inst.paint.userData?.u;
    if (u) {
      parts.headMat = lampProxy(u, 'headI');
      parts.tailMat = lampProxy(u, 'tailI');
      parts.blink = lampProxy(u, 'blinkI');
    } else {
      parts.headMat = {get emissiveIntensity() { return inst.mats.headlight[0]?.emissiveIntensity ?? 0; }, set emissiveIntensity(v) { for (const m of inst.mats.headlight) m.emissiveIntensity = v; }};
      parts.tailMat = {get emissiveIntensity() { return inst.mats.taillight[0]?.emissiveIntensity ?? 0; }, set emissiveIntensity(v) { for (const m of inst.mats.taillight) m.emissiveIntensity = v; }};
      parts.blink = {get emissiveIntensity() { return 0; }, set emissiveIntensity(v) { parts.indicatorMats.FL.forEach(m => m.emissiveIntensity = v); parts.indicatorMats.FR.forEach(m => m.emissiveIntensity = v); }};
    }
    // draaipunten uit LOD0
    const base = lodGroups[0];
    if (base) {
      for (const id of ['door_FL', 'door_FR', 'door_RL', 'door_RR']) {
        const node = base.getObjectByName(id);
        if (node) parts.doors.push({id, node, openAngle: node.userData?.openAngle ?? (id.endsWith('L') ? 1.1 : -1.1)});
      }
      const hood = base.getObjectByName('hood'); if (hood) parts.hood = {node: hood, openAngle: hood.userData?.openAngle ?? -.95};
      const trunk = base.getObjectByName('trunk'); if (trunk) parts.trunk = {node: trunk, openAngle: trunk.userData?.openAngle ?? 1.0};
      for (const id of ['mirror_L', 'mirror_R']) { const node = base.getObjectByName(id); if (node) parts.mirrors.push({id, node, side: id.endsWith('R') ? 1 : -1, foldAngle: node.userData?.foldAngle ?? (id.endsWith('R') ? 1.15 : -1.15)}); }
      parts.steeringWheel = base.getObjectByName('steering_wheel');
      const seat = base.getObjectByName('seat_FL'); if (seat) parts.cabZ = seat.position.z;
      for (const id of ['seat_FL', 'seat_FR', 'seat_RL', 'seat_RC', 'seat_RR']) { const n = base.getObjectByName(id); if (n) parts.seatOffsets[id] = [n.position.x, n.position.y, n.position.z]; }
    }
    // wielen per LOD
    parts.wheelsByLod = [];
    for (const g of lodGroups) {
      const wheels = [];
      for (const [name, front] of [['wheel_FL', true], ['wheel_FR', true], ['wheel_RL', false], ['wheel_RR', false]]) {
        const pivot = g.getObjectByName(name);
        if (!pivot) continue;
        const spin = g.getObjectByName(name + '_spin') || pivot.children.find(c => c.isGroup);
        wheels.push({pivot, spin, front: pivot.userData?.front ?? front, side: Math.sign(pivot.position.x) || (name.endsWith('L') ? -1 : 1)});
      }
      parts.wheelsByLod.push(wheels);
    }
    parts.wheels = parts.wheelsByLod[0] || [];
    parts.setLOD = level => {
      const l = Math.max(0, Math.min(lodGroups.length - 1, level));
      for (let i = 0; i < lodGroups.length; i++) lodGroups[i].visible = i === l;
      parts.lodLevel = l;
      parts.wheels = parts.wheelsByLod[l] || [];
    };
    // Kentekens en merklogo's: posities komen uit de configuratie, niet uit
    // lege GLB-nodes (die worden door prune verwijderd).
    const plateText = plate || dutchPlate();
    const plateMat = plateTexture(plateText, def.plate || 'yellow');
    const pgeo = new THREE.PlaneGeometry(.52, .114);
    const s = def.body;
    const platePos = {
      front: [0, s.plateY ?? s.sill + .32, s.plateZF ?? s.L / 2 + .075, 0],
      rear: [0, s.plateYR ?? Math.max(s.sill + .34, s.tailTop - .38), -(s.plateZR ?? s.L / 2 + .075), Math.PI],
    };
    const badgePos = {
      front: [0, s.badgeY ?? Math.max(s.sill + .33, s.hoodF - .30), s.L / 2 + (s.sport ? .072 : .055), 0],
      rear: [0, Math.max(s.sill + .38, s.tailTop - .34), -s.L / 2 - .055, Math.PI],
    };
    // Vaste livrei (Meshy-model): kenteken zit al in de textuur; geen extra platen/merklogo's
    for (const g of def.fixedLivery ? [] : lodGroups.slice(0, 2)) {
      for (const [key, [x, y, z, rot]] of Object.entries(platePos)) {
        const plateMesh = new THREE.Mesh(pgeo, plateMat);
        plateMesh.name = 'plate_' + key + '_mesh';
        plateMesh.position.set(x, y, z); plateMesh.rotation.y = rot;
        g.add(plateMesh);
      }
      if (inst.badge) {
        for (const [key, [x, y, z, rot]] of Object.entries(badgePos)) {
          const badgeMesh = new THREE.Mesh(new THREE.PlaneGeometry(key === 'front' ? .15 : .13, key === 'front' ? .15 : .13), inst.badge);
          badgeMesh.name = 'badge_' + key + '_mesh';
          badgeMesh.position.set(x, y, z); badgeMesh.rotation.y = rot;
          g.add(badgeMesh);
        }
      }
    }
    // politie/taxi-uitrusting
    if (police) { const kit = buildPoliceKit(def); root.add(kit); parts.lightbar = kit; }
    if (taxi) root.add(buildTaxiSign(def));
    const meta = buildVehicleMetadata(def);
    root.userData.parts = parts;
    root.userData.vehicleModel = {id: modelId, def, meta, name: `${def.brand} ${def.model}`, plate: plateText, class: def.style};
    parts.plate = plateText;
    return root;
  }

  /** Kies en maak een model voor een bestaand fysica-type (compact/hatch/...). */
  createForType(type, {color = 0x9aa0a6, police = false, taxi = false, modelId = null} = {}) {
    const id = pickModelForType(type, {police, taxi, modelId, available: this.models});
    if (!id) return null;
    return this.create(id, {color, police, taxi});
  }

  updateLOD(v, camera, {force = false, override = null} = {}) {
    const parts = v.group?.userData?.parts;
    if (!parts?.setLOD) return;
    let level = 0;
    if (override !== null && override !== undefined) level = Math.max(0, Math.min(2, override | 0));
    else if (!force) {
      const d = camera.position.distanceTo(v.group.position);
      // Iets eerder terugschakelen dan voorheen (was 34/92 m): met 40+ voertuigen in beeld scheelt
      // dit aanzienlijk wat driehoeken en draw calls op de drukke straten; de spelerauto blijft LOD0.
      level = d > 78 ? 2 : d > 30 ? 1 : 0;
    }
    if (parts.lodLevel !== level) parts.setLOD(level);
  }

  stats() { return {models: this.models.size, fallbacks: this.fallbacks.size, textures: this.textures.size, errors: this.errors.length}; }
}

