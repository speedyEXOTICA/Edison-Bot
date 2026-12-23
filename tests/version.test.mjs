// Versionsnummern der Offline-Speicher: Deck-Nummer in beiden Dateien gleich, und erhöht, sobald sich
// gegenüber main eine offline gespeicherte Datei geändert hat. Sonst behalten Nutzer die alte Fassung.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const root = new URL('../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }).trim();
const number = (text, name, from) => {
  const m = new RegExp(`CACHE(?:_NAME)? = '${name}-v(\\d+)'`).exec(text);
  assert.ok(m, `${from}: Versionsnummer ${name}-v… nicht gefunden`);
  return +m[1];
};
// Dateien aus den genannten Listen eines Service Workers, als Pfade ab dem Hauptordner
const listed = (sw, base, names) => names.flatMap((name) => {
  const block = new RegExp(`(?:var|const) ${name} = \\[([^\\]]*)\\]`).exec(read(sw));
  assert.ok(block, `${sw}: Liste ${name} nicht gefunden`);
  return [...block[1].matchAll(/'([^']+)'/g)].map((m) => new URL(m[1], 'file:///' + base).pathname.slice(1)).filter(Boolean);
});

const english = listed('sw.js', '', ['EN_IMAGES']);
const APPS = [
  { name: 'edison-deck', sw: 'sw.js', hint: 'sw.js und src/app/app.js', files: new Set([...listed('sw.js', '', ['SHELL', 'DATA']), ...english]) },
  // Die englischen Bilder stehen nicht in der Liste des Simulators, er speichert sie aber beim ersten Laden
  { name: 'edison-sim', sw: 'src/simulator/sw.js', hint: 'src/simulator/sw.js', files: new Set([...listed('src/simulator/sw.js', 'src/simulator/', ['ASSETS']), ...english]) },
];
const missing = (app, changed, before, now) => {
  const hits = changed.filter((f) => app.files.has(f));
  return hits.length && now <= before
    ? `${app.name}-v${now} in ${app.hint} erhöhen (main: v${before}), geändert: ${hits.join(', ')}` : null;
};

// 1. Beide Deck-Nummern gleich
assert.equal(number(read('src/app/app.js'), 'edison-deck', 'src/app/app.js'), number(read('sw.js'), 'edison-deck', 'sw.js'),
  'edison-deck-v… ist in sw.js und src/app/app.js verschieden');

// 2. Gegenprobe: vergessener Sprung wird gemeldet, Doku, Tests und Werkzeuge nicht
const [deck, sim] = APPS;
assert.ok(missing(deck, ['src/app/styles.css'], 5, 5));
assert.ok(missing(deck, ['src/app/styles.css'], 5, 4));
assert.equal(missing(deck, ['src/app/styles.css'], 5, 6), null);
assert.equal(missing(sim, ['src/app/styles.css'], 5, 5), null); // nur im Deck Manager
for (const app of APPS) {
  assert.ok(missing(app, ['src/simulator/app.js'], 5, 5));
  assert.ok(missing(app, ['src/data/images/en/images-1.js'], 5, 5));
  assert.equal(missing(app, ['README.md', 'docs/simulator.md', 'tests/logic.test.js', 'tools/build-data.py', '.github/workflows/tests.yml'], 5, 5), null);
}

// 3. Vergleich mit main. GitHub nennt den Stand in VERSION_BASIS, lokal zählt der zuletzt geholte Stand von main
let base = process.env.VERSION_BASIS;
if (!base && !process.env.CI) {
  try {
    const main = git('for-each-ref', '--sort=-committerdate', '--count=1', '--format=%(refname)', 'refs/remotes/*/main');
    if (main) base = git('merge-base', 'HEAD', main);
  } catch { /* kein Git: Vergleich entfällt */ }
}
if (base) {
  const lines = (s) => s.split('\n').filter(Boolean);
  const changed = [...lines(git('diff', '--name-only', '--no-renames', base)), ...lines(git('ls-files', '--others', '--exclude-standard'))];
  const errors = APPS.map((app) => missing(app, changed,
    number(git('show', `${base}:${app.sw}`), app.name, `${base}:${app.sw}`), number(read(app.sw), app.name, app.sw))).filter(Boolean);
  assert.deepEqual(errors, [], 'Versionsnummer vergessen:\n' + errors.join('\n'));
  console.log('version: ALL PASS');
} else {
  assert.ok(!process.env.CI, 'VERSION_BASIS fehlt, Vergleich mit main nicht möglich');
  console.log('version: PASS, aber ohne Vergleich mit main (kein Git-Stand gefunden)');
}
