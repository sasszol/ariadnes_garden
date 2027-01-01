/*
 * English and Hungarian texts. Static page text uses data-i18n attributes:
 *   data-i18n="key"        -> textContent
 *   data-i18n-html="key"   -> innerHTML (only for our own strings with <kbd>)
 *   data-i18n-alt="key"    -> alt attribute
 *   data-i18n-label="key"  -> aria-label attribute
 * Dynamic text calls TMI18n.t(key, params); {name} placeholders are replaced.
 */
(function (root) {
  'use strict';

  var STRINGS = {
    en: {
      pageTitle: "Ariadne's Garden: escape the Minotaur",
      title: "Ariadne's Garden",
      tagline: 'Find the way out of the hedge labyrinth before the Minotaur finds you',
      langLabel: 'Language',
      theseusName: 'Theseus',
      theseusText: "That's you. Each turn you step one square, or wait where you are.",
      theseusAlt: 'Theseus seen from above, wearing a laurel wreath and a blue cloak',
      minoName: 'The Minotaur',
      minoText: 'Twice as fast: two steps for each of yours. He always tries to close in sideways first, then up or down. A hedge in his way stops him.',
      minoAlt: 'The Minotaur seen from above, with horns and a red sash',
      howTo: 'How to play',
      help1: 'Move with the <kbd>arrow keys</kbd> or <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>, or click a highlighted square.',
      help2: 'Reach the compass star at the gap in the outer hedge.',
      help3: "Lure the Minotaur behind a hedge. While he's stuck, slip past.",
      help4: 'Made a wrong move? Undo as often as you like.',
      help5: 'Escape a level to open the next one.',
      prevLevel: 'Previous level',
      lockedNext: 'Escape this level to open the next one',
      levelOf: 'Level {n} of {total}',
      moves: 'Moves',
      par: 'Best possible',
      best: 'Your best',
      undo: 'Undo',
      wait: 'Wait',
      hint: 'Hint',
      restart: 'Restart',
      loading: 'Loading the garden\u2026',
      loadError: 'Could not load the game images.',
      canvasLabel: 'The labyrinth. Use the arrow keys to move Theseus, or click a highlighted square.',
      escaped: 'Escaped!',
      escapedText: 'You reached the compass star in {moves} moves. The best possible is {par}.',
      nextLevel: 'Next level',
      playAgain: 'Play again',
      lastLevel: 'That was the last level.',
      caught: 'Caught!',
      caughtText: 'The Minotaur reached you.',
      undoLast: 'Undo last move',
      stars: '{n} of 3 stars',
      liveWin: 'Escaped in {moves} moves.',
      liveLose: 'Caught by the Minotaur.',
      noEscape: 'No escape from here. Undo a few moves.',
      hintWait: 'Hint: wait one turn.',
      hintMove: 'Hint: try the highlighted square ({left} moves to go).',
      unlocked: 'The next level is open!',
      spaceKey: 'Space',
      asideChars: 'Characters',
      asideGame: 'Game',
      asideHelp: 'How to play'
    },
    hu: {
      pageTitle: 'Ariadné kertje: menekülj a Minótaurosz elől',
      title: 'Ariadné kertje',
      tagline: 'Juss ki a sövénylabirintusból, mielőtt a Minótaurosz rád talál',
      langLabel: 'Nyelv',
      theseusName: 'Thészeusz',
      theseusText: 'Ő vagy te. Minden körben egy mezőt léphetsz, vagy helyben maradhatsz.',
      theseusAlt: 'Thészeusz felülnézetből, babérkoszorúval és kék köpenyben',
      minoName: 'A Minótaurosz',
      minoText: 'Kétszer olyan gyors, mint te: minden lépésedre kettőt lép. Először mindig oldalirányban igyekszik közelebb jutni hozzád, csak azután felfelé vagy lefelé. Ha sövény állja az útját, megakad.',
      minoAlt: 'A Minótaurosz felülnézetből, szarvakkal és vörös vállszalaggal',
      howTo: 'A játék menete',
      help1: 'A <kbd>nyílbillentyűkkel</kbd> vagy a <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> billentyűkkel léphetsz, de egy kiemelt mezőre kattintva is.',
      help2: 'Juss el a szélrózsáig: ott a kijárat, a külső sövény résénél.',
      help3: 'Csald a Minótauroszt egy sövény mögé, és amíg ott toporog, osonj el mellette.',
      help4: 'Rosszul léptél? Akárhányszor visszavonhatod.',
      help5: 'Ha kijutsz egy pályáról, megnyílik a következő.',
      prevLevel: 'Előző pálya',
      lockedNext: 'A következő pálya akkor nyílik meg, ha erről kijutsz',
      levelOf: '{n}. pálya ({total} közül)',
      moves: 'Lépések',
      par: 'Legkevesebb',
      best: 'Rekordod',
      undo: 'Vissza',
      wait: 'Várakozás',
      hint: 'Tipp',
      restart: 'Újrakezdés',
      loading: 'A kert betöltése\u2026',
      loadError: 'Nem sikerült betölteni a játék képeit.',
      canvasLabel: 'A labirintus. Thészeuszt a nyílbillentyűkkel irányíthatod, vagy egy kiemelt mezőre kattintva.',
      escaped: 'Kijutottál!',
      escapedText: '{moves} lépésből jutottál ki. A legrövidebb út {par} lépés.',
      nextLevel: 'Következő pálya',
      playAgain: 'Még egyszer',
      lastLevel: 'Ez volt az utolsó pálya.',
      caught: 'Elkapott!',
      caughtText: 'A Minótaurosz utolért.',
      undoLast: 'Az utolsó lépés visszavonása',
      stars: '{n} csillag a háromból',
      liveWin: '{moves} lépésből kijutottál.',
      liveLose: 'Elkapott a Minótaurosz.',
      noEscape: 'Innen már nincs menekvés. Vonj vissza néhány lépést.',
      hintWait: 'Tipp: most várj egy kört.',
      hintMove: 'Tipp: lépj a kiemelt mezőre (innen még {left} lépés a kijáratig).',
      unlocked: 'Megnyílt a következő pálya!',
      spaceKey: 'Szóköz',
      asideChars: 'Szereplők',
      asideGame: 'Játék',
      asideHelp: 'A játék menete'
    }
  };

  var STORE = 'ariadnes-garden.lang';
  var lang = (function () {
    try { var s = localStorage.getItem(STORE); if (s && STRINGS[s]) return s; } catch (e) { /* storage blocked */ }
    return (navigator.language || '').toLowerCase().indexOf('hu') === 0 ? 'hu' : 'en';
  })();

  function t(key, params) {
    var s = (STRINGS[lang] && STRINGS[lang][key]) || STRINGS.en[key] || key;
    if (params) s = s.replace(/\{(\w+)\}/g, function (m, k) { return params[k] != null ? params[k] : m; });
    return s;
  }

  function apply(doc) {
    doc = doc || document;
    doc.documentElement.lang = lang;
    doc.title = t('pageTitle');
    doc.querySelectorAll('[data-i18n]').forEach(function (n) { n.textContent = t(n.getAttribute('data-i18n')); });
    doc.querySelectorAll('[data-i18n-html]').forEach(function (n) { n.innerHTML = t(n.getAttribute('data-i18n-html')); });
    doc.querySelectorAll('[data-i18n-alt]').forEach(function (n) { n.alt = t(n.getAttribute('data-i18n-alt')); });
    doc.querySelectorAll('[data-i18n-label]').forEach(function (n) { n.setAttribute('aria-label', t(n.getAttribute('data-i18n-label'))); });
    doc.querySelectorAll('[data-lang]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-lang') === lang));
    });
  }

  function setLang(l) {
    if (!STRINGS[l]) return;
    lang = l;
    try { localStorage.setItem(STORE, l); } catch (e) { /* storage blocked */ }
    apply();
  }

  root.TMI18n = { t: t, apply: apply, setLang: setLang, lang: function () { return lang; }, STRINGS: STRINGS };
})(window);
