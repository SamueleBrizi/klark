// Strato "piattaforma": la stessa interfaccia funziona
//  - nell'app Android (voce, ascolto continuo, chiamate, SMS, app tramite window.KlarkNative)
//  - in un browser (versione ridotta: Web Speech API e link tel:/sms:)

const listeners = {};
export function on(ev, fn) {
  (listeners[ev] = listeners[ev] || []).push(fn);
}
function emit(ev, ...args) {
  (listeners[ev] || []).forEach((f) => {
    try { f(...args); } catch (e) { console.error(e); }
  });
}

const J = (s) => {
  try { return JSON.parse(s); } catch (e) { return { ok: false, msg: 'bad_json' }; }
};
const unsupported = () => Promise.resolve({ ok: false, msg: 'unsupported' });

// ---------- Attese (promesse risolte dai callback nativi) ----------
let seq = 0;
const waiters = new Map();
function waiter(prefix) {
  const id = prefix + ++seq;
  let resolve;
  const p = new Promise((r) => (resolve = r));
  waiters.set(id, resolve);
  return { id, p };
}
function settle(id, v) {
  const r = waiters.get(id);
  if (r) {
    waiters.delete(id);
    r(v);
  }
}
function withTimeout(p, ms, fallback) {
  return Promise.race([p, new Promise((r) => setTimeout(() => r(fallback), ms))]);
}

let listenResolve = null;
let lastAlts = [];
const aiPartials = new Map();
function listenDone(text, err) {
  if (listenResolve) {
    const r = listenResolve;
    listenResolve = null;
    r({ text: text || null, err: err || null, alts: Array.isArray(lastAlts) ? lastAlts : [] });
    lastAlts = [];
  }
}

// ---------- Callback chiamati dal codice Android ----------
const g = typeof window !== 'undefined' ? window : globalThis;
g.Klark = g.Klark || {};
g.Klark.native = {
  onWake: (bg) => emit('wake', !!bg),
  onWakeState: (s) => emit('wakeState', s),
  onCalibration: (t) => emit('calibration', t),
  onHeard: (t) => emit('heard', t),
  onListenState: (s) => emit('listenState', s),
  onListenPartial: (t) => emit('partial', t),
  onListenResult: (t, alts) => {
    if (t) emit('partial', t);
    lastAlts = J(alts || '[]') || [];
    listenDone(t, t ? null : '7');
  },
  onListenError: (c) => listenDone(null, String(c)),
  onLevel: (v) => emit('level', Math.max(0, Math.min(1, (v + 2) / 12))),
  onSpeakStart: (id) => emit('speakStart', id),
  onSpeakDone: (id) => settle(id, true),
  onTtsError: () => emit('ttsError'),
  onHttp: (id, json) => settle(id, J(json)),
  onAi: (id, json) => settle(id, J(json)),
  onAiPartial: (id, text) => { const f = aiPartials.get(id); if (f) f(text); },
  onBarge: (kind) => emit('barge', kind || 'wake'),
  onUpdate: (r) => emit('update', r),
  onVoiceImport: (json) => emit('voiceImport', J(json) || {}),
  onPermissions: (j) => emit('permissions', J(j)),
  onVisibility: (v) => emit('visibility', v),
  onBack: () => emit('back'),
};

