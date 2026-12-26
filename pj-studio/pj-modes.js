/* PJ Studio: one mode drop-down.
   Replaces the four stage chips, the 16 workspace tabs and the old Object Mode menu. Modes follow the production pipeline
   (model, sculpt, retopo, texture, rig, animate, light and render). Each mode owns the old
   workspaces that did the same job; those show as small tools beside the drop-down, on the same row.
   The old #ws nav stays in the DOM (other code clicks it) but is hidden. */
(function () {
  'use strict';
  var MODES = [
    { id: 'model', label: 'Model', hint: 'Build shapes', tools: [['@object', 'Whole shape'], ['@edit', 'Points and faces']] },
    { id: 'sculpt', label: 'Sculpt', hint: 'Push and pull like clay', tools: [['Sculpt', 'Sculpt']] },
    { id: 'retopo', label: 'Retopo', hint: 'Rebuild a clean mesh over a sculpt', tools: [['Retopo', 'Retopo']] },
    { id: 'paint', label: 'UV & Paint', hint: 'Unwrap, paint and give it a surface', tools: [['UV Editing', 'Unwrap'], ['Texture', 'Paint'], ['Paint', 'Colour points'], ['Surface', 'Surface'], ['Materials', 'Materials'], ['Nodes', 'Shader nodes']] },
    { id: 'rig', label: 'Rig', hint: 'Bones, weights and poses', tools: [['Rig', 'Bones and pose'], ['Weights', 'Skin weights'], ['Face', 'Face shapes']] },
    { id: 'animate', label: 'Animate', hint: 'Keys and curves', tools: [['Animate', 'Animate'], ['Keyframes', 'Keys'], ['Graph Editor', 'Curves']] },
    { id: 'render', label: 'Light & Render', hint: 'Lights, camera, final picture', tools: [['Lighting', 'Lights'], ['Camera', 'Camera'], ['Render', 'Render']] }
  ];
  var byWs = { Model: MODES[0], Layout: MODES[0] };
  MODES.forEach(function (m) { m.tools.forEach(function (t) { if (t[0][0] !== '@') byWs[t[0]] = m; }); });
  var last = {}, btn, menu, strip, was = null;
  var core = function () { return window.__pjCore || {}; };
  function wsNow() { return document.body.dataset.ws || 'Model'; }
  function modeOf(ws) { return byWs[ws] || MODES[0]; }
  function navBtn(name) { return Array.prototype.filter.call(document.querySelectorAll('#ws button[data-workspace]'), function (x) { return x.dataset.workspace === name && !x.hasAttribute('data-pj-dup'); })[0]; }
  function go(name) {
    if (name[0] === '@') { if (modeOf(wsNow()).id !== 'model') go('Model'); window.__pjSetMode(name.slice(1)); draw(); return; }
    var b = navBtn(name);
    if (b) b.click(); else window.__pjGo(name, null);
    if (name === 'Paint') window.__pjSetMode('sculpt');
    draw();
  }
  function pick(m) { go(last[m.id] || (m.id === 'model' ? 'Model' : m.tools[0][0])); }
  function toolOn(t, ws) { return t[0][0] === '@' ? t[0] === (window.__pjGetMode() === 'edit' ? '@edit' : '@object') : t[0] === ws; }

  /* what each mode switches on when you arrive, and off when you leave */
  function arrive(ws, from) {
    var C = core(), TP = window.__pjTP;
    if (TP) { var paint = ws === 'Texture'; if (!paint) TP.on = false; else if (C.sel && C.sel.isMesh && window.__pjPaintOn) window.__pjPaintOn(); }
    if (from && modeOf(from).id === 'render' && ws !== 'Lighting' && window.__pjSetLight) window.__pjSetLight(false);
    if (C && C.rig && window.__pjSkin && window.__pjSkin.mark) window.__pjSkin.mark();
    /* with a skeleton and no shape picked, Animate works on the joints, so their curves show */
    if ((ws === 'Rig' || (modeOf(ws).id === 'animate' && !C.sel)) && C.rig && C.mode !== 'pose') window.__pjSetMode('pose');
    else if (ws !== 'Rig' && modeOf(ws).id !== 'animate' && C.mode === 'pose') window.__pjSetMode('object');
  }

  function draw() {
    if (!btn) return;
    var ws = wsNow(), m = modeOf(ws); if (m.id !== 'model') last[m.id] = ws;
    if (was !== ws) { var from = was; was = ws; arrive(ws, from); window.dispatchEvent(new CustomEvent('pjmode', { detail: { mode: m.id, workspace: ws } })); }
    btn.textContent = m.label + ' \u25be';
    Array.prototype.forEach.call(menu.children, function (b) { b.setAttribute('aria-checked', String(b.dataset.m === m.id)); });
    if (strip.dataset.m !== m.id) {
      strip.dataset.m = m.id; strip.textContent = '';
      if (m.tools.length > 1) m.tools.forEach(function (t) { var b = document.createElement('button'); b.type = 'button'; b.textContent = t[1]; b._t = t; b.onclick = function () { go(t[0]); }; strip.appendChild(b); });
    }
    Array.prototype.forEach.call(strip.children, function (b) { b.setAttribute('aria-pressed', String(toolOn(b._t, ws))); });
  }
  /* a sheet covers part of a narrow screen: fit the 3D view into what is left of it */
  function sheetFit() {
    var sh = document.getElementById('sheet'), va = document.getElementById('viewArea'), B = document.body; if (!sh || !va) return;
    var on = sh.classList.contains('on') && !B.classList.contains('wide'); if (B.classList.contains('pj-sheet') !== on) B.classList.toggle('pj-sheet', on);
    var vh = document.getElementById('vhead'); if (vh) { if (on && !document.body.classList.contains('pj-rec')) vh.style.setProperty('display', 'flex', 'important'); else vh.style.removeProperty('display'); }
    if (on) { var r = sh.getBoundingClientRect(), t = va.getBoundingClientRect().top, below = r.left < innerWidth * .25; B.style.setProperty('--pjViewH', Math.max(96, Math.round((below ? r.top : innerHeight) - t - 6)) + 'px'); }
  }
  function close() { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
  function open() {
    menu.hidden = false; btn.setAttribute('aria-expanded', 'true'); place();
    var c = menu.querySelector('[aria-checked=true]'); if (c) c.focus();
  }
  function place() {
    var r = btn.getBoundingClientRect(); if (!r.width) return;
    menu.style.left = Math.max(6, Math.min(r.left, innerWidth - menu.offsetWidth - 6)) + 'px';
    menu.style.top = Math.max(6, Math.min(r.bottom + 4, innerHeight - menu.offsetHeight - 6)) + 'px';
  }
  function init() {
    var lead = document.getElementById('pjVpLead'), old = document.getElementById('pjModeBtn');
    if (!lead || !old || !window.__pjSetMode || !window.__pjGo) return false;
    var st = document.createElement('style');
    st.textContent = 'html body nav#ws#ws#ws,#pjModeBtn#pjModeBtn,#pjModeMenu#pjModeMenu{display:none!important}' +
      '#pjModeSel#pjModeSel{flex:none;width:auto!important;min-height:44px!important;padding:0 14px;border:0;border-radius:12px;background:var(--acc)!important;color:var(--accink)!important;font:700 14px system-ui,sans-serif;white-space:nowrap}' +
      /* a sheet (Rig, materials) hides the header on narrow screens; the drop-down must stay, or there is no way out of the mode */
      'html body.pj-sheet #shell#shell{display:flex!important;flex-direction:column!important;gap:4px}html body.pj-sheet #shell#shell>#vhead#vhead{display:flex!important;flex:none!important;min-width:0;height:auto!important}html body.pj-sheet #shell#shell>#vhead#vhead>:not(#nav):not(:has(#nav)){display:none!important}html body.pj-sheet #shell#shell>#viewArea#viewArea{display:block!important;flex:none!important;width:100%!important;height:var(--pjViewH,160px)!important;min-height:0!important}' +
      /* the curves sit in #extra, which has its own height cap; the grip sets the height instead */
      'html body[data-ws="Graph Editor"] #shell#shell>#extra#extra,html body[data-ws=Animate] #shell#shell>#extra#extra{max-height:none!important;overflow:visible!important;height:auto!important}' +
      '#pjModeTools{display:flex;flex:none;gap:4px}#pjModeTools:empty{display:none}' +
      '#pjModeTools#pjModeTools button{flex:none;width:auto!important;min-height:44px!important;padding:0 12px;border:0;border-radius:12px;background:transparent;color:var(--mut);font:600 13px system-ui,sans-serif;white-space:nowrap}' +
      '#pjModeTools#pjModeTools button[aria-pressed=true]{background:rgba(128,150,190,.22);color:var(--ink)}' +
      '#pjModeList{position:fixed;z-index:90;width:min(290px,calc(100vw - 12px));max-height:calc(100dvh - 12px);overflow:auto;padding:6px;border-radius:16px;background:var(--panel);color:var(--ink);box-shadow:0 14px 50px rgba(0,0,0,.5)}#pjModeList[hidden]{display:none}' +
      '#pjModeList button{display:block;width:100%;min-height:48px;padding:6px 12px;border:0;border-radius:11px;background:transparent;color:inherit;text-align:left;font:650 14px system-ui,sans-serif}#pjModeList small{display:block;font:400 12px system-ui,sans-serif;color:var(--mut)}' +
      '#pjModeList button[aria-checked=true]{background:var(--acc);color:var(--accink)}#pjModeList button[aria-checked=true] small{color:inherit}#pjModeList button:focus-visible{outline:2px solid var(--ink);outline-offset:-2px}' +
      '@media(orientation:landscape) and (max-height:520px){html body:is([data-ws="Graph Editor"],[data-ws=Animate]):not(.pj-sheet) #shell#shell{grid-template-rows:48px minmax(90px,1fr) auto auto auto!important}html body:is([data-ws="Graph Editor"],[data-ws=Animate]):not(.pj-sheet) #shell#shell #pjBottomBar#pjBottomBar,html body:is([data-ws="Graph Editor"],[data-ws=Animate]):not(.pj-sheet) #shell#shell>#vhead>:not(#nav):not(:has(#nav)){display:none!important}html body:is([data-ws="Graph Editor"],[data-ws=Animate]):not(.pj-sheet) #shell#shell>:is(#main,#viewArea){min-height:90px!important}html body:is([data-ws="Graph Editor"],[data-ws=Animate]):not(.pj-sheet) #shell#shell>#dock{min-height:0!important;max-height:100%;overflow-y:auto}}' +
      '@media(max-height:520px){#pjModeList button{min-height:44px;padding:3px 12px}#pjModeList{width:min(520px,calc(100vw - 12px));display:grid;grid-template-columns:1fr 1fr}}';
    document.head.appendChild(st);
    btn = document.createElement('button'); btn.type = 'button'; btn.id = 'pjModeSel'; btn.title = 'Change mode'; btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-expanded', 'false');
    strip = document.createElement('div'); strip.id = 'pjModeTools'; strip.setAttribute('role', 'group'); strip.setAttribute('aria-label', 'Tools in this mode');
    menu = document.createElement('div'); menu.id = 'pjModeList'; menu.hidden = true; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Modes');
    MODES.forEach(function (m) { var b = document.createElement('button'), s = document.createElement('small'); b.type = 'button'; b.setAttribute('role', 'menuitemradio'); b.dataset.m = m.id; b.textContent = m.label; s.textContent = m.hint; b.appendChild(s); b.onclick = function () { close(); pick(m); btn.focus(); }; menu.appendChild(b); });
    lead.prepend(btn, strip); document.body.appendChild(menu);
    /* Taps on the drop-down are taken before anything else sees them: an open sheet closes on an outside tap,
       which moves this row mid-tap and the click would land on nothing. Keyboard and screen readers use click. */
    var tapped = 0, startAt = null;
    btn.onclick = function (e) { if (performance.now() - tapped < 700) return; if (menu.hidden) open(); else close(); };
    addEventListener('pointerdown', function (e) {
      if (btn.contains(e.target)) { startAt = [e.clientX, e.clientY]; e.stopImmediatePropagation(); return; }
      startAt = null; if (menu.hidden) return;
      if (menu.contains(e.target)) e.stopImmediatePropagation(); else close();
    }, true);
    addEventListener('pointerup', function (e) {
      if (!startAt) return; var d = Math.hypot(e.clientX - startAt[0], e.clientY - startAt[1]); startAt = null; if (d > 12) return;
      if (window.PJQuest && PJQuest.arm) PJQuest.arm(); /* quests start counting at the first touch, which stops here */
      tapped = performance.now(); if (menu.hidden) open(); else close();
    }, true);
    addEventListener('pointercancel', function () { startAt = null; }, true);
    /* the studio sends itself resize events when panels move, so only a real change of screen closes the list */
    var scr = innerWidth; addEventListener('resize', function () { if (innerWidth !== scr) { scr = innerWidth; close(); } else if (!menu.hidden) place(); });
    menu.addEventListener('keydown', function (e) {
      var it = Array.prototype.slice.call(menu.children), i = it.indexOf(document.activeElement), d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (e.key === 'Escape') { close(); btn.focus(); } else if (d) { e.preventDefault(); e.stopPropagation(); it[(i + d + it.length) % it.length].focus(); }
    });
    new MutationObserver(draw).observe(document.body, { attributes: true, attributeFilter: ['data-ws'] });
    new MutationObserver(draw).observe(old, { childList: true, characterData: true, subtree: true });
    var sh = document.getElementById('sheet');
    if (sh) { var fit = function () { sheetFit(); requestAnimationFrame(sheetFit); }; new MutationObserver(fit).observe(sh, { attributes: true, attributeFilter: ['class', 'style'] }); new MutationObserver(fit).observe(document.body, { attributes: true, attributeFilter: ['class'] }); new ResizeObserver(fit).observe(sh); addEventListener('resize', sheetFit); fit(); }
    draw(); return true;
  }
  window.PJModes = { modes: MODES, go: function (id) { MODES.forEach(function (m) { if (m.id === id) pick(m); }); }, tool: go, current: function () { return modeOf(wsNow()).id; } };
  var tries = 0; (function wait() { if (!init() && tries++ < 100) setTimeout(wait, 120); })();
})();
