// Gevels voor de hele stad: 3D BAG LoD 2.2-panden (CC BY 4.0, 3DGI et al.) met een procedurele gevelshader.
// Gebouwd door tools/worldgen/facade-build.mjs → public/world/facades/<chunk>.glb + index.json + mask.png.
// Per muur levert de pijplijn u/v in meters en gevelattributen (_fa/_fb/_fc/_fd, zie facade-build.mjs); deze shader tekent
// daarmee baksteen/beton/stuc/vliesgevel, ramen met kozijn en dorpel, kamers achter het glas (interior mapping),
// winkelpuien met lichtreclame, vuil en regenstrepen, en verlichte ramen 's nachts. Op afstand vervaagt het detail
// naar een gemiddelde kleur (geen moiré). Kleur per pand komt uit het 3D Rotterdam-fotomodel.
import * as THREE from 'three';

export const FACADE_STYLES = ['historisch', 'wederopbouw', 'naoorlogs', 'modern', 'vliesgevel', 'laagbouw'];

export const facadeUniforms = {
  uNight: {value: 0},        // 0 dag … 1 nacht: verlichte ramen
  uInterior: {value: .5},    // daglicht in de kamers (volgt de zon)
  uWet: {value: 0},          // regen: donkerder, glanzender
  uTime: {value: 0},
  // begaanbare winkels: tot 8 uitsnedes (georiënteerde dozen) waar de gevel wegvalt, zie shops.js
  uCutA: {value: Array.from({length: 8}, () => new THREE.Vector4())},   // cx, cz, cos(yaw), sin(yaw)
  uCutB: {value: Array.from({length: 8}, () => new THREE.Vector4())},   // hw, hd, vloer, plafond
  uCutN: {value: 0},
};
export const MAX_FACADE_CUTS = 8;

const VERT_PARS = /* glsl */`
attribute vec4 _fa;attribute vec4 _fb;attribute vec3 _fc;attribute vec4 _fd;
varying vec2 vFU;varying vec4 vFA;varying vec4 vFB;varying vec3 vFC;varying vec4 vFD;varying vec3 vFW;varying vec3 vFN;
`;
const VERT_MAIN = /* glsl */`
vFU=uv;vFA=_fa;vFB=_fb;vFC=_fc;vFD=_fd;vFN=normalize(normal);
vFW=(modelMatrix*vec4(transformed,1.)).xyz;
`;

const FRAG_PARS = /* glsl */`
uniform vec4 uCutA[8];uniform vec4 uCutB[8];uniform int uCutN;
uniform float uNight;uniform float uInterior;uniform float uWet;uniform float uTime;
varying vec2 vFU;varying vec4 vFA;varying vec4 vFB;varying vec3 vFC;varying vec4 vFD;varying vec3 vFW;varying vec3 vFN;
float fH1(float n){return fract(sin(n*127.1)*43758.5453);}
float fH2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float fN2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(fH2(i),fH2(i+vec2(1,0)),f.x),mix(fH2(i+vec2(0,1)),fH2(i+vec2(1,1)),f.x),f.y);}
float fFbm(vec2 p){return fN2(p)*.55+fN2(p*2.13)*.28+fN2(p*4.7)*.17;}
float fBit(float flags,float b){return mod(floor(flags/b),2.);}
// rechthoekmasker met anti-aliasing (w = filterbreedte)
float fBox(vec2 p,vec2 lo,vec2 hi,vec2 w){vec2 a=smoothstep(lo-w,lo+w,p)*(1.-smoothstep(hi-w,hi+w,p));return a.x*a.y;}
// kamer achter het raam (interior mapping): p in [-1,1]^2 op het glas, d = kijkrichting (lokaal: x langs gevel, y omhoog, z het pand in)
vec3 fRoom(vec2 p,vec3 d,float id,float lit,out float depthLight){
  vec3 o=vec3(p,-1.);d.z=max(d.z,.05);
  vec3 tA=(sign(d)-o)/d; float t=min(min(tA.x,tA.y),tA.z); vec3 h=o+d*t;
  float rs=fH1(id*3.7);
  vec3 paint=mix(vec3(.62,.6,.56),mix(vec3(.55,.5,.42),vec3(.42,.47,.5),rs),fH1(id*1.3));
  vec3 c;
  if(t==tA.z){ // achterwand + meubels/kast als silhouet
    c=paint;float fb=step(h.y,-.35+fH1(id*5.1)*.5)*step(abs(h.x-fH1(id*9.)*1.2+.6),.45);
    c=mix(c,vec3(.18,.15,.13)+fH1(id*2.)*.1,fb);
    float art=fBox(h.xy,vec2(-.3+rs*.3,.1),vec2(.1+rs*.3,.55),vec2(.01));c=mix(c,vec3(.3,.25,.2)+vec3(rs*.3,.1,.2-rs*.1),art*step(.5,fH1(id*7.)));
  }else if(t==tA.y){c=h.y<0.?vec3(.32,.24,.17)*(.7+.6*fH1(id*4.)):vec3(.86,.85,.82);}
  else c=paint*.82;
  // diepte: achterin donkerder, plafondlamp bij licht
  depthLight=mix(1.,.55,clamp((h.z+1.)*.5,0.,1.));
  vec3 lamp=vec3(1.,.82,.58)*smoothstep(1.3,0.,length(h.xz-vec2(0.,.2)))*lit;
  return c*depthLight+lamp*.6*c;
}
`;

