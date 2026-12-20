// Giochi e intrattenimento con risposta immediata: curiosità, indovinelli, quiz a punti,
// indovina il numero, sasso-carta-forbice, storie, frasi motivazionali, proverbi, complimenti, consigli.

import { FACTS, MOTIVATION, PROVERBS, RIDDLES, QUIZ, STORIES, COMPLIMENTS, TIPS, SONG } from './data/fun-data.js';
import { deaccent, isYes, isNo } from '../brain/text.js';
import { numFrom } from '../brain/numbers.js';

const pickNew = (arr, store, key) => {
  const seen = (store.data.seen = store.data.seen || {});
  const used = seen[key] || [];
  let options = arr.map((_, i) => i).filter((i) => !used.includes(i));
  if (!options.length) { options = arr.map((_, i) => i); seen[key] = []; }
  const i = options[Math.floor(Math.random() * options.length)];
  seen[key] = [...(seen[key] || []), i].slice(-arr.length + 1);
  return { item: arr[i], i };
};

const RPS = { sasso: 'forbice', forbice: 'carta', carta: 'sasso' };

const RULES = [
  { id: 'fact', re: /\b(curiosita|una cosa interessante|qualcosa di interessante|fatto curioso|dimmi qualcosa che non so|stupiscimi)\b/ },
  { id: 'motivation', re: /\b(motivami|frase motivazional\w*|dammi la carica|dammi forza|incoraggiami|ho bisogno di motivazione|frase del giorno)\b/ },
  { id: 'proverb', re: /\b(proverbio|un detto|modo di dire)\b/ },
  { id: 'riddle', re: /\b(indovinell\w*)\b/ },
  { id: 'quiz', re: /\b(quiz|trivia|fammi una domanda|giochiamo a domande|mettimi alla prova|domande di cultura)\b/ },
  { id: 'guess', re: /\b(indovina (?:il|un) numero|pensa a un numero|giochiamo a indovinare)\b/ },
  { id: 'rps', re: /\b(sasso carta forbic\w*|carta forbic\w* sasso|morra cinese)\b/ },
  { id: 'story', re: /\b(raccontami una storia|una storia|una favola|raccontami una favola|storiella)\b/ },
  { id: 'compliment', re: /\b(fammi un complimento|dimmi qualcosa di carino|tirami su|dimmi qualcosa di bello)\b/ },
  { id: 'tip', re: /^(?:dammi |mi dai |dimmi )?un consiglio$|\bconsiglio del giorno\b|\bsuggerimento utile\b/ },
  { id: 'song', re: /\b(cantami|canta una canzone|cantami qualcosa|sai cantare|fammi una canzone)\b/ },
  { id: 'animal', re: /\bfa(?:i|mmi)? (?:il )?verso (?:del|della|dello) (\w+)/ },
  { id: 'games', re: /\b(giochiamo|facciamo un gioco|a cosa giochiamo|mi annoio|che giochi conosci)\b/ },
];

const SOUNDS = { gatto: 'Miaooo!', cane: 'Bau bau!', mucca: 'Muuu!', gallo: 'Chicchirichì!', pecora: 'Beeee!', leone: 'Roaaar!', lupo: 'Auuuuu!', anatra: 'Qua qua!', asino: 'Ih-oh!', maiale: 'Oink oink!', cavallo: 'Hiiiii!', gufo: 'Uh uh!' };

const STOP_GAME = /\b(basta|stop|fine|smetto|smettiamo|finito|finiamo|esco|non gioco piu|abbandono|mi ritiro)\b/;
const WITTY = ['Risposta creativa, devo ammetterlo. Ma non è quella giusta.', 'Interessante! Quasi poetico. Però no.', 'Mi piace come ragiona, ma la soluzione è un\'altra.', 'Ah, ci ha provato! Non è quella.'];

