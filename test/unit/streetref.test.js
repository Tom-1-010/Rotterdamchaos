import test from 'node:test';
import assert from 'node:assert/strict';
import {legacyToWgs,wgsToLegacy,wgsToDev,devToWgs,haversine,compassFromLocal,angDiff} from '../../src/streetref/frames.js';
import {normalizeLicense,canUseAsTexture,dedupe,validateImageRecord,scoreImage,imageId} from '../../src/streetref/schema.js';
import {sampleRoadGraph,coverage} from '../../src/streetref/refpoints.js';
import {rayPolygon,visibleBuildings,buildingsFromObjects} from '../../src/streetref/match.js';
import {analyzeImage,deltaEHex,MAX_CV_CONF} from '../../src/streetref/vision.js';
import {facadeConsensus,generateProposals,applyProposals,revertFeature} from '../../src/streetref/analysis.js';
import {JobQueue} from '../../src/streetref/queue.js';
import {parseCommonsPage,parseMapillary,parseKartaView,parsePanoramax} from '../../scripts/lib/streetref/sources.mjs';
import {parseLlmJson,openrouterDescribe} from '../../scripts/lib/streetref/analyze.mjs';
import {defaultFacadeColors} from '../../src/world/facade-palette.js';
import {mulberry32} from '../../src/engine/random.js';

test('frames: legacy<->WGS84 roundtrip en dev-projectie consistent',()=>{
  const w=legacyToWgs(123.4,-567.8),b=wgsToLegacy(w.lat,w.lon);
  assert.ok(Math.abs(b.x-123.4)<0.01&&Math.abs(b.z+567.8)<0.01);
  const d=wgsToDev(w.lat,w.lon),w2=devToWgs(d.x,d.z);assert.ok(haversine(w,w2)<0.05);
  assert.equal(Math.round(compassFromLocal(0,-1)),0);assert.equal(Math.round(compassFromLocal(1,0)),90);assert.equal(angDiff(350,10),-20);
});
test('licenties: CC-BY-SA ok, onbekend geweigerd, nooit tekstuur behalve CC0/PD',()=>{
  assert.equal(normalizeLicense('CC BY-SA 4.0').id,'CC-BY-SA');assert.equal(normalizeLicense('CC BY 2.0').id,'CC-BY');
  assert.equal(normalizeLicense('Public domain').id,'CC0/PD');assert.equal(normalizeLicense('All rights reserved').ok,false);assert.equal(normalizeLicense('').ok,false);
  assert.equal(canUseAsTexture('CC BY-SA 4.0'),false);assert.equal(canUseAsTexture('CC0'),true);
});
test('dedupe op bron-id en op identieke opname via mirror',()=>{
  const a={source:'commons',sourceId:'1',lat:51.9,lon:4.48,date:'2020-01-01',heading:90},b={...a},c={...a,source:'mapillary',sourceId:'x'},d={...a,sourceId:'2',lat:51.91};
  assert.equal(dedupe([a,b,c,d]).length,2);
});
test('imagerecord-validatie vangt ontbrekende velden en slechte licentie',()=>{
  const ok={id:imageId('commons','1'),source:'commons',lat:51.9,lon:4.48,date:'2020-01-01',url:'u',license:'CC BY 4.0',author:'a',width:100,height:100,analysis:'pending'};
  assert.deepEqual(validateImageRecord(ok),[]);assert.ok(validateImageRecord({...ok,license:'proprietary'}).length);assert.ok(validateImageRecord({...ok,lat:10}).length);
  assert.ok(scoreImage({...ok,width:4000,height:3000,pano:true},Date.parse('2021-01-01'))>scoreImage({...ok,date:'2005-01-01'},Date.parse('2021-01-01')));
});
const NODES=[[0,0,0,1,[1],'A'],[100,0,0,1,[0,2],'B'],[100,100,0,1,[1],'B']];
test('referentiepunten: 10-20 m tussenruimte langs de weg, geen duplicaten op kruisingen',()=>{
  const p=sampleRoadGraph(NODES,{spacing:15});assert.ok(p.length>=12&&p.length<=16,String(p.length));assert.ok(p.some(x=>x.street==='A')&&p.some(x=>x.street==='B'));
  for(let i=0;i<p.length;i++)for(let j=i+1;j<p.length;j++)assert.ok(Math.hypot(p[i].x-p[j].x,p[i].z-p[j].z)>=8,'te dicht');
  assert.throws(()=>sampleRoadGraph(NODES,{spacing:5}));assert.equal(sampleRoadGraph(NODES,{spacing:15,street:'B'}).every(x=>x.street==='B'),true);
  assert.deepEqual(sampleRoadGraph(NODES,{spacing:15}),sampleRoadGraph(NODES,{spacing:15}));
});
test('beelddekking per straat',()=>{
  const p=sampleRoadGraph(NODES,{spacing:15}),c=coverage(p,[{x:50,z:0,heading:10},{x:52,z:1,heading:100}],{radius:30});
  assert.ok(c.covered>0&&c.covered<p.length);assert.ok(c.perStreet.A.covered>0);assert.equal(c.perStreet.B.covered,0);
});
const SQ=[[40,-30],[60,-30],[60,-10],[40,-10]];
test('ray/gebouw: camera binnen de voetafdruk geeft geen treffer (GPS-afwijking)',()=>{assert.equal(rayPolygon(50,-20,0,SQ),null);});
test('ray/gebouw: camera kijkt naar noord naar een blok',()=>{
  assert.ok(Math.abs(rayPolygon(50,0,0,SQ)-10)<1e-6);assert.equal(rayPolygon(50,0,180,SQ),null);
  const vis=visibleBuildings({x:50,z:50,heading:0},[{id:'b',ring:SQ,cx:50,cz:-20,featureId:'b',objectId:'o'}],{hfov:60,maxDist:100});
  assert.equal(vis.length,1);assert.ok(vis[0].share>0.2&&vis[0].share<0.8);
});
function fakeImage(w=120,h=80){const d=new Uint8Array(w*h*3);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*3;let c;
  if(y<h*0.25)c=[170,200,235];else if(y>h*0.8)c=[110,110,115];else c=(x%20<5&&y%24<10)?[40,45,55]:[150,70,50];d[i]=c[0];d[i+1]=c[1];d[i+2]=c[2];}return {data:d,width:w,height:h,channels:3};}
