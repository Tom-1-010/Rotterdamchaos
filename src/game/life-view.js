import * as T from 'three';
import {parts,severity,assess} from './life.js';

const mesh=(geometry,color)=>new T.Mesh(geometry,new T.MeshStandardMaterial({color}));
const sandwich=mesh(new T.SphereGeometry(.09,12,8),0xe6a348);
sandwich.scale.set(1.25,.58,1);
sandwich.add(mesh(new T.CylinderGeometry(.094,.094,.035,12),0x579334));
const water=mesh(new T.CylinderGeometry(.039,.042,.19,12),0x42bcea);
const cap=mesh(new T.CylinderGeometry(.027,.027,.035,10),0xffffff);
cap.position.y=.11;water.add(cap);
const phone=mesh(new T.BoxGeometry(.075,.145,.018),0x172233);
const props={eat:sandwich,drink:water,call:phone,seek:phone};

export function clearPose(p){
  for(const [bone,base] of p.pose||[]){
    bone.position.copy(base.position);
    bone.quaternion.copy(base.quaternion);
  }
  p.pose?.clear();
  if(p.prop)p.prop.visible=false;
}
const a=new T.Vector3(),b=new T.Vector3(),origin=new T.Vector3(),target=new T.Vector3();
const q=new T.Quaternion(),parent=new T.Quaternion();
export function express(p,camera){
  const l=p.life,ch=p.ch,m=l.mode==='walk'&&p.activity==='phone'?'call':l.mode,B=ch.bones;
  if(ch.group.position.distanceToSquared(camera)>45**2)return;
  const using=props[m]&&l.conscious&&(!['eat','drink'].includes(m)||l.bag.get(Number(m==='drink')));
  const t=l.elapsedClock+l.pending;
  const lift=.5-.5*Math.cos((l.elapsed+l.pending)*4.19);
  const limp=Math.max(l.wounds.linkerbeen,l.wounds.rechterbeen)>10;
  if(!using&&!l.pain&&!['startle','rest','help','panic'].includes(m))return;
  function save(bone){
    p.pose??=new Map();
    bone.userData.neutral??={position:bone.position.clone(),quaternion:bone.quaternion.clone()};
    const base=bone.userData.neutral;
    base.position.copy(bone.position);base.quaternion.copy(bone.quaternion);
    p.pose.set(bone,base);
  }
  if(B){
    for(const side of ['L','R']){
      const brow=B['Bip01_'+side+'InnerEyebrow'],lip=B['Bip01_'+side+'MouthCorner'];
      for(const bone of [brow,lip]){
        if(!bone)continue;
        save(bone);
        const delta=bone===brow?(m==='startle'?.009:-l.pain*.00007):
          using?-.004*lift:-l.pain*.0001;
        bone.position.add(a.set(0,delta,0).applyQuaternion(bone.parent.getWorldQuaternion(q).invert())
          .divide(bone.parent.getWorldScale(b)));
      }
    }
    const spine=B.Bip01_Spine1;
    if(spine){
      save(spine);
      spine.rotateZ(m==='help'?.45:m==='rest'?.22:m==='startle'?-.18:l.pain*.002);
      if(limp&&p.effort)spine.rotateX(.12*Math.sin(t*6));
    }
  }
  if(!using)return;
  if(p.prop?.name!==m){
    p.prop?.removeFromParent();
    p.prop=props[m].clone();p.prop.name=m;ch.group.add(p.prop);
  }
  const prop=p.prop,calling=props[m]===phone;
  prop.visible=true;
  prop.rotation.x=m==='drink'?lift*1.25:0;
  const hand=B?.Bip01_R_Hand,head=B?.Bip01_MUpperLip||B?.Bip01_Head;
  if(!hand||!head){
    prop.position.set(.17,1.1+.44*lift,.27);
    ch.armR.rotation.x=-1.1;ch.elbowR.rotation.x=-1.2*lift;
    return;
  }
  const arm=[B.Bip01_R_Forearm,B.Bip01_R_UpperArm];
  for(const bone of arm)save(bone);
  ch.group.worldToLocal(head.getWorldPosition(target));
  target.add(a.set(calling?-.13:-.13*(1-lift),calling?.05:-.38+.34*lift,calling?-.06:.29-.2*lift));
  ch.group.localToWorld(target);
  // Two-joint cyclic coordinate descent, starting from the current clip.
  for(let i=0;i<5;i++)for(const bone of arm){
    bone.getWorldPosition(origin);
    hand.getWorldPosition(a).sub(origin).normalize();
    b.copy(target).sub(origin).normalize();
    bone.parent.getWorldQuaternion(parent).invert();
    q.setFromUnitVectors(a.applyQuaternion(parent),b.applyQuaternion(parent));
    bone.quaternion.premultiply(q);
  }
  ch.group.worldToLocal(hand.getWorldPosition(prop.position));
}

