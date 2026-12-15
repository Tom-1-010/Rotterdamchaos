/* End-to-end gameplaytest van het fictieve drugs-/carrièresysteem in de echte game.
   Doorloopt vanaf €250: kennismaking, eerste opdracht, eerste verkoop, inkomsten,
   conflict, bedrijfsruimte, fictieve productie, medewerker, politiegebeurtenis,
   opslaan/herladen en migratie van een oude savegame. Maakt screenshots. */
import {startServer, openGame, advance, state, ROOT} from './lib.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

const shotsDir = process.env.CRIME_SHOTS_DIR || '/artifacts/crime-screenshots';
await fs.mkdir(shotsDir, {recursive: true});
const server = await startServer();
// Ontwikkelwereld: snel en stabiel in software-WebGL; de echte stad wordt apart gerookt.
const g = await openGame(server, {width: 960, height: 540, query: 'autostart=1&ao=0&gfx=low&adaptive=0&world=rotterdam-dev&crimeSeed=1337', timeout: 170000});
const {page} = g;
let failed = 0;
const startedAt = Date.now();
const step = async (name, fn) => {
  const t = Date.now();
  try { await fn(); console.log('  ok  ', name, `(${((Date.now() - t) / 1000).toFixed(1)}s)`); }
  catch (e) { failed++; console.log('  FAIL', name, '-', e.message, `(${((Date.now() - t) / 1000).toFixed(1)}s)`); }
};
const shot = async name => {
  try { await page.screenshot({path: path.join(shotsDir, name), timeout: 45000}); }
  catch (e) { console.log('  (screenshot mislukt:', name, e.message.slice(0, 60), ')'); }
};
const ev = (fn, arg) => page.evaluate(fn, arg);
const waitFoot = () => page.waitForFunction(() => JSON.parse(window.render_game_to_text()).mode === 'foot', null, {timeout: 170000});

await waitFoot();
// Pauzeer de rAF-lus (testhaak uit main.js) zodat software-WebGL de UI-tests niet blokkeert;
// de simulatie loopt via advanceTime() met vaste stappen.
await page.evaluate(() => { window.__rcPauseLoop = true; });
await advance(page, 400);

// Hulpfuncties in de pagina die echte gameplay-methoden aanroepen (dezelfde als de UI).
await page.evaluate(() => {
  window.__e2e = {
    async sell(productId, qty = 1) {
      const lifeMod = await import('/src/game/life.js');
      const crime = window.__crime;
      const pos = JSON.parse(window.render_game_to_text()).position;
      for (let i = 0; i < 80; i++) {
        const ped = {group: {position: {x: pos.x + 1, z: pos.z}}, life: lifeMod.createLife(() => .5), state: 'walk', isCop: false, crimeCustomerName: 'E2E Klant ' + Date.now() + ' ' + i};
        const conv = crime.startConversation(ped);
        if (!conv.ok) continue;
        const off = crime.offerToSession(conv.sessionId, {productId, qty});
        if (!off.ok) { crime.endConversation(conv.sessionId); continue; }
        crime.negotiateSession(conv.sessionId, 'accept', {});
        const sale = crime.confirmSale(conv.sessionId);
        if (sale.ok) return {ok: true, total: sale.sale.totalPrice};
        if (sale.reason === 'onvoldoende-voorraad') return {ok: false, reason: sale.reason};
        crime.endConversation(conv.sessionId);
      }
      return {ok: false, reason: 'geen-klant'};
    },
    async conflict() {
      const lifeMod = await import('/src/game/life.js');
      const crime = window.__crime;
      const pos = JSON.parse(window.render_game_to_text()).position;
      for (let i = 0; i < 40; i++) {
        const ped = {group: {position: {x: pos.x + 1, z: pos.z}}, life: lifeMod.createLife(() => .5), state: 'walk', isCop: false, crimeCustomerName: 'E2E Ruzie ' + i};
        const conv = crime.startConversation(ped);
        if (!conv.ok) continue;
        const off = crime.offerToSession(conv.sessionId, {productId: 'green', qty: 1});
        if (!off.ok) { crime.endConversation(conv.sessionId); continue; }
        const neg = crime.negotiateSession(conv.sessionId, 'counter', {totalPrice: 999, qty: 1});
        if (neg.view?.conflict?.active) {
          for (let k = 0; k < 4; k++) { const r = crime.conflictAction(conv.sessionId, 'apology'); if (r.resolved || r.ended) break; }
          crime.endConversation(conv.sessionId);
          return {ok: true};
        }
        crime.endConversation(conv.sessionId);
      }
      return {ok: false, reason: 'geen-conflict'};
    },
  };
});

