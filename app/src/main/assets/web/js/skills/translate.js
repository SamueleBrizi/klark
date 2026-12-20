// Traduzioni: "come si dice buongiorno in inglese", "traduci ti amo in spagnolo",
// "cosa vuol dire thank you". Servizio gratuito MyMemory, nessuna chiave.

const LANGS = {
  inglese: 'en', spagnolo: 'es', francese: 'fr', tedesco: 'de', portoghese: 'pt', russo: 'ru', cinese: 'zh', giapponese: 'ja',
  arabo: 'ar', olandese: 'nl', greco: 'el', polacco: 'pl', rumeno: 'ro', turco: 'tr', albanese: 'sq', ucraino: 'uk', coreano: 'ko',
  svedese: 'sv', napoletano: 'it', siciliano: 'it', latino: 'la',
};
const L = Object.keys(LANGS).join('|');

export default {
  id: 'translate',

  match(u) {
    const t = u.text;
    let m = t.match(new RegExp(`^(?:come si dice|come si scrive|come dico|traduci(?:mi)?|traduzione di)\\s+(.+?)\\s+(?:in|nella lingua)\\s+(${L})$`));
    if (m) return { score: 0.95, intent: 'to', slots: { text: m[1].replace(/^["'«]|["'»]$/g, ''), lang: m[2] } };
    m = t.match(new RegExp(`^(?:come si dice|traduci)\\s+(?:in\\s+)?(${L})\\s+(.+)$`));
    if (m) return { score: 0.95, intent: 'to', slots: { text: m[2], lang: m[1] } };
    m = t.match(/^(?:cosa vuol dire|che vuol dire|cosa significa|che significa|traduci(?:mi)?)\s+(.+?)(?:\s+in italiano)?$/);
    if (m && /[a-z]/.test(m[1]) && /\b(in italiano|traduci)\b|^(?:cosa|che) (?:vuol dire|significa) [a-z]+(?: [a-z]+){0,4}$/.test(t)) {
      // "cosa significa X": prima prova come traduzione verso l'italiano (se non è una parola italiana lo capisce il servizio)
      return { score: 0.5, intent: 'fromAuto', slots: { text: m[1] } };
    }
    return null;
  },

  async run(m, u, api) {
    if (!api.online()) return { say: api.persona.line('offline') };
    const s = m.slots;
    try {
      if (m.intent === 'to') {
        const code = LANGS[s.lang];
        const j = await api.json(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(s.text)}&langpair=it|${code}`);
        const out = j && j.responseData && j.responseData.translatedText;
        if (!out) throw new Error('vuoto');
        return { say: `In ${s.lang} si dice: ${out}.`, show: { source: 'MyMemory', url: 'https://mymemory.translated.net' }, last: { intent: 'translate', slots: { lang: s.lang, text: s.text } } };
      }
      // da lingua straniera all'italiano
      const j = await api.json(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(s.text)}&langpair=en|it`);
      const out = j && j.responseData && j.responseData.translatedText;
      if (!out || out.toLowerCase() === s.text.toLowerCase()) return null;
      return { say: `«${s.text}» significa: ${out}.`, show: { source: 'MyMemory', url: 'https://mymemory.translated.net' } };
    } catch (e) {
      return { say: 'Non riesco a tradurre in questo momento, {h}.' };
    }
  },

  followUp(u, last) {
    if (last.intent !== 'translate') return null;
    const m = u.text.match(new RegExp(`^(?:e\\s+)?(?:in\\s+)?(${L})\\??$`));
    if (m) {
      const prev = last.slots.text;
      return prev ? { intent: 'to', slots: { text: prev, lang: m[1] } } : null;
    }
    return null;
  },
};
