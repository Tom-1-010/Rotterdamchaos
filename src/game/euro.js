/* Euro-coupures en -munten (pure data + logica, geen three/DOM → testbaar in Node).
   Afmetingen zijn de officiële fysieke maten (m); kleuren zijn spelbenaderingen.
   Bedragen intern in eurocenten (gehele getallen), zoals src/game/money.js. */

export const NOTES = [
  {id:'note500', cents:50000, w:.160, h:.082, color:'#a5599b', accent:'#d9a4d2'},
  {id:'note200', cents:20000, w:.153, h:.082, color:'#c9a24a', accent:'#ecd48c'},
  {id:'note100', cents:10000, w:.147, h:.082, color:'#5a9a52', accent:'#a5d49c'},
  {id:'note50',  cents:5000,  w:.140, h:.077, color:'#d98a3a', accent:'#f2c48a'},
  {id:'note20',  cents:2000,  w:.133, h:.072, color:'#4a86c8', accent:'#9cc4ec'},
  {id:'note10',  cents:1000,  w:.127, h:.067, color:'#d4605a', accent:'#f0a8a3'},
  {id:'note5',   cents:500,   w:.120, h:.062, color:'#8c9694', accent:'#c9d0cf'},
];

/** d = diameter, t = dikte (m). `ring` = buitenring (tweekleurig: 1 en 2 euro). */
export const COINS = [
  {id:'coin200', cents:200, d:.02575, t:.0022,  color:'#c9ccd0', ring:'#d4a843'},
  {id:'coin100', cents:100, d:.02325, t:.00233, color:'#d4a843', ring:'#c9ccd0'},
  {id:'coin50',  cents:50,  d:.02425, t:.00238, color:'#d9b660'},
  {id:'coin20',  cents:20,  d:.02225, t:.00214, color:'#d9b660'},
  {id:'coin10',  cents:10,  d:.01975, t:.00193, color:'#d9b660'},
  {id:'coin5',   cents:5,   d:.02125, t:.00167, color:'#b8703f'},
  {id:'coin2',   cents:2,   d:.01875, t:.00167, color:'#b8703f'},
  {id:'coin1',   cents:1,   d:.01625, t:.00167, color:'#b8703f'},
];

export const DENOMINATIONS = [...NOTES, ...COINS].sort((a, b) => b.cents - a.cents);
export const denomById = (id) => DENOMINATIONS.find((d) => d.id === id) || null;
export const isNote = (d) => d.id.startsWith('note');

/** Label van een coupure: "€20" of "20 cent". */
export function denomLabel(d) {
  return d.cents >= 100 ? '€' + d.cents / 100 : d.cents + ' cent';
}

/** Verdeelt een bedrag (euro) gulzig in coupures. Geeft [{denom, count}] van groot naar klein;
    som is altijd exact gelijk aan het bedrag (op centen afgerond). Negatief/ongeldig → []. */
export function breakdown(amount) {
  let c = Math.round(Number(amount) * 100);
  if (!Number.isFinite(c) || c <= 0) return [];
  const out = [];
  for (const d of DENOMINATIONS) {
    const n = Math.floor(c / d.cents);
    if (n > 0) { out.push({denom: d, count: n}); c -= n * d.cents; }
  }
  return out;
}

export const breakdownTotal = (parts) => parts.reduce((s, p) => s + p.denom.cents * p.count, 0) / 100;

/** Beperkt het aantal te tekenen stukken (prestaties) zonder het bedrag te veranderen:
    teveel stukken van één soort worden getoond als `shown` (de rest is "stapel"). */
export function visiblePieces(parts, maxPieces = 24) {
  const out = [];
  let left = maxPieces;
  for (const p of parts) {
    if (left <= 0) break;
    const shown = Math.min(p.count, left);
    out.push({denom: p.denom, count: p.count, shown});
    left -= shown;
  }
  return out;
}
