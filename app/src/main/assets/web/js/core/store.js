// Salvataggio locale (sul telefono): impostazioni, note, cronologia conversazioni, contesto.

const KEY = 'klark.v1';
const MAX_LOG = 500;

export const DEFAULT_SETTINGS = {
  honorific: 'signore', // come Klark si rivolge all'utente
  userName: '',
  city: '', // città predefinita per il meteo
  rate: 1.45, // velocità voce: svelta, come un assistente vero
  pitch: 0.9, // tono voce
  voice: '',
  greetOnWake: true, // "Sì, signore?" quando lo si chiama
  continuous: true, // dopo una risposta resta in ascolto per un seguito
  confirmMessages: true, // chiede "Invio?" prima di mandare un messaggio
  msgChannel: 'sms', // sms | whatsapp
  musicService: 'youtube', // youtube | ytmusic | spotify | amazon | deezer | soundcloud | apple | app
  musicAppName: '', // nome dell'app scelta quando musicService = 'app' (es. Lyra)
  wakeEnabled: true,
  firstRunDone: false,
};

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

export function createStore(storage) {
  const st = storage || (typeof localStorage !== 'undefined' ? localStorage : memoryStorage());
  let data;
  try {
    data = JSON.parse(st.getItem(KEY) || 'null');
  } catch (e) {
    data = null;
  }
  data = data || {};
  data.settings = { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
  data.notes = data.notes || [];
  data.log = data.log || [];
  data.geo = data.geo || {};
  data.ctx = data.ctx || null;
  data.aliases = data.aliases || {}; // "papà" -> nome in rubrica
  data.handles = data.handles || {}; // nomi utente Instagram/Messenger
  data.learned = data.learned || []; // frasi imparate: come parla l'utente
  // voce più svelta per chi aveva ancora la velocità di base
  if (!data.settings.rateV2) { if (Number(data.settings.rate) === 1) data.settings.rate = 1.15; data.settings.rateV2 = true; }
  // ancora più svelta: chi era sulla velocità di base (o più lenta) passa a 1.3
  if (!data.settings.rateV3) { if (Number(data.settings.rate) <= 1.15) data.settings.rate = 1.3; data.settings.rateV3 = true; }
  if (!data.settings.rateV4) { if (Number(data.settings.rate) <= 1.3) data.settings.rate = 1.45; data.settings.rateV4 = true; }

  const listeners = [];

  const store = {
    data,
    get settings() {
      return data.settings;
    },
    /** Salva subito: l'app e il pannello fluttuante condividono la stessa memoria. */
    save() {
      try {
        st.setItem(KEY, JSON.stringify(data));
      } catch (e) {
        data.log = data.log.slice(-100); // spazio pieno: riduco la cronologia
        try { st.setItem(KEY, JSON.stringify(data)); } catch (e2) { /* ignoro */ }
      }
    },
    /** Rilegge i dati salvati (aggiornati magari dall'altra parte di Klark). */
    reload() {
      try {
        const fresh = JSON.parse(st.getItem(KEY) || 'null');
        if (!fresh) return;
        data.settings = { ...DEFAULT_SETTINGS, ...(fresh.settings || {}) };
        data.notes = fresh.notes || [];
        data.log = fresh.log || [];
        data.geo = fresh.geo || {};
        data.ctx = fresh.ctx || null;
        data.lastJoke = fresh.lastJoke;
        data.aliases = fresh.aliases || {};
        data.handles = fresh.handles || {};
        data.learned = fresh.learned || [];
      } catch (e) { /* ignoro */ }
    },
    set(key, value) {
      data.settings[key] = value;
      store.save();
      listeners.forEach((f) => f(key, value));
    },
    onChange(f) {
      listeners.push(f);
    },
    addLog(role, text, src, code) {
      const entry = { role, text, ts: Date.now() };
      if (src) entry.src = src;
      if (code && code.text) entry.code = { lang: code.lang || '', name: code.name || '', text: String(code.text).slice(0, 60000) };
      data.log.push(entry);
      if (data.log.length > MAX_LOG) data.log.splice(0, data.log.length - MAX_LOG);
      store.save();
      listeners.forEach((f) => f('log', text));
    },
    addNote(text) {
      data.notes.push({ text, ts: Date.now() });
      store.save();
      listeners.forEach((f) => f('notes'));
    },
    clearNotes() {
      data.notes = [];
      store.save();
      listeners.forEach((f) => f('notes'));
    },
    clearLog() {
      data.log = [];
      store.save();
      listeners.forEach((f) => f('log'));
    },
    exportJSON() {
      return JSON.stringify({ settings: data.settings, notes: data.notes, log: data.log }, null, 2);
    },
  };
  return store;
}