// ---------- Android ----------
function nativePlatform(N) {
  return {
    name: 'android',
    isNative: true,
    isService: () => (N.isService ? N.isService() : false),
    ready: () => N.ready(),
    speak(text, opts = {}) {
      const { id, p } = waiter('s');
      N.speak(text, id, opts.rate || 1, opts.pitch || 1);
      return withTimeout(p, 5000 + text.length * 110, true);
    },
    stopSpeaking: () => N.stopSpeaking(),
    listen() {
      listenDone(null, 'replaced');
      return new Promise((res) => {
        const mine = (v) => res(v);
        listenResolve = mine;
        N.listen();
        setTimeout(() => {
          if (listenResolve === mine) listenDone(null, 'timeout');
        }, 25000);
      });
    },
    stopListening() {
      N.stopListening();
      listenDone(null, 'stopped');
    },
    sessionStart: () => N.sessionStart(),
    sessionEnd: () => N.sessionEnd(),
    http(url) {
      const { id, p } = waiter('h');
      N.http(url, id);
      return withTimeout(p, 15000, { ok: false, status: 0, body: '' });
    },
    neural: N.neuralStatus ? {
      status: () => J(N.neuralStatus()),
      download: (id) => N.neuralDownload(id),
      select: (id) => N.neuralSelect(id),
      remove: (id) => N.neuralDelete(id),
      importZip: () => N.neuralImport(),
    } : null,
    update: {
      status: () => (N.updateStatus ? J(N.updateStatus()) : null),
      check() {
        if (!N.updateCheck) return Promise.resolve({ result: 'error' });
        const { id, p } = waiter('u');
        N.updateCheck(id);
        return withTimeout(p, 90000, { result: 'error' });
      },
      installApk: () => (N.updateApk ? N.updateApk() : 'error'),
    },
    httpPost(url, body, headers, timeout = 20000) {
      const { id, p } = waiter('h');
      N.httpPost(url, body || '', JSON.stringify(headers || {}), timeout | 0, id);
      return withTimeout(p, timeout + 3000, { ok: false, status: 0, body: '' });
    },
    online: () => N.isOnline(),
    keepScreenOn: (b) => N.keepScreenOn(!!b),
    wokeFromBackground: () => N.wokeFromBackground(),
    goBackground: () => N.goBackground(),
    voices: () => J(N.listVoices()) || [],
    setVoice: (n) => N.setVoice(n || ''),
    device: {
      findContacts: async (n) => J(N.findContacts(n)),
      call: async (n) => J(N.call(n)),
      sms: async (n, t) => J(N.sms(n, t)),
      whatsapp: async (n, t) => J(N.whatsapp(n, t)),
      findApp: async (n) => J(N.findApp(n)),
      waCall: async (n, video) => J(N.waCall(n, !!video)),
      clipboard: async (t) => J(N.clipboard(t)),
      share: N.share ? async (t, title) => J(N.share(t, title || '')) : null,
      saveFile: N.saveFile ? async (name, t) => J(N.saveFile(name, t)) : null,
      armSend: async (pkgs, t) => J(N.armSend(pkgs, t || '')),
      launchApp: async (p) => J(N.launchApp(p)),
      openUri: async (u) => J(N.openUri(u)),
      volume: async (a, v) => J(N.volume(a, v | 0)),
      media: async (a) => J(N.media(a)),
      torch: async (on) => J(N.torch(!!on)),
      battery: async () => J(N.battery()),
      alarm: async (h, m, l) => J(N.alarm(h | 0, m | 0, l || 'Klark')),
      timer: async (s, l) => J(N.timer(s | 0, l || 'Klark')),
      stopAlarm: async () => J(N.stopAlarm()),
      alarmList: async () => J(N.alarmList()),
      alarmCancel: async (id) => J(N.alarmCancel(id | 0)),
      alarmCancelAll: async (kind) => J(N.alarmCancelAll(kind || '')),
      nextSystemAlarm: async () => J(N.nextSystemAlarm()),
      clockDismiss: async (h, m) => J(N.clockDismiss(h, m)),
    },
    ai: {
      status: () => (N.aiStatus ? J(N.aiStatus()) : { installed: false }),
      download: (id) => J(N.aiDownload(id || 'fast')),
      remove: (id) => N.aiDelete(id || 'full'),
      select: (id) => N.aiSelect(id),
      cancel: () => N.aiCancel && N.aiCancel(),
      gpu: (on) => N.aiGpu && N.aiGpu(!!on),
      /** onPartial(testoFinora) viene chiamata mentre il modello scrive. */
      ask(prompt, onPartial, timeoutMs = 45000) {
        const { id, p } = waiter('a');
        if (onPartial) aiPartials.set(id, onPartial);
        N.aiAsk(prompt, id);
        return withTimeout(p, timeoutMs, { ok: false, error: 'timeout' }).finally(() => aiPartials.delete(id));
      },
    },
    bargeIn: (on, speaking) => N.bargeIn && N.bargeIn(!!on, speaking || ''),
    wake: {
      supported: true,
      start: () => N.startWakeService(),
      stop: () => N.stopWakeService(),
      enabled: () => N.wakeEnabled(),
      state: () => N.wakeState(),
      getWords: () => J(N.getWakeWords()) || [],
      setWords: (arr) => N.setWakeWords(JSON.stringify(arr)),
      getHigh: () => N.getWakeSensitivity(),
      setHigh: (b) => N.setWakeSensitivity(!!b),
      calibrateStart: () => N.calibrateStart(),
      calibrateStop: () => N.calibrateStop(),
    },
    autoSendEnabled: () => (N.autoSendEnabled ? N.autoSendEnabled() : false),
    diagnostics: () => (N.diagnostics ? J(N.diagnostics()) : null),
    restartWake: () => N.restartWake && N.restartWake(),
    perms: {
      status: () => J(N.permissions()),
      request: () => N.requestPermissions(),
      open: (w) => N.openSettings(w),
    },
  };
}

