// Ponte verso il cervello IA locale (Qwen 2.5 sul telefono).
// Costruisce il "promemoria" per il modello: chi è Klark, cosa si è detto finora, i dati utili
// raccolti dalle abilità (partite, classifica, pagine web...) e la domanda dell'utente.

const MAX_CONTEXT_CHARS = 2200;

export function aiReady(api) {
  try {
    const s = api.platform.ai && api.platform.ai.status();
    return !!(s && s.installed);
  } catch (e) {
    return false;
  }
}

function history(store, n = 6) {
  const log = store.data.log.slice(-n - 1, -1); // escludo la frase appena detta (è la domanda)
  return log.map((e) => ({ role: e.role === 'user' ? 'user' : 'assistant', text: e.text }));
}

/** Prompt in formato chat di Qwen (ChatML). */
export function buildPrompt({ persona, store, question, context }) {
  const now = new Date();
  const h = persona.H();
  const name = store.settings.userName ? ` ${store.settings.userName}` : '';
  const sys =
    `Sei Klark, l'assistente personale vocale${name ? ' di' + name : ''}, nello stile di Jarvis di Iron Man: ` +
    `intelligente, sicuro di sé, cortese, con un filo di ironia elegante. Dai del lei all'utente e lo chiami "${h}". ` +
    `Rispondi SEMPRE in italiano corretto e naturale, come in una conversazione a voce: frasi brevi, massimo tre, ` +
    `niente elenchi, niente simboli, niente emoji, niente markdown. Ragiona sul contesto e sulle informazioni fornite; ` +
    `se ti chiedono un parere, dallo con convinzione spiegando brevemente il perché. Se un'informazione non c'è, dillo ` +
    `invece di inventare. Oggi è ${now.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, ` +
    `sono le ${now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}.` +
    (store.settings.city ? ` L'utente vive a ${store.settings.city}.` : '') +
    (store.data.notes && store.data.notes.length ? `\nCose che sai dell'utente (usale quando servono): ${store.data.notes.slice(-15).map((n) => n.text).join('; ')}.` : '') +
    (context ? `\n\nInformazioni utili:\n${String(context).slice(0, MAX_CONTEXT_CHARS)}` : '');
  let p = `<|im_start|>system\n${sys}<|im_end|>\n`;
  for (const t of history(store)) p += `<|im_start|>${t.role}\n${t.text.slice(0, 400)}<|im_end|>\n`;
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

/** Chiede al cervello IA. Restituisce il testo o null. */
export async function askAI(api, question, context) {
  if (!aiReady(api)) return null;
  const prompt = buildPrompt({ persona: api.persona, store: api.store, question, context });
  const r = await api.platform.ai.ask(prompt);
  if (!r || !r.ok) return null;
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
