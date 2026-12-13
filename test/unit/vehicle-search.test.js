import test from 'node:test';
import assert from 'node:assert/strict';
import {VoertuigOpslag} from '../../src/game/vehicle-state.js';
import {SEARCH_MODES, MODE_ORDER, canSearch, searchTick, startJob, suspicionOf} from '../../src/game/vehicle-search.js';
import {ITEM_IDS, itemDef, offenceLabel} from '../../src/game/vehicle-items.js';

const fixed = () => () => .9;

test('zoekfasen: oplopende duur, diepte en vaardigheid', () => {
  let last = 0;
  for (const m of MODE_ORDER) {
    assert.ok(SEARCH_MODES[m].duration > last, m);
    last = SEARCH_MODES[m].duration;
  }
  assert.equal(SEARCH_MODES.thorough.deep, true);
  assert.equal(SEARCH_MODES.glance.deep, false);
});

test('canSearch respecteert vaardigheid, toestemming en toegang', () => {
  assert.ok(canSearch('search', {skill: .5}).ok);
  assert.ok(!canSearch('warrant', {skill: .5}).ok, 'alleen politie');
  assert.ok(canSearch('warrant', {skill: 1}).ok);
  assert.ok(!canSearch('thorough', {skill: .7, consent: false}).ok, 'geen toestemming');
  assert.ok(!canSearch('thorough', {skill: .7, access: false}).ok, 'op slot');
  assert.ok(!canSearch('glance', {skill: .7, searchedLevel: 1}).ok, 'al doorzocht');
  assert.ok(!canSearch('onzin').ok);
});

test('oppervlakkig doorzoeken vindt zichtbare voorwerpen, diep zoeken ook verborgen contraband', () => {
  const v = new VoertuigOpslag('v', 'hatch');
  v.add('console', 'wallet');
  v.add('glovebox', 'cigarettes', 1, {hidden: true, hint: 'onder de bekleding'});
  const job = startJob('glance');
  const found = [];
  for (let t = 0; t < SEARCH_MODES.glance.duration; t += .1) for (const f of searchTick(job, v, .1, fixed()).found) found.push(f);
  assert.equal(found.length, 1);
  assert.equal(found[0].entry.id, 'wallet');
  const deep = startJob('thorough', {skill: .7});
  let all = [];
  for (let t = 0; t < SEARCH_MODES.thorough.duration; t += .1) for (const f of searchTick(deep, v, .1, () => .9).found) all.push(f);
  assert.ok(all.some(f => f.entry.id === 'cigarettes' && f.hidden));
});

test('de zoekklok loopt af en levert het juiste niveau op', () => {
  const v = new VoertuigOpslag('v', 'hatch');
  const job = startJob('search');
  let done = false, guard = 0;
  while (!done && guard++ < 200) { const ev = searchTick(job, v, .1); if (ev.stepDone) done = true; }
  assert.ok(done);
  assert.equal(job.level, 2);
});

test('contraband telt mee voor het misdaadsysteem', () => {
  const found = [{entry: {id: 'cigarettes'}, legal: 'illegal'}, {entry: {id: 'wallet'}, legal: 'legal'}];
  const s = suspicionOf(found);
  assert.ok(s.points > 0);
  assert.equal(s.illegal, 1);
  assert.match(offenceLabel('cigarettes'), /marktvondst/);
});

test('catalogus: elk voorwerp heeft maat, gewicht, vorm en een niveau', () => {
  for (const id of ITEM_IDS) {
    const d = itemDef(id);
    assert.ok(d.name && d.size > 0 && d.weight >= 0, id);
    assert.equal(d.shape.length, 3);
    assert.ok(['legal', 'suspect', 'illegal'].includes(d.legal), id);
  }
  assert.equal(itemDef('customBox').legal, 'suspect');
  assert.throws(() => itemDef('bestaatniet'));
});
