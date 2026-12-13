/* Kwaliteitscontrole: Playwright-screenshots uit de gamewereld vanaf dezelfde geografische positie en kijkrichting als de referentiefoto,
   vergeleken met de foto (perspectiefbeeld). Meerdere rondes: baseline → voorstellen toepassen → kalibreren op belichtingsverschil.
   Meetwaarde: ΔE (CIE Lab) tussen de gevelkleur in dezelfde beelduitsnede (foto vs render) per doelgebouw. */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {ROOT} from '../assets.mjs';
import {startServer,openGame} from '../../../test/e2e/lib.mjs';
import {loadDb,saveDb} from './store.mjs';
import {loadWorld,worldObjects,saveWorld,loadRaw} from './analyze.mjs';
import {imagePath} from './collect.mjs';
import {perspectiveView} from './project.mjs';
import {meanBandColor,deltaEHex,fromHex,toHex,analyzeImage} from '../../../src/streetref/vision.js';
import {applyToFeature} from '../../../src/streetref/analysis.js';
import {wgsToDev,angDiff} from '../../../src/streetref/frames.js';
import {buildingsFromObjects,pointInPolygon} from '../../../src/streetref/match.js';

const W=800,H=500,VFOV=45,HFOV=2*Math.atan(Math.tan(VFOV*Math.PI/360)*W/H)*180/Math.PI;
const BAND={y0:0.27,y1:0.50};
const dE=(a,b)=>a&&b?deltaEHex(a.hex,b.hex):null;
async function pickSamples(db,buildings,n,focus){
  const cand=[];
  for(const [id,a] of Object.entries(db.analysis)){const im=db.byId.get(id);if(!im||!a.targets?.length)continue;
    const certain=a.targets.filter(t=>t.facade.confidence>=0.3&&focus.has(t.featureId));if(!certain.length)continue;
    const best=certain.reduce((m,t)=>t.share>m.share?t:m);const c=best.azimuth?(best.azimuth[0]+(best.azimuth[1]-best.azimuth[0])/2)%360:a.heading;
    cand.push({im,a,az:c,best,score:best.facade.confidence*Math.min(1,best.share*6)/(1+best.distance/60)});}
  cand.sort((x,y)=>y.score-x.score);const out=[];
  for(const c of cand){const d=wgsToDev(c.im.lat,c.im.lon);if(buildings.some(b=>pointInPolygon(d.x,d.z,b.ring)))continue;if(out.some(o=>Math.hypot(o.dev.x-d.x,o.dev.z-d.z)<12))continue;out.push({...c,dev:d});if(out.length>=n)break;}
  return out;
}
function rectFor(az,range,dist){ // beelduitsnede (genormaliseerd) van een azimutbereik in een weergave met middenrichting az
  const f=(W/2)/Math.tan(HFOV*Math.PI/360),px=a=>W/2+f*Math.tan(angDiff(a,az)*Math.PI/180);
  const x0=Math.max(0,px(range[0])),x1=Math.min(W,px(range[1]));void dist;
  return x1-x0>20?{x0:x0/W,x1:x1/W,y0:BAND.y0,y1:BAND.y1}:null;
}
async function photoFor(s){
  const buf=await fs.readFile(imagePath(s.im.id));
  if(s.im.pano&&s.a.pano?.accepted)return perspectiveView(buf,{azimuth:s.az,shift:s.a.pano.shift,fov:HFOV,width:W,height:H,pitch:0});
  return sharp(buf).resize(W,H,{fit:'cover'}).jpeg().toBuffer();
}
const rawOf=async b=>{const {data,info}=await sharp(b).removeAlpha().raw().toBuffer({resolveWithObject:true});return {data,width:info.width,height:info.height,channels:info.channels};};
export async function run({rounds=3,out='docs/streetref',samples=6,log=console.error}={}){
  const db=await loadDb(),ds=await loadWorld(),objs=worldObjects(ds),buildings=buildingsFromObjects(objs),outDir=path.join(ROOT,out);await fs.mkdir(outDir,{recursive:true});
  const focus=new Set(db.proposals.filter(p=>p.kind==='facade-color'&&p.status!=='rejected'&&!p.uncertain).map(p=>p.featureId));
  const S=await pickSamples(db,buildings,samples*8,focus);if(!S.length)throw new Error('geen geanalyseerde beelden met gebouwkoppeling: draai eerst `rc streetref analyze`');
  const server=await startServer(),g=await openGame(server,{width:W,height:H,query:'world=rotterdam-dev&autostart=1&ao=0&gfx=high&adaptive=0'}),{page}=g;
  try{
    await page.waitForFunction(()=>!!window.rc,null,{timeout:60000});
    if(JSON.parse(await page.evaluate(()=>window.render_game_to_text())).mode==='title')await page.evaluate(()=>document.getElementById('startBtn').click());
    await page.evaluate(()=>window.advanceTime(900));
    await page.evaluate(()=>{document.getElementById('hud').style.visibility='hidden';for(const d of rc.world.districts())rc.world.loadDistrict(d.id);rc.lighting.set({timeOfDay:15.7,freezeTime:true});});
    const shoot=async s=>{await page.evaluate(({x,z,az,fov})=>{const r=az*Math.PI/180;rc.camera.setPosition({position:[x,1.8,z],target:[x+Math.sin(r)*30,1.8,z-Math.cos(r)*30],fov});},{x:s.dev.x,z:s.dev.z,az:s.az,fov:VFOV});await page.evaluate(()=>window.advanceTime(500));return page.screenshot({type:'png'});};
    const setFc=async(upd)=>{await page.evaluate(({upd})=>{for(const [objectId,items] of Object.entries(upd)){const o=rc.world.getObject(objectId);if(!o)continue;const features=JSON.parse(JSON.stringify(o.props.features));for(const [fid,fc] of Object.entries(items)){const f=features.find(x=>x.id===fid);if(f){if(fc)f.fc=fc;else delete f.fc;}}rc.world.updateObject(objectId,{props:{features}});}},{upd});await page.evaluate(()=>window.advanceTime(300));};
    // zichtbaarheidscontrole: kleur het doelgebouw magenta en tel magenta pixels in de uitsnede. Alleen zichtbare doelen tellen mee voor ΔE
    // (anders zou een afwijkende oriëntatie/geometrie een niet-bestaande verbetering of verslechtering opleveren).
    const visible=new Set(),probeLog=[],keep=[];
    for(const sm of S){let any=false;
      for(const t of sm.a.targets.filter(t=>focus.has(t.featureId))){const rect=t.azimuth?rectFor(sm.az,t.azimuth,t.distance):null;if(!rect)continue;
        const o=objs.find(o=>o.props?.features?.some(f=>f.id===t.featureId));await setFc({[o.id]:{[t.featureId]:'#ff00ff'}});const raw=await rawOf(await shoot(sm));
        let n=0,tot=0;const x0=Math.floor(rect.x0*W),x1=Math.ceil(rect.x1*W),y0=Math.floor(rect.y0*H),y1=Math.ceil(rect.y1*H);
        for(let y=y0;y<y1;y+=2)for(let x=x0;x<x1;x+=2){const k=(y*W+x)*raw.channels,r=raw.data[k],g=raw.data[k+1],b=raw.data[k+2];tot++;if(r>g+40&&b>g+40)n++;}
        const frac=tot?n/tot:0;probeLog.push({image:sm.im.id,featureId:t.featureId,magentaShare:+frac.toFixed(2)});if(frac>=0.12){visible.add(t.featureId);any=true;}
        await setFc({[o.id]:{[t.featureId]:null}});}
      if(any){keep.push(sm);if(keep.length>=samples)break;}}
    log(`QA: ${probeLog.filter(p=>p.magentaShare>=0.12).length}/${probeLog.length} doelen zichtbaar in render; ${keep.length} beeld(en) bruikbaar`);
    S.length=0;S.push(...keep);if(!S.length)throw new Error('geen enkel doelgebouw is zichtbaar in de render op de fotopositie (geometrie/oriëntatie wijkt af) — zie probe in rapport');
    const photos=await Promise.all(S.map(photoFor)),photoRaw=await Promise.all(photos.map(rawOf));
    const measure=async()=>{const res=[];for(let i=0;i<S.length;i++){const shot=await shoot(S[i]),raw=await rawOf(shot);res.push({shot,raw,targets:S[i].a.targets.filter(t=>visible.has(t.featureId)).map(t=>{const rect=t.azimuth?rectFor(S[i].az,t.azimuth,t.distance):null;if(!rect)return null;
      const p=meanBandColor(photoRaw[i],rect,[0,1]),r=meanBandColor(raw,rect,[0,1]);return p&&r&&p.n>150&&r.n>150?{featureId:t.featureId,photo:p.hex,render:r.hex,dE:+dE(p,r).toFixed(1),rect}:null;}).filter(Boolean)});}return res;};
    const history=[];let cur=await measure();history.push({round:0,label:'baseline (standaardkleuren)',results:cur.map(c=>c.targets.map(t=>({featureId:t.featureId,dE:t.dE})))});
    const shots={0:cur.map(c=>c.shot)};
    // ronde 1: voorstellen (zeker + niet afgewezen) toepassen
    const props=db.proposals.filter(p=>p.kind==='facade-color'&&p.status!=='rejected'&&!p.uncertain);
    const colour=new Map(props.map(p=>[p.featureId,{p,hex:p.after}]));
    const apply=async()=>{const upd={};for(const [fid,c] of colour){const o=objs.find(o=>o.id===c.p.objectId);(upd[o.id]||(upd[o.id]={}))[fid]=c.hex;}await setFc(upd);};
    for(let r=1;r<=rounds;r++){
      if(r>1){ // kalibratie: verschuif RGB met het gemeten foto↔render-verschil (belichting/schaduw), max ±35 per kanaal per ronde
        for(const c of cur)for(const t of c.targets){const e=colour.get(t.featureId);if(!e||t.dE<7)continue;const cc=fromHex(e.hex),pp=fromHex(t.photo),rr=fromHex(t.render);
          e.hex=toHex(...cc.map((v,k)=>v+Math.max(-35,Math.min(35,(pp[k]-rr[k])*0.8))));e.cal=r;}}
      await apply();cur=await measure();shots[r]=cur.map(c=>c.shot);
      history.push({round:r,label:r===1?'voorstellen toegepast':'gekalibreerd op belichting',results:cur.map(c=>c.targets.map(t=>({featureId:t.featureId,dE:t.dE})))});
      log(`ronde ${r}: gemiddelde ΔE ${avg(cur.flatMap(c=>c.targets.map(t=>t.dE))).toFixed(1)}`);
    }
    // contactbladen: foto | baseline | voor/na
    const sheets=[];
    for(let i=0;i<S.length;i++){
      const last=Object.keys(shots).length-1,tw=400,th=250;
      const cell=async(buf,label)=>{const t=await sharp(buf).resize(tw,th).jpeg({quality:80}).toBuffer();const svg=Buffer.from(`<svg width="${tw}" height="22"><rect width="${tw}" height="22" fill="#000a"/><text x="6" y="15" font-size="12" fill="#fff" font-family="sans-serif">${label}</text></svg>`);return sharp(t).composite([{input:svg,top:0,left:0}]).jpeg().toBuffer();};
      const d0=avg(cur0(history,i)),d1=avg(curN(history,i,last));
      const row=await Promise.all([cell(photos[i],`foto ${S[i].im.id} — © ${S[i].im.author.slice(0,28)}, ${S[i].im.license}`),cell(shots[0][i],`game vóór (ΔE ${d0.toFixed(1)})`),cell(shots[last][i],`game na ${last} ronde(n) (ΔE ${d1.toFixed(1)})`)]);
      const f=path.join(outDir,`vergelijking-${i+1}.jpg`);await sharp({create:{width:tw*3,height:th,channels:3,background:'#000'}}).composite(row.map((b,k)=>({input:b,left:k*tw,top:0}))).jpeg({quality:80}).toFile(f);sheets.push(path.relative(ROOT,f));
    }
    // persisteer gekalibreerde kleuren in de voorstellen (provenance) en pas ze toe op de wereldbestanden
    for(const [,c] of colour){if(c.cal){c.p.after=c.hex;c.p.calibratedRound=c.cal;c.p.note+=' · gekalibreerd op foto↔render (belichting)';}}
    const base=Object.fromEntries(S.map((s,i)=>[s.im.id,{az:Math.round(s.az),targets:history.map(h=>h.results[i])}]));void base;
    const report={date:new Date().toISOString().slice(0,10),viewport:`${W}x${H}`,hfov:+HFOV.toFixed(1),renderer:'SwiftShader (software-WebGL) — afwijkend van echte GPU',samples:S.map((s,i)=>({image:s.im.id,license:s.im.license,author:s.im.author,url:s.im.url,azimuth:Math.round(s.az),dev:[+s.dev.x.toFixed(1),+s.dev.z.toFixed(1)],
      pano:s.a.pano?{r:s.a.pano.r,margin:s.a.pano.margin}:null,meanDeltaE:history.map(h=>+avg(h.results[i].map(t=>t.dE)).toFixed(1))})),
      rounds:history.map(h=>({round:h.round,label:h.label,meanDeltaE:+avg(h.results.flat().map(t=>t.dE)).toFixed(1),targets:h.results.flat().length})),sheets,probe:probeLog,consoleErrors:g.errors.length};
    await fs.writeFile(path.join(outDir,'qa-report.json'),JSON.stringify(report,null,1)+'\n');
    await saveDb(db);
    const ap=await import('../../../src/streetref/analysis.js');ap.applyProposals(objs,db.proposals,{mode:'auto'});await saveWorld(ds);await saveDb(db);
    void applyToFeature;void analyzeImage;void loadRaw;
    return report;
  }finally{await g.close();await server.close();}
}
const avg=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:0;
const cur0=(h,i)=>h[0].results[i].map(t=>t.dE);
const curN=(h,i,n)=>h[n].results[i].map(t=>t.dE);
