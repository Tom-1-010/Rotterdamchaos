/* Parametrische gevelgenerator — PUUR (geen three, draait in Node en browser).
   Input: een gevelvlak (polygoon in 3D) + een stijl. Output: lijst van elementen in gevelcoördinaten (u = langs de gevel,
   y = absolute hoogte) die de renderer (emc.js) als InstancedMesh neerzet, plus de rasterparameters die de
   gevel-shader van de romp gebruikt, zodat dichtbij (3D-instances) en veraf (shader) hetzelfde raster tonen.

   Verdeling: verdiepingen op vaste hoogtes vanaf het maaiveld van het gebouw (begane grond `ground` m, daarna `floor` m);
   langs de gevel `nb = round(breedte / bay)` gelijke traveeën (de werkelijke travee past exact op de gevelbreedte).
   Per travee en verdieping: raamopening (sill, hoogte) + borstwering (panel) + latei; per travee-rand een stijl
   (mullion/vin); per verdieping een bandsparing (transom). Alleen cellen die volledig binnen de polygoon vallen krijgen 3D-detail. */

/* Stijlen. kleuren als #rrggbb. `tex` = romp-textuur (public/textures/<tex>_*.webp). `glass` = glasvlak, `frame` = profielen,
   `panel` = borstwering/paneel, `fin` = verticale vin of betonreliëf. Maten in meters. */
export const STYLES={
  tower:{label:'Hoogbouw 1970: bronskleurig glas, betonnen vinnen',floor:3.9,ground:5.2,bay:1.8,openU:.84,sill:.95,head:.55,
    gSill:.2,gHead:1.3,wall:'#8c877d',tex:'concrete',glass:'#241f1c',glassRough:.07,frame:'#3a3129',panel:'#a9a49a',fin:{w:.22,d:.55,color:'#b4afa5',every:1},transom:.12,reveal:.35,lit:.32},
  main:{label:'Hoofdgebouw 2012: wit paneel, lint-ramen',floor:4.2,ground:5.5,bay:1.5,openU:.93,sill:1.0,head:.35,
    gSill:.15,gHead:1.1,wall:'#dfe2e3',tex:'concrete',glass:'#3c5367',glassRough:.06,frame:'#9ea3a6',panel:'#e3e5e6',fin:null,transom:.1,reveal:.22,lit:.3},
  wing:{label:'Westvleugel 2018: glasvlies, houten vinnen',floor:4.0,ground:5.2,bay:1.35,openU:.9,sill:.85,head:.4,
    gSill:.15,gHead:1.0,wall:'#6c7075',tex:'metal',glass:'#46606f',glassRough:.05,frame:'#2f3235',panel:'#7b7f84',fin:{w:.08,d:.42,color:'#a5733f',every:1,wood:true},transom:.09,reveal:.3,lit:.35},
  sophia:{label:'Sophia: lichte gevel met gekleurde panelen',floor:3.8,ground:4.6,bay:1.8,openU:.7,sill:.9,head:.5,
    gSill:.2,gHead:1.0,wall:'#ece8de',tex:'concrete',glass:'#46657c',glassRough:.07,frame:'#e8e8e8',panel:'#dcd7ca',fin:null,transom:.1,reveal:.25,lit:.3,
    accents:['#e4b63a','#3a79b8','#d6503f','#4aa27a'],accentChance:.34},
  ribbon:{label:'Lintgevel jaren 60-70: beton en blauwgrijs glas',floor:3.9,ground:4.8,bay:1.7,openU:.88,sill:.9,head:.55,gSill:.2,gHead:1.1,
    wall:'#d3d4d1',tex:'concrete',glass:'#3a566b',glassRough:.07,frame:'#7d8185',panel:'#dcdcd8',fin:null,transom:.1,reveal:.25,lit:.3},
  faculty:{label:'Baksteen met punt-ramen',floor:3.6,ground:4.4,bay:2.6,openU:.5,sill:.85,head:.7,
    wall:'#8b4f3d',tex:'brick',glass:'#35424d',glassRough:.1,frame:'#d8d4ca',panel:'#8b4f3d',fin:null,transom:.08,reveal:.3,lit:.28},
  plain:{label:'Dichte gevel (installatie/dakopbouw)',floor:3.5,ground:3.5,bay:3.2,openU:.0,sill:1,head:.5,
    wall:'#a8a8a3',tex:'metal',glass:'#2a3138',glassRough:.1,frame:'#777',panel:'#a8a8a3',fin:null,transom:.05,reveal:.1,lit:0}
};
export const STYLE_IDS=Object.keys(STYLES);

