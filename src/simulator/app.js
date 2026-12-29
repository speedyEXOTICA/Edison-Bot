// Edison-Simulator — Spielfeld-UI im Stil moderner digitaler Duelle (eigene
// Implementierung, keine Konami-Assets) auf Basis der EDOPro-Engine ocgcore-wasm.
// Bedienung: Drag & Drop aus der Hand, Kontextmenü auf der Karte,
// Auswahl durch Tippen auf markierte Karten, Animationen für Bot-/Spielerzüge.
import * as ocg from './vendor/ocgcore-wasm/index.js';
import { createEdisonDuel, validateDeck, forViewer, displayLog } from './engine/edison-engine.js';
import { botSideboard } from './engine/bot.js';
import { decideChainPrompt, recheckChainPrompt } from './engine/chain-mode.js';

const { t: T, lang } = globalThis.EdisonSprache; // sprache.js lädt die Seite vor diesem Modul

const $ = (id) => document.getElementById(id);
const LOC = { DECK: 1, HAND: 2, MZONE: 4, SZONE: 8, GRAVE: 16, REMOVED: 32, EXTRA: 64 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function setVh() { document.documentElement.style.setProperty('--vh', (window.innerHeight / 100) + 'px'); }
setVh(); addEventListener('resize', setVh); addEventListener('orientationchange', () => setTimeout(setVh, 60));

/* ---------------- Daten laden (auch auf mehrere Dateien verteilt) ---------------- */
async function fetchJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(r.status + ' ' + url);
  return r.json();
}
// manifest.json nennt die Teildateien von Karten und Skripten
async function loadMerged(kind) {
  const { [kind]: files } = await fetchJson('../data/engine/manifest.json');
  return Object.assign({}, ...await Promise.all(files.map((f) => fetchJson(`../data/engine/${f}`))));
}

let cards, scripts, presets, banlist, german, edisonScripts, errata, terms;
try {
  [cards, scripts, presets, banlist, german, edisonScripts, errata, terms] = await Promise.all([
    loadMerged('cards'), loadMerged('scripts'),
    fetchJson('../data/engine/decks.json'), fetchJson('../data/engine/banlist-2010-03.json'),
    fetchJson('../data/catalog/cards-de.json').catch(() => ({})), // fehlt: alle Karten auf Englisch
    fetchJson('../data/engine/scripts-edison.json'),
    fetchJson('../data/catalog/edison-errata.json').catch(() => ({})),
    fetchJson('../data/catalog/begriffe-de.json').catch(() => ({})), // fehlt: Effekt-Abfragen auf Englisch
  ]);
  // Deutsch nur für die Anzeige: name/desc bleiben englisch, weil der Bot darauf prüft.
  for (const [code, [nameDe, descDe]] of Object.entries(german))
    if (cards[code]) Object.assign(cards[code], { german: [nameDe, descDe] }, lang === 'de' && { nameDe, descDe });
  if (lang === 'de') for (const card of Object.values(cards))
    card.stringsDe = card.strings?.map((s) => terms.effekte?.[s] ?? s);
  Object.assign(scripts, edisonScripts); // Kartenwirkung von 2010 statt heutiger Errata
  for (const [code, e] of Object.entries(errata)) {
    if (!cards[code]) continue;
    cards[code].edison = e;
    if (e.de && lang === 'de') cards[code].descDe = e.de;
  }
} catch (e) {
  $('loadingText').textContent = T('Fehler beim Laden der Daten: {0}', e.message);
  throw e;
}
if (!Array.isArray(presets)) presets = Object.values(presets);
const cardName = (code) => cards[code]?.nameDe ?? cards[code]?.name ?? ('#' + code);
const cardText = (code) => cards[code]?.descDe ?? cards[code]?.edison?.en ?? cards[code]?.desc ?? '';
// Feuerball- und Speedroid-Spielmarke haben kein Bild, sie zeigen nur ihr Symbol
const NO_IMAGE = [23116809, 69550260];
const imgOf = (code) => (cards[code]?.german && !NO_IMAGE.includes(+code) ? globalThis.EdisonSprache.cardImage(code, '../data/images/') : null);

function savedDecks() {
  try {
    const d = JSON.parse(localStorage.getItem('edison-decks-v1') || '[]');
    return Array.isArray(d) ? d.filter((x) => x && Array.isArray(x.main)) : [];
  } catch { return []; }
}

/* ---------------- Deck aus einem Link (Edison Duel Arena) ---------------- */
// index.html#deck=…: bleibt für diesen Tab gemerkt, auch nach Sprachwechsel oder Update.
const LS_LINK = 'edison-link-deck';
let linkDeck = null, linkNew = false;
try {
  const deck = location.hash.startsWith('#deck=') ? globalThis.EdisonLogic.parseDeckLink(location.hash) : null;
  if (deck) {
    linkDeck = { name: deck.name, main: deck.main, extra: deck.extra, side: deck.side };
    linkNew = true;
    sessionStorage.setItem(LS_LINK, JSON.stringify(linkDeck));
    history.replaceState(null, '', location.pathname + location.search);
  } else linkDeck = JSON.parse(sessionStorage.getItem(LS_LINK));
} catch { /* ohne Speicher gilt das Deck bis zum Neuladen */ }

/* ---------------- Laufendes Duell merken ---------------- */
// Gespeichert werden Startwert, Decks und alle Antworten; beim Fortsetzen spielt die Engine sie nach.
const LS_DUEL = 'edison-duel-v1';
let saving = false; // das Duell hinter dem Startfenster wird nicht gespeichert
function saveDuel(surrendered = false) {
  if (!saving || !duel) return;
  try {
    localStorage.setItem(LS_DUEL, JSON.stringify({ v: 1, seed: duel.seed.map(String), human, my: myDeckDef, bot: botDeckDef, match,
      first: setupChoice.first, level: duel.level, choices: duel.choices, check: duel.fingerprint(), turn: duel.turn, surrendered }));
  } catch { /* Speicher voll oder gesperrt: dann ohne Fortsetzen */ }
}
function savedDuel() {
  try {
    const s = JSON.parse(localStorage.getItem(LS_DUEL));
    return s?.v === 1 && s.seed.length === 4 && s.my.main.length && s.bot.main.length && s.match.decks.length === 2 && Array.isArray(s.choices) ? s : null;
  } catch { return null; }
}
function forgetDuel() { saving = false; try { localStorage.removeItem(LS_DUEL); } catch { /* egal */ } }

/* ---------------- App-Status ---------------- */
let duel = null, human = 0, bot = 1;
let myDeckDef = null, botDeckDef = null;      // {name, main, extra, side}
let match = { bo3: false, wins: [0, 0], game: 1, decks: [null, null] }; // wins indiziert als [human, bot], decks = Stand vor dem Siden
let runId = 0; // Laufnummer: Abläufe eines verlassenen Duells erkennen daran, dass sie aufhören müssen
let selection = new Set(), busy = false, paused = false, skipFx = false;
let speed = 1; const SPEEDS = [0.6, 1, 1.8]; let speedIdx = 1;
let dispLp = [8000, 8000], lastRects = new Map(), lastCodes = new Map(), gameOverShown = false;
let chainMode = localStorage.getItem('edison-chain-mode') || 'auto';
if (!['on', 'auto', 'off'].includes(chainMode)) chainMode = 'auto';
const chainSeen = new Set();
const fxMs = (ms) => Math.max(30, ms / speed);

function state() { return duel.state(human); }
function isHumanPending() { return duel?.pending && duel.pending.player === human && !duel.ended; }

/* ---------------- Kartenelemente ---------------- */
// Spielmarken ohne (geladenes) Kartenbild: eigenes Symbol je Typ, damit man sie auf dem Feld erkennt
const TOKEN_ICON = { 1: '⚔️', 2: '🔮', 4: '👼', 8: '😈', 16: '🧟', 32: '⚙️', 64: '💧', 128: '🔥', 256: '🪨',
  512: '🪶', 1024: '🌱', 2048: '🐛', 4096: '⚡', 8192: '🐉', 16384: '🐑', 32768: '🐺', 65536: '🦖',
  131072: '🐟', 262144: '🐍', 524288: '🦎', 1048576: '🌀' };
const statLabel = (v) => (v < 0 ? '?' : v); // negative Werte stehen in den Kartendaten für "?"
const frameOf = (type) => type & 2 ? ' spell' : type & 4 ? ' trap' : type & 8192 ? ' synchro' : type & 64 ? ' fusion' : ' mon';
function cardInner(code, opts = {}) {
  const info = cards[code];
  const img = code ? imgOf(code) : null;
  if (!code) return '';
  // Der Text liegt darunter und bleibt sichtbar, wenn das Bild fehlt (offline)
  const photo = img ? `<img class="photo" src="${img}" alt="${esc(cardName(code))}" draggable="false" onerror="this.remove()">` : '';
  if (img?.startsWith('data:')) return photo;
  if (info && (info.type & 0x4000)) return `<div class="fallback token" title="${esc(cardName(code))}"><div>
    <span>${TOKEN_ICON[info.race] || '⭐'}</span><b>${esc(cardName(code).replace(/(-?Spielmarken?| Token)$/, ''))}</b><i>${T('Spielmarke')}</i></div></div>${photo}`;
  return `<div class="fallback${info ? frameOf(info.type) : ''}"><b>${esc(cardName(code))}</b>${info && (info.type & 1) ? `Lv${info.level} ${statLabel(info.attack)}/${statLabel(info.defense)}` : ''}<br>${esc(cardText(code).slice(0, 90))}</div>${photo}`;
}
function statsHtml(c) {
  const info = cards[c.code];
  if (!info || !(info.type & 1) || (c.position & 10)) return '';
  const atk = c.attack ?? info.attack, def = c.defense ?? info.defense;
  const cls = (v, base) => base < 0 ? '' : v > base ? 'up' : v < base ? 'down' : '';
  return `<div class="stats">★${c.level || info.level} <span class="${cls(atk, info.attack)}">${statLabel(atk)}</span>/<span class="${cls(def, info.defense)}">${statLabel(def)}</span></div>`;
}
function fieldCardEl(c, controller, location, sequence) {
  if (!c) return null;
  const d = document.createElement('div');
  const facedown = (c.position & 10) !== 0;
  // Yu-Gi-Oh!-Ausrichtung: Nur ein MONSTER in Verteidigung wird gedreht (offen oder verdeckt).
  // Gesetzte Zauber/Fallen bleiben senkrecht, auch wenn der Core sie als
  // FACEDOWN_DEFENSE (8) markiert; ebenso die Stapel Friedhof/Extra.
  const isDefenseMonster = location === LOC.MZONE && (c.position & 12) !== 0;
  d.className = 'card' + (isDefenseMonster ? ' defense' : '') + (facedown ? ' facedown' : '');
  d.dataset.key = `p${controller}-l${location}-s${sequence}`;
  d.dataset.controller = controller; d.dataset.location = location; d.dataset.sequence = sequence;
  if (c.code) d.dataset.code = c.code;
  if (!facedown && c.code) d.innerHTML = cardInner(c.code) + statsHtml(c);
  else if (facedown && controller === human && c.code) {
    d.innerHTML = `<div class="stats" style="font-size:.58rem">${esc(cardName(c.code))}</div>`;
  }
  d.addEventListener('click', (e) => { e.stopPropagation(); onCardTap(controller, location, sequence, c.code, d); });
  return d;
}

