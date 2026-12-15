// Fase A/B: gevels voor de hele stad (3D BAG), weer en nabewerking.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {chooseStyle, robustColor, hash01, STYLE, STYLE_NAMES} from '../../tools/worldgen/facade-style.mjs';
import {stepWeather, nextWeather, weatherLight, WEATHER_KINDS} from '../../src/world/weather.js';
import {gradeFor, bloomFor} from '../../src/engine/postfx.js';
import {FACADE_STYLES} from '../../src/world/facades.js';

test('stijlnamen van pijplijn en shader lopen gelijk', () => {
  assert.deepEqual(STYLE_NAMES, FACADE_STYLES);
});

test('gevelstijl volgt bouwjaar, hoogte en glasaandeel', () => {
  assert.equal(chooseStyle({year: 1905, height: 14, id: 'a'}).style, STYLE.HISTORIC);
  assert.equal(chooseStyle({year: 1958, height: 20, id: 'b'}).style, STYLE.WEDEROPBOUW);
  assert.equal(chooseStyle({year: 1982, height: 12, id: 'c'}).style, STYLE.POSTWAR);
  assert.equal(chooseStyle({year: 2008, height: 30, glass: .2, id: 'd'}).style, STYLE.MODERN);
  assert.equal(chooseStyle({year: 2013, height: 150, glass: .7, id: 'e'}).style, STYLE.CURTAIN);
  assert.equal(chooseStyle({year: 1990, height: 3.5, id: 'f'}).style, STYLE.LOW);
});

test('verdiepingshoogte past op de gebouwhoogte en is realistisch', () => {
  for (const [year, h, floors] of [[1930, 16, null], [1960, 31, 10], [2000, 55, null], [1975, 9.5, 3]]) {
    const s = chooseStyle({year, height: h, floors, id: String(h)});
    assert.ok(s.floorH > 2.5 && s.floorH < 4.6, `verdieping ${s.floorH}`);
    if (!floors) assert.ok(Math.abs(h / s.floorH - Math.round(h / s.floorH)) < .01, 'geheel aantal verdiepingen');
    assert.ok(s.bay > 1.3 && s.bay < 4, `travee ${s.bay}`);
    assert.ok(s.plinth <= h);
  }
});

test('stijlkeuze is deterministisch', () => {
  const a = chooseStyle({year: 1960, height: 22, id: 'NL.IMBAG.Pand.1'}), b = chooseStyle({year: 1960, height: 22, id: 'NL.IMBAG.Pand.1'});
  assert.deepEqual(a, b);
  assert.equal(hash01('x'), hash01('x'));
  assert.notEqual(hash01('x'), hash01('y'));
});

test('robuuste gevelkleur negeert ramen en schaduw', () => {
  const brick = [.55, .3, .22], win = [.05, .06, .08];
  const samples = [...Array(12).fill(brick), ...Array(6).fill(win), [.27, .15, .11]];
  const {color, glass} = robustColor(samples);
  assert.ok(color[0] > color[2] + .1, 'blijft baksteenrood');
  assert.ok(glass > .25 && glass < .4, `glasaandeel ${glass}`);
  assert.deepEqual(robustColor([]).glass, .3);
});

test('weer: overgangen naar het doel, straten drogen langzaam', () => {
  const s = {kind: 'regen', overcast: 0, rain: 0, wet: 0};
  for (let i = 0; i < 600; i++) stepWeather(s, .5);
  assert.ok(s.overcast > .99 && s.rain > .99 && s.wet > .99);
  s.kind = 'helder';
  for (let i = 0; i < 120; i++) stepWeather(s, .5);
  assert.ok(s.rain < .01, 'regen stopt');
  assert.ok(s.wet > .5, 'straat nog nat na een minuut');
  stepWeather(s, 0, true);
  assert.equal(s.wet, 0);
  for (const k of Object.keys(WEATHER_KINDS)) for (const r of [0, .3, .6, .99]) assert.ok(WEATHER_KINDS[nextWeather(k, r)]);
  const L = weatherLight({overcast: 1, rain: 1});
  assert.ok(L.sun < .5 && L.fogFar < .5);
});

test('nabewerking: nacht bloomt meer, regen ontzadigt', () => {
  assert.ok(bloomFor(1).threshold < bloomFor(0).threshold);
  assert.ok(bloomFor(1).strength > bloomFor(0).strength);
  assert.ok(gradeFor({wet: 1}).sat < gradeFor({}).sat);
  assert.ok(gradeFor({golden: 1}).hi[0] > gradeFor({}).hi[0], 'gouden uur warmer');
});

test('gevelindex: alle chunks bestaan, masker past op het terrein', () => {
  const dir = 'public/world/facades';
  if (!fs.existsSync(dir + '/index.json')) return;
  const idx = JSON.parse(fs.readFileSync(dir + '/index.json', 'utf8'));
  const T = JSON.parse(fs.readFileSync('public/world/terrain.json', 'utf8'));
  assert.equal(idx.x0, T.x0); assert.equal(idx.z0, T.z0);
  assert.ok(idx.chunks.length > 80);
  for (const c of idx.chunks) assert.ok(fs.existsSync(`${dir}/${c.key}.glb`), c.key);
  const png = fs.readFileSync(dir + '/mask.png');
  assert.equal(png.readUInt32BE(16), T.width * T.cell);
  assert.equal(png.readUInt32BE(20), T.height * T.cell);
  assert.ok(idx.source.includes('3D BAG'));
});
