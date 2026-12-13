/* Consensus over meerdere analyses + voorstellen genereren/toepassen/terugdraaien (puur). */
import {deltaEHex,fromHex,toHex} from './vision.js';
import {defaultFacadeColors} from '../world/facade-palette.js';
import {mulberry32} from '../engine/random.js';
export const THRESHOLDS={minConfidence:0.45,autoConfidence:0.6,agreeDeltaE:16,minDeltaE:9,maxCvConf:0.7};
const rank=a=>a.confidence*(a.weight??1);
/** Gewogen consensus van gevelkleur-waarnemingen [{hex,confidence,weight?,imageId}] -> {hex,confidence,n,spread,evidence} of null. */
export function facadeConsensus(obs,{agree=THRESHOLDS.agreeDeltaE}={}){
  let o=obs.filter(x=>x?.hex&&x.confidence>0);if(!o.length)return null;
  // Onafhankelijkheid: beelden uit dezelfde opnamerit (zelfde auteur+datum, `group`) hebben gecorreleerde fouten → samenvoegen tot één waarneming.
  const groups=new Map();for(const x of o){const k=x.group||x.imageId;(groups.get(k)||groups.set(k,[]).get(k)).push(x);}
  const images=o.length;
  o=[...groups.values()].map(g=>{if(g.length===1)return g[0];let W=0,r=0,gg=0,b=0;for(const x of g){const [R,G,B]=fromHex(x.hex),w=rank(x);W+=w;r+=R*w;gg+=G*w;b+=B*w;}
    return {hex:toHex(r/W,gg/W,b/W),confidence:Math.min(0.75,Math.max(...g.map(x=>x.confidence))+0.05*Math.log2(g.length)),weight:1,imageId:g[0].imageId,evidence:g.map(x=>x.imageId)};});
  // clusters op ΔE
  const cl=[];for(const x of o.sort((a,b)=>rank(b)-rank(a))){const c=cl.find(c=>deltaEHex(c.hex,x.hex)<agree);if(c){c.items.push(x);c.w+=rank(x);}else cl.push({hex:x.hex,items:[x],w:rank(x)});}
  cl.sort((a,b)=>b.w-a.w);const best=cl[0];let W=0,r=0,g=0,b=0;
  for(const x of best.items){const [R,G,B]=fromHex(x.hex),w=rank(x);W+=w;r+=R*w;g+=G*w;b+=B*w;}
  const hex=toHex(r/W,g/W,b/W);
  // onafhankelijke overeenstemming verhoogt vertrouwen; tegenspraak verlaagt
  let conf=1-best.items.reduce((p,x)=>p*(1-0.8*x.confidence),1);
  const rival=cl[1]?cl[1].w/(best.w+cl[1].w):0;conf*=1-0.6*rival;
  const spread=best.items.length>1?Math.max(...best.items.map(x=>deltaEHex(x.hex,hex))):0;
  return {hex,confidence:+Math.min(0.92,conf).toFixed(3),n:best.items.length,images,conflicts:cl.length-1,spread:+spread.toFixed(1),evidence:best.items.flatMap(x=>x.evidence||[x.imageId])};
}
/** Voorstellen voor gebouwen. analysesByBuilding: Map(featureId -> [{hex,confidence,weight,imageId,distance}]); obj-feature bevat huidige fc/h. */
export function generateProposals({objects,analysesByBuilding,seedByObject,now=new Date().toISOString(),existing=[]}){
  const have=new Map(existing.map(p=>[p.id,p])),out=[];
  for(const o of objects){
    if(o.kind!=='building'||!o.props?.features)continue;
    const dflt=defaultFacadeColors(o.props.features,mulberry32(o.props.seed));
    o.props.features.forEach((f,i)=>{
      const obs=analysesByBuilding.get(f.id);if(!obs?.length)return;
      const cons=facadeConsensus(obs);if(!cons)return;
      const before=f.fc||dflt[i],id=`pr.${f.id}.facade-color`;
      const dE=+deltaEHex(before,cons.hex).toFixed(1);
      if(cons.confidence<THRESHOLDS.minConfidence||dE<THRESHOLDS.minDeltaE)return;
      const prev=have.get(id);
      const uncertain=!(cons.confidence>=THRESHOLDS.autoConfidence&&(cons.n>=2||cons.confidence>=THRESHOLDS.autoConfidence+0.05));
      out.push({id,kind:'facade-color',objectId:o.id,featureId:f.id,before,after:cons.hex,deltaE:dE,confidence:cons.confidence,
        uncertain,evidence:cons.evidence.slice(0,12),n:cons.n,images:cons.images,conflicts:cons.conflicts,
        status:prev&&['accepted','rejected','reverted'].includes(prev.status)&&prev.after===cons.hex?prev.status:'proposed',createdAt:prev?.createdAt||now,
        note:uncertain?'onzeker: slechts één opnamerit of uiteenlopende bewijslast — niet automatisch toegepast':'voldoende onafhankelijke overeenstemming'});
    });
  }
  return out.sort((a,b)=>b.confidence*b.deltaE-a.confidence*a.deltaE);
}
/** Past een voorstel toe op een feature (muteert). Zet fc + fcs (provenance); onzekere reconstructies krijgen fcs.u=1. */
export function applyToFeature(f,p){
  if(p.kind==='roof-color'){f.rcs={c:p.confidence,u:p.uncertain?1:0,p:p.id};f.rc=p.after;return f;}
  f.fcs={c:p.confidence,n:p.n,u:p.uncertain?1:0,p:p.id,e:p.evidence.slice(0,6)};f.fc=p.after;return f;}