/* ---------------- Spielfeld rendern ---------------- */
function zoneEl(cls, label, key) {
  const z = document.createElement('div');
  z.className = 'zone ' + cls; z.dataset.key = key;
  if (label) z.innerHTML = `<div class="zlabel">${label}</div>`;
  return z;
}
function render() {
  if (!duel) return;
  const st = state();
  const me = st.players[human], opp = st.players[bot];
  $('myName').textContent = myDeckDef?.name || T('Du');
  $('oppName').textContent = (duel?.level === 'profi' ? T('Profi') : 'Bot') + ' · ' + (botDeckDef?.name || '');
  tweenLp(human, st.lp[human]); tweenLp(bot, st.lp[bot]);
  $('turnLabel').textContent = duel.ended ? T('Duell beendet') :
    T('Zug {0} · {1}', st.turn, T(st.turnPlayer === human ? 'du' : 'Gegner'));
  $('phaseLabel').textContent = st.phaseName || '';
  const chain = st.chain || [];
  $('chainPill').hidden = !chain.length;
  if (chain.length) $('chainPill').textContent =
    T('Kette {0}: {1}', chain.length, chain.map((c) => c.name).join(' → '));
  $('matchScore').textContent = match.bo3 ? T('Match {0}–{1} · Spiel {2}', ...match.wins, match.game) : '';

  // gegnerische Hand (Kartenrücken als Fächer)
  const oh = $('oppHand'); oh.innerHTML = '';
  opp.hand.forEach((_, i) => {
    const b = document.createElement('div'); b.className = 'back';
    const mid = (opp.hand.length - 1) / 2;
    const spacing = Math.min(30, 190 / Math.max(1, opp.hand.length));
    b.style.left = `calc(50% + ${(i - mid) * spacing}px)`;
    b.style.transform = `translateX(-50%) rotate(${(i - mid) * 5}deg) translateY(${Math.abs(i - mid) * 3}px)`;
    b.style.zIndex = 10 + i;
    oh.appendChild(b);
  });

  // Spielfeld
  const field = $('field'); field.innerHTML = '';
  const addZone = (cls, label, key, card, controller, location, sequence, count) => {
    const z = zoneEl(cls, label, key);
    if (count != null) z.innerHTML += `<div class="zcount">${count}</div>`;
    if (card) z.appendChild(fieldCardEl(card, controller, location, sequence));
    z.addEventListener('click', () => onZoneTap(controller, location, sequence, z));
    field.appendChild(z); return z;
  };
  const pile = (z) => { const p = document.createElement('div'); p.className = 'pile'; z.appendChild(p); };
  // Zauber-/Fallenreihe des Gegners: [Spielfeldzauber, 5 Zonen, Deck]
  addZone('fieldzone', T('Feld'), `p${bot}-l8-s5`, opp.spells[5], bot, LOC.SZONE, 5);
  for (let i = 0; i < 5; i++) addZone('szone', '', `p${bot}-l8-s${i}`, opp.spells[i], bot, LOC.SZONE, i);
  pile(addZone('sidezone', 'Deck', `p${bot}-l1`, null, bot, LOC.DECK, 0, opp.deckCount));
  // Monsterreihe des Gegners: [Extra, 5 Zonen, Friedhof]
  pile(addZone('sidezone', 'Extra', `p${bot}-l64`, null, bot, LOC.EXTRA, 0, opp.extraCount));
  for (let i = 0; i < 5; i++) addZone('mzone', '', `p${bot}-l4-s${i}`, opp.monsters[i], bot, LOC.MZONE, i);
  addZone('sidezone', lang === 'en' ? 'GY' : 'Friedhof', `p${bot}-l16`, opp.grave[opp.grave.length - 1] || null, bot, LOC.GRAVE, Math.max(0, opp.grave.length - 1), opp.grave.length);
  // meine Monsterreihe
  pile(addZone('sidezone', 'Extra', `p${human}-l64`, null, human, LOC.EXTRA, 0, me.extraCount));
  for (let i = 0; i < 5; i++) addZone('mzone', '', `p${human}-l4-s${i}`, me.monsters[i], human, LOC.MZONE, i);
  addZone('sidezone', lang === 'en' ? 'GY' : 'Friedhof', `p${human}-l16`, me.grave[me.grave.length - 1] || null, human, LOC.GRAVE, Math.max(0, me.grave.length - 1), me.grave.length);
  // meine Zauber-/Fallenreihe
  addZone('fieldzone', T('Feld'), `p${human}-l8-s5`, me.spells[5], human, LOC.SZONE, 5);
  for (let i = 0; i < 5; i++) addZone('szone', '', `p${human}-l8-s${i}`, me.spells[i], human, LOC.SZONE, i);
  pile(addZone('sidezone', 'Deck', `p${human}-l1`, null, human, LOC.DECK, 0, me.deckCount));

  renderHand(st);
  renderPrompt(st);
  markActionable(st);
}
function renderHand(st) {
  const me = st.players[human];
  const hand = $('myHand'); hand.innerHTML = '';
  const n = me.hand.length, mid = (n - 1) / 2;
  const handW = hand.clientWidth || Math.min(innerWidth * 0.76, 760);
  const cardW = Math.max(54, Math.min(innerHeight * 0.118, handW / Math.max(1, Math.min(n, 6)) * 1.25));
  const spacing = n <= 1 ? 0 : Math.min(cardW * 0.66, (handW - cardW) / (n - 1));
  me.hand.forEach((c, i) => {
    const d = document.createElement('div');
    d.className = 'hand-card';
    d.dataset.key = `p${human}-l2-s${i}`;
    d.dataset.controller = human; d.dataset.location = LOC.HAND; d.dataset.sequence = i;
    if (c.code) d.dataset.code = c.code;
    d.innerHTML = cardInner(c.code);
    d.style.width = cardW + 'px';
    d.style.left = `calc(50% + ${(i - mid) * spacing}px)`;
    d.style.transform = `translateX(-50%) rotate(${(i - mid) * 4.5}deg) translateY(${Math.abs(i - mid) * 4}px)`;
    d.style.zIndex = 10 + i;
    attachHandPointer(d, i, c.code);
    hand.appendChild(d);
  });
}
function tweenLp(player, target) {
  const el = player === human ? $('myLp') : $('oppLp');
  const fill = player === human ? $('myLpFill') : $('oppLpFill');
  const from = dispLp[player];
  fill.style.width = Math.max(0, Math.min(100, target / 80)) + '%';
  fill.classList.toggle('low', target <= 2000);
  if (from === target) { el.textContent = target; return; }
  const t0 = performance.now(), dur = fxMs(650);
  const tick = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    dispLp[player] = Math.round(from + (target - from) * k);
    el.textContent = dispLp[player];
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* ---------------- Hinweise, markierte Aktionen ---------------- */
const PHASE_ACTIONS = { to_bp: 'Battle Phase ▶', to_m2: 'Main Phase 2 ▶', to_ep: T('Zug beenden ⏭') };
// Die Engine meldet nach fast jeder Aktion ein Kettenfenster, meist ohne passende Karte.
// Solange das Duell noch läuft, ist offen, ob der Kettenmodus von selbst passt:
// Die Frage erscheint erst, wenn wirklich auf den Spieler gewartet wird.
const undecided = (p) => busy && (p.kind === 'select_chain' ||
  (chainMode === 'off' && (p.kind === 'select_effectyn' || p.kind === 'select_yesno')));
function renderPrompt(st) {
  const bar = $('promptBar'), txt = $('promptText'), btns = $('promptBtns');
  const phaseBtn = $('phaseBtn');
  btns.innerHTML = ''; phaseBtn.hidden = true;
  $('selectBar').hidden = true;
  if (duel.ended) { bar.hidden = true; return; }
  const p = duel.pending;
  if (!p) { bar.hidden = true; return; }
  if (p.player !== human || undecided(p)) {
    bar.hidden = false; bar.className = '';
    txt.textContent = T(st.turnPlayer === human ? '🤖 Der Gegner überlegt…' : '🤖 Der Gegner ist am Zug…');
    return;
  }
  bar.className = p.kind === 'select_chain' ? 'chain' : '';
  if (peek) { // Frage ist weggeklappt: nur der Rückweg bleibt stehen
    bar.hidden = false; bar.classList.add('peek'); txt.textContent = '';
    const b = document.createElement('button');
    b.className = 'big-btn primary'; b.textContent = T(p.kind === 'select_chain' ? '↩ Kette beantworten' : '↩ Zurück zur Frage');
    b.onclick = endPeek;
    btns.appendChild(b);
    return;
  }
  const [phaseAct, ...morePhases] = p.actions.filter((a) => PHASE_ACTIONS[a.kind]);
  if (phaseAct) {
    phaseBtn.hidden = false;
    phaseBtn.textContent = PHASE_ACTIONS[phaseAct.kind];
    phaseBtn.className = 'phase-btn' + (phaseAct.kind === 'to_ep' ? ' end' : '');
    phaseBtn.onclick = () => doRespond({ actionId: phaseAct.id });
  }
  if (p.multi) {
    bar.hidden = true;
    const sb = $('selectBar'); sb.hidden = false;
    $('selectText').textContent = `${p.prompt || T('Auswählen')} (${selection.size}/${p.multi.min}–${p.multi.max}` +
      (p.multi.sum ? T(', Summe {0}/{1}', p.multi.sum([...selection]), p.multi.amount) : '') + ')';
    $('selectConfirm').disabled = !p.multi.valid([...selection]);
    $('selectConfirm').onclick = () => { closeSheet(); doRespond({ selection: [...selection] }); };
    $('selectCancel').hidden = !p.multi.canCancel;
    $('selectCancel').onclick = () => { closeSheet(); doRespond({ cancel: true }); };
    return;
  }
  if (p.kind === 'select_unselect_card') {
    bar.hidden = true;
    const sb = $('selectBar'); sb.hidden = false;
    $('selectText').textContent = T('{0} ({1} gewählt)', p.prompt || T('Materialien auswählen'), p.selectedCount || 0);
    const fin = p.actions.find((a) => a.kind === 'finish' || a.kind === 'cancel');
    $('selectConfirm').disabled = !fin;
    $('selectConfirm').textContent = T(fin?.kind === 'cancel' ? 'Abbrechen' : 'Bestätigen');
    $('selectConfirm').onclick = () => fin && doRespond({ actionId: fin.id });
    $('selectCancel').hidden = true;
    return;
  }
  $('selectConfirm').textContent = T('Bestätigen');
  bar.hidden = false;
  const hints = {
    select_idlecmd: T('Tippe auf eine Karte oder ziehe sie, um sie zu spielen'),
    select_battlecmd: T('Tippe auf ein Monster, um anzugreifen'),
    select_chain: T('⚡ In Kette antworten? Tippe auf eine markierte Karte'),
    select_place: T('Tippe auf die markierte Zone'),
    select_disfield: p.collect?.left > 1 ? T('Tippe auf {0} Zonen, die gesperrt werden sollen', p.collect.left) : T('Tippe auf die Zone, die gesperrt werden soll'),
  };
  txt.textContent = hints[p.kind] || p.prompt || T('Du bist dran');
  // Der runde Knopf zeigt die nächste Phase, weitere mögliche Phasen stehen daneben
  for (const a of morePhases) {
    const b = document.createElement('button');
    b.className = 'big-btn'; b.textContent = PHASE_ACTIONS[a.kind];
    b.onclick = () => doRespond({ actionId: a.id });
    btns.appendChild(b);
  }
  if (p.kind === 'select_chain') {
    const pass = p.actions.find((a) => a.kind === 'pass');
    if (pass) {
      const b = document.createElement('button');
      b.className = 'big-btn'; b.textContent = T('Nicht antworten');
      b.onclick = () => doRespond({ actionId: pass.id });
      btns.appendChild(b);
    }
    const look = document.createElement('button');
    look.className = 'big-btn look'; look.textContent = T('Spielfeld ansehen'); // sehr schmale Handys: Auge statt Text (style.css)
    look.onclick = startPeek;
    btns.appendChild(look);
  }
}
function actionableMap() {
  // Schlüssel p{c}-l{loc}-s{seq} -> legale Aktionen für diese Karte/Zone
  const map = new Map();
  const p = duel?.pending;
  if (!p || p.player !== human || peek || undecided(p)) return map; // beim Ansehen wird nichts ausgelöst
  const add = (key, a) => { if (!map.has(key)) map.set(key, []); map.get(key).push(a); };
  for (const a of p.actions) {
    if (a.code != null && a.location != null) add(`p${a.controller ?? human}-l${a.location}-s${a.sequence}`, a);
    else if (a.kind === 'place') add(`p${a.player}-l${a.location}-s${a.sequence}`, a);
  }
  return map;
}
function selectableOptions() {
  const p = duel?.pending;
  if (!p || p.player !== human || peek || !p.multi) return [];
  return p.multi.options;
}
function markActionable(st) {
  const map = actionableMap();
  const opts = selectableOptions();
  document.querySelectorAll('[data-key]').forEach((el) => {
    const key = el.dataset.key;
    const acts = map.get(key);
    if (acts?.length) {
      if (acts[0].kind === 'place') el.classList.add('highlight');
      else el.classList.add('actionable');
    }
    const opt = opts.find((o) => `p${o.controller}-l${o.location}-s${o.sequence}` === key);
    if (opt) {
      el.classList.add('selectable');
      if (selection.has(opt.index)) el.classList.add('selected');
    }
  });
  // Beschwörung aus dem Extra Deck möglich: Leuchtrahmen um den Extra-Stapel
  // ebenso um den Friedhof; dort liegen auch die verbannten Karten
  for (const key of map.keys()) {
    const [, controller, location] = key.match(/^p(\d)-l(\d+)-/);
    const pile = { [LOC.EXTRA]: LOC.EXTRA, [LOC.GRAVE]: LOC.GRAVE, [LOC.REMOVED]: LOC.GRAVE }[location];
    if (pile) document.querySelector(`[data-key="p${controller}-l${pile}"]`)?.classList.add('highlight');
  }
}

/* ---------------- Interaktion mit Karten/Zonen ---------------- */
function onCardTap(controller, location, sequence, code, el) {
  if (busy || !duel || duel.ended) return;
  const p = duel.pending;
  if (p && p.player === human && p.multi) {
    const opt = selectableOptions().find((o) =>
      o.controller === controller && o.location === location && o.sequence === sequence);
    if (opt) { toggleSelection(opt.index); return; }
  }
  if (location === LOC.GRAVE || location === LOC.REMOVED) { openPileSheet(controller, 'grave'); return; }
  const acts = actionableMap().get(`p${controller}-l${location}-s${sequence}`) || [];
  if (acts.length && p?.player === human) { openCtxMenu(el, code, acts); return; }
  if (code) openZoom(code);
}
function onZoneTap(controller, location, sequence, el) {
  if (busy || !duel) return;
  const p = duel.pending;
  if (p && p.player === human) {
    const acts = actionableMap().get(`p${controller}-l${location}-s${sequence}`) || [];
    const place = acts.find((a) => a.kind === 'place');
    if (place) { doRespond({ actionId: place.id }); return; }
    if (location === LOC.EXTRA && controller === human && !peek) {
      const summons = p.actions.filter((a) => a.location === LOC.EXTRA);
      if (summons.length) { openExtraSheet(summons); return; }
    }
  }
  if (location === LOC.GRAVE || location === LOC.REMOVED) openPileSheet(controller, 'grave');
  else if (location === LOC.EXTRA) openPileSheet(controller, 'extra');
  else if (location === LOC.DECK) flashPrompt(T(controller === human ? 'Dein Deck: {0} Karten' : 'Gegnerisches Deck: {0} Karten', state().players[controller].deckCount));
}
function flashPrompt(msg) {
  const bar = $('promptBar'); bar.hidden = false; bar.className = '';
  $('promptText').textContent = msg; $('promptBtns').innerHTML = '';
  setTimeout(() => { if (duel && !duel.ended) render(); }, 1600);
}
const ACT_LABEL = {
  summon: T('⬆ Normalbeschwörung'), monster_set: T('⬇ Monster setzen'),
  special_summon: T('✨ Spezialbeschwörung'), spell_set: T('⬇ Setzen'),
  activate: T('⚡ Effekt aktivieren'), chain: T('⚡ In Kette aktivieren'),
  attack: T('⚔ Angreifen'), pos_change: T('🔄 Position ändern'),
  select: T('✓ Auswählen'), unselect: T('✗ Abwählen'),
};
function openCtxMenu(anchorEl, code, acts) {
  closeCtx();
  const menu = $('ctxMenu');
  menu.innerHTML = `<div class="ctx-title">${esc(code ? cardName(code) : T('Verdeckte Karte'))}</div>`;
  const order = ['summon', 'special_summon', 'attack', 'activate', 'chain', 'monster_set', 'spell_set', 'pos_change', 'select', 'unselect'];
  [...acts].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).forEach((a) => {
    const b = document.createElement('button');
    b.textContent = ACT_LABEL[a.kind] || a.label;
    if (['summon', 'special_summon', 'attack', 'activate', 'chain'].includes(a.kind)) b.className = 'main-act';
    b.onclick = () => { closeCtx(); closeSheet(); doRespond({ actionId: a.id }); };
    menu.appendChild(b);
  });
  if (code) {
    const z = document.createElement('button');
    z.textContent = T('🔍 Vergrößern');
    z.onclick = () => { closeCtx(); closeSheet(); openZoom(code); };
    menu.appendChild(z);
  }
  menu.hidden = false;
  const r = anchorEl.getBoundingClientRect();
  const mw = 220, mh = menu.offsetHeight || 200;
  menu.style.left = Math.max(8, Math.min(innerWidth - mw - 8, r.left + r.width / 2 - mw / 2)) + 'px';
  menu.style.top = (r.top > mh + 16 ? r.top - mh - 10 : r.bottom + 10) + 'px';
}
function closeCtx() { $('ctxMenu').hidden = true; }
document.addEventListener('pointerdown', (e) => {
  if (!$('ctxMenu').hidden && !$('ctxMenu').contains(e.target)) closeCtx();
});

