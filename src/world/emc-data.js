/* Erasmus MC — gegevens (public/world/emc/emc.json, gebouwd door tools/emc/build.mjs) en uitsnijden van het
   3D Rotterdam-fotomodel binnen de complex-voetafdrukken. Geen three nodig: werkt op geometry-attributen. */
export const EMC_URL=(import.meta.env?.BASE_URL??'/')+'world/emc/emc.json';
let promise=null;
export function loadEmcData(url){
  if(!promise)promise=fetch(url).then(r=>{if(!r.ok)throw new Error('emc.json '+r.status);return r.json();}).catch(e=>{console.warn('Erasmus MC-data niet geladen',e.message);return null;});
  return promise;
}
const inRing=(x,z,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const [xi,zi]=r[i],[xj,zj]=r[j];if((zi>z)!==(zj>z)&&x<(xj-xi)*(z-zi)/(zj-zi)+xi)c=!c;}return c;};
const segDist2=(x,z,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],l=dx*dx+dz*dz;let t=l?((x-a[0])*dx+(z-a[1])*dz)/l:0;t=Math.max(0,Math.min(1,t));const px=a[0]+t*dx-x,pz=a[1]+t*dz-z;return px*px+pz*pz;};
/** Zones voorbereiden: bbox per zone, marge `pad` meter rond de voetafdruk. */
export function prepareZones(zones,pad=.9){
  return zones.map(z=>{let x0=1e9,z0=1e9,x1=-1e9,z1=-1e9;for(const [x,y] of z.ring){x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,y);z1=Math.max(z1,y);}
    return {ring:z.ring,x0:x0-pad,z0:z0-pad,x1:x1+pad,z1:z1+pad,pad2:pad*pad};});
}
export function inZones(x,z,zones){
  for(const q of zones){
    if(x<q.x0||x>q.x1||z<q.z0||z>q.z1)continue;
    if(inRing(x,z,q.ring))return true;
    const r=q.ring;for(let i=0,j=r.length-1;i<r.length;j=i++)if(segDist2(x,z,r[j],r[i])<q.pad2)return true;
  }
  return false;
}
/** Verwijdert driehoeken waarvan het zwaartepunt (x,z) in een zone valt. Werkt in-place op een niet-geïndexeerde of geïndexeerde BufferGeometry
    (position = wereldcoördinaten). Geeft het aantal verwijderde driehoeken terug. Groepen (materialen) blijven consistent. */
export function cullGeometry(geo,zones){
  if(!zones.length)return 0;
  return cullGeometryBy(geo,(x,y,z)=>inZones(x,z,zones));
}
/** Idem met een eigen test op het zwaartepunt (x,y,z), bijv. begaanbare interieurs. */
export function cullGeometryBy(geo,pred){
  const pos=geo.attributes.position,idx=geo.index;
  if(!pos)return 0;
  const tri=idx?idx.count/3:pos.count/3,get=idx?(i=>idx.getX(i)):(i=>i);
  const keep=new Uint8Array(tri);let removed=0;
  for(let t=0;t<tri;t++){
    const a=get(t*3),b=get(t*3+1),c=get(t*3+2);
    const x=(pos.getX(a)+pos.getX(b)+pos.getX(c))/3,y=(pos.getY(a)+pos.getY(b)+pos.getY(c))/3,z=(pos.getZ(a)+pos.getZ(b)+pos.getZ(c))/3;
    if(pred(x,y,z,t))removed++;else keep[t]=1;
  }
  if(!removed)return 0;
  const groups=geo.groups.length?geo.groups:[{start:0,count:tri*3,materialIndex:0}];
  const newIdx=[],newGroups=[];
  for(const g of groups){
    const s=newIdx.length;
    for(let t=g.start/3;t<(g.start+g.count)/3;t++)if(keep[t])newIdx.push(get(t*3),get(t*3+1),get(t*3+2));
    if(newIdx.length>s)newGroups.push({start:s,count:newIdx.length-s,materialIndex:g.materialIndex});
  }
  const hadGroups=geo.groups.length>0;
  geo.setIndex(newIdx);geo.clearGroups();
  if(hadGroups)for(const g of newGroups)geo.addGroup(g.start,g.count,g.materialIndex);
  return removed;
}
