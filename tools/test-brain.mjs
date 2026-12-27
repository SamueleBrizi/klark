process.env.TZ = 'Europe/Rome'; // orari come sul telefono in Italia
// Test del cervello di Klark senza telefono: simula rete e dispositivo.
// Uso: node tools/test-brain.mjs   (gira anche su GitHub Actions prima di compilare)

import { Brain } from '../app/src/main/assets/web/js/brain/router.js';
import { createStore } from '../app/src/main/assets/web/js/core/store.js';
import { createPersona } from '../app/src/main/assets/web/js/brain/personality.js';
import { skills } from '../app/src/main/assets/web/js/skills/index.js';

const calls = [];
let online = true;
let autoSend = true;
let aiOn = false;
let aiReply = '';
let lastPrompt = '';
let understandReply = 'CHAT';
let understandPrompt = '';
let alarms = [];

const fakeGeo = (name, lat, lon) => JSON.stringify({ results: [{ name, latitude: lat, longitude: lon, country_code: 'IT' }] });
const fakeForecast = JSON.stringify({
  current: { temperature_2m: 14.2, apparent_temperature: 13.8, relative_humidity_2m: 70, weather_code: 2, wind_speed_10m: 12 },
  daily: {
    weather_code: [2, 61, 0, 3, 3, 1, 0],
    temperature_2m_max: [16, 15, 17, 18, 16, 15, 14],
    temperature_2m_min: [9, 10, 8, 9, 9, 8, 7],
    precipitation_probability_max: [10, 70, 5, 20, 20, 10, 0],
    wind_speed_10m_max: [20, 30, 10, 12, 15, 9, 8],
  },
});

function at(h, m, dayOffset = 0) { const d = new Date(); d.setDate(d.getDate() + dayOffset); d.setHours(h, m, 0, 0); return d.toISOString(); }
function ev(home, away, date, state = 'pre', hs = '0', as = '0', clock = '') {
  return { date, competitions: [{ competitors: [{ homeAway: 'home', team: { displayName: home }, score: hs }, { homeAway: 'away', team: { displayName: away }, score: as }], status: { displayClock: clock, type: { state, completed: state === 'post', shortDetail: state === 'post' ? 'FT' : clock } } }] };
}
function espnDay(url) {
  const today = new Date(); const ymd = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const dates = url.match(/dates=([\d-]+)/)[1];
  const all = [
    ev('US Lecce', 'Parma', at(15, 0)), ev('Como', 'Pisa', at(15, 0)), ev('Juventus', 'AS Roma', at(20, 45)), ev('Internazionale', 'AC Milan', at(12, 30), 'in', '1', '0', "67'"),
    ev('Napoli', 'Lazio', at(18, 0, 1)), ev('AS Roma', 'Atalanta', at(20, 45, -3), 'post', '2', '1'),
  ];
  const [a, b] = dates.split('-'); const end = b || a;
  return { events: all.filter((e) => { const k = ymd(new Date(e.date)); return k >= a && k <= end; }) };
}

function http(url) {
  let body = '';
  if (url.includes('geocoding-api')) {
    const name = decodeURIComponent(url.match(/name=([^&]+)/)[1]);
    body = /palermo/i.test(name) ? fakeGeo('Palermo', 38.1, 13.3) : /civitavecchia/i.test(name) ? fakeGeo('Civitavecchia', 42.09, 11.8) : JSON.stringify({ results: [] });
  } else if (url.includes('api.open-meteo.com')) body = fakeForecast;
  else if (url.includes('list=search')) body = JSON.stringify({ query: { search: [{ title: 'Leonardo da Vinci' }] } });
  else if (url.includes('rest_v1/page/summary')) body = JSON.stringify({ type: 'standard', extract: 'Leonardo di ser Piero da Vinci (Anchiano, 15 aprile 1452 – Amboise, 2 maggio 1519) è stato un inventore, artista e scienziato italiano. Uomo dell\'età rinascimentale, incarnò in pieno lo spirito della sua epoca. Altra frase.' });
  else if (url.includes('site.api.espn.com') && url.includes('/standings')) body = JSON.stringify({ children: [{ standings: { entries: [
      { team: { displayName: 'Internazionale' }, stats: [{ name: 'points', value: 33 }, { name: 'rank', value: 1 }] },
      { team: { displayName: 'Napoli' }, stats: [{ name: 'points', value: 31 }, { name: 'rank', value: 2 }] },
      { team: { displayName: 'AC Milan' }, stats: [{ name: 'points', value: 30 }, { name: 'rank', value: 3 }] },
      { team: { displayName: 'Juventus' }, stats: [{ name: 'points', value: 28 }, { name: 'rank', value: 4 }] },
      { team: { displayName: 'AS Roma' }, stats: [{ name: 'points', value: 27 }, { name: 'rank', value: 5 }] } ] } }] });
  else if (url.includes('site.api.espn.com') && url.includes('/ita.1/')) body = JSON.stringify(espnDay(url));
  else if (url.includes('site.api.espn.com')) body = JSON.stringify({ events: [] });
  else if (url.includes('torrepisa.example')) body = '<html><head><script>var x=1</script></head><body><nav>Menu Home Contatti</nav><p>Accetta i cookie per continuare la navigazione sul sito.</p><p>La Torre di Pisa è il campanile della cattedrale di Santa Maria Assunta, famosa nel mondo per la sua pendenza.</p><p>La torre è alta circa 56 metri e pesa circa 14.500 tonnellate, con una pendenza di circa quattro gradi.</p><footer>Copyright</footer></body></html>';
  else if (url.includes('frankfurter')) body = JSON.stringify({ amount: 50, base: 'EUR', rates: { USD: 54.3 } });
  else if (url.includes('coingecko')) body = JSON.stringify({ bitcoin: { eur: 91234.5, eur_24h_change: -1.8 } });
  else if (url.includes('mymemory')) body = JSON.stringify({ responseData: { translatedText: /langpair=it\|en/.test(decodeURIComponent(url)) ? 'Good morning' : 'Buongiorno' } });
  else if (url.includes('duckduckgo') && /torre/.test(decodeURIComponent(url))) body = '<a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Ftorrepisa.example%2Finfo">Torre</a><a class="result__snippet" href="x">Scopri tutto sulla torre pendente più famosa del mondo, orari e biglietti.</a>';
  else if (url.includes('duckduckgo')) body = '<div class="result"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.esempio.it%2Fpagina&amp;rut=x">Titolo</a><a class="result__snippet" href="x">19 dic 2026 — Sergio <b>Mattarella</b> ha 85 anni ed è il presidente della Repubblica Italiana dal 2015.</a></div>';
  else if (url.includes('news.google.com')) body = '<rss><channel><title>Top</title><item><title>Prima notizia del giorno - Ansa</title></item><item><title><![CDATA[Seconda notizia & altro - Corriere]]></title></item><item><title>Terza notizia - Rai</title></item><item><title>Quarta - Sky</title></item></channel></rss>';
  return Promise.resolve({ ok: !!body, status: body ? 200 : 404, body });
}

