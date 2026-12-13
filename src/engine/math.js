/* Pure wiskundehelpers (geen DOM/three). Gedeeld door alle modules. */
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const lerp=(a,b,t)=>a+(b-a)*t;
export const rand=(a=1,b)=> b===undefined ? Math.random()*a : a+Math.random()*(b-a);
export const randInt=(a,b)=>Math.floor(rand(a,b+1));
export const choice=arr=>arr[Math.floor(Math.random()*arr.length)];
export const dist2d=(ax,az,bx,bz)=>Math.hypot(ax-bx,az-bz);
export function angleDiff(a,b){let d=(b-a)%(Math.PI*2);if(d>Math.PI)d-=Math.PI*2;if(d<-Math.PI)d+=Math.PI*2;return d;}
export function angleLerp(a,b,t){return a+angleDiff(a,b)*clamp(t,0,1);}
export function smoothstep(a,b,x){const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);}
