// Studio-preview van de voertuigmodellen (ontwikkeltool): npx vite → /tools/preview/vehicles.html
import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {makeVehicleModel} from '../../src/game/vehicles.js';
const q = new URLSearchParams(location.search);
const r = new THREE.WebGLRenderer({antialias: true}); r.setSize(innerWidth, innerHeight); r.toneMapping = THREE.ACESFilmicToneMapping;
r.outputColorSpace = THREE.SRGBColorSpace; r.shadowMap.enabled = true; document.body.appendChild(r.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9aa4ad);
scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), .04).texture;
const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(6, 10, 4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, {left: -14, right: 14, top: 14, bottom: -14}); scene.add(sun); scene.add(new THREE.HemisphereLight(0xdde6ee, 0x555048, .5));
const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({color: 0x3a3c3f, roughness: .9})); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const types = (q.get('types') || 'compact,hatch,sedan,estate,suv,taxi,sports,van,police,truck,bus').split(',');
const cols = [0x2b4d78, 0x8f2a24, 0xd9dadb, 0x1b1d21, 0x5d6166, 0x2f4a3c, 0x16181b, 0xa7472c, 0xeef0f0, 0xe8eaec, 0];
let x = 0;
types.forEach((t, i) => {
  const m = makeVehicleModel(t === 'police' ? 'estate' : t, cols[i % cols.length], {police: t === 'police'});
  if (types.length <= 2) m.position.set(i * 4.2, 0, 0); else m.position.set((i % 4) * 4 - 6, 0, Math.floor(i / 4) * -9 + 4); m.rotation.y = +(q.get('yaw') || .6);
  m.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(m);
});
const cam = new THREE.PerspectiveCamera(+(q.get('fov') || 35), innerWidth / innerHeight, .1, 200);
const c = (q.get('cam') || '9,5,13').split(',').map(Number), l = (q.get('look') || '0,.6,-3').split(',').map(Number);
cam.position.set(...c); cam.lookAt(...l);
r.render(scene, cam); window.__ready = true;
