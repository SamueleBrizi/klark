// Piccoli suoni "digitali" generati al volo (nessun file audio).

let ac = null;
function ctx() {
  if (!ac) {
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}

function chirp(f1, f2, dur = 0.12, vol = 0.06, delay = 0) {
  const a = ctx();
  if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(f1, t);
  o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export const sounds = {
  wake: () => { chirp(660, 990, 0.09); chirp(990, 1480, 0.1, 0.05, 0.09); },
  listen: () => chirp(880, 1320, 0.08, 0.04),
  sleep: () => chirp(900, 450, 0.14, 0.04),
  error: () => { chirp(300, 200, 0.15, 0.06); chirp(260, 170, 0.15, 0.06, 0.16); },
};
