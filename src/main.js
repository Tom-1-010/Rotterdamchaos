import * as THREE from 'three';
import {angleDiff,angleLerp,choice,clamp,dist2d,lerp,rand,randInt,smoothstep} from './engine/math.js';
import {$,pad} from './engine/dom.js';
import {AudioSys} from './systems/audio.js';
import {amb,camera,container,glowSprite,headSpot,hemi,moonSprite,renderer,scene,skyDome,skyMat,sunLight,sunSprite} from './engine/stage.js';
import {canvasTex,speckle,darkMat,signTexture,textPlane} from './assets/textures.js';
import {addCollider,removeCollider,collideAABBs,colliders,rectsOverlap} from './engine/collision.js';
import {createWorld} from './world/loader.js';
import {WorldRuntime} from './world/runtime.js';
import {registerEmc,updateEmc,setEmcNight} from './world/emc.js';
import {MaterialLibrary} from './assets/materials.js';
import {PerformanceController,detectProfile,PROFILES} from './engine/performance.js';
import {cranes,dynamicProps,flags,lampPools,peds,pickups,ships,vehicles} from './entities/registry.js';
import {resetFollow,followDistance} from './engine/follow-camera.js';
import {createLife,advance,impact,witness,vehicleContact} from './game/life.js';
import {destination} from './game/errands.js';
import {clearPose,express,editor} from './game/life-view.js';
import {createInventory} from './game/inventory.js';
import {mountWheel} from './game/wheel.js';
import {RW,loadRealWorld,updateRealWorld,preloadAround} from './world/realworld.js';
import {signalJunctions,signalState} from './world/streetprops.js';
import {ll} from './world/geo.js';
import {buildErasmusDeck,updateDeckNight} from './world/bridgedeck.js';
import {vehicleMenuTarget} from './game/vehicle-target.js';
import {nearestEntry as nearestWorldEntry} from './game/item-target.js';
import {itemVisual,heldVisual} from './game/vehicle-items-view.js';
import {buildTrams,updateTrams,tramCircles,setTramNight,placeTramNear} from './world/trams.js';
import {makeBicycle,poseCyclist,setBikeNight,BIKE} from './game/cyclists.js';
const TRAMC=[];
// duw een cirkel (pos, r) buiten de trams; true bij contact
function pushFromTrams(pos,r){
  let hit=false;
  for(const c of TRAMC){
    if(Math.abs((pos.y??c.y)-c.y)>3)continue;
    const dx=pos.x-c.x,dz=pos.z-c.z,rr=r+c.r,d2=dx*dx+dz*dz;
    if(d2<rr*rr&&d2>1e-6){const d=Math.sqrt(d2);pos.x=c.x+dx/d*rr;pos.z=c.z+dz/d*rr;hit=true;}
  }
  return hit;
}
import {PEOPLE,loadPeople,makeRealPerson,updatePerson,playGesture} from './entities/people.js';
import {makeVehicleModel,SPECS as VSPECS,TYPE_NAMES,randomTrafficType,randomParkedType,randomPaint,prewarmVehicles} from './game/vehicles.js';
import {VoertuigOpslag} from './game/vehicle-state.js';
import {SEARCH_MODES,MODE_ORDER,canSearch,searchTick,startJob,suspicionOf} from './game/vehicle-search.js';
import {ITEM_IDS,itemDef,offenceLabel} from './game/vehicle-items.js';
import {makeEntry} from './game/vehicle-storage-rules.js';
import {VehicleVisuals} from './game/vehicle-visuals.js';
import {VehicleActions} from './game/vehicle-actions.js';
import {installPanelSounds} from './game/vehicle-audio.js';
import './game/vehicle-menu.js';
import './game/vehicle-screens.js';
import './game/vehicle-ui.css';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/* ================= ECHTE WERELD (3D Rotterdam + BGT + NWB) ================= */
// Coördinaten: meters, +x oost, +z zuid, y = NAP. Zie src/world/realworld.js en tools/worldgen.
const WORLD={min:-1600,max:1100,zMax:900,zMin:-1850};
let MAPV={x0:-1600,z0:-1850,span:2750};
const SPAWN={x:0,z:0,yaw:0};   // alleen dev-wereld: districts.json spawn
const nodes=new Map();        // "x,z" -> {x,z,y,lane,neighbors:[key],name}
const nodeList=[];
let train=null,lighthouseHead=null;

function nodeKey(x,z){return x+','+z;}
// water: watermasker uit de BGT; op een brugdek (y in de buurt van het dek) is het geen water
function inWater(x,z,y){return RW.ready?RW.water(x,z,y):false;}
// begaanbare hoogte (NAP); met y kiest hij tussen maaiveld en brugdek
function groundHeight(x,z,y){return RW.ready?RW.height(x,z,y):0;}
function isBridgeX(){return false;}
function bridgeHeightAt(){return 0;}
function clampToWorld(pos,pad=4){
  pos.x=clamp(pos.x,WORLD.min+pad,WORLD.max-pad);pos.z=clamp(pos.z,WORLD.zMin+pad,WORLD.zMax-pad);
}
function segmentClear(x1,z1,x2,z2){
  const len=dist2d(x1,z1,x2,z2),steps=Math.max(2,Math.ceil(len/6));
  for(let i=0;i<=steps;i++){const t=i/steps;if(inWater(lerp(x1,x2,t),lerp(z1,z2,t)))return false;}
  return true;
}
// wegengraaf uit het Nationaal Wegenbestand (gerichte randen, grootste sterk samenhangende component)
function buildGraph(){
  nodes.clear();nodeList.length=0;
  const list=RW.roads.map((n,i)=>({x:n[0],z:n[1],y:n[2],lane:n[3],name:n[5],idx:i,neighbors:[]}));
  const sig=signalJunctions(RW);for(const i of sig)list[i].signal=true;
  // NWB-knoophoogtes met uitschieters (brugdek vs maaiveld) gladstrijken met de buren
  {const nb=list.map(()=>[]);RW.roads.forEach((n,i)=>n[4].forEach(j=>{nb[i].push(j);nb[j].push(i);}));
   list.forEach((n,i)=>{if(nb[i].length<2)return;const ys=nb[i].map(j=>list[j].y).sort((a,b)=>a-b),m=ys[ys.length>>1];if(Math.abs(n.y-m)>3)n.y=m;});}
  RW.roads.forEach((n,i)=>{list[i].neighbors=n[4].map(j=>nodeKey(list[j].x,list[j].z));});
  for(const n of list){const k=nodeKey(n.x,n.z);if(nodes.has(k))continue;nodes.set(k,n);nodeList.push(n);}
  for(const n of nodeList)n.neighbors=[...new Set(n.neighbors)].filter(k=>nodes.has(k)&&k!==nodeKey(n.x,n.z));
  for(let i=nodeList.length-1;i>=0;i--)if(!nodeList[i].neighbors.length)nodeList.splice(i,1);
  buildNodeGrid();
}
const NODE_CELL=40,nodeGridMap=new Map();
function buildNodeGrid(){
  nodeGridMap.clear();
  for(const n of nodeList){const k=Math.floor(n.x/NODE_CELL)+','+Math.floor(n.z/NODE_CELL);if(!nodeGridMap.has(k))nodeGridMap.set(k,[]);nodeGridMap.get(k).push(n);}
}
function nearestNode(x,z,notKey){
  let best=null,bd=1e9;
  const gx=Math.floor(x/NODE_CELL),gz=Math.floor(z/NODE_CELL);
  for(let r=1;r<=6&&!best;r++){
    for(let dx=-r;dx<=r;dx++)for(let dz=-r;dz<=r;dz++){
      const l=nodeGridMap.get((gx+dx)+','+(gz+dz));if(!l)continue;
      for(const n of l){
        if(notKey&&nodeKey(n.x,n.z)===notKey)continue;
        const d=dist2d(x,z,n.x,n.z);if(d<bd){bd=d;best=n;}
      }
    }
  }
  if(!best)for(const n of nodeList){const d=dist2d(x,z,n.x,n.z);if(d<bd&&(!notKey||nodeKey(n.x,n.z)!==notKey)){bd=d;best=n;}}
  return best;
}
// willekeurige knoop binnen straal r (voor spawnen)
function nodeNear(x,z,r){
  const R=Math.ceil(r/NODE_CELL),gx=Math.floor(x/NODE_CELL),gz=Math.floor(z/NODE_CELL);
  for(let t=0;t<12;t++){
    const l=nodeGridMap.get((gx+randInt(-R,R))+','+(gz+randInt(-R,R)));
    if(l&&l.length)return choice(l);
  }
  return null;
}
function findPath(startKey,endKey){
  if(startKey===endKey)return[startKey];
  const prev=new Map([[startKey,null]]),q=[startKey];let qi=0;
  while(qi<q.length){
    const cur=q[qi++];if(cur===endKey)break;
    const node=nodes.get(cur);if(!node)continue;
    for(const nb of node.neighbors)if(!prev.has(nb)){prev.set(nb,cur);q.push(nb);}
  }
  if(!prev.has(endKey))return null;
  const path=[];let cur=endKey;
  while(cur){path.unshift(cur);cur=prev.get(cur);}
  return path;
}

/* ================= ECHTE LOCATIES ================= */
// WGS84 + (optioneel) straatnaam uit het NWB → plek op de stoep (spot) of op de rijbaan (road)
const LOC_DEF={
  start:[51.9101,4.4829,'Erasmusbrug'],
  police:[51.9238,4.4745,null,'Politiebureau Doelwater'],
  hospital:[51.9102,4.4687,null,'Erasmus MC'],
  garage:[51.9047,4.4958,null,'Garage Van der Meer • Kop van Zuid'],
  markthal:[51.9199,4.4866,null,'Markthal'],
  kubus:[51.9197,4.4912,'Blaak','Kubuswoningen'],
  witteHuis:[51.9178,4.4900,null,'Het Witte Huis'],
  hny:[51.9033,4.4840,null,'Hotel New York'],
  deRotterdam:[51.9064,4.4885,'Wilhelminakade','De Rotterdam'],
  euromast:[51.9054,4.4666,null,'Euromast'],
  centraal:[51.9237,4.4687,'Stationsplein','Rotterdam Centraal'],
  stadhuis:[51.9227,4.4795,'Coolsingel','Stadhuis • Coolsingel'],
  blaak:[51.9199,4.4891,'Blaak','Station Blaak'],
  maritiem:[51.9172,4.4826,null,'Maritiem Museum • Leuvehaven'],
  noordereiland:[51.9135,4.4990,null,'Noordereiland'],
  willemsplein:[51.9100,4.4790,null,'Willemsplein'],
};
const LOC={};
function snapNode(lat,lon,hint){
  const [x,z]=ll(lat,lon);
  let best=null,bd=1e9;
  for(const n of nodeList){
    const d=dist2d(x,z,n.x,n.z)+(hint&&n.name!==hint?120:0);
    if(d<bd){bd=d;best=n;}
  }
  return best;
}
function spotFromNode(n){
  const nb=nodes.get(n.neighbors[0])||n;
  const hx=nb.x-n.x,hz=nb.z-n.z,L=Math.hypot(hx,hz)||1;
  for(const side of [1,-1]){
    const rx=-hz/L*side,rz=hx/L*side;
    const off=RW.sidewalkOffset(n.x,n.z,rx,rz,1.5,16);
    if(off!==null){const x=n.x+rx*(off+.2),z=n.z+rz*(off+.2);return {x,z,y:groundHeight(x,z,n.y+.5),yaw:Math.atan2(hx,hz)};}
  }
  const o=(n.lane||1.6)+3.4,x=n.x-hz/L*o,z=n.z+hx/L*o;
  return {x,z,y:groundHeight(x,z,n.y+.5),yaw:Math.atan2(hx,hz)};
}
function resolveLocations(){
  for(const [k,[lat,lon,hint,name]] of Object.entries(LOC_DEF)){
    const n=snapNode(lat,lon,hint);
    LOC[k]={...spotFromNode(n),name:name||k,road:{x:n.x,z:n.z,y:n.y}};
  }
}
const P=k=>[LOC[k].x,LOC[k].z];
function roadPt(lat,lon,hint){const n=snapNode(lat,lon,hint);return {x:n.x,z:n.z};}

function box(w,h,d,mat,x,y,z,parent=scene,shadow=true){
  const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);
  m.position.set(x,y,z);m.castShadow=shadow;m.receiveShadow=true;parent.add(m);return m;
}

