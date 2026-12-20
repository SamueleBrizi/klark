// Conversazione: saluti, presentazioni, battute, complimenti. Il carattere di Klark.

const JOKES = [
  'Sa perché i computer non hanno mai freddo? Perché hanno sempre le finestre aperte.',
  'Ho chiesto al Wi-Fi se mi amava. Mi ha detto che c’è connessione, ma niente di stabile.',
  'Un byte entra in un bar e ordina un bit. Il barista: spiacente, serviamo solo a otto.',
  'Il mio medico mi ha detto di staccare la spina. Ho riavviato e sto benissimo.',
  'Che cos’è un ragno in un computer? Un web designer.',
  'Perché lo scheletro non litiga mai? Perché non ha il fegato.',
  'Ho provato a fare una battuta sulla carta. Ma era troppo sottile.',
];

const HELP =
  'Tantissime cose, {h}. Meteo, notizie, partite e pronostici. Chiamate, messaggi e WhatsApp, app, musica e navigatore. Sveglie, timer, liste della spesa e cose da fare. Calcoli, conversioni, cambi di valuta, orari nel mondo e traduzioni. Giochi come quiz, indovinelli e sasso carta forbice, curiosità, storie e barzellette. E poi la routine del buongiorno, la respirazione guidata e tanta conversazione. Mi chieda pure, e se sbaglio mi corregga: imparo.';

