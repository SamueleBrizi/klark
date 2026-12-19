// Memoria a lungo termine: "ricordati che ho parcheggiato in via Roma" -> "dove ho parcheggiato?"
// Le note restano salvate sul telefono.

import { stems, isYes, isNo, capFirst } from '../brain/text.js';
import { parseClock, parseDuration } from '../brain/numbers.js';
import { forgetLearned, learnedList } from '../brain/learn.js';
import { aiReady, askAI } from '../brain/ai.js';

// Cose che l'utente racconta di sé: Klark le memorizza da solo per conoscerlo sempre meglio
const FACT_RE = /^(?:io\s+)?(?:mi piace|mi piacciono|adoro|amo|odio|detesto|non sopporto|preferisco|il mio .+ preferit[oa] e|la mia .+ preferit[oa] e|sono (?:tifoso|tifosa|appassionato|appassionata|allergico|allergica|vegetariano|vegano)|tifo|lavoro (?:come|a|da|in|per)|faccio (?:il|la|lo) |ho (?:un|una|due|tre) (?:cane|gatto|figli\w*|figlia|figlio|fratell\w*|sorell\w*|macchina|moto)|mia moglie|mio marito|la mia ragazza|il mio ragazzo|mio figlio|mia figlia|il mio compleanno e|sono nato|sono nata)\b/;

