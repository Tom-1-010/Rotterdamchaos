/* PDOK-luchtfoto (loodrecht, 8 cm) -> dakkleur per gebouw. Echte data i.p.v. aannames; onzeker bij klein oppervlak, schaduw of hoge gebouwen (dakverschuiving). */
import sharp from 'sharp';
import {DEV_ORIGIN_RD} from '../../../src/streetref/frames.js';
import {buildingsFromObjects} from '../../../src/streetref/match.js';
import {rgbToLab,toHex,deltaE} from '../../../src/streetref/vision.js';
import {pdokAerial} from './sources.mjs';
import {loadDb,saveDb} from './store.mjs';
import {loadWorld,worldObjects,DISTRICT_FILE} from './analyze.mjs';

const inside=(x,z,ring)=>{let c=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const [xi,zi]=ring[i],[xj,zj]=ring[j];if((zi>z)!==(zj>z)&&x<(xj-xi)*(z-zi)/(zj-zi)+xi)c=!c;}return c;};
const edgeDist=(x,z,ring)=>{let m=1e9;for(let i=0;i<ring.length;i++){const [ax,az]=ring[i],[bx,bz]=ring[(i+1)%ring.length],dx=bx-ax,dz=bz-az,L=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/L));m=Math.min(m,Math.hypot(x-ax-t*dx,z-az-t*dz));}return m;};
export async function run({district=DISTRICT_FILE,tileM=250,px=1250,log=console.error}={}){
  const b=buildingsFromObjects(worldObjects(await loadWorld())),db=await loadDb();void district;
  // dedupe: dezelfde voetafdruk kan onder meerdere BAG-id's staan; behandel per feature-id
  const toRD=([x,z])=>[DEV_ORIGIN_RD.x+x,DEV_ORIGIN_RD.y-z];
  let x1=1e12,y1=1e12,x2=-1e12,y2=-1e12;for(const bl of b)for(const p of bl.ring){const [X,Y]=toRD(p);x1=Math.min(x1,X);x2=Math.max(x2,X);y1=Math.min(y1,Y);y2=Math.max(y2,Y);}
  const tiles=[];for(let X=Math.floor(x1/tileM)*tileM;X<x2;X+=tileM)for(let Y=Math.floor(y1/tileM)*tileM;Y<y2;Y+=tileM)tiles.push([X,Y,X+tileM,Y+tileM]);
  const res=tileM/px,imgs=[];
  for(const t of tiles){const r=await pdokAerial.tile(t,{size:px});const {data}=await sharp(r.buffer).removeAlpha().raw().toBuffer({resolveWithObject:true});imgs.push({bbox:t,data});log(`luchtfoto-tegel ${t.join(',')} (${(r.buffer.length>>10)} kB)`);}
  const roofs={};
  for(const bl of b){
    const rd=bl.ring.map(toRD),cx=rd.reduce((s,p)=>s+p[0],0)/rd.length,cy=rd.reduce((s,p)=>s+p[1],0)/rd.length,tile=imgs.find(i=>cx>=i.bbox[0]&&cx<i.bbox[2]&&cy>=i.bbox[1]&&cy<i.bbox[3]);if(!tile)continue;
    const xs=rd.map(p=>p[0]),ys=rd.map(p=>p[1]),L=[];
    for(let X=Math.min(...xs);X<=Math.max(...xs);X+=0.6)for(let Y=Math.min(...ys);Y<=Math.max(...ys);Y+=0.6){
      if(X<tile.bbox[0]||X>=tile.bbox[2]||Y<tile.bbox[1]||Y>=tile.bbox[3])continue;
      if(!inside(X,Y,rd)||edgeDist(X,Y,rd)<1.2)continue;
      const ix=Math.floor((X-tile.bbox[0])/res),iy=Math.floor((tile.bbox[3]-Y)/res),i=(iy*px+ix)*3;L.push([tile.data[i],tile.data[i+1],tile.data[i+2]]);
    }
    if(L.length<12)continue;
    // mediaan in Lab; uitbijters (schoorstenen, bomen: groen) negeren
    const labs=L.map(c=>rgbToLab(...c));const med=[0,1,2].map(k=>labs.map(l=>l[k]).sort((a,b)=>a-b)[labs.length>>1]);
    const keep=L.filter((c,i)=>deltaE(labs[i],med)<18);if(keep.length<8)continue;
    const m=[0,1,2].map(k=>keep.reduce((s,c)=>s+c[k],0)/keep.length),area=L.length*0.36;
    let conf=0.62*Math.min(1,area/80)*(keep.length/L.length>0.6?1:0.7);if(bl.h>35)conf*=0.6;if(med[0]<14)conf*=0.5;
    roofs[bl.featureId]={hex:toHex(...m),confidence:+Math.min(0.75,conf).toFixed(3),area:Math.round(area),spread:+(1-keep.length/L.length).toFixed(2),h:bl.h,hs:bl.hs};
  }
  db.analysis['pdok-aerial.roofs']={imageId:'pdok-aerial.roofs',method:'aerial-median-lab',source:'pdok-aerial',layer:'Actueel_orthoHR',at:new Date().toISOString().slice(0,10),
    license:'open data (CC BY 4.0, Beeldmateriaal Nederland / PDOK)',targets:[],roofs,notes:['loodrecht; hoge gebouwen kunnen dakverschuiving tonen → lagere betrouwbaarheid']};
  await saveDb(db);return {tiles:tiles.length,roofsEstimated:Object.keys(roofs).length,buildings:b.length};
}
