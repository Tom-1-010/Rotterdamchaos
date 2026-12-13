import {createInventory} from './game/inventory.js';
import {mountWheel} from './game/wheel.js';
import {buildShoppingStreet,showAwnings,addShoppers,shopperDirection,start} from './world/shopping-street.js';
import {resetFollow,followDistance} from './game/follow-camera.js';
import {initRotterdam,buildRotterdam,updateRotterdam,ROTTERDAM_RESERVED,makeGlassTower} from './world/rotterdam.js';
import {PEOPLE,loadPeople,makeRealPerson,updatePerson,playGesture} from './game/people.js';
import {EffectComposer} from 'three/examples/jsm/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/examples/jsm/postprocessing/RenderPass.js';
import {GTAOPass} from 'three/examples/jsm/postprocessing/GTAOPass.js';
import {OutputPass} from 'three/examples/jsm/postprocessing/OutputPass.js';
import {initTrafficLights,addTrafficLightJunction,getSignal,updateTrafficLights,TL} from './world/trafficlights.js';
import {initDetails,addGroundAO,addBuildingFacades,addSidewalkKit,addStreetLamp,addTrafficSign,addTree,addHedge,finishDetails,updateDetails,detailStats} from './world/details.js';
import * as THREE from 'three';
import {mergeGeometries,toCreasedNormals} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/* ================= UTILS ================= */
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const rand=(a=1,b)=> b===undefined ? Math.random()*a : a+Math.random()*(b-a);
const randInt=(a,b)=>Math.floor(rand(a,b+1));
const choice=arr=>arr[Math.floor(Math.random()*arr.length)];
const dist2d=(ax,az,bx,bz)=>Math.hypot(ax-bx,az-bz);
function angleDiff(a,b){let d=(b-a)%(Math.PI*2);if(d>Math.PI)d-=Math.PI*2;if(d<-Math.PI)d+=Math.PI*2;return d;}
function angleLerp(a,b,t){return a+angleDiff(a,b)*clamp(t,0,1);}
function smoothstep(a,b,x){const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);}
const $=id=>document.getElementById(id);
const pad=(n,l=2)=>String(Math.floor(Math.abs(n))).padStart(l,'0');

/* ================= AUDIO (alles gesynthetiseerd) ================= */
const AudioSys={
  ctx:null,master:null,musicGain:null,noiseBuf:null,engineOsc:null,engineGain:null,engineFilter:null,
  sirenOsc:null,sirenGain:null,radio:1,step:0,nextTime:0,timer:null,
  stations:[
    {name:'RADIO UIT',tempo:104},
    {name:'MSK SYNTHWAVE 85.5',tempo:102,roots:[110,87.31,98,130.81],wave:'sawtooth',bass:'square',kick:true},
    {name:'HAVEN FM 99.5',tempo:112,roots:[130.81,98,110,87.31],wave:'triangle',bass:'square',kick:true,funk:true}
  ],
  init(){
    if(this.ctx) return;
    try{
      this.ctx=new (window.AudioContext||window.webkitAudioContext)();
      this.master=this.ctx.createGain();this.master.gain.value=.55;this.master.connect(this.ctx.destination);
      this.musicGain=this.ctx.createGain();this.musicGain.gain.value=.5;this.musicGain.connect(this.master);
      const len=this.ctx.sampleRate*1.2;this.noiseBuf=this.ctx.createBuffer(1,len,this.ctx.sampleRate);
      const d=this.noiseBuf.getChannelData(0);for(let i=0;i<len;i++)d[i]=Math.random()*2-1;
      // motor
      this.engineOsc=this.ctx.createOscillator();this.engineOsc.type='sawtooth';this.engineOsc.frequency.value=55;
      this.engineFilter=this.ctx.createBiquadFilter();this.engineFilter.type='lowpass';this.engineFilter.frequency.value=320;
      this.engineGain=this.ctx.createGain();this.engineGain.gain.value=0;
      this.engineOsc.connect(this.engineFilter).connect(this.engineGain).connect(this.master);this.engineOsc.start();
      // sirene
      this.sirenOsc=this.ctx.createOscillator();this.sirenOsc.type='triangle';this.sirenOsc.frequency.value=800;
      this.sirenGain=this.ctx.createGain();this.sirenGain.gain.value=0;
      this.sirenOsc.connect(this.sirenGain).connect(this.master);this.sirenOsc.start();
      this.nextTime=this.ctx.currentTime+.1;
      this.timer=setInterval(()=>this.schedule(),80);
    }catch(e){console.warn('Audio niet beschikbaar',e);}
  },
  resume(){ if(this.ctx&&this.ctx.state==='suspended')this.ctx.resume(); },
  freq(root,semi){return root*Math.pow(2,semi/12);},
  schedule(){
    if(!this.ctx)return;
    const st=this.stations[this.radio];
    if(this.radio===0||!st.roots){this.nextTime=Math.max(this.nextTime,this.ctx.currentTime+.05);return;}
    const spb=60/st.tempo/4; // 16de noot
    // na een lange pauze/tabswitch niet honderden noten in één keer inplannen (vastloper)
    if(this.nextTime<this.ctx.currentTime-.25)this.nextTime=this.ctx.currentTime+.05;
    let guard=0;
    while(this.nextTime<this.ctx.currentTime+.18&&guard++<24){
      this.playStep(this.step,this.nextTime,st,spb);
      this.step=(this.step+1)%64;this.nextTime+=spb;
    }
  },
  playStep(step,t,st,spb){
    const bar=Math.floor(step/16),s16=step%16,root=st.roots[bar%st.roots.length];
    const ctx=this.ctx,out=this.musicGain;
    // kick
    if(st.kick&&(s16%4===0)){
      const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';
      o.frequency.setValueAtTime(130,t);o.frequency.exponentialRampToValueAtTime(38,t+.11);
      g.gain.setValueAtTime(.8,t);g.gain.exponentialRampToValueAtTime(.001,t+.13);
      o.connect(g).connect(out);o.start(t);o.stop(t+.14);
    }
    // hat
    if(s16%4===2){
      const src=ctx.createBufferSource();src.buffer=this.noiseBuf;
      const f=ctx.createBiquadFilter();f.type='highpass';f.frequency.value=6500;
      const g=ctx.createGain();g.gain.setValueAtTime(.14,t);g.gain.exponentialRampToValueAtTime(.001,t+.05);
      src.connect(f).connect(g).connect(out);src.start(t);src.stop(t+.06);
    }
    // bas (8sten)
    if(s16%2===0){
      const pat=[0,0,12,0,0,7,0,10];const semi=pat[Math.floor(s16/2)%8];
      const o=ctx.createOscillator(),g=ctx.createGain(),f=ctx.createBiquadFilter();
      o.type=st.bass;o.frequency.value=this.freq(root,semi);
      f.type='lowpass';f.frequency.value=st.funk?900:520;
      g.gain.setValueAtTime(.26,t);g.gain.exponentialRampToValueAtTime(.01,t+spb*1.8);
      o.connect(f).connect(g).connect(g);g.connect(out);o.start(t);o.stop(t+spb*2);
    }
    // pad aan het begin van de maat
    if(s16===0){
      const chord=[0,3,7,12];
      chord.forEach(semi=>{
        const o=ctx.createOscillator(),g=ctx.createGain(),f=ctx.createBiquadFilter();
        o.type=st.wave;o.frequency.value=this.freq(root*2,semi);o.detune.value=rand(-6,6);
        f.type='lowpass';f.frequency.value=st.funk?1600:1100;
        const dur=spb*16;
        g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(.055,t+.4);
        g.gain.setValueAtTime(.055,t+dur-.4);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
        o.connect(f).connect(g);g.connect(out);o.start(t);o.stop(t+dur+.05);
      });
    }
    // sparkle-melodie op 16den
    const scale=[0,3,5,7,10,12,15];
    if(s16%2===1&&Math.random()<.55){
      const semi=choice(scale)+12;
      const o=ctx.createOscillator(),g=ctx.createGain();
      o.type=st.funk?'square':'sawtooth';o.frequency.value=this.freq(root*2,semi);
      const f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=2400;
      g.gain.setValueAtTime(.06,t);g.gain.exponentialRampToValueAtTime(.001,t+.22);
      o.connect(f).connect(g);g.connect(out);o.start(t);o.stop(t+.25);
    }
  },
  beep(freq,dur=.12,type='square',vol=.15){
    if(!this.ctx)return;const t=this.ctx.currentTime;
    const o=this.ctx.createOscillator(),g=this.ctx.createGain();o.type=type;o.frequency.value=freq;
    g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.001,t+dur);
    o.connect(g).connect(this.master);o.start(t);o.stop(t+dur+.02);
  },
  noiseHit(dur=.18,vol=.3,freq=1200){
    if(!this.ctx)return;const t=this.ctx.currentTime;
    const s=this.ctx.createBufferSource();s.buffer=this.noiseBuf;s.loop=true;
    const f=this.ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=freq;
    const g=this.ctx.createGain();g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.001,t+dur);
    s.connect(f).connect(g).connect(this.master);s.start(t);s.stop(t+dur+.02);
  },
  cash(){this.beep(880,.09,'square',.12);setTimeout(()=>this.beep(1320,.16,'square',.12),70);},
  pickup(){this.beep(660,.1,'triangle',.2);setTimeout(()=>this.beep(990,.18,'triangle',.2),80);},
  punch(){this.noiseHit(.09,.35,700);},
  crash(intensity=1){this.noiseHit(.25,.4*intensity,900);this.beep(70,.2,'sine',.3*intensity);},
  door(){this.noiseHit(.07,.25,500);this.beep(160,.08,'sine',.2);},
  horn(){this.beep(370,.32,'sawtooth',.12);this.beep(440,.32,'sawtooth',.12);},
  missionDone(){[523,659,784,1046].forEach((f,i)=>setTimeout(()=>this.beep(f,.22,'square',.13),i*110));},
  missionFail(){[392,330,262,196].forEach((f,i)=>setTimeout(()=>this.beep(f,.25,'sawtooth',.1),i*130));},
  explosion(){this.noiseHit(.8,.7,420);this.beep(48,.7,'sine',.6);},
  trainHorn(){if(!this.ctx)return;const t=this.ctx.currentTime;[311,370].forEach(f=>{const o=this.ctx.createOscillator(),g=this.ctx.createGain();o.type='sawtooth';o.frequency.value=f;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.09,t+.15);g.gain.setValueAtTime(.09,t+1.1);g.gain.exponentialRampToValueAtTime(.0001,t+1.5);o.connect(g).connect(this.master);o.start(t);o.stop(t+1.6);});},
  setEngine(speed,maxSpeed,active){
    if(!this.ctx||!this.engineGain)return;
    const target=active? .05+Math.abs(speed)/Math.max(1,maxSpeed)*.09 : 0;
    this.engineGain.gain.setTargetAtTime(target,this.ctx.currentTime,.08);
    this.engineOsc.frequency.setTargetAtTime(48+Math.abs(speed)*3.4,this.ctx.currentTime,.06);
    this.engineFilter.frequency.setTargetAtTime(240+Math.abs(speed)*9,this.ctx.currentTime,.1);
  },
  setSiren(vol){
    if(!this.ctx||!this.sirenGain)return;
    this.sirenGain.gain.setTargetAtTime(clamp(vol,0,.16),this.ctx.currentTime,.15);
    this.sirenOsc.frequency.setTargetAtTime(700+Math.sin(performance.now()*.006)*180,this.ctx.currentTime,.05);
  },
  cycleRadio(){
    this.radio=(this.radio+1)%this.stations.length;
    this.step=0;if(this.ctx)this.nextTime=this.ctx.currentTime+.06;
    return this.stations[this.radio].name;
  }
};

/* ================= RENDERER / SCENE ================= */
const container=$('game');
const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,innerWidth<820?1.5:2));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.0;
container.appendChild(renderer.domElement);

const scene=new THREE.Scene();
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
const camera=new THREE.PerspectiveCamera(62,innerWidth/innerHeight,.1,4000);
camera.position.set(-140,46,250);

const hemi=new THREE.HemisphereLight(0xe0ebfa,0xb5ab9d,.85);scene.add(hemi);
const sunLight=new THREE.DirectionalLight(0xffb37a,1.6);
sunLight.castShadow=true;
sunLight.shadow.mapSize.set(2048,2048);
sunLight.shadow.camera.left=-66;sunLight.shadow.camera.right=66;
sunLight.shadow.camera.top=66;sunLight.shadow.camera.bottom=-66;
sunLight.shadow.camera.near=10;sunLight.shadow.camera.far=650;
sunLight.shadow.bias=-0.00025;
sunLight.shadow.normalBias=.075;
sunLight.shadow.radius=5;sunLight.shadow.blurSamples=12;
scene.add(sunLight);scene.add(sunLight.target);
const amb=new THREE.AmbientLight(0xfff4df,.35);scene.add(amb);
// Eén gedeelde koplamp-spot voor de spelerwagen (een SpotLight per voertuig = 60+ lampen:
// elke pixel rekent dan 60+ lampen door en spawnen/despawnen triggert shader-hercompilatie = vastloper)
const headSpot=new THREE.SpotLight(0xffe9b8,0,55,.62,.55,1.2);
scene.add(headSpot);scene.add(headSpot.target);

// Procedurale bewolkte hemel: verloop + fbm-wolkendek dat langzaam overdrijft.
const skyMat=new THREE.ShaderMaterial({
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
const skyDome=new THREE.Mesh(new THREE.SphereGeometry(1700,24,14),skyMat);scene.add(skyDome);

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
function glowSprite(color,inner='rgba(255,255,255,1)'){
  const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');
  const g=x.createRadialGradient(64,64,2,64,64,62);
  g.addColorStop(0,inner);g.addColorStop(.25,color);g.addColorStop(1,'rgba(0,0,0,0)');
  x.fillStyle=g;x.fillRect(0,0,128,128);
  const t=new THREE.CanvasTexture(c);
  const m=new THREE.SpriteMaterial({map:t,transparent:true,depthWrite:false,fog:false});
  return new THREE.Sprite(m);
}
const sunSprite=glowSprite('rgba(255,170,60,.9)');sunSprite.scale.set(340,340,1);scene.add(sunSprite);
const moonSprite=glowSprite('rgba(190,210,255,.85)','rgba(255,255,255,1)');moonSprite.scale.set(130,130,1);scene.add(moonSprite);

/* ================= TEXTUREN ================= */
function canvasTex(w,h,draw,repX=1,repY=1){
  const c=document.createElement('canvas');c.width=w;c.height=h;
  draw(c.getContext('2d'),w,h);
  const t=new THREE.CanvasTexture(c);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(repX,repY);
  t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  return t;
}
function speckle(x,w,h,n,colors,s=2){
  for(let i=0;i<n;i++){x.fillStyle=choice(colors);x.globalAlpha=rand(.05,.3);x.fillRect(rand(w),rand(h),rand(1,s+1),rand(1,s+1));}
  x.globalAlpha=1;
}
const roadTex=canvasTex(1024,1024,(x,w,h)=>{
  // Wegstrook van 21m: trottoir (3m) + asfalt (15m) + trottoir — 1 tegel = 15m lengte
  x.fillStyle='#33343c';x.fillRect(0,0,w,h);
  speckle(x,w,h,2600,['#454754','#2a2b32','#3d3f49','#4a4c58'],3);
  for(let i=0;i<14;i++){x.fillStyle=`rgba(20,20,26,${rand(.08,.2)})`;x.fillRect(rand(w),rand(h),rand(20,90),rand(14,60));}
  for(let i=0;i<10;i++){x.fillStyle=`rgba(120,124,138,${rand(.05,.13)})`;x.beginPath();x.ellipse(rand(w),rand(h),rand(14,50),rand(8,26),rand(3),0,7);x.fill();}
  x.strokeStyle='rgba(15,15,20,.5)';
  for(let i=0;i<8;i++){x.lineWidth=rand(1,2);x.beginPath();let px=rand(w),py=rand(h);x.moveTo(px,py);for(let sm=0;sm<5;sm++){px+=rand(-26,26);py+=rand(-8,30);x.lineTo(px,py);}x.stroke();}


  // Vrijliggende rode fietsstroken en klinkers langs beide kanten.
  for(let side=0;side<2;side++){
    x.save();
    if(side){x.translate(w,0);x.scale(-1,1);}
    const edge=Math.round(w*3/21),lane=Math.round(w*1.65/21);
    x.save();x.beginPath();x.rect(0,0,edge,h);x.clip();
    paving(x,edge,h,8);x.restore();
    x.fillStyle='#954c42';x.fillRect(edge,0,lane,h);
    speckle(x,edge+lane,h,4200,['#332823','#dec6b6'],1);
    x.fillStyle='#b9b6ab';x.fillRect(edge-7,0,7,h);
    x.fillStyle='#393733';x.fillRect(edge,0,3,h);
    x.fillStyle='#dad7c9';for(let y=0;y<h;y+=64)x.fillRect(edge+lane,y,4,34);
    x.restore();
  }
  x.fillStyle='#dfddd1';
  for(let yy=10;yy<h;yy+=256)x.fillRect(w/2-3,yy,6,104);

});
const intTex=canvasTex(512,512,(x,w,h)=>{
  // Kruispunt-vierkant (23m): asfalt + hoektrottoirs + zebrapaden op alle armen
  x.fillStyle='#33343c';x.fillRect(0,0,w,h);
  speckle(x,w,h,2400,['#454754','#2a2b32','#3d3f49'],3);
  for(let i=0;i<10;i++){x.fillStyle=`rgba(20,20,26,${rand(.08,.18)})`;x.fillRect(rand(w),rand(h),rand(24,90),rand(14,50));}
  const c=88;
  const corner=(cx,cy)=>{
    x.fillStyle='#9d978e';x.fillRect(cx,cy,c,c);
    for(let i=0;i<260;i++){x.fillStyle=choice(['#a8a29a','#8a857e']);x.globalAlpha=rand(.1,.3);x.fillRect(cx+rand(c),cy+rand(c),2,2);}
    x.globalAlpha=1;x.strokeStyle='rgba(62,56,50,.6)';x.lineWidth=2;x.strokeRect(cx+1,cy+1,c-2,c-2);
    x.beginPath();x.moveTo(cx+c/2,cy);x.lineTo(cx+c/2,cy+c);x.moveTo(cx,cy+c/2);x.lineTo(cx+c,cy+c/2);x.stroke();
  };
  corner(0,0);corner(w-c,0);corner(0,h-c);corner(w-c,h-c);
  x.fillStyle='rgba(232,232,221,.92)';
  const zebra=(zx,zy,zw,zh,horiz)=>{for(let i=0;i<5;i++){if(horiz)x.fillRect(zx+12+i*(zw-24)/5,zy,(zw-24)/5-11,zh);else x.fillRect(zx,zy+12+i*(zh-24)/5,zw,(zh-24)/5-11);}};
  zebra(c+12,7,w-2*(c+12),42,true);
  zebra(c+12,h-49,w-2*(c+12),42,true);
  zebra(7,c+12,42,h-2*(c+12),false);
  zebra(w-49,c+12,42,h-2*(c+12),false);
  x.fillStyle='rgba(255,210,60,.7)';
  x.fillRect(c+14,58,w-2*c-28,5);x.fillRect(c+14,h-63,w-2*c-28,5);
  x.fillRect(58,c+14,5,h-2*c-28);x.fillRect(w-63,c+14,5,h-2*c-28);
});
const asphaltTex=canvasTex(256,256,(x,w,h)=>{
  x.fillStyle='#34353e';x.fillRect(0,0,w,h);
  speckle(x,w,h,2200,['#454754','#2a2b32','#3c3e48'],2);
  for(let i=0;i<8;i++){x.fillStyle=`rgba(18,18,24,${rand(.1,.22)})`;x.fillRect(rand(w),rand(h),rand(16,70),rand(10,40));}
},8,8);
function paving(ctx,w,h,step){
  ctx.fillStyle='#625f59';ctx.fillRect(0,0,w,h);
  for(let row=0;row<h/step;row++){
    for(let x=-(row%2)*step;x<w;x+=step*2){
      const y=row*step,l=randInt(54,63);
      ctx.fillStyle='hsl(35 6% '+l+'%)';ctx.fillRect(x+1,y+1,2*step-1,step-1);
      ctx.fillStyle='rgba(255,255,255,.2)';ctx.fillRect(x+1,y+1,2*step-1,1);
    }
  }
  speckle(ctx,w,h,w*h*.12,['#cbc5b7','#403e38'],1);
}
const pavementTex=canvasTex(512,512,(ctx,w,h)=>paving(ctx,w,h,16),16,16);

const grassTex=canvasTex(256,256,(x,w,h)=>{
  x.fillStyle='#55803f';x.fillRect(0,0,w,h);
  speckle(x,w,h,4200,['#62934a','#487034','#6fa055','#3e622a','#7ab364'],3);
  for(let i=0;i<26;i++){x.fillStyle=`rgba(46,74,32,${rand(.1,.25)})`;x.beginPath();x.ellipse(rand(w),rand(h),rand(10,42),rand(6,24),rand(3),0,7);x.fill();}
},10,10);
const waterCanvasTex=canvasTex(256,256,(x,w,h)=>{
  x.fillStyle='#146b78';x.fillRect(0,0,w,h);
  for(let i=0;i<90;i++){x.strokeStyle=`rgba(140,240,255,${rand(.06,.24)})`;x.lineWidth=rand(1,3);x.beginPath();const y=rand(h);x.moveTo(rand(-20,60),y);x.bezierCurveTo(w*.3,y+rand(-6,6),w*.6,y+rand(-6,6),w+10,y+rand(-4,4));x.stroke();}
  for(let i=0;i<50;i++){x.strokeStyle=`rgba(255,170,210,${rand(.04,.12)})`;x.beginPath();const y=rand(h);x.moveTo(rand(w),y);x.lineTo(rand(w),y+rand(-3,3));x.stroke();}
  for(let i=0;i<36;i++){x.strokeStyle=`rgba(220,250,255,${rand(.05,.14)})`;x.lineWidth=rand(1,2);x.beginPath();x.arc(rand(w),rand(h),rand(6,26),rand(3),rand(3)+rand(1,2.4));x.stroke();}
});
const waterTexs=[];
function waterTexClone(rx,ry){const t=waterCanvasTex.clone();t.needsUpdate=true;t.repeat.set(rx,ry);waterTexs.push(t);return t;}
function makeWaterMat(rx,ry){
  return new THREE.MeshStandardMaterial({map:waterTexClone(rx,ry),bumpMap:waterTexClone(rx,ry),bumpScale:.35,color:0x9fd4de,roughness:.16,metalness:.08,transparent:true,opacity:.93,envMapIntensity:1.15});
}
const waterMat=makeWaterMat(60,5);        // de Scheur (langwerpig)
const harborWaterMat=makeWaterMat(12,12); // havenbassin
const seaWaterMat=makeWaterMat(90,18);    // zee in het zuiden
function facadeTextures(base,winDark,shop,brick=false){
  const lit=[];
  const wins=[];
  const cols=3,rows=2,cw=512/cols,rh=512/rows;
  for(let c=0;c<cols;c++)for(let r=0;r<rows;r++){
    const isLit=Math.random()<.42;
    wins.push({x:c*cw+cw*.23,y:r*rh+rh*.17,w:cw*.54,h:rh*.54,lit:isLit,curtain:Math.random()<.3,shade:rand(.8,1.15)});
  }
  const map=canvasTex(512,512,(x,w,h)=>{
    x.fillStyle=base;x.fillRect(0,0,w,h);
    if(brick){
      const bh=6;
      for(let yy=0;yy<h;yy+=bh){
        const off=((yy/bh)%2)*9;
        for(let xx=-18;xx<w;xx+=18){
          x.fillStyle=`rgba(${randInt(0,40)},${randInt(0,26)},${randInt(0,20)},${rand(.1,.3)})`;
          x.fillRect(xx+off+1,yy+1,17,bh-1);
        }
        x.fillStyle='rgba(30,18,12,.4)';x.fillRect(0,yy,w,1);
      }
    }else{
      speckle(x,w,h,1400,['rgba(255,255,255,.5)','rgba(0,0,0,.4)'],2);
      for(let i=0;i<26;i++){x.fillStyle=`rgba(70,58,48,${rand(.04,.1)})`;x.fillRect(rand(w),rand(h),rand(3,9),rand(40,170));}
    }
    // vloerlijnen tussen de verdiepingen
    for(let r=0;r<=rows;r++){
      const y=r*rh;
      x.fillStyle='rgba(0,0,0,.22)';x.fillRect(0,y-4,w,7);
      x.fillStyle='rgba(255,255,255,.12)';x.fillRect(0,y+3,w,3);
    }
    x.fillStyle='rgba(0,0,0,.25)';x.fillRect(0,h-9,w,9);
    for(const wn of wins){
      const wx=wn.x,wy=wn.y,ww=wn.w,wh=wn.h;
      // vuilstreak onder de vensterbank
      x.fillStyle='rgba(46,36,26,.12)';x.fillRect(wx+4,wy+wh+10,ww-8,rand(14,34));
      x.fillStyle='#ddd6c8';x.fillRect(wx-6,wy-6,ww+12,wh+12);
      x.fillStyle='#3a3630';x.fillRect(wx-2,wy-2,ww+4,wh+4);
      const grd=x.createLinearGradient(0,wy,0,wy+wh);
      grd.addColorStop(0,winDark);grd.addColorStop(1,'#101623');
      x.fillStyle=grd;x.fillRect(wx,wy,ww,wh);
      if(wn.lit){x.fillStyle='rgba(255,170,90,.28)';x.fillRect(wx,wy,ww,wh);}
      // schuine glasreflectie
      x.fillStyle='rgba(255,255,255,.16)';
      x.beginPath();x.moveTo(wx+ww*.18,wy+wh);x.lineTo(wx+ww*.5,wy);x.lineTo(wx+ww*.72,wy);x.lineTo(wx+ww*.4,wy+wh);x.closePath();x.fill();
      if(wn.curtain){
        x.fillStyle='rgba(216,204,182,.85)';x.fillRect(wx,wy,ww*.42,wh);
        x.fillStyle='rgba(120,105,84,.5)';
        for(let fx=wx+8;fx<wx+ww*.42;fx+=12)x.fillRect(fx,wy,3,wh);
      }
      x.fillStyle='#d8d0c0';
      x.fillRect(wx+ww/2-2,wy,4,wh);           // middensponning
      x.fillRect(wx,wy+wh*.55,ww,4);           // dwarslat
      x.fillStyle='rgba(0,0,0,.28)';x.fillRect(wx-7,wy-12,ww+14,5); // latei-schaduw
      x.fillStyle='#cfc8b8';x.fillRect(wx-8,wy+wh+3,ww+16,6);       // vensterbank
      x.fillStyle='rgba(0,0,0,.3)';x.fillRect(wx-8,wy+wh+9,ww+16,5);
    }
  });
  const emissive=canvasTex(512,512,(x,w,h)=>{
    x.fillStyle='#000';x.fillRect(0,0,w,h);
    for(const wn of wins){
      if(!wn.lit)continue;
      const grd=x.createLinearGradient(0,wn.y,0,wn.y+wn.h);
      grd.addColorStop(0,'#ffd9a0');grd.addColorStop(1,'#e8963f');
      x.fillStyle=grd;x.fillRect(wn.x+2,wn.y+2,wn.w-4,wn.h-4);
      if(wn.curtain){x.fillStyle='rgba(255,224,170,.75)';x.fillRect(wn.x+2,wn.y+2,wn.w*.42-2,wn.h-4);}
      x.fillStyle='#1a1208';
      x.fillRect(wn.x+wn.w/2-2,wn.y+2,4,wn.h-4);
      x.fillRect(wn.x+2,wn.y+wn.h*.55,wn.w-4,4);
    }
  });
  return {map,emissive};
}
const facadePalettes=[
  ['#65463b','#52616a','',true],['#995b44','#47545b','',true],['#d7cdb7','#3a484b','',false],
  ['#483632','#667077','',true],['#864738','#4a5558','',true],['#b09a79','#465359','',true],
  ['#cecac0','#465359','',false],['#784936','#394952','',true]

];
const windowMats=[];
const facadeMats=facadePalettes.map(p=>{
  const t=facadeTextures(...p);
  const m=new THREE.MeshStandardMaterial({map:t.map,bumpMap:t.map,bumpScale:.07,emissiveMap:t.emissive,emissive:0xffb45c,emissiveIntensity:.08,roughness:.85,metalness:.05,envMapIntensity:.3});
  windowMats.push(m);return m;
});
const roofTex=canvasTex(256,256,(x,w,h)=>{
  x.fillStyle='#3d3844';x.fillRect(0,0,w,h);
  for(let yy=0;yy<h;yy+=24){x.fillStyle='rgba(0,0,0,.35)';x.fillRect(0,yy,w,3);x.fillStyle='rgba(255,255,255,.06)';x.fillRect(0,yy+3,w,2);}
  for(let xx=0;xx<w;xx+=42){x.fillStyle='rgba(0,0,0,.22)';x.fillRect(xx,0,2,h);}
  speckle(x,w,h,700,['#4c4658','#332f3a','#575064'],2);
},7,7);
const roofMat=new THREE.MeshStandardMaterial({map:roofTex,bumpMap:roofTex,bumpScale:.5,roughness:.95,envMapIntensity:.15});
const darkMat=new THREE.MeshStandardMaterial({color:0x22242e,roughness:.9,envMapIntensity:.3});
const roadMatBase=new THREE.MeshStandardMaterial({map:roadTex,bumpMap:roadTex,bumpScale:.5,roughness:.94,envMapIntensity:.18});
const asphaltMat=new THREE.MeshStandardMaterial({map:asphaltTex,bumpMap:asphaltTex,bumpScale:.4,roughness:.95,envMapIntensity:.15});
const intMat=new THREE.MeshStandardMaterial({map:intTex,bumpMap:intTex,bumpScale:.4,roughness:.95,envMapIntensity:.15});
const pavementMat=new THREE.MeshStandardMaterial({map:pavementTex,bumpMap:pavementTex,bumpScale:.7,roughness:.92,envMapIntensity:.2});
const grassMat=new THREE.MeshStandardMaterial({map:grassTex,bumpMap:grassTex,bumpScale:.5,roughness:1,envMapIntensity:.12});
const concreteMat=new THREE.MeshStandardMaterial({color:0xa39d95,roughness:.9,envMapIntensity:.25});
// Plint van hardsteen/gestucte blokken met vuilrand onderaan.
const plinthTex=canvasTex(256,128,(x,w,h)=>{
  x.fillStyle='#6a6660';x.fillRect(0,0,w,h);
  speckle(x,w,h,1600,['rgba(255,255,255,.18)','rgba(0,0,0,.25)'],2);
  for(let yy=0;yy<h;yy+=32){x.fillStyle='rgba(20,18,16,.45)';x.fillRect(0,yy,w,2);const off=(yy/32)%2*32;for(let xx=off;xx<w;xx+=64)x.fillRect(xx,yy,2,32);}
  const g=x.createLinearGradient(0,h*.6,0,h);g.addColorStop(0,'rgba(30,26,20,0)');g.addColorStop(1,'rgba(30,26,20,.5)');x.fillStyle=g;x.fillRect(0,0,w,h);
},6,1);
const plinthMat=new THREE.MeshStandardMaterial({map:plinthTex,bumpMap:plinthTex,bumpScale:.4,roughness:.9,envMapIntensity:.2});
const chimneyMat=new THREE.MeshStandardMaterial({color:0x5a3a2e,roughness:.95});
// Dakpannen: antraciet en oranjerood (Hollandse pan), met mos/vuil-variatie.
function tileRoofTex(base,dark){return canvasTex(256,256,(x,w,h)=>{
  x.fillStyle=base;x.fillRect(0,0,w,h);
  for(let yy=0;yy<h;yy+=16){for(let xx=((yy/16)%2)*10;xx<w;xx+=20){x.fillStyle=`rgba(0,0,0,${rand(.05,.25)})`;x.fillRect(xx,yy,19,15);x.fillStyle='rgba(255,255,255,.07)';x.fillRect(xx+2,yy+1,6,13);}x.fillStyle=dark;x.fillRect(0,yy+14,w,2);}
  for(let i=0;i<30;i++){x.fillStyle=`rgba(${randInt(60,90)},${randInt(70,90)},${randInt(40,55)},${rand(.05,.15)})`;x.beginPath();x.ellipse(rand(w),rand(h),rand(8,30),rand(4,12),0,0,7);x.fill();}
},5,5);}
const roofMats=[tileRoofTex('#3a3936','#1e1d1b'),tileRoofTex('#8d4a33','#4a2418'),tileRoofTex('#46423f','#222'),tileRoofTex('#7a4130','#3a1c12')].map(t=>new THREE.MeshStandardMaterial({map:t,bumpMap:t,bumpScale:.6,roughness:.85,envMapIntensity:.25}));
// Baksteen zonder ramen voor topgevels (UV = meters van de vorm).
function brickTex(base,mortar){return canvasTex(256,256,(x,w,h)=>{
  x.fillStyle=mortar;x.fillRect(0,0,w,h);
  for(let yy=0;yy<h;yy+=8){const off=((yy/8)%2)*12;for(let xx=-24;xx<w;xx+=24){const c=new THREE.Color(base).offsetHSL(rand(-.01,.01),rand(-.05,.05),rand(-.06,.05));x.fillStyle='#'+c.getHexString();x.fillRect(xx+off+1,yy+1,22,6);}}
  const g=x.createLinearGradient(0,0,0,h);g.addColorStop(0,'rgba(0,0,0,.12)');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(0,0,w,h);
},1,1);}
const gableMats=['#65463b','#995b44','#d7cdb7','#483632','#864738','#b09a79','#cecac0','#784936'].map((c,i)=>{
  const t=brickTex(c,i===2||i===6?'#bdb5a5':'#9b9286');t.repeat.set(.5,.5);
  return new THREE.MeshStandardMaterial({map:t,bumpMap:t,bumpScale:.12,roughness:.9,envMapIntensity:.2});
});
// Topgevel-silhouet: 0 = trapgevel, 1 = halsgevel, 2 = tuitgevel met afdekband.
function gableGeo(w,ridge,style){
  const sh=new THREE.Shape(),hw=w/2,top=ridge+1.1;
  sh.moveTo(-hw,0);
  if(style===0){
    const steps=4;
    for(let i=0;i<steps;i++){const xa=-hw+i*(hw*.8/steps),ya=(i+1)*top/(steps+1);sh.lineTo(xa,ya);sh.lineTo(xa+hw*.8/steps,ya);}
    sh.lineTo(-hw*.2,top);sh.lineTo(hw*.2,top);
    for(let i=steps-1;i>=0;i--){const xa=hw-i*(hw*.8/steps),ya=(i+1)*top/(steps+1);sh.lineTo(xa-hw*.8/steps,ya);sh.lineTo(xa,ya);}
  }else if(style===1){
    sh.lineTo(-hw,.3);sh.lineTo(-hw*.62,ridge*.38+.55);sh.quadraticCurveTo(-hw*.5,ridge*.5+.6,-hw*.38,ridge*.62+.6);sh.lineTo(-hw*.38,top-.2);
    sh.quadraticCurveTo(0,top+.6,hw*.38,top-.2);sh.lineTo(hw*.38,ridge*.62+.6);sh.quadraticCurveTo(hw*.5,ridge*.5+.6,hw*.62,ridge*.38+.55);sh.lineTo(hw,.3);
  }else{
    sh.lineTo(-hw,.3);sh.lineTo(-.25,top);sh.lineTo(.25,top);sh.lineTo(hw,.3);
  }
  sh.lineTo(hw,0);sh.closePath();
  const geo=new THREE.ExtrudeGeometry(sh,{depth:.3,bevelEnabled:false,curveSegments:6});
  geo.translate(0,0,-.15);
  return geo;
}
const barkTex=canvasTex(128,256,(x,w,h)=>{
  x.fillStyle='#6b4a2f';x.fillRect(0,0,w,h);
  for(let i=0;i<70;i++){x.fillStyle=choice(['#59391f','#7d5a38','#4c3018']);x.globalAlpha=rand(.3,.8);x.fillRect(rand(w),rand(h*.3),rand(2,6),rand(30,120));}
  x.globalAlpha=1;
},2,2);
const trunkMat=new THREE.MeshStandardMaterial({map:barkTex,bumpMap:barkTex,bumpScale:.6,roughness:1,envMapIntensity:.15});
const leaves=canvasTex(256,256,(c,w,h)=>{
  c.fillStyle='#888';c.fillRect(0,0,w,h);
  for(let i=0;i<3200;i++){
    c.fillStyle=choice(['#575757','#a8a8a8','#d3d3d3','#eee','#fff','#666']);
    c.beginPath();c.ellipse(rand(w),rand(h),rand(2,7),rand(1,4),rand(Math.PI),0,7);c.fill();
  }
},4,3);
const leafMats=[0x6a8850,0x719650,0x557341,0x819d51,0x658842,0x718b54].map(c=>new THREE.MeshStandardMaterial({color:c,map:leaves,roughness:1,envMapIntensity:.18}));
const palmLeafMat=new THREE.MeshStandardMaterial({color:0x2e9e5b,roughness:.9,envMapIntensity:.2,side:THREE.DoubleSide});
const lampHeadMat=new THREE.MeshStandardMaterial({color:0xfff2c0,emissive:0xffca7a,emissiveIntensity:0,envMapIntensity:.4});
const metalMat=new THREE.MeshStandardMaterial({color:0x868986,roughness:.3,metalness:.85,envMapIntensity:1});
const goldMat=new THREE.MeshStandardMaterial({color:0xffc94d,roughness:.28,metalness:.85,emissive:0x664400,emissiveIntensity:.25,envMapIntensity:1.2});
const shopTex=canvasTex(1024,384,(c,w,h)=>{
  const glass=c.createLinearGradient(0,0,0,h);
  glass.addColorStop(0,'#1b2326');glass.addColorStop(.28,'#586365');
  glass.addColorStop(.58,'#303335');glass.addColorStop(1,'#191817');
  c.fillStyle=glass;c.fillRect(0,0,w,h);
  for(let i=0;i<5;i++){
    const x=i*211+58;
    const glow=c.createRadialGradient(x,120,2,x,120,138);
    glow.addColorStop(0,'#f4bb7599');glow.addColorStop(1,'#d4914400');
    c.fillStyle=glow;c.fillRect(x-140,0,280,300);
    c.fillStyle='#f6d5a5';c.fillRect(x-26,92,52,4);
  }
  for(const y of [212,278,335]){
    c.fillStyle='#241e19';c.fillRect(0,y,w,8);
    for(let i=0;i<w;i+=rand(10,26)){
      const height=rand(12,46);
      c.fillStyle=choice(['#806548','#9c8565','#3d342a','#685137','#694638','#3f4843']);
      c.fillRect(i,y-height,rand(6,17),height);
    }
  }
  c.fillStyle='#bdd5db24';
  for(let x=0;x<w;x+=155)c.fillRect(x,0,149,rand(145,232));
  c.fillStyle='#12191d88';
  for(let x=0;x<w;x+=256)c.fillRect(x,0,9,h);
  speckle(c,w,h,6000,['#f5eede','#241e18'],1);
});
const shopMat=new THREE.MeshStandardMaterial({map:shopTex,emissiveMap:shopTex,emissive:0xffa050,emissiveIntensity:.06,roughness:.2,metalness:.13,envMapIntensity:.6});
windowMats.push(shopMat);

function signTexture(text,{w=512,h=128,bg='#ff2e88',fg='#ffffff',sub=null,subColor='#ffe45e'}={}){
  return canvasTex(w,h,(x)=>{
    x.fillStyle=bg;x.fillRect(0,0,w,h);
    x.strokeStyle='rgba(255,255,255,.85)';x.lineWidth=6;x.strokeRect(8,8,w-16,h-16);
    x.fillStyle=fg;x.textAlign='center';x.textBaseline='middle';
    x.font=`900 ${sub?h*.36:h*.44}px Arial, sans-serif`;
    x.shadowColor='rgba(0,0,0,.5)';x.shadowBlur=6;x.shadowOffsetY=3;
    x.fillText(text,w/2,sub?h*.36:h*.52);
    if(sub){x.font=`700 ${h*.2}px Arial`;x.fillStyle=subColor;x.fillText(sub,w/2,h*.74);}
  });
}
function textPlane(text,w,h,opts){
  const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map:signTexture(text,opts),transparent:false}));
  return m;
}
function dutchFlag(w=2.4,h=1.6){
  const tex=canvasTex(96,64,(x)=>{x.fillStyle='#ae1c28';x.fillRect(0,0,96,22);x.fillStyle='#fff';x.fillRect(0,22,96,22);x.fillStyle='#21468b';x.fillRect(0,44,96,20);});
  const geo=new THREE.PlaneGeometry(w,h,8,3);
  const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide}));
  m.userData.flagBase=geo.attributes.position.array.slice();
  return m;
}
const flags=[];

