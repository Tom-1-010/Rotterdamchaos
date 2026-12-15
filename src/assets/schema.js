/* Assetrecord-schema + validatie. Pure functies (Node + browser). Eén record per asset in public/assets/registry.json. */
export const ASSET_CATEGORIES=['building','bridge','vehicle','character','vegetation','furniture','prop','material','hdri','audio','animation','terrain','water'];
export const ASSET_FORMATS=['glb','gltf','hdr','exr','jpg','png','webp','ktx2','ogg','mp3','wav','json'];
export const OPEN_LICENSES=['CC0','CC-BY','CC-BY-SA','MIT','Apache-2.0','OGL','PD','Rijksdienst-open-data','CC-BY-4.0','Meshy-Pro',
  // Door de projecteigenaar via Meshy gegenereerd uit eigen referentiebeelden; zie docs/POLITIE.md
  'Meshy-Generated',
  // Privé/niet-commercieel project (keuze van de eigenaar, dec. 2026): ook niet-commerciële en Sketchfab-standaardlicenties,
  // altijd met maker en bron in license.attribution
  'CC-BY-NC','CC-BY-NC-SA','CC-BY-ND','CC-BY-NC-ND','Sketchfab-Standard'];
export const BUDGETS={maxTrianglesProp:20000,maxTrianglesVehicle:60000,maxTrianglesBuilding:150000,maxTextureBytes:8*1024*1024};

/** Volledige recordvorm (alle velden documenteren; ontbrekende optionele velden mogen weg). */
export const ASSET_TEMPLATE={
  id:'polyhaven.brick_wall_001',category:'material',name:'',
  source:{provider:'polyhaven',url:'',author:'',retrieved:''},
  license:{id:'CC0',url:'',attribution:''},
  files:{main:'assets/materials/brick_wall_001/'},   // paden relatief aan public/
  dimensions:{width:1,height:1,depth:1},             // werkelijke meters (bounding box)
  materials:[],textures:[],                           // namen/pad per PBR-map
  lods:[],                                            // [{file,distance,triangles}]
  colliders:[],                                       // [{type:'box'|'convex'|'mesh',size:[x,y,z],offset:[x,y,z]}]
  animations:[],                                      // [{name,duration,loop}]
  cost:{triangles:0,drawCalls:1,textureBytes:0,fileBytes:0},
  tags:[]
};
const isNum=n=>typeof n==='number'&&Number.isFinite(n);
export function validateAsset(a,{checkFiles=null}={}){
  const e=[],w=[];
  if(!a||typeof a!=='object')return {errors:['record is geen object'],warnings:[]};
  if(!/^[a-z0-9]+(\.[a-z0-9_\-]+)+$/.test(a.id||''))e.push(`id "${a.id}" moet de vorm provider.naam hebben (kleine letters/cijfers/_-)`);
  if(!ASSET_CATEGORIES.includes(a.category))e.push(`categorie "${a.category}" onbekend`);
  if(!a.source?.provider)e.push('source.provider ontbreekt');
  if(!a.license?.id)e.push('license.id ontbreekt (geen asset zonder bekende licentie)');
  else if(!OPEN_LICENSES.includes(a.license.id))e.push(`licentie "${a.license.id}" staat niet op de toegestane lijst`);
  else if(a.license.id!=='CC0'&&a.license.id!=='PD'&&!a.license.attribution)w.push('licentie vereist naamsvermelding: vul license.attribution in');
  if(!a.files||!a.files.main)e.push('files.main ontbreekt');
  if(a.dimensions){for(const k of ['width','height','depth'])if(!isNum(a.dimensions[k])||a.dimensions[k]<=0)e.push(`dimensions.${k} moet > 0 zijn (meters)`);}
  else if(['building','bridge','vehicle','character','vegetation','furniture','prop'].includes(a.category))e.push('dimensions ontbreken (werkelijke afmetingen in meters verplicht voor 3D-assets)');
  const tri=a.cost?.triangles??0;
  const cap=a.category==='vehicle'?BUDGETS.maxTrianglesVehicle:a.category==='building'||a.category==='bridge'?BUDGETS.maxTrianglesBuilding:BUDGETS.maxTrianglesProp;
  if(tri>cap)w.push(`${tri} driehoeken overschrijdt budget ${cap} voor ${a.category}; maak LOD's of optimaliseer`);
  if((a.cost?.textureBytes??0)>BUDGETS.maxTextureBytes)w.push('texturegeheugen boven budget');
  for(const c of a.colliders||[])if(!['box','convex','mesh','sphere','capsule'].includes(c.type))e.push(`collider-type "${c.type}" onbekend`);
  if(checkFiles){const m=checkFiles(a.files.main);if(!m)e.push(`bestand ontbreekt: ${a.files.main}`);}
  return {errors:e,warnings:w};
}
