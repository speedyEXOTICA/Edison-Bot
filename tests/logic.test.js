'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../src/app/logic.js');

const sampleDir = path.join(__dirname, '..', 'src', 'data', 'sample');
const cards = L.normalizeCards(JSON.parse(fs.readFileSync(path.join(sampleDir, 'cards.json'), 'utf8')));
const ban = L.normalizeBanlist(JSON.parse(fs.readFileSync(path.join(sampleDir, 'banlist.json'), 'utf8')));
const presets = L.normalizePresets(JSON.parse(fs.readFileSync(path.join(sampleDir, 'presets.json'), 'utf8')));
const byId = L.cardsById(cards);

test('Beispieldaten: Normalisierung von Karten/Banlist/Presets', () => {
  assert.equal(cards.length, 40);
  assert.equal(Object.keys(ban.map).length, 4);
  assert.equal(presets.length, 2);
  assert.equal(presets[0].main.length, 40);
});

test('Banlist: alternative Formate werden akzeptiert', () => {
  assert.deepEqual(L.normalizeBanlist({ Forbidden: [1], 'Semi-Limited': [{ id: 2 }] }).map,
    { 1: 'Forbidden', 2: 'Semi-Limited' });
  assert.deepEqual(L.normalizeBanlist({ 10: 'Limited', 11: 0, 12: 3 }).map,
    { 10: 'Limited', 11: 'Forbidden' });
  assert.deepEqual(L.normalizeBanlist([{ id: 5, status: 'semi-limited' }]).map, { 5: 'Semi-Limited' });
  assert.equal(L.copyLimitOf(999, ban.map), 3);
});

test('Legalität: Beispiel-Presets sind legal', () => {
  for (const p of presets) {
    const v = L.validateDeck(p, byId, ban.map);
    assert.equal(v.legal, true, p.name + ': ' + v.errors.join(' | '));
  }
});

test('Legalität: klare Fehler bei zu kleinem Main, Kopien, Verboten, falschem Extra', () => {
  const forbiddenId = Number(Object.keys(ban.map).find(id => ban.map[id] === 'Forbidden'));
  const limitedId = Number(Object.keys(ban.map).find(id => ban.map[id] === 'Limited'));
  const synchro = cards.find(c => L.isExtraDeckCard(c));
  const monster = cards.find(c => L.isMonster(c) && !L.isExtraDeckCard(c));

  let v = L.validateDeck({ main: [monster.id], extra: [], side: [] }, byId, ban.map);
  assert.equal(v.legal, false);
  assert.ok(v.errors.some(e => /Main Deck: 1 Karte, /.test(e)));

  const deck = { main: Array(40).fill(monster.id), extra: [], side: [] };
  v = L.validateDeck(deck, byId, ban.map);
  assert.ok(v.errors.some(e => /Kopien insgesamt/.test(e)), v.errors.join('|'));

  // Kopien werden über Main+Side gemeinsam gezählt (Limited = max. 1 insgesamt)
  const base = presets[0];
  const withTwoLimited = { main: base.main.slice(), extra: base.extra.slice(), side: base.side.concat(limitedId) };
  if (!base.main.includes(limitedId)) withTwoLimited.main[0] = limitedId;
  v = L.validateDeck(withTwoLimited, byId, ban.map);
  assert.ok(v.errors.some(e => /Limitiert/.test(e)), v.errors.join('|'));

  v = L.validateDeck({ main: base.main.slice(0, 39).concat(forbiddenId), extra: [], side: [] }, byId, ban.map);
  assert.ok(v.errors.some(e => /Verboten/.test(e)));

  v = L.validateDeck({ main: base.main.slice(0, 39).concat(synchro.id), extra: [monster.id], side: [] }, byId, ban.map);
  assert.ok(v.errors.some(e => /gehört ins Extra/.test(e)), v.errors.join('|'));
  assert.ok(v.errors.some(e => /ist kein Fusions-\/Synchromonster/.test(e)), v.errors.join('|'));
  v = L.validateDeck({ main: base.main, extra: [], side: [base.extra[0]] }, byId, ban.map);
  assert.equal(v.legal, true, v.errors.join('|')); // Side Deck: auch Fusion und Synchro

  v = L.validateDeck({ main: base.main, extra: Array(16).fill(synchro.id), side: Array(16).fill(monster.id) }, byId, ban.map);
  assert.ok(v.errors.some(e => /Extra Deck: 16/.test(e)));
  assert.ok(v.errors.some(e => /Side Deck: 16/.test(e)));
});

