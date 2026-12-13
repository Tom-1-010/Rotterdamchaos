import * as THREE from 'three';
import {rand,choice} from '../engine/math.js';
import {renderer} from '../engine/stage.js';

/* Canvas-hulpfuncties (tekstborden); echte materialen komen uit src/assets (PBR) en realworld.js. */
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
export const darkMat=new THREE.MeshStandardMaterial({color:0x22242e,roughness:.9,envMapIntensity:.3});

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
