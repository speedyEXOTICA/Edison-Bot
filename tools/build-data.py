#!/usr/bin/env python3
"""Erzeugt src/data/engine/*.json für die Edison-Engine (ocgcore-wasm).

Quellen (lokal geklonte Upstreams, nicht im Repo versioniert):
  - BabelCDB      /tmp/babel/cards.cdb      (datas + texts)
  - CardScripts   /tmp/cardscripts          (Root-Utilities + official/c<code>.lua)
Eingabe im Repo:
  - src/data/catalog/cards.json    vollständiger Edison-Katalog (3.674 Karten)
  - src/data/catalog/presets.json  18 Preset-Decks
Ausgabe in src/data/engine/:
  - cards-N.json    Map Passcode -> Kartendaten (Katalog + Spielmarken/referenzierte Karten)
  - scripts-N.json  Map Dateiname -> Lua-Quelltext (Utilities + Kartenskripte)
  - decks.json      18 Presets {slug: {name, main[], extra[], side[]}}
  - manifest.json   Liste der Chunks + Zählwerte (für den UI-Loader)
  - banlist-2010-03.json wird NICHT neu geschrieben, nur geprüft (43/70/19).

cards/scripts sind in Chunks <= ~2,5 MB aufgeteilt (stückweiser GitHub-Push,
schrittweises Laden). Zusammensetzen in JS:
    const cards = Object.assign({}, ...await Promise.all(
      manifest.cards.map(f => fetch(f).then(r => r.json()))));
    const scripts = Object.assign({}, ...await Promise.all(
      manifest.scripts.map(f => fetch(f).then(r => r.json()))));

Aufruf: python3 tools/build-data.py [--cdb PATH] [--scripts DIR]
     [--repo DIR] [--out DIR] [--max-chunk BYTES]
"""
import argparse
import collections
import json
import os
import re
import sqlite3
import sys
import unicodedata

# Passcode im Katalog src/data/catalog/cards.json, der in BabelCDB nicht existiert:
# Barrel Dragon ist 81480461 im Katalog, aber 81480460 in CDB und CardScripts.
# Karte 81480461 wird als Klon mit alias=81480460 erzeugt (+ Skriptkopie),
# damit ein aus dem Katalog gebautes eigenes Deck spielbar bleibt.
CATALOG_CODE_FIXES = {81480461: 81480460}

# Karten ohne eigenes official-Skript, aber mit gleichwertigem Upstream-Skript:
# Red-Eyes Darkness Metal Dragon (88264978) hat nur das Pre-Errata-Skript
# c88264988.lua, das auch dem korrekten Text für Edison (2010) entspricht.
SCRIPT_FALLBACKS = {88264978: 88264988}

TYPE_TOKEN = 0x4000


