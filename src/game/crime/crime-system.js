/* Centrale facade voor het fictieve drugshandelssysteem. Combineert de pure
   modules met de bestaande wallet, Inventory, politie, HUD- en savehooks uit
   main.js. Alle zware simulatie draait op gespeelde simulatietijd (niet per frame). */
import {CRIME_CONFIG, createCrimeState, nextRng, rngInt} from './crime-config.js';
import {PRODUCTS, getProduct, productValue, productsForLevel} from './data/products.js';
import {CONTACTS, getContact, CUSTOMER_NAMES} from './data/contacts.js';
import {BUSINESS_LOCATIONS, getBusinessDef} from './data/locations.js';
import {UPGRADES, getUpgrade} from './data/upgrades.js';
import {pickDialogue} from './data/dialogues.js';
import {EVENTS, EVENT_BY_ID} from './data/events.js';
import {MISSIONS, MISSION_BY_ID, getMission} from './data/missions.js';
import * as products from './products.js';
import * as finance from './transactions.js';
import * as career from './career.js';
import * as reputation from './reputation.js';
import * as customers from './customers.js';
import * as negotiations from './negotiations.js';
import * as prod from './production.js';
import * as businesses from './businesses.js';
import * as employees from './employees.js';
import * as rivalries from './rivalries.js';
import * as aggression from './aggression.js';
import * as consequences from './consequences.js';
import * as phone from './phone.js';
import * as events from './events.js';
import * as missions from './missions.js';
import {snapshotCrime, restoreCrimeState, buildSaveEnvelope, migrateSave, SAVE_SCHEMA_VERSION} from './persistence.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createCrimeSystem({wallet, inventory, seed = 1337, hooks = {}} = {}) {
  if (!wallet) throw new Error('wallet ontbreekt');
  if (!inventory) throw new Error('inventory ontbreekt');
  const listeners = new Set();
  let state = createCrimeState({seed});
  let seqCounter = 1;
  const sessions = new Map();
  const pedProfiles = new Map();
  let candidatesCache = new Map();
  let minuteAcc = 0;
  let insideBusiness = null;

  const system = {
    wallet, inventory, config: CRIME_CONFIG,
    get state() { return state; },
    get insideBusiness() { return insideBusiness; },
    get hooks() { return hooks; },
    setHooks(patch) { Object.assign(hooks, patch || {}); },
    onEvent(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    emit(type, payload) { for (const fn of listeners) { try { fn({type, ...payload}); } catch (e) { /* UI-fout mag spel niet breken */ } } hooks.onEventBus?.(type, payload); },
    markDirty() { hooks.markDirty?.(); },
    say(category, profile, key, mood = null) {
      const l = pickDialogue(category, () => nextRng(state), {personality: profile?.personality || 'zakelijk', mood: mood || profile?.mood || null, key: key || category, state});
      return l.text;
    },

    /* ---------------- lifecycle / opslaan ---------------- */
    newGame(newSeed = seed) {
      state = createCrimeState({seed: newSeed});
      sessions.clear(); pedProfiles.clear(); candidatesCache.clear(); insideBusiness = null; minuteAcc = 0;
      inventory.lots = []; inventory.nextLotId = 1;
      this.initWorldState();
      this.grantStarterGoods();
      this.markDirty();
      return this.summary();
    },
    initWorldState() {
      state.contacts = state.contacts || {};
      state.npcProfiles = state.npcProfiles || {};
      this.getWelcomeProfile();
      reputation.ensureReputation(state);
      career.ensureCareer(state);
      businesses.ensureBusinessStore(state);
      employees.ensureEmployees(state);
      phone.ensurePhone(state);
      events.ensureEvents(state);
      consequences.ensureConsequences(state);
      customers.ensureMarket(state);
      aggression.ensureAggression(state);
      rivalries.ensureFactions(state);
      missions.ensureMissions(state);
      // kennismakingsbericht van Sanne (één keer, niet bij iedere save)
      if (!state.flags?.introMessageQueued) {
        state.flags = {...(state.flags || {}), introMessageQueued: true};
        phone.queueMessage(state, {from: 'sanne', delayMin: 2, text: 'Ey, nieuw in Rotterdam? Druk op N voor je telefoon. Ik heb een eerste klus voor je klaarliggen.'});
      }
    },
    grantStarterGoods() {
      if (state.flags?.starterGranted) return false;
      if ((inventory.lots || []).length > 0) { state.flags.starterGranted = true; return false; }
      const goods = CRIME_CONFIG.startingGoods?.length ? CRIME_CONFIG.startingGoods : [{product: 'green', qty: 2, quality: 52}];
      let granted = false;
      for (const g of goods) {
        const r = products.addProduct(inventory, g.product, g.qty, g.quality ?? 50, state.clock || 0);
        if (r.ok) granted = true;
      }
      state.flags.starterGranted = true;
      if (granted) this.emit('toast', {big: 'STARTVOORRAAD', small: 'Je hebt een kennismakingspakketje gekregen.', duration: 2600});
      return granted;
    },
    snapshot() { return snapshotCrime(state, {inventory}); },
    savePayload(base = {}) { return buildSaveEnvelope(base, state, inventory); },
    restore(saved) {
      const hadCrime = !!saved?.crime;
      const migrated = saved ? migrateSave(saved) : null;
      state = restoreCrimeState(saved, {inventory, seed});
      sessions.clear(); pedProfiles.clear(); candidatesCache.clear(); insideBusiness = null; minuteAcc = 0;
      this.initWorldState();
      if (!hadCrime) {
        state.flags.starterGranted = false;
        this.grantStarterGoods();
      }
      if (state.version !== SAVE_SCHEMA_VERSION) state.version = SAVE_SCHEMA_VERSION;
      this.emit('restore', {migrated: !!migrated?._migratedFrom || !hadCrime});
      this.emit('refresh');
      return this;
    },
    migrateLegacy(raw) { return migrateSave(raw); },

    /* ---------------- samenvatting ---------------- */
    summary() {
      reputation.ensureReputation(state);
      return {
        version: SAVE_SCHEMA_VERSION,
        level: state.level, levelName: career.levelName(state.level),
        xp: state.xp, career: career.careerSummary(state),
        reputation: {...state.reputation}, reputationScore: reputation.reputationScore(state),
        satisfaction: state.satisfaction, suspicion: state.suspicion, notoriety: state.notoriety,
        witness: reputation.witnessStatus(state),
        money: wallet.balance,
        goods: products.stockByProduct(inventory), goodsWeight: products.totalWeight(inventory), goodsCapacity: products.holderCapacity(inventory),
        businesses: Object.values(state.businesses || {}).filter(b => b?.owned).map(b => b.id),
        employees: Object.keys(state.employees || {}).filter(id => state.employees[id]?.status !== 'ontslagen').length,
        mission: missions.missionsSummary(state).active ? missions.missionsSummary(state).active.title : null,
        missionId: state.missions?.active?.id || null,
        insideBusiness, clock: state.clock, day: Math.floor((state.clock || 0) / 1440) + 1,
        finance: finance.financeSummary(state),
        flags: {...state.flags, introDone: true},
      };
    },
    careerSummary() { return career.careerSummary(state); },
    financeSummary() { return finance.financeSummary(state); },
    productsCatalog() {
      return PRODUCTS.map(p => ({...p, unlocked: (state.level || 1) >= p.unlockLevel, valueAtQuality60: productValue(p, 60)}));
    },
    getInventoryStock() { return products.stockByProduct(inventory); },
    getInventoryLots() { return (inventory.lots || []).map(l => ({...l, name: getProduct(l.product)?.name || l.product, weight: products.lotWeight(l)})); },

    /* ---------------- productoperaties ---------------- */
    addGoods(productId, qty, quality = 60) {
      const r = products.addProduct(inventory, productId, qty, quality, state.clock || 0);
      if (r.ok) { this.markDirty(); this.emit('refresh'); }
      return r;
    },
    buyWholesale(productId, qty = 1) {
      const def = getProduct(productId);
      if (!def) return {ok: false, reason: 'onbekend-product'};
      if ((state.level || 1) < def.unlockLevel) return {ok: false, reason: 'niveau', need: def.unlockLevel};
      const n = Math.max(1, Math.min(CRIME_CONFIG.economy.wholesaleBatchImport, Math.floor(Number(qty) || 0)));
      const riskFactor = CRIME_CONFIG.risk.productRisk[def.riskClass] || 1;
      const cost = Math.round(def.baseValue * (CRIME_CONFIG.economy.wholesaleFactor + riskFactor * CRIME_CONFIG.economy.wholesaleRiskFactor) * n * 100) / 100;
      if (!products.canAddLots(inventory, [{product: productId, qty: n}])) return {ok: false, reason: 'vol'};
      const pay = finance.payCost(state, wallet, cost, `inkoop leverancier: ${def.name} ×${n}`, {category: 'inkoop', type: 'inkoop'});
      if (!pay.ok) return pay;
      const quality = 42 + rngInt(state, 0, 20);
      const added = products.addProduct(inventory, productId, n, quality, state.clock || 0);
      if (!added.ok) { wallet.earn(cost, 'terugbetaling inkoop'); return {ok: false, reason: added.reason}; }
      this.emit('toast', {big: 'INKOOP VOLTOOID', small: `${def.name} ×${n} · kwaliteit ${quality}`, duration: 2000});
      this.hooks.playSound?.('pickup');
      const mr = missions.recordMissionEvent(state, 'wholesale', {productId, qty: n}, this.missionCtx());
      this.handleMissionResult(mr);
      this.markDirty(); this.emit('refresh');
      return {ok: true, cost, quality, lot: added.lot};
    },
    dropGoods(lotId, qty = null) {
      const lot = (inventory.lots || []).find(l => l.id === lotId);
      if (!lot) return {ok: false, reason: 'onbekend'};
      const n = qty == null ? lot.qty : Math.max(1, Math.min(lot.qty, Math.floor(Number(qty) || 0)));
      const removed = products.removeFromLot(inventory, lotId, n);
      if (!removed) return {ok: false, reason: 'aantal'};
      const def = getProduct(removed.product);
      this.hooks.dropProduct?.({...removed, name: def?.name || removed.product});
      this.emit('toast', {big: 'NEERGELEGD', small: `${def?.name || removed.product} ×${n}`, duration: 1600});
      this.markDirty(); this.emit('refresh');
      return {ok: true, removed};
    },
    splitGoods(lotId, qty) { const r = products.splitLot(inventory, lotId, qty); if (r.ok) this.markDirty(); return r; },
    combineGoods(a, b) { const r = products.combineLots(inventory, a, b); if (r.ok) this.markDirty(); return r; },
    discardGoods(lotId, qty = null) { const r = products.discardLot(inventory, lotId, qty); if (r.ok) this.markDirty(); return r; },
    transferGoods(from, to, lotId, qty = null) {
      const source = this.resolveHolder(from), dest = this.resolveHolder(to);
      if (!source || !dest) return {ok: false, reason: 'onbekende-opslag'};
      const r = products.transferLots(source, dest, lotId, qty);
      if (r.ok) {
        source._syncTo?.(); dest._syncTo?.();
        this.markDirty(); this.emit('refresh');
      }
      return r;
    },
    resolveHolder(kind) {
      if (!kind || kind === 'inventory' || kind === 'player') return inventory;
      if (kind === 'vehicle') {
        const v = this.hooks.getPlayerVehicle?.() || this.hooks.getVehicleCandidate?.();
        return v?.controls?.inventory ? makeVehicleHolder(v) : null;
      }
      if (typeof kind === 'string' && kind.startsWith('vehicle:')) {
        const v = this.hooks.getVehicleById?.(kind.slice(8));
        return v?.controls?.inventory ? makeVehicleHolder(v) : null;
      }
      if (typeof kind === 'string' && kind.startsWith('business:')) {
        const biz = businesses.getOwnedBusiness(state, kind.slice(9));
        return biz ? businesses.storageHolderFor(state, biz.id) : null;
      }
      return null;
    },

    /* ---------------- NPC-profielen & interactie ---------------- */
    getWelcomeProfile() {
      const base = customers.makeProfile({id: 'contact:welcome', name: 'Daan Bakker', age: 28, personality: 'vriendelijk', relation: 32, budget: 165});
      base.contactId = 'welcome'; base.role = 'customer';
      const saved = state.contacts?.welcome;
      if (saved) Object.assign(base, {relation: saved.relation ?? base.relation, trust: saved.trust ?? base.trust, interactions: saved.interactions ?? 0, purchaseCount: saved.purchaseCount ?? 0, spent: saved.spent ?? 0, mood: saved.mood || 'neutraal', cooldownUntil: saved.cooldownUntil ?? 0, budget: saved.budget ?? base.budget, conflictMemory: saved.conflictMemory ?? 0});
      return base;
    },
    saveContactProfile(profile) {
      if (!profile?.contactId) { customers.saveRelation(state, profile); return; }
      state.contacts ??= {};
      state.contacts[profile.contactId] = {
        id: profile.contactId, name: profile.name, relation: profile.relation, trust: profile.trust,
        interactions: profile.interactions || 0, purchaseCount: profile.purchaseCount || 0, spent: profile.spent || 0,
        mood: profile.mood, cooldownUntil: profile.cooldownUntil || 0, budget: profile.budget,
        conflictMemory: profile.conflictMemory || 0, known: true,
      };
    },
    getContactProfile(contactId) {
      if (contactId === 'welcome') return this.getWelcomeProfile();
      const base = customers.createContactProfile(contactId, state.contacts?.[contactId] || null);
      if (!base) return null;
      const saved = state.contacts?.[contactId];
      if (!saved) {
        // eerste ontmoeting: relatie uit contactdata/factie
        const c = getContact(contactId);
        if (c) {
          base.relation = Math.max(-40, Math.min(60, (c.trust ?? 40) / 2));
          base.budget = c.budget ?? base.budget;
        }
      }
      const key = customers.getOrCreateRelation(state, base);
      // markeer als bekend contact
      addContactRecord(state, base.contactId || contactId, base);
      return base;
    },
    profileForPed(ped) {
      if (!ped) return null;
      if (ped.crimeContactId) {
        const p = this.getContactProfile(ped.crimeContactId);
        if (p) { if (ped.life) customers.applyLifeNeeds(p, ped.life); return p; }
      }
      if (ped.life && pedProfiles.has(ped.life.id)) return pedProfiles.get(ped.life.id);
      if (ped._crimeProfile) return ped._crimeProfile;
      const nameOverride = ped.crimeCustomerName || null;
      const profile = customers.createGuestProfile(state, {name: nameOverride, life: ped.life, id: 'ped:' + (ped.life?.id || state.seq++)});
      customers.getOrCreateRelation(state, profile);
      // respecteer vaste seed-klant (welcome) via naam
      if (nameOverride) {
        const savedRel = state.npcRelations[nameOverride];
        if (savedRel) Object.assign(profile, {relation: savedRel.relation ?? profile.relation, trust: savedRel.trust ?? profile.trust, interactions: savedRel.interactions || 0, conflictMemory: savedRel.conflictMemory || 0, cooldownUntil: savedRel.cooldownUntil || 0});
      }
      if (ped.life) customers.applyLifeNeeds(profile, ped.life);
      ped._crimeProfile = profile;
      if (ped.life) pedProfiles.set(ped.life.id, profile);
      return profile;
    },
    ensureInteraction(sessionId) {
      const s = sessions.get(sessionId);
      if (!s || s.closed) return null;
      return s;
    },
    _distanceToPed(ped) {
      if (!ped?.group?.position) return 0;
      const pp = this.hooks.getPlayerPos?.();
      if (!pp) return 0;
      return Math.hypot(pp.x - ped.group.position.x, pp.z - ped.group.position.z);
    },
    checkMissionPosition() {
      const mr = missions.checkMissionPosition(state, anchor => {
        const pos = this.hooks.locationPosition?.(anchor);
        const pp = this.hooks.getPlayerPos?.();
        if (!pos || !pp) return null;
        return Math.hypot(pos.x - pp.x, pos.z - pp.z);
      }, this.missionCtx());
      if (mr) this.handleMissionResult(mr);
      return mr;
    },
    startConversation(ped, {greeting = true} = {}) {
      if (!ped || ped.state === 'down' || ped.isCop) return {ok: false, reason: 'niet-beschikbaar'};
      if (ped.life && (ped.life.dead || !ped.life.conscious)) return {ok: false, reason: 'bewusteloos'};
      const dist = this._distanceToPed(ped);
      if (dist > CRIME_CONFIG.interactions.reach + 1.2) return {ok: false, reason: 'afstand'};
      // bestaande sessie voor dezelfde ped sluiten
      for (const s of sessions.values()) if (s.ped === ped && !s.closed) this.endConversation(s.id, {silent: true});
      const profile = this.profileForPed(ped);
      if (!profile) return {ok: false, reason: 'geen-profiel'};
      profile.adult = true;
      profile.interactions = (profile.interactions || 0) + 1;
      const id = 'int_' + (seqCounter++);
      const session = {
        id, ped, profile, openedAt: state.clock || 0, expiresAt: (state.clock || 0) + 90,
        negotiation: null, conflict: false, closed: false, lastLine: null, mode: 'menu',
      };
      sessions.set(id, session);
      this.hooks.npcTalkStart?.(ped);
      this.hooks.playGesture?.(ped, 'wave');
      if (greeting) {
        const category = profile.purchaseCount > 0 ? (nextRng(state) < 0.6 ? 'repeat' : 'greeting') : (profile.interactions <= 1 ? 'intro' : 'greeting');
        session.lastLine = this.say(category, profile, 'hello:' + profile.id);
      }
      this.saveContactProfile(profile);
      this.markDirty();
      this.hooks.playSound?.('talk');
      return {ok: true, sessionId: id, view: this.interactionView(id)};
    },
    interactionView(sessionId) {
      const s = this.ensureInteraction(sessionId);
      if (!s) return null;
      const p = s.profile;
      const hasStock = Object.keys(products.stockByProduct(inventory)).length > 0;
      const activeMission = state.missions?.active;
      const isContact = !!p.contactId && !!getContact(p.contactId);
      const opts = [
        {id: 'greet', label: 'Begroeten'},
        {id: 'talk', label: 'Gesprek beginnen'},
        {id: 'offer', label: 'Product aanbieden', disabled: !hasStock, hint: hasStock ? '' : 'Je hebt geen voorraad'},
        ...(s.negotiation ? [{id: 'price', label: 'Prijs bespreken'}] : []),
        {id: 'stock', label: 'Voorraad tonen'},
        {id: 'mission', label: 'Opdracht bespreken', disabled: !activeMission, hint: activeMission ? '' : 'Geen actieve opdracht'},
        {id: 'contact', label: 'Gegevens uitwisselen'},
        {id: 'cooperate', label: 'Samenwerking bespreken', disabled: (state.level || 1) < 4 && !isContact, hint: 'Ontgrendelt op niveau 4'},
        {id: 'end', label: 'Gesprek beëindigen'},
      ];
      return {
        sessionId, lastLine: s.lastLine,
        profile: {
          id: p.id, name: p.name, age: p.age, personality: p.personality, mood: p.mood,
          relation: p.relation, relationLabel: this.relationLabel(p.relation),
          trust: p.trust, patience: p.patience, maxPatience: p.maxPatience, aggression: p.aggression,
          faction: p.faction, role: p.role || 'klant', contactId: p.contactId || null,
          purchaseCount: p.purchaseCount || 0, budget: p.budget, needs: p.needs || null,
        },
        options: opts,
        negotiation: s.negotiation ? negotiations.negotiationSummary(s.negotiation, p) : null,
        conflict: s.conflict ? {active: true, npcId: p.id, emotion: p.mood, aggression: p.aggression} : null,
        stock: products.stockByProduct(inventory),
        activeMission: activeMission ? {id: activeMission.id, title: MISSION_BY_ID.get(activeMission.id)?.title} : null,
        expiresAt: s.expiresAt,
      };
    },
    relationLabel(rel) {
      if (rel >= 70) return 'Hecht';
      if (rel >= 40) return 'Vertrouwd';
      if (rel >= 20) return 'Bekend';
      if (rel >= 0) return 'Neutraal';
      if (rel >= -40) return 'Gereserveerd';
      return 'Vijandig';
    },
    sessionAction(sessionId, action) {
      const s = this.ensureInteraction(sessionId);
      if (!s) return {ok: false, reason: 'geen-gesprek'};
      const p = s.profile;
      if (action === 'greet') {
        s.lastLine = this.say(p.purchaseCount > 0 ? 'repeat' : 'greeting', p, 'greet:' + p.id);
        this.hooks.playGesture?.(s.ped, 'wave');
        this.saveContactProfile(p);
        return {ok: true, line: s.lastLine, view: this.interactionView(sessionId)};
      }
      if (action === 'talk') {
        s.lastLine = this.say(p.interactions > 2 ? 'greeting' : 'intro', p, 'talk:' + p.id);
        this.hooks.playGesture?.(s.ped, 'deny');
        p.trust = Math.min(100, (p.trust || 0) + 1);
        this.saveContactProfile(p);
        return {ok: true, line: s.lastLine, view: this.interactionView(sessionId)};
      }
      if (action === 'stock') {
        s.lastLine = 'Dit heb ik op voorraad: ' + (Object.values(products.stockByProduct(inventory)).map(v => `${v.name} ×${v.qty} (kwaliteit ${v.avgQuality})`).join(', ') || 'nog niets.');
        return {ok: true, line: s.lastLine, view: this.interactionView(sessionId)};
      }
      if (action === 'mission') {
        const m = state.missions?.active;
        if (!m) return {ok: false, reason: 'geen-opdracht', line: this.say('refusal', p, 'nomission:' + p.id)};
        const def = getMission(m.id);
        // contact van de opdracht of de opdrachtgever geeft uitleg
        s.lastLine = def?.dialogues?.objective || 'Zorg dat je je opdracht afmaakt.';
        if (p.contactId) this.talkToContact(p.contactId, {fromSession: sessionId});
        return {ok: true, line: s.lastLine, view: this.interactionView(sessionId)};
      }
      if (action === 'contact') {
        if (p.contactId) {
          phone.addPhoneContact(state, p.contactId);
          s.lastLine = 'Mijn nummer staat nu in je telefoon.';
        } else {
          phone.queueMessage(state, {from: 'onbekend', delayMin: 6, text: `Hoi, ${p.name} hier. Ik laat nog iets weten.`});
          s.lastLine = 'Je hoort nog van me.';
        }
        return {ok: true, line: s.lastLine, view: this.interactionView(sessionId)};
      }
      if (action === 'cooperate') {
        if ((state.level || 1) < 4 && !p.contactId) return {ok: false, reason: 'niveau', line: 'Laten we eerst wat meer vertrouwen opbouwen.'};
        const fid = p.faction && state.factions?.[p.faction] ? p.faction : null;
        if (fid) {
          const r = rivalries.rivalActionEffects(state, fid, 'cooperate');
          s.lastLine = this.say('cooperation', p, 'coop:' + p.id) + (r.note ? ' ' + r.note : '');
        } else s.lastLine = this.say('cooperation', p, 'coop:' + p.id);
        p.relation = Math.min(100, (p.relation ?? 25) + 2);
        this.saveContactProfile(p);
        return {ok: true, line: s.lastLine, view: this.interactionView(sessionId)};
      }
      if (action === 'end') { this.endConversation(sessionId); return {ok: true, ended: true}; }
      return {ok: false, reason: 'onbekende-actie'};
    },
    offerToSession(sessionId, {productId, qty = null, lotId = null} = {}) {
      const s = this.ensureInteraction(sessionId);
      if (!s) return {ok: false, reason: 'geen-gesprek'};
      const p = s.profile;
      const def = getProduct(productId);
      if (!def) return {ok: false, reason: 'onbekend-product'};
      if ((state.level || 1) < def.unlockLevel) return {ok: false, reason: 'niveau', line: `Dat is nog niets voor mij.`};
      const lots = (inventory.lots || []).filter(l => l.product === productId && !l.expired && l.qty > 0);
      if (!lots.length) return {ok: false, reason: 'geen-voorraad', line: this.say('refusal', p, 'nostock:' + p.id)};
      let quality;
      if (lotId) { const lot = lots.find(l => l.id === lotId); if (!lot) return {ok: false, reason: 'geen-lot'}; quality = lot.quality; }
      else quality = Math.round(lots.reduce((sum, l) => sum + l.quality * l.qty, 0) / lots.reduce((sum, l) => sum + l.qty, 0));
      const availableQty = lots.reduce((s, l) => s + l.qty, 0);
      const orderRes = customers.createCustomerOrder(state, p, productId, {qty, quality, maxAvailable: lotId ? lots.find(l => l.id === lotId).qty : availableQty});
      if (!orderRes.ok) {
        const line = this.say(orderRes.reason === 'budget' ? 'refusal' : orderRes.reason === 'cooldown' ? 'repeat' : 'refusal', p, 'noorder:' + p.id);
        if (p.mood === 'neutraal') p.mood = 'geirriteerd';
        p.relation = Math.max(-100, Math.min(100, (p.relation ?? 25) - 1));
        s.lastLine = line;
        this.saveContactProfile(p);
        return {ok: false, reason: orderRes.reason, line, view: this.interactionView(sessionId)};
      }
      const order = orderRes.order;
      order.quality = quality;
      const neg = negotiations.createNegotiation(state, {customer: p, order, product: def, quality, clock: state.clock || 0});
      s.negotiation = neg;
      s.lastLine = neg.lastLine;
      s.mode = 'negotiation';
      this.markDirty();
      this.emit('negotiation', {sessionId, negotiation: negotiations.negotiationSummary(neg, p)});
      return {ok: true, negotiation: negotiations.negotiationSummary(neg, p), view: this.interactionView(sessionId), line: neg.lastLine};
    },
    negotiateSession(sessionId, action, payload = {}) {
      const s = this.ensureInteraction(sessionId);
      if (!s?.negotiation) return {ok: false, reason: 'geen-onderhandeling'};
      if (s.negotiation.status !== 'open') return {ok: false, reason: 'afgesloten', negotiation: negotiations.negotiationSummary(s.negotiation, s.profile)};
      const p = s.profile;
      const res = negotiations.negotiate(state, s.negotiation, p, action, payload);
      if (res.text) s.lastLine = res.text;
      this.hooks.playGesture?.(s.ped, res.outcome === 'accepted' ? 'wave' : ['walkaway', 'conflict', 'rejected'].includes(res.outcome) ? 'deny' : 'deny');
      if (res.outcome === 'walkaway' || res.outcome === 'conflict' || res.outcome === 'rejected' || res.outcome === 'ended' || res.outcome === 'refused') {
        aggression.escalateFromNegotiation(state, p, res.outcome);
        this.saveContactProfile(p);
        if (res.walkAway || res.outcome === 'conflict') {
          this.hooks.npcWalkAway?.(s.ped, res.outcome === 'conflict');
          s.negotiation.status = res.neg.status;
        }
      }
      if (res.outcome === 'conflict' || res.walkAway || (res.outcome === 'refused' && p.aggression >= 30)) {
        s.conflict = true;
        this.hooks.conflict?.(s.ped, p, 'escalate');
        if (res.outcome === 'conflict') this.applyConflictOutcome(s, res.outcome);
      }
      if (res.outcome === 'accepted') {
        p.relation = Math.min(100, (p.relation ?? 25) + 1);
      }
      this.saveContactProfile(p);
      this.markDirty();
      const view = this.interactionView(sessionId);
      return {...res, view, negotiation: negotiations.negotiationSummary(s.negotiation, p)};
    },
    applyConflictOutcome(s, outcome) {
      // Conflict kan fysiek worden via bestaande health-mechaniek, maar alleen bij hoge agressie.
      const p = s.profile;
      if (p.aggression >= CRIME_CONFIG.aggression.attackThreshold && outcome === 'conflict') {
        const dmg = aggression.physicalConflictDamage(p, () => nextRng(state));
        this.hooks.damagePlayer?.(dmg, s.ped?.group?.position);
        this.hooks.reportIncident?.(s.ped);
        this.hooks.playSound?.('conflict');
        this.hooks.emitConflict?.(s.ped);
      }
    },
    endConversation(sessionId, {silent = false} = {}) {
      const s = sessions.get(sessionId);
      if (!s || s.closed) return false;
      s.closed = true;
      sessions.delete(sessionId);
      if (s.profile) this.saveContactProfile(s.profile);
      if (!silent) this.hooks.npcTalkEnd?.(s.ped);
      if (s.negotiation && s.negotiation.status === 'open') {
        s.negotiation.status = 'ended'; s.negotiation.outcome = 'ended';
      }
      this.emit('conversation-ended', {sessionId});
      return true;
    },
    activeSessionForPed(ped) {
      for (const s of sessions.values()) if (s.ped === ped && !s.closed) return s;
      return null;
    },
    activeSession() { return [...sessions.values()].find(s => !s.closed) || null; },
    confirmSale(sessionId) {
      const s = this.ensureInteraction(sessionId);
      if (!s?.negotiation) return {ok: false, reason: 'geen-onderhandeling'};
      const neg = s.negotiation;
      if (neg.status !== 'agreed') return {ok: false, reason: 'niet-akkoord'};
      if (this.hooks.isDead?.() || this.hooks.isPaused?.()) return {ok: false, reason: 'speler-niet-beschikbaar'};
      if (this._distanceToPed(s.ped) > CRIME_CONFIG.interactions.reach + 2.5) {
        this.endConversation(sessionId);
        return {ok: false, reason: 'afstand'};
      }
      if ((state.clock || 0) > neg.expiresAt && neg.expiresAt) return {ok: false, reason: 'verlopen'};
      const p = s.profile;
      const txId = finance.nextTxId(state, 'sale');
      const result = finance.executeSale({
        state, wallet, holder: inventory, customer: p, productId: neg.productId, qty: neg.qty,
        totalPrice: neg.agreedPrice, quality: neg.quality, txId,
      });
      if (!result.ok) return result;
      const sale = result.sale;
      customers.markCustomerSale(state, p, sale.productId, sale.totalPrice, {quality: sale.quality});
      p.relation = Math.min(100, (p.relation ?? 25) + 2);
      this.saveContactProfile(p);
      state.flags.firstSaleDone = true;
      this.hooks.playSound?.('cash');
      this.hooks.playGesture?.(s.ped, 'wave');
      this.hooks.cashFx?.(s.ped?.group?.position);
      this.emit('sale', {sale});
      this.emit('toast', {big: 'VERKOCHT', small: `+${result.sale.totalPrice.toLocaleString('nl-NL', {style: 'currency', currency: 'EUR'})} · ${sale.productName} ×${sale.qty} · kwaliteit ${sale.quality}`, duration: 2200});
      // missievoortgang
      const missionRes = missions.recordMissionEvent(state, 'sale', sale, this.missionCtx());
      this.handleMissionResult(missionRes);
      // risico / politie (alleen op deze expliciete transactie, niet per frame)
      const riskRes = this.resolveSaleRisk(sale, s.ped);
      this.endConversation(sessionId, {silent: false});
      this.markDirty();
      this.emit('refresh');
      return {...result, risk: riskRes, mission: missionRes, finance: finance.financeSummary(state)};
    },
    resolveSaleRisk(sale, ped = null) {
      const witnesses = this.hooks.countWitnesses?.(ped) ?? 0;
      const def = getProduct(sale.productId);
      const risk = consequences.rollPoliceRisk(state, 'sale', {product: def, witnesses, clock: state.clock || 0});
      if (!risk.triggered) {
        // kleine verdenkingstoename ook zonder incident
        state.suspicion = clamp((state.suspicion || 0) + (state.flags?.firstSaleDone ? 0.7 : 0.3), 0, 100);
        return {triggered: false};
      }
      const applied = consequences.applyRiskOutcome(state, risk);
      this.hooks.playSound?.('police');
      const line = this.say('police', null, 'police:' + risk.outcome);
      let fineResult = null, confiscation = null;
      if (risk.outcome === 'fine') {
        fineResult = consequences.applyFineOnce(state, wallet, risk.fine, 'risk:' + sale.txId, 'boete verdachte handel');
        if (fineResult.paid) finance.recordFinance(state, {amount: -fineResult.paid, type: 'boete', category: 'kosten', note: 'Boete verdachte handel'});
        if (risk.confiscate) {
          const conf = consequences.confiscateGoods(state, inventory, {chance: 0.5, rng: () => nextRng(state)});
          confiscation = conf;
        }
      } else if (risk.outcome === 'arrest') {
        if (this.hooks.playerBusted) this.hooks.playerBusted();
        else this.onArrest({reason: 'verdachte handel'});
      } else {
        this.hooks.addCrime?.(risk.addWantedPoints, 'verdachte handel');
      }
      this.hooks.showSubtitle?.(line, 2600, 'DISPATCH');
      this.hooks.showToast?.('POLITIE', risk.outcome === 'fine' ? `Boete: -€${fineResult?.paid || 0}` : risk.outcome === 'arrest' ? 'Je wordt aangehouden!' : 'Melding binnengekomen', 2400);
      const missionRes = missions.recordMissionEvent(state, 'police', {outcome: risk.outcome}, this.missionCtx());
      this.handleMissionResult(missionRes);
      this.emit('risk', {risk, applied, fine: fineResult, confiscation});
      this.markDirty();
      return {triggered: true, risk, applied, fine: fineResult, confiscated: confiscation?.confiscated || []};
    },

    /* ---------------- conflict / agressie ---------------- */
    conflictAction(sessionId, action, payload = {}) {
      const s = this.ensureInteraction(sessionId);
      if (!s) return {ok: false, reason: 'geen-gesprek'};
      const p = s.profile;
      const npcId = p.id;
      aggression.npcAggressionState(state, npcId, {personality: p.personality, baseAggression: p.aggression});
      const npcState = state.aggression.npcs[npcId];
      if (npcState && (p.aggression || 0) > npcState.aggression) npcState.aggression = Math.min(100, p.aggression);
      const res = aggression.conflictResponse(state, npcId, action);
      if (!res.ok) return res;
      p.aggression = res.aggression ?? p.aggression;
      p.mood = res.emotion || p.mood;
      if (res.ended) {
        s.lastLine = 'Je laat het rusten.';
        this.endConversation(sessionId);
        return {...res, line: s.lastLine};
      }
      s.lastLine = res.text || '...';
      if (action === 'compensation' && res.aggression !== undefined) {
        const paid = wallet.take(15, 'compensatie');
        if (paid) finance.recordFinance(state, {amount: -paid, type: 'compensatie', category: 'kosten', note: 'Compensatie conflict'});
      }
      if (res.resolved) {
        s.conflict = false;
        const mr = missions.recordMissionEvent(state, 'conflict', {npcId, action}, this.missionCtx());
        this.handleMissionResult(mr);
        p.relation = Math.min(100, (p.relation ?? 25) + 2);
        this.hooks.playGesture?.(s.ped, 'wave');
      }
      this.saveContactProfile(p);
      this.markDirty();
      return {...res, line: s.lastLine, view: this.interactionView(sessionId)};
    },
    npcInterruption(sessionId, reason = 'onderbroken') {
      const s = this.ensureInteraction(sessionId);
      if (!s) return false;
      s.lastLine = reason === 'afstand' ? 'Waar ga je naartoe?' : 'Zo werkt het niet, maat.';
      return true;
    },

    /* ---------------- telefoon ---------------- */
    phoneView() { return phone.phoneSummary(state); },
    markPhoneRead(contactId) { phone.markThreadRead(state, contactId); this.markDirty(); return this.phoneView(); },
    replyToMessage(threadId, msgId, optionId) {
      const r = phone.replyToMessage(state, threadId, msgId, optionId);
      if (r.ok) { this.markDirty(); this.emit('refresh'); }
      return r;
    },
    answerCall() { const r = phone.answerCall(state); if (r.ok) { this.hooks.playSound?.('call'); this.markDirty(); this.emit('refresh'); } return r; },
    missCall() { const r = phone.missCall(state); if (r.ok) { this.markDirty(); this.emit('refresh'); } return r; },
    sendPhoneMessage(contactId, text) { const r = phone.sendOutgoingMessage(state, contactId, text); this.markDirty(); this.emit('refresh'); return r; },
    queuePhoneMessage(msg) { const r = phone.queueMessage(state, msg); this.markDirty(); return r; },

    /* ---------------- bedrijven ---------------- */
    promptNameForPed(ped) {
      if (!ped) return null;
      if (ped.crimeContactId === 'welcome') return 'Daan Bakker';
      if (ped.crimeContactId) return getContact(ped.crimeContactId)?.name || ped.crimeContactId;
      if (ped.crimeEmployeeId) return ped.crimeCustomerName || 'Medewerker';
      return null;
    },
    hasActiveMission() {
      return !!state.missions?.active;
    },
    businessList() { return businesses.listBusinesses(state).map(b => ({...b, summary: b.owned ? businesses.businessSummary(state, b.id) : null})); },
    businessView(id) { return businesses.businessSummary(state, id); },
    storageLots(bizId) {
      const biz = businesses.getOwnedBusiness(state, bizId);
      if (!biz) return [];
      return (biz.storage.lots || []).map(l => ({...l, name: getProduct(l.product)?.name || l.product, weight: products.lotWeight(l)}));
    },
    buyBusiness(id) {
      const r = businesses.buyBusiness(state, wallet, id);
      if (r.ok) {
        this.hooks.playSound?.('cash');
        this.emit('toast', {big: 'BEDRIJFSRUIMTE', small: `${r.def.name} is van jou!`, duration: 2600});
        const mr = missions.recordMissionEvent(state, 'buyBusiness', {businessId: id}, this.missionCtx());
        this.handleMissionResult(mr);
        this.markDirty();
        this.emit('refresh');
      }
      return r;
    },
    sellBusiness(id) {
      const r = businesses.sellBusiness(state, wallet, id);
      if (r.ok) { this.markDirty(); this.emit('refresh'); }
      return r;
    },
    buyUpgrade(bizId, upgradeId) {
      const r = businesses.buyUpgrade(state, wallet, bizId, upgradeId);
      if (r.ok) {
        const mr = missions.recordMissionEvent(state, 'upgrade', {businessId: bizId, upgradeId}, this.missionCtx());
        this.handleMissionResult(mr);
        this.markDirty(); this.emit('refresh');
      }
      return r;
    },
    doMaintenance(bizId) { const r = businesses.doMaintenance(state, wallet, bizId); if (r.ok) { this.markDirty(); this.emit('refresh'); } return r; },
    buySupplies(bizId, packId) {
      const r = businesses.buySupplies(state, wallet, bizId, packId);
      if (r.ok) {
        const mr = missions.recordMissionEvent(state, 'buySupplies', {businessId: bizId}, this.missionCtx());
        this.handleMissionResult(mr);
        this.markDirty(); this.emit('refresh');
      }
      return r;
    },
    enterBusiness(id) {
      const biz = businesses.getOwnedBusiness(state, id);
      if (!biz) return {ok: false, reason: 'geen-eigendom'};
      const def = getBusinessDef(id);
      if (businesses.isBusinessSuspended(biz, state.clock || 0)) return {ok: false, reason: 'geschorst', until: biz.suspendedUntil};
      if (this.hooks.canEnterBusiness && !this.hooks.canEnterBusiness(id)) return {ok: false, reason: 'afstand'};
      insideBusiness = id;
      const ok = this.hooks.enterBusinessInterior?.(id, def) !== false;
      if (!ok) { insideBusiness = null; return {ok: false, reason: 'interieur'}; }
      this.emit('enter-business', {id});
      this.markDirty();
      return {ok: true, id, def};
    },
    exitBusiness() {
      if (!insideBusiness) return {ok: false, reason: 'niet-binnen'};
      const id = insideBusiness;
      insideBusiness = null;
      this.hooks.exitBusinessInterior?.(id);
      this.emit('exit-business', {id});
      this.markDirty();
      return {ok: true, id};
    },
    isInsideBusiness() { return insideBusiness; },

    /* ---------------- productie ---------------- */
    productionView(bizId) {
      const view = prod.productionOverview(state, bizId);
      if (!view) return null;
      const eff = employees.employeeEffectsForBusiness(state, bizId, state.clock || 0);
      return {...view, staffEffects: eff, products: productsForLevel(state.level || 1), supplyPacks: CRIME_CONFIG.economy.supplyPacks};
    },
    startProduction(bizId, productId, qty = 1, minigameScore = 0.7) {
      const biz = businesses.getOwnedBusiness(state, bizId), def = getBusinessDef(bizId);
      if (!biz || !def) return {ok: false, reason: 'geen-eigendom'};
      const eff = employees.employeeEffectsForBusiness(state, bizId, state.clock || 0);
      const res = prod.startProduction({
        state, wallet, biz, def, productId, qty, minigameScore, clock: state.clock || 0,
        staffQuality: eff.quality, staffSpeed: eff.speed, staffReliability: eff.reliability,
      });
      if (res.ok) {
        this.emit('production-started', {bizId, batch: res.batch});
        this.hooks.playSound?.('machine-start');
        const mr = missions.recordMissionEvent(state, 'produce', {businessId: bizId, productId, qty: res.batch.qty}, this.missionCtx());
        this.handleMissionResult(mr);
        this.markDirty(); this.emit('refresh');
      }
      return res;
    },
    collectProduction(bizId, machineId, target = 'inventory') {
      const biz = businesses.getOwnedBusiness(state, bizId), def = getBusinessDef(bizId);
      if (!biz || !def) return {ok: false, reason: 'geen-eigendom'};
      const targetHolder = target === 'storage' ? businesses.storageHolderFor(state, bizId) : inventory;
      const res = prod.collectBatch({state, biz, def, machineId, targetHolder, clock: state.clock || 0});
      if (res.ok) {
        this.emit('toast', {big: 'BATCH KLAAR', small: `${res.batch.productName} ×${res.batch.qty} · kwaliteit ${res.batch.quality}`, duration: 2200});
        this.hooks.playSound?.('pickup');
        const mr = missions.recordMissionEvent(state, 'collect', {businessId: bizId, productId: res.batch.productId, qty: res.batch.qty}, this.missionCtx());
        this.handleMissionResult(mr);
        this.markDirty(); this.emit('refresh');
      }
      return res;
    },
    pauseProduction(bizId, machineId) { const biz = businesses.getOwnedBusiness(state, bizId); if (!biz) return {ok: false}; const r = prod.pauseProduction(state, biz, machineId, state.clock || 0); if (r.ok) { this.markDirty(); this.emit('refresh'); } return r; },
    resumeProduction(bizId, machineId) { const biz = businesses.getOwnedBusiness(state, bizId); if (!biz) return {ok: false}; const r = prod.resumeProduction(state, biz, machineId, state.clock || 0); if (r.ok) { this.markDirty(); this.emit('refresh'); } return r; },
    repairMachine(bizId, machineId) {
      const biz = businesses.getOwnedBusiness(state, bizId), def = getBusinessDef(bizId);
      if (!biz || !def) return {ok: false, reason: 'geen-eigendom'};
      const r = prod.repairFault(state, wallet, biz, def, machineId, state.clock || 0);
      if (r.ok) { this.hooks.playSound?.('repair'); this.markDirty(); this.emit('refresh'); }
      return r;
    },
    /** Test/API: laat een batch direct afronden door de klok te laten lopen. */
    advanceMinutes(minutes) { this._advanceMinutes(minutes); return this.productionView(state.businesses ? Object.keys(state.businesses).find(id => state.businesses[id]?.owned) || null : null); },

    /* ---------------- personeel ---------------- */
    getCandidates(bizId) {
      if (!candidatesCache.has(bizId)) candidatesCache.set(bizId, employees.generateCandidates(state, bizId));
      return candidatesCache.get(bizId).map(c => ({...c}));
    },
    rerollCandidates(bizId) { candidatesCache.set(bizId, employees.generateCandidates(state, bizId)); return this.getCandidates(bizId); },
    hireEmployee(bizId, candidateId) {
      const list = candidatesCache.get(bizId) || [];
      const cand = typeof candidateId === 'object' ? candidateId : list.find(c => c.id === candidateId);
      if (!cand) return {ok: false, reason: 'onbekende-kandidaat'};
      const r = employees.hireEmployee(state, wallet, bizId, cand);
      if (r.ok) {
        candidatesCache.set(bizId, list.filter(c => c.id !== cand.id));
        this.hooks.playSound?.('cash');
        this.emit('toast', {big: 'AANGENOMEN', small: `${r.employee.name} — ${r.employee.roleName}`, duration: 2200});
        const mr = missions.recordMissionEvent(state, 'hire', {employeeId: r.employee.id}, this.missionCtx());
        this.handleMissionResult(mr);
        this.markDirty(); this.emit('refresh');
      }
      return r;
    },
    fireEmployee(id) { const r = employees.fireEmployee(state, wallet, id); if (r.ok) { this.markDirty(); this.emit('refresh'); } return r; },
    setSalary(id, salary) { const r = employees.setEmployeeSalary(state, id, salary); if (r.ok) { this.markDirty(); this.emit('refresh'); } return r; },
    raiseSalary(id) { const r = employees.raiseEmployeeSalary(state, id); if (r.ok) { this.markDirty(); this.emit('refresh'); } return r; },
    trainEmployee(id) { const r = employees.trainEmployee(state, wallet, id); if (r.ok) { this.markDirty(); this.emit('refresh'); } return r; },
    promoteEmployee(id) { const r = employees.promoteEmployee(state, id); if (r.ok) { this.markDirty(); this.emit('refresh'); } return r; },
    assignEmployee(id, task) { const r = employees.assignEmployeeTask(state, id, task); if (r.ok) this.markDirty(); return r; },
    praiseEmployee(id) { const r = employees.praiseEmployee(state, id); if (r.ok) this.markDirty(); return r; },
    resolveEmployeeConflict(id, approach) { const r = employees.resolveEmployeeConflict(state, id, approach); if (r.ok) { this.markDirty(); this.emit('refresh'); } return r; },
    employeeList(bizId = null) {
      const list = Object.values(state.employees || {}).filter(e => e && (!bizId || e.businessId === bizId));
      const byBiz = {};
      for (const e of list) byBiz[e.businessId] = (byBiz[e.businessId] || 0) + 1;
      return list.map(e => ({...employees.employeeSummary(e), businessName: e.businessId ? getBusinessDef(e.businessId)?.name : null}));
    },
    paySalariesNow() {
      const r = employees.paySalaries(state, wallet, state.clock || 0, {
        onFinance: ({amount, note, category}) => finance.recordFinance(state, {amount, type: 'salaris', category: category || 'personeel', note}),
        onUnpaid: emp => { this.emit('toast', {big: 'SALARIS NIET BETAALD', small: emp.name, duration: 2400}); },
      });
      if (r.total || r.unpaid.length) { this.markDirty(); this.emit('refresh'); }
      return r;
    },

    /* ---------------- gebeurtenissen & beslissingen ---------------- */
    eventsView() { return events.eventsSummary(state); },
    triggerEvent(eventId) { const r = events.triggerEventById(state, eventId, this.eventCtx()); if (r.ok) this.markDirty(); return r; },
    resolveDecision(eventId, optionId) {
      const r = events.resolveEventOption(state, eventId, optionId, this.eventCtx());
      if (r.ok) { this.markDirty(); this.emit('refresh'); }
      return r;
    },
    eventCtx() { return {wallet, inventory, hooks: {...hooks, onNotification: n => this.notify(n)}}; },
    notify(notif) {
      this.emit('notification', {notification: notif});
      this.hooks.onNotify?.(notif);
      if (notif?.sound !== false) this.hooks.playSound?.('message');
    },

    /* ---------------- rivalen ---------------- */
    factionsView() { return rivalries.factionSummary(state); },
    factionRelation(factionId, action) {
      const r = rivalries.rivalActionEffects(state, factionId, action);
      if (r.ok) { this.markDirty(); this.emit('refresh'); }
      return r;
    },

    /* ---------------- missies ---------------- */
    missionCtx() {
      return {
        wallet, inventory, hooks: {
          onMissionComplete: (def, info) => {
            this.hooks.playSound?.('mission');
            this.emit('toast', {big: 'OPDRACHT VOLTOOID', small: `${def.title} · +€${info.reward?.money || 0}`, duration: 2800});
            this.emit('mission-complete', {def, info});
            this.hooks.saveGame?.();
          },
          onMissionFail: (def, reason) => {
            this.hooks.playSound?.('fail');
            this.emit('toast', {big: 'OPDRACHT MISLUKT', small: reason || '', duration: 2200});
          },
        },
      };
    },
    handleMissionResult(res) {
      if (!res) return;
      if (res.needsChoice) {
        this.emit('mission-choice', {mission: this.missionsView().active, choices: res.choices});
      }
    },
    missionsView() { return missions.missionsSummary(state); },
    startMission(missionId) {
      const r = missions.startMission(state, missionId);
      if (!r.ok) return r;
      const def = r.def;
      this.hooks.showSubtitle?.(def.dialogues?.start || def.intro, 3400, (getContact(def.giver)?.name || 'CONTACT').toUpperCase());
      this.hooks.playSound?.('mission');
      this.hooks.missionStarted?.(r.mission, def);
      this.emit('mission-started', {mission: r.mission, def});
      this.markDirty(); this.emit('refresh');
      return r;
    },
    talkToContact(contactId, opts = {}) {
      const profile = this.getContactProfile(contactId);
      if (!profile) return {ok: false, reason: 'onbekend-contact'};
      const active = state.missions?.active;
      let talked = false, line = null, missionRes = null;
      if (active && active.status === 'bezig') {
        const hasObj = active.objectives.some(o => o.type === 'talk' && o.contact === contactId && !o.done);
        if (hasObj) {
          // Ome Henk geeft bij zijn eerste opdracht het startpakket
          if (contactId === 'ome_henk' && active.id === 'ch1_m2' && !state.flags.henkKit) {
            state.flags.henkKit = true;
            const added = products.addProduct(inventory, 'green', 3, 60, state.clock || 0);
            if (added.ok) this.emit('toast', {big: 'STARTPAKKET', small: '3× Green (kwaliteit 60) ontvangen', duration: 2400});
          }
          line = getMission(active.id)?.dialogues?.objective || 'Goed, je bent er.';
          missionRes = missions.recordMissionEvent(state, 'talk', {contactId}, this.missionCtx());
          talked = true;
        }
      }
      if (!talked) line = this.say('greeting', profile, 'contact:' + contactId);
      profile.interactions = (profile.interactions || 0) + 1;
      this.saveContactProfile(profile);
      this.handleMissionResult(missionRes);
      this.markDirty();
      return {ok: true, talked, line, mission: missionRes, view: this.missionsView()};
    },
    chooseMissionOption(optionId) {
      const r = missions.chooseMissionOption(state, optionId, this.missionCtx());
      if (r.ok) { this.emit('mission-choice-resolved', r); this.markDirty(); this.emit('refresh'); }
      return r;
    },
    failActiveMission(reason) {
      const r = missions.failMission(state, reason, this.missionCtx());
      if (r.ok) { this.markDirty(); this.emit('refresh'); }
      return r;
    },
    missionTarget() {
      const t = missions.missionTarget(state);
      if (!t) return null;
      let pos = null;
      if (t.anchor) pos = this.hooks.locationPosition?.(t.anchor) || null;
      if (pos) t.position = {x: pos.x, z: pos.z};
      return t;
    },

    /* ---------------- carrière ---------------- */
    refreshCareer() {
      const info = career.refreshLevel(state);
      if (info.up) {
        this.emit('level-up', info);
        const unlocked = career.unlockedAtLevel(state.level);
        this.emit('toast', {big: `NIVEAU ${state.level}`, small: `${career.levelName(state.level)} — ${unlocked.features.at(-1) || ''}`, duration: 3200});
        for (const c of CONTACTS) if (c.unlockLevel === state.level) phone.addPhoneContact(state, c.id);
      }
      return info;
    },

    /* ---------------- arrestatie / politie ---------------- */
    onArrest({reason = 'aangehouden', arrestId = null} = {}) {
      for (const id of [...sessions.keys()]) this.endConversation(id, {silent: true});
      const now = state.clock || 0;
      const r = consequences.resolveArrest(state, inventory, {arrestId, clock: now, rng: () => nextRng(state)});
      if (r.duplicate) return r;
      this.hooks.closeOverlays?.();
      this.hooks.playSound?.('police');
      const def = state.missions?.active ? getMission(state.missions.active.id) : null;
      this.emit('arrest', r);
      const mr = missions.recordMissionEvent(state, 'police', {outcome: 'arrest'}, this.missionCtx());
      this.handleMissionResult(mr);
      if (r.confiscatedQty > 0) this.emit('toast', {big: 'INBESLAGNAME', small: `${r.confiscatedQty} eenheden in beslag genomen`, duration: 2600});
      this.markDirty();
      return r;
    },
    releaseArrestGuard() { consequences.releaseArrestGuard(state); this.markDirty(); },
    recordExternalFine(amount, note = 'boete') {
      const r = consequences.recordExternalFine(state, amount, note);
      if (!r.duplicate && r.paid) finance.recordFinance(state, {amount: -r.paid, type: 'boete', category: 'kosten', note});
      this.markDirty();
      return r;
    },

    /* ---------------- simulatie ---------------- */
    tick(dt) {
      if (!(dt > 0)) return;
      minuteAcc += dt * CRIME_CONFIG.gameMinutesPerSecond;
      if (minuteAcc < 1) return;
      const m = Math.floor(minuteAcc);
      minuteAcc -= m;
      this._advanceMinutes(m);
    },
    _advanceMinutes(minutes) {
      if (!(minutes > 0)) return;
      const startClock = state.clock || 0;
      state.clock = startClock + minutes;
      const clock = state.clock;
      finance.advanceFinanceCalendar(state, minutes, startClock);
      customers.updateMarket(state, minutes);
      reputation.decaySuspicion(state, minutes / 60);
      rivalries.advanceFactions(state, minutes);
      // productie per bedrijf
      for (const [id, biz] of Object.entries(state.businesses || {})) {
        if (!biz?.owned) continue;
        prod.advanceProduction(state, biz, clock, {
          onFault: (b, m, batch) => {
            this.emit('production-fault', {bizId: id, machineId: m.id, batch});
            this.notify({title: 'Productiestoring', text: `Machine ${m.id} in ${getBusinessDef(id)?.name} heeft een storing.`, type: 'production', contactId: 'system'});
          },
          onComplete: (b, m, batch, fits) => {
            this.emit('production-complete', {bizId: id, machineId: m.id, batch, storageFull: !fits});
            if (!fits) this.notify({title: 'Opslag vol', text: `De opslag van ${getBusinessDef(id)?.name} is vol. Haal de batch op.`, type: 'production', contactId: 'system'});
          },
        });
      }
      // dagelijkse bedrijfskosten
      const day = Math.floor(clock / 1440) + 1;
      const prevDay = Math.floor(startClock / 1440) + 1;
      if (day !== prevDay) {
        const costs = businesses.dailyBusinessCosts(state, wallet, clock, {
          onSuspended: (id, def, shortfall) => {
            this.notify({title: 'Bedrijf geschorst', text: `Onvoldoende saldo voor ${def.name}. Het bedrijf ligt tijdelijk stil.`, type: 'finance', contactId: 'system'});
            this.emit('business-suspended', {id, shortfall});
          },
          onMaintenanceNeeded: (id, def) => this.notify({title: 'Onderhoud nodig', text: `${def.name} heeft onderhoud nodig.`, type: 'maintenance', contactId: 'system'}),
        });
        for (const d of costs.details) finance.recordFinance(state, {amount: -d.cost, type: 'bedrijfskosten', category: 'kosten', note: 'Dagelijkse bedrijfskosten'});
        if (costs.charged) this.emit('refresh');
      }
      // personeel & salarissen
      employees.paySalaries(state, wallet, clock, {
        onFinance: ({amount, note, category}) => finance.recordFinance(state, {amount, type: 'salaris', category: category || 'personeel', note}),
        onUnpaid: emp => this.notify({title: 'Salaris niet betaald', text: `${emp.name} is niet betaald.`, type: 'finance', contactId: 'staff'}),
      });
      const empEvents = employees.advanceEmployees(state, clock, {
        onEmployeeEvent: (type, emp) => this.notify({title: 'Personeel', text: type === 'ziek' ? `${emp.name} is ziek.` : type === 'vertrek' ? `${emp.name} heeft ontslag genomen.` : `${emp.name} vraagt om een salarisgesprek.`, type: 'staff', contactId: 'staff'}),
        onEmployeeError: emp => this.notify({title: 'Fout gemeld', text: `${emp.name} meldt een probleem met de fictieve machine.`, type: 'staff', contactId: 'staff'}),
      });
      // telefoon
      const delivered = phone.deliverDueMessages(state, clock, {
        onMessage: (msg, notif) => { this.notify(notif); this.emit('message', {msg}); },
        onIncomingCall: call => { this.hooks.playSound?.('ring'); this.emit('incoming-call', {call}); },
      });
      phone.updateAppointments(state, clock);
      if (state.phone.incomingCall && clock > state.phone.incomingCall.expiresAt) {
        const missed = phone.missCall(state);
        if (missed.ok) { this.notify({title: 'Gemiste oproep', text: 'Je hebt een oproep gemist.', type: 'missed_call', contactId: missed.call.from}); }
      }
      // openstaande gevolgen
      consequences.processPendingConsequences(state, clock, {onConsequence: p => this.notify({title: 'Melding', text: p.text, type: 'system', contactId: 'system'})});
      // missies
      const fail = missions.updateMissionClock(state, minutes, this.missionCtx());
      if (fail?.ok) this.handleMissionResult(null);
      if (state.missions?.active && state.missions.active.status === 'bezig') {
        const mr = missions.checkMissionPosition(state, anchor => {
          const pos = this.hooks.locationPosition?.(anchor);
          const pp = this.hooks.getPlayerPos?.();
          if (!pos || !pp) return null;
          return Math.hypot(pos.x - pp.x, pos.z - pp.z);
        }, this.missionCtx());
        this.handleMissionResult(mr);
        if (mr?.completed || state.missions.active) missions.evaluateMissionCompletion(state, this.missionCtx());
      }
      // gebeurtenissen (vaste intervallen)
      if (clock >= (state.events.nextCheckAt || 0)) {
        let guard = 0;
        while (clock >= (state.events.nextCheckAt || 0) && guard++ < 4) {
          const ev = events.tickEvents(state, clock, this.eventCtx());
          if (ev.triggered) this.handleMissionResult(null);
          if (ev.waiting) break;
        }
      }
      this.refreshCareer();
      // actieve gesprekken verlopen
      for (const s of [...sessions.values()]) {
        if (!s.closed && clock > s.expiresAt) {
          if (s.negotiation && s.negotiation.status === 'open') {
            s.profile.patience = 0; s.profile.mood = 'geirriteerd';
            negotiations.expireNegotiation(state, s.negotiation, s.profile, clock);
            this.hooks.npcWalkAway?.(s.ped, false);
          }
          this.endConversation(s.id, {silent: true});
          this.hooks.conversationExpired?.(s.id);
        } else if (s.negotiation && s.negotiation.status === 'open' && clock > s.negotiation.expiresAt) {
          negotiations.expireNegotiation(state, s.negotiation, s.profile, clock);
          this.hooks.npcWalkAway?.(s.ped, false);
          this.emit('negotiation-expired', {sessionId: s.id});
        }
      }
      // alert bij hoge verdenking (niet elke frame; alleen op mijlpalen)
      if (state.suspicion >= 55 && !state.flags?.highSuspicionWarned) {
        state.flags.highSuspicionWarned = true;
        phone.createBusinessNotification(state, {title: 'Politie let op je', text: 'Je verdenking is hoog. Houd even rust.', type: 'police', contactId: 'sanne'});
        this.notify({title: 'Politie let op je', text: 'Je verdenking is hoog. Houd even rust.', type: 'police', contactId: 'sanne'});
      } else if (state.suspicion < 30 && state.flags?.highSuspicionWarned) state.flags.highSuspicionWarned = false;
      this.markDirty();
      this.emit('clock', {clock, minutes});
    },
    advanceTime(minutes) { this._advanceMinutes(minutes); return this.summary(); },
    /** Slaap/overslaan: productie loopt door op de spelklok. */
    advanceSleep(hours = 8) { return this.advanceTime(hours * 60); },
  };
  system.initWorldState();
  system.grantStarterGoods();
  return system;
}

