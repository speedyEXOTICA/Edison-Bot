// Das Protokoll und die Auswahl dürfen keine verdeckten Karten des Gegners nennen.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ocg from '../src/simulator/vendor/ocgcore-wasm/index.js';
import { createEdisonDuel, displayLog, forViewer } from '../src/simulator/engine/edison-engine.js';

const load = (n) => JSON.parse(readFileSync(new URL(`../src/data/engine/${n}`, import.meta.url), 'utf8'));
const cards = load('cards.json');
const scripts = Object.assign({}, ...load('manifest.json').scripts.map(load));
const id = (n) => Object.values(cards).find((c) => c.name === n).code;
const HAND = 2, SPELL = 8, DECK = 1, FACEUP = 1, SET = 8;
const deck = { main: Array(40).fill(id('Mystical Elf')), extra: [] };
const start = (setup) => createEdisonDuel({ ocg, cards, scripts, deckA: deck, deckB: deck, seed: [1n, 2n, 3n, 4n],
  setup: setup.map(([n, location, controller, position = SET, sequence = 0]) => ({ code: id(n), location, controller, position, sequence })) });
const toMain = (d) => { while (d.pending.kind !== 'select_idlecmd') d.respond({ actionId: (d.pending.actions.find((a) => a.kind === 'pass') ?? d.pending.actions[0]).id }); };
const act = (d, kind, n) => d.respond({ actionId: d.pending.actions.find((a) => a.kind === kind && (!n || a.code === id(n))).id });
const text = (d, viewer) => d.logFor(viewer).join('\n');

