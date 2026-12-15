import {esc, eur, pct, productName, clockLabel} from './util.js';
import {CRIME_CONFIG} from '../crime-config.js';

export function renderInventory(host, ctx) {
  const {crime, ui} = ctx;
  const s = crime.summary();
  const lots = crime.getInventoryLots();
  const catalog = crime.productsCatalog();
  const ownedBiz = crime.businessList().filter(b => b.owned);
  const destBiz = ui.getParam('invDest', ownedBiz[0]?.id || '');
  const hasVehicle = !!crime.hooks.hasVehicle?.();
  const error = ui.getParam('invError', '');
  const info = ui.getParam('invInfo', '');
  const unlocked = catalog.filter(p => p.unlocked);
  const selProd = ui.getParam('buyProduct', unlocked[0]?.id || 'green');
  const buyQty = Math.max(1, Math.min(CRIME_CONFIG.economy.wholesaleBatchImport, Math.floor(+ui.getParam('buyQty', 1) || 1)));
  const p = catalog.find(x => x.id === selProd) || unlocked[0];
  const riskFactor = p ? CRIME_CONFIG.risk.productRisk[p.riskClass] || 1 : 1;
  const wholesaleUnit = p ? p.baseValue * (CRIME_CONFIG.economy.wholesaleFactor + riskFactor * CRIME_CONFIG.economy.wholesaleRiskFactor) : 0;
  const lotA = ui.getParam('combineA', ''), lotB = ui.getParam('combineB', '');
  const combineCandidates = lots.filter(l => l.product === lots.find(x => x.id === lotA)?.product);

  let html = `
    <div class="grid g3" style="margin-bottom:10px">
      <div class="card"><div class="muted">Tasinhoud</div><b>${s.goodsWeight.toFixed(1)} / ${s.goodsCapacity} gewicht</b><div class="bar" style="margin-top:4px"><i style="width:${pct(s.goodsWeight / Math.max(1, s.goodsCapacity))}%"></i></div>
        <div class="muted" style="margin-top:5px">${lots.length} partij(en) · ${Object.values(s.goods).reduce((a, g) => a + g.qty, 0)} eenheden</div></div>
      <div class="card"><div class="muted">Houdbaarheid</div><b>Kwaliteit 1–100</b><div class="muted">Kwaliteit daalt licht per dag; verlopen partijen kunnen niet verkocht worden. Combineren middelt de kwaliteit.</div></div>
      <div class="card"><div class="muted">Leverancier</div><b>Inkoop zonder eigen productie</b><div class="muted">Ontgrendelde producten kunt u per partij inkopen. Eigen productie levert doorgaans betere kwaliteit en marge.</div></div>
    </div>
    ${error ? `<div class="warn" style="margin-bottom:8px">${esc(error)}</div>` : ''}
    ${info ? `<div class="money" style="margin-bottom:8px">${esc(info)}</div>` : ''}
    <div class="grid g2">
      <div class="card"><h4>Productinventaris</h4>
        ${lots.length ? `<table><tr><th>Product</th><th>Kwaliteit</th><th>Aantal</th><th>Acties</th></tr>
          ${lots.map(l => `<tr>
            <td>${esc(l.name)}${l.expired ? ' <span class="pill red">verlopen</span>' : ''}</td>
            <td>${l.quality}</td><td>${l.qty}</td>
            <td><div class="row">
              <button class="small" data-drop="${esc(l.id)}">Neerleggen</button>
              <button class="small" data-split="${esc(l.id)}">Verdelen</button>
              <button class="small red" data-discard="${esc(l.id)}">Weggooien</button>
              ${hasVehicle ? `<button class="small" data-to="vehicle:${esc(l.id)}">→ Kofferbak</button>` : ''}
              ${ownedBiz.length ? `<button class="small" data-to="biz:${esc(l.id)}">→ Opslag</button>` : ''}
            </div></td></tr>`).join('')}
        </table>
        <div class="row" style="margin-top:8px">
          <label class="f">Standaardbestemming<select id="invDestSel">${ownedBiz.map(b => `<option value="${esc(b.id)}" ${b.id === destBiz ? 'selected' : ''}>${esc(b.name)}</option>`).join('') || '<option value="">Geen bedrijfsopslag</option>'}</select></label>
        </div>
        <div class="row" style="margin-top:8px">
          <label class="f">Combineren A<select id="combA"><option value="">—</option>${lots.map(l => `<option value="${esc(l.id)}" ${lotA === l.id ? 'selected' : ''}>${esc(l.name)} Q${l.quality} ×${l.qty}</option>`).join('')}</select></label>
          <label class="f">Combineren B<select id="combB"><option value="">—</option>${combineCandidates.map(l => `<option value="${esc(l.id)}" ${lotB === l.id ? 'selected' : ''}>${esc(l.name)} Q${l.quality} ×${l.qty}</option>`).join('')}</select></label>
          <button class="small" data-combine="1" ${lotA && lotB ? '' : 'disabled'}>Combineer</button>
        </div>` : '<div class="muted">Je tas bevat nog geen producten. Koop een startvoorraad bij de leverancier of haal een productiebatch op.</div>'}
      </div>
      <div>
        <div class="card" style="margin-bottom:10px"><h4>Leverancier · fictieve inkoop</h4>
          <div class="grid g2">
            <label class="f">Product<select id="buyProd">${catalog.map(x => `<option value="${esc(x.id)}" ${x.id === selProd ? 'selected' : ''} ${x.unlocked ? '' : 'disabled'}>${esc(x.name)}${x.unlocked ? '' : ` (niveau ${x.unlockLevel})`}</option>`).join('')}</select></label>
            <label class="f">Aantal<input id="buyQtyIn" type="number" min="1" max="${CRIME_CONFIG.economy.wholesaleBatchImport}" value="${buyQty}"></label>
          </div>
          ${p ? `<div class="muted" style="margin-top:7px">${esc(p.description)}<br>${esc(p.rarity)} · risicoklasse ${esc(p.riskClass)} · marktwaarde ±${eur(p.valueAtQuality60)} per stuk · inkoop ±${eur(wholesaleUnit)} per stuk.</div>
          <div class="row" style="margin-top:8px"><button class="gold" data-buy="1" ${p.unlocked ? '' : 'disabled'}>Inkoop ${buyQty}× ${esc(p.name)} — ${eur(wholesaleUnit * buyQty)}</button></div>` : '<div class="muted">Geen producten ontgrendeld.</div>'}
        </div>
        <div class="card"><h4>Productcatalogus</h4>
          <div class="list" style="max-height:36vh;overflow:auto">${catalog.map(x => `<div class="item" style="align-items:flex-start"><div><div class="ti" style="color:${x.unlocked ? '#ffca71' : '#8fa2b5'}">${esc(x.name)} ${x.unlocked ? '' : `<span class="pill">niveau ${x.unlockLevel}</span>`}</div>
            <div class="su">${esc(x.description)}</div>
            <div class="su">Categorie ${esc(x.category)} · ${esc(x.rarity)} · risico ${esc(x.riskClass)} · waarde ±${eur(x.valueAtQuality60)} · productie ${x.produceMinutes} spelmin · kosten ${eur(x.produceCost)} · gewicht ${x.weight} · houdbaar ${Math.round(x.shelfLifeMin / 1440)} dagen</div></div></div>`).join('')}</div>
        </div>
      </div>
    </div>`;
  host.innerHTML = html;

  host.querySelector('#invDestSel')?.addEventListener('change', e => { ui.setParam('invDest', e.target.value); ui.refresh(); });
  host.querySelector('#buyProd')?.addEventListener('change', e => { ui.setParam('buyProduct', e.target.value); ui.setParam('buyQty', 1); ui.refresh(); });
  host.querySelector('#buyQtyIn')?.addEventListener('change', e => { ui.setParam('buyQty', Math.max(1, +e.target.value || 1)); ui.refresh(); });
  host.querySelector('#combA')?.addEventListener('change', e => { ui.setParam('combineA', e.target.value); ui.setParam('combineB', ''); ui.refresh(); });
  host.querySelector('#combB')?.addEventListener('change', e => { ui.setParam('combineB', e.target.value); ui.refresh(); });
  host.querySelector('[data-buy]')?.addEventListener('click', () => {
    const r = crime.buyWholesale(selProd, buyQty);
    ui.setParam('invError', r.ok ? '' : ({saldo: `Onvoldoende saldo: nog ${eur(r.short)} tekort.`, vol: 'Je tas is te vol.', niveau: `Nog niet ontgrendeld (niveau ${r.need}).`}[r.reason] || r.reason));
    ui.setParam('invInfo', r.ok ? `${productName(selProd)} ×${buyQty} ingekocht voor ${eur(r.cost)} (kwaliteit ${r.quality}).` : '');
    ui.refresh();
  });
  host.querySelectorAll('[data-drop]').forEach(b => b.addEventListener('click', () => { const r = crime.dropGoods(b.dataset.drop); ui.setParam('invError', r.ok ? '' : r.reason); ui.refresh(); }));
  host.querySelectorAll('[data-discard]').forEach(b => b.addEventListener('click', () => { const r = crime.discardGoods(b.dataset.discard); ui.setParam('invError', r.ok ? '' : r.reason); ui.refresh(); }));
  host.querySelectorAll('[data-split]').forEach(b => b.addEventListener('click', () => {
    const lot = lots.find(l => l.id === b.dataset.split);
    if (!lot || lot.qty < 2) { ui.setParam('invError', 'Alleen een partij met minstens 2 eenheden kan gesplitst worden.'); ui.refresh(); return; }
    const orig = lot.qty;
    const n = Math.max(1, Math.floor(orig / 2));
    const r = crime.splitGoods(lot.id, n);
    ui.setParam('invError', r.ok ? '' : r.reason); ui.setParam('invInfo', r.ok ? `Partij gesplitst (${n} + ${orig - n}).` : '');
    ui.refresh();
  }));
  host.querySelectorAll('[data-to]').forEach(b => b.addEventListener('click', () => {
    const [mode, lotId] = b.dataset.to.split(':');
    const r = mode === 'vehicle' ? crime.transferGoods('inventory', 'vehicle', lotId) : crime.transferGoods('inventory', 'business:' + destBiz, lotId);
    ui.setParam('invError', r.ok ? '' : ({vol: 'Bestemming is vol.', 'onbekende-opslag': mode === 'vehicle' ? 'Geen voertuig in de buurt.' : 'Geen bedrijfsopslag.'}[r.reason] || r.reason));
    ui.setParam('invInfo', r.ok ? 'Voorraad overgedragen.' : '');
    ui.refresh();
  }));
  host.querySelector('[data-combine]')?.addEventListener('click', () => {
    const r = crime.combineGoods(lotA, lotB);
    ui.setParam('invError', r.ok ? '' : ({'ander-product': 'Alleen dezelfde producten kunnen gecombineerd worden.', verlopen: 'Verlopen partijen kunnen niet gecombineerd worden.'}[r.reason] || r.reason));
    ui.setParam('invInfo', r.ok ? `Partijen gecombineerd (kwaliteit ${r.lot.quality}).` : '');
    if (r.ok) { ui.setParam('combineA', ''); ui.setParam('combineB', ''); }
    ui.refresh();
  });
}
