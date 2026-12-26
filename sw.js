// Keeps the app's own files on the device, so it opens with no signal. Files come from its own address
// only. The one other address it lets through is OpenRouter, for people who connect an AI, and the pages' security policy
// blocks the rest as well.
const VERSION = 'v2';
const FILES = [
  './', 'landing.css', 'landing.js', 'app/', 'app/style.css', 'manifest.webmanifest',
  'src/app.js', 'src/plan.js', 'src/day.js', 'src/read.js', 'src/write.js', 'src/sample.js', 'src/shelf.js', 'src/view.js', 'src/worker.js', 'src/ask.js', 'src/box.js', 'src/ai.js',
  'vendor/three.module.min.js', 'vendor/OrbitControls.js', 'fonts/anek-latin.woff2', 'icons/icon.svg', 'icons/icon-192.png',
];
const here = (f) => new URL(f, self.registration.scope).href;

self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(here(f), { cache: 'reload' }))))));
// A new version waits until the app has been closed, so that an open page never mixes old files with new ones.
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin === 'https://openrouter.ai') return;
  if (url.origin !== self.location.origin) return e.respondWith(Response.error());
  if (e.request.method !== 'GET' || e.request.headers.has('range')) return;
  url.search = ''; url.hash = '';
  const name = url.href.replace(/index\.html$/, '');
  e.respondWith(caches.open(VERSION).then((c) => c.match(name)).then((hit) => hit || fetch(e.request)));
});
