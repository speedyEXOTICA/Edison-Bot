// Offline-Betrieb des Edison-Simulators: Precache für UI, WASM-Engine, Karten-/Skriptdaten (Chunks) und Preset-Bilder.
const CACHE = 'edison-sim-v41';
const KARTEN = 'edison-karten-3'; // gleich wie in ../../sw.js
const ASSETS = [
  './', '../app/sprache.js', '../app/logic.js', '../app/aktualisieren.js', 'index.html', 'app.js', 'style.css', 'credits.html',
  'engine/edison-engine.js', 'engine/bot.js', 'engine/profi.js', 'engine/chain-mode.js',
  '../data/engine/cards.json', '../data/catalog/cards-de.json', '../data/catalog/edison-errata.json', '../data/catalog/begriffe-de.json', '../data/engine/scripts-edison.json', '../data/engine/scripts-1.json', '../data/engine/scripts-2.json', '../data/engine/scripts-3.json',
  '../data/engine/decks.json', '../data/engine/banlist-2010-03.json', '../data/engine/manifest.json',
  'vendor/ocgcore-wasm/index.js',
  'vendor/ocgcore-wasm/chunk-6GYI7QPM.js',
  'vendor/ocgcore-wasm/chunk-L5TW24SS.js',
  'vendor/ocgcore-wasm/ocgcore.sync-QT457TNR.js',
  'vendor/ocgcore-wasm/ocgcore.sync-VACWSK37.js',
  '../data/images/images-1.js', '../data/images/images-2.js', '../data/images/images-3.js',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) =>
    Promise.all(ASSETS.map((u) => fetch(u, { cache: 'reload' }).then((r) => { if (r.ok) return c.put(u, r); }).catch(() => {})))
  ).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) =>
    Promise.all(ks.filter((k) => (k !== CACHE && k.startsWith('edison-sim')) || (k !== KARTEN && k.startsWith('edison-karten'))).map((k) => caches.delete(k)))
  ).then(() => self.clients.claim()));
});
// Zuerst der eigene Speicher: caches.match allein fände auch alte Dateien im Speicher des Deck Managers
const find = async (req) => (await (await caches.open(CACHE)).match(req, { ignoreSearch: true })) || caches.match(req, { ignoreSearch: true });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  // Einzelne Kartenbilder: gemeinsamer Speicher mit dem Deck Manager, bleibt bei Updates erhalten
  if (new URL(e.request.url).pathname.includes('/images/karten/')) {
    e.respondWith(caches.open(KARTEN).then(async (c) => {
      const hit = await c.match(e.request); if (hit) return hit;
      const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r;
    }).catch(() => new Response('', { status: 504 })));
    return;
  }
  e.respondWith(find(e.request).then((hit) => hit || fetch(e.request).then((r) => {
    if (r.ok && new URL(e.request.url).origin === self.location.origin) {
      const copy = r.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
    }
    return r;
  })));
});