await step('nieuw spel: bestaande systemen en startvoorraad', async () => {
  const s = await ev(() => window.__crime.summary());
  assert.equal(s.money, 250);
  assert.equal(s.level, 1);
  assert.equal(s.goods.green.qty, 2);
  assert.equal(await ev(() => window.__crimeWorld.outsideDoors().size), 10);
  // voorkom toevallige arrestaties tijdens geautomatiseerde verkooptests; politie wordt apart getest
  await ev(() => { window.__crime.state.consequences.lastRiskAt = 1e12; });
});

await step('telefoon (N), contacten en kennismakingsbericht', async () => {
  await advance(page, 1800);
  await page.keyboard.press('n'); await advance(page, 120);
  assert.equal(await ev(() => document.getElementById('crimeLayer').classList.contains('modal')), true);
  const txt = await ev(() => document.getElementById('crimePanel').textContent);
  assert.ok(txt.includes('Telefoon'));
  await shot('01-telefoon.png');
  await page.keyboard.press('Escape'); await advance(page, 80);
});

await step('eerste kennismaking en eerste opdracht via NPC-interactie', async () => {
  await page.keyboard.press('n'); await advance(page, 80);
  await page.click('[data-pt="missions"]'); await advance(page, 80);
  assert.ok(await page.$('[data-start-mission="ch1_m1"]'));
  await page.click('[data-start-mission="ch1_m1"]'); await advance(page, 150);
  assert.equal(await ev(() => window.__crime.missionsView().active?.id), 'ch1_m1');
  // naar Sanne lopen (teleport in test) en haar aanspreken met E
  await ev(() => { const p = window.__crimePeds.contactPeds.get('sanne'); window.rc.game.teleport(p.group.position.x + 0.3, p.group.position.z); });
  await advance(page, 150);
  const prompt = await ev(() => document.getElementById('prompt').textContent);
  assert.ok(/Aanspreken/.test(prompt), 'prompt: ' + prompt);
  await page.keyboard.press('e'); await advance(page, 120);
  assert.equal(await ev(() => document.getElementById('crimeLayer').classList.contains('interaction')), true);
  await page.click('[data-opt="mission"]'); await advance(page, 100);
  assert.equal(await ev(() => window.__crime.missionsView().active?.objectives[0].done), true);
  await page.keyboard.press('Escape'); await advance(page, 80);
  assert.equal(await ev(() => window.__crimeUI.isOpen), false, 'gesprek gesloten');
});

await step('eerste verkoop en eerste inkomsten via onderhandelings-UI', async () => {
  await ev(() => { const p = window.__crimePeds.contactPeds.get('welcome'); window.rc.game.teleport(p.group.position.x + 0.3, p.group.position.z); });
  await advance(page, 150);
  const prompt2 = await ev(() => document.getElementById('prompt').textContent);
  assert.ok(/Aanspreken/.test(prompt2), 'prompt welcome: ' + prompt2 + ' ui=' + await ev(() => window.__crimeUI.isOpen));
  await page.keyboard.press('e'); await advance(page, 120);
  assert.ok(await ev(() => window.__crimeUI.isInteraction), 'interactiepaneel open: ' + await ev(() => document.getElementById('crimeLayer').className));
  await page.click('[data-opt="offer"]'); await advance(page, 60);
  await page.click('[data-act="do-offer"]'); await advance(page, 80);
  assert.ok(await page.$('[data-a="accept"]'), 'onderhandelingspaneel');
  await shot('02-onderhandeling.png');
  await page.click('[data-a="accept"]'); await advance(page, 60);
  assert.ok(await page.$('[data-a="confirm"]'), 'bevestigingsknop');
  await page.click('[data-a="confirm"]'); await advance(page, 100);
  const msg = await ev(() => document.querySelector('.modal-choice')?.textContent || '');
  assert.ok(/Transactie voltooid/.test(msg), msg);
  await page.click('[data-ok]'); await advance(page, 80);
  const s = await ev(() => window.__crime.summary());
  assert.ok(s.money > 250, 'saldo ' + s.money);
  assert.ok(await ev(() => window.__crime.missionsView().completed.includes('ch1_m1')));
});

