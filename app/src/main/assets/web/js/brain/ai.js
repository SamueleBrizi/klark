// Ponte verso il cervello IA locale (Qwen 2.5 sul telefono).
// Costruisce il "promemoria" per il modello: chi è Klark, cosa si è detto finora, i dati utili
// raccolti dalle abilità (partite, classifica, pagine web...) e la domanda dell'utente.

const MAX_CONTEXT_CHARS = 900; // prompt corti = risposte molto più veloci sul telefono

export function aiReady(api) {
  try {
    const s = api.platform.ai && api.platform.ai.status();
    return !!(s && s.installed);
  } catch (e) {
    return false;
  }
}

function history(store, n = 2) {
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
  for (const t of history(store)) p += `<|im_start|>${t.role}\n${t.text.slice(0, 160)}<|im_end|>\n`;
  p += `<|im_start|>user\n${question}<|im_end|>\n<|im_start|>assistant\n`;
  return p;
}

/** Ripulisce la risposta del modello per la voce. */
export function cleanAnswer(text) {
  let t = String(text || '')
    .split(/<\|im_end\|>|<\|im_start\|>|<\|endoftext\|>/)[0]
    .replace(/[*#_`>]+/g, '')
    .replace(/^\s*[-•]\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  const parts = t.match(/[^.!?]+[.!?]+(\s|$)/g) || [t];
  t = parts.slice(0, 4).join('').trim();
  if (t.length > 480) t = t.slice(0, 480).replace(/\s+\S*$/, '') + '…';
  return t;
}

const SENT = /[^.!?]+[.!?]+(?=\s|$)/g;

/**
 * Chiede al cervello IA. Appena il modello ha scritto due frasi complete (o ha finito) risponde:
 * così Klark inizia a parlare dopo pochi secondi invece di aspettare tutta la generazione.
 * Restituisce il testo, oppure null (IA assente, occupata o troppo lenta).
 */
export async function askAI(api, question, context, { timeoutMs = 20000, sentences = 2 } = {}) {
  if (!aiReady(api)) return null;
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

/** Riassume per il modello i dati dell'ultimo argomento (es. partite e classifica). */
export function contextFromLast(last) {
  if (!last || !last.extra) return '';
  try {
    return typeof last.extra === 'string' ? last.extra : JSON.stringify(last.extra).slice(0, MAX_CONTEXT_CHARS);
  } catch (e) {
    return '';
  }
}