/* Hulpfuncties voor de integratie met de bestaande voertuiginventaris (kofferbak). */
function makeVehicleHolder(v) {
  const inv = v.controls.inventory;
  const holder = {
    lots: [], goodsCapacity: Math.max(1, inv.capacityL),
    _syncFrom() {
      holder.lots = inv.items.filter(i => i.id.startsWith('good:')).map(itemToLot).filter(Boolean);
      holder.goodsCapacity = Math.max(1, inv.capacityL);
    },
    _syncTo() {
      inv.items = inv.items.filter(i => !i.id.startsWith('good:'));
      for (const lot of holder.lots) {
        if (!(lot.qty > 0)) continue;
        const def = getProduct(lot.product);
        const item = {id: `good:${lot.product}:q${lot.quality}`, name: `${def?.name || lot.product} (kwaliteit ${lot.quality})`, weightL: def?.weight || 1, category: 'handel'};
        try { inv.add(item, {qty: lot.qty, silent: true}); } catch (e) { /* capaciteit al gecontroleerd */ }
      }
    },
  };
  holder._syncFrom();
  return holder;
}
function itemToLot(item) {
  const m = /^good:([^:]+):q(\d+)$/.exec(item.id);
  return m ? {id: item.id, product: m[1], qty: item.quantity, quality: Number(m[2]), created: 0, expiresAt: null, expired: false} : null;
}
function addContactRecord(state, id, profile) {
  if (!id || id === 'welcome') return;
  state.contacts ??= {};
  state.contacts[id] = {
    id, name: profile.name, relation: profile.relation, trust: profile.trust,
    interactions: profile.interactions || 0, purchaseCount: profile.purchaseCount || 0,
    spent: profile.spent || 0, mood: profile.mood, cooldownUntil: profile.cooldownUntil || 0,
    budget: profile.budget, conflictMemory: profile.conflictMemory || 0, known: true,
  };
}
