// Weer: helder / bewolkt / regen. De toestand (pure functies, getest in test/unit/weather.test.js) stuurt licht, mist,
// kleurgrading (postfx), natte straten (realworld antiTile-shaders, gevels) en regenstrepen rond de camera.
import * as THREE from 'three';

export const WEATHER_KINDS = {
  helder: {overcast: 0, rain: 0},
  bewolkt: {overcast: 1, rain: 0},
  regen: {overcast: 1, rain: 1},
};

/** Eén tijdstap van de weertoestand naar het doel (`s.kind`). dt in seconden speltijd. Puur. */
export function stepWeather(s, dt, instant = false) {
  const T = WEATHER_KINDS[s.kind] || WEATHER_KINDS.helder;
  const go = (v, t, rate) => instant ? t : v + Math.max(-rate * dt, Math.min(rate * dt, t - v));
  s.overcast = go(s.overcast, T.overcast, 1 / 40);
  s.rain = go(s.rain, T.rain, 1 / 25);
  // straten worden nat als het regent en drogen langzaam op
  s.wet = instant ? T.rain : Math.max(0, Math.min(1, s.wet + (s.rain > .3 ? dt / 50 * s.rain : -dt / 260)));
  return s;
}

/** Volgende weertype (Hollands: vaak bewolkt, soms regen). r = willekeurig getal 0..1. Puur. */
export function nextWeather(cur, r) {
  if (cur === 'regen') return r < .7 ? 'bewolkt' : 'helder';
  if (cur === 'bewolkt') return r < .4 ? 'regen' : r < .75 ? 'helder' : 'bewolkt';
  return r < .55 ? 'bewolkt' : r < .7 ? 'regen' : 'helder';
}

/** Lichtaanpassing door bewolking/regen bovenop de dagcyclus. Puur. */
export function weatherLight(s) {
  const o = s.overcast, r = s.rain;
  return {sun: 1 - .72 * o, hemi: 1 + .35 * o, fogNear: 1 - .45 * o - .2 * r, fogFar: 1 - .5 * o - .3 * r, skyGrey: .7 * o, skyDark: .25 * o + .15 * r};
}

/* ---------------- regenstrepen ---------------- */
const RAIN_VERT = /* glsl */`
attribute float aEnd;uniform float uTime;uniform vec3 uCam;uniform vec3 uBox;uniform vec2 uWind;varying float vA;
void main(){
  vec3 p=position;
  float sp=11.+fract(p.x*13.7)*3.;
  p.y-=uTime*sp;p.xz+=uWind*uTime;
  p=mod(p-uCam+uBox*.5,uBox)-uBox*.5+uCam;
  vec3 vel=normalize(vec3(uWind.x,-sp,uWind.y));
  p+=vel*aEnd*.55;
  vA=1.-aEnd*.7;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
const RAIN_FRAG = /* glsl */`
uniform float uAmount;uniform vec3 uColor;varying float vA;
void main(){gl_FragColor=vec4(uColor,.32*uAmount*vA);}`;

export function createRain(scene, count = 5000) {
  const box = new THREE.Vector3(46, 26, 46);
  const pos = new Float32Array(count * 6), end = new Float32Array(count * 2);
  let a = 12345;
  const rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  for (let i = 0; i < count; i++) {
    const x = rnd() * box.x, y = rnd() * box.y, z = rnd() * box.z;
    pos.set([x, y, z, x, y, z], i * 6); end[i * 2] = 0; end[i * 2 + 1] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const u = {uTime: {value: 0}, uCam: {value: new THREE.Vector3()}, uBox: {value: box}, uWind: {value: new THREE.Vector2(1.2, .6)},
    uAmount: {value: 0}, uColor: {value: new THREE.Color(.75, .78, .82)}};
  const m = new THREE.ShaderMaterial({uniforms: u, vertexShader: RAIN_VERT, fragmentShader: RAIN_FRAG, transparent: true, depthWrite: false, fog: false});
  const lines = new THREE.LineSegments(g, m);
  lines.frustumCulled = false; lines.renderOrder = 5; lines.visible = false; lines.name = 'regen';
  scene.add(lines);
  return {
    lines,
    update(cam, t, amount, night = 0) {
      lines.visible = amount > .02;
      if (!lines.visible) return;
      u.uTime.value = t % 1000; u.uCam.value.copy(cam); u.uAmount.value = amount;
      u.uColor.value.setRGB(.75 - .45 * night, .78 - .45 * night, .82 - .42 * night);
    },
  };
}
