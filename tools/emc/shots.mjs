#!/usr/bin/env node
/* Erasmus MC — vergelijkbare screenshots (Playwright, vaste camera/tijd/seed).
   node tools/emc/shots.mjs --out docs/emc/before [--views a,b] [--spec tools/emc/views.json]
   Gebruikt het bestaande harnas (test/e2e/lib.mjs) en window.rc.camera/lighting. */
import fs from 'node:fs';
import path from 'node:path';
import {startServer,openGame,advance,ROOT} from '../../test/e2e/lib.mjs';
const args=process.argv.slice(2),val=(n,d)=>{const i=args.indexOf('--'+n);return i>=0?args[i+1]:d;};
const out=path.join(ROOT,val('out','docs/emc/after')),spec=JSON.parse(fs.readFileSync(path.join(ROOT,val('spec','tools/emc/views.json')),'utf8'));
const only=val('views')?val('views').split(','):null;
fs.mkdirSync(out,{recursive:true});
const server=await startServer({mode:val('mode','dev')});
const g=await openGame(server,{width:spec.width||1280,height:spec.height||720,query:'autostart=1&ao=0&gfx=high&adaptive=0&rc=1'});
const {page}=g;await advance(page,800);
if(JSON.parse(await page.evaluate(()=>window.render_game_to_text())).mode==='title')await page.evaluate(()=>document.getElementById('startBtn').click());
await page.waitForFunction(()=>!!window.rc,null,{timeout:600000});
await advance(page,600);
await page.evaluate(()=>{document.getElementById('hud').style.visibility='hidden';});
const perf=[];
for(const v of spec.views){
  if(only&&!only.includes(v.name))continue;
  // speler/streaming naar de plek zodat grond- en gevelchunks laden
  await page.evaluate(({x,z})=>rc.game.teleport(x,z),{x:v.target[0],z:v.target[2]});
  await page.evaluate(({t,v})=>{rc.lighting.set({timeOfDay:t,freezeTime:true});rc.camera.setPosition({position:v.position,target:v.target,fov:v.fov||60});},{t:v.time??13,v});
  for(let i=0;i<(v.settle||6);i++){await advance(page,500);await page.waitForTimeout(400);}
  const file=`${v.name}.png`;await page.screenshot({path:path.join(out,file)});
  const st=await page.evaluate(()=>{const s=rc.performance.getStats();return {calls:s.drawCalls??s.calls,tris:s.triangles??s.tris,fps:s.fps};}).catch(()=>({}));
  perf.push({view:v.name,...st});console.log('✓',v.name,JSON.stringify(st));
}
fs.writeFileSync(path.join(out,'perf.json'),JSON.stringify({generated:new Date().toISOString(),errors:g.errors,perf},null,1));
console.log('consolefouten:',g.errors.length);g.errors.slice(0,5).forEach(e=>console.log(' ',e.slice(0,200)));
await g.close();await server.close();