export function editor(list,player){
  const panel=document.createElement('aside');
  panel.style.cssText='position:fixed;right:12px;top:12px;z-index:9999;background:#102631f5;color:white;padding:16px;border-radius:12px;font:14px/1.6 system-ui;width:270px;max-height:85vh;overflow:auto;pointer-events:auto';
  panel.innerHTML='<b>World Editor · NPC</b> <button>Sluiten (F8)</button><br><select></select><div></div>';
  panel.hidden=true;document.body.append(panel);
  const select=panel.querySelector('select'),info=panel.querySelector('div');
  let selected;
  const fields={hunger:'Honger',thirst:'Dorst',energy:'Energie',blood:'Bloedverlies',fear:'Angst',empathy:'Empathie',
    ...Object.fromEntries(parts.map(k=>[k,k]))};
  const controls=[];
  for(const [key,label] of Object.entries(fields)){
    const row=document.createElement('label');
    row.style.display='block';
    row.innerHTML=label+' <input type="range" min="0" max="100" style="width:110px;vertical-align:middle"> <output></output>';
    const input=row.querySelector('input'),out=row.querySelector('output');
    const scale=['fear','empathy'].includes(key)?100:1;
    const source=()=>parts.includes(key)?selected.wounds:selected;
    input.oninput=()=>{
      if(!selected)return;
      source()[key]=+input.value/scale;
      assess(selected);out.value=input.value;
    };
    controls.push(()=>{out.value=input.value=Math.round(source()[key]*scale);});
    panel.append(row);
  }
  const heal=document.createElement('button');
  heal.textContent='Medische behandeling';
  heal.onclick=()=>{if(selected&&!selected.dead)selected.aid=45;};
  panel.append(heal);
  function refresh(){
    if(panel.hidden)return;
    const people=list().sort((a,b)=>a.group.position.distanceToSquared(player())-b.group.position.distanceToSquared(player()));
    const id=+select.value;
    if(document.activeElement!==select){
      select.replaceChildren(...people.map(p=>new Option('#'+p.life.id+' · '+(p.ch.name||'NPC')+' · '+Math.round(p.group.position.distanceTo(player()))+' m',p.life.id)));
      if(people.some(p=>p.life.id===id))select.value=id;
    }
    selected=people.find(p=>p.life.id===+select.value)?.life;
    const l=selected;
    if(!l){info.textContent='Geen NPC';return;}
    info.textContent=[l.mode,l.goal?.name,'Gezondheid '+Math.round(l.health),'Pijn '+Math.round(l.pain),
      severity(l.damage),l.dead?'overleden':l.conscious?'bij bewustzijn':'bewusteloos',
      'Mobiliteit '+Math.round(l.mobility*100)+'%',l.eta?'112 · '+Math.ceil(l.eta)+' s':l.aid?'in behandeling':'',
      'Brood '+l.bag.slots[0].quantity+' · Water '+l.bag.slots[1].quantity].filter(Boolean).join(' · ');
    controls.forEach(f=>f());
  }
  select.onchange=refresh;
  panel.querySelector('button').onclick=()=>panel.hidden=true;
  function toggle(){panel.hidden=!panel.hidden;select.blur();refresh();}
  addEventListener('keydown',e=>{
    if(e.code==='F8'&&!e.repeat){
      e.preventDefault();toggle();
    }
    if(!panel.hidden&&panel.contains(e.target))e.stopImmediatePropagation();
  },true);
  setInterval(refresh,400);
  return toggle;
}
