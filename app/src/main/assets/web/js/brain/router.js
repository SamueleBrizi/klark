// Il "cervello": capisce cosa vuole l'utente e sceglie l'abilità giusta.
// Nessuna IA esterna: regole, contesto della conversazione e ricerche in rete.

import { makeUtterance, isCancel, FOLLOW_MARKER } from './text.js';
import { Context } from './context.js';
import { aiReady } from './ai.js';
import { understand } from './understand.js';
import { recall, teach, correctionOf, lessonOf, previousUserText } from './learn.js';
import { freeTalk } from '../skills/mind.js';

const TOPICS = {
  weather: 'meteo', volume: 'volume', torch: 'torcia', contact: 'chiamate e messaggi', calc: 'calcoli',
  news: 'notizie', ask: 'quella ricerca', joke: 'barzellette',
};

const QUESTION_START = /^(chi|cosa|che cos|cos'|cose |qual|quale|quali|quando|dove|perche|come mai|come si|come funziona|come faccio|come posso|quanto|quanti|quante|quanta|in che|di che|che significa|cosa significa|parlami|dimmi|raccontami|spiegami|sai|cerca|cercami|trova|esiste|e vero|ricetta|consigli|consigliami|che differenza)/;

/** È una domanda vera (da cercare in rete) e non un comando che non ho capito? */
function looksLikeQuestion(u) {
  if (QUESTION_START.test(u.text)) return true;
  return /\?\s*$/.test(u.raw) && u.words.length >= 3;
}

export class Brain {
  constructor({ skills, store, platform, persona }) {
    this.skills = skills;
    this.store = store;
    this.platform = platform;
    this.persona = persona;
    this.ctx = new Context(store.data.ctx);
  }

  byId(id) {
    return this.skills.find((s) => s.id === id);
  }

  api() {
    const platform = this.platform;
    return {
      store: this.store,
      platform,
      persona: this.persona,
      ctx: this.ctx,
      brain: this,
      online: () => platform.online(),
      async http(url) {
        return platform.http(url);
      },
      async json(url) {
        const r = await platform.http(url);
        if (!r || !r.ok) throw new Error('http ' + (r ? r.status : 0));
        return JSON.parse(r.body);
      },
      async text(url) {
        const r = await platform.http(url);
        if (!r || !r.ok) throw new Error('http ' + (r ? r.status : 0));
        return r.body;
      },
    };
  }

  /** Elabora una frase e restituisce { say, end?, expect?, leaves?, after?, show? } */
  async handle(raw) {
    // Memoria condivisa tra app e pannello fluttuante: riparto sempre dai dati più recenti
    this.store.reload();
    this.ctx = new Context(this.store.data.ctx);
    const u = makeUtterance(raw);
    this.store.addLog('user', u.raw);
    let reply;
    if (!u.text) {
      reply = { say: this.persona.line('wake'), expect: true };
    } else {
      try {
        reply = await this.route(u);
      } catch (e) {
        console.error(e);
        reply = { say: this.persona.line('error') };
      }
    }
    if (!reply || !reply.say) reply = { say: this.persona.line('notUnderstood'), expect: true };
    reply.say = this.persona.fill(reply.say);
    const sh = reply.show;
    this.store.addLog('klark', reply.say, sh && sh.source ? { name: sh.source, url: sh.url || '' } : null);
    this.store.data.ctx = this.ctx.toJSON();
    this.store.save();
    return reply;
  }

  async route(u) {
    const api = this.api();

    // A) Insegnamento diretto: "quando dico X intendo Y"
    const lesson = lessonOf(u.raw);
    if (lesson) {
      teach(this.store, lesson.phrase, lesson.canonical, 'insegnamento');
      return { say: `Ricevuto, {h}. Quando dirà «${lesson.phrase}» lo intenderò come «${lesson.canonical}».` };
    }

    // B) Correzione: "no, intendevo X" → eseguo X e imparo che la frase di prima voleva dire X
    const corr = correctionOf(u.raw);
    if (corr) {
      const prev = previousUserText(this.store);
      const r = await this.core(makeUtterance(corr), api, false);
      if (r) {
        if (prev && !correctionOf(prev)) teach(this.store, prev, corr, 'correzione');
        return { ...r, say: 'Chiedo scusa, ho capito. Me lo ricorderò. ' + r.say };
      }
    }

    // C) Frasi che ho già imparato da lei
    const known = recall(this.store, u.raw);
    if (known && !this.ctx.getPending()) {
      known.n = (known.n || 0) + 1;
      const r = await this.core(makeUtterance(known.c), api, false);
      if (r) return r;
    }

    const r = await this.core(u, api, true);
    if (r) return r;

    // D) Niente da fare: se è una domanda cerco in rete, altrimenti chiedo di chiarire
    const last = this.ctx.getLast();
    if (looksLikeQuestion(u)) {
      const k = this.byId('knowledge');
      return this.apply(k, await k.run({ intent: 'fallback', slots: { query: u.text } }, u, api));
    }
    const topic = last ? TOPICS[last.intent] : null;
    const hint = ' Se mi dice «intendevo…» imparo cosa voleva dire.';
    if (topic) return { say: `Non ho capito bene, {h}. Parliamo ancora di ${topic}? Me lo dica in un altro modo.` + hint, expect: true };
    return { say: this.persona.line('notUnderstood') + hint, expect: true };
  }

  /** Cuore del ragionamento. allowAI=false quando eseguo un comando già "tradotto". */
  async core(u, api, allowAI) {
    // 1) Klark aveva fatto una domanda? Provo a interpretare la frase come risposta.
    const pending = this.ctx.getPending();
    if (pending) {
      if (isCancel(u.text)) {
        this.ctx.clearPending();
        return { say: this.persona.line('cancel') };
      }
      const sk = this.byId(pending.skill);
      if (sk && sk.resume) {
        const r = await sk.resume(u, pending, api);
        if (r) {
          this.ctx.clearPending();
          return this.apply(sk, r);
        }
      }
      this.ctx.clearPending();
    }

    // 2) Valuto tutte le abilità.
    const cands = [];
    for (const sk of this.skills) {
      const m = sk.match ? sk.match(u, api) : null;
      if (m && m.score > 0) cands.push({ sk, m });
    }
    cands.sort((a, b) => b.m.score - a.m.score);
    const best = cands[0];

    // 3) Frase di seguito ("e a Palermo?", "ferma", "spostala alle 8") -> continua l'argomento precedente.
    const last = this.ctx.getLast();
    const followish = FOLLOW_MARKER.test(u.text) || u.words.length <= 6;
    const strongOther = best && best.m.score >= 0.85 && best.sk.id !== (last && last.skill);
    if (last && !strongOther && (followish || !best || best.m.score < 0.6)) {
      const sk = this.byId(last.skill);
      const f = sk && sk.followUp ? sk.followUp(u, last, api) : null;
      if (f) return this.apply(sk, await sk.run(f, u, api));
    }

    if (best && best.m.score >= 0.6) return this.apply(best.sk, await best.sk.run(best.m, u, api));

    // 4) Nessuna regola sicura. Con il cervello IA capisco cosa intendeva (e lo imparo).
    if (allowAI && aiReady(api) && !(best && best.sk.id === 'knowledge')) {
      const und = await understand(api, u.raw);
      if (und && und.command) {
        const r = await this.core(makeUtterance(und.command), api, false);
        if (r) {
          teach(this.store, u.raw, und.command, 'IA');
          return r;
        }
      }
      if (!best || (und && und.chat)) {
        const r = await freeTalk(u, api);
        if (r) return r;
      }
    }

    if (best && best.m.score >= 0.3) return this.apply(best.sk, await best.sk.run(best.m, u, api));
    return null;
  }

  apply(sk, r) {
    if (!r) return r;
    if (r.last) this.ctx.setLast(sk.id, r.last.intent, r.last.slots, r.last.extra);
    if (r.pending) this.ctx.setPending({ skill: sk.id, ...r.pending });
    return r;
  }
}
