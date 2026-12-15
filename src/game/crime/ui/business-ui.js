import {esc, eur, pct} from './util.js';
import {UPGRADES} from '../data/upgrades.js';
import {CRIME_CONFIG} from '../crime-config.js';

export function renderBusiness(host, ctx) {
  const {crime, ui} = ctx;
  const list = crime.businessList();
  const selected = ui.getParam('bizId', list.find(b => b.owned)?.id || list[0]?.id);
  const def = list.find(b => b.id === selected) || list[0];
  const ownedCount = list.filter(b => b.owned).length;
  let html = `<div class="split" style="grid-template-columns:270px 1fr">
    <div class="contact-list" style="max-height:58vh">
      ${list.map(b => `<div class="contact ${b.id === def?.id ? 'on' : ''}" data-biz="${esc(b.id)}" style="align-items:flex-start">
        <div><b style="font-size:12.5px">${esc(b.name)}</b>
        <div class="muted" style="font-size:11px">${esc(b.type)}</div>
        <div style="margin-top:3px">${b.owned ? `<span class="pill green">In bezit${b.suspended ? ' · geschorst' : ''}</span>` : (b.canBuy ? `<span class="pill gold">${eur(b.price)}</span>` : `<span class="pill red">Niveau ${b.unlockLevel}</span>`)}</div></div></div>`).join('')}
      <div class="muted" style="padding:6px 4px">In bezit: ${ownedCount}/${list.length}</div>
    </div>
    <div>`;
  if (!def) { host.innerHTML = html + '<div class="muted">Geen locaties.</div></div></div>'; return; }
  if (!def.owned) {
    html += `<div class="card"><div class="spread"><div><h3 style="margin:0">${esc(def.name)}</h3><div class="muted">${esc(def.type)} · ${esc(def.address)}</div></div><span class="pill ${def.canBuy ? 'gold' : 'red'}">${def.canBuy ? 'Beschikbaar' : `Vereist niveau ${def.unlockLevel}`}</span></div>
      <p class="muted" style="line-height:1.45;margin:8px 0">${esc(def.description)}</p>
      <div class="grid g3">
        <div class="card"><div class="muted">Aankoop</div><b class="money">${eur(def.price)}</b><div class="muted">Onderhoud ${eur(def.maintenancePerDay)}/dag</div></div>
        <div class="card"><div class="muted">Opslag</div><b>${def.storageCapacity} eenheden</b><div class="muted">Interieur: ${esc(def.variant)}</div></div>
        <div class="card"><div class="muted">Productie / personeel</div><b>${def.productionCapacity} machines · ${def.staffCapacity} medewerkers</b><div class="muted">Marktbonus +${Math.round((def.marketBonus || 0) * 100)}%</div></div>
      </div>
      <div class="row" style="margin-top:10px">
        <button class="gold" data-buy="${esc(def.id)}" ${def.canBuy ? '' : 'disabled'}>Koop bedrijfsruimte — ${eur(def.price)}</button>
        <span class="muted">Saldo: ${eur(crime.wallet.balance)}${def.canBuy ? '' : (crime.state.level < def.unlockLevel ? ` · je bent niveau ${crime.state.level}, nodig ${def.unlockLevel}` : '')}</span>
      </div>
      ${ui.getParam('bizError') ? `<div class="warn" style="margin-top:7px">${esc(ui.getParam('bizError'))}</div>` : ''}
    </div>`;
  } else {
    const view = crime.businessView(def.id);
    const biz = crime.state.businesses[def.id];
    const cap = biz?.employees !== undefined ? null : null;
    const staff = crime.employeeList(def.id);
    const storageLots = crime.storageLots ? crime.storageLots(def.id) : [];
    const invLots = crime.getInventoryLots();
    const used = storageLots.reduce((s, l) => s + l.weight, 0);
    const eff = view;
    html += `<div class="card" style="margin-bottom:10px">
      <div class="spread"><div><h3 style="margin:0">${esc(def.name)}</h3><div class="muted">${esc(def.type)} · ${esc(def.address)}</div></div>
      <div class="row">${view.suspended ? '<span class="pill red">GESCHORST</span>' : '<span class="pill green">Actief</span>'}<span class="pill">Onderhoud ${Math.round(view.maintenance)}%</span></div></div>
      <div class="grid g3" style="margin-top:9px">
        <div><div class="muted">Opslag</div><b>${used.toFixed(1)} / ${eff.storageCapacity} gewicht</b><div class="bar" style="margin-top:4px"><i style="width:${pct(used / Math.max(1, eff.storageCapacity))}"></i></div></div>
        <div><div class="muted">Machines</div><b>${view.machines.length} slots</b><div class="muted">Snelheid ×${Number(eff.speed).toFixed(2)} · kwaliteit +${eff.qualityBonus}</div></div>
        <div><div class="muted">Personeel</div><b>${staff.length} / ${eff.staffCapacity}</b><div class="muted">Verkoopwaarde ${eur(view.saleValue)}</div></div>
      </div>
      <div class="row" style="margin-top:10px">
        <button class="gold" data-enter="${esc(def.id)}">Betreed pand</button>
        <button class="small" data-maint="${esc(def.id)}">Onderhoud uitvoeren</button>
        <button class="small red" data-sell="${esc(def.id)}">Verkoop pand (${eur(view.saleValue)})</button>
        <button class="small" data-goto-prod="${esc(def.id)}">Productie</button>
        <button class="small" data-goto-staff="${esc(def.id)}">Personeel</button>
      </div>
      ${ui.getParam('bizError') ? `<div class="warn" style="margin-top:7px">${esc(ui.getParam('bizError'))}</div>` : ''}
    </div>
    <div class="grid g2">
      <div class="card"><h4>Upgrades</h4>
        <div class="list">${UPGRADES.map(up => {
          const lvl = view.upgrades?.[up.id] || 0;
          const cost = Math.round(up.baseCost * Math.pow(up.costFactor, lvl) / 5) * 5;
          const max = lvl >= up.maxLevel;
          return `<div class="item"><div><div class="ti">${up.icon} ${esc(up.name)} <span class="pill">${lvl}/${up.maxLevel}</span></div><div class="su">${esc(up.description)}</div></div>
            <button class="small ${max ? '' : 'gold'}" data-upgrade="${up.id}" ${max ? 'disabled' : ''}>${max ? 'Max' : eur(cost)}</button></div>`;
        }).join('')}</div>
      </div>
      <div>
        <div class="card" style="margin-bottom:10px"><h4>Fictieve voorraad (inkoop)</h4>
          <div class="row">${Object.values(CRIME_CONFIG.economy.supplyPacks).map(pk => `<button class="small" data-pack="${pk.id}">${esc(pk.name)} · ${eur(pk.price)}</button>`).join('')}</div>
          <div class="muted" style="margin-top:7px">${Object.entries(view.supplies || {}).map(([k, v]) => `<span class="pill">${esc(k)}: ${v}</span>`).join('')}</div>
        </div>
        <div class="card"><h4>Bedrijfsopslag</h4>
          ${storageLots.length ? `<table><tr><th>Product</th><th>Kwaliteit</th><th>Aantal</th><th></th></tr>${storageLots.map(l => `<tr><td>${esc(l.name)}</td><td>${l.quality}</td><td>${l.qty}</td><td><button class="small" data-xfer="toInv:${esc(l.id)}">→ Tas</button></td></tr>`).join('')}</table>` : '<div class="muted">Leeg. Verplaats voorraad vanuit je tas of kofferbak.</div>'}
          <h4 style="margin-top:9px">Jouw tas</h4>
          ${invLots.length ? `<table><tr><th>Product</th><th>Kwaliteit</th><th>Aantal</th><th></th></tr>${invLots.map(l => `<tr><td>${esc(l.name)}</td><td>${l.quality}</td><td>${l.qty}</td><td><button class="small" data-xfer="toBiz:${esc(l.id)}">→ Opslag</button></td></tr>`).join('')}</table>` : '<div class="muted">Je tas is leeg.</div>'}
        </div>
      </div>
    </div>`;
  }
  html += `</div></div>`;
  host.innerHTML = html;

  host.querySelectorAll('[data-biz]').forEach(el => el.addEventListener('click', () => { ui.setParam('bizId', el.dataset.biz); ui.setParam('bizError', ''); ui.refresh(); }));
  host.querySelector('[data-buy]')?.addEventListener('click', () => {
    const r = crime.buyBusiness(host.querySelector('[data-buy]').dataset.buy);
    ui.setParam('bizError', r.ok ? '' : ({saldo: `Onvoldoende saldo: nog ${eur(r.short)} tekort.`, niveau: `Nog niet ontgrendeld (niveau ${r.need}).`, 'al-eigendom': 'Je bezit dit pand al.'}[r.reason] || r.reason));
    if (r.ok) ui.setParam('bizId', def.id);
    ui.refresh();
  });
  if (def.owned) {
    host.querySelector('[data-enter]')?.addEventListener('click', () => {
      const r = crime.enterBusiness(def.id);
      if (r.ok) ui.close(); else { ui.setParam('bizError', r.reason === 'geschorst' ? 'Dit pand is tijdelijk geschorst.' : r.reason === 'afstand' ? 'Je moet bij de deur van het pand staan om binnen te gaan.' : 'Kan pand niet betreden.'); ui.refresh(); }
    });
    host.querySelector('[data-maint]')?.addEventListener('click', () => {
      const r = crime.doMaintenance(def.id);
      ui.setParam('bizError', r.ok ? '' : (r.reason === 'saldo' ? 'Onvoldoende saldo voor onderhoud.' : r.reason));
      ui.refresh();
    });
    host.querySelector('[data-sell]')?.addEventListener('click', () => {
      const r = crime.sellBusiness(def.id);
      ui.setParam('bizError', r.ok ? '' : (r.reason === 'opslag-niet-leeg' ? 'Maak eerst de bedrijfsopslag leeg.' : r.reason));
      ui.refresh();
    });
    host.querySelector('[data-goto-prod]')?.addEventListener('click', () => { ui.setParam('bizId', def.id); ui.openSection('production'); });
    host.querySelector('[data-goto-staff]')?.addEventListener('click', () => { ui.setParam('bizId', def.id); ui.openSection('employees'); });
    host.querySelectorAll('[data-upgrade]').forEach(b => b.addEventListener('click', () => {
      const r = crime.buyUpgrade(def.id, b.dataset.upgrade);
      ui.setParam('bizError', r.ok ? '' : (r.reason === 'saldo' ? `Onvoldoende saldo: nog ${eur(r.short)} tekort.` : r.reason === 'max-niveau' ? 'Maximaal niveau bereikt.' : r.reason));
      ui.refresh();
    }));
    host.querySelectorAll('[data-pack]').forEach(b => b.addEventListener('click', () => {
      const r = crime.buySupplies(def.id, b.dataset.pack);
      ui.setParam('bizError', r.ok ? '' : (r.reason === 'saldo' ? `Onvoldoende saldo: nog ${eur(r.short)} tekort.` : r.reason));
      ui.refresh();
    }));
    host.querySelectorAll('[data-xfer]').forEach(b => b.addEventListener('click', () => {
      const [mode, lotId] = b.dataset.xfer.split(':');
      const r = mode === 'toInv' ? crime.transferGoods('business:' + def.id, 'inventory', lotId) : crime.transferGoods('inventory', 'business:' + def.id, lotId);
      ui.setParam('bizError', r.ok ? '' : ({vol: 'Opslag of tas is vol.', onbekend: 'Partij niet gevonden.'}[r.reason] || r.reason));
      ui.refresh();
    }));
  }
}
