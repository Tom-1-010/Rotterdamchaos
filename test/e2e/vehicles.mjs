/* E2E: Vehicle Asset Pipeline + rijden + interacties.
   Start een echt spel, laadt de GLB-voertuigen, stapt in, rijdt en test deuren,
   verlichting, schade, inventaris en LOD. */
import assert from 'node:assert/strict';
import {startServer,openGame,advance,state} from './lib.mjs';

const server=await startServer();
const g=await openGame(server,{width:1024,height:600,query:'autostart=1&ao=0&gfx=low&adaptive=0'});
let failed=0;
const step=async(name,fn)=>{try{await fn();console.log('  ok  ',name);}catch(e){failed++;console.log('  FAIL',name,'-',e.message);}};
try{
  await g.page.waitForFunction(()=>!!window.rc,null,{timeout:120000});
  await advance(g.page,900);
  let id=null;

  await step('vehicle pipeline geladen (>= 12 modellen, Meshopt)',async()=>{
    const p=await g.page.evaluate(()=>rc.vehicles.pipeline());
    assert.ok(p.models>=12,JSON.stringify(p));
    const list=await g.page.evaluate(()=>rc.vehicles.list());
    for(const id of ['vw_golf','vw_polo','vw_transporter','volvo_v60','mercedes_b','mercedes_vito','mercedes_sprinter','bmw_3','audi_a3','toyota_yaris','renault_clio'])assert.ok(list.some(m=>m.id===id&&m.loaded),id);
  });

  await step('assetregister valideert voertuigen',async()=>{
    const r=await g.page.evaluate(()=>rc.assets.validate());
    assert.ok(!r.some(x=>x.errors.length),JSON.stringify(r.filter(x=>x.errors.length).slice(0,3)));
  });

  await step('model spawnen met kenteken en LOD0',async()=>{
    const s=await g.page.evaluate(()=>{const p=JSON.parse(window.render_game_to_text()).position;return rc.vehicles.spawn('vw_golf',{x:p.x+3,z:p.z,driver:'parked',color:0x2b4d78,yaw:0});});
    id=s.id;assert.equal(s.model,'vw_golf');assert.match(s.plate,/^[A-Z0-9]{1,3}-[A-Z0-9]{1,3}-[A-Z0-9]{1,3}$/);assert.equal(s.lod,0);assert.equal(s.wheels,4);
  });

  await step('instappen en rijden',async()=>{
    await advance(g.page,500);await g.page.keyboard.press('f');await advance(g.page,700);
    assert.equal((await state(g.page)).mode,'car');
    const a=await g.page.evaluate(id=>rc.vehicles.state(id).position,id);
    await g.page.keyboard.down('w');await advance(g.page,2200);await g.page.keyboard.up('w');await advance(g.page,250);
    const s=await g.page.evaluate(id=>rc.vehicles.state(id),id);
    assert.ok(s.speed>4,'snelheid '+s.speed);
    assert.ok(Math.hypot(s.position[0]-a[0],s.position[2]-a[2])>4,'afgelegde afstand');
  });

  await step('deuren, motorkap, klep en spiegels',async()=>{
    await g.page.evaluate(id=>{rc.vehicles.setPart(id,'door_FL',true);rc.vehicles.setPart(id,'door_FR',true);rc.vehicles.setPart(id,'hood',true);rc.vehicles.setPart(id,'trunk',true);rc.vehicles.setPart(id,'mirrors',true);},id);
    await advance(g.page,1200);
    const s=await g.page.evaluate(id=>rc.vehicles.state(id),id);
    assert.ok(s.controls.doors.door_FL.angle>0.5,'deurhoek '+s.controls.doors.door_FL.angle);
    assert.ok(s.controls.hood.angle<-.4,'motorkap '+s.controls.hood.angle);
    assert.ok(s.controls.trunk.angle>.4,'klep '+s.controls.trunk.angle);
    assert.equal(s.controls.mirrorsFolded,true);
  });

  await step('verlichting en richtingaanwijzers',async()=>{
    const s=await g.page.evaluate(id=>{const a=rc.vehicles.setLights(id,true);const b=rc.vehicles.setIndicator(id,'left');return b;},id);
    assert.equal(s.controls.lightsOn,true);assert.equal(s.controls.indicator,'left');
  });

  await step('schade per onderdeel en reparatie',async()=>{
    const s=await g.page.evaluate(id=>{rc.vehicles.setDamage(id,'front',55);rc.vehicles.setDamage(id,'wheels',40);return rc.vehicles.state(id);},id);
    assert.equal(s.controls.damage.front,55);assert.equal(s.controls.damage.wheels,40);
    const r=await g.page.evaluate(id=>rc.vehicles.repair(id),id);
    assert.equal(r.controls.damage.front,0);assert.equal(r.health,100);
  });

  await step('voertuiginventaris',async()=>{
    const inv=await g.page.evaluate(id=>{rc.vehicles.inventory(id,'add',{id:'testbox',name:'Testdoos',weightL:3});return rc.vehicles.inventory(id,'list');},id);
    assert.ok(inv.items.some(i=>i.id==='testbox'));
    const cleared=await g.page.evaluate(id=>rc.vehicles.inventory(id,'clear'),id);
    assert.equal(cleared.items.length,0);
  });

  await step('LOD 0/1/2 schakelt en wielen volgen',async()=>{
    for(const [lvl,wheels] of [[1,4],[2,0],[0,4]]){
      const s=await g.page.evaluate(({id,lvl})=>rc.vehicles.setLOD(id,lvl),{id,lvl});
      assert.equal(s.lod,lvl);assert.equal(s.wheels,wheels);
    }
  });

  await step('uitstappen, opruimen en geen console-errors',async()=>{
    await g.page.keyboard.press('f');await advance(g.page,500);
    assert.equal((await state(g.page)).mode,'foot');
    const ok=await g.page.evaluate(id=>rc.vehicles.remove(id),id);
    assert.equal(ok,true);
    const errs=g.errors.filter(e=>!/ERR_CERT_AUTHORITY_INVALID/.test(e));
    assert.deepEqual(errs,[]);
  });
}finally{
  await g.close();await server.close();
}
console.log(failed?`\n${failed} stap(pen) mislukt`:'\nvoertuig-e2e: alles OK');
process.exit(failed?1:0);
