import {Inventory} from './inventory.js';

const clamp = x => Math.max(0, Math.min(100,x));
export const parts = ['hoofd','romp','linkerarm','rechterarm','linkerbeen','rechterbeen'];
export const severity = n => n>=55?'ernstig':n>=25?'middelzwaar':n>0?'licht':'geen';
let serial=0;
export function createLife(random=Math.random){
  const wounds=Object.fromEntries(parts.map(k=>[k,0]));
  const bag=new Inventory(['sandwich','water'].map((id,slot)=>({
    id,slot,quantity:Number(random()<.45),
    action(){
      if(!this.quantity)return;
      this.quantity--;
      const key=slot?'thirst':'hunger';
      life[key]=clamp(life[key]-65);
      life.energy=clamp(life.energy+8);
    }
  })));
  const life={id:++serial,bag,wounds,hunger:random()*70,thirst:random()*70,energy:50+random()*50,
    empathy:random(),fear:random(),blood:0,aid:0,eta:0,dead:false,shock:0,
    mode:'walk',elapsedClock:0,elapsed:0,pending:random()*.2,notice:null};
  return assess(life);
}

export function assess(l){
  const w=l.wounds;
  let max=0,total=0;
  for(const key of parts){
    total+=w[key];
    max=Math.max(max,w[key]);
  }
  l.damage=max;
  l.pain=clamp(max+.25*(total-max));
  l.health=clamp(100-total*.32-max*.28-l.blood*.75);
  l.dead ||= l.health<=0 || l.blood>=95;
  if(l.dead)l.health=0;
  l.conscious=!l.dead && w.hoofd<64 && l.health>24 && l.blood<65;
  const weak=Math.max(0,l.hunger-75,l.thirst-75,25-l.energy);
  l.mobility=!l.conscious||l.health<35||Math.max(w.linkerbeen,w.rechterbeen)>=65?0:
    Math.max(.12,1-(w.linkerbeen+w.rechterbeen)*.009-l.pain*.004-weak*.018);
  return l;
}
export function impact(l,speed,part=parts[Math.floor(Math.random()*6)]){
  if(l.dead)return;
  l.wounds[part]=clamp(l.wounds[part]+speed*3.6);
  l.blood=clamp(l.blood+speed*.45);
  l.shock=1.5;
  l.notice=null;
  l.mode="startle";l.elapsed=0;l.goal=null;l.path=null;
  assess(l);
}

export function witness(l,victim,cop=false){
  if(l.damage>=25||!l.mobility||l===victim.life)return;
  const reaction=cop?'help':l.fear>.72?'panic':l.empathy>.68?'help':l.empathy>.32?'call':'watch';
  l.goal=null;l.path=null;l.retry=0;
  l.notice={victim,reaction,left:reaction==='help'?24:6};
  l.shock=.55;
}

export function decide(l){
  if(l.dead)return 'dead';
  if(!l.conscious)return 'unconscious';
  if(l.shock>0)return 'startle';
  if(l.damage>=55||!l.mobility||l.blood>=35||l.damage>=25&&(l.aid||l.eta))return l.eta||l.aid?'rest':'seek';
  const reaction=l.notice?.reaction;
  const scores={
    walk:50,rest:l.energy<60&&l.mode==='rest'?72:80-l.energy,
    eat:l.hunger+(l.mode==='eat'?10:0),drink:l.thirst+(l.mode==='drink'?10:0),
    seek:l.aid||l.eta?0:l.pain>=25?105:l.pain,
    ...(reaction?{[reaction]:reaction==='panic'?120:reaction==='watch'?66:102}:{})
  };
  let best='walk';
  for(const k in scores)if(scores[k]>scores[best])best=k;
  return best;
}
export function advance(l,dt,effort=0){
  if(l.dead){l.mode='dead';return;}
  l.elapsedClock+=dt;
  const resting=l.mode==='rest'||!l.conscious;
  l.hunger=clamp(l.hunger+dt*(.055+.04*effort));
  l.thirst=clamp(l.thirst+dt*(.085+.08*effort));
  l.energy=clamp(l.energy+dt*((resting?2:-.025)-.1*effort-.012*Math.max(0,l.thirst-75,l.hunger-75)));
  if(l.eta>0 && (l.eta=Math.max(0,l.eta-dt))===0)l.aid=45;
  const care=l.aid>0;
  l.blood=clamp(l.blood+dt*(care?-3:l.damage>=25?(l.damage-20)*.018:-.12));
  for(const k of parts)l.wounds[k]=Math.max(0,l.wounds[k]-dt*(care?3:
    l.wounds[k]>=55?0:resting?.35:.035));
  l.aid=Math.max(0,l.aid-dt);
  l.shock=Math.max(0,l.shock-dt);
  if(l.notice && ((l.notice.left-=dt)<=0||l.notice.victim.life.damage===0))l.notice=null;
  assess(l);
  if(!l.damage&&!l.blood){l.aid=0;l.eta=0;}
  const mode=decide(l);
  if(l.mode!==mode){
    l.mode=mode;l.elapsed=0;l.goal=null;l.path=null;l.retry=0;
  }
  l.elapsed+=dt;
  const patient=mode==='seek'?l:mode==='call'?l.notice.victim.life:null;
  if(patient && !patient.dead && !patient.eta && !patient.aid && l.elapsed>=2)patient.eta=18;
  if(mode==='eat'||mode==='drink'){
    const item=l.bag.get(Number(mode==='drink'));
    if(!item)l.elapsed=0;
    else if(l.elapsed>=3){item.action();l.elapsed=0;}
  }
}

// Both vehicle directions use the leading bumper, excluding stacked road decks.
export function vehicleContact(v,position,forward){
  const origin=v.group.position;
  if(Math.abs(position.y-origin.y)>=2)return false;
  const dx=position.x-origin.x,dz=position.z-origin.z;
  const ahead=(dx*forward.x+dz*forward.z)*Math.sign(v.speed);
  const lateral=dx*forward.z-dz*forward.x;
  return ahead>-.5&&ahead<v.len/2+1.2&&Math.abs(lateral)<v.wid/2+.5;
}
