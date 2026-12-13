# Erasmus MC — bronnen, licenties en bruikbaarheid

Alle data is op **2026-12-13** opgehaald, uitsluitend voor de uitsnede rond het Erasmus MC (RD ± 91450–92100 × 435950–436500). Geen landelijke datasets.

## Daadwerkelijk gebruikt

| Bron | URL | Licentie | Gebruikt voor | Nauwkeurigheid / opmerking |
|---|---|---|---|---|
| 3D BAG **LoD 2.2** (CityJSON-feature per pand) | https://api.3dbag.nl/collections/pand/items/<id> | CC BY 4.0, 3DGI et al. | Gebouwgeometrie (gevelvlakken, daken, dakopbouwen) van 22 panden → `public/world/emc/emc.json` | Horizontaal ~ 0,2–0,5 m, hoogte ~ 0,2–0,7 m (AHN-gebaseerd). Geen gevelramen of balkons in de data. |
| 3D BAG WFS LoD 1.2 (`data.3dbag.nl/api/BAG3D/wfs`) | https://docs.3dbag.nl/ | CC BY 4.0 | Voetafdrukken, bouwjaar, maximale hoogte → `data/geo/erasmusmc/3dbag.json`; uitsnijzones van het fotomodel | idem |
| BAG verblijfsobjecten (PDOK OGC API v2) | https://api.pdok.nl/kadaster/bag/ogc/v2 | CC0 | Gebruiksdoel (gezondheidszorg-/onderwijsfunctie) en adressen (Dr. Molewaterplein, Wytemaweg) om het complex af te bakenen | Puntgeometrie, niet per se de ingang |
| PDOK Luchtfoto RGB (`Actueel_orthoHR`, WMS) | https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0 | CC0 | Controle van het afbakenen van het complex, dakkleuren en -indeling, QA-referentie → `data/geo/erasmusmc/luchtfoto.jpg` (1200×1060, 0,5 m/px) | Opnamejaargang: nieuwste beschikbare; schaduwen wijzen naar NW |
| 3D Rotterdam (3D Tiles, gebouwen/bruggen/BGT-topografie) | https://www.3drotterdam.nl/ | Open data Gemeente Rotterdam | Bestaande wereld (omgeving, grond, hoogtes). Binnen de Erasmus MC-voetafdrukken is het fotomodel nu vervangen door de replica | Het fotomodel had voor de Hoogbouw geen textuur (zwart blok) |
| PDOK BGT / NWB, AHN (via de bestaande wereldpijplijn, zie `docs/WORLD_DATA.md`) | https://api.pdok.nl | CC0 | Wegen, stoepen, fietspaden, bomen, lantaarns, verkeerslichten, parkeervakken rond het complex (bestond al; **ongewijzigd**) | zie WORLD_DATA.md |
| ambientCG / Poly Haven (CC0 PBR-texturen in `public/textures`) | https://ambientcg.com, https://polyhaven.com | CC0 | Beton, metaal, baksteen, dakbedekking voor romp en daken | Zie `public/textures/CREDITS.md` |

## Wel geprobeerd, niet bruikbaar (eerlijk)

| Bron | Resultaat |
|---|---|
| Wikimedia Commons (foto's van het Erasmus MC) | API en `upload.wikimedia.org` gaven **HTTP 429** voor het gedeelde IP van de cloudomgeving, ook na herhaalde pogingen met pauzes (`tools/emc/refs.mjs`). Geen enkele foto is binnengehaald; er staan dus **geen** Commons-foto's in `docs/emc/ref`. |
| egm.nl, architectenweb.nl, bna.nl, abt.eu, aronsohn.nl, erasmusmc.nl, beeldmateriaal.nl, Mapillary | Niet bereikbaar: de sandbox-allowlist laat deze hosts niet toe. **Niet gelezen.** Gevelmaterialen en -kleuren zijn daarom afgeleid uit PDOK-luchtfoto, het 3D Rotterdam-fotomodel (voor-beelden) en algemene bouwkundige kennis, en zijn als **schatting** te beschouwen. |
| Hugging Face (Microsoft TRELLIS.2 / ZeroGPU) | `huggingface.co` staat niet op de allowlist. **Niet gebruikt.** Alle assets zijn procedureel gegenereerd (geen AI-generatie, geen betaalde API's: totale generatiekosten € 0). |
| OpenStreetMap / Overpass | Eerder al niet bereikbaar (TLS-reset, zie WORLD_DATA.md); niet nodig: BAG/3D BAG/BGT zijn nauwkeuriger. |
| Blender (headless) | Niet geïnstalleerd in de cloudomgeving; vervangen door `@gltf-transform/*` + `meshoptimizer` + `sharp` (Node.js). |

## Eigen werk (CC0)

`public/assets/furniture/rotterdamchaos/*.glb` — procedureel gegenereerd door `tools/emc/props.mjs`. Geregistreerd in `public/assets/registry.json`.
