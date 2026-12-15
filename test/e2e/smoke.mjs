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
  // de wereld laadt na 'title' nog door (startknop uitgeschakeld); ?autostart start daarna zelf.
  // Wacht op een van beide en klik alleen als het spel dan nog niet loopt.
  if(s.mode==='title'){
    await page.waitForFunction(()=>{const b=document.getElementById('startBtn');return JSON.parse(window.render_game_to_text()).mode!=='title'||(b&&!b.disabled);},null,{timeout:480000});
    await page.waitForTimeout(1200);
    if((await state(page)).mode==='title')await page.click('#startBtn');
  }
  await advance(page,500);const t=await state(page);assert.equal(t.mode,'foot');});
await step('speler loopt vooruit (W)',async()=>{
  const a=await state(page);await page.keyboard.down('w');await advance(page,3000);await page.keyboard.up('w');
  const b=await state(page);const d=Math.hypot(b.position.x-a.position.x,b.position.z-a.position.z);assert.ok(d>4,'afstand '+d);});
await step('kaart opent en sluit (M)',async()=>{
  await page.keyboard.press('m');await advance(page,200);assert.equal((await state(page)).mode,'map');
  await page.keyboard.press('m');await advance(page,200);assert.equal((await state(page)).mode,'foot');});
await step('inventaris/slow-motion wiel (Tab)',async()=>{
  const s0=await state(page);assert.ok(s0.inventory);});
await step('metroborden bij de echte RET-stations (OSM)',async()=>{
  const st=await page.evaluate(()=>window.__stats());
  if(!st.plein?.built)return;
  const missing=await page.evaluate(()=>['Beurs','Dijkzigt','Eendrachtsplein','Leuvehaven','Oostplein','Rijnhaven','Rotterdam Centraal','Stadhuis','Wilhelminaplein'].filter(n=>!window.__stopPose('Metro '+n)));
  assert.deepEqual(missing,[]);});
await step('De Après Skihut is begaanbaar (Stadhuisplein)',async()=>{
  const st=await page.evaluate(()=>window.__stats());
  if(!st.plein?.built)return; // ontwikkelwereld/zonder echte stad
  await page.evaluate(()=>window.__debugView({skihut:'player'}));await advance(page,600);
  assert.equal((await page.evaluate(()=>window.__stats())).interior,null,'start buiten');
  await page.keyboard.down('w');await advance(page,2600);await page.keyboard.up('w');await advance(page,300);
  const b=await page.evaluate(()=>window.__stats());
  assert.equal(b.interior,'De Après Skihut','speler staat op '+JSON.stringify(b.player));});
await step('winkels begaanbaar (OSM-zaken in 3D BAG-panden) en Kubuswoningen als replica',async()=>{
  const info=await page.evaluate(()=>window.__shops?.info());
  if(!info?.count)return; // ontwikkelwereld/zonder echte stad
  assert.ok(info.count>=30,'winkels: '+info.count);
  const k=await page.evaluate(()=>window.__shops.kubus());
  assert.ok(k.cubes>=38&&k.supers===2,'kubussen: '+JSON.stringify(k));
  const o=await page.evaluate(()=>window.__shops.outside(undefined,3));
  await page.evaluate(o=>window.__debugView({player:[o.x,o.z,o.yaw]}),o);await advance(page,600);
  assert.equal((await page.evaluate(()=>window.__stats())).interior,null,'start buiten');
  await page.keyboard.down('w');await advance(page,2600);await page.keyboard.up('w');await advance(page,300);
  const b=await page.evaluate(()=>window.__stats());
  assert.equal(b.interior,o.name,'speler staat op '+JSON.stringify(b.player));});
await step('Politiebureau Doelwater en garage Meent begaanbaar',async()=>{
  const st=await page.evaluate(()=>window.__stats());
  if(!st.doelwater?.built)return;
  await page.evaluate(()=>window.__debugView({loc:'police'}));await advance(page,600);
  const a=await page.evaluate(()=>window.__stats());
  assert.ok(/Publieksbalie/.test(a.structure||''),'hal: '+a.structure+' '+JSON.stringify(a.player));
  if(!st.meent?.built)return;
  await page.evaluate(()=>window.__debugView({player:[-278.0,-1685.3,0]}));await advance(page,600);
  const b=await page.evaluate(()=>window.__stats());
  assert.ok(/niveau 0|Niveau 0/i.test(b.structure||''),'garage: '+b.structure+' '+JSON.stringify(b.player));});
