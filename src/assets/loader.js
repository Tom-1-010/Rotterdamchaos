import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {RGBELoader} from 'three/examples/jsm/loaders/RGBELoader.js';
import {clone as cloneSkinned} from 'three/examples/jsm/utils/SkeletonUtils.js';

/* AssetLoader: lazy laden + cache + refcount + disposal van GLB/glTF (Meshopt), PBR-materialen en HDRI's.
   Alle ids komen uit het AssetRegistry (public/assets/registry.json). Geometrie en materialen worden tussen instanties gedeeld.
   KTX2/Draco: `ktx2Path`/`dracoPath` opgeven om transcoders te activeren (bestanden niet meegeleverd; zie CLAUDE.md). */
export class AssetLoader{
  constructor({registry,baseUrl=(import.meta.env?.BASE_URL||'/'),renderer=null,ktx2Path=null,dracoPath=null}={}){
    this.registry=registry;this.baseUrl=baseUrl;this.renderer=renderer;
    this.gltf=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    this._ktx2Path=ktx2Path;this._dracoPath=dracoPath;this._optionalReady=null;
    this.models=new Map();this.materials=new Map();this.hdris=new Map();this.texLoader=new THREE.TextureLoader();this.errors=[];
  }
  url(file){return this.baseUrl.replace(/\/$/,'/')+file.replace(/^\//,'');}
  async _setupOptional(){
    if(this._optionalReady)return this._optionalReady;
    this._optionalReady=(async()=>{
      if(this._dracoPath){const {DRACOLoader}=await import('three/examples/jsm/loaders/DRACOLoader.js');this.gltf.setDRACOLoader(new DRACOLoader().setDecoderPath(this._dracoPath));}
      if(this._ktx2Path&&this.renderer){const {KTX2Loader}=await import('three/examples/jsm/loaders/KTX2Loader.js');this.gltf.setKTX2Loader(new KTX2Loader().setTranscoderPath(this._ktx2Path).detectSupport(this.renderer));}
    })();return this._optionalReady;
  }
  _asset(id){const a=this.registry.get(id);if(!a)throw new Error(`Onbekend asset: ${id}`);return a;}
  /** Laad (en cache) het brondocument van een model. Retourneert {scene,animations,asset}. */
  loadModel(id){
    let e=this.models.get(id);
    if(!e){
      const a=this._asset(id);
      e={refs:0,asset:a,promise:this._setupOptional().then(()=>this.gltf.loadAsync(this.url(a.files.main))).then(g=>{
        g.scene.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
        return {scene:g.scene,animations:g.animations,asset:a};
      }).catch(err=>{this.models.delete(id);this.errors.push({id,error:err.message});throw err;})};
      this.models.set(id,e);
    }
    return e.promise;
  }
  /** Nieuwe instantie (deelt geometrie/materialen met de bron). Verplicht later release(id,obj) aanroepen. */
  async instantiate(id){
    const src=await this.loadModel(id),e=this.models.get(id);
    let hasSkin=false;src.scene.traverse(o=>{if(o.isSkinnedMesh)hasSkin=true;});
    const obj=hasSkin?cloneSkinned(src.scene):src.scene.clone(true);
    obj.userData.assetId=id;e.refs++;return obj;
  }
  release(id){const e=this.models.get(id);if(e)e.refs=Math.max(0,e.refs-1);}
  /** Geheugenbeheer: dispose alle modellen zonder actieve instanties (aanroepen bij chunk-unload of laag geheugen). */
  disposeUnused(){
    let freed=0;
    for(const [id,e] of [...this.models]){
      if(e.refs>0)continue;this.models.delete(id);
      e.promise.then(m=>m.scene.traverse(o=>{if(o.isMesh){o.geometry?.dispose();for(const mat of [].concat(o.material)){for(const k in mat)if(mat[k]?.isTexture)mat[k].dispose();mat.dispose();}}})).catch(()=>{});freed++;
    }
    return freed;
  }
  _tex(file,{srgb=false,repeat=[1,1]}={}){
    const t=this.texLoader.load(this.url(file));t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(repeat[0],repeat[1]);
    if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=Math.min(8,this.renderer?.capabilities.getMaxAnisotropy?.()||4);return t;
  }
  /** PBR-materiaal uit een registreerde material-asset (ambientCG/Poly Haven). Gecached per (id,repeat). */
  loadMaterial(id,{repeat=[1,1]}={}){
    const key=id+'|'+repeat.join('x');if(this.materials.has(key))return this.materials.get(key);
    const a=this._asset(id),by=Object.fromEntries((a.textures||[]).map(t=>[t.role.toLowerCase().replace(/[^a-z]/g,''),t.file]));
    const m=new THREE.MeshStandardMaterial({roughness:1,metalness:0,name:id});
    const pick=(...ks)=>{for(const k of ks)if(by[k])return by[k];return null;};
    const c=pick('color','diffuse','diff'),n=pick('normalgl','norlgl','nor','normal'),r=pick('roughness','rough'),ao=pick('ambientocclusion','ao'),arm=pick('arm'),disp=pick('displacement','disp');
    if(c)m.map=this._tex(c,{srgb:true,repeat});if(n)m.normalMap=this._tex(n,{repeat});
    if(r)m.roughnessMap=this._tex(r,{repeat});
    if(arm){const t=this._tex(arm,{repeat});m.aoMap=t;m.roughnessMap=t;m.metalnessMap=t;}else if(ao)m.aoMap=this._tex(ao,{repeat});
    if(disp&&!arm){/* displacement bewust niet toegepast: te zwaar voor mobiel; bump via normal map */}
    m.userData.assetId=id;this.materials.set(key,m);return m;
  }
  /** HDRI -> PMREM-omgevingstextuur (alleen met renderer). */
  loadHDRI(id){
    if(this.hdris.has(id))return this.hdris.get(id);
    const a=this._asset(id);if(!this.renderer)throw new Error('AssetLoader heeft een renderer nodig voor HDRI');
    const p=new RGBELoader().loadAsync(this.url(a.files.main)).then(tex=>{
      tex.mapping=THREE.EquirectangularReflectionMapping;const pm=new THREE.PMREMGenerator(this.renderer);
      const env=pm.fromEquirectangular(tex);tex.dispose();pm.dispose();return {environment:env.texture,asset:a};
    });this.hdris.set(id,p);return p;
  }
  stats(){let refs=0;for(const e of this.models.values())refs+=e.refs;return {models:this.models.size,instances:refs,materials:this.materials.size,hdris:this.hdris.size,errors:this.errors.length};}
}
