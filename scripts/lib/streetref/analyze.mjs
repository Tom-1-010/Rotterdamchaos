/* Analyse buiten de runtime: lokale CV (sharp + src/streetref/vision.js) en optioneel een vision-LLM via OpenRouter.
   Kosten: standaard 0 (lokaal). OpenRouter alleen met OPENROUTER_API_KEY; sterke (betaalde) modellen alleen met --allow-paid. */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {ROOT} from '../assets.mjs';
import {formatDistrictJSON} from '../../../src/world/format.js';
import {analyzeImage,cropForSpan,meanBandColor,MAX_CV_CONF,deltaEHex,toHex} from '../../../src/streetref/vision.js';
import {wgsToDev,angDiff} from '../../../src/streetref/frames.js';
import {buildingsFromObjects,visibleBuildings,guessHeading,azimuthSpans} from '../../../src/streetref/match.js';
import {predictSkyline,observeSkyline,estimateYaw,accept,columnRanges} from '../../../src/streetref/pano.js';
import {facadeConsensus,generateProposals,generateRoofProposals,applyProposals,applyToFeature,revertFeature} from '../../../src/streetref/analysis.js';
import {loadDb,saveDb,readJ} from './store.mjs';
import {imagePath} from './collect.mjs';
import {get} from './http.mjs';
import {canAnalyze} from '../../../src/streetref/schema.js';

export const DISTRICT_FILE='config/worlds/rotterdam-dev/erasmusbrug.json';
/** Alle districten van de geografische ontwikkelwereld (config/districts.json) met hun wereldbestand. */
export async function loadWorld(world='rotterdam-dev'){
  const cfg=JSON.parse(await fs.readFile(path.join(ROOT,'config/districts.json'),'utf8'));
  return Promise.all(Object.entries(cfg.worlds[world].districts).map(async([id,d])=>({id,file:d.file,doc:JSON.parse(await fs.readFile(path.join(ROOT,d.file),'utf8'))})));
}
export const worldObjects=ds=>ds.flatMap(d=>d.doc.objects);
export async function saveWorld(ds){for(const d of ds)await fs.writeFile(path.join(ROOT,d.file),formatDistrictJSON(d.doc));}
export async function loadDistrict(file=DISTRICT_FILE){return {objects:worldObjects(await loadWorld()),file};}
export async function loadRaw(id){const {data,info}=await sharp(imagePath(id)).removeAlpha().raw().toBuffer({resolveWithObject:true});return {data,width:info.width,height:info.height,channels:info.channels};}
const hfovOf=im=>im.camera?.focal35?Math.min(110,Math.max(35,2*Math.atan(18/im.camera.focal35)*180/Math.PI)):(im.pano?110:64);