function lev(a, b) {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}
/** La risposta contiene una delle soluzioni, anche con un piccolo errore ("ombre", "pettini", "orologgio"). */
function matches(text, answers) {
  const words = deaccent(text).split(/\s+/);
  return answers.some((a) => words.some((w) => w === a || (a.length >= 4 && (w.startsWith(a.slice(0, -1)) || lev(w, a) <= 1))));
}
function hintOf(R) {
  const word = deaccent(R.say.replace(/^(?:il|lo|la|l'|un|una|uno)\s*/i, '').replace(/[!.]/g, '').toLowerCase()).trim();
  return `Indizio: inizia con la lettera ${word[0].toUpperCase()} ed è una parola di ${word.length} lettere.`;
}

export default {
  id: 'fun',
  softPending: true, // durante i giochi si può sempre cambiare argomento

  match(u) {
    const t = u.text;
    for (const r of RULES) {
      const m = t.match(r.re);
      if (m) return { score: 0.9, intent: r.id, slots: { arg: m[1] || '' } };
    }
    return null;
  },

  followUp(u, last) {
    const t = u.text;
    if (u.words.length > 4) return null;
    if (/^(?:un'?altr[ao]|ancora|un altro|altra|dimmene un'altra|di nuovo|ancora una)$/.test(t) && ['fact', 'motivation', 'proverb', 'riddle', 'story', 'compliment', 'tip'].includes(last.intent)) {
      return { intent: last.intent, slots: {} };
    }
    return null;
  },

  async run(m, u, api) {
    const s = api.store;
    const p = api.persona;
    const last = (id) => ({ intent: id, slots: {} });
    switch (m.intent) {
      case 'fact': return { say: 'Lo sapeva? ' + pickNew(FACTS, s, 'fact').item, last: last('fact'), expect: true };
      case 'motivation': return { say: pickNew(MOTIVATION, s, 'motivation').item, last: last('motivation') };
      case 'proverb': return { say: 'Come si dice: ' + pickNew(PROVERBS, s, 'proverb').item, last: last('proverb') };
      case 'story': return { say: pickNew(STORIES, s, 'story').item, last: last('story') };
      case 'compliment': return { say: pickNew(COMPLIMENTS, s, 'compliment').item, last: last('compliment') };
      case 'tip': return { say: 'Ecco un consiglio: ' + pickNew(TIPS, s, 'tip').item, last: last('tip') };
      case 'song': return { say: SONG };
      case 'animal': {
        const a = deaccent(m.slots.arg || '').replace(/^(?:del|della)\s+/, '');
        return { say: SOUNDS[a] ? `${SOUNDS[a]} Come le è sembrato, {h}?` : 'Questo verso non lo so fare, {h}, ma sono bravissimo col gatto: miaooo!' };
      }
      case 'games':
        return { say: 'Possiamo fare un quiz, un indovinello, indovina il numero oppure sasso carta forbice. Cosa preferisce?', expect: true };
      case 'riddle': {
        const { item, i } = pickNew(RIDDLES, s, 'riddle');
        return { say: item.q, expect: true, pending: { kind: 'riddle', data: { i, tries: 0 } }, last: last('riddle') };
      }
      case 'quiz': {
        const { i } = pickNew(QUIZ, s, 'quiz');
        return askQuiz(i, 0, 0);
      }
      case 'guess': {
        const n = 1 + Math.floor(Math.random() * 100);
        return { say: 'Ho pensato a un numero da 1 a 100. Provi a indovinarlo!', expect: true, pending: { kind: 'guess', data: { n, tries: 0 } } };
      }
      case 'rps':
        return { say: 'Pronto? Dica sasso, carta o forbice!', expect: true, pending: { kind: 'rps', data: { score: [0, 0] } } };
    }
    return { say: p.line('notUnderstood') };
  },

  async resume(u, pnd, api) {
    const t = u.text;
    const d = pnd.data || {};
    if (pnd.kind === 'riddle') {
      const R = RIDDLES[d.i];
      if (STOP_GAME.test(t)) return { say: `Va bene. La soluzione era: ${R.say}`, expect: true };
      if (/\b(ripeti|non ho capito|come|rileggi|ridimmi)\b/.test(t) && u.words.length <= 4) return { say: R.q, expect: true, pending: pnd };
      if (/\b(indizio|aiutino|aiuto|suggerimento|dammi una mano)\b/.test(t)) return { say: hintOf(R), expect: true, pending: { kind: 'riddle', data: { ...d, hint: true } } };
      if (/\b(mi arrendo|non lo so|dimmelo|soluzione|qual e la risposta|boh|non so|non ci arrivo)\b/.test(t)) return { say: `Era: ${R.say} Vuole un altro indovinello?`, expect: true, pending: { kind: 'again', data: { what: 'riddle' } } };
      if (matches(t, R.a)) return { say: `${api.persona.pick(['Esatto!', 'Bravissimo!', 'Giusto!', 'Indovinato!'])} ${R.say} Un altro?`, expect: true, pending: { kind: 'again', data: { what: 'riddle' } } };
      if (d.tries >= 2) return { say: `${api.persona.pick(WITTY)} Era: ${R.say} Ne vuole un altro?`, expect: true, pending: { kind: 'again', data: { what: 'riddle' } } };
      const extra = d.hint ? ' Ci riprovi!' : ' Vuole un indizio? Basta chiederlo.';
      return { say: api.persona.pick(WITTY) + extra, expect: true, pending: { kind: 'riddle', data: { ...d, tries: d.tries + 1 } } };
    }
    if (pnd.kind === 'again') {
      if (isYes(t) || /\b(altro|altra|ancora|vai)\b/.test(t)) return this.run({ intent: d.what, slots: {} }, u, api);
      if (isNo(t) || /\bbasta\b/.test(t)) return { say: 'Come vuole. È stato divertente!' };
      return null;
    }
    if (pnd.kind === 'quiz') {
      const Q = QUIZ[d.i];
      if (/\b(ripeti|rileggi|non ho capito)\b/.test(t) && u.words.length <= 4) return { ...askQuiz(d.i, d.score, d.n) };
      if (STOP_GAME.test(t)) {
        if (!d.n) return { say: 'Quiz interrotto. Quando vuole riprendiamo!', expect: true };
        return { say: `Fine del quiz! Ha totalizzato ${d.score} su ${d.n}. ${d.score >= d.n / 2 ? 'Ottimo risultato!' : 'Andrà meglio la prossima volta.'}`, expect: true };
      }
      const idx = Q.o.findIndex((o) => t.includes(deaccent(o.toLowerCase())));
      const ord = { prima: 0, primo: 0, uno: 0, a: 0, seconda: 1, secondo: 1, due: 1, b: 1, terza: 2, terzo: 2, tre: 2, c: 2 };
      let choice = idx;
      if (choice < 0) for (const w of u.words) if (w in ord) choice = ord[w];
      if (choice < 0) return { say: `Le opzioni erano: ${Q.o.join(', ')}. Quale sceglie?`, expect: true, pending: pnd };
      const right = choice === Q.a;
      const score = d.score + (right ? 1 : 0);
      const n = d.n + 1;
      const feedback = right ? 'Giusto!' : `No, la risposta giusta era ${Q.o[Q.a]}.`;
      if (n >= 5) return { say: `${feedback} Quiz finito: ${score} su ${n}. ${score >= 4 ? 'Complimenti, un vero campione!' : score >= 2 ? 'Niente male!' : 'Ci rifaremo!'}` };
      const next = pickNew(QUIZ, api.store, 'quiz').i;
      const q = askQuiz(next, score, n);
      return { ...q, say: `${feedback} Punteggio: ${score}. Prossima domanda. ${q.say}` };
    }
    if (pnd.kind === 'guess') {
      if (/\b(mi arrendo|dimmelo)\b/.test(t) || STOP_GAME.test(t)) return { say: `Era ${d.n}! Alla prossima.`, expect: true };
      const g = numFrom(t.match(/\d+/) ? t.match(/\d+/)[0] : t.split(' ').find((w) => numFrom(w) != null));
      if (g == null) return { say: 'Mi dica un numero da 1 a 100.', expect: true, pending: pnd };
      const tries = d.tries + 1;
      if (g === d.n) return { say: `Esatto, era ${d.n}! Indovinato in ${tries} ${tries === 1 ? 'tentativo' : 'tentativi'}. ${tries <= 5 ? 'Impressionante!' : 'Bravo!'}` };
      return { say: g < d.n ? 'Più alto!' : 'Più basso!', expect: true, pending: { kind: 'guess', data: { n: d.n, tries } } };
    }
    if (pnd.kind === 'rps') {
      const mine = ['sasso', 'carta', 'forbice'].find((x) => t.includes(x) || (x === 'forbice' && t.includes('forbici')));
      if (STOP_GAME.test(t) || isNo(t)) return { say: `Finale: lei ${d.score[0]}, io ${d.score[1]}. ${d.score[0] > d.score[1] ? 'Ha vinto lei, complimenti!' : d.score[0] < d.score[1] ? 'Ho vinto io, ma è stata dura!' : 'Pareggio, bella partita!'}`, expect: true };
      if (!mine) {
        if (isYes(t) || /\b(ancora|vai|altra|rigiochiamo)\b/.test(t)) return { say: 'Vai! Sasso, carta o forbice?', expect: true, pending: pnd };
        return { say: 'Non ho capito la mossa. Dica sasso, carta o forbice, oppure "smettiamo".', expect: true, pending: pnd };
      }
      const klark = ['sasso', 'carta', 'forbice'][Math.floor(Math.random() * 3)];
      const score = [...d.score];
      let res;
      if (mine === klark) res = 'Pareggio!';
      else if (RPS[mine] === klark) { res = 'Ha vinto lei!'; score[0]++; }
      else { res = 'Ho vinto io!'; score[1]++; }
      return { say: `Io ho fatto ${klark}. ${res} Siamo ${score[0]} a ${score[1]}. Ancora?`, expect: true, pending: { kind: 'rps', data: { score } } };
    }
    return null;
  },
};

function askQuiz(i, score, n) {
  const Q = QUIZ[i];
  return { say: `${Q.q} ${Q.o.slice(0, -1).join(', ')} oppure ${Q.o[Q.o.length - 1]}?`, expect: true, pending: { kind: 'quiz', data: { i, score, n } } };
}
