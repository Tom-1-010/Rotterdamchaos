/* Personeel & management (fictieve bedrijfsfuncties). Aannemen, ontslaan,
   salaris, opleiden, promoveren en lichtgewicht achtergrondsimulatie. Puur. */
import {CRIME_CONFIG, nextRng, rngInt, rngPick} from './crime-config.js';
import {CUSTOMER_NAMES} from './data/contacts.js';
import {pickDialogue} from './data/dialogues.js';
import {getBusinessDef, getOwnedBusiness, businessEffects} from './businesses.js';
import {payCost} from './transactions.js';
import {addXp} from './career.js';

export const EMPLOYEE_ROLES = [
  {id: 'assistent', name: 'Assistent', salary: 45, description: 'Algemene ondersteuning; kleine kwaliteits- en snelheidsbonus.', effects: {quality: 2, speed: 0.03}},
  {id: 'magazijn', name: 'Magazijnmedewerker', salary: 60, description: 'Houdt opslag en voorraad op orde (+10 opslag, minder fouten).', effects: {storage: 10, reliability: 0.05}},
  {id: 'productie', name: 'Productiemedewerker', salary: 85, description: 'Bedient fictieve machines: +kwaliteit en +snelheid.', effects: {quality: 5, speed: 0.06, reliability: 0.04}},
  {id: 'manager', name: 'Bedrijfsleider', salary: 140, description: 'Stuurt het team aan: extra kwaliteit, snelheid en motivatie.', effects: {quality: 3, speed: 0.08, reliability: 0.06, market: 0.02}},
  {id: 'administratie', name: 'Administratief medewerker', salary: 75, description: 'Houdt de administratie bij: lagere kosten en betere betrouwbaarheid.', effects: {reliability: 0.06, costDiscount: 0.04}},
  {id: 'chauffeur', name: 'Chauffeur (abstract)', salary: 70, description: 'Verzorgt fictief transport: betere klantafhandeling en minder risico.', effects: {market: 0.04, risk: 0.04}},
];
export const ROLE_BY_ID = new Map(EMPLOYEE_ROLES.map(r => [r.id, r]));
const SURNAMES = ['de Boer', 'Bakker', 'Visser', 'Smit', 'Meijer', 'Mulder', 'de Groot', 'Bos', 'Vos', 'Peters', 'Hendriks', 'Dekker', 'Brouwer', 'van Leeuwen', 'Koster', 'Prins'];
const PERSONALITIES = ['vriendelijk', 'ongeduldig', 'achterdochtig', 'spontaan', 'arrogant', 'nerveus', 'agressief', 'rustig', 'zakelijk', 'onbetrouwbaar', 'loyalistisch', 'opportunistisch'];

export function ensureEmployees(state) {
  state.employees ??= {};
  return state.employees;
}

export function staffCapacityFor(bizId, def, biz) {
  return businessEffects(def, biz).staffCapacity;
}

export function staffForBusiness(state, bizId) {
  return Object.values(ensureEmployees(state)).filter(e => e && e.businessId === bizId && e.status !== 'ontslagen');
}

export function activeStaffForBusiness(state, bizId, clock = null) {
  const now = clock ?? state.clock ?? 0;
  return staffForBusiness(state, bizId).filter(e => e.status === 'actief' || (e.status === 'ziek' && (e.sickUntil || 0) <= now));
}

export function generateCandidates(state, bizId, count = CRIME_CONFIG.employees.maxCandidates, roleHint = null) {
  ensureEmployees(state);
  const def = getBusinessDef(bizId);
  const roleIds = EMPLOYEE_ROLES.map(r => r.id);
  const out = [];
  for (let i = 0; i < count; i++) {
    const role = ROLE_BY_ID.get(roleHint || rngPick(state, roleIds));
    const personality = rngPick(state, PERSONALITIES);
    const skill = rngInt(state, 22, 68);
    const loyalty = Math.max(15, Math.min(95, rngInt(state, 28, 78) + (personality === 'loyalistisch' ? 18 : personality === 'onbetrouwbaar' ? -20 : 0)));
    const reliability = Math.max(20, Math.min(95, rngInt(state, 35, 82) + (personality === 'zakelijk' ? 8 : personality === 'onbetrouwbaar' ? -15 : 0)));
    const salaryBase = role.salary;
    const salary = Math.round(salaryBase * (0.8 + (skill / 100) * 0.45 + nextRng(state) * 0.15));
    out.push({
      id: 'cand:' + (state.seq++), name: rngPick(state, CUSTOMER_NAMES) + ' ' + rngPick(state, SURNAMES),
      age: rngInt(state, 21, 54), role: role.id, roleName: role.name, personality,
      salary, salaryBase, skill, experience: rngInt(state, 0, 5), reliability, loyalty,
      energy: rngInt(state, 65, 95), health: rngInt(state, 80, 100), motivation: rngInt(state, 55, 92),
      stress: rngInt(state, 10, 45), note: def ? `Solliciteert voor ${def.name}` : '',
    });
  }
  return out;
}

