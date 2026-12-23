# NOTICE — Credits und Lizenzen

Nicht kommerzieller Fan-Prototyp ohne Verbindung zu Konami.
Yu-Gi-Oh!, Kartennamen und Kartentexte sind © Konami Holdings Corporation.

## Komponenten Dritter

- **Duell-Engine (ocgcore / EDOPro-Core)** — Project Ignis, edo9300/ygopro-core,
  https://github.com/edo9300/ygopro-core — **AGPL-3.0-or-later**
  (Text in `LICENSE-AGPL-3.0.txt`). Hier als WebAssembly-Kompilat enthalten
  (base64 in `vendor/ocgcore-wasm/ocgcore.sync-*.js`, Core v11.0);
  der Corresponding Source ist das oben genannte Upstream-Repository zusammen mit
  `tools/patch-core.mjs`. **Geändert am 2026-12-23:** Dieses Skript ergänzt das Kompilat um Early
  Trigger über beide Spieler hinweg und um getrennte Fenster im Damage Step (Quelltext der Änderung im Kopf des Skripts, AGPL-3.0-or-later).
- **ocgcore-wasm 0.1.7** (JS-Wrapper + Emscripten-Build) — n1xx1,
  https://github.com/n1xx1/ocgcore-wasm, npm `ocgcore-wasm` — Wrapper **MIT**
  (`vendor/ocgcore-wasm/LICENSE.md`). Nur der *Sync*-Build ist enthalten
  (kein JSPI).
- **Lua-Kartenskripte** — ProjectIgnis/CardScripts,
  https://github.com/ProjectIgnis/CardScripts, Commit
  `35c181d29d86d0cb9b457069ba466c88dab3d20f` — **AGPL-3.0** (COPYING im Upstream).
  In `src/data/engine/scripts-*.json`: die Skripte der Karten im Edison-Pool + Root-Utilities.
  `src/data/engine/scripts-edison.json`: Skripte aus `pre-errata/` desselben Projekts sowie
  Änderungen an heutigen Skripten für die Wirkung von 2010, jeweils angepasst durch
  `tools/build-edison.py` — ebenfalls **AGPL-3.0**.
- **Kartendatenbank** — ProjectIgnis/BabelCDB (`cards.cdb`),
  https://github.com/ProjectIgnis/BabelCDB, Commit
  `59c0a67a6b774af3bd43e506d31ab6946c01124e`.
  In `src/data/engine/cards.json`: 3.766 Karten (Edison-Pool und Spielmarken),
  extrahiert mit `tools/build-data.py`. Kartentexte © Konami.

## Code dieses Prototyps

`src/app/`, `src/simulator/`, `src/data/engine/`, `tests/`, `tools/` — veröffentlicht unter **AGPL-3.0-or-later**
(wie der Core, an den er gebunden ist). Wird die fertige App veröffentlicht
(GitHub Pages usw.), verlangt die AGPL, den zugehörigen Quellcode des
gesamten kombinierten Werks anzubieten: Das App-Repository und diese
Credits-Seite öffentlich zu halten, erfüllt die Pflicht für ein Fanprojekt in der Praxis.
