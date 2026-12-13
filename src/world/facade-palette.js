/* Standaard gevelkleuren van de procedurele geo-gebouwen (puur: gedeeld door geo-builder en streetref).
   Volgorde en rnd()-trekkingen zijn onderdeel van het deterministische wereldformaat: NIET wijzigen. */
export const BRICKS=['#8a4b3a','#7c4a3c','#9a5a45','#a06a52','#6f4637','#b0a48f','#8d8a85','#c2b9a6'];
export const TALL=['#7d8a96','#9aa6b0','#66727d','#b9c2c9'];
/** Bepaalt per feature de standaardkleur (hex) met dezelfde rnd-volgorde als de bouwer (1 trekking voor baksteen, +1 bij hoge gebouwen). */
export function defaultFacadeColors(features,rnd){
  return features.map(f=>{const base=BRICKS[Math.floor(rnd()*BRICKS.length)];return f.h>30?TALL[Math.floor(rnd()*TALL.length)]:base;});
}
