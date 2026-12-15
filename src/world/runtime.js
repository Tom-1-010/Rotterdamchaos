import * as THREE from 'three';
import {ChunkStreamer,parseChunkKey} from './chunks.js';

/* WorldRuntime: realiseert WorldRegistry-objecten in de three-scene, met chunk-streaming (laden/ontladen),
   collider-registratie, afstands-LOD (lod.maxDistance), gedeelde geometrie en nette disposal.
   De registry blijft de bron van waarheid; de runtime volgt registry-events (add/update/remove). */
const SHARED_GEO=new Map();
const geo=(shape,size)=>{
  const k=shape+size.join('x');let g=SHARED_GEO.get(k);if(g)return g;
  g=shape==='cylinder'?new THREE.CylinderGeometry(size[0]/2,size[0]/2,size[1],20):shape==='sphere'?new THREE.SphereGeometry(size[0]/2,20,14):shape==='plane'?new THREE.PlaneGeometry(size[0],size[2]||size[1]):new THREE.BoxGeometry(size[0],size[1],size[2]);
  SHARED_GEO.set(k,g);return g;
};
const PRIM_MATS=new Map();
const primMat=color=>{let m=PRIM_MATS.get(color);if(!m){m=new THREE.MeshStandardMaterial({color,roughness:.85});PRIM_MATS.set(color,m);}return m;};

