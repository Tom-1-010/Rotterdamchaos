/* Lokale Nederlandse dialoogregels (258 stuks) met subtiele Rotterdamse spreektaal.
   Geen AI-aanvragen tijdens gameplay; selectie gebeurt deterministisch via de spel-RNG
   en houdt rekening met persoonlijkheid, stemming en eerdere interacties. */

export const DIALOGUES = {
  greeting: [
    'Ey, alles goed met je?', 'Hé, goedemiddag.', 'Hoi, hoe is het ermee?', 'Alles kits daar in Rotterdam?',
    'Nou, daar ben je dan.', 'Hé maat, lang niet gezien.', 'Goed je te zien, man.', 'Hoi hoi, druk op straat vandaag?',
    'Ey ey, rustig aan hè.', 'Goeiemorgen, of is het al middag?', 'Ha, daar heb je hem.', 'Alles goed met de zaken?',
    'Hoi, heb je even?', 'Ey, je ziet er goed uit.', 'Zeg het maar, ik luister.', 'Goedemiddag, waarmee kan ik je helpen?',
  ],
  intro: [
    'Volgens mij hebben we elkaar nog niet gesproken.', 'Ik ben hier redelijk nieuw, maar ik leer snel.',
    'Sanne zei dat ik jou moest hebben.', 'Je hoeft mijn naam niet te weten, alleen wat ik doe.',
    'Ik werk hier in de buurt, niks bijzonders.', 'Laten we zeggen dat ik mensen en spullen bij elkaar breng.',
    'Ik ben benieuwd wat jij te bieden hebt.', 'Vertel eens, waar kom je vandaan?',
    'Ik ken je van gezicht, geloof ik.', 'In deze stad moet je elkaar kennen om vooruit te komen.',
    'Noem me maar gewoon bij mijn voornaam.', 'Ik houd niet van veel woorden, wel van duidelijke afspraken.',
    'Als het klopt wat ze over je zeggen, kunnen we zaken doen.', 'Ik ben op zoek naar iemand die betrouwbaar is.',
  ],
  ordering: [
    'Ik wil wel een paar eenheden van dat groene spul.', 'Heb je iets anders dan vorige keer?',
    'Doe mij maar twee van die paarse.', 'Ik zoek iets sterkers voor het weekend.',
    'Kun je vandaag leveren?', 'Ik heb drie eenheden nodig, niet meer.',
    'Wat heb je liggen dat een beetje betaalbaar is?', 'Ik wil eerst even zien wat je in huis hebt.',
    'Een kennis van me vroeg naar dat blauwe spul.', 'Heb je nog die Neon-uitvoering?',
    'Doe maar een mixpakketje, als dat kan.', 'Ik neem er vier als de prijs een beetje meezit.',
    'Voor mijn vaste klanten zoek ik constante kwaliteit.', 'Heb je iets dat geschikt is voor een feestje?',
    'Ik bestel liever vooraf dan dat ik langs moet komen.', 'Laat me je beste aanbod zien.',
  ],
  negotiation: [
    'Wat vraag je ervoor?', 'Dat is een beetje aan de hoge kant.', 'Kun je daar iets van af doen?',
    'Als ik er meer neem, wordt het dan goedkoper?', 'Volgens mij is dat niet wat het waard is.',
    'Doe eens een serieus voorstel.', 'Ik zat eerder aan de helft te denken.', 'Voor die prijs vind ik het te riskant.',
    'Misschien kunnen we elkaar in het midden treffen.', 'Ik betaal contant, dat scheelt jou toch ook?',
    'Als je vijftig euro zakt, ben ik akkoord.', 'Laten we niet gaan lopen pingelen.',
    'Ik heb nog een ander die het goedkoper kan leveren.', 'Wat dacht je van een vaste prijs voor de komende tijd?',
    'Vooruit, doe er nog een beetje bij.', 'Ik heb een bod, jij zegt ja of nee.',
  ],
  refusal: [
    'Nee joh, dat vind ik veel te duur.', 'Laat maar zitten dan.', 'Nee, daar begin ik niet aan.',
    'Sorry, ik heb geen interesse.', 'Ik sla even over vandaag.', 'Dat past niet in mijn budget.',
    'Nee, ik heb al iemand anders.', 'Dit is niks voor mij.', 'Ik doe het niet voor die prijs.',
    'Hm, nee. Niet dit keer.', 'Ik houd het even bij mijn eigen mensen.', 'Daar heb ik geen goed gevoel bij.',
    'Nee, dat wordt hem niet.', 'Ik bedank vriendelijk.',
  ],
  happy: [
    'Top, dit is precies wat ik zocht.', 'Mooi spul, ik ben tevreden.', 'Zo lust ik er nog wel een paar.',
    'Dat is eerlijk geregeld.', 'Je levert goede kwaliteit, hoor.', 'Hier word ik blij van.',
    'Precies op tijd, netjes gedaan.', 'Ik kom zeker bij je terug.', 'Je bent een man van je woord.',
    'Dit mag ik graag zien.', 'Klasse, zo hoort het te gaan.', 'Ik heb niks te klagen.',
    'Je hebt me niet teleurgesteld.', 'Dit is goede handel.',
  ],
  unhappy: [
    'Dit valt me een beetje tegen.', 'Is dit wel de kwaliteit die we afspraken?', 'Ik had er meer van verwacht.',
    'Hier ben ik niet blij mee.', 'Dit is niet waar ik om vroeg.', 'De volgende keer beter, hè.',
    'Zo maak je geen vrienden.', 'Ik twijfel of ik dit wel moet houden.', 'Het is net aan, maar niet best.',
    'Ik had beter verwacht van jou.', 'Dit klopt niet helemaal, vriend.', 'Daar kijk ik toch anders tegenaan.',
    'Jammer, echt jammer.', 'Dit had veel vlotter gekund.',
  ],
  complaint: [
    'Vorige keer was je goedkoper.', 'Je laat me wel lang wachten, maat.', 'Ik heb je gisteren nog een bericht gestuurd.',
    'Waarom hoor ik niks van je?', 'De vorige partij was beter gelukt.', 'Ik sta hier al een kwartier te wachten.',
    'Dat was niet de afspraak.', 'Je had gezegd dat het op tijd klaar zou zijn.', 'Mijn klant klaagt steen en been.',
    'Zo kan ik niet werken.', 'Ik wil uitleg over wat hier is gebeurd.', 'Dit gaat zo niet goed komen.',
    'Je moet je zaakjes beter op orde hebben.', 'Ik heb hier serieus last van.',
  ],
  impatience: [
    'Schiet een beetje op, ik heb niet de hele dag.', 'Hoe lang gaat dit nog duren?',
    'Kom op, maat, ik sta te wachten.', 'Ik heb nog meer te doen vandaag.',
    'Doe eens geen praatjes, gewoon regelen.', 'Ik word hier ongeduldig van.',
    'Wacht niet te lang, hè.', 'Ik geef je nog één minuut.', 'Zeg het snel of ik ga.',
    'Ik heb geen tijd voor gezeur.', 'Schiet op, het begint te regenen.', 'Ben je klaar of niet?',
    'Ik merk dat je treuzelt.', 'Ik tel tot drie.',
  ],
  anger: [
    'Ik ben er helemaal klaar mee.', 'Wat denk je wel, dat ik een idioot ben?', 'Nou heb je het te bont gemaakt.',
    'Blijf van me af, man!', 'Denk je dat je dat zomaar kunt flikken?', 'Ik pik dit niet langer.',
    'Je hebt me belazerd.', 'Wat een vertoning is dit.', 'Ik waarschuw je maar één keer.',
    'Dit is respectloos.', 'Je moet niet denken dat ik bang ben.', 'Rot op met je prijzen.',
    'Nu gaat me te ver.', 'Ik heb het gehad met jou.',
  ],
  conflict: [
    'Rustig aan, we kunnen toch gewoon praten?', 'Van mij hoef je niks te vrezen, man.',
    'Waarom doe je zo moeilijk?', 'Je zoekt echt problemen, hè.', 'Ik zei toch dat je moest ophouden.',
    'Wie denk je wel dat je bent?', 'We lossen dit op zonder gedoe.', 'Ik wil geen ruzie, maar dit pik ik niet.',
    'Je moet eens even luisteren.', 'Dit had je moeten voorzien.', 'Als je zo doorgaat, loopt het mis.',
    'Ik heb genoeg geduld gehad.', 'Zeg het maar recht in mijn gezicht.', 'Denk aan je eigen belang.',
  ],
  apology: [
    'Sorry, dat was niet mijn bedoeling.', 'Kom op, ik bied mijn excuus aan.', 'Laten we het goedmaken.',
    'Ik snap dat je boos bent.', 'Ik had het anders moeten aanpakken.', 'Mijn fout, ik maak het recht.',
    'Hier, als blijk van goede wil.', 'Ik neem het je niet kwalijk.', 'Zullen we het vergeten?',
    'Ik beloof beterschap.', 'Dat had ik niet moeten zeggen.', 'Rustig maar, ik bedoelde het niet zo.',
  ],
  repeat: [
    'Ben je er weer? Mooi.', 'Je bent een bekende van me geworden.', 'Vorige keer beviel het prima.',
    'Ik weet wat ik aan je heb.', 'Je mag me vaker bellen.', 'Weer wat nodig zeker?',
    'Zo te zien heb je je zaakjes op orde.', 'Ik kom graag bij je terug.', 'Je levert consistent, dat bevalt me.',
    'Ik heb je nummer nog staan.', 'We doen het weer zoals de vorige keer.', 'Je bent betrouwbaarder dan de meesten.',
    'Fijn dat je er bent, ik had al gebeld.', 'Ik heb nog een gaatje in mijn agenda.',
  ],
  cooperation: [
    'Misschien kunnen we samenwerken.', 'Ik heb iemand nodig die kan leveren.',
    'Als jij zorgt voor aanvoer, doe ik de klanten.', 'We kunnen de risico\'s delen.',
    'Samen staan we sterker in deze stad.', 'Wat vind je van een vaste samenwerking?',
    'Ik ken mensen die wel zaken met je willen doen.', 'Laten we afspraken maken over de prijs.',
    'Jij regelt het een, ik het ander.', 'Als we samenwerken, hoeft de concurrentie niet mee te kijken.',
    'Ik zie wel potentie in jou.', 'Zullen we het netwerk uitbreiden?',
    'Met jouw kwaliteit en mijn contacten komen we ver.', 'Ik stel voor dat we elkaar steunen.',
  ],
  staff: [
    'We hebben meer handen nodig in het magazijn.', 'Ik heb gisteren een sollicitant gesproken.',
    'Mijn salaris mag wel eens omhoog.', 'Ik voel me niet lekker vandaag, ik ga naar huis.',
    'De machine maakt een vreemd geluid.', 'Ik weet niet of ik dit nog lang volhoud.',
    'De klok loopt uit de hand, we hebben hulp nodig.', 'Ik kan wel wat extra training gebruiken.',
    'Iedereen doet zijn best, baas.', 'Er is een conflict tussen twee medewerkers.',
    'Ik heb een idee om het sneller te laten lopen.', 'De voorraad raakt bijna op.',
    'Ik wil graag meer verantwoordelijkheid.', 'Bedankt voor het vertrouwen.',
  ],
  phone: [
    'Ey, ik heb je gebeld, neem eens op.', 'Je hebt een nieuw bericht.', 'Bel me terug als je tijd hebt.',
    'Ik stuur je zo het adres door.', 'Ben je er? Ik wacht op antwoord.', 'De afspraak van vanmiddag gaat niet door.',
    'Ik kom eraan, hou het klaar.', 'Ik heb geen tijd vandaag, misschien later.', 'Laat even weten hoe het staat.',
    'Ik heb nieuws dat je moet horen.', 'Kun je bellen zodra je dit leest?', 'Je hebt een gemiste oproep.',
    'De locatie is veranderd, check je telefoon.', 'Ik heb een klant voor je geregeld.',
    'Reageer even snel, het is dringend.', 'Tot straks, ik bel je nog.',
  ],
  mission: [
    'Dit is je eerste echte klus, laat me niet in de steek.', 'Haal het pakketje op en breng het netjes weg.',
    'Als je dit goed doet, krijg je meer werk.', 'Ik heb een adres voor je waar iemand op je wacht.',
    'Blijf uit de buurt van de politie als het kan.', 'Je krijgt betaald zodra de klus klaar is.',
    'Voor deze opdracht moet je snel schakelen.', 'Laat zien wat je waard bent.',
    'Er staat een grote stapel werk te wachten.', 'De vorige keer liep het mis, nu beter.',
    'Ik vertrouw erop dat je je afspraken nakomt.', 'De klant is ongeduldig, dus schiet op.',
    'Dit is groter dan we dachten.', 'Je keuze bepaalt hoe dit afloopt.',
  ],
  police: [
    'Goedemiddag, mag ik even uw aandacht?', 'We hebben een melding gekregen over deze plek.',
    'Blijf staan en houd je handen zichtbaar.', 'Er is niets aan de hand als u meewerkt.',
    'Ik ruik onraad, vertel eens wat u hier doet?', 'Dit is een waarschuwing, volgende keer gaat het anders.',
    'U heeft nog niet eerder problemen gehad, toch?', 'Ik moet u helaas staande houden.',
    'We houden u in de gaten.', 'U kunt gaan, maar denk erom.', 'De melding was vals, gelukkig voor u.',
    'Ik zie dat u zenuwachtig bent.', 'Leg eens uit wat hier gaande is.', 'Deze keer komt u ermee weg.',
  ],
};

