/* Lichte rooktest van het crime-systeem in de ECHTE Rotterdamse wereld (legacy):
   deuren op straat, contacten, NPC-interactie met E, bedrijf betreden/verlaten.
   Gebruikt de rAF-pauzehaak zodat software-WebGL niet blokkeert. */
import {startServer, openGame, advance} from './lib.mjs';
import assert from 'node:assert/strict';

const server = await startServer();
const g = await openGame(server, {width: 960, height: 540, query: 'autostart=1&ao=0&gfx=low&adaptive=0&crimeSeed=1337', timeout: 170000});
const {page} = g;
let failed = 0;
const step = async (name, fn) => {
  try { await fn(); console.log('  ok  ', name); }
  catch (e) { failed++; console.log('  FAIL', name, '-', e.message); }
};
const ev = (fn, arg) => page.evaluate(fn, arg);
await page.waitForFunction(() => JSON.parse(window.render_game_to_text()).mode === 'foot', null, {timeout: 170000});
await ev(() => { window.__rcPauseLoop = true; });
await advance(page, 300);

await step('echte stad: 10 deuren en 3 contacten', async () => {
  assert.equal(await ev(() => window.__crimeWorld.outsideDoors().size), 10);
  assert.equal(await ev(() => window.__crimePeds.contactPeds.size), 3);
  const anchors = await ev(() => [...window.__crimeWorld.outsideDoors()].map(([id, a]) => ({id, x: a.x, y: a.y, z: a.z})));
  for (const a of anchors) {
    assert.ok(Number.isFinite(a.x) && Number.isFinite(a.z) && Math.abs(a.x) < 1600 && Math.abs(a.z) < 1850, JSON.stringify(a));
  }
});

await step('NPC aanspreken met E en gesprek sluiten', async () => {
  await ev(() => { const p = window.__crimePeds.contactPeds.get('sanne'); window.rc.game.teleport(p.group.position.x + .3, p.group.position.z); });
  await advance(page, 120);
  assert.ok(/Aanspreken/.test(await ev(() => document.getElementById('prompt').textContent)));
  await page.keyboard.press('e'); await advance(page, 100);
  assert.equal(await ev(() => window.__crimeUI.isInteraction), true);
  await page.keyboard.press('Escape'); await advance(page, 80);
  assert.equal(await ev(() => window.__crimeUI.isOpen), false);
});

await step('bedrijf kopen, betreden en verlaten in de echte stad', async () => {
  await ev(() => {
    window.__maastoren.grant(1200); window.__crime.state.level = 3;
    const r = window.__crime.buyBusiness('garagebox_kop'); if (!r.ok) throw new Error(r.reason);
    const a = window.__crimeWorld.getDoorAnchor('garagebox_kop');
    window.rc.game.teleport(a.x, a.z);
  });
  await advance(page, 100);
  assert.ok(/Binnengaan/.test(await ev(() => document.getElementById('prompt').textContent)));
  await page.keyboard.press('e'); await advance(page, 200);
  assert.equal(await ev(() => window.__crime.insideBusiness), 'garagebox_kop');
  assert.equal(await ev(() => window.__crimeWorld.inside), true);
  assert.ok(await ev(() => window.__crimeWorld.active.points.length >= 5));
  // via exit-punt naar buiten
  await ev(() => { const w = window.__crimeWorld; const pt = w.active.points.find(p => p.kind === 'exit'); window.rc.game.teleport(pt.world.x, pt.world.z); });
  await advance(page, 100);
  await page.keyboard.press('e'); await advance(page, 150);
  assert.equal(await ev(() => window.__crime.insideBusiness), null);
  assert.equal(await ev(() => window.__crimeWorld.inside), false);
});

await step('missie-ankers bestaan in de echte stad', async () => {
  const pos = await ev(() => ({hny: window.__crime.hooks.locationPosition('hny'), garage: window.__crime.hooks.locationPosition('garage'), euromast: window.__crime.hooks.locationPosition('euromast')}));
  for (const [k, p] of Object.entries(pos)) assert.ok(p && Number.isFinite(p.x) && Number.isFinite(p.z), k);
});
await step('geen console-errors', async () => assert.deepEqual(g.errors, []));
await g.close(); await server.close();
console.log(failed ? `\n${failed} stap(pen) mislukt` : '\ncrime legacy rooktest: alles OK');
process.exit(failed ? 1 : 0);
