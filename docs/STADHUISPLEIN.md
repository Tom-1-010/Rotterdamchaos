# Stadhuisplein — replica naar 3D BAG + Mapillary

De pleinwanden van het Stadhuisplein waren het wazige 3D Rotterdam-fotomodel. Ze zijn vervangen door eigen replica's:
geometrie uit **3D BAG LoD 2.2** (exacte voetafdruk, hoogtes, terugsprongen), gevels gemodelleerd naar **Mapillary**-straatbeelden.

## Pijplijn

```bash
NODE_USE_ENV_PROXY=1 node tools/stadhuisplein/fetch.mjs   # 3D BAG-panden + PDOK-luchtfoto → data/geo/stadhuisplein/
node tools/stadhuisplein/build.mjs                        # → public/world/stadhuisplein/panden.json
```

- `tools/stadhuisplein/panden.mjs` — welke panden een replica krijgen en met welke gevelstijl/plinthoogte.
- `src/world/stadhuisplein-panden.js` — runtime: gevel- en plinttexturen per stijl (canvas: albedo, ruwheid voor glas,
  verlichte ramen 's nachts), 3D-reliëf (kolommen, verdiepingsbanden, dakranden, luifels) op straatgevels, daken, uitsparing
  voor de deur van De Après Skihut. Het fotomodel wordt binnen de voetafdrukken weggesneden (`RW.pleinZones`, net als Erasmus MC).
- `src/world/stadhuisplein-vloer.js` — donkergrijze tegels 30×30 met lichte banden langs de pleinas en boomspiegels.
- `src/world/stadhuisplein.js` — terrassen, wintertuinen, Skihut, ronde boombank bij de Coolsingel; roept beide bovenstaande aan.

## Panden en waarnemingen (Mapillary)

| Pand (BAG) | Plek | Stijl | Waarneming |
|---|---|---|---|
| …0100002769 (1955) | zuidwand, lange schijf 26 m | `zuid` | beige betonskelet, donkere kozijnen, roodbruin granieten borstweringen; plint met rolluiken, roodgranieten penanten, donkere luifel |
| …0000701293 (1954) | hoek Coolsingel-zuid, 39 m | `toren` | grijs betonraster, bankpui op de hoek |
| …0000701930 (1953) | hoek Lijnbaan-zuid | `lijnbaan` | lichte betonpanelen met donkere raamstrook, kolommen-arcade |
| …0000700417 (1955) | hoek Lijnbaan-noord | `glasdoos` | glazen winkelpui (5 m), lichte band met glasstrook erboven |
| …0000701474 (1961) | noordwand west, 24 m | `witraster` | wit raster met diepe loggia's/balkons |
| …0000700333 (1961) | noordwand, horeca | `wit` | wit, doorlopende lintramen, horecaplint met markiezen/serres |
| …0000700840 (1958) | hoek Coolsingel-noord, 44 m | `raster` | wit vierkant raster, terugliggende bovenlagen, plint = twee lagen donker glazen arcade |

Gebruikte referentiebeelden (Mapillary-id's; o.a. reeks 2016 midden over het plein, Lijnbaan 2025, Coolsingel 2017–2020):
`469981817657408`, `498878057827557`, `213277813587157`, `680417972714859`, `169560664960366`, `732626524099671`,
`362493305329590`, `898819260665019`, `1413561629675834`, `1039341658386928`, `1116301122215372`.
QA-scenes `plein-zuidwand`, `plein-noordoost` en `plein-west` staan op dezelfde standpunten als die beelden (GPS van 2016 wijkt enkele meters af).

**Correctie:** op de hoek met de Coolsingel staat geen monument maar een grote boom met een ronde natuurstenen zitbank
(Mapillary 2020); het verzonnen monumentplateau is vervangen. Het monument van Mari Andriessen staat aan de stadhuiskant.

## Licenties

- 3D BAG: CC BY 4.0 — "3D BAG door 3DGI et al." (geometrie in `panden.json`).
- PDOK-luchtfoto: CC0 (alleen referentie, `data/geo/stadhuisplein/luchtfoto.jpg`).
- Mapillary-beelden: CC BY-SA 4.0. **Niet** in de repo opgenomen en niet als textuur gebruikt; alleen visuele referentie voor
  maten, kleuren en indeling. Ophalen vereist een eigen clienttoken (`MLY|…`) — nooit in de repo zetten.

## Beperkingen (eerlijk)

- Gevels zijn parametrisch (raster/texturen), geen fotogrammetrie: geen individuele reclames, geen exacte raamaantallen per pand.
- Mapillary-dekking midden op het plein is vooral van 2016; recentere beelden (2024) liggen in de parkeergarage of aan de randen.
- Achterkanten en scheidingsmuren krijgen dezelfde gevelstijl; panden buiten de zeven pleinwanden blijven fotomodel.
