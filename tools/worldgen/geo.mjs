// Gedeelde geodetische hulpfuncties: WGS84 <-> ECEF <-> lokaal ENU (game-assen).
// Game-assen: x = oost, y = omhoog, z = zuid. Alle pipeline-stappen gebruiken dit stelsel,
// zodat 3D-tegels (ECEF), OSM (lat/lon) en AHN (RD New) exact op elkaar vallen.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '../..');
export const CONFIG = JSON.parse(fs.readFileSync(path.join(HERE, 'config.json'), 'utf8'));
export const AREA = CONFIG.areas[process.env.AREA || CONFIG.area];

const A = 6378137.0, F = 1 / 298.257223563, E2 = F * (2 - F);
const D2R = Math.PI / 180;

export function geodeticToEcef(latDeg, lonDeg, h = 0) {
  const lat = latDeg * D2R, lon = lonDeg * D2R;
  const s = Math.sin(lat), c = Math.cos(lat);
  const N = A / Math.sqrt(1 - E2 * s * s);
  return [(N + h) * c * Math.cos(lon), (N + h) * c * Math.sin(lon), (N * (1 - E2) + h) * s];
}
export function ecefToGeodetic(x, y, z) {
  const lon = Math.atan2(y, x), p = Math.hypot(x, y);
  let lat = Math.atan2(z, p * (1 - E2)), h = 0;
  for (let i = 0; i < 6; i++) {
    const s = Math.sin(lat), N = A / Math.sqrt(1 - E2 * s * s);
    h = p / Math.cos(lat) - N;
    lat = Math.atan2(z, p * (1 - E2 * N / (N + h)));
  }
  return [lat / D2R, lon / D2R, h];
}

const O = CONFIG.origin;
const lat0 = O.lat * D2R, lon0 = O.lon * D2R;
const sl = Math.sin(lat0), cl = Math.cos(lat0), so = Math.sin(lon0), co = Math.cos(lon0);
// De 3drotterdam-tegels coderen NAP-hoogtes direct als ellipsoïdische hoogte. Daarom ligt de
// oorsprong op h = 0: y is dan rechtstreeks de NAP-hoogte (m), net als AHN.
export const GEOID = 0;
const ORIGIN_ECEF = geodeticToEcef(O.lat, O.lon, GEOID);

// ECEF -> game (x oost, y omhoog, z zuid)
export function ecefToLocal(X, Y, Z, out = [0, 0, 0]) {
  const dx = X - ORIGIN_ECEF[0], dy = Y - ORIGIN_ECEF[1], dz = Z - ORIGIN_ECEF[2];
  const e = -so * dx + co * dy;
  const n = -sl * co * dx - sl * so * dy + cl * dz;
  const u = cl * co * dx + cl * so * dy + sl * dz;
  out[0] = e; out[1] = u; out[2] = -n;
  return out;
}
export function lonLatToLocal(lon, lat, h = GEOID) {
  const [X, Y, Z] = geodeticToEcef(lat, lon, h);
  return ecefToLocal(X, Y, Z);
}
// game -> lon/lat (voor bbox-queries)
export function localToLonLat(x, z) {
  const e = x, n = -z, u = 0;
  const X = ORIGIN_ECEF[0] - so * e - sl * co * n + cl * co * u;
  const Y = ORIGIN_ECEF[1] + co * e - sl * so * n + cl * so * u;
  const Z = ORIGIN_ECEF[2] + cl * n + sl * u;
  const [lat, lon] = ecefToGeodetic(X, Y, Z);
  return [lon, lat];
}
export function areaLonLatBox(area = AREA, pad = 0) {
  const pts = [[area.x[0] - pad, area.z[0] - pad], [area.x[1] + pad, area.z[0] - pad], [area.x[0] - pad, area.z[1] + pad], [area.x[1] + pad, area.z[1] + pad]]
    .map(([x, z]) => localToLonLat(x, z));
  return {
    west: Math.min(...pts.map(p => p[0])), east: Math.max(...pts.map(p => p[0])),
    south: Math.min(...pts.map(p => p[1])), north: Math.max(...pts.map(p => p[1])),
  };
}
export function ensureDir(d) { fs.mkdirSync(d, {recursive: true}); return d; }
export const CACHE = ensureDir(path.join(HERE, 'cache'));
export const OUT = ensureDir(path.join(ROOT, 'public', 'world'));