/* ================= WERELD-DEFINITIES ================= */
const ROADS_X=[-240,-160,-80,0,80,160,240];
const ROADS_Z_LAND=[-240,-160,-80,0,80,160];
const KADE_Z=195, SOUTH_Z=280, SOUTH2_Z=320;
const HARBOR={x1:-205,x2:-105,z1:95,z2:203};
const RIVER={z1:203,z2:258};
const BRIDGES=[-80,160];
const WORLD={min:-335,max:335,zMax:572};
const SOUTH_ROWS=[400,480,550];      // Rotterdam-Zuid
// kaartvenster (vierkant): x -460..460, z -340..580
const MAPV={x0:-460,z0:-340,span:920};
const colliders=[];           // {x1,x2,z1,z2}
const nodes=new Map();        // "x,z" -> {x,z,neighbors:[key]}
const nodeList=[];
const dynamicProps=[];
const vehicles=[];
const peds=[];
const pickups=[];
const lampPools=[];           // lichtplekken op straat 's nachts
const cranes=[];
const ships=[];
let train=null,lighthouseHead=null;

function nodeKey(x,z){return x+','+z;}
function isBridgeX(x){return BRIDGES.some(b=>Math.abs(x-b)<9);}
function inWater(x,z){
  if(x>HARBOR.x1&&x<HARBOR.x2&&z>HARBOR.z1&&z<HARBOR.z2){if(!isBridgeX(x))return true;}
  if(z>RIVER.z1&&z<RIVER.z2&&!isBridgeX(x))return true;
  return false;
}
function bridgeHeightAt(x,z){
  for(const cx of BRIDGES){
    if(Math.abs(x-cx)<10&&z>186&&z<282){
      const t=clamp((z-186)/96,0,1);
      return 2.6*Math.pow(Math.sin(Math.PI*t),.75);
    }
  }
  return 0;
}
function groundHeight(x,z){return bridgeHeightAt(x,z);}
function addCollider(x1,z1,x2,z2){
  const c={x1:Math.min(x1,x2),x2:Math.max(x1,x2),z1:Math.min(z1,z2),z2:Math.max(z1,z2)};
  colliders.push(c);return c;
}
function segmentClear(x1,z1,x2,z2){
  const len=dist2d(x1,z1,x2,z2),steps=Math.max(2,Math.ceil(len/9));
  for(let i=0;i<=steps;i++){
    const t=i/steps,x=lerp(x1,x2,t),z=lerp(z1,z2,t);
    if(inWater(x,z))return false;
  }
  return true;
}
function buildGraph(){
  const xs=[...ROADS_X],zs=[...ROADS_Z_LAND,KADE_Z,240,SOUTH_Z,SOUTH2_Z,...SOUTH_ROWS];
  let list=[];
  for(const x of xs)for(const z of zs){
    if(z===240&&!BRIDGES.includes(x))continue;
    if(inWater(x,z))continue;
    list.push({x,z});
  }
  // buitenste lus rond de stad (zodat het verkeer nooit vastloopt aan de rand)
  for(const x of xs){list.push({x,z:-300});}
  list.push({x:-300,z:-300},{x:300,z:-300},{x:-300,z:550},{x:300,z:550});
  for(const z of zs)if(!inWater(-300,z)&&!inWater(300,z)){}
  const seen=new Set();
  for(const n of list){
    const k=nodeKey(n.x,n.z);if(seen.has(k))continue;seen.add(k);
    const node={x:n.x,z:n.z,neighbors:[]};nodes.set(k,node);nodeList.push(node);
  }
  const link=(a,b)=>{
    if(!a||!b)return;
    if(!segmentClear(a.x,a.z,b.x,b.z))return;
    if(!a.neighbors.includes(nodeKey(b.x,b.z)))a.neighbors.push(nodeKey(b.x,b.z));
    if(!b.neighbors.includes(nodeKey(a.x,a.z)))b.neighbors.push(nodeKey(a.x,a.z));
  };
  for(const x of xs){
    for(let i=0;i<zs.length-1;i++){
      link(nodes.get(nodeKey(x,zs[i])),nodes.get(nodeKey(x,zs[i+1])));
    }
    // noordelijke lus
    link(nodes.get(nodeKey(x,-240)),nodes.get(nodeKey(x,-300)));
  }
  for(const z of zs){
    if(z===240)continue;
    for(let i=0;i<xs.length-1;i++){
      link(nodes.get(nodeKey(xs[i],z)),nodes.get(nodeKey(xs[i+1],z)));
    }
  }
  link(nodes.get(nodeKey(-240,-300)),nodes.get(nodeKey(-160,-300)));
  for(let i=0;i<xs.length-1;i++)link(nodes.get(nodeKey(xs[i],-300)),nodes.get(nodeKey(xs[i+1],-300)));
  link(nodes.get(nodeKey(-300,-300)),nodes.get(nodeKey(-240,-300)));
  link(nodes.get(nodeKey(240,-300)),nodes.get(nodeKey(300,-300)));
  link(nodes.get(nodeKey(-300,550)),nodes.get(nodeKey(-240,550)));
  link(nodes.get(nodeKey(240,550)),nodes.get(nodeKey(300,550)));
  for(const x of [-300,300]){
    for(let i=0;i<zs.length-1;i++)link(nodes.get(nodeKey(x,zs[i])),nodes.get(nodeKey(x,zs[i+1])));
    link(nodes.get(nodeKey(x,-240)),nodes.get(nodeKey(x,-300)));
  }
  // verwijder geïsoleerde knooppunten
  for(let i=nodeList.length-1;i>=0;i--){
    if(nodeList[i].neighbors.length===0)nodeList.splice(i,1);
  }
}
function nearestNode(x,z,notKey){
  let best=null,bd=1e9;
  for(const n of nodeList){
    if(notKey&&nodeKey(n.x,n.z)===notKey)continue;
    const d=dist2d(x,z,n.x,n.z);if(d<bd){bd=d;best=n;}
  }
  return best;
}
function findPath(startKey,endKey){
  if(startKey===endKey)return[startKey];
  const prev=new Map([[startKey,null]]),q=[startKey];
  while(q.length){
    const cur=q.shift();if(cur===endKey)break;
    const node=nodes.get(cur);if(!node)continue;
    for(const nb of node.neighbors)if(!prev.has(nb)){prev.set(nb,cur);q.push(nb);}
  }
  if(!prev.has(endKey))return null;
  const path=[];let cur=endKey;
  while(cur){path.unshift(cur);cur=prev.get(cur);}
  return path;
}

/* ================= COLLISIE-HELPERS ================= */
function collideCircle(pos,r){
  let hit=false;
  for(const c of colliders){
    if(pos.x<c.x1-r||pos.x>c.x2+r||pos.z<c.z1-r||pos.z>c.z2+r)continue;
    const cx=clamp(pos.x,c.x1,c.x2),cz=clamp(pos.z,c.z1,c.z2);
    const dx=pos.x-cx,dz=pos.z-cz,d2=dx*dx+dz*dz;
    if(d2<r*r){
      hit=true;
      if(d2<1e-6){
        const left=pos.x-c.x1,right=c.x2-pos.x,top=pos.z-c.z1,bot=c.z2-pos.z;
        const m=Math.min(left,right,top,bot);
        if(m===left)pos.x=c.x1-r;else if(m===right)pos.x=c.x2+r;else if(m===top)pos.z=c.z1-r;else pos.z=c.z2+r;
      }else{
        const d=Math.sqrt(d2),push=(r-d)/d;
        pos.x+=dx*push;pos.z+=dz*push;
      }
    }
  }
  return hit;
}
function rectsOverlap(a,b){return a.x1<b.x2&&a.x2>b.x1&&a.z1<b.z2&&a.z2>b.z1;}

/* ================= TERREIN / WATER / WEGEN ================= */
function buildTerrain(){
  const g=new THREE.Group();scene.add(g);
  // basis
  const baseGrassTex=grassTex.clone();baseGrassTex.needsUpdate=true;baseGrassTex.repeat.set(150,150);
  const base=new THREE.Mesh(new THREE.PlaneGeometry(1600,1700),new THREE.MeshStandardMaterial({map:baseGrassTex,bumpMap:baseGrassTex,bumpScale:.4,roughness:1,envMapIntensity:.1}));
  base.rotation.x=-Math.PI/2;base.position.set(0,-.08,120);base.receiveShadow=true;g.add(base);
  // Nieuwe Maas (rivier)
  const river=new THREE.Mesh(new THREE.PlaneGeometry(1600,58),waterMat);
  river.rotation.x=-Math.PI/2;river.position.set(0,.02,230);g.add(river);
  // havenbak
  const harborW=new THREE.Mesh(new THREE.PlaneGeometry(HARBOR.x2-HARBOR.x1,HARBOR.z2-HARBOR.z1+9),harborWaterMat);
  harborW.rotation.x=-Math.PI/2;harborW.position.set((HARBOR.x1+HARBOR.x2)/2,.02,(HARBOR.z1+HARBOR.z2)/2+2);g.add(harborW);
  // Rotterdam-Zuid: stadsgrond ten zuiden van de Maas
  const southBank=new THREE.Mesh(new THREE.BoxGeometry(700,1,320),new THREE.MeshStandardMaterial({map:pavementTex,roughness:.95,envMapIntensity:.15}));
  southBank.material.map=pavementTex.clone();southBank.material.map.needsUpdate=true;southBank.material.map.repeat.set(70,32);
  southBank.position.set(0,-.52,420);southBank.receiveShadow=true;g.add(southBank);
  // kades: betonnen muren langs Scheur (met brugopeningen) en haven
  const quayMat=concreteMat;
  const wall=(x,z,w,d,h=1.1)=>{
    const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),quayMat);
    m.position.set(x,h/2-.15,z);m.castShadow=true;m.receiveShadow=true;g.add(m);return m;
  };
  // noordelijke Scheur-oever in segmenten met gaten bij bruggen + havenmond
  const spans=[[-335,-205],[-105,-89],[-71,151],[169,335]];
  for(const [a,b] of spans){
    const w=b-a;if(w<=0)continue;
    wall((a+b)/2,201.5,w,2.4,1.15);
    addCollider(a,200.2,b,202.8);
  }
  // zuidelijke oever
  const sspans=[[-335,-89],[-71,151],[169,335]];
  for(const [a,b] of sspans){
    wall((a+b)/2,259.5,b-a,2.4,1.15);
    addCollider(a,258.2,b,260.8);
  }
  // havenmuren west/east/noord
  wall(HARBOR.x1-1.4,(HARBOR.z1+HARBOR.z2)/2,2.8,HARBOR.z2-HARBOR.z1,1.15);
  addCollider(HARBOR.x1-3,HARBOR.z1,HARBOR.x1-.2,HARBOR.z2);
  wall(HARBOR.x2+1.4,(HARBOR.z1+HARBOR.z2)/2,2.8,HARBOR.z2-HARBOR.z1,1.15);
  addCollider(HARBOR.x2+.2,HARBOR.z1,HARBOR.x2+3,HARBOR.z2);
  wall((HARBOR.x1+HARBOR.x2)/2,HARBOR.z1-1.4,HARBOR.x2-HARBOR.x1,2.8,1.15);
  addCollider(HARBOR.x1,HARBOR.z1-3,HARBOR.x2,HARBOR.z1-.2);
  // Maasdijk: verhoogde dijk langs de noordelijke oever-oost
  const dike=new THREE.Mesh(new THREE.BoxGeometry(300,1.6,7),new THREE.MeshStandardMaterial({color:0x77955a,roughness:1}));
  dike.position.set(190,.5,206);dike.receiveShadow=true;g.add(dike);
}
function roadMesh(x1,z1,x2,z2,y=.045){
  const len=dist2d(x1,z1,x2,z2)-21; // segment eindigt tegen het kruispunt-vierkant (23m)
  if(len<2)return null;
  const tex=roadTex.clone();tex.needsUpdate=true;tex.repeat.set(1,len/15);
  const mat=new THREE.MeshStandardMaterial({map:tex,bumpMap:tex,bumpScale:.5,roughness:.94,envMapIntensity:.18});
  const m=new THREE.Mesh(new THREE.PlaneGeometry(21,len),mat);
  m.geometry.rotateX(-Math.PI/2);
  m.position.set((x1+x2)/2,y,(z1+z2)/2);
  m.rotation.y=Math.atan2(x2-x1,z2-z1);
  m.receiveShadow=true;
  scene.add(m);return m;
}
function buildRoads(){
  const drawn=new Set();
  for(const n of nodeList){
    const sq=new THREE.Mesh(new THREE.PlaneGeometry(23,23),intMat);
    sq.geometry.rotateX(-Math.PI/2);
    sq.position.set(n.x,.04,n.z);sq.receiveShadow=true;scene.add(sq);
    for(const nbKey of n.neighbors){
      const b=nodes.get(nbKey);if(!b)continue;
      const k=[nodeKey(n.x,n.z),nbKey].sort().join('|');
      if(drawn.has(k))continue;drawn.add(k);
      if(Math.abs(n.x-b.x)<11&&isBridgeX(n.x)&&zCrossesRiver(n.z,b.z))continue; // brug apart
      roadMesh(n.x,n.z,b.x,b.z);
    }
  }
  // parkeerterrein-textuurplekken enz. later
}
function zCrossesRiver(z1,z2){return Math.min(z1,z2)<258&&Math.max(z1,z2)>203;}
function buildBridges(){
  const g=new THREE.Group();scene.add(g);
  const deckMat=new THREE.MeshStandardMaterial({map:asphaltTex,bumpMap:asphaltTex,bumpScale:.4,color:0x9aa0ad,roughness:.8,envMapIntensity:.2});
  for(const cx of BRIDGES){
    // Erasmusbrug wit, Willemsbrug rood
    const steelMat=new THREE.MeshStandardMaterial({color:cx===-80?0xf0f2f0:0xc8202a,roughness:.4,metalness:.4});
    const segs=8,z0=186,z1=284;
    for(let i=0;i<segs;i++){
      const za=lerp(z0,z1,i/segs),zb=lerp(z0,z1,(i+1)/segs),zm=(za+zb)/2;
      const ha=bridgeHeightAt(cx,za),hb=bridgeHeightAt(cx,zb);
      const len=dist2d(0,za,0,zb)+1.5;
      const deck=new THREE.Mesh(new THREE.BoxGeometry(17,.7,len),deckMat);
      deck.position.set(cx,(ha+hb)/2-.3,zm);
      deck.rotation.x=-Math.atan2(hb-ha,zb-za);
      deck.castShadow=true;deck.receiveShadow=true;g.add(deck);
      for(const s of [-1,1]){
        const rail=new THREE.Mesh(new THREE.BoxGeometry(.5,.9,len),steelMat);
        rail.position.set(cx+s*8.1,(ha+hb)/2+.75,zm);
        rail.rotation.x=-Math.atan2(hb-ha,zb-za);g.add(rail);
      }
      if(i===2||i===5){
        const top=Math.min(ha,hb)-.75,ph=top+4; // pijler eindigt onder het dek
        const pil=new THREE.Mesh(new THREE.CylinderGeometry(2.4,3,ph,10),concreteMat);
        pil.position.set(cx,top-ph/2,zm);g.add(pil);
      }
    }
    // zij-colliders tegen vallen
    for(let z=190;z<280;z+=12)addCollider(cx-9.2,z,cx-8.2,z+12);
    for(let z=190;z<280;z+=12)addCollider(cx+8.2,z,cx+9.2,z+12);
    // lage vakwerkleuningen langs het dek
    for(const s of [-1,1]){
      box(.45,.45,98,steelMat,cx+s*8.4,5.1,235,g);
      for(let z=198;z<=274;z+=15){
        const h=bridgeHeightAt(cx,z);
        const postH=Math.max(1.2,5.1-h);
        const post=new THREE.Mesh(new THREE.CylinderGeometry(.16,.16,postH,6),steelMat);
        post.position.set(cx+s*8.4,h+postH/2-.2,z);
        g.add(post);
      }
    }
  }
}

/* ================= GEBOUWEN / BLOKKEN ================= */
function reservedRects(){
  return [
    {x1:-72,x2:-8,z1:-72,z2:-8,name:'kerk'},       // Grote Kerk
    {x1:8,x2:72,z1:-72,z2:-8,name:'koningsplein'},
    {x1:-72,x2:-8,z1:8,z2:72,name:'stadhuis'},
    {x1:-152,x2:-88,z1:8,z2:72,name:'politie'},
    {x1:88,x2:152,z1:-72,z2:-8,name:'ziekenhuis'},
    {x1:-20,x2:110,z1:-322,z2:-248,name:'station'},
    {x1:HARBOR.x1-30,x2:HARBOR.x2+34,z1:HARBOR.z1-16,z2:HARBOR.z2+4,name:'haven'},
    {x1:158,x2:322,z1:182,z2:202,name:'dijk'},
    ...ROTTERDAM_RESERVED,
  ];
}
function box(w,h,d,mat,x,y,z,parent=scene,shadow=true){
  const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);
  m.position.set(x,y,z);m.castShadow=shadow;m.receiveShadow=true;parent.add(m);return m;
}
// Repeated joinery is batched together to keep draw calls low.
const joinery=new Map();
function trim(mat,x,y,z,w,h,d){
  if(!joinery.has(mat))joinery.set(mat,[]);
  joinery.get(mat).push(new THREE.Matrix4().makeScale(w,h,d).setPosition(x,y,z));
}
function finishTrim(){
  for(const [mat,parts] of joinery){
    const batch=new THREE.InstancedMesh(new THREE.BoxGeometry(),mat,parts.length);
    parts.forEach((m,i)=>batch.setMatrixAt(i,m));
    batch.receiveShadow=true;scene.add(batch);
  }
  joinery.clear();
}
const ivory=new THREE.MeshStandardMaterial({color:0xe1dac9});
const fascias=['#203c36','#73362b','#263542','#44312a','#394635','#253139','#633627','#273a43'];
const shops=['De Oude Sluis','Bakkerij de Wit','Boekhandel Maas','Koffiehuis No. 8','Bloemen aan de Kade','Herenkapper','Slagerij Vermeer','De Fietsenmaker'];
const paint=fascias.map(color=>new THREE.MeshStandardMaterial({color}));
const shopSigns=shops.map((name,i)=>new THREE.MeshStandardMaterial({map:canvasTex(1024,128,(c,w,h)=>{
  c.fillStyle=fascias[i];c.fillRect(0,0,w,h);
  c.fillStyle='#ead8ae';c.fillRect(0,6,w,2);c.fillRect(0,h-8,w,2);
  c.font='bold 66px Georgia';c.textAlign='center';c.textBaseline='middle';
  c.fillText(name.toUpperCase(),w/2,67,930);
})}));
function makeBuilding(x,z,w,d,h,matIdx,highStreet=false){
  const floors=highStreet?[2,3,2,2,3,2,3][matIdx]:clamp(Math.round(h/7),1,5);
  h=3.8+floors*3.25;
  const facade=facadeMats[matIdx%facadeMats.length];
  const geo=new THREE.BoxGeometry(w,h-3.8,d),uv=geo.attributes.uv;
  for(const start of [0,4,16,20]){
    const bays=Math.round((start<8?d:w)/2.85);
    for(let k=start;k<start+4;k++)uv.setXY(k,uv.getX(k)*bays/3,uv.getY(k)*floors/2);
  }
  const m=new THREE.Mesh(geo,[facade,facade,roofMat,darkMat,facade,facade]);
  m.position.set(x,(h+3.8)/2,z);m.castShadow=m.receiveShadow=true;scene.add(m);
  addCollider(x-w/2,z-d/2,x+w/2,z+d/2);
  box(w,3.8,d,plinthMat,x,1.9,z);
  trim(ivory,x,3.82,z,w+.32,.16,d+.32);
  trim(darkMat,x,h-.18,z,w+.22,.15,d+.22);
  trim(ivory,x,h,z,w+.44,.22,d+.44);
  const pitched=highStreet||floors<=3;
  if(pitched){
    const ridge=highStreet?2.45:3.1;
    const roof=prismRoof(w+.15,ridge,d+.15,roofMats[matIdx%roofMats.length]);
    roof.position.set(x,h+.1,z);scene.add(roof);
    box(.72,2.4,.74,chimneyMat,x+w*.29,h+1.79,z+d*.24);
    // Hollandse topgevels (trap-, hals- of tuitgevel) op beide kopse kanten
    const gm=gableMats[matIdx%gableMats.length],style=matIdx%3;
    for(const sz of [-1,1]){
      const gg=gableGeo(w+.3,ridge,style);
      const gmesh=new THREE.Mesh(gg,gm);gmesh.position.set(x,h+.05,z+sz*(d/2-.12));gmesh.castShadow=gmesh.receiveShadow=true;scene.add(gmesh);
    }
  }else box(w*.32,1.6,d*.22,darkMat,x,h+.85,z);
  // Orient shopfronts towards the nearest road.
  const west=x-Math.round(x/80)*80>0;
  const north=z-Math.round(z/80)*80>0;
  function frontage(angle,width,depth,idx){
    const sin=Math.round(Math.sin(angle)),cos=Math.round(Math.cos(angle));
    function rail(mat,u,y,v,b,ht,th){
      trim(mat,x+u*cos+(depth/2+v)*sin,y,z-u*sin+(depth/2+v)*cos,
        sin?th:b,ht,sin?b:th);
    }
    function pane(mat,u,y,v,b,ht){
      const p=new THREE.Mesh(new THREE.PlaneGeometry(b,ht),mat);
      p.rotation.y=angle;p.position.set(x+u*cos+(depth/2+v)*sin,y,z-u*sin+(depth/2+v)*cos);
      p.receiveShadow=true;scene.add(p);
    }
    const bays=Math.max(1,Math.round(width/9)),span=width/bays;
    for(let i=0;i<bays;i++){
      const u=(i+.5)*span-width/2,id=(idx+i)%shops.length,frame=paint[id];
      pane(shopMat,u,1.66,.025,span-.24,2.98);
      pane(shopSigns[id],u,3.36,.18,span-.12,.78);
      rail(frame,u,.32,.08,span,.48,.16);
      rail(frame,u,2.93,.11,span,.14,.24);
      rail(frame,u,2.4,.06,span,.09,.13);
      for(let j=0;j<=4;j++)rail(frame,u+span*(j/4-.5),1.6,.09,.15,2.95,.2);
      const door=u-span*.25;
      rail(frame,door,1.5,.12,1.25,2.9,.13);
      pane(shopMat,door,1.48,.2,1.04,2.56);
      rail(metalMat,door+.39,1.17,.23,.04,.48,.06);
      if(id%3===1){
        rail(frame,u,2.85,.68,span-.32,.11,1.36);
        for(let k=0;k<19;k++)rail(k%2?ivory:frame,u+(k-9)*(span-.32)/19,2.71,1.33,(span-.32)/19,.24,.055);
      }
    }
    rail(darkMat,-width/2+.18,h/2,.13,.105,h,.12);
  }
  const shopFaces=[highStreet||west?-Math.PI/2:Math.PI/2];
  frontage(shopFaces[0],d,w,matIdx);
  if(!highStreet||matIdx===0||matIdx===6){shopFaces.push(north?Math.PI:0);frontage(shopFaces[1],w,d,matIdx+3);}
  addBuildingFacades(x,z,w,d,floors,shopFaces,matIdx);
  addGroundAO(x,z,w,d);
  return m;
}