{ // Anzeige: Du/Bot statt S1/S2, keine Ladezeilen
  assert.deepEqual(displayLog(['[core] loadScript constant.lua: true', '— Zug 2: Spieler 2 —', 'S2 zieht 1 Karte', 'S1 erhält 500 Schaden (LP 7500)',
    'Kette 1: Honest (S1)', 'S1 ▸ Auswahl: verdeckte Karte (Z/F-Zone S2)', 'LP S2: 100', 'Duellende: Sieger ist S1 (reason 0)'], 0),
  ['— Zug 2: Bot —', 'Bot zieht 1 Karte', 'Du erhältst 500 Schaden (LP 7500)', 'Kette 1: Honest (du)',
    'Du ▸ Auswahl: verdeckte Karte (Z/F-Zone, Bot)', 'LP Bot: 100', 'Duellende: Du gewinnst']);
  assert.equal(forViewer('S1 zieht 1 Karte', 1), 'Bot zieht 1 Karte');
}
{ // Setzen: Der Gegner erfährt nur, dass gesetzt wurde
  const d = await start([['Mirror Force', HAND, 0]]);
  toMain(d); act(d, 'spell_set', 'Mirror Force');
  assert.match(text(d, 0), /S1 ▸ Setzen: Mirror Force/);
  assert.match(text(d, 1), /S1 ▸ Setzen: verdeckte Karte/);
  assert.doesNotMatch(text(d, 1), /Mirror Force/);
  d.destroy();
}
{ // Ziel wählen: verdeckt bleibt geheim, offen wird genannt
  const d = await start([['Mystical Space Typhoon', HAND, 0], ['Mirror Force', SPELL, 1, SET, 0], ['Messenger of Peace', SPELL, 1, FACEUP, 1]]);
  toMain(d); act(d, 'activate', 'Mystical Space Typhoon');
  while (!d.pending.multi) act(d, d.pending.actions.find((a) => a.kind === 'pass') ? 'pass' : d.pending.actions[0].kind);
  const by = (n) => d.pending.multi.options.find((o) => o.code === id(n));
  assert.deepEqual(by('Mirror Force').secret, [true, false]);
  assert.deepEqual(by('Messenger of Peace').secret, [false, false]);
  d.respond({ selection: [by('Mirror Force').index] });
  assert.match(text(d, 0), /S1 ▸ Auswahl: verdeckte Karte \(Z\/F-Zone S2\)/);
  assert.match(text(d, 1), /S1 ▸ Auswahl: Mirror Force/);
  d.destroy();
}
{ // Suche: Die Auswahl im Deck bleibt geheim, das Vorzeigen danach nicht
  const d = await start([['Reinforcement of the Army', HAND, 0], ['Marauding Captain', DECK, 0, SET, 1]]);
  toMain(d); act(d, 'activate', 'Reinforcement of the Army');
  for (let i = 0; i < 12 && d.pending.kind !== 'select_idlecmd'; i++) {
    if (d.pending.multi) d.respond({ selection: [0] });
    else d.respond({ actionId: (d.pending.actions.find((a) => a.kind === 'pass') ?? d.pending.actions[0]).id });
  }
  assert.match(text(d, 1), /S1 ▸ Auswahl: verdeckte Karte \(Deck S1\)/);
  assert.match(text(d, 1), /Vorgezeigt: Marauding Captain/);
  d.destroy();
}
{ // Verdeckt verbannt: Nur der Besitzer kennt die Karte, offen verbannte sehen beide
  const d = await start([['Different Dimension Capsule', HAND, 0], ['Marauding Captain', DECK, 0, SET, 1], ['Kuriboh', 32, 0, FACEUP]]);
  toMain(d); act(d, 'activate', 'Different Dimension Capsule');
  for (let i = 0; i < 12 && d.pending.kind !== 'select_idlecmd'; i++) {
    const wanted = d.pending.multi?.options.find((o) => o.code === id('Marauding Captain'));
    if (d.pending.multi) d.respond({ selection: [wanted.index] });
    else d.respond({ actionId: (d.pending.actions.find((a) => a.kind === 'pass') ?? d.pending.actions[0]).id });
  }
  const seen = (viewer) => d.state(viewer).players[0].banished.map((c) => [c.code, c.attack]);
  assert.deepEqual(seen(0), [[id('Kuriboh'), 300], [id('Marauding Captain'), 1200]]);
  assert.deepEqual(seen(1), [[id('Kuriboh'), 300], [null, null]]);
  assert.doesNotMatch(text(d, 1), /Marauding Captain/);
  d.destroy();
}
{ // ganze Bot-Duelle: nichts, was das Spielfeld verdeckt zeigt, steht in Auswahl oder Protokoll
  const decks = Object.values(load('decks.json'));
  let hidden = 0, shown = 0;
  for (let i = 0; i < decks.length; i += 2) {
    const d = await createEdisonDuel({ ocg, cards, scripts, deckA: decks[i], deckB: decks[i + 1], seed: [1n, 2n, 3n, BigInt(i)] });
    for (let n = 0; n < 1500 && d.pending && !d.ended; n++) {
      const p = d.pending, other = 1 - p.player;
      const st = p.multi && [d.state(0), d.state(1)];
      for (const o of p.multi?.options ?? []) for (const v of [0, 1]) {
        const zone = { 2: 'hand', 4: 'monsters', 8: 'spells', 32: 'banished' }[o.location];
        if (o.controller === v || !zone || st[v].players[o.controller][zone][o.sequence]?.code !== null) continue;
        if (o.secret[v]) { hidden++; continue; }
        shown++; // nur erlaubt, wenn die Karte diesem Spieler vorher vorgezeigt wurde
        assert.ok(d.logFor(v).some((l) => l.startsWith('Vorgezeigt: ') && l.includes(cards[o.code].name)), `${cards[o.code].name} verraten`);
      }
      const from = d.log.length;
      d.botStep();
      const full = d.log[from], seen = d.logFor(other)[from];
      if (/▸ (Monster setzen|Setzen): /.test(full)) { hidden++; assert.match(seen, /setzen: verdeckte Karte$/i); }
    }
    d.destroy();
  }
  assert.ok(hidden > 50);
  console.log(`protokoll: ALL PASS (${hidden} geheim, ${shown} nach Vorzeigen bekannt)`);
}
