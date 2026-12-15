import {formatEuro} from '../../money.js';
import {PRODUCTS, getProduct} from '../data/products.js';

export {formatEuro};
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
export const pct = v => Math.round(Math.max(0, Math.min(1, v)) * 100) + '%';
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const eur = formatEuro;
export const signed = n => (n >= 0 ? '+' : '') + formatEuro(n);
export const clockLabel = m => {
  const t = Math.max(0, m || 0);
  const h = Math.floor(t / 60), mm = Math.floor(t % 60);
  return `${h}u ${String(mm).padStart(2, '0')}m`;
};
export const productOptions = (crime) => crime.productsCatalog();
export const productName = id => getProduct(id)?.name || id;
export const productIcon = (crime, id) => PRODUCTS.find(p => p.id === id)?.icon || '';
export const moodLabel = mood => ({
  neutraal: 'Neutraal', vriendelijk: 'Vriendelijk', geinteresseerd: 'Geïnteresseerd', ongeduldig: 'Ongeduldig',
  geirriteerd: 'Geïrriteerd', boos: 'Boos', intimiderend: 'Intimiderend', agressief: 'Agressief',
  bang: 'Bang', in_paniek: 'In paniek', vluchtend: 'Vluchtend', gewond: 'Gewond', herstellend: 'Herstellend',
})[mood] || mood || 'Neutraal';
export const statusLabel = s => ({
  uitgeschakeld: 'Uitgeschakeld', beschikbaar: 'Beschikbaar', bezig: 'Bezig', gepauzeerd: 'Gepauzeerd',
  storing: 'Storing', onderhoud: 'Onderhoud nodig', voltooid: 'Voltooid', opslag_vol: 'Opslag vol',
  actief: 'Actief', ziek: 'Ziek', ontslagen: 'Ontslagen',
})[s] || s;
export const clockTime = m => {
  const total = Math.floor(m || 0) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};
export const relLabel = n => n >= 70 ? 'Hecht' : n >= 40 ? 'Vertrouwd' : n >= 20 ? 'Bekend' : n >= 0 ? 'Neutraal' : n >= -40 ? 'Gereserveerd' : 'Vijandig';
