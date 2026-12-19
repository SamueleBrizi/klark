// Gestisce una conversazione: ascolta -> capisce -> risponde -> (se serve) ascolta ancora.

const SILENCE = new Set(['6', '7', 'no-speech', 'aborted', 'stopped', 'replaced', 'timeout']);
const ERR_TEXT = {
  '9': 'Mi serve il permesso del microfono.',
  'not-allowed': 'Mi serve il permesso del microfono.',
  unavailable: 'Il riconoscimento vocale non è disponibile: installi o aggiorni l’app Google.',
  unsupported: 'Questo browser non supporta il riconoscimento vocale.',
  '2': 'Problema di rete durante l’ascolto.',
  network: 'Problema di rete durante l’ascolto.',
  '13': 'Pacchetto vocale italiano offline non installato.',
};

export function createSession({ platform, brain, store, hud, sounds, persona }) {
  let active = false;
  let speaking = false;

  async function speak(text, show) {
    hud.setState('speaking');
    hud.showKlark(text, show);
    speaking = true;
    await platform.speak(text, { rate: store.settings.rate, pitch: store.settings.pitch });
    speaking = false;
  }

  async function respond(text) {
    hud.showUser(text);
    hud.setState('thinking');
    const pending = brain.handle(text);
    const slow = await Promise.race([pending.then(() => false), new Promise((r) => setTimeout(() => r(true), 1600))]);
    if (slow) {
      platform.speak(persona.pick(['Un attimo.', 'Ci penso.', 'Vediamo…', 'Un istante, {h}.']).replace('{h}', persona.H()), { rate: store.settings.rate, pitch: store.settings.pitch });
      hud.setState('thinking');
    }
    const reply = await pending;
    await speak(reply.say, reply.show);
    if (reply.after) {
      try { await reply.after(); } catch (e) { console.error(e); }
    }
    return reply;
  }

  async function start({ fromWake = false, background = false } = {}) {
    if (active) {
      // Toccare il reattore mentre parla: interrompe e torna ad ascoltare
      if (speaking) platform.stopSpeaking();
      return;
    }
    active = true;
    platform.sessionStart();
    platform.keepScreenOn(true);
    if (!(fromWake && platform.isNative)) sounds.wake(); // su Android il bip lo fa già il servizio
    try {
      if (fromWake && store.settings.greetOnWake) await speak(persona.line('wake'));
      while (active) {
        hud.setState('listening');
        hud.showUser('', true);
        const { text, err } = await platform.listen();
        if (!active) break;
        if (!text) {
          if (err && !SILENCE.has(err)) {
            hud.setState('error', ERR_TEXT[err] || 'Errore di ascolto (' + err + ')');
            sounds.error();
            await new Promise((r) => setTimeout(r, 1800));
          }
          break;
        }
        const reply = await respond(text);
        if (reply.end || reply.leaves) break;
        if (!reply.expect && !store.settings.continuous) break;
      }
    } catch (e) {
      console.error(e);
    } finally {
      active = false;
      platform.sessionEnd();
      platform.keepScreenOn(false);
      hud.setState('idle');
      if (document.getElementById('user-text').classList.contains('partial')) hud.showUser('');
      sounds.sleep();
      if (background && platform.wokeFromBackground()) setTimeout(() => platform.goBackground(), 1200);
    }
  }

  /** Comando scritto dalla tastiera */
  async function typed(text) {
    if (!text.trim()) return;
    if (active) cancel();
    platform.sessionStart();
    try {
      const reply = await respond(text);
      hud.setState('idle');
      return reply;
    } finally {
      platform.sessionEnd();
      hud.setState('idle');
    }
  }

  function cancel() {
    active = false;
    platform.stopListening();
    platform.stopSpeaking();
  }

  return {
    start,
    typed,
    cancel,
    get active() {
      return active;
    },
  };
}
