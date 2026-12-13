import {polyhaven} from './polyhaven.js';
import {ambientcg} from './ambientcg.js';
import {sketchfab} from './sketchfab.js';
export const PROVIDERS={polyhaven,ambientcg,sketchfab};
/** Zoekt parallel over alle (of gekozen) providers; fouten per provider worden gemeld, niet gegooid. */
export async function searchAll(query,{type='model',providers=Object.keys(PROVIDERS),limit=10,fetch:f=fetch}={}){
  const results=[],errors=[];
  await Promise.all(providers.map(async name=>{
    const p=PROVIDERS[name];if(!p||!p.types.includes(type))return;
    try{results.push(...await p.search(query,{type,limit,fetch:f}));}catch(e){errors.push({provider:name,error:e.message});}
  }));
  return {results,errors};
}
