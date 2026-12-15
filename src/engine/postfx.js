import * as THREE from 'three';
import {UnrealBloomPass} from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js';

/* Nabewerking ("GTA-look"): de scène wordt in een lineaire HDR-rendertarget (half float, MSAA) getekend; daarna
   bloom op de heldere delen (lampen, verlichte ramen, zon op glas) en één eindpass met ACES-tonemapping, kleurgrading
   (split-toning, contrast, verzadiging), vignet en filmkorrel. Zonder nabewerking (profiel low) tekent de game zoals
   voorheen rechtstreeks naar het scherm.
   De hemelkoepel schrijft alpha 0 en is al weergaveklaar: de eindpass slaat de tonemapping daar over (zie stage.js). */

const FINAL_FRAG = /* glsl */`
uniform sampler2D tDiffuse;uniform float exposure;uniform float time;
uniform vec3 lift;uniform vec3 gamma;uniform vec3 gain;uniform float saturation;uniform float contrast;
uniform vec3 shadowTint;uniform vec3 highTint;uniform float vignette;uniform float grain;uniform vec2 res;
varying vec2 vUv;
vec3 RRTAndODTFit(vec3 v){vec3 a=v*(v+.0245786)-.000090537;vec3 b=v*(.983729*v+.4329510)+.238081;return a/b;}
vec3 aces(vec3 c){
  const mat3 I=mat3(vec3(.59719,.07600,.02840),vec3(.35458,.90834,.13383),vec3(.04823,.01566,.83777));
  const mat3 O=mat3(vec3(1.60475,-.10208,-.00327),vec3(-.53108,1.10813,-.07276),vec3(-.07367,-.00605,1.07602));
  c*=exposure/.6;c=I*c;c=RRTAndODTFit(c);c=O*c;return clamp(c,0.,1.);}
vec3 toSRGB(vec3 c){return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
void main(){
  vec4 s=texture2D(tDiffuse,vUv);
  if(any(isnan(s.rgb)))s.rgb=vec3(0.); // NaN-pixel (zie bloom) niet doorgeven
  s.rgb=min(s.rgb,vec3(1e4));
  vec3 tm=toSRGB(aces(max(s.rgb,0.)));
  // hemel (alpha 0) is al weergaveklaar; half-transparante deeltjes ervoor mengen mee
  vec3 c=mix(clamp(s.rgb,0.,1.),tm,clamp(s.a,0.,1.));
  // lift / gamma / gain
  c=clamp(c*gain+lift*(1.-c),0.,1.);c=pow(c,1./gamma);
  // split-toning: koele schaduwen, warme hoge tonen
  float l=dot(c,vec3(.2126,.7152,.0722));
  c+=shadowTint*(1.-smoothstep(0.,.55,l))*.5+highTint*smoothstep(.45,1.,l)*.5;
  // contrast rond middengrijs en verzadiging
  c=(c-.5)*contrast+.5;
  l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,saturation);
  // vignet
  vec2 d=(vUv-.5)*vec2(res.x/res.y,1.);c*=1.-vignette*smoothstep(.35,1.05,length(d));
  // filmkorrel + dither (voorkomt banding in de lucht)
  float n=fract(sin(dot(vUv*res+time*61.,vec2(12.9898,78.233)))*43758.5453);
  c+=(n-.5)*(grain+1./255.);
  gl_FragColor=vec4(clamp(c,0.,1.),1.);
}`;
const VERT = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';

/** Kleurgrading per situatie. `night` 0..1, `golden` 0..1 (zonsopkomst/-ondergang), `wet` 0..1 (regen). Puur. */
export function gradeFor({night = 0, golden = 0, wet = 0, overcast = 0} = {}) {
  const L = (a, b, t) => a + (b - a) * t;
  const day = {sat: 1.12, con: 1.07, sh: [-.012, .004, .02], hi: [.03, .016, -.012], lift: [.008, .01, .014], gain: [1.02, 1.0, .97], gam: [1, 1, 1], vig: .26};
  const gold = {sat: 1.18, con: 1.1, sh: [-.02, -.004, .03], hi: [.07, .03, -.03], lift: [.012, .008, .012], gain: [1.06, .99, .9], gam: [1.02, 1, .97], vig: .32};
  const nite = {sat: .96, con: 1.12, sh: [-.02, .006, .045], hi: [.05, .03, 0], lift: [.004, .008, .018], gain: [1, 1, 1.02], gam: [.97, 1, 1.04], vig: .4};
  const mixS = (A, B, t) => ({sat: L(A.sat, B.sat, t), con: L(A.con, B.con, t), vig: L(A.vig, B.vig, t),
    sh: A.sh.map((v, i) => L(v, B.sh[i], t)), hi: A.hi.map((v, i) => L(v, B.hi[i], t)), lift: A.lift.map((v, i) => L(v, B.lift[i], t)),
    gain: A.gain.map((v, i) => L(v, B.gain[i], t)), gam: A.gam.map((v, i) => L(v, B.gam[i], t))});
  let g = mixS(day, gold, Math.max(0, Math.min(1, golden)));
  g = mixS(g, nite, Math.max(0, Math.min(1, night)));
  // Hollandse bewolking/regen: minder verzadigd, koeler, iets platter
  const ow = Math.max(0, Math.min(1, Math.max(overcast * .6, wet)));
  g.sat *= 1 - .16 * ow; g.con *= 1 - .03 * ow;
  g.hi = g.hi.map((v, i) => v * (1 - ow) + [0, .006, .016][i] * ow);
  return g;
}

