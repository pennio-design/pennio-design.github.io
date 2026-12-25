/* PJ Studio words: every button a person can tap says what it does. A picture alone is a guess.
   The word is drawn by CSS from data-w, so a button's own text and the code that reads it do not change.
   New picture-only button? Add a line to WORDS. scripts/pj-words/test.js fails when one has no word. */
(function () {
  'use strict';
  function name(b) { return (b.getAttribute('aria-label') || b.title || b.textContent || '').trim(); }
  var WORDS = [
    ['#pjQuickSave', 'Save'], ['#pjCloudSync', 'Drive'], ['body>header #undo', 'Undo'], ['body>header #redo', 'Redo'], ['#sceneMore', 'More'],
    ['body>header button.ib:not(:first-child)', function (b) { return /theme/i.test(name(b)) ? 'Theme' : /export/i.test(name(b)) ? 'Export' : name(b).split(' ')[0]; }],
    ['#renderQuick', 'Photo'], ['#renderAnim', 'Video'], ['#key', 'Set key'],
    ['#play', function (b) { return /pause|stop/i.test(b.textContent) ? 'Stop' : 'Play'; }],
    ['button.pj-iconly', function (b) { return /redo/i.test(b.textContent) ? 'Redo' : 'Undo'; }],
    ['#e8 button[aria-label="Collapse tools"]', function (b) { return b.closest('#e8').classList.contains('min') ? 'More' : 'Less'; }],
    ['.winbar button', function (b) { var n = name(b); return /^min/i.test(n) ? 'Small' : /^max/i.test(n) ? 'Full' : /^close/i.test(n) ? 'Close' : ''; }],
    ['#outl .pj-lock', function (b) { return /^unlock/i.test(name(b)) ? 'Locked' : 'Lock'; }],
    ['#outl button.pj-glyph', function (b) { return /^show/i.test(name(b)) ? 'Show' : 'Hide'; }],
    ['.nd .nx', 'Delete'],
    ['#brushToggle', 'Settings'],
    ['#shelf button', function (b) { return b.textContent.trim(); }],
    ['#dock button', function (b) { return b.textContent.trim(); }]
  ];
  var SEL = WORDS.map(function (w) { return w[0]; }).join(','), queued = false;
  function run() {
    queued = false;
    document.querySelectorAll(SEL).forEach(function (b) {
      var w = ''; for (var i = 0; i < WORDS.length && !w; i++) if (b.matches(WORDS[i][0])) w = typeof WORDS[i][1] === 'string' ? WORDS[i][1] : WORDS[i][1](b);
      if (w && b.dataset.w !== w) b.dataset.w = w;
    });
  }
  function queue() { if (!queued) { queued = true; requestAnimationFrame(run); } }
  new MutationObserver(queue).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-label', 'class'] });

  var W = 'content:attr(data-w);display:block;position:static;width:auto;height:auto;margin:0;border:0;background:none;transform:none;font:600 10.5px/1.1 Inter,system-ui,sans-serif;letter-spacing:0;text-transform:none;white-space:nowrap;color:inherit;opacity:1;pointer-events:none';
  var COL = 'display:inline-flex;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:3px!important';
  var H = 'html body ';
  var css = [
    /* ---- picture over word, everywhere the word was missing ---- */
    H + 'button[data-w]:not(#shelf button):not(#dock button){' + COL + ';width:auto!important;min-width:44px!important;padding:2px 5px!important}',
    H + 'button[data-w]:not(#shelf button):not(#dock button)::after{' + W + '}',
    H + '>header.pj-topbar>button[data-w]{height:44px!important;min-height:44px!important;border-radius:10px!important}',
    H + '>header.pj-topbar>button[data-w] svg{width:19px!important;height:19px!important;flex:none;margin:0!important}',
    H + 'button[data-w]>svg.pj-ic{width:18px;height:18px}',
    '#renderQuick[data-w],#renderAnim[data-w]{height:44px!important;min-height:44px!important;border-radius:10px!important}#renderQuick svg,#renderAnim svg{width:18px!important;height:18px!important}',
    '#sceneMore[data-w]{font-size:15px;line-height:.7;height:44px!important}',
    /* play and set key draw their picture with ::before */
    H + '#play[data-w],' + H + '#key[data-w]{height:44px!important;border-radius:12px!important;font-size:0!important;line-height:1!important}' + H + '#key[data-w]{min-width:54px!important}',
    H + '#key[data-w]::before{margin:2px auto 1px}' + H + '#play[data-w]::before{flex:none}',
    /* window buttons: the sign, then the word */
    H + '.winbar button[data-w]{min-width:44px!important;min-height:40px!important;gap:2px!important;font-size:13px!important;line-height:1!important}',
    H + '.nd .nx[data-w]{min-width:52px!important;flex-direction:row!important;gap:5px!important}',
    /* list rows: beside each other, small */
    H + '#outl button[data-w]{min-width:46px!important;gap:1px!important}' + H + '#outl button[data-w]::after{font-size:10px}',
    '@media (min-width:761px) and (pointer:fine){' + H + '>header.pj-topbar>button[data-w],#renderQuick[data-w],#renderAnim[data-w],#sceneMore[data-w]{height:40px!important;min-height:40px!important}' + H + '.winbar button[data-w],' + H + '.winbar button.pj-has-ic{min-width:34px!important;min-height:36px!important;padding:2px!important}' + H + '.winbar button.pj-has-ic{' + COL + ';font-size:10.5px!important}' + H + '#renderQuick[data-w]:not(#shelf button):not(#dock button),' + H + '#renderAnim[data-w]:not(#shelf button):not(#dock button){flex-direction:row!important;height:28px!important;min-height:28px!important;gap:5px!important;padding:0 8px!important}}',
    /* ---- rows whose own label used to be hidden on phones ---- */
    '@media (max-width:760px){' + H + '#nav button.pj-has-ic,' + H + '#viewportControls button.pj-has-ic{' + COL + ';min-width:46px!important;width:auto!important;padding:2px 5px!important}' +
      H + '#nav button.pj-has-ic>.pj-lbl,' + H + '#viewportControls button.pj-has-ic>.pj-lbl{position:static!important;width:auto!important;height:auto!important;clip:auto!important;overflow:visible!important;font:600 10.5px/1.1 Inter,system-ui,sans-serif!important}' +
      H + '#nav svg.pj-ic,' + H + '#viewportControls svg.pj-ic{width:18px;height:18px}}',
    H + '#shell>#bench>#shelf button span{white-space:normal!important;text-overflow:clip!important;overflow:visible!important;line-height:1.05}',
    /* the brush Settings button prints its own word when there is room */
    '@media (min-width:761px){' + H + '#brushToggle[data-w]:not(#shelf button):not(#dock button){flex-direction:row!important}' + H + '#brushToggle[data-w]:not(#shelf button):not(#dock button)::after{content:none}}@media (max-width:760px){' + H + '#brushToggle[data-w]:not(#shelf button):not(#dock button){padding:2px 0!important}' + H + '#brushToggle[data-w]:not(#shelf button):not(#dock button)::after{font-size:10px;letter-spacing:-.02em}}',
    /* ---- brushes and the tool rail, when their text was switched off to save room ---- */
    '@media (max-width:760px),(max-height:540px){' + H + '#shelf button[data-w]{' + COL + ';font-size:0!important;padding:3px 2px!important;min-height:46px!important}' + H + '#shelf button[data-w]>span{display:none!important}' + H + '#shelf button[data-w]::after{' + W + ';font-size:10px;white-space:normal;text-align:center;max-width:100%}}',
    '@media (orientation:landscape) and (max-height:540px){' + H + '#play[data-w]:not(#shelf button):not(#dock button),' + H + '#key[data-w]:not(#shelf button):not(#dock button){flex-direction:row!important;gap:6px!important;padding:0 9px!important}' + H + '#key[data-w]::before{margin:0}' + H + '#shell>#dock>button[data-w]{' + COL + ';font-size:0!important;height:44px!important;min-height:44px!important;padding:2px!important}' + H + '#shell>#dock>button[data-w]::after{' + W + ';font-size:10px}' + H + '#shell>#dock>button[data-w] svg{width:18px;height:18px;flex:none}}'
  ].join('\n');
  var st = document.createElement('style'); st.id = 'pj-words-css'; st.textContent = css; document.head.appendChild(st);
  run(); setTimeout(run, 700); setTimeout(run, 2200);
  window.PJWords = { refresh: run };
})();
