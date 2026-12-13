// Kies de voertuig-/onderdeel waar een contextuele actie over gaat. Lokaal frame van de wagen:
// +x = rechts, +z = neus (de modellen staan zo; yaw draait (0,0,1) naar (sin,cos)).
// dx,dz = speler − wagen. lx>0: speler rechts, lz>0: speler voor de neus.
// Let op: de tekenwissels zijn met de echte spelwereld gecontroleerd (links de wereld-as, rechts het
// teken in het lokale frame); wijzig ze niet zonder de e2e-test (test/e2e/vehicles.mjs) te draaien.
export function vehicleMenuTarget({player, vehicles, camera}) {
  const pp = player.group.position;
  let best = null;
  for (const v of vehicles) {
    if (v.wrecked && v !== player.vehicle) continue;
    const dx = pp.x - v.group.position.x, dz = pp.z - v.group.position.z;
    if (dx * dx + dz * dz > 9 * 9) continue;
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    const lx = -(dx * c - dz * s);
    const lz = dx * s + dz * c;
    const side = lx >= 0 ? 'L' : 'R';
    const lateral = Math.abs(lx);
    let part = 'body';
    if (lateral > v.wid / 2 + .4 && Math.abs(lz) < v.len / 2 + .3) part = (lz < 0 ? 'doorR' : 'doorF') + side;
    else if (lz > v.len / 2 + .2) part = 'trunk';
    else if (lz < -v.len / 2 - .2) part = 'hood';
    const dist = Math.hypot(dx, dz);
    const score = part.startsWith('door') ? lateral - v.wid / 2 : dist;
    if (!best || score < best.score) best = {v, part, dist, score};
  }
  if (best) delete best.score;
  void camera;
  return best;
}
