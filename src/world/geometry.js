import {clamp,lerp,dist2d} from '../engine/math.js';
import {BRIDGES,HARBOR,RIVER} from '../config/world.js';

/* Pure wereldgeometrie: water, brughoogte, grondhoogte. */
export function nodeKey(x,z){return x+','+z;}
export function isBridgeX(x){return BRIDGES.some(b=>Math.abs(x-b)<9);}
export function inWater(x,z){
  if(x>HARBOR.x1&&x<HARBOR.x2&&z>HARBOR.z1&&z<HARBOR.z2){if(!isBridgeX(x))return true;}
  if(z>RIVER.z1&&z<RIVER.z2&&!isBridgeX(x))return true;
  return false;
}
export function bridgeHeightAt(x,z){
  for(const cx of BRIDGES){
    if(Math.abs(x-cx)<10&&z>186&&z<282){
      const t=clamp((z-186)/96,0,1);
      return 2.6*Math.pow(Math.sin(Math.PI*t),.75);
    }
  }
  return 0;
}
export function groundHeight(x,z){return bridgeHeightAt(x,z);}
export function segmentClear(x1,z1,x2,z2){
  const len=dist2d(x1,z1,x2,z2),steps=Math.max(2,Math.ceil(len/9));
  for(let i=0;i<=steps;i++){
    const t=i/steps,x=lerp(x1,x2,t),z=lerp(z1,z2,t);
    if(inWater(x,z))return false;
  }
  return true;
}