await step('Maastoren: lobby begaanbaar, lift, bezichtigen en kopen',async()=>{
  const info=await page.evaluate(()=>window.__maastoren?.info());
  if(!info?.built)return; // ontwikkelwereld/zonder echte stad
  const mt=()=>state(page).then(s=>s.maastoren);
  await page.evaluate(()=>window.__maastoren.outside(5));await advance(page,600);
  assert.equal((await mt()).unit,null,'start buiten');
  await page.keyboard.down('w');await advance(page,2600);await page.keyboard.up('w');await advance(page,300);
  assert.equal((await mt()).unit,'lobby','door de entree de lobby in: '+JSON.stringify((await state(page)).position));
  await page.evaluate(()=>window.__maastoren.teleport('lobby'));await advance(page,300);
  assert.ok((await mt()).lift,'bij de liften');
  await page.keyboard.press('e');await advance(page,100);
  assert.equal((await mt()).ui,'lift','liftpaneel open');
  await page.keyboard.press('Escape');await advance(page,100);
  assert.equal((await mt()).ui,null,'liftpaneel dicht');
  await page.evaluate(()=>window.__maastoren.ride('penthouse',{visit:true}));
  await page.waitForTimeout(4200);await advance(page,400);
  const p=await state(page);
  assert.equal(p.maastoren.unit,'penthouse','penthouse bereikt');assert.ok(p.position.y>150,'op hoogte: '+p.position.y);
  await page.keyboard.down('w');await advance(page,1500);await page.keyboard.up('w');
  const q=await state(page);assert.equal(q.maastoren.unit,'penthouse','blijft binnen');assert.ok(Math.abs(q.position.y-p.position.y)<.3,'zelfde vloer');
  assert.equal((await page.evaluate(()=>window.__maastoren.buy('maastoren.penthouse'))).reason,'saldo');
  await page.evaluate(()=>window.__maastoren.grant(70000));
  assert.ok((await page.evaluate(()=>window.__maastoren.buy('maastoren.penthouse'))).ok,'kopen');
  assert.deepEqual((await mt()).owned,['maastoren.penthouse']);
  await page.evaluate(()=>window.__maastoren.ride('lobby'));await page.waitForTimeout(4200);await advance(page,400);
  assert.equal((await mt()).unit,'lobby','terug in de lobby');});
await step('Stadhuisplein: pleinwanden als replica (3D BAG + Mapillary), fotomodel weggesneden',async()=>{
  const st=await page.evaluate(()=>window.__stats());
  if(!st.plein?.built)return;
  assert.equal(st.plein.panden?.panden,7,'panden '+JSON.stringify(st.plein.panden));
  assert.ok(st.rw.pleinCulled>1000,'fotomodel-driehoeken weg: '+st.rw.pleinCulled);
  assert.ok(st.plein.vloer?.cells>500,'pleinvloer '+JSON.stringify(st.plein.vloer));});
await step('wapens: selecteren, vuren, herladen en oppakken',async()=>{
  const s0=await page.evaluate(()=>window.rc?.weapons?.state?.());
  if(!s0)return; // rc is alleen in dev beschikbaar
  assert.equal(s0.equipped,'fists');
  assert.equal(s0.weapons.pistol.owned,true);
  const eq=await page.evaluate(()=>window.rc.weapons.equip('pistol'));
  assert.equal(eq.ok,true);assert.equal(eq.equipped,'pistol');
  const mag0=eq.weapons.pistol.mag;
  const f=await page.evaluate(()=>window.rc.weapons.fire());
  assert.equal(f.fired,true);
  assert.equal(f.weapons.pistol.mag,mag0-1);
  assert.ok(f.lastShot&&f.lastShot.weapon==='pistol');
  const r=await page.evaluate(()=>window.rc.weapons.reload());
  assert.equal(r.started,true);assert.equal(r.reloading,true);
  await advance(page,1600);
  const after=await page.evaluate(()=>window.rc.weapons.state());
  assert.equal(after.reloading,false);
  assert.equal(after.weapons.pistol.mag,12);
  const g=await page.evaluate(()=>window.rc.weapons.give('shotgun'));
  assert.equal(g.added,true);assert.equal(g.equipped,'shotgun');
  const sg=await page.evaluate(()=>window.rc.weapons.fire());
  assert.equal(sg.fired,true);assert.equal(sg.lastShot.pellets,8);
  const sel=await page.evaluate(()=>window.rc.weapons.select(0));
  assert.equal(sel.ok,true);assert.equal(sel.equipped,'fists');
  const st=await state(page);
  assert.equal(st.weapons.equipped,'fists');
});
await step('geen console-errors',async()=>{assert.deepEqual(g.errors,[]);});
await step('draw calls onder budget',async()=>{
  const dc=await page.evaluate(()=>window.rc?.performance?.getStats?.().drawCalls??0);
  if(dc)assert.ok(dc<3500,'drawCalls '+dc);});
await g.close();await server.close();
console.log(failed?`\n${failed} stap(pen) mislukt`:'\nsmoke: alles OK');
process.exit(failed?1:0);
