// Fortsetzen: Startwert und Antworten führen wieder zum selben Duell, auch in der anderen Sprache.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ocg from '../src/simulator/vendor/ocgcore-wasm/index.js';
import { createEdisonDuel } from '../src/simulator/engine/edison-engine.js';

const load = (n) => JSON.parse(readFileSync(new URL(`../src/data/engine/${n}`, import.meta.url), 'utf8'));
const cards = load('cards.json'), presets = Object.values(load('decks.json'));
const scripts = Object.assign({}, ...load('manifest.json').scripts.map(load), load('scripts-edison.json'));
const S = globalThis.EdisonSprache;

let ended = 0;
for (let i = 0; i < 6; i++) {
  const base = { ocg, cards, scripts, deckA: presets[i * 3], deckB: presets[(i * 5 + 1) % presets.length] };
  S.lang = 'de';
  const duel = await createEdisonDuel({ ...base, seed: [BigInt(i + 7), 2n, 3n, 4n] });
  const limit = i < 2 ? Infinity : 40 * i; // zwei Duelle bis zum Ende, die übrigen mittendrin
  while (!duel.ended && duel.pending && duel.choices.length < limit) duel.botStep();
  ended += duel.ended;
  // wie im Browser: über JSON gespeichert
  const saved = JSON.parse(JSON.stringify({ seed: duel.seed.map(String), choices: duel.choices, check: duel.fingerprint() }));
  S.lang = 'en';
  const again = await createEdisonDuel({ ...base, seed: saved.seed.map(BigInt) });
  again.replay(saved.choices, saved.check);
  assert.deepEqual([again.lp, again.turn, again.winner, again.choices], [duel.lp, duel.turn, duel.winner, duel.choices]);
  const other = await createEdisonDuel({ ...base, seed: saved.seed.map(BigInt) });
  assert.throws(() => other.replay(saved.choices.slice(0, -1), saved.check), /weicht ab/);
  for (const d of [duel, again, other]) d.destroy();
}
assert.ok(ended >= 2);
console.log('fortsetzen: ALL PASS');
