/* Beelddatabase-schema voor straatreferenties (puur, geen DOM/three). Alleen metadata wordt in git bewaard; pixels staan in de cache buiten de repo. */
export const ANALYSIS_STATUS=['pending','queued','analyzing','done','failed','skipped'];
export const SOURCES=['commons','mapillary','kartaview','panoramax','pdok-aerial','rotterdam3d'];
/** Licenties die analyse toestaan. Tekstuurgebruik is apart (canUseAsTexture): standaard NOOIT, alleen CC0/PD. */
const LIC=[
  [/^cc0|public domain|pd-|^pdm/i,'CC0/PD',true],
  [/^cc[ -]by[ -]sa/i,'CC-BY-SA',false],
  [/^cc[ -]by/i,'CC-BY',false],
  [/open ?data|pdok|cc-?by 4/i,'open-data',false]
];
export function normalizeLicense(s){
  const t=String(s||'').trim();if(!t)return {id:'unknown',tex:false,ok:false};
  for(const [re,id,tex] of LIC)if(re.test(t))return {id,tex,ok:true};
  return {id:'unknown:'+t.slice(0,40),tex:false,ok:false};
}
export const canAnalyze=lic=>normalizeLicense(lic).ok;
export const canUseAsTexture=lic=>normalizeLicense(lic).tex;
export const imageId=(source,sourceId)=>`${source}.${String(sourceId).replace(/[^A-Za-z0-9_.-]+/g,'_').slice(0,80)}`;
const need=['id','source','lat','lon','date','url','license','author','width','height'];
export function validateImageRecord(r){
  const e=[];for(const k of need)if(r[k]===undefined||r[k]===null||r[k]==='')e.push('ontbreekt: '+k);
  if(!SOURCES.includes(r.source))e.push('onbekende bron '+r.source);
  if(!Number.isFinite(r.lat)||!Number.isFinite(r.lon)||r.lat<50||r.lat>54||r.lon<3||r.lon>8)e.push('coördinaten buiten Nederland');
  if(r.heading!=null&&!(r.heading>=0&&r.heading<360))e.push('heading buiten 0..360');
  if(!normalizeLicense(r.license).ok)e.push('onbekende of niet-toegestane licentie: '+r.license);
  if(!ANALYSIS_STATUS.includes(r.analysis))e.push('analysestatus ongeldig');
  return e;
}
/** Dedupe-sleutel: dezelfde foto via meerdere zoekacties of mirrors (zelfde bron-id, of zelfde positie+tijd+kijkrichting). */
export const dedupeKey=r=>r.sha||`${r.source}:${r.sourceId}`;
export function dedupe(list){
  const seen=new Map(),geo=new Map(),out=[];
  for(const r of list){
    const k=dedupeKey(r);if(seen.has(k))continue;
    const g=`${r.lat.toFixed(6)}|${r.lon.toFixed(6)}|${r.date||''}|${r.heading==null?'':Math.round(r.heading/5)}`;
    if(geo.has(g)&&geo.get(g)!==r.source)continue;  // dezelfde opname uit een andere bron-mirror: eerste behouden
    seen.set(k,1);geo.set(g,r.source);out.push(r);
  }
  return out;
}
/** Prioriteit 0..1: recent, hoge resolutie, goed belicht (indien bekend), panorama. */
export function scoreImage(r,now=Date.now()){
  const yrs=r.date?Math.max(0,(now-Date.parse(r.date))/3.15576e10):15;
  const rec=Math.max(0,1-yrs/12);
  const mp=(r.width*r.height)/1e6,res=Math.min(1,mp/6);
  const light=r.quality?.luma!=null?1-Math.min(1,Math.abs(r.quality.luma-0.5)*2):0.6;
  const pano=r.pano?1:0;
  return +(0.35*rec+0.3*res+0.2*light+0.15*pano).toFixed(3);
}
