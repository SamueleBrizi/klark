// Apprendimento di Klark: si ricorda come parli tu.
//  - "No, intendevo X"         → la frase di prima d'ora in poi significa X
//  - "Quando dico X intendo Y" → insegnamento diretto
//  - Frasi capite grazie all'IA → salvate, la prossima volta le capisce subito anche senza IA
// Tutto resta salvato sul telefono e cresce a ogni conversazione.

import { norm, stems } from './text.js';

const MAX = 400;

function key(t) {
  return norm(t).replace(/^(?:klark|clark)\s+/, '').replace(/[?!.,]/g, '').replace(/\s+/g, ' ').trim();
}

function similarity(a, b) {
  const A = new Set(stems(a));
  const B = new Set(stems(b));
  if (!A.size || !B.size) return a === b ? 1 : 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / Math.max(A.size, B.size);
}

export function learnedList(store) {
  return (store.data.learned = store.data.learned || []);
}

/** Cerca una frase imparata uguale o molto simile; restituisce il comando da eseguire o null. */
export function recall(store, text) {
  const k = key(text);
  if (!k) return null;
  const list = learnedList(store);
  let best = null;
  let bestScore = 0;
  for (const e of list) {
    if (e.p === k) return e;
    const s = similarity(e.p, k);
    if (s > bestScore) { bestScore = s; best = e; }
  }
  // simile ma non identica: solo se quasi uguale e di lunghezza simile
  if (best && bestScore >= 0.85 && Math.abs(best.p.length - k.length) <= 12) return best;
  return null;
}

/** Impara che la frase `phrase` significa il comando `canonical`. */
export function teach(store, phrase, canonical, how = 'correzione') {
  const p = key(phrase);
  const c = String(canonical).trim();
  if (!p || !c || p === key(c)) return false;
  const list = learnedList(store);
  const i = list.findIndex((e) => e.p === p);
  const entry = { p, c, how, n: i >= 0 ? list[i].n + 1 : 1, ts: Date.now() };
  if (i >= 0) list.splice(i, 1);
  list.unshift(entry);
  if (list.length > MAX) list.length = MAX;
  store.save();
  return true;
}

export function forgetLearned(store) {
  store.data.learned = [];
  store.save();
}

/** L'ultima cosa detta dall'utente prima della frase corrente. */
export function previousUserText(store) {
  const log = store.data.log;
  let seen = 0;
  for (let i = log.length - 1; i >= 0; i--) {
    if (log[i].role === 'user') {
      seen++;
      if (seen === 2) return log[i].text;
    }
  }
  return null;
}

/** "no, intendevo dire X" / "volevo dire X" / "ho detto X" → X */
export function correctionOf(text) {
  const m = norm(text).match(/^(?:no[,]?\s+|ma\s+no[,]?\s+|sbagliato[,]?\s+|non hai capito[,]?\s+)?(?:intendevo(?: dire)?|volevo dire|volevo che|intendo|ti ho detto(?: di)?|ho detto(?: di)?|ti avevo chiesto di|devi|dovevi)\s+(.+)$/);
  if (!m) return null;
  const c = m[1].trim();
  return c.split(' ').length >= 1 ? c : null;
}

/** "quando dico X intendo Y" / "X significa Y" / "impara che X vuol dire Y" */
export function lessonOf(text) {
  const t = norm(text);
  let m = t.match(/^(?:impara che\s+|ricorda che\s+)?(?:quando (?:ti )?dico|se (?:ti )?dico)\s+(.+?)\s+(?:intendo|vuol dire|significa|devi|voglio dire|e come dire)\s+(.+)$/);
  if (!m) m = t.match(/^(?:impara che\s+)(.+?)\s+(?:significa|vuol dire|e uguale a|e come)\s+(.+)$/);
  return m ? { phrase: m[1].replace(/^["«]|["»]$/g, ''), canonical: m[2] } : null;
}
