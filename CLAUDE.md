# Rotterdamchaos — instructies voor Claude Code

Realistische Rotterdamse open-wereldgame in de browser (Three.js 0.160 + Vite). Eigen lichtgewicht gameframework; geen Unity/Unreal/desktopsoftware.
Alles moet via de terminal (Claude Code Cloud, ook vanaf iOS) te ontwikkelen, bouwen, testen en bij te sturen zijn. Werk **in het Nederlands** richting de gebruiker; code-identifiers mogen Engels/Nederlands gemengd blijven zoals nu.

## 1. Snelstart

```bash
npm ci                      # eenmalig
npm run dev                 # Vite op :5173 (legacy-wereld). ?world=rotterdam-dev = geografische ontwikkelwereld
npm test                    # lint + unit + build + smoke  (snel, moet altijd groen zijn)
npm run test:e2e            # api + editor + devworld (Playwright, ±2 min)
# Trage software-WebGL (cloud/SwiftShader): RC_LOAD_TIMEOUT=1800000 npm run test:smoke  (laadgrens in ms, standaard 480000)
npm run qa:visual           # visuele kwaliteitscontrole t.o.v. baselines (test/visual/)
npm run rc -- help          # CLI voor assets/wereld/geo/eval/qa
```

URL-parameters: `?autostart=1` (start direct), `?gfx=low|medium|high|ultra`, `?adaptive=0` (zet automatische kwaliteitsregeling uit — verplicht voor reproduceerbare tests), `?ao=0|1`, `?world=<wereld-id>`, `?editor=1` (editor aan), `?rc=1` (zet `window.rc` ook in productiebuild aan).

## 2. Architectuur (waar staat wat)

```
src/main.js            Nog te splitsen game-monoliet (±3200 regels): voertuigen, voetgangers, missies, HUD, kaart, opslaan, hoofdlus.
src/engine/            math, dom, random (deterministisch), stage (renderer/scene/camera/licht/hemel), collision (AABB x/z), follow-camera, performance (profielen + adaptieve regelaar)
src/config/world.js    Wegenraster, rivier, haven, bruggen van de LEGACY-wereld (alleen constanten)
src/world/             geometry (water/brughoogte), navgraph (verkeersgraaf), geo (WGS84↔RD↔lokale meters), chunks (ChunkStreamer),
                       registry (WorldRegistry: objecten met permanente id's), runtime (registry→three, chunk-streaming, colliders),
                       loader (config/districts.json + config/worlds/**), geo-layers + geo-builder (BGT/3D BAG → gemerged meshes),
                       format (compacte JSON), details/materials/rotterdam/shopping-street (legacy procedurele bouwers),
                       realworld (ECHTE stad: 3D Rotterdam-tiles, 3D BGT, NWB; dit is de hoofdwereld 'legacy'), streetprops, trams, boats,
                       osm-data (puur: koppelt public/world/osm.json — haltes, verkeerslichten, maxspeed, zebra's — aan de game),
                       stadhuisplein (Stadhuisplein + begaanbare De Après Skihut; gemeten op PDOK-luchtfoto),
                       maastoren(-data) (Maastoren-replica uit 3D BAG LoD2.2 + lobby + koopwoningen; zie docs/MAASTOREN.md), parts (gedeelde bouwhulpen)
                       stadhuisplein-panden (pleinwanden als replica: 3D BAG LoD2.2 + gevels naar Mapillary), stadhuisplein-vloer (tegels/boomspiegels),
                       erasmus-geom (puur: Erasmusbrug-as/hoogteprofiel uit NWB + dekraster) + bridgedeck (dek, masten, bovenleiding),
                       structures (puur: meerlaagse loopvlakken/hellingen/wanden per y-bereik, camera-clip) + building-plan (puur: verdiepingen, vleugels,
                       trappenhuizen, deuren → structure + visual) + building-kit (three: renderPlan, gedeelde bouwhulpen),
                       doelwater(-plan) (politiebureau Doelwater 5, 8 lagen + dakterras) en meent-garage/meent-plan (parkeergarage Meent, 2 dekken + woningpodium)
src/entities/          registry (vehicles/peds/pickups-lijsten), people (Rocketbox-avatars)
src/systems/           audio (gesynthetiseerd), trafficlights
src/game/              inventory (+wheel UI), money (wallet), property (koopwoningen), maastoren-ui (lift/makelaar), legacy procedurele voertuigmodellen
src/vehicles/         catalogus, parametrische auteur, GLB-runtime/rig, deuren/lichten/schade, voertuiginventaris, HUD
src/assets/            schema (assetrecord+validatie+budgetten), registry (AssetRegistry), loader (GLB/PBR/HDRI + cache + refcount), materials (MaterialLibrary),
                       textures (legacy canvastexturen), providers/ (polyhaven, ambientcg, sketchfab)
src/editor/            In-browser World Editor (index.js, ui.js, flycam.js)
src/api/               window.rc (AI Development Interface)
public/assets/         registry.json (+ geïmporteerde assets per categorie/provider)   public/models/ = Rocketbox-personages (behouden)
config/districts.json  Werelden + districten (bounds, bestand, spawn, projectie, seed)
config/worlds/<wereld>/<district>.json   PERMANENTE wereldbestanden (objecten met id's) — in git
data/geo/<district>/   Ruwe geodata (RD-meters) uit 3D BAG/BGT, reproduceerbaar via `rc geo fetch`
scripts/               rc.mjs (CLI), visual-qa.mjs, lib/{assets,world,geo,image-metrics,browser-cli}.mjs, vite-plugin-rc.mjs (dev-only schrijf-API)
test/unit              node:test (pure logica)   test/e2e  Playwright-scripts   test/visual  scenes.json + baseline/current/diff/report.json
```

