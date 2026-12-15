import {esc, eur, pct, productName, moodLabel, relLabel, statusLabel} from './util.js';

function priceBox(label, value, cls = '') {
  return `<div class="${cls}"><div class="muted" style="font-size:10px;text-transform:uppercase;letter-spacing:.08em">${esc(label)}</div><div style="font-size:18px;font-weight:800">${esc(value)}</div></div>`;
}

export function renderNegotiation(host, ctx, view, sessionId) {
  const {crime, ui} = ctx;
  const neg = view.negotiation;
  if (!neg) return false;
  const p = view.profile;
  const stock = view.stock[neg.productId];
  const busy = ui.getParam('negBusy', false);
  const error = ui.getParam('negError', '');
  const status = neg.status;
  let html = `<div class="card" style="border-color:rgba(255,202,113,.4)">
    <div class="spread" style="margin-bottom:8px">
      <div><h3 style="margin:0">Onderhandeling · ${esc(neg.productName)}</h3>
      <div class="muted">Klant: <b style="color:#f4efe3">${esc(p.name)}</b> · ${esc(moodLabel(p.mood))} · relatie ${neg.relation} (${esc(relLabel(neg.relation))})</div></div>
      <span class="pill ${status === 'agreed' ? 'green' : status === 'open' ? 'gold' : 'red'}">${esc(status === 'open' ? 'Open' : status === 'agreed' ? 'Akkoord — bevestig' : status === 'walkaway' ? 'Weggelopen' : status === 'conflict' ? 'Conflict' : status === 'rejected' ? 'Afgewezen' : 'Afgesloten')}</span>
    </div>
    <div class="grid g3" style="margin-bottom:8px">
      ${priceBox('Gewenst product', `${neg.productName} ×${neg.qty}`)}
      ${priceBox('Geboden bedrag', eur(status === 'agreed' ? neg.agreedPrice : neg.offer), 'money')}
      ${priceBox('Jouw voorraad', stock ? `${stock.qty} stuks (kwaliteit ${stock.avgQuality})` : 'Geen voorraad')}
    </div>
    <div class="muted">Totaalwaarde indicatie: ${eur(neg.fairValue)} · kwaliteit ${neg.quality} · verwachte opbrengst ${eur(status === 'agreed' ? neg.agreedPrice : neg.offer)} (excl. latere kosten)</div>
    <div class="progress-row" style="grid-template-columns:90px 1fr 52px;margin-top:8px">
      <span class="muted">Geduld</span><div class="bar ${neg.patience <= 1 ? 'red' : ''}"><i style="width:${pct(neg.patience / Math.max(1, neg.maxPatience))}"></i></div><span>${neg.patience}/${neg.maxPatience}</span>
    </div>
    ${neg.lastLine ? `<div class="dialogue">“${esc(neg.lastLine)}”</div>` : ''}
  `;
  if (status === 'open') {
    html += `<div class="grid g2" style="margin-top:10px">
      <label class="f">Tegenbod totaal (€)<input id="negPrice" type="number" min="1" step="1" value="${Math.round(neg.offer * 1.08)}"></label>
      <label class="f">Aantal eenheden<input id="negQty" type="number" min="1" max="99" step="1" value="${neg.qty}"></label>
    </div>
    <div class="row" style="margin-top:9px">
      <button class="gold" data-a="accept" ${busy ? 'disabled' : ''}>Accepteren — ${eur(neg.offer)}</button>
      <button data-a="counter" ${busy ? 'disabled' : ''}>Tegenvoorstel doen</button>
      <button data-a="quantity" ${busy ? 'disabled' : ''}>Andere hoeveelheid voorstellen</button>
      <button class="red" data-a="reject" ${busy ? 'disabled' : ''}>Weigeren</button>
      <button data-a="end" ${busy ? 'disabled' : ''}>Gesprek beëindigen</button>
    </div>`;
  } else if (status === 'agreed') {
    html += `<div class="card" style="margin-top:10px;border-color:rgba(125,255,154,.5);background:rgba(80,200,120,.08)">
      <div class="spread"><div><b>Overeenkomst: ${neg.qty}× ${esc(neg.productName)} voor ${eur(neg.agreedPrice)}</b>
      <div class="muted">De transactie wordt pas uitgevoerd na jouw bevestiging. Controleer je voorraad en afstand.</div></div></div>
      <div class="row" style="margin-top:9px">
        <button class="gold" data-a="confirm" ${busy ? 'disabled' : ''}>Bevestig transactie · ontvang ${eur(neg.agreedPrice)}</button>
        <button data-a="cancel-deal" ${busy ? 'disabled' : ''}>Annuleren</button>
      </div>
    </div>`;
  } else {
    html += `<div class="muted" style="margin-top:10px">De klant is niet langer geïnteresseerd in dit aanbod.</div>
      <div class="row" style="margin-top:8px"><button data-a="end">Gesprek beëindigen</button></div>`;
  }
  if (error) html += `<div class="warn" style="margin-top:8px">${esc(error)}</div>`;
  html += `</div>`;
  host.innerHTML = html;

  const setBusy = v => ui.setParam('negBusy', v);
  const call = (action, payload) => {
    if (busy) return;
    setBusy(true);
    const res = crime.negotiateSession(sessionId, action, payload);
    setBusy(false);
    if (res.reason) ui.setParam('negError', 'Dit kan nu niet: ' + res.reason);
    else ui.setParam('negError', '');
    if (res.outcome === 'conflict') ui.setParam('conflictNote', true);
    ui.refresh();
  };
  host.querySelector('[data-a="accept"]')?.addEventListener('click', () => call('accept', {}));
  host.querySelector('[data-a="reject"]')?.addEventListener('click', () => call('reject', {}));
  host.querySelector('[data-a="counter"]')?.addEventListener('click', () => {
    const price = +host.querySelector('#negPrice').value, qty = Math.max(1, Math.floor(+host.querySelector('#negQty').value || neg.qty));
    if (!(price > 0)) { ui.setParam('negError', 'Vul een geldige prijs in.'); ui.refresh(); return; }
    call('counter', {totalPrice: price, qty});
  });
  host.querySelector('[data-a="quantity"]')?.addEventListener('click', () => {
    const qty = Math.max(1, Math.floor(+host.querySelector('#negQty').value || 1));
    const total = Math.max(1, Math.round((neg.offer / Math.max(1, neg.qty)) * qty));
    call('quantity', {qty, totalPrice: total});
  });
  host.querySelector('[data-a="confirm"]')?.addEventListener('click', () => {
    if (busy) return;
    setBusy(true);
    const res = crime.confirmSale(sessionId);
    setBusy(false);
    if (res.ok) {
      ui.setParam('negError', '');
      ui.message({
        title: 'Transactie voltooid',
        html: `<p><b>${esc(res.sale.productName)} ×${res.sale.qty}</b> geleverd voor <span class="money">${eur(res.sale.totalPrice)}</span> (kwaliteit ${res.sale.quality}).</p>
          ${res.risk?.triggered ? `<p class="warn">Politiegebeurtenis: ${esc(res.risk.risk.outcome)}${res.risk.fine?.paid ? ` · boete ${eur(res.risk.fine.paid)}` : ''}${res.risk.confiscated?.length ? ' · inbeslagname' : ''}</p>` : '<p class="muted">Geen politie-interventie bij deze transactie.</p>'}
          <p class="muted">Saldo: ${eur(crime.wallet.balance)}</p>`,
        okLabel: 'Sluiten',
      });
    } else {
      ui.setParam('negError', {saldo: 'Onvoldoende saldo of voorraad.', 'onvoldoende-voorraad': 'Niet genoeg voorraad van deze kwaliteit.', 'klant-budget': 'De klant heeft niet genoeg budget.', dubbel: 'Deze transactie is al verwerkt.', afstand: 'Je staat te ver van de klant.', verlopen: 'Het aanbod is verlopen.'}[res.reason] || ('Transactie mislukt: ' + res.reason));
      ui.refresh();
    }
  });
  host.querySelector('[data-a="cancel-deal"]')?.addEventListener('click', () => {
    crime.negotiateSession(sessionId, 'end', {});
    crime.endConversation(sessionId);
    ui.close();
  });
  host.querySelector('[data-a="end"]')?.addEventListener('click', () => { crime.endConversation(sessionId); ui.close(); });
  return true;
}

