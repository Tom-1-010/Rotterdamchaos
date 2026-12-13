/* Ontwikkelwereld (rotterdam-dev): laadt geodata-lagen uit config/worlds, gebouwen hebben colliders, speler start en beweegt. */
import {startServer,openGame,advance,state} from './lib.mjs';
import assert from 'node:assert/strict';
const server=await startServer();
const g=await openGame(server,{query:'world=rotterdam-dev&autostart=1&ao=0&gfx=high&adaptive=0'});const {page}=g;let failed=0;
const step=async(name,fn)=>{try{await fn();console.log('  ok  ',name);}catch(e){failed++;console.log('  FAIL',name,'-',e.message);}};
await page.waitForFunction(()=>!!window.rc,null,{timeout:60000});await advance(page,800);
if((await state(page)).mode==='title')await page.evaluate(()=>document.getElementById('startBtn').click());await advance(page,600);
await step('geo-lagen geladen (gebouwen, wegen, water, bruggen)',async()=>{
  const s=await page.evaluate(()=>rc.world.stats());assert.ok(s.live>=40,'live='+s.live);
  const kinds=await page.evaluate(()=>[...new Set(rc.world.listObjects().map(o=>o.kind))]);
  for(const k of ['building','road','water','bridge','terrain'])assert.ok(kinds.includes(k),'ontbreekt '+k);
});
await step('gebouw-colliders geregistreerd',async()=>{
  const n=await page.evaluate(()=>[...rc._ctx.runtime.live.values()].reduce((s,e)=>s+e.colliders.length,0));assert.ok(n>20,'colliders='+n);
});
await step('speler staat op spawn en kan lopen',async()=>{
  const a=await state(page);assert.ok(Math.abs(a.position.x-20)<3&&Math.abs(a.position.z+20)<3,JSON.stringify(a.position));
  await page.keyboard.down('w');await advance(page,2000);await page.keyboard.up('w');
  const b=await state(page);assert.ok(Math.hypot(b.position.x-a.position.x,b.position.z-a.position.z)>3);
});
await step('geografische projectie: Erasmusbrug-oorsprong = RD 92960,436066',async()=>{
  const p=await page.evaluate(()=>rc._ctx.projection.localToRD(0,0));assert.deepEqual(p,{x:92960,y:436066});
});
await step('geen console-errors',async()=>assert.deepEqual(g.errors,[]));
await g.close();await server.close();
console.log(failed?`\n${failed} stap(pen) mislukt`:'\ndevworld: alles OK');process.exit(failed?1:0);
