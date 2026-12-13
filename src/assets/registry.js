import {validateAsset} from './schema.js';
/* AssetRegistry: bron van waarheid voor alle externe assets (public/assets/registry.json).
   Pure data-klasse: zelfde code in Node (CLI/tests) en browser (editor, AssetLoader). */
export class AssetRegistry{
  constructor(records=[]){this.map=new Map();for(const r of records)this.map.set(r.id,r);}
  static fromJSON(json){const d=typeof json==='string'?JSON.parse(json):json;return new AssetRegistry(d.assets||[]);}
  toJSON(){return {version:1,assets:[...this.map.values()].sort((a,b)=>a.id.localeCompare(b.id))};}
  has(id){return this.map.has(id);}
  get(id){return this.map.get(id)||null;}
  list(filter={}){
    return [...this.map.values()].filter(a=>(!filter.category||a.category===filter.category)&&(!filter.provider||a.source.provider===filter.provider)&&(!filter.tag||(a.tags||[]).includes(filter.tag)));
  }
  /** Eenvoudige tekstzoekopdracht over id, naam, tags, categorie. */
  search(query){
    const terms=String(query||'').toLowerCase().split(/\s+/).filter(Boolean);
    if(!terms.length)return this.list();
    return this.list().map(a=>{
      const hay=[a.id,a.name,a.category,...(a.tags||[])].join(' ').toLowerCase();
      const score=terms.reduce((s,t)=>s+(hay.includes(t)?1:0),0);
      return {a,score};
    }).filter(x=>x.score===terms.length).map(x=>x.a);
  }
  register(record,opts){
    const {errors,warnings}=validateAsset(record,opts);
    if(errors.length)throw new Error(`Asset ${record?.id} ongeldig: ${errors.join('; ')}`);
    this.map.set(record.id,record);return {record,warnings};
  }
  remove(id){return this.map.delete(id);}
  validate(opts){const out=[];for(const a of this.map.values()){const r=validateAsset(a,opts);if(r.errors.length||r.warnings.length)out.push({id:a.id,...r});}return out;}
  /** Totale kosten van een set asset-id's (voor performancebudget). */
  cost(ids){return ids.reduce((c,id)=>{const a=this.get(id);if(!a)return c;c.triangles+=a.cost?.triangles||0;c.textureBytes+=a.cost?.textureBytes||0;c.fileBytes+=a.cost?.fileBytes||0;return c;},{triangles:0,textureBytes:0,fileBytes:0});}
}
