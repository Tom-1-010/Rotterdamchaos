import {chunkKey,chunkBounds} from './chunks.js';
import {hashString} from '../engine/random.js';
/* Zet ruwe geodata (RD-meters) om naar registry-objecten: één 'geo-layer'-object per (chunk, laag).
   Pure functie (geen three) — gedeeld door de CLI (`rc geo build`) en tests. Object-id's zijn deterministisch en permanent:
   `<district>.geo.<laag>.<cx>_<cz>`; feature-id's blijven de brons-id's (BAG: NL.IMBAG.Pand.*, BGT: lokaalId). */
const r2=v=>Math.round(v*100)/100;
/** Douglas-Peucker voor gesloten ringen (BGT-bogen zijn zeer fijn bemonsterd). eps in meters. */
export function simplifyRing(ring,eps=.12){
  if(ring.length<=4)return ring;
  const pts=ring[0][0]===ring[ring.length-1][0]&&ring[0][1]===ring[ring.length-1][1]?ring.slice(0,-1):ring.slice();
  const dp=(a,b,keep)=>{
    let maxD=0,idx=-1;const [ax,az]=pts[a],[bx,bz]=pts[b],dx=bx-ax,dz=bz-az,L=Math.hypot(dx,dz)||1e-9;
    for(let i=a+1;i<b;i++){const d=Math.abs((pts[i][0]-ax)*dz-(pts[i][1]-az)*dx)/L;if(d>maxD){maxD=d;idx=i;}}
    if(maxD>eps&&idx>0){keep[idx]=1;dp(a,idx,keep);dp(idx,b,keep);}
  };
  const keep=new Uint8Array(pts.length);keep[0]=1;keep[pts.length-1]=1;
  // splits de ring op het verste punt zodat DP niet op een gesloten lus degenereert
  let far=0,fd=0;for(let i=1;i<pts.length;i++){const d=Math.hypot(pts[i][0]-pts[0][0],pts[i][1]-pts[0][1]);if(d>fd){fd=d;far=i;}}
  keep[far]=1;dp(0,far,keep);
  const rest=pts.slice(far).concat([pts[0]]);const sub=[];for(const p of rest)sub.push(p);
  const k2=new Uint8Array(sub.length);k2[0]=1;k2[sub.length-1]=1;
  const dp2=(a,b)=>{let maxD=0,idx=-1;const [ax,az]=sub[a],[bx,bz]=sub[b],dx=bx-ax,dz=bz-az,L=Math.hypot(dx,dz)||1e-9;for(let i=a+1;i<b;i++){const d=Math.abs((sub[i][0]-ax)*dz-(sub[i][1]-az)*dx)/L;if(d>maxD){maxD=d;idx=i;}}if(maxD>eps&&idx>0){k2[idx]=1;dp2(a,idx);dp2(idx,b);}};
  dp2(0,sub.length-1);
  const out=pts.slice(0,far+1).filter((_,i)=>keep[i]).concat(sub.slice(1,-1).filter((_,i)=>k2[i+1]));
  return out.length>=3?out:ring;
}
export const DEFAULT_HEIGHT=12; // m, schatting als 3D BAG geen hoogte heeft (hs:'estimate' in de feature)
export const LAYER_KIND={buildings:'building',roads:'road',water:'water',bridges:'bridge',green:'vegetation',trees:'vegetation',furniture:'furniture'};

