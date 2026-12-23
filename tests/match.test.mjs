// Bo3-Match: Siden des Bots für alle Preset-Paarungen und Deckprüfung einschließlich Side Deck.
// Aufruf: node tests/match.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { botChoose, botSideboard } from '../src/simulator/engine/bot.js';
import { validateDeck } from '../src/simulator/engine/edison-engine.js';

const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url)));
const cards = read('../src/data/engine/cards.json');
const banlistRaw = read('../src/data/engine/banlist-2010-03.json');
const banlist = banlistRaw.limits || banlistRaw.cards || banlistRaw;
const raw = read('../src/data/engine/decks.json');
const presets = Array.isArray(raw) ? raw : raw.decks || raw.presets || Object.values(raw);

const all = (d) => [...d.main, ...d.side].sort((a, b) => a - b);
let pairs = 0;
for (const a of presets) {
  const before = JSON.stringify(a);
  for (const b of presets) {
    const sided = botSideboard(a, b.name, cards);
    assert.equal(sided.main.length, a.main.length, `${a.name}: Main-Größe`);
    assert.deepEqual(all(sided), all(a), `${a.name}: Karten verloren oder verdoppelt`);
    assert.ok(validateDeck(sided, cards, banlist).ok, `${a.name}: nach dem Siden nicht legal`);
    pairs++;
  }
  assert.equal(JSON.stringify(a), before, `${a.name}: Ausgangsdeck verändert`);
}
assert.equal(pairs, presets.length ** 2);

// Fusion/Synchro: im Side Deck erlaubt, im Main Deck nicht
const withExtra = presets.find((p) => p.extra.length > 1);
assert.ok(validateDeck({ ...withExtra, extra: withExtra.extra.slice(1), side: withExtra.extra.slice(0, 1) }, cards, banlist).ok, 'Synchro im Side Deck');
assert.equal(validateDeck({ ...withExtra, main: [...withExtra.main, withExtra.extra[0]], extra: withExtra.extra.slice(1) }, cards, banlist).ok, false, 'Synchro im Main Deck');

// Kopien zählen über Main und Side zusammen
const deck = presets[0];
const triple = deck.main.find((c) => (banlist[c] ?? 3) === 3);
const inMain = deck.main.filter((c) => c === triple).length;
const tooMany = { ...deck, side: [...deck.side.filter((c) => c !== triple).slice(0, 11), ...Array(4 - inMain).fill(triple)] };
assert.equal(validateDeck(tooMany, cards, banlist).ok, false, 'vierte Kopie im Side Deck muss auffallen');
assert.equal(validateDeck({ ...deck, side: Array(16).fill(0).map((_, i) => deck.side[i % 15]) }, cards, banlist).ok, false, '16 Karten im Side Deck');

// Icarus-Angriff verlangt genau 2 Ziele, auch wenn der Gegner nur eine Karte hat
const icarus = botChoose({ player: 1, kind: 'select_card', actions: [], code: 53567095, multi: {
  kind: 'select_card', min: 2, max: 2, canCancel: false, options: [
    { index: 0, code: 9748752, controller: 0, location: 4, sequence: 2 },
    { index: 1, code: 53567095, controller: 1, location: 8, sequence: 3 }] } },
{ cardInfo: cards, players: [{}, {}], chain: [{ code: 53567095 }], turnPlayer: 0, phase: 4 });
assert.deepEqual([...icarus.selection].sort(), [0, 1], 'Bot muss beide Ziele wählen');

console.log(`match: ${pairs} Paarungen, ALL PASS`);
