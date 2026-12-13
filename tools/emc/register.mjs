#!/usr/bin/env node
/* Registreert de Erasmus MC-gebouwen als permanente wereldobjecten in config/worlds/legacy/legacy-all.json
   (procedural 'emc.building', props.pand). Bestaande objecten (zelfde props.pand) blijven onaangeroerd, id's worden nooit hergebruikt.
   Gebruik: node tools/emc/register.mjs */
import fs from 'node:fs/promises';
import path from 'node:path';
import {loadWorld} from '../../scripts/lib/world.mjs';
import {ROOT} from '../../scripts/lib/assets.mjs';
import {formatDistrictJSON} from '../../src/world/format.js';
const emc=JSON.parse(await fs.readFile(path.join(ROOT,'public/world/emc/emc.json'),'utf8'));
const {reg,config}=await loadWorld('legacy');
/* Gevelopschriften (geschatte plaats/hoogte; zie docs/emc/EMC.md 'Resterende afwijkingen') */
const SIGNS={'07315':{text:'Erasmus MC',facing:'E',height:26,width:18,aspect:6},'31236':{text:'Erasmus MC',facing:'S',height:92,width:22,aspect:6},'78088':{text:'Sophia Kinderziekenhuis',facing:'E',height:20,width:26,aspect:9,color:'#ffd23f'}};
const district='legacy-all';let added=0;
for(const b of emc.buildings){
  const old=reg.listObjects({district,kind:'building'}).find(o=>o.proc==='emc.building'&&o.props?.pand===b.short);
  if(old){if(SIGNS[b.short]&&!old.props.sign)reg.updateObject(old.id,{props:{sign:SIGNS[b.short]}});continue;}
  reg.addObject({kind:'building',proc:'emc.building',name:b.name,position:[b.center[0],0,b.center[1]],props:{pand:b.short,bag:b.id,style:b.style,...(SIGNS[b.short]?{sign:SIGNS[b.short]}:{})},tags:['erasmusmc','bag-lod22'],lod:{maxDistance:0}},{district});added++;
}
await fs.writeFile(path.join(ROOT,config.districts[district].file),formatDistrictJSON(reg.export(district)));
console.log('toegevoegd',added,'totaal',reg.listObjects({district}).length);
