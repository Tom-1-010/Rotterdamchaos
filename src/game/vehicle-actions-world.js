// Voertuigwereld: de spelacties rond voertuigen die pas bestaan als de speler, het spel en de HUD er
// zijn (E-menu, inventaris- en zoekpanelen, oprapen/neerzetten, dragen, NPC-banen). main.js verbindt dit
// via installVehicleActions(); de vaste knoppen (E, F) roepen de hier geëxporteerde functies aan.
// Alle statusveranderingen lopen via vehicle-state.js; visuals via vehicle-visuals.js (drawRange, nooit visible).
import * as THREE from 'three';
import {clamp,dist2d,rand,randInt} from '../engine/math.js';
import {camera,scene} from '../engine/stage.js';
import {vehicles} from '../entities/registry.js';
import {RW} from '../world/realworld.js';
import {AudioSys} from '../systems/audio.js';
import {TYPE_NAMES} from './vehicles.js';
import {SEARCH_MODES,MODE_ORDER,canSearch,startJob,searchTick,suspicionOf} from './vehicle-search.js';
import {ITEM_IDS,itemDef} from './vehicle-items.js';
import {itemVisual,heldVisual} from './vehicle-items-view.js';
import {vehicleMenuTarget} from './vehicle-target.js';
import {VehicleActions} from './vehicle-actions.js';
import {stateOf,vehicleVisuals,vehicleVisList,visualsOf,vehicleBusy} from './vehicle-core.js';
import {nearestEntry as nearestWorldEntry} from './item-target.js';

// De spelwereld levert de rest (speler, spelstatus, HUD, misdaad, instappen, NPC-gebaren, colliders).
let H=null;
function ctx(){if(!H)throw new Error('installVehicleActions() ontbreekt');return H;}
export let vehicleAC=null;
export let panelVehicle=null;

