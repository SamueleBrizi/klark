// Conversioni e numeri di tutti i giorni, quasi tutto istantaneo e offline:
// unità di misura, gradi, valute (cambio BCE aggiornato), criptovalute, ore nel mondo,
// dividere il conto, mance e sconti, età, che giorno della settimana era.

import { formatNumber, digitize } from '../brain/numbers.js';
import { titleCase } from '../brain/text.js';

const UNITS = {
  km: ['chilometri', 1000, 'L'], chilometri: ['chilometri', 1000, 'L'], chilometro: ['chilometri', 1000, 'L'],
  m: ['metri', 1, 'L'], metri: ['metri', 1, 'L'], metro: ['metri', 1, 'L'],
  cm: ['centimetri', 0.01, 'L'], centimetri: ['centimetri', 0.01, 'L'],
  miglia: ['miglia', 1609.344, 'L'], miglio: ['miglia', 1609.344, 'L'],
  piedi: ['piedi', 0.3048, 'L'], piede: ['piedi', 0.3048, 'L'],
  pollici: ['pollici', 0.0254, 'L'], pollice: ['pollici', 0.0254, 'L'],
  iarde: ['iarde', 0.9144, 'L'],
  kg: ['chili', 1, 'M'], chili: ['chili', 1, 'M'], chilo: ['chili', 1, 'M'], chilogrammi: ['chili', 1, 'M'],
  grammi: ['grammi', 0.001, 'M'], grammo: ['grammi', 0.001, 'M'], etti: ['etti', 0.1, 'M'], etto: ['etti', 0.1, 'M'],
  libbre: ['libbre', 0.45359237, 'M'], libbra: ['libbre', 0.45359237, 'M'], once: ['once', 0.0283495, 'M'], oncia: ['once', 0.0283495, 'M'],
  litri: ['litri', 1, 'V'], litro: ['litri', 1, 'V'], millilitri: ['millilitri', 0.001, 'V'], galloni: ['galloni', 3.78541, 'V'], gallone: ['galloni', 3.78541, 'V'],
};

const CURRENCIES = {
  euro: 'EUR', dollari: 'USD', dollaro: 'USD', sterline: 'GBP', sterlina: 'GBP', franchi: 'CHF', franco: 'CHF', yen: 'JPY',
  yuan: 'CNY', 'dollari canadesi': 'CAD', 'dollari australiani': 'AUD', corone: 'SEK', zloty: 'PLN', lire: 'TRY', real: 'BRL', rupie: 'INR',
};
const CUR_NAMES = { EUR: 'euro', USD: 'dollari', GBP: 'sterline', CHF: 'franchi svizzeri', JPY: 'yen', CNY: 'yuan', CAD: 'dollari canadesi', AUD: 'dollari australiani', SEK: 'corone svedesi', PLN: 'zloty', TRY: 'lire turche', BRL: 'real', INR: 'rupie' };

const ZONES = {
  'new york': 'America/New_York', 'los angeles': 'America/Los_Angeles', miami: 'America/New_York', chicago: 'America/Chicago',
  londra: 'Europe/London', parigi: 'Europe/Paris', madrid: 'Europe/Madrid', berlino: 'Europe/Berlin', mosca: 'Europe/Moscow',
  tokyo: 'Asia/Tokyo', pechino: 'Asia/Shanghai', shanghai: 'Asia/Shanghai', 'hong kong': 'Asia/Hong_Kong', dubai: 'Asia/Dubai',
  sydney: 'Australia/Sydney', 'rio de janeiro': 'America/Sao_Paulo', 'san paolo': 'America/Sao_Paulo', 'buenos aires': 'America/Argentina/Buenos_Aires',
  'citta del messico': 'America/Mexico_City', toronto: 'America/Toronto', bangkok: 'Asia/Bangkok', singapore: 'Asia/Singapore',
  istanbul: 'Europe/Istanbul', 'il cairo': 'Africa/Cairo', cairo: 'Africa/Cairo', delhi: 'Asia/Kolkata', mumbai: 'Asia/Kolkata', seul: 'Asia/Seoul',
  lisbona: 'Europe/Lisbon', atene: 'Europe/Athens', 'citta del capo': 'Africa/Johannesburg', honolulu: 'Pacific/Honolulu',
};

const CRYPTO = { bitcoin: 'bitcoin', ethereum: 'ethereum', ether: 'ethereum', solana: 'solana', dogecoin: 'dogecoin', ripple: 'ripple', xrp: 'ripple', cardano: 'cardano', litecoin: 'litecoin' };

const n = (s) => parseFloat(String(s).replace(',', '.'));
const fmt = (v) => formatNumber(v, v < 10 ? 2 : v < 1000 ? 1 : 0);
const NUM = '(\\d+(?:[.,]\\d+)?)';

function unitRe() {
  return Object.keys(UNITS).sort((a, b) => b.length - a.length).join('|');
}

