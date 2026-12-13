#!/usr/bin/env node
/* Genereert de eigen (CC0) Erasmus MC-straatobjecten als GLB met glTF-Transform (geen Blender nodig):
   fietsenstalling, ingangsluifel, bewegwijzeringszuil, paaltjesrij. Meshopt-gecomprimeerd, → public/assets/furniture/rotterdamchaos/.
   Registratie in public/assets/registry.json gebeurt door dit script (afmetingen en kosten worden gemeten).
   Gebruik: node tools/emc/props.mjs */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {Document,NodeIO} from '@gltf-transform/core';
import {EXTMeshoptCompression,KHRMeshQuantization} from '@gltf-transform/extensions';
import {meshopt,weld,dedup,prune} from '@gltf-transform/functions';
import {MeshoptEncoder,MeshoptDecoder} from 'meshoptimizer';

await MeshoptEncoder.ready;
const OUT='public/assets/furniture/rotterdamchaos';fs.mkdirSync(OUT,{recursive:true});
class B{ // eenvoudige meshbouwer (positie, normaal, uv, indices)
  constructor(){this.p=[];this.n=[];this.u=[];this.i=[];}
  quad(a,b,c,d,n){const o=this.p.length/3;for(const v of [a,b,c,d])this.p.push(...v),this.n.push(...n);this.u.push(0,0,1,0,1,1,0,1);this.i.push(o,o+1,o+2,o,o+2,o+3);}
  box(cx,cy,cz,sx,sy,sz){const x=sx/2,y=sy/2,z=sz/2,P=(a,b,c)=>[cx+a*x,cy+b*y,cz+c*z];
    this.quad(P(-1,-1,1),P(1,-1,1),P(1,1,1),P(-1,1,1),[0,0,1]);this.quad(P(1,-1,-1),P(-1,-1,-1),P(-1,1,-1),P(1,1,-1),[0,0,-1]);
    this.quad(P(1,-1,1),P(1,-1,-1),P(1,1,-1),P(1,1,1),[1,0,0]);this.quad(P(-1,-1,-1),P(-1,-1,1),P(-1,1,1),P(-1,1,-1),[-1,0,0]);
    this.quad(P(-1,1,1),P(1,1,1),P(1,1,-1),P(-1,1,-1),[0,1,0]);this.quad(P(-1,-1,-1),P(1,-1,-1),P(1,-1,1),P(-1,-1,1),[0,-1,0]);}
  cyl(cx,cy,cz,r,h,seg=14){const o=this.p.length/3;for(let k=0;k<=seg;k++){const a=k/seg*Math.PI*2,c=Math.cos(a),s=Math.sin(a);
      this.p.push(cx+c*r,cy,cz+s*r,cx+c*r,cy+h,cz+s*r);this.n.push(c,0,s,c,0,s);this.u.push(k/seg,0,k/seg,1);}
    for(let k=0;k<seg;k++){const a=o+k*2;this.i.push(a,a+1,a+3,a,a+3,a+2);}
    const t=this.p.length/3;this.p.push(cx,cy+h,cz);this.n.push(0,1,0);this.u.push(.5,.5);for(let k=0;k<=seg;k++){const a=k/seg*Math.PI*2;this.p.push(cx+Math.cos(a)*r,cy+h,cz+Math.sin(a)*r);this.n.push(0,1,0);this.u.push(.5,.5);}
    for(let k=0;k<seg;k++)this.i.push(t,t+2+k,t+1+k);}
  tube(path,r,seg=8){ // buis langs een polylijn (voor fietsbeugels)
    for(let k=0;k<path.length-1;k++){const a=path[k],b=path[k+1],d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],L=Math.hypot(...d);
      // voorbeeld: assen uitgelijnd met x/y/z; gebruik kleine boxen als benadering van de buis (gelijkmatig, goedkoop)
      const cx=(a[0]+b[0])/2,cy=(a[1]+b[1])/2,cz=(a[2]+b[2])/2;
      this.box(cx,cy,cz,Math.max(r*2,Math.abs(d[0])+r*2*(d[0]===0)),Math.max(r*2,Math.abs(d[1])+r*2*(d[1]===0)),Math.max(r*2,Math.abs(d[2])+r*2*(d[2]===0)));void L;void seg;}}
}
const doc=new Document();const buf=doc.createBuffer();
function mat(name,color,rough,metal,extra={}){const m=doc.createMaterial(name).setBaseColorFactor([...color,1]).setRoughnessFactor(rough).setMetallicFactor(metal);if(extra.emissive)m.setEmissiveFactor(extra.emissive);return m;}
function prim(b,m){const P=doc.createAccessor().setArray(new Float32Array(b.p)).setType('VEC3').setBuffer(buf),N=doc.createAccessor().setArray(new Float32Array(b.n)).setType('VEC3').setBuffer(buf),
  T=doc.createAccessor().setArray(new Float32Array(b.u)).setType('VEC2').setBuffer(buf),I=doc.createAccessor().setArray(new Uint16Array(b.i)).setType('SCALAR').setBuffer(buf);
  return doc.createPrimitive().setAttribute('POSITION',P).setAttribute('NORMAL',N).setAttribute('TEXCOORD_0',T).setIndices(I).setMaterial(m);}
