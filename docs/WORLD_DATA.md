# Echte wereld: datasets, pijplijn en licenties

Rotterdam in deze game is opgebouwd uit echte geodata in één lokaal coördinatenstelsel:

- **Oorsprong** WGS84 51.9090 N, 4.4860 O. Dat ligt bij de Erasmusbrug.
- **x** = oost (m), **y** = NAP-hoogte (m), **z** = zuid (m). Schaal 1:1.
- **Speelgebied** x −1600…1100, z −1850…900 (2,7 × 2,75 km). Het reikt van Rotterdam Centraal tot Katendrecht en van de Euromast tot de Willemsbrug, in chunks van 250 m.

## Datasets

| Bron | Gebruik | Licentie |
|---|---|---|
| 3D Rotterdam: gebouwen (3D Tiles, b3dm, getextureerd) | Gebouwmodellen per chunk (GLB + WebP-gevelatlas) | Open data, Gemeente Rotterdam (3drotterdam.nl). Controleer de voorwaarden van de gemeente vóór commerciële publicatie |
| 3D Rotterdam: bruggen en kunstwerken | Erasmusbrug, Willemsbrug, Rijnhavenbrug, enzovoort, plus brugdekhoogtes | idem |
| 3D Rotterdam: 3D BGT-topografie | Maaiveld (NAP), wegen, stoepen, fietspaden, groen, water, stoepranden | idem (afgeleid van de BGT, CC0) |
| PDOK BGT (OGC API) | Bomen, lantaarnpalen, banken, afvalbakken, ondergrondse containers, abri's, kasten, paaltjes, vlaggenmasten, tramrails, straatnamen, parkeervakken, pandcontouren (botsing) | CC0 1.0, Kadaster |
| PDOK NWB-wegen (Rijkswaterstaat) | Gericht wegennet met rijrichtingen voor verkeer, voetgangers en missieroutes | CC0, Rijkswaterstaat |
| Overture Maps (OpenStreetMap-afgeleid, S3 `overturemaps-us-west-2`) | `public/world/osm.json`: RET-tramhaltes met namen (en lijnnummers waar OSM ze kent), metrostations, 509 echte verkeerslichten, zebrapaden, maximumsnelheid per NWB-knoop, veerdienst/waterbus-routes, watertaxi-steigers, ±1900 zaken (horeca, hotels, winkels, musea), S-routes | ODbL (© OpenStreetMap-bijdragers); places CDLA-Permissive-2.0. Bronvermelding staat op de grote kaart |
| Poly Haven / ambientCG | PBR-materialen (diffuse, normal, AO/roughness/metal), HDRI-lucht en straatmeubilair | CC0. Zie `public/textures/CREDITS.md` en `public/models/props/CREDITS.md` |

Overpass/OSM was vanuit de bouwomgeving niet bereikbaar (TLS-reset). Daarom zijn de officiële Nederlandse bronnen BGT en NWB gebruikt, aangevuld met OSM-informatie uit **Overture Maps** (GeoParquet op S3; `tools/worldgen/overture.mjs` leest via HTTP-range-requests alleen de row groups die het speelgebied raken).

De AHN-WCS (dtm_05m) is wel bereikbaar, maar wordt niet direct gebruikt. De 3D BGT bevat al NAP-hoogtes per vlak, die op dezelfde AHN-metingen gebaseerd zijn.

## Pijplijn (`tools/worldgen/`)

```
node tools/worldgen/tiles-build.mjs buildings   # 3D Tiles → public/world/buildings/*.glb + *.webp
node tools/worldgen/tiles-build.mjs bridges     # → public/world/bridges/
node tools/worldgen/topo-build.mjs              # 3D BGT → ground/*.glb, heights/deck/surface-rasters, kaart, parkeervakken, colliders
node tools/worldgen/pdok-build.mjs              # BGT-punten + NWB → props.json, roads.json
node tools/worldgen/roofs.mjs                   # dakhoogteraster (camera/zichtlijnen)
node tools/worldgen/textures.mjs                # CC0-PBR-materialen + HDRI (WebP, 1–2K)
node tools/worldgen/models.mjs                  # CC0-straatmeubilair (GLB)
npm run world:osm                               # Overture/OSM → osm.json (haltes, verkeerslichten, maxsnelheid, veren, zaken)
```