await step('carrière tot hoofdstuk 5: handel, conflict en uitbreiding', async () => {
  await ev(async () => {
    const c = window.__crime;
    const e2e = window.__e2e;
    const start = id => { const r = c.startMission(id); if (!r.ok) throw new Error('start ' + id + ' ' + r.reason); };
    const mustSell = async (product, qty) => { const r = await e2e.sell(product, qty); if (!r.ok) throw new Error('verkoop ' + product + ' ' + qty + ': ' + r.reason); return r; };
    // hoofdstuk 1 afronden
    start('ch1_m2'); c.talkToContact('ome_henk'); await mustSell('green', 2);
    start('ch1_m3');
    const hny = c.hooks.locationPosition('hny'); window.rc.game.teleport(hny.x, hny.z); c.advanceTime(1); c.checkMissionPosition();
    await mustSell('green', 1);
    // hoofdstuk 2
    start('ch2_m1'); c.buyWholesale('purple', 2); await mustSell('purple', 2);
    start('ch2_m2'); c.buyWholesale('green', 3); await mustSell('green', 3);
    start('ch2_m3'); c.buyWholesale('purple', 2); c.buyWholesale('green', 3); await mustSell('purple', 2); await mustSell('green', 2);
    // hoofdstuk 3 met conflict
    start('ch3_m1');
    const conf = await e2e.conflict();
    if (!conf.ok) throw new Error('conflict: ' + conf.reason);
    c.buyWholesale('crystal_blue', 2); await mustSell('crystal_blue', 2);
    start('ch3_m2'); c.buyWholesale('crystal_blue', 3); await mustSell('crystal_blue', 3);
    start('ch3_m3');
    const euro = c.hooks.locationPosition('euromast'); window.rc.game.teleport(euro.x, euro.z); c.advanceTime(1); c.checkMissionPosition();
    await mustSell('green', 1);
    // hoofdstuk 4: eigen bedrijfsruimte
    start('ch4_m1'); const buy = c.buyBusiness('garagebox_kop'); if (!buy.ok) throw new Error('bedrijf: ' + buy.reason);
  });
  await advance(page, 100);
  assert.ok(await ev(() => window.__crime.state.businesses.garagebox_kop?.owned));
  await ev(() => window.__crimeUI.openSection('business', {params: {bizId: 'garagebox_kop'}})); await advance(page, 80);
  await shot('03-zaken.png');
  await page.keyboard.press('Escape'); await advance(page, 80);
});

await step('interieur betreden, deur, licht, productie en minigame', async () => {
  await ev(() => { const a = window.__crimeWorld.getDoorAnchor('garagebox_kop'); window.rc.game.teleport(a.x, a.z); });
  await advance(page, 120);
  const prompt = await ev(() => document.getElementById('prompt').textContent);
  assert.ok(/Binnengaan/.test(prompt), prompt);
  await page.keyboard.press('e'); await advance(page, 300);
  let s = await ev(() => ({inside: window.__crime.insideBusiness, winside: window.__crimeWorld.inside, pts: window.__crimeWorld.active?.points?.length || 0}));
  assert.equal(s.inside, 'garagebox_kop'); assert.equal(s.winside, true); assert.ok(s.pts >= 5);
  await shot('04-interieur.png');
  // lichtschakelaar
  await ev(() => { const w = window.__crimeWorld; const pt = w.active.points.find(p => p.kind === 'light'); window.rc.game.teleport(pt.world.x, pt.world.z); });
  await advance(page, 100);
  assert.ok(/Licht/.test(await ev(() => document.getElementById('prompt').textContent)));
  await page.keyboard.press('e'); await advance(page, 80);
  assert.equal(await ev(() => window.__crimeWorld.active.lightOn), false);
  await page.keyboard.press('e'); await advance(page, 80);
  assert.equal(await ev(() => window.__crimeWorld.active.lightOn), true);
  // machine + productie-UI + minigame openen/sluiten
  await ev(() => { const w = window.__crimeWorld; const pt = w.active.points.find(p => p.kind === 'production'); window.rc.game.teleport(pt.world.x, pt.world.z); });
  await advance(page, 100);
  assert.ok(/Productie/.test(await ev(() => document.getElementById('prompt').textContent)));
  await page.keyboard.press('e'); await advance(page, 120);
  assert.equal(await ev(() => window.__crimeUI.currentSection), 'production');
  await shot('05-productie.png');
  await page.click('[data-start]'); await advance(page, 80);
  assert.equal(await ev(() => document.getElementById('crimeGame').classList.contains('on')), true);
  await page.click('[data-mg-cancel]'); await advance(page, 60);
  await page.keyboard.press('Escape'); await advance(page, 60);
  // starten via dezelfde spel-API als de UI na minigame, tijd overslaan en ophalen
  const prod = await ev(() => window.__crime.startProduction('garagebox_kop', 'green', 1, .85));
  assert.equal(prod.ok, true);
  await ev(() => window.__crime.advanceTime(45));
  await ev(() => window.__crimeUI.openSection('production', {params: {bizId: 'garagebox_kop'}})); await advance(page, 80);
  assert.ok(await page.$('[data-collect]'), 'batch klaar');
  await page.click('[data-collect]'); await advance(page, 80);
  await page.keyboard.press('Escape'); await advance(page, 60);
  // hoofdstuk 4 afronden: nieuwe batch starten en ophalen voor de missie
  await ev(async () => {
    const c = window.__crime, e2e = window.__e2e;
    const m2 = c.startMission('ch4_m2'); if (!m2.ok) throw new Error('ch4_m2 ' + m2.reason);
    const p2 = c.startProduction('garagebox_kop', 'green', 1, .82); if (!p2.ok) throw new Error('productie ' + p2.reason);
    c.advanceTime(45);
    const col = c.collectProduction('garagebox_kop', 'm1', 'inventory'); if (!col.ok) throw new Error('verzamel ' + col.reason);
    const m3 = c.startMission('ch4_m3'); if (!m3.ok) throw new Error('ch4_m3 ' + m3.reason);
    if (!c.buySupplies('garagebox_kop', 'basis').ok) throw new Error('inkoop');
    if (!c.buyWholesale('green', 3).ok) throw new Error('groothandel');
    if (!(await e2e.sell('green', 3)).ok) throw new Error('verkoop');
  });
  assert.ok(await ev(() => window.__crime.missionsView().completed.includes('ch4_m3')));
});