test('vision: baksteenrode gevel wordt herkend, lucht/weg apart, vertrouwen begrensd',()=>{
  const a=analyzeImage(fakeImage());assert.ok(deltaEHex(a.facade.hex,'#964632')<14,a.facade.hex);assert.ok(a.facade.confidence<=MAX_CV_CONF);
  assert.ok(a.regions.sky>0.5&&a.regions.road>0.5);assert.ok(a.openings.share>0.02);
});
test('consensus: overeenstemming verhoogt vertrouwen, tegenspraak verlaagt',()=>{
  const one=facadeConsensus([{hex:'#964632',confidence:0.5,imageId:'a'}]),two=facadeConsensus([{hex:'#964632',confidence:0.5,imageId:'a'},{hex:'#9a4a34',confidence:0.5,imageId:'b'}]);
  const conf=facadeConsensus([{hex:'#964632',confidence:0.5,imageId:'a'},{hex:'#3060a0',confidence:0.5,imageId:'b'}]);
  assert.ok(two.confidence>one.confidence&&two.n===2);assert.ok(conf.conflicts===1&&conf.confidence<two.confidence);
});
const world=()=>({id:'d.b',kind:'building',position:[0,0,0],props:{seed:5,features:[{id:'f1',ring:SQ,h:12},{id:'f2',ring:SQ,h:50}]}});
test('consensus: beelden uit dezelfde opnamerit tellen als één onafhankelijke bron',()=>{
  const same=[1,2,3,4,5].map(i=>({hex:'#964632',confidence:0.5,imageId:'i'+i,group:'a|2024'}));
  const c=facadeConsensus(same);assert.equal(c.n,1);assert.equal(c.images,5);assert.ok(c.confidence<0.7);
  const two=facadeConsensus([...same,{hex:'#984834',confidence:0.5,imageId:'x',group:'b|2020'}]);assert.equal(two.n,2);assert.ok(two.confidence>c.confidence);
});
test('voorstellen: zeker vs onzeker, toepassen, determinisme en terugdraaien',()=>{
  const o=world(),obs=new Map([['f1',[{hex:'#2a4f9a',confidence:0.55,imageId:'a'},{hex:'#2c509c',confidence:0.5,imageId:'b'}]],['f2',[{hex:'#c8a020',confidence:0.7,imageId:'c'}]]]);
  const p=generateProposals({objects:[o],analysesByBuilding:obs});assert.equal(p.length,2);
  const p1=p.find(x=>x.featureId==='f1'),p2=p.find(x=>x.featureId==='f2');assert.equal(p1.uncertain,false);assert.equal(p2.uncertain,true);
  assert.equal(p1.before,defaultFacadeColors(o.props.features,mulberry32(5))[0]);
  const r=applyProposals([o],p,{mode:'auto'});assert.deepEqual(r.applied,[p1.id]);assert.equal(o.props.features[0].fc,p1.after);assert.equal(o.props.features[0].fcs.u,0);assert.equal(o.props.features[1].fc,undefined);
  applyProposals([o],p,{mode:'all'});assert.equal(o.props.features[1].fcs.u,1,'onzekere reconstructie gemarkeerd');
  revertFeature(o.props.features[0]);assert.equal(o.props.features[0].fc,undefined);
});
test('wachtrij: backoff, hervatten van onderbroken jobs, maximum pogingen',()=>{
  const q=new JobQueue().add('a',{}).add('b',{});let it=q.next(0);q.start(it);
  const q2=new JobQueue(JSON.parse(JSON.stringify(q.toJSON())));assert.equal(q2.next(0).key,'a','running-job wordt hervat');
  q.fail(it,new Error('429'),{retryAfterMs:5000,now:0});assert.equal(q.items.a.status,'retry');assert.ok(q.items.a.notBefore>=5000);assert.equal(q.next(100).key,'b');
  for(let i=0;i<6;i++){q.start(it);q.fail(it,new Error('x'),{now:0});}assert.equal(q.items.a.status,'failed');
});
test('bronparsers (fixtures volgens gedocumenteerd schema)',()=>{
  const c=parseCommonsPage({pageid:7,title:'File:X.jpg',coordinates:[{lat:51.9,lon:4.48}],imageinfo:[{mime:'image/jpeg',url:'u',thumburl:'t',descriptionurl:'d',width:4000,height:3000,timestamp:'2020-05-01T00:00:00Z',
    extmetadata:{LicenseShortName:{value:'CC BY-SA 4.0'},Artist:{value:'<a href="x">Jan &amp; Piet</a>'},DateTimeOriginal:{value:'2019-07-02 10:00:00'}},metadata:[{name:'GPSImgDirection',value:'2700/10'}]}]});
  assert.equal(c.author,'Jan & Piet');assert.equal(c.heading,270);assert.equal(c.date,'2019-07-02');assert.equal(c.license,'CC BY-SA 4.0');
  assert.equal(parseCommonsPage({pageid:1,imageinfo:[{mime:'image/svg+xml'}]}),null);
  const m=parseMapillary({id:'1',geometry:{coordinates:[4.48,51.9]},compass_angle:370,captured_at:1600000000000,is_pano:true,thumb_2048_url:'x',creator:{username:'u'}});assert.equal(m.heading,10);assert.equal(m.license,'CC-BY-SA 4.0');assert.equal(m.pano,true);
  const k=parseKartaView({id:5,lat:'51.9',lng:'4.48',heading:'91',imageProcUrl:'p',shotDate:'2021-01-02 00:00:00',sequenceId:3,sequenceIndex:4});assert.equal(k.heading,91);assert.equal(k.date,'2021-01-02');
  const p=parsePanoramax({id:'z',geometry:{coordinates:[4.48,51.9]},properties:{datetime:'2022-03-04T10:00:00Z','view:azimuth':45,license:'CC-BY-SA-4.0','geovisio:producer':'ik'},assets:{hd:{href:'h'},sd:{href:'s'}}});assert.equal(p.heading,45);assert.equal(p.author,'ik');
});
test('OpenRouter: JSON-parse met begrenzing, betaald model geblokkeerd zonder toestemming, sleutel vereist',async()=>{
  const j=parseLlmJson('tekst {"buildings":[{"facadeColorHex":"rood","confidence":2}]} einde');assert.equal(j.buildings[0].facadeColorHex,undefined);assert.equal(j.buildings[0].confidence,0.85);
  await assert.rejects(()=>openrouterDescribe({id:'x'},{}),/OPENROUTER_API_KEY/);
  process.env.OPENROUTER_API_KEY='test';await assert.rejects(()=>openrouterDescribe({id:'x'},{complex:true}),/niet gratis/);delete process.env.OPENROUTER_API_KEY;
});
test('buildingsFromObjects zet ringen om naar wereldcoördinaten',()=>{const b=buildingsFromObjects([{...world(),position:[100,0,200]}]);assert.equal(b[0].ring[0][0],140);assert.equal(b.length,2);});
import {predictSkyline,observeSkyline,estimateYaw,accept,columnRanges} from '../../src/streetref/pano.js';
test('panorama: yaw-schatting uit skyline vindt de ingebouwde rotatie terug',()=>{
  const B=[{ring:[[-20,-60],[20,-60],[20,-40],[-20,-40]],h:60,cx:0,cz:-50},{ring:[[50,-10],[70,-10],[70,10],[50,10]],h:25,cx:60,cz:0},{ring:[[-80,30],[-40,30],[-40,45],[-80,45]],h:40,cx:-60,cz:37}];
  const cam={x:0,z:0},pred=predictSkyline(cam,B,{camH:2});assert.ok(pred[0]>40,'noordelijk blok hoog');assert.ok(pred[180]<1);
  // synthetisch equirect-beeld met bekende rotatie: kolom k toont kompas (k - rot)
  const W=720,H=360,rot=137,d=new Uint8Array(W*H*3);
  for(let x=0;x<W;x++){const az=(((x/W*360-rot)%360)+360)%360,e=pred[Math.floor(az)],skyRow=Math.round((90-e)/180*H);
    for(let y=0;y<H;y++){const i=(y*W+x)*3,c=y<skyRow?[200,215,235]:[90,80,75];d[i]=c[0];d[i+1]=c[1];d[i+2]=c[2];}}
  const obs=observeSkyline({data:d,width:W,height:H,channels:3}),est=estimateYaw(obs,pred);
  assert.ok(accept(est),JSON.stringify(est));assert.ok(Math.abs(est.shift-rot)<=2,JSON.stringify(est));
  const r=columnRanges(350,10,20);assert.ok(r.length===1&&Math.abs(r[0][0]-(10/360))<1e-9||r.length===2);
});
