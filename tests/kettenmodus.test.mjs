// Kettenmodus AUTO in echten Duellsituationen: Wann wird gefragt, wann passt er von selbst?
// Spieler 1 (Index 0) ist der Mensch. Wie in der App merkt sich seen die schon gezeigten Fenster.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ocg from '../src/simulator/vendor/ocgcore-wasm/index.js';
import { createEdisonDuel } from '../src/simulator/engine/edison-engine.js';
import { decideChainPrompt, recheckChainPrompt } from '../src/simulator/engine/chain-mode.js';

const load = (n) => JSON.parse(readFileSync(new URL(`../src/data/engine/${n}`, import.meta.url), 'utf8'));
const manifest = load('manifest.json');
const cards = Object.assign({}, ...manifest.cards.map(load));
const scripts = Object.assign({}, ...manifest.scripts.map(load));
const id = (n) => { const c = Object.values(cards).find((x) => x.name === n); assert.ok(c, n); return c.code; };
const HAND = 2, FIELD = 4, SPELL = 8, UP = 1, SET = 8;

const start = (setup) => {
  const zones = {};
  const deck = { main: [...Array(38).fill(id('Mystical Elf')), ...Array(2).fill(id('Peten the Dark Clown'))], extra: [] };
  return createEdisonDuel({ ocg, cards, scripts, deckA: deck, deckB: deck, seed: [1n, 2n, 3n, 4n],
    setup: setup.map(([n, location, controller]) => {
      const k = `${controller}:${location}`;
      return { code: id(n), location, controller, position: location === FIELD ? UP : SET,
        sequence: location === HAND ? 0 : (zones[k] = (zones[k] ?? -1) + 1) };
    }) });
};
// Spielt bis zum Ende von Zug `last`. pick wählt die Aktionen, answer die Antwort auf eine Frage (sonst passen).
// Liefert die gestellten Fragen als „Ereignis: Karten“.
async function play(setup, { last = 2, pick = () => null, answer = () => null, triggers = false } = {}) {
  const d = await start(setup), seen = new Set(), asked = [];
  for (let i = 0; i < 600 && d.pending && d.turn <= last; i++) {
    const p = d.pending;
    let a = null;
    if (p.kind === 'select_chain') {
      if (p.player === 0) {
        const r = decideChainPrompt({ mode: 'auto', pending: p, state: d.state(0), human: 0, seen });
        if (r.action === 'ask') {
          seen.add(r.key);
          const names = p.actions.filter((x) => x.kind === 'chain').map((x) => cards[x.code].name);
          asked.push(`${p.triggers ? 'trigger' : d.moment.kind}: ${names.join(' + ')}`);
          a = answer(p, d);
        }
      }
      if (triggers && p.triggers) a ??= p.actions.find((x) => x.kind === 'chain');
      a ??= p.actions.find((x) => x.kind === 'pass');
    } else a = pick(p, d);
    a ??= p.actions.find((x) => ['yes', 'to_ep'].includes(x.kind)) ?? p.actions[0];
    if (p.multi) d.respond({ selection: p.multi.options.slice(0, Math.max(1, p.multi.min)).map((o) => o.index) });
    else d.respond({ actionId: a.id });
  }
  assert.deepEqual(d.log.filter((l) => /RETRY|^\[core \d/.test(l)), []);
  return { d, asked };
}
// Der Gegner greift in Zug 2 mit allem an, was er hat
const attackAll = (p, d) => (d.turn === 2 ? p.actions.find((x) => x.kind === 'attack') ?? p.actions.find((x) => x.kind === 'to_bp') : null);
const SKULLS = [['Summoned Skull', FIELD, 1], ['Summoned Skull', FIELD, 1]];

for (const card of ['Mirror Force', 'Sakuretsu Armor', 'Magic Cylinder', 'Waboku', 'Hallowed Life Barrier']) {
  test(`${card}: fragt bei jedem der zwei Angriffe genau einmal`, async () => {
    const setup = [...SKULLS, [card, SPELL, 0]];
    if (card === 'Hallowed Life Barrier') setup.push(['Mystical Elf', HAND, 0]); // Kosten: abwerfen
    const { asked } = await play(setup, { pick: attackAll });
    assert.deepEqual(asked, [`attack: ${card}`, `attack: ${card}`]);
  });
}
test('Mehrere Karten zugleich: trotzdem nur eine Frage je Angriff', async () => {
  const { asked } = await play([...SKULLS, ['Sakuretsu Armor', SPELL, 0], ['Waboku', SPELL, 0]], { pick: attackAll });
  assert.deepEqual(asked, Array(2).fill('attack: Sakuretsu Armor + Waboku'));
});
test('Trap Hole: fragt bei gegnerischer Beschwörung, nicht bei der eigenen', async () => {
  const summon = (p) => p.actions.find((x) => x.kind === 'summon');
  const { asked } = await play([['Trap Hole', SPELL, 0], ['Summoned Skull', HAND, 0], ['Gemini Elf', HAND, 0], ['Gemini Elf', HAND, 1]], { pick: summon });
  assert.deepEqual(asked, ['summon: Trap Hole']);
});
test('Ohne Angriff und Beschwörung bleibt es bei Waboku und Sakuretsu Armor still', async () => {
  const { asked } = await play([...SKULLS, ['Waboku', SPELL, 0], ['Sakuretsu Armor', SPELL, 0]]);
  assert.deepEqual(asked, []);
});
test('Zwei eigene freiwillige Auslöser gleichzeitig: fragt, und beide lassen sich aktivieren', async () => {
  const PETEN = 'Peten the Dark Clown';
  const pick = (p) => p.actions.find((x) => x.code === id('Dark Hole') && x.kind !== 'spell_set');
  // Peten holt sich einen weiteren aus dem Deck, davon liegen zwei darin
  const setup = [[PETEN, FIELD, 0], [PETEN, FIELD, 0], ['Dark Hole', HAND, 0]];
  const { d, asked } = await play(setup, { last: 1, pick, answer: (p) => p.actions.find((x) => x.kind === 'chain') });
  assert.equal(asked[0], `trigger: ${PETEN} + ${PETEN}`);
  assert.equal(d.log.filter((l) => /^Kette \d/.test(l) && l.includes(PETEN)).length, 2, d.log.join('\n'));
});
test('Antippen von AUTO bei offener Abfrage: wichtige Frage bleibt, unwichtige passt', async () => {
  const pass = { id: 9, kind: 'pass' };
  const state = { turn: 2, turnPlayer: 1, phase: 8, chain: [], players: [{}, {}], moment: { id: 5, kind: 'attack', player: 1 } };
  const pending = (code, respondsTo) => ({ kind: 'select_chain', actions: [{ id: 1, kind: 'chain', code, respondsTo }, pass] });
  const mirror = pending(id('Mirror Force'), 'attack'), seen = new Set();
  seen.add(decideChainPrompt({ mode: 'auto', pending: mirror, state, seen }).key);
  assert.equal(decideChainPrompt({ mode: 'auto', pending: mirror, state, seen }).action, 'pass');
  for (let i = 0; i < 2; i++) {
    const r = recheckChainPrompt({ mode: 'auto', pending: mirror, state, seen });
    assert.equal(r.action, 'ask'); seen.add(r.key);
  }
  assert.equal(recheckChainPrompt({ mode: 'auto', pending: pending(id('Mystical Space Typhoon'), null), state, seen }).action, 'pass');
  assert.equal(recheckChainPrompt({ mode: 'off', pending: mirror, state, seen }).action, 'pass');
});

// ---- Reihenfolge der Kette: SEGOC und Early Trigger (Edison-Regel 7) ----
// Quelle: edisonformat.net, Compendium „SEGOC And Early Trigger“
const chainOf = (d) => d.log.filter((l) => /^Kette \d/.test(l)).map((l) => l.replace(/^Kette (\d+): (.*) \(S(\d)\)$/, '$1 $2 S$3'));
const use = (...names) => (p) => names.map((n) => p.actions.find((x) => x.code === id(n) && !['spell_set', 'monster_set'].includes(x.kind))).find(Boolean);
const PETEN = 'Peten the Dark Clown', CAIUS = 'Caius the Shadow Monarch';
const board = (...rows) => play([...rows, ['Dark Hole', HAND, 0]], { last: 1, pick: use('Dark Hole'), triggers: true }).then(({ d }) => chainOf(d).slice(1));

test('SEGOC: erst Pflicht-Auslöser (Spieler am Zug, Gegner), dann freiwillige', async () => {
  assert.deepEqual(await board(['Sangan', FIELD, 1], [PETEN, FIELD, 0]), ['1 Sangan S2', `2 ${PETEN} S1`]);
  assert.deepEqual(await board(['Sangan', FIELD, 1], ['Sangan', FIELD, 0]), ['1 Sangan S1', '2 Sangan S2']);
  assert.deepEqual((await board([PETEN, FIELD, 1], [PETEN, FIELD, 0])).slice(0, 2), [`1 ${PETEN} S1`, `2 ${PETEN} S2`]);
});
test('SEGOC: gleichzeitig ausgelöst zählt der Spieler am Zug, auch wenn das der Gegner ist', async () => {
  const pick = (p, d) => (d.turn === 2 ? use('Dark Hole')(p) : null);
  const { d } = await play([['Sangan', FIELD, 0], ['Sangan', FIELD, 1], ['Dark Hole', HAND, 1]], { pick });
  assert.deepEqual(chainOf(d).slice(1), ['1 Sangan S2', '2 Sangan S1']);
});
test('Early Trigger: eigener Sangan als Tribut für Caius ist Glied 1', async () => {
  const own = await play([['Sangan', FIELD, 0], [CAIUS, HAND, 0]], { last: 1, pick: use(CAIUS) });
  assert.deepEqual(chainOf(own.d), ['1 Sangan S1', `2 ${CAIUS} S1`]);
});
// Ergänzung des Cores durch tools/patch-core.mjs
test('Early Trigger über beide Spieler hinweg: Sangan des Gegners als Tribut ist Glied 1', async () => {
  const theirs = await play([['Sangan', FIELD, 1], [CAIUS, HAND, 0], ['Soul Exchange', HAND, 0]], { last: 1, pick: use('Soul Exchange', CAIUS) });
  assert.deepEqual(chainOf(theirs.d).slice(1), ['1 Sangan S2', `2 ${CAIUS} S1`]);
});
test('Weiter anketten: nach der eigenen Antwort auf den Gegner fragt AUTO erneut', async () => {
  const pick = (p, d) => (d.turn === 2 ? use('Heavy Storm')(p) : null);
  const setup = [['Heavy Storm', HAND, 1], ['Mystical Space Typhoon', SPELL, 0], ['Waboku', SPELL, 0], ['Threatening Roar', SPELL, 0], ['Mystical Elf', FIELD, 1], ['Swords of Revealing Light', SPELL, 1]];
  const { d } = await play(setup, { pick, answer: (p, d2) => (d2._chain ? p.actions.find((x) => x.kind === 'chain') : null) });
  assert.equal(chainOf(d).filter((l) => /S1$/.test(l)).length, 3, chainOf(d).join(', '));
});
