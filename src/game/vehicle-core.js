// Voertuigkern: spawnen, opruimen, verkeer en parkeren, de inventaris-koppeling (één VoertuigOpslag per
// voertuig), de ziebare stand per voertuig en de NPC-hulpjes. Alles wat naar de spelwereld toe moet
// (geluid, misdaad, HUD) komt via de `world`-context van attachVehicleWorld; zo blijft dit bestand
// onafhankelijk van de volgorde in main.js.
// Let op: panelen/stand worden hier nooit via `visible` getoond of verborgen (zie src/game/AGENTS.md).
import * as THREE from 'three';
import {clamp,dist2d,randInt} from '../engine/math.js';
import {camera,scene} from '../engine/stage.js';
import {colliders} from '../engine/collision.js';
import {peds,vehicles} from '../entities/registry.js';
import {RW} from '../world/realworld.js';
import {AudioSys} from '../systems/audio.js';
import {makeVehicleModel,SPECS as VSPECS,TYPE_NAMES,randomTrafficType,randomParkedType,randomPaint} from './vehicles.js';
import {VoertuigOpslag} from './vehicle-state.js';
import {VehicleVisuals} from './vehicle-visuals.js';

let world=null;
export function attachVehicleWorld(w){world=w;}
function ctx(){ if(!world)throw new Error('attachVehicleWorld() ontbreekt'); return world; }

// ---- inventaris- en onderdelenstatus per voertuig (nooit gekopieerd) ----
export const vehicleState=new WeakMap();
const vehicleLocks=new WeakMap();          // -> belofte tijdens een asynchrone handeling
let vehicleUidSeq=0;
export function vehicleUid(v){
  if(!v.uid){
    const id=`veh-${(++vehicleUidSeq).toString(36)}-${Date.now().toString(36).slice(-5)}`;
    v.uid=id;v.baseUid=id;
  }
  return v.uid;
}
export function stateOf(v){
  let st=vehicleState.get(v);
  if(!st){
    const type=v.type==='estate'&&v.isPolice?'estate':(VSPECS[v.type]?v.type:'hatch');
    st=new VoertuigOpslag(vehicleUid(v),type,{owner:v.isPolice?'police':v.driver==='parked'?'nobody':v.driver==='npc'?'npc':'nobody'});
    vehicleState.set(v,st);
    if(st.seed)st.load(st.seed);
  }
  return st;
}
// De API/editor zet standen zonder animatie; de speler (en NPC's) met. Een handeling duurt even: de
// aanroeper wacht met een belofte, zodat opeenvolgende interacties nooit door elkaar lopen.
export function vehicleBusy(v, ms){
  const prev=vehicleLocks.get(v)||Promise.resolve();
  const next=prev.catch(()=>{}).then(()=>new Promise(r=>setTimeout(r,ms)));
  vehicleLocks.set(v,next);
  return prev.catch(()=>{});
}

