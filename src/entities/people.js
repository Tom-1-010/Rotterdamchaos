// Realistische mensen: Microsoft Rocketbox-avatars (MIT-licentie), omgezet naar GLB
// met WebP-textures en meshopt-compressie. Alle avatars delen het 3ds Max Biped-skelet,
// dus dezelfde animatieclips werken op iedereen.
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {clone as cloneSkinned} from 'three/examples/jsm/utils/SkeletonUtils.js';

const BASE = (import.meta.env?.BASE_URL || './') + 'models/';

export const ROSTER = {
  player: ['Male_Adult_04'],
  male: ['Male_Adult_05', 'Male_Adult_06', 'Male_Adult_07', 'Male_Adult_09', 'Male_Adult_12', 'Male_Adult_16', 'Male_Adult_17', 'Male_Adult_18', 'Male_Adult_20'],
  female: ['Female_Adult_01', 'Female_Adult_04', 'Female_Adult_05', 'Female_Adult_07', 'Female_Adult_08', 'Female_Adult_12', 'Female_Adult_17'],
  // Nederlandse politie (Meshy-modellen, eigen skelet en clips, zie OWN_RIGS); de Rocketbox-agenten
  // (Police_Male_*) zijn niet in Nederlands uniform en staan alleen nog als bestanden in public/models/people.
  police: ['Politie_Agent_M', 'Politie_Agent_V', 'Politie_Agent_M', 'Politie_Agent_V', 'Politie_Agent_M'],
};

// Modellen met een eigen skelet (niet het Rocketbox-Biped): geslacht + eigen clipbestanden in public/models/anim.
// 'cool' en 'sit' vallen terug op lopen/stilstaan; gebaren (wave/deny) bestaan niet voor deze modellen.
const OWN_RIGS = {
  Politie_Agent_M: {g: 'm', clips: {idle: 'politie_m_idle', walk: 'politie_m_walk', run: 'politie_m_run'}},
  Politie_Agent_V: {g: 'f', clips: {idle: 'politie_v_idle', walk: 'politie_v_walk', run: 'politie_v_run'}},
};

// clipnaam per rol en geslacht; snelheid = afgelegde afstand van de oorspronkelijke cyclus (m/s)
const CLIPS = {
  m: {idle: 'm_idle_neutral_01', walk: 'm_walk_neutral_01', run: 'm_run_neutral_01', sit: 'm_sit_chair_idle_neutral_01', wave: 'm_wave_01', deny: 'm_gestic_listen_deny_01', cool: 'm_walk_cool_01'},
  f: {idle: 'f_idle_neutral_01', walk: 'f_walk_neutral_01', run: 'f_run_neutral_01', sit: 'f_sit_chair_idle_neutral_01', wave: 'f_wave_01', deny: 'f_gestic_listen_deny_01', cool: 'f_walk_neutral_01'},
};
const CLIP_SPEED = {m_walk_neutral_01: 1.01, m_walk_cool_01: 1.05, m_run_neutral_01: 2.88, f_walk_neutral_01: 1.21, f_run_neutral_01: 2.77,
  politie_m_walk: 1.35, politie_m_run: 3.4, politie_v_walk: 1.3, politie_v_run: 3.3};

export const PEOPLE = {ready: false, models: {}, clips: {}};

