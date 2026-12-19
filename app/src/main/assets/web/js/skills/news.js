// Ultime notizie da Google News (feed RSS gratuito). "notizie", "notizie di sport", poi "altre".

import { decodeEntities, isYes, isNo } from '../brain/text.js';

const NEWS_RE = /\b(notizie|news|telegiornale|ultime ore|cosa succede nel mondo|novita dal mondo|titoli del giorno|cosa e successo oggi)\b/;

export function parseRss(xml) {
  const out = [];
  const re = /<item>[\s\S]*?<title>([\s\S]*?)<\/title>/g;
  let m;
  while ((m = re.exec(xml))) {
    const t = decodeEntities(m[1]).replace(/\s+-\s+[^-]+$/, '').trim();
    if (t) out.push(t);
  }
  return out;
}

export default {
  id: 'news',

  match(u) {
    if (!NEWS_RE.test(u.text)) return null;
    const tm = u.text.match(/\b(?:notizie|news)\s+(?:di|su|sul|sulla|sullo|sugli|sulle|del|della|dello|dei|delle|riguardo a|riguardo)\s+(.+)$/);
    return { score: 0.85, intent: 'news', slots: { topic: tm ? tm[1] : '', offset: 0 } };
  },

  followUp(u, last) {
    if (last.intent !== 'news') return null;
    if (!/^(?:e\s+)?(?:altre|altro|ancora|continua|e poi|poi|avanti|altre notizie|dimmene altre)$/.test(u.text)) return null;
    return { intent: 'news', slots: { ...last.slots, offset: (last.slots.offset || 0) + 3 } };
  },

  async run(m, u, api) {
    if (!api.online()) return { say: api.persona.line('offline') };
    const { topic, offset } = m.slots;
    const url = topic
      ? `https://news.google.com/rss/search?q=${encodeURIComponent(topic)}&hl=it&gl=IT&ceid=IT:it`
      : 'https://news.google.com/rss?hl=it&gl=IT&ceid=IT:it';
    let items = [];
    try {
      items = parseRss(await api.text(url));
    } catch (e) {
      return { say: api.platform.isNative ? 'Non riesco a raggiungere le notizie in questo momento, {h}.' : 'Dal browser le notizie non sono raggiungibili: serve l’app Android, {h}.' };
    }
    const slice = items.slice(offset, offset + 3);
    if (!slice.length) return { say: 'Per ora non ho altre notizie, {h}.' };
    const intro = offset ? 'Ecco altri titoli.' : topic ? `Ecco le ultime su ${topic}.` : 'Ecco i titoli principali, {h}.';
    const ord = ['Primo', 'Secondo', 'Terzo'];
    const body = slice.map((t, i) => `${ord[i]}: ${t.replace(/[.]+$/, '')}.`).join(' ');
    return {
      say: `${intro} ${body} Vuole sentirne altre?`,
      expect: true,
      last: { intent: 'news', slots: { topic, offset } },
      pending: { kind: 'more', data: { topic, offset } },
      show: { type: 'list', items: slice },
    };
  },

  async resume(u, p, api) {
    if (p.kind !== 'more') return null;
    if (isYes(u.text) || /^(altre|ancora|continua|avanti)/.test(u.text)) {
      return this.run({ slots: { topic: p.data.topic, offset: p.data.offset + 3 } }, u, api);
    }
    if (isNo(u.text)) return { say: 'Va bene, {h}.', end: true };
    return null;
  },
};

