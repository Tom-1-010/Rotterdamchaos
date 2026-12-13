/* Functionele voertuiginventaris: onafhankelijk van de spelerinventaris.
 * Capaciteit in liters, items met gewicht/volume. Puur en unit-testbaar. */
export class VehicleInventory {
  constructor({capacityL = 40, items = []} = {}) {
    if (!(capacityL > 0)) throw new Error('capaciteit moet > 0 zijn');
    this.capacityL = capacityL;
    this.items = [];
    for (const item of items) this.add(item, {silent: true});
  }
  get usedL() { return this.items.reduce((s, i) => s + i.weightL * i.quantity, 0); }
  get freeL() { return Math.max(0, this.capacityL - this.usedL); }
  list() { return this.items.map(i => ({...i})); }
  find(id) { return this.items.find(i => i.id === id) || null; }
  canAdd(item, qty = 1) { return this.usedL + (item.weightL || 0) * qty <= this.capacityL + 1e-6; }
  add(item, {qty = 1, silent = false} = {}) {
    if (!item?.id || !(qty > 0)) throw new Error('ongeldig item');
    const weightL = Math.max(0, Number(item.weightL) || 0);
    if (!this.canAdd({weightL}, qty)) {
      if (silent) return false;
      throw new Error(`kofferbak vol: ${item.name || item.id} past niet (${this.freeL.toFixed(1)} L vrij)`);
    }
    const existing = this.find(item.id);
    if (existing) existing.quantity += qty;
    else this.items.push({id: item.id, name: item.name || item.id, weightL, quantity: qty, category: item.category || 'overig'});
    return true;
  }
  remove(id, qty = 1) {
    const item = this.find(id);
    if (!item) return false;
    item.quantity -= qty;
    if (item.quantity <= 0) this.items = this.items.filter(i => i !== item);
    return true;
  }
  clear() { this.items = []; }
  snapshot() { return {capacityL: this.capacityL, items: this.list()}; }
  restore(saved) {
    if (!saved || !Array.isArray(saved.items)) return;
    this.clear();
    if (saved.capacityL) this.capacityL = saved.capacityL;
    for (const item of saved.items) this.add(item, {qty: item.quantity || 1, silent: true});
  }
}

const COMMON = [
  {id: 'warning_triangle', name: 'Gevarendriehoek', weightL: 0, category: 'veiligheid'},
  {id: 'first_aid', name: 'EHBO-kit', weightL: 2, category: 'veiligheid'},
  {id: 'registration', name: 'Kentekenbewijs', weightL: 0, category: 'papieren'},
  {id: 'spare_wheel', name: 'Reservewiel', weightL: 0, category: 'gereedschap'},
];
const EXTRA = {
  estate: [{id: 'tow_bar', name: 'Afneembare trekhaak', weightL: 12, category: 'gereedschap'}],
  suv: [{id: 'roof_box', name: 'Dakkoffer', weightL: 0, category: 'bagage'}],
  compact: [{id: 'shopping_bags', name: 'Boodschappentassen', weightL: 8, category: 'bagage'}],
  van: [{id: 'toolbox', name: 'Gereedschapskist', weightL: 18, category: 'gereedschap'}, {id: 'cargo_straps', name: 'Spanbanden', weightL: 3, category: 'lading'}],
  sedan: [{id: 'laptop_bag', name: 'Laptoptas', weightL: 4, category: 'bagage'}],
};

/** Standaardinhoud per model; commercieel krijgt gereedschap, personenauto's veiligheidsSet. */
export function defaultVehicleItems(def) {
  const items = COMMON.map(i => ({...i}));
  for (const extra of EXTRA[def.style] || []) items.push({...extra});
  if (def.commercial) items.push({id: 'pallet_trolley', name: 'Pallettruck', weightL: 25, category: 'lading'});
  return items;
}
