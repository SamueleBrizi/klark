// Cervelli potenti esterni al telefono, in ordine di preferenza:
//   1) il PC di casa con Ollama (gratis, privato, nessuna IA di altre aziende)
//   2) Google Gemini con chiave gratuita (molto intelligente, cerca anche su Google)
// Se nessuno dei due risponde, ai.js usa il cervello sul telefono.
// Qui arrivano solo la domanda e il contesto della conversazione: contatti e messaggi restano sul telefono.

// Se uno è sovraccarico passo al successivo
const GEMINI_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemma-3-27b-it'];
// la chiave va nell'intestazione: funziona sia con le chiavi vecchie (AIza...) sia con le nuove (AQ....)
const GEMINI_URL = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

// Se un cervello fallisce lo salto per un po', così Klark non resta ad aspettare.
const down = { pc: 0, gemini: 0, search: 0 };
let lastUsed = '';
let lastError = '';

export function cloudConfigured(store) {
  const s = store.settings;
  return !!((s.geminiKey && s.geminiKey.trim()) || (s.pcUrl && s.pcUrl.trim()));
}

export function lastBrain() {
  return lastUsed;
}

function pcBase(url) {
  let u = String(url || '').trim().replace(/\/+$/, '');
  if (!u) return '';
  if (!/^https?:\/\//.test(u)) u = 'http://' + u;
  if (!/:\d+$/.test(u.replace(/^https?:\/\//, ''))) u += ':11434';
  return u;
}

async function askPC(api, { system, messages, maxTokens }) {
  const s = api.store.settings;
  const base = pcBase(s.pcUrl);
  if (!base || Date.now() < down.pc) return null;
  const body = {
    model: (s.pcModel || 'qwen2.5:7b').trim(),
    stream: false,
    options: { num_predict: maxTokens, temperature: 0.7 },
    messages: [{ role: 'system', content: system }, ...messages.map((m) => ({ role: m.role, content: m.text }))],
  };
  const r = await api.platform.httpPost(base + '/api/chat', JSON.stringify(body), { 'Content-Type': 'application/json' }, 25000);
  if (!r || !r.ok) {
    down.pc = Date.now() + 120000;
    return null;
  }
  try {
    const t = JSON.parse(r.body).message.content;
    return t ? { text: t, brain: 'pc' } : null;
  } catch (e) {
    return null;
  }
}

async function askGemini(api, { system, messages, maxTokens, search }) {
  const s = api.store.settings;
  const key = (s.geminiKey || '').replace(/\s+/g, '');
  if (!key || Date.now() < down.gemini) return null;
  const useSearch = search && Date.now() >= down.search;
  const contents = messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] }));
  // Tre formati della stessa richiesta, dal più completo al più semplice: se Google rifiuta (errore 400)
  // provo il successivo. Il limite di lunghezza è alto perché i modelli che "ragionano" lo consumano
  // pensando: la brevità la ottengo dalle istruzioni e da cleanAnswer.
  const variants = [
    () => {
      const b = { systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { maxOutputTokens: 2048, temperature: 0.8 } };
      if (useSearch) b.tools = [{ google_search: {} }];
      return b;
    },
    () => ({ systemInstruction: { parts: [{ text: system }] }, contents }),
    () => {
      const c = JSON.parse(JSON.stringify(contents));
      c[0].parts[0].text = system + '\n\n---\n\n' + c[0].parts[0].text;
      return { contents: c };
    },
  ];
  const models = s.geminiModel ? [s.geminiModel, ...GEMINI_MODELS.filter((m) => m !== s.geminiModel)] : GEMINI_MODELS;
  const errs = [];
  for (const model of models) {
    for (let v = 0; v < variants.length; v++) {
      const body = variants[v]();
      const r = await api.platform.httpPost(GEMINI_URL(model), JSON.stringify(body), { 'Content-Type': 'application/json', 'x-goog-api-key': key }, 30000);
      let msg = '';
      try { msg = JSON.parse(r.body).error.message; } catch (e) { msg = (r && r.error) || ''; }
      const code = r ? r.status : 0;
      if (r && r.ok) {
        try {
          const data = JSON.parse(r.body);
          const cand = data.candidates && data.candidates[0];
          const text = ((cand && cand.content && cand.content.parts) || []).filter((p) => !p.thought).map((p) => p.text || '').join('').trim();
          if (text) {
            if (s.geminiModel !== model) api.store.set('geminiModel', model);
            const chunk = cand.groundingMetadata && (cand.groundingMetadata.groundingChunks || []).find((c) => c.web);
            lastError = '';
            return { text, brain: 'gemini', source: chunk ? { title: chunk.web.title, url: chunk.web.uri } : null };
          }
          errs.push(`${model}: risposta vuota (${(cand && cand.finishReason) || 'nessun motivo'})`);
        } catch (e) {
          errs.push(`${model}: risposta illeggibile`);
        }
        break; // risposta vuota: provo un altro modello
      }
      if (code === 401 || code === 403 || /API key|API_KEY/i.test(msg)) {
        // la chiave non va: inutile provare altri modelli
        lastError = `Chiave rifiutata (errore ${code}): ${String(msg).slice(0, 140)}`;
        down.gemini = Date.now() + 120000;
        return null;
      }
      if (code === 429 && useSearch && v === 0) {
        // finite le ricerche Google gratuite: rifaccio tutto senza ricerca
        down.search = Date.now() + 3600000;
        return askGemini(api, { system, messages, maxTokens, search: false });
      }
      errs.push(`${model}${v ? ' (formato ' + (v + 1) + ')' : ''}: errore ${code}${msg ? ' – ' + String(msg).slice(0, 90) : ''}`);
      if (code === 400) continue; // richiesta rifiutata: provo un formato più semplice
      break; // non disponibile, sovraccarico o senza risposta: passo al modello successivo
    }
  }
  lastError = errs.slice(-3).join(' | ');
  down.gemini = Date.now() + 20000;
  return null;
}

