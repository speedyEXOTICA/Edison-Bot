# Simulator

Edison-Duell im Browser mit der echten EDOPro-Engine als WebAssembly (`ocgcore-wasm` 0.1.7,
Sync-Build).

| Pfad | Aufgabe |
|---|---|
| `src/simulator/index.html`, `app.js`, `style.css` | Spielfeld und Bedienung |
| `src/simulator/sw.js` | Offline-Speicher des Simulators |
| `src/simulator/engine/edison-engine.js` | Anbindung an den Core, Edison-Regeln, Deckprüfung |
| `src/simulator/engine/bot.js` | Bot nach festen Regeln (Stufe „Leicht“), auch das Siden beider Stufen |
| `src/simulator/engine/profi.js` | Stufe „Profi“: rechnet Züge in einer Kopie des Duells voraus |
| `src/simulator/engine/chain-mode.js` | Kettenmodus ON / AUTO / OFF |
| `src/simulator/vendor/ocgcore-wasm/` | EDOPro-Core, ergänzt durch `tools/patch-core.mjs` |
| `src/data/engine/` | Karten, Skripte, Bot-Decks, Limits |

## Regeln

- Master Rule 1 mit Ignition Priority; der Startspieler zieht; nur ein offener Spielfeldzauber
- 8000 Lebenspunkte, Starthand 5, Extra Deck nur Fusion und Synchro
- Banlist März 2010 (43 / 70 / 19)
- 0 ATK gegen 0 ATK zerstört beide Monster; LP-Kosten dürfen nicht auf 0 bringen
- Pflichteffekte einer Phase lösen nach einer Annullierung erneut aus
- Auf das Abwerfen am Zugende kann niemand reagieren
- **Damage Step von 2010:** Der Beginn des Damage Step und „vor der Schadensberechnung“ sind zwei
  Fenster mit beliebig vielen Ketten; ein verdecktes Angriffsziel wird erst dazwischen aufgedeckt
  ([edisonformat.com](https://www.edisonformat.com/battle-phase.html),
  [Time Wizard Rulings, Regel 8](https://timewizzardrulings.vercel.app)). Beides sind Fan-Quellen, ein
  Original von Konami aus 2010 wurde nicht gefunden; die heutige
  [Regelseite von Konami](https://www.yugioh-card.com/eu/play/damage-step-rules/) deckt das Ziel ebenfalls
  erst „vor der Schadensberechnung“ auf. Der Core kann das nur mit `tools/patch-core.mjs`.
  Zauber und Fallen, die ATK/DEF ändern, gehen nur bis vor die Schadensberechnung. Während der Berechnung gibt es höchstens eine Kette von Hand; Honest und
  Kalut sind dort noch erlaubt. Auslöser durch Kampfschaden, Effekte nach der Berechnung und
  Auslöser durch Zerstörung bilden getrennte Ketten.
- **SEGOC und Early Trigger:** erst Pflicht-Auslöser, dann freiwillige, jeweils der Spieler am Zug
  zuerst; wurde ein Auslöser früher ausgelöst, kommt er zuerst, egal wem er gehört. Der Core kann das nur
  innerhalb eines Spielers, `tools/patch-core.mjs` ergänzt den Rest. Pflicht-Auslöser kommen auch dann
  vor freiwilligen, wenn der freiwillige früher war: „früher zuerst“ gilt nur innerhalb der Gruppe
  ([Forum, Juni 2012](https://web.archive.org/web/20211017033702/http://duelistgroundz.com/index.php?/topic/145114-segoc-in-japan/),
  [edisonformat.com, Regel 7](https://www.edisonformat.com/edison-rule-differences.html)). Ein
  offizielles Beispiel von Konami wurde nicht gefunden. Dass „früher zuerst“ auch über beide Spieler
  hinweg gilt, folgt [edisonformat.net](https://edisonformat.net/rules/compendium/SEGOC-And-Early-Trigger)
  und [edisonrulings.org](https://edisonrulings.org/) (Sangan des Gegners als Tribut für Caius: Sangan
  ist Glied 1, Caius Glied 2); die beiden anderen Quellen ordnen so nur die Effekte desselben Spielers.
- **Endlosschleifen:** Kehrt im selben Zug exakt derselbe Spielstand wieder, ist dieselbe
  freiwillige Aktion nur zweimal erlaubt. Eine Schleife aus Pflichteffekten endet unentschieden.
- `scripts-edison.json` ersetzt die heutigen Skripte der Karten, die 2010 anders wirkten

**Spielfeld ansehen:** Bei jeder Ketten-Frage und in jedem Fenster, das auf eine Antwort wartet,
lässt sich die Frage wegklappen. Karten und Stapel sind dann nur zum Lesen da; „Kette beantworten“ oder
„Zurück zur Frage“ holt sie mit der bisherigen Auswahl zurück.

**Bo3:** Vor Spiel 2 und 3 kann gesidet werden, der Bot sidet immer von seinem Ausgangsdeck aus.
Der Verlierer bestimmt, wer beginnt; der Bot beginnt dann selbst. Nach einem Unentschieden
entscheidet der Zufall. Das ist eine Festlegung dieses Projekts, keine belegte Turnierregel.

**Fortsetzen:** `localStorage['edison-duel-v1']` hält Startwert, Decks und alle Antworten. `duel.replay`
spielt sie nach und vergleicht den Spielstand mit `duel.fingerprint()`. Weicht er ab (z. B. nach einem
Update der Kartenskripte), wird das Duell verworfen.

## Stärke des Gegners

Vor dem Duell wählst du „Leicht“ oder „Profi“. Die Stufe gilt auch für Revanche, Bo3 und beim Fortsetzen;
ältere gespeicherte Duelle ohne Stufe laufen als „Leicht“ weiter.

- **Leicht** bewertet jede Karte einzeln nach festen Regeln.
- **Profi** probiert jede sinnvolle Antwort in einer Kopie des Duells aus. Beide Seiten spielen dort nach den
  Regeln von „Leicht“ weiter, bis der Bot wieder am Zug ist. Er nimmt die Antwort, nach der seine Stellung im
  Schnitt am besten ist, und weicht von der festen Regel nur ab, wenn es sich lohnt.
- **Verdeckte Karten kennt er nicht.** Vor dem Rechnen ersetzt er in der Kopie Hand, gesetzte Karten, Deck und
  Extra Deck des Gegners durch angenommene Karten, mischt das eigene Deck neu und setzt den Zufall neu. Was der
  Gegner haben könnte, schätzt er aus dessen offenen Karten und den 18 Presets, auch Fallen wie Mirror Force.
- **Wiederholbar:** Begrenzt ist die Zahl der Durchläufe (`LIMITS`), nicht die Zeit. Dieselbe Stellung ergibt
  auf jedem Gerät dieselbe Antwort.
- Wie gut eine Stellung ist, schätzen Gewichte, die `tools/profi-gewichte.mjs` aus Duellen lernt.

**Gemessen** (Dezember 2026, `tests/profi-messen.mjs`): „Profi“ gewinnt 197 von 288 Duellen gegen „Leicht“
(68 %, 95-%-Bereich 63 bis 74 %). Fehlt das Deck des Gegners in seiner Liste bekannter Decks, sind es
95 von 144 (66 %, 58 bis 74 %). Jede Paarung lief zweimal mit denselben Karten, einmal mit „Profi“ auf jeder
Seite. Je Deck sind es nur 16 Duelle, einzelne Werte sind deshalb grob:

| Deck | Siege, wenn „Profi“ es spielt | wenn „Leicht“ es spielt |
|---|---|---|
| Quickdraw Plants | 14 von 16 | 2 von 16 |
| Gravekeeper's | 14 von 16 | 9 von 16 |
| Vayu Turbo | 13 von 16 | 5 von 16 |
| Machina | 13 von 16 | 6 von 16 |
| Zombie | 12 von 16 | 4 von 16 |
| Quickdraw Vayu | 12 von 16 | 5 von 16 |
| Lightsworn | 12 von 16 | 5 von 16 |
| Frog Monarch | 11 von 16 | 3 von 16 |
| Disaster Dragon | 11 von 16 | 4 von 16 |
| Macro Monarch | 11 von 16 | 6 von 16 |
| Blackwing | 11 von 16 | 7 von 16 |
| Hero Frog | 11 von 16 | 7 von 16 |
| Diva Hero | 11 von 16 | 8 von 16 |
| X-Saber | 11 von 16 | 8 von 16 |
| Tele-DAD | 10 von 16 | 5 von 16 |
| Gladiator Beast | 9 von 16 | 1 von 16 |
| Twilight | 9 von 16 | 6 von 16 |
| Frog OTK | 2 von 16 | 0 von 16 |

Frog OTK bleibt auch mit „Profi“ schwach, vermutlich weil die Kombo einen festen Ablauf über viele Karten braucht.

## Engine verwenden

```js
import * as ocg from './vendor/ocgcore-wasm/index.js';
import { createEdisonDuel } from './engine/edison-engine.js';

const duel = await createEdisonDuel({ ocg, cards, scripts, deckA, deckB, seed, level, meta });
// level: 'leicht' (Standard) oder 'profi'; meta: bekannte Decks, aus denen „Profi“ auf verdeckte Karten schließt
// duel.pending             wartende Entscheidung: { player, kind, actions, multi? }
// duel.respond({ actionId }) | ({ selection: [Indizes] }) | ({ cancel: true })
// duel.botStep()           der Bot beantwortet duel.pending
// duel.botStepAsync()      dasselbe, gibt beim Rechnen die Oberfläche frei; false: Duell wurde verlassen
// duel.state(viewer)       Spielstand, verdeckte gegnerische Karten maskiert
// duel.logFor(viewer)      Protokoll aus Sicht eines Spielers, verdeckte Karten ungenannt
// duel.log (vollständig), duel.ended, duel.winner, duel.destroy()
```

`cards` ist eine Zuordnung Passcode → Kartendaten, `scripts` Dateiname → Lua-Text. Alles muss
vorab geladen sein, weil der Sync-Core sofort eine Antwort braucht.

## Tests

| Datei | Prüft |
|---|---|
| `tests/kettenmodus.test.mjs` | Kettenmodus AUTO in echten Duellsituationen, SEGOC, Early Trigger |
| `tests/edison-rules.test.mjs` | Kartenwirkung und Regeln von 2010, mit Gegenprobe |
| `tests/begriffe-de.test.mjs` | Deutsche Fassung aller Effekt-Abfragen und Archetypen |
| `tests/match.test.mjs` | Siden des Bots für alle 324 Deck-Paarungen, Deckprüfung |
| `tests/chain-bot.test.mjs` | Kettenmodus und Bot-Entscheidungen |
| `tests/ansagen-bot.test.mjs` | Bot nennt Typ und Eigenschaft, sperrt Zonen und sortiert mit Grund, ohne verdeckte Karten zu kennen |
| `tests/damage-step.test.mjs` | Erlaubte Karten je Zeitfenster und Reihenfolge der Ketten im Damage Step |
| `tests/schleifen.test.mjs` | Verbot von Endlosschleifen |
| `tests/auswahl.test.mjs` | Ansagen, Zonen, Reihenfolge, Zählmarken, Doppeltribut; Zufallsduelle mit dem ganzen Kartenpool |
| `tests/fortsetzen.test.mjs` | Nachgespielte Duelle führen zum selben Stand, auch in der anderen Sprache |
| `tests/protokoll.test.mjs` | Protokoll und Auswahl nennen keine verdeckten Gegnerkarten |
| `tests/profi.test.mjs` | „Profi“: Kopie genau, verdeckte Karten ohne Einfluss, Fortsetzen |
| `tests/profi-messen.mjs` | Siegquote „Profi“ gegen „Leicht“, dauert lange, nicht Teil von `npm test` |
| `tests/headless-presets.mjs` | ganze Duelle Bot gegen Bot: `node tests/headless-presets.mjs 3000 42` |

## Daten neu erzeugen

`tools/build-data.py` (Karten und Skripte), `tools/build-edison.py` (Wirkung von 2010) und
`tools/build-cards-de.py` (deutsche Texte). Die nötigen Quellen und der Aufruf stehen jeweils
am Anfang der Datei.

## Technische Hinweise

- Vor den Decks müssen `constant.lua` und `utility.lua` geladen sein, sonst bleiben Karten ohne Effekt.
- Der Core mischt die Decks zu Beginn nicht, das übernimmt `edison-engine.js`.
- `OcgQueryFlags.TYPE` stört den Parser von `ocgcore-wasm` 0.1.7. Der Kartentyp kommt aus den Kartendaten.
- Die Antwort auf `SELECT_PLACE` erwartet den absoluten Spieler, `field_mask` ist relativ.
- Nach der WIN-Nachricht muss der Client selbst aufhören zu antworten.

## Grenzen

- Das Aufdecken des Angriffsziels ist kein eigenes Fenster: Time Wizard Rulings erlaubt dort
  Schnelleffekte, edisonformat.com nennt keine. Sie gehen direkt danach, vor der Schadensberechnung.
- Eine Schleife, bei der sich etwas ändert (z. B. Lebenspunkte), gilt nicht als Endlosschleife.
- Bei Schleifen aus Pflichteffekten zerstörte man 2010 die auslösende Karte. Der Simulator kann sie
  nicht sicher bestimmen und wertet das Duell als unentschieden.
- Beim Nennen von Typ und Eigenschaft vergleicht der Bot nur offene Monster, Friedhof, offen Verbanntes
  und seine eigenen Karten: Er trifft möglichst starke Gegner und schont eigene Monster. Deck-Thema und
  spätere Züge plant er nicht ein. Kennt er nichts Passendes, nennt er, was in den Presets am häufigsten ist.
- Sperrt der Bot Zonen, nimmt er zuerst freie des Gegners, ohne sie weiter zu gewichten. Beim Sortieren
  legt er die Karte nach oben, die er als Nächstes am besten brauchen kann; Effekte einer Kette lässt er
  in der vorgeschlagenen Reihenfolge.
- „Leicht“ plant nicht voraus. „Profi“ schaut nur bis zu seinem nächsten Zug und nimmt an, dass der Gegner nach
  den Regeln von „Leicht“ spielt. Ob er auf Turnierniveau spielt, ist nicht gemessen: Dafür müssten
  Turnierspieler gegen ihn antreten.
- „Profi“ setzt beim Raten keine Monster ohne Effekt ein; der Core kann eine Karte nicht nachträglich in eines verwandeln.
- Auf einem echten iPhone geprüft, auf einem iPad noch nicht.

Lizenzen: [`NOTICE.md`](../src/simulator/NOTICE.md).