def slugify(name):
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    ap = argparse.ArgumentParser()
    ap.add_argument("--cdb", default="/tmp/babel/cards.cdb")
    ap.add_argument("--scripts", default="/tmp/cardscripts")
    ap.add_argument("--repo", default=os.path.normpath(os.path.join(here, "..")))
    ap.add_argument("--out", default=os.path.normpath(os.path.join(here, "..", "src", "data", "engine")))
    ap.add_argument("--max-chunk", type=int, default=2_500_000)
    args = ap.parse_args()

    catalog = json.load(open(os.path.join(args.repo, "src", "data", "catalog", "cards.json"), encoding="utf-8"))
    presets = json.load(open(os.path.join(args.repo, "src", "data", "catalog", "presets.json"), encoding="utf-8"))
    banlist_path = os.path.join(args.out, "banlist-2010-03.json")
    banlist = json.load(open(banlist_path, encoding="utf-8"))
    counts = collections.Counter(banlist.values())
    assert (counts[0], counts[1], counts[2]) == (43, 70, 19), counts
    print(f"banlist-2010-03.json: 43/70/19 OK ({len(banlist)} Karten, unverändert)")

    con = sqlite3.connect(args.cdb)
    str_cols = ",".join(f"texts.str{i}" for i in range(1, 17))

    def lookup(code):
        """Kartendaten aus der CDB; None, wenn der Passcode nicht existiert."""
        src = CATALOG_CODE_FIXES.get(code, code)
        row = con.execute(
            "SELECT datas.id,datas.alias,datas.setcode,datas.type,datas.atk,datas.def,"
            f"datas.level,datas.race,datas.attribute,texts.name,texts.desc,{str_cols} "
            "FROM datas JOIN texts ON texts.id=datas.id WHERE datas.id=?",
            (src,)).fetchone()
        if row is None:
            return None
        # CDB-Setcode: bis zu 4 Setcodes à 16 Bit, gepackt in ein int64
        setcodes, sc = [], row[2]
        for _ in range(4):
            if sc & 0xFFFF:
                setcodes.append(sc & 0xFFFF)
            sc >>= 16
        # positionsabhängige strings (Stringid(code,i) -> strings[i]): nur leere am
        # Ende entfernen, innere behalten, damit nichts verrutscht.
        strings = list(row[11:])
        while strings and not strings[-1]:
            strings.pop()
        return {
            "code": code,
            "alias": src if src != code else row[1],
            "setcodes": setcodes,
            "type": row[3],
            "attack": row[4],
            "defense": row[5],
            "level": row[6] & 0xFF,
            "lscale": (row[6] >> 24) & 0xFF,
            "rscale": (row[6] >> 16) & 0xFF,
            "race": row[7],
            "attribute": row[8],
            "link_marker": 0,
            "name": row[9],
            "desc": row[10],
            "strings": strings,
        }

    token_consts = {}
    for name in ("constant.lua", "utility.lua", "card_counter_constants.lua"):
        with open(os.path.join(args.scripts, name), encoding="utf-8") as f:
            token_consts.update({m[1]: int(m[2]) for m in re.finditer(r"^\s*(TOKEN_\w+)\s*=\s*(\d+)", f.read(), re.M)})

    def in_cdb(code):
        return con.execute("SELECT 1 FROM datas WHERE id=?", (code,)).fetchone() is not None

    def script_path(code):
        """Lua-Skript einer Karte: eigenes, sonst Alias, sonst bekannter Fallback."""
        candidates = [code]
        card = lookup(code)
        if card and card["alias"]:
            candidates.append(card["alias"])
        if code in SCRIPT_FALLBACKS:
            candidates.append(SCRIPT_FALLBACKS[code])
        for cand in candidates:
            p = os.path.join(args.scripts, "official", f"c{cand}.lua")
            if os.path.exists(p):
                return p, cand
        return None, None

    # --- Hülle: Katalog + Spielmarken/referenzierte Karten aus Skripten + Alias-Ziele ---
    catalog_codes = [c["id"] for c in catalog]
    assert len(catalog_codes) == len(set(catalog_codes)), "doppelte Passcodes im Katalog"
    included = set(catalog_codes)
    reasons = {}  # code -> (Grund, referenzierende Karte)
    frontier = set(catalog_codes)
    while frontier:
        new = set()
        for code in sorted(frontier):
            card = lookup(code)
            cand = {}
            if card and card["alias"]:
                cand[card["alias"]] = "alias"
            path, _ = script_path(code)
            if path:
                txt = open(path, encoding="utf-8", errors="replace").read()
                txt = re.sub(r"--\[\[.*?\]\]", "", txt, flags=re.S)
                txt = re.sub(r"--[^\n]*", "", txt)
                txt = re.sub(r'"[^"\n]*"', '""', txt)
                # literale Codes (listed_names, Materialien, Spielmarken, ...)
                for m in re.finditer(r"\b(\d{6,8})\b", txt):
                    cand.setdefault(int(m.group(1)), "referenziert")
                # Duel.CreateToken(tp, id+N)
                for m in re.finditer(r"CreateToken\s*\([^,]+,\s*id\s*\+\s*(\d+)", txt):
                    cand[code + int(m.group(1))] = "Spielmarke"
                # Duel.CreateToken(tp, id+i) in einer Schleife (z. B. Dandylion: 2 Spielmarken)
                if re.search(r"CreateToken\s*\([^,]+,\s*id\s*\+\s*[A-Za-z_]\w*", txt):
                    for n in range(1, 5):  # Scapegoat beschwört vier verschiedene
                        cand.setdefault(code + n, "Spielmarke")
                # Spielmarken über Namen: TOKEN_ROSE (constant.lua) oder local TOKEN_X=id+1
                if "CreateToken" in txt:
                    local = {m[1]: code + int(m[2]) for m in re.finditer(r"local (TOKEN_\w+)\s*=\s*id\s*\+\s*(\d+)", txt)}
                    for m in re.finditer(r"\bTOKEN_\w+", txt):
                        tok = local.get(m[0]) or token_consts.get(m[0])
                        if tok:
                            loop = re.search(m[0] + r"\s*\+\s*[a-z]", txt)
                            for n in range(4 if loop else 1):
                                cand.setdefault(tok + n, "Spielmarke")
            for ref, why in cand.items():
                if ref not in included and in_cdb(ref):
                    new.add(ref)
                    reasons.setdefault(ref, (why, code))
        included |= new
        frontier = new

    cards, missing_cdb = {}, []
    for code in sorted(included):
        card = lookup(code)
        if card is None:
            missing_cdb.append(code)
        else:
            cards[code] = card
    assert not missing_cdb, f"Passcodes ohne CDB-Daten: {missing_cdb}"

    extra = sorted(set(cards) - set(catalog_codes))
    tokens = [c for c in extra if cards[c]["type"] & TYPE_TOKEN]
    print(f"Katalog: {len(catalog_codes)} Karten; Hülle +{len(extra)} "
          f"({len(tokens)} Spielmarken, {len(extra) - len(tokens)} Alias/referenziert);  "
          f"cards gesamt: {len(cards)}")
    for code in extra:
        why, by = reasons[code]
        print(f"  + {code} {cards[code]['name']} [{why} von {by} {cards[by]['name']}]")

    # --- Skripte: Root-Utilities + official für jede enthaltene Karte ---
    scripts, missing_scripts, copied_scripts = {}, [], []
    for fn in sorted(os.listdir(args.scripts)):
        if fn.endswith(".lua"):
            scripts[fn] = open(os.path.join(args.scripts, fn), encoding="utf-8").read()
    utility_count = len(scripts)
    for code in sorted(cards):
        path, src = script_path(code)
        if path is None:
            missing_scripts.append(code)
        else:
            scripts[f"c{code}.lua"] = open(path, encoding="utf-8").read()
            if src != code:
                copied_scripts.append((code, src))
    print(f"Skripte: {len(scripts)} ({utility_count} Root-Utilities, "
          f"{len(scripts) - utility_count} Karten); kopiert von Alias/Fallback: "
          f"{[(c, cards[c]['name'], s) for c, s in copied_scripts]}")
    vanilla = [c for c in missing_scripts if not (cards[c]["type"] & 0x20)]  # no TYPE_EFFECT
    print(f"fehlende Skripte: {len(missing_scripts)} "
          f"({len(vanilla)} ohne Effekt/Spielmarken, wie erwartet, "
          f"{len(missing_scripts) - len(vanilla)} mit Effekt, zu prüfen)")
    for code in missing_scripts:
        if code not in vanilla:
            print(f"  ! ohne Skript, aber mit Effekt: {code} {cards[code]['name']} type={cards[code]['type']}")

    # --- Decks: 18 Presets, Prüfung der Edison-Legalität ---
    decks = {}
    preset_codes = set()
    for preset in presets:
        deck = {"name": preset["name"], "main": preset["main"],
                "extra": preset["extra"], "side": preset.get("side", [])}
        slug = slugify(preset["name"])
        assert slug not in decks, slug
        decks[slug] = deck
        preset_codes |= set(deck["main"]) | set(deck["extra"]) | set(deck["side"])
        assert 40 <= len(deck["main"]) <= 60 and len(deck["extra"]) <= 15 and len(deck["side"]) <= 15, preset["name"]
        for code in deck["extra"]:
            assert cards[code]["type"] & (64 | 8192), (preset["name"], cards[code]["name"], "Extra weder Fusion noch Synchro")
        for code, qty in collections.Counter(deck["main"] + deck["extra"] + deck["side"]).items():
            limit = banlist.get(str(code), 3)
            assert qty <= limit, (preset["name"], cards[code]["name"], qty, limit)
    print(f"Decks: {len(decks)} Presets, {len(preset_codes)} verschiedene Codes, alle legal laut Banlist")

    # --- Schreiben mit deterministischem Chunking (sortierte Schlüssel) ---
    os.makedirs(args.out, exist_ok=True)

    def dump_chunks(prefix, mapping):
        items = [(k, mapping[k]) for k in sorted(mapping, key=lambda k: (len(str(k)), str(k)))]
        chunks, cur, cur_size = [], {}, 2
        for key, value in items:
            entry = json.dumps({str(key): value}, ensure_ascii=False, separators=(",", ":"))
            size = len(entry.encode("utf-8")) - 2 + (1 if cur else 0)
            if cur and cur_size + size > args.max_chunk:
                chunks.append(cur)
                cur, cur_size = {}, 2
                size -= 1
            cur[str(key)] = value
            cur_size += size
        if cur:
            chunks.append(cur)
        names = []
        for i, chunk in enumerate(chunks, 1):
            name = f"{prefix}-{i}.json" if len(chunks) > 1 else f"{prefix}.json"
            with open(os.path.join(args.out, name), "w", encoding="utf-8") as f:
                json.dump(chunk, f, ensure_ascii=False, separators=(",", ":"))
            names.append(name)
            print(f"  {name}: {len(chunk)} Einträge, {os.path.getsize(os.path.join(args.out, name))} Byte")
        # veraltete Chunks/Gesamtdateien früherer Läufe entfernen
        for fn in os.listdir(args.out):
            if re.fullmatch(rf"{prefix}(-\d+)?\.json", fn) and fn not in names:
                os.remove(os.path.join(args.out, fn))
                print(f"  veraltet, entfernt: {fn}")
        return names

    card_files = dump_chunks("cards", cards)
    script_files = dump_chunks("scripts", scripts)

    with open(os.path.join(args.out, "decks.json"), "w", encoding="utf-8") as f:
        json.dump(decks, f, ensure_ascii=False, separators=(",", ":"))
    print(f"  decks.json: {len(decks)} Decks, {os.path.getsize(os.path.join(args.out, 'decks.json'))} Byte")

    manifest = {
        "cards": card_files,
        "scripts": script_files + ["scripts-edison.json"],  # siehe build-edison.py
        "decks": "decks.json",
        "banlist": "banlist-2010-03.json",
        "counts": {
            "catalog": len(catalog_codes),
            "cards": len(cards),
            "tokens_added": len(tokens),
            "referenced_added": len(extra) - len(tokens),
            "scripts": len(scripts),
            "utility_scripts": utility_count,
            "missing_scripts": len(missing_scripts),
            "decks": len(decks),
            "preset_unique_codes": len(preset_codes),
        },
        "missing_scripts": missing_scripts,
        "copied_scripts": {str(c): s for c, s in copied_scripts},
    }
    with open(os.path.join(args.out, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=1)
    print(f"  manifest.json: {os.path.getsize(os.path.join(args.out, 'manifest.json'))} Byte")
    return 0


if __name__ == "__main__":
    sys.exit(main())
