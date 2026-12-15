/* Interactiepunten per interieurvariant. Alleen dichtbij zichtbaar via de
   wereld-renderlaag; hier staan posities en labels (lokaal t.o.v. pod). */

export const VARIANT_LAYOUTS = {
  garagebox: {
    hw: 4.2, hd: 3.2, height: 2.9, floor: '#6c7074', wall: '#8a8d8e', accent: '#c7a34a',
    door: {u: 0, w: 1.8},
    props: ['workbench', 'shelf', 'machine', 'crates', 'cabinet', 'cash', 'boxes', 'light', 'switch', 'computer', 'vent', 'cables', 'screen', 'door'],
    spawn: {u: 0, v: -1.9, yaw: 0},
    points: [
      {id: 'exit', kind: 'exit', label: 'Deur', u: 0, v: -2.7, prompt: '[E] Verlaten'},
      {id: 'light', kind: 'light', label: 'Lichtschakelaar', u: 1.8, v: -3.0, prompt: '[E] Licht aan/uit'},
      {id: 'machine', kind: 'production', label: 'Fictieve machine', u: -2.7, v: 1.3, prompt: '[E] Productie beheren'},
      {id: 'storage', kind: 'storage', label: 'Opslagkast', u: 2.9, v: 2.2, prompt: '[E] Opslag bekijken'},
      {id: 'computer', kind: 'computer', label: 'Bedrijfscomputer', u: 0.8, v: 2.4, prompt: '[E] Bedrijfscomputer'},
      {id: 'workbench', kind: 'workbench', label: 'Werkbank', u: -1.6, v: 0.2, prompt: '[E] Werkbank'},
    ],
  },
  berging: {
    hw: 4.0, hd: 3.0, height: 2.7, floor: '#8a7a68', wall: '#a39a8b', accent: '#d0a857',
    door: {u: 0, w: 1.6},
    props: ['workbench', 'shelf', 'cabinet', 'crates', 'boxes', 'cash', 'light', 'switch', 'computer', 'cables', 'vent', 'door'],
    spawn: {u: 0, v: -1.7, yaw: 0},
    points: [
      {id: 'exit', kind: 'exit', label: 'Deur', u: 0, v: -2.5, prompt: '[E] Verlaten'},
      {id: 'light', kind: 'light', label: 'Lichtschakelaar', u: -1.6, v: -2.8, prompt: '[E] Licht aan/uit'},
      {id: 'storage', kind: 'storage', label: 'Stelling', u: 2.7, v: 1.9, prompt: '[E] Opslag bekijken'},
      {id: 'computer', kind: 'computer', label: 'Bureau', u: -0.8, v: 2.2, prompt: '[E] Bedrijfscomputer'},
      {id: 'workbench', kind: 'workbench', label: 'Werkbank', u: 0.8, v: 0.4, prompt: '[E] Werkbank'},
    ],
  },
  appartement: {
    hw: 4.8, hd: 3.8, height: 3.0, floor: '#9c7650', wall: '#d8cfbf', accent: '#d8b25f',
    door: {u: 0, w: 1.2},
    props: ['sofa', 'plant', 'computer', 'cabinet', 'cash', 'box', 'light', 'switch', 'door', 'shelf', 'screen', 'vent'],
    spawn: {u: 0, v: -2.5, yaw: 0},
    points: [
      {id: 'exit', kind: 'exit', label: 'Voordeur', u: 0, v: -3.2, prompt: '[E] Verlaten'},
      {id: 'light', kind: 'light', label: 'Lichtschakelaar', u: 1.3, v: -3.6, prompt: '[E] Licht aan/uit'},
      {id: 'computer', kind: 'computer', label: 'Bureau', u: 2.3, v: 2.7, prompt: '[E] Bedrijfscomputer'},
      {id: 'storage', kind: 'storage', label: 'Kast', u: -3.5, v: 2.6, prompt: '[E] Opslag bekijken'},
      {id: 'production', kind: 'production', label: 'Fictieve tafelunit', u: -3.4, v: -0.2, prompt: '[E] Productie beheren'},
    ],
  },
  werkplaats: {
    hw: 5.4, hd: 4.0, height: 3.4, floor: '#676c70', wall: '#7d8387', accent: '#e0a63f',
    door: {u: 0, w: 2.2},
    props: ['workbench', 'shelf', 'shelf', 'machine', 'machine', 'crates', 'cabinet', 'cash', 'boxes', 'light', 'switch', 'computer', 'vent', 'cables', 'screen', 'door'],
    spawn: {u: 0, v: -2.6, yaw: 0},
    points: [
      {id: 'exit', kind: 'exit', label: 'Deur', u: 0, v: -3.4, prompt: '[E] Verlaten'},
      {id: 'light', kind: 'light', label: 'Lichtschakelaar', u: 2.4, v: -3.8, prompt: '[E] Licht aan/uit'},
      {id: 'machine', kind: 'production', label: 'Productiemachine', u: -3.4, v: 1.9, prompt: '[E] Productie beheren'},
      {id: 'machine2', kind: 'production', label: 'Tweede machine', u: -1.4, v: 2.0, prompt: '[E] Productie beheren'},
      {id: 'storage', kind: 'storage', label: 'Stellingen', u: 4.1, v: 2.6, prompt: '[E] Opslag bekijken'},
      {id: 'computer', kind: 'computer', label: 'Kantoorhoek', u: 3.6, v: -1.4, prompt: '[E] Bedrijfscomputer'},
      {id: 'workbench', kind: 'workbench', label: 'Werkbank', u: 0.6, v: 0.9, prompt: '[E] Werkbank'},
    ],
  },
  loods: {
    hw: 7.2, hd: 5.0, height: 4.6, floor: '#5c6064', wall: '#74797d', accent: '#d9a13b',
    door: {u: 0, w: 2.6},
    props: ['workbench', 'shelf', 'shelf', 'shelf', 'machine', 'machine', 'machine', 'crates', 'crates', 'cabinet', 'cash', 'boxes', 'light', 'light', 'switch', 'computer', 'vent', 'cables', 'screen', 'door'],
    spawn: {u: 0, v: -3.4, yaw: 0},
    points: [
      {id: 'exit', kind: 'exit', label: 'Laaddeur', u: 0, v: -4.4, prompt: '[E] Verlaten'},
      {id: 'light', kind: 'light', label: 'Lichtschakelaar', u: 3.4, v: -4.7, prompt: '[E] Licht aan/uit'},
      {id: 'machine', kind: 'production', label: 'Machine 1', u: -4.8, v: 2.7, prompt: '[E] Productie beheren'},
      {id: 'machine2', kind: 'production', label: 'Machine 2', u: -2.5, v: 2.9, prompt: '[E] Productie beheren'},
      {id: 'machine3', kind: 'production', label: 'Machine 3', u: -0.2, v: 2.9, prompt: '[E] Productie beheren'},
      {id: 'storage', kind: 'storage', label: 'Magazijnstelling', u: 5.6, v: 3.2, prompt: '[E] Opslag bekijken'},
      {id: 'computer', kind: 'computer', label: 'Kantoor', u: 5.2, v: -1.8, prompt: '[E] Bedrijfscomputer'},
      {id: 'workbench', kind: 'workbench', label: 'Werkbank', u: 1.4, v: 0.6, prompt: '[E] Werkbank'},
    ],
  },
  magazijn: {
    hw: 8.2, hd: 5.6, height: 5.0, floor: '#555a5f', wall: '#6d747a', accent: '#c89c41',
    door: {u: 0, w: 2.8},
    props: ['workbench', 'shelf', 'shelf', 'shelf', 'shelf', 'machine', 'machine', 'machine', 'machine', 'crates', 'crates', 'crates', 'cabinet', 'cash', 'boxes', 'light', 'light', 'light', 'switch', 'computer', 'vent', 'cables', 'screen', 'screen', 'door'],
    spawn: {u: 0, v: -4.0, yaw: 0},
    points: [
      {id: 'exit', kind: 'exit', label: 'Laaddeur', u: 0, v: -5.0, prompt: '[E] Verlaten'},
      {id: 'light', kind: 'light', label: 'Lichtschakelaar', u: 4.0, v: -5.3, prompt: '[E] Licht aan/uit'},
      {id: 'machine', kind: 'production', label: 'Productiehal', u: -5.6, v: 3.2, prompt: '[E] Productie beheren'},
      {id: 'machine2', kind: 'production', label: 'Productiehal 2', u: -3.0, v: 3.3, prompt: '[E] Productie beheren'},
      {id: 'storage', kind: 'storage', label: 'Magazijn', u: 6.4, v: 3.6, prompt: '[E] Opslag bekijken'},
      {id: 'computer', kind: 'computer', label: 'Kantoor', u: 6.0, v: -2.2, prompt: '[E] Bedrijfscomputer'},
      {id: 'workbench', kind: 'workbench', label: 'Werkbank', u: 1.8, v: 0.8, prompt: '[E] Werkbank'},
    ],
  },
  complex: {
    hw: 8.6, hd: 6.2, height: 3.8, floor: '#89735d', wall: '#cfc4b2', accent: '#e3b75b',
    door: {u: 0, w: 1.6},
    props: ['sofa', 'plant', 'plant', 'computer', 'computer', 'cabinet', 'shelf', 'shelf', 'machine', 'machine', 'machine', 'crates', 'cash', 'boxes', 'light', 'light', 'switch', 'screen', 'vent', 'cables', 'door', 'workbench'],
    spawn: {u: 0, v: -4.6, yaw: 0},
    points: [
      {id: 'exit', kind: 'exit', label: 'Entree', u: 0, v: -5.4, prompt: '[E] Verlaten'},
      {id: 'light', kind: 'light', label: 'Lichtschakelaar', u: 2.0, v: -5.9, prompt: '[E] Licht aan/uit'},
      {id: 'machine', kind: 'production', label: 'Productievleugel', u: -6.0, v: 3.8, prompt: '[E] Productie beheren'},
      {id: 'machine2', kind: 'production', label: 'Productievleugel 2', u: -3.4, v: 3.9, prompt: '[E] Productie beheren'},
      {id: 'storage', kind: 'storage', label: 'Archief/opslag', u: 6.8, v: 4.1, prompt: '[E] Opslag bekijken'},
      {id: 'computer', kind: 'computer', label: 'Luxe kantoor', u: 4.4, v: -1.0, prompt: '[E] Bedrijfscomputer'},
      {id: 'workbench', kind: 'workbench', label: 'Werkbank', u: 0.8, v: 0.2, prompt: '[E] Werkbank'},
    ],
  },
};

export function layoutForVariant(variant) {
  return VARIANT_LAYOUTS[variant] || VARIANT_LAYOUTS.garagebox;
}

export function pointsForBusiness(variant, def, biz) {
  const layout = layoutForVariant(variant);
  const points = layout.points.map(p => ({...p}));
  // extra interactiepunten bij upgrades
  if ((biz?.upgrades?.office || 0) > 0 && variant !== 'complex') {
    points.push({id: 'office', kind: 'computer', label: 'Luxe kantoor', u: 0.4, v: 3.4, prompt: '[E] Kantoor'});
  }
  if ((biz?.upgrades?.storage || 0) > 0) {
    points.push({id: 'storage2', kind: 'storage', label: 'Extra stelling', u: 3.6, v: 3.8, prompt: '[E] Opslag bekijken'});
  }
  return points;
}

export function toWorldPoint(pod, u, v) {
  return {x: pod.x + u, z: pod.z + v};
}