/**
 * Chiamata "grezza" a Gemini con una richiesta già pronta (usata dall'agente: strumenti, ricerca).
 * Prova i modelli in ordine; se Google rifiuta la richiesta (400) riprova senza le opzioni extra.
 * Restituisce { data, model } oppure null (motivo in lastError).
 */
export async function geminiCall(api, body, { timeout = 30000 } = {}) {
  const s = api.store.settings;
  const key = (s.geminiKey || '').replace(/\s+/g, '');
  if (!key || Date.now() < down.gemini) return null;
  if (api.platform.online && !api.platform.online()) return null;
  const models = s.geminiModel ? [s.geminiModel, ...GEMINI_MODELS.filter((m) => m !== s.geminiModel)] : GEMINI_MODELS;
  const errs = [];
  for (const model of models) {
    let b = body;
    for (let attempt = 0; attempt < 2; attempt++) {
      const r = await api.platform.httpPost(GEMINI_URL(model), JSON.stringify(b), { 'Content-Type': 'application/json', 'x-goog-api-key': key }, timeout);
      const code = r ? r.status : 0;
      let msg = '';
      try { msg = JSON.parse(r.body).error.message; } catch (e) { msg = (r && r.error) || ''; }
      if (r && r.ok) {
        try {
          const data = JSON.parse(r.body);
          if (s.geminiModel !== model) api.store.set('geminiModel', model);
          lastUsed = 'gemini';
          return { data, model };
        } catch (e) { errs.push(model + ': risposta illeggibile'); break; }
      }
      if (code === 401 || code === 403 || /API key|API_KEY/i.test(msg)) {
        lastError = `Chiave rifiutata (errore ${code}): ${String(msg).slice(0, 140)}`;
        down.gemini = Date.now() + 120000;
        return null;
      }
      errs.push(`${model}: errore ${code}${msg ? ' – ' + String(msg).slice(0, 90) : ''}`);
      if (code === 400 && attempt === 0 && b.generationConfig) {
        b = { ...b };
        delete b.generationConfig; // riprovo con la richiesta più semplice
        continue;
      }
      break;
    }
    if (errs.length && /errore 400/.test(errs[errs.length - 1]) && body.tools && body.tools.some((t) => t.functionDeclarations)) continue;
  }
  lastError = errs.slice(-3).join(' | ');
  return null;
}

export function geminiError() {
  return lastError;
}

/**
 * Chiede ai cervelli esterni. `messages` = [{role:'user'|'assistant', text}], l'ultimo è la domanda.
 * Restituisce { text, brain, source? } oppure null.
 */
export async function cloudAsk(api, { system, messages, maxTokens = 400, search = false }) {
  if (!cloudConfigured(api.store)) return null;
  if (api.platform.online && !api.platform.online()) return null;
  // per le domande che richiedono notizie aggiornate preferisco Gemini (cerca su Google)
  const order = search ? [askGemini, askPC] : [askPC, askGemini];
  for (const fn of order) {
    try {
      const r = await fn(api, { system, messages, maxTokens, search });
      if (r) {
        lastUsed = r.brain;
        return r;
      }
    } catch (e) {
      /* passo al successivo */
    }
  }
  return null;
}

/** Prova di collegamento dalle impostazioni. */
export async function testBrain(api, which) {
  const msg = [{ role: 'user', text: 'Presentati in una frase.' }];
  const sys = 'Sei Klark, assistente vocale. Rispondi in italiano.';
  if (which === 'pc') {
    down.pc = 0;
    return askPC(api, { system: sys, messages: msg, maxTokens: 60 });
  }
  down.gemini = 0;
  lastError = '';
  if (!(api.store.settings.geminiKey || '').trim()) return { error: 'manca la chiave' };
  const r = await askGemini(api, { system: sys, messages: msg, maxTokens: 60, search: false });
  return r || { error: lastError || 'risposta vuota' };
}
