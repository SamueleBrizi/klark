// Ora, data, giorni mancanti a una data.

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

export function sayTime(d) {
  const h = d.getHours();
  const m = d.getMinutes();
  if (h === 12 && m === 0) return 'È mezzogiorno.';
  if (h === 0 && m === 0) return 'È mezzanotte.';
  const base = h === 1 || h === 13 ? "È l'una" : `Sono le ${h}`;
  if (m === 0) return base + ' in punto.';
  if (m === 15) return base + ' e un quarto.';
  if (m === 30) return base + ' e mezza.';
  return `${base} e ${m}.`;
}

export function sayDate(d) {
  return d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}

function targetDate(t, now) {
  const y = now.getFullYear();
  const fixed = { natale: [11, 25], 'la vigilia': [11, 24], vigilia: [11, 24], capodanno: [0, 1], 'san silvestro': [11, 31], ferragosto: [7, 15], 'san valentino': [1, 14], halloween: [9, 31], epifania: [0, 6], befana: [0, 6], 'festa della repubblica': [5, 2], 'la liberazione': [3, 25] };
  for (const k in fixed) {
    if (t.includes(k)) {
      let d = new Date(y, fixed[k][0], fixed[k][1]);
      if (d < startOfDay(now)) d = new Date(y + 1, fixed[k][0], fixed[k][1]);
      return { d, label: k };
    }
  }
  if (t.includes('pasqua')) {
    let d = easter(y);
    if (d < startOfDay(now)) d = easter(y + 1);
    return { d, label: 'Pasqua' };
  }
  const m = t.match(new RegExp('(\\d{1,2})\\s+(' + MONTHS.join('|') + ')(?:\\s+(\\d{4}))?'));
  if (m) {
    const mo = MONTHS.indexOf(m[2]);
    let d = new Date(m[3] ? +m[3] : y, mo, +m[1]);
    if (!m[3] && d < startOfDay(now)) d = new Date(y + 1, mo, +m[1]);
    return { d, label: `${m[1]} ${m[2]}` };
  }
  return null;
}

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export default {
  id: 'time',

  match(u) {
    const t = u.text;
    if (/\b(che ore sono|che ora e|che ora sono|ore sono|dimmi l'ora|l'ora esatta|sai l'ora)\b/.test(t)) return { score: 0.92, intent: 'time' };
    if (/\bquanti giorni (?:mancano|ci sono|manca)\b/.test(t)) return { score: 0.92, intent: 'countdown' };
    if (/\b(che giorno e|che giorno siamo|che data e|quanti ne abbiamo|data di oggi|che giorno e oggi)\b/.test(t)) return { score: 0.92, intent: 'date' };
    if (/\bche giorno (?:sara|e) domani\b/.test(t)) return { score: 0.92, intent: 'tomorrow' };
    if (/\b(in che anno siamo|che anno e)\b/.test(t)) return { score: 0.92, intent: 'year' };
    return null;
  },

  async run(m, u) {
    const now = new Date();
    if (m.intent === 'time') return { say: sayTime(now) };
    if (m.intent === 'date') return { say: `Oggi è ${sayDate(now)}.` };
    if (m.intent === 'tomorrow') return { say: `Domani sarà ${sayDate(new Date(now.getTime() + 86400000))}.` };
    if (m.intent === 'year') return { say: `Siamo nel ${now.getFullYear()}, {h}.` };
    if (m.intent === 'countdown') {
      const tg = targetDate(u.text, now);
      if (!tg) return { say: 'A quale data, {h}?' };
      const days = Math.round((startOfDay(tg.d) - startOfDay(now)) / 86400000);
      if (days === 0) return { say: `È oggi, {h}!` };
      if (days === 1) return { say: 'Manca un giorno: è domani.' };
      return { say: `Mancano ${days} giorni, {h}.` };
    }
    return null;
  },
};
