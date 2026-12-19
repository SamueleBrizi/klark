// Strumenti per il testo: normalizzazione, si/no, pulizia HTML, frasi.

export function deaccent(s) {
  return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Minuscolo, senza accenti, senza simboli strani: è il testo su cui lavorano le regole. */
export function norm(s) {
  return deaccent(String(s).toLowerCase())
    .replace(/[’`´‘]/g, "'")
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/[^a-z0-9%'.,:+\-*/^() ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const WAKE = /^(?:(?:ehi|hey|ehy|ok|okay|ciao|senti|allora|oh)\s+)?(?:klark|clark|clarke|klarc|clarc|clar)\b[\s,.:;!?]*/i;
const WAKE_END = /[\s,]+(?:klark|clark|clarke)[.!?]*$/i;
const POLITE_ANY = /\b(?:per favore|per piacere|per cortesia|ti prego|cortesemente)\b/gi;
const POLITE_START = /^(?:mi\s+)?(?:puoi|potresti|riesci a|sapresti|ti dispiacerebbe|ti dispiace|vorrei che tu|vorrei che)\s+/i;
const ASK_START = /^(?:dimmi|sai dirmi|mi dici|mi sai dire|mi diresti|fammi sapere)\s+(?=(?:che|quanto|quanti|quante|quando|dove|chi|cosa|come|qual|quale|se)\b)/;

/** Prepara una frase detta dall'utente: testo normalizzato + testo originale ripulito. */
export function makeUtterance(raw) {
  const original = String(raw || '').trim();
  let lite = original.replace(WAKE, '').replace(WAKE_END, '').replace(POLITE_ANY, ' ').replace(POLITE_START, '');
  lite = lite.replace(/\s+/g, ' ').replace(/^[\s,]+/, '').trim();
  let text = norm(lite).replace(ASK_START, '');
  text = text.replace(/[.,;:!]+$/, '').replace(/\s+/g, ' ').trim();
  return { raw: original, lite, text, words: text ? text.split(' ') : [] };
}

export const isYes = (t) =>
  /^(si|certo|certamente|ok|okay|va bene|confermo|conferma|esatto|giusto|procedi|vai|invia|invialo|mandalo|manda|sicuro|perfetto|affermativo|d'accordo|yes|fallo|assolutamente|corretto)\b/.test(t);

export const isNo = (t) =>
  /^(no|nope|non (farlo|inviare|mandare|chiamare|serve)|annulla|lascia (stare|perdere)|niente|negativo|ferma|fermati|stop|meglio di no|aspetta)\b/.test(t);

export const isCancel = (t) =>
  /^(annulla|lascia (stare|perdere)|niente|non importa|lascia|basta cosi|fa niente)\b/.test(t);

export const FOLLOW_MARKER = /^(?:e|ed|invece|anche|pure|mentre|allora|e invece|e per|e se|e poi)\b\s*/;

export function stripMarker(t) {
  let s = t;
  for (let i = 0; i < 2; i++) s = s.replace(FOLLOW_MARKER, '');
  return s.trim();
}

export const capFirst = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
export const titleCase = (s) => String(s).replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

export function decodeEntities(s) {
  return String(s)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d))
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

export function stripHtml(s) {
  return decodeEntities(String(s).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/** Prime n frasi, senza superare max caratteri (per non far parlare Klark per un minuto). */
export function firstSentences(s, n = 2, max = 320) {
  const clean = String(s).replace(/\s+/g, ' ').trim();
  const parts = clean.match(/[^.!?]+[.!?]+(?=\s|$)/g) || [clean];
  let out = '';
  for (const p of parts.slice(0, n)) {
    if ((out + p).length > max && out) break;
    out += p;
  }
  out = out.trim();
  if (!out) out = clean.slice(0, max);
  if (out.length > max) out = out.slice(0, max).replace(/\s+\S*$/, '') + '…';
  return out;
}

/** Elenco parlato: "a, b e c". */
export function listIt(items) {
  if (items.length <= 1) return items.join('');
  return items.slice(0, -1).join(', ') + ' e ' + items[items.length - 1];
}

const STOPWORDS = new Set(
  'il lo la i gli le un uno una di a da in con su per tra fra e o ma che chi cosa come dove quando quanto mi ti si ci vi ne non piu del della dei delle dello al alla ai alle allo nel nella nei nelle sul sulla mio mia miei mie tuo tua suo sua ho hai ha abbiamo sono sei e era cos qual quale quali detto dici dimmi ricordi ricorda ricordati ricordami'.split(' ')
);

/** Radici delle parole significative (per confrontare frasi in modo tollerante). */
export function stems(t) {
  return norm(t)
    .split(/[\s']+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w))
    .map((w) => w.slice(0, 5));
}

// ---------- Lessico delle azioni: lo stesso intento detto in tanti modi ----------
// Usato da tutte le abilità per essere "elastiche" sui verbi.
export const VERB = {
  stop: /\b(ferma\w*|blocca\w*|stoppa\w*|spegni\w*|disattiva\w*|interromp\w*|basta|zitt\w*|silenzi\w*|smetti\w*|stop)\b/,
  remove: /\b(elimin\w*|cancell\w*|togli\w*|rimuov\w*|annull\w*|lev\w*|disdic\w*|non serve piu|non mi serve piu|lascia stare|lascia perdere)\b/,
  create: /\b(mett\w*|impost\w*|attiv\w*|crea\w*|aggiung\w*|programm\w*|fiss\w*|punta\w*|segna\w*)\b/,
  move: /\b(spost\w*|cambi\w*|modific\w*|rimand\w*|anticip\w*|posticip\w*|facciamo|meglio)\b/,
  list: /\b(quali|quante|che|elenc\w*|leggi\w*|dimmi|ho|ci sono|mostrami|fammi sentire)\b/,
  open: /\b(apri\w*|avvia\w*|lancia\w*|entra\w*|fammi vedere|mostrami|vai su|vai in)\b/,
};
