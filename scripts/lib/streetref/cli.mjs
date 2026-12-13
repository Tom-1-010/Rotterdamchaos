/* `rc streetref …` — CLI voor de straatreferentie-pijplijn. Uitvoer = JSON. */
import {coverage} from '../../../src/streetref/refpoints.js';
import {applyProposals,revertFeature} from '../../../src/streetref/analysis.js';
import {SOURCES} from '../../../src/streetref/schema.js';
import * as S from './store.mjs';
import {collect,download} from './collect.mjs';
import {analyzeAll,propose,loadWorld,worldObjects,saveWorld} from './analyze.mjs';
import {commons,mapillary,kartaview,panoramax,rotterdam3d,pdokAerial} from './sources.mjs';
import {stats} from './http.mjs';

export const HELP=`  streetref sources                                  (bereikbaarheid, licenties en token-status per bron)
  streetref points [--street naam] [--spacing 10..20]   (referentiepunten langs het wegennet: aantallen/straten)
  streetref collect [--street n] [--sources commons,mapillary,kartaview,panoramax] [--spacing 15] [--cell 160] [--max-jobs n] [--reset]
  streetref download [--limit n] [--street n] [--spread m]                     (beelden naar .cache/streetref/img, buiten git)
  streetref analyze [--limit n] [--force] [--vision local|openrouter]
  streetref aerial [--district f]                    (PDOK-luchtfoto: dakkleur per gebouw)
  streetref propose                                  (verbeteringsvoorstellen uit analyses)
  streetref proposals [--status s] [--uncertain]     | accept <id…|--all-certain> | reject <id…> | apply [--auto|--all|--ids a,b] | revert [--ids a,b|--all]
  streetref images [--street n] [--chunk cx,cz] [--source s] [--limit n]
  streetref coverage [--street n]                    (beelddekking per straat)
  streetref report                                   (voortgang: punten, beelden, analyse, voorstellen, kosten)
  streetref qa [--rounds 3] [--out dir]              (Playwright-screenshots vs referentiefoto's; verbeteringsrondes)`;
