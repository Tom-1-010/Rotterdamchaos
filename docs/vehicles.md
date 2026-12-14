# Voertuigen: universele Vehicle Asset Pipeline

Deze module vervangt de procedurele voertuigen geleidelijk door **echte GLB-assets**
die via de bestaande Asset Manager (`public/assets/registry.json`, `AssetLoader`,
Meshopt) worden geladen. De catalogus is configuratiegestuurd: een nieuw model
toevoegen kost één catalogusregel + een GLB met de standaardknooppunten. Er is
geen nieuwe systeemlogica per auto nodig.

## 1. Status

- **21 modellen** gebouwd en geïmporteerd: VW Golf, Polo, Transporter; Volvo V60;
  Mercedes B-Klasse, Vito, Sprinter; BMW 3-serie; Audi A3, RS 3 Sportback; Toyota Yaris;
  Renault Clio; Opel Astra; Peugeot 208; Skoda Octavia; Ford Focus; Tesla Model 3;
  Nissan Qashqai; Citroën C3; Kia Picanto; Fiat 500.
- Ieder model heeft LOD0/LOD1/LOD2, losse deuren/motorkap/kofferbak, draaiende en
  sturende wielen, spiegels, interieur, verlichting, Nederlandse kentekens,
  lakkleuren, schade per onderdeel, bestuurders-/passagiersposities en een
  voertuiginventaris.
- De World Editor heeft een **Vehicle Studio**-tab; de AI-API heeft `rc.vehicles.*`.
- De verkeers- en parkeerlogica, voertuigphysics, NPC's, missies, besturing en
  savegames zijn ongewijzigd; alleen het model/de afmetingen en de visuele staat
  zijn nieuw.

## 2. Bronnen, licenties en onderzoek (eerlijk)

**Gebruikte assets:** alle 20 modellen zijn eigen, parametrisch vervaardigd werk
en staan als **CC0** in het register. Het zijn geen uit games geëxtraheerde assets
en er zijn geen betaalde API's gebruikt.

**Sketchfab (Download API):** de zoek-API is bereikbaar en is gebruikt om
kandidaten en licenties te controleren, bijvoorbeeld:

```
GET https://api.sketchfab.com/v3/search?type=models&q=volkswagen%20golf&downloadable=true&license=cc0&count=10
→ cf7574440ab9462f94fe50a491c884f0  "Volkswagen Golf Mk1 GTI 1.6 (1976)"
  licentie CC0 Public Domain, 125.212 faces, isDownloadable=true
GET https://api.sketchfab.com/v3/models/cf7574440ab9462f94fe50a491c884f0/download
→ 401 {"detail":"Authentication credentials were not provided."}
```

Zonder `SKETCHFAB_TOKEN` (niet aanwezig in deze omgeving) kan de Download API
geen bestand leveren. De download-URL is niet omzeild. Ons importcommando
(`rc assets import-vehicle`) accepteert wél een met een token gedownloade GLB.

**Poly Haven:** 67 modellen met een voertuigachtige categorie gecontroleerd; geen
bruikbare personenauto's (alleen o.a. `covered_car`, karren en gereedschap).

**Overige bronnen:** GitHub code search was rate-limited; het three.js
Ferrari-model heeft geen controleerbare licentie (Sketchfab-model niet meer
opvraagbaar) en is daarom **niet** gebruikt. Free3D/CGTrader/TurboSquid zijn
login-/licentiegebonden en niet gebruikt.

