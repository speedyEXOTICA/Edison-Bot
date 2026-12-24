// Misst, wie oft „Profi“ gegen „Leicht“ gewinnt. Kein Teil von npm test, weil es lange dauert.
// Aufruf: node tests/profi-messen.mjs [Runden] [Startwert] [Prozesse] [--fremd] [--datei=Pfad]
// Je Runde spielt jedes der 18 Decks gegen ein anderes. Jede Paarung läuft zweimal mit denselben gemischten Decks:
// erst führt „Profi“ das beginnende Deck, dann das andere. Decks und Startspieler sind damit ausgeglichen.
// --datei: Jedes fertige Duell kommt sofort in diese Datei; ein neuer Aufruf macht dort weiter, wo der letzte aufhörte.
// --fremd: „Profi“ kennt das Deck des Gegners nicht, es fehlt in seiner Liste bekannter Decks.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { fork } from 'node:child_process';

const load = (n) => JSON.parse(readFileSync(new URL(`../src/data/engine/${n}`, import.meta.url), 'utf8'));
const decks = load('decks.json'), slugs = Object.keys(decks);
const args = process.argv.slice(2), numbers = args.filter((a) => /^\d+$/.test(a)).map(Number);
const strange = args.includes('--fremd');

if (process.send) {
  const ocg = await import('../src/simulator/vendor/ocgcore-wasm/index.js');
  const { createEdisonDuel } = await import('../src/simulator/engine/edison-engine.js');
  const manifest = load('manifest.json');
  const cards = Object.assign({}, ...manifest.cards.map(load)), scripts = Object.assign({}, ...manifest.scripts.map(load));
  const play = async ({ a, b, seed, profi }) => {
    const s = BigInt(seed), enemy = profi === 0 ? b : a;
    const duel = await createEdisonDuel({ ocg, cards, scripts, deckA: decks[a], deckB: decks[b], level: 'profi',
      meta: slugs.filter((x) => !strange || x !== enemy).map((x) => decks[x]), seed: [s, s * 2n + 1n, s * 3n + 7n, s * 5n + 13n] });
    const times = [];
    let steps = 0;
    for (; duel.pending && steps < 3000; steps++) {
      duel.level = duel.pending.player === profi ? 'profi' : 'leicht';
      const t = performance.now();
      duel.botStep();
      if (duel.level === 'profi') times.push(performance.now() - t);
    }
    const errors = duel.log.filter((l) => /^\[core \d+\]|RETRY|\[wrapper\]/.test(l));
    const result = { a, b, seed, profi, winner: duel.ended ? duel.winner : null, turns: duel.turn, times: times.map(Math.round), errors: [...new Set(errors)].slice(0, 3) };
    duel.destroy();
    return result;
  };
  process.on('message', async (job) => {
    try { process.send(await play(job)); } catch (e) { process.send({ ...job, winner: null, times: [], turns: 0, errors: [e.stack] }); }
  });
} else {
  const [rounds = 2, seedBase = 1, workers = 1] = numbers;
  const jobs = [];
  for (let r = 0; r < rounds; r++) slugs.forEach((a, i) => {
    const b = slugs[(i + 1 + ((r * 5 + seedBase) % (slugs.length - 1))) % slugs.length], seed = seedBase * 100003 + r * 1009 + i * 17;
    jobs.push({ a, b, seed, profi: 0 }, { a, b, seed, profi: 1 });
  });
  const file = args.find((a) => a.startsWith('--datei='))?.slice(8);
  const keyOf = (j) => [j.a, j.b, j.seed, j.profi].join();
  const saved = new Map(file && existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((r) => [keyOf(r), r]) : []);
  const results = jobs.map((j) => saved.get(keyOf(j))).filter(Boolean);
  jobs.splice(0, jobs.length, ...jobs.filter((j) => !saved.has(keyOf(j))));
  await Promise.all(Array.from({ length: workers }, () => new Promise((done) => {
    const child = fork(new URL(import.meta.url), args, { silent: true });
    const next = () => { const job = jobs.shift(); if (job) child.send(job); else { child.kill(); done(); } };
    child.on('message', (r) => { results.push(r); if (file) appendFileSync(file, `${JSON.stringify(r)}\n`); if (args.includes('--zeilen')) console.log(JSON.stringify({ ...r, times: undefined })); next(); });
    next();
  })));
  const rate = (wins, n) => `${wins}/${n} = ${(100 * wins / n).toFixed(1)} %`;
  const over = results.filter((r) => r.winner === 0 || r.winner === 1), wins = over.filter((r) => r.winner === r.profi).length, p = wins / over.length;
  console.log(`„Profi“ gewinnt ${rate(wins, over.length)}, 95-%-Bereich ±${(196 * Math.sqrt(p * (1 - p) / over.length)).toFixed(1)}; ohne Sieger: ${results.length - over.length}`);
  console.log('Je Deck: Siege, wenn „Profi“ es spielt | wenn „Leicht“ es spielt (gleiche Paarungen und Karten)');
  for (const slug of slugs) {
    const mine = over.filter((r) => (r.profi === 0 ? r.a : r.b) === slug), easy = over.filter((r) => (r.profi === 0 ? r.b : r.a) === slug);
    console.log(`  ${slug.padEnd(18)} ${rate(mine.filter((r) => r.winner === r.profi).length, mine.length)} | ${rate(easy.filter((r) => r.winner !== r.profi).length, easy.length)}`);
  }
  const times = results.flatMap((r) => r.times).sort((x, y) => x - y), at = (q) => times[Math.min(times.length - 1, Math.floor(times.length * q))];
  console.log(`Rechenzeit je Entscheidung: Mitte ${at(0.5)} ms, 95 % unter ${at(0.95)} ms, höchstens ${at(1)} ms`);
  const errors = results.flatMap((r) => r.errors.map((e) => `${r.a}:${r.b} ${r.seed}/${r.profi} ${e}`));
  console.log(errors.length ? `Fehler:\n${errors.slice(0, 12).join('\n')}` : 'keine Fehler');
}
