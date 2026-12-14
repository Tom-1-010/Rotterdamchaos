// Acties van een voertuig: aan de pure regels (vehicle-state/vehicle-search) gekoppeld aan de spelwereld
// (geluid, foutmeldingen, misdaad, HUD). De visuals volgen de status (VehicleVisuals); animatie komt pas
// op gang als de speler het onderdeel zelf opent of sluit (anim=true), API/editor zet de stand direct.
import {MODE_ORDER,canSearch,startJob,searchTick,suspicionOf} from './vehicle-search.js';
import {itemDef} from './vehicle-items.js';
import {makeEntry,entrySize,entryWeight,slotUsage} from './vehicle-storage-rules.js';

const DOOR_SOUND={door:'door',hood:'hood',trunk:'trunk',glovebox:'small',consoleLid:'small'};

export class VehicleActions{
  constructor({AudioSys,ui={},player=null,time=()=>0,visibles=[],crime=()=>{},police=()=>0}){
    this.audio=AudioSys;this.ui=ui;this._player=typeof player==='function'?player:()=>player;this.time=time;this.visibles=visibles;this.crime=crime;this.police=police;
    this.jobs=new Map();      // zoekopdrachten per voertuig
    this.alarmT=0;
  }
  get player(){return this._player?.()||{pocket:[],vehicle:null,group:{position:{x:0,y:0,z:0}}};}
  say(text){this.ui.say?.(text);}
  visuals(v){return this.visibles.find(x=>x.vehicle===v)||null;}
  /** Openen/sluiten. force = met geweld (alarm, schade). Geeft {ok, reason}. */
  toggle(v,st,key,{force=false,anim=true,close=false}={}){
    const p=st.part(key);
    window.__tgDebug={st:!!st,hasIntent:typeof st.intent,key,intent:st.intent?st.intent(key):null,open:p&&p.open,target:p&&p.target};
    if(!p)return {ok:false,reason:'Dit onderdeel zit niet op deze wagen'};
    const def=st.partDef(key);
    // De intentie (p.target) is leidend: midden in de animatie is p.open nog de oude stand, terwijl de
    // speler de omgekeerde beweging al bedoelt.
    // 'close' komt van de UI (de knop die de speler koos) en is dan doorslaggevend; anders de intentie
    // de knop bepaalde de richting (close van de UI); zonder UI-hint telt de intentie
    const opening=typeof close==='boolean'?!close:st.intent(key)!==1;
    window.__closePre={intent:st.intent(key),target:p.target,open:p.open};
    let res;
    if(opening)res=st.openPart(key,{force,silent:true});
    else res=st.closePart(key);
    window.__tRes=[opening,st.intent(key),JSON.stringify(p),JSON.stringify(res)];
    if(!res.ok){this.say(res.reason);return res;}
    res.closed=!opening;
    if(this.audio?.panel)this.audio.panel[DOOR_SOUND[key]||'door']?.(opening);
    if(res.locked||force){this.alarm(v,def?.kind==='trunk'?'kofferbak':'deur');}
    const vis=this.visuals(v);
    if(vis&&anim){
      const pane=vis.vehicle.group.userData.parts.panels?.[key];
      if(pane)vis.setDraw(key,opening?Infinity:0);
    }
    if(!anim&&vis)vis.applyState();
    return res;
  }
  setLock(v,st,locked){
    const res=st.setCentralLock(locked);
    if(res.ok)this.audio?.panel?.[locked?'lock':'unlock']?.();
    else this.say(res.reason);
    return res;
  }
  alarm(v,what='deur'){
    if(v.state?.owner==='player'&&v===this.player.vehicle)return;
    this.audio?.panel?.alarm?.();
    this.say(`Het alarm gaat af! Iemand morrelt aan de ${what}.`);
    if(this.player.vehicle!==v)this.crime(v.isPolice?40:15,'diefstal poging',true);
  }
  /* ---------- voorwerpen ---------- */
  canCarry(entry){
    const used=slotUsage(this.player.pocket||[]);
    return {ok:used.volume+entrySize(entry)*(entry.qty||1)<=40&&used.weight+entryWeight(entry)*(entry.qty||1)<=24,used};
  }
  /** Plaats een draagbaar voorwerp in een locatie (naar keuze van de speler). */
  put(v,st,slotId,itemId,qty=1,opts={}){
    if(!st.slot(slotId))return {ok:false,reason:'Onbekende locatie'};
    const res=st.add(slotId,itemId,qty,opts);
    if(!res.ok)this.say(res.reason);
    return res;
  }
  /** Pak een voorwerp uit een locatie op. Grootte/gewicht hangt af van wat de manier van vervoeren toelaat. */
  pickUp(v,st,uid,qty=1,carry=false){
    const found=st.findEntry(uid);
    if(!found)return {ok:false,reason:'Niet gevonden'};
    if(carry){
      // dragen: het voorwerp blijft in de opslag tot het bij de bestemming uit de handen gaat
      const can=this.canCarry({...found.entry,qty});
      if(!can.ok){this.say('Te zwaar of te groot om te dragen. Pak het per stuk.');return can;}
      return {ok:true,entry:found.entry,slot:found.slot.id};
    }
    const res=st.take(uid,qty);
    if(!res.ok)return res;
    const pocket=this.player.pocket||(this.player.pocket=[]);
    const existing=pocket.find(e=>e.id===res.entry.id&&e.hidden===res.entry.hidden);
    if(existing)existing.qty+=res.qty;
    else pocket.push(makeEntry(res.entry.id,res.qty,{hidden:res.entry.hidden,hint:res.entry.hint,value:res.entry.value,uid:res.entry.uid}));
    return {...res,item:res.entry};
  }
  move(v,st,uid,slotId){
    const res=st.move(uid,slotId);
    if(!res.ok)this.say(res.reason);
    return res;
  }
  /** In beslag nemen (alleen als de speler het gevonden heeft of het voorwerp illegaal is). */
  seize(v,st,found){
    const out=[];
    for(const f of found||[]){
      const d=itemDef(f.entry.id);
      if(d.legal!=='illegal')continue;
      const res=st.take(f.entry.uid,f.entry.qty||1);
      if(res.ok)out.push(f.entry);
    }
    if(out.length){
      const pocket=this.player.pocket||(this.player.pocket=[]);
      for(const e of out)pocket.push(makeEntry(e.id,e.qty,{hidden:e.hidden,hint:e.hint}));
      this.say(`${out.length} in beslag genomen (bewijs).`);
    }
    return out;
  }
  /* ---------- doorzoeken ---------- */
  startSearch(v,st,mode,ctx={}){
    const check=canSearch(mode,{skill:ctx.skill??0,consent:ctx.consent??true,access:ctx.access??this.access(st),searchedLevel:st.searched?.['level']||0});
    if(!check.ok){this.say(check.reason);return check;}
    const job=startJob(mode,{skill:ctx.skill??0});
    job.vehicle=v;job.foundList=[];
    this.jobs.set(v,job);
    return {ok:true,job};
  }
  access(st){
    // grondig zoeken kan als de bakken/klep open zijn of als er een ruit gebroken is
    return !!(st.isOpen('trunk')||st.isOpen('doorFL')||st.isOpen('doorFR')||st.isOpen('trunk')||Object.values(st.parts).some(p=>p.glassBroken));
  }
  /** Elke frame: lopende zoekopdrachten laten vorderen. Geeft gebeurtenissen terug. */
  update(dt){
    const ev=[];
    for(const [v,job] of this.jobs){
      const st=v.state;
      if(!st)continue;
      const r=searchTick(job,st,dt,Math.random);
      for(const f of r.found){job.foundList.push(f);ev.push({type:'found',v,slot:f.slot,entry:f.entry,hidden:f.hidden,legal:f.legal});}
      if(r.stepDone){
        job.done=true;
        const susp=suspicionOf(job.foundList);
        if(susp.points>0&&job.mode!=='warrant')this.crime(susp.points,'contraband gevonden',false);
        ev.push({type:'done',v,mode:job.mode,found:job.foundList,suspicion:susp});
        this.jobs.delete(v);
      }
    }
    return ev;
  }
  jobFor(v){return this.jobs.get(v)||null;}
  /** Klaar? Zet de fase en het gevondene in de status (voor savegame en UI). */
  markSearched(v,job){
    if(!v.state)return;
    v.state.searched.level=Math.max(v.state.searched?.level||0,job.level||0);
    v.state.searched.lastMode=job.mode;
    v.state.searched.doneAt=this.time();
  }
}