const rec = (name) => async (...a) => { calls.push([name, ...a]); return { ok: true, msg: name === 'sms' ? 'sent' : '', percent: 60, level: 76, charging: false }; };
const posts = [];
let geminiMode = 'ok';
const platform = {
  isNative: true,
  online: () => online,
  autoSendEnabled: () => autoSend,
  bargeIn: () => {},
  ai: { status: () => ({ installed: aiOn }), cancel: () => {}, ask: async (prompt, onPartial) => {
    if (/modulo di comprensione/.test(prompt)) { understandPrompt = prompt; return { ok: true, text: understandReply + '\nspiegazione inutile' }; }
    lastPrompt = prompt;
    if (onPartial) { onPartial(aiReply.slice(0, 10)); onPartial(aiReply + ' Terza frase che non serve.'); }
    return { ok: true, text: aiReply + '<|im_end|> spazzatura' }; } },
  speak: async () => true,
  http,
  httpPost: async (url, body) => {
    posts.push({ url, body: JSON.parse(body) });
    if (geminiMode === 'down') return { ok: false, status: 500, body: '' };
    if (/:11434\/api\/chat/.test(url)) return { ok: false, status: 0, body: '' };
    const b = JSON.parse(body);
    if (geminiMode === 'picky') {
      // come Google oggi: il primo modello è sovraccarico, il secondo rifiuta le opzioni extra
      if (/gemini-flash-latest/.test(url)) return { ok: false, status: 503, body: '{"error":{"message":"high demand"}}' };
      if (b.generationConfig) return { ok: false, status: 400, body: '{"error":{"message":"Request contains an invalid argument."}}' };
    }
    if (!b.systemInstruction) b.systemInstruction = { parts: [{ text: '' }] };
    const reply = (parts, extra = {}) => ({ ok: true, status: 200, body: JSON.stringify({ candidates: [{ content: { role: 'model', parts }, ...extra }] }) });
    // agente con strumenti
    if (b.tools && b.tools.some((x) => x.functionDeclarations)) {
      const lastMsg = b.contents[b.contents.length - 1];
      const fr = lastMsg.parts.find((x) => x.functionResponse);
      if (fr) {
        const res = fr.functionResponse.response;
        if (fr.functionResponse.name === 'mostra_codice') return reply([{ text: 'Ecco lo script, signore: conta le righe del file che gli passa.' }]);
        if (/schedina/i.test(JSON.stringify(b.contents))) return reply([{ text: 'Ecco la schedina, signore: Lecce-Parma 1X, Juventus-Roma 1, Napoli-Lazio Gol. È un pronostico, non una certezza.' }]);
        return reply([{ text: res.risultato ? 'Ecco cosa ho trovato, signore: ' + res.risultato : 'Fatto, signore. ' + (res.esito || '') }]);
      }
      const q = lastMsg.parts[0].text;
      if (/chi ha vinto|nobel|risultat|schedina/.test(q)) return reply([{ functionCall: { name: 'cerca_sul_web', args: { domanda: q } }, thoughtSignature: 'abc' }]);
      if (/scrivi a|manda|messaggio/.test(q)) return reply([{ functionCall: { name: 'esegui_comando', args: { comando: 'manda un messaggio whatsapp a papà' } } }]);
      if (/script/.test(q)) return reply([{ functionCall: { name: 'mostra_codice', args: { linguaggio: 'python', nome_file: 'conta_righe.py', codice: 'import sys\nprint(len(open(sys.argv[1]).readlines()))' } } }]);
      if (/pagina html/.test(q)) return reply([{ text: 'Ecco la pagina, signore.\n```html\n<h1>Ciao</h1>\n```\nBasta aprirla nel browser.' }]);
      if (/ricetta/.test(q)) return reply([{ text: '**Carbonara**: guanciale, uova, pecorino e pepe. Niente panna, mi raccomando!' }]);
      return reply([{ text: 'Ah, ironia finissima. Mi ha quasi fregato, signore.' }]);
    }
    const last = b.contents[b.contents.length - 1].parts[0].text;
    if (b.tools && b.tools.some((x) => x.google_search) && /coppa/i.test(last)) return reply([{ text: 'Ieri in Coppa Italia la Juventus ha battuto il Torino 2 a 1.' }], { groundingMetadata: { groundingChunks: [{ web: { title: 'gazzetta.it', uri: 'https://www.gazzetta.it/x' } }] } });
    let text = 'Ah, ironia finissima. Mi ha quasi fregato, signore.';
    if (/COMANDI|Comandi:/.test(b.systemInstruction.parts[0].text)) text = /abbassa/.test(last) ? 'abbassa il volume' : 'CHAT';
    else if (/schedina/.test(last)) text = last.split('\n').slice(1).map((l) => l.split(' (')[0] + ' | 1X | in forma e gioca in casa').join('\n');
    else if (/nobel/.test(last)) text = 'Il Nobel per la letteratura è andato a una scrittrice coreana. La giuria ha premiato la sua prosa poetica. È la prima volta per il suo paese.';
    const cand = { content: { parts: [{ text }] } };
    if (b.tools) cand.groundingMetadata = { groundingChunks: [{ web: { title: 'gazzetta.it', uri: 'https://www.gazzetta.it/x' } }] };
    return { ok: true, status: 200, body: JSON.stringify({ candidates: [cand] }) };
  },
  perms: { request: () => calls.push(['perms']) },
  device: {
    findContacts: async (n) => {
      const book = [{ name: 'Marco Rossi', number: '3331112222' }, { name: 'Marco Bianchi', number: '3334445555' }, { name: 'Mamma', number: '3339998888' }, { name: 'Papà', number: '3337776666' }, { name: 'Giuseppe Verdi', number: '3335554444' }];
      const q = n.toLowerCase();
      return { ok: true, contacts: book.filter((c) => c.name.toLowerCase().includes(q)) };
    },
    waCall: rec('waCall'), clipboard: rec('clipboard'), armSend: rec('armSend'),
    findApp: async (n) => (/whatsapp/i.test(n) ? { ok: true, label: 'WhatsApp', pkg: 'com.whatsapp' } : { ok: false, msg: 'not_found' }),
    call: rec('call'), sms: rec('sms'), whatsapp: rec('whatsapp'), launchApp: rec('launchApp'), openUri: rec('openUri'),
    stopAlarm: rec('stopAlarm'),
    alarm: async (h, m, l) => { calls.push(['alarm', h, m, l]); const d = new Date(); d.setHours(h, m, 0, 0); if (d < new Date()) d.setDate(d.getDate() + 1); alarms.push({ id: Math.floor((d.getTime() / 1000) % 1000000), at: d.getTime(), kind: 'alarm', label: l }); return { ok: true, msg: 'internal', at: d.getTime() }; },
    timer: async (sec, l) => { calls.push(['timer', sec, l]); const at = Date.now() + sec * 1000; alarms.push({ id: Math.floor((at / 1000) % 1000000), at, kind: 'timer' }); return { ok: true, msg: 'internal', at }; },
    alarmList: async () => ({ ok: true, list: alarms.slice() }),
    alarmCancel: async (id) => { calls.push(['alarmCancel', id]); const n = alarms.length; alarms = alarms.filter((a) => a.id !== id); return { ok: alarms.length < n }; },
    alarmCancelAll: async (kind) => { calls.push(['alarmCancelAll', kind]); const n = alarms.filter((a) => !kind || a.kind === kind).length; alarms = alarms.filter((a) => kind && a.kind !== kind); return { ok: true, count: n }; },
    nextSystemAlarm: async () => ({ ok: true, at: 0 }),
    clockDismiss: rec('clockDismiss'),
    volume: rec('volume'), media: rec('media'), torch: rec('torch'), battery: rec('battery'), 
  },
};