export const DIALOGUE_CATEGORIES = Object.keys(DIALOGUES);
export const DIALOGUE_COUNT = DIALOGUE_CATEGORIES.reduce((n, k) => n + DIALOGUES[k].length, 0);

// Stemming/persoonlijkheid beïnvloedt welke categorie wordt gebruikt voor reacties.
export const MOOD_DIALOGUE_MAP = {
  neutraal: null, vriendelijk: 'happy', geinteresseerd: 'ordering', ongeduldig: 'impatience',
  geirriteerd: 'complaint', boos: 'anger', intimiderend: 'conflict', agressief: 'anger',
  bang: 'apology', in_paniek: 'conflict', vluchtend: 'refusal', gewond: 'complaint', herstellend: 'apology',
};

export function categoryForMood(baseCategory, mood) {
  if (!mood) return baseCategory;
  if (baseCategory === 'greeting' || baseCategory === 'ordering' || baseCategory === 'repeat') return baseCategory;
  if (mood === 'boos' || mood === 'agressief' || mood === 'intimiderend') return baseCategory === 'refusal' ? 'anger' : baseCategory;
  if (mood === 'ongeduldig' || mood === 'geirriteerd') return baseCategory === 'greeting' ? 'impatience' : baseCategory;
  return baseCategory;
}