const RECALL_RE =
  /(?:(?:cosa|che cosa) ti (?:ho detto|avevo detto|ho chiesto di ricordare)|ti ricordi|cosa ricordi|ricordi (?:cosa|dove|quando|chi|che|il|la|le|i)|dove ho (?:messo|parcheggiato|lasciato)|dov'e (?:la mia|il mio)|dove sono (?:le mie|i miei)|qual e (?:il|la) (?:mio|mia)|quando (?:e|ho) (?:il mio|la mia)|cosa sai di me|le mie note|leggi (?:le )?(?:mie )?note|elenca (?:le )?note)/;
const SAVE_RE = /^(?:ricordati|ricordami|ricorda|tieni a mente|segnati|segna|annotati|annota|prendi nota|memorizza|salvati|salva)\s+(?:che\s+|di\s+)?(.+)$/i;
const FORGET_ALL_RE = /^(?:dimentica|cancella|elimina|svuota)\s+(?:tutt[eoi]\s+)?(?:le (?:mie )?note|la memoria|tutto|i ricordi|quello che ti ho detto)/;
const FORGET_LAST_RE = /^(?:dimentica|cancella|elimina)\s+l'ultima (?:nota|cosa)/;

/** Trasforma la nota in terza persona per la risposta: "ho parcheggiato" -> "ha parcheggiato" */
function third(text) {
  return text
    .replace(/\bho\b/gi, 'ha')
    .replace(/\bsono\b/gi, 'è')
    .replace(/\bdevo\b/gi, 'deve')
    .replace(/\bvoglio\b/gi, 'vuole')
    .replace(/\bposso\b/gi, 'può')
    .replace(/\bmio\b/gi, 'suo')
    .replace(/\bmia\b/gi, 'sua')
    .replace(/\bmiei\b/gi, 'suoi')
    .replace(/\bmie\b/gi, 'sue')
    .replace(/\bio\s+/gi, '');
}

function phrase(note) {
  const t = note.text.replace(/[.]+$/, '');
  const first = t.split(/\s+/)[0].toLowerCase();
  if (/(are|ere|ire|rre)$/.test(first)) return `Mi ha chiesto di ricordarle di ${t}.`;
  return `Mi ha detto che ${third(t)}.`;
}

function ago(ts) {
  const d = Math.round((Date.now() - ts) / 86400000);
  if (d <= 0) return 'oggi';
  if (d === 1) return 'ieri';
  return `${d} giorni fa`;
}

export default {
  id: 'memory',

  match(u) {
    if (/^(?:dimentica|cancella|azzera)\s+(?:tutto\s+)?(?:quello che hai imparato|cio che hai imparato|le cose imparate|l'apprendimento)/.test(u.text)) return { score: 0.95, intent: 'forgetLearned', slots: {} };
    if (/\b(cosa hai imparato|che cosa hai imparato|cosa hai appreso)\b/.test(u.text)) return { score: 0.95, intent: 'listLearned', slots: {} };
    if (FACT_RE.test(u.text) && u.words.length >= 3) return { score: 0.8, intent: 'fact', slots: { text: u.lite.replace(/[.!]+$/, '') } };
    if (FORGET_LAST_RE.test(u.text)) return { score: 0.92, intent: 'forgetLast', slots: {} };
    if (FORGET_ALL_RE.test(u.text)) return { score: 0.92, intent: 'forgetAll', slots: {} };
    if (RECALL_RE.test(u.text)) return { score: 0.9, intent: 'recall', slots: {} };
    const m = u.lite.match(SAVE_RE);
    if (m && m[1].trim().split(/\s+/).length >= 2) return { score: 0.9, intent: 'save', slots: { text: m[1].trim() } };
    return null;
  },

  async run(m, u, api) {
    const notes = api.store.data.notes;

    if (m.intent === 'save') {
      let text = m.slots.text.replace(/[.!]+$/, '');
      // Con un orario diventa un promemoria vero e proprio (sveglia con etichetta)
      const clock = parseClock(u.text);
      const dur = /\b(tra|fra)\b/.test(u.text) ? parseDuration(u.text) : null;
      const label = text
        .replace(/\s*\b(?:alle|per le|verso le)\s+[\w:.' ]+$/i, '')
        .replace(/\s*\b(?:tra|fra)\s+[\w' ]+$/i, '')
        .trim();
      if (clock) {
        const r = await api.platform.device.alarm(clock.h, clock.m, capFirst(label));
        api.store.addNote(text);
        if (r && r.ok) return { say: `D'accordo, alle ${clock.h}:${String(clock.m).padStart(2, '0')} le ricorderò: ${label}.` };
        return { say: `Annotato, {h}. Non sono riuscito a impostare l'avviso, ma la nota è salvata.` };
      }
      if (dur) {
        const r = await api.platform.device.timer(dur, capFirst(label));
        api.store.addNote(text);
        if (r && r.ok) return { say: `Ricevuto. Tra poco le ricorderò: ${label}.` };
      }
      api.store.addNote(text);
      return { say: api.persona.pick(['Annotato, {h}.', 'Memorizzato.', 'Lo terrò a mente, {h}.']) };
    }

    if (m.intent === 'recall') {
      if (!notes.length) return { say: 'Non ho ancora nessuna nota, {h}. Mi dica "ricordati che..." e terrò tutto a mente.' };
      if (/\bcosa sai di me\b/.test(u.text)) {
        const s = api.store.settings;
        let say = s.userName ? `So che si chiama ${s.userName}` : 'So che preferisce essere chiamato ' + api.persona.H();
        if (s.city) say += ` e che vive a ${s.city}`;
        say += `. Ho ${notes.length} ${notes.length === 1 ? 'nota' : 'note'} in memoria.`;
        return { say };
      }
      const listAll = /\b(le mie note|leggi (?:le )?(?:mie )?note|elenca (?:le )?note)\b|^cosa ricordi$/.test(u.text);
      const q = listAll
        ? []
        : stems(u.text.replace(/(?:cosa|che cosa) ti (?:ho detto|avevo detto|ho chiesto di ricordare)|ti ricordi|cosa ricordi|ricordi/g, ' '));
      if (!q.length) {
        const lastThree = notes.slice(-3).reverse();
        return { say: `Ecco le ultime note: ${lastThree.map((n) => n.text).join('; ')}.` };
      }
      let best = null;
      let bestScore = 0;
      for (const n of notes) {
        const ns = stems(n.text);
        const s = q.filter((x) => ns.some((y) => y.startsWith(x) || x.startsWith(y))).length;
        if (s > bestScore || (s === bestScore && s > 0 && n.ts > best.ts)) {
          best = n;
          bestScore = s;
        }
      }
      if (!best) return { say: 'Su questo non ho nulla in memoria, {h}.' };
      return { say: `${phrase(best)} Me l'ha detto ${ago(best.ts)}.` };
    }

    if (m.intent === 'fact') {
      api.store.addNote(m.slots.text);
      if (aiReady(api)) {
        const ans = await askAI(api, u.raw, 'Hai appena memorizzato questa informazione sull\'utente. Rispondi in modo naturale e personale, mostrando che l\'hai capita.');
        if (ans) return { say: ans, expect: true };
      }
      return { say: api.persona.pick(['Me lo segno, {h}: è bello conoscerla meglio.', 'Annotato. Ne terrò conto.', 'Interessante, me lo ricorderò.']), expect: true };
    }
    if (m.intent === 'listLearned') {
      const L = learnedList(api.store);
      if (!L.length) return { say: 'Per ora nulla di nuovo, {h}. Se sbaglio mi dica «intendevo…» e imparo.' };
      const ex = L.slice(0, 3).map((e) => `«${e.p}» vuol dire «${e.c}»`).join('; ');
      return { say: `Ho imparato ${L.length} modi di dire suoi. Gli ultimi: ${ex}.` };
    }
    if (m.intent === 'forgetLearned') {
      forgetLearned(api.store);
      return { say: 'Ho azzerato quello che avevo imparato, {h}.' };
    }
    if (m.intent === 'forgetLast') {
      if (!notes.length) return { say: 'Non c’è nulla da dimenticare, {h}.' };
      const n = notes.pop();
      api.store.save();
      return { say: `Ho dimenticato: ${n.text}.` };
    }

    if (m.intent === 'forgetAll') {
      return { say: `Vuole davvero che cancelli tutte le ${notes.length} note?`, expect: true, pending: { kind: 'confirmForget' } };
    }
    return null;
  },

  async resume(u, p, api) {
    if (p.kind !== 'confirmForget') return null;
    if (isYes(u.text)) {
      api.store.clearNotes();
      return { say: 'Memoria svuotata, {h}.' };
    }
    if (isNo(u.text)) return { say: 'Bene, non tocco nulla.' };
    return null;
  },
};
