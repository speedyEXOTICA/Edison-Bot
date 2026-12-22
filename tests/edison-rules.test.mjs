// Kartenwirkung von 2010: spielt jede Situation mit den Edison-Skripten und zur
// Gegenprobe mit den heutigen Skripten.  Aufruf: node tests/edison-rules.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ocg from '../src/simulator/vendor/ocgcore-wasm/index.js';
import { createEdisonDuel } from '../src/simulator/engine/edison-engine.js';

const load = (n) => JSON.parse(readFileSync(new URL(`../src/data/engine/${n}`, import.meta.url), 'utf8'));
const cards = load('cards.json');
const today = Object.assign({}, ...[1, 2, 3].map((i) => load(`scripts-${i}.json`)));
const edison = { ...today, ...load('scripts-edison.json') };
const errata = load('../catalog/edison-errata.json');
const byName = new Map(Object.values(cards).map((c) => [c.name, c.code]));
const id = (n) => { const c = byName.get(n); assert.ok(c, `Karte fehlt: ${n}`); return c; };
const HAND = 2, FIELD = 4, SPELL = 8, GRAVE = 16, DECK = 1, EXTRA = 64;
const UP = 1, UP_DEF = 4, SET = 8;
const FILLER = id('Mystical Elf');

// setup: [Name, Ort, Spieler=0, Position=offen, Zone]
async function start(scripts, setup, startingLP) {
  const seq = {};
  const list = setup.map(([n, location, controller = 0, position, sequence]) => {
    const k = `${controller}:${location}`;
    const pos = position ?? (location === FIELD || location === SPELL || location === GRAVE ? UP : SET);
    return { code: id(n), location, controller, position: pos,
      sequence: sequence ?? (location === FIELD || location === SPELL ? (seq[k] = (seq[k] ?? -1) + 1) : location === DECK ? 1 : 0) }; // Deck: 1 = unten, sonst sofort gezogen
  });
  const deck = { main: Array(40).fill(FILLER), extra: [] };
  return createEdisonDuel({ ocg, cards, scripts, deckA: deck, deckB: deck, seed: [1n, 2n, 3n, 4n], setup: list, startingLP });
}
// beantwortet alles außer freien Zügen: Ketten passen, Ja sagen, erste erlaubte Wahl
function settle(d, prefer = {}) {
  for (let i = 0; i < 80 && d.pending && !['select_idlecmd', 'select_battlecmd'].includes(d.pending.kind); i++) {
    const p = d.pending;
    if (prefer.stop?.(p)) return p;
    if (p.multi) {
      const o = prefer.pick ? [...p.multi.options].sort((a, b) => prefer.pick(b) - prefer.pick(a)) : p.multi.options;
      const n = Math.max(1, p.multi.min || 1);
      d.respond({ selection: o.slice(0, n).map((x) => x.index) });
    } else {
      const wish = prefer.pick && p.actions.filter((x) => x.code && !['chain', 'yes', 'no'].includes(x.kind)).sort((a, b) => prefer.pick(b) - prefer.pick(a))[0];
      const a = (wish && prefer.pick(wish) ? wish : null) ?? p.actions.find((x) => x.kind === 'yes') ?? p.actions.find((x) => x.kind === 'pass') ?? p.actions[0];
      d.respond({ actionId: a.id });
    }
  }
  return null;
}
const find = (d, kind, name) => d.pending?.actions.find((a) => a.kind === kind && (!name || a.code === id(name)));
function play(d, kind, name, prefer) {
  const a = find(d, kind, name);
  if (!a) return false;
  d.respond({ actionId: a.id }); settle(d, prefer);
  return true;
}
const at = (d, where, name, pl = 0) => d.state(pl).players[pl][where].filter((c) => c && c.code === id(name)).length;
const errors = (d) => d.log.filter((l) => /^\[core \d/.test(l));

const results = [], failed = [];
async function check(title, setup, fn, wantEdison = true, wantToday = false, lp = 8000) {
  for (const [label, scripts, want] of [['Edison', edison, wantEdison], ['heute', today, wantToday]]) {
    const d = await start(scripts, setup, lp);
    settle(d);
    let got;
    try {
      got = fn(d);
      assert.deepEqual(errors(d), [], 'Skriptfehler');
      assert.deepEqual(got, want);
    } catch (e) {
      failed.push(`${title} (${label}): erwartet ${JSON.stringify(want)}, erhalten ${JSON.stringify(got)} – ${e.message.split('\n')[0]}` +
        (process.env.VERBOSE ? '\n' + d.log.slice(2).join('\n') : ''));
    }
    d.destroy();
  }
  results.push(title);
}

// 1. Alle Edison-Skripte laden fehlerfrei; Texte und Skripte passen zusammen
{
  const codes = Object.keys(load('scripts-edison.json')).filter((f) => /^c\d/.test(f)).map((f) => Number(f.slice(1, -4)));
  const ruleOnly = [17078030, 41925941, 67196946, 84389640, 80604091, // LP-Kosten; zweite Ausgabe von Ultimate Offering
    85215458, 37742478]; // Kalut und Honest: auch während der Schadensberechnung
  for (const code of codes.filter((c) => !ruleOnly.includes(c))) {
    assert.ok(errata[code], `kein Edison-Hinweis für ${cards[code].name}`);
    assert.ok(!errata[code].simToday, `${cards[code].name}: Hinweis widerspricht Skript`);
    const loc = (cards[code].type & (64 | 8192)) ? EXTRA : HAND;
    const d = await start(edison, [[cards[code].name, loc]]);
    assert.deepEqual(errors(d), [], cards[code].name);
    d.destroy();
  }
  results.push(`${codes.length} Skripte laden`);
}
// 2. Wirkung
const twice = (kind, a, b = a, prefer) => (d) => play(d, kind, a, prefer) && play(d, kind, b, prefer);
await check('Rescue Cat zweimal pro Zug', [['Rescue Cat', FIELD], ['Rescue Cat', FIELD],
  ...Array(4).fill(['X-Saber Airbellum', DECK])], twice('activate', 'Rescue Cat'));
await check('Catapult Turtle zweimal pro Zug', [['Catapult Turtle', FIELD], ['Mystical Elf', FIELD], ['Mystical Elf', FIELD]],
  twice('activate', 'Catapult Turtle', undefined, { pick: (o) => o.code === FILLER }));
await check('Mind Master zweimal pro Zug', [['Mind Master', FIELD], ['Krebons', FIELD], ['Krebons', FIELD],
  ['Krebons', DECK], ['Krebons', DECK]], twice('activate', 'Mind Master'));
await check('Brionac gibt eigene Karte zurück', [['Brionac, Dragon of the Ice Barrier', FIELD], ['Mystical Elf', FIELD]],
  (d) => play(d, 'activate', 'Brionac, Dragon of the Ice Barrier', { pick: (o) => (o.location === FIELD && o.code === FILLER) }) &&
    at(d, 'monsters', 'Mystical Elf') === 0);
await check('Goyo mit Empfänger ohne ERDE', [['Krebons', FIELD], ['Mystical Elf', FIELD], ['Goyo Guardian', EXTRA]],
  (d) => play(d, 'special_summon', 'Goyo Guardian') && at(d, 'monsters', 'Goyo Guardian') === 1);
await check('Brain Control nimmt Synchro', [['Brain Control', HAND], ['Stardust Dragon', FIELD, 1]],
  (d) => play(d, 'activate', 'Brain Control') && at(d, 'monsters', 'Stardust Dragon') === 1);
await check('Sangan sucht je Kopie', [['Dark Hole', HAND], ['Sangan', FIELD], ['Sangan', FIELD], ['Krebons', DECK], ['Krebons', DECK]],
  (d) => { play(d, 'activate', 'Dark Hole', { pick: (o) => o.code === id('Krebons') }); return at(d, 'hand', 'Krebons'); }, 2, 1);
const NV = ['Necrovalley', SPELL, 0, UP, 5];
await check('Necrovalley: Effekt ohne Ziel klappt', [NV, ['Red-Eyes Darkness Metal Dragon', FIELD], ['Luster Dragon', GRAVE]],
  (d) => { play(d, 'activate', 'Red-Eyes Darkness Metal Dragon'); return at(d, 'monsters', 'Luster Dragon'); }, 1, 0);
await check('Necrovalley: Effekt mit Ziel wird annulliert', [NV, ['Monster Reborn', HAND], ['Luster Dragon', GRAVE]],
  (d) => { play(d, 'activate', 'Monster Reborn'); return at(d, 'monsters', 'Luster Dragon'); }, 0, 0);
await check('Quickdraw ist aktivierter Effekt', [['Quickdraw Synchron', HAND], ['Dandylion', HAND]],
  (d) => { const ok = play(d, 'activate', 'Quickdraw Synchron', { pick: (o) => o.code === id('Dandylion') });
    return ok && at(d, 'monsters', 'Quickdraw Synchron') === 1 && at(d, 'grave', 'Dandylion') === 1; });
const prisma = [['Elemental HERO Prisma', FIELD], ['Gladiator Beast Gyzarus', EXTRA], ['Gladiator Beast Bestiari', DECK]];
await check('Prisma legt Material ab', prisma,
  (d) => { play(d, 'activate', 'Elemental HERO Prisma'); return at(d, 'grave', 'Gladiator Beast Bestiari'); }, 1, 1);
await check('Prisma: Ablegen ist keine Kosten', prisma, (d) => {
  d.respond({ actionId: find(d, 'activate', 'Elemental HERO Prisma').id });
  // heute wird beim Aktivieren vorgezeigt, 2010 erst bei der Auflösung
  settle(d); const all = d.log.join('\n');
  return all.indexOf('Auswahl') > all.indexOf('Auflösung');
});
const tributeOptions = (d) => {
  play(d, 'activate', 'Soul Exchange');
  d.respond({ actionId: find(d, 'summon', 'Caius the Shadow Monarch').id });
  settle(d, { pick: (o) => o.controller === 0 });
  return at(d, 'grave', 'Mystical Elf');
};
await check('Soul Exchange: eigener Tribut erlaubt', [['Soul Exchange', HAND], ['Caius the Shadow Monarch', HAND],
  ['Mystical Elf', FIELD], ['Luster Dragon', FIELD, 1]], tributeOptions, 1, 0);
await check('Soul Exchange: gegnerischer Tribut möglich', [['Soul Exchange', HAND], ['Caius the Shadow Monarch', HAND],
  ['Luster Dragon', FIELD, 1]], (d) => { play(d, 'activate', 'Soul Exchange');
  return play(d, 'summon', 'Caius the Shadow Monarch') && at(d, 'grave', 'Luster Dragon', 1) === 1; }, true, true);
await check('Soul Exchange: Tribut auch für Kosten', [['Soul Exchange', HAND], ['Catapult Turtle', FIELD], ['Luster Dragon', FIELD, 1]],
  (d) => { play(d, 'activate', 'Soul Exchange'); play(d, 'activate', 'Catapult Turtle', { pick: (o) => o.controller === 1 });
    return at(d, 'grave', 'Luster Dragon', 1); }, 1, 1);
await check('Future Fusion legt Material sofort ab', [['Future Fusion', HAND], ['Elemental HERO Flame Wingman', EXTRA],
  ['Elemental HERO Avian', DECK], ['Elemental HERO Burstinatrix', DECK]],
  (d) => { play(d, 'activate', 'Future Fusion'); return at(d, 'grave', 'Elemental HERO Avian'); }, 1, 0);
await check('Darkness Approaches: verdeckte Angriffsposition', [['Darkness Approaches', HAND], ['Luster Dragon', FIELD, 1]],
  (d) => { play(d, 'activate', 'Darkness Approaches'); return d.state(1).players[1].monsters[0].position; }, 2, 8);
await check('Union: nur 1 je Monster', [['Machina Gearframe', FIELD], ['Machina Gearframe', FIELD], ['Machina Soldier', FIELD]],
  (d) => { const p = { pick: (o) => o.code === id('Machina Soldier') };
    play(d, 'activate', 'Machina Gearframe', p); play(d, 'activate', 'Machina Gearframe', p);
    return at(d, 'spells', 'Machina Gearframe'); }, 1, 2);
await check('Fortune Lady Light löst verdeckt aus', [['Dark Hole', HAND], ['Fortune Lady Light', FIELD, 0, SET], ['Fortune Lady Fire', DECK]],
  (d) => { play(d, 'activate', 'Dark Hole'); return at(d, 'monsters', 'Fortune Lady Fire'); }, 1, 0);
await check('Ancient Fairy Dragon sucht gleichen Namen', [['Ancient Fairy Dragon', FIELD], NV, ['Necrovalley', DECK]],
  (d) => { play(d, 'activate', 'Ancient Fairy Dragon', { pick: () => 0 });
    if (!at(d, 'grave', 'Necrovalley')) play(d, 'activate', 'Ancient Fairy Dragon');
    return at(d, 'hand', 'Necrovalley'); }, 1, 0);
await check('Swap Frog: zweiter Frosch darf zurückgeben', [['Swap Frog', FIELD], ['Swap Frog', FIELD], ['Mystical Elf', FIELD], ['Mystical Elf', FIELD]],
  twice('activate', 'Swap Frog', undefined, { pick: (o) => o.code === FILLER }));
await check('Ryko zerstört gewähltes Ziel und legt 3 ab', [['Ryko, Lightsworn Hunter', FIELD, 0, SET], ['Luster Dragon', FIELD, 1]],
  (d) => { play(d, 'pos_change', 'Ryko, Lightsworn Hunter', { pick: (o) => o.controller === 1 });
    return [at(d, 'grave', 'Luster Dragon', 1), at(d, 'grave', 'Mystical Elf')]; }, [1, 3], [1, 3]);
await check('Strike Ninja: zwei Kopien pro Zug', [['Strike Ninja', FIELD], ['Strike Ninja', FIELD], ...Array(4).fill(['Krebons', GRAVE])],
  (d) => { let n = 0;
    for (let i = 0; i < 2; i++) if (play(d, 'activate', 'Strike Ninja')) n++;
    return n; }, 2, 1);
// Kampf in Zug 2 (Spieler 2 greift an)
const attack = (name) => (d) => {
  play(d, 'to_ep'); settle(d);
  if (!play(d, 'to_bp')) return 'keine Battle Phase';
  d.respond({ actionId: find(d, 'attack', 'Luster Dragon').id });
  let asked = false;
  settle(d, { stop: (p) => { if (p.player === 0 && p.actions.some((a) => a.code === id(name))) asked = true; return false; } });
  return asked;
};
await check('Cyber Phoenix verdeckt angegriffen: kein Ziehen', [['Cyber Phoenix', FIELD, 0, SET], ['Luster Dragon', FIELD, 1]], attack('Cyber Phoenix'), false, true);
await check('Cyber Phoenix offen angegriffen: Ziehen', [['Cyber Phoenix', FIELD, 0, UP], ['Luster Dragon', FIELD, 1]], attack('Cyber Phoenix'), true, true);
await check('Jade Knight verdeckt angegriffen: keine Suche', [['Jade Knight', FIELD, 0, SET], ['Luster Dragon', FIELD, 1], ['Cyber Phoenix', DECK], ['Mechanicalchaser', DECK], ['Jade Knight', DECK]], attack('Jade Knight'), false, true);


// 3. Regeln von 2010
const nextTurn = (d) => play(d, 'to_ep', undefined, { pick: (o) => o.code === FILLER });

await check('Mausoleum: Beschwörung nicht annullierbar', [['Mausoleum of the Emperor', SPELL, 0, UP, 5],
  ['Caius the Shadow Monarch', HAND], ['Mystical Elf', FIELD, 1], ['Solemn Judgment', SPELL, 1, SET]], (d) => {
  let n = 0; // Solemn darf die Aktivierung nicht treffen (kein Zauber), nur die Beschwörung
  const stop = (p) => { if (p.player === 1 && p.actions.some((a) => a.code === id('Solemn Judgment'))) n++; return false; };
  play(d, 'activate', 'Mausoleum of the Emperor', { stop });
  return [n, at(d, 'monsters', 'Caius the Shadow Monarch')];
}, [0, 1], [1, 1]);
const solemnAsked = (name) => (d) => {
  nextTurn(d); nextTurn(d); // die gesetzte Falle ist erst ab dem nächsten Zug aktivierbar
  let n = 0;
  const stop = (p) => { if (p.player === 1 && !d._chain && p.actions.some((a) => a.code === id('Solemn Judgment'))) n++; return false; };
  play(d, 'activate', name, { stop });
  return [n > 0, d.state(0).players[0].monsters.filter(Boolean).length];
};
await check('Ultimate Offering: Solemn Judgment fragt nicht', [['Ultimate Offering', SPELL, 0, UP],
  ['Solemn Judgment', SPELL, 1, SET]], solemnAsked('Ultimate Offering'), [false, 1], [true, 1]);
await check('Urgent Tuning: Solemn Judgment fragt nicht', [['Urgent Tuning', SPELL, 0, SET], ['Krebons', FIELD], ['Mystical Elf', FIELD],
  ['Goyo Guardian', EXTRA], ['Magical Android', EXTRA], ['Thought Ruler Archfiend', EXTRA], ['Black Rose Dragon', EXTRA], ['Stardust Dragon', EXTRA], ['Brionac, Dragon of the Ice Barrier', EXTRA], ['Solemn Judgment', SPELL, 1, SET]], (d) => {
  nextTurn(d); nextTurn(d);
  let n = 0;
  d.respond({ actionId: find(d, 'to_bp').id });
  for (let i = 0; i < 40 && d.pending && at(d, 'grave', 'Krebons') + n === 0; i++) {
    const p = d.pending, a = p.actions.find((x) => x.code === id('Urgent Tuning'));
    if (p.player === 1 && !d._chain && p.actions.some((x) => x.code === id('Solemn Judgment'))) { n++; break; }
    if (a) d.respond({ actionId: a.id });
    else if (p.multi) d.respond({ selection: p.multi.options.slice(0, Math.max(1, p.multi.min)).map((x) => x.index) });
    else d.respond({ actionId: (p.actions.find((x) => ['pass', 'finish', 'yes'].includes(x.kind)) ?? p.actions[0]).id });
  }
  settle(d, { stop: (p) => { if (p.player === 1 && !d._chain && p.actions.some((a) => a.code === id('Solemn Judgment'))) n++; return false; } });
  return [n > 0, at(d, 'grave', 'Krebons')];
}, [false, 1], [true, 1]);
await check('Mark of the Rose: Kontrollwechsel als aktivierte Effekte', [['Mark of the Rose', HAND], ['Dandylion', GRAVE], ['Luster Dragon', FIELD, 1]], (d) => {
  play(d, 'activate', 'Mark of the Rose'); const own = [at(d, 'monsters', 'Luster Dragon')];
  nextTurn(d); own.push(at(d, 'monsters', 'Luster Dragon'));
  nextTurn(d); own.push(at(d, 'monsters', 'Luster Dragon'));
  return [own, d.log.filter((l) => /^Kette 1: Mark of the Rose/.test(l)).length];
}, [[1, 0, 1], 3], [[1, 0, 1], 2]);
await check('Mark of the Rose: verdecktes Monster bleibt', [['Mark of the Rose', HAND], ['Book of Moon', HAND], ['Dandylion', GRAVE], ['Luster Dragon', FIELD, 1]], (d) => {
  play(d, 'activate', 'Mark of the Rose'); play(d, 'activate', 'Book of Moon', { pick: (o) => o.code === id('Luster Dragon') });
  nextTurn(d); nextTurn(d);
  return [at(d, 'grave', 'Mark of the Rose'), at(d, 'monsters', 'Luster Dragon')];
}, [1, 1], [1, 1]);
const BG = ['Black Garden', SPELL, 0, UP, 5];
await check('Black Garden: Spielmarke und halbierte ATK', [BG, ['Luster Dragon', HAND]], (d) => {
  play(d, 'summon', 'Luster Dragon');
  return [d.state(0).players[0].monsters.find((m) => m?.code === id('Luster Dragon')).attack, d.state(1).players[1].monsters.filter(Boolean).length];
}, [950, 1], [950, 1]);
await check('Black Garden: Spielmarke auch bei immunem Monster', [BG, ['Elemental HERO Wildheart', HAND], ['Horus the Black Flame Dragon LV6', GRAVE], ['Monster Reborn', HAND]], (d) => {
  play(d, 'activate', 'Monster Reborn');
  return [d.state(0).players[0].monsters.find(Boolean).attack, d.state(1).players[1].monsters.filter(Boolean).length];
}, [2300, 1], [2300, 0]);
// allgemeine Regeln
const count = (d, pl) => d.state(pl).players[pl].monsters.filter(Boolean).length;
const battle = (d) => { nextTurn(d); play(d, 'to_bp'); d.respond({ actionId: find(d, 'attack').id }); settle(d); return [count(d, 0), count(d, 1)]; };
await check('0 ATK gegen 0 ATK: beide werden zerstört', [['Ojama Green', FIELD], ['Ojama Yellow', FIELD, 1]], battle, [0, 0], [0, 0]);
await check('0 ATK gegen 0 DEF: niemand wird zerstört', [['Lamb Token', FIELD, 0, UP_DEF], ['Ojama Yellow', FIELD, 1]], battle, [1, 1], [1, 1]);
await check('Dandylion löst aus der Hand aus', [['Monster Reincarnation', HAND], ['Dandylion', HAND], ['Mystical Elf', GRAVE]], (d) => {
  play(d, 'activate', 'Monster Reincarnation', { pick: (o) => o.code === id('Dandylion') });
  return [at(d, 'hand', 'Dandylion'), count(d, 0)];
}, [1, 2], [1, 2]);
const canPay = (d) => !!find(d, 'activate', 'Mausoleum of the Emperor');
const LP = [['Mausoleum of the Emperor', SPELL, 0, UP, 5], ['Caius the Shadow Monarch', HAND]];
await check('LP-Kosten: 1000 LP reichen nicht für 1000 Kosten', LP, canPay, false, true, 1000);
await check('LP-Kosten: 1100 LP reichen für 1000 Kosten', LP, canPay, true, true, 1100);
await check('Wall of Revealing Light: höchstens LP - 1', [['Wall of Revealing Light', SPELL, 0, SET]], (d) => {
  nextTurn(d); nextTurn(d); let max = 0;
  d.respond({ actionId: find(d, 'activate', 'Wall of Revealing Light').id });
  settle(d, { stop: (p) => { if (/announce|number/.test(p.kind)) max = Math.max(...p.actions.map((a) => Number(String(a.label).replace(/\D/g, '')))); return false; } });
  return max;
}, 2000, 3000, 3000);
await check('Lichtverpflichtete: Pflichteffekt nach Annullierung erneut', [['Light and Darkness Dragon', FIELD, 1], ['Lumina, Lightsworn Summoner', FIELD]], (d) => {
  nextTurn(d);
  return [d.log.filter((l) => /^Kette 1: Lumina/.test(l)).length, d.state(1).players[1].monsters.find(Boolean).attack];
}, [5, 800], [1, 2300]);
await check('Spirit: Rückkehr nach Annullierung erneut', [['Light and Darkness Dragon', FIELD, 1], ['Asura Priest', HAND]], (d) => {
  play(d, 'summon', 'Asura Priest'); nextTurn(d);
  return [d.log.filter((l) => /^Kette 1: Asura Priest/.test(l)).length, at(d, 'monsters', 'Asura Priest')];
}, [5, 0], [1, 1]);
await check('Jinzo: Trap Monster wird sofort wieder Fallenkarte', [['Embodiment of Apophis', SPELL, 0, SET], ['Jinzo', GRAVE], ['Monster Reborn', HAND]], (d) => {
  nextTurn(d); nextTurn(d);
  play(d, 'activate', 'Embodiment of Apophis'); const a = at(d, 'monsters', 'Embodiment of Apophis');
  play(d, 'activate', 'Monster Reborn', { pick: (o) => o.code === id('Jinzo') });
  return [a, at(d, 'monsters', 'Embodiment of Apophis'), at(d, 'spells', 'Embodiment of Apophis')];
}, [1, 0, 1], [1, 0, 1]);
await check('Gesetzter Spielfeldzauber zerstört den gegnerischen nicht', [['Necrovalley', HAND], ['Umi', SPELL, 1, UP, 5]], (d) => {
  play(d, 'spell_set', 'Necrovalley'); return at(d, 'spells', 'Umi', 1);
}, 1, 1);
await check('Nur 1 aktiver Spielfeldzauber', [['Necrovalley', HAND], ['Umi', SPELL, 1, UP, 5]], (d) => {
  play(d, 'activate', 'Necrovalley'); return at(d, 'grave', 'Umi', 1);
}, 1, 1);
// Handlimit: 6 gezogene Karten + White Stone + Book of Moon
const limit = (d) => { let free = 0, chain = 0;
  d.respond({ actionId: find(d, 'to_ep').id });
  settle(d, { pick: (o) => (o.code === id('The White Stone of Legend') ? 2 : o.code === FILLER ? 1 : 0), stop: (p) => {
    if (d._endDiscard && p.kind === 'select_chain' && p.actions.some((a) => a.kind === 'chain')) { if (d._chain) chain++; else free++; }
    return d.turn > 1; } });
  return [at(d, 'grave', 'The White Stone of Legend'), at(d, 'hand', 'Blue-Eyes White Dragon'), free, chain]; };
await check('Handlimit: keine Reaktion, Pflichteffekt löst aus', [['The White Stone of Legend', HAND], ['Blue-Eyes White Dragon', DECK],
  ['Super Rejuvenation', HAND], ['Luster Dragon', FIELD], ['Book of Moon', HAND]], limit, [1, 1, 0, 0], [1, 1, 0, 0]);
await check('Handlimit: Konterfalle darf auf den Pflichteffekt antworten', [['The White Stone of Legend', HAND], ['Blue-Eyes White Dragon', DECK],
  ['Luster Dragon', FIELD, 1], ['Divine Wrath', SPELL, 0, SET], ['Book of Moon', SPELL, 0, SET]], (d) => {
  nextTurn(d); nextTurn(d); const asked = new Set(); // im 3. Zug sind die Fallen aktivierbar
  d.respond({ actionId: find(d, 'to_ep').id });
  settle(d, { pick: (o) => (o.code === id('The White Stone of Legend') ? 2 : o.code === FILLER ? 1 : 0), stop: (p) => {
    if (d._endDiscard) p.actions.forEach((a) => a.kind === 'chain' && asked.add(cards[a.code].name));
    return d.turn > 3; } });
  return [...asked].filter((n) => n !== 'The White Stone of Legend');
}, ['Divine Wrath'], ['Divine Wrath']);

// 4. Abweichungen aus mikaRulings und den gedruckten TCG-Texten
const LADD = ['Light and Darkness Dragon', FIELD, 1];
const chains = (d, name) => d.log.filter((l) => l.startsWith(`Kette 1: ${name}`)).length;
const turn3 = (d) => { nextTurn(d); nextTurn(d); };
await check('Totem Dragon: nach Annullierung erneut', [LADD, ['Totem Dragon', GRAVE]], (d) => {
  return [chains(d, 'Totem Dragon') > 1, at(d, 'monsters', 'Totem Dragon')]; }, [true, 1], [false, 0]);
await check('Amaryllis: nach Annullierung erneut', [LADD, ['Phoenixian Cluster Amaryllis', GRAVE], ...Array(6).fill(['Dandylion', GRAVE])], (d) => {
  nextTurn(d); return [chains(d, 'Phoenixian Cluster Amaryllis') > 1, at(d, 'monsters', 'Phoenixian Cluster Amaryllis')]; }, [true, 1], [false, 0]);
await check('D.D. Survivor: nach Annullierung nicht erneut', [LADD, ['D.D. Survivor', FIELD], ['Dimensional Fissure', SPELL], ['Caius the Shadow Monarch', HAND]], (d) => {
  play(d, 'summon', 'Caius the Shadow Monarch'); nextTurn(d); return chains(d, 'D.D. Survivor'); }, 1, 1);
await check('Poison Draw Frog verdeckt angegriffen: kein Ziehen', [['Poison Draw Frog', FIELD, 0, SET], ['Luster Dragon', FIELD, 1]], attack('Poison Draw Frog'), false, true);
await check('Poison Draw Frog offen angegriffen: Ziehen', [['Poison Draw Frog', FIELD], ['Luster Dragon', FIELD, 1]], attack('Poison Draw Frog'), true, true);
// Antwort des anderen Spielers auf eine bestimmte Karte in der Kette
const respondWith = (d, action, first, reply, target, also) => {
  d.respond({ actionId: action.id });
  for (let i = 0, replied = false; i < 60 && d.pending && !['select_idlecmd', 'select_battlecmd'].includes(d.pending.kind); i++) {
    const p = d.pending, c = !replied && d.log.some((l) => new RegExp(`^Kette \\d: ${first}`).test(l)) && p.actions.find((a) => a.kind === 'chain' && a.code === id(reply));
    if (c) { replied = true; d.respond({ actionId: c.id }); continue; }
    const extra = also && p.actions.find((a) => a.kind === 'chain' && a.code === id(also) && !d.log.some((l) => /^Kette 2/.test(l)));
    if (extra) { d.respond({ actionId: extra.id }); continue; }
    if (p.multi) { const o = [...p.multi.options].sort((a, b) => (b.code === id(target)) - (a.code === id(target))); d.respond({ selection: o.slice(0, Math.max(1, p.multi.min)).map((x) => x.index) }); continue; }
    const pass = p.actions.find((a) => a.code === id(target) && a.kind !== 'chain') ?? p.actions.find((a) => a.kind === 'yes') ?? p.actions.find((a) => a.kind === 'pass') ?? p.actions[0];
    d.respond({ actionId: pass.id });
  }
};
await check('Mist Archfiend: verdeckt trotzdem zerstört', [['Mist Archfiend', HAND], ['Book of Moon', HAND]], (d) => {
  play(d, 'summon', 'Mist Archfiend');
  respondWith(d, find(d, 'to_ep'), 'Mist Archfiend', 'Book of Moon', 'Mist Archfiend');
  return [at(d, 'grave', 'Book of Moon'), at(d, 'grave', 'Mist Archfiend'), d.state(0).players[0].lp]; }, [1, 1, 7000], [1, 0, 8000]);
await check('Freed: zerstört auch nach Verlassen des Feldes', [['Freed the Brave Wanderer', FIELD], ['Hecatrice', GRAVE], ['Hecatrice', GRAVE],
  ['Luster Dragon', FIELD, 1], ['Compulsory Evacuation Device', SPELL, 0, SET]], (d) => {
  turn3(d); respondWith(d, find(d, 'activate', 'Freed the Brave Wanderer'), 'Freed', 'Compulsory Evacuation Device', 'Freed the Brave Wanderer');
  return [at(d, 'hand', 'Freed the Brave Wanderer'), at(d, 'grave', 'Luster Dragon', 1)]; }, [1, 1], [1, 0]);
// Schnelleffekt im Damage Step: Spieler 2 greift an und spielt dort "Rush Recklessly" auf das Ziel
const inDamageStep = (name) => (d) => {
  nextTurn(d); play(d, 'to_bp'); d.respond({ actionId: find(d, 'attack', 'Luster Dragon').id });
  let asked = false, used = false, offers = 0;
  for (let i = 0; i < 60 && d.pending && !['select_idlecmd', 'select_battlecmd'].includes(d.pending.kind); i++) {
    const p = d.pending, inDs = d.log.some((l) => l.startsWith('Kette 1: Rush Recklessly'));
    if (inDs && p.player === 0 && p.actions.some((a) => a.code === id(name))) asked = true;
    const rush = !used && p.player === 1 && p.actions.find((a) => a.code === id('Rush Recklessly') && a.kind === 'chain');
    if (rush && ++offers === 3) { // 1 und 2 liegen noch im Battle Step
      used = true; d.respond({ actionId: rush.id }); continue; }
    if (p.multi) { const o = [...p.multi.options].sort((a, b) => (b.code === id(name)) - (a.code === id(name))); d.respond({ selection: o.slice(0, Math.max(1, p.multi.min)).map((x) => x.index) }); continue; }
    const a = p.actions.find((x) => used && x.code === id(name) && x.kind !== 'chain') ?? p.actions.find((x) => x.kind === 'pass') ?? p.actions[0];
    d.respond({ actionId: a.id });
  }
  return [used, asked];
};
const RUSH = [['Luster Dragon', FIELD, 1], ['Rush Recklessly', HAND, 1], ['Rush Recklessly', HAND]];
for (const n of ['Maryokutai', 'Arcana Knight Joker'])
  await check(`${n}: Schnelleffekt im Damage Step`, [[n, FIELD], ...RUSH], inDamageStep(n), [true, true], [true, false]);
await check('Reptilianne Naga: ATK 0 auch nach eigener Zerstörung', [['Reptilianne Naga', FIELD], ['Skill Drain', SPELL], ['Luster Dragon', FIELD, 1]], (d) => {
  nextTurn(d); play(d, 'to_bp'); d.respond({ actionId: find(d, 'attack', 'Luster Dragon').id }); settle(d);
  if (find(d, 'to_m2')) play(d, 'to_m2'); else play(d, 'to_ep');
  return [at(d, 'grave', 'Reptilianne Naga'), d.state(1).players[1].monsters.find(Boolean).attack]; }, [1, 0], [1, 1900]);
await check('Reptilianne Naga auf dem Feld: ATK 0', [['Reptilianne Naga', FIELD], ['Luster Dragon', FIELD, 1]], (d) => {
  nextTurn(d); play(d, 'to_bp'); d.respond({ actionId: find(d, 'attack', 'Luster Dragon').id }); settle(d);
  if (find(d, 'to_m2')) play(d, 'to_m2'); else play(d, 'to_ep');
  return [at(d, 'monsters', 'Reptilianne Naga'), d.state(1).players[1].monsters.find(Boolean).attack]; }, [1, 0], [1, 0]);
await check('Freed: zerstört auch, wenn er verdeckt wurde', [['Freed the Brave Wanderer', FIELD], ['Hecatrice', GRAVE], ['Hecatrice', GRAVE],
  ['Luster Dragon', FIELD, 1], ['Book of Moon', HAND]], (d) => {
  respondWith(d, find(d, 'activate', 'Freed the Brave Wanderer'), 'Freed', 'Book of Moon', 'Freed the Brave Wanderer');
  return [at(d, 'grave', 'Book of Moon'), at(d, 'grave', 'Luster Dragon', 1)]; }, [1, 1], [1, 0]);
await check('Heraklinos: annulliert nur, wenn er noch offen liegt', [['Gladiator Beast Heraklinos', FIELD, 1], ['Dark Hole', HAND],
  ['Compulsory Evacuation Device', SPELL, 0, SET], ['Luster Dragon', FIELD, 1]], (d) => {
  turn3(d); respondWith(d, find(d, 'activate', 'Dark Hole'), 'Gladiator Beast Heraklinos', 'Compulsory Evacuation Device', 'Gladiator Beast Heraklinos', 'Gladiator Beast Heraklinos');
  return [at(d, 'monsters', 'Gladiator Beast Heraklinos', 1), at(d, 'monsters', 'Luster Dragon', 1)]; }, [0, 0], [0, 0]);
// Poison Draw Frog wird im Kampf zerstört, sein Besitzer zieht im Damage Step
const drawInBattle = (name) => (d) => {
  nextTurn(d); play(d, 'to_bp'); const before = chains(d, name);
  d.respond({ actionId: find(d, 'attack', 'Luster Dragon').id });
  settle(d, { pick: (o) => (o.code === id('Poison Draw Frog') ? 1 : 0) });
  return [at(d, 'grave', 'Poison Draw Frog'), chains(d, name) - before]; };
await check('Tethys: im Damage Step', [['Tethys, Goddess of Light', FIELD], ['Poison Draw Frog', FIELD], ['Luster Dragon', FIELD, 1],
  ['Hecatrice', DECK, 0, SET, 0], ...Array(6).fill(['Mystical Elf', DECK, 0, SET, 0])], (d) => { const r = drawInBattle('Tethys, Goddess of Light')(d); return [r[0], r[1] > 0]; }, [1, true], [1, false]);
await check('Cyber Esper: im Damage Step', [['Cyber Esper', FIELD, 1], ['Poison Draw Frog', FIELD], ['Luster Dragon', FIELD, 1]], drawInBattle('Cyber Esper'), [1, 1], [1, 0]);
const prodigy = [['Evil HERO Infernal Prodigy', FIELD], ['Elemental HERO Neos', HAND], ['Mystical Elf', FIELD]];
const tributeNeos = (d) => play(d, 'summon', 'Elemental HERO Neos');
await check('Infernal Prodigy: zieht aus der Verbannung', [...prodigy, ['Macro Cosmos', SPELL]], (d) => {
  tributeNeos(d); nextTurn(d); return chains(d, 'Evil HERO Infernal Prodigy'); }, 1, 0);
await check('Infernal Prodigy: erst Friedhof, dann verbannt', [...prodigy, ['Soul Release', HAND]], (d) => {
  tributeNeos(d); play(d, 'activate', 'Soul Release', { pick: (o) => o.code === id('Evil HERO Infernal Prodigy') });
  nextTurn(d); return chains(d, 'Evil HERO Infernal Prodigy'); }, 1, 0);
await check('Infernal Prodigy: verbannt und zurück im Friedhof zieht nicht', [...prodigy, ['Macro Cosmos', SPELL], ['Burial from a Different Dimension', HAND]], (d) => {
  tributeNeos(d); play(d, 'activate', 'Burial from a Different Dimension', { pick: (o) => o.code === id('Evil HERO Infernal Prodigy') });
  nextTurn(d); return [at(d, 'grave', 'Evil HERO Infernal Prodigy'), chains(d, 'Evil HERO Infernal Prodigy')]; }, [1, 0], [1, 0]);
await check('Infernal Prodigy: normal aus dem Friedhof', prodigy, (d) => { tributeNeos(d); nextTurn(d); return chains(d, 'Evil HERO Infernal Prodigy'); }, 1, 1);
await check('Necrovalley: Austausch des Geistes wird annulliert', [NV, ['Exchange of the Spirit', SPELL, 0, SET],
  ...Array(16).fill(['Luster Dragon', GRAVE]), ...Array(16).fill(['Luster Dragon', GRAVE, 1])], (d) => {
  turn3(d); play(d, 'activate', 'Exchange of the Spirit'); return at(d, 'grave', 'Luster Dragon'); }, 16, 0);
await check('Austausch des Geistes ohne Necrovalley klappt', [['Exchange of the Spirit', SPELL, 0, SET],
  ...Array(16).fill(['Luster Dragon', GRAVE]), ...Array(16).fill(['Luster Dragon', GRAVE, 1])], (d) => {
  turn3(d); play(d, 'activate', 'Exchange of the Spirit'); return at(d, 'grave', 'Luster Dragon'); }, 0, 0);
await check('Necrovalley: Gewebekrug wird annulliert', [NV, ['Fiber Jar', FIELD, 0, SET], ['Luster Dragon', FIELD, 1], ['Mystical Elf', GRAVE]], (d) => {
  play(d, 'pos_change', 'Fiber Jar'); return at(d, 'monsters', 'Luster Dragon', 1); }, 1, 0);
// Union: ausgeklinkt nur in Angriffsposition; heute ist die Position frei wählbar
await check('Union: Rückkehr in Angriffsposition', [['Machina Gearframe', FIELD], ['Machina Soldier', FIELD]], (d) => {
  play(d, 'activate', 'Machina Gearframe', { pick: (o) => o.code === id('Machina Soldier') });
  nextTurn(d); nextTurn(d); let asked = false;
  play(d, 'activate', 'Machina Gearframe', { stop: (p) => { if (/position/.test(p.kind)) asked = true; return false; } });
  return [at(d, 'monsters', 'Machina Gearframe'), asked]; }, [1, false], [1, true]);
await check('Armored Cybern: ATK-Verlust endet mit der Ausrüstung', [['Armored Cybern', FIELD], ['Cyber Dragon', FIELD],
  ['Luster Dragon', FIELD, 1], ['Mystical Space Typhoon', HAND]], (d) => {
  const atk = () => d.state(0).players[0].monsters.find((m) => m?.code === id('Cyber Dragon')).attack;
  play(d, 'activate', 'Armored Cybern', { pick: (o) => o.code === id('Cyber Dragon') });
  play(d, 'activate', 'Armored Cybern', { pick: (o) => o.code === id('Luster Dragon') });
  const r = [at(d, 'grave', 'Luster Dragon', 1), atk()];
  play(d, 'activate', 'Mystical Space Typhoon', { pick: (o) => o.code === id('Armored Cybern') });
  return [...r, at(d, 'grave', 'Armored Cybern'), atk()]; }, [1, 1100, 1, 2100], [1, 1100, 1, 1100]);
if (failed.length) { console.error('FEHLER:\n' + failed.join('\n')); process.exit(1); }
console.log(`edison-rules.test: ALL PASS (${results.length})\n  ` + results.join('\n  '));
