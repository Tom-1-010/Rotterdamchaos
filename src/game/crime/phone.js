/* Telefoon, contacten, berichten, oproepen en afspraken. Puur; UI en geluid
   worden door de integratielaag aan de hooks gekoppeld. */
import {CRIME_CONFIG, rngInt} from './crime-config.js';
import {CONTACTS, getContact} from './data/contacts.js';
import {pickDialogue} from './data/dialogues.js';

export const REPLY_OPTIONS = [
  {id: 'ok', label: 'Akkoord'},
  {id: 'coming', label: 'Ik kom eraan'},
  {id: 'busy', label: 'Ik heb geen tijd'},
  {id: 'later', label: 'Misschien later'},
  {id: 'cancel', label: 'Annuleren'},
  {id: 'callback', label: 'Bel me terug'},
];

export function ensurePhone(state) {
  state.phone ??= {threads: {}, contacts: [], missedCalls: [], appointments: [], outbox: [], notifications: []};
  const p = state.phone;
  p.threads ??= {}; p.contacts ??= []; p.missedCalls ??= []; p.appointments ??= []; p.outbox ??= []; p.notifications ??= [];
  p.incomingCall ??= null; p.nextDeliveryAt ??= 0;
  if (!p.contacts.length) {
    for (const c of CONTACTS) if ((c.unlockLevel || 1) <= (state.level || 1)) addPhoneContact(state, c.id);
  }
  // zorg dat sanne en ome henk altijd in de contactenlijst staan op niveau 1
  addPhoneContact(state, 'sanne'); addPhoneContact(state, 'ome_henk');
  return p;
}

export function addPhoneContact(state, contactId) {
  const p = ensurePhoneRaw(state);
  const base = getContact(contactId);
  if (!base && !['staff', 'system', 'onbekend'].includes(contactId)) return null;
  if (p.contacts.some(c => c.id === contactId)) return p.contacts.find(c => c.id === contactId);
  const entry = base
    ? {id: base.id, name: base.name, phone: base.phone, role: base.role, faction: base.faction, virtual: false}
    : {id: contactId, name: contactId === 'staff' ? 'Personeel' : contactId === 'system' ? 'Meldingen' : 'Onbekend nummer', phone: '—', role: contactId, faction: null, virtual: true};
  p.contacts.push(entry);
  return entry;
}

function ensurePhoneRaw(state) {
  state.phone ??= {threads: {}, contacts: [], missedCalls: [], appointments: [], outbox: [], notifications: []};
  return state.phone;
}

export function ensureThread(state, contactId) {
  const p = ensurePhone(state);
  const c = addPhoneContact(state, contactId);
  if (!p.threads[contactId]) p.threads[contactId] = [];
  return p.threads[contactId];
}

/** Zet een bericht in de wachtrij; standaard pas na een vertraging bezorgd. */
export function queueMessage(state, {from = 'sanne', text = '', delayMin = 0, options = null, kind = 'message', appointment = null, replyTo = null}) {
  const p = ensurePhone(state);
  const due = (state.clock || 0) + Math.max(0, delayMin);
  const item = {
    outboxId: 'out:' + (state.seq++), from, text, due, options, kind, appointment, replyTo,
  };
  p.outbox.push(item);
  p.outbox.sort((a, b) => a.due - b.due);
  return item;
}

export function queueIncomingCall(state, {from = 'sanne', delayMin = 6, reason = ''} = {}) {
  return queueMessage(state, {from, text: reason || 'Inkomende oproep…', delayMin, kind: 'call'});
}

export function deliverDueMessages(state, clock, hooks = {}) {
  const p = ensurePhone(state);
  if (clock < (p.nextDeliveryAt || 0)) return [];
  const delivered = [];
  // maximaal één nieuw item per bezorgmoment zodat berichten niet allemaal tegelijk binnenkomen
  const idx = p.outbox.findIndex(m => m.due <= clock);
  if (idx < 0) return delivered;
  const item = p.outbox.splice(idx, 1)[0];
  p.nextDeliveryAt = clock + 3 + rngInt(state, 0, 5);
  if (item.kind === 'call') {
    p.incomingCall = {id: item.outboxId, from: item.from, at: clock, expiresAt: clock + 25, reason: item.text};
    hooks.onIncomingCall?.(p.incomingCall);
    delivered.push({type: 'call', call: p.incomingCall});
    return delivered;
  }
  const contactId = item.from;
  addPhoneContact(state, contactId);
  const thread = ensureThread(state, contactId);
  const msg = {
    id: 'msg:' + (state.seq++), dir: 'in', from: contactId, text: item.text, at: clock,
    read: false, options: item.options || null, replied: null, kind: item.kind,
  };
  thread.push(msg);
  if (thread.length > CRIME_CONFIG.phone.maxThreadMessages) thread.splice(0, thread.length - CRIME_CONFIG.phone.maxThreadMessages);
  if (item.appointment) createAppointment(state, {...item.appointment, with: contactId}, clock);
  const notif = {id: 'n:' + (state.seq++), at: clock, contactId, text: item.text.slice(0, 140), read: false, type: 'message'};
  p.notifications.unshift(notif);
  if (p.notifications.length > 30) p.notifications.length = 30;
  hooks.onMessage?.(msg, notif);
  delivered.push({type: 'message', msg, notif});
  return delivered;
}

export function sendOutgoingMessage(state, threadId, text, {optionId = null} = {}) {
  const p = ensurePhone(state);
  const thread = ensureThread(state, threadId);
  const msg = {id: 'msg:' + (state.seq++), dir: 'out', to: threadId, text, at: state.clock || 0, read: true, optionId};
  thread.push(msg);
  if (thread.length > CRIME_CONFIG.phone.maxThreadMessages) thread.splice(0, thread.length - CRIME_CONFIG.phone.maxThreadMessages);
  const reply = REPLY_OPTIONS.find(o => o.id === optionId);
  return {msg, option: reply || null, effect: optionId};
}

