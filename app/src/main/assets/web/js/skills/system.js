// Volume, torcia, batteria, controlli musica, sveglie e timer.

import { parseClock, parseDuration, formatDuration } from '../brain/numbers.js';
import { VERB, isYes, isNo } from '../brain/text.js';

// Frasi di seguito sul volume, anche senza dire "volume": "abbassalo", "ancora", "un po' di più", "al 50"
const VOL_FOLLOW =
  /^(?:e\s+)?(?:ora\s+|adesso\s+|allora\s+|ok\s+)?(?:abbass\w*|alz\w*|aument\w*|diminuisc\w*|riduc\w*|piu forte|piu piano|piu alto|piu basso|ancora(?: un po'?)?(?: di piu| di meno)?|di piu|di meno|meno|un po'?(?: di piu| di meno| piu forte| piu piano)?|al massimo|massimo|al minimo|minimo|(?:mettilo |portalo )?al? \d{1,3}(?: ?%| per ?cento)?|toglilo|muto|silenzio)(?:\s+(?:per favore|grazie|ancora|ancora un po'?))?$/;
const TORCH_FOLLOW = /^(?:e\s+)?(?:ora\s+|adesso\s+|ok\s+)?(spegni\w*|accendi\w*|togli\w*|chiudi\w*|riaccendi\w*)$/;

const VOL_RE = /\b(volume|alza(?:mi)? (?:il |l')?(?:volume|audio)|abbassa(?:mi)? (?:il |l')?(?:volume|audio)|piu forte|piu piano|muto|silenzia|togli l'audio|riattiva l'audio|togli il muto)\b/;
const TORCH_RE = /\b(torcia|flash|lampadina|luce del telefono)\b/;
// Richieste indirette, stile Iron Man: "serve un po' di luce", "facciamoci sentire", "è troppo forte"
const LIGHT_ON = /\b(serve (?:un po'? di |della |piu |un filo di )?luce|fa(?:mmi|cci|i)? (?:un po'? di )?luce|(?:c'e|e|qui e) (?:troppo |un po'? |molto )?buio|non (?:ci )?vedo (?:niente|nulla|un tubo|bene)|illumina(?:mi)?(?: qui| un po'?| la stanza)?$|un po'? di luce|un filo di luce|luce per favore|accendi (?:la |una )?luce|dammi (?:un po'? di )?luce)\b/;
const LIGHT_OFF = /\b(spegni (?:la |quella )?luce|basta (?:con la )?luce|via la luce|togli (?:la )?luce|troppa luce|mi acceca|mi accechi|luce spenta)\b/;
const LOUD_MAX = /\b(facciamoci sentire|fatti sentire|a palla|a tutto volume|volume a palla|pompa(?:la|lo)?$|pompa (?:la musica|il volume)|spacca(?:mo)? tutto|alza tutto|al massimo la musica)\b/;
const LOUD_UP = /\b(non (?:ti |lo |la |si )?sent\w* (?:niente|nulla|bene|un tubo)|non ti sento|si sente poco|si sente piano|piu grinta|alza(?:mo)? (?:un po'? )?la musica|non sento niente)\b/;
const LOUD_DOWN = /\b(troppo forte|mi (?:spacchi|rompi|stai spaccando) (?:i timpani|le orecchie)|abbassa tutto|un po'? di (?:calma|pace)|c'e gente che dorme|stanno dormendo|sta dormendo|fai piano|piu tranquillo|abbassa(?:mo)? (?:un po'? )?la musica|i timpani)\b/;

const MEDIA_RE =
  /^(?:pausa|metti in pausa|ferma la musica|stop musica|stoppa la musica|riprendi(?: la musica)?|continua la musica|fai ripartire la musica|play|prossima(?: canzone| traccia)?|canzone successiva|traccia successiva|salta(?: canzone)?|passa alla prossima|canzone precedente|traccia precedente|torna alla canzone precedente)$/;

export default {
  id: 'system',

  match(u) {
    const t = u.text;
    const isAlarm = /\b(svegli\w*|allarm\w*|suoneria)\b/.test(t);
    const isTimer = /\b(timer|conto alla rovescia|countdown)\b/.test(t);
    if (isAlarm || isTimer) {
      const kind = isTimer && !isAlarm ? 'timer' : 'alarm';
      if ((VERB.remove.test(t) || VERB.stop.test(t)) && /\b(rimett\w*|mettil[ae]|mettine|rifall[ae]|reimpost\w*|crean[ae]|una nuova|un'altra|e mett\w*|e impost\w*)\b/.test(t) && parseClock(t)) {
        return { score: 0.96, intent: 'alarmMove', slots: { kind } };
      }
      if (VERB.stop.test(t) && !VERB.remove.test(t) && !/\b(alle|tutte)\b/.test(t)) return { score: 0.95, intent: 'stopAlarm', slots: { kind } };
      if (VERB.remove.test(t) || (VERB.stop.test(t) && /\b(alle|tutte)\b/.test(t))) return { score: 0.95, intent: 'alarmDelete', slots: { kind } };
      if (VERB.move.test(t) && parseClock(t)) return { score: 0.95, intent: 'alarmMove', slots: { kind } };
      if (/\b(quali|quante|che svegli\w*|elenc\w*|leggi\w*|ho (?:delle |qualche )?svegli\w*|ci sono svegli\w*|prossima svegli\w*|a che ora (?:e|suona))\b/.test(t) && !parseClock(t)) {
        return { score: 0.95, intent: 'alarmList', slots: { kind } };
      }
      if (kind === 'timer') return { score: 0.9, intent: 'timer', slots: {} };
      if (!/\b(apri|che ore)\b/.test(t)) return { score: 0.9, intent: 'alarm', slots: {} };
    }
    if (/\b(svegliami)\b/.test(t)) return { score: 0.9, intent: 'alarm', slots: {} };
    if (/\bavvisami (?:tra|fra)\b/.test(t)) return { score: 0.9, intent: 'timer', slots: {} };
    if (MEDIA_RE.test(t)) return { score: 0.88, intent: 'media', slots: {} };
    if (TORCH_RE.test(t)) return { score: 0.9, intent: 'torch', slots: {} };
    if (LIGHT_OFF.test(t)) return { score: 0.9, intent: 'torch', slots: { on: false, implicit: true } };
    if (LIGHT_ON.test(t)) return { score: 0.9, intent: 'torch', slots: { on: true, implicit: true } };
    if (LOUD_MAX.test(t)) return { score: 0.9, intent: 'volume', slots: { implicit: 'max' } };
    if (LOUD_DOWN.test(t)) return { score: 0.9, intent: 'volume', slots: { implicit: 'down' } };
    if (LOUD_UP.test(t)) return { score: 0.9, intent: 'volume', slots: { implicit: 'up' } };
    if (/\bbatteria\b/.test(t)) return { score: 0.9, intent: 'battery', slots: {} };
    if (VOL_RE.test(t) || /^(?:alza|abbassa)(?:lo|la|mi|melo)?$/.test(t) || /\b(?:aumenta|diminuisci|riduci)\s+(?:il\s+|l')?(?:volume|audio|suono)\b/.test(t)) {
      return { score: 0.88, intent: 'volume', slots: {} };
    }
    return null;
  },

  followUp(u, last) {
    const t = u.text;
    if (last.intent === 'volume' && VOL_FOLLOW.test(t)) return { intent: 'volume', slots: { repeat: last.slots.action } };
    if (last.intent === 'torch' && TORCH_FOLLOW.test(t)) return { intent: 'torch', slots: {} };
    // dopo una sveglia/timer: "ferma", "blocca", "annulla", "eliminala", "spostala alle 8", "facciamo alle 7 e mezza"
    if (last.intent === 'alarm' || last.intent === 'timer') {
      const short = u.words.length <= 6;
      if (VERB.move.test(t) || (/^(?:e\s+)?(?:alle|per le|facciamo alle)\b/.test(t) && parseClock(t))) {
        if (parseClock(t)) return { intent: 'alarmMove', slots: { kind: last.intent, id: last.slots.id } };
      }
      if (short && (VERB.remove.test(t) || VERB.stop.test(t) || /^(?:no|non (?:la|lo) voglio piu|non serve)$/.test(t))) {
        return { intent: 'alarmDelete', slots: { kind: last.intent, id: last.slots.id, label: last.slots.label } };
      }
    }
    // dopo la musica: "ferma", "blocca", "stop", "vai avanti", "quella dopo"
    if (last.intent === 'music' || last.intent === 'media') {
      if (VERB.stop.test(t) && u.words.length <= 4) return { intent: 'media', slots: { action: 'pause' } };
      if (/\b(avanti|prossima|successiva|salta|quella dopo|un'altra|cambia)\b/.test(t) && u.words.length <= 5) return { intent: 'media', slots: { action: 'next' } };
      if (/\b(indietro|precedente|quella prima)\b/.test(t) && u.words.length <= 5) return { intent: 'media', slots: { action: 'prev' } };
      if (/\b(riprendi|continua|rimetti|fai ripartire|play)\b/.test(t) && u.words.length <= 4) return { intent: 'media', slots: { action: 'play' } };
    }
    return null;
  },

  async run(m, u, api) {
    const dev = api.platform.device;
    const t = u.text;
    const unsupported = (r) => r && r.msg === 'unsupported';

    if (m.intent === 'volume' && m.slots.implicit) {
      const act = m.slots.implicit;
      const r = act === 'max' ? await dev.volume('max', 0) : await dev.volume('set', act === 'down' ? 25 : 80);
      if (unsupported(r)) return { say: 'Il volume posso regolarlo solo dall’app Android, {h}.' };
      const p = r.percent != null ? r.percent : act === 'max' ? 100 : act === 'down' ? 25 : 80;
      const say = act === 'max'
        ? api.persona.pick([`Allora facciamoci sentire. Volume al massimo, {h}.`, `Si alza il sipario: volume al massimo.`, `Come desidera: a tutto volume.`])
        : act === 'up'
          ? api.persona.pick([`Alzo la voce, {h}: volume al ${p}%.`, `Così dovrebbe sentirci meglio: volume al ${p}%.`])
          : api.persona.pick([`Abbasso i toni, {h}: volume al ${p}%.`, `Modalità discreta: volume al ${p}%.`, `Ricevuto, più piano: ${p}%.`]);
      return { say, last: { intent: 'volume', slots: { action: act === 'down' ? 'down' : 'up' } } };
    }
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
      const on = typeof m.slots.on === 'boolean' ? m.slots.on : !/\b(spegn\w*|disattiv\w*|togli\w*|chiud\w*)/.test(t);
      const r = await dev.torch(on);
      if (unsupported(r)) return { say: 'La torcia la controllo solo dall’app Android, {h}.' };
      if (!r.ok) return { say: 'Non riesco a usare la torcia, {h}.' };
      const say = m.slots.implicit
        ? on
          ? api.persona.pick(['Luce in arrivo, {h}.', 'Illumino la scena.', 'Ecco un po\' di luce, {h}.', 'Che luce sia.'])
          : api.persona.pick(['Torno al buio, {h}.', 'Luce spenta.', 'Spengo, come desidera.'])
        : on ? api.persona.pick(['Torcia accesa.', 'Luce in arrivo, {h}.']) : api.persona.pick(['Torcia spenta.', 'Luce spenta, {h}.']);
      return { say, last: { intent: 'torch', slots: { on } } };
    }

    if (m.intent === 'battery') {
      const r = await dev.battery();
      if (!r.ok) return { say: 'Non riesco a leggere la batteria, {h}.' };
      let say = `Batteria al ${r.level}%${r.charging ? ', in carica' : ''}.`;
      if (!r.charging && r.level <= 20) say += ' Le consiglio di metterlo in carica, {h}.';
      return { say };
    }

    if (m.intent === 'media') {
      let action = m.slots.action || 'toggle';
      if (m.slots.action) action = m.slots.action;
      else if (/\b(pausa|ferma|stop|stoppa)\b/.test(t)) action = 'pause';
      else if (/\b(riprendi|continua|ripartire|play)\b/.test(t)) action = 'play';
      else if (/\b(precedente)\b/.test(t)) action = 'prev';
      else if (/\b(prossima|successiva|salta|passa)\b/.test(t)) action = 'next';
      const r = await dev.media(action);
      if (unsupported(r)) return { say: 'Posso controllare la musica solo dall’app Android, {h}.' };
      return { say: { pause: 'In pausa.', play: 'Riprendo.', next: 'Prossimo brano.', prev: 'Brano precedente.', toggle: 'Fatto.' }[action], last: { intent: 'media', slots: {} } };
    }

    if (m.intent === 'stopAlarm') {
      await dev.stopAlarm();
      return { say: 'Fatto, silenzio.' };
    }
    if (m.intent === 'alarmList') return listAlarms(m.slots.kind, api);
    if (m.intent === 'alarmDelete') return deleteAlarms(m, u, api);
    if (m.intent === 'alarmMove') {
      const c = parseClock(t.replace(/^(?:e\s+)?(?:spostal[ae]|cambial[ae]|facciamo|meglio)\s+/, '').replace(/^(?=\d)/, 'alle ').replace(/\b(\d{1,2}) e (\d{2})\b/, '$1:$2'));
      if (!c) return { say: 'A che ora la sposto, {h}?', expect: true, pending: { kind: 'alarmTime' } };
      const list = await alarmItems(api, 'alarm');
      const target = m.slots.id != null ? list.find((a) => a.id === m.slots.id) : list[0];
      if (target) await dev.alarmCancel(target.id);
      const r = await setAlarm(c, api);
      return { ...r, say: target ? `Spostata: ${r.say.replace('Sveglia impostata', 'ora suona').replace(/^./, (x) => x.toLowerCase())}` : r.say };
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
    if (p.kind === 'clockAll') {
      if (isYes(u.text)) { await api.platform.device.clockDismiss(-1, -1); return { say: "Fatto, ho chiesto all'Orologio di spegnerle tutte." }; }
      if (isNo(u.text)) return { say: 'Va bene, non tocco nulla.' };
      return null;
    }
    if (p.kind === 'pickDelete') {
      if (/\btutt[ei]\b/.test(u.text)) { const r = await api.platform.device.alarmCancelAll(p.data.kind); return { say: `Eliminate tutte (${(r && r.count) || p.data.ids.length}).` }; }
      const c = parseClock('alle ' + u.text.replace(/^(?:quella\s+)?(?:delle|alle)\s+/, ''));
      const ord = { prima: 0, primo: 0, seconda: 1, secondo: 1, terza: 2, terzo: 2, ultima: p.data.ids.length - 1 };
      let hit = null;
      if (c) hit = p.data.ids.find((a) => { const d = new Date(a.at); return d.getHours() === c.h && d.getMinutes() === c.m; });
      if (!hit) for (const w of u.words) if (w in ord) hit = p.data.ids[ord[w]];
      if (!hit) return null;
      await api.platform.device.alarmCancel(hit.id);
      return { say: `Eliminata quella delle ${hhmm(hit.at)}.` };
    }
    if (p.kind === 'timerLen') {
      const sec = parseDuration(u.text);
      return sec ? setTimer(sec, api) : null;
    }
    return null;
  },
};

function hhmm(ms) {
  const d = new Date(ms);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function whenWord(ms) {
  const d = new Date(ms);
  const t = new Date();
  const tomorrow = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1);
  if (d.toDateString() === t.toDateString()) return 'oggi';
  if (d.toDateString() === tomorrow.toDateString()) return 'domani';
  return d.toLocaleDateString('it-IT', { weekday: 'long' });
}

async function alarmItems(api, kind) {
  const r = await api.platform.device.alarmList();
  const list = (r && r.list) || [];
  return list.filter((a) => !kind || a.kind === kind).sort((a, b) => a.at - b.at);
}

async function listAlarms(kind, api) {
  const list = await alarmItems(api, kind);
  const name = kind === 'timer' ? 'timer' : 'sveglie';
  if (!list.length) {
    const sys = api.platform.device.nextSystemAlarm ? await api.platform.device.nextSystemAlarm() : null;
    if (kind !== 'timer' && sys && sys.at && !sys.mine) return { say: `Io non ho sveglie programmate, ma l'Orologio ne ha una ${whenWord(sys.at)} alle ${hhmm(sys.at)}, {h}.` };
    return { say: `Non ci sono ${name} attive, {h}.` };
  }
  const items = list.map((a) => (kind === 'timer' ? `uno che scade alle ${hhmm(a.at)}` : `${whenWord(a.at)} alle ${hhmm(a.at)}`));
  return {
    say: list.length === 1 ? `Ne ho una: ${items[0]}.` : `Ne ho ${list.length}: ${items.join(', ')}.`,
    last: { intent: kind, slots: { id: list[0].id } },
  };
}

async function deleteAlarms(m, u, api) {
  const dev = api.platform.device;
  const kind = m.slots.kind || 'alarm';
  const t = u.text;
  const list = await alarmItems(api, kind);
  const c = parseClock(t);
  // una precisa: "elimina la sveglia delle 7"
  if (c) {
    const hit = list.find((a) => { const d = new Date(a.at); return d.getHours() === c.h && d.getMinutes() === c.m; });
    if (hit) { await dev.alarmCancel(hit.id); return { say: `Eliminata la sveglia delle ${c.h}:${String(c.m).padStart(2, '0')}.` }; }
    if (api.platform.isNative) {
      await dev.clockDismiss(c.h, c.m);
      return { say: `Ho chiesto all'Orologio di togliere quella delle ${c.h}:${String(c.m).padStart(2, '0')}.` };
    }
    return { say: `Non trovo una sveglia alle ${c.h}:${String(c.m).padStart(2, '0')}, {h}.` };
  }
  // quella appena impostata (dal contesto)
  if (m.slots.id != null && !/\btutt[ei]\b|\bsveglie\b/.test(t)) {
    const r = await dev.alarmCancel(m.slots.id);
    if (r && r.ok) return { say: kind === 'timer' ? 'Timer annullato.' : 'Sveglia eliminata.' };
  }
  if (!list.length) {
    if (kind === 'alarm' && api.platform.isNative) {
      return { say: "Io non ho sveglie attive. Vuole che tolga anche quelle dell'app Orologio?", expect: true, pending: { kind: 'clockAll' } };
    }
    return { say: `Non ci sono ${kind === 'timer' ? 'timer' : 'sveglie'} da eliminare, {h}.` };
  }
  if (list.length === 1 || /\btutt[ei]\b|\bsveglie\b|\btimer\b.*\btutti\b/.test(t)) {
    const r = await dev.alarmCancelAll(kind);
    const n = (r && r.count) || list.length;
    return { say: kind === 'timer' ? (n === 1 ? 'Timer annullato.' : `Annullati ${n} timer.`) : n === 1 ? 'Sveglia eliminata.' : `Eliminate tutte le ${n} sveglie.` };
  }
  return {
    say: `Ne ho ${list.length}: ${list.map((a) => 'alle ' + hhmm(a.at)).join(', ')}. Quale elimino? Oppure dica tutte.`,
    expect: true,
    pending: { kind: 'pickDelete', data: { ids: list.map((a) => ({ id: a.id, at: a.at })), kind } },
  };
}

async function setAlarm(c, api) {
  const r = await api.platform.device.alarm(c.h, c.m, 'Sveglia');
  const hh = `${c.h}:${String(c.m).padStart(2, '0')}`;
  if (r && r.msg === 'unsupported') return { say: 'Le sveglie posso impostarle solo dall’app Android, {h}.' };
  if (!r || !r.ok) return { say: 'Non sono riuscito a impostare la sveglia, {h}.' };
  return { say: `Sveglia impostata alle ${hh}.`, last: { intent: 'alarm', slots: { id: r.at ? Math.floor((r.at / 1000) % 1000000) : null, label: hh } } };
}

async function setTimer(sec, api) {
  const r = await api.platform.device.timer(sec, 'Klark');
  if (!r || !r.ok) return { say: 'Non riesco a impostare il timer, {h}.' };
  return { say: `Timer di ${formatDuration(sec)} avviato.`, last: { intent: 'timer', slots: { id: r.at ? Math.floor((r.at / 1000) % 1000000) : null } } };
}
