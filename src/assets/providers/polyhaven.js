/* Poly Haven (CC0). API: https://api.polyhaven.com — geen sleutel nodig. Werkt in Node (fetch) en browser. */
export const POLYHAVEN_API='https://api.polyhaven.com';
const TYPE={hdri:'hdris',material:'textures',model:'models'};
const CATEGORY={hdri:'hdri',material:'material',model:'prop'};
async function getJSON(url,f=fetch){const r=await f(url,{headers:{'User-Agent':'rotterdamchaos-asset-manager'}});if(!r.ok)throw new Error(`${url} -> ${r.status}`);return r.json();}
export const polyhaven={
  name:'polyhaven',
  types:['hdri','material','model'],
  /** Zoek in assetlijst (client-side filter op id/naam/tags/categorieën). */
  async search(query,{type='model',limit=20,fetch:f=fetch}={}){
    const list=await getJSON(`${POLYHAVEN_API}/assets?t=${TYPE[type]}`,f);
    const terms=String(query||'').toLowerCase().split(/\s+/).filter(Boolean);
    return Object.entries(list).map(([id,a])=>({
      provider:'polyhaven',id,type,name:a.name,tags:a.tags||[],categories:a.categories||[],
      polycount:a.polycount,dimensionsM:a.dimensions?a.dimensions.map(v=>v/1000):undefined,authors:Object.keys(a.authors||{}),
      maxResolution:a.max_resolution
    })).filter(a=>{const hay=[a.id,a.name,...a.tags,...a.categories].join(' ').toLowerCase();return terms.every(t=>hay.includes(t));}).slice(0,limit);
  },
  async info(id,{fetch:f=fetch}={}){return getJSON(`${POLYHAVEN_API}/info/${id}`,f);},
  /** Lijst te downloaden bestanden voor gekozen resolutie. Retourneert [{url,path,size}] (path relatief aan asset-map). */
  async files(id,type,{res='1k',fetch:f=fetch}={}){
    const tree=await getJSON(`${POLYHAVEN_API}/files/${id}`,f),out=[];
    if(type==='hdri'){const e=tree.hdri?.[res]?.hdr;if(!e)throw new Error(`HDRI ${id} heeft geen ${res}`);out.push({url:e.url,path:`${id}_${res}.hdr`,size:e.size,role:'hdri'});}
    else if(type==='material'){
      for(const [map,byRes] of Object.entries(tree)){
        if(!byRes||typeof byRes!=='object'||!byRes[res])continue;
        const fmt=byRes[res].jpg||byRes[res].png;if(!fmt)continue;
        out.push({url:fmt.url,path:`${id}_${map.toLowerCase().replace(/[^a-z0-9]+/g,'_')}_${res}.${fmt.url.split('.').pop()}`,size:fmt.size,role:map});
      }
    }else{
      const g=tree.gltf?.[res]?.gltf;if(!g)throw new Error(`Model ${id} heeft geen glTF ${res}`);
      out.push({url:g.url,path:`${id}.gltf`,size:g.size,role:'gltf'});
      for(const [rel,inc] of Object.entries(g.include||{}))out.push({url:inc.url,path:rel,size:inc.size,role:'include'});
    }
    return out;
  },
  license:{id:'CC0',url:'https://polyhaven.com/license'},
  category:t=>CATEGORY[t]
};
