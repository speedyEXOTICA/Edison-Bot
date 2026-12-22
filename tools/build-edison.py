#!/usr/bin/env python3
"""Erzeugt src/data/engine/scripts-edison.json: Kartenskripte mit der Wirkung von 2010.

Die Datei überlagert scripts-1..3.json (heutige Skripte von Project Ignis), die
unverändert bleiben. Drei Arten von Einträgen:
  PRE    Pre-Errata-Skripte aus ProjectIgnis/CardScripts (Ordner pre-errata/)
  PATCH  kleine Änderungen am heutigen Skript
  OWN    eigene Fassung (Necrovalley: das Pre-Errata-Skript stoppt auch Effekte
         ohne Ziel, laut Edison-Rulings werden nur zielende Effekte annulliert)
Belege je Karte: src/data/catalog/edison-errata.json und docs/daten-und-quellen.md.

Aufruf: python3 tools/build-edison.py PFAD/ZU/CardScripts/pre-errata
"""
import json
import os
import re
import sys

DATA = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "data", "engine"))

PRE = {  # Passcode: Pre-Errata-Skript
    16226786: 16226796,   # Night Assailant
    25862681: 25862691,   # Ancient Fairy Dragon
    96782886: 96782896,   # Mind Master
    95727991: 511000228,  # Catapult Turtle
    26202165: 511002631,  # Sangan
    23265594: 511002851,  # Heavy Mech Support Platform
    65622692: 511002852,  # Y-Dragon Head
    64500000: 511002853,  # Z-Metal Tank
    96300057: 511002901,  # W-Wing Catapult
    16227556: 511002982,  # Inspection
    96316857: 511002983,  # Recycle
    10248389: 511002991,  # Cyber Blader
    14878871: 511002992,  # Rescue Cat
    50321796: 511002993,  # Brionac, Dragon of the Ice Barrier
    7391448: 511002994,   # Goyo Guardian
    87910978: 511002995,  # Brain Control
    77565204: 511002997,  # Future Fusion
    47355498: 511002998,  # Necrovalley (danach OWN-Änderung)
    21502796: 511003007,  # Ryko, Lightsworn Hunter
    15894048: 511003009,  # Ultimate Tyranno
    80168720: 511003028,  # Darkness Approaches
    67159705: 511003055,  # Armored Cybern
    # verboten (Liste März 2010), nur für Text und freie Duelle
    21593977: 21593987,   # Makyura the Destructor
    32646477: 511000229,  # Dark Strike Fighter
    8131171: 511000818,   # Sinister Serpent
    82301904: 511000819,  # Chaos Emperor Dragon
    17484499: 511000820,  # Exchange of the Spirit
    57728570: 511000822,  # Crush Card Virus
    83555666: 511000824,  # Ring of Destruction
    40737112: 511001039,  # Dark Magician of Chaos
    61740673: 511002996,  # Imperial Order
    78010363: 511003012,  # Witch of the Black Forest
    56570271: 511003116,  # Destiny HERO - Disk Commander
}

FACEUP = "(c:GetBattlePosition()&POS_FACEDOWN)==0"
DAMAGE_CAL = [("SetProperty(EFFECT_FLAG_DAMAGE_STEP)", "SetProperty(EFFECT_FLAG_DAMAGE_STEP+EFFECT_FLAG_DAMAGE_CAL)"),
              ("SetHintTiming(TIMING_DAMAGE_STEP)", "SetHintTiming(TIMING_DAMAGE_STEP+TIMING_DAMAGE_CAL)"),
              ("if phase~=PHASE_DAMAGE or", "if (phase~=PHASE_DAMAGE and phase~=PHASE_DAMAGE_CAL) or")]