/** Terugdraaien: verwijdert de override; de deterministische standaardkleur geldt weer. */
export function revertFeature(f,kind=null){if(kind!=='roof-color'){delete f.fc;delete f.fcs;}if(!kind||kind==='roof-color'){delete f.rc;delete f.rcs;}return f;}
/** Past voorstellen toe op een lijst wereldobjecten. mode: 'auto' (alleen zekere), 'all' (ook onzekere, gemarkeerd), of Set van voorstel-ids. */
export function applyProposals(objects,proposals,{mode='auto',ids=null}={}){
  const applied=[],skipped=[];const byId=new Map(objects.map(o=>[o.id,o]));
  for(const p of proposals){
    const want=ids?ids.has(p.id):(p.status==='accepted'||(mode==='auto'&&p.status==='proposed'&&!p.uncertain)||(mode==='all'&&p.status==='proposed'));
    if(!want||p.status==='rejected'){skipped.push(p.id);continue;}
    const o=byId.get(p.objectId),f=o?.props?.features?.find(x=>x.id===p.featureId);if(!f){skipped.push(p.id);continue;}
    applyToFeature(f,p);p.status='accepted';applied.push(p.id);
  }
  return {applied,skipped};
}

/** Dakkleur-voorstellen uit de luchtfoto-analyse (roofs: featureId -> {hex,confidence}). */
export function generateRoofProposals({objects,roofs,existing=[],now=new Date().toISOString()}){
  const have=new Map(existing.map(p=>[p.id,p])),out=[];
  for(const o of objects){if(o.kind!=='building'||!o.props?.features)continue;
    for(const f of o.props.features){const r=roofs?.[f.id];if(!r)continue;
      const tall=f.h>30,before=f.rc||(tall?'#737880':'#524845'),id=`pr.${f.id}.roof-color`,dE=+deltaEHex(before,r.hex).toFixed(1);
      if(r.confidence<THRESHOLDS.minConfidence||dE<THRESHOLDS.minDeltaE)continue;const prev=have.get(id);
      const uncertain=r.confidence<THRESHOLDS.autoConfidence;
      out.push({id,kind:'roof-color',objectId:o.id,featureId:f.id,before,after:r.hex,deltaE:dE,confidence:r.confidence,uncertain,evidence:['pdok-aerial.roofs'],n:1,conflicts:0,
        status:prev&&['accepted','rejected','reverted'].includes(prev.status)&&prev.after===r.hex?prev.status:'proposed',createdAt:prev?.createdAt||now,
        note:uncertain?'onzeker: klein dak, schaduw of hoog gebouw (dakverschuiving)':'luchtfoto 8 cm, mediaankleur binnen voetafdruk'});}}
  return out;
}
