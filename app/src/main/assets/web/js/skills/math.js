// Calcolatrice vocale: "quanto fa 25 per 4", "il 20% di 150", "radice quadrata di 81", poi "e diviso 5".

import { digitize, formatNumber } from '../brain/numbers.js';
import { stripMarker } from '../brain/text.js';

/** Converte l'italiano parlato in un'espressione: "25 per 4" -> "25*4" */
export function toExpr(text) {
  let s = ' ' + text + ' ';
  s = s.replace(/\b(quanto fa|quanto fanno|quanto e|quanto vale|calcola(?:mi)?|il risultato di|risultato di)\b/g, ' ');
  s = digitize(s, { safe: false });
  s = s.replace(/(\d),(\d)/g, '$1.$2');
  s = s.replace(/(\d+(?:\.\d+)?)\s*(?:%|per ?cento)\s*(?:di|del|della|dei|delle|su)\s*(\d+(?:\.\d+)?)/g, '($1/100*$2)');
  s = s.replace(/radice\s+cubica\s+(?:di\s+)?(\d+(?:\.\d+)?)/g, 'cbrt($1)');
  s = s.replace(/radice(?:\s+quadrata)?\s+(?:di\s+)?(\d+(?:\.\d+)?)/g, 'sqrt($1)');
  s = s.replace(/\bal quadrato\b/g, '^2').replace(/\bal cubo\b/g, '^3');
  s = s.replace(/\belevato\s+(?:alla\s+|a\s+)?(?:potenza\s+)?(?:di\s+)?(\d+)/g, '^$1').replace(/\balla\s+(\d+)\b/g, '^$1');
  s = s.replace(/\b(diviso(?:\s+per)?|fratto)\b/g, '/');
  s = s.replace(/\bpiu\b/g, '+').replace(/\bmeno\b/g, '-');
  s = s.replace(/\b(moltiplicato(?:\s+per)?|per|volte)\b/g, '*').replace(/(\d)\s*x\s*(\d)/g, '$1*$2');
  s = s.replace(/[^0-9.+\-*/^()a-z ]/g, ' ').replace(/\b(?!sqrt|cbrt)[a-z]+\b/g, ' ');
  return s.replace(/\s+/g, '').trim();
}

/** Valuta in sicurezza (niente eval): + - * / ^ parentesi, sqrt, cbrt, meno unario. */
export function evaluate(expr) {
  const tokens = expr.match(/\d+(?:\.\d+)?|sqrt|cbrt|[+\-*/^()]/g);
  if (!tokens || tokens.join('') !== expr) return null;
  let i = 0;
  const peek = () => tokens[i];
  const next = () => tokens[i++];
  function primary() {
    const t = next();
    if (t === undefined) throw new Error('fine');
    if (t === '(') { const v = add(); if (next() !== ')') throw new Error(')'); return v; }
    if (t === '-') return -power();
    if (t === '+') return power();
    if (t === 'sqrt' || t === 'cbrt') { const v = primary(); return t === 'sqrt' ? Math.sqrt(v) : Math.cbrt(v); }
    const n = parseFloat(t);
    if (isNaN(n)) throw new Error('num');
    return n;
  }
  function power() { const b = primary(); if (peek() === '^') { next(); return Math.pow(b, power()); } return b; }
  function mul() { let v = power(); while (peek() === '*' || peek() === '/') { const op = next(); const r = power(); v = op === '*' ? v * r : v / r; } return v; }
  function add() { let v = mul(); while (peek() === '+' || peek() === '-') { const op = next(); const r = mul(); v = op === '+' ? v + r : v - r; } return v; }
  try {
    const v = add();
    if (i !== tokens.length || !isFinite(v)) return null;
    return v;
  } catch (e) {
    return null;
  }
}

const hasOp = (e) => /[+\-*/^]|sqrt|cbrt/.test(e) && /\d/.test(e);

export default {
  id: 'math',

  match(u) {
    const t = u.text;
    if (!/\d|\b(uno|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|cento|mille|venti|trenta)\b/.test(t)) return null;
    const cue = /\b(quanto fa|quanto fanno|quanto e|calcola|radice|per ?cento|al quadrato|al cubo|elevato|diviso|moltiplicato|piu|meno)\b|%|\d\s*[+\-*/x^]\s*\d/.test(t);
    if (!cue) return null;
    const expr = toExpr(t);
    if (!hasOp(expr) || evaluate(expr) == null) return null;
    return { score: 0.9, intent: 'calc', slots: { expr } };
  },

  followUp(u, last) {
    if (last.intent !== 'calc') return null;
    const t = stripMarker(u.text);
    if (!/^(per|diviso|piu|meno|x|moltiplicato|fratto|elevato|al quadrato|al cubo)\b/.test(t)) return null;
    const expr = toExpr(`${last.slots.result} ${t}`);
    if (!hasOp(expr) || evaluate(expr) == null) return null;
    return { intent: 'calc', slots: { expr } };
  },

  async run(m) {
    const v = evaluate(m.slots.expr);
    if (v == null) return { say: 'Non riesco a fare questo calcolo, {h}.' };
    const rounded = Math.round(v * 1e6) / 1e6;
    return {
      say: `Fa ${formatNumber(rounded)}.`,
      show: { type: 'calc', expr: m.slots.expr },
      last: { intent: 'calc', slots: { result: String(rounded) } },
    };
  },
};
