Original prompt: De game UI is bagger, gebouwen niet realistische etc. Pas dat allemaal aan. Zie fotos als voorbeeld
Winkelstraat, metselwerk, daglicht, camera en lokale kaart toegevoegd. Eerste Playwright-controle gestart.
HUD, menus en speelmodel aangepast. Eerste beeld gecontroleerd. Klok, stoep, winkelglas, bomen en missie-indicator bijgewerkt.
Start, lopen en sprinten, kaart, pauze en hervatten gecontroleerd. De speler haalt het pakket op bij het plein. Overlappende kaartlabels en titelletters gecorrigeerd.
Chromium controle zonder consolefouten. Eerste bezorging voltooid, saldo 250 naar 500. Nog te testen op echte apparaten: mobiele bediening en framerate met hardwareversnelling.
Aanvullende screenshot met continu renderen liep tegen de 30s-limiet van Playwright. De afzonderlijke test met vaste tijdstappen leverde beelden en een volledige eerste missie op.
12 december 2026. Start en savepad gecontroleerd in apart Chromium-profiel. Autostart wist de save. Vite met Three 0.160.0 start via de gewone knop op (11.6,54), missie pickup. De oude camera zet de speler erg groot in beeld en de weg laat links veel ruimte open.

## Loodsstraat, 12 december 2026

Start met npm run dev. De gewone ingang is index.html via Vite. Druk op Nieuw spel of Doorgaan. De oorsprong van een Vite-server verschilt van een lokaal geopend bestand. Daardoor kan een oude save in een ander browserprofiel of op een andere poort staan. De sleutel maassluisViceSaveV1 en het formaat bleven gelijk. Autostart kiest nu een beschikbare save.

De winkelstraat ligt tussen x 27 en 37, van z 7,5 tot 72,5. De speler begint op (32,61) en kijkt naar het noorden. De twee uitgangen sluiten aan op de bestaande dwarswegen. De verkeersgraaf bleef gelijk. De zes winkelende voetgangers volgen eigen routes tussen z 11 en 69. In 90 seconden simulatietijd geen overlap met vaste obstakels bij een gecontroleerde straal van 0,4 m.

De console bleef schoon bij de oude en nieuwe start. De oude camera gaf een spelerhoogte van circa 32 procent. Bij 8,1 m en 60 graden is dat circa 18 procent. De beeldbestanden voor.png en na.png zijn 1600 bij 900. Van de genoemde afbeeldingen was alleen winkelstraat.png in de projectmap beschikbaar.

Browsercontrole in een apart Chromium-profiel met vaste tijdstappen en vaste toevalsreeks. W gedurende zes seconden bracht de speler van z 61 naar 35,2. Zes seconden sprinten daarna eindigde op z -9,2. De oostgevel stopte de speler op x 36,31 en het noordelijke paaltje op z 9,63. M opende de kaart. F werkte in beide richtingen bij een geparkeerde auto. Nieuw spel vanuit pauze herstelde de start. De eerste bezorging lukte met loopinvoer vanaf de spawn via het Koningsplein. Na herladen en Doorgaan verscheen de tweede opdracht met saldo 500.

Bij een kwartslag met de muis naast de oostgevel bedekte eerst een luifel het beeld. showAwnings verbergt nu de luifel die de zichtlijn kruist. De camera schuift bij de test in tot 0,31 m en veert terug tot 8,08 m. Het zicht is vlak aan de muur steil van boven.

Productiebuild geslaagd met een waarschuwing voor de bundel van 640 kB (180 kB gzip). Autostart op de productiebuild behield een vooraf ingevulde V1-save met saldo 721, gezondheid 84, pantser 31 en missie-index 1. Er is geen persoonlijk profiel geopend.

Prestatieproef op 1600 bij 900 in geïsoleerd Chromium met software-WebGL. Zelfde vaste seed, startknop, 500 ms simulatie en 14 stappen van 16 ms. Per stap is de tijd inclusief synchrone readPixels gemeten en renderer.info.render.calls uitgelezen. Mediaan voor 2832,5 ms en 2223 calls. Mediaan na 3574 ms en 1314 calls. De dichtere straat is in deze softwaretest trager ondanks minder calls. Nog te meten op een fysieke GPU en mobiel. De overige missies en een volledige dag-nachtcyclus zijn niet doorgespeeld.
De aanvullende opname met continu renderen overschreed 30 seconden. Een herhaling met 720 bij 405 en vertraagde frames slaagde en onthulde een willekeurige kist. De plaatsing van kisten en pionnen sluit nu het straatvlak met marge uit. De uitsluiting is op een halve-meterrooster getest. Na twee verbindingsfouten van de tijdelijke Python-server slaagde de laatste productiecontrole via Vite preview.

