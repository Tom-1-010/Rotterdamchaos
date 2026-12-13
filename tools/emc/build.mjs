#!/usr/bin/env node
/* Erasmus MC — bouwt public/world/emc/emc.json uit 3D BAG LoD 2.2 (data/geo/erasmusmc/lod22/*.json).
   - RD (EPSG:28992 + NAP) → lokaal stelsel van de game (x oost, y NAP, z zuid) via src/world/geo*.js
   - per pand: verticale/hellende gevelvlakken (ringen + gaten) en een getrianguleerd dak
   - coördinaten relatief aan het pandcentrum, afgerond op 1 cm
   Deterministisch; geen netwerk nodig. Gebruik: node tools/emc/build.mjs */
import fs from 'node:fs';
import * as THREE from 'three';
import {rdToWgs84} from '../../src/world/geo-rd.js';
import {ll} from '../../src/world/geo.js';
import {BUILDING_META} from './campus.mjs';

const dir='data/geo/erasmusmc/lod22';
const toLocal=(x,y,z)=>{const w=rdToWgs84(x,y);const [e,s]=ll(w.lat,w.lon);return [e,z,s];};
const r2=v=>Math.round(v*100)/100;
function newell(ring){let nx=0,ny=0,nz=0;for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length];nx+=(a[1]-b[1])*(a[2]+b[2]);ny+=(a[2]-b[2])*(a[0]+b[0]);nz+=(a[0]-b[0])*(a[1]+b[1]);}const l=Math.hypot(nx,ny,nz)||1;return [nx/l,ny/l,nz/l];}
function triangulate(rings,n){
  // projecteer op het vlak waar de normaal het grootst is
  const ax=Math.abs(n[0]),ay=Math.abs(n[1]),az=Math.abs(n[2]);const drop=ay>=ax&&ay>=az?1:ax>=az?0:2;
  const p2=p=>drop===1?new THREE.Vector2(p[0],p[2]):drop===0?new THREE.Vector2(p[1],p[2]):new THREE.Vector2(p[0],p[1]);
  const all=rings.flat(),outer=rings[0].map(p2),holes=rings.slice(1).map(r=>r.map(p2));
  let idx;try{idx=THREE.ShapeUtils.triangulateShape(outer,holes);}catch{return [];}
  // oriënteer driehoeken zodat hun normaal met n meeloopt
  return idx.map(([a,b,c])=>{const A=all[a],B=all[b],C=all[c];const ux=B[0]-A[0],uy=B[1]-A[1],uz=B[2]-A[2],vx=C[0]-A[0],vy=C[1]-A[1],vz=C[2]-A[2];
    const cx=uy*vz-uz*vy,cy=uz*vx-ux*vz,cz=ux*vy-uy*vx;return (cx*n[0]+cy*n[1]+cz*n[2])<0?[a,c,b]:[a,b,c];});
}
const out={generated:new Date().toISOString().slice(0,10),source:'3D BAG LoD 2.2 (api.3dbag.nl), CC BY 4.0, 3DGI et al.',crs:'lokaal ENU (x oost, y NAP, z zuid), oorsprong 51.9090N 4.4860E',buildings:[]};
for(const f of fs.readdirSync(dir).sort()){
  const d=JSON.parse(fs.readFileSync(`${dir}/${f}`,'utf8')),T=d.transform,F=d.feature;
  const V=F.vertices.map(v=>toLocal(v[0]*T.scale[0]+T.translate[0],v[1]*T.scale[1]+T.translate[1],v[2]*T.scale[2]+T.translate[2]));
  const surfaces=[];
  for(const co of Object.values(F.CityObjects)){
    if(co.type!=='BuildingPart')continue;
    const g=(co.geometry||[]).find(x=>String(x.lod)==='2.2')||(co.geometry||[]).find(x=>String(x.lod)==='1.3')||(co.geometry||[])[0];if(!g)continue;
    const shells=g.type==='Solid'?g.boundaries:[g.boundaries],sem=g.semantics;
    shells.forEach((sh,si)=>sh.forEach((surf,i)=>{
      const type=sem?.surfaces?.[(g.type==='Solid'?sem.values[si]:sem.values)[i]]?.type||'?';
      surfaces.push({type,rings:surf.map(r=>r.map(k=>V[k]))});
    }));
  }
  let minY=1e9,maxY=-1e9,sx=0,sz=0,sn=0;
  for(const s of surfaces)for(const p of s.rings[0]){minY=Math.min(minY,p[1]);maxY=Math.max(maxY,p[1]);sx+=p[0];sz+=p[2];sn++;}
  const cx=Math.round(sx/sn),cz=Math.round(sz/sn);
  const rel=p=>[r2(p[0]-cx),r2(p[1]),r2(p[2]-cz)];
  const walls=[],rp=[],ri=[],slopes=[];let baseY=1e9;
  for(const s of surfaces){
    if(s.type==='GroundSurface'){continue;}
    const n=newell(s.rings[0]);if(!Number.isFinite(n[0]))continue;
    if(s.type==='WallSurface'&&Math.abs(n[1])<.25){
      walls.push({r:s.rings.map(r=>r.map(rel)),n:[r2(n[0]),r2(n[2])]});for(const p of s.rings[0])baseY=Math.min(baseY,p[1]);
    }else{
      const tri=triangulate(s.rings,n),all=s.rings.flat();
      const slope=Math.acos(Math.min(1,Math.abs(n[1])))*180/Math.PI;
      const target=(s.type==='RoofSurface'&&Math.abs(n[1])>.9)?'roof':'slope';
      if(target==='roof'){const o=rp.length/3;for(const p of all)rp.push(...rel(p));for(const [a,b,c] of tri)ri.push(o+a,o+b,o+c);}
      else slopes.push({p:all.map(rel).flat(),i:tri.flat(),n:[r2(n[0]),r2(n[1]),r2(n[2])],deg:Math.round(slope)});
    }
  }
  const id=d.id,short=id.slice(-5),meta=BUILDING_META[short]||{};
  out.buildings.push({id,short,name:meta.name||('Erasmus MC '+short),style:meta.style||'ribbon',center:[cx,cz],baseY:r2(baseY<1e8?baseY:minY),roofY:r2(maxY),walls,roof:{p:rp,i:ri},slopes});
  console.log(short,meta.style||'ribbon','walls',walls.length,'roofTris',ri.length/3,'slopes',slopes.length,'h',(maxY-minY).toFixed(1));
}
// uitsnijzones voor het 3D Rotterdam-fotomodel: BAG-voetafdrukken van het complex (lokale coördinaten)
const bag=JSON.parse(fs.readFileSync('data/geo/erasmusmc/3dbag.json','utf8'));
out.zones=out.buildings.map(b=>{const p=bag.find(x=>x.id===b.id);return {id:b.id,ring:p.footprint.map(([x,y])=>{const q=toLocal(x,y,0);return [r2(q[0]),r2(q[2])];})};});
fs.mkdirSync('public/world/emc',{recursive:true});
fs.writeFileSync('public/world/emc/emc.json',JSON.stringify(out));
console.log('geschreven',(fs.statSync('public/world/emc/emc.json').size/1024).toFixed(0),'kB',out.buildings.length,'gebouwen');
