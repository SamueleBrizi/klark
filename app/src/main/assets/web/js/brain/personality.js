// Personalità di Klark: frasi in stile maggiordomo digitale, sicuro e con un filo di ironia.
// {h} viene sostituito con l'appellativo scelto ("signore", oppure il nome dell'utente).

export const LINES = {
  wake: ['Sì, {h}?', 'Eccomi, {h}.', 'Mi dica, {h}.', 'A sua disposizione.', 'In ascolto, {h}.'],
  ack: ['Subito, {h}.', 'Certamente.', 'Come desidera, {h}.', 'Provvedo subito.', 'Sarà fatto.'],
  done: ['Fatto, {h}.', 'Eseguito.', 'Fatto.', 'Tutto sistemato, {h}.'],
  notUnderstood: [
    'Temo di non aver colto, {h}. Può ripetere?',
    'Non sono sicuro di aver capito. Me lo può dire in un altro modo?',
    'Mi è sfuggito qualcosa, {h}. Ripete, per cortesia?',
  ],
  offline: [
    'Siamo offline, {h}: per questo mi serve la rete. Intanto posso occuparmi di chiamate, messaggi, sveglie, timer e app.',
    'Nessuna connessione al momento, {h}. Appena torna la rete me lo richieda.',
  ],
  noResult: [
    'Ho cercato, ma non ho trovato nulla di affidabile, {h}.',
    'La rete stavolta tace, {h}. Non ho trovato una risposta attendibile.',
  ],
  error: ['Qualcosa non è andato come previsto, {h}. Riprovo appena vuole.', 'Ho avuto un piccolo intoppo, {h}. Riproviamo?'],
  cancel: ['Annullato.', 'Come non detto, {h}.', 'Va bene, lascio perdere.'],
  bye: ['A dopo, {h}.', 'Resto in ascolto.', 'Sono qui se le servo.'],
};

export function createPersona(store) {
  const H = () => store.settings.honorific || 'signore';
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const fill = (s) => String(s).replace(/\{h\}/g, H());
  return {
    H,
    pick,
    fill,
    line: (key) => fill(pick(LINES[key] || [''])),
    greet(date = new Date()) {
      const h = date.getHours();
      const g = h < 5 ? 'Buonanotte' : h < 13 ? 'Buongiorno' : h < 18 ? 'Buon pomeriggio' : 'Buonasera';
      const extra = pick([
        'Come posso esserle utile?',
        'Tutti i sistemi sono operativi.',
        'Cosa facciamo oggi?',
        'Sono a sua disposizione.',
      ]);
      return fill(`${g}, {h}. ${extra}`);
    },
  };
}
