# Levende stad: verbeterronde Erasmusbrug, Wilhelminaplein, Boompjes en Leuvehaven

Voor/na-beelden vanuit dezelfde camerastandpunten (`tools/views.json`):
`docs/screenshots/voor-na-1.jpg`, `docs/screenshots/voor-na-2.jpg`, `docs/screenshots/levende-stad.jpg`.

## Wat is er veranderd

| Onderdeel | Bestand(en) | Wijziging |
|---|---|---|
| Voertuigen | `src/game/vehicles.js` (nieuw), `src/main.js` | Blokauto's vervangen door procedureel gemodelleerde Europese auto's: geloft carrosserie met afgeronde hoeken, wielkasten, motorkap/kofferbak, ruiten, B/C-stijlen, deurnaden, grille, kop-/achter-/knipperlichten (ook 's nachts), spiegels, ruitenwissers, NL-kentekens (geel; blauw voor taxi's), banden met loopvlak, lichtmetalen velgen, remschijven. 10 typen (compact, hatchback, sedan, stationwagen, SUV, taxi, sportwagen, bestelbus, vrachtwagen, stadsbus) en politie (Battenburg-striping, lichtbalk). Bussen rijden nu mee in het verkeer. |
| Erasmusbrug | `src/world/bridgedeck.js` (nieuw), `src/world/realworld.js` | Dek-overlay langs de gemeten brugas: twee tramsporen, rijstroken met markering, verhoogde middenberm, vangrail, rood fietspad, voetpad, stoepranden, relingen en lichtmasten; materialen per BGT-klasse op het brugmodel (asfalt, stoep, fietspad, beton, lichtblauw staal voor pyloon en tuien). |
| Gevels | `src/world/realworld.js`, `src/world/storefronts.js` (nieuw) | Zwarte glastorens: donkere fototexels op steile wanden worden glas (lage ruwheid, Fresnel-reflectie). Winkelpuien op straatniveau langs de stoep: plint, kozijnen, deur, gevelreclame (fictieve winkels), etalages met interieur-mapping, luifels, terrassen en plantenbakken. |
| Wegen en grond | `src/world/realworld.js`, `src/world/streetprops.js`, `tools/worldgen/textures.mjs` | PBR-asfalt/bestrating van ambientCG op werkelijke maat, anti-tiling (waardenruis + gedraaide tweede laag), zebrapaden en stopstrepen bij kruispunten, kantstrepen, natuursteen kademuren, minder felle stoepen, nieuw Maaswater (drie golfschalen, Fresnel, kijkhoekkleur). Gaten in de BGT-vlakken worden opgevuld door de verre grond. |
| Trams | `src/world/trams.js` (nieuw) | BGT-tramsporen worden aan elkaar geknoopt tot 23 routes (3,9 km langste). Gelede lagevloertrams van 3 bakken (±31 m) met draaistellen, pantograaf, balgen, verlichte ramen 's nachts en een lijnfilmbord. Ze remmen in bochten, stoppen bij abri's (haltes) en voor obstakels, keren aan het routeeinde, en botsen met speler en auto's. |
| Fietsers | `src/game/cyclists.js` (nieuw), `src/main.js` | Nederlandse stadsfiets (spaakwielen, spatborden, bagagedrager, kettingkast, lamp) met een Rocketbox-persoon erop: zit-animatie plus procedureel trappen en sturen. Fietsers rijden over de rode BGT-fietspaden, remmen voor auto's, trams en de speler, en kunnen worden aangereden. Fietsnietjes onder geparkeerde fietsen. |
| Camera | `src/main.js`, `src/game/follow-camera.js` | Third-personcamera dichter en lager (te voet ±4,2 m, schouder-offset), exponentiële demping, botsing met de grond. |
| Testhulpmiddelen | `tools/views.json`, `tools/preview/*` | Vaste camerastandpunten voor voor/na; studio-previews voor voertuigen, fietsers en tram. Testhaken `__debugView({tramAt, cyclists, atCyclist})` en `__pick(x, y)`. |

## Gebruikte assets en licenties

