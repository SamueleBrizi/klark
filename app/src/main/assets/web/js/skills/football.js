// Calcio: partite di oggi/stasera/domani, risultati (anche in diretta), prossima partita di una squadra, classifica.
// Dati gratuiti dal servizio pubblico di ESPN: Klark legge le squadre e gli orari e li dice a voce.

import { stripMarker, FOLLOW_MARKER } from '../brain/text.js';
import { askAI, aiReady } from '../brain/ai.js';
import { cloudAsk, cloudConfigured } from '../brain/cloud.js';

const BASE = 'https://site.api.espn.com/apis';

const LEAGUES = [
  { re: /\bserie a\b|\bcampionato\b/, id: 'ita.1', name: 'Serie A' },
  { re: /\bserie b\b/, id: 'ita.2', name: 'Serie B' },
  { re: /\bchampions\b/, id: 'uefa.champions', name: 'Champions League' },
  { re: /\beuropa league\b|\beuropa\b/, id: 'uefa.europa', name: 'Europa League' },
  { re: /\bconference\b/, id: 'uefa.europa.conf', name: 'Conference League' },
  { re: /\bcoppa italia\b/, id: 'ita.coppa_italia', name: 'Coppa Italia' },
  { re: /\bpremier\b|\binghilterra\b|\binglese\b/, id: 'eng.1', name: 'Premier League' },
  { re: /\bliga\b|\bspagna\b|\bspagnolo\b/, id: 'esp.1', name: 'Liga' },
  { re: /\bbundesliga\b|\bgermania\b|\btedesco\b/, id: 'ger.1', name: 'Bundesliga' },
  { re: /\bligue 1\b|\bligue\b|\bfrancia\b|\bfrancese\b/, id: 'fra.1', name: 'Ligue 1' },
];
const DEFAULT_LEAGUE = LEAGUES[0];
const TEAM_LEAGUES = ['ita.1', 'uefa.champions', 'uefa.europa', 'uefa.europa.conf', 'ita.coppa_italia'];

// alias detto in italiano -> come compare nei dati
const TEAMS = {
  juve: 'juventus', juventus: 'juventus', inter: 'inter', internazionale: 'inter', milan: 'milan', roma: 'roma', lazio: 'lazio',
  napoli: 'napoli', atalanta: 'atalanta', fiorentina: 'fiorentina', viola: 'fiorentina', torino: 'torino', toro: 'torino',
  bologna: 'bologna', genoa: 'genoa', verona: 'verona', udinese: 'udinese', cagliari: 'cagliari', lecce: 'lecce', parma: 'parma',
  como: 'como', sassuolo: 'sassuolo', pisa: 'pisa', cremonese: 'cremonese', empoli: 'empoli', monza: 'monza', venezia: 'venezia',
  sampdoria: 'sampdoria', samp: 'sampdoria', palermo: 'palermo', bari: 'bari', 'real madrid': 'real madrid', real: 'real madrid',
  barcellona: 'barcelona', barca: 'barcelona', bayern: 'bayern', psg: 'paris', liverpool: 'liverpool', arsenal: 'arsenal',
  chelsea: 'chelsea', 'manchester city': 'manchester city', city: 'manchester city', 'manchester united': 'manchester united',
  united: 'manchester united', atletico: 'atletico', tottenham: 'tottenham', dortmund: 'dortmund',
};
const TEAM_KEYS = Object.keys(TEAMS).sort((a, b) => b.length - a.length);

const RENAME = {
  Internazionale: 'Inter', 'AC Milan': 'Milan', 'AS Roma': 'Roma', 'Hellas Verona': 'Verona', Barcelona: 'Barcellona',
  'Bayern Munich': 'Bayern Monaco', 'Paris Saint-Germain': 'PSG', 'Atlético Madrid': 'Atletico Madrid', 'Atletico Madrid': 'Atletico Madrid',
};
export function itName(n) {
  if (!n) return '?';
  if (RENAME[n]) return RENAME[n];
  return n.replace(/^(?:AS|AC|SS|SSC|US|ACF|FC|UC|AFC|SSD)\s+/, '').replace(/\s+(?:FC|Calcio|CFC|BC)$/, '').trim();
}