/** Kies een regel zonder directe herhaling. `state` is optioneel (met rng + dialogueLast). */
export function pickDialogue(category, rng, {personality = null, mood = null, key = category, state = null} = {}) {
  let cat = categoryForMood(category, mood);
  if (personality === 'vriendelijk' && cat === 'refusal' && rng() < 0.35) cat = 'apology';
  if (personality === 'agressief' && (cat === 'refusal' || cat === 'complaint') && rng() < 0.4) cat = 'anger';
  if (personality === 'ongeduldig' && cat === 'negotiation' && rng() < 0.25) cat = 'impatience';
  if (personality === 'zakelijk' && cat === 'conflict') cat = 'negotiation';
  if (personality === 'loyalistisch' && cat === 'cooperation') cat = 'cooperation';
  if (personality === 'onbetrouwbaar' && cat === 'happy' && rng() < 0.25) cat = 'neutral';
  const lines = DIALOGUES[cat] || DIALOGUES[category] || DIALOGUES.greeting;
  const last = state?.dialogueLast?.[key];
  let idx = Math.min(lines.length - 1, Math.floor(rng() * lines.length));
  if (lines.length > 1 && idx === last) idx = (idx + 1 + Math.floor(rng() * (lines.length - 1))) % lines.length;
  if (state) {
    state.dialogueLast ??= {};
    state.dialogueLast[key] = idx;
  }
  return {text: lines[idx], category: cat, index: idx};
}