test('canAdd: blockiert falsche Zone und Kopienlimit', () => {
  const synchro = cards.find(c => L.isExtraDeckCard(c));
  const monster = cards.find(c => L.isMonster(c) && !L.isExtraDeckCard(c));
  const deck = { main: [monster.id, monster.id, monster.id], extra: [], side: [] };
  assert.equal(L.canAdd(deck, synchro, 'main', ban.map).ok, false);
  assert.equal(L.canAdd(deck, synchro, 'side', ban.map).ok, true);
  assert.equal(L.canAdd(deck, monster, 'extra', ban.map).ok, false);
  assert.equal(L.canAdd(deck, monster, 'side', ban.map).ok, false); // bereits 3 Kopien
  assert.equal(L.canAdd({ main: [], extra: [], side: [] }, synchro, 'extra', ban.map).ok, true);
});

test('.ydk-Roundtrip', () => {
  const deck = presets[0];
  const parsed = L.parseYdk(L.toYdk(deck));
  assert.deepEqual(parsed.main, deck.main);
  assert.deepEqual(parsed.extra, deck.extra);
  assert.deepEqual(parsed.side, deck.side);
  assert.throws(() => L.parseYdk('hallo welt'), /nicht erkannt/);
  const crlf = L.parseYdk('#main\r\n123\r\n#extra\r\n456\r\n!side\r\n789\r\n');
  assert.deepEqual([crlf.main, crlf.extra, crlf.side], [[123], [456], [789]]);
});

test('Aufgedruckte Kartennummern werden beim Import zur Nummer des Katalogs', () => {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '../src/data', f), 'utf8'));
  const engine = read('engine/cards.json'), catalog = L.cardsById(read('catalog/cards.json'));
  for (const id of Object.keys(catalog)) {
    const printed = engine[id].alias;
    if (printed && !catalog[printed] && engine[printed]?.name === engine[id].name) assert.equal(L.catalogId(printed), Number(id), engine[id].name);
  }
  assert.deepEqual(L.parseYdk('#main\n46986414\n').main, [46986420]); // Dark Magician
  assert.deepEqual(L.parseBackup([{ name: 'x', main: [46986414] }])[0].main, [46986420]);
  assert.equal(L.catalogId(123), 123);
});

test('Text-Roundtrip + unbekannte Namen werden gemeldet', () => {
  const deck = Object.assign({}, presets[1], { name: 'Texttest' });
  const parsed = L.parseTextDeck(L.toTextDeck(deck, byId), cards);
  assert.equal(parsed.deck.name, 'Texttest');
  assert.deepEqual(parsed.unknown, []);
  assert.deepEqual(L.countCopies(parsed.deck), L.countCopies(deck));
  const bad = L.parseTextDeck('Main Deck\n3x Karte Die Es Nicht Gibt\n2 ' + cards[0].name, cards);
  assert.deepEqual(bad.unknown, ['Karte Die Es Nicht Gibt']);
  assert.equal(bad.deck.main.length, 2);
});

test('JSON-Backup-Roundtrip', () => {
  const decks = [Object.assign({}, presets[0], { id: 'x' })];
  const restored = L.parseBackup(JSON.stringify(L.makeBackup(decks)));
  assert.equal(restored[0].name, decks[0].name);
  assert.deepEqual(restored[0].main, decks[0].main);
  assert.equal(restored[0].id, null); // id wird von der App neu erzeugt
  assert.throws(() => L.parseBackup('{"foo":1}'), /nicht erkannt/);
});

