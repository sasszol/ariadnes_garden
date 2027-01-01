/*
 * Generates the game's levels and writes docs/js/levels.js.
 *
 * Each level target sets the board size, wall density, the range for the best
 * solution's length, and how tricky it must be. A random candidate is kept only if:
 *  - every cell is reachable (no fenced-off areas);
 *  - it is solvable, with the best solution inside the length range;
 *  - from level 2 on, walking straight to the exit loses (you must outwit him);
 *  - the best solution has at least `detours` moves that wait or step away from
 *    the exit;
 *  - in level 1 a hedge stops the Minotaur at least once (that is the lesson).
 * Among the candidates the one with the most traps and detours wins, with fewer
 * walls preferred on small boards so early levels look calm.
 *
 * Usage: node tools/levelgen.js [seed]   (prints a summary; writes docs/js/levels.js)
 */
const fs = require('fs');
const path = require('path');
const C = require('./levelcheck.js');

let seed = Number(process.argv[2] || 11);
// mulberry32: exact 32-bit integer arithmetic (the old float LCG lost precision and cycled quickly)
function rnd() { seed = (seed + 0x6D2B79F5) | 0; let z = Math.imul(seed ^ (seed >>> 15), 1 | seed); z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z; return ((z ^ (z >>> 14)) >>> 0) / 4294967296; }
function ri(n) { return Math.floor(rnd() * n); }

