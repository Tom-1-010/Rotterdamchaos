/* Radiaal contextmenu voor voertuigen (E). Toont alleen acties die NU kunnen: openen/sluiten per
   onderdeel, vergrendelen, plaatsen, pakken, inventaris, inspecteren, doorzoeken, in beslag nemen.
   Toetsenbord: wijzers kiezen, Enter activeert, getal 1-9 kiest direct; Escape sluit.
   Wordt door main.js gevuld (opties + context) en elke frame bijgewerkt (update). */
(function(){
  const layer=document.createElement('div');
  layer.className='veh-menu';
  layer.innerHTML=`<div class="ring"><svg viewBox="-200 -200 400 400"></svg><div class="hub"><small></small><strong></strong><p></p></div></div>`;
  document.body.append(layer);
  const ring=layer.querySelector('svg'),hub=layer.querySelector('.hub');
  const st={open:false,opts:[],slot:-1,ctx:{}};
  let onChange=()=>{};
  const svgNS='http://www.w3.org/2000/svg';
  function el(tag,attrs,parent){
    const e=document.createElementNS(svgNS,tag);
    for(const [k,v] of Object.entries(attrs||{}))e.setAttribute(k,v);
    if(parent)parent.append(e);
    return e;
  }
  function sectorPath(i,n){
    const a0=i/n*Math.PI*2-Math.PI/2,a1=(i+1)/n*Math.PI*2-Math.PI/2;
    const r0=118,r1=186,steps=5,pts=[];
    for(let k=0;k<=steps;k++){const a=a0+(a1-a0)*k/steps;pts.push([Math.cos(a)*r1,Math.sin(a)*r1]);}
    for(let k=steps;k>=0;k--){const a=a0+(a1-a0)*k/steps;pts.push([Math.cos(a)*r0,Math.sin(a)*r0]);}
    return pts.map(([x,y],i)=>i?'L'+x.toFixed(1)+' '+y.toFixed(1):'M'+x.toFixed(1)+' '+y.toFixed(1)).join(' ')+'Z';
  }
  function render(){
    ring.replaceChildren();
    const n=st.opts.length;
    for(let i=0;i<n;i++){
      const o=st.opts[i];
      el('path',{d:sectorPath(i,n),class:'sector'+(i===st.slot?' chosen':'')+(o.disabled?' disabled':'')},ring);
      const a=(i+.5)/n*Math.PI*2-Math.PI/2,r=152;
      const g=el('g',{transform:`translate(${(Math.cos(a)*r).toFixed(1)} ${(Math.sin(a)*r).toFixed(1)})`,class:'item'},ring);
      if(o.icon){const svg=el('g',{class:'icon','transform':'translate(-11 -24)'},g);svg.innerHTML=o.icon;}
      const t=el('text',{y:o.icon?18:5,'text-anchor':'middle'},g);t.textContent=o.label;
    }
    hub.querySelector('strong').textContent=st.ctx.title||'Voertuig';
    hub.querySelector('small').textContent=st.ctx.sub||'';
    hub.querySelector('p').textContent=st.opts[st.slot]?st.opts[st.slot].hint||'':'';
  }
  function open(opts,ctx,onSelect){
    st.opts=opts||[];st.ctx=ctx||{};st.slot=opts?.length?0:-1;st.select=onSelect||(()=>{});
    if(!st.opts.length)return close();
    st.open=true;render();layer.classList.add('visible');
    onChange(true);
  }
  function close(){
    if(!st.open)return;
    st.open=false;layer.classList.remove('visible');onChange(false);
  }
  function choose(){
    const o=st.opts[st.slot];
    if(!o||o.disabled)return;
    st.select(o.id);
  }
  function paint(){render();const o=st.opts[st.slot];hub.querySelector('small').textContent=o?.detail||st.ctx.sub||'';}
  window.addEventListener('keydown',e=>{
    if(!st.open)return;
    if(e.code==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();onChange(false,'escape');return;}
    const dir={ArrowRight:1,ArrowDown:2,ArrowLeft:-1,ArrowUp:-2}[e.key];
    if(dir){
      const n=st.opts.length;
      st.slot=((st.slot+dir)%n+n)%n;
      while(st.opts.length&&st.opts[st.slot]?.disabled&&st.slot!==-1){st.slot=(st.slot+1)%n;if(st.slot===0)break;}
      paint();e.preventDefault();e.stopImmediatePropagation();
    }else if(e.code==='Enter'||e.code==='Space'){
      e.preventDefault();e.stopImmediatePropagation();choose();
    }else if(e.key>='1'&&e.key<='9'&&+e.key<=st.opts.length){
      st.slot=+e.key-1;paint();e.preventDefault();e.stopImmediatePropagation();
    }else if(e.code!=='Escape')e.stopImmediatePropagation();
  },true);
  // muis: richting vanaf het midden van het menu
  document.addEventListener('pointermove',e=>{
    if(!st.open)return;
    const b=ring.getBoundingClientRect();
    const dx=e.clientX-(b.left+b.width/2),dy=e.clientY-(b.top+b.height/2);
    if(Math.hypot(dx,dy)<b.width*.2)return;
    const n=st.opts.length;
    st.slot=Math.floor((Math.atan2(dy,dx)+Math.PI/2)/(Math.PI*2)*n+n)%n;paint();
  });
  document.addEventListener('pointerdown',e=>{
    if(!st.open)return;
    const b=ring.getBoundingClientRect();
    const dx=e.clientX-(b.left+b.width/2),dy=e.clientY-(b.top+b.height/2);
    if(Math.hypot(dx,dy)<b.width*.2)return;
    const n=st.opts.length;
    st.slot=Math.floor((Math.atan2(dy,dx)+Math.PI/2)/(Math.PI*2)*n+n)%n;paint();
    choose();
    e.preventDefault();
  });
  window.rcVehicleMenu={
    get open(){return st.open;},
    options:()=>st.opts.map(o=>({id:o.id,label:o.label,disabled:!!o.disabled,detail:o.detail||''})),
    slot:()=>st.slot,
    context:()=>({title:st.ctx.title,sub:st.ctx.sub}),
    open:(opts,ctx,onSelect)=>open(opts,ctx,onSelect),
    close:()=>close(),
    choose:(id)=>{const i=st.opts.findIndex(o=>o.id===id);if(i<0)return false;st.slot=i;choose();return true;},
    set onChange(fn){onChange=fn||(()=>{});}
  };
})();
