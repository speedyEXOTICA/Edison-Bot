// Damage Step von 2010 mit sieben Zeitpunkten, geprüft gegen edisonformat.com „Battle Phase“ und
// Time Wizard Rulings, Regel 8. Der Core fasst Zeitpunkte ohne eigene Auswahl zusammen; geprüft werden
// die Fenster, in denen ein Spieler handeln kann, und die Reihenfolge der Ketten.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ocg from '../src/simulator/vendor/ocgcore-wasm/index.js';
import { createEdisonDuel } from '../src/simulator/engine/edison-engine.js';

const load = (n) => JSON.parse(readFileSync(new URL(`../src/data/engine/${n}`, import.meta.url), 'utf8'));
const cards = load('cards.json');
const scripts = Object.assign({}, ...load('manifest.json').scripts.map(load));
const id = (n) => { const c = Object.values(cards).find((x) => x.name === n); assert.ok(c, n); return c.code; };
const HAND = 2, FIELD = 4, SPELL = 8, UP = 1, SET = 8;
const FREE = ['select_idlecmd', 'select_battlecmd'];

// Spieler 2 greift in Zug 2 mit seinem ersten Monster das erste Monster von Spieler 1 an.
// Liefert je Fenster die angebotenen Karten und die Kettenglieder in ihrer Reihenfolge.
async function battle(setup, use = () => null) {
  const zones = {};
  const deck = { main: Array(40).fill(id('Mystical Elf')), extra: [] };
  const d = await createEdisonDuel({ ocg, cards, scripts, deckA: deck, deckB: deck, seed: [1n, 2n, 3n, 4n],
    setup: setup.map(([n, location, controller, position = location === FIELD ? UP : SET]) => {
      const k = `${controller}:${location}`, onField = location === FIELD || location === SPELL;
      return { code: id(n), location, controller, position, sequence: onField ? (zones[k] = (zones[k] ?? -1) + 1) : 0 };
    }) });
  // Fensternamen: im Damage Step nach duel.damageWindow, davor nach den Zeitangaben des Cores
  const TIMING = { 0x1000: 'Angriff', 0x1000000: 'Battle Step' };
  const WINDOW = { start: 'Beginn', before: 'vor Berechnung', calc: 'Berechnung', after: 'nach Berechnung', end: 'nach Berechnung' };
  const windows = {}, from = {}, hidden = {}; let where = null, attacked = false;
  const elfFirst = (o) => (o.code === id('Mystical Elf') ? 0 : 1);
  for (let i = 0; i < 400 && d.pending; i++) {
    const p = d.pending;
    if (p.kind === 'select_idlecmd') { d.respond({ actionId: p.actions.find((a) => a.kind === (d.turn === 2 ? 'to_bp' : 'to_ep')).id }); continue; }
    if (p.kind === 'select_battlecmd') {
      if (attacked) break;
      attacked = true; from.log = d.log.length; where = 'Angriff';
      d.respond({ actionId: p.actions.find((a) => a.kind === 'attack').id }); continue;
    }
    if (attacked && p.kind === 'select_chain') {
      const hint = p.raw.hint_timing || 0;
      const named = WINDOW[d.damageWindow] ?? Object.entries(TIMING).find(([bit]) => hint & bit)?.[1];
      if (p.player === 1 && !d.log.at(-1).startsWith('Kette')) where = named ?? where;
      hidden[where] ??= !!((d.state(0).players[0].monsters[0]?.position ?? 0) & 10);
      for (const a of p.actions) if (a.kind === 'chain') (windows[where] ??= new Set()).add(cards[a.code].name);
      const wish = p.actions.find((a) => a.kind === 'chain' && use(cards[a.code].name, where, !/^Kette/.test(d.log.at(-1)) && d.log.slice(from.log).some((l) => l.startsWith('Auflösung'))));
      if (wish) { d.respond({ actionId: wish.id }); continue; }
    }
    if (p.multi) d.respond({ selection: [...p.multi.options].sort((a, b) => elfFirst(a) - elfFirst(b)).slice(0, Math.max(1, p.multi.min)).map((o) => o.index) });
    else d.respond({ actionId: (p.actions.find((a) => a.kind === 'yes') ?? p.actions.find((a) => a.kind === 'pass') ?? p.actions[0]).id });
  }
  const chains = d.log.slice(from.log).filter((l) => /^Kette \d/.test(l)).map((l) => l.replace(/^Kette (\d+): (.*) \(S\d\)$/, '$1 $2'));
  assert.deepEqual(d.log.filter((l) => /RETRY|^\[core \d/.test(l)), []);
  return { d, chains, hidden, in: (w) => [...(windows[w] ?? [])].sort(), when: (n) => Object.keys(windows).filter((w) => windows[w].has(n)) };
}
const K = 'Blackwing - Kalut the Moon Shadow', SKULL = ['Summoned Skull', FIELD, 1], SIROCCO = ['Blackwing - Sirocco the Dawn', FIELD, 0];
const during = (n, w) => (x, at) => x === n && at === w;
const before = (d, a, b) => { const i = d.log.findIndex((l) => l.includes(a)), j = d.log.findIndex((l) => l.includes(b)); assert.ok(i >= 0 && j >= 0 && i < j, `${a} vor ${b}\n${d.log.slice(-25).join('\n')}`); };
const lp = (r) => r.d.log.filter((l) => /erhält \d+ Schaden/.test(l)).join();
const results = [];
const check = async (name, fn) => { await fn(); results.push(name); };

await check('Zauber/Fallen: Angriff und Battle Step frei, im Damage Step nur ATK/DEF und nur bis vor die Berechnung', async () => {
  const r = await battle([SIROCCO, SKULL, ...['Shrink', 'Book of Moon', 'Mirror Force', 'Compulsory Evacuation Device', 'Forbidden Chalice'].map((n) => [n, SPELL, 0]), [K, HAND, 0], ['Kuriboh', HAND, 0]]);
  assert.deepEqual(r.in('Angriff'), ['Book of Moon', 'Compulsory Evacuation Device', 'Forbidden Chalice', 'Mirror Force', 'Shrink']);
  assert.deepEqual(r.in('Battle Step'), ['Book of Moon', 'Compulsory Evacuation Device', 'Forbidden Chalice', 'Shrink']);
  for (const w of ['Beginn', 'vor Berechnung']) assert.deepEqual(r.in(w), [K, 'Forbidden Chalice', 'Shrink'], w);
  assert.deepEqual(r.in('Berechnung'), [K, 'Kuriboh']);
  assert.deepEqual(r.in('nach Berechnung'), []);
});
await check('Kalut und Honest wirken noch während der Schadensberechnung', async () => {
  assert.match(lp(await battle([SIROCCO, SKULL, [K, HAND, 0]], during(K, 'Berechnung'))), /S2 erhält 900 /);
  assert.match(lp(await battle([['Mystical Elf', FIELD, 0], SKULL, ['Honest', HAND, 0]], during('Honest', 'Berechnung'))), /S2 erhält 800 /);
});
await check('Psychic Commander nur vor, Injection Fairy Lily nur während der Berechnung', async () => {
  assert.deepEqual((await battle([['Psychic Snail', FIELD, 0], SKULL, ['Psychic Commander', FIELD, 0]])).when('Psychic Commander'), ['Beginn', 'vor Berechnung']);
  assert.deepEqual((await battle([['Injection Fairy Lily', FIELD, 0], SKULL])).when('Injection Fairy Lily'), ['Berechnung']);
});
await check('Während der Berechnung nur eine Kette, davor mehrere', async () => {
  let used = 0;
  const calc = await battle([SIROCCO, SKULL, [K, HAND, 0], [K, HAND, 0]], (x, w, solved) => x === K && w === 'Berechnung' && (used === 0 || solved) && ++used);
  assert.deepEqual(calc.chains, [`1 ${K}`]);
  used = 0;
  const start = await battle([SIROCCO, SKULL, [K, HAND, 0], [K, HAND, 0]], (x, w, solved) => x === K && w !== 'Berechnung' && (used === 0 || solved) && ++used);
  assert.deepEqual(start.chains, [`1 ${K}`, `1 ${K}`]);
});
await check('Konterfallen und annullierende Monster antworten auch während der Berechnung', async () => {
  for (const [n, where] of [['Divine Wrath', SPELL], ['Herald of Orange Light', HAND], ['Light and Darkness Dragon', FIELD]]) {
    const r = await battle([SIROCCO, SKULL, [K, HAND, 0], [n, where, 1], ['Mystical Shine Ball', HAND, 1]], (x, w) => (x === K && w === 'Berechnung') || x === n);
    assert.deepEqual(r.chains, [`1 ${K}`, `2 ${n}`]);
    assert.match(lp(r), /S1 erhält 500 /, n);
  }
});
await check('My Body as a Shield nie im Damage Step, Stardust Dragon schon', async () => {
  const r = await battle([['Ryko, Lightsworn Hunter', FIELD, 0, SET], SKULL, ['Stardust Dragon', FIELD, 1], ['My Body as a Shield', SPELL, 1]]);
  assert.equal(r.when('Stardust Dragon').length, 1);
  assert.deepEqual(r.when('My Body as a Shield'), []);
});
await check('Nach einer Kette in der Berechnung bleiben spätere Karten erlaubt', async () => {
  const r = await battle([['Blackwing - Sirocco the Dawn', FIELD, 0], ['Blue-Eyes White Dragon', FIELD, 1], [K, HAND, 0], ['Divine Wrath', SPELL, 1], ['Mystical Elf', HAND, 1], ['Michizure', SPELL, 0]], (x, w) => (x === K && w === 'Berechnung') || x === 'Divine Wrath' || x === 'Michizure');
  assert.deepEqual(r.chains, [`1 ${K}`, '2 Divine Wrath', '1 Michizure']);
});
await check('Beginn des Damage Step: Zerstörung, ohne das verdeckte Monster aufzudecken', async () => {
  const { d } = await battle([['Snowman Eater', FIELD, 0, SET], ['Mystic Swordsman LV2', FIELD, 1]]);
  before(d, 'Kette 1: Mystic Swordsman', 'Snowman Eater wird auf den Friedhof');
  assert.ok(!d.log.some((l) => /^Kampf: |^Kette 1: Snowman/.test(l)));
});
await check('Verdecktes Angriffsziel: am Beginn noch verdeckt, vor der Berechnung offen, beide Male darf man handeln', async () => {
  const set = ['Mystical Elf', FIELD, 0, SET], shrink = ['Shrink', SPELL, 1];
  for (const at of ['Beginn', 'vor Berechnung']) {
    const r = await battle([set, SKULL, shrink], during('Shrink', at));
    assert.deepEqual([r.hidden.Beginn, r.chains], [true, ['1 Shrink']], at);
  }
  const both = await battle([set, SKULL, shrink, shrink], () => null);
  assert.deepEqual([both.hidden.Beginn, both.hidden['vor Berechnung']], [true, false]);
  assert.deepEqual(both.when('Shrink').slice(-2), ['Beginn', 'vor Berechnung']);
});
await check('Auch nach einem Auslöser am Beginn folgt das Fenster vor der Berechnung', async () => {
  const r = await battle([['Mystical Elf', FIELD, 0, SET], ['Mystic Swordsman LV2', FIELD, 1], ['Light and Darkness Dragon', FIELD, 0], ['Shrink', SPELL, 1]]);
  assert.deepEqual(r.chains, ['1 Mystic Swordsman LV2', '2 Light and Darkness Dragon']);
  assert.ok(r.when('Shrink').includes('vor Berechnung'));
});
await check('Anzeige und Bot: Der Bot hebt seinen Boost auf, bis das Ziel offen liegt', async () => {
  const deck = { main: Array(40).fill(id('Mystical Elf')), extra: [] };
  const put = (n, location, controller, position) => ({ code: id(n), location, controller, position, sequence: 0 });
  // Sirocco (2000) greift ein verdecktes Monster mit 2100 DEF an, Kalut dreht den Kampf
  const d = await createEdisonDuel({ ocg, cards, scripts, deckA: deck, deckB: deck, seed: [1n, 2n, 3n, 4n],
    setup: [put('Gear Golem the Moving Fortress', FIELD, 0, SET), put('Blackwing - Sirocco the Dawn', FIELD, 1, UP), put(K, HAND, 1, UP)] });
  const offered = [];
  for (let i = 0; i < 200 && d.pending && !d.ended; i++) {
    const p = d.pending, kalut = p.kind === 'select_chain' && p.player === 1 && p.actions.find((a) => a.code === id(K));
    if (kalut) { const s = d.state(1); d.botStep(); offered.push([s.damageWindow, s.targetFacedown, s.phaseName, d.log.at(-1).startsWith('Kette 1')]); if (d.log.some((l) => l.startsWith('Kette 1'))) break; continue; }
    const want = { select_idlecmd: d.turn === 2 ? 'to_bp' : 'to_ep', select_battlecmd: 'attack' }[p.kind];
    if (p.multi) d.respond({ selection: p.multi.options.slice(0, Math.max(1, p.multi.min)).map((o) => o.index) });
    else d.respond({ actionId: (p.actions.find((a) => a.kind === want) ?? p.actions.find((a) => a.kind === 'pass') ?? p.actions[0]).id });
  }
  assert.deepEqual(offered.map((o) => o.slice(0, 3)), [['start', true, 'Beginn Damage Step'], ['before', false, 'Vor Berechnung']]);
  assert.ok(d.log.some((l) => l.startsWith(`Kette 1: ${K}`)));
});
await check('Flippeffekte nach dem Schaden, aber bevor das Monster das Feld verlässt', async () => {
  const { d } = await battle([['Ryko, Lightsworn Hunter', FIELD, 0, SET], SKULL]);
  before(d, 'Kampf: ', 'Kette 1: Ryko'); before(d, 'Kette 1: Ryko', 'Ryko, Lightsworn Hunter wird auf den Friedhof');
});
await check('Erst Schadens-Auslöser, dann Effekte nach der Berechnung', async () => {
  assert.deepEqual((await battle([['D.D. Warrior Lady', FIELD, 0], SKULL, ['Tragoedia', HAND, 0]], (x) => x === 'D.D. Warrior Lady' || x === 'Tragoedia')).chains, ['1 Tragoedia', '1 D.D. Warrior Lady']);
  const g = await battle([['Gorz the Emissary of Darkness', HAND, 0], SKULL], (x) => x.startsWith('Gorz'));
  before(g.d, 'Schaden (LP', 'Kette 1: Gorz');
});
await check('Zerstörungs-Auslöser erst, wenn das Monster auf dem Friedhof liegt', async () => {
  const { d } = await battle([['Sangan', FIELD, 0], SKULL]);
  before(d, 'Sangan wird auf den Friedhof', 'Kette 1: Sangan');
});
await check('Zwei Monster mit 0 ATK zerstören einander, 0 ATK zerstört 0 DEF nicht', async () => {
  const gone = (r) => r.d.log.filter((l) => l.endsWith('wird auf den Friedhof gelegt')).map((l) => l.split(' wird')[0]);
  assert.deepEqual(gone(await battle([['Ojama Green', FIELD, 0], ['Ojama Green', FIELD, 1]])), ['Ojama Green', 'Ojama Green']);
  assert.deepEqual(gone(await battle([['Protective Soul Ailin', FIELD, 0, 4], ['Ojama Green', FIELD, 1]])), []);
});

console.log(results.map((r) => `  ok  ${r}`).join('\n') + '\nALL PASS');
