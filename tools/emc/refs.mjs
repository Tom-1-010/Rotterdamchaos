#!/usr/bin/env node
/* Haalt Wikimedia Commons-referentiefoto's (verkleind, 1280 px) + licentiemetadata op → docs/emc/ref + docs/emc/ref/LICENSES.json
   Alleen als visuele referentie voor vergelijking; de foto's worden niet als game-texturen gebruikt. */
import fs from 'node:fs';
import sharp from 'sharp';
const H={headers:{'User-Agent':'rotterdamchaos-reference-fetch/1.0 (educational game project)'}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const titles=process.argv.slice(2);
const out='docs/emc/ref';fs.mkdirSync(out,{recursive:true});
const lic=fs.existsSync(out+'/LICENSES.json')?JSON.parse(fs.readFileSync(out+'/LICENSES.json','utf8')):{};
for(const t of titles){
  await sleep(15000);
  const api=`https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent('File:'+t)}&prop=imageinfo&iiprop=url|extmetadata|size&format=json`;
  const j=await (await fetch(api,H)).json();const p=Object.values(j.query.pages)[0];const ii=p.imageinfo?.[0];if(!ii){console.log('niet gevonden',t);continue;}
  const m=ii.extmetadata||{};const name=t.replace(/[^A-Za-z0-9._-]+/g,'_').replace(/\.(jpe?g|png)$/i,'')+'.jpg';
  const imgUrl=ii.url.split('?')[0];let raw;for(let a=0;a<5;a++){const r=await fetch(imgUrl,H);if(r.ok){raw=Buffer.from(await r.arrayBuffer());break;}console.log('  status',r.status,'opnieuw…');await sleep(8000*(a+1));}
  if(!raw){console.log('mislukt',t);continue;}
  const buf=Buffer.from(await sharp(raw).rotate().resize({width:1280,withoutEnlargement:true}).jpeg({quality:82}).toBuffer());fs.writeFileSync(`${out}/${name}`,buf);
  lic[name]={title:t,page:ii.descriptionurl,license:m.LicenseShortName?.value,author:(m.Artist?.value||'').replace(/<[^>]+>/g,'').slice(0,120),date:m.DateTimeOriginal?.value||m.DateTime?.value,usage:'referentie'};
  console.log('✓',name,lic[name].license,lic[name].date);
}
fs.writeFileSync(out+'/LICENSES.json',JSON.stringify(lic,null,1));
