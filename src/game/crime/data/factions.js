/* Vijf volledig fictieve rivaliserende groeperingen. Geen bestaande organisaties
   of personen; namen, logo's en verhalen zijn verzonnen voor de game. */

export const FACTIONS = [
  {
    id: 'gouden_meeuw', name: 'De Gouden Meeuw', color: '#d9a441', logo: 'M', symbol: '✦',
    identity: 'Oude kadeclub die waarde hecht aan afspraken, nette boekhouding en rust in de haven.',
    leaders: ['sanne', 'ome_henk', 'mevrouw_dekker'],
    reputation: 55, relation: 18, influence: 42, economy: 55,
    story: 'De Meeuw wil de haven rustig houden en zoekt betrouwbare partners voor de lange termijn.',
  },
  {
    id: 'kade_zeven', name: 'Kade Zeven', color: '#2b8a8a', logo: '7', symbol: '⚓',
    identity: 'Jonge, snelle handelaars die werken vanuit tijdelijke opslag en veel met klanten praten.',
    leaders: ['nadia', 'bram'],
    reputation: 40, relation: 6, influence: 34, economy: 44,
    story: 'Kade Zeven wil groeien maar heeft moeite om alles georganiseerd te houden.',
  },
  {
    id: 'noordkant', name: 'Noordkant', color: '#3568b8', logo: 'N', symbol: '▲',
    identity: 'Concurrerende groep uit het noorden van de stad, geleid door ambitieuze ondernemers.',
    leaders: ['joost', 'dennis'],
    reputation: 48, relation: -12, influence: 46, economy: 58,
    story: 'Noordkant ziet iedere nieuwe speler als concurrent en probeert klanten en personeel weg te lokken.',
  },
  {
    id: 'lantaarn', name: 'De Lantaarn', color: '#e2a13a', logo: 'L', symbol: '✧',
    identity: 'Loyale buurtgroep die elkaar steunt en conflicten liever bemiddelt dan uitvecht.',
    leaders: ['youssef', 'tessa'],
    reputation: 36, relation: 12, influence: 27, economy: 30,
    story: 'De Lantaarn waardeert loyaliteit en helpt leden die in de problemen komen.',
  },
  {
    id: 'riviergrijs', name: 'Riviergrijs', color: '#76818c', logo: 'R', symbol: '◆',
    identity: 'Geroutineerde handelaars die vooral op prijs en kwaliteit letten en weinig emotie tonen.',
    leaders: ['kelly', 'frank'],
    reputation: 44, relation: 0, influence: 38, economy: 50,
    story: 'Riviergrijs zoekt constante kwaliteit en stapt over naar wie het beste aanbod doet.',
  },
];

export const FACTION_BY_ID = new Map(FACTIONS.map(f => [f.id, f]));

export const FACTION_RELATION_STAGES = [
  {min: 60, id: 'samenwerkend', label: 'Samenwerkend'},
  {min: 25, id: 'vriendelijk', label: 'Vriendelijk'},
  {min: -24, id: 'neutraal', label: 'Neutraal'},
  {min: -59, id: 'gespannen', label: 'Gespannen'},
  {min: -100, id: 'vijandig', label: 'Vijandig'},
];

export function relationStage(value) {
  for (const s of FACTION_RELATION_STAGES) if (value >= s.min) return s;
  return FACTION_RELATION_STAGES[FACTION_RELATION_STAGES.length - 1];
}

export function getFaction(id) {
  return FACTION_BY_ID.get(id) || null;
}