/* ================= SCHADE, DEUREN EN LAWAAI ================= */
// schadeverdeling per klap: de kant van de botsing krijgt de nadruk, ramen breken bij een zware klap
export function damageVehicleParts(v,impact,byPlayer){
  const st=stateOf(v);
  if(!st||impact<3)return;
  const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw);
  st.damagePart('doorFL',ctx().clamp((impact-4)*.5,0,16));
  if(impact>9)st.damagePart('hood',ctx().clamp((impact-6)*.7,0,22));
  if(impact>12){
    st.damagePart('trunk',ctx().clamp((impact-9)*.5,0,18));
    if(Math.random()<.28&&!st.isGlass('windowFL'))st.breakGlass('windowFL','crash');
    if(Math.random()<.2)st.breakGlass('windowRR','crash');
    st.engine.health=ctx().clamp(st.engine.health-impact*.9,0,100);
  }
  if(impact>16&&Math.random()<.35)spillFromVehicle(v,1+Math.round(impact/9));
  if(byPlayer&&impact>15)AudioSys.crash(.6);
  void fx; void fz;
}
// na een klap: open deuren/kleppen klappen dicht (of breken af)
export function foldOpenParts(v){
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
export function doorObstacle(v,key){
  const st=stateOf(v);
  const pane=v.group.userData.parts.panels?.[key];
  if(!st.partDef(key)||st.partDef(key).kind!=='door'||!pane)return false;
  const side=Math.sign(pane.pivot.position.x)||1;
  const f=ctx().vehicleRight(v);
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
  for(const c of ctx().tramCircles())if(Math.hypot(c.x-pp.x,c.z-pp.z)<c.r+1.6)return true;
  return false;
}

/* ================= VOERTUIGACTIES (speler) ================= */
// Opeenvolgende interacties lijken even te duren (zie vehicleBusy in vehicle-core.js).
export function canReach(v){
  if(!v)return false;
  if(ctx().player.mode==='car'&&ctx().player.vehicle===v)return true;
  if(ctx().player.mode!=='foot')return false;
  const pp=ctx().player.group.position,vp=v.group.position;
  return ctx().dist2d(pp.x,pp.z,vp.x,vp.z)<6&&Math.abs(pp.y-vp.y)<3.5;
}
/* De onderdelen die op dit moment bedienbaar zijn voor de speler (en hun status voor het menu). */
export function vehiclePartStatus(v,target){
  const st=stateOf(v);
  const out=[];
  for(const [key,p] of Object.entries(st.parts)){
    const def=st.partDef(key);
    if(!def||def.kind==='mechanical')continue;
    // de ruiten van passagiers/achter zitten op de deuren; alleen tonen als de speler ze kan bereiken
    if(def.side&&v===ctx().player.vehicle)continue;
    out.push({key,label:def.label,kind:def.kind,open:!!p.open,locked:st.isLocked(key),broken:st.isBroken(key),glass:!!def.glass,glassBroken:!!p.glassBroken,damage:Math.round(p.damage||0),lockable:!!def.lock});
  }
  // de dichtstbijzijnde deur + klep/kap die bij dit standpunt horen eerst
  const order=k=>target&&target.part===k?0:(k==='trunk'?1:k==='hood'?1:2);
  return out.sort((a,b)=>order(a.key)-order(b.key));
}
export function partToggleText(p){
  if(p.glass)return p.glassBroken?'Ruit kapot':'Raam '+(p.open?'dicht':'open');
  if(p.broken)return p.label+' defect';
  if(p.open)return 'Sluit '+p.label.toLowerCase();
  if(p.locked)return 'Forceer '+p.label.toLowerCase();
  return 'Open '+p.label.toLowerCase();
}
export async function doPartToggle(v,key,force=false){
  const st=stateOf(v);
  const def=st.partDef(key);
  if(def?.kind==='door'&&!st.isOpen(key)&&doorObstacle(v,key)){
    vehicleAC.say('Daar staat iets (of iemand) in de weg. Eerst ruimte maken.');return {ok:false,reason:'obstakel'};
  }
  await vehicleBusy(v,420);
  const res=vehicleAC.toggle(v,st,key,{force,anim:true,close:st.intent(key)===1});
  // de animatie loopt in de overlay, maar na het sluiten moet de stand meteen kloppen
  if(res.ok&&res.closed){const vis=vehicleVisuals.get(v);if(vis)vis.applyState();}
  return res;
}
export function doCentralLock(v,locked){
  const st=stateOf(v);
  const res=vehicleAC.setLock(v,st,locked);
  if(res.ok&&v===ctx().player.vehicle&&locked)ctx().G.saveDirty=true;
  return res;
}
/* ---------- voorwerpen dragen en plaatsen ---------- */
export function playerTake(v,entry,carry=false){
  if(!canReach(v)){vehicleAC.say('Te ver van de wagen.');return {ok:false,reason:'te ver'};}
  return takeFromVehicle(v,entry,carry);
}
export function playerPlace(v,slotId,itemId,qty=1){
  if(!canReach(v))return {ok:false,reason:'Te ver van de wagen.'};
  return vehicleAC.put(v,stateOf(v),slotId,itemId,qty);
}
export function carryEntry(v,entry,toSlot){
  const st=stateOf(v);
  const res=st.move(entry.uid,toSlot);
  if(!res.ok){vehicleAC.say(res.reason);return res;}
  return res;
}
export function loadCarrying(v,slotId){
  const c=ctx().player.carrying;
  if(!c)return {ok:false,reason:'Je draagt niets'};
  const st=stateOf(v);
  const res=vehicleAC.put(v,st,slotId,c.entry.id,c.entry.qty||1,{hidden:c.entry.hidden,hint:c.entry.hint});
  if(res.ok){
    // het voorwerp is nu in de opslag: het visuele object in de handen weg
    releaseCarrying(false);
    ctx().player.hasPackage=false;
    AudioSys.panel?.door?.(false);
  }
  return res;
}
export function takeFromVehicle(v,entry,carry){
  const st=stateOf(v);
  const res=vehicleAC.pickUp(v,st,entry.uid,entry.qty||1,carry);
  if(!res.ok)return res;
  if(carry){
    // groot voorwerp: in de handen (tijdelijk uit de opslag, terug als het leven vergaat)
    st.take(entry.uid,entry.qty||1);
    const mesh=heldVisual(entry);
    mesh.scale.setScalar(.85);
    scene.add(mesh);
    ctx().player.carrying={entry:{...entry},mesh};
    AudioSys.pickup();
  }else{
    AudioSys.pickup();
    ctx().showToastSmall('Opgepakt: '+itemDef(entry.id).name);
  }
  return res;
}
export function releaseCarrying(returnToVehicle=true){
  const c=ctx().player.carrying;
  if(!c)return;
  let placed=false;
  if(returnToVehicle){
    const v=c.vehicle;
    if(v&&vehicles.includes(v)){
      const st=stateOf(v);
      const slot=Object.values(st.storage).find(s=>['trunk','cargo','passenger','rear'].includes(s.id)&&!s.parking);
      if(slot&&st.tryAdd(slot.id,{...c.entry}).ok)placed=true;
    }
    if(!placed)groundPlace(c.entry,ctx().player.group.position.x,ctx().player.group.position.z);
  }
  scene.remove(c.mesh);
  ctx().player.carrying=null;
}
// wat de speler zelf draagt (TAB-wiel + zakken): samenvoegen tot stapels
export function pocketAdd(entry){
  const pocket=ctx().player.pocket||(ctx().player.pocket=[]);
  const same=pocket.find(e=>e.id===entry.id&&e.hidden===entry.hidden&&!e.frozen);
  if(same)same.qty=(same.qty||1)+(entry.qty||1);
  else pocket.push({...entry,uid:entry.uid});
}
export function pocketTake(uid,qty=1){
  const pocket=ctx().player.pocket||[];
  const i=pocket.findIndex(e=>e.uid===uid);
  if(i<0)return null;
  const e=pocket[i];
  const n=Math.min(qty,e.qty||1,e.qty||1);
  e.qty=(e.qty||1)-n;
  if(e.qty<=0)pocket.splice(i,1);
  return {...e,qty:n};
}
/* ---------- doorzoeken ---------- */
export function vehicleSearchOptions(v){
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
export function startVehicleSearch(v,mode){
  const st=stateOf(v);
  const access=vehicleAC.access(st)||mode==='glance'||mode==='search';
  const res=vehicleAC.startSearch(v,st,mode,{skill:mode==='warrant'?1:0,consent:true,access});
  if(!res.ok){vehicleAC.say(res.reason);return res;}
  AudioSys.noiseHit(.06,.12,900);
  return res;
}


/* ================= VOORWERPEN OP DE VLOER ================= */
// een neergezet voorwerp op de grond (uit een auto gehaald, of uit een stapel gevallen)
const LITTER_MAX=48;
const groundItems=[];                     // {entry, mesh, x, z, y, respawn}
export function groundPlace(entry,x,z,yaw=0){
  const mesh=itemVisual(entry.id,1);
  const y=ctx().groundHeight(x,z);
  mesh.position.set(x,y+.02,z);
  mesh.rotation.y=yaw||ctx().rand(0,Math.PI*2);
  mesh.scale.setScalar(.92);
  scene.add(mesh);
  const rec={entry,mesh,x,z,y,yaw:mesh.rotation.y,at:ctx().G.elapsed};
  groundItems.push(rec);
  while(groundItems.length>LITTER_MAX){const old=groundItems.shift();terminateGround(old);}
  return rec;
}
function terminateGround(rec){scene.remove(rec.mesh);for(const c of rec.mesh.children)void c;}
export function groundTake(rec){
  const i=groundItems.indexOf(rec);if(i<0)return null;
  groundItems.splice(i,1);terminateGround(rec);
  return rec.entry;
}
// autobestand na een crash: de bagage kan eruit vallen (alleen bij echte klappers, niet bij geweld)
export function spillFromVehicle(v,count=2){
  const st=stateOf(v);
  const slots=Object.values(st.storage).filter(s=>['trunk','cargo','rear'].includes(s.id));
  if(!slots.length)return;
  const f=ctx().vehicleForward(v),r=ctx().vehicleRight(v);
  for(let i=0;i<count;i++){
    const s=slots[i%slots.length];
    if(!s.entries.length)continue;
    const list=st.takeAll(s.id,1);
    for(const e of list){const x=v.group.position.x+f.x*ctx().rand(-1,1)+r.x*ctx().rand(-1,1);const z=v.group.position.z+f.z*ctx().rand(-1,1)+r.z*ctx().rand(-1,1);if(!ctx().inWater(x,z))groundPlace(e,x,z);}
  }
}
export function updateGroundItems(){
  const pp=ctx().player.group.position;
  for(const g of groundItems)g.mesh.position.y=g.y+.02;
  // te ver weg (en ouder dan een minuut): opruimen
  for(let i=groundItems.length-1;i>=0;i--){
    const g=groundItems[i];
    if(ctx().G.elapsed-g.at>60&&ctx().dist2d(g.x,g.z,pp.x,pp.z)>160){groundItems.splice(i,1);terminateGround(g);}
  }
  void ctx().nearestWorldEntry;
}
let groundLook=null;
export function findGroundItem(){
  if(ctx().player.mode!=='foot')return null;
  const pp=ctx().player.group.position;
  const near=groundItems.filter(g=>Math.abs(g.mesh.position.y-pp.y)<2.2&&ctx().dist2d(g.x,g.z,pp.x,pp.z)<1.6);
  if(!near.length)return null;
  near.sort((a,b)=>ctx().dist2d(a.x,a.z,pp.x,pp.z)-ctx().dist2d(b.x,b.z,pp.x,pp.z));
  return near[0];
}

/* ================= VOERTUIGMENU & PANELEN ================= */
// Het menu en de panelen zijn losse scripts (src/game/vehicle-menu.js, vehicle-screens.js): hier alleen
// de inhoud: welke acties nu kunnen en wat ze doen. Alles is ook met window.rcVehicles bereikbaar.
function sheetOpen(){return !!(window.rcVehiclePanels&&window.rcVehiclePanels.open);}
function menuOpen(){return !!(window.rcVehicleMenu&&window.rcVehicleMenu.open);}
if(window.rcVehicleMenu)window.rcVehicleMenu.onChange=on=>{ if(!on)setTimeout(()=>{ if(!window.rcVehicleMenu.open)ctx().G.vehicleUI=false; },0); else ctx().G.vehicleUI=true; };
window.addEventListener("error",e=>console.error("runtime:",e.message,e.filename+":"+e.lineno));
window.addEventListener("unhandledrejection",e=>console.error("runtime-promise:",e.reason&&e.reason.message||e.reason));
let panelMode=null;
function hudElement(id){
  let el=document.getElementById(id);
  if(!el){el=document.createElement('div');el.id=id;const hud=document.getElementById('hud');(hud||document.body).append(el);}
  return el;
}
// wat de speler fysiek vasthoudt (rol rond de speler)
let carryHideT=0;
export function updateCarrying(dt,t){
  const c=ctx().player.carrying;
  if(!c)return;
  const f=new THREE.Vector3(Math.sin(ctx().player.yaw),0,Math.cos(ctx().player.yaw));
  c.mesh.position.set(ctx().player.group.position.x+f.x*.45,ctx().player.group.position.y+1.05+Math.sin(t*2)*.01,ctx().player.group.position.z+f.z*.45);
  c.mesh.rotation.y=ctx().player.yaw+Math.PI/2;
  c.mesh.visible=ctx().player.mode==='foot'&&!ctx().G.paused;
  void carryHideT;
}
// ---- menu ----
// Kiest een menu-item direct (zelfde pad als de muisklik in vehicle-menu.js): de frame kan het menu
// hierna niet meer sluiten voordat de actie liep.
export function chooseVehicleMenu(id){
  const menu=window.rcVehicleMenu;
  if(!menu||!menu.open)return false;
  const i=menu.options().findIndex(o=>o.id===id);
  if(i<0)return false;
  return menu.choose(id);
}
// Kiest een item zonder frame-onderbreking: menu bouwen en meteen kiezen in één aanroep (tests/API).
export function chooseVehicleMenuLazy(match){
  window.__lazyCalls=(window.__lazyCalls||0)+1;
  const car=ctx().player.mode==='car'?ctx().player.vehicle:null;
  if(!openVehicleMenuFor(car))return false;
  const o=(window.rcVehicleMenu?.options()||[]).find(x=>match(x.label));
  if(!o)return false;
  return window.rcVehicleMenu.choose(o.id);
}
export function vehicleMenuEntries(v,target=null){
  const st=stateOf(v);
  const near=nearShop();
  const entries=[];
  const parts=vehiclePartStatus(v,target?.v===v?target:null);
  // "toon alles" staat standaard aan; onderdelen verder weg zijn uitgegrijsd
  const onlyNear=!!ctx().G.vehicleMenuNear;
  for(const p of parts){
    if(onlyNear&&target?.v===v&&target.part!==p.key&&p.key!=='hood'&&p.key!=='trunk'&&p.kind!=='compartment')continue;
    const reachable=ctx().player.mode==='car'||target?.v===v;
    const label=partToggleText(p);
    entries.push({id:'part:'+p.key,label,detail:p.glassBroken?'Het glas is versplinterd; de deur is nu van binnen te openen.':(p.locked?'Op slot: forceer met geweld (alarm, schade).':''),
      icon:'M4 17V9l4-5h8l4 5v8H4Z',disabled:!reachable||(p.damage>=85&&!p.glassBroken&&!p.glass)||(p.broken&&!p.glassBroken),
      run:()=>doPartToggle(v,p.key,!!p.locked)});
  }
  if(ctx().player.mode==='car'&&ctx().player.vehicle===v){
    entries.push({id:'lock',label:st.locked?'Ontgrendel':'Vergrendel',icon:'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v10H5Z',detail:st.locked?'Alle deuren gaan van het slot.':'Alle deuren gaan op slot.',run:()=>doCentralLock(v,!st.locked)});
    entries.push({id:'exit',label:'Uitstappen',icon:'M6 4v12a2 2 0 0 0 2 2h8M14 8l4 4-4 4',detail:'Je stapt uit de wagen.',run:()=>ctx().exitVehicle()});
  }else{
    entries.push({id:'enter',label:'Instappen',icon:'M6 4v12a2 2 0 0 0 2 2h8M14 8l4 4-4 4',detail:'Neem plaats achter het stuur.',disabled:!!st.locked||st.isBroken('doorFL'),
      run:()=>{if(st.locked){vehicleAC.alarm(v,'deur');vehicleAC.say('De wagen is op slot. Eerst ontgrendelen of het raam breken.');return;}ctx().enterVehicle(v);}});
  }
  if(ctx().player.carrying)entries.push({id:'load',label:'Laad '+itemDef(ctx().player.carrying.entry.id).name,icon:'M12 3v12M7 10l5 5 5-5M4 20h16',detail:'Leg wat je draagt in de kofferbak of laadruimte.',
    run:()=>{const slot=Object.values(st.storage).find(s=>['trunk','cargo'].includes(s.id));if(slot)loadCarrying(v,slot.id);else vehicleAC.say('Deze wagen heeft geen kofferbak.');}});
  if(ctx().player.mode==='car'&&ctx().player.vehicle===v&&ctx().player.hasPackage)entries.push({id:'load',label:'Leg pakket in de kofferbak',icon:'M12 3v12M7 10l5 5 5-5M4 20h16',run:()=>{const slot=Object.values(st.storage).find(s=>['trunk','cargo'].includes(s.id));if(!slot)return;const r=st.add(slot.id,'customBox',1,{hint:'missiepakket'});if(r.ok){ctx().player.hasPackage=false;ctx().packageMesh&&(ctx().packageMesh.visible=false);ctx().showSubtitle('Pakket in de kofferbak. Haal het er bij de klant weer uit.',2200,'RICO');}}});
  entries.push({id:'inv',label:'Inventaris',icon:'M4 7h16v13H4ZM8 7V5h8v2',detail:ctx().player.mode==='car'&&ctx().player.vehicle===v?'Pakken en opbergen kan rijdend; plaatsen alleen als je stilstaat.':'Kofferbak, dashboard, middenconsole en de stoelen.',
    run:()=>openVehicleInventory(v)});
  entries.push({id:'inspect',label:'Inspecteer',icon:'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14ZM16 16l5 5',detail:'Slot, brandstof, schade en de stand van alle onderdelen.',run:()=>openVehicleInspect(v)});
  entries.push({id:'search',label:'Doorzoek',icon:'M9 4a5 5 0 1 1 0 10A5 5 0 0 1 9 4ZM12.5 12.5 18 18',detail:'Doorzoek de wagen; verborgen spullen vind je alleen grondig.',run:()=>openVehicleSearch(v)});
  void near;
  // extra's: in beslag nemen na een doorzoeking, uitladen
  const job=vehicleAC.jobFor(v);
  if(job&&job.foundList&&job.foundList.length){
    const illegal=job.foundList.filter(f=>f.legal==='illegal');
    if(illegal.length)entries.push({id:'seize',label:'In beslag nemen',icon:'M5 7h14v4H5ZM4 11h16v9H4Z',detail:'Neem de gevonden verboden goederen als bewijs mee.',
      run:()=>{vehicleAC.seize(v,st,job.foundList);ctx().showToastSmall(illegal.length+' voorwerp(en) in beslag genomen');}});
    else entries.push({id:'document',label:'Leg vast als document',icon:'M6 3h9l4 4v14H6Z',detail:'De vondst als document aan het dossier toevoegen (geen straf).',
      run:()=>ctx().showSubtitle('Vastgelegd: '+job.foundList.map(f=>itemDef(f.entry.id).name).join(', '),2600,'RICO')});
  }
  if(!st.locked)entries.push({id:'empty',label:'Bak leeghalen',icon:'M4 8h16l-2 12H6ZM9 8V4h6v4',detail:'Leg wat je uit de kofferbak haalt op straat neer.',
    run:()=>{const slot=v.isPolice?'trunk':'trunk';const list=st.slot(slot)?st.takeAll(slot):[];if(!list.length)return ctx().showToastSmall('De kofferbak is leeg.');
      const f=ctx().vehicleForward(v),p0=v.group.position;for(const e of list)ctx().groundPlace(e,p0.x-f.x*(v.len/2+1),p0.z-f.z*(v.len/2+1));}});
  return entries;
}
export function openVehicleMenu(){
  // een handeling op de achtergrond (bv. deur die opengaat) loopt via een belofte; hier starten we een
  // nieuwe menu-handeling alleen als er geen menu/paneel open is. Gaat er iets mis, dan blijft E bruikbaar.
  if(!ctx().G.started||ctx().G.dead||ctx().G.paused||ctx().G.mapOpen)return false;
  if(window.rcVehiclePanels&&window.rcVehiclePanels.open)return false;
  if(window.rcVehicleMenu&&window.rcVehicleMenu.open)return false;
  return openVehicleMenuFor(ctx().player.mode==='car'?ctx().player.vehicle:null);
}
// Bouwt het menu voor een voertuig; een auto op de grond (eigen voertuig) of 'car'.
export function openVehicleMenuFor(car){
  // expliciet gedoeld voertuig (API/editor) of zelf zoeken bij de speler
  const target=car||ctx().player.mode!=='foot'?null:vehicleMenuTarget({player:ctx().player,vehicles,camera});
  const v=car||target?.v||null;
  if(!v)return false;
  const entries=vehicleMenuEntries(v,target&&target.v===v?target:null).map(e=>({...e,disabled:!!e.disabled}));
  if(entries.every(e=>e.disabled))return false;
  const st=stateOf(v);
  const title=(v.isPolice?'Politieauto':TYPE_NAMES[v.type]||'Wagen')+(target?' · '+labelForPart(target.part):'');
  window.rcVehicleMenu.open(entries,{title,sub:(st.locked?'op slot':'open')+' · eigenaar: '+ownerName(st.owner)},
    id=>{
      const e=entries.find(x=>x.id===id);
      if(!e||e.disabled){window.rcVehicleMenu.close();return;}
      try{e.run();}catch(err){console.error('voertuigactie',err);}
      window.rcVehicleMenu.close();
    });
  return true;
}
function labelForPart(part){
  const map={doorFL:'bestuurdersdeur',doorFR:'passagiersdeur',doorRL:'achterdeur links',doorRR:'achterdeur rechts',trunk:'kofferbak',hood:'motorkap',body:'in de buurt'};
  return map[part]||part;
}
function ownerName(o){return o==='player'?'jij':o==='police'?'politie':o==='npc'?'een Rotterdammer':'onbekend';}
// ---- panelen ----
export function openVehicleInventory(v,slot){
  panelVehicle=v;panelMode='inventory';
  const hooks={
    take:entry=>{const st=stateOf(v);return takeFromVehicle(v,entry,true);},
    seize:entry=>{const f={entry,slot:slot||'',legal:'illegal'};vehicleAC.seize(v,stateOf(v),[f]);},
    close:()=>closeVehiclePanel(),
  };
  window.rcVehiclePanels.open('inventory',inventoryData(v,slot),hooks,()=>{panelVehicle=null;panelMode=null;});
}
function inventoryData(v,slot){
  const st=stateOf(v);
  const entries=Object.values(st.storage).flatMap(s=>s.entries.map(e=>({e,slot:s.id})));
  return {vehicle:st,title:(v.isPolice?'Politieauto':TYPE_NAMES[v.type]||'Wagen')+' · inventaris',sub:slot?'kofferbak open — kies een locatie voor het voorwerp':'pakken uit de bakken; de vakken zijn '+(vehicleAC.access(st)?'bereikbaar':'donker of op slot'),itemDef,deep:true,usage:id=>st.usage(id),
    onMove:slotId=>{const pending=ctx().G.pendingPlace;if(pending){const r=st.move(pending,slotId);ctx().showToastSmall(r.ok?'Verplaatst':r.reason);ctx().G.pendingPlace=null;openVehicleInventory(v,slot);}}};
}
export function openVehicleSearch(v){
  panelVehicle=v;panelMode='search';
  const st=stateOf(v);
  const hooks={search:mode=>{startVehicleSearch(v,mode);refreshSearchPanel(v);},seize:entry=>{},close:()=>closeVehiclePanel()};
  window.rcVehiclePanels.open('search',searchData(v),hooks,()=>{panelVehicle=null;panelMode=null;});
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
export function refreshSearchPanel(v){
  if(panelMode==='search'&&panelVehicle===v)window.rcVehiclePanels.refresh(searchData(v));
}
export function openVehicleInspect(v){
  panelVehicle=v;panelMode='inspect';
  const st=stateOf(v);
  const parts=vehiclePartStatus(v,null).map(p=>({label:p.label,open:p.open,locked:p.locked,broken:p.broken,damage:p.damage,lockable:p.lockable,key:p.key}));
  window.rcVehiclePanels.open('inspect',{title:(v.isPolice?'Politieauto':TYPE_NAMES[v.type]||'Wagen')+' · status',sub:st.locked?'op slot':'open',parts,state:{owner:st.owner,locked:st.locked,fuel:st.fuel,engine:st.engine,damage:Math.round(100-vehicleHealth(v))}},{
    lock:p=>{st.setLock(p.key,!p.locked);AudioSys.panel[p.locked?'lock':'unlock']?.();openVehicleInspect(v);},
    close:()=>closeVehiclePanel(),itemDef
  },()=>{panelVehicle=null;panelMode=null;});
}
function closeVehiclePanel(){window.rcVehiclePanels.close();panelVehicle=null;panelMode=null;}
function vehicleHealth(v){return v.health;}
// De E-toets: eerst het menu; staat een paneel open, dan sluit E het (behalve als je iets vasthoudt: dan
// leg je het kistje neer/laadt het in de dichtstbijzijnde auto)
export function interactAction(){
  // E = contextactie: een voorwerp optillen/neerzetten/laden, of het voertuigmenu openen.
  if(!ctx().G.started||ctx().G.dead||ctx().G.paused||ctx().G.mapOpen)return false;
  if(window.rcVehicleMenu&&window.rcVehicleMenu.open)return false;
  if(window.rcVehiclePanels&&window.rcVehiclePanels.open)return false;
  if(ctx().player.carrying){
    const c=ctx().player.carrying;
    if(c.mission&&ctx().canDeliverPackage&&ctx().canDeliverPackage()){
      ctx().deliverPackage();
      scene.remove(c.mesh);ctx().player.carrying=null;
      return true;
    }
    const near=nearestVehicle(ctx().player.group.position,9);
    if(near){const slot=Object.values(stateOf(near).storage).find(s=>(s.id==='trunk'||s.id==='cargo'||s.id==='passenger'||s.id==='rear'));if(slot&&loadCarrying(near,slot.id).ok)return true;}
    const pos=ctx().player.group.position;
    groundPlace(c.entry,pos.x,pos.z,ctx().player.yaw);
    scene.remove(c.mesh);ctx().player.carrying=null;
    AudioSys.noiseHit(.1,.2,400);
    ctx().showToastSmall('Neergezet: '+itemDef(c.entry.id).name);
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
    ctx().player.carrying={entry,mesh};
    ctx().showToastSmall('Opgetild: '+itemDef(entry.id).name+' (leg neer of laad in een auto met E)');
    AudioSys.pickup();
    return;
  }
  groundTake(rec);pocketAdd(entry);AudioSys.pickup();ctx().showToastSmall('Opgepakt: '+itemDef(entry.id).name);
}
function isVehicleNear(pos,r){return vehicles.some(v=>ctx().dist2d(pos.x,pos.z,v.group.position.x,v.group.position.z)<r);}
export function nearestVehicle(pos,r){
  let best=null,bd=r;
  for(const v of vehicles){const d=ctx().dist2d(pos.x,pos.z,v.group.position.x,v.group.position.z);if(d<bd){bd=d;best=v;}}
  return best;
}
function nearShop(){return null;}
// ---- HUD-prompt bij een voertuig/voorwerp ----
let lastPromptKind='';
export function vehiclePrompt(){
  if(ctx().G.dead||ctx().G.paused||window.rcVehicleMenu?.open||window.rcVehiclePanels?.open)return '';
  if(ctx().player.carrying)return '<b>[E]</b> '+itemDef(ctx().player.carrying.entry.id).name+' neerzetten of inladen';
  const g=findGroundItem();
  if(g)return '<b>[E]</b> '+itemDef(g.entry.id).name+' oppakken';
  if(ctx().player.mode==='car'&&ctx().player.vehicle)return '<b>[E]</b> voertuig · <b>[F]</b> uitstappen';
  const t=vehicleMenuTarget({player:ctx().player,vehicles,camera});
  if(t)return '<b>[E]</b> '+(t.part.startsWith('door')?'deur':'voertuig')+' '+(TYPE_NAMES[t.v.type]||'')+' · <b>[F]</b> instappen';
  return '';
}


/* ================= NPC-GEBRUIK VAN VOERTUIGEN ================= */
// NPC's gebruiken dezelfde regels en functies als de speler: deuren/laadruimte, inladen, pakken en
// (politie) doorzoeken. Een NPC loopt kort naar de deur of klep, doet een handbeweging, handelt en
// sluit af. De zoektijd is dezelfde als voor de speler (SEARCH_MODES), maar verloopt in één keer in
// plaats van met een animatie: het resultaat telt in het misdaadsysteem.
const npcJobs=[];
function partStandPoint(v,kind){
  const f=ctx().vehicleForward(v),r=ctx().vehicleRight(v),p=v.group.position;
  let x,z;
  if(kind==='trunk'){x=p.x-f.x*(v.len/2+.75);z=p.z-f.z*(v.len/2+.75);}
  else if(kind==='hood'){x=p.x+f.x*(v.len/2+.7);z=p.z+f.z*(v.len/2+.7);}
  else{x=p.x+r.x*(v.wid/2+.95)+f.x*.4;z=p.z+r.z*(v.wid/2+.95)+f.z*.4;}
  if(ctx().inWater(x,z)||ctx().pointInAnyCollider(x,z,.3)){x=p.x-r.x*(v.wid/2+.95)-f.x*.4;z=p.z-r.z*(v.wid/2+.95)-f.z*.4;}
  return {x,z};
}
export function startNpcJob(ped,v,kind,opts={}){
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
  if(ped.ch.real){ped.ch.speed=on?0:(ped.ch.speed||0);if(on)ctx().playGesture(ped.ch,'wave');return;}
  if(on){ped.ch.armR.rotation.x=-1.2;ped.ch.elbowR.rotation.x=-.9;}
}
export function updateNpcJobs(dt){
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
        pos.y=.116+ctx().groundHeight(pos.x,pos.z);
        ped.yaw=Math.atan2(dx,dz);ped.group.rotation.y=ped.yaw;
        ped.phase+=dt*j.speed*2.4;
        if(ped.ch?.real)ped.ch.speed=j.speed;else if(ped.ch)ctx().animateWalk(ped.ch,ped.phase,.9);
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
        if(st.dirty)ctx().G.saveDirty=true;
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
        if(st.dirty)ctx().G.saveDirty=true;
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
            if(e&&itemDef(e.id).legal==='illegal')ctx().showSubtitle('Agent: "Dit mag niet mee. Ik schrijf proces-verbaal op."',2400,'AGENT');
          }
          st.searched.level=Math.max(st.searched?.level||0,job.level||0);void illegal;
          if(own)ctx().addCrime(20,'contraband in je auto',true);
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
export function maintainNpcJobs(dt){
  npcSpawnT-=dt;
  if(npcSpawnT>0)return;
  npcSpawnT=6.5;
  const active=npcJobs.filter(j=>!j.done).length;
  if(active>=2||!ctx().G.started)return;
  const pp=ctx().player.group.position;
  const near=vehicles.filter(v=>v.driver==='parked'&&v!==ctx().player.vehicle&&ctx().dist2d(v.group.position.x,v.group.position.z,pp.x,pp.z)<55);
  if(!near.length)return;
  const v=near[Math.floor(Math.random()*near.length)];
  // de dichtstbijzijnde vrij rondlopende voetganger bij deze auto
  let best=null,bd=22;
  for(const ped of ctx().peds){
    if(ped.state!=='walk'||ped.npcJob||ped.frozen||ped.bike||ped.crashed)continue;
    const d=ctx().dist2d(ped.group.position.x,ped.group.position.z,v.group.position.x,v.group.position.z);
    if(d<bd){bd=d;best=ped;}
  }
  if(!best)return;
  if(best.isCop)startNpcJob(best,v,'pick',{speed:1.5});
  else if(Math.random()<.55)startNpcJob(best,v,'load',{speed:1.5});
  else startNpcJob(best,v,'pick',{speed:1.5});
}


// ---------------------------------------------------------------- verbinden met main.js
export function installVehicleActions(handles){
  H=handles;
  // terugverwijzingen die main.js nodig heeft
  H.vehicleAC=null;
  const AudioSysApi=H.AudioSys;
  vehicleAC=new VehicleActions({AudioSys:AudioSysApi,ui:{say:msg=>H.showToastSmall(msg)},get player(){return H.player;},time:()=>H.G.elapsed,visibles:vehicleVisList,
    crime:(p,label,silent)=>H.addCrime(p,label,silent),
    police:()=>H.policeNear(80)});
  H.installPanelSounds(AudioSysApi);
  H.vehicleAC=vehicleAC;
  return vehicleAC;
}
export function vehicleActionsStats(){return {jobs:vehicleAC?vehicleAC.jobs.size:0,npcJobs:npcJobs.filter(j=>!j.done).length,ground:groundItems.length,carrying:!!ctx().player.carrying};}

export function getPanelVehicle(){return panelVehicle;}
