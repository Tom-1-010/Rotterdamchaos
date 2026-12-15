/* Centrale configuratie voor het fictieve drugshandelssysteem.
   Alle prijzen, kansen, cooldowns en groeisnelheden staan hier zodat de balans
   op één plek aangepast kan worden. Alle producten, recepten en processen zijn
   verzonnen spelmechanieken met abstracte eenheden; er staan geen echte
   stoffen, bereidingswijzen of omzeilingsinstructies in. */

export const CRIME_CONFIG = {
  saveVersion: 3,
  startLevel: 1,
  startReputation: 8,
  startSatisfaction: 55,
  // Kennismakingspakketje zodat de allereerste missie/verkoop direct speelbaar is.
  startingGoods: [{product: 'green', qty: 2, quality: 52}],
  playerGoodsCapacity: 24,
  startingSupplies: {grondstofA: 10, componentB: 4, verpakking: 10, energie: 20, onderdelen: 0},
  // Tijd: 1 echte seconde = 2 spelminuten (zelfde klok als dag/nacht in main.js).
  gameMinutesPerSecond: 2,
  // Prijsformule: marktwaarde * kwaliteitsfactor * vraag * onderhandeling.
  qualityPriceFactor: q => 0.65 + Math.max(0, Math.min(100, q)) / 100 * 0.7,
  // Klant-startbod is een deel van de marktwaarde; de speler kan opbod doen.
  customerOpeningFactor: {min: 0.72, max: 0.96},
  customerMaxFactor: {min: 0.92, max: 1.28},
  negotiation: {
    basePatience: 4,
    counterStep: 0.06,
    maxRounds: 5,
    insultThreshold: 1.55,
    walkAwayPatience: 0,
    counterAcceptChance: 0.55,
    priceElasticity: 1.4,
  },
  economy: {
    supplyPacks: {
      basis: {id: 'basis', name: 'Basispakket', price: 28, contents: {grondstofA: 8, verpakking: 8, energie: 4}},
      component: {id: 'component', name: 'Componentpakket', price: 55, contents: {grondstofA: 4, componentB: 6, verpakking: 6, energie: 5}},
      energie: {id: 'energie', name: 'Energiepakket', price: 22, contents: {energie: 12}},
      onderdelen: {id: 'onderdelen', name: 'Onderdelenpakket', price: 65, contents: {onderdelen: 3, energie: 4}},
    },
    dailyRentHour: 0,
    maintenanceWearPerDay: 2.2,
    marketDrift: 0.04,
    demandRecoveryPerGameHour: 2.5,
    shelfLifeDecayQualityPerDay: 1.5,
    baseCustomerCooldownMin: 180,
    guestCooldownMin: 90,
    maxDailyGuests: 14,
    wholesaleFactor: 0.43,
    wholesaleRiskFactor: 0.012,
    wholesaleBatchImport: 12,
    salaryPeriodDays: 7,
    hireFeeFactor: 0.5,
    productionEnergyPerBatch: 3,
    maxFinanceHistory: 120,
    maxTransactionHistory: 80,
  },
  risk: {
    baseSuspicionPerSale: 4,
    productRisk: {laag: 1, matig: 1.5, verhoogd: 2.2, hoog: 3.1, extreem: 4.2},
    witnessReportChance: 0.18,
    policeStopChance: 0.08,
    fineBase: 90,
    finePerNotoriety: 2.4,
    confiscateChance: 0.65,
    suspicionDecayPerGameHour: 1.1,
    notorietyGainPerSale: 0.35,
    eventCooldownMin: 45,
    arrestBusinessSuspendMin: 240,
    maxRiskRollsPerHour: 4,
    // Centrale pakkans-tabel per gebeurtenis (alleen op expliciete acties, nooit per frame).
    events: {
      sale: {cooldownMin: 25, baseChance: 0.12},
      collect: {cooldownMin: 40, baseChance: 0.06},
      delivery: {cooldownMin: 35, baseChance: 0.08},
      conflict: {cooldownMin: 50, baseChance: 0.18},
    },
  },
  aggression: {
    escalationStep: 14,
    attackThreshold: 78,
    leaveThreshold: 62,
    cooldownMin: 35,
    maxChainReactions: 3,
    deescalate: {apology: 28, calmTalk: 18, compensation: 36},
    triggers: {lowball: 10, insult: 22, brokenDeal: 28, refusal: 8, ignored: 6, rivalPressure: 12},
  },
  employees: {
    maxCandidates: 4,
    maxStaffPerBusinessDefault: 3,
    dailyMoraleDrift: -0.8,
    salaryRaiseFactor: 1.12,
    trainingCost: 120,
    trainingGain: 8,
    fireSeveranceDays: 3,
    backgroundTickHours: 6,
    quitLoyaltyThreshold: 18,
    sickChancePerDay: 0.035,
    mistakeChancePerDay: 0.03,
  },
  events: {
    checkIntervalMin: 25,
    baseChance: 0.42,
    maxActiveConsequences: 4,
    maxLog: 40,
  },
  phone: {
    maxThreadMessages: 60,
    notifyDuration: 3200,
    defaultReplyDelayMin: 12,
  },
  career: {
    levelNames: ['Nieuwkomer', 'Straatverkoper', 'Bekende verkoper', 'Tussenpersoon', 'Lokale ondernemer', 'Producent', 'Bedrijfsleider', 'Netwerkbeheerder', 'Onderwereldfiguur', 'Crimineel imperium'],
    levels: [
      {level: 1, xp: 0, missions: 0, rep: 0, businesses: 0, profit: 0},
      {level: 2, xp: 40, missions: 1, rep: 6, businesses: 0, profit: 25},
      {level: 3, xp: 120, missions: 3, rep: 14, businesses: 0, profit: 180},
      {level: 4, xp: 260, missions: 6, rep: 24, businesses: 1, profit: 650},
      {level: 5, xp: 480, missions: 10, rep: 36, businesses: 1, profit: 1400},
      {level: 6, xp: 800, missions: 14, rep: 50, businesses: 2, profit: 4000},
      {level: 7, xp: 1300, missions: 18, rep: 63, businesses: 3, profit: 10000},
      {level: 8, xp: 2000, missions: 22, rep: 75, businesses: 4, profit: 24000},
      {level: 9, xp: 3000, missions: 26, rep: 86, businesses: 5, profit: 50000},
      {level: 10, xp: 4500, missions: 30, rep: 94, businesses: 6, profit: 100000},
    ],
    xp: {sale: 8, mission: 40, missionExtra: 20, productionBatch: 10, hire: 12, upgrade: 6, businessBuy: 15, negotiationWin: 5, conflictResolved: 8},
  },
  interactions: {
    reach: 3.8,
    businessReach: 3.2,
    interiorReach: 2.4,
    conversationTimeoutSec: 95,
  },
  production: {
    statuses: ['uitgeschakeld', 'beschikbaar', 'bezig', 'gepauzeerd', 'storing', 'onderhoud', 'voltooid', 'opslag_vol'],
    faultBaseChance: 0.08,
    maintenanceThreshold: 25,
    repairCostBase: 65,
    repairMinutes: 35,
    qualityBase: 45,
    qualityMinigameBonus: 42,
    qualityUpgradeBonus: 6,
    speedUpgradeStep: 0.12,
    reliabilityUpgradeStep: 0.3,
    maxBatchByCapacity: 8,
  },
  missions: {
    maxActive: 1,
    failTimeoutPenaltyRep: 4,
  },
  persistence: {
    maxNpcRelations: 80,
    maxPhoneThreads: 24,
    maxEventLog: 40,
    maxHistoryDays: 21,
  },
};

