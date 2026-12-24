# Edison Yu-Gi-Oh! – Deck Manager & Simulator

[Deutsch](#deutsch) · [English](#english)

[![Tests](https://github.com/speedyEXOTICA/Edison-Bot/actions/workflows/tests.yml/badge.svg)](https://github.com/speedyEXOTICA/Edison-Bot/actions/workflows/tests.yml)

### ▶ [bot.speedy-tools.info](https://bot.speedy-tools.info)

Direkt im Browser spielen, ohne Anmeldung. · Play right in your browser, no account needed.

---

## Deutsch

Decks bauen und gegen einen Bot spielen, im Edison-Format (Banlist März 2010).
Läuft im Browser und nach dem ersten Laden auch offline. Deutsch oder Englisch
wählst du mit dem Schalter **DE | EN** oben rechts; Karten findest du immer mit beiden Namen.

### Funktionen

- **Deck Manager:** 3.674 Karten, Suche und Filter, Prüfung auf Edison-Legalität,
  Statistiken, Starthand-Test, Import und Export, Decks per Link oder QR-Code teilen
- **Simulator:** Duelle mit der EDOPro-Engine, 18 fertige Decks, Einzelspiel oder
  Bo3-Match mit Side Deck; ein unterbrochenes Duell lässt sich später fortsetzen
- **Regeln von 2010:** 66 Karten wirken wie damals, nicht wie heute; dazu der alte Damage Step
  und das Verbot von Endlosschleifen
- **Deutsch und Englisch:** Oberfläche, Kartennamen, Kartentexte, Kartenbilder, Abfragen und
  Protokoll im Duell. Im Simulator steht der Schalter im Startfenster und im Duellmenü (☰);
  das laufende Duell geht danach weiter
- **Fehler melden:** Der Knopf im Deck Manager und im Duellmenü (☰) öffnet ein Formular auf GitHub,
  Version und Browser sind schon eingetragen. Zum Abschicken brauchst du ein GitHub-Konto

### Auf iPhone oder iPad installieren

1. <https://bot.speedy-tools.info> in Safari öffnen
2. Sprache wählen, dann **Offline & Credits → Offline vorbereiten** (speichert die Bilder dieser Sprache)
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

GitHub führt `npm test` bei jeder Änderung im Branch `main` und bei jedem Pull Request selbst aus.
Das Ergebnis zeigt das Abzeichen ganz oben.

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

- **Bilder ohne Internet:** Offline sind die 212 Karten der fertigen Decks dabei und alle, die du
  schon einmal angesehen hast. Die übrigen erscheinen ohne Netz als Text.
- **Deutsche Bilder sind Nachbauten:** Grundlage sind die englischen Bilder; Name, Kartenart und
  Text wurden durch deutsche ersetzt. Es sind keine offiziellen deutschen Drucke.
- **Englische Bilder sind die heutigen Originale.** Nur bei 47 Karten, deren Text 2010 anders war,
  steht im Bild der damalige Text.
- **Stärke des Bots:** Gemessen ist nur, wie oft „Profi“ gegen „Leicht“ gewinnt ([Zahlen](docs/simulator.md#stärke-des-gegners)),
  nicht, wie er gegen Turnierspieler abschneidet
- **66 Karten wirken wie 2010.** Bei 63 stützen mehrere Quellen das. Bei 3 (Arcana Knight Joker,
  Cyber Esper, Mist Archfiend) gibt es je eine offizielle Regelauskunft von 2009, im Original
  nachgelesen, aber keinen unabhängigen zweiten Beleg.
- Auf einem echten iPhone geprüft, auf einem iPad noch nicht

### Credits und Lizenz

- Umsetzung von **Jipod**, übersetzt von **speedy**
- Code dieses Projekts: AGPL-3.0-or-later, siehe [`LICENSE`](LICENSE). Kartennamen, Kartentexte und
  Kartenbilder gehören nicht dazu, sie sind © Konami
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
Runs in the browser, and offline after the first load. Switch between German
and English with **DE | EN** at the top right; you can always search by either card name.

### Features

- **Deck manager:** 3,674 cards, search and filters, Edison legality check,
  statistics, opening hand test, import and export, deck sharing by link or QR code
- **Simulator:** duels powered by the EDOPro engine, 18 ready-made decks, single games or
  best-of-three matches with a Side Deck; interrupted duels can be resumed later
- **2010 rules:** 66 cards work as they did back then, not as they do today; the old Damage Step
  and the ban on infinite loops are included
- **German and English:** interface, card names, card texts, card images, duel prompts and duel
  log. In the simulator, the switch is in the start window and the duel menu (☰); changing the
  language keeps the current duel going
- **Report a bug:** the button in the deck manager and in the duel menu (☰) opens a form on GitHub
  with your version and browser already filled in. You need a GitHub account to submit it

### Install on iPhone or iPad

1. Open <https://bot.speedy-tools.info> in Safari
2. Choose your language, then tap **Offline & Credits → Prepare offline** (saves the images for that language)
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

GitHub runs `npm test` automatically for every change on the `main` branch and for every pull request.
The badge at the top shows the result.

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

- **Images without internet:** offline, you have the 212 cards from the ready-made decks plus every
  card you have already viewed. All others appear as text when there is no connection.
- **The German images are recreations:** they are based on the English images, with the name, card
  type and text replaced by German ones. They are not official German prints.
- **The English images are today's originals.** Only 47 cards whose text was different in 2010 show
  the text from back then.
- **Bot strength:** only how often “Pro” beats “Easy” has been measured ([figures](docs/simulator.md#stärke-des-gegners)),
  not how it does against tournament players
- **66 cards work as they did in 2010.** For 63 of them, several sources support this. For 3 (Arcana
  Knight Joker, Cyber Esper, Mist Archfiend), there is one official ruling each from 2009, checked in
  the original, but no independent second source.
- Tested on a real iPhone, but not yet on an iPad

### Credits and license

- Created by **Jipod**, translated by **speedy**
- Code of this project: AGPL-3.0-or-later, see [`LICENSE`](LICENSE). This does not cover card names,
  card texts and card images, which are © Konami
- Simulator, engine and card scripts (Project Ignis / EDOPro): AGPL-3.0, see
  [`NOTICE.md`](src/simulator/NOTICE.md) and the
  [license text](src/simulator/LICENSE-AGPL-3.0.txt)
- `ocgcore-wasm`: MIT
- Card data: YGOPRODeck and BabelCDB
- Edison rules and banlist: Edison community ([edisonformat.com](https://www.edisonformat.com))

Non-commercial fan project, not affiliated with Konami. Yu-Gi-Oh!, card names,
card texts and card images © Konami.
