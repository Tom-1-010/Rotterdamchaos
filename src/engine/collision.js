/* 2D AABB-colliders (x/z-vlak). De pandcontouren van de echte wereld (RW) zitten in main.js: collideCircle = RW + collideAABBs. */
import {clamp} from './math.js';
export const colliders=[];           // {x1,x2,z1,z2,low}
export function addCollider(x1,z1,x2,z2,low=false){
  const c={x1:Math.min(x1,x2),x2:Math.max(x1,x2),z1:Math.min(z1,z2),z2:Math.max(z1,z2),low};
  colliders.push(c);return c;
}
export function removeCollider(c){const i=colliders.indexOf(c);if(i>=0)colliders.splice(i,1);return i>=0;}
// pandcontouren (RW) + losse obstakels (AABB)
export function collideAABBs(pos,r){
  let hit=false;
  for(const c of colliders){
    if(pos.x<c.x1-r||pos.x>c.x2+r||pos.z<c.z1-r||pos.z>c.z2+r)continue;
    const cx=clamp(pos.x,c.x1,c.x2),cz=clamp(pos.z,c.z1,c.z2);
    const dx=pos.x-cx,dz=pos.z-cz,d2=dx*dx+dz*dz;
    if(d2<r*r){
      hit=true;
      if(d2<1e-6){
        const left=pos.x-c.x1,right=c.x2-pos.x,top=pos.z-c.z1,bot=c.z2-pos.z;
        const m=Math.min(left,right,top,bot);
        if(m===left)pos.x=c.x1-r;else if(m===right)pos.x=c.x2+r;else if(m===top)pos.z=c.z1-r;else pos.z=c.z2+r;
      }else{
        const d=Math.sqrt(d2),push=(r-d)/d;
        pos.x+=dx*push;pos.z+=dz*push;
      }
    }
  }
  return hit;
}
export function rectsOverlap(a,b){return a.x1<b.x2&&a.x2>b.x1&&a.z1<b.z2&&a.z2>b.z1;}

