/* Lokale beeldanalyse op ruwe RGB-pixels (puur, geen sharp/DOM). Heuristische computer vision — GEEN objectherkenning:
   schat gevelkleur (Lab-cluster in de middenband van de uitsnede), lucht-/groen-/wegaandeel, belichting en een opening-proxy (ramen/deuren).
   Betrouwbaarheid is daarom begrensd (<= MAX_CV_CONF). Personen of kentekens worden niet herkend of opgeslagen. */
export const MAX_CV_CONF=0.7;
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
export function rgbToHsv(r,g,b){const mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn;let h=0;
  if(d){if(mx===r)h=((g-b)/d)%6;else if(mx===g)h=(b-r)/d+2;else h=(r-g)/d+4;h*=60;if(h<0)h+=360;}
  return [h,mx?d/mx:0,mx/255];}
const lin=c=>{c/=255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;};
export function rgbToLab(r,g,b){
  const R=lin(r),G=lin(g),B=lin(b),X=(0.4124*R+0.3576*G+0.1805*B)/0.95047,Y=0.2126*R+0.7152*G+0.0722*B,Z=(0.0193*R+0.1192*G+0.9505*B)/1.08883;
  const f=t=>t>0.008856?Math.cbrt(t):7.787*t+16/116;return [116*f(Y)-16,500*(f(X)-f(Y)),200*(f(Y)-f(Z))];}
export const deltaE=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
export const toHex=(r,g,b)=>'#'+[r,g,b].map(v=>Math.round(clamp(v,0,255)).toString(16).padStart(2,'0')).join('');
export const fromHex=h=>{const n=parseInt(h.slice(1),16);return [(n>>16)&255,(n>>8)&255,n&255];};
export const labOfHex=h=>rgbToLab(...fromHex(h));
export const deltaEHex=(a,b)=>deltaE(labOfHex(a),labOfHex(b));

