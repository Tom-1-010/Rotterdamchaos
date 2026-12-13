// Parser voor 3D Tiles 1.0 (cmpt/b3dm met glTF 2.0 + KHR_techniques_webgl + CESIUM_RTC),
// zoals geserveerd door 3drotterdam.nl (virtualcitySYSTEMS). Zet alle geometrie om naar het
// lokale game-stelsel (zie geo.mjs) en geeft primitieven met optionele JPEG-textuur terug.
import {ecefToLocal} from './geo.mjs';

function mat4mul(a, b) { // kolom-major
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function nodeMatrix(n) {
  if (n.matrix) return n.matrix;
  const t = n.translation || [0, 0, 0], s = n.scale || [1, 1, 1];
  let [x, y, z, w] = n.rotation || [0, 0, 0, 1];
  const l = Math.hypot(x, y, z, w) || 1; x /= l; y /= l; z /= l; w /= l;
  return [
    (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    t[0], t[1], t[2], 1];
}

function readAccessor(json, bin, idx) {
  const a = json.accessors[idx], bv = json.bufferViews[a.bufferView];
  const n = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4}[a.type];
  const C = {5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5121: Uint8Array, 5122: Int16Array, 5120: Int8Array}[a.componentType];
  const cs = C.BYTES_PER_ELEMENT;
  const stride = bv.byteStride || n * cs;
  const base = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const out = new Float32Array(a.count * n);
  const get = {5126: (o) => dv.getFloat32(o, true), 5123: (o) => dv.getUint16(o, true), 5125: (o) => dv.getUint32(o, true), 5121: (o) => dv.getUint8(o), 5122: (o) => dv.getInt16(o, true), 5120: (o) => dv.getInt8(o)}[a.componentType];
  for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = get(base + i * stride + k * cs);
  if (a.normalized) {
    const d = {5121: 255, 5123: 65535, 5120: 127, 5122: 32767}[a.componentType];
    if (d) for (let i = 0; i < out.length; i++) out[i] /= d;
  }
  return {data: out, n, count: a.count};
}

function parseGlb(glb, rtcFromFeatureTable) {
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('geen glb');
  let off = 12, json = null, bin = null;
  const total = Math.min(glb.byteLength, dv.getUint32(8, true) || glb.byteLength);
  while (off + 8 <= total) {
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
    const chunk = glb.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(Buffer.from(chunk).toString('utf8'));
    else if (type === 0x004e4942) bin = chunk;
    off += 8 + len;
  }
  const rtc = json.extensions?.CESIUM_RTC?.center || rtcFromFeatureTable || [0, 0, 0];
  const images = (json.images || []).map(im => {
    const bv = json.bufferViews[im.bufferView];
    return Buffer.from(bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength));
  });
  const textureImage = (json.textures || []).map(t => t.source);
  const prims = [];
  const scene = json.scenes?.[json.scene || 0];
  const visit = (ni, parent) => {
    const n = json.nodes[ni];
    const m = mat4mul(parent, nodeMatrix(n));
    if (n.mesh !== undefined) {
      for (const p of json.meshes[n.mesh].primitives) {
        if ((p.mode ?? 4) !== 4) continue;
        const pos = readAccessor(json, bin, p.attributes.POSITION);
        const nor = p.attributes.NORMAL !== undefined ? readAccessor(json, bin, p.attributes.NORMAL) : null;
        const uv = p.attributes.TEXCOORD_0 !== undefined ? readAccessor(json, bin, p.attributes.TEXCOORD_0) : null;
        const bid = p.attributes._BATCHID !== undefined ? readAccessor(json, bin, p.attributes._BATCHID) : null;
        let index = p.indices !== undefined ? readAccessor(json, bin, p.indices).data : null;
        const mat = json.materials?.[p.material] || {};
        const vals = mat.extensions?.KHR_techniques_webgl?.values || {};
        const pbr = mat.pbrMetallicRoughness || {};
        const texInfo = vals.u_diffuse_tex || pbr.baseColorTexture;
        const color = vals.u_diffuse_mat || pbr.baseColorFactor || [0.8, 0.8, 0.8, 1];
        const image = texInfo && uv ? textureImage[texInfo.index] : null;
        // naar ECEF: node-matrix, dan glTF Y-up -> 3D Tiles Z-up, dan RTC
        const P = new Float32Array(pos.count * 3), N = new Float32Array(pos.count * 3);
        const tmp = [0, 0, 0];
        for (let i = 0; i < pos.count; i++) {
          const x = pos.data[i * 3], y = pos.data[i * 3 + 1], z = pos.data[i * 3 + 2];
          const qx = m[0] * x + m[4] * y + m[8] * z + m[12];
          const qy = m[1] * x + m[5] * y + m[9] * z + m[13];
          const qz = m[2] * x + m[6] * y + m[10] * z + m[14];
          ecefToLocal(qx + rtc[0], -qz + rtc[1], qy + rtc[2], tmp);
          P[i * 3] = tmp[0]; P[i * 3 + 1] = tmp[1]; P[i * 3 + 2] = tmp[2];
        }
        // normalen: zelfde rotatie (ECEF-richting -> lokaal) via twee punten
        if (nor) {
          const a = [0, 0, 0], b = [0, 0, 0];
          ecefToLocal(rtc[0], rtc[1], rtc[2], a);
          for (let i = 0; i < pos.count; i++) {
            const x = nor.data[i * 3], y = nor.data[i * 3 + 1], z = nor.data[i * 3 + 2];
            const qx = m[0] * x + m[4] * y + m[8] * z, qy = m[1] * x + m[5] * y + m[9] * z, qz = m[2] * x + m[6] * y + m[10] * z;
            ecefToLocal(rtc[0] + qx, rtc[1] - qz, rtc[2] + qy, b);
            let nx = b[0] - a[0], ny = b[1] - a[1], nz = b[2] - a[2];
            const l = Math.hypot(nx, ny, nz) || 1;
            N[i * 3] = nx / l; N[i * 3 + 1] = ny / l; N[i * 3 + 2] = nz / l;
          }
        }
        if (!index) { index = new Uint32Array(pos.count); for (let i = 0; i < pos.count; i++) index[i] = i; }
        prims.push({position: P, normal: nor ? N : null, uv: image !== null ? uv.data : null, batch: bid ? bid.data : null, index: Uint32Array.from(index), image, color});
      }
    }
    for (const c of n.children || []) visit(c, m);
  };
  for (const r of scene?.nodes || json.nodes.map((_, i) => i)) visit(r, I4);
  return {prims, images};
}

