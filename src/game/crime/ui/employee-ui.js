import {esc, eur, statusLabel} from './util.js';
import {EMPLOYEE_ROLES, employeeHireCost} from '../employees.js';

export function renderEmployees(host, ctx) {
  const {crime, ui} = ctx;
  const owned = crime.businessList().filter(b => b.owned);
  if (!owned.length) {
    host.innerHTML = `<div class="card"><h3>Personeel</h3><div class="muted">Je hebt nog geen bedrijfsruimte. Koop eerst een pand via Zaken.</div></div>`;
    return;
  }
  const bizId = ui.getParam('empBiz') && owned.some(b => b.id === ui.getParam('empBiz')) ? ui.getParam('empBiz') : owned[0].id;
  const view = crime.businessView(bizId);
  const staff = crime.employeeList(bizId);
  const unlocked = (crime.state.level || 1) >= 5;
  const candidates = unlocked ? crime.getCandidates(bizId) : [];
  const selCand = ui.getParam('candId', null);
  const cand = candidates.find(c => c.id === selCand) || null;
  const error = ui.getParam('empError', '');
  const info = ui.getParam('empInfo', '');
  let html = `<div class="row" style="margin-bottom:10px">
    <label class="f">Bedrijfsruimte<select id="empBizSel">${owned.map(b => `<option value="${esc(b.id)}" ${b.id === bizId ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
    <span class="pill">Personeel ${staff.length}/${view.staffCapacity}</span>
    <span class="muted">${unlocked ? '' : 'Personeelsmanagement ontgrendelt op niveau 5.'}</span>
  </div>`;
  if (error) html += `<div class="warn" style="margin-bottom:8px">${esc(error)}</div>`;
  if (info) html += `<div class="money" style="margin-bottom:8px">${esc(info)}</div>`;
  html += `<div class="grid g2">
    <div class="card"><h4>Medewerkers in dienst</h4>
      <div class="list">${staff.length ? staff.map(e => `<div class="item machine"><div style="flex:1">
        <div class="spread"><div class="ti">${esc(e.name)} · ${esc(e.roleName)} <span class="pill ${e.status === 'ziek' ? 'red' : 'green'}">${esc(statusLabel(e.status))}</span></div><span class="money">${eur(e.salary)}/week</span></div>
        <div class="su">${esc(e.personality)} · ${e.age} jaar · vaardigheid ${e.skill} · ervaring ${e.experience}</div>
        <div class="row" style="margin-top:5px">
          <span class="pill">Betrouwbaarheid ${e.reliability}</span><span class="pill">Loyaliteit ${e.loyalty}</span><span class="pill">Motivatie ${e.motivation}</span>
          <span class="pill">Energie ${e.energy}</span><span class="pill">Gezondheid ${e.health}</span><span class="pill">Stress ${e.stress}</span>
        </div>
        <div class="row" style="margin-top:7px">
          <button class="small" data-emp-act="praise:${esc(e.id)}">Prikkel</button>
          <button class="small" data-emp-act="raise:${esc(e.id)}">Salaris +8%</button>
          <button class="small" data-emp-act="train:${esc(e.id)}">Opleiden (€120)</button>
          <button class="small" data-emp-act="promote:${esc(e.id)}">Promoveer</button>
          <button class="small" data-emp-act="conflict:${esc(e.id)}">Bemiddel conflict</button>
          <button class="small red" data-emp-act="fire:${esc(e.id)}">Ontslaan</button>
        </div>
        <label class="f" style="margin-top:6px">Werk toewijzen<select data-emp-task="${esc(e.id)}">
          ${['', 'productie', 'magazijn', 'klantenservice', 'transport'].map(t => `<option value="${t}" ${e.task === t ? 'selected' : ''}>${t || 'Algemeen'}</option>`).join('')}
        </select></label>
      </div></div>`).join('') : '<div class="muted">Nog geen medewerkers. Bekijk kandidaten rechts.</div>'}</div>
    </div>
    <div class="card"><h4>Sollicitanten</h4>
      ${unlocked ? `<div class="row" style="margin-bottom:7px"><button class="small" data-reroll="${esc(bizId)}">Nieuwe kandidaten</button><span class="muted">Maximaal ${view.staffCapacity} medewerkers</span></div>
      <div class="list">${candidates.length ? candidates.map(c => `<div class="item ${cand?.id === c.id ? 'sel' : ''}" data-cand="${esc(c.id)}" style="align-items:flex-start">
        <div><div class="ti">${esc(c.name)} · ${esc(c.roleName)}</div>
        <div class="su">${c.age} jaar · ${esc(c.personality)} · vaardigheid ${c.skill} · betrouwbaarheid ${c.reliability} · loyaliteit ${c.loyalty}</div>
        <div class="su">Salaris ${eur(c.salary)}/week · aannamekosten ${eur(employeeHireCost(c))}</div></div>
      </div>`).join('') : '<div class="muted">Geen kandidaten. Vraag nieuwe kandidaten aan.</div>'}</div>
      ${cand ? `<div class="card" style="margin-top:9px;border-color:rgba(255,202,113,.5)">
        <h4>Sollicitatiegesprek · ${esc(cand.name)}</h4>
        <div class="muted">Functie: ${esc(cand.roleName)} · energie ${cand.energy} · gezondheid ${cand.health} · motivatie ${cand.motivation} · stress ${cand.stress}</div>
        <div class="dialogue">“${esc(interviewLine(cand))}”</div>
        <div class="row"><button class="gold" data-hire="${esc(cand.id)}" ${staff.length >= view.staffCapacity ? 'disabled' : ''}>Aannemen — ${eur(employeeHireCost(cand))}</button>
        <span class="muted">${staff.length >= view.staffCapacity ? 'Personeelsruimte vol.' : 'Na aanname ontvang je wekelijks de salarisrekening.'}</span></div>
      </div>` : ''}` : `<div class="muted">Niveau 5 vereist (huidig niveau ${crime.state.level}).</div>`}
    </div>
  </div>
  <div class="muted" style="margin-top:9px">Functies: ${EMPLOYEE_ROLES.map(r => `${r.name} (${esc(r.description)})`).join(' · ')}</div>`;
  host.innerHTML = html;

  host.querySelector('#empBizSel')?.addEventListener('change', e => { ui.setParam('empBiz', e.target.value); ui.setParam('candId', null); ui.refresh(); });
  host.querySelector('[data-reroll]')?.addEventListener('click', () => { crime.rerollCandidates(bizId); ui.setParam('candId', null); ui.refresh(); });
  host.querySelectorAll('[data-cand]').forEach(el => el.addEventListener('click', () => { ui.setParam('candId', el.dataset.cand); ui.refresh(); }));
  host.querySelector('[data-hire]')?.addEventListener('click', () => {
    const r = crime.hireEmployee(bizId, cand);
    ui.setParam('empError', r.ok ? '' : ({vol: 'Personeelsruimte is vol.', saldo: `Onvoldoende saldo: nog ${eur(r.short)} tekort.`, niveau: 'Niveau 5 vereist.'}[r.reason] || r.reason));
    if (r.ok) { ui.setParam('empInfo', `${r.employee.name} aangenomen als ${r.employee.roleName}.`); ui.setParam('candId', null); }
    ui.refresh();
  });
  host.querySelectorAll('[data-emp-act]').forEach(b => b.addEventListener('click', () => {
    const [act, id] = b.dataset.empAct.split(':');
    let r;
    if (act === 'praise') r = crime.praiseEmployee(id);
    else if (act === 'raise') r = crime.raiseSalary(id);
    else if (act === 'train') r = crime.trainEmployee(id);
    else if (act === 'promote') r = crime.promoteEmployee(id);
    else if (act === 'conflict') r = crime.resolveEmployeeConflict(id, 'mediate');
    else if (act === 'fire') r = crime.fireEmployee(id);
    ui.setParam('empError', r?.ok ? '' : ({saldo: 'Onvoldoende saldo.', ervaring: 'Nog niet genoeg ervaring voor promotie.', 'max-functie': 'Hoogste functie bereikt.'}[r?.reason] || r?.reason || 'Actie mislukt.'));
    if (r?.ok) ui.setParam('empInfo', 'Actie uitgevoerd.');
    else ui.setParam('empInfo', '');
    ui.refresh();
  }));
  host.querySelectorAll('[data-emp-task]').forEach(sel => sel.addEventListener('change', () => { crime.assignEmployee(sel.dataset.empTask, sel.value || null); ui.refresh(); }));
}

function interviewLine(c) {
  if (c.personality === 'loyalistisch') return 'Ik blijf graag lang bij een baas die goed voor zijn mensen zorgt.';
  if (c.personality === 'agressief') return 'Ik werk hard, maar ik wil wel duidelijk weten waar ik aan toe ben.';
  if (c.personality === 'zakelijk') return 'Mijn ervaring is inzetbaar; laten we duidelijke afspraken maken over taken en salaris.';
  if (c.personality === 'nerveus') return 'Ik hoop dat het hier rustig is… ik doe mijn best om alles goed te doen.';
  if (c.personality === 'onbetrouwbaar') return 'Zeker, ik ben super gemotiveerd. Eh… meestal dan.';
  return 'Ik wil graag laten zien wat ik kan en ben bereid bij te leren.';
}
