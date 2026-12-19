// Meteo gratuito da Open-Meteo (nessuna chiave, nessun costo).
// Capisce il seguito: "che tempo fa a Civitavecchia?" ... "e a Palermo?" ... "e domani?"

import { titleCase, stripMarker, FOLLOW_MARKER } from '../brain/text.js';
import { numFrom } from '../brain/numbers.js';

const WEATHER_RE =
  /\b(meteo|che tempo|tempo fa|tempo fara|tempo c'e|piove|piovera|pioggia|temperatura|quanti gradi|gradi ci sono|fa caldo|fa freddo|fara caldo|fara freddo|nuvoloso|soleggiato|ventoso|c'e vento|ombrello|previsioni|nevica|nevichera|temporale|umidita)\b/;

const DAYS = ['domenica', 'lunedi', 'martedi', 'mercoledi', 'giovedi', 'venerdi', 'sabato'];

const STOP = new Set(
  ('oggi domani dopodomani stasera stanotte stamattina stamani adesso ora momento questa questo questi settimana weekend fine prossimi giorni ' +
    'meteo tempo che fa fara com come previsioni previsione sara ci c\'e e piove piovera pioggia temperatura gradi quanti caldo freddo vento ventoso ' +
    'ombrello nel nella nei mattina pomeriggio sera notte me noi qui qua li casa mia fuori umidita neve nevica temporale soleggiato nuvoloso tra fra ' +
    'serve devo prendere porto portare dici pensi secondo te ' + DAYS.join(' ')).split(' ')
);
const BARE_STOP = new Set([...STOP, 'il', 'lo', 'la', 'i', 'gli', 'le', 'un', 'una', 'grazie', 'ok', 'bene', 'perfetto', 'niente', 'basta', 'si', 'no', 'ciao', 'altro', 'ancora', 'poi', 'quindi', 'invece', 'anche', 'pure']);
const PREP = new Set(['a', 'ad', 'in', 'di', 'per', 'su', 'verso']);

const WMO = {
  0: 'cielo sereno', 1: 'cielo prevalentemente sereno', 2: 'cielo parzialmente nuvoloso', 3: 'cielo coperto',
  45: 'nebbia', 48: 'nebbia con brina', 51: 'pioviggine leggera', 53: 'pioviggine', 55: 'pioviggine intensa',
  56: 'pioviggine gelata', 57: 'pioviggine gelata intensa', 61: 'pioggia debole', 63: 'pioggia', 65: 'pioggia forte',
  66: 'pioggia gelata', 67: 'pioggia gelata forte', 71: 'neve debole', 73: 'neve', 75: 'neve forte', 77: 'nevischio',
  80: 'qualche rovescio', 81: 'rovesci', 82: 'rovesci violenti', 85: 'rovesci di neve', 86: 'forti rovesci di neve',
  95: 'temporali', 96: 'temporali con grandine', 99: 'forti temporali con grandine',
};

export function parseDay(t, now = new Date()) {
  if (/\bdopodomani\b/.test(t)) return 2;
  if (/\bdomani\b/.test(t)) return 1;
  if (/\b(oggi|stasera|stanotte|stamattina|stamani|adesso|in questo momento)\b/.test(t)) return 0;
  const m = t.match(/\b(?:tra|fra) (\d+|due|tre|quattro|cinque|sei) giorni\b/);
  if (m) return Math.min(6, numFrom(m[1]) || 0);
  if (/\b(weekend|fine settimana)\b/.test(t)) return (6 - now.getDay() + 7) % 7;
  for (let i = 0; i < 7; i++) {
    if (new RegExp('\\b' + DAYS[i] + '\\b').test(t)) return (i - now.getDay() + 7) % 7;
  }
  return null;
}

export function extractCity(t, { bare = false } = {}) {
  const w = t.replace(/[?!.,]/g, ' ').split(/\s+/).filter(Boolean);
  for (let i = 0; i < w.length; i++) {
    if (!PREP.has(w[i])) continue;
    const out = [];
    for (let j = i + 1; j < w.length; j++) {
      if (STOP.has(w[j])) break;
      out.push(w[j]);
    }
    if (out.length && out.length <= 5 && out.join('').length > 1) return out.join(' ');
  }
  if (bare) {
    const rest = w.filter((x) => !BARE_STOP.has(x) && !PREP.has(x));
    if (rest.length >= 1 && rest.length <= 3) return rest.join(' ');
  }
  return null;
}

function aspectOf(t) {
  if (/\b(piove|piovera|pioggia|ombrello|temporale)\b/.test(t)) return 'rain';
  if (/\b(vento|ventoso)\b/.test(t)) return 'wind';
  return null;
}

