/*
 * Rule tests for docs/js/logic.js and the shipped levels.
 * Run: node tools/test-logic.js   (exits with code 1 on any failure)
 */
const L = require('../docs/js/logic.js');
require('../docs/js/levels.js');
const LEVELS = globalThis.TMLevels;
const C = require('./levelcheck.js');
const fs = require('fs');
const path = require('path');
// texts (i18n.js is a browser script: run it against a stand-in window)
const I18N = (() => {
  const win = {};
  new Function('window', fs.readFileSync(path.join(__dirname, '..', 'docs', 'js', 'i18n.js'), 'utf8'))(win);
  return win.TMI18n.STRINGS;
})();

let failed = 0, passed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; return; }
  failed++;
  console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail));
}

// An open 5x5 board with the exit on the right of row 2.
function board(extra) {
  return Object.assign({ w: 5, h: 5, wallsH: [], wallsV: [], exit: { x: 5, y: 2 },
                         theseus: { x: 0, y: 0 }, minotaur: { x: 4, y: 4 } }, extra || {});
}

// ---- walls block in both directions, borders block, exit gap is open
{
  const b = L.compile(board({ wallsV: [[2, 1]], wallsH: [[3, 3]] }));
  check('wall left of (2,1) blocks moving right from (1,1)', L.blocked(b, 1, 1, 1, 0));
  check('wall left of (2,1) blocks moving left from (2,1)', L.blocked(b, 2, 1, -1, 0));
  check('wall top of (3,3) blocks moving down from (3,2)', L.blocked(b, 3, 2, 0, 1));
  check('wall top of (3,3) blocks moving up from (3,3)', L.blocked(b, 3, 3, 0, -1));
  check('no wall between (0,0) and (1,0)', !L.blocked(b, 0, 0, 1, 0));
  check('outer border blocks left from (0,0)', !L.canTheseusMove(b, { x: 0, y: 0 }, 'left'));
  check('outer border blocks up from (0,0)', !L.canTheseusMove(b, { x: 0, y: 0 }, 'up'));
  check('outer border blocks right from (4,1)', !L.canTheseusMove(b, { x: 4, y: 1 }, 'right'));
  check('exit gap open: right from (4,2)', L.canTheseusMove(b, { x: 4, y: 2 }, 'right'));
  check('wait is always allowed', L.canTheseusMove(b, { x: 0, y: 0 }, 'wait'));
}

// ---- Minotaur step priority
{
  const b = L.compile(board());
  let s = L.minotaurStep(b, { x: 4, y: 4 }, { x: 1, y: 1 });
  check('prefers horizontal when both differ', s.moved && s.x === 3 && s.y === 4, s);
  s = L.minotaurStep(b, { x: 2, y: 4 }, { x: 2, y: 1 });
  check('moves vertically when same column', s.moved && s.x === 2 && s.y === 3, s);
  const b2 = L.compile(board({ wallsV: [[4, 4]] }));
  s = L.minotaurStep(b2, { x: 4, y: 4 }, { x: 1, y: 1 });
  check('falls back to vertical when horizontal is walled', s.moved && s.x === 4 && s.y === 3, s);
  const b3 = L.compile(board({ wallsV: [[4, 4]], wallsH: [[4, 4]] }));
  s = L.minotaurStep(b3, { x: 4, y: 4 }, { x: 1, y: 1 });
  check('stays when both are walled', !s.moved && s.x === 4 && s.y === 4, s);
  const b4 = L.compile(board({ wallsV: [[3, 2]] }));
  s = L.minotaurStep(b4, { x: 3, y: 2 }, { x: 0, y: 2 });
  check('same row, wall in the way: stays (never moves away)', !s.moved, s);
  s = L.minotaurStep(b, { x: 4, y: 2 }, { x: 5, y: 2 });
  check('never steps onto the exit', !(s.x === 5), s);
}