/* ---------- polygoon-hulpfuncties (2D) ---------- */
export function pointInPoly(pt,ring){
  let c=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [xi,yi]=ring[i],[xj,yj]=ring[j];
    if((yi>pt[1])!==(yj>pt[1])&&pt[0]<(xj-xi)*(pt[1]-yi)/(yj-yi)+xi)c=!c;
  }
  return c;
}
/** Binnen de polygoon (buitenring minus gaten)? */
export function inside(pt,rings){
  if(!pointInPoly(pt,rings[0]))return false;
  for(let k=1;k<rings.length;k++)if(pointInPoly(pt,rings[k]))return false;
  return true;
}
const rectInside=(rings,u0,v0,u1,v1)=>inside([u0,v0],rings)&&inside([u1,v0],rings)&&inside([u1,v1],rings)&&inside([u0,v1],rings)&&inside([(u0+u1)/2,(v0+v1)/2],rings);

/* ---------- gevelframe ---------- */
/** Frame van een verticaal gevelvlak. n = [nx,nz] (uitwaartse normaal, horizontaal). u-as = up × n. Retourneert null bij te kleine/gedegenereerde vlakken. */
export function wallFrame(ring3,n){
  const l=Math.hypot(n[0],n[1]);if(l<1e-6)return null;
  const nx=n[0]/l,nz=n[1]/l,ux=nz,uz=-nx;
  const o=ring3[0];
  const toUV=p=>[(p[0]-o[0])*ux+(p[2]-o[2])*uz,p[1]];
  return {nx,nz,ux,uz,ox:o[0],oz:o[2],toUV,toWorld:(u,y,d=0)=>[o[0]+ux*u+nx*d,y,o[2]+uz*u+nz*d]};
}

/** Verdiepingsrij: [y0,y1) voor rij k, vanaf het maaiveld g van het gebouw. Rij 0 = begane grond. */
export function rowSpan(style,g,k){return k===0?[g,g+style.ground]:[g+style.ground+(k-1)*style.floor,g+style.ground+k*style.floor];}
export function rowOf(style,g,y){const t=y-g;return t<style.ground?0:1+Math.floor((t-style.ground)/style.floor);}
/** Raamopening binnen een rij van hoogte h: [sill,height]. */
export function windowRect(style,h,k=1){
  const gs=k===0&&style.gSill!==undefined,sl=gs?style.gSill:style.sill,hd=gs?style.gHead:style.head;
  const sill=Math.min(sl,h*.4),hh=Math.max(.2,h-sill-hd);return [sill,hh];
}
/** Rasterparameters per gevel (ook als vertex-attribuut naar de shader): {u0,nb,bay}. */
export function bayGrid(style,umin,umax){
  const w=umax-umin,nb=Math.max(1,Math.round(w/style.bay));return {u0:umin,nb,bay:w/nb};
}

/* deterministische hash → [0,1) (voor accentpanelen en verlichte ramen) */
export function hash01(a,b=0,c=0){
  let h=(Math.imul(a|0,374761393)+Math.imul(b|0,668265263)+Math.imul(c|0,2147483647))|0;
  h=Math.imul(h^(h>>>13),1274126177);h^=h>>>16;return (h>>>0)/4294967296;
}

/**
 * Indeling van één gevelvlak.
 * @param {number[][][]} rings3 ringen (3D, wereldcoördinaten) — [0]=buitenring, rest=gaten; vlak is vertikaal
 * @param {number[]} n [nx,nz] uitwaartse normaal
 * @param {object} style  uit STYLES
 * @param {object} opt {ground: maaiveld y van het gebouw, seed: getal, minY: onder dit niveau (ondergronds) geen detail}
 * @returns {null|{frame,grid,rows,elements}} elements: {kind:'glass'|'panel'|'mullion'|'transom'|'fin'|'sill', u,y,w,h, lit?, accent?, wallId}
 */
