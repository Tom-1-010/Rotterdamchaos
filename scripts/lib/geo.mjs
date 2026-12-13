/* Geografische data-pijplijn (echte data, open licenties):
   - 3D BAG (api.3dbag.nl, CC BY 4.0): gebouwen — voetafdruk (LoD0) + hoogtes/bouwjaar.
   - PDOK BGT (api.pdok.nl/kadaster/bgt, CC0): wegen, fietspaden, voetpaden, water, bruggen (overbruggingsdeel), groen, bomen, straatmeubilair.
   - Overpass (overpass-api.de, ODbL) optioneel: `geo fetch overpass` (in de cloudsandbox soms onbereikbaar; niet vereist).
   Ruwe data -> data/geo/<district>/<laag>.json (RD-meters, compact). `geo build <district>` zet lagen om naar config/worlds/**.json. */
import {formatDistrictJSON} from '../../src/world/format.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import {ROOT,loadRegistry} from './assets.mjs';
import {loadDistrictsConfig} from './world.mjs';
import {createProjection} from '../../src/world/geo-rd.js';
import {WorldRegistry} from '../../src/world/registry.js';
import {buildGeoLayers} from '../../src/world/geo-layers.js';

const BGT='https://api.pdok.nl/kadaster/bgt/ogc/v1/collections';
const RD='http://www.opengis.net/def/crs/EPSG/0/28992';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function getJSON(url,tries=3){
  for(let i=0;i<tries;i++){
    try{const r=await fetch(url,{headers:{'User-Agent':'rotterdamchaos-geo','Accept':'application/json'}});if(r.ok)return await r.json();if(r.status<500&&r.status!==429)throw new Error(`${url} -> ${r.status}`);}
    catch(e){if(i===tries-1)throw e;}await sleep(800*(i+1));
  }
}
const round=(v,d=2)=>Math.round(v*10**d)/10**d;
const ringRD=ring=>ring.map(([x,y])=>[round(x),round(y)]);

/* 3D BAG WFS (data.3dbag.nl): één request voor het hele bbox. De OGC-API (api.3dbag.nl) pagineert onbetrouwbaar (minder items per pagina). */
export async function fetch3dbag(bbox,{log=()=>{}}={}){
  const url=`https://data.3dbag.nl/api/BAG3D/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=BAG3D:lod12&outputFormat=json&bbox=${bbox.join(',')},urn:ogc:def:crs:EPSG::28992&count=5000`;
  const d=await getJSON(url);const out=[];
  for(const f of d.features||[]){
    const p=f.properties||{},g=f.geometry;if(!g||g.type!=='Polygon'&&g.type!=='MultiPolygon')continue;
    const ring=(g.type==='Polygon'?g.coordinates[0]:g.coordinates[0][0]).map(([x,y])=>[round(x),round(y)]);
    out.push({id:p.identificatie,footprint:ring,hGround:round(p.b3_h_maaiveld??0),hRoof:round(p.b3_h_max??((p.b3_h_maaiveld??0)+10)),hRoof50:round(p.b3_h_50p??0),roof:p.b3_dak_type||null,floors:p.b3_bouwlagen??null,year:p.oorspronkelijkbouwjaar??null});
  }
  log(`3dbag: ${out.length} panden (matched ${d.numberMatched})`);return out;
}
export async function fetchBgt(collection,bbox,{log=()=>{}}={}){
  const out=[];let url=`${BGT}/${collection}/items?bbox=${bbox.join(',')}&bbox-crs=${RD}&crs=${RD}&limit=1000&f=json`,page=0;
  while(url&&page<40){
    const d=await getJSON(url);
    for(const f of d.features||[]){
      const p=f.properties||{},g=f.geometry;if(!g)continue;
      const keep={bag:p.bag_pnd||null,function:p.functie||p.type||p.plus_type||null,surface:p.fysiek_voorkomen||p.plus_fysiek_voorkomen||null,level:p.relatieve_hoogteligging??0,type:p.plus_type||p.type||null};
      if(g.type==='Polygon')out.push({id:f.id,...keep,ring:ringRD(g.coordinates[0]),holes:g.coordinates.slice(1).map(ringRD)});
      else if(g.type==='MultiPolygon')g.coordinates.forEach((poly,i)=>out.push({id:`${f.id}#${i}`,...keep,ring:ringRD(poly[0]),holes:poly.slice(1).map(ringRD)}));
      else if(g.type==='Point')out.push({id:f.id,...keep,point:[round(g.coordinates[0]),round(g.coordinates[1])]});
    }
    const next=(d.links||[]).find(l=>l.rel==='next');url=next?.href||null;page++;log(`bgt/${collection} pagina ${page}: ${out.length}`);
  }
  return out;
}
export const BGT_LAYERS=['pand','wegdeel','ondersteunendwegdeel','waterdeel','overbruggingsdeel','begroeidterreindeel','onbegroeidterreindeel','vegetatieobject_punt','straatmeubilair','kunstwerkdeel_vlak'];

