# Daten und Quellen

Katalogdaten vom 2026-12-13, deutsche Texte und Edison-Fassungen vom 2026-12-21 und 2026-12-22.
Alle Dateien der Tabelle liegen in `src/data/catalog/`. Die ursprünglichen Skripte für Katalog,
Presets und Bilder (`build_presets.py`, `validate.py` u. a.) gehören nicht zu diesem Repository.

## Dateien

| Datei | Inhalt |
|---|---|
| `cards.json` | Katalog Edison-legaler Karten: **3.674** Karten. Felder: `id` (Passcode), `name`, `type`, `frameType`, `attribute`, `race`, `level`, `atk`, `def`, `desc`, `archetype` (null, wo nicht zutreffend, z. B. Zauber/Fallen). ~1,3 MB. |
| `cards-de.json` | Deutsche Namen und Texte: `{passcode: [Name, Text]}`, 3.766 Karten (Katalog + Simulator). Erzeugt mit `tools/build-cards-de.py` aus der YGOPRODeck API v7 (`cardinfo.php?language=de`, Abruf 2026-12-21); Tippfehler der Quelle berichtigt `tools/korrekturen-de.json`. Der Text steht auch im deutschen Kartenbild: nach einer Korrektur das Bild erneuern, siehe Anfang von `tools/bilder-deutsch.mjs`. ~1 MB. |
| `begriffe-de.json` | Eigene Übersetzung: `archetypen` (140) und `effekte` (973 kurze Abfragen des Simulators), je `{Englisch: Deutsch}`. `tests/begriffe-de.test.mjs` meldet fehlende Einträge. |
| `edison-errata.json` | Von Hand gepflegt: Karten mit anderer Wirkung im Edison-Format, `{passcode: {name, note, de?, en?, simToday?, src}}`. `note` = Unterschied zu heute, `simToday` = der Simulator spielt noch die heutige Fassung (derzeit keine), `src` = Quelle. |
| `banlist.json` | Liste März 2010: **43 Forbidden / 70 Limited / 19 Semi-Limited**, `{id, name}`. |
| `presets.json` | **18 legale Presets**, jeweils `{name, source, main, extra, side}` mit Passcode-Arrays. Main 40–42, Extra 15, Side 15. |
| `../images/images-1.js` bis `images-3.js` | Bilder der verschiedenen Preset-Karten, WebP als Base64, Breite 360px. Name, Kartenart und Text auf Deutsch, siehe „Bilder“. |

Presets: Quickdraw Vayu, Blackwing, Gladiator Beast, Hero Frog, Lightsworn,
Vayu Turbo, Frog OTK, Twilight, Diva Hero, Tele-DAD (Edison-legale Version),
Macro Monarch, Frog Monarch, Quickdraw Plants (Dandywarrior), Machina,
X-Saber, Zombie, Gravekeeper's, Disaster Dragon.

## Quellen

- Karten/Sets/Bilder: **YGOPRODeck API v7** (`cardinfo.php?misc=yes`,
  `cardsets.php`), **einmal** heruntergeladen und in `.cache/` abgelegt
  (API-Limit: 20 Anfragen/s; hier insgesamt 2 Anfragen). Bilder nacheinander
  heruntergeladen (~4/s) und **lokal gehostet**, kein Hotlinking, wie es die
  YGOPRODeck-Richtlinie verlangt.
- Referenz für Pool/Banlist: YGO Lab, https://ygolab.net/play/edison-format
  (Pool 3.671, Liste März 2010 43/70/19; Banlist von dort übernommen).
