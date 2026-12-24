// „Profi“: rechnet Zugfolgen voraus, statt jede Karte einzeln zu bewerten.
//
// Für jede mögliche Antwort wird das Duell in einer Kopie weitergespielt, bis der Bot nach dem Zug des Gegners
// wieder an der Reihe ist. Beide Seiten spielen dabei nach den festen Regeln aus bot.js. Gewählt wird die Antwort,
// nach der die Stellung im Schnitt am besten ist. So zeigen sich tödlicher Schaden, die passende Synchro und auch,
// ob es sich lohnt, Karten zurückzuhalten.
//
// Der Bot schummelt nicht: Bevor gerechnet wird, tauscht `disguise` in der Kopie alles aus, was er nicht wissen
// darf (Hand, gesetzte Karten, Deck und Extra Deck des Gegners, Reihenfolge des eigenen Decks, Zufallsgenerator).
// Was der Gegner haben könnte, schätzt er aus dessen offenen Karten und den bekannten Decks des Formats, darunter
// Fallen wie Mirror Force oder Bottomless Trap Hole. Gerechnet wird mit mehreren solchen Annahmen.
//
// Der Aufwand ist in Durchläufen begrenzt, nicht in Zeit: Dieselbe Stellung führt immer zur selben Antwort.

const LOC = { DECK: 1, HAND: 2, MZONE: 4, SZONE: 8, GRAVE: 16, REMOVED: 32, EXTRA: 64 };
export const LIMITS = { worlds: 4, chainWorlds: 3, candidates: 14, steps: 260, longTurn: 40, margin: 0.01 };

