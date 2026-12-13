// node tools/preview/shot.mjs <url> <out.png> [w h]
import {createRequire} from 'module';
const {chromium} = createRequire(import.meta.url)('playwright');
const [url, out, w = 1280, h = 720] = process.argv.slice(2);
const b = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
const p = await b.newPage({viewport: {width: +w, height: +h}});
const errs = []; p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push(e.message));
await p.goto(url); await p.waitForFunction(() => window.__ready, null, {timeout: 120000}).catch(e => errs.push('timeout'));
await p.waitForTimeout(300); await p.screenshot({path: out}); console.log('errors', errs.length, errs.slice(0, 5).join('\n')); await b.close();
