// Versione compatta dell'HUD per il pannello fluttuante (stessi metodi di hud.js).

const $ = (id) => document.getElementById(id);
const LABELS = { idle: 'IN ATTESA', listening: 'IN ASCOLTO', thinking: 'ELABORAZIONE', speaking: 'RISPOSTA', error: 'ATTENZIONE' };

export function createOverlayHud({ orb }) {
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
    },
    reset() {
      $('user-text').textContent = '';
      $('klark-text').textContent = '';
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