**Importregel (voorkomt cycli):** `engine` → niets; `config` → niets; `world`/`assets`/`entities`/`systems`/`game` → `engine`+`config` (en `world`→`assets` alleen via registry-types); `api`/`editor` → alles; `main.js` mag alles. Geen import van `main.js` door andere modules. Pure modules (geen `three`/DOM) blijven pure zodat ze in Node testbaar zijn (`src/world/{geo,chunks,registry,geo-layers,format}`, `src/assets/{schema,registry}`, `src/engine/{random,performance,math}`).

Niet-gemigreerd (bewust ongewijzigd): voertuigen, voetgangers-AI, missies, HUD/kaarten, opslaan, wereldbouw van de legacy-stad staan nog in `main.js` en delen veel module-state. Splits per sectie (de `/* ===== SECTIE =====`-koppen) en gebruik na elke stap `npx eslint .` (vangt ontbrekende imports) + `npm test`.

## 3. AI Development Interface — `window.rc`

Beschikbaar in dev of met `?rc=1`. Synchroon tenzij vermeld. Alles wat de editor kan loopt hierdoor.

| Aanroep | Doel |
|---|---|
| `rc.world.listObjects({district,kind,source,tag,asset,chunk,bbox})` / `getObject(id)` | Lezen |
| `rc.world.addObject(cfg)` → id | `cfg`: `{kind,asset|proc|primitive|light,position:[x,y,z],rotation:[rad],scale,name,material,collider:{type:'box',size?},lod:{maxDistance},tags,props}` |
| `rc.world.updateObject(id,patch)` / `removeObject(id)` | id en district zijn onveranderlijk; id's worden nooit hergebruikt |
| `rc.world.loadDistrict(id)` / `unloadDistrict(id)` / `districts()` / `stats()` | District vastzetten in geheugen; anders chunk-streaming op speler-afstand |
| `rc.world.validate()` / `export(district)` / `import(json)` | Validatie (ids, assets, grenzen, duplicaten) en deterministische export |
| `rc.world.save(district)` → Promise | **Schrijft permanent naar `config/worlds/**`** (alleen `vite dev`) |
| `rc.assets.search(q,{remote,type})`, `list()`, `get(id)`, `import("polyhaven:id",{type,res})` (Promise), `optimize(id)` (Promise), `validate()` | Assetregister + online zoeken/importeren |
| `rc.materials.create({id,color,roughness,metalness,asset,repeat})`, `apply(objectId,materialId)`, `list()` | Gedeelde PBR-materialen |
| `rc.lighting.set({timeOfDay,freezeTime,exposure,sunIntensityScale})`, `get()`, `setEnvironment(hdriAssetId)` | Licht/tijd |
| `rc.camera.setPosition({position,target,fov})` (vergrendelt), `release()`, `get()` | Vaste camera voor tests/screenshots |
| `rc.performance.getStats()` / `setProfile(name)` / `budgets()` | fps, draw calls, driehoeken, geheugen, adaptieve geschiedenis |
| `rc.game.state()/teleport(x,z)/advance(ms)/entities()` | Spelstatus (zelfde als `render_game_to_text`) |
| `rc.vehicles.list()/pipeline()/instances()/state(id)` | Voertuigcatalogus, geladen GLB's, actieve voertuigen en hun rig/schade/inventaris |
| `rc.vehicles.spawn(modelId,{x,z,yaw,color,driver})/studio(modelId)/remove(id)` | Voertuig plaatsen, voor de camera zetten of opruimen |
| `rc.vehicles.setPart(id,part,open)/setColor/setLights/setIndicator/setDamage/setHandling/setLOD/repair` | Vehicle Studio-besturing (deuren, motorkap, klep, spiegels, lak, lampen, schade, LOD, rijeigenschappen) |
| `rc.editor.enable()/disable()/select(id)/setTool()/place(cfg)/focus(id)/snapshot()` | Editor |

