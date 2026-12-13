import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {prepareZones,inZones,cullGeometry} from '../../src/world/emc-data.js';
import {STYLES} from '../../src/world/facade.js';
import {WorldRegistry} from '../../src/world/registry.js';

const emc=JSON.parse(fs.readFileSync('public/world/emc/emc.json','utf8'));
const world=JSON.parse(fs.readFileSync('config/worlds/legacy/legacy-all.json','utf8'));

test('emc.json: elk gebouw heeft gevels, een dak of hellende vlakken en een bekende stijl',()=>{
  assert.ok(emc.buildings.length>=20);
  for(const b of emc.buildings){assert.ok(b.walls.length>0,b.id);assert.ok(STYLES[b.style],`stijl ${b.style}`);assert.ok(b.roof.i.length>0||b.slopes.length>0,b.id);assert.ok(b.roofY>b.baseY,b.id);}
});
test('emc.json: gevelnormalen wijzen (vrijwel altijd) uit het gebouw weg',()=>{
  let ok=0,bad=0;
  const pip=(pt,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const [xi,yi]=r[i],[xj,yj]=r[j];if((yi>pt[1])!==(yj>pt[1])&&pt[0]<(xj-xi)*(pt[1]-yi)/(yj-yi)+xi)c=!c;}return c;};
  for(const b of emc.buildings){const z=emc.zones.find(q=>q.id===b.id).ring;for(const w of b.walls){const r=w.r[0],cx=r.reduce((a,p)=>a+p[0],0)/r.length+b.center[0],cz=r.reduce((a,p)=>a+p[2],0)/r.length+b.center[1];
    const out=pip([cx+w.n[0]*.6,cz+w.n[1]*.6],z),inn=pip([cx-w.n[0]*.6,cz-w.n[1]*.6],z);if(!out&&inn)ok++;else if(out&&!inn)bad++;}}
  assert.ok(ok/(ok+bad)>.95,`uitwaarts ${ok}, omgekeerd ${bad}`);
});
test('wereldbestand: elk emc.building-object verwijst naar een bestaand pand, id\'s uniek en permanent genoteerd',()=>{
  const ids=new Set(),shorts=new Set(emc.buildings.map(b=>b.short));
  for(const o of world.objects){assert.ok(!ids.has(o.id));ids.add(o.id);if(o.proc==='emc.building')assert.ok(shorts.has(o.props.pand),o.props.pand);}
  assert.equal(world.objects.filter(o=>o.proc==='emc.building').length,emc.buildings.length);
  const reg=new WorldRegistry({districts:{'legacy-all':{bounds:{x1:-1600,z1:-1850,x2:1100,z2:900}}}});reg.importDistrict(world);
  const v=reg.validate();assert.deepEqual(v.errors.filter(e=>/emc|legacy-all/.test(e)),[]);
});
test('zones: punt binnen voetafdruk en marge worden gesneden, daarbuiten niet',()=>{
  const z=prepareZones([{ring:[[0,0],[10,0],[10,10],[0,10]]}],.9);
  assert.ok(inZones(5,5,z));assert.ok(inZones(10.5,5,z));assert.ok(!inZones(11.2,5,z));
});
test('cullGeometry verwijdert driehoeken in de zone en behoudt materiaalgroepen',()=>{
  const g=new THREE.BufferGeometry();
  // twee driehoeken: één binnen (zwaartepunt 2,2), één ver buiten (50,50)
  g.setAttribute('position',new THREE.Float32BufferAttribute([1,0,1, 3,0,1, 2,0,4, 50,0,50, 52,0,50, 51,0,53],3));
  g.setIndex([0,1,2,3,4,5]);g.addGroup(0,3,0);g.addGroup(3,3,1);
  const removed=cullGeometry(g,prepareZones([{ring:[[0,0],[10,0],[10,10],[0,10]]}]));
  assert.equal(removed,1);assert.equal(g.index.count,3);assert.equal(g.groups.length,1);assert.equal(g.groups[0].materialIndex,1);
});
test('cullGeometry zonder treffers verandert niets',()=>{
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([50,0,50,52,0,50,51,0,53],3));
  assert.equal(cullGeometry(g,prepareZones([{ring:[[0,0],[10,0],[10,10],[0,10]]}])),0);
});