await step('eerste medewerker aannemen via personeels-UI', async () => {
  await ev(() => { const c = window.__crime; const r = c.startMission('ch5_m1'); if (!r.ok) throw new Error(r.reason); });
  await ev(() => window.__crimeUI.openSection('employees', {params: {empBiz: 'garagebox_kop'}})); await advance(page, 80);
  assert.ok(await page.$('[data-cand]'), 'kandidaten');
  await page.click('[data-cand]'); await advance(page, 60);
  assert.ok(await page.$('[data-hire]'), 'aannemen');
  await shot('06-personeel.png');
  await page.click('[data-hire]'); await advance(page, 80);
  assert.equal(await ev(() => window.__crime.employeeList('garagebox_kop').length), 1);
  assert.ok(await ev(() => window.__crime.missionsView().completed.includes('ch5_m1')));
  await page.keyboard.press('Escape'); await advance(page, 80);
  await advance(page, 1300);
  const empPed = await ev(() => window.__crimePeds.interiorPeds().filter(p => p.crimeEmployeeId).length);
  assert.ok(empPed >= 1, 'medewerker fysiek aanwezig in interieur: ' + empPed);
});

await step('politiegebeurtenis, boete en reputatiegevolgen', async () => {
  const before = await ev(() => ({money: window.__crime.wallet.balance, susp: window.__crime.state.suspicion}));
  const res = await ev(() => { window.__crime.state.suspicion = 65; return window.__crime.triggerEvent('politie_klop'); });
  assert.equal(res.ok, true);
  const after = await ev(() => ({money: window.__crime.wallet.balance, susp: window.__crime.state.suspicion, debt: window.__crime.state.consequences.fines}));
  assert.ok(after.susp >= before.susp);
  assert.ok(Object.keys(after.debt).length > 0, 'boete geregistreerd');
  await ev(() => window.__crimeUI.openSection('finance')); await advance(page, 80);
  assert.ok(/Boete/.test(await ev(() => document.getElementById('crimePanel').textContent)));
  await shot('07-financien.png');
  await page.keyboard.press('Escape'); await advance(page, 60);
  // bestaande arrestatieafhandeling (endRun 'busted') met inbeslagname, boete en schorsing
  const pre = await ev(() => ({money: window.__crime.wallet.balance, goods: Object.values(window.__crime.summary().goods).reduce((a, x) => a + x.qty, 0)}));
  await ev(() => window.__crime.hooks.playerBusted());
  await page.waitForTimeout(2200); await advance(page, 120);
  const post = await ev(() => ({
    mode: JSON.parse(window.render_game_to_text()).mode, money: window.__crime.wallet.balance,
    arrests: window.__crime.state.arrests, guard: window.__crime.state.consequences.arrestGuard,
    suspended: window.__crime.state.businesses.garagebox_kop.suspendedUntil,
    fines: window.__crime.financeSummary().entries.filter(e => /boete arrestatie/.test(e.note || '')).length,
  }));
  assert.equal(post.mode, 'foot');
  assert.equal(post.arrests, 1);
  assert.equal(post.guard.active, false);
  assert.ok(post.money < pre.money, 'boete afgeschreven');
  assert.ok(post.suspended > 0, 'bedrijf tijdelijk geschorst');
  assert.equal(post.fines, 1, 'precies één arrestatieboete geboekt');
});