## Realistische personages, 13 december 2026

makeCharacter is herbouwd: ca. 7,5 hoofden hoog, gelede schouder, elleboog, heup en knie, gezicht met ogen, wenkbrauwen, neus, mond en oren, haarstijlen (kort, kortgeknipt, krullend, lang, knot, kaal), baard, kleding (T-shirt, lange mouw, jas, hoodie), riem en schoenen. Een persoon bestaat uit 10 samengevoegde meshes met vertexkleuren. Dat zijn minder draw calls dan het oude model met losse onderdelen. De wandelanimatie buigt knieën en ellebogen. De speler draagt hoodie, pet en witte sneakers. Voetgangers krijgen willekeurig geslacht, bouw, kleding en realistische huids-, haar- en kledingkleuren. Gecontroleerd met close-ups in Chromium en een lege console. Nog te meten op een fysieke GPU.

## Stadsfiguren en UI, 13 december 2026

Nieuwe outfits in makeCharacter: puffer (gewatteerde jas met naden, hoge kraag, capuchon, heuptas), wijde broek (pw), fade-kapsel en politie (marineblauw uniform, gele reflectiebanden, koppel met holster, pet met blauw-witte band, laarzen). De speler draagt nu zwarte pufferjas, wijde witte broek en witte sneakers. Elke negende voetganger is een agent. Nieuwe UI: interactiemenu G groeten, T flirten, V uitschelden bij voetgangers binnen 3,6 m, en een politiebalk met aantal agenten en status bij gezochte status. Nog niet gedaan: arrestatie door agenten, trams, markt en plein, kentekens.

## Echte mensen (Rocketbox), 13 december 2026

Personages zijn nu realistische Microsoft Rocketbox-avatars (MIT, zie public/models/LICENSE-Rocketbox.md): speler Male_Adult_04, 9 mannen, 7 vrouwen en 3 agenten, elk 8.700 tot 12.500 driehoeken met 81 botten. Omgezet van FBX naar GLB in headless Chromium met FBXLoader en GLTFExporter, daarna met glTF-Transform naar WebP 1024 en meshopt (totaal 8,5 MB). Animaties idle, lopen, rennen, zitten, zwaaien en nee schudden als three.js JSON (2 MB), vooruitbeweging eruit gehaald. src/game/people.js laadt alles voor initWorld, kloont per persoon met SkeletonUtils en kiest idle, lopen of rennen op de gemeten snelheid, met timeScale op de pas afgestemd. Mixers verder dan 70 m werken 4 keer per seconde bij. G laat een voetganger zwaaien, T met "nee" laat hem nee schudden; hij blijft dan even staan en kijkt naar de speler. Mislukt het laden, dan valt het spel terug op de procedurele figuren. Productiebuild geladen in 7,7 s met software-WebGL, console schoon. Nog te meten op een echte GPU en mobiel, met 40 of meer skinned figuren.

## Rotterdam, 13 december 2026

De wereld is van Maassluis naar Rotterdam omgebouwd en naar het zuiden uitgebreid: z loopt nu tot 572 (was 335), met drie extra straatrijen (400, 480, 550) en een buitenring op z 550. 95 knooppunten, waarvan 37 in Zuid. De Scheur heet nu de Nieuwe Maas. src/world/rotterdam.js bouwt de Erasmusbrug (witte geknikte pyloon met kabelwaaier en tuien), de Willemsbrug (rode pylonen), de Kop van Zuid (De Rotterdam, Hotel New York, KPN Toren met schuine lichtgevel, Maastoren, Montevideo, kadepromenade), de Euromast met bewegende Euroscoop in Het Park, de Markthal (boog met muurschildering binnen, marktkramen, glazen kopgevels, Amsterdammertjes), de Kubuswoningen met het Potlood, het Witte Huis, het puntdak van Rotterdam Centraal, De Kuip met stalen trappenhuizen en lichtmasten, en molen De Distilleerketel met draaiende wieken. Een RET-tram (lijn 25) rijdt over x -80 van Centraal over de Erasmusbrug naar Zuid, stopt bij vijf haltes en duwt een speler op het spoor opzij met schade. Hoogbouw met vliesgevels rond Centraal, Coolsingel en de Kop van Zuid; Zuid heeft verder portiekflats en rijtjeshuizen. Kaart, minikaart, borden, ondertitels en titel zijn Rotterdams (Schouwburgplein, Laurenskerk, Parkhaven). Gecontroleerd in Chromium: console schoon, verkeer en voetgangers ook in Zuid, circa 1.200 draw calls bij de start. Nog niet: watertaxi, metro, Zuidplein, Hofbogen, missies die naar Zuid gaan.

