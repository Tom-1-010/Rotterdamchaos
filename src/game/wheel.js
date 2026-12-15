import {WheelState} from './inventory.js';
import './wheel.css';

export function mountWheel(inventory,canOpen,releaseInput){
  const state=new WheelState();
  const layer=document.createElement('div');
  layer.className='inventory';
  layer.innerHTML=`<div class="dial">
    <svg viewBox="-200 -200 400 400"></svg>
    <div class="detail" aria-live="polite">
      <small></small><svg viewBox="0 0 24 24"><path/></svg><strong></strong><p></p>
    </div>
    <footer><b>TAB</b> Loslaten om te gebruiken　 <b>ESC</b> Annuleren</footer>
  </div>`;
  document.body.append(layer);
  const ring=layer.querySelector('svg');
  const detail=layer.querySelector('.detail');
  const sectors=inventory.slots.map((_,i)=>{
    const angle=i*Math.PI/4;
    ring.insertAdjacentHTML('beforeend',`<g>
      <path class="sector" transform="rotate(${45*i})"
        d="M-75.77 -182.93 A198 198 0 0 1 75.77 -182.93 L45.92 -110.87 A120 120 0 0 0 -45.92 -110.87 Z"/>
      <g transform="translate(${159*Math.sin(angle)} ${-159*Math.cos(angle)})">
        <path class="symbol" transform="translate(-12 -12)"/>
        <text y="25" text-anchor="middle"></text>
      </g></g>`);
    return ring.lastElementChild;
  });
  function paint(){
    const item=inventory.get(state.slot);
    sectors.forEach((g,i)=>g.classList.toggle('chosen',!!item&&i===state.slot));
    const qty=item?.quantityLabel||(item?.quantity>1?item.quantity+'×':'');
    detail.querySelector('small').textContent=item?item.category+(qty?' · '+qty:''):'Rotterdam';
    detail.querySelector('path').setAttribute('d',item?.icon||'');
    detail.querySelector('svg').style.display=item?'block':'none';
    detail.querySelector('strong').textContent=item?.name||'Inventaris';
    detail.querySelector('p').textContent=item?.description||'Beweeg de muis naar een voorwerp.';
  }
  function cancel(immediate=true){
    state.close(immediate);
    layer.classList.remove('visible');
  }
  window.addEventListener('keydown',e=>{
    if(!state.active){
      if(e.code!=='Tab'||e.altKey||e.ctrlKey||e.metaKey||!canOpen())return;
      e.preventDefault();
      if(e.repeat)return;
      releaseInput();
      state.open();
      sectors.forEach((g,i)=>{
        const item=inventory.get(i);
        g.querySelector('.symbol').setAttribute('d',item?.icon||'');
        g.querySelector('text').textContent=item?.quantityLabel||(item?.quantity>1?item.quantity+'×':'');
      });
      paint();
      layer.classList.add('visible');
    }else if(e.code==='Escape')cancel(false);
    e.preventDefault();
    e.stopImmediatePropagation();
  },true);
  window.addEventListener('pointermove',e=>{
    if(!state.active)return;
    const box=ring.getBoundingClientRect();
    const previous=state.slot;
    state.point(e.clientX-box.left-box.width/2,e.clientY-box.top-box.height/2,box.width/2);
    if(previous!==state.slot)paint();
  });
  window.addEventListener('keyup',e=>{
    if(e.code!=='Tab'||!state.active)return;
    const item=inventory.get(state.slot);
    cancel(false);
    if(item&&canOpen())item.action(item);
  });
  window.addEventListener('blur',()=>cancel());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();});
  return {state,cancel};
}