function buildCityBlocks(){
  const reserves=reservedRects();
  const xBounds=[[-320,-240],[-240,-160],[-160,-80],[-80,0],[0,80],[80,160],[160,240],[240,320]];
  const zBounds=[[-320,-240],[-240,-160],[-160,-80],[-80,0],[0,80],[80,160],[160,187],[280,320],[320,400],[400,480],[480,550]];
  const pavCol=[0x9a958c,0xa8a29a,0x8f8b84,0xb0a89c];
  let matIdx=randInt(0,5);
  for(const [bx1,bx2] of xBounds)for(const [bz1,bz2] of zBounds){
    finishTrim();
    const inner={x1:bx1+9.5,x2:bx2-9.5,z1:bz1+9.5,z2:bz2-9.5};
    const cx=(inner.x1+inner.x2)/2,cz=(inner.z1+inner.z2)/2;
    if(reserves.some(r=>rectsOverlap(inner,r)))continue;
    const roll=cx===40&&cz===40?1:Math.random();
    const bw=inner.x2-inner.x1,bd=inner.z2-inner.z1;
    if(roll<.13){
      // park
      const p=new THREE.Mesh(new THREE.BoxGeometry(bw,.16,bd),grassMat);
      p.position.set(cx,.06,cz);p.receiveShadow=true;scene.add(p);
      addSidewalkKit(inner.x1,inner.z1,inner.x2,inner.z2,{bare:true});
      addHedge(cx,inner.z1+1.2,0,bw-6);addHedge(cx,inner.z2-1.2,0,bw-6);
      for(let i=0;i<9;i++)plantTree(rand(inner.x1+3,inner.x2-3),rand(inner.z1+3,inner.z2-3),rand(.85,1.35));
      const path=box(bw,.2,3,pavementMat,cx,.1,cz);path.castShadow=false;
      for(let i=0;i<4;i++)box(3,.7,.8,trunkMat,rand(inner.x1+4,inner.x2-4),.4,rand(inner.z1+3,inner.z2-3));
      continue;
    }
    if(roll<.2){
      // parkeerterrein
      const p=new THREE.Mesh(new THREE.BoxGeometry(bw,.14,bd),asphaltMat);
      p.position.set(cx,.05,cz);p.receiveShadow=true;scene.add(p);
      addSidewalkKit(inner.x1,inner.z1,inner.x2,inner.z2,{bare:true});
      for(let lx=inner.x1+6;lx<inner.x2-4;lx+=7)box(.3,.06,8,new THREE.MeshBasicMaterial({color:0xe8e8dd}),lx,.14,cz-bd/4,scene,false).castShadow=false;
      continue;
    }
    // trottoir-plaat
    const slab=new THREE.Mesh(new THREE.BoxGeometry(bw,.14,bd),pavementMat);
    slab.position.set(cx,.05,cz);slab.receiveShadow=true;scene.add(slab);
    addSidewalkKit(inner.x1,inner.z1,inner.x2,inner.z2,{bare:cx===40&&cz===40,addCollider});
    if(cx===40&&cz===40){
      buildShoppingStreet({scene,canvasTex,addCollider,shopMat,facadeMats});
      for(const pz of [25,55])makeBuilding(61,pz,16,23,18,pz);
      for(const pz of [15,29,43,57,69])plantTree(8.15,pz,1.22);
      continue;
    }
    const cols=bw>44?2:1,rows=bd>44?2:1;
    for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
      if(Math.random()<.16){plantTree(lerp(inner.x1,inner.x2,(i+.5)/cols)+rand(-4,4),lerp(inner.z1,inner.z2,(j+.5)/rows)+rand(-4,4),rand(.8,1.2));continue;}
      const px=lerp(inner.x1,inner.x2,(i+.5)/cols),pz=lerp(inner.z1,inner.z2,(j+.5)/rows);
      const pw=(bw/cols)*rand(.62,.85),pd=(bd/rows)*rand(.62,.85);
      const b={x1:px-pw/2-.5,z1:pz-pd/2-.5,x2:px+pw/2+.5,z2:pz+pd/2+.5};
      if(rectsOverlap(b,{x1:HARBOR.x1-4,x2:HARBOR.x2+4,z1:HARBOR.z1-4,z2:HARBOR.z2+2}))continue;
      // Rotterdamse skyline: hoogbouw rond Centraal/Coolsingel en op de Kop van Zuid
      const kvz=pz>262&&pz<400&&px>-250&&px<90;
      const cs=pz<-150&&pz>-250&&px>-100&&px<100;
      const coolsingel=pz>-160&&pz<0&&px>-100&&px<0&&Math.random()<.45;
      if(kvz||cs||coolsingel){
        const th=kvz?rand(38,78):cs?rand(45,90):rand(30,55);
        makeGlassTower(px,pz,Math.min(pw,26),Math.min(pd,26),th,matIdx++);
        continue;
      }
      const dc=dist2d(px,pz,10,-25);
      let hgt=lerp(38,9,clamp(dc/260,0,1))+rand(-2,9);
      if(px<-170||(pz>115&&pz<260))hgt=rand(5.5,10); // havenloodsen laag
      if(pz>262)hgt=pz>470?rand(9,16):rand(14,26); // Zuid: portiekflats en rijtjes
      hgt=clamp(hgt,5,52);
      makeBuilding(px,pz,pw,pd,hgt,matIdx++);
      if(Math.random()<.3)plantTree(px+pw/2+2.4,pz+rand(-pd/2,pd/2),rand(.75,1.05));
    }
  }
}
/* ---- bomen & palmen ---- */
const trunkGeo=new THREE.CylinderGeometry(.22,.34,3,6);
const leafGeo=new THREE.IcosahedronGeometry(1.9,1);
function mergeGeos(list){
  const parts=list.map(g=>g.index?g.toNonIndexed():g);
  let total=0;for(const g of parts)total+=g.attributes.position.count;
  const pos=new Float32Array(total*3),nor=new Float32Array(total*3),uvA=new Float32Array(total*2);
  let o=0,o2=0;
  for(const g of parts){
    pos.set(g.attributes.position.array,o*3);
    nor.set(g.attributes.normal.array,o*3);
    if(g.attributes.uv)uvA.set(g.attributes.uv.array,o2);
    o+=g.attributes.position.count;o2+=g.attributes.position.count;
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
  geo.setAttribute('normal',new THREE.BufferAttribute(nor,3));
  geo.setAttribute('uv',new THREE.BufferAttribute(uvA,2));
  return geo;
}
function blobGeo(r,seed){
  const geo=new THREE.IcosahedronGeometry(r,r<1?1:2);
  const p=geo.attributes.position;
  for(let i=0;i<p.count;i++){
    const vx=p.getX(i),vy=p.getY(i),vz=p.getZ(i);
    const hs=Math.sin(vx*12.9898+vy*78.233+vz*37.719+seed*19.19)*43758.5453;
    const d=1+((hs-Math.floor(hs))-.5)*.34;
    p.setXYZ(i,vx*d,vy*d*.86,vz*d);
  }
  geo.computeVertexNormals();
  return geo;
}
function plantTree(x,z,s=1){
  if(inWater(x,z))return null;
  addTree(x,groundHeight(x,z),z,s);
  addCollider(x-.4*s,z-.4*s,x+.4*s,z+.4*s);
  return null;
}
function plantPalm(x,z,lean=0){
  const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=rand(Math.PI*2);
  let px=0,py=0;
  const segs=[];
  for(let i=0;i<4;i++){
    const seg=new THREE.CylinderGeometry(.26-i*.03,.33-i*.03,2.15,7);
    px+=lean*.55;py+=2;
    seg.rotateZ(-lean*.28);seg.translate(px,py-1.05,0);segs.push(seg);
  }
  const trunkMesh=new THREE.Mesh(mergeGeos(segs),trunkMat);trunkMesh.castShadow=true;g.add(trunkMesh);
  const topX=px,topY=py+.25;
  const fronds=[];
  for(let i=0;i<9;i++){
    const fg=new THREE.PlaneGeometry(.8,4.6,1,8);
    const p=fg.attributes.position;
    for(let v=0;v<p.count;v++){
      const t=(p.getY(v)+2.3)/4.6;
      p.setX(v,p.getX(v)*(1-t*.82));
      p.setZ(v,-t*t*1.9);
    }
    fg.computeVertexNormals();
    fg.rotateX(-Math.PI/2);
    const m=new THREE.Matrix4().makeRotationY(i/9*Math.PI*2+rand(-.15,.15)).multiply(new THREE.Matrix4().makeRotationX(.22));
    fg.applyMatrix4(m);
    fg.translate(topX,topY,0);
    fronds.push(fg);
  }
  const leafMesh=new THREE.Mesh(mergeGeos(fronds),palmLeafMat);leafMesh.castShadow=true;g.add(leafMesh);
  const nut=new THREE.Mesh(new THREE.SphereGeometry(.42,8,6),trunkMat);nut.position.set(topX,topY-.1,0);g.add(nut);
  scene.add(g);
  addCollider(x-.5,z-.5,x+.5,z+.5);
  return g;
}
function plantStreetlights(){
  const poleGeo=new THREE.CylinderGeometry(.12,.16,5.6,7);
  const armGeo=new THREE.BoxGeometry(2,.12,.12);
  const headGeo=new THREE.BoxGeometry(1,.16,.4);
  const poolCanvas=document.createElement('canvas');poolCanvas.width=poolCanvas.height=128;
  const px2=poolCanvas.getContext('2d');
  const pg=px2.createRadialGradient(64,64,4,64,64,62);
  pg.addColorStop(0,'rgba(255,205,130,.95)');pg.addColorStop(.45,'rgba(255,180,100,.42)');pg.addColorStop(1,'rgba(255,160,80,0)');
  px2.fillStyle=pg;px2.fillRect(0,0,128,128);
  const poolTex=new THREE.CanvasTexture(poolCanvas);
  const poolGeo=new THREE.CircleGeometry(7.5,20);
  poolGeo.rotateX(-Math.PI/2);
  const spots=[];
  // [x,z,ry,dx,dz]: arm wijst naar de rijbaan
  for(const x of ROADS_X)for(let z=-300;z<=195;z+=46)spots.push([x+9.5,z+((x+z)%20<10?12:-12),Math.PI,-1,0]);
  for(const z of [...ROADS_Z_LAND,KADE_Z])for(let x=-300;x<=300;x+=52)spots.push([x+24,z+9.5,Math.PI/2,0,-1]);
  for(const x of ROADS_X)for(const z of [300,360,440,520])spots.push([x+9.5,z,Math.PI,-1,0]);
  const poolMat=new THREE.MeshBasicMaterial({map:poolTex,transparent:true,opacity:0,depthWrite:false});
  for(const [x,z,ry,dx,dz] of spots){
    if(inWater(x,z)||pointInAnyCollider(x,z,.4))continue;
    addStreetLamp(x,z,ry);
    const pool=new THREE.Mesh(poolGeo,poolMat);
    pool.position.set(x+dx*1.6,.09,z+dz*1.6);pool.visible=false;scene.add(pool);lampPools.push(pool);
    addCollider(x-.25,z-.25,x+.25,z+.25);
  }
}
function placeBoulevardPalms(){
  for(let x=-310;x<330;x+=24){
    if(x>HARBOR.x1-8&&x<HARBOR.x2+8)continue;
    if(BRIDGES.some(b=>Math.abs(x-b)<13))continue;
    if(Math.random()<.82)plantPalm(x+rand(-2,2),187.5,rand(-.4,.4));
  }
  for(let x=-30;x<70;x+=16)plantPalm(x,-60,false); // Schouwburgplein
}
function streetSign(x,z,text,ry){
  const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=ry;
  const post=new THREE.Mesh(new THREE.CylinderGeometry(.07,.07,3.4,6),metalMat);post.position.y=1.7;g.add(post);
  const s=textPlane(text,5.4,1.05,{bg:'#123a6d',fg:'#fff',w:512,h:100});
  s.position.y=3.1;g.add(s);
  const back=textPlane(text,5.4,1.05,{bg:'#123a6d',fg:'#fff',w:512,h:100});
  back.position.set(0,3.1,-.06);back.rotation.y=Math.PI;g.add(back);
  scene.add(g);
}
// Nederlandse verkeersborden bij kruispunten (instanced, gedeelde materialen).
function placeTrafficSigns(){
  for(const n of nodeList){
    if(inWater(n.x,n.z))continue;
    const r=Math.abs(Math.sin(n.x*12.9898+n.z*78.233))%1;
    const corners=[[11.6,11.6,Math.PI],[-11.6,-11.6,0],[11.6,-11.6,Math.PI/2],[-11.6,11.6,-Math.PI/2]];
    const [ox,oz,ry]=corners[Math.floor(r*4)%4];
    const x=n.x+ox,z=n.z+oz;
    if(pointInAnyCollider(x,z,.3))continue;
    const type=n.z>=280?(r<.5?'max30':'fiets'):r<.3?'max50':r<.55?'voorrang':r<.75?'fiets':r<.88?'max30':'parking';
    addTrafficSign(x,z,ry,type);
    if(r>.6){const[ox2,oz2,ry2]=corners[(Math.floor(r*4)+2)%4];if(!pointInAnyCollider(n.x+ox2,n.z+oz2,.3))addTrafficSign(n.x+ox2,n.z+oz2,ry2,r>.8?'voorrang':'max50');}
  }
}
// Nederlandse verkeerslichten op kruispunten met 3+ takken; de regeling stuurt ook het verkeer aan.
const signalNodes=new Set();
function placeTrafficLights(){
  initTrafficLights(scene);
  for(const n of nodeList){
    if(n.neighbors.length<3||inWater(n.x,n.z)||Math.abs(n.x)>245||n.z>245||n.z<-245)continue;
    const dirs=[];
    for(const k of n.neighbors){
      const o=nodes.get(k);if(!o)continue;
      const dx=Math.sign(o.x-n.x),dz=Math.sign(o.z-n.z);
      if((dx!==0)===(dz!==0))continue;
      dirs.push([dx,dz]);
    }
    if(dirs.length<3)continue;
    addTrafficLightJunction(n.x,n.z,dirs,(x,z)=>pointInAnyCollider(x,z,.3)||inWater(x,z));
    signalNodes.add(nodeKey(n.x,n.z));
  }
}
function placeStreetSigns(){
  streetSign(-8,-70,'KERKSTRAAT',0);
  streetSign(8,-8,'KONINGSPLEIN',Math.PI/2);
  streetSign(-72,168,'WESTHAVENWEG',0);
  streetSign(-64,72,'HAVENKADE',Math.PI/2);
  streetSign(88,8,'MAASDIJK',0);
  streetSign(-8,88,'SCHEURSTRAAT',Math.PI/2);
  streetSign(168,-70,'BRUGWEG',0);
  streetSign(-88,-168,'STATIONSWEG',0);
  streetSign(8,168,'BOULEVARD',Math.PI/2);
  streetSign(-168,8,'OUDEDORP',0);
}

/* ================= LANDMARKS ================= */
function prismRoof(w,hgt,len,mat){
  const shape=new THREE.Shape();
  shape.moveTo(-w/2,0);shape.lineTo(w/2,0);shape.lineTo(0,hgt);shape.closePath();
  const geo=new THREE.ExtrudeGeometry(shape,{depth:len,bevelEnabled:false});
  geo.translate(0,0,-len/2);
  const m=new THREE.Mesh(geo,mat);m.castShadow=true;m.receiveShadow=true;return m;
}
function buildChurch(){
  const g=new THREE.Group();g.position.set(-40,0,-40);scene.add(g);
  const stoneTex=canvasTex(256,256,(x,w,h)=>{
    x.fillStyle='#b8a88e';x.fillRect(0,0,w,h);
    x.strokeStyle='rgba(90,75,55,.5)';x.lineWidth=2;
    for(let y=0;y<h;y+=26){x.beginPath();x.moveTo(0,y);x.lineTo(w,y);x.stroke();}
    for(let y=0;y<h;y+=26)for(let xx=((y/26)%2)*32;xx<w;xx+=64){x.beginPath();x.moveTo(xx,y);x.lineTo(xx,y+26);x.stroke();}
    speckle(x,w,h,200,['#c9b99c','#a39378'],2);
  });
  stoneTex.repeat.set(3,2);
  const stone=new THREE.MeshStandardMaterial({map:stoneTex,bumpMap:stoneTex,bumpScale:.5,roughness:.9,envMapIntensity:.2});
  const slate=new THREE.MeshStandardMaterial({color:0x35424e,roughness:.8});
  // schip
  const nave=box(16,11,34,stone,0,5.5,0,g);
  const roof=prismRoof(18.5,6.5,36,slate);roof.position.y=11;g.add(roof);
  // toren aan de zuidkant
  const tower=box(12.5,30,12.5,stone,0,15,19,g);
  const spire=new THREE.Mesh(new THREE.ConeGeometry(9.6,15,4),slate);
  spire.position.set(0,37.5,19);spire.rotation.y=Math.PI/4;spire.castShadow=true;g.add(spire);
  const tip=box(.5,3.4,.5,goldMat,0,46,19,g);tip.castShadow=false;
  box(2.2,.5,.5,goldMat,0,45.4,19,g).castShadow=false;
  // klokken
  const clockTex=canvasTex(128,128,(x)=>{
    x.fillStyle='#f8f3df';x.beginPath();x.arc(64,64,58,0,7);x.fill();
    x.strokeStyle='#8a6a2f';x.lineWidth=7;x.beginPath();x.arc(64,64,56,0,7);x.stroke();
    x.strokeStyle='#222';x.lineWidth=6;x.beginPath();x.moveTo(64,64);x.lineTo(64,26);x.stroke();
    x.lineWidth=8;x.beginPath();x.moveTo(64,64);x.lineTo(94,76);x.stroke();
    x.fillStyle='#222';for(let i=0;i<12;i++){const a=i/12*Math.PI*2;x.fillRect(62+Math.sin(a)*46,62-Math.cos(a)*46,4,4);}
  });
  for(const [rx,ry,rz] of [[0,24.5,25.4],[0,24.5,12.65],[6.4,24.5,19],[-6.4,24.5,19]]){
    const cl=new THREE.Mesh(new THREE.PlaneGeometry(4.4,4.4),new THREE.MeshBasicMaterial({map:clockTex,transparent:true}));
    cl.position.set(rx===0&&rz>0?0:rx,ry,rz);if(Math.abs(rx)>5){cl.position.set(rx,ry,19);cl.rotation.y=rx>0?Math.PI/2:-Math.PI/2;}
    if(rz<14)cl.rotation.y=Math.PI;
    g.add(cl);
  }
  // spitsboogvensters
  const winMat=new THREE.MeshStandardMaterial({color:0x243336,emissive:0xffb45c,emissiveIntensity:.18,roughness:.2,metalness:.3});
  for(let i=-2;i<=2;i++){
    for(const s of [-1,1]){
      const wplane=new THREE.Mesh(new THREE.PlaneGeometry(2.2,5.6),winMat);
      wplane.position.set(s*8.12,5.5,i*6.2);wplane.rotation.y=s*Math.PI/2;g.add(wplane);
    }
  }
  const door=box(3.4,5.4,.4,trunkMat,0,2.7,25.4,g);
  addCollider(-40-9.5,-40-19,-40+9.5,-40+27);
  const sign=textPlane('GROTE OF SINT-MATTHEÜSKERK',17,1.7,{bg:'#2b2118',fg:'#ffd98a',w:1024,h:100});
  sign.position.set(8.15,10.1,0);sign.rotation.y=Math.PI/2;g.add(sign);
}
function buildSchouwburgplein(){
  const g=new THREE.Group();g.position.set(40,0,-40);scene.add(g);
  const slab=new THREE.Mesh(new THREE.BoxGeometry(62,.18,62),pavementMat);
  slab.position.y=.05;slab.receiveShadow=true;g.add(slab);
  // fontein
  const basin=new THREE.Mesh(new THREE.CylinderGeometry(6.5,7,1.1,18),concreteMat);
  basin.position.y=.6;basin.castShadow=true;g.add(basin);
  const water=new THREE.Mesh(new THREE.CircleGeometry(6,18),waterMat);
  water.rotation.x=-Math.PI/2;water.position.y=1.05;g.add(water);
  const col=new THREE.Mesh(new THREE.CylinderGeometry(.7,1.1,3.6,10),concreteMat);col.position.y=2.4;g.add(col);
  const bowl=new THREE.Mesh(new THREE.CylinderGeometry(2.2,1.2,.7,12),concreteMat);bowl.position.y=4.3;g.add(bowl);
  const statue=new THREE.Mesh(new THREE.CylinderGeometry(.28,.42,2.4,8),goldMat);statue.position.y=5.8;g.add(statue);
  const orb=new THREE.Mesh(new THREE.SphereGeometry(.55,10,8),goldMat);orb.position.y=7.2;g.add(orb);
  addCollider(40-7.2,-40-7.2,40+7.2,-40+7.2);
  // vlaggenmast met Nederlandse vlag
  const pole=new THREE.Mesh(new THREE.CylinderGeometry(.14,.2,11,8),metalMat);
  pole.position.set(-16,5.5,14);g.add(pole);
  const flag=dutchFlag(3.6,2.3);flag.position.set(-16+1.85,9.8,14);g.add(flag);flags.push(flag);
  const pole2=pole.clone();pole2.position.set(16,5.5,-14);g.add(pole2);
  // bankjes + bloembakken
  for(let i=0;i<8;i++){
    const a=i/8*Math.PI*2,bx=Math.cos(a)*15,bz=Math.sin(a)*15;
    const seat=new THREE.Group();seat.position.set(bx,0,bz);seat.rotation.y=-a+Math.PI/2;g.add(seat);
    for(const x of [-1,1])box(.095,.54,.5,darkMat,x,.36,0,seat);
    for(let n=0;n<3;n++){
      box(2.6,.08,.15,trunkMat,0,.62,n*.18-.18,seat);
      box(2.6,.13,.075,trunkMat,0,.76+n*.15,.27,seat);
    }
    const planter=box(3.2,.62,1,concreteMat,Math.cos(a)*20,.44,Math.sin(a)*20,g);
    planter.rotation.y=seat.rotation.y;
    for(let n=-2;n<=2;n++){
      const shrub=new THREE.Mesh(blobGeo(.54,i+n),leafMats[i%leafMats.length]);
      shrub.position.set(n*.55,.46,0);planter.add(shrub);
    }
  }
  const sign=textPlane('SCHOUWBURGPLEIN',18,2.2,{bg:'#123a6d',sub:'ROTTERDAM • 010',w:1024,h:140});
  sign.position.set(0,5.2,31.4);g.add(sign);
  for(const px of [-7.5,7.5]){
    const post=new THREE.Mesh(new THREE.CylinderGeometry(.18,.22,5.4,8),metalMat);
    post.position.set(px,2.6,31.2);post.castShadow=true;g.add(post);
    const post2=post.clone();post2.position.set(px,2.6,-31.2);g.add(post2);
  }
  const s2=sign.clone();s2.position.set(0,5.2,-31.4);s2.rotation.y=Math.PI;g.add(s2);
}
function buildStadhuis(){
  const g=new THREE.Group();g.position.set(-40,0,40);scene.add(g);
  const brickTex=canvasTex(256,256,(x,w,h)=>{
    x.fillStyle='#9c4a34';x.fillRect(0,0,w,h);
    x.strokeStyle='rgba(60,25,15,.5)';
    for(let y=0;y<h;y+=16){x.beginPath();x.moveTo(0,y);x.lineTo(w,y);x.stroke();}
    for(let y=0;y<h;y+=16)for(let xx=((y/16)%2)*21;xx<w;xx+=42){x.beginPath();x.moveTo(xx,y);x.lineTo(xx,y+16);x.stroke();}
    speckle(x,w,h,200,['#b05a3e','#8a3e2b'],2);
  });
  brickTex.repeat.set(4,2);
  const brick=new THREE.MeshStandardMaterial({map:brickTex,bumpMap:brickTex,bumpScale:.5,roughness:.9,envMapIntensity:.2});
  box(36,15,20,brick,0,7.5,0,g);
  const roof=prismRoof(38,5.5,22,new THREE.MeshStandardMaterial({color:0x3f6b57,roughness:.7}));
  roof.position.y=15;g.add(roof);
  box(11,15,10,brick,0,7.5,12,g); // entreepark
  const tower=box(9,24,9,brick,0,12,-6,g);
  const spire=new THREE.Mesh(new THREE.ConeGeometry(6.6,8,4),new THREE.MeshStandardMaterial({color:0x3f6b57,roughness:.6}));
  spire.position.set(0,28,-6);spire.rotation.y=Math.PI/4;spire.castShadow=true;g.add(spire);
  const sign=textPlane('STADHUIS ROTTERDAM',20,2.4,{bg:'#3b1d12',fg:'#ffd98a',w:1024,h:120});
  sign.position.set(0,11.5,10.3);g.add(sign);
  for(const fx of [-14,14]){
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(.1,.14,9,7),metalMat);
    pole.position.set(fx,4.5,14);g.add(pole);
    const f=dutchFlag(3,1.9);f.position.set(fx+1.55,8,14);g.add(f);flags.push(f);
  }
  addCollider(-40-19,40-11,-40+19,40+18);
}
function buildPoliceStation(){
  const g=new THREE.Group();g.position.set(-120,0,40);scene.add(g);
  const m=box(30,13,22,facadeMats[6],0,6.5,0,g);
  box(31,1.4,23,new THREE.MeshStandardMaterial({color:0x1d4e89,roughness:.6}),0,13.6,0,g);
  const sign=textPlane('POLITIE',16,3,{bg:'#123a6d',fg:'#ffffff',sub:'ROTTERDAM-RIJNMOND',w:1024,h:200});
  sign.position.set(0,11,11.3);g.add(sign);
  const cell=box(12,9,14,facadeMats[3],24,4.5,-2,g);
  // cellenblok-tekst?
  const garage=box(16,.5,12,darkMat,-4,.3,17,g);garage.castShadow=false;
  addCollider(-120-16,40-12,-120+31,40+18);
}
function buildHospital(){
  const g=new THREE.Group();g.position.set(120,0,-40);scene.add(g);
  box(34,22,20,facadeMats[2],0,11,0,g);
  box(14,30,16,facadeMats[2],-16,15,0,g);
  const crossMat=new THREE.MeshBasicMaterial({color:0xff3355});
  const cross1=new THREE.Mesh(new THREE.BoxGeometry(2.4,7,.4),crossMat);cross1.position.set(-16,27,8.3);g.add(cross1);
  const cross2=new THREE.Mesh(new THREE.BoxGeometry(7,2.4,.4),crossMat);cross2.position.set(-16,27,8.3);g.add(cross2);
  const sign=textPlane('ZIEKENHUIS MAASLAND',22,2.6,{bg:'#f4f7fa',fg:'#c8102e',sub:'SPOED • OVERDAG OPEN',w:1024,h:140});
  sign.position.set(2,19,10.3);g.add(sign);
  addCollider(120-24,-40-11,120+18,-40+11);
}
function buildStation(){
  const g=new THREE.Group();g.position.set(0,0,-278);scene.add(g);
  box(86,11,18,new THREE.MeshStandardMaterial({color:0x2e5f8a,roughness:.5,metalness:.3}),0,5.5,0,g);
  // glazen gevelband
  const glass=new THREE.MeshStandardMaterial({color:0x9be8ff,roughness:.1,metalness:.6,emissive:0x2a6a8a,emissiveIntensity:.35});
  box(80,5,18.4,glass,0,4.6,0,g);
  box(96,1.1,26,new THREE.MeshStandardMaterial({color:0x37474f,roughness:.6}),0,11.4,0,g);
  const sign=textPlane('ROTTERDAM CENTRAAL',34,4.6,{bg:'#003082',fg:'#ffffff',sub:'NS • RET METRO • TRAM',w:1024,h:150});
  sign.position.set(0,9.2,9.5);g.add(sign);
  const s2=sign.clone();s2.rotation.y=Math.PI;s2.position.set(0,9.2,-9.5);g.add(s2);
  // perrons
  box(150,.7,5,concreteMat,0,.35,14,g).castShadow=false;
  box(150,.7,5,concreteMat,0,.35,-14,g).castShadow=false;
  addCollider(-48,-278-10,48,-278+10);
  // sporen
  for(const tz of [-13.5,13.5]){
    const bed=new THREE.Mesh(new THREE.BoxGeometry(700,.3,4.2),darkMat);
    bed.position.set(0,.1,tz);g.add(bed);
    for(const s of [-.75,.75]){
      const rail=new THREE.Mesh(new THREE.BoxGeometry(700,.12,.14),metalMat);
      rail.position.set(0,.32,tz+s);g.add(rail);
    }
  }
  // bovenleidingsportalen
  for(let x=-320;x<=320;x+=40){
    for(const s of [-1,1]){
      const p=new THREE.Mesh(new THREE.CylinderGeometry(.16,.22,7.5,7),metalMat);
      p.position.set(x,3.75,s*18);g.add(p);
    }
    const beam=new THREE.Mesh(new THREE.BoxGeometry(.3,.3,37),metalMat);
    beam.position.set(x,7.3,0);g.add(beam);
  }
  // trein (NS-sprinter stijl)
  train=new THREE.Group();
  const yellow=new THREE.MeshStandardMaterial({color:0xf5c400,roughness:.45,metalness:.25});
  const blueStrip=new THREE.MeshStandardMaterial({color:0x14418c,roughness:.5});
  for(let i=0;i<4;i++){
    const car=new THREE.Group();car.position.x=i*21;
    box(20,3.4,3.4,yellow,0,2.1,0,car);
    box(20,.9,3.46,blueStrip,0,1.15,0,car);
    const winM=new THREE.MeshStandardMaterial({color:0x182838,roughness:.15,metalness:.5});
    box(19,1.1,3.46,winM,0,2.9,0,car);
    box(19,.5,3.4,darkMat,0,.35,0,car);
    train.add(car);
  }
  const head=new THREE.Mesh(new THREE.BoxGeometry(1.2,2.4,3),darkMat);
  head.position.set(83.5,2.2,0);train.add(head);
  train.position.set(-420,0,-278-13.5);
  train.userData.speed=23;
  scene.add(train);
}
function containerMesh(color,label){
  const tex=canvasTex(256,64,(x,w,h)=>{
    x.fillStyle=color;x.fillRect(0,0,w,h);
    x.fillStyle='rgba(0,0,0,.18)';
    for(let xx=0;xx<w;xx+=16)x.fillRect(xx,0,5,h);
    x.fillStyle='rgba(255,255,255,.92)';x.font='900 30px Arial';x.textAlign='center';x.textBaseline='middle';
    x.fillText(label,w/2,h/2);
  });
  const mat=new THREE.MeshStandardMaterial({map:tex,roughness:.6,metalness:.4});
  const m=new THREE.Mesh(new THREE.BoxGeometry(12,2.6,2.5),mat);
  m.castShadow=true;m.receiveShadow=true;return m;
}
function buildHarbor(){
  const g=new THREE.Group();scene.add(g);
  const quayMat=new THREE.MeshStandardMaterial({map:pavementTex,roughness:.85});
  const west=new THREE.Mesh(new THREE.BoxGeometry(34,.3,120),quayMat);
  west.position.set(HARBOR.x1-18,.08,(HARBOR.z1+HARBOR.z2)/2);west.receiveShadow=true;g.add(west);
  const east=new THREE.Mesh(new THREE.BoxGeometry(34,.3,120),quayMat);
  east.position.set(HARBOR.x2+18,.08,(HARBOR.z1+HARBOR.z2)/2);east.receiveShadow=true;g.add(east);
  const north=new THREE.Mesh(new THREE.BoxGeometry(150,.3,20),quayMat);
  north.position.set((HARBOR.x1+HARBOR.x2)/2,.08,HARBOR.z1-8);north.receiveShadow=true;g.add(north);
  // containers stapels
  const brands=[['#d84b35','MAASLINE'],['#2277bb','HAVEN EXPRESS'],['#1d9e75','ROTTERDAM'],['#e0901d','SCHIE'],['#7a4fd0','VICE LOGISTICS'],['#3a9ad9','DELTA CONTAINERS']];
  const stacks=[[-228,112,0],[-228,140,1],[-224,168,0],[-84,116,2],[-80,146,1],[-88,182,0],[-224,196,1],[-84,90,2]];
  for(const [sx,sz,base] of stacks){
    const hgt=randInt(1,3);
    for(let i=0;i<hgt;i++){
      const [col,lab]=choice(brands);
      const c=containerMesh(col,lab);
      c.position.set(sx+rand(-1,1),1.45+i*2.65,sz+rand(-1,1));
      c.rotation.y=(Math.random()<.5?0:Math.PI/2)+rand(-.04,.04);
      g.add(c);
    }
    addCollider(sx-6.5,sz-2,sx+6.5,sz+2);
  }
  // hijskranen
  function makeCrane(x,z,ry,color){
    const cg=new THREE.Group();cg.position.set(x,0,z);cg.rotation.y=ry;scene.add(cg);
    const mat=new THREE.MeshStandardMaterial({color,roughness:.45,metalness:.55});
    for(const sx of [-4.5,4.5]){
      box(1.6,26,1.6,mat,sx,13,-4,cg);
      box(1.6,26,1.6,mat,sx,13,5,cg);
    }
    box(11,2,12,mat,0,22,0,cg);
    box(11,1.6,11,darkMat,0,26.5,0,cg);
    const jib=new THREE.Group();jib.position.set(0,27.5,0);cg.add(jib);
    const boom=box(1.4,1.4,34,mat,0,0,12,jib);
    box(1.2,1.2,12,mat,0,0,-7,jib);
    box(4,3,5,darkMat,0,-1,-11,jib);
    // kabels
    const cableMat=new THREE.MeshBasicMaterial({color:0x222222});
    const cable=new THREE.Mesh(new THREE.CylinderGeometry(.05,.05,16,4),cableMat);
    cable.position.set(0,-8,24);jib.add(cable);
    const hook=box(1,1,1,darkMat,0,-16.5,24,jib);
    const hang=containerMesh('#d84b35','MAASLINE');
    hang.position.set(0,-19.5,24);hang.rotation.y=Math.PI/2;jib.add(hang);
    const cab=box(3,2.6,3,new THREE.MeshStandardMaterial({color:0x9be8ff,roughness:.15,metalness:.5}),3,24.5,7,cg);
    addCollider(x-6,z-7,x+6,z+7);
    const crane={group:cg,jib,ry,phase:rand(10),cable,hang};
    cranes.push(crane);return crane;
  }
  makeCrane(HARBOR.x1-12,132,Math.PI/2,0xff7a1a);
  makeCrane(HARBOR.x2+12,168,-Math.PI/2,0x0fb5c9);
  // vuurtoren aan oostelijke pier
  const lh=new THREE.Group();lh.position.set(HARBOR.x2+16,0,200);scene.add(lh);
  const red=new THREE.MeshStandardMaterial({color:0xd8322a,roughness:.6});
  const white=new THREE.MeshStandardMaterial({color:0xf4f4f4,roughness:.6});
  const segH=3.4;
  for(let i=0;i<4;i++){
    const seg=new THREE.Mesh(new THREE.CylinderGeometry(2.3-i*.25,2.8-i*.25,segH,10),i%2?white:red);
    seg.position.y=segH/2+i*segH;seg.castShadow=true;lh.add(seg);
  }
  lighthouseHead=new THREE.Group();lighthouseHead.position.y=4*segH+1;lh.add(lighthouseHead);
  const lampM=new THREE.Mesh(new THREE.CylinderGeometry(1.5,1.5,2.2,8),new THREE.MeshStandardMaterial({color:0x222222,roughness:.3,metalness:.6}));
  lighthouseHead.add(lampM);
  const beamMat=new THREE.MeshBasicMaterial({color:0xffe9a8,transparent:true,opacity:.16,depthWrite:false,side:THREE.DoubleSide});
  const beamGeo=new THREE.ConeGeometry(6,70,12,1,true);beamGeo.rotateZ(Math.PI/2);beamGeo.translate(35,0,0);
  const beam=new THREE.Mesh(beamGeo,beamMat);beam.position.y=0;lighthouseHead.add(beam);
  addCollider(HARBOR.x2+13,197,HARBOR.x2+19,203);
  // zeeblokken westpier
  for(let i=0;i<9;i++){
    const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(rand(1.4,2.6)),darkMat);
    rock.position.set(HARBOR.x1-8+rand(-4,4),.6,196+rand(-3,4));rock.castShadow=true;g.add(rock);
  }
  // boeien
  for(let i=0;i<6;i++){
    const buoy=new THREE.Group();
    const col=i%2?0x22cc55:0xff3333;
    const b=new THREE.Mesh(new THREE.ConeGeometry(1.1,2.2,8),new THREE.MeshStandardMaterial({color:col,roughness:.5}));
    b.position.y=1;buoy.add(b);
    buoy.position.set(rand(HARBOR.x1+8,HARBOR.x2-8),0,rand(HARBOR.z1+20,HARBOR.z2-14));
    buoy.userData.bob=rand(10);
    g.add(buoy);ships.push({group:buoy,type:'buoy',phase:rand(10)});
  }
  // havensignalen
  const sign=textPlane('PARKHAVEN',26,3.4,{bg:'#0b3d5c',sub:'HAVENBEDRIJF ROTTERDAM',w:1024,h:150});
  sign.position.set((HARBOR.x1+HARBOR.x2)/2,7,HARBOR.z1-2);g.add(sign);
}
function shipHull(len,beam,matCol){
  const g=new THREE.Group();
  const hullMat=new THREE.MeshStandardMaterial({color:matCol,roughness:.55,metalness:.35});
  const hull=box(beam,3.2,len,hullMat,0,1.4,0,g);
  const bow=new THREE.Mesh(new THREE.ConeGeometry(beam/2,7,4),hullMat);
  bow.rotation.x=-Math.PI/2;bow.rotation.y=Math.PI/4;bow.scale.set(1,1,.55);
  bow.position.set(0,1.5,len/2+3.2);g.add(bow);
  box(beam+.4,.5,len,darkMat,0,3.1,0,g);
  return g;
}
function buildShips(){
  // liggend containerschip in de Scheur
  {
    const s=new THREE.Group();
    s.add(shipHull(78,11,0x8a2a20));
    const deckY=3.4;
    for(let i=0;i<5;i++){
      const [col,lab]=choice([['#d84b35','MAASLINE'],['#2277bb','DELTA'],['#1d9e75','SCHIE']]);
      const c=containerMesh(col,lab);c.rotation.y=Math.PI/2;c.position.set(0,deckY+.8,-26+i*12);s.add(c);
      if(i%2===0){const c2=containerMesh(col,lab);c2.rotation.y=Math.PI/2;c2.position.set(0,deckY+3.4,-26+i*12);s.add(c2);}
    }
    const bridge=box(9,6,6,new THREE.MeshStandardMaterial({color:0xf2f2f2,roughness:.5}),0,7,-34,s);
    box(9.4,1.6,6.4,new THREE.MeshStandardMaterial({color:0x18405e,roughness:.3}),0,8.8,-34,s);
    const funnel=new THREE.Mesh(new THREE.CylinderGeometry(1.6,1.8,4,10),new THREE.MeshStandardMaterial({color:0x18405e,roughness:.5}));
    funnel.position.set(0,8,-38);s.add(funnel);
    s.position.set(-150,0,238);s.rotation.y=Math.PI/2;
    scene.add(s);ships.push({group:s,type:'static',phase:0});
  }
  // varend schip over de Scheur
  {
    const s=new THREE.Group();
    s.add(shipHull(46,8,0x24507a));
    box(7,4.5,5,new THREE.MeshStandardMaterial({color:0xf2f2f2,roughness:.5}),0,5.4,-18,s);
    box(7.4,1.3,5.4,new THREE.MeshStandardMaterial({color:0x18405e,roughness:.3}),0,6.9,-18,s);
    box(6.4,2.6,24,new THREE.MeshStandardMaterial({color:0xb8bec8,roughness:.6,metalness:.3}),0,4.4,4,s);
    const funnel=new THREE.Mesh(new THREE.CylinderGeometry(1.2,1.4,3.4,9),new THREE.MeshStandardMaterial({color:0xd8322a,roughness:.5}));
    funnel.position.set(0,7.4,-22);s.add(funnel);
    s.position.set(-360,0,222);s.rotation.y=Math.PI/2;
    scene.add(s);ships.push({group:s,type:'sailing',speed:3.2,phase:0});
  }
  // sleepboot in de havenmond
  {
    const s=new THREE.Group();
    s.add(shipHull(17,5.5,0x22262e));
    box(4.4,2.6,5,new THREE.MeshStandardMaterial({color:0xf4f4f4,roughness:.5}),0,4.2,-2,s);
    const stack=new THREE.Mesh(new THREE.CylinderGeometry(.8,1,2.6,9),new THREE.MeshStandardMaterial({color:0xffc400,roughness:.5}));
    stack.position.set(0,6,-4);s.add(stack);
    const name=textPlane('SMIT',4.4,.9,{bg:'#22262e',fg:'#ffffff',w:256,h:64});
    name.position.set(2.85,4,0);name.rotation.y=Math.PI/2;s.add(name);
    s.position.set(HARBOR.x2-14,0,190);s.rotation.y=.5;
    scene.add(s);ships.push({group:s,type:'static',phase:2});
  }
}
function buildSkyline(){
  const g=new THREE.Group();scene.add(g);
  const skyT=facadeTextures('#8c8780','#2a3036','',false);
  const sil=new THREE.MeshStandardMaterial({map:skyT.map,emissiveMap:skyT.emissive,emissive:0xffb45c,emissiveIntensity:.1,roughness:1,envMapIntensity:.1});
  windowMats.push(sil);
  for(let i=0;i<46;i++){
    const x=rand(-560,560),h=rand(18,95),w=rand(12,30);
    if(Math.abs(x)<240&&Math.random()<.5)continue;
    const b=box(w,h,w,sil,x,h/2-1,Math.random()<.5?rand(760,840):rand(-520,-460),g,false);
    b.castShadow=false;
  }
}
function buildGarageAndShops(){
  // garage voor missies (bij station)
  const g=new THREE.Group();g.position.set(96,0,-250);scene.add(g);
  box(24,8,20,new THREE.MeshStandardMaterial({color:0x8a5a34,roughness:.8}),0,4,0,g);
  const doorM=box(10,5.4,.4,metalMat,0,2.7,10.3,g);
  const sign=textPlane('GARAGE VAN DER MEER',20,2.4,{bg:'#222222',fg:'#ffc94d',sub:'AUTO • ONDERHOUD • REPARATIE',w:1024,h:130});
  sign.position.set(0,7,10.4);g.add(sign);
  addCollider(96-13,-250-11,96+13,-250+11);
  // werfloodsen langs de westkade
  for(const [x,z,w2] of [[-252,110,40],[-252,160,36],[ -40,60,30]]){
    box(w2,7,16,new THREE.MeshStandardMaterial({color:0x6e7f8c,roughness:.8,metalness:.3}),x,3.5,z);
    const roof=prismRoof(18,3.4,w2+1,new THREE.MeshStandardMaterial({color:0x46525e,roughness:.8}));
    roof.rotation.y=Math.PI/2;roof.position.set(x,7,z);scene.add(roof);
    addCollider(x-w2/2,z-9,x+w2/2,z+9);
  }
}
function scatterProps(){
  // Reserve the shop entrances and walking lanes, including prop half-width.
  const inShoppingStreet=(x,z)=>x>26&&x<38&&z>6.5&&z<73.5;
  const crateTex=canvasTex(64,64,(x,w,h)=>{x.fillStyle='#a87c4a';x.fillRect(0,0,w,h);x.strokeStyle='#6e4f28';x.lineWidth=5;x.strokeRect(4,4,w-8,h-8);x.beginPath();x.moveTo(4,4);x.lineTo(w-4,h-4);x.moveTo(w-4,4);x.lineTo(4,h-4);x.stroke();});
  const crateMat=new THREE.MeshStandardMaterial({map:crateTex,roughness:.9});
  const barrelMat=new THREE.MeshStandardMaterial({color:0xd8322a,roughness:.5,metalness:.4});
  const barrelMat2=new THREE.MeshStandardMaterial({color:0x2277bb,roughness:.5,metalness:.4});
  const coneMat=new THREE.MeshStandardMaterial({color:0xff6a1a,roughness:.7});
  function addProp(mesh,x,z,type){
    mesh.position.set(x,.0,z);
    scene.add(mesh);
    dynamicProps.push({mesh,type,active:true,vel:new THREE.Vector3(),angVel:new THREE.Vector3(),respawn:0,home:{x,z},cool:0});
  }
  // krattenstapels in haven + achteraf
  for(let i=0;i<26;i++){
    const zone=choice(['harbor','alley','parking']);
    let x,z;
    if(zone==='harbor'){x=choice([rand(HARBOR.x1-26,HARBOR.x1-6),rand(HARBOR.x2+6,HARBOR.x2+26)]);z=rand(HARBOR.z1+6,HARBOR.z2-8);}
    else{x=rand(-300,300);z=choice([rand(-300,-260),rand(-60,80),rand(120,180)]);}
    if(inWater(x,z)||inShoppingStreet(x,z))continue;
    const c=new THREE.Mesh(new THREE.BoxGeometry(1.3,1.3,1.3),crateMat);
    c.position.y=.7;c.castShadow=true;
    const holder=new THREE.Group();holder.add(c);holder.position.set(x,0,z);
    addProp(holder,x,z,'crate');
    dynamicProps[dynamicProps.length-1].mesh.children[0].position.y=.7;
  }
  for(let i=0;i<22;i++){
    const x=choice([rand(HARBOR.x1-24,HARBOR.x1-5),rand(HARBOR.x2+5,HARBOR.x2+24),rand(-80,220)]);
    const z=x>HARBOR.x2&&x<HARBOR.x2+26?rand(HARBOR.z1+4,HARBOR.z2-6):rand(150,190);
    if(inWater(x,z))continue;
    const b=new THREE.Mesh(new THREE.CylinderGeometry(.62,.62,1.5,11),Math.random()<.4?barrelMat:barrelMat2);
    b.position.y=.78;b.castShadow=true;
    const holder=new THREE.Group();holder.add(b);holder.position.set(x,0,z);
    addProp(holder,x,z,Math.random()<.38?'explosive':'barrel');
  }
  for(let i=0;i<18;i++){
    const x=rand(-280,280),z=choice([rand(-280,-246),rand(96,150),rand(-40,40)]);
    if(inWater(x,z)||inShoppingStreet(x,z))continue;
    const cone=new THREE.Mesh(new THREE.ConeGeometry(.5,1.25,10),coneMat);
    cone.position.y=.65;cone.castShadow=true;
    const stripe=new THREE.Mesh(new THREE.CylinderGeometry(.34,.42,.3,10),new THREE.MeshBasicMaterial({color:0xffffff}));
    stripe.position.y=.72;cone.add?null:null;
    const holder=new THREE.Group();holder.add(cone);holder.add(stripe);stripe.position.y=.72;holder.position.set(x,0,z);
    addProp(holder,x,z,'cone');
  }
}
function buildClouds(){
  return; // wolken zitten nu in de hemel-shader
  const mat=new THREE.SpriteMaterial({map:softTex,color:0xffd9e8,transparent:true,opacity:.42,depthWrite:false});
  for(let i=0;i<12;i++){
    const g=new THREE.Group();
    for(let j=0;j<6;j++){
      const s=new THREE.Sprite(mat);
      s.position.set(rand(-26,26),rand(-3,4),rand(-7,7));
      s.scale.set(rand(34,64),rand(11,19),1);
      g.add(s);
    }
    g.position.set(rand(-520,520),rand(125,185),rand(-520,420));
    g.userData.speed=rand(1.2,3);
    scene.add(g);ships.push({group:g,type:'cloud',phase:0});
  }
}

