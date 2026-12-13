import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pointGrid,signalNodes,nodeSpeedMS,stopsAlongPath,linesOnRoute,terminus,waterLine, nearestSegmentDir} from '../../src/world/osm-data.js';

const osm=JSON.parse(fs.readFileSync('public/world/osm.json','utf8'));
const roads=JSON.parse(fs.readFileSync('public/world/roads.json','utf8')).nodes;

test('osm.json: hoort bij roads.json en bevat echte Rotterdamse data',()=>{
  assert.equal(osm.roadsCount,roads.length);
  assert.equal(osm.nodeSpeed.length,roads.length);
  assert.ok(osm.nodeSpeed.filter(v=>v>0).length>roads.length*.7,'maxspeed voor de meeste knopen');
  for(const v of osm.nodeSpeed)assert.ok([0,5,10,15,20,30,50,60,70,80].includes(v),`onverwachte snelheid ${v}`);
  const names=new Set(osm.tramStops.map(s=>s[2]));
  for(const n of ['Beurs','Leuvehaven','Wilhelminaplein','Eendrachtsplein','Centraal Station'])assert.ok(names.has(n),n);
  assert.ok(osm.signals.length>200);
  assert.ok(osm.ferries.some(f=>/Hotel New York/.test(f.name)));
  assert.ok(osm.pois.length>300);
  assert.ok(/ODbL/.test(osm.source));
});

test('pointGrid.nearest vindt het dichtstbijzijnde punt binnen de straal',()=>{
  const g=pointGrid([[0,0],[10,0],[100,100]],25);
  assert.equal(g.nearest(8,1,5),1);
  assert.equal(g.nearest(50,50,5),-1);
  assert.equal(g.nearest(90,95,20),2);
});

test('signalNodes: alleen kruispunten bij een echt verkeerslicht, één knoop per kruising',()=>{
  // plus-kruising rond (0,0) met een dubbele knoop op 4 m, en een losse T-kruising op (200,0) zonder licht
  const R=[
    [0,0,0,1,[1,2,3,4],'A'],[4,0,0,1,[0,5],'A'],[0,30,0,1,[0],'B'],[0,-30,0,1,[0],'B'],[-30,0,0,1,[0],'A'],[40,0,0,1,[1,6],'A'],
    [200,0,0,1,[7,8,5],'C'],[200,30,0,1,[6],'C'],[230,0,0,1,[6],'C'],
  ];
  const s=signalNodes(R,[[2,3]]);
  assert.deepEqual([...s],[0]);
  assert.equal(signalNodes(R,[]).size,0);
  // echte data: aantal geregelde kruispunten ligt in een plausibele band
  const real=signalNodes(roads,osm.signals);
  assert.ok(real.size>60&&real.size<osm.signals.length,`${real.size}`);
});

test('nodeSpeedMS valt terug op null bij ontbrekende of verouderde data',()=>{
  assert.equal(nodeSpeedMS(null,10,0),null);
  assert.equal(nodeSpeedMS({nodeSpeed:[50],roadsCount:2},1,0),null);
  assert.ok(Math.abs(nodeSpeedMS({nodeSpeed:[36],roadsCount:1},1,0)-10)<1e-9);
  assert.equal(nodeSpeedMS({nodeSpeed:[0],roadsCount:1},1,0),null);
});

test('stopsAlongPath, linesOnRoute en terminus',()=>{
  const n=400,p=new Float32Array(n*3);
  for(let i=0;i<n;i++){p[i*3]=i;p[i*3+2]=0;}
  const stops=[[50,3,'Beurs','21;24',''],[52,-3,'Beurs','21',''],[300,2,'Leuvehaven','23;24',''],[200,40,'Ver weg','',''] ];
  const hits=stopsAlongPath({p,n},stops);
  assert.deepEqual(hits.map(h=>h.name),['Beurs','Leuvehaven']);
  assert.ok(Math.abs(hits[0].i-51)<=3);
  assert.deepEqual(linesOnRoute(hits),['24','21','23']);
  assert.equal(terminus(hits,1),'Leuvehaven');
  assert.equal(terminus(hits,-1),'Beurs');
  assert.equal(terminus([],1),null);
});

test('waterLine controleert of een vaarlijn over water blijft',()=>{
  const water=(x)=>x<100;
  assert.equal(waterLine(0,0,90,0,water),true);
  assert.equal(waterLine(0,0,150,0,water),false);
});

test('nearestSegmentDir: richting van het dichtstbijzijnde wegsegment', () => {
  // L-vormige weg: (0,0)-(20,0)-(20,20)
  const roads = [[0, 0, 0, 0, [1]], [20, 0, 0, 0, [2]], [20, 20, 0, 0, []]];
  const und = roads.map(() => new Set());
  roads.forEach((n, i) => n[4].forEach(j => { und[i].add(j); und[j].add(i); }));
  const a = nearestSegmentDir(roads, und, [0, 1, 2], 8, 1.5);
  assert.ok(a && Math.abs(Math.abs(a.ux) - 1) < 1e-9 && Math.abs(a.uz) < 1e-9);
  assert.ok(Math.abs(a.d - 1.5) < 1e-9);
  const b = nearestSegmentDir(roads, und, [0, 1, 2], 19, 12);
  assert.ok(b && Math.abs(Math.abs(b.uz) - 1) < 1e-9);
  assert.equal(nearestSegmentDir(roads, und, [0, 1, 2], 50, 50, 10), null);
});
