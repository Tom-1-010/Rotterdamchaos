import {chunkKey,DEFAULT_CHUNK_SIZE} from './chunks.js';
/* WorldRegistry: data-model van alle plaatsbare wereldobjecten (geen three). Eén bron van waarheid voor
   editor, AI-API, export en wereldgeneratie. Objecten hebben PERMANENTE id's: een id wordt nooit hergebruikt
   (per district telt `nextId` alleen op) en wordt niet gewijzigd door update. */
export const OBJECT_KINDS=['building','bridge','road','vehicle','character','vegetation','furniture','water','light','terrain','marker','prop'];
export const OBJECT_SOURCES=['asset','primitive','procedural','light'];
const r3=n=>Math.round(n*1000)/1000;
const vec=(v,d)=>Array.isArray(v)?[v[0]??d,v[1]??d,v[2]??d].map(Number):typeof v==='number'?[v,v,v]:[d,d,d];

export function normalizeObject(cfg,district){
  const o={
    id:cfg.id,
    kind:cfg.kind||'prop',
    source:cfg.source||(cfg.asset?'asset':cfg.proc?'procedural':cfg.primitive?'primitive':cfg.light?'light':'primitive'),
    district:cfg.district||district,
    name:cfg.name||'',
    position:vec(cfg.position,0),
    rotation:vec(cfg.rotation,0),
    scale:vec(cfg.scale??1,1),
    tags:[...(cfg.tags||[])].sort(),
    props:cfg.props?{...cfg.props}:{}
  };
  for(const k of ['asset','proc','primitive','light','material','collider','lod','animation','geo'])if(cfg[k]!==undefined)o[k]=cfg[k];
  if(cfg.locked)o.locked=true;
  return o;
}
export class WorldRegistry{
  constructor({chunkSize=DEFAULT_CHUNK_SIZE,assets=null,districts={}}={}){
    this.chunkSize=chunkSize;this.assets=assets;this.districts=districts; // districts: {id:{name,bounds}}
    this.objects=new Map();this.chunks=new Map();this.nextId={};this.listeners=new Map();this.revision=0;
  }
  on(evt,fn){(this.listeners.get(evt)||this.listeners.set(evt,new Set()).get(evt)).add(fn);return()=>this.listeners.get(evt)?.delete(fn);}
  emit(evt,payload){this.revision++;for(const fn of this.listeners.get(evt)||[])fn(payload);for(const fn of this.listeners.get('*')||[])fn({type:evt,...payload});}
  _index(o){const k=chunkKey(o.position[0],o.position[2],this.chunkSize);o._chunk=k;(this.chunks.get(k)||this.chunks.set(k,new Set()).get(k)).add(o.id);}
  _unindex(o){const s=this.chunks.get(o._chunk);if(s){s.delete(o.id);if(!s.size)this.chunks.delete(o._chunk);}}
  allocateId(district,kind){
    const key=`${district}:${kind}`;let n=(this.nextId[key]||0)+1;
    while(this.objects.has(`${district}.${kind}.${n}`))n++;
    this.nextId[key]=n;return `${district}.${kind}.${n}`;
  }
  /** Voeg object toe. Id optioneel (dan automatisch en permanent). Gooit bij duplicaat of ongeldige invoer. */
  addObject(cfg,{district='legacy-all',silent=false}={}){
    const o=normalizeObject(cfg,district);
    if(!o.id)o.id=this.allocateId(o.district,o.kind);
    else if(this.objects.has(o.id))throw new Error(`Object-id bestaat al: ${o.id}`);
    else{ // bijhouden zodat nextId nooit een bestaand/oud id opnieuw uitgeeft
      const m=/^(.+)\.([a-z]+)\.(\d+)$/.exec(o.id);if(m){const key=`${m[1]}:${m[2]}`;this.nextId[key]=Math.max(this.nextId[key]||0,+m[3]);}
    }
    const errs=this.validateObject(o);if(errs.errors.length)throw new Error(`Ongeldig object ${o.id}: ${errs.errors.join('; ')}`);
    this.objects.set(o.id,o);this._index(o);if(!silent)this.emit('add',{object:o});return o;
  }
  getObject(id){return this.objects.get(id)||null;}
  /** Gedeeltelijke update (diepe merge voor props). id en district blijven onveranderd. */
  updateObject(id,patch){
    const o=this.objects.get(id);if(!o)throw new Error(`Onbekend object: ${id}`);
    if(o.locked&&!('locked' in patch))throw new Error(`Object ${id} is vergrendeld`);
    const before=JSON.parse(JSON.stringify(o));
    const next={...o};
    for(const [k,v] of Object.entries(patch)){
      if(k==='id'||k==='district'||k==='_chunk')continue;
      if(k==='position'||k==='rotation')next[k]=vec(v,0);
      else if(k==='scale')next[k]=vec(v,1);
      else if(k==='props')next.props={...o.props,...v};
      else if(k==='tags')next.tags=[...v].sort();
      else if(v===null)delete next[k];
      else next[k]=v;
    }
    const errs=this.validateObject(next);if(errs.errors.length)throw new Error(`Ongeldige update ${id}: ${errs.errors.join('; ')}`);
    this._unindex(o);Object.assign(o,next);for(const k of Object.keys(o))if(next[k]===undefined&&k!=='_chunk')delete o[k];this._index(o);
    this.emit('update',{object:o,before});return o;
  }
  removeObject(id){
    const o=this.objects.get(id);if(!o)return false;
    this._unindex(o);this.objects.delete(id);this.emit('remove',{object:o});return true;
  }
  listObjects(f={}){
    let ids=f.chunk?[...(this.chunks.get(f.chunk)||[])]:[...this.objects.keys()];
    return ids.map(id=>this.objects.get(id)).filter(o=>
      (!f.district||o.district===f.district)&&(!f.kind||o.kind===f.kind)&&(!f.source||o.source===f.source)&&(!f.tag||o.tags.includes(f.tag))&&(!f.asset||o.asset===f.asset)&&
      (!f.bbox||(o.position[0]>=f.bbox[0]&&o.position[2]>=f.bbox[1]&&o.position[0]<=f.bbox[2]&&o.position[2]<=f.bbox[3]))
    ).sort((a,b)=>a.id<b.id?-1:1);
  }
  validateObject(o){
    const errors=[],warnings=[];
    if(!OBJECT_KINDS.includes(o.kind))errors.push(`kind "${o.kind}" onbekend`);
    if(!OBJECT_SOURCES.includes(o.source))errors.push(`source "${o.source}" onbekend`);
    for(const f of ['position','rotation','scale'])if(!o[f]||o[f].length!==3||!o[f].every(Number.isFinite))errors.push(`${f} moet 3 eindige getallen zijn`);
    if(o.scale&&o.scale.some(s=>s<=0))errors.push('scale moet > 0 zijn');
    if(o.source==='asset'){
      if(!o.asset)errors.push('source=asset vereist "asset"');
      else if(this.assets&&!this.assets.has(o.asset))errors.push(`asset "${o.asset}" staat niet in het assetregister`);
    }
    if(o.source==='procedural'&&!o.proc)errors.push('source=procedural vereist "proc"');
    if(o.source==='primitive'&&!o.primitive)warnings.push('primitive zonder definitie; standaard 1 m-kubus');
    const d=this.districts[o.district];
    if(!d&&Object.keys(this.districts).length)errors.push(`district "${o.district}" onbekend`);
    else if(d&&o.position&&o.position.every(Number.isFinite)){const b=d.bounds;if(o.position[0]<b.x1||o.position[0]>b.x2||o.position[2]<b.z1||o.position[2]>b.z2)warnings.push('buiten districtgrenzen');}
    return {errors,warnings};
  }
  /** Volledige wereldcontrole: per object + dubbele posities + collider-sanity. */
  validate(){
    const errors=[],warnings=[],seen=new Map();
    for(const o of this.objects.values()){
      const r=this.validateObject(o);
      errors.push(...r.errors.map(m=>`${o.id}: ${m}`));warnings.push(...r.warnings.map(m=>`${o.id}: ${m}`));
      const k=[o.kind,o.asset||o.proc||'',...o.position.map(r3)].join('|');
      if(seen.has(k))warnings.push(`${o.id}: dubbel van ${seen.get(k)} (zelfde type en positie)`);else seen.set(k,o.id);
      if(o.collider&&o.collider!==false&&o.collider.size&&o.collider.size.some(s=>!(s>0)))errors.push(`${o.id}: collider.size moet > 0 zijn`);
    }
    return {ok:!errors.length,errors,warnings,objects:this.objects.size,chunks:this.chunks.size};
  }
  /** Deterministische export per district (gesorteerd, afgeronde getallen) → stabiele git-diffs. */
  export(district=null){
    const byD={};
    for(const o of this.listObjects({district})){
      const c={...o};delete c._chunk;
      for(const f of ['position','rotation','scale'])c[f]=o[f].map(r3);
      (byD[o.district]||(byD[o.district]=[])).push(c);
    }
    const out={};
    for(const [d,objects] of Object.entries(byD))out[d]={version:1,district:d,nextId:Object.fromEntries(Object.entries(this.nextId).filter(([k])=>k.startsWith(d+':'))),objects};
    for(const d of Object.keys(this.districts))if(!out[d]&&(!district||district===d))out[d]={version:1,district:d,nextId:{},objects:[]};
    return district?out[district]:out;
  }
  importDistrict(json,{replace=true}={}){
    const d=typeof json==='string'?JSON.parse(json):json;
    if(replace)for(const o of this.listObjects({district:d.district}))this.removeObject(o.id);
    for(const [k,v] of Object.entries(d.nextId||{}))this.nextId[k]=Math.max(this.nextId[k]||0,v);
    for(const cfg of d.objects)this.addObject(cfg,{district:d.district});
    return d.objects.length;
  }
}