const lin=h=>{const c=[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)].map(v=>v/255);return c.map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);};
const DIMS={};
async function save(name,meshes){
  {const mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];for(const [b] of meshes)for(let k=0;k<b.p.length;k+=3)for(let a=0;a<3;a++){mn[a]=Math.min(mn[a],b.p[k+a]);mx[a]=Math.max(mx[a],b.p[k+a]);}DIMS[name]={width:+(mx[0]-mn[0]).toFixed(3),height:+(mx[1]-mn[1]).toFixed(3),depth:+(mx[2]-mn[2]).toFixed(3)};}
  const d=doc;const mesh=d.createMesh(name);for(const [b,m] of meshes)mesh.addPrimitive(prim(b,m));
  const node=d.createNode(name).setMesh(mesh);const scene=d.getRoot().listScenes()[0]||d.createScene('s');
  for(const s of d.getRoot().listScenes())for(const c of s.listChildren())s.removeChild(c);
  scene.addChild(node);
  await d.transform(weld(),dedup(),prune(),meshopt({encoder:MeshoptEncoder,level:'medium'}));
  const io=new NodeIO().registerExtensions([EXTMeshoptCompression,KHRMeshQuantization]).registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});
  const file=path.join(OUT,name+'.glb');await io.write(file,d);
  // opruimen voor volgende asset
  for(const m of d.getRoot().listMeshes())m.dispose();for(const n of d.getRoot().listNodes())n.dispose();for(const m of d.getRoot().listMaterials())m.dispose();for(const t of d.getRoot().listTextures())t.dispose();
  for(const a of d.getRoot().listAccessors())a.dispose();
  return file;
}
const steel=()=>mat('steel',lin('#9aa1a6'),.35,.9),white=()=>mat('white',lin('#e9ebec'),.55,0),dark=()=>mat('dark',lin('#2a2d31'),.5,.4),green=()=>mat('green',lin('#0b6b4f'),.5,.1);
const out={};

// 1) fietsenstalling: 8 omgekeerde U-beugels (0,75 m × 0,9 m) op 0,75 m h.o.h., 6 m lang
{const b=new B(),n=8,pitch=.75;
 for(let k=0;k<n;k++){const x=(k-(n-1)/2)*pitch;b.cyl(x,0,-.3,.018,.88);b.cyl(x,0,.3,.018,.88);b.box(x,.88,0,.04,.04,.64);}
 b.box(0,.02,0,n*pitch+.2,.04,.9);
 out.emc_bike_rack=await save('emc_bike_rack',[[b,steel()]]);}
// 2) ingangsluifel: wit dak 10 × 5 m, 0,35 m dik, vier stalen kolommen, 4 m vrije hoogte
{const b=new B(),w=mat('canopy',lin('#eef0f1'),.5,0),s=steel();const c=new B();
 b.box(0,4.15,0,10,.35,5);b.box(0,4.0,2.5,10,.08,.05);
 for(const x of [-4.5,4.5])for(const z of [-2,2])c.cyl(x,0,z,.12,4);
 out.emc_entrance_canopy=await save('emc_entrance_canopy',[[b,w],[c,s]]);}
