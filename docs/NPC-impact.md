# NPC-simulatie

## Nulmeting op main (3e8481f)

De drie inventaristests en Vite-build slaagden. De JS-bundel was 847,13 kB (246,54 kB gzip). Voetgangers werden na 6–10 seconden elders teruggezet. Aangereden fietsers verdwenen na acht seconden. Winkelgevels waren visuele onderdelen van tijdelijke wereldvakken. Bij de integratie op 20923ca is de inspecteur ook aan de nieuwe World Editor gekoppeld.

## Integratie

- F8 opent en sluit de NPC-inspecteur. Kies een persoon op nummer, model en afstand. De schuifregelaars wijzigen de simulatie direct. Honger en dorst lopen op naar 100, energie loopt terug naar nul. Angst en empathie worden als percentages getoond. Letsel per lichaamsdeel is licht vanaf een positieve waarde, middelzwaar vanaf 25 en ernstig vanaf 55. Gezondheid, pijn, bewustzijn en mobiliteit worden hieruit en uit bloedverlies berekend. Medische behandeling werkt geleidelijk. Overlijden is definitief voor die NPC.
- De inventaris van de speler en de bestaande save-indeling zijn ongemoeid gelaten. Elke voetganger en fietser heeft een eigen Inventory. Bewoners leven zolang ze deel uitmaken van de actieve populatie. Ze worden niet in een save opgeslagen.
- Geladen gevels registreren hun deuren en verwijderen deze bij het ontladen. Aankopen gebeuren buiten bij de ingang. Lokale routes zoeken tot 70 meter met maximaal 180 zoekstappen per poging. Als een bestemming onbereikbaar is, blijft de NPC rondlopen en probeert later opnieuw.
- De bestaande loop-, vlucht- en valtoestanden voeren beslissingen uit. De bestaande botsingslus behoudt misdaadmeldingen, vertraging en effecten. De rijrichting en het hoogteverschil tellen mee. Fietsers stappen af voor activiteiten. Ze kunnen buiten de directe omgeving weer op hun fiets verschijnen.
- De 112-melding start na twee seconden een gesimuleerde wachttijd van 18 spel­seconden. Er verschijnt geen ambulance. Omstanders kunnen ter plaatse helpen. Hulpgeroep gebruikt ondertitels en geluidssignalen. De animatielaag corrigeert het bestaande skelet na de mixer en herstelt het voor de volgende update.
- De beslisinterval is 0,2 seconde binnen 75 meter en 1,5 seconde daarbuiten. Verre NPC’s hoeven geen nieuwe winkelroute te berekenen. Gezichts- en handanimaties stoppen voorbij 45 meter van de camera. De simulatie gebruikt geen externe diensten.

## Controle achteraf

Voer `npm ci`, `npm run test:unit` en `npm run build` uit. De 13 inventaris- en NPC-tests omvatten de drie bestaande inventaristests, inspanning, honger, dorst, een omweg en aankoop, consumptie, letselgraden, voor- en achteruitrijdende voertuigen, hoogteverschil, paniek, omstanderhulp, 112, herstel, overlijden, een Rocketbox-skelet uit het project en vereenvoudigd winkelen op afstand. De routeproeven gebruiken gecontroleerde obstakels. De skeletproef meet de afstand tot de mond en het herstellen van het armgewricht.

Een lokale Node-meting met 54 personen en 3000 updates per persoon kostte circa 101 ms voor alleen advance. Deze meting omvat geen routes, rendering, wereldstreaming of physics. De browserweergave, bediening, audio, framerate en volledige missiecampagne zijn niet doorlopen. De Vite-waarschuwing over de grote JS-bundel blijft bestaan.
