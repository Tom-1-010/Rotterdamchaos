/* Wereld-chunks: vast raster in het x/z-vlak. Pure logica (geen three), testbaar in Node. */
export const DEFAULT_CHUNK_SIZE=128;
export const chunkCoord=(v,size=DEFAULT_CHUNK_SIZE)=>Math.floor(v/size);
export const chunkKey=(x,z,size=DEFAULT_CHUNK_SIZE)=>`${chunkCoord(x,size)},${chunkCoord(z,size)}`;
export function parseChunkKey(key){const [cx,cz]=key.split(',').map(Number);return {cx,cz};}
export function chunkBounds(key,size=DEFAULT_CHUNK_SIZE){const {cx,cz}=parseChunkKey(key);return {x1:cx*size,z1:cz*size,x2:(cx+1)*size,z2:(cz+1)*size};}
export function chunksInRadius(x,z,radius,size=DEFAULT_CHUNK_SIZE){
  const out=[],x0=chunkCoord(x-radius,size),x1=chunkCoord(x+radius,size),z0=chunkCoord(z-radius,size),z1=chunkCoord(z+radius,size);
  for(let cx=x0;cx<=x1;cx++)for(let cz=z0;cz<=z1;cz++){
    const b=chunkBounds(cx+','+cz,size);
    const dx=Math.max(b.x1-x,0,x-b.x2),dz=Math.max(b.z1-z,0,z-b.z2);
    if(dx*dx+dz*dz<=radius*radius)out.push(cx+','+cz);
  }
  return out;
}
/** Bepaalt per update welke chunks geladen/ontladen moeten worden. Hysterese: ontladen pas voorbij unloadRadius. */
export class ChunkStreamer{
  constructor({size=DEFAULT_CHUNK_SIZE,loadRadius=300,unloadRadius=380}={}){
    this.size=size;this.loadRadius=loadRadius;this.unloadRadius=Math.max(unloadRadius,loadRadius+size*.25);this.loaded=new Set();
  }
  setRadii(loadRadius,unloadRadius=loadRadius*1.25){this.loadRadius=loadRadius;this.unloadRadius=Math.max(unloadRadius,loadRadius+this.size*.25);}
  update(x,z){
    const want=new Set(chunksInRadius(x,z,this.loadRadius,this.size)),keep=new Set(chunksInRadius(x,z,this.unloadRadius,this.size));
    const load=[],unload=[];
    for(const k of want)if(!this.loaded.has(k)){this.loaded.add(k);load.push(k);}
    for(const k of [...this.loaded])if(!keep.has(k)){this.loaded.delete(k);unload.push(k);}
    load.sort();unload.sort();return {load,unload};
  }
}
