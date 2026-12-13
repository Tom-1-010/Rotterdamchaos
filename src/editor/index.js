import * as THREE from 'three';
import {TransformControls} from 'three/examples/jsm/controls/TransformControls.js';
import {FlyCam} from './flycam.js';
import {el,mountShell} from './ui.js';
import {renderStreetRef} from './streetref-panel.js';

/* Geïntegreerde World Editor (dev-modus). F2 of ?editor=1 of rc.editor.enable().
   Alles wat de UI doet loopt via rc.world.* / registry — Claude kan dus alles ook zonder UI (zie CLAUDE.md). */
const KIND_GROUPS=[['building','Gebouwen'],['vehicle','Voertuigen'],['character','Personages'],['road','Wegen'],['bridge','Bruggen'],['vegetation','Vegetatie'],['furniture','Straatmeubilair'],['water','Water'],['light','Verlichting'],['prop','Props'],['marker','Markers'],['terrain','Terrein']];
const deg=r=>+(r*180/Math.PI).toFixed(2),rad=d=>d*Math.PI/180;

export function createEditor(ctx){
  const {registry,runtime,scene,camera,renderer,game,assets}=ctx;
  const S={enabled:false,selected:null,tool:'translate',filter:'',tab:'assets',snap:0,logs:[],errors:[],assetFilter:'',assetCat:'',remote:[],shell:null,gizmo:null,dragging:false,fps:[],collapsed:new Set(),vehicleId:null,vehicleModel:null};
  const fly=new FlyCam(renderer.domElement,{onChange:(p,t)=>game.setCameraOverride({position:p,target:t,fov:camera.fov})});
  const ray=new THREE.Raycaster(),mouse=new THREE.Vector2();
  let rafId=0,last=0,unsub=null;

  const log=(...a)=>{S.logs.push({t:Date.now(),m:a.map(x=>typeof x==='string'?x:JSON.stringify(x)).join(' ')});if(S.logs.length>400)S.logs.shift();if(S.enabled&&S.tab==='console')renderBottom();};
  const fail=(m)=>{S.errors.push({t:Date.now(),m:String(m)});if(S.errors.length>200)S.errors.shift();if(S.enabled&&S.tab==='errors')renderBottom();};
  const onErr=e=>fail(e.message||e.reason?.message||e.reason||'fout');
  const origErr=console.error;

  function select(id){
    S.selected=id&&registry.getObject(id)?id:null;
    if(S.enabled){renderLeft();renderRight();}
    return S.selected;
  }
  function syncGizmo(){
    if(!S.gizmo)return;const o=S.selected?runtime.object3D(S.selected):null;
    if(o&&S.gizmo.object!==o&&!S.dragging)S.gizmo.attach(o);else if(!o&&S.gizmo.object)S.gizmo.detach();
  }
  function setTool(t){S.tool=t;S.gizmo?.setMode(t);renderToolbar();}
  function groundPoint(){ // punt waar het scherm-midden de grond (y=0) raakt; anders 20 m voor de camera
    ray.setFromCamera(new THREE.Vector2(0,0),camera);const d=ray.ray.direction,o=ray.ray.origin;
    if(d.y<-.01){const t=-o.y/d.y;if(t>0&&t<800)return [o.x+d.x*t,0,o.z+d.z*t];}
    return [o.x+d.x*20,0,o.z+d.z*20];
  }
  function place(cfg){
    const id=ctx.api.world.addObject({position:groundPoint(),...cfg});log('toegevoegd',id);select(id);renderLeft();return id;
  }
  const remove=id=>{if(!id)return;ctx.api.world.removeObject(id);if(S.selected===id)select(null);renderLeft();};
  const duplicate=id=>{const o=registry.getObject(id);if(!o)return;const c=JSON.parse(JSON.stringify(o));delete c.id;delete c._chunk;c.position[0]+=2;select(ctx.api.world.addObject(c,{district:o.district}));renderLeft();};
  const focus=id=>{const o=runtime.object3D(id)||null;if(!o)return;const bb=new THREE.Box3().setFromObject(o),c=bb.getCenter(new THREE.Vector3()),r=Math.max(3,bb.getSize(new THREE.Vector3()).length());const f=fly.forward();fly.setFrom([c.x-f[0]*r*1.5,c.y-f[1]*r*1.5+2,c.z-f[2]*r*1.5],[c.x,c.y,c.z]);};

  // ---------- UI ----------
  function renderToolbar(){if(!S.shell)return;
    const t=S.shell.toolbar;t.replaceChildren(
      el('b',{},'Rotterdamchaos Editor'),
      el('button',{class:S.enabled?'on':'',onclick:()=>disable()},'▶ Speelmodus (F2)'),
      el('button',{onclick:ctx.toggleNpcEditor},'NPC (F8)'),
      ...['translate','rotate','scale'].map(m=>el('button',{class:S.tool===m?'on':'',onclick:()=>setTool(m)},{translate:'Verplaats (T)',rotate:'Draai (Y)',scale:'Schaal (U)'}[m])),
      el('label',{},'Snap ',el('select',{onchange:e=>{S.snap=+e.target.value;S.gizmo.setTranslationSnap(S.snap||null);S.gizmo.setRotationSnap(S.snap?rad(15):null);}},...[0,.5,1,5].map(v=>el('option',{value:v,selected:v===S.snap},v?v+' m':'uit')))),
      el('span',{class:'spacer'}),
      el('span',{},`district: ${ctx.activeDistrict}`),
      el('button',{onclick:()=>save()},'💾 Opslaan naar repo'),
      el('button',{onclick:()=>{const v=registry.validate();log('validate',{ok:v.ok,errors:v.errors.slice(0,5),warnings:v.warnings.length});S.tab='errors';renderBottom();}},'Valideer')
    );
  }
  function renderLeft(){if(!S.shell)return;
    const L=S.shell.left;const all=registry.listObjects().filter(o=>!S.filter||(o.id+o.name+(o.asset||'')).toLowerCase().includes(S.filter));
    const groups=KIND_GROUPS.map(([k,label])=>[k,label,all.filter(o=>o.kind===k)]);
    L.replaceChildren(
      el('h4',{},'Scene hiërarchie'),
      el('div',{class:'row'},el('input',{placeholder:'filter…',value:S.filter,oninput:e=>{S.filter=e.target.value.toLowerCase();renderLeft();}})),
      ...groups.flatMap(([k,label,list])=>{
        const col=S.collapsed.has(k);
        return [el('div',{class:'grp',onclick:()=>{col?S.collapsed.delete(k):S.collapsed.add(k);renderLeft();}},`${col?'▸':'▾'} ${label} (${list.length})`),
          ...(col?[]:list.slice(0,300).map(o=>el('div',{class:'it'+(o.id===S.selected?' sel':''),onclick:()=>select(o.id),ondblclick:()=>focus(o.id),title:o.id},o.name||o.id)))];
      }),
      el('h4',{},'Toevoegen op cameracentrum'),
      ...KIND_GROUPS.map(([k,label])=>el('div',{class:'it',onclick:()=>{S.tab='assets';S.assetCat=k==='furniture'||k==='vegetation'||k==='vehicle'||k==='building'||k==='bridge'||k==='character'?k:'';renderBottom();place(k==='light'?{kind:'light',source:'light',light:{type:'point',intensity:20,distance:25},position:[...groundPoint().slice(0,1),4,groundPoint()[2]],name:'Lamp'}:{kind:k,primitive:{shape:'box',size:[2,2,2],color:'#b8b2a7'},name:`Nieuw ${label}`});}},`＋ ${label}`))
    );
  }
  const num=(label,val,on,step=.1)=>el('div',{class:'row'},el('label',{},label),el('input',{type:'number',step,value:val,onchange:e=>on(+e.target.value)}));
  function renderRight(){if(!S.shell)return;if(S.shell.right.contains(document.activeElement)){document.activeElement.blur();renderer.domElement.tabIndex=-1;renderer.domElement.focus?.();}
    const R=S.shell.right,o=S.selected&&registry.getObject(S.selected);
    if(!o){R.replaceChildren(el('h4',{},'Eigenschappen'),el('div',{class:'row'},'Niets geselecteerd. Klik een object in de wereld of in de hiërarchie.'));return;}
    const upd=p=>{try{registry.updateObject(o.id,p);}catch(e){fail(e.message);log('FOUT',e.message);}renderRight();};
    const vec=(name,key,conv=(v=>v),inv=(v=>v))=>['x','y','z'].map((ax,i)=>num(`${name} ${ax}`,+conv(o[key][i]).toFixed(3),v=>{const a=[...o[key]];a[i]=inv(v);upd({[key]:a});}));
    const mats=ctx.materials.list();
    R.replaceChildren(
      el('h4',{},o.id),
      el('div',{class:'row'},el('label',{},'Naam'),el('input',{value:o.name,onchange:e=>upd({name:e.target.value})})),
      el('div',{class:'row'},el('label',{},'Soort'),el('select',{onchange:e=>upd({kind:e.target.value})},...KIND_GROUPS.map(([k,l])=>el('option',{value:k,selected:k===o.kind},l)))),
      el('div',{class:'row'},el('label',{},'Bron'),el('span',{},`${o.source}${o.asset?': '+o.asset:o.proc?': '+o.proc:''}`)),
      el('h4',{},'Transform'),...vec('Positie','position'),...vec('Draai°','rotation',deg,rad),...vec('Schaal','scale'),
      ...(()=>{const obj=runtime.object3D(o.id);if(!obj)return[];const s=new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());return [el('div',{class:'row'},el('label',{},'Afm. (m)'),el('span',{},`${s.x.toFixed(2)} × ${s.y.toFixed(2)} × ${s.z.toFixed(2)}`))];})(),
      el('h4',{},'Materiaal'),
      el('div',{class:'row'},el('label',{},'Materiaal'),el('select',{onchange:e=>upd({material:e.target.value||null})},el('option',{value:''},'(standaard)'),...mats.map(m=>el('option',{value:m.id,selected:m.id===o.material},m.id)))),
      el('div',{class:'row'},el('label',{},'Nieuw'),el('button',{onclick:()=>{const id=`mat.${Date.now()%100000}`;ctx.api.materials.create({id,color:'#'+Math.floor(Math.random()*0xffffff).toString(16).padStart(6,'0'),roughness:.8});upd({material:id});}},'Maak materiaal en pas toe')),
      el('h4',{},'Collider'),
      el('div',{class:'row'},el('label',{},'Aan'),el('input',{type:'checkbox',checked:!!o.collider,onchange:e=>upd({collider:e.target.checked?{type:'box'}:null})})),
      ...(o.collider?[el('div',{class:'row'},el('label',{},'Afm. override'),el('input',{placeholder:'bv. 4,3,8 (leeg = automatisch)',value:(o.collider.size||[]).join(','),onchange:e=>{const v=e.target.value.split(',').map(Number).filter(Number.isFinite);upd({collider:{type:'box',...(v.length===3?{size:v}:{})}});}}))]:[]),
      el('h4',{},'LOD / animatie'),
      num('LOD max m',o.lod?.maxDistance||0,v=>upd({lod:v?{maxDistance:v}:null}),10),
      el('div',{class:'row'},el('label',{},'Animatie'),el('input',{value:o.animation?.clip||'',placeholder:'clipnaam',onchange:e=>upd({animation:e.target.value?{clip:e.target.value,loop:true}:null})})),
      el('h4',{},'Props (JSON)'),
      el('div',{class:'row'},el('textarea',{rows:3,style:'width:100%',onchange:e=>{try{upd({props:JSON.parse(e.target.value||'{}')});}catch(x){fail('props-JSON ongeldig: '+x.message);}}},JSON.stringify(o.props))),
      el('div',{class:'row'},el('button',{onclick:()=>duplicate(o.id)},'Dupliceer'),el('button',{onclick:()=>remove(o.id)},'Verwijder'),el('button',{onclick:()=>focus(o.id)},'Focus'))
    );
  }
  async function renderAssets(body){
    const cats=['',...new Set(assets.list().map(a=>a.category))];
    const list=assets.search(S.assetFilter).filter(a=>!S.assetCat||a.category===S.assetCat);
    body.replaceChildren(
      el('div',{class:'row'},el('select',{onchange:e=>{S.assetCat=e.target.value;renderBottom();}},...cats.map(c=>el('option',{value:c,selected:c===S.assetCat},c||'alle categorieën'))),
        el('input',{placeholder:'zoek lokaal…',value:S.assetFilter,oninput:e=>{S.assetFilter=e.target.value;renderBottom();}}),
        el('input',{id:'rc-remote',placeholder:'zoek Poly Haven / ambientCG…'}),
        el('button',{onclick:async()=>{const q=document.getElementById('rc-remote').value;log('zoeken',q);const r=await ctx.api.assets.search(q,{remote:true,limit:8});S.remote=r.remote;r.errors.forEach(e=>fail(e.provider+': '+e.error));renderBottom();}},'Zoek online')),
      ...list.map(a=>el('div',{class:'it',onclick:()=>{if(a.category==='vehicle'){try{const s=ctx.api.vehicles.studio(a.vehicle?.model||a.id.replace(/^rc\./,''));S.vehicleId=s.id;S.vehicleModel=s.model;S.tab='vehicle';renderBottom();log('Vehicle Studio',s.model);}catch(e){fail(e.message);}return;}if(['material','hdri','audio','animation'].includes(a.category)){log('gebruik via rc.materials.create({asset:"'+a.id+'"})');return;}place({kind:a.category==='prop'?'prop':a.category,asset:a.id,name:a.name});},title:`${a.license.id} · ${a.cost?.triangles||0} tris`},`＋ ${a.id} — ${a.category} ${a.dimensions?`(${a.dimensions.width}×${a.dimensions.height}×${a.dimensions.depth} m)`:''}`)),
      ...S.remote.map(r=>el('div',{class:'it',onclick:async()=>{log('importeren',r.provider+':'+r.id);try{const x=await ctx.api.assets.import(`${r.provider}:${r.id}`,{type:r.type});log('geïmporteerd',x.id,x.dimensions);}catch(e){fail(e.message);}renderBottom();}},`⬇ importeer ${r.provider}:${r.id} (${r.type}${r.polycount?`, ${r.polycount} tris`:''})`)));
  }
  function renderProfiler(body){
    const s=ctx.api.performance.getStats();
    body.replaceChildren(el('div',{},`FPS ${s.fps} · frame ${s.frameMs} ms · profiel ${s.profile} · draw calls ${s.drawCalls} · driehoeken ${s.triangles} · geometrieën ${s.geometries} · texturen ${s.textures} · pixelratio ${s.pixelRatio}`),
      el('div',{},`wereld: live ${s.world.live}, wachtrij ${s.world.queued}, chunks ${s.world.loadedChunks} · assets: ${JSON.stringify(s.assets)}`),
      el('div',{class:'row'},...['low','medium','high','ultra'].map(p=>el('button',{class:s.profile===p?'on':'',onclick:()=>{ctx.api.performance.setProfile(p);renderBottom();}},p))));
    const c=el('canvas',{width:600,height:60});body.append(c);const g=c.getContext('2d');g.strokeStyle='#5b95f0';g.beginPath();
    S.fps.forEach((v,i)=>{const y=60-Math.min(60,v);i?g.lineTo(i*3,y):g.moveTo(0,y);});g.stroke();
  }
  function renderVehicleStudio(body){
    const api=ctx.api;if(!api?.vehicles){body.append(el('div',{},'Vehicle Studio vereist de rc-API (dev-modus).'));return;}
    const models=api.vehicles.list(),instances=api.vehicles.instances();
    if(!S.vehicleId&&instances.length)S.vehicleId=instances[0].id;
    const state=S.vehicleId?api.vehicles.state(S.vehicleId):null;
    const spawn=(modelId)=>{try{const s=api.vehicles.studio(modelId,{color:0x2b4d78});S.vehicleId=s.id;S.vehicleModel=modelId;renderBottom();}catch(e){fail(e.message);renderBottom();}};
    const row=(...kids)=>el('div',{class:'row'},...kids);
    body.replaceChildren(
      row(el('label',{},'Model'),el('select',{onchange:e=>spawn(e.target.value)},...models.map(m=>el('option',{value:m.id,selected:m.id===(state?.model||S.vehicleModel)},`${m.name}${m.loaded?'':' (fallback)'}`))),el('button',{onclick:()=>spawn(state?.model||models[0]?.id)},'＋ Studio')),
      ...(state?[
        el('div',{class:'vstudio-title'},`${state.modelName} · ${state.plate} · ${state.type} · LOD ${state.lod}`),
        row(el('label',{},'Kleur'),el('input',{type:'color',value:'#2b4d78',onchange:e=>api.vehicles.setColor(S.vehicleId,parseInt(e.target.value.slice(1),16))})),
        row(el('label',{},'Deuren'),el('button',{onclick:()=>api.vehicles.setPart(S.vehicleId,'door_FL',true)},'FL open'),el('button',{onclick:()=>api.vehicles.setPart(S.vehicleId,'door_FR',true)},'FR open'),el('button',{onclick:()=>api.vehicles.setPart(S.vehicleId,'door_FL',false)},'dicht')),
        row(el('label',{},'Klep/motorkap'),el('button',{onclick:()=>{api.vehicles.setPart(S.vehicleId,'hood',true);api.vehicles.setPart(S.vehicleId,'trunk',true);}}, 'open'),el('button',{onclick:()=>{api.vehicles.setPart(S.vehicleId,'hood',false);api.vehicles.setPart(S.vehicleId,'trunk',false);}},'dicht')),
        row(el('label',{},'Verlichting'),el('button',{onclick:()=>api.vehicles.setLights(S.vehicleId,!state.controls.lightsOn)},state.controls.lightsOn?'licht uit':'licht aan'),
          el('button',{onclick:()=>api.vehicles.setIndicator(S.vehicleId,'left')},'◀ knipper'),el('button',{onclick:()=>api.vehicles.setIndicator(S.vehicleId,'right')},'knipper ▶')),
        row(el('label',{},'Spiegels'),el('button',{onclick:()=>api.vehicles.setPart(S.vehicleId,'mirrors',!state.controls.mirrorsFolded)},state.controls.mirrorsFolded?'uitklappen':'inklappen'),
          el('button',{onclick:()=>api.vehicles.repair(S.vehicleId)},'repareren')),
        row(el('label',{},'LOD'),...[0,1,2].map(l=>el('button',{class:state.lod===l?'on':'',onclick:()=>api.vehicles.setLOD(S.vehicleId,l)},String(l)))),
        el('h4',{},'Schade per onderdeel'),
        ...Object.keys(state.controls.damage).map(k=>row(el('label',{},k),el('input',{type:'range',min:0,max:100,value:Math.round(state.controls.damage[k]),oninput:e=>api.vehicles.setDamage(S.vehicleId,k,+e.target.value)}),el('span',{},Math.round(state.controls.damage[k])))),
        el('h4',{},'Rijeigenschappen'),
        row(el('label',{},'Max m/s'),el('input',{type:'number',step:.5,value:state.maxSpeed,onchange:e=>api.vehicles.setHandling(S.vehicleId,{maxSpeed:+e.target.value})}),el('label',{},'Accel'),el('input',{type:'number',step:.2,value:state.accel,onchange:e=>api.vehicles.setHandling(S.vehicleId,{accel:+e.target.value})})),
        el('h4',{},'Inventaris'),
        el('div',{},`${state.controls.inventory.items.length} items · ${state.controls.inventory.capacityL} L · ${state.controls.inventory.items.reduce((n,i)=>n+i.quantity,0)} stuks`),
        row(el('button',{onclick:()=>{api.vehicles.inventory(S.vehicleId,'add',{id:'tools',name:'Gereedschap',weightL:3});renderBottom();}},'＋ gereedschap'),el('button',{onclick:()=>{api.vehicles.inventory(S.vehicleId,'clear');renderBottom();}},'leegmaken')),
        el('h4',{},'Draaipunten'),
        el('div',{},`deuren: ${state.pivots.doors.join(', ')||'—'} · motorkap: ${state.pivots.hood?'ja':'nee'} · kofferbak: ${state.pivots.trunk?'ja':'nee'} · spiegels: ${state.pivots.mirrors.join(', ')||'—'} · stuur: ${state.pivots.steeringWheel?'ja':'nee'}`),
        el('div',{},`afmetingen ${state.dimensions.length}×${state.dimensions.width} m · wielen ${state.wheels} · health ${state.health}`),
      ]:[]),
      el('div',{},`Pipeline: ${JSON.stringify(api.vehicles.pipeline())} · instanties: ${instances.length}`)
    );
  }
  function renderBottom(){if(!S.shell)return;if(S.shell.bottom.contains(document.activeElement))document.activeElement.blur();
    const B=S.shell.bottom,tabs=[['assets','Assetbibliotheek'],['vehicle','Vehicle Studio'],['streetref','Street Reference'],['console','Console'],['profiler','Profiler'],['errors',`Fouten (${S.errors.length})`],['io','Import / Export']];
    const body=el('div',{class:'body'});
    B.replaceChildren(el('div',{class:'tabs'},...tabs.map(([k,l])=>el('button',{class:S.tab===k?'on':'',onclick:()=>{S.tab=k;renderBottom();}},l))),body);
    if(S.tab==='assets')renderAssets(body);
    else if(S.tab==='vehicle')renderVehicleStudio(body);
    else if(S.tab==='streetref')renderStreetRef(body,{ctx,S,log,fail,rerender:renderBottom});
   else if(S.tab==='console'){
      body.append(...S.logs.slice(-80).map(l=>el('div',{class:'log'},new Date(l.t).toLocaleTimeString()+' '+l.m)),
        el('div',{class:'row'},el('input',{id:'rc-cmd',style:'width:100%',placeholder:'JS, bv. rc.world.listObjects().length  (Enter)',onkeydown:async e=>{if(e.key!=='Enter')return;const c=e.target.value;e.target.value='';log('> '+c);try{const r=await (0,eval)(c);log('←',r===undefined?'ok':r);}catch(x){fail(x.message);log('FOUT',x.message);}renderBottom();document.getElementById('rc-cmd')?.focus();}})));
      body.scrollTop=body.scrollHeight;
    }else if(S.tab==='profiler')renderProfiler(body);
    else if(S.tab==='errors'){const v=registry.validate();body.append(el('div',{},`Validatie: ${v.ok?'OK':'FOUTEN'} — ${v.objects} objecten, ${v.warnings.length} waarschuwingen`),...v.errors.map(m=>el('div',{class:'err'},m)),...v.warnings.slice(0,50).map(m=>el('div',{class:'warn'},m)),...S.errors.slice(-50).map(e=>el('div',{class:'err'},new Date(e.t).toLocaleTimeString()+' '+e.m)));}
    else if(S.tab==='io'){
      const ta=el('textarea',{rows:5,style:'width:100%',placeholder:'plak district-JSON om te importeren'});
      body.append(el('div',{class:'row'},el('button',{onclick:()=>save()},'💾 Opslaan in config/worlds (repo)'),el('button',{onclick:()=>{const j=JSON.stringify(registry.export(ctx.activeDistrict),null,1);const a=el('a',{href:URL.createObjectURL(new Blob([j],{type:'application/json'})),download:ctx.activeDistrict+'.json'});a.click();}},'⬇ Download JSON'),el('button',{onclick:()=>{try{const n=registry.importDistrict(ta.value);log('geïmporteerd',n,'objecten');renderLeft();}catch(e){fail(e.message);}}},'⬆ Importeer JSON')),ta);
    }
  }
  async function save(){try{const r=await ctx.api.world.save();log('opgeslagen',r);}catch(e){fail(e.message);log('opslaan mislukt',e.message);}renderBottom();}

  // ---------- selectie via muis ----------
  let down=null;
  const pd=e=>{if(S.enabled&&e.button===0)down={x:e.clientX,y:e.clientY};};
  const pu=e=>{
    if(!S.enabled||e.button!==0||!down||S.dragging)return;
    if(Math.hypot(e.clientX-down.x,e.clientY-down.y)>5){down=null;return;}down=null;
    const r=renderer.domElement.getBoundingClientRect();mouse.set(((e.clientX-r.left)/r.width)*2-1,-((e.clientY-r.top)/r.height)*2+1);
    ray.setFromCamera(mouse,camera);const hit=runtime.pick(ray);select(hit?hit.id:null);
  };
  const kd=e=>{
    if(e.code==='F2'){e.preventDefault();S.enabled?disable():enable();return;}
    if(!S.enabled)return;
    fly._kd(e);
    if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;   // typen in de editor: events blijven in het paneel (zie shell.root)
    e.stopImmediatePropagation();
    if(e.code==='Delete'&&S.selected)remove(S.selected);
    else if(e.code==='KeyW'&&e.altKey)setTool('translate');
    else if(e.code==='KeyT')setTool('translate');else if(e.code==='KeyY')setTool('rotate');else if(e.code==='KeyU')setTool('scale');
    else if(e.code==='KeyF'&&S.selected)focus(S.selected);
    else if(e.code==='KeyD'&&e.ctrlKey&&S.selected){e.preventDefault();duplicate(S.selected);}
  };

  function loop(now){
    rafId=requestAnimationFrame(loop);const dt=Math.min(.1,(now-last)/1000||0);last=now;
    fly.update(dt);
    syncGizmo();
    S.fps.push(1/Math.max(dt,1e-3));if(S.fps.length>200)S.fps.shift();
    if(S.tab==='profiler'&&Math.floor(now/500)!==S._pt){S._pt=Math.floor(now/500);renderBottom();}
  }
  function enable(){
    if(S.enabled)return true;S.enabled=true;
    S.shell=mountShell();
    for(const t of ['keydown','keyup'])S.shell.root.addEventListener(t,e=>e.stopPropagation());   // typen in een paneel mag het spel niet bereiken
    S.gizmo=new TransformControls(camera,renderer.domElement);S.gizmo.setSize(.9);scene.add(S.gizmo);
    S.gizmo.addEventListener('dragging-changed',e=>{S.dragging=e.value;if(!e.value&&S.selected){const o=S.gizmo.object;if(o){try{registry.updateObject(S.selected,{position:o.position.toArray(),rotation:[o.rotation.x,o.rotation.y,o.rotation.z],scale:o.scale.toArray()});}catch(x){fail(x.message);}renderRight();}}});
    S.gizmo.addEventListener('objectChange',()=>{if(S.selected&&S.tab!=='x')renderRightLive();});
    game.setInputEnabled(false);document.getElementById('hud')?.style.setProperty('visibility','hidden');
    const p=camera.position,f=new THREE.Vector3();camera.getWorldDirection(f);
    fly.enabled=true;fly.attach();fly.setFrom([p.x,Math.max(8,p.y+6),p.z],[p.x+f.x*20,p.y+6+f.y*20-6,p.z+f.z*20]);
    renderer.domElement.addEventListener('pointerdown',pd);addEventListener('pointerup',pu);
    window.addEventListener('error',onErr);window.addEventListener('unhandledrejection',onErr);
    console.error=(...a)=>{fail(a.map(String).join(' '));origErr(...a);};
    unsub=registry.on('*',()=>{syncGizmo();if(S.enabled){clearTimeout(S._t);S._t=setTimeout(renderLeft,50);}});
    last=performance.now();rafId=requestAnimationFrame(loop);
    renderToolbar();renderLeft();renderRight();renderBottom();log('editor actief — rechtermuis+WASD = vrij bewegen, klik = selecteren, F2 = speelmodus');
    return true;
  }
  function renderRightLive(){const o=S.gizmo.object;if(!o)return;const R=S.shell.right.querySelectorAll('input[type=number]');if(R.length>=9){const v=[...o.position.toArray(),...[o.rotation.x,o.rotation.y,o.rotation.z].map(deg),...o.scale.toArray()];for(let i=0;i<9;i++)R[i].value=+v[i].toFixed(3);}}
  function disable(){
    if(!S.enabled)return true;S.enabled=false;cancelAnimationFrame(rafId);unsub?.();
    S.gizmo.detach();scene.remove(S.gizmo);S.gizmo.dispose();S.gizmo=null;
    fly.enabled=false;fly.detach();renderer.domElement.removeEventListener('pointerdown',pd);removeEventListener('pointerup',pu);
    window.removeEventListener('error',onErr);window.removeEventListener('unhandledrejection',onErr);console.error=origErr;
    game.setCameraOverride(null);game.setInputEnabled(true);document.getElementById('hud')?.style.removeProperty('visibility');
    S.shell.destroy();S.shell=null;return true;
  }
  addEventListener('keydown',kd,true);
  return {enable,disable,toggle:()=>S.enabled?disable():enable(),select,setTool,log,place,focus,remove,duplicate,save,
    get enabled(){return S.enabled;},get selected(){return S.selected;},get tool(){return S.tool;},
    snapshot:()=>({enabled:S.enabled,selected:S.selected,tool:S.tool,tab:S.tab,objects:registry.objects.size,errors:S.errors.length})};
}
