#!/usr/bin/env node
/* Maastoren — vaste camerastandpunten vastleggen (referentie/QA). Uitvoer: argv[2] (map), optioneel --only naam,naam
   Gebruik: node tools/maastoren/shots.mjs /tmp/shots [--only rivier,straat] [--time 13] [--eval "js"] */
import fs from 'node:fs';
import path from 'node:path';
import {startServer,openGame,advance} from '../../test/e2e/lib.mjs';
const out=process.argv[2]||'test/visual/current';fs.mkdirSync(out,{recursive:true});
const arg=k=>{const i=process.argv.indexOf('--'+k);return i>0?process.argv[i+1]:null;};
const only=arg('only')?.split(','),time=+(arg('time')||13),pre=arg('eval');
export const VIEWS=JSON.parse(fs.readFileSync(new URL('./views.json',import.meta.url),'utf8'));
const server=await startServer();
const g=await openGame(server,{width:+(arg('w')||1280),height:+(arg('h')||720),timeout:1200000});
try{
  await g.page.waitForFunction(()=>!!window.rc,null,{timeout:480000});await advance(g.page,500);
  await g.page.evaluate(()=>{document.getElementById('hud').style.visibility='hidden';});
  if(pre)console.log('eval',await g.page.evaluate(c=>{try{return JSON.stringify((0,eval)(c));}catch(e){return 'ERR '+e.message;}},pre));
  for(const v of VIEWS){
    if(only&&!only.includes(v.name))continue;
    if(v.eval)await g.page.evaluate(c=>(0,eval)(c),v.eval);
    if(v.cameraJs)v.camera=await g.page.evaluate(c=>(0,eval)(c),v.cameraJs);
    await g.page.evaluate(({v,time})=>{rc.lighting.set({timeOfDay:v.time??time,freezeTime:true});if(v.camera)rc.camera.setPosition({position:v.camera.position,target:v.camera.target,fov:v.fov||58});},{v,time});
    for(let i=0;i<120;i++){await advance(g.page,100);const p=await g.page.evaluate(()=>window.__stats?.().rw?.pending);if(!p)break;await g.page.waitForTimeout(250);}
    await advance(g.page,v.settle||800);
    if(v.hud)await g.page.evaluate(()=>{document.getElementById('hud').style.visibility='visible';});
    await g.page.screenshot({path:path.join(out,v.name+'.png')});
    if(v.hud)await g.page.evaluate(()=>{document.getElementById('hud').style.visibility='hidden';});
    await g.page.evaluate(()=>rc.camera.release());
    console.log('✓',v.name);
  }
  if(g.errors.length)console.log('console-errors',g.errors.slice(0,10));
}finally{await g.close();await server.close();}
