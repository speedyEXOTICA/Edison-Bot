/* Sprache der Oberfläche (Deutsch/Englisch), gemeinsam für Deck Manager und Simulator.
   Der deutsche Text ist zugleich der Schlüssel: t('Karte {0}', id). Fehlt eine Übersetzung,
   erscheint der deutsche Text; tests/sprache.test.mjs prüft, dass keine fehlt.
   Feste Texte im HTML tragen ihre englische Fassung in data-en, data-en-placeholder usw.
   Läuft im Browser und in Node. */
(function (root) {
  'use strict';
  if (root.EdisonSprache) return; // Simulator: Seite und Engine laden dieselbe Datei
  var KEY = 'edison-sprache';
  var EN = {
    /* ---------- Deck Manager ---------- */
    'Geteiltes Deck': 'Shared deck', 'Aus der Duel Arena': 'From Duel Arena', 'Das Deck ist leer.': 'The deck is empty.', 'Deck teilen': 'Share deck', 'QR-Code mit dem Deck-Link': 'QR code with the deck link',
    'Mit der Kamera scannen oder den Link schicken. Das Deck steckt im Link selbst und wird nirgends hochgeladen.': 'Scan it with a camera or send the link. The deck is stored in the link itself and is not uploaded anywhere.',
    'Deck-Link': 'Deck link', 'Link kopieren': 'Copy link', 'Teilen …': 'Share …', 'Link kopiert.': 'Link copied.',
    'Kopieren fehlgeschlagen: Der Link ist markiert, kopiere ihn von Hand.': 'Copying failed: the link is selected, please copy it manually.',
    'Der Deck-Link ist unvollständig oder beschädigt.': 'The deck link is incomplete or damaged.', 'Nicht übernehmen': 'Don’t copy', '"{0}" ist jetzt in deinen Decks.': '"{0}" is now in your decks.',
    'Fehler beim Laden der Daten: {0}': 'Error loading data: {0}',
    '⚠️ Dev-Beispieldaten ({0} erfundene Karten)': '⚠️ Dev sample data ({0} made-up cards)',
    '{0} Edison-Karten · {1} auf der Banlist · {2} Presets': '{0} Edison cards · {1} on the ban list · {2} presets',
    'Mein Edison-Deck': 'My Edison Deck', 'Neues Deck': 'New Deck',
    'Lokales Speichern fehlgeschlagen: {0}': 'Saving locally failed: {0}',
    'Stufe {0}': 'Level {0}', 'Details: {0}': 'Details: {0}',
    'Bild braucht Internet': 'image needs internet',
    'Alle': 'All', '{0} Karte': '{0} card', '{0} Karten': '{0} cards', ' ({0} angezeigt)': ' ({0} shown)',
    'Im Deck: {0}/{1}': 'In deck: {0}/{1}',
    'Keine Karten mit diesen Filtern.': 'No cards match these filters.',
    '{0} Kopie': '{0} copy', '{0} Kopien': '{0} copies',
    'Karte {0} ist nicht im geladenen Katalog.': 'Card {0} is not in the loaded catalog.',
    'Kartenart': 'Card type', 'Eigenschaft': 'Attribute', 'Typ': 'Type', 'Untertyp': 'Subtype', 'Stufe': 'Level',
    'Archetyp': 'Archetype', 'Banlist': 'Ban list', 'Passcode': 'Passcode', 'Im aktiven Deck': 'In active deck',
    'Keine Beschränkung (max. 3)': 'Unlimited (max. 3)', 'Kein Text verfügbar.': 'No text available.',
    'Edison (2010), anders als heute:': 'Edison (2010), different from today:',
    'Der Simulator spielt hier noch die heutige Fassung.': 'The simulator still uses the current version here.',
    'Englischer Text': 'German text', // jeweils die andere Sprache
    'Leer — füge Karten aus dem Katalog hinzu.': 'Empty — add cards from the catalog.',
    'Karte {0} (nicht im Katalog)': 'Card {0} (not in the catalog)', 'Karte {0}': 'Card {0}',
    'Eine Kopie entfernen': 'Remove one copy', 'Eine Kopie hinzufügen': 'Add one copy',
    'Kartenarten (Main)': 'Card types (Main)', 'Monster': 'Monsters', 'Zauber': 'Spells', 'Falle': 'Traps',
    'Stufenkurve der Monster': 'Monster level curve', 'Monster: {0}': 'Monsters: {0}',
    ' · Durchschnittsstufe {0}': ' · average Level {0}', 'Eigenschaften': 'Attributes', 'Häufigste Typen': 'Most common types',
    'Main Deck leer': 'Main Deck empty',
    '{0} Karten auf der Hand: mindestens 1 Kopie {1} · genau: ': '{0}-card hand: at least 1 copy {1} · exactly: ',
    '(Main Deck mit {0} Karten, {1}× enthalten — hypergeometrisch, ohne Zurücklegen)': '({0}-card Main Deck, {1}× included — hypergeometric, without replacement)',
    'Edison-legales Deck': 'Edison-legal deck', 'Noch nicht legal': 'Not legal yet',
    '{0} Problem': '{0} problem', '{0} Probleme': '{0} problems', ' — legal': ' — legal', ' — ⚠️ nicht legal': ' — ⚠️ not legal',
    'Noch keine Hand gezogen.': 'No hand drawn yet.',
    'Main Deck zu klein, um {0} Karten zu ziehen.': 'Main Deck too small to draw {0} cards.',
    'Nichts zu importieren.': 'Nothing to import.',
    'Backup wiederhergestellt: {0} Deck hinzugefügt.': 'Backup restored: {0} deck added.',
    'Backup wiederhergestellt: {0} Decks hinzugefügt.': 'Backup restored: {0} decks added.',
    '"{0}" importiert (Main {1})': '"{0}" imported (Main {1})', ' — ⚠️ Legalitätsprobleme: {0}': ' — ⚠️ legality problems: {0}',
    ' · nicht erkannte Namen: {0}': ' · unrecognized names: {0}', 'Import fehlgeschlagen: {0}': 'Import failed: {0}',
    'Keine Presets geladen (presets.json fehlt oder ist leer).': 'No presets loaded (presets.json is missing or empty).',
    'Quelle: {0}': 'Source: {0}', 'Schließen': 'Close', 'Öffnen': 'Open', 'In meine Decks kopieren': 'Copy to my decks',
    '.ydk exportieren': 'Export .ydk', 'Leer': 'Empty', 'Edison-legal.': 'Edison-legal.',
    '{0} spielbare Edison-Presets': '{0} playable Edison presets',
    'Cache Storage ist in diesem Browser/Kontext nicht verfügbar (HTTPS oder localhost erforderlich).': 'Cache Storage is not available in this browser/context (HTTPS or localhost required).',
    'Cache wird vorbereitet…': 'Preparing cache…', 'Vorbereitung abgeschlossen.': 'Preparation complete.',
    '• App (shell): {0} Dateien im Cache': '• App (shell): {0} files cached', ' ({0} fehlen)': ' ({0} missing)',
    '• Daten ({0}): {1}/{2} Dateien': '• Data ({0}): {1}/{2} files', 'Dev-Beispieldaten': 'dev sample data',
    '• Preset-Bilder: {0} eingebettet/im Cache, {1} nicht gefunden (dafür wird der Text-Fallback verwendet).': '• Preset images: {0} included/cached, {1} not found (shown as text instead).',
    'Jetzt: Zum Home-Bildschirm hinzufügen und dann im Flugmodus testen.': 'Next: add to the Home Screen, then test in Airplane Mode.',
    'Vorbereitung fehlgeschlagen: {0}': 'Preparation failed: {0}',
    'Kein Cache vorhanden. Tippe auf „Offline vorbereiten“ (HTTPS/localhost und aktiver Service Worker erforderlich).': 'No cache yet. Tap “Prepare offline” (requires HTTPS/localhost and an active service worker).',
    'Cache "{0}": {1} Einträge — App {2}, Daten {3}, Bilddateien {4}, Sonstiges {5}.': 'Cache "{0}": {1} entries — app {2}, data {3}, image files {4}, other {5}.',
    'Service Worker: aktiv und steuert diese Seite ✅': 'Service worker: active and controlling this page ✅',
    'Service Worker: steuert diese Seite nicht (erster Aufruf? Neu laden – oder unsicherer Kontext).': 'Service worker: not controlling this page (first visit? Reload – or insecure context).',
    'Belegter Speicher (geschätzt): {0} MB': 'Storage used (estimated): {0} MB', ' von ~{0} MB verfügbar': ' of ~{0} MB available',
    'Prüfung fehlgeschlagen: {0}': 'Check failed: {0}',
    '{0} (Kopie)': '{0} (copy)', 'Preset in deine Decks kopiert.': 'Preset copied to your decks.',
    'Name des neuen Decks:': 'Name of the new deck:', 'Edison-Deck {0}': 'Edison Deck {0}', 'Neuer Name:': 'New name:',
    'Das ist dein einziges Deck: Erstelle erst ein anderes, bevor du es löschst.': 'This is your only deck: create another one before deleting it.',
    '"{0}" löschen? (Erstelle ein JSON-Backup, wenn du es behalten möchtest)': 'Delete "{0}"? (Create a JSON backup if you want to keep it)',
    'Liste in die Zwischenablage kopiert.': 'List copied to the clipboard.',
    'Kopieren fehlgeschlagen: Der Text steht jetzt im Importfeld.': 'Copying failed: the text is now in the import field.',
    'Der Text steht jetzt im Importfeld (kopiere ihn von dort).': 'The text is now in the import field (copy it from there).',
    'Datei konnte nicht gelesen werden: {0}': 'Could not read the file: {0}',

    /* ---------- Deckregeln ---------- */
    'Main Deck: {0} Karte, mindestens {1} nötig (es fehlen {2}).': 'Main Deck: {0} card, at least {1} required ({2} missing).',
    'Main Deck: {0} Karten, mindestens {1} nötig (es fehlen {2}).': 'Main Deck: {0} cards, at least {1} required ({2} missing).',
    'Main Deck: {0} Karten, maximal {1} ({2} zu viel).': 'Main Deck: {0} cards, maximum {1} ({2} too many).',
    'Extra Deck: {0} Karten, maximal {1}.': 'Extra Deck: {0} cards, maximum {1}.',
    'Side Deck: {0} Karten, maximal {1}.': 'Side Deck: {0} cards, maximum {1}.',
    'Extra Deck: "{0}" ist kein Fusions-/Synchromonster und gehört ins Main oder Side Deck.': 'Extra Deck: "{0}" is not a Fusion/Synchro Monster and belongs in the Main or Side Deck.',
    '"{0}" ist ein Fusions-/Synchromonster und gehört ins Extra oder Side Deck, nicht ins Main Deck.': '"{0}" is a Fusion/Synchro Monster and belongs in the Extra or Side Deck, not the Main Deck.',
    '{0}: {1} Kopien insgesamt (Main+Extra+Side), maximal {2}': '{0}: {1} copies in total (Main+Extra+Side), maximum {2}', '{0}: {1} Kopie insgesamt (Main+Extra+Side), maximal {2}': '{0}: {1} copy in total (Main+Extra+Side), maximum {2}',
    'Karte {0}: nicht im geladenen Edison-Katalog vorhanden.': 'Card {0}: not in the loaded Edison catalog.',
    'Unbekannte Karte.': 'Unknown card.',
    '"{0}" ist kein Fusions-/Synchromonster und darf nicht ins Extra Deck.': '"{0}" is not a Fusion/Synchro Monster and cannot go in the Extra Deck.',
    '"{0}" ist ein Fusions-/Synchromonster und gehört ins Extra oder Side Deck.': '"{0}" is a Fusion/Synchro Monster and belongs in the Extra or Side Deck.',
    'Main Deck voll ({0}).': 'Main Deck full ({0}).', 'Extra Deck voll ({0}).': 'Extra Deck full ({0}).', 'Side Deck voll ({0}).': 'Side Deck full ({0}).',
    '"{0}": bereits {1}/{2} Kopien': '"{0}": already {1}/{2} copies',
    'Importiertes Deck (.ydk)': 'Imported deck (.ydk)', 'Importiertes Deck (Text)': 'Imported deck (text)',
    '.ydk-Datei nicht erkannt: weder Abschnitte #main/#extra/!side noch Passcodes gefunden.': '.ydk file not recognized: no #main/#extra/!side sections or passcodes found.',
    'Backup nicht erkannt: Die Liste "decks" fehlt.': 'Backup not recognized: the "decks" list is missing.',

    /* ---------- Engine: Orte, Positionen, Auswahl ---------- */
    'Deck': 'Deck', 'Hand': 'Hand', 'Monsterzone': 'Monster Zone', 'Z/F-Zone': 'S/T Zone', 'Friedhof': 'Graveyard', 'verbannt': 'banished', 'Extra': 'Extra',
    'offene Angriffsposition': 'face-up Attack Position', 'verdeckte Angriffsposition': 'face-down Attack Position',
    'offene Verteidigungsposition': 'face-up Defense Position', 'verdeckte Verteidigungsposition': 'face-down Defense Position',
    'Krieger': 'Warrior', 'Hexer': 'Spellcaster', 'Fee': 'Fairy', 'Unterweltler': 'Fiend', 'Zombie': 'Zombie', 'Maschine': 'Machine', 'Aqua': 'Aqua', 'Pyro': 'Pyro',
    'Fels': 'Rock', 'Geflügeltes Ungeheuer': 'Winged Beast', 'Pflanze': 'Plant', 'Insekt': 'Insect', 'Donner': 'Thunder', 'Drache': 'Dragon', 'Ungeheuer': 'Beast',
    'Ungeheuer-Krieger': 'Beast-Warrior', 'Dinosaurier': 'Dinosaur', 'Fisch': 'Fish', 'Seeschlange': 'Sea Serpent', 'Reptil': 'Reptile', 'Psi': 'Psychic', 'Göttliches Ungeheuer': 'Divine-Beast',
    'ERDE': 'EARTH', 'WASSER': 'WATER', 'FEUER': 'FIRE', 'WIND': 'WIND', 'LICHT': 'LIGHT', 'FINSTERNIS': 'DARK', 'GÖTTLICH': 'DIVINE',
    'Monsterkarte': 'Monster Card', 'Zauberkarte': 'Spell Card', 'Fallenkarte': 'Trap Card',
    'Diesen Effekt jetzt verwenden?': 'Use this effect now?', 'Diesen Effekt anstelle der Zerstörung verwenden?': 'Use this effect instead of the destruction?',
    'Einen Effekt verwenden, der die Kosten ersetzt?': 'Use an effect that replaces the cost?', 'Der Hand hinzufügen': 'Add to the hand', 'Ja': 'Yes', 'Nein': 'No',
    'als Tribut': 'to Tribute', 'zum Abwerfen': 'to discard', 'zum Zerstören': 'to destroy', 'zum Verbannen': 'to banish', 'für den Friedhof': 'to send to the Graveyard',
    'zum Zurückgeben auf die Hand': 'to return to the hand', 'für die Hand': 'to add to the hand', 'für das Deck': 'to return to the Deck', 'zum Beschwören': 'to Summon',
    'für die Spezialbeschwörung': 'to Special Summon', 'zum Setzen': 'to Set', 'als Fusionsmaterial': 'as Fusion Material', 'als Synchromaterial': 'as Synchro Material',
    'zum Ausrüsten': 'to equip', 'für den Kontrollwechsel': 'to change control of', 'als Ersatz für die Zerstörung': 'to destroy instead', 'zum Vorzeigen': 'to reveal',
    'für das Spielfeld': 'to place on the field', 'für die Positionsänderung': 'to change the battle position of', 'als Angriffsziel': 'as the attack target',
    'als Ziel': 'as the target', 'zum Annullieren': 'to negate',
    'fehlerhaftes Deck': 'invalid deck', 'Fusion oder Synchro im Main Deck: {0}': 'Fusion or Synchro in the Main Deck: {0}', 'unbekannter Passcode {0}': 'unknown passcode {0}', 'im Extra Deck, aber weder Fusion noch Synchro: {0}': 'in the Extra Deck but neither Fusion nor Synchro: {0}',
    '{0}: {1} Kopien, Edison-Limit {2}': '{0}: {1} copies, Edison limit {2}',
    'verdeckte Karte': 'face-down card', 'verdeckte Karte ({0} S{1})': 'face-down card ({0} S{1})', 'Verdeckte Karte': 'Face-down card',
    'Vorgezeigt: {0}': 'Revealed: {0}', 'Effekt von {0}': 'Effect of {0}', 'Wähle {0} {1}': 'Choose {0} {1}',
    'Karte': 'card', 'Karten': 'cards', 'Effekt': 'effect', '1 Effekt': '1 effect', 'einen Effekt': 'an effect',
    '— Zug {0}: Spieler {1} —': '— Turn {0}: Player {1} —', 'S{0} zieht {1} Karte': 'S{0} draws {1} card', 'S{0} zieht {1} Karten': 'S{0} draws {1} cards',
    'S{0} erhält {1} Schaden (LP {2})': 'S{0} takes {1} damage (LP {2})', 'S{0} erhält {1} LP zurück (LP {2})': 'S{0} gains {1} LP (LP {2})',
    'S{0} zahlt {1} LP (LP {2})': 'S{0} pays {1} LP (LP {2})', 'S{0} beschwört {1} als Normalbeschwörung': 'S{0} Normal Summons {1}',
    'S{0} beschwört {1} als Spezialbeschwörung': 'S{0} Special Summons {1}', 'S{0} beschwört {1} als Flippbeschwörung': 'S{0} Flip Summons {1}',
    'S{0} setzt eine Karte ({1})': 'S{0} sets a card ({1})', 'Kette {0}: {1} (S{2})': 'Chain {0}: {1} (S{2})',
    'Auflösung von Kettenglied {0}': 'Resolving Chain Link {0}', 'Kettenglied {0} annulliert': 'Chain Link {0} negated',
    'S{0} deklariert einen Angriff': 'S{0} declares an attack', 'S{0} deklariert einen direkten Angriff': 'S{0} declares a direct attack',
    'Kampf: ATK {0} vs {1}': 'Battle: ATK {0} vs {1}', 'direkt': 'direct', '{0} wird auf den Friedhof gelegt': '{0} is sent to the Graveyard',
    'Duellende: Unentschieden': 'Duel over: draw', 'Duellende: Sieger ist S{0} (reason {1})': 'Duel over: winner is S{0} (reason {1})',
    'Endlosschleife: „{0}“ ist in diesem Spielstand nicht noch einmal erlaubt': 'Infinite loop: “{0}” is not allowed again in this game state',
    'Endlosschleife, die kein Spieler beenden kann: Das Duell endet unentschieden': 'Infinite loop that neither player can end: the duel is a draw',
    'Normalbeschwörung: {0}': 'Normal Summon: {0}', 'Spezialbeschwörung: {0}': 'Special Summon: {0}', 'Position ändern: {0}': 'Change position: {0}',
    'Monster setzen: {0}': 'Set monster: {0}', 'Setzen: {0}': 'Set: {0}', '{0} aktivieren': 'Activate {0}', '{0} anketten': 'Chain {0}',
    'Beginn Damage Step': 'Start of Damage Step', 'Vor Berechnung': 'Before calculation', 'Schadensberechnung': 'Damage calculation',
    'Nach Berechnung': 'After calculation', 'Ende Damage Step': 'End of Damage Step',
    'Zur Battle Phase': 'Go to Battle Phase', 'Zur Main Phase 2': 'Go to Main Phase 2', 'Zur End Phase': 'Go to End Phase',
    'Angriff mit {0}': 'Attack with {0}', ' (direkt möglich)': ' (can attack directly)', 'Nicht antworten': 'No response',
    'Effekt von {0} aktivieren?': 'Activate the effect of {0}?', 'Position für {0}': 'Position for {0}', 'Wähle Karten mit der Summe {0}': 'Choose cards that total {0}',
    'Auswählen: {0}': 'Select: {0}', 'Abwählen: {0}': 'Deselect: {0}', 'Auswahl: {0}': 'Selection: {0}', 'Auswahl bestätigen': 'Confirm selection', 'Abbrechen': 'Cancel',
    'Monster S{0} Zone {1}': 'Monster S{0} zone {1}', 'Spielfeldzauber S{0} Zone {1}': 'Field Spell S{0} zone {1}', 'Z/F S{0} Zone {1}': 'S/T S{0} zone {1}',
    'Wähle {0} Zonen': 'Choose {0} zones', 'Wähle eine Zone': 'Choose a zone', 'Zählmarke von {0}': 'Counter from {0}', 'Entferne {0} Zählmarken': 'Remove {0} counters',
    'Karten der Reihe nach antippen, die oberste zuerst': 'Tap the cards in order, top card first', 'Effekte in der gewünschten Reihenfolge antippen': 'Tap the effects in the order you want',
    'Reihenfolge beibehalten': 'Keep this order', 'Als Nächstes: {0}': 'Next: {0}', 'Nenne {0} Monstertypen': 'Declare {0} monster Types', 'Nenne einen Monstertyp': 'Declare a monster Type',
    'Nenne {0} Eigenschaften': 'Declare {0} Attributes', 'Nenne eine Eigenschaft': 'Declare an Attribute', 'Nenne eine Zahl': 'Declare a number',
    'Ansage: {0}': 'Declare: {0}', 'Ansage (keine passende Karte)': 'Declare (no matching card)', 'Stein': 'Rock',

    /* ---------- Simulator ---------- */
    'Spielmarke': 'Token', 'Du': 'You', 'Duell beendet': 'Duel over', 'Zug {0} · {1}': 'Turn {0} · {1}', 'du': 'you', 'Gegner': 'opponent',
    'Kette {0}: {1}': 'Chain {0}: {1}', 'Match {0}–{1} · Spiel {2}': 'Match {0}–{1} · Game {2}', 'Feld': 'Field',
    'Zug beenden ⏭': 'End turn ⏭', '🤖 Der Gegner ist am Zug…': '🤖 Opponent is playing…', '🤖 Der Gegner überlegt…': '🤖 Opponent is thinking…',
    'Auswählen': 'Select', ', Summe {0}/{1}': ', total {0}/{1}', 'Materialien auswählen': 'Select materials', '{0} ({1} gewählt)': '{0} ({1} selected)', 'Bestätigen': 'Confirm',
    'Tippe auf eine Karte oder ziehe sie, um sie zu spielen': 'Tap or drag a card to play it', 'Tippe auf ein Monster, um anzugreifen': 'Tap a monster to attack',
    '⚡ In Kette antworten? Tippe auf eine markierte Karte': '⚡ Respond with a chain? Tap a highlighted card', 'Tippe auf die markierte Zone': 'Tap the highlighted zone',
    'Tippe auf {0} Zonen, die gesperrt werden sollen': 'Tap {0} zones to block', 'Tippe auf die Zone, die gesperrt werden soll': 'Tap the zone to block', 'Du bist dran': 'Your move',
    'Dein Deck: {0} Karten': 'Your Deck: {0} cards', 'Gegnerisches Deck: {0} Karten': "Opponent's Deck: {0} cards",
    '⬆ Normalbeschwörung': '⬆ Normal Summon', '⬇ Monster setzen': '⬇ Set monster', '✨ Spezialbeschwörung': '✨ Special Summon', '⬇ Setzen': '⬇ Set',
    '⚡ Effekt aktivieren': '⚡ Activate effect', '⚡ In Kette aktivieren': '⚡ Chain effect', '⚔ Angreifen': '⚔ Attack', '🔄 Position ändern': '🔄 Change position',
    '✓ Auswählen': '✓ Select', '✗ Abwählen': '✗ Deselect', '🔍 Vergrößern': '🔍 Enlarge', 'Schließen ✕': 'Close ✕',
    '(du)': '(you)', '(Gegner)': '(opponent)', 'Keine Karten.': 'No cards.', 'Verbannt': 'Banished', 'Extra Deck — antippen zum Beschwören, gedrückt halten zum Vergrößern': 'Extra Deck — tap to Summon, press and hold to enlarge',
    'Dein Zug': 'Your turn', 'Zug des Gegners': "Opponent's turn", 'Kopf': 'Heads', 'Zahl': 'Tails', 'Fehler: {0}': 'Error: {0}',
    '👁 Spielfeld ansehen': '👁 View field', 'Spielfeld ansehen': 'View field', '↩ Zurück zur Frage': '↩ Back to the question', '↩ Kette beantworten': '↩ Answer the chain',
    'Aktivieren?': 'Activate?', 'Ja, aktivieren': 'Yes, activate', 'Angriff': 'Attack', 'Verdeckter Angriff': 'Face-down Attack', 'Verteidigung': 'Defense', 'Verdeckte Verteidigung': 'Face-down Defense',
    'Wähle': 'Choose', 'Nenne eine Karte': 'Declare a card', 'Kartenname suchen…': 'Search card name…', 'Keine passende Karte im unterstützten Kartenpool.': 'No matching card in the supported card pool.', 'Deine Decks': 'Your decks', 'Edison-Presets': 'Edison presets',
    '⚔ Edison-Duell': '⚔ Edison Duel', 'Fehler melden': 'Report a bug', 'Duell fortgesetzt': 'Duel resumed', '▶ Duell fortsetzen': '▶ Resume duel',
    '{0} gegen {1} · Zug {2}. Ein neues Duell ersetzt es.': '{0} vs. {1} · Turn {2}. Starting a new duel replaces it.',
    'Das gespeicherte Duell passt nicht mehr zu dieser Fassung der App und lässt sich nicht fortsetzen.': 'The saved duel no longer matches this version of the app and cannot be resumed.',
    'EDOPro-Engine offline · Regeln von 2010 (MR1, Ignition Priority) · Bilder der Presets auch offline.': 'EDOPro engine offline · 2010 rules (MR1, Ignition Priority) · preset images also work offline.',
    'Dein Deck': 'Your deck', 'Deck des Bots': "Bot's deck", 'Stärke des Gegners': 'Opponent strength', 'Leicht': 'Easy', 'Profi': 'Pro',
    'Der bisherige Bot. Gut zum Üben und Ausprobieren.': 'The existing bot. Good for practice and trying things out.', 'Plant voraus und achtet auf verdeckte Karten.': 'Plans ahead and watches out for face-down cards.',
    'Wer beginnt?': 'Who goes first?', '🎲 Zufall': '🎲 Random', 'Ich': 'Me', 'Format': 'Format', 'Einzelspiel': 'Single duel',
    'Bo3-Match + Side': 'Bo3 match + Side', 'Duell starten': 'Start duel', '🎲 Du beginnst': '🎲 You go first', '🎲 Der Bot beginnt': '🎲 The bot goes first',
    'Deck nicht gefunden.': 'Deck not found.', 'Deck "{0}" ist nicht Edison-legal: {1}': 'Deck "{0}" is not Edison-legal: {1}', 'Von der Engine nicht unterstützte Karten: {0}': 'Cards not supported by the engine: {0}',
    'Spiel {0}': 'Game {0}', 'Duell!': 'Duel!', 'MATCH GEWONNEN!': 'MATCH WON!', 'MATCH VERLOREN': 'MATCH LOST', 'SIEG!': 'VICTORY!', 'NIEDERLAGE': 'DEFEAT', 'UNENTSCHIEDEN': 'DRAW',
    'LP am Ende — Du: {0} · Bot: {1}': 'Final LP — You: {0} · Bot: {1}', 'Match: {0}–{1} (Spiel {2})': 'Match: {0}–{1} (Game {2})', 'Side Deck → Spiel {0}': 'Side Deck → Game {0}',
    'Neues Match': 'New match', 'Revanche': 'Rematch', 'Decks wechseln': 'Change decks', 'Feld ansehen': 'View field', 'Mit ☰ kommst du zurück zum Ergebnis': 'Tap ☰ to return to the result',
    'Side Deck — Spiel {0}': 'Side Deck — Game {0}',
    'Tippe auf je eine Karte im Main und im Side Deck, um sie zu tauschen. Das Main Deck bleibt so bei {0} Karten.': 'Tap one card in the Main Deck and one in the Side Deck to swap them. The Main Deck stays at {0} cards.',
    'Fusions- und Synchromonster tauschst du mit dem Extra Deck.': 'Swap Fusion and Synchro Monsters with the Extra Deck.', 'Side Deck leer.': 'Side Deck empty.', 'Bestätigen und spielen': 'Confirm and play', 'Ausgangsdeck': 'Original deck',
    'Du hast das letzte Spiel verloren: Wähle, wer beginnt': 'You lost the last game: choose who goes first', 'Ich beginne': 'I go first', 'Der Bot beginnt': 'The bot goes first',
    'Kette: {0}': 'Chain: {0}', ' — Fenster bei jeder Aktion': ' — prompt on every action', ' — nur wichtige Fenster': ' — important prompts only', ' — keine Fenster': ' — no prompts',
    'Animationstempo ×{0}': 'Animation speed ×{0}', '⏸ Bot pausiert': '⏸ Bot paused', '▶ Fortgesetzt': '▶ Resumed', 'Duellmenü': 'Duel menu', 'Neues Duell / Decks wechseln': 'New duel / change decks',
    '🏳 Aufgeben': '🏳 Surrender', 'Credits und Lizenzen': 'Credits and licenses', 'Zurück zum Duell': 'Back to the duel', 'Neues Duell beginnen?': 'Start a new duel?', 'Ja, neues Duell': 'Yes, new duel',
    'Wirklich aufgeben?': 'Really surrender?', 'Ja, aufgeben': 'Yes, surrender', 'Du hast aufgegeben.': 'You surrendered.', 'Das laufende Spiel endet damit.': 'This ends the current game.',
    'Das laufende Duell endet damit.': 'This ends the current duel.', 'Weiterspielen': 'Keep playing', 'Sprache': 'Language', 'Sprache wechseln?': 'Change language?', 'Ja, wechseln': 'Yes, change'
  };

  var lang = 'de';
  if (typeof document !== 'undefined') {
    try { if (root.localStorage.getItem(KEY) === 'en') lang = 'en'; } catch (e) { /* Speicher gesperrt: Deutsch */ }
  }
  var api = {
    lang: lang, EN: EN,
    t: function (key) {
      var args = arguments, text = api.lang === 'en' && Object.prototype.hasOwnProperty.call(EN, key) ? EN[key] : key;
      return text.replace(/\{(\d)\}/g, function (_, i) { return args[+i + 1]; });
    },
    // Zahl in der Schreibweise der Sprache, digits = feste Nachkommastellen
    num: function (n, digits) {
      return n.toLocaleString(api.lang === 'en' ? 'en-US' : 'de-DE', digits == null ? {} : { minimumFractionDigits: digits, maximumFractionDigits: digits });
    },
    set: function (next) {
      if (next === api.lang) return;
      try { root.localStorage.setItem(KEY, next); } catch (e) { return; }
      root.location.reload(); // Bilder, Kartentexte und Oberfläche kommen dann in der neuen Sprache
    },
    // Feste Texte im HTML umstellen und Schalter mit data-lang verbinden
    apply: function () {
      if (api.lang === 'en') {
        document.documentElement.lang = 'en';
        document.querySelectorAll('[data-en]').forEach(function (el) { el.innerHTML = el.getAttribute('data-en'); });
        ['placeholder', 'title', 'aria-label'].forEach(function (name) {
          document.querySelectorAll('[data-en-' + name + ']').forEach(function (el) { el.setAttribute(name, el.getAttribute('data-en-' + name)); });
        });
      }
      document.querySelectorAll('[data-lang]').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.getAttribute('data-lang') === api.lang));
      });
    },
    // Bild einer Karte: Karten der fertigen Decks sind eingebettet, alle übrigen einzelne Dateien
    cardImage: function (id, base) {
      return (root.EDISON_IMAGES && root.EDISON_IMAGES[String(id)]) || base + 'karten/' + api.lang + '/' + id + '.webp';
    },
    // Kartenbilder der Sprache laden, solange die Seite noch aufgebaut wird
    images: function (base) {
      [1, 2, 3].forEach(function (i) {
        document.write('<script src="' + base + (api.lang === 'en' ? 'en/' : '') + 'images-' + i + '.js"><\/script>');
      });
    }
  };
  root.EdisonSprache = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