Netwerkaanroepen lopen via `fetch.mjs` met een lokale cache (`tools/worldgen/cache/`, niet in git). Achter een proxy start je met `NODE_USE_ENV_PROXY=1`.

- **3D Tiles**: `tiles-crawl.mjs` doorloopt de tileset-boom en filtert op het speelgebied. `b3dm.mjs` leest cmpt/b3dm/glb, inclusief CESIUM_RTC en de Y-up→Z-up-correctie.
- **Gebouwen**: vlakken die naar beneden wijzen vallen weg. Daarna volgen weld, simplify, quantize en EXT_meshopt_compression. Per chunk komt er een lage atlas (512, ingebed) en een losse scherpe atlas (2048, of 4096 binnen 650 m van de Erasmusbrug).
- **Grond**: de 3D BGT wordt per vlak geclassificeerd (asfalt, klinkers, tegels, fietspad, gras, beplanting, spoor, water, muur, zand). Stoepen liggen 12 cm hoger dan de rijbaan, met gegenereerde stoepranden.
- **Rasters (2 m)**: maaiveldhoogte plus watermasker, brugdekhoogte, oppervlakteklasse en dakhoogte. Ze worden als PNG in de browser gedecodeerd voor hoogte, water, botsing, camera en het zoeken van stoepen.
- **Kaart**: `map.webp` is direct uit de BGT-vlakken gerasterd. Minimap en grote kaart gebruiken het echte stratenpatroon.

## Runtime (`src/world/`)

- `realworld.js`
  - laadt alle gebouw- en brugchunks bij de start (lage atlas, gesorteerd vanaf de start)
  - streamt de scherpe gevelatlassen (binnen 360 m) en de grondchunks met straatmeubilair (binnen 430 m)
  - toont daarbuiten een kaartgetextureerd hoogteveld
- `streetprops.js` maakt per chunk geïnstancede objecten:
  - BGT-bomen (3 soorten), lantaarns, abri's, kasten, bakken en containers
  - verkeerslichten bij NWB-kruisingen, met twee fasen per as die het AI-verkeer respecteert
  - geparkeerde fietsen, middenstrepen en tramrails
- `osm-data.js` (puur, getest) koppelt `osm.json` aan de game: verkeerslichten alleen op NWB-kruispunten met een echt OSM-verkeerslicht (137 i.p.v. 438 geschatte), kruissnelheid van AI-verkeer uit OSM `maxspeed` (30/50 km/h), haltes langs de tramroutes.
- `trams.js`: trams stoppen bij de echte haltes, tonen lijnnummer + eindhalte op een eigen bestemmingsbord en er staan haltepalen met de haltenaam. Lijnnummers komen uit OSM `route_ref`; waar OSM ze niet kent, wordt een nummer uit dezelfde stad gekozen (dus niet altijd de echte lijn).
- `boats.js`: de veerdienst Centrum–Kop van Zuid/Hotel New York, Waterbus 20 en de WaterShuttle varen hun echte OSM-route; drie watertaxi's varen tussen de echte opstapplaatsen (alleen rechte vaarlijnen over water). Modellen zijn procedureel en generiek.
- Kaart: tramhaltes, metro (M), steigers en veerroutes; bij inzoomen zaken met naam. Bezorgklussen gebruiken naast landmarks ook ±30 echte zaken als adres.
- `geo.js` zet WGS84 om naar lokale coördinaten. Missies en locaties zijn daarmee op echte plekken gedefinieerd: Markthal, Witte Huis, Erasmus MC, Euromast, Centraal en Hotel New York.

## Stadhuisplein en begaanbare interieurs

