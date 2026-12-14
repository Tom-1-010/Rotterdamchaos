/* Koppeling foto <-> gebouw/weg (puur). Alles in één lokaal stelsel (x oost, z zuid). */
import {compassFromLocal,angDiff} from './frames.js';
/** Gebouwlijst uit een district (geo-layer 'buildings'-objecten) -> [{id,ring(abs),h,hs,cx,cz,objectId,featureId}] */
export function buildingsFromObjects(objects){
  const out=[];
  for(const o of objects){
    if(o.kind!=='building'||!o.props?.features)continue;
    for(const f of o.props.features){
      const ring=f.ring.map(([x,z])=>[x+o.position[0],z+o.position[2]]);
      let cx=0,cz=0;for(const [x,z] of ring){cx+=x;cz+=z;}
      out.push({id:f.id,objectId:o.id,featureId:f.id,ring,h:f.h,hs:f.hs,fc:f.fc,cx:cx/ring.length,cz:cz/ring.length});
    }
  }
  return out;
}
export function pointInPolygon(x,z,ring){let c=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const [xi,zi]=ring[i],[xj,zj]=ring[j];if((zi>z)!==(zj>z)&&x<(xj-xi)*(z-zi)/(zj-zi)+xi)c=!c;}return c;}
/** Eerste snijpunt van een straal (camera,kompasrichting) met een polygoon; geeft afstand of null.
    Een camera BINNEN de voetafdruk (GPS-afwijking, arcade/onderdoorgang) levert geen treffer: het uitgangspunt van de straal is dan niet betrouwbaar. */
export function rayPolygon(ox,oz,deg,ring){
  if(pointInPolygon(ox,oz,ring))return null;
  const r=deg*Math.PI/180,dx=Math.sin(r),dz=-Math.cos(r);let best=null;
  for(let i=0;i<ring.length;i++){
    const [ax,az]=ring[i],[bx,bz]=ring[(i+1)%ring.length],ex=bx-ax,ez=bz-az,den=dx*ez-dz*ex;if(Math.abs(den)<1e-9)continue;
    const t=((ax-ox)*ez-(az-oz)*ex)/den,u=((ax-ox)*dz-(az-oz)*dx)/den;
    if(t>0.5&&u>=0&&u<=1&&(best===null||t<best))best=t;
  }
  return best;
}
/** Welk gebouw ziet een camera? Schiet stralen over het beeldveld; geeft per gebouw afstand + hoekspan (graden t.o.v. beeldmidden). */
export function visibleBuildings(cam,buildings,{hfov=65,maxDist=180,rays=41}={}){
  const hits=new Map();
  for(let k=0;k<rays;k++){
    const off=-hfov/2+hfov*k/(rays-1),deg=(cam.heading+off+360)%360;let bestD=Infinity,bestB=null;
    for(const b of buildings){
      if(Math.hypot(b.cx-cam.x,b.cz-cam.z)>maxDist+120)continue;
      const d=rayPolygon(cam.x,cam.z,deg,b.ring);if(d!==null&&d<bestD&&d<=maxDist){bestD=d;bestB=b;}
    }
    if(bestB){const h=hits.get(bestB.id)||{building:bestB,dist:bestD,offs:[],rays:0};h.rays++;h.offs.push(off);h.dist=Math.min(h.dist,bestD);hits.set(bestB.id,h);}
  }
  return [...hits.values()].map(h=>({building:h.building,distance:+h.dist.toFixed(1),rays:h.rays,share:+(h.rays/rays).toFixed(3),
    spanFrac:[(Math.min(...h.offs)+hfov/2)/hfov,(Math.max(...h.offs)+hfov/2)/hfov]})).sort((a,b)=>b.share-a.share);
}
/** Als de kijkrichting onbekend is: kies de richting naar het dichtstbijzijnde gebouw (lage betrouwbaarheid). */
export function guessHeading(cam,buildings,maxDist=120){
  let best=null;for(const b of buildings){const d=Math.hypot(b.cx-cam.x,b.cz-cam.z);if(d<maxDist&&(!best||d<best.d))best={d,b};}
  return best?{heading:compassFromLocal(best.b.cx-cam.x,best.b.cz-cam.z),distance:best.d,building:best.b.id}:null;
}
export const bearingOk=(a,b,tol=45)=>Math.abs(angDiff(a,b))<=tol;
/** Dichtstbijzijnde wegpunt (straatnaam) bij een positie. */
export function nearestPoint(points,x,z,maxD=60){let best=null,bd=maxD;for(const p of points){const d=Math.hypot(p.x-x,p.z-z);if(d<bd){bd=d;best=p;}}return best?{point:best,distance:+bd.toFixed(1)}:null;}
/** Rondom-scan (1°-stappen): per gebouw de azimutbereiken waarin het het dichtstbijzijnde gebouw is. Voor 360°-panorama's. */
export function azimuthSpans(cam,buildings,{maxDist=150}={}){
  const near=buildings.filter(b=>Math.hypot(b.cx-cam.x,b.cz-cam.z)<maxDist+150),hit=new Array(360).fill(null),by=new Map();
  for(let a=0;a<360;a++){let bd=Infinity,bb=null;for(const b of near){const d=rayPolygon(cam.x,cam.z,a,b.ring);if(d!==null&&d<bd&&d<=maxDist){bd=d;bb=b;}}hit[a]=bb?{b:bb,d:bd}:null;}
  for(let a=0;a<360;a++){const h=hit[a];if(!h)continue;const e=by.get(h.b.id)||by.set(h.b.id,{building:h.b,az:[],dist:Infinity}).get(h.b.id);e.az.push(a);e.dist=Math.min(e.dist,h.d);}
  const out=[];
  for(const e of by.values()){ // langste aaneengesloten reeks (met wrap)
    const s=new Set(e.az);let best=[0,0];
    for(let a=0;a<360;a++){if(s.has(a)&&!s.has((a+359)%360)){let l=0;while(s.has((a+l)%360)&&l<360)l++;if(l>best[1])best=[a,l];}}
    if(best[1]>=4)out.push({building:e.building,distance:+e.dist.toFixed(1),from:best[0],width:best[1]});
  }
  return out.sort((a,b)=>b.width-a.width);
}
