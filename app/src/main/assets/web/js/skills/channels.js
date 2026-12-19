// Le app di messaggistica che Klark sa usare e come aprire direttamente la chat giusta in ognuna.
// Per aggiungerne una: nuova voce con label, parole che la riconoscono, pacchetti Android e link alla chat.

export const CHANNELS = {
  whatsapp: {
    label: 'WhatsApp',
    re: /\b(whatsapp|whats app|wazzap|wazap|wotsap|uozzap|vozap|wa)\b/i,
    pkgs: ['com.whatsapp', 'com.whatsapp.w4b'],
    chatUrl: (c) => `https://api.whatsapp.com/send?phone=${italian(c.number)}`,
  },
  telegram: {
    label: 'Telegram',
    re: /\btelegram\b/i,
    pkgs: ['org.telegram.messenger', 'org.telegram.messenger.web'],
    chatUrl: (c) => `https://t.me/+${italian(c.number)}`,
  },
  instagram: {
    label: 'Instagram',
    re: /\b(instagram|insta|direct|dm)\b/i,
    pkgs: ['com.instagram.android'],
    needsHandle: true,
    chatUrl: (c, h) => `https://ig.me/m/${encodeURIComponent(h)}`,
  },
  messenger: {
    label: 'Messenger',
    re: /\b(messenger|facebook)\b/i,
    pkgs: ['com.facebook.orca'],
    needsHandle: true,
    chatUrl: (c, h) => `https://m.me/${encodeURIComponent(h)}`,
  },
  sms: {
    label: 'SMS',
    re: /\b(sms|messaggio normale|messaggio di testo)\b/i,
    pkgs: [],
    chatUrl: (c) => `smsto:${c.number}`,
  },
};

/** Numero in formato internazionale senza "+" (aggiunge 39 ai cellulari italiani). */
export function italian(n) {
  let d = String(n || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 10 && d.startsWith('3')) d = '39' + d;
  return d;
}

export function detectChannel(text) {
  for (const [id, c] of Object.entries(CHANNELS)) if (c.re.test(text)) return id;
  return null;
}

export const appLabel = (id) => (CHANNELS[id] ? CHANNELS[id].label : id);
