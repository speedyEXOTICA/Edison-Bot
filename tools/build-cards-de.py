#!/usr/bin/env python3
"""Erzeugt data/cards-de.json: deutsche Kartennamen und -texte.

Quelle: YGOPRODeck API v7, einmalig heruntergeladen von
  https://db.ygoprodeck.com/api/v7/cardinfo.php?language=de
Ausgabe: {passcode: [Name, Text]} für Katalog (data/cards.json) und
Simulator (src/data/engine/cards.json). Karten ohne deutsche Fassung bei YGOPRODeck
kommen aus eigene-uebersetzungen-de.json (Spielmarken und 4 Karten).
Tippfehler der Quelle berichtigt korrekturen-de.json: {passcode: [[falsch, richtig], …]}.

Aufruf: python3 tools/build-cards-de.py PFAD/ZUR/cardinfo-de.json
"""
import json
import os
import sys

REPO = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def main():
    german = {}
    for card in load(sys.argv[1])["data"]:
        german[card["id"]] = card
        for image in card.get("card_images", []):  # alternative Passcodes
            german.setdefault(image["id"], card)
    catalog = {c["id"]: c["name"] for c in load(os.path.join(REPO, "src", "data", "catalog", "cards.json"))}
    simulator = {int(k): v["name"] for k, v in load(os.path.join(REPO, "src", "data", "engine", "cards.json")).items()}
    wanted = {**simulator, **catalog}
    out = {str(i): [german[i]["name"].strip(), german[i]["desc"].replace("\r\n", "\n").strip()]
           for i in sorted(wanted) if i in german}
    for i, pairs in load(os.path.join(REPO, "tools", "korrekturen-de.json")).items():
        for wrong, right in pairs:
            if i in out and any(wrong in part for part in out[i]):  # Name oder Text
                out[i] = [part.replace(wrong, right) for part in out[i]]
            else:  # Quelle hat den Text geändert: Eintrag prüfen und ggf. löschen
                print(f"Korrektur passt nicht mehr: {i} {wrong!r}")
    own = load(os.path.join(REPO, "tools", "eigene-uebersetzungen-de.json"))
    out = dict(sorted({**out, **own}.items(), key=lambda x: int(x[0])))
    path = os.path.join(REPO, "src", "data", "catalog", "cards-de.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    missing = sorted(name for i, name in catalog.items() if str(i) not in out)
    print(f"cards-de.json: {len(out)} Karten, {os.path.getsize(path)} Byte; im Katalog ohne deutsche Fassung: {missing}")


if __name__ == "__main__":
    main()
