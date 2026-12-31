// Pannello SISTEMA: permessi, parola di attivazione (con calibrazione), voce, messaggi, memoria.

import { on } from '../core/platform.js';
import { testBrain } from '../brain/cloud.js';

const COMMON = new Set('e il la lo i gli le un una uno di a da in con su per che non si no ma o ho ha sono chi cosa ci mi ti clara chiara carla carlo marco'.split(' '));

export function createSettingsPanel({ store, platform, hud, onWakeToggle }) {
  const body = document.getElementById('settings-body');
  const s = store.settings;
  const P = platform;

  const sw = (key, checked) => `<label class="switch"><input type="checkbox" data-key="${key}" ${checked ? 'checked' : ''}><span></span></label>`;
  const row = (title, sub, ctrl) => `<div class="row"><div class="lbl"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div>${ctrl}</div>`;

  function permRows() {
    if (!P.isNative) {
      return `<div class="note-box">Stai usando la versione browser: funziona solo con la pagina aperta. Per l'ascolto a schermo spento, chiamate dirette e SMS serve l'app Android di Klark.</div>`;
    }
    const st = P.perms.status() || {};
    const b = (ok, label, action) => (ok ? `<span class="btn done">ATTIVO</span>` : `<button class="btn" data-perm="${action}">${label}</button>`);
    return [
      row('Microfono, telefono, SMS, contatti', 'Per ascoltare, chiamare e scrivere ai contatti', b(st.mic && st.phone && st.sms && st.contacts, 'CONCEDI', 'runtime')),
      row('Notifiche', 'Mostra che Klark è in ascolto', b(st.notifications, 'CONCEDI', 'runtime')),
      row('Mostra sopra altre app', 'Serve per accendere lo schermo quando dice «Klark»', b(st.overlay, 'APRI', 'overlay')),
      row('Invio automatico messaggi', 'Klark preme INVIA da solo su WhatsApp, Telegram e Instagram (Accessibilità → App installate → Klark)', b(st.autosend, 'APRI', 'accessibility')),
      row('Batteria senza limiti', 'Evita che il telefono spenga Klark in background', b(st.battery, 'APRI', 'battery')),
      row('App assistente predefinita', 'Facoltativo: tenendo premuto il tasto laterale si apre Klark', `<button class="btn" data-perm="assistant">APRI</button>`),
    ].join('');
  }

  function aiSection() {
    const a = (P.ai && P.ai.status()) || {};
    const speed = a.lastMs ? ` Ultima risposta in ${(a.lastMs / 1000).toFixed(1).replace('.', ',')} s.` : '';
    const gb = (n) => (n / 1e9).toFixed(1).replace('.', ',') + ' GB';
    const models = [
      { id: 'fast', name: 'Veloce · 0,5 GB', desc: 'Risponde in pochi secondi. Consigliato per questo telefono.' },
      { id: 'full', name: 'Completo · 1,6 GB', desc: 'Ragiona meglio ma è molto più lento.' },
    ];
    const rows = models.map((m) => {
      const st = a[m.id] || {};
      let ctrl;
      let sub = m.desc;
      if (st.installed) {
        ctrl = a.active === m.id
          ? `<span class="btn done">IN USO</span>`
          : `<button class="btn" data-ai-use="${m.id}">USA</button>`;
        ctrl += ` <button class="btn danger" data-ai-del="${m.id}">✕</button>`;
      } else if (st.downloading) {
        sub = `Download in corso: ${st.progress || 0}%`;
        ctrl = `<span class="btn done">${st.progress || 0}%</span>`;
      } else {
        ctrl = `<button class="btn solid" data-ai-dl="${m.id}">SCARICA</button>`;
      }
      return row(m.name, sub, `<span style="display:flex;gap:6px">${ctrl}</span>`);
    }).join('');
    const info = a.installed
      ? `In uso: ${a.active === 'fast' ? 'Veloce' : 'Completo'}${a.backend ? ' · ' + (a.backend === 'GPU' ? 'scheda grafica' : 'processore') : ''}.${speed} Spazio libero: ${gb(a.free || 0)}.`
      : `Gratis, sul telefono, funziona anche offline. Spazio libero: ${gb(a.free || 0)}.`;
    const gpuRow = a.installed
      ? row('Usa la scheda grafica', a.gpuFailed ? 'Disattivata in automatico: su questo telefono la GPU dava problemi.' : 'Più veloce. Se dà problemi, Klark passa da solo al processore.', `<label class="switch"><input type="checkbox" id="ai-gpu" ${a.gpu && !a.gpuFailed ? 'checked' : ''}><span></span></label>`)
      : '';
    return `<section class="sec"><h3>CERVELLO IA</h3>
      ${rows}
      ${gpuRow}
      <div class="note-box">${info} Con il cervello IA Klark ragiona sul contesto, dà pareri, spiega i perché e riassume quello che trova in rete. I comandi restano immediati.</div>
    </section>`;
  }

  const escA = (x) => String(x || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function brainSection() {
    const g = (s.geminiKey || '').trim();
    return `<section class="sec"><h3>CERVELLO POTENTE</h3>
      <div class="note-box">Con un cervello potente Klark ragiona e chiacchiera come Gemini o Alexa: capisce l'ironia, segue il discorso e cerca su Google. Klark usa prima il PC di casa (se acceso), poi Gemini, e senza internet il cervello del telefono. Contatti e messaggi restano sul telefono.</div>
      ${row('Google Gemini (gratis)', g ? 'Chiave inserita' + (s.geminiModel ? ' · ' + escA(s.geminiModel) : '') : 'Crea una chiave gratuita e incollala qui', `<button class="btn" id="brain-key">CREA CHIAVE</button>`)}
      ${row('Chiave Gemini', '', `<input type="password" autocomplete="off" data-key="geminiKey" value="${escA(g)}" placeholder="AQ... oppure AIza...">`)}
      ${(() => { try { const e = localStorage.getItem('klark_gemini_error'); return e ? `<div class="note-box">⚠ Ultimo problema con Gemini: ${escA(e)}</div>` : ''; } catch (x) { return ''; } })()}
      ${row('Prova Gemini', '<span id="brain-g-res"></span>', `<button class="btn" id="brain-test-g">PROVA</button>`)}
      ${row('PC di casa (Ollama)', 'Indirizzo del PC, es. 192.168.1.20', `<input type="text" data-key="pcUrl" value="${escA(s.pcUrl || '')}" placeholder="192.168.1.20">`)}
      ${row('Modello sul PC', 'Es. qwen2.5:7b', `<input type="text" data-key="pcModel" value="${escA(s.pcModel || 'qwen2.5:7b')}">`)}
      ${row('Prova PC', '<span id="brain-p-res"></span>', `<button class="btn" id="brain-test-p">PROVA</button>`)}
    </section>`;
  }

  function updateSection() {
    const u = P.update && P.update.status();
    if (!u) return '';
    const apk = u.apkNeeded;
    return `<section class="sec"><h3>AGGIORNAMENTI</h3>
      ${row('Versione', `App 1.0.${u.app} · cervello e comandi 1.0.${u.web}${u.latest ? ' · ultima disponibile 1.0.' + u.latest : ''}`, `<button class="btn" id="upd-check">CONTROLLA</button>`)}
      <div class="note-box" id="upd-res">Klark si aggiorna da solo, in automatico, senza che lei debba fare niente. Solo quando cambia la parte interna dell'app le chiederà di toccare Installa.</div>
      ${apk ? row('Nuova versione dell\'app', 'Serve installarla per avere le ultime funzioni', `<button class="btn solid" id="upd-apk">AGGIORNA APP</button>`) : ''}
    </section>`;
  }

  // Voci neurali: naturali, offline, gratis e senza limiti (anche "la mia voce" dal laboratorio)
  function neuralSection() {
    const n = P.neural && P.neural.status();
    if (!n) return '';
    const pr = n.progress || {};
    const rows = n.voices.map((v) => {
      const busy = pr.id === v.id && (pr.state === 'downloading' || pr.state === 'installing');
      const inUse = n.selected === v.id;
      let btns;
      if (busy) btns = `<span class="btn done">${pr.state === 'downloading' ? 'SCARICO…' : 'INSTALLO…'}</span>`;
      else if (v.installed) btns = `${inUse ? '<span class="btn done">IN USO</span>' : `<button class="btn solid" data-nv-use="${v.id}">USA</button>`}<button class="btn danger" data-nv-del="${v.id}">✕</button>`;
      else if (v.custom) btns = `<button class="btn" id="nv-lab">CREA</button><button class="btn solid" id="nv-import">IMPORTA</button>`;
      else btns = `<button class="btn" data-nv-dl="${v.id}">SCARICA</button>`;
      const sub = v.custom ? escA(v.desc) : `${escA(v.desc)} · ${v.size} MB`;
      return row(escA(v.name), sub + (pr.id === v.id && pr.state === 'error' ? ' · installazione non riuscita, riprovi' : ''), `<div class="btn-row">${btns}</div>`);
    }).join('');
    return `<section class="sec"><h3>VOCE NEURALE</h3>
      <div class="note-box">Voci molto più naturali di quella di Google: funzionano senza internet, gratis e senza limiti. Con "La mia voce" Klark parla con una voce creata da un file audio: tocchi CREA per aprire il laboratorio, poi IMPORTA per caricare il file che ottiene.</div>
      ${row('Voce di Google', 'Quella classica del telefono', n.selected ? '<button class="btn" data-nv-use="">USA</button>' : '<span class="btn done">IN USO</span>')}
      ${rows}
      ${n.voices.some((v) => v.custom && v.installed) ? row('Sostituisci la mia voce', 'Importa un altro zip dal laboratorio', '<button class="btn" id="nv-import">IMPORTA</button>') : ''}
      <div class="note-box" id="nv-res" style="display:none"></div>
    </section>`;
  }

  function bindNeural() {
    if (!P.neural) return;
    const msg = (t) => { const el = body.querySelector('#nv-res'); if (el) { el.style.display = ''; el.textContent = t; } };
    body.querySelectorAll('[data-nv-dl]').forEach((b) => b.addEventListener('click', () => { P.neural.download(b.dataset.nvDl); render(); pollNeural(); }));
    body.querySelectorAll('[data-nv-use]').forEach((b) => b.addEventListener('click', () => {
      P.neural.select(b.dataset.nvUse);
      render();
      setTimeout(() => P.speak(`Eccomi, ${s.honorific || 'signore'}. Le piace questa voce?`, { rate: s.rate, pitch: s.pitch }), 900);
    }));
    body.querySelectorAll('[data-nv-del]').forEach((b) => b.addEventListener('click', () => { P.neural.remove(b.dataset.nvDel); render(); }));
    const lab = body.querySelector('#nv-lab');
    if (lab) lab.addEventListener('click', () => {
      const url = 'https://colab.research.google.com/github/SamueleBrizi/klark/blob/main/colab/klark_voce.ipynb';
      if (P.device && P.device.openUri) P.device.openUri(url); else window.open(url);
    });
    body.querySelectorAll('#nv-import').forEach((b) => b.addEventListener('click', () => {
      if (!P.neural.importZip()) msg('Non riesco ad aprire la scelta dei file: apra Klark a schermo intero e riprovi.');
    }));
  }

  let neuralTimer = null;
  function pollNeural() {
    clearInterval(neuralTimer);
    neuralTimer = setInterval(() => {
      const n = P.neural && P.neural.status();
      const st = n && n.progress && n.progress.state;
      if (!st || st === 'done' || st === 'error') { clearInterval(neuralTimer); if (document.getElementById('panel-settings').classList.contains('open')) render(); }
    }, 1500);
  }

  on('voiceImport', (r) => {
    const el = body.querySelector('#nv-res');
    if (r.ok === null) { if (el) { el.style.display = ''; el.textContent = 'Importo la voce…'; } return; }
    render();
    const el2 = body.querySelector('#nv-res');
    if (el2) { el2.style.display = ''; el2.textContent = r.ok ? 'Voce importata e attivata!' : 'Importazione non riuscita: ' + (r.error || 'errore'); }
    if (r.ok) setTimeout(() => P.speak(`Eccomi, ${s.honorific || 'signore'}. Da ora parlo con questa voce.`, { rate: s.rate, pitch: s.pitch }), 1200);
  });

  function diagSection() {
    const d = P.diagnostics() || {};
    const esc = (x) => String(x || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const lines = (d.lines || []).slice(-15).reverse().map(esc).join('<br>');
    const lastErr = (() => { try { return localStorage.getItem('klark_last_error') || ''; } catch (e) { return ''; } })();
    return `<section class="sec"><h3>DIAGNOSTICA</h3>${lastErr ? `<div class="note-box">Ultimo errore: ${esc(lastErr)}</div>` : ''}
      ${row('Servizio di ascolto', d.service ? 'Attivo · stato: ' + esc(d.state) : 'Spento', `<button class="btn" id="diag-restart">RIAVVIA</button>`)}
      ${row('Ultima cosa sentita', `<span id="diag-heard">${esc(d.lastHeard) || '—'}</span>`, '')}
      ${row('Parole che mi attivano', esc((d.words || []).join(', ')), `<button class="btn" id="diag-copy">COPIA LOG</button>`)}
      <div class="note-box" style="font-family:var(--mono);font-size:11px;border-left-color:var(--cyan)">${lines || 'Nessun evento registrato.'}</div>
      ${d.crash ? `<div class="note-box" style="font-family:var(--mono);font-size:10.5px;border-left-color:var(--red)">Ultimo errore grave:<br>${esc(d.crash).slice(0, 600)}</div>` : ''}
    </section>`;
  }

  function voiceOptions() {
    const vs = P.voices() || [];
    if (!vs.length) return '<option value="">Predefinita</option>';
    return ['<option value="">Predefinita</option>']
      .concat(vs.map((v) => `<option value="${v.name}" ${v.name === s.voice ? 'selected' : ''}>${v.name}${v.network ? ' (online)' : ''}</option>`))
      .join('');
  }

  // Una sezione che va in errore non deve impedire l'apertura di tutto il pannello
  const safe = (fn, title) => {
    try { return fn(); } catch (e) { return `<section class="sec"><h3>${title}</h3><div class="note-box">Sezione non disponibile: ${String(e && e.message || e).replace(/</g, '&lt;')}</div></section>`; }
  };

  function render() {
    let words = '';
    try { words = P.wake.getWords().join(', '); } catch (e) { words = 'klark'; }
    body.innerHTML = `
      <section class="sec"><h3>STATO SISTEMI</h3>${safe(permRows, 'PERMESSI')}</section>

      <section class="sec"><h3>ATTIVAZIONE VOCALE</h3>
        ${row('Ascolto sempre attivo', P.isNative ? 'Risponde a «Klark» anche a schermo spento e senza internet' : 'Ascolta «Klark» finché la pagina è aperta', sw('wakeEnabled', s.wakeEnabled))}
        ${P.isNative ? row('Reattività alta', 'Si attiva un attimo prima, ma rischia di sentirsi chiamare per sbaglio. Consigliato: spento', `<label class="switch"><input type="checkbox" id="wake-high" ${(() => { try { return P.wake.getHigh(); } catch (e) { return false; } })() ? 'checked' : ''}><span></span></label>`) : ''}
        ${P.isNative ? row('Parole che mi attivano', 'Separate da virgola', `<input type="text" id="wake-words" value="${words}">`) : ''}
        ${P.isNative ? row('Calibra la parola «Klark»', 'Consigliato al primo avvio: impara come pronuncia il mio nome', `<button class="btn solid" id="calib-start">CALIBRA</button>`) : ''}
        <div class="calib" id="calib">
          <p>Dica <b>«Klark»</b> quattro volte, con una pausa di un secondo tra una e l'altra.</p>
          <div class="heard" id="calib-heard">In ascolto…</div>
          <div class="actions"><button class="btn solid" id="calib-save" disabled>SALVA</button><button class="btn" id="calib-retry">RIPROVA</button><button class="btn danger" id="calib-cancel">ANNULLA</button></div>
        </div>
      </section>

      ${safe(brainSection, 'CERVELLO POTENTE')}
      ${P.isNative ? safe(aiSection, 'CERVELLO IA') : ''}

      <section class="sec"><h3>IDENTITÀ</h3>
        ${row('Come la chiamo', 'Es. signore, oppure il suo nome', `<input type="text" data-key="honorific" value="${s.honorific || ''}">`)}
        ${row('Il suo nome', '', `<input type="text" data-key="userName" value="${s.userName || ''}">`)}
        ${row('Città predefinita', 'Per il meteo senza specificare la città', `<input type="text" data-key="city" value="${s.city || ''}">`)}
      </section>

      <section class="sec"><h3>VOCE</h3>
        ${row('Voce', 'Le voci maschili hanno spesso it-x-itc o itd nel nome', `<select data-key="voice">${voiceOptions()}</select>`)}
        ${row('Velocità', '', `<input type="range" min="0.6" max="2.2" step="0.05" data-key="rate" value="${s.rate}">`)}
        ${row('Tono', '', `<input type="range" min="0.5" max="1.6" step="0.05" data-key="pitch" value="${s.pitch}">`)}
        ${row('Prova voce', '', `<button class="btn" id="voice-test">ASCOLTA</button>`)}
        ${row('Risponde «Sì, signore?»', 'Quando lo chiama per nome', sw('greetOnWake', s.greetOnWake))}
        ${row('Conversazione continua', 'Dopo ogni risposta resta in ascolto per un seguito', sw('continuous', s.continuous))}
      </section>

      ${P.isNative ? safe(neuralSection, 'VOCE NEURALE') : ''}

      <section class="sec"><h3>MESSAGGI E MUSICA</h3>
        ${row('Messaggi con', '', `<select data-key="msgChannel"><option value="sms" ${s.msgChannel === 'sms' ? 'selected' : ''}>SMS (invio diretto)</option><option value="whatsapp" ${s.msgChannel === 'whatsapp' ? 'selected' : ''}>WhatsApp</option></select>`)}
        ${row('Chiedi conferma prima di inviare', 'Evita messaggi alla persona sbagliata', sw('confirmMessages', s.confirmMessages))}
        ${row('Musica con', 'App usata per "metti musica"', `<select data-key="musicService">${[['youtube', 'YouTube'], ['ytmusic', 'YouTube Music'], ['spotify', 'Spotify'], ['amazon', 'Amazon Music'], ['deezer', 'Deezer'], ['soundcloud', 'SoundCloud'], ['apple', 'Apple Music'], ['app', 'Un’altra app (es. Lyra)']].map(([v, n]) => `<option value="${v}" ${s.musicService === v ? 'selected' : ''}>${n}</option>`).join('')}</select>`)}
        ${s.musicService === 'app' ? row('Nome dell’app di musica', 'Klark la apre e fa partire la musica', `<input type="text" data-key="musicAppName" value="${escA(s.musicAppName || '')}" placeholder="Lyra">`) : ''}
      </section>

      <section class="sec"><h3>MEMORIA</h3>
        ${row('Note salvate', `${store.data.notes.length} note · ${store.data.log.length} messaggi in cronologia`, `<button class="btn" id="mem-export">COPIA</button>`)}
        ${row('Cancella cronologia', 'Le conversazioni salvate', `<button class="btn danger" id="log-clear">CANCELLA</button>`)}
        ${row('Cancella note', 'Tutto ciò che ha chiesto di ricordare', `<button class="btn danger" id="notes-clear">CANCELLA</button>`)}
      </section>

      ${P.isNative ? safe(updateSection, 'AGGIORNAMENTI') : ''}
      ${P.isNative ? safe(diagSection, 'DIAGNOSTICA') : ''}

      <section class="sec"><h3>INFO</h3>
        <div class="note-box">Klark funziona senza costi e senza IA a pagamento: capisce i comandi con regole locali e cerca le risposte su Wikipedia, motori di ricerca e servizi meteo gratuiti. La parola «Klark» viene riconosciuta offline sul telefono.</div>
      </section>`;
    try { bind(); } catch (e) { console.warn('bind', e); }
  }

  function bindBrain() {
    const k = body.querySelector('#brain-key');
    if (k) k.addEventListener('click', () => P.device && P.device.openUri ? P.device.openUri('https://aistudio.google.com/apikey') : window.open('https://aistudio.google.com/apikey'));
    const test = (which, btnId, resId) => {
      const b = body.querySelector(btnId);
      if (!b) return;
      b.addEventListener('click', async () => {
        const out = body.querySelector(resId);
        out.textContent = 'Provo…';
        const t0 = Date.now();
        // salvo subito quello che c'è scritto nei campi, anche se non è ancora stato confermato
        body.querySelectorAll('[data-key="geminiKey"],[data-key="pcUrl"],[data-key="pcModel"]').forEach((el) => store.set(el.dataset.key, el.value.trim()));
        const r = await testBrain({ store, platform: P }, which);
        if (r && r.text) out.textContent = `Funziona (${((Date.now() - t0) / 1000).toFixed(1)} s): ${r.text.slice(0, 90)}`;
        else out.textContent = (which === 'pc' ? 'Non risponde: controlli che il PC sia acceso, Ollama aperto e l\'indirizzo giusto.' : 'Non funziona.') + (r && r.error ? ' Dettaglio: ' + r.error : '');
      });
    };
    test('gemini', '#brain-test-g', '#brain-g-res');
    test('pc', '#brain-test-p', '#brain-p-res');
  }

  function bindUpdate() {
    const c = body.querySelector('#upd-check');
    if (c) c.addEventListener('click', async () => {
      const out = body.querySelector('#upd-res');
      out.textContent = 'Controllo…';
      try { localStorage.setItem('klark_reopen_settings', '1'); } catch (e) { /* niente */ }
      const r = await P.update.check();
      if (r.result !== 'web_updated') { try { localStorage.removeItem('klark_reopen_settings'); } catch (e) { /* niente */ } }
      const msg = { web_updated: 'Aggiornato! Ricarico Klark…', apk_needed: 'C\'è una nuova versione dell\'app: tocchi AGGIORNA APP.', up_to_date: 'Klark è già aggiornato all\'ultima versione.', error: 'Non riesco a controllare: verifichi la connessione.' };
      out.textContent = msg[r.result] || msg.error;
      if (r.result === 'apk_needed') render();
    });
    const a = body.querySelector('#upd-apk');
    if (a) a.addEventListener('click', () => {
      const r = P.update.installApk();
      const out = body.querySelector('#upd-res');
      out.textContent = r === 'need_permission' ? 'Attivi "Consenti da questa fonte" per Klark, poi torni qui e tocchi di nuovo AGGIORNA APP.' : 'Scarico l\'aggiornamento… tra poco Android le chiederà di toccare Installa.';
    });
  }

  function bind() {
    bindBrain();
    bindNeural();
    bindUpdate();
    body.querySelectorAll('[data-key]').forEach((el) => {
      const key = el.dataset.key;
      const evt = el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : el.type === 'range' ? 'change' : 'change';
      el.addEventListener(evt, () => {
        let v = el.type === 'checkbox' ? el.checked : el.value;
        if (el.type === 'range') v = parseFloat(v);
        if (key === 'honorific' && !v) v = 'signore';
        store.set(key, v);
        if (key === 'voice') P.setVoice(v);
        if (key === 'wakeEnabled') onWakeToggle(v);
        if (key === 'musicService') { const y = body.scrollTop; render(); body.scrollTop = y; }
      });
    });
    body.querySelectorAll('[data-perm]').forEach((b) =>
      b.addEventListener('click', () => {
        const a = b.dataset.perm;
        if (a === 'runtime') P.perms.request();
        else P.perms.open(a);
      })
    );
    const q = (id) => document.getElementById(id);
    if (q('wake-high')) q('wake-high').addEventListener('change', (e) => P.wake.setHigh(e.target.checked));
    if (q('wake-words')) {
      q('wake-words').addEventListener('change', (e) => {
        const arr = e.target.value.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
        if (arr.length) { P.wake.setWords(arr); hud.toast('Parole di attivazione aggiornate'); }
      });
    }
    q('voice-test').addEventListener('click', () => P.speak(`Buongiorno, ${s.honorific || 'signore'}. Tutti i sistemi sono operativi.`, { rate: s.rate, pitch: s.pitch }));
    q('mem-export').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(store.exportJSON()); hud.toast('Memoria copiata negli appunti'); } catch (e) { hud.toast('Copia non riuscita'); }
    });
    q('log-clear').addEventListener('click', () => { if (confirm('Cancellare tutta la cronologia delle conversazioni?')) { store.clearLog(); render(); } });
    q('notes-clear').addEventListener('click', () => { if (confirm('Cancellare tutte le note?')) { store.clearNotes(); render(); } });
    if (q('calib-start')) bindCalibration();
    body.querySelectorAll('[data-ai-dl]').forEach((b) => b.addEventListener('click', () => {
      const r = P.ai.download(b.dataset.aiDl) || {};
      if (r.msg === 'no_space') hud.toast('Spazio insufficiente sul telefono');
      else hud.toast('Download avviato: lo vede nelle notifiche');
      setTimeout(render, 1500);
    }));
    if (q('ai-gpu')) q('ai-gpu').addEventListener('change', (e) => { if (P.ai.gpu) P.ai.gpu(e.target.checked); hud.toast('Impostazione salvata'); });
    body.querySelectorAll('[data-ai-use]').forEach((b) => b.addEventListener('click', () => { P.ai.select(b.dataset.aiUse); hud.toast('Cervello cambiato'); setTimeout(render, 600); }));
    body.querySelectorAll('[data-ai-del]').forEach((b) => b.addEventListener('click', () => {
      if (confirm('Eliminare questo cervello IA e liberare spazio?')) { P.ai.remove(b.dataset.aiDel); setTimeout(render, 800); }
    }));
    if (q('diag-restart')) q('diag-restart').addEventListener('click', () => { P.restartWake(); hud.toast('Riavvio l’ascolto…'); setTimeout(render, 2500); });
    if (q('diag-copy')) q('diag-copy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(JSON.stringify(P.diagnostics(), null, 1)); hud.toast('Log copiato: incollalo nella chat con Claude'); } catch (e) { hud.toast('Copia non riuscita'); }
    });
  }

  // ---------- Calibrazione ----------
  let heard = [];
  let calibTimer = null;
  function bindCalibration() {
    const q = (id) => document.getElementById(id);
    const box = q('calib');
    const start = () => {
      heard = [];
      box.classList.add('on');
      q('calib-heard').textContent = 'In ascolto…';
      q('calib-save').disabled = true;
      P.wake.calibrateStart();
      clearTimeout(calibTimer);
      calibTimer = setTimeout(stop, 15000);
    };
    const stop = () => {
      clearTimeout(calibTimer);
      P.wake.calibrateStop();
      if (!heard.length) q('calib-heard').textContent = 'Non ho sentito nulla. Riprovi più vicino al telefono.';
    };
    q('calib-start').addEventListener('click', start);
    q('calib-retry').addEventListener('click', start);
    q('calib-cancel').addEventListener('click', () => { stop(); box.classList.remove('on'); });
    q('calib-save').addEventListener('click', () => {
      const words = pickWords();
      const final = Array.from(new Set(['klark', ...words]));
      P.wake.setWords(final);
      stop();
      box.classList.remove('on');
      hud.toast('Calibrazione salvata: ' + final.join(', '));
      render();
    });
  }
  function pickWords() {
    const count = {};
    heard.forEach((t) => t.split(/\s+/).forEach((w) => { if (w && !COMMON.has(w)) count[w] = (count[w] || 0) + 1; }));
    const sorted = Object.entries(count).sort((a, b) => b[1] - a[1]);
    const strong = sorted.filter(([, n]) => n >= 2).map(([w]) => w);
    return (strong.length ? strong : sorted.slice(0, 2).map(([w]) => w)).slice(0, 4);
  }
  on('calibration', (t) => {
    const el = document.getElementById('calib-heard');
    if (!el) return;
    heard.push(t.toLowerCase());
    el.textContent = 'Ho sentito: ' + heard.join(' · ');
    const save = document.getElementById('calib-save');
    if (save) save.disabled = false;
    if (heard.length >= 4) {
      clearTimeout(calibTimer);
      P.wake.calibrateStop();
      el.textContent += '  →  userò: ' + pickWords().join(', ');
    }
  });
  on('heard', (t) => { const el = document.getElementById('diag-heard'); if (el) el.textContent = t; });
  on('permissions', () => { if (document.getElementById('panel-settings').classList.contains('open')) render(); });

  // aggiorna la percentuale del download mentre il pannello è aperto
  setInterval(() => {
    const panel = document.getElementById('panel-settings');
    if (panel && panel.classList.contains('open') && P.ai && (P.ai.status() || {}).downloading) render();
  }, 5000);

  return { render };
}
