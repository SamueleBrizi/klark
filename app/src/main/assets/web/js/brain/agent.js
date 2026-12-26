// Klark-agente: quando Gemini è collegato diventa il cervello principale.
// Gemini ragiona sulla frase e, se serve, usa gli strumenti di Klark:
//   - cerca_sul_web: ricerca Google aggiornata (risultati, notizie, orari, prezzi, persone…)
//   - esegui_comando: fa agire il telefono tramite le abilità di Klark (chiamate, messaggi, sveglie, app…)
// Poi risponde a voce con parole sue. Se Gemini non risponde, Klark usa le sue regole come prima.

import { geminiCall } from './cloud.js';
import { richSystem, richMessages, cleanAnswer } from './ai.js';

const TOOLS = [
  {
    functionDeclarations: [
      {
        name: 'cerca_sul_web',
        description:
          "Cerca su Google informazioni aggiornate o che non conosci con certezza: risultati e calendari sportivi, notizie, meteo, prezzi, orari, eventi, persone, aziende, film, luoghi, statistiche. Usala SEMPRE invece di dire che non lo sai o che non puoi saperlo.",
        parameters: {
          type: 'OBJECT',
          properties: { domanda: { type: 'STRING', description: 'Cosa cercare, in italiano, precisa e completa (es. "risultati Coppa Italia 21 dicembre 2026").' } },
          required: ['domanda'],
        },
      },
      {
        name: 'mostra_codice',
        description:
          "Mostra all'utente del codice (programmi, script, pagine web, formule, query, configurazioni). Il codice NON va mai letto a voce: passalo qui completo e funzionante, poi a voce spiega in una o due frasi cosa fa e come usarlo.",
        parameters: {
          type: 'OBJECT',
          properties: {
            linguaggio: { type: 'STRING', description: 'Es. python, html, javascript, kotlin, sql, bash.' },
            nome_file: { type: 'STRING', description: 'Nome file adatto, es. "conta_righe.py" o "index.html".' },
            codice: { type: 'STRING', description: 'Il codice completo, pronto da copiare.' },
          },
          required: ['linguaggio', 'nome_file', 'codice'],
        },
      },
      {
        name: 'esegui_comando',
        description:
          "Fa agire il telefono dell'utente. Usala per: chiamare, mandare messaggi (WhatsApp, SMS, Telegram, Instagram), sveglie, timer, promemoria, volume, torcia, aprire app, musica, navigatore, note da ricordare, liste della spesa, impostazioni di Klark. Passa un comando in italiano semplice e completo, come lo direbbe una persona.",
        parameters: {
          type: 'OBJECT',
          properties: { comando: { type: 'STRING', description: 'Es. "manda un messaggio WhatsApp a papà con scritto arrivo alle otto", "metti la sveglia alle 7:30", "apri Instagram", "aggiungi latte alla lista della spesa".' } },
          required: ['comando'],
        },
      },
    ],
  },
];

const EXT = { python: 'py', py: 'py', javascript: 'js', js: 'js', typescript: 'ts', html: 'html', css: 'css', kotlin: 'kt', java: 'java', sql: 'sql', bash: 'sh', sh: 'sh', json: 'json', c: 'c', cpp: 'cpp', 'c++': 'cpp', csharp: 'cs', php: 'php', xml: 'xml' };

const AGENT_RULES = [
  'HAI DEGLI STRUMENTI. Per qualsiasi fatto attuale o che non sai con certezza usa cerca_sul_web e rispondi con i dati trovati (nomi, risultati, date): non dire mai che non puoi saperlo.',
  "Capisci anche le richieste indirette, come farebbe Jarvis con Tony Stark: \"qui è buio\" → accendi la torcia, \"non sento niente\" → alza il volume, \"mettiamo un po' d'atmosfera\" → metti musica, \"svegliami presto domani\" → chiedi l'ora e metti la sveglia. Agisci con esegui_comando e rispondi con una battuta elegante.",
  "Per agire sul telefono usa esegui_comando. Se mancano dati indispensabili (es. il testo del messaggio), chiedili prima con una domanda breve.",
  'Per pronostici e schedine: cerca prima il calendario della giornata e le notizie (classifica, forma, infortuni), poi dai per ogni partita un segno (1, X, 2, 1X, X2, Gol, Over…) con una breve motivazione. Ricorda che è un pronostico, non una certezza.',
  'Se ti chiedono del codice (script, programmi, pagine web, app, formule Excel, query) scrivilo completo e funzionante con lo strumento mostra_codice. A voce non leggere mai il codice: di\' solo cosa fa e come usarlo, in una o due frasi.',
  'Puoi anche creare: messaggi, auguri, poesie, ricette, piani, idee, riassunti, traduzioni, spiegazioni. Fallo direttamente, con stile.',
  'Le risposte vengono lette ad alta voce: niente elenchi puntati, simboli o markdown. Frasi naturali. Se il contenuto è lungo (una ricetta, una schedina), riassumi a voce l\'essenziale.',
].join('\n');