Test-hooks (altijd aanwezig): `window.advanceTime(ms)` (vaste stappen + render), `window.render_game_to_text()`, `window.__maastoren` (teleport/ride/buy/pose, zie `docs/MAASTOREN.md`).

**CLI** (`node scripts/rc.mjs …`, uitvoer = JSON, exitcode ≠ 0 bij fouten):
`assets search|import|list|info|search-local|validate|optimize`, `world list|validate|export`, `geo fetch <3dbag|bgt> --district d --bbox minX,minY,maxX,maxY` (RD!), `geo build <district>`, `eval "<js>" [--world w] [--advance ms] [--screenshot pad]` (voert JS uit tegen `window.rc` in een headless game), `qa run|compare|list [--scene n] [--update-baseline]`.

## 4. Assetmanagement

- **Bronnen:** Poly Haven (CC0, `api.polyhaven.com`), ambientCG (CC0, `ambientcg.com/api/v3/assets`), Rotterdamse/PDOK/3D BAG-data. Sketchfab alleen met `SKETCHFAB_TOKEN` en alleen open licenties; `api.sketchfab.com` staat mogelijk niet op de sandbox-allowlist. **Geen betaalde API's of bronnen zonder toestemming van de gebruiker.**
- **Flow:** `rc assets search "bench" --type model` → `rc assets import polyhaven:<id> --type model --res 1k` (download → glTF-Transform: dedup, prune, weld, quantize, WebP-textures ≤1024, Meshopt → `public/assets/<categorie>/<provider>/<id>/*.glb` → record in `public/assets/registry.json`). Materialen: `--type material` (ambientCG `Bricks075A`, Poly Haven). HDRI: `--type hdri`.
- **Record per asset** (`src/assets/schema.js`): id (`provider.naam`), categorie, bron+url+auteur+datum, licentie (alleen CC0/CC-BY/…; CC-BY vereist `license.attribution`), `files.main`, werkelijke `dimensions` (m), materialen/textures, `lods`, `colliders`, `animations`, `cost` (driehoeken, draw calls, textuurbytes, bestandsgrootte). `rc assets validate` moet foutloos zijn.
- **Gebruik in de wereld:** `rc.world.addObject({kind:'furniture',asset:'polyhaven.street_lamp_01',position:[..]})`. De `AssetLoader` cachet bron, deelt geometrie/materialen tussen instanties en telt referenties (`disposeUnused()` geeft geheugen vrij).
- **Voertuigen:** `npm run assets:vehicles` bouwt alle catalogusmodellen naar `public/assets/vehicle/**` (GLB LOD0/1/2 + WebP-detailatlas, Meshopt) en schrijft registry-records. Extern importeren: `node scripts/rc.mjs assets import-vehicle auto.glb --license CC-BY --author ...` (eist `body` + vier `wheel_*`-knooppunten; zie `docs/vehicles.md`). `npm run qa:vehicles` maakt vier aanzichten + actiefoto per model.
- **Beschikbaar maar niet meegeleverd:** KTX2/Draco (geef `ktx2Path`/`dracoPath` aan `AssetLoader`; transcoders ontbreken), Blender headless (niet geïnstalleerd in de cloudomgeving), `toktx`. Gebruik WebP + Meshopt tot die er zijn.
- Budget per asset: prop ≤ 20k tris, voertuig ≤ 60k, gebouw ≤ 150k, textuurgeheugen ≤ 8 MB (waarschuwing, geen blokkade — maak dan LOD's).

## 5. Wereld-engine & geodata

- Coördinaten: lokale meters, **+x oost, +z zuid, +y omhoog**. Wereld `rotterdam-dev`: oorsprong = RD 92960,436066 (Erasmusbrug). `src/world/geo.js` rekent WGS84↔RD↔lokaal (getest tegen PDOK-Locatieserver, < 1 m).
- Wereldobjecten hebben **permanente id's** (`<district>.<kind>.<n>` of bron-id's zoals `NL.IMBAG.Pand.*`), worden nooit hergebruikt (`nextId` in het bestand) en zijn deterministisch (geen `Math.random` in generatie — gebruik `rngFor(seed,sleutel)` uit `engine/random.js`).
- Geodata: `rc geo fetch bgt|3dbag` (PDOK BGT: CC0; 3D BAG: CC BY 4.0) → `data/geo/<district>/` → `rc geo build <district>` → `config/worlds/…`. Gebouwvoetafdrukken komen uit BGT `pand`, hoogtes uit 3D BAG (WFS, via BAG-id gekoppeld); zonder 3D BAG-hoogte geldt `DEFAULT_HEIGHT` (feature krijgt `hs:'estimate'`). **Bekend:** 3D BAG levert in het Erasmusbrug-gebied maar ±25 van ±96 panden met hoogte. Overpass (`overpass-api.de`) geeft in de sandbox verbindingsresets; gebruik **Overture Maps** (zie hieronder).
- **Hoofdwereld = echte stad** (`src/world/realworld.js`, pijplijn `tools/worldgen/`, zie `docs/WORLD_DATA.md`): oorsprong WGS84 51.9090 N 4.4860 O, x oost, y NAP, z zuid.
- **OpenStreetMap-data via Overture Maps** (S3 GeoParquet, `overturemaps-us-west-2.s3.us-west-2.amazonaws.com`, geen sleutel): `npm run world:osm` = `tools/worldgen/overture.mjs` (range-requests, cache in `tools/worldgen/cache/overture/`) + `osm-build.mjs` → `public/world/osm.json` (tramhaltes + `route_ref`, metro, verkeerslichten, zebra's, maxspeed per NWB-knoop, veerroutes, steigers, POI's, S-routes). Overture `places` heeft geen `categories` meer maar `basic_category`/`taxonomy`. OV-lijnrelaties zitten **niet** in Overture: lijnnummers alleen waar haltes `route_ref` hebben. `osm.json` hoort bij `roads.json` (`roadsCount`); bouw het opnieuw na `pdok-build.mjs`.
- Handmatig geplaatste objecten (zonder tag `geo`) blijven behouden bij `geo build`.
- Streaming: `WorldRuntime.update(x,z)` laadt/ontlaadt chunks (128 m) met hysterese; `loadDistrict` zet een district vast. Geo-lagen worden per chunk/laag tot 1–3 meshes gemerged; gebouwen krijgen een AABB-collider per voetafdruk.
- Procedurele bouwers registreer je met `runtime.registerProcedural(naam,(obj,runtime)=>Object3D)` (zie `geo-builder.js`).

