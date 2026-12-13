/* Sketchfab Data/Download API. Download VEREIST een API-token (env SKETCHFAB_TOKEN); zonder token alleen zoeken.
   Licenties verschillen per model: er wordt alleen geïmporteerd als de licentie in OPEN_LICENSES staat (CC0/CC-BY..).
   Let op: de sandbox-allowlist bevat api.sketchfab.com mogelijk niet; dan faalt de aanroep met een proxy-melding. */
export const SKETCHFAB_API='https://api.sketchfab.com/v3';
export const sketchfab={
  name:'sketchfab',
  types:['model'],
  async search(query,{limit=20,downloadable=true,license='cc0',fetch:f=fetch}={}){
    const url=`${SKETCHFAB_API}/search?type=models&q=${encodeURIComponent(query)}&downloadable=${downloadable}&count=${limit}${license?`&license=${license}`:''}`;
    const r=await f(url);if(!r.ok)throw new Error(`${url} -> ${r.status}`);const d=await r.json();
    return d.results.map(m=>({provider:'sketchfab',id:m.uid,type:'model',name:m.name,tags:(m.tags||[]).map(t=>t.name),categories:(m.categories||[]).map(c=>c.name),polycount:m.faceCount,license:m.license?.slug,authors:[m.user?.displayName]}));
  },
  async downloadInfo(uid,{token=process.env.SKETCHFAB_TOKEN,fetch:f=fetch}={}){
    if(!token)throw new Error('SKETCHFAB_TOKEN ontbreekt: download niet mogelijk zonder authenticatie');
    const r=await f(`${SKETCHFAB_API}/models/${uid}/download`,{headers:{Authorization:`Token ${token}`}});
    if(!r.ok)throw new Error(`Sketchfab download ${r.status}`);return r.json(); // {gltf:{url,size,expires}}
  }
};