// floor: pattern name (see render.js floorTile) and two accent tiles; the rest is plain.
const TARGETS = [
  { w: 4, h: 4, p: 0.16, len: [3, 5],   detours: 0, traps: 0, naive: 'any', floor: { pattern: 'center', a: 'orange-petals', b: 'diamond-dots' } },
  { w: 4, h: 4, p: 0.22, len: [5, 7],   detours: 1, traps: 2, floor: { pattern: 'corners', a: 'leaf-cross', b: 'ring-dot' } },
  { w: 5, h: 5, p: 0.20, len: [6, 8],   detours: 1, traps: 3, floor: { pattern: 'cross', a: 'olive-cross', b: 'green-flower' } },
  { w: 5, h: 5, p: 0.24, len: [8, 10],  detours: 2, traps: 4, floor: { pattern: 'diagonals', a: 'laurel-wreath', b: 'leaf-sprigs' } },
  { w: 6, h: 5, p: 0.25, len: [9, 11],  detours: 2, traps: 5, floor: { pattern: 'lattice', a: 'sun', b: 'gold-star' } },
  { w: 6, h: 6, p: 0.26, len: [11, 13], detours: 2, traps: 6, floor: { pattern: 'ring', a: 'blue-octagon', b: 'gold-star' } },
  { w: 6, h: 6, p: 0.27, len: [12, 15], detours: 3, traps: 7, floor: { pattern: 'checker', a: 'blue-quatrefoil', b: 'arc-flower' } },
  { w: 7, h: 6, p: 0.28, len: [14, 18], detours: 3, traps: 8, floor: { pattern: 'lattice', a: 'blue-flower-medallion', b: 'blue-diamond' } },
  { w: 7, h: 7, p: 0.29, len: [16, 21], detours: 3, traps: 10, floor: { pattern: 'rings', a: 'orange-octagon', b: 'fret-star' } },
  { w: 7, h: 7, p: 0.30, len: [18, 26], detours: 4, traps: 12, floor: { pattern: 'diagonals', a: 'quatrefoil-flower', b: 'fret-diamond' } },
  // ---- levels 11-30 (added later; 1-10 above are kept as published)
  { w: 7, h: 7, p: 0.30, len: [22, 26], detours: 4, traps: 10, floor: { pattern: 'ring', a: 'leaf-sprigs', b: 'orange-circles' } },
  { w: 7, h: 7, p: 0.30, len: [22, 27], detours: 4, traps: 11, floor: { pattern: 'cross', a: 'blue-cross', b: 'sun' } },
  { w: 8, h: 7, p: 0.30, len: [23, 28], detours: 4, traps: 11, floor: { pattern: 'corners', a: 'octagon-lattice', b: 'ring-dot' } },
  { w: 8, h: 7, p: 0.30, len: [24, 29], detours: 5, traps: 12, floor: { pattern: 'lattice', a: 'green-flower', b: 'corner-quarters' } },
  { w: 8, h: 7, p: 0.31, len: [25, 30], detours: 5, traps: 12, floor: { pattern: 'rings', a: 'blue-arcs', b: 'diamond-dots' } },
  { w: 8, h: 8, p: 0.31, len: [25, 31], detours: 5, traps: 13, floor: { pattern: 'diagonals', a: 'laurel-wreath', b: 'orange-petals' } },
  { w: 8, h: 8, p: 0.31, len: [26, 32], detours: 5, traps: 13, floor: { pattern: 'ring', a: 'blue-diamond', b: 'gold-star' } },
  { w: 8, h: 8, p: 0.32, len: [27, 33], detours: 5, traps: 14, floor: { pattern: 'corners', a: 'fret-star', b: 'leaf-cross' } },
  { w: 8, h: 8, p: 0.32, len: [28, 34], detours: 6, traps: 14, floor: { pattern: 'cross', a: 'corner-squares', b: 'orange-octagon' } },
  { w: 8, h: 8, p: 0.32, len: [29, 35], detours: 6, traps: 15, floor: { pattern: 'lattice', a: 'quatrefoil-flower', b: 'blue-flower-medallion' } },
  { w: 9, h: 8, p: 0.32, len: [29, 36], detours: 6, traps: 15, floor: { pattern: 'rings', a: 'olive-cross', b: 'arc-flower' } },
  { w: 9, h: 8, p: 0.32, len: [30, 37], detours: 6, traps: 16, floor: { pattern: 'diagonals', a: 'blue-quatrefoil', b: 'sun' } },
  { w: 9, h: 8, p: 0.33, len: [31, 38], detours: 6, traps: 16, floor: { pattern: 'ring', a: 'green-flower', b: 'fret-diamond' } },
  { w: 9, h: 8, p: 0.33, len: [32, 39], detours: 7, traps: 17, floor: { pattern: 'corners', a: 'orange-circles', b: 'blue-octagon' } },
  { w: 9, h: 9, p: 0.33, len: [32, 40], detours: 7, traps: 17, floor: { pattern: 'cross', a: 'leaf-sprigs', b: 'gold-star' } },
  { w: 9, h: 9, p: 0.33, len: [33, 41], detours: 7, traps: 18, floor: { pattern: 'lattice', a: 'ring-dot', b: 'orange-octagon' } },
  { w: 9, h: 9, p: 0.34, len: [34, 42], detours: 7, traps: 18, floor: { pattern: 'rings', a: 'blue-cross', b: 'laurel-wreath' } },
  { w: 9, h: 9, p: 0.34, len: [35, 44], detours: 8, traps: 19, floor: { pattern: 'diagonals', a: 'octagon-lattice', b: 'fret-star' } },
  { w: 9, h: 9, p: 0.34, len: [36, 46], detours: 8, traps: 19, floor: { pattern: 'ring', a: 'blue-arcs', b: 'quatrefoil-flower' } },
  { w: 9, h: 9, p: 0.35, len: [38, 50], detours: 8, traps: 20, floor: { pattern: 'corners', a: 'blue-flower-medallion', b: 'diamond-dots' } },
];
// Levels 1-10 are published: players' stars and unlocks refer to them, so they are
// taken from the current levels.js and only the levels after them are generated.
const KEEP_FIRST = 10;
const TRIES = Number(process.env.TRIES || 40000);

/** Random hedges sprinkled with density p. */
function sprinkled(w, h, p) {
  const wallsH = [], wallsV = [];
  for (let y = 1; y < h; y++) for (let x = 0; x < w; x++) if (rnd() < p) wallsH.push([x, y]);
  for (let y = 0; y < h; y++) for (let x = 1; x < w; x++) if (rnd() < p) wallsV.push([x, y]);
  return { wallsH, wallsV };
}

/**
 * A proper maze (every cell joined by exactly one path, carved by a random
 * depth-first walk), then a share of its walls opened up so there are loops to
 * lure the Minotaur around. Always connected.
 */