const store = createStore();
const persona = createPersona(store);
const brain = new Brain({ skills, store, platform, persona });

let fails = 0;
const api_notes = () => store.data.notes;
async function t(input, check, label) {
  calls.length = 0;
  const r = await brain.handle(input);
  if (r.after) await r.after();
  const ok = typeof check === 'function' ? check(r, calls) : new RegExp(check, 'i').test(r.say);
  console.log(`${ok ? '✅' : '❌'} ${label || input}\n     → ${r.say}${calls.length ? '   ' + JSON.stringify(calls) : ''}`);
  if (!ok) fails++;
  return r;
}

await t('Klark, che tempo fa oggi a Civitavecchia?', 'Civitavecchia.*14 gradi');
await t('e a Palermo?', 'Palermo', 'seguito: e a Palermo? (capisce che è meteo)');
await t('e domani?', 'Domani a Palermo.*pioggia', 'seguito: e domani?');
await t('invece a Civitavecchia', 'Domani a Civitavecchia', 'seguito: invece a Civitavecchia');
await t('serve l\'ombrello domani a Palermo?', 'ombrello');
await t('grazie', (r) => r.end === true, 'dopo il meteo, "grazie" non viene preso per una città');
await t('che tempo fa a Palermo', 'Palermo');
await t('e chiama mamma', (r, c) => c.some((x) => x[0] === 'call'), 'dopo il meteo, "e chiama mamma" chiama davvero');
await t('quanto fa 25 per 4', 'Fa 100');
await t('e diviso 5', 'Fa 20', 'seguito calcolo: e diviso 5');
await t('il 20% di 150', 'Fa 30');
await t('radice quadrata di 81', 'Fa 9');
await t('ricordati che ho parcheggiato in via Roma', 'Annotato|Memorizzato|mente');
await t('dove ho parcheggiato?', 'ha parcheggiato in via Roma');
await t('chiama Marco', 'Marco Rossi e Marco Bianchi');
await t('il secondo', (r, c) => /Marco Bianchi/.test(r.say) && c.some((x) => x[0] === 'call' && x[1] === '3334445555'), 'risposta: il secondo → chiama Marco Bianchi');
await t('scrivi a mamma che arrivo tra 10 minuti', 'Mamma.*Arrivo tra 10 minuti.*Invio');
await t('sì', (r, c) => c.some((x) => x[0] === 'sms' && x[2] === 'Arrivo tra 10 minuti'), 'conferma sì → SMS inviato');
await t('manda un whatsapp a Marco Rossi ci vediamo alle 8', 'WhatsApp a Marco Rossi.*Ci vediamo alle 8');
await t('si', (r, c) => c.some((x) => x[0] === 'whatsapp'), 'conferma → WhatsApp');
await t('manda un messaggio', 'A chi');
await t('mamma', 'Cosa scrivo a Mamma');
await t('torno per cena', 'Mamma.*Torno per cena');
await t('annulla', 'Annullato|Come non detto|lascio perdere');
await t('apri whatsapp', (r, c) => /Apro WhatsApp/.test(r.say) && c.some((x) => x[0] === 'launchApp'));
await t('apri pippo', 'Non trovo');
await t('che ore sono', 'Sono le|È l\'una|mezzogiorno|mezzanotte');
await t('che giorno è oggi', 'Oggi è');
await t('quanti giorni mancano a natale', 'Mancano|domani|oggi');
await t('chi è Leonardo da Vinci', 'inventore, artista e scienziato');
await t('quanti anni ha Mattarella', '85 anni');
await t('svegliami alle 7 e mezza', (r, c) => c.some((x) => x[0] === 'alarm' && x[1] === 7 && x[2] === 30));
await t('metti la sveglia alle sette di sera', (r, c) => c.some((x) => x[0] === 'alarm' && x[1] === 19));
await t('metti un timer di 5 minuti', (r, c) => c.some((x) => x[0] === 'timer' && x[1] === 300));
await t('timer di un\'ora e mezza', (r, c) => c.some((x) => x[0] === 'timer' && x[1] === 5400));
await t('alza il volume', (r, c) => c.some((x) => x[0] === 'volume' && x[1] === 'up'));
await t('volume al 30%', (r, c) => c.some((x) => x[0] === 'volume' && x[1] === 'set' && x[2] === 30));
await t('accendi la torcia', (r, c) => c.some((x) => x[0] === 'torch' && x[1] === true));
await t('spegni la torcia', (r, c) => c.some((x) => x[0] === 'torch' && x[1] === false));
await t('alza il volume', (r, c) => c.some((x) => x[0] === 'volume' && x[1] === 'up'), 'volume su');
await t('abbassalo', (r, c) => c.some((x) => x[0] === 'volume' && x[1] === 'down'), 'seguito: "abbassalo" senza dire volume');
await t('ancora', (r, c) => c.some((x) => x[0] === 'volume' && x[1] === 'down'), 'seguito: "ancora" ripete abbassa');
await t('un po\' più forte', (r, c) => c.some((x) => x[0] === 'volume' && x[1] === 'up'), 'seguito: "un po\' più forte"');
await t('mettilo al 50', (r, c) => c.some((x) => x[0] === 'volume' && x[1] === 'set' && x[2] === 50), 'seguito: "mettilo al 50"');
await t('aumenta il volume', (r, c) => c.some((x) => x[0] === 'volume' && x[1] === 'up'));
await t('accendi la torcia', (r, c) => c.some((x) => x[0] === 'torch' && x[1] === true));
await t('spegnila', (r, c) => c.some((x) => x[0] === 'torch' && x[1] === false), 'seguito: "spegnila"');
await t('chiama mamma', (r, c) => c.some((x) => x[0] === 'call'));
await t('richiamala', (r, c) => c.some((x) => x[0] === 'call' && x[1] === '3339998888'), 'seguito: "richiamala"');
await t('scrivile che arrivo tra poco', 'Mamma.*Arrivo tra poco.*Invio', 'seguito: "scrivile che..."');
await t('no', 'Annullato|Come non detto|lascio perdere|Come desidera|Va bene');
await t('ripeti', '.+', 'ripeti l\'ultima risposta');
await t('banana viola', (r) => !/wikipedia/i.test(JSON.stringify(r)) && /capito/i.test(r.say), 'parole sparse: chiede di chiarire invece di cercare');
await t('come stai', '.+');
await t('e tu?', 'benissimo|forma', 'seguito: "e tu?"');
await t('quanta batteria ho', 'Batteria al 76%');
await t('prossima canzone', (r, c) => c.some((x) => x[0] === 'media' && x[1] === 'next'));
await t('metti Vasco Rossi su spotify', (r, c) => c.some((x) => x[0] === 'openUri' && /spotify:search:vasco/.test(x[1])));
await t('portami a piazza Navona', (r, c) => c.some((x) => x[0] === 'openUri' && /navigation:q=piazza/.test(x[1])));
await t('cerca su youtube ricette di pasta', (r, c) => c.some((x) => x[0] === 'openUri' && /youtube\.com\/results/.test(x[1])));
await t('notizie', 'Primo: Prima notizia del giorno.*Secondo: Seconda notizia & altro');
await t('sì', 'Primo: Quarta', 'altre notizie');
await t('che partite ci sono stasera in serie A?', 'Stasera in Serie A: alle 20:45 Juventus-Roma', 'partite stasera: dice le squadre');
await t('che partite ci sono oggi', 'alle 15 Lecce-Parma e Como-Pisa, alle 20:45 Juventus-Roma. In corso: Inter-Milan 1 a 0', 'partite oggi: orari, squadre e diretta');
await t('e domani?', 'Domani.*Napoli-Lazio', 'seguito: "e domani?"');
await t('quando gioca la Roma', 'Roma gioca oggi alle 20:45 contro Juventus, in trasferta');
await t('come sta andando l\'Inter', 'Inter-Milan 1 a 0, al 67');
await t('com\'è finita la Roma l\'ultima partita', 'Roma-Atalanta è finita 2 a 1', 'risultato ultima partita');
await t('classifica serie a', 'Inter 33.*In testa c\'è Inter');
await t('in che posizione è la Juve in classifica', 'quarta.*28 punti');
await t('quanto è alta la torre di Pisa', (r) => /56 metri/.test(r.say) && !/cookie/i.test(r.say) && r.show && /torrepisa/.test(r.show.url), 'legge la pagina e sintetizza la risposta (con fonte)');
await t('che partite ci sono stasera in serie a', 'Juventus-Roma');
await t('secondo te quali sono le vincenti?', (r) => /Juventus-Roma/.test(r.say) && /favorit|vantaggio|equilibrata/.test(r.say), 'pronostico ragionato senza IA');
await t('perché?', 'cervello IA', 'senza IA: spiega come attivare il ragionamento');
aiOn = true;
aiReply = 'Secondo me la Juventus parte leggermente favorita: gioca in casa ed è un punto sopra la Roma in classifica.';
await t('secondo te chi vince stasera?', (r) => /Juventus parte leggermente favorita/.test(r.say) && !/spazzatura/.test(r.say) && /Juventus \(casa\) 4° con 28 punti/.test(lastPrompt), 'con IA: ragiona sui dati di partite e classifica');
aiReply = 'Perché la Juventus in casa ha un rendimento migliore e la Roma fuori fatica.';
await t('perché?', (r) => /rendimento migliore/.test(r.say) && /Partite da pronosticare/.test(lastPrompt), 'con IA: il perché usa il contesto');
aiReply = 'Bella domanda, signore. Io direi di sì, ma dipende da cosa cerca.';
await t('mi conviene comprare una macchina elettrica', (r) => /Bella domanda/.test(r.say), 'con IA: conversazione libera invece di "non ho capito"');
aiOn = false;
await t('spegni la sveglia', (r, c) => c.some((x) => x[0] === 'stopAlarm'));
// --- elasticità: sveglie, timer, musica ---
alarms = [];
await t('metti una sveglia alle 7', (r, c) => c.some((x) => x[0] === 'alarm' && x[1] === 7));
await t('ferma', (r, c) => c.some((x) => x[0] === 'alarmCancel') && alarms.length === 0, 'dopo la sveglia: "ferma" la elimina');
await t('attiva la sveglia alle 6 e mezza', (r, c) => c.some((x) => x[0] === 'alarm' && x[1] === 6 && x[2] === 30), 'attiva = metti');
await t('spostala alle 8', (r) => alarms.length === 1 && new Date(alarms[0].at).getHours() === 8, 'spostala alle 8');
await t('blocca', (r) => alarms.length === 0, '"blocca" elimina quella appena spostata');
await t('metti una sveglia alle 7', '.+');
await t('metti una sveglia alle 9', '.+');
await t('elimina la sveglia e rimettila alle 12 e 37', (r) => alarms.length === 2 && alarms.some((a) => new Date(a.at).getHours() === 12 && new Date(a.at).getMinutes() === 37), 'elimina e rimettila = sposta');
await t('quali sveglie ho?', 'Ne ho 2: .*alle (7|9|12):', 'elenco sveglie');
await t('eliminami le sveglie', (r) => alarms.length === 0 && /Eliminate tutte le 2/.test(r.say), 'elimina tutte le sveglie');
await t('cancella la sveglia', 'Orologio', 'nessuna sveglia mia: propone quelle dell\'Orologio');
await t('no', '.+');
await t('metti un timer di 10 minuti', '.+');
await t('annullalo', (r) => alarms.length === 0, 'timer: "annullalo"');
await t('metti Vasco Rossi su spotify', '.+');
await t('ferma', (r, c) => c.some((x) => x[0] === 'media' && x[1] === 'pause'), 'dopo la musica: "ferma" mette in pausa');
await t('vai avanti', (r, c) => c.some((x) => x[0] === 'media' && x[1] === 'next'), 'dopo la musica: "vai avanti"');
// --- apprendimento ---
await t('fammi il solito rito della sera', '(capito|colto|sfuggito).*intendevo', 'non capisce e invita a correggerlo');
await t('no, intendevo accendi la torcia', (r, c) => c.some((x) => x[0] === 'torch' && x[1] === true) && /ricorderò/.test(r.say), 'correzione: esegue e impara');
await t('fammi il solito rito della sera', (r, c) => c.some((x) => x[0] === 'torch' && x[1] === true), 'la volta dopo lo capisce da solo');
await t('quando dico buonanotte casa intendo spegni la torcia', 'Ricevuto');
await t('buonanotte casa', (r, c) => c.some((x) => x[0] === 'torch' && x[1] === false), 'insegnamento diretto applicato');
await t('cosa hai imparato?', 'Ho imparato 2');
aiOn = true;
understandReply = 'timer di 10 minuti';
await t('fai squillare il telefono fra dieci minuti', (r, c) => c.some((x) => x[0] === 'timer' && x[1] === 600), 'IA traduce la frase libera in comando');
aiOn = false;
await t('fai squillare il telefono fra dieci minuti', (r, c) => c.some((x) => x[0] === 'timer' && x[1] === 600), 'poi lo sa fare anche senza IA (imparato)');
alarms = [];
await t('mi piace molto la pizza margherita', (r) => api_notes().some((n) => /pizza margherita/.test(n.text)), 'impara fatti sull\'utente da solo');
aiOn = true;
aiReply = 'Allora stasera pizza margherita, signore?';
understandReply = 'CHAT';
await t('cosa mangio stasera?', (r) => /pizza margherita/.test(lastPrompt), 'l\'IA usa quello che sa dell\'utente');
aiOn = false;
await t('che tempo fa a Roma', 'Non trovo una località|Roma', 'Roma città resta meteo, non calcio');
await t('lancia una moneta', 'testa|croce');
// --- comandi per obiettivo ---
await t('manda su WhatsApp un messaggio a papà', 'Cosa scrivo a Papà', 'obiettivo: WhatsApp + destinatario, chiede il testo');
await t('arrivo tra dieci minuti', 'Su WhatsApp a Papà: «Arrivo tra dieci minuti». Invio', 'testo dettato → conferma');
await t('sì', (r, c) => c.some((x) => x[0] === 'armSend' && /com\.whatsapp/.test(x[1])) && c.some((x) => x[0] === 'whatsapp' && x[1] === '3337776666' && x[2] === 'Arrivo tra dieci minuti'), 'invio automatico su WhatsApp');
await t('apri WhatsApp e vai sulla chat con papà e scrivi ciao come stai', 'Su WhatsApp a Papà: «Ciao come stai»', 'frase a passaggi → un solo obiettivo');
await t('no, scrivi ciao papà ci vediamo dopo', 'Papà: «Ciao papà ci vediamo dopo»', 'correzione del testo');
await t('annulla', '.+');
await t('apri la chat di mamma su whatsapp', (r, c) => c.some((x) => x[0] === 'whatsapp' && x[1] === '3339998888'), 'apri solo la chat');
await t('fai una videochiamata a mamma su whatsapp', (r, c) => c.some((x) => x[0] === 'waCall' && x[1] === 'Mamma' && x[2] === true), 'videochiamata WhatsApp');
await t('chiama papà su whatsapp', (r, c) => c.some((x) => x[0] === 'waCall' && x[1] === 'Papà' && x[2] === false), 'chiamata WhatsApp');
await t('manda un messaggio a papa', 'Cosa scrivo a Papà', 'papa senza accento trova Papà');
await t('annulla', '.+');
await t('scrivi ciao a mamma', 'Mamma: «Ciao»', 'testo prima del destinatario');
await t('annulla', '.+');
await t('manda un messaggio a nonno che arrivo', 'Non trovo nonno in rubrica');
await t('Giuseppe Verdi', 'Giuseppe Verdi: «Arrivo»', 'impara come è salvato in rubrica');
await t('annulla', '.+');
await t('scrivi a nonno ciao', 'Giuseppe Verdi', 'si ricorda l\'alias');
await t('annulla', '.+');
await t('scrivi a Marco Rossi su Instagram che ci vediamo dopo', 'nome utente Instagram di Marco Rossi');
await t('marco punto rossi', 'Su Instagram a Marco Rossi: «Ci vediamo dopo». Invio');
await t('sì', (r, c) => c.some((x) => x[0] === 'armSend' && /instagram/.test(x[1]) && x[2] === 'Ci vediamo dopo') && c.some((x) => x[0] === 'openUri' && /ig\.me\/m\/marco\.rossi/.test(x[1])), 'Instagram: apre il direct e scrive');
await t('mandagli un vocale', 'vocali non posso registrarli', 'vocale: chiede il testo');
await t('annulla', '.+');
await t('dì a papà che arrivo', 'Papà: «Arrivo»');
await t('annulla', '.+');
await t('manda a papà su whatsapp sto arrivando', 'Su WhatsApp a Papà: «Sto arrivando»', 'testo senza "che"');
await t('annulla', '.+');
await t('messaggio a mamma su whatsapp: compra il pane', 'Su WhatsApp a Mamma: «Compra il pane»');
await t('annulla', '.+');
await t('chiamami Samuele', "D'accordo, Samuele");
await t('come stai', 'Samuele|sistemi|meraviglia|Circuiti');
await t('chiamami signore', "D'accordo, signore");
await t('io abito a Civitavecchia', 'Civitavecchia come città predefinita');
await t('che tempo fa', 'Civitavecchia', 'meteo con città predefinita');
await t('raccontami una barzelletta', '.{20,}');
await t('chi sei', 'Klark');
await t('cosa sai fare', 'meteo');
await t('grazie', (r) => r.end === true, 'grazie → chiude la conversazione');
online = false;
await t('che tempo fa a Palermo', 'offline|connessione', 'offline → risposta onesta');
await t('chiama mamma', (r, c) => c.some((x) => x[0] === 'call' && x[1] === '3339998888'), 'offline: le chiamate funzionano');
online = true;
await t('ricordami di comprare il latte alle 18', (r, c) => c.some((x) => x[0] === 'alarm' && x[1] === 18));
await t('cosa ti ho detto del latte', 'comprare il latte');

