# Rotterdamchaos • straatbeeld en Nieuwe Maas

De opnamen en metingen dateren van de eerste implementatie op 3e8481f. Bij de integratie met main op 5a75321 zijn de nieuwe editor, NPC-simulatie, Erasmus MC en de centrale PerformanceController behouden. De cijfers hieronder gelden voor de eerdere codeversie. De upgrade draait in de bestaande Three.js 0.160.0-game. Er zijn geen nieuwe runtimepakketten. De huidige stad beslaat ongeveer 2,7 bij 2,75 km. De effecten gelden voor het geladen gebied. Extra handwerk concentreert zich op de Erasmusbrug en de noordkade.

## Beeldcontrole

De [Erasmusbrug met De Rotterdam](https://commons.wikimedia.org/wiki/File:Erasmusbrug_%26_De_Rotterdam.jpg) laat de fijne verticale gevelverdeling, tramdraden en reflectie op de torens zien. Op [Boompjes vanaf het water (2025)](https://commons.wikimedia.org/wiki/File:Boompjes_-_gezien_vanaf_het_water_(2025).jpg) zijn donkere, korte golven, kozijnen en verschillende gevelritmes zichtbaar. Beide foto's zijn alleen bekeken. De kijkhoeken en opnamedata verschillen van de game. De bestaande testcamera met naam 12-boompjes kijkt langs een watergang en is geen exacte reproductie van de tweede foto.

| Ronde | Waarneming en wijziging | Beeld |
|---|---|---|
| 0 | Bijna wit rivieroppervlak bij de brug, weinig raamverdeling op donkere torens en een egaal grijs landhoofd | [start](straat/0/start.jpg) · [water](straat/0/12-boompjes.jpg) |
| 1 | De golfcode zocht in een nog niet ingevoegd Three.js-shaderfragment. Het fragment wordt nu eerst ingevoegd. Drie golfschalen en minder spiegeling. Op donkere gevels een gefilterd raamraster met zonwering en avondlicht. Torens bleven donker | [start](straat/1/start.jpg) · [water](straat/1/12-boompjes.jpg) |
| 2 | Reflectie bijgesteld, bladbeweging toegevoegd, gietijzeren boomroosters en banken op verharding geplaatst. Met een cameraray de kale wand in bridges/6_7.glb gevonden | [start](straat/2/start.jpg) · [water](straat/2/12-boompjes.jpg) |
| 3 | Bekleding op de gemeten wandhoekpunten en contactschaduw op de grond. De betonpanelen waren te donker in tegenlicht | [start](straat/3/start.jpg) · [water](straat/3/12-boompjes.jpg) |
| 4 | Meer indirect daglicht, lichtere betonafwerking, bovenleidingen, straatkolken, inspectieputten, dorpels en regenpijpen. In het avondbeeld vielen de felle sterren en de lege kade op | [start](straat/4/start.jpg) · [dek](straat/4/brug.jpg) · [avond](straat/4/avond.jpg) |
| 5 | Inrichting kade met banken, bakken en fietsen, zachtere sterren, vochtig wegdek en nevel. De avondcamera raakte een passant en het natte testbeeld keek vooral over water | [start](straat/5/start.jpg) · [avond](straat/5/avond.jpg) · [vochtig](straat/5/nat.jpg) |
| 6 | Nabije doorsnede van voorbijgangers onderdrukt, beton op lage brugwanden en aanvullende detaillering voor ongetextureerde gebouwchunks met hoogbouw | [start](straat/6/start.jpg) · [water](straat/6/12-boompjes.jpg) |

## Technische keuzes

- src/main.js gebruikt de bestaande dagcyclus en audiomixer. Rond 07.30 en 17.00 uur is het vochtiger. Nevel, zon, lucht en de ruwheid van het wegdek reageren op dezelfde waarde. Het betreft een artistiek weerverloop met gesynthetiseerde omgevingsgeluiden, zonder live weer of regendruppels. De debugcamera accepteert wet van 0 tot 1. Met null hervat het dagverloop.
- src/world/realworld.js laadt de bestaande geodata en stuurt de shaders. glazing.js gebruikt afmetingen in meters en schermderivaten voor ramen, geen extra raamgeometrie op afstand. De selectie op helderheid en hoogte is een benadering. Ook donkere steen kan als glas ogen. Sommige gebouwen en kademuren blijven vlak. De fallback voor ongetextureerde delen selecteert per mesh op maximale hoogte, niet per adres.
- bridgedeck.js gebruikt de oorspronkelijke bruggeometrie als maatvoering. De indeling van de panelen en leidingen is fictief. storefronts.js hergebruikt de bestaande winkelbuffers en atlas. streetprops.js plaatst details via BGT en NWB. De extra objecten, draagdraden, woningverlichting en winkels zijn geen inventarisatie van de feitelijke situatie. De tramdraden volgen het spoor en de spelpantograaf. Mastconstructies en exacte ophanging zijn niet gereconstrueerd.
- Kleine objecten worden per groep of per instantie gefilterd. De bronmatrices blijven bewaard. Bij het ontladen worden instantiebuffers vrijgegeven en gedeelde geometrieën behouden. De adaptieve resolutie loopt via src/engine/performance.js. Het 2048² schaduwbeeld is vooraf berekend en kost een extra textuursample op de betreffende grondmaterialen. Het benadert lokale verduistering op basis van BGT. Het is geen volledige schermruimte-AO.
- De importketen loopt vanaf main.js naar realworld.js, bridgedeck.js en streetprops.js. realworld.js importeert streetprops.js, storefronts.js en glazing.js. Geen tussenliggende barrel, gewijzigde dependencies, alternatieve editor, nieuwe colliders of aanpassingen aan saveformaat, missies, voertuigphysics, besturing, NPC-routes of inventaris. De nieuwe inrichting blijft decoratief en kan worden doorkruist. De bestaande winkel- en simulatievariatie blijft actief.
- Op 3e8481f waren geen World Editor, Asset Manager, AI-interface, editor-CLI of editor-E2E-tests vindbaar. Sinds 5a75321 zijn die systemen beschikbaar. De extra details uit deze PR zijn onderdeel van de bestaande geografische renderer en niet afzonderlijk geregistreerd in de editor.

## Herhalen

Voer npm ci uit, daarna npm run test:unit en npm run build. Start npm run dev -- --host 127.0.0.1. Gebruik in een tweede terminal onderstaande opdrachten vanuit de projectmap. Playwright moet voor Node beschikbaar zijn. Deze omgeving leverde Playwright 1.62.1 en Chromium 156. De variabele CHROME kan weg bij gebruik van de bij Playwright geleverde browser.

```sh
node tools/worldgen/contact.mjs
CHROME=/usr/bin/chromium node tools/straat.mjs /tmp/rotterdam-check
QUICK=1 CHROME=/usr/bin/chromium VIEWS='[{"name":"avond","time":21,"cam":[-207,5,-156],"look":[100,50,218]}]' node tools/straat.mjs /tmp/avond
```

De snelle modus gebruikt de bestaande advanceTime-haak en leest het canvas zonder HUD. Door asynchroon laden kan tijdelijk verre grond zichtbaar blijven. Ronden 0, 1 en 6 gebruiken de normale renderlus met HUD. Tussenbeelden zijn ontwikkelopnamen, inclusief aangetroffen fouten.

## Bronnen en voorwaarden

Zie [WORLD_DATA.md](WORLD_DATA.md), [texturen](../public/textures/CREDITS.md) en [modellen](../public/models/props/CREDITS.md). Bestaande PDOK BGT en NWB zijn volgens deze bronregistratie CC0. De nieuwe schaduwkaart gebruikt props.json, colliders.bin en de afmetingen van terrain.json. De bestaande beton-, weg- en bestratingstexturen en Poly Haven-modellen Painted Wooden Bench en Planter Box 01 zijn als CC0 geregistreerd. Geen nieuwe externe modellen, betaalde API's of overgenomen foto’s. De voorwaarden van de gemeentelijke 3D Rotterdam-gegevens zijn niet onafhankelijk herbevestigd voor commerciële publicatie. Er zijn geen nieuwe 3DBAG-, AHN- of OSM-imports uitgevoerd.

## Meting

Chromium 156 met SwiftShader op de cloud-CPU, 800 × 450, DPR 1, Vite-devserver, nieuw browserproces per ronde. Gemiddelde over zeven requestAnimationFrame-intervallen na drie seconden wachten. FPS is 1000 gedeeld door de gemiddelde tijd in ms. De laadtijd loopt van navigatie tot een bruikbare startknop. De heap is JS-geheugen in decimale MB, exclusief onder meer GPU-geheugen. Aantallen komen uit renderer.info tijdens de steekproef. Het aantal zichtbare objecten, de simulatie en de asynchrone voortgang van het streamen verschillen per ronde.

| Opname | Laden (s) | FPS | ms/frame | Draw calls | Driehoeken | Heap (MB) | Geometrieën | Texturen | Grondvakken |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 0 start | 13,27 | 0,191 | 5238 | 295 | 780858 | 157,3 | 521 | 300 | 8 |
| 0 water | — | 0,320 | 3126 | 303 | 1348500 | 175,6 | 615 | 318 | 13 |
| 6 start | 19,04 | 0,287 | 3488 | 390 | 992390 | 180,1 | 450 | 313 | 13 |
| 6 water | — | 0,248 | 4033 | 321 | 1331534 | 197,6 | 538 | 337 | 15 |
| 7 start | 16,82 | 0,295 | 3395 | 398 | 985328 | 198,2 | 430 | 262 | 13 |
| 7 water | — | 0,346 | 2893 | 317 | 1300998 | 203,4 | 535 | 285 | 15 |

Ronde 7 is de eindversie. Na ronde 6 kregen ook bomen, fietsen en terrasmeubilair afstandsselectie per instantie. Alleen bij een andere selectie worden matrices en kleuren opnieuw naar de GPU gestuurd. Een gedeelde uniform voor de schaal van het grondmateriaal beperkt het aantal shadervarianten.

De eindmeting heeft kortere frame-intervallen op beide punten, maar ook meer draw calls, een hogere heap en circa 3,6 s extra laadtijd. De nulmeting had bij de start vijf grondvakken minder en bij het water twee minder. De resultaten wisselen sterk. Zeven intervallen op een software-renderer bewijzen geen praktisch speelbare FPS of afwezigheid van regressies op desktop en mobiel. Het hogere geheugengebruik en de laadtijd vragen beheer bij uitbreiding van de wereld. GPU-geheugen en hoorbare geluidskwaliteit zijn niet gemeten.

| | Voor | Eindversie |
|---|---|---|
| Erasmusbrug | ![Voor de ingreep](straat/0/start.jpg) | ![Na de ingreep](straat/7/start.jpg) |
| Water | ![Water voor](straat/0/12-boompjes.jpg) | ![Water na](straat/7/12-boompjes.jpg) |

## Controle

De productiebuild slaagt met de Vite-waarschuwing voor een JS-bundel groter dan 500 kB. Alle zes Node-tests slagen, inclusief drie bestaande inventaristests en drie nieuwe tests voor culling, shaderintegratie en kaartoriëntatie. De Playwright-controle doorloopt het laden, starten en instellen van camera's en leest de renderstatistiek. De oorspronkelijke browserrun gaf twee 404-meldingen. In een volgende run bleek het om favicon.ico te gaan. De HTML gebruikt nu het Rotterdamse SVG-favicon uit main. Voor de aanvullende rooktest met hetzelfde Playwright-script:

```sh
QUICK=1 CHROME=/usr/bin/chromium VIEWS="$(cat tools/straat-views.json)" node tools/straat.mjs /tmp/extra
```

Dit is geen volledige test van missies, savegames, NPC-gedrag of physics. De geodata van het origineel, bestaande besturing, spelsystemen en eerdere screenshots zijn bewaard.

De aanvullende test doorliep de standen foot en car, met de missie in fase pickup. De bekeken opnamen tonen [Zalmhaven bij bewolking](straat/extra/zalmhaven.jpg), [droog weer](straat/extra/droog.jpg), [de avond](straat/extra/avond.jpg) en [de auto](straat/extra/auto.jpg). De korte test controleert instappen via de debughaak, geen afgelegde route. De Zalmhaven heeft hier klinkers en toont vooral de verandering van het licht. Na snelle camerasprongen kunnen details nog ontbreken tot de volgende afstandscontrole.

Voor de asfaltcontrole op het Vasteland vervang je tools/straat-views.json in het commando door tools/asfalt-views.json. Beide camera’s staan op dezelfde NWB-weg om 17.00 uur.

[Vochtig asfalt](straat/asfalt/nat.jpg) en [droog asfalt](straat/asfalt/droog.jpg) tonen plaatselijke reflecties en een donkerder wegdek. Rechts in beeld lijkt een BGT-lantaarnpaal op de rijbaan te staan. De uitlijning van objecten, de wegklasse en het oppervlak vraagt daar nader onderzoek. Ik heb de bronposities behouden.
