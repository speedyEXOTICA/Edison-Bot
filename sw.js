/* Edison Deck Manager — service worker.
   Cache-first für App/Bilder (offline-first), network-first mit
   Cache-Fallback für die Daten-JSONs, damit ein Datenupdate bei bestehender
   Verbindung ankommt, die App aber trotzdem offline startet.
   CACHE_NAME bei jedem Release der App erhöhen. */
'use strict';
var CACHE_NAME = 'edison-deck-v41';
// Einzelne Kartenbilder: bleiben bei Updates erhalten. Nur erhöhen (hier und in src/simulator/sw.js), wenn sich Bilder geändert haben
var KARTEN = 'edison-karten-3';
var SHELL = [
  './', './index.html', './src/app/styles.css', './src/app/sprache.js', './src/app/aktualisieren.js', './src/app/logic.js', './src/app/qr.js', './src/app/app.js',
  './manifest.webmanifest', './icon.svg', './src/data/images/images-1.js', './src/data/images/images-2.js', './src/data/images/images-3.js',
  './src/simulator/index.html', './src/simulator/app.js', './src/simulator/style.css', './src/simulator/credits.html',
  './src/simulator/engine/edison-engine.js', './src/simulator/engine/bot.js', './src/simulator/engine/profi.js', './src/simulator/engine/chain-mode.js',
  './src/simulator/vendor/ocgcore-wasm/chunk-6GYI7QPM.js',
  './src/simulator/vendor/ocgcore-wasm/chunk-L5TW24SS.js',
  './src/simulator/vendor/ocgcore-wasm/index.js',
  './src/simulator/vendor/ocgcore-wasm/ocgcore.sync-QT457TNR.js',
  './src/simulator/vendor/ocgcore-wasm/ocgcore.sync-VACWSK37.js',
  './src/data/engine/cards.json', './src/data/engine/scripts-1.json', './src/data/engine/scripts-2.json', './src/data/engine/scripts-3.json', './src/data/engine/scripts-edison.json', './src/data/engine/manifest.json',
  './src/data/engine/decks.json', './src/data/engine/banlist-2010-03.json'
];
var EN_IMAGES = ['./src/data/images/en/images-1.js', './src/data/images/en/images-2.js', './src/data/images/en/images-3.js'];
/* Kartendaten; die Beispieldaten greifen nur, wenn der Katalog fehlt. */
var DATA = [
  './src/data/catalog/cards.json', './src/data/catalog/cards-de.json', './src/data/catalog/edison-errata.json', './src/data/catalog/begriffe-de.json',
  './src/data/catalog/banlist.json', './src/data/catalog/presets.json',
  './src/data/sample/cards.json', './src/data/sample/banlist.json', './src/data/sample/presets.json'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    // Wer die englischen Bilder schon gespeichert hat, bekommt sie auch für die neue Fassung
    Promise.all([caches.open(CACHE_NAME), caches.match(EN_IMAGES[0])]).then(function (r) {
      var cache = r[0];
      return Promise.all(SHELL.concat(DATA, r[1] ? EN_IMAGES : []).map(function (url) {
        // am Browsercache vorbei, sonst landen beim Update alte Dateien im neuen Cache
        return fetch(url, { cache: 'reload' }).then(function (res) {
          if (res.ok) return cache.put(url, res);
        }).catch(function () { /* fehlt: ok, Fallback zur Laufzeit */ });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names.filter(function (n) {
        // Der Simulator räumt selbst auf; nur seine Speicher von der alten Adresse (bis v13) müssen hier weg
        var sim = /^edison-sim-v(\d+)$/.exec(n);
        return sim ? +sim[1] < 14 : (n !== CACHE_NAME && n.indexOf('edison-deck') === 0) || (n !== KARTEN && n.indexOf('edison-karten') === 0);
      })
        .map(function (n) { return caches.delete(n); }));
    }).then(function () { return self.clients.claim(); })
  );
});

// Zuerst der eigene Speicher: caches.match allein fände auch alte Dateien im Speicher des Simulators
function find(req) {
  return caches.open(CACHE_NAME).then(function (c) { return c.match(req, { ignoreSearch: true }); })
    .then(function (hit) { return hit || caches.match(req, { ignoreSearch: true }); });
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // kein Cross-Origin-Caching

  // Einzelne Kartenbilder: eigener Speicher, unabhängig von der App-Version
  if (/\/images\/karten\//.test(url.pathname)) {
    event.respondWith(caches.open(KARTEN).then(function (c) {
      return c.match(req).then(function (hit) {
        return hit || fetch(req).then(function (res) { if (res.ok) c.put(req, res.clone()); return res; });
      });
    }).catch(function () { return new Response('', { status: 504 }); }));
    return;
  }

  var isData = /\/(cards|cards-de|edison-errata|begriffe-de|banlist|presets)\.json$/.test(url.pathname);
  if (isData) {
    // network-first: frische Daten bei Verbindung, sonst Cache
    event.respondWith(
      fetch(req).then(function (res) {
        if (res.ok) {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () {
        return find(req).then(function (hit) {
          return hit || new Response('{"error":"offline, Daten nicht im Cache"}',
            { status: 504, headers: { 'Content-Type': 'application/json' } });
        });
      })
    );
    return;
  }

  // Shell + Preset-Bilder: cache-first, dann Netzwerk (und im Cache speichern)
  event.respondWith(
    find(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res.ok && (/\.(webp|png|svg|css|js|html|webmanifest)$/.test(url.pathname) || url.pathname.endsWith('/'))) {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () {
        if (req.mode === 'navigate') return caches.match('./index.html');
        return new Response('', { status: 504 });
      });
    })
  );
});
