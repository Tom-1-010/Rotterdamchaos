/* 65 dynamische fictieve gebeurtenissen in 13 categorieën.
   De engine (events.js) controleert voorwaarden, kansen en cooldowns en past de
   effecten toe via de bestaande wallet/telefoon/eigendommen-systemen. */

export const EVENTS = [
  // Klantproblemen (6)
  {id: 'klant_noshow', category: 'klantproblemen', title: 'Klant komt niet opdagen', text: 'Een klant heeft een afspraak laten schieten. Je staat voor niks te wachten.', minLevel: 1, weight: 8, cooldownMin: 90, condition: {minBusinesses: 1}, effects: {satisfaction: -2, message: {from: 'sanne', text: 'Die klant van net kwam niet opdagen. Ik stuur je later een nieuwe.'}}},
  {id: 'klant_refund', category: 'klantproblemen', title: 'Klant wil geld terug', text: 'Een ontevreden klant eist zijn geld terug voor een tegenvallende partij.', minLevel: 2, weight: 7, cooldownMin: 120, condition: {hasGoods: true}, options: [
    {id: 'pay', label: 'Terugbetalen', effects: {money: -30, satisfaction: 4, repBusiness: 2, message: {from: 'tessa', text: 'Netjes van je, ik kom zeker terug.'}}},
    {id: 'refuse', label: 'Weigeren', effects: {satisfaction: -5, repStreet: -2, message: {from: 'tessa', text: 'Nou, dan niet. Ik vertel het rond.'}}},
  ]},
  {id: 'klant_te_laat', category: 'klantproblemen', title: 'Klant te laat', text: 'Een vaste klant komt veel te laat opdagen en heeft een slecht excuus.', minLevel: 2, weight: 7, cooldownMin: 100, condition: {minBusinesses: 1}, effects: {satisfaction: -1, message: {from: 'bram', text: 'Sorry man, ik was opgehouden. Ben je nog wakker?'}}},
  {id: 'klant_klacht_kwaliteit', category: 'klantproblemen', title: 'Klacht over kwaliteit', text: 'Een klant vindt dat de laatste partij onder de maat was.', minLevel: 2, weight: 6, cooldownMin: 110, condition: {hasGoods: true}, effects: {satisfaction: -3, repStreet: -1, message: {from: 'kelly', text: 'De kwaliteit was minder dan vorige keer. Let erop.'}}},
  {id: 'klant_grote_bestelling', category: 'klantproblemen', title: 'Grote bestelling', text: 'Een klant wil plotseling een veel grotere bestelling afnemen.', minLevel: 3, weight: 5, cooldownMin: 140, condition: {hasGoods: true}, effects: {satisfaction: 3, message: {from: 'nadia', text: 'Ik heb een klant die meer wil. Heb je voorraad staan?'}}},
  {id: 'klant_wisselt_voorkeur', category: 'klantproblemen', title: 'Klant wisselt van voorkeur', text: 'Een klant heeft liever een ander product dan eerst afgesproken.', minLevel: 3, weight: 5, cooldownMin: 130, condition: {minBusinesses: 1}, effects: {satisfaction: -1, message: {from: 'tessa', text: 'Heb je misschien iets anders dan dat groene? Ik wil wel eens wat nieuws.'}}},

  // Personeel (5)
  {id: 'personeel_ziek', category: 'personeel', title: 'Medewerker meldt zich ziek', text: 'Een medewerker belt dat hij zich niet lekker voelt en thuisblijft.', minLevel: 6, weight: 7, cooldownMin: 100, condition: {hasEmployees: true}, effects: {employeeSick: true, message: {from: 'staff', text: 'Baas, ik ben vandaag ziek. Sorry, ik blijf thuis.'}}},
  {id: 'personeel_loonsverhoging', category: 'personeel', title: 'Salarisverhoging gevraagd', text: 'Een medewerker vindt dat het tijd is voor meer salaris.', minLevel: 6, weight: 6, cooldownMin: 160, condition: {hasEmployees: true}, options: [
    {id: 'raise', label: 'Verhoging geven', effects: {employeeMorale: 10, money: -40, repBusiness: 2, message: {from: 'staff', text: 'Bedankt baas, ik ga ervoor!'}}},
    {id: 'deny', label: 'Weigeren', effects: {employeeMorale: -12, message: {from: 'staff', text: 'Dat valt me tegen. Ik denk erover na.'}}},
  ]},
  {id: 'personeel_vertrek', category: 'personeel', title: 'Medewerker wil vertrekken', text: 'Een ontevreden medewerker overweegt om ergens anders te gaan werken.', minLevel: 6, weight: 5, cooldownMin: 180, condition: {hasEmployees: true}, effects: {employeeMorale: -6, message: {from: 'staff', text: 'Ik twijfel of dit nog iets voor mij is.'}}},
  {id: 'personeel_fout', category: 'personeel', title: 'Fout van medewerker', text: 'Een medewerker heeft per ongeluk een verkeerde instelling gebruikt.', minLevel: 6, weight: 6, cooldownMin: 100, condition: {hasEmployees: true}, effects: {productionFault: true, employeeMorale: -3, message: {from: 'staff', text: 'Er ging iets mis bij de machine. Mag jij even kijken?'}}},
  {id: 'personeel_initiatief', category: 'personeel', title: 'Initiatief beloond', text: 'Een medewerker heeft het werk slim aangepakt en tijd bespaard.', minLevel: 6, weight: 5, cooldownMin: 140, condition: {hasEmployees: true}, effects: {employeeMorale: 5, repBusiness: 1, message: {from: 'staff', text: 'Ik heb de boel even anders neergezet, loopt veel soepeler.'}}},

  // Financieel (5)
  {id: 'fin_tegenvaller', category: 'financieel', title: 'Onverwachte kosten', text: 'Een factuur voor een fictieve levering valt hoger uit dan verwacht.', minLevel: 2, weight: 7, cooldownMin: 120, effects: {money: -35, message: {from: 'ome_henk', text: 'De leverancier heeft de prijzen wat opgeschroefd. Jammer.'}}},
  {id: 'fin_korting', category: 'financieel', title: 'Inkoopkorting', text: 'Je vaste leverancier geeft deze week korting op een pakket.', minLevel: 3, weight: 5, cooldownMin: 150, effects: {money: 25, message: {from: 'ome_henk', text: 'Speciaal voor jou: korting op het volgende pakket.'}}},
  {id: 'fin_huur', category: 'financieel', title: 'Huurverhoging aangekondigd', text: 'De beheerder van je bedrijfsruimte kondigt een huurverhoging aan.', minLevel: 4, weight: 4, cooldownMin: 220, condition: {minBusinesses: 1}, effects: {money: -60, satisfaction: -1, message: {from: 'mevrouw_dekker', text: 'Helaas, de huur gaat volgende maand iets omhoog.'}}},
  {id: 'fin_bonus', category: 'financieel', title: 'Onverwachte meevaller', text: 'Een oude klant betaalt een eerdere rekening alsnog netjes.', minLevel: 2, weight: 5, cooldownMin: 160, effects: {money: 30, repBusiness: 2, message: {from: 'nadia', text: 'Er is nog een bedrag binnengekomen van een oude klant.'}}},
  {id: 'fin_boete', category: 'financieel', title: 'Administratieve boete', text: 'Een fictieve administratieve controle levert een kleine boete op.', minLevel: 4, weight: 4, cooldownMin: 180, condition: {minSuspicion: 20}, effects: {money: -50, suspicion: 5, message: {from: 'mevrouw_dekker', text: 'Er lag een envelop met een boete op de mat.'}}},

  // Productie (5)
  {id: 'prod_storing', category: 'productie', title: 'Machine is defect', text: 'Een fictieve productiemachine is midden in een batch gestopt met een storingsmelding.', minLevel: 6, weight: 8, cooldownMin: 90, condition: {hasActiveProduction: true}, effects: {productionFault: true, message: {from: 'staff', text: 'De machine staat stil, er knippert een rood lampje.'}}},
  {id: 'prod_batch_mislukt', category: 'productie', title: 'Productiebatch mislukt', text: 'Een batch is mislukt door een verkeerde kalibratie.', minLevel: 6, weight: 6, cooldownMin: 120, condition: {hasActiveProduction: true}, effects: {productionFault: true, satisfaction: -2, message: {from: 'staff', text: 'Deze batch is niks geworden. We moeten opnieuw instellen.'}}},
  {id: 'prod_energie', category: 'productie', title: 'Energiepiek', text: 'Het fictieve energiesysteem meldt een piek; een machine pauzeert automatisch.', minLevel: 5, weight: 5, cooldownMin: 110, condition: {hasActiveProduction: true}, effects: {productionPause: true, message: {from: 'staff', text: 'De stroompiek heeft de machine op pauze gezet.'}}},
  {id: 'prod_kwaliteit', category: 'productie', title: 'Goede batch', text: 'Een productie loopt uitzonderlijk soepel; de kwaliteit valt hoog uit.', minLevel: 6, weight: 5, cooldownMin: 150, condition: {hasActiveProduction: true}, effects: {satisfaction: 2, repBusiness: 1, message: {from: 'staff', text: 'Deze batch loopt als een trein, netjes hoor.'}}},
  {id: 'prod_onderdelen', category: 'productie', title: 'Onderdeel versleten', text: 'Een fictieve machine vraagt om een nieuw onderdeel.', minLevel: 6, weight: 5, cooldownMin: 160, condition: {minBusinesses: 1}, effects: {money: -25, message: {from: 'staff', text: 'Volgens mij is er een onderdeel aan het einde van zijn leven.'}}},

  // Onderhoud (5)
  {id: 'onderhoud_onderhoud', category: 'onderhoud', title: 'Onderhoud nodig', text: 'De fictieve machines geven aan dat regulier onderhoud nodig is.', minLevel: 5, weight: 6, cooldownMin: 130, condition: {minBusinesses: 1}, effects: {money: -20, satisfaction: -1, message: {from: 'mevrouw_dekker', text: 'Het is weer tijd voor een onderhoudsbeurt.'}}},
  {id: 'onderhoud_riool', category: 'onderhoud', title: 'Lekkage in de berging', text: 'Een fictieve leiding lekt; de vloer moet worden gedweild.', minLevel: 3, weight: 5, cooldownMin: 150, condition: {minBusinesses: 1}, effects: {money: -18, message: {from: 'mevrouw_dekker', text: 'Er ligt water in de berging. Kun jij er even naar kijken?'}}},
  {id: 'onderhoud_alleen', category: 'onderhoud', title: 'Zelf onderhoud doen', text: 'Je kunt zelf een fictieve machine nazien om kosten te besparen.', minLevel: 4, weight: 5, cooldownMin: 140, condition: {minBusinesses: 1}, options: [
    {id: 'do', label: 'Zelf doen', effects: {satisfaction: 1, repReliability: 1, message: {from: 'mevrouw_dekker', text: 'Fijn dat je het zelf oppakt.'}}},
    {id: 'hire', label: 'Monteur laten komen', effects: {money: -35, satisfaction: 2, message: {from: 'mevrouw_dekker', text: 'De monteur is geweest, alles draait weer.'}}},
  ]},
  {id: 'onderhoud_lamp', category: 'onderhoud', title: 'Lampen stuk', text: 'De verlichting in een van je ruimtes valt uit.', minLevel: 3, weight: 4, cooldownMin: 120, condition: {minBusinesses: 1}, effects: {satisfaction: -1, message: {from: 'mevrouw_dekker', text: 'De lampen doen het niet meer. Even een nieuwe halen?'}}},
  {id: 'onderhoud_contract', category: 'onderhoud', title: 'Onderhoudscontract', text: 'Een fictieve monteur biedt een voordelig onderhoudscontract aan.', minLevel: 5, weight: 4, cooldownMin: 180, condition: {minBusinesses: 1}, effects: {money: -30, repBusiness: 1, message: {from: 'mevrouw_dekker', text: 'Ik heb een monteur gesproken, hij komt langs.'}}},

  // Rivaliteit (5)
  {id: 'rivaal_samenwerking', category: 'rivaliteit', title: 'Samenwerking aangeboden', text: 'Een rivaliserende groep biedt samenwerking aan.', minLevel: 5, weight: 5, cooldownMin: 200, condition: {minBusinesses: 1}, effects: {message: {from: 'nadia', text: 'Wij willen zaken met je doen. Schikt een gesprek?'}}, options: [
    {id: 'accept', label: 'Samenwerken', effects: {factionRelation: {kade_zeven: 12, noordkant: -4}, repBusiness: 2, message: {from: 'nadia', text: 'Mooi, we nemen contact op.'}}},
    {id: 'decline', label: 'Vriendelijk weigeren', effects: {factionRelation: {kade_zeven: -2}, satisfaction: 1, message: {from: 'nadia', text: 'Jammer, misschien later.'}}},
  ]},
  {id: 'rivaal_klant', category: 'rivaliteit', title: 'Klant verandert van voorkeur', text: 'Een concurrent probeert een vaste klant weg te lokken met een lagere prijs.', minLevel: 3, weight: 6, cooldownMin: 120, condition: {hasGoods: true}, effects: {satisfaction: -2, factionRelation: {noordkant: -2}, message: {from: 'joost', text: 'Mijn aanbod is beter dan dat van jou. Vraag het maar rond.'}}},
  {id: 'rivaal_medewerker', category: 'rivaliteit', title: 'Medewerker stapt over', text: 'Een rivaliserende groep probeert een van je medewerkers weg te lokken.', minLevel: 6, weight: 5, cooldownMin: 170, condition: {hasEmployees: true}, effects: {employeeMorale: -6, message: {from: 'staff', text: 'Ik heb een aanbod van de overkant gekregen. Wat doe jij?'}}},
  {id: 'rivaal_conflict', category: 'rivaliteit', title: 'Conflict op straat', text: 'Aanhangers van een rivaliserende groep zoeken ruzie bij een van je locaties.', minLevel: 5, weight: 5, cooldownMin: 150, condition: {minBusinesses: 1}, effects: {suspicion: 5, satisfaction: -2, factionRelation: {noordkant: -6}, message: {from: 'joost', text: 'Blijf van onze klanten af.'}}},
  {id: 'rivaal_onderhandelen', category: 'rivaliteit', title: 'Rivaal wil onderhandelen', text: 'Een rivaliserende groep wil de prijzen afstemmen.', minLevel: 6, weight: 4, cooldownMin: 210, condition: {minBusinesses: 1}, options: [
    {id: 'meet', label: 'Afspraak maken', effects: {factionRelation: {riviergrijs: 8}, repBusiness: 1, message: {from: 'frank', text: 'Mooi, dan spreken we gauw af.'}}},
    {id: 'ignore', label: 'Negeren', effects: {factionRelation: {riviergrijs: -5}, message: {from: 'frank', text: 'Je hoort nog van me.'}}},
  ]},

  // Politie (5)
  {id: 'politie_controle', category: 'politie', title: 'Politiecontrole in de buurt', text: 'Agenten houden een algemene controle in de buurt. Niemand is iets kwalijk te nemen.', minLevel: 2, weight: 5, cooldownMin: 150, effects: {suspicion: 3, message: {from: 'sanne', text: 'Er staan wat agenten in de buurt. Pas even op.'}}},
  {id: 'politie_klop', category: 'politie', title: 'Agent spreekt je aan', text: 'Een agent spreekt je vriendelijk aan over een anonieme melding.', minLevel: 4, weight: 4, cooldownMin: 180, condition: {minSuspicion: 25}, effects: {suspicion: 8, fine: true, message: {from: 'sanne', text: 'Ik hoorde dat ze vragen over je stelden.'}}},
  {id: 'politie_anoniem', category: 'politie', title: 'Anonieme melding', text: 'Een omstander heeft een anonieme melding gedaan over drukte bij een pand.', minLevel: 4, weight: 5, cooldownMin: 130, condition: {minSuspicion: 20}, effects: {suspicion: 6, notoriety: 1, message: {from: 'mevrouw_dekker', text: 'De politie belde over een melding. Ik hoop dat alles in orde is.'}}},
  {id: 'politie_vals', category: 'politie', title: 'Valse melding', text: 'De politie had een valse melding gekregen en trekt zich terug.', minLevel: 2, weight: 4, cooldownMin: 160, effects: {suspicion: -5, message: {from: 'sanne', text: 'Het bleek niks te zijn, ze zijn weer weg.'}}},
  {id: 'politie_observatie', category: 'politie', title: 'Observatie', text: 'Volgens een contact wordt een locatie een tijdje in de gaten gehouden.', minLevel: 5, weight: 3, cooldownMin: 220, condition: {minSuspicion: 40}, effects: {suspicion: 10, message: {from: 'ome_henk', text: 'Er staat een auto die er niet hoort. Blijf even uit de buurt.'}}},

  // Onverwachte opdrachten (5)
  {id: 'opdracht_spoed', category: 'opdrachten', title: 'Spoedklus', text: 'Een contact heeft dringend iemand nodig voor een fictieve bezorging.', minLevel: 2, weight: 5, cooldownMin: 130, effects: {xp: 5, message: {from: 'sanne', text: 'Heb je even? Ik heb een spoedklusje voor je.'}}},
  {id: 'opdracht_terugkeer', category: 'opdrachten', title: 'Oude bekende komt terug', text: 'Iemand die eerder uit beeld verdween, laat weer van zich horen.', minLevel: 3, weight: 4, cooldownMin: 200, effects: {message: {from: 'ome_henk', text: 'Je hoort nog van me, we spreken elkaar snel.'}}},
  {id: 'opdracht_afgezegd', category: 'opdrachten', title: 'Belangrijke afspraak afgezegd', text: 'Een belangrijke afspraak gaat op het laatste moment niet door.', minLevel: 2, weight: 5, cooldownMin: 120, effects: {satisfaction: -2, message: {from: 'sanne', text: 'Die afspraak van straks gaat niet door, sorry.'}}},
  {id: 'opdracht_test', category: 'opdrachten', title: 'Testopdracht', text: 'Een contact wil zien of je betrouwbaar bent met een kleine testopdracht.', minLevel: 2, weight: 4, cooldownMin: 140, effects: {xp: 4, repReliability: 2, message: {from: 'youssef', text: 'Laat even zien dat je afspraken nakomt, dan vertrouw ik je meer.'}}},
  {id: 'opdracht_groot', category: 'opdrachten', title: 'Grote kans', text: 'Er dient zich een grotere klus aan waar veel bij komt kijken.', minLevel: 5, weight: 3, cooldownMin: 240, condition: {minBusinesses: 1}, effects: {xp: 8, message: {from: 'sanne', text: 'Dit is groter dan anders. Ik vertel je er straks meer over.'}}},

  // Familieverhalen (5)
  {id: 'familie_bezoek', category: 'familie', title: 'Familie op bezoek', text: 'Een nichtje komt onverwacht langs en vraagt hoe het met je gaat.', minLevel: 1, weight: 4, cooldownMin: 200, effects: {satisfaction: 2, message: {from: 'sanne', text: 'Mijn nichtje vroeg naar je. Ze maakt zich een beetje zorgen.'}}},
  {id: 'familie_geld', category: 'familie', title: 'Familie vraagt om hulp', text: 'Een familielid zit krap bij kas en vraagt om een lening.', minLevel: 2, weight: 4, cooldownMin: 180, options: [
    {id: 'help', label: 'Helpen', effects: {money: -40, satisfaction: 3, repReliability: 1, message: {from: 'sanne', text: 'Dank je wel, dat had ik niet verwacht.'}}},
    {id: 'no', label: 'Niet helpen', effects: {satisfaction: -2, message: {from: 'sanne', text: 'Ik snap het. Laat maar.'}}},
  ]},
  {id: 'familie_trots', category: 'familie', title: 'Trots op je', text: 'Een ouder familielid hoort over je kleine successen en is trots.', minLevel: 3, weight: 4, cooldownMin: 220, effects: {satisfaction: 3, repStreet: 1, message: {from: 'sanne', text: 'Ze zeiden dat je het goed doet. Ik ben trots op je.'}}},
  {id: 'familie_zorgen', category: 'familie', title: 'Zorgen thuis', text: 'Thuis zijn er zorgen over je werk en je veiligheid.', minLevel: 3, weight: 4, cooldownMin: 200, effects: {satisfaction: -2, message: {from: 'sanne', text: 'We maken ons een beetje zorgen over je. Belt je dat?'}}},
  {id: 'familie_verrassing', category: 'familie', title: 'Cadeautje', text: 'Je krijgt een klein cadeautje van iemand die je dierbaar is.', minLevel: 2, weight: 3, cooldownMin: 240, effects: {satisfaction: 4, message: {from: 'sanne', text: 'Er lag iets voor je klaar. Een kleinigheidje.'}}},

  // Persoonlijke conflicten (5)
  {id: 'persoon_beledig', category: 'persoonlijk', title: 'Belediging op straat', text: 'Iemand voelt zich beledigd door een opmerking van jou.', minLevel: 2, weight: 5, cooldownMin: 110, effects: {satisfaction: -2, suspicion: 3, message: {from: 'bram', text: 'Ik pik zulke praatjes niet. Denk aan je woorden.'}}},
  {id: 'persoon_ruzie', category: 'persoonlijk', title: 'Ruzie met kennis', text: 'Een bekende is boos over een niet nagekomen afspraak.', minLevel: 3, weight: 5, cooldownMin: 130, effects: {satisfaction: -3, repReliability: -2, message: {from: 'dennis', text: 'Je hebt me laten zitten. Dat pik ik niet.'}}},
  {id: 'persoon_verzoening', category: 'persoonlijk', title: 'Verzoening', text: 'Een eerder conflict wordt bijgelegd na een goed gesprek.', minLevel: 3, weight: 4, cooldownMin: 160, effects: {satisfaction: 3, repStreet: 2, message: {from: 'youssef', text: 'Zand erover, we zijn goeie mensen.'}}},
  {id: 'persoon_stress', category: 'persoonlijk', title: 'Stress slaat toe', text: 'Het vele werk begint je op te breken.', minLevel: 4, weight: 4, cooldownMin: 150, condition: {minBusinesses: 1}, effects: {satisfaction: -2, message: {from: 'sanne', text: 'Je ziet bleek. Doe eens even rustig aan.'}}},
  {id: 'persoon_goed_gevoel', category: 'persoonlijk', title: 'Goed gevoel', text: 'Je voelt je sterk vandaag; alles loopt op wieltjes.', minLevel: 2, weight: 4, cooldownMin: 170, effects: {satisfaction: 2, repBusiness: 1, message: {from: 'sanne', text: 'Je klinkt goed vandaag. Zo hou ik ervan.'}}},

  // Nieuwe contacten (5)
  {id: 'contact_nieuw', category: 'contacten', title: 'Nieuw contact', text: 'Iemand heeft je nummer gekregen en stelt zich voor.', minLevel: 2, weight: 5, cooldownMin: 120, effects: {message: {from: 'nadia', text: 'Hoi, ik ben Nadia. Sanne zei dat ik jou moest bellen.'}}},
  {id: 'contact_onbetrouwbaar', category: 'contacten', title: 'NPC blijkt onbetrouwbaar', text: 'Een contact blijkt afspraken niet na te komen.', minLevel: 4, weight: 4, cooldownMin: 170, effects: {satisfaction: -2, repReliability: -1, message: {from: 'frank', text: 'Ik heb me misschien iets te makkelijk uitgelaten.'}}},
  {id: 'contact_netwerk', category: 'contacten', title: 'Netwerk uitgebreid', text: 'Een contact introduceert je bij iemand anders.', minLevel: 4, weight: 4, cooldownMin: 180, effects: {repBusiness: 2, message: {from: 'youssef', text: 'Ik heb iemand naar je doorgestuurd. Wees aardig.'}}},
  {id: 'contact_terug', category: 'contacten', title: 'Contact meldt zich weer', text: 'Een oud contact stuurt een bericht om bij te praten.', minLevel: 2, weight: 5, cooldownMin: 140, effects: {message: {from: 'nadia', text: 'Ey, lang niet gesproken. Alles goed met je?'}}},
  {id: 'contact_waarschuwing', category: 'contacten', title: 'Waarschuwing van contact', text: 'Een contact waarschuwt je voor iemand die over je praat.', minLevel: 4, weight: 4, cooldownMin: 160, effects: {suspicion: 4, message: {from: 'ome_henk', text: 'Wees even voorzichtig, er wordt over je gepraat.'}}},

  // Zakelijke kansen (5)
  {id: 'kans_bedrijfsruimte', category: 'zakelijk', title: 'Bedrijfsruimte beschikbaar', text: 'Een fictieve bedrijfsruimte komt vrij tegen een aantrekkelijke prijs.', minLevel: 3, weight: 5, cooldownMin: 160, effects: {message: {from: 'mevrouw_dekker', text: 'Er komt een ruimte vrij. Misschien iets voor jou?'}, offerBusiness: true}},
  {id: 'kans_klant_groep', category: 'zakelijk', title: 'Nieuwe klantengroep', text: 'Een groep nieuwe klanten heeft belangstelling voor je aanbod.', minLevel: 3, weight: 5, cooldownMin: 140, effects: {satisfaction: 3, message: {from: 'bram', text: 'Ik ken mensen die wel bij jou willen kopen.'}}},
  {id: 'kans_korting', category: 'zakelijk', title: 'Inkoopkans', text: 'Een leverancier heeft een tijdelijke actie op fictieve grondstoffen.', minLevel: 4, weight: 4, cooldownMin: 150, effects: {money: 20, message: {from: 'ome_henk', text: 'De pakketten zijn deze week voordeliger.'}}},
  {id: 'kans_uitbreiding', category: 'zakelijk', title: 'Uitbreidingskans', text: 'Een aannemer ziet mogelijkheden om je bedrijfsruimte uit te breiden.', minLevel: 5, weight: 4, cooldownMin: 190, condition: {minBusinesses: 1}, effects: {xp: 4, message: {from: 'mevrouw_dekker', text: 'Je kunt hier best wat bijbouwen, denk ik.'}}},
  {id: 'kans_investering', category: 'zakelijk', title: 'Investeringsvoorstel', text: 'Een contact stelt voor om samen in een fictieve machine te investeren.', minLevel: 6, weight: 3, cooldownMin: 220, condition: {minBusinesses: 1}, options: [
    {id: 'invest', label: 'Investeren', effects: {money: -80, repBusiness: 2, xp: 5, message: {from: 'youssef', text: 'Mooi, dan regelen we de machine samen.'}}},
    {id: 'skip', label: 'Niet doen', effects: {message: {from: 'youssef', text: 'Geen probleem, misschien een andere keer.'}}},
  ]},

  // Vastgoedproblemen (4)
  {id: 'vastgoed_huur', category: 'vastgoed', title: 'Huur wordt verhoogd', text: 'De beheerder kondigt een huurverhoging aan voor je bedrijfsruimte.', minLevel: 4, weight: 5, cooldownMin: 200, condition: {minBusinesses: 1}, effects: {money: -35, satisfaction: -1, message: {from: 'mevrouw_dekker', text: 'De huur gaat helaas omhoog. Het is niet anders.'}}},
  {id: 'vastgoed_onderhoud', category: 'vastgoed', title: 'Vastgoedonderhoud', text: 'Er moet dringend iets aan het pand gebeuren.', minLevel: 3, weight: 4, cooldownMin: 150, condition: {minBusinesses: 1}, effects: {money: -25, message: {from: 'mevrouw_dekker', text: 'Er moet echt iets aan het pand gebeuren.'}}},
  {id: 'vastgoed_aanbod', category: 'vastgoed', title: 'Pand komt vrij', text: 'Een groter fictief pand komt vrij en de eigenaar zoekt een koper.', minLevel: 5, weight: 3, cooldownMin: 240, condition: {minBusinesses: 1}, effects: {offerBusiness: true, message: {from: 'mevrouw_dekker', text: 'Er komt een mooi pand vrij. Zal ik informeren?'}}},
  {id: 'vastgoed_controle', category: 'vastgoed', title: 'Controle van de verhuurder', text: 'De verhuurder wil de ruimte komen bekijken.', minLevel: 3, weight: 4, cooldownMin: 170, condition: {minBusinesses: 1, maxSuspicion: 55}, effects: {suspicion: 3, message: {from: 'mevrouw_dekker', text: 'Ik kom morgen even langs om de ruimte te bekijken.'}}},
];

export const EVENT_BY_ID = new Map(EVENTS.map(e => [e.id, e]));
export const EVENT_CATEGORIES = [...new Set(EVENTS.map(e => e.category))];
export const EVENT_COUNT = EVENTS.length;