// ---- model en visuals ----
export function makeVehicleMesh(type,colorHex,isPolice){
  // gedetailleerde modellen (src/game/vehicles.js)
  return makeVehicleModel(isPolice?'estate':type,isPolice?0xf4f6f8:colorHex,{police:isPolice});
}
export const vehicleVisuals=new Map();
export const vehicleVisList=[];
export function visualsOf(v){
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
export function applyPanels(v){visualsOf(v).applyState();}

export function spawnVehicle(type,x,z,yaw,driver,colorHex,isPolice=false,y){
  const {groundHeight}=ctx();
  const mesh=makeVehicleMesh(type,colorHex,isPolice);
  mesh.position.set(x,groundHeight(x,z,y),z);mesh.rotation.y=yaw;
  scene.add(mesh);
  const vs=VSPECS[isPolice?'estate':type]||VSPECS.hatch;
  const spec={max:isPolice?34:vs.max,acc:isPolice?15:vs.acc,len:vs.L,wid:vs.W};
  const v={
    group:mesh,type,yaw,speed:0,steer:0,health:100,
    maxSpeed:spec.max*(isPolice?1.18:randInt(92,105)/100),accel:spec.acc,len:spec.len,wid:spec.wid,
    driver,color:colorHex,isPolice,
    node:null,prevNode:null,targetNode:null,path:null,pathIdx:0,
    stuckT:0,reverseT:0,hitCool:0,smokeT:0,hornT:randInt(4,20),
    desiredSpeed:0,marked:false,wrecked:false,
  };
  stateOf(v);
  mesh.userData.vehicle=v;
  vehicles.push(v);
  applyPanels(v);
  return v;
}
export function removeVehicle(v){
  dropVisuals(v);
  scene.remove(v.group);
  const i=vehicles.indexOf(v);if(i>=0)vehicles.splice(i,1);
}
export function vehicleForward(v){return new THREE.Vector3(Math.sin(v.yaw),0,Math.cos(v.yaw));}
export function vehicleRight(v){return new THREE.Vector3(Math.cos(v.yaw),0,-Math.sin(v.yaw));}
// punt rechts van de wegas (rechts rijden): x oost, z zuid → rechts van (hx,hz) is (-hz,hx)
export function laneOffsetPoint(node,headingVec,side){
  if(side===undefined)side=node.lane??1.6;
  const l=Math.hypot(headingVec.x,headingVec.z)||1;
  return {x:node.x-headingVec.z/l*side,z:node.z+headingVec.x/l*side};
}

// ---- verkeer en geparkeerde auto's ----
export let trafficTarget=15;
export function setTrafficTarget(n){trafficTarget=n;}
export function getTrafficTarget(){return trafficTarget;}
function nearNode(x,z,r){return navNear(x,z,r);}
export function spawnTrafficCar(nearPlayer=true){
  const player=ctx().player;const nodes=navNodes;const nodeKey=navKey;const choice=a=>a[Math.floor(Math.random()*a.length)];
  const pp=player.group.position;
  for(let tries=0;tries<30;tries++){
    const n=nearNode(pp.x,pp.z,nearPlayer?260:420);if(!n||n.neighbors.length===0)continue;
    const d=dist2d(n.x,n.z,pp.x,pp.z);
    if(nearPlayer&&(d<60||d>260))continue;
    if(!nearPlayer&&d<130)continue;
    const nbKey=n.neighbors[Math.floor(Math.random()*n.neighbors.length)];const nb=nodes.get(nbKey);if(!nb)continue;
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
export const parkedUsed=new Set();
export let parkedT=0;
export const PARK_IN=150,PARK_OUT=230,PARK_MAX=46;
export function maintainParked(dt,force=false){
  const {player,RW:rw,groundHeight}=ctx();
  parkedT-=dt;if(parkedT>0&&!force)return;parkedT=.7;
  const parking=rw&&rw.parking;
  if(!rw||!rw.ready||!parking||!parking.length)return;
  const pp=(player.vehicle?player.vehicle.group.position:player.group.position);
  let count=0;
  for(let i=vehicles.length-1;i>=0;i--){
    const v=vehicles[i];if(v.driver!=='parked')continue;
    if(dist2d(v.group.position.x,v.group.position.z,pp.x,pp.z)>PARK_OUT&&v!==player.vehicle){
      const st=vehicleState.get(v);
      // eigen auto of spullen erin: nooit stil opruimen (inventaris en stand gaan anders verloren)
      if(st&&(st.owner==='player'||st.summary().items>0))continue;
      if(v.slot!==undefined)parkedUsed.delete(v.slot);
      removeVehicle(v);continue;
    }
    count++;
  }
  if(count>=PARK_MAX)return;
  const cand=parkSlotsNear(pp.x,pp.z,PARK_IN);
  let added=0;
  for(const [d,si] of cand){
    if(count>=PARK_MAX||added>=(force?60:6))break;
    if(parkedUsed.has(si))continue;
    if(((si*2654435761)>>>0)%100>=60){parkedUsed.add(si);continue;}
    const [x,z,yaw,y]=parking[si];
    if(d<28&&!force)continue;
    let clash=false;
    for(const v of vehicles)if(dist2d(x,z,v.group.position.x,v.group.position.z)<4.2){clash=true;break;}
    if(clash||rw.solidAt(x,z))continue;
    const type=randomParkedType();
    const col=randomPaint();
    const v=spawnVehicle(type,x,z,Math.random()<.5?yaw:yaw+Math.PI,'parked',col,false,y);
    v.slot=si;parkedUsed.add(si);count++;added++;
    void groundHeight;
  }
}
let parkGrid=null;
export function parkSlotsNear(x,z,r){
  const parking=ctx().RW.parking;
  if(!parkGrid||parkGrid.src!==parking){
    parkGrid=new Map();parkGrid.src=parking;
    parking.forEach((p,i)=>{const k=Math.floor(p[0]/50)+','+Math.floor(p[1]/50);if(!parkGrid.has(k))parkGrid.set(k,[]);parkGrid.get(k).push(i);});
  }
  const out=[],R=Math.ceil(r/50),gx=Math.floor(x/50),gz=Math.floor(z/50);
  for(let dx=-R;dx<=R;dx++)for(let dz=-R;dz<=R;dz++){
    const l=parkGrid.get((gx+dx)+','+(gz+dz));if(!l)continue;
    for(const i of l){const p=parking[i],d=dist2d(x,z,p[0],p[1]);if(d<r)out.push([d,i]);}
  }
  return out.sort((a,b)=>a[0]-b[0]);
}
export function maintainTraffic(dt){
  const {player}=ctx();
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
      if(d>330||(d<26&&Math.random()<.1)){removeVehicle(v);count--;}
    }
  }
  while(count<trafficTarget){
    if(!spawnTrafficCar(true))break;
    count++;
  }
}
let trafficTimer=0;
export function pointInAnyCollider(x,z,pad2=0){
  const {RW:rw}=ctx();
  if(rw&&rw.ready&&rw.solidAt(x,z))return true;
  for(const c of colliders){
    if(x>c.x1-pad2&&x<c.x2+pad2&&z>c.z1-pad2&&z<c.z2+pad2)return true;
  }
  return false;
}
let tramCircles=()=>[];
// duw een cirkel (pos, r) buiten de trams; true bij contact (main.js levert de cirkels)
export function pushFromTrams(pos,r){
  let hit=false;
  for(const c of tramCircles()){
    if(Math.abs((pos.y??c.y)-c.y)>3)continue;
    const dx=pos.x-c.x,dz=pos.z-c.z,rr=r+c.r,d2=dx*dx+dz*dz;
    if(d2<rr*rr&&d2>1e-6){const d=Math.sqrt(d2);pos.x=c.x+dx/d*rr;pos.z=c.z+dz/d*rr;hit=true;}
  }
  return hit;
}
export function useTramCircles(fn){tramCircles=fn;}
export function useNav(near,key,nodeMap){navNear=near;navKey=key;navNodes=nodeMap;}
let navNear=null,navKey=null,navNodes=null;

// ---- per frame: alleen voertuigen in de buurt doen uitgebreid mee ----
export const OVERLAY_IN=140,OVERLAY_OUT=200;
let vehicleOverlayT=0;
export function updateVehicleOverlays(dt,t){
  vehicleOverlayT+=dt;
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
  void vehicleOverlayT;void t;
}
export function onVehicleSearchEvent(e){
  const {showToastSmall,showSubtitle,refreshSearchPanel,panelVehicle}=ctx();
  if(e.type==='found'){
    const name=ctx().itemDef(e.entry.id).name;
    const legal=e.legal==='illegal'?'verboden':e.legal==='suspect'?'verdacht':'legaal';
    showToastSmall((e.hidden?'Verborgen: ':'Gevonden: ')+name+' ('+legal+')');
  }else if(e.type==='done'){
    if(panelVehicle===e.v)refreshSearchPanel(e.v);
    if(e.suspicion?.points>0)showSubtitle('Contraband gevonden. De politie zou dit niet leuk vinden.',2400,'RICO');
    else showToastSmall('Doorzoeking klaar.');
  }
}
void clamp;void peds;void AudioSys;void TYPE_NAMES;