## Echte Rotterdam-wereld, 13 december 2026

De procedurele rasterwereld (shopping-street.js, rotterdam.js, alle builders in main.js) is vervangen door echte geodata in één ENU-stelsel. De oorsprong ligt op 51.9090 N, 4.4860 O, met x oost, y NAP en z zuid. Het speelgebied is 2,7 × 2,75 km, van Centraal tot Katendrecht en van de Euromast tot de Willemsbrug. Pijplijn en licenties staan in docs/WORLD_DATA.md.

- **Gebouwen en bruggen**: 3D Rotterdam (3D Tiles) in 116 GLB-chunks met gevelatlassen. Een scherpe atlas streamt in binnen 360 m. Omdat de fotogevels belichting ingebakken hebben, krijgen ze een daglichtglow uit hun eigen textuur.
- **Grond**: 3D BGT, met CC0-PBR per vlakklasse en stoepen 12 cm hoger dan de rijbaan. Grondchunks streamen binnen 430 m, met BGT-straatmeubilair per chunk.
- **Hoogte**: maaiveld, brugdek en dakhoogte als 2 m-rasters. Auto's, voetgangers en de speler rijden en lopen over brugdekken. Water is een harde grens, en hoogtes gaan nooit onder het wateroppervlak.
- **Verkeer**: het NWB-wegennet met rijrichtingen. Er wordt rechts gereden, met 40 à 50 km/u in de stad. Verkeerslichten werken met twee fasen per as.
- **Parkeren en voetgangers**: auto's parkeren op BGT-parkeervakken die rond de speler streamen. Voetgangers lopen op de echte stoep, via de oppervlakteklasse uit het raster.
- **Missies**: op echte plekken (Markthal, Witte Huis, Kop van Zuid, Erasmus MC, Euromast, Centraal, Coolsingel, Blaak, Boompjes). Respawn is bij het politiebureau Doelwater of het Erasmus MC.
- **Lucht en licht**: HDRI-lucht (Poly Haven) als koepel, uitgelijnd op de zonnerichting, en PMREM-omgeving. Een gedempte dagcyclus met nevel tot 2,5 km. Schaduwen met een 4K-map over ±105 m.
- **HUD**: een ronde minimap die meedraait met de camera en uitzoomt bij snelheid, getekend uit de echte BGT-kaart. De grote kaart heeft straatnamen en landmarks.
- **Auto's**: Nederlandse gele kentekens en politie-striping.

Controles met `tools/visual-check.mjs` (Playwright, software-WebGL):
- 0 consolefouten.
- Laadtijd circa 115–125 s in software-rendering.
- Circa 600–1000 draw calls en 1,2 miljoen driehoeken in beeld.

Nog niet gedaan:
- meting op een fysieke GPU en mobiel
- KTX2 (toktx ontbreekt; WebP gebruikt)
- trams op de rails
- AHN direct inlezen

Testrondes 2 t/m 6 (13 december, `tools/visual-check.mjs`):
- Gevonden en opgelost:
  - grond- en gebouwchunks negeerden de kwantisatie-transform, waardoor de grond onzichtbaar en wit was
  - fotogevels waren te donker
  - de camera zat in boomkruinen
  - het water vertoonde pixelruis
  - de bestuurder stak door het dak
  - de nacht was zonder licht; er zijn nu lichtvlekken onder de BGT-lantaarns
  - naden in het brugdekraster bij de Erasmusbrug (beweegbaar deel) lieten auto's door de brug vallen
- Resultaat: de autopiloot rijdt over de hele Erasmusbrug op 15,5 m NAP en 39 km/u.
- Bij elke ronde 0 consolefouten.

