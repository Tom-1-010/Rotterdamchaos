import {esc, eur, moodLabel, relLabel, statusLabel} from './util.js';
import {renderNegotiation, renderConflictBox} from './negotiation-ui.js';

export function renderInteraction(host, ctx, params) {
  const {crime, ui} = ctx;
  const sessionId = params.sessionId;
  const view = crime.interactionView(sessionId);
  if (!view) { ui.close(); return; }
  const p = view.profile;
  const offerOpen = ui.getParam('offerOpen', false);
  const error = ui.getParam('error', '');
  const moodColor = ({neutraal:'#9fa8b3',vriendelijk:'#7ddc9a',geinteresseerd:'#7bd3ff',ongeduldig:'#e8c15a',geirriteerd:'#e89a4a',boos:'#e8614f',intimidend:'#c44545',agressief:'#ff3b3b',bang:'#b9a4e8',in_paniek:'#d68be8',vluchtend:'#a0a0a0',gewond:'#e87a7a'})[p.mood] || '#9fa8b3';

  let html = `<div class="crime-head">
    <span class="avatar">${esc(p.name.slice(0, 1))}</span>
    <div><div class="ct">${esc(p.name)}</div><div class="cs">${p.age} jaar · ${esc(p.role === 'contact' ? 'contact' : p.role === 'customer' ? 'klant' : p.role)} · ${esc(p.personality)}</div></div>
    <button class="crime-close" data-close="1">✕</button>
  </div>
  <div class="crime-body">
    <div class="row" style="margin-bottom:8px">
      <span class="pill" style="color:${moodColor};border:1px solid ${moodColor}55">${esc(moodLabel(p.mood))}</span>
      <span class="pill">Relatie: ${p.relation} · ${esc(relLabel(p.relation))}</span>
      <span class="pill">Vertrouwen ${Math.round(p.trust)}</span>
      <span class="pill ${p.patience <= 1 ? 'red' : ''}">Geduld ${p.patience}/${p.maxPatience}</span>
    </div>
    <div class="progress-row" style="grid-template-columns:74px 1fr 42px">
      <span class="muted">Geduld</span><div class="bar ${p.patience <= 1 ? 'red' : ''}"><i style="width:${Math.round(p.patience / Math.max(1, p.maxPatience) * 100)}%"></i></div><span>${p.patience}</span>
    </div>
    <div class="progress-row" style="grid-template-columns:74px 1fr 42px">
      <span class="muted">Agressie</span><div class="bar red"><i style="width:${Math.round(p.aggression)}%"></i></div><span>${Math.round(p.aggression)}</span>
    </div>
    ${p.needs ? `<div class="muted" style="margin-top:5px">Behoeften: energie ${Math.round(p.needs.energy)} · honger ${Math.round(p.needs.hunger)} · dorst ${Math.round(p.needs.thirst)} · gezondheid ${Math.round(p.needs.health)}</div>` : ''}
    ${view.lastLine ? `<div class="dialogue">“${esc(view.lastLine)}”</div>` : ''}
  `;
  if (offerOpen && !view.negotiation) {
    const products = Object.values(view.stock);
    const prod = products[0];
    const prodOpts = products.map(s => `<option value="${esc(s.product)}">${esc(s.name)} — ${s.qty}× (kwaliteit ${s.avgQuality})</option>`).join('');
    html += `<div class="card" style="margin:8px 0">
      <h4>Product aanbieden</h4>
      <div class="grid g2">
        <label class="f">Product<select id="offerProd">${prodOpts}</select></label>
        <label class="f">Aantal<input id="offerQty" type="number" min="1" step="1" value="1"></label>
      </div>
      <div class="muted" style="margin-top:6px">De klant plaatst een fictieve bestelling met een openingsbod. Jij kunt accepteren of een tegenvoorstel doen.</div>
      <div class="row" style="margin-top:8px"><button class="gold" data-act="do-offer" ${prod ? '' : 'disabled'}>Aanbieden</button><button data-act="cancel-offer">Terug</button></div>
    </div>`;
  }
  if (view.negotiation) {
    html += `<div id="negHost" style="margin-top:8px"></div>`;
  } else if (!view.conflict) {
    html += `<div class="options">${view.options.map(o => `<button data-opt="${esc(o.id)}" ${o.disabled ? 'disabled' : ''} title="${esc(o.hint || '')}">${esc(o.label)}</button>`).join('')}</div>`;
  }
  if (error) html += `<div class="warn" style="margin-top:7px">${esc(error)}</div>`;
  html += `</div><div class="crime-foot"><span><kbd>E</kbd> interactie · <kbd>Esc</kbd> sluiten</span><span>${view.negotiation ? 'Onderhandeling' : 'Aanspreken'}</span></div>`;
  host.innerHTML = html;
  host.querySelector('[data-close]')?.addEventListener('click', () => { crime.endConversation(sessionId); ui.close(); });
  if (offerOpen && !view.negotiation) {
    host.querySelector('[data-act="do-offer"]')?.addEventListener('click', () => {
      const productId = host.querySelector('#offerProd').value;
      const qty = Math.max(1, Math.floor(+host.querySelector('#offerQty').value || 1));
      const res = crime.offerToSession(sessionId, {productId, qty});
      ui.setParam('offerOpen', false);
      ui.setParam('error', res.ok ? '' : (res.line || 'Dit product wil de klant niet.'));
      ui.refresh();
    });
    host.querySelector('[data-act="cancel-offer"]')?.addEventListener('click', () => { ui.setParam('offerOpen', false); ui.refresh(); });
  }
  if (view.negotiation) {
    const negHost = host.querySelector('#negHost');
    renderNegotiation(negHost, ctx, view, sessionId);
  } else {
    host.querySelectorAll('[data-opt]').forEach(b => b.addEventListener('click', () => {
      const opt = b.dataset.opt;
      if (opt === 'offer') { ui.setParam('offerOpen', true); ui.setParam('error', ''); ui.refresh(); return; }
      if (opt === 'end') { crime.endConversation(sessionId); ui.close(); return; }
      const r = crime.sessionAction(sessionId, opt);
      if (r.reason) ui.setParam('error', r.reason === 'niveau' ? 'Je niveau is nog te laag.' : r.line || '');
      else ui.setParam('error', '');
      if (r.ended) { ui.close(); return; }
      ui.refresh();
    }));
  }
  if (view.conflict) renderConflictBox(host.querySelector('.crime-body'), ctx, view, sessionId);
}
