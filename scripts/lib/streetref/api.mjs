/* Server-kant van de editor/AI-API (alleen via de dev-server, localhost). Leest de beelddatabase; schrijft alleen data/streetref/** en (via accept) proposals. */
import fs from 'node:fs/promises';
import * as S from './store.mjs';
import {coverage} from '../../../src/streetref/refpoints.js';
import {wgsToDev} from '../../../src/streetref/frames.js';
import {imagePath} from './collect.mjs';
import {report} from './cli.mjs';

const dev=im=>wgsToDev(im.lat,im.lon);
const slim=im=>({id:im.id,source:im.source,lat:im.lat,lon:im.lon,heading:im.heading,headingSource:im.headingSource,date:im.date,license:im.license,author:im.author,url:im.url,
  res:im.width+'x'+im.height,pano:!!im.pano,street:im.street,chunk:im.chunk,analysis:im.analysis,score:im.score,downloaded:!!im.sha,dev:(({x,z})=>[+x.toFixed(1),+z.toFixed(1)])(dev(im))});
export async function handle(action,body={}){
  const db=await S.loadDb();
  if(action==='report')return report();
  if(action==='images'){
    let l=db.images;
    if(body.featureIds){const ids=new Set(body.featureIds),linked=new Set();for(const [iid,a] of Object.entries(db.analysis))if(a.targets?.some(t=>ids.has(t.featureId)))linked.add(iid);
      l=db.images.filter(i=>linked.has(i.id)).map(i=>({...slim(i),linked:true,targets:db.analysis[i.id].targets.filter(t=>ids.has(t.featureId)).map(t=>({featureId:t.featureId,facade:t.facade.hex,confidence:t.facade.confidence,distance:t.distance}))}));
      if(body.includeNearby&&body.near){const n=db.images.filter(i=>!linked.has(i.id)&&Math.hypot(dev(i).x-body.near.x,dev(i).z-body.near.z)<(body.near.r||80)).map(slim);l=[...l,...n];}
      return l.sort((a,b)=>b.score-a.score).slice(0,body.limit||30);}
    if(body.near){l=l.filter(i=>{const d=dev(i);return Math.hypot(d.x-body.near.x,d.z-body.near.z)<(body.near.r||80);});}
    if(body.street)l=l.filter(i=>i.street===body.street);
    return l.sort((a,b)=>b.score-a.score).slice(0,body.limit||30).map(slim);
  }
  if(action==='image'){const im=db.byId.get(body.id);if(!im)throw new Error('onbekend beeld');return {image:slim(im),analysis:db.analysis[im.id]||null};}
  if(action==='coverage'){const pts=await S.loadPoints({street:body.street||null});const c=coverage(pts,db.images);return {points:c.points,covered:c.covered,ratio:c.ratio,perStreet:Object.fromEntries(Object.entries(c.perStreet).sort((a,b)=>b[1].points-a[1].points).slice(0,40))};}
  if(action==='proposals'){let p=db.proposals;if(body.featureIds){const s=new Set(body.featureIds);p=p.filter(x=>s.has(x.featureId));}if(body.status)p=p.filter(x=>x.status===body.status);return p;}
  if(action==='setStatus'){const p=db.proposals.find(x=>x.id===body.id);if(!p)throw new Error('onbekend voorstel');if(!['proposed','accepted','rejected','reverted'].includes(body.status))throw new Error('ongeldige status');p.status=body.status;await S.saveDb(db);return p;}
  if(action==='missing'){ // ontbrekende omgevingsdetails rond een positie: CV-regio's + (indien aanwezig) LLM-detail
    const {x,z,r=80}=body,near=db.images.filter(i=>{const d=dev(i);return Math.hypot(d.x-x,d.z-z)<r&&db.analysis[i.id];});
    const veg=near.map(i=>db.analysis[i.id].regions?.vegetation||0),m=veg.length?veg.reduce((a,b)=>a+b,0)/veg.length:null;
    return {images:near.length,meanVegetationShare:m==null?null:+m.toFixed(3),hints:[...(m>0.18?['veel groen in de foto\'s: controleer bomen/beplanting in de wereld']:[]),...(near.length?[]:['geen geanalyseerde foto\'s in de buurt'])],
      llm:near.map(i=>db.analysis[i.id].llm).filter(Boolean).slice(0,3)};
  }
  if(action==='analyze'){const {analyzeAll,propose}=await import('./analyze.mjs');const a=await analyzeAll({limit:body.limit||20,force:!!body.force,log:()=>{}});const p=await propose({log:()=>{}});return {...a,proposals:p.length};}
  if(action==='collect'){const {collect,download}=await import('./collect.mjs');const c=await collect({street:body.street,sources:body.sources||['commons'],maxJobs:body.maxJobs||4,log:()=>{}});const d=await download({only:body.street,limit:body.download||10,log:()=>{}});return {...c,download:d};}
  throw new Error('onbekende streetref-actie: '+action);
}
export async function imageFile(id){if(!/^[A-Za-z0-9_.-]+$/.test(id))throw new Error('ongeldig id');return fs.readFile(imagePath(id));}

/** Perspectiefbeeld van een foto: voor panorama's op een kompas-azimut (met geschatte yaw), anders het beeld zelf. */
export async function viewFile(id,{az=null,fov=70}={}){
  const buf=await imageFile(id);if(az==null)return buf;
  const db=await S.loadDb(),a=db.analysis[id],im=db.byId.get(id);if(!im?.pano||a?.pano?.shift==null)return buf;
  const {perspectiveView}=await import('./project.mjs');return perspectiveView(buf,{azimuth:+az,shift:a.pano.shift,fov:+fov});
}
