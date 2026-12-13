/* Inventaris-, doorzoek- en inspectiepanelen voor voertuigen. Alleen weergave/bediening: de aanroeper
   (main.js) levert de acties. Toetsen: Escape sluit, Tab/TAB of I wisselt van paneel, T doorzoeken,
   cijfers kiezen een locatie. Alles is ook via window.rcVehiclePanels bereikbaar (tests). */
(function(){
  const root=document.createElement('div');
  root.className='veh-panels';
  root.innerHTML=`<div class="card"><header><b></b><span></span><button class="x">×</button></header><div class="body"></div><footer></footer></div>`;
  document.body.append(root);
  const title=root.querySelector('header b'),sub=root.querySelector('header span'),body=root.querySelector('.body'),foot=root.querySelector('footer');
  const st={mode:null,onClose:()=>{},hooks:{}};
  const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  function fmtL(v){return (Math.round(v*10)/10)+' L';}
  function button(label,cls,on,disabled){
    const b=document.createElement('button');b.className=cls||'';b.textContent=label;b.disabled=!!disabled;
    if(!disabled)b.addEventListener('click',e=>{e.stopPropagation();on();});
    return b;
  }
  function show(mode,data){
    st.mode=mode;st.data=data;root.classList.add('visible');
    title.textContent=data.title||'Voertuig';
    root.querySelector('.x').onclick=()=>hide();
    render();
  }
  function hide(){
    if(!st.mode)return;
    st.mode=null;root.classList.remove('visible');
    st.onClose();st.onClose=()=>{};
  }
  function usageBar(u,slot){
    const pct=Math.min(100,Math.round(u.volume/Math.max(1,slot.volume)*100));
    return `<div class="usage"><div><i style="width:${pct}%"></i></div><em>${fmtL(u.volume)} / ${slot.volume} L · ${Math.round(u.weight*10)/10} / ${slot.weight} kg</em></div>`;
  }
  const LEGAL_TXT={legal:'<i class="lg">legaal</i>',suspect:'<i class="su">verdacht</i>',illegal:'<i class="il">verboden</i>'};
  function entryRow(v,slotId,e,hooks,opts={}){
    const row=document.createElement('div');row.className='row';
    const d=opts.def||{name:e.id,legal:'legal'};
    row.innerHTML=`<span class="nm">${esc(d.name)}${e.qty>1?' ×'+e.qty:''}${e.hidden?' <b class="hid">verborgen</b>':''} ${opts.found?LEGAL_TXT[opts.found]:''}</span>`;
    if(hooks.take)row.append(button('pakken','sm',()=>hooks.take(e),false));
    if(hooks.seize&&opts.found==='illegal')row.append(button('in beslag','sm danger',()=>hooks.seize(e),false));
    return row;
  }
  function render(){
    if(!st.mode)return;
    const d=st.data,h=st.hooks;
    body.replaceChildren();foot.replaceChildren();
    sub.textContent=d.sub||'';
    if(st.mode==='inventory'){
      const slots=Object.values(d.vehicle.storage);
      if(!slots.length)body.append(Object.assign(document.createElement('p'),{textContent:'Geen opslaglocaties.'}));
      for(const s of slots){
        const u=d.usage(s.id);
        const sec=document.createElement('section');
        sec.innerHTML=`<h4>${esc(s.name)} ${s.parking?'<small>(parkeervak)</small>':''}${d.locked?' <small>op slot</small>':''}</h4>`;
        sec.insertAdjacentHTML('beforeend',usageBar(u,s));
        if(!s.entries.length)sec.insertAdjacentHTML('beforeend','<p class="empty">Leeg</p>');
        for(const e of s.entries){
          const def=d.itemDef(e.id);
          if(e.hidden&&!d.deep)sec.insertAdjacentHTML('beforeend',`<div class="row"><span class="nm">? <b class="hid">iets … iets wat rammelt</b></span></div>`);
          else sec.append(entryRow(d.vehicle,s.id,e,h,{def}));
        }
        body.append(sec);
      }
      if(h.close)foot.append(button('Sluiten','ghost',()=>hide()));
    }else if(st.mode==='search'){
      body.innerHTML=`<h4>Doorzoeken</h4><p>${esc(d.desc||'')}</p>`;
      for(const [mode,label] of d.modes){
        const b=button(label,'sm'+(d.job&&d.job.mode===mode?' on':''),()=>h.search&&h.search(mode),!!d.disabled&&d.disabled.includes(mode));
        if(!(d.disabled||[]).includes(mode))b.title=d.hints?.[mode]||'';
        body.append(b);
      }
      if(d.job){
        const pr=Math.min(100,Math.round(d.job.elapsed/Math.max(.1,d.jobDur)*100));
        body.insertAdjacentHTML('beforeend',`<div class="usage"><div><i style="width:${pr}%"></i></div><em>${esc(d.jobLabel)} … ${Math.ceil(Math.max(0,d.jobDur-d.job.elapsed))} s</em></div>`);
      }
      if(d.found&&d.found.length){
        body.insertAdjacentHTML('beforeend','<h4>Gevonden</h4>');
        for(const f of d.found){const sec=document.createElement('div');sec.append(entryRow(d.vehicle,f.slot,f.entry,h,{found:f.legal,def:d.itemDef(f.entry.id)}));body.append(sec);}
      }
      body.insertAdjacentHTML('beforeend',`<p class="hint">Zoektijd en animatie: oppervlakkig ${d.durations?.glance||1.6}s · doorzoeken ${d.durations?.search||3.6}s · grondig ${d.durations?.thorough||7.2}s · politie ${d.durations?.warrant||9.5}s.</p>`);
      if(h.close)foot.append(button('Klaar','ghost',()=>hide()));
    }else if(st.mode==='inspect'){
      const st2=d.state;
      body.innerHTML=`<h4>Status</h4><p>Eigenaar: <b>${esc(st2.owner)}</b> · ${st2.locked?'vergrendeld':'open'} · motor ${st2.engine.on?'aan':'uit'} · ${st2.fuel.level*100|0}% brandstof · ${st2.damage|0}% schade</p>`;
      const list=document.createElement('div');list.className='parts';
      for(const [key,p] of Object.entries(d.parts)){
        const row=document.createElement('div');row.className='row';
        row.innerHTML=`<span class="nm">${esc(p.label)}</span><em>${p.open?'open':'dicht'}${p.locked?' · op slot':''}${p.broken?' · defect':''} · schade ${Math.round(p.damage)}%</em>`;
        if(p.lockable)row.append(button(p.locked?'ontgrendel':'vergrendel','sm',()=>h.lock&&h.lock(p)));
        body.append(row);
      }
      if(h.close)foot.append(button('Sluiten','ghost',()=>hide()));
    }
  }
  root.addEventListener('click',e=>{if(e.target===root)hide();});
  window.addEventListener('keydown',e=>{
    if(!st.mode)return;
    if(e.code==='Escape'){e.preventDefault();e.stopImmediatePropagation();hide();}
    else if(e.code==='KeyI'||e.code==='Enter'){e.preventDefault();e.stopImmediatePropagation();hide();}
    else if(e.key>='1'&&e.key<='9'&&st.hooks.chooseSlot){st.hooks.chooseSlot(+e.key-1);}
    else if(e.code==='KeyT'&&st.hooks.searchNext){e.preventDefault();e.stopImmediatePropagation();st.hooks.searchNext();}
    else if(!/Tab/.test(e.code))e.stopImmediatePropagation();
  },true);
  window.rcVehiclePanels={
    get open(){return !!st.mode;},
    get mode(){return st.mode;},
    // tests/API: paneel openen met opbouw in main.js
    open:(mode,data,hooks,onClose)=>{st.hooks=hooks||{};st.onClose=onClose||(()=>{});show(mode,data);return true;},
    close:()=>hide(),
    refresh:(data)=>{if(!st.mode)return;if(data)st.data={...st.data,...data};render();},
    html:()=>root.innerText,
    index:(i)=>{const secs=[...body.querySelectorAll('section')];return secs[i]?.querySelector('h4')?.textContent?.trim()||null;},
    click:(text)=>[...body.querySelectorAll('button')].find(b=>b.textContent===text)?.click()||false
  };
})();
