/* Deterministische randomisatie. Wereldgeneratie mag NOOIT Math.random gebruiken: gebruik rngFor(seed,sleutel). */
export function hashString(str){
  let h=2166136261>>>0;
  for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}
  return h>>>0;
}
export function mulberry32(seed){
  let a=seed>>>0;
  return function(){
    a=(a+0x6D2B79F5)|0;
    let t=Math.imul(a^(a>>>15),1|a);
    t=(t+Math.imul(t^(t>>>7),61|t))^t;
    return((t^(t>>>14))>>>0)/4294967296;
  };
}
/** Onafhankelijke reeks per (wereldseed, sleutel), bv. rngFor(1,'kopvanzuid:tree:12'). */
export function rngFor(worldSeed,key){
  const r=mulberry32(hashString(worldSeed+'|'+key));
  const api={
    next:r,
    range:(a,b)=>a+(b-a)*r(),
    int:(a,b)=>Math.floor(a+(b-a+1)*r()),
    pick:arr=>arr[Math.floor(r()*arr.length)],
    chance:p=>r()<p
  };
  return api;
}
