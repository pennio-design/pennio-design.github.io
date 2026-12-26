/* PJ Studio: Recording view. A clean screen for filming lessons with the phone's own screen recorder.
   View menu, Recording view. It hides the menu bar, the tool rows and the camera row, and gives that space to the 3D view.
   Two round buttons, about 1 cm across, stay in the corner: Undo and Tools. Tools opens and closes a small panel with a tap.
   Nothing in it is reached by swiping. It changes mode without leaving this view, and in Sculpt it holds the brushes, size,
   strength, add or carve, mirror and turn, so the brush column is hidden there and the clay fills the screen.
   In the other modes the tool dock stays, so a viewer sees which tool is pressed. The timeline stays while animating.
   Every touch draws a ring. It does not record anything itself, and it is never saved: a reload opens the normal view. */
(function () {
  'use strict';
  var B = document.body, on = false, bar = null, rings = {}, mineFs = false;
  var ANIM = ':is([data-ws=Animate],[data-ws="Graph Editor"])';
  var css = document.createElement('style'); css.id = 'pj-record-css';
  css.textContent =
    'html body.pj-rec:not(#_):not(#__) :is(header.pj-topbar,#vhead){display:none!important}' +
    'html body.pj-rec:not(' + ANIM + '):not(#_):not(#__) #shell>:is(#extra,#tl){display:none!important}' +
    'html body.pj-rec:not(#_):not(#__) #pjBottomBar{display:none!important}' +
    /* sideways, Animate fixes its first row at 48px for the tool row that is hidden here */
    '@media(orientation:landscape) and (max-height:520px){html body.pj-rec' + ANIM + ':not(.pj-sheet):not(#_):not(#__) #shell#shell{grid-template-rows:0 minmax(90px,1fr) auto auto auto!important}}' +
    'html body.pj-rec:not(#_) #toast{top:66px}' +
    /* Sculpt: only the 3D view, the brushes are in the panel */
    /* an open side panel shows the mode row again on narrow screens */
    'html body.pj-rec:not(#_):not(#__) #shell#shell>#vhead#vhead{display:none!important}' +
    'html body.pj-rec[data-ws=Sculpt]:not(#_):not(#__) #shell>:is(#dock,#bench,#brush){display:none!important}' +
    'html body.pj-rec[data-ws=Sculpt]:not(#_):not(#__) #shell#shell{grid-template-columns:minmax(0,1fr)!important;grid-template-rows:minmax(0,1fr)!important;grid-template-areas:"view"!important}' +
    'html body.pj-rec.wide[data-ws=Sculpt]:not(#_):not(#__) #shell#shell{grid-template-columns:minmax(0,1fr) var(--rpw,270px)!important;grid-template-areas:"view side"!important}' +
    '#pjRec,#pjRecP{position:fixed;z-index:60;font:600 13px Inter,system-ui,sans-serif;color:var(--ink)}#pjRec[hidden],#pjRecP[hidden]{display:none!important}' +
    '#pjRec{display:flex;gap:8px}' +
    'html body #pjRec button.rb:not(#_):not(#__){width:56px;height:56px;padding:0;border:0!important;border-radius:50%!important;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;background:color-mix(in srgb,var(--panel) 88%,transparent)!important;color:var(--ink);font:600 11px Inter,system-ui,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.35)}' +
    'html body #pjRec button.rb[aria-expanded=true]:not(#_):not(#__){background:var(--acc)!important;color:var(--accink)}' +
    '#pjRec svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}' +
    '#pjRecP{box-sizing:border-box;width:min(340px,calc(100vw - 16px));padding:8px;border-radius:18px;background:var(--panel);box-shadow:0 10px 36px rgba(0,0,0,.4);display:grid;gap:6px}' +
    '#pjRecP .r{display:flex;gap:4px;align-items:center;min-width:0}#pjRecP .g{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}' +
    'html body #pjRecP :is(button,select):not(#_):not(#__){flex:1 1 0;min-width:44px;min-height:44px;height:44px;margin:0;padding:0 4px;border:0!important;border-radius:10px!important;background:color-mix(in srgb,var(--ink) 10%,transparent)!important;color:var(--ink);font:600 12px/1.1 Inter,system-ui,sans-serif;text-align:center}' +
    'html body #pjRecP select:not(#_):not(#__){flex:1 0 auto;padding:0 6px}#pjRecP option{background:var(--panel);color:var(--ink)}' +
    'html body #pjRecP button[aria-pressed=true]:not(#_):not(#__){background:var(--acc)!important;color:var(--accink)}' +
    'html body #pjRecP button:disabled:not(#_):not(#__){opacity:.4}' +
    'html body #pjRecP .v button:not(#_):not(#__){flex:0 0 44px;font-size:20px}#pjRecP .v span{flex:0 0 62px}#pjRecP .v b{flex:0 0 40px;text-align:right;font-variant-numeric:tabular-nums}' +
    '#pjRecP input[type=range]{flex:1 1 0;min-width:0;width:0;height:44px;margin:0;accent-color:var(--acc);touch-action:none}' +
    ':is(#pjRec,#pjRecP) :is(button,select,input):focus-visible{outline:2px solid var(--acc);outline-offset:2px}' +
    /* sideways there is width but no height: brushes on the left, the rest on the right */
    '@media(orientation:landscape) and (max-height:520px){#pjRecP.sc{width:min(660px,calc(100vw - 16px));grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);align-items:start}#pjRecP.sc .g{grid-row:1/span 4}#pjRecP.sc.all .g{grid-template-columns:repeat(5,minmax(0,1fr))}' +
      'html body #pjRecP.sc.all .g button:not(#_):not(#__){font-size:11px}}' +
    '.pj-tap{position:fixed;left:-24px;top:-24px;width:48px;height:48px;box-sizing:border-box;border-radius:50%;border:3px solid #fff;background:rgba(255,255,255,.28);box-shadow:0 0 0 2px rgba(0,0,0,.5);pointer-events:none;z-index:2147483000}' +
    '.pj-tap.up{opacity:0;transition:opacity .35s}';
  document.head.append(css);

  /* rings: one per finger, moved with the finger, faded when it lifts */
  function put(r, e) { r.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)'; }
  function down(e) { lift(e); var r = document.createElement('div'); r.className = 'pj-tap'; r.setAttribute('aria-hidden', 'true'); put(r, e); document.documentElement.append(r); rings[e.pointerId] = r; }
  function move(e) { var r = rings[e.pointerId]; if (r) put(r, e); }
  function lift(e) { var r = rings[e.pointerId]; if (!r) return; delete rings[e.pointerId]; r.classList.add('up'); setTimeout(function () { r.remove(); }, 400); }
  function listen(f) { var o = { capture: true, passive: true }; [['pointerdown', down], ['pointermove', move], ['pointerup', lift], ['pointercancel', lift]].forEach(function (x) { window[f](x[0], x[1], o); }); }

  var $ = function (q) { return document.querySelector(q); }, panel = null, all = false;
  var FIRST = ['Draw', 'Clay', 'Clay Strips', 'Grab', 'Smooth', 'Crease', 'Flatten'];
  var orbitBtn = function () { return $('#nav button[aria-label^="Toggle sculpt viewport"]'); };
  var isSculpt = function () { return B.dataset.ws === 'Sculpt' && !!window.__pjBrushShelf; };
  function el(tag, text, props) { var e = document.createElement(tag); if (tag === 'button') e.type = 'button'; if (text) e.textContent = text; for (var k in props || {}) if (k.indexOf('aria') === 0) e.setAttribute(k, props[k]); else e[k] = props[k]; return e; }
  function press(q) { var b = $(q); if (b && !b.disabled) b.click(); }

  /* the buttons sit in the top right corner of the 3D view, wherever that view is; the panel hangs under them */
  function place() {
    if (!on) return; var r = $('#main').getBoundingClientRect(); if (!r.width) return;
    var top = Math.max(6, r.top + 8), right = Math.max(6, innerWidth - r.right + 8);
    bar.style.top = top + 'px'; bar.style.right = right + 'px';
    if (panel.hidden) return;
    /* under the buttons if it fits, otherwise beside them */
    var h = panel.offsetHeight, w = panel.offsetWidth, under = top + 64 + h <= innerHeight - 6;
    panel.style.top = (under ? top + 64 : Math.max(6, Math.min(top, innerHeight - h - 6))) + 'px';
    panel.style.right = Math.max(6, Math.min(under ? right : right + 128, innerWidth - w - 6)) + 'px';
  }
  function undoState() { if (!bar) return; [['#undo', bar.firstChild], ['#redo', panel.querySelector('[data-redo]')]].forEach(function (x) { var u = $(x[0]); if (u && x[1]) x[1].disabled = !!u.disabled; }); }
  function slider(name, key, min, max, step, show) {
    var b = window.__pjBrushShelf.brush, r = el('div', '', { className: 'r v' }), out = el('b'), i = el('input', '', { type: 'range', min: min, max: max, step: .01, 'aria-label': 'Brush ' + name.toLowerCase() });
    var put = function (v) { b[key] = Math.min(max, Math.max(min, Math.round(v * 100) / 100)); i.value = b[key]; out.textContent = show(b[key]); };
    var nudge = function (d) { return function () { put(b[key] + d); window.__pjBrushShelf.redraw(); }; };
    i.oninput = function () { put(+i.value); }; i.onchange = function () { window.__pjBrushShelf.redraw(); };
    r.append(el('span', name), el('button', '−', { onclick: nudge(-step), 'aria-label': name + ' down' }), i, el('button', '+', { onclick: nudge(step), 'aria-label': name + ' up' }), out); put(b[key]); return r;
  }
  function draw() {
    if (!panel || panel.hidden) return; panel.textContent = '';
    var sc = isSculpt(), M = window.PJModes, top = el('div', '', { className: 'r' }), sel = el('select', '', { 'aria-label': 'Mode' });
    panel.className = sc ? 'sc' + (all ? ' all' : '') : '';
    M.modes.forEach(function (m) { sel.append(el('option', m.label, { value: m.id })); }); sel.value = M.current(); sel.onchange = function () { M.go(sel.value); };
    top.append(sel, el('button', 'Fit', { 'aria-label': 'Fit the shape in the view', onclick: function () { window.__pjCmd.frame(); } }), el('button', 'Redo', { onclick: function () { press('#redo'); } }), el('button', 'Exit', { onclick: function () { set(false); } })); top.children[2].dataset.redo = '1';
    if (sc) {
      var S = window.__pjBrushShelf, b = S.brush, g = el('div', '', { className: 'g' }), kinds = window.__pjBrushKinds().sculpt, few = FIRST.indexOf(b.k) < 0 ? FIRST.slice(0, 6).concat(b.k) : FIRST;
      (all ? kinds : few).forEach(function (k) { g.append(el('button', k, { 'aria-pressed': String(b.k === k), onclick: function () { window.__pjBrush(k); all = false; draw(); } })); });
      g.append(el('button', all ? 'Fewer' : 'More', { 'aria-expanded': String(all), onclick: function () { all = !all; draw(); } }));
      var t = el('div', '', { className: 'r' }), turn = orbitBtn(), fixed = S.noInvert(b.k), flip = function (f) { return function () { f(); draw(); }; };
      t.append(el('button', b.inv && !fixed ? 'Carving in' : 'Building up', { 'aria-pressed': String(!!b.inv && !fixed), disabled: fixed, onclick: flip(function () { b.inv = !b.inv; S.redraw(); }) }),
        el('button', 'Mirror', { 'aria-pressed': String(!!b.sym), onclick: flip(function () { b.sym = !b.sym; S.redraw(); }) }));
      if (turn) t.append(el('button', 'Turn view', { 'aria-pressed': turn.getAttribute('aria-pressed') || 'false', onclick: flip(function () { turn.click(); }) }));
      panel.append(top, g, slider('Size', 'r', .01, S.sizeMax(), .03, function (v) { return v.toFixed(2); }), slider('Strength', 's', .01, 1, .05, function (v) { return Math.round(v * 100) + '%'; }), t);
      if (matchMedia('(orientation:landscape) and (max-height:520px)').matches) panel.prepend(g);
    } else panel.append(top);
    undoState(); place();
  }
  function open(v) { panel.hidden = !v; if (!v) all = false; bar.lastChild.setAttribute('aria-expanded', String(!!v)); bar.lastChild.querySelector('span').textContent = v ? 'Close' : 'Tools'; draw(); }
  function build() {
    var ic = function (d) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>'; };
    bar = el('div', '', { id: 'pjRec', role: 'toolbar', 'aria-label': 'Recording view' }); panel = el('div', '', { id: 'pjRecP', hidden: true, role: 'group', 'aria-label': 'Recording tools' });
    var u = el('button', '', { className: 'rb', onclick: function () { press('#undo'); } }), t = el('button', '', { className: 'rb', 'aria-expanded': 'false', 'aria-controls': 'pjRecP', onclick: function () { open(panel.hidden); } });
    u.innerHTML = ic('M9 7L4 12l5 5M4 12h10a5 5 0 015 5v1') + '<span>Undo</span>'; t.innerHTML = ic('M4 8h9M17 8h3M4 16h3M11 16h9M15 6v4M9 14v4') + '<span>Tools</span>';
    bar.append(u, t); B.append(bar, panel);
    if (window.ResizeObserver) new ResizeObserver(place).observe($('#main'));
    addEventListener('resize', function () { draw(); place(); });
    ['#undo', '#redo'].forEach(function (q) { var x = $(q); if (x) new MutationObserver(undoState).observe(x, { attributes: true, attributeFilter: ['disabled'] }); });
    new MutationObserver(function () { if (on) { all = false; draw(); } }).observe(B, { attributes: true, attributeFilter: ['data-ws'] });
  }
  function set(v) {
    v = !!v; if (v === on) return; on = v; if (!bar) build();
    B.classList.toggle('pj-rec', on); bar.hidden = !on; open(false); listen(on ? 'addEventListener' : 'removeEventListener');
    if (!on) Object.keys(rings).forEach(function (k) { rings[k].remove(); delete rings[k]; });
    /* full screen also hides the browser's address bar. Phones that do not allow it keep the view without it. */
    var d = document, el = d.documentElement;
    if (on && !d.fullscreenElement && el.requestFullscreen) { try { var p = el.requestFullscreen({ navigationUI: 'hide' }); if (p) p.then(function () { if (on) mineFs = true; else d.exitFullscreen().catch(function () {}); }, function () {}); } catch (e) {} }
    if (!on && mineFs) { mineFs = false; if (d.fullscreenElement) d.exitFullscreen().catch(function () {}); }
    dispatchEvent(new Event('resize')); place(); undoState();
  }
  window.PJRecord = { set: set, toggle: function () { set(!on); }, get on() { return on; } };
})();
