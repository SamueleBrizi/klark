import { codeBoxHtml, bindCodeButtons } from './code-box.js';
// Versione compatta dell'HUD per il pannello fluttuante (stessi metodi di hud.js).

const $ = (id) => document.getElementById(id);
const LABELS = { idle: 'IN ATTESA', listening: 'IN ASCOLTO', thinking: 'ELABORAZIONE', speaking: 'RISPOSTA', error: 'ATTENZIONE' };

export function createOverlayHud({ orb, platform }) {
  let currentCode = null;
  if (platform) bindCodeButtons(document.body, () => currentCode, platform, (msg) => { const el = $('klark-text'); el.textContent = msg; });
  return {
    setState(s, hint) {
      document.body.dataset.state = s;
      orb.setState(s);
      $('state-label').textContent = s === 'error' && hint ? hint.toUpperCase().slice(0, 40) : LABELS[s] || LABELS.idle;
    },
    showUser(text, partial) {
      const el = $('user-text');
      el.textContent = text || '';
      el.classList.toggle('partial', !!partial);
    },
    showKlark(text, show) {
      const el = $('klark-text');
      el.textContent = (text || '') + (show && Array.isArray(show.list) && show.list.length ? '\n\n' + show.list.join('\n') : '');
      el.classList.toggle('has-list', !!(show && Array.isArray(show.list) && show.list.length));
      el.scrollTop = 0;
      // nel pannello piccolo: solo il pulsante COPIA (il codice intero è nel REGISTRO dell'app)
      currentCode = show && show.code ? show.code : null;
      let box = $('ov-code');
      if (!box) {
        box = document.createElement('div');
        box.id = 'ov-code';
        el.insertAdjacentElement('afterend', box);
      }
      box.innerHTML = currentCode ? codeBoxHtml(currentCode, 'cur', { compact: true }) : '';
    },
    reset() {
      $('user-text').textContent = '';
      $('klark-text').textContent = '';
      if ($('ov-code')) $('ov-code').innerHTML = '';
      currentCode = null;
    },
    setNet() {},
    setWake() {},
    setBattery() {},
    toast() {},
    openPanel() {},
    closePanels() { return false; },
    renderLog() {},
  };
}
