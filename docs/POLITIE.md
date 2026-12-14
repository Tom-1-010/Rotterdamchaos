# Nederlandse politie (Meshy-assets)

Politiebus en agenten zijn gegenereerd met de **Meshy API** (image-to-3D, rigging) uit referentiefoto's die de projecteigenaar aanleverde.

| Asset | Bestand | Details |
|---|---|---|
| Mercedes-Benz Vito (politie) | `public/assets/vehicle/meshy/politie_vito/*.glb`, record `rc.politie_vito` | 5,14 m, wielbasis 3,17 m, wielen los (`wheel_*`), LOD0/1/2 = 25,9k/7,8k/3,0k tris, Battenburg-livrei + kenteken in de textuur (vast: geen eigen lak/platen) |
| Agent (m) / agente (v) | `public/models/people/Politie_Agent_{M,V}.glb` | 1,78 / 1,70 m, 16,5k tris, Mixamo-achtig skelet, clips `public/models/anim/politie_{m,v}_{idle,walk,run}.json` |

Gebruik: `makeCharacter({outfit:'police'})` kiest nu uitsluitend deze agenten (`ROSTER.police`, eigen skelet via `OWN_RIGS` in `src/entities/people.js`; geen zwaai-/praatgebaren). Politievoertuigen kiezen in 60 % van de gevallen de Vito, anders de Volvo V60 (`pickModelForType`). Rocketbox-agenten staan nog als bestand maar worden niet meer geladen.

Reproduceren: `MESHY_API_KEY=… node tools/meshy/meshy.mjs fetch` (ruwe GLB's → `tools/meshy/raw/`, niet in git) en `node scripts/build-politie-assets.mjs`. Taak-id's en parameters: `tools/meshy/manifest.json`. Visuele controle: `node scripts/politie-qa.mjs`.

## Licentie en beperkingen (eerlijk)
- Licentie-id `Meshy-Generated`: gegenereerd onder het Meshy-abonnement van de projecteigenaar; de eigenaar moet zelf nagaan of zijn plan commercieel gebruik toestaat.
- De referentiefoto's zijn foto's van derden (deels met watermerk); ze staan **niet** in de repo. Livrei/logo's van de Politie zijn beschermde beeldmerken: alleen gebruiken zoals de eigenaar goedkeurt.
- Bus: geen opening deuren/motorkap, geen aparte lampen (alles in de textuur); zwaailichtkit van het spel wordt nog toegevoegd bij `police:true`. Agenten: alleen stilstaan/lopen/rennen.