// ---------- Browser (versione ridotta) ----------
function browserPlatform() {
  const SR = g.SpeechRecognition || g.webkitSpeechRecognition;
  let wakeOn = false;
  let wakeRec = null;
  let inSession = false;
  const timers = [];

  function pickVoice(name) {
    const vs = (g.speechSynthesis && g.speechSynthesis.getVoices()) || [];
    return vs.find((v) => v.name === name) || vs.find((v) => /^it/i.test(v.lang) && /male|uomo|luca|diego|cosimo/i.test(v.name)) || vs.find((v) => /^it/i.test(v.lang));
  }
  let voiceName = '';

  function startWakeLoop() {
    if (!SR || !wakeOn || inSession || wakeRec || (typeof document !== 'undefined' && document.hidden)) return;
    const r = new SR();
    r.lang = 'it-IT';
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let t = '';
      for (let i = e.resultIndex; i < e.results.length; i++) t += e.results[i][0].transcript + ' ';
      if (/\b(klark|clark|clarke|clar[ck]?|clara)\b/i.test(t)) {
        stopWakeLoop();
        emit('wake', false);
      }
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed') {
        wakeOn = false;
        emit('wakeState', 'denied');
      }
    };
    r.onend = () => {
      wakeRec = null;
      setTimeout(startWakeLoop, 400);
    };
    wakeRec = r;
    try {
      r.start();
      emit('wakeState', 'listening');
    } catch (e) {
      wakeRec = null;
    }
  }
  function stopWakeLoop() {
    if (wakeRec) {
      const r = wakeRec;
      wakeRec = null;
      r.onend = null;
      try { r.abort(); } catch (e) { /* ignoro */ }
    }
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => (document.hidden ? stopWakeLoop() : startWakeLoop()));
  }

  const open = (url) => {
    try { g.location.href = url; return { ok: true }; } catch (e) { return { ok: false, msg: 'error' }; }
  };

  return {
    name: 'browser',
    isNative: false,
    isService: () => false,
    ready: () => {},
    speak(text, opts = {}) {
      return new Promise((res) => {
        if (!g.speechSynthesis) return res(true);
        g.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'it-IT';
        u.rate = opts.rate || 1;
        u.pitch = opts.pitch || 1;
        const v = pickVoice(voiceName);
        if (v) u.voice = v;
        u.onstart = () => emit('speakStart');
        u.onend = () => res(true);
        u.onerror = () => res(true);
        g.speechSynthesis.speak(u);
        setTimeout(() => res(true), 5000 + text.length * 110);
      });
    },
    stopSpeaking: () => g.speechSynthesis && g.speechSynthesis.cancel(),
    listen() {
      return new Promise((res) => {
        if (!SR) return res({ text: null, err: 'unsupported' });
        stopWakeLoop();
        let done = false;
        let final = null;
        const finish = (v) => { if (!done) { done = true; res(v); } };
        const r = new SR();
        r.lang = 'it-IT';
        r.interimResults = true;
        r.maxAlternatives = 1;
        r.onresult = (e) => {
          let t = '';
          for (const x of e.results) t += x[0].transcript;
          emit('partial', t);
          if (e.results[e.results.length - 1].isFinal) final = t;
        };
        r.onerror = (e) => finish({ text: null, err: e.error });
        r.onend = () => finish({ text: final, err: final ? null : '7' });
        listenResolve = finish;
        try { r.start(); } catch (e) { finish({ text: null, err: 'start' }); }
      });
    },
    stopListening: () => listenDone(null, 'stopped'),
    sessionStart() { inSession = true; stopWakeLoop(); },
    sessionEnd() { inSession = false; setTimeout(startWakeLoop, 600); },
    async http(url) {
      try {
        const r = await fetch(url);
        return { ok: r.ok, status: r.status, body: await r.text() };
      } catch (e) {
        return { ok: false, status: 0, body: '', error: 'cors' };
      }
    },
    async httpPost(url, body, headers) {
      try {
        const r = await fetch(url, { method: 'POST', body, headers: headers || {} });
        return { ok: r.ok, status: r.status, body: await r.text() };
      } catch (e) {
        return { ok: false, status: 0, body: '', error: 'cors' };
      }
    },
    online: () => (typeof navigator === 'undefined' ? true : navigator.onLine),
    keepScreenOn: () => {},
    wokeFromBackground: () => false,
    goBackground: () => {},
    voices: () => ((g.speechSynthesis && g.speechSynthesis.getVoices()) || []).filter((v) => /^it/i.test(v.lang)).map((v) => ({ name: v.name })),
    setVoice: (n) => { voiceName = n; },
    device: {
      findContacts: async () => ({ ok: false, msg: 'unsupported' }),
      call: async (n) => open('tel:' + n),
      sms: async (n, t) => ({ ...open('sms:' + n + '?body=' + encodeURIComponent(t)), msg: 'opened' }),
      whatsapp: async (n, t) => {
        let d = String(n).replace(/\D/g, '');
        if (d.length === 10 && d.startsWith('3')) d = '39' + d;
        g.open('https://wa.me/' + d + '?text=' + encodeURIComponent(t), '_blank');
        return { ok: true, msg: 'opened' };
      },
      findApp: unsupported,
      waCall: unsupported,
      clipboard: async (t) => { try { await navigator.clipboard.writeText(t); return { ok: true }; } catch (e) { return { ok: false }; } },
      share: typeof navigator !== 'undefined' && navigator.share ? async (t, title) => { try { await navigator.share({ text: t, title }); return { ok: true }; } catch (e) { return { ok: false }; } } : null,
      saveFile: async (name, t) => {
        try {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([t], { type: 'text/plain' }));
          a.download = name;
          a.click();
          return { ok: true, path: name };
        } catch (e) { return { ok: false }; }
      },
      armSend: unsupported,
      launchApp: unsupported,
      openUri: async (u) => {
        if (/^https?:/.test(u)) { g.open(u, '_blank'); return { ok: true }; }
        return { ok: false, msg: 'unsupported' };
      },
      volume: unsupported,
      media: unsupported,
      torch: unsupported,
      battery: async () => {
        try {
          const b = await navigator.getBattery();
          return { ok: true, level: Math.round(b.level * 100), charging: b.charging };
        } catch (e) { return { ok: false, msg: 'unsupported' }; }
      },
      alarm: unsupported,
      timer: async (sec, label) => {
        timers.push(setTimeout(() => emit('timerDone', label), sec * 1000));
        return { ok: true, msg: 'browser' };
      },
      stopAlarm: unsupported,
      alarmList: async () => ({ ok: true, list: [] }),
      alarmCancel: unsupported,
      alarmCancelAll: async () => ({ ok: true, count: 0 }),
      nextSystemAlarm: async () => ({ ok: true, at: 0 }),
      clockDismiss: unsupported,
    },
    ai: { status: () => ({ installed: false }), download: () => ({ ok: false }), remove: () => {}, select: () => {}, cancel: () => {}, ask: async () => ({ ok: false }) },
    bargeIn: () => {},
    wake: {
      supported: !!SR,
      start() { wakeOn = true; startWakeLoop(); },
      stop() { wakeOn = false; stopWakeLoop(); emit('wakeState', 'off'); },
      enabled: () => wakeOn,
      state: () => (wakeRec ? 'listening' : 'off'),
      getWords: () => ['klark', 'clark'],
      setWords: () => {},
      getHigh: () => false,
      setHigh: () => {},
      calibrateStart: () => {},
      calibrateStop: () => {},
    },
    autoSendEnabled: () => false,
    diagnostics: () => null,
    restartWake: () => {},
    perms: {
      status: () => ({ browser: true }),
      request: () => {},
      open: () => {},
    },
  };
}

export function createPlatform() {
  const N = g.KlarkNative;
  if (N && typeof N.isNative === 'function') {
    try { if (N.isNative()) return nativePlatform(N); } catch (e) { /* ignoro */ }
  }
  return browserPlatform();
}
