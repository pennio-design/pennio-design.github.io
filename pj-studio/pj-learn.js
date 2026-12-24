/* PJ Studio: Learn menu, course viewer, and workspace stages.
   Courses are rendered slides (learn/<id>/NN.png) and a PDF each, built by scripts/learn/build.js.
   Viewer: one slide at a time on a canvas you can pan and zoom (drag, wheel or pinch), Prev/Next, keyboard arrows, PDF download,
   and Pin to Board, which puts every slide on the Reference Board. The window resizes by its corner and goes full screen.
   Stages: the workspace tabs are grouped into Model, Look, Light and shoot, Animate; only the tabs of the current stage show. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var BASE = new URL('./learn/', document.currentScript ? document.currentScript.src : location.href).href;
  var courses = null, cur = null, page = 0, v = { x: 0, y: 0, k: 1 }, win = null;

  /* ---------- stages ---------- */
  var STAGES = [['Build', ['Model', 'UV Editing']], ['Look', ['Texture', 'Surface', 'Materials', 'Nodes']], ['Light and shoot', ['Lighting', 'Camera', 'Render']], ['Animate', ['Rig', 'Animate', 'Keyframes', 'Graph Editor']]];
  function stageOf(ws) { for (var i = 0; i < STAGES.length; i++) if (STAGES[i][1].indexOf(ws) >= 0) return STAGES[i][0]; return 'More'; }
  var staging = false;
  function stageUp() {
    var nav = $('#ws'); if (!nav || staging) return; staging = true;
    try {
      var btns = $$('button[data-workspace]', nav).filter(function (b) { return !b.classList.contains('pj-stage'); });
      var names = {}; btns.forEach(function (b) { var s = stageOf(b.dataset.workspace); b.dataset.pjstage = s; if (!b.hasAttribute('data-pj-dup') && !/^(Sculpt|Retopo)$/.test(b.dataset.workspace)) names[s] = 1; });
      var on = btns.filter(function (b) { return b.classList.contains('on'); })[0];
      var stage = on ? on.dataset.pjstage : (nav.dataset.pjshow || 'Build');
      nav.dataset.pjshow = stage;
      var order = STAGES.map(function (s) { return s[0]; }).concat(['More']).filter(function (n) { return names[n]; });
      var chips = $$('.pj-stage', nav);
      if (chips.map(function (c) { return c.dataset.s; }).join() !== order.join()) {
        chips.forEach(function (c) { c.remove(); });
        order.slice().reverse().forEach(function (n) {
          var c = document.createElement('span'); c.setAttribute('role', 'button'); c.tabIndex = 0; c.className = 'pj-stage'; c.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); c.click(); } }); c.dataset.s = n; c.textContent = n;
          c.onclick = function () { var first = btns.filter(function (b) { return b.dataset.pjstage === n && !b.hasAttribute('data-pj-dup') && b.offsetParent !== null || (b.dataset.pjstage === n && !b.hasAttribute('data-pj-dup') && !/^(Sculpt|Retopo)$/.test(b.dataset.workspace)); })[0]; nav.dataset.pjshow = n; if (first) first.click(); mark(); };
          nav.insertBefore(c, nav.firstChild);
        });
      }
      var cs = $$('.pj-stage', nav); if (cs.length && nav.firstChild !== cs[0]) cs.slice().reverse().forEach(function (c) { nav.insertBefore(c, nav.firstChild); });
      mark();
    } finally { staging = false; }
    function mark() { $$('.pj-stage', nav).forEach(function (c) { c.classList.toggle('on', c.dataset.s === nav.dataset.pjshow); }); }
  }
  function stageStyle() {
    var st = document.createElement('style');
    st.textContent = 'html body nav#ws#ws button[data-pjstage]{display:none!important}' + STAGES.concat([['More']]).map(function (s) { return 'html body nav#ws#ws[data-pjshow="' + s[0] + '"] button[data-pjstage="' + s[0] + '"]:not([data-pj-dup]):not([data-workspace="Sculpt"]):not([data-workspace="Retopo"]){display:block!important}'; }).join('') +
      'html body nav#ws#ws .pj-stage{display:flex!important;align-items:center;flex:none;min-height:34px;padding:0 12px;white-space:nowrap;border-radius:99px;border:0;background:rgba(var(--fg-rgb,255,255,255),.08);color:inherit;font:600 12px system-ui,sans-serif;cursor:pointer}html body nav#ws#ws .pj-stage.on{background:transparent;box-shadow:inset 0 0 0 2px currentColor;font-weight:800}html body nav#ws#ws .pj-stage:nth-last-of-type(1){margin-right:8px}' +
      '';
    document.head.appendChild(st);
  }

  /* ---------- courses ---------- */
  function load() { return courses ? Promise.resolve(courses) : fetch(BASE + 'index.json').then(function (r) { return r.json(); }).then(function (j) { courses = j; return j; }); }
  function toast(t) { var C = window.__pjCore; if (C && C.toast) C.toast(t); }
  function slideURL(c, i) { return BASE + c.id + '/' + String(i + 1).padStart(2, '0') + '.png'; }
  function build() {
    var st = document.createElement('style');
    st.textContent = '#pjLearn{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(1000px,96vw);height:min(640px,86dvh);min-width:300px;min-height:260px;max-width:100vw;max-height:100dvh;z-index:80;background:#0b0f19;color:#eef1f7;border-radius:16px;box-shadow:0 14px 60px rgba(0,0,0,.6);display:flex;flex-direction:column;overflow:hidden;resize:both;font:13px system-ui,sans-serif}#pjLearn[hidden]{display:none}#pjLearn.full{inset:0;transform:none;width:100vw;height:100dvh;border-radius:0;resize:none}' +
      '#pjLearn .lh{display:flex;gap:6px;align-items:center;padding:8px 10px;flex-wrap:wrap}#pjLearn .lh b{flex:1;min-width:120px;font-size:14px}#pjLearn button{min-height:44px;min-width:44px;padding:0 14px;border-radius:99px;border:0;background:rgba(255,255,255,.1);color:inherit;font:inherit;cursor:pointer}#pjLearn button.pri{background:#7cc4ff;color:#0f1420;font-weight:600}' +
      '#pjLearn .lb{flex:1;min-height:0;display:flex}#pjLearn .ll{width:230px;flex:none;overflow:auto;padding:8px;display:flex;flex-direction:column;gap:6px}#pjLearn .lc{text-align:left;padding:10px 12px!important;border-radius:14px!important;height:auto;line-height:1.3}#pjLearn .lc.on{outline:2px solid var(--c,#7cc4ff)}#pjLearn .lc small{display:block;opacity:.65}' +
      '#pjLearn .lv{flex:1;min-width:0;position:relative;overflow:hidden;background:#05070d;touch-action:none;cursor:grab}#pjLearn .lv img{position:absolute;left:0;top:0;transform-origin:0 0;user-select:none;-webkit-user-drag:none;max-width:none;border-radius:8px;box-shadow:0 6px 30px rgba(0,0,0,.6)}' +
      '#pjLearn .lf{display:flex;gap:6px;align-items:center;padding:8px 10px;flex-wrap:wrap}#pjLearn .lf span{flex:1;text-align:center;opacity:.8}#pjLearn .lm{padding:20px;line-height:1.5;opacity:.85}' +
      '@media(max-width:700px){#pjLearn{height:92dvh}#pjLearn .lb{flex-direction:column}#pjLearn .ll{width:auto;flex-direction:row;overflow-x:auto;flex:none}#pjLearn .lc{min-width:170px}#pjLearn .lc small:last-child{display:none}}';
    document.head.appendChild(st);
    win = document.createElement('section'); win.id = 'pjLearn'; win.hidden = true; win.setAttribute('role', 'dialog'); win.setAttribute('aria-label', 'Courses');
    win.innerHTML = '<div class="lh"><b>Courses</b><button type="button" data-full aria-label="Full screen">⛶</button><button type="button" data-x aria-label="Close">✕</button></div><div class="lb"><div class="ll"></div><div class="lv"><div class="lm">Pick a course.</div></div></div><div class="lf"><button type="button" data-p>‹ Prev</button><span data-n></span><button type="button" data-nx class="pri">Next ›</button><button type="button" data-fit>Fit</button><button type="button" data-pin>Pin to Board</button><a data-pdf download style="text-decoration:none"><button type="button">PDF</button></a></div>';
    document.body.appendChild(win);
    win.querySelector('[data-x]').onclick = close;
    win.querySelector('[data-full]').onclick = function () { win.classList.toggle('full'); fit(); };
    win.querySelector('[data-p]').onclick = function () { go(page - 1); };
    win.querySelector('[data-nx]').onclick = function () { go(page + 1); };
    win.querySelector('[data-fit]').onclick = fit;
    win.querySelector('[data-pin]').onclick = pin;
    var vw = win.querySelector('.lv'), pts = {}, last = null;
    vw.addEventListener('pointerdown', function (e) { vw.setPointerCapture(e.pointerId); pts[e.pointerId] = [e.clientX, e.clientY]; last = null; });
    vw.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId]) return; var ids = Object.keys(pts), p = pts[e.pointerId];
      if (ids.length === 1) { v.x += e.clientX - p[0]; v.y += e.clientY - p[1]; }
      else if (ids.length === 2) { var o = pts[ids.filter(function (i) { return i != e.pointerId; })[0]], d0 = Math.hypot(p[0] - o[0], p[1] - o[1]), d1 = Math.hypot(e.clientX - o[0], e.clientY - o[1]); if (d0 > 0) zoomAt((e.clientX + o[0]) / 2, (e.clientY + o[1]) / 2, d1 / d0); }
      pts[e.pointerId] = [e.clientX, e.clientY]; place();
    });
    function up(e) { delete pts[e.pointerId]; }
    vw.addEventListener('pointerup', up); vw.addEventListener('pointercancel', up);
    vw.addEventListener('wheel', function (e) { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * .0015)); }, { passive: false });
    vw.addEventListener('dblclick', fit);
    win.addEventListener('keydown', function (e) { if (e.key === 'ArrowRight' || e.key === 'PageDown') { go(page + 1); e.preventDefault(); } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { go(page - 1); e.preventDefault(); } else if (e.key === 'Escape') close(); else if (e.key === '0') fit(); });
    win.tabIndex = -1;
    if (window.ResizeObserver) new ResizeObserver(function () { if (!win.hidden && !win._user) fit(); }).observe(vw);
  }
  function zoomAt(cx, cy, f) { var r = win.querySelector('.lv').getBoundingClientRect(), k = Math.min(8, Math.max(.1, v.k * f)); f = k / v.k; var x = cx - r.left, y = cy - r.top; v.x = x - (x - v.x) * f; v.y = y - (y - v.y) * f; v.k = k; place(); }
  function place() { var im = win.querySelector('.lv img'); if (im) im.style.transform = 'translate(' + v.x + 'px,' + v.y + 'px) scale(' + v.k + ')'; }
  function fit() {
    var vw = win.querySelector('.lv'), im = vw.querySelector('img'); if (!im || !im.naturalWidth) return;
    var W = vw.clientWidth, H = vw.clientHeight, k = Math.min((W - 24) / im.naturalWidth, (H - 24) / im.naturalHeight);
    v.k = k; v.x = (W - im.naturalWidth * k) / 2; v.y = (H - im.naturalHeight * k) / 2; place();
  }
  function go(i) {
    if (!cur) return; page = Math.max(0, Math.min(cur.pages - 1, i));
    var vw = win.querySelector('.lv'); vw.innerHTML = ''; var im = new Image(); im.alt = cur.title + ', page ' + (page + 1); im.draggable = false; im.onload = fit; im.src = slideURL(cur, page); vw.appendChild(im);
    win.querySelector('[data-n]').textContent = (page + 1) + ' / ' + cur.pages;
    try { window.dispatchEvent(new CustomEvent('pjlearn', { detail: { course: cur.id, page: page, last: page === cur.pages - 1 } })); } catch (e) { /* the game must never break the viewer */ }
    win.querySelector('[data-p]').disabled = page === 0; win.querySelector('[data-nx]').disabled = page === cur.pages - 1;
  }
  function pick(c) {
    cur = c; page = 0; win.querySelector('.lh b').textContent = c.title;
    $$('.lc', win).forEach(function (b) { b.classList.toggle('on', b.dataset.id === c.id); });
    var a = win.querySelector('[data-pdf]'); a.href = BASE + c.pdf; a.download = c.pdf; go(0);
  }
  function pin() {
    var B = window.__pjBoardBridge; if (!cur) return toast('Pick a course first'); if (!B) return toast('The Board is not available');
    var c = cur, n = 0; toast('Pinning ' + c.pages + ' slides to the Board…');
    var chain = Promise.resolve();
    for (var i = 0; i < c.pages; i++) (function (i) {
      chain = chain.then(function () { return fetch(slideURL(c, i)).then(function (r) { return r.blob(); }).then(function (b) { return createImageBitmap(b); }).then(function (bm) {
        var cv = document.createElement('canvas'); cv.width = bm.width; cv.height = bm.height; cv.getContext('2d').drawImage(bm, 0, 0);
        return B.put({ id: 'course-' + c.id + '-' + (i + 1), title: c.title + ' · ' + (i + 1), cat: 'Other', note: c.title + ', slide ' + (i + 1) + ' of ' + c.pages, src: '', t: Date.now() + i, img: cv.toDataURL('image/jpeg', .9), w: cv.width, h: cv.height });
      }).then(function () { n++; }); });
    })(i);
    chain.then(function () { toast(c.pages + ' slides pinned to the Board'); close(); return B.show(); }).catch(function (e) { toast('Could not pin: ' + (e && e.message || 'error')); });
  }
  function open(id) {
    if (!win) build();
    return load().then(function (list) {
      var L = win.querySelector('.ll');
      if (!L.children.length) list.forEach(function (c) { var b = document.createElement('button'); b.type = 'button'; b.className = 'lc'; b.dataset.id = c.id; b.style.setProperty('--c', c.color); b.innerHTML = '<b>' + c.title + '</b><small>' + c.tag + ' · ' + c.minutes + ' min · ' + c.pages + ' pages</small><small>' + c.blurb + '</small>'; b.onclick = function () { pick(c); }; L.appendChild(b); });
      win.hidden = false; win.focus();
      var c = list.filter(function (x) { return x.id === id; })[0] || cur || list[0]; pick(c);
    }).catch(function () { toast('Courses could not load. Check your connection once, then they work offline.'); });
  }
  function close() { if (win) win.hidden = true; }

  /* ---------- Learn menu ---------- */
  function menu() {
    var trig = $('[data-menu="helpMenu"]'), sec = $('#helpMenu'); if (!trig || !sec) return;
    trig.textContent = 'Learn';
    if (sec.querySelector('[data-pj-learn]')) return;
    trig.addEventListener('click', function () { setTimeout(function () { sec.style.transform = ''; var r = sec.getBoundingClientRect(); if (r.right > innerWidth - 8) sec.style.transform = 'translateX(' + (innerWidth - 8 - r.right) + 'px)'; }, 30); });
    sec.classList.remove('pj-stepped'); sec.replaceChildren(); sec.style.maxHeight = '72dvh'; sec.style.overflowY = 'auto';
    var add = function (label, fn, small) { var b = document.createElement('button'); b.type = 'button'; b.dataset.pjLearn = '1'; b.innerHTML = label + (small ? ' <small>' + small + '</small>' : ''); b.onclick = function () { sec.hidden = true; trig.setAttribute('aria-expanded', 'false'); fn(); }; sec.appendChild(b); return b; };
    var h = function (t) { var p = document.createElement('p'); p.dataset.pjLearn = '1'; p.className = 'pj-menu-note'; p.style.cssText = 'margin:8px 12px 2px;font-size:11px;opacity:.6;text-transform:uppercase'; p.textContent = t; sec.appendChild(p); };
    var cmd = function (label, c) { var b = document.createElement('button'); b.type = 'button'; b.dataset.pjLearn = '1'; b.dataset.command = c; b.textContent = label; sec.appendChild(b); };
    h('In the app'); cmd('Manual and tutorials', 'guide'); cmd('Start guided tutorial', 'tutorial');
    add('Quests and XP', function () { if (window.PJQuest && window.PJQuest.open) window.PJQuest.open(); }, 'learn by doing');
    h('Crash courses');
    [['studio', 'P & J Studio', '20 min'], ['modeling', '3D Modeling', '30 min'], ['sculpt', 'Sculpt and Topology', '30 min'], ['animation', '3D Character Animation', '35 min'], ['film', '3D Filmmaking', '40 min']].forEach(function (c) { add(c[1] + ' crash course', function () { open(c[0]); }, c[2]); });
    add('All courses and PDFs…', function () { open(); });
    h('Guides');
    var link = function (label, href) { add(label, function () { window.open(href, '_blank', 'noopener'); }); };
    link('Workflow guide', './docs/guide/');
    link('Pipeline manual', './docs/manual/');
    link('Reference images guide', './docs/references/');
    link('Topology guide', './docs/topology/');
  }

  window.PJLearn = { open: open, close: close, stages: stageUp };
  if (window.__pjCmd) window.__pjCmd.learn = function () { open(); };
  function init() {
    stageStyle(); stageUp(); menu();
    var nav = $('#ws'); if (nav) new MutationObserver(function () { stageUp(); }).observe(nav, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }
  if (document.readyState === 'complete') init(); else addEventListener('load', init);
})();
