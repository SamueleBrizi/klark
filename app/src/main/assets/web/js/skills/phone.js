// Chiamate, SMS e WhatsApp per nome di contatto ("chiama mamma", "scrivi a Marco che arrivo").

import { isYes, isNo, capFirst, listIt, deaccent } from '../brain/text.js';

const CALL_RE = /^(?:chiama|telefona(?: a)?|fai una (?:telefonata|chiamata) a|chiamata a|componi(?: il numero)?|richiama|fammi parlare con)\s+(.+)$/i;
const WA_RE = /\b(whatsapp|whats app|wazzap|wotsap|vozap|uozzap)\b/i;
const MARKER = /\s*(?:,|:|\s+che dice\s+|\s+dicendo\s+|\s+con scritto\s+|\s+con il testo\s+|\s+scrivendo\s+|\s+e (?:digli|dille|scrivi|scrivigli|scrivile)\s+|\s+che\s+)\s*/i;
const ORD = { primo: 0, prima: 0, '1': 0, secondo: 1, seconda: 1, '2': 1, terzo: 2, terza: 2, '3': 2, quarto: 3, quarta: 3, '4': 3 };

function cleanTarget(s) {
  return String(s)
    .replace(/\s*(?:su|via|con|tramite)\s+(?:whatsapp|whats app|wazzap|sms)\b/gi, '')
    .replace(/\s*(?:al cellulare|sul cellulare|al telefono|per favore)\b/gi, '')
    .replace(/^(?:il|lo|la|l'|i|al|a)\s+/i, '')
    .replace(/[.!?]+$/, '')
    .trim();
}

function asNumber(s) {
  const t = String(s).trim();
  if (!/^[\d\s+().-]+$/.test(t)) return null;
  const d = t.replace(/[^\d+]/g, '');
  return d.replace(/\D/g, '').length >= 3 ? d : null;
}

/** Riconosce le richieste di messaggio e separa destinatario e testo quando possibile. */
export function parseMessage(lite) {
  const s = String(lite).trim().replace(/[.!]+$/, '');
  const channel = WA_RE.test(s) ? 'whatsapp' : null;
  let m = s.match(/^(?:d[iì]'?|dire|digli|dille|avvisa|avverti|fai sapere a)\s+(?:a\s+)?(.+?)\s+che\s+(.+)$/i);
  if (m) return { target: cleanTarget(m[1]), body: m[2].trim(), channel };
  m = s.match(/^(?:manda(?:mi)?|invia|scrivi|spedisci)\s+(?:un[oa]?\s+)?(?:messaggio|messaggino|sms|whatsapp|wazzap)?\s*(?:(?:su|via|con)\s+whatsapp\s+)?(?:a|ad)\s+(.+)$/i);
  if (!m) m = s.match(/^(?:un\s+)?(?:messaggio|sms|whatsapp)\s+(?:su whatsapp\s+)?(?:a|ad)\s+(.+)$/i);
  if (m) {
    const rest = m[1].replace(/\s*(?:su|via|con|tramite)\s+(?:whatsapp|whats app|wazzap)\b/i, '').trim();
    const mk = rest.match(MARKER);
    if (mk && mk.index > 0) {
      return { target: cleanTarget(rest.slice(0, mk.index)), body: rest.slice(mk.index + mk[0].length).trim(), channel };
    }
    return { rest, channel };
  }
  if (/^(?:manda|invia|scrivi)\s+(?:un[oa]?\s+)?(?:messaggio|sms|whatsapp)\s*$/i.test(s)) return { channel, needTarget: true };
  return null;
}

async function resolveContact(name, api) {
  const num = asNumber(name);
  if (num) return { status: 'one', contact: { name: num, number: num } };
  const r = await api.platform.device.findContacts(name);
  if (!r || !r.ok) return { status: r && r.msg === 'no_permission' ? 'perm' : 'unsupported' };
  const list = r.contacts || [];
  if (!list.length) return { status: 'none' };
  const q = deaccent(name.toLowerCase());
  const exact = list.filter((c) => deaccent(c.name.toLowerCase()) === q);
  if (exact.length === 1) return { status: 'one', contact: exact[0] };
  if (list.length === 1) return { status: 'one', contact: list[0] };
  const starts = list.filter((c) => deaccent(c.name.toLowerCase()).startsWith(q));
  if (starts.length === 1) return { status: 'one', contact: starts[0] };
  return { status: 'many', options: list.slice(0, 4) };
}

/** "Marco arrivo tra 10 minuti" senza "che": provo a capire dove finisce il nome usando la rubrica. */
async function splitRest(rest, api) {
  const words = rest.split(/\s+/);
  for (let n = Math.min(3, words.length - 1); n >= 1; n--) {
    const name = words.slice(0, n).join(' ');
    const r = await resolveContact(name, api);
    if (r.status === 'one' || r.status === 'many') return { target: name, body: words.slice(n).join(' '), resolved: r };
    if (r.status === 'perm' || r.status === 'unsupported') break;
  }
  if (words.length === 1) return { target: rest, body: '' };
  return { target: words[0], body: words.slice(1).join(' ') };
}

function pickOption(u, options) {
  for (const w of u.words) if (w in ORD && options[ORD[w]]) return options[ORD[w]];
  if (/\bultimo|ultima\b/.test(u.text)) return options[options.length - 1];
  const words = u.words.filter((w) => w.length > 2);
  const hits = options.filter((o) => words.some((w) => deaccent(o.name.toLowerCase()).includes(w)));
  return hits.length === 1 ? hits[0] : null;
}

function cleanBody(s) {
  return capFirst(String(s).replace(/^(?:che|di)\s+/i, '').trim());
}

function resolution(r, target, data, api) {
  if (r.status === 'perm') {
    api.platform.perms.request();
    return { say: "Mi serve il permesso di leggere i contatti, {h}. L'ho appena chiesto: lo conceda e riprovi." };
  }
  if (r.status === 'unsupported') return { say: 'Da qui non posso leggere la rubrica, {h}. Mi detti direttamente il numero.' };
  if (r.status === 'none') return { say: `Non trovo ${target} in rubrica, {h}.` };
  if (r.status === 'many') {
    return {
      say: `Ho trovato ${listIt(r.options.map((o) => o.name))}. Quale?`,
      expect: true,
      pending: { kind: 'choose', data: { ...data, options: r.options } },
    };
  }
  return proceed(data, r.contact, api);
}

async function proceed(data, contact, api) {
  const lastContact = { intent: 'contact', slots: { contact } };
  if (data.action === 'call') {
    return {
      say: `Chiamo ${contact.name}.`,
      leaves: true,
      last: lastContact,
      after: async () => {
        const r = await api.platform.device.call(contact.number);
        if (r && r.msg === 'needs_overlay') await api.platform.speak('Per chiamare ad app chiusa mi serve il permesso Mostra sopra altre app.', api.store.settings);
      },
    };
  }
  if (!data.body) {
    return { say: `Cosa scrivo a ${contact.name}?`, expect: true, pending: { kind: 'body', data: { ...data, contact, options: null } } };
  }
  const channel = data.channel || api.store.settings.msgChannel || 'sms';
  const d = { action: 'message', body: data.body, contact, channel };
  if (api.store.settings.confirmMessages) {
    const via = channel === 'whatsapp' ? 'Su WhatsApp' : 'Via SMS';
    return { say: `${via} a ${contact.name}: «${data.body}». Invio?`, expect: true, pending: { kind: 'confirm', data: d }, last: lastContact };
  }
  return { ...(await send(d, api)), last: lastContact };
}

async function send(d, api) {
  if (d.channel === 'whatsapp') {
    return {
      say: 'Apro WhatsApp con il messaggio già scritto: le basta premere invio.',
      leaves: true,
      after: () => api.platform.device.whatsapp(d.contact.number, d.body),
    };
  }
  const r = await api.platform.device.sms(d.contact.number, d.body);
  if (r && r.ok && r.msg === 'sent') return { say: `Messaggio inviato a ${d.contact.name}.` };
  if (r && r.ok) return { say: 'Ho aperto i messaggi con il testo pronto, {h}.', leaves: true };
  return { say: 'Non sono riuscito a inviare il messaggio, {h}.' };
}

export default {
  id: 'phone',

  match(u) {
    if (/^chiamami\b/.test(u.text)) return null;
    const lite = u.lite.replace(/^(?:e|ed|poi|allora|anche|adesso|ora)\s+/i, '');
    const c = lite.match(CALL_RE);
    if (c) return { score: 0.92, intent: 'call', slots: { target: c[1] } };
    const m = parseMessage(lite);
    if (m) return { score: 0.93, intent: 'message', slots: m };
    return null;
  },

  followUp(u, last) {
    if (last.intent !== 'contact' || !last.slots.contact) return null;
    const contact = last.slots.contact;
    const t = u.lite.replace(/^(?:e|ed|poi|allora|ok|adesso|ora)\s+/i, '');
    if (/^(?:ri)?chiam(?:alo|ala|alu|a)?\b|^richiama(?:lo|la)?\b|^telefonagli|^telefonale/i.test(t)) return { intent: 'callContact', slots: { contact } };
    const m = t.match(/^(?:scrivi(?:gli|le)|manda(?:gli|le)|invia(?:gli|le)|di(?:gli|lle)|avvisal[oa])(?:\s+(?:un messaggio|un sms|un whatsapp|su whatsapp))?(?:\s+(?:che|:|,|dicendo))?\s*(.*)$/i);
    if (m) return { intent: 'msgContact', slots: { contact, body: m[1] || '', channel: /whatsapp/i.test(t) ? 'whatsapp' : null } };
    return null;
  },

  async run(m, u, api) {
    if (m.intent === 'callContact') return proceed({ action: 'call' }, m.slots.contact, api);
    if (m.intent === 'msgContact') {
      return proceed({ action: 'message', body: m.slots.body ? cleanBody(m.slots.body) : '', channel: m.slots.channel }, m.slots.contact, api);
    }
    if (m.intent === 'call') {
      const target = cleanTarget(m.slots.target);
      return resolution(await resolveContact(target, api), target, { action: 'call' }, api);
    }
    let { target, body, rest, channel, needTarget } = m.slots;
    if (needTarget) return { say: 'A chi lo mando, {h}?', expect: true, pending: { kind: 'recipient', data: { action: 'message', channel } } };
    let r = null;
    if (rest) {
      const sp = await splitRest(rest, api);
      target = sp.target;
      body = sp.body;
      r = sp.resolved || null;
    }
    const data = { action: 'message', body: body ? cleanBody(body) : '', channel };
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
      if (isNo(u.text)) return { say: api.persona.line('cancel') };
      return null;
    }
    if (p.kind === 'recipient') {
      const target = cleanTarget(u.lite);
      if (!target) return null;
      return resolution(await resolveContact(target, api), target, { ...data, body: '' }, api);
    }
    return null;
  },
};