export function employeeHireCost(candidate) {
  return Math.round(candidate.salary * CRIME_CONFIG.economy.hireFeeFactor);
}

export function hireEmployee(state, wallet, bizId, candidate) {
  const def = getBusinessDef(bizId), biz = getOwnedBusiness(state, bizId);
  if (!def || !biz) return {ok: false, reason: 'geen-eigendom'};
  if (!candidate || !ROLE_BY_ID.has(candidate.role)) return {ok: false, reason: 'ongeldige-kandidaat'};
  if ((state.level || 1) < 5) return {ok: false, reason: 'niveau', need: 5};
  const cap = staffCapacityFor(bizId, def, biz);
  if (staffForBusiness(state, bizId).length >= cap) return {ok: false, reason: 'vol', capacity: cap};
  const hireCost = employeeHireCost(candidate);
  if (!wallet.canAfford(hireCost)) return {ok: false, reason: 'saldo', short: Math.max(0, hireCost - wallet.balance)};
  const pay = payCost(state, wallet, hireCost, `aanname ${candidate.name}`, {category: 'personeel', type: 'aanname'});
  if (!pay.ok) return pay;
  const now = state.clock || 0;
  const emp = {
    id: 'emp:' + (state.seq++), name: candidate.name, age: candidate.age, role: candidate.role, roleName: candidate.roleName,
    personality: candidate.personality, salary: candidate.salary, experience: candidate.experience || 0,
    reliability: candidate.reliability, loyalty: candidate.loyalty, energy: candidate.energy, health: candidate.health,
    motivation: candidate.motivation, stress: candidate.stress ?? 20, skill: candidate.skill,
    businessId: bizId, status: 'actief', hiredAt: now, lastSalaryDay: Math.floor(now / 1440) + 1,
    lastTick: now, sickUntil: 0, task: null, praiseCount: 0, warnings: 0,
  };
  ensureEmployees(state)[emp.id] = emp;
  const lvl = addXp(state, CRIME_CONFIG.career.xp.hire);
  return {ok: true, employee: emp, hireCost, levelUp: lvl.up};
}

export function fireEmployee(state, wallet, employeeId, reason = 'ontslag') {
  const emp = ensureEmployees(state)[employeeId];
  if (!emp) return {ok: false, reason: 'onbekend'};
  const severance = Math.round(emp.salary * CRIME_CONFIG.employees.fireSeveranceDays / 7);
  const paid = wallet?.take ? wallet.take(severance, `ontslagvergoeding ${emp.name}`) : 0;
  emp.status = 'ontslagen';
  emp.firedAt = state.clock || 0;
  delete state.employees[employeeId];
  return {ok: true, employee: emp, severance: paid, reason};
}

export function setEmployeeSalary(state, employeeId, newSalary) {
  const emp = ensureEmployees(state)[employeeId];
  if (!emp) return {ok: false, reason: 'onbekend'};
  const s = Math.round(Number(newSalary));
  if (!Number.isFinite(s) || s < 20 || s > 600) return {ok: false, reason: 'salaris'};
  emp.salary = s;
  emp.motivation = Math.min(100, emp.motivation + (s > emp.salary ? 4 : 0));
  if (s > (emp.lastSalary || emp.salary)) emp.motivation = Math.min(100, emp.motivation + 6);
  return {ok: true, salary: emp.salary, motivation: emp.motivation};
}

export function raiseEmployeeSalary(state, employeeId, pct = 8) {
  const emp = ensureEmployees(state)[employeeId];
  if (!emp) return {ok: false, reason: 'onbekend'};
  const next = Math.round(emp.salary * (1 + CRIME_CONFIG.employees.salaryRaiseFactor * (pct / 8) - (CRIME_CONFIG.employees.salaryRaiseFactor - 1)));
  const ok = setEmployeeSalary(state, employeeId, next);
  if (ok.ok) { emp.loyalty = Math.min(100, emp.loyalty + 5); emp.motivation = Math.min(100, emp.motivation + 8); }
  return ok;
}

