// Visuele regressiecheck: start de game in headless Chromium, verzamelt console-fouten,
// en maakt screenshots vanuit vaste camerastandpunten (titel, te voet, in de auto, luchtfoto's).
// Gebruik: npm run build && npx vite preview --port 4173 & node tools/visual-check.mjs [url] [outdir]
import {createRequire} from 'module';
const {chromium} = createRequire(import.meta.url)('playwright');
import fs from 'fs';

const url = process.argv[2] || 'http://localhost:4173/';
const out = process.argv[3] || 'screenshots';
const scale = +(process.env.DPR || 1);
fs.mkdirSync(out, {recursive: true});

const browser = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
const page = await browser.newPage({viewport: {width: 1280, height: 720}, deviceScaleFactor: scale});
const errors = [], warnings = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); if (m.type() === 'warning') warnings.push(m.text()); });
page.on('pageerror', e => errors.push('PAGEERROR ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')));
const t0 = Date.now();
await page.goto(url, {waitUntil: 'load'});
// wachten tot het laden klaar is (startknop actief)
await page.waitForFunction(() => { const b = document.getElementById('startBtn'); return b && !b.disabled; }, null, {timeout: 600000});
const loadS = ((Date.now() - t0) / 1000).toFixed(1);
console.log('geladen in', loadS, 's');
await page.waitForTimeout(1500);
const shot = async name => { await page.screenshot({path: `${out}/${name}.png`}); console.log('shot', name); };
await shot('01-titel');

// spel starten
await page.click('#startBtn');
await page.waitForTimeout(800);
const step = async (ms) => page.evaluate(ms => window.advanceTime(ms), ms);
await step(2500);
await shot('02-start-te-voet');

// set camera views via debug hook
const views = JSON.parse(process.env.VIEWS || '[]');
for (const v of views) {
  await page.evaluate(v => window.__debugView && window.__debugView(v), v);
  await step(v.wait || 1500);
  await page.waitForTimeout(v.realWait ?? 3500);   // grond-chunks streamen asynchroon in
  await step(300);
  await shot(v.name);
}
const state = await page.evaluate(() => window.render_game_to_text());
const stats = await page.evaluate(() => window.__stats ? window.__stats() : null);
console.log('state', state);
console.log('stats', JSON.stringify(stats));
console.log('errors', errors.length);
for (const e of errors.slice(0, 30)) console.log('  ERR', e);
console.log('warnings', warnings.length);
for (const w of [...new Set(warnings)].slice(0, 15)) console.log('  WARN', w.slice(0, 300));
await browser.close();
