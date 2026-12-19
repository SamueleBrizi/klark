// Volume, torcia, batteria, controlli musica, sveglie e timer.

import { parseClock, parseDuration, formatDuration } from '../brain/numbers.js';

// Frasi di seguito sul volume, anche senza dire "volume": "abbassalo", "ancora", "un po' di più", "al 50"
const VOL_FOLLOW =
  /^(?:e\s+)?(?:ora\s+|adesso\s+|allora\s+|ok\s+)?(?:abbass\w*|alz\w*|aument\w*|diminuisc\w*|riduc\w*|piu forte|piu piano|piu alto|piu basso|ancora(?: un po'?)?(?: di piu| di meno)?|di piu|di meno|meno|un po'?(?: di piu| di meno| piu forte| piu piano)?|al massimo|massimo|al minimo|minimo|(?:mettilo |portalo )?al? \d{1,3}(?: ?%| per ?cento)?|toglilo|muto|silenzio)(?:\s+(?:per favore|grazie|ancora|ancora un po'?))?$/;
const TORCH_FOLLOW = /^(?:e\s+)?(?:ora\s+|adesso\s+|ok\s+)?(spegni\w*|accendi\w*|togli\w*|chiudi\w*|riaccendi\w*)$/;

const VOL_RE = /\b(volume|alza(?:mi)? (?:il |l')?(?:volume|audio)|abbassa(?:mi)? (?:il |l')?(?:volume|audio)|piu forte|piu piano|muto|silenzia|togli l'audio|riattiva l'audio|togli il muto)\b/;
const TORCH_RE = /\b(torcia|flash|lampadina|luce del telefono)\b/;
const MEDIA_RE =
  /^(?:pausa|metti in pausa|ferma la musica|stop musica|stoppa la musica|riprendi(?: la musica)?|continua la musica|fai ripartire la musica|play|prossima(?: canzone| traccia)?|canzone successiva|traccia successiva|salta(?: canzone)?|passa alla prossima|canzone precedente|traccia precedente|torna alla canzone precedente)$/;

export default {
  id: 'system',

  match(u) {
    const t = u.text;
    if (/\b(ferma|spegni|stop|basta|zitta|silenzia)\b.*\b(sveglia|timer|suoneria|allarme)\b|^(?:basta|stop|ferma)$/.test(t) && /\b(sveglia|timer|suoneria|allarme)\b|^(?:basta|stop|ferma)$/.test(t)) {
      if (/\b(sveglia|timer|suoneria|allarme)\b/.test(t)) return { score: 0.95, intent: 'stopAlarm', slots: {} };
    }
    if (/\b(sveglia|svegliami)\b/.test(t) && !/\b(apri|che ore)\b/.test(t)) return { score: 0.9, intent: 'alarm', slots: {} };
    if (/\b(timer|conto alla rovescia|avvisami (?:tra|fra))\b/.test(t)) return { score: 0.9, intent: 'timer', slots: {} };
    if (MEDIA_RE.test(t)) return { score: 0.88, intent: 'media', slots: {} };
    if (TORCH_RE.test(t)) return { score: 0.9, intent: 'torch', slots: {} };
    if (/\bbatteria\b/.test(t)) return { score: 0.9, intent: 'battery', slots: {} };
    if (VOL_RE.test(t) || /^(?:alza|abbassa)(?:lo|la|mi|melo)?$/.test(t) || /\b(?:aumenta|diminuisci|riduci)\s+(?:il\s+|l')?(?:volume|audio|suono)\b/.test(t)) {
      return { score: 0.88, intent: 'volume', slots: {} };
    }
    return null;
  },

  followUp(u, last) {
    if (last.intent === 'volume' && VOL_FOLLOW.test(u.text)) return { intent: 'volume', slots: { repeat: last.slots.action } };
    if (last.intent === 'torch' && TORCH_FOLLOW.test(u.text)) return { intent: 'torch', slots: {} };
    return null;
  },

  async run(m, u, api) {
    const dev = api.platform.device;
    const t = u.text;
    const unsupported = (r) => r && r.msg === 'unsupported';

    if (m.intent === 'volume') {
      let action = m.slots.repeat || null;
      let value = 2;
      const pct = t.match(/\b(\d{1,3})\s*(?:%|per ?cento)?\b/);
      const down = /\b(abbass\w*|piu piano|piu basso|diminuisc\w*|riduc\w*|giu|meno)\b/.test(t);
      const up = /\b(alz\w*|aument\w*|piu forte|piu alto|su)\b/.test(t);
      if (/\b(muto|silenzia|silenzio|togli l'audio|toglilo)\b/.test(t)) action = 'mute';
      else if (/\b(riattiva l'audio|togli il muto)\b/.test(t)) action = 'unmute';
      else if (/\b(massimo|al massimo|tutto)\b/.test(t)) action = 'max';
      else if (/\b(minimo|al minimo)\b/.test(t)) { action = 'set'; value = 10; }
      else if (pct) { action = 'set'; value = Math.min(100, parseInt(pct[1], 10)); }
      else if (down) action = 'down';
      else if (up) action = 'up';
      else action = action || 'up'; // "ancora", "di più": ripete l'ultima direzione
      if (/\b(ancora|di piu|un po)\b/.test(t) && action === 'up' && m.slots.repeat === 'down' && !up) action = 'down';
      const r = await dev.volume(action, value);
      if (unsupported(r)) return { say: 'Il volume posso regolarlo solo dall’app Android, {h}.' };
      const say = { mute: 'Audio disattivato.', unmute: 'Audio riattivato.', max: 'Volume al massimo.', set: `Volume al ${r.percent}%.`, up: `Alzato, ora è al ${r.percent}%.`, down: `Abbassato, ora è al ${r.percent}%.` }[action];
      return { say, last: { intent: 'volume', slots: { action: action === 'down' ? 'down' : 'up' } } };
    }

    if (m.intent === 'torch') {
      const on = !/\b(spegn\w*|disattiv\w*|togli\w*|chiud\w*)/.test(t);
      const r = await dev.torch(on);
      if (unsupported(r)) return { say: 'La torcia la controllo solo dall’app Android, {h}.' };
      if (!r.ok) return { say: 'Non riesco a usare la torcia, {h}.' };
      return { say: on ? 'Torcia accesa.' : 'Torcia spenta.', last: { intent: 'torch', slots: { on } } };
    }

    if (m.intent === 'battery') {
      const r = await dev.battery();
      if (!r.ok) return { say: 'Non riesco a leggere la batteria, {h}.' };
      let say = `Batteria al ${r.level}%${r.charging ? ', in carica' : ''}.`;
      if (!r.charging && r.level <= 20) say += ' Le consiglio di metterlo in carica, {h}.';
      return { say };
    }

    if (m.intent === 'media') {
      let action = 'toggle';
      if (/\b(pausa|ferma|stop|stoppa)\b/.test(t)) action = 'pause';
      else if (/\b(riprendi|continua|ripartire|play)\b/.test(t)) action = 'play';
      else if (/\b(precedente)\b/.test(t)) action = 'prev';
      else if (/\b(prossima|successiva|salta|passa)\b/.test(t)) action = 'next';
      const r = await dev.media(action);
      if (unsupported(r)) return { say: 'Posso controllare la musica solo dall’app Android, {h}.' };
      return { say: { pause: 'In pausa.', play: 'Riprendo.', next: 'Prossimo brano.', prev: 'Brano precedente.', toggle: 'Fatto.' }[action] };
    }

    if (m.intent === 'stopAlarm') {
      await dev.stopAlarm();
      return { say: 'Fatto, silenzio.' };
    }

    if (m.intent === 'alarm') {
      const c = parseClock(t);
      if (!c) return { say: 'A che ora la sveglio, {h}?', expect: true, pending: { kind: 'alarmTime' } };
      return setAlarm(c, api);
    }

    if (m.intent === 'timer') {
      const sec = parseDuration(t);
      if (!sec) return { say: 'Per quanto tempo, {h}?', expect: true, pending: { kind: 'timerLen' } };
      return setTimer(sec, api);
    }
    return null;
  },

  async resume(u, p, api) {
    if (p.kind === 'alarmTime') {
      const c = parseClock('alle ' + u.text.replace(/^alle\s+/, ''));
      return c ? setAlarm(c, api) : null;
    }
    if (p.kind === 'timerLen') {
      const sec = parseDuration(u.text);
      return sec ? setTimer(sec, api) : null;
    }
    return null;
  },
};

async function setAlarm(c, api) {
  const r = await api.platform.device.alarm(c.h, c.m, 'Sveglia');
  const hh = `${c.h}:${String(c.m).padStart(2, '0')}`;
  if (r && r.msg === 'unsupported') return { say: 'Le sveglie posso impostarle solo dall’app Android, {h}.' };
  if (!r || !r.ok) return { say: 'Non sono riuscito a impostare la sveglia, {h}.' };
  return { say: `Sveglia impostata alle ${hh}.` + (r.msg === 'internal' ? ' Suonerà con la suoneria sveglia del telefono.' : '') };
}

async function setTimer(sec, api) {
  const r = await api.platform.device.timer(sec, 'Klark');
  if (!r || !r.ok) return { say: 'Non riesco a impostare il timer, {h}.' };
  return { say: `Timer di ${formatDuration(sec)} avviato.` };
}
