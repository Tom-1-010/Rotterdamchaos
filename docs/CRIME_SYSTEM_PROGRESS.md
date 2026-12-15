# Voortgang fictief drugshandelssysteem (RotterdamChaos)

Dit systeem is volledig fictief: producten, eenheden, recepten, prijzen, kansen en
processen zijn verzonnen spelmechanieken met abstracte middelen (Grondstof A,
Component B, Verpakking, Energiepunten, Onderdelen, Kwaliteitspunten). Er staan
geen echte stoffen, bereidingswijzen of instructies om opsporing te ontwijken in.

## Overzicht per fase

| Fase | Onderdeel | Stand | Getest |
|---|---|---|---|
| 1 | Repositoryanalyse & impactcheck | Geïmplementeerd | Handmatig + lint/build/unit/smoke |
| 2 | Productcatalogus, inventaris & transacties | Geïmplementeerd | Unit + e2e |
| 3 | NPC-interacties, onderhandelingen & dialogen | Geïmplementeerd | Unit + browser |
| 4 | Telefoon, contacten & opdrachten | Geïmplementeerd | Unit + browser |
| 5 | Vastgoed, interieurs, productie & minigames | Geïmplementeerd | Unit + browser |
| 6 | Politie, pakkans & gevolgen | Geïmplementeerd | Unit + browser |
| 7 | Agressie, rivaliteit & dynamische gebeurtenissen | Geïmplementeerd | Unit + browser |
| 8 | Personeel, financiën & upgrades | Geïmplementeerd | Unit + browser |
| 9 | Verhaallijnen (30 missies/10 hoofdstukken) & carrière | Geïmplementeerd | Unit + browser (hoofdstuk 1–5 doorlopen) |
| 10 | Savegames, migratie, performance, tests & QA | Geïmplementeerd; tests deels gedraaid | Unit, build, lint, crime-e2e, legacy-rooktest; volledige bestaande e2e/smoke/qa:visual niet binnen tijdslimiet afgerond |

## Geïmplementeerd

- **Configuratie:** `src/game/crime/crime-config.js` met alle prijzen, kansen,
  cooldowns, huren, salarissen, productietijden, agressie- en politieparameters.
- **Data:** 8 fictieve producten, 10 bedrijfslocaties (7 interieurvarianten),
  10 upgrades, 12 contacten, 5 fictieve facties, 258 unieke Nederlandse
  dialoogregels, 65 gebeurtenissen in 13 categorieën en 30 missies in 10 hoofdstukken.
- **Carrière:** 10 niveaus op basis van XP, missies, reputatie, tevredenheid,
  bedrijfsruimtes en carrière-omzet (geld alleen is niet genoeg). Ontgrendelingen
  voor producten, panden, personeel en verhaallijnen.
- **Producten/inventaris:** lots met kwaliteit 1–100 en houdbaarheid; bekijken,
  oppakken (pickup), neerleggen (3D-pickup), verdelen, combineren, overdragen
  (tas, kofferbak, bedrijfsopslag), weggooien, groothandel via leverancier.
  Geïntegreerd in de bestaande `Inventory`-instantie en `VehicleInventory`.
- **NPC's:** klantprofielen met 12 persoonlijkheden, 13 emotietoestanden,
  geduld, vertrouwen, betrouwbaarheid, agressie, stress, loyaliteit, budget,
  relatie, herinneringen en beïnvloeding door bestaande `life.js`-behoeften.
- **Onderhandelen:** klantbestellingen, accepteren, tegenvoorstel, andere
  hoeveelheid, weigeren, beëindigen; geleidelijke escalatie, weglopen, woede,
  conflict en excuses/compensatie. Transacties pas na expliciete bevestiging,
  atomair, met unieke transactie-id's tegen dubbele betaling.
- **Telefoon:** contacten, aparte gesprekken, in-/uitgaande berichten,
  antwoordopties, gemiste oproepen, inkomende oproepen, afspraken,
  bedrijfs-/financiële meldingen, vertraagde bezorging (één tegelijk), unread-badge.
- **Vastgoed/interieurs:** 10 fictieve panden, kopen/verkopen/upgraden/onderhoud,
  zichtbare upgrades, 7 betreedbare 3D-varianten met deuren, lichtschakelaar,
  werkbank, stellingen, kasten met openende deur, kratten, fictieve machines,
  computers, bureaus, stoelen, geldbundels, dozen (InstancedMesh), kabels,
  ventilatieroosters en verlichting. Alleen het actieve interieur wordt geladen.
- **Productie:** fictieve machines met statussen (uitgeschakeld, beschikbaar,
  bezig, gepauzeerd, storing, onderhoud, voltooid, opslag vol), batches op
  simulatietijd (FPS-onafhankelijk), geplande storingen, reparatie, onderhoud,
  6 minigames (timing, symbolen, geheugen, kleurpatronen, kalibratie, logica)
  die de kwaliteit beïnvloeden.
