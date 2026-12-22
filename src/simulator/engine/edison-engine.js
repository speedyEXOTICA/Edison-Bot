// Edison-Wrapper (Master Rule 1) um ocgcore-wasm (Sync-Build, kein JSPI).
// In Browser und Node nutzbar: Der Aufrufer übergibt den Namespace des Pakets
// ocgcore-wasm und die vorgeladenen Daten (cards/scripts/decks/banlist JSON).
// API: createEdisonDuel(...) -> { advance, respond, botStep, state, pending, log, destroy }
//       validateDeck(deck, cards, banlist) -> {ok, errors[]}
import { botChoose } from './bot.js';

export const EDISON_FLAGS_NOTE =
  'MODE_MR1 (obsolete_ignition=Ignition Priority, first_turn_draw, one_faceup_field, ' +
  'return_to_deck_triggers, spsummon_once_old_negate, cannot_summon_oath_old) ' +
  '| TCG_SEGOC_NONPUBLIC | TCG_SEGOC_FIRSTTRIGGER';

// Anzeigename: deutsch, falls geladen (nameDe), sonst englisch
const shown = (card) => card?.nameDe ?? card?.name;

const LOC = { DECK: 1, HAND: 2, MZONE: 4, SZONE: 8, GRAVE: 16, REMOVED: 32, EXTRA: 64 };
const LOC_DE = { 1: 'Deck', 2: 'Hand', 4: 'Monsterzone', 8: 'Z/F-Zone', 16: 'Friedhof', 32: 'verbannt', 64: 'Extra' };
const PHASE_DE = { 1: 'Draw Phase', 2: 'Standby Phase', 4: 'Main Phase 1', 8: 'Battle Phase', 16: 'Battle Step', 32: 'Damage Step', 64: 'Damage Calculation', 128: 'End Step', 256: 'Main Phase 2', 512: 'End Phase' };
const POS_DE = { 1: 'offene Angriffsposition', 2: 'verdeckte Angriffsposition', 4: 'offene Verteidigungsposition', 8: 'verdeckte Verteidigungsposition' };

const RACE_DE = ['Krieger', 'Hexer', 'Fee', 'Unterweltler', 'Zombie', 'Maschine', 'Aqua', 'Pyro', 'Fels', 'Geflügeltes Ungeheuer',
  'Pflanze', 'Insekt', 'Donner', 'Drache', 'Ungeheuer', 'Ungeheuer-Krieger', 'Dinosaurier', 'Fisch', 'Seeschlange', 'Reptil', 'Psi', 'Göttliches Ungeheuer'];
const ATTRIBUTE_DE = ['ERDE', 'WASSER', 'FEUER', 'WIND', 'LICHT', 'FINSTERNIS', 'GÖTTLICH'];
// Systemtexte des Cores (Nummern ohne Karte), Bedeutung aus den Kartenskripten
const SYSTEM_DE = {
  70: 'Monsterkarte', 71: 'Zauberkarte', 72: 'Fallenkarte', 94: 'Diesen Effekt jetzt verwenden?',
  96: 'Diesen Effekt anstelle der Zerstörung verwenden?', 98: 'Einen Effekt verwenden, der die Kosten ersetzt?',
  573: 'Der Hand hinzufügen', 1213: 'Ja', 1214: 'Nein',
};
// HINTMSG_* aus constant.lua: wofür gerade gewählt wird
const PURPOSE_DE = {
  500: 'als Tribut', 501: 'zum Abwerfen', 502: 'zum Zerstören', 503: 'zum Verbannen', 504: 'für den Friedhof',
  505: 'zum Zurückgeben auf die Hand', 506: 'für die Hand', 507: 'für das Deck', 508: 'zum Beschwören',
  509: 'für die Spezialbeschwörung', 510: 'zum Setzen', 511: 'als Fusionsmaterial', 512: 'als Synchromaterial',
  518: 'zum Ausrüsten', 520: 'für den Kontrollwechsel', 521: 'als Ersatz für die Zerstörung', 526: 'zum Vorzeigen',
  527: 'für das Spielfeld', 528: 'für die Positionsänderung', 531: 'als Tribut', 549: 'als Angriffsziel', 551: 'als Ziel', 575: 'zum Annullieren',
};

export function validateDeck(deck, cards, banlist) {
  const errors = [];
  if (!deck || !Array.isArray(deck.main) || !Array.isArray(deck.extra)) return { ok: false, errors: ['fehlerhaftes Deck'] };
  if (deck.main.length < 40 || deck.main.length > 60) errors.push(`Main ${deck.main.length} (40-60)`);
  if (deck.extra.length > 15) errors.push(`Extra ${deck.extra.length} (max. 15)`);
  const counts = {};
  const side = deck.side || [];
  if (side.length > 15) errors.push(`Side ${side.length} (max. 15)`);
  // Kopien zählen über Main, Extra und Side zusammen
  for (const code of [...deck.main, ...deck.extra, ...side]) {
    counts[code] = (counts[code] || 0) + 1;
    const card = cards[code];
    if (!card) { errors.push(`unbekannter Passcode ${code}`); continue; }
  }
  for (const code of deck.extra) {
    const card = cards[code];
    if (card && !(card.type & (64 | 8192))) errors.push(`im Extra Deck, aber weder Fusion noch Synchro: ${shown(card)}`);
  }
  for (const [code, qty] of Object.entries(counts)) {
    const limit = banlist[code] ?? 3;
    if (qty > limit) errors.push(`${shown(cards[code]) ?? code}: ${qty} Kopien, Edison-Limit ${limit}`);
  }
  return { ok: errors.length === 0, errors };
}

// Protokollzeilen und Beschriftungen für die Anzeige: "Du/Bot" statt "S1/S2", ohne Ladezeilen der Engine
const VERBS = { zieht: 'ziehst', erhält: 'erhältst', zahlt: 'zahlst', beschwört: 'beschwörst', setzt: 'setzt', deklariert: 'deklarierst' };
export function forViewer(text, viewer) {
  const me = `S${viewer + 1}`;
  return text
    .replace(/^— Zug (\d+): Spieler (\d) —$/, (_, turn, n) => `— Zug ${turn}: ${+n === viewer + 1 ? 'Du' : 'Bot'} —`)
    .replace(/^Duellende: Sieger ist S(\d).*$/, (_, n) => `Duellende: ${+n === viewer + 1 ? 'Du gewinnst' : 'Der Bot gewinnt'}`)
    .replace(/^(S[12]) (\p{L}+)/u, (all, who, verb) => (VERBS[verb] ? `${who === me ? `Du ${VERBS[verb]}` : `Bot ${verb}`}` : all))
    .replace(/ (S[12])\)/g, (_, who) => (who === me ? ', du)' : ', Bot)'))
    .replace(/\((S[12])\)/g, (_, who) => (who === me ? '(du)' : '(Bot)'))
    .replace(/\bS[12]\b/g, (who) => (who === me ? 'Du' : 'Bot'));
}
export const displayLog = (lines, viewer) => lines.filter((l) => !l.startsWith('[core] loadScript')).map((l) => forViewer(l, viewer));