export function renderConflictBox(host, ctx, view, sessionId) {
  const {crime, ui} = ctx;
  const p = view.profile;
  const html = `<div class="card" style="margin-top:8px;border-color:rgba(255,110,100,.55)">
    <h4>Conflict · ${esc(moodLabel(p.mood))}</h4>
    <div class="muted" style="margin-bottom:7px">De klant is boos (agressie ${Math.round(p.aggression)}). Kies hoe je reageert — escalatie verloopt geleidelijk.</div>
    <div class="options">
      <button data-c="apology">Excuses aanbieden</button>
      <button data-c="calmTalk">Rustig praten</button>
      <button data-c="compensation">Compensatie aanbieden (€15)</button>
      <button data-c="walkaway">Weglopen</button>
      <button data-c="help">Hulp vragen</button>
      <button data-c="end">Gesprek beëindigen</button>
    </div>
  </div>`;
  host.insertAdjacentHTML('beforeend', html);
  host.querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', () => {
    const action = b.dataset.c;
    if (action === 'walkaway' || action === 'end') { crime.conflictAction(sessionId, action); crime.endConversation(sessionId); ui.close(); return; }
    const r = crime.conflictAction(sessionId, action);
    ui.setParam('negError', r.text || '');
    ui.refresh();
  }));
}
