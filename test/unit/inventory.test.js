import test from 'node:test';
import assert from 'node:assert/strict';
import {createInventory,WheelState} from '../../src/game/inventory.js';

test('clockwise sectors, center and empty slots',()=>{
  const wheel=new WheelState();
  wheel.open();
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    wheel.point(80*Math.sin(a),-80*Math.cos(a),100);
    assert.equal(wheel.slot,i);
  }
  wheel.point(10,0,100);
  assert.equal(wheel.slot,-1);
});

test('slow motion, smooth recovery, reopen and forced cancellation',()=>{
  const wheel=new WheelState();
  assert.equal(wheel.step(1),1);
  wheel.open();
  assert.equal(wheel.step(1),.15);
  wheel.close();
  wheel.step(.11);
  assert.ok(wheel.scale>.15&&wheel.scale<1);
  wheel.open();
  assert.equal(wheel.scale,.15);
  wheel.close();
  wheel.step(.23);
  assert.equal(wheel.scale,1);
  wheel.open();
  wheel.close(true);
  assert.equal(wheel.scale,1);
});

test('empty sectors, consumption, saved quantities and legacy saves',()=>{
  const noop=()=>{};
  const inv=createInventory({map:noop,radio:noop,objective:noop,eat:item=>item.quantity--});
  assert.equal(inv.get(1),null);
  const food=inv.get(4);
  food.action(food);
  const saved=inv.snapshot();
  inv.restore({sandwich:0});
  assert.equal(inv.get(4),null);
  inv.restore(saved);
  assert.equal(inv.get(4).quantity,2);
  inv.restore();
  assert.equal(inv.get(4).quantity,3);
});
