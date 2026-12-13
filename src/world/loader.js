import districtsConfig from '../../config/districts.json';
import {WorldRegistry} from './registry.js';
import {AssetRegistry} from '../assets/registry.js';
import {createProjection} from './geo.js';

/* Bouwt registry + districtdata uit config/districts.json en config/worlds/**.json (gebundeld door Vite, HMR in dev). */
const files=import.meta.glob('../../config/worlds/**/*.json',{eager:true,import:'default'});
export const WORLDS=districtsConfig.worlds;
export function createWorld(worldId,assetRecords=[]){
  const w=WORLDS[worldId];if(!w)throw new Error('onbekende wereld '+worldId);
  const assets=new AssetRegistry(assetRecords);
  const registry=new WorldRegistry({districts:w.districts,assets});
  for(const [id,d] of Object.entries(w.districts)){
    const data=files['../../'+d.file];if(data)registry.importDistrict(data);
  }
  const projection=w.projection?createProjection(w.projection.originRD):null;
  return {id:worldId,config:w,registry,assets,projection,seed:w.seed};
}
