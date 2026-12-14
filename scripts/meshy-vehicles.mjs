#!/usr/bin/env node
/* Batch: auto's via Meshy genereren -> wielen splitsen -> importeren in de voertuigpijplijn.
 *   node scripts/meshy-vehicles.mjs list
 *   node scripts/meshy-vehicles.mjs balance
 *   node scripts/meshy-vehicles.mjs run --only toyota_aygo,dacia_sandero [--cap 300] [--dry-run] [--flip] [--license CC-BY-4.0]
 * Eis: MESHY_API_KEY als omgevingsvariabele. Ruwe downloads staan in .cache/meshy (niet in git) en
 * worden hergebruikt, zodat een tweede run niets opnieuw betaalt. Het plafond (--cap, standaard 300)
 * wordt vóór elke taak gecontroleerd. Bestaande catalogusauto's worden overgeslagen. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {ROOT} from './lib/assets.mjs';
import {MeshyClient, COST} from './lib/meshy.mjs';
import {makeVehicleGlb} from './lib/meshy-glb.mjs';
import {importVehicleAsset} from './lib/vehicle-import.mjs';
import {VEHICLES} from '../src/vehicles/catalog.js';

const [cmd = 'help', ...rest] = process.argv.slice(2);
const flags = {};
for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) { const k = rest[i].slice(2); flags[k] = rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[++i] : true; }
const CACHE = path.join(ROOT, '.cache/meshy');
const config = JSON.parse(await fs.readFile(path.join(ROOT, 'config/meshy-vehicles.json'), 'utf8')).vehicles;
const out = o => console.log(JSON.stringify(o, null, 2));
const exists = f => fs.stat(f).then(() => true, () => false);
const promptFor = v => `${v.brand} ${v.model}, realistic production car, game asset, clean body panels, four separate round wheels touching the ground, no driver, no interior detail, no logos, no text, neutral grey paint`;

if (cmd === 'list') {
  out(config.map(v => ({id: v.id, inCatalog: v.id in VEHICLES, raw: null})));
} else if (cmd === 'balance') {
  const c = new MeshyClient({cap: +flags.cap || 300}); out({balance: await c.refreshBalance()});
} else if (cmd === 'run') {
  const cap = +flags.cap || 300;
  const only = flags.only ? String(flags.only).split(',') : null;
  const todo = config.filter(v => (!only || only.includes(v.id)) && !(v.id in VEHICLES));
  const plan = [];
  for (const v of todo) plan.push({id: v.id, cached: await exists(path.join(CACHE, v.id + '.raw.glb')), est: COST['text-preview']});
  const need = plan.filter(p => !p.cached).reduce((s, p) => s + p.est, 0);
  if (flags['dry-run']) { out({cap, geschatteKosten: need, plan, prompts: Object.fromEntries(todo.map(v => [v.id, promptFor(v)]))}); process.exit(0); }
  if (need > cap) console.error(`let op: geschatte kosten ${need} > cap ${cap}; de run stopt vanzelf bij het plafond`);
  const client = new MeshyClient({cap});
  await fs.mkdir(CACHE, {recursive: true});
  const report = [];
  for (const v of todo) {
    const raw = path.join(CACHE, v.id + '.raw.glb'), fin = path.join(CACHE, v.id + '.glb');
    try {
      if (!(await exists(raw))) {
        const task = await client.textToMesh(promptFor(v));
        console.error(`${v.id}: taak ${task.id} gestart`);
        const res = await client.wait(task);
        const url = res.model_urls?.glb; if (!url) throw new Error('geen GLB-url in antwoord');
        const dl = await fetch(url); if (!dl.ok) throw new Error('download ' + dl.status);
        await fs.writeFile(raw, Buffer.from(await dl.arrayBuffer()));
        await client.refreshBalance();
      }
      const proc = await makeVehicleGlb(raw, fin, v, {flip: !!flags.flip});
      const lost = Object.entries(proc.wheelTris).filter(([, n]) => n < 20).map(([w]) => w);
      if (lost.length) throw new Error(`wielen niet gevonden (${lost.join(',')}); probeer --flip of pas afmetingen aan. Raw blijft in cache: ${raw}`);
      const imp = await importVehicleAsset(fin, {id: v.id, name: `${v.brand} ${v.model}`, brand: v.brand, modelName: v.model, style: v.style,
        license: flags.license || 'CC-BY-4.0', author: 'Meshy AI (gegenereerd)', sourceUrl: 'https://www.meshy.ai', log: console.error});
      report.push({id: v.id, ok: true, proc, tris: imp.record.cost.triangles, warnings: imp.warnings});
    } catch (e) {
      report.push({id: v.id, ok: false, error: e.message});
      if (/creditplafond|saldo/.test(e.message)) break;
    }
  }
  out({cap, uitgegeven: client.spent, saldo: client.balance, report});
  process.exitCode = report.some(r => !r.ok) ? 1 : 0;
} else {
  console.log('gebruik: list | balance | run --only id,id [--cap 300] [--dry-run] [--flip] [--license CC-BY-4.0]');
}