/* ================= PERSONEN-MODEL ================= */
// Realistisch mensmodel: ca. 7,5 hoofden hoog, gelede ledematen (schouder, elleboog, heup, knie),
// gezicht met ogen, wenkbrauwen, neus, mond en oren, echte kleding en haar.
// Elk lichaamsdeel is één samengevoegde mesh met vertexkleuren: 10 draw calls per persoon.
const charMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.78,envMapIntensity:.3});
const _cm=new THREE.Matrix4(),_cq=new THREE.Quaternion(),_ce=new THREE.Euler(),_cs=new THREE.Vector3(),_cp=new THREE.Vector3(),_cc=new THREE.Color();
const CG={
  sph:new THREE.SphereGeometry(1,16,12),
  dome:new THREE.SphereGeometry(1,16,10,0,Math.PI*2,0,Math.PI*.5),
  dome2:new THREE.SphereGeometry(1,16,10,0,Math.PI*2,0,Math.PI*.64),
  jaw:new THREE.SphereGeometry(1,16,10,0,Math.PI*2,Math.PI*.7,Math.PI*.3),
  unitBox:new THREE.BoxGeometry(1,1,1),
};
// basis: voeg geometrie toe met kleur, positie, schaal en rotatie
function cadd(list,geo,color,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0){
  const g=geo.clone();
  g.applyMatrix4(_cm.compose(_cp.set(x,y,z),_cq.setFromEuler(_ce.set(rx,ry,rz)),_cs.set(sx,sy,sz)));
  _cc.set(color);
  const n=g.attributes.position.count,arr=new Float32Array(n*3);
  for(let i=0;i<n;i++){arr[i*3]=_cc.r;arr[i*3+1]=_cc.g;arr[i*3+2]=_cc.b;}
  g.setAttribute('color',new THREE.BufferAttribute(arr,3));
  list.push(g);
}
const cSph=(l,c,x,y,z,rx,ry,rz,rot=[0,0,0])=>cadd(l,CG.sph,c,x,y,z,rx,ry,rz,...rot);
const cBox=(l,c,x,y,z,w,h,d,rot=[0,0,0])=>cadd(l,CG.unitBox,c,x,y,z,w,h,d,...rot);
// capsule: straal r, cilinderlengte len; kx/kz = extra verbreding
function cCap(l,c,x,y,z,r,len,kx=1,kz=1,rot=[0,0,0]){
  const g=new THREE.CapsuleGeometry(r,len,6,14);
  cadd(l,g,c,x,y,z,kx,1,kz,...rot);g.dispose();
}
// afgeknotte cilinder met ellipsvormige doorsnede
function cCyl(l,c,x,y,z,rTop,rBot,h,kx=1,kz=1){
  const g=new THREE.CylinderGeometry(rTop,rBot,h,16,1);
  cadd(l,g,c,x,y,z,kx,1,kz);g.dispose();
}
function cseg(list,parent,x,y,z){
  const m=new THREE.Mesh(mergeGeometries(list),charMat);
  m.castShadow=true;m.position.set(x,y,z);parent.add(m);
  for(const g of list)g.dispose();
  return m;
}
const shade=(hex,f)=>_cc.set(hex).multiplyScalar(f).getHex();
// Kies een realistisch Rocketbox-persoon als de modellen geladen zijn; anders het procedurele model.
function makeCharacter(opts={}){
  if(PEOPLE.ready&&!opts.proc){
    const kind=opts.kind||(opts.outfit==='police'?'police':opts.female===true?'female':opts.female===false?'male':(Math.random()<.5?'female':'male'));
    return makeRealPerson(kind,opts.kind==='player'?1:rand(.95,1.03));
  }
  return makeProcCharacter(opts);
}
function makeProcCharacter({
  skin=0xe8b088,shirt=0x976e45,pants=0x22304a,hair=0x3a2a1a,scale=1,hairStyle=null,
  outfit=null,female=null,beard=null,cap=null,shoe=null,build=null,pw=1,bag=false,fade=false
}={}){
  const g=new THREE.Group();
  if(female===null)female=Math.random()<.5;
  if(!outfit)outfit=choice(['tee','tee','long','long','jacket','jacket','hoodie']);
  const style=hairStyle||(female?choice(['long','long','bun','short','curly']):choice(['short','short','short','buzz','buzz','curly','bald']));
  if(beard===null)beard=!female&&Math.random()<(style==='bald'?.5:.22);
  if(build===null)build=rand(.94,1.08);
  if(!shoe)shoe=choice([0x24221f,0x3a2a1c,0x1c1e26,0xe9e6df,0x4a4a52]);
  const eyeC=choice([0x3a2c20,0x4a5a6a,0x2c3e2a,0x1e1a18]);
  const skinD=shade(skin,.8),lip=shade(skin,.68),shirtD=shade(shirt,.75);
  const sw=(female?.9:1)*build,hw=(female?1.08:.98)*build;
  const shoulderX=.19*sw;
  const sleeveLong=outfit!=='tee';
  const puff=outfit==='puffer',cop=outfit==='police';
  const sr=puff?1.5:(outfit==='jacket'||outfit==='hoodie'||cop?1.16:1); // dikte mouwen

  /* ---- romp ---- */
  const T=[];
  cCap(T,shirt,0,1.02,0,.13,.12,1.12*sw,.78);                         // buik
  cCap(T,shirt,0,1.33,0,.15,.14,1.34*sw,.75);                         // borst en schouders
  cSph(T,pants,0,.93,0,.165*hw,.105,.125);                            // bekken
  cCyl(T,0x1d1c1f,0,1.0,0,1,1,.034,.157*sw,.112);                      // riem
  cCyl(T,skin,0,1.6,.004,.05,.056,.13);                                // nek
  if(female&&(outfit==='tee'||outfit==='long'))for(const s of [-1,1])cSph(T,shirt,s*.065,1.27,.08,.058,.05,.045);
  if(outfit==='jacket'){
    cCyl(T,shirt,0,.95,0,.152*sw*1.1,.168*hw*1.07,.28,1,.8);          // jaszoom
    cBox(T,shirtD,0,1.17,.118,.012,.44,.012);                          // rits
    for(const s of [-1,1])cBox(T,shirtD,s*.065,1.575,.075,.07,.03,.035,[0,0,s*.7]); // kraag
  }else if(outfit==='hoodie'){
    cCyl(T,shirt,0,.945,0,.145*sw*1.1,.165*hw*1.08,.17,1,.78);         // boord
    cSph(T,shirt,0,1.57,-.075,.115,.08,.09);                            // capuchon
    cBox(T,shirtD,0,1.04,.108,.16,.07,.035);                            // zak
  }else if(puff){
    // gewatteerde pufferjas: dik, met horizontale naden, hoge kraag en heuptas
    cCap(T,shirt,0,1.33,0,.17,.14,1.4*sw,.95);
    cCyl(T,shirt,0,1.0,0,.205*sw,.2*hw,.34,1.05,.84);
    for(const y of [1.5,1.4,1.3,1.2,1.1,1.0,.9])cCyl(T,shirtD,0,y,0,.215*sw,.215*sw,.012,1.04,.86);
    cCyl(T,shirt,0,1.595,0,.088,.098,.07,1,1);                          // hoge kraag
    cSph(T,shirt,0,1.57,-.09,.12,.08,.09);                              // capuchon
    cBox(T,shade(shirt,.6),0,1.15,.19,.002,.1,.002);
    cBox(T,0x161616,.0,1.12,.205,.012,.5,.008);                         // rits midden
    if(bag){
      cBox(T,0x111111,0,1.33,0,.36,.03,.28,[0,0,.75]);                    // draagband
      cBox(T,0x1a1a1c,.1,.99,.205,.15,.1,.06);                            // heuptas
      cBox(T,0x3a3a3e,.1,1.03,.238,.12,.012,.01);
    }
  }else if(cop){
    cCyl(T,shirt,0,.97,0,.16*sw,.172*hw,.22,1,.82);                      // jack
    cBox(T,0xf2d21e,0,1.4,.119,.3,.045,.012);                           // reflecterende band borst
    cBox(T,0xf2d21e,0,1.12,.121,.3,.045,.012);                           // reflecterende band buik
    cBox(T,0x1a1f26,0,1.0,0,.35,.07,.27);                                // koppel
    cBox(T,0x0e0e10,.17,.96,.055,.075,.17,.09);                          // holster
    cBox(T,0x0e0e10,-.17,.99,.04,.06,.12,.08);                           // portofoon/lamp
    cBox(T,0x1b4a9a,-.1,1.4,.123,.07,.045,.01);                          // embleem
    cBox(T,0x1a1f26,.085,1.36,.12,.05,.1,.02);                           // radio op borst
  }else{
    cCyl(T,shirt,0,1.565,.0,.072,.085,.04,1,.92);                       // boord shirt
  }
  const torso=cseg(T,g,0,0,0);

  /* ---- hoofd (draaipunt in de nek) ---- */
  const H=[];
  const hy=.125;
  cSph(H,skin,0,hy,0,.097,.121,.107);                                  // schedel
  cSph(H,skin,0,hy-.06,.022,.082,.07,.085);                            // kaak en kin
  for(const s of [-1,1]){
    cSph(H,skin,s*.097,hy,-.004,.013,.032,.024);                       // oren
    cSph(H,0xf1ede6,s*.036,hy+.012,.092,.0155,.0105,.011);            // oogwit
    cSph(H,eyeC,s*.036,hy+.012,.1,.0085,.0095,.006);                   // iris
    cBox(H,shade(hair,.85),s*.037,hy+.039,.096,.036,.0075,.01,[0,0,s*-.13*(female?.5:1)]); // wenkbrauw
    cSph(H,skinD,s*.036,hy+.003,.099,.02,.006,.007);                   // oogkas
  }
  cSph(H,shade(skin,.94),0,hy-.026,.108,.016,.027,.02);                // neus
  cSph(H,shade(skin,.9),0,hy-.043,.107,.021,.01,.014);                 // neusbasis
  cBox(H,lip,0,hy-.072,.1,.04,.0065,.012);                              // mond
  if(beard){
    cadd(H,CG.jaw,hair,0,hy-.044,.02,.085,.092,.09,0,0,0);              // baard onder de mond
    for(const s of [-1,1])cSph(H,hair,s*.074,hy-.045,.025,.02,.04,.04);   // bakkebaarden
    cBox(H,hair,0,hy-.061,.103,.042,.009,.012);                          // snor
  }
  const hc=hair;
  if(style==='short')cadd(H,CG.dome,hc,0,hy+.014,-.01,.104,.126,.116,-.32,0,0);
  else if(style==='buzz')cadd(H,CG.dome,shade(hc,.9),0,hy+.008,-.008,.1,.123,.11,-.3,0,0);
  else if(style==='curly'){
    cadd(H,CG.dome,hc,0,hy+.014,-.008,.108,.13,.12,-.3,0,0);
    for(let i=0;i<10;i++){const a=i/10*Math.PI*2;cSph(H,hc,Math.cos(a)*.078,hy+.09+Math.sin(i*2.3)*.012,Math.sin(a)*.085-.012,.04,.04,.04);}
    cSph(H,hc,0,hy+.12,-.01,.055,.04,.055);
  }else if(style==='long'){
    cadd(H,CG.dome2,hc,0,hy+.012,-.012,.107,.13,.12,-.34,0,0);
    cCap(H,hc,0,hy-.12,-.062,.098,.12,1.0,.6);                           // haar over de rug
    for(const s of [-1,1])cCap(H,hc,s*.098,hy-.07,-.03,.02,.07,1,2.2);   // lokken langs de oren
  }else if(style==='bun'){
    cadd(H,CG.dome,hc,0,hy+.014,-.01,.104,.126,.116,-.32,0,0);
    cSph(H,hc,0,hy+.118,-.07,.052,.048,.048);
  }
  if(fade)cadd(H,CG.dome,hc,0,hy+.022,-.012,.103,.118,.112,-.5,0,0);
  if(cop&&!cap)cap=0x1b2536;
  if(cap){
    cadd(H,CG.dome,cap,0,hy+.022,-.006,.112,.13,.124,-.06,0,0);
    cBox(H,shade(cap,.8),0,hy+.052,.112,.19,.012,.115,[.2,0,0]);          // klep
    if(cop){cBox(H,0xeef0f4,0,hy+.045,0,.222,.02,.236);cBox(H,0x1b4a9a,0,hy+.07,.0,.224,.016,.238);}  // blauw-witte band
  }
  const head=cseg(H,g,0,1.62,0);

  /* ---- armen: schouder -> elleboog ---- */
  function arm(side){
    const pivot=new THREE.Group();pivot.position.set(side*shoulderX,1.49,0);g.add(pivot);
    const U=[];
    cSph(U,shirt,0,0,0,.052*sr,.056*sr,.052*sr);                         // deltoïd
    cCap(U,sleeveLong?shirt:skin,0,-.16,0,.046*(sleeveLong?sr:1),.2);     // bovenarm
    if(puff)for(const y of [-.08,-.16,-.24])cCyl(U,shirtD,0,y,0,.05*sr,.05*sr,.01);
    if(!sleeveLong)cCap(U,shirt,0,-.065,0,.053,.05);                       // tee-mouw
    cseg(U,pivot,0,0,0);
    const elbow=new THREE.Group();elbow.position.y=-.305;pivot.add(elbow);
    const F=[];
    cSph(F,sleeveLong?shirt:skin,0,0,0,.046*(sleeveLong?sr:1),.046*(sleeveLong?sr:1),.046*(sleeveLong?sr:1)); // elleboog
    cCap(F,sleeveLong?shirt:skin,0,-.145,0,.039*(sleeveLong?sr:1),.17);   // onderarm
    cCyl(F,skin,0,-.255,0,.034,.034,.025);                                 // pols
    cSph(F,skin,0,-.318,.008,.036,.055,.026);                              // hand
    cSph(F,skin,side*-.028,-.31,.024,.011,.034,.013,[0,0,side*.25]);       // duim
    if(sleeveLong)cCyl(F,shirtD,0,-.245,0,.042*sr,.044*sr,.022);           // manchet
    if(puff)for(const y of [-.07,-.14,-.21])cCyl(F,shirtD,0,y,0,.041*sr,.041*sr,.01);
    cseg(F,elbow,0,0,0);
    return {pivot,elbow};
  }
  /* ---- benen: heup -> knie ---- */
  function leg(side){
    const pivot=new THREE.Group();pivot.position.set(side*.09*hw,.9,0);g.add(pivot);
    const Th=[];
    cSph(Th,pants,0,-.01,0,.088,.088,.088);                                // heup
    cCyl(Th,pants,0,-.225,0,.088*pw,.066*pw,.43);                            // bovenbeen
    cSph(Th,pants,0,-.45,0,.066*pw,.066*pw,.066*pw);                        // knie
    cseg(Th,pivot,0,0,0);
    const knee=new THREE.Group();knee.position.y=-.45;pivot.add(knee);
    const S=[];
    cCyl(S,pants,0,-.19,0,.06*pw,.043+.03*(pw-1)*3,.36);                    // onderbeen (wijd)
    if(pw<=1)cSph(S,pants,0,-.12,-.012,.057,.095,.06);                         // kuit
    cCap(S,shoe,0,-.405,.05,.047,.125,1.05,.85,[Math.PI/2,0,0]);            // schoen
    if(cop)cCyl(S,0x0c0c0e,0,-.33,0,.052,.05,.16);                         // laars
    cBox(S,shade(shoe,.35),0,-.442,.052,.098,.014,.262);                   // zool
    cCyl(S,shade(shoe,1.12),0,-.375,0,.047,.047,.04);                      // schoenrand
    cseg(S,knee,0,0,0);
    return {pivot,knee};
  }
  const aL=arm(-1),aR=arm(1),lL=leg(-1),lR=leg(1);
  g.scale.setScalar(scale);
  const ch={group:g,armL:aL.pivot,armR:aR.pivot,elbowL:aL.elbow,elbowR:aR.elbow,legL:lL.pivot,legR:lR.pivot,kneeL:lL.knee,kneeR:lR.knee,torso,head};
  poseReset(ch);
  return ch;
}
function animateWalk(ch,phase,amp=1){
  if(ch.real){ch.want='auto';return;}
  const s=Math.sin(phase)*.75*amp,c=Math.cos(phase);
  ch.legL.rotation.x=s;ch.legR.rotation.x=-s;
  ch.armL.rotation.x=-s*.8;ch.armR.rotation.x=s*.8;
  // knie buigt alleen als het been naar voren zwaait; elleboog volgt de arm
  ch.kneeL.rotation.x=Math.max(0,-c)*.95*amp;ch.kneeR.rotation.x=Math.max(0,c)*.95*amp;
  ch.elbowL.rotation.x=-(.18+Math.max(0,s)*.7*amp);ch.elbowR.rotation.x=-(.18+Math.max(0,-s)*.7*amp);
  ch.torso.rotation.y=s*.12;ch.head.rotation.y=-s*.08;
}
function poseSeated(ch){
  if(ch.real){ch.want='sit';return;}
  ch.legL.rotation.x=-1.45;ch.legR.rotation.x=-1.45;
  ch.kneeL.rotation.x=1.5;ch.kneeR.rotation.x=1.5;
  ch.armL.rotation.x=-.95;ch.armR.rotation.x=-.95;
  ch.armL.rotation.z=.25;ch.armR.rotation.z=-.25;
  ch.elbowL.rotation.x=-.7;ch.elbowR.rotation.x=-.7;
  ch.torso.rotation.y=0;ch.head.rotation.y=0;
}
function poseReset(ch){
  if(ch.real){ch.want='auto';return;}
  ch.legL.rotation.set(0,0,0);ch.legR.rotation.set(0,0,0);
  ch.kneeL.rotation.set(0,0,0);ch.kneeR.rotation.set(0,0,0);
  ch.armL.rotation.set(0,0,.06);ch.armR.rotation.set(0,0,-.06);
  ch.elbowL.rotation.set(-.15,0,0);ch.elbowR.rotation.set(-.15,0,0);
  ch.torso.rotation.set(0,0,0);ch.head.rotation.set(0,0,0);
}

/* ================= VOERTUIGEN ================= */
// Realistisch Nederlands straatbeeld: veel grijs, zilver, zwart en wit, af en toe donkerblauw/rood.
const carColors=[0xb4b8bb,0x6c7176,0x1b1d20,0xe7e7e3,0x26354a,0x5a1d1f,0x3a463d,0x8d8a83,0x2f3236,0xcfd1d1,0x4b5864,0x1b1d20,0xb4b8bb,0x7a2a22];
const glassMat=new THREE.MeshStandardMaterial({color:0x22384f,roughness:.06,metalness:.85,transparent:true,opacity:.78,envMapIntensity:1.5});
// Band met afgeronde wang (lathe) + lichtmetalen velg met 5 spaken.
const tireGeo=(()=>{const pts=[];for(let i=0;i<=10;i++){const a=-Math.PI/2+i/10*Math.PI;pts.push(new THREE.Vector2(.3+Math.cos(a)*.06,Math.sin(a)*.125));}
  pts.unshift(new THREE.Vector2(.235,-.12));pts.push(new THREE.Vector2(.235,.12));
  const g=new THREE.LatheGeometry(pts,24);g.rotateZ(Math.PI/2);return g;})();
const hubGeo=(()=>{const parts=[];
  const barrel=new THREE.CylinderGeometry(.245,.245,.24,20,1,true);barrel.rotateZ(Math.PI/2);parts.push(barrel);
  for(const sx of [-1,1]){
    const face=new THREE.CircleGeometry(.075,10);face.rotateY(sx*Math.PI/2);face.translate(sx*.13,0,0);parts.push(face);
    const lip=new THREE.TorusGeometry(.235,.018,4,20);lip.rotateY(Math.PI/2);lip.translate(sx*.115,0,0);parts.push(lip);
    for(let i=0;i<5;i++){const sp=new THREE.BoxGeometry(.03,.2,.06);sp.translate(0,.12,0);sp.rotateX(i/5*Math.PI*2);sp.translate(sx*.11,0,0);parts.push(sp);}
  }
  const dish=new THREE.CylinderGeometry(.2,.2,.18,20);dish.rotateZ(Math.PI/2);parts.push(dish);
  return mergeGeos(parts);})();
const hubDarkMat=new THREE.MeshStandardMaterial({color:0x2a2c2f,roughness:.5,metalness:.6});
const tireMat=new THREE.MeshStandardMaterial({color:0x15161a,roughness:.95,envMapIntensity:.25});
const hubMat=new THREE.MeshStandardMaterial({color:0xbdc4d2,roughness:.25,metalness:.9,envMapIntensity:1.1});
const headLampGeo=new THREE.BoxGeometry(.46,.13,.07);
const tailLampGeo=new THREE.BoxGeometry(.5,.13,.07);
const mirrorGeo=(()=>{const a=new THREE.BoxGeometry(.06,.05,.14);a.translate(-.05,0,0);const b=new THREE.BoxGeometry(.06,.13,.2);b.translate(-.11,.02,0);return mergeGeos([a,b]);})();
const plasticMat=new THREE.MeshStandardMaterial({color:0x1d1f22,roughness:.75,envMapIntensity:.3});
const wellMat=new THREE.MeshStandardMaterial({color:0x0d0e10,roughness:1,side:THREE.BackSide});
const seamMat=new THREE.MeshBasicMaterial({color:0x101113});
// Nederlands kenteken (geel, EU-band met NL), taxi's lichtblauw.
const PLATE_L='BDFGHJKLNPRSTVXZ';
function plateText(){
  const L=()=>PLATE_L[randInt(0,PLATE_L.length-1)],D=()=>String(randInt(0,9));
  const f=choice(['99-XXX-9','9-XXX-99','XX-999-X','X-999-XX','XXX-99-X','99-XX-XX']);
  return f.replace(/9/g,D).replace(/X/g,L);
}
const plateCache=new Map();
function plateMat(text,taxi=false){
  const key=text+taxi;
  if(plateCache.has(key))return plateCache.get(key);
  const t=canvasTex(256,56,(x,w,h)=>{
    x.fillStyle=taxi?'#8fc3ea':'#f2c418';x.fillRect(0,0,w,h);
    x.fillStyle='#003399';x.fillRect(0,0,30,h);
    x.fillStyle='#ffcc00';for(let i=0;i<12;i++){const a=i/12*Math.PI*2;x.fillRect(15+Math.cos(a)*8-1,17+Math.sin(a)*8-1,2.4,2.4);}
    x.fillStyle='#fff';x.font='bold 15px Arial';x.textAlign='center';x.fillText('NL',15,47);
    x.fillStyle='#111';x.font='bold 40px "Arial Narrow", Arial';x.textAlign='center';x.textBaseline='middle';x.fillText(text,143,30,214);
    x.strokeStyle='#111';x.lineWidth=3;x.strokeRect(1.5,1.5,w-3,h-3);
  });
  const m=new THREE.MeshStandardMaterial({map:t,roughness:.4,metalness:.1,envMapIntensity:.4});
  if(plateCache.size>160)plateCache.clear();
  plateCache.set(key,m);return m;
}
const plateGeo=new THREE.PlaneGeometry(.52,.114);
// Plattegrond-afronding en 'tumblehome': carrosserie loopt naar boven en naar de hoeken toe in.
function shapeCarGeo(geo,len,wid,belt,pinchTop=.1){
  const p=geo.attributes.position,h=len/2;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const nz=Math.abs(z)/h;
    let k=1-.16*Math.pow(clamp((nz-.72)/.28,0,1),2);
    k*=1-pinchTop*clamp((y-belt*.75)/.55,0,1);
    k*=1-.05*clamp((.32-y)/.15,0,1);
    p.setX(i,x*k);
  }
  geo.computeVertexNormals();
}
const cargoTex=canvasTex(256,256,(x,w,h)=>{
  x.fillStyle='#e8ecf2';x.fillRect(0,0,w,h);
  for(let xx=0;xx<w;xx+=18){x.fillStyle='rgba(90,100,120,.35)';x.fillRect(xx,0,3,h);x.fillStyle='rgba(255,255,255,.25)';x.fillRect(xx+3,0,2,h);}
  x.fillStyle='rgba(20,32,54,.85)';x.fillRect(0,0,w,10);x.fillRect(0,h-10,w,10);
  speckle(x,w,h,300,['rgba(80,70,50,.5)','rgba(0,0,0,.4)'],2);
},3,1);
const cargoMat=new THREE.MeshStandardMaterial({map:cargoTex,bumpMap:cargoTex,bumpScale:.4,roughness:.5,metalness:.3,envMapIntensity:.5});
function makeWheel(parent,x,y,z,front){
  const pivot=new THREE.Group();pivot.position.set(x,y,z);parent.add(pivot);
  const spin=new THREE.Group();spin.scale.setScalar(Math.max(.6,y/.36));pivot.add(spin);
  const tire=new THREE.Mesh(tireGeo,tireMat);tire.castShadow=true;spin.add(tire);
  const hub=new THREE.Mesh(hubGeo,parent.userData.rimMat||hubMat);spin.add(hub);
  return {pivot,spin,front};
}
function extrudedProfile(pts,width,mat,bev=.055){
  const shape=new THREE.Shape();
  shape.moveTo(pts[0][0],pts[0][1]);
  for(let i=1;i<pts.length;i++)shape.lineTo(pts[i][0],pts[i][1]);
  shape.closePath();
  const geo=new THREE.ExtrudeGeometry(shape,{depth:Math.max(.4,width-bev*2),bevelEnabled:true,bevelThickness:bev,bevelSize:bev,bevelSegments:2,steps:1});
  geo.rotateY(-Math.PI/2); // vorm-X (voorwaarts) -> +Z; extrude-diepte -> breedte over X
  geo.computeBoundingBox();
  const bb=geo.boundingBox;
  geo.translate(-(bb.min.x+bb.max.x)/2,0,-(bb.min.z+bb.max.z)/2);
  const m=new THREE.Mesh(geo,mat);m.castShadow=true;m.receiveShadow=true;return m;
}
function bodyProfile(len,belt,noseY,rearY,bot=.2,arches=null){
  const h=len/2;
  // afgeronde achterkant, kofferdeksel, gewelfde motorkap en schuine neus
  const pts=[[-h+.1,bot],[-h,bot+.12],[-h-.02,rearY-.22],[-h+.02,rearY-.04],[-h+.14,rearY],[-h*.62,belt*.99],[-h*.42,belt],[h*.30,belt*.97],[h*.55,(belt+noseY)/2+.03],[h-.3,noseY+.02],[h-.08,noseY-.08],[h,noseY-.28],[h+.01,bot+.14],[h-.08,bot]];
  if(arches)for(const [wz,r,cy] of arches){
    const a0=Math.asin(clamp((bot-cy)/r,-1,1));
    for(let i=0;i<=10;i++){const a=a0+(Math.PI-2*a0)*i/10;pts.push([wz+Math.cos(a)*r,cy+Math.sin(a)*r]);}
  }
  return pts;
}
function cabinProfile(frontZ,rearZ,bot,top,slopeF,slopeR){
  return [[rearZ,bot],[rearZ+slopeR*.35,top],[frontZ-slopeF,top],[frontZ,bot+.02]];
}
function makeVehicleMesh(type,colorHex,isPolice){
  const g=new THREE.Group();
  const bodyMat=new THREE.MeshStandardMaterial({color:isPolice?0xf4f6f8:colorHex,roughness:.3,metalness:.55,envMapIntensity:.95});
  const accentMat=new THREE.MeshStandardMaterial({color:isPolice?0x14418c:colorHex,roughness:.38,metalness:.5,envMapIntensity:.8});
  let len=4.5,wid=1.95,cabZ=0,cabLen=2.2,wheelR=.36;
  if(type==='hatch'){len=3.9;cabLen=2.5;}
  if(type==='sports'){len=4.3;wid=2.0;cabLen=1.9;}
  if(type==='convertible'){len=4.3;wid=2.0;cabLen=1.8;}
  if(type==='pickup'){len=5.3;cabZ=1.2;cabLen=1.9;}
  if(type==='taxi'){len=4.6;}
  if(type==='truck'){len=8.2;wid=2.3;wheelR=.46;}
  const isTruck=type==='truck',isSports=type==='sports'||type==='convertible',isPickup=type==='pickup';
  const beltY=isSports?.72:.94;
  let cabTopY=1.5;
  g.userData.rimMat=Math.random()<.4?hubDarkMat:hubMat;
  const wzF0=len/2-(isTruck?1.1:.95),wzB0=isTruck?-2.6:-len/2+.95;
  if(!isTruck){
    const archR=wheelR+.075;
    const body=extrudedProfile(bodyProfile(len,beltY,isSports?.56:.78,isSports?.66:.86,isSports?.19:.24,[[wzF0,archR,wheelR],[wzB0,archR,wheelR]]),wid,bodyMat,isSports?.06:.05);
    shapeCarGeo(body.geometry,len,wid,beltY,.06);
    body.geometry=toCreasedNormals(body.geometry,.7);
    g.add(body);
    // donkere wielkasten
    for(const wz of [wzF0,wzB0]){
      const wg=new THREE.CylinderGeometry(archR-.01,archR-.01,wid-.12,14,1,true,0,Math.PI);wg.rotateZ(Math.PI/2);
      const well=new THREE.Mesh(wg,wellMat);
      well.position.set(0,wheelR,wz);g.add(well);
    }
    // deurnaden + portiergrepen
    for(const sd of [-1,1]){
      for(const dz of [cabZ+cabLen*.5-.1,cabZ-.05,cabZ-cabLen*.5+.1].slice(0,type==='sports'||type==='convertible'?2:3)){
        const seam=new THREE.Mesh(new THREE.BoxGeometry(.01,beltY-.36,.02),seamMat);
        seam.position.set(sd*(wid/2+.005),(beltY+.3)/2+.02,dz);g.add(seam);
      }
      for(const dz of [cabZ+.2,cabZ-cabLen*.42+.1]){
        const hd=new THREE.Mesh(new THREE.BoxGeometry(.03,.035,.16),hubMat);
        hd.position.set(sd*(wid/2+.01),beltY-.12,dz);g.add(hd);
      }
      const sill=new THREE.Mesh(new THREE.BoxGeometry(.04,.1,Math.max(.3,wzF0-wzB0-1.05)),plasticMat);
      sill.position.set(sd*(wid/2-.02),.3,(wzF0+wzB0)/2);g.add(sill);
    }
  }
  // cabine (glasprofiel + dakplaat in carrosseriekleur)
  function addCabin(front,rear,bot,top,slopeF,slopeR,cabWid){
    const cab=extrudedProfile(cabinProfile(front,rear,bot,top,slopeF,slopeR),cabWid,glassMat,.05);
    {const p=cab.geometry.attributes.position;for(let i=0;i<p.count;i++){const t=clamp((p.getY(i)-bot)/(top-bot),0,1);p.setX(i,p.getX(i)*(1-.14*t));}cab.geometry=toCreasedNormals(cab.geometry,.6);}
    g.add(cab);
    // A/B/C-stijlen in carrosseriekleur
    for(const sd of [-1,1]){
      const pil=new THREE.Mesh(new THREE.BoxGeometry(.05,top-bot,.09),bodyMat);
      pil.position.set(sd*(cabWid/2-.05)*(1-.07),(top+bot)/2,(front+rear)/2-.05);pil.rotation.z=sd*.14;g.add(pil);
      const mir=new THREE.Mesh(mirrorGeo,bodyMat);mir.position.set(sd*(wid/2-.02),bot+.02,front-.12);mir.scale.x=-sd;g.add(mir);
    }
    const rF=front-slopeF,rR=rear+slopeR*.35;
    const roof=new THREE.Mesh(new THREE.BoxGeometry(cabWid*.8,.07,Math.max(.4,rF-rR)),bodyMat);
    roof.position.set(0,top+.045,(rF+rR)/2);roof.castShadow=true;g.add(roof);
    cabTopY=top+.1;
  }
  if(type==='sedan'||type==='taxi')addCabin(cabZ+cabLen/2,cabZ-cabLen/2,.86,1.46,.95,.75,wid*.84);
  if(type==='hatch')addCabin(cabZ+cabLen/2,cabZ-cabLen/2,.86,1.48,.75,.3,wid*.84);
  if(type==='sports')addCabin(cabZ+cabLen/2,cabZ-cabLen/2,.66,1.16,1.0,.7,wid*.82);
  if(isPickup)addCabin(cabZ+cabLen/2,cabZ-cabLen/2,.9,1.52,.85,.45,wid*.84);
  if(type==='convertible'){
    const tub=new THREE.Mesh(new THREE.BoxGeometry(wid*.8,.22,cabLen),new THREE.MeshStandardMaterial({color:0x2a2d36,roughness:.85,envMapIntensity:.3}));
    tub.position.set(0,.8,cabZ);g.add(tub);
    const seatMat=new THREE.MeshStandardMaterial({color:0x5a1f28,roughness:.8,envMapIntensity:.3});
    for(const sd of [-1,1]){
      const base=new THREE.Mesh(new THREE.BoxGeometry(.56,.14,.55),seatMat);
      base.position.set(sd*.44,.86,cabZ-.22);g.add(base);
      const back=new THREE.Mesh(new THREE.BoxGeometry(.56,.62,.13),seatMat);
      back.position.set(sd*.44,1.12,cabZ-.5);back.rotation.x=-.16;g.add(back);
    }
    const wheel=new THREE.Mesh(new THREE.TorusGeometry(.14,.028,6,16),darkMat);
    wheel.position.set(-.44,1.14,cabZ+cabLen/2-.38);wheel.rotation.x=-.85;g.add(wheel);
    const shield=new THREE.Mesh(new THREE.BoxGeometry(wid*.78,.62,.06),glassMat);
    shield.position.set(0,1.1,cabZ+cabLen/2+.02);shield.rotation.x=-.32;g.add(shield);
    cabTopY=1.05;
  }
  if(isPickup){
    const bedZ=-1.32,bedLen=2.62;
    const floor=new THREE.Mesh(new THREE.BoxGeometry(wid*.86,.1,bedLen),darkMat);
    floor.position.set(0,.97,bedZ);g.add(floor);
    for(const sd of [-1,1]){
      const wall=new THREE.Mesh(new THREE.BoxGeometry(.09,.52,bedLen),bodyMat);
      wall.position.set(sd*(wid/2-.13),1.22,bedZ);wall.castShadow=true;g.add(wall);
    }
    const frontW=new THREE.Mesh(new THREE.BoxGeometry(wid*.86,.52,.09),bodyMat);
    frontW.position.set(0,1.22,bedZ+bedLen/2);g.add(frontW);
    const tail=new THREE.Mesh(new THREE.BoxGeometry(wid*.86,.52,.09),bodyMat);
    tail.position.set(0,1.22,bedZ-bedLen/2);g.add(tail);
  }
  if(isTruck){
    const cabPts=[[len/2-2.35,.22],[len/2-2.3,2.02],[len/2-1.55,2.12],[len/2-.7,1.02],[len/2,.82],[len/2-.03,.22]];
    g.add(extrudedProfile(cabPts,wid*.96,accentMat,.06));
    const shield=new THREE.Mesh(new THREE.BoxGeometry(wid*.8,.85,.08),glassMat);
    shield.position.set(0,1.57,len/2-1.08);shield.rotation.x=-.66;g.add(shield);
    const cargoLen=len-2.85;
    const cargo=new THREE.Mesh(new THREE.BoxGeometry(wid,2.55,cargoLen),cargoMat);
    cargo.position.set(0,1.98,-len/2+cargoLen/2+.12);cargo.castShadow=true;cargo.receiveShadow=true;g.add(cargo);
    const cargoZ=-len/2+cargoLen/2+.12;
    const brand=textPlane(choice(['MAASLINE','HAVEN EXPRESS','DELTA','SCHIE']),5.6,1,{bg:'#14418c',fg:'#fff',w:512,h:96});
    brand.position.set(wid/2+.03,2.2,cargoZ);brand.rotation.y=Math.PI/2;g.add(brand);
    const brand2=brand.clone();brand2.position.set(-wid/2-.03,2.2,cargoZ);brand2.rotation.y=-Math.PI/2;g.add(brand2);
    cabTopY=2.18;
  }
  if(type==='sports'||type==='convertible'){
    const spoiler=new THREE.Mesh(new THREE.BoxGeometry(wid*.92,.07,.5),accentMat);
    spoiler.position.set(0,beltY+.22,-len/2+.32);spoiler.castShadow=true;g.add(spoiler);
    for(const sd of [-1,1]){
      const strut=new THREE.Mesh(new THREE.BoxGeometry(.07,.24,.07),darkMat);
      strut.position.set(sd*(wid/4),beltY+.08,-len/2+.32);g.add(strut);
    }
  }
  if(isPolice){
    const stripeMat=new THREE.MeshStandardMaterial({color:0x14418c,roughness:.4,metalness:.4,envMapIntensity:.7});
    for(const sd of [-1,1]){
      const stripe=new THREE.Mesh(new THREE.BoxGeometry(.05,.44,len*.76),stripeMat);
      stripe.position.set(sd*(wid/2+.015),beltY-.28,0);g.add(stripe);
      const stripe2=new THREE.Mesh(new THREE.BoxGeometry(.05,.1,len*.76),new THREE.MeshStandardMaterial({color:0xf2a71b,roughness:.4}));
      stripe2.position.set(sd*(wid/2+.016),beltY-.56,0);g.add(stripe2);
    }
    const txtT=signTexture('POLITIE',{bg:'#f4f6f8',fg:'#14418c',w:256,h:64});
    for(const sd of [-1,1]){
      const tp=new THREE.Mesh(new THREE.PlaneGeometry(2.6,.62),new THREE.MeshBasicMaterial({map:txtT}));
      tp.position.set(sd*(wid/2+.06),beltY-.28,0);tp.rotation.y=sd*Math.PI/2;g.add(tp);
    }
  }
  if(type==='taxi'){
    const signT=textPlane('TAXI',1.1,.42,{bg:'#15161a',fg:'#ffd23c',w:256,h:96});
    signT.position.set(0,cabTopY+.28,cabZ);g.add(signT);
    const signB=textPlane('TAXI',1.1,.42,{bg:'#15161a',fg:'#ffd23c',w:256,h:96});
    signB.position.set(0,cabTopY+.28,cabZ+.05);signB.rotation.y=Math.PI;g.add(signB);
  }
  // grille + bumpers
  const grille=new THREE.Mesh(new THREE.BoxGeometry(wid*.52,.15,.06),darkMat);
  grille.position.set(0,isTruck?.95:(isSports?.46:.6),len/2+.045);g.add(grille);
  for(const sd of [1,-1]){
    const bump=new THREE.Mesh(new THREE.BoxGeometry(wid*.9,.2,.14),isTruck?darkMat:bodyMat);
    bump.position.set(0,sd>0?.42:.44,sd*(len/2-.02));bump.castShadow=true;g.add(bump);
    const lip=new THREE.Mesh(new THREE.BoxGeometry(wid*.86,.08,.12),plasticMat);
    lip.position.set(0,.29,sd*(len/2-.04));g.add(lip);
    const pl=new THREE.Mesh(plateGeo,plateMat(g.userData.plate||(g.userData.plate=plateText()),type==='taxi'));
    pl.position.set(0,sd>0?.43:.6,sd*(len/2+(isTruck?.06:.06)));if(sd<0)pl.rotation.y=Math.PI;g.add(pl);
  }
  // verlichting
  const headMat=new THREE.MeshStandardMaterial({color:0xfff6d8,emissive:0xffedb5,emissiveIntensity:.25,envMapIntensity:.6});
  const tailMat=new THREE.MeshStandardMaterial({color:0x8a0f18,emissive:0xff1020,emissiveIntensity:.35,envMapIntensity:.5});
  const headY=isTruck?.95:(isSports?.5:.62);
  for(const sd of [-1,1]){
    const hl=new THREE.Mesh(headLampGeo,headMat);
    hl.position.set(sd*(wid/2-.34),headY,len/2+.03);g.add(hl);
    const tl=new THREE.Mesh(tailLampGeo,tailMat);
    hl.position.z=len/2-.01;hl.rotation.y=-sd*.18;
    tl.position.set(sd*(wid/2-.34),headY+.12,-len/2-.02);g.add(tl);
  }
  // wielen
  const wheels=[];
  const wzF=wzF0,wzB=wzB0;
  for(const [wx,wz,front] of [[-wid/2+.1,wzF,true],[wid/2-.1,wzF,true],[-wid/2+.1,wzB,false],[wid/2-.1,wzB,false]]){
    const w=makeWheel(g,wx,wheelR,wz,front);wheels.push(w);
  }
  // politielichtbalk
  let lightbar=null;
  if(isPolice){
    lightbar=new THREE.Group();lightbar.position.set(0,cabTopY+.14,0);g.add(lightbar);
    const barBox=new THREE.Mesh(new THREE.BoxGeometry(1.5,.22,.5),darkMat);lightbar.add(barBox);
    const redM=new THREE.MeshStandardMaterial({color:0xff1020,emissive:0xff1020,emissiveIntensity:2.4});
    const blueM=new THREE.MeshStandardMaterial({color:0x2266ff,emissive:0x2266ff,emissiveIntensity:2.4});
    const rl=new THREE.Mesh(new THREE.BoxGeometry(.68,.3,.44),redM);rl.position.x=-.38;lightbar.add(rl);
    const bl=new THREE.Mesh(new THREE.BoxGeometry(.68,.3,.44),blueM);bl.position.x=.38;lightbar.add(bl);
    const glowR=glowSprite('rgba(255,30,50,.8)');glowR.scale.set(4.5,4.5,1);glowR.position.set(-.4,.15,0);lightbar.add(glowR);
    const glowB=glowSprite('rgba(60,120,255,.8)');glowB.scale.set(4.5,4.5,1);glowB.position.set(.4,.15,0);lightbar.add(glowB);
    lightbar.userData={redM,blueM,glowR,glowB};
  }
  // koplamp: emissive-materialen volstaan; de echte bundel is de gedeelde headSpot (zie boven)
  g.userData.parts={wheels,headMat,tailMat,lightbar,cabZ};
  return g;
}
function spawnVehicle(type,x,z,yaw,driver,colorHex,isPolice=false){
  const isTruck=type==='truck';
  const mesh=makeVehicleMesh(type,colorHex,isPolice);
  mesh.position.set(x,groundHeight(x,z),z);mesh.rotation.y=yaw;
  scene.add(mesh);
  const spec={
    hatch:{max:25,acc:11,len:3.9,wid:1.9},
    sports:{max:44,acc:19,len:4.3,wid:2.0},
    convertible:{max:42,acc:18,len:4.3,wid:2.0},
    pickup:{max:31,acc:12,len:5.3,wid:2.0},
    taxi:{max:30,acc:12,len:4.6,wid:2.0},
    truck:{max:20,acc:7,len:8.2,wid:2.3},
    sedan:{max:32,acc:13,len:4.5,wid:1.95},
  }[type]||{max:32,acc:13,len:4.5,wid:1.95};
  const v={
    group:mesh,type,yaw,speed:0,steer:0,health:100,
    maxSpeed:spec.max*(isPolice?1.18:rand(.92,1.05)),accel:spec.acc,len:spec.len,wid:spec.wid,
    driver,color:colorHex,isPolice,
    node:null,prevNode:null,targetNode:null,path:null,pathIdx:0,
    stuckT:0,reverseT:0,hitCool:0,smokeT:0,hornT:rand(4,20),
    desiredSpeed:0,marked:false,wrecked:false,
  };
  mesh.userData.vehicle=v;
  vehicles.push(v);
  return v;
}
function removeVehicle(v){
  scene.remove(v.group);
  const i=vehicles.indexOf(v);if(i>=0)vehicles.splice(i,1);
}
function vehicleForward(v){return new THREE.Vector3(Math.sin(v.yaw),0,Math.cos(v.yaw));}
function vehicleRight(v){return new THREE.Vector3(Math.cos(v.yaw),0,-Math.sin(v.yaw));}
function laneOffsetPoint(node,headingVec,side=3.4){
  const yaw=Math.atan2(headingVec.x,headingVec.z);
  const rx=Math.cos(yaw),rz=-Math.sin(yaw);
  return {x:node.x+rx*side,z:node.z+rz*side};
}
/* ---- verkeer spawnen ---- */
let trafficTarget=15;
function spawnTrafficCar(nearPlayer=true){
  const pp=player.group.position;
  for(let tries=0;tries<30;tries++){
    const n=choice(nodeList);if(!n||n.neighbors.length===0)continue;
    const d=dist2d(n.x,n.z,pp.x,pp.z);
    if(nearPlayer&&(d<70||d>320))continue;
    if(!nearPlayer&&d<130)continue;
    const nbKey=choice(n.neighbors);const nb=nodes.get(nbKey);if(!nb)continue;
    const hv=new THREE.Vector3(nb.x-n.x,0,nb.z-n.z).normalize();
    const yaw=Math.atan2(hv.x,hv.z);
    const p=laneOffsetPoint(n,hv);
    const type=choice(['sedan','sedan','hatch','hatch','taxi','pickup','sports','convertible','truck']);
    const col=type==='taxi'?0x16171a:choice(carColors);
    const v=spawnVehicle(type,p.x,p.z,yaw,'traffic',col,false);
    v.node=nodeKey(n.x,n.z);v.prevNode=null;v.targetNode=nbKey;
    return v;
  }
  return null;
}
function spawnParkedCars(){
  let placed=0,tries=0;
  while(placed<48&&tries<600){
    tries++;
    const n=choice(nodeList);if(!n.neighbors.length)continue;
    const nb=nodes.get(choice(n.neighbors));
    // punt langs het segment, niet te dicht bij kruispunt
    const t=rand(.28,.72);
    const x=lerp(n.x,nb.x,t),z=lerp(n.z,nb.z,t);
    if(inWater(x,z))continue;
    if(Math.abs(bridgeHeightAt(x,z))>0&&!isBridgeX(x))continue;
    // harbors bruggen overslaan bij waterkades
    const hv=new THREE.Vector3(nb.x-n.x,0,nb.z-n.z).normalize();
    const yaw=Math.atan2(hv.x,hv.z);
    const right={x:Math.cos(yaw),z:-Math.sin(yaw)};
    const side=Math.random()<.5?-4.8:4.8;
    const px=x+right.x*side,pz=z+right.z*side;
    if(inWater(px,pz))continue;
    // niet in gebouwen (grove check via windstreken)
//    if(pointInAnyCollider(px,pz,3))continue;
    if(pointInAnyCollider(px,pz,2.6))continue;
    let clash=false;
    for(const v of vehicles)if(dist2d(px,pz,v.group.position.x,v.group.position.z)<7){clash=true;break;}
    if(clash)continue;
    const type=choice(['sedan','hatch','hatch','pickup','sports','convertible','taxi']);
    const col=type==='taxi'?0x16171a:choice(carColors);
    spawnVehicle(type,px,pz,yaw,'parked',col,false);
    placed++;
  }
}
function pointInAnyCollider(x,z,pad2=0){
  for(const c of colliders){
    if(x>c.x1-pad2&&x<c.x2+pad2&&z>c.z1-pad2&&z<c.z2+pad2)return true;
  }
  return false;
}
/* ================= SPELER / STATUS ================= */
const G={
  started:false,paused:false,mapOpen:false,dead:false,
  timeMinutes:14*60+12,elapsed:0,
  wantedPoints:0,hiddenT:0,busted:0,bustedWarned:false,
  radioName:'',saveDirty:false,saveT:0,
  crimeCool:{},ambientTalkT:8,
};
const CAM={yaw:2.6,pitch:.34,dist:9.5,targetDist:9.5,shake:0,autoT:0,targetPos:new THREE.Vector3(),init:false};
const player={
  group:null,ch:null,yaw:Math.PI,mode:'foot',vehicle:null,
  health:100,armor:0,money:250,walkPhase:0,
  jumpY:0,vy:0,onGround:true,jumpQueued:false,
  punchAnim:0,punchCool:0,lastHurt:-99,vel:new THREE.Vector3(),lastPos:new THREE.Vector3(),
  enterCandidate:null,hasPackage:false,carHitCool:0,
};
function createPlayer(){
  const ch=makeCharacter({skin:0xc99a78,shirt:0x141416,pants:0xe9e8e4,hair:0x15110f,hairStyle:'short',
    kind:'player',outfit:'puffer',female:false,beard:true,fade:true,bag:true,shoe:0xf4f2ec,build:1.0,pw:1.45,scale:.97});
  const shade=canvasTex(128,128,c=>{
    const radial=c.createRadialGradient(64,64,0,64,64,64);
    radial.addColorStop(0,'rgba(19,15,12,.64)');radial.addColorStop(1,'rgba(19,15,12,0)');
    c.fillStyle=radial;c.fillRect(0,0,128,128);
  });
  const contact=new THREE.Mesh(new THREE.PlaneGeometry(1.35,.86),new THREE.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false}));
  contact.rotation.x=-Math.PI/2;contact.position.y=.035;ch.group.add(contact);ch.contact=contact;

  player.ch=ch;player.group=ch.group;
  player.group.position.set(start.x,.116,start.z);
  player.group.rotation.y=player.yaw;
  player.lastPos.copy(player.group.position);
  scene.add(player.group);
}
function addMoney(n,quiet=false){
  player.money=Math.max(0,Math.round(player.money+n));
  G.saveDirty=true;
  if(n>0&&!quiet)AudioSys.cash();
}
function damagePlayer(amount,attackerPos){
  if(!G.started||G.dead||amount<=0)return;
  let rem=amount;
  if(player.armor>0){
    const absorbed=Math.min(player.armor,rem*.7);
    player.armor-=absorbed;rem-=absorbed;
  }
  player.health-=rem;
  player.lastHurt=G.elapsed;
  const vin=$('dmgVin');vin.style.opacity=clamp(.35+amount/60,0,.95);
  setTimeout(()=>{vin.style.opacity=player.health<35?.35:0;},220);
  if(player.health<=0&&!G.dead){
    player.health=0;
    onPlayerWasted();
  }
}
function healPlayer(n){player.health=clamp(player.health+n,0,100);AudioSys.pickup();}
function addArmor(n){player.armor=clamp(player.armor+n,0,100);AudioSys.pickup();}

