import {createRequire} from 'node:module';
// Sandbox-harnas: zelfde als lib.mjs, maar met ignoreHTTPSErrors en Google-Fonts geblokkeerd (de sandbox-CA
// valt buiten de Chromium-truststore). Nodig als Playwright lokaal is geïnstalleerd; de repo installeert het niet.
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
const require=createRequire(new URL('../../package.json',import.meta.url));
const {chromium}=require('playwright');
export async function startServer(){
  const server=await createServer({root:fileURLToPath(new URL('../..',import.meta.url)),server:{port:0,host:'127.0.0.1'},logLevel:'error'});
  await server.listen();
  return {url:`http://127.0.0.1:${server.httpServer.address().port}`,close:()=>server.close()};
}
export const seedScript=seed=>`(()=>{let a=${seed>>>0};Math.random=function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};})();`;
export async function openGame(server,{width=1280,height=720,seed=1337,query='autostart=1&ao=0&gfx=high&adaptive=0',timeout=480000,ignore=['Failed to load resource']}={}){
  const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox']});
  const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,ignoreHTTPSErrors:true});
  await ctx.addInitScript(seedScript(seed));
  const page=await ctx.newPage();
  await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
  await page.route('https://fonts.gstatic.com/**',r=>r.abort());
  const errors=[],warnings=[];
  page.on('console',m=>{if(m.type()==='error'&&!ignore.some(s=>m.text().includes(s)))errors.push(m.text());else if(m.type()==='warning')warnings.push(m.text());});
  page.on('pageerror',e=>errors.push('pageerror: '+e.message));
  await page.goto(`${server.url}/?${query}`);
  await page.waitForFunction(()=>typeof window.render_game_to_text==='function'&&JSON.parse(window.render_game_to_text()).mode!=='loading',null,{timeout});
  return {browser,page,errors,warnings,close:()=>browser.close()};
}
export const advance=(page,ms)=>page.evaluate(ms=>window.advanceTime(ms),ms);
export const state=page=>page.evaluate(()=>JSON.parse(window.render_game_to_text()));
