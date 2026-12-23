#!/usr/bin/env node
// Ergänzt den EDOPro-Core um zwei Regeln von 2010.
//
// 1) Early Trigger über beide Spieler hinweg (Edison-Regel 7)
//
// Der Core (field::process(Processors::PointEvent&) in processor.cpp) nimmt erst die Auslöser des
// Spielers am Zug und dann die des Gegners; den Zeitpunkt vergleicht er nur innerhalb eines Spielers.
// 2010 kommt der frühere Auslöser zuerst, egal wem er gehört. Diese Änderung (AGPL-3.0-or-later wie der
// Core) entspricht in C++ einem Aufruf zu Beginn von case 2 (core.new_fchain_s, Pflicht-Auslöser) und
// case 4 (core.new_ochain_s, freiwillige):
//
//   void field::pick_earliest(const chain_list& list) {
//     uint32_t best = UINT32_MAX; int player = -1;
//     for (const auto& ch : list)
//       if (ch.event_id < best || (ch.event_id == best && ch.triggering_player == infos.turn_player)) {
//         best = ch.event_id; player = ch.triggering_player;
//       }
//     if (player >= 0) core.current_player = player;
//   }
//
// Bei gleichem Zeitpunkt bleibt es bei SEGOC. Pflicht-Auslöser kommen weiterhin vor freiwilligen.
//
// 2) Beginn des Damage Step und „vor der Schadensberechnung“ als getrennte Fenster
//
// Mit DUEL_6_STEP_BATLLE_STEP öffnet der Core (field::process(Processors::BattleCommand&), case 20 und 22)
// das erste Fenster nur, wenn es dort Auslöser gibt, und lässt dann das zweite weg. Der Schalter wird aber
// gebraucht, weil er auch die Fenster nach der Berechnung trennt (case 30). Deshalb fragen nur case 20 und
// 22 stattdessen nach DUEL_PSEUDO_SHUFFLE (0x10), das der Simulator nie setzt: Beide Fenster öffnen immer,
// das verdeckte Angriffsziel wird wie bisher dazwischen (case 21) aufgedeckt.
//
// Die Adressen gelten nur für ocgcore-wasm 0.1.7; passt etwas nicht genau, bricht das Skript ab.
//
// Aufruf: node tools/patch-core.mjs   (ein zweiter Aufruf ändert nichts)
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../src/simulator/vendor/ocgcore-wasm/ocgcore.sync-QT457TNR.js', import.meta.url);
const text = readFileSync(file, 'utf8');
const base64 = text.match(/AGFzbQ[A-Za-z0-9+/]{1000,}=*/)[0];
const wasm = Buffer.from(base64, 'base64');

const FIELD = { list: { forced: 1140, optional: 1164 }, currentPlayer: 2048, turnPlayer: 374 };
const CHAIN = { next: 4, triggeringPlayer: 153, eventId: 192 };
// „br; end“ davor, dann core.select_chains.clear() und der Anfang der Schleife über die Liste
const SITES = [
  ['forced', '0b200241e0076a2205103520022802f8082200200241f4086a220a47'],
  ['optional', '0b200241e0076a220a103520022802900922002002418c096a220e47'],
];

// is_flag(0x08) in case 20 und case 22, mit den Befehlen davor und danach; ersetzt wird nur die Zahl
const WINDOWS = [
  ['Beginn des Damage Step', '200141003a000a2000', '4208', '10302102200028028809'],
  ['vor der Schadensberechnung', '2000104202402000', '4208', '1030450d0020012d000a'],
];
const OTHER_FLAG = '4210';

const uleb = (n) => { const o = []; do { const x = n & 127; n >>>= 7; o.push(n ? x | 128 : x); } while (n); return o; };
const sleb = (n) => { const o = []; for (;;) { const x = n & 127; n >>= 7; if ((n === 0 && !(x & 64)) || (n === -1 && x & 64)) { o.push(x); return o; } o.push(x | 128); } };
let at = 8;
const read = () => { let r = 0, s = 0, x; do { x = wasm[at++]; r |= (x & 127) << s; s += 7; } while (x & 128); return r >>> 0; };
const fail = (why) => { console.error(`Abbruch, nichts geändert: ${why}`); process.exit(1); };

const sections = [];
while (at < wasm.length) { const id = wasm[at++], size = read(); sections.push({ id, body: wasm.subarray(at, at + size) }); at += size; }
const section = (id) => sections.find((s) => s.id === id);
const start = (id) => { at = section(id).body.byteOffset - wasm.byteOffset; return read(); };

let imported = 0;
for (let n = start(2); n--;) {
  for (let k = 2; k--;) { const size = read(); at += size; } // Modul und Name
  const kind = wasm[at++]; // 0 Funktion, 1 Tabelle, 2 Speicher, 3 Global
  if (kind > 3) fail('unerwarteter Import');
  if (kind === 0) { read(); imported++; continue; }
  if (kind === 3) { at += 2; continue; }
  if (kind === 1) at++;
  const limits = read(); read(); if (limits & 1) read();
}
let type = -1;
for (let n = start(1), i = 0; i < n; i++) {
  at++;
  const params = [...wasm.subarray(at + 1, at + 1 + wasm[at])]; at += 1 + params.length;
  const results = wasm[at]; at += 1 + results;
  if (type < 0 && params.join() === '127,127' && !results) type = i;
}
if (type < 0) fail('Funktionstyp fehlt');

