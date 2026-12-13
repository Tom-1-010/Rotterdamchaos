// Kies het dichtstbijzijnde artikel (binnen een kleine straal) voor de E-handeling.
export function nearestEntry(entries, origin, radius = 1.25) {
  let best = null, bd = radius;
  for (const e of entries || []) {
    const d = Math.hypot(e.position.x - origin.x, e.position.z - origin.z);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}
