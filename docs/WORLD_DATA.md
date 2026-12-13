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
