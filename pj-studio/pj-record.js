/* PJ Studio: Recording view. A clean screen for filming lessons with the phone's own screen recorder.
   View menu, Recording view. It hides the menu bar, the tool rows and the camera row, and gives that space to the 3D view.
   The tool dock, brushes and open panels stay, so a viewer sees which tool is pressed. The timeline stays while animating.
   Every touch draws a ring, so a viewer sees where the finger is. "Show tools" brings everything back.
   It does not record anything itself, and it is never saved: a reload always opens the normal view. */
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
    '#pjRec{position:fixed;z-index:60;display:flex;gap:4px;padding:4px;border-radius:14px;background:color-mix(in srgb,var(--panel) 84%,transparent)}' +
    '#pjRec[hidden]{display:none}' +
    '#pjRec button{min-height:44px;min-width:44px;padding:0 14px;border:0;border-radius:10px;background:transparent;color:var(--ink);font:600 13px Inter,system-ui,sans-serif}' +
    '#pjRec button:disabled{opacity:.45}' +
    '#pjRec button:focus-visible{outline:2px solid var(--acc);outline-offset:-2px}' +
    '.pj-tap{position:fixed;left:-24px;top:-24px;width:48px;height:48px;box-sizing:border-box;border-radius:50%;border:3px solid #fff;background:rgba(255,255,255,.28);box-shadow:0 0 0 2px rgba(0,0,0,.5);pointer-events:none;z-index:2147483000}' +
    '.pj-tap.up{opacity:0;transition:opacity .35s}';
  document.head.append(css);

  /* rings: one per finger, moved with the finger, faded when it lifts */
  function put(r, e) { r.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)'; }
  function down(e) { lift(e); var r = document.createElement('div'); r.className = 'pj-tap'; r.setAttribute('aria-hidden', 'true'); put(r, e); document.documentElement.append(r); rings[e.pointerId] = r; }
  function move(e) { var r = rings[e.pointerId]; if (r) put(r, e); }
  function lift(e) { var r = rings[e.pointerId]; if (!r) return; delete rings[e.pointerId]; r.classList.add('up'); setTimeout(function () { r.remove(); }, 400); }
  function listen(f) { var o = { capture: true, passive: true }; [['pointerdown', down], ['pointermove', move], ['pointerup', lift], ['pointercancel', lift]].forEach(function (x) { window[f](x[0], x[1], o); }); }

  /* the bar sits in the top right corner of the 3D view, wherever that view is */
  function place() {
    if (!on) return; var m = document.getElementById('main'), r = m && m.getBoundingClientRect(); if (!r || !r.width) return;
    bar.style.top = Math.max(4, r.top + 6) + 'px'; bar.style.right = Math.max(4, innerWidth - r.right + 6) + 'px';
  }
  function undoState() { var u = document.getElementById('undo'), b = bar && bar.firstChild; if (u && b) b.disabled = !!u.disabled; }
  function build() {
    bar = document.createElement('div'); bar.id = 'pjRec'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Recording view');
    [['Undo', function () { document.getElementById('undo').click(); }], ['Show tools', function () { set(false); }]].forEach(function (x) { var b = document.createElement('button'); b.type = 'button'; b.textContent = x[0]; b.onclick = x[1]; bar.append(b); });
    B.append(bar);
    if (window.ResizeObserver) new ResizeObserver(place).observe(document.getElementById('main'));
    addEventListener('resize', place);
    var u = document.getElementById('undo'); if (u) new MutationObserver(undoState).observe(u, { attributes: true, attributeFilter: ['disabled'] });
  }
  function set(v) {
    v = !!v; if (v === on) return; on = v; if (!bar) build();
    B.classList.toggle('pj-rec', on); bar.hidden = !on; listen(on ? 'addEventListener' : 'removeEventListener');
    if (!on) Object.keys(rings).forEach(function (k) { rings[k].remove(); delete rings[k]; });
    /* full screen also hides the browser's address bar. Phones that do not allow it keep the view without it. */
    var d = document, el = d.documentElement;
    if (on && !d.fullscreenElement && el.requestFullscreen) { try { var p = el.requestFullscreen({ navigationUI: 'hide' }); if (p) p.then(function () { if (on) mineFs = true; else d.exitFullscreen().catch(function () {}); }, function () {}); } catch (e) {} }
    if (!on && mineFs) { mineFs = false; if (d.fullscreenElement) d.exitFullscreen().catch(function () {}); }
    dispatchEvent(new Event('resize')); place(); undoState();
  }
  window.PJRecord = { set: set, toggle: function () { set(!on); }, get on() { return on; } };
})();
