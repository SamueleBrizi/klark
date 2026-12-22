// Comprensione con il cervello IA: quando nessuna regola capisce la frase, il modello la
// "traduce" in uno dei comandi che Klark sa eseguire (in qualsiasi modo l'utente l'abbia detto).
// Se è solo conversazione risponde CHAT e se ne occupa la conversazione libera.

import { aiReady } from './ai.js';
import { cloudAsk, cloudConfigured } from './cloud.js';

export const COMMANDS = [
  'che ore sono', 'che giorno è', 'meteo a CITTÀ oggi', 'meteo a CITTÀ domani',
  'metti una sveglia alle HH:MM', 'elimina tutte le sveglie', 'elimina la sveglia delle HH:MM', 'sposta la sveglia alle HH:MM',
  'ferma la sveglia', 'quali sveglie ho', 'timer di N minuti', 'annulla il timer',
  'alza il volume', 'abbassa il volume', 'volume al N', 'togli l\'audio', 'accendi la torcia', 'spegni la torcia',
  'metti in pausa la musica', 'prossima canzone', 'metti CANZONE su spotify', 'quanta batteria ho',
  'chiama NOME', 'videochiama NOME su whatsapp', 'manda un messaggio a NOME su APP che TESTO', 'apri la chat di NOME su APP',
  'apri APP', 'portami a LUOGO', 'cerca COSA su youtube', 'cerca COSA su google',
  'notizie', 'notizie di ARGOMENTO', 'partite di serie a oggi', 'partite di serie a domani', 'quando gioca SQUADRA',
  'classifica serie a', 'pronostico partite', 'ricordati che FATTO', 'cosa ti ho detto di ARGOMENTO',
  'quanto fa ESPRESSIONE', 'chi è ARGOMENTO', 'cos\'è ARGOMENTO', 'lancia una moneta', 'raccontami una barzelletta',
];

const EXAMPLES = [
  ['non voglio più svegliarmi alle sette', 'elimina la sveglia delle 7:00'],
  ['c\'è troppo casino, abbassa', 'abbassa il volume'],
  ['fammi sentire un po\' di Vasco', 'metti Vasco Rossi su spotify'],
  ['come te la passi?', 'CHAT'],
];

function buildPrompt(text, lastTurns) {
  const sys =
    'Sei il modulo di comprensione dei comandi di Klark, un assistente vocale italiano. ' +
    'Trasforma la frase dell\'utente in UNO dei comandi della lista, sostituendo le parole in maiuscolo con i valori giusti. ' +
    'Tieni conto della conversazione precedente per capire a cosa si riferisce. ' +
    'Se la frase non è un comando (chiacchiere, opinioni, domande personali) rispondi solo: CHAT. ' +
    'Rispondi con UNA sola riga, senza spiegazioni.\n\nComandi:\n- ' + COMMANDS.join('\n- ');
  let p = `<|im_start|>system\n${sys}<|im_end|>\n`;
  for (const [a, b] of EXAMPLES) p += `<|im_start|>user\n${a}<|im_end|>\n<|im_start|>assistant\n${b}<|im_end|>\n`;
  const ctx = lastTurns ? `(Conversazione precedente: ${lastTurns})\n` : '';
  p += `<|im_start|>user\n${ctx}${text}<|im_end|>\n<|im_start|>assistant\n`;
  return p;
}

/** Restituisce { command } oppure { chat: true } oppure null se l'IA non c'è o fallisce. */
export async function understand(api, text) {
  if (!aiReady(api)) return null;
  if (String(text).split(/\s+/).length > 14) return null; // frasi lunghe = conversazione, non comandi
  const log = api.store.data.log.slice(-3, -1).map((e) => (e.role === 'user' ? 'Utente: ' : 'Klark: ') + e.text.slice(0, 80)).join(' | ');
  let raw = null;
  if (cloudConfigured(api.store)) {
    // cervello potente: stessa richiesta, in formato chat
    const p = buildPrompt(text, log);
    const system = p.split('<|im_start|>system\n')[1].split('<|im_end|>')[0];
    const messages = [];
    for (const [a, b] of EXAMPLES) messages.push({ role: 'user', text: a }, { role: 'assistant', text: b });
    messages.push({ role: 'user', text: (log ? `(Conversazione precedente: ${log})\n` : '') + text });
    const c = await cloudAsk(api, { system, messages, maxTokens: 40 });
    if (c) raw = c.text;
  }
  if (raw === null) {
    let st = null;
    try { st = api.platform.ai.status(); } catch (e) { /* niente */ }
    if (!st || !st.installed) return null;
    const r = await api.platform.ai.ask(buildPrompt(text, log), null, 12000);
    if (r && r.error === 'timeout' && api.platform.ai.cancel) api.platform.ai.cancel();
    if (!r || !r.ok) return null;
    raw = r.text;
  }
  const line = String(raw || '').split(/<\|im_end\|>|\n/)[0].replace(/^["'«\s-]+|["'»\s.]+$/g, '').trim();
  if (!line) return null;
  if (/^chat\b/i.test(line)) return { chat: true };
  return { command: line };
}