export async function loadPeople(onProgress) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const names = [...new Set(Object.values(ROSTER).flat())];
  const rocketClips = [...new Set(Object.values(CLIPS).flatMap(c => Object.values(c)))];
  const ownClips = [...new Set(Object.values(OWN_RIGS).flatMap(r => Object.values(r.clips)))];
  const clipNames = [...rocketClips, ...ownClips];
  let done = 0;
  const total = names.length + clipNames.length;
  const tick = () => onProgress && onProgress(++done / total);
  await Promise.all([
    ...names.map(async n => {
      const gltf = await loader.loadAsync(BASE + 'people/' + n + '.glb');
      const root = gltf.scene;
      root.traverse(o => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = false;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) { m.envMapIntensity = .35; if (m.alphaTest > 0) m.side = THREE.DoubleSide; }
        }
      });
      PEOPLE.models[n] = root;
      tick();
    }),
    ...clipNames.map(async n => {
      const json = await (await fetch(BASE + 'anim/' + n + '.json')).json();
      PEOPLE.clips[n] = THREE.AnimationClip.parse(json);
      tick();
    }),
  ]);
  // sporen voor helperobjecten (Footsteps, MotionExtractionHelper) die niet in de avatars zitten weghalen
  const rocketModel = names.find(n => !OWN_RIGS[n]);
  const boneNames = new Set();
  PEOPLE.models[rocketModel].traverse(o => { if (o.isBone) boneNames.add(o.name); });
  for (const c of rocketClips) { const clip = PEOPLE.clips[c]; if (clip) clip.tracks = clip.tracks.filter(t => boneNames.has(t.name.split('.')[0])); }
  PEOPLE.ready = true;
}

const _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _qw = new THREE.Quaternion(), _ax = new THREE.Vector3();

// Maakt een realistisch persoon. kind: 'player' | 'male' | 'female' | 'police'
export function makeRealPerson(kind, scale = 1, pick) {
  const list = ROSTER[kind] || ROSTER.male;
  const name = pick && list.includes(pick) ? pick : list[Math.floor(Math.random() * list.length)];
  const model = cloneSkinned(PEOPLE.models[name]);
  const group = new THREE.Group();
  group.add(model);
  group.scale.setScalar(scale);
  const own = OWN_RIGS[name];
  const g = own ? own.g : name.startsWith('Female') ? 'f' : 'm';
  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  const clipSet = own ? {...own.clips, cool: own.clips.walk, sit: own.clips.idle} : CLIPS[g];
  for (const [k, clipName] of Object.entries(clipSet)) {
    const clip = PEOPLE.clips[clipName];
    if (!clip) continue;
    const a = mixer.clipAction(clip);
    a.clipSpeed = CLIP_SPEED[clipName] || 1;
    if (k === 'wave' || k === 'deny') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = false; }
    actions[k] = a;
  }
  // Startfase willekeurig zodat niet iedereen synchroon loopt
  for (const a of Object.values(actions)) a.time = Math.random() * a.getClip().duration;
  actions.idle.play();
  const bones = {};
  model.traverse(o => { if (o.isBone) bones[o.name] = o; });
  const dummy = () => new THREE.Object3D();
  const ch = {
    real: true, name, gender: g, group, model, mixer, actions, bones,
    state: 'idle', want: 'idle', current: actions.idle, gesture: null, punch: 0,
    lastPos: new THREE.Vector3(NaN, 0, 0), speed: 0, frozen: false, walkStyle: kind === 'player' ? 'cool' : 'walk',
    // compatibele stubs voor oude pose-code (vallen, mepjes)
    armL: dummy(), armR: dummy(), legL: dummy(), legR: dummy(), elbowL: dummy(), elbowR: dummy(), kneeL: dummy(), kneeR: dummy(),
    torso: dummy(), head: dummy(),
  };
  return ch;
}

function fadeTo(ch, action, dur = .25) {
  if (!action || ch.current === action) return;
  action.enabled = true;
  action.setEffectiveWeight(1);
  action.reset();
  action.time = Math.random() * action.getClip().duration;
  action.play();
  if (ch.current) ch.current.crossFadeTo(action, dur, false);
  ch.current = action;
}

// Eén keer een gebaar afspelen (zwaaien, nee schudden) en daarna terug naar de basisbeweging
export function playGesture(ch, kind) {
  if (!ch?.real) return 0;
  const a = ch.actions[kind];
  if (!a) return 0;
  a.reset();
  a.setLoop(THREE.LoopOnce, 1);
  a.play();
  if (ch.current) ch.current.crossFadeTo(a, .25, false);
  ch.gesture = a;
  ch.current = a;
  return a.getClip().duration;
}

