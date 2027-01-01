/*
 * Browser self-test for the game page. Not loaded by the game itself.
 * Load it into the running page (e.g. add a script tag from the console), then:
 *   TMSelfTest.solutions()            -> plays every level's solution with key presses
 *   TMSelfTest.fuzz({ episodes: 30 }) -> random input at random timing, checking invariants
 * Both return a Promise of { passed, failed, failures: [...] }.
 *
 * Invariants checked after every action, once animations have settled:
 *  - drawn positions equal the game state (nobody is drawn somewhere else);
 *  - status 'lost' exactly when Theseus and the Minotaur share a cell, 'won' exactly on the exit;
 *  - replaying the move log through TMLogic from the level start gives the same
 *    state, and no earlier move in the log had already ended the game;
 *  - moves == log length == history length;
 *  - holding a key (auto-repeat) makes at most one move; a burst of keys at most two;
 *  - no uncaught errors.
 */
(function () {
  'use strict';
  var G = window.TMGame, Logic = window.TMLogic, LEVELS = window.TMLevels;
  var errors = [];
  window.addEventListener('error', function (e) { errors.push(String(e.message || e)); });

  var seed = 1;
  function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
  function ri(n) { return Math.floor(rnd() * n); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function key(k, repeat) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: k, repeat: !!repeat, bubbles: true }));
  }
  async function settle() {
    for (var i = 0; i < 400; i++) {
      var ready = document.body.classList.contains('ready');   // images loaded, level started
      if (ready && !G.busy() && !G.pending()) return;
      await sleep(25);
    }
    throw new Error('animations never settled');
  }
  function clickCell(x, y) {
    var c = document.getElementById('canvas'), r = c.getBoundingClientRect();
    var R = window.TMRender, cell = R.CELL;
    // logical to client: use the renderer's own geometry
    var lw = c.width / Math.min(2, window.devicePixelRatio || 1), lh = c.height / Math.min(2, window.devicePixelRatio || 1);
    var m = R.MARGIN;
    var lx = m.left + (x + 0.5) * cell, ly = m.top + (y + 0.5) * cell;
    var cx = r.left + lx * r.width / lw, cy = r.top + ly * r.height / lh;
    c.dispatchEvent(new MouseEvent('click', { clientX: cx, clientY: cy, bubbles: true }));
  }

  var passed = 0, failures = [];
  function check(cond, msg, ctx) {
    if (cond) { passed++; return true; }
    failures.push(msg + (ctx ? ' | ' + JSON.stringify(ctx) : ''));
    return false;
  }

  function same(a, b) { return a.x === b.x && a.y === b.y; }

  function verify(label) {
    var s = G.state(), v = G.view(), li = G.level(), lv = LEVELS[li];
    var ctx = { label: label, level: li, t: s.t, m: s.m, status: s.status, log: s.log.join(' ') };
    check(v.theseus && v.theseus.x === s.t.x && v.theseus.y === s.t.y, 'Theseus drawn where he is', ctx);
    check(v.minotaur && v.minotaur.x === s.m.x && v.minotaur.y === s.m.y, 'Minotaur drawn where he is', ctx);
    check((s.status === 'lost') === same(s.t, s.m), "'lost' exactly when both share a cell", ctx);
    check((s.status === 'won') === Logic.isExit(Logic.compile(lv), s.t.x, s.t.y), "'won' exactly on the exit", ctx);
    check(s.moves === s.log.length && s.history.length === s.log.length, 'moves, log and history agree', ctx);
    // replay
    var b = Logic.compile(lv), st = { t: lv.theseus, m: lv.minotaur }, ok = true, early = false;
    for (var i = 0; i < s.log.length; i++) {
      var r = Logic.turn(b, st, s.log[i]);
      if (!r) { ok = false; break; }
      st = { t: r.t, m: r.m };
      if (r.result && i < s.log.length - 1) early = true;
      if (i === s.log.length - 1) {
        check((r.result === 'lose') === (s.status === 'lost') && (r.result === 'win') === (s.status === 'won'),
              'replayed result matches status', ctx);
      }
    }
    check(ok, 'every logged move is legal', ctx);
    check(!early, 'no move after the game ended', ctx);
    check(same(st.t, s.t) && same(st.m, s.m), 'replay reproduces positions', ctx);
    var ov = document.getElementById('overlay');
    check(ov.hidden === (s.status === 'playing'), 'overlay shown exactly when the game is over', ctx);
  }


  // The game's drawing loop must keep running. Browsers stop animation frames
  // for hidden pages (sometimes without setting document.hidden), so compare
  // with an independent frame probe: if the browser painted, the game must have too.
  async function drawingAlive(label) {
    var probe = 0, live = true;
    (function tick() { if (live) { probe++; requestAnimationFrame(tick); } })();
    var f0 = G.frames();
    await sleep(300);
    live = false;
    if (probe < 3) return;                    // page not being painted: nothing to compare
    check(G.frames() - f0 >= probe - 2, 'drawing loop still running', { label: label, probe: probe, game: G.frames() - f0 });
  }

  var DIRKEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd'];
  var DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

  async function action() {
    var s = G.state(), r = rnd(), before = s.moves, label;
    if (s.status !== 'playing' && r < 0.6) {
      var btns = document.querySelectorAll('#overlay [data-act]');
      var b = btns[ri(btns.length)];
      label = 'overlay ' + (b && b.getAttribute('data-act'));
      if (b) b.click();
      await settle(); verify(label); return;
    }
    if (r < 0.40) {                       // single key, sometimes mid-animation
      label = 'key';
      key(DIRKEYS[ri(DIRKEYS.length)]);
      if (rnd() < 0.5) { await sleep(ri(300)); key(DIRKEYS[ri(DIRKEYS.length)]); label = 'key+key'; }
    } else if (r < 0.55) {                // held key: one press then auto-repeats
      label = 'held';
      await settle(); before = G.state().moves;
      var k = DIRKEYS[ri(DIRKEYS.length)];
      key(k);
      for (var i = 0; i < 3 + ri(12); i++) { await sleep(30); key(k, true); }
      await settle();
      check(G.state().moves - before <= 1, 'holding a key moves at most once', { moves: G.state().moves, before: before });
    } else if (r < 0.65) {                // burst
      label = 'burst';
      await settle(); before = G.state().moves;
      for (var j = 0; j < 2 + ri(4); j++) { key(DIRKEYS[ri(DIRKEYS.length)]); await sleep(ri(40)); }
      await settle();
      check(G.state().moves - before <= 2, 'a burst makes at most two moves', { moves: G.state().moves, before: before });
    } else if (r < 0.75) {                // click a neighbouring cell (or own cell = wait)
      label = 'click';
      var t = G.state().t, d = ['up', 'down', 'left', 'right', 'stay'][ri(5)];
      var dd = DIRS[d] || [0, 0];
      clickCell(t.x + dd[0], t.y + dd[1]);
    } else if (r < 0.82) { label = 'wait'; key(rnd() < 0.5 ? ' ' : '.'); }
    else if (r < 0.92) { label = 'undo'; if (rnd() < 0.5) await sleep(ri(200)); key(['z', 'u', 'Backspace'][ri(3)]); }
    else if (r < 0.96) { label = 'hint'; key('h'); }
    else { label = 'restart'; key('r'); }
    await settle();
    verify(label);
  }

  async function fuzz(opts) {
    opts = opts || {};
    seed = opts.seed || 12345;
    passed = 0; failures = []; errors.length = 0;
    var episodes = opts.episodes || 20, steps = opts.steps || 40;
    await settle();
    for (var e = 0; e < episodes; e++) {
      var li = e % LEVELS.length;
      G.start(li);
      await settle();
      verify('start level ' + li);
      await drawingAlive('episode ' + e);
      for (var a = 0; a < steps; a++) await action();
    }
    await drawingAlive('end of fuzz');
    check(errors.length === 0, 'no uncaught errors', errors);
    return { passed: passed, failed: failures.length, failures: failures.slice(0, 20) };
  }

  var KEY_OF = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', wait: ' ' };
  async function solutions(opts) {
    opts = opts || {};
    passed = 0; failures = []; errors.length = 0;
    await settle();
    for (var li = 0; li < LEVELS.length; li++) {
      G.start(li);
      await settle();
      var moves = LEVELS[li].solution.split(' ');
      for (var i = 0; i < moves.length; i++) {
        key(KEY_OF[moves[i]]);
        if (opts.burst) { if (i % opts.burst === opts.burst - 1) await settle(); else await sleep(20); }
        else await settle();
      }
      await settle();
      verify('solution ' + li);
      await drawingAlive('solution ' + li);
      var s = G.state();
      check(s.status === 'won' && s.moves === LEVELS[li].par, 'level ' + (li + 1) + ' won at par', { status: s.status, moves: s.moves });
    }
    check(errors.length === 0, 'no uncaught errors', errors);
    return { passed: passed, failed: failures.length, failures: failures.slice(0, 20) };
  }

  window.TMSelfTest = { fuzz: fuzz, solutions: solutions };
})();
