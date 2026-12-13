import {services} from '../world/storefronts.js';

// Bounded local search around buildings. Ordinary roaming stays on the street graph.
export function route(start,end,blocked){
  const queue=[{x:start.x,z:start.z,cost:0}],seen=new Set();
  for(let i=0;i<180&&queue.length;i++){
    const p=queue.pop();
    if(Math.hypot(p.x-end.x,p.z-end.z)<1.55){
      const path=[end];
      for(let q=p;q.prev;q=q.prev)path.push(q);
      return path;
    }
    for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const x=p.x+dx,z=p.z+dz,key=Math.round(x)*100000+Math.round(z);
      if(seen.has(key)||blocked(x,z)||blocked(x-dx*.5,z-dz*.5))continue;
      seen.add(key);
      const cost=p.cost+1,rank=cost+1.4*Math.hypot(end.x-x,end.z-z);
      let j=queue.length;
      while(j && queue[j-1].rank<rank)j--;
      queue.splice(j,0,{x,z,prev:p,cost,rank});
    }
  }
}

export function destination(p,blocked,distant=false){
  const l=p.life,pos=p.group.position,m=l.mode;
  const slot=Number(m==='drink');
  if(m==='walk'||m==='panic')return null;
  if(m==='watch'||m==='call'){
    const v=l.notice.victim.group.position;
    p.group.rotation.y=p.yaw=Math.atan2(v.x-pos.x,v.z-pos.z);
    return pos;
  }
  if(!['eat','drink','seek','help'].includes(m)||!l.mobility)return pos;
  if((m==='eat'||m==='drink')&&l.bag.get(slot))return pos;
  if(l.goal&&m!=='help'&&!services.has(l.goal))l.goal=null;
  if(distant&&!l.goal&&m!=='help'){
    // Outside the detailed area keep roaming, acquiring supplies only at a passing door.
    if(l.scanAt>l.elapsedClock)return m==='seek'?pos:null;
    l.scanAt=l.elapsedClock+1.5;
    for(const s of services){
      if(s.medical!==(m==='seek')||m==='eat'&&!s.food||m==='drink'&&!s.drink)continue;
      if(Math.abs(s.y-pos.y)<3&&Math.hypot(s.x-pos.x,s.z-pos.z)<2){
        if(m==='seek')l.aid=30;
        else l.bag.slots[slot].quantity++;
        return pos;
      }
    }
    return m==='seek'?pos:null;
  }
  if(!l.goal){
    if(l.retry>l.elapsedClock)return m==='seek'||m==='help'?pos:null;
    l.retry=l.elapsedClock+4;
    if(m==='help')l.goal=l.notice.victim.group.position;
    else{
      let best=70;
      for(const s of services){
        if(s===l.failed||s.medical!==(m==='seek')||m==='eat'&&!s.food||m==='drink'&&!s.drink)continue;
        const d=Math.hypot(s.x-pos.x,s.z-pos.z);
        if(d<best&&Math.abs(s.y-pos.y)<4){l.goal=s;best=d;}
      }
      l.failed=null;
    }
    if(!l.goal)return m==='seek'||m==='help'?pos:null;
    l.path=route(pos,l.goal,blocked);
    l.deadline=l.elapsedClock+6;
    if(!l.path){l.failed=l.goal;l.goal=null;return pos;}
  }
  if(Math.hypot(l.goal.x-pos.x,l.goal.z-pos.z)<1.65){
    if(m==='help'){
      const patient=l.notice.victim.life;
      if(!patient.dead){patient.aid=30;patient.eta=0;}
    }else if(m==='seek')l.aid=30;
    else l.bag.slots[slot].quantity++;
    return pos;
  }
  if(l.deadline<l.elapsedClock){l.failed=l.goal;l.goal=null;return pos;}
  const next=l.path.at(-1);
  if(l.path.length>1&&Math.hypot(next.x-pos.x,next.z-pos.z)<.55){
    l.path.pop();l.deadline=l.elapsedClock+6;
  }
  return l.path.at(-1);
}