/* ================= EFFECTEN / EXPLOSIES ================= */
const effects=[];
const softTex=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d');const g=x.createRadialGradient(32,32,2,32,32,30);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return new THREE.CanvasTexture(c);})();
function spawnBurst(pos,color,count,speed,size,life,gravity=-6,up=3){
  for(let i=0;i<count;i++){
    const mat=new THREE.SpriteMaterial({map:softTex,color,transparent:true,opacity:.95,depthWrite:false});
    const s=new THREE.Sprite(mat);
    s.position.copy(pos);s.scale.setScalar(size*rand(.6,1.3));
    const a=rand(Math.PI*2),e=rand(-.3,1);
    effects.push({s,vel:new THREE.Vector3(Math.cos(a)*speed*rand(.3,1),e*speed+up,Math.sin(a)*speed*rand(.3,1)),life:life*rand(.6,1.15),max:life,g:gravity,grow:0});
    scene.add(s);
  }
}
function spawnSmoke(pos,size=1.6){
  const mat=new THREE.SpriteMaterial({map:softTex,color:0x55565e,transparent:true,opacity:.55,depthWrite:false});
  const s=new THREE.Sprite(mat);s.position.set(pos.x+rand(-.3,.3),pos.y+rand(0,.5),pos.z+rand(-.3,.3));s.scale.setScalar(size);
  scene.add(s);
  effects.push({s,vel:new THREE.Vector3(rand(-.4,.4),rand(1.2,2.4),rand(-.4,.4)),life:rand(.9,1.6),max:1.6,g:1.2,grow:2.4});
}
function updateEffects(dt){
  for(let i=effects.length-1;i>=0;i--){
    const e=effects[i];e.life-=dt;
    if(e.life<=0){scene.remove(e.s);e.s.material.dispose();effects.splice(i,1);continue;}
    e.vel.y+=e.g*dt;
    e.s.position.addScaledVector(e.vel,dt);
    if(e.grow)e.s.scale.addScalar(e.grow*dt);
    e.s.material.opacity=.9*clamp(e.life/e.max,0,1);
  }
}
function wreckVehicle(v,silent=false){
  if(v.wrecked)return;
  v.wrecked=true;v.health=0;
  const wasPlayer=(player.vehicle===v&&player.mode==='car');
  v.group.traverse(o=>{
    if(o.isMesh&&o.material&&o.material.isMeshStandardMaterial&&o.material.metalness===.65)o.material.color.setHex(0x2b2b30);
  });
  const p=v.group.position.clone();p.y+=1;
  spawnBurst(p,0xff7a1a,16,5,2.2,.7,-3,5);
  spawnBurst(p,0xffd23c,10,4,1.6,.5,-3,4);
  if(!silent)AudioSys.explosion();
  const d=dist2d(p.x,p.z,player.group.position.x,player.group.position.z);
  if(d<26)CAM.shake=Math.max(CAM.shake,1.2-d/26);
  if(v.driver==='traffic'){
    spawnPedAtDoor(v,true);
    v.driver='parked';
  }
  if(wasPlayer){
    damagePlayer(28);
    exitVehicle(true);
    showSubtitle('Je auto is total loss! Snel, maak dat je wegkomt.',2600,'RICO');
  }
}
function explodeAt(pos,radius=9){
  const p=pos.clone();p.y+=1;
  spawnBurst(p,0xff5a00,26,10,3.2,.9,-4,7);
  spawnBurst(p,0xffd23c,18,7,2.2,.6,-3,6);
  spawnBurst(p,0x44454c,14,4,3.4,1.6,2,4);
  AudioSys.explosion();
  const d=dist2d(pos.x,pos.z,player.group.position.x,player.group.position.z);
  if(d<radius+14)CAM.shake=Math.max(CAM.shake,1.4-d/30);
  for(const v of [...vehicles]){
    const vd=dist2d(pos.x,pos.z,v.group.position.x,v.group.position.z);
    if(vd<radius){
      v.health-=85*(1-vd/(radius+4));
      const dir=new THREE.Vector3(v.group.position.x-pos.x,0,v.group.position.z-pos.z).normalize();
      v.group.position.addScaledVector(dir,(1-vd/radius)*3);
      v.speed+=rand(4,10);
      if(v.health<=0&&!v.wrecked)wreckVehicle(v,true);
    }
  }
  for(const ped of peds){
    if(ped.state==='down')continue;
    const pd=dist2d(pos.x,pos.z,ped.group.position.x,ped.group.position.z);
    if(pd<radius*.8)knockPed(ped,true);
    else if(pd<radius*1.8)startPedFlee(ped,ped.group.position);
  }
  const pd2=dist2d(pos.x,pos.z,player.group.position.x,player.group.position.z);
  if(player.mode==='foot'&&pd2<radius)damagePlayer(46*(1-pd2/(radius+3)));
  else if(pd2<radius)damagePlayer(20*(1-pd2/(radius+3)));
  for(const prop of dynamicProps){
    if(prop.active&&prop.type==='explosive'&&dist2d(pos.x,pos.z,prop.mesh.position.x,prop.mesh.position.z)<7.5&&dist2d(pos.x,pos.z,prop.mesh.position.x,prop.mesh.position.z)>0.5){
      prop.active=false;prop.flying=false;prop.mesh.visible=false;prop.respawn=G.elapsed+22;
      pendingEffects.push({at:worldTime+.18,position:prop.mesh.position.clone(),radius});
    }
  }
}

/* ================= VOETGANGERS ================= */
const pedSkins=[0xf0c8a4,0xe6b48f,0xd9a47c,0xc68e63,0xa87050,0x8a5a3c,0x6b4429,0xf5d5bd];
const pedShirts=[0x976e45,0x33465a,0xb95729,0x293832,0xdedbd2,0x4c3a45,0x822c35,0x27342d,0x252329,0x6a7f8c,0xc9b79c,0x8a8f6a,0x5a2f35,0xe8e4da,0x3f5c78];
const pedPants=[0x22304a,0x4a3222,0x222222,0x33526b,0x6b6f7a,0x3a4f6e,0x8a7a62,0x2c2c34];
function pickPedTarget(node,prevKey){
  const opts=node.neighbors.filter(k=>k!==prevKey);
  const key=opts.length?choice(opts):choice(node.neighbors);
  return {key:nodeKey(node.x,node.z),nextKey:key};
}
function pedTargetPoint(ped){
  const cur=nodes.get(ped.nodeKey),nxt=nodes.get(ped.targetKey);
  if(!cur||!nxt)return ped.group.position.clone();
  const hx=nxt.x-cur.x,hz=nxt.z-cur.z,L=Math.hypot(hx,hz)||1;
  const fx=hx/L,fz=hz/L;
  const rx=fz,rz=-fx; // rechts van looprichting (60°-conventie omgekeerd bewust)
  const off=ped.side*9.4;
  if(ped.segFrom!==ped.nodeKey||ped.segTo!==ped.targetKey){
    ped.segFrom=ped.nodeKey;ped.segTo=ped.targetKey;
    ped.fromX=ped.group.position.x;ped.fromZ=ped.group.position.z;
    ped.toX=nxt.x+rx*off;ped.toZ=nxt.z+rz*off;
    ped.segLen=dist2d(ped.fromX,ped.fromZ,ped.toX,ped.toZ);
  }
  return {x:ped.toX,z:ped.toZ};
}
const copLines=['Goedemiddag.','Alles in orde hier?','Rustig aan, hè.','Mag ik even uw legitimatie?','Wij houden een oogje in het zeil.'];
function spawnPed(x,z,opts={}){
  const ch=opts.cop?makeCharacter({outfit:'police',female:Math.random()<.25,skin:choice(pedSkins.slice(0,6)),shirt:0x1b2536,pants:0x1b2536,hair:choice([0x20140c,0x3b2616,0x111111]),shoe:0x0c0c0e,scale:rand(.97,1.04),build:rand(.98,1.08)}):makeCharacter({
    skin:choice(pedSkins),shirt:choice(pedShirts),pants:choice(pedPants),
    hair:choice([0x20140c,0x3b2616,0x5a3a1a,0x111111,0x7d7d7d,0xb8a070,0x8a4a22]),scale:rand(.93,1.04)
  });
  ch.group.position.set(x,0,z);
  scene.add(ch.group);
  const node=nearestNode(x,z);
  const ped={
    group:ch.group,ch,nodeKey:node?nodeKey(node.x,node.z):null,targetKey:null,prevKey:null,
    side:Math.random()<.5?-1:1,yaw:rand(Math.PI*2),phase:rand(10),speed:PEOPLE.ready?rand(1.0,1.5):rand(1.3,2.2),
    state:'walk',stateT:0,fleeDir:new THREE.Vector3(1,0,0),vel:new THREE.Vector3(),
    segFrom:null,segTo:null,fromX:x,fromZ:z,toX:x,toZ:z,segLen:1,
    downT:0,talkCool:rand(5,30),isCop:!!opts.cop,
  };
  if(ped.nodeKey){
    const n=nodes.get(ped.nodeKey);
    if(n&&n.neighbors.length){const nb=choice(n.neighbors);ped.targetKey=nb;}
  }
  ped.yaw=rand(Math.PI*2);
  if(opts.flee)startPedFlee(ped,opts.fleeFrom||player.group.position);
  peds.push(ped);
  return ped;
}
function spawnPedAtDoor(v,flee=false){
  const f=vehicleForward(v),r=vehicleRight(v);
  const side=Math.random()<.5?-1:1;
  const x=v.group.position.x+r.x*side*(v.wid/2+.9)+f.x*.4;
  const z=v.group.position.z+r.z*side*(v.wid/2+.9)+f.z*.4;
  if(inWater(x,z)||pointInAnyCollider(x,z,1))return null;
  const ped=spawnPed(x,z,{flee:true,fleeFrom:player.group.position});
  ped.group.position.y=groundHeight(x,z);
  return ped;
}
function startPedFlee(ped,fromPos){
  ped.route=null;
  if(ped.state==='down')return;
  const dx=ped.group.position.x-fromPos.x,dz=ped.group.position.z-fromPos.z;
  const L=Math.hypot(dx,dz)||1;
  ped.fleeDir.set(dx/L,0,dz/L);
  if(ped.state!=='flee')ped.state='flee';
  ped.stateT=rand(2.2,3.6);
}
function knockPed(ped,byExplosion=false){
  if(ped.state==='down')return;
  if(ped.ch.real)ped.ch.mixer.update(.016); // nooit in T-pose bevriezen
  ped.ch.frozen=true;
  ped.state='down';ped.downT=rand(6,10);
  ped.vel.set(rand(-2,2),5,rand(-2,2));
  if(Math.random()<.55&&!byExplosion)spawnCashPickup(ped.group.position.x,ped.group.position.z,randInt(5,45));
  if(Math.random()<.4&&player.mode==='car')showSubtitle(choice(['Auw! Mijn enkel!','Ben je gek geworden?!','Dat ga ik melden!','Mijn boodschappen!']),1800);
}
function resetPed(ped){
  ped.ch.frozen=false;
  ped.route=null;
  let target=null;
  for(let i=0;i<24;i++){
    const n=choice(nodeList);
    if(dist2d(n.x,n.z,player.group.position.x,player.group.position.z)>90){target=n;break;}
  }
  if(!target)target=choice(nodeList);
  const nb=target.neighbors.length?nodes.get(choice(target.neighbors)):target;
  ped.group.position.set(target.x+rand(-4,4),0,target.z+rand(-4,4));
  ped.group.rotation.set(0,0,0);
  ped.nodeKey=nodeKey(target.x,target.z);
  ped.targetKey=nb?nodeKey(nb.x,nb.z):ped.nodeKey;
  ped.prevKey=null;ped.segFrom=null;ped.segTo=null;
  ped.state='walk';ped.stateT=0;ped.vel.set(0,0,0);
  poseReset(ped.ch);
}
function initialPeds(count=36){
  let placed=0,tries=0;
  while(placed<count&&tries<500){
    tries++;
    const n=choice(nodeList);if(!n.neighbors.length)continue;
    const x=n.x+rand(-6,6),z=n.z+rand(-6,6);
    if(inWater(x,z)||pointInAnyCollider(x,z,1.5))continue;
    if(Math.abs(x)<14&&Math.abs(z)<14)continue;
    spawnPed(x,z,{cop:placed%9===4});placed++;
  }
}
function updatePeds(dt){
  const pp=player.group.position;
  for(const ped of peds){
    const pos=ped.group.position;
    ped.talkCool-=dt;
    if(ped.state==='down'){
      ped.downT-=dt;
      ped.vel.y-=14*dt;
      pos.addScaledVector(ped.vel,dt);
      if(pos.y<groundHeight(pos.x,pos.z)+.15){pos.y=groundHeight(pos.x,pos.z)+.15;ped.vel.set(0,0,0);}
      ped.group.rotation.x=lerp(ped.group.rotation.x,-Math.PI/2+.12,dt*7);
      ped.ch.armL.rotation.x=-.5;ped.ch.armR.rotation.x=.7;
      ped.ch.legL.rotation.x=.3;ped.ch.legR.rotation.x=-.2;
      if(ped.downT<=0)resetPed(ped);
      continue;
    }
    let moveDir=null,moveSpeed=ped.speed;
    if(ped.state==='flee'){
      ped.stateT-=dt;
      moveDir=ped.fleeDir;moveSpeed=4.4;
      const d=dist2d(pos.x,pos.z,pp.x,pp.z);
      if(d<9&&ped.talkCool<=0){
        ped.talkCool=rand(10,22);
        showSubtitle(choice(['Laat me met rust!','Help! Iemand!','Niet schieten!','Ik heb niks gedaan!']),1500);
      }
      if(ped.stateT<=0){
        ped.state='walk';ped.segFrom=null;ped.segTo=null;
        const nn=nearestNode(pos.x,pos.z);if(nn){ped.nodeKey=nodeKey(nn.x,nn.z);ped.prevKey=null;const t=pickPedTarget(nn,null);ped.targetKey=t.nextKey;}
      }
    }else if(ped.route){
      moveDir=shopperDirection(ped);
    }else{
      // wandelen
      if(!ped.targetKey||!nodes.get(ped.targetKey)){
        const nn=nearestNode(pos.x,pos.z);if(!nn)continue;
        ped.nodeKey=nodeKey(nn.x,nn.z);ped.targetKey=choice(nn.neighbors);
      }
      const tp=pedTargetPoint(ped);
      const dx=tp.x-pos.x,dz=tp.z-pos.z,d=Math.hypot(dx,dz);
      if(d<2.2){
        ped.prevKey=ped.nodeKey;ped.nodeKey=ped.targetKey;ped.segFrom=null;
        const nn=nodes.get(ped.nodeKey);
        const nxt=pickPedTarget(nn,ped.prevKey);ped.targetKey=nxt.nextKey;
      }else{
        moveDir=new THREE.Vector3(dx/d,0,dz/d);
        // auto's ontwijken: opzij stappen als een auto nadert
        for(const v of vehicles){
          if(Math.abs(v.speed)<2)continue;
          const f=vehicleForward(v),r=vehicleRight(v);
          const relx=pos.x-v.group.position.x,relz=pos.z-v.group.position.z;
          const ahead=relx*f.x+relz*f.z,lat=relx*r.x+relz*r.z;
          if(ahead>0&&ahead<9&&Math.abs(lat)<3){
            moveDir=new THREE.Vector3(r.x*Math.sign(lat||1),0,r.z*Math.sign(lat||1));
            moveSpeed=3.4;break;
          }
        }
      }
      // babbles
      const dp=dist2d(pos.x,pos.z,pp.x,pp.z);
      if(dp<6&&ped.talkCool<=0){
        ped.talkCool=rand(14,30);
        showSubtitle(choice(['Mooie dag aan de Maas, hè?','Heb je De Kuip vanavond gezien? Feyenoord won!','Even een broodje bij de Markthal halen.','Neem jij de tram of de watertaxi?','Wat een zonsondergang!','Let op, er rijdt een gek rond…']),2000);
      }
    }
    if(ped.pauseT>0){
      ped.pauseT-=dt;moveDir=null;
      ped.yaw=angleLerp(ped.yaw,Math.atan2(pp.x-pos.x,pp.z-pos.z),clamp(dt*6,0,1));
      ped.group.rotation.y=ped.yaw;
    }
    if(moveDir){
      const targetYaw=Math.atan2(moveDir.x,moveDir.z);
      ped.yaw=angleLerp(ped.yaw,targetYaw,clamp(dt*8,0,1));
      pos.x+=moveDir.x*moveSpeed*dt;pos.z+=moveDir.z*moveSpeed*dt;
      ped.phase+=dt*moveSpeed*2.4;
      animateWalk(ped.ch,ped.phase,ped.state==='flee'?1.25:.9);
      ped.group.rotation.y=ped.yaw;
    }
    collideCircle(pos,.45);
    pos.x=clamp(pos.x,-332,332);pos.z=clamp(pos.z,-332,WORLD.zMax-3);
    pos.y=.116+groundHeight(pos.x,pos.z);
    // zachte botsing met speler (te voet)
    if(player.mode==='foot'){
      const dx=pos.x-pp.x,dz=pos.z-pp.z,d=Math.hypot(dx,dz);
      if(d<.9&&d>.01){pos.x+=dx/d*(.9-d)*.5;pos.z+=dz/d*(.9-d)*.5;}
    }
  }
}

/* ================= PICKUPS / PROPS ================= */
const pickupMeshMats={
  cash:new THREE.MeshStandardMaterial({color:0x1d9e4b,roughness:.6,emissive:0x0a4d24,emissiveIntensity:.5}),
  health:new THREE.MeshStandardMaterial({color:0xf4f6f8,roughness:.5,emissive:0x66101c,emissiveIntensity:.35}),
  armor:new THREE.MeshStandardMaterial({color:0x2277ee,roughness:.45,metalness:.4,emissive:0x0a2a66,emissiveIntensity:.5}),
};
function makePickupMesh(type){
  const g=new THREE.Group();
  if(type==='cash'){
    const bag=new THREE.Mesh(new THREE.CylinderGeometry(.32,.42,.6,9),pickupMeshMats.cash);bag.position.y=.5;bag.castShadow=true;g.add(bag);
    const knot=new THREE.Mesh(new THREE.CylinderGeometry(.14,.22,.22,7),pickupMeshMats.cash);knot.position.y=.88;g.add(knot);
    const doll=textPlane('$',.55,.55,{bg:'#123b1e',fg:'#7dff9a',w:96,h:96});doll.position.set(0,.55,.42);g.add(doll);
  }else if(type==='health'){
    box(.75,.75,.5,pickupMeshMats.health,0,.55,0,g);
    const c1=new THREE.Mesh(new THREE.BoxGeometry(.2,.55,.06),new THREE.MeshBasicMaterial({color:0xff2233}));c1.position.set(0,.55,.28);g.add(c1);
    const c2=new THREE.Mesh(new THREE.BoxGeometry(.55,.2,.06),new THREE.MeshBasicMaterial({color:0xff2233}));c2.position.set(0,.55,.28);g.add(c2);
  }else{
    box(.62,.8,.4,pickupMeshMats.armor,0,.6,0,g);
    const shieldTex=signTexture('★',{bg:'#0a2a66',fg:'#bfe3ff',w:96,h:96});
    const sp=new THREE.Mesh(new THREE.PlaneGeometry(.5,.5),new THREE.MeshBasicMaterial({map:shieldTex}));sp.position.set(0,.62,.22);g.add(sp);
  }
  const glow=glowSprite(type==='cash'?'rgba(80,255,140,.55)':type==='health'?'rgba(255,90,110,.55)':'rgba(90,170,255,.55)');
  glow.scale.set(2.4,2.4,1);glow.position.y=.6;g.add(glow);
  return g;
}
function addPickup(type,x,z,amount=0,respawn=18){
  const mesh=makePickupMesh(type);
  mesh.position.set(x,groundHeight(x,z),z);
  scene.add(mesh);
  const p={mesh,type,x,z,amount,active:true,respawnT:0,respawnTime:respawn,phase:rand(10)};
  pickups.push(p);return p;
}
function spawnCashPickup(x,z,amount){
  return addPickup('cash',x,z,amount,9);
}
function scatterPickups(){
  addPickup('health',102,-26,35,16);
  addPickup('armor',-104,64,50,16);
  addPickup('health',96,-234,35,16);
  addPickup('armor',40,-58,50,16);
  addPickup('cash',-222,126,60,14);
  addPickup('cash',-232,158,80,14);
  addPickup('cash',-156,148,40,12);
  for(let i=0;i<12;i++){
    const n=choice(nodeList);
    const x=n.x+rand(-8,8),z=n.z+rand(-8,8);
    if(inWater(x,z)||pointInAnyCollider(x,z,2))continue;
    addPickup('cash',x,z,randInt(10,50),12);
  }
}
function updatePickups(dt,t){
  const pp=player.group.position;
  const inCar=player.mode==='car';
  for(const p of pickups){
    if(!p.active){
      p.respawnT-=dt;
      if(p.respawnT<=0){p.active=true;p.mesh.visible=true;}
      continue;
    }
    p.mesh.rotation.y+=dt*1.8;
    p.mesh.position.y=groundHeight(p.x,p.z)+Math.sin(t*2.4+p.phase)*.16+.18;
    const d=dist2d(pp.x,pp.z,p.x,p.z);
    const rr=inCar?3.1:1.7;
    if(d<rr){
      if(p.type==='cash'){
        addMoney(p.amount,true);AudioSys.cash();
        showToastSmall('+ $' + p.amount);
      }else if(p.type==='health'){
        if(player.health>=99){continue;}
        healPlayer(p.amount);showToastSmall('+ LEVEN');
      }else{
        if(player.armor>=99){continue;}
        addArmor(p.amount);showToastSmall('+ KOGELVEST');
      }
      p.active=false;p.mesh.visible=false;p.respawnT=p.respawnTime;
    }
  }
}
function triggerProp(prop,fromPos,strength,byPlayerCar=false){
  if(!prop.active)return;
  if(prop.type==='explosive'){
    prop.active=false;prop.mesh.visible=false;prop.respawn=G.elapsed+22;
    explodeAt(prop.mesh.position.clone(),9.5);
    return;
  }
  prop.active=false;prop.flying=true;prop.life=rand(1.2,2);
  const dir=new THREE.Vector3(prop.mesh.position.x-fromPos.x,0,prop.mesh.position.z-fromPos.z);
  if(dir.lengthSq()<.01)dir.set(rand(-1,1),0,rand(-1,1));
  dir.normalize();
  prop.vel.set(dir.x*strength*rand(.6,1.2),rand(3,6.5),dir.z*strength*rand(.6,1.2));
  prop.angVel.set(rand(-7,7),rand(-7,7),rand(-7,7));
  const p=prop.mesh.position.clone();p.y+=.8;
  spawnBurst(p,0xa8723a,5,2.5,1,.5,-4,2);
  AudioSys.noiseHit(.08,.15,600);
  if(byPlayerCar&&G.elapsed-(prop.lastCrime||-99)>1.5){
    prop.lastCrime=G.elapsed;
    addCrime(6,'vernieling');
  }
}
function updateProps(dt){
  const pp=player.group.position;
  for(const prop of dynamicProps){
    if(prop.cool>0)prop.cool-=dt;
    if(!prop.active){
      if(prop.flying){
        prop.life-=dt;
        prop.vel.y-=16*dt;
        prop.mesh.position.addScaledVector(prop.vel,dt);
        prop.mesh.rotation.x+=prop.angVel.x*dt;prop.mesh.rotation.y+=prop.angVel.y*dt;prop.mesh.rotation.z+=prop.angVel.z*dt;
        const gy=groundHeight(prop.mesh.position.x,prop.mesh.position.z)+.65;
        if(prop.mesh.position.y<gy){prop.mesh.position.y=gy;prop.vel.y*=-.25;prop.vel.x*=.6;prop.vel.z*=.6;prop.angVel.multiplyScalar(.5);}
        if(prop.life<=0){prop.flying=false;prop.mesh.visible=false;prop.respawn=G.elapsed+16;}
      }else if(prop.respawn&&G.elapsed>=prop.respawn){
        prop.active=true;prop.mesh.visible=true;
        prop.mesh.position.set(prop.home.x,0,prop.home.z);
        prop.mesh.rotation.set(0,rand(Math.PI*2),0);
        prop.angVel.set(0,0,0);prop.vel.set(0,0,0);
      }
      continue;
    }
    const mpos=prop.mesh.position;
    // geraakt door speler te voet?
    if(player.mode==='foot'&&prop.cool<=0){
      const d=dist2d(pp.x,pp.z,mpos.x,mpos.z);
      if(d<1.15&&player.speedNow>1.6){
        triggerProp(prop,pp,2.4,false);prop.cool=1;continue;
      }
    }
    // geraakt door voertuigen?
    for(const v of vehicles){
      if(Math.abs(v.speed)<3||v.wrecked)continue;
      const d=dist2d(v.group.position.x,v.group.position.z,mpos.x,mpos.z);
      if(d<v.len*.56+0.9){
        triggerProp(prop,new THREE.Vector3(mpos.x-Math.sin(v.yaw)*2,0,mpos.z-Math.cos(v.yaw)*2),3+Math.abs(v.speed)*.28,v===player.vehicle);
        prop.cool=1;
        break;
      }
    }
  }
}

