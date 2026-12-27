// Impostazioni a voce: nome, città, velocità e tono della voce, canale messaggi, conferme.

import { titleCase } from '../brain/text.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, Math.round(v * 100) / 100));

export default {
  id: 'settings',

  match(u) {
    const t = u.text;
    let m;
    if ((m = u.lite.match(/^(?:chiamami|puoi chiamarmi|d'ora in poi chiamami|da ora chiamami)\s+(.+)$/i))) {
      const name = m[1].replace(/[.!]+$/, '').trim();
      if (name.split(/\s+/).length <= 3 && !/^(?:un|una|il|la|lo|a|al|alle|tra)\b/i.test(name)) return { score: 0.92, intent: 'honorific', slots: { name } };
    }
    if ((m = u.lite.match(/^(?:mi chiamo|il mio nome e|il mio nome è|io sono)\s+([\p{L}' ]{2,30})$/iu))) return { score: 0.9, intent: 'name', slots: { name: m[1].trim() } };
    if (/^(?:come mi chiamo|qual e il mio nome|sai come mi chiamo|chi sono io)\b/.test(t)) return { score: 0.92, intent: 'whoami' };
    if ((m = t.match(/^(?:io )?(?:abito|vivo|sto) (?:a|ad|in) (.+)$|^la mia citta e (.+)$|^imposta (?:la )?citta (?:a |su )?(.+)$/))) {
      return { score: 0.9, intent: 'city', slots: { city: (m[1] || m[2] || m[3]).trim() } };
    }
    if (/\bparla (?:piu )?(?:veloce|velocemente|in fretta)\b|\bpiu veloce\b/.test(t)) return { score: 0.85, intent: 'rate', slots: { d: 0.2 } };
    if (/\bparla (?:piu )?(?:lento|lentamente|piano|adagio)\b|\bpiu lento\b/.test(t)) return { score: 0.85, intent: 'rate', slots: { d: -0.15 } };
    if (/\bparla normale\b|\bvelocita normale\b/.test(t)) return { score: 0.85, intent: 'rate', slots: { reset: true } };
    if (/\bvoce piu (?:grave|profonda|bassa)\b/.test(t)) return { score: 0.85, intent: 'pitch', slots: { d: -0.1 } };
    if (/\bvoce piu (?:acuta|alta)\b/.test(t)) return { score: 0.85, intent: 'pitch', slots: { d: 0.1 } };
    if (/\busa (?:sempre )?whatsapp (?:per i messaggi|per scrivere)\b/.test(t)) return { score: 0.9, intent: 'channel', slots: { v: 'whatsapp' } };
    if (/\busa (?:sempre )?(?:gli )?sms (?:per i messaggi|per scrivere)?\b/.test(t)) return { score: 0.9, intent: 'channel', slots: { v: 'sms' } };
    if (/\b(?:non chiedermi (?:piu )?(?:la )?conferma|invia senza conferma|disattiva (?:la )?conferma)\b/.test(t)) return { score: 0.9, intent: 'confirm', slots: { v: false } };
    if (/\b(?:chiedimi (?:sempre )?(?:la )?conferma|attiva (?:la )?conferma)\b/.test(t)) return { score: 0.9, intent: 'confirm', slots: { v: true } };
    if ((m = t.match(/\busa (spotify|youtube music|youtube) per la musica\b/))) return { score: 0.9, intent: 'music', slots: { v: m[1] } };
    return null;
  },

  async run(m, u, api) {
    const s = api.store;
    switch (m.intent) {
      case 'honorific': {
        const name = /^signor[ea]?$/i.test(m.slots.name) ? 'signore' : titleCase(m.slots.name);
        s.set('honorific', name);
        return { say: `D'accordo, ${name}.` };
      }
      case 'name': {
        const name = titleCase(m.slots.name);
        s.set('userName', name);
        return { say: `Piacere di conoscerla, ${name}. Se preferisce che la chiami per nome, mi dica "chiamami ${name}".` };
      }
      case 'whoami':
        return { say: s.settings.userName ? `Lei è ${s.settings.userName}, {h}.` : 'Non me l’ha ancora detto. Mi dica "mi chiamo..." e lo ricorderò.' };
      case 'city': {
        const city = titleCase(m.slots.city.replace(/[.!?]+$/, ''));
        s.set('city', city);
        return { say: `Bene, userò ${city} come città predefinita per il meteo.` };
      }
      case 'rate': {
        const v = m.slots.reset ? 1.45 : clamp(s.settings.rate + m.slots.d, 0.6, 2.2);
        s.set('rate', v);
        return { say: m.slots.reset ? 'Velocità normale.' : m.slots.d > 0 ? 'Accelero un po’. Va meglio così?' : 'Rallento un po’. Va meglio così?' };
      }
      case 'pitch': {
        s.set('pitch', clamp(s.settings.pitch + m.slots.d, 0.5, 1.6));
        return { say: 'Ecco, come le sembra la mia voce adesso?' };
      }
      case 'channel':
        s.set('msgChannel', m.slots.v);
        return { say: m.slots.v === 'whatsapp' ? 'Da ora i messaggi li preparo su WhatsApp.' : 'Da ora uso gli SMS per i messaggi.' };
      case 'confirm':
        s.set('confirmMessages', m.slots.v);
        return { say: m.slots.v ? 'Le chiederò conferma prima di inviare.' : 'D’accordo: invierò i messaggi senza chiedere conferma.' };
      case 'music': {
        const v = m.slots.v === 'youtube music' ? 'ytmusic' : m.slots.v;
        s.set('musicService', v);
        return { say: `Perfetto, per la musica userò ${m.slots.v}.` };
      }
    }
    return null;
  },
};