export function layoutWall(rings3,n,style,opt={}){
  const fr=wallFrame(rings3[0],n);if(!fr)return null;
  const rings=rings3.map(r=>r.map(fr.toUV));
  let umin=1e9,umax=-1e9,vmin=1e9,vmax=-1e9;
  for(const [u,v] of rings[0]){umin=Math.min(umin,u);umax=Math.max(umax,u);vmin=Math.min(vmin,v);vmax=Math.max(vmax,v);}
  const g=opt.ground??vmin,minY=opt.minY??-1e9;
  const grid=bayGrid(style,umin,umax);
  const out={frame:fr,grid,umin,umax,vmin,vmax,rings,elements:[]};
  if(umax-umin<style.bay*.9||vmax-vmin<style.ground*.6)return out;      // te klein voor detail (alleen romp)
  const seed=opt.seed||0,els=out.elements,eps=.02;
  const r0=Math.max(0,rowOf(style,g,Math.max(vmin,minY)-0)),r1=rowOf(style,g,vmax-1e-3);
  for(let k=r0;k<=r1;k++){
    const [y0,y1]=rowSpan(style,g,k),h=y1-y0;
    if(y1<=minY+.5||y1<=vmin+.3||y0>=vmax-.3)continue;
    const [sill,wh]=windowRect(style,h,k);
    for(let b=0;b<grid.nb;b++){
      const bu0=grid.u0+b*grid.bay,bu1=bu0+grid.bay,bc=(bu0+bu1)/2;
      const ww=grid.bay*style.openU;
      // borstwering (onder het raam), latei (boven)
      if(style.openU>0){
        const wy0=y0+sill,wy1=wy0+wh;
        if(rectInside(rings,bc-ww/2+eps,wy0+eps,bc+ww/2-eps,wy1-eps)){
          const lit=hash01(seed,k,b)<style.lit?1:0;
          els.push({kind:'glass',u:bc,y:(wy0+wy1)/2,w:ww,h:wh,lit,row:k,bay:b});
          if(style.sill>0)els.push({kind:'sill',u:bc,y:wy0-.03,w:ww+.1,h:.06});
        }
      }
      const acc=style.accents&&hash01(seed+7,k,b)<style.accentChance?style.accents[Math.floor(hash01(seed+13,k,b)*style.accents.length)]:null;
      const hy0=y0+sill+(style.openU>0?wh:h-sill),hh=y1-hy0;
      if(rectInside(rings,bu0+eps,y0+eps,bu1-eps,y0+sill-eps))els.push({kind:'panel',u:bc,y:y0+sill/2,w:grid.bay,h:sill,accent:acc,row:k,bay:b});
      if(hh>.05&&rectInside(rings,bu0+eps,hy0+eps,bu1-eps,y1-eps))els.push({kind:'panel',u:bc,y:hy0+hh/2,w:grid.bay,h:hh,accent:null,row:k,bay:b,head:true});
    }
    // verticale profielen (mullions) per traveegrens en eventueel vinnen
    for(let b=0;b<=grid.nb;b++){
      const u=grid.u0+b*grid.bay;
      if(style.openU>0&&rectInside(rings,u-.05,y0+eps,u+.05,y1-eps))els.push({kind:'mullion',u,y:(y0+y1)/2,w:.07,h:h,row:k});
      if(style.fin&&b%style.fin.every===0&&rectInside(rings,u-style.fin.w/2,y0+eps,u+style.fin.w/2,y1-eps))els.push({kind:'fin',u,y:(y0+y1)/2,w:style.fin.w,h:h,row:k});
    }
    // vloerband (transom) over de volle breedte van de rij als doorlopende balk per travee
    if(style.transom>0&&style.openU>0)for(let b=0;b<grid.nb;b++){
      const bc=grid.u0+(b+.5)*grid.bay;
      if(rectInside(rings,bc-grid.bay/2+eps,y0-style.transom/2,bc+grid.bay/2-eps,y0+style.transom/2))els.push({kind:'transom',u:bc,y:y0,w:grid.bay,h:style.transom,row:k});
    }
  }
  return out;
}

/** Telt elementen per soort (voor tests/rapporten). */
export function countKinds(layout){const c={};for(const e of layout.elements)c[e.kind]=(c[e.kind]||0)+1;return c;}
