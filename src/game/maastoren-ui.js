/* Maastoren-UI (DOM): liftpaneel, makelaarsbrochure met plattegrond, liftrit en slaapovergang.
   Geen wereldimports: units/stops/eigendom komen als parameters binnen (importregel game → engine/config). */
import './maastoren-ui.css';

const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const num = (n, d = 0) => Number(n).toLocaleString('nl-NL', {minimumFractionDigits: d, maximumFractionDigits: d});

/** Plattegrond (SVG) van een unit uit de layoutdata: voorgevel (uitzicht) boven. */
export function planSvg(U, {width = 520} = {}) {
  const pad = 1.4, W = U.hw * 2 + pad * 2, H = U.hd * 2 + pad * 2 + 1.2, X = u => u + U.hw + pad, Y = v => v + U.hd + pad + 1.2;
  const k = width / W, parts = [];
  parts.push(`<rect x="${X(-U.hw)}" y="${Y(-U.hd)}" width="${U.hw * 2}" height="${U.hd * 2}" fill="#fbf8f1"/>`);
  if (U.privV !== undefined) parts.push(`<rect x="${X(-U.hw)}" y="${Y(-U.hd)}" width="${U.hw * 2}" height="${U.privV + U.hd}" fill="#f4ead6"/>`);
  for (const b of U.boxes || []) parts.push(`<rect x="${X(Math.min(b[0], b[2]))}" y="${Y(Math.min(b[1], b[3]))}" width="${Math.abs(b[2] - b[0])}" height="${Math.abs(b[3] - b[1])}" rx=".08" fill="#d9d2c3" stroke="#8b8577" stroke-width=".05"/>`);
  // buitenwanden: glas (blauw) of dicht (zwart)
  const sides = {'-v': [-U.hw, -U.hd, U.hw, -U.hd], '+v': [-U.hw, U.hd, U.hw, U.hd], '-u': [-U.hw, -U.hd, -U.hw, U.hd], '+u': [U.hw, -U.hd, U.hw, U.hd]};
  for (const [k2, [a, b, c, d]] of Object.entries(sides)) {
    const glass = (U.windows || []).includes(k2);
    parts.push(`<line x1="${X(a)}" y1="${Y(b)}" x2="${X(c)}" y2="${Y(d)}" stroke="${glass ? '#5fa9cc' : '#222'}" stroke-width="${glass ? .16 : .28}" stroke-linecap="square"/>`);
  }
  for (const [a, b, c, d] of U.walls || []) parts.push(`<line x1="${X(a)}" y1="${Y(b)}" x2="${X(c)}" y2="${Y(d)}" stroke="#222" stroke-width=".16" stroke-linecap="square"/>`);
  // lift
  if (U.lift) parts.push(`<rect x="${X(U.lift.u - .75)}" y="${Y(U.hd - .02)}" width="1.5" height=".5" fill="#2a2d30"/><text x="${X(U.lift.u)}" y="${Y(U.hd) + 1.05}" font-size=".55" text-anchor="middle" fill="#55585a" font-weight="700">LIFT</text>`);
  for (const r of U.rooms || []) if (r.name !== 'Lift') parts.push(`<text x="${X(r.u)}" y="${Y(r.v)}" font-size="${U.hd > 8 ? .52 : .42}" text-anchor="middle" fill="#3d4043" font-family="Arial" font-weight="600">${esc(r.name)}</text>`);
  // maatvoering + noord-/uitzichtpijl
  parts.push(`<g stroke="#8b8577" stroke-width=".04"><line x1="${X(-U.hw)}" y1="${Y(-U.hd) - .7}" x2="${X(U.hw)}" y2="${Y(-U.hd) - .7}"/><line x1="${X(-U.hw)}" y1="${Y(-U.hd) - .9}" x2="${X(-U.hw)}" y2="${Y(-U.hd) - .5}"/><line x1="${X(U.hw)}" y1="${Y(-U.hd) - .9}" x2="${X(U.hw)}" y2="${Y(-U.hd) - .5}"/></g>`);
  parts.push(`<text x="${X(0)}" y="${Y(-U.hd) - .95}" font-size=".45" text-anchor="middle" fill="#6d6a62" font-family="Arial">${num(U.hw * 2, 1)} m · uitzicht ↑</text>`);
  parts.push(`<text x="${X(U.hw) + .55}" y="${Y(0)}" font-size=".45" text-anchor="middle" fill="#6d6a62" font-family="Arial" transform="rotate(90 ${X(U.hw) + .55} ${Y(0)})">${num(U.hd * 2, 1)} m</text>`);
  return `<svg viewBox="0 0 ${W} ${H}" width="${width}" height="${Math.round(H * k)}" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`;
}

