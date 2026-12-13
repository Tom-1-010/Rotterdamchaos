# Voertuigen: interactie, opslag en doorzoeken

Deze mapregels gelden voor het voertuigsysteem. Lees dit vóór je een voertuig- of opslagfunctie toevoegt.

## Mappen en verantwoordelijkheden
- `src/game/vehicle-config.js` — ALLEEN data: afmetingen per type (moeten gelijk blijven aan `SPECS` in `vehicles.js`, unit-test bewaakt dit), opslaglocaties (volume L, gewicht kg, max. maat), onderdeellijst met sloten/glas, standaardstatus.
- `src/game/vehicle-storage-rules.js` — pure regels: `fitsIn`, `slotUsage`, `mergeStack`, `makeEntry`. De sleutels in een opslagslot zijn `volume`/`weight`/`maxLength` (LET OP: niet `maxVolume`).
- `src/game/vehicle-state.js` — `VoertuigOpslag`: de ENIGE mutator van de inventaris. Eén object per voertuig, nooit gekloond. Serialiseert via `toJSON`/`load`.
- `src/game/vehicle-search.js` — zoekfasen (oppervlakkig → vakken → verborgen → politie) met per-voorwerp ontdekking.
- `src/game/vehicle-panels.js` — animatie van scharnierende panelen. Reset NOOIT alle scharniergroepen in een lus; `drawRange = 0` in plaats van verbergen/herstellen van `visible`.
- `src/game/planes.js` — vlakke paneel-geometrie met correcte winding en UV's.
- `src/game/vehicles.js` — modellen. Deuren/kap/klep/ruiten zijn scharniergroepen (`userData.part`), physics raakt ze nooit aan.

## Bekende renderer-valkuil (kostte uren)
Op de flank van een voertuig op 270°-rotatie (yaw) worden deuren/kap/klep onbetrouwbaar getekend: een paneel dat precies op de romp ligt verdwijnt zodra het zelf een rotatie krijgt, en `visible = false/true` ergens in de frame herstelt dat niet. Werk daarom:
- nooit met `visible` op panelen (gebruik `drawRange`);
- test panelen ALTIJD vanaf meerdere hoeken en op voertuigen met verschillende yaw (geparkeerde auto's hebben yaw ≈ 3.6 rad);
- schaduw: panelen die ver openen casten geen schaduw (`castShadow=false`) tegen zelfschaduw en kosmetische schaduwvlekken.

## Tests
- Pure logica: `npm run test:unit` (vehicle-*.test.js).
- Browser: `node test/e2e/vehicles.mjs` (aparte poort, eigen spel); in de cloud-sandbox is Playwright niet voorgeïnstalleerd — zie de e2e-scriptkop.
