import {esc, eur, clockTime, statusLabel} from './util.js';

export function renderPhone(host, ctx) {
  const {crime, ui} = ctx;
  const view = crime.phoneView();
  const phone = view;
  const tab = ui.getParam('phoneTab', 'messages');
  const selected = ui.getParam('phoneContact', null);
  const missions = crime.missionsView();
  const events = crime.eventsView();
  const unreadBy = {};
  for (const [cid, msgs] of Object.entries(view.threads)) unreadBy[cid] = msgs.filter(m => m.dir === 'in' && !m.read).length;

  let html = `<div class="tabs" style="padding:0 0 8px;border-bottom:1px solid rgba(255,255,255,.08);margin-bottom:10px">
    ${[['messages', 'Berichten'], ['contacts', 'Contacten'], ['appointments', 'Afspraken'], ['missions', 'Opdrachten'], ['decisions', 'Beslissingen'], ['events', 'Meldingen']].map(([id, label]) =>
      `<button data-pt="${id}" class="${tab === id ? 'on' : ''}">${label}${id === 'messages' && view.unread ? ` · ${view.unread}` : ''}${id === 'decisions' && events.active.length ? ` · ${events.active.length}` : ''}</button>`).join('')}
  </div>`;

  if (view.incomingCall) {
    html += `<div class="call-banner"><div><b>Inkomende oproep</b><div class="muted">${esc(view.contacts.find(c => c.id === view.incomingCall.from)?.name || view.incomingCall.from)} — ${esc(view.incomingCall.reason || '')}</div></div>
      <div class="row"><button class="green" data-call="answer">Opnemen</button><button class="red" data-call="miss">Weigeren</button></div></div>`;
  }

  if (tab === 'messages') {
    const contacts = view.contacts;
    const withThreads = contacts.filter(c => (view.threads[c.id]?.length || 0) > 0 || unreadBy[c.id]);
    const list = (withThreads.length ? withThreads : contacts);
    const activeId = selected || list[0]?.id || 'sanne';
    const activeContact = contacts.find(c => c.id === activeId) || {id: activeId, name: activeId};
    const thread = view.threads[activeId] || [];
    html += `<div class="split"><div class="contact-list">
      ${list.map(c => `<div class="contact ${c.id === activeId ? 'on' : ''}" data-contact="${esc(c.id)}">
        <span class="avatar" style="width:26px;height:26px;font-size:12px">${esc((c.name || '?').slice(0, 1))}</span>
        <span><b>${esc(c.name)}</b><div class="muted" style="font-size:10.5px">${esc(c.role === 'customer' ? 'klant' : c.role)}</div></span>
        ${unreadBy[c.id] ? `<span class="cnt">${unreadBy[c.id]}</span>` : ''}</div>`).join('') || '<div class="muted">Nog geen contacten.</div>'}
      ${view.missedCalls.length ? `<div class="muted" style="margin-top:8px">Gemiste oproepen: ${view.missedCalls.slice(0, 4).map(m => esc(view.contacts.find(c => c.id === m.from)?.name || m.from)).join(', ')}</div>` : ''}
    </div><div>
      <div class="spread" style="margin-bottom:6px"><b>${esc(activeContact.name)} ${activeContact.phone ? `<span class="muted">· ${esc(activeContact.phone)}</span>` : ''}</b>
      <button class="small" data-read="${esc(activeId)}">Markeer gelezen</button></div>
      <div class="msg-list" id="crimeThread">
        ${thread.length ? thread.map(m => `<div class="msg ${m.dir === 'in' ? 'in' : 'out'}">${esc(m.text)}<span class="tm">${m.dir === 'in' ? esc(activeContact.name) : 'Jij'} · ${clockTime(m.at)}${m.replied ? ' · beantwoord' : ''}</span></div>`).join('') : '<div class="muted">Nog geen berichten. Stuur een bericht of wacht tot iemand contact opneemt.</div>'}
      </div>
      <div class="row" style="margin-top:9px;flex-wrap:wrap">
        ${view.replyOptions.map(o => `<button class="small" data-reply="${o.id}">${esc(o.label)}</button>`).join('')}
      </div>
      <div class="row" style="margin-top:7px"><input id="phoneMsg" type="text" placeholder="Typ een bericht…" style="flex:1"><button data-send="${esc(activeId)}">Verstuur</button></div>
    </div></div>`;
  } else if (tab === 'contacts') {
    html += `<div class="grid g2">${view.contacts.map(c => `<div class="card"><div class="spread"><b>${esc(c.name)}</b><span class="pill">${esc(c.role === 'customer' ? 'klant' : c.role)}</span></div>
      <div class="muted">${esc(c.phone || '—')} ${c.faction ? `· factie ${esc(c.faction)}` : ''}</div>
      <div class="row" style="margin-top:7px"><button class="small" data-open-thread="${esc(c.id)}">Bericht sturen</button></div></div>`).join('')}</div>`;
  } else if (tab === 'appointments') {
    html += `<div class="list">${view.appointments.length ? view.appointments.map(a => `<div class="item"><div><div class="ti">${esc(a.title)}</div><div class="su">Met ${esc(view.contacts.find(c => c.id === a.contactId)?.name || a.contactId)} · ${clockTime(a.at)} · ${esc(a.anchor || 'locatie via bericht')}</div></div><span class="pill ${a.status === 'bevestigd' ? 'green' : a.status === 'geannuleerd' ? 'red' : 'gold'}">${esc(a.status)}</span></div>`).join('') : '<div class="muted">Geen afspraken gepland.</div>'}</div>`;
  } else if (tab === 'missions') {
    html += renderMissions(ctx, missions);
  } else if (tab === 'decisions') {
    html += `<div class="list">${events.active.length ? events.active.map(a => `<div class="card"><h4>${esc(a.title)}</h4><div class="muted" style="margin-bottom:7px">${esc(a.text)}</div><div class="row">${a.options.map(o => `<button class="gold" data-decide="${esc(a.id)}" data-opt="${esc(o.id)}">${esc(o.label)}</button>`).join('')}</div></div>`).join('') : '<div class="muted">Geen openstaande beslissingen.</div>'}</div>`;
  } else if (tab === 'events') {
    html += `<div class="list">${events.log.length ? events.log.slice(0, 16).map(l => `<div class="item"><div><div class="ti">${esc(l.title)} <span class="pill">${esc(l.category)}</span></div><div class="su">${esc(l.text)}</div></div><span class="muted">${clockTime(l.at)}</span></div>`).join('') : '<div class="muted">Nog geen gebeurtenissen.</div>'}</div>`;
  }
  host.innerHTML = html;

  host.querySelectorAll('[data-pt]').forEach(b => b.addEventListener('click', () => { ui.setParam('phoneTab', b.dataset.pt); ui.refresh(); }));
  host.querySelector('[data-call="answer"]')?.addEventListener('click', () => { const r = crime.answerCall(); if (r.ok) { ui.setParam('phoneTab', 'messages'); ui.setParam('phoneContact', r.from); } ui.refresh(); });
  host.querySelector('[data-call="miss"]')?.addEventListener('click', () => { crime.missCall(); ui.refresh(); });
  host.querySelectorAll('[data-contact]').forEach(el => el.addEventListener('click', () => { ui.setParam('phoneContact', el.dataset.contact); ui.setParam('phoneTab', 'messages'); ui.refresh(); }));
  host.querySelectorAll('[data-open-thread]').forEach(el => el.addEventListener('click', () => { ui.setParam('phoneContact', el.dataset.openThread); ui.setParam('phoneTab', 'messages'); ui.refresh(); }));
  host.querySelectorAll('[data-read]').forEach(el => el.addEventListener('click', () => { crime.markPhoneRead(el.dataset.read); ui.refresh(); }));
  if (tab === 'messages') {
    const activeId = selected || (view.contacts.find(c => (view.threads[c.id]?.length || 0) > 0)?.id) || view.contacts[0]?.id;
    host.querySelectorAll('[data-reply]').forEach(el => el.addEventListener('click', () => {
      const thread = view.threads[activeId] || [];
      const lastIn = [...thread].reverse().find(m => m.dir === 'in' && !m.replied) || [...thread].reverse().find(m => m.dir === 'in');
      if (!lastIn) { ui.setParam('phoneError', 'Er is geen inkomend bericht om te beantwoorden.'); ui.refresh(); return; }
      crime.replyToMessage(activeId, lastIn.id, el.dataset.reply);
      ui.refresh();
    }));
    host.querySelector('[data-send]')?.addEventListener('click', () => {
      const inp = host.querySelector('#phoneMsg'); if (!inp) return;
      const text = inp.value.trim(); if (!text) return;
      crime.sendPhoneMessage(activeId, text);
      ui.refresh();
    });
  }
  if (tab === 'missions') bindMissions(host, ctx);
  if (tab === 'decisions') host.querySelectorAll('[data-decide]').forEach(b => b.addEventListener('click', () => {
    const r = crime.resolveDecision(b.dataset.decide, b.dataset.opt);
    if (r.ok) { ui.refresh(); } else { ui.setParam('phoneError', r.reason || 'Kon beslissing niet verwerken.'); ui.refresh(); }
  }));
}

