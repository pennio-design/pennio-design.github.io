/* Amọ̀Mesh: Guides. Short lessons you do inside the real app.
   - The guide is a strip in the page layout, not a window over it: the 3D view gives up a little height and nothing is covered.
   - It rings the real button, watches the scene, and moves on when the thing has truly happened. It never asks you to tick a box.
   - "Do it for me" does the step, so nobody is stuck. Skip and Back are always there. Panels stay open the whole time.
   Cost: one 200 ms look at the scene while a guide is open, nothing when it is closed. Saved: which guides are finished. */
(function () {
  'use strict';
  var KEY = 'pj-guide', $ = function (s, r) { return (r || document).querySelector(s); }, all = function (s) { return [].slice.call(document.querySelectorAll(s)); };
  var C = function () { return window.__pjCore; }, touch = function () { return matchMedia('(pointer:coarse)').matches; };
  var S = { done: {} }; try { var j = JSON.parse(localStorage.getItem(KEY) || '{}'); if (j && j.done && typeof j.done === 'object') S.done = j.done; } catch (e) { /* private window */ }
  var seen = function (e) { return e && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' ? e : null; };
  var byText = function (sel, t) { return function () { return all(sel).filter(function (b) { return b.textContent.trim() === t && seen(b); })[0]; }; };
  var is = function (s) { return function () { return seen($(s)); }; };
  var first = function () { var a = [].slice.call(arguments); return function () { for (var i = 0; i < a.length; i++) { var e = a[i](); if (e) return e; } return null; }; };
  var pos = function () { var s = C().sel; return s ? s.position.toArray().concat(s.scale.toArray(), s.rotation.x, s.rotation.y, s.rotation.z) : []; };
  var far = function (a, b, d) { return a.length !== b.length || a.some(function (v, i) { return Math.abs(v - b[i]) > d; }); };
  var ws = function () { return document.body.dataset.ws || 'Model'; };
  var mat = function () { var s = C().sel, m = s && s.material; m = Array.isArray(m) ? m[0] : m; return m || {}; };
  var hex = function () { var m = mat(); return m.color ? m.color.getHex() : 0; };
  var keys = function () { var s = C().sel; return s ? (s.userData.keys || []).map(function (k) { return k.f; }).join() : ''; };
  var modeRow = function (label) { return first(function () { return all('#pjModeList button').filter(function (b) { return seen(b) && b.textContent.indexOf(label) === 0; })[0]; }, is('#pjModeSel')); };
  var slide = function (e, v) { if (!e) return; e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
  var matRow = function (type, n) { return function () { return all('#materials input[type=' + type + ']').filter(seen)[n] || null; }; };
  var openPanels = function (tab) { if (!$('#sheet').classList.contains('on')) $('#panels').click(); var t = $('.tabs [data-tab=' + tab + ']'); if (t && tab) t.click(); };

  /* the drawing guide: how the ball sits on the drawing (x and y: 0 = on it, w and h: 1 = as big as it) */
  var RI = function () { return window.PJRefImages; };
  var brushBtn = function (n) { return first(byText('#shelf button', n), byText('#shell button', n)); };
  function onFace() {
    var d = RI().drawing(), s = C().sel; if (!d || !s) return { x: 9, y: 9, w: 0, h: 0 };
    s.updateMatrixWorld(); var b = new (C().THREE.Box3)().setFromObject(s), H = d.y1 - d.y0, h = (b.max.y - b.min.y) / H;
    return { x: Math.abs((b.min.x + b.max.x) / 2 - (d.x0 + d.x1) / 2) / H, y: Math.abs((b.min.y + b.max.y) / 2 - (d.y0 + d.y1) / 2) / H, h: h, w: (b.max.x - b.min.x) / d.w };
  }
  /* a ball nobody has shaped yet */
  function plain(o) {
    if (!o || !o.isMesh || !o.visible || (o.userData.kind !== 'Sphere') || o.userData.locked) return false;
    var p = o.geometry.attributes.position, lo = 9, hi = 0; for (var i = 0; i < p.count; i++) { var r = Math.hypot(p.getX(i), p.getY(i), p.getZ(i)); lo = Math.min(lo, r); hi = Math.max(hi, r); } return hi - lo < .01 * hi;
  }
  /* this guide works alone on one ball: the other shapes step out of sight until it ends (never saved as hidden) */
  var away = [];
  function alone() {
    var c = C(), b = plain(c.sel) ? c.sel : c.objs.filter(plain)[0]; if (b) c.select(b); else b = c.add('Sphere', { p: [0, .6, 0] });
    /* a finer ball than the starter one, or there are too few points for a nose */
    if (b.geometry.attributes.position.count < 3000 && window.__pjQuadSphere) { b.geometry.computeBoundingSphere(); var r = b.geometry.boundingSphere.radius, old = b.geometry; b.geometry = window.__pjQuadSphere(r, 24); old.dispose(); delete b.userData.sc; b.userData.modSig = null; b.userData.pjParam = { shape: 'Sphere', vals: { r: r, div: 24 }, verts: b.geometry.attributes.position.count }; c.select(b); }
    b.position.x = b.position.z = 0; var top = c.objs.filter(function (o) { return o !== b; }); if (c.rig) top.push(c.rig.root);
    top.forEach(function (o) { o.traverse(function (x) { away.push([x, x.layers.mask]); x.layers.mask = 0; }); }); if (top.length) c.toast('Your other shapes come back when the guide ends');
  }
  function together() { away.forEach(function (a) { a[0].layers.mask = a[1]; }); away = []; }
  function nose() {
    var c = C(), s = c.sel, g = s.geometry, P = g.attributes.position; c.pushHistory('Nose'); g.computeBoundingBox(); var b = g.boundingBox, H = b.max.y - b.min.y, W = b.max.x - b.min.x, cx = (b.min.x + b.max.x) / 2, y0 = b.min.y + H * .36;
    for (var i = 0; i < P.count; i++) { var x = (P.getX(i) - cx) / (W * .085), dy = P.getY(i) - y0, y = dy / (H * (dy > 0 ? .13 : .05)); if (P.getZ(i) > 0) P.setZ(i, P.getZ(i) + H * .1 * Math.exp(-(x * x + y * y))); }
    P.needsUpdate = true; delete s.userData.sc; g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere(); c.select(s);
  }

  /* t = title, m = what to do with a mouse, f = with a finger (when it differs), at = the button to ring,
     get = what to look at, ok(now, atStart) = it happened, act = do it for me (a = its own words),
     stroke = how many brush strokes, front = needs the view that faces the drawing, slow = do it for me takes a moment */
  var GUIDES = [
    { id: 'first', n: 'Your first shape', s: 'Add it, look around it, move it, save it.', steps: [
      { t: 'Add a cube', m: 'Click Add, then Cube.', f: 'Tap Add, then Cube.', at: first(byText('#add.on button', 'Cube'), is('#addb')), get: function () { return C().objs.length; }, ok: function (a, b) { return a > b; }, act: function () { C().add('Cube'); } },
      { t: 'Look around it', m: 'Drag on the empty space beside the cube.', f: 'Drag one finger on the empty space beside the cube.', get: function () { var o = C().orb; return [o.th, o.ph]; }, ok: function (a, b) { return far(a, b, .35); }, act: function () { C().orb.th += .7; C().updCam(); } },
      { t: 'Go closer', m: 'Turn the mouse wheel.', f: 'Pinch with two fingers.', get: function () { return C().orb.r; }, ok: function (a, b) { return Math.abs(a - b) > b * .1; }, act: function () { C().orb.r *= .75; C().updCam(); } },
      { t: 'Move it', m: 'Click Move, then drag a coloured arrow.', f: 'Tap Move, then drag a coloured arrow.', at: function () { return C().tool === 'move' ? null : byText('#dock button', 'Move')(); }, shape: 1, get: pos, ok: function (a, b) { return far(a, b, .05); }, act: function () { nudge(.8); } },
      { t: 'Save it', m: 'Click Save. You get a file you can keep.', f: 'Tap Save. You get a file you can keep.', at: is('#pjQuickSave'), hear: '#pjQuickSave,[data-command=save]', act: function () { $('#pjQuickSave').click(); } }
    ] },
    { id: 'clay', n: 'Shape it like clay', s: 'Push, carve and smooth with a brush.', shape: 'Sphere', steps: [
      { t: 'Open Sculpt', m: 'Click the blue mode button, then Sculpt.', f: 'Tap the blue mode button, then Sculpt.', at: modeRow('Sculpt'), get: ws, ok: function (a) { return a === 'Sculpt'; }, act: function () { window.PJModes.go('sculpt'); } },
      { t: 'Build some clay up', m: 'Drag across the shape.', f: 'Drag one finger across the shape.', stroke: 1 },
      { t: 'Make the brush bigger', m: 'Drag Size to the right.', f: 'Slide Size to the right.', at: first(function () { return all('#shell input[type=range]').filter(function (e) { return seen(e) && /^(brush )?size/i.test(e.getAttribute('aria-label') || (e.closest('label') || e.parentElement).textContent.trim()); })[0]; }, byText('#shell button', 'Settings')), get: function () { return C().brush.r; }, ok: function (a, b) { return a > b * 1.08; }, act: function () { C().brush.r = Math.min(C().brush.r * 1.5, 1); window.__pjBrushShelf.refresh(); window.__pjBrushShelf.redraw(); } },
      { t: 'Carve in', m: 'Click Subtract, then drag across the shape.', f: 'Tap Subtract, then drag across the shape.', at: function () { return C().brush.inv ? null : byText('#shell button', 'Subtract')(); }, stroke: 1, also: function () { return C().brush.inv; } },
      { t: 'Take it back', m: 'Click Undo. You can always undo.', f: 'Tap Undo. You can always undo.', at: is('#undo'), hear: '#undo,[data-command=undo]', act: function () { $('#undo').click(); }, end: function () { C().brush.inv = false; window.__pjBrushShelf.refresh(); } }
    ] },
    { id: 'draw', n: 'Turn your drawing into 3D', s: 'Shape a ball until it matches a face you drew.', own: 1, steps: [
      { t: 'Add your drawing', m: 'Click Add, then My drawing. Pick a photo of a face you drew from the front.', f: 'Tap Add, then My drawing. Pick a photo of a face you drew from the front.', at: first(is('#add.on [data-pj-drawing]'), is('#addb')), get: function () { var d = RI().drawing(); return d ? d.n : 0; }, ok: function (a, b) { return a > b; }, a: 'Use a practice face', act: function () { RI().addSample(); }, slow: 1 },
      { t: 'Move the ball onto it', m: 'Click Move. Drag the green arrow up to the middle of the face.', f: 'Tap Move. Drag the green arrow up to the middle of the face.', at: function () { return C().tool === 'move' ? null : byText('#dock button', 'Move')(); }, front: 1, get: onFace, ok: function (a) { return a.y < .07 && a.x < .07; }, act: function () { var d = RI().drawing(), s = C().sel; C().pushHistory('Move ' + s.name); s.position.set((d.x0 + d.x1) / 2, (d.y0 + d.y1) / 2, 0); C().drawProps(); } },
      { t: 'Fill the face', m: 'Click Scale. Drag the middle box for size, then the green box for height.', f: 'Tap Scale. Drag the middle box for size, then the green box for height.', at: function () { return C().tool === 'scale' ? null : byText('#dock button', 'Scale')(); }, front: 1, get: onFace, ok: function (a) { return Math.abs(a.h - 1) < .14 && Math.abs(a.w - 1) < .16; }, act: function () { var s = C().sel; C().pushHistory('Scale ' + s.name); var f = onFace(); s.scale.set(s.scale.x / f.w, s.scale.y / f.h, s.scale.z / f.w); C().drawProps(); } },
      { t: 'Open Sculpt', m: 'Click the blue mode button, then Sculpt.', f: 'Tap the blue mode button, then Sculpt.', at: modeRow('Sculpt'), front: 1, get: ws, ok: function (a) { return a === 'Sculpt'; }, act: function () { window.PJModes.go('sculpt'); } },
      { t: 'Pull the edge to your line', m: 'Click Grab. Drag the edge of the ball to your line, in four places.', f: 'Tap Grab. Drag the edge of the ball to your line, in four places.', at: function () { return C().brush.k === 'Grab' ? null : brushBtn('Grab')(); }, front: 1, stroke: 4, also: function () { return C().brush.k === 'Grab'; }, act: function () { RI().fitToDrawing(C().sel); } },
      { t: 'Look at it in 3D', m: 'Click 3D view. Your flat drawing now has a back and sides.', f: 'Tap 3D view. Your flat drawing now has a back and sides.', at: is('#pjRefStrip [data-look=free]'), hear: '#pjRefStrip [data-look=free]', strip: 1, act: function () { RI().lookFree(); } },
      { t: 'Give it a nose', m: 'Click Draw. Rub up and down where the nose goes.', f: 'Tap Draw. Rub up and down where the nose goes.', at: function () { return C().brush.k === 'Draw' ? null : brushBtn('Draw')(); }, stroke: 1, also: function () { return C().brush.k === 'Draw'; }, act: nose }
    ] },
    { id: 'colour', n: 'Give it colour', s: 'Open a panel, pick a colour, and look at it.', shape: 'Sphere', steps: [
      { t: 'Open Panels', m: 'Click Panels. It stays open until you close it.', f: 'Tap Panels. It stays open until you close it.', at: is('#panels'), get: function () { return $('#sheet').classList.contains('on'); }, ok: function (a) { return a; }, act: function () { openPanels(); } },
      { t: 'Choose Materials', m: 'Click Materials. A material is the skin of a shape.', f: 'Tap Materials. A material is the skin of a shape.', at: first(is('.tabs [data-tab=materials]'), is('#panels')), get: function () { return !!seen($('#materials')); }, ok: function (a) { return a; }, act: function () { openPanels('materials'); } },
      { t: 'Pick a colour', m: 'Click the first colour box and choose.', f: 'Tap the first colour box and choose.', at: first(matRow('color', 0), is('.tabs [data-tab=materials]'), is('#panels')), get: hex, ok: function (a, b) { return a !== b; }, act: function () { openPanels('materials'); slide(matRow('color', 0)(), hex() === 0xc2562f ? '#2f7fc2' : '#c2562f'); } },
      { t: 'Look at it', m: 'Drag beside the shape. The panel stays where it is.', get: function () { var o = C().orb; return [o.th, o.ph]; }, ok: function (a, b) { return far(a, b, .35); }, act: function () { C().orb.th += .7; C().updCam(); } }
    ] },
    { id: 'move', n: 'Make it move', s: 'Two keys and a Play button. That is animation.', shape: 'Sphere', steps: [
      { t: 'Open Animate', m: 'Click the blue mode button, then Animate.', f: 'Tap the blue mode button, then Animate.', at: modeRow('Animate'), get: ws, ok: function (a) { return a === 'Animate'; }, act: function () { window.PJModes.go('animate'); } },
      { t: 'Save the first place', m: 'Click Set key. A key remembers where the shape is.', f: 'Tap Set key. A key remembers where the shape is.', at: is('#key'), shape: 1, hear: '#key', act: function () { $('#key').click(); } },
      { t: 'Go forward in time', m: 'Drag the timeline to about frame 40.', f: 'Slide the timeline to about frame 40.', at: is('#fr'), get: function () { return C().frame; }, ok: function (a, b) { return a - b >= 15 || (a >= 25 && a !== b); }, act: function () { slide($('#fr'), 40); } },
      { t: 'Move the shape', m: 'Click Move, then drag a coloured arrow.', f: 'Tap Move, then drag a coloured arrow.', at: function () { return C().tool === 'move' ? null : byText('#dock button', 'Move')(); }, shape: 1, get: pos, ok: function (a, b) { return far(a, b, .1); }, act: function () { nudge(1.4); } },
      { t: 'Save the second place', m: 'Click Set key again.', f: 'Tap Set key again.', at: is('#key'), shape: 1, hear: '#key', act: function () { $('#key').click(); } },
      { t: 'Watch it move', m: 'Click Play.', f: 'Tap Play.', at: is('#play'), hear: '#play', act: function () { $('#play').click(); } }
    ] },
    { id: 'points', n: 'Change the points', s: 'Every shape is made of points you can move.', shape: 'Cube', simple: 1, steps: [
      { t: 'Show the points', m: 'Click Points and faces.', f: 'Tap Points and faces.', at: first(byText('#shell button', 'Points and faces'), modeRow('Model')), get: function () { return C().mode; }, ok: function (a) { return a === 'edit'; }, act: function () { window.PJModes.tool('@edit'); } },
      { t: 'Move a corner', m: 'Click a corner of the cube, then drag an arrow.', f: 'Tap a corner of the cube, then drag an arrow.', label: /^Edit vert/ },
      { t: 'Go back to the whole shape', m: 'Click Whole shape.', f: 'Tap Whole shape.', at: byText('#shell button', 'Whole shape'), get: function () { return C().mode; }, ok: function (a) { return a === 'object'; }, act: function () { window.PJModes.tool('@object'); } }
    ] }
  ];
  function nudge(d) { var c = C(), s = c.sel; if (!s) return; c.pushHistory('Move ' + s.name); s.position.x += d; c.drawProps(); }
  /* a guide needs something to work on: use the selected shape, else the first one, else add one */
  function shapeFor(kind, simple) {
    var c = C(), usable = function (o) { return o && o.isMesh && o.visible && !(o.userData && o.userData.locked) && !(simple && o.geometry.attributes.position.count > 200); };
    if (usable(c.sel)) return; var o = c.objs.filter(usable)[0]; if (o) c.select(o); else c.add(kind || 'Cube');
  }

  /* ---------- the strip ---------- */
  var bar, ring, live, g = null, i = 0, base = null, heard = false, passed = false, timer = 0, wait = 0, lab0 = '', strokes = 0, inStroke = false;
  var CSS = '#pjGuide{--on:var(--ink);flex:none;margin:0 4px 4px;padding:16px 20px;border-radius:12px;background:var(--panel);color:var(--ink);display:grid;grid-template-columns:auto minmax(0,1fr) auto;column-gap:28px;align-items:center;font:400 16px/1.4 Inter,system-ui,sans-serif;letter-spacing:0;position:relative;z-index:5}#pjGuide[hidden],#pjGuide [hidden]{display:none!important}' +
    '#pjGuide .n{font-size:44px;line-height:1;font-weight:700;letter-spacing:-.04em;font-variant-numeric:tabular-nums;min-width:1.1em}#pjGuide .k{display:block;font-size:13px;line-height:1.3;color:var(--mut)}#pjGuide h2{margin:0;font-size:24px;line-height:1.15;font-weight:700;letter-spacing:-.02em;outline:0}#pjGuide p{margin:3px 0 0;font-size:16px}' +
    '#pjGuide .b{display:flex;gap:6px}#pjGuide button{min-width:44px;min-height:44px;margin:0;padding:0 14px;border:0!important;border-radius:8px;background:transparent;box-shadow:none;color:var(--ink);font:600 14px/1 Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap}#pjGuide button.pri{background:var(--ink);color:var(--panel)}#pjGuide button:disabled{visibility:hidden}@media(hover:hover){#pjGuide button:not(.pri):hover{background:color-mix(in srgb,var(--ink) 10%,transparent)}}#pjGuide button:focus-visible{outline:3px solid var(--acc);outline-offset:2px}' +
    '#pjGuide.ok{background:var(--acc);color:var(--accink)}#pjGuide.ok .k,#pjGuide.ok button{color:inherit}#pjGuide.ok .b{visibility:hidden}' +
    '#pjGuideRing{position:fixed;z-index:200;pointer-events:none;border-radius:12px;box-shadow:0 0 0 3px var(--acc),0 0 0 6px var(--panel)}#pjGuideRing[hidden]{display:none}@media(prefers-reduced-motion:no-preference){#pjGuideRing{animation:pjgR 1.1s ease-in-out infinite alternate}@keyframes pjgR{to{box-shadow:0 0 0 6px var(--acc),0 0 0 9px var(--panel)}}#pjGuide{transition:background .15s}}' +
    /* a small screen gives the room to the view while a guide is open: the display row and the number pad wait */
    '@media(max-width:820px),(max-height:500px){body.pj-guide{--sheeth:36dvh}html body.pj-guide #shell #opts#opts,body.pj-guide #pjXf{display:none!important}html body.pj-guide:not(.pj-sheet) #shell#shell>#dock{min-height:0!important;max-height:100%!important;overflow-y:auto!important}}' +
    '@media(max-height:500px){html body.pj-guide:not([data-ws=Sculpt]) #shell#shell#shell#shell>#extra{display:none!important}}' +
    'body.pj-guide:not([data-ws=Sculpt]) #shell #pjBottomBar,body.pj-guide-face #pjRefStrip,body.pj-guide-face #pjSizePill{display:none!important}' +
    '@media(max-width:820px){#pjGuide{padding:12px 14px 8px;grid-template-columns:auto minmax(0,1fr);column-gap:16px;row-gap:4px}#pjGuide .n{font-size:40px;align-self:start}#pjGuide h2{font-size:20px}#pjGuide p{font-size:15px}#pjGuide .b{grid-column:1/-1;margin:0 -10px;justify-content:space-between}#pjGuide .b button{padding:0 10px}}' +
    '@media(max-height:500px){#pjGuide{padding:4px 14px;grid-template-columns:auto minmax(0,1fr) auto;column-gap:14px}#pjGuide .n{font-size:28px;align-self:center}#pjGuide .k{display:none}#pjGuide h2{font-size:16px}#pjGuide p{margin:0;font-size:14px;line-height:1.25}#pjGuide .b{grid-column:auto;margin:0;gap:0}}';
  function build() {
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    bar = document.createElement('section'); bar.id = 'pjGuide'; bar.hidden = true; bar.setAttribute('aria-label', 'Guide');
    bar.innerHTML = '<div class="n" aria-hidden="true"></div><div><span class="k"></span><h2 tabindex="-1"></h2><p></p></div><div class="b"><button type="button" data-g="back">Back</button><button type="button" data-g="end">End guide</button><button type="button" data-g="skip">Skip</button><button type="button" data-g="act" class="pri">Do it for me</button></div>';
    $('body>header').after(bar);
    ring = document.createElement('div'); ring.id = 'pjGuideRing'; ring.hidden = true; document.body.appendChild(ring);
    live = document.createElement('div'); live.setAttribute('aria-live', 'polite'); live.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)'; document.body.appendChild(live);
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return; var a = b.dataset.g;
      if (a === 'back') go(i - 1); else if (a === 'skip') { if (g.steps[i].end) g.steps[i].end(); go(i + 1); } else if (a === 'end') stop();
      else if (a === 'act') { if (!g.steps[i]) start(b.dataset.next); else { var s = g.steps[i]; s.act(); if (!s.slow) pass(); } }
    });
    document.addEventListener('click', function (e) { var s = g && g.steps[i]; if (s && s.hear && e.target.closest && e.target.closest(s.hear)) heard = true; }, true);
  }
  function fit() { dispatchEvent(new Event('resize')); }
  function state(s) { return s.get ? s.get() : null; }
  function label() { var h = C().history.undo; return h.length + '|' + ($('#undo').title || ''); }
  function mark() { var s = g.steps[i]; facedAt = 0; document.body.classList.toggle('pj-guide-face', !!g.own && !s.strip); face(s); if (s.shape) shapeFor(g.shape); if (s.shape || s.stroke && !s.front) inView(); base = state(s); heard = inStroke = false; lab0 = label(); strokes = 0; }
  /* the shape a step talks about must be on the screen */
  function inView() { var c = C(), s = c.sel; if (!s) return; c.cam.updateMatrixWorld(); var p = s.getWorldPosition(new c.THREE.Vector3()).project(c.cam); if (Math.abs(p.x) > .55 || Math.abs(p.y) > .55 || p.z > 1) window.__pjCmd.frame(); }
  function go(n) {
    clearTimeout(wait); passed = false; bar.classList.remove('ok'); i = Math.max(0, n);
    var s = g.steps[i], q = function (x) { return $(x, bar); }; if (!s) return finish();
    q('.n').textContent = i + 1; q('.k').textContent = g.n + ', step ' + (i + 1) + ' of ' + g.steps.length; q('h2').textContent = s.t; q('p').textContent = touch() && s.f || s.m;
    q('[data-g=back]').disabled = i === 0; q('[data-g=skip]').hidden = false; q('[data-g=end]').textContent = 'End guide'; q('[data-g=act]').hidden = !s.act; q('[data-g=act]').textContent = s.a || 'Do it for me';
    live.textContent = 'Step ' + (i + 1) + ' of ' + g.steps.length + '. ' + s.t + '. ' + q('p').textContent; mark(); aim(true); fit();
  }
  function count(s) { if (s.stroke > 1 && strokes < s.stroke) $('.k', bar).textContent = g.n + ', ' + strokes + ' of ' + s.stroke + ' done'; }
  function pass() {
    if (passed) return; passed = true; ring.hidden = true; var s = g.steps[i]; if (s.end) s.end();
    bar.classList.add('ok'); $('h2', bar).textContent = 'Done'; $('p', bar).textContent = s.t; live.textContent = 'Done.'; wait = setTimeout(function () { if (g) go(i + 1); }, 900);
  }
  function finish() {
    S.done[g.id] = 1; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private window */ } window.dispatchEvent(new Event('pj-saved')); list();
    ring.hidden = true; var nx = GUIDES.filter(function (x) { return !S.done[x.id]; })[0], q = function (x) { return $(x, bar); };
    q('.n').textContent = g.steps.length; q('.k').textContent = g.n; q('h2').textContent = 'You finished this guide'; q('p').textContent = nx ? 'Next: ' + nx.n + '. ' + nx.s : 'That was the last one. Now make something of your own.';
    q('[data-g=back]').disabled = true; q('[data-g=skip]').hidden = true; q('[data-g=end]').textContent = 'Close'; var a = q('[data-g=act]'); a.hidden = !nx; a.textContent = 'Start next guide'; a.dataset.next = nx ? nx.id : ''; live.textContent = 'Guide finished.'; fit();
  }
  /* ring the real button, and scroll its strip so it can be seen */
  function aim(show) {
    var s = g && g.steps[i], e = s && !passed && s.at ? s.at() : null; if (!e) { ring.hidden = true; return; }
    if (show || ring._e !== e) { ring._e = e; try { e.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (x) { /* old browser */ } }
    var r = e.getBoundingClientRect(), x = Math.max(4, r.left - 2), y = Math.max(4, r.top - 2), css = 'left:' + x + 'px;top:' + y + 'px;width:' + (Math.min(innerWidth - 4, r.right + 2) - x) + 'px;height:' + (Math.min(innerHeight - 4, r.bottom + 2) - y) + 'px'; if (ring._c !== css) ring.style.cssText = ring._c = css; ring.hidden = false;
  }
  /* steps done over the drawing: a slip that turns the view is put right, because the drawing only shows from the front */
  var facedAt = 0;
  function face(s) { var d = s.front && !downNow && !C().sculpting && RI().drawing(); if (!d || d.lined) { facedAt = 0; return; } if (Date.now() - facedAt > 2500) { facedAt = Date.now(); RI().lookDrawing(); } }
  function look() {
    if (!g || document.hidden) return; var s = g.steps[i]; if (!s || passed) return; aim(); face(s);
    try {
      if (s.stroke) { if (C().sculpting) { if (!inStroke && (!s.also || s.also())) { inStroke = true; strokes++; count(s); } } else { inStroke = false; if (strokes >= s.stroke) pass(); } }
      else if (s.label) { var l = label(); if (l !== lab0 && s.label.test(l.split('|')[1].replace(/^Undo /, ''))) pass(); }
      else if (s.hear) { if (heard) pass(); }
      else if (!downNow && s.ok(state(s), base)) pass();
    } catch (e) { /* a guide must never break the app */ }
  }
  /* wait until the finger is up, so a drag is never cut short by the next step */
  var downNow = false; addEventListener('pointerdown', function () { downNow = true; }, true); ['pointerup', 'pointercancel'].forEach(function (n) { addEventListener(n, function () { downNow = false; }, true); });
  function start(id, at) {
    var x = GUIDES.filter(function (y) { return y.id === id; })[0]; if (!x || !C()) return; if (!bar) build();
    if (window.PJLearn) window.PJLearn.close(); if (window.PJQuest && window.PJQuest.close) window.PJQuest.close();
    if ($('#sheet').classList.contains('on')) $('#close').click();
    together(); g = x; if (g.own) { if (C().mode !== 'object') window.PJModes.tool('@object'); else if (ws() !== 'Model') window.PJModes.go('Model'); alone(); } if (g.shape) { if (C().mode !== 'object') window.PJModes.tool('@object'); else if (ws() !== 'Model') window.PJModes.go('Model'); shapeFor(g.shape, g.simple); }
    bar.hidden = false; document.body.classList.add('pj-guide'); clearInterval(timer); timer = setInterval(look, 200); go(at || 0); $('h2', bar).focus({ preventScroll: true });
  }
  function stop() { clearInterval(timer); clearTimeout(wait); together(); g = null; if (!bar) return; bar.hidden = true; bar.classList.remove('ok'); ring.hidden = true; document.body.classList.remove('pj-guide', 'pj-guide-face'); fit(); }

  /* ---------- the list in Help ---------- */
  function list() {
    var box = $('#helpGuides'); if (!box) return; box.innerHTML = '';
    GUIDES.forEach(function (x, n) {
      var b = document.createElement('button'); b.type = 'button'; b.dataset.guide = x.id;
      b.innerHTML = '<i>' + (n + 1) + '</i><span><b>' + x.n + '</b><small>' + x.s + '</small></span><em>' + (S.done[x.id] ? 'Done' : x.steps.length + ' steps') + '</em>'; b.onclick = function () { start(x.id); }; box.appendChild(b);
    });
  }
  list();
  /* a link straight into a guide, for a video description: /amomesh/?guide=draw */
  var q = /[?&]guide=(\w+)/.exec(location.search); if (q && GUIDES.some(function (x) { return x.id === q[1]; })) addEventListener('load', function () { setTimeout(function () { start(q[1]); }, 700); });
  window.addEventListener('pj-progress', function () { try { S.done = JSON.parse(localStorage.getItem(KEY)).done || {}; } catch (e) { S.done = {}; } list(); });
  window.PJGuide = { start: start, stop: stop, list: GUIDES.map(function (x) { return { id: x.id, n: x.n, steps: x.steps.length }; }), state: function () { return { id: g && g.id, step: i, passed: passed, done: Object.keys(S.done) }; } };
})();
