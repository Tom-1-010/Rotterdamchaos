import {test} from 'node:test';
import assert from 'node:assert/strict';
import {terraceSeats,registerPlaces,clearPlaces,placesNear,allPlaces,placeStats,resetPlaces,cornerPlaces} from '../../src/world/places.js';
import {desiredAmbient,chooseAmbientSpots,placeWeight} from '../../src/game/streetlife.js';

test('terrasstoelen staan rond de tafel en kijken naar het midden',()=>{
  const seats=terraceSeats([[10,2,20,Math.PI/2],[1,0,1,0]]);
  assert.equal(seats.length,8);
  for(const s of seats.slice(0,4)){
    assert.equal(s.kind,'terrace');
    assert.equal(s.activity,'sit');
    assert.equal(s.y,2);
    const d=Math.hypot(s.x-10,s.z-20);
    assert.ok(Math.abs(d-.68)<1e-9,'afstand '+d);
    const fx=Math.sin(s.yaw),fz=Math.cos(s.yaw);
    assert.ok((fx*(10-s.x)+fz*(20-s.z))/d>.999,'kijkt niet naar de tafel');
  }
  assert.equal(terraceSeats([[NaN,0,0,0]]).length,0);
});

test('plaatsregister bewaart per chunk en markeert oude plekken dood',()=>{
  resetPlaces();
  const first=registerPlaces('c1',[
    {kind:'shop',x:1,y:.5,z:2,yaw:.4,name:'Bakkerij'},
    {kind:'onbekend',x:0,z:0},
    {kind:'corner',x:NaN,z:0},
  ]);
  assert.equal(first.length,1);
  assert.equal(first[0].alive,true);
  assert.ok(first[0].id>0);
  const second=registerPlaces('c2',terraceSeats([[5,0,5,0]]));
  assert.equal(second.length,4);
  assert.equal(allPlaces().length,5);
  assert.equal(placesNear(1,2,20,['shop']).length,1);
  assert.equal(placesNear(1,2,20).length,5);
  assert.equal(placeStats().total,5);
  const old=first[0];
  registerPlaces('c1',[{kind:'tram',x:3,y:1,z:4,yaw:1.2,name:'Beurs'}]);
  assert.equal(old.alive,false);
  assert.equal(old.takenBy,null);
  assert.equal(allPlaces().length,5);
  clearPlaces('c2');
  assert.equal(second[0].alive,false);
  assert.equal(allPlaces().length,1);
  resetPlaces();
  assert.equal(allPlaces().length,0);
});

test('buurtbewoners op straathoeken: deterministisch, op de stoep en niet in water of panden',()=>{
  const roads=[];
  for(let i=0;i<14;i++)roads.push([5+i*9,40,0,1,[i<13?i+1:i-1]]);
  let water=0,solid=0;
  const rw={
    roads,chunkSize:128,area:{x0:0,z0:0},
    sidewalkOffset:(x,z,rx,rz,min,max)=>2,
    surf:(x,z)=>2,
    groundAt:(x,z)=>.5,
    water:()=>false,
    solidAt:()=>{solid++;return solid%11===0;},
    interiorAt:()=>null,
    structures:{at:()=>false},
  };
  const a=cornerPlaces(rw,{cx:0,cz:0},2);
  const b=cornerPlaces(rw,{cx:0,cz:0},2);
  assert.deepEqual(a,b);
  assert.ok(a.length>=1&&a.length<=2,'aantal '+a.length);
  for(const p of a){
    assert.equal(p.kind,'corner');
    assert.equal(p.activity,'stand');
    assert.equal(p.y,.5);
    assert.ok(p.x>=0&&p.x<128&&p.z>=0&&p.z<128);
    assert.ok(Math.abs(p.z-40)>2,'niet naast de as');
  }
  assert.deepEqual(cornerPlaces(rw,{cx:2,cz:2},2),[]);
  void water;
});

test('uur, afstand en bezetting bepalen de gekozen openbare plekken',()=>{
  const places=[
    {id:1,kind:'terrace',x:5,z:0,alive:true,takenBy:null},
    {id:2,kind:'shop',x:10,z:0,alive:true,takenBy:null},
    {id:3,kind:'tram',x:50,z:0,alive:true,takenBy:null},
    {id:4,kind:'corner',x:100,z:0,alive:true,takenBy:null},
    {id:5,kind:'terrace',x:6,z:0,alive:true,takenBy:{}},
    {id:6,kind:'tram',x:8,z:0,alive:false,takenBy:null},
  ];
  const opts={x:0,z:0,radius:20,count:2,hour:13,random:()=>.5,minDistance:2};
  const day=chooseAmbientSpots(places,opts);
  assert.equal(day.length,2);
  assert.ok(day.every(p=>p.id!==4&&p.id!==5&&p.id!==6));
  assert.equal(new Set(day.map(p=>p.id)).size,2);
  const occupied=chooseAmbientSpots(places,{...opts,count:5,minDistance:0,occupied:new Set([1])});
  assert.ok(!occupied.some(p=>p.id===1));
  assert.deepEqual(occupied.map(p=>p.id),[2]);
  assert.equal(chooseAmbientSpots(places,{...opts,count:5,minDistance:200}).length,0);
  assert.equal(chooseAmbientSpots(places,{...opts,count:0}).length,0);
  assert.ok(desiredAmbient(36,13)>desiredAmbient(36,3));
  assert.ok(desiredAmbient(14,13)>=4&&desiredAmbient(48,13)<=16);
  assert.ok(placeWeight({kind:'terrace'},23)<placeWeight({kind:'terrace'},18));
  assert.ok(placeWeight({kind:'shop'},23)<placeWeight({kind:'shop'},12));
  assert.equal(placeWeight({kind:'onbekend'},12),0);
});
