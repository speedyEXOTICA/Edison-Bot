// Edison-Wrapper (Master Rule 1) um ocgcore-wasm (Sync-Build, kein JSPI).
// In Browser und Node nutzbar: Der Aufrufer übergibt den Namespace des Pakets
// ocgcore-wasm und die vorgeladenen Daten (cards/scripts/decks/banlist JSON).
// API: createEdisonDuel(...) -> { advance, respond, botStep, state, pending, log, destroy }
//       validateDeck(deck, cards, banlist) -> {ok, errors[]}
import { botChoose, withBotMemory } from './bot.js';
import { think } from './profi.js';
import '../../app/sprache.js'; // stellt globalThis.EdisonSprache bereit

const { t: tr } = globalThis.EdisonSprache;
const english = () => globalThis.EdisonSprache.lang === 'en';
const translated = (table) => Object.fromEntries(Object.entries(table).map(([k, v]) => [k, tr(v)]));

export const EDISON_FLAGS_NOTE =
  'MODE_MR1 (obsolete_ignition=Ignition Priority, first_turn_draw, one_faceup_field, ' +
  'return_to_deck_triggers, spsummon_once_old_negate, cannot_summon_oath_old) ' +
  '| TCG_SEGOC_NONPUBLIC | TCG_SEGOC_FIRSTTRIGGER';

// Anzeigename: deutsch, falls geladen (nameDe), sonst englisch
const shown = (card) => card?.nameDe ?? card?.name;

const LOC = { DECK: 1, HAND: 2, MZONE: 4, SZONE: 8, GRAVE: 16, REMOVED: 32, EXTRA: 64 };
const LOC_NAME = translated({ 1: 'Deck', 2: 'Hand', 4: 'Monsterzone', 8: 'Z/F-Zone', 16: 'Friedhof', 32: 'verbannt', 64: 'Extra' });
const PHASE_NAME = { 1: 'Draw Phase', 2: 'Standby Phase', 4: 'Main Phase 1', 8: 'Battle Phase', 16: 'Battle Step', 32: 'Damage Step', 64: 'Damage Calculation', 128: 'End Step', 256: 'Main Phase 2', 512: 'End Phase' };
// Zeitpunkte im Damage Step: Der Core nennt sie vor jedem Fenster (HINT_EVENT mit den Systemtexten 40 bis 45)
const DAMAGE_WINDOW = { 40: 'start', 41: 'before', 42: 'calc', 43: 'after', 44: 'end', 45: 'after' };
const WINDOW_NAME = translated({ start: 'Beginn Damage Step', before: 'Vor Berechnung', calc: 'Schadensberechnung', after: 'Nach Berechnung', end: 'Ende Damage Step' });
const POS_NAME = translated({ 1: 'offene Angriffsposition', 2: 'verdeckte Angriffsposition', 4: 'offene Verteidigungsposition', 8: 'verdeckte Verteidigungsposition' });

const RACE_NAME = ['Krieger', 'Hexer', 'Fee', 'Unterweltler', 'Zombie', 'Maschine', 'Aqua', 'Pyro', 'Fels', 'Geflügeltes Ungeheuer',
  'Pflanze', 'Insekt', 'Donner', 'Drache', 'Ungeheuer', 'Ungeheuer-Krieger', 'Dinosaurier', 'Fisch', 'Seeschlange', 'Reptil', 'Psi', 'Göttliches Ungeheuer'].map((v) => tr(v));
const ATTRIBUTE_NAME = ['ERDE', 'WASSER', 'FEUER', 'WIND', 'LICHT', 'FINSTERNIS', 'GÖTTLICH'].map((v) => tr(v));
// Systemtexte des Cores (Nummern ohne Karte), Bedeutung aus den Kartenskripten
const SYSTEM_TEXT = translated({
  70: 'Monsterkarte', 71: 'Zauberkarte', 72: 'Fallenkarte', 94: 'Diesen Effekt jetzt verwenden?',
  96: 'Diesen Effekt anstelle der Zerstörung verwenden?', 98: 'Einen Effekt verwenden, der die Kosten ersetzt?',
  573: 'Der Hand hinzufügen', 1213: 'Ja', 1214: 'Nein',
});
// HINTMSG_* aus constant.lua: wofür gerade gewählt wird
const PURPOSE = translated({
  500: 'als Tribut', 501: 'zum Abwerfen', 502: 'zum Zerstören', 503: 'zum Verbannen', 504: 'für den Friedhof',
  505: 'zum Zurückgeben auf die Hand', 506: 'für die Hand', 507: 'für das Deck', 508: 'zum Beschwören',
  509: 'für die Spezialbeschwörung', 510: 'zum Setzen', 511: 'als Fusionsmaterial', 512: 'als Synchromaterial',
  518: 'zum Ausrüsten', 520: 'für den Kontrollwechsel', 521: 'als Ersatz für die Zerstörung', 526: 'zum Vorzeigen',
  527: 'für das Spielfeld', 528: 'für die Positionsänderung', 531: 'als Tribut', 549: 'als Angriffsziel', 551: 'als Ziel', 575: 'zum Annullieren',
});

export function validateDeck(deck, cards, banlist) {
  const errors = [];
  if (!deck || !Array.isArray(deck.main) || !Array.isArray(deck.extra)) return { ok: false, errors: [tr('fehlerhaftes Deck')] };
  if (deck.main.length < 40 || deck.main.length > 60) errors.push(`Main ${deck.main.length} (40-60)`);
  if (deck.extra.length > 15) errors.push(`Extra ${deck.extra.length} (max. 15)`);
  const counts = {};
  const side = deck.side || [];
  if (side.length > 15) errors.push(`Side ${side.length} (max. 15)`);
  // Kopien zählen über Main, Extra und Side zusammen
  for (const code of [...deck.main, ...deck.extra, ...side]) {
    counts[code] = (counts[code] || 0) + 1;
    const card = cards[code];
    if (!card) { errors.push(tr('unbekannter Passcode {0}', code)); continue; }
  }
  for (const code of new Set(deck.main)) {
    if (cards[code]?.type & (64 | 8192)) errors.push(tr('Fusion oder Synchro im Main Deck: {0}', shown(cards[code])));
  }
  for (const code of deck.extra) {
    const card = cards[code];
    if (card && !(card.type & (64 | 8192))) errors.push(tr('im Extra Deck, aber weder Fusion noch Synchro: {0}', shown(card)));
  }
  for (const [code, qty] of Object.entries(counts)) {
    const limit = banlist[code] ?? 3;
    if (qty > limit) errors.push(tr('{0}: {1} Kopien, Edison-Limit {2}', shown(cards[code]) ?? code, qty, limit));
  }
  return { ok: errors.length === 0, errors };
}

