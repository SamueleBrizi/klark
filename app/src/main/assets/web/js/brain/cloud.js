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
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] })),
    generationConfig: { maxOutputTokens: maxTokens, temperature: 0.8, thinkingConfig: { thinkingBudget: 0 } },
  };
  if (useSearch) body.tools = [{ google_search: {} }];
  const models = s.geminiModel ? [s.geminiModel, ...GEMINI_MODELS.filter((m) => m !== s.geminiModel)] : GEMINI_MODELS;
  for (const model of models) {
    let r = await api.platform.httpPost(GEMINI_URL(model), JSON.stringify(body), { 'Content-Type': 'application/json', 'x-goog-api-key': key }, 30000);
    if (r && r.status === 400 && /thinking/i.test(r.body || '')) {
      delete body.generationConfig.thinkingConfig; // modello che non accetta l'opzione: riprovo senza
      r = await api.platform.httpPost(GEMINI_URL(model), JSON.stringify(body), { 'Content-Type': 'application/json', 'x-goog-api-key': key }, 30000);
    }
    if (r && (r.status === 404 || (r.status === 400 && /not found|not supported/i.test(r.body || '')))) { lastError = model + ': modello non disponibile'; continue; }
    if (r && r.status === 429 && useSearch) {
      // finite le ricerche Google gratuite: continuo senza ricerca
      down.search = Date.now() + 3600000;
      return askGemini(api, { system, messages, maxTokens, search: false });
    }
    if (r && (r.status === 0 || r.status === 500 || r.status === 503 || (r.status === 429 && !useSearch)) && model !== models[models.length - 1]) {
      lastError = model + ': ' + (r.status === 0 ? 'nessuna risposta in tempo' : 'sovraccarico');
      continue; // modello occupato: provo il prossimo
    }
    if (r && r.status === 400 && /system|instruction|developer/i.test(r.body || '') && body.systemInstruction) {
      // alcuni modelli (Gemma) non accettano le istruzioni di sistema: le metto nel primo messaggio
      const sys2 = body.systemInstruction.parts[0].text;
      delete body.systemInstruction;
      body.contents[0].parts[0].text = sys2 + '\n\n' + body.contents[0].parts[0].text;
      delete body.generationConfig.thinkingConfig;
      const r2 = await api.platform.httpPost(GEMINI_URL(model), JSON.stringify(body), { 'Content-Type': 'application/json', 'x-goog-api-key': key }, 30000);
      if (r2 && r2.ok) r = r2;
    }
    if (!r || !r.ok) {
      let msg = '';
      try { msg = JSON.parse(r.body).error.message; } catch (e) { msg = (r && (r.error || r.body)) || ''; }
      lastError = `${model}: ${r ? 'errore ' + r.status : 'nessuna risposta'}${msg ? ' – ' + String(msg).slice(0, 160) : ''}`;
      down.gemini = Date.now() + (r && r.status === 429 ? 60000 : r && (r.status === 400 || r.status === 403) ? 600000 : 30000);
      return null;
    }
    try {
      const data = JSON.parse(r.body);
      const cand = data.candidates && data.candidates[0];
      const text = ((cand && cand.content && cand.content.parts) || []).map((p) => p.text || '').join('').trim();
      if (!text) return null;
      if (s.geminiModel !== model) api.store.set('geminiModel', model);
      const chunk = cand.groundingMetadata && (cand.groundingMetadata.groundingChunks || []).find((c) => c.web);
      return { text, brain: 'gemini', source: chunk ? { title: chunk.web.title, url: chunk.web.uri } : null };
    } catch (e) {
      return null;
    }
  }
  return null;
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