## 6. Editor

`F2` of `?editor=1` (alleen dev). Links hiërarchie per soort + toevoegen op cameracentrum, midden de wereld (rechtermuis + WASD/QE vrije camera, Shift = sneller, wiel = snelheid, klik = selecteren, gizmo T/Y/U = verplaats/draai/schaal, `Delete`, `Ctrl+D`, `F` = focus), rechts eigenschappen (transform, afmetingen, materiaal, collider, LOD-afstand, animatie, props-JSON), onder assetbibliotheek (+ online zoeken/importeren), console (voert JS uit), profiler, fouten/validatie, import/export. `💾 Opslaan` schrijft naar `config/worlds/**`. Test: `node test/e2e/editor.mjs`.

## 7. Grafische kwaliteitsstandaard

Doel is een geloofwaardig Rotterdam (GTA IV/V-niveau van sfeer, geen fotorealisme op mobiel). Richtlijnen bij elke visuele wijziging:
1. Voorkeur voor echte, gelicentieerde assets (`rc assets …`) boven nieuwe primitieve modellen voor belangrijke objecten.
2. PBR-materialen (albedo/normal/roughness) met realistische `dimensions`; Nederlandse context: baksteen, rode fietspaden, Amsterdammertjes, NL-verkeersborden/-kentekens (geel, taxi blauw), verkeerslichten NL.
3. Licht: bewolkte Hollandse lucht, neutrale IBL, zachte schaduwen; nacht heeft zichtbaar licht uit lantaarns/ramen.
4. Water: bewegende normal map i.p.v. vlak blauw (nog te doen in de legacy-wereld).
5. Een geslaagde build ≠ een geslaagde grafische wijziging: draai `npm run qa:visual`, **kijk naar de PNG's** (`Read` op `test/visual/current/*.png` en `diff/`) en vergelijk met `baseline/`. De numerieke metrics (luma, contrast, clipping, randdichtheid) vangen alleen grove fouten (te donker, vlak, overbelicht, lege scène).