function renderMissions(ctx, m) {
  let html = '';
  if (m.active) {
    html += `<div class="card" style="border-color:rgba(255,202,113,.55);margin-bottom:10px">
      <div class="spread"><div><h3 style="margin:0">${esc(m.active.title)}</h3><div class="muted">Hoofdstuk ${m.active.chapter}: ${esc(m.active.chapterTitle)} · opdrachtgever ${esc(m.active.giver)}</div></div>
      <span class="pill gold">${ctx.crime.state.clock !== undefined && m.active.timeLeftMin > 0 ? `⏱ ${Math.ceil(m.active.timeLeftMin)} spelmin` : 'Actief'}</span></div>
      <div class="dialogue">“${esc(m.active.dialogues?.objective || m.active.intro)}”</div>
      <div class="list">${m.active.objectives.map(o => `<div class="item"><div><div class="ti">${o.done ? '✓' : '○'} ${esc(o.label)}</div><div class="su">Voortgang ${o.progress}</div></div><span class="pill ${o.done ? 'green' : ''}">${o.done ? 'Klaar' : 'Open'}</span></div>`).join('')}</div>
      ${m.active.status === 'keuze' && m.active.choices ? `<div class="card" style="margin-top:9px;border-color:rgba(255,202,113,.65)"><h4>Maak je keuze</h4><div class="row">${m.active.choices.map(c => `<button class="gold" data-choice="${esc(c.id)}">${esc(c.label)}</button>`).join('')}</div></div>` : ''}
    </div>`;
  }
  const avail = m.available.filter(x => !m.active);
  if (!m.active && avail.length) {
    html += `<div class="muted" style="margin-bottom:8px">Beschikbare opdrachten (${m.completedCount}/${m.total} afgerond):</div>`;
    html += `<div class="list">${avail.map(x => `<div class="card"><div class="spread"><div><b>${esc(x.title)}</b> <span class="pill">H${x.chapter}: ${esc(x.chapterTitle)}</span></div><span class="money">+${eur(x.reward?.money || 0)} · ${x.reward?.xp || 0} XP</span></div>
      <div class="muted" style="margin:5px 0">${esc(x.intro)}</div>
      <div class="row" style="margin-bottom:6px">${x.objectives.map(o => `<span class="pill">${esc(o)}</span>`).join('')}</div>
      <div class="row"><button class="gold" data-start-mission="${esc(x.id)}">Opdracht starten</button>${x.timeLimitMin ? `<span class="muted">Tijdslimiet: ${x.timeLimitMin} spelmin</span>` : ''}</div>
      ${x.choices?.length ? `<div class="muted" style="margin-top:5px">Keuzes bij afronding: ${x.choices.map(c => esc(c.label)).join(' / ')}</div>` : ''}</div>`).join('')}</div>`;
  } else if (!m.active && !avail.length && m.completedCount < m.total) {
    html += `<div class="muted">De volgende opdracht is nog niet beschikbaar. Verhoog je niveau, reputatie of afgeronde opdrachten.</div>`;
  }
  if (m.completedCount >= m.total) {
    html += `<div class="card" style="margin-top:10px;border-color:rgba(125,255,154,.5)"><h3>Carrière voltooid</h3><p>${esc(m.ending?.title || 'Je verhaal is klaar.')} — ${esc(m.ending?.text || '')}</p></div>`;
  }
  html += `<div class="muted" style="margin-top:8px">Afgerond: ${m.completedCount}/${m.total} · Mislukt: ${m.failures}${m.ending ? ` · Einde: ${esc(m.ending.title)}` : ''}</div>`;
  if (ctx.ui.getParam('phoneError')) html += `<div class="warn" style="margin-top:6px">${esc(ctx.ui.getParam('phoneError'))}</div>`;
  return html;
}

function bindMissions(host, ctx) {
  const {crime, ui} = ctx;
  host.querySelectorAll('[data-start-mission]').forEach(b => b.addEventListener('click', () => {
    const r = crime.startMission(b.dataset.startMission);
    ui.setParam('phoneError', r.ok ? '' : ({voorwaarde: 'Je voldoet nog niet aan de voorwaarden.', bezig: 'Rond eerst je huidige opdracht af.'}[r.reason] || r.reason));
    if (r.ok) ui.close();
    else ui.refresh();
  }));
  host.querySelectorAll('[data-choice]').forEach(b => b.addEventListener('click', () => {
    const r = crime.chooseMissionOption(b.dataset.choice);
    ui.setParam('phoneError', r.ok ? '' : (r.reason || 'Keuze mislukt.'));
    ui.refresh();
  }));
}
