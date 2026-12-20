// Routine in stile Alexa: con una frase Klark fa più cose insieme.
//  "buongiorno"  → saluto, ora, meteo di oggi, prossima sveglia, una notizia, cose da fare
//  "buonanotte"  → sveglia di domani, augurio
//  "esco" / "sto uscendo" → meteo e ombrello
//  "sono a casa" → bentornato, cose da fare

import { sayTime } from './timeinfo.js';
import { parseRss } from './news.js';

async function withTimeout(p, ms) {
  return Promise.race([p.catch(() => null), new Promise((r) => setTimeout(() => r(null), ms))]);
}

async function weatherLine(api) {
  const city = api.store.settings.city;
  if (!city || !api.online()) return null;
  const weather = api.brain.byId('weather');
  const r = await withTimeout(weather.run({ slots: { city, day: 0 } }, { text: '', words: [] }, api), 4000);
  return r && r.say ? r.say : null;
}

async function nextAlarm(api) {
  const r = await withTimeout(api.platform.device.alarmList(), 1500);
  const list = ((r && r.list) || []).filter((a) => a.kind === 'alarm').sort((a, b) => a.at - b.at);
  if (!list.length) return null;
  const d = new Date(list[0].at);
  const when = d.toDateString() === new Date().toDateString() ? 'oggi' : 'domani';
  return `La prossima sveglia è ${when} alle ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}.`;
}

async function headline(api) {
  if (!api.online()) return null;
  const xml = await withTimeout(api.text('https://news.google.com/rss?hl=it&gl=IT&ceid=IT:it'), 3500);
  if (!xml) return null;
  const items = parseRss(xml);
  return items[0] ? `La notizia del momento: ${items[0].replace(/[.]+$/, '')}.` : null;
}

function todo(api) {
  const list = (api.store.data.lists || {})['cose da fare'] || [];
  if (!list.length) return null;
  return list.length === 1 ? `Da fare oggi: ${list[0]}.` : `Ha ${list.length} cose da fare, la prima è: ${list[0]}.`;
}

export default {
  id: 'routines',

  match(u) {
    const t = u.text;
    if (/^(?:buongiorno|buon giorno|giorno|buondi|sveglia klark|mi sono svegliato|mi sono svegliata)(?: klark)?$/.test(t) || /\b(briefing|riassunto della giornata|cosa mi aspetta oggi|com'e la giornata|programma di oggi)\b/.test(t)) {
      return { score: 0.92, intent: 'morning' };
    }
    if (/^(?:buonanotte|buona notte|notte|vado a (?:dormire|letto)|me ne vado a letto)(?: klark)?$/.test(t)) return { score: 0.92, intent: 'night' };
    if (/^(?:sto uscendo|esco|vado via|io esco|ci vediamo dopo|sto andando)$/.test(t)) return { score: 0.9, intent: 'out' };
    if (/^(?:sono a casa|sono tornat[oa]|eccomi a casa|sono rientrat[oa]|ciao sono a casa)$/.test(t)) return { score: 0.9, intent: 'home' };
    return null;
  },

  async run(m, u, api) {
    const p = api.persona;
    const now = new Date();
    if (m.intent === 'morning') {
      const [w, a, n] = await Promise.all([weatherLine(api), nextAlarm(api), headline(api)]);
      const parts = [p.greet(now).split('.')[0] + '.', sayTime(now)];
      if (w) parts.push(w);
      else if (!api.store.settings.city) parts.push('Se mi dice in che città vive, ogni mattina le darò anche il meteo.');
      const td = todo(api);
      if (td) parts.push(td);
      if (a) parts.push(a);
      if (n) parts.push(n);
      parts.push(p.pick(['Buona giornata, {h}!', 'Le auguro una giornata produttiva.', 'Pronto a conquistare la giornata?']));
      return { say: parts.join(' '), show: n ? { source: 'meteo e notizie' } : undefined };
    }
    if (m.intent === 'night') {
      const a = await nextAlarm(api);
      return { say: `${a || 'Non ha sveglie impostate per domani. Se vuole me lo dica.'} ${p.pick(['Buonanotte, {h}. Veglio io.', 'Sogni d\'oro, {h}.', 'Riposi bene, ci sentiamo domani.'])}`, end: true };
    }
    if (m.intent === 'out') {
      const w = await weatherLine(api);
      return { say: `${w ? w + ' ' : ''}${p.pick(['Buona uscita, {h}!', 'A dopo, {h}. Tengo d\'occhio tutto io.', 'Vada pure, qui ci penso io.'])}`, end: true };
    }
    if (m.intent === 'home') {
      const td = todo(api);
      return { say: `${p.pick(['Bentornato, {h}!', 'Ben arrivato a casa, {h}.', 'Finalmente! Bentornato.'])}${td ? ' ' + td : ''} Come è andata la giornata?`, expect: true };
    }
    return null;
  },
};