export default {
  id: 'convert',

  match(u) {
    const t = digitize(u.text, { safe: false });
    const U = unitRe();
    let m;
    if ((m = t.match(new RegExp(`${NUM}\\s*(${U})\\s+(?:in|a|sono in|quanti|quante|equivalgono a)\\s*(?:quanti |quante )?(${U})\\b`))) ||
        (m = t.match(new RegExp(`(?:quanti|quante)\\s+(${U})\\s+(?:sono|fanno|ci sono in)\\s+${NUM}\\s*(${U})\\b`)))) {
      if (/^\d/.test(m[1])) return { score: 0.93, intent: 'unit', slots: { v: n(m[1]), from: m[2], to: m[3] } };
      return { score: 0.93, intent: 'unit', slots: { v: n(m[2]), from: m[3], to: m[1] } };
    }
    if ((m = t.match(new RegExp(`${NUM}\\s*(?:gradi\\s*)?(celsius|centigradi|fahrenheit)\\b`))) && /\b(in|sono|quanti|quanto)\b/.test(t)) {
      return { score: 0.93, intent: 'temp', slots: { v: n(m[1]), from: m[2].startsWith('f') ? 'F' : 'C' } };
    }
    const curKeys = Object.keys(CURRENCIES).sort((a, b) => b.length - a.length).join('|');
    if ((m = t.match(new RegExp(`${NUM}\\s*(${curKeys})\\s+(?:in|a|sono in|quanti|quante)\\s*(?:quanti |quante )?(${curKeys})\\b`))) ||
        (m = t.match(new RegExp(`(?:quanti|quante)\\s+(${curKeys})\\s+(?:sono|fanno|valgono)\\s+${NUM}\\s*(${curKeys})\\b`)))) {
      if (/^\d/.test(m[1])) return { score: 0.94, intent: 'fx', slots: { v: n(m[1]), from: CURRENCIES[m[2]], to: CURRENCIES[m[3]] } };
      return { score: 0.94, intent: 'fx', slots: { v: n(m[2]), from: CURRENCIES[m[3]], to: CURRENCIES[m[1]] } };
    }
    if ((m = t.match(new RegExp(`\\bcambio (?:tra |fra )?(?:l')?(${curKeys})(?: e | con | in | a )(?:il |la |lo )?(${curKeys})\\b`)))) {
      return { score: 0.93, intent: 'fx', slots: { v: 1, from: CURRENCIES[m[1]], to: CURRENCIES[m[2]] } };
    }
    if ((m = t.match(/\b(?:che ore sono|che ora e|ore sono|che ora fa)\s+(?:a|ad|in)\s+([a-z' ]+)$/))) {
      const z = ZONES[m[1].trim()];
      if (z) return { score: 0.95, intent: 'tz', slots: { city: m[1].trim(), zone: z } };
    }
    const ck = Object.keys(CRYPTO).join('|');
    if ((m = t.match(new RegExp(`\\b(?:quanto vale|prezzo|quotazione|valore|a quanto sta|quanto costa)\\s+(?:del |dell'|il |l'|un )?(${ck})\\b`)))) {
      return { score: 0.94, intent: 'crypto', slots: { coin: CRYPTO[m[1]], name: m[1] } };
    }
    if ((m = t.match(new RegExp(`\\b(?:dividi|dividere|dividiamo)\\s+(?:il conto (?:di )?)?${NUM}\\s*(?:euro)?\\s+(?:per|in|tra|fra)\\s+(\\d+)`)))) {
      return { score: 0.94, intent: 'split', slots: { total: n(m[1]), people: parseInt(m[2], 10) } };
    }
    if ((m = t.match(new RegExp(`\\b(?:sconto|scontato) (?:del )?${NUM}\\s*(?:%|per ?cento)\\s+(?:su|di)\\s+${NUM}`))) ||
        (m = t.match(new RegExp(`${NUM}\\s*(?:euro)?\\s+(?:scontat\\w+|con lo sconto) (?:del )?${NUM}\\s*(?:%|per ?cento)`)))) {
      const a = n(m[1]); const b = n(m[2]);
      const [pct, price] = /\bsconto|scontato \d/.test(t) && t.indexOf('sconto') < t.search(/\d/) ? [a, b] : [b, a];
      return { score: 0.94, intent: 'discount', slots: { pct, price } };
    }
    if ((m = t.match(new RegExp(`\\bmancia (?:del )?${NUM}\\s*(?:%|per ?cento)?\\s+(?:su|di)\\s+${NUM}`)))) {
      return { score: 0.94, intent: 'tip', slots: { pct: n(m[1]), total: n(m[2]) } };
    }
    if ((m = t.match(/\bquanti anni ha (?:chi e |una persona |uno )?nat[oa] (?:nel |il )?(?:(\d{1,2}) ([a-z]+) )?(\d{4})\b/)) || (m = t.match(/\bse sono nat[oa] (?:nel |il )?(?:(\d{1,2}) ([a-z]+) )?(\d{4}) quanti anni ho\b/))) {
      return { score: 0.94, intent: 'age', slots: { day: m[1], month: m[2], year: parseInt(m[3], 10) } };
    }
    if ((m = t.match(/\bche giorno (?:della settimana )?(?:era|e stato|sara|cade) (?:il )?(\d{1,2}) ([a-z]+)(?: (\d{4}))?/))) {
      return { score: 0.94, intent: 'weekday', slots: { day: parseInt(m[1], 10), month: m[2], year: m[3] ? parseInt(m[3], 10) : null } };
    }
    return null;
  },

  async run(m, u, api) {
    const s = m.slots;
    switch (m.intent) {
      case 'unit': {
        const A = UNITS[s.from];
        const B = UNITS[s.to];
        if (!A || !B || A[2] !== B[2]) return { say: 'Queste due misure non si possono convertire tra loro, {h}.' };
        const v = (s.v * A[1]) / B[1];
        return { say: `${fmt(s.v)} ${A[0]} sono ${fmt(v)} ${B[0]}.` };
      }
      case 'temp': {
        const v = s.from === 'C' ? (s.v * 9) / 5 + 32 : ((s.v - 32) * 5) / 9;
        return { say: s.from === 'C' ? `${fmt(s.v)} gradi Celsius sono ${fmt(v)} Fahrenheit.` : `${fmt(s.v)} gradi Fahrenheit sono ${fmt(v)} Celsius.` };
      }
      case 'fx': {
        if (!api.online()) return { say: api.persona.line('offline') };
        if (s.from === s.to) return { say: 'È la stessa valuta, {h}.' };
        try {
          const j = await api.json(`https://api.frankfurter.app/latest?amount=${s.v}&from=${s.from}&to=${s.to}`);
          const v = j.rates[s.to];
          return { say: `${fmt(s.v)} ${CUR_NAMES[s.from]} sono circa ${fmt(v)} ${CUR_NAMES[s.to]}, al cambio di oggi.`, show: { source: 'Banca Centrale Europea', url: 'https://www.frankfurter.app' } };
        } catch (e) {
          return { say: 'Non riesco a leggere il cambio in questo momento, {h}.' };
        }
      }
      case 'tz': {
        const time = new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: s.zone });
        const day = new Date().toLocaleDateString('it-IT', { weekday: 'long', timeZone: s.zone });
        const today = new Date().toLocaleDateString('it-IT', { weekday: 'long' });
        return { say: `A ${titleCase(s.city)} sono le ${time.replace(/^0/, '')}${day !== today ? `, ed è già ${day}` : ''}.` };
      }
      case 'crypto': {
        if (!api.online()) return { say: api.persona.line('offline') };
        try {
          const j = await api.json(`https://api.coingecko.com/api/v3/simple/price?ids=${s.coin}&vs_currencies=eur&include_24hr_change=true`);
          const p = j[s.coin];
          const ch = p.eur_24h_change;
          return {
            say: `Un ${s.name} vale circa ${fmt(p.eur)} euro${ch != null ? `, ${ch >= 0 ? 'in salita' : 'in calo'} del ${fmt(Math.abs(ch))}% nelle ultime 24 ore` : ''}.`,
            show: { source: 'CoinGecko', url: 'https://www.coingecko.com' },
          };
        } catch (e) {
          return { say: 'Non riesco a leggere la quotazione adesso, {h}.' };
        }
      }
      case 'split': return { say: `Sono ${fmt(s.total / s.people)} euro a testa.` };
      case 'discount': {
        const saved = (s.price * s.pct) / 100;
        return { say: `Con lo sconto del ${fmt(s.pct)}% paga ${fmt(s.price - saved)} euro, risparmiando ${fmt(saved)}.` };
      }
      case 'tip': {
        const tip = (s.total * s.pct) / 100;
        return { say: `La mancia è di ${fmt(tip)} euro, totale ${fmt(s.total + tip)}.` };
      }
      case 'age': {
        const now = new Date();
        let age = now.getFullYear() - s.year;
        const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
        const mo = s.month ? MONTHS.indexOf(s.month) : -1;
        if (mo >= 0 && s.day) {
          const bd = new Date(now.getFullYear(), mo, parseInt(s.day, 10));
          if (bd > now) age--;
          return { say: `Ha ${age} anni.` };
        }
        return { say: `Ha ${age} anni, oppure ${age - 1} se il compleanno deve ancora arrivare quest'anno.` };
      }
      case 'weekday': {
        const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
        const mo = MONTHS.indexOf(s.month);
        if (mo < 0) return null;
        const y = s.year || new Date().getFullYear();
        const d = new Date(y, mo, s.day);
        const wd = d.toLocaleDateString('it-IT', { weekday: 'long' });
        const past = d < new Date();
        return { say: `Il ${s.day} ${s.month} ${y} ${past ? 'era' : 'sarà'} ${wd}.` };
      }
    }
    return null;
  },
};
