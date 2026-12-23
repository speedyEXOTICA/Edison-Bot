// Kettenmodus im Stil von Master Duel: ON / AUTO / OFF.
// decideChainPrompt({mode, pending, state, human, seen}) -> {action, key, reason}
// action: 'ask' (Fenster anzeigen) | 'pass' (Priorität automatisch abgeben)
// seen: Set der in diesem Kontext bereits gezeigten Schlüssel (gegen wiederholte Abfragen in AUTO).
const C = {
  SOLEMN: 41420027, MIRROR: 44095762, TORRENTIAL: 53582587, BOTTOMLESS: 29401950,
  PRISON: 70342110, STARLIGHT: 58120309, OPPRESSION: 93016201, WAR_CHARIOT: 96216229,
  SABER_HOLE: 44901281, PULLING_RUG: 34717238, TRAP_STUN: 59616123,
  BOOK: 14087893, ECON: 98045062, MST: 5318639, SHRINK: 55713623,
  KALUT: 85215458, HONEST: 37742478, DD_CROW: 24508238, DUST: 60082869,
  ICARUS: 53567095, DELTA_CROW: 59839761, GEMINI_SPARK: 33846209,
  HERO_BLAST: 37412656, CALL: 97077563, RITE: 30450531, GOTTOMS: 13504844,
  NECRO_GARDNA: 4906301, LIGHT_MIRROR: 53341729,
  WABOKU: 12607053, LIFE_BARRIER: 88789641, SPIRIT_BARRIER: 53239672,
};
// Antworten auf Beschwörungen: wichtiges Fenster auch bei leerer Kette.
const SUMMON_RESPONSE = new Set([C.BOTTOMLESS, C.TORRENTIAL, C.SOLEMN, C.OPPRESSION,
  C.SABER_HOLE, C.PULLING_RUG]);
// Antworten im Kampf: Fenster im Battle Step / bei Angriffsdeklaration.
const BATTLE_RESPONSE = new Set([C.MIRROR, C.PRISON, C.BOOK, C.ECON, C.SHRINK,
  C.KALUT, C.HONEST, C.NECRO_GARDNA, C.ICARUS, C.GEMINI_SPARK, C.HERO_BLAST, C.SOLEMN]);
// Schutz vor Kampfschaden: frei aktivierbar, aber erst bei einem Angriff wichtig.
const ATTACK_SHIELD = new Set([C.WABOKU, C.LIFE_BARRIER, C.SPIRIT_BARRIER]);
// Annullierungen/Antworten auf Effekte: Fenster, wenn der Gegner in der Kette ist.
const CHAIN_RESPONSE = new Set([C.SOLEMN, C.STARLIGHT, C.WAR_CHARIOT, C.OPPRESSION,
  C.TRAP_STUN, C.DD_CROW, C.MST, C.DUST, C.BOOK, C.ECON, C.ICARUS, C.DELTA_CROW,
  C.GEMINI_SPARK, C.CALL, C.RITE, C.GOTTOMS, C.LIGHT_MIRROR]);

export function chainPromptKey(pending, state, human) {
  const acts = (pending.actions || []).filter((a) => a.kind === 'chain')
    .map((a) => a.code).sort((x, y) => x - y).join(',');
  const opp = state.players?.[1 - human] || {};
  const oppMon = (opp.monsters || []).filter(Boolean)
    .map((m) => `${m.sequence}:${m.code ?? '?'}:${m.position}`).join(',');
  const chain = (state.chain || []).map((c) => `${c.controller}:${c.code}`).join('>');
  // Die Nummer des Ereignisses trennt z. B. zwei Angriffe im selben Zug
  return [state.turn, state.turnPlayer, state.phase, state.moment?.id, chain, acts, oppMon].join('|');
}

