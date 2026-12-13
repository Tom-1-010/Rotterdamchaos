#!/usr/bin/env node
/* node tools/emc/preview-shot.mjs out.png px,py,pz tx,ty,tz [fov] [time] [night] — snelle opname van tools/emc/preview.html */
import {startServer,loadPlaywright,ROOT} from '../../test/e2e/lib.mjs';
import path from 'node:path';import fs from 'node:fs';
const specs=JSON.parse(fs.readFileSync(process.argv[2],'utf8')); // [{name,position,target,fov,time,night}]
const outDir=process.argv[3];fs.mkdirSync(outDir,{recursive:true});
const server=await startServer({mode:'dev'});const {chromium}=loadPlaywright();
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox']});
const page=await browser.newPage({viewport:{width:1280,height:720}});
const errs=[];page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.type()+': '+m.text().slice(0,200));});page.on('pageerror',e=>errs.push('pageerror '+e.message));
await page.goto(server.url+'/tools/emc/preview.html');await page.waitForFunction(()=>window.ready,null,{timeout:120000});
for(const s of specs){const st=await page.evaluate(s=>window.shot(s),s);await page.screenshot({path:path.join(outDir,s.name+'.png')});console.log('✓',s.name,JSON.stringify(st));}
console.log('meldingen:',errs.length);errs.slice(0,8).forEach(e=>console.log(' ',e));
await browser.close();await server.close();
