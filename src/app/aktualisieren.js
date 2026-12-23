/* Neue Fassung sofort zeigen: Hat ein neuer Service Worker übernommen, lädt die Seite einmal neu.
   Hat jemand die Seite schon benutzt, wird nichts unterbrochen, sondern onReady aufgerufen. */
(function (root) {
  'use strict';
  root.EdisonUpdate = {
    ready: false, // neue Fassung liegt bereit, die Seite zeigt noch die alte
    watch: function (onReady) {
      if (!('serviceWorker' in navigator)) return;
      var sw = navigator.serviceWorker, controlled = !!sw.controller, touched = false;
      ['pointerdown', 'keydown'].forEach(function (type) {
        document.addEventListener(type, function () { touched = true; }, { once: true, capture: true });
      });
      sw.addEventListener('controllerchange', function () {
        if (!controlled) { controlled = true; return; } // erster Besuch, nichts Altes zu ersetzen
        if (!touched) { location.reload(); return; }
        root.EdisonUpdate.ready = true;
        if (onReady) onReady();
      });
      // Eine App vom Home-Bildschirm bleibt oft tagelang offen: beim Zurückkehren nachsehen
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState !== 'visible') return;
        sw.getRegistration().then(function (r) { return r && r.update(); }).catch(function () { /* offline */ });
      });
    }
  };

  // „Fehler melden“: öffnet das Formular auf GitHub, Version und Browser sind schon eingetragen.
  // Gesendet wird erst, wenn die Person es dort selbst abschickt.
  var FORM = 'https://github.com/speedyEXOTICA/Edison-Bot/issues/new?template=fehler.yml';
  root.EdisonUpdate.reportLink = function (a) {
    a.href = FORM; a.target = '_blank'; a.rel = 'noopener';
    var stores = 'caches' in root ? caches.keys().catch(function () { return []; }) : Promise.resolve([]);
    stores.then(function (names) {
      var version = names.filter(function (n) { return /^edison-(deck|sim)-v/.test(n); }).join(', ');
      a.href = FORM + '&version=' + encodeURIComponent(version || 'online') + '&geraet=' + encodeURIComponent(navigator.userAgent);
    });
  };
})(window);
