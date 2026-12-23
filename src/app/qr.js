/* Kleiner QR-Code-Erzeuger (Byte-Modus, Fehlerkorrektur L, Version 1–40) für Deck-Links.
   EdisonQR.matrix(text) liefert Zeilen aus true/false, EdisonQR.svg(text) ein fertiges SVG.
   Läuft im Browser und in Node. */
(function (root) {
  'use strict';
  // je Version: Korrekturbytes pro Block und Zahl der Blöcke (Stufe L)
  var ECC = [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30];
  var BLOCKS = [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25];

  // Rechnen in GF(256) mit dem Polynom 0x11d
  var EXP = [], LOG = [];
  for (var e = 0, x = 1; e < 255; e++) { EXP[e] = x; LOG[x] = e; x <<= 1; if (x & 256) x ^= 0x11d; }
  function mul(a, b) { return a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0; }
  function generator(degree) {
    var g = [1];
    for (var i = 0; i < degree; i++) {
      var next = g.concat(0);
      for (var j = 0; j < g.length; j++) next[j + 1] ^= mul(g[j], EXP[i]);
      g = next;
    }
    return g; // höchste Potenz zuerst
  }
  function remainder(data, gen) {
    var r = data.concat(new Array(gen.length - 1).fill(0));
    for (var i = 0; i < data.length; i++) {
      var f = r[i];
      for (var j = 0; j < gen.length; j++) r[i + j] ^= mul(gen[j], f);
    }
    return r.slice(data.length);
  }

  function alignCount(v) { return v < 2 ? 0 : Math.floor(v / 7) + 2; }
  function totalBytes(v) {
    var bits = (16 * v + 128) * v + 64, a = alignCount(v);
    if (a) bits -= (25 * a - 10) * a - 55;
    if (v >= 7) bits -= 36;
    return bits >> 3;
  }
  function dataBytes(v) { return totalBytes(v) - ECC[v] * BLOCKS[v]; }
  function alignPositions(v) {
    var n = alignCount(v), out = [];
    if (!n) return out;
    var step = Math.floor((v * 8 + n * 3 + 5) / (n * 4 - 4)) * 2;
    for (var i = 0, p = v * 4 + 10; i < n - 1; i++, p -= step) out.unshift(p);
    return [6].concat(out);
  }

  function codewords(bytes, v) {
    var bits = [], cap = dataBytes(v);
    function push(value, len) { for (var i = len - 1; i >= 0; i--) bits.push((value >> i) & 1); }
    push(4, 4); push(bytes.length, v < 10 ? 8 : 16);
    bytes.forEach(function (b) { push(b, 8); });
    push(0, Math.min(4, cap * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    var data = [];
    for (var i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (var pad = 0xec; data.length < cap; pad ^= 0xfd) data.push(pad); // 0xec und 0x11 im Wechsel

    // auf Blöcke verteilen (die hinteren sind ein Byte länger) und verschränken
    var n = BLOCKS[v], short = Math.floor(cap / n), long = cap % n, gen = generator(ECC[v]), parts = [], at = 0;
    for (var b = 0; b < n; b++) {
      var size = short + (b >= n - long ? 1 : 0), part = data.slice(at, at + size);
      at += size;
      parts.push({ data: part, ecc: remainder(part, gen) });
    }
    var out = [];
    for (var k = 0; k <= short; k++) parts.forEach(function (p) { if (k < p.data.length) out.push(p.data[k]); });
    for (k = 0; k < ECC[v]; k++) parts.forEach(function (p) { out.push(p.ecc[k]); });
    return out;
  }

  function bch(value, poly, len) {
    var r = value << len, top = poly.toString(2).length;
    while (r.toString(2).length >= top && r) r ^= poly << (r.toString(2).length - top);
    return (value << len) | r;
  }
  var MASKS = [
    function (r, c) { return (r + c) % 2; }, function (r) { return r % 2; }, function (r, c) { return c % 3; },
    function (r, c) { return (r + c) % 3; }, function (r, c) { return (Math.floor(r / 2) + Math.floor(c / 3)) % 2; },
    function (r, c) { return (r * c) % 2 + (r * c) % 3; }, function (r, c) { return ((r * c) % 2 + (r * c) % 3) % 2; },
    function (r, c) { return ((r + c) % 2 + (r * c) % 3) % 2; }
  ];

  function matrix(text) {
    var bytes = Array.from(new TextEncoder().encode(text)), v = 1;
    while (v <= 40 && dataBytes(v) * 8 < 4 + (v < 10 ? 8 : 16) + bytes.length * 8) v++;
    if (v > 40) throw new Error('QR: Text zu lang');
    var size = v * 4 + 17, grid = [], fixed = [];
    for (var i = 0; i < size; i++) { grid.push(new Array(size).fill(false)); fixed.push(new Array(size).fill(false)); }
    function set(r, c, dark) { if (r >= 0 && c >= 0 && r < size && c < size) { grid[r][c] = !!dark; fixed[r][c] = true; } }
    function square(r, c, radius, ring) { // Such- und Ausrichtungsmuster: Quadrat mit einem hellen Ring
      for (var y = -radius; y <= radius; y++) for (var q = -radius; q <= radius; q++) {
        var d = Math.max(Math.abs(y), Math.abs(q));
        set(r + y, c + q, d !== ring && d !== 4);
      }
    }
    for (i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    square(3, 3, 4, 2); square(3, size - 4, 4, 2); square(size - 4, 3, 4, 2);
    var align = alignPositions(v), last = align.length - 1;
    align.forEach(function (r, a) {
      align.forEach(function (c, b) {
        if (!((a === 0 && b === 0) || (a === 0 && b === last) || (a === last && b === 0))) square(r, c, 2, 1);
      });
    });
    function format(mask) {
      var f = bch(8 | mask, 0x537, 10) ^ 0x5412; // 8 = Stufe L
      function bit(n) { return (f >> n) & 1; }
      for (var n = 0; n < 15; n++) {
        if (n < 6) set(n, 8, bit(n)); else if (n < 8) set(n + 1, 8, bit(n)); else if (n === 8) set(8, 7, bit(n)); else set(8, 14 - n, bit(n));
        if (n < 8) set(8, size - 1 - n, bit(n)); else set(size - 15 + n, 8, bit(n));
      }
      set(size - 8, 8, true);
    }
    format(0);
    if (v >= 7) {
      var info = bch(v, 0x1f25, 12);
      for (i = 0; i < 18; i++) {
        var far = size - 11 + i % 3, near = Math.floor(i / 3);
        set(near, far, (info >> i) & 1); set(far, near, (info >> i) & 1);
      }
    }
    // Daten im Zickzack von rechts unten
    var words = codewords(bytes, v), pos = 0;
    for (var right = size - 1; right > 0; right -= 2) {
      if (right === 6) right = 5;
      for (var s = 0; s < size; s++) for (var j = 0; j < 2; j++) {
        var row = ((right + 1) & 2) === 0 ? size - 1 - s : s, col = right - j;
        if (fixed[row][col]) continue;
        grid[row][col] = pos < words.length * 8 && ((words[pos >> 3] >> (7 - (pos & 7))) & 1) === 1;
        pos++;
      }
    }
    function flip(mask) {
      for (var r = 0; r < size; r++) for (var c = 0; c < size; c++) if (!fixed[r][c] && MASKS[mask](r, c) === 0) grid[r][c] = !grid[r][c];
    }
    function penalty() { // lange Streifen, 2×2-Felder und schiefe Verteilung erschweren das Lesen
      var p = 0, dark = 0;
      for (var a = 0; a < size; a++) {
        var h = 0, w = 0;
        for (var b = 0; b < size; b++) {
          dark += grid[a][b];
          h = b && grid[a][b] === grid[a][b - 1] ? h + 1 : 1; p += h === 5 ? 3 : h > 5 ? 1 : 0;
          w = b && grid[b][a] === grid[b - 1][a] ? w + 1 : 1; p += w === 5 ? 3 : w > 5 ? 1 : 0;
          if (a && b && grid[a][b] === grid[a - 1][b] && grid[a][b] === grid[a][b - 1] && grid[a][b] === grid[a - 1][b - 1]) p += 3;
        }
      }
      return p + 10 * Math.floor(Math.abs(dark / size / size - .5) * 20);
    }
    var best = 0, lowest = Infinity;
    for (var m = 0; m < 8; m++) {
      format(m); flip(m);
      var score = penalty();
      if (score < lowest) { lowest = score; best = m; }
      flip(m);
    }
    format(best); flip(best);
    return grid;
  }
  function svg(text) {
    var grid = matrix(text), size = grid.length + 8, d = ''; // 4 Felder heller Rand ringsum
    grid.forEach(function (row, r) { row.forEach(function (dark, c) { if (dark) d += 'M' + (c + 4) + ' ' + (r + 4) + 'h1v1h-1z'; }); });
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + ' ' + size + '" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h' + size + 'v' + size + 'H0z"/><path d="' + d + '"/></svg>';
  }
  root.EdisonQR = { matrix: matrix, svg: svg };
})(typeof globalThis !== 'undefined' ? globalThis : self);