- Ausnahme Duel Terminal/Hidden Arsenal: edisonformat.com,
  "Why aren't they legal? Duel Terminal 1"
  (https://www.edisonformat.com/home/why-arent-they-legal-duel-terminal-1).
- „Illegal“-Karten: Yugipedia, "Illegal" (https://yugipedia.com/wiki/Illegal).
- Stichtag des Pools (bis Duelist Pack: Kaiba, letztes Main Set Absolute
  Powerforce, The Shining Darkness ausgeschlossen): TCGplayer / edisonformat,
  passend zum SJC Edison am 24./25. April 2010.

## Filtermethode des Katalogs (cards.json)

Eine Karte ist im Pool, wenn sie **mindestens einen TCG-Druck in einem Set mit Datum
≤ 2010-04-24** hat (SJC Edison; Duelist Pack: Kaiba ist in der API auf 2010-04-16
datiert), mit diesen Ausnahmen:

1. **Duel-Terminal-Drucke zählen nicht.** Die neuen Karten aus Duel Terminal 1
   (29.01.2010) waren auf Turnieren erst legal, wenn sie in Hidden Arsenal
   oder einem anderen Produkt erschienen (damalige Konami-Regelung). Also:
   Hidden Arsenal 1 (05.11.2009) **zählt** (Brionac, Catastor, Mist Wurm…
   legal); die 28 neuen Karten nur aus DT01 bleiben draußen (Genex, Worm, Mist
   Valley Watcher/Windmaster, X-Saber Wayne/Pashuul/Palomuro, Flamvell
   Poun/Fiend/Archer, Ally of Justice Light Gazer/Thousand Arms/Unknown
   Crusher, Ally Salvo, Hydro Genex, Reese, Royal Knight, Numbing Grub,
   Mist Condor…); Hidden Arsenal 2 (15.07.2010) liegt nach dem Stichtag und ist draußen.
2. **Spielmarken ausgeschlossen** (Sheep Token, Ceremonial Token): keine Deckkarten.
3. **8 „Illegal“-Preiskarten ausgeschlossen** ("This card cannot be used in a
   Duel" / "Not usable in Official Duels"): Chimaera the Master of Beasts,
   Emperor of Lightning, Get Your Game On!, King of Destruction - Xexex,
   Meteo the Matchless, Queen of Fate - Eternia, Testament of the Arcane
   Lords, Ulevo. Victory Dragon ist dagegen im Pool (Forbidden, aber als Karte
   legal), ebenso Obelisk the Tormentor (Shonen-Jump-Promo, Januar 2010).
4. Platzhalter `???` der API ausgeschlossen (kein Set).

Der Filter nutzt die **Set-Daten** (`cardsets.php` + `card_sets` jeder
Karte), nicht `misc_info.tcg_date`: Letzteres fehlt oder ist falsch bei
Karten, die vor dem Stichtag als Promo gedruckt wurden — Change of Heart (fehlt),
Thunder King Rai-Oh, Exodius the Ultimate Forbidden Lord, Darkness
Neosphere, Genesis Dragon, Orichalcos Shunoros (tcg_date = späterer
Nachdruck). Nur mit tcg_date gingen echte Edison-Karten verloren
(Rai-Oh!), und die 28 illegalen DT01-Karten kämen hinein.

### Vergleich mit der Referenz 3.671

- Nicht-DT-Druck ≤ 24.04.2010, ohne Spielmarken: **3.682**
- Abzüglich 8 Illegal: **3.674** ← Endstand
- Referenz YGO Lab: **3.671** → Abweichung **+3**, durch die konsultierten
  öffentlichen Quellen nicht erklärt (deren Zahl meint „Karten in ihrem
  Deck Builder“ und könnte Karten ohne Skript/zeitgenössischen Text in ihrer DB ausschließen).
  Die Zahl wurde nicht durch willkürliches Streichen erzwungen: 3.674 ist mit
  der obigen Methode belegbar. Für eine exakte
  Übereinstimmung mit dem Pool von YGO Lab/EDOPro bräuchte es deren Whitelist.

Zusammensetzung: 1.640 Effect, 408 Normal, 783 Spell, 638 Trap, 123 Fusion,
56 Synchro, 26 Ritual (frameType).

Beim Bau der Presets geprüfte Legalität (häufige Fehler vermieden):
Ronintoadin, XX-Saber Boggart Knight, X-Saber Pashuul/Palomuro, XX-Saber
Fulhelmknight, Gravekeeper's Recruiter und Elemental HERO Great Tornado
sind **nicht** Edison (The Shining Darkness oder später / DT01).

## Banlist

TCG März 2010, gültig ab 01.03.2010. Namen von YGO Lab übernommen,
Passcodes über den Katalog aufgelöst, exakt 43/70/19, alle in
`cards.json` vorhanden (geprüft durch `validate.py`). Hinweis: Monster Reborn ist
auf dieser Liste Forbidden; Blackwing - Kalut the Moon Shadow ist unlimitiert;
Black Whirlwind ist Semi-Limited.

## Presets: Herkunft und Grenzen

Die Listen sind **keine** 1:1-Abschriften einer einzelnen öffentlichen Liste:
Vollständige 40/15/15-Listen von
TopDeck.gg/ygolab/edisonformat waren nicht für alle Archetypen auffindbar, daher ist jedes
Preset **aus dem bekannten Core** des Edison-Archetyps rekonstruiert (angegeben im Feld
`source` des jeweiligen Presets). Quickdraw Plants folgt dem Dandywarrior-Core,
der das SJC Edison 2010 gewann (Jeff Jones); Tele-DAD ist an die Liste vom
März 2010 angepasst (Emergency Teleport/Destiny Draw/Allure Limited, Malicious
Semi, Dark Armed Dragon Limited), nicht an die Liste von 2008. X-Saber ist legal, aber
abgeschwächt (kein Boggart Knight/Pashuul/Fulhelmknight).

Automatische Prüfung (`build_presets.py` + `validate.py`, alle bestanden):
jeder Passcode ist im Katalog; Main 40–60, Extra/Side ≤15; Extra nur
Fusion/Synchro; Kopien insgesamt Main+Extra+Side ≤ Banlist-Limits (Forbidden 0).

## Bilder

**212 Bilder** (alle verschiedenen Preset-Karten, 0 Fehlschläge),
eingebettet in `src/data/images/`, Breite 360px.

Die übrigen 3.462 Karten des Katalogs und 62 Spielmarken liegen einzeln in `src/data/images/karten/de/` und `…/en/`
(`<Passcode>.webp`, 360px) und werden erst geladen, wenn die Karte zu sehen ist. Offline erscheint
statt eines noch nie geladenen Bildes der Text, bei Spielmarken ein Symbol. Nur das Symbol haben die
Feuerball- und die Speedroid-Spielmarke, weil YGOPRODeck für sie kein Bild führt (`NO_IMAGE` in
`src/simulator/app.js`). Grundlage sind die englischen Bilder von YGOPRODeck, auf 360px
verkleinert. `tools/bilder-deutsch.mjs` setzt Name, Kartenart und Text auf Deutsch ein, bei Karten
mit Edison-Fassung den Text von 2010. Es sind also keine offiziellen deutschen Drucke.
Unverändert bleiben Artwork, die kleinen Symbole für Eigenschaft und Kartenart, ATK/DEF und die
Copyright-Zeile. Die englischen Bilder liegen in `src/data/images/en/` und erscheinen, wenn die App
auf Englisch steht. Es sind die Originale; nur bei den 47 Karten mit Edison-Text (19 davon in Presets) ist das Textfeld
neu gesetzt (`tools/bilder-deutsch.mjs`, Seite mit `#en` öffnen). Das Werkzeug braucht immer die englischen Originale als Ausgangspunkt.

## Bekannte Einschränkungen

- **Edison-Fassungen nur, wo ein Unterschied belegt ist.** `cards.json` und
  `cards-de.json` enthalten die Texte von YGOPRODeck, die deutschen mit
  berichtigten Tippfehlern (`tools/korrekturen-de.json`). Für 66 Karten, die 2010
  anders wirkten, legt `edison-errata.json` eigene Texte und/oder einen Hinweis
  darüber. Es sind eigene Formulierungen der damaligen Wirkung, nicht der
  gedruckte Wortlaut. Ohne Eintrag gilt der heutige Text: Das heißt „kein
  Unterschied gefunden“, nicht „garantiert identisch“.
- Bei 11 verbotenen Karten (z. B. Dark Strike Fighter, Sinister Serpent, Crush Card
  Virus) stammt die Wirkung aus den `pre-errata`-Skripten von Project Ignis. Gegengeprüft
  mit dem gedruckten TCG-Text, Chaos Emperor Dragon mit den mikaRulings, sechs davon
  zusätzlich mit Konamis Liste „Errata Cards“. Für die übrigen verbotenen Karten
  wurde keine abweichende Fassung gefunden.
- `src` nennt je Eintrag die Ursprünge der Belege, nicht die Webseiten. edisonrul.ing zählt
  nicht mit, weil es nur sammelt; mikaRulings zählt nicht, wo es das historische Ruling
  wörtlich übernimmt. 63 der 66 Einträge haben mindestens zwei Ursprünge.
- Nur einen Ursprung, nämlich das damalige offizielle Ruling, haben Arcana Knight Joker,
  Cyber Esper und Mist Archfiend. Format Library führt dieselben Rulings wörtlich;
  das bestätigt die Abschrift, ist aber kein zweiter Ursprung. Für Tethys gibt es dort ein eigenes
  Edison-Ruling.
- Diese Rulings und das zu Return Zombie wurden im Original nachgelesen (web.archive.org):
  - Arcana Knight Joker: Konami, „Ancient Prophecy Sneak Peek – Card Rulings“, Version 1.0 vom
    11.08.2009, Seite 19 (`yugioh-card.com/en/gameplay/rulings/ANPR_sneak_ruling.pdf`).
  - Cyber Esper, Mist Archfiend, Return Zombie: Card FAQ von Upper Deck, Archivstand Februar 2009
    (`entertainment.upperdeck.com/yugioh/en/gameplay/faqs/cardfaqs/`). Konami hat die Rulings von
    Upper Deck später für inoffiziell erklärt.
- Return Zombie: Das japanische Karten-Wiki (yugioh-wiki.net) schreibt unabhängig davon, dass die Zahl
  der Aktivierungen pro Spielzug nicht begrenzt ist und die Karte in derselben Standby Phase erneut
  aktiviert werden kann, wenn sie wieder im Friedhof liegt. Das ist eine Fan-Quelle und jünger als 2010.
- Widerspruch aus Japan: Nach der heutigen japanischen Konami-Datenbank sind Arcana Knight Joker und
  Cyber Esper im Damage Step nicht aktivierbar. Edison ist ein Format der TCG, deshalb gilt hier das
  damalige TCG-Ruling.
- Honest und Kalut haben keinen Eintrag, weil ihr Text gleich blieb: Dass sie auch während der
  Schadensberechnung gehen, steht bei Format Library und edisonformat.com.
- Freed: Dass das Ziel auch bei verdecktem Freed zerstört wird, sagt nur das historische Ruling.
- Darkness Approaches: Die Sammlung yugioh-card-errata nennt „face-down Defense Position“; historischer
  Kartentext, mikaRulings und Pre-Errata-Skript sagen übereinstimmend, dass die Position bleibt.
- Zurückgenommen, weil sie nur in mikaRulings standen und den historischen Rulings
  widersprachen: Heraklinos annulliert auch nach Verlassen des Feldes; Necrovalley
  annulliert Question, Penguin Knight und Agido.
- ATK/DEF/Level/Attribute/Race sind die aktuellen Werte (stabil für diese
  Karten, abgesehen von seltenen Werte-Errata).
- Selbst übersetzt, weil YGOPRODeck keine deutsche Fassung hat: 61 Spielmarken (Name und
  Text) sowie die Texte von Shiba-Warrior Taro, Spell Reactor RE, Summon Reactor SK und
  Trap Reactor Y FI (`tools/eigene-uebersetzungen-de.json`). Die deutschen Namen der drei
  Reaktoren stammen aus Konamis Kartendatenbank und Yugipedia (über Suchergebnisse gelesen).
  „Shiba-Krieger Taro“ ist eine eigene Übersetzung, eine deutsche Ausgabe wurde nicht gefunden.
- Archetypen sind Gruppen von YGOPRODeck, keine offiziellen Bezeichnungen; ihre deutschen Namen
  sind aus den deutschen Kartennamen abgeleitet.
- Poolabweichung +3 gegenüber YGO Lab: siehe oben.
- Presets aus dem Core rekonstruiert, keine abgeschriebenen Turnierlisten: gut zum
  Ausprobieren/für den Bot; durch echte Listen zu ersetzen, falls sich welche beschaffen lassen.

## Quellen der Edison-Fassungen (Abruf 2026-12-21 und 2026-12-22)

- <https://www.edisonformat.com> – Errata, Regelunterschiede, Einzelrulings
- <https://edisonrul.ing> bzw. <https://github.com/vivaria/edisonrul.ing> – Kartentexte und
  Rulings (enthält auch die Rulings von edisonformat.net)
- <https://github.com/ProjectIgnis/CardScripts> (`pre-errata/`) – Skripte mit der alten Wirkung
- <https://github.com/MikaMikaDE/mikaRulings> – 2.107 Edison-Rulings je Karte
- <https://github.com/SantiagoRivera92/yugioh-card-errata> – letzter gedruckter TCG-Text vor
  Edison (2.368 Karten aus unserem Katalog verglichen)
- <https://github.com/GregorioCavulla/YGO_ProxyForge> – Edison-Texte für 90 Karten
- <https://timewizzardrulings.vercel.app> – Regelunterschiede, auch Damage Step und Endlosschleifen
- <https://www.edisonformat.com/battle-phase.html> – Ablauf des Damage Step von 2010
- <https://formatlibrary.com> – Einzelrulings (Tethys, Honest, Kalut, Psychic Commander)
- <https://www.yugioh-card.com/eu/play/errata-cards-2/> – Konamis Alt/Neu-Liste
- <https://ygorganization.com/itsnotjustdsf/> und Teil 2 – Geschichte der Errata

Aus den neuen Quellen wurden nur Fakten übernommen, keine Texte.

edisonformat.net und Yugipedia sperren automatische KI-Abrufe und wurden nicht direkt ausgewertet.
