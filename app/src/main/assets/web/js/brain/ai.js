// Ponte verso il cervello IA locale (Qwen 2.5 sul telefono).
// Costruisce il "promemoria" per il modello: chi è Klark, cosa si è detto finora, i dati utili
// raccolti dalle abilità (partite, classifica, pagine web...) e la domanda dell'utente.

import { cloudAsk, cloudConfigured } from './cloud.js';

const MAX_CONTEXT_CHARS = 900; // prompt corti = risposte molto più veloci sul telefono

function localReady(api) {
  try {
    const s = api.platform.ai && api.platform.ai.status();
    return !!(s && s.installed);
  } catch (e) {
    return false;
  }
}

/** C'è almeno un cervello IA: PC, Gemini o quello sul telefono. */
export function aiReady(api) {
  return cloudConfigured(api.store) || localReady(api);
}

/** Istruzioni per i cervelli potenti (PC / Gemini): qui possiamo chiedere molto di più che al modello piccolo. */
export function richSystem({ persona, store, context, agent = false }) {
  const now = new Date();
  const h = persona.H();
  const s = store.settings;
  return [
    `Sei Klark, l'assistente vocale personale dell'utente, in stile J.A.R.V.I.S. di Iron Man: brillante, sicuro di sé, cortese, con un'ironia elegante e un pizzico di sarcasmo affettuoso.`,
    `Dai del lei e chiami l'utente "${h}"${s.userName ? ` (si chiama ${s.userName})` : ''}.`,
    `Parli: le tue risposte vengono lette ad alta voce. Quindi italiano naturale e scorrevole, niente elenchi, simboli, emoji, markdown o link.`,
    `Di solito una o due frasi; fino a cinque solo se ti chiedono di spiegare, raccontare o ragionare. Vai dritto al punto.`,
    `Sei arguto: cogli l'ironia, le battute, i doppi sensi e i giochi di parole e rispondi a tono. Con gli indovinelli ragiona e scherza.`,
    `Segui il filo della conversazione: frasi brevi come "e domani?" o "perché?" si riferiscono a quello di cui si stava parlando.`,
    `Se ti chiedono un parere, dallo con convinzione e una motivazione. Se non sai una cosa, dillo con onestà invece di inventare.`,
    `Non dire mai di essere un modello di Google o di altre aziende: sei Klark.` + (agent ? '' : ` Non puoi aprire app o mandare messaggi da qui: se te lo chiedono, invita a dirlo come comando.`),
    `Oggi è ${now.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, ore ${now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}.`,
    s.city ? `L'utente vive a ${s.city}.` : '',
    store.data.notes && store.data.notes.length ? `Cose che sai di lui: ${store.data.notes.slice(-15).map((n) => n.text).join('; ').slice(0, 900)}.` : '',
    context ? `Dati utili per rispondere:\n${String(context).slice(0, 4000)}` : '',
  ].filter(Boolean).join('\n');
}

export function richMessages(store, question) {
  const log = store.data.log.slice(-13, -1).map((e) => ({ role: e.role === 'user' ? 'user' : 'assistant', text: String(e.text).slice(0, 600) }));
  while (log.length && log[0].role !== 'user') log.shift(); // Gemini vuole che si parta dall'utente
  const msgs = [];
  for (const m of log) {
    if (msgs.length && msgs[msgs.length - 1].role === m.role) msgs[msgs.length - 1].text += ' ' + m.text;
    else msgs.push({ ...m });
  }
  if (msgs.length && msgs[msgs.length - 1].role === 'user') msgs.pop();
  msgs.push({ role: 'user', text: question });
  return msgs;
}

/** Prova i cervelli potenti. Restituisce { text, source? } già ripulito, oppure null. */
async function askCloud(api, question, context, { search = false, sentences = 5 } = {}) {
  if (!cloudConfigured(api.store)) return null;
  const r = await cloudAsk(api, { system: richSystem({ persona: api.persona, store: api.store, context }), messages: richMessages(api.store, question), search });
  if (!r) return null;
  const text = cleanAnswer(r.text, { sentences, chars: 900 });
  return text ? { text, source: r.source } : null;
}

