// Zelfde lokale stelsel als tools/worldgen/geo.mjs: ENU-raakvlak rond de oorsprong.
// x = oost, y = NAP-hoogte, z = zuid (meters).
export const ORIGIN = {lat: 51.9090, lon: 4.4860};
const A = 6378137.0, F = 1 / 298.257223563, E2 = F * (2 - F), D2R = Math.PI / 180;
function ecef(lat, lon, h = 0) {
  const la = lat * D2R, lo = lon * D2R, s = Math.sin(la), c = Math.cos(la);
  const N = A / Math.sqrt(1 - E2 * s * s);
  return [(N + h) * c * Math.cos(lo), (N + h) * c * Math.sin(lo), (N * (1 - E2) + h) * s];
}
const O = ecef(ORIGIN.lat, ORIGIN.lon);
const sl = Math.sin(ORIGIN.lat * D2R), cl = Math.cos(ORIGIN.lat * D2R), so = Math.sin(ORIGIN.lon * D2R), co = Math.cos(ORIGIN.lon * D2R);
// WGS84 -> [x, z]
export function ll(lat, lon) {
  const [X, Y, Z] = ecef(lat, lon);
  const dx = X - O[0], dy = Y - O[1], dz = Z - O[2];
  const e = -so * dx + co * dy, n = -sl * co * dx - sl * so * dy + cl * dz;
  return [e, -n];
}