const SOCCER_CTX = /\b(partit[ae]|gioca|giocano|giochera|risultat[oi]|classifica|ha fatto|e finita|finita|sta andando|segnato|ha vinto|ha perso|pareggiato|prossima|calcio|in campo|contro chi|chi affronta|posizione|punti|giornata)\b/;

function findTeam(t) {
  for (const k of TEAM_KEYS) if (new RegExp('\\b' + k + '\\b').test(t)) return { key: k, match: TEAMS[k] };
  return null;
}
function findLeague(t) {
  return LEAGUES.find((l) => l.re.test(t)) || null;
}

function ymd(d) {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}
function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}
function hhmm(d) {
  return d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }).replace(/^0/, '').replace(/:00$/, '');
}
function dayWord(d, now = new Date()) {
  if (sameDay(d, now)) return 'oggi';
  if (sameDay(d, addDays(now, 1))) return 'domani';
  if (sameDay(d, addDays(now, -1))) return 'ieri';
  return d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
}

export function parseEvents(json, leagueName) {
  return ((json && json.events) || []).map((e) => {
    const c = (e.competitions && e.competitions[0]) || {};
    const comp = c.competitors || [];
    const home = comp.find((x) => x.homeAway === 'home') || comp[0] || {};
    const away = comp.find((x) => x.homeAway === 'away') || comp[1] || {};
    const status = c.status || e.status || {};
    const type = status.type || {};
    const tn = (x) => (x.team && (x.team.displayName || x.team.shortDisplayName || x.team.name)) || '';
    return {
      date: new Date(e.date),
      home: itName(tn(home)),
      away: itName(tn(away)),
      rawHome: tn(home).toLowerCase(),
      rawAway: tn(away).toLowerCase(),
      hs: home.score,
      as: away.score,
      state: type.state || 'pre', // pre | in | post
      completed: !!type.completed,
      clock: status.displayClock || type.shortDetail || '',
      detail: type.shortDetail || type.detail || '',
      league: leagueName,
    };
  });
}

function describe(e, withTime = true) {
  const m = `${e.home}-${e.away}`;
  if (e.state === 'in') {
    const when = /HT|intervallo|half/i.test(e.detail) ? 'intervallo' : e.clock ? `al ${e.clock.replace(/'$/, '')}° minuto` : 'in corso';
    return `${m} ${e.hs} a ${e.as}, ${when}`;
  }
  if (e.state === 'post' || e.completed) return `${m} è finita ${e.hs} a ${e.as}`;
  return withTime ? `alle ${hhmm(e.date)} ${m}` : m;
}

/** "alle 15 Lecce-Parma e Como-Pisa, alle 20:45 Juventus-Roma" */
function speakFixtures(events) {
  const live = events.filter((e) => e.state === 'in');
  const done = events.filter((e) => e.state === 'post' || e.completed);
  const next = events.filter((e) => e.state === 'pre' && !e.completed);
  const parts = [];
  if (next.length) {
    const groups = [];
    for (const e of next) {
      const h = hhmm(e.date);
      const g = groups.find((x) => x.h === h);
      if (g) g.list.push(`${e.home}-${e.away}`);
      else groups.push({ h, list: [`${e.home}-${e.away}`] });
    }
    parts.push(groups.map((g) => `alle ${g.h} ${g.list.join(' e ')}`).join(', '));
  }
  if (live.length) parts.push((parts.length ? 'In corso: ' : 'in corso ') + live.map((e) => describe(e)).join('; '));
  if (done.length) parts.push('Già finite: ' + done.map((e) => `${e.home}-${e.away} ${e.hs} a ${e.as}`).join(', '));
  return parts.join('. ');
}

async function scoreboard(api, leagueId, from, to) {
  const dates = to && ymd(to) !== ymd(from) ? `${ymd(from)}-${ymd(to)}` : ymd(from);
  const j = await api.json(`${BASE}/site/v2/sports/soccer/${leagueId}/scoreboard?dates=${dates}`);
  const lg = LEAGUES.find((l) => l.id === leagueId);
  return parseEvents(j, lg ? lg.name : '');
}