export class WorldRuntime{
  constructor({scene,registry,loader=null,materials=null,collision=null,chunkSize,loadRadius=320,unloadRadius=420,spawnsPerFrame=24}){
    this.scene=scene;this.registry=registry;this.loader=loader;this.materials=materials;this.collision=collision;
    this.root=new THREE.Group();this.root.name='world-runtime';scene.add(this.root);
    this.streamer=new ChunkStreamer({size:registry.chunkSize,loadRadius,unloadRadius});this.spawnsPerFrame=spawnsPerFrame;
    this.live=new Map();            // objectId -> {obj,colliders,asset}
    this.pinned=new Set();          // districten die altijd geladen blijven (loadDistrict)
    this.queue=[];this.procedural=new Map();this.enabled=true;this.stats={spawned:0,despawned:0};
    this.registerProcedural('marker',o=>{const g=new THREE.Group();const m=new THREE.Mesh(geo('cylinder',[.4,2,.4]),primMat('#ff3366'));m.position.y=1;g.add(m);return g;});
    registry.on('add',({object})=>{if(this._wanted(object))this.queue.push(object.id);});
    registry.on('remove',({object})=>this.despawn(object.id));
    registry.on('update',({object,before})=>this._onUpdate(object,before));
  }
  registerProcedural(name,fn){this.procedural.set(name,fn);}
  _wanted(o){return this.pinned.has(o.district)||this.streamer.loaded.has(o._chunk);}
  loadDistrict(id){this.pinned.add(id);let n=0;for(const o of this.registry.listObjects({district:id}))if(!this.live.has(o.id)){this.queue.push(o.id);n++;}return n;}
  unloadDistrict(id){this.pinned.delete(id);let n=0;for(const o of this.registry.listObjects({district:id}))if(this.live.has(o.id)&&!this.streamer.loaded.has(o._chunk)){this.despawn(o.id);n++;}return n;}
  /** Aanroepen elke frame met speler-/camerapositie. Spawnt max `spawnsPerFrame` objecten en blijft binnen ~4 ms per frame. */
  update(x,z,cameraPos=null){
    if(!this.enabled)return;
    const {load,unload}=this.streamer.update(x,z);
    for(const k of load)for(const id of this.registry.chunks.get(k)||[])if(!this.live.has(id))this.queue.push(id);
    for(const k of unload)for(const id of this.registry.chunks.get(k)||[]){const o=this.registry.getObject(id);if(o&&!this.pinned.has(o.district))this.despawn(id);}
    const start=typeof performance!=='undefined'?performance.now():0;
    let spawned=0;
    while(spawned<this.spawnsPerFrame&&this.queue.length){
      if(spawned>0&&typeof performance!=='undefined'&&performance.now()-start>4)break;
      const id=this.queue.shift(),o=this.registry.getObject(id);
      if(o&&!this.live.has(id)){this.spawn(o);spawned++;}
    }
    if(cameraPos)for(const e of this.live.values()){const md=e.maxDistance;if(md)e.obj.visible=e.obj.position.distanceToSquared(cameraPos)<md*md;}
  }
  /** Alle objecten van vastgezette districten in één keer opbouwen (tijdens het laadscherm, niet tijdens spelen). */
  prewarmPinned(){
    let n=0;
    for(const district of this.pinned){
      for(const o of this.registry.listObjects({district})){
        if(this.live.has(o.id))continue;
        this.spawn(o);n++;
      }
    }
    return n;
  }
  spawn(o){
    const group=new THREE.Group();group.name=o.name||o.id;group.userData.objectId=o.id;
    const entry={obj:group,colliders:[],asset:null,maxDistance:o.lod?.maxDistance||0};
    this._applyTransform(group,o);this.root.add(group);this.live.set(o.id,entry);this.stats.spawned++;
    const done=obj=>{if(!this.live.has(o.id)||this.live.get(o.id)!==entry){return;}group.add(obj);if(o.material&&this.materials?.get(o.material))this.materials.apply(group,o.material);this._collider(o,entry,group);if(this.collision&&obj.userData.colliders)for(const c of obj.userData.colliders)entry.colliders.push(this.collision.addCollider(...c));};
    try{
      if(o.source==='asset'){
        if(!this.loader){return entry;}
        entry.asset=o.asset;
        this.loader.instantiate(o.asset).then(done).catch(err=>{console.warn('asset laden mislukt',o.asset,err.message);done(new THREE.Mesh(geo('box',[1,1,1]),primMat('#ff00ff')));});
      }else if(o.source==='primitive'){
        const p=o.primitive||{},size=p.size||[1,1,1],m=new THREE.Mesh(geo(p.shape||'box',size),primMat(p.color||'#b8b2a7'));
        m.castShadow=m.receiveShadow=true;m.position.y=(p.shape==='plane'?0:size[1]/2);done(m);
      }else if(o.source==='procedural'){
        const fn=this.procedural.get(o.proc);if(!fn)throw new Error(`onbekende procedurele bouwer: ${o.proc}`);done(fn(o,this));
      }else if(o.source==='light'){
        const l=o.light||{},c=l.color??0xffe2b0;const light=l.type==='spot'?new THREE.SpotLight(c,l.intensity??50,l.distance??30,l.angle??.6,.5):new THREE.PointLight(c,l.intensity??20,l.distance??25);
        done(light);
      }
    }catch(e){console.warn('spawn mislukt',o.id,e.message);}
    return entry;
  }
  _applyTransform(group,o){group.position.set(...o.position);group.rotation.set(...o.rotation);group.scale.set(...o.scale);group.updateMatrixWorld();}
  _collider(o,entry,group){
    if(!this.collision||!o.collider)return;
    const c=o.collider;let size=c.size,off=c.offset||[0,0,0];
    if(!size){const bb=new THREE.Box3().setFromObject(group);if(bb.isEmpty())return;const s=bb.getSize(new THREE.Vector3());size=[s.x,s.y,s.z];off=[ (bb.min.x+bb.max.x)/2-o.position[0],0,(bb.min.z+bb.max.z)/2-o.position[2]];}
    const sx=size[0]*o.scale[0],sz=size[2]*o.scale[2],yaw=o.rotation[1],cs=Math.abs(Math.cos(yaw)),sn=Math.abs(Math.sin(yaw));
    const hx=(sx*cs+sz*sn)/2,hz=(sx*sn+sz*cs)/2,cx=o.position[0]+off[0],cz=o.position[2]+off[2];
    entry.colliders.push(this.collision.addCollider(cx-hx,cz-hz,cx+hx,cz+hz));
  }
  _onUpdate(o,before){
    const e=this.live.get(o.id);if(!e){if(this._wanted(o))this.queue.push(o.id);return;}
    const structural=before.asset!==o.asset||before.proc!==o.proc||before.source!==o.source||JSON.stringify(before.primitive)!==JSON.stringify(o.primitive)||JSON.stringify(before.light)!==JSON.stringify(o.light)||before.material!==o.material||(o.source==='procedural'&&JSON.stringify(before.props)!==JSON.stringify(o.props))||JSON.stringify(before.collider)!==JSON.stringify(o.collider)||before.scale.some((v,i)=>v!==o.scale[i])||before.position.some((v,i)=>v!==o.position[i])&&o.collider;
    if(structural){this.despawn(o.id);if(this._wanted(o))this.spawn(o);}
    else this._applyTransform(e.obj,o);
  }
  despawn(id){
    const e=this.live.get(id);if(!e)return;
    for(const c of e.colliders)this.collision?.removeCollider(c);
    if(e.asset)this.loader?.release(e.asset);
    e.obj.removeFromParent();
    e.obj.traverse(o=>{if(o.isLight)o.dispose?.();}); // geometrie/materialen zijn gedeeld: niet hier disposen
    this.live.delete(id);this.stats.despawned++;
  }
  /** Raycast-selectie: retourneert registry-object-id of null. */
  pick(raycaster){
    const hits=raycaster.intersectObject(this.root,true);
    for(const h of hits){let o=h.object;while(o){if(o.userData.objectId)return {id:o.userData.objectId,point:h.point,distance:h.distance};o=o.parent;}}
    return null;
  }
  object3D(id){return this.live.get(id)?.obj||null;}
  getStats(){return {live:this.live.size,queued:this.queue.length,loadedChunks:this.streamer.loaded.size,pinned:[...this.pinned],...this.stats};}
}