PATCH = {  # Passcode: [(alt, neu), ...]; jedes "alt" muss genau einmal vorkommen
    # Treeborn Frog: nicht auf einmal pro Spielzug begrenzt
    12538374: [("\te1:SetCountLimit(1)\n", "")],
    # Destiny End Dragoon: Rückkehr aus dem Friedhof ohne Limit
    76263644: [("\te3:SetCountLimit(1)\n", "")],
    # Strike Ninja: Limit gilt je Karte, nicht je Kartenname
    41006930: [("e1:SetCountLimit(1,id)", "e1:SetCountLimit(1)")],
    # Swap Frog: jeder Frosch darf den Effekt nutzen, zusätzliche Beschwörung bleibt eine
    9126351: [
        ("Duel.GetFlagEffect(tp,id)==0 and Duel.IsExistingMatchingCard(Card.IsAbleToHandAsCost",
         "Duel.IsExistingMatchingCard(Card.IsAbleToHandAsCost"),
        ("return Duel.IsPlayerCanSummon(tp) and Duel.IsPlayerCanAdditionalSummon(tp) end",
         "return Duel.IsPlayerCanSummon(tp) end"),
        ("function s.exop(e,tp,eg,ep,ev,re,r,rp)\n",
         "function s.exop(e,tp,eg,ep,ev,re,r,rp)\n\tif Duel.GetFlagEffect(tp,id)>0 then return end\n"),
    ],
    # Soul Exchange: Tribut des gewählten Monsters ist freiwillig
    68005187: [
        ("\t\te1:SetCode(EFFECT_EXTRA_RELEASE)\n", "\t\te1:SetCode(EFFECT_EXTRA_RELEASE_SUM)\n"),
        ("\t\ttc:RegisterEffect(e1)\n",
         "\t\ttc:RegisterEffect(e1)\n"
         "\t\tlocal e2=e1:Clone()\n"
         "\t\te2:SetCode(EFFECT_EXTRA_RELEASE_NONSUM)\n"
         "\t\te2:SetValue(function(e,re,r,rp) return rp==e:GetOwnerPlayer() end)\n"
         "\t\ttc:RegisterEffect(e2)\n"),
    ],
    # Fortune Lady Light: löst auch aus, wenn sie verdeckt vom Feld ging
    34471458: [("\n\t\tand c:IsPreviousPosition(POS_FACEUP)", "")],
    # Armory Arm: Schaden = ATK auf dem Feld, auch wenn das Monster den Friedhof verlässt
    29071332: [
        ("Duel.SetOperationInfo(0,CATEGORY_DAMAGE,nil,0,1-tp,bc:GetAttack())",
         "e:SetLabel(bc:GetPreviousAttackOnField())\n"
         "\tDuel.SetOperationInfo(0,CATEGORY_DAMAGE,nil,0,1-tp,e:GetLabel())"),
        ("\tlocal bc=eg:GetFirst()\n\tif bc:IsRelateToEffect(e) then\n\t\tlocal atk=bc:GetAttack()\n"
         "\t\tif atk<=0 then return end\n"
         "\t\tlocal p=Duel.GetChainInfo(0,CHAININFO_TARGET_PLAYER)\n"
         "\t\tDuel.Damage(p,atk,REASON_EFFECT)\n\tend\n",
         "\tlocal atk=e:GetLabel()\n\tif atk<=0 then return end\n"
         "\tlocal p=Duel.GetChainInfo(0,CHAININFO_TARGET_PLAYER)\n"
         "\tDuel.Damage(p,atk,REASON_EFFECT)\n"),
    ],
    # My Body as a Shield: nicht im Damage Step
    69279219: [("\te1:SetProperty(EFFECT_FLAG_DAMAGE_STEP+EFFECT_FLAG_DAMAGE_CAL)\n", "")],
    # D.D. Survivor, Cyber Phoenix, Jade Knight: beim Angriff bereits offen
    48092532: [("c:IsPreviousControler(tp)\n",
                "c:IsPreviousControler(tp)\n\t\tand (not c:IsReason(REASON_BATTLE) or " + FACEUP + ")\n")],
    3370104: [("c:IsReason(REASON_BATTLE) and c:IsPreviousPosition(POS_FACEUP)",
               "c:IsReason(REASON_BATTLE) and c:IsPreviousPosition(POS_FACEUP) and " + FACEUP)],
    44364207: [("c:IsReason(REASON_BATTLE) and c:IsPreviousPosition(POS_FACEUP)",
                "c:IsReason(REASON_BATTLE) and c:IsPreviousPosition(POS_FACEUP) and " + FACEUP)],
    # Union-Monster: höchstens 1 Union je Monster; Schutz auch vor Karteneffekten
    42940404: [("Card.IsRace,RACE_MACHINE),false)", "Card.IsRace,RACE_MACHINE),true,false)")],
    78349103: [("Card.IsRace,RACE_MACHINE),false)", "Card.IsRace,RACE_MACHINE),true,false)")],
    67159705: [("aux.AddUnionProcedure(c,s.filter,true)", "aux.AddUnionProcedure(c,s.filter,true,false)"),
               ("aux.Stringid(id,0)", "aux.Stringid(id,2)")],
    # Quickdraw Synchron: Ignition Effect, das Ablegen gehört zur Auflösung
    20932152: [
        ("\te1:SetType(EFFECT_TYPE_FIELD)\n\te1:SetCode(EFFECT_SPSUMMON_PROC)\n"
         "\te1:SetProperty(EFFECT_FLAG_UNCOPYABLE)\n\te1:SetRange(LOCATION_HAND)\n"
         "\te1:SetCondition(s.spcon)\n",
         "\te1:SetCategory(CATEGORY_TOGRAVE+CATEGORY_SPECIAL_SUMMON)\n"
         "\te1:SetType(EFFECT_TYPE_IGNITION)\n\te1:SetRange(LOCATION_HAND)\n"
         "\te1:SetTarget(s.sptg)\n"),
        ("c:IsMonster() and c:IsAbleToGraveAsCost()", "c:IsMonster() and c:IsAbleToGrave()"),
        ("function s.spcon(e,c)\n\tif c==nil then return true end\n\tlocal tp=c:GetControler()\n"
         "\treturn Duel.GetLocationCount(tp,LOCATION_MZONE)>0\n"
         "\t\tand Duel.IsExistingMatchingCard(s.spfilter,tp,LOCATION_HAND,0,1,c)\nend\n",
         "function s.sptg(e,tp,eg,ep,ev,re,r,rp,chk)\n\tlocal c=e:GetHandler()\n"
         "\tif chk==0 then return Duel.GetLocationCount(tp,LOCATION_MZONE)>0\n"
         "\t\tand c:IsCanBeSpecialSummoned(e,0,tp,false,false)\n"
         "\t\tand Duel.IsExistingMatchingCard(s.spfilter,tp,LOCATION_HAND,0,1,c) end\n"
         "\tDuel.SetOperationInfo(0,CATEGORY_TOGRAVE,nil,1,tp,LOCATION_HAND)\n"
         "\tDuel.SetOperationInfo(0,CATEGORY_SPECIAL_SUMMON,c,1,tp,LOCATION_HAND)\nend\n"),
        ("function s.spop(e,tp,eg,ep,ev,re,r,rp,c)\n",
         "function s.spop(e,tp,eg,ep,ev,re,r,rp)\n\tlocal c=e:GetHandler()\n"
         "\tif not c:IsRelateToEffect(e) or Duel.GetLocationCount(tp,LOCATION_MZONE)<=0\n"
         "\t\tor not c:IsCanBeSpecialSummoned(e,0,tp,false,false) then return end\n"),
        ("\tDuel.SendtoGrave(g,REASON_COST)\n",
         "\tif #g>0 and Duel.SendtoGrave(g,REASON_EFFECT)>0 then\n"
         "\t\tDuel.SpecialSummon(c,0,tp,tp,false,false,POS_FACEUP)\n\tend\n"),
    ],
    # Elemental HERO Prisma: Vorzeigen und Ablegen bei der Auflösung, keine Kosten
    89312388: [
        ("\te1:SetCost(s.coscost)\n",
         "\te1:SetCategory(CATEGORY_TOGRAVE)\n\te1:SetTarget(s.costarget)\n"),
        ("if not c:IsAbleToGraveAsCost() then", "if not c:IsAbleToGrave() then"),
        ("function s.coscost(e,tp,eg,ep,ev,re,r,rp,chk)\n"
         "\tif chk==0 then return Duel.IsExistingMatchingCard(s.filter1,tp,LOCATION_EXTRA,0,1,nil,tp) end\n",
         "function s.costarget(e,tp,eg,ep,ev,re,r,rp,chk)\n"
         "\tif chk==0 then return Duel.IsExistingMatchingCard(s.filter1,tp,LOCATION_EXTRA,0,1,nil,tp) end\n"
         "\tDuel.SetOperationInfo(0,CATEGORY_TOGRAVE,nil,1,tp,LOCATION_DECK)\nend\n"
         "function s.cosoperation(e,tp,eg,ep,ev,re,r,rp)\n\tlocal c=e:GetHandler()\n"
         "\tif not c:IsRelateToEffect(e) or c:IsFacedown() then return end\n"),
        ("\tDuel.ConfirmCards(1-tp,g)\n", "\tif #g==0 then return end\n\tDuel.ConfirmCards(1-tp,g)\n"),
        ("\tDuel.SendtoGrave(cg,REASON_COST)\n\te:SetLabel(cg:GetFirst():GetCode())\nend\n"
         "function s.cosoperation(e,tp,eg,ep,ev,re,r,rp)\n\tlocal c=e:GetHandler()\n"
         "\tif not c:IsRelateToEffect(e) or c:IsFacedown() then return end\n",
         "\tif #cg==0 or Duel.SendtoGrave(cg,REASON_EFFECT)==0 then return end\n"),
        ("e1:SetValue(e:GetLabel())", "e1:SetValue(cg:GetFirst():GetCode())"),
    ],
    # Beschwörung bei der Auflösung, nicht annullierbar (Edison.ProtectSummon in edison-rules.lua)
    80921533: [("\t\tDuel.SummonOrSet(tp,sc,false,se)\n", "\t\tEdison.ProtectSummon(sc)\n\t\tDuel.SummonOrSet(tp,sc,false,se)\n")],
    80604091: [("\t\tDuel.SummonOrSet(tp,tc,true,nil)\n", "\t\tEdison.ProtectSummon(tc)\n\t\tDuel.SummonOrSet(tp,tc,true,nil)\n")],
    80604092: [("\t\tDuel.SummonOrSet(tp,tc,true,nil)\n", "\t\tEdison.ProtectSummon(tc)\n\t\tDuel.SummonOrSet(tp,tc,true,nil)\n")],
    94634433: [("\t\tDuel.SynchroSummon(tp,sg:GetFirst(),nil)\n",
                "\t\tEdison.ProtectSummon(sg:GetFirst())\n\t\tDuel.SynchroSummon(tp,sg:GetFirst(),nil)\n")],
    # Kosten in wählbarer Höhe: höchstens LP - 1
    17078030: [("local lp=Duel.GetLP(tp)\n", "local lp=Duel.GetLP(tp)-1\n")],    # Wall of Revealing Light
    41925941: [("local maxc=Duel.GetLP(tp)\n", "local maxc=Duel.GetLP(tp)-1\n")],  # Bark of Dark Ruler
    67196946: [("local lp=Duel.GetLP(tp)\n", "local lp=Duel.GetLP(tp)-1\n")],    # Star Blast
    84389640: [("local lp=Duel.GetLP(tp)\n", "local lp=Duel.GetLP(tp)-1\n")],    # Attack of the Cornered Rat
    # Mark of the Rose: beide Kontrollwechsel sind aktivierte Pflichteffekte
    45247637: [
        ("				c:RegisterFlagEffect(id+1,RESET_EVENT|RESETS_STANDARD|RESET_PHASE|PHASE_STANDBY,EFFECT_FLAG_CLIENT_HINT,2,0,aux.Stringid(id,1))\n", ""),
        ("				local c=e:GetHandler()\n				c:SetFlagEffectLabel(id,1-tp)\n",
         "				local c=e:GetHandler()\n				if c:IsRelateToEffect(e) then c:SetFlagEffectLabel(id,1-tp) end\n			end)\n"
         "	c:RegisterEffect(e2)\n"
         "	local e3=e2:Clone()\n	e3:SetCode(EVENT_PHASE+PHASE_STANDBY)\n"
         "	e3:SetOperation(function(e,tp)\n				local c=e:GetHandler()\n"
         "				if c:IsRelateToEffect(e) then c:SetFlagEffectLabel(id,tp) end\n			end)\n"
         "	c:RegisterEffect(e3)\n"
         "end\n--CUT\n"),
    ],
    # Black Garden: Spielmarke auch, wenn die ATK nicht halbiert werden kann (verdeckt, immun);
    # beschworen vom Spieler, der Black Garden kontrolliert
    71645242: [
        ("return c:IsLocation(LOCATION_MZONE) and c:IsFaceup() and c:IsRelateToEffect(e) and not c:IsImmuneToEffect(e)",
         "return c:IsLocation(LOCATION_MZONE) and c:IsRelateToEffect(e)"),
        ("\tlocal change=false\n\tfor tc in g:Iter() do\n\t\tlocal preatk=tc:GetAttack()\n",
         "\tfor tc in g:Filter(function(c) return c:IsFaceup() and not c:IsImmuneToEffect(e) end,nil):Iter() do\n"),
        ("\t\tif not tc:IsImmuneToEffect(e1) and math.ceil(preatk/2)==tc:GetAttack() then\n\t\t\tchange=true\n\t\tend\n", ""),
        ("\tif not change then return end\n", ""),
        ("Duel.SpecialSummonStep(token,SUMMONED_BY_BLACK_GARDEN,1-tp,tp,", "Duel.SpecialSummonStep(token,SUMMONED_BY_BLACK_GARDEN,tp,tp,"),
        ("Duel.IsPlayerCanSpecialSummonMonster(1-tp,TOKEN_ROSE,", "Duel.IsPlayerCanSpecialSummonMonster(tp,TOKEN_ROSE,"),
    ],
    # Totem Dragon, Phoenixian Cluster Amaryllis, Return Zombie: nach Annullierung bzw. erneutem
    # Ablegen in derselben Phase wieder aktivierbar (Edison-Rulings)
    564541: [("\te2:SetCountLimit(1)\n", "")],
    23558733: [("\te4:SetCountLimit(1)\n", "")],
    3072077: [("\te1:SetCountLimit(1)\n", "")],
    # Poison Draw Frog: nicht, wenn verdeckt angegriffen und durch Kampf zerstört
    56840658: [("c:IsPreviousLocation(LOCATION_ONFIELD) and c:IsPreviousPosition(POS_FACEUP)",
                "c:IsPreviousLocation(LOCATION_ONFIELD) and c:IsPreviousPosition(POS_FACEUP)\n"
                "\t\tand (not c:IsReason(REASON_BATTLE) or " + FACEUP + ")")],
    # Effekte, die 2010 auch ohne die offene Karte auf dem Spielfeld aufgelöst wurden
    28601770: [("c:IsRelateToEffect(e) and c:IsFaceup() and", "c:IsRelateToEffect(e) and")],    # Mist Archfiend
    # Freed: Ziel wird auch zerstört, wenn er verdeckt wurde oder das Feld verlassen hat
    16556849: [("\tif c:IsRelateToEffect(e) and c:IsFaceup() and tc and",
                "\tlocal atk=c:IsRelateToEffect(e) and c:IsFaceup() and c:GetAttack() or 1700\n\tif tc and"),
               ("tc:GetAttack()>c:GetAttack()", "tc:GetAttack()>atk")],
    # Reptilianne Naga: löst auch aus, wenn sie im Damage Step das Spielfeld verlassen hat
    79491903: [
        ("\te2:SetRange(LOCATION_MZONE)\n",
         "\te2:SetRange(LOCATION_MZONE|LOCATION_GRAVE|LOCATION_REMOVED)\n\te2:SetCondition(s.atkcon)\n"),
        ("\tc:RegisterEffect(e2)\n",
         "\tc:RegisterEffect(e2)\n\tlocal e4=Effect.CreateEffect(c)\n"
         "\te4:SetType(EFFECT_TYPE_SINGLE+EFFECT_TYPE_CONTINUOUS)\n"
         "\te4:SetProperty(EFFECT_FLAG_CANNOT_DISABLE)\n\te4:SetCode(EVENT_LEAVE_FIELD)\n"
         "\te4:SetOperation(s.leaveop)\n\tc:RegisterEffect(e4)\n"),
        ("function s.filter(c,bc)\n",
         "function s.leaveop(e,tp,eg,ep,ev,re,r,rp)\n"
         "\tif Duel.IsPhase(PHASE_DAMAGE) or Duel.IsPhase(PHASE_DAMAGE_CAL) then\n"
         "\t\te:GetHandler():RegisterFlagEffect(id,RESET_PHASE|PHASE_END,0,1)\n\tend\nend\n"
         "function s.atkcon(e,tp,eg,ep,ev,re,r,rp)\n"
         "\treturn e:GetHandler():IsOnField() or e:GetHandler():HasFlagEffect(id)\nend\n"
         "function s.filter(c,bc)\n"),
    ],
    # Evil HERO Infernal Prodigy: zieht auch aus der Verbannung
    50304345: [("e1:SetRange(LOCATION_GRAVE)", "e1:SetRange(LOCATION_GRAVE|LOCATION_REMOVED)"),
               ("e1:SetReset(RESETS_STANDARD_PHASE_END)", "e1:SetReset(RESETS_STANDARD_PHASE_END&~RESET_REMOVE)")],
    # auch im Damage Step
    87148330: [("e1:SetProperty(EFFECT_FLAG_PLAYER_TARGET)",                                    # Tethys
                "e1:SetProperty(EFFECT_FLAG_PLAYER_TARGET+EFFECT_FLAG_DAMAGE_STEP)")],
    91663373: [("\te1:SetCode(EVENT_DRAW)\n",                                                   # Cyber Esper
                "\te1:SetCode(EVENT_DRAW)\n\te1:SetProperty(EFFECT_FLAG_DAMAGE_STEP)\n")],
    6150044: [("\te1:SetCode(EVENT_CHAINING)\n",                                                # Arcana Knight Joker
               "\te1:SetCode(EVENT_CHAINING)\n\te1:SetProperty(EFFECT_FLAG_DAMAGE_STEP+EFFECT_FLAG_DAMAGE_CAL)\n")],
    71466592: [("\te1:SetCode(EVENT_CHAINING)\n",                                               # Maryokutai
                "\te1:SetCode(EVENT_CHAINING)\n\te1:SetProperty(EFFECT_FLAG_DAMAGE_STEP+EFFECT_FLAG_DAMAGE_CAL)\n")],
    # auch während der Schadensberechnung
    85215458: DAMAGE_CAL,   # Blackwing - Kalut the Moon Shadow
    37742478: DAMAGE_CAL,   # Honest
}

