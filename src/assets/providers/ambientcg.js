/* ambientCG (CC0) API v3: https://ambientcg.com/api/v3/assets — geen sleutel nodig. Levert PBR-materialen (zip met jpg/png-maps). */
export const AMBIENTCG_API='https://ambientcg.com/api/v3/assets';
export const ambientcg={
  name:'ambientcg',
  types:['material','hdri','model'],
  async search(query,{type='material',limit=20,fetch:f=fetch}={}){
    const t={material:'material',hdri:'hdri',model:'3dmodel'}[type]||type;
    const url=`${AMBIENTCG_API}?q=${encodeURIComponent(query||'')}&type=${t}&limit=${limit}&include=tags,downloads`;
    const r=await f(url,{headers:{'User-Agent':'rotterdamchaos-asset-manager'}});if(!r.ok)throw new Error(`${url} -> ${r.status}`);
    const d=await r.json();
    return (d.assets||[]).map(a=>({provider:'ambientcg',id:a.id,type,name:a.id,tags:a.tags||[],categories:[],downloads:(a.downloads||[]).map(x=>({attributes:x.attributes,url:x.url,size:x.size}))}));
  },
  /** Exacte lookup op asset-id (bv. Bricks075A). */
  async get(id,{fetch:f=fetch}={}){
    const url=`${AMBIENTCG_API}?id=${encodeURIComponent(id)}&include=tags,downloads`;
    const r=await f(url,{headers:{'User-Agent':'rotterdamchaos-asset-manager'}});if(!r.ok)throw new Error(`${url} -> ${r.status}`);
    const a=(await r.json()).assets?.[0];if(!a)return null;
    return {provider:'ambientcg',id:a.id,type:'material',name:a.id,tags:a.tags||[],categories:[],downloads:(a.downloads||[]).map(x=>({attributes:x.attributes,url:x.url,size:x.size}))};
  },
  /** Kies download met gevraagde resolutie (bv. "1K-JPG"). */
  pick(asset,{res='1K',format='JPG'}={}){
    const want=`${res.toUpperCase()}-${format.toUpperCase()}`;
    return (asset.downloads||[]).find(d=>d.attributes===want)||null;
  },
  license:{id:'CC0',url:'https://docs.ambientcg.com/license/'}
};
