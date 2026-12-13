import * as THREE from 'three';
import {rand,randInt,choice,clamp,lerp} from '../engine/math.js';
import {renderer} from '../engine/stage.js';

/* Procedurele canvas-texturen en -materialen (worden geleidelijk vervangen door PBR-assets, zie src/assets/). */
export function canvasTex(w,h,draw,repX=1,repY=1){
  const c=document.createElement('canvas');c.width=w;c.height=h;
  draw(c.getContext('2d'),w,h);
  const t=new THREE.CanvasTexture(c);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(repX,repY);
  t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  return t;
}
export function speckle(x,w,h,n,colors,s=2){
  for(let i=0;i<n;i++){x.fillStyle=choice(colors);x.globalAlpha=rand(.05,.3);x.fillRect(rand(w),rand(h),rand(1,s+1),rand(1,s+1));}
  x.globalAlpha=1;
}
export const roadTex=canvasTex(1024,1024,(x,w,h)=>{
  // Wegstrook van 21m: trottoir (3m) + asfalt (15m) + trottoir — 1 tegel = 15m lengte
  x.fillStyle='#33343c';x.fillRect(0,0,w,h);
  speckle(x,w,h,2600,['#454754','#2a2b32','#3d3f49','#4a4c58'],3);
  for(let i=0;i<14;i++){x.fillStyle=`rgba(20,20,26,${rand(.08,.2)})`;x.fillRect(rand(w),rand(h),rand(20,90),rand(14,60));}
  for(let i=0;i<10;i++){x.fillStyle=`rgba(120,124,138,${rand(.05,.13)})`;x.beginPath();x.ellipse(rand(w),rand(h),rand(14,50),rand(8,26),rand(3),0,7);x.fill();}
  x.strokeStyle='rgba(15,15,20,.5)';
  for(let i=0;i<8;i++){x.lineWidth=rand(1,2);x.beginPath();let px=rand(w),py=rand(h);x.moveTo(px,py);for(let sm=0;sm<5;sm++){px+=rand(-26,26);py+=rand(-8,30);x.lineTo(px,py);}x.stroke();}


  // Vrijliggende rode fietsstroken en klinkers langs beide kanten.
  for(let side=0;side<2;side++){
    x.save();
    if(side){x.translate(w,0);x.scale(-1,1);}
    const edge=Math.round(w*3/21),lane=Math.round(w*1.65/21);
    x.save();x.beginPath();x.rect(0,0,edge,h);x.clip();
    paving(x,edge,h,8);x.restore();
    x.fillStyle='#954c42';x.fillRect(edge,0,lane,h);
    speckle(x,edge+lane,h,4200,['#332823','#dec6b6'],1);
    x.fillStyle='#b9b6ab';x.fillRect(edge-7,0,7,h);
    x.fillStyle='#393733';x.fillRect(edge,0,3,h);
    x.fillStyle='#dad7c9';for(let y=0;y<h;y+=64)x.fillRect(edge+lane,y,4,34);
    x.restore();
  }
  x.fillStyle='#dfddd1';
  for(let yy=10;yy<h;yy+=256)x.fillRect(w/2-3,yy,6,104);

});
export const intTex=canvasTex(512,512,(x,w,h)=>{
  // Kruispunt-vierkant (23m): asfalt + hoektrottoirs + zebrapaden op alle armen
  x.fillStyle='#33343c';x.fillRect(0,0,w,h);
  speckle(x,w,h,2400,['#454754','#2a2b32','#3d3f49'],3);
  for(let i=0;i<10;i++){x.fillStyle=`rgba(20,20,26,${rand(.08,.18)})`;x.fillRect(rand(w),rand(h),rand(24,90),rand(14,50));}
  const c=88;
  const corner=(cx,cy)=>{
    x.fillStyle='#9d978e';x.fillRect(cx,cy,c,c);
    for(let i=0;i<260;i++){x.fillStyle=choice(['#a8a29a','#8a857e']);x.globalAlpha=rand(.1,.3);x.fillRect(cx+rand(c),cy+rand(c),2,2);}
    x.globalAlpha=1;x.strokeStyle='rgba(62,56,50,.6)';x.lineWidth=2;x.strokeRect(cx+1,cy+1,c-2,c-2);
    x.beginPath();x.moveTo(cx+c/2,cy);x.lineTo(cx+c/2,cy+c);x.moveTo(cx,cy+c/2);x.lineTo(cx+c,cy+c/2);x.stroke();
  };
  corner(0,0);corner(w-c,0);corner(0,h-c);corner(w-c,h-c);
  x.fillStyle='rgba(232,232,221,.92)';
  const zebra=(zx,zy,zw,zh,horiz)=>{for(let i=0;i<5;i++){if(horiz)x.fillRect(zx+12+i*(zw-24)/5,zy,(zw-24)/5-11,zh);else x.fillRect(zx,zy+12+i*(zh-24)/5,zw,(zh-24)/5-11);}};
  zebra(c+12,7,w-2*(c+12),42,true);
  zebra(c+12,h-49,w-2*(c+12),42,true);
  zebra(7,c+12,42,h-2*(c+12),false);
  zebra(w-49,c+12,42,h-2*(c+12),false);
  x.fillStyle='rgba(255,210,60,.7)';
  x.fillRect(c+14,58,w-2*c-28,5);x.fillRect(c+14,h-63,w-2*c-28,5);
  x.fillRect(58,c+14,5,h-2*c-28);x.fillRect(w-63,c+14,5,h-2*c-28);
});
export const asphaltTex=canvasTex(256,256,(x,w,h)=>{
  x.fillStyle='#34353e';x.fillRect(0,0,w,h);
  speckle(x,w,h,2200,['#454754','#2a2b32','#3c3e48'],2);
  for(let i=0;i<8;i++){x.fillStyle=`rgba(18,18,24,${rand(.1,.22)})`;x.fillRect(rand(w),rand(h),rand(16,70),rand(10,40));}
},8,8);
export function paving(ctx,w,h,step){
  ctx.fillStyle='#625f59';ctx.fillRect(0,0,w,h);
  for(let row=0;row<h/step;row++){
    for(let x=-(row%2)*step;x<w;x+=step*2){
      const y=row*step,l=randInt(54,63);
      ctx.fillStyle='hsl(35 6% '+l+'%)';ctx.fillRect(x+1,y+1,2*step-1,step-1);
      ctx.fillStyle='rgba(255,255,255,.2)';ctx.fillRect(x+1,y+1,2*step-1,1);
    }
  }
  speckle(ctx,w,h,w*h*.12,['#cbc5b7','#403e38'],1);
}
export const pavementTex=canvasTex(512,512,(ctx,w,h)=>paving(ctx,w,h,16),16,16);