const FRAG_MAIN = /* glsl */`
float fGlass=0.,fRough=.9,fMetal=0.;vec3 fEmit=vec3(0.);
{
  // gehele waarden afronden: geïnterpoleerde varyings zijn niet exact (29 → 28,9999 gaf per pixel andere bits = korrelruis)
  float L=vFA.x,style=floor(vFA.y+.5),seed=floor(vFA.z+.5),flags=floor(vFA.w+.5);
  float street=fBit(flags,1.),party=fBit(flags,2.),shop=fBit(flags,4.),ribbon=fBit(flags,8.);
  float bayW=vFB.x,floorH=vFB.y,plinthH=vFB.z,topH=vFB.w,winW=vFD.x,winH=vFD.y,mat=floor(vFD.z+.5);
  float u=vFU.x,v=vFU.y;
  vec3 base=vFC;
  vec2 fw=max(fwidth(vFU),vec2(1e-4));
  float dist=length(vFW-cameraPosition);
  // detail vervaagt bij kleine schermgrootte van een travee (geen moiré)
  float detail=1.-smoothstep(.12,.45,max(fw.x/bayW,fw.y/floorH)*3.);
  // fijn detail (stenen, kozijnlatten, lamellen, letters) vervaagt zodra een pixel > ±2 cm gevel beslaat
  float fine=1.-smoothstep(.012,.04,max(fw.x,fw.y));
  float nb=max(1.,floor(L/bayW+.5)),bw=L/nb;
  float bi=floor(u/bw),bu=fract(u/bw);
  float isLow=step(4.5,style);
  float pl=street*plinthH*(1.-isLow)+isLow*topH;
  float fv=(v-pl)/floorH,fi=floor(fv),ff=fract(fv);
  float above=step(pl,v);
  // ---- muurmateriaal ----
  vec3 wall=base;float wr=.88;
  float grime=fFbm(vec2(u*.35,v*.08)+seed);
  if(mat<.5){ // baksteen, halfsteens verband (21 x 6,5 cm)
    vec2 bp=vec2(u/.22,v/.0625);float row=floor(bp.y);bp.x+=mod(row,2.)*.5;
    vec2 bf=fract(bp);float bid=fH2(floor(bp)+seed);
    float mortar=1.-fBox(bf,vec2(.045,.08),vec2(.955,.92),fw*vec2(1./.22,1./.0625)*1.5);
    wall=base*(.82+.32*mix(.5,bid,fine))*(.9+.2*mix(.5,fN2(floor(bp)*.31),fine));
    wall=mix(wall,vec3(.56,.54,.5)*(.8+.2*base.g/.5),mix(.14,mortar*.85,fine));
    wr=.92;
  }else if(mat<1.5){ // beton/natuursteen: panelen op verdiepingslijnen
    float jv=1.-smoothstep(0.,fw.y*1.5+.01,abs(fract((v-pl)/floorH+.02)-.02)*floorH);
    float jh=1.-smoothstep(0.,fw.x*1.5+.01,abs(fract(u/(bw*2.)+.01)-.01)*bw*2.);
    wall=base*(.9+.18*fFbm(vec2(u,v)*1.7+seed));wall*=1.-.35*max(jv,jh)*detail*above;wr=.86;
  }else if(mat<2.5){ // vliesgevel: metaal
    wall=base*.55+vec3(.04,.045,.05);wr=.35;fMetal=.6;
  }else{ // stucwerk
    wall=base*(.94+.1*fFbm(vec2(u,v)*.9+seed));wr=.9;
  }
  // vuil: onderaan, regenstrepen, algemene verwering
  float streak=fN2(vec2(u*2.3,v*.12+seed))*smoothstep(.3,1.,fN2(vec2(u*.6,seed)));
  wall*=1.-.12*grime-.14*streak*detail-.22*(1.-smoothstep(0.,1.4,v));
  if(party>.5){ // blinde scheidingsmuur
    wall*=.86;fRough=wr;diffuseColor.rgb=wall;
  }else{
    // ---- ramen in de bovenbouw ----
    float sill=(1.-winH)*.42;
    float inWinV=fBox(vec2(ff,0.),vec2(sill,-1.),vec2(sill+winH,1.),vec2(fw.y/floorH,1.));
    float hw=winW*.5;
    float inWinH=ribbon>.5?1.:fBox(vec2(bu,0.),vec2(.5-hw,-1.),vec2(.5+hw,1.),vec2(fw.x/bw,1.));
    // geen ramen in de dakrand, te smalle muren of de uiterste hoeken
    float edge=step(.45,u)*step(u,L-.45)*step(1.2,L);
    float topOk=1.-step(topH-.55,(fi+sill+winH)*floorH+pl);
    float win=inWinV*inWinH*edge*topOk*above*(1.-isLow);
    // kozijn
    float fwid=style<.5?.09:style<3.5?.06:.05;
    vec2 wl=vec2((bu-(.5-hw))*bw,(ff-sill)*floorH),ws=vec2(winW*bw,winH*floorH);
    if(ribbon>.5){wl.x=mod(u,bw*.5);ws.x=bw*.5;}
    float fr=1.-fBox(wl,vec2(fwid),ws-fwid,fw*1.2);
    float frAvg=clamp(2.*fwid*(1./ws.x+1./ws.y),0.,1.);
    // roeden: historisch 2x2 vlakken, wederopbouw kalf, modern niets
    if(style<.5)fr=max(fr,1.-smoothstep(0.,fw.x*1.5+.012,abs(wl.x-ws.x*.5)))*1.;
    if(style<.5||style>.5&&style<1.5)fr=max(fr,1.-smoothstep(0.,fw.y*1.5+.012,abs(wl.y-ws.y*.68)));
    fr=mix(frAvg+(style<1.5?.08:0.),fr,fine);
    vec3 frameCol=style<.5?vec3(.86,.85,.8):style<1.5?vec3(.16,.17,.18):style<2.5?vec3(.6,.6,.58):style<3.5?vec3(.13,.14,.15):vec3(.5,.52,.54);
    // dorpel en latei (historisch/wederopbouw)
    float sillB=(1.-step(.5,abs(bu-.5)/(hw+.04)))*fBox(vec2(0.,ff),vec2(-1.,sill-.025),vec2(1.,sill),vec2(1.,fw.y/floorH))*edge*above*topOk*(1.-isLow)*step(style,2.5)*(1.-ribbon);
    float lint=style<.5?(1.-step(.5,abs(bu-.5)/(hw+.02)))*fBox(vec2(0.,ff),vec2(-1.,sill+winH),vec2(1.,sill+winH+.05),vec2(1.,fw.y/floorH))*edge*above*topOk:0.;
    // dakrand / kroonlijst
    float cor=smoothstep(topH-.55-fw.y,topH-.5,v)*step(style,1.5);
    vec3 c=wall;
    c=mix(c,vec3(.78,.76,.71)*(.9+.1*grime),max(sillB,lint)*detail);
    c=mix(c,c*.8+vec3(.08),cor*detail);
    // ---- glas + kamer ----
    float id=seed*131.+bi*17.+fi*7.;
    float litP=style>3.5?.3:.42;float lit=step(fH1(id+floor(uTime/600.)*.0),litP);
    vec3 T=normalize(vec3(vFN.z,0.,-vFN.x)),V=vFW-cameraPosition;
    vec3 ld=vec3(dot(V,T)/(ws.x*.5),dot(V,vec3(0,1,0))/(ws.y*.5),-dot(V,vFN)/2.6);
    vec2 gp=clamp((wl/ws)*2.-1.,-1.,1.);
    float dl;vec3 room=fRoom(gp,normalize(ld),id,lit,dl);
    float blind=step(fH1(id*2.3),.3);float bl=step(1.-((gp.y+1.)*.5),fH1(id*4.1)*.9)*blind;
    room=mix(room,vec3(.82,.8,.74),bl*(.6+.4*mix(.5,step(.5,fract(gp.y*9.)),fine)));
    float glass=win*(1.-fr);
    vec3 glassCol=vec3(.02,.025,.03);
    c=mix(c,frameCol,win*fr*detail);
    // op afstand: gemiddelde van muur en (donker) glas
    float wa=(1.-isLow)*winW*winH*.85*step(.5,1.-party);
    vec3 farC=mix(wall,vec3(.05,.06,.07)+room*.12,wa);
    c=mix(farC,c,detail);
    glass*=detail;
    fGlass=glass;
    // ---- plint: winkelpui of voordeuren ----
    if(street>.5&&v<pl&&isLow<.5||isLow>.5&&v<topH){
      float pv=v,ph=max(2.6,pl);
      if(shop>.5||isLow>.5&&shop>.5){
        float mod7=mod(u,7.2),pid=floor(u/7.2)+seed;
        float fascia=step(ph-.75,pv);
        float g=fBox(vec2(mod7,pv),vec2(.25,.35),vec2(6.95,ph-.85),fw*1.2)*edge;
        float door=fBox(vec2(mod7,pv),vec2(2.95,.02),vec2(4.25,2.35),fw);
        vec3 signC=vec3(fH1(pid*3.),fH1(pid*5.),fH1(pid*7.));signC=mix(vec3(dot(signC,vec3(.333))),signC,.55);signC=mix(vec3(.08),signC,.7);
        c=mix(vec3(.12,.12,.13)*(.8+.4*grime),signC*.7,fascia);
        float letters=step(.55,fN2(vec2(mod7*6.,pv*8.)))*fBox(vec2(mod7,pv),vec2(1.,ph-.62),vec2(6.2,ph-.18),fw)*step(.5,fH1(pid));
        c=mix(c,vec3(.95,.93,.88),letters*.9*fine);
        float d2;vec3 shopRoom=fRoom(vec2(mod7/7.2*2.-1.,pv/(ph-.85)*2.-1.),normalize(vec3(dot(V,T)/3.6,dot(V,vec3(0,1,0))/1.6,-dot(V,vFN)/4.)),pid,1.,d2);
        room=mix(room,shopRoom*1.15+vec3(.04,.035,.02),g);
        fGlass=max(fGlass*(1.-g),g*(1.-door*.15));
        c=mix(c,vec3(.15,.16,.17),door*(1.-g));
        fEmit+=(signC*1.4+.3)*letters*uNight*1.6+signC*fascia*uNight*.25;
        lit=.55; // winkelpui: gedempter dan de volle kamerverlichting (anders overstraalt de bloom)
      }else{
        // woon/kantoorentree: plintband, voordeur per twee traveeën, kleine ramen
        float band=1.-step(.55,pv);
        c=mix(c,vec3(.24,.23,.22)*(.85+.3*grime),band);
        float dp=mod(bi,2.),door=(1.-dp)*fBox(vec2(bu,pv),vec2(.3,.0),vec2(.7,2.3),vec2(fw.x/bw,fw.y))*edge;
        c=mix(c,vec3(.13,.1,.08)+vec3(.15,.08,.03)*fH1(bi+seed),door);
        float pw=dp*fBox(vec2(bu,pv),vec2(.22,.9),vec2(.78,min(ph-.4,2.6)),vec2(fw.x/bw,fw.y))*edge;
        fGlass=max(fGlass,pw);
        c=mix(c,frameCol,pw*.0);
      }
    }
    diffuseColor.rgb=mix(c,glassCol,fGlass);
    fRough=mix(wr,.04,fGlass);
    // kamerlicht: overdag gedempt daglicht, 's nachts lampen
    float nightOn=lit*uNight;
    fEmit+=room*fGlass*(uInterior*.32+nightOn*1.35)*(1.-.4*uWet);
  }
  // regen: donkerder en glanzender
  diffuseColor.rgb*=1.-.28*uWet*(1.-fGlass);
  fRough=mix(fRough,fRough*.45,uWet);
}
`;

