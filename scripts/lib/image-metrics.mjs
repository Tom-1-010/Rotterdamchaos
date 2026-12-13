/* Beeldanalyse voor visuele kwaliteitscontrole: luminantie, contrast, clipping, kleurrijkheid, randdichtheid + pixel-diff. */
import {PNG} from 'pngjs';
import pixelmatch from 'pixelmatch';
import fs from 'node:fs';

export const readPng=p=>PNG.sync.read(fs.readFileSync(p));
export function analyze(png){
  const {width:w,height:h,data}=png;const n=w*h;
  const luma=new Float32Array(n);let sum=0,sum2=0,clippedHi=0,clippedLo=0,satSum=0;
  for(let i=0;i<n;i++){
    const r=data[i*4]/255,g=data[i*4+1]/255,b=data[i*4+2]/255;
    const y=.2126*r+.7152*g+.0722*b;luma[i]=y;sum+=y;sum2+=y*y;
    if(y>.97)clippedHi++;if(y<.02)clippedLo++;
    const mx=Math.max(r,g,b),mn=Math.min(r,g,b);satSum+=mx?(mx-mn)/mx:0;
  }
  const mean=sum/n,std=Math.sqrt(Math.max(0,sum2/n-mean*mean));
  // Sobel-randdichtheid (fractie pixels met sterke gradiënt) = maat voor detail/scherpte
  let edges=0;
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x;
    const gx=-luma[i-w-1]-2*luma[i-1]-luma[i+w-1]+luma[i-w+1]+2*luma[i+1]+luma[i+w+1];
    const gy=-luma[i-w-1]-2*luma[i-w]-luma[i-w+1]+luma[i+w-1]+2*luma[i+w]+luma[i+w+1];
    if(Math.hypot(gx,gy)>.25)edges++;
  }
  // horizontale detailverdeling: boven/midden/onder (detecteert lege hemel of lege grond)
  const band=k=>{let s=0;const y0=Math.floor(h*k/3),y1=Math.floor(h*(k+1)/3);for(let y=y0;y<y1;y++)for(let x=0;x<w;x++)s+=luma[y*w+x];return s/((y1-y0)*w);};
  return {meanLuma:+mean.toFixed(4),contrast:+std.toFixed(4),clippedHigh:+(clippedHi/n).toFixed(4),clippedLow:+(clippedLo/n).toFixed(4),
    saturation:+(satSum/n).toFixed(4),edgeDensity:+(edges/n).toFixed(4),bands:[band(0),band(1),band(2)].map(v=>+v.toFixed(3))};
}
export function diff(a,b,diffPath){
  if(a.width!==b.width||a.height!==b.height)return {mismatchPercent:100,reason:'andere afmetingen'};
  const out=new PNG({width:a.width,height:a.height});
  const px=pixelmatch(a.data,b.data,out.data,a.width,a.height,{threshold:.12,includeAA:false});
  if(diffPath)fs.writeFileSync(diffPath,PNG.sync.write(out));
  return {mismatchPercent:+(px/(a.width*a.height)*100).toFixed(3)};
}
/** Controleert absolute kwaliteitsdrempels; retourneert lijst bevindingen met verbeterhint. */
export function judge(m,th){
  const f=[];
  if(m.meanLuma<th.meanLumaMin)f.push({issue:'te donker',hint:'belichting/exposure of lampen verhogen (rc.lighting.set exposure, sunIntensityScale)'});
  if(m.meanLuma>th.meanLumaMax)f.push({issue:'te licht',hint:'exposure verlagen of reflecties/emissive controleren'});
  if(m.contrast<th.contrastMin)f.push({issue:'laag contrast / vlak beeld',hint:'materialen met normal/roughness-detail, schaduwen en AO controleren; mist te dicht?'});
  if(m.clippedHigh>th.clippedMax)f.push({issue:'overbelicht ('+(m.clippedHigh*100).toFixed(1)+'% clipping)',hint:'zon-intensiteit/emissive/bloem; tonemapping exposure'});
  if(m.edgeDensity<th.edgeDensityMin)f.push({issue:'weinig detail (randdichtheid '+m.edgeDensity+')',hint:'geometrische detaillering of echte PBR-assets i.p.v. vlakke canvastexturen'});
  return f;
}
