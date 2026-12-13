/* HTTP met per-host snelheidsbeperking, Retry-After, herhaalpogingen en schijfcache (voor hervatten na onderbreking).
   Cache staat buiten git (.cache/streetref). */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {ROOT} from '../assets.mjs';
export const CACHE=process.env.STREETREF_CACHE?path.resolve(process.env.STREETREF_CACHE):path.join(ROOT,'.cache/streetref');
export const UA='rotterdamchaos-streetref/0.1 (open-source game research; non-commercial; contact via repository)';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const MIN_INTERVAL={'commons.wikimedia.org':1500,'upload.wikimedia.org':800,'graph.mapillary.com':200,'api.openstreetcam.org':500,'api.panoramax.xyz':300,'service.pdok.nl':300,'api.pdok.nl':200};
const last=new Map();
export const stats={requests:0,cacheHits:0,retries:0,rateLimited:0,bytes:0,errors:0};
async function pace(host){const gap=MIN_INTERVAL[host]??400,wait=(last.get(host)||0)+gap-Date.now();if(wait>0)await sleep(wait);last.set(host,Date.now());}
export const hashKey=s=>crypto.createHash('sha1').update(s).digest('hex');
export class HttpError extends Error{constructor(msg,status,retryAfterMs){super(msg);this.status=status;this.retryAfterMs=retryAfterMs;}}
/** Haalt een URL op met retries. opts: {headers,tries,as:'json'|'buffer'|'text',cache:true,maxWaitMs} */
export async function get(url,{headers={},tries=6,as='json',cache=true,maxWaitMs=90000}={}){
  const host=new URL(url).host,key=hashKey(url+JSON.stringify(headers.Accept||'')),cf=path.join(CACHE,'http',key.slice(0,2),key+(as==='json'?'.json':'.bin'));
  if(cache){try{const b=await fs.readFile(cf);stats.cacheHits++;return as==='json'?JSON.parse(b):as==='text'?b.toString('utf8'):b;}catch{/* geen cache */}}
  let lastErr;
  for(let i=0;i<tries;i++){
    await pace(host);stats.requests++;
    try{
      const r=await fetch(url,{headers:{'User-Agent':UA,Accept:as==='json'?'application/json':'*/*',...headers},signal:AbortSignal.timeout(60000)});
      if(r.status===429||r.status===503){
        stats.rateLimited++;const ra=Number(r.headers.get('retry-after'))||5*(i+1);
        lastErr=new HttpError(`${host} ${r.status} (rate limit)`,r.status,ra*1000);if(ra*1000>maxWaitMs)throw lastErr;stats.retries++;await sleep(ra*1000+200);continue;
      }
      if(!r.ok){const e=new HttpError(`${url.slice(0,120)} -> HTTP ${r.status}`,r.status);if(r.status<500)throw e;lastErr=e;stats.retries++;await sleep(1000*2**i);continue;}
      const buf=Buffer.from(await r.arrayBuffer());stats.bytes+=buf.length;
      if(cache){await fs.mkdir(path.dirname(cf),{recursive:true});await fs.writeFile(cf,buf);}
      return as==='json'?JSON.parse(buf.toString('utf8')):as==='text'?buf.toString('utf8'):buf;
    }catch(e){
      if(e instanceof HttpError&&e.status&&e.status<500&&e.status!==429)throw e;
      lastErr=e;stats.errors++;if(i<tries-1){stats.retries++;await sleep(Math.min(20000,800*2**i));}
    }
  }
  throw lastErr;
}
