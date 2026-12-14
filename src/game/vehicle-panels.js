// Animaties van de bewegende voertuigonderdelen (deuren, motorkap, kofferklep, ramen, interieurvakken).
// Puur t.o.v. het scene-object: krijgt `parts` (van vehicles.js) en de standtabel (vehicle-state.js),
// en werkt alleen de rotatie/hoogte van de scharniergroepen bij. Physics en besturing komen er nooit aan.
//
// Stand per paneel: p.open (0..1), p.target (0|1), p.progress (voor de UI). De deur opent met een
// gedempte animatie; de zijruit zakt in de deur (y) en een deur met gebroken ruit heeft geen glas meer.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
// deursnelheid: buiten ~.45 s voor een halve slag; de motorkap iets sneller, de klep met gasdemper
const SPEED = {door: 2.4, hood: 3.2, trunk: 2.0, window: 3.4, compartment: 3.0};
const CLOSE_SPEED = 1.5;      // dicht = gemiddeld sneller dan open (valt in het slot)

export function stepPanels(parts, state, dt) {
  if (!parts?.panels || !state) return false;
  let busy = false;
  for (const [key, pane] of Object.entries(parts.panels)) {
    const p = state.parts?.[key];
    const st = pane.state;
    if (!st) { pane.state = {v: 0, vel: 0}; }
    const now = pane.state;
    const target = p ? (p.target ?? (p.open ? 1 : 0)) : now.v > .5 ? 1 : 0;
    // ruit: glas weg na breuk
    if (p?.glassBroken && pane.glassMeshVisible !== false) {
      pane.pivot.traverse(o => { if (o.isMesh && o.userData.glass) o.visible = false; });
      pane.glassMeshVisible = false;
    }
    const speed = (target > now.v ? SPEED[pane.kind] || 2.4 : (CLOSE_SPEED + (SPEED[pane.kind] || 2.4) - 2.4));
    const step = speed * dt;
    if (now.v < target) now.v = Math.min(target, now.v + step);
    else if (now.v > target) now.v = Math.max(target, now.v - step);
    if (now.v !== target) busy = true;
    if (pane.kind === 'window') {
      // ruit zakt in de deur
      pane.pivot.position.y = pane.baseY - (pane.drop || .4) * ease(now.v);
    } else {
      const max = pane.pivot.userData.max || 1;
      // een deur hangt scheef als het scharnier beschadigd is
      const sag = p && p.damage >= 85 && pane.kind === 'door' ? .06 : 0;
      pane.pivot.rotation[pane.pivot.userData.axis] = (max * ease(now.v)) + sag * ease(now.v);
    }
    // p.open is de stand; p.target de intentie. Een animatie overwrijft nooit de intentie.
  }
  return busy;
}
// direkt naar de opgeslagen stand (na laden/spawnen): geen animatie
export function snapPanels(parts, state) {
  if (!parts?.panels || !state) return;
  for (const [key, pane] of Object.entries(parts.panels)) {
    const p = state.parts?.[key];
    const v = p ? (p.open ? 1 : 0) : 0;
    pane.state = {v, vel: 0};
    if (!pane.baseY) pane.baseY = pane.pivot.position.y;
    if (pane.kind === 'window') {
      pane.pivot.position.y = pane.baseY - (pane.drop || .4) * v;
      if (p?.glassBroken) pane.pivot.traverse(o => { if (o.isMesh && o.userData.glass) o.visible = false; });
    } else if (v) {
      pane.pivot.rotation[pane.pivot.userData.axis] = (pane.pivot.userData.max || 1) * v;
    }
  }
}
// Plaats ruimte voor een open deur? Wordt door main.js met de wereldcolliders/andere auto's gevuld.
export function doorClearance(vehicle, key, pane, check) {
  if (!pane || pane.kind !== 'door') return {ok: true};
  // het uiteinde van de deur zwenkt naar buiten; drie monsters langs de rand
  const out = [];
  const dir = Math.sign(pane.pivot.position.x) || 1;
  const max = pane.pivot.userData.max || 1;
  const halfLen = .45;
  for (const f of [.35, .7, 1]) {
    const a = max * f;
    const x = pane.pivot.position.x + dir * Math.sin(a) * halfLen * 2;
    const z = pane.pivot.position.z - Math.cos(a) * halfLen * 2;
    out.push({x, z});
  }
  for (const pt of out) if (check(pt.x, pt.z)) return {ok: false, point: pt};
  return {ok: true};
}
export function panelPercent(state, key) {
  const p = state?.parts?.[key];
  if (!p) return 0;
  return clamp(Math.round((p.open || 0) * 100), 0, 100);
}
