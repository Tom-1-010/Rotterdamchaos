/* Hulpfuncties om een door Meshy gegenereerde (samengesmolten) auto-mesh om te zetten
 * naar een game-voertuig: ruwe mesh lezen, naar spelcoördinaten draaien/schalen,
 * onderdelen (wielen, deuren, ramen, …) per driehoek classificeren, per onderdeel
 * versimpelen (meshoptimizer, met UV/normalen) en textuur per driehoek bemonsteren.
 *
 * Spelcoördinaten: +z = voorkant, +y = omhoog, x = zijwaarts; voertuigoorsprong op de
 * grond, in het midden van de lengte (zie docs/vehicles.md). */
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {MeshoptSimplifier} from 'meshoptimizer';
import sharp from 'sharp';

/** Leest de eerste primitive van een GLB: posities, normalen, uv, indices en de PBR-texturen. */
export async function readRawModel(file) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(file);
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const mat = prim.getMaterial();
  const tex = t => (t ? {data: Buffer.from(t.getImage()), mime: t.getMimeType()} : null);
  return {
    pos: Float32Array.from(prim.getAttribute('POSITION').getArray()),
    nrm: Float32Array.from(prim.getAttribute('NORMAL').getArray()),
    uv: Float32Array.from(prim.getAttribute('TEXCOORD_0').getArray()),
    idx: Uint32Array.from(prim.getIndices().getArray()),
    textures: {base: tex(mat.getBaseColorTexture()), normal: tex(mat.getNormalTexture()), mr: tex(mat.getMetallicRoughnessTexture())},
  };
}

/** Draait de ruwe mesh (auto kijkt naar -x) naar spelcoördinaten en schaalt naar `length` meter. */
export function toGameSpace(raw, {length = 4.389} = {}) {
  const {pos, nrm} = raw;
  let minX = 1e9, maxX = -1e9, minY = 1e9, minZ = 1e9, maxZ = -1e9;
  for (let i = 0; i < pos.length; i += 3) {
    minX = Math.min(minX, pos[i]); maxX = Math.max(maxX, pos[i]);
    minY = Math.min(minY, pos[i + 1]);
    minZ = Math.min(minZ, pos[i + 2]); maxZ = Math.max(maxZ, pos[i + 2]);
  }
  const s = length / (maxX - minX), cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const p = new Float32Array(pos.length), n = new Float32Array(nrm.length);
  // (rx, ry, rz) -> (gx, gy, gz) = ((rz-cz)·s, (ry-minY)·s, -(rx-cx)·s): rotatie om y, det +1
  for (let i = 0; i < pos.length; i += 3) {
    p[i] = (pos[i + 2] - cz) * s; p[i + 1] = (pos[i + 1] - minY) * s; p[i + 2] = -(pos[i] - cx) * s;
    n[i] = nrm[i + 2]; n[i + 1] = nrm[i + 1]; n[i + 2] = -nrm[i];
  }
  return {pos: p, nrm: n, uv: raw.uv, idx: raw.idx, scale: s};
}

/** Decodeert een textuur naar ruwe RGB(A)-pixels voor bemonstering per driehoek. */
export async function decodeTexture(tex) {
  const {data, info} = await sharp(tex.data).removeAlpha().raw().toBuffer({resolveWithObject: true});
  return {data, width: info.width, height: info.height};
}
export function sampleLuma(img, u, v) {
  const x = Math.min(img.width - 1, Math.max(0, Math.floor((u - Math.floor(u)) * img.width)));
  const y = Math.min(img.height - 1, Math.max(0, Math.floor((v - Math.floor(v)) * img.height)));
  const o = (y * img.width + x) * 3;
  return (0.2126 * img.data[o] + 0.7152 * img.data[o + 1] + 0.0722 * img.data[o + 2]) / 255;
}