const ORD = ['', 'prima', 'seconda', 'terza', 'quarta', 'quinta', 'sesta', 'settima', 'ottava', 'nona', 'decima', 'undicesima', 'dodicesima', 'tredicesima', 'quattordicesima', 'quindicesima', 'sedicesima', 'diciassettesima', 'diciottesima', 'diciannovesima', 'ventesima'];

export function parseStandings(j) {
  const groups = (j && j.children) || [];
  const entries = (groups[0] && groups[0].standings && groups[0].standings.entries) || (j && j.standings && j.standings.entries) || [];
  const stat = (e, n) => {
    const s = (e.stats || []).find((x) => x.name === n || x.type === n);
    return s ? Number(s.value) : null;
  };
  return entries
    .map((e, i) => ({ team: itName(e.team && (e.team.displayName || e.team.name)), raw: ((e.team && e.team.displayName) || '').toLowerCase(), points: stat(e, 'points'), played: stat(e, 'gamesPlayed'), rank: stat(e, 'rank') || i + 1 }))
    .sort((a, b) => a.rank - b.rank);
}

/** "la Juve", "l'Inter", "il Milan" */
function withArticle(key) {
  const name = key.replace(/\b\w/g, (c) => c.toUpperCase());
  if (/^(milan|bologna|genoa|torino|toro|como|sassuolo|pisa|napoli|parma|lecce|cagliari|monza|venezia|palermo|bari|verona|real madrid|real|barcellona|barca|bayern|psg|liverpool|arsenal|chelsea|manchester city|city|manchester united|united|atletico|tottenham|dortmund)$/.test(key)) return 'il ' + name;
  if (/^[aeiou]/.test(key)) return "l'" + name;
  return 'la ' + name;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Pronostico ragionato: forza in classifica (punti a partita) + fattore campo.
 * Con il cervello IA installato, il modello ragiona sugli stessi dati e lo dice con parole sue.
 */
async function predict(api, s, now) {
  let from = addDays(now, typeof s.day === 'number' ? s.day : 0);
  let ev = await scoreboard(api, s.league, from, from);
  if (s.evening) ev = ev.filter((e) => e.date.getHours() >= 17 || e.state === 'in');
  ev = ev.filter((e) => e.state !== 'post');
  if (s.team) ev = ev.filter((e) => e.rawHome.includes(s.team) || e.rawAway.includes(s.team));
  if (!ev.length) {
    const ahead = (await scoreboard(api, s.league, addDays(from, 1), addDays(from, 8))).filter((e) => e.state === 'pre' && (!s.team || e.rawHome.includes(s.team) || e.rawAway.includes(s.team)));
    if (!ahead.length) return { say: `Non trovo partite da pronosticare in ${s.leagueName}, {h}.` };
    ev = ahead.filter((e) => sameDay(e.date, ahead[0].date));
  }
  let table = [];
  try { table = parseStandings(await api.json(`${BASE}/v2/sports/soccer/${s.league}/standings`)); } catch (e) { table = []; }
  const find = (raw, name) => table.find((x) => x.raw === raw || x.raw.includes(raw) || raw.includes(x.raw) || x.team === name);
  const lines = [];
  const facts = [];
  for (const e of ev.slice(0, 6)) {
    const H = find(e.rawHome, e.home);
    const A = find(e.rawAway, e.away);
    const g = (x) => (x && x.played ? x.played : Math.max(1, table.length ? 15 : 1));
    if (!H || !A || H.points == null || A.points == null) {
      lines.push(`${e.home}-${e.away}: non ho abbastanza dati, la darei aperta`);
      continue;
    }
    const diff = H.points / g(H) - A.points / g(A) + 0.3; // 0,3 punti a partita = fattore campo
    let verdict;
    if (diff > 0.7) verdict = `vedo favorito ${e.home}, che è ${H.rank}° e gioca in casa`;
    else if (diff > 0.3) verdict = `leggero vantaggio ${e.home}, anche per il fattore campo`;
    else if (diff > -0.15) verdict = `partita equilibrata, ci sta anche il pareggio`;
    else if (diff > -0.6) verdict = `leggero vantaggio ${e.away}, nonostante giochi fuori`;
    else verdict = `vedo favorito ${e.away}, che è ${A.rank}° in classifica`;
    lines.push(`${e.home}-${e.away}: ${verdict}`);
    facts.push(`${e.home} (casa) ${H.rank}° con ${H.points} punti contro ${e.away} ${A.rank}° con ${A.points} punti`);
  }
  const extra = `Partite da pronosticare in ${s.leagueName}: ${facts.join('; ')}. Analisi: ${lines.join('; ')}.`;
  const lastP = { intent: 'football', slots: { ...s, kind: 'predict' }, extra };
  if (aiReady(api) && facts.length) {
    const ans = await askAI(api, 'Dammi il tuo pronostico ragionato su queste partite, in breve, considerando anche forma recente e assenze.', extra, { timeoutMs: 10000, sentences: 4, search: true });
    if (ans) return { say: ans, show: SOURCE, last: lastP, expect: true };
  }
  return {
    say: `Ecco come la vedo, {h}. ${lines.join('. ')}. Ovviamente è un pronostico basato su classifica e fattore campo, non una certezza.`,
    show: SOURCE,
    last: lastP,
    expect: true,
  };
}

const SOURCE = { source: 'ESPN · dati partite', url: 'https://www.espn.com/soccer/' };

/** Segno "da classifica" quando non c'è il cervello potente. */
function heuristicSign(H, A) {
  if (!H || !A || H.points == null || A.points == null) return { sign: 'X', why: 'dati insufficienti, partita aperta' };
  const g = (x) => Math.max(1, x.played || 1);
  const diff = H.points / g(H) - A.points / g(A) + 0.3;
  if (diff > 0.7) return { sign: '1', why: `${H.rank}ª contro ${A.rank}ª, e gioca in casa` };
  if (diff > 0.3) return { sign: '1X', why: 'meglio in classifica e c\'è il fattore campo' };
  if (diff > -0.15) return { sign: 'X', why: 'squadre vicine in classifica' };
  if (diff > -0.6) return { sign: 'X2', why: 'ospiti leggermente più forti' };
  return { sign: '2', why: `${A.rank}ª contro ${H.rank}ª in classifica` };
}

/**
 * Schedina per la prossima giornata: tutte le partite in programma nei prossimi giorni.
 * Con il cervello potente (Gemini) ragiona su classifica, forma e notizie aggiornate cercando su Google.
 */
async function schedina(api, s, now) {
  const ev = (await scoreboard(api, s.league, now, addDays(now, 9))).filter((e) => e.state === 'pre');
  if (!ev.length) return { say: `Non trovo partite in programma in ${s.leagueName} nei prossimi giorni, {h}.`, show: SOURCE };
  // la "giornata" = le partite entro 4 giorni dalla prima
  const round = ev.filter((e) => e.date - ev[0].date < 4 * 86400000).slice(0, 12);
  let table = [];
  try { table = parseStandings(await api.json(`${BASE}/v2/sports/soccer/${s.league}/standings`)); } catch (e) { table = []; }
  const find = (raw, name) => table.find((x) => x.raw === raw || x.raw.includes(raw) || raw.includes(x.raw) || x.team === name);
  const rows = round.map((e) => ({ e, H: find(e.rawHome, e.home), A: find(e.rawAway, e.away) }));
  const when = dayWord(round[0].date);
  let picks = null;

  if (cloudConfigured(api.store)) {
    const data = rows.map(({ e, H, A }) => `${e.home}-${e.away} (${dayWord(e.date)} ${hhmm(e.date)})${H && A ? ` · classifica: ${e.home} ${H.rank}ª ${H.points} pt, ${e.away} ${A.rank}ª ${A.points} pt` : ''}`).join('\n');
    const system = 'Sei un esperto di calcio italiano e scommesse sportive. Ragioni su classifica, forma recente, scontri diretti, infortuni e squalifiche, motivazioni. Cerca le notizie aggiornate. Rispondi SOLO con una riga per partita, nel formato esatto: Casa-Trasferta | SEGNO | motivo in massimo 12 parole. SEGNO è uno tra: 1, X, 2, 1X, X2, 12, GOL, NOGOL, OVER 2.5, UNDER 2.5. Nessun altro testo.';
    const r = await cloudAsk(api, { system, messages: [{ role: 'user', text: `Fai la schedina per queste partite di ${s.leagueName}:\n${data}` }], search: true, maxTokens: 900 });
    if (r && r.text) {
      const parsed = r.text.split('\n').map((l) => l.replace(/^[\s*\-•\d.)]+/, '').replace(/\*/g, '').split('|').map((x) => x.trim())).filter((p) => p.length >= 3 && p[1]);
      if (parsed.length >= Math.min(3, rows.length)) picks = parsed.map((p) => ({ match: p[0], sign: p[1].toUpperCase(), why: p[2] }));
    }
  }
  if (!picks) picks = rows.map(({ e, H, A }) => ({ match: `${e.home}-${e.away}`, ...heuristicSign(H, A) }));

  const spoken = picks.slice(0, 5).map((p) => `${p.match.replace('-', ' contro ')}: ${p.sign.replace(/^X$/, 'ics').replace('1X', 'uno ics').replace('X2', 'ics due').replace('OVER 2.5', 'over due e mezzo').replace('UNDER 2.5', 'under due e mezzo')}`).join('; ');
  const more = picks.length > 5 ? ` Le altre ${picks.length - 5} le trova scritte qui sotto, con le motivazioni.` : ' Le motivazioni le trova scritte qui sotto.';
  return {
    say: `Ecco la mia schedina per la giornata di ${s.leagueName} che inizia ${when}. ${spoken}.${more} Resta un pronostico, non una certezza: giochi con la testa.`,
    show: { source: cloudConfigured(api.store) ? 'Klark · Gemini con ricerca Google + ESPN' : 'Klark · classifica ESPN', url: SOURCE.url, list: picks.map((p) => `${p.match} → ${p.sign}${p.why ? ' · ' + p.why : ''}`) },
    last: { intent: 'football', slots: { ...s, kind: 'schedina' }, extra: 'Schedina proposta: ' + picks.map((p) => `${p.match} ${p.sign} (${p.why})`).join('; ') },
    expect: true,
  };
}

