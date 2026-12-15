import test from 'node:test';
import assert from 'node:assert/strict';
import {PerformanceController,detectProfile,PROFILES,effectiveViewScale} from '../../src/engine/performance.js';

const run=(c,fps,sec)=>{const dt=1/fps;for(let t=0;t<sec;t+=dt)c.sample(dt);};
test('detectProfile: software-rendering en mobiel zijn laag',()=>{
  assert.equal(detectProfile({gpu:'ANGLE (Google, SwiftShader)'}),'low');
  assert.equal(detectProfile({mobile:true,cores:4,memoryGB:3}),'low');
  assert.equal(detectProfile({cores:12,memoryGB:16,gpu:'NVIDIA GeForce RTX 3070',width:1920}),'ultra');
});
test('traag: eerst resolutie omlaag, daarna AO/zichtafstand/dichtheid, uiteindelijk lager profiel',()=>{
  const log=[];const c=new PerformanceController({profile:'high',onChange:(s,r)=>log.push(r)});
  run(c,15,40);
  assert.equal(log[0],'resolution');assert.ok(c.state.resolutionScale<1);
  assert.ok(log.includes('ao-off'));assert.ok(log.includes('view-distance'));
  run(c,10,200);assert.ok(['low','medium'].includes(c.profileName),c.profileName);
});
test('snel: herstelt kwaliteit stapsgewijs, maar niet boven profiel',()=>{
  const c=new PerformanceController({profile:'high'});run(c,20,15);const low=c.state.resolutionScale;assert.ok(low<1);
  run(c,120,120);assert.equal(c.state.resolutionScale,1);assert.ok(c.state.pedLimit<=PROFILES.high.pedLimit);
});
test('stabiel op doel-fps: geen wijzigingen; pauzes (dt>1) worden genegeerd',()=>{
  const c=new PerformanceController({profile:'high'});let n=0;c.onChange=()=>n++;run(c,60,30);c.sample(5);run(c,60,5);assert.equal(n,0);
});
test('mobiel doel 30 fps: 33 ms-frames zijn goed',()=>{
  const c=new PerformanceController({profile:'low',targetFps:30});let n=0;c.onChange=()=>n++;run(c,30,30);assert.equal(n,0);
});
test('effectiveViewScale: idempotent (niet cumulatief) en schaalt met profiel en regelaar',()=>{
  const c=new PerformanceController({profile:'high'});
  assert.equal(effectiveViewScale(c.state),1);
  const degraded={...c.state,viewScale:.8};
  assert.equal(effectiveViewScale(degraded),.8);
  assert.equal(effectiveViewScale(degraded),effectiveViewScale(degraded),'herhaald toepassen mag de schaal niet veranderen');
  assert.ok(Math.abs(effectiveViewScale({...c.state,viewDistance:170})-170/330)<1e-9);
  assert.equal(effectiveViewScale({viewDistance:100,viewScale:.1}),.25);
});
