/* Kleine DOM-helpers. */
export const $=id=>document.getElementById(id);
export const pad=(n,l=2)=>String(Math.floor(Math.abs(n))).padStart(l,'0');
