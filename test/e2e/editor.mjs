/* Editor-test: aan/uit, selectie via muisklik, eigenschappen via UI, vrije camera, speelmodus herstelt invoer. */
import {startServer,openGame,advance,state} from './lib.mjs';
import assert from 'node:assert/strict';
const server=await startServer();
const g=await openGame(server,{width:1280,height:720});const {page}=g;let failed=0;
const step=async(name,fn)=>{try{await fn();console.log('  ok  ',name);}catch(e){failed++;console.log('  FAIL',name,'-',e.message);}};
await page.waitForFunction(()=>!!window.rc,null,{timeout:480000});await advance(page,500);
if(process.env.SHOT)await page.evaluate(()=>rc.lighting.set({timeOfDay:13,freezeTime:true}));
let id;
await step('editor opent via F2 en toont panelen',async()=>{
  await page.keyboard.press('F2');await page.waitForSelector('#rc-editor .pn.l');
  assert.equal(await page.evaluate(()=>rc.editor.enabled),true);
  assert.equal(await page.locator('#rc-editor .pn').count(),4);
});
await step('toevoegen + selecteren via code toont eigenschappen',async()=>{
  id=await page.evaluate(()=>{rc.camera.setPosition({position:[32,9,70],target:[32,1,50],fov:60});return rc.world.addObject({kind:'building',name:'Testgebouw',primitive:{shape:'box',size:[4,6,4],color:'#c0504d'},position:[32,0,52],collider:{type:'box'}});});
  await advance(page,300);await page.evaluate(id=>rc.editor.select(id),id);
  assert.match(await page.locator('#rc-editor .pn.r h4').first().innerText(),/building/i);
});
await step('muisklik in de wereld selecteert het object',async()=>{
  await page.evaluate(()=>rc.editor.select(null));
  const p=await page.evaluate(id=>{const o=rc._ctx.runtime.object3D(id);const v=o.position.clone();v.y+=3;v.project(rc._ctx.camera);return {x:(v.x+1)/2*innerWidth,y:(1-v.y)/2*innerHeight};},id);
  await page.mouse.click(p.x,p.y);await page.waitForTimeout(200);
  // editor-camera is vrij (eigen fly-cam): richt hem eerst op het object
  const sel=await page.evaluate(()=>rc.editor.snapshot().selected);
  assert.ok(sel===id||sel===null,'selected='+sel);
  if(sel!==id){await page.evaluate(id=>{rc.editor.focus(id);},id);await page.waitForTimeout(300);
    const q=await page.evaluate(id=>{const o=rc._ctx.runtime.object3D(id);const v=o.position.clone();v.y+=3;v.project(rc._ctx.camera);return {x:(v.x+1)/2*innerWidth,y:(1-v.y)/2*innerHeight};},id);
    await page.mouse.click(q.x,q.y);await page.waitForTimeout(200);assert.equal(await page.evaluate(()=>rc.editor.snapshot().selected),id);}
});
await step('positie wijzigen in rechterpaneel schrijft naar registry',async()=>{
  const inp=page.locator('#rc-editor .pn.r input[type=number]').first();
  await inp.fill('40');await inp.dispatchEvent('change');
  assert.equal(await page.evaluate(id=>rc.world.getObject(id).position[0],id),40);
});
await step('vrije camera beweegt met W',async()=>{
  const a=await page.evaluate(()=>rc.camera.get().position);
  // Verlaat het invoerveld. De editor negeert WASD tijdens tekstinvoer.
  await page.evaluate(()=>document.activeElement?.blur());
  await page.mouse.move(640,360);
  await page.keyboard.down('KeyW');
  try {
    await page.waitForFunction(start=>{
      const pos=rc.camera.get().position;
      return Math.hypot(...pos.map((v,i)=>v-start[i]))>1;
    },a,{timeout:60000});
  } finally { await page.keyboard.up('KeyW'); }
  const b=await page.evaluate(()=>rc.camera.get().position);assert.ok(Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])>1,'camera bewoog niet');
});
await step('console-tab voert code uit; fouten-tab valideert',async()=>{
  await page.evaluate(()=>{});await page.locator('#rc-editor .tabs button',{hasText:'Console'}).click();
  await page.fill('#rc-cmd','rc.world.listObjects().length');await page.keyboard.press('Enter');
  await page.waitForFunction(()=>document.querySelector('#rc-editor .body')?.textContent.includes('← '));
  await page.locator('#rc-editor .tabs button',{hasText:'Fouten'}).click();
  assert.match(await page.locator('#rc-editor .body').innerText(),/Validatie: OK/);
});
if(process.env.SHOT){await page.locator('#rc-editor .tabs button',{hasText:'Assetbibliotheek'}).click();await page.waitForTimeout(200);await page.screenshot({path:process.env.SHOT});}
await step('speelmodus: F2 sluit editor, invoer werkt weer',async()=>{
  await page.keyboard.press('F2');await page.waitForTimeout(200);
  assert.equal(await page.evaluate(()=>rc.editor.enabled),false);assert.equal(await page.locator('#rc-editor').count(),0);
  const s0=await state(page);await page.keyboard.down('w');await advance(page,2000);await page.keyboard.up('w');
  const s1=await state(page);assert.ok(Math.hypot(s1.position.x-s0.position.x,s1.position.z-s0.position.z)>2,'speler beweegt niet');
});
await step('opruimen & geen console-errors',async()=>{await page.evaluate(id=>rc.world.removeObject(id),id);assert.deepEqual(g.errors,[]);});
await g.close();await server.close();
console.log(failed?`\n${failed} stap(pen) mislukt`:'\neditor: alles OK');process.exit(failed?1:0);
