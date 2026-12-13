/* Referentiepunten langs het wegennetwerk (puur). Wegenbestand: [[x,z,y,lane,[buren],naam],…] (public/world/roads.json). */
import {chunkKey} from '../world/chunks.js';
import {compassFromLocal} from './frames.js';
const r2=v=>Math.round(v*100)/100;
/** Unieke bogen (i<j of eenrichting) uit de graaf. */
export function roadEdges(nodes){
  const seen=new Set(),out=[];
  nodes.forEach((n,i)=>{for(const j of n[4]||[]){const k=i<j?i+'_'+j:j+'_'+i;if(seen.has(k)||!nodes[j])continue;seen.add(k);out.push([i,j]);}});
  return out;
}
/** Zet een punt elke `spacing` meter (10..20) langs elke weg. Geeft deterministische ids `rp.<node>.<n>`.
    Punten dichter dan `minGap` bij een bestaand punt (kruisingen, parallelle rijrichtingen) worden overgeslagen. */
export function sampleRoadGraph(nodes,{spacing=15,minGap=null,chunkSize=128,bbox=null,street=null}={}){
  if(spacing<10||spacing>20)throw new Error('spacing moet tussen 10 en 20 m liggen');
  const gap=minGap??spacing*0.6,cell=Math.max(gap,4),grid=new Map(),pts=[];
  const key=(x,z)=>Math.floor(x/cell)+','+Math.floor(z/cell);
  const free=(x,z)=>{const cx=Math.floor(x/cell),cz=Math.floor(z/cell);for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){for(const p of grid.get((cx+a)+','+(cz+b))||[])if(Math.hypot(p.x-x,p.z-z)<gap)return false;}return true;};
  const inb=(x,z)=>!bbox||(x>=bbox.x1&&x<=bbox.x2&&z>=bbox.z1&&z<=bbox.z2);
  for(const [i,j] of roadEdges(nodes)){
    const a=nodes[i],b=nodes[j],name=a[5]||b[5]||'',L=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(street&&String(name).toLowerCase()!==String(street).toLowerCase())continue;
    if(L<0.5)continue;
    const heading=compassFromLocal(b[0]-a[0],b[1]-a[1]);
    const n=Math.max(1,Math.floor(L/spacing));
    for(let s=0;s<=n;s++){
      const t=n===0?0:Math.min(1,(s*spacing+spacing/2)/L);if(s*spacing+spacing/2>L&&s>0)break;
      const x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;
      if(!inb(x,z)||!free(x,z))continue;
      const p={id:`rp.${i}.${s}`,x:r2(x),z:r2(z),y:r2(a[2]+(b[2]-a[2])*t),street:name,heading:Math.round(heading),chunk:chunkKey(x,z,chunkSize)};
      pts.push(p);const k=key(x,z);(grid.get(k)||grid.set(k,[]).get(k)).push(p);
    }
  }
  return pts;
}
/** Kijkrichtingen waaruit beelden gewenst zijn per punt: langs de weg (beide kanten) + zijwaarts (gevels). */
export const wantedHeadings=p=>[p.heading,(p.heading+180)%360,(p.heading+90)%360,(p.heading+270)%360];
/** Beelddekking per punt: aantal kijkrichtingskwadranten dat gedekt is door beelden binnen `radius` m. */
export function coverage(points,images,{radius=30}={}){
  const cells=new Map(),cs=radius;
  for(const im of images){if(im.x==null)continue;const k=Math.floor(im.x/cs)+','+Math.floor(im.z/cs);(cells.get(k)||cells.set(k,[]).get(k)).push(im);}
  let covered=0;const perStreet={};
  const res=points.map(p=>{
    const cx=Math.floor(p.x/cs),cz=Math.floor(p.z/cs),near=[];
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const im of cells.get((cx+a)+','+(cz+b))||[])if(Math.hypot(im.x-p.x,im.z-p.z)<=radius)near.push(im);
    const quad=new Set(near.filter(i=>i.heading!=null).map(i=>Math.floor(((i.heading%360)+360)%360/90)));
    const c={id:p.id,images:near.length,quadrants:quad.size};if(near.length)covered++;
    const s=perStreet[p.street||'?']||(perStreet[p.street||'?']={points:0,covered:0,images:0});s.points++;if(near.length){s.covered++;s.images+=near.length;}
    return c;
  });
  return {points:points.length,covered,ratio:points.length?+(covered/points.length).toFixed(3):0,perStreet,detail:res};
}
