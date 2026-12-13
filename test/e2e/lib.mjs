/* Gedeelde Playwright-harnas: vite-server, Chromium (software-WebGL), vaste seed en tijd.
   Wordt gebruikt door test/e2e/smoke.mjs en scripts/visual-qa.mjs. */
import {createRequire} from 'node:module';
import {createServer,preview} from 'vite';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
export const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');

export function loadPlaywright(){
  try{return require('playwright');}catch{}
  for(const p of (process.env.NODE_PATH||'').split(':').filter(Boolean)){try{return require(path.join(p,'playwright'));}catch{}}
  throw new Error('playwright niet gevonden (pre-installed in de cloudomgeving; lokaal: npm i -D playwright)');
}

export async function startServer({mode='dev',port=0}={}){
  const server=mode==='preview'
    ? await preview({root:ROOT,preview:{port,host:'127.0.0.1'},logLevel:'error'})
    : await createServer({root:ROOT,server:{port,host:'127.0.0.1'},logLevel:'error'});
  if(mode!=='preview')await server.listen();
  const addr=(server.httpServer||server.httpServer).address();
  return {url:`http://127.0.0.1:${addr.port}`,close:()=>server.close?.()||server.httpServer?.close()};
}

/* Vaste random-reeks (mulberry32). Wordt vóór de game-code geïnjecteerd. */
export const seedScript=seed=>`(()=>{let a=${seed>>>0};Math.random=function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};})();`;

export async function openGame(server,{width=1280,height=720,seed=1337,query='autostart=1&ao=0&gfx=high&adaptive=0',mobile=false,timeout=480000}={}){
  const {chromium}=loadPlaywright();
  const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox']});
  const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,hasTouch:mobile,isMobile:mobile});
  await ctx.addInitScript(seedScript(seed));
  const page=await ctx.newPage();
  const errors=[],warnings=[];
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());else if(m.type()==='warning')warnings.push(m.text());});
  page.on('pageerror',e=>errors.push('pageerror: '+e.message));
  await page.goto(`${server.url}/?${query}`);
  await page.waitForFunction(()=>typeof window.render_game_to_text==='function'&&JSON.parse(window.render_game_to_text()).mode!=='loading',null,{timeout});
  return {browser,page,errors,warnings,close:()=>browser.close()};
}
export const advance=(page,ms)=>page.evaluate(ms=>window.advanceTime(ms),ms);
export const state=page=>page.evaluate(()=>JSON.parse(window.render_game_to_text()));
