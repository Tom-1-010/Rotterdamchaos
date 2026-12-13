import * as THREE from 'three';
/* MaterialLibrary: benoemde, herbruikbare (gedeelde) materialen; toepassen op objecten via id.
   Config: {id, color, roughness, metalness, emissive, opacity, asset (material-asset-id), repeat:[u,v]} */
export class MaterialLibrary{
  constructor(loader=null){this.loader=loader;this.map=new Map();}
  create(cfg){
    const id=cfg.id||`mat.${this.map.size+1}`;
    let m;
    if(cfg.asset&&this.loader){m=this.loader.loadMaterial(cfg.asset,{repeat:cfg.repeat||[1,1]}).clone();}
    else m=new THREE.MeshStandardMaterial();
    if(cfg.color!==undefined)m.color=new THREE.Color(cfg.color);
    if(cfg.roughness!==undefined)m.roughness=cfg.roughness;if(cfg.metalness!==undefined)m.metalness=cfg.metalness;
    if(cfg.emissive!==undefined){m.emissive=new THREE.Color(cfg.emissive);m.emissiveIntensity=cfg.emissiveIntensity??1;}
    if(cfg.opacity!==undefined&&cfg.opacity<1){m.transparent=true;m.opacity=cfg.opacity;}
    m.name=id;m.userData.libraryId=id;m.userData.config=cfg;this.map.set(id,m);return {id,material:m};
  }
  get(id){return this.map.get(id)||null;}
  list(){return [...this.map.entries()].map(([id,m])=>({id,config:m.userData.config}));}
  /** Wijs materiaal toe aan alle meshes van `object` (optioneel enkel op meshnaam). */
  apply(object,materialId,{meshName=null}={}){
    const m=this.get(materialId);if(!m)throw new Error(`Onbekend materiaal: ${materialId}`);let n=0;
    object.traverse(o=>{if(o.isMesh&&(!meshName||o.name===meshName)){o.material=m;o.userData.materialId=materialId;n++;}});
    return n;
  }
  remove(id){const m=this.map.get(id);if(m){m.dispose();this.map.delete(id);}}
}
