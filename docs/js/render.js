/*
 * Canvas renderer. Draws the board in logical pixels (cell = CELL px) and lets
 * CSS scale the canvas to fit. Static layers (floor, hedges, decorations) are
 * pre-rendered once per level; characters and hints are drawn per frame.
 */
(function (root) {
  'use strict';

  var CELL = 88;                 // logical cell size
  var THICK = 28;                // drawn hedge thickness (slim, so the tiles stay visible)
  var EXTEND = 9;                // how far a hedge run reaches past its end grid points
  var KNOT = 34;                 // drawn width of the topiary knot at junctions
  var CAP = 0.2;                 // share of a hedge piece's length used for each rounded end
  var GROUT = 3;                 // visible gap between tiles: this is the grid
  var MARGIN = { left: 40, right: CELL + 22, top: 40, bottom: 40 };
  // drawn size of a 232 px character frame: the Minotaur (up to 191 px with horns) is then
  // about 58 px and Theseus about 49 px, inside the 60 px between the hedges (CELL - THICK)
  var SPRITE = CELL * 0.8;

  // Character frames: 8 facings, 45 degrees apart clockwise from north, each with 4 walking
  // frames (assets/sprites/<who>/<file>-<k>.png). An entry is [file, extra turn, mirrored]:
  // Theseus's south frames are painted from behind (cloak at the bottom, like north), so
  // they are drawn turned round: cloak at the top, walking downwards.
  var FACINGS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
  var WALK_FRAMES = 4;
  var SPRITES = {
    theseus: { n: ['n', 0, false], ne: ['ne', 0, false], e: ['e', 0, false], se: ['se', 0, false],
               s: ['s', 180, false], sw: ['sw', 0, false], w: ['w', 0, false], nw: ['nw', 0, false] },
    minotaur: { n: ['n', 0, false], ne: ['ne', 0, false], e: ['e', 0, false], se: ['se', 0, false],
                s: ['s', 0, false], sw: ['sw', 0, false], w: ['w', 0, false], nw: ['nw', 0, false] }
  };
  /** The image files a character needs, as { key: url }; key is "<file>-<k>". */
  function spriteFiles(who, base) {
    var out = {};
    FACINGS.forEach(function (f) {
      var file = SPRITES[who][f][0];
      for (var k = 0; k < WALK_FRAMES; k++) out[file + '-' + k] = (base || '') + 'assets/sprites/' + who + '/' + file + '-' + k + '.png';
    });
    return out;
  }

  // Hedge styles. A run keeps one style for its whole length.
  var STYLE_H = ['straight-h', 'flowers-pink', 'straight-h', 'flowers-white'];
  var STYLE_V = ['straight-v', 'straight-v', 'flowers-pink', 'straight-v', 'flowers-white'];

  // Small deterministic hash so a level always looks the same.
  function hash(a, b, c) {
    var h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    return Math.abs(h ^ (h >>> 16));
  }

  function Renderer(canvas, images) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.img = images;
    this.level = null;
    // All hedge pieces lying horizontally; vertical pieces are turned once here and
    // turned back when drawn, so their painted light stays the same.
    this.pieces = {};
    var self = this;
    Object.keys(images.hedges).forEach(function (name) {
      var im = images.hedges[name];
      if (name !== 'straight-v') { self.pieces[name] = im; return; }
      var c = document.createElement('canvas');
      c.width = im.height; c.height = im.width;
      var g = c.getContext('2d');
      g.translate(0, im.width); g.rotate(-Math.PI / 2);
      g.drawImage(im, 0, 0);
      self.pieces[name] = c;
    });
  }

  Renderer.prototype.cellRect = function (x, y) {
    return { x: MARGIN.left + x * CELL, y: MARGIN.top + y * CELL };
  };

  /** Converts a canvas client position to a board cell (may be outside the board). */
  Renderer.prototype.cellAt = function (clientX, clientY) {
    var r = this.canvas.getBoundingClientRect();
    var sx = this.width / r.width, sy = this.height / r.height;
    var lx = (clientX - r.left) * sx - MARGIN.left, ly = (clientY - r.top) * sy - MARGIN.top;
    return { x: Math.floor(lx / CELL), y: Math.floor(ly / CELL) };
  };

  Renderer.prototype.setLevel = function (level, index) {
    this.level = level;
    this.index = index;
    this.board = root.TMLogic.compile(level);
    this.width = MARGIN.left + level.w * CELL + MARGIN.right;
    this.height = MARGIN.top + level.h * CELL + MARGIN.bottom;
    var dpr = Math.min(2, root.devicePixelRatio || 1);
    this.dpr = dpr;
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.canvas.style.aspectRatio = this.width + ' / ' + this.height;
    this.floorLayer = this.makeLayer(this.drawFloor.bind(this));
    this.hedgeLayer = this.makeLayer(this.drawHedges.bind(this));
  };

  Renderer.prototype.makeLayer = function (fn) {
    var c = document.createElement('canvas');
    c.width = this.canvas.width; c.height = this.canvas.height;
    var g = c.getContext('2d');
    g.scale(this.dpr, this.dpr);
    g.imageSmoothingQuality = 'high';
    fn(g);
    return c;
  };

  /**
   * Floor layout: which tile goes on cell (x, y). level.floor = { pattern, a, b }:
   * two accent tiles placed in a pattern, plain tiles everywhere else. Patterns
   * are written in "folded" coordinates (distance to the nearest edge across and
   * down), so every layout is mirror-symmetric left-right and top-bottom.
   */
  function floorTile(floor, w, h, x, y) {
    var fx = Math.min(x, w - 1 - x), fy = Math.min(y, h - 1 - y);
    var mx = Math.floor((w - 1) / 2), my = Math.floor((h - 1) / 2);
    var centre = fx === mx && fy === my, corner = fx === 0 && fy === 0;
    var A = floor.a, B = floor.b;
    switch (floor.pattern) {
      case 'center':    return centre ? A : corner ? B : 'plain';
      case 'corners':   return corner ? A : centre ? B : 'plain';
      case 'cross':     return centre ? B : (fx === mx || fy === my) ? A : 'plain';
      case 'diagonals': return centre ? B : fx === fy ? A : 'plain';
      case 'lattice':   return corner ? B : (fx % 2 === 1 && fy % 2 === 1) ? A : 'plain';
      case 'ring':      return centre ? B : (fx === 0 || fy === 0) ? A : 'plain';
      case 'checker':   return centre ? B : (fx + fy) % 2 === 1 ? A : 'plain';
      case 'rings':     return centre ? B : Math.min(fx, fy) % 2 === 0 ? A : 'plain';
      default:          return 'plain';
    }
  }

  Renderer.prototype.tileFor = function (x, y) {
    var L = this.level;
    return L.floor ? floorTile(L.floor, L.w, L.h, x, y) : 'plain';
  };

  Renderer.prototype.drawFloor = function (g) {
    var L = this.level, img = this.img;
    // grout bed under the whole board and under the exit cell
    g.fillStyle = '#d9c4a2';
    g.fillRect(MARGIN.left - GROUT, MARGIN.top - GROUT, L.w * CELL + GROUT * 2, L.h * CELL + GROUT * 2);
    var ex = this.cellRect(L.exit.x, L.exit.y);
    g.fillRect(ex.x - GROUT, ex.y - GROUT, CELL + GROUT * 2, CELL + GROUT * 2);
    for (var y = 0; y < L.h; y++) {
      for (var x = 0; x < L.w; x++) {
        var p = this.cellRect(x, y);
        g.drawImage(img.tiles[this.tileFor(x, y)], p.x + GROUT / 2, p.y + GROUT / 2, CELL - GROUT, CELL - GROUT);
      }
    }
    g.drawImage(img.tiles.compass, ex.x + GROUT / 2, ex.y + GROUT / 2, CELL - GROUT, CELL - GROUT);
    // soft wash over the grout so it reads as painted, not printed
    g.strokeStyle = 'rgba(140, 100, 70, 0.35)';
    g.lineWidth = 1;
    for (var i = 0; i <= L.w; i++) {
      g.beginPath(); g.moveTo(MARGIN.left + i * CELL, MARGIN.top); g.lineTo(MARGIN.left + i * CELL, MARGIN.top + L.h * CELL); g.stroke();
    }
    for (var j = 0; j <= L.h; j++) {
      g.beginPath(); g.moveTo(MARGIN.left, MARGIN.top + j * CELL); g.lineTo(MARGIN.left + L.w * CELL, MARGIN.top + j * CELL); g.stroke();
    }
  };

  /**
   * Splits the walls into straight runs. A run is a line of wall edges along one
   * grid line; it is cut where another wall meets it, so each piece between two
   * junctions can get its own style. Returns { runs, knots, gates }.
   */
  Renderer.prototype.hedgeLayout = function () {
    var L = this.level, b = this.board, W = L.w, Hh = L.h;
    function hasH(x, y) { return b.H.has(x + ',' + y); }   // edge (x,y)-(x+1,y)
    function hasV(x, y) { return b.V.has(x + ',' + y); }   // edge (x,y)-(x,y+1)
    // which walls touch grid point (x, y)
    function arms(x, y) {
      return { l: hasH(x - 1, y), r: hasH(x, y), u: hasV(x, y - 1), d: hasV(x, y) };
    }
    function isJunction(a) {
      var n = a.l + a.r + a.u + a.d;
      return n >= 3 || (n === 2 && !(a.l && a.r) && !(a.u && a.d));
    }
    var runs = [], knots = [];
    var y, x, start;
    for (y = 0; y <= Hh; y++) {
      start = null;
      for (x = 0; x <= W; x++) {
        var on = x < W && hasH(x, y);
        if (start !== null && (!on || isJunction(arms(x, y)))) { runs.push({ v: false, x: start, y: y, len: x - start }); start = null; }
        if (on && start === null) start = x;
      }
    }
    for (x = 0; x <= W; x++) {
      start = null;
      for (y = 0; y <= Hh; y++) {
        var onv = y < Hh && hasV(x, y);
        if (start !== null && (!onv || isJunction(arms(x, y)))) { runs.push({ v: true, x: x, y: start, len: y - start }); start = null; }
        if (onv && start === null) start = y;
      }
    }
    for (y = 0; y <= Hh; y++) for (x = 0; x <= W; x++) if (isJunction(arms(x, y))) knots.push({ x: x, y: y });
    // gate posts either side of the exit gap
    var gates = [];
    if (L.exit.x === W) gates = [{ x: W, y: L.exit.y }, { x: W, y: L.exit.y + 1 }];
    else if (L.exit.x === -1) gates = [{ x: 0, y: L.exit.y }, { x: 0, y: L.exit.y + 1 }];
    else if (L.exit.y === -1) gates = [{ x: L.exit.x, y: 0 }, { x: L.exit.x + 1, y: 0 }];
    else gates = [{ x: L.exit.x, y: Hh }, { x: L.exit.x + 1, y: Hh }];
    return { runs: runs, knots: knots, gates: gates };
  };

  /** Draws part [sx, sx+sw] of a horizontal piece into [dx, dx+dw], centred on y = 0. */
  function slice(g, im, sx, sw, dx, dw, flip) {
    var pad = 0.6;   // tiny overlap so neighbouring slices leave no hairline
    if (!flip) { g.drawImage(im, sx, 0, sw, im.height, dx - pad / 2, -THICK / 2, dw + pad, THICK); return; }
    g.save();
    g.translate(dx + dw, 0); g.scale(-1, 1);
    g.drawImage(im, sx, 0, sw, im.height, -pad / 2, -THICK / 2, dw + pad, THICK);
    g.restore();
  }

  /**
   * One continuous hedge of the given length, drawn from u = 0 along the local x
   * axis: rounded end, middle segments, rounded end. Middle segments alternate
   * between the piece and its mirror image, so every join lines up exactly, and
   * are stretched a little so a whole number of them fits.
   */
  function drawRun(g, im, length) {
    var s = THICK / im.height;
    var capSrc = Math.round(im.width * CAP), midSrc = im.width - 2 * capSrc;
    var capLen = capSrc * s, midLen = midSrc * s;
    var avail = Math.max(1, length - 2 * capLen);
    var n = Math.max(1, Math.round(avail / midLen)), seg = avail / n;
    slice(g, im, 0, capSrc, 0, capLen, false);
    for (var i = 0; i < n; i++) slice(g, im, capSrc, midSrc, capLen + i * seg, seg, i % 2 === 1);
    var end = capLen + avail;
    if (n % 2 === 1) slice(g, im, im.width - capSrc, capSrc, end, capLen, false);
    else slice(g, im, 0, capSrc, end, capLen, true);   // mirrored left end continues a mirrored segment
  }

  Renderer.prototype.drawHedges = function (g) {
    var self = this, idx = this.index, lay = this.hedgeLayout();
    // Paint all hedges on their own canvas first, then lay that down with one
    // shadow, so overlapping pieces never stack their shadows.
    var c = document.createElement('canvas');
    c.width = this.canvas.width; c.height = this.canvas.height;
    var h = c.getContext('2d');
    h.scale(this.dpr, this.dpr);
    h.imageSmoothingQuality = 'high';

    var ordered = lay.runs.filter(function (r) { return r.v; }).concat(lay.runs.filter(function (r) { return !r.v; }));
    ordered.forEach(function (r) {
      var list = r.v ? STYLE_V : STYLE_H;
      var name = list[hash(r.x + 5, r.y + 9, idx * 7 + (r.v ? 3 : 1)) % list.length];
      var gx = MARGIN.left + r.x * CELL, gy = MARGIN.top + r.y * CELL;
      h.save();
      if (r.v) { h.translate(gx, gy - EXTEND); h.rotate(Math.PI / 2); }
      else h.translate(gx - EXTEND, gy);
      drawRun(h, self.pieces[name], r.len * CELL + EXTEND * 2);
      h.restore();
    });

    var knot = this.img.hedges.knot, kw = KNOT, kh = KNOT * 1.18;
    lay.knots.concat(lay.gates)
      .sort(function (a, b2) { return a.y - b2.y; })
      .forEach(function (k) {
        var px = MARGIN.left + k.x * CELL, py = MARGIN.top + k.y * CELL;
        // a little taller than wide, so it stands up from the hedge line like a post
        h.drawImage(knot, px - kw / 2, py - kh * 0.56, kw, kh);
      });

    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.shadowColor = 'rgba(80, 62, 34, 0.32)';
    g.shadowOffsetX = 1.5 * this.dpr;
    g.shadowOffsetY = 4 * this.dpr;      // shadow values are in device pixels
    g.shadowBlur = 5 * this.dpr;
    g.drawImage(c, 0, 0);
    g.restore();
  };

  function center(x, y) {
    return { x: MARGIN.left + (x + 0.5) * CELL, y: MARGIN.top + (y + 0.5) * CELL };
  }

  /**
   * view: {
   *   theseus: {x, y, angle, lift, ox, oy}, minotaur: {...}   angle: degrees clockwise from north
   *   hints: [{x, y}], hint: {x, y} | null, flash: 0..1, time
   * }
   */
  Renderer.prototype.draw = function (view) {
    var g = this.ctx, dpr = this.dpr;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.drawImage(this.floorLayer, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.imageSmoothingQuality = 'high';

    // move hints
    (view.hints || []).forEach(function (h) {
      var c = center(h.x, h.y);
      g.beginPath(); g.arc(c.x, c.y, CELL * 0.3, 0, Math.PI * 2);
      g.fillStyle = 'rgba(255, 251, 236, 0.45)'; g.fill();
      g.lineWidth = 2.5; g.strokeStyle = 'rgba(196, 146, 62, 0.75)'; g.stroke();
    });
    if (view.hint) {
      var hc = center(view.hint.x, view.hint.y), pulse = 0.5 + 0.5 * Math.sin(view.time / 180);
      g.beginPath(); g.arc(hc.x, hc.y, CELL * (0.3 + 0.05 * pulse), 0, Math.PI * 2);
      g.lineWidth = 4; g.strokeStyle = 'rgba(70, 104, 170, ' + (0.5 + 0.4 * pulse) + ')'; g.stroke();
    }

    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.hedgeLayer, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    // characters, lower one drawn last
    var chars = [
      { who: 'minotaur', s: view.minotaur },
      { who: 'theseus', s: view.theseus }
    ].filter(function (c) { return c.s; });
    chars.sort(function (a, b) { return a.s.y - b.s.y; });
    var img = this.img;
    chars.forEach(function (c) {
      // nearest of the 8 painted facings; while turning, the rest of the angle (at most
      // 22.5 degrees) is a small rotation, so the turn is smooth and never goes the long way
      var a = (((c.s.angle || 0) % 360) + 360) % 360;
      var fi = Math.round(a / 45) % 8, rest = a - fi * 45;
      if (rest > 180) rest -= 360;
      var entry = SPRITES[c.who][FACINGS[fi]];
      var walk = ((c.s.walk || 0) % WALK_FRAMES + WALK_FRAMES) % WALK_FRAMES;
      var frame = img.sprites[c.who][entry[0] + '-' + walk];
      var p = center(c.s.x, c.s.y), x = p.x + (c.s.ox || 0), y = p.y + (c.s.oy || 0), lift = c.s.lift || 0;
      // soft round shadow on the floor (it shrinks a little while the figure is lifted)
      g.save();
      g.fillStyle = 'rgba(70, 50, 25, 0.22)';
      g.beginPath();
      g.ellipse(x + 2, y + CELL * 0.06, CELL * (0.22 - lift * 0.005), CELL * (0.16 - lift * 0.003), 0, 0, Math.PI * 2);
      g.filter = 'blur(3px)';
      g.fill();
      g.restore();
      g.save();
      g.translate(x, y - lift);
      g.rotate((entry[1] + rest) * Math.PI / 180);
      if (entry[2]) g.scale(-1, 1);
      g.drawImage(frame, -SPRITE / 2, -SPRITE / 2, SPRITE, SPRITE);
      g.restore();
    });

    if (view.flash) {
      g.fillStyle = 'rgba(170, 40, 30, ' + 0.25 * view.flash + ')';
      g.fillRect(0, 0, this.width, this.height);
    }
  };

  root.TMRender = { Renderer: Renderer, CELL: CELL, MARGIN: MARGIN, floorTile: floorTile,
                    spriteFiles: spriteFiles, WALK_FRAMES: WALK_FRAMES };
})(window);
