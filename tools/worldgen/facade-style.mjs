/* Gevelstijl per pand (puur, getest in test/unit/facade-style.test.js).
   Invoer: bouwjaar, hoogte, aantal bouwlagen, gemeten gevelkleur en glasaandeel (uit het 3D Rotterdam-fotomodel).
   Uitvoer: stijlnummer + maten die de gevelshader (src/world/facades.js) gebruikt. Alles deterministisch via `seed`. */

// stijlnummers (moeten gelijk blijven aan FACADE_STYLES in src/world/facades.js)
export const STYLE = {HISTORIC: 0, WEDEROPBOUW: 1, POSTWAR: 2, MODERN: 3, CURTAIN: 4, LOW: 5};
export const STYLE_NAMES = ['historisch', 'wederopbouw', 'naoorlogs', 'modern', 'vliesgevel', 'laagbouw'];

export function hash01(str, salt = 0) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const lum = c => .2126 * c[0] + .7152 * c[1] + .0722 * c[2];

/** Kies stijl en maten. `glass` 0..1 = aandeel donkere/blauwe glasachtige monsters op de gevel. */
export function chooseStyle({year = 1970, height = 12, floors = null, color = [.55, .5, .45], glass = .3, roofSlanted = false, id = ''}) {
  const r = hash01(id, 7), h = Math.max(3, height);
  let style;
  if (h < 5.5) style = STYLE.LOW;
  else if ((glass > .62 && h > 14) || (year >= 1985 && h > 45 && glass > .4) || (year >= 1995 && glass > .55)) style = STYLE.CURTAIN;
  else if (year < 1940) style = STYLE.HISTORIC;
  else if (year < 1972) style = STYLE.WEDEROPBOUW;
  else if (year < 1995) style = STYLE.POSTWAR;
  else style = STYLE.MODERN;
  // verdiepingshoogte: uit bouwlagen als die bekend en plausibel is, anders per stijl
  const base = [3.3, 3.05, 2.85, 3.15, 3.7, 3.6][style];
  let floorH = base;
  if (floors && floors > 0) { const f = h / floors; if (f > 2.5 && f < 4.6) floorH = f; }
  else if (style !== STYLE.LOW) { const n = Math.max(1, Math.round(h / base)); floorH = h / n; }
  // traveebreedte en raamverhouding
  const bay = [2.4 + r * .5, 1.8 + r * 1.4, 2.2 + r * .8, 1.6 + r * 1.6, 1.5 + r * .3, 3.2][style];
  const winW = [.48, .82, .55, .7 + r * .2, .94, .7][style] + (style === STYLE.HISTORIC ? r * .1 : 0);
  const winH = [.62, .5 + r * .1, .48, .62 + r * .15, .9, .45][style];
  const ribbon = style === STYLE.WEDEROPBOUW ? r > .45 : style === STYLE.CURTAIN;
  // plint: hoger bij historische winkelpanden en kantoren
  const plinth = style === STYLE.LOW ? h : Math.min(h * .45, [4.2, 3.8, 3.2, 4.5, 5.2][style]);
  // gevelmateriaal: 0 baksteen, 1 beton/steen, 2 glas/metaal, 3 stucwerk
  const L = lum(color);
  const warm = color[0] - color[2];
  let material = 1;
  if (style === STYLE.CURTAIN) material = 2;
  else if ((style === STYLE.HISTORIC || style === STYLE.POSTWAR) && warm > .035) material = 0;
  else if (style === STYLE.WEDEROPBOUW && warm > .06) material = 0;
  else if (L > .55 && warm < .05) material = 3;
  return {style, floorH: +floorH.toFixed(3), bay: +bay.toFixed(3), winW: +winW.toFixed(3), winH: +winH.toFixed(3), ribbon, plinth: +plinth.toFixed(2), material, roofSlanted};
}

/** Robuuste gevelkleur uit fotomonsters (sRGB 0..1): ramen (donker) en schaduw eruit, licht genormaliseerd. */
export function robustColor(samples, fallback = [.56, .5, .44]) {
  if (!samples.length) return {color: fallback, glass: .3};
  const L = samples.map(lum);
  const dark = samples.filter((c, i) => L[i] < .17 || (c[2] > c[0] + .04 && L[i] < .32)).length / samples.length;
  const sorted = samples.map((c, i) => [L[i], c]).sort((a, b) => a[0] - b[0]);
  const lo = Math.floor(sorted.length * .45), hi = Math.max(lo + 1, Math.floor(sorted.length * .9));
  const pick = sorted.slice(lo, hi).map(s => s[1]);
  const avg = [0, 1, 2].map(k => pick.reduce((s, c) => s + c[k], 0) / pick.length);
  // ingebakken schaduw/belichting compenseren: helderheid naar een realistisch albedobereik
  const l = lum(avg) || .01, target = Math.min(.78, Math.max(.3, l * 1.25));
  let col = avg.map(v => v * target / l);
  // verzadiging begrenzen (fotomodellen zijn soms erg oranje/blauw)
  const g = lum(col); col = col.map(v => g + (v - g) * .85);
  return {color: col.map(v => +Math.min(1, Math.max(0, v)).toFixed(3)), glass: +dark.toFixed(3)};
}

// Landmarks die (tot fase C) het fotomodel houden: BAG-pand-id's, gecontroleerd op bouwjaar en hoogte
export const KEEP_PHOTO = {
  '0599100100007493': 'Markthal (2014)', '0599100000701291': 'Kubuswoningen (1984)', '0599100000642847': 'Blaaktoren/Potlood (1984)',
  '0599100100007430': 'Rotterdam Centraal (2014)', '0599100000701897': 'Stadhuis (1920)', '0599100000767596': 'Postkantoor Coolsingel (1915)',
  '0599100000690521': 'Witte Huis (1897)', '0599100000702379': 'Laurenskerk', '0599100000642881': 'Hotel New York (1901)',
  '0599100000661084': 'Euromast (1960)',
};