## Realisme-pass (GTA IV/V / Damsko-look)
- Belichting: bewolkte Hollandse lucht met fbm-wolkenshader, neutrale IBL, nieuwe dagcyclus zonder synthwave-kleuren, zachtere schaduwen, verdere mist.
- AO: GTAO-postprocessing (toets O, zet zichzelf uit bij lage fps; ?ao=1/0), contact-AO-stroken langs gevels, AO in boomkronen.
- Gebouwen: 3D-kozijnen, vensterbanken, rollagen, glas met reflectie, voordeuren met stoep, hardstenen plint, trap/hals/tuitgevels, dakpannen (src/world/details.js, instanced per 80 m-cel met afstands-culling).
- Straat: stoepranden, Rotterdamse paaltjes, fietsen, kliko's, ondergrondse containers, banken, hagen, nieuwe lantaarnpalen, NL-verkeersborden.
- Bomen: instanced bladkaart-bomen (3 varianten).
- Voertuigen: wielkasten, velgen, banden, spiegels, deurnaden, NL-kentekens (taxi blauw), realistische kleuren, politie-striping.
- Camera: framerate-onafhankelijke demping, schouder-offset, realistischere FOV. HUD: meedraaiende radar, subtielere meldingen.

## Herinrichting naar modulair framework, 13 december 2026