// gevel wegsnijden voor begaanbare winkels (de winkel heeft een eigen pui met deur)
const FRAG_CUT = /* glsl */`
for(int i=0;i<8;i++){if(i>=uCutN)break;vec4 a=uCutA[i],b=uCutB[i];vec2 d=vFW.xz-a.xy;
 float u=d.x*a.z-d.y*a.w,v=d.x*a.w+d.y*a.z;
 if(abs(u)<b.x&&v>-b.y-1.2&&v<-b.y+.9&&vFW.y>b.z-1.8&&vFW.y<b.w)discard;}
`;
export function setFacadeCuts(list) {
  const n = Math.min(list.length, MAX_FACADE_CUTS);
  for (let i = 0; i < n; i++) {
    const I = list[i];
    facadeUniforms.uCutA.value[i].set(I.cx, I.cz, Math.cos(I.yaw), Math.sin(I.yaw));
    facadeUniforms.uCutB.value[i].set(I.hw, I.hd, I.floor, I.ceil);
  }
  facadeUniforms.uCutN.value = n;
}
let material = null, roofMaterial = null;
export function facadeMaterial() {
  if (material) return material;
  const m = new THREE.MeshStandardMaterial({color: 0xffffff, roughness: .9, metalness: 0, envMapIntensity: .8});
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, facadeUniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_MAIN);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + FRAG_CUT)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + FRAG_MAIN)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=fRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=fMetal*(1.-fGlass);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=fEmit;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular*=1.+fGlass*1.4;\nreflectedLight.directDiffuse*=1.-fGlass*.9;');
  };
  m.customProgramCacheKey = () => 'rc-facade-v4';
  m.extensions = {derivatives: true};
  material = m;
  return m;
}

