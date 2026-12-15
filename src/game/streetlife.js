// Planning van anonieme stadsbewoners (geen three/DOM). De simulatie in main.js kiest hiermee
// welke openbare plekken rond de speler bezet worden; de levensbehoeften, het letsel en de
// interacties van elke bewoner blijven in src/game/life.js en src/game/errands.js.

// Hoeveel extra bewoners er tegelijk op terrassen, haltes, bankjes en stoepen zitten,
// passend bij het prestatiesprofiel en het uur van de dag (0-24).
export function desiredAmbient(pedLimit, hour = 12) {
  const limit = Number.isFinite(pedLimit) ? pedLimit : 36;
  const base = Math.max(4, Math.min(16, Math.round(limit * .32)));
  const h = ((hour % 24) + 24) % 24;
  const factor = h >= 7 && h < 23 ? 1 : .6;
  return Math.max(2, Math.min(16, Math.round(base * factor)));
}

// Gewicht per soort plek en uur: terrassen en winkels zijn 's nachts grotendeels dicht,
// tramhaltes en straathoeken blijven (op kleinere schaal) bezet.
export function placeWeight(place, hour = 12) {
  const h = ((hour % 24) + 24) % 24;
  switch (place?.kind) {
    case 'terrace': return h >= 7 && h < 23 ? (h >= 17 ? 1.25 : h >= 11 && h < 15 ? 1.15 : 1) : .18;
    case 'shop': return h >= 8 && h < 21 ? 1 : .15;
    case 'tram': return h >= 5 && h < 24 ? 1.1 : .35;
    case 'bench': return h >= 8 && h < 22 ? 1 : .2;
    case 'corner': return h >= 6 && h < 24 ? .8 : .35;
    default: return 0;
  }
}

// Kiest maximaal `count` vrije, levende plekken binnen `radius` rond (x,z). Bezette plekken
// (takenBy), al gekozen ids (occupied) en plekken dichter dan minDistance blijven vrij.
export function chooseAmbientSpots(places, {x, z, radius = 95, count = 0, hour = 12, minDistance = 0, occupied = null, random = Math.random} = {}) {
  if (!(count > 0) || !places?.length) return [];
  const r2 = radius * radius, min2 = minDistance * minDistance;
  const candidates = [];
  for (const p of places) {
    if (!p || p.alive === false || p.takenBy || (occupied && occupied.has(p.id))) continue;
    const dx = p.x - x, dz = p.z - z, d2 = dx * dx + dz * dz;
    if (d2 > r2 || d2 < min2) continue;
    const weight = placeWeight(p, hour);
    if (weight <= 0) continue;
    candidates.push({p, rank: random() * weight / (3 + Math.sqrt(d2))});
  }
  candidates.sort((a, b) => b.rank - a.rank);
  return candidates.slice(0, count).map(c => c.p);
}