/** Lokale CV-analyse van één beeld, gekoppeld aan zichtbare gebouwen van het district. */
export async function analyzeLocal(im,buildings){
  const raw=await loadRaw(im.id),whole=analyzeImage(raw);
  const cam={...wgsToDev(im.lat,im.lon)};let heading=im.heading,hs=im.headingSource;
  const res={imageId:im.id,method:'cv-heuristic',at:new Date().toISOString().slice(0,10),regions:whole.regions,lighting:whole.lighting,openings:whole.openings,palette:whole.palette,targets:[],notes:[]};
  const equirect=im.pano&&Math.abs(raw.width/raw.height-2)<0.06;
  if(equirect){
    // 360°-panorama zonder kijkrichting: schat yaw via skyline-correlatie met de gebouwgeometrie
    const est=estimateYaw(observeSkyline(raw),predictSkyline(cam,buildings));res.pano={...est,accepted:accept(est)};
    if(heading!=null&&(hs==='sensor'||hs==='exif')){ // sensor-kijkrichting: middenkolom = heading; skyline dient als controle
      const sShift=(((180-heading)%360)+360)%360,d=Math.abs(((est.shift-sShift+540)%360)-180);
      Object.assign(est,{shift:sShift,sensor:true,skylineAgrees:d<=12&&est.r>=0.4,skylineShift:res.pano.shift});res.pano={...est,accepted:true};
    }
    if(!res.pano.accepted){res.notes.push(`panorama niet georiënteerd (r=${est.r}, marge=${est.margin}) → geen gebouwkoppeling`);return res;}
    res.headingSource=res.pano.sensor?'sensor':'skyline-match';
    for(const sp of azimuthSpans(cam,buildings,{maxDist:140}).slice(0,10)){
      const top=Math.min(38,Math.atan2(Math.max(0,sp.building.h-2.5),sp.distance)*180/Math.PI-3);if(top<8)continue;
      const rs=columnRanges(sp.from,sp.from+sp.width,est.shift).sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))[0];
      const rect={x0:rs[0],x1:rs[1],y0:0.5-top/180,y1:0.5+2/180};if((rect.x1-rect.x0)*raw.width<40)continue;
      const a=analyzeImage(raw,rect,{band:[0,1]});if(!a.facade)continue;
      const w=Math.min(1,sp.width/25);let conf=a.facade.confidence*Math.min(1,0.4+w*0.6)/(1+Math.max(0,sp.distance-40)/120)*(res.pano.sensor?(res.pano.skylineAgrees?1:0.75):Math.min(1,est.r+0.15));
      res.targets.push({featureId:sp.building.featureId,objectId:sp.building.objectId,distance:sp.distance,share:+(sp.width/360).toFixed(3),azimuth:[sp.from,sp.from+sp.width],facade:{hex:a.facade.hex,confidence:+Math.min(MAX_CV_CONF,conf).toFixed(3)},openings:a.openings,palette:a.palette.slice(0,3)});
    }
    return res;
  }
  if(heading==null){const g=guessHeading(cam,buildings);if(g){heading=g.heading;hs='guess-nearest-building';}}
  if(heading==null){res.notes.push('geen kijkrichting: geen koppeling met gebouwen');return res;}
  if(hs!=='exif'&&hs!=='sensor')res.notes.push('kijkrichting geraden → betrouwbaarheid ×0.5');
  const hfov=hfovOf(im),vis=visibleBuildings({x:cam.x,z:cam.z,heading},buildings,{hfov,maxDist:150});
  for(const v of vis.filter(v=>v.share>=0.06).slice(0,6)){
    const rect=cropForSpan(v.spanFrac,0);if((rect.x1-rect.x0)*raw.width<48)continue;
    const a=analyzeImage(raw,rect);if(!a.facade)continue;
    let conf=a.facade.confidence*Math.min(1,0.45+v.share*3)*(1/(1+Math.max(0,v.distance-40)/120));
    if(hs!=='exif'&&hs!=='sensor')conf*=0.5;
    res.targets.push({featureId:v.building.featureId,objectId:v.building.objectId,distance:v.distance,share:v.share,facade:{hex:a.facade.hex,confidence:+Math.min(MAX_CV_CONF,conf).toFixed(3)},openings:a.openings,palette:a.palette.slice(0,3)});
  }
  res.heading=Math.round(heading);res.headingSource=hs;res.hfov=Math.round(hfov);
  return res;
}
export async function analyzeAll({limit=Infinity,force=false,vision='local',log=console.error,district=DISTRICT_FILE}={}){
  const db=await loadDb(),buildings=buildingsFromObjects(worldObjects(await loadWorld()));void district;let n=0,fail=0,linked=0;
  for(const im of db.images.filter(i=>i.sha&&(force||i.analysis!=='done')).sort((a,b)=>b.score-a.score).slice(0,limit)){
    if(!canAnalyze(im.license)){im.analysis='skipped';continue;}
    try{
      im.analysis='analyzing';
      const a=await analyzeLocal(im,buildings);
      if(vision==='openrouter'){a.llm=await openrouterDescribe(im,{});}
      db.analysis[im.id]=a;im.analysis='done';n++;if(a.targets.length)linked++;
      log(`✓ ${im.id}: ${a.targets.length} gebouw(en) gekoppeld${a.heading!=null?` (${a.headingSource} ${a.heading}°)`:''}`);
    }catch(e){im.analysis='failed';im.error=e.message;fail++;log(`✗ ${im.id}: ${e.message}`);}
    await saveDb(db);
  }
  return {analyzed:n,withBuildingLinks:linked,failed:fail};
}
/** Observaties per feature uit alle analyses. */
export function observations(db){
  const m=new Map();
  for(const [imageId,a] of Object.entries(db.analysis))for(const t of a.targets||[]){
    const im=db.byId.get(imageId);(m.get(t.featureId)||m.set(t.featureId,[]).get(t.featureId)).push({group:im?`${im.source}|${im.author}|${im.date}`:imageId,hex:t.facade.hex,confidence:t.facade.confidence,weight:Math.min(1,t.share*4)/(1+t.distance/80),imageId,distance:t.distance});
  }
  return m;
}
export async function propose({district=DISTRICT_FILE,log=console.error}={}){
  const db=await loadDb(),dist={objects:worldObjects(await loadWorld())};void district;
  const p=generateProposals({objects:dist.objects,analysesByBuilding:observations(db),existing:db.proposals});
  const roofs=generateRoofProposals({objects:dist.objects,roofs:db.analysis['pdok-aerial.roofs']?.roofs,existing:db.proposals});
  const all=[...p,...roofs];db.proposals=[...all,...db.proposals.filter(o=>!all.some(x=>x.id===o.id)&&o.status!=='proposed')];await saveDb(db);
  log(`${p.length} voorstellen (${p.filter(x=>!x.uncertain).length} zeker, ${p.filter(x=>x.uncertain).length} onzeker)`);return db.proposals;
}

