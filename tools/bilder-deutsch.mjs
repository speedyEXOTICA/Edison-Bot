// Setzt deutschen Namen, Kartenart und Text in die eingebetteten Kartenbilder.
//   node tools/bilder-deutsch.mjs <Ordner mit images-1..3.js der englischen Originale>
//   node tools/bilder-deutsch.mjs <Ordner der Originale> <Ordner mit ID.jpg der übrigen Karten>, dann #alle
// Nach einer Textkorrektur nur einzelne deutsche Bilder erneuern (Originale: src/data/images/en):
//   node tools/bilder-deutsch.mjs src/data/images/en, dann #nochmal=ID,ID; danach KARTEN in beiden sw.js erhöhen
// Danach die ausgegebene Adresse im Browser öffnen; die Seite rechnet die Bilder um und
// der Server schreibt sie nach src/data/images/. Mit #probe=ID,ID nur anzeigen.
// Mit #en stattdessen die englischen Bilder nach src/data/images/en/ schreiben: Originale, nur Karten mit
// Edison-Fassung bekommen den Text von 2010. Proben davon: #en&probe=ID,ID
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const originals = process.argv[2] && resolve(process.argv[2]);
if (!originals) { console.error('Ordner mit den englischen Originalbildern angeben'); process.exit(1); }
const raw = process.argv[3] && resolve(process.argv[3]), target = (l, id = '') => join(root, 'src/data/images/karten', l, id && id + '.webp');
if (raw) for (const l of ['de', 'en']) await mkdir(target(l), { recursive: true });
const exists = (p) => access(p).then(() => true, () => false);
const files = {
  '/': [join(root, 'tools/bilder-deutsch.html'), 'text/html'],
  '/cards.json': [join(root, 'src/data/catalog/cards.json'), 'application/json'],
  '/de.json': [join(root, 'src/data/catalog/cards-de.json'), 'application/json'],
  '/edison.json': [join(root, 'src/data/catalog/edison-errata.json'), 'application/json'],
  ...Object.fromEntries([1, 2, 3].map((i) => [`/images-${i}.js`, [join(originals, `images-${i}.js`), 'text/javascript']])),
};
createServer(async (req, res) => {
  const out = req.method === 'POST' && req.url.match(/^\/save\/([123]|en)$/);
  if (out) {
    const parts = []; for await (const p of req) parts.push(p);
    const images = JSON.parse(Buffer.concat(parts).toString());
    const lines = Object.entries(images).map(([id, src]) => {
      if (!/^\d+$/.test(id) || !/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(src)) throw new Error('unerwartete Bilddaten: ' + id);
      return `window.EDISON_IMAGES["${id}"]="${src}";`;
    });
    if (out[1] === 'en') {
      const left = new Set(lines);
      for (const i of [1, 2, 3]) {
        const file = await readFile(join(originals, `images-${i}.js`), 'utf8');
        const next = file.split('\n').map((old) => {
          const line = lines.find((l) => old.startsWith(l.slice(0, l.indexOf('=') + 1)));
          if (line) left.delete(line);
          return line ?? old;
        }).join('\n');
        await writeFile(join(root, `src/data/images/en/images-${i}.js`), next);
      }
      if (left.size) throw new Error('nicht gefunden: ' + left.size);
      console.log(`en: ${lines.length} Bilder ersetzt`); res.end('ok'); return;
    }
    await writeFile(join(root, `src/data/images/images-${out[1]}.js`), 'window.EDISON_IMAGES=window.EDISON_IMAGES||{};\n' + lines.join('\n') + '\n');
    console.log(`images-${out[1]}.js: ${lines.length} Bilder`); res.end('ok'); return;
  }
  {
    const put = req.method === 'POST' && req.url.match(/^\/karte\/(de|en)\/(\d+)$/), jpg = req.url.match(/^\/roh\/(\d+)\.jpg$/);
    if (put) {
      const parts = []; for await (const p of req) parts.push(p);
      const data = Buffer.concat(parts);
      if (data.toString('latin1', 8, 12) !== 'WEBP') { res.statusCode = 400; res.end(); return; }
      if (put[1] === 'de') for (const i of [1, 2, 3]) { // Karte der fertigen Decks: eingebettetes Bild ersetzen
        const file = join(root, `src/data/images/images-${i}.js`), old = readFileSync(file, 'utf8'), start = `window.EDISON_IMAGES["${put[2]}"]=`;
        if (!old.includes(start)) continue;
        writeFileSync(file, old.split('\n').map((l) => (l.startsWith(start) ? `${start}"data:image/webp;base64,${data.toString('base64')}";` : l)).join('\n'));
        res.end('ok'); return;
      }
      await writeFile(target(put[1], put[2]), data); res.end('ok'); return;
    }
    if (jpg) { // ohne eigenen Ordner reicht das englische Bild aus dem Projekt
      const data = (raw && await readFile(join(raw, jpg[1] + '.jpg')).catch(() => null)) || await readFile(target('en', jpg[1])).catch(() => '');
      res.setHeader('Content-Type', data.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp' : 'image/jpeg'); res.end(data); return;
    }
    if (raw && req.url === '/ids.json') { // nur was noch fehlt, damit ein Abbruch nichts kostet
      const ids = [];
      for (const f of await readdir(raw)) { const id = f.match(/^(\d+)\.jpg$/)?.[1]; if (id && !((await exists(target('de', id))) && (await exists(target('en', id))))) ids.push(id); }
      res.end(JSON.stringify(ids)); return;
    }
  }
  if (req.url === '/token.json') { // Spielmarken stehen nicht im Katalog, nur in den Engine-Daten
    const all = JSON.parse(await readFile(join(root, 'src/data/engine/cards.json')));
    const race = { 1: 'Warrior', 2: 'Spellcaster', 4: 'Fairy', 8: 'Fiend', 16: 'Zombie', 32: 'Machine', 64: 'Aqua', 128: 'Pyro', 256: 'Rock', 512: 'Winged Beast', 1024: 'Plant',
      2048: 'Insect', 4096: 'Thunder', 8192: 'Dragon', 16384: 'Beast', 32768: 'Beast-Warrior', 65536: 'Dinosaur', 131072: 'Fish', 262144: 'Sea Serpent', 524288: 'Reptile', 1048576: 'Psychic' };
    res.end(JSON.stringify(Object.values(all).filter((c) => c.type & 0x4000).map((c) => ({ id: c.code, name: c.name, type: 'Token', race: race[c.race] })))); return;
  }
  if (req.url === '/types.json') {
    const dir = join(root, 'src/data/engine'), types = {};
    for (const f of JSON.parse(await readFile(join(dir, 'manifest.json'))).cards)
      for (const [id, c] of Object.entries(JSON.parse(await readFile(join(dir, f))))) types[id] = c.type;
    res.end(JSON.stringify(types)); return;
  }
  const f = files[req.url];
  if (!f) { res.statusCode = 404; res.end(); return; }
  res.setHeader('Content-Type', f[1] + '; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(await readFile(f[0]));
}).listen(8794, '127.0.0.1', () => console.log('http://127.0.0.1:8794/'));