NECROVALLEY_DISOP = """--Edison: nur Effekte, die Karten im Friedhof als Ziel wählen, und diese Ausnahmen ohne Ziel
s.exceptions={[78706415]=true,[17484499]=true,[95472621]=true} --Fiber Jar, Exchange of the Spirit, Big Burn
function s.disop(e,tp,eg,ep,ev,re,r,rp)
	local rc=re:GetHandler()
	if not Duel.IsChainDisablable(ev) or rc:IsHasEffect(EFFECT_NECRO_VALLEY_IM) then return end
	if s.exceptions[rc:GetOriginalCode()] then
		if not (Duel.IsPlayerAffectedByEffect(0,EFFECT_NECRO_VALLEY_IM) and Duel.IsPlayerAffectedByEffect(1,EFFECT_NECRO_VALLEY_IM)) then
			Duel.NegateEffect(ev)
		end
		return
	end
	if not re:IsHasProperty(EFFECT_FLAG_CARD_TARGET) then return end
	local g=Duel.GetChainInfo(ev,CHAININFO_TARGET_CARDS)
	if g and g:IsExists(s.tgfilter,1,re:GetHandler()) then Duel.NegateEffect(ev) end
end
function s.tgfilter(c)
	return c:IsLocation(LOCATION_GRAVE) and not Duel.IsPlayerAffectedByEffect(c:GetControler(),EFFECT_NECRO_VALLEY_IM)
end
"""