await step('opslaan tijdens productie en opnieuw laden', async () => {
  // actieve batch + voltooide missie/medewerker/bedrijf opslaan
  // wacht tot de tijdelijke schorsing na de arrestatie voorbij is
  await ev(() => window.__crime.advanceTime(300));
  const start = await ev(() => window.__crime.startProduction('garagebox_kop', 'green', 1, .7));
  assert.equal(start.ok, true, 'productie start: ' + start.reason);
  await ev(() => window.__crime.advanceTime(5));
  await page.keyboard.press('Escape'); await advance(page, 80);
  await page.click('#saveBtn'); await advance(page, 100);
  const saved = await ev(() => JSON.parse(localStorage.getItem('maassluisViceSaveV1')));
  assert.ok(saved?.crime?.version && saved.crime.businesses?.garagebox_kop);
  assert.ok(saved.crime.businesses.garagebox_kop.machines.some(m => m.batch), 'batch in save');
  const before = await ev(() => { const s = window.__crime.summary(); return {level: s.level, money: s.money, businesses: s.businesses, goods: Object.values(s.goods).reduce((a, x) => a + x.qty, 0), emp: s.employees, completed: window.__crime.missionsView().completedCount}; });
  await page.reload();
  await page.waitForFunction(() => typeof window.render_game_to_text === 'function' && JSON.parse(window.render_game_to_text()).mode !== 'loading', null, {timeout: 170000});
  await page.evaluate(() => { window.__rcPauseLoop = true; });
  await waitFoot(); await advance(page, 250);
  const after = await ev(() => { const s = window.__crime.summary(); return {level: s.level, money: s.money, businesses: s.businesses, goods: Object.values(s.goods).reduce((a, x) => a + x.qty, 0), emp: s.employees, completed: window.__crime.missionsView().completedCount, batch: !!(window.__crime.state.businesses.garagebox_kop?.machines?.[0]?.batch)}; });
  assert.equal(after.level, before.level);
  assert.equal(after.businesses[0], 'garagebox_kop');
  assert.equal(after.emp, before.emp);
  assert.equal(after.completed, before.completed);
  assert.ok(after.goods >= before.goods - 1, `goods ${after.goods}/${before.goods}`);
  assert.equal(after.batch, true, 'batch hervat na laden');
  // tijd overslaan na laden rondt de batch af
  await ev(() => window.__crime.advanceTime(60));
  const st = await ev(() => window.__crime.productionView('garagebox_kop').machines[0].status);
  assert.equal(st, 'voltooid');
});

await step('oude savegame zonder crime-sectie migreert veilig', async () => {
  await ev(() => {
    localStorage.setItem('maassluisViceSaveV1', JSON.stringify({
      inventory: {phone: 1, radio: 1, sandwich: 2, notes: 1}, money: 321, missionIdx: 1, health: 90, armor: 0,
      property: {owned: [], home: null}, weapons: {equipped: 'fists', weapons: {}},
    }));
  });
  await page.reload();
  await page.waitForFunction(() => typeof window.render_game_to_text === 'function' && JSON.parse(window.render_game_to_text()).mode !== 'loading', null, {timeout: 170000});
  await page.evaluate(() => { window.__rcPauseLoop = true; });
  await waitFoot(); await advance(page, 200);
  const s = await ev(() => window.__crime.summary());
  assert.equal(s.money, 321);
  assert.equal(s.level, 1);
  assert.ok(s.goods.green?.qty >= 2, 'startvoorraad na migratie');
});

await step('geen console-errors', async () => {
  assert.deepEqual(g.errors, []);
});
await g.close();
await server.close();
console.log(failed ? `\n${failed} stap(pen) mislukt` : '\ncrime e2e: alles OK');
process.exit(failed ? 1 : 0);
