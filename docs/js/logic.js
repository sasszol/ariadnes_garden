/*
 * Game rules and solver. Shared by the browser (window.TMLogic) and Node
 * (require('./logic.js')), so levels can be verified offline with the exact
 * same rules the game uses.
 *
 * Board: w x h cells. Walls lie on cell edges:
 *   wallsH: "x,y" = wall on the TOP edge of cell (x, y)   (y may equal h: bottom border)
 *   wallsV: "x,y" = wall on the LEFT edge of cell (x, y)  (x may equal w: right border)
 * The outer border is walled except for the exit gap. The exit is the cell just
 * outside the gap; Theseus wins by stepping onto it. The Minotaur never leaves the board.
 *
 * Turn: Theseus moves one step (or waits). Then the Minotaur takes two steps.
 * Each Minotaur step: if moving horizontally towards Theseus is possible, do it;
 * otherwise if moving vertically towards Theseus is possible, do it; otherwise stay.
 * Theseus loses if the Minotaur is ever on his cell.
 */
(function (root) {
  'use strict';

  var DIRS = {
    up: { dx: 0, dy: -1 },
    down: { dx: 0, dy: 1 },
    left: { dx: -1, dy: 0 },
    right: { dx: 1, dy: 0 },
    wait: { dx: 0, dy: 0 }
  };

  function key(x, y) { return x + ',' + y; }

  /** Builds a fast lookup structure from a level description. */
  function compile(level) {
    var w = level.w, h = level.h;
    var H = new Set(level.wallsH.map(function (p) { return key(p[0], p[1]); }));
    var V = new Set(level.wallsV.map(function (p) { return key(p[0], p[1]); }));
    var ex = level.exit; // {x, y} outside the board
    for (var x = 0; x < w; x++) {
      if (!(ex.y === -1 && ex.x === x)) H.add(key(x, 0));
      if (!(ex.y === h && ex.x === x)) H.add(key(x, h));
    }
    for (var y = 0; y < h; y++) {
      if (!(ex.x === -1 && ex.y === y)) V.add(key(0, y));
      if (!(ex.x === w && ex.y === y)) V.add(key(w, y));
    }
    return { w: w, h: h, H: H, V: V, exit: ex };
  }

  function inBoard(b, x, y) { return x >= 0 && y >= 0 && x < b.w && y < b.h; }
  function isExit(b, x, y) { return x === b.exit.x && y === b.exit.y; }

  /** True if a wall blocks moving from (x, y) by (dx, dy). */
  function blocked(b, x, y, dx, dy) {
    if (dx === 1) return b.V.has(key(x + 1, y));
    if (dx === -1) return b.V.has(key(x, y));
    if (dy === 1) return b.H.has(key(x, y + 1));
    if (dy === -1) return b.H.has(key(x, y));
    return false;
  }

  /** Can Theseus move this way? (He may step onto the exit.) */
  function canTheseusMove(b, t, dir) {
    var d = DIRS[dir];
    if (dir === 'wait') return true;
    if (blocked(b, t.x, t.y, d.dx, d.dy)) return false;
    var nx = t.x + d.dx, ny = t.y + d.dy;
    return inBoard(b, nx, ny) || isExit(b, nx, ny);
  }

  /** One Minotaur step. Returns {x, y, dx, dy, moved, wanted} (wanted: direction it tried). */
  function minotaurStep(b, m, t) {
    var tx = t.x, ty = t.y;
    var sx = Math.sign(tx - m.x), sy = Math.sign(ty - m.y);
    if (sx !== 0 && !blocked(b, m.x, m.y, sx, 0) && inBoard(b, m.x + sx, m.y)) {
      return { x: m.x + sx, y: m.y, dx: sx, dy: 0, moved: true };
    }
    if (sy !== 0 && !blocked(b, m.x, m.y, 0, sy) && inBoard(b, m.x, m.y + sy)) {
      return { x: m.x, y: m.y + sy, dx: 0, dy: sy, moved: true };
    }
    var wanted = sx !== 0 ? { dx: sx, dy: 0 } : { dx: 0, dy: sy };
    return { x: m.x, y: m.y, dx: 0, dy: 0, moved: false, wanted: wanted };
  }

  /**
   * Plays one full turn. Returns null if Theseus cannot move that way, else
   * { t, m, steps: [step1, step2], result: 'win' | 'lose' | null }.
   */
  function turn(b, state, dir) {
    if (!canTheseusMove(b, state.t, dir)) return null;
    var d = DIRS[dir];
    var t = { x: state.t.x + d.dx, y: state.t.y + d.dy };
    if (isExit(b, t.x, t.y)) return { t: t, m: state.m, steps: [], result: 'win' };
    if (t.x === state.m.x && t.y === state.m.y) return { t: t, m: state.m, steps: [], result: 'lose' };
    var m = state.m, steps = [];
    for (var i = 0; i < 2; i++) {
      var s = minotaurStep(b, m, t);
      steps.push(s);
      m = { x: s.x, y: s.y };
      if (m.x === t.x && m.y === t.y) return { t: t, m: m, steps: steps, result: 'lose' };
    }
    return { t: t, m: m, steps: steps, result: null };
  }

  /** Breadth-first search over (Theseus, Minotaur) positions. Returns the shortest list of moves or null. */
  function solve(level) {
    var b = compile(level);
    var start = { t: level.theseus, m: level.minotaur };
    var id = function (s) { return s.t.x + ',' + s.t.y + '|' + s.m.x + ',' + s.m.y; };
    var seen = new Map(); seen.set(id(start), null);
    var queue = [start];
    var order = ['up', 'down', 'left', 'right', 'wait'];
    while (queue.length) {
      var s = queue.shift();
      for (var i = 0; i < order.length; i++) {
        var r = turn(b, s, order[i]);
        if (!r || r.result === 'lose') continue;
        if (r.result === 'win') {
          var path = [order[i]], cur = id(s);
          while (seen.get(cur)) { path.unshift(seen.get(cur).dir); cur = seen.get(cur).from; }
          return path;
        }
        var ns = { t: r.t, m: r.m }, nid = id(ns);
        if (seen.has(nid)) continue;
        seen.set(nid, { from: id(s), dir: order[i] });
        queue.push(ns);
      }
    }
    return null;
  }

  var api = { DIRS: DIRS, compile: compile, blocked: blocked, canTheseusMove: canTheseusMove,
              minotaurStep: minotaurStep, turn: turn, solve: solve, inBoard: inBoard, isExit: isExit };
  root.TMLogic = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
