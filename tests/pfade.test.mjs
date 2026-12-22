// Jede Datei, die Offline-Listen und Startseiten nennen, muss existieren.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const root = new URL('../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');
const check = (from, base, re) => {
  const found = [...read(from).matchAll(re)].map((m) => m[1]).filter((p) => !/^(https?:|data:|#)/.test(p));
  assert.ok(found.length > 1, `${from}: keine Pfade gefunden`);
  for (const p of found) assert.ok(fs.existsSync(new URL(p, new URL(base, root))), `${from}: ${p} fehlt`);
  return found;
};
const quoted = /'((?:\.\.?\/|engine\/|vendor\/)[^'$]*\.(?:js|json|html|css|svg|webmanifest))'/g;
const attr = /(?:src|href)="([^"$]+)"/g;
const shell = check('sw.js', './', quoted);
const prepare = check('src/app/app.js', './', quoted).filter((p) => p !== './sw.js');
check('src/simulator/sw.js', 'src/simulator/', quoted);
check('index.html', './', attr);
check('src/simulator/index.html', 'src/simulator/', attr);
// Englische Bilder lädt der Browser erst, wenn die Sprache gewählt ist (spart sonst 8 MB)
for (const p of prepare.filter((x) => !x.includes('/images/en/'))) assert.ok(shell.includes(p), `sw.js kennt ${p} nicht`);
console.log('pfade: ALL PASS');
