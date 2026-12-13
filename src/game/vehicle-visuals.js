// Visuele stand van de beweegbare onderdelen van één voertuig: animatie (vehicle-panels.js), de stand
// uit VoertuigOpslag, en de zichtbare voorwerpen in termen van drawRange (geen visible: zie AGENTS.md).
// Draait alleen voor voertuigen dichtbij de speler/camera (main.js roept updateVehicleOverlay aan).
import * as THREE from 'three';
import {stepPanels} from './vehicle-panels.js';
import {entryVisual, placeInSlot} from './vehicle-items-view.js';

const CONTENT_TYPES=new Set(['trunk','cargo','passenger','rear']);

export class VehicleVisuals{
  constructor(vehicle,state,scene){
    this.vehicle=vehicle;this.state=state;this.scene=scene;
    this.root=new THREE.Group();this.root.name='vehicle-content';
    vehicle.group.add(this.root);
    this.items=new Map();          // uid -> {mesh, slot}
    this.draw=new Map();           // paneel-sleutel -> laatst gezette drawRange
    this.slotBoxes={};
    this.refreshBoxes();
  }
  refreshBoxes(){
    const s=this.vehicle.group.userData.parts?.spec;
    if(!s)return;
    const sill=s.sill;
    this.slotBoxes={
      trunk:{x:0,y:.32,z:s.L*.22},
      cargo:{x:0,y:.35,z:s.L*.3},
      passenger:{x:s.W*.05,y:s.belt-.12,z:s.L*.12},
      rear:{x:0,y:s.belt-.14,z:-s.L*.17},
      cabin:{x:0,y:.6,z:s.L*.2},
      shelf:{x:0,y:sill+.2,z:-s.L*.32},
    };
  }
  // stand uit de opslag direct overnemen (laden, spawnen, WD-doorslag)
  applyState(){
    const st=this.state;
    for(const [key,pane] of Object.entries(this.vehicle.group.userData.parts.panels||{})){
      const p=st.parts?.[key];
      const v=p?(p.open?1:0):0;
      pane.state={v,vel:0};
      if(pane.kind==='window'){
        if(!pane.baseY)pane.baseY=pane.pivot.position.y;
        pane.pivot.position.y=pane.baseY-(pane.drop||.4)*v;
      }else{
        const rot=(pane.pivot.userData.max||1)*v;
        // een enkel kanaal zetten: de overige kanalen blijven nul (geen Euler-cross-effecten)
        const axis=pane.pivot.userData.axis||'y';
        pane.pivot.rotation.set(axis==='x'?rot:0,axis==='y'?rot:0,axis==='z'?rot:0);
      }
      if(p&&p.glassBroken)this.glassOff(pane);
      this.setDraw(key,v>0?Infinity:0);
    }
    this.refreshItems();
  }
  glassOff(pane){
    pane.pivot.traverse(o=>{if(o.isMesh&&o.userData.glass&&o.geometry)o.geometry.setDrawRange(0,0);});
  }
  setDraw(key,count){
    const pane=this.vehicle.group.userData.parts.panels?.[key];
    if(!pane)return;
    for(const o of pane.pivot.children){if(o.isMesh&&o.geometry&&o.userData.glass===undefined&&o.name!=='inner')o.geometry.setDrawRange(0,count||0);}
  }
  /** Elke frame: animatie, glas, inhoud zichtbaarheid. `active` = voertuig dichtbij. */
  update(dt,active){
    const st=this.state;
    this.busy=stepPanels(this.vehicle.group.userData.parts,st,dt);
    for(const [key,pane] of Object.entries(this.vehicle.group.userData.parts.panels||{})){
      const p=st.parts?.[key];
      const open=p?.open||0;
      this.setDraw(key,open>0?Infinity:0);
      if(p?.glassBroken)this.glassOff(pane);
    }
    if(active)this.refreshItems();
    else if(this.items.size)this.clearItems();
    this.root.visible=active;
    return this.busy;
  }
  /** Zichtbare voorwerpen in de bakken/op de stoelen (alleen als de locatie zichtbaar en niet op slot is). */
  refreshItems(){
    const st=this.state;
    const seen=new Set();
    for(const s of Object.values(st.storage)){
      if(!CONTENT_TYPES.has(s.id)||s.parking)continue;
      for(const e of s.entries){
        seen.add(e.uid);
        if(e.hidden)continue;                       // verborgen spullen liggen niet open en bloot
        if(!this.items.has(e.uid)){
          const mesh=entryVisual(e,s.id);
          const b=this.slotBoxes[s.id]||{y:.4,z:.3,s:1};
          placeInSlot(mesh,s.id,e,this.items.size,b);
          this.root.add(mesh);
          this.items.set(e.uid,{mesh,slot:s.id,entry:e});
        }
        const rec=this.items.get(e.uid);
        rec.entry=e;
        rec.mesh.visible=true;
        // stapels: een stapel toont de eerste; qty is in de interface te lezen
      }
    }
    for(const [uid,rec] of this.items)if(!seen.has(uid)){rec.mesh.removeFromParent();this.items.delete(uid);}
  }
  clearItems(){for(const rec of this.items.values())rec.mesh.removeFromParent();this.items.clear();}
  dispose(){this.clearItems();this.root.removeFromParent();}
}
