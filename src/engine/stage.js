import * as THREE from 'three';
import {rand,randInt} from './math.js';
import {$} from './dom.js';

/* Renderer, scene, camera, licht en hemel. Eén gedeelde instantie per pagina. */
export const container=$('game');
export const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,innerWidth<820?1.5:2));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
// Schaduwmap niet elk frame opnieuw renderen: de hoofdlus zet needsUpdate om de andere frame
// (en altijd bij vaste tijdstappen/tests), wat de schaduwpas op echte GPU's ongeveer halveert.
renderer.shadowMap.autoUpdate=false;
renderer.shadowMap.needsUpdate=true;
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.0;
container.appendChild(renderer.domElement);

export const scene=new THREE.Scene();
// Atmosferische nevel; kleur en afstand volgen de dagcyclus (HDRI-lucht + PMREM-omgeving komen uit realworld.js)
scene.fog=new THREE.Fog(0xc4d0da,220,2400);
export const camera=new THREE.PerspectiveCamera(60,innerWidth/innerHeight,.25,5200);
camera.position.set(-300,60,-300);

export const hemi=new THREE.HemisphereLight(0xdfe8f2,0x8a8478,.35);scene.add(hemi);
export const sunLight=new THREE.DirectionalLight(0xfff1de,2.6);
sunLight.castShadow=true;
export const SHADOW_R=innerWidth<820?70:105;
sunLight.shadow.mapSize.set(innerWidth<820?2048:4096,innerWidth<820?2048:4096);
sunLight.shadow.camera.left=-SHADOW_R;sunLight.shadow.camera.right=SHADOW_R;
sunLight.shadow.camera.top=SHADOW_R;sunLight.shadow.camera.bottom=-SHADOW_R;
sunLight.shadow.camera.near=20;sunLight.shadow.camera.far=1100;
sunLight.shadow.bias=-0.0002;
sunLight.shadow.normalBias=.05;
sunLight.shadow.radius=3;
scene.add(sunLight);scene.add(sunLight.target);
export const amb=new THREE.AmbientLight(0xfff4df,.05);scene.add(amb);
// Eén gedeelde koplamp-spot voor de spelerwagen (een SpotLight per voertuig = 60+ lampen:
// elke pixel rekent dan 60+ lampen door en spawnen/despawnen triggert shader-hercompilatie = vastloper)
export const headSpot=new THREE.SpotLight(0xffe9b8,0,55,.62,.55,1.2);
scene.add(headSpot);scene.add(headSpot.target);

// Hemelkoepel met de HDRI-foto (Poly Haven, CC0), getint voor ochtend/avond/nacht
export const skyMat=new THREE.ShaderMaterial({
  side:THREE.BackSide,depthWrite:false,fog:false,
  uniforms:{map:{value:null},tint:{value:new THREE.Color(1,1,1)},night:{value:0},nightTop:{value:new THREE.Color(0x070b18)},nightHor:{value:new THREE.Color(0x1b2640)},
    rot:{value:0},sunDir:{value:new THREE.Vector3(0,1,0)},sunCol:{value:new THREE.Color(0xffffff)},haze:{value:new THREE.Color(0xc4d0da)}},
  vertexShader:'varying vec3 vW;void main(){vW=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w*.99999;}',
  fragmentShader:`uniform sampler2D map;uniform vec3 tint;uniform float night;uniform vec3 nightTop;uniform vec3 nightHor;uniform float rot;uniform vec3 sunDir;uniform vec3 sunCol;uniform vec3 haze;varying vec3 vW;
  void main(){vec3 d=normalize(vW);float a=atan(d.z,d.x)+rot;vec2 uv=vec2(fract(a/6.2831853+.5),clamp(asin(clamp(d.y,-1.,1.))/3.14159265+.5,.002,.998));
  vec3 c=texture2D(map,uv).rgb*tint;
  float hz=1.-smoothstep(0.,.18,abs(d.y));c=mix(c,haze,hz*.55);
  if(d.y<0.)c=mix(c,haze*.9,smoothstep(0.,-.08,d.y));
  float sd=max(dot(d,normalize(sunDir)),0.);c+=sunCol*(pow(sd,900.)*6.+pow(sd,24.)*.12);
  vec3 nc=mix(nightHor,nightTop,pow(max(d.y,0.),.5));c=mix(c,nc,night);
  float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
  // alpha 0 = hemelmasker voor de nabewerking (postfx.js): daar geen tonemapping
  gl_FragColor=vec4(pow(c,vec3(1./2.2))+(n-.5)/255.,0.);}`
});
skyMat.toneMapped=false;
export const skyDome=new THREE.Mesh(new THREE.SphereGeometry(4000,48,24),skyMat);skyDome.frustumCulled=false;skyDome.renderOrder=-1;scene.add(skyDome);

// sterren
{
  const n=700,pos=new Float32Array(n*3);
  for(let i=0;i<n;i++){
    const th=rand(Math.PI*2),ph=Math.acos(rand(.02,1)),r=1500;
    pos[i*3]=r*Math.sin(ph)*Math.cos(th);pos[i*3+1]=r*Math.cos(ph);pos[i*3+2]=r*Math.sin(ph)*Math.sin(th);
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));
  var starMat=new THREE.PointsMaterial({color:0xffffff,size:2.2,sizeAttenuation:false,transparent:true,opacity:0,fog:false});
  const stars=new THREE.Points(g,starMat);stars.name='stars';skyDome.add(stars);scene.userData.starMat=starMat;
}
// zon- en maan-sprite
export function glowSprite(color,inner='rgba(255,255,255,1)'){
  const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');
  const g=x.createRadialGradient(64,64,2,64,64,62);
  g.addColorStop(0,inner);g.addColorStop(.25,color);g.addColorStop(1,'rgba(0,0,0,0)');
  x.fillStyle=g;x.fillRect(0,0,128,128);
  const t=new THREE.CanvasTexture(c);
  const m=new THREE.SpriteMaterial({map:t,transparent:true,depthWrite:false,fog:false});
  return new THREE.Sprite(m);
}
export const sunSprite=glowSprite('rgba(255,170,60,.9)');sunSprite.scale.set(340,340,1);scene.add(sunSprite);
export const moonSprite=glowSprite('rgba(190,210,255,.85)','rgba(255,255,255,1)');moonSprite.scale.set(130,130,1);scene.add(moonSprite);

