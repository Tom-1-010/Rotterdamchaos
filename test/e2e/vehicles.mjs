/* E2E voertuigen: menu, onderdelen, vergrendeling, schade, inventaris, doorzoeken en save.
   Draait met de sandbox-harness (open-game.mjs) als Playwright lokaal beschikbaar is. */
import assert from 'node:assert/strict';
const {startServer,openGame,advance,state}=await import(process.env.HARNESS||'./open-game.mjs');
const server=await startServer();
const g=await openGame(server,{query:'autostart=1&ao=0',timeout:480000});
const {page}=g;
let failed=0;
const step=async(name,fn)=>{try{await fn();console.log('  ok  ',name);}catch(e){failed++;console.log('  FAIL',name,'-',e.message);}};
const api=(fn,arg)=>page.evaluate(fn,arg);
const foot=async()=>{await start();await page.waitForFunction(()=>JSON.parse(window.render_game_to_text()).mode==='foot',null,{timeout:60000});};
const player=()=>api(()=>window.__stats().player);
const carState=(i,key)=>api(({i,key})=>{const s=window.rcVehicles.state(i);return key?s.parts[key]:s;},{i,key});
await page.waitForFunction(()=>typeof window.rcVehicles==='object',null,{timeout:480000});
await advance(page,800);
const start=async()=>{
  await page.waitForFunction(()=>!document.getElementById('startBtn')?.disabled||JSON.parse(window.render_game_to_text()).mode!=='title',null,{timeout:300000}).catch(()=>{});
  if((await state(page)).mode==='title'){await page.evaluate(()=>document.getElementById('startBtn').click());}
  await advance(page,600);
};
await start();
let car=-1;
const nearCar=async()=>{
  const p=await player();
  car=await api(({p})=>window.rcVehicles.place(p[0]+7,p[2],Math.PI/2,'hatch'),{p});
  await advance(page,300);
  await api(({idx})=>{const v=window.rcVehicles.list()[idx];window.rcVehicles.stand(v.x+Math.cos(v.yaw)*1.5,v.z-Math.sin(v.yaw)*1.5,0);},{idx:car});
  await advance(page,300);
  return car;
};
await step('speler bij auto: contextmenu toont haalbare acties',async()=>{
  await foot();
  await nearCar();
  const r=await api(()=>{window.rcVehicles.openMenu();return {open:!!window.rcVehicleMenu.open,opts:window.rcVehicleMenu.options().length,ctx:window.rcVehicleMenu.context().title};});
  assert.equal(r.open,true);assert.ok(r.opts>=8,'opties '+r.opts);assert.ok(r.ctx.length>3,'titel '+r.ctx);
  await api(()=>window.rcVehicleMenu.close());
});
await step('deur openen en sluiten via het menu',async()=>{
  // openen: menu en keuze in één tik (de spellus kan het menu niet wegkapen)
  const pick=await api(()=>window.rcVehicles.chooseLazy(x=>/Open achterdeur rechts/i.test(x)));
  assert.equal(pick,true,'menu had geen optie Open achterdeur rechts');
  assert.equal((await carState(car,'doorRR')).open,true,'deur ging niet open via het menu');
  await advance(page,1200);
  // sluiten via het menu: de knop die de speler ziet; wacht tot de JSON-stand 'dicht' meldt
  const close=await api(()=>window.rcVehicles.chooseLazy(x=>/Sluit achterdeur rechts/i.test(x)));
  assert.equal(close,true,'menu had geen optie Sluit achterdeur rechts');
  await page.waitForFunction((i)=>window.rcVehicles.state(i).parts.doorRR.open===false,car,{timeout:15000}).catch(()=>{});
  assert.equal((await carState(car,'doorRR')).open,false,'deur ging niet dicht via het menu');
  await advance(page,900);
});
await step('onderdeel draait echt (scharnierrotatie volgt de stand)',async()=>{
  await api(({i})=>window.rcVehicles.part(i,'doorFL',true,{anim:false}),{i:car});
  await advance(page,150);
  const rot=await api(({i})=>window.rcVehicles.visuals(i).panels.doorFL,{i:car});
  assert.ok(rot>.5,'rotatie '+rot);
  await api(({i})=>window.rcVehicles.part(i,'doorFL',false,{anim:false}),{i:car});
  await advance(page,150);
  assert.equal(await api(({i})=>window.rcVehicles.visuals(i).panels.doorFL,{i:car}),0);
});
await step('vergrendelen: deur weigert, forceren breekt het slot',async()=>{
  await api(({i})=>window.rcVehicles.lock(i,true),{i:car});
  const r=await api(({i})=>window.rcVehicles.part(i,'doorFR',true,{anim:false}),{i:car});
  assert.equal(r.ok,false);assert.equal(r.locked,true);
  const f=await api(({i})=>window.rcVehicles.part(i,'doorFR',true,{anim:false,force:true}),{i:car});
  assert.equal(f.ok,true);
  await api(({i})=>window.rcVehicles.lock(i,false),{i:car});
});
await step('schade: klemgezette klep gaat niet open, ruit breekt',async()=>{
  await api(({i})=>window.rcVehicles.damage(i,'trunk',70),{i:car});
  assert.equal((await api(({i})=>window.rcVehicles.part(i,'trunk',true,{anim:false}),{i:car})).ok,false);
  const g2=await api(({i})=>window.rcVehicles.part(i,'windowRL',true,{anim:false}),{i:car});
  assert.equal(g2.ok,true);
  assert.equal((await carState(car,'windowRL')).gb,true);
});
await step('inventaris: volume/gewicht, verplaatsen zonder duplicaat',async()=>{
  assert.equal((await api(({i})=>window.rcVehicles.addItem(i,'trunk','suitcase',1),{i:car})).ok,true);
  assert.equal((await api(({i})=>window.rcVehicles.addItem(i,'glovebox','suitcaseLarge',3),{i:car})).ok,false);
  const before=await carState(car);
  const uid=before.storage.trunk[0].uid;
  await api(({i,uid})=>{window.rcVehicles.moveItem(i,uid,'passenger');},{i:car,uid});
  const after=await carState(car);
  assert.equal(after.storage.trunk.length,before.storage.trunk.length-1);
  assert.equal(after.storage.passenger.length,1);
  assert.equal(after.storage.passenger[0].uid,uid);
});
await step('doorzoeken: verborgen contraband pas bij grondig zoeken',async()=>{
  await api(({i})=>window.rcVehicles.addItem(i,'glovebox','cigarettes',1,{hidden:true,hint:'onder de bekleding'}),{i:car});
  const shallow=await api(({i})=>window.rcVehicles.search(i,'glance'),{i:car});
  assert.equal(shallow.found.filter(f=>f.id==='cigarettes').length,0);
  const deep=await api(({i})=>window.rcVehicles.search(i,'thorough'),{i:car});
  assert.ok(deep.found.some(f=>f.id==='cigarettes'),'gevonden: '+JSON.stringify(deep.found));
});
await step('opslaan: eigen voertuig met inventaris en stand in de save',async()=>{
  const p=await player();
  car=await api(({p})=>window.rcVehicles.place(p[0]+5,p[2],0,'estate'),{p});
  await advance(page,300);
  await api(({i})=>{window.rcVehicles.addItem(i,'trunk','toolbox',1);window.rcVehicles.damage(i,'doorFL',40);window.rcVehicles.part(i,'doorRL',true,{anim:false});},{i:car});
  const uid=await api(({i})=>window.rcVehicles.list()[i].uid,{i:car});
  await api(({i})=>{window.rcVehicles.stand(window.rcVehicles.list()[i].x+1.6,window.rcVehicles.list()[i].z,0);},{i:car});
  await advance(page,300);
  // eigen auto: de auto waar de speler naast staat (de laagste index naast de speler, geen menu meer)
  await foot();
  await api(()=>{if(window.rcVehicleMenu.open)window.rcVehicleMenu.close();});
  const near=await api(()=>{const p=window.__stats().player;let best=null,bd=9;for(const v of window.rcVehicles.list()){const d=Math.hypot(v.x-p[0],v.z-p[2]);if(d<bd){bd=d;best=v;}}return best;});
  const idx=near.i;
  await api(({v})=>window.rcVehicles.lock(v.i,false),{v:near});
  await advance(page,300);
  const opened=await api(({i})=>{window.rcVehicles.openMenu(i);return {open:!!window.rcVehicleMenu.open,labels:window.rcVehicleMenu.options().map(o=>o.label)};},{i:idx});
  await api(()=>{const o=window.rcVehicles.menu().options.find(x=>/instappen/i.test(x.label));if(o)window.rcVehicles.choose(o.id);});
  await advance(page,1200);
  await page.waitForTimeout(400);
  await advance(page,500);
  const im=await state(page);
  assert.equal(im.mode,'car','niet ingestapt ('+im.mode+'); menu='+JSON.stringify(opened));
  await api(()=>window.rcVehicles.save());
  const saved=await api(()=>JSON.parse(localStorage.getItem('maassluisViceSaveV1')));
  const own=(saved.vehicles||[]).find(v=>v.uid===uid);
  assert.ok(own,'eigen auto niet in save');
  assert.equal(own.state.owner,'player');
  assert.equal(own.state.storage.trunk[0].id,'toolbox');
  assert.equal(own.state.parts.doorFL.dmg,40);
  assert.equal(own.state.parts.doorRL.open,true);
});
await step('herladen: de auto komt terug met dezelfde inventaris',async()=>{
  const saveRaw=await api(()=>localStorage.getItem('maassluisViceSaveV1'));
  assert.ok(saveRaw&&saveRaw.length>100,'geen save in localStorage');
  await page.evaluate(()=>location.reload());
  await page.waitForFunction(()=>typeof window.rcVehicles==='object',null,{timeout:480000});
  await page.waitForFunction(()=>JSON.parse(window.render_game_to_text()).mode==='title',null,{timeout:300000}).catch(()=>{});
  await page.waitForTimeout(3000);
  const still=await api(()=>localStorage.getItem('maassluisViceSaveV1'));
  assert.ok(still&&still.length>100,'save verdwenen na herladen');
  await page.evaluate(()=>{const b=document.getElementById('continueBtn');if(b&&b.style.display!=='none')b.click();else document.getElementById('startBtn').click();});
  await advance(page,1500);
  await page.waitForTimeout(800);
  console.log('       (diagnose: mode/continue)',await api(()=>({mode:JSON.parse(window.render_game_to_text()).mode,cont:document.getElementById('continueBtn')?.style.display})));
  let list=await api(()=>window.rcVehicles.list().filter(v=>v.owner==='player'));
  if(!list.length){list=await api(()=>window.rcVehicles.list().filter(v=>v.items>0));}
  if(!list.length){const saved=await api(()=>JSON.parse(localStorage.getItem('maassluisViceSaveV1')).vehicles||[]);assert.ok(saved.length>=1,'geen voertuig in de save: '+JSON.stringify(saved));}
  const st=await api(({i})=>window.rcVehicles.state(i),{i:list[0].i});
  assert.ok(st.storage.trunk.some(e=>e.id==='toolbox'),'kofferbak kwijt na herladen');
  assert.equal(st.parts.doorFL.dmg,40);
});
await step('geen console-errors',async()=>assert.deepEqual(g.errors,[]));
await g.close();await server.close();
console.log(failed?`\n${failed} stap(pen) mislukt`:'\nvoertuigen: alles OK');
process.exit(failed?1:0);
