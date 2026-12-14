/* Vastgoed (koopwoningen). Pure module: geen three/DOM, dus testbaar in Node.
   Koopt via de wallet (src/game/money.js); eigendom en gekozen 'thuis' gaan mee in de savegame.
   Prijzen zijn spelprijzen (missies leveren €250–€1.200 op), geen echte vastgoedprijzen. */

export const PROPERTIES = [
  {
    id: 'maastoren.studio', name: 'Rivierstudio', building: 'Maastoren', address: 'Wilhelminakade 1, 40e verdieping',
    floor: 40, price: 12500, area: 95, rooms: 2, bedrooms: 1, bathrooms: 1, ceiling: 3.0,
    view: 'Noordoost over de Maas, de Willemsbrug en het Oude Noorden',
    tagline: 'Compact wonen op 150 meter hoogte',
    features: ['Open keuken met kookeiland', 'Slaaphoek met tweepersoonsbed', 'Inloopdouche', 'Ramen van vloer tot plafond', 'Privé-liftingang'],
  },
  {
    id: 'maastoren.penthouse', name: 'Maas Penthouse', building: 'Maastoren', address: 'Wilhelminakade 1, 42e–43e verdieping',
    floor: 42, price: 65000, area: 285, rooms: 5, bedrooms: 2, bathrooms: 2, ceiling: 6.6,
    view: 'Rondom: Erasmusbrug, Maas, haven en skyline',
    tagline: 'De hoogste woning van Rotterdam-Zuid',
    features: ['Vide van 6,6 m met glazen gevel', 'Designkeuken met bar', 'Master suite met vrijstaand bad', 'Lounge met vleugel', 'Werkkamer', 'Privé-liftingang'],
  },
];

export function createPropertyStore({wallet, catalog = PROPERTIES} = {}) {
  const owned = new Set();
  let home = null;
  const listeners = new Set();
  const byId = new Map(catalog.map(p => [p.id, p]));
  const emit = (ev) => { for (const fn of listeners) fn(ev); };

  const store = {
    catalog,
    get(id) { return byId.get(id) || null; },
    owns(id) { return owned.has(id); },
    get home() { return home; },
    list() { return catalog.map(p => ({...p, owned: owned.has(p.id), home: home === p.id})); },
    /** Kopen: {ok:true} of {ok:false, reason:'onbekend'|'al-eigendom'|'saldo'} */
    buy(id) {
      const p = byId.get(id);
      if (!p) return {ok: false, reason: 'onbekend'};
      if (owned.has(id)) return {ok: false, reason: 'al-eigendom'};
      if (!wallet || !wallet.canAfford(p.price)) return {ok: false, reason: 'saldo', short: wallet ? Math.max(0, p.price - wallet.balance) : p.price};
      if (!wallet.spend(p.price, 'woning: ' + p.name)) return {ok: false, reason: 'saldo', short: p.price - wallet.balance};
      owned.add(id);
      if (!home) home = id;
      emit({type: 'buy', id});
      return {ok: true, property: p};
    },
    /** Thuisbasis kiezen (spawn bij 'Doorgaan'); alleen een woning in eigendom. */
    setHome(id) {
      if (id !== null && !owned.has(id)) return false;
      home = id; emit({type: 'home', id}); return true;
    },
    snapshot() { return {owned: [...owned].sort(), home}; },
    restore(data) {
      owned.clear(); home = null;
      if (data && Array.isArray(data.owned)) for (const id of data.owned) if (byId.has(id)) owned.add(id);
      if (data && data.home && owned.has(data.home)) home = data.home;
      emit({type: 'restore'});
    },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
  return store;
}
