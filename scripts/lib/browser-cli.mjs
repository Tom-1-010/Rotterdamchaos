/* CLI-bruggen die een headless browser met de echte game starten: `eval` (window.rc) en `qa` (visuele controle). */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {startServer,openGame,advance,ROOT} from '../../test/e2e/lib.mjs';

export async function run(group,cmd,pos,flags){
  if(group==='qa'){
    const scenes=JSON.parse(fs.readFileSync(path.join(ROOT,'test/visual/scenes.json'),'utf8')).scenes;
    if(cmd==='list')return scenes.map(s=>({name:s.name,desc:s.desc,world:s.world||'legacy'}));
    const args=[path.join(ROOT,'scripts/visual-qa.mjs')];
    if(flags.scene)args.push('--scene',flags.scene);if(flags['update-baseline'])args.push('--update-baseline');if(flags.strict)args.push('--strict');
    if(cmd==='run'||cmd==='compare'){const r=spawnSync('node',args,{stdio:'inherit',cwd:ROOT});process.exitCode=r.status;return 'rapport: test/visual/report.json, beelden: test/visual/current|diff|baseline';}
    throw new Error('qa: run | compare | list');
  }
  // eval
  const code=cmd===undefined?'':[cmd,...pos].join(' ');
  if(!code)throw new Error('eval "<js-expressie>", bv. eval "rc.world.listObjects().length"  [--world rotterdam-dev] [--advance 1000]');
  const world=flags.world&&flags.world!==true?flags.world:'legacy';
  const server=await startServer();
  const g=await openGame(server,{width:1280,height:720,query:`autostart=1&ao=0&gfx=${flags.gfx||'high'}&adaptive=0${world!=='legacy'?'&world='+world:''}`});
  try{
    await g.page.waitForFunction(()=>!!window.rc,null,{timeout:60000});await advance(g.page,500);
    if(flags.advance&&flags.advance!==true)await advance(g.page,+flags.advance);
    const result=await g.page.evaluate(async c=>{try{const v=await (0,eval)(c);return {ok:true,value:v===undefined?null:JSON.parse(JSON.stringify(v))};}catch(e){return {ok:false,error:e.message};}},code);
    if(flags.screenshot&&flags.screenshot!==true){await advance(g.page,600);await g.page.screenshot({path:flags.screenshot});result.screenshot=flags.screenshot;}
    if(g.errors.length)result.consoleErrors=g.errors.slice(0,10);
    if(!result.ok)process.exitCode=1;return result;
  }finally{await g.close();await server.close();}
}
