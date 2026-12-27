/* Amọ̀Mesh: drag handles between the viewport and the panels around it.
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
    /* The panel stays open while you work, so it must not hide the tools. Portrait: the tool row stays under it. Landscape: the tool column stays
       beside the view. Wide: it takes the Inspector's place and nothing else. --hdh and --sh* are measured in place(). */
    'html body:not(.wide) #sheet.workspace-window.on:not(.floating-window):not(.pj-docked-max){z-index:69!important}' +
    '@media not all and (min-aspect-ratio:1/1){html body:not(.wide) #sheet#sheet.workspace-window.on:not(.floating-window):not(.pj-docked-max):not(.minimized){height:var(--sheeth)!important;bottom:calc(var(--pj-safe-bottom,0px) + 62px)!important}body:has(#sheet.on):not(.wide) #shell{margin-bottom:calc(var(--sheeth) + 66px)!important}html body:has(#sheet.on):not(.wide) #shell#shell#shell#shell>#dock{display:flex!important;position:fixed!important;left:4px;right:4px;bottom:calc(var(--pj-safe-bottom,0px) + 4px);width:auto!important;height:54px;z-index:60;flex-direction:row!important;max-width:none;overflow:auto hidden}}' +
    '@media (min-aspect-ratio:1/1){html body:not(.wide) #sheet#sheet.workspace-window.on:not(.floating-window):not(.pj-docked-max){top:var(--hdh,44px)!important;height:calc(100dvh - var(--hdh,44px))!important}html body:has(#sheet.on):not(.wide) #shell#shell#shell#shell>#dock{display:flex!important}html body:has(#sheet.on):not(.wide) #shell#shell#shell{display:grid!important;margin:0!important;box-sizing:border-box!important;padding-right:calc(var(--sheetw) + 4px)!important;grid-template-columns:60px minmax(0,1fr)!important;grid-template-rows:auto minmax(0,1fr)!important;grid-template-areas:"head head" "tools view"!important}html body:has(#sheet.on):not(.wide) #shell#shell#shell#shell>#vhead{grid-area:head;min-width:0}}' +
    'body.wide:has(#sheet.on:not(.floating-window):not(.minimized)) #shell{--rpw:var(--sheetw);margin:0!important}body.wide:has(#sheet.on:not(.floating-window):not(.minimized)) #rpanel{visibility:hidden}html body.wide #sheet#sheet.workspace-window.on:not(.floating-window):not(.pj-docked-max):not(.minimized){left:var(--shx)!important;top:var(--shy)!important;width:var(--shw)!important;height:var(--shh)!important;right:auto!important;bottom:auto!important;max-height:none!important}' +
    'body.wide #sheet [data-tab=props]{display:block!important}' +
    /* One quiet header: a title, the window buttons, then the tabs. Close is the one way out, so Done (the same thing twice) is gone. */
    'html body #sheet#sheet.workspace-window>.winbar{flex:none;min-height:52px!important;padding:4px 6px 4px 20px!important;border:0!important;background:none!important}html body #sheet#sheet>.winbar strong{font:700 16px/1.2 Inter,system-ui,sans-serif}html body #sheet#sheet>.winbar button{min-width:44px!important;min-height:44px!important;border:0!important;background:transparent!important}html body #sheet#sheet>.winbar button[aria-pressed=true]{background:color-mix(in srgb,var(--ink) 12%,transparent)!important;color:var(--ink)!important}' +
    'html body #sheet#sheet #close{display:none!important}html body #sheet#sheet .window-groups{border:0!important;padding:0 8px 4px}html body #sheet#sheet .tabs button[data-tab]{font-size:14px!important;min-height:44px;padding-inline:12px!important}' +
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
    var sh = $('#sheet'), on = sh && sh.classList.contains('on'), r, hd = $('body>header'), ip = $('#rpanel'), gd = $('#pjGuide');
    if (hd) B.style.setProperty('--hdh', Math.round((gd && !gd.hidden ? gd : hd).getBoundingClientRect().bottom) + 'px');
    if (on && ip && B.classList.contains('wide')) { r = ip.getBoundingClientRect(); if (r.width) { B.style.setProperty('--shx', r.left + 'px'); B.style.setProperty('--shy', r.top + 'px'); B.style.setProperty('--shw', r.width + 'px'); B.style.setProperty('--shh', r.height + 'px'); } }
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
