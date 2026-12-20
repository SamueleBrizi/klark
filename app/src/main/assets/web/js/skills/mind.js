// "La testa" di Klark: pareri, ragionamenti, perché, consigli e conversazione libera.
// Con il cervello IA installato risponde come una persona, usando il contesto della conversazione.
// Senza cervello IA spiega come attivarlo invece di dare risposte a caso.

import { askAIStream, aiReady, contextFromLast } from '../brain/ai.js';

const OPINION_RE =
  /\b(secondo te|tu cosa ne pensi|cosa ne pensi|che ne pensi|che ne dici|il tuo parere|la tua opinione|consigliami|cosa mi consigli|che mi consigli|cosa faresti|tu cosa faresti|meglio .+ o .+|perche|come mai|spiegami meglio|in che senso|e quindi|ragiona|pensaci|dimmi la tua|ti piace|preferisci|chi e piu forte|chi e il migliore|qual e il migliore|cosa dovrei)\b/;

export default {
  id: 'mind',

  match(u) {
    if (OPINION_RE.test(u.text)) return { score: 0.7, intent: 'think', slots: {} };
    return null;
  },

  async run(m, u, api) {
    const last = api.ctx.getLast();
    if (!aiReady(api)) {
      return {
        say: 'Per ragionare e darle un parere mio mi serve il cervello IA, {h}. Può installarlo gratis da SISTEMA, alla voce Cervello IA: funziona anche senza internet.',
      };
    }
    const context = contextFromLast(last);
    const ans = await askAIStream(api, u.raw, context);
    if (!ans) return { say: 'Ci sto mettendo troppo a ragionare, {h}. Me lo richiede in modo più semplice?', expect: true };
    return { say: ans.first, more: ans.more, expect: true };
  },
};

/** Usato dal router quando nessuna regola capisce la frase. */
export async function freeTalk(u, api) {
  const last = api.ctx.getLast();
  const ans = await askAIStream(api, u.raw, contextFromLast(last));
  return ans ? { say: ans.first, more: ans.more, expect: true } : null;
}
