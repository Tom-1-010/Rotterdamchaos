import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {createLife,advance,impact,assess,witness,severity,vehicleContact} from '../../src/game/life.js';
import {services} from '../../src/world/storefronts.js';
import {destination} from '../../src/game/errands.js';
import {express,clearPose} from '../../src/game/life-view.js';

const person=()=>({group:new T.Group(),life:createLife(()=>.5)});
function run(l,seconds,effort=0){
  for(let i=0;i<seconds*5;i++)advance(l,.2,effort);
}
test('effort, deprivation and independent inventories',()=>{
  const a=person().life,b=person().life;
  run(a,30,3);run(b,30);
  assert.ok(a.hunger>b.hunger&&a.thirst>b.thirst&&a.energy<b.energy);
  a.thirst=100;assess(a);
  assert.ok(a.mobility<b.mobility);
  a.bag.slots[1].quantity=1;
  run(a,4);
  assert.ok(a.thirst<40);assert.equal(a.bag.get(1),null);
  assert.equal(b.bag.get(1),null);
});
for(const key of ['hunger','thirst'])test(key+' drives detour, purchase and consumption',()=>{
  const p=person(),l=p.life,pos=p.group.position;
  l[key]=85;
  const site={x:9,z:0,y:0,medical:false,food:true,drink:true};
  services.add(site);
  const blocked=(x,z)=>x===4&&Math.abs(z)<2;
  let bought=false;
  for(let i=0;i<100;i++){
    advance(l,.2);
    const goal=destination(p,blocked);
    if(goal&&goal!==pos){
      assert.ok(!blocked(goal.x,goal.z));
      pos.set(goal.x,0,goal.z);
    }
    if(l.bag.get(Number(key==='thirst')))bought=true;
  }
  services.delete(site);
  assert.ok(bought&&l[key]<30);
});
test('impact intensity, limp and persistence, medical priority',()=>{
  for(const [speed,level] of [[5,'licht'],[10,'middelzwaar'],[18,'ernstig']]){
    const l=person().life;
    impact(l,speed,'linkerbeen');
    assert.equal(severity(l.damage),level);
    assert.ok(l.mobility<1);
    l.hunger=99;l.bag.slots[0].quantity=1;
    run(l,3);
    if(speed>=10)assert.equal(l.mode,'seek');
    assert.ok(l.wounds.linkerbeen>0);
  }
});
test('unconscious patient, varied responses, emergency care and death',()=>{
  const v=person(),a=person(),b=person(),c=person(),d=person();
  impact(v.life,20,'hoofd');
  assert.equal(v.life.conscious,false);
  a.life.fear=1;b.life.empathy=1;d.life.empathy=0;
  for(const p of [a,b,c,d]){witness(p.life,v);run(p.life,1);}
  assert.deepEqual([a,b,c,d].map(p=>p.life.mode),['panic','help','call','watch']);
  run(c.life,3);assert.ok(v.life.eta>0);
  run(v.life,50);
  assert.ok(v.life.conscious&&v.life.health>99);
  impact(v.life,28,'hoofd');run(v.life,100);
  assert.ok(v.life.dead);
  v.life.aid=45;run(v.life,50);assert.equal(v.life.health,0);
});
test('first aid requires proximity and rest heals minor injuries',()=>{
  const v=person(),a=person();
  impact(v.life,7,'romp');a.life.empathy=1;
  witness(a.life,v);run(a.life,1);
  v.group.position.x=9;destination(a,()=>false);assert.equal(v.life.aid,0);
  a.group.position.x=9;destination(a,()=>false);assert.ok(v.life.aid);
  const l=person().life;
  impact(l,4,'rechterarm');l.energy=1;run(l,12);
  assert.ok(l.energy>10&&l.damage<12);
});
test('Rocketbox skeleton reaches for food, resets and hides the prop',()=>{
  const buf=readFileSync('public/models/people/Male_Adult_05.glb');
  const {nodes}=JSON.parse(buf.subarray(20,20+buf.readUInt32LE(12)));
  const bones={},model=nodes.map(n=>{
    const bone=bones[n.name]=new T.Bone();
    if(n.translation)bone.position.fromArray(n.translation);
    if(n.rotation)bone.quaternion.fromArray(n.rotation);
    if(n.scale)bone.scale.fromArray(n.scale);
    return bone;
  });
  nodes.forEach((n,i)=>n.children?.forEach(j=>model[i].add(model[j])));
  const p=person();
  for(const bone of model)if(!bone.parent)p.group.add(bone);
  p.ch={group:p.group,bones};
  Object.assign(p.life,{mode:'eat',elapsed:.75,pending:0});
  p.life.bag.slots[0].quantity=1;
  const base=bones.Bip01_R_UpperArm.quaternion.clone();
  express(p,new T.Vector3());
  assert.ok(p.prop.visible);
  const lip=bones.Bip01_MUpperLip.getWorldPosition(new T.Vector3());
  assert.ok(lip.distanceTo(p.prop.position)<.22);
  clearPose(p);assert.ok(!p.prop.visible);
  assert.ok(base.equals(bones.Bip01_R_UpperArm.quaternion));
  // stadsbewoner die op zijn telefoon kijkt (activiteit 'phone') gebruikt hetzelfde gebaar
  p.life.mode='walk';p.activity='phone';
  express(p,new T.Vector3());
  assert.equal(p.prop.name,'call');assert.ok(p.prop.visible);
  clearPose(p);assert.ok(!p.prop.visible);
});
test('vehicle bumper in either direction, misses and overpasses',()=>{
  const v={group:new T.Group(),speed:16,len:4,wid:2};
  const hit=(x,y,z)=>vehicleContact(v,{x,y,z},{x:0,z:1});
  assert.ok(hit(0,0,2)&&!hit(0,0,-2)&&!hit(2,0,2)&&!hit(0,4,2));
  v.speed=-12;
  assert.ok(hit(0,0,-2)&&!hit(0,0,2));
});
test('severe conscious casualty calls for assistance even without witnesses',()=>{
  const l=person().life;
  impact(l,22,'romp');l.hunger=99;
  run(l,5);
  assert.ok(l.eta>0&&l.conscious);
  run(l,55);
  assert.equal(l.health,100);
});
test('distant pedestrians only shop when passing a doorway, without route search',()=>{
  const p=person(),l=p.life;
  l.thirst=96;
  const site={medical:false,drink:true,x:10,y:0,z:0};
  services.add(site);
  advance(l,1.5);
  const blocked=()=>assert.fail('unexpected route search');
  assert.equal(destination(p,blocked,true),null);
  p.group.position.x=10;
  advance(l,1.5);
  destination(p,blocked,true);
  services.delete(site);
  assert.ok(l.bag.get(1));
  advance(l,1.5);advance(l,1.5);
  assert.ok(l.thirst<40);
});