export async function createEdisonDuel({ ocg, cards, scripts, deckA, deckB, seed, onLog, setup = [], startingLP = 8000 }) {
  const {
    default: createCore, OcgDuelMode, OcgLocation, OcgPosition,
    OcgProcessResult, OcgMessageType, OcgResponseType,
    SelectIdleCMDAction, SelectBattleCMDAction, OcgQueryFlags,
  } = ocg;

  const lib = await createCore({ sync: true });
  const log = [];
  const missingScripts = new Set();
  const requestedScripts = new Set();
  const missingCards = new Set();
  // log ist das vollständige Protokoll; views hält je Zeile die Fassung für Spieler 1 und 2, falls sie abweicht
  const views = [];
  const pushLog = (line, perViewer) => { if (perViewer) views[log.length] = perViewer; log.push(line); onLog?.(line); };
  const pushEvent = (ev) => { duel.events.push(ev); };
  const name = (code) => shown(cards[code]) ?? `#${code}`;

  const flags = OcgDuelMode.MODE_MR1 | OcgDuelMode.SIX_STEP_BATLLE_STEP |
    OcgDuelMode.TCG_SEGOC_NONPUBLIC | OcgDuelMode.TCG_SEGOC_FIRSTTRIGGER |
    OcgDuelMode.ZERO_ATK_DESTROYED |            // 0 ATK gegen 0 ATK: beide werden zerstört
    OcgDuelMode.TRIGGER_WHEN_PRIVATE_KNOWLEDGE; // Auslöser gelten auch, wenn die Karte inzwischen woanders ist
  const s = seed ?? [BigInt(Date.now()), 0x9e3779b97f4a7c15n, 0xbf58476d1ce4e5b9n, 0x94d049bb133111ebn];
  const handle = lib.createDuel({
    flags,
    seed: s,
    team1: { startingLP, startingDrawCount: 5, drawCountPerTurn: 1 },
    team2: { startingLP, startingDrawCount: 5, drawCountPerTurn: 1 },
    cardReader: (code) => {
      const c = cards[code];
      if (!c) { missingCards.add(code); return null; }
      return {
        code: c.code, alias: c.alias, setcodes: c.setcodes, type: c.type,
        level: c.level, attribute: c.attribute, race: BigInt(c.race),
        attack: c.attack, defense: c.defense,
        lscale: c.lscale, rscale: c.rscale, link_marker: c.link_marker,
      };
    },
    scriptReader: (scriptName) => { requestedScripts.add(scriptName.split('/').pop());
      const base = scriptName.split('/').pop();
      const content = scripts[base] ?? scripts[scriptName];
      if (content == null) { missingScripts.add(scriptName); return ''; } // z. B. proc_unofficial.lua, Spielmarken
      return content;
    },
    errorHandler: (type, text) => pushLog(`[core ${type}] ${text}`),
  });
  if (!handle) throw new Error('createDuel fehlgeschlagen');
  // Der Core lädt die Utilities NICHT selbst: Ohne constant+utility schlagen die
  // Kartenskripte fehl (GetID nil) und die Karten bleiben ohne Effekt. utility.lua
  // lädt seinerseits proc_*.lua usw. über den scriptReader.
  for (const name of ['constant.lua', 'utility.lua', 'edison-rules.lua']) {
    if (!scripts[name] && name === 'edison-rules.lua') continue; // nur heutige Skripte geladen
    if (!scripts[name]) throw new Error(`fehlendes Utility-Skript: ${name}`);
    const ok = lib.loadScript(handle, name, scripts[name]);
    pushLog(`[core] loadScript ${name}: ${ok}`);
  }

  // Der Core (0.1.7 sync) mischt die Decks beim Start mit sequence=2 nicht:
  // Wir mischen selbst in JS mit geseedetem RNG (wie der EDOPro-Server).
  let rngState = Number(s[0] & 0xffffffffn) || 1;
  const rng = () => { rngState |= 0; rngState = (rngState + 0x6D2B79F5) | 0; let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const shuffled = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const addDeck = (team, deck) => {
    for (const code of shuffled(deck.main)) {
      lib.duelNewCard(handle, { team, duelist: 0, code, controller: team, location: OcgLocation.DECK, sequence: 2, position: OcgPosition.FACEDOWN_DEFENSE });
    }
    for (const code of deck.extra) {
      lib.duelNewCard(handle, { team, duelist: 0, code, controller: team, location: OcgLocation.EXTRA, sequence: 0, position: OcgPosition.FACEDOWN_DEFENSE });
    }
  };
  addDeck(0, deckA);
  addDeck(1, deckB);
  // nur für Tests (wie startingLP): Karten vor dem Start direkt auf Feld/Hand/Friedhof legen
  for (const { code, controller, location, sequence, position } of setup) {
    lib.duelNewCard(handle, { team: controller, duelist: 0, code, controller, location, sequence, position });
  }
  lib.startDuel(handle);

  const duel = {
    log, missingScripts, missingCards, requestedScripts,
    lp: [startingLP, startingLP], turn: 0, turnPlayer: 0, phase: 0,
    winner: null, winReason: null, pending: null, ended: false, events: [],
    coreVersion: lib.getVersion(), flags,
    _hint: null, _actionSeq: 0, _chain: 0, _endDiscard: false,
  };

  // Karten, die ein Spieler gerade vorgezeigt bekam; gilt bis zum Ende der Kette oder Phase
  const revealed = [new Set(), new Set()];
  const cardKey = (c) => `${c.controller}:${c.location}:${c.code}`;
  const forgetRevealed = () => revealed.forEach((r) => r.clear());
  // [Spieler 1, Spieler 2]: Darf der Spieler diese Karte nicht kennen?
  const secretFor = (c) => [0, 1].map((viewer) => {
    if (c.controller === viewer || revealed[viewer].has(cardKey(c))) return false;
    if ([LOC.HAND, LOC.DECK, LOC.EXTRA].includes(c.location)) return true;
    if (c.location !== LOC.MZONE && c.location !== LOC.SZONE) return false;
    const q = lib.duelQueryLocation(handle, { flags: OcgQueryFlags.CODE | OcgQueryFlags.POSITION, controller: c.controller, location: c.location });
    return ((q[c.sequence]?.position ?? 0) & 10) !== 0;
  });
  const secretLabel = (c) => `verdeckte Karte (${LOC_DE[c.location] ?? c.location} S${c.controller + 1})`;

  // everyone: beide Spieler sehen die Karten, sonst nur player und der Besitzer
  function confirmCards(m, everyone) {
    const sees = (viewer, c) => everyone || viewer === m.player || viewer === c.controller;
    for (const c of m.cards) for (const viewer of [0, 1]) if (sees(viewer, c)) revealed[viewer].add(cardKey(c));
    const line = (viewer) => 'Vorgezeigt: ' + m.cards.map((c) => (viewer == null || sees(viewer, c) ? name(c.code) : 'verdeckte Karte')).join(', ');
    if (m.cards.length) pushLog(line(), [line(0), line(1)]);
    pushEvent({ kind: 'confirm', player: m.player, cards: m.cards, everyone });
  }

  function describeDescription(desc, english = false) {
    // aux.Stringid(code, i) = (code << 20) | i -> strings[i] aus der CDB
    const d = BigInt(desc);
    const code = Number(d >> 20n), idx = Number(d & 0xfffffn);
    const card = cards[code];
    if (card?.strings?.[idx]) return (!english && card.stringsDe?.[idx]) || card.strings[idx];
    if (card) return `Effekt von ${shown(card)}`;
    return SYSTEM_DE[d] ?? 'Effekt';
  }
  // Zusatz nur, wenn der Text mehr sagt als „Effekt“
  const withText = (label, desc, sep = ': ') => {
    const text = describeDescription(desc);
    return text === 'Effekt' || text.startsWith('Effekt von ') ? label : label + sep + text;
  };
  // Der Core schickt vor einer Auswahl einen Hinweis, wofür sie ist
  function selectPrompt(count, noun) {
    const hint = duel._hint; duel._hint = null;
    if (hint == null) return `Wähle ${count} ${noun}`;
    if (PURPOSE_DE[hint]) return `Wähle ${count} ${noun} ${PURPOSE_DE[hint]}`;
    const text = hint >= 1n << 20n ? describeDescription(hint) : '';
    return text && !text.startsWith('Effekt') ? text : `Wähle ${count} ${noun}`;
  }

  function handleMessage(m) {
    const T = OcgMessageType;
    switch (m.type) {
      case T.NEW_TURN: duel._endDiscard = false; duel.turn++; duel.turnPlayer = m.player; pushLog(`— Zug ${duel.turn}: Spieler ${m.player + 1} —`); pushEvent({kind:'new_turn',player:m.player,turn:duel.turn}); break;
      case T.NEW_PHASE: forgetRevealed(); duel.phase = m.phase; pushLog(`[${PHASE_DE[m.phase] ?? m.phase}]`); pushEvent({kind:'new_phase',phase:m.phase,phaseName:PHASE_DE[m.phase]??''}); break;
      case T.DRAW: pushLog(`S${m.player + 1} zieht ${m.drawn.length} ${m.drawn.length === 1 ? 'Karte' : 'Karten'}`); pushEvent({kind:'draw',player:m.player,codes:m.drawn.map(d=>d.code)}); break;
      case T.LPUPDATE: { const from=duel.lp[m.player]; duel.lp[m.player] = m.lp; pushLog(`LP S${m.player + 1}: ${m.lp}`); pushEvent({kind:'lp',player:m.player,from,to:m.lp}); } break;
      case T.DAMAGE: { const from=duel.lp[m.player]; duel.lp[m.player] = Math.max(0, from - m.amount); pushLog(`S${m.player + 1} erhält ${m.amount} Schaden (LP ${duel.lp[m.player]})`); pushEvent({kind:'damage',player:m.player,amount:m.amount,from,to:duel.lp[m.player]}); } break;
      case T.RECOVER: { const from=duel.lp[m.player]; duel.lp[m.player] += m.amount; pushLog(`S${m.player + 1} erhält ${m.amount} LP zurück (LP ${duel.lp[m.player]})`); pushEvent({kind:'recover',player:m.player,amount:m.amount,from,to:duel.lp[m.player]}); } break;
      case T.PAY_LPCOST: { const from=duel.lp[m.player]; duel.lp[m.player] = Math.max(0, from - m.amount); pushLog(`S${m.player + 1} zahlt ${m.amount} LP (LP ${duel.lp[m.player]})`); pushEvent({kind:'pay_lp',player:m.player,amount:m.amount,from,to:duel.lp[m.player]}); } break;
      case T.SUMMONING: pushLog(`S${m.controller + 1} beschwört ${name(m.code)} als Normalbeschwörung`); pushEvent({kind:'summon',code:m.code,controller:m.controller,location:m.location,sequence:m.sequence,position:m.position}); break;
      case T.SPSUMMONING: pushLog(`S${m.controller + 1} beschwört ${name(m.code)} als Spezialbeschwörung`); pushEvent({kind:'spsummon',code:m.code,controller:m.controller,location:m.location,sequence:m.sequence,position:m.position}); break;
      case T.FLIPSUMMONING: pushLog(`S${m.controller + 1} beschwört ${name(m.code)} als Flippbeschwörung`); pushEvent({kind:'flipsummon',code:m.code,controller:m.controller,location:m.location,sequence:m.sequence,position:m.position}); break;
      case T.SET: pushLog(`S${m.controller + 1} setzt eine Karte (${LOC_DE[m.location] ?? m.location})`); pushEvent({kind:'set',code:m.code,controller:m.controller,location:m.location,sequence:m.sequence,position:m.position}); break;
      case T.CHAIN_END: forgetRevealed(); duel._chain = 0; break;
      case T.CHAINING: duel._chain = m.chain_size; pushLog(`Kette ${m.chain_size}: ${name(m.code)} (S${m.controller + 1})`); pushEvent({kind:'chaining',code:m.code,controller:m.controller,location:m.location,sequence:m.sequence,chainSize:m.chain_size}); break;
      case T.CHAIN_SOLVING: pushLog(`Auflösung von Kettenglied ${m.chain_size}`); pushEvent({kind:'chain_solving',chainSize:m.chain_size}); break;
      case T.CHAIN_NEGATED: pushLog(`Kettenglied ${m.chain_size} annulliert`); pushEvent({kind:'chain_negated',chainSize:m.chain_size}); break;
      case T.ATTACK: pushLog(`S${m.card.controller + 1} deklariert einen ${m.target ? 'Angriff' : 'direkten Angriff'}`); pushEvent({kind:'attack',card:m.card,target:m.target}); break;
      case T.BATTLE: pushLog(`Kampf: ATK ${m.card.attack} vs ${m.target ? `ATK/DEF ${m.target.attack}/${m.target.defense}` : 'direkt'}`); pushEvent({kind:'battle',card:m.card,target:m.target}); break;
      case T.MOVE: if ((m.reason & 0x4500) === 0x4500) duel._endDiscard = true; // Regel + Abwerfen + Anpassen: Handlimit
        if (m.to.location === LOC.GRAVE && m.from.location !== LOC.GRAVE) pushLog(`${name(m.card)} wird auf den Friedhof gelegt`); pushEvent({kind:'move',code:m.card,from:m.from,to:m.to,reason:m.reason}); break;
      case T.POS_CHANGE: pushEvent({kind:'pos_change',code:m.code,controller:m.controller,location:m.location,sequence:m.sequence,prev:m.prev_position,position:m.position}); break;
      case T.CONFIRM_CARDS: confirmCards(m, false); break;
      case T.CONFIRM_DECKTOP: confirmCards(m, true); break;
      case T.TOSS_COIN: pushEvent({kind:'coin',player:m.player,results:m.results}); break;
      case T.TOSS_DICE: pushEvent({kind:'dice',player:m.player,results:m.results}); break;
      case T.HINT: if (m.hint_type === 3) duel._hint = m.hint; break; // 3 = HINT_SELECTMSG
      case T.WIN:
        // Duellende: Der Core erzeugt weiter Fenster, solange der Client
        // antwortet, deshalb stoppen wir selbst beim ersten WIN.
        if (!duel.ended) { duel.winner = m.player; duel.winReason = m.reason; duel.ended = true; pushLog(m.player > 1 ? 'Duellende: Unentschieden' : `Duellende: Sieger ist S${m.player + 1} (reason ${m.reason})`); pushEvent({kind:'win',player:m.player,reason:m.reason}); }
        break;
      case T.RETRY: pushLog('[core] RETRY: ungültige Antwort, bitte erneut versuchen'); break;
      default: break;
    }
  }

  const act = (kind, label, response, extra = {}) =>
    ({ id: duel._actionSeq++, kind, label, response, ...extra });

  // Auswahl aus mehreren Einzelschritten (Zonen, Ansagen, Reihenfolge): respond sammelt die Teile
  const collect = (p, count, merge) => { p.collect = { left: Math.max(1, count), parts: [], merge }; };

  // Endlosschleifen: Führt eine Aktion im selben Zug wiederholt in genau denselben Spielstand zurück,
  // darf sie nicht noch einmal gewählt werden. Jede Änderung an LP, Karten oder Zählmarken zählt als Fortschritt.
  const LOOP_LIMIT = 2, FORCED_LIMIT = 100;
  const loop = { turn: -1, seen: new Map(), key: null };
  const actionKey = (a) => [a.kind, a.label, a.location, a.controller].join('/');
  function boardKey(p) {
    const flags = OcgQueryFlags.CODE | OcgQueryFlags.POSITION | OcgQueryFlags.ATTACK | OcgQueryFlags.DEFENSE | OcgQueryFlags.LEVEL | OcgQueryFlags.COUNTERS;
    const cardsAt = (controller, location) => lib.duelQueryLocation(handle, { flags, controller, location }).filter(Boolean)
      .map((q) => JSON.stringify(q)).sort().join();
    const chain = lib.duelQueryField(handle).chain.map((c) => `${c.code}:${c.controller}`);
    return [p.player, p.kind, duel.phase, ...chain, ...duel.lp, ...[0, 1].flatMap((c) => Object.values(LOC).map((l) => cardsAt(c, l)))].join('|');
  }
  // true: Zwangsschleife, die niemand beenden kann
  function guardLoop(p) {
    loop.key = null;
    if (!['select_idlecmd', 'select_battlecmd', 'select_chain'].includes(p.kind)) return false;
    if (loop.turn !== duel.turn) { loop.turn = duel.turn; loop.seen.clear(); }
    loop.key = boardKey(p);
    const seen = loop.seen.get(loop.key) ?? { times: 0, used: new Map() };
    loop.seen.set(loop.key, seen);
    if (++seen.times > FORCED_LIMIT) return true;
    const blocked = p.raw.forced ? [] : p.actions.filter((a) => (seen.used.get(actionKey(a)) ?? 0) >= LOOP_LIMIT);
    if (blocked.length && blocked.length < p.actions.length) {
      p.actions = p.actions.filter((a) => !blocked.includes(a));
      if (!seen.told) for (const a of blocked) pushLog(`Endlosschleife: „${a.label}“ ist in diesem Spielstand nicht noch einmal erlaubt`);
      seen.told = true;
    }
    return false;
  }
  function endLoop() {
    pushLog('Endlosschleife, die kein Spieler beenden kann: Das Duell endet unentschieden');
    duel.ended = true; duel.winner = 2; duel.pending = null;
    return null;
  }

  function enumeratePending(m) {
    const T = OcgMessageType, R = OcgResponseType;
    const p = { player: m.player, kind: null, actions: [], multi: null, code: m.code ?? null, raw: m };
    const locLabel = (c) => `${name(c.code)} (${LOC_DE[c.location] ?? c.location} S${c.controller + 1})`;
    switch (m.type) {
      case T.SELECT_IDLECMD: {
        p.kind = 'select_idlecmd';
        m.summons.forEach((c, i) => p.actions.push(act('summon', `Normalbeschwörung: ${name(c.code)}`, { type: R.SELECT_IDLECMD, action: SelectIdleCMDAction.SELECT_SUMMON, index: i }, { code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        m.special_summons.forEach((c, i) => p.actions.push(act('special_summon', `Spezialbeschwörung: ${name(c.code)}`, { type: R.SELECT_IDLECMD, action: SelectIdleCMDAction.SELECT_SPECIAL_SUMMON, index: i }, { code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        m.pos_changes.forEach((c, i) => p.actions.push(act('pos_change', `Position ändern: ${name(c.code)}`, { type: R.SELECT_IDLECMD, action: SelectIdleCMDAction.SELECT_POS_CHANGE, index: i }, { code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        m.monster_sets.forEach((c, i) => p.actions.push(act('monster_set', `Monster setzen: ${name(c.code)}`, { type: R.SELECT_IDLECMD, action: SelectIdleCMDAction.SELECT_MONSTER_SET, index: i }, { code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        m.spell_sets.forEach((c, i) => p.actions.push(act('spell_set', `Setzen: ${name(c.code)}`, { type: R.SELECT_IDLECMD, action: SelectIdleCMDAction.SELECT_SPELL_SET, index: i }, { code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        m.activates.forEach((c, i) => p.actions.push(act('activate', withText(`${name(c.code)} aktivieren`, c.description), { type: R.SELECT_IDLECMD, action: SelectIdleCMDAction.SELECT_ACTIVATE, index: i }, { code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        if (m.to_bp) p.actions.push(act('to_bp', 'Zur Battle Phase', { type: R.SELECT_IDLECMD, action: SelectIdleCMDAction.TO_BP, index: null }));
        if (m.to_ep) p.actions.push(act('to_ep', 'Zur End Phase', { type: R.SELECT_IDLECMD, action: SelectIdleCMDAction.TO_EP, index: null }));
        break;
      }
      case T.SELECT_BATTLECMD: {
        p.kind = 'select_battlecmd';
        m.chains.forEach((c, i) => p.actions.push(act('chain', `${name(c.code)} aktivieren`, { type: R.SELECT_BATTLECMD, action: SelectBattleCMDAction.SELECT_CHAIN, index: i }, { code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        m.attacks.forEach((c, i) => p.actions.push(act('attack', `Angriff mit ${name(c.code)}${c.can_direct ? ' (direkt möglich)' : ''}`, { type: R.SELECT_BATTLECMD, action: SelectBattleCMDAction.SELECT_BATTLE, index: i }, { code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        if (m.to_m2) p.actions.push(act('to_m2', 'Zur Main Phase 2', { type: R.SELECT_BATTLECMD, action: SelectBattleCMDAction.TO_M2, index: null }));
        if (m.to_ep) p.actions.push(act('to_ep', 'Zur End Phase', { type: R.SELECT_BATTLECMD, action: SelectBattleCMDAction.TO_EP, index: null }));
        break;
      }
      case T.SELECT_CHAIN: {
        p.kind = 'select_chain';
        m.selects.forEach((c, i) => p.actions.push(act('chain', withText(`${name(c.code)} anketten`, c.description), { type: R.SELECT_CHAIN, index: i }, { code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        if (!m.forced) p.actions.push(act('pass', 'Nicht antworten', { type: R.SELECT_CHAIN, index: null }));
        break;
      }
      case T.SELECT_EFFECTYN:
        p.kind = 'select_effectyn';
        p.prompt = withText(`Effekt von ${name(m.code)} aktivieren?`, m.description, ' ');
        p.actions.push(act('yes', 'Ja', { type: R.SELECT_EFFECTYN, yes: true }, { code: m.code }));
        p.actions.push(act('no', 'Nein', { type: R.SELECT_EFFECTYN, yes: false }, { code: m.code }));
        break;
      case T.SELECT_YESNO:
        p.kind = 'select_yesno';
        p.prompt = describeDescription(m.description);
        p.actions.push(act('yes', 'Ja', { type: R.SELECT_YESNO, yes: true }));
        p.actions.push(act('no', 'Nein', { type: R.SELECT_YESNO, yes: false }));
        break;
      case T.SELECT_OPTION:
        p.kind = 'select_option';
        p.prompt = selectPrompt(1, 'Effekt').replace('1 Effekt', 'einen Effekt');
        m.options.forEach((o, i) => p.actions.push(act('option', describeDescription(o), { type: R.SELECT_OPTION, index: i }, { labelEn: describeDescription(o, true) })));
        break;
      case T.SELECT_POSITION:
        p.kind = 'select_position';
        p.prompt = `Position für ${name(m.code)}`;
        [1, 2, 4, 8].filter((pos) => m.positions & pos)
          .forEach((pos) => p.actions.push(act('position', POS_DE[pos], { type: R.SELECT_POSITION, position: pos }, { position: pos, code: m.code })));
        break;
      case T.SELECT_CARD:
      case T.SELECT_TRIBUTE: {
        const isTribute = m.type === T.SELECT_TRIBUTE;
        p.kind = isTribute ? 'select_tribute' : 'select_card';
        p.multi = {
          kind: p.kind, min: m.min, max: m.max, canCancel: m.can_cancel,
          options: m.selects.map((c, i) => ({ index: i, code: c.code, controller: c.controller, location: c.location, sequence: c.sequence, label: locLabel(c), secret: secretFor(c), tributes: c.release_param ?? 1 })),
          // beim Tribut zählt der Wert der Karte: manche gelten als zwei Tribute
          valid: (picked) => picked.length <= m.max && (isTribute ? picked.reduce((s, i) => s + (m.selects[i].release_param || 1), 0) : picked.length) >= m.min,
          makeResponse: (indicies) => ({ type: isTribute ? R.SELECT_TRIBUTE : R.SELECT_CARD, indicies }),
          cancelResponse: { type: isTribute ? R.SELECT_TRIBUTE : R.SELECT_CARD, indicies: null },
        };
        p.prompt = selectPrompt(m.min === m.max ? m.min : `${m.min}-${m.max}`, m.max === 1 ? 'Karte' : 'Karten');
        break;
      }
      case T.SELECT_SUM: {
        // Eine Karte kann zwei Werte haben: untere und obere 16 Bit
        const values = (c) => [c.amount & 0xffff, c.amount >>> 16].filter(Boolean);
        const sums = (picked) => [...m.selects_must, ...picked.map((i) => m.selects[i])]
          .reduce((all, c) => [...new Set(all.flatMap((s) => values(c).map((v) => s + v)))], [0]);
        // select_max: mindestens die Summe, aber keine Karte zu viel; sonst genau die Summe
        const valid = (picked) => (m.select_max
          ? picked.length > 0 && Math.max(...sums(picked)) >= m.amount && picked.every((i) => Math.min(...sums(picked.filter((x) => x !== i))) < m.amount)
          : picked.length >= m.min && picked.length <= (m.max || m.selects.length) && sums(picked).includes(m.amount));
        p.kind = 'select_sum';
        p.multi = {
          kind: 'select_sum', min: m.min || 1, max: m.max || m.selects.length, amount: m.amount, canCancel: false,
          must: m.selects_must, valid, sum: (picked) => { const all = sums(picked); return all.includes(m.amount) ? m.amount : Math.max(...all); },
          options: m.selects.map((c, i) => ({ index: i, code: c.code, controller: c.controller, location: c.location, sequence: c.sequence, amount: c.amount, label: `${locLabel(c)} [${values(c).join('/')}]`, secret: secretFor(c) })),
          makeResponse: (indicies) => ({ type: R.SELECT_SUM, indicies }),
        };
        p.prompt = `Wähle Karten mit der Summe ${m.amount}`;
        break;
      }
      case T.SELECT_UNSELECT_CARD: {
        p.kind = 'select_unselect_card';
        p.selectedCount = m.unselect_cards.length;
        m.select_cards.forEach((c, i) => p.actions.push(act('select', `Auswählen: ${locLabel(c)}`, { type: R.SELECT_UNSELECT_CARD, index: i }, { secret: secretFor(c), code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        m.unselect_cards.forEach((c, i) => p.actions.push(act('unselect', `Abwählen: ${locLabel(c)}`, { type: R.SELECT_UNSELECT_CARD, index: m.select_cards.length + i }, { secret: secretFor(c), code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        if (m.can_finish) p.actions.push(act('finish', 'Auswahl bestätigen', { type: R.SELECT_UNSELECT_CARD, index: null }));
        else if (m.can_cancel) p.actions.push(act('cancel', 'Abbrechen', { type: R.SELECT_UNSELECT_CARD, index: null }));
        p.prompt = selectPrompt(m.min === m.max ? m.min : `${m.min}-${m.max}`, m.max === 1 ? 'Karte' : 'Karten');
        break;
      }
      case T.SELECT_PLACE:
      case T.SELECT_DISFIELD: {
        const isDis = m.type === T.SELECT_DISFIELD;
        p.kind = isDis ? 'select_disfield' : 'select_place';
        // field_mask: Bit = Zone NICHT verfügbar; Layout RELATIV zum Spieler,
        // der wählt: Block 0 = eigene Zonen, Block 1 = Gegner.
        // 16 Bit/Block: mzone seq0-4 (bit0-4), szone seq0-4 (bit8-12), field seq5 (bit13).
        // Die Antwort erwartet dagegen den absoluten Player.
        for (let block = 0; block < 2; block++) {
          const player = block === 0 ? m.player : 1 - m.player;
          for (const [location, base, seqs] of [[LOC.MZONE, 0, 5], [LOC.SZONE, 8, 6]]) {
            for (let seq = 0; seq < seqs; seq++) {
              const bit = block * 16 + base + seq;
              if (!(m.field_mask & (1 << bit))) {
                p.actions.push(act('place',
                  `${location === LOC.MZONE ? 'Monster' : seq === 5 ? 'Spielfeldzauber' : 'Z/F'} S${player + 1} Zone ${seq + 1}`,
                  { type: isDis ? R.SELECT_DISFIELD : R.SELECT_PLACE, places: [{ player, location, sequence: seq }] },
                  { player, location, sequence: seq, part: { player, location, sequence: seq } }));
              }
            }
          }
        }
        collect(p, m.count, (places) => ({ type: isDis ? R.SELECT_DISFIELD : R.SELECT_PLACE, places }));
        p.prompt = m.count > 1 ? `Wähle ${m.count} Zonen` : 'Wähle eine Zone';
        break;
      }
      case T.SELECT_COUNTER: {
        p.kind = 'select_counter';
        p.multi = {
          kind: 'select_counter', min: m.count, max: m.count, canCancel: false,
          // je Zählmarke eine Option, damit auch mehrere von derselben Karte wählbar sind
          options: m.cards.flatMap((c, card) => Array.from({ length: Math.min(c.count, m.count) }, () => ({ card, code: c.code, controller: c.controller, location: c.location, sequence: c.sequence, label: `Zählmarke von ${locLabel(c)}` })))
            .map((o, index) => ({ ...o, index })),
          valid: (picked) => picked.length === m.count,
          makeResponse: (indicies) => {
            const counters = m.cards.map(() => 0);
            for (const i of indicies) counters[p.multi.options[i].card]++;
            return { type: R.SELECT_COUNTER, counters };
          },
        };
        p.prompt = `Entferne ${m.count} Zählmarken`;
        break;
      }
      case T.SORT_CARD:
      case T.SORT_CHAIN:
        p.kind = 'sort_card';
        p.prompt = m.type === T.SORT_CARD ? 'Karten der Reihe nach antippen, die oberste zuerst' : 'Effekte in der gewünschten Reihenfolge antippen';
        p.actions.push(act('keep', 'Reihenfolge beibehalten', { type: R.SORT_CARD, order: null }));
        m.cards.forEach((c, i) => p.actions.push(act('sort', `Als Nächstes: ${name(c.code)}`, null, { code: c.code, part: i, secret: [0, 1].map((v) => v !== p.player) })));
        collect(p, m.cards.length, (picked) => {
          const order = m.cards.map((_, i) => picked.indexOf(i));
          // ocgcore-wasm 0.1.7 stellt der Reihenfolge ihre Länge voran, der Core erwartet nur die Plätze.
          // SELECT_PLACE schreibt dieselben Bytes ohne Vorsatz, in Dreiergruppen.
          const places = [];
          for (let i = 0; i < order.length; i += 3) places.push({ player: order[i], location: order[i + 1] ?? 0, sequence: order[i + 2] ?? 0 });
          return { type: R.SELECT_PLACE, places };
        });
        break;
      case T.ANNOUNCE_RACE:
        p.kind = 'announce_race';
        p.prompt = m.count > 1 ? `Nenne ${m.count} Monstertypen` : 'Nenne einen Monstertyp';
        RACE_DE.forEach((label, i) => {
          if (m.available & (1n << BigInt(i))) p.actions.push(act('announce', `Ansage: ${label}`, null, { part: 1n << BigInt(i) }));
        });
        collect(p, m.count, (races) => ({ type: R.ANNOUNCE_RACE, races }));
        break;
      case T.ANNOUNCE_ATTRIB:
        p.kind = 'announce_attrib';
        p.prompt = m.count > 1 ? `Nenne ${m.count} Eigenschaften` : 'Nenne eine Eigenschaft';
        ATTRIBUTE_DE.forEach((label, i) => {
          if (m.available & (1 << i)) p.actions.push(act('announce', `Ansage: ${label}`, null, { part: 1 << i }));
        });
        collect(p, m.count, (attributes) => ({ type: R.ANNOUNCE_ATTRIB, attributes }));
        break;
      case T.ANNOUNCE_NUMBER:
        p.kind = 'announce_number';
        p.prompt = 'Nenne eine Zahl';
        m.options.forEach((o, i) => p.actions.push(act('announce', `Ansage: ${o}`, { type: R.ANNOUNCE_NUMBER, value: i }))); // value = Index, nicht die Zahl
        break;
      case T.ANNOUNCE_CARD: {
        p.kind = 'announce_card';
        // Spielmarken und Bildvarianten haben keinen eigenen Kartennamen
        const matches = Object.values(cards).filter((c) => !(c.type & 0x4000) && !cards[c.alias] &&
          ocg.cardMatchesOpcode({ ...c, race: BigInt(c.race) }, m.opcodes));
        matches.forEach((c) => p.actions.push(act('announce', `Ansage: ${shown(c)}`, { type: R.ANNOUNCE_CARD, card: c.code }, { code: c.code })));
        if (!p.actions.length) p.actions.push(act('announce', 'Ansage (keine passende Karte)', { type: R.ANNOUNCE_CARD, card: 0 }));
        break;
      }
      case T.ROCK_PAPER_SCISSORS:
        p.kind = 'rps';
        p.actions.push(act('rps', 'Stein', { type: R.ROCK_PAPER_SCISSORS, value: 2 }));
        break;
      default:
        p.kind = `unknown_${m.type}`;
        pushLog(`[wrapper] nicht behandelte Auswahlnachricht: type=${m.type}`);
        break;
    }
    return p;
  }

  const SELECT_TYPES = new Set([
    OcgMessageType.SELECT_BATTLECMD, OcgMessageType.SELECT_IDLECMD,
    OcgMessageType.SELECT_EFFECTYN, OcgMessageType.SELECT_YESNO,
    OcgMessageType.SELECT_OPTION, OcgMessageType.SELECT_CARD,
    OcgMessageType.SELECT_CHAIN, OcgMessageType.SELECT_PLACE,
    OcgMessageType.SELECT_POSITION, OcgMessageType.SELECT_TRIBUTE,
    OcgMessageType.SORT_CHAIN, OcgMessageType.SELECT_COUNTER,
    OcgMessageType.SELECT_SUM, OcgMessageType.SELECT_DISFIELD,
    OcgMessageType.SORT_CARD, OcgMessageType.SELECT_UNSELECT_CARD,
    OcgMessageType.ANNOUNCE_RACE, OcgMessageType.ANNOUNCE_ATTRIB,
    OcgMessageType.ANNOUNCE_CARD, OcgMessageType.ANNOUNCE_NUMBER,
    OcgMessageType.ROCK_PAPER_SCISSORS,
  ]);

  // 2010 ist das Abwerfen auf 6 Handkarten die letzte Handlung des Zugs: Es lässt keine
  // Reaktionen zu. Nur auf Pflicht-Auslöser dürfen Konterfallen und annullierende Effekte folgen.
  const mayAnswerDiscard = (a) => {
    const c = cards[a.code];
    if (!c) return false;
    if ((c.type & 0x100004) === 0x100004) return true;
    return /CATEGORY_(NEGATE|DISABLE)\b/.test(scripts[`c${a.code}.lua`] ?? scripts[`c${c.alias}.lua`] ?? '');
  };
  function endDiscardAnswer(p) {
    if (!duel._endDiscard) return null;
    if (p.kind === 'select_effectyn' && !duel._chain) return p.actions.find((a) => a.kind === 'no').response;
    const pass = p.kind === 'select_chain' && p.actions.find((a) => a.kind === 'pass');
    if (!pass) return null;
    p.actions = p.actions.filter((a) => a === pass || (duel._chain && mayAnswerDiscard(a)));
    return p.actions.length === 1 ? pass.response : null;
  }

  duel.advance = () => {
    const prevPending = duel.pending;
    duel.pending = null;
    for (let guard = 0; guard < 10000; guard++) {
      const status = lib.duelProcess(handle);
      const messages = lib.duelGetMessage(handle);
      let selectMsg = null;
      for (const m of messages) {
        handleMessage(m);
        if (SELECT_TYPES.has(m.type)) selectMsg = m;
      }
      if (duel.ended || status === OcgProcessResult.END) { duel.ended = true; duel.pending = null; return null; }
      if (status === OcgProcessResult.CONTINUE) continue;
      // WAITING
      if (!selectMsg) {
        // RETRY: Der Core verlangt dieselbe Auswahl erneut, ohne sie nochmals zu senden
        if (prevPending) { duel.pending = prevPending; return duel.pending; }
        pushLog('[wrapper] WAITING ohne Auswahlnachricht'); return null;
      }
      duel.pending = enumeratePending(selectMsg);
      duel._hint = null; // gilt nur für die nächste Auswahl
      if (guardLoop(duel.pending)) return endLoop();
      const skip = endDiscardAnswer(duel.pending);
      if (skip) { lib.duelSetResponse(handle, skip); duel.pending = null; continue; }
      return duel.pending;
    }
    return endLoop();
  };

  duel.respond = (choice) => {
    const p = duel.pending;
    if (!p) throw new Error('keine ausstehende Aktion');
    let response, label, perViewer, part;
    if (choice.cancel && p.multi?.cancelResponse) {
      response = p.multi.cancelResponse; label = 'Abbrechen';
    } else if (choice.selection && p.multi) {
      response = p.multi.makeResponse(choice.selection);
      const line = (viewer) => 'Auswahl: ' + choice.selection.map((i) => {
        const o = p.multi.options[i];
        return o?.secret?.[viewer] ? secretLabel(o) : o?.label ?? i;
      }).join(', ');
      label = line(); perViewer = [line(0), line(1)];
    } else {
      const a = p.actions.find((x) => x.id === choice.actionId);
      if (!a) throw new Error(`ungültige Aktion ${choice.actionId}`);
      response = a.response; label = a.label; part = a.part;
      if (loop.key && !['pass', 'to_bp', 'to_m2', 'to_ep'].includes(a.kind)) {
        const { used } = loop.seen.get(loop.key);
        used.set(actionKey(a), (used.get(actionKey(a)) ?? 0) + 1);
      }
      const hidden = { monster_set: 'Monster setzen: verdeckte Karte', spell_set: 'Setzen: verdeckte Karte' }[a.kind];
      if (hidden) perViewer = [0, 1].map((viewer) => (viewer === p.player ? label : hidden));
      else if (a.kind === 'sort') perViewer = a.secret.map((secret) => (secret ? 'Als Nächstes: verdeckte Karte' : label));
      else if (a.secret) perViewer = a.secret.map((secret) => (secret ? `${a.kind === 'select' ? 'Auswählen' : 'Abwählen'}: ${secretLabel(a)}` : label));
    }
    const line = (text) => `S${p.player + 1} ▸ ${text}`;
    pushLog(line(label), perViewer?.map(line));
    if (part !== undefined) {
      p.collect.parts.push(part);
      p.actions = p.actions.filter((a) => a.part !== part && a.kind !== 'keep');
      if (--p.collect.left > 0 && p.actions.length) return p;
      response = p.collect.merge(p.collect.parts);
    }
    lib.duelSetResponse(handle, response);
    return duel.advance();
  };

  duel.state = (viewer = 0) => {
    // HINWEIS: OcgQueryFlags.TYPE bringt den Parser von ocgcore-wasm 0.1.7 durcheinander (eof/
    // Versatz, in Node bestätigt): Den type nehmen wir aus der Karten-DB.
    const flagsQ = OcgQueryFlags.CODE | OcgQueryFlags.POSITION |
      OcgQueryFlags.ATTACK | OcgQueryFlags.DEFENSE | OcgQueryFlags.LEVEL;
    const queryLoc = (controller, location) => {
      try { return lib.duelQueryLocation(handle, { flags: flagsQ, controller, location }); }
      catch (e) { if (!duel._queryWarned) { duel._queryWarned = true; pushLog(`[wrapper] duelQueryLocation fehlgeschlagen loc=${location}: ${e.message}`); } return []; }
    };
    const decorate = (q, controller, location, sequence) => {
      if (!q || !q.code) return null;
      const hidden = controller !== viewer &&
        (location === LOC.HAND || location === LOC.EXTRA || location === LOC.DECK || ((q.position & 10) !== 0 && (location === LOC.MZONE || location === LOC.SZONE)));
      return {
        code: hidden ? null : q.code,
        name: hidden ? 'Verdeckte Karte' : name(q.code),
        position: q.position,
        attack: hidden ? null : q.attack, defense: hidden ? null : q.defense,
        level: hidden ? null : q.level || cards[q.code]?.level, type: hidden ? null : cards[q.code]?.type, controller, location, sequence,
      };
    };
    const players = [0, 1].map((controller) => ({
      lp: duel.lp[controller],
      hand: queryLoc(controller, LOC.HAND).map((q, i) => decorate(q, controller, LOC.HAND, i)).filter(Boolean),
      monsters: queryLoc(controller, LOC.MZONE).slice(0, 5).map((q, i) => decorate(q, controller, LOC.MZONE, i)),
      spells: queryLoc(controller, LOC.SZONE).slice(0, 6).map((q, i) => decorate(q, controller, LOC.SZONE, i)),
      grave: queryLoc(controller, LOC.GRAVE).map((q, i) => decorate(q, controller, LOC.GRAVE, i)).filter(Boolean),
      banished: queryLoc(controller, LOC.REMOVED).map((q, i) => decorate(q, controller, LOC.REMOVED, i)).filter(Boolean),
      extra: queryLoc(controller, LOC.EXTRA).map((q, i) => decorate(q, controller, LOC.EXTRA, i)).filter(Boolean),
      deckCount: lib.duelQueryCount(handle, controller, LOC.DECK),
      extraCount: lib.duelQueryCount(handle, controller, LOC.EXTRA),
    }));
    let chain = [];
    try { chain = lib.duelQueryField(handle).chain.map((c) => ({ code: c.code, name: name(c.code), controller: c.controller })); } catch { /* fine */ }
    return {
      lp: [...duel.lp], turn: duel.turn, turnPlayer: duel.turnPlayer,
      phase: duel.phase, phaseName: PHASE_DE[duel.phase] ?? '',
      winner: duel.winner, ended: duel.ended, players, chain,
      pending: duel.pending, cardInfo: cards,
    };
  };

  // Protokoll aus Sicht eines Spielers: verdeckte Karten des Gegners bleiben ungenannt
  duel.logFor = (viewer) => log.map((line, i) => views[i]?.[viewer] ?? line);

  duel.drainEvents = () => { const ev = duel.events; duel.events = []; return ev; };

  duel.botStep = () => {
    if (!duel.pending) return null;
    // Der Bot bekommt verdeckte Karten des Gegners ohne Code, wie ein Mensch
    const p = duel.pending, blind = (o) => (o.secret?.[p.player] ? { ...o, code: null } : o);
    const view = { ...p, actions: p.actions.map(blind), multi: p.multi && { ...p.multi, options: p.multi.options.map(blind) } };
    let choice = botChoose(view, duel.state(p.player));
    // Erfüllt die Wahl die Vorgabe nicht (z. B. genaue Summe), die kleinste gültige nehmen
    if (choice.selection && !p.multi.valid(choice.selection)) {
      const n = Math.min(p.multi.options.length, 14);
      const subsets = Array.from({ length: 1 << n }, (_, mask) => Array.from({ length: n }, (_, i) => i).filter((i) => mask & (1 << i)));
      const selection = subsets.sort((a, b) => a.length - b.length).find((s) => p.multi.valid(s));
      if (selection) choice = { selection };
    }
    return duel.respond(choice);
  };

  duel.destroy = () => lib.destroyDuel(handle);
  duel.advance();
  return duel;
}
