#!/usr/bin/env node
/* Erasmus MC — brondata ophalen (alleen de relevante uitsnede).
   1. 3D BAG LoD 2.2 (api.3dbag.nl, CC BY 4.0) per campus-pand → data/geo/erasmusmc/lod22/<pand>.json (CityJSON-feature + transform)
   2. PDOK Luchtfoto RGB (service.pdok.nl, CC0) 600×530 m uitsnede → data/geo/erasmusmc/luchtfoto.jpg (alleen referentie/QA)
   Gebruik: NODE_USE_ENV_PROXY=1 node tools/emc/fetch.mjs */
import fs from 'node:fs';
import path from 'node:path';
import {CAMPUS_PANDEN} from './campus.mjs';
const dir='data/geo/erasmusmc';fs.mkdirSync(dir+'/lod22',{recursive:true});
const bag=JSON.parse(fs.readFileSync(dir+'/3dbag.json','utf8'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const meta=[];
for(const suf of CAMPUS_PANDEN){
  const p=bag.find(b=>b.id.endsWith(suf));if(!p){console.log('onbekend',suf);continue;}
  const f=path.join(dir,'lod22',p.id+'.json');
  if(!fs.existsSync(f)){
    let d;for(let i=0;i<4;i++){const r=await fetch(`https://api.3dbag.nl/collections/pand/items/${p.id}`,{headers:{Accept:'application/json'}});if(r.ok){d=await r.json();break;}await sleep(1500*(i+1));}
    if(!d){console.log('mislukt',p.id);continue;}
    fs.writeFileSync(f,JSON.stringify({id:p.id,transform:d.metadata.transform,feature:d.feature}));
  }
  meta.push({id:p.id,year:p.year,footprintVertices:p.footprint.length,hMax:+(p.hRoof-p.hGround).toFixed(1)});console.log('✓',p.id,p.year,(p.hRoof-p.hGround).toFixed(1));
}
fs.writeFileSync(dir+'/lod22-index.json',JSON.stringify({fetched:new Date().toISOString().slice(0,10),source:'3D BAG api.3dbag.nl (CC BY 4.0, 3DGI et al.)',pands:meta},null,1));
if(!fs.existsSync(dir+'/luchtfoto.jpg')){
  const r=await fetch('https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0?service=WMS&version=1.3.0&request=GetMap&layers=Actueel_orthoHR&styles=&crs=EPSG:28992&bbox=91500,435950,92100,436480&width=1200&height=1060&format=image/jpeg');
  if(r.ok)fs.writeFileSync(dir+'/luchtfoto.jpg',Buffer.from(await r.arrayBuffer()));
}
