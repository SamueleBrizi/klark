// Lettura e sintesi delle pagine web, senza IA a pagamento:
// estrae il testo principale di una pagina e sceglie le frasi che rispondono davvero alla domanda.

import { stems, decodeEntities } from './text.js';

const JUNK = /cookie|privacy|abbonat|iscriviti|newsletter|accett|pubblicit|copyright|tutti i diritti|leggi anche|clicca|scarica l'app|registrati|login|condividi|seguici|commenta|javascript|browser|riproduzione riservata|p\.iva|partita iva/i;

/** Testo principale di una pagina HTML (paragrafi, elenchi, titoletti). */
export function extractText(html) {
  let h = String(html || '');
  h = h.replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|iframe|button|select)[\s\S]*?<\/\1>/gi, ' ');
  const parts = [];
  const re = /<(p|li|h2|h3|td|dd|blockquote)[^>]*>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = re.exec(h)) && parts.length < 500) {
    const t = decodeEntities(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (t.length >= 35 && !JUNK.test(t)) parts.push(t);
  }
  return parts.join('\n');
}

function sentences(text) {
  return String(text)
    .split(/\n+/)
    .flatMap((l) => l.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý0-9"«])/))
    .map((s) => s.trim())
    .filter((s) => s.length >= 30 && s.length <= 420 && !JUNK.test(s));
}

/**
 * Sceglie le frasi migliori per la domanda.
 * Restituisce { text, score } dove score misura quanto la sintesi è pertinente (0 = niente).
 */
export function summarize(text, query, { max = 2, maxChars = 330 } = {}) {
  const q = [...new Set(stems(query))];
  if (!q.length) return { text: '', score: 0 };
  const wantsNumber = /\b(quant|quand|che ora|a che ora|risultat|prezzo|cost|anni|alt[oa]|data|giorno|ore|quale|chi)\w*/.test(query);
  const list = sentences(text);
  const scored = list.map((s, i) => {
    const ss = stems(s);
    const hit = q.filter((x) => ss.some((y) => y.startsWith(x) || x.startsWith(y))).length;
    let score = hit * 2;
    if (wantsNumber && /\d/.test(s)) score += 1;
    score -= i * 0.003; // a parità, meglio le frasi in alto nella pagina
    return { s, i, hit, score };
  });
  const best = scored.filter((x) => x.hit > 0).sort((a, b) => b.score - a.score).slice(0, max);
  if (!best.length) return { text: '', score: 0 };
  best.sort((a, b) => a.i - b.i);
  let out = '';
  for (const b of best) {
    const s = b.s.replace(/\s+/g, ' ');
    if (out && (out + ' ' + s).length > maxChars) break;
    out = out ? out + ' ' + s : s;
  }
  if (out.length > maxChars) out = out.slice(0, maxChars).replace(/\s+\S*$/, '') + '…';
  const coverage = Math.max(...best.map((b) => b.hit)) / q.length;
  return { text: out, score: Math.round(coverage * 100) / 100 + Math.max(...best.map((b) => b.hit)) * 0.1 };
}

const SOURCES = {
  'gazzetta.it': 'La Gazzetta dello Sport', 'corriere.it': 'il Corriere della Sera', 'repubblica.it': 'Repubblica', 'ansa.it': "l'ANSA",
  'sport.sky.it': 'Sky Sport', 'skysport.it': 'Sky Sport', 'tg24.sky.it': 'Sky TG24', 'tuttosport.com': 'Tuttosport', 'corrieredellosport.it': 'il Corriere dello Sport',
  'ilsole24ore.com': 'Il Sole 24 Ore', 'rainews.it': 'Rai News', 'tgcom24.mediaset.it': 'TGCom24', 'wikipedia.org': 'Wikipedia', 'it.wikipedia.org': 'Wikipedia',
  'ilpost.it': 'Il Post', 'lastampa.it': 'La Stampa', 'fanpage.it': 'Fanpage', 'ilmeteo.it': 'il Meteo.it', '3bmeteo.com': '3B Meteo', 'giallozafferano.it': 'Giallo Zafferano',
  'treccani.it': 'la Treccani', 'tuttomercatoweb.com': 'Tuttomercatoweb', 'calciomercato.com': 'Calciomercato.com', 'espn.com': 'ESPN',
};

/** Nome "da dire a voce" di una fonte, se è una testata nota. */
export function sourceName(domain) {
  if (!domain) return null;
  const d = domain.replace(/^www\./, '');
  if (SOURCES[d]) return SOURCES[d];
  const k = Object.keys(SOURCES).find((x) => d.endsWith('.' + x));
  return k ? SOURCES[k] : null;
}