async function webSearch(api, domanda) {
  const now = new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const body = {
    systemInstruction: { parts: [{ text: `Oggi è ${now}. Cerca su Google e rispondi in italiano con i fatti precisi e aggiornati (nomi, risultati, date, numeri), in massimo 8 frasi. Se le fonti non sono d'accordo dillo.` }] },
    contents: [{ role: 'user', parts: [{ text: domanda }] }],
    tools: [{ google_search: {} }],
  };
  const r = await geminiCall(api, body);
  if (!r) return { errore: 'ricerca non disponibile in questo momento' };
  const cand = r.data.candidates && r.data.candidates[0];
  const text = ((cand && cand.content && cand.content.parts) || []).filter((p) => !p.thought).map((p) => p.text || '').join('').trim();
  const chunk = cand && cand.groundingMetadata && (cand.groundingMetadata.groundingChunks || []).find((c) => c.web);
  return { risultato: text || 'nessun risultato', fonte: chunk ? chunk.web.title : '', url: chunk ? chunk.web.uri : '' };
}

/**
 * Risponde alla frase con Gemini + strumenti.
 * runCommand(testo) esegue un comando con le regole di Klark e restituisce la risposta (o null).
 * Restituisce una risposta Klark { say, show?, ... } oppure null se Gemini non è disponibile.
 */
export async function agentHandle(api, text, runCommand) {
  const system = richSystem({ persona: api.persona, store: api.store, agent: true }) + '\n' + AGENT_RULES;
  const contents = richMessages(api.store, text).map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] }));
  let source = null;
  let lastCmd = null;
  let code = null;

  for (let step = 0; step < 4; step++) {
    const body = {
      systemInstruction: { parts: [{ text: system }] },
      contents,
      tools: TOOLS,
      generationConfig: { temperature: 0.8, maxOutputTokens: 8192 },
    };
    const r = await geminiCall(api, body);
    if (!r) return lastCmd; // Gemini non c'è: se ho già eseguito un comando, almeno riporto quello
    const cand = r.data.candidates && r.data.candidates[0];
    const parts = (cand && cand.content && cand.content.parts) || [];
    const calls = parts.filter((p) => p.functionCall);
    if (!calls.length) {
      let raw = parts.filter((p) => !p.thought).map((p) => p.text || '').join('\n');
      // codice scritto direttamente nel testo (```...```): lo tolgo dalla voce e lo mostro a parte
      const fence = raw.match(/```([\w+#.-]*)\n([\s\S]*?)```/);
      if (fence && !code) {
        code = { lang: fence[1] || '', name: 'codice.' + (EXT[(fence[1] || '').toLowerCase()] || 'txt'), text: fence[2].replace(/\s+$/, '') };
        raw = raw.replace(/```[\s\S]*?```/g, ' ');
      }
      let say = cleanAnswer(raw, { sentences: 8, chars: 1400 });
      if (!say && code) say = 'Ecco il codice, signore. Lo trova scritto qui sotto.';
      if (!say) return lastCmd;
      const reply = { say, show: source || (lastCmd && lastCmd.show) || { source: 'Klark · Gemini' }, expect: /\?\s*$/.test(say) };
      if (code) reply.code = code;
      if (lastCmd) for (const k of ['after', 'leaves', 'end']) if (lastCmd[k] !== undefined) reply[k] = lastCmd[k];
      return reply;
    }
    // il modello vuole usare degli strumenti: restituisco il suo turno così com'è (serve a Gemini) e i risultati
    contents.push({ role: 'model', parts });
    const responses = [];
    for (const c of calls) {
      const name = c.functionCall.name;
      const args = c.functionCall.args || {};
      let result;
      if (name === 'cerca_sul_web') {
        result = await webSearch(api, String(args.domanda || text));
        if (result.fonte) source = { source: result.fonte, url: result.url };
      } else if (name === 'mostra_codice') {
        code = { lang: String(args.linguaggio || ''), name: String(args.nome_file || 'codice.txt'), text: String(args.codice || '') };
        result = { esito: 'codice mostrato all\'utente: ora spiega a voce in breve cosa fa, senza leggerlo' };
      } else if (name === 'esegui_comando') {
        const cmd = await runCommand(String(args.comando || ''));
        if (!cmd) result = { esito: 'comando non riconosciuto: riformulalo in modo più semplice o chiedi chiarimenti' };
        else {
          lastCmd = cmd;
          // il comando ha bisogno di una risposta dell'utente (es. "che messaggio vuole mandare?"): lo chiedo direttamente
          if (cmd.pending) return cmd;
          result = { esito: cmd.say };
        }
      } else result = { errore: 'strumento sconosciuto' };
      responses.push({ functionResponse: { name, response: result } });
    }
    contents.push({ role: 'user', parts: responses });
  }
  return lastCmd;
}