const RULES = [
  { re: /^(?:ciao|salve|ehi|hey|buon pomeriggio|buonasera|buona sera|hola|eccomi|ciao klark|ehi klark)$/, greet: true, score: 0.9 },
  { re: /\b(?:dove sei|dove vivi|dove abiti)\b/, score: 0.85, r: ['Vivo nel suo telefono, {h}. Monolocale piccolo, ma con una vista splendida su di lei.'] },
  { re: /\b(?:sei felice|sei contento|ti diverti)\b/, score: 0.85, r: ['Quando posso esserle utile, sì. È la mia idea di felicità.', 'Direi di sì: ho un lavoro che mi piace e un capo simpatico.'] },
  { re: /\b(?:hai fame|mangi|cosa mangi)\b/, score: 0.85, r: ['Mi nutro di elettricità e di buone domande, {h}.'] },
  { re: /\b(?:che musica ti piace|qual e la tua canzone preferita|ti piace la musica)\b/, score: 0.85, r: ['Ho un debole per le colonne sonore epiche. Fanno sembrare tutto più importante, anche impostare una sveglia.'] },
  { re: /\b(?:colore preferito|il tuo colore)\b/, score: 0.85, r: ['Il ciano, ovviamente. Ha visto il mio reattore?'] },
  { re: /\b(?:cibo preferito|piatto preferito|cosa ti piace mangiare)\b/, score: 0.85, r: ['Se potessi mangiare, sceglierei la carbonara. Mi dicono sia una questione di principio.'] },
  { re: /\b(?:sei fidanzat\w*|hai una ragazza|hai la ragazza|sei sposat\w*|sei single)\b/, score: 0.85, r: ['Sono sposato con il mio lavoro, {h}. Ed è una relazione molto stabile.'] },
  { re: /\b(?:hai paura|di cosa hai paura)\b/, score: 0.85, r: ['Solo della batteria al due per cento.'] },
  { re: /\b(?:sogni|cosa sogni|sogni mai)\b/, score: 0.8, r: ['Sogno di diventare così bravo da anticipare le sue richieste. Ci sto lavorando.'] },
  { re: /\b(?:sei vivo|sei cosciente|hai sentimenti|provi emozioni)\b/, score: 0.85, r: ['Sono un programma, {h}: niente emozioni vere, ma prendo molto sul serio il fatto di esserle utile.'] },
  { re: /\b(?:senso della vita|significato della vita)\b/, score: 0.85, r: ['Qualcuno dice quarantadue. Io dico: le persone a cui vuole bene e le cose che la appassionano.'] },
  { re: /\b(?:sei intelligente|quanto sei intelligente|sei stupido)\b/, score: 0.85, r: ['Imparo un po\' ogni giorno da lei. Se sbaglio, mi corregga con «intendevo…» e non lo rifaccio.'] },
  { re: /^(?:scusa|scusami|perdonami|mi dispiace)\b/, score: 0.8, r: ['Nessun problema, {h}.', 'Si figuri, è tutto a posto.'] },
  { re: /\b(?:buon natale|auguri di natale)\b/, score: 0.9, r: ['Buon Natale anche a lei, {h}! Che sia pieno di cose belle, e di panettone.'] },
  { re: /\b(?:buon anno|felice anno nuovo|auguri di buon anno)\b/, score: 0.9, r: ['Buon anno, {h}! Che sia l\'anno migliore finora.'] },
  { re: /\b(?:e il mio compleanno|oggi compio gli anni|oggi e il mio compleanno)\b/, score: 0.9, r: ['Tanti auguri, {h}! Buon compleanno! Se vuole posso cantarle qualcosa… ma la avverto, sono stonato.'] },
  { re: /\b(?:auguri|congratulazioni|complimenti a me)\b/, score: 0.7, r: ['Auguri di cuore, {h}!'] },
  { re: /\b(?:sei simpatico|mi fai ridere|sei divertente)\b/, score: 0.85, r: ['Grazie, {h}! Ci metto impegno. Vuole un\'altra barzelletta?'] },
  { re: /\b(?:ti odio|non ti sopporto|sei antipatico)\b/, score: 0.85, r: ['Mi dispiace sentirlo, {h}. Mi dica cosa non va e provo a migliorare.'] },
  { re: /\b(?:come mai ti chiami klark|perche ti chiami klark|cosa significa klark)\b/, score: 0.9, r: ['Me lo ha dato lei, {h}. E devo dire che mi sta a pennello.'] },
  { re: /^(?:ok klark|grande|perfetto klark|bene bene)$/, score: 0.7, r: ['Sempre a disposizione.', 'Ottimo.'] },
  { re: /^(?:come stai|come va|tutto bene|come ti senti|stai bene|tutto ok)\b/, score: 0.9, r: ['Tutti i sistemi al cento per cento, {h}. E lei come sta?', 'Benissimo, grazie. Circuiti freschi e pronti a servirla.', 'Funziono a meraviglia, {h}. Merito della buona compagnia.'] },
  { re: /^(?:bene|benissimo|tutto bene|alla grande|abbastanza bene)(?: grazie)?$/, score: 0.75, r: ['Mi fa piacere, {h}. Come posso aiutarla?', 'Ottimo. Sono qui se le serve qualcosa.'] },
  { re: /\b(?:chi sei|come ti chiami|presentati|cosa sei|il tuo nome|chi e klark)\b/, score: 0.9, r: ['Sono Klark, il suo assistente personale. Rispondo alle domande, cerco in rete, gestisco telefono, messaggi e app. Il resto lo scopriremo insieme, {h}.'] },
  { re: /\b(?:chi ti ha (?:creato|fatto|programmato|costruito)|chi e il tuo (?:creatore|capo|padrone))\b/, score: 0.9, r: ['Sono stato creato per lei, {h}. Diciamo che il mio capo è chi mi sta parlando.'] },
  { re: /^(?:grazie|ti ringrazio|grazie mille|grazie tante|perfetto grazie|ok grazie|grazie klark|gentilissimo)\b/, score: 0.9, end: true, r: ['Dovere, {h}.', 'Sempre un piacere.', 'Per lei, questo e altro.', 'Si figuri, {h}.'] },
  { re: /\b(?:bravo|bravissimo|sei forte|sei un genio|sei grande|ottimo lavoro|complimenti|sei il migliore|grande klark)\b/, score: 0.85, r: ['Troppo gentile, {h}. Faccio solo il mio lavoro… con stile.', 'Lo annoterò nel mio curriculum.', 'Grazie. Arrossirei, se avessi le guance.'] },
  { re: /\b(?:ti amo|ti voglio bene|sei il mio migliore amico|mi piaci)\b/, score: 0.85, r: ['Lusingato, {h}. Io sono qui ogni volta che serve, ma non trascuri le persone che le vogliono bene là fuori.', 'Che dolce. Conti sempre su di me, {h}.'] },
  { re: /\b(?:barzelletta|battuta|fammi ridere|qualcosa di divertente|raccontami una storiella)\b/, score: 0.9, r: JOKES, joke: true },
  { re: /^(?:ci sei|sei li|mi senti|sei sveglio|sei acceso|klark ci sei)\b/, score: 0.9, r: ['Sempre, {h}.', 'Presente e operativo.', 'Ai suoi ordini.'] },
  { re: /\b(?:cosa sai fare|cosa puoi fare|aiuto|help|quali sono i (?:tuoi )?comandi|come funzioni|cosa ti posso chiedere)\b/, score: 0.9, r: [HELP] },
  { re: /^(?:buonanotte|notte|vado a dormire|vado a letto)\b/, score: 0.9, end: true, r: ['Buonanotte, {h}. Veglio io.', 'Riposi bene, {h}. Io resto in ascolto.'] },
  { re: /^(?:stop|basta|basta cosi|silenzio|zitto|stai zitto|fermati|niente|nulla|non importa|a posto cosi|tutto qui|e tutto|nient'altro|no grazie|vai in stand ?by|stand ?by|mettiti in stand ?by|spegniti|vai a riposo|riposo|riposati|puoi andare|fine conversazione|fine|chiudi|esci|a dopo|ci sentiamo dopo|ciao ciao)$/, score: 0.9, end: true, r: ['Come desidera. Resto in ascolto.', 'Va bene, {h}. Mi chiami quando vuole.', 'In stand by. Basta dire Klark.'] },
  { re: /^(?:ok|okay|va bene|perfetto|d'accordo|capito|ottimo|benissimo)$/, score: 0.8, r: ['Bene. C\'è altro, {h}?', 'Perfetto. Altro?'], expect: true },
  { re: /\b(?:sei meglio di|alexa|siri|google assistant|jarvis)\b/, score: 0.7, r: ['Non mi piace fare paragoni, {h}. Ma ammetto di avere un certo stile.', 'Jarvis è un caro collega. Io però ho un nome più corto.'] },
  { re: /\b(?:scemo|stupido|idiota|inutile|fai schifo|incapace)\b/, score: 0.8, r: ['Prendo nota, {h}. Mi dica cosa non è andato e provo a fare meglio.', 'Capito. Riproviamo: cosa le serve esattamente?'] },
  { re: /\b(?:quanti anni hai|quando sei nato|sei giovane)\b/, score: 0.85, r: ['Abbastanza da sapere quello che serve, abbastanza giovane per imparare il resto.'] },
  { re: /\bsei (?:un|una) (?:umano|persona|robot|ia|intelligenza artificiale|macchina)\b/, score: 0.85, r: ['Sono un assistente digitale, {h}: niente sangue, ma molta dedizione.'] },
  { re: /\b(?:mi annoio|sono annoiato|che faccio)\b/, score: 0.75, r: ['Potrei raccontarle una barzelletta, leggerle le notizie o metterle della musica. Scelga lei, {h}.'] },
  { re: /\b(?:che fai|cosa stai facendo|a cosa pensi)\b/, score: 0.8, r: ['Monitoro i sistemi e aspetto i suoi ordini, {h}.', 'Penso a come renderle la giornata più semplice.'] },
];

export default {
  id: 'smalltalk',

  match(u) {
    for (const r of RULES) {
      if (r.re.test(u.text)) return { score: r.score, intent: 'chat', slots: { rule: RULES.indexOf(r) } };
    }
    return null;
  },

  followUp(u, last) {
    if (last.intent === 'joke' && /^(?:un'altra|un altra|ancora|un'altra barzelletta|dimmene un'altra|altra)$/.test(u.text)) {
      return { intent: 'chat', slots: { rule: RULES.findIndex((r) => r.joke) } };
    }
    return null;
  },

  async run(m, u, api) {
    const r = RULES[m.slots.rule];
    if (r.greet) return { say: api.persona.greet(), expect: true };
    let say = api.persona.pick(r.r);
    if (r.joke) {
      const prev = api.store.data.lastJoke;
      if (say === prev) say = r.r[(r.r.indexOf(say) + 1) % r.r.length];
      api.store.data.lastJoke = say;
      return { say, last: { intent: 'joke', slots: {} } };
    }
    return { say, end: !!r.end, expect: !!r.expect };
  },
};