// 3) bewegwijzeringszuil 4 m met groen bord (tekst: Erasmus MC) — tekstuur gemaakt met sharp (SVG)
{const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="256"><rect width="512" height="256" fill="#0b6b4f"/><rect x="10" y="10" width="492" height="236" fill="none" stroke="#fff" stroke-width="5"/><text x="256" y="125" font-family="DejaVu Sans, Arial, sans-serif" font-weight="bold" font-size="76" fill="#fff" text-anchor="middle">Erasmus MC</text><text x="256" y="200" font-family="DejaVu Sans, Arial, sans-serif" font-size="40" fill="#e4f4ec" text-anchor="middle">Hoofdingang ›</text></svg>`;
 const png=await sharp(Buffer.from(svg)).png().toBuffer();
 const tex=doc.createTexture('bord').setImage(png).setMimeType('image/png');
 const board=doc.createMaterial('bord').setBaseColorTexture(tex).setRoughnessFactor(.45).setMetallicFactor(0);
 const b=new B();b.cyl(0,0,0,.07,3.1);const sign=new B();sign.quad([-1,2.35,.06],[1,2.35,.06],[1,3.35,.06],[-1,3.35,.06],[0,0,1]);sign.quad([1,2.35,-.06],[-1,2.35,-.06],[-1,3.35,-.06],[1,3.35,-.06],[0,0,-1]);
 sign.u=[0,1,1,1,1,0,0,0,0,1,1,1,1,0,0,0];   // V omgekeerd (glTF: oorsprong linksboven)
 const back=new B();back.box(0,2.85,0,2.04,1.04,.1);
 out.emc_wayfinding_pylon=await save('emc_wayfinding_pylon',[[b,steel()],[back,dark()],[sign,board]]);}
// 4) paaltjesrij: 6 vaste afzetpaaltjes (0,95 m) langs de gevel
{const b=new B();for(let k=0;k<6;k++)b.cyl((k-2.5)*1.6,0,0,.06,.95);const t=new B();for(let k=0;k<6;k++)t.box((k-2.5)*1.6,.9,0,.14,.02,.14);
 out.emc_bollards=await save('emc_bollards',[[b,steel()],[t,white()]]);void green;}

// registratie
const reg=JSON.parse(fs.readFileSync('public/assets/registry.json','utf8'));
const io=new NodeIO().registerExtensions([EXTMeshoptCompression,KHRMeshQuantization]).registerDependencies({'meshopt.decoder':MeshoptDecoder});
for(const [id,file] of Object.entries(out)){
  const d=await io.read(file);let tris=0;const bb={min:[1e9,1e9,1e9],max:[-1e9,-1e9,-1e9]};
  for(const m of d.getRoot().listMeshes())for(const p of m.listPrimitives()){tris+=p.getIndices().getCount()/3;const pos=p.getAttribute('POSITION');void pos;}
  const rec={id:'rotterdamchaos.'+id.replace(/^emc_/,'emc_'),category:'furniture',name:id.replace(/^emc_/,'Erasmus MC ').replace(/_/g,' '),
    source:{provider:'rotterdamchaos',url:'tools/emc/props.mjs',retrieved:new Date().toISOString().slice(0,10),author:'Rotterdamchaos (procedureel gegenereerd)'},
    license:{id:'CC0',url:'https://creativecommons.org/publicdomain/zero/1.0/'},files:{main:'assets/furniture/rotterdamchaos/'+id+'.glb'},
    tags:['erasmusmc','furniture','procedural'],cost:{triangles:tris,drawCalls:d.getRoot().listMeshes().reduce((n,m)=>n+m.listPrimitives().length,0),textureBytes:0,fileBytes:fs.statSync(file).size},
    dimensions:DIMS[id],materials:d.getRoot().listMaterials().map(m=>m.getName()),animations:[]};
  const k=reg.assets.findIndex(a=>a.id===rec.id);if(k>=0)reg.assets[k]=rec;else reg.assets.push(rec);
  console.log('✓',rec.id,tris,'tris',rec.dimensions);
}
fs.writeFileSync('public/assets/registry.json',JSON.stringify(reg,null,1));
