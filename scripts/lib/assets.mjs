/* Node-kant van het Asset Management System: zoeken, downloaden, verwerken, optimaliseren, registreren.
   Alles is bedienbaar via scripts/rc.mjs (CLI). Geen betaalde API's; Sketchfab alleen met SKETCHFAB_TOKEN. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {unzipSync} from 'fflate';
import {AssetRegistry} from '../../src/assets/registry.js';
import {PROVIDERS,searchAll} from '../../src/assets/providers/index.js';

export const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
export const REGISTRY_PATH=path.join(ROOT,'public/assets/registry.json');
export const loadRegistry=async()=>AssetRegistry.fromJSON(await fs.readFile(REGISTRY_PATH,'utf8').catch(()=>'{"assets":[]}'));
export const saveRegistry=async reg=>fs.writeFile(REGISTRY_PATH,JSON.stringify(reg.toJSON(),null,2)+'\n');
export {searchAll};

async function download(url,dest){
  const r=await fetch(url,{headers:{'User-Agent':'rotterdamchaos-asset-manager'},redirect:'follow'});
  if(!r.ok)throw new Error(`download ${url} -> ${r.status}`);
  const buf=Buffer.from(await r.arrayBuffer());await fs.mkdir(path.dirname(dest),{recursive:true});await fs.writeFile(dest,buf);return buf.length;
}
const sanitize=s=>s.toLowerCase().replace(/[^a-z0-9_\-]+/g,'_');
const today=()=>new Date().toISOString().slice(0,10);

/** Importeer "provider:id" van type material|hdri|model. Retourneert het geregistreerde record. */
export async function importAsset(spec,{type='model',res='1k',category=null,tags=[],log=console.log}={}){
  const [provider,id]=spec.split(':');
  if(!provider||!id)throw new Error('gebruik provider:id, bv. polyhaven:brick_wall_001');
  const reg=await loadRegistry();
  const slug=sanitize(id),assetId=`${provider}.${slug}`;
  const cat=category||(type==='hdri'?'hdri':type==='material'?'material':'prop');
  const rel=`assets/${cat}/${provider}/${slug}`,dir=path.join(ROOT,'public',rel);
  await fs.mkdir(dir,{recursive:true});
  let record={id:assetId,category:cat,name:id,source:{provider,url:'',retrieved:today()},license:{id:'CC0',url:PROVIDERS[provider]?.license?.url||''},files:{main:''},tags:[type,...tags],cost:{triangles:0,drawCalls:1,textureBytes:0,fileBytes:0}};
  if(provider==='polyhaven'){
    const ph=PROVIDERS.polyhaven,info=await ph.info(id);
    record.source.url=`https://polyhaven.com/a/${id}`;record.source.author=Object.keys(info.authors||{}).join(', ');record.tags.push(...(info.tags||[]).slice(0,8));record.name=info.name||id;
    const files=await ph.files(id,type,{res});let bytes=0;
    for(const f of files){log(`  ↓ ${f.path}`);bytes+=await download(f.url,path.join(dir,f.path));}
    record.cost.fileBytes=bytes;
    if(type==='hdri'){record.files.main=`${rel}/${files[0].path}`;}
    else if(type==='material'){
      record.files.main=`${rel}/`;record.textures=files.map(f=>({role:f.role,file:`${rel}/${f.path}`}));record.cost.textureBytes=bytes;
      const d=info.dimensions;
    }else{
      const gltfPath=path.join(dir,`${id}.gltf`);
      const meta=await optimizeModel(gltfPath,path.join(dir,`${slug}.glb`),{});
      await fs.rm(gltfPath);for(const f of files.filter(f=>f.role==='include'))await fs.rm(path.join(dir,f.path),{force:true});
      await fs.rm(path.join(dir,'textures'),{recursive:true,force:true});
      record.files.main=`${rel}/${slug}.glb`;Object.assign(record,{dimensions:meta.dimensions,cost:meta.cost,materials:meta.materials,animations:meta.animations});
      record.category=category||guessCategory(info);
    }
  }else if(provider==='ambientcg'){
    const ag=PROVIDERS.ambientcg;
    const asset=await ag.get(id);if(!asset)throw new Error(`ambientCG: ${id} niet gevonden`);
    const dl=ag.pick(asset,{res:res.toUpperCase(),format:'JPG'});if(!dl)throw new Error(`ambientCG: geen ${res}-JPG voor ${id}`);
    record.source.url=`https://ambientcg.com/view?id=${asset.id}`;record.tags.push(...asset.tags.slice(0,8));
    const zipPath=path.join(dir,'_dl.zip');log(`  ↓ ${dl.url}`);await download(dl.url,zipPath);
    const files=unzipSync(new Uint8Array(await fs.readFile(zipPath)));let bytes=0;record.textures=[];
    const sharp=(await import('sharp')).default;
    for(const [name,data] of Object.entries(files)){
      const m=/_(Color|NormalGL|Roughness|AmbientOcclusion|Displacement|Metalness|Opacity)\.(jpg|png)$/i.exec(name);if(!m)continue;
      const out=`${slug}_${m[1].toLowerCase()}.webp`;
      const buf=await sharp(Buffer.from(data)).webp({quality:88}).toBuffer();
      await fs.writeFile(path.join(dir,out),buf);bytes+=buf.length;record.textures.push({role:m[1],file:`${rel}/${out}`});
    }
    await fs.rm(zipPath);record.files.main=`${rel}/`;record.cost.textureBytes=bytes;record.cost.fileBytes=bytes;
  }else throw new Error(`provider ${provider} ondersteunt import niet (sketchfab: zie CLAUDE.md)`);
  const {warnings}=reg.register(record,{});await saveRegistry(reg);
  return {record,warnings};
}
function guessCategory(info){
  const c=(info.categories||[]).join(' ').toLowerCase();
  if(/vehicle|car/.test(c))return 'vehicle';if(/plant|tree|vegetation|rock/.test(c))return 'vegetation';if(/furniture|lamp|street|urban|bench|bin/.test(c))return 'furniture';return 'prop';
}