function collideCircle(pos,r){
  let hit=RW.ready?RW.collideCircle(pos,r):false;
  if(collideAABBs(pos,r))hit=true;
  return hit;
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
function makeVehicleMesh(type,colorHex,isPolice){
  // gedetailleerde modellen (src/game/vehicles.js)
  return makeVehicleModel(isPolice?'estate':type,isPolice?0xf4f6f8:colorHex,{police:isPolice});
}
/* ================= VOERTUIGEN: INVENTARIS, ONDERDELEN EN INTERACTIE ================= */
/* ================= VOORWERPEN OP DE VLOER ================= */
// een neergezet voorwerp op de grond (uit een auto gehaald, of uit een stapel gevallen)
const LITTER_MAX=48;
const groundItems=[];                     // {entry, mesh, x, z, y, respawn}
function groundPlace(entry,x,z,yaw=0){
  const mesh=itemVisual(entry.id,1);
  const y=groundHeight(x,z);
  mesh.position.set(x,y+.02,z);
  mesh.rotation.y=yaw||rand(0,Math.PI*2);
  mesh.scale.setScalar(.92);
  scene.add(mesh);
  const rec={entry,mesh,x,z,y,yaw:mesh.rotation.y,at:G.elapsed};
  groundItems.push(rec);
  while(groundItems.length>LITTER_MAX){const old=groundItems.shift();terminateGround(old);}
  return rec;
}
function terminateGround(rec){scene.remove(rec.mesh);for(const c of rec.mesh.children)void c;}
function groundTake(rec){
  const i=groundItems.indexOf(rec);if(i<0)return null;
  groundItems.splice(i,1);terminateGround(rec);
  return rec.entry;
}
// autobestand na een crash: de bagage kan eruit vallen (alleen bij echte klappers, niet bij geweld)
function spillFromVehicle(v,count=2){
  const st=stateOf(v);
  const slots=Object.values(st.storage).filter(s=>['trunk','cargo','rear'].includes(s.id));
  if(!slots.length)return;
  const f=vehicleForward(v),r=vehicleRight(v);
  for(let i=0;i<count;i++){
    const s=slots[i%slots.length];
    if(!s.entries.length)continue;
    const list=st.takeAll(s.id,1);
    for(const e of list){const x=v.group.position.x+f.x*rand(-1,1)+r.x*rand(-1,1);const z=v.group.position.z+f.z*rand(-1,1)+r.z*rand(-1,1);if(!inWater(x,z))groundPlace(e,x,z);}
  }
}
function updateGroundItems(){
  const pp=player.group.position;
  for(const g of groundItems)g.mesh.position.y=g.y+.02;
  // te ver weg (en ouder dan een minuut): opruimen
  for(let i=groundItems.length-1;i>=0;i--){
    const g=groundItems[i];
    if(G.elapsed-g.at>60&&dist2d(g.x,g.z,pp.x,pp.z)>160){groundItems.splice(i,1);terminateGround(g);}
  }
  void nearestWorldEntry;
}
let groundLook=null;
function findGroundItem(){
  if(player.mode!=='foot')return null;
  const pp=player.group.position;
  const near=groundItems.filter(g=>Math.abs(g.mesh.position.y-pp.y)<2.2&&dist2d(g.x,g.z,pp.x,pp.z)<1.6);
  if(!near.length)return null;
  near.sort((a,b)=>dist2d(a.x,a.z,pp.x,pp.z)-dist2d(b.x,b.z,pp.x,pp.z));
  return near[0];
}
/* ================= EINDE VOORWERPEN OP DE VLOER ================= */
// Eén VoertuigOpslag per voertuig (nooit gekopieerd), gekoppeld aan het model. De pure regels staan in
// src/game/vehicle-*.js; hier komt alleen de brug naar de spelwereld (geluid, misdaad, HUD, savegame).
const vehicleState=new WeakMap();          // voertuig-object (in entities/registry) -> VoertuigOpslag
const vehicleLocks=new WeakMap();          // -> belofte tijdens een asynchrone handeling
let vehicleUidSeq=0;
function vehicleUid(v){
  if(!v.uid){
    const id=`veh-${(++vehicleUidSeq).toString(36)}-${Date.now().toString(36).slice(-5)}`;
    v.uid=id;v.baseUid=id;
  }
  return v.uid;
}
function stateOf(v){
  let st=vehicleState.get(v);
  if(!st){
    const type=v.isPolice?'estate':(VSPECS[v.type]?v.type:'hatch');
    st=new VoertuigOpslag(vehicleUid(v),type,{owner:v.isPolice?'police':v.driver==='parked'?'nobody':v.driver==='npc'?'npc':'nobody'});
    vehicleState.set(v,st);
    if(st.seed)st.load(st.seed);
  }
  return st;
}
function spawnVehicle(type,x,z,yaw,driver,colorHex,isPolice=false,y){
  const mesh=makeVehicleMesh(type,colorHex,isPolice);
  mesh.position.set(x,groundHeight(x,z,y),z);mesh.rotation.y=yaw;
  scene.add(mesh);
  const vs=VSPECS[isPolice?'estate':type]||VSPECS.hatch;
  const spec={max:isPolice?34:vs.max,acc:isPolice?15:vs.acc,len:vs.L,wid:vs.W};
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
  stateOf(v);
  return v;
}
const vehicleVisuals=new Map();           // voertuig -> VehicleVisuals (alleen als het dichtbij is)
const vehicleVisList=[];                  // levende VehicleVisuals voor de acties
function visualsOf(v){
  let vis=vehicleVisuals.get(v);
  if(!vis){
    vis=new VehicleVisuals(v,stateOf(v),scene);
    vis.applyState();
    vehicleVisuals.set(v,vis);vehicleVisList.push(vis);
  }
  return vis;
}
function dropVisuals(v){
  const vis=vehicleVisuals.get(v);
  if(!vis)return;
  vis.dispose();vehicleVisuals.delete(v);
  const i=vehicleVisList.indexOf(vis);if(i>=0)vehicleVisList.splice(i,1);
}
function removeVehicle(v){
  dropVisuals(v);
  scene.remove(v.group);
  const i=vehicles.indexOf(v);if(i>=0)vehicles.splice(i,1);
}
function vehicleForward(v){return new THREE.Vector3(Math.sin(v.yaw),0,Math.cos(v.yaw));}
function vehicleRight(v){return new THREE.Vector3(Math.cos(v.yaw),0,-Math.sin(v.yaw));}
// punt rechts van de wegas (rechts rijden): x oost, z zuid → rechts van (hx,hz) is (-hz,hx)
function laneOffsetPoint(node,headingVec,side){
  if(side===undefined)side=node.lane??1.6;
  const l=Math.hypot(headingVec.x,headingVec.z)||1;
  return {x:node.x-headingVec.z/l*side,z:node.z+headingVec.x/l*side};
}
/* ---- verkeer spawnen ---- */
let trafficTarget=15;
function spawnTrafficCar(nearPlayer=true){
  const pp=player.group.position;
  for(let tries=0;tries<30;tries++){
    const n=nodeNear(pp.x,pp.z,nearPlayer?260:420);if(!n||n.neighbors.length===0)continue;
    const d=dist2d(n.x,n.z,pp.x,pp.z);
    if(nearPlayer&&(d<60||d>260))continue;
    if(!nearPlayer&&d<130)continue;
    const nbKey=choice(n.neighbors);const nb=nodes.get(nbKey);if(!nb)continue;
    const hv=new THREE.Vector3(nb.x-n.x,0,nb.z-n.z).normalize();
    const yaw=Math.atan2(hv.x,hv.z);
    const p=laneOffsetPoint(n,hv);
    let clash=false;
    for(const o of vehicles)if(dist2d(p.x,p.z,o.group.position.x,o.group.position.z)<9){clash=true;break;}
    if(clash)continue;
    const type=randomTrafficType();
    const col=type==='taxi'?0x16181b:randomPaint();
    const v=spawnVehicle(type,p.x,p.z,yaw,'traffic',col,false,n.y);
    v.node=nodeKey(n.x,n.z);v.prevNode=null;v.targetNode=nbKey;
    return v;
  }
  return null;
}
// Geparkeerde auto's op echte BGT-parkeervakken; gestreamd rond de speler.
const parkedUsed=new Set();
let parkedT=0;
const PARK_IN=150,PARK_OUT=230,PARK_MAX=46;
function maintainParked(dt,force=false){
  parkedT-=dt;if(parkedT>0&&!force)return;parkedT=.7;
  if(!RW.ready||!RW.parking.length)return;
  const pp=(player.vehicle?player.vehicle.group.position:player.group.position);
  // ver weg: opruimen (alleen onaangeroerde)
  let count=0;
  for(let i=vehicles.length-1;i>=0;i--){
    const v=vehicles[i];if(v.driver!=='parked')continue;
    if(dist2d(v.group.position.x,v.group.position.z,pp.x,pp.z)>PARK_OUT&&v!==player.vehicle){
      if(v.slot!==undefined)parkedUsed.delete(v.slot);
      removeVehicle(v);continue;
    }
    count++;
  }
  if(count>=PARK_MAX)return;
  // vrije vakken in de buurt (raster op 50 m)
  const cand=parkSlotsNear(pp.x,pp.z,PARK_IN);
  let added=0;
  for(const [d,si] of cand){
    if(count>=PARK_MAX||added>=(force?60:6))break;
    if(parkedUsed.has(si))continue;
    // spreiding: ~60% van de vakken bezet, vast per vak
    if(((si*2654435761)>>>0)%100>=60){parkedUsed.add(si);continue;}
    const [x,z,yaw,y]=RW.parking[si];
    if(d<28&&!force)continue; // niet vlak voor de neus laten verschijnen
    let clash=false;
    for(const v of vehicles)if(dist2d(x,z,v.group.position.x,v.group.position.z)<4.2){clash=true;break;}
    if(clash||RW.solidAt(x,z))continue;
    const type=randomParkedType();
    const col=randomPaint();
    const v=spawnVehicle(type,x,z,yaw+(Math.random()<.5?0:Math.PI),'parked',col,false,y);
    v.slot=si;parkedUsed.add(si);count++;added++;
  }
}
let parkGrid=null;
function parkSlotsNear(x,z,r){
  if(!parkGrid){
    parkGrid=new Map();
    RW.parking.forEach((p,i)=>{const k=Math.floor(p[0]/50)+','+Math.floor(p[1]/50);if(!parkGrid.has(k))parkGrid.set(k,[]);parkGrid.get(k).push(i);});
  }
  const out=[],R=Math.ceil(r/50),gx=Math.floor(x/50),gz=Math.floor(z/50);
  for(let dx=-R;dx<=R;dx++)for(let dz=-R;dz<=R;dz++){
    const l=parkGrid.get((gx+dx)+','+(gz+dz));if(!l)continue;
    for(const i of l){const p=RW.parking[i],d=dist2d(x,z,p[0],p[1]);if(d<r)out.push([d,i]);}
  }
  return out.sort((a,b)=>a[0]-b[0]);
}
function pointInAnyCollider(x,z,pad2=0){
  if(RW.ready&&RW.solidAt(x,z))return true;
  for(const c of colliders){
    if(x>c.x1-pad2&&x<c.x2+pad2&&z>c.z1-pad2&&z<c.z2+pad2)return true;
  }
  return false;
}
/* ================= SCHADE, DEUREN EN LAWAAI ================= */
// schadeverdeling per klap: de kant van de botsing krijgt de nadruk, ramen breken bij een zware klap
function damageVehicleParts(v,impact,byPlayer){
  const st=stateOf(v);
  if(!st||impact<3)return;
  const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw);
  st.damagePart('doorFL',clamp((impact-4)*.5,0,16));
  if(impact>9)st.damagePart('hood',clamp((impact-6)*.7,0,22));
  if(impact>12){
    st.damagePart('trunk',clamp((impact-9)*.5,0,18));
    if(Math.random()<.28&&!st.isGlass('windowFL'))st.breakGlass('windowFL','crash');
    if(Math.random()<.2)st.breakGlass('windowRR','crash');
    st.engine.health=clamp(st.engine.health-impact*.9,0,100);
  }
  if(impact>16&&Math.random()<.35)spillFromVehicle(v,1+Math.round(impact/9));
  if(byPlayer&&impact>15)AudioSys.crash(.6);
  void fx; void fz;
}
// na een klap: open deuren/kleppen klappen dicht (of breken af)
function foldOpenParts(v){
  const st=stateOf(v);
  for(const [k,p] of Object.entries(st.parts)){
    if(!p.open||k.startsWith('window'))continue;
    st.damagePart(k,14);
    p.open=false;p.target=0;
  }
  const vis=vehicleVisuals.get(v);
  if(vis)vis.applyState();
}
// ruimte rond een open deur: gebouwen, andere auto's, voetgangers en de speler tellen niet als
// "obstakel" (die kan zelf opzij), maar muren, trams en geparkeerde wagens wel
function doorObstacle(v,key){
  const st=stateOf(v);
  const pane=v.group.userData.parts.panels?.[key];
  if(!st.partDef(key)||st.partDef(key).kind!=='door'||!pane)return false;
  const side=Math.sign(pane.pivot.position.x)||1;
  const f=vehicleRight(v);
  const pp=v.group.position;
  for(const frac of [.4,.75,1]){
    const x=pp.x+f.x*side*(v.wid/2+.55*frac),z=pp.z+f.z*side*(v.wid/2+.55*frac);
    if(RW.ready&&RW.solidAt(x,z))return true;
    for(const o of vehicles){
      if(o===v){continue;}
      if(Math.abs(o.group.position.y-pp.y)>2.5)continue;
      const dx=x-o.group.position.x,dz=z-o.group.position.z;
      const c=Math.cos(o.yaw),s=Math.sin(o.yaw);
      const lx=dx*c-dz*s*0,lz=-(dx*s+dz*c);
      if(Math.abs(lx)<o.wid/2+.25&&Math.abs(lz)<o.len/2+.25)return true;
    }
  }
  for(const c of TRAMC)if(Math.hypot(c.x-pp.x,c.z-pp.z)<c.r+1.6)return true;
  return false;
}
/* ================= VOERTUIGMODULE (de veilige kern) ================= */
// Main.js kent deze module al vóór de speler/missies bestaan; daarom staan hier alleen pure/three-hulpen.
// De spelacties (E-menu, panelen, NPC-banen) worden later via attachVehicleWorld() verbonden.
let vehicleWorld=null;
function attachVehicleWorld(world){vehicleWorld=world;}

/* ================= VOERTUIGACTIES (speler) ================= */
// De API/editor zet standen zonder animatie; de speler (en NPC's) met. Een handeling duurt even: de
// aanroeper wacht met een belofte, zodat opeenvolgende interacties nooit door elkaar lopen.
function vehicleBusy(v, ms){
  const prev=vehicleLocks.get(v)||Promise.resolve();
  const next=prev.catch(()=>{}).then(()=>new Promise(r=>setTimeout(r,ms)));
  vehicleLocks.set(v,next);
  return prev.catch(()=>{});
}
function canReach(v){
  if(!v)return false;
  if(player.mode==='car'&&player.vehicle===v)return true;
  if(player.mode!=='foot')return false;
  const pp=player.group.position,vp=v.group.position;
  return dist2d(pp.x,pp.z,vp.x,vp.z)<6&&Math.abs(pp.y-vp.y)<3.5;
}
/* De onderdelen die op dit moment bedienbaar zijn voor de speler (en hun status voor het menu). */
function vehiclePartStatus(v,target){
  const st=stateOf(v);
  const out=[];
  for(const [key,p] of Object.entries(st.parts)){
    const def=st.partDef(key);
    if(!def||def.kind==='mechanical')continue;
    // de ruiten van passagiers/achter zitten op de deuren; alleen tonen als de speler ze kan bereiken
    if(def.side&&v===player.vehicle)continue;
    out.push({key,label:def.label,kind:def.kind,open:!!p.open,locked:st.isLocked(key),broken:st.isBroken(key),glass:!!def.glass,glassBroken:!!p.glassBroken,damage:Math.round(p.damage||0),lockable:!!def.lock});
  }
  // de dichtstbijzijnde deur + klep/kap die bij dit standpunt horen eerst
  const order=k=>target&&target.part===k?0:(k==='trunk'?1:k==='hood'?1:2);
  return out.sort((a,b)=>order(a.key)-order(b.key));
}
function partToggleText(p){
  if(p.glass)return p.glassBroken?'Ruit kapot':'Raam '+(p.open?'dicht':'open');
  if(p.broken)return p.label+' defect';
  if(p.open)return 'Sluit '+p.label.toLowerCase();
  if(p.locked)return 'Forceer '+p.label.toLowerCase();
  return 'Open '+p.label.toLowerCase();
}
async function doPartToggle(v,key,force=false){
  const st=stateOf(v);
  const def=st.partDef(key);
  if(def?.kind==='door'&&!st.isOpen(key)&&doorObstacle(v,key)){
    vehicleAC.say('Daar staat iets (of iemand) in de weg. Eerst ruimte maken.');return {ok:false,reason:'obstakel'};
  }
  await vehicleBusy(v,420);
  const res=vehicleAC.toggle(v,st,key,{force,anim:true});
  if(res.ok&&(key==='trunk'||key==='hood'))vehicleVisuals.get(v)?.applyState?.();
  return res;
}
function doCentralLock(v,locked){
  const st=stateOf(v);
  const res=vehicleAC.setLock(v,st,locked);
  if(res.ok&&v===player.vehicle&&locked)G.saveDirty=true;
  return res;
}
/* ---------- voorwerpen dragen en plaatsen ---------- */
function playerTake(v,entry,carry=false){
  if(!canReach(v)){vehicleAC.say('Te ver van de wagen.');return {ok:false,reason:'te ver'};}
  return takeFromVehicle(v,entry,carry);
}
function playerPlace(v,slotId,itemId,qty=1){
  if(!canReach(v))return {ok:false,reason:'Te ver van de wagen.'};
  return vehicleAC.put(v,stateOf(v),slotId,itemId,qty);
}
function carryEntry(v,entry,toSlot){
  const st=stateOf(v);
  const res=st.move(entry.uid,toSlot);
  if(!res.ok){vehicleAC.say(res.reason);return res;}
  return res;
}
function loadCarrying(v,slotId){
  const c=player.carrying;
  if(!c)return {ok:false,reason:'Je draagt niets'};
  const st=stateOf(v);
  const res=vehicleAC.put(v,st,slotId,c.entry.id,c.entry.qty||1,{hidden:c.entry.hidden,hint:c.entry.hint});
  if(res.ok){
    releaseCarrying();
    player.hasPackage=false;
    AudioSys.door();
  }
  return res;
}
function takeFromVehicle(v,entry,carry){
  const st=stateOf(v);
  const res=vehicleAC.pickUp(v,st,entry.uid,entry.qty||1,carry);
  if(!res.ok)return res;
  if(carry){
    // groot voorwerp: in de handen (tijdelijk uit de opslag, terug als het leven vergaat)
    st.take(entry.uid,entry.qty||1);
    const mesh=heldVisual(entry);
    mesh.scale.setScalar(.85);
    scene.add(mesh);
    player.carrying={entry:{...entry},mesh};
    AudioSys.pickup();
  }else{
    AudioSys.pickup();
    showToastSmall('Opgepakt: '+itemDef(entry.id).name);
  }
  return res;
}
function releaseCarrying(returnToVehicle=true){
  const c=player.carrying;
  if(!c)return;
  let placed=false;
  if(returnToVehicle){
    const v=c.vehicle;
    if(v&&vehicles.includes(v)){
      const st=stateOf(v);
      const slot=Object.values(st.storage).find(s=>['trunk','cargo','passenger','rear'].includes(s.id)&&!s.parking);
      if(slot&&st.tryAdd(slot.id,{...c.entry}).ok)placed=true;
    }
    if(!placed)groundPlace(c.entry,player.group.position.x,player.group.position.z);
  }
  scene.remove(c.mesh);
  player.carrying=null;
}
// wat de speler zelf draagt (TAB-wiel + zakken): samenvoegen tot stapels
function pocketAdd(entry){
  const pocket=player.pocket||(player.pocket=[]);
  const same=pocket.find(e=>e.id===entry.id&&e.hidden===entry.hidden&&!e.frozen);
  if(same)same.qty=(same.qty||1)+(entry.qty||1);
  else pocket.push({...entry,uid:entry.uid});
}
function pocketTake(uid,qty=1){
  const pocket=player.pocket||[];
  const i=pocket.findIndex(e=>e.uid===uid);
  if(i<0)return null;
  const e=pocket[i];
  const n=Math.min(qty,e.qty||1,e.qty||1);
  e.qty=(e.qty||1)-n;
  if(e.qty<=0)pocket.splice(i,1);
  return {...e,qty:n};
}
/* ---------- doorzoeken ---------- */
function vehicleSearchOptions(v){
  const st=stateOf(v);
  const access=vehicleAC.access(st);
  const opts=[];
  for(const mode of MODE_ORDER){
    const m=SEARCH_MODES[mode];
    const check=canSearch(mode,{skill:mode==='warrant'?1:0,consent:true,access:access||mode==='glance'||mode==='search',searchedLevel:st.searched?.level||0});
    opts.push([mode,m.label+(!check.ok&&st.searched?.level===m.step?' ✓':'')]);
  }
  return opts;
}
function startVehicleSearch(v,mode){
  const st=stateOf(v);
  const access=vehicleAC.access(st)||mode==='glance'||mode==='search';
  const res=vehicleAC.startSearch(v,st,mode,{skill:mode==='warrant'?1:0,consent:true,access});
  if(!res.ok){vehicleAC.say(res.reason);return res;}
  AudioSys.noiseHit(.06,.12,900);
  return res;
}

/* ================= SPELER / STATUS ================= */
const G={
  started:false,paused:false,mapOpen:false,dead:false,
  timeMinutes:14*60+12,elapsed:0,
  wantedPoints:0,hiddenT:0,busted:0,bustedWarned:false,
  radioName:'',saveDirty:false,saveT:0,
  crimeCool:{},ambientTalkT:8,
};
const CAM={yaw:2.6,pitch:.13,dist:4.2,targetDist:4.2,shake:0,autoT:0,targetPos:new THREE.Vector3(),init:false};
const player={
  group:null,ch:null,yaw:Math.PI,mode:'foot',vehicle:null,
  health:100,armor:0,money:250,walkPhase:0,
  jumpY:0,vy:0,onGround:true,jumpQueued:false,
  punchAnim:0,punchCool:0,lastHurt:-99,vel:new THREE.Vector3(),lastPos:new THREE.Vector3(),
  enterCandidate:null,hasPackage:false,carHitCool:0,
  pocket:[],             // wat de speler draagt (naast het TAB-wiel): {uid,id,qty,hidden,hint,...}
  carrying:null,         // fysiek gedragen voorwerp: {entry, mesh}
};
// maximale draaglast en de draagbare voorwerpen (de rest moet in de auto of een zak)
const CARRY={volume:40,weight:24};
installPanelSounds(AudioSys);
const vehicleAC=new VehicleActions({AudioSys,ui:{say:msg=>showToastSmall(msg)},get player(){return player;},time:()=>G.elapsed,visibles:vehicleVisList,
  crime:(p,label,silent)=>addCrime(p,label,silent),
  police:()=>policeNear(80)});