export function facadeRoofMaterial() {
  if (roofMaterial) return roofMaterial;
  const m = new THREE.MeshStandardMaterial({color: 0xffffff, vertexColors: true, roughness: .92, metalness: 0, envMapIntensity: .5});
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, facadeUniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvRW=(modelMatrix*vec4(transformed,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRW;uniform float uWet;\n' +
      'float rH(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float rN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(rH(i),rH(i+vec2(1,0)),f.x),mix(rH(i+vec2(0,1)),rH(i+vec2(1,1)),f.x),f.y);}')
      .replace('#include <color_fragment>', '#include <color_fragment>\n{float n=rN(vRW.xz*.35)*.6+rN(vRW.xz*2.1)*.4;diffuseColor.rgb*=.82+.3*n;diffuseColor.rgb*=1.-.25*uWet;}')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.35,uWet);');
  };
  m.customProgramCacheKey = () => 'rc-facade-roof-v1';
  roofMaterial = m;
  return m;
}

/** Fotomodel-masker (1 m-raster): 1 waar een pand door een nieuwe gevel vervangen is. */
export function makeMask(img, x0, z0) {
  const {w, h, data} = img;
  const bits = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) bits[i] = data[i * 4] > 127 ? 1 : 0;
  return (x, z) => { const i = Math.floor(x - x0), j = Math.floor(z - z0); return i >= 0 && j >= 0 && i < w && j < h && bits[j * w + i] === 1; };
}

export function setFacadeLight({night = 0, interior = .5, wet = 0, time = 0} = {}) {
  facadeUniforms.uNight.value = night; facadeUniforms.uInterior.value = interior;
  facadeUniforms.uWet.value = wet; facadeUniforms.uTime.value = time;
}
