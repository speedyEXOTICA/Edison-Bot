// Lernt die Gewichte für die Bewertung in src/simulator/engine/profi.js.
// Aufruf: node tools/profi-gewichte.mjs [Duelle] [Startwert]
// „Leicht“ spielt mit den 18 Decks gegen sich selbst. Zu Beginn jedes Zugs werden die Merkmale der Stellung notiert,
// dann passt eine logistische Regression sie an den späteren Sieger an. Duelle mit gerader Nummer dienen dem Lernen,
// die übrigen zur Kontrolle.
import { readFileSync } from 'node:fs';
import * as ocg from '../src/simulator/vendor/ocgcore-wasm/index.js';
import { createEdisonDuel } from '../src/simulator/engine/edison-engine.js';
import { FEATURES, WEIGHTS, features } from '../src/simulator/engine/profi.js';

const load = (n) => JSON.parse(readFileSync(new URL(`../src/data/engine/${n}`, import.meta.url), 'utf8'));
const cards = load('cards.json'), decks = Object.values(load('decks.json'));
const scripts = Object.assign({}, ...load('manifest.json').scripts.map(load), load('scripts-edison.json'));
const [count = 600, base = 1] = process.argv.slice(2).map(Number);

const rows = [[], []]; // lernen, kontrollieren
for (let n = 0; n < count; n++) {
  const i = n % 18, j = (i + 1 + (Math.floor(n / 18) * 5 + base) % 17) % 18, s = BigInt(base * 1000003 + n * 7);
  const duel = await createEdisonDuel({ ocg, cards, scripts, deckA: decks[i], deckB: decks[j], seed: [s, s + 1n, s + 2n, s + 3n] });
  const seen = [];
  let turn = 0;
  for (let k = 0; k < 3000 && duel.pending; k++) {
    const p = duel.pending;
    if (p.kind === 'select_idlecmd' && duel.turn > turn && duel.turn > 1) { turn = duel.turn; seen.push([p.player, features(duel.state(p.player), p.player)]); }
    duel.botStep();
  }
  if (duel.winner === 0 || duel.winner === 1) for (const [player, x] of seen) rows[n % 2].push([[1, ...x], duel.winner === player ? 1 : 0, 1 / seen.length]);
  duel.destroy();
}
const guess = (w, x) => 1 / (1 + Math.exp(-x.reduce((s, v, i) => s + v * w[i], 0)));
const loss = (w, data) => { let sum = 0, all = 0; for (const [x, y, g] of data) { const p = guess(w, x); sum -= g * Math.log(Math.max(1e-9, y ? p : 1 - p)); all += g; } return (sum / all).toFixed(4); };
// Newton-Verfahren mit kleiner Dämpfung
const size = rows[0][0][0].length;
let w = Array(size).fill(0);
for (let round = 0; round < 25; round++) {
  const g = w.map((v) => -0.5 * v), H = w.map((_, i) => w.map((__, j) => (i === j ? 0.5 : 0)));
  for (const [x, y, weight] of rows[0]) {
    const p = guess(w, x), d = weight * p * (1 - p);
    for (let i = 0; i < size; i++) { g[i] += weight * (y - p) * x[i]; for (let j = 0; j < size; j++) H[i][j] += d * x[i] * x[j]; }
  }
  const A = H.map((row, i) => [...row, g[i]]);
  for (let c = 0; c < size; c++) {
    const best = A.reduce((b, row, r) => (r >= c && Math.abs(row[c]) > Math.abs(A[b][c]) ? r : b), c);
    [A[c], A[best]] = [A[best], A[c]];
    for (let r = 0; r < size; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k <= size; k++) A[r][k] -= f * A[c][k]; }
  }
  w = w.map((v, i) => v + A[i][size] / A[i][i]);
}
console.log(`${count} Duelle, ${rows[0].length} + ${rows[1].length} Stellungen`);
console.log(`Fehler auf Kontrollduellen: gelernt ${loss(w, rows[1])}, bisher ${loss(WEIGHTS, rows[1])}, geraten 0.6931`);
console.log(`Trefferquote Kontrolle: ${(100 * rows[1].filter(([x, y]) => (guess(w, x) > 0.5) === !!y).length / rows[1].length).toFixed(1)} %`);
['Grundwert', ...FEATURES].forEach((name, i) => console.log(`  ${name.padEnd(14)} ${w[i].toFixed(3)}`));
console.log(`WEIGHTS = [${w.map((v) => +v.toFixed(3)).join(', ')}]`);
