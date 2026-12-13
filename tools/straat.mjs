// Uitvoeren vanuit de projectmap met de Vite-devserver op poort 5173.
import {createRequire} from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const {chromium} = createRequire(import.meta.url)('playwright');
const out = process.argv[2] || 'screenshots/straat';
const quick = process.env.QUICK === '1';
const views = JSON.parse(process.env.VIEWS || 'null') || [
  {name:'start',time:14},
  JSON.parse(fs.readFileSync('tools/views.json'))[2],
];
fs.mkdirSync(out,{recursive:true});
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--enable-precise-memory-info']
});
try {
  const page = await browser.newPage({viewport:{width:800,height:450}});
  page.on('pageerror', e => { console.error(e); process.exitCode = 1; });
  page.on('console', message => {
    if (message.type() === 'error') {
      console.error(message.location().url,message.text());
      process.exitCode = 1;
    }
    if (message.type() === 'warning') console.warn(message.text().slice(0,200));
  });
  // Alleen voor de ontwikkelbeelden. De FPS-meting gebruikt de echte renderlus.
  if (quick) await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = fn => fn.name === 'animate' ? 0 : raf(fn);
  });
  const start = Date.now();
  await page.goto('http://127.0.0.1:5173/');
  await page.waitForSelector('#startBtn:enabled',{timeout:180000});
  console.log('load',Date.now()-start);
  await page.click('#startBtn',{force:true});

  for (const view of views) {
    assert.match(view.name,/^[\w-]+$/);
    const path = out+'/'+view.name+'.jpg';
    await page.evaluate(v => window.__debugView(v),view);
    if (quick) {
      await page.evaluate(() => window.advanceTime(350));
      await page.waitForTimeout(1800);
      const img = await page.evaluate(() => {
        window.advanceTime(350);
        return document.querySelector('#game canvas').toDataURL('image/jpeg',.94);
      });
      fs.writeFileSync(path,Buffer.from(img.split(',')[1],'base64'));
      console.log(view.name,await page.evaluate(() => window.__stats()));
    } else {
      await page.waitForTimeout(3000);
      console.log(view.name,await page.evaluate(async () => {
        const frame = () => new Promise(requestAnimationFrame);
        const a = await frame();
        for (let i=0;i<6;i++) await frame();
        const ms = ((await frame())-a)/7;
        return {...window.__stats(),ms,fps:1000/ms,heap:performance.memory.usedJSHeapSize};
      }));
      await page.screenshot({path,quality:94});
    }
    const state = await page.evaluate(() => JSON.parse(window.render_game_to_text()));
    assert.ok(!['loading','title'].includes(state.mode));
    if (view.car) assert.notEqual(state.mode,'foot');
    console.log('spelstatus',state.mode,state.mission);
  }
} finally {
  await browser.close();
}
