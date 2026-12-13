import * as THREE from 'three';
import {mulberry32} from '../engine/random.js';
import {BRICKS,TALL} from './facade-palette.js';

/* Runtime-bouwer voor 'geo-layer'-objecten: zet features van één chunk/laag om in samengevoegde meshes (1–3 draw calls per laag).
   Gebouwen zijn LoD1-blokken met echte voetafdruk en hoogte (3D BAG) — tijdelijke vervanging tot hoogwaardige gevelassets. */
const MATS={};
const mat=(k,make)=>MATS[k]||(MATS[k]=make());
const std=(color,o={})=>new THREE.MeshStandardMaterial({color,roughness:.9,metalness:0,...o});
/* y-niveaus (m): >= 5 cm tussenruimte tegen z-fighting op 100-300 m. grond -.6 < water -.35 < kaal .02 < gras .07 < brugdek .12 < wegen .17-.32 (+.35 op bruggen) */
const ROAD={paved:['#85837d',.17],parking:['#45464b',.2],road:['#34353a',.23],foot:['#9a9890',.28],bike:['#a5483f',.33]};

class Builder{
  constructor(){this.pos=[];this.nor=[];this.col=[];}
  tri(a,b,c,n,col){
    // zorg dat de voorkant (CCW) in de richting van n kijkt
    const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    if(nx*n[0]+ny*n[1]+nz*n[2]<0)[b,c]=[c,b];
    for(const p of [a,b,c]){this.pos.push(...p);this.nor.push(...n);this.col.push(...col);}
  }
  geometry(){
    if(!this.pos.length)return null;const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(this.nor,3));g.setAttribute('color',new THREE.Float32BufferAttribute(this.col,3));
    g.computeBoundingSphere();return g;
  }
}
const area=r=>{let a=0;for(let i=0;i<r.length;i++){const p=r[i],q=r[(i+1)%r.length];a+=p[0]*q[1]-q[0]*p[1];}return a/2;};
const clean=r=>{const o=r.slice();if(o.length>1&&o[0][0]===o[o.length-1][0]&&o[0][1]===o[o.length-1][1])o.pop();return o;};
function fillPolygon(b,ring,holes,y,col,n=[0,1,0]){
  const c=clean(ring),h=(holes||[]).map(clean);
  const v=c.map(p=>new THREE.Vector2(p[0],p[1])),hv=h.map(x=>x.map(p=>new THREE.Vector2(p[0],p[1])));
  let tris;try{tris=THREE.ShapeUtils.triangulateShape(v,hv);}catch{return;}
  const all=[...c,...h.flat()];
  for(const [i,j,k] of tris)b.tri([all[i][0],y,all[i][1]],[all[j][0],y,all[j][1]],[all[k][0],y,all[k][1]],n,col);
}
function wall(b,ring,y0,y1,col){
  const c=clean(ring),A=area(c);
  for(let i=0;i<c.length;i++){
    const p=c[i],q=c[(i+1)%c.length],dx=q[0]-p[0],dz=q[1]-p[1],L=Math.hypot(dx,dz);if(L<.01)continue;
    const n=A>0?[dz/L,0,-dx/L]:[-dz/L,0,dx/L];
    const shade=.9+.1*Math.abs(n[0]);const cc=[col[0]*shade,col[1]*shade,col[2]*shade];
    b.tri([p[0],y0,p[1]],[q[0],y0,q[1]],[q[0],y1,q[1]],n,cc);b.tri([p[0],y0,p[1]],[q[0],y1,q[1]],[p[0],y1,p[1]],n,cc);
  }
}
const hex=(h)=>{const c=new THREE.Color(h);return [c.r,c.g,c.b];};

