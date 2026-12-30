/* Amọ̀Mesh menu bar: File, Edit, Add, View, Object, Learn. The one place that says what is in the menus.
   Works like the bar in any 3D program: press a name to open it, slide along to the others, submenus open beside
   their parent, ticks and dots show what is on, greyed items say why. On a narrow phone a submenu opens under its
   parent instead. "Object" becomes "Mesh" while editing points and "Sculpt" while sculpting.
   Loaded before the other tools so that keys pressed in an open menu never reach them. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); }, all = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var core = function () { return window.__pjCore || {}; }, sel = function () { var c = core(); return c.sel && c.objs && c.objs.indexOf(c.sel) >= 0 ? c.sel : null; };
  var mode = function () { return window.__pjGetMode ? window.__pjGetMode() : 'object'; };
  var say = function (t) { var c = core(); if (c.toast) c.toast(t); };
  var words = function (b) { return (b.getAttribute('aria-label') || b.textContent || '').trim(); };
  /* a button that already does the job somewhere on screen */
  function find(scope, name) { return all(scope + ' button').filter(function (b) { return b.textContent.trim() === name || words(b) === name; })[0]; }
  function press(scope, name) { return function () { var b = find(scope, name); if (b) b.click(); }; }
  function pressed(q) { return function () { var b = typeof q === 'string' ? $(q) : q(); return !!b && b.getAttribute('aria-pressed') === 'true'; }; }
  function tap(q) { return function () { var b = $(q); if (b) b.click(); }; }
  function cmd(n) { return function () { var c = window.__pjCmd && window.__pjCmd[n]; if (c) c(); }; }
  function sheet(tab) { return function () { if (window.__PJOpenPanel) window.__PJOpenPanel('sheet', tab); }; }
  function page(u) { return function () { window.open(u, '_blank', 'noopener'); }; }
  function course(id) { return function () { window.PJLearn.open(id); }; }
  /* one entry: name, what it does, and options { k: shortcut, on: is it ticked, radio, no: why it cannot run now, sub } */
  function it(l, run, o) { return Object.assign({ l: l, run: run }, o || {}); }
  function more(l, sub, o) { return Object.assign({ l: l, sub: sub }, o || {}); }
  var GAP = null, needShape = function () { return sel() ? '' : 'Pick a shape first'; };
  var needTwo = function () { return window.PJSelect && window.PJSelect.list().length > 1 ? '' : 'Pick two or more shapes first'; };
  function e8(n) { return function () { var b = find('#e8', n); if (b) b.click(); }; }
  function e8no(n) { return function () { var b = find('#e8', n); return !b ? 'Open Points and faces first' : b.disabled ? 'Pick some points or faces first' : ''; }; }
  function pt(l, n, k, o) { return it(l, e8(n || l), Object.assign({ k: k, no: e8no(n || l) }, o || {})); }
  var editing = function () { return mode() === 'edit'; };
  var sculpting = function () { return document.body.dataset.ws === 'Sculpt' || core().tool === 'sculpt'; };
  /* in Points and faces the Edit menu works on points, elsewhere on whole shapes */
  function both(n, f) { return function () { if (editing()) e8(n)(); else f(); }; }

  function shapes(names) { return names.map(function (n) { var x = Array.isArray(n) ? n : [n, n]; return it(x[0], press('#add', x[1])); }); }
  var MENUS = {
    File: function () {
      var B = window.__pjEnt, rec = B && B.recentList ? B.recentList().slice(0, 8) : [];
      return [
        it('New project', cmd('new')), it('Open…', cmd('open'), { k: 'Ctrl O' }),
        more('Open recent', rec.map(function (f) { return it(f.name, function () { B.openRecent(f.id); }); }), { no: function () { return rec.length ? '' : 'Nothing saved on this device yet'; } }), GAP,
        it('Save', cmd('save'), { k: 'Ctrl S' }), it('Save as…', cmd('saveAs')), GAP,
        more('Import', [it('3D model (GLB, glTF, OBJ, STL, PLY)…', cmd('importGlb')), it('Reference pictures…', tap('[data-vpref]'))]),
        more('Export', [it('Picture', tap('#renderQuick')), it('Video', tap('#renderAnim')), GAP,
          it('GLB (.glb)', cmd('exportGlb')), it('glTF (.gltf)', cmd('exportGltf')), it('OBJ (.obj)', cmd('exportObj')), it('3D print (.stl)', cmd('exportStl')), it('Points and mesh (.ply)', cmd('exportPly')), it('Blender (.blend, by script)', press('header', 'Blender (.blend, via script)')), GAP,
          it('Amọ̀Mesh project (.amo)', cmd('exportProject'))]), GAP,
        more('Google Drive', [it('Save to Google Drive', cmd('drive')), it('Open from Google Drive…', cmd('driveOpen')), it('Share via Google Drive…', cmd('driveShare')), GAP, it('Drive settings…', cmd('driveSettings')), it('Google showed an error', function () { window.PJDrive.help(); })]),
        it('Send the project file…', cmd('share')), it('Save a copy of all my work', function () { window.PJInstall.backup(); }), GAP,
        it(window.PJInstall && PJInstall.installed() ? 'This device and offline…' : 'Install on this device…', function () { window.PJInstall.open(); })
      ].concat(window.PJAccount ? [it(PJAccount.me() ? 'Your account…' : 'Sign in…', function () { PJAccount.open(); })] : []);
    },
    Edit: function () {
      var S = window.PJSelect || {};
      return [
        it('Undo', cmd('undo'), { k: 'Ctrl Z', no: function () { var b = $('#undo'); return b && b.disabled ? 'Nothing to undo' : ''; } }), it('Redo', cmd('redo'), { k: 'Ctrl Shift Z', no: function () { var b = $('#redo'); return b && b.disabled ? 'Nothing to redo' : ''; } }), GAP,
        it('Duplicate', both('Duplicate', function () { S.duplicateSet(); }), { k: editing() ? '' : 'Shift D', no: needShape }), it('Delete', both('Delete', function () { S.deleteSet(); }), { k: 'X', no: needShape }), GAP,
        more('Select', [it('All', both('All', function () { S.selectAll(); }), { k: 'A' }), it('None', both('None', function () { S.selectNone(); }), { k: 'Alt A' }), it('Opposite', both('Invert', function () { S.invert(); }), { k: editing() ? '' : 'Ctrl I' }), GAP,
          it('Draw a box', both('Box', tap('#pjBoxSel')), { k: 'B', on: editing() ? null : pressed('#pjBoxSel') }), it('Tap to add more', tap('#pjMultiSel'), { on: pressed('#pjMultiSel'), no: function () { return editing() ? 'Only for whole shapes' : ''; } })]), GAP,
        it('Find a tool…', tap('#pjSearchBtn'), { k: 'F3' }), it('Preferences…', cmd('prefs'))
      ];
    },
    Add: function () {
      return [
        more('Mesh', shapes(['Cube', 'Beveled Cube', 'Sphere', 'UV Sphere', 'Icosphere', 'Hemisphere', 'Cylinder', 'Cone', 'Capsule', 'Torus', 'Plane'])),
        more('More shapes', shapes(['Pyramid', 'Wedge', 'Hex Prism', 'Pipe', 'Torus Knot', 'Stairs', 'Arch']).concat([GAP], shapes(['Logo mark']))),
        more('Clay', shapes([['Clay ball', 'Clay'], 'Clay block'])), more('Path', [it('Curve', function () { window.PJPaths.curve(); }), it('Circle', function () { window.PJPaths.circle(); }), it('Straight line', function () { window.PJPaths.line(); }), GAP, it('Draw one with a finger', function () { window.PJPaths.draw(); })]), it('Custom shape…', cmd('newobj')), GAP,
        it('My drawing…', function () { window.PJRefImages.pickDrawing(); }), GAP,
        more('Light', shapes([['Point', 'Point light'], ['Sun', 'Sun light'], ['Spot', 'Spot light']])), it('Camera', press('#add', 'Camera')), GAP,
        it('Scene', press('#sceneActions', '+ Scene'))
      ];
    },
    View: function () {
      var D = $('#displayMode'), cam = function (n) { return tap('[data-vpcam="' + n + '"]'); }, lay = function (l, n) { return it(l, tap('[data-vplayout="' + n + '"]'), { radio: 1, on: pressed('[data-vplayout="' + n + '"]') }); };
      var show = function (l, n) { return it(l, function () { D.value = n; D.dispatchEvent(new Event('change', { bubbles: true })); }, { radio: 1, on: function () { return D && D.value === n; } }); };
      return [
        it('Zoom to what I picked', cmd('frame'), { k: 'F' }), it('Go home', cmd('home'), { k: 'Home' }),
        more('Look from', [it('Front', cam('front'), { k: '1' }), it('Back', cam('back')), it('Right', cam('right'), { k: '3' }), it('Left', cam('left')), it('Top', cam('top'), { k: '7' }), GAP,
          it('Perspective', cam('perspective'), { radio: 1, on: function () { return !pressed('[data-vportho]')(); } }), it('Flat (orthographic)', function () { if (!pressed('[data-vportho]')()) $('[data-vportho]').click(); }, { k: '5', radio: 1, on: pressed('[data-vportho]') }), GAP, it('Lens…', tap('#pj-optics-toggle'))]),
        more('Split the screen', [lay('One view', 'single'), lay('Side by side', 'right'), lay('Top and bottom', 'bottom'), lay('Four views', 'quad')]), GAP,
        more('Display', [show('Material', 'Material'), show('Solid', 'Solid'), show('Random colours', 'Random'), show('Wireframe', 'Wireframe'), show('MatCap', 'MatCap'), show('Rendered', 'Rendered'), GAP, it('MatCap library…', function () { window.PJMatcapGallery.open(); })]),
        more('Show', [it('Lines on shapes', press('#nav', 'Wire'), { on: pressed(function () { return find('#nav', 'Wire'); }) }), it('Soft shadows in corners', function () { window.PJAO.toggle(); }, { on: function () { return !!window.PJAO && window.PJAO.on; } }), it('Corner shadow settings…', function () { window.PJWiring.openAO(); }),
          it('3D cursor', function () { window.PJCursor.toggleShow(); }, { on: function () { return !!window.PJCursor && window.PJCursor.visible; } }), it('Ghosts of nearby frames', function () { window.__pjOnion('onion'); }, { on: function () { return window.__pjOnionState().onion; } }), it('Path of movement', function () { window.__pjOnion('path'); }, { on: function () { return window.__pjOnionState().path; } }), it('Reference pictures', tap('[data-vpref]'), { on: pressed('[data-vpref]') })]), GAP,
        more('Panels', [it('Scene list', sheet('scene')), it('Properties', sheet('props')), it('Model', sheet('model')), it('Modifiers', sheet('mods')), it('Character', sheet('char')), it('Materials', sheet('materials')), it('Shader nodes', sheet('nodes')), it('Scene options', sheet('world')), it('Pipeline', sheet('pipe')), it('Scripting', sheet('script')), GAP,
          it('Lights', function () { window.__pjSetLight(true); }), it('Keys (dope sheet)', tap('#dopeBtn'), { on: function () { return !!$('#dope.on'); } }), it('Board', tap('#rbOpen')), it('Nerd monitor', function () { window.PJNerd.toggle(); })]),
        it('Recording view', function () { window.PJRecord.toggle(); }, { on: function () { return !!window.PJRecord && window.PJRecord.on; } })
      ];
    },
    Object: function () {
      var S = window.PJSelect || {}, U = window.PJCursor || {}, m = function (l, v) { return it(l, function () { S.setMergeMode(v); }, { radio: 1, on: function () { return S.mergeMode === v; } }); };
      return [
        more('Transform', [it('Move', tap('[data-tool=move]'), { k: 'G' }), it('Rotate', tap('[data-tool=rotate]'), { k: 'R' }), it('Scale', tap('[data-tool=scale]'), { k: 'S' }), GAP, it('Snap to steps', press('#nav', 'Snap'), { on: pressed(function () { return find('#nav', 'Snap'); }) })], { no: needShape }),
        it('Size and sides…', function () { window.PJShapes.open(); }, { no: function () { return !sel() ? 'Pick a shape first' : window.PJShapes.read(sel()) ? '' : 'This one was shaped by hand'; } }), it('Rename…', cmd('rename'), { no: needShape }), GAP,
        it('Join (keeps every edge)', function () { S.join(); }, { k: 'Ctrl J', no: needTwo }), it('Fuse into one skin', function () { S.fuse(); }, { no: needTwo }),
        more('When I sculpt many shapes', [m('Join them', 'join'), m('Fuse them', 'fuse'), m('Leave them apart', 'off')]), GAP,
        more('3D cursor', [it('Place it', function () { U.arm(true); }), it('Move it to my shape', function () { U.toSelected(); }, { no: needShape }), it('Move it to the centre', function () { U.toOrigin(); }, { k: 'Shift C' }), GAP, it('Bring my shape to it', function () { U.selectionToCursor(); }, { no: needShape }), it('Turn the view around it', function () { U.viewCursor(); })]), GAP,
        it('Edit points and faces', function () { window.PJModes.tool('@edit'); }, { k: 'Tab', no: needShape })
      ];
    },
    Mesh: function () {
      return [
        more('Pick', [pt('Points', 'Vert'), pt('Edges', 'Edge'), pt('Faces', 'Face'), GAP, pt('Grow', 'Grow'), pt('Shrink', 'Shrink'), pt('Whole piece', 'Linked'), pt('Loop', 'Loop')]), GAP,
        pt('Extrude', 'Extrude', 'E'), pt('Inset', 'Inset', 'I'), pt('Bevel', 'Bevel', 'Ctrl B'), pt('Loop cut', 'Loop cut', 'Ctrl R'), pt('Poke', 'Poke'), GAP,
        more('Join up', [pt('Join points', 'Join'), pt('Merge', 'Merge'), pt('Weld close points', 'Weld')]),
        more('Split off', [pt('Separate', 'Separate'), pt('Faces to a new shape', 'To object'), it('Copy faces to a new shape', cmd('copyfaces'), { no: e8no('To object') })]),
        more('Tidy', [pt('Smooth'), pt('Flatten'), pt('Make round', 'Sphere'), pt('Flip faces', 'Flip')]),
        more('Mirror', ['X', 'Y', 'Z'].map(function (a) { return pt('Across ' + a, 'Mirror ' + a, '', { on: pressed(function () { return find('#e8', 'Mirror ' + a); }) }); })), GAP,
        it('Back to the whole shape', function () { window.PJModes.tool('@object'); }, { k: 'Tab' })
      ];
    },
    Sculpt: function () {
      var P = window.PJSculptPlus, S = window.PJSelect || {}, m = function (l, v) { return it(l, function () { S.setMergeMode(v); }, { radio: 1, on: function () { return S.mergeMode === v; } }); };
      var op = function (n) { return function () { P.maskOp(n); }; };
      return [
        it('Brush settings', cmd('brush')), it('Same on both sides', cmd('mirror'), { on: function () { return !!(core().brush && core().brush.sym); } }), GAP,
        more('Mask', [it('Mask brush', function () { window.__pjSetMode('sculpt'); P.setBrush('Mask'); }, { k: 'M' }), GAP, it('Clear', op('clear'), { k: 'Alt M', no: needShape }), it('Opposite', op('invert'), { k: 'Ctrl I', no: needShape }), it('Grow', op('grow'), { no: needShape }), it('Shrink', op('shrink'), { no: needShape }), it('Soften', op('smooth'), { no: needShape })]),
        more('Change the whole shape', P.filters.map(function (f) { return it(f, function () { P.meshFilter(f); }, { no: needShape }); })),
        more('Rebuild the clay', P.remeshLevels.map(function (f) { return it(f, function () { P.remesh(f, false); }, { no: needShape }); }).concat([GAP, it('Turn all shapes into one', function () { P.remesh('Medium', true); })])), GAP,
        more('When I sculpt many shapes', [m('Join them', 'join'), m('Fuse them', 'fuse'), m('Leave them apart', 'off')])
      ];
    },
    Learn: function () {
      return [
        it('Quests and XP', function () { window.PJQuest.open(); }), it('Step by step guides', cmd('tutorial')), it('Manual', cmd('guide')), GAP,
        it('All lessons', course()), more('Lessons', [it('Amọ̀Mesh', course('studio'), { k: '20 min' }), it('3D modeling', course('modeling'), { k: '30 min' }), it('Sculpt and retopo', course('sculpt'), { k: '30 min' }), it('Character animation', course('animation'), { k: '35 min' }), it('3D filmmaking', course('film'), { k: '40 min' })]),
        more('Guides', [it('Workflow guide', page('./docs/guide/')), it('Pipeline manual', page('./docs/manual/')), it('Reference pictures guide', page('./docs/references/')), it('Retopo guide', page('./docs/topology/')), it('Google Drive help', function () { window.PJDrive.help(); })]), it('Classes with me', page('./classes/')), GAP,
        it('Welcome screen', function () { window.PJSplash.open(); }), it('Show it when I start', cmd('splash'), { on: function () { try { return localStorage.getItem('pj-splash-off') !== '1'; } catch (e) { return true; } } }), GAP,
        more('About', [it('My story', page('./story/')), it('Privacy policy', page('./privacy/')), it('Terms of service', page('./terms/'))].concat(window.PJOffers && PJOffers.now && PJOffers.now.support ? [GAP, it('Support Amọ̀Mesh', page('./classes/#support'))] : []))
      ];
    }
  };

  /* ---------- the bar ---------- */
  var bar = $('#menuBar'), tops = all('#menuBar>[data-pjm]'), stack = [], cur = null, timer = 0, mac = /Mac|iPhone|iPad/.test(navigator.platform || '');
  function key(k) { return mac ? k.replace(/Ctrl/g, '⌘').replace(/Alt/g, '⌥') : k; }
  function nameOf(b) { return b.dataset.pjm === 'Object' ? (editing() ? 'Mesh' : sculpting() ? 'Sculpt' : 'Object') : b.dataset.pjm; }
  function label() { tops.forEach(function (b) { var n = nameOf(b); if (b.textContent !== n) { b.textContent = n; if (cur === b) close(); } }); }
  function narrow() { return innerWidth < 640; }

  function build(items, depth) {
    var p = document.createElement('div'); p.className = 'pjm'; p.setAttribute('role', 'menu'); fill(p, items, depth); return p;
  }
  function fill(p, items, depth) {
    items.forEach(function (d, i) {
      if (!d) { if (i) { var s = document.createElement('div'); s.className = 'pjm-gap'; s.setAttribute('role', 'separator'); p.append(s); } return; }
      var b = document.createElement('button'), on = d.on ? !!d.on() : null, no = d.no ? d.no() : '', t = document.createElement('span'), m = document.createElement('i');
      b.type = 'button'; b.className = 'pjm-i'; b.tabIndex = -1; b._d = d; b._depth = depth; b.setAttribute('role', on === null ? 'menuitem' : d.radio ? 'menuitemradio' : 'menuitemcheckbox');
      if (on !== null) b.setAttribute('aria-checked', String(on)); m.setAttribute('aria-hidden', 'true'); m.textContent = on ? (d.radio ? '●' : '✓') : ''; t.textContent = d.l; b.append(m, t);
      if (d.k) { var k = document.createElement('kbd'); k.textContent = key(d.k); b.append(k); }
      if (d.sub) { b.setAttribute('aria-haspopup', 'menu'); b.setAttribute('aria-expanded', 'false'); }
      if (no) { b.setAttribute('aria-disabled', 'true'); b.title = no; }
      p.append(b);
    });
  }
  function put(p, x, y, flip) {
    document.body.append(p); p.style.maxHeight = innerHeight - 12 + 'px'; var w = p.offsetWidth, h = p.offsetHeight;
    if (x + w > innerWidth - 6) x = flip != null && flip - w >= 6 ? flip - w : innerWidth - 6 - w;
    p.style.left = Math.max(6, x) + 'px'; p.style.top = Math.max(6, Math.min(y, innerHeight - 6 - h)) + 'px';
  }
  function open(b, focus) {
    close(); label(); cur = b; b.setAttribute('aria-expanded', 'true'); var r = b.getBoundingClientRect(), p = build(MENUS[nameOf(b)](), 0); p.setAttribute('aria-label', nameOf(b));
    stack = [p]; put(p, r.left, r.bottom + 4); if (r.bottom < innerHeight / 2) { p.style.top = r.bottom + 4 + 'px'; p.style.maxHeight = innerHeight - r.bottom - 10 + 'px'; } /* room for a submenu to open underneath on a phone */
    if (focus) first(p); else b.focus({ preventScroll: true });
  }
  function close(back) {
    clearTimeout(timer); stack.forEach(function (p) { p.remove(); }); stack = []; var c = cur; cur = null; if (c) { c.setAttribute('aria-expanded', 'false'); if (back) c.focus({ preventScroll: true }); else if (document.activeElement === c) c.blur(); }
  }
  function cut(depth) { while (stack.length > depth) { var p = stack.pop(); if (p._from) p._from.setAttribute('aria-expanded', 'false'); p.remove(); } }
  function sub(b, focus) {
    if (b.getAttribute('aria-disabled') === 'true') return;
    if (narrow()) { /* opens underneath, and closes its neighbours */
      var was = b._kids; Array.prototype.forEach.call(b.parentNode.children, function (x) { if (x._kids && x !== b) { x._kids.remove(); x._kids = null; x.setAttribute('aria-expanded', 'false'); } });
      if (was) { was.remove(); b._kids = null; b.setAttribute('aria-expanded', 'false'); return; }
      var g = document.createElement('div'); g.className = 'pjm-in'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', b._d.l); fill(g, b._d.sub, b._depth + 1); b.after(g); b._kids = g; b.setAttribute('aria-expanded', 'true');
      if (focus) first(g); (g.lastChild || b).scrollIntoView({ block: 'nearest' }); b.scrollIntoView({ block: 'nearest' }); return;
    }
    if (b.getAttribute('aria-expanded') !== 'true') {
      cut(b._depth + 1); var p = build(b._d.sub, b._depth + 1), r = b.getBoundingClientRect(); p._from = b; p.setAttribute('aria-label', b._d.l); b.setAttribute('aria-expanded', 'true'); stack.push(p); put(p, r.right + 2, r.top - 6, r.left - 2);
    }
    if (focus) first(stack[b._depth + 1]);
  }
  function first(p) { var b = p && p.querySelector('.pjm-i'); if (b) b.focus({ preventScroll: true }); }
  function run(b) {
    var d = b._d; if (b.getAttribute('aria-disabled') === 'true') { say(b.title); return; } if (d.sub) return sub(b, false);
    close(); setTimeout(function () { try { d.run(); } catch (e) { console.error('[menu] ' + d.l, e); say('That did not work. Try again.'); } }, 0);
  }
  function itemsIn(p) { return Array.prototype.slice.call(p.querySelectorAll('.pjm-i')); }
  function step(n) { var i = tops.indexOf(cur); open(tops[(i + n + tops.length) % tops.length], true); }

  /* Presses on the bar are taken before other tools see them: an open sheet closes on an outside tap and would move the bar mid-tap. */
  var down = null;
  addEventListener('pointerdown', function (e) {
    var b = e.target.closest && e.target.closest('[data-pjm]'), inside = e.target.closest && e.target.closest('.pjm');
    if (b) { e.stopImmediatePropagation(); if (window.PJQuest && window.PJQuest.arm) window.PJQuest.arm(); if (e.pointerType === 'mouse') { e.preventDefault(); if (e.button === 0) { if (cur === b) close(); else open(b); } } else down = [b, e.clientX, e.clientY]; return; }
    down = null; if (inside) { e.stopImmediatePropagation(); return; } if (cur) close();
  }, true);
  addEventListener('pointerup', function (e) { if (!down) return; var d = down; down = null; e.stopImmediatePropagation(); if (Math.hypot(e.clientX - d[1], e.clientY - d[2]) < 12) { if (cur === d[0]) close(); else open(d[0]); } }, true);
  addEventListener('pointercancel', function () { down = null; }, true);
  tops.forEach(function (b) {
    b.setAttribute('aria-haspopup', 'menu'); b.setAttribute('aria-expanded', 'false');
    b.addEventListener('click', function (e) { if (!e.detail) { if (cur === b) close(true); else open(b, true); } }); /* Enter, Space and screen readers */
    b.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse' && cur && cur !== b) open(b); });
  });
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('.pjm-i'); if (b) { e.stopPropagation(); run(b); } }, true);
  /* hovering: a short wait before switching, longer when a submenu is open so the pointer can cut the corner to reach it */
  document.addEventListener('pointerover', function (e) {
    if (e.pointerType !== 'mouse' || !cur || narrow()) return; var b = e.target.closest && e.target.closest('.pjm-i'); if (!b) return;
    clearTimeout(timer); b.focus({ preventScroll: true }); var deeper = stack.length > b._depth + 1; if (b.getAttribute('aria-expanded') === 'true') return;
    timer = setTimeout(function () { if (!b.isConnected) return; cut(b._depth + 1); if (b._d.sub) sub(b, false); }, deeper ? 260 : 90);
  });
  addEventListener('keydown', function (e) {
    if (!cur) return; var k = e.key, a = document.activeElement, item = a && a.classList && a.classList.contains('pjm-i') ? a : null, p = item ? item.closest('.pjm') : stack[0], L = itemsIn(p), i = L.indexOf(item);
    if (k === 'Shift' || k === 'Control' || k === 'Alt' || k === 'Meta') return; if (e.ctrlKey || e.metaKey) { close(); return; }
    e.stopImmediatePropagation(); if (k !== 'F5' && k !== 'F12') e.preventDefault();
    var go = function (b) { if (b) { b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'nearest' }); } };
    if (k === 'ArrowDown') go(L[(i + 1) % L.length]); else if (k === 'ArrowUp') go(L[(i - 1 + L.length) % L.length]); else if (k === 'Home') go(L[0]); else if (k === 'End') go(L[L.length - 1]);
    else if (k === 'ArrowRight') { if (item && item._d.sub && item.getAttribute('aria-disabled') !== 'true') sub(item, true); else step(1); }
    else if (k === 'ArrowLeft' || k === 'Escape') { if (stack.length > 1 && p !== stack[0]) { var f = p._from; cut(stack.indexOf(p)); go(f); } else if (k === 'Escape') close(true); else step(-1); }
    else if (k === 'Enter' || k === ' ') { if (!item) first(stack[0]); else if (item._d.sub) sub(item, true); else run(item); }
    else if (k === 'Tab') close(true);
    else if (k.length === 1) { var n = L.slice(i + 1).concat(L.slice(0, i + 1)).filter(function (b) { return b._d.l.toLowerCase()[0] === k.toLowerCase(); })[0]; go(n); }
  }, true);
  var wide = innerWidth; addEventListener('resize', function () { if (innerWidth !== wide) { wide = innerWidth; close(); } }); addEventListener('blur', function () { if (cur && !document.hasFocus()) close(); });

  var css = document.createElement('style');
  css.textContent = '.pjm{position:fixed;z-index:10030;box-sizing:border-box;min-width:216px;max-width:min(340px,calc(100vw - 12px));padding:6px;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;border:1px solid var(--line);border-radius:12px;background:var(--panel);color:var(--ink);box-shadow:0 10px 28px rgba(0,0,0,.28);font:500 13.5px/1.3 Inter,system-ui,sans-serif}' +
    '.pjm .pjm-i{display:flex!important;align-items:center;gap:8px;box-sizing:border-box;width:100%!important;min-height:32px!important;margin:0;padding:5px 10px 5px 6px!important;border:0!important;border-radius:7px!important;background:transparent!important;color:inherit!important;font:inherit!important;text-align:left;white-space:normal;box-shadow:none!important;cursor:default}' +
    '.pjm .pjm-i i{flex:none;width:16px;font-style:normal;font-size:12px;text-align:center}.pjm .pjm-i[aria-checked=true] i{color:var(--acc)}.pjm .pjm-i span{flex:1;min-width:0}.pjm .pjm-i kbd{flex:none;margin-left:14px;padding:0;border:0;background:none;color:var(--mut);font:500 12px Inter,system-ui,sans-serif}' +
    '.pjm .pjm-i[aria-haspopup]::after{content:"";flex:none;width:7px;height:7px;margin:0 3px 0 10px;border:solid currentColor;border-width:1.8px 1.8px 0 0;transform:rotate(45deg);opacity:.7}' +
    '.pjm .pjm-i:focus,.pjm .pjm-i[aria-expanded=true]{outline:none!important;background:var(--acc)!important;color:var(--accink)!important}.pjm .pjm-i:focus kbd,.pjm .pjm-i:focus i,.pjm .pjm-i[aria-expanded=true] i{color:inherit!important}' +
    '.pjm .pjm-i[aria-disabled=true]{color:var(--mut)!important;opacity:.62}.pjm .pjm-i[aria-disabled=true]:focus{background:rgba(128,140,170,.2)!important}.pjm-gap{height:11px}' +
    '.pjm-in{margin:2px 0 6px 14px;padding:4px;border-radius:10px;background:rgba(128,140,170,.14)}' +
    '@media(pointer:coarse){.pjm .pjm-i{min-height:44px!important;font-size:15px!important}}@media(max-width:639px){.pjm{min-width:min(290px,calc(100vw - 12px))}.pjm .pjm-i[aria-haspopup]::after{transform:translateY(-2px) rotate(135deg)}.pjm .pjm-i[aria-expanded=true]::after{transform:translateY(2px) rotate(-45deg)}.pjm .pjm-i kbd{display:none}}' +
    '#menuBar>[data-pjm]{touch-action:pan-x}';
  document.head.append(css);

  function watch() { label(); new MutationObserver(label).observe(document.body, { attributes: true, attributeFilter: ['data-ws'] }); var m = $('#pjModeBtn'); if (m) new MutationObserver(label).observe(m, { childList: true, characterData: true, subtree: true }); }
  if (document.readyState === 'complete') watch(); else addEventListener('load', function () { setTimeout(watch, 300); });

  /* the usual 3D words for entries that have a plainer name here, so search finds both */
  var ALSO = {
    'Rebuild the clay': 'voxel remesh', 'Turn all shapes into one': 'merge boolean union', 'Change the whole shape': 'mesh filter', 'Opposite': 'invert inverse', 'None': 'deselect', 'Soften': 'smooth blur', 'Mask brush': 'paint mask',
    'Zoom to what I picked': 'frame selected focus fit', 'Go home': 'reset view', 'Look from': 'viewpoint camera angle', 'Flat (orthographic)': 'ortho', 'Split the screen': 'viewport layout quad', 'Display': 'shading', 'Soft shadows in corners': 'ambient occlusion ao', 'Corner shadow settings…': 'ambient occlusion ao',
    'Lines on shapes': 'wireframe overlay', 'Ghosts of nearby frames': 'onion skin', 'Path of movement': 'motion path', 'Reference pictures': 'reference images refs', 'Scene list': 'outliner', 'Lights': 'lighting', 'Fuse into one skin': 'merge boolean union', 'Join (keeps every edge)': 'merge combine objects', 'When I sculpt many shapes': 'merge',
    'Snap to steps': 'grid snapping', 'Move': 'translate grab', 'Points': 'vertex vertices vert', 'Whole piece': 'linked island', 'Merge': 'collapse', 'Weld close points': 'merge by distance remove doubles', 'Make round': 'to sphere', 'Flip faces': 'flip normals', 'Mirror': 'symmetry', 'Same on both sides': 'symmetry mirror',
    'Edit points and faces': 'edit mode', 'Back to the whole shape': 'object mode', 'Mesh': 'primitive', 'Lens…': 'focal length fov', 'Scripting': 'python script', 'Picture': 'render image png photo', 'Video': 'render animation mp4', '3D print (.stl)': 'printing', 'Manual': 'help docs', 'Welcome screen': 'splash', 'Show it when I start': 'splash welcome'
  };
  /* every command, flat, for the search box and the tests: [menu, "Export › GLB (.glb)", run, other words] */
  function commands() {
    var out = []; Object.keys(MENUS).forEach(function (m) { (function walk(L, path, also) { L.forEach(function (d) { if (!d) return; var w = also + ' ' + (ALSO[d.l] || ''); if (d.sub) walk(d.sub, path + d.l + ' › ', w); else out.push([m, path + d.l, function () { var no = d.no ? d.no() : ''; if (no) say(no); else d.run(); }, w.trim()]); }); })(MENUS[m](), '', ''); }); return out;
  }
  window.PJMenus = { open: function (n) { var b = tops.filter(function (t) { return nameOf(t) === n || t.dataset.pjm === n; })[0]; if (b) open(b); }, close: function () { close(); }, commands: commands, get isOpen() { return !!cur; } };
})();