/** img={data:Uint8Array,width,height,channels}; rect=genormaliseerde uitsnede {x0,x1,y0,y1} (0..1). */
export function analyzeImage(img,rect={x0:0,x1:1,y0:0,y1:1},{band=[0.3,0.75]}={}){
  const {data,width:W,height:H,channels:C}=img;
  const X0=Math.floor(clamp(rect.x0)*W),X1=Math.max(X0+1,Math.ceil(clamp(rect.x1)*W)),Y0=Math.floor(clamp(rect.y0)*H),Y1=Math.max(Y0+1,Math.ceil(clamp(rect.y1)*H));
  const bw=X1-X0,bh=Y1-Y0,by0=Y0+Math.floor(bh*band[0]),by1=Y0+Math.ceil(bh*band[1]);
  const px=(x,y)=>{const i=(y*W+x)*C;return [data[i],data[i+1],data[i+2]];};
  // globale statistiek (hele beeld, sparse)
  let n=0,sumL=0,sumL2=0,skyN=0,vegN=0,roadN=0,topN=0,botN=0;const step=Math.max(1,Math.floor(Math.min(W,H)/200));
  for(let y=0;y<H;y+=step)for(let x=0;x<W;x+=step){
    const [r,g,b]=px(x,y),[h,s,v]=rgbToHsv(r,g,b),L=0.2126*r+0.7152*g+0.0722*b;n++;sumL+=L/255;sumL2+=(L/255)**2;
    if(y<H*0.4){topN++;if((h>180&&h<260&&s<0.6&&v>0.5)||(s<0.14&&v>0.78))skyN++;}
    if(h>70&&h<170&&s>0.22&&v>0.15)vegN++;
    if(y>H*0.72){botN++;if(s<0.18&&v>0.2&&v<0.7)roadN++;}
  }
  const mean=sumL/n,std=Math.sqrt(Math.max(0,sumL2/n-mean*mean));
  // gevelclusters in de uitsnede (Lab, bins van 8)
  const bins=new Map();let usable=0,total=0,open=0,edgeN=0,edgeT=0;
  const ys=Math.max(1,Math.floor(bh/160)),xs=Math.max(1,Math.floor(bw/160));
  for(let y=by0;y<by1;y+=ys)for(let x=X0;x<X1;x+=xs){
    const [r,g,b]=px(x,y),[h,s,v]=rgbToHsv(r,g,b);total++;
    if(x+xs<X1&&y+ys<by1){const [r2,g2,b2]=px(x+xs,y);const [r3,g3,b3]=px(x,y+ys);const gx=Math.abs(r-r2)+Math.abs(g-g2)+Math.abs(b-b2),gy=Math.abs(r-r3)+Math.abs(g-g3)+Math.abs(b-b3);edgeT++;if(gx+gy>60)edgeN++;}
    if(v<0.1)continue;                       // diepe schaduw / zwart
    if(h>70&&h<170&&s>0.25)continue;         // groen (bomen)
    if(h>180&&h<260&&s>0.35&&v>0.6)continue; // blauwe lucht / ruiten
    if(s<0.1&&v>0.9)continue;                // overbelicht (lucht/spiegeling)
    const lab=rgbToLab(r,g,b),k=[lab[0]>>3,lab[1]>>3,lab[2]>>3].join(',');
    let e=bins.get(k);if(!e)bins.set(k,e={n:0,r:0,g:0,b:0,lab});e.n++;e.r+=r;e.g+=g;e.b+=b;usable++;
  }
  // diepe schaduw/donker (L<25) is zelden de gevelkleur: weeg zwaar lager zodat een lichtere, ruim vertegenwoordigde cluster wint
  const wgt=e=>e.n*(e.lab[0]<25?0.35:1);for(const e of bins.values())e.lab=rgbToLab(e.r/e.n,e.g/e.n,e.b/e.n);
  const top=[...bins.values()].sort((a,b)=>wgt(b)-wgt(a));
  let palette=[];
  if(top.length){
    const main=top[0];let nn=0,sr=0,sg=0,sb=0;
    for(const e of top)if(deltaE(e.lab,main.lab)<14&&(e.lab[0]<25)===(main.lab[0]<25)){nn+=e.n;sr+=e.r;sg+=e.g;sb+=e.b;}
    const used=new Set([main]);palette.push({hex:toHex(sr/nn,sg/nn,sb/nn),share:+(nn/Math.max(1,usable)).toFixed(3)});
    for(const e of top.slice(0,12)){if(used.has(e))continue;if(palette.some(p=>deltaEHex(p.hex,toHex(e.r/e.n,e.g/e.n,e.b/e.n))<14))continue;palette.push({hex:toHex(e.r/e.n,e.g/e.n,e.b/e.n),share:+(e.n/Math.max(1,usable)).toFixed(3)});if(palette.length>=4)break;}
  }
  // opening-proxy: donkere, weinig verzadigde pixels t.o.v. de gevelkleur
  const facadeLab=palette[0]?labOfHex(palette[0].hex):null;
  if(facadeLab){for(let y=by0;y<by1;y+=ys)for(let x=X0;x<X1;x+=xs){const [r,g,b]=px(x,y);if(rgbToLab(r,g,b)[0]<facadeLab[0]*0.62)open++;}}
  const usableShare=total?usable/total:0,dom=palette[0]?.share??0,pxW=bw;
  let conf=palette[0]?clamp(0.2+0.4*dom+0.2*clamp(usableShare/0.5)+0.1*clamp(pxW/200),0,MAX_CV_CONF):0;
  if(mean<0.12||mean>0.9)conf*=0.5;   // te donker of overbelicht
  return {
    facade:palette[0]?{hex:palette[0].hex,confidence:+conf.toFixed(3),dominance:+dom.toFixed(3),usableShare:+usableShare.toFixed(3)}:null,
    palette,
    regions:{sky:+(skyN/Math.max(1,topN)).toFixed(3),vegetation:+(vegN/n).toFixed(3),road:+(roadN/Math.max(1,botN)).toFixed(3)},
    lighting:{luma:+mean.toFixed(3),contrast:+std.toFixed(3),overcast:skyN/Math.max(1,topN)>0.4&&std<0.28},
    openings:{share:+(open/Math.max(1,total)).toFixed(3),edgeDensity:+(edgeN/Math.max(1,edgeT)).toFixed(3)},
    crop:{x0:rect.x0,x1:rect.x1,y0:rect.y0,y1:rect.y1,px:[bw,bh]}
  };
}
/** Meting van het gemiddelde Lab van de middenband in dezelfde uitsnede (voor foto-vs-render-vergelijking). */
export function meanBandColor(img,rect,band=[0.3,0.75]){
  const {data,width:W,height:H,channels:C}=img;const X0=Math.floor(rect.x0*W),X1=Math.max(X0+1,Math.ceil(rect.x1*W)),Y0=Math.floor(rect.y0*H),Y1=Math.max(Y0+1,Math.ceil(rect.y1*H));
  const by0=Y0+Math.floor((Y1-Y0)*band[0]),by1=Y0+Math.ceil((Y1-Y0)*band[1]);let r=0,g=0,b=0,n=0;
  const st=Math.max(1,Math.floor((X1-X0)/120));
  for(let y=by0;y<by1;y+=st)for(let x=X0;x<X1;x+=st){const i=(y*W+x)*C,R=data[i],G=data[i+1],B=data[i+2],[h,s,v]=rgbToHsv(R,G,B);
    if(v<0.1||(h>70&&h<170&&s>0.25)||(h>180&&h<260&&s>0.35&&v>0.6)||(s<0.1&&v>0.9))continue;r+=R;g+=G;b+=B;n++;}
  return n?{hex:toHex(r/n,g/n,b/n),n}:null;
}
/** Horizontale uitsnede van een gebouw in beeld (spanFrac t.o.v. beeldbreedte) met marge; vertikaal alles. */
export const cropForSpan=(span,margin=0.0)=>({x0:clamp(span[0]-margin),x1:clamp(span[1]+margin),y0:0,y1:1});
