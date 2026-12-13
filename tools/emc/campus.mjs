/* Pand-id's (laatste 5 cijfers van de BAG-identificatie) die samen het Erasmus MC-complex vormen.
   Bepaald met BAG-verblijfsobjecten (gezondheidszorg-/onderwijsfunctie, Dr. Molewaterplein/Wytemaweg) en
   gecontroleerd tegen PDOK Luchtfoto RGB (docs/emc/SOURCES.md). */
export const CAMPUS_PANDEN=['31236','07315','13149','78088','14624','10343','16301','12994','06809','08452','10267','67060','28404','12491','68329','69860','36716','01264','01265','01266','01267','67146'];

/* Per pand: naam en gevelstijl (src/world/facade.js STYLES). Namen volgen de openbare gebouwaanduiding waar bekend;
   anders neutraal (zie docs/emc/SOURCES.md "Resterende afwijkingen"). */
export const BUILDING_META={
  '31236':{name:'Erasmus MC Hoogbouw',style:'tower'},
  '07315':{name:'Erasmus MC Hoofdgebouw',style:'main'},
  '13149':{name:'Erasmus MC Westvleugel',style:'wing'},
  '78088':{name:'Sophia Kinderziekenhuis',style:'sophia'},
  '14624':{name:'Erasmus MC Zuidvleugel',style:'ribbon'},
  '10343':{name:'Erasmus MC Zuidgebouw',style:'ribbon'},
  '16301':{name:'Erasmus MC Annex',style:'ribbon'},
  '12994':{name:'Erasmus MC Onderwijs/Laboratorium',style:'ribbon'},
  '06809':{name:'Erasmus MC Dr. Molewaterplein 42',style:'ribbon'},
  '08452':{name:'Erasmus MC Oostvleugel',style:'main'},
  '10267':{name:'Faculteitsgebouw',style:'faculty'},
  '67060':{name:'Erasmus MC Noordgebouw',style:'ribbon'},
  '28404':{name:'Erasmus MC Rotonde',style:'ribbon'},
  '12491':{name:'Erasmus MC Heliport-gebouw',style:'ribbon'},
  '68329':{name:'Erasmus MC Heliport-trap',style:'ribbon'},
  '69860':{name:'Erasmus MC Installatiegebouw',style:'plain'},
  '36716':{name:'Erasmus MC Dakopbouw 1',style:'plain'},
  '01264':{name:'Erasmus MC Dakopbouw 2',style:'plain'},
  '01265':{name:'Erasmus MC Dakopbouw 3',style:'plain'},
  '01266':{name:'Erasmus MC Dakopbouw 4',style:'plain'},
  '01267':{name:'Erasmus MC Dakopbouw 5',style:'plain'},
  '67146':{name:'Erasmus MC Paviljoen',style:'plain'}
};
