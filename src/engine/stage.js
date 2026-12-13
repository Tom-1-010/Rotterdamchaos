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
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.0;
container.appendChild(renderer.domElement);

export const scene=new THREE.Scene();
scene.fog=new THREE.Fog(0xc4ccd0,60,330);
// Omgevingslicht (IBL): PMREM van een procedurale equirect-lucht. Geeft auto's, glas
// en metaal echte reflecties en tilt de platte schaduwpartijen van de stad op.
{
  const c=document.createElement('canvas');c.width=1024;c.height=512;
  const x=c.getContext('2d');
  // Nederlandse bewolkte lucht: koel grijsblauw zenit, lichte horizon, donkere grond.
  const g=x.createLinearGradient(0,0,0,512);
  g.addColorStop(0,'#8d9cab');g.addColorStop(.35,'#b9c3cb');g.addColorStop(.49,'#e4e7e8');g.addColorStop(.52,'#9a9894');g.addColorStop(.62,'#6b6a66');g.addColorStop(1,'#3e3d3b');
  x.fillStyle=g;x.fillRect(0,0,1024,512);
  // zachte wolkenbanden + diffuse zonplek achter de bewolking
  for(let i=0;i<90;i++){x.fillStyle=`rgba(${randInt(200,245)},${randInt(205,245)},${randInt(210,248)},${rand(.05,.16)})`;x.beginPath();x.ellipse(rand(1024),rand(40,240),rand(40,160),rand(8,30),0,0,7);x.fill();}
  const sg=x.createRadialGradient(300,170,4,300,170,170);
  sg.addColorStop(0,'rgba(255,250,238,.85)');sg.addColorStop(1,'rgba(255,250,238,0)');
  x.fillStyle=sg;x.fillRect(100,0,400,340);
  const envTex=new THREE.CanvasTexture(c);
  envTex.mapping=THREE.EquirectangularReflectionMapping;
  envTex.colorSpace=THREE.SRGBColorSpace;
  const pmrem=new THREE.PMREMGenerator(renderer);
  scene.environment=pmrem.fromEquirectangular(envTex).texture;
  envTex.dispose();pmrem.dispose();
}
export const camera=new THREE.PerspectiveCamera(62,innerWidth/innerHeight,.1,4000);
camera.position.set(-140,46,250);

export const hemi=new THREE.HemisphereLight(0xe0ebfa,0xb5ab9d,.85);scene.add(hemi);
export const sunLight=new THREE.DirectionalLight(0xffb37a,1.6);
sunLight.castShadow=true;
sunLight.shadow.mapSize.set(2048,2048);
sunLight.shadow.camera.left=-66;sunLight.shadow.camera.right=66;
sunLight.shadow.camera.top=66;sunLight.shadow.camera.bottom=-66;
sunLight.shadow.camera.near=10;sunLight.shadow.camera.far=650;
sunLight.shadow.bias=-0.00025;
sunLight.shadow.normalBias=.075;
sunLight.shadow.radius=5;sunLight.shadow.blurSamples=12;
scene.add(sunLight);scene.add(sunLight.target);
export const amb=new THREE.AmbientLight(0xfff4df,.35);scene.add(amb);
// Eén gedeelde koplamp-spot voor de spelerwagen (een SpotLight per voertuig = 60+ lampen:
// elke pixel rekent dan 60+ lampen door en spawnen/despawnen triggert shader-hercompilatie = vastloper)
export const headSpot=new THREE.SpotLight(0xffe9b8,0,55,.62,.55,1.2);
scene.add(headSpot);scene.add(headSpot.target);

// Procedurale bewolkte hemel: verloop + fbm-wolkendek dat langzaam overdrijft.
export const skyMat=new THREE.ShaderMaterial({
  side:THREE.BackSide,depthWrite:false,fog:false,
  uniforms:{top:{value:new THREE.Color(0x8ea3b5)},bottom:{value:new THREE.Color(0xdfe5e8)},sunDir:{value:new THREE.Vector3(0,1,0)},sunCol:{value:new THREE.Color(0xfff2dc)},
    time:{value:0},cover:{value:.62},cloudCol:{value:new THREE.Color(0xf2f3f3)},cloudDark:{value:new THREE.Color(0x8f979e)}},
  vertexShader:'varying vec3 vW;void main(){vW=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w;}',
  fragmentShader:`uniform vec3 top;uniform vec3 bottom;uniform vec3 sunDir;uniform vec3 sunCol;uniform float time;uniform float cover;uniform vec3 cloudCol;uniform vec3 cloudDark;varying vec3 vW;
  float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
  float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<6;i++){v+=a*vn(p);p=m*p;a*=.5;}return v;}
  void main(){vec3 d=normalize(vW);float hh=max(d.y,0.);
    vec3 c=mix(bottom,top,pow(clamp(hh*1.4,0.,1.),.7));
    vec3 sd3=normalize(sunDir);float sd=max(dot(d,sd3),0.);
    if(d.y>-.02){
      vec2 uv=d.xz/(d.y+.12)*1.1+vec2(time*.004,time*.0016);
      float n=fbm(uv);float n2=fbm(uv*2.3+vec2(4.1,1.7)-time*.002);
      float dens=smoothstep(1.-cover-.08,1.-cover+.32,n*.75+n2*.35);
      float shade=clamp(1.-(n2-.35)*1.1,0.,1.);
      vec3 cc=mix(cloudDark,cloudCol,shade*.8+.2);
      cc+=sunCol*pow(sd,6.)*.35*(1.-dens*.6);
      float fade=smoothstep(0.,.22,d.y);
      c=mix(c,cc,dens*fade*.96);
    }
    c+=sunCol*(pow(sd,900.)*1.2*(1.-cover*.8)+pow(sd,8.)*.12);
    c=mix(c,bottom,smoothstep(.12,0.,hh)*.75);
    if(d.y<0.)c=bottom*.95;
    float r=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);c+=(r-.5)/400.;
    gl_FragColor=vec4(c*.66,1.); // ACES (x exposure/0.6) compenseren
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`
});
export const skyDome=new THREE.Mesh(new THREE.SphereGeometry(1700,24,14),skyMat);scene.add(skyDome);

// sterren
{
  const n=700,pos=new Float32Array(n*3);
  for(let i=0;i<n;i++){
    const th=rand(Math.PI*2),ph=Math.acos(rand(.02,1)),r=1500;
    pos[i*3]=r*Math.sin(ph)*Math.cos(th);pos[i*3+1]=r*Math.cos(ph);pos[i*3+2]=r*Math.sin(ph)*Math.sin(th);
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));
  var starMat=new THREE.PointsMaterial({color:0xffffff,size:2.2,sizeAttenuation:false,transparent:true,opacity:0,fog:false});
  const stars=new THREE.Points(g,starMat);stars.name='stars';scene.add(stars);scene.userData.starMat=starMat;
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