let vehicleOverlayT=0,vehiclePanelBusy=0;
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
  const st=LOC.start||{x:SPAWN.x,y:0,z:SPAWN.z,yaw:SPAWN.yaw};
  player.yaw=st.startYaw??st.yaw;
  player.baseY=st.y;
  player.group.position.set(st.x,st.y+.116,st.z);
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
  foldOpenParts(v);   // open deuren en kleppen slaan bij een klap dicht of breken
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
    else if(pd<radius*1.8)startPedFlee(ped,pos);
  }
  const pd2=dist2d(pos.x,pos.z,player.group.position.x,player.group.position.z);
  if(player.mode==='foot'&&pd2<radius)damagePlayer(46*(1-pd2/(radius+3)));
  else if(pd2<radius)damagePlayer(20*(1-pd2/(radius+3)));
  for(const prop of dynamicProps){
    if(prop.active&&prop.type==='explosive'&&dist2d(pos.x,pos.z,prop.mesh.position.x,prop.mesh.position.z)<7.5&&dist2d(pos.x,pos.z,prop.mesh.position.x,prop.mesh.position.z)>0.5){
      prop.active=false;prop.flying=false;prop.mesh.visible=false;prop.respawn=G.elapsed+22;
      setTimeout(()=>explodeAt(prop.mesh.position.clone(),radius),180);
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
  const rx=-fz*ped.side,rz=fx*ped.side;
  if(ped.segFrom!==ped.nodeKey||ped.segTo!==ped.targetKey){
    ped.segFrom=ped.nodeKey;ped.segTo=ped.targetKey;
    ped.fromX=ped.group.position.x;ped.fromZ=ped.group.position.z;
    // echte stoep zoeken (BGT-vlakken) naast de wegas; anders net naast de rijbaan
    let off=RW.sidewalkOffset(nxt.x,nxt.z,rx,rz,1.5,16),dir=1;
    if(off===null){const o2=RW.sidewalkOffset(nxt.x,nxt.z,-rx,-rz,1.5,16);if(o2!==null){ped.side*=-1;dir=-1;off=o2;}else off=(nxt.lane||1.6)+3.2;}
    off+=.2;
    ped.toX=nxt.x+rx*dir*off;ped.toZ=nxt.z+rz*dir*off;
    ped.segLen=dist2d(ped.fromX,ped.fromZ,ped.toX,ped.toZ);
  }
  return {x:ped.toX,z:ped.toZ};
}
const copLines=['Goedemiddag.','Alles in orde hier?','Rustig aan, hè.','Mag ik even uw legitimatie?','Wij houden een oogje in het zeil.'];
function spawnPed(x,z,opts={}){
  const ch=opts.rider||(opts.cop?makeCharacter({outfit:'police',female:Math.random()<.25,skin:choice(pedSkins.slice(0,6)),shirt:0x1b2536,pants:0x1b2536,hair:choice([0x20140c,0x3b2616,0x111111]),shoe:0x0c0c0e,scale:rand(.97,1.04),build:rand(.98,1.08)}):makeCharacter({
    skin:choice(pedSkins),shirt:choice(pedShirts),pants:choice(pedPants),
    hair:choice([0x20140c,0x3b2616,0x5a3a1a,0x111111,0x7d7d7d,0xb8a070,0x8a4a22]),scale:rand(.93,1.04)
  }));
  ch.group.position.set(x,groundHeight(x,z,opts.y),z);
  scene.add(ch.group);
  const node=nearestNode(x,z);
  const ped={life:opts.life||createLife(),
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
function reportIncident(ped){
  const v=ped.group.position;
  for(const other of [...peds,...cyclists]){
    const o=other.group.position;
    const d=o.distanceTo(v);
    if(other===ped||d>22||Math.abs(o.y-v.y)>4)continue;
    const yaw=other.yaw??other.group.rotation.y;
    if(d>6&&((v.x-o.x)*Math.sin(yaw)+(v.z-o.z)*Math.cos(yaw)<0||
      pointInAnyCollider((v.x+o.x)/2,(v.z+o.z)/2)))continue;
    witness(other.life,ped,other.isCop);
  }
}
function knockPed(ped,byExplosion=false,speed=byExplosion?19:7){
  if(ped.state==='down')return;
  clearPose(ped);
  impact(ped.life,speed);reportIncident(ped);
  if(ped.ch.real)ped.ch.mixer.update(.016); // nooit in T-pose bevriezen
  ped.ch.frozen=true;
  ped.state='down';ped.downT=clamp(speed*.3,1,7);
  ped.vel.set(rand(-2,2),5,rand(-2,2));
  if(Math.random()<.55&&!byExplosion)spawnCashPickup(ped.group.position.x,ped.group.position.z,randInt(5,45));
  if(Math.random()<.4&&player.mode==='car')showSubtitle(choice(['Auw! Mijn enkel!','Ben je gek geworden?!','Dat ga ik melden!','Mijn boodschappen!']),1800);
}
function resetPed(ped){
  ped.ch.frozen=false;
  ped.route=null;
  let target=null;
  const pp=player.group.position;
  for(let i=0;i<30;i++){
    const n=nodeNear(pp.x,pp.z,170);if(!n)continue;
    const d=dist2d(n.x,n.z,pp.x,pp.z);
    if(d>70&&d<190){target=n;break;}
  }
  if(!target)target=nearestNode(pp.x+rand(-120,120),pp.z+rand(-120,120))||choice(nodeList);
  const nb=target.neighbors.length?nodes.get(choice(target.neighbors)):target;
  // op de stoep beginnen
  let sx=target.x,sz=target.z;
  if(nb){const hx=nb.x-target.x,hz=nb.z-target.z,L=Math.hypot(hx,hz)||1,side=Math.random()<.5?-1:1;
    const rx=-hz/L*side,rz=hx/L*side,off=RW.sidewalkOffset(target.x,target.z,rx,rz,1.5,16);
    const o=(off===null?(target.lane||1.6)+3.2:off+.2);sx+=rx*o;sz+=rz*o;ped.side=side;}
  ped.group.position.set(sx,groundHeight(sx,sz,target.y+.5),sz);
  ped.group.rotation.set(0,0,0);
  ped.nodeKey=nodeKey(target.x,target.z);
  ped.targetKey=nb?nodeKey(nb.x,nb.z):ped.nodeKey;
  ped.prevKey=null;ped.segFrom=null;ped.segTo=null;
  ped.state='walk';ped.stateT=0;ped.vel.set(0,0,0);
  poseReset(ped.ch);
}
function initialPeds(count=36){
  let placed=0,tries=0;
  const pp=player.group.position;
  while(placed<count&&tries<800){
    tries++;
    const n=nodeNear(pp.x,pp.z,170);if(!n||!n.neighbors.length)continue;
    const nb=nodes.get(n.neighbors[0]);if(!nb)continue;
    const t=Math.random(),hx=nb.x-n.x,hz=nb.z-n.z,L=Math.hypot(hx,hz)||1,side=Math.random()<.5?-1:1;
    const rx=-hz/L*side,rz=hx/L*side,bx=lerp(n.x,nb.x,t),bz=lerp(n.z,nb.z,t);
    const off=RW.sidewalkOffset(bx,bz,rx,rz,1.5,16);if(off===null)continue;
    const x=bx+rx*(off+.2),z=bz+rz*(off+.2);
    if(inWater(x,z,n.y)||pointInAnyCollider(x,z,.6))continue;
    if(dist2d(x,z,pp.x,pp.z)<6)continue;
    const p=spawnPed(x,z,{cop:placed%9===4,y:n.y+.5});p.side=side;placed++;
  }
}
const blocked=(x,z)=>pointInAnyCollider(x,z,.4)||inWater(x,z);
function think(p,dt,distance,effort){
  const l=p.life;
  l.pending+=dt;
  if(l.pending<(distance>75?1.5:.2))return;
  const old=l.mode;
  advance(l,l.pending,effort);
  l.pending=0;
  if(old===l.mode)return;
  if(l.mode==='seek'||l.mode==='panic')p.pauseT=0;
  if(l.mode==='panic'&&p.fleeDir)startPedFlee(p,l.notice.victim.group.position);
  if(distance<18){
    if(l.mode==='seek'||l.mode==='call'){
      showSubtitle(l.mode==='call'?'112? Er is iemand gewond!':'Help! Bel 112!',1800);
      AudioSys.beep(620,.14,'sine',.09);
    }else if(l.mode==='startle')AudioSys.noiseHit(.18,.16,550);
    else if(l.mode==='eat'&&l.bag.get(0))AudioSys.noiseHit(.16,.06,1800);
    else if(l.mode==='drink'&&l.bag.get(1))AudioSys.beep(190,.16,'sine',.04);
  }
}
function updatePeds(dt){
  const pp=player.group.position;
  for(const ped of peds){
    const pos=ped.group.position;
    const life=ped.life,distance=pos.distanceTo(pp);
    if((ped.crashed&&distance>180)||(ped.bike&&(distance>240||life.dead&&distance>75))){
      scene.remove(ped.group);
      if(ped.bike)scene.remove(ped.bike.group);
      ped.retired=true;continue;
    }
    think(ped,dt,distance,ped.effort||0);
    ped.effort=0;
    if(distance>240&&ped.state==='down'){
      ped.life=createLife();resetPed(ped);continue;
    }
    if(!life.mobility&&ped.state!=='down'){
      ped.state='down';ped.downT=1;ped.ch.frozen=true;
    }
    ped.talkCool-=dt;
    if(ped.state==='down'){
      ped.downT-=dt;
      ped.vel.y-=14*dt;
      pos.addScaledVector(ped.vel,dt);
      const gy=groundHeight(pos.x,pos.z,pos.y+.3);
      if(pos.y<gy+.15){if(ped.vel.y < -8)impact(life,-ped.vel.y,"romp");pos.y=gy+.15;ped.vel.set(0,0,0);}
      ped.group.rotation.x=lerp(ped.group.rotation.x,-Math.PI/2+.12,dt*7);
      ped.ch.armL.rotation.x=-.5;ped.ch.armR.rotation.x=.7;
      ped.ch.legL.rotation.x=.3;ped.ch.legR.rotation.x=-.2;
      if(ped.downT<=0&&life.mobility){
        ped.state='walk';ped.ch.frozen=false;ped.group.rotation.x=0;poseReset(ped.ch);
      }
      continue;
    }
    let moveDir=null,moveSpeed=ped.speed;
    if(ped.bike&&life.mode==='walk'&&distance>75&&ped.bike.group.position.distanceTo(pp)>75){
      const bike=ped.bike;
      clearPose(ped);
      bike.group.add(ped.group);
      ped.group.position.set(0,BIKE.SEAT_Y,BIKE.SEAT_Z);
      ped.group.rotation.set(0,0,0);
      ped.ch.want='sit';ped.ch.current.stop();ped.ch.current=ped.ch.actions.sit.reset().play();
      cyclists.push(bike);ped.retired=true;continue;
    }
    const goal=ped.state==='flee'&&life.damage<25?null:destination(ped,blocked,distance>75);
    if(goal){
      ped.state='walk';ped.targetKey=null;ped.segFrom=null;
      if(goal!==pos)moveDir=new THREE.Vector3(goal.x-pos.x,0,goal.z-pos.z).normalize();
      else poseReset(ped.ch);
    }else if(ped.state==='flee'){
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
      if(dp<6&&ped.talkCool<=0&&life.mode==='walk'){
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
      moveSpeed*=life.mobility;
      if(life.wounds.linkerbeen+life.wounds.rechterbeen>10)moveSpeed*=.75+.25*Math.sin(life.elapsedClock*6);
      ped.effort=moveSpeed/1.4;
      const targetYaw=Math.atan2(moveDir.x,moveDir.z);
      ped.yaw=angleLerp(ped.yaw,targetYaw,clamp(dt*8,0,1));
      pos.x+=moveDir.x*moveSpeed*dt;pos.z+=moveDir.z*moveSpeed*dt;
      ped.phase+=dt*moveSpeed*2.4;
      animateWalk(ped.ch,ped.phase,ped.state==='flee'?1.25:.9);
      ped.group.rotation.y=ped.yaw;
    }
    if(collideCircle(pos,.45)&&moveSpeed>4&&moveDir){
      knockPed(ped,false,moveSpeed);continue;
    }
    clampToWorld(pos,6);
    if(inWater(pos.x,pos.z,pos.y)){pos.x-=(moveDir?moveDir.x:0)*moveSpeed*dt*1.5;pos.z-=(moveDir?moveDir.z:0)*moveSpeed*dt*1.5;ped.segFrom=null;ped.side*=-1;}
    const oldY=pos.y;
    pos.y=.116+groundHeight(pos.x,pos.z,pos.y);
    if(oldY-pos.y>1.8)knockPed(ped,false,Math.sqrt(19.62*(oldY-pos.y)));
    // te ver van de speler: terugzetten in de buurt (voetgangers volgen de speler door de stad)
    if(dist2d(pos.x,pos.z,pp.x,pp.z)>240&&ped.state!=='flee'){resetPed(ped);continue;}
    // zachte botsing met speler (te voet)
    if(player.mode==='foot'){
      const dx=pos.x-pp.x,dz=pos.z-pp.z,d=Math.hypot(dx,dz);
      if(d<.9&&d>.01){pos.x+=dx/d*(.9-d)*.5;pos.z+=dz/d*(.9-d)*.5;}
    }
  }
  for(let i=peds.length-1;i>=0;i--)if(peds[i].retired)peds.splice(i,1);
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

/* ================= FIETSERS ================= */
// Fietsers rijden over de rode BGT-fietspaden naast de wegas (rechts houden); waar geen
// fietspad ligt, langs de rand van de rijbaan. Ze remmen voor auto's, de speler en trams.
const cyclists=[];
const SURF_BIKE=3;
function bikeLaneOffset(x,z,rx,rz){
  for(let o=1;o<=12;o+=.5){
    if(RW.surf(x+rx*o,z+rz*o)!==SURF_BIKE)continue;
    let e=o;while(e<o+4&&RW.surf(x+rx*(e+.5),z+rz*(e+.5))===SURF_BIKE)e+=.5;
    return (o+e)/2;
  }
  return null;
}
function cyclistSegment(c){
  const cur=nodes.get(c.nodeKey),nxt=nodes.get(c.targetKey);
  if(!cur||!nxt)return false;
  const hx=nxt.x-cur.x,hz=nxt.z-cur.z,L=Math.hypot(hx,hz)||1,fx=hx/L,fz=hz/L,rx=-fz,rz=fx;
  let off=bikeLaneOffset((cur.x+nxt.x)/2,(cur.z+nxt.z)/2,rx,rz);
  c.onLane=off!==null;
  if(off===null)off=(nxt.lane||1.6)+1.1;
  c.toX=nxt.x+rx*off;c.toZ=nxt.z+rz*off;
  return true;
}
function spawnCyclist(minD=45){
  const pp=player.group.position;
  for(let t=0;t<40;t++){
    const n=nodeNear(pp.x,pp.z,200);if(!n||!n.neighbors.length)continue;
    const d=dist2d(n.x,n.z,pp.x,pp.z);if(d<minD||d>210)continue;
    const nb=nodes.get(choice(n.neighbors));if(!nb)continue;
    const hx=nb.x-n.x,hz=nb.z-n.z,L=Math.hypot(hx,hz)||1,rx=-hz/L,rz=hx/L;
    const off=bikeLaneOffset((n.x+nb.x)/2,(n.z+nb.z)/2,rx,rz);
    if(off===null)continue;
    const x=n.x+rx*off,z=n.z+rz*off;
    const bike=makeBicycle();
    const ch=makeCharacter({});
    if(!ch.real){scene.remove(ch.group);return;}
    ch.actions.idle.stop();ch.actions.sit.play();ch.current=ch.actions.sit;ch.want='sit';
    ch.group.position.set(0,BIKE.SEAT_Y,BIKE.SEAT_Z);
    bike.add(ch.group);
    bike.position.set(x,groundHeight(x,z,n.y+.5),z);
    bike.rotation.y=Math.atan2(hx,hz);
    scene.add(bike);
    const c={life:createLife(),group:bike,ch,nodeKey:nodeKey(n.x,n.z),targetKey:nodeKey(nb.x,nb.z),prevKey:null,v:0,vMax:rand(4.4,6.3),phase:rand(6),toX:x,toZ:z,down:0};
    cyclistSegment(c);
    cyclists.push(c);
    return c;
  }
  return null;
}
function removeCyclist(i){const c=cyclists[i];scene.remove(c.group);cyclists.splice(i,1);}
function maintainCyclists(dt){
  if(!RW.ready||!PEOPLE.ready||!nodeList.length)return;
  const pp=player.group.position;
  for(let i=cyclists.length-1;i>=0;i--)if(dist2d(cyclists[i].group.position.x,cyclists[i].group.position.z,pp.x,pp.z)>280)removeCyclist(i);
  if(cyclists.length<14&&Math.random()<dt*2&&cyclists.length+peds.filter(p=>p.bike||p.crashed).length<14)spawnCyclist();
}
function dismount(c,i,speed){
  const {x,y,z}=c.group.position;
  cyclists.splice(i,1);
  if(speed)scene.remove(c.group);
  c.ch.want='auto';
  const p=spawnPed(x,z,{y,rider:c.ch,life:c.life});
  if(speed){p.crashed=true;knockPed(p,false,speed);}
  else{
    p.bike=c;c.group.rotation.z=.14;
    if(c.life.mode==='panic')startPedFlee(p,c.life.notice.victim.group.position);
  }
}
function updateCyclists(dt){
  const pv=player.vehicle;
  for(let i=cyclists.length-1;i>=0;i--){
    const c=cyclists[i],pos=c.group.position;
    think(c,dt,pos.distanceTo(player.group.position),c.v/3);
    if(c.life.mode!=='walk'){dismount(c,i);continue;}
    const dx=c.toX-pos.x,dz=c.toZ-pos.z,d=Math.hypot(dx,dz);
    if(d<2.5){
      const n=nodes.get(c.targetKey);
      if(!n||!n.neighbors.length){removeCyclist(i);continue;}
      const opts=n.neighbors.filter(k=>k!==c.nodeKey);
      // liefst rechtdoor blijven op een fietspad
      let best=null,bs=-9;
      const hx=n.x-(nodes.get(c.nodeKey)?.x??pos.x),hz=n.z-(nodes.get(c.nodeKey)?.z??pos.z),hl=Math.hypot(hx,hz)||1;
      for(const k of (opts.length?opts:n.neighbors)){
        const m=nodes.get(k);if(!m)continue;
        const ml=Math.hypot(m.x-n.x,m.z-n.z)||1;
        const sc=((m.x-n.x)*hx+(m.z-n.z)*hz)/(ml*hl)+Math.random()*.8;
        if(sc>bs){bs=sc;best=k;}
      }
      c.prevKey=c.nodeKey;c.nodeKey=c.targetKey;c.targetKey=best||c.prevKey;
      cyclistSegment(c);
    }
    // obstakels vooruit: auto's, speler, trams
    const fx=Math.sin(c.group.rotation.y),fz=Math.cos(c.group.rotation.y);
    let vT=c.vMax;
    const ahead=(x,z,r)=>{const ax=x-pos.x,az=z-pos.z,f=ax*fx+az*fz,l=Math.abs(-ax*fz+az*fx);return f>0&&f<7&&l<r?f:99;};
    for(const v of vehicles){const f=ahead(v.group.position.x,v.group.position.z,v.wid/2+.7);if(f<99)vT=Math.min(vT,Math.max(0,(f-v.len/2-1)*1.2));}
    {const f=ahead(player.group.position.x,player.group.position.z,1);if(f<99)vT=Math.min(vT,Math.max(0,(f-1.5)*1.2));}
    for(const t of TRAMC){const f=ahead(t.x,t.z,1.6);if(f<99)vT=Math.min(vT,Math.max(0,(f-2)*1.2));}
    for(let j=0;j<cyclists.length;j++){if(j===i)continue;const o=cyclists[j].group.position;const f=ahead(o.x,o.z,.8);if(f<99)vT=Math.min(vT,Math.max(0,(f-2.2)*1.5));}
    c.v+=clamp(vT-c.v,-4*dt,1.4*dt);
    const ty=Math.atan2(dx,dz);
    c.group.rotation.y=angleLerp(c.group.rotation.y,ty,clamp(dt*3.2,0,1));
    const lean=clamp(angleDiff(c.group.rotation.y,ty)*c.v*.08,-.3,.3);
    c.group.rotation.z=lerp(c.group.rotation.z,-lean,clamp(dt*4,0,1));
    pos.x+=fx*c.v*dt;pos.z+=fz*c.v*dt;
    pos.y=lerp(pos.y,groundHeight(pos.x,pos.z,pos.y+.6),clamp(dt*10,0,1));
    // wielen en trappers
    const w=c.v*dt/BIKE.WHEEL_R;
    for(const wh of c.group.userData.bike.wheels)wh.rotation.x+=w;
    c.phase+=w*.55;
    c.group.userData.bike.crank.rotation.x=c.phase;
    // aangereden door de speler
    if(pv&&Math.abs(pv.speed)>4){
      const vx=pos.x-pv.group.position.x,vz=pos.z-pv.group.position.z;
      const f=vehicleForward(pv),a=vx*f.x+vz*f.z,l=Math.abs(-vx*f.z+vz*f.x);
      if(Math.abs(a)<pv.len/2+.4&&l<pv.wid/2+.45){
        dismount(c,i,Math.abs(pv.speed));
        c.ch.mixer.update(.016);
        AudioSys.crash(.5);addCrime(0,'fietser aangereden',true);
        if(Math.random()<.5)showSubtitle(choice(['Hé! Kijk uit, gek!','Mijn fiets!','Ik zat op het fietspad!']),1800);
        continue;
      }
    }
    // animatie alleen dichtbij
    const near=pos.distanceToSquared(camera.position)<75*75;
    c.group.visible=pos.distanceToSquared(camera.position)<200*200;
    if(near){c.ch.mixer.update(dt);poseCyclist(c.ch,c.phase);}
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
const INPUT={enabled:true};   // false tijdens editor-modus (src/editor)
addEventListener('keydown',e=>{
  if(!INPUT.enabled)return;
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();
  keys[e.code]=true;
  if(!G.started||G.paused&&e.code!=='Escape'&&e.code!=='KeyP')return;
  if(e.code==='Space'&&player.mode==='foot'&&!e.repeat)player.jumpQueued=true;
  if(e.code==='KeyF'&&!e.repeat)toggleVehicleAction();
  if(e.code==='KeyE'&&!e.repeat&&INPUT.enabled)interactAction();
  if(e.code==='KeyR'&&!e.repeat)cycleRadioStation();
  if(e.code==='KeyM'&&!e.repeat)toggleBigMap();
  if(e.code==='KeyH'&&!e.repeat)AudioSys.horn();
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
let camDrag=null;
// radiaal inventarismenu (TAB) met slow motion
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
renderer.domElement.addEventListener('pointerdown',e=>{
  if(!INPUT.enabled)return;
  camDrag={x:e.clientX,y:e.clientY,moved:0,t:performance.now(),id:e.pointerId};
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener('pointermove',e=>{
  if(!INPUT.enabled)return;
  if(!camDrag||e.pointerId!==camDrag.id)return;
  const dx=e.clientX-camDrag.x,dy=e.clientY-camDrag.y;
  camDrag.x=e.clientX;camDrag.y=e.clientY;
  camDrag.moved+=Math.abs(dx)+Math.abs(dy);
  CAM.yaw-=dx*.0052;
  CAM.pitch=clamp(CAM.pitch+dy*.004,-.35,1.2);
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
  if(!INPUT.enabled)return;
  CAM.targetDist=clamp(CAM.targetDist+Math.sign(e.deltaY)*.8,2.6,14);
},{passive:true});
addEventListener('resize',()=>{
  camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
});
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
/* ---- Performance Engine (src/engine/performance.js) ----
   ?gfx=low|medium|high|ultra forceert een profiel; ?adaptive=0 schakelt de automatische regeling uit (reproduceerbare tests). */
const IS_DEV_WORLD=!!new URLSearchParams(location.search).get('world')&&new URLSearchParams(location.search).get('world')!=='legacy';
const BASE_PIXEL_RATIO=Math.min(devicePixelRatio,innerWidth<820?1.5:2);
const PERF={viewScale:1,pedLimit:99,dynamicRes:1};
const gfxParam=new URLSearchParams(location.search).get('gfx');
const perf=new PerformanceController({
  profile:PROFILES[gfxParam]?gfxParam:detectProfile({mobile:matchMedia('(pointer:coarse)').matches||innerWidth<820,cores:navigator.hardwareConcurrency||4,memoryGB:navigator.deviceMemory||4,width:innerWidth,
    gpu:(()=>{try{const e=renderer.getContext().getExtension('WEBGL_debug_renderer_info');return e?renderer.getContext().getParameter(e.UNMASKED_RENDERER_WEBGL):'';}catch{return '';}})()}),
  targetFps:(matchMedia('(pointer:coarse)').matches||innerWidth<820)?30:60,
  onChange:applyPerf
});
function applyPerf(s){
  const pr=Math.max(.5,Math.min(BASE_PIXEL_RATIO,s.pixelRatioMax)*s.resolutionScale);
  if(Math.abs(renderer.getPixelRatio()-pr)>.01){renderer.setPixelRatio(pr);renderer.setSize(innerWidth,innerHeight);}
  sunLight.castShadow=s.shadowOn;
  if(s.shadowOn&&sunLight.shadow.mapSize.x!==s.shadowSize){sunLight.shadow.mapSize.set(s.shadowSize,s.shadowSize);if(sunLight.shadow.map){sunLight.shadow.map.dispose();sunLight.shadow.map=null;}}
  PERF.viewScale=s.viewDistance/330*s.viewScale;PERF.pedLimit=IS_DEV_WORLD?0:s.pedLimit;trafficTarget=IS_DEV_WORLD?0:s.trafficTarget;
}
applyPerf(perf.state);

const CAM_OVERRIDE={active:false,position:new THREE.Vector3(),target:new THREE.Vector3(),fov:56};
const LIGHT={scale:1,timeFrozen:false};
function updateCamera(dt,t){
  if(CAM_OVERRIDE.active){   // AI-API / visuele tests: vaste camera (rc.camera.setPosition)
    camera.position.copy(CAM_OVERRIDE.position);camera.lookAt(CAM_OVERRIDE.target);
    if(Math.abs(camera.fov-CAM_OVERRIDE.fov)>.01){camera.fov=CAM_OVERRIDE.fov;camera.updateProjectionMatrix();}
    skyDome.position.copy(camera.position);return;
  }
  if(G.debugCam){camera.position.set(...G.debugCam.cam);camera.lookAt(...G.debugCam.look);if(camera.fov!==(G.debugCam.fov||60)){camera.fov=G.debugCam.fov||60;camera.updateProjectionMatrix();}skyDome.position.copy(camera.position);return;}
  if(!G.started){
    // titelbeeld: langzame vlucht over de Maas met de Erasmusbrug en de Kop van Zuid
    const a=-.42+Math.sin(t*.03)*.16;
    camera.position.set(40+Math.cos(a)*430,58+Math.sin(t*.05)*5,20+Math.sin(a)*430);
    camera.lookAt(-10,22,40);
    if(camera.fov!==55){camera.fov=55;camera.updateProjectionMatrix();}
    skyDome.position.copy(camera.position);
    return;
  }
  // automatisch achter de auto schuiven
  if(player.mode==='car'&&player.vehicle&&CAM.autoT>0)CAM.autoT-=dt;
  if(player.mode==='car'&&player.vehicle&&CAM.autoT<=0&&Math.abs(player.vehicle.speed)>1){
    const desired=player.vehicle.yaw+Math.PI;
    CAM.yaw=angleLerp(CAM.yaw,desired,clamp(dt*2.4,0,1));
  }
  // afstand: te voet dichtbij (GTA V), in de auto afhankelijk van de lengte en snelheid
  const vlen=player.mode==='car'?player.vehicle.len:0;
  let wantDist=player.mode==='car'?vlen*1.05+1.6+Math.abs(player.vehicle.speed)*.07:CAM.targetDist;
  if(player.mode==='car')CAM.dist=lerp(CAM.dist,wantDist,clamp(dt*3,0,1));
  else CAM.dist=lerp(CAM.dist,CAM.targetDist,clamp(dt*6,0,1));
  const focus=player.group.position.clone();
  focus.y+=player.mode==='car'?1.25+vlen*.08:1.52+Math.max(0,CAM.dist-4)*.06;
  if(player.mode==='car'){
    const v=player.vehicle,f=vehicleForward(v);
    focus.addScaledVector(f,clamp(v.speed*.12,0,3));
  }else{
    // schouder-offset: personage iets links van het beeldmidden
    const sh=.42*clamp(CAM.dist/4.2,.4,1.3);
    focus.x+=Math.cos(CAM.yaw)*sh;focus.z-=Math.sin(CAM.yaw)*sh;
  }
  if(!CAM.init){CAM.targetPos.copy(focus);CAM.init=true;}
  // kritisch gedempte volgbeweging (framerate-onafhankelijk)
  CAM.targetPos.lerp(focus,1-Math.exp(-dt*(player.mode==='car'?11:14)));
  const cp=Math.cos(CAM.pitch),sp=Math.sin(CAM.pitch);
  let dist=CAM.dist;
  const off=new THREE.Vector3(Math.sin(CAM.yaw)*cp,sp,Math.cos(CAM.yaw)*cp);
  let camPos=CAM.targetPos.clone().addScaledVector(off,dist);
  // voorkom door gebouwen/muren camereren: inkorten als het pad een collider kruist
  {
    // botsing met echte panden (dakhoogte-raster) + losse obstakels
    let limit=Math.min((RW.ready?RW.clipRay(CAM.targetPos,off,dist):dist),followDistance({...CAM,clearance:undefined},off,colliders,1));
    const old=CAM.clearance??limit;
    const desired=limit<dist?limit*.92:limit;
    CAM.clearance=Math.min(limit,old+(desired-old)*(1-Math.exp(-dt*(old>desired?18:3.5))));
    dist=Math.max(player.mode==='car'?1.8:.9,CAM.clearance);
    camPos.copy(CAM.targetPos).addScaledVector(off,dist);
  }
  const minY=groundHeight(camPos.x,camPos.z,camPos.y)+.35;
  if(camPos.y<minY)camPos.y=minY;
  if(player.mode==='foot')camPos.y+=Math.max(0,3-dist)*.42;
  camera.position.copy(camPos);
  if(CAM.shake>0){
    camera.position.x+=rand(-1,1)*CAM.shake*.35;
    camera.position.y+=rand(-1,1)*CAM.shake*.28;
    camera.position.z+=rand(-1,1)*CAM.shake*.35;
    CAM.shake=Math.max(0,CAM.shake-dt*2.2);
  }
  const ahead=player.mode==='foot'?Math.max(0,2.4-dist)*.22:0;
  camera.lookAt(CAM.targetPos.x-off.x*ahead,CAM.targetPos.y+.25-ahead*.55,CAM.targetPos.z-off.z*ahead);
  const targetFov=player.mode==='car'&&player.vehicle?58+clamp(Math.abs(player.vehicle.speed)/player.vehicle.maxSpeed,0,1)*12:55;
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
  clampToWorld(pos,5);
  if(player.baseY===undefined)player.baseY=groundHeight(pos.x,pos.z,pos.y);
  if(inWater(pos.x,pos.z,player.baseY+.3)&&player.jumpY<1.2){
    pos.x=player.lastPos.x;pos.z=player.lastPos.z;
  }
  // niet tegen kademuren/hoogteverschillen > 1 m op lopen
  {const gNew=groundHeight(pos.x,pos.z,player.baseY+.3);
   if(gNew-player.baseY>1+player.jumpY){pos.x=player.lastPos.x;pos.z=player.lastPos.z;}
   else player.baseY=gNew>player.baseY?lerp(player.baseY,gNew,clamp(dt*18,0,1)):Math.max(gNew,player.baseY-dt*9);}
  collideVehiclesWithPoint(pos,.6,true);
  if(pushFromTrams(pos,.45)){
    // door een rijdende tram geraakt
    const near=TRAMC.find(c=>Math.hypot(c.x-pos.x,c.z-pos.z)<c.r+.7);
    if(near&&near.tram.v>4&&G.elapsed-player.lastHurt>.6){damagePlayer(8+near.tram.v*1.2);AudioSys.crash(.7);}
  }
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
  pos.y=.116+player.baseY+player.jumpY+Math.abs(Math.sin(player.walkPhase))*.05*(player.speedNow>0?1:0);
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
    if(!inWater(x,z,v.group.position.y+.5)&&!pointInAnyCollider(x,z,.7)){placed={x,z};break;}
    if(!placed)placed={x,z};
  }
  player.baseY=groundHeight(placed.x,placed.z,v.group.position.y+.5);
  player.group.position.set(placed.x,player.baseY+.116,placed.z);
  player.yaw=v.yaw;
  player.mode='foot';player.group.visible=true;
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
  if(G.debugDrive)updateTraffic(v,dt); // testhaak: autopiloot over het wegennet
  else updateVehiclePhysics(v,dt,controls,true);
  // uitlaat/rook bij een versleten motor
  if(stateOf(v).engine.health<40&&v.smokeT<=0){v.smokeT=.2;spawnSmoke(v.group.position.clone().add(new THREE.Vector3(0,.6,0)),.7);}
  // speler meenemen in de stoel (verborgen: het realistische model past niet onder elk dak)
  player.group.visible=false;
  const f=vehicleForward(v),r=vehicleRight(v);
  const cabZ=v.group.userData.parts.cabZ||0;
  const sx=v.group.position.x-r.x*.45+f.x*cabZ;
  const sz=v.group.position.z-r.z*.45+f.z*cabZ;
  player.lastPos.copy(player.group.position);
  player.group.position.set(sx,v.group.position.y+.08,sz);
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
    const tmp={x:cx,z:cz,y:pos.y};
    if(pushFromTrams(tmp,v.wid/2+.1)){hitWall=true;pos.x+=tmp.x-cx;pos.z+=tmp.z-cz;tmp.x=pos.x+f.x*s*(v.len/2-.9);tmp.z=pos.z+f.z*s*(v.len/2-.9);}
    if(collideCircle(tmp,v.wid/2+.12)){
      hitWall=true;
      pos.x+=tmp.x-cx;pos.z+=tmp.z-cz;
    }
  }
  clampToWorld(pos,6);
  if(inWater(pos.x,pos.z,pos.y)){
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
    damageVehicleParts(v,impact,isPlayerDriven);   // schade per onderdeel (deur/klep/ruit/motor)
    if(v.health<=0&&!v.wrecked)wreckVehicle(v);
  }
  // hoogte + helling
  const gh=groundHeight(pos.x,pos.z,pos.y);
  // stoepranden (12 cm) en hellingen volgen; vallen gaat sneller dan stijgen
  pos.y=gh>pos.y?lerp(pos.y,gh,clamp(dt*16,0,1)):Math.max(gh,pos.y-dt*9);
  const fA={x:pos.x+f.x*v.len*.5,z:pos.z+f.z*v.len*.5},fB={x:pos.x-f.x*v.len*.5,z:pos.z-f.z*v.len*.5};
  const slope=Math.atan2(groundHeight(fA.x,fA.z,pos.y)-groundHeight(fB.x,fB.z,pos.y),v.len);
  g.rotation.order='YXZ';
  g.rotation.y=v.yaw;
  g.rotation.x=lerp(g.rotation.x,-slope*.9,clamp(dt*8,0,1));
  // wielen
  const parts=v.group.userData.parts;
  const wheelR=parts.wheelR||.33;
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
  const tp=laneOffsetPoint(nxt,hv);
  const st=steerTowards(v,tp.x,tp.z,dt);
  if(st.dist<4)chooseNextNode(v);
  const look=v.type==='truck'||v.type==='bus'?14:11;
  const blocker=obstacleAhead(v,look);
  // stadsverkeer: 50 km/h binnen de bebouwde kom, bruggen/hoofdwegen iets harder
  const cruise=Math.min(v.maxSpeed,(cur.lane<1.5?11.5:13.5)*(v.cruiseK||(v.cruiseK=rand(.88,1.08))));
  let desired=cruise*(Math.abs(st.diff)>1.1?.32:Math.abs(st.diff)>.45?.6:1);
  // verkeerslicht bij de volgende knoop
  if(nxt.signal){
    const dToJ=dist2d(pos.x,pos.z,nxt.x,nxt.z),state=signalState(hv.x,hv.z);
    if(state!==2&&dToJ>8&&dToJ<30){
      const stopD=dToJ-10;
      if(state===0||stopD>Math.abs(v.speed)*1.2)desired=Math.min(desired,Math.max(0,stopD*.55));
      if(stopD<1.2)desired=0;
      v.atLight=true;
    }else v.atLight=false;
  }else v.atLight=false;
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
  if(Math.abs(v.speed)<.5&&desired>2&&!blocker&&!v.atLight){
    v.stuckT+=dt;
    if(v.stuckT>1.7){v.reverseT=.8;v.reverseSteer=Math.random()<.5?-0.9:0.9;v.stuckT=0;}
  }else v.stuckT=Math.max(0,v.stuckT-dt*2);
  if(v.stuckT>7){
    // laatste redmiddel: naar het dichtstbijzijnde knooppunt verplaatsen
    const n=nearestNode(pos.x,pos.z);
    if(n){pos.set(n.x,groundHeight(n.x,n.z,n.y),n.z);v.node=nodeKey(n.x,n.z);v.targetNode=choice(n.neighbors);v.speed=0;v.stuckT=0;}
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
    const f=vehicleForward(v);
    for(const ped of peds){
      if(vehicleContact(v,ped.group.position,f)){
        if(ped.state==='down')continue;
        knockPed(ped,false,Math.abs(v.speed));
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
// Dagcyclus: kleuren zijn bewust gedempt (Hollandse lucht, geen oververzadiging).
// tint = vermenigvuldiging van de HDRI-foto, fog = nevelkleur aan de horizon
const dayStops=[
  {h:0,  tint:0x2a3550,fog:0x10151f,sun:0x8899cc,sunI:.10,hemi:.2,env:.14,fogNear:60, fogFar:900, night:1},
  {h:5,  tint:0x2a3550,fog:0x141a28,sun:0x8899cc,sunI:.10,hemi:.2,env:.14,fogNear:60, fogFar:900, night:1},
  {h:6.3,tint:0xd9a58a,fog:0xb79b90,sun:0xffa66a,sunI:1.1,hemi:.25,env:.45,fogNear:120,fogFar:1500,night:.1},
  {h:8,  tint:0xf2ede6,fog:0xc2ccd4,sun:0xfff0dc,sunI:2.3,hemi:.34,env:.85,fogNear:200,fogFar:2300,night:0},
  {h:12, tint:0xffffff,fog:0xc7d1da,sun:0xfff6ea,sunI:2.7,hemi:.36,env:1.0,fogNear:240,fogFar:2500,night:0},
  {h:16, tint:0xfffaf2,fog:0xc8d0d6,sun:0xfff0dc,sunI:2.6,hemi:.36,env:.95,fogNear:240,fogFar:2500,night:0},
  {h:18.3,tint:0xf4d2b0,fog:0xd2b8a4,sun:0xffb070,sunI:1.9,hemi:.3,env:.7,fogNear:180,fogFar:2000,night:0},
  {h:19.6,tint:0xb3807a,fog:0x8a6a6e,sun:0xff8550,sunI:.8,hemi:.2,env:.35,fogNear:120,fogFar:1500,night:.25},
  {h:20.6,tint:0x404a6a,fog:0x262b3c,sun:0x8899cc,sunI:.15,hemi:.2,env:.16,fogNear:80, fogFar:1000,night:.85},
  {h:24, tint:0x2a3550,fog:0x10151f,sun:0x8899cc,sunI:.10,hemi:.2,env:.14,fogNear:60, fogFar:900, night:1},
];
const _c1=new THREE.Color(),_c2=new THREE.Color(),_c3=new THREE.Color();
function stopColor(a,b,key,t,out){out.setHex(a[key]);_c3.setHex(b[key]);out.lerp(_c3,t);return out;}
let nightFactor=0,envSet=false;
const HDRI_SUN_AZ=.628; // azimut van de zon in de HDRI-foto (gemeten)
function updateDayCycle(dt){
  if(G.started&&!LIGHT.timeFrozen)G.timeMinutes=(G.timeMinutes+dt*2)%(24*60); // 1 echte seconde = 2 spelminuten
  if(!envSet&&RW.envMap){scene.environment=RW.envMap;skyMat.uniforms.map.value=RW.skyTexture;envSet=true;}
  skyDome.visible=!!skyMat.uniforms.map.value;
  const h=G.timeMinutes/60;
  let a=dayStops[0],b=dayStops[dayStops.length-1];
  for(let i=0;i<dayStops.length-1;i++)if(h>=dayStops[i].h&&h<=dayStops[i+1].h){a=dayStops[i];b=dayStops[i+1];break;}
  const t=(h-a.h)/Math.max(.001,b.h-a.h);
  stopColor(a,b,'tint',t,skyMat.uniforms.tint.value);
  stopColor(a,b,'fog',t,scene.fog.color);
  skyMat.uniforms.haze.value.copy(scene.fog.color);
  _c1.setHex(a.sun);_c2.setHex(b.sun);sunLight.color.lerpColors(_c1,_c2,t);
  sunLight.intensity=lerp(a.sunI,b.sunI,t)*LIGHT.scale;
  hemi.intensity=lerp(a.hemi,b.hemi,t);
  scene.fog.near=lerp(a.fogNear,b.fogNear,t);scene.fog.far=lerp(a.fogFar,b.fogFar,t)*PERF.viewScale;
  const envI=lerp(a.env,b.env,t);
  if(Math.abs(envI-(scene.userData.envI??-1))>.01){
    scene.userData.envI=envI;
    scene.traverse(o=>{const m=o.material;if(!m)return;for(const mm of Array.isArray(m)?m:[m]){if('envMapIntensity' in mm){if(mm.userData.envBase===undefined)mm.userData.envBase=mm.envMapIntensity;mm.envMapIntensity=mm.userData.envBase*envI;}}});
  }
  skyMat.uniforms.night.value=lerp(a.night,b.night,t);
  // zonnebaan (06:00–20:00), maximale hoogte ~55° (Rotterdam, zomer)
  const focus=G.started?player.group.position:camera.position;
  const prog=clamp((h-6)/14,0,1);
  const elev=Math.sin(prog*Math.PI)*.96;
  const th=Math.PI*prog; // oost (+x) → zuid (+z) → west (-x)
  const sunDir=new THREE.Vector3(Math.cos(th)*Math.cos(elev),Math.sin(elev)+.04,Math.sin(th)*Math.cos(elev)).normalize();
  const isDay=h>5.9&&h<20.1;
  const lightPos=focus.clone().addScaledVector(sunDir,520);
  sunLight.position.copy(lightPos);
  sunLight.target.position.set(focus.x,focus.y,focus.z);
  sunLight.target.updateMatrixWorld();
  sunSprite.position.copy(focus).addScaledVector(sunDir,3000);
  sunSprite.material.opacity=0;
  skyMat.uniforms.rot.value=HDRI_SUN_AZ-Math.atan2(sunDir.z,sunDir.x);
  // maan
  const mprog=clamp(((h+24-19.5)%24)/10,0,1);
  const moonDir=new THREE.Vector3(Math.cos(mprog*Math.PI)*.8,Math.sin(mprog*Math.PI)*.9+.15,.35).normalize();
  moonSprite.position.copy(focus).addScaledVector(moonDir,3000);
  moonSprite.scale.set(160,160,1);
  const isNight=h<5.8||h>20.2;
  moonSprite.material.opacity=isNight?.9:0;
  skyMat.uniforms.sunDir.value.copy(isDay?sunDir:moonDir);
  skyMat.uniforms.sunCol.value.setHex(isDay?0xfff1d6:0x9fb4e6).multiplyScalar(isDay?1:.25);
  if(!isDay){
    sunLight.position.copy(focus).addScaledVector(moonDir,520);
    sunLight.color.setHex(0x8fa8dd);
    sunLight.intensity=.22;
  }
  nightFactor=clamp(lerp(a.night,b.night,t)*1.15,0,1);
  if(scene.userData.starMat)scene.userData.starMat.opacity=nightFactor*.9;
  updateDeckNight(nightFactor);
  setTramNight(nightFactor);
  setBikeNight(nightFactor);
  setEmcNight(nightFactor);
  if(RW.setFacadeGlow)RW.setFacadeGlow(.1+.32*(1-nightFactor)*clamp(sunLight.intensity/2.6,.4,1));
  for(const v of vehicles){
    const parts=v.group.userData.parts;
    if(parts.headMat)parts.headMat.emissiveIntensity=.3+nightFactor*2.6;
  }
  // gedeelde koplampbundel volgt de wagen van de speler
  if(player.mode==='car'&&player.vehicle){
    const v=player.vehicle,vp=v.group.position;
    const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw);
    headSpot.position.set(vp.x+fx*(v.len/2),vp.y+1,vp.z+fz*(v.len/2));
    headSpot.target.position.set(vp.x+fx*(v.len/2+16),vp.y+.4,vp.z+fz*(v.len/2+16));
    headSpot.intensity=nightFactor*260;
  }else headSpot.intensity=0;
}
function updateAmbient(dt,t){}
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
  {type:'delivery',name:'01 • MARKTHAL-KOERIER',reward:250,pickup:'markthal',dropoff:'witteHuis',dropoffName:'Ome Henk bij het Witte Huis',
   desc:'Haal het pakketje op bij de Markthal.',who:'SANNE',
   intro:'Rico, haal het pakketje op bij de Markthal. Ome Henk wacht bij het Witte Huis.'},
  {type:'delivery',name:'02 • SPOEDKLUS',reward:450,pickup:'garage',dropoff:'hospital',dropoffName:'het Erasmus MC',time:120,who:'BAAS VAN DER MEER',
   desc:'Stap in een auto en bezorg de medische zending bij het Erasmus MC. Voor de klok!',
   intro:'Van de Kop van Zuid over de Erasmusbrug naar het Erasmus MC. Gas erop, maar vermijd de politie.'},
  {type:'race',name:'03 • ERASMUSBRUG SPRINT',reward:700,time:150,who:'RICO',
   desc:'Volg de blauwe checkpoints: over de Erasmusbrug, langs de Kop van Zuid, over de Willemsbrug en terug naar de Boompjes!',
   intro:'De bruggen roepen! Pak de checkpoints in volgorde. Eerst als de bliksem, boetes komen later.'},
  {type:'steal',name:'04 • DE PINK LADY',reward:1000,dropoff:'garage',who:'SANNE',
   desc:'Jat de opvallende roze sportwagen bij de Euromast en lever hem af bij Garage Van der Meer op de Kop van Zuid.',
   intro:'Er staat een peperdure roze sportwagen te glimmen bij de Euromast. Rij hem naar de garage op de Kop van Zuid. Stil hè?'},
  {type:'escape',name:'05 • WEGWEZEN!',reward:800,who:'DISPATCH',
   desc:'De politie heeft het op je gemunt. Blijf uit hun zicht tot de sterren verdwijnen.',
   intro:'Ze hebben je gezien, Rico. Rij als een gek weg en verstop je tot ze afhaken.'},
  {type:'race',name:'06 • RONDJE CENTRUM',reward:1200,time:200,who:'RICO',
   desc:'Coolsingel, Centraal, Westblaak, Boompjes en Blaak. Volg de checkpoints!',
   intro:'Het hele centrum als racebaan. Trams, fietsers en jij. Laat zien wat je kan.'},
];
// checkpoints: [lat, lon, straatnaam]
const RACE1_DEF=[[51.9112,4.4836,'Boompjes'],[51.9086,4.4857,'Erasmusbrug'],[51.9064,4.4885,'Wilhelminakade'],[51.9068,4.4950,null],[51.9120,4.5010,'Willemsbrug'],[51.9165,4.4960,'Willemsbrug'],[51.9145,4.4905,'Boompjes'],[51.9112,4.4836,'Boompjes']];
const RACE2_DEF=[[51.9205,4.4795,'Coolsingel'],[51.9232,4.4785,'Coolsingel'],[51.9230,4.4710,'Weena'],[51.9175,4.4690,'Westblaak'],[51.9160,4.4760,'Westblaak'],[51.9140,4.4805,'Schiedamsedijk'],[51.9125,4.4860,'Boompjes'],[51.9180,4.4870,'Blaak'],[51.9205,4.4795,'Coolsingel']];
let RACE1=[],RACE2=[];
let DELIVERY_SPOTS=[];
function resolveMissions(){
  for(const m of MAIN_MISSIONS){
    if(typeof m.pickup==='string'){m.pickupName=m.pickupName||LOC[m.pickup].name;m.pickup=P(m.pickup);}
    if(typeof m.dropoff==='string'){m.dropoffName=m.dropoffName||LOC[m.dropoff].name;m.dropoff=P(m.dropoff);}
  }
  RACE1=RACE1_DEF.map(([a,b,h])=>{const p=roadPt(a,b,h);return [p.x,p.z];});
  RACE2=RACE2_DEF.map(([a,b,h])=>{const p=roadPt(a,b,h);return [p.x,p.z];});
  DELIVERY_SPOTS=['markthal','kubus','witteHuis','hny','deRotterdam','euromast','centraal','stadhuis','blaak','maritiem','noordereiland','willemsplein','garage','hospital']
    .map(k=>({n:LOC[k].name,p:P(k)}));
}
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
  const e=LOC.euromast,slots=parkSlotsNear(e.x,e.z,160).filter(([,i])=>!parkedUsed.has(i));
  let x=e.road.x,z=e.road.z,yaw=e.yaw,y=e.road.y;
  if(slots.length){const sl=RW.parking[slots[0][1]];[x,z,yaw,y]=sl;parkedUsed.add(slots[0][1]);}
  const v=spawnVehicle('sports',x,z,yaw,'mission',0xff2e88,false,y);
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
      const rr=player.mode==='car'?8:2.2;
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
      const rr=player.mode==='car'?8:2.6;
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
        setObjective(def.name,'Wegwezen! Breng de Pink Lady naar Garage Van der Meer op de Kop van Zuid.');
        showSubtitle('Hij is van jou! Nu rustig naar de garage, geen schrammen.',2400,'SANNE');
      }
    }else if(mission.stage==='deliver'){
      const d=dist2d(pp.x,pp.z,def.dropoff[0],def.dropoff[1]);
      if(player.vehicle&&mission.vehicle&&player.vehicle===mission.vehicle&&d<9){
        completeMission();
      }else if(d<6&&player.vehicle!==mission.vehicle){
        mission.remindT=(mission.remindT||0)-dt;
        if(mission.remindT<=0){mission.remindT=5;showSubtitle('Eerst de Pink Lady ophalen — hij staat bij de Euromast!',2200,'SANNE');}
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
function LOC_Y(x,z){for(const l of Object.values(LOC))if(dist2d(l.x,l.z,x,z)<1)return l.y;return groundHeight(x,z);}
function teleportPlayer(x,z,yaw){
  if(player.vehicle){player.vehicle.driver='parked';player.vehicle.speed=0;player.vehicle=null;}
  player.mode='foot';player.group.visible=true;
  player.baseY=groundHeight(x,z,LOC_Y(x,z)+.5);
  player.group.position.set(x,player.baseY+.116,z);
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
  if(player.vehicle){player.vehicle.driver='parked';player.vehicle.speed=0;player.vehicle=null;player.mode='foot';player.group.visible=true;}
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
      teleportPlayer(LOC.police.x,LOC.police.z,LOC.police.yaw);
      showSubtitle(`Borg betaald: -$${fine}. De agenten lachen je uit.`,2800,'AGENT');
    }else{
      teleportPlayer(LOC.hospital.x,LOC.hospital.z,LOC.hospital.yaw);
      showSubtitle(`Je wordt wakker in het Erasmus MC. Kosten: -$${fine}.`,2800,'VERPLEEGSTER');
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
  if(!INPUT.enabled||!G.started||G.paused||G.dead||e.repeat)return;
  if(e.code==='KeyG')talkTo('greet');
  else if(e.code==='KeyT')talkTo('flirt');
  else if(e.code==='KeyV')talkTo('insult');
});
function copsNearCount(d=45){
  const pp=player.group.position;let n=policeNear(d);
  for(const ped of peds)if(ped.isCop&&dist2d(ped.group.position.x,ped.group.position.z,pp.x,pp.z)<d)n++;
  return n;
}

/* ================= NPC-GEBRUIK VAN VOERTUIGEN ================= */
// NPC's gebruiken dezelfde regels en functies als de speler: deuren/laadruimte, inladen, pakken en
// (politie) doorzoeken. Een NPC loopt kort naar de deur of klep, doet een handbeweging, handelt en
// sluit af. De zoektijd is dezelfde als voor de speler (SEARCH_MODES), maar verloopt in één keer in
// plaats van met een animatie: het resultaat telt in het misdaadsysteem.
const npcJobs=[];
function partStandPoint(v,kind){
  const f=vehicleForward(v),r=vehicleRight(v),p=v.group.position;
  let x,z;
  if(kind==='trunk'){x=p.x-f.x*(v.len/2+.75);z=p.z-f.z*(v.len/2+.75);}
  else if(kind==='hood'){x=p.x+f.x*(v.len/2+.7);z=p.z+f.z*(v.len/2+.7);}
  else{x=p.x+r.x*(v.wid/2+.95)+f.x*.4;z=p.z+r.z*(v.wid/2+.95)+f.z*.4;}
  if(inWater(x,z)||pointInAnyCollider(x,z,.3)){x=p.x-r.x*(v.wid/2+.95)-f.x*.4;z=p.z-r.z*(v.wid/2+.95)-f.z*.4;}
  return {x,z};
}
function startNpcJob(ped,v,kind,opts={}){
  if(!ped||ped.state==='down'||ped.frozen||!v)return null;
  if(npcJobs.some(j=>j.ped===ped&&!j.done))return null;
  const st=stateOf(v);
  const slots=['trunk','cargo','passenger','rear'].filter(id=>st.slot(id));
  if(!slots.length)return null;
  const slotId=opts.slotId&&st.slot(opts.slotId)?opts.slotId:st.slot('trunk')?'trunk':slots[0];
  const dest=partStandPoint(v,slotId==='passenger'||slotId==='rear'?'door':'trunk');
  const job={ped,v,kind,slotId,t:0,phase:'walk',dest,done:false,speed:opts.speed||1.45};
  npcJobs.push(job);
  ped.pauseT=0;ped.npcJob=job;
  return job;
}
function npcHandling(ped,on){
  if(!ped.ch)return;
  if(ped.ch.real){ped.ch.speed=on?0:(ped.ch.speed||0);if(on)playGesture(ped.ch,'wave');return;}
  if(on){ped.ch.armR.rotation.x=-1.2;ped.ch.elbowR.rotation.x=-.9;}
}
function updateNpcJobs(dt){
  for(let i=npcJobs.length-1;i>=0;i--){
    const j=npcJobs[i],ped=j.ped;
    if(j.done||!ped||ped.retired||!vehicles.includes(j.v)){if(ped)ped.npcJob=null;npcJobs.splice(i,1);continue;}
    const pos=ped.group.position,st=stateOf(j.v);
    j.t+=dt;
    if(j.phase==='walk'){
      const dx=j.dest.x-pos.x,dz=j.dest.z-pos.z,d=Math.hypot(dx,dz);
      if(d>.55&&j.t<20){
        const step=j.speed*dt;
        pos.x+=dx/d*Math.min(step,d);pos.z+=dz/d*Math.min(step,d);
        pos.y=.116+groundHeight(pos.x,pos.z);
        ped.yaw=Math.atan2(dx,dz);ped.group.rotation.y=ped.yaw;
        ped.phase+=dt*j.speed*2.4;
        if(ped.ch?.real)ped.ch.speed=j.speed;else if(ped.ch)animateWalk(ped.ch,ped.phase,.9);
        continue;
      }
      j.phase='act';j.t=0;npcHandling(ped,true);continue;
    }
    if(j.phase==='act'){
      const own=st.owner==='player';
      if(j.kind==='load'){
        const open=st.isOpen('trunk');
        if(st.isLocked('trunk')&&!own){npcHandling(ped,false);j.phase='done';continue;}
        if(!open)st.openPart('trunk');
        // de boodschappen/koffer van de NPC gaat in de kofferbak
        const bag=ped.life?.bag;
        const item=(j.slotId==='cargo'&&Math.random()<.25)?'suitcaseLarge':(bag&&bag.get(0)?.quantity>0?'shopping1':(Math.random()<.45?'suitcase':'shopping2'));
        st.add(j.slotId,item,1,{});
        if(bag){const food=bag.get(0);if(food&&food.quantity>0)food.quantity=0;}
        AudioSys.pickup();
        if(!open)st.closePart('trunk');
        if(st.dirty)G.saveDirty=true;
      }else{
        // pakken: een voorwerp uit de kofferbak of van de stoel, alleen als de bak open is
        const slot=st.slot(j.slotId);
        const open=slot&&Object.values(st.parts).some(p=>p.open);
        if(!slot||(!open&&st.isLocked('trunk'))){npcHandling(ped,false);j.phase='done';continue;}
        const list=slot.entries.filter(e=>!e.hidden);
        if(list.length){
          const pick=list[Math.floor(Math.random()*list.length)];
          st.take(pick.uid,1);
          const bag=ped.life?.bag;
          if(bag){const free=bag.slots.findIndex(s=>s);if(free>=0)bag.slots[free].quantity++;} 
          AudioSys.pickup();
        }
        if(st.dirty)G.saveDirty=true;
      }
      if(ped.isCop&&j.kind!=='load'){
        // politiedoorzoeking binnen het fictieve systeem
        const chk=canSearch('search',{skill:.35,consent:true,access:true,searchedLevel:st.searched?.level||0});
        if(chk.ok){
          const job=startJob('search',{skill:.35});
          const steps=Math.ceil(SEARCH_MODES.search.duration/0.2);
          for(let k=0;k<steps;k++){const ev=searchTick(job,st,.2,Math.random);if(!ev.foundList)void 0;}
          const illegal=(job.found||[]).length;
          for(const uid of job.found){
            const e=st.findEntry(uid)?.entry;
            if(e&&itemDef(e.id).legal==='illegal')showSubtitle('Agent: "Dit mag niet mee. Ik schrijf proces-verbaal op."',2400,'AGENT');
          }
          st.searched.level=Math.max(st.searched?.level||0,job.level||0);void illegal;
          if(own)addCrime(20,'contraband in je auto',true);
        }
      }
      j.phase='close';j.t=0;continue;
    }
    if(j.phase==='close'&&j.t>.5){npcHandling(ped,false);j.phase='done';}
    if(j.phase==='done'&&j.t>1.2){j.done=true;ped.npcJob=null;ped.pauseT=.2;}
  }
}
// Op vaste momenten kiest een gewone voetganger bij een geparkeerde auto om te laden of te pakken;
// een agent naast een geparkeerde wagen doet soms een inspectie. Maximaal 2 tegelijk (performance).
let npcSpawnT=8;
function maintainNpcJobs(dt){
  npcSpawnT-=dt;
  if(npcSpawnT>0)return;
  npcSpawnT=6.5;
  const active=npcJobs.filter(j=>!j.done).length;
  if(active>=2||!G.started)return;
  const pp=player.group.position;
  const near=vehicles.filter(v=>v.driver==='parked'&&v!==player.vehicle&&dist2d(v.group.position.x,v.group.position.z,pp.x,pp.z)<55);
  if(!near.length)return;
  const v=near[Math.floor(Math.random()*near.length)];
  // de dichtstbijzijnde vrij rondlopende voetganger bij deze auto
  let best=null,bd=22;
  for(const ped of peds){
    if(ped.state!=='walk'||ped.npcJob||ped.frozen||ped.bike||ped.crashed)continue;
    const d=dist2d(ped.group.position.x,ped.group.position.z,v.group.position.x,v.group.position.z);
    if(d<bd){bd=d;best=ped;}
  }
  if(!best)return;
  if(best.isCop)startNpcJob(best,v,'pick',{speed:1.5});
  else if(Math.random()<.55)startNpcJob(best,v,'load',{speed:1.5});
  else startNpcJob(best,v,'pick',{speed:1.5});
}

/* ================= VOERTUIGMENU & PANELEN ================= */
// Het menu en de panelen zijn losse scripts (src/game/vehicle-menu.js, vehicle-screens.js): hier alleen
// de inhoud: welke acties nu kunnen en wat ze doen. Alles is ook met window.rcVehicles bereikbaar.
const VMENU=window.rcVehicleMenu, VPANEL=window.rcVehiclePanels;
function sheetOpen(){return !!(window.rcVehiclePanels&&window.rcVehiclePanels.open);}
function menuOpen(){return !!(window.rcVehicleMenu&&window.rcVehicleMenu.open);}
VMENU.onChange=on=>{ if(!on)setTimeout(()=>{ if(!VMENU.open)G.vehicleUI=false; },0); else G.vehicleUI=true; };
window.addEventListener("error",e=>console.error("runtime:",e.message,e.filename+":"+e.lineno));
window.addEventListener("unhandledrejection",e=>console.error("runtime-promise:",e.reason&&e.reason.message||e.reason));
let panelVehicle=null,panelMode=null;
function hudElement(id){
  let el=document.getElementById(id);
  if(!el){el=document.createElement('div');el.id=id;const hud=document.getElementById('hud');(hud||document.body).append(el);}
  return el;
}
// wat de speler fysiek vasthoudt (rol rond de speler)
let carryHideT=0;
function updateCarrying(dt,t){
  const c=player.carrying;
  if(!c)return;
  const f=new THREE.Vector3(Math.sin(player.yaw),0,Math.cos(player.yaw));
  c.mesh.position.set(player.group.position.x+f.x*.45,player.group.position.y+1.05+Math.sin(t*2)*.01,player.group.position.z+f.z*.45);
  c.mesh.rotation.y=player.yaw+Math.PI/2;
  c.mesh.visible=player.mode==='foot'&&!G.paused;
  void carryHideT;
}
// ---- menu ----
function vehicleMenuEntries(v,target=null){
  const st=stateOf(v);
  const near=nearShop();
  const entries=[];
  const parts=vehiclePartStatus(v,target?.v===v?target:null);
  // "toon alles" staat standaard aan; onderdelen verder weg zijn uitgegrijsd
  const onlyNear=!!G.vehicleMenuNear;
  for(const p of parts){
    if(onlyNear&&target?.v===v&&target.part!==p.key&&p.key!=='hood'&&p.key!=='trunk'&&p.kind!=='compartment')continue;
    const reachable=player.mode==='car'||target?.v===v;
    const label=partToggleText(p);
    entries.push({id:'part:'+p.key,label,detail:p.glassBroken?'Het glas is versplinterd; de deur is nu van binnen te openen.':(p.locked?'Op slot: forceer met geweld (alarm, schade).':''),
      icon:'M4 17V9l4-5h8l4 5v8H4Z',disabled:!reachable||(p.damage>=85&&!p.glassBroken&&!p.glass)||(p.broken&&!p.glassBroken),
      run:()=>doPartToggle(v,p.key,!!p.locked)});
  }
  if(player.mode==='car'&&player.vehicle===v){
    entries.push({id:'lock',label:st.locked?'Ontgrendel':'Vergrendel',icon:'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v10H5Z',detail:st.locked?'Alle deuren gaan van het slot.':'Alle deuren gaan op slot.',run:()=>doCentralLock(v,!st.locked)});
    entries.push({id:'exit',label:'Uitstappen',icon:'M6 4v12a2 2 0 0 0 2 2h8M14 8l4 4-4 4',detail:'Je stapt uit de wagen.',run:()=>exitVehicle()});
  }else{
    entries.push({id:'enter',label:'Instappen',icon:'M6 4v12a2 2 0 0 0 2 2h8M14 8l4 4-4 4',detail:'Neem plaats achter het stuur.',disabled:!!st.locked||st.isBroken('doorFL'),
      run:()=>{if(st.locked){vehicleAC.alarm(v,'deur');vehicleAC.say('De wagen is op slot. Eerst ontgrendelen of het raam breken.');return;}enterVehicle(v);}});
  }
  if(player.carrying)entries.push({id:'load',label:'Laad '+itemDef(player.carrying.entry.id).name,icon:'M12 3v12M7 10l5 5 5-5M4 20h16',detail:'Leg wat je draagt in de kofferbak of laadruimte.',
    run:()=>{const slot=Object.values(st.storage).find(s=>['trunk','cargo'].includes(s.id));if(slot)loadCarrying(v,slot.id);else vehicleAC.say('Deze wagen heeft geen kofferbak.');}});
  if(player.mode==='car'&&player.vehicle===v&&player.hasPackage)entries.push({id:'load',label:'Leg pakket in de kofferbak',icon:'M12 3v12M7 10l5 5 5-5M4 20h16',run:()=>{const slot=Object.values(st.storage).find(s=>['trunk','cargo'].includes(s.id));if(!slot)return;const r=st.add(slot.id,'customBox',1,{hint:'missiepakket'});if(r.ok){player.hasPackage=false;packageMesh&&(packageMesh.visible=false);showSubtitle('Pakket in de kofferbak. Haal het er bij de klant weer uit.',2200,'RICO');}}});
  entries.push({id:'inv',label:'Inventaris',icon:'M4 7h16v13H4ZM8 7V5h8v2',detail:player.mode==='car'&&player.vehicle===v?'Pakken en opbergen kan rijdend; plaatsen alleen als je stilstaat.':'Kofferbak, dashboard, middenconsole en de stoelen.',
    run:()=>openVehicleInventory(v)});
  entries.push({id:'inspect',label:'Inspecteer',icon:'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14ZM16 16l5 5',detail:'Slot, brandstof, schade en de stand van alle onderdelen.',run:()=>openVehicleInspect(v)});
  entries.push({id:'search',label:'Doorzoek',icon:'M9 4a5 5 0 1 1 0 10A5 5 0 0 1 9 4ZM12.5 12.5 18 18',detail:'Doorzoek de wagen; verborgen spullen vind je alleen grondig.',run:()=>openVehicleSearch(v)});
  void near;
  return entries;
}
function openVehicleMenu(){
  // een handeling op de achtergrond (bv. deur die opengaat) loopt via een belofte; hier starten we een
  // nieuwe menu-handeling alleen als er geen menu/paneel open is. Gaat er iets mis, dan blijft E bruikbaar.
  if(!G.started||G.dead||G.paused||G.mapOpen)return false;
  if(window.rcVehiclePanels&&window.rcVehiclePanels.open)return false;
  if(window.rcVehicleMenu&&window.rcVehicleMenu.open)return false;
  return openVehicleMenuFor(player.mode==='car'?player.vehicle:null);
}
// Bouwt het menu voor een voertuig; een auto op de grond (eigen voertuig) of 'car'.
function openVehicleMenuFor(car){
  const target=car?null:vehicleMenuTarget({player,vehicles,camera});
  const v=car||target?.v||null;
  if(!v)return false;
  const entries=vehicleMenuEntries(v,target&&target.v===v?target:null).map(e=>({...e,disabled:!!e.disabled}));
  if(entries.every(e=>e.disabled))return false;
  const st=stateOf(v);
  const title=(v.isPolice?'Politieauto':TYPE_NAMES[v.type]||'Wagen')+(target?' · '+labelForPart(target.part):'');
  window.rcVehicleMenu.open(entries,{title,sub:(st.locked?'op slot':'open')+' · eigenaar: '+ownerName(st.owner)},
    id=>{
      const e=entries.find(x=>x.id===id);
      window.rcVehicleMenu.close();
      if(!e||e.disabled)return;
      setTimeout(()=>{try{e.run();}catch(err){console.error('voertuigactie',err);}},60);
    });
  return true;
}
function labelForPart(part){
  const map={doorFL:'bestuurdersdeur',doorFR:'passagiersdeur',doorRL:'achterdeur links',doorRR:'achterdeur rechts',trunk:'kofferbak',hood:'motorkap',body:'in de buurt'};
  return map[part]||part;
}
function ownerName(o){return o==='player'?'jij':o==='police'?'politie':o==='npc'?'een Rotterdammer':'onbekend';}
// ---- panelen ----
function openVehicleInventory(v,slot){
  panelVehicle=v;panelMode='inventory';
  const hooks={
    take:entry=>{const st=stateOf(v);return takeFromVehicle(v,entry,true);},
    seize:entry=>{const f={entry,slot:slot||'',legal:'illegal'};vehicleAC.seize(v,stateOf(v),[f]);},
    close:()=>closeVehiclePanel(),
  };
  VPANEL.open('inventory',inventoryData(v,slot),hooks,()=>{panelVehicle=null;panelMode=null;});
}
function inventoryData(v,slot){
  const st=stateOf(v);
  const entries=Object.values(st.storage).flatMap(s=>s.entries.map(e=>({e,slot:s.id})));
  return {vehicle:st,title:(v.isPolice?'Politieauto':TYPE_NAMES[v.type]||'Wagen')+' · inventaris',sub:slot?'kofferbak open — kies een locatie voor het voorwerp':'pakken uit de bakken; de vakken zijn '+(vehicleAC.access(st)?'bereikbaar':'donker of op slot'),itemDef,deep:true,usage:id=>st.usage(id),
    onMove:slotId=>{const pending=G.pendingPlace;if(pending){const r=st.move(pending,slotId);showToastSmall(r.ok?'Verplaatst':r.reason);G.pendingPlace=null;openVehicleInventory(v,slot);}}};
}
function openVehicleSearch(v){
  panelVehicle=v;panelMode='search';
  const st=stateOf(v);
  const hooks={search:mode=>{startVehicleSearch(v,mode);refreshSearchPanel(v);},seize:entry=>{},close:()=>closeVehiclePanel()};
  VPANEL.open('search',searchData(v),hooks,()=>{panelVehicle=null;panelMode=null;});
}
function searchData(v){
  const st=stateOf(v);const job=vehicleAC.jobFor(v);
  const modes=vehicleSearchOptions(v);
  const disabled=modes.filter(([m])=>{const c=canSearch(m,{skill:m==='warrant'?1:0,consent:true,access:true,searchedLevel:st.searched?.level||0});return !c.ok;}).map(([m])=>m);
  return {vehicle:st,title:'Doorzoeken',sub:modes.map(m=>m[1]).join(' · '),modes,disabled,itemDef,
    job:job?{mode:job.mode,elapsed:job.elapsed}:null,jobDur:job?SEARCH_MODES[job.mode].duration:1,jobLabel:job?SEARCH_MODES[job.mode].label:'',
    found:job?job.foundList:null,durations:Object.fromEntries(Object.entries(SEARCH_MODES).map(([k,m])=>[k,m.duration])),
    hints:{glance:'Rondkijken',search:'Open de vakken',thorough:'Dwars door de bekleding',warrant:'Alleen politie'}};
}
function refreshSearchPanel(v){
  if(panelMode==='search'&&panelVehicle===v)VPANEL.refresh(searchData(v));
}
function openVehicleInspect(v){
  panelVehicle=v;panelMode='inspect';
  const st=stateOf(v);
  const parts=vehiclePartStatus(v,null).map(p=>({label:p.label,open:p.open,locked:p.locked,broken:p.broken,damage:p.damage,lockable:p.lockable,key:p.key}));
  VPANEL.open('inspect',{title:(v.isPolice?'Politieauto':TYPE_NAMES[v.type]||'Wagen')+' · status',sub:st.locked?'op slot':'open',parts,state:{owner:st.owner,locked:st.locked,fuel:st.fuel,engine:st.engine,damage:Math.round(100-vehicleHealth(v))}},{
    lock:p=>{st.setLock(p.key,!p.locked);AudioSys.panel[p.locked?'lock':'unlock']?.();openVehicleInspect(v);},
    close:()=>closeVehiclePanel(),itemDef
  },()=>{panelVehicle=null;panelMode=null;});
}
function closeVehiclePanel(){VPANEL.close();panelVehicle=null;panelMode=null;}
function vehicleHealth(v){return v.health;}
// De E-toets: eerst het menu; staat een paneel open, dan sluit E het (behalve als je iets vasthoudt: dan
// leg je het kistje neer/laadt het in de dichtstbijzijnde auto)
function interactAction(){
  // E = contextactie: een voorwerp optillen/neerzetten/laden, of het voertuigmenu openen.
  if(!G.started||G.dead||G.paused||G.mapOpen)return false;
  if(window.rcVehicleMenu&&window.rcVehicleMenu.open)return false;
  if(window.rcVehiclePanels&&window.rcVehiclePanels.open)return false;
  if(player.carrying){
    const c=player.carrying;
    const near=nearestVehicle(player.group.position,9);
    if(near){const slot=Object.values(stateOf(near).storage).find(s=>(s.id==='trunk'||s.id==='cargo'||s.id==='passenger'||s.id==='rear'));if(slot&&loadCarrying(near,slot.id).ok)return true;}
    const pos=player.group.position;
    groundPlace(c.entry,pos.x,pos.z,player.yaw);
    scene.remove(c.mesh);player.carrying=null;
    AudioSys.noiseHit(.1,.2,400);
    showToastSmall('Neergezet: '+itemDef(c.entry.id).name);
    return true;
  }
  const gi=findGroundItem();
  if(gi){takeGroundItem(gi);return true;}
  return openVehicleMenu();
}
function takeGroundItem(rec){
  const entry=rec.entry;
  const can=vehicleAC.canCarry({...entry,qty:1});
  if(!can.ok||!('carryWalk' in window)){ // te zwaar of groot: dragen in de handen
    groundTake(rec);
    const mesh=heldVisual(entry);scene.add(mesh);
    player.carrying={entry,mesh};
    showToastSmall('Opgetild: '+itemDef(entry.id).name+' (leg neer of laad in een auto met E)');
    AudioSys.pickup();
    return;
  }
  groundTake(rec);pocketAdd(entry);AudioSys.pickup();showToastSmall('Opgepakt: '+itemDef(entry.id).name);
}
function isVehicleNear(pos,r){return vehicles.some(v=>dist2d(pos.x,pos.z,v.group.position.x,v.group.position.z)<r);}
function nearestVehicle(pos,r){
  let best=null,bd=r;
  for(const v of vehicles){const d=dist2d(pos.x,pos.z,v.group.position.x,v.group.position.z);if(d<bd){bd=d;best=v;}}
  return best;
}
function nearShop(){return null;}
// ---- HUD-prompt bij een voertuig/voorwerp ----
let lastPromptKind='';
function vehiclePrompt(){
  if(G.dead||G.paused||VMENU.open||VPANEL.open)return '';
  if(player.carrying)return '<b>[E]</b> '+itemDef(player.carrying.entry.id).name+' neerzetten of inladen';
  const g=findGroundItem();
  if(g)return '<b>[E]</b> '+itemDef(g.entry.id).name+' oppakken';
  if(player.mode==='car'&&player.vehicle)return '<b>[E]</b> voertuig · <b>[F]</b> uitstappen';
  const t=vehicleMenuTarget({player,vehicles,camera});
  if(t)return '<b>[E]</b> '+(t.part.startsWith('door')?'deur':'voertuig')+' '+(TYPE_NAMES[t.v.type]||'')+' · <b>[F]</b> instappen';
  return '';
}

/* ================= HUD ================= */
const hudCache={};
function vehicleDutchName(v){
  if(!v)return'';
  if(v.isPolice)return'politieauto';
  return TYPE_NAMES[v.type]||'wagen';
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
    else{const vp=vehiclePrompt();if(vp)prompt=vp;else if(player.enterCandidate)prompt=`<b>[F]</b> Stap in de ${vehicleDutchName(player.enterCandidate)}`;}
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
// Kaart = echte BGT-plattegrond (map.webp, 2 m/px) + NWB-straatnamen + landmarks
const MAP_ICONS=[['hospital','H','#3fae8f'],['police','P','#2b62c9'],['centraal','CS','#d39a1f'],['euromast','E','#c43c3c'],['markthal','M','#e08a1a'],['garage','G','#8a5bd6']];
const LANDMARKS=[['Erasmusbrug',51.9086,4.4857],['Willemsbrug',51.9150,4.4985],['De Rotterdam',51.9064,4.4887],['Markthal',51.9199,4.4866],['Kubuswoningen',51.9203,4.4904],['Euromast',51.9054,4.4666],['Rotterdam Centraal',51.9244,4.4690],['Hotel New York',51.9033,4.4840],['Witte Huis',51.9178,4.4900],['Coolsingel',51.9200,4.4790],['Blaak',51.9196,4.4885],['Kop van Zuid',51.9050,4.4930],['Noordereiland',51.9135,4.4995],['Wilhelminapier',51.9050,4.4875],['Leuvehaven',51.9150,4.4825],['Het Park',51.9070,4.4700]];
let LANDMARK_XY=null;
function mapBase(ctx){
  const A=RW.area;
  ctx.fillStyle='#3d5f6c';ctx.fillRect(A.x0-4000,A.z0-4000,A.x1-A.x0+8000,A.z1-A.z0+8000);
  if(RW.mapImage)ctx.drawImage(RW.mapImage,A.x0,A.z0,A.x1-A.x0,A.z1-A.z0);
}
function mapOverlays(ctx,t,ppm,big,rot=0){
  // ppm = pixels per meter; tekst/iconen in schermpixels
  const txt=(str,x,z,px,col='#fff',ang=0)=>{
    ctx.save();ctx.translate(x,z);ctx.rotate(-rot+ang);ctx.scale(1/ppm,1/ppm);
    ctx.font=`700 ${px}px Rajdhani, Arial, sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.lineWidth=3;ctx.strokeStyle='rgba(20,22,26,.75)';ctx.strokeText(str,0,0);ctx.fillStyle=col;ctx.fillText(str,0,0);ctx.restore();
  };
  const dot=(x,z,r,fill,stroke='#fff',lw=2)=>{ctx.beginPath();ctx.arc(x,z,r/ppm,0,7);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.lineWidth=lw/ppm;ctx.strokeStyle=stroke;ctx.stroke();}};
  if(!LANDMARK_XY)LANDMARK_XY=LANDMARKS.map(([n,a,b])=>{const [x,z]=ll(a,b);return [n,x,z];});
  if(big){
    for(const l of RW.labels){if(l[4]==='Water')txt(l[2],l[0],l[1],13,'#bfe6f2');}
    if(ppm>.8)for(const l of RW.labels){if(l[4]==='Weg'){let a=-l[3]*Math.PI/180;if(a>Math.PI/2)a-=Math.PI;if(a<-Math.PI/2)a+=Math.PI;txt(l[2],l[0],l[1],10,'#f2efe6',a);}}
    for(const [n,x,z] of LANDMARK_XY)txt(n,x,z,15,'#ffe9b0');
  }
  for(const [k,letter,col] of MAP_ICONS){
    const L=LOC[k];if(!L)continue;
    dot(L.x,L.z,big?10:9,col);
    txt(letter,L.x,L.z,big?11:10,'#fff');
  }
  if(big){
    ctx.fillStyle='rgba(255,255,255,.85)';
    for(const v of vehicles){
      if((v.isPolice&&v.driver==='police')||v===player.vehicle||v.driver==='parked')continue;
      ctx.beginPath();ctx.arc(v.group.position.x,v.group.position.z,2.2/ppm,0,7);ctx.fill();
    }
  }
  // race-checkpoints
  if(mission.active&&mission.type==='race'){
    ctx.strokeStyle='rgba(1,205,254,.8)';ctx.lineWidth=3/ppm;ctx.beginPath();
    mission.checkpoints.slice(mission.cpIdx).forEach((c,i)=>{if(i)ctx.lineTo(c.x,c.z);else ctx.moveTo(c.x,c.z);});ctx.stroke();
  }
  const mt=missionTargetPos();
  if(mission.active&&mt){
    const pulse=1+Math.sin(t*6)*.2;
    dot(mt.x,mt.z,(big?11:9)*pulse,'#e8a21c','#fff',2.5);
  }
  const flash=Math.floor(t*5)%2===0;
  for(const v of vehicles){
    if(!(v.isPolice&&v.driver==='police'))continue;
    dot(v.group.position.x,v.group.position.z,big?6:7,flash?'#ff3344':'#3388ff','#fff',1.5);
  }
}
function drawPlayerArrow(ctx,x,y,heading,s){
  ctx.save();ctx.translate(x,y);ctx.rotate(heading);
  ctx.fillStyle=player.mode==='car'?'#ffd34d':'#ffffff';
  ctx.strokeStyle='#14161a';ctx.lineWidth=2;
  ctx.beginPath();ctx.moveTo(0,-s);ctx.lineTo(-s*.66,s*.72);ctx.lineTo(0,s*.36);ctx.lineTo(s*.66,s*.72);ctx.closePath();
  ctx.fill();ctx.stroke();ctx.restore();
}
function drawMinimap(){if(!RW.ready)return;
  const c=$('minimap');if(!c||!RW.ready)return;
  const ctx=c.getContext('2d'),p=player.group.position,W=c.width,R=W/2;
  const t=performance.now()/1000;
  const speed=player.vehicle?Math.abs(player.vehicle.speed):0;
  const radiusM=150+clamp(speed*4,0,120);          // uitzoomen bij snelheid
  const ppm=R/radiusM;
  // kaart draait mee met de camera: kijkrichting = omhoog
  const fx=-Math.sin(CAM.yaw),fz=-Math.cos(CAM.yaw);
  const rot=-Math.PI/2-Math.atan2(fz,fx);
  ctx.save();
  ctx.clearRect(0,0,W,W);
  ctx.translate(R,R);ctx.rotate(rot);ctx.scale(ppm,ppm);ctx.translate(-p.x,-p.z);
  ctx.imageSmoothingEnabled=true;
  mapBase(ctx);
  mapOverlays(ctx,t,ppm,false,rot);
  ctx.restore();
  // speler-pijl (heading relatief aan de kaartrotatie)
  const heading=player.mode==='car'&&player.vehicle?player.vehicle.yaw:player.yaw;
  const hx=Math.sin(heading),hz=Math.cos(heading);
  drawPlayerArrow(ctx,R,R,Math.atan2(hx,-hz)+rot,15);
  // doel buiten beeld: pijltje op de rand
  const target=mission.active&&missionTargetPos();
  if(target){
    const dx=target.x-p.x,dz=target.z-p.z,r=Math.hypot(dx,dz);
    if(r*ppm>R-16){
      const a=Math.atan2(dz,dx)+rot;
      ctx.fillStyle='#e8a21c';ctx.strokeStyle='#14161a';ctx.lineWidth=3;
      ctx.beginPath();ctx.arc(R+Math.cos(a)*(R-16),R+Math.sin(a)*(R-16),11,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
  }
  // noordpijl op de rand
  const na=-Math.PI/2+rot;
  ctx.save();ctx.translate(R+Math.cos(na)*(R-18),R+Math.sin(na)*(R-18));
  ctx.fillStyle='rgba(20,22,26,.8)';ctx.beginPath();ctx.arc(0,0,12,0,7);ctx.fill();
  ctx.fillStyle='#fff';ctx.font='900 15px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('N',0,1);ctx.restore();
}
function drawBigMap(){if(!RW.ready)return;
  const c=$('bigMapCanvas');if(!c||!RW.ready)return;
  const ctx=c.getContext('2d'),W=c.width,H=c.height,A=RW.area;
  const t=performance.now()/1000;
  const p=player.group.position;
  const ppm=Math.min(W/(A.x1-A.x0),H/(A.z1-A.z0))*(G.mapZoom||1.6);
  const cx=clamp(p.x,A.x0+W/2/ppm,A.x1-W/2/ppm),cz=clamp(p.z,A.z0+H/2/ppm,A.z1-H/2/ppm);
  ctx.save();ctx.clearRect(0,0,W,H);
  ctx.translate(W/2,H/2);ctx.scale(ppm,ppm);ctx.translate(-cx,-cz);
  mapBase(ctx);
  mapOverlays(ctx,t,ppm,true,0);
  ctx.restore();
  const heading=player.mode==='car'&&player.vehicle?player.vehicle.yaw:player.yaw;
  drawPlayerArrow(ctx,W/2+(p.x-cx)*ppm,H/2+(p.z-cz)*ppm,Math.atan2(Math.sin(heading),-Math.cos(heading)),14);
  ctx.fillStyle='rgba(255,255,255,.9)';ctx.font='900 30px Arial';ctx.textAlign='center';ctx.fillText('N ↑',W-50,46);
  ctx.font='600 14px Arial';ctx.textAlign='left';ctx.fillStyle='rgba(255,255,255,.75)';
  ctx.fillText('Kaart: BGT (Kadaster) + NWB (Rijkswaterstaat), CC0 • scroll = zoom',14,H-14);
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
function playerVehicleSnapshot(){
  const v=player.vehicle;
  const out=[];
  for(const veh of vehicles){
    if(!veh.uid)continue;
    if(veh!==v&&veh.driver!=='parked'&&veh.driver!=='player')continue;
    if(veh===v||veh.driver==='player'||veh.state?.owner==='player'||stateOf(veh).owner==='player'){
      stateOf(veh).owner='player';
      out.push({uid:veh.uid,type:veh.type,police:!!veh.isPolice,color:veh.color,x:+veh.group.position.x.toFixed(2),y:+veh.group.position.y.toFixed(2),z:+veh.group.position.z.toFixed(2),yaw:+veh.yaw.toFixed(3),state:stateOf(veh).toJSON()});
    }else if(veh.driver==='parked'&&veh.state&&veh.state.items>0){
      out.push({uid:veh.uid,type:veh.type,police:!!veh.isPolice,color:veh.color,x:+veh.group.position.x.toFixed(2),y:+veh.group.position.y.toFixed(2),z:+veh.group.position.z.toFixed(2),yaw:+veh.yaw.toFixed(3),state:stateOf(veh).toJSON()});
    }
  }
  return out;
}
function saveGame(manual=false){
  if(!player.group)return;
  try{
    localStorage.setItem(SAVE_KEY,JSON.stringify({
      inventory:inventory.snapshot(),money:player.money,missionIdx:mission.idx,health:Math.round(player.health),armor:Math.round(player.armor),
      pocket:player.pocket||[],vehicles:playerVehicleSnapshot()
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
  player.pocket=Array.isArray(loadedSave.pocket)?loadedSave.pocket.filter(e=>e&&itemExists(e.id)):[];
  // de auto waarin/de buurt waar je geparkeerd stond weer neerzetten; de rest van de inventaris volgt mee
  const saved=Array.isArray(loadedSave.vehicles)?loadedSave.vehicles.filter(v=>v&&v.uid&&itemExists(v.type)):[];
  for(const s of saved){
    const v=spawnVehicle(VSPECS[s.type]?s.type:'hatch',s.x,s.z,s.yaw,'parked',s.color,false,s.y);
    v.uid=s.uid;v.baseUid=s.uid;
    const st=new VoertuigOpslag(s.uid,VSPECS[s.type]?s.type:'hatch');
    if(s.state)st.load(s.state);
    st.owner=s.state?.owner||'player';
    vehicleState.set(v,st);
    applyPanels(v);
  }
}
function itemExists(id){return ITEM_IDS.includes(id);}
function applyPanels(v){
  const vis=visualsOf(v);
  vis.applyState();
}
function resetGame(){
  wheel.cancel();
  inventory.restore();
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
  if(IS_DEV_WORLD){teleportPlayer(SPAWN.x,SPAWN.z,SPAWN.yaw);resetFollow(CAM,player.yaw);saveGame();return;}
  teleportPlayer(LOC.start.x,LOC.start.z,LOC.start.startYaw??LOC.start.yaw);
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
$('bigMapModal').addEventListener('wheel',e=>{G.mapZoom=clamp((G.mapZoom||1.6)*(e.deltaY>0?.85:1.18),1,8);drawBigMap();},{passive:true});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&G.started&&!G.dead)setPaused(true);});

/* ================= WERELD OPBOUWEN ================= */
const scenery=[];
function initWorld(){
  if(IS_DEV_WORLD){   // ontwikkelwereld: geen echte stad; geografische wereld komt uit config/worlds via de WorldRuntime
    createPlayer();createMissionMarker();updateDayCycle(0);return;
  }
  buildGraph();
  resolveLocations();
  resolveMissions();
  // start: op de stoep bij de noordelijke aanlanding van de Erasmusbrug, kijkend naar de brug
  {const st=LOC.start,br=snapNode(51.9086,4.4857,'Erasmusbrug');st.startYaw=Math.atan2(br.x-st.x,br.z-st.z);}
  createPlayer();
  createMissionMarker();
  scatterPickups();
  initialPeds(40);
  maintainParked(0,true);
  for(let i=0;i<trafficTarget;i++)spawnTrafficCar(true);
  updateDayCycle(0);
}

/* ================= HOOFDLOOP ================= */
let lastNow=performance.now();
let mapDrawT=0; // kaart op ~8 fps tekenen i.p.v. elke frame (canvas2d + shadowBlur is traag)
function animate(nowMs){
  requestAnimationFrame(animate);
  simulate(nowMs);
}
function simulate(nowMs,step,render=true){
  const t=nowMs/1000;
  const dtRaw=step??(nowMs-lastNow)/1000;
  lastNow=nowMs;
  const menuSlow=(VMENU&&VMENU.open)||(VPANEL&&VPANEL.open);
  const dt=(menuSlow?.18:1)*wheel.state.step(clamp(dtRaw,0,.05));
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
      updateNpcJobs(dt);
      maintainNpcJobs(dt);
      updateCarrying(dt,t);
      updateGroundItems();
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
    updateTrams(dt,camera.position,(x,z)=>{
      for(const v of vehicles){const dx=v.group.position.x-x,dz=v.group.position.z-z;if(dx*dx+dz*dz<2.6*2.6)return true;}
      const pp=player.group.position;return (pp.x-x)**2+(pp.z-z)**2<2.2*2.2;
    });
    tramCircles(TRAMC);
    maintainCyclists(dt);
    updateCyclists(dt);
    updatePeds(dt);
    maintainParked(dt);
    if(player.ch)updatePerson(player.ch,dt,camera.position);
    for(const ped of peds)if(ped.group.visible){clearPose(ped);updatePerson(ped.ch,dt,camera.position);express(ped,camera.position);}
    updateProps(dt);
    updatePickups(dt,t);
    updateVehicleOverlays(dt,t);
    const vev=vehicleAC.update(dt);for(const e of vev)onVehicleSearchEvent(e);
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
    for(const v of vehicles)v.group.visible=v.group.position.distanceToSquared(camera.position)<450*450;
    for(let pi=0;pi<peds.length;pi++){const ped=peds[pi];ped.group.visible=pi<PERF.pedLimit&&ped.group.position.distanceToSquared(camera.position)<180*180;}
    if(worldEngine)worldEngine.runtime.update(player.group.position.x,player.group.position.z,camera.position);
    if(!IS_DEV_WORLD){updateRealWorld(camera,dt,t,nightFactor);updateEmc(camera);}
    renderer.render(scene,camera);
    if(adaptivePerf)perf.sample(dtRaw);
  }
}

const adaptivePerf=new URLSearchParams(location.search).get('adaptive')!=='0';
const toggleNpcEditor=editor(()=>[...peds,...cyclists],()=>player.group.position);
// testhaken (Playwright visuele check)
window.__debugView=v=>{
  if(v.time!==undefined)G.timeMinutes=v.time*60;
  if(v.cam){G.debugCam={cam:v.cam,look:v.look,fov:v.fov};}else G.debugCam=null;
  if(v.loc){const L=LOC[v.loc];teleportPlayer(L.x,L.z,v.yaw??L.yaw);resetFollow(CAM,player.yaw);}
  if(v.player){teleportPlayer(v.player[0],v.player[1],v.player[2]||0);resetFollow(CAM,player.yaw);}
  if(v.camYaw!==undefined){CAM.yaw=v.camYaw;CAM.pitch=v.camPitch??CAM.pitch;CAM.autoT=5;}
  if(v.car){const pp=player.group.position;const n=nearestNode(pp.x,pp.z),nb=nodes.get(n.neighbors[0]);
    const hv={x:nb.x-n.x,z:nb.z-n.z},p=laneOffsetPoint(n,hv);
    const car=spawnVehicle(v.car,p.x,p.z,Math.atan2(hv.x,hv.z),'parked',0x2b3a4a,false,n.y);enterVehicle(car);resetFollow(CAM,car.yaw);}
  if(v.drive)G.debugDrive=v.drive;
  if(v.tramAt)console.log('tram geplaatst',placeTramNear(v.tramAt[0],v.tramAt[1]));
  if(v.cyclists)for(let i=0;i<v.cyclists;i++)spawnCyclist(6);
  if(v.atCyclist!==undefined&&cyclists.length){const c=cyclists[v.atCyclist%cyclists.length],p=c.group.position,ry=c.group.rotation.y+(v.side||0);
    const fx=Math.sin(ry),fz=Math.cos(ry);G.debugCam={cam:[p.x-fx*4.5+fz*1.5,p.y+1.9,p.z-fz*4.5-fx*1.5],look:[p.x+fx*2,p.y+.9,p.z+fz*2],fov:50};}
};
window.rcVehicles={
  scene:()=>scene,
  tgt:()=>vehicleMenuTarget({player,vehicles,camera}),
  dbgMenu:(v)=>{try{const e=vehicleMenuEntries(v||window.rcVehicles.forPlayer());return {n:e.length,first:e.slice(0,3).map(x=>({id:x.id,label:x.label,disabled:!!x.disabled}))};}catch(err){return {err:err.message,stack:(err.stack||'').split('\n').slice(0,4)};}},
  list:()=>vehicles.map((v,i)=>({i,uid:vehicleUid(v),type:v.type,driver:v.driver,police:!!v.isPolice,x:+v.group.position.x.toFixed(2),y:+v.group.position.y.toFixed(2),z:+v.group.position.z.toFixed(2),yaw:+v.yaw.toFixed(3),owner:stateOf(v).owner,locked:stateOf(v).locked,items:stateOf(v).summary().items})),
  forPlayer(){
    // de geparkeerde auto het dichtst bij de speler (of de spelersauto)
    if(player.vehicle)return player.vehicle;
    const pp=player.group.position;let best=null,bd=1e9;
    for(const v of vehicles){const d=dist2d(pp.x,pp.z,v.group.position.x,v.group.position.z);if(d<bd){bd=d;best=v;}}
    return best;
  },
  state:(i)=>{const v=typeof i==='number'?vehicles[i]:i||window.rcVehicles.forPlayer();return v?stateOf(v).toJSON():null;},
  // openen/sluiten (anim=false zet de stand direct: editor/API)
  part:(i,key,open,mode={})=>{const v=typeof i==='number'?vehicles[i]:window.rcVehicles.forPlayer();if(!v)return {ok:false,reason:'geen voertuig'};
    const st=stateOf(v);const res=open?st.openPart(key,{force:!!mode.force}):st.closePart(key);
    if(res.ok&&mode.anim===false){visualsOf(v).applyState();}else if(res.ok&&mode.anim!==false){vehicleAC.toggle(v,st,key,{anim:true,force:!!mode.force});}
    return res;},
  lock:(i,locked)=>{const v=typeof i==='number'?vehicles[i]:window.rcVehicles.forPlayer();return v?doCentralLock(v,locked):{ok:false};},
  addItem:(i,slot,item,qty=1,opts={})=>{const v=typeof i==='number'?vehicles[i]:window.rcVehicles.forPlayer();return v?stateOf(v).add(slot,item,qty,opts):{ok:false};},
  takeItem:(i,uid,qty=1)=>{const v=typeof i==='number'?vehicles[i]:window.rcVehicles.forPlayer();return v?stateOf(v).take(uid,qty):{ok:false};},
  moveItem:(i,uid,slot)=>{const v=typeof i==='number'?vehicles[i]:window.rcVehicles.forPlayer();return v?stateOf(v).move(uid,slot):{ok:false};},
  damage:(i,key,amount)=>{const v=typeof i==='number'?vehicles[i]:window.rcVehicles.forPlayer();return v?stateOf(v).damagePart(key,amount):null;},
  visuals:(i)=>{const v=typeof i==='number'?vehicles[i]:window.rcVehicles.forPlayer();const vis=visualsOf(v);return vis?{items:[...vis.items.keys()],panels:Object.fromEntries(Object.entries(vis.vehicle.group.userData.parts.panels).map(([k,p])=>[k,+p.pivot.rotation[p.pivot.userData.axis||'y'].toFixed(3)]))}:null;},
  search:(i,mode)=>{const v=typeof i==='number'?vehicles[i]:window.rcVehicles.forPlayer();if(!v)return {ok:false};
    // testhaak: zoektocht direct uitvoeren (dezelfde regels als de UI, zonder wachttijd)
    const job=startJob(mode||'search',{skill:1});const st=stateOf(v);const steps=Math.ceil(SEARCH_MODES[mode||'search'].duration/.1);
    for(let k=0;k<steps;k++)searchTick(job,st,.1,()=>.9);
    st.searched.level=Math.max(st.searched?.level||0,job.level||0);
    return {ok:true,found:[...job.found].map(uid=>{const f=st.findEntry(uid);return f?{uid,id:f.entry.id,slot:f.slot.id,hidden:f.entry.hidden,legal:itemDef(f.entry.id).legal}:null;}).filter(Boolean),level:job.level};},
  menu:()=>window.rcVehicleMenu?{open:window.rcVehicleMenu.open,options:window.rcVehicleMenu.options(),context:window.rcVehicleMenu.context()}:null,
  pocket:()=>player.pocket||[],
  giveToPocket:(id,qty=1)=>{const e=makeEntry(id,qty);pocketAdd(e);return e;},
  interact:()=>interactAction(),
  openMenu:(i)=>{const v=typeof i==='number'?vehicles[i]:null;return openVehicleMenuFor(v);},
  panels:()=>window.rcVehiclePanels?{open:window.rcVehiclePanels.open,mode:window.rcVehiclePanels.mode}:null,
  onFoot:()=>{if(player.vehicle)exitVehicle(true);return player.mode;},
  stand:(x,z,yaw=0)=>{if(player.vehicle)exitVehicle(true);teleportPlayer(x,z,yaw);return true;},
  place:(x,z,yaw=0,type='hatch')=>{const v=spawnVehicle(type,x,z,yaw,'parked',0x6b7078,false);return vehicles.indexOf(v);},
  save:()=>{saveGame(true);return true;},
  panel:(mode)=>{const v=window.rcVehicles.forPlayer();if(mode==='inventory')openVehicleInventory(v);else if(mode==='search')openVehicleSearch(v);else if(mode==='inspect')openVehicleInspect(v);return true;},
};
window.__stats=()=>({calls:renderer.info.render.calls,tris:renderer.info.render.triangles,geos:renderer.info.memory.geometries,texs:renderer.info.memory.textures,
  rw:RW.stats,vehicles:vehicles.length,peds:peds.length,cyclists:cyclists.length,player:player.group.position.toArray().map(v=>+v.toFixed(1))});
// testhaak: wat ligt er onder schermpunt (nx, ny in -1..1)?
window.__pick=(nx,ny)=>{
  const rc=new THREE.Raycaster();rc.setFromCamera(new THREE.Vector2(nx,ny),camera);
  const h=rc.intersectObjects(scene.children,true).find(i=>i.object.visible&&!i.object.isSprite);
  if(!h)return null;
  const o=h.object,m=Array.isArray(o.material)?o.material[h.face?.materialIndex??0]:o.material;
  const chain=[];for(let p=o;p;p=p.parent)chain.push(p.name||p.type);
  return {point:h.point.toArray().map(v=>+v.toFixed(1)),type:o.type,mat:m?.type,color:m?.color?.getHexString(),map:!!m?.map,mapName:m?.map?.name||m?.map?.image?.src?.slice(-40),key:m?.customProgramCacheKey?.(),chain:chain.join('<'),surf:RW.surf(h.point.x,h.point.z)};
};
window.advanceTime=ms=>{
  const n=Math.max(1,Math.ceil(ms/50));
  for(let i=0;i<n;i++)simulate(performance.now(),ms/n/1000,i===n-1);
};
window.render_game_to_text=()=>JSON.stringify({
  mode:!player.group?'loading':!G.started?'title':G.paused?'paused':G.mapOpen?'map':player.mode,
  inventory:{active:wheel.state.active,slot:wheel.state.slot,scale:wheel.state.scale,stock:inventory.snapshot()},
  coordinates:'metres, +x east, +z south',position:player.group?player.group.position:null,
  health:player.health,money:player.money,wanted:wantedStars(),mission:mission.stage,
  target:G.started?missionTargetPos():null,enter:!!player.enterCandidate
});
/* ================= VOERTUIG-OVERLAY (zichtbaarheid per voertuig) ================= */
// Alleen voertuigen in de buurt doen mee aan de uitgebreide simulatie: panelen animeren, inhoud tonen,
// doorzoekwerk afronden. De rest (verkeer op afstand) heeft een statische stand en kost niets extra.
const OVERLAY_IN=140,OVERLAY_OUT=200;
function updateVehicleOverlays(dt,t){
  vehicleOverlayT+=dt;
  const pp=player.group.position;
  for(const v of vehicles){
    const d2=v.group.position.distanceToSquared(camera.position);
    if(d2<OVERLAY_IN*OVERLAY_IN){
      visualsOf(v).update(dt,true);
    }else{
      const vis=vehicleVisuals.get(v);
      if(vis){
        if(d2>OVERLAY_OUT*OVERLAY_OUT){dropVisuals(v);continue;}
        vis.update(dt,false);
      }
    }
  }
  // een gevonden paneel of geopende deur van een auto bij de speler: afronden van de animatie kan altijd
  void pp; void t;
}
function onVehicleSearchEvent(e){
  if(e.type==='found'){
    const name=itemDef(e.entry.id).name;
    const legal=e.legal==='illegal'?'verboden':e.legal==='suspect'?'verdacht':'legaal';
    showToastSmall((e.hidden?'Verborgen: ':'Gevonden: ')+name+' ('+legal+')');
    AudioSys.beep(e.legal==='illegal'?520:720,.08,'triangle',.08);
  }else if(e.type==='done'){
    if(panelVehicle===e.v)refreshSearchPanel(e.v);
    if(e.suspicion?.points>0)showSubtitle('Contraband gevonden. De politie zou dit niet leuk vinden.',2400,'RICO');
    else showToastSmall('Doorzoeking klaar.');
  }
}

/* ================= WERELD-ENGINE & AI-API ================= */
const URLQ=new URLSearchParams(location.search);
const WORLD_ID=URLQ.get('world')||'legacy';
async function initWorldEngine(){
  let records=[];
  try{records=(await (await fetch(import.meta.env.BASE_URL+'assets/registry.json')).json()).assets||[];}catch(e){console.warn('assetregister niet geladen',e);}
  const world=await createWorld(WORLD_ID,records);
  const {AssetLoader}=await import('./assets/loader.js');
  const assetLoader=new AssetLoader({registry:world.assets,renderer});
  const materials=new MaterialLibrary(assetLoader);
  const runtime=new WorldRuntime({scene,registry:world.registry,loader:assetLoader,materials,collision:{addCollider,removeCollider},
    loadRadius:perf.profile.viewDistance*.9,unloadRadius:perf.profile.viewDistance*1.15});
  registerEmc(runtime);   // Erasmus MC-gebouwen (procedural 'emc.building')
  if(IS_DEV_WORLD)(await import('./world/geo-builder.js')).registerGeoBuilders(runtime);   // alleen nodig voor geodata-werelden
  const firstDistrict=Object.keys(world.config.districts)[0];
  runtime.loadDistrict(firstDistrict);
  const spawn=world.config.districts[firstDistrict].spawn;
  if(IS_DEV_WORLD&&spawn){SPAWN.x=spawn[0];SPAWN.z=spawn[1];SPAWN.yaw=spawn[2]||0;}
  if(IS_DEV_WORLD&&spawn&&player.group){player.group.position.set(spawn[0],0,spawn[1]);player.yaw=spawn[2]||0;CAM.init=false;CAM.yaw=(spawn[2]||0)+Math.PI;}
  worldEngine={world,runtime,assetLoader,materials,firstDistrict};
  if(import.meta.env.DEV||URLQ.has('rc')){
    const ctx={registry:world.registry,runtime,assets:world.assets,assetLoader,materials,perf,renderer,scene,camera,THREE,activeDistrict:firstDistrict,projection:world.projection,
      budgets:{drawCalls:2500,triangles:1500000,fpsDesktop:60,fpsMobile:30},
      game:{
        setTime:h=>{G.timeMinutes=((h%24)+24)%24*60;updateDayCycle(0);},getTime:()=>+(G.timeMinutes/60).toFixed(3),
        freezeTime:f=>{LIGHT.timeFrozen=f;},isTimeFrozen:()=>LIGHT.timeFrozen,setLightScale:v=>{LIGHT.scale=v;updateDayCycle(0);},
        setCameraOverride:c=>{
          if(!c){CAM_OVERRIDE.active=false;return;}
          CAM_OVERRIDE.active=true;CAM_OVERRIDE.position.set(...c.position);CAM_OVERRIDE.target.set(...(c.target||[c.position[0],c.position[1],c.position[2]-10]));CAM_OVERRIDE.fov=c.fov||56;
          camera.position.copy(CAM_OVERRIDE.position);camera.lookAt(CAM_OVERRIDE.target);camera.fov=CAM_OVERRIDE.fov;camera.updateProjectionMatrix();
        },
        isCameraLocked:()=>CAM_OVERRIDE.active,
        setInputEnabled:v=>{INPUT.enabled=v;if(!v)for(const k in keys)keys[k]=false;},
        getCamera:()=>camera,
        entities:()=>({vehicles:vehicles.map((v,i)=>({i,driver:v.driver,police:!!v.isPolice,x:+v.group.position.x.toFixed(2),y:+v.group.position.y.toFixed(2),z:+v.group.position.z.toFixed(2),yaw:+v.yaw.toFixed(3)})),peds:peds.map((p,i)=>({i,x:+p.group.position.x.toFixed(2),y:+p.group.position.y.toFixed(2),z:+p.group.position.z.toFixed(2)}))}),
        teleport:(x,z)=>{player.group.position.set(x,groundHeight(x,z),z);CAM.init=false;return true;}
      }};
    const [{createApi},{createEditor}]=await Promise.all([import('./api/index.js'),import('./editor/index.js')]);   // dev-only chunks: niet in het speelpad
    window.rc=createApi(ctx);window.rc._ctx=ctx;ctx.api=window.rc;
    ctx.toggleNpcEditor=toggleNpcEditor;
    ctx.editor=createEditor(ctx);
    if(URLQ.has('editor'))setTimeout(()=>ctx.editor.enable(),0);
    window.dispatchEvent(new CustomEvent('rc-ready'));
  }
}
let worldEngine=null;
/* ================= BOOT ================= */
async function boot(){
  const btns=['startBtn','continueBtn','howBtn'].map($).filter(Boolean);
  const sub=document.querySelector('.t-sub');
  const say=txt=>{if(sub){sub.style.display='block';sub.textContent=txt;}};
  for(const b of btns)b.disabled=true;
  try{
    // 1) echte stad: hoogtes, wegen, gebouwen (3D Rotterdam), bruggen (niet in de ontwikkelwereld)
    const focus={x:-150,z:-230};
    if(!IS_DEV_WORLD)await loadRealWorld({scene,renderer,focus},(f,label)=>say(`Rotterdam laden… ${Math.round(f*100)}%  (${label})`));
    if(!IS_DEV_WORLD){
    try{buildErasmusDeck(scene,RW);}catch(err){console.warn('Erasmusbrug-dek',err);}
    try{const tr=buildTrams(scene,RW,10);console.log('trams',tr);}catch(err){console.warn('trams',err);}
    }
    prewarmVehicles();
    // 2) mensen
    say('Mensen laden…');
    try{await loadPeople(f=>say(`Mensen laden… ${Math.round(f*100)}%`));}
    catch(err){console.warn('Realistische personages niet geladen, procedurele figuren worden gebruikt.',err);}
    loadSaveData();
    initWorld();
    // 3) straten rond de start en het titelbeeld
    say('Straten rond de Erasmusbrug laden…');
    if(!IS_DEV_WORLD)await preloadAround(LOC.start.x,LOC.start.z,260);
    try{await initWorldEngine();}catch(err){console.error('World engine mislukt:',err);}
    if(sub){sub.style.display='';sub.textContent='';}
    for(const b of btns)b.disabled=false;
  }catch(err){
    console.error('Fout bij opbouwen van Rotterdam:',err);
    say('⚠ Er ging iets mis bij het laden — zie console (F12)');
  }
  $('radioHud').textContent=AudioSys.stations[AudioSys.radio].name;
  if(new URLSearchParams(location.search).has('autostart'))setTimeout(()=>{if(!G.started)startGame(!!loadedSave);},300);
}
boot();
requestAnimationFrame(animate);

