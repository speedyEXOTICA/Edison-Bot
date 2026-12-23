// Schalter Deutsch/Englisch: Jeder Text hat eine Übersetzung, und ein englisches Duell bleibt englisch.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import '../src/app/sprache.js';

const S = globalThis.EdisonSprache;
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const json = (p) => JSON.parse(read('src/data/' + p));

// 1. Alle Schlüssel in T('…')/tr('…') stehen im Wörterbuch, mit denselben Platzhaltern
const used = new Set();
for (const file of ['src/app/app.js', 'src/app/logic.js', 'src/simulator/app.js', 'src/simulator/engine/edison-engine.js']) {
  const code = read(file);
  for (const { index } of code.matchAll(/\b(?:T|tr)\((?!\))/g)) {
    // erstes Argument lesen: bis zum Komma oder zur Klammer auf oberster Ebene
    let i = code.indexOf('(', index) + 1, depth = 0, arg = '';
    for (; i < code.length; i++) {
      const c = code[i];
      if (c === "'") { const end = code.indexOf("'", i + 1); arg += code.slice(i, end + 1); i = end; continue; }
      if (depth === 0 && (c === ',' || c === ')')) break;
      if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--;
      arg += c;
    }
    for (const [, key] of arg.replace(/[!=]==?\s*'[^']*'/g, '').matchAll(/'([^']*)'/g)) used.add(key);
  }
}
assert.ok(used.size > 200, `nur ${used.size} Schlüssel gefunden`);
const slots = (s) => [...s.matchAll(/\{\d\}/g)].map(String).sort().join();
for (const key of used) assert.ok(key in S.EN, `Übersetzung fehlt: ${key}`);
for (const [de, en] of Object.entries(S.EN)) assert.equal(slots(en), slots(de), `Platzhalter: ${de}`);

const missing = [];
// 2. Feste Texte im HTML: alles, was Buchstaben enthält, hat data-en oder ist in beiden Sprachen gleich
const same = /^(Edison — Simulator|Edison Deck Manager|Deck Manager|Presets|Simulator|Offline & Credits|Name|Normal|Monster|Fusion|Synchro|Ritual|(ATK|DEF)( [≥↓])?|(Main|Extra|Side)( Deck)?|Import \/ Export|Engine|Bot|ON|AUTO|OFF|DE|EN|(Draw|Standby|Battle|End) Phase|Main Phase [12]|(github\.com|edo9300|ProjectIgnis|speedyEXOTICA)\/[\w./-]+|ocgcore-wasm [\d.]+|\(wrapper\) — n1xx1,|MIT\.|AGPL-3\.0(-or-later)?\.|Project Ignis,|© Konami\.|Master Rule 1 \(2008\), TCG Ignition Priority)$/;
for (const file of ['index.html', 'src/simulator/index.html', 'src/simulator/credits.html']) {
  const html = read(file).replace(/<!--[\s\S]*?-->|<(script|style)[\s\S]*?<\/\1>|<link[^>]*>|<meta[^>]*>/g, '');
  const stack = []; // je offenem Element: wird es übersetzt?
  for (const [, tag, text] of html.matchAll(/(<(?:"[^"]*"|[^">])+>)|([^<]+)/g)) {
    if (tag) {
      const name = tag.match(/^<\/?([a-z0-9]+)/i)?.[1];
      if (tag.startsWith('</')) stack.pop();
      else if (name && !/^(img|input|br|hr)$/.test(name)) stack.push(stack.at(-1) || / data-en="/.test(tag));
      for (const a of ['placeholder', 'aria-label', 'title']) {
        const v = tag.match(new RegExp(` ${a}="([^"]*[A-Za-z][^"]*)"`))?.[1];
        if (v && !/^(Deutsch|English)$/.test(v)) assert.ok(tag.includes(` data-en-${a}="`), `${file}: ${a}="${v}"`);
      }
    } else {
      const t = text.replace(/&[a-z]+;|&#\d+;/g, ' ').trim();
      if (/[A-Za-zäöü]{2}/.test(t) && !stack.at(-1) && !same.test(t.replace(/^[—;,·\s]+/, ''))) missing.push(`${file}: ${t}`);
    }
  }
}
assert.deepEqual(missing, [], 'Texte ohne data-en');

// 3. Daten: Hinweise, Quellen und Bilder
for (const [id, e] of Object.entries(json('catalog/edison-errata.json'))) assert.ok(e.noteEn, `noteEn fehlt: ${id}`);
for (const p of json('catalog/presets.json')) assert.ok(p.sourceEn, `sourceEn fehlt: ${p.name}`);
const ids = (dir) => [1, 2, 3].flatMap((i) => [...read(`src/data/images/${dir}images-${i}.js`).matchAll(/EDISON_IMAGES\["(\d+)"\]/g)].map((m) => m[1])).sort();
assert.deepEqual(ids('en/'), ids(''));
// Jede übrige Karte und Spielmarke (außer NO_IMAGE) hat ein eigenes Bild in beiden Sprachen, und keine Datei ist leer oder beschädigt
const embedded = new Set(ids(''));
const tokens = Object.values(json('engine/cards.json')).filter((c) => c.type & 0x4000).map((c) => String(c.code));
const noImage = read('src/simulator/app.js').match(/NO_IMAGE = \[([\d, ]+)\]/)[1].split(', ');
assert.ok(noImage.every((id) => tokens.includes(id)), 'NO_IMAGE nennt nur Spielmarken');
const single = json('catalog/cards.json').map((c) => String(c.id)).filter((id) => !embedded.has(id)).concat(tokens.filter((id) => !noImage.includes(id))).sort();
for (const l of ['de', 'en']) {
  const dir = new URL(`../src/data/images/karten/${l}/`, import.meta.url);
  assert.deepEqual(readdirSync(dir).map((f) => f.replace('.webp', '')).sort(), single, `Bilder ${l}`);
  for (const id of single) {
    const data = readFileSync(new URL(`${id}.webp`, dir));
    assert.ok(data.length > 3000 && data.toString('latin1', 8, 12) === 'WEBP' && data.readUInt32LE(4) + 8 === data.length, `Bild ${l}/${id}`);
  }
}

// 4. Katalog und Engine auf Englisch
S.lang = 'en';
const L = createRequire(import.meta.url)('../src/app/logic.js');
// Deutsche Kartentexte: keine Wiki-Zeichen, Anführungszeichen paarweise, keine schon einmal gefundenen Tippfehler
const texte = json('catalog/cards-de.json');
for (const [id, [name, text]] of Object.entries(texte)) {
  assert.ok(!/''|"/.test(name + text) && text.split('„').length === text.split('“').length, `Zeichen in ${id} ${name}`);
  assert.ok(!/\b(the|enfernt|enstanden|Entfere|Enterne|Außerden|Permante|Angriffziel)\b/.test(text), `Tippfehler in ${id} ${name}`);
  assert.ok(!/\d„|[a-zäöü]„|[a-zäöüA-Z]\.[A-ZÄÖÜ][a-zäöü]|\b(des|deines) (Gegner|Spielzug|Deck)\b/.test(text), `Grammatik oder Leerzeichen in ${id} ${name}`);
}
// Kein Fehler aus tools/korrekturen-de.json steht noch in den Daten
for (const [id, pairs] of Object.entries(JSON.parse(readFileSync(new URL('../tools/korrekturen-de.json', import.meta.url)))))
  for (const [wrong] of pairs) assert.ok(!texte[id].some((part) => part.includes(wrong)), `Korrektur fehlt: ${id} ${wrong}`);
// Beide Service Worker und der Deck Manager müssen denselben Bildspeicher nennen
const speicher = (f) => readFileSync(new URL(f, import.meta.url), 'utf8').match(/KARTEN = '([^']+)'/)[1];
assert.equal(speicher('../sw.js'), speicher('../src/simulator/sw.js'));
assert.equal(speicher('../sw.js'), speicher('../src/app/app.js'));
const all = L.normalizeCards(json('catalog/cards.json'), json('catalog/cards-de.json'), json('catalog/edison-errata.json'), json('catalog/begriffe-de.json'));
const mirror = all.find((c) => c.nameEn === 'Mirror Force');
assert.equal(mirror.name, 'Mirror Force');
assert.equal(L.label('DARK'), 'DARK');
for (const query of ['Spiegelkraft', 'mirror force']) assert.ok(L.filterCards(all, { query }, {}).includes(mirror), query);
assert.deepEqual(L.parseTextDeck('2x Spiegelkraft\n1x Mirror Force', all).deck.main, [mirror.id, mirror.id, mirror.id]);

const { createEdisonDuel, displayLog } = await import('../src/simulator/engine/edison-engine.js');
const ocg = await import('../src/simulator/vendor/ocgcore-wasm/index.js');
const manifest = json('engine/manifest.json');
const merged = (files) => Object.assign({}, ...files.map((f) => json('engine/' + f)));
const cards = merged(manifest.cards), scripts = Object.assign(merged(manifest.scripts), json('engine/scripts-edison.json'));
const decks = Object.values(json('engine/decks.json'));
const names = new Set(Object.values(cards).map((c) => c.name));
const german = /[äöüß„]|\b(Karte|Karten|Zug|Spieler|Kette|Friedhof|zieht|Wähle|Auswahl|aktivieren|Setzen|Effekt|gelegt|verdeckt|Hand hinzu|Nicht|Zur|Kampf|offene)\b/;
let lines = 0, prompts = 0;
for (const [a, b] of [[0, 4], [2, 7]]) {
  const duel = await createEdisonDuel({ ocg, cards, scripts, deckA: decks[a], deckB: decks[b], seed: [42n, 2n, 3n, 4n] });
  for (let i = 0; i < 700 && !duel.ended; i++) {
    const p = duel.pending ?? duel.advance();
    if (!p) break;
    for (const text of [p.prompt, ...p.actions.map((x) => x.label), ...(p.multi?.options ?? []).map((o) => o.label)]) if (text) { assert.doesNotMatch(text, german); prompts++; }
    duel.botStep();
  }
  const log = displayLog(duel.logFor(0), 0);
  for (const l of log) { assert.doesNotMatch(l, german); assert.doesNotMatch(l, /\bS[12]\b/); lines++; }
  assert.ok(log.some((l) => /^You draw/.test(l)) && log.some((l) => /^Bot draws/.test(l)) && log.some((l) => /^(You|Bot) (Normal|Special) Summons? /.test(l)));
  duel.destroy();
}
assert.ok(names.size > 3000);
console.log(`sprache: ALL PASS (${used.size} Texte, ${lines} Protokollzeilen, ${prompts} Auswahltexte)`);
