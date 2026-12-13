/* Node-kant van de World Engine-bestanden: config/districts.json + config/worlds/<wereld>/<district>.json */
import {formatDistrictJSON} from '../../src/world/format.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import {ROOT,loadRegistry} from './assets.mjs';
import {WorldRegistry} from '../../src/world/registry.js';

export async function loadDistrictsConfig(){return JSON.parse(await fs.readFile(path.join(ROOT,'config/districts.json'),'utf8'));}
export async function loadWorld(worldId){
  const cfg=await loadDistrictsConfig(),w=cfg.worlds[worldId];if(!w)throw new Error(`onbekende wereld ${worldId}`);
  const reg=new WorldRegistry({districts:w.districts,assets:await loadRegistry()});
  const errors=[];
  for(const [id,d] of Object.entries(w.districts)){
    try{reg.importDistrict(JSON.parse(await fs.readFile(path.join(ROOT,d.file),'utf8')));}
    catch(e){if(e.code==='ENOENT')continue;errors.push(`${id}: ${e.message}`);}
  }
  return {reg,errors,config:w};
}
export async function validateWorldFiles(){
  const cfg=await loadDistrictsConfig(),report={ok:true,worlds:{}};
  for(const worldId of Object.keys(cfg.worlds)){
    const {reg,errors}=await loadWorld(worldId);const v=reg.validate();
    report.worlds[worldId]={objects:v.objects,chunks:v.chunks,errors:[...errors,...v.errors],warnings:v.warnings.slice(0,25),warningCount:v.warnings.length};
    if(errors.length||!v.ok)report.ok=false;
  }
  return report;
}
export async function listWorld({district}={}){
  const cfg=await loadDistrictsConfig(),res={};
  for(const worldId of Object.keys(cfg.worlds)){const {reg}=await loadWorld(worldId);res[worldId]=reg.listObjects({district}).slice(0,200).map(o=>({id:o.id,kind:o.kind,asset:o.asset||o.proc,position:o.position}));}
  return res;
}
/** Herschrijft alle districtbestanden canoniek (gesorteerd, afgerond) — voor schone git-diffs. */
export async function exportRuntimeWorld(){
  const cfg=await loadDistrictsConfig(),written=[];
  for(const worldId of Object.keys(cfg.worlds)){
    const {reg,config}=await loadWorld(worldId);
    for(const [id,d] of Object.entries(config.districts)){
      const data=reg.export(id);await fs.mkdir(path.dirname(path.join(ROOT,d.file)),{recursive:true});
      await fs.writeFile(path.join(ROOT,d.file),formatDistrictJSON(data));written.push(d.file);
    }
  }
  return {written};
}
