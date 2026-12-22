// Setzt deutschen Namen, Kartenart und Text in die eingebetteten Kartenbilder.
//   node tools/bilder-deutsch.mjs <Ordner mit images-1..3.js der englischen Originale>
// Danach die ausgegebene Adresse im Browser öffnen; die Seite rechnet die Bilder um und
// der Server schreibt sie nach src/data/images/. Mit #probe=ID,ID nur anzeigen.
// Mit #en stattdessen die englischen Bilder nach src/data/images/en/ schreiben: Originale, nur Karten mit
// Edison-Fassung bekommen den Text von 2010. Proben davon: #en&probe=ID,ID
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const originals = process.argv[2] && resolve(process.argv[2]);
if (!originals) { console.error('Ordner mit den englischen Originalbildern angeben'); process.exit(1); }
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
  const f = files[req.url];
  if (!f) { res.statusCode = 404; res.end(); return; }
  res.setHeader('Content-Type', f[1] + '; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(await readFile(f[0]));
}).listen(8794, '127.0.0.1', () => console.log('http://127.0.0.1:8794/'));