def necrovalley(src):
    # EFFECT_NECRO_VALLEY (e6-e9) würde auch Effekte ohne Ziel blockieren
    src, n = re.subn(r"\t--Necrovalley effect\n.*?(?=\t--Negate on resolution)", "", src, flags=re.S)
    assert n == 1, "Necrovalley: Block e6-e9"
    src, n = re.subn(r"function s\.discon\(e,c\).*?\nend\n", "", src, flags=re.S)
    assert n == 1, "Necrovalley: discon"
    src, n = re.subn(r"function s\.disfilter\(.*\Z", lambda _: NECROVALLEY_DISOP, src, flags=re.S)
    assert n == 1, "Necrovalley: disop"
    return src


def main():
    scripts = {}
    for i in (1, 2, 3):
        with open(os.path.join(DATA, f"scripts-{i}.json"), encoding="utf-8") as f:
            scripts.update(json.load(f))
    out = {}
    for code, pre in PRE.items():
        with open(os.path.join(sys.argv[1], f"c{pre}.lua"), encoding="utf-8") as f:
            out[f"c{code}.lua"] = f.read().replace("\r\n", "\n")
    out["c47355498.lua"] = necrovalley(out["c47355498.lua"])
    for code, edits in PATCH.items():
        name = f"c{code}.lua"
        src = out.get(name) or scripts[name].replace("\r\n", "\n")
        for old, new in edits:
            # Kommentarzeilen der Quelle dürfen die Muster nicht stören
            if src.count(old) != 1:
                src = re.sub(r"\n[ \t]*--[^\n]*(?=\n)", "", src)
            assert src.count(old) == 1, (name, src.count(old), old)
            src = src.replace(old, new)
        # Mark of the Rose: Rest der alten Funktion bis zu ihrem Ende entfernen
        src = re.sub(r"--CUT\n.*?\nend\n", "", src, flags=re.S)
        out[name] = src
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "edison-rules.lua"), encoding="utf-8") as f:
        out["edison-rules.lua"] = f.read()
    path = os.path.join(DATA, "scripts-edison.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(dict(sorted(out.items())), f, ensure_ascii=False, indent=0)
    print(f"scripts-edison.json: {len(out)} Skripte, {os.path.getsize(path)} Byte")


if __name__ == "__main__":
    main()
