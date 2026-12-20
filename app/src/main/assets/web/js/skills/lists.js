// Liste: spesa, cose da fare, e qualsiasi altra ("lista dei regali", "lista dei film").
// "aggiungi il latte alla spesa", "metti pane e uova nella lista della spesa", "cosa c'è nella spesa?",
// "togli il latte", "ho preso il pane", "svuota la lista". Restano salvate sul telefono.

import { listIt, capFirst, isYes, isNo, VERB } from '../brain/text.js';

const LIST_RE = /\b(?:lista|elenco)(?: (?:della|delle|dei|degli|del|di|da))? ([a-z' ]+?)(?=$|\s+(?:che|e poi|per favore))|\b(spesa|cose da fare|to do|todo|da fare)\b/;

function listName(t) {
  if (/\bspesa\b/.test(t)) return 'spesa';
  if (/\b(cose da fare|to ?do|da fare|impegni)\b/.test(t)) return 'cose da fare';
  const m = t.match(/\b(?:lista|elenco)(?: (?:della|delle|dei|degli|del|di|per|dello))? ([a-z']+)/);
  return m ? m[1] : null;
}

function itemsFrom(text) {
  return String(text)
    .replace(/\b(?:alla|nella|in|sulla|dalla|dalle|dai|nelle|nei)\s+(?:mia\s+)?(?:lista|elenco|spesa)\b.*$/i, '')
    .replace(/\b(?:alle|nelle|dalle)\s+cose da fare\b.*$/i, '')
    .split(/\s*(?:,|\be\b|\bpoi\b|\banche\b)\s*/)
    .map((x) => x.replace(/^(?:il|lo|la|i|gli|le|l'|un|una|uno|del|della|dei|delle|degli|dello|di)\s+/i, '').trim())
    .filter((x) => x && x.length > 1);
}

function lists(store) {
  return (store.data.lists = store.data.lists || {});
}

export default {
  id: 'lists',

  match(u) {
    const t = u.text;
    const name = listName(t);
    if (!name && !/\bho (?:preso|comprato)\b/.test(t)) return null;
    if (/\b(cosa c'e|cosa ce|cosa ho|leggi\w*|dimmi|quali|che cosa|elenca\w*|cosa devo|mostra\w*)\b/.test(t)) return { score: 0.93, intent: 'read', slots: { name } };
    if (/\b(svuota|cancella tutta|azzera|elimina tutta|pulisci)\b/.test(t)) return { score: 0.93, intent: 'clear', slots: { name } };
    if (VERB.remove.test(t) || /\bho (?:preso|comprato|fatto)\b/.test(t)) return { score: 0.92, intent: 'remove', slots: { name: name || 'spesa' } };
    if (/\b(aggiung\w*|mett\w*|segna\w*|scriv\w*|inserisc\w*|ricordami di comprare|devo comprare|serve|servono|manca|mancano|finit[oaie])\b/.test(t)) return { score: 0.93, intent: 'add', slots: { name } };
    return null;
  },

  followUp(u, last) {
    if (last.intent !== 'list') return null;
    const t = u.text;
    if (/^(?:e |anche |poi )?(?:aggiung\w*|metti\w*|anche)\s+/.test(t)) return { intent: 'add', slots: { name: last.slots.name, raw: u.lite.replace(/^(?:e |anche |poi )?(?:aggiung\w*|metti\w*|anche)\s+/i, '') } };
    if (/^(?:togli\w*|elimina\w*|cancella\w*|leva\w*)\s+/.test(t)) return { intent: 'remove', slots: { name: last.slots.name } };
    return null;
  },

  async run(m, u, api) {
    const L = lists(api.store);
    const name = m.slots.name || 'spesa';
    const list = (L[name] = L[name] || []);
    const label = name === 'spesa' ? 'la lista della spesa' : name === 'cose da fare' ? 'le cose da fare' : `la lista ${name}`;
    const toL = name === 'spesa' ? 'alla lista della spesa' : name === 'cose da fare' ? 'alle cose da fare' : `alla lista ${name}`;
    const inL = name === 'spesa' ? 'Nella lista della spesa' : name === 'cose da fare' ? 'Tra le cose da fare' : `Nella lista ${name}`;
    const fromL = name === 'spesa' ? 'nella lista della spesa' : name === 'cose da fare' ? 'tra le cose da fare' : `nella lista ${name}`;
    const last = { intent: 'list', slots: { name } };

    if (m.intent === 'read') {
      if (!list.length) return { say: `${capFirst(label)} è vuota, {h}.`, last };
      return { say: `${inL} ci sono: ${listIt(list)}.`, last };
    }
    if (m.intent === 'clear') {
      return { say: `Svuoto ${label}? Ci sono ${list.length} voci.`, expect: true, pending: { kind: 'clear', data: { name } } };
    }
    if (m.intent === 'add') {
      let raw = m.slots.raw || u.lite;
      raw = raw
        .replace(/^.*?\b(?:aggiungi|aggiungere|metti|mettere|segna|scrivi|inserisci|ricordami di comprare|devo comprare|servono|serve|mancano|manca)\b\s*/i, '')
        .replace(/\b(?:e finit[oaie]|finit[oaie])\b.*$/i, '');
      if (!m.slots.raw && /^(?:è|e|sono)?\s*finit/i.test(u.lite)) raw = u.lite.replace(/\s*(?:è|sono)?\s*finit[oaie].*$/i, '');
      const items = itemsFrom(raw);
      if (!items.length) return { say: `Cosa aggiungo ${toL}?`, expect: true, pending: { kind: 'add', data: { name } } };
      const fresh = items.filter((x) => !list.some((y) => y.toLowerCase() === x.toLowerCase()));
      list.push(...fresh);
      api.store.save();
      return { say: fresh.length ? `Aggiunto ${toL}: ${listIt(fresh)}.` : 'C\'era già, {h}.', last };
    }
    if (m.intent === 'remove') {
      const raw = u.lite.replace(/^.*?\b(?:togli|toglimi|elimina|cancella|rimuovi|leva|ho preso|ho comprato|ho fatto)\b\s*/i, '');
      const items = itemsFrom(raw);
      const removed = [];
      for (const it of items) {
        const i = list.findIndex((y) => y.toLowerCase().includes(it.toLowerCase()) || it.toLowerCase().includes(y.toLowerCase()));
        if (i >= 0) removed.push(...list.splice(i, 1));
      }
      api.store.save();
      if (!removed.length) return { say: `Non trovo ${listIt(items) || 'quella voce'} ${fromL}.`, last };
      return { say: `Tolto ${listIt(removed)}. ${list.length ? `Restano ${list.length} voci.` : `${capFirst(label)} ora è vuota.`}`, last };
    }
    return null;
  },

  async resume(u, p, api) {
    const L = lists(api.store);
    if (p.kind === 'clear') {
      if (isYes(u.text)) { L[p.data.name] = []; api.store.save(); return { say: 'Lista svuotata.' }; }
      if (isNo(u.text)) return { say: 'Va bene, la lascio com\'è.' };
      return null;
    }
    if (p.kind === 'add') {
      const items = itemsFrom(u.lite);
      if (!items.length) return null;
      return this.run({ intent: 'add', slots: { name: p.data.name, raw: u.lite } }, u, api);
    }
    return null;
  },
};

export { LIST_RE };
