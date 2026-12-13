#!/usr/bin/env node
/* Visuele keuring van alle voertuigassets vanuit vier hoeken, plus een actiefoto
 * met open deuren/motorkap/klep en verlichting. Gebruikt de WebGL-canvas
 * (toDataURL) in plaats van page.screenshot: SwiftShader + de dichte stad
 * laat de screenshot-API soms time-outen, terwijl de framebuffer wel werkt.
 *
 *   node scripts/vehicle-qa.mjs [--models vw_golf,volvo_v60] [--out test/visual/vehicle-current]
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {startServer,openGame,advance,ROOT} from '../test/e2e/lib.mjs';

const args=process.argv.slice(2);
const only=args.includes('--models')?args[args.indexOf('--models')+1].split(','):null;
const limit=args.includes('--limit')?+args[args.indexOf('--limit')+1]:12;
const outDir=path.join(ROOT,args.includes('--out')?args[args.indexOf('--out')+1]:'test/visual/vehicle-current');
fs.mkdirSync(outDir,{recursive:true});

const server=await startServer();
const g=await openGame(server,{width:480,height:360,query:'autostart=1&ao=0&gfx=high&adaptive=0'});
const report={generated:new Date().toISOString(),models:[],ok:true};
try{
  await g.page.waitForFunction(()=>!!window.rc,null,{timeout:120000});
  await advance(g.page,700);
  const models=(await g.page.evaluate(()=>rc.vehicles.list())).filter(m=>m.loaded&&(!only||only.includes(m.id))).slice(0,only?undefined:limit);
  if(!models.length)throw new Error('geen geladen voertuigmodellen');
  for(const m of models){
    const shots=await g.page.evaluate(async (modelId)=>{
      const T=rc._ctx.THREE,scene=rc._ctx.scene,renderer=rc._ctx.renderer;
      const created=rc.vehicles.spawn(modelId,{x:6000+Math.random()*100,z:6000,driver:'parked',color:0x2b4d78});
      let root=null;scene.traverse(o=>{if(!root&&o.name==='vehicle'&&o.userData.vehicleModel?.id===modelId&&Math.abs(o.position.x-created.position[0])<.1)root=o;});
      const lod=root.children.find(c=>c.name==='lod0');lod.visible=true;
      const info=rc.vehicles.modelInfo(modelId)||{};
      const L=info.body?.L||4.5,H=info.body?.H||1.5;
      const render=(yaw,open=false)=>{
        const s=new T.Scene();s.background=new T.Color(0x6d7884);s.environment=scene.environment;
        const clone=lod.clone(true);clone.visible=true;clone.traverse(o=>{if(o.isMesh){o.visible=true;o.frustumCulled=false;}});
        clone.position.set(0,0,0);clone.rotation.y=yaw;
        if(open){
          for(const n of ['door_FL','door_FR','door_RL','door_RR']){const o=clone.getObjectByName(n);if(o)o.rotation.y=(n.endsWith('L')?1:-1)*1.0;}
          const h=clone.getObjectByName('hood');if(h)h.rotation.x=-.8;
          const t=clone.getObjectByName('trunk');if(t)t.rotation.x=.9;
        }
        s.add(clone);
        s.add(new T.HemisphereLight(0xdfe8f2,0x4a443c,1.35));
        const sun=new T.DirectionalLight(0xfff1de,3.1);sun.position.set(-4,8,6);s.add(sun);
        const cam=new T.PerspectiveCamera(36,480/360,.1,100);
        const d=Math.max(6,L*1.55);cam.position.set(d*.75,H*1.5,d*.75);cam.lookAt(0,H*.48,0);
        renderer.setSize(480,360,false);renderer.setViewport(0,0,480,360);
        const t0=performance.now();renderer.render(s,cam);
        return {url:renderer.domElement.toDataURL('image/png'),ms:+(performance.now()-t0).toFixed(1)};
      };
      const out={front:render(0),rear:render(Math.PI),side:render(Math.PI*.5),threequarter:render(Math.PI*.75)};
      if(modelId==='vw_golf')out.open=render(Math.PI*.78,true);
      return {shots:out,state:rc.vehicles.state(created.id),pipeline:rc.vehicles.pipeline()};
    },m.id);
    const files={};
    const buffers=[];
    for(const [angle,shot] of Object.entries(shots.shots)){
      const file=path.join(outDir,`${m.id}-${angle}.png`);
      const buf=Buffer.from(shot.url.split(',')[1],'base64');fs.writeFileSync(file,buf);files[angle]=file;buffers.push({angle,buf,ms:shot.ms});
    }
    // contactvel: vier aanzichten naast elkaar
    const tiles=await Promise.all(['front','rear','side','threequarter'].map(async a=>({input:path.join(outDir,`${m.id}-${a}.png`)})));
    try{await sharp({create:{width:960,height:720,channels:3,background:{r:30,g:36,b:44}}}).composite(tiles.map((t,i)=>({...t,left:(i%2)*480,top:Math.floor(i/2)*360}))).png().toFile(path.join(outDir,`${m.id}-contact.png`));}catch(e){}
    report.models.push({id:m.id,name:m.name,state:{lod:shots.state.lod,wheels:shots.state.wheels,plate:shots.state.plate,damage:shots.state.controls?.damage},renderMs:Object.fromEntries(buffers.map(b=>[b.angle,b.ms])),files});
    console.log(`${m.id.padEnd(22)} ${shots.state.plate}  ${Object.values(shots.shots).map(s=>s.ms+'ms').join('  ')}`);
  }
  report.pipeline=await g.page.evaluate(()=>rc.vehicles.pipeline());
  report.consoleErrors=g.errors;
}catch(e){report.ok=false;report.error=e.message;console.error(e);}
finally{await g.close();await server.close();}
fs.writeFileSync(path.join(outDir,'report.json'),JSON.stringify(report,null,2));
console.log(report.ok?`\nvisuele voertuig-QA: ${report.models.length} modellen in ${outDir}`:'\nvisuele voertuig-QA MISLUKT');
process.exit(report.ok?0:1);
