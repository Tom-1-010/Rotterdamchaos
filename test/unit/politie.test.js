import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {AssetRegistry} from '../../src/assets/registry.js';
import {defFromRecord} from '../../src/vehicles/catalog.js';
import {pickModelForType} from '../../src/vehicles/runtime.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const reg = AssetRegistry.fromJSON(fs.readFileSync(path.join(ROOT, 'public/assets/registry.json'), 'utf8'));

test('politiebus: registry-record is geldig en maakt een bruikbare voertuigdefinitie', () => {
  const rec = reg.get('rc.politie_vito');
  assert.ok(rec, 'rc.politie_vito ontbreekt');
  assert.equal(rec.license.id, 'Meshy-Generated');
  assert.ok(rec.license.attribution);
  assert.equal(rec.lods.length, 3);
  for (const l of rec.lods) assert.ok(fs.existsSync(path.join(ROOT, 'public', l.file)), l.file);
  assert.ok(rec.lods[0].triangles <= 60000 && rec.lods[2].triangles < rec.lods[1].triangles && rec.lods[1].triangles < rec.lods[0].triangles);
  const d = defFromRecord(rec);
  assert.equal(d.id, 'politie_vito');
  assert.equal(d.fixedLivery, true);
  assert.ok(d.body.L > 5 && d.body.L < 5.3 && d.body.W > 1.8 && d.body.W < 2.1);
  assert.ok(d.body.r > .3 && d.body.r < .4, 'wielstraal');
});

test('politie kiest de Vito-bus alleen als die geladen is, anders de Volvo', () => {
  assert.equal(pickModelForType('estate', {police: true, rnd: () => 0}), 'volvo_v60');
  const available = new Set(['politie_vito']);
  assert.equal(pickModelForType('estate', {police: true, rnd: () => 0.1, available}), 'politie_vito');
  assert.equal(pickModelForType('estate', {police: true, rnd: () => 0.9, available}), 'volvo_v60');
  assert.equal(pickModelForType('hatch', {modelId: 'politie_vito', available}), 'politie_vito');
  assert.notEqual(pickModelForType('hatch', {modelId: 'politie_vito'}), 'politie_vito');
});

test('politieagenten: modellen + clips bestaan, clip-id\'s zijn uniek en sporen verwijzen naar het skelet', () => {
  const uuids = new Set(), boneNames = new Set(['Hips', 'Spine', 'Spine01', 'Spine02', 'neck', 'Head', 'head_end', 'headfront', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase']);
  for (const who of ['m', 'v']) {
    assert.ok(fs.existsSync(path.join(ROOT, 'public/models/people', who === 'm' ? 'Politie_Agent_M.glb' : 'Politie_Agent_V.glb')));
    for (const kind of ['idle', 'walk', 'run']) {
      const j = JSON.parse(fs.readFileSync(path.join(ROOT, `public/models/anim/politie_${who}_${kind}.json`), 'utf8'));
      assert.ok(!uuids.has(j.uuid), 'dubbele clip-uuid ' + j.name); // THREE.AnimationMixer cachet acties per uuid
      uuids.add(j.uuid);
      assert.equal(j.name, `politie_${who}_${kind}`);
      assert.ok(j.tracks.length > 20);
      for (const t of j.tracks) assert.ok(boneNames.has(t.name.split('.')[0]), 'onbekend bot ' + t.name);
    }
  }
  const walk = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/models/anim/politie_m_walk.json'), 'utf8'));
  const hips = walk.tracks.find(t => t.name === 'Hips.position');
  assert.ok(Math.abs(hips.values[0]) < 1e-6 && Math.abs(hips.values[2]) < 1e-6, 'geen root-motion in het vlak');
});