export const grassTex=canvasTex(256,256,(x,w,h)=>{
  x.fillStyle='#55803f';x.fillRect(0,0,w,h);
  speckle(x,w,h,4200,['#62934a','#487034','#6fa055','#3e622a','#7ab364'],3);
  for(let i=0;i<26;i++){x.fillStyle=`rgba(46,74,32,${rand(.1,.25)})`;x.beginPath();x.ellipse(rand(w),rand(h),rand(10,42),rand(6,24),rand(3),0,7);x.fill();}
},10,10);
export const waterCanvasTex=canvasTex(256,256,(x,w,h)=>{
  x.fillStyle='#146b78';x.fillRect(0,0,w,h);
  for(let i=0;i<90;i++){x.strokeStyle=`rgba(140,240,255,${rand(.06,.24)})`;x.lineWidth=rand(1,3);x.beginPath();const y=rand(h);x.moveTo(rand(-20,60),y);x.bezierCurveTo(w*.3,y+rand(-6,6),w*.6,y+rand(-6,6),w+10,y+rand(-4,4));x.stroke();}
  for(let i=0;i<50;i++){x.strokeStyle=`rgba(255,170,210,${rand(.04,.12)})`;x.beginPath();const y=rand(h);x.moveTo(rand(w),y);x.lineTo(rand(w),y+rand(-3,3));x.stroke();}
  for(let i=0;i<36;i++){x.strokeStyle=`rgba(220,250,255,${rand(.05,.14)})`;x.lineWidth=rand(1,2);x.beginPath();x.arc(rand(w),rand(h),rand(6,26),rand(3),rand(3)+rand(1,2.4));x.stroke();}
});
export const waterTexs=[];
export function waterTexClone(rx,ry){const t=waterCanvasTex.clone();t.needsUpdate=true;t.repeat.set(rx,ry);waterTexs.push(t);return t;}
export function makeWaterMat(rx,ry){
  return new THREE.MeshStandardMaterial({map:waterTexClone(rx,ry),bumpMap:waterTexClone(rx,ry),bumpScale:.35,color:0x9fd4de,roughness:.16,metalness:.08,transparent:true,opacity:.93,envMapIntensity:1.15});
}
export const waterMat=makeWaterMat(60,5);        // de Scheur (langwerpig)
export const harborWaterMat=makeWaterMat(12,12); // havenbassin
export const seaWaterMat=makeWaterMat(90,18);    // zee in het zuiden
export function facadeTextures(base,winDark,shop,brick=false){
  const lit=[];
  const wins=[];
  const cols=3,rows=2,cw=512/cols,rh=512/rows;
  for(let c=0;c<cols;c++)for(let r=0;r<rows;r++){
    const isLit=Math.random()<.42;
    wins.push({x:c*cw+cw*.23,y:r*rh+rh*.17,w:cw*.54,h:rh*.54,lit:isLit,curtain:Math.random()<.3,shade:rand(.8,1.15)});
  }
  const map=canvasTex(512,512,(x,w,h)=>{
    x.fillStyle=base;x.fillRect(0,0,w,h);
    if(brick){
      const bh=6;
      for(let yy=0;yy<h;yy+=bh){
        const off=((yy/bh)%2)*9;
        for(let xx=-18;xx<w;xx+=18){
          x.fillStyle=`rgba(${randInt(0,40)},${randInt(0,26)},${randInt(0,20)},${rand(.1,.3)})`;
          x.fillRect(xx+off+1,yy+1,17,bh-1);
        }
        x.fillStyle='rgba(30,18,12,.4)';x.fillRect(0,yy,w,1);
      }
    }else{
      speckle(x,w,h,1400,['rgba(255,255,255,.5)','rgba(0,0,0,.4)'],2);
      for(let i=0;i<26;i++){x.fillStyle=`rgba(70,58,48,${rand(.04,.1)})`;x.fillRect(rand(w),rand(h),rand(3,9),rand(40,170));}
    }
    // vloerlijnen tussen de verdiepingen
    for(let r=0;r<=rows;r++){
      const y=r*rh;
      x.fillStyle='rgba(0,0,0,.22)';x.fillRect(0,y-4,w,7);
      x.fillStyle='rgba(255,255,255,.12)';x.fillRect(0,y+3,w,3);
    }
    x.fillStyle='rgba(0,0,0,.25)';x.fillRect(0,h-9,w,9);
    for(const wn of wins){
      const wx=wn.x,wy=wn.y,ww=wn.w,wh=wn.h;
      // vuilstreak onder de vensterbank
      x.fillStyle='rgba(46,36,26,.12)';x.fillRect(wx+4,wy+wh+10,ww-8,rand(14,34));
      x.fillStyle='#ddd6c8';x.fillRect(wx-6,wy-6,ww+12,wh+12);
      x.fillStyle='#3a3630';x.fillRect(wx-2,wy-2,ww+4,wh+4);
      const grd=x.createLinearGradient(0,wy,0,wy+wh);
      grd.addColorStop(0,winDark);grd.addColorStop(1,'#101623');
      x.fillStyle=grd;x.fillRect(wx,wy,ww,wh);
      if(wn.lit){x.fillStyle='rgba(255,170,90,.28)';x.fillRect(wx,wy,ww,wh);}
      // schuine glasreflectie
      x.fillStyle='rgba(255,255,255,.16)';
      x.beginPath();x.moveTo(wx+ww*.18,wy+wh);x.lineTo(wx+ww*.5,wy);x.lineTo(wx+ww*.72,wy);x.lineTo(wx+ww*.4,wy+wh);x.closePath();x.fill();
      if(wn.curtain){
        x.fillStyle='rgba(216,204,182,.85)';x.fillRect(wx,wy,ww*.42,wh);
        x.fillStyle='rgba(120,105,84,.5)';
        for(let fx=wx+8;fx<wx+ww*.42;fx+=12)x.fillRect(fx,wy,3,wh);
      }
      x.fillStyle='#d8d0c0';
      x.fillRect(wx+ww/2-2,wy,4,wh);           // middensponning
      x.fillRect(wx,wy+wh*.55,ww,4);           // dwarslat
      x.fillStyle='rgba(0,0,0,.28)';x.fillRect(wx-7,wy-12,ww+14,5); // latei-schaduw
      x.fillStyle='#cfc8b8';x.fillRect(wx-8,wy+wh+3,ww+16,6);       // vensterbank
      x.fillStyle='rgba(0,0,0,.3)';x.fillRect(wx-8,wy+wh+9,ww+16,5);
    }
  });
  const emissive=canvasTex(512,512,(x,w,h)=>{
    x.fillStyle='#000';x.fillRect(0,0,w,h);
    for(const wn of wins){
      if(!wn.lit)continue;
      const grd=x.createLinearGradient(0,wn.y,0,wn.y+wn.h);
      grd.addColorStop(0,'#ffd9a0');grd.addColorStop(1,'#e8963f');
      x.fillStyle=grd;x.fillRect(wn.x+2,wn.y+2,wn.w-4,wn.h-4);
      if(wn.curtain){x.fillStyle='rgba(255,224,170,.75)';x.fillRect(wn.x+2,wn.y+2,wn.w*.42-2,wn.h-4);}
      x.fillStyle='#1a1208';
      x.fillRect(wn.x+wn.w/2-2,wn.y+2,4,wn.h-4);
      x.fillRect(wn.x+2,wn.y+wn.h*.55,wn.w-4,4);
    }
  });
  return {map,emissive};
}
export const facadePalettes=[
  ['#65463b','#52616a','',true],['#995b44','#47545b','',true],['#d7cdb7','#3a484b','',false],
  ['#483632','#667077','',true],['#864738','#4a5558','',true],['#b09a79','#465359','',true],
  ['#cecac0','#465359','',false],['#784936','#394952','',true]

];
export const windowMats=[];
export const facadeMats=facadePalettes.map(p=>{
  const t=facadeTextures(...p);
  const m=new THREE.MeshStandardMaterial({map:t.map,bumpMap:t.map,bumpScale:.07,emissiveMap:t.emissive,emissive:0xffb45c,emissiveIntensity:.08,roughness:.85,metalness:.05,envMapIntensity:.3});
  windowMats.push(m);return m;
});
export const roofTex=canvasTex(256,256,(x,w,h)=>{
  x.fillStyle='#3d3844';x.fillRect(0,0,w,h);
  for(let yy=0;yy<h;yy+=24){x.fillStyle='rgba(0,0,0,.35)';x.fillRect(0,yy,w,3);x.fillStyle='rgba(255,255,255,.06)';x.fillRect(0,yy+3,w,2);}
  for(let xx=0;xx<w;xx+=42){x.fillStyle='rgba(0,0,0,.22)';x.fillRect(xx,0,2,h);}
  speckle(x,w,h,700,['#4c4658','#332f3a','#575064'],2);
},7,7);
export const roofMat=new THREE.MeshStandardMaterial({map:roofTex,bumpMap:roofTex,bumpScale:.5,roughness:.95,envMapIntensity:.15});
export const darkMat=new THREE.MeshStandardMaterial({color:0x22242e,roughness:.9,envMapIntensity:.3});
export const roadMatBase=new THREE.MeshStandardMaterial({map:roadTex,bumpMap:roadTex,bumpScale:.5,roughness:.94,envMapIntensity:.18});
export const asphaltMat=new THREE.MeshStandardMaterial({map:asphaltTex,bumpMap:asphaltTex,bumpScale:.4,roughness:.95,envMapIntensity:.15});
export const intMat=new THREE.MeshStandardMaterial({map:intTex,bumpMap:intTex,bumpScale:.4,roughness:.95,envMapIntensity:.15});
export const pavementMat=new THREE.MeshStandardMaterial({map:pavementTex,bumpMap:pavementTex,bumpScale:.7,roughness:.92,envMapIntensity:.2});
export const grassMat=new THREE.MeshStandardMaterial({map:grassTex,bumpMap:grassTex,bumpScale:.5,roughness:1,envMapIntensity:.12});
export const concreteMat=new THREE.MeshStandardMaterial({color:0xa39d95,roughness:.9,envMapIntensity:.25});
// Plint van hardsteen/gestucte blokken met vuilrand onderaan.
export const plinthTex=canvasTex(256,128,(x,w,h)=>{
  x.fillStyle='#6a6660';x.fillRect(0,0,w,h);
  speckle(x,w,h,1600,['rgba(255,255,255,.18)','rgba(0,0,0,.25)'],2);
  for(let yy=0;yy<h;yy+=32){x.fillStyle='rgba(20,18,16,.45)';x.fillRect(0,yy,w,2);const off=(yy/32)%2*32;for(let xx=off;xx<w;xx+=64)x.fillRect(xx,yy,2,32);}
  const g=x.createLinearGradient(0,h*.6,0,h);g.addColorStop(0,'rgba(30,26,20,0)');g.addColorStop(1,'rgba(30,26,20,.5)');x.fillStyle=g;x.fillRect(0,0,w,h);
},6,1);
export const plinthMat=new THREE.MeshStandardMaterial({map:plinthTex,bumpMap:plinthTex,bumpScale:.4,roughness:.9,envMapIntensity:.2});
export const chimneyMat=new THREE.MeshStandardMaterial({color:0x5a3a2e,roughness:.95});
// Dakpannen: antraciet en oranjerood (Hollandse pan), met mos/vuil-variatie.
export function tileRoofTex(base,dark){return canvasTex(256,256,(x,w,h)=>{
  x.fillStyle=base;x.fillRect(0,0,w,h);
  for(let yy=0;yy<h;yy+=16){for(let xx=((yy/16)%2)*10;xx<w;xx+=20){x.fillStyle=`rgba(0,0,0,${rand(.05,.25)})`;x.fillRect(xx,yy,19,15);x.fillStyle='rgba(255,255,255,.07)';x.fillRect(xx+2,yy+1,6,13);}x.fillStyle=dark;x.fillRect(0,yy+14,w,2);}
  for(let i=0;i<30;i++){x.fillStyle=`rgba(${randInt(60,90)},${randInt(70,90)},${randInt(40,55)},${rand(.05,.15)})`;x.beginPath();x.ellipse(rand(w),rand(h),rand(8,30),rand(4,12),0,0,7);x.fill();}
},5,5);}
export const roofMats=[tileRoofTex('#3a3936','#1e1d1b'),tileRoofTex('#8d4a33','#4a2418'),tileRoofTex('#46423f','#222'),tileRoofTex('#7a4130','#3a1c12')].map(t=>new THREE.MeshStandardMaterial({map:t,bumpMap:t,bumpScale:.6,roughness:.85,envMapIntensity:.25}));
// Baksteen zonder ramen voor topgevels (UV = meters van de vorm).
export function brickTex(base,mortar){return canvasTex(256,256,(x,w,h)=>{
  x.fillStyle=mortar;x.fillRect(0,0,w,h);
  for(let yy=0;yy<h;yy+=8){const off=((yy/8)%2)*12;for(let xx=-24;xx<w;xx+=24){const c=new THREE.Color(base).offsetHSL(rand(-.01,.01),rand(-.05,.05),rand(-.06,.05));x.fillStyle='#'+c.getHexString();x.fillRect(xx+off+1,yy+1,22,6);}}
  const g=x.createLinearGradient(0,0,0,h);g.addColorStop(0,'rgba(0,0,0,.12)');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(0,0,w,h);
},1,1);}
export const gableMats=['#65463b','#995b44','#d7cdb7','#483632','#864738','#b09a79','#cecac0','#784936'].map((c,i)=>{
  const t=brickTex(c,i===2||i===6?'#bdb5a5':'#9b9286');t.repeat.set(.5,.5);
  return new THREE.MeshStandardMaterial({map:t,bumpMap:t,bumpScale:.12,roughness:.9,envMapIntensity:.2});
});
// Topgevel-silhouet: 0 = trapgevel, 1 = halsgevel, 2 = tuitgevel met afdekband.
export function gableGeo(w,ridge,style){
  const sh=new THREE.Shape(),hw=w/2,top=ridge+1.1;
  sh.moveTo(-hw,0);
  if(style===0){
    const steps=4;
    for(let i=0;i<steps;i++){const xa=-hw+i*(hw*.8/steps),ya=(i+1)*top/(steps+1);sh.lineTo(xa,ya);sh.lineTo(xa+hw*.8/steps,ya);}
    sh.lineTo(-hw*.2,top);sh.lineTo(hw*.2,top);
    for(let i=steps-1;i>=0;i--){const xa=hw-i*(hw*.8/steps),ya=(i+1)*top/(steps+1);sh.lineTo(xa-hw*.8/steps,ya);sh.lineTo(xa,ya);}
  }else if(style===1){
    sh.lineTo(-hw,.3);sh.lineTo(-hw*.62,ridge*.38+.55);sh.quadraticCurveTo(-hw*.5,ridge*.5+.6,-hw*.38,ridge*.62+.6);sh.lineTo(-hw*.38,top-.2);
    sh.quadraticCurveTo(0,top+.6,hw*.38,top-.2);sh.lineTo(hw*.38,ridge*.62+.6);sh.quadraticCurveTo(hw*.5,ridge*.5+.6,hw*.62,ridge*.38+.55);sh.lineTo(hw,.3);
  }else{
    sh.lineTo(-hw,.3);sh.lineTo(-.25,top);sh.lineTo(.25,top);sh.lineTo(hw,.3);
  }
  sh.lineTo(hw,0);sh.closePath();
  const geo=new THREE.ExtrudeGeometry(sh,{depth:.3,bevelEnabled:false,curveSegments:6});
  geo.translate(0,0,-.15);
  return geo;
}
export const barkTex=canvasTex(128,256,(x,w,h)=>{
  x.fillStyle='#6b4a2f';x.fillRect(0,0,w,h);
  for(let i=0;i<70;i++){x.fillStyle=choice(['#59391f','#7d5a38','#4c3018']);x.globalAlpha=rand(.3,.8);x.fillRect(rand(w),rand(h*.3),rand(2,6),rand(30,120));}
  x.globalAlpha=1;
},2,2);
export const trunkMat=new THREE.MeshStandardMaterial({map:barkTex,bumpMap:barkTex,bumpScale:.6,roughness:1,envMapIntensity:.15});
export const leaves=canvasTex(256,256,(c,w,h)=>{
  c.fillStyle='#888';c.fillRect(0,0,w,h);
  for(let i=0;i<3200;i++){
    c.fillStyle=choice(['#575757','#a8a8a8','#d3d3d3','#eee','#fff','#666']);
    c.beginPath();c.ellipse(rand(w),rand(h),rand(2,7),rand(1,4),rand(Math.PI),0,7);c.fill();
  }
},4,3);
export const leafMats=[0x6a8850,0x719650,0x557341,0x819d51,0x658842,0x718b54].map(c=>new THREE.MeshStandardMaterial({color:c,map:leaves,roughness:1,envMapIntensity:.18}));
export const palmLeafMat=new THREE.MeshStandardMaterial({color:0x2e9e5b,roughness:.9,envMapIntensity:.2,side:THREE.DoubleSide});
export const lampHeadMat=new THREE.MeshStandardMaterial({color:0xfff2c0,emissive:0xffca7a,emissiveIntensity:0,envMapIntensity:.4});
export const metalMat=new THREE.MeshStandardMaterial({color:0x868986,roughness:.3,metalness:.85,envMapIntensity:1});
export const goldMat=new THREE.MeshStandardMaterial({color:0xffc94d,roughness:.28,metalness:.85,emissive:0x664400,emissiveIntensity:.25,envMapIntensity:1.2});
export const shopTex=canvasTex(1024,384,(c,w,h)=>{
  const glass=c.createLinearGradient(0,0,0,h);
  glass.addColorStop(0,'#1b2326');glass.addColorStop(.28,'#586365');
  glass.addColorStop(.58,'#303335');glass.addColorStop(1,'#191817');
  c.fillStyle=glass;c.fillRect(0,0,w,h);
  for(let i=0;i<5;i++){
    const x=i*211+58;
    const glow=c.createRadialGradient(x,120,2,x,120,138);
    glow.addColorStop(0,'#f4bb7599');glow.addColorStop(1,'#d4914400');
    c.fillStyle=glow;c.fillRect(x-140,0,280,300);
    c.fillStyle='#f6d5a5';c.fillRect(x-26,92,52,4);
  }
  for(const y of [212,278,335]){
    c.fillStyle='#241e19';c.fillRect(0,y,w,8);
    for(let i=0;i<w;i+=rand(10,26)){
      const height=rand(12,46);
      c.fillStyle=choice(['#806548','#9c8565','#3d342a','#685137','#694638','#3f4843']);
      c.fillRect(i,y-height,rand(6,17),height);
    }
  }
  c.fillStyle='#bdd5db24';
  for(let x=0;x<w;x+=155)c.fillRect(x,0,149,rand(145,232));
  c.fillStyle='#12191d88';
  for(let x=0;x<w;x+=256)c.fillRect(x,0,9,h);
  speckle(c,w,h,6000,['#f5eede','#241e18'],1);
});
export const shopMat=new THREE.MeshStandardMaterial({map:shopTex,emissiveMap:shopTex,emissive:0xffa050,emissiveIntensity:.06,roughness:.2,metalness:.13,envMapIntensity:.6});
windowMats.push(shopMat);

