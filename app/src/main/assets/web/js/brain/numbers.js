// Numeri in parole, durate ("5 minuti", "un'ora e mezza") e orari ("alle 7 e mezza").

const BASE = {
  zero: 0, un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7,
  otto: 8, nove: 9, dieci: 10, undici: 11, dodici: 12, tredici: 13, quattordici: 14,
  quindici: 15, sedici: 16, diciassette: 17, diciotto: 18, diciannove: 19,
  venti: 20, trenta: 30, quaranta: 40, cinquanta: 50, sessanta: 60, settanta: 70,
  ottanta: 80, novanta: 90, cento: 100, mille: 1000,
};
const TENS = ['venti', 'trenta', 'quaranta', 'cinquanta', 'sessanta', 'settanta', 'ottanta', 'novanta'];
const UNITS = ['uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove'];

/** "ventitre" -> 23, "trentotto" -> 38, "cento" -> 100. null se non è un numero. */
export function wordToNum(w) {
  if (w == null) return null;
  w = String(w).replace(/[èé]/g, 'e');
  if (w in BASE) return BASE[w];
  for (const t of TENS) {
    const stem = t.slice(0, -1); // vent, trent, ...
    for (const u of UNITS) {
      if (w === t + u || w === stem + u) return BASE[t] + BASE[u];
    }
  }
  if (w.startsWith('cento')) {
    const r = wordToNum(w.slice(5));
    if (r != null) return 100 + r;
  }
  return null;
}

/** Numero da token: "12", "2,5", "dodici". */
export function numFrom(tok) {
  if (tok == null) return null;
  const s = String(tok).trim();
  if (/^\d+(?:[.,]\d+)?$/.test(s)) return parseFloat(s.replace(',', '.'));
  return wordToNum(s);
}

/** Sostituisce le parole-numero con cifre. Con safe=true lascia stare "un/una/uno/sei" (troppo ambigui). */
export function digitize(text, { safe = true } = {}) {
  return String(text).replace(/\b[a-z]+\b/g, (w) => {
    if (safe && ['un', 'una', 'uno', 'sei'].includes(w)) return w;
    const n = wordToNum(w);
    return n == null ? w : String(n);
  });
}

/** Durata in secondi: "5 minuti", "un'ora e mezza", "mezz'ora", "1 minuto e 30 secondi". */
export function parseDuration(text) {
  let s = ' ' + String(text) + ' ';
  s = s
    .replace(/\btre quarti d'?\s?ora\b/g, ' 45 minuti ')
    .replace(/\bun quarto d'?\s?ora\b/g, ' 15 minuti ')
    .replace(/\bmezz'?\s?ora\b/g, ' 30 minuti ')
    .replace(/\bun'\s?ora\b/g, ' 1 ora ')
    .replace(/\s+/g, ' ')
    .replace(/\b(\d+|[a-z]+)\s+(ore|ora)\s+e\s+mezz[ao]\b/g, (m, n) => ` ${numFrom(n) ?? n} ore 30 minuti `)
    .replace(/\b(\d+|[a-z]+)\s+(minuti|minuto)\s+e\s+mezz[ao]\b/g, (m, n) => ` ${numFrom(n) ?? n} minuti 30 secondi `);
  const re = /(\d+(?:[.,]\d+)?|[a-z]+)\s*(secondi|secondo|sec|minuti|minuto|min|ore|ora|h)\b/g;
  let total = 0;
  let found = false;
  let m;
  while ((m = re.exec(s))) {
    const n = numFrom(m[1]);
    if (n == null) continue;
    const u = m[2];
    const mult = u.startsWith('s') ? 1 : u.startsWith('m') ? 60 : 3600;
    total += n * mult;
    found = true;
  }
  return found && total > 0 ? Math.round(total) : null;
}

/** Orario: "alle 7", "alle 7:30", "alle sette e mezza", "alle 8 di sera", "a mezzogiorno". */
export function parseClock(text) {
  let t = ' ' + String(text) + ' ';
  if (/\ba mezzogiorno\b/.test(t)) return { h: 12, m: 0 };
  if (/\ba mezzanotte\b/.test(t)) return { h: 0, m: 0 };
  t = t.replace(/\b(alle|le) sei\b/g, '$1 6').replace(/\b(alle|le) una\b/g, '$1 1').replace(/\ball'una\b/g, 'alle 1');
  t = digitize(t);
  const m = t.match(
    /\b(?:alle|per le|verso le|entro le|ore|le)\s+(\d{1,2})(?:\s*[:.]\s*(\d{2})|\s+e\s+(mezz[ao]|un quarto|tre quarti|quarto|\d{1,2})|\s+(\d{2}))?(?:\s+(?:del(?:la)?|di)\s+(mattina|pomeriggio|sera|notte))?/
  );
  if (!m) return null;
  let h = parseInt(m[1], 10);
  let min = 0;
  if (m[2]) min = parseInt(m[2], 10);
  else if (m[3]) {
    const x = m[3];
    if (x.startsWith('mezz')) min = 30;
    else if (x === 'un quarto' || x === 'quarto') min = 15;
    else if (x === 'tre quarti') min = 45;
    else min = parseInt(x, 10);
  } else if (m[4]) min = parseInt(m[4], 10);
  const part = m[5];
  if ((part === 'pomeriggio' || part === 'sera') && h < 12) h += 12;
  if (part === 'notte' && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return { h, m: min };
}

export function formatDuration(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const parts = [];
  if (h) parts.push(h === 1 ? "un'ora" : `${h} ore`);
  if (m) parts.push(m === 1 ? 'un minuto' : `${m} minuti`);
  if (s) parts.push(s === 1 ? 'un secondo' : `${s} secondi`);
  return parts.length > 1 ? parts.slice(0, -1).join(', ') + ' e ' + parts[parts.length - 1] : parts[0] || '0 secondi';
}

export function formatNumber(v, digits = 4) {
  return new Intl.NumberFormat('it-IT', { maximumFractionDigits: digits }).format(v);
}
