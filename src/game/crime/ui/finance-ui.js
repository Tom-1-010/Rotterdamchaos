import {esc, eur, signed, clockTime} from './util.js';

export function renderFinance(host, ctx) {
  const {crime, ui} = ctx;
  const f = crime.financeSummary();
  const sales = (crime.state.finance.sales || []).slice(-12).reverse();
  const maxBar = Math.max(1, ...f.history.map(h => Math.max(Math.abs(h.revenue), Math.abs(h.costs))), Math.abs(f.dayRevenue), Math.abs(f.dayCosts));
  const html = `
    <div class="grid g3" style="margin-bottom:10px">
      <div class="card"><div class="muted">Vandaag (dag ${f.day})</div>
        <div class="money" style="font-size:22px">${signed(f.dayProfit)}</div>
        <div class="muted">Omzet ${eur(f.dayRevenue)} · kosten ${eur(f.dayCosts)}</div></div>
      <div class="card"><div class="muted">Deze week (week ${f.week})</div>
        <div class="money" style="font-size:22px">${signed(f.weekProfit)}</div>
        <div class="muted">Omzet ${eur(f.weekRevenue)} · kosten ${eur(f.weekCosts)}</div></div>
      <div class="card"><div class="muted">Carrière</div>
        <div class="money" style="font-size:22px">${signed(f.careerProfit)}</div>
        <div class="muted">Totale omzet ${eur(f.totalRevenue)} · totale kosten ${eur(f.totalCosts)}</div></div>
    </div>
    <div class="grid g2">
      <div class="card"><h4>Dagresultaten</h4>
        ${f.history.length ? `<div class="list">${f.history.slice(-10).reverse().map(h => `<div class="item"><div style="flex:1"><div class="ti">Dag ${h.day}</div><div class="bar ${h.profit >= 0 ? 'green' : 'red'}" style="margin-top:4px"><i style="width:${Math.max(4, Math.round(Math.abs(h.profit) / maxBar * 100))}%"></i></div></div><div style="text-align:right"><span class="${h.profit >= 0 ? 'money' : 'loss'}">${signed(h.profit)}</span><div class="muted">omzet ${eur(h.revenue)} · kosten ${eur(h.costs)}</div></div></div>`).join('')}</div>` : '<div class="muted">Nog geen afgesloten dagen. De administratie wordt per spelweek bijgewerkt.</div>'}
      </div>
      <div class="card"><h4>Recente transacties</h4>
        ${f.entries.length ? `<table><tr><th>Tijd</th><th>Omschrijving</th><th>Bedrag</th></tr>${f.entries.slice(0, 18).map(e => `<tr><td>${clockTime(e.clock)}</td><td>${esc(e.note)} <span class="pill">${esc(e.type)}</span></td><td class="${e.amount >= 0 ? 'money' : 'loss'}">${signed(e.amount)}</td></tr>`).join('')}</table>` : '<div class="muted">Nog geen transacties.</div>'}
      </div>
    </div>
    <div class="card" style="margin-top:10px"><h4>Laatste verkopen</h4>
      ${sales.length ? `<table><tr><th>Klant</th><th>Product</th><th>Aantal</th><th>Kwaliteit</th><th>Bedrag</th></tr>${sales.map(s => `<tr><td>${esc(s.customerName)}</td><td>${esc(s.productName)}</td><td>${s.qty}</td><td>${s.quality}</td><td class="money">${eur(s.totalPrice)}</td></tr>`).join('')}</table>` : '<div class="muted">Nog geen verkopen geregistreerd.</div>'}
    </div>
    <div class="muted" style="margin-top:8px">Alle bedragen lopen via het bestaande euro-systeem. Productiekosten, inkoop, huur, onderhoud, salarissen, transportkosten (abstract) en boetes worden hier als kosten geboekt; investeringen in panden en upgrades staan apart.</div>`;
  host.innerHTML = html;
}
