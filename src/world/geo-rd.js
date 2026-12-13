/* Geografische coördinaten <-> RD New (EPSG:28992) <-> lokale spelmeters.
   Spelconventie: x = oost, z = zuid (dus z = -(noord)), y = omhoog. 1 eenheid = 1 meter.
   RD is conform met schaal ~1 binnen Nederland: lokale meters = RD-verschil (afwijking < 0,3 m/km buiten de oorsprong).
   Formules: benadering Schreutelkamp/Strang van Hees (nauwkeurig tot ~1 m binnen Nederland). */
const X0=155000,Y0=463000,PHI0=52.15517440,LAM0=5.38720621;
const sum=(terms,a,b,fa,fb)=>terms.reduce((s,[p,q,k])=>s+k*Math.pow(a,p)*Math.pow(b,q),0);
const RD_X=[[0,1,190094.945],[1,1,-11832.228],[2,1,-114.221],[0,3,-32.391],[1,0,-0.705],[3,1,-2.340],[1,3,-0.608],[0,2,-0.008],[2,3,0.148]];
const RD_Y=[[1,0,309056.544],[0,2,3638.893],[2,0,73.077],[1,2,-157.984],[3,0,59.788],[0,1,0.433],[2,2,-6.439],[1,1,-0.032],[0,4,0.092],[1,4,-0.054]];
const LAT=[[0,1,3235.65389],[2,0,-32.58297],[0,2,-0.24750],[2,1,-0.84978],[0,3,-0.06550],[2,2,-0.01709],[1,0,-0.00738],[4,0,0.00530],[2,3,-0.00039],[4,1,0.00033],[1,1,-0.00012]];
const LON=[[1,0,5260.52916],[1,1,105.94684],[1,2,2.45656],[3,0,-0.81885],[1,3,0.05594],[3,1,-0.05607],[0,1,0.01199],[3,2,-0.00256],[1,4,0.00128],[0,2,0.00022],[2,0,-0.00022],[5,0,0.00026]];

export function wgs84ToRD(lat,lon){
  const dp=0.36*(lat-PHI0),dl=0.36*(lon-LAM0);
  return {x:X0+sum(RD_X,dp,dl),y:Y0+sum(RD_Y,dp,dl)};
}
export function rdToWgs84(x,y){
  const dx=(x-X0)*1e-5,dy=(y-Y0)*1e-5;
  // p = macht van dx, q = macht van dy
  return {lat:PHI0+sum(LAT,dx,dy)/3600,lon:LAM0+sum(LON,dx,dy)/3600};
}

/** Projectie met een vaste oorsprong (RD-meters). Rotterdam-dev: oorsprong bij de Erasmusbrug-zuidpyloon. */
export function createProjection(originRD){
  const {x:ox,y:oy}=originRD;
  return {
    origin:{...originRD},
    rdToLocal:(x,y)=>({x:x-ox,z:-(y-oy)}),
    localToRD:(x,z)=>({x:ox+x,y:oy-z}),
    wgs84ToLocal(lat,lon){const r=wgs84ToRD(lat,lon);return {x:r.x-ox,z:-(r.y-oy)};},
    localToWgs84(x,z){return rdToWgs84(ox+x,oy-z);}
  };
}
/** Lat/lon-bbox -> RD-bbox [minX,minY,maxX,maxY]. */
export function bboxWgs84ToRD([south,west,north,east]){
  const a=wgs84ToRD(south,west),b=wgs84ToRD(north,east);
  return [Math.min(a.x,b.x),Math.min(a.y,b.y),Math.max(a.x,b.x),Math.max(a.y,b.y)];
}
