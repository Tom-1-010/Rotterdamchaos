import {esc, eur, pct, statusLabel, clockLabel} from './util.js';
import {CRIME_CONFIG} from '../crime-config.js';
import {PRODUCTS} from '../data/products.js';

export function renderProduction(host, ctx) {
  const {crime, ui} = ctx;
  const owned = crime.businessList().filter(b => b.owned);
  if (!owned.length) {
    host.innerHTML = `<div class="card"><h3>Productie</h3><div class="muted">Je bezit nog geen bedrijfsruimte. Koop eerst een garagebox of berging via <b>Zaken</b>.</div><div class="row" style="margin-top:9px"><button class="gold" data-go-biz="1">Naar Zaken</button></div></div>`;
    host.querySelector('[data-go-biz]')?.addEventListener('click', () => ui.openSection('business'));
    return;
  }
  const bizId = ui.getParam('bizId') && owned.some(b => b.id === ui.getParam('bizId')) ? ui.getParam('bizId') : owned[0].id;
  const view = crime.productionView(bizId);
  const products = view.products;
  const selProd = ui.getParam('prodProduct', products[0]?.id || 'green');
  const qty = Math.max(1, Math.min(view.maxBatch, Math.floor(+ui.getParam('prodQty', 1) || 1)));
  const busy = ui.getParam('prodBusy', false);

  let html = `<div class="row" style="margin-bottom:10px">
    <label class="f">Bedrijfsruimte<select id="prodBiz">${owned.map(b => `<option value="${esc(b.id)}" ${b.id === bizId ? 'selected' : ''}>${esc(b.name)}${b.suspended ? ' (geschorst)' : ''}</option>`).join('')}</select></label>
    <button class="small" data-goto-biz="${esc(bizId)}">Open Zaken</button>
  </div>
  <div class="card" style="margin-bottom:10px">
    <div class="spread"><div><h3 style="margin:0">${esc(view.businessName)}</h3>
      <div class="muted">Onderhoud ${Math.round(view.maintenance)}% · max batch ${view.maxBatch} · opslag ${view.storage.lots} partijen</div></div>
      ${view.suspended ? '<span class="pill red">GESCHORST</span>' : '<span class="pill green">Operationeel</span>'}</div>
    <div class="progress-row" style="grid-template-columns:90px 1fr 52px;margin-top:8px"><span class="muted">Onderhoud</span><div class="bar ${view.maintenance <= CRIME_CONFIG.production.maintenanceThreshold ? 'red' : 'green'}"><i style="width:${Math.round(view.maintenance)}%"></i></div><span>${Math.round(view.maintenance)}%</span></div>
    <div class="row" style="margin-top:8px">${Object.entries(view.supplies).map(([k, v]) => `<span class="pill">${esc(k)}: ${v}</span>`).join('')}</div>
    <div class="row" style="margin-top:8px">
      ${Object.values(CRIME_CONFIG.economy.supplyPacks).map(pk => `<button class="small" data-pack="${pk.id}" ${busy ? 'disabled' : ''}>${esc(pk.name)} ${eur(pk.price)}</button>`).join('')}
      <button class="small" data-maint="${esc(bizId)}">Onderhoud (${eur(40)}+)</button>
    </div>
    ${ui.getParam('prodError') ? `<div class="warn" style="margin-top:7px">${esc(ui.getParam('prodError'))}</div>` : ''}
    ${ui.getParam('prodInfo') ? `<div class="money" style="margin-top:7px">${esc(ui.getParam('prodInfo'))}</div>` : ''}
  </div>
  <div class="grid g2" style="margin-bottom:10px">
    <div class="card"><h4>Fictieve machines</h4>
      <div class="list">${view.machines.map(m => {
        const b = m.batch;
        const prog = b && b.durationMin ? (b.status === 'bezig' && b.readyAt != null ? pct(Math.max(0, 1 - (b.remainingMin || 0) / b.durationMin)) : b.status === 'voltooid' || b.status === 'opslag_vol' ? '100%' : `${Math.round(CLAMP(pct((b.durationMin - (b.remainingMin ?? b.durationMin)) / b.durationMin)))}%`) : '0%';
        return `<div class="item machine"><div style="flex:1">
          <div class="spread"><div class="ti">Machine ${esc(m.id)} <span class="st ${esc(m.status)}">${esc(statusLabel(m.status))}</span></div>
          ${b ? `<span class="pill">${esc(b.productName)} ×${b.qty} · Q${b.quality}</span>` : ''}</div>
          ${b ? `<div class="muted" style="margin-top:3px">${b.status === 'bezig' ? `Nog ${clockLabel(b.remainingMin)} · batch ${b.id}` : b.status === 'storing' ? 'Storing — reparatie nodig' : b.status === 'voltooid' ? 'Batch klaar om op te halen' : b.status === 'opslag_vol' ? 'Opslag vol — haal de batch op' : b.status === 'gepauzeerd' ? 'Gepauzeerd' : statusLabel(b.status)}</div><div class="bar" style="margin-top:5px"><i style="width:${typeof prog === 'number' ? prog * 100 : parseFloat(prog)}%"></i></div>` : ''}
          <div class="row" style="margin-top:6px">
            ${m.status === 'storing' ? `<button class="small gold" data-repair="${esc(m.id)}">Repareer (${eur(CRIME_CONFIG.production.repairCostBase)})</button>` : ''}
            ${m.status === 'bezig' ? `<button class="small" data-pause="${esc(m.id)}">Pauzeer</button>` : ''}
            ${m.status === 'gepauzeerd' ? `<button class="small" data-resume="${esc(m.id)}">Hervat</button>` : ''}
            ${(m.status === 'voltooid' || m.status === 'opslag_vol') ? `<button class="small green" data-collect="${esc(m.id)}:inventory">Ophalen naar tas</button><button class="small" data-collect="${esc(m.id)}:storage">Naar bedrijfsopslag</button>` : ''}
          </div>
        </div></div>`;
      }).join('')}</div>
    </div>
    <div class="card"><h4>Nieuwe fictieve batch</h4>
      <div class="grid g2">
        <label class="f">Product<select id="prodSel">${products.map(p => `<option value="${esc(p.id)}" ${p.id === selProd ? 'selected' : ''}>${esc(p.name)} · ${esc(p.rarity)}</option>`).join('')}</select></label>
        <label class="f">Batchgrootte<input id="prodQtyIn" type="number" min="1" max="${view.maxBatch}" value="${qty}"></label>
      </div>
      <div class="muted" style="margin-top:8px">Een fictieve batch gebruikt Grondstof A, Verpakking, Energie en geld. De kwaliteit (1–100) hangt af van de minigame, upgrades en personeel.</div>
      <div class="row" style="margin-top:9px"><button class="gold" data-start="${esc(bizId)}" ${busy || view.suspended ? 'disabled' : ''}>Start productie (minigame)</button>
      ${view.suspended ? '<span class="warn">Bedrijf is tijdelijk geschorst.</span>' : ''}</div>
      ${ui.getParam('prodScore') !== undefined ? `<div class="muted" style="margin-top:6px">Laatste minigame-score: ${Math.round(Number(ui.getParam('prodScore')) * 100)}%</div>` : ''}
    </div>
  </div>
  <div class="muted">Productie loopt door op de spelklok, ook als je buiten bent of slaapt. Een storing pauzeert de batch tot je repareert.</div>`;
  host.innerHTML = html;

  host.querySelector('#prodBiz')?.addEventListener('change', e => { ui.setParam('bizId', e.target.value); ui.refresh(); });
  host.querySelector('[data-goto-biz]')?.addEventListener('click', () => ui.openSection('business', {params: {bizId}}));
  host.querySelectorAll('[data-pack]').forEach(b => b.addEventListener('click', () => {
    const r = crime.buySupplies(bizId, b.dataset.pack);
    ui.setParam('prodError', r.ok ? '' : (r.reason === 'saldo' ? `Onvoldoende saldo: nog ${eur(r.short)} tekort.` : r.reason));
    ui.setParam('prodInfo', r.ok ? `${r.pack.name} gekocht.` : '');
    ui.refresh();
  }));
  host.querySelector('[data-maint]')?.addEventListener('click', () => {
    const r = crime.doMaintenance(bizId);
    ui.setParam('prodError', r.ok ? '' : (r.reason === 'saldo' ? 'Onvoldoende saldo voor onderhoud.' : r.reason));
    ui.setParam('prodInfo', r.ok ? `Onderhoud uitgevoerd (${eur(r.cost)}).` : '');
    ui.refresh();
  });
  host.querySelectorAll('[data-repair]').forEach(b => b.addEventListener('click', () => {
    const r = crime.repairMachine(bizId, b.dataset.repair);
    ui.setParam('prodError', r.ok ? '' : (r.reason === 'saldo' ? 'Onvoldoende saldo voor reparatie.' : r.reason));
    ui.refresh();
  }));
  host.querySelectorAll('[data-pause]').forEach(b => b.addEventListener('click', () => { crime.pauseProduction(bizId, b.dataset.pause); ui.refresh(); }));
  host.querySelectorAll('[data-resume]').forEach(b => b.addEventListener('click', () => { crime.resumeProduction(bizId, b.dataset.resume); ui.refresh(); }));
  host.querySelectorAll('[data-collect]').forEach(b => b.addEventListener('click', () => {
    const [mid, target] = b.dataset.collect.split(':');
    const r = crime.collectProduction(bizId, mid, target);
    ui.setParam('prodError', r.ok ? '' : (r.reason === 'vol' ? 'Doelopslag is vol.' : r.reason));
    ui.setParam('prodInfo', r.ok ? `${r.batch.productName} ×${r.batch.qty} opgehaald (kwaliteit ${r.batch.quality}).` : '');
    ui.refresh();
  }));
  host.querySelector('[data-start]')?.addEventListener('click', () => {
    if (busy) return;
    const productId = host.querySelector('#prodSel').value;
    const q = Math.max(1, Math.min(view.maxBatch, Math.floor(+host.querySelector('#prodQtyIn').value || 1)));
    ui.setParam('prodProduct', productId); ui.setParam('prodQty', q); ui.setParam('prodError', ''); ui.setParam('prodInfo', '');
    ui.startMinigame(() => {
      ui.setParam('prodBusy', false);
      ui.refresh();
    }, (score) => {
      if (score == null) return;
      ui.setParam('prodScore', score);
      const r = crime.startProduction(bizId, productId, q, score);
      if (r.ok) { ui.setParam('prodError', ''); ui.setParam('prodInfo', `Batch gestart: ${r.batch.productName} ×${r.batch.qty} · kwaliteit ${r.batch.quality}.`); }
      else ui.setParam('prodError', ({grondstof: `Onvoldoende ${r.resource}.`, saldo: `Onvoldoende saldo: nog ${eur(r.short || 0)} tekort.`, 'geen-machine': 'Geen beschikbare machine.', niveau: `Product ontgrendelt op niveau ${r.need}.`, batch: 'Ongeldige batchgrootte.', onderhoud: 'Voer eerst onderhoud uit.'}[r.reason] || ('Productie mislukt: ' + r.reason)));
      ui.refresh();
    });
  });
}

