/* Criminele carrière: 10 niveaus op basis van XP én mijlpalen (missies,
   reputatie, tevredenheid, locaties, financiële resultaten, relaties, keuzes).
   Geld alleen is nooit genoeg om een niveau te bereiken. Puur/testbaar. */
import {CRIME_CONFIG} from './crime-config.js';
import {ensureReputation, reputationScore} from './reputation.js';
import {BUSINESS_LOCATIONS} from './data/locations.js';
import {PRODUCTS} from './data/products.js';

export function ensureCareer(state) {
  ensureReputation(state);
  state.xp ??= 0;
  state.level ??= 1;
  state.missions ??= {completed: []};
  state.businesses ??= {};
  state.contacts ??= {};
  state.factions ??= {};
  state.choices ??= {};
  return state;
}

export function levelName(level) {
  return CRIME_CONFIG.career.levelNames[Math.max(0, Math.min(9, (level || 1) - 1))];
}

export function careerStats(state) {
  ensureReputation(state);
  const businesses = Object.values(state.businesses || {}).filter(b => b?.owned).length;
  const completedMissions = state.missions?.completed?.length || 0;
  const contacts = Object.values(state.contacts || {}).filter(c => c && (c.relation ?? 0) >= 25).length;
  const factions = Object.values(state.factions || {}).filter(f => f && (f.relation ?? 0) >= 25).length;
  return {
    xp: Math.max(0, state.xp || 0),
    missions: completedMissions,
    reputation: reputationScore(state),
    satisfaction: state.satisfaction ?? CRIME_CONFIG.startSatisfaction,
    businesses,
    profit: Math.max(0, state.careerProfit || 0),
    revenue: state.totalRevenue || 0,
    relations: contacts + factions,
    choices: Object.keys(state.choices || {}).length,
    tasks: state.tasksCompleted || 0,
  };
}

export function meetsLevel(state, req) {
  const s = careerStats(state);
  return s.xp >= (req.xp || 0) && s.missions >= (req.missions || 0) &&
    s.reputation >= (req.rep || 0) && s.businesses >= (req.businesses || 0) &&
    s.profit >= (req.profit || 0);
}

export function computedLevel(state) {
  let lvl = 1;
  for (const req of CRIME_CONFIG.career.levels) if (meetsLevel(state, req)) lvl = Math.max(lvl, req.level);
  return lvl;
}

/** Werkt niveau bij. Een eenmaal bereikt niveau zakt niet weg door pech of een boete. */
export function refreshLevel(state) {
  const before = state.level || 1;
  const computed = computedLevel(state);
  state.level = Math.max(before, computed);
  return {level: state.level, before, up: state.level > before, unlocked: state.level > before ? unlockedAtLevel(state.level) : []};
}

export function addXp(state, amount) {
  if (!(amount > 0)) return refreshLevel(state);
  state.xp = Math.max(0, (state.xp || 0) + amount);
  return refreshLevel(state);
}

export function levelRequirement(level) {
  return CRIME_CONFIG.career.levels.find(r => r.level === level) || CRIME_CONFIG.career.levels[CRIME_CONFIG.career.levels.length - 1];
}

export function careerProgress(state) {
  ensureReputation(state);
  const level = state.level || 1;
  const next = level >= 10 ? null : levelRequirement(level + 1);
  if (!next) return {level, next: null, percent: 100, remaining: null};
  const s = careerStats(state);
  const ratios = [
    next.xp ? s.xp / next.xp : 1,
    next.missions ? s.missions / next.missions : 1,
    next.rep ? s.reputation / next.rep : 1,
    next.businesses ? s.businesses / next.businesses : 1,
    next.profit ? s.profit / next.profit : 1,
  ];
  const percent = Math.max(0, Math.min(100, Math.floor(Math.min(...ratios) * 100)));
  return {
    level, next, percent,
    remaining: {
      xp: Math.max(0, next.xp - s.xp), missions: Math.max(0, next.missions - s.missions),
      rep: Math.max(0, Math.round((next.rep - s.reputation) * 10) / 10),
      businesses: Math.max(0, next.businesses - s.businesses), profit: Math.max(0, next.profit - s.profit),
    },
  };
}

export function unlockedAtLevel(level) {
  return {
    products: PRODUCTS.filter(p => p.unlockLevel === level).map(p => ({id: p.id, name: p.name})),
    businesses: BUSINESS_LOCATIONS.filter(b => b.unlockLevel === level).map(b => ({id: b.id, name: b.name, type: b.type})),
    features: [
      level >= 2 && 'Purple en grotere klantenkring',
      level >= 3 && 'Eerste bedrijfsruimtes (garagebox, berging)',
      level >= 4 && 'Appartement en contactenlijst',
      level >= 5 && 'Werkplaats, bedrijfsunit en eerste medewerker',
      level >= 6 && 'Kleine loods en personeelsbeheer',
      level >= 7 && 'Grote loods en netwerkopdrachten',
      level >= 8 && 'Magazijn en grootschalige productie',
      level >= 10 && 'Uitgebreid bedrijfscomplex en eindverhaallijn',
    ].filter(Boolean),
  };
}

export function careerSummary(state) {
  const progress = careerProgress(state);
  return {
    level: state.level || 1, levelName: levelName(state.level || 1), xp: state.xp || 0,
    stats: careerStats(state), progress,
    unlocked: unlockedAtLevel(state.level || 1),
  };
}
