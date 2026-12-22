// Endlosschleifen: freiwillige werden nach zwei Wiederholungen gestoppt, Zwangsschleifen enden unentschieden.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ocg from '../src/simulator/vendor/ocgcore-wasm/index.js';
import { createEdisonDuel } from '../src/simulator/engine/edison-engine.js';

const load = (n) => JSON.parse(readFileSync(new URL(`../src/data/engine/${n}`, import.meta.url), 'utf8'));
const cards = load('cards.json');
const scripts = Object.assign({}, ...load('manifest.json').scripts.map(load));
const id = (n) => Object.values(cards).find((x) => x.name === n).code;
const HAND = 2, FIELD = 4;
const FREE = ['select_idlecmd', 'select_battlecmd'];

async function start(setup, extraScripts = {}) {
  const deck = { main: Array(40).fill(id('Mystical Elf')), extra: [] };
  let zone = 0;
  return createEdisonDuel({ ocg, cards, scripts: { ...scripts, ...extraScripts }, deckA: deck, deckB: deck, seed: [1n, 2n, 3n, 4n],
    setup: setup.map(([n, location]) => ({ code: id(n), location, controller: 0, position: location === FIELD ? 1 : 8, sequence: location === FIELD ? zone++ : 0 })) });
}
function settle(d) {
  for (let i = 0; i < 80 && d.pending && !FREE.includes(d.pending.kind); i++) {
    const p = d.pending;
    if (p.multi) d.respond({ selection: [(p.multi.options.find((o) => o.code === id('Gearfried the Iron Knight')) ?? p.multi.options[0]).index] });
    else d.respond({ actionId: (p.actions.find((a) => a.kind === 'yes') ?? p.actions.find((a) => a.kind === 'pass') ?? p.actions[0]).id });
  }
}
const elma = (d) => d.pending?.actions.find((a) => a.kind === 'activate' && a.code === id('Butterfly Dagger - Elma'));
function equipAsOftenAsPossible(d) {
  let n = 0; settle(d);
  for (let a; n < 20 && (a = elma(d)); n++) { d.respond({ actionId: a.id }); settle(d); }
  return n;
}
const LOOP = [['Gearfried the Iron Knight', FIELD], ['Butterfly Dagger - Elma', HAND]];

{ // Elma kehrt zurück, nichts hat sich geändert
  const d = await start(LOOP);
  assert.equal(equipAsOftenAsPossible(d), 2);
  assert.ok(d.pending.actions.some((a) => a.kind === 'to_ep'), 'der Zug lässt sich fortsetzen');
  assert.equal(d.log.filter((l) => l.startsWith('Endlosschleife: ')).length, 1);
  // im nächsten eigenen Zug wieder erlaubt
  const turn = d.turn;
  for (let i = 0; i < 200 && !(d.turn === turn + 2 && d.pending?.kind === 'select_idlecmd'); i++) {
    if (FREE.includes(d.pending.kind)) d.respond({ actionId: d.pending.actions.find((a) => a.kind === 'to_ep').id }); else settle(d);
  }
  assert.ok(elma(d));
  d.destroy();
}
{ // mit Fortschritt (Zählmarken) bleibt die Kombination erlaubt, bis die Bibliothek voll ist
  const d = await start([...LOOP, ['Royal Magical Library', FIELD]]);
  assert.equal(equipAsOftenAsPossible(d), 5); // 3 Zählmarken, danach zwei Wiederholungen
  const draw = d.pending.actions.find((a) => a.kind === 'activate' && a.code === id('Royal Magical Library'));
  d.respond({ actionId: draw.id }); settle(d);
  assert.ok(elma(d), 'nach dem Ziehen ist der Spielstand neu');
  d.destroy();
}
{ // Zwangsschleife: ein Pflichteffekt, der sich nach jeder Kette selbst wieder auslöst
  const code = id('Mystical Elf');
  const forced = `local s,id=GetID()
function s.initial_effect(c)
  local e1=Effect.CreateEffect(c)
  e1:SetType(EFFECT_TYPE_FIELD+EFFECT_TYPE_TRIGGER_F)
  e1:SetCode(EVENT_CHAIN_END)
  e1:SetRange(LOCATION_MZONE)
  e1:SetOperation(function() end)
  c:RegisterEffect(e1)
end`;
  const d = await start([['Mystical Elf', FIELD], ...LOOP], { [`c${code}.lua`]: forced });
  settle(d); d.respond({ actionId: elma(d).id });
  for (let i = 0; i < 50 && !d.ended; i++) settle(d);
  assert.ok(d.ended, 'Zwangsschleife endet'); assert.equal(d.winner, 2);
  d.destroy();
}
console.log('schleifen: ALL PASS');
