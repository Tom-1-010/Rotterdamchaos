#!/usr/bin/env node
/* Minimale Meshy-client (https://docs.meshy.ai). Sleutel: omgevingsvariabele MESHY_API_KEY (nooit committen).
 *   node tools/meshy/meshy.mjs balance
 *   node tools/meshy/meshy.mjs image3d <afbeelding> [--polycount 30000] [--pose a-pose] [--no-texture]   → taskId
 *   node tools/meshy/meshy.mjs rig <image3d-taskId> --height 1.78                                       → rigging-taskId
 *   node tools/meshy/meshy.mjs wait <image-to-3d|rigging> <taskId>                                      → wacht + toont resultaat
 *   node tools/meshy/meshy.mjs fetch        (haalt alle ruwe GLB's uit manifest.json naar tools/meshy/raw/)
 *   node tools/meshy/meshy.mjs props        (tekst→3D: preview + refine met PBR-textuur voor props.json → tools/worldgen/meshy/<id>.glb)
 * Kosten: ±20 credits per model (+10 textuur), 5 per rig. Gebruik alleen met toestemming van de eigenaar van het account. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const BASE = 'https://api.meshy.ai/openapi/v1/', BASE2 = 'https://api.meshy.ai/openapi/v2/';
const KEY = process.env.MESHY_API_KEY;
if (!KEY) { console.error('MESHY_API_KEY ontbreekt'); process.exit(2); }
const api = async (p, body) => {
  const r = await fetch((p.startsWith('text-to-3d') ? BASE2 : BASE) + p, {method: body ? 'POST' : 'GET', headers: {Authorization: 'Bearer ' + KEY, ...(body ? {'Content-Type': 'application/json'} : {})}, body: body && JSON.stringify(body)});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${p}: ${r.status} ${j.message || ''}`);
  return j;
};
const wait = async (ep, id) => {
  for (;;) {
    const t = await api(`${ep}/${id}`);
    console.error(ep, id, t.status, t.progress ?? '');
    if (t.status === 'SUCCEEDED') return t;
    if (['FAILED', 'CANCELED'].includes(t.status)) throw new Error('taak mislukt: ' + JSON.stringify(t.task_error));
    await new Promise(r => setTimeout(r, 10000));
  }
};
const dl = async (url, dest) => { const r = await fetch(url); if (!r.ok) throw new Error('download ' + r.status); await fs.mkdir(path.dirname(dest), {recursive: true}); await fs.writeFile(dest, Buffer.from(await r.arrayBuffer())); };
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : def; };

const [cmd, a1, a2] = process.argv.slice(2);
if (cmd === 'balance') console.log(JSON.stringify(await api('balance')));
else if (cmd === 'image3d') {
  const buf = await fs.readFile(a1);
  const mime = /\.png$/i.test(a1) ? 'image/png' : 'image/jpeg';
  const body = {image_url: `data:${mime};base64,${buf.toString('base64')}`, ai_model: 'latest', topology: 'triangle', should_remesh: true, target_polycount: +arg('polycount', 30000), should_texture: !process.argv.includes('--no-texture'), enable_pbr: true};
  if (arg('pose')) body.pose_mode = arg('pose');
  console.log((await api('image-to-3d', body)).result);
} else if (cmd === 'rig') console.log((await api('rigging', {input_task_id: a1, height_meters: +arg('height', 1.75)})).result);
else if (cmd === 'wait') console.log(JSON.stringify(await wait(a1, a2), null, 1));
else if (cmd === 'fetch') {
  const man = JSON.parse(await fs.readFile(path.join(DIR, 'manifest.json'), 'utf8'));
  for (const [name, t] of Object.entries(man.tasks)) {
    if (!t.riggingTaskId) { const r = await wait(t.endpoint, t.taskId); await dl(r.model_urls.glb, path.join(DIR, t.output)); console.log(name, 'ok'); continue; }
    const r = await wait('rigging', t.riggingTaskId);
    const [rig, walk, run] = t.output.map(o => path.join(DIR, o));
    await dl(r.result.rigged_character_glb_url, rig);
    await dl(r.result.basic_animations.walking_glb_url, walk);
    await dl(r.result.basic_animations.running_glb_url, run);
    console.log(name, 'ok');
  }
} else if (cmd === 'props') {
  // tekst→3D voor rekwisieten (fase F): taak-id's worden in props.json bijgehouden, zodat een herstart niets dubbel betaalt
  const file = path.join(DIR, 'props.json'), man = JSON.parse(await fs.readFile(file, 'utf8'));
  const save = () => fs.writeFile(file, JSON.stringify(man, null, 1) + '\n');
  const only = a1 ? a1.split(',') : null;
  await Promise.all(Object.entries(man.props).filter(([id]) => !only || only.includes(id)).map(async ([id, p]) => {
    const out = path.join(DIR, '..', 'worldgen', 'meshy', id + '.glb');
    if (await fs.stat(out).then(() => true, () => false)) return;
    if (!p.preview) { p.preview = (await api('text-to-3d', {mode: 'preview', prompt: p.prompt, art_style: 'realistic', ai_model: 'latest', topology: 'triangle', target_polycount: p.polycount || 12000, should_remesh: true})).result; await save(); }
    await wait('text-to-3d', p.preview);
    if (!p.refine) { p.refine = (await api('text-to-3d', {mode: 'refine', preview_task_id: p.preview, enable_pbr: true, texture_prompt: p.texture || p.prompt})).result; await save(); }
    const r = await wait('text-to-3d', p.refine);
    await dl(r.model_urls.glb, out);
    console.log(id, 'ok');
  }));
} else console.log('gebruik: balance | image3d | rig | wait | fetch | props');