export function decideChainPrompt({ mode = 'auto', pending, state, human = 0, seen = null }) {
  const acts = pending?.actions || [];
  const chainActs = acts.filter((a) => a.kind === 'chain');
  const pass = acts.find((a) => a.kind === 'pass');
  const key = chainPromptKey(pending || {}, state || {}, human);
  if (!pass) return { action: 'ask', key, reason: 'erzwungen' };
  if (!chainActs.length) return { action: 'pass', key, reason: 'keine legale Antwort' };
  if (mode === 'on') return { action: 'ask', key, reason: 'ON' };
  if (mode === 'off') return { action: 'pass', key, reason: 'OFF' };

  // AUTO
  // Mehrere eigene freiwillige Auslöser gleichzeitig: jetzt oder gar nicht, also immer fragen.
  if (pending.triggers) return { action: 'ask', key, reason: 'AUTO: eigene Auslöser' };
  if (seen?.has(key)) return { action: 'pass', key, reason: 'AUTO: Fenster in diesem Kontext bereits gezeigt' };
  const codes = chainActs.map((a) => a.code);
  const chain = state.chain || [];
  const last = chain.length ? chain[chain.length - 1] : null;
  const oppTurn = state.turnPlayer !== human;
  const phase = state.phase || 0;
  const inBattle = phase >= 8 && phase <= 128;
  const damage = phase === 32 || phase === 64;
  const endPhase = phase === 512;
  const has = (set) => codes.some((c) => set.has(c));

  // 1) Gegner hat einen Effekt aktiviert: fragen, wenn es eine sinnvolle Antwort gibt.
  if (last && last.controller !== human) {
    if (has(CHAIN_RESPONSE) || codes.length) {
      // Jede Karte, die der Core gegen einen gegnerischen Effekt aktivierbar
      // macht, ist potenziell relevant (Annullierung/Entfernung/Schutz).
      return { action: 'ask', key, reason: 'AUTO: gegnerischer Effekt in der Kette' };
    }
  }
  // 2) Eigene Kette: nicht fragen, ob man sinnlos an sich selbst anketten will,
  //    außer Annullierungen gegen ein gegnerisches Kettenglied (oben behandelt).
  //    Hat man dem Gegner geantwortet, darf man weitere Karten anketten: erneut fragen.
  if (last && last.controller === human) {
    if (chain.some((c) => c.controller !== human)) return { action: 'ask', key, reason: 'AUTO: weiter anketten' };
    return { action: 'pass', key, reason: 'AUTO: eigene Kette, keine Antwort nötig' };
  }
  // Karten, die nur auf ein Ereignis antworten, werden auch nur dann angeboten: fragen,
  // außer bei eigenen Angriffen und Beschwörungen. Dazu Schutzkarten beim gegnerischen Angriff.
  const { kind, player } = state.moment || {};
  const theirs = kind && player !== human;
  if (!last && chainActs.some((a) => a.respondsTo === 'other' || (theirs &&
    (a.respondsTo === kind || (kind === 'attack' && pending.attack && ATTACK_SHIELD.has(a.code)))))) {
    return { action: 'ask', key, reason: 'AUTO: Antwort auf ein Ereignis' };
  }
  // 3) Gegnerischer Battle / Damage Step: Fallen und Schnellzauber für den Kampf.
  if (oppTurn && inBattle && has(BATTLE_RESPONSE)) {
    return { action: 'ask', key, reason: damage ? 'AUTO: Damage Step' : 'AUTO: gegnerischer Angriff' };
  }
  if (!oppTurn && damage && has(BATTLE_RESPONSE)) {
    return { action: 'ask', key, reason: 'AUTO: Damage Step (dein Angriff)' };
  }
  // 4) Fenster bei gegnerischer Beschwörung (leere Kette, gegnerischer Zug):
  //    nur Antworten auf Beschwörungen, einmal pro Kontext (Schlüssel in seen).
  if (oppTurn && !inBattle && !endPhase && has(SUMMON_RESPONSE)) {
    return { action: 'ask', key, reason: 'AUTO: mögliche Antwort auf Beschwörung' };
  }
  // 5) Gegnerische End Phase: Schnellzauber/Fallen, die man vor dem eigenen
  //    Zug aufdecken will (MST/Call/E-Con/Book/Icarus...).
  if (oppTurn && endPhase && codes.some((c) =>
    [C.MST, C.DUST, C.CALL, C.RITE, C.GOTTOMS, C.ECON, C.BOOK, C.ICARUS,
     C.DELTA_CROW, C.GEMINI_SPARK, C.DD_CROW].includes(c))) {
    return { action: 'ask', key, reason: 'AUTO: gegnerische End Phase' };
  }
  // 6) Eigener Zug, leere Kette: Normale Aktivierungen laufen über
  //    Idle/Battle Command, kein zusätzliches Fenster nötig.
  return { action: 'pass', key, reason: 'AUTO: kein wichtiges Fenster' };
}

// Moduswechsel bei offener Abfrage: neu bewerten. Dass sie schon gezeigt wurde, zählt hier nicht,
// sonst würde das Antippen von AUTO sofort passen.
export function recheckChainPrompt({ mode, pending, state, human = 0, seen }) {
  seen?.delete(chainPromptKey(pending, state, human));
  return decideChainPrompt({ mode, pending, state, human, seen });
}
