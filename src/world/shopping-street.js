import * as T from 'three';
import {masonry,lettering,displayWindow} from './materials.js';

export const start={x:32,z:61};
const names=['Het Kompas','Atelier Noor','Koffie aan Zee','Havenboek','De Graankorrel','Studio West','Roos & Riet','Bakkerij Vink','De Wolkamer',
  'De Waterman','Vis van Bas','De Theetuin','Bril aan de Maas','Kade Mode','Plaat & Groef','De Korenaar','Van Dijk Bloemen','Kaaslokaal'];
const paints=['#21443f','#263748','#883a32','#362821','#424e42','#73432c','#285354','#842e25','#303540'];
const walls=[0xc48665,0xe0b68f,0x985444,0xffeee0,0xb46e50,0x906057];
const chalk=0xf5ebd6,iron=0x293034,wood=0x844c2e,gold=0xd6ac61;

// Hide only the canopy crossing the sight line to the player.
const awnings=[];
const ray=new T.Ray(),hit=new T.Vector3();
export function showAwnings(eye,feet){
  ray.origin.copy(feet);ray.origin.y+=1.3;
  ray.direction.subVectors(eye,ray.origin).normalize();
  for(const {mesh,bounds} of awnings){
    mesh.visible=!ray.intersectBox(bounds,hit)||hit.distanceTo(ray.origin)>eye.distanceTo(ray.origin);
  }
}

