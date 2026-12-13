#!/usr/bin/env node
/* Plaatst de Erasmus MC-straatobjecten (assets uit tools/emc/props.mjs) deterministisch langs de gevels:
   - kandidaatplekken: 2,6 m uit de gevel, alleen op verhard oppervlak (surface.png: TILES/PAVING/KLINKER) en niet in gebouw/water
   - hoogte uit heights.png (zelfde decodering als realworld.js)
   Schrijft permanente wereldobjecten (kind 'furniture', asset rotterdamchaos.*) naar config/worlds/legacy/legacy-all.json.
   Gebruik: node tools/emc/place.mjs */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {loadWorld} from '../../scripts/lib/world.mjs';
import {ROOT} from '../../scripts/lib/assets.mjs';
import {formatDistrictJSON} from '../../src/world/format.js';
import {mulberry32} from '../../src/engine/random.js';
const W=p=>path.join(ROOT,'public/world',p);
const T=JSON.parse(await fs.readFile(W('terrain.json'),'utf8'));
const raw=async f=>{const {data,info}=await sharp(W(f)).raw().ensureAlpha().toBuffer({resolveWithObject:true});return {d:data,w:info.width,h:info.height};};
const H=await raw('heights.png'),S=await raw('surface.png');
const cell=(x,z)=>[Math.floor((x-T.x0)/T.cell),Math.floor((z-T.z0)/T.cell)];
const ground=(x,z)=>{const [i,j]=cell(x,z),k=(j*H.w+i)*4;return (H.d[k]*256+H.d[k+1])/100-50;};
const surf=(x,z)=>{const [i,j]=cell(x,z);return S.d[(j*S.w+i)*4];};
const PAVED=new Set([1,2,6]);   // KLINKER, TILES, PAVING (zie ground/index.json classes)
const emc=JSON.parse(await fs.readFile(W('emc/emc.json'),'utf8'));
const walls=[];
for(const b of emc.buildings)for(const w of b.walls){
  const r=w.r[0];let L=0,x=0,z=0,ymin=1e9;for(let i=0;i<r.length;i++){const a=r[i],c=r[(i+1)%r.length];L=Math.max(L,Math.hypot(c[0]-a[0],c[2]-a[2]));x+=r[i][0];z+=r[i][2];ymin=Math.min(ymin,r[i][1]);}
  const cx=x/r.length+b.center[0],cz=z/r.length+b.center[1];
  if(L>=8)walls.push({short:b.short,L,cx,cz,n:w.n,yaw:Math.atan2(w.n[0],w.n[1])});
}
const {reg,config}=await loadWorld('legacy');const district='legacy-all';
const exists=tag=>reg.listObjects({district}).some(o=>o.tags.includes(tag));
const rnd=mulberry32(20261213);
const spot=(w,off)=>{const x=w.cx+w.n[0]*off,z=w.cz+w.n[1]*off;return PAVED.has(surf(x,z))?[x,z]:null;};
function add(asset,name,x,z,yaw,tag){
  reg.addObject({kind:'furniture',asset:'rotterdamchaos.'+asset,name,position:[+x.toFixed(2),+ground(x,z).toFixed(2),+z.toFixed(2)],rotation:[0,+yaw.toFixed(4),0],tags:['erasmusmc',tag],props:{}},{district});
}
let n=0;
if(!exists('emc-bike')){ // fietsenstallingen langs de langste gevels op verhard terrein
  const cand=walls.filter(w=>w.L>=14).map(w=>({w,p:spot(w,2.4)})).filter(c=>c.p).sort((a,b)=>b.w.L-a.w.L).slice(0,40);
  const used=[];for(const c of cand){if(n>=8)break;if(used.some(u=>Math.hypot(u[0]-c.p[0],u[1]-c.p[1])<30))continue;used.push(c.p);add('emc_bike_rack','Erasmus MC fietsenstalling',c.p[0],c.p[1],c.w.yaw,'emc-bike');n++;}
}
if(!exists('emc-bollard')){ // paaltjes langs de langste verharde gevel van het hoofdgebouw
  const m=walls.filter(w=>w.short==='07315').map(w=>({w,p:spot(w,1.3)})).filter(c=>c.p).sort((a,b)=>b.w.L-a.w.L)[0];
  if(m){add('emc_bollards','Erasmus MC paaltjes',m.p[0],m.p[1],m.w.yaw,'emc-bollard');n++;}
}
if(!exists('emc-entrance')){ // ingang oostzijde van het hoofdgebouw (Wytemaweg-zijde): dichtstbijzijnde oostelijke gevel bij het ingangspunt
  const E=[-1010,-135];   // ongeveer de oostpunt van het hoofdgebouw (uit PDOK-luchtfoto bepaald)
  const m=walls.filter(w=>(w.short==='07315'||w.short==='08452')&&w.n[0]>.5).map(w=>({w,p:spot(w,3.2),d:Math.hypot(w.cx-E[0],w.cz-E[1])})).filter(c=>c.p).sort((a,b)=>a.d-b.d)[0];
  if(m){add('emc_entrance_canopy','Erasmus MC ingangsluifel',m.p[0],m.p[1],m.w.yaw,'emc-entrance');n++;
    const side=spot(m.w,6);if(side)add('emc_wayfinding_pylon','Erasmus MC bewegwijzering',side[0]+m.w.n[1]*7,side[1]-m.w.n[0]*7,m.w.yaw+Math.PI/2,'emc-entrance');}
}
await fs.writeFile(path.join(ROOT,config.districts[district].file),formatDistrictJSON(reg.export(district)));
console.log('geplaatst',n,'objecten; totaal',reg.listObjects({district}).length);
for(const o of reg.listObjects({district,kind:'furniture'}))console.log(' ',o.id,o.asset,o.position.join(','));
