/* UI-orchestrator voor het fictieve drugshandelssysteem. Koppelt de panelen aan
   één modal-laag, notificaties, minigames en toetsenbordafhandeling. */
import './crime-ui.css';
import {esc, eur} from './util.js';
import {renderInteraction} from './interaction-ui.js';
import {renderPhone} from './phone-ui.js';
import {renderInventory} from './inventory-ui.js';
import {renderBusiness} from './business-ui.js';
import {renderProduction, mountMinigame} from './production-ui.js';
import {renderEmployees} from './employee-ui.js';
import {renderFinance} from './finance-ui.js';
import {renderCareer} from './career-ui.js';

const SECTIONS = [
  {id: 'phone', label: 'Telefoon', title: 'Telefoon & contacten'},
  {id: 'inventory', label: 'Voorraad', title: 'Productinventaris & leverancier'},
  {id: 'business', label: 'Zaken', title: 'Vastgoed & bedrijven'},
  {id: 'production', label: 'Productie', title: 'Fictieve productie'},
  {id: 'employees', label: 'Personeel', title: 'Personeel & management'},
  {id: 'finance', label: 'Financiën', title: 'Financieel overzicht'},
  {id: 'career', label: 'Carrière', title: 'Carrière, reputatie & rivalen'},
];

export function createCrimeUI(crime, hooks = {}) {
  const layer = document.createElement('div');
  layer.id = 'crimeLayer';
  layer.innerHTML = '<div class="crime-dim"></div><div class="crime-panel" id="crimePanel"></div><div id="crimeGame"></div>';
  document.body.append(layer);
  const notifHost = document.createElement('div');
  notifHost.id = 'crimeNotify';
  document.body.append(notifHost);
  const badge = document.createElement('div');
  badge.id = 'crimeHudBadge';
  badge.innerHTML = '<span>☎</span><b>BERICHT</b><i>0</i>';
  document.body.append(badge);
  const panel = layer.querySelector('#crimePanel');
  const gameHost = layer.querySelector('#crimeGame');
  const cleanupFns = [];
  let view = null;
  let params = {};
  let messageBox = null;
  let minigameActive = false;

  const ui = {
    crime, hooks, layer,
    get isOpen() { return !!view || !!messageBox; },
    get blocksSimulation() { return (view?.kind === 'modal') || !!messageBox; },
    get isInteraction() { return view?.kind === 'interaction'; },
    get currentSection() { return view?.kind === 'modal' ? view.section : null; },
    get minigameActive() { return minigameActive; },
    getParam(k, def = undefined) { return k in params ? params[k] : def; },
    setParam(k, v) { params[k] = v; },
    patchParams(obj) { Object.assign(params, obj); },
    resetParams(obj = {}) { params = {...obj}; },

    openInteraction(sessionId) {
      this.close({silent: true});
      params = {sessionId};
      view = {kind: 'interaction', sessionId};
      layer.classList.add('on', 'interaction');
      layer.classList.remove('modal');
      hooks.onOpen?.();
      this.refresh();
    },
    openSection(section, opts = {}) {
      if (!SECTIONS.some(s => s.id === section)) section = 'phone';
      this.close({silent: true});
      params = {...(opts.params || {})};
      view = {kind: 'modal', section};
      layer.classList.add('on', 'modal');
      layer.classList.remove('interaction');
      hooks.onOpen?.();
      this.refresh();
    },
    toggle(section = 'phone') {
      if (view?.kind === 'modal' && view.section === section) this.close();
      else this.openSection(section);
    },
    close({silent = false} = {}) {
      cleanupMinigame();
      if (messageBox) { messageBox.remove(); messageBox = null; }
      if (!silent) hooks.onClose?.();
      view = null; params = {};
      layer.classList.remove('on', 'modal', 'interaction');
      gameHost.classList.remove('on');
      panel.innerHTML = '';
    },
    closeInteractionIf(sessionId) {
      if (view?.kind === 'interaction' && view.sessionId === sessionId && !minigameActive && !messageBox) this.close();
    },
    refresh() {
      if (!view) { if (messageBox) return; return; }
      if (minigameActive) return;
      if (view.kind === 'interaction') {
        const v = crime.interactionView(view.sessionId);
        if (!v) { this.close(); return; }
        renderInteraction(panel, {crime, ui, hooks}, params);
        return;
      }
      const sec = SECTIONS.find(s => s.id === view.section) || SECTIONS[0];
      const oldBody = panel.querySelector('.crime-body');
      const scrollTop = oldBody?.scrollTop || 0;
      panel.innerHTML = `<div class="crime-head"><div><div class="ct">${esc(sec.title)}</div><div class="cs">Saldo ${eur(crime.wallet.balance)} · ${esc(crime.summary().levelName)} · niveau ${crime.summary().level}</div></div>
        <button class="crime-close" data-ui-close="1">✕</button></div>
        <div class="tabs">${SECTIONS.map(s => `<button data-sec="${s.id}" class="${s.id === sec.id ? 'on' : ''}">${esc(s.label)}${s.id === 'phone' && unread() ? ` · ${unread()}` : ''}</button>`).join('')}</div>
        <div class="crime-body"></div>
        <div class="crime-foot"><span><kbd>Esc</kbd> sluiten · <kbd>N</kbd> telefoon</span><span>${esc(sec.label)}</span></div>`;
      const body = panel.querySelector('.crime-body');
      const ctx = {crime, ui, hooks};
      if (sec.id === 'phone') renderPhone(body, ctx);
      else if (sec.id === 'inventory') renderInventory(body, ctx);
      else if (sec.id === 'business') renderBusiness(body, ctx);
      else if (sec.id === 'production') renderProduction(body, ctx);
      else if (sec.id === 'employees') renderEmployees(body, ctx);
      else if (sec.id === 'finance') renderFinance(body, ctx);
      else if (sec.id === 'career') renderCareer(body, ctx);
      body.scrollTop = scrollTop;
      panel.querySelector('[data-ui-close]')?.addEventListener('click', () => this.close());
      panel.querySelectorAll('[data-sec]').forEach(b => b.addEventListener('click', () => this.openSection(b.dataset.sec)));
      this.updateBadge();
    },
    updateBadge() {
      const n = crime.phoneView().unread || 0;
      badge.classList.toggle('on', n > 0);
      badge.querySelector('i').textContent = String(n);
    },
    notify(notif) {
      if (!notif) return;
      const el = document.createElement('div');
      el.className = 'nt ' + (notif.type || '');
      el.innerHTML = `<b>${esc(notif.title || 'Melding')}</b><span>${esc(notif.text || '')}</span>`;
      notifHost.append(el);
      while (notifHost.children.length > 3) notifHost.firstElementChild.remove();
      setTimeout(() => el.remove(), 3400);
      if (notif.type === 'missed_call' || notif.type === 'message' || notif.type === 'call') {
        try { navigator.vibrate?.(notif.type === 'call' ? [90, 60, 90] : 35); } catch (e) { /* niet ondersteund */ }
      }
      this.updateBadge();
    },
    message({title, html, okLabel = 'OK', onOk = null}) {
      if (messageBox) messageBox.remove();
      messageBox = document.createElement('div');
      messageBox.className = 'modal-choice';
      messageBox.innerHTML = `<div class="crime-panel" style="position:relative;width:min(460px,92vw);transform:none">
        <div class="crime-head"><div class="ct">${esc(title)}</div></div>
        <div class="crime-body" style="font-size:13.5px;line-height:1.5">${html}</div>
        <div class="crime-foot"><span></span><button class="gold" data-ok="1">${esc(okLabel)}</button></div></div>`;
      layer.append(messageBox);
      messageBox.querySelector('[data-ok]').addEventListener('click', () => {
        messageBox?.remove(); messageBox = null;
        if (onOk) onOk();
        else if (view) this.refresh(); else this.close();
      });
    },
    key(e) {
      if (messageBox) {
        if (e.code === 'Escape' || e.code === 'Enter') { e.preventDefault(); messageBox.querySelector('[data-ok]')?.click(); return true; }
        return true;
      }
      if (!view) return false;
      if (minigameActive) return false; // minigame luistert zelf
      if (e.code === 'Escape') {
        e.preventDefault();
        if (view.kind === 'interaction') {
          crime.endConversation(view.sessionId);
          this.close();
        } else this.close();
        return true;
      }
      if (e.code === 'KeyN' && view.kind === 'modal') {
        e.preventDefault();
        if (view.section === 'phone') this.close(); else this.openSection('phone');
        return true;
      }
      return view.kind === 'modal';
    },
    startMinigame(onCancel, onResult) {
      if (minigameActive) return;
      const choices = ['timing', 'symbols', 'memory', 'colors', 'calibration', 'logic'];
      const name = choices[Math.floor(Math.random() * choices.length)];
      minigameActive = true;
      gameHost.classList.add('on');
      mountMinigame(gameHost, name, score => {
        minigameActive = false;
        gameHost.classList.remove('on');
        gameHost.innerHTML = '';
        if (score == null) onCancel?.(); else onResult?.(score);
      }, fn => cleanupFns.push(fn));
    },
    notifyUnread() { this.updateBadge(); },
  };

  function cleanupMinigame() {
    minigameActive = false;
    while (cleanupFns.length) { try { cleanupFns.pop()(); } catch (e) { /* stil */ } }
    gameHost.classList.remove('on'); gameHost.innerHTML = '';
  }
  function unread() { try { return crime.phoneView().unread || 0; } catch (e) { return 0; } }

  // Houd de telefoonbadge actueel zonder permanent dashboard.
  crime.onEvent(ev => {
    if (ev.type === 'refresh' || ev.type === 'sale' || ev.type === 'arrest' || ev.type === 'restore' || ev.type === 'conversation-ended') {
      try { ui.updateBadge(); } catch (e) { /* stil */ }
    }
  });
  ui.updateBadge();
  return ui;
}