/* ================= INPUT / CAMERA ================= */
const keys={};
const joy={x:0,y:0,active:false};
let touchJumpQueued=false;
let camDrag=null;
const inventory=createInventory({
  map:()=>toggleBigMap(true),
  radio:cycleRadioStation,
  objective:()=>showSubtitle($('mDesc').textContent,4200,$('mName').textContent),
  eat:item=>{
    if(player.health>=100)return showToastSmall('Gezondheid is al maximaal.');
    healPlayer(25);
    item.quantity--;
    G.saveDirty=true;
    showToastSmall('Broodje gegeten');
  }
});
const wheel=mountWheel(inventory,()=>G.started&&!G.dead&&!G.paused&&!G.mapOpen,()=>{
  camDrag=null;
  player.jumpQueued=touchJumpQueued=false;
  joy.active=false;
  for(const key in keys)keys[key]=false;
});
addEventListener('keydown',e=>{
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();
  keys[e.code]=true;
  if(!G.started||G.paused&&e.code!=='Escape'&&e.code!=='KeyP')return;
  if(e.code==='Space'&&player.mode==='foot'&&!e.repeat)player.jumpQueued=true;
  if(e.code==='KeyF'&&!e.repeat)toggleVehicleAction();
  if(e.code==='KeyR'&&!e.repeat)cycleRadioStation();
  if(e.code==='KeyM'&&!e.repeat)toggleBigMap();
  if(e.code==='KeyH'&&!e.repeat)AudioSys.horn();
  if(e.code==='KeyO'&&!e.repeat)toggleAO();
  if((e.code==='Escape'||e.code==='KeyP')&&!e.repeat){
    if(G.mapOpen)toggleBigMap(false);else setPaused(!G.paused);
  }
});
addEventListener('keyup',e=>{keys[e.code]=false;});
addEventListener('blur',()=>{for(const k in keys)keys[k]=false;});
function inputAxis(){
  let x=0,y=0;
  if(keys['KeyW']||keys['ArrowUp'])y+=1;
  if(keys['KeyS']||keys['ArrowDown'])y-=1;
  if(keys['KeyD']||keys['ArrowRight'])x+=1;
  if(keys['KeyA']||keys['ArrowLeft'])x-=1;
  if(joy.active){x+=joy.x;y+=-joy.y;}
  const L=Math.hypot(x,y);if(L>1){x/=L;y/=L;}
  return {x,y,mag:Math.min(1,Math.hypot(x,y))};
}
renderer.domElement.addEventListener('pointerdown',e=>{
  camDrag={x:e.clientX,y:e.clientY,moved:0,t:performance.now(),id:e.pointerId};
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener('pointermove',e=>{
  if(!camDrag||e.pointerId!==camDrag.id)return;
  const dx=e.clientX-camDrag.x,dy=e.clientY-camDrag.y;
  camDrag.x=e.clientX;camDrag.y=e.clientY;
  camDrag.moved+=Math.abs(dx)+Math.abs(dy);
  CAM.yaw-=dx*.0052;
  CAM.pitch=clamp(CAM.pitch+dy*.004,.06,1.25);
  CAM.autoT=2.2;
});
renderer.domElement.addEventListener('pointerup',e=>{
  if(camDrag&&e.pointerId===camDrag.id){
    if(camDrag.moved<7&&performance.now()-camDrag.t<350&&G.started&&!G.paused&&player.mode==='foot')tryPunch();
    camDrag=null;
  }
});
renderer.domElement.addEventListener('pointercancel',()=>{camDrag=null;});
renderer.domElement.addEventListener('wheel',e=>{
  CAM.targetDist=clamp(CAM.targetDist+Math.sign(e.deltaY)*1.4,4.5,26);
},{passive:true});
addEventListener('resize',()=>{
  camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
  if(GFX.composer){GFX.composer.setSize(innerWidth,innerHeight);GFX.ao.setSize(innerWidth*GFX.aoScale,innerHeight*GFX.aoScale);}
});
/* ---- Ambient occlusion (GTAO) ----
   Standaard aan op desktop; schakelt zichzelf uit als de framerate structureel zakt.
   Toets O wisselt handmatig (?ao=1 forceert aan, ?ao=0 uit). */
const GFX={composer:null,ao:null,on:false,slowT:0,aoScale:.6,param:new URLSearchParams(location.search).get('ao')};
function setupAO(){
  try{
    const c=new EffectComposer(renderer);
    c.addPass(new RenderPass(scene,camera));
    const ao=new GTAOPass(scene,camera,innerWidth*GFX.aoScale,innerHeight*GFX.aoScale);
    ao.output=GTAOPass.OUTPUT.Default;
    ao.blendIntensity=.85;
    ao.updateGtaoMaterial({radius:1.6,distanceExponent:1.6,thickness:1.4,scale:1.1,samples:10,distanceFallOff:1,screenSpaceRadius:false});
    ao.updatePdMaterial({lumaPhi:10,depthPhi:2,normalPhi:3,radius:5,rings:2,samples:10});
    c.addPass(ao);
    c.addPass(new OutputPass());
    GFX.composer=c;GFX.ao=ao;
    GFX.on=GFX.param==='1'||(GFX.param!=='0'&&!document.body.classList.contains('touch'));
  }catch(err){console.warn('AO niet beschikbaar',err);GFX.on=false;}
}
function renderFrame(dt){
  if(GFX.on&&GFX.composer){
    GFX.composer.render(dt);
    // zelfbewaking: >34 ms gemiddeld gedurende 4 s -> AO uit (niet bij ?ao=1)
    if(GFX.param!=='1'){GFX.slowT=dt>.034?GFX.slowT+dt:Math.max(0,GFX.slowT-dt*2);if(GFX.slowT>4){GFX.on=false;showSubtitle('Grafisch: ambient occlusion uitgezet voor prestaties (O = aan).',2600);}}
  }else renderer.render(scene,camera);
}
function toggleAO(){
  if(!GFX.composer)return;
  GFX.on=!GFX.on;GFX.slowT=0;GFX.param=GFX.on?'1':'0';
  showSubtitle(GFX.on?'Grafisch: ambient occlusion AAN':'Grafisch: ambient occlusion UIT',1500);
}
/* touch-besturing */
if('ontouchstart' in window||navigator.maxTouchPoints>0)document.body.classList.add('touch');
{
  const base=$('joyBase'),nob=$('joyNob');
  let joyId=null;
  function joyHandle(e){
    const r=base.getBoundingClientRect();
    let dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2);
    const L=Math.hypot(dx,dy),max=42;
    if(L>max){dx*=max/L;dy*=max/L;}
    nob.style.transform=`translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    joy.x=dx/max;joy.y=dy/max;joy.active=true;
  }
  base.addEventListener('pointerdown',e=>{joyId=e.pointerId;base.setPointerCapture(joyId);joyHandle(e);e.preventDefault();});
  base.addEventListener('pointermove',e=>{if(e.pointerId===joyId)joyHandle(e);});
  const joyEnd=e=>{if(e.pointerId===joyId){joyId=null;joy.x=0;joy.y=0;joy.active=false;nob.style.transform='translate(-50%,-50%)';}};
  base.addEventListener('pointerup',joyEnd);base.addEventListener('pointercancel',joyEnd);
  const bindBtn=(id,down)=>{
    const el=$(id);
    el.addEventListener('pointerdown',e=>{e.preventDefault();down(true);});
    el.addEventListener('pointerup',e=>{e.preventDefault();down(false);});
    el.addEventListener('pointercancel',()=>down(false));
  };
  bindBtn('btnAct',press=>{
    if(!press||!G.started||G.paused)return;
    if(player.enterCandidate)toggleVehicleAction();
    else if(player.mode==='foot')tryPunch();
  });
  bindBtn('btnJump',press=>{touchJumpQueued=press;if(press)player.jumpQueued=true;});
  bindBtn('btnRadio',press=>{if(press)cycleRadioStation();});
}
function updateCamera(dt,t){
  if(!G.started){
    camera.position.set(31,3.8,65+Math.sin(t*.09)*2);
    camera.lookAt(34,2,43);

    camera.fov=58;camera.updateProjectionMatrix();
    skyDome.position.copy(camera.position);
    return;
  }
  // automatisch achter de auto schuiven
  if(player.mode==='car'&&player.vehicle&&CAM.autoT>0)CAM.autoT-=dt;
  if(player.mode==='car'&&player.vehicle&&CAM.autoT<=0&&Math.abs(player.vehicle.speed)>1){
    const desired=player.vehicle.yaw+Math.PI;
    CAM.yaw=angleLerp(CAM.yaw,desired,1-Math.exp(-dt*2.2));
  }
  let wantDist=player.mode==='car'?8.5+Math.abs(player.vehicle.speed)*.16:CAM.targetDist;
  if(player.mode==='car')CAM.dist=lerp(CAM.dist,wantDist,1-Math.exp(-dt*2.5));
  else CAM.dist=lerp(CAM.dist,CAM.targetDist,1-Math.exp(-dt*7));
  const focus=player.group.position.clone();
  focus.y+=player.mode==='car'?2.1:Math.min(2.48,1.35+.14*CAM.dist);
  if(player.mode==='car'){
    const v=player.vehicle,f=vehicleForward(v);
    focus.addScaledVector(f,clamp(v.speed*.22,0,5));
  }
  if(!CAM.init){CAM.targetPos.copy(focus);CAM.init=true;}
  // framerate-onafhankelijke demping (kritisch gedempt gevoel, geen schokken bij lage fps)
  CAM.targetPos.lerp(focus,1-Math.exp(-dt*(player.mode==='car'?7:10)));
  const cp=Math.cos(CAM.pitch),sp=Math.sin(CAM.pitch);
  let dist=CAM.dist;
  const off=new THREE.Vector3(Math.sin(CAM.yaw)*cp,sp,Math.cos(CAM.yaw)*cp);
  let camPos=CAM.targetPos.clone().addScaledVector(off,dist);
  // voorkom door gebouwen/muren camereren: inkorten als het pad een collider kruist
  if(player.mode==='foot'){
    dist=followDistance(CAM,off,colliders,dt);
    camPos.copy(CAM.targetPos).addScaledVector(off,dist);
  }else if(camPos.y<26){
    for(let tt=.15;tt<=1;tt+=.1){
      const px=lerp(CAM.targetPos.x,camPos.x,tt),pz=lerp(CAM.targetPos.z,camPos.z,tt);
      if(pointInAnyCollider(px,pz,.4)){
        dist=Math.max(3,dist*tt*.82);
        camPos=CAM.targetPos.clone().addScaledVector(off,dist);
        break;
      }
    }
  }
  const minY=groundHeight(camPos.x,camPos.z)+.55;
  if(camPos.y<minY)camPos.y=minY;
  if(player.mode==='foot')camPos.y+=Math.max(0,3-dist)*.42;
  // GTA-achtige over-de-schouder-offset te voet (iets naar rechts), vloeiend in/uit
  CAM.shoulder=lerp(CAM.shoulder||0,player.mode==='foot'?clamp(dist*.08,0,.42):0,1-Math.exp(-dt*4));
  const shx=Math.cos(CAM.yaw)*CAM.shoulder,shz=-Math.sin(CAM.yaw)*CAM.shoulder;
  if(CAM.shoulder>.01&&!pointInAnyCollider(camPos.x+shx,camPos.z+shz,.25)){camPos.x+=shx;camPos.z+=shz;}else{CAM.shoulder*=.9;}
  camera.position.copy(camPos);
  if(CAM.shake>0){
    camera.position.x+=rand(-1,1)*CAM.shake*.35;
    camera.position.y+=rand(-1,1)*CAM.shake*.28;
    camera.position.z+=rand(-1,1)*CAM.shake*.35;
    CAM.shake=Math.max(0,CAM.shake-dt*2.2);
  }
  const ahead=player.mode==='foot'?Math.max(0,2.4-dist)*.22:0;
  camera.lookAt(CAM.targetPos.x-off.x*ahead+shx,CAM.targetPos.y+.25-ahead*.55,CAM.targetPos.z-off.z*ahead+shz);
  const targetFov=player.mode==='car'&&player.vehicle?60+clamp(Math.abs(player.vehicle.speed)/player.vehicle.maxSpeed,0,1)*10:56;
  if(Math.abs(camera.fov-targetFov)>.05){camera.fov=lerp(camera.fov,targetFov,clamp(dt*3,0,1));camera.updateProjectionMatrix();}
  skyDome.position.copy(camera.position);
}

/* ================= SPELER-BEWEGING ================= */
player.speedNow=0;
const _camFwd=new THREE.Vector3(),_camRight=new THREE.Vector3();
function updatePlayerFoot(dt){
  const pos=player.group.position;
  player.lastPos.copy(pos);
  const axis=inputAxis();
  camera.getWorldDirection(_camFwd);_camFwd.y=0;_camFwd.normalize();
  _camRight.set(-_camFwd.z,0,_camFwd.x); // rechts van de camera
  const sprint=(keys['ShiftLeft']||keys['ShiftRight'])&&axis.y>0;
  const speed=(sprint?7.4:4.3)*clamp(axis.mag>0?1:0,0,1);
  const mag=axis.mag;
  const dir=new THREE.Vector3();
  dir.addScaledVector(_camFwd,axis.y).addScaledVector(_camRight,axis.x);
  if(dir.lengthSq()>0.0001){
    dir.normalize();
    const targetYaw=Math.atan2(dir.x,dir.z);
    player.yaw=angleLerp(player.yaw,targetYaw,clamp(dt*11,0,1));
    const sp=speed*mag;
    pos.x+=dir.x*sp*dt;pos.z+=dir.z*sp*dt;
    player.walkPhase+=dt*sp*2.1;
    animateWalk(player.ch,player.walkPhase,sprint?1.15:.85);
    player.speedNow=sp;
  }else{
    player.speedNow=0;
    if(player.ch)poseReset(player.ch);
  }
  // botsing
  const hitWall=collideCircle(pos,.55);
  if(hitWall&&player.speedNow>5.5&&G.elapsed-player.lastHurt>0.6){/* zacht */}
  pos.x=clamp(pos.x,-333,333);pos.z=clamp(pos.z,-333,WORLD.zMax-2);
  if(inWater(pos.x,pos.z)&&player.jumpY<1.2){
    pos.x=player.lastPos.x;pos.z=player.lastPos.z;
  }
  collideVehiclesWithPoint(pos,.6,true);
  // springen
  if(player.jumpQueued&&player.onGround){
    player.vy=7.6;player.onGround=false;player.jumpQueued=false;
  }
  player.jumpQueued=false;
  if(!player.onGround){
    player.vy-=19*dt;player.jumpY+=player.vy*dt;
    if(player.jumpY<=0){player.jumpY=0;player.vy=0;player.onGround=true;}
  }
  // mep-animatie
  if(player.punchAnim>0){
    player.punchAnim-=dt*3.2;
    const a=Math.sin(clamp(player.punchAnim,0,1)*Math.PI);
    player.ch.armR.rotation.x=-1.7*a;
    player.ch.armL.rotation.x=-.3*a;
    player.ch.punch=a;
  }else player.ch.punch=0;
  if(player.punchCool>0)player.punchCool-=dt;
  player.ch.contact.position.y=.035-player.jumpY;
  pos.y=.116+groundHeight(pos.x,pos.z)+player.jumpY+Math.abs(Math.sin(player.walkPhase))*.05*(player.speedNow>0?1:0);
  player.group.rotation.y=player.yaw;
  player.vel.set((pos.x-player.lastPos.x)/Math.max(dt,.001),0,(pos.z-player.lastPos.z)/Math.max(dt,.001));
  if(player.vel.lengthSq()>900)player.vel.setLength(30);
  // gezondheid herstelt langzaam
  if(G.elapsed-player.lastHurt>9&&player.health>0&&player.health<60)player.health=Math.min(60,player.health+dt*1.2);
}
function collideVehiclesWithPoint(pos,r,isPlayer){
  if(player.mode==='car')return;
  for(const v of vehicles){
    if(v.wrecked)continue;
    const f=vehicleForward(v);
    for(const s of [1,-1]){
      const cx=v.group.position.x+f.x*s*(v.len/2-.9),cz=v.group.position.z+f.z*s*(v.len/2-.9);
      const dx=pos.x-cx,dz=pos.z-cz,d=Math.hypot(dx,dz),rr=r+v.wid/2+.15;
      if(d<rr&&d>.001){
        pos.x=cx+dx/d*rr;pos.z=cz+dz/d*rr;
        // geraakt worden door een rijdende auto
        if(Math.abs(v.speed)>6&&G.elapsed-player.lastHurt>0.5){
          damagePlayer(10+Math.abs(v.speed)*.5);
          player.vy=5;if(player.onGround){player.onGround=false;player.jumpY=.2;}
          player.vel.set(f.x*v.speed*.7+dx*2,0,f.z*v.speed*.7+dz*2);
          const sc=player.vel.length()/Math.max(.001,dtSafe);
          AudioSys.crash(.8);
          if(v!==player.vehicle)addCrime(0,'aangereden',true);
        }
      }
    }
  }
}
let dtSafe=1/60; // wordt elke frame gezet (alleen voor terugslag-schaal)
function tryPunch(){
  if(player.mode!=='foot'||player.punchCool>0||G.paused||G.dead)return;
  player.punchAnim=1;player.punchCool=.42;
  AudioSys.punch();
  const pp=player.group.position;
  const f=new THREE.Vector3(Math.sin(player.yaw),0,Math.cos(player.yaw));
  let best=null,bd=2.5;
  for(const ped of peds){
    if(ped.state==='down')continue;
    const dx=ped.group.position.x-pp.x,dz=ped.group.position.z-pp.z;
    const d=Math.hypot(dx,dz);
    if(d<bd&&(dx*f.x+dz*f.z)/Math.max(d,.01)>.1){best=ped;bd=d;}
  }
  if(best){
    knockPed(best);
    addCrime(45,'mep');
    showSubtitle(choice(['Hé, doe normaal!','Die pak ik terug!','Au! Te ver gegaan, vriend.']),1700);
    CAM.shake=Math.max(CAM.shake,.18);
  }
}
/* ---- instappen / uitstappen ---- */
function findEnterCandidate(){
  if(player.mode==='car')return null;
  const pp=player.group.position;
  let best=null,bd=1e9;
  for(const v of vehicles){
    if(v.wrecked)continue;
    const f=vehicleForward(v),r=vehicleRight(v);
    const dx=pp.x-v.group.position.x,dz=pp.z-v.group.position.z;
    const lx=dx*r.x+dz*r.z,lz=dx*f.x+dz*f.z;
    for(const s of [-1,1])for(const zz of [-.9,.7]){
      const wx=lx-s*(v.wid/2+.55),wz=lz-zz*(v.len>6?.9:.65);
      const d=Math.hypot(wx,wz);
      if(d<bd){bd=d;best=v;}
    }
  }
  return bd<2.3?best:null;
}
function toggleVehicleAction(){
  if(G.dead||G.paused)return;
  if(player.mode==='car'){exitVehicle();return;}
  const v=player.enterCandidate||findEnterCandidate();
  if(!v)return;
  enterVehicle(v);
}
function enterVehicle(v){
  AudioSys.door();
  const prevDriver=v.driver;
  if(prevDriver==='traffic'){
    spawnPedAtDoor(v,true);
    addCrime(90,'autodiefstal');
    showSubtitle('Flikker eruit! Dit is míjn auto!',1800);
  }else if(prevDriver==='police'){
    addCrime(200,'politieauto gestolen');
    showSubtitle('Je hebt een politieauto gejat! Ga gas geven!',2200,'DISPATCH');
  }else if(prevDriver==='parked'){
    const seen=policeNear(70)>0||pedsNear(26)>0;
    addCrime(seen?70:25,'autodiefstal');
  }
  v.driver='player';
  player.mode='car';player.vehicle=v;
  poseSeated(player.ch);
  if(v.health<35)showSubtitle('Deze bak valt zo uit elkaar…',1800);
  CAM.autoT=Math.max(CAM.autoT,.8);
  G.saveDirty=true;
}
function exitVehicle(forced=false){
  const v=player.vehicle;if(!v)return;
  AudioSys.door();
  const f=vehicleForward(v),r=vehicleRight(v);
  const candidates=[-1,1];
  let placed=null;
  for(const s of candidates){
    const x=v.group.position.x+r.x*s*(v.wid/2+.95)+f.x*.3;
    const z=v.group.position.z+r.z*s*(v.wid/2+.95)+f.z*.3;
    if(!inWater(x,z)&&!pointInAnyCollider(x,z,.7)){placed={x,z};break;}
    if(!placed)placed={x,z};
  }
  player.group.position.set(placed.x,groundHeight(placed.x,placed.z),placed.z);
  player.yaw=v.yaw;
  player.mode='foot';
  v.driver='parked';v.speed=forced?0:v.speed*.4;
  player.vehicle=null;
  poseReset(player.ch);
  player.jumpY=0;player.vy=0;player.onGround=true;
  player.lastPos.copy(player.group.position);
  AudioSys.setEngine(0,1,false);
}
function policeNear(dist){
  const pp=player.group.position;let n=0;
  for(const v of vehicles)if(v.isPolice&&v.driver==='police'&&dist2d(v.group.position.x,v.group.position.z,pp.x,pp.z)<dist)n++;
  return n;
}
function pedsNear(dist){
  const pp=player.group.position;let n=0;
  for(const p of peds)if(p.state!=='down'&&dist2d(p.group.position.x,p.group.position.z,pp.x,pp.z)<dist)n++;
  return n;
}
function updatePlayerInCar(dt){
  const v=player.vehicle;if(!v)return;
  const axis=inputAxis();
  const handbrake=!!(keys['Space']||touchJumpQueued);
  const controls={throttle:axis.y>-0.05?axis.y:axis.y,steer:-axis.x,handbrake};
  // inputAxis: y=+1 is vooruit. throttle direct gebruiken.
  controls.throttle=axis.y;
  controls.steer=-axis.x; // linkerflank: A geeft axis.x=-1 -> steer +1 (linksom yaw+)
  updateVehiclePhysics(v,dt,controls,true);
  // speler meenemen in de stoel
  const f=vehicleForward(v),r=vehicleRight(v);
  const cabZ=v.group.userData.parts.cabZ||0;
  const sx=v.group.position.x-r.x*.45+f.x*cabZ;
  const sz=v.group.position.z-r.z*.45+f.z*cabZ;
  player.lastPos.copy(player.group.position);
  player.group.position.set(sx,v.group.position.y-.1,sz); // iets lager zodat het hoofd onder het dak blijft
  player.group.rotation.y=v.yaw;
  player.yaw=v.yaw;
  player.vel.set((sx-player.lastPos.x)/Math.max(dt,.001),0,(sz-player.lastPos.z)/Math.max(dt,.001));
  player.speedNow=Math.abs(v.speed);
  poseSeated(player.ch);
  AudioSys.setEngine(v.speed,v.maxSpeed,!v.wrecked);
  if(v.health<=0&&!v.wrecked)wreckVehicle(v);
  if(v.wrecked&&player.mode==='car')exitVehicle(true);
}

/* ================= VOERTUIGFYSICA & AI ================= */
function updateVehiclePhysics(v,dt,controls,isPlayerDriven=false){
  const g=v.group,pos=g.position;
  const prevSpeed=v.speed,prevX=pos.x,prevZ=pos.z;
  let thr=0;
  if(v.wrecked){
    v.speed=lerp(v.speed,0,clamp(dt*2,0,1));
  }else{
    thr=clamp(controls.throttle||0,-1,1);
    if(thr>0){
      const headroom=1-clamp(v.speed/v.maxSpeed,0,1);
      v.speed+=v.accel*thr*Math.max(headroom,.08)*dt*2.4;
    }else if(thr<0){
      if(v.speed>0.6)v.speed-=(16+Math.abs(v.speed)*1.4)*dt;
      else v.speed=Math.max(v.speed - v.accel*.7*dt, -v.maxSpeed*.32);
    }
    if(controls.handbrake){
      v.speed-=Math.sign(v.speed)*Math.min(Math.abs(v.speed),26*dt);
    }
    // rolweerstand
    const drag=(controls.handbrake?1.1:.16)+Math.abs(v.speed)*.012;
    v.speed-=Math.sign(v.speed)*Math.min(Math.abs(v.speed),drag*Math.abs(v.speed)*dt+ (Math.abs(thr)<.05?Math.sign(v.speed)*2.2*dt:0));
    if(Math.abs(v.speed)<.06&&Math.abs(thr)<.05)v.speed=0;
  }
  const steerIn=clamp(controls.steer||0,-1,1);
  v.steerVis=lerp(v.steerVis||0,steerIn,clamp(dt*7,0,1));
  const speedFactor=clamp(Math.abs(v.speed)/5,0,1)*(1-clamp(Math.abs(v.speed)/Math.max(v.maxSpeed,1),0,1)*.38);
  const turnRate=steerIn*1.95*speedFactor*(controls.handbrake?1.55:1);
  v.yaw+=turnRate*dt*(v.speed<0?-1:1)* (v.speed===0?0:1);
  // NB: bij achteruitrijden keert de stuursensatie automatisch om door detekenschaal hierboven
  const f=vehicleForward(v);
  pos.x+=f.x*v.speed*dt;
  pos.z+=f.z*v.speed*dt;
  // tweecirkel-botsing met gebouwen
  let hitWall=false;
  const r=vehicleRight(v);
  for(const s of [1,-1]){
    const cx=pos.x+f.x*s*(v.len/2-.9),cz=pos.z+f.z*s*(v.len/2-.9);
    const tmp={x:cx,z:cz};
    if(collideCircle(tmp,v.wid/2+.12)){
      hitWall=true;
      pos.x+=tmp.x-cx;pos.z+=tmp.z-cz;
    }
  }
  pos.x=clamp(pos.x,-352,352);pos.z=clamp(pos.z,-352,352);
  if(inWater(pos.x,pos.z)&&!isBridgeX(pos.x)){
    pos.x=prevX;pos.z=prevZ;v.speed*=-.3;hitWall=true;
  }
  if(v.hitCool>0)v.hitCool-=dt;
  if(hitWall&&v.hitCool<=0&&Math.abs(prevSpeed)>5){
    const impact=Math.abs(prevSpeed);
    v.hitCool=.55;
    v.health-=clamp((impact-4)*1.1,0,34);
    v.speed*=Math.max(.12,1-impact/70);
    CAM.shake=Math.max(CAM.shake,isPlayerDriven?clamp(impact/38,0,.9):0);
    if(dist2d(pos.x,pos.z,player.group.position.x,player.group.position.z)<70){
      AudioSys.crash(clamp(impact/26,.2,1));
      if(isPlayerDriven)damagePlayer(clamp((impact-9)*.55,0,22));
    }
    if(isPlayerDriven&&impact>11)addCrime(10,'roekeloos rijden',true);
    if(v.health<=0&&!v.wrecked)wreckVehicle(v);
  }
  // hoogte + helling
  const gh=groundHeight(pos.x,pos.z);
  pos.y=lerp(pos.y,gh,clamp(dt*14,0,1));
  const fA={x:pos.x+f.x*v.len*.5,z:pos.z+f.z*v.len*.5},fB={x:pos.x-f.x*v.len*.5,z:pos.z-f.z*v.len*.5};
  const slope=Math.atan2(groundHeight(fA.x,fA.z)-groundHeight(fB.x,fB.z),v.len);
  g.rotation.order='YXZ';
  g.rotation.y=v.yaw;
  g.rotation.x=lerp(g.rotation.x,-slope*.9,clamp(dt*8,0,1));
  // wielen
  const parts=v.group.userData.parts;
  const wheelR=v.type==='truck'?.46:.36;
  for(const w of parts.wheels){
    w.spin.rotation.x+=v.speed/wheelR*dt;
    if(w.front)w.pivot.rotation.y=v.steerVis*.42;
  }
  const braking=thr<-0.05||controls.handbrake||(v.desiredSpeed!==undefined&&v.desiredSpeed<Math.abs(v.speed)*.6&&Math.abs(v.speed)>2);
  parts.tailMat.emissiveIntensity=braking?3.2:.4;
  if(v.smokeT>0)v.smokeT-=dt;
  if((v.health<42||v.wrecked)&&v.smokeT<=0){
    v.smokeT=v.wrecked?.05:.14;
    const sp=new THREE.Vector3(pos.x-f.x*v.len*.28,1.15,pos.z-f.z*v.len*.28);
    if(v.wrecked)sp.y=1.2;
    spawnSmoke(sp,v.wrecked?2.4:1.2);
    if(v.wrecked&&Math.random()<.16)spawnBurst(sp,0xff7a1a,1,1.5,1.1,.5,-1,2);
  }
}
function obstacleAhead(v,look=9){
  const pos=v.group.position,f=vehicleForward(v),r=vehicleRight(v);
  let slow=Infinity,blocker=null;
  const consider=(x,z,halfLat,spd)=>{
    const dx=x-pos.x,dz=z-pos.z;
    const ahead=dx*f.x+dz*f.z,lat=dx*r.x+dz*r.z;
    if(ahead>0&&ahead<look&&Math.abs(lat)<halfLat){if(ahead<slow){slow=ahead;blocker={x,z,spd};}}
  };
  for(const o of vehicles){
    if(o===v)continue;
    consider(o.group.position.x,o.group.position.z,o.wid/2+v.wid/2+.3,Math.abs(o.speed));
  }
  for(const ped of peds){
    if(ped.state==='down')continue;
    consider(ped.group.position.x,ped.group.position.z,1.5,0);
  }
  if(player.mode==='foot')consider(player.group.position.x,player.group.position.z,1.6,0);
  else if(player.vehicle&&player.vehicle!==v)consider(player.vehicle.group.position.x,player.vehicle.group.position.z,2.4,Math.abs(player.vehicle.speed));
  return blocker;
}
function steerTowards(v,tx,tz,dt,maxSteer=1){
  const pos=v.group.position;
  const desiredYaw=Math.atan2(tx-pos.x,tz-pos.z);
  let diff=angleDiff(v.yaw,desiredYaw);
  return {steer:clamp(diff*1.9,-maxSteer,maxSteer),diff,dist:dist2d(pos.x,pos.z,tx,tz)};
}
function chooseNextNode(v){
  v.prevNode=v.node;
  v.node=v.targetNode;
  const node=nodes.get(v.node);if(!node)return null;
  const opts=node.neighbors.filter(k=>k!==v.prevNode);
  v.targetNode=opts.length?choice(opts):choice(node.neighbors);
  return v.targetNode;
}
function updateTraffic(v,dt){
  const pos=v.group.position;
  if(v.reverseT>0){
    v.reverseT-=dt;
    updateVehiclePhysics(v,dt,{throttle:-.7,steer:v.reverseSteer||.6});
    return;
  }
  if(!v.targetNode||!nodes.get(v.targetNode)){
    const n=nearestNode(pos.x,pos.z);if(!n)return;
    v.node=nodeKey(n.x,n.z);v.targetNode=choice(n.neighbors);
  }
  const cur=nodes.get(v.node),nxt=nodes.get(v.targetNode);
  if(!cur||!nxt){v.targetNode=null;return;}
  const hv=new THREE.Vector3(nxt.x-cur.x,0,nxt.z-cur.z);
  if(hv.lengthSq()<.01){chooseNextNode(v);return;}
  hv.normalize();
  const tp=laneOffsetPoint(nxt,hv,3.4);
  const st=steerTowards(v,tp.x,tp.z,dt);
  if(st.dist<5.5)chooseNextNode(v);
  const look=v.type==='truck'?13:9;
  const blocker=obstacleAhead(v,look);
  let desired=v.maxSpeed*(Math.abs(st.diff)>1.1?.35:Math.abs(st.diff)>.5?.65:1);
  // verkeerslicht: stoppen voor de stopstreep bij rood (en bij geel als remmen nog kan)
  if(signalNodes.has(v.targetNode)){
    const ahead=(nxt.x-pos.x)*hv.x+(nxt.z-pos.z)*hv.z-TL.STOP_LINE;
    if(ahead>-.5&&ahead<45){
      const sig=getSignal(nxt.x,nxt.z,Math.abs(hv.x)>Math.abs(hv.z)?'x':'z');
      const canStop=ahead>Math.max(1.5,v.speed*v.speed/14);
      if(sig==='red'||(sig==='yellow'&&canStop)){
        desired=Math.min(desired,ahead<1.2?0:Math.sqrt(2*3.2*Math.max(0,ahead-1)));
      }
    }
  }
  if(blocker){
    if(blocker.spd<1)desired=0;
    else desired=Math.min(desired,blocker.spd*.95);
    if(blocker.spd<1&&dist2d(pos.x,pos.z,blocker.x,blocker.z)<look*.7){
      v.hornT-=dt;
      if(v.hornT<=0){v.hornT=rand(3,9);if(dist2d(pos.x,pos.z,player.group.position.x,player.group.position.z)<55)AudioSys.horn();}
    }
  }
  v.desiredSpeed=Math.abs(desired);
  let throttle=0;
  if(desired<.4)throttle=v.speed>1?-.8:0;
  else if(v.speed<desired)throttle=1;
  else if(v.speed>desired+3)throttle=-.5;
  // vastgelopen?
  if(Math.abs(v.speed)<.5&&desired>2&&!blocker){
    v.stuckT+=dt;
    if(v.stuckT>1.7){v.reverseT=.8;v.reverseSteer=Math.random()<.5?-0.9:0.9;v.stuckT=0;}
  }else v.stuckT=Math.max(0,v.stuckT-dt*2);
  if(v.stuckT>7){
    // laatste redmiddel: naar het dichtstbijzijnde knooppunt verplaatsen
    const n=nearestNode(pos.x,pos.z);
    if(n){pos.set(n.x,groundHeight(n.x,n.z),n.z);v.node=nodeKey(n.x,n.z);v.targetNode=choice(n.neighbors);v.speed=0;v.stuckT=0;}
  }
  updateVehiclePhysics(v,dt,{throttle,steer:st.steer});
}
function updatePoliceCar(v,dt){
  const pos=v.group.position,pp=player.group.position;
  const parts=v.group.userData.parts;
  // lichtbalk
  if(parts.lightbar){
    const ph=Math.sin(G.elapsed*9+v.yaw*7);
    const L=parts.lightbar.userData;
    L.redM.emissiveIntensity=ph>0?3.4:.25;
    L.blueM.emissiveIntensity=ph<=0?3.4:.25;
    L.glowR.material.opacity=ph>0?.75:.04;
    L.glowB.material.opacity=ph<=0?.75:.04;
  }
  if(v.reverseT>0){v.reverseT-=dt;updateVehiclePhysics(v,dt,{throttle:-.7,steer:v.reverseSteer||.7});return;}
  const dPlayer=dist2d(pos.x,pos.z,pp.x,pp.z);
  let tx=pp.x,tz=pp.z;
  let direct=dPlayer<85;
  if(!direct){
    v.pathT=(v.pathT||0)-dt;
    const targetNode=nearestNode(pp.x,pp.z);
    if(!v.path||v.pathT<=0){
      const myNode=nearestNode(pos.x,pos.z);
      if(myNode&&targetNode)v.path=findPath(nodeKey(myNode.x,myNode.z),nodeKey(targetNode.x,targetNode.z));
      v.pathT=3;
    }
    if(v.path&&v.path.length>1){
      // volg padknooppunten (met baan-offset)
      let idx=Math.min(1,v.path.length-1);
      const a=nodes.get(v.path[Math.max(0,idx-1)]),b=nodes.get(v.path[idx]);
      if(a&&b){
        const hv=new THREE.Vector3(b.x-a.x,0,b.z-a.z).normalize();
        const lp=laneOffsetPoint(b,hv,3.2);
        tx=lp.x;tz=lp.z;
        if(dist2d(pos.x,pos.z,b.x,b.z)<7&&v.path.length>2)v.path.splice(1,1);
      }
    }
  }else{
    // achtervolging: voorspel positie van de speler
    const lead=player.mode==='car'?clamp(Math.abs(player.vehicle.speed)*.35,0,9):2;
    let vx=0,vz=0;
    if(player.mode==='car'&&player.vehicle){const f=vehicleForward(player.vehicle);vx=f.x*player.vehicle.speed;vz=f.z*player.vehicle.speed;}
    else{vx=player.vel.x;vz=player.vel.z;}
    tx=pp.x+vx*.18;tz=pp.z+vz*.18;
    if(player.mode==='car'&&dPlayer<22){
      const f=vehicleForward(player.vehicle);
      tx=pp.x-f.x*2.2;tz=pp.z-f.z*2.2;
    }
  }
  const st=steerTowards(v,tx,tz,dt,1);
  let desired=v.maxSpeed;
  if(player.mode==='foot'){
    desired=dPlayer<8?5:v.maxSpeed*.75;
  }else{
    const pv=Math.abs(player.vehicle.speed);
    desired=clamp(pv*1.12+v.maxSpeed*.12,12,v.maxSpeed*1.05);
    if(dPlayer<6)desired=Math.min(desired,Math.max(7,pv*.85));
  }
  if(Math.abs(st.diff)>1.2)desired*=.4;
  v.desiredSpeed=desired;
  let throttle=0;
  if(v.speed<desired)throttle=1;else if(v.speed>desired+4)throttle=-.6;
  if(Math.abs(v.speed)<.6&&desired>3){
    v.stuckT+=dt;
    if(v.stuckT>1.4){v.reverseT=.75;v.reverseSteer=st.steer>=0?-.9:.9;v.stuckT=0;}
  }else v.stuckT=Math.max(0,v.stuckT-dt*2);
  updateVehiclePhysics(v,dt,{throttle,steer:st.steer});
}
function updateVehicles(dt){
  // speler-rijgedrag eerst
  if(player.mode==='car'&&player.vehicle)updatePlayerInCar(dt);
  for(const v of vehicles){
    if(v===player.vehicle)continue;
    if(v.wrecked){updateVehiclePhysics(v,dt,{});continue;}
    if(v.driver==='parked'){
      v.speed=lerp(v.speed,0,clamp(dt*2,0,1));
      if(Math.abs(v.speed)>.05)updateVehiclePhysics(v,dt,{});
      continue;
    }
    if(v.driver==='traffic')updateTraffic(v,dt);
    else if(v.driver==='police')updatePoliceCar(v,dt);
    else if(v.driver==='mission'){ /* staat stil tot marker */ }
  }
  collideVehiclePairs(dt);
  // voetgangers raken
  for(const v of vehicles){
    if(v.hitPedCool>0){v.hitPedCool-=dt;}
    if(Math.abs(v.speed)<4.5||v.hitPedCool>0)continue;
    const f=vehicleForward(v),r=vehicleRight(v);
    for(const ped of peds){
      const dx=ped.group.position.x-v.group.position.x,dz=ped.group.position.z-v.group.position.z;
      const ahead=dx*f.x+dz*f.z,lat=dx*r.x+dz*r.z;
      if(ahead>-.5&&ahead<v.len/2+1.2&&Math.abs(lat)<v.wid/2+.5){
        if(ped.state==='down')continue;
        knockPed(ped);
        v.hitPedCool=1.2;
        v.speed*=.55;
        spawnBurst(new THREE.Vector3(ped.group.position.x,1,ped.group.position.z),0xffd23c,5,2,1,.45,-5,2);
        if(v===player.vehicle){
          addCrime(85,'aanrijding');
          damagePlayer(2);
          AudioSys.crash(.7);
          CAM.shake=Math.max(CAM.shake,.3);
          showSubtitle(choice(['Verdorie! Hij sprong zomaar over!','Dat wordt een schadeclaim…','RECHTDOOR... OEPS.']),1800);
        }
        if(v.isPolice&&v!==player.vehicle){/* politie rijdt ook weleens iemand om: humor, geen straf */}
        break;
      }
    }
  }
}
function collideVehiclePairs(dt){
  for(let i=0;i<vehicles.length;i++){
    const a=vehicles[i];
    const af=vehicleForward(a);
    const aPts=[{x:a.group.position.x+af.x*(a.len/2-.9),z:a.group.position.z+af.z*(a.len/2-.9)},{x:a.group.position.x-af.x*(a.len/2-.9),z:a.group.position.z-af.z*(a.len/2-.9)}];
    for(let j=i+1;j<vehicles.length;j++){
      const b=vehicles[j];
      const d=dist2d(a.group.position.x,a.group.position.z,b.group.position.x,b.group.position.z);
      if(d>(a.len+b.len)*.62)continue;
      const bf=vehicleForward(b);
      const bPts=[{x:b.group.position.x+bf.x*(b.len/2-.9),z:b.group.position.z+bf.z*(b.len/2-.9)},{x:b.group.position.x-bf.x*(b.len/2-.9),z:b.group.position.z-bf.z*(b.len/2-.9)}];
      let pushed=false;
      for(const pa of aPts)for(const pb of bPts){
        const dx=pb.x-pa.x,dz=pb.z-pa.z,dd=Math.hypot(dx,dz),rr=(a.wid+b.wid)/2+.25;
        if(dd<rr&&dd>.001){
          const push=(rr-dd)/2;
          const nx=dx/dd,nz=dz/dd;
          a.group.position.x-=nx*push;a.group.position.z-=nz*push;
          b.group.position.x+=nx*push;b.group.position.z+=nz*push;
          pushed=true;
        }
      }
      if(pushed){
        const rel=Math.abs(a.speed-b.speed)+Math.abs(Math.sin(angleDiff(a.yaw,b.yaw)))*Math.min(Math.abs(a.speed),Math.abs(b.speed));
        const avg=(a.speed+b.speed)/2;
        a.speed=lerp(a.speed,avg*.6,.5);b.speed=lerp(b.speed,avg*.6,.5);
        if(rel>6){
          if(a.hitCool<=0){a.health-=clamp((rel-5)*.9,0,26);a.hitCool=.6;}
          if(b.hitCool<=0){b.health-=clamp((rel-5)*.9,0,26);b.hitCool=.6;}
          const nearP=player.vehicle===a||player.vehicle===b;
          if(nearP){
            CAM.shake=Math.max(CAM.shake,clamp(rel/30,0,.8));
            AudioSys.crash(clamp(rel/24,.25,1));
            if(rel>13)damagePlayer(clamp(rel*.35,0,18));
            if(a.isPolice||b.isPolice)addCrime(55,'botsing met politie',true);
          }else if(dist2d(a.group.position.x,a.group.position.z,player.group.position.x,player.group.position.z)<80){
            AudioSys.crash(.35);
          }
          if(a.health<=0&&!a.wrecked)wreckVehicle(a);
          if(b.health<=0&&!b.wrecked)wreckVehicle(b);
          if(a.isPolice||b.isPolice)addCrime(0,'',true);
        }
      }
    }
  }
}
/* ---- verkeer onderhouden ---- */
let trafficTimer=0;
function maintainTraffic(dt){
  trafficTimer-=dt;
  if(trafficTimer>0)return;
  trafficTimer=.5;
  const pp=player.group.position;
  let count=0;
  for(let i=vehicles.length-1;i>=0;i--){
    const v=vehicles[i];
    if(v.driver==='traffic'){
      count++;
      const d=dist2d(v.group.position.x,v.group.position.z,pp.x,pp.z);
      if(d>330||d<26&&Math.random()<.1){
        removeVehicle(v);count--;
      }
    }
  }
  while(count<trafficTarget){
    if(!spawnTrafficCar(true))break;
    count++;
  }
}
/* ---- politie-beheer ---- */
let policeTimer=0;
function wantedStars(){
  const pts=G.wantedPoints;
  if(pts<45)return 0;
  if(pts<110)return 1;
  if(pts<200)return 2;
  if(pts<320)return 3;
  if(pts<470)return 4;
  return 5;
}
function maintainPolice(dt){
  policeTimer-=dt;
  const stars=wantedStars();
  let cops=vehicles.filter(v=>v.isPolice&&v.driver==='police'&&!v.wrecked);
  if(stars===0){
    G.hiddenT+=dt;
    if(dt>0&&G.wantedPoints>0){
      // langzaam afkoelen als niemand je ziet
      if(policeNear(85)===0){
        G.wantedPoints=Math.max(0,G.wantedPoints-dt*2.2);
        if(G.wantedPoints<45){G.wantedPoints=0;clearPoliceCars();showSubtitle('De politie is je kwijt. Voor nu.',2200,'DISPATCH');}
      }
    }
    AudioSys.setSiren(0);
    return;
  }
  G.hiddenT=0;
  if(policeTimer<=0){
    policeTimer=.8;
    const want=Math.min(stars,4);
    cops=vehicles.filter(v=>v.isPolice&&v.driver==='police'&&!v.wrecked);
    if(cops.length<want)spawnPoliceCar();
    // te verre agenten dichterbij halen
    for(const v of cops){
      const d=dist2d(v.group.position.x,v.group.position.z,player.group.position.x,player.group.position.z);
      if(d>300){
        const n=nearestNode(player.group.position.x,player.group.position.z);
        let placed=false;
        for(const cand of nodeList){
          const dd=dist2d(cand.x,cand.z,player.group.position.x,player.group.position.z);
          if(dd>90&&dd<160&&cand.neighbors.length){
            const nb=nodes.get(choice(cand.neighbors));
            const hv=new THREE.Vector3(nb.x-cand.x,0,nb.z-cand.z).normalize();
            const lp=laneOffsetPoint(cand,hv,3.4);
            v.group.position.set(lp.x,groundHeight(lp.x,lp.z),lp.z);
            v.yaw=Math.atan2(hv.x,hv.z);v.speed=8;
            v.node=nodeKey(cand.x,cand.z);v.targetNode=nodeKey(nb.x,nb.z);v.path=null;
            placed=true;break;
          }
        }
        if(!placed&&n){v.group.position.set(n.x+30,0,n.z+30);}
      }
    }
  }
  // sirene volume
  let nearest=1e9;
  for(const v of vehicles)if(v.isPolice&&v.driver==='police'){
    const d=dist2d(v.group.position.x,v.group.position.z,player.group.position.x,player.group.position.z);
    if(d<nearest)nearest=d;
  }
  AudioSys.setSiren(nearest<220?clamp(.16-(nearest/220)*.13,0,.16):0);
  // busted-meter
  const pp=player.group.position;
  const slow=player.mode==='foot'?player.speedNow<1.4:Math.abs(player.vehicle.speed)<2.2;
  let closeCop=false;
  for(const v of vehicles)if(v.isPolice&&v.driver==='police'&&dist2d(v.group.position.x,v.group.position.z,pp.x,pp.z)<10)closeCop=true;
  if(closeCop&&slow&&!G.dead){
    G.busted+=dt;
    if(G.busted>1&&!G.bustedWarned){G.bustedWarned=true;showSubtitle('BLIJF STAAN! HANDEN OMHOOG!',1800,'AGENT');AudioSys.beep(220,.3,'square',.18);}
    if(G.busted>=3.2)onPlayerBusted();
  }else{
    G.busted=Math.max(0,G.busted-dt*1.4);
    if(G.busted===0)G.bustedWarned=false;
  }
}
function spawnPoliceCar(){
  const pp=player.group.position;
  let best=null,bd=1e9;
  for(const n of nodeList){
    if(!n.neighbors.length)continue;
    const d=dist2d(n.x,n.z,pp.x,pp.z);
    if(d>95&&d<190&&d<bd){bd=d;best=n;}
  }
  if(!best)best=nearestNode(pp.x,pp.z);
  if(!best)return null;
  const nb=nodes.get(choice(best.neighbors));
  const hv=new THREE.Vector3(nb.x-best.x,0,nb.z-best.z).normalize();
  const lp=laneOffsetPoint(best,hv,3.4);
  const v=spawnVehicle('sedan',lp.x,lp.z,Math.atan2(hv.x,hv.z),'police',0x14418c,true);
  v.maxSpeed*=1.14;
  v.node=nodeKey(best.x,best.z);v.targetNode=nodeKey(nb.x,nb.z);
  return v;
}
function clearPoliceCars(){
  for(let i=vehicles.length-1;i>=0;i--){
    const v=vehicles[i];
    if(v.isPolice&&v.driver==='police'){v.driver='parked';}
  }
  // politieauto's die je hebt gestolen blijven van jou
}
/* ================= DAG / NACHT & AMBIENT-ANIMATIE ================= */
const dayStops=[
  // Nederlands licht: veel bewolking, zachte schaduwen, gedempte ochtend/avond (geen synthwave)
  {h:0,  top:0x070b14,hor:0x1b2330,fog:0x151b25,sun:0x8899cc,sunI:.12,hemi:.30,fogFar:300,cloud:0x232a36,cdark:0x0e1219,cover:.72},
  {h:5,  top:0x0a0f1b,hor:0x26303e,fog:0x1c2430,sun:0x8899cc,sunI:.12,hemi:.32,fogFar:300,cloud:0x2c3340,cdark:0x12161e,cover:.72},
  {h:6.3,top:0x56657a,hor:0xd3ad8e,fog:0xa89e96,sun:0xffbf8a,sunI:.75,hemi:.62,fogFar:300,cloud:0xcab4a2,cdark:0x5f6069,cover:.66},
  {h:8.5,top:0x7c93a9,hor:0xd3dbe0,fog:0xb7c1c8,sun:0xfff0dc,sunI:1.65,hemi:1.15,fogFar:330,cloud:0xeef0f1,cdark:0x8a939b,cover:.6},
  {h:12, top:0x8ba0b2,hor:0xdde3e6,fog:0xc0c8cd,sun:0xfff6ea,sunI:1.5,hemi:1.25,fogFar:340,cloud:0xf1f2f2,cdark:0x939ba2,cover:.66},
  {h:16, top:0x8799ab,hor:0xdcdfe0,fog:0xbec4c7,sun:0xfff0dc,sunI:1.55,hemi:1.18,fogFar:340,cloud:0xeeeeec,cdark:0x8e949a,cover:.62},
  {h:18.3,top:0x56677c,hor:0xdcb08a,fog:0xb8a594,sun:0xffb070,sunI:1.25,hemi:.82,fogFar:320,cloud:0xdcbca0,cdark:0x66636c,cover:.6},
  {h:19.6,top:0x242d3f,hor:0x75666a,fog:0x46464f,sun:0xd08a6a,sunI:.42,hemi:.5,fogFar:300,cloud:0x55505a,cdark:0x26262e,cover:.66},
  {h:20.8,top:0x070b14,hor:0x1b2330,fog:0x151b25,sun:0x8899cc,sunI:.12,hemi:.30,fogFar:300,cloud:0x232a36,cdark:0x0e1219,cover:.72},
  {h:24, top:0x070b14,hor:0x1b2330,fog:0x151b25,sun:0x8899cc,sunI:.12,hemi:.30,fogFar:300,cloud:0x232a36,cdark:0x0e1219,cover:.72},
];
const _c1=new THREE.Color(),_c2=new THREE.Color(),_c3=new THREE.Color();
function stopColor(a,b,key,t,out){out.setHex(a[key]);_c3.setHex(b[key]);out.lerp(_c3,t);return out;}
let nightFactor=0;
function updateDayCycle(dt){
  if(G.started)G.timeMinutes=(G.timeMinutes+dt*3)%(24*60); // 1 echte seconde = 3 spelminuten (titelmenu: tijd staat stil)
  const h=G.timeMinutes/60;
  let a=dayStops[0],b=dayStops[dayStops.length-1];
  for(let i=0;i<dayStops.length-1;i++)if(h>=dayStops[i].h&&h<=dayStops[i+1].h){a=dayStops[i];b=dayStops[i+1];break;}
  const t=(h-a.h)/Math.max(.001,b.h-a.h);
  stopColor(a,b,'top',t,skyMat.uniforms.top.value);
  stopColor(a,b,'hor',t,skyMat.uniforms.bottom.value);
  stopColor(a,b,'fog',t,scene.fog.color);
  stopColor(a,b,'cloud',t,skyMat.uniforms.cloudCol.value);
  stopColor(a,b,'cdark',t,skyMat.uniforms.cloudDark.value);
  skyMat.uniforms.cover.value=lerp(a.cover,b.cover,t);
  skyMat.uniforms.time.value+=dt;
  _c1.setHex(a.sun);_c2.setHex(b.sun);sunLight.color.lerpColors(_c1,_c2,t);
  sunLight.intensity=lerp(a.sunI,b.sunI,t);
  hemi.intensity=lerp(a.hemi,b.hemi,t);
  scene.fog.far=lerp(a.fogFar,b.fogFar,t);
  amb.intensity=.05+hemi.intensity*.1;
  // zonpositie (06:00–19:30 overdag)
  const focus=G.started?player.group.position:new THREE.Vector3(-60,0,60);
  const prog=clamp((h-6)/13.5,0,1);
  const sunDir=new THREE.Vector3(Math.cos(prog*Math.PI)*.9,Math.sin(prog*Math.PI)*1+.06,.42).normalize();
  const isDay=h>5.8&&h<19.8;
  const elev=Math.sin(prog*Math.PI);
  const lightPos=focus.clone().addScaledVector(sunDir,240);
  sunLight.position.copy(lightPos);
  sunLight.target.position.set(focus.x,0,focus.z);
  sunLight.target.updateMatrixWorld();
  sunSprite.position.copy(focus).addScaledVector(sunDir,1350);
  sunSprite.material.opacity=isDay?clamp(elev*3,0,1)*.3:0;
  sunSprite.scale.setScalar(190+elev*110);
  // maan
  const mprog=clamp(((h+24-19.5)%24)/10,0,1);
  const moonDir=new THREE.Vector3(Math.cos(mprog*Math.PI)*.8,Math.sin(mprog*Math.PI)*.9+.15,-.35).normalize();
  moonSprite.position.copy(focus).addScaledVector(moonDir,1350);
  const isNight=h<5.8||h>19.8;
  moonSprite.material.opacity=isNight?.95:0;
  skyMat.uniforms.sunDir.value.copy(isDay?sunDir:moonDir);
  skyMat.uniforms.sunCol.value.copy(sunLight.color).multiplyScalar(isDay?.9:.25);
  if(!isDay){
    sunLight.position.copy(focus).addScaledVector(moonDir,240);
    sunLight.color.setHex(0x8fa8dd);
    sunLight.intensity=.3;
  }
  nightFactor=isNight?clamp(1-Math.abs(Math.sin(prog*Math.PI))*0+ (h>19.8?(h-19.8):(5.8-h))/1.2,0,1):0;
  if(h>18.6&&h<20.4)nightFactor=clamp((h-18.6)/1.8,0,1);
  if(h>4.8&&h<6.2)nightFactor=1-clamp((h-4.8)/1.4,0,1);
  if(scene.userData.starMat)scene.userData.starMat.opacity=nightFactor*.95;
  lampHeadMat.emissiveIntensity=nightFactor*2.4;
  if(lampPools.length){lampPools[0].material.opacity=nightFactor*.5;for(const pool of lampPools)pool.visible=nightFactor>.02;}
  for(const m of windowMats)m.emissiveIntensity=.06+nightFactor*1.25;
  for(const v of vehicles){
    const parts=v.group.userData.parts;
    if(parts.headMat)parts.headMat.emissiveIntensity=.3+nightFactor*2.6;
  }
  // gedeelde koplampbundel volgt de wagen van de speler
  if(player.mode==='car'&&player.vehicle){
    const v=player.vehicle,vp=v.group.position;
    const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw);
    headSpot.position.set(vp.x+fx*(v.len/2),vp.y+1,vp.z+fz*(v.len/2));
    headSpot.target.position.set(vp.x+fx*(v.len/2+16),.4,vp.z+fz*(v.len/2+16));
    headSpot.intensity=nightFactor*260;
  }else headSpot.intensity=0;
  // waterglans
  for(const wm of [waterMat,harborWaterMat,seaWaterMat])wm.envMapIntensity=isNight?.55:1.15;
}
function updateAmbient(dt,t){
  for(const s of ships){
    const g=s.group;
    if(s.type==='sailing'){
      g.position.x+=s.speed*dt;
      g.position.z=224+Math.sin(t*.07+s.phase)*10;
      g.rotation.z=Math.sin(t*.5+s.phase)*.015;
      g.rotation.y=Math.PI/2+Math.sin(t*.05)*.04;
      if(g.position.x>-108&&g.position.x<190)g.position.x=192; // vaart "onder de bruggen door" (onterecht ruimtelijk, maar onzichtbaar)
      if(g.position.x>430)g.position.x=-430;
    }else if(s.type==='static'){
      g.position.y=Math.sin(t*.6+s.phase)*.12;
      g.rotation.z=Math.sin(t*.45+s.phase)*.01;
    }else if(s.type==='buoy'){
      g.position.y=Math.sin(t*1.1+s.phase)*.25;
      g.rotation.x=Math.sin(t*.9+s.phase)*.12;g.rotation.z=Math.cos(t*.8+s.phase)*.12;
    }else if(s.type==='cloud'){
      g.position.x+=g.userData.speed*dt;
      if(g.position.x>580)g.position.x=-580;
      const mat=g.children[0]&&g.children[0].material;
      if(mat)mat.opacity=.42-nightFactor*.3;
    }
  }
  for(const c of cranes){
    c.jib.rotation.y=Math.sin(t*.07+c.phase)*.6;
    const lift=13+Math.sin(t*.13+c.phase*2)*4.5;
    c.cable.position.y=-lift/2;
    c.cable.scale.y=lift/16;
    c.hang.position.y=-lift-1.6;
  }
  if(train){
    train.position.x+=train.userData.speed*dt;
    if(train.position.x>470){
      train.position.x=-560;
      if(G.started&&dist2d(player.group.position.x,player.group.position.z,train.position.x,train.position.z)<260)AudioSys.trainHorn();
    }
  }
  if(lighthouseHead){
    lighthouseHead.rotation.y=t*.45;
    const beam=lighthouseHead.children[1];
    if(beam)beam.material.opacity=nightFactor*.17;
  }
  for(let fi=0;fi<flags.length;fi++){
    const f=flags[fi],geo=f.geometry,posAttr=geo.attributes.position,base=f.userData.flagBase;
    if(!base)continue;
    const w=f.geometry.parameters.width;
    for(let i=0;i<posAttr.count;i++){
      const bx=base[i*3],by=base[i*3+1];
      const edge=(bx+w/2)/w;
      posAttr.setZ(i,Math.sin(bx*2.4+t*7+fi*2)* .16*edge);
    }
    posAttr.needsUpdate=true;
  }
  for(const wt of waterTexs)wt.offset.set(t*.008,t*.013);
}
/* ================= MISIE-SYSTEEM ================= */
const mission={active:false,idx:0,type:'',stage:'',def:null,target:new THREE.Vector3(),checkpoints:[],cpIdx:0,timeLeft:0,vehicle:null,delayT:0,hiddenT:0};
let markerGroup=null,markerBeamMat=null,markerRingMat=null,markerIcon=null,packageMesh=null;
const iconTextures={};
function makeIconTexture(symbol,bg,fg){
  const t=canvasTex(128,128,(x)=>{
    x.clearRect(0,0,128,128);
    x.fillStyle=bg;x.beginPath();x.arc(64,64,56,0,7);x.fill();
    x.strokeStyle='#ffffff';x.lineWidth=7;x.beginPath();x.arc(64,64,53,0,7);x.stroke();
    x.fillStyle=fg;x.font='900 64px Arial';x.textAlign='center';x.textBaseline='middle';
    x.shadowColor='rgba(0,0,0,.6)';x.shadowBlur=5;x.shadowOffsetY=3;
    x.fillText(symbol,64,68);
  });
  t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;
  return t;
}
function createMissionMarker(){
  iconTextures.generic=makeIconTexture('!','#ffc565','#191919');
  iconTextures.cash=makeIconTexture('$','#0c7a3c','#7dff9a');
  iconTextures.car=makeIconTexture('➤','#ff9a00','#ffffff');
  iconTextures.flag=makeIconTexture('⚑','#01cdfe','#ffffff');
  iconTextures.finish=makeIconTexture('★','#ffd23c','#5a3200');
  iconTextures.hide=makeIconTexture('◆','#7b2ff7','#ffffff');
  markerGroup=new THREE.Group();
  markerBeamMat=new THREE.MeshBasicMaterial({color:0xff2e88,transparent:true,opacity:.27,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending});
  const beam=new THREE.Mesh(new THREE.CylinderGeometry(1.95,1.95,.42,20,1,true),markerBeamMat);
  beam.position.y=.35;markerGroup.add(beam);
  markerRingMat=new THREE.MeshBasicMaterial({color:0xffe45e,transparent:true,opacity:.9});
  const ring=new THREE.Mesh(new THREE.TorusGeometry(2.8,.16,8,36),markerRingMat);
  ring.rotation.x=Math.PI/2;ring.position.y=.22;markerGroup.add(ring);
  markerIcon=new THREE.Sprite(new THREE.SpriteMaterial({map:iconTextures.generic,transparent:true,depthWrite:false}));
  markerIcon.scale.set(1.75,1.75,1);markerIcon.position.y=6.4;markerGroup.add(markerIcon);
  markerGroup.visible=false;
  scene.add(markerGroup);
  // pakketje
  packageMesh=new THREE.Group();
  const boxM=box(1,.7,.8,new THREE.MeshStandardMaterial({color:0xa87c4a,roughness:.85}),0,.38,0,packageMesh);
  box(1.04,.14,.84,new THREE.MeshStandardMaterial({color:0x6e4f28,roughness:.8}),0,.62,0,packageMesh);
  box(.16,.74,.84,new THREE.MeshStandardMaterial({color:0xd8322a,roughness:.7}),0,.4,0,packageMesh);
  packageMesh.visible=false;
  scene.add(packageMesh);
}
function setMarker(x,z,icon='generic',color=0xff2e88){
  if(!markerGroup)return;
  markerGroup.position.set(x,groundHeight(x,z),z);
  markerGroup.visible=true;
  markerBeamMat.color.setHex(color);
  markerRingMat.color.setHex(color===0x01cdfe?0x9be8ff:0xffe45e);
  if(iconTextures[icon])markerIcon.material.map=iconTextures[icon];
  markerIcon.material.needsUpdate=true;
}
function hideMarker(){if(markerGroup)markerGroup.visible=false;}
function updateMarkerVisual(t){
  if(!markerGroup||!markerGroup.visible)return;
  markerGroup.rotation.y=t*.55;
  markerIcon.position.y=3.35+Math.sin(t*3.2)*.14;
  const s=1+Math.sin(t*5)*.06;
  markerGroup.scale.set(s,1,s);
}
const MAIN_MISSIONS=[
  {type:'delivery',name:'01 • DE HAVENKADE',reward:250,pickup:[10,-12],dropoff:[27,-27],dropoffName:'Ome Henk bij de fontein',
   desc:'Haal het pakketje op bij het Schouwburgplein.',who:'SANNE',
   intro:'Rico, haal het pakketje op. Ome Henk wacht bij de fontein.'},
  {type:'delivery',name:'02 • SPOEDKLUS',reward:450,pickup:[96,-236],dropoff:[103,-24],time:80,who:'BAAS VAN DER MEER',
   desc:'Stap in een auto en bezorg de medische zending bij het ziekenhuis. Voor de klok!',
   intro:'Garage Van der Meer naar ziekenhuis Maasland. Gas erop, maar vermijd de politie ermee.'},
  {type:'race',name:'03 • SCHEURBRUG SPRINT',reward:700,time:95,who:'RICO',
   desc:'Volg de blauwe checkpoints: over de Erasmusbrug, langs de Kop van Zuid en terug naar het plein!',
   intro:'De bruggen roepen! Pak de checkpoints in volgorde. Eerst als de bliksem, boetes komen later.'},
  {type:'steal',name:'04 • DE PINK LADY',reward:1000,dropoff:[96,-226],who:'SANNE',
   desc:'Jat de opvallende roze sportwagen bij de westhaven en lever hem af bij Garage Van der Meer.',
   intro:'Er staat een peperdure roze sportwagen te glimmen bij de Westhavenweg. Rij hem naar de garage bij het station. Stil hè?'},
  {type:'escape',name:'05 • WEGWEZEN!',reward:800,who:'DISPATCH',
   desc:'De politie heeft het op je gemunt. Blijf uit hun zicht tot de sterren verdwijnen.',
   intro:'Ze hebben je gezien, Rico. Rij als een gek weg en verstop je tot ze afhaken.'},
  {type:'race',name:'06 • HAVENCIRCUIT',reward:1200,time:130,who:'RICO',
   desc:'Een rondje om de haven: noordkade, westkade en terug. Volg de checkpoints!',
   intro:'Het hele havengebied als racebaan. Kranen, containers en jij. Laat zien wat je kan.'},
];
const RACE1=[[80,160],[80,195],[160,195],[160,240],[160,280],[80,280],[0,280],[-80,280],[-80,240],[-80,195],[-80,80],[0,80]];
const RACE2=[[0,80],[-80,80],[-160,80],[-240,80],[-240,160],[-240,195],[-240,160],[-240,80],[-160,80],[-80,80],[-80,160],[-80,195]];
const DELIVERY_SPOTS=[
  {n:'Café Haven • Schouwburgplein',p:[10,-12]},{n:'Garage Van der Meer',p:[96,-236]},
  {n:'Ziekenhuis Maasland',p:[103,-24]},{n:'Politiebureau',p:[-104,62]},
  {n:'Westhaven • Kraan 1',p:[-226,124]},{n:'Oosthaven • Kraan 2',p:[-84,158]},
  {n:'Maasboulevard',p:[120,184]},{n:'Rotterdam Centraal',p:[20,-252]},
  {n:'Kerkplein',p:[-24,-8]},{n:'Stadhuis',p:[-24,66]},
];
function randomDeliveryDef(idx){
  const a=choice(DELIVERY_SPOTS);
  let b=choice(DELIVERY_SPOTS),guard=0;
  while(b===a&&guard++<20)b=choice(DELIVERY_SPOTS);
  const d=dist2d(a.p[0],a.p[1],b.p[0],b.p[1]);
  return {type:'delivery',name:'WEEKTAKEN • '+pad(idx-5,2),reward:Math.round(220+d*1.4),pickup:a.p,dropoff:b.p,
    pickupName:a.n,dropoffName:b.n,time:d>230?115:0,who:'SANNE',
    desc:`Haal het pakket op bij ${a.n} en bezorg het bij ${b.n}.`,
    intro:'Nieuwe klus, Rico. Pakket ophalen, pakket wegbrengen, geld tellen. Zo simpel is het leven.'};
}
function spawnMissionCar(){
  for(let i=vehicles.length-1;i>=0;i--){
    const v=vehicles[i];
    if(v.marked&&v!==player.vehicle)removeVehicle(v);
  }
  const spots=[[-236.6,132,0],[-236.6,104,0],[-76,128,Math.PI]];
  const [x,z,yaw]=choice(spots);
  const v=spawnVehicle('sports',x,z,yaw,'mission',0xff2e88,false);
  v.marked=true;
  return v;
}
function setObjective(name,desc){
  $('mName').textContent=name;
  $('mDesc').textContent=desc;
}
function startMission(idx,retry=false){
  mission.idx=idx;
  const def=idx<MAIN_MISSIONS.length?MAIN_MISSIONS[idx]:randomDeliveryDef(idx);
  mission.def=def;mission.type=def.type;mission.active=true;mission.hiddenT=0;
  mission.timeLeft=def.time||0;
  player.hasPackage=false;
  if(packageMesh)packageMesh.visible=false;
  hideMarker();
  if(def.type==='delivery'){
    mission.stage='pickup';
    if(packageMesh){
      packageMesh.position.set(def.pickup[0],groundHeight(def.pickup[0],def.pickup[1]),def.pickup[1]);
      packageMesh.visible=true;
    }
    setMarker(def.pickup[0],def.pickup[1],'generic',0xff2e88);
    setObjective(def.name,def.desc);
  }else if(def.type==='race'){
    mission.stage='race';
    mission.checkpoints=(idx===2?RACE1:RACE2).map(p=>({x:p[0],z:p[1]}));
    mission.cpIdx=0;
    const cp=mission.checkpoints[0];
    setMarker(cp.x,cp.z,'flag',0x01cdfe);
    setObjective(def.name,def.desc);
  }else if(def.type==='steal'){
    mission.stage='steal';
    if(!mission.vehicle||mission.vehicle.wrecked||!vehicles.includes(mission.vehicle))mission.vehicle=spawnMissionCar();
    const vp=mission.vehicle.group.position;
    setMarker(vp.x,vp.z,'car',0xff9a00);
    setObjective(def.name,def.desc);
  }else if(def.type==='escape'){
    mission.stage='escape';
    G.wantedPoints=Math.max(G.wantedPoints,340);
    setMarker(player.group.position.x,player.group.position.z,'hide',0x7b2ff7);
    setObjective(def.name,def.desc);
  }
  if(!retry)showSubtitle(def.intro,3400,def.who);
}
function missionTargetPos(){
  if(!mission.active)return null;
  if(mission.type==='delivery'){
    const p=mission.stage==='pickup'?mission.def.pickup:mission.def.dropoff;
    return {x:p[0],z:p[1]};
  }
  if(mission.type==='race'){
    const cp=mission.checkpoints[mission.cpIdx];
    return cp?{x:cp.x,z:cp.z}:null;
  }
  if(mission.type==='steal'){
    if(mission.stage==='steal'&&mission.vehicle)return{x:mission.vehicle.group.position.x,z:mission.vehicle.group.position.z};
    return{x:mission.def.dropoff[0],z:mission.def.dropoff[1]};
  }
  if(mission.type==='escape')return{x:player.group.position.x,z:player.group.position.z};
  return null;
}
function completeMission(){
  const def=mission.def;if(!def)return;
  mission.active=false;mission.delayT=4;
  player.hasPackage=false;
  if(packageMesh)packageMesh.visible=false;
  hideMarker();
  addMoney(def.reward,true);AudioSys.missionDone();
  showToast('MISSIE VOLTOOID','+$'+def.reward+'  •  '+def.name,2600);
  const p=player.group.position.clone();p.y+=2;
  spawnBurst(p,0xffd23c,16,4,2,.8,-4,4);
  spawnBurst(p,0xff71ce,12,3,1.7,.7,-4,4);
  if(mission.vehicle){mission.vehicle.marked=false;mission.vehicle=null;}
  showSubtitle(choice(['Mooi werk, Rico.','Zo rol je de centen binnen.','Rotterdam is van jou, man.']),2400,'SANNE');
  mission.idx++;
  saveGame();
}
function failMission(reason){
  mission.active=false;mission.delayT=3;
  player.hasPackage=false;
  if(packageMesh)packageMesh.visible=false;
  hideMarker();
  AudioSys.missionFail();
  showToast('MISSIE MISLUKT',reason||'',2200);
  setObjective('Mislukt','Er komt zo een nieuwe kans…');
}
function resetMissionToStart(){
  if(!mission.def)return;
  if(mission.type==='delivery')player.hasPackage=false;
  startMission(mission.idx,true);
}
function updateMission(dt){
  if(mission.delayT>0){
    mission.delayT-=dt;
    if(mission.delayT<=0&&G.started&&!G.dead)startMission(mission.idx);
    return;
  }
  if(!mission.active||!mission.def)return;
  const def=mission.def,pp=player.group.position;
  if(mission.timeLeft>0){
    mission.timeLeft-=dt;
    if(mission.timeLeft<=0){failMission('Tijd om!');return;}
  }
  if(mission.type==='delivery'){
    if(mission.stage==='pickup'){
      const d=dist2d(pp.x,pp.z,def.pickup[0],def.pickup[1]);
      const rr=player.mode==='car'?3.4:2.2;
      if(d<rr){
        mission.stage='dropoff';
        player.hasPackage=true;
        if(packageMesh)packageMesh.visible=false;
        AudioSys.pickup();
        setMarker(def.dropoff[0],def.dropoff[1],'cash',0xff2e88);
        const dest=def.dropoffName||'de bestemming';
        setObjective(def.name,`Breng het pakket naar ${dest}.`);
        showSubtitle('Pakket opgepikt. Voorzichtig rijden, Rico.',2000,def.who);
      }
    }else if(mission.stage==='dropoff'){
      const d=dist2d(pp.x,pp.z,def.dropoff[0],def.dropoff[1]);
      const rr=player.mode==='car'?4.6:2.6;
      if(d<rr)completeMission();
    }
  }else if(mission.type==='race'){
    const cp=mission.checkpoints[mission.cpIdx];
    if(cp){
      const d=dist2d(pp.x,pp.z,cp.x,cp.z);
      const rr=player.mode==='car'?6:3.2;
      if(d<rr){
        mission.cpIdx++;
        AudioSys.beep(920,.12,'square',.14);
        const bp=new THREE.Vector3(cp.x,groundHeight(cp.x,cp.z)+2,cp.z);
        spawnBurst(bp,0x01cdfe,10,3,1.6,.6,-3,3);
        if(mission.cpIdx>=mission.checkpoints.length){
          completeMission();
        }else{
          const next=mission.checkpoints[mission.cpIdx];
          setMarker(next.x,next.z,mission.cpIdx===mission.checkpoints.length-1?'finish':'flag',0x01cdfe);
          if(mission.cpIdx===1||mission.cpIdx%4===0)showSubtitle(`Checkpoint ${mission.cpIdx}/${mission.checkpoints.length} — doorrijden!`,1500,'RICO');
        }
      }
    }
  }else if(mission.type==='steal'){
    if(mission.vehicle&&mission.vehicle.wrecked&&player.vehicle!==mission.vehicle){
      failMission('De Pink Lady is total loss!');return;
    }
    if(mission.stage==='steal'){
      if(mission.vehicle){
        const vp=mission.vehicle.group.position;
        setMarker(vp.x,vp.z,'car',0xff9a00);
      }
      if(player.vehicle&&mission.vehicle&&player.vehicle===mission.vehicle){
        mission.stage='deliver';
        AudioSys.pickup();
        if(policeNear(75)>0)addCrime(130,'sportwagen gestolen');
        else addCrime(45,'sportwagen gestolen');
        setMarker(def.dropoff[0],def.dropoff[1],'cash',0xff9a00);
        setObjective(def.name,'Wegwezen! Breng de Pink Lady naar Garage Van der Meer bij het station.');
        showSubtitle('Hij is van jou! Nu rustig naar de garage, geen schrammen.',2400,'SANNE');
      }
    }else if(mission.stage==='deliver'){
      const d=dist2d(pp.x,pp.z,def.dropoff[0],def.dropoff[1]);
      if(player.vehicle&&mission.vehicle&&player.vehicle===mission.vehicle&&d<5.5){
        completeMission();
      }else if(d<6&&player.vehicle!==mission.vehicle){
        mission.remindT=(mission.remindT||0)-dt;
        if(mission.remindT<=0){mission.remindT=5;showSubtitle('Eerst de Pink Lady ophalen — hij staat bij de Westhavenweg!',2200,'SANNE');}
      }
    }
  }else if(mission.type==='escape'){
    const nd=nearestCopDist();
    if(nd>95){
      mission.hiddenT+=dt;
      G.wantedPoints=Math.max(90,G.wantedPoints-dt*7);
    }else{
      mission.hiddenT=Math.max(0,mission.hiddenT-dt*1.5);
    }
    if(mission.hiddenT>=18){
      G.wantedPoints=0;
      clearPoliceCars();
      completeMission();
    }
  }
}

/* ================= CRIMES / WANTED / EINDIGING ================= */
function nearestCopDist(){
  const pp=player.group.position;let best=1e9;
  for(const v of vehicles)if(v.isPolice&&v.driver==='police'&&!v.wrecked){
    const d=dist2d(v.group.position.x,v.group.position.z,pp.x,pp.z);
    if(d<best)best=d;
  }
  return best;
}
function addCrime(points,label='',silent=false){
  if(!G.started||G.dead||points<=0)return;
  const key=label||'algemeen';
  const now=G.elapsed;
  if(G.crimeCool[key]&&now-G.crimeCool[key]<0.9&&points<80)return;
  G.crimeCool[key]=now;
  const before=wantedStars();
  G.wantedPoints=clamp(G.wantedPoints+points,0,620);
  const after=wantedStars();
  G.saveDirty=true;
  if(after>before&&!silent){
    const lines=[
      'We hebben een verdachte gezien in Rotterdam-Centrum. Eenheden, gaan jullie erheen?',
      'Meldingen over roekeloos rijgedrag. Politie rolt uit!',
      'De verdachte is bekend bij de haven. Zet de achtervolging in!',
      'Meerdere eenheden nodig bij de Erasmusbrug!',
      'ALLE EENHEDEN: pak die crimineel!'
    ];
    showSubtitle(lines[clamp(after-1,0,4)],2600,'DISPATCH');
    AudioSys.beep(440,.14,'square',.12);
    setTimeout(()=>AudioSys.beep(440,.14,'square',.12),170);
  }
}
function teleportPlayer(x,z,yaw){
  if(player.vehicle){player.vehicle.driver='parked';player.vehicle.speed=0;player.vehicle=null;}
  player.mode='foot';
  player.group.position.set(x,groundHeight(x,z),z);
  player.group.rotation.set(0,yaw,0);
  player.yaw=yaw;
  player.jumpY=0;player.vy=0;player.onGround=true;
  player.lastPos.copy(player.group.position);
  player.vel.set(0,0,0);
  poseReset(player.ch);
  CAM.yaw=yaw+Math.PI;CAM.init=false;
}
function endRun(type){
  wheel.cancel();
  if(G.dead)return;
  G.dead=true;
  const stars=wantedStars();
  const wt=$('wastedText');
  wt.textContent=type==='busted'?'GEPAKT!':(player.mode==='car'?'VERPLETTERD':'ZIEKENHUIS');
  wt.classList.add('show');
  for(const k in keys)keys[k]=false;
  const wasInCar=player.mode==='car';
  if(player.vehicle){player.vehicle.driver='parked';player.vehicle.speed=0;player.vehicle=null;player.mode='foot';}
  if(!wasInCar)player.group.rotation.x=-1.4;
  AudioSys.missionFail();
  AudioSys.setEngine(0,1,false);AudioSys.setSiren(0);
  setTimeout(()=>$('fade').classList.add('on'),750);
  setTimeout(()=>{
    const fine=type==='busted'?Math.min(player.money,200+stars*300):Math.min(player.money,100+stars*75);
    player.money=Math.max(0,player.money-fine);
    player.health=100;player.armor=0;player.hasPackage=false;
    G.wantedPoints=0;G.busted=0;G.bustedWarned=false;
    clearPoliceCars();
    if(type==='busted'){
      teleportPlayer(-104,64,0);
      showSubtitle(`Borg betaald: -$${fine}. De agenten lachen je uit.`,2800,'AGENT');
    }else{
      teleportPlayer(103,-24,0);
      showSubtitle(`Je wordt wakker in ziekenhuis Maasland. Kosten: -$${fine}.`,2800,'VERPLEEGSTER');
    }
    mission.delayT=0;
    if(mission.def&&mission.active)resetMissionToStart();
    else if(mission.def&&mission.delayT<=0){/* wacht op volgende missie */}
    wt.classList.remove('show');
    $('fade').classList.remove('on');
    G.dead=false;
    saveGame();
  },1850);
}
function onPlayerWasted(){endRun('wasted');}
function onPlayerBusted(){endRun('busted');}

/* ================= UI: ONDERTITEL / TOAST / RADIO / PAUZE ================= */
let _subTimer=null,_toastTimer=null;
function showSubtitle(text,dur=2200,who=null){
  const el=$('subtitle');
  el.innerHTML=who?`<span class="who">${who}:</span>${text}`:text;
  el.classList.add('show');
  clearTimeout(_subTimer);
  _subTimer=setTimeout(()=>el.classList.remove('show'),dur);
}
function showToast(big,small,dur=2200){
  $('toastBig').textContent=big;
  $('toastSmall').textContent=small||'';
  $('toast').classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer=setTimeout(()=>$('toast').classList.remove('show'),dur);
}
function showToastSmall(small){showToast('',small,850);}
function cycleRadioStation(){
  const name=AudioSys.cycleRadio();
  $('radioHud').textContent=name;
  showSubtitle('Radio: '+name,1500,'RADIO');
}
function setPaused(p){
  if(!G.started||G.dead)return;
  if(p)wheel.cancel();
  G.paused=p;
  $('pauseModal').classList.toggle('on',p);
  if(AudioSys.ctx){
    if(p){AudioSys.setEngine(0,1,false);AudioSys.setSiren(0);AudioSys.ctx.suspend();}
    else AudioSys.ctx.resume();
  }
}
function toggleBigMap(force){
  if(!G.started)return;
  G.mapOpen=force!==undefined?force:!G.mapOpen;
  $('bigMapModal').classList.toggle('on',G.mapOpen);
  if(G.mapOpen){wheel.cancel();drawBigMap();}
}

/* ================= STAD-INTERACTIE ================= */
const talkLines={
  greet:['Hé, hoe is het?','Goeiemiddag!','Alles goed, jongen?','Ja, hoi.','Salaam, broer.'],
  flirtNo:['Nee.','Ga weg joh.','Nee, dank je.','Ik heb een vriend, hoor.','Haha, nee.'],
  flirtYes:['Hmm, oké, misschien wel.','Ach, waarom niet.'],
  insult:['Wat zeg je?!','Rot op!','Heb je een probleem?','Wie denk je wel dat je bent?']
};
function nearestTalkPed(maxD=3.6){
  if(player.mode!=='foot')return null;
  const pp=player.group.position;let best=null,bd=maxD;
  for(const ped of peds){
    if(ped.state==='down')continue;
    const d=dist2d(ped.group.position.x,ped.group.position.z,pp.x,pp.z);
    if(d<bd){bd=d;best=ped;}
  }
  return best;
}
function talkTo(kind){
  const ped=nearestTalkPed();if(!ped)return;
  const who=ped.isCop?'AGENT':'VOORBIJGANGER';
  if(ped.isCop){
    if(kind==='greet'){showSubtitle(choice(copLines),2000,who);ped.pauseT=Math.max(1.5,playGesture(ped.ch,'wave'));}
    else if(kind==='flirt')showSubtitle('Dat laat ik maar even voor wat het is.',2200,who);
    else{showSubtitle('Dat noemen wij belediging. Pas op je woorden.',2400,who);addCrime(40,'belediging agent');}
    return;
  }
  if(kind==='greet'){showSubtitle(choice(talkLines.greet),1800,who);ped.pauseT=Math.max(1.5,playGesture(ped.ch,'wave'));}
  else if(kind==='flirt'){
    const yes=Math.random()<.2;
    showSubtitle(yes?choice(talkLines.flirtYes):choice(talkLines.flirtNo),1800,who);
    ped.pauseT=Math.max(1.5,playGesture(ped.ch,yes?'wave':'deny'));
  }
  else{showSubtitle(choice(talkLines.insult),1800,who);startPedFlee(ped,player.group.position);}
}
addEventListener('keydown',e=>{
  if(!G.started||G.paused||G.dead||e.repeat)return;
  if(e.code==='KeyG')talkTo('greet');
  else if(e.code==='KeyT')talkTo('flirt');
  else if(e.code==='KeyV')talkTo('insult');
});
function copsNearCount(d=45){
  const pp=player.group.position;let n=policeNear(d);
  for(const ped of peds)if(ped.isCop&&dist2d(ped.group.position.x,ped.group.position.z,pp.x,pp.z)<d)n++;
  return n;
}

/* ================= HUD ================= */
const hudCache={};
function vehicleDutchName(v){
  if(!v)return'';
  if(v.isPolice)return'politieauto';
  return {sedan:'sedan',hatch:'hatchback',sports:'sportwagen',convertible:'cabrio',pickup:'pickup',taxi:'taxi',truck:'vrachtwagen'}[v.type]||'wagen';
}
function updateHUD(){
  const moneyTxt='$'+player.money.toLocaleString('nl-NL');
  if(hudCache.money!==moneyTxt){hudCache.money=moneyTxt;$('money').textContent=moneyTxt;}
  const mins=G.timeMinutes;
  const clockTxt=pad(Math.floor(mins/60)%24)+':'+pad(Math.floor(mins%60));
  if(hudCache.clock!==clockTxt){hudCache.clock=clockTxt;$('clock').textContent=clockTxt;}
  const stars=wantedStars();
  const hiding=stars===0&&G.wantedPoints>0;
  const skey=stars+'_'+(hiding?1:0);
  if(hudCache.stars!==skey){
    hudCache.stars=skey;
    let html='';
    for(let i=0;i<stars;i++)html+=`<span class="${i<stars?'on':''}">★</span>`;
    $('stars').innerHTML=html;
    $('stars').classList.toggle('hiding',hiding);
  }
  const hp=Math.round(player.health),ap=Math.round(player.armor);
  if(hudCache.hp!==hp){hudCache.hp=hp;$('healthFill').style.width=hp+'%';}
  if(hudCache.ap!==ap){hudCache.ap=ap;$('armorFill').style.width=ap+'%';}
  const speedo=$('speedo');
  if(player.mode==='car'&&player.vehicle){
    speedo.classList.add('on');
    const kmh=Math.round(Math.abs(player.vehicle.speed)*3.6);
    if(hudCache.kmh!==kmh){hudCache.kmh=kmh;$('speedNum').textContent=kmh;}
  }else if(speedo.classList.contains('on'))speedo.classList.remove('on');
  // prompt
  let prompt='';
  if(!G.dead){
    if(G.busted>.2)prompt=`<b>REN!</b> De politie pakt je zo! (${Math.max(0,Math.ceil(3.2-G.busted))}s)`;
    else if(player.enterCandidate)prompt=`<b>F</b> Stap in de ${vehicleDutchName(player.enterCandidate)}`;
  }
  if(hudCache.prompt!==prompt){
    hudCache.prompt=prompt;
    const el=$('prompt');
    el.innerHTML=prompt;
    el.style.display=prompt?'block':'none';
  }
  // interactiemenu bij voetgangers
  const tp=!G.dead?nearestTalkPed():null;
  const ikey=tp?(tp.isCop?'c':'p'):'';
  if(hudCache.interact!==ikey){hudCache.interact=ikey;$('interact').classList.toggle('on',!!ikey);}
  // politiebalk
  const cn=stars>0?copsNearCount():0;
  const pkey=stars>0?cn+'_'+hiding:'';
  if(hudCache.police!==pkey){
    hudCache.police=pkey;
    const pb=$('policeBar');pb.classList.toggle('on',stars>0);
    if(stars>0)pb.innerHTML=`<b>E</b><span>${cn} AGENT${cn===1?'':'EN'}</span><em>${hiding?'ZOEKEN':stars>=3?'KANSLOOS':'ACHTERVOLGING'}</em>`;
  }
  // missie-timer
  let timerTxt='';
  if(mission.active){
    if(mission.type==='escape')timerTxt=`Verstopt: ${Math.floor(mission.hiddenT)}/18s`;
    else if(mission.type==='race')timerTxt=mission.timeLeft>0?`⏱ ${fmtTime(mission.timeLeft)}  •  Checkpoint ${mission.cpIdx+1}/${mission.checkpoints.length}`:`Checkpoint ${mission.cpIdx+1}/${mission.checkpoints.length}`;
    else if(mission.timeLeft>0)timerTxt='⏱ '+fmtTime(mission.timeLeft);

  }
  if(hudCache.timer!==timerTxt){hudCache.timer=timerTxt;$('missionTimer').textContent=timerTxt;}
  if(!hudCache.hintFade&&G.elapsed>14){
    hudCache.hintFade=true;
    $('controlsHint').style.opacity='0';
  }
}
function fmtTime(s){
  s=Math.max(0,Math.ceil(s));
  return Math.floor(s/60)+':'+pad(s%60);
}

/* ================= KAARTEN ================= */
function drawMap(ctx,size,big,t){
  const X=x=>(x-MAPV.x0)/MAPV.span*size, Y=z=>(z-MAPV.z0)/MAPV.span*size;
  ctx.clearRect(0,0,size,size);
  // polder rondom
  ctx.fillStyle='#77875f';ctx.fillRect(0,0,size,size);
  // stadsplattegrond noord (Centrum) en zuid (Kop van Zuid / Feijenoord)
  ctx.fillStyle='#d3cbbb';
  ctx.fillRect(X(-320),Y(-320),X(320)-X(-320),Y(203)-Y(-320));
  ctx.fillRect(X(-330),Y(258),X(330)-X(-330),Y(560)-Y(258));
  // parken en De Kuip
  ctx.fillStyle='#8fa874';
  ctx.fillRect(X(-310),Y(10),X(-250)-X(-310),Y(150)-Y(10));
  ctx.fillStyle='#b23a35';
  ctx.beginPath();ctx.ellipse(X(280),Y(440),(X(310)-X(250))/2,(Y(465)-Y(415))/2,0,0,7);ctx.fill();
  ctx.fillStyle='#ada798';
  for(const b of colliders)if(b.x2-b.x1>4&&b.z2-b.z1>4)
    ctx.fillRect(X(b.x1),Y(b.z1),X(b.x2)-X(b.x1),Y(b.z2)-Y(b.z1));
  ctx.fillStyle='#efe1c7';
  ctx.fillRect(X(27),Y(7.5),X(37)-X(27),Y(72.5)-Y(7.5));
  // havenwater
  ctx.fillStyle='#176f7d';
  ctx.fillRect(X(HARBOR.x1),Y(HARBOR.z1),X(HARBOR.x2)-X(HARBOR.x1),Y(HARBOR.z2)-Y(HARBOR.z1));
  // rivier-label zone
  ctx.fillStyle='#176f7d';
  ctx.fillRect(0,Y(RIVER.z1),size,Y(RIVER.z2)-Y(RIVER.z1));
  // wegen
  ctx.strokeStyle='#514e49';
  ctx.lineWidth=size*(big?.024:.02);
  ctx.lineCap='round';
  const drawn=new Set();
  ctx.beginPath();
  for(const n of nodeList){
    for(const nbKey of n.neighbors){
      const k=[nodeKey(n.x,n.z),nbKey].sort().join('|');
      if(drawn.has(k))continue;drawn.add(k);
      const b=nodes.get(nbKey);if(!b)continue;
      ctx.moveTo(X(n.x),Y(n.z));ctx.lineTo(X(b.x),Y(b.z));
    }
  }
  ctx.stroke();
  // bruggen eroverheen
  ctx.strokeStyle='#67c7d8';
  ctx.lineWidth=size*(big?.03:.026);
  ctx.beginPath();
  for(const bx of BRIDGES){ctx.moveTo(X(bx),Y(190));ctx.lineTo(X(bx),Y(280));}
  ctx.stroke();
  // tramlijn 25
  ctx.strokeStyle='#d4202a';ctx.lineWidth=size*(big?.006:.007);ctx.setLineDash([size*.01,size*.006]);
  ctx.beginPath();ctx.moveTo(X(-80),Y(-238));ctx.lineTo(X(-80),Y(478));ctx.stroke();ctx.setLineDash([]);
  const label=(txt,x,z,col='#ffffff',fs=null)=>{
    if(!big&&fs===null&&txt.length>2)return;
    ctx.font=`700 ${fs||(big?size*.021:size*.03)}px Rajdhani, sans-serif`;
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.shadowColor='rgba(0,0,0,.75)';ctx.shadowBlur=big?5:2;
    ctx.fillStyle=col;ctx.fillText(txt,X(x),Y(z));
    ctx.shadowBlur=0;
  };
  const icon=(letter,x,z,col)=>{
    const r=size*(big?.016:.03);
    ctx.fillStyle=col;
    ctx.beginPath();ctx.arc(X(x),Y(z),r,0,7);ctx.fill();
    ctx.fillStyle='#fff';ctx.font=`900 ${r*1.25}px Arial`;ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(letter,X(x),Y(z)+1);
  };
  if(big){
    label('NIEUWE  MAAS',-250,231,'#bdf3ff',size*.03);
    label('Laurenskerk',-40,-40);
    label('Schouwburgplein',40,-62);
    label('Stadhuis',-40,40);
    label('Parkhaven',-155,150,'#bdf3ff');
    label('Euromast',-280,104);
    label('Delfshaven',-280,58);
    label('Markthal',120,104);
    label('Kubuswoningen',200,96);
    label('Witte Huis',280,104);
    label('Boompjes',60,178);
    label('Erasmusbrug',-42,232,'#ffffff');
    label('Willemsbrug',200,232,'#ff9a9a');
    label('Rotterdam Centraal',0,-300);
    label('Coolsingel',-80,-120);
    label('Ziekenhuis',120,-40);
    label('Politie',-120,40);
    label('Kop van Zuid',-80,345,'#ffffff',size*.026);
    label('Hotel New York',-200,286);
    label('De Rotterdam',-40,286);
    label('Feijenoord',100,440);
    label('De Kuip',280,440,'#ffffff');
    label('Afrikaanderwijk',-160,515);
  }else{
    icon('H',120,-40,'#45c8aa');
    icon('P',-120,40,'#2266dd');
    icon('CS',0,-278,'#e8a91c');
    icon('✚',-40,-40,'#c9a44a');
    icon('E',-280,120,'#d23b3b');
    icon('M',120,120,'#f39c12');
    icon('⚽',280,440,'#c8102e');
  }
  if(big){
    // verkeer
    ctx.fillStyle='rgba(255,255,255,.75)';
    for(const v of vehicles){
      if(v.isPolice&&v.driver==='police')continue;
      if(v===player.vehicle)continue;
      ctx.beginPath();ctx.arc(X(v.group.position.x),Y(v.group.position.z),size*.006,0,7);ctx.fill();
    }
  }
  // missiedoel
  const mt=missionTargetPos();
  if(mission.active&&mt){
    const pulse=1+Math.sin(t*6)*.25;
    ctx.fillStyle='#cb721d';
    ctx.beginPath();ctx.arc(X(mt.x),Y(mt.z),size*(big?.02:.011)*pulse,0,7);ctx.fill();
    ctx.strokeStyle='#fff';ctx.lineWidth=2.5;
    ctx.beginPath();ctx.arc(X(mt.x),Y(mt.z),size*(big?.02:.011)*pulse,0,7);ctx.stroke();
    ctx.fillStyle='#fff';ctx.font=`900 ${size*(big?.026:.014)}px Arial`;ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(mission.type==='race'?'⚑':mission.type==='steal'?'➤':'!',X(mt.x),Y(mt.z)+1);
  }
  // politie
  const flash=Math.floor(t*5)%2===0;
  for(const v of vehicles){
    if(!(v.isPolice&&v.driver==='police'))continue;
    ctx.fillStyle=flash?'#ff3344':'#3388ff';
    ctx.beginPath();ctx.arc(X(v.group.position.x),Y(v.group.position.z),size*(big?.011:.013),0,7);ctx.fill();
    ctx.strokeStyle='#fff';ctx.lineWidth=1.5;ctx.stroke();
  }
  // speler
  const pp=player.group.position;
  const heading=player.mode==='car'&&player.vehicle?player.vehicle.yaw:player.yaw;
  ctx.save();
  ctx.translate(X(pp.x),Y(pp.z));
  ctx.rotate(-heading);
  ctx.fillStyle=player.mode==='car'?'#ff71ce':'#ffffff';
  ctx.strokeStyle='#1b1026';ctx.lineWidth=2;
  const s=size*(big?.02:.016);
  ctx.beginPath();
  ctx.moveTo(0,s);ctx.lineTo(-s*.62,-s*.72);ctx.lineTo(s*.62,-s*.72);ctx.closePath();
  ctx.fill();ctx.stroke();
  ctx.restore();
  if(!big)return;
  // noord
  ctx.fillStyle='rgba(255,255,255,.9)';
  ctx.font=`900 ${size*.04}px Arial`;ctx.textAlign='center';
  ctx.fillText('N ↑',size*.88,size*.07);
}
function drawMinimap(){
  const c=$('minimap');if(!c)return;
  const ctx=c.getContext('2d'),p=player.group.position;
  const zoom=3.6*MAPV.span/680,k=392*zoom/MAPV.span;
  // GTA-stijl: de radar draait mee met de kijkrichting van de camera (kijkrichting = boven)
  const rot=-Math.PI/2-Math.atan2(-Math.cos(CAM.yaw),-Math.sin(CAM.yaw));
  ctx.fillStyle='#5f7478';ctx.fillRect(0,0,392,392);
  ctx.save();ctx.translate(196,196);ctx.rotate(rot);ctx.translate(-(p.x-MAPV.x0)*k,-(p.z-MAPV.z0)*k);
  drawMap(ctx,392*zoom,false,performance.now()/1000);
  ctx.restore();
  // zachte binnenrand + noordmarkering op de rand
  const vg=ctx.createRadialGradient(196,196,150,196,196,198);vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.38)');
  ctx.fillStyle=vg;ctx.fillRect(0,0,392,392);
  const na=rot-Math.PI/2;
  const npx=196+Math.cos(na)*170,npy=196+Math.sin(na)*170;
  ctx.fillStyle='#16191b';ctx.beginPath();ctx.arc(npx,npy,17,0,7);ctx.fill();
  ctx.fillStyle='#f3efe3';ctx.font='bold 20px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('N',npx,npy+1);
  const target=mission.active&&missionTargetPos();
  if(target){
    const dx0=target.x-p.x,dz0=target.z-p.z,cr=Math.cos(rot),sr=Math.sin(rot);
    const dx=dx0*cr-dz0*sr,dz=dx0*sr+dz0*cr,r=Math.hypot(dx,dz);
    if(r*k>170){
      ctx.fillStyle='#ffbc4c';ctx.strokeStyle='#201c16';ctx.lineWidth=4;
      ctx.beginPath();ctx.arc(196+dx/r*170,196+dz/r*170,13,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
  }
}
function drawBigMap(){
  const c=$('bigMapCanvas');if(!c)return;
  drawMap(c.getContext('2d'),860,true,performance.now()/1000);
}
/* ================= OPSLAAN / LADEN / START ================= */
const SAVE_KEY='maassluisViceSaveV1';
let loadedSave=null;
function loadSaveData(){
  try{loadedSave=JSON.parse(localStorage.getItem(SAVE_KEY)||'null');}catch(e){loadedSave=null;}
  if(loadedSave&&loadedSave.money!==undefined){
    const b=$('continueBtn');if(b)b.style.display='';
  }
}
function saveGame(manual=false){
  if(!player.group)return;
  try{
    localStorage.setItem(SAVE_KEY,JSON.stringify({
      inventory:inventory.snapshot(),money:player.money,missionIdx:mission.idx,health:Math.round(player.health),armor:Math.round(player.armor)
    }));
  }catch(e){}
  G.saveDirty=false;
  if(manual)showToast('SPEL BEWAARD',manual?'Tot snel in Rotterdam.':'',1300);
}
function applyLoadedSave(){
  if(!loadedSave)return;
  inventory.restore(loadedSave.inventory);
  player.money=clamp(loadedSave.money||250,0,99999999);
  if(player.money<250&&loadedSave.money===undefined)player.money=250;
  mission.idx=clamp(parseInt(loadedSave.missionIdx||0),0,999);
  player.health=clamp(loadedSave.health||100,20,100);
  player.armor=clamp(loadedSave.armor||0,0,100);
}
function resetGame(){
  wheel.cancel();
  inventory.restore();
  pendingEffects.length=0;
  try{localStorage.removeItem(SAVE_KEY);}catch(e){}
  loadedSave=null;
  const cb=$('continueBtn');if(cb)cb.style.display='none';
  for(let i=vehicles.length-1;i>=0;i--)if(vehicles[i].marked&&vehicles[i]!==player.vehicle)removeVehicle(vehicles[i]);
  mission.vehicle=null;mission.active=false;mission.def=null;mission.delayT=0;
  player.money=250;player.health=100;player.armor=0;
  G.wantedPoints=0;G.busted=0;G.hiddenT=0;
  clearPoliceCars();
  G.dead=false;
  $('wastedText').classList.remove('show');
  $('fade').classList.remove('on');
  G.timeMinutes=14*60+12;
  teleportPlayer(start.x,start.z,Math.PI);
  resetFollow(CAM,player.yaw);
  startMission(0);
  saveGame();
}
function startGame(withSave){
  AudioSys.init();AudioSys.resume();
  if(withSave&&loadedSave)applyLoadedSave();
  else{
    try{localStorage.removeItem(SAVE_KEY);}catch(e){}
    loadedSave=null;
    player.money=250;mission.idx=0;
  }
  $('titleScreen').classList.add('hidden');
  $('hud').classList.add('on');
  G.started=true;
  resetFollow(CAM,player.yaw);
  $('radioHud').textContent=AudioSys.stations[AudioSys.radio].name;
  startMission(mission.idx||0);
  saveGame();
}
$('startBtn').addEventListener('click',()=>startGame(false));
$('continueBtn').addEventListener('click',()=>startGame(true));
$('howBtn').addEventListener('click',()=>$('howModal').classList.add('on'));
$('howClose').addEventListener('click',()=>$('howModal').classList.remove('on'));
$('resumeBtn').addEventListener('click',()=>setPaused(false));
$('saveBtn').addEventListener('click',()=>saveGame(true));
$('newGameBtn').addEventListener('click',()=>{
  $('pauseModal').classList.remove('on');G.paused=false;
  AudioSys.resume();
  resetGame();
});
$('bigMapModal').addEventListener('click',e=>{if(e.target.id==='bigMapModal')toggleBigMap(false);});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&G.started&&!G.dead)setPaused(true);});

/* ================= WERELD OPBOUWEN ================= */
const scenery=[];
function initWorld(){
  initRotterdam(rdCtx());
  initDetails({scene,lampHeadMat});
  setupAO();
  buildGraph();
  buildTerrain();
  buildRoads();
  buildBridges();
  buildCityBlocks();finishTrim();
  buildChurch();
  buildSchouwburgplein();
  buildStadhuis();
  buildPoliceStation();
  buildHospital();
  buildStation();
  buildHarbor();
  buildShips();
  buildSkyline();
  buildGarageAndShops();
  buildRotterdam(rdCtx());
  for(let x=-144;x<145;x+=18)if(Math.abs(x%80)>12)plantTree(x,170,1.24);
  plantStreetlights();
  placeStreetSigns();
  placeTrafficSigns();
  placeTrafficLights();
  scatterProps();
  buildClouds();
  finishDetails();
  // Only cull fixed scenery. Moving vehicles, people and collectibles manage their own visibility.
  for(const obj of scene.children){
    if(!obj.isMesh||obj.isInstancedMesh||!obj.visible||obj===skyDome||obj.material?.transparent)continue;
    obj.geometry.computeBoundingSphere();
    const radius=obj.geometry.boundingSphere.radius;
    if(radius<60)scenery.push({obj,radius});
  }
  createPlayer();
  createMissionMarker();
  scatterPickups();
  initialPeds(36);
  addShoppers(spawnPed);
  for(const [x,z,dir] of [[10.4,39,-1],[12.6,22,1],[9.9,17,1],[-9.6,48,-1]]){
    const p=spawnPed(x,z);
    p.nodeKey=nodeKey(0,dir<0?80:0);p.targetKey=nodeKey(0,dir<0?0:80);
    p.side=Math.sign(x)*dir;
  }
  spawnParkedCars();
  for(let i=0;i<trafficTarget;i++)spawnTrafficCar(true);
  // Diffuse materialen krijgen max. een tikje IBL; metalen/glas houden hun reflectie.
  scene.traverse(o=>{
    const m=o.material;
    if(o.isMesh&&m&&'envMapIntensity' in m&&!(m.metalness>.4))m.envMapIntensity=Math.min(m.envMapIntensity,.38);
  });
  updateDayCycle(0);
}

function rdCtx(){
  return {scene,addCollider,canvasTex,textPlane,plantTree,groundHeight,windowMats,facadeMats,
    grassMat,pavementMat,asphaltMat,
    playerPos:()=>player.mode==='foot'&&player.group?player.group.position:null,
    onHit:sp=>{if(G.started&&G.elapsed-player.lastHurt>1){damagePlayer(Math.min(40,sp*3));showSubtitle('Ding ding! Kijk uit voor de tram!',1600,'TRAMBESTUURDER');}}};
}
let _rdCtx=null;
/* ================= HOOFDLOOP ================= */
let worldTime=0;
const pendingEffects=[];
let lastNow=performance.now();
let mapDrawT=0; // kaart op ~8 fps tekenen i.p.v. elke frame (canvas2d + shadowBlur is traag)
function animate(nowMs){
  requestAnimationFrame(animate);
  simulate(nowMs);
}
function simulate(nowMs,step,render=true){

  const dtRaw=step??(nowMs-lastNow)/1000;
  lastNow=nowMs;
  const dt=wheel.state.step(clamp(dtRaw,0,.05));
  if(!G.paused&&!G.mapOpen)worldTime+=dt;
  const t=worldTime;
  dtSafe=dt;
  if(!player.group){renderer.render(scene,camera);return;}
  if(!G.paused&&!G.mapOpen){
    if(G.started&&!G.dead){
      G.elapsed+=dt;
      player.enterCandidate=player.mode==='foot'?findEnterCandidate():null;
      updateVehicles(dt);
      if(player.mode==='foot'&&!G.dead)updatePlayerFoot(dt);
      maintainTraffic(dt);
      maintainPolice(dt);
      updateMission(dt);
      updateMarkerVisual(t);
      if(G.saveDirty){G.saveT+=dt;if(G.saveT>2){G.saveT=0;saveGame();}}
    }else if(G.started&&G.dead){
      for(const k in keys)keys[k]=false;
      updateVehicles(dt);
      maintainTraffic(dt);
      AudioSys.setEngine(0,1,false);
    }else{
      // titelmenu: de stad leeft op de achtergrond
      updateVehicles(dt);
      maintainTraffic(dt);
    }
    updatePeds(dt);
    updateRotterdam(dt,_rdCtx||(_rdCtx=rdCtx()));
    if(player.ch)updatePerson(player.ch,dt,camera.position);
    for(const ped of peds)if(ped.group.visible)updatePerson(ped.ch,dt,camera.position);
    for(let i=pendingEffects.length-1;i>=0;i--){
      if(pendingEffects[i].at>t)continue;
      const [effect]=pendingEffects.splice(i,1);
      explodeAt(effect.position,effect.radius);
    }
    updateProps(dt);
    updatePickups(dt,t);
    updateEffects(dt);
    updateDayCycle(dt);
    updateAmbient(dt,t);
    if(!G.started)updateMarkerVisual(t);
  }
  updateCamera(dt,t);
  if(G.started){
    updateHUD();
    mapDrawT-=dtRaw;
    if(mapDrawT<=0){mapDrawT=G.mapOpen?.15:.12;if(G.mapOpen)drawBigMap();else drawMinimap();}
  }
  if(render){
    for(const {obj,radius} of scenery)obj.visible=obj.position.distanceToSquared(camera.position)<(scene.fog.far+radius)**2;
    for(const v of vehicles)v.group.visible=v.group.position.distanceToSquared(camera.position)<(scene.fog.far+10)**2;
    for(const ped of peds)ped.group.visible=ped.group.position.distanceToSquared(camera.position)<(scene.fog.far+3)**2;
    updateDetails(camera.position,scene.fog.far);
    updateTrafficLights(camera.position,nightFactor,scene.fog.far);
    showAwnings(camera.position,player.group.position);
    renderFrame(dtRaw);
  }
}

window.advanceTime=ms=>{
  const n=Math.max(1,Math.ceil(ms/50));
  for(let i=0;i<n;i++)simulate(performance.now(),ms/n/1000,i===n-1);
};
window.render_game_to_text=()=>JSON.stringify({
  mode:!player.group?'loading':!G.started?'title':G.paused?'paused':G.mapOpen?'map':player.mode,
  inventory:{active:wheel.state.active,slot:wheel.state.slot,scale:wheel.state.scale,stock:inventory.snapshot()},worldTime,
  coordinates:'metres, +x east, +z south',position:player.group?player.group.position:null,
  health:player.health,money:player.money,wanted:wantedStars(),mission:mission.stage,
  target:G.started?missionTargetPos():null,enter:!!player.enterCandidate
});
/* ================= BOOT ================= */
async function boot(){
  const btns=['startBtn','continueBtn','howBtn'].map($).filter(Boolean);
  const sub=document.querySelector('.t-sub');
  for(const b of btns)b.disabled=true;
  if(sub){sub.style.display='block';sub.textContent='Mensen laden… 0%';}
  try{
    await loadPeople(f=>{if(sub)sub.textContent=`Mensen laden… ${Math.round(f*100)}%`;});
  }catch(err){
    console.warn('Realistische personages niet geladen, procedurele figuren worden gebruikt.',err);
  }
  if(sub){sub.style.display='';sub.textContent='';}
  for(const b of btns)b.disabled=false;
  loadSaveData();
  try{
    initWorld();
  }catch(err){
    console.error('Fout bij opbouwen van Rotterdam:',err);
    const sub=document.querySelector('.t-sub');
    if(sub)sub.style.display="block";
    if(sub)sub.textContent='⚠ Er ging iets mis bij het laden — zie console (F12)';
  }
  $('radioHud').textContent=AudioSys.stations[AudioSys.radio].name;
  if(new URLSearchParams(location.search).has('autostart'))setTimeout(()=>{if(!G.started)startGame(!!loadedSave);},300);
}
boot();
requestAnimationFrame(animate);

