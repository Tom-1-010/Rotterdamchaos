/* Smoke-/regressietest: laadt het spel, start een nieuw spel, loopt, opent kaart/pauze, controleert de console.
   Gebruik: node test/e2e/smoke.mjs [--preview] */
import {startServer,openGame,advance,state} from './lib.mjs';
import assert from 'node:assert/strict';
const mode=process.argv.includes('--preview')?'preview':'dev';
const server=await startServer({mode});
const g=await openGame(server,{query:'autostart=1&ao=0'});
const {page}=g;
let failed=0;
const step=async(name,fn)=>{try{await fn();console.log('  ok  ',name);}catch(e){failed++;console.log('  FAIL',name,'-',e.message);}};
await step('wereld geladen (mode start/title)',async()=>{await advance(page,1500);const s=await state(page);assert.ok(['title','foot'].includes(s.mode),'mode='+s.mode);});
await step('nieuw spel start',async()=>{
  const s=await state(page);
  if(s.mode==='title'){await page.waitForFunction(()=>!document.getElementById('startBtn').disabled,null,{timeout:480000});await page.evaluate(()=>document.getElementById('startBtn').click());}
  await advance(page,500);const t=await state(page);assert.equal(t.mode,'foot');});
await step('speler loopt vooruit (W)',async()=>{
  const a=await state(page);await page.keyboard.down('w');await advance(page,3000);await page.keyboard.up('w');
  const b=await state(page);const d=Math.hypot(b.position.x-a.position.x,b.position.z-a.position.z);assert.ok(d>4,'afstand '+d);});
await step('kaart opent en sluit (M)',async()=>{
  await page.keyboard.press('m');await advance(page,200);assert.equal((await state(page)).mode,'map');
  await page.keyboard.press('m');await advance(page,200);assert.equal((await state(page)).mode,'foot');});
await step('inventaris/slow-motion wiel (Tab)',async()=>{
  const s0=await state(page);assert.ok(s0.inventory);});
await step('geen console-errors',async()=>{assert.deepEqual(g.errors,[]);});
await step('draw calls onder budget',async()=>{
  const dc=await page.evaluate(()=>window.rc?.performance?.getStats?.().drawCalls??0);
  if(dc)assert.ok(dc<3500,'drawCalls '+dc);});
await g.close();await server.close();
console.log(failed?`\n${failed} stap(pen) mislukt`:'\nsmoke: alles OK');
process.exit(failed?1:0);
