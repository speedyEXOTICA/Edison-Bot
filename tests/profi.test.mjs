// „Profi“: Die Rechenkopie ist genau, das echte Duell bleibt unberührt, verdeckte Karten ändern keine Entscheidung,
// und ein fortgesetztes Duell geht genauso weiter.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ocg from '../src/simulator/vendor/ocgcore-wasm/index.js';
import { createEdisonDuel } from '../src/simulator/engine/edison-engine.js';

const load = (n) => JSON.parse(readFileSync(new URL(`../src/data/engine/${n}`, import.meta.url), 'utf8'));
const cards = load('cards.json'), decks = load('decks.json'), presets = Object.values(decks);
const scripts = Object.assign({}, ...load('manifest.json').scripts.map(load), load('scripts-edison.json'));
const start = (a, b, seed, level = 'profi') => createEdisonDuel({ ocg, cards, scripts, deckA: decks[a], deckB: decks[b], level, meta: presets, seed: [BigInt(seed), 2n, 3n, 4n] });
const view = (duel, viewer) => { const { cardInfo, pending, ...rest } = duel.state(viewer); return rest; };

// 1. Zurückspulen: Nach capture/restore verläuft das Duell genauso wie beim ersten Mal
{
  const duel = await start('blackwing', 'lightsworn', 5);
  duel.level = 'leicht';
  for (let i = 0; i < 40; i++) duel.botStep();
  duel.level = 'profi';
  const run = () => { const seen = []; for (let i = 0; i < 60 && duel.pending; i++) { duel.respond(duel.ruleChoice()); seen.push([view(duel, 0), view(duel, 1)]); } return seen; };
  const snap = duel.capture(), first = run();
  duel.restore(snap);
  assert.deepEqual(run(), first);
  duel.destroy();
}

// 2. Nachdenken verändert das echte Duell nicht, und dieselbe Stellung ergibt dieselbe Antwort.
// 3. Liegen beim Gegner und im eigenen Deck andere verdeckte Karten, bleibt die Antwort gleich.
let compared = 0, swapped = 0;
for (const [a, b, seed] of [['quickdraw-vayu', 'diva-hero', 11], ['gladiator-beast', 'blackwing', 12], ['tele-dad', 'lightsworn', 13]]) {
  assert.ok(decks[a] && decks[b], `${a}/${b}`);
  const duel = await start(a, b, seed);
  for (let i = 0; i < 80 && duel.pending; i++) {
    const me = duel.pending.player, before = [duel.fingerprint(), JSON.stringify(view(duel, 0))];
    const choice = duel.botChoice();
    assert.deepEqual([duel.fingerprint(), JSON.stringify(view(duel, 0))], before);
    // Karten aus einer offenen Auswahl sieht der Spieler, dort wird nichts vertauscht
    const p = duel.pendingFor(me), looks = [...p.actions, ...(p.multi?.options ?? [])].some((o) => o.location === 1 || (o.controller !== me && o.location & (2 | 64)));
    if (i % 5 === 0 && !looks) {
      const snap = duel.capture(), opp = 1 - me, state = duel.state(me), swaps = [];
      const usable = (codes) => codes.filter((c) => (cards[c].type & 0x11) !== 0x11);
      const deck = usable(presets[(i + seed) % presets.length].main);
      let k = i;
      const other = (list, location) => list.forEach((c, seq) => { if (c && c.code == null) { swaps.push([opp, location, seq, deck[k++ % deck.length]]); swapped++; } });
      other(state.players[opp].hand, 2); other(state.players[opp].spells, 8); other(state.players[opp].monsters, 4);
      for (let s = 0; s < state.players[opp].deckCount; s++) swaps.push([opp, 1, s, deck[k++ % deck.length]]);
      duel.ownDeck(me).forEach((code, s) => swaps.push([me, 1, s, code]));
      assert.ok(duel.disguise(swaps, [9n, 8n, 7n, BigInt(i)]));
      assert.deepEqual(view(duel, me), (() => { const { cardInfo, pending, ...rest } = state; return rest; })(), 'die sichtbare Stellung ist gleich');
      assert.deepEqual(duel.botChoice(), choice, `${a}/${b} Entscheidung ${i} hängt von verdeckten Karten ab`);
      compared++;
      duel.restore(snap);
    }
    duel.respond(choice);
  }
  duel.destroy();
}
assert.ok(compared > 30 && swapped > 100, `${compared} Vergleiche, ${swapped} Karten`);

// 4. Fortsetzen: Nach dem Nachspielen entscheidet der Bot weiter wie ohne Unterbrechung
{
  const duel = await start('blackwing', 'machina', 21);
  for (let i = 0; i < 50 && duel.pending; i++) duel.botStep();
  const saved = JSON.parse(JSON.stringify({ choices: duel.choices, check: duel.fingerprint() }));
  const again = await start('blackwing', 'machina', 21);
  again.replay(saved.choices, saved.check);
  for (let i = 0; i < 25 && duel.pending; i++) { duel.botStep(); assert.equal(await again.botStepAsync(), true); }
  assert.deepEqual(again.choices, duel.choices);
  assert.equal(again.fingerprint(), duel.fingerprint());
  // Wird das Duell während des Rechnens verlassen, passiert nichts mehr
  const n = again.choices.length, left = again.botStepAsync(0);
  again.destroy();
  if (again.choices.length === n) assert.equal(await left, false);
  duel.destroy();
}
console.log(`profi: ALL PASS (${compared} Vergleiche mit anderen verdeckten Karten)`);
