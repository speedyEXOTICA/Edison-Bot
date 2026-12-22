// Jede Effekt-Abfrage und jeder Archetyp braucht eine deutsche Fassung.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const read = (p) => JSON.parse(fs.readFileSync(new URL('../src/data/' + p, import.meta.url), 'utf8'));
const { archetypen, effekte } = read('catalog/begriffe-de.json');
const catalog = read('catalog/cards.json');

const strings = new Set(Object.values(read('engine/cards.json')).flatMap((c) => c.strings.filter(Boolean)));
for (const s of strings) assert.ok(effekte[s], `Effekt-Abfrage ohne Übersetzung: ${s}`);
assert.equal(Object.keys(effekte).length, strings.size, 'überzählige Effekt-Abfragen');
for (const de of Object.values(effekte)) assert.doesNotMatch(de, /[{}"]|\b(the|your|Special Summon|Destroy)\b/, de);
for (const c of catalog) if (c.archetype) assert.ok(archetypen[c.archetype], `Archetyp ohne Übersetzung: ${c.archetype}`);

// Suche findet den Archetyp in beiden Sprachen
const L = createRequire(import.meta.url)('../src/app/logic.js');
const all = L.normalizeCards(catalog, null, null, { archetypen });
const hits = (query) => new Set(L.filterCards(all, { query }, {}).map((c) => c.id));
const beasts = all.filter((c) => c.archetypeEn === 'Gladiator Beast');
assert.ok(beasts.length > 30);
for (const q of ['Gladiatorungeheuer', 'Gladiator Beast']) {
  const found = hits(q);
  for (const c of beasts) assert.ok(found.has(c.id), `${q}: ${c.name}`);
}
console.log('begriffe-de: ALL PASS');