/** Bloominstellingen: overdag alleen echt heldere delen, 's nachts lampen en ramen. Puur. */
export function bloomFor(night = 0, wet = 0) {
  const n = Math.max(0, Math.min(1, night));
  return {threshold: 2.4 - 1.75 * n, strength: .16 + .5 * n + .12 * wet, radius: .45 + .2 * n};
}

export function createPostFX(renderer) {
  const gl2 = renderer.capabilities.isWebGL2;
  const size = new THREE.Vector2();
  const rt = new THREE.WebGLRenderTarget(4, 4, {type: THREE.HalfFloatType, depthBuffer: true, samples: gl2 ? 4 : 0});
  rt.texture.name = 'postfx.scene';
  let bloom = null;
  const finalMat = new THREE.ShaderMaterial({
    uniforms: {tDiffuse: {value: rt.texture}, exposure: {value: 1}, time: {value: 0}, res: {value: new THREE.Vector2(4, 4)},
      lift: {value: new THREE.Vector3()}, gamma: {value: new THREE.Vector3(1, 1, 1)}, gain: {value: new THREE.Vector3(1, 1, 1)},
      saturation: {value: 1}, contrast: {value: 1}, shadowTint: {value: new THREE.Vector3()}, highTint: {value: new THREE.Vector3()},
      vignette: {value: .25}, grain: {value: .012}},
    vertexShader: VERT, fragmentShader: FINAL_FRAG, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const quad = new FullScreenQuad(finalMat);
  const fx = {
    enabled: true, bloomOn: true, samples: rt.samples, grade: gradeFor(), bloomCfg: bloomFor(0),
    stats: {calls: 0, triangles: 0, post: 0},
    /** kwaliteit per profiel: low = uit, medium = grading zonder bloom, high/ultra = alles */
    setQuality(profile) {
      fx.enabled = profile !== 'low';
      fx.bloomOn = profile === 'high' || profile === 'ultra';
      rt.samples = gl2 ? (profile === 'medium' ? 2 : 4) : 0; fx.samples = rt.samples;
      if (rt.width > 4) { rt.dispose(); }
    },
    setLook({night = 0, golden = 0, wet = 0, overcast = 0} = {}) {
      const g = gradeFor({night, golden, wet, overcast}), u = finalMat.uniforms;
      fx.grade = g;
      u.saturation.value = g.sat; u.contrast.value = g.con; u.vignette.value = g.vig;
      u.shadowTint.value.fromArray(g.sh); u.highTint.value.fromArray(g.hi); u.lift.value.fromArray(g.lift);
      u.gain.value.fromArray(g.gain); u.gamma.value.fromArray(g.gam);
      fx.bloomCfg = bloomFor(night, wet);
      if (bloom) { bloom.threshold = fx.bloomCfg.threshold; bloom.strength = fx.bloomCfg.strength; bloom.radius = fx.bloomCfg.radius; }
    },
    render(scene, camera, t = 0) {
      if (!fx.enabled) { renderer.render(scene, camera); return; }
      renderer.getDrawingBufferSize(size);
      if (rt.width !== size.x || rt.height !== size.y) {
        rt.setSize(size.x, size.y); finalMat.uniforms.res.value.copy(size);
        if (bloom) bloom.setSize(Math.round(size.x / 2), Math.round(size.y / 2));
      }
      if (fx.bloomOn && !bloom) {
        bloom = new UnrealBloomPass(new THREE.Vector2(Math.round(size.x / 2), Math.round(size.y / 2)), fx.bloomCfg.strength, fx.bloomCfg.radius, fx.bloomCfg.threshold);
        // alleen kleur optellen; alpha (hemelmasker) ongemoeid laten
        // HDR-uitschieters (zon op glas/water) overlopen in HalfFloat naar Inf; Inf × 0 in de blur = NaN, en dat
        // wordt additief over het hele beeld gesmeerd (zwart scherm). Invoer van de bloom daarom saneren en begrenzen.
        const hp = bloom.materialHighPassFilter;
        hp.fragmentShader = hp.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );',
          'vec4 texel = texture2D( tDiffuse, vUv ); texel.rgb = any(isnan(texel.rgb)) ? vec3(0.) : min(texel.rgb, vec3(48.));');
        hp.needsUpdate = true;
        const m = bloom.blendMaterial;
        m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation;
        m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor;
        m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; m.needsUpdate = true;
      }
      const info = renderer.info, auto = info.autoReset;
      info.autoReset = false; info.reset();
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      // statistieken van de scène zelf bewaren (drawcall-budgetten gaan over de wereld, niet over de nabewerking)
      const calls = info.render.calls, tris = info.render.triangles;
      if (fx.bloomOn && bloom) bloom.render(renderer, null, rt, 0, false);
      renderer.setRenderTarget(null);
      const u = finalMat.uniforms;
      u.exposure.value = renderer.toneMappingExposure; u.time.value = t % 100;
      quad.render(renderer);
      fx.stats.post = info.render.calls - calls; fx.stats.calls = calls; fx.stats.triangles = tris;
      info.render.calls = calls; info.render.triangles = tris;
      info.autoReset = auto;
    },
    dispose() { rt.dispose(); finalMat.dispose(); quad.dispose(); bloom?.dispose(); },
  };
  fx.setLook({});
  return fx;
}
