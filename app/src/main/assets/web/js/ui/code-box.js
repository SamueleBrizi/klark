// Riquadro del codice scritto da Klark: codice completo e formattato, con COPIA / CONDIVIDI / SALVA.
// Usato nella risposta (app), nel REGISTRO e, in versione ridotta, nel pannello fluttuante.

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** HTML del riquadro. key = come ritrovare il codice al tocco dei pulsanti. */
export function codeBoxHtml(code, key, { compact = false } = {}) {
  if (!code || !code.text) return '';
  const lines = code.text.split('\n').length;
  const head = `<div class="code-head"><span class="code-lang">${esc((code.lang || 'codice').toUpperCase())}</span><span class="code-name">${esc(code.name || '')} · ${lines} righe</span></div>`;
  const btns = `<div class="code-btns">
      <button class="code-btn" data-code-act="copy" data-code-key="${esc(key)}">COPIA</button>
      ${compact ? '' : `<button class="code-btn" data-code-act="share" data-code-key="${esc(key)}">CONDIVIDI</button>
      <button class="code-btn" data-code-act="save" data-code-key="${esc(key)}">SALVA FILE</button>`}
    </div>`;
  if (compact) return `<div class="code-box compact">${head}${btns}</div>`;
  return `<div class="code-box">${head}<pre class="code-pre"><code>${esc(code.text)}</code></pre>${btns}</div>`;
}

/** Gestisce i tocchi sui pulsanti dentro root. getCode(key) → codice; notify(testo) → avviso. */
export function bindCodeButtons(root, getCode, platform, notify) {
  root.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-code-act]');
    if (!b) return;
    ev.stopPropagation();
    const code = getCode(b.dataset.codeKey);
    if (!code) return;
    const d = platform.device || {};
    const act = b.dataset.codeAct;
    if (act === 'copy') {
      const r = d.clipboard ? await d.clipboard(code.text) : null;
      notify(r && r.ok !== false ? 'Codice copiato: può incollarlo dove vuole.' : 'Non sono riuscito a copiarlo.');
    } else if (act === 'share') {
      if (!d.share) return notify('Per condividere serve aggiornare l\'app (SISTEMA → AGGIORNA APP).');
      await d.share(code.text, code.name || 'Codice da Klark');
    } else if (act === 'save') {
      if (!d.saveFile) return notify('Per salvare i file serve aggiornare l\'app (SISTEMA → AGGIORNA APP).');
      const r = await d.saveFile(code.name || 'codice.txt', code.text);
      notify(r && r.ok ? `Salvato in ${r.path || 'Download'}.` : 'Non sono riuscito a salvarlo.');
    }
  });
}
