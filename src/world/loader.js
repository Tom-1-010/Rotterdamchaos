import districtsConfig from '../../config/districts.json';
import {WorldRegistry} from './registry.js';
import {AssetRegistry} from '../assets/registry.js';
import {createProjection} from './geo-rd.js';

/* Bouwt registry + districtdata uit config/districts.json en config/worlds/**.json (gebundeld door Vite, HMR in dev). */
const files=import.meta.glob('../../config/worlds/**/*.json',{import:'default'});   // lazy: alleen de gekozen wereld wordt geladen
export const WORLDS=districtsConfig.worlds;
export async function createWorld(worldId,assetRecords=[]){
  const w=WORLDS[worldId];if(!w)throw new Error('onbekende wereld '+worldId);
  const assets=new AssetRegistry(assetRecords);
  const registry=new WorldRegistry({districts:w.districts,assets});
  for(const d of Object.values(w.districts)){
    const loadFile=files['../../'+d.file];if(loadFile)registry.importDistrict(await loadFile());
  }
  const projection=w.projection?createProjection(w.projection.originRD):null;
  return {id:worldId,config:w,registry,assets,projection,seed:w.seed};
}