// Protokollzeilen und Beschriftungen für die Anzeige: "Du/Bot" statt "S1/S2", ohne Ladezeilen der Engine
const VERBS_DE = { zieht: 'ziehst', erhält: 'erhältst', zahlt: 'zahlst', beschwört: 'beschwörst', setzt: 'setzt', deklariert: 'deklarierst' };
export function forViewer(text, viewer) {
  const me = `S${viewer + 1}`;
  if (english()) return text
    .replace(/^— Turn (\d+): Player (\d) —$/, (_, turn, n) => `— Turn ${turn}: ${+n === viewer + 1 ? 'You' : 'Bot'} —`)
    .replace(/^Duel over: winner is S(\d).*$/, (_, n) => `Duel over: ${+n === viewer + 1 ? 'you win' : 'the bot wins'}`)
    .replace(/^(S[12]) (draw|take|gain|pay|set|declare|(?:Normal|Special|Flip) Summon)s\b/, (_, who, verb) => (who === me ? `You ${verb}` : `Bot ${verb}s`))
    .replace(/ (S[12])\)/g, (_, who) => (who === me ? ', you)' : ', Bot)'))
    .replace(/\((S[12])\)/g, (_, who) => (who === me ? '(you)' : '(Bot)'))
    .replace(/\bS[12]\b/g, (who) => (who === me ? 'You' : 'Bot'));
  return text
    .replace(/^— Zug (\d+): Spieler (\d) —$/, (_, turn, n) => `— Zug ${turn}: ${+n === viewer + 1 ? 'Du' : 'Bot'} —`)
    .replace(/^Duellende: Sieger ist S(\d).*$/, (_, n) => `Duellende: ${+n === viewer + 1 ? 'Du gewinnst' : 'Der Bot gewinnt'}`)
    .replace(/^(S[12]) (\p{L}+)/u, (all, who, verb) => (VERBS_DE[verb] ? `${who === me ? `Du ${VERBS_DE[verb]}` : `Bot ${verb}`}` : all))
    .replace(/ (S[12])\)/g, (_, who) => (who === me ? ', du)' : ', Bot)'))
    .replace(/\((S[12])\)/g, (_, who) => (who === me ? '(du)' : '(Bot)'))
    .replace(/\bS[12]\b/g, (who) => (who === me ? 'Du' : 'Bot'));
}
export const displayLog = (lines, viewer) => lines.filter((l) => !l.startsWith('[core] loadScript')).map((l) => forViewer(l, viewer));

