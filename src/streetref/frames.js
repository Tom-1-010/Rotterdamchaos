/* Coördinatenframes voor streetref (puur). Twee lokale stelsels bestaan naast elkaar:
   - legacy: ENU-raakvlak in WGS84 (51.9090, 4.4860) — hoofdspel, wegenbestand public/world/roads.json (x oost, z zuid).
   - dev: oorsprong RD 92960,436066 (config/districts.json, wereld rotterdam-dev). */
import {ll,ORIGIN} from '../world/geo.js';
import {createProjection} from '../world/geo-rd.js';
export const DEV_ORIGIN_RD={x:92960,y:436066};
export const devProj=createProjection(DEV_ORIGIN_RD);
const M_LAT=111132.9,M_LON=111319.5*Math.cos(ORIGIN.lat*Math.PI/180);
/** legacy-lokaal [x,z] -> {lat,lon} (inverse van ll() via Newton-iteratie; < 1 mm). */
export function legacyToWgs(x,z){
  let lat=ORIGIN.lat-z/M_LAT,lon=ORIGIN.lon+x/M_LON;
  for(let i=0;i<4;i++){const [px,pz]=ll(lat,lon);lat-=(-(pz-z))/M_LAT;lon+=(x-px)/M_LON;}
  return {lat,lon};
}
export const wgsToLegacy=(lat,lon)=>{const [x,z]=ll(lat,lon);return {x,z};};
export const wgsToDev=(lat,lon)=>devProj.wgs84ToLocal(lat,lon);
export const devToWgs=(x,z)=>devProj.localToWgs84(x,z);
export const legacyToDev=(x,z)=>{const w=legacyToWgs(x,z);return wgsToDev(w.lat,w.lon);};
export const devToLegacy=(x,z)=>{const w=devToWgs(x,z);return wgsToLegacy(w.lat,w.lon);};
/** Haversine-afstand in meters. */
export function haversine(a,b){const R=6371008.8,r=Math.PI/180,dla=(b.lat-a.lat)*r,dlo=(b.lon-a.lon)*r,s=Math.sin(dla/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dlo/2)**2;return 2*R*Math.asin(Math.sqrt(s));}
/** Kompasrichting (graden, 0=N, 90=O) van lokale vector (dx oost, dz zuid). */
export const compassFromLocal=(dx,dz)=>((Math.atan2(dx,-dz)*180/Math.PI)%360+360)%360;
export const localFromCompass=deg=>{const r=deg*Math.PI/180;return {dx:Math.sin(r),dz:-Math.cos(r)};};
export const angDiff=(a,b)=>{let d=((a-b)%360+540)%360-180;return d;};