## 8. Visuele QA-procedure

`scripts/visual-qa.mjs` + `test/visual/scenes.json`: vaste camera, tijd (`freezeTime`), seed (Math.random wordt gemulberry32'd vóór game-code), resolutie, `gfx=high&adaptive=0`, HUD verborgen (behalve mobiel). Output `test/visual/{current,diff,baseline}` + `report.json`.
- Scenes staan op echte plekken (Lijnbaan, Markthal, Erasmusbrug, Coolsingel, Maas, halte Beurs). QA wacht tot `__stats().rw.pending` 0 is (grond-chunks/scherpe gevels geladen).
- Nieuwe scene: voeg toe aan `scenes.json` (`camera.position/target`, of `focus:{type:'vehicle'|'ped',index,distance,height}` / `focus:{type:'stop',name:'Beurs',distance}`), draai met `--scene naam --update-baseline`, **bekijk het beeld** (camera in een gebouw is een veelgemaakte fout — gebeurde al bij `nacht`).
- Verbeteren: baseline = "voor"; pas aan; draai `qa run`; bekijk `current` + `diff`; bij bewuste verbetering `--update-baseline` en leg in de commit uit waarom. `--strict` laat ook kwaliteitsbevindingen falen.
- Software-WebGL (SwiftShader) is trager en wijkt af van echte GPU's; diff-drempel 1,5 % (`personage` 8 % door animatie). Prestaties daarin zijn **geen** maat voor echte hardware.

## 9. Performance Engine & budgetten

Profielen `low/medium/high/ultra` (`src/engine/performance.js`) bepalen pixelratio, schaduwformaat/aan-uit, zichtafstand, AO, verkeers- en NPC-aantallen, detailradius. `detectProfile` kiest bij start (SwiftShader → low). `PerformanceController` degradeert bij >1,3× frametijdbudget gedurende 2,5 s in volgorde: resolutie → AO → zichtafstand → schaduwformaat → dichtheid → schaduw uit → lager profiel; verbetert na 10 s ruim onder budget. Doel (geen garantie): **60 FPS desktop, 30 FPS mobiel (`pointer:coarse`)**. Budgetten (`rc.performance.budgets()`): ≤ 2500 draw calls, ≤ 1,5 M driehoeken; smoke-test faalt boven 3500 draw calls. Bestaande optimalisaties behouden: instanced details per 80 m-cel, afstands-culling van scenery/voertuigen/voetgangers, AO-zelfuitschakeling, mixers >70 m op 4 Hz.
Nog niet geïmplementeerd: texture streaming, runtime-instancing van registry-objecten (alleen gedeelde geometrie via clone), LOD-wissel per asset (alleen `lod.maxDistance`-culling), object-pooling buiten bestaande voetganger/voertuigpool.

## 10. Ontwikkelregels

1. Lees eerst de betrokken module en `git log`; wijzig minimaal. Geen functionaliteit verwijderen zonder aantoonbare noodzaak; backwards compatible (savegame-sleutel `maassluisViceSaveV1` en coördinaten van de legacy-wereld blijven geldig).
2. Geen circulaire imports, geen dubbele logica: zoek eerst in `engine/`, `world/`, `assets/`.
3. Generatie deterministisch (`rngFor`); alleen speel-/effect-code mag `Math.random` gebruiken.
4. Elke nieuwe pure module krijgt een unit-test in `test/unit/`; elk e2e-relevant gedrag een stap in `test/e2e/`.
5. Na elke wijziging: `npx eslint .` (no-undef!), `npm test`; bij wereld/visuele wijziging ook `test:e2e` en `qa:visual` — en daadwerkelijk de beelden bekijken.
6. Commit klein en per fase; claim een fase pas als de bijbehorende test aantoonbaar slaagt; rapporteer beperkingen eerlijk.
7. Geen secrets in de repo (`.env*` staat in `.gitignore`); `SKETCHFAB_TOKEN` alleen als omgevingsvariabele.
8. `vite-plugin-rc.mjs` is dev-only, bindt aan localhost en schrijft uitsluitend naar `config/worlds/**` en `public/assets/**`.

## 11. Impactchecklist (vóór én na elke wijziging)

- Imports/exports en gedeelde helpers (`npx eslint .`, `rg` op de gewijzigde naam), `npm run build`, runtime zonder console-errors (`npm run test:smoke`).
- Physics/colliders (`engine/collision.js`, `colliders`-lijst; runtime registreert/verwijdert eigen colliders) en `followDistance` (camera).
- Missies, verkeersroutes (`world/navgraph.js`), verkeerslichten, tram (`world/rotterdam.js`).
- Minimap/wereldkaart (`MAPV`, `drawMinimap`, `drawBigMap`) bij elke wijziging van wereldgrenzen.
- Savegames (`SAVE_KEY`, `loadSaveData/applyLoadedSave`) en bestaande coördinaten.
- Inventaris/slow motion (`game/inventory.js`, `wheel.js`, `wheel.state.step` in `simulate`) — test `test/unit/inventory.test.js`.
- Toetsenbord én touch-besturing (joystick/knoppen; editor zet `INPUT.enabled=false`).
- API-routes/middleware: alleen de dev-routes `/__rc/*`; omgevingsvariabelen: alleen `SKETCHFAB_TOKEN`.

## 12. Verboden regressies

Console-errors bij opstarten; spel niet meer startbaar (`#startBtn`, `?autostart`); lopen/rennen/kaart/pauze stuk; save/continue stuk; verkeer vastlopen; voetgangers in muren; draw calls > budget; luma/contrast-schending in QA zonder bewuste reden; asset zonder licentie of met onbekende licentie in `registry.json`; niet-deterministische wereldgeneratie; `window.rc` in productie zonder `?rc=1`; hergebruikte of gewijzigde object-id's.

## 13. Status van de herinrichting (eerlijk overzicht)

| Fase | Stand |
|---|---|
| 1 Architectuur/regressietests | **Deels klaar:** utils, audio, stage, texturen, wereldconfig, geometrie, navgraph, collision uit `main.js`; eslint-vangnet; unit-, smoke-, e2e- en visuele tests. `main.js` is nog ±4000 regels. |
| 2 Asset Manager, World Engine, AI-API | **Klaar en getest** (assets zoeken/importeren/optimaliseren/registreren, chunk-streaming, registry, `window.rc`, CLI). Sketchfab, KTX2, Draco, Blender: niet getest/niet beschikbaar. |
| 3 Editor + kwaliteitscontrole | **Klaar en getest** (editor-e2e, 16 visuele scenes op echte Rotterdamse plekken (incl. Stadhuisplein en Skihut-interieur); baselines 13-12-2026 vernieuwd omdat ze nog de oude procedurele stad toonden). Animatie-editor en LOD-editor zijn minimaal (clipnaam, max-afstand). |
| 4 Afgewerkt testgebied Erasmusbrug | **Begonnen, niet af:** geografisch correct skelet (BGT-wegen/fietspaden/water/bruggen, 96 panden als blokken, bomen, straatmeubilair) in `rotterdam-dev`. Nog zonder Erasmusbrug-pyloon, gevelassets, voertuigen, mensen, geluid. |
| 5 Hoogwaardige assets/voertuigen/personages/geluid | **Voertuigen gestart/werkend:** 20 CC0 GLB-modellen via `src/vehicles/` + `scripts/build-vehicle-assets.mjs`, met LOD/Meshopt/WebP, deuren, wielen, interieur, verlichting, schade, inventaris en Vehicle Studio. Zie `docs/vehicles.md`. Personages/geluid ongewijzigd. |
| 6 Overige stadsdelen | **Niet gestart.** |
| 7 OSM-verrijking echte stad | **Klaar en getest** (unit `osm-data.test.js`, smoke, visuele QA): echte tramhaltes + haltepalen + bestemmingsborden, 137 echte verkeerslichtkruisingen, OSM-maxsnelheden voor AI-verkeer, veerdienst/waterbus/watertaxi's, kaartlaag, bezorgklussen naar echte zaken, zebrapaden op 687 OSM-oversteekplaatsen, winkelborden met echte zaaknamen (bordatlas per chunk). Beperking: lijnnummers maar deels uit OSM; bootmodellen procedureel. |
| 9 Stadhuisplein-panden naar Mapillary | **Klaar en getest** (unit `stadhuisplein-panden.test.js`, smoke-stap 'pleinwanden als replica', QA-scenes `plein-zuidwand`/`plein-noordoost`/`plein-west`/`plein-nacht` op Mapillary-standpunten): zeven pleinwanden uit 3D BAG LoD 2.2 (`tools/stadhuisplein/`, `public/world/stadhuisplein/panden.json`) met parametrische gevels per waargenomen stijl, betonskelet-reliëf, luifels, nachtverlichting; fotomodel binnen de voetafdrukken weggesneden; tegelvloer met lichte banden; verzonnen monument vervangen door de echte ronde boombank. Zie `docs/STADHUISPLEIN.md`. Beperking: parametrisch (geen reclames/exacte raamaantallen), Mapillary-midden vooral 2016; Mapillary-token alleen als sessiegeheim, beelden niet in de repo. |
| 10 Erasmusbrug 1:1 | **Klaar en getest** (unit `erasmus-geom.test.js`, smoke, QA `erasmusbrug`/`brug-vogelvlucht`): as uit beide NWB-rijrichtingen (incl. boog Vasteland), gecentreerd op de BGT-lichtmasten; glad hoogteprofiel (7,1 → 15,5 → 6,0 m NAP) dat dek-/maaiveldraster en NWB-knoophoogtes corrigeert (gaten −2…−7 m en pyloonvoet 10,8 m weg); dwarsprofiel 33,8 m opgemeten op PDOK-luchtfoto; masten op de 56 echte BGT-posities met tramdwarsdraden + rijdraden, slagbomen bij de basculeklep, basculevoeg (s≈251), leuning met spijlen, betonnen pijlers i.p.v. kapotte foto-atlas. Beperking: tuiverankeringskasten niet geplaatst (model levert geen bruikbare ankerpunten); noordelijke boog blijft fotomodel. |
| 11 Nederlandse politie (Meshy) | **Klaar en getest** (unit `politie.test.js`, `scripts/politie-qa.mjs`): Vito-politiebus (LOD0-2, losse wielen) en agent/agente (gerigd, lopen/rennen) via Meshy-API; zie `docs/POLITIE.md`. Beperking: bus deuren niet beweegbaar, agenten zonder gebaren. |
| 12 Wegen rond de Erasmusbrug (luchtfoto-check) | **Klaar en getest** (unit `osm-data.test.js`: `internalArm`/`crossingOnArm`/`stopLineSide`, smoke, QA): zebrapaden niet meer op de verbindingsstukken binnen grote kruispunten (Wilhelminaplein, Vasteland) en niet dubbel naast echte OSM-oversteken; OSM-zebra's gericht op de weg met de kortste oversteek; stopstrepen aan de juiste (rechter) kant vóór oversteken bij verkeerslichten; rijstrookscheiding 3/9 m op gescheiden rijbanen; geen kant-/strookstrepen op het kruispuntvlak; zuidelijk landhoofd met het dwarsprofiel van het dek tot het Wilhelminaplein (verfrommelde BGT-grond + fotovlakken weg, hoogte uit NWB); noordelijk landhoofd asfalt i.p.v. bruine 'verharding'; stoep/verharding grijsbeige zoals op de luchtfoto. Beperking: geen pijlen/opstelstroken, fietsoversteek-markering of busbanen; elders in de stad niet per kruispunt nagelopen. |
| 13 Stadsbrede upgrade (A–F) | **Grotendeels klaar, visueel gecontroleerd** (unit `citywide.test.js`, `shops.test.js`): A nabewerking (HDR, bloom, ACES, grading) + weer (helder/bewolkt/regen, natte straten, plassen; `rc.lighting.set({weather})`); B 5.804 panden uit 3D BAG met procedurele gevelshader (`facades.js`, `tools/worldgen/facade-build.mjs`), landmarks houden het fotomodel; C Kubuswoningen als replica (`kubus.js`); D NL-straatmeubilair (Sketchfab + Meshy); E ±56 begaanbare winkels in echte OSM-zaken (`shops.js`, `__shops`); F 10 Meshy-rekwisieten (300 credits, `tools/meshy/props.json`). Beperking: Euromast/Markthal nog fotomodel; winkelinterieurs generiek per soort; laden met `gfx=high` ±9 min in SwiftShader. Sketchfab-modellen deels NC/ND/Standard (privéproject, keuze eigenaar). |
| 8 Stadhuisplein + Skihut | **Klaar en getest** (unit `stadhuisplein.test.js`, smoke-stap 'Skihut begaanbaar', QA-scenes `stadhuisplein`/`skihut`): terrasvelden, wintertuinen met echte naamborden, parasols, schermen, heaters, monumentplateau, De Après Skihut met chaletgevel en interieur. Mechanisme `RW.addInterior` (eigen wanden, deur in pandcontour, camera binnen, fotomodel weggesneden) is herbruikbaar voor andere panden. Beperking: geen Street View/Google-beelden gebruikt (niet toegankelijk/ToS); gevels zijn naar luchtfoto en OSM, interieur is een interpretatie. |
| 11 Maastoren + koopwoningen | **Klaar en getest** (unit `maastoren.test.js`, smoke-stap 'Maastoren', QA-scenes `mt-*`): replica uit 3D BAG LoD 2.2 met gevel-shader (antraciet→zilverwit), plint/entree/luifel en omgeving, begaanbare lobby met liften, Rivierstudio (40e) en Maas Penthouse (42e–43e) volledig ingericht (CC0 Poly Haven + procedureel), kopen/bezichtigen/slapen/thuisbasis in de savegame. Interieurs met verdiepingen via `RW.addInterior({level:true})`. Beperking: geen echte interieurfoto's bereikbaar (Wikimedia 429, brochurehost geblokkeerd); woningen zijn fictief (de toren is een kantoorgebouw). |,
| 12 Politiebureau Doelwater + parkeergarage Meent | **Klaar en getest** (unit `structures.test.js`, `buildings.test.js` met looptest vanaf de straat naar elke verdieping/dak; smoke-stap; QA-scenes `doelwater`, `doelwater-hal`, `meent-garage`): BAG-contouren, alle 7 verdiepingen + dakterras met trappenhuizen, cellencomplex, binnenhof-dienstgarage, oostvleugel 1935; interieur ingericht met 14 Poly Haven-modellen (CC0) en 6 eigen Meshy-modellen (`tools/worldgen/meshy/`, 45 credits), meubels per verdieping/cel gestreamd; garage met 2 dekken, helling, 528 vakken (geparkeerde auto's), woningen op het podium. Motor `RW.addStructure` (meerdere verdiepingen) is herbruikbaar. Beperking: geen binnenfoto's gevonden → interieur is een interpretatie; Meshy's openbare bibliotheek is niet via de API doorzoekbaar. Laden met `gfx=high` duurt in deze container ±8 min (bestond al); `RC_LOAD_TIMEOUT` (ms) verhoogt de e2e-grens. |

## 14. Licenties

Rocketbox: MIT (`public/models/LICENSE-Rocketbox.md`). Poly Haven & ambientCG: CC0. PDOK BGT: CC0. 3D BAG: CC BY 4.0 (bronvermelding "3D BAG door 3DGI et al."). OSM/Overpass/Overture-transportation+base (ODbL) alleen met bronvermelding en share-alike: `public/world/osm.json` is een ODbL-database (bronvermelding staat op de grote kaart). Overture places: CDLA-Permissive-2.0. Mapillary (CC BY-SA 4.0): alleen als visuele referentie, geen beelden in de repo; vereist eigen clienttoken (nooit committen). Meshy-gegenereerde assets: licentie-id `Meshy-Generated` (zie `docs/POLITIE.md`; `MESHY_API_KEY` alleen als omgevingsvariabele). Elk asset staat met licentie in `public/assets/registry.json`.
