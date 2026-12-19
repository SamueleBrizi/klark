// Comunicazione "per obiettivo": chiamate, videochiamate, messaggi e chat su SMS, WhatsApp, Telegram,
// Instagram e Messenger. Capisce la frase in qualsiasi ordine ("manda su WhatsApp un messaggio a papà",
// "apri WhatsApp e vai sulla chat con papà e scrivi ciao", "videochiama mamma"), chiede solo ciò che manca
// (a chi? cosa scrivo? quale Marco?) e poi esegue da solo tutti i passaggi.

import { isYes, isNo, capFirst, listIt, deaccent } from '../brain/text.js';
import { CHANNELS, detectChannel, appLabel } from './channels.js';

// ---------------- Comprensione della frase ----------------

const VIDEO_RE = /\bvideo ?chiamat\w*|\bvideochiam\w*|\bvideo ?call\b/i;
const CALL_RE = /\b(chiama|chiamare|chiamalo|chiamala|telefona|telefonare|telefonagli|telefonale|chiamata|telefonata|squilla|fammi parlare con|richiama)\b/i;
const MSG_RE = /\b(manda\w*|invia\w*|scrivi\w*|scrivere|messaggio|messaggino|sms|rispondi|digli|dille|avvisa|avverti|fai sapere|dm|direct)\b|\bd[iì]'?\s+a\b|\bdire\s+a\b/i;
const CHAT_RE = /\b(chat|conversazione)\b/i;
const OPEN_RE = /\b(apri|aprimi|vai|entra|mostrami|fammi vedere)\b/i;
const BODY_MARK = /\s+(?:che dice|dicendo|con scritto|con il testo|con testo|scrivendo|e (?:digli|dille|scrivi|scrivigli|scrivile|mandagli|mandale|chiedigli|chiedile|invia|manda|scrivere)|che)\s+|\s*:\s*|,\s+/i;
const PREP = "(?:a|ad|al|alla|allo|all'|ai|agli|alle|per|con|col|di|del|della|dello)";

function cleanBody(s) {
  let b = String(s || '').trim();
  for (let i = 0; i < 4; i++) {
    b = b
      .replace(/^(?:un[oa]?\s+)?(?:messaggio|messaggino|sms|whatsapp|dm|direct)\s*/i, '')
      .replace(/^(?:con scritto|con il testo|con testo|che dice|dicendo|scrivendo|che|di|:)\s+/i, '')
      .replace(/^(?:su|via)\s+(?:whatsapp|instagram|telegram|messenger)\s*/i, '')
      .trim();
  }
  b = b.replace(/\s+(?:su|via|con)\s+(?:whatsapp|instagram|telegram|messenger)$/i, '').replace(/[.!]+$/, '').trim();
  return capFirst(b);
}