/** glTF/GLB -> geoptimaliseerde GLB (dedup, prune, weld, WebP-textures ≤ maxTex, meshopt). Retourneert metadata voor het register. */
export async function optimizeModel(inPath,outPath,{maxTex=1024,meshopt=true,keepAttributes=false}={}){
  const {NodeIO}=await import('@gltf-transform/core');
  const {ALL_EXTENSIONS}=await import('@gltf-transform/extensions');
  const fn=await import('@gltf-transform/functions');
  const {EXTMeshoptCompression}=await import('@gltf-transform/extensions');
  const {MeshoptEncoder,MeshoptDecoder}=await import('meshoptimizer');
  await MeshoptEncoder.ready;await MeshoptDecoder.ready;
  const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder});
  const doc=await io.read(inPath);
  const steps=[fn.dedup(),fn.prune({keepAttributes}),fn.weld()];
  try{const sharp=(await import('sharp')).default;steps.push(fn.textureCompress({encoder:sharp,targetFormat:'webp',resize:[maxTex,maxTex]}));}catch{}
  steps.push(fn.quantize());
  await doc.transform(...steps);
  if(meshopt){doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.QUANTIZE});}
  await io.write(outPath,doc);
  const {getBounds}=fn;const root=doc.getRoot();const bb=getBounds(root.getDefaultScene()||root.listScenes()[0]);
  let tris=0;for(const m of root.listMeshes())for(const p of m.listPrimitives()){const idx=p.getIndices();tris+=(idx?idx.getCount():p.getAttribute('POSITION').getCount())/3;}
  const texBytes=root.listTextures().reduce((s,t)=>s+(t.getImage()?.byteLength||0),0);
  const stat=await fs.stat(outPath);
  return {
    dimensions:{width:+(bb.max[0]-bb.min[0]).toFixed(3),height:+(bb.max[1]-bb.min[1]).toFixed(3),depth:+(bb.max[2]-bb.min[2]).toFixed(3)},
    cost:{triangles:Math.round(tris),drawCalls:root.listMeshes().reduce((s,m)=>s+m.listPrimitives().length,0),textureBytes:texBytes,fileBytes:stat.size},
    materials:root.listMaterials().map(m=>m.getName()||'material'),
    animations:root.listAnimations().map(a=>({name:a.getName(),duration:Math.max(0,...a.listSamplers().map(s=>s.getInput()?.getMax([])?.[0]??0)),loop:true}))
  };
}
