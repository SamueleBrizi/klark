// Risposte a domande generali cercando in rete: Wikipedia italiana + risultati di ricerca web.
// Gratis e senza IA esterna: Klark legge le fonti e riassume le prime frasi.

import { extractText, summarize, sourceName } from '../brain/summarize.js';
import { askAIStream, aiReady } from '../brain/ai.js';
import { cloudConfigured } from '../brain/cloud.js';
import { firstSentences, stripHtml, decodeEntities, stripMarker, FOLLOW_MARKER, isYes, isNo } from '../brain/text.js';

const Q_RE =
  /^(chi|cosa|che cos|cos'|cose |cos e|qual|quale|quali|quando|dove|perche|come mai|come si|come funziona|come faccio|quanto|quanti|quante|quanta|in che|di che|che significa|cosa significa|significato|definizione|parlami|dimmi (?:qualcosa )?(?:su|di)|raccontami (?:di|qualcosa su)|spiegami|sai (?:cos|chi|qual|quando|dove|come)|cerca|cercami|trova|informazioni su|che anno|in quale|esiste|e vero che|ricetta)/;

const DEF_RE = /^(chi e|chi era|chi sono|chi erano|cos'e|cosa e|che cos'e|che cosa e|cos e|cose|cosa sono|che cosa sono|parlami|dimmi (?:qualcosa )?(?:su|di)|raccontami|cosa significa|che significa|significato|definizione|dove si trova|informazioni su)/;

/** Toglie l'inizio della domanda per ottenere l'argomento: "chi è Leonardo da Vinci" -> "leonardo da vinci" */
export function subjectOf(q) {
  return q
    .replace(/^(?:cerca(?:mi)?(?: su internet| in rete| online)?|trova(?:mi)?|informazioni su)\s+/, '')
    .replace(/^(?:chi (?:e|era|sono|erano|e stato|e stata)|cos'e|cosa e|che cos'e|che cosa e|cos e|cose|cosa sono|che cosa sono|cosa significa|che significa|significato di|definizione di|dove si trova|dove sono|parlami (?:di|del|della|dello|dei|degli|delle)|dimmi (?:qualcosa )?(?:su|di|sul|sulla)|raccontami (?:di|qualcosa su))\s+/, '')
    .replace(/^(?:il|lo|la|i|gli|le|l'|un|uno|una|un')\s*/, '')
    .replace(/[?!.]+$/, '')
    .trim();
}

function cleanForSpeech(s) {
  return s
    .replace(/\s*\([^()]*\)/g, '') // parentesi (date, pronunce)
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\s+,/g, ',')
    .replace(/\s+/g, ' ')
    .trim();
}

async function wiki(subject, api) {
  if (!subject) return null;
  try {
    const s = await api.json(
      `https://it.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(subject)}&srlimit=1&format=json&origin=*`
    );
    const hit = s && s.query && s.query.search && s.query.search[0];
    if (!hit) return null;
    const sum = await api.json(`https://it.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`);
    if (!sum || !sum.extract || sum.type === 'disambiguation') return null;
    return { text: firstSentences(cleanForSpeech(sum.extract), 2, 330), source: 'Wikipedia · ' + hit.title, url: `https://it.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, '_'))}` };
  } catch (e) {
    return null;
  }
}

/** Legge i risultati di una ricerca web (DuckDuckGo versione HTML) e prende il primo estratto utile. */
export function parseDuck(html) {
  const out = [];
  const re = /<a[^>]+class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|div|td)>/g;
  let m;
  while ((m = re.exec(html)) && out.length < 5) {
    let href = decodeEntities(m[1]);
    if (/duckduckgo\.com\/y\.js|ad_provider|ad_domain/.test(href)) continue;
    const u = href.match(/[?&]uddg=([^&]+)/);
    if (u) href = decodeURIComponent(u[1]);
    const snippet = stripHtml(m[3]).replace(/^\d{1,2} \w{3,9}\.? \d{4}\s*[—–-]\s*/, '');
    if (snippet.length < 25) continue;
    let domain = '';
    try { domain = new URL(href).hostname.replace(/^www\./, ''); } catch (e) { /* ignoro */ }
    out.push({ title: stripHtml(m[2]), snippet, url: href, domain });
  }
  return out;
}

const SKIP_PAGE = /youtube\.com|youtu\.be|facebook\.com|instagram\.com|tiktok\.com|twitter\.com|x\.com|\.pdf$|amazon\./;

/**
 * Cerca in rete, apre le prime pagine, legge il testo e sintetizza le frasi che rispondono alla domanda.
 * Se le pagine non si possono leggere, usa gli estratti dei risultati di ricerca.
 */