function cleanTarget(s) {
  return String(s || '')
    .replace(/\s+(?:su|via|con|tramite|in)\s+(?:whatsapp|instagram|telegram|messenger|sms)\b.*$/i, '')
    .replace(/\s+e\s+(?:scrivi|manda|invia|digli|dille|chiedi|vai|apri)\b.*$/i, '')
    .replace(/\s+(?:al cellulare|sul cellulare|al telefono|per favore|adesso|subito|ora)\b.*$/i, '')
    .replace(/^(?:il|lo|la|l'|i|gli|le|mio|mia|al|a)\s+/i, '')
    .replace(/[.!?,]+$/, '')
    .trim();
}

/**
 * Estrae l'obiettivo: { action: call|videocall|message|openChat, channel, target, body, rest }
 * rest = destinatario+testo non separati (li divido poi con la rubrica).
 */
export function parseComm(lite) {
  const raw = String(lite || '').trim().replace(/[.!?]+$/, '');
  if (!raw || /^chiamami\b/i.test(raw)) return null;
  const video = VIDEO_RE.test(raw);
  const msg = MSG_RE.test(raw);
  const call = CALL_RE.test(raw);
  const chat = CHAT_RE.test(raw) && OPEN_RE.test(raw);
  let action = video ? 'videocall' : msg ? 'message' : call ? 'call' : chat ? 'openChat' : null;
  if (!action) return null;
  const channel = detectChannel(raw);

  // tolgo i "passaggi" che l'utente dice ma che Klark sa già fare da solo
  let w = ' ' + raw + ' ';
  w = w.replace(/\s(?:apri|aprimi|avvia|vai su|vai in|entra in|entra su)\s+(?:whatsapp|whats app|wazzap|instagram|insta|telegram|messenger|i messaggi|messaggi|l'app(?:\s+dei messaggi)?)\b(?:\s+e\b)?/gi, ' ');
  w = w.replace(/\s(?:su|via|con|tramite|in|da|sull'app|nell'app)(?:\s+di)?\s+(?:whatsapp|whats app|wazzap|instagram|insta|telegram|messenger|sms)\b/gi, ' ');
  w = w.replace(/\s(?:e\s+)?(?:vai|entra|apri|aprimi|cerca|mostrami)\s+(?:la\s+|sulla\s+|nella\s+|alla\s+|in\s+)?(?:chat|conversazione)\s+/gi, ' CHATTO ');
  w = w.replace(/\s(?:la\s+|sulla\s+|nella\s+)?(?:chat|conversazione)\s+/gi, ' CHATTO ');
  w = w.replace(/\s+/g, ' ');

  let rest = null;
  let m = w.match(new RegExp('CHATTO\\s+' + PREP + '\\s+(.+)$', 'i'));
  if (m) rest = m[1];
  if (!rest && (action === 'call' || action === 'videocall')) {
    m = w.match(/(?:videochiama(?:re)?|chiama(?:re)?|telefona(?:re)?|richiama|fammi parlare con|fai una (?:video ?)?(?:chiamata|telefonata)|(?:video ?)?chiamata|telefonata)\s+(?:a\s+|ad\s+|al\s+|alla\s+|con\s+)?(.+)$/i);
    if (m) rest = m[1];
  }
  if (!rest && action === 'message') {
    m = w.match(/(?:^|\s)(?:d[iì]'?|dire|digli|dille|avvisa|avverti|fai sapere a)\s+(?:a\s+)?(.+)$/i);
    if (m) rest = m[1];
  }
  if (!rest) {
    // "manda (un messaggio) a papà ...", "messaggio per Marco ...", "scrivi ciao a mamma"
    const vi = w.search(MSG_RE);
    const after = vi >= 0 ? w.slice(vi) : w;
    m = after.match(new RegExp('\\s' + PREP + '\\s+(.+)$', 'i'));
    if (m) {
      rest = m[1];
      // testo detto PRIMA del destinatario: "scrivi ciao a mamma"
      const pre = after.slice(0, m.index).replace(/^\S+\s*/, '');
      const preBody = cleanBody(pre);
      if (preBody && !/^(un[oa]?|il|la)$/i.test(preBody) && !rest.match(BODY_MARK)) {
        return { action, channel, target: cleanTarget(rest), body: preBody };
      }
    }
  }
  if (!rest) return { action, channel, needTarget: true };

  const mk = rest.match(BODY_MARK);
  if (mk && mk.index > 0) {
    const target = cleanTarget(rest.slice(0, mk.index));
    const body = cleanBody(rest.slice(mk.index + mk[0].length));
    if (body && action === 'openChat') action = 'message';
    return { action, channel, target, body };
  }
  return { action, channel, rest: cleanTarget(rest) };
}

// ---------------- Rubrica ----------------

function variants(name) {
  const out = [name];
  const d = deaccent(name);
  if (d !== name) out.push(d);
  const accented = d.replace(/([aeiou])$/i, (v) => ({ a: 'à', e: 'è', i: 'ì', o: 'ò', u: 'ù' }[v.toLowerCase()] || v));
  if (accented !== d) out.push(accented);
  return [...new Set(out)];
}

function asNumber(s) {
  const t = String(s).trim();
  if (!/^[\d\s+().-]+$/.test(t)) return null;
  const d = t.replace(/[^\d+]/g, '');
  return d.replace(/\D/g, '').length >= 3 ? d : null;
}

async function resolveContact(name, api) {
  const num = asNumber(name);
  if (num) return { status: 'one', contact: { name: num, number: num } };
  const aliases = api.store.data.aliases || {};
  const alias = aliases[deaccent(name.toLowerCase())];
  let list = [];
  for (const v of alias ? [alias] : variants(name)) {
    const r = await api.platform.device.findContacts(v);
    if (!r || !r.ok) return { status: r && r.msg === 'no_permission' ? 'perm' : 'unsupported' };
    list = r.contacts || [];
    if (list.length) break;
  }
  if (!list.length) return { status: 'none' };
  const q = deaccent((alias || name).toLowerCase());
  const exact = list.filter((c) => deaccent(c.name.toLowerCase()) === q);
  if (exact.length === 1) return { status: 'one', contact: exact[0] };
  if (list.length === 1) return { status: 'one', contact: list[0] };
  const starts = list.filter((c) => deaccent(c.name.toLowerCase()).startsWith(q));
  if (starts.length === 1) return { status: 'one', contact: starts[0] };
  return { status: 'many', options: list.slice(0, 4) };
}

/** "Marco arrivo tra 10 minuti" senza "che": capisco dove finisce il nome usando la rubrica. */
async function splitRest(rest, api) {
  const words = rest.split(/\s+/);
  for (let n = Math.min(3, words.length); n >= 1; n--) {
    const name = words.slice(0, n).join(' ');
    const r = await resolveContact(name, api);
    if (r.status === 'one' || r.status === 'many') return { target: name, body: cleanBody(words.slice(n).join(' ')), resolved: r };
    if (r.status === 'perm' || r.status === 'unsupported') break;
  }
  return { target: words.length <= 2 ? rest : words[0], body: words.length <= 2 ? '' : cleanBody(words.slice(1).join(' ')) };
}

const ORD = { primo: 0, prima: 0, '1': 0, uno: 0, secondo: 1, seconda: 1, '2': 1, due: 1, terzo: 2, terza: 2, '3': 2, tre: 2, quarto: 3, quarta: 3, '4': 3 };
function pickOption(u, options) {
  for (const w of u.words) if (w in ORD && options[ORD[w]]) return options[ORD[w]];
  if (/\bultim[oa]\b/.test(u.text)) return options[options.length - 1];
  const words = u.words.filter((w) => w.length > 2);
  const hits = options.filter((o) => words.some((w) => deaccent(o.name.toLowerCase()).includes(w)));
  return hits.length === 1 ? hits[0] : null;
}

// ---------------- Esecuzione ----------------

function resolution(r, target, data, api) {
  if (r.status === 'perm') {
    api.platform.perms.request();
    return { say: "Mi serve il permesso di leggere i contatti, {h}. L'ho appena chiesto: lo conceda e riprovi." };
  }
  if (r.status === 'unsupported') return { say: 'Da qui non posso leggere la rubrica, {h}. Mi detti direttamente il numero.' };
  if (r.status === 'none') {
    return { say: `Non trovo ${target} in rubrica. Con che nome l'ha salvato?`, expect: true, pending: { kind: 'alias', data: { ...data, alias: target } } };
  }
  if (r.status === 'many') {
    return { say: `Ho trovato ${listIt(r.options.map((o) => o.name))}. Quale?`, expect: true, pending: { kind: 'choose', data: { ...data, options: r.options } } };
  }
  return proceed(data, r.contact, api);
}

async function proceed(data, contact, api) {
  const last = { intent: 'contact', slots: { contact, channel: data.channel || null } };
  const dev = api.platform.device;
  const ch = data.channel;
  const say = (t) => api.platform.speak(api.persona.fill(t), api.store.settings);

  if (data.action === 'call' || data.action === 'videocall') {
    if (ch === 'whatsapp' || data.action === 'videocall') {
      const video = data.action === 'videocall';
      return {
        say: `${video ? 'Videochiamo' : 'Chiamo'} ${contact.name} su WhatsApp.`,
        leaves: true,
        last,
        after: async () => {
          const r = await dev.waCall(contact.name, video);
          if (r && r.msg === 'not_on_whatsapp') await say(`${contact.name} non risulta su WhatsApp, {h}.`);
          else if (r && r.msg === 'needs_overlay') await say('Per farlo ad app chiusa mi serve il permesso Mostra sopra altre app.');
        },
      };
    }
    return {
      say: `Chiamo ${contact.name}.`,
      leaves: true,
      last,
      after: async () => {
        const r = await dev.call(contact.number);
        if (r && r.msg === 'needs_overlay') await say('Per chiamare ad app chiusa mi serve il permesso Mostra sopra altre app.');
      },
    };
  }

  const channel = ch || (data.action === 'openChat' ? 'whatsapp' : api.store.settings.msgChannel || 'sms');

  // canali che usano il nome utente (Instagram, Messenger): lo chiedo una volta e lo ricordo
  const C = CHANNELS[channel];
  let handle = null;
  if (C && C.needsHandle) {
    const book = api.store.data.handles || {};
    handle = (book[channel] || {})[contact.name.toLowerCase()];
    if (!handle) {
      return {
        say: `Qual è il nome utente ${C.label} di ${contact.name}? Lo ricorderò per le prossime volte.`,
        expect: true,
        pending: { kind: 'handle', data: { ...data, channel, contact } },
      };
    }
  }

  if (data.action === 'openChat') {
    return { say: `Apro la chat di ${contact.name} su ${appLabel(channel)}.`, leaves: true, last, after: () => openChat(channel, contact, handle, '', api, false) };
  }
  if (/^(?:un |il )?(?:messaggio )?(?:vocale|audio|nota vocale)$/i.test(data.body || '')) {
    return { say: `I vocali non posso registrarli, {h}, ma scrivo io quello che mi detta. Cosa scrivo a ${contact.name}?`, expect: true, last, pending: { kind: 'body', data: { ...data, body: '', channel, contact, options: null } } };
  }
  if (!data.body) {
    return { say: `Cosa scrivo a ${contact.name}?`, expect: true, last, pending: { kind: 'body', data: { ...data, channel, contact, options: null } } };
  }
  const d = { action: 'message', body: data.body, contact, channel, handle };
  if (api.store.settings.confirmMessages) {
    return { say: `${channel === 'sms' ? 'Via SMS' : 'Su ' + appLabel(channel)} a ${contact.name}: «${data.body}». Invio?`, expect: true, last, pending: { kind: 'confirm', data: d } };
  }
  return { ...(await send(d, api)), last };
}

/** Apre la chat giusta nell'app giusta e, se l'invio automatico è attivo, scrive e preme INVIA. */
async function openChat(channel, contact, handle, body, api, autoSend) {
  const dev = api.platform.device;
  const C = CHANNELS[channel];
  const canAuto = autoSend && api.platform.autoSendEnabled();
  if (channel === 'whatsapp') {
    if (canAuto) await dev.armSend(C.pkgs.join(','), ''); // il testo arriva già scritto dal link
    return dev.whatsapp(contact.number, body || '');
  }
  if (canAuto && body) await dev.armSend(C.pkgs.join(','), body);
  else if (body) await dev.clipboard(body);
  return dev.openUri(C.chatUrl(contact, handle));
}

async function send(d, api) {
  const dev = api.platform.device;
  if (d.channel === 'sms') {
    const r = await dev.sms(d.contact.number, d.body);
    if (r && r.ok && r.msg === 'sent') return { say: `Messaggio inviato a ${d.contact.name}.` };
    if (r && r.ok) return { say: 'Ho aperto i messaggi con il testo pronto, {h}.', leaves: true };
    return { say: 'Non sono riuscito a inviare il messaggio, {h}.' };
  }
  const auto = api.platform.autoSendEnabled();
  const label = appLabel(d.channel);
  const say = auto
    ? `Invio il messaggio a ${d.contact.name} su ${label}.`
    : d.channel === 'whatsapp'
      ? "Apro WhatsApp con il messaggio già scritto: le basta premere invio. Se attiva l'invio automatico nelle impostazioni, lo faccio io."
      : `Apro la chat su ${label} e ho copiato il messaggio: le basta incollarlo e premere invio.`;
  return { say, leaves: true, after: () => openChat(d.channel, d.contact, d.handle, d.body, api, true) };
}

export default {
  id: 'phone',

  match(u) {
    const lite = u.lite.replace(/^(?:e|ed|poi|allora|anche|adesso|ora|ok)\s+/i, '');
    // "scrivigli...", "richiamala": si riferiscono al contatto di prima → li gestisce followUp
    if (/^(?:scrivi(?:gli|le)|manda(?:gli|le)|invia(?:gli|le)|di(?:gli|lle)|rispondi(?:gli|le)|(?:ri)?chiamal[oa]|richiamal[oa]|telefona(?:gli|le)|videochiamal[oa]|avvisal[oa])\b/i.test(lite)) return null;
    const p = parseComm(lite);
    if (!p) return null;
    return { score: 0.93, intent: 'comm', slots: p };
  },

  followUp(u, last) {
    if (last.intent !== 'contact' || !last.slots.contact) return null;
    const contact = last.slots.contact;
    const t = u.lite.replace(/^(?:e|ed|poi|allora|ok|adesso|ora)\s+/i, '');
    if (/^videochiam\w*/i.test(t)) return { intent: 'direct', slots: { action: 'videocall', contact, channel: 'whatsapp' } };
    if (/^(?:ri)?chiam(?:alo|ala|alu|a)?$|^richiama(?:lo|la)?\b|^telefonagli|^telefonale|^(?:ri)?chiamal[oa]\b/i.test(t)) {
      return { intent: 'direct', slots: { action: 'call', contact, channel: detectChannel(t) } };
    }
    const m = t.match(/^(?:scrivi(?:gli|le)|manda(?:gli|le)|invia(?:gli|le)|di(?:gli|lle)|avvisal[oa]|rispondi(?:gli|le)?)(?:\s+(?:un messaggio|un sms|un whatsapp))?(?:\s+(?:su|via)\s+\w+)?(?:\s+(?:che|:|,|dicendo))?\s*(.*)$/i);
    if (m) return { intent: 'direct', slots: { action: 'message', contact, body: cleanBody(m[1] || ''), channel: detectChannel(t) || last.slots.channel } };
    return null;
  },

  async run(m, u, api) {
    if (m.intent === 'direct') {
      const s = m.slots;
      return proceed({ action: s.action, body: s.body || '', channel: s.channel }, s.contact, api);
    }
    const p = m.slots;
    if (p.needTarget) {
      const q = p.action === 'message' ? 'A chi lo mando, {h}?' : 'Chi devo chiamare, {h}?';
      return { say: q, expect: true, pending: { kind: 'recipient', data: { action: p.action, channel: p.channel } } };
    }
    let target = p.target;
    let body = p.body || '';
    let r = null;
    if (p.rest) {
      if (p.action === 'message') {
        const sp = await splitRest(p.rest, api);
        target = sp.target;
        body = sp.body;
        r = sp.resolved || null;
      } else target = p.rest;
    }
    const data = { action: p.action, body, channel: p.channel };
    return resolution(r || (await resolveContact(target, api)), target, data, api);
  },

  async resume(u, p, api) {
    const data = p.data || {};
    if (p.kind === 'choose') {
      const c = pickOption(u, data.options || []);
      if (!c) return null;
      return proceed({ ...data, options: null }, c, api);
    }
    if (p.kind === 'body') {
      const body = cleanBody(u.lite);
      if (!body) return null;
      return proceed({ ...data, body }, data.contact, api);
    }
    if (p.kind === 'confirm') {
      if (isYes(u.text)) return send(data, api);
      if (isNo(u.text) && u.words.length <= 2) return { say: api.persona.line('cancel') };
      // detta un testo diverso: "no, scrivi arrivo alle 9"
      const mm = u.lite.match(/^(?:no[,\s]+)?(?:scrivi|metti|cambia(?: in)?|invece|scrivigli|scrivile)\s+(.+)$/i);
      if (mm) {
        const body = cleanBody(mm[1]);
        if (body) return proceed({ ...data, body }, data.contact, api);
      }
      if (isNo(u.text)) return { say: api.persona.line('cancel') };
      return null;
    }
    if (p.kind === 'recipient') {
      const target = u.lite.replace(/^(?:a|ad|al|alla|per)\s+/i, '').replace(/[.!?]+$/, '').trim();
      if (!target) return null;
      return resolution(await resolveContact(target, api), target, { ...data, body: '' }, api);
    }
    if (p.kind === 'alias') {
      const saved = u.lite
        .replace(/^(?:l'ho salvat[oa]|salvat[oa]|si chiama|è|e)\s+/i, '')
        .replace(/^(?:come|con)\s+/i, '')
        .replace(/[.!?]+$/, '')
        .trim();
      if (!saved || (isNo(u.text) && u.words.length <= 2)) return null;
      const r = await resolveContact(saved, api);
      if (r.status === 'one') {
        api.store.data.aliases = api.store.data.aliases || {};
        api.store.data.aliases[deaccent(String(data.alias).toLowerCase())] = r.contact.name;
        api.store.save();
      }
      if (r.status === 'none') return { say: `Non trovo nemmeno ${saved}, {h}. Controlli il nome in rubrica e riproviamo.` };
      return resolution(r, saved, { ...data, alias: null }, api);
    }
    if (p.kind === 'handle') {
      const h = u.text
        .replace(/^(?:e|il suo nome utente e|si chiama|nome utente)\s+/, '')
        .replace(/\s+punto\s+/g, '.')
        .replace(/\s+(?:trattino basso|underscore)\s+/g, '_')
        .replace(/\s+/g, '')
        .replace(/^@/, '');
      if (!h) return null;
      const book = (api.store.data.handles = api.store.data.handles || {});
      book[data.channel] = book[data.channel] || {};
      book[data.channel][data.contact.name.toLowerCase()] = h;
      api.store.save();
      return proceed(data, data.contact, api);
    }
    return null;
  },
};
