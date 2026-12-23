# Deck Manager

Statische App ohne Build und ohne Abhängigkeiten.

| Datei | Aufgabe |
|---|---|
| `index.html` | Seite, muss im Hauptordner liegen |
| `src/app/app.js` | Oberfläche |
| `src/app/logic.js` | reine Logik ohne Browser, deshalb direkt testbar |
| `src/app/qr.js` | QR-Code für Deck-Links |
| `src/app/styles.css` | Gestaltung |
| `sw.js` | Offline-Speicher, muss im Hauptordner liegen |

## Daten

Die App lädt `src/data/catalog/`. Fehlt dort `cards.json`, nutzt sie 40 erfundene Karten aus
`src/data/sample/` und zeigt dazu ein gelbes Banner.

| Datei | Format |
|---|---|
| `cards.json` | Array mit `id,name,type,frameType,attribute,race,level,atk,def,desc,archetype` |
| `cards-de.json` | `{passcode: [Name, Text]}`; fehlt sie, erscheinen die Karten auf Englisch |
| `begriffe-de.json` | `{archetypen, effekte}`, je Englisch → Deutsch; der Deck Manager nutzt die Archetypen |
| `edison-errata.json` | Hinweise und Texte zur Wirkung von 2010 |
| `banlist.json` | Forbidden, Limited, Semi-Limited |
| `presets.json` | `name,source,main[],extra[],side[]` als Passcodes |

Die Bilder der Preset-Karten stecken als WebP (Base64) in `src/data/images/images-1.js` bis
`images-3.js`, die englischen im Unterordner `en/`. Geladen werden nur die der gewählten Sprache.
Alle anderen Karten sind einzelne Dateien in `src/data/images/karten/`, siehe `EdisonSprache.cardImage`;
sie liegen im Offline-Speicher `edison-karten-…`, der Updates übersteht. Haben sich Bilder geändert, die Nummer in
`sw.js` **und** `src/simulator/sw.js` erhöhen, sonst sehen Nutzer weiter die alten. Ohne Bild erscheint der Text.

## Sprache

`src/app/sprache.js` gilt für Deck Manager und Simulator. Der deutsche Text ist der Schlüssel:
`T('Karte {0}', id)` im Code, `data-en="…"` im HTML. Ein neuer Text braucht seine englische Fassung
im Wörterbuch; `tests/sprache.test.mjs` meldet fehlende.

## Funktionen

- **Katalog:** Suche nach Name, Text und Archetyp (deutsch und englisch), Filter, Sortierung,
  Detailansicht mit Edison-Hinweis
- **Decks:** mehrere Decks; Prüfung auf Main 40–60, Extra und Side bis 15 (Fusion/Synchro auch im Side Deck), Kopien über
  Main, Extra und Side zusammen; Statistiken, Starthand-Test, Wahrscheinlichkeiten
- **Import und Export:** `.ydk`, Text (mit englischen Namen) und JSON-Backup aller Decks
- **Deck-Link:** `#deck=1.<Main>.<Extra>.<Side>.<Name>`, siehe `toDeckHash` in `logic.js`; das Deck steckt im Link,
  der Teil hinter `#` geht an keinen Server. Wer den Link öffnet, sieht das Deck und entscheidet dann
- **Fehler melden:** öffnet `.github/ISSUE_TEMPLATE/fehler.yml` mit Version und Browser
- **Presets:** 18 Decks ansehen, kopieren, exportieren

Decks liegen im `localStorage` des Browsers. Sie sind an die Webadresse gebunden: Bei einem
anderen GitHub-Konto vorher ein Backup exportieren.

## Neue Fassung veröffentlichen

1. Versionsnummer `edison-deck-v…` in `sw.js` **und** `src/app/app.js` erhöhen.
2. Versionsnummer `edison-sim-v…` in `src/simulator/sw.js` erhöhen.
3. Neue Dateien in die Listen dieser drei Dateien eintragen.
4. `npm test` ausführen. `tests/pfade.test.mjs` meldet Dateien, die in den Listen stehen, aber fehlen.
   `tests/version.test.mjs` meldet eine vergessene Versionsnummer (Vergleich mit dem zuletzt geholten Stand von `main`).