function history(store, n = 4) {
  const log = store.data.log.slice(-n - 1, -1); // escludo la frase appena detta (è la domanda)
  return log.map((e) => ({ role: e.role === 'user' ? 'user' : 'assistant', text: e.text }));
}

/** Prompt in formato chat di Qwen (ChatML). */
export function buildPrompt({ persona, store, question, context }) {
  const now = new Date();
  const h = persona.H();
  const name = store.settings.userName ? ` ${store.settings.userName}` : '';
  const sys =
    `Sei Klark, assistente vocale in stile Jarvis: intelligente, sicuro, cortese, ironico. Dai del lei e chiami l'utente "${h}"${name ? ` (si chiama${name})` : ''}. ` +
    `Rispondi in italiano parlato, MASSIMO due frasi brevi, senza elenchi né simboli. Se ti chiedono un parere, dallo con convinzione e un perché. Non inventare fatti. ` +
    `Oggi è ${now.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}, ore ${now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}.` +
    (store.settings.city ? ` Vive a ${store.settings.city}.` : '') +
    (store.data.notes && store.data.notes.length ? ` Sai di lui: ${store.data.notes.slice(-6).map((n) => n.text).join('; ').slice(0, 300)}.` : '') +
    (context ? `\nDati: ${String(context).slice(0, MAX_CONTEXT_CHARS)}` : '');
  let p = `<|im_start|>system\n${sys}<|im_end|>\n`;
  // due esempi di come deve parlare Klark: naturale, breve, con personalità
  p += `<|im_start|>user\nche ne pensi della pizza con l'ananas?<|im_end|>\n<|im_start|>assistant\nDomanda pericolosa, ${h}. Io resto fedele alla margherita: certe tradizioni non si toccano. Lei da che parte sta?<|im_end|>\n`;
  p += `<|im_start|>user\nsono un po' giù oggi<|im_end|>\n<|im_start|>assistant\nMi dispiace, ${h}. Vuole raccontarmi cosa è successo? A volte parlarne alleggerisce.<|im_end|>\n`;
  for (const t of history(store)) p += `<|im_start|>${t.role}\n${t.text.slice(0, 160)}<|im_end|>\n`;
  p += `<|im_start|>user\n${question}<|im_end|>\n<|im_start|>assistant\n`;
  return p;
}

