// Piccole cose che rendono la conversazione naturale:
// "ripeti", "come?", "e tu?", "sei sicuro?", "sì" detto senza una domanda in sospeso, "perché?".

const REPEAT_RE = /^(?:ripeti|puoi ripetere|ripetilo|ridillo|ridimmelo|come|come scusa|cosa hai detto|che hai detto|non ho capito|non ho sentito|eh|scusa|prego)$/;

function lastKlark(store) {
  const log = store.data.log;
  for (let i = log.length - 1; i >= 0; i--) if (log[i].role === 'klark') return log[i].text;
  return null;
}

const RULES = [
  { re: /^(?:e tu|e te|tu come stai|e tu come stai|tu invece)$/, r: ['Io benissimo, grazie per averlo chiesto, {h}.', 'Sempre in forma, {h}. Pronto a qualsiasi cosa.'] },
  { re: /^(?:sei sicuro|davvero|ne sei certo|sicuro)$/, r: ['Ho riportato quello che ho trovato, {h}. Se vuole verifico di nuovo.', 'Per quanto posso saperlo io, sì.'] },
  { re: /^(?:hai capito|mi hai capito|capito)$/, r: ['Perfettamente, {h}.', 'Forte e chiaro.'] },
  { re: /^(?:perche|e perche|come mai)$/, r: ['Diciamo che è la risposta più sensata che ho, {h}. Se vuole posso cercare altro in rete.'] },
  { re: /^(?:si|certo|esatto|giusto|esattamente|proprio cosi)$/, r: ['Perfetto.', 'Bene, {h}.'] },
  { re: /^(?:aspetta|un attimo|un momento|aspetta un attimo)$/, r: ['Certo, prenda il suo tempo.'], expect: true },
  { re: /^(?:lascia perdere|non fa niente|fa niente|niente niente)$/, r: ['Come desidera.'], end: true },
];

export default {
  id: 'conversation',

  match(u) {
    if (REPEAT_RE.test(u.text)) return { score: 0.86, intent: 'repeat' };
    const i = RULES.findIndex((r) => r.re.test(u.text));
    if (i >= 0) return { score: 0.84, intent: 'rule', slots: { i } };
    return null;
  },

  async run(m, u, api) {
    if (m.intent === 'repeat') {
      const prev = lastKlark(api.store);
      return prev ? { say: prev, expect: true } : { say: 'Non avevo ancora detto nulla, {h}.' };
    }
    const r = RULES[m.slots.i];
    return { say: api.persona.pick(r.r), expect: !!r.expect, end: !!r.end };
  },
};
