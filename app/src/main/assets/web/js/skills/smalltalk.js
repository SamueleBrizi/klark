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
  'Posso dirle il meteo, le notizie e rispondere alle domande cercando in rete. Chiamo e mando SMS o WhatsApp ai suoi contatti, apro le app, metto musica e imposto il navigatore. Regolo volume e torcia, imposto sveglie e timer, faccio calcoli e ricordo quello che mi dice. Basta chiamarmi per nome, {h}.';

const RULES = [
  { re: /^(?:ciao|salve|ehi|hey|buongiorno|buon pomeriggio|buonasera|buona sera|hola|eccomi)$/, greet: true, score: 0.9 },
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
  { re: /^(?:stop|basta|silenzio|zitto|stai zitto|fermati|niente|nulla|lascia stare|annulla|non importa|ok|okay|va bene|perfetto|a posto cosi|tutto qui|e tutto|nient'altro|no grazie|no)$/, score: 0.85, end: true, r: ['Come desidera.', 'Va bene, {h}.', 'Resto in ascolto.'] },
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
    return { say, end: !!r.end };
  },
};