// --- tante funzioni nuove ---
store.set('city', 'Civitavecchia');
await t('buongiorno', (r) => /Buongiorno|Buon pomeriggio|Buonasera|Buonanotte/.test(r.say) && /Civitavecchia/.test(r.say) && /notizia/.test(r.say), 'routine del buongiorno: saluto, meteo, notizia');
await t('saluta Marco', 'Ciao Marco|Ehi Marco|saluto speciale a Marco');
await t('saluta tutti', 'tutti|presenti');
await t('presentati a mia nonna', 'Sono Klark');
await t('aggiungi latte e uova alla lista della spesa', 'Aggiunto alla lista della spesa: latte e uova');
await t('metti anche il pane nella spesa', 'pane');
await t('cosa c\'è nella lista della spesa?', 'latte, uova e pane');
await t('ho preso il latte', 'Tolto latte');
await t('aggiungi chiamare il dentista alle cose da fare', 'chiamare il dentista');
await t('raccontami una curiosità', 'Lo sapeva');
await t('un\'altra', 'Lo sapeva', 'seguito: un\'altra curiosità');
await t('dimmi un indovinello', '\\?');
await t('mi arrendo', 'Era:');
await t('no', '.+');
await t('facciamo un quiz', '\\?');
await t('basta', 'Fine del quiz|Quiz interrotto');
await t('giochiamo a sasso carta forbice', 'sasso, carta o forbice');
await t('sasso', 'Io ho fatto');
await t('basta', 'Finale');
await t('giochiamo a sasso carta forbice', 'sasso, carta o forbice');
await t('smettiamo di giocare', 'smettiamo|chiudiamo', 'sasso carta forbice: "smettiamo di giocare" esce dal gioco');
await t('giochiamo a sasso carta forbice', '.+');
await t('che ore sono', 'Sono le|È l\'una|mezzogiorno|mezzanotte', 'durante il gioco una domanda diversa ha la precedenza');
await t('dimmi un indovinello', '\\?');
await t('dammi un indizio', 'Indizio: inizia con la lettera');
await t('la torre eiffel', 'Risposta creativa|Interessante|ragiona|provato', 'risposta creativa: Klark risponde con spirito');
await t('basta', 'soluzione era', 'indovinello: basta');
{
  calls.length = 0;
  const r = await brain.handle('mette la sveglio alle 8', ['metti la sveglia alle 8', 'metti la sveglia alle otto']);
  const ok = calls.some((x) => x[0] === 'alarm' && x[1] === 8);
  console.log(`${ok ? '✅' : '❌'} percezione: usa l'interpretazione alternativa giusta\n     → ${r.say}`);
  if (!ok) fails++;
}
await t('fammi una schedina per la prossima giornata di serie a', /*senza Gemini: regole*/ (r) => /schedina/.test(r.say) && r.show && r.show.list && r.show.list.length > 0, 'schedina: segni per tutta la giornata, lista scritta in chat');
// stile Iron Man: richieste indirette
calls.length = 0;
await t('serve un po\' di luce', (r) => calls.some((c) => c[0] === 'torch' && c[1] === true) && /luce|scena/i.test(r.say), 'implicito: "serve un po\' di luce" accende la torcia');
calls.length = 0;
await t('qui è buio', (r) => calls.some((c) => c[0] === 'torch' && c[1] === true), 'implicito: "qui è buio" → torcia');
calls.length = 0;
await t('basta luce', (r) => calls.some((c) => c[0] === 'torch' && c[1] === false), 'implicito: "basta luce" → spegne');
calls.length = 0;
await t('facciamoci sentire', (r) => calls.some((c) => c[0] === 'volume' && c[1] === 'max') && /sentire|sipario|volume/i.test(r.say), 'implicito: "facciamoci sentire" → volume al massimo');
calls.length = 0;
await t('è troppo forte', (r) => calls.some((c) => c[0] === 'volume' && c[1] === 'set' && c[2] === 25), 'implicito: "è troppo forte" → abbassa');
calls.length = 0;
await t('dov\'è la pompa di benzina più vicina', (r) => !calls.some((c) => c[0] === 'volume'), '"pompa di benzina" non tocca il volume');
// musica: altre app
await t('metti vasco rossi su deezer', (r) => /Vasco Rossi/.test(r.say), 'musica su Deezer');
await t('metti un po\' di musica su lyra', (r) => /Lyra|lyra/.test(r.say), 'musica con un\'app qualsiasi (Lyra)');
await t('pensa a un numero', 'da 1 a 100');
await t('50', 'Più alto|Più basso|Esatto');
await t('mi arrendo', 'Era');
await t('raccontami una storia', '.{80,}');
await t('quanti dollari sono 50 euro', '50 euro sono circa 54,3 dollari');
await t('10 miglia in chilometri', '10 miglia sono 16,1 chilometri');
await t('30 gradi celsius in fahrenheit', '86 Fahrenheit');
await t('che ore sono a New York', 'A New York sono le');
await t('quanto vale il bitcoin', 'bitcoin vale circa 91.23');
await t('dividi 120 euro per 4', '30 euro a testa');
await t('sconto del 20% su 80', 'paga 64 euro');
await t('come si dice buongiorno in inglese', 'In inglese si dice: Good morning');
await t('che giorno della settimana era il 2 giugno 1946', 'domenica');
await t('aiutami a rilassarmi', 'respiri profondi');
await t('mi sento stressato', 'respirazione');
await t('sono a casa', 'Bentornato|Ben arrivato|Finalmente');
await t('fai il verso del gatto', 'Miao');
await t('cosa sai fare', 'quiz');
await t('ok', (r) => !r.end, '"ok" non chiude la conversazione');
await t('vai in stand by', (r) => r.end === true, '"vai in stand by" chiude');
await t('spegniti', (r) => r.end === true);
aiOn = true;
aiReply = 'Bella domanda, ci ho pensato a lungo. La risposta breve è sì. Però dipende da tre fattori. Il primo è il budget.';
understandReply = 'CHAT';
{
  const r = await brain.handle('secondo te conviene investire nel mattone');
  const more = r.more ? await r.more : null;
  const ok = r.say === 'Bella domanda, ci ho pensato a lungo.' && /risposta breve è sì/.test(more || '');
  console.log(`${ok ? '✅' : '❌'} ragionamento lungo: dice subito la prima frase, poi il resto\n     → ${r.say} | poi: ${more}`);
  if (!ok) fails++;
}
aiOn = false;

