// Cervello di Klark nel servizio: conversazione vocale ad app chiusa o a schermo spento.
// Stesso cervello, stessa memoria e stesse abilità dell'app; la grafica è il pannello fluttuante.

import { createPlatform, on } from './core/platform.js';
import { createStore } from './core/store.js';
import { sounds } from './core/sounds.js';
import { createSession } from './core/session.js';
import { Brain } from './brain/router.js';
import { createPersona } from './brain/personality.js';
import { skills } from './skills/index.js';
import { Orb } from './ui/orb.js';
import { createOverlayHud } from './ui/overlay-hud.js';

const platform = createPlatform();
const store = createStore();
const persona = createPersona(store);
const brain = new Brain({ skills, store, platform, persona });
const orb = new Orb(document.getElementById('orb'));
const hud = createOverlayHud({ orb, platform });
const session = createSession({ platform, brain, store, hud, sounds, persona });

on('wake', () => {
  store.reload();
  if (store.settings.voice) platform.setVoice(store.settings.voice);
  hud.reset();
  session.start({ fromWake: true, background: true });
});
on('level', (v) => orb.setLevel(v));
on('partial', (t) => { if (session.active) hud.showUser(t, true); });

document.getElementById('ov-close').addEventListener('click', () => {
  session.cancel();
  platform.goBackground();
});
document.getElementById('orb-frame').addEventListener('click', () => session.start({ background: true }));

if (store.settings.voice) platform.setVoice(store.settings.voice);
hud.setState('idle');
platform.ready();

// Aggiornamenti automatici e silenziosi: controllo all'avvio e ogni mezz'ora (al massimo ogni 10 minuti)
function autoUpdate() {
  try {
    const st = platform.update && platform.update.status();
    if (st && Date.now() - (st.lastCheck || 0) > 10 * 60000) platform.update.check();
  } catch (e) { /* niente */ }
}
setTimeout(autoUpdate, 4000);
setInterval(autoUpdate, 30 * 60000);