| Asset | Bron | Licentie |
|---|---|---|
| Asfalt `road` (Asphalt020L), stoep `stoep` (PavingStones136), klinkers `klinker_rood` (PavingStones135) | ambientCG | CC0 |
| Terras `terrace_set` (Outdoor Table Chair Set 01), plantenbak `planter` (Planter Box 01) | Poly Haven | CC0 |
| Bestaande texturen, HDRI en rekwisieten | Poly Haven / ambientCG (zie `public/textures/CREDITS.md`, `public/models/props/CREDITS.md`) | CC0 |
| Personen (ook fietsers) | Microsoft Rocketbox | MIT |
| Gebouwen, bruggen, hoogtes, BGT-vlakken, sporen | 3D Rotterdam, PDOK (BGT, AHN, NWB) | open data (zie `docs/WORLD_DATA.md`) |
| Voertuigen, tram, fiets, winkelpuien, brugdek | eigen procedurele modellen in deze repository | projectlicentie |

Huisstijlen, winkel- en bedrijfsnamen (RSM, Maasvlakte Logistiek, enz.) zijn fictief.

## Testresultaten (headless Chromium, SwiftShader-software-WebGL)

- `npx vite build`: geslaagd (geen TypeScript in het project; geen testsuite aanwezig).
- Volledige visuele run met `tools/visual-check.mjs` en `tools/views.json`: 0 consolefouten, alleen de bekende SwiftShader-melding 'GPU stall due to ReadPixels'. Laadtijd ±115–119 s (software-rendering; vóór de wijzigingen 112,7 s).
- Gameplay-rook: titel → start te voet → instappen en rijden (`16-auto-start`), missie-HUD actief, 10 trams, 50+ voertuigen, 40 voetgangers, 12–19 fietsers.
- Prestaties, zelfde standpunt (auto bij de start, 1280×720):

  | | draw calls | driehoeken | geometrieën | texturen | JS-heap |
  |---|---|---|---|---|---|
  | voor | 380 | 0,93 M | 436 | 214 | 177 MB |
  | na | 443 | 1,41 M | 479 | 231 | 199 MB |

  De CPU-tijd per frame bleef gelijk of daalde (6,3 → 4,9–6,3 ms; SwiftShader meet de GPU niet betrouwbaar). Draaistellen en pantograaf van trams worden alleen binnen 110 m getekend, trams alleen binnen 450 m.

## Resterende beperkingen

- **Geen Sketchfab, Mixamo of Blender**: Sketchfab en Mixamo zijn vanuit deze omgeving niet bereikbaar (geen authenticatie, hosts niet toegestaan) en Blender is niet geïnstalleerd. Er zijn geen correct gelicentieerde realistische Europese automodellen gevonden op de wel bereikbare bronnen (Poly Haven heeft geen voertuigen). Voertuigen, tram en fiets zijn daarom procedureel gemodeld, wel met veel meer detail dan de oude blokken.
- **Geen KTX2**: `toktx`/Basis-encoder ontbreekt; texturen blijven WebP met mipmaps.
- **Animaties**: Rocketbox levert idle, lopen, rennen en zitten; trappen en sturen zijn procedurele botrotaties bovenop de zit-animatie. Er zijn geen in-/uitstapanimaties voor auto's.
- **Fietsers** volgen het wegennet met een zijwaartse verschuiving naar het BGT-fietspad. Waar geen fietspad naast de wegas ligt, rijden ze aan de rand van de rijbaan.
- **Trams** gebruiken de BGT-sporen zonder dienstregeling of wissels: aan het einde van een route keren ze om (tweerichtingstram). Verkeerslichten voor trams zijn er niet.
- **Fotogevels** blijven luchtfoto-texturen met ingebakken licht; de glasdetectie werkt op helderheid, dus sommige donkere bakstenen gevels worden licht spiegelend.
- Het landhoofd van de Erasmusbrug heeft een lichte fototextuur. Die is afgezwakt, maar oogt nog vlak.
- Waar de BGT-grondvlakken een gat hebben (bijv. een pandvlak zonder 3D-gebouw aan de Leuvehaven), vult de verre grond dat nu op met een effen grijs vlak in plaats van de witte lucht. Dat is beter, maar nog steeds vlak.
- Laadtijd en framerate zijn hier gemeten met software-WebGL. Op een echte GPU zijn ze aanzienlijk beter, maar dat is hier niet gemeten.