export function buildGeoLayerObject(o){
  const {layer,features,seed}=o.props,rnd=mulberry32(seed),g=new THREE.Group();g.name='geo-'+layer;
  const mk=(b,m,{cast=true,receive=true,name}={})=>{const geo=b.geometry();if(!geo)return;const me=new THREE.Mesh(geo,m);me.castShadow=cast;me.receiveShadow=receive;me.name=name||layer;g.add(me);};
  if(layer==='buildings'){
    const b=new Builder(),m=mat('bld',()=>std('#ffffff',{vertexColors:true,roughness:.85}));
    for(const f of features){
      const base=hex(BRICKS[Math.floor(rnd()*BRICKS.length)]),tall=f.h>30;
      const dflt=tall?hex(TALL[Math.floor(rnd()*TALL.length)]):base;
      const col=f.fc?hex(f.fc):dflt;   // fc = via streetref geaccepteerde gevelkleur (onzekere reconstructies hebben fcs.u=1)
      wall(b,f.ring,0,f.h,col);
      const roofCol=f.rc?hex(f.rc):tall?[.45,.47,.5]:[.32,.28,.27];fillPolygon(b,f.ring,f.holes,f.h,roofCol,[0,1,0]);
    }
    mk(b,m,{name:'buildings'});
    g.userData.colliders=features.map(f=>{const c=clean(f.ring);let x1=1e9,z1=1e9,x2=-1e9,z2=-1e9;for(const [x,z] of c){x1=Math.min(x1,x);x2=Math.max(x2,x);z1=Math.min(z1,z);z2=Math.max(z2,z);}return [o.position[0]+x1,o.position[2]+z1,o.position[0]+x2,o.position[2]+z2];});   // grove AABB per gebouw (voetafdruk-bbox)
  }else if(layer==='roads'||layer==='green'||layer==='water'||layer==='bridges'){
    const by={};
    for(const f of features){
      let key,y,col,mm;
      if(layer==='roads'){const [c,yy]=ROAD[f.cls]||ROAD.paved;key='r'+f.cls;y=yy+(f.lvl>0?.35:0)+(f.lvl<0?-.2:0);col=hex(c);}
      else if(layer==='green'){key=f.veg?'grass':'bare';y=f.veg?.07:.02;col=hex(f.veg?'#5d7a45':'#a39b86');}
      else if(layer==='water'){key='water';y=-.35;col=hex('#4d6f7e');}
      else{key='deck';y=f.kw?.1:.12;col=hex('#7b7d80');}
      (by[key]||(by[key]={b:new Builder(),y}));fillPolygon(by[key].b,f.ring,f.holes,y,col);
      if(layer==='bridges'&&!f.kw){wall(by[key].b,f.ring,y-1.2,y,col.map(v=>v*.8));}
    }
    for(const [k,{b}] of Object.entries(by)){
      const m=k==='water'?mat('water',()=>std('#ffffff',{vertexColors:true,roughness:.08,metalness:.1,transparent:true,opacity:.9})):mat('flat',()=>std('#ffffff',{vertexColors:true,roughness:.95}));
      mk(b,m,{cast:layer==='bridges',name:layer+':'+k});
    }
  }else if(layer==='trees'||layer==='furniture'){
    const b=new Builder();
    for(const f of features){
      const [x,z]=f.p;
      if(layer==='trees'){
        const h=5+rnd()*4,r=1.6+rnd()*1.4,trunk=hex('#5a4632'),leaf=hex(['#3f6b35','#4a7a3a','#35602f'][Math.floor(rnd()*3)]);
        for(let i=0;i<6;i++){const a0=i/6*Math.PI*2,a1=(i+1)/6*Math.PI*2;
          b.tri([x+Math.cos(a0)*.18,0,z+Math.sin(a0)*.18],[x+Math.cos(a1)*.18,0,z+Math.sin(a1)*.18],[x,h*.55,z],[Math.cos((a0+a1)/2),.2,Math.sin((a0+a1)/2)],trunk);
          b.tri([x+Math.cos(a0)*r,h*.35,z+Math.sin(a0)*r],[x+Math.cos(a1)*r,h*.35,z+Math.sin(a1)*r],[x,h,z],[Math.cos((a0+a1)/2),.5,Math.sin((a0+a1)/2)],leaf);}
      }else{ // straatmeubilair: paaltje/lantaarn als dunne zuil
        const h=/lantaarn|verlichting|lamp/i.test(String(f.t))?5.5:1.1,w=.07,col=hex('#3a3d42');
        wall(b,[[x-w,z-w],[x+w,z-w],[x+w,z+w],[x-w,z+w]],0,h,col);fillPolygon(b,[[x-w,z-w],[x+w,z-w],[x+w,z+w],[x-w,z+w]],null,h,col);
      }
    }
    mk(b,mat('flat',()=>std('#ffffff',{vertexColors:true,roughness:.95})),{name:layer});
  }
  return g;
}
export function registerGeoBuilders(runtime){
  runtime.registerProcedural('geo-layer',o=>buildGeoLayerObject(o));
  runtime.registerProcedural('ground-plane',o=>{
    const {size=1000,color='#6f7a5e',y=-.6}=o.props,m=new THREE.Mesh(new THREE.PlaneGeometry(size,size),mat('ground'+color,()=>std(color,{roughness:1})));
    m.rotation.x=-Math.PI/2;m.position.set(0,y,0);m.receiveShadow=true;const g=new THREE.Group();g.add(m);return g;
  });
}
