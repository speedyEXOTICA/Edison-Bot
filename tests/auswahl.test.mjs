// Ansagen, Zonen und Reihenfolge: Der Core muss jede angebotene Wahl annehmen und richtig umsetzen.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ocg from '../src/simulator/vendor/ocgcore-wasm/index.js';
import { createEdisonDuel } from '../src/simulator/engine/edison-engine.js';

const load = (n) => JSON.parse(readFileSync(new URL(`../src/data/engine/${n}`, import.meta.url), 'utf8'));
const cards = load('cards.json');
const scripts = Object.assign({}, ...load('manifest.json').scripts.map(load));
const id = (n) => { const c = Object.values(cards).find((x) => x.name === n); assert.ok(c, n); return c.code; };
const DECK = 1, HAND = 2, FIELD = 4, SPELL = 8, UP = 1, SET = 8;
const FREE = ['select_idlecmd', 'select_battlecmd'];

async function start(setup) {
  const zones = {};
  const deck = { main: Array(40).fill(id('Mystical Elf')), extra: [] };
  return createEdisonDuel({ ocg, cards, scripts, deckA: deck, deckB: deck, seed: [1n, 2n, 3n, 4n],
    setup: setup.map(([n, location, controller = 0, position = location === FIELD ? UP : SET]) => {
      const k = `${controller}:${location}`, onField = location === FIELD || location === SPELL;
      return { code: id(n), location, controller, position, sequence: onField ? (zones[k] = (zones[k] ?? -1) + 1) : 0 };
    }) });
}
const act = (d, test) => { const a = d.pending.actions.find(test); assert.ok(a, `Aktion fehlt bei ${d.pending.kind}`); d.respond({ actionId: a.id }); };
// passt und wählt die erste Karte, bis die gesuchte Auswahl oder ein freier Zug kommt
function until(d, kinds) {
  for (let i = 0; i < 60 && d.pending && !kinds.includes(d.pending.kind); i++) {
    if (d.pending.multi) d.respond({ selection: [0] });
    else act(d, d.pending.actions.some((a) => a.kind === 'pass') ? (a) => a.kind === 'pass' : () => true);
  }
  assert.ok(kinds.includes(d.pending?.kind), `erwartet ${kinds}, erhalten ${d.pending?.kind}`);
}
const names = (d, player, where) => d.state(player).players[player][where].filter(Boolean).map((c) => c.name);
const clean = (d) => { assert.deepEqual(d.log.filter((l) => /RETRY|^\[core \d|\[wrapper\]/.test(l)), []); d.destroy(); };
const activate = (d, n) => { until(d, FREE); act(d, (a) => a.kind === 'activate' && a.code === id(n)); };

{ // Monstertyp: zerstört genau den genannten Typ
  const d = await start([['Tribe-Infecting Virus', FIELD], ['Kuriboh', HAND], ['Summoned Skull', FIELD, 1], ['Luster Dragon', FIELD, 1]]);
  activate(d, 'Tribe-Infecting Virus'); until(d, ['announce_race']);
  // wählbar sind nur Typen, die offen auf dem Feld liegen
  assert.deepEqual(d.pending.actions.map((a) => a.label), ['Ansage: Unterweltler', 'Ansage: Aqua', 'Ansage: Drache']);
  act(d, (a) => a.label === 'Ansage: Drache'); until(d, FREE);
  assert.deepEqual(names(d, 1, 'monsters'), ['Summoned Skull']);
  clean(d);
}
{ // zwei Eigenschaften nacheinander nennen
  const d = await start([['Earthshaker', SPELL, 0], ['Summoned Skull', FIELD, 1], ['Luster Dragon', FIELD, 1]]);
  until(d, FREE); act(d, (a) => a.kind === 'to_ep'); until(d, ['announce_attrib', 'select_chain', ...FREE]);
  for (let i = 0; i < 40 && d.pending.kind !== 'announce_attrib'; i++) {
    const trap = d.pending.actions.find((a) => a.kind === 'chain' && a.code === id('Earthshaker'));
    if (trap) d.respond({ actionId: trap.id });
    else if (d.pending.multi) d.respond({ selection: [0] });
    else act(d, (a) => (d.pending.kind === 'select_idlecmd' ? a.kind === 'to_ep' : d.pending.actions.some((x) => x.kind === 'pass') ? a.kind === 'pass' : true));
  }
  act(d, (a) => a.label === 'Ansage: WIND');
  assert.equal(d.pending.kind, 'announce_attrib'); // zweite Ansage fehlt noch
  assert.ok(!d.pending.actions.some((a) => a.label === 'Ansage: WIND'));
  act(d, (a) => a.label === 'Ansage: FINSTERNIS');
  // jetzt wählt der Gegner eine der beiden; genau diese Monster werden zerstört
  assert.equal(d.pending.player, 1);
  assert.deepEqual(d.pending.actions.map((a) => a.label), ['Ansage: WIND', 'Ansage: FINSTERNIS']);
  act(d, (a) => a.label === 'Ansage: WIND');
  assert.deepEqual(names(d, 1, 'monsters'), ['Summoned Skull']);
  clean(d);
}
{ // zwei Zonen sperren
  const d = await start([['Ground Collapse', HAND]]);
  activate(d, 'Ground Collapse'); until(d, ['select_disfield']);
  assert.equal(d.pending.collect.left, 2);
  act(d, (a) => a.player === 1 && a.sequence === 0);
  act(d, (a) => a.player === 1 && a.sequence === 4);
  until(d, FREE);
  clean(d);
}
{ // Reihenfolge: zuerst angetippt liegt oben
  const top = ['Kuriboh', 'Summoned Skull', 'Luster Dragon'];
  for (const wish of [[1, 0, 2], [2, 1, 0], [1, 2, 0]].map((o) => o.map((i) => top[i]))) {
    const d = await start([['Big Eye', FIELD, 0, SET], ...top.map((n) => [n, DECK])]);
    until(d, FREE);
    const seen = [];
    for (let i = 0; i < 400 && seen.length < 3; i++) {
      for (const e of d.drainEvents()) if (e.kind === 'draw' && e.player === 0 && d.sorted) seen.push(cards[e.codes[0]].name);
      const p = d.pending;
      if (p.kind === 'sort_card') { d.cardsToSort = p.actions.filter((a) => a.kind === 'sort').map((a) => cards[a.code].name); d.wish = [...d.cardsToSort].sort((a, b) => wish.indexOf(a) - wish.indexOf(b));
        for (const n of d.wish) act(d, (a) => a.kind === 'sort' && a.code === id(n)); d.sorted = true; continue; }
      if (p.kind === 'announce_number') { act(d, (a) => a.label === `Ansage: ${Math.max(...p.actions.map((x) => +x.label.replace(/\D/g, '')))}`); continue; }
      const flip = p.actions.find((a) => a.kind === 'pos_change' && a.code === id('Big Eye'));
      if (flip && !d.sorted) d.respond({ actionId: flip.id });
      else if (p.multi) d.respond({ selection: [0] });
      else act(d, FREE.includes(p.kind) ? (a) => a.kind === 'to_ep' : p.actions.some((a) => a.kind === 'pass') ? (a) => a.kind === 'pass' : () => true);
    }
    assert.deepEqual(seen, d.wish.slice(0, 3));
    clean(d);
  }
}
{ // Kartennamen: der ganze Kartenpool steht zur Wahl
  const d = await start([['Mind Crush', SPELL, 0], ['Mirror Force', HAND, 1]]);
  for (let i = 0; i < 60 && d.pending.kind !== 'announce_card'; i++) {
    const trap = d.pending.actions.find((a) => a.kind === 'chain' && a.code === id('Mind Crush'));
    if (trap) d.respond({ actionId: trap.id });
    else if (d.pending.multi) d.respond({ selection: [0] });
    else act(d, (a) => (d.pending.kind === 'select_idlecmd' ? a.kind === 'to_ep' : d.pending.actions.some((x) => x.kind === 'pass') ? a.kind === 'pass' : true));
  }
  assert.ok(d.pending.actions.length > 3000);
  act(d, (a) => a.code === id('Mirror Force')); until(d, FREE);
  assert.ok(names(d, 1, 'grave').includes('Mirror Force'));
  clean(d);
}
{ // Doppeltribut: Kaiser Sea Horse reicht allein für ein LICHT-Monster der Stufe 8
  const d = await start([['Kaiser Sea Horse', FIELD], ['Mystical Elf', FIELD], ['Blue-Eyes White Dragon', HAND]]);
  until(d, FREE); act(d, (a) => a.kind === 'summon' && a.code === id('Blue-Eyes White Dragon'));
  assert.equal(d.pending.kind, 'select_tribute');
  const index = (n) => d.pending.multi.options.find((o) => o.code === id(n)).index;
  assert.ok(d.pending.multi.valid([index('Kaiser Sea Horse')]));
  assert.ok(!d.pending.multi.valid([index('Mystical Elf')]));
  d.respond({ selection: [index('Kaiser Sea Horse')] });
  until(d, FREE);
  assert.ok(names(d, 0, 'monsters').includes('Blue-Eyes White Dragon'));
  assert.ok(names(d, 0, 'monsters').includes('Mystical Elf'));
  clean(d);
}
{ // zwei Zählmarken von derselben von zwei möglichen Karten
  const d = await start([['Magical Exemplar', FIELD], ['Magical Exemplar', FIELD], ['Upstart Goblin', HAND], ['Miracle Restoring', SPELL], ['Dark Magician', 16]]);
  activate(d, 'Upstart Goblin'); until(d, FREE);
  for (let i = 0; i < 20 && d.pending.kind !== 'select_counter'; i++) {
    const trap = d.pending.actions.find((a) => a.code === id('Miracle Restoring'));
    if (trap) d.respond({ actionId: trap.id });
    else if (d.pending.multi) d.respond({ selection: [0] });
    else act(d, (a) => a.kind === (d.pending.kind === 'select_idlecmd' ? 'to_ep' : 'pass'));
  }
  assert.equal(d.pending.kind, 'select_counter');
  const { options, valid } = d.pending.multi;
  const same = options.filter((o) => o.sequence === options[0].sequence).map((o) => o.index);
  assert.deepEqual([options.length, same.length, valid(same), valid([same[0]])], [4, 2, true, false]);
  d.respond({ selection: same });
  for (let i = 0; i < 20 && !names(d, 0, 'monsters').includes('Dark Magician'); i++) d.pending.multi ? d.respond({ selection: [0] }) : act(d, (a) => ['pass', 'place'].includes(a.kind) || d.pending.kind === 'select_position');
  assert.ok(names(d, 0, 'monsters').includes('Dark Magician'));
  clean(d);
}
{ // Der Spielstand verrät von verdeckten Karten des Gegners nichts
  const d = await start([['Summoned Skull', FIELD, 1, SET], ['Mirror Force', SPELL, 1], ['Luster Dragon', HAND, 1]]);
  const opp = d.state(0).players[1];
  for (const c of [...opp.hand, ...opp.monsters, ...opp.spells].filter(Boolean)) {
    assert.deepEqual([c.code, c.type, c.level, c.attack, c.defense], [null, null, null, null, null]);
  }
  clean(d);
}
{ // Zufallsduelle mit dem ganzen Pool: keine Hänger, keine abgelehnten Antworten
  let s = 20100301; const rnd = (n) => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return (s >> 8) % n; };
  const pool = Object.values(cards).filter((c) => !(c.type & 0x4000)), isExtra = (c) => c.type & (64 | 8192);
  const main = pool.filter((c) => !isExtra(c)), extra = pool.filter(isExtra);
  const deck = () => ({ main: Array.from({ length: 40 }, () => main[rnd(main.length)].code), extra: Array.from({ length: 15 }, () => extra[rnd(extra.length)].code) });
  for (let i = 0; i < 12; i++) {
    const d = await createEdisonDuel({ ocg, cards, scripts, deckA: deck(), deckB: deck(), seed: [BigInt(i), 2n, 3n, 4n] });
    for (let n = 0; n < 500 && !d.ended; n++) {
      const p = d.pending;
      assert.ok(p, 'keine Auswahl mehr'); assert.ok(p.multi || p.actions.length, p.kind);
      if (p.multi) { d.botStep(); continue; }
      const useful = p.actions.filter((a) => !['to_ep', 'to_bp', 'pass', 'no', 'cancel', 'keep'].includes(a.kind));
      const from = useful.length && rnd(5) ? useful : p.actions;
      d.respond({ actionId: from[rnd(from.length)].id });
    }
    clean(d);
  }
}
console.log('auswahl: ALL PASS');
