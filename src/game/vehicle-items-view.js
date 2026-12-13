// Fysieke voorwerpen in en rond voertuigen: zakken, koffers, kisten, tassen en EHBO dozen als echte
// meshes. Gedeelde geometrie per vorm; een voorwerp verschijnt als de opslaglocatie zichtbaar is (dichtbij
// de speler) en wordt niet getekend als het (deels) verborgen of op slot zit. Geen three-logica buiten
// dit bestand zodat main.js alleen hoeft te zeggen welke voertuigen op scherp staan.
import * as THREE from 'three';
import {itemDef} from './vehicle-items.js';
import {entrySize} from './vehicle-storage-rules.js';

const GEO={};
const MATS={};
function mat(color){return MATS[color]||(MATS[color]=new THREE.MeshStandardMaterial({color,roughness:.72,metalness:.05,envMapIntensity:.5}));}
function boxGeo(w,h,d){const k=`b${w.toFixed(2)}_${h.toFixed(2)}_${d.toFixed(2)}`;return GEO[k]||(GEO[k]=new THREE.BoxGeometry(w,h,d));}
function cylGeo(r,h,n=10){const k=`c${r.toFixed(2)}_${h.toFixed(2)}_${n}`;return GEO[k]||(GEO[k]=new THREE.CylinderGeometry(r,r,h,n));}
function sphereGeo(r){const k=`s${r.toFixed(2)}`;return GEO[k]||(GEO[k]=new THREE.SphereGeometry(r,10,8));}

// grootte uit de catalogus, geschaald naar de echte afmetingen (l x h x d), niet groter dan de locatie
export function itemVisual(id,scale=1){
  const d=itemDef(id);
  const g=new THREE.Group();
  const [l,w,h]=d.shape; // lengte, breedte, hoogte in m (catalogus: l, b, h)
  const L=Math.max(.08,l*scale),W=Math.max(.06,h*scale),H=Math.max(.05,w*scale);
  const c=d.color??0x8a7c5c;
  switch(d.visual){
    case 'suitcase':{
      const m=new THREE.Mesh(boxGeo(L,H,W),mat(c));m.position.y=H/2;g.add(m);
      for(const s of [-1,1]){const hd=new THREE.Mesh(boxGeo(.012,.012,W*.6),mat(0x111111));hd.position.set(s*L*.36,H*.95,0);g.add(hd);}
      const wheel=(x)=>{const wl=new THREE.Mesh(cylGeo(.022,.02,8),mat(0x111111));wl.rotation.z=Math.PI/2;wl.position.set(x,.022,W*.3);g.add(wl);};
      wheel(-L*.34);wheel(L*.34);break;}
    case 'bag':{
      const m=new THREE.Mesh(boxGeo(L*.6,H,W*.7),mat(c));m.position.y=H*.55;g.add(m);
      for(const s of [-1,1]){const hd=new THREE.Mesh(boxGeo(.01,.14,.02),mat(c));hd.position.set(s*L*.15,H*.55+.14,0);hd.rotation.z=s*.08;g.add(hd);}
      g.add(new THREE.Mesh(sphereGeo(Math.min(L,W)*.22),mat(0x3a7d2a))); // 'boodschappen' bolletje
      g.children[g.children.length-1].position.set(L*.22,H*.55,0);break;}
    case 'crate':{
      const m=new THREE.Mesh(boxGeo(L,H,W),mat(c));m.position.y=H/2;g.add(m);
      for(let i=-1;i<=1;i++){const s=new THREE.Mesh(boxGeo(L*1.01,.012,W*1.01),mat(0x2a2a2a));s.position.y=H*.5+i*H*.3;g.add(s);}break;}
    case 'toolbox':{
      const m=new THREE.Mesh(boxGeo(L,H*.8,W),mat(c));m.position.y=H*.4;g.add(m);
      const hd=new THREE.Mesh(boxGeo(L*.5,.02,.03),mat(0x111111));hd.position.y=H*.82;g.add(hd);break;}
    case 'medkit':{
      const m=new THREE.Mesh(boxGeo(L,H,W),mat(c));m.position.y=H/2;g.add(m);
      const cross=new THREE.Mesh(boxGeo(L*.1,.01,W*.1),mat(0xd41f2c));cross.position.y=H+.002;cross.rotation.y=Math.PI/4;g.add(cross);
      const cross2=cross.clone();cross2.rotation.y=-Math.PI/4;g.add(cross2);break;}
    case 'documents':{
      const m=new THREE.Mesh(boxGeo(L,.02,W),mat(c));m.position.y=.01;m.rotation.y=.08;g.add(m);break;}
    case 'cash':{
      const m=new THREE.Mesh(boxGeo(L,.02,W),mat(0x2f7a44));m.position.y=.01;g.add(m);
      const band=new THREE.Mesh(boxGeo(.03,.025,W*1.05),mat(0xe8e2d2));band.position.y=.012;g.add(band);break;}
    case 'vest':{
      const m=new THREE.Mesh(boxGeo(L*.7,H*.35,W*.8),mat(c));m.position.y=H*.3;g.add(m);
      const y=new THREE.Mesh(boxGeo(L*.66,.02,W*.8),mat(0xf2d21e));y.position.y=H*.45;g.add(y);break;}
    default:{
      const m=new THREE.Mesh(boxGeo(L,H,W),mat(c));m.position.y=H/2;g.add(m);break;}
  }
  for(const o of g.children){o.castShadow=false;o.receiveShadow=true;}
  return g;
}
// Een voorwerp dat in een voertuiglocatie te zien is: positie binnen de bak/stoel/laadruimte
export function placeInSlot(mesh,slotId,entry,i,box){
  // deterministische spreiding op uid (nooit willekeur: visuals mogen niet shiften per frame)
  let h=(entry.uid||'x').split('').reduce((a,c)=>a*31+c.charCodeAt(0),7);
  const rnd=()=>{h=(h*1103515245+12345)&0x7fffffff;return h/0x7fffffff;};
  if(slotId==='trunk'){mesh.position.set((rnd()-.5)*.8,box.y+.02,(rnd()-.5)*Math.max(.1,box.z*.6));}
  else if(slotId==='cargo'){mesh.position.set((rnd()-.5)*1.2,box.y+.02,(rnd()-.5)*Math.max(.2,box.z*.7));}
  else if(slotId==='passenger'||slotId==='rear'){mesh.position.set((rnd()-.5)*.3,box.y+.1,(rnd()-.5)*.3);}
  else mesh.position.set(0,box.y,0);
  mesh.rotation.y=rnd()*Math.PI*2;
  mesh.scale.setScalar(Math.max(.5,Math.min(1.2,box.s||1)));
  void i;
}
export function entryVisual(entry,slotId){
  const scaleBySlot=slotId==='cargo'||slotId==='parking'?1:1;
  return itemVisual(entry.id,scaleBySlot);
}
// een op te pakken of te dragen voorwerp: kleine variant voor in de hand
export function heldVisual(entry){return itemVisual(entry.id,.7);}
export {entrySize};
