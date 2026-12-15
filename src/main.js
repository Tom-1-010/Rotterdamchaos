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
import {PerformanceController,detectProfile,PROFILES,effectiveViewScale} from './engine/performance.js';
import {cranes,dynamicProps,flags,lampPools,peds,pickups,ships,vehicles} from './entities/registry.js';
import {resetFollow,followDistance} from './engine/follow-camera.js';
import {createLife,advance,impact,witness,vehicleContact} from './game/life.js';
import {destination} from './game/errands.js';
import {clearPose,express,editor} from './game/life-view.js';
import {createInventory} from './game/inventory.js';
import {WEAPONS,WEAPON_ORDER,createWeaponState,spreadDirections,raySphereHit,rangeFalloff} from './game/weapons.js';
import {makeWeaponModel} from './game/weapon-models.js';
import {mountWheel} from './game/wheel.js';
import {createWallet,formatEuro,START_BALANCE} from './game/money.js';
import {makeCashPile} from './game/euro-models.js';
import {RW,loadRealWorld,loadSkyOnly,updateRealWorld,preloadAround} from './world/realworld.js';
import {signalJunctions,signalState} from './world/streetprops.js';
import {ll} from './world/geo.js';
import {nodeSpeedMS} from './world/osm-data.js';
import {buildErasmusDeck,updateDeckNight} from './world/bridgedeck.js';
import {buildTrams,updateTrams,tramCircles,setTramNight,placeTramNear,tramInfo,stopSignPose} from './world/trams.js';
import {buildBoats,updateBoats,setBoatsNight,boatInfo} from './world/boats.js';
import {buildStadhuisplein,setPleinNight,pleinUpdate,SKIHUT,pleinInfo} from './world/stadhuisplein.js';
import {doelwaterLOD,buildDoelwater,setDoelwaterNight,doelwaterUpdate,doelwaterInfo,DW} from './world/doelwater.js';
import {meentLOD,buildMeent,setMeentNight,meentUpdate,meentInfo,MG} from './world/meent-garage.js';
import {buildMaastoren,updateMaastoren,setMaastorenNight,maastorenSpot,mtInfo} from './world/maastoren.js';
import {UNITS as MT_UNITS,LIFT_STOPS as MT_STOPS,liftSpot as mtLiftSpot,liftFloorAt as mtFloorAt,boxWorld as mtBoxWorld,MT} from './world/maastoren-data.js';
import {createPropertyStore} from './game/property.js';
import {createMaastorenUI} from './game/maastoren-ui.js';
import {makeBicycle,poseCyclist,setBikeNight,BIKE} from './game/cyclists.js';
import {createCrimeSystem} from './game/crime/crime-system.js';
import {createCrimeUI} from './game/crime/ui/crime-ui.js';
import {createInteriorWorld} from './game/crime/world/interiors.js';
import {createBusinessNpcManager} from './game/crime/world/business-npcs.js';
import {playCrimeGesture,applyCrimeAnimation,clearCrimeGesture} from './game/crime/world/animations.js';
import {makeProductProp} from './game/crime/world/props.js';
import {BUSINESS_LOCATIONS,getBusinessDef} from './game/crime/data/locations.js';
import {getContact as getCrimeContact} from './game/crime/data/contacts.js';
import {CRIME_CONFIG} from './game/crime/crime-config.js';
let crime=null,crimeUI=null,crimeWorld=null,crimePeds=null,crimePedsTick=0,crimeMainPaused=false;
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
import {makeVehicleModel as makeProceduralVehicleModel,SPECS as VSPECS,TYPE_NAMES,randomTrafficType,randomParkedType,randomPaint,prewarmVehicles as prewarmProceduralVehicles} from './game/vehicles.js';
import {VehicleLibrary} from './vehicles/runtime.js';
import {createVehicleControls} from './vehicles/interaction.js';
import {toggleVehicleInventory} from './vehicles/hud.js';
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
function inWater(x,z,y){
  if(crimeWorld?.floorAt(x,z)!=null)return false;
  return RW.ready?RW.water(x,z,y):false;
}
// begaanbare hoogte (NAP); met y kiest hij tussen maaiveld en brugdek
function groundHeight(x,z,y){
  const cf=crimeWorld?.floorAt(x,z);
  if(cf!=null)return cf;
  return RW.ready?RW.height(x,z,y):0;
}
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
  // vmax: echte maximumsnelheid (OSM maxspeed via osm.json) in m/s, of null
  const list=RW.roads.map((n,i)=>({x:n[0],z:n[1],y:n[2],lane:n[3],name:n[5],idx:i,neighbors:[],vmax:nodeSpeedMS(RW.osm,RW.roads.length,i)}));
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
  return snapNodeXZ(x,z,hint);
}
function snapNodeXZ(x,z,hint){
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
  if(crimeWorld?.inside&&crimeWorld.floorAt(pos.x,pos.z)!=null)return crimeWorld.collide(pos,r);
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
/* Universele Vehicle Asset Pipeline: modellen komen uit public/assets/vehicle/**
   via het AssetRegistry en de bestaande AssetLoader (Meshopt). Zonder geladen
   asset valt de bibliotheek terug op de parametrische auteur. */
let vehicleLibrary=null;
async function prewarmVehicles(){
  try{
    const records=(await (await fetch(import.meta.env.BASE_URL+'assets/registry.json')).json()).assets||[];
    const [{AssetRegistry},{AssetLoader}]=await Promise.all([import('./assets/registry.js'),import('./assets/loader.js')]);
    const registry=AssetRegistry.fromJSON({assets:records});
    const assetLoader=new AssetLoader({registry,baseUrl:import.meta.env.BASE_URL,renderer});
    vehicleLibrary=new VehicleLibrary({registry,assetLoader,renderer,baseUrl:import.meta.env.BASE_URL});
    const r=await vehicleLibrary.preload();
    console.log(`Voertuigassets: ${r.loaded}/${r.total} modellen geladen${r.errors?`, ${r.errors} fouten`:''}`);
  }catch(err){
    console.warn('Vehicle Asset Pipeline niet beschikbaar; parametrische voertuigen worden gebruikt.',err);
    vehicleLibrary=null;
  }
  try{prewarmProceduralVehicles();}catch{}
}
function makeVehicleMesh(type,colorHex,isPolice,modelId=null){
  if(type==='truck'||type==='bus')return makeProceduralVehicleModel(type,colorHex,{police:isPolice});
  const taxi=type==='taxi';
  if(vehicleLibrary){
    try{
      const mesh=vehicleLibrary.createForType(type,{color:isPolice?0xf4f6f8:(colorHex??0x9aa0a6),police:isPolice,taxi,modelId});
      if(mesh)return mesh;
    }catch(err){console.warn('Voertuigmodel maken mislukt',err);}
  }
  return makeProceduralVehicleModel(isPolice?'estate':type,isPolice?0xf4f6f8:colorHex,{police:isPolice});
}
let nextVehicleId=0;
function spawnVehicle(type,x,z,yaw,driver,colorHex,isPolice=false,y,modelId=null){
  const mesh=makeVehicleMesh(type,colorHex,isPolice,modelId);
  mesh.position.set(x,groundHeight(x,z,y),z);mesh.rotation.y=yaw;
  scene.add(mesh);
  const info=mesh.userData.vehicleModel;
  const def=info?.def;
  const vs=VSPECS[info?.class||type]||VSPECS.hatch;
  const spec=def?{max:def.maxSpeed,acc:def.accel,len:def.body.L,wid:def.body.W}:{max:isPolice?34:vs.max,acc:isPolice?15:vs.acc,len:vs.L,wid:vs.W};
  const v={
    id:++nextVehicleId,
    group:mesh,type:def?.style||type,yaw,speed:0,steer:0,health:100,
    maxSpeed:spec.max*(isPolice?1.18:rand(.92,1.05)),accel:spec.acc,len:spec.len,wid:spec.wid,
    driver,color:colorHex,isPolice,
    modelId:info?.id||null,modelName:info?.name||TYPE_NAMES[def?.style||type]||'wagen',plate:info?.plate||null,
    engineProfile:def?.engine||null,mass:def?.mass||1200,
    node:null,prevNode:null,targetNode:null,path:null,pathIdx:0,
    stuckT:0,reverseT:0,hitCool:0,smokeT:0,hornT:rand(4,20),
    desiredSpeed:0,marked:false,wrecked:false,controls:null,
  };
  v.controls=createVehicleControls(v,def||{style:def?.style||type,inventoryL:40});
  mesh.userData.vehicle=v;
  vehicles.push(v);
  return v;
}
function removeVehicle(v){
  if(!v)return;
  scene.remove(v.group);
  const i=vehicles.indexOf(v);if(i>=0)vehicles.splice(i,1);
}
function vehicleById(id){return vehicles.find(v=>v.id===id)||null;}
function vehicleState(v){
  if(!v)return null;
  const p=v.group.userData.parts||{};
  return {
    id:v.id,model:v.modelId,modelName:v.modelName,plate:v.plate || v.controls?.plate,
    driver:v.driver,police:!!v.isPolice,type:v.type,health:+v.health.toFixed(1),wrecked:!!v.wrecked,
    position:[+v.group.position.x.toFixed(3),+v.group.position.y.toFixed(3),+v.group.position.z.toFixed(3)],
    yaw:+v.yaw.toFixed(4),speed:+v.speed.toFixed(3),maxSpeed:+v.maxSpeed.toFixed(2),accel:+v.accel.toFixed(2),
    dimensions:{length:v.len,width:v.wid},lod:p.lodLevel??0,wheels:(p.wheels||[]).length,
    seats:p.seatOffsets||{},cabZ:p.cabZ??0,
    controls:v.controls?.state()||null,
    pivots:{doors:(p.doors||[]).map(d=>d.id),hood:!!p.hood,trunk:!!p.trunk,mirrors:(p.mirrors||[]).map(m=>m.id),steeringWheel:!!p.steeringWheel},
  };
}
function spawnVehicleModel(modelId,{x=0,z=0,yaw=0,driver='parked',color=null,police=false,taxi=false,y=null}={}){
  const found=vehicleLibrary?.modelIds().includes(modelId)?modelId:null;
  if(!found)throw new Error('onbekend voertuigmodel '+modelId);
  if(color==null)color=vehicleLibrary.def(found)?.paint??0x9aa0a6;
  const v=spawnVehicle(taxi?'taxi':'hatch',x,z,yaw,driver,color,police,y,found);
  if(taxi)v.controls?.setIndicator(null);
  return v;
}
function vehicleForward(v){return new THREE.Vector3(Math.sin(v.yaw),0,Math.cos(v.yaw));}
function vehicleRight(v){return new THREE.Vector3(Math.cos(v.yaw),0,-Math.sin(v.yaw));}
// herbruikbare hulpobjecten voor de hoofdlus (voorkomt honderden Vector3-allocaties per frame = GC-haperingen)
const _vehTmp={x:0,z:0,y:0},_smokePos=new THREE.Vector3();
const _obsBlocker={x:0,z:0,spd:0},_steer={steer:0,diff:0,dist:0},_collF={x:0,z:0};
const _driveCtrl={throttle:0,steer:0,handbrake:false},_noCtrl={throttle:0,steer:0,handbrake:false};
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
    for(const v of vehicles)if(dist2d(x,z,v.group.position.x,v.group.position.z)<4.2&&(y===undefined||Math.abs(v.group.position.y-y)<2)){clash=true;break;}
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
/* ================= SPELER / STATUS ================= */
const G={
  started:false,paused:false,mapOpen:false,dead:false,
  timeMinutes:14*60+12,elapsed:0,
  wantedPoints:0,hiddenT:0,busted:0,bustedWarned:false,
  radioName:'',saveDirty:false,saveT:0,
  crimeCool:{},ambientTalkT:8,aiming:false,
};
const CAM={yaw:2.6,pitch:.13,dist:4.2,targetDist:4.2,shake:0,autoT:0,targetPos:new THREE.Vector3(),init:false};
const player={
  group:null,ch:null,yaw:Math.PI,mode:'foot',vehicle:null,
  health:100,armor:0,walkPhase:0,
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
  const st=LOC.start||{x:SPAWN.x,y:0,z:SPAWN.z,yaw:SPAWN.yaw};
  player.yaw=st.startYaw??st.yaw;
  player.baseY=st.y;
  player.group.position.set(st.x,st.y+.116,st.z);
  player.group.rotation.y=player.yaw;
  player.lastPos.copy(player.group.position);
  scene.add(player.group);
}
/* Geldsysteem (euro): zie src/game/money.js. player.money blijft als alias voor oude code/tests. */
const wallet=createWallet();
Object.defineProperty(player,'money',{get:()=>wallet.balance,set:v=>wallet.set(v)});
wallet.onChange(()=>{G.saveDirty=true;});
/* Vastgoed (src/game/property.js): koopwoningen in de Maastoren, eigendom gaat mee in de savegame */
const properties=createPropertyStore({wallet});
properties.onChange(()=>{G.saveDirty=true;});
function addMoney(n,quiet=false,reason=''){
  if(n>=0){const got=wallet.earn(n,reason);if(got>0&&!quiet)AudioSys.cash();return got;}
  return wallet.take(-n,reason);
}
function spendMoney(n,reason=''){return wallet.spend(n,reason);}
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
  v.controls?.wreck();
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
  if(!cur||!nxt){ped.toX=ped.group.position.x;ped.toZ=ped.group.position.z;return;}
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
    if(ped.crimeRetired){scene.remove(ped.group);ped.retired=true;continue;}
    if((ped.crashed&&distance>180)||(ped.bike&&(distance>240||life.dead&&distance>75))){
      scene.remove(ped.group);
      if(ped.bike)scene.remove(ped.bike.group);
      ped.retired=true;continue;
    }
    if(ped.crimeAnchored&&ped.state!=='down'){
      const a=ped.crimeAnchor;if(!a)continue;
      pos.x=a.x;pos.z=a.z;pos.y=(a.y??0)+.116;
      ped.pauseT=ped.crimeTalking?999:0;
      if(ped.crimeTalking){
        const pp=player.group.position;
        const targetYaw=Math.atan2(pp.x-pos.x,pp.z-pos.z);
        ped.yaw=angleLerp(ped.yaw,targetYaw,clamp(dt*7,0,1));
      }else{
        ped.yaw=angleLerp(ped.yaw,a.yaw??ped.yaw,clamp(dt*4,0,1));
        if(ped.ch.want!=='sit')ped.ch.want='idle';
      }
      ped.group.rotation.set(0,ped.yaw,0);
      if(ped.group.crashed){/* niet van toepassing */}
      ped.group.visible=true;
      continue;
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
    let moveX=0,moveZ=0,hasMove=false,moveSpeed=ped.speed;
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
      if(goal!==pos){
        const gx=goal.x-pos.x,gz=goal.z-pos.z,L=Math.hypot(gx,gz)||1;
        moveX=gx/L;moveZ=gz/L;hasMove=true;
      }else poseReset(ped.ch);
    }else if(ped.state==='flee'){
      ped.stateT-=dt;
      moveX=ped.fleeDir.x;moveZ=ped.fleeDir.z;hasMove=true;moveSpeed=4.4;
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
      pedTargetPoint(ped);
      const dx=ped.toX-pos.x,dz=ped.toZ-pos.z,d=Math.hypot(dx,dz);
      if(d<2.2){
        ped.prevKey=ped.nodeKey;ped.nodeKey=ped.targetKey;ped.segFrom=null;
        const nn=nodes.get(ped.nodeKey);
        const nxt=pickPedTarget(nn,ped.prevKey);ped.targetKey=nxt.nextKey;
      }else{
        moveX=dx/d;moveZ=dz/d;hasMove=true;
        // auto's ontwijken: opzij stappen als een auto nadert
        for(const v of vehicles){
          if(Math.abs(v.speed)<2)continue;
          const sv=Math.sin(v.yaw),cv=Math.cos(v.yaw);
          const fx=sv,fz=cv,rx=cv,rz=-sv;
          const relx=pos.x-v.group.position.x,relz=pos.z-v.group.position.z;
          const ahead=relx*fx+relz*fz,lat=relx*rx+relz*rz;
          if(ahead>0&&ahead<9&&Math.abs(lat)<3){
            const sgn=Math.sign(lat||1);
            moveX=rx*sgn;moveZ=rz*sgn;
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
      ped.pauseT-=dt;hasMove=false;
      ped.yaw=angleLerp(ped.yaw,Math.atan2(pp.x-pos.x,pp.z-pos.z),clamp(dt*6,0,1));
      ped.group.rotation.y=ped.yaw;
    }
    if(hasMove){
      moveSpeed*=life.mobility;
      if(life.wounds.linkerbeen+life.wounds.rechterbeen>10)moveSpeed*=.75+.25*Math.sin(life.elapsedClock*6);
      ped.effort=moveSpeed/1.4;
      const targetYaw=Math.atan2(moveX,moveZ);
      ped.yaw=angleLerp(ped.yaw,targetYaw,clamp(dt*8,0,1));
      pos.x+=moveX*moveSpeed*dt;pos.z+=moveZ*moveSpeed*dt;
      ped.phase+=dt*moveSpeed*2.4;
      animateWalk(ped.ch,ped.phase,ped.state==='flee'?1.25:.9);
      ped.group.rotation.y=ped.yaw;
    }
    if(collideCircle(pos,.45)&&moveSpeed>4&&hasMove){
      knockPed(ped,false,moveSpeed);continue;
    }
    clampToWorld(pos,6);
    if(inWater(pos.x,pos.z,pos.y)){pos.x-=(hasMove?moveX:0)*moveSpeed*dt*1.5;pos.z-=(hasMove?moveZ:0)*moveSpeed*dt*1.5;ped.segFrom=null;ped.side*=-1;}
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
function makePickupMesh(type,amount=0,extra={}){
  const g=new THREE.Group();
  if(type==='cash'){
    // eurobiljetten en -munten naar bedrag (src/game/euro-models.js); tas bij onleesbaar/0 bedrag
    if(amount>0){const pile=makeCashPile(amount);pile.position.y=.3;g.add(pile);}
    else{
      const bag=new THREE.Mesh(new THREE.CylinderGeometry(.32,.42,.6,9),pickupMeshMats.cash);bag.position.y=.5;bag.castShadow=true;g.add(bag);
      const knot=new THREE.Mesh(new THREE.CylinderGeometry(.14,.22,.22,7),pickupMeshMats.cash);knot.position.y=.88;g.add(knot);
    }
  }else if(type==='health'){
    box(.75,.75,.5,pickupMeshMats.health,0,.55,0,g);
    const c1=new THREE.Mesh(new THREE.BoxGeometry(.2,.55,.06),new THREE.MeshBasicMaterial({color:0xff2233}));c1.position.set(0,.55,.28);g.add(c1);
    const c2=new THREE.Mesh(new THREE.BoxGeometry(.55,.2,.06),new THREE.MeshBasicMaterial({color:0xff2233}));c2.position.set(0,.55,.28);g.add(c2);
  }else if(type==='weapon'){
    const model=makeWeaponModel(extra.weaponId);
    if(model){model.scale.setScalar(1.65);model.position.y=.62;model.rotation.y=.5;g.add(model);}
  }else if(type==='ammo'){
    box(.56,.32,.36,new THREE.MeshStandardMaterial({color:0x4b5a2a,roughness:.72}),0,.34,0,g);
    box(.58,.05,.38,new THREE.MeshStandardMaterial({color:0x2e3a1a,roughness:.7}),0,.52,0,g);
    for(let i=0;i<3;i++)box(.06,.15,.06,new THREE.MeshStandardMaterial({color:0xd8a83a,metalness:.55,roughness:.4}),-.15+i*.15,.62,0,g);
  }else if(type==='product'){
    const model=makeProductProp(extra.product||'green',1.5);model.position.y=.15;g.add(model);
  }else{
    box(.62,.8,.4,pickupMeshMats.armor,0,.6,0,g);
    const shieldTex=signTexture('★',{bg:'#0a2a66',fg:'#bfe3ff',w:96,h:96});
    const sp=new THREE.Mesh(new THREE.PlaneGeometry(.5,.5),new THREE.MeshBasicMaterial({map:shieldTex}));sp.position.set(0,.62,.22);g.add(sp);
  }
  const glow=glowSprite(type==='cash'?'rgba(80,255,140,.55)':type==='health'?'rgba(255,90,110,.55)':type==='weapon'?'rgba(255,160,60,.6)':type==='ammo'?'rgba(255,225,90,.55)':type==='product'?'rgba(255,205,110,.6)':'rgba(90,170,255,.55)');
  glow.scale.set(2.4,2.4,1);glow.position.y=.6;g.add(glow);
  return g;
}
function addPickup(type,x,z,amount=0,respawn=18,extra={}){
  const mesh=makePickupMesh(type,amount,extra);
  mesh.position.set(x,groundHeight(x,z),z);
  scene.add(mesh);
  const p={mesh,type,x,z,amount,active:true,respawnT:0,respawnTime:respawn,phase:rand(10),...extra};
  pickups.push(p);return p;
}
function addPickupNear(type,x,z,amount,respawn,extra={}){
  for(const [dx,dz] of [[0,0],[3,0],[-3,0],[0,3],[0,-3],[3,3],[-3,3],[3,-3],[-3,-3],[6,0],[-6,0],[0,6],[0,-6]]){
    const px=x+dx,pz=z+dz;
    if(inWater(px,pz)||pointInAnyCollider(px,pz,1))continue;
    return addPickup(type,px,pz,amount,respawn,extra);
  }
  return null;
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
  // Wapens en munitie: shotgun bij de EHBO-post, uzi bij het kogelvrije vest, patronen bij de start
  addPickupNear('weapon',102,-26,0,75,{weaponId:'shotgun'});
  addPickupNear('ammo',106,-23,24,26);
  addPickupNear('weapon',-104,64,0,75,{weaponId:'smg'});
  addPickupNear('ammo',-100,67,36,26);
  if(LOC.start)addPickupNear('ammo',LOC.start.x,LOC.start.z,24,26);
  for(let i=0;i<12;i++){
    const n=choice(nodeList);
    const x=n.x+rand(-8,8),z=n.z+rand(-8,8);
    if(inWater(x,z)||pointInAnyCollider(x,z,2))continue;
    addPickup('cash',x,z,randInt(10,50),12);
  }
  for(let i=0;i<5;i++){
    const n=choice(nodeList);
    const x=n.x+rand(-8,8),z=n.z+rand(-8,8);
    if(inWater(x,z)||pointInAnyCollider(x,z,2))continue;
    addPickup('ammo',x,z,randInt(12,30),30);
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
function aheadOf(px,pz,fx,fz,x,z,r){
  const ax=x-px,az=z-pz,f=ax*fx+az*fz,l=Math.abs(-ax*fz+az*fx);
  return f>0&&f<7&&l<r?f:99;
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
    for(const v of vehicles){const f=aheadOf(pos.x,pos.z,fx,fz,v.group.position.x,v.group.position.z,v.wid/2+.7);if(f<99)vT=Math.min(vT,Math.max(0,(f-v.len/2-1)*1.2));}
    {const f=aheadOf(pos.x,pos.z,fx,fz,player.group.position.x,player.group.position.z,1);if(f<99)vT=Math.min(vT,Math.max(0,(f-1.5)*1.2));}
    for(const t of TRAMC){const f=aheadOf(pos.x,pos.z,fx,fz,t.x,t.z,1.6);if(f<99)vT=Math.min(vT,Math.max(0,(f-2)*1.2));}
    for(let j=0;j<cyclists.length;j++){if(j===i)continue;const o=cyclists[j].group.position;const f=aheadOf(pos.x,pos.z,fx,fz,o.x,o.z,.8);if(f<99)vT=Math.min(vT,Math.max(0,(f-2.2)*1.5));}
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
      const pf=Math.sin(pv.yaw),pr=Math.cos(pv.yaw),a=vx*pf+vz*pr,l=Math.abs(-vx*pr+vz*pf);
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
    if(p.coolUntil&&G.elapsed<p.coolUntil)continue;
    p.mesh.rotation.y+=dt*1.8;
    p.mesh.position.y=groundHeight(p.x,p.z)+Math.sin(t*2.4+p.phase)*.16+.18;
    const d=dist2d(pp.x,pp.z,p.x,p.z);
    const rr=inCar?3.1:1.7;
    if(d<rr){
      if(p.type==='product'){
        const res=crime?.addGoods(p.product,p.amount,p.quality);
        if(!res?.ok){if(res?.reason==='vol')showToastSmall('Je tas is vol.');continue;}
        AudioSys.pickup();G.saveDirty=true;showToastSmall(`${p.name||'Product'} opgepakt`);
      }else if(p.type==='cash'){
        addMoney(p.amount,true,'gevonden geld');AudioSys.cash();
        showToastSmall('+ '+formatEuro(p.amount));
      }else if(p.type==='health'){
        if(player.health>=99){continue;}
        healPlayer(p.amount);showToastSmall('+ LEVEN');
      }else if(p.type==='weapon'){
        const res=weaponState.addWeapon(p.weaponId);
        if(!res.added&&res.ammo<=0){continue;} // al bezeten en volle voorraad: laten liggen
        syncWeaponInventory();syncWeaponView();
        AudioSys.pickup();G.saveDirty=true;
        showToastSmall(res.added?WEAPONS[p.weaponId].name+' opgepakt':'+ '+res.ammo+' PATRONEN');
      }else if(p.type==='ammo'){
        const res=weaponState.addAmmo(p.amount);
        if(res.added<=0){continue;}
        syncWeaponInventory();
        AudioSys.pickup();G.saveDirty=true;
        showToastSmall('+ '+res.added+' PATRONEN');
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
let touchJumpQueued=false,touchFireHeld=false;
const INPUT={enabled:true};   // false tijdens editor-modus (src/editor)
addEventListener('keydown',e=>{
  if(!INPUT.enabled)return;
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();
  if(crimeUI&&crimeUI.isOpen){crimeUI.key(e);e.preventDefault();return;}
  if(mtUI&&(mtUI.isOpen||mtUI.busy)){if(mtUI.isOpen)mtUI.key(e);e.preventDefault();return;}
  keys[e.code]=true;
  if(!G.started||G.paused&&e.code!=='Escape'&&e.code!=='KeyP')return;
  if(!e.repeat){
    if(e.code==='Digit1'||e.code==='Numpad1')selectWeaponByIndex(0);
    else if(e.code==='Digit2'||e.code==='Numpad2')selectWeaponByIndex(1);
    else if(e.code==='Digit3'||e.code==='Numpad3')selectWeaponByIndex(2);
    else if(e.code==='Digit4'||e.code==='Numpad4')selectWeaponByIndex(3);
    else if(e.code==='KeyQ')cycleWeapon();
    else if(e.code==='KeyC')beginReload();
  }
  if(e.code==='KeyN'&&!e.repeat){crimeUI?.toggle('phone');return;}
  if(e.code==='KeyE'&&!e.repeat){
    const mtHere=mtSpot.lift||(mtSpot.bed&&properties.owns(mtSpot.property));
    if(mtHere){if(!maastorenAction())crimeActionKey();}
    else if(!crimeActionKey())maastorenAction();
  }
  if(e.code==='Space'&&player.mode==='foot'&&!e.repeat)player.jumpQueued=true;
  if(e.code==='KeyF'&&!e.repeat)toggleVehicleAction();
  if(e.code==='KeyO'&&!e.repeat)vehicleDoorKey('door_FL');
  if(e.code==='KeyU'&&!e.repeat)vehicleDoorKey('door_FR');
  if(e.code==='KeyK'&&!e.repeat)vehiclePartKey('hood');
  if(e.code==='KeyL'&&!e.repeat)vehiclePartKey('trunk');
  if(e.code==='KeyI'&&!e.repeat)vehicleLightsKey();
  if(e.code==='KeyZ'&&!e.repeat)vehicleIndicatorKey('left');
  if(e.code==='KeyX'&&!e.repeat)vehicleIndicatorKey('right');
  if(e.code==='KeyJ'&&!e.repeat)vehicleMirrorKey();
  if(e.code==='KeyB'&&!e.repeat)vehicleInventoryKey();
  if(e.code==='KeyR'&&!e.repeat)cycleRadioStation();
  if(e.code==='KeyM'&&!e.repeat)toggleBigMap();
  if(e.code==='KeyH'&&!e.repeat)AudioSys.horn();
  if((e.code==='Escape'||e.code==='KeyP')&&!e.repeat){
    if(G.mapOpen)toggleBigMap(false);else setPaused(!G.paused);
  }
});
addEventListener('keyup',e=>{keys[e.code]=false;});
addEventListener('blur',()=>{for(const k in keys)keys[k]=false;G.aiming=false;touchFireHeld=false;camDrag=null;});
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
// Wapens: status in src/game/weapons.js; de wiel-items tonen/selecteren het wapen.
const weaponState=createWeaponState();
const weaponItems={};
for(const def of Object.values(WEAPONS)){
  const item={slot:def.slot,id:'w:'+def.id,name:def.name,category:def.category,model:null,quantity:0,
    quantityLabel:'',noSave:true,icon:def.icon,description:def.description,
    action:()=>equipWeapon(def.id)};
  weaponItems[def.id]=item;
}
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
},Object.values(weaponItems));
syncWeaponInventory();
const wheel=mountWheel(inventory,()=>G.started&&!G.dead&&!G.paused&&!G.mapOpen&&!(crimeUI&&crimeUI.isOpen),()=>{
  camDrag=null;
  player.jumpQueued=touchJumpQueued=false;
  joy.active=false;
  G.aiming=false;touchFireHeld=false;
  for(const key in keys)keys[key]=false;
});
/* ================= CRIMINEEL HANDELSSYSTEEM: KOPPELING ================= */
const CRIME_SEED=Number(new URLSearchParams(location.search).get('crimeSeed'))||1337;
function crimeAnchorPos(anchor){
  if(!anchor)return null;
  if(crimeWorld){const d=crimeWorld.getDoorAnchor(anchor);if(d)return {x:d.x,z:d.z};}
  if(LOC&&LOC[anchor])return {x:LOC[anchor].x,z:LOC[anchor].z};
  return null;
}
function crimeSound(name){
  const fn={cash:()=>AudioSys.cash(),message:()=>AudioSys.message(),call:()=>AudioSys.ring(),ring:()=>AudioSys.ring(),talk:()=>AudioSys.talk(),
    machine:()=>AudioSys.machine(),'machine-start':()=>AudioSys.machine(),malfunction:()=>AudioSys.malfunction(),repair:()=>AudioSys.repair(),
    door:()=>AudioSys.door(),cabinet:()=>AudioSys.cabinet(),pickup:()=>AudioSys.pickup(),unlock:()=>AudioSys.unlock(),
    mission:()=>AudioSys.missionDone(),fail:()=>AudioSys.missionFail(),police:()=>AudioSys.warning(),warning:()=>AudioSys.warning(),
    conflict:()=>AudioSys.conflict(),step:()=>AudioSys.step()}[name];
  if(fn)fn();
}
function crimeSetup(){
  if(crime)return;
  crime=createCrimeSystem({wallet,inventory,seed:CRIME_SEED,hooks:{
    getPlayerPos:()=>({x:player.group.position.x,y:player.group.position.y,z:player.group.position.z}),
    locationPosition:anchor=>crimeAnchorPos(anchor),
    isDead:()=>G.dead,isPaused:()=>G.paused,
    markDirty:()=>{G.saveDirty=true;},
    saveGame:()=>saveGame(),
    showSubtitle:(text,dur,who)=>showSubtitle(text,dur,who),
    showToast:(big,small,dur)=>showToast(big,small,dur),
    addCrime:(points,label)=>addCrime(points,label),
    playerBusted:()=>onPlayerBusted(),
    damagePlayer:(amount,pos)=>damagePlayer(amount,pos),
    reportIncident:ped=>{if(ped)reportIncident(ped);},
    playSound:name=>crimeSound(name),
    closeOverlays:()=>{crimeUI?.close();wheel.cancel();if(mtUI?.isOpen)mtUI.close();},
    playGesture:(ped,kind)=>{if(!ped)return;ped.pauseT=Math.max(ped.pauseT||0,1.1);if(kind==='wave'||kind==='deny')playGesture(ped.ch,kind);else playCrimeGesture(ped,kind);},
    npcTalkStart:ped=>{if(!ped)return;ped.crimeTalking=true;ped.pauseT=999;clearCrimeGesture(ped.ch);if(ped.ch?.real)ped.ch.want='idle';},
    npcTalkEnd:ped=>{if(!ped)return;ped.crimeTalking=false;if(!ped.crimeAnchored)ped.pauseT=0;clearCrimeGesture(ped.ch);if(ped.ch?.real)ped.ch.want='idle';},
    npcWalkAway:(ped,conflict)=>{if(!ped)return;ped.crimeTalking=false;if(conflict){playCrimeGesture(ped,'angry',{duration:2.6});CAM.shake=Math.max(CAM.shake,.25);AudioSys.conflict();}if(!ped.crimeAnchored){ped.pauseT=0;startPedFlee(ped,player.group.position);}},
    conflict:(ped,profile,stage)=>{if(ped)playCrimeGesture(ped,'angry',{duration:2.8});},
    emitConflict:ped=>{
      if(!ped)return;
      for(const other of peds){
        if(other===ped||other.state==='down')continue;
        const d=dist2d(other.group.position.x,other.group.position.z,ped.group.position.x,ped.group.position.z);
        if(d>20)continue;
        if(other.isCop){addCrime(30,'openlijke ruzie');}
        else if(Math.random()<.6){witness(other.life,ped,false);other.pauseT=Math.max(other.pauseT||0,.7);}
      }
    },
    countWitnesses:ped=>{let n=0;const pp=ped?.group?.position||player.group.position;for(const other of peds){if(other===ped||other.isCop||other.state==='down')continue;if(dist2d(other.group.position.x,other.group.position.z,pp.x,pp.z)<24)n++;}return n;},
    cashFx:pos=>{if(!pos)return;spawnBurst(new THREE.Vector3(pos.x,pos.y+1.2,pos.z),0x7dff9a,7,1.8,.7,.55,-1,1.2);},
    dropProduct:lot=>{
      const pp=player.group.position,fx=Math.sin(player.yaw),fz=Math.cos(player.yaw);
      const x=pp.x+fx*2.1,z=pp.z+fz*2.1;
      const p=addPickup('product',x,z,lot.qty,1e9,{product:lot.product,quality:lot.quality,name:lot.name,coolUntil:G.elapsed+2.2,noRespawn:true});
      if(p)p.mesh.position.y=groundHeight(x,z)+.1;
    },
    getPlayerVehicle:()=>player.vehicle,
    getVehicleCandidate:()=>player.enterCandidate,
    getVehicleById:id=>vehicles.find(v=>v.id===+id||v.id===id)||null,
    hasVehicle:()=>!!(player.vehicle||player.enterCandidate),
    enterBusinessInterior:(id,def)=>enterCrimeInterior(id,def),
    exitBusinessInterior:(id)=>{crimeWorld?.exit();crimePeds?.removeInteriorPeds();},
    canEnterBusiness:id=>{
      if(player.mode!=='foot')return false;
      const a=crimeWorld?.getDoorAnchor(id);if(!a)return false;
      return dist2d(player.group.position.x,player.group.position.z,a.x,a.z)<=6.5;
    },
    conversationExpired:sid=>crimeUI?.closeInteractionIf?.(sid),
    onNotify:notif=>{crimeUI?.notify(notif);},
  }});
  crimeUI=createCrimeUI(crime,{
    onOpen:()=>{for(const key in keys)keys[key]=false;camDrag=null;G.aiming=false;touchFireHeld=false;joy.active=false;},
    onClose:()=>{},
  });
  crime.onEvent(ev=>{
    if(ev.type==='toast')showToast(ev.big,ev.small,ev.duration||2200);
    else if(ev.type==='level-up')AudioSys.reputation();
    else if(ev.type==='sale'||ev.type==='refresh'||ev.type==='restore')crimeUI?.updateBadge?.();
    else if(ev.type==='mission-choice')showSubtitle('Maak je keuze voor de opdracht via je telefoon (N).',3000,'OPDRACHT');
    else if(ev.type==='refresh'&&crimeWorld?.active){/* interieurvisuals volgen in update */}
  });
  window.__crime=crime;
  window.__crimeUI=crimeUI;
}
function nearestCrimeNpc(){
  if(player.mode!=='foot'||G.dead)return null;
  const pp=player.group.position;let best=null,bd=CRIME_CONFIG.interactions.reach;
  for(const ped of peds){
    if(ped.isCop||ped.state==='down'||ped.crimeRetired)continue;
    if(ped.crimeEmployeeId&&!ped.crimeAnchored)continue;
    const d=dist2d(ped.group.position.x,ped.group.position.z,pp.x,pp.z);
    if(d<bd){bd=d;best=ped;}
  }
  return best;
}
function crimeNearbyAction(){
  if(!crime||!G.started||G.dead||player.mode!=='foot')return null;
  if(crimeWorld?.inside){
    const pos=player.group.position;
    const pt=crimeWorld.nearestPoint(pos);
    let best=pt?{kind:'interior',pt,distance:pt.distance}:null;
    let bd=best?best.distance:CRIME_CONFIG.interactions.interiorReach;
    for(const ped of peds){
      if(!ped.crimeEmployeeId||ped.crimeRetired||ped.state==='down')continue;
      const d=dist2d(pos.x,pos.z,ped.group.position.x,ped.group.position.z);
      if(d<bd){bd=d;best={kind:'ped',ped,distance:d};}
    }
    return best;
  }
  const pos=player.group.position;
  const door=crimeWorld?.nearestOutsideDoor(pos,3.4)||null;
  const ped=nearestCrimeNpc();
  const pd=ped?dist2d(pos.x,pos.z,ped.group.position.x,ped.group.position.z):999;
  if(door&&door.distance<=pd)return {kind:'door',door};
  if(ped)return {kind:'ped',ped,distance:pd};
  return null;
}
function crimePromptText(){
  if(!crime||!G.started||G.dead)return '';
  if(crimeUI&&crimeUI.isOpen)return '';
  if(player.mode!=='foot')return '';
  const act=crimeNearbyAction();
  if(!act)return '';
  if(act.kind==='interior')return act.pt.prompt;
  if(act.kind==='door'){
    const def=getBusinessDef(act.door.id);const biz=crime.state.businesses?.[act.door.id];
    if(biz?.owned)return `[E] Binnengaan — ${def.name}`;
    return `[E] Bekijken — ${def.name}`;
  }
  if(act.kind==='ped'){
    const name=crime.promptNameForPed(act.ped);
    return name?`[E] Aanspreken — ${name}`:'[E] Aanspreken';
  }
  return '';
}
function handleInteriorPoint(pt){
  if(!pt||!crime?.insideBusiness)return false;
  const bizId=crime.insideBusiness,def=getBusinessDef(bizId);
  if(pt.kind==='exit'){leaveBusinessInterior();return true;}
  if(pt.kind==='light'){const on=crimeWorld.toggleLight();AudioSys.beep(900,.04,'square',.05);showToastSmall(on?'Licht aan':'Licht uit');return true;}
  if(pt.kind==='storage'){crimeWorld.toggleCabinet();AudioSys.cabinet();crimeUI?.openSection('business',{params:{bizId}});return true;}
  if(pt.kind==='computer'||pt.kind==='office'){crimeUI?.openSection('business',{params:{bizId}});return true;}
  if(pt.kind==='production'||pt.kind==='machine'||pt.kind==='workbench'){crimeUI?.openSection('production',{params:{bizId}});return true;}
  return false;
}
function crimeActionKey(){
  if(!crime||!G.started||G.paused||G.dead||crimeUI?.isOpen)return false;
  if(player.mode!=='foot')return false;
  const act=crimeNearbyAction();
  if(!act)return false;
  if(act.kind==='interior')return handleInteriorPoint(act.pt);
  if(act.kind==='door'){
    const door=act.door;
    const biz=crime.state.businesses?.[door.id];
    if(!biz?.owned){crimeUI?.openSection('business',{params:{bizId:door.id}});return true;}
    const r=crime.enterBusiness(door.id);
    if(!r.ok){showToastSmall(r.reason==='geschorst'?'Dit pand is tijdelijk geschorst.':'Kan niet naar binnen.');return true;}
    return true;
  }
  if(act.kind==='ped'){
    const res=crime.startConversation(act.ped);
    if(res?.ok){crimeUI?.openInteraction(res.sessionId);return true;}
  }
  return false;
}
function enterCrimeInterior(id,def){
  if(!crimeWorld)return false;
  const biz=crime.state.businesses?.[id];if(!biz)return false;
  if(player.mode==='car')exitVehicle(true);
  const res=crimeWorld.enter(id,def,biz,crime.state);
  if(!res?.ok)return false;
  wheel.cancel();crimeUI?.close();
  const sp=res.spawn;
  teleportPlayer(sp.x,sp.z,sp.yaw);
  player.baseY=0;player.group.position.y=.116;player.jumpY=0;player.vy=0;player.onGround=true;
  CAM.yaw=sp.yaw+Math.PI;CAM.init=false;CAM.clearance=undefined;
  crimePeds?.syncInterior();
  AudioSys.door();
  showToast('BINNEN',def.name,1900);
  return true;
}
function leaveBusinessInterior(){
  if(!crimeWorld?.inside)return false;
  const id=crime?.insideBusiness||crimeWorld.active?.bizId;
  const a=crimeWorld.getDoorAnchor(id);
  crime?.exitBusiness();
  crimeWorld.exit();crimePeds?.removeInteriorPeds();
  if(a){teleportPlayer(a.x+(Math.sin(a.yaw||0)*.6),a.z+(Math.cos(a.yaw||0)*.6),a.yaw||0);}
  AudioSys.door();
  return true;
}
let crimeObjectiveKey='';
function updateCrimeMission(){
  if(!crime)return;
  const active=crime.missionsView().active;
  if(active){
    if(!crimeMainPaused){crimeMainPaused=true;hideMarker();}
    const next=active.objectives.find(o=>!o.done);
    const desc=active.status==='keuze'?'Maak je keuze via je telefoon (N).':(next?`${next.label} — voortgang ${next.progress}`:'Opdracht wordt afgerond…');
    const key=active.id+'|'+active.status+'|'+(next?next.id+':'+next.progress:'')+'|'+active.objectives.filter(o=>o.done).length;
    if(crimeObjectiveKey!==key){crimeObjectiveKey=key;setObjective(active.title,desc);}
    crime.checkMissionPosition?.();
    const target=crime.missionTarget();
    if(target?.position){
      setMarker(target.position.x,target.position.z,target.type==='contact'?'generic':'flag',0xffca71);
    }
  }else if(crimeMainPaused){
    crimeMainPaused=false;crimeObjectiveKey='';
    if(mission.def&&!G.dead){resetMissionToStart();}
    else hideMarker();
  }
}
crimeSetup();
renderer.domElement.addEventListener('pointerdown',e=>{
  if(!INPUT.enabled||crimeUI?.isOpen)return;
  if(e.button===2){G.aiming=true;renderer.domElement.setPointerCapture(e.pointerId);return;}
  if(e.button!==0)return;
  camDrag={x:e.clientX,y:e.clientY,moved:0,t:performance.now(),id:e.pointerId,fired:false};
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener('pointermove',e=>{
  if(!INPUT.enabled||crimeUI?.isOpen)return;
  if(!camDrag||e.pointerId!==camDrag.id)return;
  const dx=e.clientX-camDrag.x,dy=e.clientY-camDrag.y;
  camDrag.x=e.clientX;camDrag.y=e.clientY;
  camDrag.moved+=Math.abs(dx)+Math.abs(dy);
  CAM.yaw-=dx*.0052;
  CAM.pitch=clamp(CAM.pitch+dy*.004,-.35,1.2);
  CAM.autoT=2.2;
});
renderer.domElement.addEventListener('pointerup',e=>{
  if(crimeUI?.isOpen){camDrag=null;G.aiming=false;return;}
  if(e.button===2){G.aiming=false;return;}
  if(camDrag&&e.pointerId===camDrag.id){
    const click=camDrag.moved<7&&performance.now()-camDrag.t<380;
    if(click&&!camDrag.fired&&G.started&&!G.paused&&player.mode==='foot')onFootPrimaryAction();
    camDrag=null;
  }
});
renderer.domElement.addEventListener('pointercancel',()=>{camDrag=null;G.aiming=false;});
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
    if(!press){touchFireHeld=false;return;}
    if(!G.started||G.paused||crimeUI?.isOpen)return;
    if(player.mode==='foot'&&(crimeActionKey()||maastorenAction()))return;
    if(player.enterCandidate)toggleVehicleAction();
    else if(player.mode==='foot'){
      onFootPrimaryAction();
      touchFireHeld=WEAPONS[weaponState.equipped].kind==='gun';
    }
  });
  bindBtn('btnWeapon',press=>{if(press&&G.started&&!G.paused)cycleWeapon();});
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
  const wantShadow=!!s.shadowOn;
  if(sunLight.castShadow!==wantShadow){sunLight.castShadow=wantShadow;renderer.shadowMap.needsUpdate=true;}
  if(wantShadow&&sunLight.shadow.mapSize.x!==s.shadowSize){sunLight.shadow.mapSize.set(s.shadowSize,s.shadowSize);if(sunLight.shadow.map){sunLight.shadow.map.dispose();sunLight.shadow.map=null;}renderer.shadowMap.needsUpdate=true;}
  // Let op: niet vermenigvuldigen met de vorige PERF.viewScale (dat maakte de schaal cumulatief kleiner).
  PERF.viewScale=effectiveViewScale(s);PERF.pedLimit=IS_DEV_WORLD?0:s.pedLimit;trafficTarget=IS_DEV_WORLD?0:s.trafficTarget;
  PERF.detailRadius=s.detailRadius??120;PERF.animHzFar=s.animHzFar??4;
  RW.streamScale=Math.max(.55,Math.min(1,PERF.viewScale));
}
applyPerf(perf.state);

const CAM_OVERRIDE={active:false,position:new THREE.Vector3(),target:new THREE.Vector3(),fov:56};
const _camFocus=new THREE.Vector3(),_camOff=new THREE.Vector3(),_camPos=new THREE.Vector3();
const _camFollow={dist:0,targetPos:null,clearance:undefined};
function rcCameraLook(v,{distance=5.2,height=1.65,fov=58}={}){
  const p=v.group.position,fx=Math.sin(v.yaw),fz=Math.cos(v.yaw);
  CAM_OVERRIDE.active=true;
  CAM_OVERRIDE.position.set(p.x-fx*distance,p.y+height,p.z-fz*distance);
  CAM_OVERRIDE.target.set(p.x,p.y+.72,p.z);
  CAM_OVERRIDE.fov=fov;
  camera.position.copy(CAM_OVERRIDE.position);camera.lookAt(CAM_OVERRIDE.target);
  camera.fov=fov;camera.updateProjectionMatrix();
}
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
  const focus=_camFocus.copy(player.group.position);
  focus.y+=player.mode==='car'?1.25+vlen*.08:1.52+Math.max(0,CAM.dist-4)*.06;
  if(player.mode==='car'){
    const v=player.vehicle,lead=clamp(v.speed*.12,0,3);
    focus.x+=Math.sin(v.yaw)*lead;focus.z+=Math.cos(v.yaw)*lead;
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
  const off=_camOff.set(Math.sin(CAM.yaw)*cp,sp,Math.cos(CAM.yaw)*cp);
  const camPos=_camPos.copy(CAM.targetPos).addScaledVector(off,dist);
  // voorkom door gebouwen/muren camereren: inkorten als het pad een collider kruist
  {
    // botsing met echte panden (dakhoogte-raster) + losse obstakels
    _camFollow.dist=CAM.dist;_camFollow.targetPos=CAM.targetPos;_camFollow.clearance=undefined;
    const rwLimit=(crimeWorld?.inside&&crimeWorld.floorAt(CAM.targetPos.x,CAM.targetPos.z)!=null)
      ? crimeWorld.clipCamera(CAM.targetPos,off,dist)
      : (RW.ready?RW.clipRay(CAM.targetPos,off,dist):dist);
    let limit=Math.min(rwLimit,followDistance(_camFollow,off,colliders,1));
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
const _camFwd=new THREE.Vector3(),_camRight=new THREE.Vector3(),_footDir=new THREE.Vector3();
function updatePlayerFoot(dt){
  const pos=player.group.position;
  player.lastPos.copy(pos);
  const axis=inputAxis();
  camera.getWorldDirection(_camFwd);_camFwd.y=0;_camFwd.normalize();
  _camRight.set(-_camFwd.z,0,_camFwd.x); // rechts van de camera
  const sprint=(keys['ShiftLeft']||keys['ShiftRight'])&&axis.y>0;
  const speed=(sprint?7.4:4.3)*clamp(axis.mag>0?1:0,0,1);
  const mag=axis.mag;
  const dir=_footDir.set(0,0,0);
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
  // wapen vasthouden (procedureel model; realistische personen krijgen ch.aim via people.js)
  if(WEAPONS[weaponState.equipped].kind==='gun'){
    player.ch.aim=1;
    if(!player.ch.real){
      const sway=Math.sin(player.walkPhase)*.025*(player.speedNow>0?1:0);
      player.ch.armR.rotation.set(-1.32-sway,0,-.08);
      player.ch.elbowR.rotation.set(-.24,0,0);
      if(weaponState.equipped==='shotgun'||weaponState.equipped==='smg'){
        player.ch.armL.rotation.set(-1.05+sway*.5,0,.42);
        player.ch.elbowL.rotation.set(-.55,0,0);
      }
    }
  }else player.ch.aim=0;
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
    if(pos.y!==undefined&&Math.abs(v.group.position.y-pos.y)>2)continue; // andere verdieping (garage/bureau)
    const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw);
    for(const s of [1,-1]){
      const cx=v.group.position.x+fx*s*(v.len/2-.9),cz=v.group.position.z+fz*s*(v.len/2-.9);
      const dx=pos.x-cx,dz=pos.z-cz,d=Math.hypot(dx,dz),rr=r+v.wid/2+.15;
      if(d<rr&&d>.001){
        pos.x=cx+dx/d*rr;pos.z=cz+dz/d*rr;
        // geraakt worden door een rijdende auto
        if(Math.abs(v.speed)>6&&G.elapsed-player.lastHurt>0.5){
          damagePlayer(10+Math.abs(v.speed)*.5);
          player.vy=5;if(player.onGround){player.onGround=false;player.jumpY=.2;}
          player.vel.set(fx*v.speed*.7+dx*2,0,fz*v.speed*.7+dz*2);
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
  const fx=Math.sin(player.yaw),fz=Math.cos(player.yaw);
  let best=null,bd=2.5;
  for(const ped of peds){
    if(ped.state==='down')continue;
    const dx=ped.group.position.x-pp.x,dz=ped.group.position.z-pp.z;
    const d=Math.hypot(dx,dz);
    if(d<bd&&(dx*fx+dz*fz)/Math.max(d,.01)>.1){best=ped;bd=d;}
  }
  if(best){
    knockPed(best);
    addCrime(45,'mep');
    showSubtitle(choice(['Hé, doe normaal!','Die pak ik terug!','Au! Te ver gegaan, vriend.']),1700);
    CAM.shake=Math.max(CAM.shake,.18);
  }
}

/* ================= WAPENS ================= */
const weaponView={group:null,id:null,kick:0};
const weaponTracers=[];
const _wpnDir=new THREE.Vector3(),_wpnOrigin=new THREE.Vector3(),_wpnPellet=new THREE.Vector3(),_wpnHit=new THREE.Vector3();
const _wpnMuzzle=new THREE.Vector3(),_wpnHand=new THREE.Vector3(),_wpnBlood=new THREE.Vector3();
let lastShotInfo=null,lastDryToastT=-9;
function syncWeaponInventory(){
  for(const id of WEAPON_ORDER){
    const d=WEAPONS[id],item=weaponItems[id];if(!item)continue;
    const w=weaponState.get(id);
    if(d.kind==='gun'){
      item.quantity=w.owned?w.mag+w.reserve:0;
      item.quantityLabel=w.owned?`${w.mag}/${w.reserve}`:'';
    }else{item.quantity=1;item.quantityLabel='';}
  }
}
function syncWeaponView(){
  const id=weaponState.equipped;
  if(weaponView.id===id)return;
  if(weaponView.group){
    scene.remove(weaponView.group);
    weaponView.group.traverse(o=>{if(o.isMesh)o.geometry?.dispose?.();});
    weaponView.group=null;
  }
  weaponView.id=id;
  const model=makeWeaponModel(id);
  if(model){model.visible=false;scene.add(model);}
  weaponView.group=model;weaponView.kick=0;
}
function equipWeapon(id,quiet=false){
  if(!weaponState.equip(id))return false;
  syncWeaponView();syncWeaponInventory();
  G.saveDirty=true;
  if(!quiet){showToastSmall(WEAPONS[id].name);AudioSys.beep(820,.035,'square',.05);}
  return true;
}
function selectWeaponByIndex(i){
  const id=WEAPON_ORDER[i];if(!id)return false;
  if(!weaponState.owns(id)){AudioSys.beep(160,.05,'square',.04);showToastSmall('Dat wapen heb je nog niet.');return false;}
  return equipWeapon(id);
}
function cycleWeapon(dir=1){
  const id=weaponState.cycle(dir);
  syncWeaponView();syncWeaponInventory();G.saveDirty=true;
  showToastSmall(WEAPONS[id].name);AudioSys.beep(820,.035,'square',.05);
  return id;
}
function beginReload(){
  if(player.mode!=='foot'||G.dead)return false;
  const d=WEAPONS[weaponState.equipped];
  if(d.kind!=='gun')return false;
  if(!weaponState.startReload())return false;
  AudioSys.reloadStart();G.saveDirty=true;
  return true;
}
function onFootPrimaryAction(){
  if(player.mode!=='foot'||G.paused||G.dead||G.mapOpen)return;
  const def=WEAPONS[weaponState.equipped];
  if(def.kind==='melee')tryPunch();
  else tryFireWeapon();
}
function currentAimYaw(){return Math.atan2(-Math.sin(CAM.yaw),-Math.cos(CAM.yaw));}
function currentAimPitch(){return clamp((CAM.pitch-.13)*.55,-.22,.38);}
function shotAim(outDir){
  const yaw=currentAimYaw(),pitch=currentAimPitch();
  const cp=Math.cos(pitch),sp=Math.sin(pitch);
  outDir.set(Math.sin(yaw)*cp,-sp,Math.cos(yaw)*cp);
  // personage draait mee met de camera-richting bij vuren
  player.yaw=yaw;player.group.rotation.y=yaw;
  return outDir;
}
function shotOrigin(dir,out){
  const pos=player.group.position,def=WEAPONS[weaponState.equipped];
  const rx=Math.cos(player.yaw),rz=-Math.sin(player.yaw);
  const forward=Math.min(def.muzzle||.3,.55),side=.22;
  out.set(pos.x+rx*side+dir.x*forward,pos.y+1.24+dir.y*forward,pos.z+rz*side+dir.z*forward);
  return out;
}
function raycastShot(origin,dir,maxRange){
  let best={t:maxRange,type:'none',target:null};
  for(const ped of peds){
    if(ped.state==='down'||ped.retired||ped.life?.dead)continue;
    const p=ped.group.position;
    const t=raySphereHit(origin,dir,{x:p.x,y:p.y+1.05,z:p.z},.6);
    if(t>=0&&t<best.t)best={t,type:'ped',target:ped};
  }
  for(const v of vehicles){
    const vp=v.group.position,f=vehicleForward(v);
    const r=Math.max(v.wid*.55,.85);
    for(const s of [-.3,0,.3]){
      const t=raySphereHit(origin,dir,{x:vp.x+f.x*v.len*s,y:vp.y+.85,z:vp.z+f.z*v.len*s},r);
      if(t>=0&&t<best.t)best={t,type:'vehicle',target:v};
    }
  }
  for(const prop of dynamicProps){
    if(!prop.active)continue;
    const mp=prop.mesh.position;
    const t=raySphereHit(origin,dir,{x:mp.x,y:mp.y+.62,z:mp.z},.75);
    if(t>=0&&t<best.t)best={t,type:'prop',target:prop};
  }
  // muren: sample langs de kogelbaan (niet binnen een interieur/verdieping)
  const indoor=(RW.interiorAt&&RW.interiorAt(origin.x,origin.z))||(RW.structures?.zoneAt&&RW.structures.zoneAt(origin.x,origin.y-.1,origin.z));
  if(!indoor){
    const limit=Math.min(best.t,maxRange);
    for(let d=1.3;d<limit;d+=1.5){
      const x=origin.x+dir.x*d,z=origin.z+dir.z*d;
      if(pointInAnyCollider(x,z,0)){best={t:d,type:'wall',target:null};break;}
    }
  }
  // grond
  if(dir.y<-.0001){
    let tg=(origin.y-.06)/(-dir.y);
    if(tg>0&&tg<best.t){
      const gy=groundHeight(origin.x+dir.x*tg,origin.z+dir.z*tg,origin.y-.5)+.06;
      tg=(origin.y-gy)/(-dir.y);
      if(tg>0&&tg<best.t)best={t:tg,type:'ground',target:null};
    }
  }
  return best;
}
function spawnTracer(from,to,color=0xffe08a){
  const geo=new THREE.BufferGeometry().setFromPoints([from,to]);
  const mat=new THREE.LineBasicMaterial({color,transparent:true,opacity:.72,depthWrite:false});
  const line=new THREE.Line(geo,mat);scene.add(line);
  weaponTracers.push({line,life:.085,max:.085});
}
function updateTracers(dt){
  for(let i=weaponTracers.length-1;i>=0;i--){
    const tr=weaponTracers[i];tr.life-=dt;
    if(tr.life<=0){scene.remove(tr.line);tr.line.geometry.dispose();tr.line.material.dispose();weaponTracers.splice(i,1);continue;}
    tr.line.material.opacity=.72*clamp(tr.life/tr.max,0,1);
  }
}
function tryFireWeapon(){
  if(player.mode!=='foot'||G.paused||G.dead||G.mapOpen||!G.started)return false;
  const def=WEAPONS[weaponState.equipped];
  if(def.kind!=='gun'||weaponState.reloading)return false;
  const res=weaponState.fire();
  if(!res)return false;
  if(res.empty){
    syncWeaponInventory();
    if(weaponState.startReload()){AudioSys.reloadStart();G.saveDirty=true;}
    else{AudioSys.dryFire();if(G.elapsed-lastDryToastT>1.2){lastDryToastT=G.elapsed;showToastSmall('Geen patronen');}}
    return false;
  }
  syncWeaponInventory();
  const dir=shotAim(_wpnDir);
  const origin=shotOrigin(dir,_wpnOrigin);
  const spread=def.spread*(G.aiming?.65:1)+(player.speedNow>1.2?def.moveSpread*(G.aiming?.4:1):0);
  const pellets=spreadDirections(def,dir,Math.random,spread);
  const pedDmg=new Map(),vehDmg=new Map(),propsHit=new Set();
  const counts={ped:0,vehicle:0,prop:0,wall:0,ground:0,none:0};
  let impactAt=null;
  for(const pdir of pellets){
    const rayDir=_wpnPellet.set(pdir.x,pdir.y,pdir.z);
    const hit=raycastShot(origin,rayDir,def.range);
    const hitPos=_wpnHit.set(origin.x+rayDir.x*hit.t,origin.y+rayDir.y*hit.t,origin.z+rayDir.z*hit.t);
    if(def.id==='shotgun'||counts.ped+counts.vehicle+counts.prop===0){
      spawnTracer(_wpnMuzzle.set(origin.x+rayDir.x*.35,origin.y+rayDir.y*.35,origin.z+rayDir.z*.35),hitPos,def.id==='shotgun'?0xffd27a:0xffe6a0);
    }
    if(!impactAt)impactAt=hitPos.clone();
    if(hit.type==='ped'){
      pedDmg.set(hit.target,(pedDmg.get(hit.target)||0)+def.damage*rangeFalloff(hit.t,def.range));
      counts.ped++;
    }else if(hit.type==='vehicle'){
      vehDmg.set(hit.target,(vehDmg.get(hit.target)||0)+def.damage*rangeFalloff(hit.t,def.range));
      counts.vehicle++;
    }else if(hit.type==='prop'){propsHit.add(hit.target);counts.prop++;}
    else counts[hit.type]=(counts[hit.type]||0)+1;
  }
  // vuurmondflits, knal en terugslag
  const muzzle=_wpnMuzzle.set(origin.x+dir.x*.16,origin.y+dir.y*.16,origin.z+dir.z*.16);
  spawnBurst(muzzle,0xffd27a,def.id==='shotgun'?4:2,1.4,def.id==='shotgun'?.55:.34,.075,0,.3);
  AudioSys.gunshot(def.sound);
  CAM.shake=Math.max(CAM.shake,def.recoil);
  weaponView.kick=1;
  addCrime(def.crime||14,'schieten-'+def.id);
  let pedHits=0,vehHits=0,propHits=0;
  for(const [ped,dmg] of pedDmg){
    pedHits++;
    const wasDead=ped.life?.dead;
    if(ped.state!=='down')knockPed(ped,false,Math.max(3.5,dmg/3.6));
    else impact(ped.life,Math.max(3.5,dmg/3.6));
    addCrime(ped.isCop?90:55,'beschieting');
    if(ped.life?.dead&&!wasDead)addCrime(80,'dodelijk letsel');
    AudioSys.bulletHit();
    _wpnBlood.set(ped.group.position.x,ped.group.position.y+1.15,ped.group.position.z);
    spawnBurst(_wpnBlood,0xb3202a,4,2.2,.34,.35,-5,2);
    const xh=$('crosshair');if(xh){xh.classList.add('hit');setTimeout(()=>xh.classList.remove('hit'),90);}
  }
  for(const [v,dmg] of vehDmg){
    if(v.wrecked)continue;
    vehHits++;
    v.health-=dmg*.6;
    v.controls?.impact?.(dmg>25?'front':(Math.random()<.5?'left':'right'),clamp(dmg*.35,0,16));
    if(v.health<=0&&!v.wrecked)wreckVehicle(v,true);
    else if(v.driver==='traffic'&&Math.random()<.35){spawnPedAtDoor(v,true);v.driver='parked';}
    if(vehHits<=2){
      _wpnBlood.set(v.group.position.x,v.group.position.y+1,v.group.position.z);
      spawnBurst(_wpnBlood,0xffcc66,3,2,.3,.22,-2,1);
    }
  }
  for(const prop of propsHit){
    propHits++;
    triggerProp(prop,origin,prop.type==='explosive'?4:3.2,false);
  }
  if(!pedHits&&!vehHits&&!propHits&&(counts.wall||counts.ground)&&impactAt)spawnBurst(impactAt,counts.wall?0xb8b2a4:0x9d917b,2,1.7,.28,.25,-2,1);
  lastShotInfo={weapon:def.id,pellets:pellets.length,counts,pedHits,vehHits,propHits,at:+G.elapsed.toFixed(2)};
  G.saveDirty=true;
  return true;
}
function updateWeaponView(dt){
  weaponView.kick=Math.max(0,weaponView.kick-dt*7.5);
  const armed=WEAPONS[weaponState.equipped].kind==='gun';
  const onFoot=player.mode==='foot'&&G.started&&!G.dead&&!G.paused;
  if(player.ch)player.ch.aim=armed&&onFoot?1:0;
  const g=weaponView.group;if(!g)return;
  const show=armed&&onFoot&&!!player.group;
  g.visible=show;
  if(!show)return;
  const ch=player.ch;
  if(ch.real&&ch.bones?.Bip01_R_Hand)ch.bones.Bip01_R_Hand.getWorldPosition(_wpnHand);
  else if(ch.elbowR){ch.elbowR.updateWorldMatrix(true,false);_wpnHand.set(0,-.318,.015).applyMatrix4(ch.elbowR.matrixWorld);}
  else {_wpnHand.copy(player.group.position);_wpnHand.y+=1.2;}
  const yaw=player.yaw,pitch=currentAimPitch(),kick=weaponView.kick;
  const gx=Math.sin(yaw),gz=Math.cos(yaw);
  g.position.set(_wpnHand.x+gx*(.07-kick*.035),_wpnHand.y+.035,_wpnHand.z+gz*(.07-kick*.035));
  g.rotation.set(pitch-kick*.09,yaw,0,'YXZ');
  if(player.speedNow>0){g.position.y+=Math.sin(player.walkPhase*2)*.007;g.rotation.z=Math.sin(player.walkPhase)*.018;}
  else g.rotation.z=0;
}
function updateWeaponFrame(dt){
  updateTracers(dt);
  if(!G.started){updateWeaponView(dt);return;}
  const reloaded=weaponState.step(dt);
  if(reloaded){syncWeaponInventory();AudioSys.reloadDone();showToastSmall('Vuurwapen herladen');G.saveDirty=true;}
  if(player.mode==='foot'&&!G.dead&&!G.paused&&!G.mapOpen){
    const def=WEAPONS[weaponState.equipped];
    if(G.aiming&&def.kind==='gun'){
      const ty=currentAimYaw();
      player.yaw=angleLerp(player.yaw,ty,clamp(dt*10,0,1));
      player.group.rotation.y=player.yaw;
    }
    if(def.kind==='gun'&&def.auto&&camDrag&&camDrag.moved<8&&!G.mapOpen){
      if(tryFireWeapon())camDrag.fired=true;
    }else if(def.kind==='gun'&&touchFireHeld){
      tryFireWeapon();
    }
  }else touchFireHeld=false;
  updateWeaponView(dt);
}
function weaponPublicState(){
  return {...weaponState.summary(),lastShot:lastShotInfo,aiming:!!G.aiming};
}
/* ---- instappen / uitstappen ---- */
function findEnterCandidate(){
  if(player.mode==='car')return null;
  const pp=player.group.position;
  let best=null,bd=1e9;
  for(const v of vehicles){
    if(v.wrecked)continue;
    const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw),rx=Math.cos(v.yaw),rz=-Math.sin(v.yaw);
    const dx=pp.x-v.group.position.x,dz=pp.z-v.group.position.z;
    const lx=dx*rx+dz*rz,lz=dx*fx+dz*fz;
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
function interactionVehicle(){
  const v=player.mode==='car'?player.vehicle:(player.enterCandidate||findEnterCandidate());
  return v&&v.controls?v:null;
}
function vehicleDoorKey(id){
  const v=interactionVehicle();if(!v)return;
  const d=v.controls.door(id);if(!d)return;
  const opened=v.controls.toggleDoor(id);
  AudioSys.door();
  showSubtitle(opened?'Deur open.':'Deur dicht.',950);
}
function vehiclePartKey(part){
  const v=interactionVehicle();if(!v)return;
  if(part==='hood'){if(!v.controls.hood)return;const open=!v.controls.hood.target;v.controls.toggleHood();showSubtitle(open?'Motorkap open.':'Motorkap dicht.',950);AudioSys.door();}
  else if(part==='trunk'){if(!v.controls.trunk)return;const open=!v.controls.trunk.target;v.controls.toggleTrunk();showSubtitle(open?`Kofferbak open — ${v.controls.inventory.freeL.toFixed(0)} L vrij.`:'Kofferbak dicht.',1200);AudioSys.door();}
}
function vehicleLightsKey(){
  const v=interactionVehicle();if(!v)return;
  const on=v.controls.setLights();AudioSys.beep(520,.05,'square',.06);
  showSubtitle(on?'Verlichting aan.':'Verlichting uit.',850);
}
function vehicleIndicatorKey(side){
  const v=interactionVehicle();if(!v)return;
  const s=v.controls.setIndicator(side);
  showSubtitle(s==='left'?'Richtingaanwijzer links.':s==='right'?'Richtingaanwijzer rechts.':'Richtingaanwijzer uit.',850);
}
function vehicleMirrorKey(){
  const v=interactionVehicle();if(!v)return;
  const folded=v.controls.toggleMirrors();
  showSubtitle(folded?'Spiegels ingeklapt.':'Spiegels uitgeklapt.',900);
}
function vehicleInventoryKey(){
  const v=interactionVehicle();if(!v)return;
  toggleVehicleInventory(v,{AudioSys,showSubtitle});
}
function enterVehicle(v){
  AudioSys.door();
  v.controls?.openDoor('door_FL',{autoClose:.85});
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
  v.controls?.openDoor('door_FL',{autoClose:1.4});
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
  const controls=_driveCtrl;
  // inputAxis: y=+1 is vooruit. throttle direct gebruiken.
  controls.throttle=axis.y;
  controls.steer=-axis.x; // linkerflank: A geeft axis.x=-1 -> steer +1 (linksom yaw+)
  controls.handbrake=!!(keys['Space']||touchJumpQueued);
  if(G.debugDrive)updateTraffic(v,dt); // testhaak: autopiloot over het wegennet
  else updateVehiclePhysics(v,dt,controls,true);
  // speler meenemen in de stoel (verborgen: het realistische model past niet onder elk dak)
  player.group.visible=false;
  const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw),rx=Math.cos(v.yaw),rz=-Math.sin(v.yaw);
  const cabZ=v.group.userData.parts?.cabZ||0;
  const sx=v.group.position.x-rx*.45+fx*cabZ;
  const sz=v.group.position.z-rz*.45+fz*cabZ;
  player.lastPos.copy(player.group.position);
  player.group.position.set(sx,v.group.position.y+.08,sz);
  player.group.rotation.y=v.yaw;
  player.yaw=v.yaw;
  player.vel.set((sx-player.lastPos.x)/Math.max(dt,.001),0,(sz-player.lastPos.z)/Math.max(dt,.001));
  player.speedNow=Math.abs(v.speed);
  poseSeated(player.ch);
  AudioSys.setEngine(v.speed,v.maxSpeed,!v.wrecked,v.engineProfile);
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
  const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw);
  pos.x+=fx*v.speed*dt;
  pos.z+=fz*v.speed*dt;
  // tweecirkel-botsing met gebouwen
  let hitWall=false;
  for(const s of [1,-1]){
    const cx=pos.x+fx*s*(v.len/2-.9),cz=pos.z+fz*s*(v.len/2-.9);
    const tmp=_vehTmp;tmp.x=cx;tmp.z=cz;tmp.y=pos.y;
    if(pushFromTrams(tmp,v.wid/2+.1)){hitWall=true;pos.x+=tmp.x-cx;pos.z+=tmp.z-cz;tmp.x=pos.x+fx*s*(v.len/2-.9);tmp.z=pos.z+fz*s*(v.len/2-.9);}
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
    v.controls?.impact(prevSpeed<0?'rear':'front',clamp((impact-4)*1.15,0,40));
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
  const gh=groundHeight(pos.x,pos.z,pos.y);
  // stoepranden (12 cm) en hellingen volgen; vallen gaat sneller dan stijgen
  pos.y=gh>pos.y?lerp(pos.y,gh,clamp(dt*16,0,1)):Math.max(gh,pos.y-dt*9);
  const fAx=pos.x+fx*v.len*.5,fAz=pos.z+fz*v.len*.5,fBx=pos.x-fx*v.len*.5,fBz=pos.z-fz*v.len*.5;
  const slope=Math.atan2(groundHeight(fAx,fAz,pos.y)-groundHeight(fBx,fBz,pos.y),v.len);
  g.rotation.order='YXZ';
  g.rotation.y=v.yaw;
  g.rotation.x=lerp(g.rotation.x,-slope*.9,clamp(dt*8,0,1));
  // wielen
  const parts=v.group.userData.parts;
  const wheelR=parts.wheelR||.33;
  for(const w of parts.wheels||[]){
    if(!w?.spin)continue;
    w.spin.rotation.x+=v.speed/wheelR*dt;
    if(w.front&&w.pivot)w.pivot.rotation.y=v.steerVis*.42;
  }
  const braking=thr<-0.05||controls.handbrake||(v.desiredSpeed!==undefined&&v.desiredSpeed<Math.abs(v.speed)*.6&&Math.abs(v.speed)>2);
  if(parts.tailMat)parts.tailMat.emissiveIntensity=braking?3.2:.4;
  if(v.smokeT>0)v.smokeT-=dt;
  if((v.health<42||v.wrecked)&&v.smokeT<=0){
    v.smokeT=v.wrecked?.05:.14;
    const sp=_smokePos.set(pos.x-fx*v.len*.28,1.15,pos.z-fz*v.len*.28);
    if(v.wrecked)sp.y=1.2;
    spawnSmoke(sp,v.wrecked?2.4:1.2);
    if(v.wrecked&&Math.random()<.16)spawnBurst(sp,0xff7a1a,1,1.5,1.1,.5,-1,2);
  }
}
function obstacleAhead(v,look=9){
  const pos=v.group.position;
  const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw),rx=Math.cos(v.yaw),rz=-Math.sin(v.yaw);
  const px=pos.x,pz=pos.z;
  let slow=Infinity,found=false;
  const test=(x,z,halfLat,spd)=>{
    const dx=x-px,dz=z-pz;
    const ahead=dx*fx+dz*fz,lat=dx*rx+dz*rz;
    if(ahead>0&&ahead<look&&Math.abs(lat)<halfLat&&ahead<slow){slow=ahead;_obsBlocker.x=x;_obsBlocker.z=z;_obsBlocker.spd=spd;found=true;}
  };
  for(const o of vehicles){
    if(o===v)continue;
    test(o.group.position.x,o.group.position.z,o.wid/2+v.wid/2+.3,Math.abs(o.speed));
  }
  for(const ped of peds){
    if(ped.state==='down')continue;
    test(ped.group.position.x,ped.group.position.z,1.5,0);
  }
  if(player.mode==='foot')test(player.group.position.x,player.group.position.z,1.6,0);
  else if(player.vehicle&&player.vehicle!==v)test(player.vehicle.group.position.x,player.vehicle.group.position.z,2.4,Math.abs(player.vehicle.speed));
  return found?_obsBlocker:null;
}
function steerTowards(v,tx,tz,dt,maxSteer=1){
  const pos=v.group.position;
  const desiredYaw=Math.atan2(tx-pos.x,tz-pos.z);
  const diff=angleDiff(v.yaw,desiredYaw);
  _steer.steer=clamp(diff*1.9,-maxSteer,maxSteer);_steer.diff=diff;_steer.dist=dist2d(pos.x,pos.z,tx,tz);
  return _steer;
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
    _driveCtrl.throttle=-.7;_driveCtrl.steer=v.reverseSteer||.6;_driveCtrl.handbrake=false;
    updateVehiclePhysics(v,dt,_driveCtrl);
    return;
  }
  if(!v.targetNode||!nodes.get(v.targetNode)){
    const n=nearestNode(pos.x,pos.z);if(!n)return;
    v.node=nodeKey(n.x,n.z);v.targetNode=choice(n.neighbors);
  }
  const cur=nodes.get(v.node),nxt=nodes.get(v.targetNode);
  if(!cur||!nxt){v.targetNode=null;return;}
  const hx=nxt.x-cur.x,hz=nxt.z-cur.z,hl=Math.hypot(hx,hz);
  if(hl*hl<.01){chooseNextNode(v);return;}
  const hnx=hx/hl,hnz=hz/hl;
  const side=nxt.lane??1.6;
  const st=steerTowards(v,nxt.x-hnz*side,nxt.z+hnx*side,dt);
  const stDiff=st.diff,stDist=st.dist,stSteer=st.steer;
  if(stDist<4)chooseNextNode(v);
  const look=v.type==='truck'||v.type==='bus'?14:11;
  const blocker=obstacleAhead(v,look);
  // stadsverkeer: echte maximumsnelheid (30/50 km/h uit OSM); zonder data 50 km/h, hoofdwegen iets harder
  const lim=Math.min(cur.vmax||99,nxt.vmax||cur.vmax||99);
  const cruise=Math.min(v.maxSpeed,(lim<99?Math.max(4,lim*1.03):cur.lane<1.5?11.5:13.5)*(v.cruiseK||(v.cruiseK=rand(.88,1.08))));
  let desired=cruise*(Math.abs(stDiff)>1.1?.32:Math.abs(stDiff)>.45?.6:1);
  // verkeerslicht bij de volgende knoop
  if(nxt.signal){
    const dToJ=dist2d(pos.x,pos.z,nxt.x,nxt.z),state=signalState(hnx,hnz);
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
  _driveCtrl.throttle=throttle;_driveCtrl.steer=stSteer;_driveCtrl.handbrake=false;
  updateVehiclePhysics(v,dt,_driveCtrl);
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
  if(v.reverseT>0){v.reverseT-=dt;_driveCtrl.throttle=-.7;_driveCtrl.steer=v.reverseSteer||.7;_driveCtrl.handbrake=false;updateVehiclePhysics(v,dt,_driveCtrl);return;}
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
        const hx=b.x-a.x,hz=b.z-a.z,L=Math.hypot(hx,hz)||1;
        tx=b.x-hz/L*3.2;tz=b.z+hx/L*3.2;
        if(dist2d(pos.x,pos.z,b.x,b.z)<7&&v.path.length>2)v.path.splice(1,1);
      }
    }
  }else{
    // achtervolging: voorspel positie van de speler
    const lead=player.mode==='car'?clamp(Math.abs(player.vehicle.speed)*.35,0,9):2;
    let vx=0,vz=0;
    if(player.mode==='car'&&player.vehicle){vx=Math.sin(player.vehicle.yaw)*player.vehicle.speed;vz=Math.cos(player.vehicle.yaw)*player.vehicle.speed;}
    else{vx=player.vel.x;vz=player.vel.z;}
    tx=pp.x+vx*.18;tz=pp.z+vz*.18;
    if(player.mode==='car'&&dPlayer<22){
      tx=pp.x-Math.sin(player.vehicle.yaw)*2.2;tz=pp.z-Math.cos(player.vehicle.yaw)*2.2;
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
  _driveCtrl.throttle=throttle;_driveCtrl.steer=st.steer;_driveCtrl.handbrake=false;
  updateVehiclePhysics(v,dt,_driveCtrl);
}
function updateVehicles(dt){
  // speler-rijgedrag eerst
  if(player.mode==='car'&&player.vehicle)updatePlayerInCar(dt);
  for(const v of vehicles){
    v.controls?.update(dt);
    if(vehicleLibrary)vehicleLibrary.updateLOD(v,camera,{force:v===player.vehicle,override:v.lodOverride});
    if(v===player.vehicle)continue;
    if(v.wrecked){updateVehiclePhysics(v,dt,_noCtrl);continue;}
    if(v.driver==='parked'){
      v.speed=lerp(v.speed,0,clamp(dt*2,0,1));
      if(Math.abs(v.speed)>.05)updateVehiclePhysics(v,dt,_noCtrl);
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
    _collF.x=Math.sin(v.yaw);_collF.z=Math.cos(v.yaw);
    for(const ped of peds){
      if(vehicleContact(v,ped.group.position,_collF)){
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
    const ap=a.group.position;
    const afx=Math.sin(a.yaw),afz=Math.cos(a.yaw),aLen=a.len/2-.9;
    for(let j=i+1;j<vehicles.length;j++){
      const b=vehicles[j];
      if(a.driver==='parked'&&b.driver==='parked')continue;
      const bp=b.group.position;
      const d=dist2d(ap.x,ap.z,bp.x,bp.z);
      if(d>(a.len+b.len)*.62||Math.abs(ap.y-bp.y)>2)continue;
      const bfx=Math.sin(b.yaw),bfz=Math.cos(b.yaw),bLen=b.len/2-.9;
      let pushed=false;
      const rr=(a.wid+b.wid)/2+.25;
      for(let q=0;q<4;q++){
        const sa=q<2?1:-1,sb=(q&1)?-1:1;
        const pax=ap.x+afx*aLen*sa,paz=ap.z+afz*aLen*sa;
        const pbx=bp.x+bfx*bLen*sb,pbz=bp.z+bfz*bLen*sb;
        const dx=pbx-pax,dz=pbz-paz,dd=Math.hypot(dx,dz);
        if(dd<rr&&dd>.001){
          const push=(rr-dd)/2;
          const nx=dx/dd,nz=dz/dd;
          ap.x-=nx*push;ap.z-=nz*push;
          bp.x+=nx*push;bp.z+=nz*push;
          pushed=true;
        }
      }
      if(pushed){
        const rel=Math.abs(a.speed-b.speed)+Math.abs(Math.sin(angleDiff(a.yaw,b.yaw)))*Math.min(Math.abs(a.speed),Math.abs(b.speed));
        const avg=(a.speed+b.speed)/2;
        a.speed=lerp(a.speed,avg*.6,.5);b.speed=lerp(b.speed,avg*.6,.5);
        if(rel>6){
          const dmg=clamp((rel-5)*.9,0,26);
          if(a.hitCool<=0){a.health-=dmg;a.hitCool=.6;a.controls?.impact(a.group.position.x<b.group.position.x?'right':'left',dmg*.8);}
          if(b.hitCool<=0){b.health-=dmg;b.hitCool=.6;b.controls?.impact(b.group.position.x<a.group.position.x?'right':'left',dmg*.8);}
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
const _sunDir=new THREE.Vector3(),_moonDir=new THREE.Vector3();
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
  if(Math.abs(envI-(scene.userData.envI??-1))>.02){
    scene.userData.envI=envI;
    scene.traverse(o=>{const m=o.material;if(!m)return;for(const mm of Array.isArray(m)?m:[m]){if('envMapIntensity' in mm){if(mm.userData.envBase===undefined)mm.userData.envBase=mm.envMapIntensity;mm.envMapIntensity=mm.userData.envBase*envI;}}});
  }
  skyMat.uniforms.night.value=lerp(a.night,b.night,t);
  // zonnebaan (06:00–20:00), maximale hoogte ~55° (Rotterdam, zomer)
  const focus=G.started?player.group.position:camera.position;
  const prog=clamp((h-6)/14,0,1);
  const elev=Math.sin(prog*Math.PI)*.96;
  const th=Math.PI*prog; // oost (+x) → zuid (+z) → west (-x)
  const sunDir=_sunDir.set(Math.cos(th)*Math.cos(elev),Math.sin(elev)+.04,Math.sin(th)*Math.cos(elev)).normalize();
  const isDay=h>5.9&&h<20.1;
  sunLight.position.set(focus.x+sunDir.x*520,focus.y+sunDir.y*520,focus.z+sunDir.z*520);
  sunLight.target.position.set(focus.x,focus.y,focus.z);
  sunLight.target.updateMatrixWorld();
  sunSprite.position.set(focus.x+sunDir.x*3000,focus.y+sunDir.y*3000,focus.z+sunDir.z*3000);
  sunSprite.material.opacity=0;
  skyMat.uniforms.rot.value=HDRI_SUN_AZ-Math.atan2(sunDir.z,sunDir.x);
  // maan
  const mprog=clamp(((h+24-19.5)%24)/10,0,1);
  const moonDir=_moonDir.set(Math.cos(mprog*Math.PI)*.8,Math.sin(mprog*Math.PI)*.9+.15,.35).normalize();
  moonSprite.position.set(focus.x+moonDir.x*3000,focus.y+moonDir.y*3000,focus.z+moonDir.z*3000);
  moonSprite.scale.set(160,160,1);
  const isNight=h<5.8||h>20.2;
  moonSprite.material.opacity=isNight?.9:0;
  skyMat.uniforms.sunDir.value.copy(isDay?sunDir:moonDir);
  skyMat.uniforms.sunCol.value.setHex(isDay?0xfff1d6:0x9fb4e6).multiplyScalar(isDay?1:.25);
  if(!isDay){
    sunLight.position.set(focus.x+moonDir.x*520,focus.y+moonDir.y*520,focus.z+moonDir.z*520);
    sunLight.color.setHex(0x8fa8dd);
    sunLight.intensity=.22;
  }
  nightFactor=clamp(lerp(a.night,b.night,t)*1.15,0,1);
  if(scene.userData.starMat)scene.userData.starMat.opacity=nightFactor*.9;
  updateDeckNight(nightFactor);
  setTramNight(nightFactor);setBoatsNight(nightFactor);setPleinNight(nightFactor);setMaastorenNight(nightFactor);setDoelwaterNight(nightFactor);setMeentNight(nightFactor);
  setBikeNight(nightFactor);
  setEmcNight(nightFactor);
  if(RW.setFacadeGlow)RW.setFacadeGlow(.1+.32*(1-nightFactor)*clamp(sunLight.intensity/2.6,.4,1),nightFactor);
  for(const v of vehicles){
    const parts=v.group.userData.parts;
    if(parts?.headMat)parts.headMat.emissiveIntensity=v.controls?.lightsOn?3.1:.3+nightFactor*2.6;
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
  iconTextures.cash=makeIconTexture('€','#0c7a3c','#7dff9a');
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
  // echte zaken uit OpenStreetMap/Overture (restaurants, cafés, hotels, winkels) als bezorgadressen
  const pois=(RW.osm?.pois||[]).filter(q=>['eten','koffie','kroeg','hotel','winkel','super'].includes(q[3]));
  const stepK=Math.max(1,Math.floor(pois.length/32));
  for(let i=0;i<pois.length;i+=stepK){
    const [x,z,name]=pois[i],n=snapNodeXZ(x,z);
    if(!n||dist2d(x,z,n.x,n.z)>45)continue;
    const sp=spotFromNode(n);
    DELIVERY_SPOTS.push({n:n.name?`${name} • ${n.name}`:name,p:[sp.x,sp.z]});
  }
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
  if(crime?.hasActiveMission?.()){
    const ct=crime.missionTarget();
    if(ct?.position)return {x:ct.position.x,z:ct.position.z};
  }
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
  addMoney(def.reward,true,'missie: '+def.name);AudioSys.missionDone();
  showToast('MISSIE VOLTOOID','+'+formatEuro(def.reward)+'  •  '+def.name,2600);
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
  if(crime?.hasActiveMission?.())return;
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
/* ================= MAASTOREN: LIFT, KOPEN, SLAPEN ================= */
let mtSpot={unit:null,lift:false,bed:false},mtPrevUnit=null,mtVisit=null;
const mtUI=createMaastorenUI({units:MT_UNITS,stops:MT_STOPS,properties,wallet,formatEuro,
  sound:{click:()=>AudioSys.beep(1200,.03,'sine',.05),ding:()=>{AudioSys.beep(1318,.35,'sine',.08);setTimeout(()=>AudioSys.beep(1046,.5,'sine',.07),180);}},
  onRide:(key,o)=>maastorenRide(key,o),onBuy:id=>maastorenBuy(id),
  onOpen:()=>{for(const k in keys)keys[k]=false;},onClose:()=>{}});
const mtBadge=document.createElement('div');mtBadge.id='mtBadge';
($('hud')||document.body).appendChild(mtBadge);
function teleportToUnit(key){
  const Ui=MT_UNITS[key];if(!Ui)return false;
  const sp=mtLiftSpot(Ui);
  if(player.vehicle){player.vehicle.driver='parked';player.vehicle.speed=0;player.vehicle=null;}
  player.mode='foot';player.group.visible=true;
  player.baseY=sp.y;player.group.position.set(sp.x,sp.y+.116,sp.z);
  player.yaw=sp.yaw;player.group.rotation.set(0,sp.yaw,0);
  player.jumpY=0;player.vy=0;player.onGround=true;player.lastPos.copy(player.group.position);player.vel.set(0,0,0);
  if(player.ch)poseReset(player.ch);
  CAM.yaw=sp.yaw+Math.PI;CAM.init=false;CAM.clearance=undefined;
  return true;
}
function maastorenRide(key,{visit=false}={}){
  const st=MT_STOPS.find(s=>s.key===key);if(!st)return false;
  const from=MT_UNITS[mtSpot.unit||'lobby']?.floorN??0,to=MT_UNITS[st.unit].floorN;
  mtVisit=visit&&st.property&&!properties.owns(st.property)?st.property:null;
  mtUI.rideTo({from,to,label:st.label+(mtVisit?' — bezichtiging':''),floorAt:mtFloorAt,duration:clamp(Math.abs(to-from)*55,1200,2800),
    mid:()=>teleportToUnit(st.unit),
    done:()=>{if(mtVisit){const p=properties.get(mtVisit);showToast('BEZICHTIGING',p.name+' • '+formatEuro(p.price),2400);}}});
  return true;
}
function maastorenBuy(id){
  const r=properties.buy(id);
  if(r.ok){AudioSys.cash();if(mtVisit===id)mtVisit=null;showToast('GEFELICITEERD','Je bent eigenaar van '+r.property.name,3200);saveGame();}
  return r;
}
function maastorenAction(){
  if(!G.started||G.dead||player.mode!=='foot'||mtUI.isOpen||mtUI.busy)return false;
  if(mtSpot.lift){mtUI.openLift(mtSpot.unit);return true;}
  if(mtSpot.bed&&properties.owns(mtSpot.property)){
    mtUI.fade('Goedemorgen, Rotterdam','08:00 · SPEL BEWAARD',()=>{
      crime?.advanceSleep(8);
      G.timeMinutes=8*60;player.health=100;properties.setHome(mtSpot.property);saveGame();
    },2600);
    return true;
  }
  return false;
}
function maastorenFrame(){
  mtSpot=player.mode==='foot'&&player.group?maastorenSpot(player.group.position):{unit:null,lift:false,bed:false};
  if(mtSpot.unit!==mtPrevUnit){
    const U=mtSpot.unit&&MT_UNITS[mtSpot.unit];
    if(U&&mtSpot.unit==='lobby')showToast('MAASTOREN',MT.adres+' • 164,75 m',2200);
    else if(U&&!mtUI.busy&&properties.owns(U.property))showToastSmall('Thuis — '+U.name);
    if(!U)mtVisit=null;
    mtPrevUnit=mtSpot.unit;
  }
  // badge rechtsboven in een woning
  const U=mtSpot.unit&&MT_UNITS[mtSpot.unit],own=U?.property&&properties.owns(U.property);
  const html=!U||!U.property?'':own?`<b>THUIS</b>${U.name} · ${MT_STOPS.find(s=>s.unit===U.key).floorLabel}e verdieping`
    :`<b>BEZICHTIGING · TE KOOP</b>${U.name} · ${formatEuro(properties.get(U.property).price)} — koop via de lift`;
  if(mtBadge.dataset.h!==html){mtBadge.dataset.h=html;mtBadge.innerHTML=html;mtBadge.style.display=html?'block':'none';mtBadge.className=own?'own':'';}
}
window.__maastoren={spot:()=>({...mtSpot}),teleport:k=>teleportToUnit(k),ride:(k,o)=>maastorenRide(k,o),buy:id=>maastorenBuy(id),
  openLift:()=>{mtUI.openLift(mtSpot.unit||'lobby');return mtUI.view;},openBrochure:id=>{mtUI.openBrochure(id);return mtUI.view;},close:()=>mtUI.close(),
  action:()=>maastorenAction(),properties:()=>properties.list(),info:()=>({...mtInfo}),
  // test-hooks: speler voor de entree zetten (kijkend naar de deur) en saldo aanvullen
  outside:(d=6)=>{const L=MT_UNITS.lobby,[x,z]=mtBoxWorld(L,L.door.u,-L.hd-d);teleportPlayer(x,z,L.yaw);return [x,z];},
  grant:n=>addMoney(n,true,'test'),
  // camerapose in lokale unit-coördinaten (u,v,h = hoogte boven de vloer) → wereld; voor QA-scenes
  pose:(k,[u,v,h],[tu,tv,th])=>{const U=MT_UNITS[k],[x,z]=mtBoxWorld(U,u,v),[tx,tz]=mtBoxWorld(U,tu,tv);return {position:[x,U.floor+h,z],target:[tx,U.floor+th,tz]};}};
function endRun(type){
  wheel.cancel();
  if(G.dead)return;
  if(crimeUI)crimeUI.close();
  if(type==='busted'&&crime)crime.onArrest({reason:'aangehouden'});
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
    const fineAmount=type==='busted'?200+stars*300:100+stars*75;
    const fine=wallet.take(fineAmount,type==='busted'?'boete':'ziekenhuiskosten');
    if(crime){
      if(type==='busted')crime.recordExternalFine(fine,'boete arrestatie');
      if(crime.insideBusiness)crime.exitBusiness();
      crimeWorld?.exit();crimePeds?.removeInteriorPeds();
      if(type==='busted')crime.releaseArrestGuard?.();
    }
    player.health=100;player.armor=0;player.hasPackage=false;
    G.wantedPoints=0;G.busted=0;G.bustedWarned=false;
    clearPoliceCars();
    if(type==='busted'){
      teleportPlayer(LOC.police.x,LOC.police.z,LOC.police.yaw);
      showSubtitle(`Borg betaald: -${formatEuro(fine)}. De agenten lachen je uit.`,2800,'AGENT');
    }else{
      teleportPlayer(LOC.hospital.x,LOC.hospital.z,LOC.hospital.yaw);
      showSubtitle(`Je wordt wakker in het Erasmus MC. Kosten: -${formatEuro(fine)}.`,2800,'VERPLEEGSTER');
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

/* ================= HUD ================= */
const hudCache={};
function vehicleDutchName(v){
  if(!v)return'';
  if(v.isPolice)return'politieauto';
  return v.modelName||TYPE_NAMES[v.type]||'wagen';
}
function updateHUD(){
  const moneyTxt=wallet.format();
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
    else if(player.enterCandidate)prompt=`<b>[F]</b> Stap in de ${vehicleDutchName(player.enterCandidate)}`;
    else if(mtSpot.lift)prompt=`<b>[E]</b> Lift — ${mtSpot.unit==='lobby'?'kies een verdieping':'naar beneden of andere verdieping'}`;
    else if(mtSpot.bed&&properties.owns(mtSpot.property))prompt=`<b>[E]</b> Slapen tot 08:00 & opslaan`;
    else if(crimePromptText())prompt=crimePromptText().replace('[E]','<b>[E]</b>');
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
  const cm=crime?.missionsView?.().active;
  if(cm){
    const done=cm.objectives.filter(o=>o.done).length;
    timerTxt=(cm.timeLeftMin>0?`⏱ ${Math.ceil(cm.timeLeftMin)} spelmin · `:'')+`Doelen ${done}/${cm.objectives.length}`;
  }
  if(hudCache.timer!==timerTxt){hudCache.timer=timerTxt;$('missionTimer').textContent=timerTxt;}
  // wapen-HUD en richtkruis
  const wdef=WEAPONS[weaponState.equipped];
  const onFoot=player.mode==='foot'&&!G.dead&&G.started;
  let wname=wdef.name,wammo='—',wclass='';
  if(wdef.kind==='gun'){
    if(weaponState.reloading){wammo='HERLADEN…';wclass='reloading';}
    else{
      const w=weaponState.get(wdef.id);
      wammo=w.mag+' / '+w.reserve;
      if(w.mag===0)wclass=w.reserve>0?'reloading':'empty';
    }
  }
  const wkey=onFoot?`${wname}|${wammo}|${wclass}`:'';
  if(hudCache.weapon!==wkey){
    hudCache.weapon=wkey;
    const wh=$('weaponHud');if(wh)wh.classList.toggle('on',onFoot);
    if(onFoot){
      $('weaponName').textContent=wname;
      $('weaponAmmo').textContent=wammo;
      $('weaponAmmo').className=wclass;
    }
  }
  const cross=onFoot&&wdef.kind==='gun'&&!G.paused&&!G.mapOpen&&!(mtUI&&(mtUI.isOpen||mtUI.busy));
  const ckey=cross+'|'+(G.aiming?1:0);
  if(hudCache.cross!==ckey){
    hudCache.cross=ckey;
    const ch=$('crosshair');
    if(ch){ch.classList.toggle('on',cross);ch.classList.toggle('aiming',cross&&!!G.aiming);}
  }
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
  mapOsm(ctx,ppm,big,txt,dot);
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
// OpenStreetMap-laag (osm.json): veerroutes, tramhaltes, metro, steigers, zaken
let OSM_MAP=null;
const POI_COL={eten:'#e5813a',koffie:'#b7834f',kroeg:'#d9b235',club:'#b05ad9',podium:'#b05ad9',hotel:'#4f8fd9',museum:'#3fae8f',galerie:'#3fae8f',monument:'#9c8a6a',theater:'#c05080',bioscoop:'#c05080',winkel:'#9aa2ad',super:'#6db35a',apotheek:'#4bb07a',kerk:'#8a8f99',sport:'#5aa0b3'};
function mapOsm(ctx,ppm,big,txt,dot){
  const O=RW.osm;if(!O)return;
  if(!OSM_MAP){
    // tramhaltes per naam samenvoegen (beide richtingen → één label)
    const by=new Map();
    for(const [x,z,n] of O.tramStops){const k=n;if(!by.has(k))by.set(k,[]);by.get(k).push([x,z]);}
    const trams=[];for(const [n,ps] of by){const groups=[];for(const p of ps){const g=groups.find(g=>dist2d(g[0][0],g[0][1],p[0],p[1])<60);if(g)g.push(p);else groups.push([p]);}
      for(const g of groups)trams.push([g.reduce((a,p)=>a+p[0],0)/g.length,g.reduce((a,p)=>a+p[1],0)/g.length,n]);}
    OSM_MAP={trams};
  }
  ctx.save();
  ctx.setLineDash([7/ppm,5/ppm]);ctx.strokeStyle='rgba(140,210,255,.85)';ctx.lineWidth=(big?2.2:2)/ppm;
  for(const f of O.ferries){ctx.beginPath();f.pts.forEach(([x,z],i)=>i?ctx.lineTo(x,z):ctx.moveTo(x,z));ctx.stroke();}
  ctx.restore();
  if(big&&ppm>1.4)for(const [x,z,n,k] of O.pois){dot(x,z,2.6,POI_COL[k]||'#aaa',null);if(ppm>2.3)txt(n,x,z-7/ppm,9,'#e8e4da');}
  for(const [x,z] of O.piers)dot(x,z,big?5:4.5,'#2f7fd0','#fff',1.5);
  if(meentInfo.built){const [x,z]=MG.C;dot(x,z,big?6:5,'#1d4f91','#fff',1.5);txt('P',x,z,big?9:8,'#fff');if(big&&ppm>.9)txt('Parkeergarage Meent',x,z-12/ppm,11,'#cfe2ff');}
  if(mtInfo.built){const L=MT_UNITS.lobby,own=properties.snapshot().owned.length>0;dot(L.cx,L.cz,big?7:6,own?'#2f8a52':'#3a3d42','#fff',1.5);txt(own?'⌂':'M',L.cx,L.cz,big?9:8,'#fff');if(big&&ppm>.7)txt(own?'Maastoren — thuis':'Maastoren',L.cx,L.cz-13/ppm,11,own?'#b8f0c8':'#e6e8ea');}
  if(pleinInfo.built){const [x,z]=SKIHUT.front;dot(x,z,big?6:5,'#8a5a2b','#fff',1.5);txt('⛷',x,z,big?9:8,'#fff');if(big&&ppm>.9)txt(SKIHUT.name,x,z-12/ppm,11,'#ffe2b8');}
  for(const [x,z,n] of OSM_MAP.trams){dot(x,z,big?4.5:4,'#d4202a','#fff',1.5);if(big&&ppm>1.0)txt(n,x,z-11/ppm,10,'#ffd9d9');}
  for(const [x,z,n] of O.metro){dot(x,z,big?7:6,'#e3001b','#fff',1.5);txt('M',x,z,big?9:8,'#fff');if(big&&ppm>.7)txt(n,x,z+13/ppm,11,'#ffb3b3');}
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
  ctx.fillText('BGT + NWB (CC0) • © OpenStreetMap-bijdragers (ODbL) • 3D BAG door 3DGI et al. (CC BY 4.0) • scroll = zoom',14,H-14);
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
    const base={
      inventory:inventory.snapshot(),money:player.money,missionIdx:mission.idx,health:Math.round(player.health),armor:Math.round(player.armor),property:properties.snapshot(),weapons:weaponState.snapshot()
    };
    localStorage.setItem(SAVE_KEY,JSON.stringify(crime?crime.savePayload(base):base));
  }catch(e){}
  G.saveDirty=false;
  if(manual)showToast('SPEL BEWAARD',manual?'Tot snel in Rotterdam.':'',1300);
}
function applyLoadedSave(){
  if(!loadedSave)return;
  inventory.restore(loadedSave.inventory);
  wallet.set(loadedSave.money===undefined?START_BALANCE:loadedSave.money);
  mission.idx=clamp(parseInt(loadedSave.missionIdx||0),0,999);
  player.health=clamp(loadedSave.health||100,20,100);
  player.armor=clamp(loadedSave.armor||0,0,100);
  properties.restore(loadedSave.property);
  weaponState.restore(loadedSave.weapons);
  syncWeaponInventory();
  syncWeaponView();
  crime?.restore(loadedSave);
  crimeUI?.updateBadge?.();
}
function resetGame(){
  wheel.cancel();
  if(crimeUI)crimeUI.close();
  if(crime?.insideBusiness)crime.exitBusiness();
  crimeWorld?.exit();crimePeds?.removeInteriorPeds();
  inventory.restore();
  try{localStorage.removeItem(SAVE_KEY);}catch(e){}
  loadedSave=null;
  const cb=$('continueBtn');if(cb)cb.style.display='none';
  for(let i=vehicles.length-1;i>=0;i--)if(vehicles[i].marked&&vehicles[i]!==player.vehicle)removeVehicle(vehicles[i]);
  mission.vehicle=null;mission.active=false;mission.def=null;mission.delayT=0;
  wallet.set(START_BALANCE);player.health=100;player.armor=0;properties.restore(null);
  weaponState.restore();
  syncWeaponInventory();syncWeaponView();
  crime?.newGame(CRIME_SEED);
  crimeMainPaused=false;hideMarker();
  crimeUI?.updateBadge?.();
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
    wallet.set(START_BALANCE);mission.idx=0;properties.restore(null);
    weaponState.restore();syncWeaponInventory();syncWeaponView();
    crime?.newGame(CRIME_SEED);crimeMainPaused=false;
  }
  $('titleScreen').classList.add('hidden');
  $('hud').classList.add('on');
  G.started=true;
  resetFollow(CAM,player.yaw);
  $('radioHud').textContent=AudioSys.stations[AudioSys.radio].name;
  startMission(mission.idx||0);
  // doorgaan met een eigen woning: begin thuis (bij de lift)
  if(withSave&&properties.home&&mtInfo.built){const st=MT_STOPS.find(s=>s.property===properties.home);if(st)teleportToUnit(st.unit);}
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
function resolveCrimeWorld(){
  if(!crime)return;
  crimeWorld=createInteriorWorld({scene});
  if(IS_DEV_WORLD){
    // Ontwikkelwereld: geef de fictieve missie-/contactankers deterministische plekken rond de spawn.
    const b={x:SPAWN.x,z:SPAWN.z,y:0,yaw:SPAWN.yaw||0};
    let li=0;
    for(const k of Object.keys(LOC_DEF)){
      if(LOC[k])continue;
      const col=li%5,row=Math.floor(li/5);li++;
      LOC[k]=k==='start'?{...b,name:'Start'}:{x:b.x-24+col*10,z:b.z-14-row*10,y:0,yaw:0,name:k};
    }
    if(!LOC.start)LOC.start={...b,name:'Start'};
  }
  const anchors={};
  const base=LOC.start||{x:SPAWN.x,z:SPAWN.z,y:0,yaw:SPAWN.yaw};
  let idx=0;
  for(const def of BUSINESS_LOCATIONS){
    let sp=null;
    if(!IS_DEV_WORLD){
      const n=snapNode(def.anchor.lat,def.anchor.lon,def.anchor.hint);
      if(n)sp=spotFromNode(n);
    }
    if(!sp){const col=idx%5,row=Math.floor(idx/5);sp={x:base.x+28+col*5,z:base.z+24+row*5,y:base.y||0,yaw:base.yaw||0};}
    idx++;
    anchors[def.id]={x:sp.x,z:sp.z,y:groundHeight(sp.x,sp.z,(sp.y??base.y??0)+.5),yaw:sp.yaw??base.yaw??0};
  }
  crimeWorld.placeOutsideDoors(BUSINESS_LOCATIONS,anchors);
  crimePeds=createBusinessNpcManager({crime,world:crimeWorld,spawnPed,peds,
    anchors:{start:LOC.start||base,garage:LOC.garage||LOC.start||base},
    onRemovePed:ped=>{scene.remove(ped.group);}});
  crimePeds.ensureContacts();
  window.__crimeWorld=crimeWorld;
  window.__crimePeds=crimePeds;
  window.__crimeAnchors=anchors;
}
function initWorld(){
  if(IS_DEV_WORLD){   // ontwikkelwereld: geen echte stad; geografische wereld komt uit config/worlds via de WorldRuntime
    createPlayer();createMissionMarker();resolveCrimeWorld();updateDayCycle(0);return;
  }
  buildGraph();
  resolveLocations();
  // politiebureau Doelwater is nagebouwd: 'gepakt' en de kaart wijzen naar de publiekshal
  if(DW.structure){const h=DW.hall;LOC.police={...LOC.police,x:h.x,z:h.z,y:h.y,yaw:h.yaw};}
  resolveMissions();
  // start: op de stoep bij de noordelijke aanlanding van de Erasmusbrug, kijkend naar de brug
  {const st=LOC.start,br=snapNode(51.9086,4.4857,'Erasmusbrug');st.startYaw=Math.atan2(br.x-st.x,br.z-st.z);}
  createPlayer();
  createMissionMarker();
  scatterPickups();
  initialPeds(40);
  resolveCrimeWorld();
  maintainParked(0,true);
  for(let i=0;i<trafficTarget;i++)spawnTrafficCar(true);
  updateDayCycle(0);
}

/* ================= HOOFDLOOP ================= */
let lastNow=performance.now();
let mapDrawT=0; // kaart op ~8 fps tekenen i.p.v. elke frame (canvas2d + shadowBlur is traag)
let shadowFrame=0; // 0/1: schaduwmap om de andere echte frame bijwerken (zie stage.js)
function animate(nowMs){
  requestAnimationFrame(animate);
  // Testhaak: visuals/tests kunnen de rAF-simulatie pauzeren en alleen met advanceTime() frames renderen
  if(window.__rcPauseLoop)return;
  simulate(nowMs);
}
function simulate(nowMs,step,render=true){
  const t=nowMs/1000;
  const dtRaw=step??(nowMs-lastNow)/1000;
  lastNow=nowMs;
  const dt=wheel.state.step(clamp(dtRaw,0,.05));
  dtSafe=dt;
  if(!player.group){renderer.render(scene,camera);return;}
  if(!G.paused&&!G.mapOpen&&!(mtUI&&(mtUI.isOpen||mtUI.busy))&&!(crimeUI&&crimeUI.blocksSimulation)){
    if(G.started&&!G.dead){
      G.elapsed+=dt;
      player.enterCandidate=player.mode==='foot'?findEnterCandidate():null;
      updateVehicles(dt);
      if(player.mode==='foot'&&!G.dead&&!(crimeUI&&crimeUI.isOpen))updatePlayerFoot(dt);
      maintainTraffic(dt);
      maintainPolice(dt);
      updateMission(dt);
      crime?.tick(dt);
      updateCrimeMission();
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
    updateTrams(dt,camera.position,(x,z)=>{
      for(const v of vehicles){const dx=v.group.position.x-x,dz=v.group.position.z-z;if(dx*dx+dz*dz<2.6*2.6)return true;}
      const pp=player.group.position;return (pp.x-x)**2+(pp.z-z)**2<2.2*2.2;
    });
    tramCircles(TRAMC);
    updateBoats(dt,camera.position);
    maastorenFrame();
    crimeWorld?.update(dt,player.group.position,crime?.state||{clock:0},crime);
    if(crime?.insideBusiness){crimePedsTick-=dt;if(crimePedsTick<=0){crimePedsTick=1;crimePeds?.update();}}
    {const pu=pleinUpdate(player.group.position,RW);
      if(pu.ev==='enter')showToast(SKIHUT.name,SKIHUT.adres+' • Après-ski, het hele jaar',2600);
      else if(pu.ev==='leave')showToastSmall('Stadhuisplein');}
    doelwaterLOD(camera.position);meentLOD(camera.position);
    {const pp=player.group.position,dw=doelwaterUpdate(pp,RW).ev,mg=meentUpdate(pp,RW).ev;
      if(dw){if(dw.entered)showToast('Politiebureau Doelwater','Doelwater 5 • '+dw.label,2400);else if(dw.left)showToastSmall('Doelwater');else showToastSmall(dw.label);}
      if(mg){if(mg.entered)showToast('Parkeergarage Meent','Binnenrotte 15 • '+mg.label,2400);else if(mg.left)showToastSmall('Meent');else showToastSmall(mg.label);}}
    maintainCyclists(dt);
    updateCyclists(dt);
    updatePeds(dt);
    maintainParked(dt);
    if(player.ch)updatePerson(player.ch,dt,camera.position);
    updateWeaponFrame(dt);
    for(const ped of peds)if(ped.group.visible){clearPose(ped);updatePerson(ped.ch,dt,camera.position);express(ped,camera.position);applyCrimeAnimation(ped.ch,dt);}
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
    for(const v of vehicles)v.group.visible=v.group.position.distanceToSquared(camera.position)<450*450;
    for(let pi=0;pi<peds.length;pi++){const ped=peds[pi];ped.group.visible=(pi<PERF.pedLimit||ped.crimeAnchored||ped.crimeEmployeeId)&&ped.group.position.distanceToSquared(camera.position)<180*180;}
    if(worldEngine)worldEngine.runtime.update(player.group.position.x,player.group.position.z,camera.position);
    if(!IS_DEV_WORLD){updateRealWorld(camera,dt,t,nightFactor);updateEmc(camera);updateMaastoren(camera,player.group.position);}
    // Schaduwmap: bij vaste tijdstappen (tests/API) altijd vers; in de rAF-lus om de andere frame.
    if(step!==undefined||G.paused||!G.started||renderer.shadowMap.needsUpdate)renderer.shadowMap.needsUpdate=true;
    else{shadowFrame=(shadowFrame+1)&1;renderer.shadowMap.needsUpdate=shadowFrame===0;}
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
  if(v.atBoat!==undefined){const b=boatInfo()[v.atBoat];if(b){const w=RW.waterLevel,d=v.dist||22;G.debugCam={cam:[b.x+d*.7,w+(v.h||7),b.z+d*.7],look:[b.x,w+1.5,b.z],fov:55};}}
  if(v.skihut){const S=SKIHUT,c=Math.cos(S.yaw),s=Math.sin(S.yaw),W=(u,f)=>[S.front[0]+u*c+f*s,S.front[1]-u*s+f*c];
    if(v.skihut==='outside'){const a=W(1.5,-7.5),b=W(0,1);G.debugCam={cam:[a[0],S.floor+1.7,a[1]],look:[b[0],S.floor+2.8,b[1]],fov:60};}
    else if(v.skihut==='player'){const a=W(S.door.u,-3);teleportPlayer(a[0],a[1],S.yaw);resetFollow(CAM,player.yaw);}
    else{const a=W(-1.9,1.2),b=W(1.4,8.5);G.debugCam={cam:[a[0],S.floor+1.65,a[1]],look:[b[0],S.floor+1.2,b[1]],fov:62};}}
  if(v.atStop){const s=stopSignPose(v.atStop);if(s){const fx=Math.sin(s.yaw),fz=Math.cos(s.yaw),d=v.dist||6;G.debugCam={cam:[s.x+fx*d+fz*2,s.y+1.7,s.z+fz*d-fx*2],look:[s.x,s.y+2.2,s.z],fov:55};}}
  if(v.cyclists)for(let i=0;i<v.cyclists;i++)spawnCyclist(6);
  if(v.atCyclist!==undefined&&cyclists.length){const c=cyclists[v.atCyclist%cyclists.length],p=c.group.position,ry=c.group.rotation.y+(v.side||0);
    const fx=Math.sin(ry),fz=Math.cos(ry);G.debugCam={cam:[p.x-fx*4.5+fz*1.5,p.y+1.9,p.z-fz*4.5-fx*1.5],look:[p.x+fx*2,p.y+.9,p.z+fz*2],fov:50};}
};
window.__stopPose=name=>stopSignPose(name);
window.__stats=()=>({calls:renderer.info.render.calls,tris:renderer.info.render.triangles,geos:renderer.info.memory.geometries,texs:renderer.info.memory.textures,
  rw:RW.stats,trams:tramInfo(),boats:boatInfo(),plein:pleinInfo,doelwater:doelwaterInfo,meent:meentInfo,structure:(RW.structures&&RW.structures.zoneAt(player.group.position.x,player.group.position.y-.1,player.group.position.z)?.zone.name)||null,interior:(RW.interiorAt&&RW.interiorAt(player.group.position.x,player.group.position.z)?.name)||null,vehicles:vehicles.length,peds:peds.length,cyclists:cyclists.length,player:player.group.position.toArray().map(v=>+v.toFixed(1))});
// testhaak: wat ligt er onder schermpunt (nx, ny in -1..1)?
window.__pick=(nx,ny)=>{
  const rc=new THREE.Raycaster();rc.setFromCamera(new THREE.Vector2(nx,ny),camera);
  const h=rc.intersectObjects(scene.children,true).find(i=>i.object.visible&&!i.object.isSprite&&!(i.object.material&&!Array.isArray(i.object.material)&&i.object.material.transparent&&i.object.material.opacity===0));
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
  target:G.started?missionTargetPos():null,enter:!!player.enterCandidate,
  weapons:weaponPublicState(),
  maastoren:{unit:mtInfo.unit,lift:!!mtSpot.lift,bed:!!mtSpot.bed,ui:mtUI?.view||null,...properties.snapshot()},
  crime:crime?(()=>{const s=crime.summary();return {
    level:s.level,levelName:s.levelName,xp:s.xp,reputation:s.reputation,satisfaction:s.satisfaction,
    suspicion:s.suspicion,notoriety:s.notoriety,witness:s.witness,goods:s.goods,businesses:s.businesses,
    employees:s.employees,mission:s.mission,missionId:s.missionId,inside:s.insideBusiness,day:s.day,
    finance:s.finance,ui:crimeUI?.currentSection||(crimeUI?.isInteraction?'interaction':null),
    activeMission:crime.missionsView().active?{id:crime.missionsView().active.id,objectives:crime.missionsView().active.objectives}:null,
  };})():null
});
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
  runtime.prewarmPinned();   // tijdens het laden opbouwen i.p.v. in burstjes tijdens het spelen (voorkomt haperingen)
  const spawn=world.config.districts[firstDistrict].spawn;
  if(IS_DEV_WORLD&&spawn){SPAWN.x=spawn[0];SPAWN.z=spawn[1];SPAWN.yaw=spawn[2]||0;}
  if(IS_DEV_WORLD&&spawn&&player.group){player.group.position.set(spawn[0],0,spawn[1]);player.yaw=spawn[2]||0;CAM.init=false;CAM.yaw=(spawn[2]||0)+Math.PI;}
  worldEngine={world,runtime,assetLoader,materials,firstDistrict};
  if(import.meta.env.DEV||URLQ.has('rc')){
    const ctx={registry:world.registry,runtime,assets:world.assets,assetLoader,materials,perf,renderer,scene,camera,THREE,activeDistrict:firstDistrict,projection:world.projection,vehicleLibrary,
      budgets:{drawCalls:2500,triangles:1500000,fpsDesktop:60,fpsMobile:30},
      vehicles:{
        list:()=>vehicleLibrary?.modelIds().map(id=>{const d=vehicleLibrary.def(id);return {id,name:d?`${d.brand} ${d.model}`:id,brand:d?.brand,model:d?.model,class:d?.style,segment:d?.segment,loaded:!!vehicleLibrary?.models?.has(id)};})||[],
        pipeline:()=>vehicleLibrary?.stats()||{models:0},
        instances:()=>vehicles.map(vehicleState),
        state:id=>vehicleState(vehicleById(id)||vehicles[0]),
        spawn:(modelId,opts={})=>{const v=spawnVehicleModel(modelId,opts);return vehicleState(v);},
        studio:(modelId,opts={})=>{
          const f=new THREE.Vector3();camera.getWorldDirection(f);
          const x=camera.position.x+f.x*7,z=camera.position.z+f.z*7;
          const v=spawnVehicleModel(modelId,{...opts,x,z,yaw:Math.atan2(-f.x,-f.z),driver:'parked'});
          if(opts.lockCamera!==false){
            rcCameraLook(v);
          }
          return vehicleState(v);
        },
        remove:id=>{const v=vehicleById(id);if(v)removeVehicle(v);return !!v;},
        setPart:(id,part,open=true)=>{const v=vehicleById(id);if(!v||!v.controls)throw new Error('geen voertuig '+id);const c=v.controls;
          if(part==='hood'){if(open){c.hood&&(c.hood.target=c.hood.openAngle);}else if(c.hood)c.hood.target=0;}
          else if(part==='trunk'){if(open){c.trunk&&(c.trunk.target=c.trunk.openAngle);}else if(c.trunk)c.trunk.target=0;}
          else if(part==='mirrors'){if(c.mirrorsFolded!==!!open)c.toggleMirrors();}
          else{const d=c.door(part);if(!d)throw new Error('geen deur '+part);if(open)c.openDoor(part);else c.closeDoor(part);}
          return vehicleState(v);},
        setColor:(id,hex)=>{const v=vehicleById(id);if(!v)throw new Error('geen voertuig');const mats=v.group.userData.parts?.paintMaterials||[];if(!mats.length)throw new Error('geen lakmateriaal');for(const m of mats){m.color.setHex(hex);if(m.userData)m.userData.baseColor=hex;}return vehicleState(v);},
        setLights:(id,on)=>{const v=vehicleById(id);if(!v?.controls)throw new Error('geen voertuig');v.controls.setLights(on);return vehicleState(v);},
        setIndicator:(id,side)=>{const v=vehicleById(id);if(!v?.controls)throw new Error('geen voertuig');v.controls.setIndicator(side);return vehicleState(v);},
        setDamage:(id,zone,value)=>{const v=vehicleById(id);if(!v?.controls)throw new Error('geen voertuig');v.controls.damage[zone]=clamp(value,0,100);v.controls._applyDamageVisuals();return vehicleState(v);},
        setHandling:(id,{maxSpeed,accel,mass}={})=>{const v=vehicleById(id);if(!v)throw new Error('geen voertuig');if(maxSpeed!==undefined)v.maxSpeed=+maxSpeed;if(accel!==undefined)v.accel=+accel;if(mass!==undefined)v.mass=+mass;return vehicleState(v);},
        setLOD:(id,level)=>{const v=vehicleById(id);if(!v)throw new Error('geen voertuig');v.lodOverride=level;v.group.userData.parts?.setLOD?.(level);return vehicleState(v);},
        repair:id=>{const v=vehicleById(id);if(!v)throw new Error('geen voertuig');v.health=100;v.wrecked=false;v.controls?.repair();return vehicleState(v);},
        inventory:(id,op='list',arg)=>{const v=vehicleById(id);if(!v?.controls)throw new Error('geen voertuig');const inv=v.controls.inventory;
          if(op==='add')inv.add(arg);else if(op==='remove')inv.remove(arg.id||arg,arg.qty||1);else if(op==='clear')inv.clear();
          return inv.snapshot();},
        modelInfo:id=>{const d=vehicleLibrary?.def(id);return d?{...d,assetId:d.assetId}:null;},
      },
      crime:{
        summary:()=>crime?.summary()||null,
        products:()=>crime?.productsCatalog()||[],
        businesses:()=>crime?.businessList()||[],
        missions:()=>crime?.missionsView()||null,
        phone:()=>crime?.phoneView()||null,
        finance:()=>crime?.financeSummary()||null,
        factions:()=>crime?.factionsView()||[],
        events:()=>crime?.eventsView()||null,
        startMission:id=>crime?.startMission(id)||null,
        talk:contactId=>crime?.talkToContact(contactId)||null,
        buyBusiness:id=>crime?.buyBusiness(id)||null,
        buySupplies:(id,pack)=>crime?.buySupplies(id,pack)||null,
        startProduction:(id,product,qty,score)=>crime?.startProduction(id,product,qty,score)||null,
        collect:(id,machine,target)=>crime?.collectProduction(id,machine,target)||null,
        enterBusiness:id=>crime?.enterBusiness(id)||null,
        exitBusiness:()=>crime?.exitBusiness()||null,
        triggerEvent:id=>crime?.triggerEvent(id)||null,
        resolveDecision:(id,opt)=>crime?.resolveDecision(id,opt)||null,
        advanceMinutes:m=>crime?.advanceTime(m)||null,
      },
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
        entities:()=>({vehicles:vehicles.map((v,i)=>({i,driver:v.driver,police:!!v.isPolice,model:v.modelId,modelName:v.modelName,plate:v.plate,health:Math.round(v.health),x:+v.group.position.x.toFixed(2),y:+v.group.position.y.toFixed(2),z:+v.group.position.z.toFixed(2),yaw:+v.yaw.toFixed(3)})),peds:peds.map((p,i)=>({i,x:+p.group.position.x.toFixed(2),y:+p.group.position.y.toFixed(2),z:+p.group.position.z.toFixed(2)}))}),
        teleport:(x,z)=>{player.group.position.set(x,groundHeight(x,z),z);CAM.init=false;return true;},
        weapons:{
          state:()=>weaponPublicState(),
          give:(id,ammo=0)=>{
            const d=WEAPONS[id];if(!d||d.kind!=='gun')throw new Error('onbekend vuurwapen '+id);
            const res=weaponState.addWeapon(id);
            if(ammo>0)weaponState.addAmmo(ammo,id);
            syncWeaponInventory();syncWeaponView();G.saveDirty=true;
            return {...res,...weaponPublicState()};
          },
          equip:id=>{const ok=equipWeapon(id,true);return {ok,...weaponPublicState()};},
          cycle:dir=>{cycleWeapon(dir);return weaponPublicState();},
          reload:()=>({started:beginReload(),...weaponPublicState()}),
          fire:()=>{const fired=tryFireWeapon();return {fired,...weaponPublicState()};},
          ammo:(amount,id)=>{const res=weaponState.addAmmo(amount,id);syncWeaponInventory();G.saveDirty=true;return {...res,...weaponPublicState()};},
          select:i=>{const ok=selectWeaponByIndex(+i);return {ok,...weaponPublicState()};}
        }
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
    else await loadSkyOnly({scene,renderer}).catch(err=>console.warn('hemel',err));
    if(!IS_DEV_WORLD){
    try{buildErasmusDeck(scene,RW);}catch(err){console.warn('Erasmusbrug-dek',err);}
    try{const tr=buildTrams(scene,RW,10);console.log('trams',tr);}catch(err){console.warn('trams',err);}
    try{const bt=buildBoats(scene,RW);console.log('boten',bt);}catch(err){console.warn('boten',err);}
    try{console.log('stadhuisplein',buildStadhuisplein(scene,RW));}catch(err){console.warn('stadhuisplein',err);}
    try{console.log('doelwater',buildDoelwater(scene,RW));}catch(err){console.warn('doelwater',err);}
    try{console.log('meent',buildMeent(scene,RW));}catch(err){console.warn('meent',err);}
    try{console.log('maastoren',await buildMaastoren(scene,RW));}catch(err){console.warn('maastoren',err);}
    }
    await prewarmVehicles();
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

