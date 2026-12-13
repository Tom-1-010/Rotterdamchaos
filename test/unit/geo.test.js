import test from 'node:test';
import assert from 'node:assert/strict';
import {wgs84ToRD,rdToWgs84,createProjection} from '../../src/world/geo-rd.js';
import {chunkKey,chunksInRadius,ChunkStreamer} from '../../src/world/chunks.js';
import {rngFor,hashString} from '../../src/engine/random.js';

test('RD-referentiepunt Onze Lieve Vrouwetoren Amersfoort',()=>{
  const r=wgs84ToRD(52.15517440,5.38720621);
  assert.ok(Math.abs(r.x-155000)<0.01&&Math.abs(r.y-463000)<0.01);
});
test('RD <-> WGS84 roundtrip < 5 cm in Rotterdam',()=>{
  const r=wgs84ToRD(51.9097,4.4872),b=rdToWgs84(r.x,r.y);
  assert.ok(Math.abs(b.lat-51.9097)<1e-6&&Math.abs(b.lon-4.4872)<1e-6,JSON.stringify(b));
  assert.ok(r.x>90000&&r.x<95000&&r.y>435000&&r.y<440000,'Rotterdam ligt rond RD 92000,437000: '+JSON.stringify(r));
});
test('lokale projectie: oost = +x, noord = -z, meterschaal',()=>{
  const p=createProjection(wgs84ToRD(51.9097,4.4872));
  const e=p.wgs84ToLocal(51.9097,4.4872+0.001),n=p.wgs84ToLocal(51.9097+0.001,4.4872);
  assert.ok(e.x>60&&e.x<80&&Math.abs(e.z)<1);   // 0,001° lon ≈ 68,6 m op 51,9°N
  assert.ok(n.z<-100&&n.z>-120);                // 0,001° lat ≈ 111 m
});
test('chunks: sleutel, straal en hysterese',()=>{
  assert.equal(chunkKey(0,0),'0,0');assert.equal(chunkKey(-0.1,127.9),'-1,0');
  assert.equal(chunksInRadius(10,10,5).length,1);
  const s=new ChunkStreamer({size:100,loadRadius:150,unloadRadius:260});
  const a=s.update(0,0);assert.ok(a.load.length>4&&a.unload.length===0);
  const b=s.update(120,0);assert.equal(b.unload.length,0,'binnen hysterese niets ontladen');
  const c=s.update(600,0);assert.ok(c.unload.length>0&&c.load.length>0);
});
test('rng is deterministisch per sleutel en onafhankelijk',()=>{
  const a=rngFor(1,'x'),b=rngFor(1,'x'),c=rngFor(1,'y');
  const sa=[a.next(),a.next(),a.next()],sb=[b.next(),b.next(),b.next()];
  assert.deepEqual(sa,sb);assert.notEqual(sa[0],c.next());
  assert.equal(hashString('rotterdam'),hashString('rotterdam'));
});

test('RD-projectie komt overeen met PDOK Locatieserver (Erasmusbrug) binnen 1 m',()=>{
  // referentie: api.pdok.nl locatieserver, "Erasmusbrug, Rotterdam"
  const r=wgs84ToRD(51.90962695,4.48558532);
  assert.ok(Math.hypot(r.x-92960.462,r.y-436065.764)<1);
});
