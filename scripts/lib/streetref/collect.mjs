/* Verzamelen: referentiepunten -> zoekcellen -> bronnen -> database (met wachtrij, hervatten, dedupe, prioriteit) en downloaden van beelden. */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import {JobQueue} from '../../../src/streetref/queue.js';
import {legacyToWgs,wgsToLegacy,haversine} from '../../../src/streetref/frames.js';
import {imageId,validateImageRecord,dedupe,scoreImage,normalizeLicense} from '../../../src/streetref/schema.js';
import {nearestPoint} from '../../../src/streetref/match.js';
import {chunkKey} from '../../../src/world/chunks.js';
import {SOURCE_MAP} from './sources.mjs';
import {loadDb,saveDb,loadQueue,saveQueue,loadPoints,imgDir} from './store.mjs';
import {get,stats} from './http.mjs';

/** Zoekcellen: elke `step` m raster; alleen cellen die ≥1 referentiepunt bevatten. Midden van de cel + straal die de hele cel dekt. */
export function searchCells(points,step=250){
  const cells=new Map();
  for(const p of points){const k=Math.floor(p.x/step)+','+Math.floor(p.z/step);(cells.get(k)||cells.set(k,{key:k,x:(Math.floor(p.x/step)+.5)*step,z:(Math.floor(p.z/step)+.5)*step,n:0}).get(k)).n++;}
  return [...cells.values()];
}
const SOURCE_HOST={mapillary:'https://graph.mapillary.com/',kartaview:'https://api.openstreetcam.org/',panoramax:'https://api.panoramax.xyz/',commons:'https://commons.wikimedia.org/'};
export async function collect({sources=['commons'],street=null,bbox=null,spacing=15,cell=160,radius=null,maxJobs=Infinity,log=console.error,reset=false}={}){
  const points=await loadPoints({spacing,street,bbox}),cells=searchCells(points,cell),db=await loadDb();
  const q=new JobQueue(reset?null:await loadQueue());
  const unreachable={};
  for(const s of sources){const host=SOURCE_HOST[s];if(!host)continue;try{await fetch(host,{method:'HEAD',signal:AbortSignal.timeout(15000),headers:{'User-Agent':'rotterdamchaos-streetref'}});}catch(e){unreachable[s]='host onbereikbaar ('+host+') — netwerkbeleid van deze omgeving';log(`bron ${s} overgeslagen: ${unreachable[s]}`);}}
  sources=sources.filter(s=>!unreachable[s]);
  for(const s of sources)for(const c of cells)q.add(`${s}|${c.key}`,{source:s,x:c.x,z:c.z,r:radius||Math.ceil(cell*0.72)});
  let n=0,added=0;const t0=Date.now(),errs={...unreachable};
  for(let it;(it=q.next())||q.waitMs()!==null;){
    if(!it){const w=Math.min(q.waitMs(),30000);log(`wachten ${Math.round(w/1000)}s (rate limit/backoff)…`);await new Promise(r=>setTimeout(r,w));continue;}
    if(it.status==='done'){continue;}
    if(n++>=maxJobs)break;
    q.start(it);const {source,x,z,r}=it.payload,src=SOURCE_MAP[source];
    try{
      const {lat,lon}=legacyToWgs(x,z);const raw=await src.search({lat,lon,radius:r});
      const recs=raw.map(r0=>finalize(r0,points)).filter(Boolean);
      const before=db.images.length;db.images=dedupe([...db.images,...recs.filter(r1=>!db.byId.has(r1.id))]);db.byId=new Map(db.images.map(i=>[i.id,i]));added+=db.images.length-before;
      q.done(it,{found:raw.length,new:db.images.length-before});log(`[${n}] ${source} cel ${it.key.split('|')[1]}: ${raw.length} gevonden, ${db.images.length-before} nieuw`);
    }catch(e){
      if(e.code==='needs_token'){errs[source]=e.message;q.done(it,{skipped:e.message});for(const o of Object.values(q.items))if(o.payload.source===source&&o.status==='pending')q.done(o,{skipped:e.message});continue;}
      q.fail(it,e,{retryAfterMs:e.retryAfterMs||0});errs[source]=e.message;log(`  fout ${source}: ${e.message}`);
    }
    await saveQueue(q.toJSON());await saveDb(db);
  }
  await saveQueue(q.toJSON());await saveDb(db);
  return {points:points.length,cells:cells.length,queue:q.counts(),added,total:db.images.length,errors:errs,http:{...stats},seconds:Math.round((Date.now()-t0)/1000)};
}
function finalize(r,points){
  if(r.lat==null||r.lon==null||!normalizeLicense(r.license).ok)return null;
  if(r.width<640||r.height<400)return null;
  const {x,z}=wgsToLegacy(r.lat,r.lon),np=nearestPoint(points,x,z,80);
  const rec={id:imageId(r.source,r.sourceId),...r,x:+x.toFixed(2),z:+z.toFixed(2),street:np?.point.street||'',nearestPoint:np?.point.id||null,chunk:chunkKey(x,z,128),
    heading:r.heading!=null?+r.heading.toFixed(1):null,analysis:'pending',fetchedAt:new Date().toISOString().slice(0,10)};
  rec.score=scoreImage(rec);return validateImageRecord(rec).length?null:rec;
}
/** Downloadt (verkleinde) beelden naar de cache en bepaalt sha256 + belichting. Beelden gaan NIET naar git. */
export async function download({only=null,spread=0,limit=Infinity,log=console.error,width=1280}={}){
  const db=await loadDb();let got=0,fail=0;await fs.mkdir(imgDir(),{recursive:true});
  let todo=db.images.filter(i=>!i.sha&&(!only||i.street===only)).sort((a,b)=>b.score-a.score);
  if(spread>0){ // ruimtelijk uitdunnen: geen twee beelden binnen `spread` m (ook t.o.v. reeds gedownloade) → meer dekking per download
    const kept=db.images.filter(i=>i.sha),pick=[];
    for(const c of todo){if(![...kept,...pick].some(k=>haversine(k,c)<spread))pick.push(c);}todo=pick;}
  todo=todo.slice(0,limit);
  for(const im of todo){
    try{
      const f=path.join(imgDir(),im.id+'.jpg');let buf;
      try{buf=await fs.readFile(f);}catch{
        const w=im.pano?Math.max(width,1920):width,u=(im.thumbUrl||im.fileUrl).replace(/\/(\d+)px-/,`/${w}px-`);
        const raw=await get(u,{as:'buffer',cache:false});
        buf=await sharp(raw).rotate().resize({width:w,withoutEnlargement:true}).jpeg({quality:85}).toBuffer();await fs.writeFile(f,buf);
      }
      const st=await sharp(buf).stats(),luma=(0.2126*st.channels[0].mean+0.7152*st.channels[1].mean+0.0722*st.channels[2].mean)/255;
      im.sha=crypto.createHash('sha256').update(buf).digest('hex').slice(0,24);im.quality={luma:+luma.toFixed(3),contrast:+((st.channels[0].stdev+st.channels[1].stdev+st.channels[2].stdev)/3/255).toFixed(3)};
      im.score=scoreImage(im);got++;log(`↓ ${im.id} (${buf.length>>10} kB)`);
    }catch(e){fail++;log(`✗ ${im.id}: ${e.message}`);im.analysis=im.analysis==='pending'?'pending':im.analysis;}
    await saveDb(db);
  }
  // dedupe op inhoud (zelfde sha = zelfde foto, ook via mirror)
  const seen=new Map();let dup=0;db.images=db.images.filter(i=>{if(!i.sha)return true;if(seen.has(i.sha)){dup++;return false;}seen.set(i.sha,i.id);return true;});
  db.byId=new Map(db.images.map(i=>[i.id,i]));await saveDb(db);
  return {downloaded:got,failed:fail,removedDuplicates:dup,remaining:db.images.filter(i=>!i.sha).length};
}
export const imagePath=id=>path.join(imgDir(),id+'.jpg');
