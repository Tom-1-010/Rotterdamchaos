import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {RW, updateRealWorld} from '../../src/world/realworld.js';
import {glazing} from '../../src/world/glazing.js';
import sharp from 'sharp';
import fs from 'node:fs';

test('straatobjecten keren na afstandsculling terug met hun eigen matrix', () => {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),2);
  mesh.setMatrixAt(0,new THREE.Matrix4().makeTranslation(15,0,0));
  mesh.setMatrixAt(1,new THREE.Matrix4().makeTranslation(143,0,0));
  mesh.setColorAt(0,new THREE.Color(1,0,0));
  mesh.setColorAt(1,new THREE.Color(0,0,1));
  mesh.userData.colors=mesh.instanceColor.array.slice();
  mesh.computeBoundingSphere();
  mesh.userData.range=58;
  mesh.userData.source=mesh.instanceMatrix.array.slice();
  RW.chunks.set('test',{x:0,z:0,details:[mesh],bld:[]});
  RW.ready=true;
  const visit = x => updateRealWorld({position:new THREE.Vector3(x,0,0)},.3,1);
  try {
    visit(140);
    assert.equal(mesh.count,1);
    assert.equal(mesh.instanceMatrix.array[12],143);
    assert.equal(mesh.instanceColor.array[2],1);
    const version=mesh.instanceMatrix.version;
    visit(139);
    assert.equal(mesh.instanceMatrix.version,version);
    visit(400);
    assert.equal(mesh.visible,false);
    visit(12);
    assert.equal(mesh.visible,true);
    assert.equal(mesh.instanceMatrix.array[12],15);
    assert.equal(mesh.userData.source[28],143);
    assert.equal(mesh.instanceColor.array[0],1);
  } finally {
    RW.ready=false;
    RW.chunks.delete('test');
    mesh.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});

test('gevelshader deelt de avondfactor en sluit bruggen uit',()=>{
  const evening={value:0};
  for(const building of [true,false]){
    const shader={...THREE.ShaderLib.standard,uniforms:{}};
    glazing(shader,evening,building);
    assert.equal(shader.uniforms.evening,evening);
    assert.match(shader.vertexShader,/wallPoint = position/);
    assert.equal(/inout float glass\) \{\s+return;/.test(shader.fragmentShader),!building);
  }
});

test('schaduwkaart volgt de BGT-assen en de noordwestelijke oorsprong',async()=>{
  const dir=new URL('../../public/world/',import.meta.url);
  const read=name=>JSON.parse(fs.readFileSync(new URL(name,dir)));
  const {x0,z0,width,height,cell}=read('terrain.json');
  const {data,info}=await sharp(fs.readFileSync(new URL('contact.webp',dir))).greyscale().raw().toBuffer({resolveWithObject:true});
  const sample=(x,z)=>data[Math.floor((z-z0)*info.height/(height*cell))*info.width+Math.floor((x-x0)*info.width/(width*cell))];
  const trees=read('props.json').tree.slice(0,200);
  assert.ok(trees.filter(([x,z])=>sample(x,z)<200).length>185);
  assert.ok(sample(-33,-39)>220);
});