export function signTexture(text,{w=512,h=128,bg='#ff2e88',fg='#ffffff',sub=null,subColor='#ffe45e'}={}){
  return canvasTex(w,h,(x)=>{
    x.fillStyle=bg;x.fillRect(0,0,w,h);
    x.strokeStyle='rgba(255,255,255,.85)';x.lineWidth=6;x.strokeRect(8,8,w-16,h-16);
    x.fillStyle=fg;x.textAlign='center';x.textBaseline='middle';
    x.font=`900 ${sub?h*.36:h*.44}px Arial, sans-serif`;
    x.shadowColor='rgba(0,0,0,.5)';x.shadowBlur=6;x.shadowOffsetY=3;
    x.fillText(text,w/2,sub?h*.36:h*.52);
    if(sub){x.font=`700 ${h*.2}px Arial`;x.fillStyle=subColor;x.fillText(sub,w/2,h*.74);}
  });
}
export function textPlane(text,w,h,opts){
  const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map:signTexture(text,opts),transparent:false}));
  return m;
}
export function dutchFlag(w=2.4,h=1.6){
  const tex=canvasTex(96,64,(x)=>{x.fillStyle='#ae1c28';x.fillRect(0,0,96,22);x.fillStyle='#fff';x.fillRect(0,22,96,22);x.fillStyle='#21468b';x.fillRect(0,44,96,20);});
  const geo=new THREE.PlaneGeometry(w,h,8,3);
  const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide}));
  m.userData.flagBase=geo.attributes.position.array.slice();
  return m;
}
export const flags=[];