const CLAMP = v => Math.max(0, Math.min(1, v));

/** Zes korte fictieve minigames; resultaat (0–1) beïnvloedt de productkwaliteit. */
export function mountMinigame(container, gameName, onDone, registerCleanup) {
  const games = [
    {id: 'timing', name: 'Timing: stop de cursor in het groene venster'},
    {id: 'symbols', name: 'Symbolen combineren: klik de reeks in de juiste volgorde'},
    {id: 'memory', name: 'Geheugenpuzzel: onthoud de oplichtende kleuren'},
    {id: 'colors', name: 'Kleurpatronen: kies de volgende kleur'},
    {id: 'calibration', name: 'Machinekalibratie: zet alle meters in het groen'},
    {id: 'logic', name: 'Logische puzzel: kies het juiste antwoord'},
  ];
  const game = typeof gameName === 'string' ? games.find(g => g.id === gameName) || games[Math.floor(Math.random() * games.length)] : gameName;
  container.innerHTML = `<div class="mg"><h3>${esc(game.name)}</h3><div id="mgBody"></div><div class="row" style="justify-content:center;margin-top:12px"><button class="small" data-mg-cancel>Stoppen</button></div></div>`;
  const body = container.querySelector('#mgBody');
  let timer = null, finished = false, stopTiming = null;
  const cleanup = () => { if (timer) { clearInterval(timer); timer = null; } };
  registerCleanup?.(cleanup);
  const finish = score => {
    if (finished) return; finished = true; cleanup(); container.classList.remove('on');
    onDone(Math.max(0, Math.min(1, score)));
  };
  container.querySelector('[data-mg-cancel]').addEventListener('click', () => { cleanup(); container.classList.remove('on'); onDone(null); });
  const keyHandler = e => {
    if (!container.classList.contains('on')) return;
    if (e.code === 'Escape') { cleanup(); container.classList.remove('on'); onDone(null); e.stopPropagation(); }
    if (game.id === 'timing' && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); stopTiming?.(); }
  };
  window.addEventListener('keydown', keyHandler, true);
  registerCleanup?.(() => window.removeEventListener('keydown', keyHandler, true));

  if (game.id === 'timing') {
    let p = 0, dir = 1;
    body.innerHTML = `<div class="muted">Klik of druk op spatie als de gouden cursor in het groene venster staat.</div>
      <div class="mg-bar"><div class="mg-target" style="left:42%;width:16%"></div><div class="mg-cursor" style="left:0%"></div></div>
      <button class="gold" id="mgStop">STOP</button>`;
    const cur = body.querySelector('.mg-cursor');
    const speed = 0.7 + Math.random() * 0.4;
    timer = setInterval(() => {
      p += dir * speed * 0.035;
      if (p > 1) { p = 1; dir = -1; } else if (p < 0) { p = 0; dir = 1; }
      cur.style.left = (p * 100) + '%';
    }, 24);
    stopTiming = () => { if (finished) return; finish(1 - Math.abs(p - 0.5) / 0.45); };
    body.querySelector('#mgStop').addEventListener('click', () => stopTiming?.());
    window.__mgStop = () => stopTiming?.();
  } else if (game.id === 'symbols') {
    const syms = ['●', '▲', '■', '◆', '★'];
    const seq = Array.from({length: 4}, () => syms[Math.floor(Math.random() * syms.length)]);
    let idx = 0;
    body.innerHTML = `<div class="muted">Onthoud de reeks en klik de symbolen in dezelfde volgorde.</div>
      <div class="mg-pattern" style="font-size:28px">${seq.map((s, i) => `<span style="padding:4px 8px;border-radius:6px;background:${i === idx ? 'rgba(255,202,113,.25)' : 'rgba(255,255,255,.06)'}">${s}</span>`).join('')}</div>
      <div class="mg-grid">${syms.map(s => `<button data-sym="${s}">${s}</button>`).join('')}</div>`;
    body.querySelectorAll('[data-sym]').forEach(b => b.addEventListener('click', () => {
      if (finished) return;
      if (b.dataset.sym === seq[idx]) { idx++; if (idx >= seq.length) finish(1); else { body.querySelector('.mg-pattern').children[idx - 1].style.background = 'rgba(125,255,154,.22)'; body.querySelector('.mg-pattern').children[idx].style.background = 'rgba(255,202,113,.25)'; } }
      else finish(Math.max(0, (idx - 0.5) / seq.length));
    }));
  } else if (game.id === 'memory') {
    const cols = ['#ff5c5c', '#5cff8a', '#5cb8ff', '#ffd15c'];
    const seq = Array.from({length: 4}, () => Math.floor(Math.random() * 4));
    let inputIdx = 0, showing = true;
    body.innerHTML = `<div class="muted">Kijk naar de oplichtende reeks en herhaal hem daarna.</div>
      <div class="mg-grid" style="grid-template-columns:repeat(4,1fr)">${cols.map((c, i) => `<button data-col="${i}" style="height:54px;background:${c};opacity:.45"></button>`).join('')}</div>
      <div class="muted" id="mgMemInfo">Onthoud…</div>`;
    const btns = [...body.querySelectorAll('[data-col]')];
    let step = 0;
    timer = setInterval(() => {
      btns.forEach(b => b.style.opacity = .45);
      if (step < seq.length) { btns[seq[step]].style.opacity = 1; step++; }
      else { clearInterval(timer); timer = null; showing = false; body.querySelector('#mgMemInfo').textContent = 'Herhaal de reeks'; }
    }, 520);
    btns.forEach(b => b.addEventListener('click', () => {
      if (finished || showing) return;
      if (Number(b.dataset.col) === seq[inputIdx]) {
        inputIdx++;
        if (inputIdx >= seq.length) finish(1);
      } else finish(Math.max(0, (inputIdx - 0.5) / seq.length));
    }));
  } else if (game.id === 'colors') {
    const cols = ['#ff6b6b', '#ffd166', '#6ee7b7', '#7dd3fc'];
    const names = ['Rood', 'Geel', 'Groen', 'Blauw'];
    let round = 0, correct = 0;
    const nextRound = () => {
      if (round >= 3) { finish(correct / 3); return; }
      const start = Math.floor(Math.random() * 4), step = 1 + Math.floor(Math.random() * 3);
      const pattern = [0, 1, 2, 3].map(i => (start + i * step) % 4);
      const answer = (start + 4 * step) % 4;
      body.innerHTML = `<div class="muted">Welke kleur volgt logischerwijs in het patroon?</div>
        <div class="mg-pattern">${pattern.map(i => `<span class="mg-swatch" style="background:${cols[i]};cursor:default"></span>`).join('')}<span class="mg-swatch" style="background:#1a252c;border:2px dashed #ffca71"></span></div>
        <div class="mg-grid" style="grid-template-columns:repeat(4,1fr)">${cols.map((c, i) => `<button data-color="${i}" style="background:${c};height:42px;color:#111">${names[i]}</button>`).join('')}</div>`;
      body.querySelectorAll('[data-color]').forEach(b => b.addEventListener('click', () => {
        if (finished) return;
        round++;
        if (Number(b.dataset.color) === answer) correct++;
        nextRound();
      }));
    };
    nextRound();
  } else if (game.id === 'calibration') {
    const targets = [44, 58, 66];
    body.innerHTML = `<div class="muted">Zet elk van de drie fictieve meters in het groene bereik en kalibreer.</div>
      ${targets.map((t, i) => `<div style="margin:12px 0"><div class="muted">Meter ${i + 1} — doel ${t}±4</div><input type="range" min="0" max="100" value="${20 + i * 25}" data-meter="${i}" style="width:100%"></div>`).join('')}
      <button class="gold" id="mgCalib">Kalibreren</button>`;
    body.querySelector('#mgCalib').addEventListener('click', () => {
      if (finished) return;
      const vals = [...body.querySelectorAll('[data-meter]')].map(el => +el.value);
      let total = 0, ok = 0;
      targets.forEach((t, i) => { const d = Math.abs(vals[i] - t); total += Math.max(0, 1 - d / 40); if (d <= 4) ok++; });
      finish(Math.max(0, Math.min(1, total / 3 * 0.85 + (ok / 3) * 0.15)));
    });
  } else {
    const puzzles = [
      {q: '2, 4, 8, 16, …?', a: 32, opts: [24, 32, 30, 64]},
      {q: '3 + 4 × 2 = ?', a: 11, opts: [14, 10, 11, 9]},
      {q: 'A, C, F, J, …?', a: 'O', opts: ['L', 'M', 'O', 'P']},
    ];
    let i = 0, correct = 0;
    const show = () => {
      if (i >= puzzles.length) { finish(correct / puzzles.length); return; }
      const p = puzzles[i];
      body.innerHTML = `<div class="muted">Puzzel ${i + 1}/${puzzles.length}: ${esc(p.q)}</div>
        <div class="mg-grid" style="grid-template-columns:repeat(2,1fr)">${p.opts.map(o => `<button data-ans="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
      body.querySelectorAll('[data-ans]').forEach(b => b.addEventListener('click', () => {
        if (finished) return;
        if (String(b.dataset.ans) === String(p.a)) correct++;
        i++; show();
      }));
    };
    show();
  }
}
