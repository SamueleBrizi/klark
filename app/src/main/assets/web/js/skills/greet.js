// Saluti a persone presenti: "saluta Marco", "saluta tutti", "presentati a mia nonna", "dì ciao a Giulia".

import { titleCase } from '../brain/text.js';

const GROUP = /^(?:tutti|tutte|gli amici|i miei amici|la famiglia|tutta la famiglia|i presenti|la compagnia|i ragazzi)$/;

export default {
  id: 'greet',

  match(u) {
    const t = u.text;
    const m = t.match(/^(?:saluta(?:mi)?|fai un saluto a|manda un saluto a|di(?:'|i)? ciao a|presentati a|presentati con|presentati)\s*(.*)$/);
    if (!m) return null;
    if (/^d/.test(t) && /\bche\b/.test(m[1])) return null; // "dì a X che..." è un messaggio
    return { score: 0.95, intent: /^presentati/.test(t) ? 'introduce' : 'greet', slots: { who: m[1].replace(/^(?:a|al|alla|ai|agli|alle)\s+/, '').trim() } };
  },

  async run(m, u, api) {
    const p = api.persona;
    const owner = api.store.settings.userName || '';
    const who = m.slots.who;
    if (m.intent === 'introduce' || !who) {
      return { say: `Piacere${who ? ' ' + titleCase(who.replace(/^(?:mia|mio|la mia|il mio)\s+/, '')) : ''}! Sono Klark, l'assistente personale${owner ? ' di ' + owner : ''}. Rispondo alle domande, gestisco il telefono e, modestamente, ho anche un certo stile.` };
    }
    if (GROUP.test(who)) {
      return { say: p.pick([`Ciao a tutti! Sono Klark${owner ? ', l\'assistente di ' + owner : ''}. Benvenuti!`, 'Salve a tutti! È un piacere avervi qui.', 'Un saluto a tutti i presenti! Fate come se foste a casa vostra.']) };
    }
    const name = titleCase(who.replace(/^(?:mia|mio|la mia|il mio|i miei|le mie)\s+/, ''));
    const family = /^(?:mamma|papa|papà|nonna|nonno|zia|zio)$/i.test(name);
    return {
      say: family
        ? p.pick([`Ciao ${name}! Un abbraccio grande${owner ? ' da parte di ' + owner : ''}. Io sono Klark, l'assistente di casa.`, `Buongiorno ${name}! È un onore conoscerla, ho sentito parlare molto bene di lei.`])
        : p.pick([`Ciao ${name}! Piacere di conoscerti, io sono Klark.`, `Ehi ${name}, benvenuto! Io sono Klark, l'assistente${owner ? ' di ' + owner : ''}.`, `Un saluto speciale a ${name}! Fai come se fossi a casa tua.`]),
    };
  },
};
