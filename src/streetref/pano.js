/* Equirectangulaire panorama's: kijkrichting schatten door de waargenomen skyline te vergelijken met de skyline die uit de
   gebouwgeometrie volgt (puur). Commons-spiegels van Mapillary-panorama's bevatten geen kijkrichting; dit geeft er een met expliciete score.
   Alleen een resultaat met voldoende correlatie én duidelijke piek wordt gebruikt; anders blijft de kijkrichting onbekend. */
import {rayPolygon} from './match.js';
import {rgbToHsv} from './vision.js';
const D2R=Math.PI/180;
/** Voorspelde skyline-elevatie (graden) per azimut 0..359 (kompas) vanuit camera {x,z} met ooghoogte camH. */
export function predictSkyline(cam,buildings,{camH=2.5,maxDist=400}={}){
  const out=new Float32Array(360),near=buildings.filter(b=>Math.hypot(b.cx-cam.x,b.cz-cam.z)<maxDist+150);
  for(let a=0;a<360;a++){let best=0;
    for(const b of near){const d=rayPolygon(cam.x,cam.z,a,b.ring);if(d!==null&&d<=maxDist){const e=Math.atan2(Math.max(0,b.h-camH),d)/D2R;if(e>best)best=e;}}
    out[a]=best;}
  return out;
}
/** Waargenomen skyline uit een equirect-beeld: per azimutkolom (360) de elevatie van de bovenrand van niet-lucht. Beeld: {data,width,height,channels}. */
export function observeSkyline(img){
  const {data,width:W,height:H,channels:C}=img,out=new Float32Array(360);
  const isSky=(r,g,b)=>{const [h,s,v]=rgbToHsv(r,g,b);return (h>180&&h<260&&s<0.6&&v>0.45)||(s<0.2&&v>0.62);};
  for(let a=0;a<360;a++){
    const x=Math.min(W-1,Math.floor((a+0.5)/360*W));let row=Math.floor(H*0.5),run=0;
    // schuif van boven (zenit) naar de horizon: zolang lucht → verder; eerste aaneengesloten niet-lucht blok van ≥4 rijen = skyline
    for(let y=0;y<Math.floor(H*0.5);y++){const i=(y*W+x)*C;if(isSky(data[i],data[i+1],data[i+2])){run=0;row=y+1;}else{run++;if(run>=Math.max(3,H/120)){row=y-run+1;break;}}row=Math.min(row,Math.floor(H*0.5));}
    out[a]=Math.max(0,90-180*row/H);
  }
  return out;
}
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
/** Beste yaw (graden) zodat obs[(a+yaw)%360] ≈ pred[a]. Het panorama-kolomindex 0 ligt dan op kompas `yaw` (centrum-kolom = naar voren). Retourneert {yaw,r,margin,mae}. */
export function estimateYaw(obs,pred){
  const o=Array.from(obs,v=>Math.min(v,70)),p=Array.from(pred,v=>Math.min(v,70)),mp=mean(p),vp=Math.sqrt(mean(p.map(v=>(v-mp)**2)))||1e-6;
  const sc=[];
  for(let s=0;s<360;s++){let xs=0,mo=0;const ro=[];for(let a=0;a<360;a++)ro.push(o[(a+s)%360]);mo=mean(ro);const vo=Math.sqrt(mean(ro.map(v=>(v-mo)**2)))||1e-6;
    for(let a=0;a<360;a++)xs+=(ro[a]-mo)*(p[a]-mp);const r=xs/360/(vo*vp);sc.push(r);}
  let b=0;for(let s=1;s<360;s++)if(sc[s]>sc[b])b=s;
  let second=-1;for(let s=0;s<360;s++){const d=Math.min(Math.abs(s-b),360-Math.abs(s-b));if(d>20&&sc[s]>second)second=sc[s];}
  // MAE bij beste uitlijning
  let mae=0;for(let a=0;a<360;a++)mae+=Math.abs(o[(a+b)%360]-p[a]);
  return {shift:b,r:+sc[b].toFixed(3),margin:+(sc[b]-second).toFixed(3),mae:+(mae/360).toFixed(2),variation:+vp.toFixed(2)};
}
/** Compass-azimut van panorama-kolom: kolom x (0..W) ↔ azimut = (x/W*360 − shift) mod 360 als kolom 0 op kompas −shift ligt. Zie `columnRangeForAzimuth`. */
export const accept=(e,{minR=0.55,minMargin=0.12,minVariation=3}={})=>e.r>=minR&&e.margin>=minMargin&&e.variation>=minVariation;
/** Kolombereik (0..1) in het panorama voor een azimutbereik [a0,a1] (kompas, a1>a0 na unwrap) gegeven shift. Kan wrappen → twee bereiken. */
export function columnRanges(a0,a1,shift){
  const span=((a1-a0)%360+360)%360||360,s=(((a0+shift)%360)+360)%360,e=s+span;
  return e<=360?[[s/360,e/360]]:[[s/360,1],[0,(e-360)/360]];
}
/** Het verband: obs[(a+shift)%360] ≙ pred[a] ⇒ kompas a ↔ kolom (a+shift) mod 360. */
