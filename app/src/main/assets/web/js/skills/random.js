// Moneta, dado, numero casuale, scegli tra opzioni.

import { titleCase } from '../brain/text.js';

const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

export default {
  id: 'random',

  match(u) {
    const t = u.text;
    if (/\b(?:lancia|tira)(?:mi)? (?:una )?moneta\b|\btesta o croce\b/.test(t)) return { score: 0.95, intent: 'coin' };
    if (/\b(?:lancia|tira)(?:mi)? (?:un |il )?dado\b/.test(t)) return { score: 0.95, intent: 'dice' };
    const n = t.match(/\bnumero (?:a caso|casuale|random)(?: (?:tra|fra|da) (\d+) (?:e|a) (\d+))?/);
    if (n) return { score: 0.95, intent: 'number', slots: { a: n[1] ? +n[1] : 1, b: n[2] ? +n[2] : 100 } };
    const s = t.match(/^(?:scegli|decidi)(?: tu)? (?:tra|fra) (.+)$/);
    if (s) return { score: 0.9, intent: 'choose', slots: { opts: s[1].split(/\s*(?:,| oppure | o | e )\s*/).filter(Boolean) } };
    return null;
  },

  async run(m) {
    if (m.intent === 'coin') return { say: Math.random() < 0.5 ? 'È uscito testa.' : 'È uscita croce.' };
    if (m.intent === 'dice') return { say: `È uscito ${rnd(1, 6)}.` };
    if (m.intent === 'number') {
      const a = Math.min(m.slots.a, m.slots.b);
      const b = Math.max(m.slots.a, m.slots.b);
      return { say: `Dico ${rnd(a, b)}.` };
    }
    if (m.intent === 'choose') {
      const o = m.slots.opts;
      if (o.length < 2) return { say: 'Mi servono almeno due opzioni, {h}.' };
      return { say: `Scelgo ${titleCase(o[rnd(0, o.length - 1)])}.` };
    }
    return null;
  },
};