`src/world/stadhuisplein.js` bouwt het Stadhuisplein na op basis van de PDOK-luchtfoto (`service.pdok.nl/hwh/luchtfotorgb/wms`, laag `Actueel_orthoHR`, 8 px/m; CC BY 4.0, alleen als referentie gebruikt) met de BGT-pandcontouren als controle, plus de OSM/Overture-POI's (namen en posities van de zaken). Coördinaten van de terrasvelden, wintertuinen en het monumentplateau staan in `PLEIN`.

Begaanbare interieurs: `RW.addInterior({name,cx,cz,yaw,hw,hd,floor,ceil,door:{u,w}})` registreert een georiënteerde doos. Binnen gelden eigen wanden (`RW.extraSegs`) in plaats van de pandcontouren, de deur opent de contour, `RW.height` geeft de vloer, `RW.solidAt` is onwaar, `RW.clipRay` houdt de camera binnen en het 3D Rotterdam-fotomodel wordt binnen de ruimte tot net boven het plafond weggesneden (`cullGeometryBy`). Registreer interieurs vóór het laden van de gebouw- en grondchunks (zie `registerStadhuisplein` in `loadRealWorld`).

## Visuele controle

```
npm run build
npx vite preview --port 4173 &
VIEWS='[{"name":"lucht","cam":[-380,120,-380],"look":[60,10,120]},{"name":"markthal","loc":"markthal"}]' \
  node tools/visual-check.mjs http://localhost:4173/ screenshots
```

Het script wacht tot alles geladen is en maakt screenshots: titel, start, plus elk opgegeven standpunt. Daarnaast rapporteert het consolefouten, draw calls, driehoeken en de streamingstatus.

## Gevels voor de hele stad (3D BAG + procedurele gevelshader)

De fotogrammetrie van 3D Rotterdam is van dichtbij wazig: vlakke "spiegelwanden" zonder ramen of diepte. Daarom heeft
elk pand in het speelgebied (7.700 panden) een eigen gevel gekregen:

```
NODE_USE_ENV_PROXY=1 node tools/worldgen/bag-fetch.mjs   # 3D BAG-downloadtegels (data.3dbag.nl, CityJSON) → cache/3dbag/
node tools/worldgen/facade-build.mjs                     # → public/world/facades/<chunk>.glb + index.json + mask.png (±1 min)
```

- **Geometrie**: 3D BAG LoD 2.2 (CC BY 4.0, 3DGI et al.), muren en daken per 250 m-chunk. De OGC-API van 3D BAG geeft bij
  grote bbox's onvolledige pagina's; daarom worden de officiële tegels gebruikt (`bag-tiles.json`, uit `tile_index.fgb`).
- **Kleur**: per pand bemonsterd op de 3D Rotterdam-fotogevels (stralen loodrecht op elke muur, ±145.000 monsters).
  Ramen en schaduw worden eruit gefilterd (`robustColor`); het donkere aandeel geeft een schatting van het glasaandeel.
  Daken krijgen de gemeten dakkleur.
- **Stijl** (`tools/worldgen/facade-style.mjs`, getest): historisch (<1940), wederopbouw (<1972), naoorlogs (<1995), modern,
  vliesgevel (veel glas/hoogbouw) of laagbouw. Ook traveebreedte, verdiepingshoogte (uit `b3_bouwlagen` waar bekend),
  raamverhouding, strookramen, plinthoogte en materiaal (baksteen, beton/steen, glas/metaal, stuc).
- **Muursoort**: een muur tegen een buurpand wordt een blinde scheidingsmuur. Een straatgevel met een OSM-zaak ervoor
  krijgt een winkelpui met lichtreclame; andere straatgevels krijgen een plint met voordeuren.
