/*
 * Game controller: loads images, runs turns with animation, handles input,
 * undo/restart/hint, win and lose, language switching, and remembers the best
 * result per level.
 *
 * Input rules (these prevent moves the player did not mean):
 *  - keyboard auto-repeat (holding a key) is ignored: one press = one move;
 *  - a key pressed while an animation plays is remembered (only the latest one)
 *    and played when the animation ends; it is dropped if Theseus bumps into a
 *    hedge, or on undo, restart and level change;
 *  - undo and restart always work immediately: running animations are finished first.
 */
(function () {
  'use strict';

  var Logic = window.TMLogic, LEVELS = window.TMLevels, I18N = window.TMI18n, t = I18N.t;
  var FACING = { up: 'n', down: 's', left: 'w', right: 'e' };
  var DIR_OF = { '0,-1': 'up', '0,1': 'down', '-1,0': 'left', '1,0': 'right' };
  var T_STEP = 280, M_STEP = 220, BUMP = 220;
  // facing angle in degrees, clockwise from north (render.js picks the painted facing)
  var ANGLE = { n: 0, e: 90, s: 180, w: 270 };

  // ------------------------------------------------------------ assets
  // plain + exit tile + every accent tile the levels use
  var TILE_NAMES = ['plain', 'compass'];
  LEVELS.forEach(function (lv) {
    [lv.floor && lv.floor.a, lv.floor && lv.floor.b].forEach(function (n) {
      if (n && TILE_NAMES.indexOf(n) < 0) TILE_NAMES.push(n);
    });
  });
  var HEDGE_NAMES = ['straight-h', 'straight-v', 'flowers-pink', 'flowers-white', 'knot'];

  function loadImage(src, tries) {
    tries = tries == null ? 3 : tries;
    return new Promise(function (resolve, reject) {
      var im = new Image();
      im.onload = function () { resolve(im); };
      im.onerror = function () {
        if (tries > 1) setTimeout(function () { loadImage(src, tries - 1).then(resolve, reject); }, 300);
        else reject(new Error('Could not load ' + src));
      };
      im.src = src + (window.ASSET_VERSION ? '?v=' + window.ASSET_VERSION : '');
    });
  }

  function loadAll() {
    var images = { tiles: {}, hedges: {}, sprites: { theseus: {}, minotaur: {} } };
    var jobs = [];
    TILE_NAMES.forEach(function (n) {
      jobs.push(loadImage('assets/tiles/' + n + '.png').then(function (im) { images.tiles[n] = im; }));
    });
    HEDGE_NAMES.forEach(function (n) {
      jobs.push(loadImage('assets/hedges/' + n + '.png').then(function (im) { images.hedges[n] = im; }));
    });
    ['theseus', 'minotaur'].forEach(function (who) {
      var files = window.TMRender.spriteFiles(who);
      Object.keys(files).forEach(function (key) {
        jobs.push(loadImage(files[key]).then(function (im) { images.sprites[who][key] = im; }));
      });
    });
    return Promise.all(jobs).then(function () { return images; });
  }

  // ------------------------------------------------------------ state
  var el = {};
  var renderer, board, level, levelIndex = 0;
  var state;           // { t, m, tDir, mDir, moves, history, log, status }
  var anim = null;     // running animation step: { start, dur, update(p), done() }
  var queue = [];      // animation steps still to run; { instant: fn } entries run immediately
  var pending = null;  // one key pressed during an animation, played afterwards
  var hintCell = null;
  var overlayKind = null, overlayStars = 0;
  var view = { theseus: null, minotaur: null, flash: 0 };
  var drawCount = 0;  // frames drawn (the self-test checks drawing never stops)

  // v2: the level set changed, so results from the first prototype don't carry over
  function bestKey(i) { return 'ariadnes-garden.v2.best.' + i; }
  function getBest(i) {
    try { var v = localStorage.getItem(bestKey(i)); return v ? Number(v) : null; } catch (e) { return null; }
  }
  function setBest(i, v) { try { localStorage.setItem(bestKey(i), String(v)); } catch (e) { /* storage blocked */ } }
  function starsFor(moves, par) {
    if (moves <= par) return 3;
    if (moves <= par + Math.ceil(par * 0.3)) return 2;
    return 1;
  }
  // Levels open one by one: level 1 always, each next one after escaping the one before.
  // ?unlock=all in the address opens every level (for previewing and testing).
  var UNLOCK_ALL = /[?&]unlock=all\b/.test(location.search);
  function isUnlocked(i) { return UNLOCK_ALL || i === 0 || getBest(i - 1) != null; }
  /** The level to open on arrival: the first unlocked one not yet escaped, else the last. */
  function firstToPlay() {
    for (var i = 0; i < LEVELS.length; i++) if (isUnlocked(i) && getBest(i) == null) return i;
    return LEVELS.length - 1;
  }

  function startLevel(i) {
    if (!isUnlocked(i)) return;
    levelIndex = i;
    level = LEVELS[i];
    board = Logic.compile(level);
    renderer.setLevel(level, i);
    state = {
      t: { x: level.theseus.x, y: level.theseus.y },
      m: { x: level.minotaur.x, y: level.minotaur.y },
      moves: 0,
      history: [], log: [], status: 'playing'
    };
    state.tDir = facingTowards(state.t, level.exit) || 'e';
    state.mDir = facingTowards(state.m, state.t) || 's';
    anim = null; queue = []; pending = null; hintCell = null;
    syncView();
    view.flash = 0;
    hideOverlay();
    updateHud();
  }

  function syncView() {
    view.theseus = { x: state.t.x, y: state.t.y, angle: ANGLE[state.tDir] };
    view.minotaur = { x: state.m.x, y: state.m.y, angle: ANGLE[state.mDir] };
  }

  function facingTowards(a, b) {
    var dx = b.x - a.x, dy = b.y - a.y;
    if (Math.abs(dx) >= Math.abs(dy) && dx !== 0) return dx > 0 ? 'e' : 'w';
    if (dy !== 0) return dy > 0 ? 's' : 'n';
    return null;
  }

  function busy() { return !!(anim || queue.length); }

  // ------------------------------------------------------------ turns
  function requestMove(dir) {
    if (state.status !== 'playing') return;
    if (busy()) { pending = dir; return; }
    playTurn(dir);
  }

  function playTurn(dir) {
    hintCell = null;
    var r = Logic.turn(board, state, dir);
    if (!r) { pending = null; bumpTheseus(dir); return; }

    state.history.push({ t: state.t, m: state.m, tDir: state.tDir, mDir: state.mDir, moves: state.moves,
                         log: state.log.slice() });
    state.moves++;
    state.log.push(dir);
    var from = state.t;
    if (dir !== 'wait') {
      state.tDir = FACING[dir];
    }
    queue.push(walkStep('theseus', from, r.t, state.tDir, dir === 'wait' ? 160 : T_STEP));
    var m = state.m, mDir = state.mDir;
    r.steps.forEach(function (s) {
      if (s.moved) {
        mDir = FACING[DIR_OF[s.dx + ',' + s.dy]];
        queue.push(walkStep('minotaur', m, { x: s.x, y: s.y }, mDir, M_STEP));
        m = { x: s.x, y: s.y };
      } else if (s.wanted) {
        queue.push(bumpStep('minotaur', m, s.wanted));      // blocked: he keeps facing his last step
      }
    });
    state.t = r.t; state.m = r.m; state.mDir = mDir;
    var result = r.result;
    if (result === 'win') state.status = 'won';
    if (result === 'lose') state.status = 'lost';
    queue.push({ instant: function () { finishTurn(result); } });
    updateHud();
    nextAnim();
  }

  function finishTurn(result) {
    if (result === 'win') {
      pending = null;
      var stars = starsFor(state.moves, level.par);
      var best = getBest(levelIndex);
      var opensNext = best == null && levelIndex + 1 < LEVELS.length && !UNLOCK_ALL;
      if (best == null || state.moves < best) setBest(levelIndex, state.moves);
      if (opensNext) toast(t('unlocked'));
      showOverlay('win', stars);
    } else if (result === 'lose') {
      pending = null;
      queue.push(flashStep());
      showOverlay('lose');
    }
    updateHud();
  }

  /** Runs every remaining animation step to its end immediately. */
  function finishAnimations() {
    var guard = 0;
    while ((anim || queue.length) && guard++ < 100) {
      if (anim) { anim.update(1); anim.done(); anim = null; }
      while (queue.length) {
        var s = queue.shift();
        if (s.instant) s.instant(); else { s.update(1); s.done(); }
      }
    }
  }

  function undo() {
    pending = null;
    finishAnimations();
    var h = state.history.pop();
    if (!h) return;
    state.t = h.t; state.m = h.m; state.tDir = h.tDir; state.mDir = h.mDir;
    state.moves = h.moves; state.log = h.log;
    state.status = 'playing';
    syncView();
    view.flash = 0; hintCell = null;
    hideOverlay();
    updateHud();
  }

  function restart() { finishAnimations(); startLevel(levelIndex); }

  function hint() {
    if (state.status !== 'playing' || busy()) return;
    var copy = Object.assign({}, level, { theseus: state.t, minotaur: state.m });
    var sol = Logic.solve(copy);
    if (!sol) { toast(t('noEscape')); return; }
    var d = Logic.DIRS[sol[0]];
    hintCell = { x: state.t.x + d.dx, y: state.t.y + d.dy };
    toast(sol[0] === 'wait' ? t('hintWait') : t('hintMove', { left: sol.length }));
  }

  // ------------------------------------------------------------ animation
  /** Turns from the angle the character has when the step starts to the target, the short way round. */
  function turner(who, target) {
    var a0 = null, delta = 0;
    return function (q) {          // q: 0..1 share of the turn done
      if (a0 === null) {
        a0 = view[who] ? view[who].angle : target;
        delta = ((target - a0) % 360 + 540) % 360 - 180;     // -180..180
      }
      return a0 + delta * Math.min(1, q);
    };
  }

  function walkStep(who, from, to, dir, dur) {
    var turn = turner(who, ANGLE[dir]), still = from.x === to.x && from.y === to.y;
    return {
      dur: dur,
      update: function (p) {
        var e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        view[who] = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e,
                      angle: turn(p / 0.35),                              // turn during the first third
                      // the 4 painted walking frames play once per step; a slight bob adds weight
                      walk: still ? 0 : Math.min(3, Math.floor(p * 4)),
                      lift: still ? 0 : Math.abs(Math.sin(p * Math.PI * 2)) * 1.5 };
      },
      done: function () { view[who] = { x: to.x, y: to.y, angle: ANGLE[dir] }; }
    };
  }

  /**
   * A blocked step: a short nudge against the hedge. The character does not turn:
   * only a step actually taken sets the facing.
   */
  function bumpStep(who, at, wanted) {
    var angle = null;   // read when the nudge starts: earlier steps in the queue may turn him first
    return {
      dur: BUMP,
      update: function (p) {
        if (angle === null) angle = view[who] ? view[who].angle : 0;
        var k = Math.sin(p * Math.PI) * 5;
        view[who] = { x: at.x, y: at.y, angle: angle, ox: wanted.dx * k, oy: wanted.dy * k };
      },
      done: function () {
        if (angle === null) angle = view[who] ? view[who].angle : 0;
        view[who] = { x: at.x, y: at.y, angle: angle };
      }
    };
  }

  function bumpTheseus(dir) {
    if (dir === 'wait') return;
    var d = Logic.DIRS[dir];
    queue.push(bumpStep('theseus', state.t, { dx: d.dx, dy: d.dy }));
    nextAnim();
  }

  function flashStep() {
    return {
      dur: 600,
      update: function (p) { view.flash = Math.sin(p * Math.PI); },
      done: function () { view.flash = 0.35; }
    };
  }

  function nextAnim() {
    if (anim) return;
    while (queue.length && queue[0].instant) queue.shift().instant();
    if (anim) return;
    if (queue.length) { anim = queue.shift(); anim.start = performance.now(); return; }
    if (pending && state.status === 'playing') { var p = pending; pending = null; playTurn(p); }
  }

  // Advances the running animation. Called every frame, and also from a timer so
  // turns still complete when the page is hidden and the browser pauses frames.
  function advance() {
    if (!anim) return;
    // Always read the clock here: a frame's timestamp can be slightly older than
    // the moment an animation started, which would give a negative progress.
    var p = Math.max(0, Math.min(1, (performance.now() - anim.start) / anim.dur));
    anim.update(p);
    if (p >= 1) { anim.done(); anim = null; nextAnim(); }
  }

  function frame(now) {
    requestAnimationFrame(frame);   // first, so one bad frame can never stop drawing
    drawCount++;
    advance();
    var hints = [];
    if (state.status === 'playing' && !busy()) {
      ['up', 'down', 'left', 'right'].forEach(function (d) {
        if (Logic.canTheseusMove(board, state.t, d)) hints.push({ x: state.t.x + Logic.DIRS[d].dx, y: state.t.y + Logic.DIRS[d].dy });
      });
    }
    renderer.draw({ theseus: view.theseus, minotaur: view.minotaur,
                    hints: hints, hint: hintCell, flash: view.flash, time: now });
  }

  // ------------------------------------------------------------ UI
  function updateHud() {
    el.levelName.textContent = t('levelOf', { n: levelIndex + 1, total: LEVELS.length });
    el.moves.textContent = state.moves;
    el.par.textContent = level.par;
    var best = getBest(levelIndex);
    el.best.textContent = best == null ? '\u2013' : best;
    el.levelStars.innerHTML = best == null ? '' : starRow(starsFor(best, level.par));
    // previous / next: next opens once this level has been escaped
    el.prevLevel.disabled = levelIndex === 0;
    var hasNext = levelIndex + 1 < LEVELS.length, nextOpen = hasNext && isUnlocked(levelIndex + 1);
    el.nextLevel.disabled = !nextOpen;
    if (hasNext && !nextOpen) el.nextLevel.title = t('lockedNext');
    else el.nextLevel.removeAttribute('title');
  }

  function goToLevel(i) {
    if (i < 0 || i >= LEVELS.length || !isUnlocked(i)) return;
    finishAnimations();
    startLevel(i);
  }

  function starRow(n) {
    var s = '';
    for (var i = 0; i < 3; i++) s += '<span class="star' + (i < n ? ' on' : '') + '" aria-hidden="true"></span>';
    return '<span class="stars" role="img" aria-label="' + t('stars', { n: n }) + '">' + s + '</span>';
  }

  function showOverlay(kind, stars) {
    overlayKind = kind; overlayStars = stars || 0;
    var o = el.overlay;
    o.hidden = false;
    o.className = 'overlay ' + kind;
    var next = levelIndex + 1 < LEVELS.length;
    if (kind === 'win') {
      o.innerHTML = '<div class="card"><h2></h2>' + starRow(stars) + '<p class="msg"></p><div class="row">' +
        (next ? '<button type="button" class="pill primary" data-act="next"></button>' : '<p class="fin"></p>') +
        '<button type="button" class="pill" data-act="restart"></button></div></div>';
      o.querySelector('h2').textContent = t('escaped');
      o.querySelector('.msg').textContent = t('escapedText', { moves: state.moves, par: level.par });
      if (next) o.querySelector('[data-act="next"]').textContent = t('nextLevel');
      else o.querySelector('.fin').textContent = t('lastLevel');
      o.querySelector('[data-act="restart"]').textContent = t('playAgain');
    } else {
      o.innerHTML = '<div class="card"><h2></h2><p class="msg"></p><div class="row">' +
        '<button type="button" class="pill primary" data-act="undo"></button>' +
        '<button type="button" class="pill" data-act="restart"></button></div></div>';
      o.querySelector('h2').textContent = t('caught');
      o.querySelector('.msg').textContent = t('caughtText');
      o.querySelector('[data-act="undo"]').textContent = t('undoLast');
      o.querySelector('[data-act="restart"]').textContent = t('restart');
    }
    var first = o.querySelector('button');
    if (first) setTimeout(function () { first.focus(); }, 50);
    el.live.textContent = kind === 'win' ? t('liveWin', { moves: state.moves }) : t('liveLose');
  }

  function hideOverlay() { overlayKind = null; el.overlay.hidden = true; el.overlay.innerHTML = ''; }

  var toastTimer = null;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, 2600);
  }

  function setLanguage(l) {
    I18N.setLang(l);
    updateHud();
    if (overlayKind) showOverlay(overlayKind, overlayStars);
  }

  var KEYMAP = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
                 w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right' };

  function bind() {
    document.addEventListener('keydown', function (e) {
      var tag = e.target && e.target.tagName;
      if (tag && /input|textarea|select/i.test(tag)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var k = e.key;
      if (KEYMAP[k]) { e.preventDefault(); if (!e.repeat) requestMove(KEYMAP[k]); }
      else if (k === ' ' || k === '.') {
        if (tag === 'BUTTON') return;          // let Space press a focused button
        e.preventDefault(); if (!e.repeat) requestMove('wait');
      }
      else if (k === 'z' || k === 'Z' || k === 'u' || k === 'Backspace') { e.preventDefault(); if (!e.repeat) undo(); }
      else if ((k === 'r' || k === 'R') && !e.repeat) restart();
      else if ((k === 'h' || k === 'H') && !e.repeat) hint();
    });
    el.canvas.addEventListener('click', function (e) {
      if (state.status !== 'playing') return;
      var c = renderer.cellAt(e.clientX, e.clientY);
      var dx = c.x - state.t.x, dy = c.y - state.t.y;
      if (dx === 0 && dy === 0) requestMove('wait');
      else if (Math.abs(dx) + Math.abs(dy) === 1) requestMove(DIR_OF[dx + ',' + dy]);
    });
    el.undo.addEventListener('click', undo);
    el.wait.addEventListener('click', function () { requestMove('wait'); });
    el.restart.addEventListener('click', restart);
    el.hintBtn.addEventListener('click', hint);
    el.prevLevel.addEventListener('click', function () { goToLevel(levelIndex - 1); });
    el.nextLevel.addEventListener('click', function () { goToLevel(levelIndex + 1); });
    el.overlay.addEventListener('click', function (e) {
      var act = e.target && e.target.getAttribute('data-act');
      if (act === 'next') goToLevel(levelIndex + 1);
      if (act === 'restart') restart();
      if (act === 'undo') undo();
    });
    document.querySelectorAll('[data-lang]').forEach(function (b) {
      b.addEventListener('click', function () { setLanguage(b.getAttribute('data-lang')); });
    });
  }

  function init() {
    ['canvas', 'overlay', 'levelName', 'levelStars', 'prevLevel', 'nextLevel', 'moves', 'par', 'best', 'undo', 'wait', 'restart', 'hintBtn', 'toast', 'live']
      .forEach(function (id) { el[id] = document.getElementById(id); });
    I18N.apply();
    el.levelName.textContent = t('loading');
    loadAll().then(function (images) {
      renderer = new window.TMRender.Renderer(el.canvas, images);
      bind();
      startLevel(firstToPlay());
      document.body.classList.add('ready');
      requestAnimationFrame(frame);
      setInterval(advance, 50);
    }).catch(function (err) {
      el.levelName.textContent = t('loadError');
      console.error(err);
    });
  }

  // Read-only access for the self-test page and debugging.
  window.TMGame = {
    state: function () { return state; },
    view: function () { return view; },
    level: function () { return levelIndex; },
    start: goToLevel,                       // opens a level (only if unlocked)
    busy: busy,
    pending: function () { return pending; },
    frames: function () { return drawCount; }
  };

  document.addEventListener('DOMContentLoaded', init);
})();
