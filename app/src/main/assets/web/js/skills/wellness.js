// Benessere: respirazione guidata, rumori per dormire/concentrarsi, promemoria acqua, pomodoro, stretching,
// e risposte di supporto quando l'utente è stanco, stressato o giù.

const BREATH = ['Inspiri lentamente col naso…', 'Trattenga…', 'Espiri piano dalla bocca…'];

async function guidedBreathing(api, rounds = 3) {
  const s = api.store.settings;
  const speak = (t) => api.platform.speak(t, { rate: Math.max(0.75, (s.rate || 1) - 0.15), pitch: s.pitch });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < rounds; i++) {
    await speak(BREATH[0]); await wait(3000);
    await speak(BREATH[1]); await wait(2500);
    await speak(BREATH[2]); await wait(4000);
  }
  await speak('Molto bene. Come si sente adesso?');
}

export default {
  id: 'wellness',
  softPending: true,

  match(u) {
    const t = u.text;
    if (/\b(respirazione|facciamo (?:un )?respiro|aiutami a (?:rilassarmi|calmarmi)|esercizio di respirazione|meditazione|meditiamo|voglio rilassarmi)\b/.test(t)) return { score: 0.92, intent: 'breathe' };
    if (/\b(rumore bianco|suoni? (?:per|della|della natura|rilassant\w*)|suono della pioggia|rumore della pioggia|musica per dormire|musica rilassante|musica per studiare|musica per concentrarmi)\b/.test(t)) return { score: 0.92, intent: 'sounds' };
    if (/\b(ricordami di bere|promemoria acqua|devo bere di piu)\b/.test(t)) return { score: 0.92, intent: 'water' };
    if (/\b(pomodoro|tecnica del pomodoro|sessione di studio|devo concentrarmi)\b/.test(t)) return { score: 0.92, intent: 'pomodoro' };
    if (/\b(stretching|sgranchirmi|esercizi per la schiena)\b/.test(t)) return { score: 0.9, intent: 'stretch' };
    if (/^(?:sono|mi sento) (?:stressat\w*|nervos\w*|agitat\w*|in ansia|ansios\w*)\b/.test(t)) return { score: 0.9, intent: 'stress' };
    if (/^(?:sono|mi sento) (?:triste|giu|giù|depress\w*|abbattut\w*)\b|^mi sento sol[oa]$|^sono sol[oa]$|^(?:che giornata|giornata (?:pesante|storta|no))/.test(t)) return { score: 0.9, intent: 'sad' };
    if (/^(?:sono|mi sento) (?:stanc\w*|distrutt\w*|cotto|cotta|esaust\w*)\b|^ho sonno$/.test(t)) return { score: 0.9, intent: 'tired' };
    if (/^(?:sono|mi sento) (?:felice|content\w*|carico|carica|alla grande|benissimo)\b/.test(t)) return { score: 0.9, intent: 'happy' };
    if (/^ho fame$|^che fame$/.test(t)) return { score: 0.85, intent: 'hungry' };
    return null;
  },

  async run(m, u, api) {
    const p = api.persona;
    switch (m.intent) {
      case 'breathe':
        return { say: 'Facciamo insieme tre respiri profondi. Si metta comodo e segua la mia voce.', after: () => guidedBreathing(api), expect: true };
      case 'sounds': {
        const what = /pioggia/.test(u.text) ? 'suono della pioggia per dormire' : /studi|concentr/.test(u.text) ? 'musica per concentrarsi' : /bianco/.test(u.text) ? 'rumore bianco' : 'musica rilassante per dormire';
        return { say: `Metto ${what}.`, leaves: true, after: () => api.platform.device.openUri(`https://www.youtube.com/results?search_query=${encodeURIComponent(what)}`) };
      }
      case 'water': {
        let n = 0;
        for (let h = 1; h <= 8; h++) { const r = await api.platform.device.timer(h * 3600, 'Beva un bicchiere d\'acqua'); if (r && r.ok) n++; }
        return { say: n ? 'Fatto: per le prossime otto ore le ricorderò ogni ora di bere un bicchiere d\'acqua.' : 'Non sono riuscito a impostare i promemoria, {h}.' };
      }
      case 'pomodoro': {
        const r = await api.platform.device.timer(25 * 60, 'Pausa! Sono passati 25 minuti');
        return { say: r && r.ok ? 'Sessione di concentrazione avviata: venticinque minuti, poi le dico io quando fare una pausa di cinque. Buon lavoro!' : 'Non riesco ad avviare il timer, {h}.' };
      }
      case 'stretch':
        return { say: 'Tre esercizi veloci: alzi le braccia verso il soffitto e si allunghi per dieci secondi. Poi ruoti lentamente le spalle all\'indietro per cinque volte. Infine pieghi la testa piano a destra e a sinistra. Fatto? Sentirà subito la differenza.' };
      case 'stress':
        return { say: 'Capisco, {h}. Vuole che facciamo insieme un minuto di respirazione? Aiuta davvero.', expect: true, pending: { kind: 'offerBreath' } };
      case 'sad':
        return { say: p.pick(['Mi dispiace, {h}. Vuole raccontarmi cosa è successo? A volte parlarne aiuta.', 'Le giornate storte capitano anche ai migliori. Se le va di parlarne, sono qui.']), expect: true };
      case 'tired':
        return { say: p.pick(['Si merita una pausa, {h}. Vuole che le metta un po\' di musica rilassante o un timer per un riposino?', 'Allora rallentiamo un attimo. Un bicchiere d\'acqua e dieci minuti di pausa fanno miracoli.']), expect: true };
      case 'happy':
        return { say: p.pick(['Che bello sentirlo, {h}! Cosa la rende così di buon umore?', 'Fantastico! La sua energia è contagiosa.']), expect: true };
      case 'hungry':
        return { say: 'Anche io avrei fame, se potessi. Vuole che le cerchi una ricetta veloce o un posto dove ordinare?', expect: true };
    }
    return null;
  },

  async resume(u, pnd, api) {
    if (pnd.kind !== 'offerBreath') return null;
    if (/^(si|ok|va bene|certo|dai|volentieri)\b/.test(u.text)) return this.run({ intent: 'breathe' }, u, api);
    if (/^(no|non ora|dopo)\b/.test(u.text)) return { say: 'Va bene. Sono qui se cambia idea.' };
    return null;
  },
};
