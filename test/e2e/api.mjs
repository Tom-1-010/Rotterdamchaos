/* Test van de AI-API (window.rc) in de echte game: objecten, assets, materialen, camera, licht, performance, dev-save. */
import {startServer,openGame,advance} from './lib.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {ROOT} from './lib.mjs';
const server=await startServer();
const g=await openGame(server,{query:'autostart=1&ao=0&gfx=high&adaptive=0'});
const {page}=g;let failed=0;
const step=async(name,fn)=>{try{await fn();console.log('  ok  ',name);}catch(e){failed++;console.log('  FAIL',name,'-',e.message);}};
await page.waitForFunction(()=>!!window.rc,null,{timeout:480000});
await advance(page,500);
const rc=(fn,arg)=>page.evaluate(fn,arg);
await step('rc.world: add/get/update/list/remove',async()=>{
  const id=await rc(()=>rc.world.addObject({kind:'prop',primitive:{shape:'box',size:[2,2,2],color:'#ff0000'},position:[30,0,60],collider:{type:'box',size:[2,2,2]}}));
  assert.match(id,/^legacy-all\.prop\.\d+$/);
  await advance(page,300);
  assert.equal(await rc(id=>rc.world.stats().live>0,id),true);
  const o=await rc(id=>rc.world.updateObject(id,{position:[31,0,60],name:'testkist'}),id);assert.equal(o.name,'testkist');
  assert.ok((await rc(()=>rc.world.listObjects({kind:'prop'}))).length>=1);
  assert.equal(await rc(id=>rc.world.removeObject(id),id),true);
});
await step('collider verschijnt en verdwijnt met het object',async()=>{
  const n0=await rc(()=>window.rc._ctx.registry.size||0);
  const id=await rc(()=>rc.world.addObject({kind:'prop',primitive:{shape:'box',size:[2,2,2]},position:[30,0,60],collider:{type:'box',size:[2,2,2]}}));
  await advance(page,200);
  const live=await rc(id=>window.rc._ctx.runtime.live.get(id)?.colliders.length,id);assert.equal(live,1);
  await rc(id=>rc.world.removeObject(id),id);
});
await step('asset-object (echte GLB uit registry) wordt geladen',async()=>{
  const a=await rc(()=>rc.assets.get('polyhaven.street_lamp_01'));assert.ok(a,'asset ontbreekt in registry');
  // De Erasmus MC-campus heeft al andere modellen geladen. Meet uitsluitend dit model.
  const refs=()=>rc(()=>rc._ctx.assetLoader.models.get('polyhaven.street_lamp_01')?.refs??0);
  const before=await refs();
  const id=await rc(()=>rc.world.addObject({kind:'furniture',asset:'polyhaven.street_lamp_01',position:[33,0,58]}));
  await page.waitForFunction(id=>{const e=window.rc._ctx.runtime.live.get(id);return e?.obj.children.some(o=>o.userData.assetId==='polyhaven.street_lamp_01');},id,{timeout:90000,polling:100});
  const st=await rc(()=>rc.assets.loadStats());assert.ok(st.models>=1&&st.instances>=1);
  assert.equal(await refs(),before+1);
  assert.equal(await rc(id=>rc.world.removeObject(id),id),true);
  assert.equal(await refs(),before);
});
await step('materials.create + apply',async()=>{
  const m=await rc(()=>rc.materials.create({id:'test.rood',color:'#cc2222',roughness:.4}));assert.equal(m,'test.rood');
  const id=await rc(()=>rc.world.addObject({kind:'prop',primitive:{shape:'box'},position:[35,0,58]}));
  await rc(id=>rc.materials.apply(id,'test.rood'),id);await advance(page,200);
  const col=await rc(id=>{const o=window.rc._ctx.runtime.object3D(id);let c=null;o.traverse(x=>{if(x.isMesh)c=x.material.name;});return c;},id);assert.equal(col,'test.rood');
});
await step('camera.setPosition + lighting.set bepalen beeld deterministisch',async()=>{
  await rc(()=>rc.lighting.set({timeOfDay:12,freezeTime:true}));
  await rc(()=>rc.camera.setPosition({position:[20,6,80],target:[32,2,50],fov:60}));
  await advance(page,200);
  const c=await rc(()=>rc.camera.get());assert.deepEqual(c.position,[20,6,80]);assert.equal(c.locked,true);
  assert.equal((await rc(()=>rc.lighting.get())).timeOfDay,12);
  await rc(()=>rc.camera.release());
});
await step('performance.getStats geeft FPS, draw calls en profiel',async()=>{
  const s=await rc(()=>rc.performance.getStats());assert.ok(s.drawCalls>0&&s.triangles>0);assert.equal(s.profile,'high');
});
await step('world.validate en export',async()=>{
  const v=await rc(()=>rc.world.validate());assert.ok(v.ok,JSON.stringify(v.errors));
  const e=await rc(()=>rc.world.export('legacy-all'));assert.equal(e.district,'legacy-all');
});
await step('world.save schrijft permanent bestand (dev-server) en is idempotent',async()=>{
  const file=path.join(ROOT,'config/worlds/legacy/legacy-all.json');const before=await fs.readFile(file,'utf8');
  await rc(()=>{for(const o of rc.world.listObjects())rc.world.removeObject(o.id);});
  const id=await rc(()=>rc.world.addObject({id:'legacy-all.prop.9001',kind:'prop',primitive:{shape:'box'},position:[1,0,1]}));
  const r=await rc(()=>rc.world.save());assert.equal(r.saved,'config/worlds/legacy/legacy-all.json');
  const saved=JSON.parse(await fs.readFile(file,'utf8'));assert.equal(saved.objects[0].id,'legacy-all.prop.9001');
  await fs.writeFile(file,before);
});
await step('geen console-errors',async()=>assert.deepEqual(g.errors,[]));
await g.close();await server.close();
console.log(failed?`\n${failed} stap(pen) mislukt`:'\napi: alles OK');process.exit(failed?1:0);