export async function run(cmd,pos,flags){
  const cfg=await loadDistrictsConfig();
  if(cmd==='fetch'){
    const [source]=pos;const district=flags.district||'erasmusbrug';
    const bbox=String(flags.bbox||'').split(',').map(Number);
    if(bbox.length!==4||bbox.some(n=>!Number.isFinite(n)))throw new Error('--bbox minX,minY,maxX,maxY in RD-meters (EPSG:28992) vereist');
    const dir=path.join(ROOT,'data/geo',district);await fs.mkdir(dir,{recursive:true});const log=m=>console.error(m);
    const meta={bbox,crs:'EPSG:28992',fetched:new Date().toISOString().slice(0,10),sources:{}};
    const write=async(name,data)=>{await fs.writeFile(path.join(dir,name+'.json'),JSON.stringify(data));return data.length;};
    if(source==='3dbag'){meta.sources['3dbag']={url:'https://api.3dbag.nl',license:'CC BY 4.0'};meta.count3dbag=await write('3dbag',await fetch3dbag(bbox,{log}));}
    else if(source==='bgt'){
      meta.sources.bgt={url:'https://api.pdok.nl/kadaster/bgt/ogc/v1',license:'CC0 1.0'};
      for(const l of (flags.layers?String(flags.layers).split(','):BGT_LAYERS)){meta['count_'+l]=await write('bgt-'+l,await fetchBgt(l,bbox,{log}));}
    }else throw new Error('bron: 3dbag | bgt  (overpass: zie CLAUDE.md)');
    const mp=path.join(dir,'meta.json');const old=await fs.readFile(mp,'utf8').then(JSON.parse).catch(()=>({sources:{}}));
    await fs.writeFile(mp,JSON.stringify({...old,...meta,sources:{...old.sources,...meta.sources}},null,1));return meta;
  }
  if(cmd==='build'){
    const [district]=pos;if(!district)throw new Error('geo build <districtId>');
    const [worldId,world]=Object.entries(cfg.worlds).find(([,w])=>w.districts[district])||[];if(!world)throw new Error('onbekend district');
    if(!world.projection)throw new Error('wereld heeft geen projectie');
    const dir=path.join(ROOT,'data/geo',district);const read=async n=>JSON.parse(await fs.readFile(path.join(dir,n+'.json'),'utf8').catch(()=>'[]'));
    const raw={buildings:await read('3dbag')};for(const l of BGT_LAYERS)raw[l]=await read('bgt-'+l);
    const proj=createProjection(world.projection.originRD);
    const reg=new WorldRegistry({districts:world.districts,assets:await loadRegistry(),chunkSize:128});
    const keepManual=flags['keep-manual']!==false;
    // handmatig geplaatste objecten (niet geo:*) behouden
    const file=path.join(ROOT,world.districts[district].file);
    const prev=await fs.readFile(file,'utf8').then(JSON.parse).catch(()=>null);
    if(prev&&keepManual)reg.importDistrict({...prev,objects:prev.objects.filter(o=>!(o.tags||[]).includes('geo'))});
    const n=buildGeoLayers(reg,district,raw,proj,{seed:world.seed,chunkSize:128});
    await fs.writeFile(file,formatDistrictJSON(reg.export(district)));
    return {district,file:world.districts[district].file,...n};
  }
  throw new Error('geo: fetch <3dbag|bgt> --district id --bbox minX,minY,maxX,maxY | build <district>');
}
