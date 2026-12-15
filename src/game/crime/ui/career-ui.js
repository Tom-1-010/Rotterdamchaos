import {esc, eur, pct} from './util.js';
import {CRIME_CONFIG} from '../crime-config.js';
import {MISSIONS, chapterTitle} from '../data/missions.js';

export function renderCareer(host, ctx) {
  const {crime, ui} = ctx;
  const c = crime.careerSummary();
  const m = crime.missionsView();
  const factions = crime.factionsView();
  const sum = crime.summary();
  const next = c.progress.next;
  const s = c.stats;
  const reqRows = next ? [
    ['XP', s.xp, next.xp], ['Afgeronde opdrachten', s.missions, next.missions],
    ['Reputatie', Math.round(s.reputation * 10) / 10, next.rep], ['Bedrijfsruimtes', s.businesses, next.businesses],
    ['Carrière-omzet', Math.round(s.profit), next.profit],
  ] : [];
  const html = `
    <div class="grid g2" style="margin-bottom:10px">
      <div class="card"><div class="spread"><div><div class="muted">Carrièreniveau ${c.level}</div><h3 style="margin:2px 0;font-size:19px">${esc(c.levelName)}</h3></div>
        <span class="pill gold">${esc(c.levelName)}</span></div>
        <div class="progress-row" style="grid-template-columns:90px 1fr 50px"><span class="muted">Voortgang</span><div class="bar"><i style="width:${c.progress.percent}%"></i></div><span>${c.progress.percent}%</span></div>
        ${next ? `<div class="list" style="margin-top:8px">${reqRows.map(([label, have, need]) => `<div class="item"><span>${esc(label)}</span><span class="pill ${have >= need ? 'green' : ''}">${have} / ${need}</span></div>`).join('')}</div>` : '<div class="muted" style="margin-top:8px">Hoogste niveau bereikt.</div>'}
        <div class="row" style="margin-top:8px">${c.unlocked.products.map(p => `<span class="pill gold">Product: ${esc(p.name)}</span>`).join('')}${c.unlocked.businesses.map(b => `<span class="pill">Pand: ${esc(b.name)}</span>`).join('')}</div>
      </div>
      <div class="card"><h4>Reputatie & status</h4>
        <div class="progress-row" style="grid-template-columns:110px 1fr 34px"><span class="muted">Straat</span><div class="bar"><i style="width:${Math.round(sum.reputation.street)}%"></i></div><span>${Math.round(sum.reputation.street)}</span></div>
        <div class="progress-row" style="grid-template-columns:110px 1fr 34px"><span class="muted">Zakelijk</span><div class="bar"><i style="width:${Math.round(sum.reputation.business)}%"></i></div><span>${Math.round(sum.reputation.business)}</span></div>
        <div class="progress-row" style="grid-template-columns:110px 1fr 34px"><span class="muted">Betrouwbaar</span><div class="bar"><i style="width:${Math.round(sum.reputation.reliability)}%"></i></div><span>${Math.round(sum.reputation.reliability)}</span></div>
        <div class="progress-row" style="grid-template-columns:110px 1fr 34px"><span class="muted">Klanttevredenheid</span><div class="bar green"><i style="width:${Math.round(sum.satisfaction)}%"></i></div><span>${Math.round(sum.satisfaction)}</span></div>
        <div class="progress-row" style="grid-template-columns:110px 1fr 34px"><span class="muted">Verdenking</span><div class="bar red"><i style="width:${Math.round(sum.suspicion)}%"></i></div><span>${Math.round(sum.suspicion)}</span></div>
        <div class="progress-row" style="grid-template-columns:110px 1fr 34px"><span class="muted">Bekendheid</span><div class="bar red"><i style="width:${Math.round(sum.notoriety)}%"></i></div><span>${Math.round(sum.notoriety)}</span></div>
        <div class="row" style="margin-top:6px"><span class="pill ${sum.witness.level >= 2 ? 'red' : 'gold'}">${esc(sum.witness.label)}</span><span class="pill">Klanten met relatie: ${s.relations}</span><span class="pill">Keuzes: ${s.choices}</span></div>
      </div>
    </div>
    <div class="grid g2">
      <div class="card"><h4>Verhaallijn · ${m.completedCount}/${m.total}</h4>
        <div class="grid g2" style="gap:5px">${Array.from({length: 10}, (_, i) => {
          const ch = i + 1;
          const total = MISSIONS.filter(x => x.chapter === ch).length;
          const done = MISSIONS.filter(x => x.chapter === ch && m.completed.includes(x.id)).length;
          return `<div class="item" style="padding:6px 8px"><div><div class="ti" style="font-size:12px">H${ch} · ${esc(chapterTitle(ch))}</div></div><span class="pill ${done === total ? 'green' : m.unlockedChapter >= ch ? 'gold' : ''}">${done}/${total}</span></div>`;
        }).join('')}</div>
        ${m.ending ? `<div class="dialogue" style="margin-top:8px"><b>${esc(m.ending.title)}</b><br>${esc(m.ending.text)}</div>` : ''}
        ${Object.keys(m.choices).length ? `<div class="muted" style="margin-top:6px">Gemaakte keuzes: ${Object.entries(m.choices).map(([k, v]) => `${esc(k)}=${esc(v)}`).join(' · ')}</div>` : ''}
      </div>
      <div class="card"><h4>Rivaliserende groepen</h4>
        <div class="list">${factions.map(f => {
          const rel = Math.round(f.relation);
          return `<div class="item machine"><div style="flex:1"><div class="spread"><div class="ti"><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${esc(f.color)};margin-right:5px"></span>${esc(f.name)} <span class="pill">${esc(f.relationLabel)}</span></div><span class="muted">relatie ${rel} · invloed ${Math.round(f.influence)} · economie ${Math.round(f.economy)}</span></div>
            <div class="su">${esc(f.identity)}</div>
            <div class="su">Leiders/contacten: ${esc(f.keyContacts.join(', '))} · ${esc(f.story)}</div>
            <div class="row" style="margin-top:6px">
              <button class="small" data-fact="${esc(f.id)}:cooperate">Samenwerken</button>
              <button class="small" data-fact="${esc(f.id)}:negotiate">Onderhandelen</button>
              <button class="small" data-fact="${esc(f.id)}:ignore">Negeren</button>
              <button class="small red" data-fact="${esc(f.id)}:conflict">Conflict</button>
            </div></div></div>`;
        }).join('')}</div>
      </div>
    </div>
    <div class="card" style="margin-top:10px"><h4>Ontgrendelingen per niveau</h4>
      <div class="list">${CRIME_CONFIG.career.levels.map(r => `<div class="item"><span><b>${r.level} · ${esc(CRIME_CONFIG.career.levelNames[r.level - 1])}</b> ${r.level <= c.level ? '✓' : ''}</span><span class="muted">XP ${r.xp} · opdrachten ${r.missions} · rep ${r.rep} · panden ${r.businesses}${r.profit ? ` · omzet €${r.profit}` : ''}</span></div>`).join('')}</div>
    </div>
    ${ui.getParam('careerMsg') ? `<div class="warn" style="margin-top:8px">${esc(ui.getParam('careerMsg'))}</div>` : ''}`;
  host.innerHTML = html;
  host.querySelectorAll('[data-fact]').forEach(b => b.addEventListener('click', () => {
    const [id, action] = b.dataset.fact.split(':');
    const r = crime.factionRelation(id, action);
    ui.setParam('careerMsg', r.ok ? r.note : (r.reason || 'Actie mislukt.'));
    ui.refresh();
  }));
}
