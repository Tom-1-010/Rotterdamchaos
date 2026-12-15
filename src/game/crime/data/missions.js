/* 30 verhaalmisies over 10 hoofdstukken. Iedere missie heeft introductie,
   opdrachtgever, Nederlandse dialogen, startvoorwaarden, meerdere doelstellingen,
   beloning, tijdslimiet, faalvoorwaarden, uitkomsten en reputatiegevolgen. */

const M = (o) => ({
  timeLimitMin: 0, failConditions: ['timer'], choices: null, outcomeNote: '', ...o,
});

export const MISSIONS = [
  // Hoofdstuk 1 – Een nieuwe kennis
  M({
    id: 'ch1_m1', chapter: 1, order: 1, title: 'Een nieuwe kennis', giver: 'sanne',
    intro: 'Sanne staat bij de Erasmusbrug en wil je leren kennen. Ze heeft een klein beginnetje voor je.',
    dialogues: {
      start: 'Ey, jij bent nieuw hier zeker? Ik ben Sanne. Loop even mee, dan leg ik het uit.',
      objective: 'Laat zien dat je kunt luisteren en afspraken nakomt.',
      success: 'Netjes. Je eerste stap in Rotterdam is gezet.',
      fail: 'Zo wordt het niks, maat. Kom terug als je er klaar voor bent.',
    },
    requires: {}, objectives: [
      {id: 'talk', type: 'talk', contact: 'sanne', label: 'Spreek Sanne aan'},
      {id: 'sell', type: 'sell', product: 'green', qty: 1, label: 'Verkoop 1× Green'},
    ],
    reward: {money: 40, xp: 35, rep: 5}, reputation: {street: 3, reliability: 2},
    outcomes: {default: 'Je bent aangenomen als nieuwkomer.', alternate: 'Sanne houdt je in de gaten.'},
    next: 'ch1_m2',
  }),
  M({
    id: 'ch1_m2', chapter: 1, order: 2, title: 'Eerste voorraad', giver: 'ome_henk',
    intro: 'Ome Henk heeft een startpakket voor je klaarstaan bij de garage aan de Kop van Zuid.',
    dialogues: {
      start: 'Kom binnen, jongen. Sanne zei al dat je kwam. Hier, een beginnetje.',
      objective: 'Haal het pakket op bij de garage en verkoop twee eenheden Green.',
      success: 'Kijk, dat noem ik handel. Kom later maar eens terug.',
      fail: 'Je laat me wachten. Dat doe je één keer, geen tweede.',
    },
    requires: {completed: ['ch1_m1']}, objectives: [
      {id: 'talk', type: 'talk', contact: 'ome_henk', label: 'Haal je startpakket op bij Ome Henk'},
      {id: 'sell', type: 'sell', product: 'green', qty: 2, label: 'Verkoop 2× Green'},
    ],
    reward: {money: 60, xp: 40, rep: 6}, reputation: {street: 3, business: 2},
    outcomes: {default: 'Je eerste voorraad is binnen.', alternate: 'Ome Henk vertrouwt je een beetje.'},
    next: 'ch1_m3',
  }),
  M({
    id: 'ch1_m3', chapter: 1, order: 3, title: 'Op tijd op de afspraak', giver: 'sanne',
    intro: 'Sanne wil dat je laat zien dat je op tijd bent en met een klant kunt praten.',
    dialogues: {
      start: 'Er staat een klant te wachten bij Hotel New York. Ga erheen en houd het gezellig.',
      objective: 'Ga naar Hotel New York en sluit nog een verkoop af.',
      success: 'Mooi, je begint het te snappen. De volgende stap is groter.',
      fail: 'Je was er niet op tijd. In deze stad telt elke minuut.',
    },
    requires: {completed: ['ch1_m2']}, timeLimitMin: 360, objectives: [
      {id: 'go', type: 'goTo', anchor: 'hny', radius: 12, label: 'Ga naar Hotel New York'},
      {id: 'sell', type: 'sell', qty: 1, label: 'Sluit een verkoop af'},
    ],
    reward: {money: 80, xp: 45, rep: 7}, reputation: {street: 2, business: 3},
    outcomes: {default: 'Hoofdstuk 1 afgerond.', alternate: 'Sanne vertelt anderen over je.'},
    next: 'ch2_m1',
  }),

  // Hoofdstuk 2 – De eerste inkomsten
  M({
    id: 'ch2_m1', chapter: 2, order: 1, title: 'Groeiende vraag', giver: 'sanne',
    intro: 'Er is vraag naar Purple. Sanne regelt een eerste klant als jij zorgt voor aanvoer.',
    dialogues: {
      start: 'Purple doet het goed. Verkoop er twee en je mag je eerste winst tellen.',
      objective: 'Verkoop 2 eenheden Purple en verdien €50 aan omzet.',
      success: 'Zo bouw je wat op, rustig maar zeker.',
      fail: 'Te langzaam. De vraag is weggezakt.',
    },
    requires: {completed: ['ch1_m3'], level: 2}, objectives: [
      {id: 'sell', type: 'sell', product: 'purple', qty: 2, label: 'Verkoop 2× Purple'},
      {id: 'earn', type: 'earn', amount: 50, label: 'Verdien €50 aan omzet'},
    ],
    reward: {money: 110, xp: 55, rep: 8}, reputation: {street: 3, business: 3},
    outcomes: {default: 'Je inkomsten zijn structureel.', alternate: 'Klanten kennen je naam.'},
    next: 'ch2_m2',
  }),
  M({
    id: 'ch2_m2', chapter: 2, order: 2, title: 'Investeren in voorraad', giver: 'ome_henk',
    intro: 'Ome Henk leert je dat je moet investeren voordat je kunt verdienen.',
    dialogues: {
      start: 'Koop een basispakket bij me en zet je eerste echte voorraad neer.',
      objective: 'Koop een basispakket en verkoop drie eenheden.',
      success: 'Zie je wel, investeren loont.',
      fail: 'Zonder voorraad geen omzet. Kom terug als je het weer probeert.',
    },
    requires: {completed: ['ch2_m1']}, objectives: [
      {id: 'supplies', type: 'wholesale', label: 'Koop een basispakket bij de leverancier (Voorraad)'},
      {id: 'sell', type: 'sell', qty: 3, label: 'Verkoop 3 eenheden'},
    ],
    reward: {money: 130, xp: 60, rep: 8}, reputation: {business: 4, reliability: 2},
    outcomes: {default: 'Je leert investeren.', alternate: 'Ome Henk geeft je tips.'},
    next: 'ch2_m3',
  }),
  M({
    id: 'ch2_m3', chapter: 2, order: 3, title: 'Eerste winst', giver: 'sanne',
    intro: 'Laat je winst zien: Sanne wil dat je een duidelijke omzet draait.',
    dialogues: {
      start: 'Laat me zien dat je meer binnenhaalt dan je uitgeeft. Verdien €100 en verkoop vier stuks.',
      objective: 'Verdien €100 aan omzet en verkoop vier eenheden.',
      success: 'Kijk aan, een echte verkoper. Op naar de volgende uitdaging.',
      fail: 'De cijfers liegen niet, vriend. Probeer het opnieuw.',
    },
    requires: {completed: ['ch2_m2']}, objectives: [
      {id: 'earn', type: 'earn', amount: 100, label: 'Verdien €100 aan omzet'},
      {id: 'sell', type: 'sell', qty: 4, label: 'Verkoop 4 eenheden'},
    ],
    reward: {money: 160, xp: 65, rep: 9}, reputation: {street: 3, business: 4},
    outcomes: {default: 'Hoofdstuk 2 afgerond: je eerste inkomsten staan.', alternate: 'Sanne noemt je een blijvertje.'},
    next: 'ch3_m1',
  }),

  // Hoofdstuk 3 – Problemen op straat
  M({
    id: 'ch3_m1', chapter: 3, order: 1, title: 'Onrust op de kade', giver: 'sanne',
    intro: 'Een klant is boos geworden over een misgelopen deal. Sanne vraagt je het rustig op te lossen.',
    dialogues: {
      start: 'Er is gedoe met een klant. Praat rustig, bied excuses aan als het moet. Geen ruzie.',
      objective: 'Los een conflict op en verkoop daarna twee eenheden Crystal Blue.',
      success: 'Goed opgelost. Je hoofd koel houden is goud waard.',
      fail: 'Het liep uit de hand. Probeer het nog eens rustig.',
    },
    requires: {completed: ['ch2_m3'], level: 3}, objectives: [
      {id: 'conflict', type: 'conflict', label: 'Los een conflict met een klant op (bied excuses aan)'},
      {id: 'sell', type: 'sell', product: 'crystal_blue', qty: 2, label: 'Verkoop 2× Crystal Blue'},
    ],
    reward: {money: 140, xp: 70, rep: 9}, reputation: {street: 2, reliability: 3},
    outcomes: {default: 'De rust keert terug op de kade.', alternate: 'De klant vertelt dat je eerlijk bent.'},
    next: 'ch3_m2',
  }),
  M({
    id: 'ch3_m2', chapter: 3, order: 2, title: 'Concurrentie op de hoek', giver: 'nadia',
    intro: 'Nadia wijst je op Noordkant dat klanten wegkaapt. Laat zien dat je kwaliteit levert.',
    dialogues: {
      start: 'Noordkant probeert je klanten af te pakken. Verkoop wat extra\'s en laat je niet kennen.',
      objective: 'Verkoop drie eenheden en verdien €150 aan omzet.',
      success: 'Ze weten nu dat je geen makkelijke prooi bent.',
      fail: 'Noordkant lacht in zijn vuistje. Nog een poging.',
    },
    requires: {completed: ['ch3_m1']}, objectives: [
      {id: 'sell', type: 'sell', qty: 3, label: 'Verkoop 3 eenheden'},
      {id: 'earn', type: 'earn', amount: 150, label: 'Verdien €150 aan omzet'},
    ],
    reward: {money: 170, xp: 75, rep: 8}, reputation: {street: 4, business: 2},
    outcomes: {default: 'Je positie op de markt groeit.', alternate: 'Nadia stuurt je vaker klanten.'},
    next: 'ch3_m3',
  }),
  M({
    id: 'ch3_m3', chapter: 3, order: 3, title: 'Nieuwe contacten', giver: 'sanne',
    intro: 'Sanne introduceert je aan een grotere klant bij de Euromast.',
    dialogues: {
      start: 'Ga naar de Euromast en maak kennis. Daarna wil ik nog één verkoop zien.',
      objective: 'Ga naar de Euromast en verkoop een eenheid.',
      success: 'Je hebt een nieuw netwerk opgebouwd. Klaar voor een eigen plek.',
      fail: 'De klant heeft lang genoeg gewacht.',
    },
    requires: {completed: ['ch3_m2']}, timeLimitMin: 420, objectives: [
      {id: 'go', type: 'goTo', anchor: 'euromast', radius: 12, label: 'Ga naar de Euromast'},
      {id: 'sell', type: 'sell', qty: 1, label: 'Sluit een verkoop af'},
    ],
    reward: {money: 190, xp: 80, rep: 10}, reputation: {street: 4, business: 4},
    outcomes: {default: 'Hoofdstuk 3 afgerond: je bent bekend op straat.', alternate: 'Een nieuw netwerk gaat voor je open.'},
    next: 'ch4_m1',
  }),

  // Hoofdstuk 4 – Een eigen bedrijf
  M({
    id: 'ch4_m1', chapter: 4, order: 1, title: 'Een eigen plek', giver: 'mevrouw_dekker',
    intro: 'Mevrouw Dekker beheert fictieve bedrijfsruimtes. Een garagebox of berging is eindelijk binnen bereik.',
    dialogues: {
      start: 'Je bent klaar voor een eigen ruimte. Koop een garagebox of berging en ga er eens kijken.',
      objective: 'Koop een bedrijfsruimte.',
      success: 'Van harte, je hebt een eigen sleutel. Zorg er goed voor.',
      fail: 'Nog niet genoeg gespaard. Verkoop eerst wat meer.',
    },
    requires: {completed: ['ch3_m3'], level: 3}, objectives: [
      {id: 'business', type: 'buyBusiness', label: 'Koop een eigen bedrijfsruimte'},
    ],
    reward: {money: 150, xp: 90, rep: 10}, reputation: {business: 5, reliability: 2},
    outcomes: {default: 'Je hebt een eigen bedrijfsruimte.', alternate: 'Je hebt een eerste vaste stek.'},
    next: 'ch4_m2',
  }),
  M({
    id: 'ch4_m2', chapter: 4, order: 2, title: 'Eerste productie', giver: 'ome_henk',
    intro: 'Ome Henk laat je zien hoe een fictieve productiemachine werkt in je eigen ruimte.',
    dialogues: {
      start: 'Start een batch in je eigen ruimte en haal de productie op als hij klaar is.',
      objective: 'Start een fictieve productie en verzamel het resultaat.',
      success: 'Netjes, je eerste eigen batch staat in je handen.',
      fail: 'Productie mislukt of niet opgehaald. Kijk naar je voorraad en machine.',
    },
    requires: {completed: ['ch4_m1']}, objectives: [
      {id: 'produce', type: 'produce', qty: 1, label: 'Start een productiebatch'},
      {id: 'collect', type: 'collect', qty: 1, label: 'Verzamel een geproduceerde eenheid'},
    ],
    reward: {money: 180, xp: 95, rep: 10}, reputation: {business: 5, reliability: 3},
    outcomes: {default: 'Je beheerst het fictieve productieproces.', alternate: 'Je machine draait naar behoren.'},
    next: 'ch4_m3',
  }),
  M({
    id: 'ch4_m3', chapter: 4, order: 3, title: 'Opslag en voorraad', giver: 'sanne',
    intro: 'Met een eigen ruimte kun je voorraad opslaan en groter inkopen.',
    dialogues: {
      start: 'Vul je opslag aan en verkoop drie eenheden uit eigen voorraad.',
      objective: 'Koop een pakket en verkoop drie eenheden.',
      success: 'Je bedrijf staat. Nu kun je verder bouwen.',
      fail: 'Je voorraad raakte op. Zorg dat je op tijd bijvult.',
    },
    requires: {completed: ['ch4_m2']}, objectives: [
      {id: 'supplies', type: 'buySupplies', label: 'Koop een pakket'},
      {id: 'sell', type: 'sell', qty: 3, label: 'Verkoop 3 eenheden'},
    ],
    reward: {money: 220, xp: 100, rep: 11}, reputation: {business: 5, street: 2},
    outcomes: {default: 'Hoofdstuk 4 afgerond: je runt een eigen bedrijf.', alternate: 'Je voorraadbeheer is op orde.'},
    next: 'ch5_m1',
  }),

  // Hoofdstuk 5 – Vertrouwen
  M({
    id: 'ch5_m1', chapter: 5, order: 1, title: 'Eerste medewerker', giver: 'marieke',
    intro: 'Marieke helpt bij het aannemen van personeel. Een extra paar handen maakt je bedrijf sterker.',
    dialogues: {
      start: 'Neem een medewerker aan en laat zien dat je kunt delegeren.',
      objective: 'Neem een medewerker aan.',
      success: 'Mooi, nu ben je niet meer alleen. Behandel ze goed.',
      fail: 'Geen geschikte medewerker aangenomen.',
    },
    requires: {completed: ['ch4_m3'], level: 5}, objectives: [
      {id: 'hire', type: 'hire', count: 1, label: 'Neem een medewerker aan'},
    ],
    reward: {money: 240, xp: 110, rep: 12}, reputation: {business: 5, reliability: 2},
    outcomes: {default: 'Je eerste medewerker is aan boord.', alternate: 'Je team groeit.'},
    next: 'ch5_m2',
  }),
  M({
    id: 'ch5_m2', chapter: 5, order: 2, title: 'Afspraak is afspraak', giver: 'youssef',
    intro: 'Youssef van De Lantaarn test of je betrouwbaar bent met een reeks duidelijke afspraken.',
    dialogues: {
      start: 'Laat zien dat je afspraken nakomt: verkoop drie stuks en verdien €200.',
      objective: 'Verkoop drie eenheden en verdien €200 aan omzet.',
      success: 'Je houdt woord. Dat is in deze wereld meer waard dan geld.',
      fail: 'Je afspraken zijn niet nagekomen.',
    },
    requires: {completed: ['ch5_m1']}, objectives: [
      {id: 'sell', type: 'sell', qty: 3, label: 'Verkoop 3 eenheden'},
      {id: 'earn', type: 'earn', amount: 200, label: 'Verdien €200 aan omzet'},
    ],
    reward: {money: 260, xp: 115, rep: 12}, reputation: {reliability: 5, business: 4},
    outcomes: {default: 'Youssef vertrouwt je.', alternate: 'De Lantaarn staat positief tegenover je.'},
    next: 'ch5_m3',
  }),
  M({
    id: 'ch5_m3', chapter: 5, order: 3, title: 'Verbeter je zaak', giver: 'marieke',
    intro: 'Marieke adviseert een upgrade om je bedrijf efficiënter te maken.',
    dialogues: {
      start: 'Investeer in je zaak met een upgrade en verkoop daarna nog drie eenheden.',
      objective: 'Koop een upgrade en verkoop drie eenheden.',
      success: 'Zo investeer je in de toekomst. Netjes gedaan.',
      fail: 'Zonder verbetering blijft het bij hetzelfde.',
    },
    requires: {completed: ['ch5_m2']}, objectives: [
      {id: 'upgrade', type: 'upgrade', label: 'Koop een upgrade voor een bedrijfsruimte'},
      {id: 'sell', type: 'sell', qty: 3, label: 'Verkoop 3 eenheden'},
    ],
    reward: {money: 300, xp: 125, rep: 12}, reputation: {business: 5, reliability: 2},
    outcomes: {default: 'Hoofdstuk 5 afgerond: vertrouwen gewonnen.', alternate: 'Je zaak draait professioneler.'},
    next: 'ch6_m1',
  }),

  // Hoofdstuk 6 – Concurrentie
  M({
    id: 'ch6_m1', chapter: 6, order: 1, title: 'Neon op de markt', giver: 'sanne',
    intro: 'Neon is in trek. Concurrenten kijken mee, dus lever kwaliteit.',
    dialogues: {
      start: 'Doe een Neon-batch en verkoop twee eenheden Neon.',
      objective: 'Produceer Neon en verkoop twee eenheden.',
      success: 'Je loopt voorop in het nieuwe aanbod.',
      fail: 'De concurrentie was je voor.',
    },
    requires: {completed: ['ch5_m3'], level: 4}, objectives: [
      {id: 'produce', type: 'produce', product: 'neon', qty: 1, label: 'Produceer Neon'},
      {id: 'sell', type: 'sell', product: 'neon', qty: 2, label: 'Verkoop 2× Neon'},
    ],
    reward: {money: 340, xp: 135, rep: 13}, reputation: {street: 4, business: 4},
    outcomes: {default: 'Neon is een succes.', alternate: 'Je productenaanbod groeit.'},
    next: 'ch6_m2',
  }),
  M({
    id: 'ch6_m2', chapter: 6, order: 2, title: 'Rivaal onder druk', giver: 'joost',
    intro: 'Joost van Noordkant daagt je uit. Laat je niet uit de tent lokken.',
    dialogues: {
      start: 'Joost vindt je een bedreiging. Los het zonder escalatie op en verkoop drie eenheden.',
      objective: 'Los een conflict op en verkoop drie eenheden.',
      success: 'Joost trekt zich terug. Je hebt je staande gehouden.',
      fail: 'Het conflict liep uit de hand.',
    },
    requires: {completed: ['ch6_m1']}, objectives: [
      {id: 'conflict', type: 'conflict', label: 'Los een conflict met een rivaal op (bied excuses aan)'},
      {id: 'sell', type: 'sell', qty: 3, label: 'Verkoop 3 eenheden'},
    ],
    reward: {money: 380, xp: 140, rep: 14}, reputation: {street: 5, business: 3},
    outcomes: {default: 'Je positie tegenover Noordkant is sterker.', alternate: 'Joost respecteert je een klein beetje.'},
    next: 'ch6_m3',
  }),
  M({
    id: 'ch6_m3', chapter: 6, order: 3, title: 'Groter netwerk', giver: 'nadia',
    intro: 'Nadia wil je voorstellen aan meer klanten als je laat zien dat je kunt leveren.',
    dialogues: {
      start: 'Verdien €350 aan omzet en verkoop vier eenheden.',
      objective: 'Verdien €350 aan omzet en verkoop vier eenheden.',
      success: 'Het netwerk is rond. Iedereen kent je nu.',
      fail: 'De omzet bleef achter.',
    },
    requires: {completed: ['ch6_m2']}, objectives: [
      {id: 'earn', type: 'earn', amount: 350, label: 'Verdien €350 aan omzet'},
      {id: 'sell', type: 'sell', qty: 4, label: 'Verkoop 4 eenheden'},
    ],
    reward: {money: 420, xp: 150, rep: 14}, reputation: {business: 5, street: 4},
    outcomes: {default: 'Hoofdstuk 6 afgerond: je bent een serieuze concurrent.', alternate: 'Kade Zeven werkt graag met je.'},
    next: 'ch7_m1',
  }),

  // Hoofdstuk 7 – Onder druk
  M({
    id: 'ch7_m1', chapter: 7, order: 1, title: 'Politie aan de deur', giver: 'sanne',
    intro: 'De politie houdt je in de gaten. Houd het hoofd koel en zorg dat je zaak blijft draaien.',
    dialogues: {
      start: 'Er is een politiegebeurtenis geweest. Laat zien dat je onder druk kunt doorwerken.',
      objective: 'Doorsta een politiegebeurtenis en verkoop drie eenheden.',
      success: 'Je bent niet onder de indruk. Goed gedaan.',
      fail: 'De druk werd je te veel.',
    },
    requires: {completed: ['ch6_m3'], level: 5}, objectives: [
      {id: 'police', type: 'police', label: 'Doorsta een politiegebeurtenis'},
      {id: 'sell', type: 'sell', qty: 3, label: 'Verkoop 3 eenheden'},
    ],
    reward: {money: 460, xp: 160, rep: 14}, reputation: {reliability: 4, street: 2},
    outcomes: {default: 'Je bent bestand tegen druk.', alternate: 'De politie heeft niets op je.'}, 
    next: 'ch7_m2',
  }),
  M({
    id: 'ch7_m2', chapter: 7, order: 2, title: 'Stille getuigen', giver: 'ome_henk',
    intro: 'Ome Henk leert je omgaan met omstanders en geruchten.',
    dialogues: {
      start: 'Verkoop een White Star-batch en houd je reputatie op peil.',
      objective: 'Produceer en verkoop White Star.',
      success: 'Stil en netjes. Zo hoort het.',
      fail: 'Te veel ophef. Rustiger aan.',
    },
    requires: {completed: ['ch7_m1'], level: 5}, objectives: [
      {id: 'produce', type: 'produce', product: 'white_star', qty: 1, label: 'Produceer White Star'},
      {id: 'sell', type: 'sell', product: 'white_star', qty: 1, label: 'Verkoop White Star'},
    ],
    reward: {money: 520, xp: 170, rep: 15}, reputation: {business: 4, street: 3},
    outcomes: {default: 'Je werkt onder de radar.', alternate: 'Ome Henk knikt goedkeurend.'},
    next: 'ch7_m3',
  }),
  M({
    id: 'ch7_m3', chapter: 7, order: 3, title: 'Tweede locatie', giver: 'mevrouw_dekker',
    intro: 'Om de druk te spreiden heb je een tweede bedrijfsruimte nodig.',
    dialogues: {
      start: 'Koop een tweede bedrijfsruimte en draai een productie.',
      objective: 'Koop een tweede bedrijfsruimte en start een productie.',
      success: 'Spreiding van risico, goed gedacht.',
      fail: 'Je bleef op één plek hangen.',
    },
    requires: {completed: ['ch7_m2'], level: 6}, objectives: [
      {id: 'business', type: 'buyBusiness', count: 2, label: 'Beheer 2 bedrijfsruimtes'},
      {id: 'produce', type: 'produce', qty: 1, label: 'Start een productie'},
    ],
    reward: {money: 580, xp: 180, rep: 16}, reputation: {business: 5, reliability: 2},
    outcomes: {default: 'Hoofdstuk 7 afgerond: je bent onder druk sterker geworden.', alternate: 'Je hebt je risico gespreid.'},
    next: 'ch8_m1',
  }),

  // Hoofdstuk 8 – Een moeilijke keuze
  M({
    id: 'ch8_m1', chapter: 8, order: 1, title: 'Rode diamant', giver: 'sanne',
    intro: 'Red Diamond is veel geld waard, maar trekt ook aandacht van rivalen en politie.',
    dialogues: {
      start: 'Produceer Red Diamond en verkoop er een. Denk goed na over je keuzes.',
      objective: 'Produceer en verkoop Red Diamond.',
      success: 'Je durft risico te nemen. Onthoud dat keuzes gevolgen hebben.',
      fail: 'Het risico was te groot of de batch mislukte.',
    },
    requires: {completed: ['ch7_m3'], level: 6}, objectives: [
      {id: 'produce', type: 'produce', product: 'red_diamond', qty: 1, label: 'Produceer Red Diamond'},
      {id: 'sell', type: 'sell', product: 'red_diamond', qty: 1, label: 'Verkoop Red Diamond'},
    ],
    reward: {money: 650, xp: 200, rep: 16}, reputation: {street: 4, business: 4},
    outcomes: {default: 'Red Diamond opent deuren.', alternate: 'Je naam groeit in de onderwereld.'},
    choices: [
      {id: 'eerlijk', label: 'Eerlijk zaken doen', effects: {reputation: {reliability: 6}, satisfaction: 4, flags: {eerlijk: true}}},
      {id: 'winst', label: 'Maximale winst najagen', effects: {reputation: {street: 5}, notoriety: 3, flags: {winstjager: true}}},
    ],
    next: 'ch8_m2',
  }),
  M({
    id: 'ch8_m2', chapter: 8, order: 2, title: 'Wie blijf je trouw?', giver: 'youssef',
    intro: 'De Lantaarn vraagt steun nu Noordkant druk uitoefent.',
    dialogues: {
      start: 'Kies je positie en verkoop daarna twee eenheden Midnight.',
      objective: 'Verkoop 2× Midnight en maak je keuze.',
      success: 'Je hebt gekozen. Daar zul je de gevolgen van merken.',
      fail: 'Je ontweek de keuze te lang.',
    },
    requires: {completed: ['ch8_m1']}, objectives: [
      {id: 'sell', type: 'sell', product: 'midnight', qty: 2, label: 'Verkoop 2× Midnight'},
    ],
    reward: {money: 720, xp: 220, rep: 18}, reputation: {reliability: 4, business: 4},
    outcomes: {default: 'Je koos je bondgenoten.', alternate: 'De verhoudingen zijn verschoven.'},
    choices: [
      {id: 'lantaarn', label: 'De Lantaarn steunen', effects: {factionRelation: {lantaarn: 18, noordkant: -10}, flags: {bondgenoot: 'lantaarn'}}},
      {id: 'noordkant', label: 'Met Noordkant meewerken', effects: {factionRelation: {noordkant: 15, lantaarn: -10}, flags: {bondgenoot: 'noordkant'}}},
      {id: 'onafhankelijk', label: 'Onafhankelijk blijven', effects: {factionRelation: {lantaarn: 4, noordkant: 2, kade_zeven: 4}, flags: {bondgenoot: 'onafhankelijk'}}},
    ],
    next: 'ch8_m3',
  }),
  M({
    id: 'ch8_m3', chapter: 8, order: 3, title: 'De prijs van succes', giver: 'sanne',
    intro: 'Alles komt samen: je bedrijf, je relaties en je principes.',
    dialogues: {
      start: 'Verdien €800 aan omzet en verkoop vijf eenheden.',
      objective: 'Verdien €800 aan omzet en verkoop vijf eenheden.',
      success: 'Je hebt je plek verdiend, maar de grootste keuzes komen nog.',
      fail: 'De omzet bleef uit. Blijf scherp.',
    },
    requires: {completed: ['ch8_m2']}, objectives: [
      {id: 'earn', type: 'earn', amount: 800, label: 'Verdien €800 aan omzet'},
      {id: 'sell', type: 'sell', qty: 5, label: 'Verkoop 5 eenheden'},
    ],
    reward: {money: 850, xp: 240, rep: 18}, reputation: {business: 6, street: 3},
    outcomes: {default: 'Hoofdstuk 8 afgerond: je hebt moeilijke keuzes gemaakt.', alternate: 'Je koers is bepaald.'},
    next: 'ch9_m1',
  }),

  // Hoofdstuk 9 – Alles of niets
  M({
    id: 'ch9_m1', chapter: 9, order: 1, title: 'Goudkoorts', giver: 'ome_henk',
    intro: 'Gold Edition is het kroonjuweel van je fictieve catalogus.',
    dialogues: {
      start: 'Ken je de Gold Edition-productie aan en verkoop één exemplaar.',
      objective: 'Produceer en verkoop Gold Edition.',
      success: 'Iedereen heeft erover gehoord. Nu ben je een echte speler.',
      fail: 'De productie lukte niet. Controleer je voorraad en onderhoud.',
    },
    requires: {completed: ['ch8_m3'], level: 8}, objectives: [
      {id: 'produce', type: 'produce', product: 'gold_edition', qty: 1, label: 'Produceer Gold Edition'},
      {id: 'sell', type: 'sell', product: 'gold_edition', qty: 1, label: 'Verkoop Gold Edition'},
    ],
    reward: {money: 1100, xp: 280, rep: 22}, reputation: {street: 6, business: 6},
    outcomes: {default: 'Gold Edition is een mijlpaal.', alternate: 'De top van de markt ligt binnen bereik.'},
    next: 'ch9_m2',
  }),
  M({
    id: 'ch9_m2', chapter: 9, order: 2, title: 'Onder druk van alle kanten', giver: 'sanne',
    intro: 'Rivalen en politie zetten je onder druk. Laat zien dat je netwerk stabiel is.',
    dialogues: {
      start: 'Doorsta een politiegebeurtenis en verkoop vier eenheden.',
      objective: 'Doorsta een politiegebeurtenis en verkoop vier eenheden.',
      success: 'Je netwerk houdt stand.',
      fail: 'De druk werd te hoog.',
    },
    requires: {completed: ['ch9_m1']}, objectives: [
      {id: 'police', type: 'police', label: 'Doorsta een politiegebeurtenis'},
      {id: 'sell', type: 'sell', qty: 4, label: 'Verkoop 4 eenheden'},
    ],
    reward: {money: 1300, xp: 300, rep: 22}, reputation: {reliability: 5, street: 5},
    outcomes: {default: 'Je netwerk is veerkrachtig gebleken.', alternate: 'Niemand krijgt je zomaar klein.'},
    next: 'ch9_m3',
  }),
  M({
    id: 'ch9_m3', chapter: 9, order: 3, title: 'Alles of niets', giver: 'marieke',
    intro: 'Tijd voor de grote zet: breid je imperium uit en verdien een fortuin.',
    dialogues: {
      start: 'Zorg voor vier bedrijfsruimtes en verdien €1200 aan omzet.',
      objective: 'Beheer 4 bedrijfsruimtes en verdien €1200 aan omzet.',
      success: 'Je imperium staat. De toekomst ligt in jouw handen.',
      fail: 'Je was er bijna, maar nog niet helemaal.',
    },
    requires: {completed: ['ch9_m2'], level: 8}, objectives: [
      {id: 'business', type: 'buyBusiness', count: 4, label: 'Beheer 4 bedrijfsruimtes'},
      {id: 'earn', type: 'earn', amount: 1200, label: 'Verdien €1200 aan omzet'},
    ],
    reward: {money: 1600, xp: 330, rep: 25}, reputation: {business: 8, street: 5},
    outcomes: {default: 'Hoofdstuk 9 afgerond: je bent een onderwereldfiguur.', alternate: 'Alles of niets is gelukt.'},
    next: 'ch10_m1',
  }),

  // Hoofdstuk 10 – De toekomst
  M({
    id: 'ch10_m1', chapter: 10, order: 1, title: 'Het grote netwerk', giver: 'nadia',
    intro: 'Je bent uitgegroeid tot een begrip. Nu is het tijd om je netwerk te consolideren.',
    dialogues: {
      start: 'Breng je netwerk op orde: vijf bedrijfsruimtes en vijf verkopen.',
      objective: 'Beheer 5 bedrijfsruimtes en verkoop 5 eenheden.',
      success: 'Het netwerk is stevig verankerd.',
      fail: 'Je netwerk is nog niet compleet.',
    },
    requires: {completed: ['ch9_m3'], level: 9}, objectives: [
      {id: 'business', type: 'buyBusiness', count: 5, label: 'Beheer 5 bedrijfsruimtes'},
      {id: 'sell', type: 'sell', qty: 5, label: 'Verkoop 5 eenheden'},
    ],
    reward: {money: 1900, xp: 360, rep: 26}, reputation: {business: 8, street: 5},
    outcomes: {default: 'Je netwerk is volwassen.', alternate: 'Iedereen in de stad kent je naam.'},
    next: 'ch10_m2',
  }),
  M({
    id: 'ch10_m2', chapter: 10, order: 2, title: 'De laatste keuze', giver: 'sanne',
    intro: 'Sanne legt je de keuze voor: blijf je in de schaduw of stap je naar buiten?',
    dialogues: {
      start: 'Verdien €1500 aan omzet, verkoop vier eenheden en maak je eindkeuze.',
      objective: 'Verdien €1500 aan omzet en kies je toekomst.',
      success: 'Wat je ook koos, het is jouw toekomst.',
      fail: 'De laatste stap was te veel gevraagd.',
    },
    requires: {completed: ['ch10_m1'], level: 9}, objectives: [
      {id: 'earn', type: 'earn', amount: 1500, label: 'Verdien €1500 aan omzet'},
      {id: 'sell', type: 'sell', qty: 4, label: 'Verkoop 4 eenheden'},
    ],
    reward: {money: 2200, xp: 400, rep: 28}, reputation: {business: 8, street: 6},
    outcomes: {default: 'Je koos een richting voor de toekomst.', alternate: 'De stad kijkt naar je.'},
    choices: [
      {id: 'legit', label: 'Legaliseren als zakenman', effects: {reputation: {business: 10, reliability: 5}, flags: {eindkoers: 'legit'}}},
      {id: 'imperium', label: 'Het imperium uitbouwen', effects: {reputation: {street: 10}, notoriety: 6, flags: {eindkoers: 'imperium'}}},
      {id: 'loyaliteit', label: 'Loyaal blijven aan je mensen', effects: {reputation: {reliability: 8}, satisfaction: 8, flags: {eindkoers: 'loyaliteit'}}},
    ],
    next: 'ch10_m3',
  }),
  M({
    id: 'ch10_m3', chapter: 10, order: 3, title: 'De toekomst', giver: 'sanne',
    intro: 'De laatste opdracht: laat zien wat je hebt opgebouwd en vier je overwinning.',
    dialogues: {
      start: 'Verkoop drie eenheden van je beste product en rond je carrière af.',
      objective: 'Verkoop drie eenheden en voltooi je carrière.',
      success: 'Kijk terug op wat je hebt bereikt. Rotterdam is van jou.',
      fail: 'Bijna daar. Nog één keer doorzetten.',
    },
    requires: {completed: ['ch10_m2'], level: 10}, objectives: [
      {id: 'sell', type: 'sell', qty: 3, label: 'Verkoop 3 eenheden'},
      {id: 'business', type: 'buyBusiness', count: 5, label: 'Beheer 5 bedrijfsruimtes'},
    ],
    reward: {money: 3000, xp: 500, rep: 30}, reputation: {business: 10, street: 10},
    outcomes: {default: 'Je carrière is voltooid. Rotterdam koestert je legende.', alternate: 'Je verhaal eindigt zoals jij het schreef.'},
    next: null,
  }),
];

export const MISSION_BY_ID = new Map(MISSIONS.map(m => [m.id, m]));

export function missionsForChapter(ch) {
  return MISSIONS.filter(m => m.chapter === ch);
}

export function getMission(id) {
  return MISSION_BY_ID.get(id) || null;
}

export function chapterTitle(ch) {
  return [
    'Een nieuwe kennis', 'De eerste inkomsten', 'Problemen op straat', 'Een eigen bedrijf', 'Vertrouwen',
    'Concurrentie', 'Onder druk', 'Een moeilijke keuze', 'Alles of niets', 'De toekomst',
  ][ch - 1] || '';
}
