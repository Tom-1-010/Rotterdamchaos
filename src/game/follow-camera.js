export function resetFollow(cam,yaw){
  // GTA V-achtig: ~4 m achter het personage, net boven schouderhoogte, licht naar rechts verschoven
  Object.assign(cam,{yaw:yaw+Math.PI,pitch:.13,dist:4.2,targetDist:4.2,init:false,shake:0,clearance:4.2});
}

// Clip the full orbit segment against inflated building footprints. Low street
// furniture blocks feet but can pass below the camera.
export function followDistance(cam,dir,colliders,dt){
  let limit=cam.dist;
  const p=cam.targetPos;
  for(const b of colliders){
    if(b.low)continue;
    const dx=dir.x||1e-10,dz=dir.z||1e-10;
    const a=(b.x1-.23-p.x)/dx,c=(b.x2+.23-p.x)/dx;
    const d=(b.z1-.23-p.z)/dz,e=(b.z2+.23-p.z)/dz;
    const near=Math.max(Math.min(a,c),Math.min(d,e));
    if(near>=0&&near<=Math.min(Math.max(a,c),Math.max(d,e)))limit=Math.min(limit,near);
  }
  const old=cam.clearance??limit;
  const desired=limit<cam.dist?limit*.91:limit;
  cam.clearance=Math.min(limit,old+(desired-old)*(1-Math.exp(-dt*(old>desired?18:4))));
  return cam.clearance;
}