const list=s=>s?String(s).split(',').map(x=>x.trim()).filter(Boolean):undefined;
export async function report(){
  const db=await S.loadDb(),pts=await S.loadPoints({});
  const cnt=k=>db.images.reduce((m,i)=>(m[i[k]]=(m[i[k]]||0)+1,m),{});
  const cov=coverage(pts,db.images);
  return {points:pts.length,images:db.images.length,bySource:cnt('source'),byLicense:cnt('license'),downloaded:db.images.filter(i=>i.sha).length,analysisStatus:cnt('analysis'),
    withBuildingLinks:Object.values(db.analysis).filter(a=>a.targets?.length).length,
    proposals:{total:db.proposals.length,byStatus:db.proposals.reduce((m,p)=>(m[p.status]=(m[p.status]||0)+1,m),{}),uncertain:db.proposals.filter(p=>p.uncertain).length},
    coverage:{pointsWithImage:cov.covered,ratio:cov.ratio},http:{...stats},costEUR:0,note:'alle gebruikte bronnen/tools gratis; geen betaalde API aangeroepen'};
}
export async function run(cmd,pos,flags){
  if(cmd==='sources'){
    const out={};const probe=async(n,f)=>{try{out[n]={...(await f()),reachable:true};}catch(e){out[n]={reachable:false,error:String(e.message).slice(0,120)};}};
    await Promise.all([probe('commons',()=>commons.probe()),probe('rotterdam3d',()=>rotterdam3d.probe()),probe('pdok-aerial',async()=>{const r=await fetch('https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0?request=GetCapabilities&service=WMS',{method:'HEAD'});return {ok:r.ok,note:'WMS Actueel_orthoHR'};}),
      ...['graph.mapillary.com','api.openstreetcam.org','api.panoramax.xyz'].map(h=>probe(h,async()=>{await fetch('https://'+h+'/',{method:'HEAD',signal:AbortSignal.timeout(10000)});return {ok:true};}))]);
    out.tokens={MAPILLARY_TOKEN:!!process.env.MAPILLARY_TOKEN,OPENROUTER_API_KEY:!!process.env.OPENROUTER_API_KEY};
    out.licenses={commons:'per bestand (CC0/CC-BY/CC-BY-SA, geverifieerd per record)',mapillary:'CC-BY-SA 4.0',kartaview:'CC-BY-SA 4.0',panoramax:'per foto (CC-BY-SA 4.0/CC0)','pdok-aerial':'open data (CC BY 4.0)',rotterdam3d:'open data gemeente Rotterdam'};
    return out;
  }
  if(cmd==='points'){const p=await S.loadPoints({spacing:+flags.spacing||15,street:flags.street||null});const streets={};for(const x of p)streets[x.street]=(streets[x.street]||0)+1;
    return {points:p.length,spacing:+flags.spacing||15,streets:Object.keys(streets).length,top:Object.entries(streets).sort((a,b)=>b[1]-a[1]).slice(0,10),sample:p.slice(0,3)};}
  if(cmd==='collect')return collect({street:flags.street,sources:list(flags.sources)||['commons'],spacing:+flags.spacing||15,cell:+flags.cell||160,maxJobs:flags['max-jobs']?+flags['max-jobs']:Infinity,reset:!!flags.reset});
  if(cmd==='download')return download({limit:flags.limit?+flags.limit:Infinity,only:flags.street||null,spread:+flags.spread||0});
  if(cmd==='analyze'){const r=await analyzeAll({limit:flags.limit?+flags.limit:Infinity,force:!!flags.force,vision:flags.vision||'local'});return r;}
  if(cmd==='aerial'){const m=await import('./aerial.mjs');return m.run({district:flags.district});}
  if(cmd==='propose'){const p=await propose({});const ps=p.filter(x=>x.status==='proposed'||x.status==='accepted');return {proposals:p.length,certain:ps.filter(x=>!x.uncertain).length,uncertain:ps.filter(x=>x.uncertain).length,top:p.slice(0,5)};}
  if(cmd==='proposals'){const db=await S.loadDb();let p=db.proposals;if(flags.status)p=p.filter(x=>x.status===flags.status);if(flags.uncertain)p=p.filter(x=>x.uncertain);return p;}
  if(cmd==='accept'||cmd==='reject'){const db=await S.loadDb(),ids=new Set(flags['all-certain']?db.proposals.filter(p=>!p.uncertain&&p.status==='proposed').map(p=>p.id):pos);let n=0;
    for(const p of db.proposals)if(ids.has(p.id)){p.status=cmd==='accept'?'accepted':'rejected';n++;}await S.saveDb(db);return {updated:n};}
  if(cmd==='apply'){const db=await S.loadDb(),ds=await loadWorld();const ids=flags.ids?new Set(list(flags.ids)):null;
    const r=applyProposals(worldObjects(ds),db.proposals,{mode:flags.all?'all':'auto',ids});await saveWorld(ds);await S.saveDb(db);
    return {applied:r.applied.length,skipped:r.skipped.length,files:ds.map(d=>d.file)};}
  if(cmd==='revert'){const db=await S.loadDb(),ds=await loadWorld(),objs=worldObjects(ds);const ids=flags.ids?new Set(list(flags.ids)):null;let n=0;
    for(const p of db.proposals){if(p.status!=='accepted'||(ids&&!ids.has(p.id)&&!flags.all))continue;if(!ids&&!flags.all)continue;
      const f=objs.find(o=>o.id===p.objectId)?.props?.features?.find(x=>x.id===p.featureId);if(f){revertFeature(f,p.kind);p.status='reverted';n++;}}
    await saveWorld(ds);await S.saveDb(db);return {reverted:n};}
  if(cmd==='images'){const db=await S.loadDb();let l=db.images;if(flags.street)l=l.filter(i=>i.street?.toLowerCase()===String(flags.street).toLowerCase());if(flags.source)l=l.filter(i=>i.source===flags.source);
    if(flags.chunk){const [cx,cz]=flags.chunk.split(',');l=l.filter(i=>i.chunk===cx+','+cz);}return l.sort((a,b)=>b.score-a.score).slice(0,+flags.limit||20).map(({id,source,lat,lon,heading,date,license,author,width,height,street,chunk,analysis,score,url})=>({id,source,lat,lon,heading,date,license,author,res:width+'x'+height,street,chunk,analysis,score,url}));}
  if(cmd==='coverage'){const db=await S.loadDb(),pts=await S.loadPoints({street:flags.street||null});const c=coverage(pts,db.images);return {points:c.points,covered:c.covered,ratio:c.ratio,perStreet:c.perStreet,sources:SOURCES};}
  if(cmd==='report')return report();
  if(cmd==='qa'){const m=await import('./qa.mjs');return m.run({rounds:+flags.rounds||3,out:flags.out});}
  void pdokAerial;void mapillary;void kartaview;void panoramax;
  throw new Error('onbekend streetref-commando; zie `rc help`');
}
