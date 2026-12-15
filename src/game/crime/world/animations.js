/* Interactie-animaties bovenop de bestaande Rocketbox-skeletten en clips.
   Gebruikt bestaande playGesture (zwaaien/nee) en past voor extra gebaren
   tijdelijk de armbotten aan ná updatePerson, zodat de mixer de basispose blijft beheren. */
import * as THREE from 'three';
import {playGesture} from '../../../entities/people.js';

const active = new WeakMap();
const _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _ax = new THREE.Vector3(), _qw = new THREE.Quaternion();

function rotateWorld(ch, bone, axis, angle) {
  if (!bone) return;
  _ax.copy(axis);
  _q.setFromAxisAngle(_ax, angle);
  bone.parent.getWorldQuaternion(_qp);
  const local = _qp.clone().invert().multiply(_q).multiply(_qp);
  bone.quaternion.premultiply(local);
}
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

function attachProp(ch, kind) {
  if (kind !== 'phone' && kind !== 'call') return null;
  const grp = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(.07, .145, .016), new THREE.MeshStandardMaterial({color: 0x161d28, roughness: .4, metalness: .2}));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(.055, .1), new THREE.MeshBasicMaterial({color: 0x5bc8ff}));
  screen.position.z = .009;
  grp.add(body, screen);
  const hand = ch.bones?.Bip01_R_Hand || ch.bones?.Bip01_R_Forearm;
  if (hand) { grp.position.set(.02, .06, .02); grp.rotation.x = 1.2; hand.add(grp); }
  else { grp.position.set(.18, 1.34, .18); ch.group.add(grp); }
  return grp;
}

export function playCrimeGesture(ped, kind = 'wave', {duration = 2.2} = {}) {
  const ch = ped?.ch || ped;
  if (!ch) return 0;
  if (kind === 'wave' || kind === 'deny') return playGesture(ch, kind);
  if (kind === 'sit') { ch.want = 'sit'; return 1; }
  if (kind === 'stand') { ch.want = 'idle'; return .3; }
  const prev = active.get(ch);
  if (prev?.prop) prev.prop.removeFromParent();
  const prop = attachProp(ch, kind);
  const state = {kind, t: 0, duration, prop};
  active.set(ch, state);
  return duration;
}

export function clearCrimeGesture(ch) {
  if (!ch) return;
  const s = active.get(ch);
  if (!s) return;
  if (s.prop) s.prop.removeFromParent();
  active.delete(ch);
}

export function applyCrimeAnimation(ch, dt) {
  if (!ch) return;
  const s = active.get(ch);
  if (!s) return;
  s.t += dt;
  if (s.t >= s.duration) {
    if (s.prop) s.prop.removeFromParent();
    active.delete(ch);
    return;
  }
  const B = ch.bones;
  if (!B) return;
  const t = s.t;
  const envelope = Math.sin(Math.min(1, t / s.duration) * Math.PI);
  const R_UA = B.Bip01_R_UpperArm, R_FA = B.Bip01_R_Forearm, L_UA = B.Bip01_L_UpperArm, L_FA = B.Bip01_L_Forearm;
  const spine = B.Bip01_Spine1, head = B.Bip01_Head;
  switch (s.kind) {
    case 'handshake':
    case 'offer':
    case 'give':
      rotateWorld(ch, R_UA, X, -(0.95 + Math.sin(t * 6) * .08) * envelope);
      rotateWorld(ch, R_FA, X, -0.35 * envelope);
      rotateWorld(ch, L_UA, X, -0.2 * envelope);
      if (s.kind === 'handshake') rotateWorld(ch, R_UA, Z, Math.sin(t * 8) * .08 * envelope);
      break;
    case 'receive':
    case 'money':
      rotateWorld(ch, R_UA, X, -0.75 * envelope);
      rotateWorld(ch, L_UA, X, -0.75 * envelope);
      rotateWorld(ch, R_FA, X, -0.7 * envelope);
      rotateWorld(ch, L_FA, X, -0.7 * envelope);
      break;
    case 'phone':
    case 'call':
      rotateWorld(ch, R_UA, X, -1.15 * envelope);
      rotateWorld(ch, R_UA, Z, -0.5 * envelope);
      rotateWorld(ch, R_FA, X, -1.55 * envelope);
      if (head) rotateWorld(ch, head, Z, Math.sin(t * 2.2) * .08 * envelope);
      break;
    case 'type':
    case 'work':
      rotateWorld(ch, R_UA, X, -0.85 * envelope);
      rotateWorld(ch, L_UA, X, -0.85 * envelope);
      rotateWorld(ch, R_FA, X, -(0.6 + Math.sin(t * 12) * .12) * envelope);
      rotateWorld(ch, L_FA, X, -(0.6 + Math.sin(t * 12 + 1.7) * .12) * envelope);
      break;
    case 'carry':
    case 'lift':
      rotateWorld(ch, R_UA, X, -0.7 * envelope);
      rotateWorld(ch, L_UA, X, -0.7 * envelope);
      rotateWorld(ch, R_FA, X, -0.9 * envelope);
      rotateWorld(ch, L_FA, X, -0.9 * envelope);
      if (spine) rotateWorld(ch, spine, X, 0.08 * envelope);
      break;
    case 'angry':
      rotateWorld(ch, R_UA, X, -1.3 * envelope);
      rotateWorld(ch, R_UA, Z, Math.sin(t * 11) * .35 * envelope);
      rotateWorld(ch, L_UA, Z, -Math.sin(t * 11) * .24 * envelope);
      if (spine) rotateWorld(ch, spine, Y, Math.sin(t * 9) * .1 * envelope);
      break;
    case 'nervous':
      rotateWorld(ch, R_UA, X, -0.6 * envelope);
      rotateWorld(ch, L_UA, X, -0.6 * envelope);
      rotateWorld(ch, R_FA, X, -(0.9 + Math.sin(t * 13) * .16) * envelope);
      rotateWorld(ch, L_FA, X, -(0.9 + Math.sin(t * 13 + 2) * .16) * envelope);
      if (head) rotateWorld(ch, head, Y, Math.sin(t * 3.4) * .28 * envelope);
      break;
    case 'nervous_walk':
      if (head) rotateWorld(ch, head, Y, Math.sin(t * 3.4) * .3 * envelope);
      rotateWorld(ch, R_UA, X, -0.25 * envelope);
      rotateWorld(ch, L_UA, X, -0.25 * envelope);
      break;
    default:
      break;
  }
}

export function isCrimeAnimating(ch) { return active.has(ch); }