export function trainEmployee(state, wallet, employeeId) {
  const emp = ensureEmployees(state)[employeeId];
  if (!emp) return {ok: false, reason: 'onbekend'};
  const cost = CRIME_CONFIG.employees.trainingCost;
  if (!wallet.canAfford(cost)) return {ok: false, reason: 'saldo', short: cost - wallet.balance};
  const pay = payCost(state, wallet, cost, `opleiding ${emp.name}`, {category: 'personeel', type: 'opleiding'});
  if (!pay.ok) return pay;
  emp.skill = Math.min(100, emp.skill + CRIME_CONFIG.employees.trainingGain);
  emp.experience = (emp.experience || 0) + 1;
  emp.motivation = Math.min(100, emp.motivation + 5);
  emp.loyalty = Math.min(100, emp.loyalty + 3);
  return {ok: true, skill: emp.skill, cost};
}

export function promoteEmployee(state, employeeId) {
  const emp = ensureEmployees(state)[employeeId];
  if (!emp) return {ok: false, reason: 'onbekend'};
  const order = ['assistent', 'magazijn', 'productie', 'administratie', 'chauffeur', 'manager'];
  const idx = order.indexOf(emp.role);
  if (idx < 0 || idx >= order.length - 1) return {ok: false, reason: 'max-functie'};
  if (emp.experience < 2 && emp.skill < 65) return {ok: false, reason: 'ervaring'};
  const nextRole = ROLE_BY_ID.get(order[idx + 1]);
  emp.role = nextRole.id; emp.roleName = nextRole.name;
  emp.salary = Math.round(emp.salary * 1.18);
  emp.motivation = Math.min(100, emp.motivation + 10);
  emp.loyalty = Math.min(100, emp.loyalty + 6);
  emp.experience += 1;
  return {ok: true, role: nextRole};
}

export function assignEmployeeTask(state, employeeId, task) {
  const emp = ensureEmployees(state)[employeeId];
  if (!emp) return {ok: false, reason: 'onbekend'};
  emp.task = task || null;
  return {ok: true, task: emp.task};
}

export function praiseEmployee(state, employeeId) {
  const emp = ensureEmployees(state)[employeeId];
  if (!emp) return {ok: false, reason: 'onbekend'};
  emp.praiseCount = (emp.praiseCount || 0) + 1;
  emp.motivation = Math.min(100, emp.motivation + 6);
  emp.stress = Math.max(0, emp.stress - 5);
  emp.loyalty = Math.min(100, emp.loyalty + 2);
  return {ok: true, motivation: emp.motivation};
}

export function resolveEmployeeConflict(state, employeeId, approach = 'mediate') {
  const emp = ensureEmployees(state)[employeeId];
  if (!emp) return {ok: false, reason: 'onbekend'};
  if (approach === 'mediate') { emp.stress = Math.max(0, emp.stress - 12); emp.motivation += 5; emp.loyalty += 3; }
  else if (approach === 'warn') { emp.motivation -= 8; emp.loyalty -= 4; emp.stress += 5; }
  else if (approach === 'bonus') { emp.motivation += 10; emp.loyalty += 5; emp.salary += 5; }
  emp.motivation = Math.max(0, Math.min(100, emp.motivation));
  emp.loyalty = Math.max(0, Math.min(100, emp.loyalty));
  return {ok: true, employee: emp};
}

export function employeeEffectsForBusiness(state, bizId, clock = null) {
  const def = getBusinessDef(bizId);
  const biz = getOwnedBusiness(state, bizId);
  if (!def || !biz) return {quality: 0, speed: 0, reliability: 0, storageBonus: 0, market: 0, risk: 0, costDiscount: 0, count: 0};
  const staff = staffForBusiness(state, bizId, clock);
  const out = {quality: 0, speed: 0, reliability: 0, storageBonus: 0, market: 0, risk: 0, costDiscount: 0, count: staff.length, present: 0};
  for (const e of staff) {
    if (e.status === 'ziek') continue;
    out.present++;
    const role = ROLE_BY_ID.get(e.role); if (!role) continue;
    const scale = (0.45 + (e.skill || 40) / 100 * 0.55) * (0.5 + (e.motivation || 50) / 100 * 0.5) * (0.4 + (e.health || 100) / 100 * 0.6) * (e.energy < 25 ? 0.75 : 1);
    for (const [k, v] of Object.entries(role.effects)) out[k] = (out[k] || 0) + v * scale;
  }
  return out;
}