- **Shader** (`src/world/facades.js`):
  - baksteen in halfsteens verband, betonpanelen, vliesgevel of stuc;
  - kozijnen, roeden, dorpels en lateien;
  - kamers achter het glas (interior mapping) met meubels, schilderijen en zonwering;
  - regenstrepen en vuil;
  - 's nachts ±40 % verlichte ramen;
  - bij regen natte, donkere gevels.
  
  Op afstand vervaagt het detail naar de gemiddelde kleur, dus geen moiré. Twee drawcalls per chunk.
- **Fotomodel**: `mask.png` (1 m) markeert de vervangen voetafdrukken plus 1 m. Daar snijdt `realworld.js` de fotogrammetrie
  weg. Bestaande replica's (Maastoren, Erasmus MC, Stadhuisplein, Doelwater, Meent, Skihut) gaan voor: hun uitsnijzones
  gelden ook voor de nieuwe gevels.
- **Landmarks met ornament** houden tot fase C het fotomodel (lijst `KEEP_PHOTO` in `facade-build.mjs`, op BAG-id):
  Markthal, Kubuswoningen, Potlood, Centraal, Stadhuis, Postkantoor, Witte Huis, Laurenskerk, Hotel New York, Euromast.
- `?facades=0` toont de oude situatie, voor vergelijking.

## Nabewerking en weer

- `src/engine/postfx.js`: de scène wordt in een HDR-rendertarget getekend (half float, 4× MSAA). Daarna volgen bloom (alleen
  echt heldere delen overdag; lampen en ramen 's nachts) en één eindpass met ACES-tonemapping, kleurgrading, vignet en
  filmkorrel. De kleurgrading volgt de situatie: split-toning, warmer gouden uur, koeler en minder verzadigd bij regen.
  De hemelkoepel schrijft alpha 0 en wordt niet opnieuw getonemapt.
  - Profiel `low` en `?post=0`: direct renderen, zoals voorheen.
  - `medium`: grading zonder bloom.
  - Drawcall-statistieken gaan alleen over de scène.
- `src/world/weather.js`: helder, bewolkt of regen. Bewolking dempt de zon, maakt de lucht en mist grijzer en het zicht korter.
  Regen tekent strepen rond de camera (één drawcall) en maakt straten nat, met donkere poriën en spiegelende plassen
  (`RW.setWet`, alle `antiTile`-grondmaterialen). Straten drogen langzaam op. Het weer wisselt vanzelf (niet bij bevroren
  tijd). Sturen kan via `rc.lighting.set({weather:'regen'})` of `window.__weather('bewolkt', true)`.

## Begaanbare winkels (fase E)

`node tools/worldgen/shops-build.mjs [--max 60]` koppelt OSM-zaken (`osm.json` → `pois`, via Overture, ODbL) aan de
3D BAG-voetafdruk achter de dichtstbijzijnde straatgevel en past daar een binnenruimte in (`src/world/shops-plan.js`,
puur, getest in `test/unit/shops.test.js`). Uitvoer: `public/world/shops.json`. Selectie: drukste winkelstraten eerst,
met een maximum per soort (super, kebab, snack, café, koffie, bakker, winkel, drogist).

Runtime (`src/world/shops.js`):
- `registerShops` (in `loadRealWorld`, na het gevelindex) registreert elk interieur met `RW.addInterior` (botsing,
  vloerhoogte, camera). Panden met fotomodel, Stadhuisplein-replica's, Erasmus MC en bestaande interieurs worden overgeslagen.
- De gevelshader snijdt ter plaatse de pui weg (`setFacadeCuts`, max. 8 dichtstbijzijnde winkels binnen 160 m).
- Binnen 70 m wordt de winkel gebouwd: glazen pui met deur en naambord, vloer, wanden, plafondpanelen en inrichting per
  soort (Sketchfab-modellen + Meshy-generaties, op aanvraag geladen via `RW.loadModel`); boven 110 m opgeruimd.
- Testhaak: `window.__shops.info()`, `.camera(id,'buiten'|'binnen')`, `.spot(id)`; `?shops=0` zet het uit.

Beperking: binnenkant is een interpretatie (geen echte interieurfoto's); bovenverdiepingen blijven dicht.
