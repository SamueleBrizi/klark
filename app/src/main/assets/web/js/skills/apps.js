// Apre app, mette musica, avvia il navigatore e fa ricerche su Google/YouTube.

import { titleCase } from '../brain/text.js';
import { report } from '../core/launch.js';

const OPEN_RE = /^(?:apri|apriti|aprimi|avvia|lancia|fammi aprire|vai su|vai in|entra in|accedi a)\s+(.+)$/;
const MUSIC_RE = /^(?:metti|mettimi|riproduci|fammi sentire|fammi ascoltare|suona|suonami|ascoltiamo|voglio (?:sentire|ascoltare)|play)\s+(.+)$/;
const NAV_RE = /^(?:portami|naviga|navigatore|indicazioni|come (?:arrivo|si arriva|vado)|avvia il navigatore)\s+(?:verso|per|fino a|a|ad|al|alla|allo|all'|in)?\s*(.+)$/;
const SEARCH_RE = /^cerca(?:mi)?\s+(?:su|in)\s+(google|youtube|amazon|maps|google maps)\s+(.+)$/;

const ALIAS = {
  camera: 'fotocamera', foto: 'galleria', 'le foto': 'galleria', mappe: 'maps', 'google maps': 'maps', posta: 'gmail',
  email: 'gmail', mail: 'gmail', browser: 'chrome', internet: 'chrome', negozio: 'play store', 'tik tok': 'tiktok',
  insta: 'instagram', face: 'facebook', sveglia: 'orologio', note: 'samsung notes', impostazione: 'impostazioni',
};

function appName(s) {
  const n = s
    .replace(/^(?:l'app(?:licazione)?|l'|la app|la|il|lo|le|gli|i|app|applicazione)\s*/, '')
    .replace(/^(?:di|dell'|della|del)\s+/, '')
    .replace(/\s+(?:app|applicazione)$/, '')
    .trim();
  return ALIAS[n] || n;
}

function musicUri(q, service) {
  const e = encodeURIComponent(q);
  if (service === 'spotify') return q ? `spotify:search:${e}` : 'spotify:';
  if (service === 'ytmusic') return q ? `https://music.youtube.com/search?q=${e}` : 'https://music.youtube.com/';
  return q ? `https://www.youtube.com/results?search_query=${e}` : 'https://music.youtube.com/';
}

export default {
  id: 'apps',

  match(u) {
    const t = u.text;
    let m = t.match(SEARCH_RE);
    if (m) return { score: 0.92, intent: 'search', slots: { site: m[1], q: m[2] } };
    m = t.match(NAV_RE);
    if (m && m[1]) return { score: 0.9, intent: 'nav', slots: { dest: m[1] } };
    m = t.match(MUSIC_RE);
    if (m && !/\b(timer|sveglia|pausa|volume|promemoria|allarme|vivavoce|silenzioso|torcia|luce)\b/.test(t)) {
      return { score: 0.8, intent: 'music', slots: { q: m[1] } };
    }
    m = t.match(OPEN_RE);
    if (m) return { score: 0.88, intent: 'open', slots: { name: appName(m[1]) } };
    return null;
  },

  followUp(u, last) {
    if (last.intent !== 'music') return null;
    const t = u.text;
    if (u.words.length > 5) return null;
    if (/\b(ferma\w*|blocca\w*|stop\w*|pausa|basta|spegni\w*|zitt\w*)\b/.test(t)) return { intent: 'media', slots: { action: 'pause' } };
    if (/\b(avanti|prossima|successiva|salta|quella dopo|un'altra|cambia)\b/.test(t)) return { intent: 'media', slots: { action: 'next' } };
    if (/\b(indietro|precedente|quella prima)\b/.test(t)) return { intent: 'media', slots: { action: 'prev' } };
    if (/\b(riprendi|continua|rimetti|fai ripartire|play)\b/.test(t)) return { intent: 'media', slots: { action: 'play' } };
    return null;
  },

  async run(m, u, api) {
    const dev = api.platform.device;
    const s = m.slots;
    if (m.intent === 'media') {
      const r = await dev.media(s.action);
      if (r && r.msg === 'unsupported') return { say: 'Posso controllare la musica solo dall’app Android, {h}.' };
      return { say: { pause: 'In pausa.', play: 'Riprendo.', next: 'Prossimo brano.', prev: 'Brano precedente.' }[s.action], last: { intent: 'music', slots: {} } };
    }
    if (m.intent === 'open') {
      if (/^(?:youtube\.com|www\.)/.test(s.name)) {
        return { say: 'Apro il sito.', leaves: true, after: () => dev.openUri('https://' + s.name.replace(/\s/g, '')) };
      }
      const r = await dev.findApp(s.name);
      if (r && r.ok) return { say: `Apro ${r.label}.`, leaves: true, after: async () => report(await dev.launchApp(r.pkg), api) };
      if (r && r.msg === 'unsupported') return { say: "Dal browser non posso aprire le app, {h}: serve l'app Android di Klark." };
      return { say: `Non trovo nessuna app chiamata ${s.name}, {h}.` };
    }
    if (m.intent === 'music') {
      let q = s.q;
      let service = api.store.settings.musicService;
      if (/\bsu spotify\b/.test(q)) service = 'spotify';
      else if (/\bsu youtube music\b/.test(q)) service = 'ytmusic';
      else if (/\bsu youtube\b/.test(q)) service = 'youtube';
      q = q
        .replace(/\bsu (?:spotify|youtube music|youtube)\b/g, '')
        .replace(/^(?:un po' di|un po di|della|la canzone|il brano|la playlist|l'album|qualcosa di|le canzoni di|musica di|la musica di|canzoni di|un po' di musica di)\s+/, '')
        .trim();
      if (/^(?:musica|un po' di musica|della musica|qualcosa|un po' di musica)$/.test(q)) q = '';
      const uri = musicUri(q, service);
      const say = q ? `Metto ${titleCase(q)}.` : 'Un po’ di musica in arrivo.';
      return {
        say,
        leaves: true,
        last: { intent: 'music', slots: { q } },
        after: async () => {
          let r = await dev.openUri(uri);
          if (!r.ok && r.msg !== 'notified' && service === 'spotify') r = await dev.openUri(musicUri(q, 'youtube'));
          await report(r, api);
        },
      };
    }
    if (m.intent === 'nav') {
      const dest = s.dest.replace(/[?.!]+$/, '');
      const e = encodeURIComponent(dest);
      return {
        say: `Imposto il navigatore verso ${titleCase(dest)}.`,
        leaves: true,
        after: async () => {
          let r = await dev.openUri(`google.navigation:q=${e}`);
          if (!r.ok && r.msg !== 'notified') r = await dev.openUri(`https://www.google.com/maps/dir/?api=1&destination=${e}`);
          await report(r, api);
        },
      };
    }
    if (m.intent === 'search') {
      const e = encodeURIComponent(s.q);
      const urls = {
        google: `https://www.google.com/search?q=${e}`,
        youtube: `https://www.youtube.com/results?search_query=${e}`,
        amazon: `https://www.amazon.it/s?k=${e}`,
        maps: `https://www.google.com/maps/search/${e}`,
        'google maps': `https://www.google.com/maps/search/${e}`,
      };
      return { say: `Cerco ${s.q} su ${s.site}.`, leaves: true, after: async () => report(await dev.openUri(urls[s.site]), api) };
    }
    return null;
  },
};