export function advanceEmployees(state, clock, hooks = {}) {
  ensureEmployees(state);
  const events = [];
  const tickHours = CRIME_CONFIG.employees.backgroundTickHours;
  for (const emp of Object.values(state.employees)) {
    if (!emp || emp.status === 'ontslagen') continue;
    const elapsed = clock - (emp.lastTick ?? clock);
    if (elapsed < tickHours * 60) continue;
    const hours = elapsed / 60;
    emp.lastTick = clock;
    const dayFrac = hours / 24;
    // herstel / achteruitgang
    if (emp.status === 'ziek') {
      if (clock >= (emp.sickUntil || 0)) { emp.status = 'actief'; events.push({type: 'beter', emp}); }
      else continue;
    }
    emp.energy = Math.max(10, Math.min(100, emp.energy + 1.2 * dayFrac * 24 - 1.4 * Math.max(0.2, dayFrac * 24 * 0.15)));
    emp.stress = Math.max(0, Math.min(100, emp.stress - 0.6 * hours * 0.15 + 0.5));
    emp.motivation = Math.max(0, Math.min(100, emp.motivation - CRIME_CONFIG.employees.dailyMoraleDrift * dayFrac + (emp.salary > (emp.roleBase || 60) ? 0.4 : 0)));
    if (emp.stress > 75 && emp.motivation < 25) emp.motivation -= 2;
    // ziekte
    if (nextRng(state) < CRIME_CONFIG.employees.sickChancePerDay * dayFrac) {
      emp.status = 'ziek'; emp.sickUntil = clock + 1440;
      events.push({type: 'ziek', emp, line: pickDialogue('staff', () => nextRng(state), {personality: emp.personality, key: 'staff:' + emp.id, state}).text});
      hooks.onEmployeeEvent?.('ziek', emp);
      continue;
    }
    // ontslag / vertrek
    if (emp.loyalty < CRIME_CONFIG.employees.quitLoyaltyThreshold || emp.motivation < 8) {
      if (nextRng(state) < 0.35) {
        events.push({type: 'vertrek', emp, line: pickDialogue('staff', () => nextRng(state), {personality: emp.personality, key: 'staff:' + emp.id, state}).text});
        const keep = {...emp};
        delete state.employees[emp.id];
        hooks.onEmployeeEvent?.('vertrek', keep);
        continue;
      }
    }
    // salarisverhoging vragen
    if (emp.motivation < 45 && !emp.raiseAsked && nextRng(state) < 0.15) {
      emp.raiseAsked = true;
      events.push({type: 'salaris', emp});
      hooks.onEmployeeEvent?.('salaris', emp);
    }
    // fout
    if (nextRng(state) < CRIME_CONFIG.employees.mistakeChancePerDay * dayFrac) {
      emp.reliability = Math.max(10, emp.reliability - 2);
      events.push({type: 'fout', emp, line: pickDialogue('staff', () => nextRng(state), {personality: emp.personality, key: 'staff:' + emp.id, state}).text});
      hooks.onEmployeeError?.(emp);
    }
  }
  return events;
}

/** Betaalt wekelijkse salarissen; geeft {} terug als er niets te betalen valt. */
export function paySalaries(state, wallet, clock, hooks = {}) {
  ensureEmployees(state);
  const week = Math.floor((clock || 0) / (1440 * 7));
  let total = 0; const paid = [], unpaid = [];
  for (const emp of Object.values(state.employees)) {
    if (!emp || emp.status === 'ontslagen') continue;
    const empWeek = Math.floor((emp.hiredAt || 0) / (1440 * 7));
    if (emp.lastPayWeek === undefined) emp.lastPayWeek = empWeek;
    if (empWeek < week && emp.lastPayWeek < week) {
      emp.lastPayWeek = week;
      if (emp.status === 'ziek') {
        // doorbetaald bij ziekte, telt als kosten
      }
      if (wallet.spend(emp.salary, `salaris ${emp.name}`)) {
        total += emp.salary; paid.push(emp.id);
        emp.motivation = Math.min(100, emp.motivation + 2);
        emp.loyalty = Math.min(100, emp.loyalty + 1);
        hooks.onFinance?.({amount: -emp.salary, note: `salaris ${emp.name}`, category: 'personeel'});
      } else {
        unpaid.push(emp.id);
        emp.loyalty = Math.max(0, emp.loyalty - 15);
        emp.motivation = Math.max(0, emp.motivation - 18);
        hooks.onUnpaid?.(emp);
      }
    }
  }
  return {total, paid, unpaid};
}

export function employeeSummary(emp) {
  return {
    id: emp.id, name: emp.name, age: emp.age, role: emp.role, roleName: emp.roleName,
    personality: emp.personality, salary: emp.salary, skill: emp.skill, experience: emp.experience,
    reliability: emp.reliability, loyalty: emp.loyalty, energy: emp.energy, health: emp.health,
    motivation: emp.motivation, stress: emp.stress, status: emp.status, businessId: emp.businessId,
    task: emp.task, note: emp.note,
  };
}
