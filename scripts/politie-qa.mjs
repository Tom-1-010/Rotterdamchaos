#!/usr/bin/env node
/* Visuele keuring van de Nederlandse politie-assets in de echte game-pagina:
 * agenten (m/v) voor-/achter-/zijaanzicht + loop- en renframe, en de politiebus met zwaailichtkit.
 *   node scripts/politie-qa.mjs [--out test/visual/politie-current]   (uitvoer: PNG's, geen baseline) */
import fs from 'node:fs';
import path from 'node:path';
import {startServer, openGame, advance, ROOT} from '../test/e2e/lib.mjs';

const args = process.argv.slice(2);
const outDir = path.resolve(ROOT, args.includes('--out') ? args[args.indexOf('--out') + 1] : 'test/visual/politie-current');
fs.mkdirSync(outDir, {recursive: true});
const server = await startServer();
const g = await openGame(server, {width: 640, height: 480, query: 'autostart=1&ao=0&gfx=high&adaptive=0'});
let failed = false;
try {
  await g.page.waitForFunction(() => !!window.rc, null, {timeout: 120000});
  await advance(g.page, 500);
  const shots = await g.page.evaluate(async () => {
    const {PEOPLE, makeRealPerson, updatePerson} = await import('/src/entities/people.js');
    const T = rc._ctx.THREE, renderer = rc._ctx.renderer, scene = rc._ctx.scene;
    const out = {};
    const shoot = (obj, {yaw = 0, dist = 3.6, h = 1.0, target = 0.95, fov = 34, w = 480, ht = 480} = {}) => {
      const s = new T.Scene(); s.background = new T.Color(0x7d8791); s.environment = scene.environment;
      obj.rotation.y = yaw; s.add(obj);
      s.add(new T.HemisphereLight(0xdfe8f2, 0x4a443c, 1.4));
      const sun = new T.DirectionalLight(0xfff1de, 2.8); sun.position.set(-3, 6, 5); s.add(sun);
      const cam = new T.PerspectiveCamera(fov, w / ht, .1, 80); cam.position.set(0, h, dist); cam.lookAt(0, target, 0);
      renderer.setSize(w, ht, false); renderer.setViewport(0, 0, w, ht); renderer.render(s, cam);
      const url = renderer.domElement.toDataURL('image/png'); s.remove(obj); return url;
    };
    for (const name of ['Politie_Agent_M', 'Politie_Agent_V']) {
      const ch = makeRealPerson('police', 1, name);
      ch.group.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(ch.group);
      out[name + '_height'] = +(box.max.y - box.min.y).toFixed(2);
      out[name + '_front'] = shoot(ch.group, {yaw: 0});
      out[name + '_back'] = shoot(ch.group, {yaw: Math.PI});
      ch.actions.idle.stop(); ch.actions.walk.reset().play(); ch.actions.walk.timeScale = 1; ch.mixer.update(.3);
      out[name + '_walk'] = shoot(ch.group, {yaw: .9});
      ch.actions.walk.stop(); ch.actions.run.reset().play(); ch.mixer.update(.2);
      out[name + '_run'] = shoot(ch.group, {yaw: .9});
    }
    return out;
  });
  // bus met zwaailichtkit zoals in het spel (police:true), op het Stadhuisplein (vlak maaiveld)
  const placed = await g.page.evaluate(() => {
    rc.game.teleport(-600, -1460);
    const v = rc.vehicles.spawn('politie_vito', {x: -612, z: -1479, yaw: 2.2, driver: 'parked', police: true});
    rc.camera.setPosition({position: [-604.5, 1.9, -1471.5], target: [-612, 1.1, -1479], fov: 48});
    return v;
  });
  console.log('bus', JSON.stringify(placed).slice(0, 160));
  await advance(g.page, 800);
  shots.game_van = await g.page.evaluate(() => {
    const {renderer, scene} = rc._ctx, cam = rc._ctx.game.getCamera();
    renderer.render(scene, cam);
    return renderer.domElement.toDataURL('image/png');
  });
  for (const [k, v] of Object.entries(shots)) if (typeof v === 'string') fs.writeFileSync(path.join(outDir, k + '.png'), Buffer.from(v.split(',')[1], 'base64')); else console.log(k, JSON.stringify(v));
  if (g.errors.length) { failed = true; console.log('console-errors:', g.errors.slice(0, 5)); }
} catch (e) { failed = true; console.error(e); } finally { await g.close(); server.close(); }
process.exit(failed ? 1 : 0);