// Per frame: kies idle/lopen/rennen op basis van de echte verplaatsing en werk de mixer bij
export function updatePerson(ch, dt, cameraPos, maxDist = 70) {
  if (!ch?.real) return;
  const p = ch.group.position;
  if (Number.isNaN(ch.lastPos.x)) ch.lastPos.copy(p);
  const moved = Math.hypot(p.x - ch.lastPos.x, p.z - ch.lastPos.z);
  ch.lastPos.copy(p);
  const inst = dt > 0 ? moved / dt : 0;
  // teleports (respawn) niet meetellen
  ch.speed = inst > 20 ? 0 : ch.speed + (inst - ch.speed) * Math.min(1, dt * 10);
  if (ch.frozen) return;
  const far = cameraPos && p.distanceToSquared(cameraPos) > maxDist * maxDist;
  if (far && !ch.forceUpdate) { ch.skipT = (ch.skipT || 0) + dt; if (ch.skipT < .25) return; dt = ch.skipT; ch.skipT = 0; }

  if (ch.gesture) {
    const a = ch.gesture;
    if (!a.isRunning() || a.time >= a.getClip().duration - .3 || ch.speed > .6) ch.gesture = null;
  }
  if (!ch.gesture) {
    let target;
    if (ch.want === 'sit') target = ch.actions.sit;
    else if (ch.speed < .25) target = ch.actions.idle;
    else if (ch.speed < (ch.walkStyle === 'cool' ? 2.4 : 2.2)) target = ch.walkStyle === 'cool' ? ch.actions.cool : ch.actions.walk;
    else target = ch.actions.run;
    fadeTo(ch, target);
    const a = ch.current;
    if (a === ch.actions.walk || a === ch.actions.cool || a === ch.actions.run) a.timeScale = THREE.MathUtils.clamp(ch.speed / a.clipSpeed, .5, 2.6);
    else a.timeScale = 1;
  }
  ch.mixer.update(dt);
  if (ch.punch > 0.001) applyPunch(ch, ch.punch);
  else if (ch.aim > 0.001) applyAim(ch, ch.aim);
}

// Richten: rechterarm (en bij lange wapens de linker) naar voren, bovenop de loopanimatie
function applyAim(ch, a) {
  const B = ch.bones;
  const ua = B.Bip01_R_UpperArm, fa = B.Bip01_R_Forearm;
  if (!ua) return;
  ch.model.updateMatrixWorld(true);
  const rot = (bone, ang) => {
    if (!bone) return;
    _ax.set(1, 0, 0).applyQuaternion(ch.group.getWorldQuaternion(_qw)).normalize();
    _q.setFromAxisAngle(_ax, -ang);
    bone.parent.getWorldQuaternion(_qp);
    const local = _qp.clone().invert().multiply(_q).multiply(_qp);
    bone.quaternion.premultiply(local);
  };
  rot(ua, 1.18 * a);
  rot(fa, -.35 * a);
  if (ch.aim === 1) {
    rot(B.Bip01_L_UpperArm, .7 * a);
    rot(B.Bip01_L_Forearm, -.55 * a);
  }
}

// Mep: rechterarm zwaait naar voren rond de zijwaartse as van het lichaam
function applyPunch(ch, a) {
  const ua = ch.bones.Bip01_R_UpperArm, fa = ch.bones.Bip01_R_Forearm;
  if (!ua) return;
  ch.model.updateMatrixWorld(true);
  const rot = (bone, ang) => {
    // as: de rechterhand-as van het personage in wereldruimte
    _ax.set(1, 0, 0).applyQuaternion(ch.group.getWorldQuaternion(_qw)).normalize();
    _q.setFromAxisAngle(_ax, -ang);
    bone.parent.getWorldQuaternion(_qp);
    const local = _qp.clone().invert().multiply(_q).multiply(_qp);
    bone.quaternion.premultiply(local);
  };
  rot(ua, 1.45 * a);
  if (fa) rot(fa, -.5 * a);
}
