# Edison Yu-Gi-Oh! – Deck Manager & Simulator

[Deutsch](#deutsch) · [English](#english)

### ▶ [bot.speedy-tools.info](https://bot.speedy-tools.info)

Direkt im Browser spielen, ohne Anmeldung. · Play right in your browser, no account needed.

---

## Deutsch

Decks bauen und gegen einen Bot spielen, im Edison-Format (Banlist März 2010).
Läuft im Browser und nach dem ersten Laden auch offline. Die App ist auf Deutsch,
Karten findest du mit deutschen und englischen Namen.

### Funktionen

- **Deck Manager:** 3.674 Karten, Suche und Filter, Prüfung auf Edison-Legalität,
  Statistiken, Starthand-Test, Import und Export
- **Simulator:** Duelle mit der EDOPro-Engine, 18 fertige Decks, Einzelspiel oder
  Bo3-Match mit Side Deck
- **Regeln von 2010:** 66 Karten wirken wie damals, nicht wie heute; dazu der alte Damage Step
  und das Verbot von Endlosschleifen
- **Deutsch:** Kartennamen, Kartentexte, Archetypen und Effekt-Abfragen im Duell

### Auf iPhone oder iPad installieren

1. <https://bot.speedy-tools.info> in Safari öffnen
2. **Offline & Credits → Offline vorbereiten**
3. **Teilen → Zum Home-Bildschirm**

### Lokal starten

```bash
python3 -m http.server 8000
```

Dann <http://localhost:8000> öffnen. Es gibt keinen Build-Schritt.

### Tests

Benötigt Node.js ab Version 22.7, sonst nichts.

```bash
npm test
```

`npm run test:duelle` lässt zusätzlich den Bot mit allen 18 Decks gegen sich selbst spielen.

### Aufbau

| Ordner | Inhalt |
|---|---|
| `src/app/` | Deck Manager |
| `src/simulator/` | Spielfeld, Regeln, Bot, Engine |
| `src/data/` | Karten, Übersetzungen, Banlist, Bilder |
| `tests/` | Automatische Prüfungen |
| `tools/` | Skripte zum Erzeugen der Daten |
| `docs/` | Technik, Quellen, bekannte Grenzen |

Mehr dazu: [Deck Manager](docs/deck-manager.md) · [Simulator](docs/simulator.md) ·
[Daten und Quellen](docs/daten-und-quellen.md)

### Auf GitHub Pages veröffentlichen

Jede Änderung im Branch `main` erscheint automatisch auf <https://bot.speedy-tools.info>.
Eingestellt ist das unter **Settings → Pages** (Branch `main`, Ordner `/ (root)`). Die Datei
`CNAME` enthält die Domain und muss im Repository bleiben. Wer das Projekt kopiert, löscht sie
oder trägt die eigene Domain ein. Vor jeder neuen Fassung die
Versionsnummern der Offline-Speicher erhöhen, siehe
[Deck Manager](docs/deck-manager.md#neue-fassung-veröffentlichen).

### Bekannte Grenzen

- Kartenbilder gibt es nur für die 212 Karten der fertigen Decks. Name, Kartenart und Text
  darin sind auf Deutsch eingesetzt; es sind keine offiziellen deutschen Drucke.
- Der Bot spielt nicht auf Turnierniveau
- Bei 4 der 66 Karten mit Wirkung von 2010 ist das damalige offizielle Ruling der einzige Beleg
- Noch nicht auf einem echten iPhone oder iPad geprüft

### Credits und Lizenz

- Umsetzung von **Jipod**, übersetzt von **speedy**
- Simulator, Engine und Kartenskripte (Project Ignis / EDOPro): AGPL-3.0, siehe
  [`NOTICE.md`](src/simulator/NOTICE.md) und [Lizenztext](src/simulator/LICENSE-AGPL-3.0.txt)
- `ocgcore-wasm`: MIT
- Kartendaten: YGOPRODeck und BabelCDB
- Edison-Regeln und Banlist: Edison-Community ([edisonformat.com](https://www.edisonformat.com))

Nicht kommerzielles Fanprojekt ohne Verbindung zu Konami. Yu-Gi-Oh!, Kartennamen,
Kartentexte und Kartenbilder © Konami.

---

## English

Build decks and play against a bot in the Edison format (March 2010 banlist).
Runs in the browser, and offline after the first load. The app itself is in German;
you can search for cards by their German or English names.

### Features

- **Deck manager:** 3,674 cards, search and filters, Edison legality check,
  statistics, opening hand test, import and export
- **Simulator:** duels powered by the EDOPro engine, 18 ready-made decks, single games or
  best-of-three matches with a Side Deck
- **2010 rules:** 66 cards work as they did back then, not as they do today; the old Damage Step
  and the ban on infinite loops are included
- **German throughout:** card names, card texts, archetypes and effect prompts

### Install on iPhone or iPad

1. Open <https://bot.speedy-tools.info> in Safari
2. Tap **Offline & Credits → Offline vorbereiten** (prepare for offline use)
3. Tap **Share → Add to Home Screen**

### Run locally

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000>. There is no build step.

### Tests

Requires Node.js 22.7 or later and nothing else.

```bash
npm test
```

`npm run test:duelle` also has the bot play all 18 decks against itself.

### Project structure

| Folder | Contents |
|---|---|
| `src/app/` | Deck manager |
| `src/simulator/` | Playing field, rules, bot, engine |
| `src/data/` | Cards, translations, banlist, images |
| `tests/` | Automated tests |
| `tools/` | Scripts that generate the data |
| `docs/` | Technical notes, sources, known limitations |

Further reading (in German): [Deck manager](docs/deck-manager.md) ·
[Simulator](docs/simulator.md) · [Data and sources](docs/daten-und-quellen.md)

### Publish on GitHub Pages

Every change on the `main` branch goes live automatically at <https://bot.speedy-tools.info>.
This is set under **Settings → Pages** (branch `main`, folder `/ (root)`). The `CNAME` file
holds the domain and must stay in the repository. If you copy this project, delete it or enter
your own domain. Before each release, increase the
version numbers of the offline caches, see
[Deck manager](docs/deck-manager.md#neue-fassung-veröffentlichen).

### Known limitations

- Only the 212 cards in the ready-made decks have images. Their names, card types and texts
  were replaced with German ones; they are not official German prints.
- The bot does not play at tournament level
- For 4 of the 66 cards with 2010 behaviour, the official ruling of the time is the only source
- Not yet tested on a real iPhone or iPad

### Credits and license

- Created by **Jipod**, translated by **speedy**
- Simulator, engine and card scripts (Project Ignis / EDOPro): AGPL-3.0, see
  [`NOTICE.md`](src/simulator/NOTICE.md) and the
  [license text](src/simulator/LICENSE-AGPL-3.0.txt)
- `ocgcore-wasm`: MIT
- Card data: YGOPRODeck and BabelCDB
- Edison rules and banlist: Edison community ([edisonformat.com](https://www.edisonformat.com))

Non-commercial fan project, not affiliated with Konami. Yu-Gi-Oh!, card names,
card texts and card images © Konami.
