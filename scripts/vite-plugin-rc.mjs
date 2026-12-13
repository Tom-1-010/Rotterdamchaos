/* Dev-only Vite-plugin: laat de browser-API (rc.world.save, rc.assets.import) permanent naar de repository schrijven.
   Alleen actief in `vite dev`; schrijft uitsluitend naar config/worlds/**, public/assets/** en data/streetref/** (metadata); beelden worden alleen gelezen uit .cache/streetref. Niet aanwezig in productiebuilds. */
import {formatDistrictJSON} from '../src/world/format.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import {ROOT,importAsset,loadRegistry,saveRegistry,optimizeModel} from './lib/assets.mjs';

const readBody=req=>new Promise((res,rej)=>{let b='';req.on('data',c=>{b+=c;if(b.length>20e6)rej(new Error('te groot'));});req.on('end',()=>{try{res(JSON.parse(b||'{}'));}catch(e){rej(e);}});});
const send=(res,code,obj)=>{res.statusCode=code;res.setHeader('content-type','application/json');res.end(JSON.stringify(obj));};
export default function rcPlugin(){
  return {
    name:'rc-dev-api',apply:'serve',
    configureServer(server){
      server.middlewares.use(async(req,res,next)=>{
        if(!req.url?.startsWith('/__rc/'))return next();
        const host=(req.headers.host||'').split(':')[0];
        if(!['localhost','127.0.0.1','[::1]'].includes(host))return send(res,403,{error:'alleen localhost'});
        const im=req.method==='GET'&&req.url.match(/^\/__rc\/streetref\/img\/([A-Za-z0-9_.-]+)\.jpg(?:\?(.*))?$/);
        if(im){try{const {viewFile}=await import('./lib/streetref/api.mjs');const q=new URLSearchParams(im[2]||'');const b=await viewFile(im[1],{az:q.get('az'),fov:q.get('fov')||70});res.setHeader('content-type','image/jpeg');res.setHeader('cache-control','max-age=3600');return res.end(b);}catch{return send(res,404,{error:'geen beeld in cache (rc streetref download)'});}}
        if(req.method!=='POST')return send(res,405,{error:'POST vereist'});
        try{
          const body=await readBody(req);
          if(req.url==='/__rc/world/save'){
            const target=path.resolve(ROOT,body.file||'');
            if(!target.startsWith(path.join(ROOT,'config/worlds')+path.sep)||!target.endsWith('.json'))return send(res,400,{error:'bestand moet config/worlds/**.json zijn'});
            await fs.mkdir(path.dirname(target),{recursive:true});
            await fs.writeFile(target,formatDistrictJSON(body.data));
            return send(res,200,{saved:path.relative(ROOT,target),objects:body.data?.objects?.length??0});
          }
          if(req.url==='/__rc/assets/import'){
            const r=await importAsset(body.source,{type:body.type||'model',res:body.res||'1k',category:body.category,log:()=>{}});
            return send(res,200,{id:r.record.id,files:r.record.files,dimensions:r.record.dimensions,cost:r.record.cost,warnings:r.warnings});
          }
          if(req.url==='/__rc/assets/optimize'){
            const reg=await loadRegistry(),a=reg.get(body.id);if(!a)return send(res,404,{error:'onbekend asset'});
            const f=path.join(ROOT,'public',a.files.main),meta=await optimizeModel(f,f+'.opt',{maxTex:body.maxTex||1024});
            await fs.rename(f+'.opt',f);Object.assign(a,{dimensions:meta.dimensions,cost:meta.cost});await saveRegistry(reg);
            return send(res,200,meta);
          }
          const sr=req.url.match(/^\/__rc\/streetref\/([a-zA-Z]+)$/);
          if(sr){const {handle}=await import('./lib/streetref/api.mjs');return send(res,200,await handle(sr[1],body));}
          send(res,404,{error:'onbekende route'});
        }catch(e){send(res,500,{error:e.message});}
      });
    }
  };
}