export function buildShoppingStreet({scene,canvasTex,addCollider,shopMat,facadeMats}){
  const brick=masonry(canvasTex),stone=masonry(canvasTex,true);
  const florist=displayWindow(canvasTex,true),bakery=displayWindow(canvasTex,false);
  const solid=new T.MeshStandardMaterial({roughness:.8});
  const cube=new T.BoxGeometry(),leaf=new T.IcosahedronGeometry(1,1);
  const tyre=new T.TorusGeometry(.34,.026,6,28);
  const batches=new Map(),tmp=new T.Object3D();
  function part(color,x,y,z,w,h,d,geo=cube,angle=0){
    if(!batches.has(geo))batches.set(geo,[]);
    tmp.position.set(x,y,z);tmp.scale.set(w,h,d);tmp.rotation.set(angle,0,0);tmp.updateMatrix();
    batches.get(geo).push([tmp.matrix.clone(),new T.Color(color)]);
  }
  function panel(mat,x,y,z,width,height,angle,repeat=0,tint){
    const geo=new T.PlaneGeometry(width,height);
    if(repeat){
      const uv=geo.attributes.uv;
      for(let i=0;i<4;i++)uv.setXY(i,uv.getX(i)*width/repeat,uv.getY(i)*height/repeat);
    }
    const mesh=new T.Mesh(geo,tint?mat.clone():mat);
    if(tint)mesh.material.color.setHex(tint);
    mesh.position.set(x,y,z);
    if(angle===null)mesh.rotation.x=-Math.PI/2;else mesh.rotation.y=angle;
    if(!mat.transparent)mesh.renderOrder=-1;
    mesh.receiveShadow=true;scene.add(mesh);
  }
  panel(stone,32,.129,40,10,65,null,3.2);
  const obstacles=[];
  for(const s of [-1,1]){
    const x=32+s*5;
    for(const [offset,width,col] of [[1.45,.17,0x82786c],[1.56,.04,0xc1b7a5],[1.34,.04,0xc1b7a5],[.1,.2,0x888075]])
      part(col,x-s*offset,.128,40,width,.012,65);
    let edge=7.5;
    const spans=s<0?[8,6,7,9,6,7,8,7,7]:[7,8,6,7,8,6,7,9,7];
    spans.forEach((w,i)=>{
      const z=edge+w/2,id=i+(s>0?9:0),style=(i+(s>0?3:0))%4;
      const paint=paints[(id+(s>0?3:0))%9],wall=walls[(i*5+(s>0?2:0))%6];
      const floors=[3,2,1,2,3,2,2,2,3][(i+(s>0?2:0))%9],h=3.65+floors*3.05;
      const angle=-s*Math.PI/2;
      const rail=(color,u,y,out,b,height,depth)=>part(color,x-s*out,y,z+s*u,depth,height,b);
      const face=(mat,u,y,out,b,height,repeat,tint)=>panel(mat,x-s*out,y,z+s*u,b,height,angle,repeat,tint);
      addCollider(x-s*.14,edge,x+s*14,edge+w);
      rail(wall,0,h/2,-7.36,w,h,13.28);
      face(brick,0,(h+3.6)/2,0,w,h-3.6,3.2,wall);
      rail(wall,0,(h+3.6)/2,-.37,w,h-3.6,.72);
      panel(facadeMats[id%facadeMats.length],x+s*14.02,h/2,z,w,h,-angle,7);
      if(i===0||i===8){
        panel(facadeMats[id%facadeMats.length],x+s*7,h/2,i===0?7.48:72.52,14,h,i===0?Math.PI:0,7);
        if(i===0&&s<0)for(let k=0;k<5;k++){
          rail(wall,0,h+.3+k*.6,-.26,w-k*1.42,.61,.58);
          rail(chalk,0,h+.6+k*.6,-.26,w-k*1.42+.2,.12,.75);
        }
      }
      rail(iron,0,h,-7,w,.22,14.4);
      rail(chalk,0,h-.19,.06,w,.22,.46);
      rail(chalk,0,3.67,.08,w,.13,.42);
      rail(iron,-w/2+.1,h/2,.12,.09,h,.1);
      const cols=w>=7?3:2;
      for(let f=0;f<floors;f++)for(let j=0;j<cols;j++){
        const u=((j+.5)/cols-.5)*w,y=5.17+3.05*f;
        rail(chalk,u,y,.05,1.52,2.1,.14);
        rail([0x354349,0x536069,0x29363a][(j+f+i)%3],u,y,.13,1.31,1.91,.04);
        rail(0x65727a,u,y+.67,.153,1.31,.53,.012);
        if((i+j+f)%3===0)rail(0xb3a99a,u-.51,y,.152,.27,1.9,.012);
        rail(chalk,u,y+.38,.16,1.38,.074,.08);
        if(style!==1)rail(chalk,u,y,.16,.054,1.95,.07);
        rail(0xddd4bf,u,y-1.08,.14,1.71,.12,.35);
        if(style===0)rail(chalk,u,y+1.12,.08,1.74,.17,.18);
      }
      // Shop bays flank a recessed, glazed door.
      const door=style===0?0:(style===1?1:-1)*(w/2-1.14);
      for(const [a,b] of [[-w/2,door-.73],[door+.73,w/2]]){
        const span=b-a,u=(a+b)/2;
        rail(paint,u,1.54,-.35,span,2.92,.74);
        if(span>.8){
          face([6,16].includes(id)?florist:[4,7,15,17].includes(id)?bakery:shopMat,u,1.61,.03,span-.18,2.38);
          rail(paint,u,2.36,.1,span,.09,.16);
          rail(chalk,u,.44,.12,span,.09,.3);
          const bays=Math.ceil(span/(style===1?2.45:1.55));
          for(let k=0;k<=bays;k++)rail(paint,a+k*span/bays,1.57,.1,.115,2.83,.21);
        }
      }
      rail(paint,door,1.52,-.62,1.46,2.94,.18);
      face(shopMat,door,1.67,-.51,1.16,2.29);
      rail(paint,door,2.32,-.46,1.28,.1,.09);
      rail(gold,door+.46,1.29,-.42,.05,.54,.08);
      rail(0xbdb6a9,door,.147,-.28,1.45,.07,1.1);
      rail(paint,0,3.25,-.26,w,.84,1);
      face(lettering(canvasTex,names[id],paint,style),0,3.25,.25,w-.24,.75);
      if(style===2||style===0||id===16){
        const first=batches.get(cube).length;
        const n=Math.floor(w*2.7);
        for(let k=0;k<n;k++){
          const color=(style===2&&id!==16)||k%2?paint:chalk;
          const u=(k+.5)*w/n-w/2;
          part(color,x-s*.79,2.78,z+s*u,1.35,.07,w/n,cube,0);
          rail(color,u,2.64,1.44,w/n,.27,.055);
        }
        rail(gold,0,2.52,1.47,w,.028,.02);
        const mesh=instance(cube,batches.get(cube).splice(first));
        awnings.push({mesh,bounds:new T.Box3().setFromObject(mesh).expandByScalar(.35)});
      }
      if(i===7&&s===1){
        rail(iron,-w/2+.4,3.98,.17,1.62,.35,.08);
        face(lettering(canvasTex,'Loodsstraat','#173763',1),-w/2+.4,3.98,.22,1.56,.31);
      }
      edge+=w;
    });
  }
  function obstacle(x,z,w,d){
    const collider=addCollider(x-w/2,z-d/2,x+w/2,z+d/2);
    collider.low=true;obstacles.push(collider);
  }
  for(const z of [9,71])for(const x of [30.4,33.6]){
    part(iron,x,.6,z,.14,.95,.14);part(chalk,x,.92,z,.15,.07,.15);
    obstacle(x,z,.16,.16);
  }
  for(const [x,z] of [[35.9,56],[28.1,45],[35.9,32],[28.1,19],[28.1,64]]){
    obstacle(x,z,1,1.6);
    part(iron,x,.42,z,1,.6,1.6);
    for(let i=0;i<4;i++)part(wood,x,.27+i*.125,z,1.04,.094,1.64);
    for(let j=0;j<17;j++)part([0x486136,0x657445,0x354f35][j%3],x+.3*Math.sin(j*4),.84+.14*Math.sin(j),z+.61*Math.cos(j*2),.34,.36,.33,leaf);
    for(let j=0;j<12;j++)part(j%3?0xcb5a52:0xffe6c1,x+.32*Math.sin(j),1.19,z+.63*Math.cos(j*3),.085,.09,.09,leaf);
  }
  obstacle(36,42,.8,2.3);
  for(const z of [41.2,42.8])part(iron,36,.42,z,.68,.58,.1);
  for(let i=0;i<4;i++){
    part(wood,35.7+i*.16,.69,42,.14,.08,2.3);
    part(wood,36.29,.76+i*.14,42,.08,.115,2.3);
  }
  for(const [x,z] of [[27.7,56],[27.83,53.8],[36.3,25]]){
    obstacle(x,z,.62,1.95);
    for(const dir of [-1,1]){
      part(iron,x,.5,z+dir*.6,1,1,1,tyre);
      part(iron,x,.76,z+dir*.48,.055,.69,.055,cube,-dir*.37);
      part(0x547982,x,.68,z+dir*.28,.056,.055,.69,cube,-dir*.55);
    }
    part(iron,x,1.08,z-.34,.17,.09,.3);
    part(iron,x,1.13,z+.36,.56,.05,.06);
    part(0x547982,x,.93,z,.05,.055,.78);
  }
  const shade=canvasTex(512,2048,c=>{
    const g=c.createLinearGradient(0,0,512,0);
    for(const [u,a] of [[0,.56],[.06,.21],[.16,0],[.84,0],[.94,.21],[1,.56]])
      g.addColorStop(u,'rgba(24,16,12,'+a+')');
    c.fillStyle=g;c.fillRect(0,0,512,2048);
    c.scale(51.2,2048/65);c.translate(-27,-7.5);
    for(const b of obstacles){
      const x=(b.x1+b.x2)/2,z=(b.z1+b.z2)/2;
      c.save();c.translate(x,z);c.scale(.37+b.x2-b.x1,.37+b.z2-b.z1);
      const shadow=c.createRadialGradient(0,0,.24,0,0,.86);
      shadow.addColorStop(0,'#1d130fa8');shadow.addColorStop(1,'#29181000');
      c.fillStyle=shadow;c.fillRect(-1,-1,2,2);c.restore();
    }
  });
  panel(new T.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false}),32,.139,40,10,65,null);
  for(const [geo,list] of batches)instance(geo,list);
  function instance(geo,list){
    const batch=new T.InstancedMesh(geo,solid,list.length);
    list.forEach(([matrix,color],i)=>{batch.setMatrixAt(i,matrix);batch.setColorAt(i,color)});
    batch.renderOrder=-2;
    batch.castShadow=batch.receiveShadow=true;scene.add(batch);return batch;
  }
}

// Separate from the vehicle graph. Keep the two directions in different lanes.
export function addShoppers(spawnPed){
  for(const [x,z,dir] of [[29.5,53,-1],[34.6,49,1],[33.5,40,-1],[30.5,33,1],[29.5,21,-1],[34.6,16,1]]){
    const ped=spawnPed(x,z);
    ped.route={x,dir};ped.speed=1.35;
  }
}
export function shopperDirection(ped){
  const r=ped.route,p=ped.group.position;
  if(p.z<=11)r.dir=1;
  if(p.z>=69)r.dir=-1;
  return new T.Vector3((r.x-p.x)*2,0,r.dir).normalize();
}