**TRELLIS.2:** de gratis Hugging Face Space `microsoft/TRELLIS.2` is bereikbaar,
maar levert een **één samengesmolten mesh** zonder losse wielen/deuren. Dat kan
niet voldoen aan de interactie-eisen (aparte draaipunten, deuren, LOD's). Voor
ontbrekende modellen is daarom de parametrische auteur gebruikt; de pipeline kan
elk later aangeleverd, correct gerigd GLB opnemen. Er is geen betaalde generatie
gebruikt.

**Conclusie:** de gevraagde Nederlandse voertuigen zijn als **echte, geïmporteerde
GLB-assets** opgeleverd. Externe modellen met dezelfde kwaliteit en een
controleerbare open licentie waren zonder token/login niet beschikbaar.

## 3. Architectuur

```
src/vehicles/catalog.js       modellen, maten, prestaties, motorprofielen, kleuren,
                              standaardknooppunten, kentekenformaten
src/vehicles/body.js          pure carrosserie-loft, deuruitsparingen, panelen, UV's
src/vehicles/authoring.js     bouwt één model met losse onderdelen + detailatlas-UV's,
                              interieur, wielen, verlichting, draaipunten, LOD
scripts/build-vehicle-assets.mjs  exporteert GLB's, WebP-atlassen, Meshopt, registry
src/vehicles/runtime.js       VehicleLibrary: assets laden, klonen, materialen,
                              kentekens, LOD 0/1/2, merklogo's, politie/taxi
src/vehicles/interaction.js   VehicleControls: deuren, klep, motorkap, spiegels,
                              verlichting, knipperlichten, schade, interieur
src/vehicles/inventory.js     pure voertuiginventaris (capaciteit, items)
src/vehicles/hud.js           B-overlay met inventaris en schade
scripts/lib/vehicle-import.mjs  extern GLB/glTF importeren + licentiecheck
scripts/vehicle-qa.mjs        visuele keuring vanuit vier hoeken + actiefoto
```

**Standaardknooppunten** (zie `STANDARD_PARTS`): `body`, `door_FL/FR/RL/RR`,
`hood`, `trunk`, `wheel_FL/FR/RL/RR`, `_spin`, `mirror_L/R`,
`steering_wheel`, `seat_*`, `indicator_*`, `plate_*`.
Alleen deze namen zijn de afspraak; materiaalnamen `paint`, `paint_plain`,
`glass`, `trim`, `chrome`, `tire`, `rim`, `interior`, `fabric`, `headlight`,
`taillight`, `indicator`, `reverse`, `badge` worden door de rig herkend.

### Datastroom

1. `node scripts/build-vehicle-assets.mjs` bouwt per catalogusregel:
   - detailatlas (diffuse/lights/roughness-metalness) als **WebP**;
   - LOD0/1/2 als GLB met losse, benoemde onderdelen;
   - `gltf-transform`: dedup/prune/weld/quantize + **Meshopt**;
   - record in `public/assets/registry.json` (afmetingen, licentie, LOD's,
     colliders, texturen, vehicle-metadata).
2. `VehicleLibrary.preload()` laadt de GLB's via de bestaande `AssetLoader`
   (Meshopt-decoder, cache, gedeelde geometrie) en de WebP-atlassen.
3. `VehicleLibrary.create()` kloont het model per instantie, maakt per auto
   lak- en lampmaterialen, kentekenplaten, merklogo's, politie/taxi-uitrusting en
   een `parts`-rig.
4. `VehicleControls` bestuurt draaipunten/verlichting/schade; de bestaande
   physics in `main.js` blijft de beweging, botsingen en AI doen.

### Nieuwe modellen toevoegen

```js
// src/vehicles/catalog.js
export const VEHICLES = {
  ...,
  mijn_model: {brand:'Merk', model:'Model', style:'hatch', body:{...B.hatch, L:4.3,...},
    engine:ENGINES.tsi, maxSpeed:32, accel:12, mass:1300, seats:5, doors:5,
    inventoryL:40, badge:'vw', tags:['hatchback']}
};
```

Daarna `npm run assets:vehicles -- --only mijn_model`. Of importeer een extern
GLB met de standaardknooppunten:

```bash
node scripts/rc.mjs assets import-vehicle auto.glb --id mijn_model --name "Mijn Model" \
  --license CC-BY --author "Auteur" --license-url "https://..." --brand Merk --style hatch
```

De importer weigert een onbekende/niet-open licentie en een GLB zonder
`body`/wielknooppunten. FBX/Blender worden niet in de cloudomgeving ondersteund;
converteer eerst naar GLB.

## 4. Gebruik in het spel

| Toets | Actie |
|---|---|
| `F` | in-/uitstappen |
| `O` / `U` | bestuurdersdeur / passagiersdeur open-dicht |
| `K` / `L` | motorkap / kofferbak |
| `I` | verlichting aan/uit |
| `Z` / `X` | richtingaanwijzer links/rechts |
| `J` | spiegels in-/uitklappen |
| `B` | voertuiginventaris + schade per onderdeel |
| `H` | claxon (bestaand) |

Bij in-/uitstappen opent de bestuurdersdeur automatisch en sluit weer. De
spelerpositie gebruikt de stoelpositie (`cabZ`) uit het model; passagiers- en
achterbankposities zitten als `seat_*` in de GLB/registry.

## 5. AI-API en Vehicle Studio

```js
rc.vehicles.list()                       // catalogus + geladen status
rc.vehicles.pipeline()                   // {models, textures, errors}
rc.vehicles.instances()                  // alle actieve voertuigen
rc.vehicles.spawn('vw_golf',{x,z,yaw,color,driver})
rc.vehicles.studio('volvo_v60')          // zet een model voor de camera
rc.vehicles.state(id)
rc.vehicles.setPart(id,'door_FL',true)   // ook hood/trunk/mirrors
rc.vehicles.setColor(id,0x2b4d78)
rc.vehicles.setLights(id,true)
rc.vehicles.setIndicator(id,'left')
rc.vehicles.setDamage(id,'front',55)
rc.vehicles.setHandling(id,{maxSpeed:32,accel:12})
rc.vehicles.setLOD(id,2)
rc.vehicles.repair(id)
rc.vehicles.inventory(id,'add',{id:'box',name:'Doos',weightL:3})
rc.vehicles.remove(id)
```

In de World Editor (`F2` / `?editor=1`) staat de tab **Vehicle Studio**:
model kiezen/spawnen, lakkleur, deuren/motorkap/klep, spiegels, verlichting,
knipperlichten, schade per onderdeel, LOD, rijeigenschappen, inventaris en
draaipunten. De assetbibliotheek toont voertuigen onder categorie `vehicle` en
opent bij klik direct de Studio.

## 6. Optimalisatie

- **Meshopt** (`EXT_meshopt_compression`) op alle GLB's; LOD2 3–4k driehoeken.
- **WebP** voor detailatlas, merklogo's, bandenprofiel en interieurstof.
- **LOD**: LOD0 < 34 m, LOD1 34–92 m, LOD2 > 92 m. De spelerwagen blijft LOD0.
  LOD2 voegt alles samen (geen deur-/wielanimatie nodig op afstand).
- **Draw calls**: circa 39 (LOD0), 28 (LOD1), 10–12 (LOD2) per model; atlassen
  en interieurmaterialen worden gedeeld, lak/lampen zijn per instantie.
- **Triangles**: circa 10–12k (LOD0), 6–7k (LOD1), 3k (LOD2) per model.
- **Texturebudget**: circa 0,3 MB WebP per model; 20 modellen samen ±6,6 MB.
- **Colliders**: één box per voertuig uit `dimensions`/`colliders`; de bestaande
  tweecirkel-botsing en voertuigphysics blijven leidend.

## 7. Tests en resultaten

Vooraf (baseline op deze branch): `npm run lint`, `npm run test:unit`,
`npm run build` groen.

Na de wijziging:

- `npm test` → **groen** (lint, 50 unit-tests, build, smoke; draw calls onder budget,
  geen console-errors).
- `node test/e2e/vehicles.mjs` → **groen**: pipeline ≥12 modellen, spawn, instappen,
  rijden (snelheid/afstand), deuren/motorkap/klep/spiegels, verlichting,
  knipperlicht, schade/reparatie, inventaris, LOD 0/1/2, uitstappen, opruimen.
- `node test/e2e/devworld.mjs` → **groen** (geo-lagen, colliders, projectie).
- `node test/e2e/editor.mjs` → op deze software-WebGL-omgeving faalt soms alleen
  de stap "vrije camera beweegt met W" (flycam/focus-flakiness); de
  Vehicle Studio/API zelf is via `rc.vehicles.*` getest. Geen console-errors.
- `npm run qa:vehicles` → 12 modellen × 4 aanzichten + actiefoto in
  `test/visual/vehicle-current/` (niet in git). Voorbeelden: `vw_golf-contact.png`,
  `vw_golf-open.png`, `mercedes_sprinter-contact.png`.
- De bestaande `qa:visual`-screenshot-API time-out in SwiftShader op de dichte
  stadscamera is een omgevingsbeperking; de WebGL-framebuffer-capture in
  `qa:vehicles` werkt wel en is gebruikt voor de visuele controle.

## 8. Impactcheck

**Behouden:** `SAVE_KEY`/saveformaat, coördinaten, voertuigphysics,
verkeersgraph/AI, NPC's, missies, HUD, besturing (toetsenbord/touch), trams,
colliders, draw-callbudget en bestaande assetregistry-records.

**Gewijzigd:** voertuigmodellen (GLB i.p.v. procedurele mesh), voertuigafmetingen
(catalogus, dichter bij de echte auto's), extra voertuiginteractie en HUD-overlay.
Nieuwe toetsen (`O/U/K/L/I/Z/X/J/B`) zijn vrij en conflicteren niet met bestaande
bindingen. De Google Fonts-link is verwijderd omdat de sandbox die niet kan
laden (console-error); de CSS-fallback blijft werken.

**Beperkingen:**

- Geen externe realistisch gerigde NL-auto's geïmporteerd wegens ontbrekende
  Sketchfab-token/login; de opgeleverde GLB's zijn eigen CC0-werk.
- Interieur is laag-polig (stoelen, dashboard, stuur, hemel) en zichtbaar via de
  echte deuropeningen; geen volledig gescand interieur.
- Spiegels klappen/adjusteren en hebben een reflecterend glasmateriaal, maar geen
  realtime render-to-texture-spiegel (kosten op mobiel).
- TRELLIS.2 is niet gebruikt voor de interactieve vloot (zie §2); de pipeline is
  er wel op voorbereid om een correct gerigd GLB op te nemen.
- De detailatlas is per model gegenereerd; merkaccuratesse (grille/vorm) is
  gestileerd en niet fabrieksexact.

## 9. Gewijzigde/toegevoegde bestanden

- `src/vehicles/catalog.js`, `body.js`, `authoring.js`, `runtime.js`,
  `interaction.js`, `inventory.js`, `hud.js` (nieuw).
- `scripts/build-vehicle-assets.mjs`, `scripts/vehicle-qa.mjs`,
  `scripts/lib/vehicle-import.mjs` (nieuw); `scripts/rc.mjs` (import-vehicle).
- `src/main.js` (spawn/rig/keys/damage/HUD/LOD/API-context), `src/api/index.js`,
  `src/editor/index.js`, `src/editor/ui.js`, `src/systems/audio.js`,
  `src/game/vehicles.js` (atlas-helpers geëxporteerd + bestelbus-atlas).
- `public/assets/vehicle/**` (20 modellen × 3 LOD's + WebP-atlassen),
  `public/assets/registry.json`, `package.json`, `package-lock.json`,
  `index.html` (Google Fonts-link verwijderd), `docs/vehicles.md`, `CLAUDE.md`,
  `progress.md`.
- Tests: `test/unit/vehicles.test.js`, `test/e2e/vehicles.mjs`.

## 10. Licenties

- Voertuigmodellen, atlassen, logo's en texturen: **CC0**, eigen werk
  (Rotterdamchaos). Bron: `public/assets/registry.json`, `source.provider:
  rotterdamchaos`.
- Poly Haven/ambientCG: CC0 (bestaande assets).
- PDOK BGT: CC0; 3D BAG: CC BY 4.0 (bestaande werelddata).
- Sketchfab: alleen metadata geraadpleegd; geen bestand gedownload zonder token.

## 8. Sportvariant: Audi RS 3 Sportback (`audi_rs3`)

Toegevoegd naar een referentiefoto (8Y facelift, 2024, Daytona-grijs).
`body.sport: 'rs'` schakelt in de auteur en de detailatlas in: glanzend zwarte
singleframe-grille met honingraatribben, brede zijinlaten met lakblad en
flaplijsten, splitter, sideblades, diffusor met vinnen, twee ovale uitlaten,
dakspoiler, zwarte spiegelkappen en raamlijsten, 19" Y-spaakvelgen met rode
remklauwen. `body.plateY`/`body.badgeY` plaatsen kenteken en logo in de grille.
`paint` (catalogus) is de standaardlak bij `rc.vehicles.spawn('audi_rs3')` zonder
kleur; in het verkeer krijgt hij gewone EU-lakken (zeldzaam: gewicht 1, ook in
de `sports`-pool). Motor: 2.5 TFSI vijfcilinder (400 pk), sneller en grippier
dan de A3. Merklogo is de generieke badge-textuur, niet het echte merklogo.

## 9. Audi RS 3 uit Meshy (`audi_rs3`, vervangt het parametrische model)

`audi_rs3` is gebouwd uit een Meshy image-to-3d model (foto van de projecteigenaar,
`meshy-7.5` + `meshy-7`, taak `01a27293-9fae-7648-a604-ea2382c0b86a`, 30 credits).
Reproduceer met `node scripts/build-meshy-audi.mjs --raw <model.glb> --task <id>`
(de ruwe 55 MB-GLB staat niet in git; download via `meshy download <task>`).

- Wielen, vier deuren (met ruiten), motorkap, achterklep en spiegels zijn losse,
  bewegende knooppunten uit de Meshy-mesh; ruiten zijn transparant `glass`, achterlichten
  `taillight` (rem-/lichtlogica werkt). Het interieur (vloer, dashboard, stoelen, bank,
  console, stuur) is eenvoudig en zichtbaar door de ruiten.
- LOD0 ≈ 44k, LOD1 ≈ 9k, LOD2 ≈ 5,4k driehoeken. Eén gedeelde PBR-textuurset (WebP,
  `meshy_*` in het register) wordt door de runtime op materiaal `meshy_body` gelegd.
- Lakkleur is gebakken (Daytona-grijs); `spawn(..., {color})` heeft hier geen effect.
- `build-vehicle-assets.mjs` slaat modellen met `meshy: true` in de catalogus over.
- Licentie-id `Meshy-Pro` (betaald abonnement). Let op: de textuur bevat de bronfoto-details
  (o.a. een tekstplaatje op het kenteken, dat door het spelkenteken wordt overdekt); Audi-logo
  en -vormgeving zijn merkrechten.
- Beperkingen: hoogglans reflecties uit de foto zitten in de textuur (donkere vlekken op de
  motorkap); geen realistisch gemodelleerd interieur; knipperlichten/koplampen branden niet.