/** Kleine mesh: compacte vertexbuffers + indices. */
export function extract(geo, triList) {
  const map = new Map(); let n = 0;
  const idx = new Uint32Array(triList.length * 3);
  for (let t = 0; t < triList.length; t++) for (let k = 0; k < 3; k++) {
    const v = geo.idx[triList[t] * 3 + k];
    let m = map.get(v);
    if (m === undefined) { m = n++; map.set(v, m); }
    idx[t * 3 + k] = m;
  }
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (const [v, m] of map) {
    pos.set(geo.pos.subarray(v * 3, v * 3 + 3), m * 3);
    nrm.set(geo.nrm.subarray(v * 3, v * 3 + 3), m * 3);
    uv.set(geo.uv.subarray(v * 2, v * 2 + 2), m * 2);
  }
  return {pos, nrm, uv, idx};
}

/** Versimpelt met behoud van UV en normalen. `lockBorder` houdt de rand vast (voor losse delen). */
export async function simplifyMesh(mesh, targetTris, {error = 0.02, lockBorder = false, uvWeight = 1.5, nrmWeight = 0.6} = {}) {
  await MeshoptSimplifier.ready;
  const n = mesh.pos.length / 3;
  const attrs = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) {
    attrs[i * 5] = mesh.nrm[i * 3]; attrs[i * 5 + 1] = mesh.nrm[i * 3 + 1]; attrs[i * 5 + 2] = mesh.nrm[i * 3 + 2];
    attrs[i * 5 + 3] = mesh.uv[i * 2]; attrs[i * 5 + 4] = mesh.uv[i * 2 + 1];
  }
  const flags = lockBorder ? ['LockBorder'] : [];
  const target = Math.min(mesh.idx.length, Math.max(3, Math.floor(targetTris) * 3));
  const [idx] = MeshoptSimplifier.simplifyWithAttributes(
    mesh.idx, mesh.pos, 3, attrs, 5, [nrmWeight, nrmWeight, nrmWeight, uvWeight, uvWeight], null, target, error, flags);
  return compact({...mesh, idx: Uint32Array.from(idx)});
}

/** Gooit ongebruikte vertices weg. */
export function compact(mesh) {
  const used = new Map(); let n = 0;
  const idx = new Uint32Array(mesh.idx.length);
  for (let i = 0; i < idx.length; i++) {
    let m = used.get(mesh.idx[i]);
    if (m === undefined) { m = n++; used.set(mesh.idx[i], m); }
    idx[i] = m;
  }
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (const [v, m] of used) {
    pos.set(mesh.pos.subarray(v * 3, v * 3 + 3), m * 3);
    nrm.set(mesh.nrm.subarray(v * 3, v * 3 + 3), m * 3);
    uv.set(mesh.uv.subarray(v * 2, v * 2 + 2), m * 2);
  }
  return {pos, nrm, uv, idx};
}

/** Verplaatst een mesh (bijv. naar het draaipunt van een wiel of deur). */
export function translated(mesh, [dx, dy, dz]) {
  const pos = new Float32Array(mesh.pos);
  for (let i = 0; i < pos.length; i += 3) { pos[i] -= dx; pos[i + 1] -= dy; pos[i + 2] -= dz; }
  return {...mesh, pos};
}

export function triCentroid(mesh, t) {
  const a = mesh.idx[t * 3] * 3, b = mesh.idx[t * 3 + 1] * 3, c = mesh.idx[t * 3 + 2] * 3;
  const P = mesh.pos;
  return [(P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3];
}
export function triNormal(mesh, t) {
  const a = mesh.idx[t * 3] * 3, b = mesh.idx[t * 3 + 1] * 3, c = mesh.idx[t * 3 + 2] * 3;
  const P = mesh.pos;
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
  const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}
export function triUV(mesh, t) {
  const a = mesh.idx[t * 3], b = mesh.idx[t * 3 + 1], c = mesh.idx[t * 3 + 2];
  return [(mesh.uv[a * 2] + mesh.uv[b * 2] + mesh.uv[c * 2]) / 3, (mesh.uv[a * 2 + 1] + mesh.uv[b * 2 + 1] + mesh.uv[c * 2 + 1]) / 3];
}