/** Ripulisce la risposta del modello per la voce. */
export function cleanAnswer(text, { sentences = 4, chars = 480 } = {}) {
  let t = String(text || '')
    .split(/<\|im_end\|>|<\|im_start\|>|<\|endoftext\|>/)[0]
    .replace(/[*#_`>]+/g, '')
    .replace(/^\s*[-•]\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  const parts = t.match(/[^.!?]+[.!?]+(\s|$)/g) || [t];
  t = parts.slice(0, sentences).join('').trim();
  if (t.length > chars) t = t.slice(0, chars).replace(/\s+\S*$/, '') + '…';
  return t;
}

const SENT = /[^.!?]+[.!?]+(?=\s|$)/g;

/**
 * Chiede al cervello IA. Appena il modello ha scritto due frasi complete (o ha finito) risponde:
 * così Klark inizia a parlare dopo pochi secondi invece di aspettare tutta la generazione.
 * Restituisce il testo, oppure null (IA assente, occupata o troppo lenta).
 */
export async function askAI(api, question, context, { timeoutMs = 20000, sentences = 2, search = false } = {}) {
  const c = await askCloud(api, question, context, { search, sentences: Math.max(sentences, 3) });
  if (c) return c.text;
  if (!localReady(api)) return null;
  const prompt = buildPrompt({ persona: api.persona, store: api.store, question, context });
  let early = null;
  let earlyResolve;
  const earlyP = new Promise((r) => (earlyResolve = r));
  const onPartial = (text) => {
    if (early) return;
    const clean = String(text).split(/<\|im_end\|>|<\|im_start\|>/)[0];
    const s = clean.match(SENT) || [];
    if (s.length >= sentences && s.join('').trim().length >= 40) {
      early = s.slice(0, sentences).join('').trim();
      earlyResolve({ ok: true, text: early, early: true });
    }
  };
  const r = await Promise.race([api.platform.ai.ask(prompt, onPartial, timeoutMs), earlyP]);
  if (r && r.early && api.platform.ai.cancel) api.platform.ai.cancel(); // il resto non serve
  if (!r || !r.ok) {
    if (r && r.error === 'timeout' && api.platform.ai.cancel) api.platform.ai.cancel();
    return null;
  }
  const t = cleanAnswer(r.text);
  return t || null;
}

/**
 * Versione "a flusso": restituisce { first, more } appena il modello ha scritto la PRIMA frase.
 * `more` è una promessa con il resto della risposta (o null), che Klark dice subito dopo.
 * Così anche i ragionamenti lunghi iniziano a essere detti dopo pochi secondi.
 */
export async function askAIStream(api, question, context, { firstTimeoutMs = 15000, totalTimeoutMs = 45000, maxSentences = 4, search = false } = {}) {
  const c = await askCloud(api, question, context, { search });
  if (c) {
    // il cervello potente risponde tutto in una volta: dico subito la prima frase e poi il resto
    const parts = (c.text.match(SENT) || [c.text]).map((x) => x.trim());
    const first = parts.length > 2 ? parts.slice(0, 2).join(' ') : c.text;
    const rest = parts.length > 2 ? parts.slice(2).join(' ') : null;
    return { first, more: Promise.resolve(rest), source: c.source };
  }
  if (!localReady(api)) return null;
  const prompt = buildPrompt({ persona: api.persona, store: api.store, question, context }).replace('MASSIMO due frasi brevi', 'massimo quattro frasi brevi');
  let firstResolve;
  const firstP = new Promise((r) => (firstResolve = r));
  let first = null;
  const onPartial = (text) => {
    if (first) return;
    const clean = String(text).split(/<\|im_end\|>|<\|im_start\|>/)[0];
    const s = clean.match(SENT) || [];
    if (s.length >= 1 && s[0].trim().length >= 20) {
      first = s[0].trim();
      firstResolve(first);
    }
  };
  const all = api.platform.ai.ask(prompt, onPartial, totalTimeoutMs);
  const got = await Promise.race([firstP, all.then((r) => (r && r.ok ? cleanAnswer(r.text) : null)), new Promise((r) => setTimeout(() => r(null), firstTimeoutMs))]);
  if (!got) {
    if (api.platform.ai.cancel) api.platform.ai.cancel();
    return null;
  }
  if (!first) return { first: cleanAnswer(got), more: Promise.resolve(null) }; // risposta breve: già completa
  const firstClean = cleanAnswer(first);
  const more = all.then((r) => {
    if (!r || !r.ok) return null;
    const full = String(r.text).split(/<\|im_end\|>|<\|im_start\|>/)[0].replace(/[*#_`>]+/g, '').replace(/\s+/g, ' ').trim();
    const sentences = (full.match(SENT) || []).map((x) => x.trim()).slice(1, maxSentences);
    const rest = sentences.join(' ').trim();
    return rest || null;
  });
  return { first: firstClean, more };
}

/** Riassume per il modello i dati dell'ultimo argomento (es. partite e classifica). */
export function contextFromLast(last) {
  if (!last || !last.extra) return '';
  try {
    return typeof last.extra === 'string' ? last.extra : JSON.stringify(last.extra).slice(0, MAX_CONTEXT_CHARS);
  } catch (e) {
    return '';
  }
}