export function createMaastorenUI({units, stops, properties, wallet, formatEuro, sound = {}, onRide, onBuy, onOpen, onClose}) {
  const layer = document.createElement('div'); layer.className = 'mt-layer'; layer.id = 'mtLayer';
  layer.innerHTML = '<div class="mt-dim"></div><div class="mt-host"></div>';
  const ride = document.createElement('div'); ride.className = 'mt-ride'; ride.id = 'mtRide';
  ride.innerHTML = '<div class="mt-disp"><span class="mt-arrow">▲</span><span class="mt-num">0</span></div><div class="mt-dest"></div><div class="mt-k">MAASTOREN</div>';
  document.body.append(layer, ride);
  const host = layer.querySelector('.mt-host');
  layer.querySelector('.mt-dim').addEventListener('click', () => close());
  let open = null, sel = 0, here = null, busy = false;

  function show(html, kind) {
    host.innerHTML = html; open = kind; layer.classList.add('on'); onOpen?.();
    host.querySelector('.mt-x')?.addEventListener('click', () => close());
  }
  function close() {
    if (!open) return; open = null; layer.classList.remove('on'); onClose?.();
    setTimeout(() => { if (!open) host.innerHTML = ''; }, 260);
  }
  const statusOf = st => {
    if (st.key === here) return {cls: 'here', label: 'U bent hier'};
    if (!st.property) return {cls: '', label: ''};
    const p = properties.get(st.property);
    return properties.owns(st.property) ? {cls: 'own', label: properties.home === st.property ? 'Thuis' : 'Eigendom'} : {cls: 'sale', label: 'Te koop', price: p.price};
  };
  function openLift(currentKey) {
    here = currentKey;
    const list = [...stops].reverse();
    sel = Math.max(0, list.findIndex(s => s.key !== here));
    const rows = list.map((st, i) => {
      const s = statusOf(st), p = st.property ? properties.get(st.property) : null, U = units[st.unit];
      const meta = p ? `${num(p.area)} m² · ${p.bedrooms} slaapk. · ${num(U.floor, 0)} m hoogte` : 'Entree · receptie · Wilhelminakade';
      return `<li class="mt-stop ${s.cls === 'here' ? 'here' : ''}" data-i="${i}"><span class="mt-btn">${esc(st.floorLabel)}</span>
        <div><div class="mt-name">${esc(st.label)}</div><div class="mt-meta">${meta}</div></div>
        <div class="mt-tag ${s.cls}">${esc(s.label)}${s.price ? `<b>${formatEuro(s.price)}</b>` : ''}</div></li>`;
    }).join('');
    show(`<div class="mt-card mt-lift"><button class="mt-x" aria-label="Sluiten">✕</button>
      <div class="mt-head"><div class="mt-tower"><i style="height:100%;width:44%"></i><i style="height:66%;width:46%;left:54%"></i></div>
      <div><div class="mt-kicker">Maastoren · Lift</div><div class="mt-title">Kies een verdieping</div><div class="mt-sub">Wilhelminakade 1 · 164,75 m · 44 verdiepingen</div></div></div>
      <ul class="mt-stops">${rows}</ul>
      <div class="mt-foot"><span><kbd>↑</kbd><kbd>↓</kbd> kiezen <kbd>Enter</kbd> gaan <kbd>Esc</kbd> sluiten</span><span>Saldo <span class="mt-bal">${wallet.format()}</span></span></div></div>`, 'lift');
    host.querySelectorAll('.mt-stop').forEach(li => {
      li.addEventListener('click', () => choose(list[+li.dataset.i]));
      li.addEventListener('mouseenter', () => { sel = +li.dataset.i; mark(); });
    });
    mark();
    function mark() { host.querySelectorAll('.mt-stop').forEach((li, i) => li.classList.toggle('sel', i === sel)); }
    openLift.mark = mark; openLift.list = list;
  }
  function choose(st) {
    if (!st || st.key === here || busy) return;
    sound.click?.();
    if (st.property && !properties.owns(st.property)) return openBrochure(st.property, st);
    close(); onRide?.(st.key, {visit: false});
  }
  function openBrochure(id, st) {
    const p = properties.get(id), U = units[(st || stops.find(s => s.property === id)).unit];
    const owned = properties.owns(id), can = wallet.canAfford(p.price);
    show(`<div class="mt-card mt-bro"><button class="mt-x" aria-label="Sluiten">✕</button>
      <div class="mt-plan"><div class="mt-kicker">Plattegrond · ${esc(p.address.split(',')[1]?.trim() || '')}</div>${planSvg(U)}
        <div class="mt-legend"><span><i></i>Glazen gevel</span><span><i class="w"></i>Wand</span><span>Plafond ${num(p.ceiling, 1)} m</span></div></div>
      <div class="mt-info"><div class="mt-kicker">${esc(p.building)} · ${owned ? 'In eigendom' : 'Te koop'}</div>
        <div class="mt-title">${esc(p.name)}</div><div class="mt-sub">${esc(p.tagline)} — ${esc(p.address)}</div>
        <div class="mt-price"><b>${formatEuro(p.price)}</b><span>k.k. · direct beschikbaar · gemeubileerd</span></div>
        <div class="mt-specs"><div><b>${num(p.area)} m²</b><span>Woonopp.</span></div><div><b>${p.rooms}</b><span>Kamers</span></div><div><b>${p.bedrooms}</b><span>Slaapkamers</span></div>
          <div><b>${p.bathrooms}</b><span>Badkamers</span></div><div><b>${num(p.ceiling, 1)} m</b><span>Plafond</span></div><div><b>${num(U.floor, 0)} m</b><span>Hoogte</span></div></div>
        <div class="mt-view">${esc(p.view)}</div>
        <ul class="mt-feat">${p.features.map(f => `<li>${esc(f)}</li>`).join('')}</ul>
        ${owned ? '<div class="mt-owned">✓ DE SLEUTELS ZIJN VAN JOU</div>' : ''}
        <div class="mt-actions">
          ${owned ? '<button class="mt-cta gold" data-a="go">Naar je woning</button>' : `<button class="mt-cta gold" data-a="buy" ${can ? '' : 'disabled'}>Kopen — ${formatEuro(p.price)}</button><button class="mt-cta" data-a="visit">Bezichtigen</button>`}
          <button class="mt-cta" data-a="back">Terug</button></div>
        <div class="mt-note">${owned || can ? '' : `Nog ${formatEuro(p.price - wallet.balance)} tekort — saldo ${wallet.format()}.`}</div></div></div>`, 'brochure');
    const note = host.querySelector('.mt-note');
    host.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => {
      const a = b.dataset.a;
      if (a === 'back') { sound.click?.(); openLift(here); }
      else if (a === 'visit') { close(); onRide?.(stops.find(s => s.property === id).key, {visit: true}); }
      else if (a === 'go') { close(); onRide?.(stops.find(s => s.property === id).key, {visit: false}); }
      else if (a === 'buy') {
        const r = onBuy?.(id);
        if (r?.ok) openBrochure(id, st);
        else { note.textContent = r?.reason === 'saldo' ? `Onvoldoende saldo: nog ${formatEuro(r.short)} tekort.` : 'Kopen lukt niet.'; note.className = 'mt-note'; }
      }
    }));
  }
  /** Liftrit: zwart scherm met verdiepingsteller; `mid` op het moment dat het beeld dicht is. */
  function rideTo({from, to, label, duration = 2600, floorAt, mid, done}) {
    busy = true;
    const numEl = ride.querySelector('.mt-num'), arr = ride.querySelector('.mt-arrow');
    arr.textContent = to >= from ? '▲' : '▼'; ride.querySelector('.mt-dest').textContent = label; numEl.textContent = from;
    ride.classList.add('on'); sound.ding?.();
    const t0 = performance.now() + 350; let midDone = false;
    const tick = () => {
      const t = (performance.now() - t0) / duration;
      if (!midDone && t >= 0) { midDone = true; mid?.(); }
      numEl.textContent = floorAt(from, to, Math.max(0, t));
      if (t < 1) requestAnimationFrame(tick);
      else { sound.ding?.(); setTimeout(() => { ride.classList.remove('on'); busy = false; done?.(); }, 250); }
    };
    requestAnimationFrame(tick);
  }
  /** Overgang met tekst (slapen). */
  function fade(title, sub, mid, ms = 2200) {
    busy = true;
    ride.querySelector('.mt-disp').style.display = 'none';
    ride.querySelector('.mt-dest').textContent = title; ride.querySelector('.mt-k').textContent = sub;
    ride.classList.add('on');
    setTimeout(() => mid?.(), 400);
    setTimeout(() => { ride.classList.remove('on'); busy = false; setTimeout(() => { ride.querySelector('.mt-disp').style.display = ''; ride.querySelector('.mt-k').textContent = 'MAASTOREN'; }, 400); }, ms);
  }
  function key(e) {
    if (!open) return false;
    if (e.code === 'Escape') { close(); return true; }
    if (open === 'lift') {
      const list = openLift.list;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') { sel = Math.min(list.length - 1, sel + 1); openLift.mark(); return true; }
      if (e.code === 'ArrowUp' || e.code === 'KeyW') { sel = Math.max(0, sel - 1); openLift.mark(); return true; }
      if (e.code === 'Enter' || e.code === 'KeyE' || e.code === 'Space') { choose(list[sel]); return true; }
    }
    return true; // overige toetsen niet naar het spel
  }
  return {openLift, openBrochure, close, rideTo, fade, key, get isOpen() { return !!open; }, get busy() { return busy; }, get view() { return open; }};
}