async function geocode(city, api) {
  const key = city.toLowerCase();
  if (api.store.data.geo[key]) return api.store.data.geo[key];
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=5&language=it&format=json`;
  const j = await api.json(url);
  const list = (j && j.results) || [];
  if (!list.length) return null;
  const r = list.find((x) => x.country_code === 'IT') || list[0];
  const place = { name: r.name, lat: r.latitude, lon: r.longitude, country: r.country_code };
  api.store.data.geo[key] = place;
  return place;
}

function dayLabel(n, now = new Date()) {
  if (n === 0) return 'Oggi';
  if (n === 1) return 'Domani';
  if (n === 2) return 'Dopodomani';
  const d = new Date(now.getTime() + n * 86400000);
  const s = d.toLocaleDateString('it-IT', { weekday: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const R = (x) => Math.round(x);

export default {
  id: 'weather',

  match(u) {
    if (!WEATHER_RE.test(u.text)) return null;
    // "che tempo" ma "quanto tempo" no
    if (/\bquanto tempo\b/.test(u.text)) return null;
    return {
      score: 0.9,
      intent: 'weather',
      slots: { city: extractCity(u.text, { bare: true }), day: parseDay(u.text), aspect: aspectOf(u.text) },
    };
  },

  followUp(u, last) {
    if (last.intent !== 'weather') return null;
    const marked = FOLLOW_MARKER.test(u.text);
    const t = stripMarker(u.text);
    const day = parseDay(t);
    const city = extractCity(t, { bare: marked || u.words.length <= 2 });
    const aspect = aspectOf(t);
    if (day == null && !city && !aspect) {
      if (/\b(temperatura|gradi|caldo|freddo)\b/.test(t)) return { intent: 'weather', slots: { ...last.slots } };
      return null;
    }
    return {
      intent: 'weather',
      slots: { city: city || last.slots.city, day: day != null ? day : city ? last.slots.day || 0 : 0, aspect: aspect || null },
    };
  },

  async run(m, u, api) {
    const slots = m.slots || {};
    let city = slots.city;
    const day = slots.day != null ? slots.day : 0;
    if (!city) city = api.store.settings.city;
    if (!city) {
      return { say: 'Per quale città, {h}?', expect: true, pending: { kind: 'city', data: { day, aspect: slots.aspect } } };
    }
    if (!api.online()) return { say: api.persona.line('offline') };
    if (day > 6) return { say: 'Posso darle previsioni fino a sei giorni, {h}.' };

    const place = await geocode(city, api);
    if (!place) return { say: `Non trovo una località chiamata ${titleCase(city)}, {h}.` };

    const f = await api.json(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}` +
        '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m' +
        '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max' +
        '&timezone=auto&forecast_days=7'
    );
    const d = f.daily;
    const max = R(d.temperature_2m_max[day]);
    const min = R(d.temperature_2m_min[day]);
    const pp = d.precipitation_probability_max ? d.precipitation_probability_max[day] : null;
    let say;
    if (day === 0) {
      const c = f.current;
      say = `A ${place.name} ci sono ${R(c.temperature_2m)} gradi, ${WMO[c.weather_code] || 'tempo variabile'}`;
      if (Math.abs(c.apparent_temperature - c.temperature_2m) >= 3) say += `, percepiti ${R(c.apparent_temperature)}`;
      say += `. Oggi massima ${max} e minima ${min}`;
    } else {
      say = `${dayLabel(day)} a ${place.name}: ${WMO[d.weather_code[day]] || 'tempo variabile'}, tra ${min} e ${max} gradi`;
    }
    if (pp != null && pp >= 30) say += `, con il ${pp}% di probabilità di pioggia`;
    say += '.';
    if (slots.aspect === 'rain') {
      say += pp != null && pp >= 50 ? " L'ombrello è consigliato, {h}." : pp != null && pp >= 25 ? " Un ombrello pieghevole non guasterebbe." : " Direi che l'ombrello può restare a casa.";
    } else if (slots.aspect === 'wind') {
      const w = day === 0 ? f.current.wind_speed_10m : d.wind_speed_10m_max[day];
      say += ` Vento fino a ${R(w)} chilometri orari.`;
    }
    return {
      say,
      show: { type: 'weather', place: place.name },
      last: { intent: 'weather', slots: { city: place.name, day, aspect: null } },
    };
  },

  async resume(u, p, api) {
    if (p.kind !== 'city') return null;
    const city = extractCity(u.text, { bare: true }) || (u.words.length <= 4 ? u.text : null);
    if (!city) return null;
    return this.run({ slots: { city, day: p.data.day, aspect: p.data.aspect } }, u, api);
  },
};
