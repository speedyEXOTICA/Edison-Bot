/* Edison Deck Manager — reine Logik (Browser + Node).
   Kein Zugriff auf DOM/localStorage/Netzwerk: alles mit node --test testbar. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    require('./sprache.js');
    module.exports = factory(globalThis.EdisonSprache);
  } else root.EdisonLogic = factory(root.EdisonSprache);
})(typeof self !== 'undefined' ? self : this, function (S) {
  'use strict';
  var T = S.t;

  var LIMITS = { mainMin: 40, mainMax: 60, extraMax: 15, sideMax: 15, copiesMax: 3 };

  /* ---------- Eingabedaten normalisieren ---------- */

  // cards.json: Array (vereinbartes Format) oder {cards:[...]} / {data:[...]}
  // de (optional): cards-de.json {passcode: [Name, Text]}; Englisch bleibt in nameEn/descEn
  // errata (optional): edison-errata.json, Kartentexte mit der Wirkung von 2010
  // terms (optional): begriffe-de.json, deutsche Archetypen; Englisch bleibt in archetypeEn
  // name/desc/archetype stehen in der gewählten Sprache, …De und …En immer in ihrer
  function normalizeCards(raw, de, errata, terms) {
    de = de || {}; errata = errata || {};
    var archetypes = (terms && terms.archetypen) || {};
    var en = S.lang === 'en';
    var arr = Array.isArray(raw) ? raw : (raw && (raw.cards || raw.data)) || [];
    return arr.filter(function (c) { return c && c.id != null && c.name; }).map(function (c) {
      var g = de[c.id] || [], old = errata[c.id] || {};
      var nameDe = g[0] || String(c.name), descEn = old.en || c.desc || '', descDe = old.de || g[1] || c.desc || '';
      var archetypeEn = c.archetype || '', archetypeDe = archetypes[c.archetype] || archetypeEn;
      return {
        id: Number(c.id),
        name: en ? String(c.name) : nameDe,
        nameEn: String(c.name), nameDe: nameDe,
        type: c.type || '',
        frameType: c.frameType || '',
        attribute: c.attribute || '',
        race: c.race || '',
        level: (c.level == null ? null : Number(c.level)),
        atk: (c.atk == null ? null : Number(c.atk)),
        def: (c.def == null ? null : Number(c.def)),
        desc: en ? descEn : descDe,
        descEn: descEn, descDe: descDe,
        edisonNote: (en && old.noteEn) || old.note || '', edisonText: old.de || '', edisonSimToday: !!old.simToday,
        archetype: en ? archetypeEn : archetypeDe, archetypeEn: archetypeEn, archetypeDe: archetypeDe
      };
    });
  }

  function cardsById(cards) {
    var m = {};
    (cards || []).forEach(function (c) { m[c.id] = c; });
    return m;
  }

  var BAN_ALIASES = {
    forbidden: 'Forbidden', banned: 'Forbidden', forb: 'Forbidden', '0': 'Forbidden',
    limited: 'Limited', limit: 'Limited', '1': 'Limited',
    semilimited: 'Semi-Limited', 'semi-limited': 'Semi-Limited', semi: 'Semi-Limited', '2': 'Semi-Limited',
    unlimited: null, '3': null
  };
  function canonBanStatus(s) {
    if (s == null) return null;
    var k = String(s).trim().toLowerCase().replace(/[\s_]+/g, '');
    if (k === 'semilimited') return 'Semi-Limited';
    return BAN_ALIASES[k] !== undefined ? BAN_ALIASES[k] : BAN_ALIASES[String(s).trim().toLowerCase()];
  }

  /* banlist.json — akzeptierte Formate:
     {forbidden:[id],limited:[id],semiLimited:[id]}   (auch Forbidden/Limited/Semi-Limited)
     {id:"Forbidden", ...}                              Map Passcode->Status
     [{id, status|banStatus|limit}, ...]
     {cards:[...]} / {banlist:{...}} als Wrapper
     Liefert { map: {id:'Forbidden'|'Limited'|'Semi-Limited'}, meta:{...} } */
  function normalizeBanlist(raw) {
    var map = {}, meta = {};
    if (!raw) return { map: map, meta: meta };
    var src = raw.banlist || raw.cards || raw;
    ['format', 'name', 'date', 'source', 'note'].forEach(function (k) {
      if (raw[k] != null) meta[k] = raw[k];
    });
    function put(id, status) {
      var st = canonBanStatus(status);
      var n = Number(id);
      if (st && isFinite(n)) map[n] = st;
    }
    if (Array.isArray(src)) {
      src.forEach(function (e) {
        if (e && e.id != null) put(e.id, e.status != null ? e.status : (e.banStatus != null ? e.banStatus : e.limit));
      });
    } else if (typeof src === 'object') {
      var bucketKeys = {
        forbidden: 'Forbidden', banned: 'Forbidden',
        limited: 'Limited',
        semilimited: 'Semi-Limited', 'semi-limited': 'Semi-Limited', semiLimited: 'Semi-Limited'
      };
      var sawBucket = false;
      Object.keys(src).forEach(function (k) {
        var norm = k.toLowerCase().replace(/[\s_]+/g, '');
        var status = bucketKeys[k] || bucketKeys[norm];
        if (status && Array.isArray(src[k])) {
          sawBucket = true;
          src[k].forEach(function (id) {
            // Elemente können Passcodes oder Objekte {id,...} sein
            put(id && typeof id === 'object' ? id.id : id, status);
          });
        }
      });
      if (!sawBucket) {
        Object.keys(src).forEach(function (k) {
          if (/^\d+$/.test(k)) {
            var v = src[k];
            put(k, v && typeof v === 'object' ? (v.status != null ? v.status : v.limit) : v);
          }
        });
      }
    }
    return { map: map, meta: meta };
  }

  // Deutsche Anzeige der englischen Datenwerte (type/race/attribute)
  var LABELS = {
    DARK: 'FINSTERNIS', LIGHT: 'LICHT', EARTH: 'ERDE', WATER: 'WASSER', FIRE: 'FEUER', WIND: 'WIND', DIVINE: 'GÖTTLICH',
    Beast: 'Ungeheuer', 'Beast-Warrior': 'Ungeheuer-Krieger', Dinosaur: 'Dinosaurier', 'Divine-Beast': 'Göttliches Ungeheuer',
    Dragon: 'Drache', Fairy: 'Fee', Fiend: 'Unterweltler', Fish: 'Fisch', Insect: 'Insekt', Machine: 'Maschine',
    Plant: 'Pflanze', Psychic: 'Psi', Reptile: 'Reptil', Rock: 'Fels', 'Sea Serpent': 'Seeschlange',
    Spellcaster: 'Hexer', Thunder: 'Donner', Warrior: 'Krieger', 'Winged Beast': 'Geflügeltes Ungeheuer',
    Continuous: 'Permanent', Counter: 'Konter', Equip: 'Ausrüstung', Field: 'Spielfeld', 'Quick-Play': 'Schnell',
    'Spell Card': 'Zauberkarte', 'Trap Card': 'Fallenkarte', 'Normal Monster': 'Normales Monster',
    'Effect Monster': 'Effektmonster', 'Flip Effect Monster': 'Flipp-Effektmonster', 'Fusion Monster': 'Fusionsmonster',
    'Synchro Monster': 'Synchromonster', 'Ritual Monster': 'Ritualmonster', 'Ritual Effect Monster': 'Ritual-Effektmonster',
    'Tuner Monster': 'Empfänger-Monster', 'Normal Tuner Monster': 'Normales Empfänger-Monster',
    'Gemini Monster': 'Zwillingsmonster', 'Union Effect Monster': 'Union-Effektmonster',
    'Spirit Monster': 'Spirit-Monster', 'Toon Monster': 'Toon-Monster'
  };
  function label(v) { return (S.lang !== 'en' && LABELS[v]) || v; }
  function banStatusOf(id, banMap) { return (banMap && banMap[Number(id)]) || null; }
  // Anzeigename eines Banlist-Status (die Daten behalten die englischen Schlüssel)
  function banLabel(status) {
    if (S.lang === 'en') return status || '';
    return { Forbidden: 'Verboten', Limited: 'Limitiert', 'Semi-Limited': 'Semi-limitiert' }[status] || status || '';
  }
  function copyLimitOf(id, banMap) {
    var s = banStatusOf(id, banMap);
    return s === 'Forbidden' ? 0 : s === 'Limited' ? 1 : s === 'Semi-Limited' ? 2 : LIMITS.copiesMax;
  }

  // presets.json: Array (vereinbartes Format) oder {presets:[...]}
  function normalizePresets(raw) {
    var arr = Array.isArray(raw) ? raw : (raw && raw.presets) || [];
    return arr.filter(function (p) { return p && p.name; }).map(function (p, i) {
      return {
        id: p.id != null ? String(p.id) : 'preset-' + i,
        name: String(p.name),
        source: (S.lang === 'en' && p.sourceEn) || p.source || '',
        note: p.note || p.description || '',
        main: toIdArray(p.main), extra: toIdArray(p.extra), side: toIdArray(p.side)
      };
    });
  }
  // Diese Karten führt der Katalog unter der Nummer einer anderen Bildfassung; .ydk-Dateien
  // aus anderen Programmen nennen die aufgedruckte: {aufgedruckt: Katalog}
  var CATALOG_ID = {
    4376658: 4376659, 18144506: 18144507, 18807108: 18807109, 19230407: 19230408, 23995346: 23995348, 27911549: 27911550,
    31764353: 31764354, 35686187: 35686188, 39751093: 39751094, 45231177: 45231178, 46986414: 46986420, 56043446: 56043447,
    64335804: 64335805, 68540058: 68540059, 73134081: 73134082, 74677422: 74677427, 80193355: 80193356, 80604091: 80604092,
    81480460: 81480461, 83011277: 83011278, 83764718: 83764719, 84080938: 84080939, 84257639: 84257640, 90740329: 90740330
  };
  function catalogId(id) { return CATALOG_ID[id] || Number(id); }
  function toIdArray(a) {
    return (Array.isArray(a) ? a : []).map(catalogId).filter(function (n) { return isFinite(n) && n > 0; });
  }

  /* ---------- Kartenarten ---------- */
  function isExtraDeckCard(card) {
    if (!card) return false;
    var t = (card.type + ' ' + card.frameType).toLowerCase();
    return t.indexOf('fusion') >= 0 || t.indexOf('synchro') >= 0;
  }
  function isMonster(card) {
    if (!card) return false;
    var t = (card.type + ' ' + card.frameType).toLowerCase();
    return t.indexOf('monster') >= 0 || isExtraDeckCard(card) ||
      ['effect', 'normal', 'ritual', 'tuner', 'flip', 'spirit', 'union', 'gemini', 'toon'].indexOf(String(card.frameType).toLowerCase()) >= 0;
  }
  function cardKind(card) { // 'Monster' | 'Zauber' | 'Falle' | 'Sonstige'
    if (!card) return 'Sonstige';
    var t = (card.type + ' ' + card.frameType).toLowerCase();
    if (t.indexOf('spell') >= 0) return 'Zauber';
    if (t.indexOf('trap') >= 0) return 'Falle';
    if (isMonster(card)) return 'Monster';
    return 'Sonstige';
  }

  /* ---------- Decks ---------- */
  function emptyDeck(name) {
    return { id: null, name: name || T('Neues Deck'), main: [], extra: [], side: [], updatedAt: null };
  }
  function cloneDeck(deck, newName) {
    return {
      id: null,
      name: newName || deck.name,
      main: (deck.main || []).slice(), extra: (deck.extra || []).slice(), side: (deck.side || []).slice(),
      updatedAt: null
    };
  }
  function countCopies(deck) {
    var counts = {};
    ['main', 'extra', 'side'].forEach(function (zone) {
      (deck[zone] || []).forEach(function (id) { counts[id] = (counts[id] || 0) + 1; });
    });
    return counts;
  }
  function grouped(ids, byId) {
    var counts = {}, order = [];
    (ids || []).forEach(function (id) {
      if (!counts[id]) { counts[id] = 0; order.push(id); }
      counts[id]++;
    });
    return order.map(function (id) {
      return { id: Number(id), count: counts[id], card: byId ? byId[id] || null : null };
    }).sort(function (a, b) {
      var ka = a.card ? cardKind(a.card) : 'Sonstige', kb = b.card ? cardKind(b.card) : 'Sonstige';
      var rank = { Monster: 0, Zauber: 1, Falle: 2, Sonstige: 3 };
      if (rank[ka] !== rank[kb]) return rank[ka] - rank[kb];
      var na = a.card ? a.card.name : String(a.id), nb = b.card ? b.card.name : String(b.id);
      return na.localeCompare(nb);
    });
  }

  /* Edison-Legalität: Main 40-60, Extra 0-15 (nur Fusion/Synchro),
     Side 0-15 (alle Kartenarten), Kopien insgesamt (Main+Extra+Side) im Rahmen der Banlist.
     Liefert {legal, errors:[string], counts:{main,extra,side}} */
  function validateDeck(deck, byId, banMap) {
    var errors = [];
    var main = deck.main || [], extra = deck.extra || [], side = deck.side || [];
    if (main.length < LIMITS.mainMin) errors.push(T(main.length === 1 ? 'Main Deck: {0} Karte, mindestens {1} nötig (es fehlen {2}).' : 'Main Deck: {0} Karten, mindestens {1} nötig (es fehlen {2}).', main.length, LIMITS.mainMin, LIMITS.mainMin - main.length));
    if (main.length > LIMITS.mainMax) errors.push(T('Main Deck: {0} Karten, maximal {1} ({2} zu viel).', main.length, LIMITS.mainMax, main.length - LIMITS.mainMax));
    if (extra.length > LIMITS.extraMax) errors.push(T('Extra Deck: {0} Karten, maximal {1}.', extra.length, LIMITS.extraMax));
    if (side.length > LIMITS.sideMax) errors.push(T('Side Deck: {0} Karten, maximal {1}.', side.length, LIMITS.sideMax));

    extra.forEach(function (id) {
      var c = byId && byId[id];
      if (c && !isExtraDeckCard(c)) errors.push(T('Extra Deck: "{0}" ist kein Fusions-/Synchromonster und gehört ins Main oder Side Deck.', c.name));
    });
    main.forEach(function (id) { // im Side Deck sind Fusion und Synchro erlaubt, zum Tausch mit dem Extra Deck
      var c = byId && byId[id];
      if (c && isExtraDeckCard(c)) errors.push(T('"{0}" ist ein Fusions-/Synchromonster und gehört ins Extra oder Side Deck, nicht ins Main Deck.', c.name));
    });

    var counts = countCopies(deck);
    Object.keys(counts).forEach(function (id) {
      var limit = copyLimitOf(id, banMap);
      var c = byId && byId[id];
      var label = c ? '"' + c.name + '"' : T('Karte {0}', id);
      if (counts[id] > limit) {
        var status = banStatusOf(id, banMap);
        errors.push(T(counts[id] === 1 ? '{0}: {1} Kopie insgesamt (Main+Extra+Side), maximal {2}' : '{0}: {1} Kopien insgesamt (Main+Extra+Side), maximal {2}', label, counts[id], limit) +
          (status ? ' (' + banLabel(status) + ')' : '') + '.');
      }
      if (!c && byId) errors.push(T('Karte {0}: nicht im geladenen Edison-Katalog vorhanden.', id));
    });
    // identische Fehler zusammenfassen (gleiche Karte mehrfach)
    errors = errors.filter(function (e, i) { return errors.indexOf(e) === i; });
    return {
      legal: errors.length === 0,
      errors: errors,
      counts: { main: main.length, extra: extra.length, side: side.length }
    };
  }

  /* Kann 1 Kopie in zone hinzugefügt werden? Liefert {ok, reason}, ohne etwas zu verändern. */
  function canAdd(deck, card, zone, banMap) {
    if (!card) return { ok: false, reason: T('Unbekannte Karte.') };
    if (zone === 'extra' && !isExtraDeckCard(card)) return { ok: false, reason: T('"{0}" ist kein Fusions-/Synchromonster und darf nicht ins Extra Deck.', card.name) };
    if (zone === 'main' && isExtraDeckCard(card)) return { ok: false, reason: T('"{0}" ist ein Fusions-/Synchromonster und gehört ins Extra oder Side Deck.', card.name) };
    if (zone === 'main' && deck.main.length >= LIMITS.mainMax) return { ok: false, reason: T('Main Deck voll ({0}).', LIMITS.mainMax) };
    if (zone === 'extra' && deck.extra.length >= LIMITS.extraMax) return { ok: false, reason: T('Extra Deck voll ({0}).', LIMITS.extraMax) };
    if (zone === 'side' && deck.side.length >= LIMITS.sideMax) return { ok: false, reason: T('Side Deck voll ({0}).', LIMITS.sideMax) };
    var total = countCopies(deck)[card.id] || 0;
    var limit = copyLimitOf(card.id, banMap);
    if (total >= limit) {
      var s = banStatusOf(card.id, banMap);
      return { ok: false, reason: T('"{0}": bereits {1}/{2} Kopien', card.name, total, limit) + (s ? ' (' + banLabel(s) + ')' : '') + '.' };
    }
    return { ok: true, reason: '' };
  }

  /* ---------- Statistiken ---------- */
  function deckStats(deck, byId) {
    var stats = {
      main: (deck.main || []).length, extra: (deck.extra || []).length, side: (deck.side || []).length,
      kinds: { Monster: 0, Zauber: 0, Falle: 0, Sonstige: 0 },
      attributes: {}, races: {}, levels: {}, curve: {}, monsters: 0, avgLevel: null
    };
    var levelSum = 0, levelN = 0;
    (deck.main || []).forEach(function (id) {
      var c = byId && byId[id];
      if (!c) { stats.kinds.Sonstige++; return; }
      stats.kinds[cardKind(c)]++;
      if (isMonster(c)) {
        stats.monsters++;
        if (c.attribute) stats.attributes[c.attribute] = (stats.attributes[c.attribute] || 0) + 1;
        if (c.race) stats.races[c.race] = (stats.races[c.race] || 0) + 1;
        if (c.level != null) {
          stats.levels[c.level] = (stats.levels[c.level] || 0) + 1;
          var bucket = c.level <= 4 ? '1-4' : c.level <= 6 ? '5-6' : '7+';
          stats.curve[bucket] = (stats.curve[bucket] || 0) + 1;
          levelSum += c.level; levelN++;
        }
      }
    });
    if (levelN) stats.avgLevel = Math.round((levelSum / levelN) * 100) / 100;
    return stats;
  }

  /* ---------- hypergeometrische Wahrscheinlichkeiten ---------- */
  function logChoose(n, k) {
    if (k < 0 || k > n) return -Infinity;
    k = Math.min(k, n - k);
    var s = 0;
    for (var i = 1; i <= k; i++) s += Math.log(n - k + i) - Math.log(i);
    return s;
  }
  function choose(n, k) { return Math.exp(logChoose(n, k)); }
  // P(genau k Treffer beim Ziehen von hand aus deck mit copies Treffern)
  function hypergeometricExactly(deckSize, copies, handSize, k) {
    if (deckSize <= 0 || handSize < 0 || handSize > deckSize) return 0;
    return Math.exp(logChoose(copies, k) + logChoose(deckSize - copies, handSize - k) - logChoose(deckSize, handSize));
  }
  function hypergeometricAtLeast(deckSize, copies, handSize, atLeast) {
    var p = 0;
    for (var k = atLeast; k <= Math.min(copies, handSize); k++) p += hypergeometricExactly(deckSize, copies, handSize, k);
    return Math.min(1, Math.max(0, p));
  }
  // Starthand-Wahrscheinlichkeit für eine Karte: {exactly:[p0,p1,...], atLeast1}
  function openingOdds(deckSize, copies, handSize) {
    var exactly = [];
    for (var k = 0; k <= Math.min(copies, handSize); k++) exactly.push(hypergeometricExactly(deckSize, copies, handSize, k));
    return { exactly: exactly, atLeast1: hypergeometricAtLeast(deckSize, copies, handSize, 1) };
  }

  function shuffle(arr, rng) {
    var a = arr.slice(), r = rng || Math.random;
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function drawHand(mainIds, handSize, rng) {
    var shuffled = shuffle(mainIds || [], rng);
    return { hand: shuffled.slice(0, handSize), rest: shuffled.slice(handSize) };
  }

  /* ---------- Katalogsuche / -filter ---------- */
  // Zwei Schreibweisen ohne Umlaute, damit "Löwe", "Lowe" und "Loewe" dasselbe finden
  function foldings(text) {
    var low = String(text || '').toLowerCase();
    var plain = function (s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss'); };
    return [plain(low), plain(low.normalize('NFC').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue'))];
  }
  var searchCache = new WeakMap(); // je Karte nur einmal berechnen, nicht bei jedem Tastendruck
  function searchText(c) {
    var t = searchCache.get(c);
    if (!t) {
      t = foldings([c.nameDe, c.nameEn, c.descDe, c.descEn, c.archetypeDe, c.archetypeEn].join('\n'));
      searchCache.set(c, t);
    }
    return t;
  }
  // In den Kartendaten steht ein negativer Wert für "?"
  function statLabel(v) { return v == null || v < 0 ? '?' : String(v); }
  function filterCards(cards, f, banMap) {
    f = f || {};
    var q = (f.query || '').trim();
    var folded = foldings(q);
    return (cards || []).filter(function (c) {
      // Suche in beiden Sprachen
      if (q && !searchText(c).some(function (s, i) { return s.indexOf(folded[i]) >= 0; })) return false;
      if (f.type && (c.type + ' ' + c.frameType).toLowerCase().indexOf(String(f.type).toLowerCase()) < 0) return false;
      if (f.attribute && c.attribute !== f.attribute) return false;
      if (f.race && c.race !== f.race) return false;
      if (f.level != null && f.level !== '' && c.level !== Number(f.level)) return false;
      if (f.atkMin != null && f.atkMin !== '' && (c.atk == null || c.atk < Number(f.atkMin))) return false;
      if (f.defMin != null && f.defMin !== '' && (c.def == null || c.def < Number(f.defMin))) return false;
      if (f.ban) {
        var s = banStatusOf(c.id, banMap);
        if (f.ban === 'any' && !s) return false;
        if (f.ban !== 'any' && s !== f.ban) return false;
      }
      return true;
    });
  }
  function sortCards(cards, sort) {
    var arr = cards.slice();
    var byName = function (a, b) { return a.name.localeCompare(b.name); };
    if (sort === 'atk') arr.sort(function (a, b) { return (b.atk == null ? -1 : b.atk) - (a.atk == null ? -1 : a.atk) || byName(a, b); });
    else if (sort === 'def') arr.sort(function (a, b) { return (b.def == null ? -1 : b.def) - (a.def == null ? -1 : a.def) || byName(a, b); });
    else if (sort === 'level') arr.sort(function (a, b) { return (b.level == null ? -1 : b.level) - (a.level == null ? -1 : a.level) || byName(a, b); });
    else arr.sort(byName);
    return arr;
  }

  /* ---------- .ydk ---------- */
  function toYdk(deck) {
    var lines = ['#created by Edison Deck Manager (fan app)', '#main'];
    (deck.main || []).forEach(function (id) { lines.push(String(id)); });
    lines.push('#extra');
    (deck.extra || []).forEach(function (id) { lines.push(String(id)); });
    lines.push('!side');
    (deck.side || []).forEach(function (id) { lines.push(String(id)); });
    return lines.join('\n') + '\n';
  }
  function parseYdk(text) {
    var deck = emptyDeck(T('Importiertes Deck (.ydk)'));
    var zone = 'main', sawSection = false;
    String(text || '').split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      var low = line.toLowerCase();
      if (low === '#main') { zone = 'main'; sawSection = true; return; }
      if (low === '#extra') { zone = 'extra'; sawSection = true; return; }
      if (low === '!side' || low === '#side') { zone = 'side'; sawSection = true; return; }
      if (line[0] === '#' || line[0] === '!') return; // Kommentare
      var n = parseInt(line, 10);
      if (isFinite(n) && n > 0 && /^\d+$/.test(line)) deck[zone].push(catalogId(n));
    });
    if (!sawSection && deck.main.length === 0) throw new Error(T('.ydk-Datei nicht erkannt: weder Abschnitte #main/#extra/!side noch Passcodes gefunden.'));
    return deck;
  }

  /* ---------- Textexport/-import ----------
     Eigenes Format (auch für Menschen lesbar):
       # Deckname
       Main Deck (40)
       3x Kartenname
       Extra Deck (15)
       1x ...
       Side Deck (15)
       2x ...
     Der Import akzeptiert auch "3 Name", "Name x3", reine Passcodes und Abschnitte
     Main/Extra/Side in verschiedenen Formen, Kartennamen deutsch oder englisch.
     Der Export nutzt die englischen Namen (kompatibel mit anderen Tools).
     Liefert {deck, unknown:[Namen]}. */
  function toTextDeck(deck, byId) {
    function section(title, ids) {
      var out = [title + ' (' + ids.length + ')'];
      grouped(ids, byId).forEach(function (g) {
        out.push(g.count + 'x ' + (g.card ? g.card.nameEn || g.card.name : T('Karte {0}', g.id)));
      });
      return out;
    }
    return ['# ' + deck.name, '']
      .concat(section('Main Deck', deck.main || []), [''])
      .concat(section('Extra Deck', deck.extra || []), [''])
      .concat(section('Side Deck', deck.side || []))
      .join('\n') + '\n';
  }
  function parseTextDeck(text, cards) {
    var byName = {};
    // deutsche und englische Namen; bei Gleichheit gewinnt der englische
    (cards || []).forEach(function (c) { byName[(c.nameDe || c.name).toLowerCase()] = c; });
    (cards || []).forEach(function (c) { if (c.nameEn) byName[c.nameEn.toLowerCase()] = c; });
    var deck = emptyDeck(T('Importiertes Deck (Text)')), unnamed = deck.name;
    var unknown = [], zone = 'main';
    String(text || '').split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      if (line[0] === '#') {
        var title = line.replace(/^#+\s*/, '');
        if (title && deck.name === unnamed) deck.name = title;
        return;
      }
      var low = line.toLowerCase().replace(/[:()0-9\s]+$/, '');
      if (/^(main( deck)?|haupt-?deck)$/.test(low)) { zone = 'main'; return; }
      if (/^(extra( deck)?)$/.test(low)) { zone = 'extra'; return; }
      if (/^(side( deck)?)$/.test(low)) { zone = 'side'; return; }
      if (low === '!side') { zone = 'side'; return; }
      if (/^\d+$/.test(line)) { deck[zone].push(catalogId(line)); return; } // reiner Passcode
      var count = 1, name = line, m;
      if ((m = line.match(/^(\d+)\s*[x×]?\s+(.+)$/))) { count = Number(m[1]); name = m[2].trim(); }
      else if ((m = line.match(/^(.+?)\s*[x×]\s*(\d+)$/))) { name = m[1].trim(); count = Number(m[2]); }
      var card = byName[name.toLowerCase()];
      if (!card) { unknown.push(name); return; }
      for (var i = 0; i < count; i++) deck[zone].push(card.id);
    });
    return { deck: deck, unknown: unknown };
  }

  /* ---------- Deck-Link ----------
     #deck=1.<Main>.<Extra>.<Side>.<Name>: je Karte 4 Bytes (30 Bit Nummer, 2 Bit Anzahl) als
     Base64 für Adressen. Der Teil hinter # bleibt im Browser und geht an keinen Server. */
  var LINK = /#deck=1\.([\w-]*)\.([\w-]*)\.([\w-]*)\.([^\s#]*)/;
  function toDeckHash(deck) {
    function zone(ids) {
      var groups = [], bytes = '';
      (ids || []).forEach(function (id) {
        var g = groups.find(function (x) { return x.id === Number(id) && x.n < 4; });
        if (g) g.n++; else groups.push({ id: Number(id), n: 1 });
      });
      groups.forEach(function (g) {
        bytes += String.fromCharCode((g.n - 1) << 6 | g.id >>> 24, g.id >>> 16 & 255, g.id >>> 8 & 255, g.id & 255);
      });
      return btoa(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    // Zeichen, die Nachrichten-Apps am Ende eines Links abschneiden, werden mit umschrieben
    var name = encodeURIComponent(Array.from(String(deck.name || '')).slice(0, 60).filter(function (c) {
      return !/^[\uD800-\uDFFF]$/.test(c); // halbe Emojis kann encodeURIComponent nicht umschreiben
    }).join('')).replace(/[.!'()*~]/g, function (c) { return '%' + c.charCodeAt(0).toString(16).toUpperCase(); });
    return '#deck=1.' + [zone(deck.main), zone(deck.extra), zone(deck.side), name].join('.');
  }
  // Deck aus einem Link oder null; liest auch einen Link mitten in einer Nachricht
  function parseDeckLink(text) {
    var m = LINK.exec(String(text || ''));
    if (!m) return null;
    try {
      var zones = m.slice(1, 4).map(function (part) {
        var bytes = atob(part.replace(/-/g, '+').replace(/_/g, '/')), ids = [];
        if (bytes.length % 4) throw new Error('Länge');
        for (var i = 0; i < bytes.length; i += 4) {
          var id = (bytes.charCodeAt(i) & 63) * 16777216 + (bytes.charCodeAt(i + 1) << 16 | bytes.charCodeAt(i + 2) << 8 | bytes.charCodeAt(i + 3));
          for (var n = bytes.charCodeAt(i) >> 6; n >= 0; n--) if (id) ids.push(catalogId(id));
        }
        if (ids.length > 200) throw new Error('zu groß');
        return ids;
      });
      if (!zones[0].length && !zones[1].length && !zones[2].length) return null;
      var deck = emptyDeck(decodeURIComponent(m[4]).trim().slice(0, 120) || T('Geteiltes Deck'));
      deck.main = zones[0]; deck.extra = zones[1]; deck.side = zones[2];
      return deck;
    } catch (e) { return null; }
  }

  /* ---------- JSON-Backup ---------- */
  function makeBackup(decks) {
    return { app: 'edison-deck-manager', version: 1, exportedAt: new Date().toISOString(), decks: decks || [] };
  }
  function parseBackup(raw) {
    var obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    var arr = Array.isArray(obj) ? obj : obj && obj.decks;
    if (!Array.isArray(arr)) throw new Error(T('Backup nicht erkannt: Die Liste "decks" fehlt.'));
    return arr.filter(function (d) { return d && d.name; }).map(function (d) {
      return {
        id: null, name: String(d.name),
        main: toIdArray(d.main), extra: toIdArray(d.extra), side: toIdArray(d.side),
        updatedAt: d.updatedAt || null
      };
    });
  }

  return {
    LIMITS: LIMITS,
    normalizeCards: normalizeCards, cardsById: cardsById,
    normalizeBanlist: normalizeBanlist, banStatusOf: banStatusOf, banLabel: banLabel, label: label, copyLimitOf: copyLimitOf,
    normalizePresets: normalizePresets,
    toDeckHash: toDeckHash, parseDeckLink: parseDeckLink,
    isExtraDeckCard: isExtraDeckCard, isMonster: isMonster, cardKind: cardKind,
    emptyDeck: emptyDeck, cloneDeck: cloneDeck, countCopies: countCopies, grouped: grouped,
    validateDeck: validateDeck, canAdd: canAdd, deckStats: deckStats,
    choose: choose, hypergeometricExactly: hypergeometricExactly,
    hypergeometricAtLeast: hypergeometricAtLeast, openingOdds: openingOdds,
    shuffle: shuffle, drawHand: drawHand,
    filterCards: filterCards, statLabel: statLabel, sortCards: sortCards,
    catalogId: catalogId, toYdk: toYdk, parseYdk: parseYdk,
    toTextDeck: toTextDeck, parseTextDeck: parseTextDeck,
    makeBackup: makeBackup, parseBackup: parseBackup
  };
});
