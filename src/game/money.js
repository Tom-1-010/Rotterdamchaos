/* Geldsysteem (euro's). Pure module: geen three/DOM, dus testbaar in Node.
   Intern in hele eurocenten (geen float-afrondingsfouten). Later koppelen winkels,
   criminaliteit, loon e.d. zich aan deze API via `earn`/`spend` met een `reason`. */

export const CURRENCY = {code: 'EUR', symbol: '€'};
export const START_BALANCE = 250;      // euro
export const MAX_BALANCE = 99999999;   // euro (HUD toont 8 cijfers)
const MAX_LEDGER = 50;

const toCents = (eur) => Math.round(Number(eur) * 100);
const fromCents = (c) => c / 100;

/** "€1.234,50" (nl-NL). Hele bedragen zonder decimalen tenzij `decimals` gezet. */
export function formatEuro(amount, {decimals} = {}) {
  const c = toCents(amount) || 0;
  const neg = c < 0;
  const abs = Math.abs(c) / 100;
  const whole = Number.isInteger(abs);
  const d = decimals ?? (whole ? 0 : 2);
  const s = abs.toLocaleString('nl-NL', {minimumFractionDigits: d, maximumFractionDigits: d});
  return (neg ? '-' : '') + CURRENCY.symbol + s;
}

export function createWallet({balance = START_BALANCE, max = MAX_BALANCE} = {}) {
  let cents = Math.min(Math.max(0, toCents(balance) || 0), toCents(max));
  const ledger = [];
  const listeners = new Set();
  let seq = 0;

  function record(type, cents_, reason) {
    const entry = {id: ++seq, type, amount: fromCents(cents_), reason: reason || '', balance: fromCents(cents)};
    ledger.push(entry);
    if (ledger.length > MAX_LEDGER) ledger.shift();
    for (const fn of listeners) fn(entry);
    return entry;
  }

  const wallet = {
    get balance() { return fromCents(cents); },
    /** Zet saldo direct (laden/reset); geen ledger-regel. */
    set(amount) { cents = Math.min(Math.max(0, toCents(amount) || 0), toCents(max)); },
    canAfford(amount) { return toCents(amount) <= cents; },
    /** Geld erbij. Geeft het werkelijk bijgeschreven bedrag (kan lager zijn door het maximum). */
    earn(amount, reason = '') {
      const c = toCents(amount);
      if (!(c > 0)) return 0;
      const added = Math.min(c, toCents(max) - cents);
      if (added <= 0) return 0;
      cents += added;
      record('in', added, reason);
      return fromCents(added);
    },
    /** Geld eruit; alles-of-niets. Geeft true bij succes, false bij onvoldoende saldo. */
    spend(amount, reason = '') {
      const c = toCents(amount);
      if (!(c > 0) || c > cents) return false;
      cents -= c;
      record('out', c, reason);
      return true;
    },
    /** Neemt maximaal `amount` (boete, beroving): nooit onder nul. Geeft het werkelijk afgeschreven bedrag. */
    take(amount, reason = '') {
      const c = Math.min(toCents(amount), cents);
      if (!(c > 0)) return 0;
      cents -= c;
      record('out', c, reason);
      return fromCents(c);
    },
    /** Overboeking naar een ander (bv. winkel- of bankrekening) — atomair. */
    transfer(amount, target, reason = '') {
      const c = toCents(amount);
      if (!(c > 0) || c > cents || !target) return false;
      cents -= c;
      target.earn(fromCents(c), reason);
      record('out', c, reason);
      return true;
    },
    format(opts) { return formatEuro(fromCents(cents), opts); },
    history() { return ledger.slice(); },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    snapshot() { return fromCents(cents); },
  };
  return wallet;
}
