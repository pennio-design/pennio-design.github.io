/* PJ Studio: drag handles between the viewport and the panels around it.
   The viewport takes whatever the panel gives up, so one drag resizes both. Double-tap a handle to reset. Sizes are remembered. */
(function () {
  'use strict';
  var KEY = 'pj-split', B = document.body, $ = function (s) { return document.querySelector(s); };
  var S = {}; try { S = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
  var DEF = { sheetw: 380, sheeth: null, rpw: 270 };
  var css = document.createElement('style');
  css.textContent =
    'body{--sheetw:min(380px,55vw);--sheeth:52dvh}' +
    '@media (min-aspect-ratio:1/1){body>#sheet{width:var(--sheetw)!important}body:has(#sheet.on) #shell{margin:0 var(--sheetw) 0 0}}' +
    '@media not all and (min-aspect-ratio:1/1){body{--sheeth:40dvh}' +
    /* Portrait phone: the panel is a sheet above the tab bar, the viewport keeps the rest of the screen above it.
       (Before, the shell kept two grid columns with one area, so the viewport collapsed to a 50 px strip.) */
    'body:not(.wide)>#sheet.on{left:6px!important;right:6px!important;top:auto!important;bottom:56px!important;width:auto!important;height:var(--sheeth)!important;max-height:var(--sheeth)!important}' +
    'body:has(#sheet.on):not(.wide) #shell{margin-bottom:calc(var(--sheeth) + 60px)!important;grid-template-columns:minmax(0,1fr)!important;grid-template-rows:minmax(0,1fr)!important;grid-template-areas:"view"!important}' +
    'body:has(#sheet.on):not(.wide) #shell>:not(#viewArea):not(#main){display:none!important}' +
    /* In-flow panels (Lighting, Camera, Animate...) may not take more than their share: they scroll, the viewport keeps the rest */
    'html body.pj-light:not(.classic):not(.wide) #shell>#lightPanel:not(.floating-window):not(.pj-docked-max){max-height:24dvh!important;overflow:auto!important}body:not(.wide) #shell>#extra{max-height:16dvh!important;overflow:auto}}' +
    'body.wide #shell{grid-template-columns:60px minmax(0,1fr) var(--rpw,270px)!important}' +
    'body.wide[data-ws=Sculpt] #shell,body.wide[data-ws=Paint] #shell{grid-template-columns:minmax(0,1fr) var(--rpw,270px)!important}' +
    '.pj-split{position:fixed;z-index:70;touch-action:none;display:grid;place-items:center;background:transparent}' +
    '.pj-split::after{content:"";background:var(--mut,#9a98c4);opacity:.55;border-radius:99px}' +
    '.pj-split.v{width:22px;cursor:ew-resize}.pj-split.v::after{width:5px;height:44px}' +
    '.pj-split.h{height:22px;cursor:ns-resize}.pj-split.h::after{height:5px;width:44px}' +
    '.pj-split:hover::after,.pj-split.on::after{opacity:1;background:var(--acc,#E2693A)}.pj-split[hidden]{display:none}';
  document.body.appendChild(css); /* last in the document, so equal-specificity rules above it lose */
  function mk(id, dir) { var d = document.createElement('div'); d.id = id; d.className = 'pj-split ' + dir; d.hidden = true; d.setAttribute('role', 'separator'); d.setAttribute('aria-orientation', dir === 'v' ? 'vertical' : 'horizontal'); d.setAttribute('aria-label', 'Drag to resize'); B.appendChild(d); return d; }
  var hSheet = mk('pjSplitSheet', 'v'), hSide = mk('pjSplitSide', 'v');
  function apply() {
    if (S.sheetw) B.style.setProperty('--sheetw', S.sheetw + 'px'); else B.style.removeProperty('--sheetw');
    if (S.sheeth) B.style.setProperty('--sheeth', S.sheeth + 'px'); else B.style.removeProperty('--sheeth');
    if (S.rpw) B.style.setProperty('--rpw', S.rpw + 'px'); else B.style.removeProperty('--rpw');
  }
  var land = function () { return matchMedia('(min-aspect-ratio:1/1)').matches; };
  function place() {
    var sh = $('#sheet'), on = sh && sh.classList.contains('on'), r;
    if (on) {
      r = sh.getBoundingClientRect();
      if (land()) { hSheet.className = 'pj-split v'; hSheet.style.cssText = 'left:' + (r.left - 11) + 'px;top:' + (r.top + r.height / 2 - 40) + 'px;height:80px'; hSheet.setAttribute('aria-orientation', 'vertical'); }
      else { hSheet.className = 'pj-split h'; hSheet.style.cssText = 'top:' + (r.top - 11) + 'px;left:' + (r.left + r.width / 2 - 40) + 'px;width:80px'; hSheet.setAttribute('aria-orientation', 'horizontal'); }
      hSheet.hidden = false;
    } else hSheet.hidden = true;
    var rp = $('#rpanel'), vis = rp && B.classList.contains('wide') && getComputedStyle(rp).display !== 'none' && !on;
    if (vis) { r = rp.getBoundingClientRect(); hSide.style.cssText = 'left:' + (r.left - 15) + 'px;top:' + (r.top + r.height / 2 - 40) + 'px;height:80px'; hSide.hidden = false; } else hSide.hidden = true;
  }
  function drag(h, fn, reset) {
    var g = null;
    h.addEventListener('pointerdown', function (e) { g = { x: e.clientX, y: e.clientY }; h.setPointerCapture(e.pointerId);e.stopPropagation(); h.classList.add('on'); e.preventDefault(); });
    h.addEventListener('pointermove', function (e) { if (!g) return; fn(e); apply(); place(); dispatchEvent(new Event('resize')); });
    var end = function () { if (!g) return; g = null; h.classList.remove('on'); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
    h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
    h.addEventListener('dblclick', function () { reset(); apply(); place(); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} dispatchEvent(new Event('resize')); });
  }
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  drag(hSheet, function (e) {
    if (land()) S.sheetw = Math.round(clamp(innerWidth - e.clientX, 240, Math.min(760, innerWidth - 260)));
    else S.sheeth = Math.round(clamp(innerHeight - e.clientY, 150, innerHeight - 200));
  }, function () { delete S.sheetw; delete S.sheeth; });
  drag(hSide, function (e) { S.rpw = Math.round(clamp(innerWidth - e.clientX - 4, 200, Math.min(520, innerWidth - 400))); }, function () { delete S.rpw; });
  apply();
  var q = 0, sched = function () { if (q) return; q = requestAnimationFrame(function () { q = 0; place(); }); };
  addEventListener('resize', sched); addEventListener('orientationchange', function () { setTimeout(sched, 200); });
  new MutationObserver(sched).observe(B, { attributes: true, attributeFilter: ['class', 'data-ws'], subtree: false });
  var sh = $('#sheet'); if (sh) new MutationObserver(sched).observe(sh, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('load', function () { setTimeout(sched, 300); });
  window.PJSplit = { get: function () { return JSON.parse(JSON.stringify(S)); }, place: place };
})();
