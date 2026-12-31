// Il "cervello": capisce cosa vuole l'utente e sceglie l'abilità giusta.
// Nessuna IA esterna: regole, contesto della conversazione e ricerche in rete.

import { makeUtterance, isCancel, FOLLOW_MARKER } from './text.js';
import { Context } from './context.js';
import { aiReady } from './ai.js';
import { understand } from './understand.js';
import { recall, teach, correctionOf, lessonOf, previousUserText } from './learn.js';
import { freeTalk } from '../skills/mind.js';
import { agentHandle } from './agent.js';
import { geminiError } from './cloud.js';

// Con Gemini collegato, queste abilità rispondono subito con le regole (istantanee, anche offline)
// quando sono sicure; tutto il resto lo ragiona Gemini.
const CREATIVE = /\b(script|codice|programm\w*|html|css|javascript|python|kotlin|java|sql|funzione|pagina (?:web|html)|sito web|formula|query|algoritmo|poesia|filastrocca|canzone|racconto|storia su|riassunto|tema su)\b/;
const INSTANT = { phone: 0.8, channels: 0.8, apps: 0.8, system: 0.8, settings: 0.8, timeinfo: 0.85, math: 0.85, convert: 0.85, lists: 0.8, memory: 0.8, routines: 0.8, fun: 0.8, random: 0.8, weather: 0.85, smalltalk: 0.9 };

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
  /** Quanto è sicura la regola migliore per questa frase (0-1), senza eseguirla. */
  bestScore(u) {
    const api = this.api();
    let best = 0;
    for (const sk of this.skills) {
      const m = sk.match ? sk.match(u, api) : null;
      if (m && m.score > best) best = m.score;
    }
    return best;
  }

  async handle(raw, alts = []) {
    // Memoria condivisa tra app e pannello fluttuante: riparto sempre dai dati più recenti
    this.store.reload();
    this.ctx = new Context(this.store.data.ctx);
    // Il riconoscimento vocale a volte capisce male: se la frase principale non dice nulla di chiaro
    // e un'alternativa sì, uso l'alternativa (es. "metti la sveglia" capito come "metti la sveglio").
    if (alts && alts.length && !this.ctx.getPending()) {
      const main = makeUtterance(raw);
      if (this.bestScore(main) < 0.6 && !recall(this.store, raw)) {
        for (const a of alts) {
          if (this.bestScore(makeUtterance(a)) >= 0.85) { raw = a; break; }
        }
      }
    }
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
        // lo salvo per la DIAGNOSTICA, così si capisce cosa è successo
        try { localStorage.setItem('klark_last_error', new Date().toLocaleString('it-IT') + ' · «' + u.raw + '» · ' + String((e && e.stack) || e).slice(0, 400)); } catch (x) { /* niente */ }
        reply = null;
        // una regola è andata in errore: ci pensa Gemini
        try { reply = await this.agent(u, this.api()); } catch (x) { reply = null; }
        if (!reply) reply = { say: this.persona.line('error') };
      }
    }
    if (!reply || !reply.say) reply = { say: this.persona.line('notUnderstood'), expect: true };
    reply.say = this.persona.fill(reply.say);
    if (reply.code) reply.show = { ...(reply.show || {}), code: reply.code };
    const sh = reply.show;
    this.store.addLog('klark', reply.say + (sh && Array.isArray(sh.list) && sh.list.length ? '\n\n' + sh.list.join('\n') : ''), sh && sh.source ? { name: sh.source, url: sh.url || '' } : null, reply.code);
    this.store.data.ctx = this.ctx.toJSON();
    this.store.save();
    return reply;
  }

  /** Gemini come cervello principale (null se non collegato o non risponde). */
  async agent(u, api) {
    if (!(this.store.settings.geminiKey || '').trim() || (api.platform.online && !api.platform.online())) return null;
    const r = await agentHandle(api, u.raw, async (cmd) => {
      const um = makeUtterance(cmd);
      if (!um.text) return null;
      try { return await this.core(um, api, false); } catch (e) { return { say: 'Il comando non è riuscito: ' + String(e && e.message || e).slice(0, 80) }; }
    });
    if (r && !r.pending && !r.last) this.ctx.setLast('agent', 'chat', {});
    // Gemini non ha risposto: salvo il motivo, lo mostro nelle impostazioni
    try {
      if (!r) localStorage.setItem('klark_gemini_error', new Date().toLocaleString('it-IT') + ' · ' + (geminiError() || 'nessuna risposta'));
      else localStorage.removeItem('klark_gemini_error');
    } catch (e) { /* niente */ }
    return r;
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
      // giochi e domande "morbide": si escono con una frase naturale o cambiando argomento
      if (pending.soft) {
        if (/\b(smettiamo|smetti(?:amola)?|smettila|basta (?:giocare|cosi|con)|non (?:voglio|mi va) piu|non gioco piu|finiamo|finiamola|abbandon\w*|cambiamo argomento|parliamo d'altro|lasciamo perdere|basta gioco|stop gioco|non mi va)\b/.test(u.text)) {
          this.ctx.clearPending();
          return { say: this.persona.pick(['Va bene, smettiamo. Di cosa parliamo?', 'D\'accordo, chiudiamo qui il gioco. Cosa facciamo adesso?']), expect: true };
        }
        const CHATTY = new Set(['smalltalk', 'conversation', 'mind', 'knowledge', 'greet', 'random']);
        const other = this.skills.find((sk) => sk.id !== pending.skill && !CHATTY.has(sk.id) && sk.match && (sk.match(u, api) || { score: 0 }).score >= 0.9);
        if (other) this.ctx.clearPending(); // ha chiesto altro: lascio il gioco e rispondo a quello
      }
      const sk = this.ctx.getPending() ? this.byId(pending.skill) : null;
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
    const geminiOn = allowAI && (this.store.settings.geminiKey || '').trim();
    if (last && !strongOther && (followish || !best || best.m.score < 0.6) && (!geminiOn || INSTANT[last.skill] !== undefined)) {
      const sk = this.byId(last.skill);
      const f = sk && sk.followUp ? sk.followUp(u, last, api) : null;
      if (f) return this.apply(sk, await sk.run(f, u, api));
    }

    // 3b) Cervello principale Gemini: ragiona, cerca su Google e usa le abilità di Klark come strumenti
    if (allowAI) {
      // richieste creative o di codice ("scrivimi uno script", "fammi una poesia") vanno sempre a Gemini,
      // anche se una regola crede di riconoscerle (es. "scrivi" come messaggio)
      const creative = CREATIVE.test(u.text) && !/\b(a|al|alla|allo|ai)\s+(?:mamma|papa|papà)\b/.test(u.text) && !/\b(?:messaggio|whatsapp|sms)\b/.test(u.text);
      const instant = !creative && best && INSTANT[best.sk.id] !== undefined && best.m.score >= INSTANT[best.sk.id];
      if (!instant) {
        const r = await this.agent(u, api);
        if (r) return r;
      } else {
        // comando istantaneo con le regole; se non sa rispondere, passa a Gemini
        const r = await best.sk.run(best.m, u, api);
        if (r && r.say) return this.apply(best.sk, r);
        const g = await this.agent(u, api);
        if (g) return g;
      }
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
    if (r.pending) this.ctx.setPending({ skill: sk.id, soft: !!sk.softPending, ...r.pending });
    return r;
  }
}
