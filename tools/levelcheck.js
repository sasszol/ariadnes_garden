/*
 * Level analysis shared by the level generator and the tests. Uses the game's
 * own rules (docs/js/logic.js).
 *
 *  connected(level)   every cell can be reached from every other (no fenced-off areas)
 *  shortestWalk(level) shortest route to the exit, ignoring the Minotaur
 *  naiveLoses(level)  walking that route gets Theseus caught (he has to outwit him)
 *  winnable(level)    set of state ids from which Theseus can still escape
 *  analyse(level)     { par, solution, naiveLoses, detours, traps, blocked, walls }
 *    detours: moves in the best solution that wait or step away from the exit
 *    traps:   moves along the best solution's path that are safe right now but
 *             lead to a position from which escape is impossible
 *    blocked: Minotaur steps stopped by a hedge during the best solution
 */
const L = require('../docs/js/logic.js');

const MOVES = ['up', 'down', 'left', 'right', 'wait'];
const id = (t, m) => t.x + ',' + t.y + '|' + m.x + ',' + m.y;

function connected(level) {
  const b = L.compile(level), seen = new Set(['0,0']), q = [{ x: 0, y: 0 }];
  while (q.length) {
    const c = q.pop();
    for (const d of ['up', 'down', 'left', 'right']) {
      if (L.blocked(b, c.x, c.y, L.DIRS[d].dx, L.DIRS[d].dy)) continue;
      const n = { x: c.x + L.DIRS[d].dx, y: c.y + L.DIRS[d].dy };
      if (!L.inBoard(b, n.x, n.y) || seen.has(n.x + ',' + n.y)) continue;
      seen.add(n.x + ',' + n.y); q.push(n);
    }
  }
  return seen.size === level.w * level.h;
}

function shortestWalk(level) {
  const b = L.compile(level), s = level.theseus;
  const q = [s], prev = new Map([[s.x + ',' + s.y, null]]);
  while (q.length) {
    const c = q.shift();
    for (const d of ['up', 'down', 'left', 'right']) {
      if (!L.canTheseusMove(b, c, d)) continue;
      const n = { x: c.x + L.DIRS[d].dx, y: c.y + L.DIRS[d].dy }, k = n.x + ',' + n.y;
      if (prev.has(k)) continue;
      prev.set(k, { from: c.x + ',' + c.y, d });
      if (L.isExit(b, n.x, n.y)) {
        const path = []; let cur = k;
        while (prev.get(cur)) { path.unshift(prev.get(cur).d); cur = prev.get(cur).from; }
        return path;
      }
      q.push(n);
    }
  }
  return null;
}

function naiveLoses(level) {
  const path = shortestWalk(level);
  if (!path) return true;
  const b = L.compile(level);
  let s = { t: level.theseus, m: level.minotaur };
  for (const d of path) {
    const r = L.turn(b, s, d);
    if (r.result === 'lose') return true;
    if (r.result === 'win') return false;
    s = { t: r.t, m: r.m };
  }
  return true;
}

function winnable(level) {
  const b = L.compile(level), states = [];
  for (let tx = 0; tx < level.w; tx++) for (let ty = 0; ty < level.h; ty++)
    for (let mx = 0; mx < level.w; mx++) for (let my = 0; my < level.h; my++)
      if (tx !== mx || ty !== my) states.push({ t: { x: tx, y: ty }, m: { x: mx, y: my } });
  const win = new Set();
  let changed = true;
  while (changed) {
    changed = false;
    for (const s of states) {
      const k = id(s.t, s.m);
      if (win.has(k)) continue;
      for (const d of MOVES) {
        const r = L.turn(b, s, d);
        if (r && (r.result === 'win' || (!r.result && win.has(id(r.t, r.m))))) { win.add(k); changed = true; break; }
      }
    }
  }
  return win;
}

function analyse(level) {
  const sol = L.solve(level);
  if (!sol) return null;
  const b = L.compile(level), win = winnable(level), ex = level.exit;
  let s = { t: level.theseus, m: level.minotaur }, detours = 0, traps = 0, blocked = 0;
  for (const d of sol) {
    for (const alt of MOVES) {
      if (alt === d) continue;
      const r = L.turn(b, s, alt);
      if (r && !r.result && !win.has(id(r.t, r.m))) traps++;
    }
    const r = L.turn(b, s, d);
    const before = Math.abs(s.t.x - ex.x) + Math.abs(s.t.y - ex.y);
    const after = Math.abs(r.t.x - ex.x) + Math.abs(r.t.y - ex.y);
    if (d === 'wait' || after > before) detours++;
    blocked += r.steps.filter(st => !st.moved).length;
    s = { t: r.t, m: r.m };
  }
  return { par: sol.length, solution: sol, naiveLoses: naiveLoses(level), detours, traps, blocked,
           walls: level.wallsH.length + level.wallsV.length };
}

module.exports = { connected, shortestWalk, naiveLoses, winnable, analyse };
