// Der Bot nennt Typ und Eigenschaft, wählt Zonen und sortiert mit Grund, nur mit sichtbaren Informationen.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ocg from '../src/simulator/vendor/ocgcore-wasm/index.js';
import { createEdisonDuel } from '../src/simulator/engine/edison-engine.js';
import { botChoose } from '../src/simulator/engine/bot.js';

const load = (n) => JSON.parse(readFileSync(new URL(`../src/data/engine/${n}`, import.meta.url), 'utf8'));
const cards = load('cards.json');
const scripts = Object.assign({}, ...load('manifest.json').scripts.map(load));
const id = (n) => { const c = Object.values(cards).find((x) => x.name === n); assert.ok(c, n); return c.code; };
const HAND = 2, FIELD = 4, SPELL = 8, GRAVE = 16, BANISHED = 32, UP = 1, SET = 8;
const DARK = 32, LIGHT = 16, WIND = 8, WATER = 2, EARTH = 1;
const FIEND = 8n, DRAGON = 8192n, SPELLCASTER = 2n;

async function start(setup) {
  const zones = {};
  const deck = { main: Array(40).fill(id('Mystical Elf')), extra: [] };
  return createEdisonDuel({ ocg, cards, scripts, deckA: deck, deckB: deck, seed: [1n, 2n, 3n, 4n],
    setup: setup.map(([n, location, controller = 0, position = location === SPELL ? SET : UP]) => {
      const k = `${controller}:${location}`, onField = location === FIELD || location === SPELL;
      return { code: id(n), location, controller, position, sequence: onField ? (zones[k] = (zones[k] ?? -1) + 1) : 0 };
    }) });
}
// Spieler 1 aktiviert die Karte; zurück kommen alle Ansagen, Zonen und Sortierungen des Bots
async function bot(card, setup, kinds, wanted) {
  const d = await start(setup), made = [];
  let used = false;
  for (let i = 0; i < 80 && d.pending && made.length < wanted; i++) {
    const p = d.pending;
    if (kinds.includes(p.kind)) {
      const before = p.actions;
      d.botStep();
      made.push({ player: p.player, ...before.find((a) => a.id === d.choices.at(-1).actionId) });
      continue;
    }
    const a = !used && p.player === 0 && p.actions.find((x) => ['activate', 'chain'].includes(x.kind) && x.code === id(card));
    if (a) used = true;
    if (p.multi) d.respond({ selection: [0] });
    else d.respond({ actionId: (a || p.actions.find((x) => ['pass', 'to_ep'].includes(x.kind)) || p.actions[0]).id });
  }
  assert.equal(made.length, wanted, `${card}: Auswahl fehlt`);
  assert.deepEqual(d.log.filter((l) => /RETRY|^\[core \d|\[wrapper\]/.test(l)), []);
  d.destroy();
  return made;
}
const RACE = ['announce_race'], ATTR = ['announce_attrib'];
const parts = (made) => made.map((m) => m.part);

{ // Tribe-Infecting Virus: trifft den Gegner, verschont das eigene Monster
  const made = await bot('Tribe-Infecting Virus', [['Tribe-Infecting Virus', FIELD], ['Summoned Skull', FIELD], ['Kuriboh', HAND],
    ['Summoned Skull', FIELD, 1], ['Luster Dragon', FIELD, 1]], RACE, 1);
  assert.deepEqual(parts(made), [DRAGON]);
}
{ // Earthshaker: Bot nennt die zwei stärksten gegnerischen, der Bot als Gegner opfert dann sein schwächeres
  const made = await bot('Earthshaker', [['Earthshaker', SPELL], ['Giant Soldier of Stone', FIELD],
    ['Summoned Skull', FIELD, 1], ['Luster Dragon', FIELD, 1]], ATTR, 3);
  assert.deepEqual(parts(made), [DARK, WIND, WIND]);
  assert.deepEqual(made.map((m) => m.player), [0, 0, 1]);
}
{ // Rivalry of Warlords / Gozen Match: jeder behält sein wertvollstes Monster
  const field = [['Summoned Skull', FIELD], ['Blue-Eyes White Dragon', FIELD], ['Kuriboh', FIELD, 1], ['Luster Dragon', FIELD, 1]];
  assert.deepEqual(parts(await bot('Rivalry of Warlords', [['Rivalry of Warlords', SPELL], ...field], RACE, 2)), [DRAGON, DRAGON]);
  assert.deepEqual(parts(await bot('Gozen Match', [['Gozen Match', SPELL], ...field], ATTR, 2)), [LIGHT, WIND]);
}
{ // DNA Checkup: der Gegner rät nach den Karten, die er schon gesehen hat
  const made = await bot('DNA Checkup', [['DNA Checkup', SPELL], ['Mystical Elf', FIELD, 0, SET],
    ['Luster Dragon', GRAVE], ['Luster Dragon', GRAVE], ['Tribe-Infecting Virus', GRAVE]], ATTR, 2);
  assert.deepEqual(parts(made), [WIND, WATER]);
  assert.equal(made[0].player, 1);
}
{ // Abyssal Designator: Eigenschaft und Typ passen zu einem Monster, ohne Hinweis zum häufigsten
  const seen = [['Mystical Elf', GRAVE, 1], ['Mystical Elf', GRAVE, 1], ['Summoned Skull', GRAVE, 1]];
  assert.deepEqual(parts(await bot('Abyssal Designator', [['Abyssal Designator', HAND], ...seen], [...RACE, ...ATTR], 2)), [LIGHT, SPELLCASTER]);
  assert.deepEqual(parts(await bot('Abyssal Designator', [['Abyssal Designator', HAND]], [...RACE, ...ATTR], 2)), [DARK, FIEND]);
}
{ // Verdeckte Karten des Gegners ändern die Ansage nicht
  const secret = (n) => bot('Abyssal Designator', [['Abyssal Designator', HAND], ['Giant Soldier of Stone', GRAVE, 1],
    [n, FIELD, 1, SET], [n, FIELD, 1, SET], [n, HAND, 1], [n, HAND, 1], [n, BANISHED, 1, SET], [n, BANISHED, 1, SET]], [...RACE, ...ATTR], 2);
  const a = parts(await secret('Luster Dragon'));
  assert.equal(a[0], EARTH);
  assert.deepEqual(a, parts(await secret('Kuriboh')));
}
{ // Zonen: Ground Collapse sperrt zwei Zonen des Gegners
  const made = await bot('Ground Collapse', [['Ground Collapse', HAND]], ['select_disfield'], 2);
  assert.deepEqual(made.map((m) => m.part.player), [1, 1]);
}
{ // Es zählt der aktuelle Typ auf dem Feld, nicht der aufgedruckte
  const d = await start([['Luster Dragon', FIELD, 1], ['Summoned Skull', FIELD, 1, SET]]);
  const [open, hidden] = d.state(0).players[1].monsters;
  assert.deepEqual([open.race, open.attribute, hidden.race, hidden.attribute], [Number(DRAGON), WIND, null, null]);
  const state = d.state(0);
  Object.assign(state.players[1].monsters[0], { race: Number(FIEND) });
  const actions = [DRAGON, FIEND].map((part, i) => ({ id: i, kind: 'announce', part }));
  assert.equal(botChoose({ player: 0, kind: 'announce_race', actions }, state).actionId, 1);
  d.destroy();
}
{ // Sortieren: ohne Monster kommt zuerst ein beschwörbares, mit Monster die beste Karte; Ketten bleiben
  const names = ['Blue-Eyes White Dragon', 'Luster Dragon', 'Mirror Force'];
  const order = (hand, deckTop = true) => {
    const state = { turn: 1, turnPlayer: 0, phase: 4, lp: [8000, 8000], chain: [], cardInfo: cards,
      players: [{ hand: hand.map((n) => ({ code: id(n) })) }, {}] };
    let actions = [{ id: 9, kind: 'keep' }, ...names.map((n, i) => ({ id: i, kind: 'sort', code: id(n), part: i }))];
    const out = [];
    while (actions.length && !out.includes(9)) {
      const { actionId } = botChoose({ player: 0, kind: 'sort_card', deckTop, actions }, state);
      out.push(actionId);
      actions = actions.filter((a) => a.id !== actionId && a.kind !== 'keep');
    }
    return out;
  };
  assert.deepEqual(order([]), [1, 2, 0]);
  assert.deepEqual(order(['Mystical Elf']), [2, 1, 0]);
  assert.deepEqual(order([], false), [9]);
  const sorted = await bot('Spellbook Organization', [['Spellbook Organization', HAND]], ['sort_card'], 3);
  assert.deepEqual(sorted.map((a) => a.kind), ['sort', 'sort', 'sort']);
}
console.log('ansagen-bot: ALL PASS');