async function webAnswer(q, api) {
  // Cervello potente collegato: risponde lui cercando su Google, molto più veloce e preciso
  if (cloudConfigured(api.store)) {
    const ans = await askAIStream(api, q, '', { search: true });
    if (ans) {
      const src = ans.source;
      return { text: ans.first, more: ans.more, source: src ? src.title : 'Klark', url: src ? src.url : '' };
    }
  }
  let results = [];
  try {
    results = parseDuck(await api.text(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}&kl=it-it`));
  } catch (e) {
    return null;
  }
  if (!results.length) return null;

  // 1) leggo le prime 3 pagine in parallelo
  const pages = results.filter((r) => !SKIP_PAGE.test(r.url)).slice(0, 3);
  const read = await Promise.all(
    pages.map(async (r) => {
      try {
        const html = await api.text(r.url);
        const sum = summarize(extractText(html), q);
        return { ...r, sum, html: html.slice(0, 300000) };
      } catch (e) {
        return { ...r, sum: { text: '', score: 0 } };
      }
    })
  );
  const best = read.filter((r) => r.sum.text).sort((a, b) => b.sum.score - a.sum.score)[0];

  // 2) sintesi degli estratti dei risultati (servono anche da confronto)
  const snip = summarize(results.map((r) => r.snippet).join('\n'), q, { max: 2 });

  // Con il cervello IA: gli passo le frasi più utili trovate e gli chiedo di rispondere come una persona
  if (aiReady(api)) {
    const material = read
      .filter((r) => r.sum.text)
      .map((r) => `Da ${r.domain}: ${summarize(extractText(r.html || ''), q, { max: 6, maxChars: 700 }).text || r.sum.text}`)
      .concat(results.slice(0, 4).map((r) => `Estratto ${r.domain}: ${r.snippet}`))
      .join('\n');
    const ans = await askAIStream(api, q, `Risultati trovati in rete adesso (usa solo questi per i fatti):\n${material}`);
    const src = best || results[0];
    if (ans) return { text: ans.first, more: ans.more, source: src.domain || 'web', url: src.url };
  }

  let pick;
  if (best && best.sum.score >= 0.5 && best.sum.score >= snip.score - 0.2) pick = { text: best.sum.text, domain: best.domain, url: best.url };
  else if (snip.text) {
    const from = results.find((r) => snip.text.includes(r.snippet.slice(0, 40))) || results[0];
    pick = { text: snip.text, domain: from.domain, url: from.url };
  } else pick = { text: firstSentences(results[0].snippet, 2, 300), domain: results[0].domain, url: results[0].url };

  const name = sourceName(pick.domain);
  return { text: (name ? `Secondo ${name}: ` : '') + pick.text, source: pick.domain || 'web', url: pick.url };
}

export default {
  id: 'knowledge',

  match(u) {
    if (Q_RE.test(u.text)) return { score: 0.4, intent: 'ask', slots: { query: u.text } };
    if (/\?\s*$/.test(u.raw) && u.words.length >= 3) return { score: 0.35, intent: 'ask', slots: { query: u.text } };
    return null;
  },

  followUp(u, last) {
    if (last.intent !== 'ask' || !last.slots.subject) return null;
    const t = stripMarker(u.text);
    if (!FOLLOW_MARKER.test(u.text) && u.words.length > 5) return null;
    if (!/\b(quanti|quante|quanto|quando|dove|chi|come|perche|cosa|qual|quale|anni|nato|nata|morto|morta|alto|alta|abitanti|lui|lei|loro|suo|sua)\b/.test(t)) return null;
    return { intent: 'ask', slots: { query: `${last.slots.subject} ${t}`, subject: last.slots.subject, forceWeb: true } };
  },

  async run(m, u, api) {
    const q = (m.slots && m.slots.query) || u.text;
    if (!api.online()) return { say: api.persona.line('offline') };
    const subject = (m.slots && m.slots.subject) || subjectOf(q);
    const isDef = DEF_RE.test(q) && !(m.slots && m.slots.forceWeb);
    let ans = null;
    if (isDef && !cloudConfigured(api.store)) ans = (await wiki(subject, api)) || (await webAnswer(q, api));
    else ans = (await webAnswer(q, api)) || (await wiki(subject, api));

    if (!ans) {
      return {
        say: api.persona.line('noResult') + ' Vuole che apra la ricerca sul telefono?',
        expect: true,
        pending: { kind: 'openSearch', data: { q } },
      };
    }
    return {
      say: ans.text,
      more: ans.more,
      show: { type: 'source', source: ans.source, url: ans.url },
      last: { intent: 'ask', slots: { query: q, subject: subject || q } },
    };
  },

  async resume(u, p, api) {
    if (p.kind !== 'openSearch') return null;
    if (isYes(u.text)) {
      const url = 'https://www.google.com/search?q=' + encodeURIComponent(p.data.q);
      return { say: 'Apro la ricerca.', leaves: true, after: () => api.platform.device.openUri(url) };
    }
    if (isNo(u.text)) return { say: api.persona.line('cancel') };
    return null;
  },
};
