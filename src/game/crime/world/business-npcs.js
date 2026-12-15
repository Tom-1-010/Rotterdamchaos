/* Fysieke contacten en medewerkers in de wereld/interieurs. Gebruikt de
   bestaande ped- en animatie-infrastructuur via callbacks uit main.js. */

export function createBusinessNpcManager({crime, world, spawnPed, peds, anchors, onRemovePed}) {
  const contactPeds = new Map();
  let interiorPeds = [];

  function anchorPed(ped, x, z, y, yaw, extra = {}) {
    ped.crimeAnchor = {x, z, y, yaw};
    ped.crimeAnchored = true;
    ped.talkCool = 9999;
    ped.state = 'walk';
    if (ped.group?.position) ped.group.position.set(x, (y ?? 0) + .116, z);
    if (ped.group) ped.group.rotation.y = yaw;
    ped.yaw = yaw;
    Object.assign(ped, extra);
    return ped;
  }

  function ensureContacts() {
    const defs = [
      {contactId: 'sanne', anchorKey: 'start', offset: 0, role: 'contact'},
      {contactId: 'ome_henk', anchorKey: 'garage', offset: 0, role: 'contact'},
      {contactId: 'welcome', anchorKey: 'start', offset: 2.1, role: 'customer'},
    ];
    for (const d of defs) {
      const existing = peds.find(p => !p.retired && p.crimeContactId === d.contactId);
      if (existing) { contactPeds.set(d.contactId, existing); continue; }
      const a = anchors?.[d.anchorKey];
      if (!a) continue;
      let x = a.x, z = a.z;
      if (d.offset) {
        const yaw = a.yaw ?? 0;
        x += Math.cos(yaw) * d.offset;
        z -= Math.sin(yaw) * d.offset;
      }
      const ped = spawnPed(x, z, {});
      if (!ped) continue;
      anchorPed(ped, x, z, a.y ?? 0, a.yaw ?? 0, {
        crimeContactId: d.contactId,
        crimeRole: d.role,
        crimeCustomerName: d.contactId === 'welcome' ? 'Daan Bakker' : undefined,
      });
      if (d.contactId === 'welcome') ped.life.energy = 85;
      if (d.contactId === 'ome_henk') ped.life.energy = 55;
      contactPeds.set(d.contactId, ped);
    }
  }

  function removeInteriorPeds() {
    for (const ped of interiorPeds) {
      ped.crimeRetired = true;
      if (onRemovePed) onRemovePed(ped);
      else if (ped.group?.parent) ped.group.parent.remove(ped.group);
    }
    interiorPeds = [];
  }

  function syncInterior() {
    const bizId = crime?.insideBusiness;
    if (!bizId || !world?.active) { removeInteriorPeds(); return; }
    const staff = crime.employeeList(bizId).filter(e => e.status !== 'ziek');
    const spots = world.employeeSpots();
    // controleer of de bestaande peds nog kloppen
    const ids = new Set(staff.map(e => e.id));
    const keep = [];
    for (const ped of interiorPeds) {
      if (!ids.has(ped.crimeEmployeeId)) {
        ped.crimeRetired = true;
        if (onRemovePed) onRemovePed(ped);
        else if (ped.group?.parent) ped.group.parent.remove(ped.group);
      } else keep.push(ped);
    }
    interiorPeds = keep;
    staff.forEach((emp, i) => {
      if (interiorPeds.some(p => p.crimeEmployeeId === emp.id)) return;
      const spot = spots[i % Math.max(1, spots.length)] || {x: world.active.origin.x, z: world.active.origin.z + 2, yaw: 0};
      const ped = spawnPed(spot.x, spot.z, {});
      if (!ped) return;
      anchorPed(ped, spot.x, spot.z, 0, spot.yaw, {
        crimeEmployeeId: emp.id, crimeRole: 'employee', crimeCustomerName: emp.name,
      });
      ped.life.energy = emp.energy;
      ped.life.hunger = 100 - emp.motivation;
      if (emp.role === 'administratie' || emp.role === 'manager') {
        ped.ch.want = 'sit';
        ped.crimeSit = true;
      }
      interiorPeds.push(ped);
    });
  }

  return {
    ensureContacts, syncInterior, removeInteriorPeds,
    interiorPeds: () => [...interiorPeds],
    contactPeds,
    update() { if (crime?.insideBusiness && world?.active) syncInterior(); },
  };
}