- **Politie:** verdenking 0–100, bekendheid 0–100, getuigenstatus, centrale
  kansberekening per expliciete actie met cooldown (nooit per frame), RNG in de
  save, meldingen, boetes, inbeslagname, tijdelijke schorsing en idempotente
  arrestatieafhandeling zonder dubbele boetes; koppeling met bestaande wanted/
  `endRun('busted')`.
- **Agressie/conflicten:** geleidelijke escalatie, cooldowns, reacties van
  omstanders via bestaande `witness`/`life`, fysieke gevolgen via bestaande
  `damagePlayer`, animaties voor boos/nerveus/onderhandelen etc.
- **Rivalen:** 5 fictieve groepen met kleur, logo, leiders, relaties,
  economie/invloed, verhaallijnen en acties (samenwerken/onderhandelen/negeren/conflict).
- **Personeel:** 6 functies, kandidaten, sollicitatiegesprek, aannemen,
  ontslaan, salaris wijzigen, opleiden, promoveren, prijzen, conflicten,
  taaktoewijzing, ziekte/vertrek/fouten in achtergrondsimulatie, wekelijkse
  salarisbetaling en fysieke aanwezigheid in het actieve interieur.
- **Gebeurtenissen:** 65 definities met voorwaarden, gewicht, cooldown,
  keuzes en gevolgen (geld, reputatie, verdenking, voorraad, productiestoring,
  Personeel, berichten, bedrijfsaanbod).
- **Financiën:** omzet, inkoop, productie, onderhoud, salarissen, boetes,
  dag/Week/totaal/carrièrewinst en transactiegeschiedenis via bestaande wallet.
- **Redesign/UI:** geïntegreerde donkere penthouse-stijl modal met secties
  Telefoon, Voorraad, Zaken, Productie, Personeel, Financiën, Carrière;
  contextmenu `[E] Aanspreken`, onderhandelingspaneel, rustige notificaties,
  telefoonbadge alleen bij ongelezen berichten. Bestaande HUD/minimap/klok/geld blijven.
- **Savegames:** schema versie 3, migratie oude saves zonder crime-sectie,
  robuuste sanering van corrupte data, behoud van bestaande save-velden,
  opslaan tijdens productie/interacties zonder dubbele batches/inkomsten.

## Bekende problemen / beperkingen

- De 3D-interieurs zijn eigen pods (7 varianten) op afgelegen coördinaten en
  niet in de bestaande fotogrammetrie-panden uitgesneden; de buitendeuren staan
  wel op echte stoeplocaties in de bestaande stad.
- Neergelegde product-pickups in de wereld worden niet in de savegame bewaard.
- Minigames zijn bewust kort en eenvoudig; ze zijn met muis/toetsenbord te spelen
  en via dezelfde `startProduction`-API te testen.
- De meeste missies zijn via de bestaande missie-API (telefoon-UI/doelen) te
  spelen; de volledige 30-missieketen is in unit-tests en de eerste 5 hoofdstukken
  zijn in de browser doorlopen.
- Volledige bestaande `test:e2e` (api/editor/devworld/vehicles) en `qa:visual`
  zijn niet allemaal opnieuw gedraaid binnen deze sessie; zie eindrapport.

## Getest

- `npm run lint`: groen (0 fouten).
- `npm run test:unit`: **153 tests groen** (oorspronkelijke 133 + 20 crime-tests).
- `npm run build`: groen (bundel ±1,63 MB / 507 kB gzip; verwachte chunk-waarschuwing).
- `node test/e2e/crime.mjs` (ontwikkelwereld, Chromium/SwiftShader, vaste seed):
  **alles OK** — nieuw spel €250, telefoon, kennismaking, eerste opdracht,
  eerste verkoop via onderhandelings-UI, hoofdstuk 1–5 (inclusief conflict,
  bedrijfsruimte, productie, medewerker), politiegebeurtenis + echte
  `endRun('busted')`-arrestatie (inbeslagname, één boete, schorsing),
  opslaan tijdens productie + herladen, migratie oude savegame, geen console-errors.
- `node test/e2e/crime-legacy.mjs` (echte Rotterdamse wereld): **alles OK** —
  10 deuren op straat, 3 contacten, E-interactie met NPC, pand kopen/betreden/
  verlaten, missie-ankers, geen console-errors.
- `npm run test:smoke`: eerste 7 stappen groen (wereld, nieuw spel, lopen,
  kaart, inventaris, metroborden, Skihut); daarna afgebroken door de
  de 3,5-minuten-commandolimiet in software-WebGL op `gfx=high` (niet afgerond).
- Bestaande `npm run test:e2e` (api/editor/devworld/vehicles) en
  `npm run qa:visual` zijn niet volledig opnieuw gedraaid binnen deze sessie.
- Performance (legacy, low, 960×540, software-WebGL, één meting):
  straat vóór wijziging (HEAD) 315 draw calls / 728.790 tris; met crime-systeem
  300 draw calls / 632.932 tris; in actief interieur 91 draw calls / 50.482 tris.
  Binnen budgetten (≤ 2500 draw calls, ≤ 1,5 M tris). Geen FPS-vergelijking
  mogelijk in SwiftShader.
- Screenshots: `/artifacts/crime-screenshots/01-telefoon.png` t/m `07-financien.png`.
