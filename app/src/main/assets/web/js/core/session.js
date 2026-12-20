// Gestisce una conversazione: ascolta -> capisce -> risponde -> (se serve) ascolta ancora.
// Mentre Klark pensa o parla resta in ascolto della parola "Klark": se la dici si interrompe
// subito e ti ascolta. Se chiudi il pannello tutto si ferma e nessuna risposta arriva in ritardo.

import { on } from './platform.js';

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
  let turn = 0; // ogni domanda ha un numero: le risposte "vecchie" vengono scartate
  let interrupt = null; // risolve la turnazione in corso quando arriva "Klark" o la chiusura

  const voice = () => ({ rate: store.settings.rate, pitch: store.settings.pitch });

  function waitInterrupt() {
    return new Promise((r) => (interrupt = r));
  }
  function fireInterrupt(kind) {
    if (interrupt) {
      const r = interrupt;
      interrupt = null;
      r(kind);
      return true;
    }
    return false;
  }

  // "Klark" detto mentre pensa/parla
  on('barge', (kind) => {
    if (active) {
      platform.stopSpeaking();
      if (platform.ai && platform.ai.cancel) platform.ai.cancel();
      fireInterrupt('barge');
    } else {
      start({ fromWake: true, background: platform.isService && platform.isService() });
    }
  });

  async function speak(text, show, myTurn) {
    if (myTurn !== turn) return;
    hud.setState('speaking');
    hud.showKlark(text, show);
    if (active) platform.bargeIn(true, text); // le parole che dico io non mi interrompono
    await platform.speak(text, voice());
    if (active) platform.bargeIn(true, '');
  }

  /** Una domanda → una risposta. Restituisce la risposta, oppure null se è stata interrotta. */
  async function respond(text, myTurn, alts) {
    hud.showUser(text);
    hud.setState('thinking');
    const pending = brain.handle(text, alts || []);
    const wait = (ms) => new Promise((r) => setTimeout(() => r(true), ms));
    const slow = await Promise.race([pending.then(() => false), wait(1800)]);
    if (slow && myTurn === turn) {
      platform.speak(persona.pick(['Un attimo.', 'Ci penso.', 'Vediamo…', 'Un istante.']), voice());
      hud.setState('thinking');
      // se ci mette ancora, lo dico: mai silenzi lunghi
      const verySlow = await Promise.race([pending.then(() => false), wait(9000)]);
      if (verySlow && myTurn === turn) {
        platform.speak(persona.pick(['Ci sto ragionando, ancora un momento.', 'Sto mettendo insieme le idee.', 'Quasi pronto.']), voice());
        hud.setState('thinking');
      }
    }
    const reply = await pending;
    if (myTurn !== turn) return null; // interrotta nel frattempo: non dico nulla
    await speak(reply.say, reply.show, myTurn);
    if (myTurn !== turn) return null;
    // ragionamento lungo: il resto arriva mentre parlava, lo dico subito dopo
    if (reply.more) {
      hud.setState('thinking');
      const more = await reply.more.catch(() => null);
      if (myTurn !== turn) return null;
      if (more) {
        const filled = more.replace(/\{h\}/g, persona.H());
        await speak(filled, reply.show, myTurn);
        hud.showKlark(reply.say + ' ' + filled, reply.show);
      }
      if (myTurn !== turn) return null;
    }
    if (reply.after) {
      try { await reply.after(); } catch (e) { console.error(e); }
    }
    return reply;
  }

  async function start({ fromWake = false, background = false } = {}) {
    if (active) {
      // tocco sul reattore mentre parla/pensa: interrompo e torno ad ascoltare
      platform.stopSpeaking();
      fireInterrupt('barge');
      return;
    }
    active = true;
    platform.sessionStart();
    platform.keepScreenOn(true);
    if (!(fromWake && platform.isNative)) sounds.wake(); // su Android il bip lo fa già il servizio
    try {
      if (fromWake && store.settings.greetOnWake) {
        const myTurn = ++turn;
        platform.bargeIn(true);
        await Promise.race([speak(persona.line('wake'), null, myTurn), waitInterrupt()]);
        interrupt = null;
      }
      let silences = 0;
      let lastReply = null;
      while (active) {
        hud.setState('listening');
        hud.showUser('', true);
        const { text, err, alts } = await platform.listen();
        if (!active) break;
        if (!text) {
          if (err && !SILENCE.has(err)) {
            hud.setState('error', ERR_TEXT[err] || 'Errore di ascolto (' + err + ')');
            sounds.error();
            await new Promise((r) => setTimeout(r, 1800));
            if (++silences > 2) break;
            continue;
          }
          // Silenzio. Come Alexa: dopo una risposta normale torno in stand by;
          // se avevo fatto una domanda (gioco, conferma, scelta) aspetto di più e la ricordo una volta.
          silences++;
          const asked = !!(lastReply && lastReply.pending);
          if (!asked || silences >= 3) {
            if (asked) {
              const myTurn = ++turn;
              await speak(persona.pick(['Va bene, ne riparliamo dopo.', 'Nessun problema, resto in stand by.']), null, myTurn);
            }
            break;
          }
          if (silences === 2) {
            const myTurn = ++turn;
            platform.bargeIn(true);
            await speak(persona.pick(['Ci sono ancora, {h}. La ascolto.', 'Prenda pure il suo tempo, aspetto la risposta.']).replace('{h}', persona.H()), null, myTurn);
          }
          continue;
        }
        silences = 0;
        const myTurn = ++turn;
        platform.bargeIn(true); // da qui "Klark" interrompe
        const outcome = await Promise.race([
          respond(text, myTurn, alts).then((r) => ({ reply: r })),
          waitInterrupt().then((k) => ({ interrupted: k })),
        ]);
        interrupt = null;
        if (outcome.interrupted) {
          turn++; // la risposta in corso, se arriva, viene ignorata
          if (outcome.interrupted === 'cancel' || !active) break;
          sounds.listen();
          continue; // "Klark": torno subito ad ascoltare
        }
        const reply = outcome.reply;
        if (!reply) continue;
        lastReply = reply;
        if (reply.end || reply.leaves) break;
        if (!reply.expect && !store.settings.continuous) break;
      }
    } catch (e) {
      console.error(e);
    } finally {
      active = false;
      interrupt = null;
      platform.sessionEnd();
      platform.keepScreenOn(false);
      hud.setState('idle');
      const u = document.getElementById('user-text');
      if (u && u.classList.contains('partial')) hud.showUser('');
      sounds.sleep();
      if (background && platform.wokeFromBackground()) setTimeout(() => platform.goBackground(), 1200);
    }
  }

  /** Comando scritto dalla tastiera */
  async function typed(text) {
    if (!text.trim()) return;
    if (active) cancel();
    platform.sessionStart();
    const myTurn = ++turn;
    try {
      return await respond(text, myTurn);
    } finally {
      platform.sessionEnd();
      hud.setState('idle');
    }
  }

  /** Chiusura del pannello o stop: ferma ascolto, voce, IA, e scarta le risposte in arrivo. */
  function cancel() {
    turn++;
    platform.stopListening();
    platform.stopSpeaking();
    if (platform.ai && platform.ai.cancel) platform.ai.cancel();
    fireInterrupt('cancel');
    active = false;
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