function parseB3dm(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const ftj = dv.getUint32(12, true), ftb = dv.getUint32(16, true), btj = dv.getUint32(20, true), btb = dv.getUint32(24, true);
  let ft = {};
  try { ft = JSON.parse(Buffer.from(buf.subarray(28, 28 + ftj)).toString('utf8').trim() || '{}'); } catch {}
  let bt = null;
  try { if (btj) bt = JSON.parse(Buffer.from(buf.subarray(28 + ftj + ftb, 28 + ftj + ftb + btj)).toString('utf8')); } catch {}
  let rtc = null;
  if (ft.RTC_CENTER) {
    if (Array.isArray(ft.RTC_CENTER)) rtc = ft.RTC_CENTER;
    else { const o = 28 + ftj + ft.RTC_CENTER.byteOffset; rtc = [0, 1, 2].map(i => dv.getFloat32(o + i * 4, true)); }
  }
  const glb = buf.subarray(28 + ftj + ftb + btj + btb);
  const r = parseGlb(glb, rtc);
  r.batchTable = bt;
  return r;
}

// Geeft {prims, images, batchTables} van een cmpt- of b3dm-bestand.
export function parseTile(buf) {
  const magic = Buffer.from(buf.subarray(0, 4)).toString('ascii');
  const out = {prims: [], images: [], batchTables: []};
  const add = (r) => {
    const base = out.images.length;
    out.images.push(...r.images);
    for (const p of r.prims) { if (p.image !== null) p.image += base; out.prims.push(p); }
    if (r.batchTable) out.batchTables.push(r.batchTable);
  };
  if (magic === 'b3dm') add(parseB3dm(buf));
  else if (magic === 'cmpt') {
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const n = dv.getUint32(12, true);
    let off = 16;
    for (let i = 0; i < n; i++) {
      const m = Buffer.from(buf.subarray(off, off + 4)).toString('ascii');
      const len = dv.getUint32(off + 8, true);
      if (m === 'b3dm') add(parseB3dm(buf.subarray(off, off + len)));
      else if (m === 'cmpt') { const r = parseTile(buf.subarray(off, off + len)); add({prims: r.prims, images: r.images}); }
      off += len;
    }
  } else if (magic === 'glTF') add(parseGlb(buf, null));
  return out;
}
