import { codeBoxHtml, bindCodeButtons } from './code-box.js';
// Aggiorna l'interfaccia: stato, trascrizione, chip di sistema, orologio, registro, notifiche.

const $ = (id) => document.getElementById(id);

const LABELS = {
  idle: ['IN ATTESA', 'Dica «Klark» oppure tocchi il reattore'],
  listening: ['IN ASCOLTO', 'Parli pure'],
  thinking: ['ELABORAZIONE', 'Un istante…'],
  speaking: ['RISPOSTA', 'Tocchi il reattore per interrompere'],
  error: ['ATTENZIONE', ''],
};

export function createHud({ store, orb, platform }) {
  let currentCode = null;
  const userEl = $('user-text');
  const klarkEl = $('klark-text');
  const sourceEl = $('source');
  const transcript = $('transcript');
  let toastTimer = null;

  function setState(s, hint) {
    document.body.dataset.state = s;
    orb.setState(s);
    const [label, h] = LABELS[s] || LABELS.idle;
    $('state-label').textContent = label;
    $('state-hint').textContent = hint != null ? hint : h;
  }

  function fresh(el) {
    el.classList.remove('fresh');
    void el.offsetWidth;
    el.classList.add('fresh');
  }

  function showUser(text, partial) {
    userEl.textContent = text || (partial ? '…' : '—');
    userEl.classList.toggle('partial', !!partial);
    userEl.classList.toggle('dim', !text && !partial);
    if (!partial && text) fresh(userEl);
    transcript.scrollTop = 0;
  }

  function showKlark(text, show) {
    klarkEl.textContent = text + (show && Array.isArray(show.list) && show.list.length ? '\n\n' + show.list.join('\n') : '');
    fresh(klarkEl);
    sourceEl.textContent = show && show.source ? '↳ FONTE · ' + show.source + (show.url ? '  ↗' : '') : '';
    sourceEl.dataset.url = (show && show.url) || '';
    // codice scritto da Klark: riquadro completo sotto la risposta
    let box = $('klark-code');
    if (!box) {
      box = document.createElement('div');
      box.id = 'klark-code';
      klarkEl.insertAdjacentElement('afterend', box);
    }
    currentCode = show && show.code ? show.code : null;
    box.innerHTML = currentCode ? codeBoxHtml(currentCode, 'cur') : '';
  }

  function chip(id, cls, label) {
    const el = $(id);
    el.className = 'chip ' + (cls || '');
    el.querySelector('em').textContent = label;
  }

  function setNet(online) {
    chip('chip-net', online ? 'ok' : 'warn', online ? 'ONLINE' : 'OFFLINE');
  }

  function setWake(state) {
    const s = String(state || 'off');
    if (s === 'listening') chip('chip-wake', 'ok', 'ASCOLTO');
    else if (s === 'paused' || s === 'awake') chip('chip-wake', 'ok', 'ATTIVO');
    else if (s === 'loading') chip('chip-wake', 'warn', 'AVVIO');
    else if (s === 'calibrating') chip('chip-wake', 'warn', 'CALIBRA');
    else if (s.startsWith('errore') || s === 'denied') chip('chip-wake', 'bad', 'ERRORE');
    else chip('chip-wake', '', 'SPENTO');
  }

  function setBattery(r) {
    if (!r || !r.ok) return chip('chip-bat', '', 'BATT --');
    chip('chip-bat', r.level <= 15 && !r.charging ? 'bad' : r.level <= 30 && !r.charging ? 'warn' : 'ok', `${r.charging ? '⚡' : ''}${r.level}%`);
  }

  function tickClock() {
    const d = new Date();
    $('clock-time').textContent = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    $('clock-date').textContent = d.toLocaleDateString('it-IT', { weekday: 'short', day: '2-digit', month: 'short' });
  }
  tickClock();
  setInterval(tickClock, 10000);

  function toast(msg, ms = 2600) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }

  // ---------- Pannelli ----------
  const panels = ['panel-log', 'panel-settings'];
  function openPanel(id) {
    panels.forEach((p) => {
      const el = $(p);
      const on = p === id;
      el.classList.toggle('open', on);
      el.setAttribute('aria-hidden', on ? 'false' : 'true');
    });
  }
  function closePanels() {
    let was = false;
    panels.forEach((p) => {
      const el = $(p);
      if (el.classList.contains('open')) was = true;
      el.classList.remove('open');
      el.setAttribute('aria-hidden', 'true');
    });
    return was;
  }
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closePanels));

  // ---------- Registro ----------
  let logTab = 'log';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const when = (ts) => new Date(ts).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

  function renderLog() {
    const body = $('log-body');
    if (logTab === 'log') {
      const items = store.data.log.slice(-200).reverse();
      body.innerHTML = items.length
        ? items.map((e) => `<div class="log-item ${e.role}"><span class="who">${e.role === 'user' ? 'TU' : 'KLARK'}</span><span class="txt">${esc(e.text)}${e.code ? codeBoxHtml(e.code, 'log:' + e.ts) : ''}${e.src ? `<a class="src" data-url="${esc(e.src.url)}">↳ FONTE · ${esc(e.src.name)}${e.src.url ? ' ↗' : ''}</a>` : ''}<span class="ts">${when(e.ts)}</span></span></div>`).join('')
        : '<p class="empty">Nessuna conversazione ancora.<br>Dica «Klark» per iniziare.</p>';
    } else {
      const notes = store.data.notes.slice().reverse();
      const learned = (store.data.learned || []).slice(0, 60);
      const a = notes.map((n) => `<div class="log-item klark"><span class="who">NOTA</span><span class="txt">${esc(n.text)}<span class="ts">${when(n.ts)}</span></span></div>`).join('');
      const b = learned.map((e) => `<div class="log-item"><span class="who">IMPARATO</span><span class="txt">«${esc(e.p)}» → ${esc(e.c)}<span class="ts">${esc(e.how || '')} · usato ${e.n || 1} volte · ${when(e.ts)}</span></span></div>`).join('');
      body.innerHTML = a || b
        ? a + b
        : '<p class="empty">La memoria è vuota.<br>Provi: «Klark, ricordati che ho parcheggiato in via Roma».<br>Se Klark sbaglia, dica «intendevo…» e lo imparerà.</p>';
    }
  }
  document.querySelectorAll('.tab').forEach((t) =>
    t.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === t));
      logTab = t.dataset.tab;
      renderLog();
    })
  );
  store.onChange((k) => {
    if ((k === 'log' || k === 'notes') && $('panel-log').classList.contains('open')) renderLog();
  });

  if (platform) {
    const getCode = (k) => (k === 'cur' ? currentCode : ((store.data.log.find((e) => 'log:' + e.ts === k) || {}).code || null));
    bindCodeButtons(document.body, getCode, platform, (msg) => toast(msg, 3000));
  }

  return { setState, showUser, showKlark, setNet, setWake, setBattery, toast, openPanel, closePanels, renderLog };
}
