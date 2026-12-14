/* Meshy-GLB -> voertuigklare GLB: oriënteren, schalen, wielen splitsen (body + wheel_FL/FR/RL/RR).
 * Pure rekenwerk staat in meshy-vehicle.mjs; hier alleen glTF-Transform. */
import {transformPositions, bboxOf, orientationFor, wheelCenters, classifyTriangles, splitPrimitive, recenter} from './meshy-vehicle.mjs';

function applyMatrix(m, a, isNormal) {
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i += 3) {
    const x = a[i], y = a[i + 1], z = a[i + 2], w = isNormal ? 0 : 1;
    out[i] = m[0] * x + m[4] * y + m[8] * z + m[12] * w;
    out[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13] * w;
    out[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14] * w;
  }
  return out;
}

/** dims: {L,W,H,wb,r} echte afmetingen (m). Retourneert rapport met aantal driehoeken per onderdeel. */
export async function makeVehicleGlb(inFile, outFile, dims, {flip = false} = {}) {
  const {NodeIO} = await import('@gltf-transform/core');
  const {ALL_EXTENSIONS} = await import('@gltf-transform/extensions');
  const {MeshoptDecoder} = await import('meshoptimizer');
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder});
  const doc = await io.read(inFile);
  const root = doc.getRoot(), scene = root.getDefaultScene() || root.listScenes()[0];

  // 1. alle geometrie met wereldmatrix verzamelen
  const prims = [];
  for (const node of root.listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    const wm = node.getWorldMatrix();
    for (const p of mesh.listPrimitives()) {
      const pa = p.getAttribute('POSITION'); if (!pa) continue;
      const na = p.getAttribute('NORMAL'), ua = p.getAttribute('TEXCOORD_0'), idxA = p.getIndices();
      const count = pa.getCount();
      const idx = idxA ? Uint32Array.from(idxA.getArray()) : Uint32Array.from({length: count}, (_, i) => i);
      prims.push({
        material: p.getMaterial(), idx,
        pos: applyMatrix(wm, pa.getArray(), false),
        nor: na ? applyMatrix(wm, na.getArray(), true) : null,
        uv: ua ? Float32Array.from(ua.getArray()) : null,
      });
    }
  }
  if (!prims.length) throw new Error('GLB bevat geen geometrie');

  // 2. oriënteren + schalen (alle prims gezamenlijk)
  const all = {min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity]};
  for (const p of prims) { const b = bboxOf(p.pos); for (let k = 0; k < 3; k++) { all.min[k] = Math.min(all.min[k], b.min[k]); all.max[k] = Math.max(all.max[k], b.max[k]); } }
  const rotY = orientationFor(all);
  const rotated = prims.map(p => ({...p, pos: transformPositions(Float32Array.from(p.pos), {rotY})}));
  const rb = {min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity]};
  for (const p of rotated) { const b = bboxOf(p.pos); for (let k = 0; k < 3; k++) { rb.min[k] = Math.min(rb.min[k], b.min[k]); rb.max[k] = Math.max(rb.max[k], b.max[k]); } }
  const scale = dims.L / (rb.max[2] - rb.min[2]);
  const offset = [-(rb.min[0] + rb.max[0]) / 2 * scale, -rb.min[1] * scale, -(rb.min[2] + rb.max[2]) / 2 * scale];
  for (const p of rotated) {
    transformPositions(p.pos, {scale, offset, flip});
    if (p.nor) { // normalen alleen roteren (geen schaal/verschuiving)
      const c = Math.cos(rotY), s = Math.sin(rotY), f = flip ? -1 : 1;
      for (let i = 0; i < p.nor.length; i += 3) { const x = p.nor[i], z = p.nor[i + 2]; p.nor[i] = (c * x + s * z) * f; p.nor[i + 2] = (-s * x + c * z) * f; }
    }
  }
  // gemeten breedte -> W corrigeren zodat wielen op de buitenzijde zitten
  const fb = {min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity]};
  for (const p of rotated) { const b = bboxOf(p.pos); for (let k = 0; k < 3; k++) { fb.min[k] = Math.min(fb.min[k], b.min[k]); fb.max[k] = Math.max(fb.max[k], b.max[k]); } }
  const measured = {W: +(fb.max[0] - fb.min[0]).toFixed(3), H: +(fb.max[1] - fb.min[1]).toFixed(3), L: +(fb.max[2] - fb.min[2]).toFixed(3)};

  // 3. splitsen
  const geom = {W: measured.W, wb: dims.wb, r: dims.r};
  const centers = wheelCenters(geom);
  const parts = {body: [], FL: [], FR: [], RL: [], RR: []};
  for (const p of rotated) {
    const labels = classifyTriangles(p.pos, p.idx, geom);
    const attrs = {POSITION: {array: p.pos, size: 3}};
    if (p.nor) attrs.NORMAL = {array: p.nor, size: 3};
    if (p.uv) attrs.TEXCOORD_0 = {array: p.uv, size: 2};
    const split = splitPrimitive(attrs, p.idx, labels);
    for (const [label, g] of Object.entries(split)) parts[label].push({material: p.material, ...g});
  }

  // 4. nieuw scènegraaf
  for (const n of root.listNodes()) n.dispose();
  for (const m of root.listMeshes()) m.dispose();
  const buf = root.listBuffers()[0] || doc.createBuffer();
  const mkMesh = (name, list, center) => {
    const mesh = doc.createMesh(name);
    for (const g of list) {
      const prim = doc.createPrimitive();
      for (const [an, {array, size}] of Object.entries(g.attrs)) {
        const arr = an === 'POSITION' && center ? recenter(Float32Array.from(array), center) : array;
        prim.setAttribute(an, doc.createAccessor(an).setType(size === 3 ? 'VEC3' : 'VEC2').setArray(arr).setBuffer(buf));
      }
      prim.setIndices(doc.createAccessor('idx').setType('SCALAR').setArray(g.indices).setBuffer(buf));
      if (g.material) prim.setMaterial(g.material);
      mesh.addPrimitive(prim);
    }
    return mesh;
  };
  const bodyNode = doc.createNode('body').setMesh(mkMesh('body', parts.body));
  scene.addChild(bodyNode);
  const wheelTris = {};
  for (const w of ['FL', 'FR', 'RL', 'RR']) {
    const node = doc.createNode(`wheel_${w}`).setTranslation(centers[w]);
    const spin = doc.createNode(`wheel_${w}_spin`);
    if (parts[w].length) spin.setMesh(mkMesh(`wheel_${w}`, parts[w], centers[w]));
    node.addChild(spin); scene.addChild(node);
    wheelTris[w] = parts[w].reduce((s, g) => s + g.indices.length / 3, 0);
  }
  await io.write(outFile, doc);
  return {measured, scale: +scale.toFixed(5), rotY, flip, bodyTris: parts.body.reduce((s, g) => s + g.indices.length / 3, 0), wheelTris};
}