// ---------- Cervello potente (Gemini / PC) ----------
store.set('geminiKey', 'AIzaTEST');
store.set('pcUrl', '192.168.1.20');
await t('sei proprio un genio eh', 'ironia finissima', 'Gemini cervello principale: coglie l\'ironia');
{
  const g = posts.filter((p) => /generativelanguage/.test(p.url)).pop();
  const ok = !!g && g.body.tools && g.body.tools[0].functionDeclarations && /Klark/.test(g.body.systemInstruction.parts[0].text) && /STRUMENTI/.test(g.body.systemInstruction.parts[0].text);
  console.log(`${ok ? '✅' : '❌'} l'agente riceve personalità, conversazione e strumenti`);
  if (!ok) fails++;
}
{
  posts.length = 0;
  const r = await brain.handle('chi ha vinto ieri in coppa');
  const steps = posts.filter((p) => /generativelanguage/.test(p.url));
  const second = steps[steps.length - 1];
  const ok = /Juventus ha battuto il Torino/.test(r.say) && /gazzetta/.test(JSON.stringify(r.show)) && steps.some((p) => p.body.tools && p.body.tools[0].google_search) && JSON.stringify(second.body).includes('thoughtSignature');
  console.log(`${ok ? '✅' : '❌'} "chi ha vinto ieri in coppa": cerca su Google e risponde con il risultato e la fonte\n     → ${r.say}`);
  if (!ok) fails++;
}
{
  calls.length = 0;
  const r = await brain.handle('scrivi a papà che arrivo tardi stasera dai');
  const ok = /messaggio|Invio\?/i.test(r.say) || calls.some((c) => c[0] === 'whatsapp');
  console.log(`${ok ? '✅' : '❌'} l'agente usa le abilità di Klark per agire (messaggi)\n     → ${r.say}`);
  if (!ok) fails++;
}
await t('dammi la ricetta della carbonara', (r) => /guanciale/.test(r.say) && !/\*/.test(r.say), 'crea contenuti (ricetta) e toglie il markdown per la voce');
await t('metti la sveglia alle 7', 'sveglia', 'comandi sicuri restano istantanei con le regole');
await t('scrivimi uno script python che conta le righe di un file', (r) => r.code && /readlines/.test(r.code.text) && r.code.name === 'conta_righe.py' && !/import/.test(r.say) && /script/.test(r.say), 'codice: scritto completo a parte, a voce solo cosa fa');
await t('fammi una pagina html di prova', (r) => r.code && r.code.lang === 'html' && /<h1>/.test(r.code.text) && !/```|<h1>/.test(r.say), 'codice nel testo (```): tolto dalla voce e mostrato a parte');
{
  const e = store.data.log.filter((x) => x.role === 'klark').pop();
  const ok = e && e.code && /<h1>/.test(e.code.text);
  console.log(`${ok ? '✅' : '❌'} il codice resta salvato nel REGISTRO`);
  if (!ok) fails++;
}
{
  const r = await brain.handle('fai la schedina della serie a');
  const ok = /schedina/.test(r.say) && /Juventus-Roma 1/.test(r.say);
  console.log(`${ok ? '✅' : '❌'} schedina con Gemini (ricerca Google)\n     → ${r.say}\n     ${(r.show && r.show.list || []).join(' / ')}`);
  if (!ok) fails++;
}
geminiMode = 'picky';
await t('che bella giornata per non fare niente eh', 'ironia finissima', 'Gemini: modello sovraccarico + richiesta rifiutata → prova altro modello e formato più semplice');
geminiMode = 'down';
await t('raccontami una barzelletta', '.+', 'Gemini giù: Klark risponde lo stesso con le sue regole');
store.set('geminiKey', '');
store.set('pcUrl', '');
await t('buonanotte', (r) => r.end === true && /sveglia|Buonanotte|Sogni|Riposi/.test(r.say));

console.log(fails ? `\n${fails} test falliti` : '\nTutti i test superati');
process.exit(fails ? 1 : 0);