export function classifyRoad(f){
  const s=`${f.function||''} ${f.surface||''}`.toLowerCase();
  if(/fietspad/.test(s))return 'bike';
  if(/voetpad|voetgangersgebied|trottoir|voetgangers/.test(s))return 'foot';
  if(/parkeer/.test(s))return 'parking';
  if(/rijbaan|weg|spoor|inrit|overweg/.test(s))return 'road';
  return 'paved';
}
export function buildGeoLayers(registry,district,raw,projection,{chunkSize=128,seed=1}={}){
  const loc=([x,y])=>{const p=projection.rdToLocal(x,y);return [p.x,p.z];};
  const cells=new Map(); // `${layer}|${chunk}` -> {layer,chunk,features:[]}
  const add=(layer,center,feat)=>{
    const ck=chunkKey(center[0],center[1],chunkSize),k=layer+'|'+ck;
    let c=cells.get(k);if(!c){c={layer,chunk:ck,features:[]};cells.set(k,c);}c.features.push(feat);
  };
  const centroid=ring=>{let x=0,z=0;for(const p of ring){x+=p[0];z+=p[1];}return [x/ring.length,z/ring.length];};
  const stat={buildings:0,roads:0,water:0,bridges:0,green:0,trees:0,furniture:0};
  const rel=(ring,ox,oz)=>simplifyRing(ring.map(([x,z])=>[r2(x-ox),r2(z-oz)]));
  const polyFeat=(layer,f,extra)=>{
    const ring=f.ring.map(loc),c=centroid(ring);const b=chunkBounds(chunkKey(c[0],c[1],chunkSize),chunkSize),ox=b.x1,oz=b.z1;
    const feat={id:f.id,ring:rel(ring,ox,oz),...extra};
    if(f.holes?.length)feat.holes=f.holes.map(h=>rel(h.map(loc),ox,oz));
    add(layer,c,feat);stat[layer]++;
  };
  // Gebouwen: voetafdrukken uit BGT 'pand' (compleet) + hoogtes uit 3D BAG (indien beschikbaar, gekoppeld via BAG-id); 3D BAG-panden zonder BGT-pand worden ook toegevoegd.
  const bag=new Map((raw.buildings||[]).map(b=>[String(b.id).replace('NL.IMBAG.Pand.',''),b]));const used=new Set();
  for(const f of raw.pand||[]){
    if(!f.ring)continue;const b=f.bag&&bag.get(String(f.bag));if(b)used.add(String(f.bag));
    polyFeat('buildings',f,{h:b?r2(Math.max(2.5,b.hRoof-b.hGround)):DEFAULT_HEIGHT,hs:b?'3dbag':'estimate',roof:b?.roof??null,year:b?.year??null});
  }
  for(const [k,b] of bag)if(!used.has(k))polyFeat('buildings',{id:b.id,ring:b.footprint},{h:r2(Math.max(2.5,b.hRoof-b.hGround)),hs:'3dbag',roof:b.roof,year:b.year});
  for(const l of ['wegdeel','ondersteunendwegdeel'])for(const f of raw[l]||[]){if(f.ring)polyFeat('roads',f,{cls:classifyRoad(f),lvl:f.level||0});}
  for(const f of raw.waterdeel||[])if(f.ring)polyFeat('water',f,{});
  for(const f of raw.overbruggingsdeel||[])if(f.ring)polyFeat('bridges',f,{lvl:f.level||1,fn:f.function});
  for(const l of ['begroeidterreindeel','onbegroeidterreindeel'])for(const f of raw[l]||[])if(f.ring)polyFeat('green',f,{veg:l==='begroeidterreindeel',surface:f.surface});
  for(const f of raw.kunstwerkdeel_vlak||[])if(f.ring)polyFeat('bridges',f,{lvl:f.level||0,fn:f.function||'kunstwerk',kw:true});
  const pointLayer=(layer,list,mk)=>{for(const f of list||[]){if(!f.point)continue;const p=loc(f.point),b=chunkBounds(chunkKey(p[0],p[1],chunkSize),chunkSize);add(layer,p,{id:f.id,p:[r2(p[0]-b.x1),r2(p[1]-b.z1)],...mk(f)});stat[layer]++;}};
  pointLayer('trees',raw.vegetatieobject_punt,f=>({t:f.type||f.function}));
  pointLayer('furniture',raw.straatmeubilair,f=>({t:f.type||f.function}));
  let objects=0;
  const gid=`${district}.terrain.ground`;
  if(!registry.getObject(gid)){const b=registry.districts[district]?.bounds;if(b)registry.addObject({id:gid,kind:'terrain',source:'procedural',proc:'ground-plane',district,name:'Grondvlak',position:[0,0,0],tags:['geo','ground'],props:{size:Math.max(b.x2-b.x1,b.z2-b.z1)+400,y:-.6}},{district});}
  for(const c of [...cells.values()].sort((a,b)=>(a.layer+a.chunk).localeCompare(b.layer+b.chunk))){
    const [cx,cz]=c.chunk.split(',').map(Number);
    c.features.sort((a,b)=>String(a.id)<String(b.id)?-1:1);
    const id=`${district}.geo.${c.layer}.${cx}_${cz}`;
    if(registry.getObject(id))registry.removeObject(id);
    registry.addObject({id,kind:LAYER_KIND[c.layer],source:'procedural',proc:'geo-layer',district,name:`${c.layer} ${cx},${cz}`,
      position:[cx*chunkSize,0,cz*chunkSize],tags:['geo',c.layer],locked:false,props:{layer:c.layer,seed:hashString(seed+id),features:c.features}},{district});objects++;
  }
  return {objects,features:stat};
}
