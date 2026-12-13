#!/usr/bin/env node
/* Rotterdamchaos CLI — bediening vanuit de terminal voor Claude Code.
   Gebruik: node scripts/rc.mjs <groep> <commando> [argumenten]    (of: npm run rc -- ...)
   Zie `node scripts/rc.mjs help`. Alle uitvoer is JSON of korte tekst; exitcode ≠ 0 bij fouten. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {ROOT,loadRegistry,saveRegistry,importAsset,searchAll,optimizeModel} from './lib/assets.mjs';
import {validateWorldFiles,exportRuntimeWorld,listWorld} from './lib/world.mjs';

const [,,group,cmd,...rest]=process.argv;
const flags={},pos=[];
for(let i=0;i<rest.length;i++){const a=rest[i];if(a.startsWith('--')){const k=a.slice(2);const v=rest[i+1]&&!rest[i+1].startsWith('--')?rest[++i]:true;flags[k]=v;}else pos.push(a);}
const out=o=>console.log(typeof o==='string'?o:JSON.stringify(o,null,2));
const HELP=`rc — Rotterdamchaos CLI
  assets search <zoekterm> [--type model|material|hdri] [--source polyhaven,ambientcg,sketchfab] [--limit 10]
  assets import <provider:id> [--type model|material|hdri] [--res 1k] [--category prop|vehicle|...]
  assets import-vehicle <bestand.glb> [--id x] [--name x] [--license CC0] [--author x] [--brand x] [--style hatch|van|...]
  assets list [--category x] | info <id> | search-local <term> | validate | optimize <id> [--max-tex 1024]
  world list [--district id] | validate | export     (leest config/worlds/**/*.json)
  geo fetch <overpass|3dbag|pdok> --bbox south,west,north,east --out <bestand>    (echte data, zie scripts/lib/geo.mjs)
  geo build <districtId>                              (ruwe data -> config/worlds/<wereld>/<district>.json)
  streetref <sources|points|collect|download|analyze|aerial|propose|proposals|accept|reject|apply|revert|images|coverage|report|qa>   (straatfoto's → wereldverbetering; zie docs/streetref.md)
  eval "<js>"                                         (voert JS uit tegen window.rc in headless game, zie CLAUDE.md)
  qa run [--scene naam] [--update-baseline] | qa compare | qa list`;
try{
  if(!group||group==='help')out(HELP);
  else if(group==='assets'){
    if(cmd==='search'){const {results,errors}=await searchAll(pos.join(' '),{type:flags.type||'model',providers:flags.source?String(flags.source).split(','):undefined,limit:+flags.limit||10});out({count:results.length,results:results.slice(0,+flags.limit||10),errors});}
    else if(cmd==='import'){const r=await importAsset(pos[0],{type:flags.type||'model',res:flags.res||'1k',category:flags.category,log:console.error});out({imported:r.record.id,files:r.record.files,dimensions:r.record.dimensions,cost:r.record.cost,warnings:r.warnings});}
    else if(cmd==='list'){const reg=await loadRegistry();out(reg.list({category:flags.category}).map(a=>({id:a.id,category:a.category,license:a.license.id,dimensions:a.dimensions,triangles:a.cost?.triangles})));}
    else if(cmd==='search-local'){out((await loadRegistry()).search(pos.join(' ')).map(a=>a.id));}
    else if(cmd==='info'){out((await loadRegistry()).get(pos[0])||'niet gevonden');}
    else if(cmd==='validate'){
      const reg=await loadRegistry();const res=reg.validate({checkFiles:p=>fsSyncExists(path.join(ROOT,'public',p))});
      out({assets:reg.map.size,issues:res});process.exitCode=res.some(r=>r.errors.length)?1:0;}
    else if(cmd==='import-vehicle'){
      const {importVehicleAsset}=await import('./lib/vehicle-import.mjs');
      const r=await importVehicleAsset(pos[0],{
        id:flags.id,name:flags.name,license:flags.license||'CC0',licenseUrl:flags['license-url']||'',
        author:flags.author||'onbekend',sourceUrl:flags.url||'',brand:flags.brand||'',modelName:flags.model||'',
        style:flags.style||'hatch',log:console.error});
      out({imported:r.record.id,record:r.record,warnings:r.warnings});
    }
    else if(cmd==='optimize'){
      const reg=await loadRegistry();const a=reg.get(pos[0]);if(!a)throw new Error('onbekend asset');
      const f=path.join(ROOT,'public',a.files.main);const meta=await optimizeModel(f,f+'.opt',{maxTex:+flags['max-tex']||1024});
      await fs.rename(f+'.opt',f);Object.assign(a,{dimensions:meta.dimensions,cost:meta.cost});await saveRegistry(reg);out(meta);}
    else out(HELP);
  }
  else if(group==='world'){
    if(cmd==='list')out(await listWorld({district:flags.district}));
    else if(cmd==='validate'){const r=await validateWorldFiles();out(r);process.exitCode=r.ok?0:1;}
    else if(cmd==='export'){out(await exportRuntimeWorld());}
    else out(HELP);
  }
  else if(group==='geo'){const g=await import('./lib/geo.mjs');out(await g.run(cmd,pos,flags));}
  else if(group==='streetref'){const g=await import('./lib/streetref/cli.mjs');out(await g.run(cmd,pos,flags));}
  else if(group==='eval'||group==='qa'){const m=await import('./lib/browser-cli.mjs');out(await m.run(group,cmd,pos,flags));}
  else out(HELP);
}catch(e){console.error('FOUT:',e.message);process.exit(1);}
import {existsSync} from 'node:fs';
function fsSyncExists(p){return existsSync(p);}