// Deterministische RNG (xorshift32) met een persisterende teller in de spelstate,
// zodat kansen reproduceerbaar zijn in tests en niet van FPS of Math.random afhangen.
export function nextRng(state) {
  let x = (state.rng >>> 0) || 0x9e3779b9;
  x ^= x << 13; x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5; x >>>= 0;
  state.rng = x || 0x9e3779b9;
  return (state.rng >>> 0) / 4294967296;
}

export function rngInt(state, min, max) {
  return Math.floor(nextRng(state) * (max - min + 1)) + min;
}

export function rngPick(state, list) {
  if (!list?.length) return null;
  return list[Math.min(list.length - 1, Math.floor(nextRng(state) * list.length))];
}

export function createCrimeState({seed = 1337} = {}) {
  return {
    version: CRIME_CONFIG.saveVersion,
    rng: (seed >>> 0) || 1337,
    seed: seed >>> 0,
    clock: 0,
    xp: 0,
    level: 1,
    reputation: {street: CRIME_CONFIG.startReputation, business: CRIME_CONFIG.startReputation, reliability: CRIME_CONFIG.startReputation},
    satisfaction: CRIME_CONFIG.startSatisfaction,
    suspicion: 0,
    notoriety: 0,
    arrests: 0,
    tasksCompleted: 0,
    totalRevenue: 0,
    totalCosts: 0,
    careerProfit: 0,
    finance: {day: 1, dayRevenue: 0, dayCosts: 0, week: 1, weekRevenue: 0, weekCosts: 0, history: [], entries: [], seenTx: []},
    seq: 1,
    businesses: {},
    employees: {},
    contacts: {},
    npcRelations: {},
    orders: [],
    phone: {threads: {}, contacts: [], missedCalls: [], appointments: [], outbox: [], notifications: []},
    events: {log: [], cooldowns: {}, active: [], count: 0},
    factions: {},
    missions: {active: null, completed: [], progress: 0, unlocked: 1, choices: {}, endings: []},
    choices: {},
    aggression: {npcs: {}, bystanderCooldown: 0},
    production: {nextBatchId: 1},
    consequences: {pending: [], arrestedAt: null, lastRiskAt: -1e9, riskRolls: []},
    npcProfiles: {},
    flags: {introDone: false, firstSaleDone: false},
    lastTransaction: null,
  };
}
