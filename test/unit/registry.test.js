import test from 'node:test';
import assert from 'node:assert/strict';
import {WorldRegistry} from '../../src/world/registry.js';
import {AssetRegistry} from '../../src/assets/registry.js';
import {validateAsset} from '../../src/assets/schema.js';

const D={'t':{name:'t',bounds:{x1:-100,z1:-100,x2:100,z2:100}}};
const mk=()=>new WorldRegistry({districts:D,assets:AssetRegistry.fromJSON({assets:[{id:'x.cube',category:'prop',source:{provider:'x'},license:{id:'CC0'},files:{main:'a.glb'},dimensions:{width:1,height:1,depth:1}}]})});

test('permanente id\'s: nooit hergebruikt na verwijderen',()=>{
  const w=mk();const a=w.addObject({kind:'prop',primitive:{shape:'box'}},{district:'t'});
  assert.equal(a.id,'t.prop.1');w.removeObject(a.id);
  const b=w.addObject({kind:'prop',primitive:{shape:'box'}},{district:'t'});
  assert.equal(b.id,'t.prop.2');
});
test('update wijzigt id/district niet en houdt chunk-index bij',()=>{
  const w=mk();const o=w.addObject({kind:'prop',position:[10,0,10],primitive:{shape:'box'}},{district:'t'});
  const k0=o._chunk;w.updateObject(o.id,{id:'hack',district:'zzz',position:[90,0,-90],props:{a:1}});
  assert.equal(o.id,'t.prop.1');assert.equal(o.district,'t');assert.notEqual(o._chunk,k0);
  assert.equal(w.listObjects({chunk:o._chunk}).length,1);assert.equal(w.listObjects({chunk:k0}).length,0);
});
test('validatie vangt onbekend asset, NaN en schaal<=0',()=>{
  const w=mk();
  assert.throws(()=>w.addObject({kind:'prop',asset:'x.nope'},{district:'t'}),/assetregister/);
  assert.throws(()=>w.addObject({kind:'prop',position:[NaN,0,0],primitive:{}},{district:'t'}),/eindige/);
  assert.throws(()=>w.addObject({kind:'prop',scale:0,primitive:{}},{district:'t'}),/scale/);
  w.addObject({kind:'prop',asset:'x.cube',position:[500,0,0]},{district:'t'});
  const v=w.validate();assert.ok(v.ok);assert.ok(v.warnings.some(m=>/buiten districtgrenzen/.test(m)));
});
test('export is deterministisch en roundtript',()=>{
  const w=mk();
  w.addObject({kind:'prop',asset:'x.cube',position:[1.00049,0,2]},{district:'t'});w.addObject({kind:'light',light:{type:'point'},position:[3,5,3],source:'light'},{district:'t'});
  const a=JSON.stringify(w.export('t')),w2=mk();w2.importDistrict(a);
  assert.equal(JSON.stringify(w2.export('t')),a);
  const id=w2.addObject({kind:'prop',asset:'x.cube'},{district:'t'}).id;assert.equal(id,'t.prop.2');
});
test('asset-schema: licentie, afmetingen en budget',()=>{
  const ok={id:'polyhaven.a_b',category:'prop',source:{provider:'polyhaven'},license:{id:'CC0'},files:{main:'x'},dimensions:{width:1,height:2,depth:1},cost:{triangles:100}};
  assert.deepEqual(validateAsset(ok).errors,[]);
  assert.ok(validateAsset({...ok,license:{id:'Proprietary'}}).errors.length);
  assert.ok(validateAsset({...ok,dimensions:undefined}).errors.length);
  assert.ok(validateAsset({...ok,cost:{triangles:999999}}).warnings.length);
  const r=new AssetRegistry([ok]);assert.equal(r.search('polyhaven').length,0+r.search('a_b').length);
});

import {buildGeoLayers,simplifyRing} from '../../src/world/geo-layers.js';
import {createProjection} from '../../src/world/geo-rd.js';
test('geo-layers: deterministisch, permanente id\'s, ringvereenvoudiging',()=>{
  const proj=createProjection({x:1000,y:2000});
  const raw={pand:[{id:'p1',bag:'1',ring:[[1010,2010],[1030,2010],[1030,2030],[1010,2030],[1010,2010]]}],buildings:[{id:'NL.IMBAG.Pand.1',footprint:[[1010,2010],[1030,2010],[1030,2030]],hGround:2,hRoof:22}],
    wegdeel:[{id:'w1',function:'fietspad',ring:[[1000,2000],[1050,2000],[1050,2005],[1000,2005],[1000,2000]]}],vegetatieobject_punt:[{id:'t1',point:[1100,2100]}]};
  const mk=()=>{const r=new WorldRegistry({districts:{d:{name:'d',bounds:{x1:-1e4,z1:-1e4,x2:1e4,z2:1e4}}}});const n=buildGeoLayers(r,'d',raw,proj,{seed:3});return {r,n};};
  const a=mk(),b=mk();
  assert.equal(JSON.stringify(a.r.export('d')),JSON.stringify(b.r.export('d')));
  const bl=a.r.listObjects({tag:'buildings'})[0];assert.match(bl.id,/^d\.geo\.buildings\.\d+_-?\d+$/);
  assert.equal(bl.props.features[0].h,20);assert.equal(bl.props.features[0].hs,'3dbag');
  assert.equal(a.r.listObjects({tag:'roads'})[0].props.features[0].cls,'bike');
  assert.ok(a.r.validate().ok);
  const ring=[];for(let i=0;i<=40;i++)ring.push([i,0]);ring.push([40,10],[0,10],[0,0]);
  assert.ok(simplifyRing(ring).length<=6);
});
