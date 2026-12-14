# Maastoren (Wilhelminakade 1)

Eigen replica van de Maastoren op de Kop van Zuid. Het 3D Rotterdam-fotomodel wordt binnen de voetafdruk
weggesneden. De lobby is begaanbaar, en bovenin liggen twee koopwoningen.

## Bronnen

| Wat | Bron | Licentie |
|---|---|---|
| Vorm en hoogtes | 3D BAG LoD 2.2, pand `NL.IMBAG.Pand.0599100000754173` (`data/geo/maastoren/lod22.json`) | CC BY 4.0, 3DGI et al. |
| Adres en ligging | PDOK Locatieserver: Wilhelminakade 1, RD 93470 / 435952 | CC0 |
| Gevel en lobby (beschrijving) | Rotterdamse Architectuurprijs, DGMR, Archello en Wikipedia via zoekresultaten. Aluminium gevel verloopt van antraciet naar zilverwit (21 kleuren), plint van antraciet natuursteen, entreelobby met twee lagen hoge ramen, glazen luifel boven de entree, glazen gevel van de skylobby die boven het dak doorloopt, hoogtebord in de lobby | alleen als referentie gebruikt |
| Meubels | Poly Haven (26 modellen, `public/assets/prop/polyhaven/*`, in `registry.json`) | CC0 |

Wikimedia Commons-foto's konden we vanuit de bouwomgeving niet downloaden (HTTP 429). De JLL-verhuurbrochure en
Archello waren evenmin bereikbaar (host niet op de allowlist). Er zijn geen interieurfoto's van de echte toren
gebruikt. Lobby en gevel volgen de tekstbeschrijvingen hierboven. De woningen zijn een eigen ontwerp: in de echte
toren zitten kantoren (Deloitte, AKD).

## Maten (uit 3D BAG)

- Maaiveld 3,72 m NAP, hoofddak 162,1 m, glazen kroon 169,6 m, lage schijf 108,8 m, middenblok 45 m, parkeerpodium 12–19 m.
- 44 bouwlagen van 3,6 m (162,1 − 3,7 = 158,4 = 44 × 3,6).
- Torenstelsel: lange gevels onder 36,76°. De westvleugel van de hoge schijf staat 19,5° verder gedraaid.

## Bestanden

```
data/geo/maastoren/lod22.json        ruwe 3D BAG-feature (RD + NAP)
tools/maastoren/build.mjs            → public/world/maastoren/maastoren.json (wanden met gevel-uv, daken, voetafdruk; lobbygevel afgesneden)
tools/maastoren/shots.mjs + views.json  vaste camerastandpunten (buiten, lobby, woningen, nacht)
src/world/maastoren-data.js          puur: stelsels, verdiepingen, units (lobby/studio/penthouse), plattegronden, lift/bed-logica
src/world/maastoren.js               three: romp + gevel-shader, plint/entree/luifel, omgeving, interieurs, nacht
src/game/property.js                 puur: koopwoningen, kopen via de wallet, thuisbasis, savegame
src/game/maastoren-ui.js/.css        liftpaneel, makelaarsbrochure met plattegrond (SVG), liftrit, slaapovergang
test/unit/maastoren.test.js          maten, stelsels, voetafdruk, verdiepingslogica, plattegronden, kopen/opslaan
```

## Spel

- **Entree**: aan de Maaszijde (Wilhelminakade) van de toren, onder de glazen luifel, met een natuurstenen voorplein, vlaggen, plantenbakken en fietsenrekken. De lobby is 7,2 m hoog en heeft een receptie, zitgroepen, vier liften en het hoogtebord *164,75 m*.
- **Lift** (`E`, of de knop ACTIE op touch): een liftpaneel met de lobby, de Rivierstudio (40e verdieping) en het Maas Penthouse (42e–43e). Een woning die niet van jou is, opent de makelaarsbrochure met plattegrond, specificaties, prijs, *Kopen* en *Bezichtigen*.
- **Rivierstudio** €12.500, 95 m²: keuken met bar, slaaphoek, badkamer, zithoek aan het raam (Maas en Willemsbrug).
- **Maas Penthouse** €65.000, 285 m²: vide van 6,6 m met glas rondom, vleugel, hangende haard, keuken met kookeiland, eettafel voor zes, master suite met inloopkast, werkkamer, badkamer met vrijstaand bad, en een galerij boven de privévertrekken.
- **Eigen woning**: het bed (`E`) laat je slapen tot 08:00, zet je gezondheid op 100, bewaart het spel en maakt de woning je thuisbasis. *Doorgaan* start dan in je woning.
- **Kaart**: een Maastoren-icoon. Bezit je er een woning, dan wordt dat een groen huisje.

## Techniek

- **Voorplein/kade**: het terreinraster kent de strook tussen toren en Maas als water (±0,4 m). `RW.addPlatform(ring, h)` legt daar een begaanbaar natuurstenen plateau op maaiveldhoogte (3D BAG 3,72 m NAP); `RW.height` en `RW.water` houden er rekening mee (`PLAZA` in `maastoren-data.js`).
- Interieurs met `level: true` (`RW.addInterior`) tellen alleen mee als de hoogte binnen de verdieping valt. Daarmee kunnen lobby, studio en penthouse op dezelfde x/z boven elkaar liggen. Wandsegmenten van verdiepingen gelden alleen binnen hun hoogte (`extraSegs` met y0/y1). `I.ceilAt` geeft een plafond per plek (de galerij in het penthouse).
- De gevel-shader werkt in wereldmaten: borstwering 1,1 m per laag, stijlen per 1,8 m, 21 tinten van antraciet naar zilverwit, lamellen bij wanden onder 25 m (podium), en glas boven het hoofddak (kroon). 's Nachts brandt licht in ongeveer 36 % van de kantoorramen.
- Woninginterieurs zijn alleen zichtbaar als camera of speler erin staan. De lobby is zichtbaar binnen 260 m en onder 60 m hoogte.
- Testhooks: `window.__maastoren` (`teleport`, `ride`, `buy`, `openLift`, `openBrochure`, `pose`, `outside`, `grant`). `render_game_to_text().maastoren` geeft unit, lift, bed, ui, owned en home.
