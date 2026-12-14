import {el} from './ui.js';
/* Street Reference-paneel (bottom-tab in de World Editor). Alle acties lopen via rc.streetref (zelfde als CLI/AI):
   referentiefoto's per geselecteerd object, zoeken op locatie, foto↔render, dekking, ontbrekende details, voorstellen accepteren/terugdraaien, bulkanalyse, voortgang. */
const CSS=`
#rc-sr .cards{display:flex;gap:6px;overflow-x:auto;padding:4px 0}
#rc-sr .card{flex:none;width:132px;background:#1d222a;border:1px solid #3a4250;font-size:10px;position:relative}
#rc-sr .card img{width:132px;height:80px;object-fit:cover;display:block;background:#000;cursor:pointer}
#rc-sr .card div{padding:1px 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#rc-sr .sw{display:inline-block;width:12px;height:12px;border:1px solid #888;vertical-align:middle;margin-right:3px}
#rc-sr .col{display:inline-block;vertical-align:top;margin-right:14px;max-width:46%}
#rc-sr .pr{padding:2px 0;border-bottom:1px solid #2c3440}#rc-sr .unc{color:#ffd277}
#rc-sr-cmp{position:fixed;inset:60px 320px 200px 260px;background:rgba(10,12,16,.97);border:1px solid #4a5568;z-index:60;pointer-events:auto;padding:8px;color:#d8dde3;font:12px system-ui;overflow:auto}
#rc-sr-cmp img{max-width:49%;max-height:78%;border:1px solid #444;vertical-align:top}
`;
export function renderStreetRef(body,{ctx,S,log,fail,rerender}){
  const sr=ctx.api.streetref;if(!document.getElementById('rc-sr-style'))document.head.append(el('style',{id:'rc-sr-style'},CSS));
  const root=el('div',{id:'rc-sr'},el('div',{},'laden…'));body.append(root);
  const obj=S.selected?ctx.registry.getObject(S.selected):null;
  const cur=S.sr||(S.sr={});
  (async()=>{
    try{
      const rep=await sr.report();
      const head=el('div',{class:'row'},
        el('b',{},obj?`Object: ${obj.name||obj.id}`:'Geen object geselecteerd — selecteer een gebouwlaag (kind: building)'),
        el('button',{onclick:async()=>{try{log('analyse gestart (lokaal, gratis)…');const r=await sr.analyze({limit:25});log('analyse klaar',r);rerender();}catch(e){fail(e.message);}}},'Bulkanalyse (25 beelden)'),
        el('button',{onclick:async()=>{try{log('foto\'s zoeken…');const r=await sr.collect({maxJobs:3,download:10});log('verzameld',{added:r.added,total:r.total,errors:r.errors});rerender();}catch(e){fail(e.message);}}},'Foto\'s zoeken (Commons)'),
        el('button',{onclick:async()=>{log('dekking',await sr.coverage());}},'Dekking per straat'),
        el('button',{onclick:rerender},'↻'));
      const imgs=await sr.images(obj&&obj.kind==='building'?{objectId:obj.id}:{near:{x:ctx.camera.position.x,z:ctx.camera.position.z,r:90}});
      const props=obj&&obj.kind==='building'?await sr.proposals({objectId:obj.id}):await sr.proposals({status:'proposed'});
      const cards=el('div',{class:'cards'},...imgs.map(i=>el('div',{class:'card',title:`${i.license} — ${i.author}\n${i.url}`},
        el('img',{src:sr.imageUrl(i.id),loading:'lazy',onclick:()=>compare(i)}),
        el('div',{},`${i.source} ${i.date||''}${i.pano?' · 360°':''}`),el('div',{},(i.heading!=null?`↗${Math.round(i.heading)}° `:'')+(i.linked?'🔗 ':'')+i.analysis),
        el('div',{},i.targets?.[0]?[el('span',{class:'sw',style:`background:${i.targets[0].facade}`}),`${Math.round(i.targets[0].distance)} m`]:`${i.street||''}`))));
      const pr=el('div',{class:'col'},el('b',{},`Verbeteringsvoorstellen (${props.length})`),
        ...props.slice(0,40).map(p=>el('div',{class:'pr'},
          el('span',{class:'sw',style:`background:${p.before}`}),'→',el('span',{class:'sw',style:`background:${p.after}`}),
          ` ${p.kind} ΔE${p.deltaE} · ${Math.round(p.confidence*100)}% `,p.uncertain?el('span',{class:'unc'},'onzeker '):'',el('i',{},p.status+' '),
          el('button',{onclick:async()=>{try{await sr.accept(p.id);log('geaccepteerd',p.id);rerender();}catch(e){fail(e.message);}}},'Accepteer'),
          el('button',{onclick:async()=>{try{await sr.revert(p.id);log('teruggedraaid',p.id);rerender();}catch(e){fail(e.message);}}},'Terugdraaien'),
          el('button',{onclick:async()=>{await sr.reject(p.id);rerender();}},'✕'))));
      const miss=obj?await sr.missing({objectId:obj.id}):null;
      const info=el('div',{class:'col'},el('b',{},'Voortgang'),
        el('div',{},`beelden ${rep.images} · gedownload ${rep.downloaded} · geanalyseerd ${rep.analysisStatus?.done||0} · met gebouwkoppeling ${rep.withBuildingLinks}`),
        el('div',{},`punten (15 m) ${rep.points} · met foto ${rep.coverage.pointsWithImage} (${Math.round(rep.coverage.ratio*100)}%)`),
        el('div',{},`voorstellen ${rep.proposals.total} (onzeker ${rep.proposals.uncertain}) · kosten €${rep.costEUR}`),
        miss?el('div',{},el('b',{},'Ontbrekende details: '),`${miss.images} foto's; groenaandeel ${miss.meanVegetationShare??'?'}; ${miss.hints.join('; ')||'geen aanwijzingen'}`):null);
      root.replaceChildren(head,cards,el('div',{},pr,info));
    }catch(e){root.replaceChildren(el('div',{class:'err'},'Street Reference niet beschikbaar: '+e.message+' (alleen in `vite dev`; data via `rc streetref …`)'));}
  })();
  async function compare(im){
    document.getElementById('rc-sr-cmp')?.remove();
    const box=el('div',{id:'rc-sr-cmp'},el('div',{},`${im.id} — ${im.license} — © ${im.author} — `,el('a',{href:im.url,target:'_blank',style:'color:#8fb4ff'},'bron'),el('button',{style:'float:right',onclick:()=>box.remove()},'✕')),el('div',{},'vergelijken…'));
    document.body.append(box);
    try{
      const c=await sr.compare(im.id,{featureId:im.targets?.[0]?.featureId});
      if(c.error){box.lastChild.textContent=c.error;return;}
      box.lastChild.replaceWith(el('div',{},el('div',{},`kijkrichting ${Math.round(c.azimuth)}° (${c.analysis?.headingSource||im.headingSource||'?'}) — links echte foto, rechts gamerender`),el('img',{src:c.photoUrl}),el('img',{src:c.renderUrl})));
    }catch(e){box.lastChild.textContent='mislukt: '+e.message;}
  }
}