// level: 'leicht' (feste Regeln je Karte) oder 'profi' (rechnet Züge in einer Kopie des Duells voraus, profi.js).
// meta: bekannte Decks des Formats, damit „Profi“ aus offenen Karten auf verdeckte schließen kann.
// mirrorOf: nur intern, legt die Rechenkopie eines laufenden Duells an.
export async function createEdisonDuel({ ocg, cards, scripts, deckA, deckB, seed, onLog, setup = [], startingLP = 8000, level = 'leicht', meta = [], mirrorOf = null }) {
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
  const pushLog = mirrorOf ? () => {} : (line, perViewer) => { if (perViewer) views[log.length] = perViewer; log.push(line); onLog?.(line); };
  const pushEvent = mirrorOf ? () => {} : (ev) => { duel.events.push(ev); };
  const name = (code) => shown(cards[code]) ?? `#${code}`;

  const flags = OcgDuelMode.MODE_MR1 | OcgDuelMode.SIX_STEP_BATLLE_STEP |
    OcgDuelMode.TCG_SEGOC_NONPUBLIC | OcgDuelMode.TCG_SEGOC_FIRSTTRIGGER |
    OcgDuelMode.ZERO_ATK_DESTROYED |            // 0 ATK gegen 0 ATK: beide werden zerstört
    OcgDuelMode.TRIGGER_WHEN_PRIVATE_KNOWLEDGE; // Auslöser gelten auch, wenn die Karte inzwischen woanders ist
  const s = seed ?? [BigInt(Date.now()), 0x9e3779b97f4a7c15n, 0xbf58476d1ce4e5b9n, 0x94d049bb133111ebn];
  const core = lib[ocg.OcgCoreInternal].module; // für die Rechenkopie: Speicher des Cores
  const callbacks = {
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
  };
  const handle = mirrorOf?.handle ?? lib.createDuel({
    flags,
    seed: s,
    team1: { startingLP, startingDrawCount: 5, drawCountPerTurn: 1 },
    team2: { startingLP, startingDrawCount: 5, drawCountPerTurn: 1 },
    ...callbacks,
  });
  if (mirrorOf) lib[ocg.OcgCoreInternal].callbacks.set(1, callbacks); // Nummer des ersten Duells in einem Core
  if (!handle) throw new Error('createDuel fehlgeschlagen');
  // Der Core lädt die Utilities NICHT selbst: Ohne constant+utility schlagen die
  // Kartenskripte fehl (GetID nil) und die Karten bleiben ohne Effekt. utility.lua
  // lädt seinerseits proc_*.lua usw. über den scriptReader.
  for (const name of mirrorOf ? [] : ['constant.lua', 'utility.lua', 'edison-rules.lua']) {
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
  if (!mirrorOf) { addDeck(0, deckA); addDeck(1, deckB); }
  // nur für Tests (wie startingLP): Karten vor dem Start direkt auf Feld/Hand/Friedhof legen
  for (const { code, controller, location, sequence, position } of setup) {
    lib.duelNewCard(handle, { team: controller, duelist: 0, code, controller, location, sequence, position });
  }
  // Zufallsgenerator des Cores im Speicher: Dort steht jetzt noch der Startwert
  const rngAt = mirrorOf ? mirrorOf.rngAt : (() => {
    const words = new BigUint64Array(core.HEAPU8.buffer, 0, core.HEAPU8.length >> 3);
    for (let i = words.indexOf(s[0]); i >= 0; i = words.indexOf(s[0], i + 1)) if (s.every((v, k) => words[i + k] === v)) return i * 8;
    return null;
  })();
  if (!mirrorOf) lib.startDuel(handle);

  const duel = {
    log, missingScripts, missingCards, requestedScripts,
    lp: [startingLP, startingLP], turn: 0, turnPlayer: 0, phase: 0,
    winner: null, winReason: null, pending: null, ended: false, events: [],
    coreVersion: lib.getVersion(), flags,
    seed: s, choices: [], // Startwert und alle Antworten: damit lässt sich das Duell genau nachspielen
    _hint: null, _actionSeq: 0, _chain: 0, _endDiscard: false,
    damageWindow: null, _target: null, // Zeitpunkt im Damage Step und angegriffenes Monster
    // Letztes Ereignis, auf das man antworten kann; die Nummer zählt für jeden Angriff,
    // jede Beschwörung und jedes Kettenglied weiter
    moment: { id: 0, kind: null, player: null },
    level, botMemory: { turnKey: null, lastAttack: {}, lastSummon: {}, activations: {} }, // Gedächtnis von „Profi“
  };
  const mark = (kind, player) => { duel.moment = { id: duel.moment.id + 1, kind, player }; };
  const endAttack = () => { if (duel.moment.kind === 'attack') duel.moment = { ...duel.moment, kind: null }; };

  // Karten, die ein Spieler gerade vorgezeigt bekam; gilt bis zum Ende der Kette oder Phase
  const revealed = [new Set(), new Set()];
  const cardKey = (c) => `${c.controller}:${c.location}:${c.code}`;
  const forgetRevealed = () => revealed.forEach((r) => r.clear());
  // [Spieler 1, Spieler 2]: Darf der Spieler diese Karte nicht kennen?
  const secretFor = (c) => [0, 1].map((viewer) => {
    if (c.controller === viewer || revealed[viewer].has(cardKey(c))) return false;
    if ([LOC.HAND, LOC.DECK, LOC.EXTRA].includes(c.location)) return true;
    if (![LOC.MZONE, LOC.SZONE, LOC.REMOVED].includes(c.location)) return false; // hier kann sie verdeckt liegen
    const q = lib.duelQueryLocation(handle, { flags: OcgQueryFlags.CODE | OcgQueryFlags.POSITION, controller: c.controller, location: c.location });
    return ((q[c.sequence]?.position ?? 0) & 10) !== 0;
  });
  const secretLabel = (c) => tr('verdeckte Karte ({0} S{1})', LOC_NAME[c.location] ?? c.location, c.controller + 1);

  // everyone: beide Spieler sehen die Karten, sonst nur player und der Besitzer
  function confirmCards(m, everyone) {
    const sees = (viewer, c) => everyone || viewer === m.player || viewer === c.controller;
    for (const c of m.cards) for (const viewer of [0, 1]) if (sees(viewer, c)) revealed[viewer].add(cardKey(c));
    const line = (viewer) => tr('Vorgezeigt: {0}', m.cards.map((c) => (viewer == null || sees(viewer, c) ? name(c.code) : tr('verdeckte Karte'))).join(', '));
    if (m.cards.length) pushLog(line(), [line(0), line(1)]);
    pushEvent({ kind: 'confirm', player: m.player, cards: m.cards, everyone });
  }

  const GENERIC = english() ? 'Effect' : 'Effekt';
  function describeDescription(desc, inEnglish = false) {
    // aux.Stringid(code, i) = (code << 20) | i -> strings[i] aus der CDB
    const d = BigInt(desc);
    const code = Number(d >> 20n), idx = Number(d & 0xfffffn);
    const card = cards[code];
    if (card?.strings?.[idx]) return (!inEnglish && card.stringsDe?.[idx]) || card.strings[idx];
    if (card) return tr('Effekt von {0}', shown(card));
    return SYSTEM_TEXT[d] ?? GENERIC;
  }
  // Zusatz nur, wenn der Text mehr sagt als „Effekt“
  const isGeneric = (text) => text === GENERIC || text.startsWith(tr('Effekt von {0}', ''));
  const withText = (label, desc, sep = ': ') => {
    const text = describeDescription(desc);
    return isGeneric(text) ? label : label + sep + text;
  };
  // Der Core schickt vor einer Auswahl einen Hinweis, wofür sie ist
  function selectPrompt(count, noun) {
    const hint = duel._hint; duel._hint = null;
    const plain = tr('Wähle {0} {1}', count, noun);
    if (hint == null) return plain;
    if (PURPOSE[hint]) return `${plain} ${PURPOSE[hint]}`;
    const text = hint >= 1n << 20n ? describeDescription(hint) : '';
    return text && !isGeneric(text) ? text : plain;
  }

  function handleMessage(m) {
    const T = OcgMessageType;
    switch (m.type) {
      case T.NEW_TURN: duel._endDiscard = false; duel.turn++; duel.turnPlayer = m.player; pushLog(tr('— Zug {0}: Spieler {1} —', duel.turn, m.player + 1)); pushEvent({kind:'new_turn',player:m.player,turn:duel.turn}); break;
      case T.NEW_PHASE: forgetRevealed(); endAttack(); duel.damageWindow = null; duel.phase = m.phase; pushLog(`[${PHASE_NAME[m.phase] ?? m.phase}]`); pushEvent({kind:'new_phase',phase:m.phase,phaseName:PHASE_NAME[m.phase]??''}); break;
      case T.DRAW: pushLog(tr(m.drawn.length === 1 ? 'S{0} zieht {1} Karte' : 'S{0} zieht {1} Karten', m.player + 1, m.drawn.length)); pushEvent({kind:'draw',player:m.player,codes:m.drawn.map(d=>d.code)}); break;
      case T.LPUPDATE: { const from=duel.lp[m.player]; duel.lp[m.player] = m.lp; pushLog(`LP S${m.player + 1}: ${m.lp}`); pushEvent({kind:'lp',player:m.player,from,to:m.lp}); } break;
      case T.DAMAGE: { const from=duel.lp[m.player]; duel.lp[m.player] = Math.max(0, from - m.amount); pushLog(tr('S{0} erhält {1} Schaden (LP {2})', m.player + 1, m.amount, duel.lp[m.player])); pushEvent({kind:'damage',player:m.player,amount:m.amount,from,to:duel.lp[m.player]}); } break;
      case T.RECOVER: { const from=duel.lp[m.player]; duel.lp[m.player] += m.amount; pushLog(tr('S{0} erhält {1} LP zurück (LP {2})', m.player + 1, m.amount, duel.lp[m.player])); pushEvent({kind:'recover',player:m.player,amount:m.amount,from,to:duel.lp[m.player]}); } break;
      case T.PAY_LPCOST: { const from=duel.lp[m.player]; duel.lp[m.player] = Math.max(0, from - m.amount); pushLog(tr('S{0} zahlt {1} LP (LP {2})', m.player + 1, m.amount, duel.lp[m.player])); pushEvent({kind:'pay_lp',player:m.player,amount:m.amount,from,to:duel.lp[m.player]}); } break;
      case T.SUMMONING: mark('summon', m.controller); pushLog(tr('S{0} beschwört {1} als Normalbeschwörung', m.controller + 1, name(m.code))); pushEvent({kind:'summon',code:m.code,controller:m.controller,location:m.location,sequence:m.sequence,position:m.position}); break;
      case T.SPSUMMONING: mark('summon', m.controller); pushLog(tr('S{0} beschwört {1} als Spezialbeschwörung', m.controller + 1, name(m.code))); pushEvent({kind:'spsummon',code:m.code,controller:m.controller,location:m.location,sequence:m.sequence,position:m.position}); break;
      case T.FLIPSUMMONING: mark('summon', m.controller); pushLog(tr('S{0} beschwört {1} als Flippbeschwörung', m.controller + 1, name(m.code))); pushEvent({kind:'flipsummon',code:m.code,controller:m.controller,location:m.location,sequence:m.sequence,position:m.position}); break;
      case T.SET: pushLog(tr('S{0} setzt eine Karte ({1})', m.controller + 1, LOC_NAME[m.location] ?? m.location)); pushEvent({kind:'set',code:m.code,controller:m.controller,location:m.location,sequence:m.sequence,position:m.position}); break;
      case T.CHAIN_END: forgetRevealed(); duel._chain = 0; break;
      case T.CHAINING: duel._chain = m.chain_size; duel.moment = { ...duel.moment, id: duel.moment.id + 1 }; pushLog(tr('Kette {0}: {1} (S{2})', m.chain_size, name(m.code), m.controller + 1)); pushEvent({kind:'chaining',code:m.code,controller:m.controller,location:m.location,sequence:m.sequence,chainSize:m.chain_size}); break;
      case T.CHAIN_SOLVING: pushLog(tr('Auflösung von Kettenglied {0}', m.chain_size)); pushEvent({kind:'chain_solving',chainSize:m.chain_size}); break;
      case T.CHAIN_NEGATED: pushLog(tr('Kettenglied {0} annulliert', m.chain_size)); pushEvent({kind:'chain_negated',chainSize:m.chain_size}); break;
      case T.ATTACK: mark('attack', m.card.controller); duel._target = m.target; pushLog(tr(m.target ? 'S{0} deklariert einen Angriff' : 'S{0} deklariert einen direkten Angriff', m.card.controller + 1)); pushEvent({kind:'attack',card:m.card,target:m.target}); break;
      case T.DAMAGE_STEP_START: case T.ATTACK_DISABLED: endAttack(); break;
      case T.DAMAGE_STEP_END: duel.damageWindow = null; break;
      case T.BATTLE: pushLog(tr('Kampf: ATK {0} vs {1}', m.card.attack, m.target?.location ? `ATK/DEF ${m.target.attack}/${m.target.defense}` : tr('direkt'))); pushEvent({kind:'battle',card:m.card,target:m.target}); break;
      case T.MOVE: if ((m.reason & 0x4500) === 0x4500) duel._endDiscard = true; // Regel + Abwerfen + Anpassen: Handlimit
        if (m.to.location === LOC.GRAVE && m.from.location !== LOC.GRAVE) pushLog(tr('{0} wird auf den Friedhof gelegt', name(m.card))); pushEvent({kind:'move',code:m.card,from:m.from,to:m.to,reason:m.reason}); break;
      case T.POS_CHANGE: pushEvent({kind:'pos_change',code:m.code,controller:m.controller,location:m.location,sequence:m.sequence,prev:m.prev_position,position:m.position}); break;
      case T.CONFIRM_CARDS: confirmCards(m, false); break;
      case T.CONFIRM_DECKTOP: confirmCards(m, true); break;
      case T.TOSS_COIN: pushEvent({kind:'coin',player:m.player,results:m.results}); break;
      case T.TOSS_DICE: pushEvent({kind:'dice',player:m.player,results:m.results}); break;
      case T.HINT:
        if (m.hint_type === 3) duel._hint = m.hint; // 3 = HINT_SELECTMSG
        else if (m.hint_type === 1) duel.damageWindow = DAMAGE_WINDOW[m.hint] ?? duel.damageWindow; // 1 = HINT_EVENT
        break;
      case T.WIN:
        // Duellende: Der Core erzeugt weiter Fenster, solange der Client
        // antwortet, deshalb stoppen wir selbst beim ersten WIN.
        if (!duel.ended) { duel.winner = m.player; duel.winReason = m.reason; duel.ended = true; pushLog(m.player > 1 ? tr('Duellende: Unentschieden') : tr('Duellende: Sieger ist S{0} (reason {1})', m.player + 1, m.reason)); pushEvent({kind:'win',player:m.player,reason:m.reason}); }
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
    if (mirrorOf) return false; // die Rechenkopie begrenzt die Schritte selbst
    if (!['select_idlecmd', 'select_battlecmd', 'select_chain'].includes(p.kind)) return false;
    if (loop.turn !== duel.turn) { loop.turn = duel.turn; loop.seen.clear(); }
    loop.key = boardKey(p);
    const seen = loop.seen.get(loop.key) ?? { times: 0, used: new Map() };
    loop.seen.set(loop.key, seen);
    if (++seen.times > FORCED_LIMIT) return true;
    const blocked = p.raw.forced ? [] : p.actions.filter((a) => (seen.used.get(actionKey(a)) ?? 0) >= LOOP_LIMIT);
    if (blocked.length && blocked.length < p.actions.length) {
      p.actions = p.actions.filter((a) => !blocked.includes(a));
      if (!seen.told) for (const a of blocked) pushLog(tr('Endlosschleife: „{0}“ ist in diesem Spielstand nicht noch einmal erlaubt', a.label));
      seen.told = true;
    }
    return false;
  }
  function endLoop() {
    pushLog(tr('Endlosschleife, die kein Spieler beenden kann: Das Duell endet unentschieden'));
    duel.ended = true; duel.winner = 2; duel.pending = null;
    return null;
  }

  // Worauf eine Karte antwortet: 'attack', 'summon' oder 'other' (ein anderes Ereignis).
  // null heißt frei aktivierbar oder nur gegen eine Aktivierung.
  const responses = new Map();
  function respondsTo(code) {
    if (!responses.has(code)) {
      const lua = scripts[`c${code}.lua`] ?? scripts[`c${cards[code]?.alias}.lua`] ?? '';
      const events = lua.split('Effect.CreateEffect').slice(1)
        .filter((b) => /SetType\([^)]*EFFECT_TYPE_(ACTIVATE|QUICK_[OF])\b/.test(b))
        .flatMap((b) => [...b.matchAll(/SetCode\((EVENT_\w+)/g)].map((x) => x[1]));
      const some = (re) => events.some((e) => re.test(e));
      responses.set(code, some(/ATTACK_ANNOUNCE|BE_BATTLE_TARGET/) ? 'attack' : some(/SUMMON/) ? 'summon' :
        events.length && !some(/FREE_CHAIN|CHAINING|PHASE/) ? 'other' : null);
    }
    return responses.get(code);
  }

  function enumeratePending(m) {
    const T = OcgMessageType, R = OcgResponseType;
    const p = { player: m.player, kind: null, actions: [], multi: null, code: m.code ?? null, raw: m };
    const locLabel = (c) => `${name(c.code)} (${LOC_NAME[c.location] ?? c.location} S${c.controller + 1})`;
    switch (m.type) {
      case T.SELECT_IDLECMD: {
        p.kind = 'select_idlecmd';
        m.summons.forEach((c, i) => p.actions.push(act('summon', tr('Normalbeschwörung: {0}', name(c.code)), { type: R.SELECT_IDLECMD, action: SelectIdleCMDAction.SELECT_SUMMON, index: i }, { code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        m.special_summons.forEach((c, i) => p.actions.push(act('special_summon', tr('Spezialbeschwörung: {0}', name(c.code)), { type: R.SELECT_IDLECMD, action: SelectIdleCMDAction.SELECT_SPECIAL_SUMMON, index: i }, { code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        m.pos_changes.forEach((c, i) => p.actions.push(act('pos_change', tr('Position ändern: {0}', name(c.code)), { type: R.SELECT_IDLECMD, action: SelectIdleCMDAction.SELECT_POS_CHANGE, index: i }, { code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        m.monster_sets.forEach((c, i) => p.actions.push(act('monster_set', tr('Monster setzen: {0}', name(c.code)), { type: R.SELECT_IDLECMD, action: SelectIdleCMDAction.SELECT_MONSTER_SET, index: i }, { code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        m.spell_sets.forEach((c, i) => p.actions.push(act('spell_set', tr('Setzen: {0}', name(c.code)), { type: R.SELECT_IDLECMD, action: SelectIdleCMDAction.SELECT_SPELL_SET, index: i }, { code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        m.activates.forEach((c, i) => p.actions.push(act('activate', withText(tr('{0} aktivieren', name(c.code)), c.description), { type: R.SELECT_IDLECMD, action: SelectIdleCMDAction.SELECT_ACTIVATE, index: i }, { code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        if (m.to_bp) p.actions.push(act('to_bp', tr('Zur Battle Phase'), { type: R.SELECT_IDLECMD, action: SelectIdleCMDAction.TO_BP, index: null }));
        if (m.to_ep) p.actions.push(act('to_ep', tr('Zur End Phase'), { type: R.SELECT_IDLECMD, action: SelectIdleCMDAction.TO_EP, index: null }));
        break;
      }
      case T.SELECT_BATTLECMD: {
        p.kind = 'select_battlecmd';
        m.chains.forEach((c, i) => p.actions.push(act('chain', tr('{0} aktivieren', name(c.code)), { type: R.SELECT_BATTLECMD, action: SelectBattleCMDAction.SELECT_CHAIN, index: i }, { code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        m.attacks.forEach((c, i) => p.actions.push(act('attack', tr('Angriff mit {0}', name(c.code)) + (c.can_direct ? tr(' (direkt möglich)') : ''), { type: R.SELECT_BATTLECMD, action: SelectBattleCMDAction.SELECT_BATTLE, index: i }, { code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        if (m.to_m2) p.actions.push(act('to_m2', tr('Zur Main Phase 2'), { type: R.SELECT_BATTLECMD, action: SelectBattleCMDAction.TO_M2, index: null }));
        if (m.to_ep) p.actions.push(act('to_ep', tr('Zur End Phase'), { type: R.SELECT_BATTLECMD, action: SelectBattleCMDAction.TO_EP, index: null }));
        break;
      }
      case T.SELECT_CHAIN: {
        p.kind = 'select_chain';
        m.selects.forEach((c, i) => p.actions.push(act('chain', withText(tr('{0} anketten', name(c.code)), c.description), { type: R.SELECT_CHAIN, index: i }, { code: c.code, sequence: c.sequence, controller: c.controller, location: c.location, respondsTo: respondsTo(c.code) })));
        // 0x7f: eigene freiwillige Auslöser, die jetzt oder gar nicht aktiviert werden
        p.triggers = m.spe_count === 0x7f;
        // Fenster direkt nach der Angriffserklärung (TIMING_ATTACK), nicht der Rest des Battle Step
        p.attack = !!((m.hint_timing | m.hint_timing_other) & 0x1000);
        if (!m.forced) p.actions.push(act('pass', tr('Nicht antworten'), { type: R.SELECT_CHAIN, index: null }));
        break;
      }
      case T.SELECT_EFFECTYN:
        p.kind = 'select_effectyn';
        p.prompt = withText(tr('Effekt von {0} aktivieren?', name(m.code)), m.description, ' ');
        p.actions.push(act('yes', tr('Ja'), { type: R.SELECT_EFFECTYN, yes: true }, { code: m.code }));
        p.actions.push(act('no', tr('Nein'), { type: R.SELECT_EFFECTYN, yes: false }, { code: m.code }));
        break;
      case T.SELECT_YESNO:
        p.kind = 'select_yesno';
        p.prompt = describeDescription(m.description);
        p.actions.push(act('yes', tr('Ja'), { type: R.SELECT_YESNO, yes: true }));
        p.actions.push(act('no', tr('Nein'), { type: R.SELECT_YESNO, yes: false }));
        break;
      case T.SELECT_OPTION:
        p.kind = 'select_option';
        p.prompt = selectPrompt(1, tr('Effekt')).replace(tr('1 Effekt'), tr('einen Effekt'));
        m.options.forEach((o, i) => p.actions.push(act('option', describeDescription(o), { type: R.SELECT_OPTION, index: i }, { labelEn: describeDescription(o, true) })));
        break;
      case T.SELECT_POSITION:
        p.kind = 'select_position';
        p.prompt = tr('Position für {0}', name(m.code));
        [1, 2, 4, 8].filter((pos) => m.positions & pos)
          .forEach((pos) => p.actions.push(act('position', POS_NAME[pos], { type: R.SELECT_POSITION, position: pos }, { position: pos, code: m.code })));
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
        p.prompt = selectPrompt(m.min === m.max ? m.min : `${m.min}-${m.max}`, tr(m.max === 1 ? 'Karte' : 'Karten'));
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
        p.prompt = tr('Wähle Karten mit der Summe {0}', m.amount);
        break;
      }
      case T.SELECT_UNSELECT_CARD: {
        p.kind = 'select_unselect_card';
        p.selectedCount = m.unselect_cards.length;
        m.select_cards.forEach((c, i) => p.actions.push(act('select', tr('Auswählen: {0}', locLabel(c)), { type: R.SELECT_UNSELECT_CARD, index: i }, { secret: secretFor(c), code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        m.unselect_cards.forEach((c, i) => p.actions.push(act('unselect', tr('Abwählen: {0}', locLabel(c)), { type: R.SELECT_UNSELECT_CARD, index: m.select_cards.length + i }, { secret: secretFor(c), code: c.code, sequence: c.sequence, controller: c.controller, location: c.location })));
        if (m.can_finish) p.actions.push(act('finish', tr('Auswahl bestätigen'), { type: R.SELECT_UNSELECT_CARD, index: null }));
        else if (m.can_cancel) p.actions.push(act('cancel', tr('Abbrechen'), { type: R.SELECT_UNSELECT_CARD, index: null }));
        p.prompt = selectPrompt(m.min === m.max ? m.min : `${m.min}-${m.max}`, tr(m.max === 1 ? 'Karte' : 'Karten'));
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
                  tr(location === LOC.MZONE ? 'Monster S{0} Zone {1}' : seq === 5 ? 'Spielfeldzauber S{0} Zone {1}' : 'Z/F S{0} Zone {1}', player + 1, seq + 1),
                  { type: isDis ? R.SELECT_DISFIELD : R.SELECT_PLACE, places: [{ player, location, sequence: seq }] },
                  { player, location, sequence: seq, part: { player, location, sequence: seq } }));
              }
            }
          }
        }
        collect(p, m.count, (places) => ({ type: isDis ? R.SELECT_DISFIELD : R.SELECT_PLACE, places }));
        p.prompt = m.count > 1 ? tr('Wähle {0} Zonen', m.count) : tr('Wähle eine Zone');
        break;
      }
      case T.SELECT_COUNTER: {
        p.kind = 'select_counter';
        p.multi = {
          kind: 'select_counter', min: m.count, max: m.count, canCancel: false,
          // je Zählmarke eine Option, damit auch mehrere von derselben Karte wählbar sind
          options: m.cards.flatMap((c, card) => Array.from({ length: Math.min(c.count, m.count) }, () => ({ card, code: c.code, controller: c.controller, location: c.location, sequence: c.sequence, label: tr('Zählmarke von {0}', locLabel(c)) })))
            .map((o, index) => ({ ...o, index })),
          valid: (picked) => picked.length === m.count,
          makeResponse: (indicies) => {
            const counters = m.cards.map(() => 0);
            for (const i of indicies) counters[p.multi.options[i].card]++;
            return { type: R.SELECT_COUNTER, counters };
          },
        };
        p.prompt = tr('Entferne {0} Zählmarken', m.count);
        break;
      }
      case T.SORT_CARD:
      case T.SORT_CHAIN:
        p.kind = 'sort_card';
        p.deckTop = m.type === T.SORT_CARD; // sonst Effekte einer Kette
        p.prompt = m.type === T.SORT_CARD ? tr('Karten der Reihe nach antippen, die oberste zuerst') : tr('Effekte in der gewünschten Reihenfolge antippen');
        p.actions.push(act('keep', tr('Reihenfolge beibehalten'), { type: R.SORT_CARD, order: null }));
        m.cards.forEach((c, i) => p.actions.push(act('sort', tr('Als Nächstes: {0}', name(c.code)), null, { code: c.code, part: i, secret: [0, 1].map((v) => v !== p.player) })));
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
        p.prompt = m.count > 1 ? tr('Nenne {0} Monstertypen', m.count) : tr('Nenne einen Monstertyp');
        RACE_NAME.forEach((label, i) => {
          if (m.available & (1n << BigInt(i))) p.actions.push(act('announce', tr('Ansage: {0}', label), null, { part: 1n << BigInt(i) }));
        });
        collect(p, m.count, (races) => ({ type: R.ANNOUNCE_RACE, races }));
        break;
      case T.ANNOUNCE_ATTRIB:
        p.kind = 'announce_attrib';
        p.prompt = m.count > 1 ? tr('Nenne {0} Eigenschaften', m.count) : tr('Nenne eine Eigenschaft');
        ATTRIBUTE_NAME.forEach((label, i) => {
          if (m.available & (1 << i)) p.actions.push(act('announce', tr('Ansage: {0}', label), null, { part: 1 << i }));
        });
        collect(p, m.count, (attributes) => ({ type: R.ANNOUNCE_ATTRIB, attributes }));
        break;
      case T.ANNOUNCE_NUMBER:
        p.kind = 'announce_number';
        p.prompt = tr('Nenne eine Zahl');
        m.options.forEach((o, i) => p.actions.push(act('announce', tr('Ansage: {0}', o), { type: R.ANNOUNCE_NUMBER, value: i }))); // value = Index, nicht die Zahl
        break;
      case T.ANNOUNCE_CARD: {
        p.kind = 'announce_card';
        // Spielmarken und Bildvarianten haben keinen eigenen Kartennamen
        const matches = Object.values(cards).filter((c) => !(c.type & 0x4000) && !cards[c.alias] &&
          ocg.cardMatchesOpcode({ ...c, race: BigInt(c.race) }, m.opcodes));
        matches.forEach((c) => p.actions.push(act('announce', tr('Ansage: {0}', shown(c)), { type: R.ANNOUNCE_CARD, card: c.code }, { code: c.code })));
        if (!p.actions.length) p.actions.push(act('announce', tr('Ansage (keine passende Karte)'), { type: R.ANNOUNCE_CARD, card: 0 }));
        break;
      }
      case T.ROCK_PAPER_SCISSORS:
        p.kind = 'rps';
        p.actions.push(act('rps', tr('Stein'), { type: R.ROCK_PAPER_SCISSORS, value: 2 }));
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

  // Gedächtnis von „Profi“ aus den Antworten, damit es nach dem Fortsetzen (replay) dasselbe ist
  function remember(p, choice) {
    if (duel.level !== 'profi') return;
    const a = p.actions.find((x) => x.id === choice.actionId), m = duel.botMemory;
    if (!a?.code) return;
    const key = `${duel.turn}:${duel.turnPlayer}`;
    if (m.turnKey !== key) { m.turnKey = key; m.activations = {}; }
    if (p.kind === 'select_idlecmd' && a.kind === 'activate') m.activations[`${p.player}:${a.code}`] = (m.activations[`${p.player}:${a.code}`] || 0) + 1;
    else if (p.kind === 'select_idlecmd' && a.kind.endsWith('summon')) m.lastSummon = { ...m.lastSummon, [p.player]: { turn: duel.turn, code: a.code, level: cards[a.code]?.level ?? 0 } };
    else if (a.kind === 'attack') {
      const atk = lib.duelQueryLocation(handle, { flags: OcgQueryFlags.CODE | OcgQueryFlags.ATTACK, controller: a.controller, location: a.location })[a.sequence]?.attack ?? cards[a.code]?.attack ?? 0;
      m.lastAttack = { ...m.lastAttack, [p.player]: { turn: duel.turn, code: a.code, sequence: a.sequence, atk } };
    }
  }

  duel.respond = (choice) => {
    const p = duel.pending;
    if (!p) throw new Error('keine ausstehende Aktion');
    let response, label, perViewer, part;
    if (choice.cancel && p.multi?.cancelResponse) {
      response = p.multi.cancelResponse; label = tr('Abbrechen');
    } else if (choice.selection && p.multi) {
      response = p.multi.makeResponse(choice.selection);
      const line = (viewer) => tr('Auswahl: {0}', choice.selection.map((i) => {
        const o = p.multi.options[i];
        return o?.secret?.[viewer] ? secretLabel(o) : o?.label ?? i;
      }).join(', '));
      label = line(); perViewer = [line(0), line(1)];
    } else {
      const a = p.actions.find((x) => x.id === choice.actionId);
      if (!a) throw new Error(`ungültige Aktion ${choice.actionId}`);
      response = a.response; label = a.label; part = a.part;
      if (loop.key && !['pass', 'to_bp', 'to_m2', 'to_ep'].includes(a.kind)) {
        const { used } = loop.seen.get(loop.key);
        used.set(actionKey(a), (used.get(actionKey(a)) ?? 0) + 1);
      }
      const hidden = { monster_set: tr('Monster setzen: {0}', tr('verdeckte Karte')), spell_set: tr('Setzen: {0}', tr('verdeckte Karte')) }[a.kind];
      if (hidden) perViewer = [0, 1].map((viewer) => (viewer === p.player ? label : hidden));
      else if (a.kind === 'sort') perViewer = a.secret.map((secret) => (secret ? tr('Als Nächstes: {0}', tr('verdeckte Karte')) : label));
      else if (a.secret) perViewer = a.secret.map((secret) => (secret ? tr(a.kind === 'select' ? 'Auswählen: {0}' : 'Abwählen: {0}', secretLabel(a)) : label));
    }
    remember(p, choice);
    if (!mirrorOf) duel.choices.push(choice.cancel ? { cancel: true } : choice.selection ? { selection: choice.selection } : { actionId: choice.actionId });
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
      OcgQueryFlags.ATTACK | OcgQueryFlags.DEFENSE | OcgQueryFlags.LEVEL |
      OcgQueryFlags.ATTRIBUTE | OcgQueryFlags.RACE; // aktuelle Werte, Effekte können sie ändern
    const queryLoc = (controller, location) => {
      try { return lib.duelQueryLocation(handle, { flags: flagsQ, controller, location }); }
      catch (e) { if (!duel._queryWarned) { duel._queryWarned = true; pushLog(`[wrapper] duelQueryLocation fehlgeschlagen loc=${location}: ${e.message}`); } return []; }
    };
    const decorate = (q, controller, location, sequence) => {
      if (!q || !q.code) return null;
      const hidden = controller !== viewer &&
        (location === LOC.HAND || location === LOC.EXTRA || location === LOC.DECK || ((q.position & 10) !== 0 && [LOC.MZONE, LOC.SZONE, LOC.REMOVED].includes(location)));
      return {
        code: hidden ? null : q.code,
        name: hidden ? tr('Verdeckte Karte') : name(q.code),
        position: q.position,
        attack: hidden ? null : q.attack, defense: hidden ? null : q.defense,
        level: hidden ? null : q.level || cards[q.code]?.level, type: hidden ? null : cards[q.code]?.type,
        attribute: hidden ? null : q.attribute, race: hidden ? null : Number(q.race), controller, location, sequence,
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
    // Beginn des Damage Step: Das angegriffene Monster liegt noch verdeckt
    const target = duel._target;
    const targetFacedown = duel.damageWindow === 'start' && !!target && ((queryLoc(target.controller, target.location)[target.sequence]?.position ?? 0) & 10) !== 0;
    return {
      lp: [...duel.lp], turn: duel.turn, turnPlayer: duel.turnPlayer,
      phase: duel.phase, phaseName: WINDOW_NAME[duel.damageWindow] ?? PHASE_NAME[duel.phase] ?? '',
      damageWindow: duel.damageWindow, targetFacedown,
      winner: duel.winner, ended: duel.ended, players, chain, moment: duel.moment,
      pending: duel.pending, cardInfo: cards,
    };
  };

  // Protokoll aus Sicht eines Spielers: verdeckte Karten des Gegners bleiben ungenannt
  duel.logFor = (viewer) => log.map((line, i) => views[i]?.[viewer] ?? line);

  duel.drainEvents = () => { const ev = duel.events; duel.events = []; return ev; };

  // Die Antwort nach festen Regeln: „Leicht“ und die Züge, mit denen „Profi“ weiterrechnet
  duel.ruleChoice = () => {
    // Der Bot bekommt verdeckte Karten des Gegners ohne Code, wie ein Mensch
    const p = duel.pending, view = duel.pendingFor(p.player);
    const st = duel.state(p.player);
    let choice = duel.level === 'profi' ? withBotMemory(duel.botMemory, () => botChoose(view, st)) : botChoose(view, st);
    // Erfüllt die Wahl die Vorgabe nicht (z. B. genaue Summe), die kleinste gültige nehmen
    if (choice.selection && !p.multi.valid(choice.selection)) {
      const n = Math.min(p.multi.options.length, 14);
      const subsets = Array.from({ length: 1 << n }, (_, mask) => Array.from({ length: n }, (_, i) => i).filter((i) => mask & (1 << i)));
      const selection = subsets.sort((a, b) => a.length - b.length).find((s) => p.multi.valid(s));
      if (selection) choice = { selection };
    }
    return choice;
  };
  duel.pendingFor = (viewer) => {
    const p = duel.pending, blind = (o) => (o.secret?.[viewer] ? { ...o, code: null, label: null } : o);
    return { ...p, actions: p.actions.map(blind), multi: p.multi && { ...p.multi, options: p.multi.options.map(blind) } };
  };
  // Die Antwort des Bots, ohne sie schon zu geben
  duel.botChoice = () => {
    if (duel.level !== 'profi') return duel.ruleChoice();
    const search = think(duel, sim, { cards, meta });
    let step = search.next();
    while (!step.done) step = search.next();
    return step.value;
  };
  duel.botStep = () => (duel.pending ? duel.respond(duel.botChoice()) : null);
  // Wie botStep, gibt aber zwischendurch die Oberfläche frei. false: Das Duell wurde inzwischen verlassen
  duel.botStepAsync = async (sliceMs = 12) => {
    if (duel.level !== 'profi' || !duel.pending) { duel.botStep(); return true; }
    const search = think(duel, sim, { cards, meta });
    let step = search.next(), since = performance.now();
    while (!step.done) {
      if (performance.now() - since > sliceMs) {
        await new Promise((go) => setTimeout(go));
        if (closed || duel.ended) return false;
        since = performance.now();
      }
      step = search.next();
    }
    duel.respond(step.value);
    return true;
  };

  // ---- Rechenkopie: ein zweiter Core mit dem Speicherabbild des ersten ----
  // Der Core hält das ganze Duell in seinem Speicher. Eine Kopie davon ist deshalb eine genaue Kopie des Duells.
  let closed = false, used = 0;
  duel.capture = () => {
    const heap = core.HEAPU8;
    let end = heap.length;
    const words = new Uint32Array(heap.buffer, 0, end >> 2);
    let w = words.length; while (w > 0 && !words[w - 1]) w--; // dahinter ist der Speicher noch unbenutzt
    end = (w + 1 & ~1) * 4;
    const p = duel.pending;
    const { lp, turn, turnPlayer, phase, winner, winReason, ended, _hint, _actionSeq, _chain, _endDiscard, damageWindow, _target, moment } = duel;
    return {
      heap: heap.slice(0, end),
      duel: { lp: [...lp], turn, turnPlayer, phase, winner, winReason, ended, _hint, _actionSeq, _chain, _endDiscard, damageWindow, _target, moment },
      memory: { ...duel.botMemory, activations: { ...duel.botMemory.activations } },
      revealed: revealed.map((r) => new Set(r)),
      pending: p && { ...p, actions: [...p.actions], collect: p.collect && { ...p.collect, parts: [...p.collect.parts] } },
    };
  };
  duel.restore = (snap) => {
    while (core.HEAPU8.length < snap.heap.length) core._malloc(snap.heap.length - core.HEAPU8.length);
    const heap = core.HEAPU8;
    heap.set(snap.heap);
    if (used > snap.heap.length) heap.fill(0, snap.heap.length, used);
    used = Math.max(used, snap.heap.length);
    Object.assign(duel, snap.duel, { lp: [...snap.duel.lp] });
    duel.botMemory = { ...snap.memory, activations: { ...snap.memory.activations } };
    revealed.forEach((r, i) => { r.clear(); snap.revealed[i].forEach((v) => r.add(v)); });
    const p = snap.pending;
    duel.pending = p && { ...p, actions: [...p.actions], collect: p.collect && { ...p.collect, parts: [...p.collect.parts] } };
  };
  // Verdeckte Karten der Kopie gegen angenommene austauschen und den Zufall neu setzen: Nichts, was der Spieler
  // nicht wissen darf, bleibt übrig. swaps: [Spieler, Ort, Platz, Code]
  duel.disguise = (swaps, seedWords) => {
    const lines = swaps.map(([player, location, sequence, code]) => `r(${player},${location},${sequence},${code})`).join('\n');
    const ok = lib.loadScript(handle, 'profi.lua', `local function r(p,l,s,c)
      local t=Duel.GetFieldCard(p,l,s)
      if t then t:Recreate(c,nil,nil,nil,nil,nil,nil,nil,nil,nil,nil,nil,true) end
    end\n${lines}`);
    if (rngAt != null) new BigUint64Array(core.HEAPU8.buffer, rngAt, 4).set(seedWords);
    return ok;
  };
  // Karten im eigenen Deck ohne ihre Reihenfolge; die kennt auch der Besitzer nicht
  duel.ownDeck = (player) => lib.duelQueryLocation(handle, { flags: OcgQueryFlags.CODE, controller: player, location: LOC.DECK })
    .map((q) => q?.code).filter(Boolean).sort((x, y) => x - y);
  const mirrored = { handle, rngAt };

  // Kurzer Prüfwert des Spielstands, unabhängig von der Sprache
  duel.fingerprint = () => {
    const p = duel.pending;
    const text = [duel.turn, duel.turnPlayer, ...duel.lp, log.length, duel.ended, p && [p.actions.length, p.multi?.options.length, boardKey(p)]].join('|');
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    return h >>> 0;
  };
  // Gespeichertes Duell nachspielen (gleiche Decks, gleicher seed). Führt es nicht zum selben Stand,
  // etwa weil sich Karten oder Regeln geändert haben, ist es nicht fortsetzbar.
  duel.replay = (choices, fingerprint) => {
    for (const choice of choices) duel.respond(choice);
    if (duel.fingerprint() !== fingerprint) throw new Error('Spielstand weicht ab');
  };

  duel.destroy = () => { closed = true; lib.destroyDuel(handle); };
  if (mirrorOf) return duel;
  duel.advance();
  const sim = level === 'profi' ? await createEdisonDuel({ ocg, cards, scripts, level, mirrorOf: mirrored }) : null;
  return duel;
}