const bodies = [];
for (let n = start(10); n--;) { const size = read(); bodies.push(wasm.subarray(at, at + size)); at += size; }
const index = imported + bodies.length;

const [get, set, tee] = [0x20, 0x21, 0x22], I32 = 0x7f;
const call = (list) => [get, 2, get, 2, 0x41, ...sleb(FIELD.list[list]), 0x6a, 0x10, ...uleb(index)];
const load = (o) => [0x28, 2, ...uleb(o)], load8 = (o) => [0x2d, 0, ...uleb(o)];
// (field, liste): Knoten = 2, bester Zeitpunkt = 3, Spieler = 4, Zeitpunkt = 5
const helper = Buffer.from([
  1, 4, I32,
  0x41, ...sleb(-1), tee, 3, set, 4,
  get, 1, ...load(CHAIN.next), set, 2,
  0x02, 0x40, 0x03, 0x40,
  get, 2, get, 1, 0x46, 0x0d, 1,
  get, 2, ...load(CHAIN.eventId), tee, 5, get, 3, 0x49,
  get, 5, get, 3, 0x46, get, 2, ...load8(CHAIN.triggeringPlayer), get, 0, ...load8(FIELD.turnPlayer), 0x46, 0x71,
  0x72, 0x04, 0x40,
  get, 5, set, 3, get, 2, ...load8(CHAIN.triggeringPlayer), set, 4,
  0x0b,
  get, 2, ...load(CHAIN.next), set, 2, 0x0c, 0,
  0x0b, 0x0b,
  get, 4, 0x41, ...sleb(-1), 0x47, 0x04, 0x40,
  get, 0, get, 4, 0x3a, 0, ...uleb(FIELD.currentPlayer),
  0x0b, 0x0b,
]);

// Beide Teile sind unabhängig, damit auch ein nur teilweise ergänzter Core vollständig wird
const early = bodies.at(-1).equals(helper);
let windows = 0;
for (const [name, before, flag, after] of WINDOWS) {
  const find = (middle) => { const hex = Buffer.from(before + middle + after, 'hex'); return bodies.flatMap((b, i) => (b.indexOf(hex) >= 0 ? [[i, b.indexOf(hex), b.lastIndexOf(hex)]] : [])); };
  const open = find(flag), done = find(OTHER_FLAG);
  if (open.length + done.length !== 1) fail(`Stelle „${name}“ nicht eindeutig`);
  const [i, first, last] = [...open, ...done][0];
  if (first !== last) fail(`Stelle „${name}“ doppelt`);
  if (!open.length) continue;
  bodies[i] = Buffer.from(bodies[i]);
  bodies[i].set(Buffer.from(OTHER_FLAG, 'hex'), first + before.length / 2);
  windows++;
}
if (early && !windows) { console.log('Core ist schon ergänzt.'); process.exit(0); }
let target = -1;
for (const [list, hex] of early ? [] : SITES) {
  const bytes = Buffer.from(hex, 'hex');
  const hits = bodies.flatMap((b, i) => (b.indexOf(bytes) >= 0 ? [i] : []));
  if (hits.length !== 1 || (target >= 0 && target !== hits[0])) fail(`Stelle „${list}“ nicht eindeutig (${hits})`);
  target = hits[0];
  const b = bodies[target], cut = b.indexOf(bytes) + 1;
  if (b.indexOf(bytes, cut) >= 0) fail(`Stelle „${list}“ doppelt`);
  bodies[target] = Buffer.concat([b.subarray(0, cut), Buffer.from(call(list)), b.subarray(cut)]);
}
if (!early) bodies.push(helper);

at = section(3).body.byteOffset - wasm.byteOffset;
const count = read(), rest = wasm.subarray(at, section(3).body.byteOffset - wasm.byteOffset + section(3).body.length);
if (count + !early !== bodies.length) fail('Funktionszahl passt nicht');
if (!early) section(3).body = Buffer.concat([Buffer.from(uleb(count + 1)), rest, Buffer.from(uleb(type))]);
section(10).body = Buffer.concat([Buffer.from(uleb(bodies.length)), ...bodies.flatMap((b) => [Buffer.from(uleb(b.length)), b])]);
const out = Buffer.concat([wasm.subarray(0, 8), ...sections.flatMap((s) => [Buffer.from([s.id, ...uleb(s.body.length)]), s.body])]);
if (!WebAssembly.validate(out)) fail('Ergebnis ist kein gültiges WebAssembly');
const encoded = out.toString('base64');
writeFileSync(file, text.replace(base64, () => (base64.endsWith('=') || wasm.length % 3 === 0 ? encoded : encoded.replace(/=+$/, ''))));
console.log(`Core ergänzt: Early Trigger ${early ? 'schon vorhanden' : `als Funktion ${index}`}, ${windows} Fenster im Damage Step, ${out.length - wasm.length} Bytes mehr.`);
