#!/usr/bin/env node
/* Automatische visuele kwaliteitscontrole.
   node scripts/visual-qa.mjs [--scene naam[,naam]] [--update-baseline] [--preview] [--out dir]
   Per scene: vaste camera, vaste tijd, vaste seed, vaste resolutie -> screenshot -> vergelijking met baseline (pixelmatch)
   -> beeldanalyse (luminantie, contrast, clipping, detail) -> rapport test/visual/report.json (+ diff-afbeeldingen).
   Exitcode 1 bij console-errors, ontbrekende baseline-vergelijking > drempel of kwaliteitsbevindingen (--strict). */
import fs from 'node:fs';
import path from 'node:path';
import {startServer,openGame,advance,ROOT} from '../test/e2e/lib.mjs';
import {readPng,analyze,diff,judge} from './lib/image-metrics.mjs';

const args=process.argv.slice(2),flag=n=>args.includes('--'+n),val=n=>{const i=args.indexOf('--'+n);return i>=0?args[i+1]:null;};
const spec=JSON.parse(fs.readFileSync(path.join(ROOT,'test/visual/scenes.json'),'utf8'));
const only=val('scene')?val('scene').split(','):null;
const dir=path.join(ROOT,val('out')||'test/visual'),cur=path.join(dir,'current'),base=path.join(ROOT,'test/visual/baseline'),dif=path.join(dir,'diff');
for(const d of [cur,base,dif])fs.mkdirSync(d,{recursive:true});

const server=await startServer({mode:flag('preview')?'preview':'dev'});
const report={generated:new Date().toISOString(),scenes:[],ok:true};
const sessions=new Map();
async function session(key,opts){
  if(sessions.has(key))return sessions.get(key);
  const g=await openGame(server,opts);await advance(g.page,800);
  await g.page.waitForTimeout(500);
  // de echte stad laadt na 'title' nog door (startknop uit); ?autostart start daarna zelf
  await g.page.waitForFunction(()=>{const b=document.getElementById('startBtn');return JSON.parse(window.render_game_to_text()).mode!=='title'||(b&&!b.disabled);},null,{timeout:480000});
  await g.page.waitForTimeout(1200);
  if(JSON.parse(await g.page.evaluate(()=>window.render_game_to_text())).mode==='title')await g.page.evaluate(()=>document.getElementById('startBtn').click());
  await g.page.waitForFunction(()=>!!window.rc,null,{timeout:480000});
  await advance(g.page,600);sessions.set(key,g);return g;
}
for(const sc of spec.scenes){
  if(only&&!only.includes(sc.name))continue;
  const o={...spec.defaults,...sc};
  const vp=sc.viewport||{width:o.width,height:o.height};
  const key=`${vp.width}x${vp.height}|${!!sc.mobile}|${o.seed}|${o.query}`;
  const g=await session(key,{width:vp.width,height:vp.height,seed:o.seed,mobile:!!sc.mobile,query:o.query});
  const {page}=g;
  const errBefore=g.errors.length;
  let cam=sc.camera;
  if(sc.focus){
    if(sc.focus.type==='stop'){
      // haltepaal (OSM-tramhalte): camera schuin voor het bord
      const s=await page.evaluate(n=>window.__stopPose?.(n),sc.focus.name);
      if(!s)throw new Error(`scene ${sc.name}: halte ${sc.focus.name} niet gevonden`);
      const fx=Math.sin(s.yaw),fz=Math.cos(s.yaw),d=sc.focus.distance||6;
      cam={position:[s.x+fx*d+fz*2,s.y+(sc.focus.height??1.7),s.z+fz*d-fx*2],target:[s.x,s.y+2.2,s.z]};
    }else{
      const ent=await page.evaluate(()=>rc.game.entities());
      const list=sc.focus.type==='vehicle'?ent.vehicles:ent.peds,e=list[sc.focus.index||0];
      if(!e)throw new Error(`scene ${sc.name}: geen ${sc.focus.type} beschikbaar`);
      cam={position:[e.x+sc.focus.distance*.7,(e.y||0)+sc.focus.height,e.z+sc.focus.distance*.7],target:[e.x,(e.y||0)+(sc.focus.targetHeight??.7),e.z]};
    }
  }
  if(sc.cameraJs){cam=await page.evaluate(c=>(0,eval)(c),sc.cameraJs);if(!cam)throw new Error(`scene ${sc.name}: cameraJs gaf niets`);}
  await page.evaluate(h=>{document.getElementById('hud').style.visibility=h?'visible':'hidden';},!!o.hud);
  await page.evaluate(({t,cam,fov})=>{rc.lighting.set({timeOfDay:t,freezeTime:true});rc.camera.setPosition({position:cam.position,target:cam.target,fov});},{t:o.timeOfDay,cam,fov:o.fov});
  if(o.simulateMs)await advance(page,o.simulateMs);
  // wachten tot grond-chunks en scherpe gevels rond de camera geladen zijn (alleen echte stad)
  for(let i=0;i<120;i++){
    await advance(page,100);
    const pend=await page.evaluate(()=>window.__stats?.().rw?.pending);
    if(!pend)break;
    await page.waitForTimeout(250);
  }
  await advance(page,o.settleMs);
  const file=`${sc.name}.png`;
  // Software-WebGL (SwiftShader) kan op drukke stadsgezichten tientallen seconden per frame nodig hebben;
  // de standaard Playwright-timeout van 30 s is daar te kort voor.
  await page.screenshot({path:path.join(cur,file),timeout:+(process.env.RC_SHOT_TIMEOUT||180000)});
  await page.evaluate(()=>rc.camera.release());
  const png=readPng(path.join(cur,file)),metrics=analyze(png),findings=judge(metrics,spec.thresholds);
  const rec={name:sc.name,desc:sc.desc,file:`current/${file}`,metrics,findings,consoleErrors:g.errors.slice(errBefore)};
  const bp=path.join(base,file);
  if(flag('update-baseline')||!fs.existsSync(bp)){fs.copyFileSync(path.join(cur,file),bp);rec.baseline=flag('update-baseline')?'bijgewerkt':'nieuw';}
  else{
    const d=diff(readPng(bp),png,path.join(dif,file));rec.diff=d;
    if(d.mismatchPercent>(o.diffMax??spec.thresholds.diffPercentMax)){rec.regression=true;}
  }
  if(rec.regression||rec.consoleErrors.length||(flag('strict')&&findings.length))report.ok=false;
  report.scenes.push(rec);
  console.log(`${rec.regression?'✗':'✓'} ${sc.name.padEnd(14)} luma ${metrics.meanLuma} contrast ${metrics.contrast} detail ${metrics.edgeDensity}${rec.diff?` diff ${rec.diff.mismatchPercent}%`:` (${rec.baseline})`}${findings.length?'  ⚠ '+findings.map(f=>f.issue).join('; '):''}`);
}
for(const g of sessions.values())await g.close();await server.close();
fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));
console.log(report.ok?'\nvisuele QA: geen regressies':'\nvisuele QA: REGRESSIES of fouten, zie test/visual/report.json');
process.exit(report.ok?0:1);
