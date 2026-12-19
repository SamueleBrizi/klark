// Memoria a breve termine della conversazione:
//  - last: l'ultimo argomento (es. meteo a Civitavecchia) per capire "e a Palermo?"
//  - pending: una domanda di Klark in attesa di risposta ("Quale Marco?", "Invio?")

const LAST_TTL = 10 * 60 * 1000; // 10 minuti
const PENDING_TTL = 2 * 60 * 1000; // 2 minuti

export class Context {
  constructor(saved) {
    this.last = (saved && saved.last) || null;
    this.pending = (saved && saved.pending) || null;
  }

  setLast(skill, intent, slots, extra) {
    this.last = { skill, intent, slots: slots || {}, extra: extra || null, ts: Date.now() };
  }

  getLast() {
    if (this.last && Date.now() - this.last.ts < LAST_TTL) return this.last;
    return null;
  }

  setPending(p) {
    this.pending = { ...p, ts: Date.now() };
  }

  getPending() {
    if (this.pending && Date.now() - this.pending.ts < PENDING_TTL) return this.pending;
    this.pending = null;
    return null;
  }

  clearPending() {
    this.pending = null;
  }

  toJSON() {
    return { last: this.last, pending: this.pending };
  }
}