export default {
  id: 'football',

  match(u, api) {
    const t = u.text;
    const team0 = findTeam(t);
    const last = api && api.ctx && api.ctx.getLast();
    if (/\b(schedin\w*|bolletta|multipla)\b/.test(t) || (/\b(prossima giornata|prossimo turno|giornata di|turno di)\b/.test(t) && /\b(pronostic\w*|consigli\w*|segn\w*|gioc\w*|punt\w*|scommess\w*)\b/.test(t))) {
      const ls = last && last.intent === 'football' ? last.slots : {};
      const league = findLeague(t) || LEAGUES.find((l) => l.id === ls.league) || DEFAULT_LEAGUE;
      return { score: 0.97, intent: 'schedina', slots: { league: league.id, leagueName: league.name } };
    }
    const predict = /\b(pronostic\w*|chi vince\w*|chi vincera|chi la vince|vincitric\w*|vincent\w*|favorit\w*|come finira\w*|come finiranno|chi passa|chi e favorit\w*|su chi punt\w*|schedina)\b/.test(t) ||
      (/\bsecondo te\b/.test(t) && /\b(vinc\w*|finisc\w*|finira\w*|partit\w*|perde\w*)\b/.test(t));
    if (predict && (team0 || findLeague(t) || SOCCER_CTX.test(t) || (last && last.intent === 'football'))) {
      const ls = last && last.intent === 'football' ? last.slots : {};
      const league = findLeague(t) || LEAGUES.find((l) => l.id === ls.league) || DEFAULT_LEAGUE;
      let day = ls.day != null ? ls.day : 0;
      if (/\bdomani\b/.test(t)) day = 1;
      else if (/\b(oggi|stasera)\b/.test(t)) day = 0;
      return { score: 0.95, intent: 'predict', slots: { league: league.id, leagueName: league.name, day, evening: /\bstasera\b/.test(t) || !!ls.evening, team: team0 && team0.match } };
    }
    const team = team0;
    const league = findLeague(t);
    const ctx = SOCCER_CTX.test(t);
    if (!ctx && !(league && /\b(oggi|stasera|domani|stanotte)\b/.test(t))) return null;
    if (!team && !league && !/\bpartit[ae]\b|\bclassifica\b|\bcalcio\b/.test(t)) return null;
    // "partite" senza calcio esplicito: ok solo se non è chiaramente altro (es. "partita a carte")
    if (!team && !league && /\b(carte|scacchi|tennis|basket|pallavolo|playstation|videogioco)\b/.test(t)) return null;
    let intent = 'fixtures';
    if (/\bclassifica\b|\bposizione\b|\bpunti\b/.test(t)) intent = team ? 'teamRank' : 'standings';
    else if (team && /\b(risultat|ha fatto|e finita|finita|sta andando|ha vinto|ha perso|pareggiato|segnato|come e andata)/.test(t)) intent = 'teamResult';
    else if (team) intent = 'teamNext';
    let day = 0;
    if (/\bdomani\b/.test(t)) day = 1;
    else if (/\bieri\b/.test(t)) day = -1;
    else if (/\b(weekend|fine settimana)\b/.test(t)) day = 'weekend';
    const evening = /\b(stasera|stanotte|questa sera)\b/.test(t);
    return { score: 0.91, intent, slots: { team: team && team.match, teamLabel: team && team.key, league: (league || DEFAULT_LEAGUE).id, leagueName: (league || DEFAULT_LEAGUE).name, day, evening } };
  },

  followUp(u, last) {
    if (!last.intent.startsWith('foot')) return null;
    // solo seguiti brevi ("e domani?", "e in Champions?", "e la Juve?"): le richieste complete le gestisce match()
    if (!FOLLOW_MARKER.test(u.text) && u.words.length > 4) return null;
    if (/\b(classifica|posizione|punti|risultat|partite|gioca|quando|finita|andando)\b/.test(u.text)) return null;
    const t = stripMarker(u.text);
    const league = findLeague(t);
    const team = findTeam(t);
    let day = null;
    if (/\bdomani\b/.test(t)) day = 1;
    else if (/\b(oggi|stasera)\b/.test(t)) day = 0;
    else if (/\bieri\b/.test(t)) day = -1;
    if (!league && !team && day == null) return null;
    const s = last.slots;
    if (team) return { intent: s.kind === 'teamResult' ? 'teamResult' : 'teamNext', slots: { ...s, team: team.match, teamLabel: team.key } };
    return {
      intent: 'fixtures',
      slots: { ...s, league: league ? league.id : s.league, leagueName: league ? league.name : s.leagueName, day: day != null ? day : s.day, evening: /\bstasera\b/.test(t) || (day == null && s.evening) },
    };
  },

  async run(m, u, api) {
    if (!api.online()) return { say: api.persona.line('offline') };
    const s = m.slots;
    const now = new Date();
    const last = (kind) => ({ intent: 'football', slots: { ...s, kind } });
    try {
      if (m.intent === 'fixtures') {
        let from = addDays(now, typeof s.day === 'number' ? s.day : 0);
        let to = from;
        if (s.day === 'weekend') {
          from = addDays(now, (6 - now.getDay() + 7) % 7);
          to = addDays(from, 1);
        }
        let ev = await scoreboard(api, s.league, from, to);
        if (s.evening) ev = ev.filter((e) => e.date.getHours() >= 17 || e.state === 'in');
        const when = s.day === 'weekend' ? 'Questo weekend' : s.evening ? (s.day === 1 ? 'Domani sera' : 'Stasera') : s.day === 1 ? 'Domani' : s.day === -1 ? 'Ieri' : 'Oggi';
        if (!ev.length) {
          // niente: cerco la prossima giornata entro una settimana
          const ahead = (await scoreboard(api, s.league, addDays(from, 1), addDays(from, 8))).filter((e) => e.state === 'pre');
          if (!ahead.length) return { say: `${when} in ${s.leagueName} non ci sono partite, {h}.`, show: SOURCE, last: last('fixtures') };
          const d = ahead[0].date;
          const same = ahead.filter((e) => sameDay(e.date, d)).slice(0, 6);
          return { say: `${when} in ${s.leagueName} non si gioca. Le prossime sono ${dayWord(d)}: ${speakFixtures(same)}.`, show: SOURCE, last: last('fixtures') };
        }
        const list = ev.slice(0, 8);
        let say = `${when} in ${s.leagueName}: ${speakFixtures(list)}.`;
        if (ev.length > 8) say += ` E altre ${ev.length - 8} partite.`;
        const lf = last('fixtures');
        lf.extra = `Partite ${when.toLowerCase()} in ${s.leagueName}: ` + list.map((e) => describe(e)).join('; ');
        return { say, show: { ...SOURCE, list: list.map((e) => describe(e)) }, last: lf };
      }

      if (m.intent === 'teamNext' || m.intent === 'teamResult') {
        const lists = await Promise.all(
          TEAM_LEAGUES.map((id) =>
            (m.intent === 'teamNext' ? scoreboard(api, id, now, addDays(now, 14)) : scoreboard(api, id, addDays(now, -8), now)).catch(() => [])
          )
        );
        const mine = lists.flat().filter((e) => e.rawHome.includes(s.team) || e.rawAway.includes(s.team)).sort((a, b) => a.date - b.date);
        const label = cap(withArticle(s.teamLabel));
        const live = mine.find((e) => e.state === 'in');
        if (live) return { say: `In questo momento ${describe(live)}, in ${live.league}.`, show: SOURCE, last: last(m.intent) };
        if (m.intent === 'teamNext') {
          const n = mine.find((e) => e.state === 'pre');
          if (!n) return { say: `Non trovo partite in programma per ${withArticle(s.teamLabel)} nei prossimi giorni, {h}.`, show: SOURCE };
          const isHome = n.rawHome.includes(s.team);
          const opp = isHome ? n.away : n.home;
          return { say: `${label} gioca ${dayWord(n.date)} alle ${hhmm(n.date)} contro ${opp}, ${isHome ? 'in casa' : 'in trasferta'}, in ${n.league}.`, show: SOURCE, last: last('teamNext') };
        }
        const done = mine.filter((e) => e.state === 'post' || e.completed).pop();
        if (!done) return { say: `Non trovo partite giocate di recente ${withArticle(s.teamLabel).replace(/^il /, 'dal ').replace(/^la /, 'dalla ').replace(/^l'/, "dall'")}, {h}.`, show: SOURCE };
        return { say: `${dayWord(done.date).replace(/^./, (c) => c.toUpperCase())}, ${describe(done)}, in ${done.league}.`, show: SOURCE, last: last('teamResult') };
      }

      if (m.intent === 'predict') return await predict(api, s, now);
      if (m.intent === 'schedina') return await schedina(api, s, now);

      if (m.intent === 'standings' || m.intent === 'teamRank') {
        const j = await api.json(`${BASE}/v2/sports/soccer/${s.league}/standings`);
        const table = parseStandings(j);
        if (!table.length) return { say: 'Non riesco a leggere la classifica in questo momento, {h}.' };
        if (m.intent === 'teamRank') {
          const r = table.find((x) => x.raw.includes(s.team) || x.team.toLowerCase().includes(s.team));
          const label = cap(withArticle(s.teamLabel));
          if (!r) return { say: `${label} non è nella classifica di ${s.leagueName}.` };
          return { say: `${label} è ${ORD[r.rank] || r.rank + 'ª'} in ${s.leagueName} con ${r.points} punti.`, show: SOURCE, last: last('teamRank') };
        }
        const top = table.slice(0, 5).map((x) => `${x.team} ${x.points}`).join(', ');
        return { say: `Classifica di ${s.leagueName}: ${top}. In testa c'è ${table[0].team}.`, show: SOURCE, last: last('standings') };
      }
    } catch (e) {
      return { say: 'Non riesco a raggiungere i dati delle partite in questo momento, {h}.' };
    }
    return null;
  },
};