function braidedMaze(w, h, open) {
  const H = new Set(), V = new Set();       // walls still standing: "x,y" as in logic.js
  for (let y = 1; y < h; y++) for (let x = 0; x < w; x++) H.add(x + ',' + y);
  for (let y = 0; y < h; y++) for (let x = 1; x < w; x++) V.add(x + ',' + y);
  const seen = new Set(), stack = [[ri(w), ri(h)]];
  seen.add(stack[0].join(','));
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const nb = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]
      .filter(([a, b]) => a >= 0 && b >= 0 && a < w && b < h && !seen.has(a + ',' + b));
    if (!nb.length) { stack.pop(); continue; }
    const [a, b] = nb[ri(nb.length)];
    if (a !== x) V.delete(Math.max(a, x) + ',' + y); else H.delete(x + ',' + Math.max(b, y));
    seen.add(a + ',' + b); stack.push([a, b]);
  }
  const keep = k => rnd() >= open;
  return {
    wallsH: [...H].filter(keep).map(k => k.split(',').map(Number)),
    wallsV: [...V].filter(keep).map(k => k.split(',').map(Number)),
  };
}

function randomLevel(t) {
  const { w, h, p } = t;
  // big boards need long winding paths: mostly mazes, with fewer walls opened
  const big = w * h >= 56;
  const { wallsH, wallsV } = w >= 5 && rnd() < (big ? 0.85 : 0.6)
    ? braidedMaze(w, h, big ? 0.1 + rnd() * 0.3 : 0.3 + rnd() * 0.35) : sprinkled(w, h, p);
  const exit = { x: w, y: 1 + ri(h - 2) };
  const theseus = { x: ri(Math.ceil(w / 2)), y: ri(h) };
  let minotaur;
  do { minotaur = { x: ri(w), y: ri(h) }; } while (Math.abs(minotaur.x - theseus.x) + Math.abs(minotaur.y - theseus.y) < 3);
  return { w, h, wallsH, wallsV, exit, theseus, minotaur };
}

const existing = require('../docs/js/levels.js');
const levels = existing.slice(0, KEEP_FIRST);
TARGETS.forEach((t, i) => {
  if (i < KEEP_FIRST) return;
  const t0 = Date.now();
  const minPar = Math.max(t.len[0], levels[i - 1].par);   // never shorter than the level before
  let best = null, kept = 0;
  for (let n = 0; n < TRIES; n++) {
    const lv = randomLevel(t);
    if (!C.connected(lv)) continue;
    const sol = require('../docs/js/logic.js').solve(lv);
    if (!sol || sol.length < minPar || sol.length > t.len[1]) continue;
    const a = C.analyse(lv);
    if (t.naive !== 'any' && !a.naiveLoses) continue;
    if (a.detours < t.detours) continue;
    if (i === 0 && a.blocked < 1) continue;
    kept++;
    // closest to the level's trap target; then more detours; calmer (fewer walls) on small boards
    // and no longer than needed, so difficulty climbs gently from level to level
    const score = -Math.abs(a.traps - t.traps) * 3 + a.detours - a.walls * (t.w <= 5 ? 0.4 : 0.1)
      - (i >= KEEP_FIRST ? (a.par - minPar) * 1.5 : 0) + rnd() * 0.5;
    if (!best || score > best.score) best = { score, lv, a };
  }
  if (!best) throw new Error('no level found for level ' + (i + 1));
  const { lv, a } = best;
  levels.push(Object.assign({ floor: t.floor }, lv,
    { par: a.par, solution: a.solution.join(' '), stats: { traps: a.traps, detours: a.detours, blocked: a.blocked, naiveLoses: a.naiveLoses } }));
  console.log(`level ${i + 1}: ${t.w}x${t.h} par ${a.par} traps ${a.traps} detours ${a.detours} blocked ${a.blocked} naiveLoses ${a.naiveLoses} walls ${a.walls} (candidates ${kept}, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
});

const js = '/* Generated by tools/levelgen.js (levels 1-' + KEEP_FIRST + ' kept; the rest seed ' + (process.argv[2] || 11) + '); checked by tools/test-logic.js. */\n' +
  '(function (root) {\n  root.TMLevels = ' + JSON.stringify(levels, null, 0)
    .replace(/\},\{"floor"/g, '},\n    {"floor"').replace(/^\[/, '[\n    ').replace(/\]$/, '\n  ]') + ';\n' +
  "  if (typeof module !== 'undefined' && module.exports) module.exports = root.TMLevels;\n" +
  "})(typeof window !== 'undefined' ? window : globalThis);\n";
fs.writeFileSync(path.join(__dirname, '..', 'docs', 'js', 'levels.js'), js);
console.log('wrote docs/js/levels.js');
