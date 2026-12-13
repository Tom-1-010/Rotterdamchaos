// Studio-preview van fietsers en de tram (ontwikkeltool): npx vite → /tools/preview/cyclist.html
import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {loadPeople, makeRealPerson} from '../../src/game/people.js';
import {makeBicycle, poseCyclist, BIKE} from '../../src/game/cyclists.js';
import {previewTram} from '../../src/world/trams.js';
const q = new URLSearchParams(location.search);
const r = new THREE.WebGLRenderer({antialias: true}); r.setSize(innerWidth, innerHeight); r.toneMapping = THREE.ACESFilmicToneMapping;
r.outputColorSpace = THREE.SRGBColorSpace; r.shadowMap.enabled = true; document.body.appendChild(r.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9aa4ad);
scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), .04).texture;
const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(6, 10, 4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, {left: -20, right: 20, top: 20, bottom: -20}); scene.add(sun); scene.add(new THREE.HemisphereLight(0xdde6ee, 0x555048, .5));
const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({color: 0x3a3c3f, roughness: .9})); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
await loadPeople();
const kinds = ['male', 'female', 'male'];
const riders = [];
kinds.forEach((k, i) => {
  const bike = makeBicycle(); bike.position.set(i * 1.6 - 1.6, 0, 0); bike.rotation.y = +(q.get('yaw') || 1.2); scene.add(bike);
  const ch = makeRealPerson(k);
  ch.actions.idle.stop(); ch.actions.sit.play(); ch.current = ch.actions.sit;
  const sx = +(q.get('sy') || .45), sz = +(q.get('sz') || -.32);
  ch.group.position.set(0, sx, sz); bike.add(ch.group);
  riders.push({ch, ph: i * 2});
});
if (q.get('tram')) { const t = previewTram(); t.position.set(0, 0, -8); t.rotation.y = +(q.get('tyaw') || .9); scene.add(t); }
for (const rd of riders) { rd.ch.mixer.update(.5); if (!q.get("nopose")) poseCyclist(rd.ch, rd.ph); }
const cam = new THREE.PerspectiveCamera(+(q.get('fov') || 35), innerWidth / innerHeight, .1, 300);
const c = (q.get('cam') || '4,1.8,5').split(',').map(Number), l = (q.get('look') || '0,.8,0').split(',').map(Number);
cam.position.set(...c); cam.lookAt(...l);
r.render(scene, cam); window.__ready = true;
