import {dist2d} from '../engine/math.js';
import {ROADS_X,ROADS_Z_LAND,KADE_Z,SOUTH_Z,SOUTH2_Z,SOUTH_ROWS,BRIDGES} from '../config/world.js';
import {nodeKey,inWater,segmentClear} from './geometry.js';

/* Verkeersgraaf: knooppunten, buren, dichtstbijzijnde knoop en kortste pad. */
export const nodes=new Map();        // "x,z" -> {x,z,neighbors:[key]}
export const nodeList=[];
export function buildGraph(){
  const xs=[...ROADS_X],zs=[...ROADS_Z_LAND,KADE_Z,240,SOUTH_Z,SOUTH2_Z,...SOUTH_ROWS];
  let list=[];
  for(const x of xs)for(const z of zs){
    if(z===240&&!BRIDGES.includes(x))continue;
    if(inWater(x,z))continue;
    list.push({x,z});
  }
  // buitenste lus rond de stad (zodat het verkeer nooit vastloopt aan de rand)
  for(const x of xs){list.push({x,z:-300});}
  list.push({x:-300,z:-300},{x:300,z:-300},{x:-300,z:550},{x:300,z:550});
  for(const z of zs)if(!inWater(-300,z)&&!inWater(300,z)){}
  const seen=new Set();
  for(const n of list){
    const k=nodeKey(n.x,n.z);if(seen.has(k))continue;seen.add(k);
    const node={x:n.x,z:n.z,neighbors:[]};nodes.set(k,node);nodeList.push(node);
  }
  const link=(a,b)=>{
    if(!a||!b)return;
    if(!segmentClear(a.x,a.z,b.x,b.z))return;
    if(!a.neighbors.includes(nodeKey(b.x,b.z)))a.neighbors.push(nodeKey(b.x,b.z));
    if(!b.neighbors.includes(nodeKey(a.x,a.z)))b.neighbors.push(nodeKey(a.x,a.z));
  };
  for(const x of xs){
    for(let i=0;i<zs.length-1;i++){
      link(nodes.get(nodeKey(x,zs[i])),nodes.get(nodeKey(x,zs[i+1])));
    }
    // noordelijke lus
    link(nodes.get(nodeKey(x,-240)),nodes.get(nodeKey(x,-300)));
  }
  for(const z of zs){
    if(z===240)continue;
    for(let i=0;i<xs.length-1;i++){
      link(nodes.get(nodeKey(xs[i],z)),nodes.get(nodeKey(xs[i+1],z)));
    }
  }
  link(nodes.get(nodeKey(-240,-300)),nodes.get(nodeKey(-160,-300)));
  for(let i=0;i<xs.length-1;i++)link(nodes.get(nodeKey(xs[i],-300)),nodes.get(nodeKey(xs[i+1],-300)));
  link(nodes.get(nodeKey(-300,-300)),nodes.get(nodeKey(-240,-300)));
  link(nodes.get(nodeKey(240,-300)),nodes.get(nodeKey(300,-300)));
  link(nodes.get(nodeKey(-300,550)),nodes.get(nodeKey(-240,550)));
  link(nodes.get(nodeKey(240,550)),nodes.get(nodeKey(300,550)));
  for(const x of [-300,300]){
    for(let i=0;i<zs.length-1;i++)link(nodes.get(nodeKey(x,zs[i])),nodes.get(nodeKey(x,zs[i+1])));
    link(nodes.get(nodeKey(x,-240)),nodes.get(nodeKey(x,-300)));
  }
  // verwijder geïsoleerde knooppunten
  for(let i=nodeList.length-1;i>=0;i--){
    if(nodeList[i].neighbors.length===0)nodeList.splice(i,1);
  }
}
export function nearestNode(x,z,notKey){
  let best=null,bd=1e9;
  for(const n of nodeList){
    if(notKey&&nodeKey(n.x,n.z)===notKey)continue;
    const d=dist2d(x,z,n.x,n.z);if(d<bd){bd=d;best=n;}
  }
  return best;
}
export function findPath(startKey,endKey){
  if(startKey===endKey)return[startKey];
  const prev=new Map([[startKey,null]]),q=[startKey];
  while(q.length){
    const cur=q.shift();if(cur===endKey)break;
    const node=nodes.get(cur);if(!node)continue;
    for(const nb of node.neighbors)if(!prev.has(nb)){prev.set(nb,cur);q.push(nb);}
  }
  if(!prev.has(endKey))return null;
  const path=[];let cur=endKey;
  while(cur){path.unshift(cur);cur=prev.get(cur);}
  return path;
}