Zie CLAUDE.md voor architectuur, API, CLI, procedures en de faseringstabel (sectie 13). Samenvatting van deze stap:
- main.js (4702 → ±4000 regels): utils, audio, stage, texturen, wereldconfig, geometrie, navgraph, collision, entiteitenlijsten naar eigen modules; ESLint no-undef als vangnet.
- Nieuw: World Engine (geo-projectie RD, chunks, registry met permanente id's, runtime met streaming), Asset Manager (schema, registry, loader, providers Poly Haven/ambientCG/Sketchfab, import+optimalisatie CLI), `window.rc` AI-API + `scripts/rc.mjs`, Performance Engine (profielen + adaptieve regelaar), editor, visuele QA met baselines, geodata-pijplijn (BGT + 3D BAG) en ontwikkelwereld `?world=rotterdam-dev`.
- Legacy-wereld, savegames (maassluisViceSaveV1), missies, verkeer, minimap en inventaris ongewijzigd; smoke-test groen.
- Bekende beperkingen: zie CLAUDE.md §13 (Fase 4 begonnen maar niet af; Fase 5 en 6 niet gestart).

## Voertuig-Asset-Pipeline, 13 december 2026

De procedurele voertuigmodellen zijn vervangen door 20 echte GLB-assets via de bestaande Asset Manager. `src/vehicles/catalog.js` beschrijft de Nederlandse vloot (VW Golf/Polo/Transporter, Volvo V60, Mercedes B/Vito/Sprinter, BMW 3, Audi A3, Toyota Yaris, Renault Clio, Opel Astra, Peugeot 208, Skoda Octavia, Ford Focus, Tesla Model 3, Nissan Qashqai, Citroën C3, Kia Picanto, Fiat 500). `scripts/build-vehicle-assets.mjs` genereert per model LOD0/1/2 met Meshopt en WebP-detailatlassen; `VehicleLibrary` laadt ze via de AssetLoader en bouwt de rig. Deuren, motorkap, kofferbak, wielen, spiegels, verlichting, richtingaanwijzers, Nederlandse kentekens, lakkleuren, interieur, schade per onderdeel, stoelposities en een voertuiginventaris werken; LOD0/1/2 schakelen op afstand. De World Editor kreeg een Vehicle Studio-tab en `rc.vehicles.*`. De bestaande physics, verkeers-AI, missies, besturing en savegames bleven intact. `npm test` is groen; `test/e2e/vehicles.mjs` en `test/e2e/devworld.mjs` zijn groen; `qa:vehicles` levert vier aanzichten plus een actiefoto per model. Sketchfab-downloads vereisen een token (niet aanwezig); de modellen zijn eigen CC0-werk. Documentatie: `docs/vehicles.md`.

## Kwaliteit & optimalisatie, 15 december 2026

- **Water**: eigen Fresnel-/luchtreflectie tegen dezelfde HDRI-hemel als de skyline (gesynchroniseerd met `skyMat`: rotatie, tint, nevel, zon en nacht), analytische golven in wereldruimte op zeven schalen (geen herhalende normalmap of tegelraster meer), diepere kustkleur en zonneglinstering. Nachtelijke reflectie dimt mee.
- **Gevels**: het glasdetectie-materiaal van de fotogevels kreeg een procedureel vliesgevelraster in wereldruimte (1,75 m traveeën, 3,6 m verdiepingen), paneelvariaties, gedempte spiegelreflectie en 's nachts deterministisch verlichte ramen. Alleen op gebouwen, niet op bruggen.
- **Prestaties**:
  - Terrasstellen: `src/world/terrace-set.js` vervangt de 5.377-driehoeks Poly Haven-set door een eigen instanbaar model van ca. 600 driehoeken (zelfde silhouet). Storefronts plaatsen maximaal 20 terrassen per chunk i.p.v. elk horecamodule. In de zichtbare stad daalt het driehoeksaantal van ~7,0 M naar ~3,1 M in de waterproef (en ~2,8 M op Stadhuisplein) en van 1.652 naar 1.349 draw calls; de verkeersproef meet 777 calls.
  - PBR-teksturen worden per bronbestand gecachet (`baseTex`) i.p.v. per materiaalvariant opnieuw geladen.
  - Schaduwmap wordt in de rAF-lus om de andere frame bijgewerkt (bij vaste tijdstappen/tests altijd), met `renderer.shadowMap.autoUpdate=false`.
  - Streamingstralen (grond/scherpe gevels) schalen mee met het prestatieprofiel; `PERF.viewScale` is idempotent gemaakt via `effectiveViewScale` (de oude berekening vermenigvuldigde cumulatief met de vorige schaal). Eenheidstest toegevoegd.
  - Voertuig-LOD schakelt eerder (30/78 m i.p.v. 34/92 m), LOD2-cast geen schaduwen meer; spelerauto blijft LOD0.
  - Testhaak `window.__rcPauseLoop` om in trage software-WebGL de rAF-lus te pauzeren; `scripts/visual-qa.mjs` wacht langer op screenshots in SwiftShader. Standaardprofielen, savegames en gameplay zijn ongewijzigd.
- **Controles**: `npx eslint .`, `npm run test:unit` (133 tests), `npm run build` groen; visuele steekproeven in SwiftShader (water, straatniveau, verkeer, Stadhuisplein) zonder consolefouten. Visuele QA-baselines zijn niet opnieuw gegenereerd: de software-WebGL van deze cloudcontainer doet tientallen seconden tot minuten per frame op `gfx=high`, waardoor de volledige baseline-run hier niet praktisch is.

## Stadsbewoners die leven in de stad, 15 december 2026

- **Openbare plekken** (`src/world/places.js`, puur en getest): terrasstoelen rond elke tafel (winkelpuien per chunk, Stadhuisplein-terrassen en ronde boombank), etalagekijkers voor winkeldeuren, wachtplekken naast echte tramhalteborden (OSM/RET) en deterministische buurtbewoners op straathoeken. Chunks ruimen hun plekken op bij ontladen; oude plekken worden als dood gemarkeerd.
- **Bewoners** (`src/game/streetlife.js` + `main.js`): rond de speler worden tot 4–16 (afhankelijk van prestatiesprofiel en uur van de dag) anonieme bewoners op vrije plekken geplaatst. Ze zitten op terrassen/bankjes, wachten bij haltes, kijken in etalages of staan op de stoep, soms met telefoon. Ze zijn gewone voetgangers in `peds`: honger/dorst stuurt ze naar echte winkels en daarna terug naar hun gereserveerde plek; paniek, letsel of een aanrijding laat ze hun plek opgeven; ze tellen mee voor meldingen, wapens, praten (G/T/V) en de F8-inspecteur. Buiten 150 m worden ze opgeruimd en in de buurt opnieuw geplaatst.
- **Tekenen**: de voetgangerlimiet van het prestatiesprofiel kiest nu de dichtstbijzijnde personen in de kijkafstand in plaats van de eerste N in de lijst, zodat ook terrasgasten en wachtenden zichtbaar zijn op lage profielen.
- **Controles**: `npx eslint .` groen, `npm run test:unit` 137 tests groen (incl. nieuwe plaatsen-/straathoek-/keuzetests en telefoongebaar), `npm run build` groen. Browser-/e2e-/visuele QA niet uitgevoerd: in deze cloudcontainer ontbreken Playwright en Chromium.
