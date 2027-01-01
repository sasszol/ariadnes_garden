# Ariadne's Garden

A puzzle game: lead Theseus out of the hedge labyrinth before the Minotaur catches him.
The Minotaur takes two steps for each of yours, always trying to close in sideways first,
then up or down; hedges stop him. English and Hungarian (switch top right; the choice is remembered).

Thirty levels grow from a 4×4 garden to a 9×9 labyrinth. Levels open one by one:
escaping a level opens the next. Add `?unlock=all` to the address to open every level.

## Layout

- `docs/` – the game itself (plain HTML, CSS and JavaScript, no build step). GitHub Pages
  publishes this folder, and the Android app uses it as its web content.
- `tools/` – level generator, level checks and rule tests (Node).
- `package.json` – test and level scripts; the Android (Capacitor) packages are added here.

## Play it locally

Serve the `docs` folder and open it in a browser:

```powershell
python -m http.server 8642 --bind 127.0.0.1 --directory docs
```

then visit http://127.0.0.1:8642.

Controls: arrow keys or WASD to move, Space to wait, Z to undo, H for a hint, R to restart.
On touch screens, tap a highlighted square (tap Theseus to wait).
One key press is one move: holding a key does not repeat, and at most one key pressed
during an animation is kept for afterwards (dropped if Theseus bumps into a hedge).
Undo and Restart always act at once.

## Game files (`docs/`)

- `js/i18n.js` – English and Hungarian texts
- `js/logic.js` – the rules and a solver (shared with Node for the level checks)
- `js/levels.js` – the 30 levels, made by `tools/levelgen.js`: every one is fully connected
  (no fenced-off areas), solvable, and from level 2 on walking straight out loses
- `js/render.js` – canvas drawing: symmetric floor patterns per level, hedges as continuous
  runs with knots at junctions, characters with 8 painted facings and 4 walking frames each
- `js/game.js` – turns, animation, input, undo, hints, language, saved best results
- `dev/levels.html` – overview of all levels with their difficulty numbers
- `dev/facings.html` – both characters at every facing and walking frame
- `dev/selftest.js` – browser self-test (not loaded by the game; see below)
- `assets/` – tiles, hedges, characters and decorations cut from the watercolour artwork

When a release changes any file in `docs/`, raise `ASSET_VERSION` and every `?v=` in
`docs/index.html`, so browsers fetch the new files instead of cached copies.

## Tests

```powershell
npm test
```

runs the rule tests and checks every shipped level (solvable, connected, par matches the
solver, floors symmetric, difficulty never drops).

In the browser, open the game with `?unlock=all`, then load the self-test from the console:

```js
var s = document.createElement('script'); s.src = 'dev/selftest.js'; document.body.appendChild(s);
// then
TMSelfTest.solutions().then(console.log);            // plays every level's solution
TMSelfTest.fuzz({ episodes: 12 }).then(console.log); // random input, checks invariants
```

## Levels

`npm run levels` regenerates `docs/js/levels.js`. Levels 1–10 are kept as they are, because
saved stars and unlocks refer to them; the rest are generated from the targets in
`tools/levelgen.js`.

## Android

The Android app wraps `docs/` with Capacitor (`webDir: "docs"`). After changing the game:

```powershell
git pull
npx cap sync android
```

then build in Android Studio.

## Credits

- Watercolour art (tiles, hedges, characters, decorations): original designs by the author.
- Puzzle rules in the tradition of Robert Abbott's logic maze "Theseus and the Minotaur".