export function replyToMessage(state, threadId, msgId, optionId, customText = null) {
  const p = ensurePhone(state);
  const thread = p.threads[threadId] || [];
  const incoming = thread.find(m => m.id === msgId);
  const option = REPLY_OPTIONS.find(o => o.id === optionId);
  if (!option) return {ok: false, reason: 'onbekende-optie'};
  const text = customText || option.label;
  if (incoming) { incoming.replied = optionId; incoming.read = true; }
  const out = sendOutgoingMessage(state, threadId, text, {optionId});
  // standaardafhandeling van afspraken
  let effect = out.effect;
  if (incoming?.appointment) {
    const ap = state.phone.appointments.find(a => a.id === incoming.appointment.id);
    if (ap) {
      if (optionId === 'ok' || optionId === 'coming') { ap.status = 'bevestigd'; effect = 'appointment_confirmed'; }
      else if (optionId === 'cancel') { ap.status = 'geannuleerd'; effect = 'appointment_cancelled'; }
      else if (optionId === 'later') { ap.status = 'uitgesteld'; effect = 'appointment_postponed'; }
    }
  }
  return {ok: true, reply: out.msg, option, effect};
}

export function answerCall(state, callId = null) {
  const p = ensurePhone(state);
  const call = p.incomingCall;
  if (!call) return {ok: false, reason: 'geen-gesprek'};
  if (callId && call.id !== callId) return {ok: false, reason: 'ander-gesprek'};
  p.incomingCall = null;
  p.nextDeliveryAt = (state.clock || 0) + 2;
  addPhoneContact(state, call.from);
  const thread = ensureThread(state, call.from);
  thread.push({id: 'msg:' + (state.seq++), dir: 'in', from: call.from, text: call.reason || 'Ey, ik bel je even.', at: state.clock || 0, read: true, options: REPLY_OPTIONS.map(o => o.id), appointment: null, replied: null, kind: 'call'});
  return {ok: true, from: call.from, call};
}

export function missCall(state) {
  const p = ensurePhone(state);
  const call = p.incomingCall;
  if (!call) return {ok: false};
  p.incomingCall = null;
  p.missedCalls.unshift({from: call.from, at: state.clock || 0, reason: call.reason || ''});
  if (p.missedCalls.length > 20) p.missedCalls.length = 20;
  p.notifications.unshift({id: 'n:' + (state.seq++), at: state.clock || 0, contactId: call.from, text: 'Gemiste oproep', read: false, type: 'missed_call'});
  return {ok: true, call};
}

export function createAppointment(state, {id = null, with: contactId = 'sanne', title = 'Afspraak', at = null, anchor = null, text = ''}, clock = null) {
  const p = ensurePhone(state);
  const now = clock ?? state.clock ?? 0;
  const ap = {id: id || 'ap:' + (state.seq++), contactId, title, at: at ?? now + 60, anchor, text, status: 'gepland'};
  p.appointments.push(ap);
  if (p.appointments.length > 20) p.appointments.shift();
  return ap;
}

export function updateAppointments(state, clock) {
  const p = ensurePhone(state);
  for (const ap of p.appointments) {
    if (ap.status === 'gepland' && clock > ap.at + 30) ap.status = 'verlopen';
  }
}

export function createBusinessNotification(state, {title, text, type = 'business', contactId = 'system', sound = true}) {
  const p = ensurePhone(state);
  const notif = {id: 'n:' + (state.seq++), at: state.clock || 0, contactId, title, text, read: false, type, sound};
  p.notifications.unshift(notif);
  if (p.notifications.length > 30) p.notifications.length = 30;
  // ook als bericht in het systeemgesprek
  const thread = ensureThread(state, contactId);
  thread.push({id: 'msg:' + (state.seq++), dir: 'in', from: contactId, text: title ? `${title}: ${text}` : text, at: state.clock || 0, read: false, options: null, replied: null, kind: type});
  if (thread.length > CRIME_CONFIG.phone.maxThreadMessages) thread.splice(0, thread.length - CRIME_CONFIG.phone.maxThreadMessages);
  return notif;
}

export function markThreadRead(state, contactId) {
  const p = ensurePhone(state);
  for (const m of p.threads[contactId] || []) m.read = true;
  for (const n of p.notifications) if (n.contactId === contactId) n.read = true;
}

export function unreadCount(state) {
  const p = ensurePhone(state);
  let n = p.notifications.filter(x => !x.read).length;
  n += Object.values(p.threads).flat().filter(m => m.dir === 'in' && !m.read).length ? 1 : 0;
  return n;
}

export function phoneSummary(state) {
  const p = ensurePhone(state);
  return {
    contacts: p.contacts.map(c => ({...c})),
    threads: Object.fromEntries(Object.entries(p.threads).map(([k, v]) => [k, v.slice(-40).map(m => ({...m}))])),
    missedCalls: p.missedCalls.slice(0, 10), appointments: p.appointments.slice(-10),
    notifications: p.notifications.slice(0, 15), incomingCall: p.incomingCall ? {...p.incomingCall} : null,
    unread: unreadCount(state), replyOptions: REPLY_OPTIONS,
  };
}

export function autoDialogueMessage(state, category = 'phone', contactId = 'sanne') {
  const l = pickDialogue(category, () => (state.rng = (state.rng * 1664525 + 1013904223) >>> 0) / 4294967296, {key: 'auto:' + contactId + ':' + category, state});
  return l.text;
}
