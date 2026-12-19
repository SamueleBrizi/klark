// Solo versione browser: rende l'interfaccia disponibile anche offline.
const CACHE = 'klark-v1';
const FILES = ['./', './index.html', './css/hud.css', './manifest.json', './icon.svg',
  './js/main.js', './js/core/platform.js', './js/core/store.js', './js/core/session.js', './js/core/sounds.js',
  './js/brain/router.js', './js/brain/text.js', './js/brain/numbers.js', './js/brain/context.js', './js/brain/personality.js',
  './js/ui/orb.js', './js/ui/hud.js', './js/ui/settings-panel.js',
  './js/skills/index.js', './js/skills/weather.js', './js/skills/knowledge.js', './js/skills/news.js', './js/skills/timeinfo.js',
  './js/skills/math.js', './js/skills/memory.js', './js/skills/phone.js', './js/skills/apps.js', './js/skills/system.js',
  './js/skills/settings.js', './js/skills/random.js', './js/skills/smalltalk.js'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
