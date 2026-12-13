/* Persistentie van de beelddatabase. Metadata (images/analysis/proposals) in data/streetref/<gebied>/ (in git, klein);
   pixels, HTTP-cache en wachtrij in .cache/streetref (buiten git). */
import fs from 'node:fs/promises';
import path from 'node:path';
import {ROOT} from '../assets.mjs';
import {CACHE} from './http.mjs';
import {sampleRoadGraph} from '../../../src/streetref/refpoints.js';
export const AREA=process.env.STREETREF_AREA||'rotterdam';
export const dir=(area=AREA)=>path.join(ROOT,'data/streetref',area);
export const imgDir=()=>path.join(CACHE,'img');
const stable=o=>JSON.stringify(o,null,1)+'\n';
async function readJ(f,d){try{return JSON.parse(await fs.readFile(f,'utf8'));}catch{return d;}}
async function writeAtomic(f,s){await fs.mkdir(path.dirname(f),{recursive:true});const t=f+'.tmp';await fs.writeFile(t,s);await fs.rename(t,f);}
export async function loadDb(area=AREA){
  const d=dir(area);
  const images=(await readJ(path.join(d,'images.json'),{images:[]})).images;
  const analysis=(await readJ(path.join(d,'analysis.json'),{analyses:{}})).analyses;
  const proposals=(await readJ(path.join(d,'proposals.json'),{proposals:[]})).proposals;
  return {area,images,analysis,proposals,byId:new Map(images.map(i=>[i.id,i]))};
}
export async function saveDb(db){
  const d=dir(db.area);db.images.sort((a,b)=>a.id<b.id?-1:1);
  await writeAtomic(path.join(d,'images.json'),stable({version:1,area:db.area,count:db.images.length,images:db.images}));
  const keys=Object.keys(db.analysis).sort();await writeAtomic(path.join(d,'analysis.json'),stable({version:1,analyses:Object.fromEntries(keys.map(k=>[k,db.analysis[k]]))}));
  await writeAtomic(path.join(d,'proposals.json'),stable({version:1,proposals:db.proposals}));
}
export async function loadQueue(area=AREA){return readJ(path.join(CACHE,`queue-${area}.json`),null);}
export async function saveQueue(q,area=AREA){await writeAtomic(path.join(CACHE,`queue-${area}.json`),JSON.stringify(q));}
let roads=null;
export async function loadRoads(){if(!roads)roads=JSON.parse(await fs.readFile(path.join(ROOT,'public/world/roads.json'),'utf8')).nodes;return roads;}
export async function loadPoints({spacing=15,street=null,bbox=null}={}){return sampleRoadGraph(await loadRoads(),{spacing,street,bbox});}
export const streetsIndex=async()=>{const n=await loadRoads(),m={};for(const x of n)m[x[5]]=(m[x[5]]||0)+1;return m;};
export {readJ,writeAtomic};
