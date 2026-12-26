// Avvio di Klark: collega piattaforma, cervello, interfaccia e conversazione.

import { createPlatform, on } from './core/platform.js';
import { createStore } from './core/store.js';
import { sounds } from './core/sounds.js';
import { createSession } from './core/session.js';
import { Brain } from './brain/router.js';
import { createPersona } from './brain/personality.js';
import { skills } from './skills/index.js';
import { Orb } from './ui/orb.js';
import { createHud } from './ui/hud.js';
import { createSettingsPanel } from './ui/settings-panel.js';

const platform = createPlatform();
const store = createStore();
const persona = createPersona(store);
const brain = new Brain({ skills, store, platform, persona });
const orb = new Orb(document.getElementById('orb'));
const hud = createHud({ store, orb, platform });
const session = createSession({ platform, brain, store, hud, sounds, persona });

function setWake(enabled) {
  if (enabled) platform.wake.start();
  else platform.wake.stop();
  hud.setWake(enabled ? platform.wake.state() : 'off');
}
const settingsPanel = createSettingsPanel({ store, platform, hud, onWakeToggle: setWake });

// ---------- Eventi dalla piattaforma ----------
on('wake', (bg) => session.start({ fromWake: true, background: bg }));
on('wakeState', (s) => hud.setWake(s));
on('level', (v) => orb.setLevel(v));
on('partial', (t) => { if (session.active) hud.showUser(t, true); });
on('timerDone', (label) => platform.speak(`Tempo scaduto, ${persona.H()}.`, store.settings));
on('back', () => { if (!hud.closePanels()) platform.goBackground(); });
on('permissions', (st) => {
  if (st && st.mic && store.settings.wakeEnabled) setWake(true);
});
on('visibility', (v) => { if (v) refreshStatus(); });

// ---------- Comandi a tocco ----------
document.getElementById('btn-mic').addEventListener('click', () => session.start());
document.getElementById('orb-frame').addEventListener('click', () => session.start());
document.getElementById('btn-log').addEventListener('click', () => { hud.renderLog(); hud.openPanel('panel-log'); });
// Appena aggiornato (da solo o con CONTROLLA): avviso visibile, e se ero nelle impostazioni ci torno
setTimeout(() => {
  try {
    const st = platform.update && platform.update.status();
    if (!st) return;
    const seen = Number(localStorage.getItem('klark_web_seen') || 0);
    localStorage.setItem('klark_web_seen', String(st.web));
    if (seen && st.web > seen) {
      hud.toast(`✓ KLARK AGGIORNATO ALLA VERSIONE 1.0.${st.web}`, 5000);
      sounds.ready && sounds.ready();
    }
    if (localStorage.getItem('klark_reopen_settings')) {
      localStorage.removeItem('klark_reopen_settings');
      document.getElementById('btn-settings').click();
    }
  } catch (e) { /* niente */ }
}, 600);

// Nuova versione dell'app disponibile: avviso discreto, si apre il pannello SISTEMA
on('update', (r) => {
  if (r !== 'apk_needed' || document.getElementById('upd-banner')) return;
  const b = document.createElement('button');
  b.id = 'upd-banner';
  b.textContent = 'NUOVA VERSIONE DI KLARK · TOCCHI PER AGGIORNARE';
  b.style.cssText = 'position:fixed;left:12px;right:12px;bottom:14px;z-index:50;padding:12px;border:1px solid #2de2ff;background:#02121a;color:#2de2ff;font:600 12px/1.2 monospace;letter-spacing:2px';
  b.onclick = () => { b.remove(); document.getElementById('btn-settings').click(); };
  document.body.appendChild(b);
});
document.getElementById('btn-settings').addEventListener('click', () => {
  try { settingsPanel.render(); } catch (e) { const b = document.getElementById('settings-body'); if (b) b.innerHTML = '<div class="note-box">Errore: ' + String(e && e.message || e).replace(/</g, '&lt;') + '</div>'; }
  hud.openPanel('panel-settings');
});
document.getElementById('typebar').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('type-input');
  const text = input.value;
  input.value = '';
  input.blur();
  session.typed(text);
});

// Fonti cliccabili (sotto la risposta e nel registro)
document.addEventListener('click', (e) => {
  const el = e.target.closest('#source, .src');
  if (el && el.dataset.url) platform.device.openUri(el.dataset.url);
});

// ---------- Stato sistemi ----------
async function refreshStatus() {
  hud.setNet(platform.online());
  hud.setBattery(await platform.device.battery());
  hud.setWake(platform.wake.state());
}
setInterval(refreshStatus, 30000);
if (typeof window !== 'undefined') {
  window.addEventListener('online', refreshStatus);
  window.addEventListener('offline', refreshStatus);
}

// ---------- Avvio ----------
function boot() {
  hud.setState('idle');
  refreshStatus();

  // Voce maschile in stile maggiordomo, se disponibile e non già scelta
  const pickVoice = () => {
    if (store.settings.voice) return platform.setVoice(store.settings.voice);
    const vs = platform.voices() || [];
    const male = vs.find((v) => /it-it-x-it[cd]-local/i.test(v.name)) || vs.find((v) => /it-it-x-it[cd]/i.test(v.name));
    if (male) { store.set('voice', male.name); platform.setVoice(male.name); }
  };
  setTimeout(pickVoice, 1500);

  if (platform.isNative) {
    const st = platform.perms.status() || {};
    if (!st.mic) {
      hud.showKlark(`Benvenuto, ${persona.H()}. Per iniziare mi conceda i permessi: microfono, telefono, SMS e contatti.`);
      platform.perms.request();
    } else if (store.settings.wakeEnabled) {
      setWake(true);
    }
    if (!store.settings.firstRunDone) {
      store.set('firstRunDone', true);
      setTimeout(() => {
        settingsPanel.render();
        hud.openPanel('panel-settings');
        hud.toast('Completi i permessi e calibri la parola «Klark»', 4500);
      }, 2500);
    }
  } else {
    hud.showKlark('Versione browser: tocchi il microfono per parlare. Per l’ascolto sempre attivo serve l’app Android.');
    if (store.settings.wakeEnabled && platform.wake.supported) setWake(true);
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  const last = store.data.log[store.data.log.length - 1];
  if (last && last.role === 'klark' && platform.isNative && store.settings.firstRunDone) hud.showKlark(last.text);

  platform.ready();
}

boot();

// Aggiornamenti automatici e silenziosi: controllo all'avvio e ogni mezz'ora (al massimo ogni 10 minuti)
function autoUpdate() {
  try {
    const st = platform.update && platform.update.status();
    if (st && Date.now() - (st.lastCheck || 0) > 10 * 60000) platform.update.check();
  } catch (e) { /* niente */ }
}
setTimeout(autoUpdate, 4000);
setInterval(autoUpdate, 30 * 60000);