// ---- full turns
{
  const lv = board({ theseus: { x: 0, y: 2 }, minotaur: { x: 4, y: 2 } });
  const b = L.compile(lv);
  let r = L.turn(b, { t: lv.theseus, m: lv.minotaur }, 'right');
  check('Minotaur takes two steps per turn', r.m.x === 2 && r.m.y === 2 && r.result === null, r);
  r = L.turn(b, { t: { x: 1, y: 2 }, m: { x: 2, y: 2 } }, 'right');
  check('stepping onto the Minotaur loses', r.result === 'lose', r);
  r = L.turn(b, { t: { x: 0, y: 2 }, m: { x: 2, y: 2 } }, 'right');
  check('caught on first Minotaur step', r.result === 'lose' && r.steps.length === 1, r);
  r = L.turn(b, { t: { x: 0, y: 2 }, m: { x: 3, y: 2 } }, 'right');
  check('caught on second Minotaur step', r.result === 'lose' && r.steps.length === 2, r);
  r = L.turn(b, { t: { x: 4, y: 2 }, m: { x: 3, y: 2 } }, 'right');
  check('reaching the exit wins before the Minotaur moves', r.result === 'win' && r.steps.length === 0, r);
  r = L.turn(b, { t: { x: 0, y: 0 }, m: { x: 4, y: 4 } }, 'up');
  check('moving into a wall is refused', r === null, r);
  // lose only ever happens with both on the same cell
  for (let i = 0; i < 2000; i++) {
    const t = { x: i % 5, y: (i * 7) % 5 }, m = { x: (i * 3) % 5, y: (i * 11) % 5 };
    if (t.x === m.x && t.y === m.y) continue;
    for (const d of ['up', 'down', 'left', 'right', 'wait']) {
      const rr = L.turn(b, { t, m }, d);
      if (rr && rr.result === 'lose') {
        check('lose implies same cell', rr.t.x === rr.m.x && rr.t.y === rr.m.y, { t, m, d, rr });
      }
      if (rr && rr.steps) for (const st of rr.steps) {
        check('Minotaur moves at most one cell per step', Math.abs(st.dx) + Math.abs(st.dy) <= 1, st);
      }
    }
  }
}

// ---- shipped levels
LEVELS.forEach((lv, i) => {
  const sol = L.solve(lv);
  check('level ' + (i + 1) + ' is solvable', !!sol);
  check('level ' + (i + 1) + ' par matches solver', sol && sol.length === lv.par, { par: lv.par, solver: sol && sol.length });
  // replay the stored solution
  const b = L.compile(lv);
  let s = { t: lv.theseus, m: lv.minotaur }, result = null;
  for (const d of lv.solution.split(' ')) {
    const r = L.turn(b, s, d);
    if (!r) { result = 'illegal ' + d; break; }
    if (r.result) { result = r.result; break; }
    s = { t: r.t, m: r.m };
  }
  check('level ' + (i + 1) + ' stored solution wins', result === 'win', result);
  check('level ' + (i + 1) + ' exit is on the right edge', lv.exit.x === lv.w);
  check('level ' + (i + 1) + ' start cells differ', !(lv.theseus.x === lv.minotaur.x && lv.theseus.y === lv.minotaur.y));
  check('level ' + (i + 1) + ' has no fenced-off areas', C.connected(lv));
  if (i > 0) check('level ' + (i + 1) + ': walking straight out loses', C.naiveLoses(lv));
  if (i > 0) {
    const prev = LEVELS[i - 1];
    check('level ' + (i + 1) + ' is not shorter than the one before', lv.par >= prev.par, { par: lv.par, before: prev.par });
    check('level ' + (i + 1) + ' board is not smaller than the one before', lv.w * lv.h >= prev.w * prev.h);
  }
  // floor tiles exist
  ['plain', 'compass', lv.floor && lv.floor.a, lv.floor && lv.floor.b].filter(Boolean).forEach(n => {
    check('level ' + (i + 1) + ' tile ' + n + ' exists', fs.existsSync(path.join(__dirname, '..', 'docs', 'assets', 'tiles', n + '.png')));
  });
});
check('thirty levels', LEVELS.length === 30, LEVELS.length);
check('level 1 is short (at most 5 moves)', LEVELS[0].par <= 5, LEVELS[0].par);
check('level 1 board is small', LEVELS[0].w * LEVELS[0].h <= 16);

// ---- floor layouts are mirror-symmetric (render.js floorTile, loaded without a browser)
{
  const src = fs.readFileSync(path.join(__dirname, '..', 'docs', 'js', 'render.js'), 'utf8');
  const win = { devicePixelRatio: 1 };
  new Function('window', src)(win);
  const floorTile = win.TMRender.floorTile;
  LEVELS.forEach((lv, i) => {
    let sym = true;
    for (let y = 0; y < lv.h; y++) for (let x = 0; x < lv.w; x++) {
      const t = floorTile(lv.floor, lv.w, lv.h, x, y);
      if (t !== floorTile(lv.floor, lv.w, lv.h, lv.w - 1 - x, y) || t !== floorTile(lv.floor, lv.w, lv.h, x, lv.h - 1 - y)) sym = false;
    }
    check('level ' + (i + 1) + ' floor is mirror-symmetric', sym);
  });
}

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