/* ---------- OpenRouter vision (optioneel, buiten de runtime) ---------- */
export const OPENROUTER={bulk:process.env.OPENROUTER_MODEL_BULK||'qwen/qwen2.5-vl-32b-instruct:free',complex:process.env.OPENROUTER_MODEL_COMPLEX||'anthropic/claude-sonnet-4.5'};
export const VISION_PROMPT=`Je analyseert één openbare straatfoto van Rotterdam voor het reconstrueren van een 3D-spelwereld.
Beschrijf UITSLUITEND de gebouwde omgeving. Identificeer GEEN personen en lees GEEN kentekens; negeer vervaagde gebieden.
Antwoord met strikt JSON: {"buildings":[{"position":"links|midden|rechts","style":"...","era":"...","facadeMaterial":"baksteen|beton|glas|staal|pleisterwerk|natuursteen|overig","facadeColorHex":"#rrggbb","storeys":n,"windowPattern":"...","balconies":bool,"doors":"...","shops":["branche"],"confidence":0..1}],
"street":{"paving":"...","markings":"...","bikeLane":bool,"trees":n,"furniture":["lantaarn","bank","fietsenrek","abri",...],"tram":bool},"uncertain":["wat je niet zeker weet"]}. Verzin niets: laat velden weg of zet ze in "uncertain" als je het niet kunt zien.`;
export function parseLlmJson(text){const m=String(text).match(/\{[\s\S]*\}/);if(!m)throw new Error('geen JSON in modelantwoord');const j=JSON.parse(m[0]);
  for(const b of j.buildings||[]){if(b.facadeColorHex&&!/^#[0-9a-f]{6}$/i.test(b.facadeColorHex))delete b.facadeColorHex;b.confidence=Math.min(0.85,+b.confidence||0.4);}return j;}
export async function openrouterDescribe(im,{complex=false,allowPaid=false,fetchImpl=fetch}={}){
  const key=process.env.OPENROUTER_API_KEY;if(!key)throw new Error('OPENROUTER_API_KEY ontbreekt (openrouter.ai staat bovendien niet op de sandbox-allowlist)');
  const model=complex?OPENROUTER.complex:OPENROUTER.bulk;if(!/:free$/.test(model)&&!allowPaid)throw new Error(`model ${model} is niet gratis: geef --allow-paid (vereist toestemming van de gebruiker)`);
  const b64=(await fs.readFile(imagePath(im.id))).toString('base64');
  const r=await fetchImpl('https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{Authorization:`Bearer ${key}`,'content-type':'application/json'},
    body:JSON.stringify({model,temperature:0,messages:[{role:'user',content:[{type:'text',text:VISION_PROMPT},{type:'image_url',image_url:{url:'data:image/jpeg;base64,'+b64}}]}]})});
  if(!r.ok)throw new Error('OpenRouter HTTP '+r.status);const j=await r.json();
  return {model,...parseLlmJson(j.choices?.[0]?.message?.content)};
}
export {applyProposals,applyToFeature,revertFeature,facadeConsensus,deltaEHex,toHex,meanBandColor,angDiff,get,readJ};