function random(seed) {
  let s = seed | 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = (values) => values.reduce((h, v) => Math.imul(h ^ (v | 0), 0x01000193), 0x811c9dc5);
function shuffle(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---------- Was der Gegner haben könnte ----------
const isHidden = (c) => c.code == null;
function seenCards(player) {
  return [...player.monsters, ...player.spells, ...player.grave, ...player.banished].filter((c) => c && !isHidden(c)).map((c) => c.code);
}
// Welches bekannte Deck passt zu den offenen Karten? Jede unpassende Karte macht es viel unwahrscheinlicher.
function guessDeck(meta, seen, rng) {
  const weights = meta.map((deck) => seen.reduce((w, code) => w * (deck.main.includes(code) || deck.extra.includes(code) ? 1 : 0.05), 1));
  let x = rng() * weights.reduce((a, b) => a + b, 0);
  return meta[Math.max(0, weights.findIndex((w) => (x -= w) <= 0))];
}
// Tausch-Liste für eine Annahme über alles Verdeckte
// open: Karten, die gerade zur Wahl stehen und die er deshalb sieht (Suche im Deck, vorgezeigte Hand). Sie bleiben.
function assume(state, me, ownDeck, { cards, meta }, open, rng) {
  const opp = 1 - me, theirs = state.players[opp], swaps = [];
  const shownAt = new Set(open.map((o) => `${o.controller}:${o.location}:${o.sequence}`));
  const rest = [...ownDeck];
  for (const o of open) if (o.controller === me && o.location === LOC.DECK) { const i = rest.indexOf(o.code); if (i >= 0) rest.splice(i, 1); }
  const order = shuffle(rest, rng);
  for (let i = 0; i < ownDeck.length; i++) if (!shownAt.has(`${me}:${LOC.DECK}:${i}`)) swaps.push([me, LOC.DECK, i, order.pop()]);
  if (!meta.length) return swaps;
  const seen = seenCards(theirs), deck = guessDeck(meta, seen, rng);
  const type = (code) => cards[code]?.type ?? 0;
  // Karten ohne Effekt lassen sich nicht einsetzen (der alte Effekt bliebe), sie sind in Edison selten
  const usable = (code) => cards[code] && (type(code) & 0x11) !== 0x11;
  const left = [...deck.main];
  for (const code of seen) { const i = left.indexOf(code); if (i >= 0) left.splice(i, 1); }
  const pool = shuffle(left.filter(usable), rng), all = deck.main.filter(usable);
  // gesetzt wird vor allem, was gesetzt gut ist: Fallen und Schnellzauber, bei Monstern kleine Stufen
  const take = (rate) => {
    let best = -1, top = 0;
    pool.forEach((code, i) => { const r = rate(code) && rate(code) * (0.4 + rng()); if (r > top) { top = r; best = i; } });
    if (best >= 0) return pool.splice(best, 1)[0];
    const fits = all.filter((code) => rate(code));
    return fits.length ? fits[Math.floor(rng() * fits.length)] : null;
  };
  const trapRate = (code) => (type(code) & 4 ? 1 : type(code) & 0x10000 ? 0.5 : type(code) & 2 && !(type(code) & 0x80000) ? 0.05 : 0);
  const setRate = (code) => (type(code) & 1 ? (type(code) & 0x200000 ? 1 : (cards[code].level ?? 9) <= 4 ? (cards[code].defense > cards[code].attack ? 0.7 : 0.4) : 0.02) : 0);
  const put = (c, location, rate) => {
    if (shownAt.has(`${opp}:${location}:${c.sequence}`)) return;
    const code = take(rate);
    if (code) swaps.push([opp, location, c.sequence, code]);
  };
  theirs.spells.filter((c) => c && isHidden(c)).forEach((c) => put(c, LOC.SZONE, c.sequence === 5 ? (code) => (type(code) & 0x80000 ? 1 : 0.01) : trapRate));
  theirs.monsters.filter((c) => c && isHidden(c)).forEach((c) => put(c, LOC.MZONE, setRate));
  theirs.hand.filter(isHidden).forEach((c) => put(c, LOC.HAND, () => 1));
  theirs.banished.filter(isHidden).forEach((c) => put(c, LOC.REMOVED, () => 1));
  for (let i = 0; i < theirs.deckCount; i++) put({ sequence: i }, LOC.DECK, () => 1);
  const extra = shuffle(deck.extra.filter(usable), rng);
  for (let i = 0; i < theirs.extraCount && extra.length; i++) if (!shownAt.has(`${opp}:${LOC.EXTRA}:${i}`)) swaps.push([opp, LOC.EXTRA, i, extra[i % extra.length]]);
  return swaps;
}

// ---------- Mögliche Antworten ----------
function candidates(p, base, limit) {
  const out = [], keys = new Set();
  const add = (choice, key) => { if (!keys.has(key)) { keys.add(key); out.push(choice); } };
  if (p.multi) {
    const { options, valid, kind } = p.multi;
    const nameOf = (i) => { const o = options[i]; return o.location & 12 ? `${o.controller}:${o.location}:${o.sequence}` : `${o.controller}:${o.location}:${o.code}`; };
    const put = (selection) => { if (valid(selection)) add({ selection }, selection.map(nameOf).sort().join()); };
    if (kind === 'select_counter' || !base.selection) return [base];
    put(base.selection);
    const picked = base.selection;
    if (p.multi.min === 0) put([]);
    for (let i = 0; i < options.length; i++) if (p.multi.min <= 1) put([i]);
    // eine Karte der Regelwahl gegen eine andere tauschen, dazunehmen oder weglassen
    for (let i = 0; i < options.length; i++) if (!picked.includes(i)) {
      for (const old of picked) put(picked.map((x) => (x === old ? i : x)));
      put([...picked, i]);
    }
    for (const old of picked) put(picked.filter((x) => x !== old));
    return out.slice(0, limit);
  }
  const first = p.actions.find((a) => a.id === base.actionId);
  const keyOf = (a) => [a.kind, a.code, a.location, a.location & 12 ? a.sequence : '', a.position ?? '', a.kind === 'option' || a.kind === 'announce' || a.kind === 'activate' || a.kind === 'chain' ? a.label : ''].join();
  add(base, keyOf(first));
  for (const a of p.actions) add({ actionId: a.id }, keyOf(a));
  return out.slice(0, limit);
}
const SEARCHED = new Set(['select_idlecmd', 'select_battlecmd', 'select_chain', 'select_effectyn', 'select_yesno', 'select_option',
  'select_position', 'select_card', 'select_tribute', 'select_sum', 'select_unselect_card']);

// ---------- Bewertung einer Stellung ----------
// Näherung für die Gewinnwahrscheinlichkeit aus Sicht des Spielers, der gerade am Zug ist. Nur Sichtbares zählt.
const SIDE = ['lp', 'lpKnapp', 'hand', 'monster', 'atk', 'stärkstes', 'verdeckteMonster', 'zauberOffen', 'zauberVerdeckt', 'friedhof', 'deckKnapp'];
export const FEATURES = [...SIDE.map((n) => `ich.${n}`), ...SIDE.map((n) => `er.${n}`), 'tödlich', 'gefahr'];
export function features(state, me) {
  const side = (i) => {
    const p = state.players[i], mon = p.monsters.filter(Boolean), spells = p.spells.filter(Boolean), lp = state.lp[i];
    const atk = mon.map((m) => (m.position & 5 ? m.attack ?? 0 : 0)), sum = atk.reduce((a, b) => a + b, 0);
    return { sum, lp, v: [Math.min(lp, 12000) / 8000, Math.max(0, 2500 - lp) / 2500, p.hand.length, mon.length, sum / 1000, Math.max(0, ...atk) / 1000,
      mon.filter((m) => m.position & 10).length, spells.filter((c) => c.position & 5).length, spells.filter((c) => c.position & 10).length,
      Math.min(p.grave.length, 15) / 10, Math.max(0, 8 - p.deckCount) / 8] };
  };
  const a = side(me), b = side(1 - me);
  return [...a.v, ...b.v, Math.min(1.5, a.sum / Math.max(1, b.lp)), Math.min(1.5, b.sum / Math.max(1, a.lp))];
}
// Grundwert und ein Gewicht je Merkmal, gelernt mit tools/profi-gewichte.mjs
export const WEIGHTS = [-0.066, 1.276, -0.9, 0.455, 0.167, 0.242, 0.268, 0.817, -0.016, 0.405, 0.215, -0.535, -1.288, 1.066, -0.408, -0.212, -0.166, -0.249, -0.854, -0.051, -0.471, -0.131, 0.869, 0.64, -0.386];
function evaluate(sim, me) {
  if (sim.ended) return sim.winner === me ? 1 : sim.winner > 1 ? 0.5 : 0;
  const f = features(sim.state(me), me);
  return 0.02 + 0.96 / (1 + Math.exp(-f.reduce((s, v, i) => s + v * WEIGHTS[i + 1], WEIGHTS[0])));
}

// Eine Antwort ausprobieren und bis zum nächsten eigenen Zug weiterspielen
function playOut(sim, world, choice, me) {
  sim.restore(world);
  const start = sim.turn, before = sim.pending;
  sim.respond(choice);
  if (sim.pending === before && !before.collect) return -1; // vom Core abgelehnt
  for (let n = 0; n < LIMITS.steps && sim.pending && !sim.ended; n++) {
    if (sim.turn > start && sim.turnPlayer === me && sim.pending.kind === 'select_idlecmd') break;
    sim.respond(sim.ruleChoice());
  }
  return evaluate(sim, me);
}

export function* think(duel, sim, known) {
  const p = duel.pending, me = p.player, base = duel.ruleChoice();
  if (!SEARCHED.has(p.kind)) return base;
  const view = duel.pendingFor(me), open = [...view.actions, ...(view.multi?.options ?? [])].filter((o) => o.code && o.location);
  // In sehr langen Duellen wird der Core um ein Vielfaches langsamer, dann sparsamer rechnen
  const long = duel.turn > LIMITS.longTurn;
  let list = candidates(view, base, long ? LIMITS.candidates / 2 : LIMITS.candidates).map((choice) => ({ choice, sum: 0, n: 0 }));
  if (list.length < 2) return base;
  const state = duel.state(me), ownDeck = duel.ownDeck(me);
  const rng = random(hash([duel.choices.length, duel.turn, ...duel.lp, me]));
  const now = duel.capture();
  const worlds = long ? 1 : p.kind === 'select_chain' ? LIMITS.chainWorlds : LIMITS.worlds;
  for (let w = 0; w < worlds && list.length > 1; w++) {
    sim.restore(now);
    sim.disguise(assume(state, me, ownDeck, known, open, rng), Array.from({ length: 4 }, () => (BigInt(Math.floor(rng() * 2 ** 32)) << 32n) | BigInt(Math.floor(rng() * 2 ** 32))));
    const world = { ...now, heap: sim.capture().heap };
    yield;
    for (const c of list) { c.sum += playOut(sim, world, c.choice, me); c.n++; yield; }
    // Aussichtslose früh weglassen, die Regelwahl bleibt zum Vergleich
    const best = Math.max(...list.map((c) => c.sum));
    list = list.filter((c, i) => i === 0 || (c.sum >= 0 && c.sum / c.n > best / c.n - (w ? 0.08 : 0.2)));
  }
  // Nur abweichen, wenn es erkennbar besser ist
  return list.reduce((a, c) => (c.sum / c.n > a.sum / a.n + (a === list[0] ? LIMITS.margin : 0) ? c : a)).choice;
}
