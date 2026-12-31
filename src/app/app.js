/* Edison Deck Manager — UI. Reine Logik in logic.js (window.EdisonLogic). */
(function () {
  'use strict';
  var L = window.EdisonLogic, S = window.EdisonSprache, T = S.t;
  var CACHE_NAME = 'edison-deck-v44';
  var KARTEN = 'edison-karten-3'; // Bildspeicher, gleich wie in sw.js
  var PRESET_TOKENS = [15341822, 15341823, 44330099]; // Spielmarken, die Karten der fertigen Decks erzeugen
  var LS_DECKS = 'edison-decks-v1';
  var LS_ACTIVE = 'edison-active-deck-v1';
  var LS_UMZUG = 'edison-umzug-v1'; // Decks, die schon von bot.speedy-tools.info übernommen sind
  var PAGE = 60;

  var state = {
    cards: [], byId: {}, banMap: {}, banMeta: {}, presets: [],
    dataBase: null, isSample: false,
    decks: [], activeId: null,
    catalogShown: PAGE, catalogFiltered: [],
    hand: [], handRest: [], openPresetId: null
  };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 3400);
  }
  function uid() { return 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function activeDeck() {
    return state.decks.find(function (d) { return d.id === state.activeId; }) || state.decks[0] || null;
  }

  /* ---------- Decks speichern ---------- */
  function saveDecks() {
    try {
      localStorage.setItem(LS_DECKS, JSON.stringify(state.decks));
      localStorage.setItem(LS_ACTIVE, state.activeId || '');
    } catch (e) { toast(T('Lokales Speichern fehlgeschlagen: {0}', e.message)); }
  }
  function loadDecks() {
    try {
      state.decks = JSON.parse(localStorage.getItem(LS_DECKS) || '[]');
      state.activeId = localStorage.getItem(LS_ACTIVE) || null;
    } catch (e) { state.decks = []; }
    if (!Array.isArray(state.decks) || state.decks.length === 0) {
      var d = L.emptyDeck(T('Mein Edison-Deck')); d.id = uid();
      state.decks = [d]; state.activeId = d.id; saveDecks();
    }
    // Früher importierte Decks: Nummern anderer Bildfassungen auf die des Katalogs umstellen
    state.decks.forEach(function (d) {
      ['main', 'extra', 'side'].forEach(function (z) { if (Array.isArray(d[z])) d[z] = d[z].map(L.catalogId); });
    });
    if (!state.decks.some(function (d) { return d.id === state.activeId; })) state.activeId = state.decks[0].id;
  }
  function addDeck(deck, makeActive) {
    deck.id = uid(); deck.updatedAt = new Date().toISOString();
    state.decks.push(deck);
    if (makeActive !== false) { state.activeId = deck.id; clearHand(); }
    saveDecks(); renderAll();
    return deck;
  }

  /* ---------- Daten laden ----------
     src/data/catalog/, sonst src/data/sample/ (Beispieldaten, in der UI gekennzeichnet). */
  var CATALOG = './src/data/catalog/', SAMPLE = './src/data/sample/';
  function fetchJson(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(r.status + ' ' + url);
      return r.json();
    });
  }
  function loadData() {
    return fetchJson(CATALOG + 'cards.json').then(function (rawCards) {
      state.isSample = false; state.dataBase = CATALOG;
      return Promise.all([
        fetchJson(CATALOG + 'banlist.json').catch(function () { return null; }),
        fetchJson(CATALOG + 'presets.json').catch(function () { return null; }),
        fetchJson(CATALOG + 'cards-de.json').catch(function () { return null; }), // fehlt: Karten auf Englisch
        fetchJson(CATALOG + 'edison-errata.json').catch(function () { return null; }), // fehlt: heutige Texte
        fetchJson(CATALOG + 'begriffe-de.json').catch(function () { return null; }) // fehlt: Archetypen auf Englisch
      ]).then(function (r) {
        state.cards = L.normalizeCards(rawCards, r[2], r[3], r[4]);
        return r;
      });
    }).catch(function () {
      state.isSample = true; state.dataBase = SAMPLE;
      return Promise.all([
        fetchJson(SAMPLE + 'cards.json'), fetchJson(SAMPLE + 'banlist.json'), fetchJson(SAMPLE + 'presets.json')
      ]).then(function (r) {
        state.cards = L.normalizeCards(r[0]);
        return [r[1], r[2]];
      });
    }).then(function (pair) {
      var ban = L.normalizeBanlist(pair[0]);
      state.banMap = ban.map; state.banMeta = ban.meta;
      state.presets = L.normalizePresets(pair[1]);
      state.byId = L.cardsById(state.cards);
      var pill = $('dataStatus');
      if (state.isSample) {
        pill.textContent = T('⚠️ Dev-Beispieldaten ({0} erfundene Karten)', state.cards.length);
        pill.className = 'pill dev';
        $('devBanner').hidden = false;
      } else {
        pill.textContent = T('{0} Edison-Karten · {1} auf der Banlist · {2} Presets',
          S.num(state.cards.length), Object.keys(state.banMap).length, state.presets.length);
        pill.className = 'pill ok';
      }
    }).catch(function (err) {
      $('dataStatus').textContent = T('Fehler beim Laden der Daten: {0}', err.message);
      $('dataStatus').className = 'pill dev';
    });
  }

  /* ---------- Bilder mit Text-Fallback ---------- */
  // Das Bild liegt über dem Text; fehlt es (offline), entfernt es sich selbst
  function image(id) { return S.cardImage(id, './src/data/images/'); }
  function artHtml(card, cls) {
    var status = L.banStatusOf(card.id, state.banMap);
    var badge = status ? '<span class="badge ' + esc(status) + '">' + esc(L.banLabel(status)) + '</span>' : '';
    var stats = L.isMonster(card)
      ? (card.level != null ? T('Stufe {0}', card.level) + ' · ' : '') +
        (card.atk != null ? 'ATK ' + L.statLabel(card.atk) : '') + (card.def != null ? ' / DEF ' + L.statLabel(card.def) : '')
      : esc(L.label(card.race || card.type));
    return '<div class="' + cls + '" data-open-card="' + card.id + '" role="button" tabindex="0" aria-label="' + esc(T('Details: {0}', card.name)) + '">' +
      badge +
      (state.isSample ? '' : '<img alt="' + esc(card.name) + '" loading="lazy" onerror="this.remove()" src="' + image(card.id) + '">') +
      ('<div class="art-fallback"><strong>' + esc(card.name) + '</strong>' +
          esc(L.label(card.type)) + (card.attribute ? ' · ' + esc(L.label(card.attribute)) : '') + '<br>' + esc(stats) +
          '<br><span class="muted art-missing">' + T('Bild braucht Internet') + '</span></div>') +
      '</div>';
  }
  function thumbHtml(id) {
    var card = state.byId[id];
    return '<span class="zone-thumb zone-thumb-text" aria-hidden="true">' + esc(card ? card.name.slice(0, 2).toUpperCase() : '?') +
      (card && !state.isSample ? '<img alt="" loading="lazy" onerror="this.remove()" src="' + image(id) + '">' : '') + '</span>';
  }
  function presetCoverHtml(p) {
    var seen = {}, ids = [];
    p.main.concat(p.extra).forEach(function (id) {
      if (!seen[id] && window.EDISON_IMAGES && window.EDISON_IMAGES[String(id)]) {
        seen[id] = 1; if (ids.length < 5) ids.push(id);
      }
    });
    if (!ids.length) return '';
    return '<div class="preset-cover" aria-hidden="true">' + ids.map(function (id, i) {
      return '<img alt="" loading="lazy" style="--i:' + i + '" src="' + window.EDISON_IMAGES[String(id)] + '">';
    }).join('') + '</div>';
  }
  function cardSub(card) {
    var bits = [L.label(card.type)];
    if (card.attribute) bits.push(L.label(card.attribute));
    if (card.race && L.isMonster(card)) bits.push(L.label(card.race));
    if (card.level != null) bits.push(T('Stufe {0}', card.level));
    if (card.atk != null) bits.push(L.statLabel(card.atk) + '/' + L.statLabel(card.def));
    return bits.filter(Boolean).join(' · ');
  }

  /* ---------- Katalog ---------- */
  function populateFilterOptions() {
    function fill(id, values) {
      var sel = $(id), cur = sel.value;
      sel.innerHTML = '<option value="">' + T('Alle') + '</option>' +
        values.map(function (v) { return '<option value="' + esc(v) + '">' + esc(L.label(v)) + '</option>'; }).join('');
      sel.value = cur;
    }
    function uniq(key) {
      var s = {};
      state.cards.forEach(function (c) { if (c[key] !== '' && c[key] != null) s[c[key]] = 1; });
      return Object.keys(s).sort(function (a, b) { return L.label(a).localeCompare(L.label(b)); });
    }
    fill('fAttribute', uniq('attribute'));
    fill('fRace', uniq('race'));
    fill('fLevel', uniq('level').sort(function (a, b) { return a - b; }));
  }
  function currentFilters() {
    return {
      query: $('fQuery').value, type: $('fType').value, attribute: $('fAttribute').value,
      race: $('fRace').value, level: $('fLevel').value,
      atkMin: $('fAtk').value, defMin: $('fDef').value, ban: $('fBan').value
    };
  }
  function renderCatalog(resetPage) {
    if (resetPage) state.catalogShown = PAGE;
    var filtered = L.sortCards(L.filterCards(state.cards, currentFilters(), state.banMap),
      $('fSort').value === 'images' ? 'name' : $('fSort').value);
    if ($('fSort').value === 'images') {
      filtered.sort(function (a, b) {
        var ai = window.EDISON_IMAGES && window.EDISON_IMAGES[String(a.id)] ? 0 : 1;
        var bi = window.EDISON_IMAGES && window.EDISON_IMAGES[String(b.id)] ? 0 : 1;
        return ai - bi || a.name.localeCompare(b.name);
      });
    }
    state.catalogFiltered = filtered;
    $('catalogCount').textContent = T(filtered.length === 1 ? '{0} Karte' : '{0} Karten', S.num(filtered.length)) +
      (filtered.length > state.catalogShown ? T(' ({0} angezeigt)', state.catalogShown) : '');
    var deck = activeDeck();
    $('activeDeckNameCatalog').textContent = deck ? deck.name : '—';
    var grid = $('catalogGrid');
    grid.innerHTML = filtered.slice(0, state.catalogShown).map(function (card) {
      var extra = L.isExtraDeckCard(card);
      var copies = deck ? (L.countCopies(deck)[card.id] || 0) : 0;
      var limit = L.copyLimitOf(card.id, state.banMap);
      return '<article class="card-tile">' + artHtml(card, 'art') +
        '<div class="card-meta"><span class="name" data-open-card="' + card.id + '">' + esc(card.name) + '</span>' +
        '<span class="sub">' + esc(cardSub(card)) + '</span>' +
        '<span class="sub">' + T('Im Deck: {0}/{1}', copies, limit) + '</span></div>' +
        '<div class="card-actions">' +
        (extra ? '' : '<button class="btn small" data-add="main" data-id="' + card.id + '">+Main</button>') +
        (extra ? '<button class="btn small" data-add="extra" data-id="' + card.id + '">+Extra</button>' : '') +
        '<button class="btn small ghost" data-add="side" data-id="' + card.id + '">+Side</button>' +
        '</div></article>';
    }).join('') || '<p class="empty">' + T('Keine Karten mit diesen Filtern.') + '</p>';
    $('catalogMore').hidden = filtered.length <= state.catalogShown;
  }

  /* ---------- Kartendetails (Zoom schließbar: X + Tippen auf den Hintergrund) ---------- */
  var openedFrom = null; // dorthin kehrt der Tastaturfokus beim Schließen zurück
  function copiesText(n) { return T(n === 1 ? '{0} Kopie' : '{0} Kopien', n); }
  function openCard(id) {
    var card = state.byId[id];
    if (!card) { toast(T('Karte {0} ist nicht im geladenen Katalog.', id)); return; }
    var status = L.banStatusOf(card.id, state.banMap);
    var deck = activeDeck();
    var copies = deck ? (L.countCopies(deck)[card.id] || 0) : 0;
    var extra = L.isExtraDeckCard(card);
    // Name und Text der jeweils anderen Sprache stehen klein dabei
    var otherLang = S.lang === 'en' ? 'de' : 'en';
    var otherName = S.lang === 'en' ? card.nameDe : card.nameEn, otherDesc = S.lang === 'en' ? card.descDe : card.descEn;
    $('modalBody').innerHTML = '<div class="modal-body-grid">' + artHtml(card, 'modal-art') +
      '<div><h2 id="modalName">' + esc(card.name) + '</h2>' +
      (otherName !== card.name ? '<p class="hint" lang="' + otherLang + '">' + esc(otherName) + '</p>' : '') +
      '<dl class="kv">' +
      '<dt>' + T('Kartenart') + '</dt><dd>' + esc(L.label(card.type) || '—') + '</dd>' +
      (card.attribute ? '<dt>' + T('Eigenschaft') + '</dt><dd>' + esc(L.label(card.attribute)) + '</dd>' : '') +
      (card.race ? '<dt>' + T(L.isMonster(card) ? 'Typ' : 'Untertyp') + '</dt><dd>' + esc(L.label(card.race)) + '</dd>' : '') +
      (card.level != null ? '<dt>' + T('Stufe') + '</dt><dd>' + card.level + '</dd>' : '') +
      (card.atk != null ? '<dt>ATK / DEF</dt><dd>' + L.statLabel(card.atk) + ' / ' + L.statLabel(card.def) + '</dd>' : '') +
      (card.archetype ? '<dt>' + T('Archetyp') + '</dt><dd>' + esc(card.archetype) + '</dd>' : '') +
      '<dt>' + T('Banlist') + '</dt><dd>' + (status ? esc(L.banLabel(status)) + ' (max. ' + L.copyLimitOf(card.id, state.banMap) + ')' : T('Keine Beschränkung (max. 3)')) + '</dd>' +
      '<dt>Passcode</dt><dd>' + card.id + '</dd>' +
      '<dt>' + T('Im aktiven Deck') + '</dt><dd id="modalCopies" data-id="' + card.id + '">' + copiesText(copies) + '</dd></dl>' +
      '<div class="modal-desc">' + esc(card.desc || T('Kein Text verfügbar.')) + '</div>' +
      (card.edisonNote ? '<p class="edison-note"><strong>' + T('Edison (2010), anders als heute:') + '</strong> ' + esc(card.edisonNote) +
        (card.edisonSimToday ? ' <em>' + T('Der Simulator spielt hier noch die heutige Fassung.') + '</em>' : '') + '</p>' : '') +
      (otherDesc !== card.desc ? '<details class="modal-en"><summary>' + T('Englischer Text') + '</summary><div class="modal-desc" lang="' + otherLang + '">' + esc(otherDesc) + '</div></details>' : '') +
      '<div class="row wrap" style="margin-top:.8rem">' +
      (extra ? '<button class="btn" data-add="extra" data-id="' + card.id + '">+ Extra</button>'
             : '<button class="btn" data-add="main" data-id="' + card.id + '">+ Main</button>') +
      '<button class="btn ghost" data-add="side" data-id="' + card.id + '">+ Side</button>' +
      '</div></div></div>';
    openedFrom = { el: document.activeElement, id: card.id };
    $('cardModal').hidden = false;
    document.querySelector('.modal-close').focus({ preventScroll: true });
  }
  function closeCard() {
    if ($('cardModal').hidden) return;
    $('cardModal').hidden = true;
    // Nach +Main ist das Raster neu gezeichnet: dann die gleiche Karte im sichtbaren Bereich nehmen
    var back = openedFrom && (openedFrom.el.isConnected ? openedFrom.el
      : document.querySelector('.tab-panel:not([hidden]) [role=button][data-open-card="' + openedFrom.id + '"]'));
    if (back) back.focus({ preventScroll: true });
    openedFrom = null;
  }

  function openDialog(html, focusId) { // eigener Inhalt im Fenster der Kartendetails
    $('modalBody').innerHTML = html;
    openedFrom = { el: document.activeElement, id: 0 };
    $('cardModal').hidden = false;
    $(focusId).focus({ preventScroll: true });
  }

  /* ---------- Deck per Link teilen ---------- */
  function openShare() {
    var deck = activeDeck();
    if (!deck || !(deck.main.length + deck.extra.length + deck.side.length)) { toast(T('Das Deck ist leer.')); return; }
    var link = new URL('./', location.href).href + L.toDeckHash(deck);
    openDialog('<h2 id="modalName">' + T('Deck teilen') + '</h2><p>' + esc(deck.name) + '</p>' +
      '<div class="qr" role="img" aria-label="' + T('QR-Code mit dem Deck-Link') + '">' + window.EdisonQR.svg(link) + '</div>' +
      '<p class="hint">' + T('Mit der Kamera scannen oder den Link schicken. Das Deck steckt im Link selbst und wird nirgends hochgeladen.') + '</p>' +
      '<input id="shareLink" readonly aria-label="' + T('Deck-Link') + '" value="' + esc(link) + '">' +
      '<div class="row wrap" style="margin-top:.8rem"><button class="btn" id="shareCopy">' + T('Link kopieren') + '</button>' +
      (navigator.share ? '<button class="btn ghost" id="shareSend">' + T('Teilen …') + '</button>' : '') + '</div>', 'shareCopy');
    $('shareCopy').onclick = function () {
      function byHand() { $('shareLink').select(); toast(T('Kopieren fehlgeschlagen: Der Link ist markiert, kopiere ihn von Hand.')); }
      if (!navigator.clipboard) { byHand(); return; }
      navigator.clipboard.writeText(link).then(function () { toast(T('Link kopiert.')); }, byHand);
    };
    if ($('shareSend')) $('shareSend').onclick = function () {
      navigator.share({ title: deck.name, url: link }).catch(function () { /* abgebrochen */ });
    };
  }
  /* Umzug von bot.speedy-tools.info: Die alte Adresse schickt die dort gespeicherten Decks als #umzug=<base64url von
     {d: Decks, w: eigentlich aufgerufene Adresse}> mit (tools/alte-adresse.caddy). Jedes Deck kommt nur einmal an, auch
     wenn die alte Adresse öfter aufgerufen wird; hier gelöschte Decks kehren so nicht zurück. */
  function takeMoved() {
    if (location.hash.indexOf('#umzug=') !== 0) return;
    var code = location.hash.slice(7), next = '/';
    history.replaceState(null, '', location.pathname + location.search);
    try {
      var bytes = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
      var data = JSON.parse(new TextDecoder().decode(Uint8Array.from(bytes, function (c) { return c.charCodeAt(0); })));
      var seen = [];
      try { seen = JSON.parse(localStorage.getItem(LS_UMZUG) || '[]'); } catch (e) { /* neu anfangen */ }
      if (!Array.isArray(seen)) seen = [];
      var fresh = (Array.isArray(data.d) ? data.d : []).filter(function (d) {
        return d && d.name && d.id && seen.indexOf(String(d.id)) < 0;
      });
      if (fresh.length) {
        var decks = L.parseBackup(fresh);
        decks.forEach(function (d) {
          d.id = uid();
          ['main', 'extra', 'side'].forEach(function (z) { d[z] = d[z].map(L.catalogId); });
        });
        // Das leere Deck vom ersten Start hier wird nicht gebraucht
        var kept = state.decks.filter(function (d) { return d.main.length + d.extra.length + d.side.length; });
        state.decks = kept.concat(decks);
        if (!kept.some(function (d) { return d.id === state.activeId; })) state.activeId = decks[0].id;
        clearHand(); saveDecks(); renderAll();
        localStorage.setItem(LS_UMZUG, JSON.stringify(seen.concat(fresh.map(function (d) { return String(d.id); }))));
        toast(T(decks.length === 1 ? 'Backup wiederhergestellt: {0} Deck hinzugefügt.' : 'Backup wiederhergestellt: {0} Decks hinzugefügt.', decks.length));
      }
      var url = new URL(String(data.w || '/'), location.origin);
      if (url.origin === location.origin) next = url.pathname + url.search + url.hash;
    } catch (e) { toast(T('Import fehlgeschlagen: {0}', e.message)); return; }
    if (!/^\/(index\.html)?$/.test(next.split(/[?#]/)[0]) || next.indexOf('#') > 0) location.replace(next);
  }

  // Geteiltes Deck erst zeigen, dann auf Wunsch übernehmen
  function openShared() {
    if (location.hash.indexOf('#deck=') !== 0) return;
    var deck = L.parseDeckLink(location.hash);
    history.replaceState(null, '', location.pathname + location.search); // sonst erscheint es bei jedem Neuladen wieder
    if (!deck) { toast(T('Der Deck-Link ist unvollständig oder beschädigt.')); return; }
    var v = L.validateDeck(deck, state.byId, state.banMap);
    function list(title, ids) {
      return ids.length ? '<h3>' + title + ' (' + ids.length + ')</h3><ul class="shared-list">' + L.grouped(ids, state.byId).map(function (g) {
        return '<li>' + g.count + '× ' + esc(g.card ? g.card.name : T('Karte {0}', g.id)) + '</li>';
      }).join('') + '</ul>' : '';
    }
    openDialog('<h2 id="modalName">' + T('Geteiltes Deck') + '</h2><p><strong>' + esc(deck.name) + '</strong></p>' +
      '<p class="hint">' + (v.legal ? '✅ ' + T('Edison-legal.') : '⚠️ ' + problems(v)) + '</p>' +
      '<div class="row wrap"><button class="btn" id="sharedAdd">' + T('In meine Decks kopieren') + '</button>' +
      '<button class="btn ghost" data-close>' + T('Nicht übernehmen') + '</button></div>' +
      list('Main', deck.main) + list('Extra', deck.extra) + list('Side', deck.side), 'sharedAdd');
    $('sharedAdd').onclick = function () {
      closeCard(); addDeck(deck, true); switchTab('decks');
      toast(T('"{0}" ist jetzt in deinen Decks.', deck.name));
    };
  }

  /* ---------- Decks ---------- */
  function renderDeckSelect() {
    $('deckSelect').innerHTML = state.decks.map(function (d) {
      return '<option value="' + esc(d.id) + '"' + (d.id === state.activeId ? ' selected' : '') + '>' + esc(d.name) + '</option>';
    }).join('');
  }
  function zoneHtml(ids, zone) {
    var groups = L.grouped(ids, state.byId);
    if (!groups.length) return '<li class="empty">' + T('Leer — füge Karten aus dem Katalog hinzu.') + '</li>';
    return groups.map(function (g) {
      var name = g.card ? g.card.name : T('Karte {0} (nicht im Katalog)', g.id);
      var status = L.banStatusOf(g.id, state.banMap);
      return '<li>' + thumbHtml(g.id) + '<span class="copies">' + g.count + '×</span>' +
        '<span class="nm" role="button" tabindex="0" data-open-card="' + g.id + '">' + esc(name) +
        (status ? ' <span class="muted">(' + esc(L.banLabel(status)) + ')</span>' : '') + '</span>' +
        '<button class="mini" data-remove="' + zone + '" data-id="' + g.id + '" aria-label="' + T('Eine Kopie entfernen') + '">−</button>' +
        '<button class="mini" data-add="' + zone + '" data-id="' + g.id + '" aria-label="' + T('Eine Kopie hinzufügen') + '">+</button></li>';
    }).join('');
  }
  function barRow(label, value, max) {
    var pct = max ? Math.round(value / max * 100) : 0;
    return '<div class="bar-row"><span>' + esc(label) + '</span><span class="bar"><i style="width:' + pct + '%"></i></span><span>' + value + '</span></div>';
  }
  function renderStats(deck) {
    var s = L.deckStats(deck, state.byId);
    var html = '<h3>' + T('Kartenarten (Main)') + '</h3>' +
      ['Monster', 'Zauber', 'Falle'].map(function (k) { return barRow(T(k), s.kinds[k], Math.max(1, s.main)); }).join('') +
      '<h3>' + T('Stufenkurve der Monster') + '</h3>' +
      ['1-4', '5-6', '7+'].map(function (k) { return barRow(T('Stufe {0}', k), s.curve[k] || 0, Math.max(1, s.monsters)); }).join('') +
      '<p class="hint">' + T('Monster: {0}', s.monsters) + (s.avgLevel != null ? T(' · Durchschnittsstufe {0}', S.num(s.avgLevel)) : '') + '</p>';
    var attrs = Object.keys(s.attributes).sort(function (a, b) { return s.attributes[b] - s.attributes[a]; });
    if (attrs.length) html += '<h3>' + T('Eigenschaften') + '</h3>' + attrs.map(function (a) {
      return barRow(L.label(a), s.attributes[a], Math.max(1, s.monsters));
    }).join('');
    var races = Object.keys(s.races).sort(function (a, b) { return s.races[b] - s.races[a]; }).slice(0, 6);
    if (races.length) html += '<h3>' + T('Häufigste Typen') + '</h3>' + races.map(function (r) {
      return barRow(L.label(r), s.races[r], Math.max(1, s.monsters));
    }).join('');
    $('deckStats').innerHTML = html;
  }
  function renderOdds(deck) {
    var groups = L.grouped(deck.main, state.byId);
    var sel = $('oddsCard'), cur = sel.value;
    sel.innerHTML = groups.map(function (g) {
      return '<option value="' + g.id + '">' + esc(g.card ? g.card.name : T('Karte {0}', g.id)) + ' (' + g.count + '×)</option>';
    }).join('') || '<option value="">' + T('Main Deck leer') + '</option>';
    if (cur && groups.some(function (g) { return String(g.id) === cur; })) sel.value = cur;
    var g = groups.find(function (x) { return String(x.id) === sel.value; });
    if (!g || deck.main.length === 0) { $('oddsOut').textContent = ''; return; }
    function pct(p) { return S.num(p * 100, 1) + (S.lang === 'en' ? '%' : ' %'); }
    function fmt(hand) {
      var o = L.openingOdds(deck.main.length, g.count, hand);
      return T('{0} Karten auf der Hand: mindestens 1 Kopie {1} · genau: ', hand, pct(o.atLeast1)) + o.exactly.map(function (p, k) { return k + '→' + pct(p); }).join('  ');
    }
    $('oddsOut').textContent = fmt(5) + '\n' + fmt(6) +
      '\n' + T('(Main Deck mit {0} Karten, {1}× enthalten — hypergeometrisch, ohne Zurücklegen)', deck.main.length, g.count);
  }
  function problems(v) { return T(v.errors.length === 1 ? '{0} Problem' : '{0} Probleme', v.errors.length); }
  function renderDeck() {
    var deck = activeDeck();
    renderDeckSelect();
    if (!deck) return;
    var v = L.validateDeck(deck, state.byId, state.banMap);
    $('countMain').textContent = '(' + v.counts.main + '/40–60)';
    $('countExtra').textContent = '(' + v.counts.extra + '/15)';
    $('countSide').textContent = '(' + v.counts.side + '/15)';
    $('zoneMain').innerHTML = zoneHtml(deck.main, 'main');
    $('zoneExtra').innerHTML = zoneHtml(deck.extra, 'extra');
    $('zoneSide').innerHTML = zoneHtml(deck.side, 'side');
    var box = $('legality');
    if (v.legal) {
      box.className = 'legality ok';
      box.innerHTML = '✅ <strong>' + T('Edison-legales Deck') + '</strong> — Main ' + v.counts.main +
        ', Extra ' + v.counts.extra + ', Side ' + v.counts.side + '.';
    } else {
      box.className = 'legality bad';
      box.innerHTML = '⛔ <strong>' + T('Noch nicht legal') + '</strong> (' + problems(v) + '):<ul>' +
        v.errors.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul>';
    }
    renderStats(deck);
    renderOdds(deck);
    $('simMyDeck').textContent = deck.name + ' (Main ' + deck.main.length + ' / Extra ' + deck.extra.length + ' / Side ' + deck.side.length + ')' +
      T(v.legal ? ' — legal' : ' — ⚠️ nicht legal');
  }
  function mutateDeck(fn) {
    var deck = activeDeck(); if (!deck) return;
    fn(deck);
    deck.updatedAt = new Date().toISOString();
    saveDecks(); renderDeck(); renderCatalog(false);
    var shown = $('modalCopies'); // offene Kartenansicht mitzählen lassen
    if (shown) shown.textContent = copiesText(L.countCopies(deck)[shown.getAttribute('data-id')] || 0);
  }
  function addToDeck(id, zone) {
    var card = state.byId[id];
    var deck = activeDeck();
    if (!card || !deck) return;
    var check = L.canAdd(deck, card, zone, state.banMap);
    if (!check.ok) { toast(check.reason); return; }
    mutateDeck(function (d) { d[zone].push(Number(id)); });
    toast(card.name + ' → ' + { main: 'Main', extra: 'Extra', side: 'Side' }[zone] + ' Deck (' + (L.countCopies(activeDeck())[id] || 0) + '/' + L.copyLimitOf(id, state.banMap) + ')');
  }
  function removeFromDeck(id, zone) {
    mutateDeck(function (d) {
      var i = d[zone].lastIndexOf(Number(id));
      if (i >= 0) d[zone].splice(i, 1);
    });
  }

  /* ---------- Testhand ---------- */
  function renderHand() {
    $('handCards').innerHTML = state.hand.map(function (id) {
      var c = state.byId[id];
      return '<span class="hand-card" role="button" tabindex="0" data-open-card="' + id + '">' +
        (c && !state.isSample ? '<img alt="" onerror="this.remove()" src="' + image(id) + '">' : '') +
        '<span>' + esc(c ? c.name : T('Karte {0}', id)) + '</span></span>';
    }).join('') || '<span class="muted">' + T('Noch keine Hand gezogen.') + '</span>';
    $('handDraw').disabled = state.handRest.length === 0;
  }
  function clearHand() { state.hand = []; state.handRest = []; renderHand(); } // gehört zum vorher aktiven Deck
  function drawOpening(n) {
    var deck = activeDeck();
    if (!deck || deck.main.length < n) { toast(T('Main Deck zu klein, um {0} Karten zu ziehen.', n)); return; }
    var r = L.drawHand(deck.main, n);
    state.hand = r.hand; state.handRest = r.rest;
    renderHand();
  }

  /* ---------- download / import ---------- */
  function download(filename, text, type) {
    var blob = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function safeName(name) { return name.replace(/[^\wÄÖÜäöüß\- ]+/g, '').trim().replace(/\s+/g, '_') || 'deck'; }
  function importDeckText(text, sourceName) {
    var trimmed = String(text || '').trim();
    if (!trimmed) { toast(T('Nichts zu importieren.')); return; }
    try {
      if (trimmed[0] === '{' || trimmed[0] === '[') {
        var decks = L.parseBackup(trimmed);
        decks.forEach(function (d) { d.id = uid(); state.decks.push(d); });
        if (decks.length) state.activeId = state.decks[state.decks.length - 1].id;
        clearHand(); saveDecks(); renderAll();
        toast(T(decks.length === 1 ? 'Backup wiederhergestellt: {0} Deck hinzugefügt.' : 'Backup wiederhergestellt: {0} Decks hinzugefügt.', decks.length));
        return;
      }
      var deck = L.parseDeckLink(trimmed), unknown = [];
      if (deck) { /* Deck-Link */ }
      else if (/#main|#extra|!side/i.test(trimmed) || /^\d{5,}$/m.test(trimmed)) {
        deck = L.parseYdk(trimmed);
        if (sourceName) deck.name = sourceName.replace(/\.(ydk|txt)$/i, '');
      } else {
        var parsed = L.parseTextDeck(trimmed, state.cards);
        deck = parsed.deck; unknown = parsed.unknown;
      }
      addDeck(deck, true);
      var v = L.validateDeck(deck, state.byId, state.banMap);
      toast(T('"{0}" importiert (Main {1})', deck.name, deck.main.length) +
        (v.legal ? ' — legal ✅' : T(' — ⚠️ Legalitätsprobleme: {0}', v.errors.length)) +
        (unknown.length ? T(' · nicht erkannte Namen: {0}', unknown.join(', ')) : ''));
    } catch (e) { toast(T('Import fehlgeschlagen: {0}', e.message)); }
  }

  /* ---------- Presets ---------- */
  function renderPresets() {
    var list = $('presetList');
    if (!state.presets.length) {
      list.innerHTML = '<p class="empty">' + T('Keine Presets geladen (presets.json fehlt oder ist leer).') + '</p>';
      return;
    }
    list.innerHTML = state.presets.map(function (p) {
      var v = L.validateDeck(p, state.byId, state.banMap);
      return '<article class="preset">' + presetCoverHtml(p) + '<h3>' + esc(p.name) + '</h3>' +
        '<p class="hint">Main ' + p.main.length + ' · Extra ' + p.extra.length + ' · Side ' + p.side.length +
        (v.legal ? ' · ✅ legal' : ' · ⚠️ ' + problems(v)) + '</p>' +
        (p.source ? '<p class="hint">' + esc(T('Quelle: {0}', p.source)) + '</p>' : '') +
        (p.note ? '<p class="hint">' + esc(p.note) + '</p>' : '') +
        '<div class="row wrap">' +
        '<button class="btn small ghost" data-preset-open="' + esc(p.id) + '">' +
        T(state.openPresetId === p.id ? 'Schließen' : 'Öffnen') + '</button>' +
        '<button class="btn small" data-preset-copy="' + esc(p.id) + '">' + T('In meine Decks kopieren') + '</button>' +
        '<button class="btn small ghost" data-preset-ydk="' + esc(p.id) + '">' + T('.ydk exportieren') + '</button>' +
        '</div></article>' + (state.openPresetId === p.id ? '<div id="presetDetail"></div>' : '');
    }).join('');
    var open = state.presets.find(function (p) { return p.id === state.openPresetId; });
    if (!open) return;
    function readOnlyZone(title, ids) {
      var groups = L.grouped(ids, state.byId);
      return '<div class="zone"><h2>' + title + ' <span class="count">(' + ids.length + ')</span></h2><ul class="zone-list">' +
        (groups.map(function (g) {
          return '<li>' + thumbHtml(g.id) + '<span class="copies">' + g.count + '×</span><span class="nm" role="button" tabindex="0" data-open-card="' + g.id + '">' +
            esc(g.card ? g.card.name : T('Karte {0}', g.id)) + '</span></li>';
        }).join('') || '<li class="empty">' + T('Leer') + '</li>') + '</ul></div>';
    }
    var v = L.validateDeck(open, state.byId, state.banMap);
    $('presetDetail').innerHTML = '<h2 style="margin-top:1rem">' + esc(open.name) + '</h2>' +
      (v.legal ? '<p class="hint">✅ ' + T('Edison-legal.') + '</p>'
               : '<div class="legality bad">⚠️<ul>' + v.errors.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul></div>') +
      '<div class="zones">' + readOnlyZone('Main', open.main) + readOnlyZone('Extra', open.extra) + readOnlyZone('Side', open.side) + '</div>';
    $('simBotDeck').textContent = T('{0} spielbare Edison-Presets', state.presets.length);
  }

  /* ---------- offline / PWA ---------- */
  function shellUrls() {
    var images = S.lang === 'en'
      ? ['./src/data/images/en/images-1.js', './src/data/images/en/images-2.js', './src/data/images/en/images-3.js']
      : ['./src/data/images/images-1.js', './src/data/images/images-2.js', './src/data/images/images-3.js'];
    return images.concat(['./', './index.html', './src/app/styles.css', './src/app/sprache.js', './src/app/aktualisieren.js', './src/app/logic.js', './src/app/qr.js', './src/app/app.js',
      './manifest.webmanifest', './icon.svg',
      './src/simulator/index.html', './src/simulator/app.js', './src/simulator/style.css',
      './src/simulator/credits.html', './src/simulator/engine/edison-engine.js', './src/simulator/engine/bot.js', './src/simulator/engine/chain-mode.js',
      './src/simulator/vendor/ocgcore-wasm/index.js', './src/simulator/vendor/ocgcore-wasm/chunk-6GYI7QPM.js',
      './src/simulator/vendor/ocgcore-wasm/chunk-L5TW24SS.js',
      './src/simulator/vendor/ocgcore-wasm/ocgcore.sync-QT457TNR.js',
      './src/simulator/vendor/ocgcore-wasm/ocgcore.sync-VACWSK37.js',
      './src/data/engine/cards.json', './src/data/engine/scripts-1.json',
      './src/data/engine/scripts-2.json', './src/data/engine/scripts-3.json', './src/data/engine/scripts-edison.json',
      './src/data/engine/decks.json', './src/data/engine/banlist-2010-03.json',
      './src/data/engine/manifest.json']);
  }
  function dataUrls() {
    var base = state.dataBase || SAMPLE;
    var urls = [base + 'cards.json', base + 'banlist.json', base + 'presets.json'];
    return state.isSample ? urls : urls.concat(base + 'cards-de.json', base + 'edison-errata.json', base + 'begriffe-de.json');
  }
  function presetImageIds() {
    var s = {};
    state.presets.forEach(function (p) {
      p.main.concat(p.extra, p.side).forEach(function (id) { s[id] = 1; });
    });
    return Object.keys(s);
  }
  function prepareOffline() {
    var out = $('offlineOut');
    if (!('caches' in window)) { out.textContent = T('Cache Storage ist in diesem Browser/Kontext nicht verfügbar (HTTPS oder localhost erforderlich).'); return; }
    out.textContent = T('Cache wird vorbereitet…');
    caches.open(CACHE_NAME).then(function (cache) {
      var stats = { shellOk: 0, shellFail: 0, dataOk: 0, dataFail: 0, imgOk: 0, imgFail: 0 };
      function put(url, kind) {
        return fetch(url).then(function (r) {
          if (!r.ok) throw new Error(r.status);
          return cache.put(url, r);
        }).then(function () { stats[kind + 'Ok']++; })
          .catch(function () { stats[kind + 'Fail']++; });
      }
      var jobs = shellUrls().map(function (u) { return put(u, 'shell'); })
        .concat(dataUrls().map(function (u) { return put(u, 'data'); }));
      jobs.push(caches.open(KARTEN).then(function (images) {
        return Promise.all(PRESET_TOKENS.map(function (id) {
          var url = S.cardImage(id, './src/data/images/');
          return images.match(url).then(function (hit) { return hit || images.add(url); });
        }));
      }).catch(function () { /* ohne Bild erscheint das Symbol */ }));
      return Promise.all(jobs).then(function () {
        // Preset-Bilder stecken in images-*.js; hier nur zählen
        var ids = presetImageIds();
        return ids.reduce(function (chain, id) {
          return chain.then(function () {
            stats[window.EDISON_IMAGES && window.EDISON_IMAGES[id] ? 'imgOk' : 'imgFail']++;
          });
        }, Promise.resolve()).then(function () { return stats; });
      });
    }).then(function (stats) {
      out.textContent = T('Vorbereitung abgeschlossen.') + '\n' +
        T('• App (shell): {0} Dateien im Cache', stats.shellOk) + (stats.shellFail ? T(' ({0} fehlen)', stats.shellFail) : '') + '\n' +
        T('• Daten ({0}): {1}/{2} Dateien', state.isSample ? T('Dev-Beispieldaten') : state.dataBase, stats.dataOk, dataUrls().length) + (stats.dataFail ? T(' ({0} fehlen)', stats.dataFail) : '') + '\n' +
        T('• Preset-Bilder: {0} eingebettet/im Cache, {1} nicht gefunden (dafür wird der Text-Fallback verwendet).', stats.imgOk, stats.imgFail) + '\n' +
        T('Jetzt: Zum Home-Bildschirm hinzufügen und dann im Flugmodus testen.');
    }).catch(function (e) { out.textContent = T('Vorbereitung fehlgeschlagen: {0}', e.message); });
  }
  function verifyOffline() {
    var out = $('offlineOut');
    if (!('caches' in window)) { out.textContent = T('Cache Storage ist in diesem Browser/Kontext nicht verfügbar (HTTPS oder localhost erforderlich).'); return; }
    caches.keys().then(function (names) {
      return Promise.all(names.map(function (name) {
        return caches.open(name).then(function (c) { return c.keys(); }).then(function (keys) {
          var cats = { shell: 0, data: 0, images: 0, other: 0 };
          keys.forEach(function (req) {
            var u = req.url;
            if (/\.webp($|\?)|\/images\/(en\/)?images-\d\.js/.test(u)) cats.images++;
            else if (/(cards|cards-de|edison-errata|begriffe-de|banlist|presets)\.json/.test(u)) cats.data++;
            else if (/\.(html|css|js|webmanifest|svg|png)($|\?)|\/$/.test(u)) cats.shell++;
            else cats.other++;
          });
          return { name: name, total: keys.length, cats: cats };
        });
      }));
    }).then(function (rows) {
      if (!rows.length) { out.textContent = T('Kein Cache vorhanden. Tippe auf „Offline vorbereiten“ (HTTPS/localhost und aktiver Service Worker erforderlich).'); return; }
      var lines = rows.map(function (r) {
        return T('Cache "{0}": {1} Einträge — App {2}, Daten {3}, Bilddateien {4}, Sonstiges {5}.',
          r.name, r.total, r.cats.shell, r.cats.data, r.cats.images, r.cats.other);
      });
      var sw = ('serviceWorker' in navigator && navigator.serviceWorker.controller)
        ? T('Service Worker: aktiv und steuert diese Seite ✅')
        : T('Service Worker: steuert diese Seite nicht (erster Aufruf? Neu laden – oder unsicherer Kontext).');
      var est = (navigator.storage && navigator.storage.estimate)
        ? navigator.storage.estimate().then(function (e) {
            return '\n' + T('Belegter Speicher (geschätzt): {0} MB', S.num((e.usage || 0) / 1048576, 1)) +
              (e.quota ? T(' von ~{0} MB verfügbar', S.num(e.quota / 1048576, 0)) : '') + '.';
          })
        : Promise.resolve('');
      return est.then(function (extra) { out.textContent = lines.join('\n') + '\n' + sw + extra; });
    }).catch(function (e) { out.textContent = T('Prüfung fehlgeschlagen: {0}', e.message); });
  }

  /* ---------- Events ---------- */
  function switchTab(name) {
    document.querySelectorAll('.tabs [data-tab]').forEach(function (b) {
      b.setAttribute('aria-selected', b.getAttribute('data-tab') === name ? 'true' : 'false');
    });
    ['katalog', 'decks', 'preset', 'simulator', 'offline'].forEach(function (t) {
      $('tab-' + t).hidden = t !== name;
    });
    window.scrollTo(0, 0);
  }
  function renderAll() { renderCatalog(false); renderDeck(); renderPresets(); }

  function wire() {
    document.querySelectorAll('.tabs [data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { switchTab(b.getAttribute('data-tab')); });
    });
    ['fQuery', 'fType', 'fAttribute', 'fRace', 'fLevel', 'fAtk', 'fDef', 'fBan', 'fSort'].forEach(function (id) {
      // Textfelder nur über 'input': 'change' käme beim Verlassen und würde das Raster
      // zwischen mousedown und mouseup ersetzen, der erste Klick auf eine Karte ginge verloren.
      $(id).addEventListener($(id).tagName === 'SELECT' ? 'change' : 'input', function () { renderCatalog(true); });
    });
    $('filters').addEventListener('submit', function (e) { e.preventDefault(); });
    $('fReset').addEventListener('click', function () {
      ['fQuery', 'fType', 'fAttribute', 'fRace', 'fLevel', 'fAtk', 'fDef', 'fBan'].forEach(function (id) { $(id).value = ''; });
      $('fSort').value = 'images'; renderCatalog(true);
    });
    $('catalogMore').addEventListener('click', function () {
      state.catalogShown += PAGE; renderCatalog(false);
    });

    document.querySelectorAll('.topbar [data-lang]').forEach(function (b) {
      b.addEventListener('click', function () {
        // Nach dem Neuladen im selben Bereich weitermachen
        try { sessionStorage.setItem('edison-tab', document.querySelector('.tabs [aria-selected=true]').getAttribute('data-tab')); } catch (e) { /* egal */ }
        S.set(b.getAttribute('data-lang'));
      });
    });

    document.body.addEventListener('click', function (e) {
      var add = e.target.closest('[data-add]');
      if (add && !add.disabled) { addToDeck(Number(add.getAttribute('data-id')), add.getAttribute('data-add')); return; }
      var rem = e.target.closest('[data-remove]');
      if (rem) { removeFromDeck(Number(rem.getAttribute('data-id')), rem.getAttribute('data-remove')); return; }
      var open = e.target.closest('[data-open-card]');
      if (open) { openCard(Number(open.getAttribute('data-open-card'))); return; }
      var pOpen = e.target.closest('[data-preset-open]');
      if (pOpen) {
        var pid = pOpen.getAttribute('data-preset-open');
        state.openPresetId = state.openPresetId === pid ? null : pid;
        // Beim Neuzeichnen bleibt der angetippte Knopf an seiner Stelle, die Liste klappt darunter auf
        var before = pOpen.getBoundingClientRect().top;
        renderPresets();
        var again = document.querySelector('[data-preset-open="' + CSS.escape(pid) + '"]');
        if (again) { window.scrollBy(0, again.getBoundingClientRect().top - before); again.focus({ preventScroll: true }); }
        return;
      }
      var pCopy = e.target.closest('[data-preset-copy]');
      if (pCopy) {
        var p = state.presets.find(function (x) { return x.id === pCopy.getAttribute('data-preset-copy'); });
        if (p) { addDeck(L.cloneDeck(p, T('{0} (Kopie)', p.name)), true); toast(T('Preset in deine Decks kopiert.')); switchTab('decks'); }
        return;
      }
      var pYdk = e.target.closest('[data-preset-ydk]');
      if (pYdk) {
        var p2 = state.presets.find(function (x) { return x.id === pYdk.getAttribute('data-preset-ydk'); });
        if (p2) download(safeName(p2.name) + '.ydk', L.toYdk(p2));
        return;
      }
      if (e.target.closest('[data-close]')) closeCard();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeCard();
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button][data-open-card]')) {
        e.preventDefault(); openCard(Number(e.target.getAttribute('data-open-card')));
      }
    });

    $('deckSelect').addEventListener('change', function () {
      state.activeId = $('deckSelect').value; saveDecks();
      clearHand();
      renderDeck(); renderCatalog(false);
    });
    $('deckNew').addEventListener('click', function () {
      var name = prompt(T('Name des neuen Decks:'), T('Edison-Deck {0}', state.decks.length + 1));
      if (name) addDeck(L.emptyDeck(name.trim()), true);
    });
    $('deckDuplicate').addEventListener('click', function () {
      var d = activeDeck(); if (d) addDeck(L.cloneDeck(d, T('{0} (Kopie)', d.name)), true);
    });
    $('deckRename').addEventListener('click', function () {
      var d = activeDeck(); if (!d) return;
      var name = prompt(T('Neuer Name:'), d.name);
      if (name && name.trim()) mutateDeck(function (x) { x.name = name.trim(); });
    });
    $('deckDelete').addEventListener('click', function () {
      var d = activeDeck(); if (!d) return;
      if (state.decks.length === 1) { toast(T('Das ist dein einziges Deck: Erstelle erst ein anderes, bevor du es löschst.')); return; }
      if (!confirm(T('"{0}" löschen? (Erstelle ein JSON-Backup, wenn du es behalten möchtest)', d.name))) return;
      state.decks = state.decks.filter(function (x) { return x.id !== d.id; });
      state.activeId = state.decks[0].id; clearHand(); saveDecks(); renderAll();
    });

    $('hand5').addEventListener('click', function () { drawOpening(5); });
    $('hand6').addEventListener('click', function () { drawOpening(6); });
    $('handDraw').addEventListener('click', function () {
      if (state.handRest.length) { state.hand.push(state.handRest.shift()); renderHand(); }
    });
    $('oddsCard').addEventListener('change', function () { renderOdds(activeDeck()); });

    $('exportYdk').addEventListener('click', function () {
      var d = activeDeck(); if (d) download(safeName(d.name) + '.ydk', L.toYdk(d));
    });
    $('exportText').addEventListener('click', function () {
      var d = activeDeck(); if (d) download(safeName(d.name) + '.txt', L.toTextDeck(d, state.byId));
    });
    $('copyText').addEventListener('click', function () {
      var d = activeDeck(); if (!d) return;
      var text = L.toTextDeck(d, state.byId);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { toast(T('Liste in die Zwischenablage kopiert.')); },
          function () { $('importText').value = text; toast(T('Kopieren fehlgeschlagen: Der Text steht jetzt im Importfeld.')); });
      } else { $('importText').value = text; toast(T('Der Text steht jetzt im Importfeld (kopiere ihn von dort).')); }
    });
    $('shareDeck').addEventListener('click', openShare);
    $('importPaste').addEventListener('click', function () {
      importDeckText($('importText').value, null);
    });
    function readFile(input, cb) {
      var f = input.files && input.files[0];
      if (!f) return;
      f.text().then(function (text) { cb(text, f.name); })
        .catch(function (e) { toast(T('Datei konnte nicht gelesen werden: {0}', e.message)); });
      input.value = '';
    }
    $('importFile').addEventListener('change', function () {
      readFile($('importFile'), function (text, name) { importDeckText(text, name); });
    });
    $('backupExport').addEventListener('click', function () {
      download('edison-decks-backup.json', JSON.stringify(L.makeBackup(state.decks), null, 2), 'application/json');
    });
    $('backupImport').addEventListener('change', function () {
      readFile($('backupImport'), function (text) { importDeckText(text, null); });
    });

    window.EdisonUpdate.reportLink($('reportBug'));
    $('offlinePrepare').addEventListener('click', prepareOffline);
    $('offlineVerify').addEventListener('click', verifyOffline);
  }

  /* ---------- Start ---------- */
  loadDecks();
  wire();
  try {
    var lastTab = sessionStorage.getItem('edison-tab');
    sessionStorage.removeItem('edison-tab');
    if (lastTab && $('tab-' + lastTab)) switchTab(lastTab);
  } catch (e) { /* egal */ }
  renderHand();
  loadData().then(function () {
    populateFilterOptions();
    renderAll();
    takeMoved();
    openShared();
    window.addEventListener('hashchange', function () { takeMoved(); openShared(); }); // Link angetippt, während die App offen ist
  });
  $('updateReload').addEventListener('click', function () { location.reload(); });
  window.EdisonUpdate.watch(function () { $('updateBar').hidden = false; });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    // Bis v14 lag der Simulator unter simulator/public/: dessen alten Offline-Speicher abmelden
    navigator.serviceWorker.getRegistrations().then(function (regs) {
      regs.forEach(function (r) { if (/\/simulator\/public\/$/.test(r.scope)) r.unregister(); });
    }).catch(function () {});
    navigator.serviceWorker.register('./sw.js').catch(function (e) {
      console.warn('Service Worker nicht registriert:', e.message);
    });
  }
})();