test('hypergeometrische Wahrscheinlichkeiten: bekannte Werte', () => {
  // 3 Kopien in 40, Hand 5: P(>=1) = 1 - C(37,5)/C(40,5) ≈ 0.3376
  const p = L.hypergeometricAtLeast(40, 3, 5, 1);
  assert.ok(Math.abs(p - (1 - L.choose(37, 5) / L.choose(40, 5))) < 1e-12);
  assert.ok(Math.abs(p - 0.3376) < 0.001, String(p));
  // Hand 6 (Startspieler zieht in Edison): höher
  assert.ok(L.hypergeometricAtLeast(40, 3, 6, 1) > p);
  // vollständige Verteilung summiert sich zu 1
  const odds = L.openingOdds(40, 3, 5);
  assert.ok(Math.abs(odds.exactly.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  assert.equal(L.hypergeometricAtLeast(40, 0, 5, 1), 0);
  assert.equal(L.hypergeometricExactly(40, 40, 5, 5), 1);
});

test('Testhand: Ziehen ohne Zurücklegen', () => {
  const main = presets[0].main;
  const { hand, rest } = L.drawHand(main, 6, () => 0.42);
  assert.equal(hand.length, 6);
  assert.equal(rest.length, 34);
  assert.deepEqual(L.countCopies({ main: hand.concat(rest), extra: [], side: [] }),
    L.countCopies({ main, extra: [], side: [] }));
});

test('Katalogfilter', () => {
  assert.ok(L.filterCards(cards, { query: 'synchro-beispiel' }, ban.map).length >= 3);
  assert.ok(L.filterCards(cards, { type: 'synchro' }, ban.map).every(c => L.isExtraDeckCard(c)));
  assert.ok(L.filterCards(cards, { attribute: 'DARK' }, ban.map).every(c => c.attribute === 'DARK'));
  assert.ok(L.filterCards(cards, { atkMin: 2500 }, ban.map).every(c => c.atk >= 2500));
  assert.equal(L.filterCards(cards, { ban: 'Forbidden' }, ban.map).length, 1);
  assert.equal(L.filterCards(cards, { ban: 'any' }, ban.map).length, 4);
  const sorted = L.sortCards(cards, 'atk');
  assert.ok(sorted[0].atk >= sorted[1].atk);
});

test('Deckstatistiken', () => {
  const s = L.deckStats(presets[0], byId);
  assert.equal(s.main, 40);
  assert.equal(s.kinds.Monster + s.kinds.Zauber + s.kinds.Falle + s.kinds.Sonstige, 40);
  assert.ok(s.monsters > 0 && s.avgLevel > 0);
});

test('zweisprachige Karten: Anzeige, Suche, Import und Export', () => {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'data', 'catalog', f), 'utf8'));
  const raw = read('cards.json');
  const all = L.normalizeCards(raw, read('cards-de.json'));
  const mirror = all.find((c) => c.id === 44095762);
  assert.equal(mirror.name, 'Spiegelkraft');
  assert.equal(mirror.nameEn, 'Mirror Force');
  for (const query of ['spiegelkraft', 'mirror force']) {
    assert.ok(L.filterCards(all, { query }, {}).includes(mirror), query);
  }
  // Umlaute dürfen fehlen oder umschrieben sein
  const lion = all.find((c) => c.name === 'Löwenzahn-Löwe');
  for (const query of ['löwenzahn', 'Lowenzahn', 'LOEWENZAHN']) assert.ok(L.filterCards(all, { query }, {}).includes(lion), query);
  assert.deepEqual([-1, null, 0, 1500].map(L.statLabel), ['?', '?', '0', '1500']);
  // Import in beiden Sprachen, auch gemischt
  const { deck, unknown } = L.parseTextDeck('Main Deck\n1x Spiegelkraft\n2x Mirror Force', all);
  assert.deepEqual([deck.main, unknown], [[mirror.id, mirror.id, mirror.id], []]);
  assert.match(L.toTextDeck(deck, L.cardsById(all)), /3x Mirror Force/);
  // jeder Name (deutsch und englisch) führt zur richtigen Karte
  for (const key of ['name', 'nameEn']) {
    const wrong = all.filter((c) => L.parseTextDeck('1x ' + c[key], all).deck.main[0] !== c.id);
    assert.deepEqual(wrong.map((c) => c[key]), []);
  }
  // ohne deutsche Fassung bleibt die Karte englisch
  const plain = L.normalizeCards([{ id: 1, name: 'Only English' }], {});
  assert.equal(plain[0].name, 'Only English');
  // alle Kartenarten sind übersetzt
  for (const t of new Set(raw.map((c) => c.type))) assert.notEqual(L.label(t), t);
  assert.equal(L.label('DARK'), 'FINSTERNIS');
});

