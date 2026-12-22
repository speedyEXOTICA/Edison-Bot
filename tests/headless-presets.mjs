// Headless-Test in Node: Bot-gegen-Bot-Duelle zwischen den 18 Edison-Presets.
// Aufruf: node tests/headless-presets.mjs [maxAktionen] [seedBase]
//      node tests/headless-presets.mjs 3000 42 --only tele-dad:macro-monarch,blackwing:machina
// Lädt cards/scripts aus den Chunks laut data/manifest.json (Object.assign).
import { readFileSync } from 'node:fs';
import * as ocg from '../src/simulator/vendor/ocgcore-wasm/index.js';
import { createEdisonDuel, validateDeck } from '../src/simulator/engine/edison-engine.js';

const load = (n) => JSON.parse(readFileSync(new URL(`../src/data/engine/${n}`, import.meta.url), 'utf8'));
const manifest = load('manifest.json');
const cards = Object.assign({}, ...manifest.cards.map(load));
// wie in der UI: deutsche Anzeigenamen und Effekt-Abfragen dazuladen (dürfen den Bot nicht beeinflussen)
for (const [code, [nameDe, descDe]] of Object.entries(load('../catalog/cards-de.json')))
  if (cards[code]) Object.assign(cards[code], { nameDe, descDe });
const { effekte } = load('../catalog/begriffe-de.json');
for (const card of Object.values(cards)) card.stringsDe = card.strings.map((s) => effekte[s] ?? s);
const scripts = Object.assign({}, ...manifest.scripts.map(load));
const decks = load(manifest.decks);
const banlist = load(manifest.banlist);

console.log(`Daten: ${Object.keys(cards).length} Karten, ${Object.keys(scripts).length} Skripte, ${Object.keys(decks).length} Presets`);
let invalid = 0;
for (const [slug, deck] of Object.entries(decks)) {
  const v = validateDeck(deck, cards, banlist);
  if (!v.ok) { invalid++; console.log(`Deck ${slug} NICHT gültig:`, v.errors); }
}
if (invalid) process.exit(1);
console.log('alle Presets gültig gegen Banlist 2010-03');

const args = process.argv.slice(2);
const cap = Number(args.find((a) => /^\d+$/.test(a)) ?? 3000);
const seedBase = BigInt(args.filter((a) => /^\d+$/.test(a))[1] ?? 42);
const onlyArg = args.find((a) => a.startsWith('--only='));
const DEFAULT_MATCHUPS = [
  ['tele-dad', 'macro-monarch'],
  ['frog-monarch', 'vayu-turbo'],
  ['gladiator-beast', 'lightsworn'],
  ['hero-frog', 'quickdraw-vayu'],
  ['blackwing', 'machina'],
  ['x-saber', 'zombie'],
  ['gravekeeper-s', 'disaster-dragon'],
  ['twilight', 'diva-hero'],
  ['frog-otk', 'quickdraw-plants'],
];
const matchups = onlyArg
  ? onlyArg.slice('--only='.length).split(',').map((p) => p.split(':'))
  : DEFAULT_MATCHUPS;

let failures = 0;
for (let i = 0; i < matchups.length; i++) {
  const [a, b] = matchups[i];
  if (!decks[a] || !decks[b]) { console.log(`SKIP ${a} vs ${b}: unbekanntes Preset`); failures++; continue; }
  const seed = seedBase + BigInt(i * 1009);
  const t0 = Date.now();
  let duel = null, actions = 0, error = null;
  const kinds = {};
  try {
    duel = await createEdisonDuel({
      ocg, cards, scripts, deckA: decks[a], deckB: decks[b],
      seed: [seed, seed * 2n + 1n, seed * 3n + 7n, seed * 5n + 13n],
    });
    while (duel.pending && actions < cap) {
      kinds[duel.pending.kind] = (kinds[duel.pending.kind] || 0) + 1;
      duel.botStep();
      actions++;
    }
  } catch (e) {
    error = e;
  }
  const coreErrors = duel ? duel.log.filter((l) => /^\[core \d+\]/.test(l) || l.includes('[wrapper]')) : [];
  const retries = duel ? duel.log.filter((l) => l.includes('RETRY')).length : 0;
  const result = {
    matchup: `${decks[a].name} vs ${decks[b].name}`,
    seed: String(seed),
    aktionen: actions,
    zuege: duel?.turn ?? null,
    lp: duel?.lp ?? null,
    ergebnis: error ? `FEHLER: ${error.message}`
      : duel.ended ? `Sieger: ${duel.winner === 0 ? decks[a].name : decks[b].name} (S${duel.winner + 1}, reason ${duel.winReason})`
      : actions >= cap ? `Limit ${cap} erreicht (pending ${duel.pending?.kind})`
      : `blockiert ohne pending (Zug ${duel.turn})`,
    retry: retries,
    coreErrors: [...new Set(coreErrors)].slice(0, 5),
    missingScripts: duel ? [...duel.missingScripts] : [],
    missingCards: duel ? [...duel.missingCards] : [],
    ms: Date.now() - t0,
  };
  console.log(JSON.stringify(result));
  if (error || (!duel?.ended && actions < cap) || result.missingCards.length) {
    failures++;
    if (duel) console.log('  letzte Protokollzeilen:\n   ' + duel.log.slice(-15).join('\n   '));
    if (error?.stack) console.log(error.stack.split('\n').slice(0, 4).join('\n'));
  }
  duel?.destroy();
}
console.log(failures ? `FAIL: ${failures} problematische Matchups` : 'OK: alle Matchups fehlerfrei beendet oder am Limit');
process.exit(failures ? 1 : 0);
