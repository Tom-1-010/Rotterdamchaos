// World Editor-paneel voor het voertuig bij de speler: onderdelen (open/slot/schade/klem), draaipunten,
// opslaglocaties (volume/gewicht/max. maat) en de inventaris daarvan, plus het toevoegen van voorwerpen.
// Wijzigingen lopen via window.rcVehicles (dezelfde functies als de editor console en de API).
(function(){
  const panel=document.createElement('aside');
  panel.className='veh-editor';
  panel.innerHTML=`<header><b>World Editor · Voertuig</b><button class="x">×</button></header>
    <div class="body"><p class="hint">Sleep de editor (F2), dan E-toets = dit paneel of <b>V</b>.</p></div>`;
  document.body.append(panel);
  let visible=false,vehicle=null,refreshT=0;
  const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  function btn(label,cls,on){const b=document.createElement('button');b.className=cls||'';b.textContent=label;b.addEventListener('click',e=>{e.stopPropagation();on();});return b;}
  const row=(...kids)=>{const d=document.createElement('div');d.className='row';d.append(...kids);return d;};
  const lbl=t=>{const s=document.createElement('label');s.textContent=t;return s;};
  function api(){return window.rcVehicles;}
  function current(){const rc=api();return vehicle&&rc?vehicle:null;}
  function render(){
    if(!visible)return;
    const rc=api();const v=current();
    const body=panel.querySelector('.body');
    if(!v){body.innerHTML='<p class="hint">Geen voertuig in de buurt. Stap in of loop naar een auto.</p>';return;}
    const idx=rc.list().findIndex(x=>x.uid===v.uid);
    const st=rc.state(idx);
    body.replaceChildren();
    body.append(row(lbl('Voertuig'),Object.assign(document.createElement('span'),{textContent:`${v.type}${v.isPolice?' (politie)':''} · ${st.owner}`})));
    body.append(row(lbl('Vergrendeld'),btn(st.locked?'ontgrendel':'vergrendel','sm',()=>{rc.lock(idx,!st.locked);render();}),
      btn('brandstof 100%','sm',()=>{const cur=rc.setFuel?rc.setFuel(idx,1):null;void cur;render();}),
      btn('deuren dicht','sm',()=>{for(const p of Object.values(st.parts))if(p.open)void rc.part(idx,Object.keys(st.parts).find(k=>st.parts[k]===p),false,{anim:false});render();})));
    body.insertAdjacentHTML('beforeend','<h4>Onderdelen</h4>');
    for(const [key,p] of Object.entries(st.parts)){
      const info=Object.assign(document.createElement('em'),{textContent:`${p.open?'open':'dicht'}${p.locked?' · slot':''}${p.gb?' · glas kapot':''} · ${Math.round(p.dmg)}%`});
      body.append(row(lbl(key),info,
        btn(p.open?'dicht':'open','sm',()=>{rc.part(idx,key,!p.open,{anim:false});render();}),
        btn(p.locked?'vrij':'slot','sm',()=>{rc.toggleLock(idx,key,!p.locked);render();}),
        btn('-schade','sm',()=>{rc.damage(idx,key,-Math.min(50,p.dmg));render();}),
        btn('+klem','sm danger',()=>{rc.damage(idx,key,60);render();})));
    }
    body.insertAdjacentHTML('beforeend','<h4>Opslaglocaties</h4>');
    for(const slot of Object.values(st.storage)){
      const u=rc.usage(idx,slot.id);
      const add=(document.createElement('select'));
      for(const id of rc.itemIds())add.append(new Option(id,id));
      const amount=Object.assign(document.createElement('input'),{type:'number',value:1,min:1,max:9});
      body.append(row(lbl(slot.name),Object.assign(document.createElement('em'),{textContent:`${Math.round(u.volume)}/${slot.volume} L · ${slot.weight} kg`}),
        add,amount,btn('+','sm',()=>{rc.addItem(idx,slot.id,add.value,+amount.value||1);render();}),
        btn('leeg','sm',()=>{rc.clearSlot(idx,slot.id);render();})));
      for(const e of slot.entries){
        const info=Object.assign(document.createElement('em'),{textContent:`${e.qty>1?e.qty+'× ':''}${e.id}${e.hidden?' (verborgen)':''}`});
        const targets=Object.assign(document.createElement('select'));
        for(const s2 of Object.values(st.storage))if(s2.id!==slot.id)targets.append(new Option(s2.name,s2.id));
        body.append(row(Object.assign(document.createElement('span'),{className:'indent',textContent:'•'}),info,targets,
          btn('→','sm',()=>{if(targets.value)rc.moveItem(idx,e.uid,targets.value);render();}),
          btn('✕','sm danger',()=>{rc.takeItem(idx,e.uid,e.qty||1);render();})));
      }
      body.insertAdjacentHTML('beforeend',`<p class="hint">Draaipunt: ${esc(rc.pivot(idx,slot.id==='trunk'?'trunk':'hood')||'-')}</p>`);
    }
    body.insertAdjacentHTML('beforeend','<h4>Schade / status</h4>');
    body.append(row(lbl('motor'),Object.assign(document.createElement('em'),{textContent:st.engine.health+'%'}),
      btn('klem zetten','sm danger',()=>{rc.engineHealth(idx,Math.max(0,st.engine.health-40));render();})));
  }
  function show(){visible=true;panel.classList.add('visible');vehicle=window.rcVehicles?window.rcVehicles.forPlayer():null;render();}
  function hide(){visible=false;panel.classList.remove('visible');}
  panel.querySelector('.x').addEventListener('click',hide);
  function tick(){
    if(visible&&performance.now()-refreshT>700){refreshT=performance.now();render();}
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  window.rcVehicleEditor={show,close:hide,toggle:()=>visible?hide():show,get visible(){return visible;},render};
  // binnen de editor (F2) of gewoon met V in de vrije cameramodus
  window.addEventListener('keydown',e=>{
    if(e.code!=='KeyV'||e.repeat)return;
    const ed=window.rc&&window.rc.editor;
    if(!ed||!ed.enabled)return;
    e.preventDefault();e.stopImmediatePropagation();
    window.rcVehicleEditor.toggle();
  },true);
})();