/* Ziehen aus der Hand */
function attachHandPointer(el, index, code) {
  el.addEventListener('pointerdown', (e) => {
    if (busy || !duel || duel.ended) return;
    e.preventDefault();
    const startX = e.clientX, startY = e.clientY;
    let dragging = false, clone = null;
    const acts = actionableMap().get(`p${human}-l2-s${index}`) || [];
    const move = (ev) => {
      if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 14) {
        dragging = true;
        clone = document.createElement('div');
        clone.className = 'drag-clone';
        const r = el.getBoundingClientRect();
        clone.style.width = r.width + 'px'; clone.style.height = r.height + 'px';
        clone.innerHTML = cardInner(code);
        document.body.appendChild(clone);
        el.style.opacity = '.35';
        highlightDropZones(acts);
      }
      if (dragging && clone) { clone.style.left = ev.clientX + 'px'; clone.style.top = ev.clientY + 'px'; }
    };
    const up = (ev) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      el.style.opacity = '';
      document.querySelectorAll('.zone.drop-ok').forEach((z) => z.classList.remove('drop-ok'));
      if (clone) clone.remove();
      if (ev.type === 'pointercancel') return; // vom System abgebrochen (z. B. Wischgeste, Anruf): nichts ausspielen
      if (!dragging) { // tap
        el.classList.add('lifted');
        setTimeout(() => el.classList.remove('lifted'), 900);
        onCardTap(human, LOC.HAND, index, code, el);
        return;
      }
      const field = $('fieldWrap').getBoundingClientRect();
      const overField = ev.clientX >= field.left && ev.clientX <= field.right &&
        ev.clientY >= field.top && ev.clientY <= field.bottom;
      if (!overField || !acts.length) { render(); return; }
      const playable = acts.filter((a) => a.kind !== 'select' && a.kind !== 'unselect');
      if (playable.length === 1) doRespond({ actionId: playable[0].id });
      else if (playable.length > 1) {
        const anchor = document.createElement('div');
        anchor.style.cssText = `position:fixed;left:${ev.clientX}px;top:${ev.clientY}px;width:2px;height:2px`;
        document.body.appendChild(anchor);
        openCtxMenu(anchor, code, playable);
        setTimeout(() => anchor.remove(), 50);
      } else render();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
}
function highlightDropZones(acts) {
  const kinds = new Set(acts.map((a) => a.kind));
  const sel = [];
  if (kinds.has('summon') || kinds.has('monster_set') || kinds.has('special_summon'))
    sel.push(`[data-key^="p${human}-l4-"]`);
  if (kinds.has('spell_set') || kinds.has('activate'))
    sel.push(`[data-key^="p${human}-l8-"]`);
  document.querySelectorAll(sel.join(',') || 'none').forEach((z) => z.classList.add('drop-ok'));
}
function toggleSelection(index) {
  selection.has(index) ? selection.delete(index) : selection.add(index);
  render();
  if (!$('sheet').hidden) refreshSheetSelection();
}

/* ---------------- Zoom / Sheet / Modals ---------------- */
// must: Fenster wartet auf eine Entscheidung und darf nicht weggeklickt werden
function openModal(html, { must = false } = {}) {
  $('modal').dataset.must = must ? '1' : '';
  $('modalCard').className = 'modal-card';
  $('modalCard').innerHTML = html;
  if (must) addPeekButton($('modalCard'));
  $('modal').hidden = false;
}
function closeModal() { $('modal').hidden = true; }
function dismissModal() { if (!$('modal').dataset.must) closeModal(); }
$('modal').addEventListener('pointerdown', (e) => { if (e.target === $('modal')) dismissModal(); });
function openZoom(code) {
  const info = cards[code];
  const img = imgOf(code);
  // Name und Text der jeweils anderen Sprache
  const other = lang === 'en' ? { lang: 'de', name: info?.german?.[0], text: info?.edison?.de ?? info?.german?.[1] }
    : { lang: 'en', name: info?.name, text: info?.descDe && (info.edison?.en ?? info.desc) };
  openModal(`
    <div class="zoom-img" style="margin:0 auto .5rem;position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center;background:#232c4d;font-weight:900;padding:1rem;aspect-ratio:360/525">${info && (info.type & 0x4000) ? `<span style="font-size:5rem">${TOKEN_ICON[info.race] || '⭐'}</span>` : esc(cardName(code))}${img ? `<img src="${img}" alt="" onerror="this.remove()" style="position:absolute;inset:0;width:100%;height:100%">` : ''}</div>
    <h2>${esc(cardName(code))}</h2>
    ${other.name && other.name !== cardName(code) ? `<div lang="${other.lang}" style="color:var(--mut)">${esc(other.name)}</div>` : ''}
    ${info && (info.type & 1) ? `<div>★${info.level} · ATK ${statLabel(info.attack)} / DEF ${statLabel(info.defense)}</div>` : ''}
    <div class="card-text">${esc(cardText(code))}</div>
    ${info?.edison ? `<div class="edison-note"><b>${T('Edison (2010), anders als heute:')}</b> ${esc((lang === 'en' && info.edison.noteEn) || info.edison.note)}${info.edison.simToday ? ` <i>${T('Der Simulator spielt hier noch die heutige Fassung.')}</i>` : ''}</div>` : ''}
    ${other.text ? `<details><summary>${T('Englischer Text')}</summary><div class="card-text" lang="${other.lang}">${esc(other.text)}</div></details>` : ''}
    <div class="row"><button class="big-btn primary" onclick="document.getElementById('modal').hidden=true">${T('Schließen ✕')}</button></div>`);
}
function openSheet(html, { must = false } = {}) {
  $('sheet').dataset.must = must ? '1' : '';
  $('sheetCard').className = 'modal-card';
  $('sheetCard').style.width = 'min(96vw,720px)';
  $('sheetCard').innerHTML = html;
  if (must) addPeekButton($('sheetCard'));
  $('sheet').hidden = false;
}
/* Spielfeld ansehen: Die offene Frage wird beiseitegelegt und kommt unverändert zurück. Dazwischen
   dürfen vergrößerte Karten und Stapel dieselben Fenster benutzen. */
let peek = null; // beiseitegelegte Fenster: [{ box, content }]; leer bei der Kettenfrage in der Leiste
function addPeekButton(card) {
  if (!duel || duel.ended) return; // Ergebnis und Side Deck sind keine Fragen im Duell
  const row = document.createElement('div');
  row.className = 'row peek-row';
  row.innerHTML = `<button class="big-btn">${T('👁 Spielfeld ansehen')}</button>`;
  row.firstChild.onclick = startPeek;
  card.appendChild(row);
}
function startPeek() {
  if (busy || peek) return;
  peek = ['modal', 'sheet'].filter((box) => !$(box).hidden && $(box).dataset.must).map((box) => {
    const content = document.createDocumentFragment();
    content.append(...$(box + 'Card').childNodes);
    $(box).hidden = true;
    return { box, content };
  });
  render();
}
function endPeek() {
  const boxes = peek || [];
  peek = null;
  closeCtx(); closeModal(); closeSheet();
  for (const { box, content } of boxes) {
    $(box + 'Card').replaceChildren(content);
    $(box).dataset.must = '1';
    $(box).hidden = false;
  }
  render();
  refreshSheetSelection();
}
function closeSheet() { $('sheet').hidden = true; }
function dismissSheet() { if (!$('sheet').dataset.must) closeSheet(); }
$('sheet').addEventListener('pointerdown', (e) => { if (e.target === $('sheet')) dismissSheet(); });
const CARD_BACK = 'background:repeating-linear-gradient(45deg,#5a2d82 0 7px,#3c1d5e 7px 14px)';
function sheetCardHtml(code, extraCls = '', data = '') {
  if (!code) return `<div class="sheet-card facedown ${extraCls}" style="${CARD_BACK}" ${data}></div>`;
  return `<div class="sheet-card ${extraCls}" data-code="${code}" ${data}>${cardInner(code)}</div>`;
}
/* Langes Drücken auf eine offene Karte im Fenster vergrößert sie; das Fenster bleibt dahinter offen */
let holdTimer = 0, held = false;
const endHold = () => clearTimeout(holdTimer);
$('sheet').addEventListener('pointerdown', (e) => {
  endHold(); held = false;
  const card = e.target.closest('.sheet-card[data-code]');
  if (!card || e.button) return;
  const { clientX: x, clientY: y } = e;
  $('sheet').onpointermove = (ev) => { if (Math.hypot(ev.clientX - x, ev.clientY - y) > 10) endHold(); };
  holdTimer = setTimeout(() => { held = true; closeCtx(); openZoom(+card.dataset.code); }, 450);
});
['pointerup', 'pointercancel'].forEach((type) => addEventListener(type, endHold));
// Das Loslassen nach langem Drücken ist kein Antippen, sonst würde die Karte beschworen
$('sheet').addEventListener('click', (e) => { if (held) { held = false; e.stopPropagation(); } }, true);
$('sheet').addEventListener('contextmenu', (e) => { if (e.target.closest('.sheet-card')) e.preventDefault(); });
function openPileSheet(controller, which) {
  const st = state();
  const pl = st.players[controller];
  const title = which === 'extra' ? 'Extra Deck' : T('Friedhof');
  const list = which === 'extra' ? pl.extra : pl.grave;
  const ban = which === 'grave' ? pl.banished : [];
  // Karten mit spielbarem Effekt sind markiert und öffnen beim Antippen ihr Menü
  const map = busy ? new Map() : actionableMap();
  const pileCard = (c) => {
    if (!c.code) return sheetCardHtml(null);
    const key = `p${controller}-l${c.location}-s${c.sequence}`;
    return sheetCardHtml(c.code, map.has(key) ? 'selectable' : '', `data-zoom="${c.code}" data-pile="${key}"`);
  };
  openSheet(`<h2>${title} ${T(controller === human ? '(du)' : '(Gegner)')} · ${list.length}</h2>
    <div class="sheet-grid">${list.map(pileCard).join('') || `<p>${T('Keine Karten.')}</p>`}</div>
    ${ban.length ? `<h2>${T('Verbannt')} · ${ban.length}</h2><div class="sheet-grid">${ban.map(pileCard).join('')}</div>` : ''}
    <div class="row"><button class="big-btn primary" id="sheetClose">${T('Schließen ✕')}</button></div>`);
  $('sheetClose').onclick = closeSheet;
  $('sheetCard').querySelectorAll('[data-zoom]').forEach((el) =>
    el.onclick = () => {
      const acts = map.get(el.dataset.pile);
      if (acts) openCtxMenu(el, +el.dataset.zoom, acts);
      else { closeSheet(); openZoom(+el.dataset.zoom); }
    });
}
function openExtraSheet(summons) {
  const st = state();
  const extra = st.players[human].extra;
  openSheet(`<h2>${T('Extra Deck — antippen zum Beschwören, gedrückt halten zum Vergrößern')}</h2>
    <div class="sheet-grid">${extra.map((c, i) => {
      const act = summons.find((a) => a.sequence === i);
      return sheetCardHtml(c.code, act ? 'selectable' : '', `data-extra="${i}" style="${act ? '' : 'opacity:.45'}"`);
    }).join('')}</div>
    <div class="row"><button class="big-btn" id="sheetClose">${T('Schließen ✕')}</button></div>`);
  $('sheetClose').onclick = closeSheet;
  $('sheetCard').querySelectorAll('[data-extra]').forEach((el) => {
    el.onclick = () => {
      const act = summons.find((a) => a.sequence === +el.dataset.extra);
      if (act) { closeSheet(); doRespond({ actionId: act.id }); }
    };
  });
}
// Auswahl Karte für Karte, wenn die Karten nicht offen auf dem Tisch liegen
function openStepSheet() {
  const p = duel.pending;
  const fin = p.actions.find((a) => a.kind === 'finish' || a.kind === 'cancel');
  openSheet(`<h2>${esc(p.prompt)}</h2>
    <div class="sheet-grid">${p.actions.filter((a) => a.kind === 'select' || a.kind === 'unselect').map((a) => {
      const secret = a.secret?.[human];
      return sheetCardHtml(secret ? null : a.code, a.kind === 'unselect' ? 'selected' : 'selectable',
        `data-act="${a.id}" title="${esc(secret ? T('Verdeckte Karte') : forViewer(a.label, human))}"`);
    }).join('')}</div>
    ${fin ? `<div class="row"><button class="big-btn primary" data-act="${fin.id}">${esc(fin.label)}</button></div>` : ''}`, { must: true });
  $('sheetCard').querySelectorAll('[data-act]').forEach((el) =>
    el.onclick = () => { closeSheet(); doRespond({ actionId: +el.dataset.act }); });
}
function openSelectionSheet() {
  const p = duel.pending;
  if (!p?.multi) return;
  openSheet(`<h2>${esc(p.prompt || T('Auswählen'))}</h2>
    <div class="sheet-grid" id="selGrid">${p.multi.options.map((o) => {
      const secret = o.secret?.[human];
      return sheetCardHtml(secret ? null : o.code, 'selectable' + (selection.has(o.index) ? ' selected' : ''),
        `data-opt="${o.index}" title="${esc(secret ? T('Verdeckte Karte') : forViewer(o.label, human))}"`);
    }).join('')}</div>
    <div class="row">
      <button class="big-btn primary" id="selSheetConfirm">${T('Bestätigen')}</button>
      ${p.multi.canCancel ? '<button class="big-btn" id="selSheetCancel">' + T('Abbrechen') + '</button>' : ''}
    </div>`, { must: true });
  $('sheetCard').querySelectorAll('[data-opt]').forEach((el) =>
    el.onclick = () => toggleSelection(+el.dataset.opt));
  $('selSheetConfirm').onclick = () => $('selectConfirm').click();
  const cc = $('selSheetCancel'); if (cc) cc.onclick = () => $('selectCancel').click();
  refreshSheetSelection();
}
function refreshSheetSelection() {
  const p = duel?.pending;
  document.querySelectorAll('#selGrid [data-opt]').forEach((el) =>
    el.classList.toggle('selected', selection.has(+el.dataset.opt)));
  const b = $('selSheetConfirm'); if (b) b.disabled = !p?.multi?.valid([...selection]);
}

/* ---------------- Animationen ---------------- */
function captureRects() {
  lastRects = new Map(); lastCodes = new Map();
  document.querySelectorAll('[data-key]').forEach((el) => {
    lastRects.set(el.dataset.key, el.getBoundingClientRect());
    if (el.dataset.code) lastCodes.set(el.dataset.key, +el.dataset.code);
  });
  lastRects.set('myLp', $('myLp').getBoundingClientRect());
  lastRects.set('oppLp', $('oppLp').getBoundingClientRect());
  lastRects.set('oppHand', $('oppHand').getBoundingClientRect());
}
function rectOf(key) {
  const el = document.querySelector(`[data-key="${key}"]`);
  if (el) return el.getBoundingClientRect();
  return lastRects.get(key) || null;
}
async function waitFx(ms) {
  const t0 = performance.now();
  while (performance.now() - t0 < fxMs(ms)) {
    if (skipFx) return;
    await sleep(24);
  }
}
async function flyCard(code, fromRect, toRect, { back = false, ms = 480, spin = false } = {}) {
  if (!fromRect || !toRect || skipFx) return;
  const d = document.createElement('div');
  d.className = 'fx-card' + (back || !code ? ' back' : '');
  d.style.left = fromRect.left + 'px'; d.style.top = fromRect.top + 'px';
  d.style.width = fromRect.width + 'px'; d.style.height = fromRect.height + 'px';
  if (!back && code) d.innerHTML = cardInner(code);
  $('fxLayer').appendChild(d);
  const dx = toRect.left + toRect.width / 2 - (fromRect.left + fromRect.width / 2);
  const dy = toRect.top + toRect.height / 2 - (fromRect.top + fromRect.height / 2);
  const sc = toRect.width / Math.max(1, fromRect.width);
  const anim = d.animate([
    { transform: 'translate(0,0) scale(1) rotate(0deg)', opacity: 1 },
    { transform: `translate(${dx * .5}px,${dy * .5 - 46}px) scale(${(1 + sc) / 2 + .18}) rotate(${spin ? 180 : 0}deg)`, opacity: 1, offset: .55 },
    { transform: `translate(${dx}px,${dy}px) scale(${sc}) rotate(${spin ? 360 : 0}deg)`, opacity: .92 },
  ], { duration: fxMs(ms), easing: 'cubic-bezier(.3,.7,.3,1)' });
  await Promise.race([anim.finished.catch(() => {}), waitFx(ms + 60)]);
  d.remove();
}
async function showcase(code, ms = 620) {
  if (!code || skipFx) return;
  const d = document.createElement('div');
  d.className = 'fx-showcase';
  d.innerHTML = cardInner(code);
  $('fxLayer').appendChild(d);
  const anim = d.animate([
    { transform: 'translate(-50%,-50%) scale(.55) rotateY(90deg)', opacity: 0 },
    { transform: 'translate(-50%,-50%) scale(1.06) rotateY(0deg)', opacity: 1, offset: .3 },
    { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: .78 },
    { transform: 'translate(-50%,-58%) scale(.92)', opacity: 0 },
  ], { duration: fxMs(ms), easing: 'ease-out' });
  await Promise.race([anim.finished.catch(() => {}), waitFx(ms + 40)]);
  d.remove();
}
async function banner(text, ms = 850) {
  if (skipFx) return;
  $('bannerText').textContent = text;
  $('banner').hidden = false;
  const anim = $('bannerText').animate([
    { transform: 'scaleX(.6)', opacity: 0 }, { transform: 'scaleX(1)', opacity: 1, offset: .25 },
    { transform: 'scaleX(1)', opacity: 1, offset: .8 }, { transform: 'scaleX(1.04)', opacity: 0 },
  ], { duration: fxMs(ms), easing: 'ease-out' });
  await Promise.race([anim.finished.catch(() => {}), waitFx(ms + 40)]);
  $('banner').hidden = true;
}
function floatText(text, rect, cls = '') {
  if (!rect) return;
  const d = document.createElement('div');
  d.className = 'fx-dmg ' + cls; d.textContent = text;
  d.style.left = (rect.left + rect.width / 2) + 'px';
  d.style.top = (rect.top + rect.height / 2) + 'px';
  $('fxLayer').appendChild(d);
  const anim = d.animate([
    { transform: 'translate(-50%,-50%) scale(.6)', opacity: 0 },
    { transform: 'translate(-50%,-90%) scale(1.25)', opacity: 1, offset: .3 },
    { transform: 'translate(-50%,-190%) scale(1)', opacity: 0 },
  ], { duration: fxMs(950), easing: 'ease-out' });
  anim.finished.catch(() => {}).then(() => d.remove());
  setTimeout(() => d.remove(), fxMs(1100));
}
function ringAt(rect) {
  if (!rect || skipFx) return;
  const d = document.createElement('div');
  d.className = 'fx-ring';
  const size = Math.max(rect.width, rect.height) * 1.25;
  d.style.left = (rect.left + rect.width / 2) + 'px';
  d.style.top = (rect.top + rect.height / 2) + 'px';
  d.style.width = d.style.height = size + 'px';
  $('fxLayer').appendChild(d);
  const anim = d.animate([
    { transform: 'translate(-50%,-50%) scale(.35)', opacity: 1 },
    { transform: 'translate(-50%,-50%) scale(1.35)', opacity: 0 },
  ], { duration: fxMs(520), easing: 'ease-out' });
  anim.finished.catch(() => {}).then(() => d.remove());
}
const zoneKey = (c, l, s) => `p${c}-l${l}-s${s}`;
async function playEvents(events) {
  // Animationen pro Schritt begrenzen: die wichtigsten, in Reihenfolge
  const prio = { win: 9, attack: 8, summon: 7, spsummon: 7, flipsummon: 7, chaining: 6,
    damage: 6, set: 5, draw: 4, move: 3, new_turn: 8, recover: 4, pay_lp: 3, confirm: 5, coin: 6, dice: 6 };
  let list = events.filter((e) => prio[e.kind] != null);
  if (list.length > 7) list = [...list].sort((a, b) => prio[b.kind] - prio[a.kind]).slice(0, 7)
    .sort((a, b) => events.indexOf(a) - events.indexOf(b));
  for (const e of list) {
    if (skipFx && e.kind !== 'win') break;
    switch (e.kind) {
      case 'new_turn':
        await banner(T(e.player === human ? 'Dein Zug' : 'Zug des Gegners'), 780); break;
      case 'draw': {
        const from = rectOf(zoneKey(e.player, LOC.DECK, 0));
        const to = e.player === human ? $('myHand').getBoundingClientRect() : rectOf('oppHand');
        for (let i = 0; i < Math.min(e.codes.length, 2); i++)
          await flyCard(null, from, to, { back: true, ms: 380 });
        break;
      }
      case 'summon': case 'spsummon': case 'flipsummon': {
        const to = rectOf(zoneKey(e.controller, e.location, e.sequence));
        await showcase(e.code, e.kind === 'spsummon' ? 700 : 560);
        ringAt(to);
        break;
      }
      case 'set': {
        const from = e.controller === human ? $('myHand').getBoundingClientRect() : rectOf('oppHand');
        await flyCard(null, from, rectOf(zoneKey(e.controller, e.location, e.sequence)), { back: true, ms: 420 });
        break;
      }
      case 'chaining':
        await showcase(e.code, 600); break;
      case 'confirm':
        // der Bot darf seine eigenen Karten ansehen, ohne sie zu zeigen
        if (e.cards?.length && (e.everyone || e.player === human || e.cards[0].controller === human)) await showcase(e.cards[0].code, 560);
        break;
      case 'attack': {
        const from = rectOf(zoneKey(e.card.controller, e.card.location, e.card.sequence));
        const to = e.target ? rectOf(zoneKey(e.target.controller, e.target.location, e.target.sequence))
          : rectOf(e.card.controller === human ? 'oppLp' : 'myLp');
        // Stand vor dem Schritt: der Angreifer kann das Feld inzwischen schon verlassen haben
        const code = lastCodes.get(zoneKey(e.card.controller, e.card.location, e.card.sequence));
        await flyCard(code, from, to, { ms: 460 });
        if (e.target) {
          const tEl = document.querySelector(`[data-key="${zoneKey(e.target.controller, e.target.location, e.target.sequence)}"] .card`);
          tEl?.classList.add('shake');
          setTimeout(() => tEl?.classList.remove('shake'), 450);
        }
        ringAt(to);
        break;
      }
      case 'damage': floatText('-' + e.amount, rectOf(e.player === human ? 'myLp' : 'oppLp')); await waitFx(420); break;
      case 'recover': floatText('+' + e.amount, rectOf(e.player === human ? 'myLp' : 'oppLp'), 'heal'); await waitFx(360); break;
      case 'pay_lp': floatText('-' + e.amount, rectOf(e.player === human ? 'myLp' : 'oppLp')); await waitFx(320); break;
      case 'move': {
        if ((e.to.location === LOC.GRAVE || e.to.location === LOC.REMOVED) &&
            (e.from.location === LOC.MZONE || e.from.location === LOC.SZONE)) {
          const from = lastRects.get(zoneKey(e.from.controller, e.from.location, e.from.sequence));
          const to = rectOf(zoneKey(e.to.controller, LOC.GRAVE, 0));
          await flyCard(e.code, from, to, { ms: 440, spin: true });
        }
        break;
      }
      case 'coin': await banner('🪙 ' + (e.results?.map((r) => T(r ? 'Kopf' : 'Zahl')).join(' · ') || ''), 700); break;
      case 'dice': await banner('🎲 ' + (e.results?.join(' · ') || ''), 700); break;
      case 'win': break; // wird vom Overlay am Duellende behandelt
    }
  }
  skipFx = false;
}

/* ---------------- Duellablauf ---------------- */
async function doRespond(choice) {
  if (busy || !duel || duel.ended) return;
  const run = runId;
  busy = true; peek = null; closeCtx();
  captureRects();
  selection = new Set();
  try {
    duel.respond(choice);
    saveDuel();
    render();
    await playEvents(duel.drainEvents());
    if (run !== runId) return;
    render();
    await runBot();
  } catch (err) {
    console.error(err);
    flashPrompt(T('Fehler: {0}', err.message));
  }
  if (run !== runId) return;
  busy = false;
  render();
  maybeHumanModal();
  checkGameOver();
}
function humanAutoPass() {
  // Liefert je nach Kettenmodus die automatische Pass-Aktion oder null.
  const p = duel?.pending;
  if (!p || p.player !== human || duel.ended) return null;
  if (p.kind === 'select_chain') {
    const d = decideChainPrompt({ mode: chainMode, pending: p, state: state(), human, seen: chainSeen });
    if (d.action === 'ask') { chainSeen.add(d.key); return null; }
    const pass = p.actions.find((a) => a.kind === 'pass');
    return pass ? { actionId: pass.id } : null;
  }
  if (chainMode === 'off' && (p.kind === 'select_effectyn' || p.kind === 'select_yesno')) {
    const no = p.actions.find((a) => a.kind === 'no');
    return no ? { actionId: no.id } : null; // OFF: keine optionalen Aktivierungen
  }
  return null;
}
async function runBot() {
  const run = runId;
  while (run === runId && duel && !duel.ended && duel.pending) {
    const p = duel.pending;
    const autoPass = humanAutoPass();
    if (p.player === human && !autoPass) break;
    while (paused && run === runId) await sleep(160);
    await waitFx(autoPass ? 40 : 520);
    if (run !== runId || duel.ended) return; // inzwischen aufgegeben oder neu gestartet
    captureRects();
    if (autoPass) duel.respond(autoPass);
    else if (!await duel.botStepAsync()) return; // Duell während des Rechnens verlassen
    saveDuel();
    render();
    await playEvents(duel.drainEvents());
    if (run !== runId) return;
    render();
  }
}
// nicht einzeln antippbar: Stapel und die gegnerische Hand
const offBoard = (o) => [LOC.GRAVE, LOC.REMOVED, LOC.EXTRA, LOC.DECK].includes(o.location) ||
  (o.location === LOC.HAND && o.controller !== human);
function maybeHumanModal() {
  if (!duel || duel.ended || busy) return;
  const p = duel.pending;
  if (!p || p.player !== human) return;
  if (p.multi) {
    if (p.multi.kind === 'select_counter' || p.multi.options.some(offBoard)) openSelectionSheet();
    return;
  }
  if (p.kind === 'select_unselect_card') {
    if (p.actions.some((a) => a.location != null && offBoard(a))) openStepSheet();
    return;
  }
  switch (p.kind) {
    case 'select_effectyn': case 'select_yesno': {
      const yes = p.actions.find((a) => a.kind === 'yes');
      const no = p.actions.find((a) => a.kind === 'no');
      const img = p.code ? imgOf(p.code) : null;
      openModal(`${img ? `<img class="zoom-img" style="width:min(46vw,190px)" src="${img}" alt="" onerror="this.remove()">` : ''}
        <h2>${esc(p.prompt || T('Aktivieren?'))}</h2>
        <div class="row">
          <button class="big-btn primary" id="ynYes">${T(p.kind === 'select_effectyn' ? 'Ja, aktivieren' : 'Ja')}</button>
          <button class="big-btn" id="ynNo">${T('Nein')}</button>
        </div>`, { must: true });
      $('ynYes').onclick = () => { closeModal(); doRespond({ actionId: yes.id }); };
      $('ynNo').onclick = () => { closeModal(); doRespond({ actionId: no.id }); };
      break;
    }
    case 'select_position': {
      const img = p.code ? imgOf(p.code) : null;
      const labels = { 1: T('Angriff'), 2: T('Verdeckter Angriff'), 4: T('Verteidigung'), 8: T('Verdeckte Verteidigung') };
      openModal(`<h2>${esc(p.prompt || 'Position')}</h2>
        <div class="pos-choices">${p.actions.map((a) => `
          <button class="pos-choice ${(a.position & 12) ? 'def' : ''}" data-pos="${a.id}">
            ${img ? `<img src="${img}" alt="" onerror="this.style.visibility='hidden'" style="${(a.position & 10) ? 'filter:brightness(.45)' : ''}">` : `<div style="width:110px;aspect-ratio:59/86;background:#232c4d;border-radius:8px"></div>`}
            <div>${labels[a.position]}</div></button>`).join('')}</div>`, { must: true });
      $('modalCard').querySelectorAll('[data-pos]').forEach((el) =>
        el.onclick = () => { closeModal(); doRespond({ actionId: +el.dataset.pos }); });
      break;
    }
    case 'select_option': case 'announce_number': case 'announce_race': case 'announce_attrib': {
      openModal(`<h2>${esc(p.prompt || T('Wähle'))}</h2>
        <div class="row" style="flex-direction:column;align-items:stretch">
        ${p.actions.map((a) => `<button class="big-btn" data-act="${a.id}">${esc(forViewer(a.label, human))}</button>`).join('')}
        </div>`, { must: true });
      $('modalCard').querySelectorAll('[data-act]').forEach((el) =>
        el.onclick = () => { closeModal(); doRespond({ actionId: +el.dataset.act }); });
      break;
    }
    case 'announce_card': {
      openModal(`<h2>${T('Nenne eine Karte')}</h2>
        <input type="search" id="annSearch" placeholder="${T('Kartenname suchen…')}">
        <div class="sheet-grid" id="annGrid"></div>`, { must: true });
      const grid = $('annGrid');
      const draw = (q) => {
        const list = p.actions.filter((a) => !q || (a.label + ' ' + (cards[a.code]?.name || '') + ' ' + (cards[a.code]?.german?.[0] || '')).toLowerCase().includes(q.toLowerCase())).slice(0, 30);
        grid.innerHTML = list.map((a) => sheetCardHtml(a.code, 'selectable', `data-act="${a.id}" title="${esc(forViewer(a.label, human))}"`)).join('')
          || `<p>${T('Keine passende Karte im unterstützten Kartenpool.')}</p>`;
        grid.querySelectorAll('[data-act]').forEach((el) =>
          el.onclick = () => { closeModal(); doRespond({ actionId: +el.dataset.act }); });
      };
      draw('');
      $('annSearch').oninput = (e) => draw(e.target.value);
      break;
    }
    case 'sort_card': {
      const keep = p.actions.find((a) => a.kind === 'keep');
      openModal(`<h2>${esc(p.prompt)}</h2>
        <div class="sheet-grid">${p.actions.filter((a) => a.kind === 'sort').map((a) =>
          sheetCardHtml(a.code, 'selectable', `data-act="${a.id}" title="${esc(forViewer(a.label, human))}"`)).join('')}</div>
        ${keep ? `<div class="row"><button class="big-btn" data-act="${keep.id}">${esc(keep.label)}</button></div>` : ''}`, { must: true });
      $('modalCard').querySelectorAll('[data-act]').forEach((el) =>
        el.onclick = () => { closeModal(); doRespond({ actionId: +el.dataset.act }); });
      break;
    }
    case 'rps': {
      const a = p.actions[0];
      if (a) setTimeout(() => doRespond({ actionId: a.id }), 60);
      break;
    }
  }
}

/* ---------------- Setup / Start / Spielende ---------------- */
let setupChoice = { first: 'random', bo3: false, my: null, bot: 'preset:0', level: 'leicht' };
const LEVELS = [
  ['leicht', T('Leicht'), T('Der bisherige Bot. Gut zum Üben und Ausprobieren.')],
  ['profi', T('Profi'), T('Plant voraus und achtet auf verdeckte Karten.')],
];
try {
  Object.assign(setupChoice, JSON.parse(sessionStorage.getItem('edison-setup') || '{}'));
  sessionStorage.removeItem('edison-setup');
} catch { /* egal */ }
function deckOptionsHtml(selected) {
  const saved = savedDecks();
  const opt = (v, label) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(label)}</option>`;
  return (linkDeck ? `<optgroup label="${T('Aus der Duel Arena')}">${opt('link:0', linkDeck.name)}</optgroup>` : '') +
    (saved.length ? `<optgroup label="${T('Deine Decks')}">${saved.map((d, i) => opt('saved:' + i, d.name)).join('')}</optgroup>` : '') +
    `<optgroup label="${T('Edison-Presets')}">${presets.map((d, i) => opt('preset:' + i, d.name)).join('')}</optgroup>`;
}
function resolveDeck(value) {
  const [kind, idx] = value.split(':');
  const src = kind === 'link' ? linkDeck : kind === 'saved' ? savedDecks()[+idx] : presets[+idx];
  if (!src) return null;
  return { name: src.name, main: [...src.main], extra: [...src.extra], side: [...(src.side || [])] };
}
function openSetup() {
  if (globalThis.EdisonUpdate.ready) { location.reload(); return; }
  // Vorwahl: letzte Auswahl, dann das aktive Deck aus dem Deck Manager, dann das erste spielbare
  // eigene. Nicht spielbare (z. B. ein leeres neues Deck) würden den Start blockieren.
  const saved = savedDuel(), decks = savedDecks(), active = decks.findIndex((d) => d.id && d.id === localStorage.getItem('edison-active-deck-v1'));
  const mySel = [linkNew ? 'link:0' : null, setupChoice.my, 'saved:' + active, ...decks.map((_, i) => 'saved:' + i)]
    .find((v) => v && !validatePlayable(resolveDeck(v))) ?? 'preset:1';
  $('setupCard').className = 'modal-card';
  $('setupCard').style.width = 'min(96vw,640px)';
  $('setupCard').innerHTML = `
    <h2>${T('⚔ Edison-Duell')}</h2>
    <p style="color:var(--mut);margin:.2rem 0 .9rem">${T('EDOPro-Engine offline · Regeln von 2010 (MR1, Ignition Priority) · Bilder der Presets auch offline.')}</p>
    ${saved ? `<div class="row" style="margin-top:0"><button class="big-btn primary" id="setupResume">${T('▶ Duell fortsetzen')}</button></div>
    <p style="color:var(--mut);margin:.3rem 0 .9rem">${esc(T('{0} gegen {1} · Zug {2}. Ein neues Duell ersetzt es.', saved.my.name, saved.bot.name, saved.turn))}</p>` : ''}
    <div class="setup-grid">
      <div><label>${T('Dein Deck')}</label><select id="setupMy">${deckOptionsHtml(mySel)}</select></div>
      <div><label>${T('Deck des Bots')}</label><select id="setupBot">${presets.map((d, i) =>
        `<option value="preset:${i}" ${'preset:' + i === setupChoice.bot ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div>
      <div class="wide"><label>${T('Stärke des Gegners')}</label><div class="seg" id="setupLevel">${LEVELS.map(([v, name, text]) =>
        `<button data-v="${v}" class="${v === setupChoice.level ? 'on' : ''}"><b>${name}</b><small>${text}</small></button>`).join('')}</div></div>
      <div><label>${T('Wer beginnt?')}</label><div class="seg" id="setupFirst">
        <button data-v="random" class="${setupChoice.first === 'random' ? 'on' : ''}">${T('🎲 Zufall')}</button>
        <button data-v="me" class="${setupChoice.first === 'me' ? 'on' : ''}">${T('Ich')}</button>
        <button data-v="bot" class="${setupChoice.first === 'bot' ? 'on' : ''}">Bot</button></div></div>
      <div><label>${T('Format')}</label><div class="seg" id="setupFormat">
        <button data-v="single" class="${!setupChoice.bo3 ? 'on' : ''}">${T('Einzelspiel')}</button>
        <button data-v="bo3" class="${setupChoice.bo3 ? 'on' : ''}">${T('Bo3-Match + Side')}</button></div></div>
      <div class="wide"><label>${T('Sprache')}</label><div class="seg" id="setupLang">
        <button data-v="de" lang="de" class="${lang === 'de' ? 'on' : ''}">Deutsch</button>
        <button data-v="en" lang="en" class="${lang === 'en' ? 'on' : ''}">English</button></div></div>
    </div>
    <div id="setupErr" style="color:#ff8a8a;font-weight:700;margin-top:.6rem"></div>
    <div class="row">
      <button class="big-btn ${saved ? '' : 'primary'}" id="setupStart" style="font-size:1.15rem;padding:.8rem 2rem">${T('Duell starten')}</button>
      <a href="../../index.html"><button class="big-btn">Deck Manager</button></a>
      <a href="credits.html"><button class="big-btn">Credits</button></a>
    </div>`;
  $('setup').hidden = false;
  const seg = (id, fn) => $(id).querySelectorAll('button').forEach((b) => b.onclick = () => {
    $(id).querySelectorAll('button').forEach((x) => x.classList.remove('on'));
    b.classList.add('on'); fn(b.dataset.v);
  });
  seg('setupFirst', (v) => setupChoice.first = v);
  seg('setupLevel', (v) => setupChoice.level = v);
  seg('setupFormat', (v) => setupChoice.bo3 = v === 'bo3');
  seg('setupLang', (v) => { // lädt die Seite neu; die Auswahl hier bleibt erhalten
    const choice = { ...setupChoice, my: $('setupMy').value, bot: $('setupBot').value };
    try { sessionStorage.setItem('edison-setup', JSON.stringify(choice)); } catch { /* egal */ }
    globalThis.EdisonSprache.set(v);
  });
  if (saved) $('setupResume').onclick = () => { $('setup').hidden = true; resumeDuel(saved); };
  $('setupStart').onclick = async () => {
    myDeckDef = resolveDeck($('setupMy').value);
    botDeckDef = resolveDeck($('setupBot').value);
    const err = validatePlayable(myDeckDef) || validatePlayable(botDeckDef);
    if (err) { $('setupErr').textContent = err; return; }
    linkNew = false;
    setupChoice.my = $('setupMy').value; setupChoice.bot = $('setupBot').value;
    match = { bo3: setupChoice.bo3, wins: [0, 0], game: 1, decks: [myDeckDef, botDeckDef] };
    $('setup').hidden = true;
    let first = setupChoice.first;
    if (first === 'random') first = Math.random() < .5 ? 'me' : 'bot';
    await startGame(first);
    if (setupChoice.first === 'random')
      await banner(T(first === 'me' ? '🎲 Du beginnst' : '🎲 Der Bot beginnt'), 900);
  };
}
function validatePlayable(deck) {
  if (!deck) return T('Deck nicht gefunden.');
  const v = validateDeck(deck, cards, banlist);
  if (!v.ok) return T('Deck "{0}" ist nicht Edison-legal: {1}', deck.name, v.errors.slice(0, 3).join('; '));
  const missing = [...deck.main, ...deck.extra, ...(deck.side || [])].filter((c) => !cards[c]);
  if (missing.length) return T('Von der Engine nicht unterstützte Karten: {0}', missing.slice(0, 3).join(', '));
  return null;
}
async function resumeDuel(saved) {
  ({ my: myDeckDef, bot: botDeckDef, match } = saved);
  setupChoice = { ...setupChoice, first: saved.first, bo3: match.bo3, level: saved.level === 'profi' ? 'profi' : 'leicht' }; // ältere Duelle ohne Stufe: Leicht
  await startGame(saved.human === 0 ? 'me' : 'bot', { saved });
}
async function startGame(first, { saved = null, demo = false } = {}) {
  const run = ++runId;
  saving = false; peek = null;
  closeModal(); closeSheet();
  if (duel) { try { duel.destroy(); } catch { /* bereits geschlossen */ } }
  duel = null; // sonst nimmt das beendete Duell noch Eingaben an, bis das neue geladen ist
  human = first === 'me' ? 0 : 1;
  bot = 1 - human;
  dispLp = [8000, 8000]; selection = new Set(); gameOverShown = false; paused = false;
  chainSeen.clear(); updateChainModeUi();
  $('btnPause').textContent = '⏸';
  const deckA = human === 0 ? myDeckDef : botDeckDef;
  const deckB = human === 0 ? botDeckDef : myDeckDef;
  let fresh;
  try {
    fresh = await createEdisonDuel({ ocg, cards, scripts, deckA, deckB, seed: saved?.seed.map(BigInt), level: demo ? 'leicht' : setupChoice.level, meta: presets });
    if (run === runId && saved) fresh.replay(saved.choices, saved.check);
  } catch (e) {
    fresh?.destroy();
    if (!saved) throw e;
    if (run !== runId) return;
    console.warn('Duell nicht fortsetzbar:', e.message);
    forgetDuel(); openSetup();
    $('setupErr').textContent = T('Das gespeicherte Duell passt nicht mehr zu dieser Fassung der App und lässt sich nicht fortsetzen.');
    $('setupErr').scrollIntoView({ block: 'center' });
    return;
  }
  if (run !== runId) { fresh.destroy(); return; }
  if (saved) dispLp = [...fresh.lp];
  duel = fresh;
  saving = !demo; saveDuel(saved?.surrendered);
  if (saved?.surrendered) { duel.winner = bot; duel.ended = true; duel.log.push(T('Du hast aufgegeben.')); }
  duel.drainEvents();
  busy = true;
  render();
  await banner(saved ? T('Duell fortgesetzt') : match.bo3 ? T('Spiel {0}', match.game) : T('Duell!'), 800);
  if (run !== runId) return;
  await runBot();
  if (run !== runId) return;
  busy = false;
  render();
  maybeHumanModal();
  checkGameOver();
}
const coinFlip = () => (Math.random() < .5 ? 'me' : 'bot');
function checkGameOver() {
  if (!duel?.ended || gameOverShown) return;
  gameOverShown = true;
  // Der Core meldet ein Unentschieden als Sieger 2; dann bekommt niemand einen Punkt
  if (match.bo3 && duel.winner === human) match.wins[0]++;
  if (match.bo3 && duel.winner === bot) match.wins[1]++;
  // Zwischen zwei Spielen eines Matches bleibt das beendete Spiel gespeichert: dort geht es zum Side Deck weiter
  if (!match.bo3 || match.wins.includes(2)) forgetDuel();
  render();
  showResult();
}
function showResult() {
  const result = duel.winner === human ? 'win' : duel.winner === bot ? 'loss' : 'draw';
  const matchDone = !match.bo3 || match.wins[0] === 2 || match.wins[1] === 2;
  const title = match.bo3 && matchDone
    ? (T(match.wins[0] === 2 ? 'MATCH GEWONNEN!' : 'MATCH VERLOREN'))
    : { win: T('SIEG!'), loss: T('NIEDERLAGE'), draw: T('UNENTSCHIEDEN') }[result];
  openModal(`
    <div style="font-size:3.4rem">${{ win: '🏆', loss: '💀', draw: '🤝' }[result]}</div>
    <h2 style="font-size:2rem">${title}</h2>
    <p>${T('LP am Ende — Du: {0} · Bot: {1}', duel.lp[human], duel.lp[bot])}
    ${match.bo3 ? `<br>${T('Match: {0}–{1} (Spiel {2})', ...match.wins, match.game)}` : ''}</p>
    <div class="row">
      ${!matchDone ? `<button class="big-btn primary" id="goSide">${T('Side Deck → Spiel {0}', match.game + 1)}</button>` : ''}
      <button class="big-btn ${matchDone ? 'primary' : ''}" id="goRematch">${T(match.bo3 ? 'Neues Match' : 'Revanche')}</button>
      <button class="big-btn" id="goSetup">${T('Decks wechseln')}</button>
      <button class="big-btn" id="goField">${T('Feld ansehen')}</button>
    </div>`, { must: true });
  $('goRematch').onclick = async () => {
    // Ein neues Match beginnt wieder mit den Decks vor dem Siden
    [myDeckDef, botDeckDef] = match.decks;
    match = { ...match, wins: [0, 0], game: 1 };
    await startGame(setupChoice.first === 'random' ? coinFlip() : setupChoice.first);
  };
  $('goSetup').onclick = () => { closeModal(); openSetup(); };
  $('goField').onclick = () => { closeModal(); flashPrompt(T('Mit ☰ kommst du zurück zum Ergebnis')); };
  const side = $('goSide');
  if (side) side.onclick = () => openSideboard(result);
}
function openSideboard(lastResult) {
  // Arbeitskopien: Tausch Main<->Side und Extra<->Side durch Auswahl je einer Karte pro Seite
  let main = [...myDeckDef.main], extra = [...myDeckDef.extra], side = [...myDeckDef.side];
  let selMain = -1, selExtra = -1, selSide = -1;
  // Fusion/Synchro werden nur mit dem Extra Deck getauscht, alle anderen nur mit dem Main Deck
  const extraOnly = (c) => !!(cards[c]?.type & (64 | 8192));
  const showExtra = [...side, ...match.decks[0].side].some(extraOnly);
  const draw = () => {
    const scroll = ['sbMain', 'sbExtra', 'sbSide'].map((id) => $(id)?.scrollTop || 0);
    openModal(`<h2>${T('Side Deck — Spiel {0}', match.game + 1)}</h2>
      <p style="color:var(--mut)">${T('Tippe auf je eine Karte im Main und im Side Deck, um sie zu tauschen. Das Main Deck bleibt so bei {0} Karten.', main.length)}${showExtra ? ' ' + T('Fusions- und Synchromonster tauschst du mit dem Extra Deck.') : ''}</p>
      <div class="side-cols${showExtra ? ' with-extra' : ''}">
        <div><label style="font-weight:800">Main (${main.length})</label><div class="side-list" id="sbMain">
          ${main.map((c, i) => `<button data-i="${i}" class="${i === selMain ? 'sel' : ''}">${esc(cardName(c))}</button>`).join('')}
        </div>${showExtra ? `<label style="font-weight:800">Extra (${extra.length})</label><div class="side-list" id="sbExtra">
          ${extra.map((c, i) => `<button data-i="${i}" class="${i === selExtra ? 'sel' : ''}">${esc(cardName(c))}</button>`).join('')}
        </div>` : ''}</div>
        <div><label style="font-weight:800">Side (${side.length})</label><div class="side-list" id="sbSide">
          ${side.map((c, i) => `<button data-i="${i}" class="${i === selSide ? 'sel' : ''}">${esc(cardName(c))}</button>`).join('') || `<p>${T('Side Deck leer.')}</p>`}
        </div></div>
      </div>
      <div class="row"><button class="big-btn primary" id="sbDone">${T('Bestätigen und spielen')}</button>
        <button class="big-btn" id="sbReset">${T('Ausgangsdeck')}</button></div>`, { must: true });
    ['sbMain', 'sbExtra', 'sbSide'].forEach((id, i) => { if ($(id)) $(id).scrollTop = scroll[i]; });
    const swap = () => {
      if (selMain >= 0 && selSide >= 0) {
        [main[selMain], side[selSide]] = [side[selSide], main[selMain]];
        selMain = selSide = -1;
      } else if (selExtra >= 0 && selSide >= 0) {
        [extra[selExtra], side[selSide]] = [side[selSide], extra[selExtra]];
        selExtra = selSide = -1;
      }
      draw();
    };
    const toggle = (cur, i) => (cur === i ? -1 : i);
    // Die neue Wahl gilt; eine unpassende auf der anderen Seite wird aufgehoben
    $('sbMain').querySelectorAll('button').forEach((b) => b.onclick = () => {
      selMain = toggle(selMain, +b.dataset.i); selExtra = -1; if (extraOnly(side[selSide])) selSide = -1; swap(); });
    $('sbExtra')?.querySelectorAll('button').forEach((b) => b.onclick = () => {
      selExtra = toggle(selExtra, +b.dataset.i); selMain = -1; if (!extraOnly(side[selSide])) selSide = -1; swap(); });
    $('sbSide').querySelectorAll('button').forEach((b) => b.onclick = () => {
      selSide = toggle(selSide, +b.dataset.i); if (selSide >= 0) { if (extraOnly(side[selSide])) selMain = -1; else selExtra = -1; } swap(); });
    $('sbReset').onclick = () => {
      main = [...match.decks[0].main]; extra = [...match.decks[0].extra]; side = [...match.decks[0].side]; selMain = selExtra = selSide = -1; draw();
    };
    $('sbDone').onclick = async () => {
      myDeckDef = { ...myDeckDef, main, extra, side };
      // Immer vom Ausgangsdeck aus, sonst sidet der Bot in Spiel 3 noch einmal obendrauf
      botDeckDef = botSideboard(match.decks[1], myDeckDef.name || '', cards);
      match.game++;
      // Der Verlierer bestimmt, wer beginnt: Hast du verloren, wählst du, sonst beginnt der Bot.
      // Nach einem Unentschieden gibt es keinen Verlierer, dann entscheidet der Zufall.
      if (lastResult === 'loss') {
        openModal(`<h2>${T('Du hast das letzte Spiel verloren: Wähle, wer beginnt')}</h2>
          <div class="row"><button class="big-btn primary" id="fsMe">${T('Ich beginne')}</button>
          <button class="big-btn" id="fsBot">${T('Der Bot beginnt')}</button></div>`, { must: true });
        $('fsMe').onclick = () => startGame('me');
        $('fsBot').onclick = () => startGame('bot');
      } else {
        await startGame(lastResult === 'draw' ? coinFlip() : 'bot');
      }
    };
  };
  draw();
}

/* ---------------- Steuerung ---------------- */
function updateChainModeUi() {
  document.querySelectorAll('#chainMode button').forEach((b) =>
    b.classList.toggle('on', b.dataset.mode === chainMode));
}
document.querySelectorAll('#chainMode button').forEach((b) => {
  b.onclick = async () => {
    chainMode = b.dataset.mode;
    localStorage.setItem('edison-chain-mode', chainMode);
    updateChainModeUi();
    flashPrompt(T('Kette: {0}', chainMode.toUpperCase()) +
      T(chainMode === 'on' ? ' — Fenster bei jeder Aktion' :
        chainMode === 'auto' ? ' — nur wichtige Fenster' : ' — keine Fenster'));
    // Ist bereits eine Kettenabfrage offen und der neue Modus filtert sie, sofort passen.
    if (!duel || busy) return;
    const p = duel.pending;
    if (p?.kind === 'select_chain' && p.player === human) recheckChainPrompt({ mode: chainMode, pending: p, state: state(), human, seen: chainSeen });
    if (humanAutoPass()) {
      const run = runId;
      busy = true; peek = null;
      try { await runBot(); } catch (e) { console.error(e); }
      if (run !== runId) return;
      busy = false; render(); maybeHumanModal(); checkGameOver();
    }
  };
});
updateChainModeUi();
$('btnSpeed').onclick = () => {
  speedIdx = (speedIdx + 1) % SPEEDS.length;
  speed = SPEEDS[speedIdx];
  $('btnSpeed').textContent = speed < 1 ? '▶' : speed > 1 ? '▶▶▶' : '▶▶';
  flashPrompt(T('Animationstempo ×{0}', speed));
};
$('btnPause').onclick = () => {
  paused = !paused;
  $('btnPause').textContent = paused ? '▶' : '⏸';
  flashPrompt(T(paused ? '⏸ Bot pausiert' : '▶ Fortgesetzt'));
};
$('btnSkip').onclick = () => { skipFx = true; };
$('btnLog').onclick = () => {
  $('logBox').textContent = duel ? displayLog(duel.logFor(human), human).slice(-220).join('\n') : '';
  $('drawer').hidden = false;
  $('logBox').scrollTop = $('logBox').scrollHeight;
};
$('drawerClose').onclick = () => $('drawer').hidden = true;
$('btnMenu').onclick = () => {
  if (gameOverShown) { showResult(); return; } // Duell vorbei: zurück zum Ergebnis
  const otherLang = lang === 'en' ? 'de' : 'en';
  openModal(`<h2>${T('Duellmenü')}</h2>
    <div class="row" style="flex-direction:column;align-items:stretch">
      <button class="big-btn" id="mSetup">${T('Neues Duell / Decks wechseln')}</button>
      <button class="big-btn" id="mSurrender">${T('🏳 Aufgeben')}</button>
      <button class="big-btn" id="mLang" lang="${otherLang}">🌐 ${otherLang === 'en' ? 'English' : 'Deutsch'}</button>
      <a href="../../index.html"><button class="big-btn" style="width:100%">Deck Manager</button></a>
      <a href="credits.html"><button class="big-btn" style="width:100%">${T('Credits und Lizenzen')}</button></a>
      <a id="mReport"><button class="big-btn" style="width:100%">${T('Fehler melden')}</button></a>
      <button class="big-btn primary" id="mClose">${T('Zurück zum Duell')}</button>
    </div>`);
  $('mClose').onclick = closeModal;
  globalThis.EdisonUpdate.reportLink($('mReport'));
  $('mLang').onclick = () => { // lädt die Seite neu, danach geht das gespeicherte Duell weiter
    const change = () => globalThis.EdisonSprache.set(otherLang);
    if (!savedDuel()) { confirmEnd(T('Sprache wechseln?'), T('Ja, wechseln'), change); return; }
    try { sessionStorage.setItem('edison-resume', '1'); } catch { /* dann über das Startfenster */ }
    change();
  };
  $('mSetup').onclick = () => confirmEnd(T('Neues Duell beginnen?'), T('Ja, neues Duell'), () => { runId++; forgetDuel(); openSetup(); });
  $('mSurrender').onclick = () => confirmEnd(T('Wirklich aufgeben?'), T('Ja, aufgeben'), () => {
    if (duel && !duel.ended) {
      saveDuel(true); // vor dem Beenden: der Prüfwert gilt für den nachgespielten Stand
      duel.winner = bot; duel.ended = true;
      duel.log.push(T('Du hast aufgegeben.'));
      render(); checkGameOver();
    }
  });
};
// Rückfrage, damit ein falscher Tipp das laufende Duell nicht beendet
function confirmEnd(question, yes, action) {
  openModal(`<h2>${question}</h2><p>${T(match.bo3 ? 'Das laufende Spiel endet damit.' : 'Das laufende Duell endet damit.')}</p>
    <div class="row"><button class="big-btn" id="ceYes">${yes}</button>
    <button class="big-btn primary" id="ceNo">${T('Weiterspielen')}</button></div>`);
  $('ceYes').onclick = () => { closeModal(); action(); };
  $('ceNo').onclick = closeModal;
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { dismissModal(); dismissSheet(); closeCtx(); $('drawer').hidden = true; }
});
globalThis.EdisonUpdate.watch(); // ein laufendes Duell bleibt; openSetup holt die neue Fassung
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.register('../../sw.js').catch(() => {});
}

/* Start: Standard-Presets, damit das Spielfeld sofort sichtbar ist, danach Setup */
myDeckDef = { ...presets[1] };
botDeckDef = { ...presets[0] };
$('loading').classList.add('done');
let resume = null;
try { resume = sessionStorage.getItem('edison-resume') && savedDuel(); sessionStorage.removeItem('edison-resume'); } catch { /* egal */ }
if (resume) await resumeDuel(resume);
else { await startGame('me', { demo: true }); openSetup(); }