test('Edison-Fassungen von 2010 überlagern die heutigen Texte', () => {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'data', 'catalog', f), 'utf8'));
  const raw = read('cards.json'), errata = read('edison-errata.json');
  const all = L.normalizeCards(raw, read('cards-de.json'), errata);
  const byId = L.cardsById(all);
  for (const [id, e] of Object.entries(errata)) {
    const c = byId[id];
    assert.equal(c?.nameEn, e.name, id);
    assert.ok(e.note && e.src.length, e.name);
    assert.equal(c.edisonNote, e.note);
    assert.equal(!!e.de, !!e.en, e.name);
    if (e.de) assert.deepEqual([c.desc, c.descEn], [e.de, e.en]);
  }
  const brionac = byId[50321796];
  assert.match(brionac.desc, /Karten auf dem Spielfeld wählen/);
  assert.doesNotMatch(brionac.desc + brionac.descEn, /nur einmal pro Spielzug|once per turn/);
  assert.equal(all.filter((c) => c.edisonNote).length, Object.keys(errata).length);
});

test('Deck-Link: hin und zurück, auch mitten in einer Nachricht', () => {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '../src/data/catalog', f), 'utf8'));
  const sorted = (d) => ['main', 'extra', 'side'].map((z) => d[z].slice().sort());
  for (const p of read('presets.json')) {
    const deck = { name: 'Test (ü) 🐸 1.0!', main: p.main, extra: p.extra, side: p.side };
    const hash = L.toDeckHash(deck);
    assert.ok(hash.length < 700 && /^#deck=1\.[\w.%-]+$/.test(hash), hash);
    const back = L.parseDeckLink('Schau mal: https://bot.example/' + hash + ' :)');
    assert.equal(back.name, deck.name);
    assert.deepEqual(sorted(back), sorted(deck));
  }
  const five = L.parseDeckLink(L.toDeckHash({ name: '', main: Array(5).fill(123456), extra: [], side: [] }));
  assert.equal(five.main.length, 5);
  assert.ok(five.name);
  assert.ok(L.toDeckHash({ name: '\ud83d', main: [1] }));
  for (const bad of ['', '#deck=', '#deck=1....', '#deck=1.abc...x', '#deck=1.AAAAAQ...%E0', '#main\n123']) assert.equal(L.parseDeckLink(bad), null, bad);
});

test('QR-Code: geprüfter Stand (mit dem QR-Leser von macOS gelesen)', () => {
  require('../src/app/qr.js');
  const hash = (text) => require('node:crypto').createHash('sha1').update(EdisonQR.matrix(text).map((r) => r.map(Number).join('')).join()).digest('hex');
  assert.equal(EdisonQR.matrix('a').length, 21);
  assert.equal(hash('https://bot.example/#deck=' + 'AbC9-_xZ'.repeat(40)), '4fb68656f68e3965ba671549a8cabf790b6c1258');
  assert.throws(() => EdisonQR.matrix('a'.repeat(3000)), /zu lang/);
});
