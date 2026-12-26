/* PJ Studio: paths, and copies that follow them.
   A path is a smooth line through dots. Pick a path and its dots appear in the 3D view: drag one to bend it. Paths can be a circle, a
   straight line, a loose curve, or drawn with a finger, on the floor or right on top of a shape.
   Also here: the Array card (In a line, Around a circle, Along a path) and the dock that keeps the bars over the view from covering each other. */
(function () {
  'use strict';
  var C = window.__pjCore; if (!C) return;
  var T = C.THREE, $ = function (s) { return document.querySelector(s); }, main = $('#main') || document.body;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(text, fn, title) { var b = el('button', '', text); b.type = 'button'; if (title) { b.title = title; b.setAttribute('aria-label', title); } b.onclick = fn; return b; }

  var css = el('style'); css.textContent =
    '#pjBars{position:absolute;z-index:30;left:6px;right:6px;bottom:6px;display:flex;flex-wrap:wrap;gap:6px;pointer-events:none}#pjBars>*{pointer-events:auto}#pjBars #pjXf{position:static;flex:1 1 100%}#pjBars.short{display:none}' +
    '@media(max-width:430px){#pjBars{gap:4px}.pjBar button{padding:0 8px!important}#pjXf{gap:4px!important}#pjXf:not(.none) .nm,#pjXf .u{display:none}#pjXf .num{width:62px!important;padding:0 6px!important}#pjXf .go{padding:0 8px!important}#pjXf .prs{flex:1 1 70%!important}#pjXf .no{order:10}}' +
    '#main #pjRefStrip{bottom:calc(8px + var(--pj-bars,0px))}' +
    '.pjBar{display:flex;flex-wrap:wrap;align-items:center;gap:5px;padding:5px;border-radius:14px;background:color-mix(in srgb,var(--panel,#262850) 94%,transparent);color:var(--ink,#eee);box-shadow:0 6px 24px rgba(0,0,0,.35);font:13px Inter,system-ui,sans-serif;align-self:flex-start;max-width:100%}.pjBar[hidden]{display:none}' +
    '.pjBar button{min-height:44px;min-width:44px;padding:0 12px;border:0;border-radius:10px;background:rgba(127,127,170,.2);color:inherit;font:inherit;font-weight:600}.pjBar button:disabled{opacity:.45}.pjBar span{padding:0 6px}.pjBar .go{background:var(--acc,#E2693A);color:var(--accink,#fff)}' +
    '#pjDots{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:7}#pjDots button{position:absolute;left:0;top:0;width:40px;height:40px;margin:-20px 0 0 -20px;padding:0;border:0;background:none;pointer-events:auto;touch-action:none;cursor:grab}' +
    '#pjDots button::after{content:"";position:absolute;inset:12px;border-radius:50%;background:#fff;box-shadow:0 0 0 3px #17162a}#pjDots button[aria-pressed=true]::after{inset:9px;background:var(--acc,#E2693A)}' +
    '#pjDraw{position:absolute;inset:0;z-index:28;touch-action:none;cursor:crosshair}#pjDraw svg{width:100%;height:100%;display:block}#pjDraw path{fill:none;stroke:var(--acc,#E2693A);stroke-width:5;stroke-linecap:round;stroke-linejoin:round}' +
    '.pjCount{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:6px}.pjCount input{width:76px;min-height:44px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font:inherit;text-align:center}.pjCount button{min-height:44px;min-width:44px}';
  document.head.appendChild(css);
  var bars = el('div'); bars.id = 'pjBars'; main.appendChild(bars);
  var ro = window.ResizeObserver && new ResizeObserver(function () { bars.classList.toggle('short', main.clientHeight < 230); /* a panel has taken the view: leave what is left of it clear */ main.style.setProperty('--pj-bars', bars.offsetHeight + 'px'); }); if (ro) { ro.observe(bars); ro.observe(main); }

  /* ---------- the dots ---------- */
  var layer = el('div'); layer.id = 'pjDots'; main.appendChild(layer);
  var dots = [], pick = -1, bar = null, drag = null, V = new T.Vector3();
  function path() { var m = C.sel; return m && m.visible && C.mode === 'object' && !C.sculpting && C.tool !== 'sculpt' && m.userData.kind === 'Curve' && m.userData.curvePoints && C.objs.indexOf(m) >= 0 ? m : null; }
  function redraw(m) { C.updateCurve(m); }
  function done(m) { C.select(m); }
  function makeDot(i) {
    var b = el('button'); b.type = 'button'; b.setAttribute('aria-label', 'Dot ' + (i + 1) + ' of the path');
    b.addEventListener('pointerdown', function (e) {
      var m = path(); if (!m || !e.isPrimary) return; e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch (x) { }
      pick = i; var w = m.localToWorld(new T.Vector3().fromArray(m.userData.curvePoints[i])), n = C.cam.getWorldDirection(new T.Vector3()), a = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)], k = a.indexOf(Math.max(a[0], a[1], a[2]));
      /* slide in the flat plane you are mostly facing: the floor from above, upright from the front or the side */
      drag = { m: m, i: i, x: e.clientX, y: e.clientY, on: false, pl: new T.Plane().setFromNormalAndCoplanarPoint(new T.Vector3(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0), w), off: null, w: w };
      C.ray.setFromCamera(C.nd(e), C.cam); var h = C.ray.ray.intersectPlane(drag.pl, new T.Vector3()); drag.off = h ? w.clone().sub(h) : new T.Vector3(); sync();
    });
    b.addEventListener('pointermove', function (e) {
      if (!drag || drag.i !== i) return; if (!drag.on) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return; drag.on = true; C.pushHistory('Bend path'); }
      C.ray.setFromCamera(C.nd(e), C.cam); var h = C.ray.ray.intersectPlane(drag.pl, new T.Vector3()); if (!h) return;
      drag.m.userData.curvePoints[i] = drag.m.worldToLocal(h.add(drag.off)).toArray(); redraw(drag.m);
    });
    var end = function () { if (!drag) return; var d = drag; drag = null; if (d.on) done(d.m); sync(); };
    b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
    b.addEventListener('click', function (e) { e.stopPropagation(); });
    layer.appendChild(b); return b;
  }
  var showing = null, sig = '';
  function place() {
    var m = path(), n = m ? m.userData.curvePoints.length : 0;
    if (m !== showing) { showing = m; if (!drag) pick = -1; sig = ''; }
    while (dots.length < n) dots.push(makeDot(dots.length));
    for (var i = 0; i < dots.length; i++) if (dots[i].hidden !== i >= n) dots[i].hidden = i >= n;
    var now = m ? n + '|' + pick + '|' + m.userData.curveClosed : ''; if (now !== sig || (bar && bar.hidden === !!m)) { sig = now; sync(); }
    if (!m) return;
    var r = C.cv.getBoundingClientRect(), o = main.getBoundingClientRect(); m.updateWorldMatrix(true, false);
    for (i = 0; i < n; i++) {
      V.fromArray(m.userData.curvePoints[i]); m.localToWorld(V).project(C.cam); var out = V.z > 1 || V.z < -1;
      dots[i].style.transform = 'translate(' + (out ? -99 : r.left - o.left + (V.x + 1) / 2 * r.width) + 'px,' + (out ? -99 : r.top - o.top + (1 - V.y) / 2 * r.height) + 'px)';
    }
  }
  (function loop() { requestAnimationFrame(loop); if (showing || C.sel) place(); else if (bar && !bar.hidden) place(); })();
  function edit(label, f) { var m = path(); if (!m) return; C.pushHistory(label); f(m.userData.curvePoints, m); redraw(m); done(m); sig = ''; }
  function addDot() {
    edit('Add dot', function (p, m) {
      var n = p.length, i = pick < 0 ? n - 1 : Math.min(pick, n - 1), c = m.userData.curveClosed;
      if (i === n - 1 && !c) { var a = p[n - 1], b = p[n - 2]; p.push(a.map(function (x, k) { return x + (x - b[k]) * .6; })); pick = n; return; }
      var crv = new T.CatmullRomCurve3(p.map(function (v) { return new T.Vector3().fromArray(v); }), c, 'centripetal');
      p.splice(i + 1, 0, crv.getPoint((i + .5) / (c ? n : n - 1)).toArray()); pick = i + 1;
    });
  }
  function cutDot() { var m = path(); if (m && m.userData.curvePoints.length <= 2) { C.toast('A path needs at least two dots'); return; } edit('Remove dot', function (p) { p.splice(pick < 0 ? p.length - 1 : pick, 1); pick = -1; }); }
  function join() { edit('Join path', function (p, m) { m.userData.curveClosed = !m.userData.curveClosed; }); }
  function sync() {
    if (!bar) {
      bar = el('div', 'pjBar'); bar.id = 'pjPathBar'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Path');
      bar.append(btn('Add dot', addDot), btn('Remove dot', cutDot), btn('Join ends', join)); bars.insertBefore(bar, bars.firstChild);
    }
    var m = path(); bar.hidden = !m || !!drawing; if (!m) return;
    bar.children[2].textContent = m.userData.curveClosed ? 'Open loop' : 'Join ends';
    dots.forEach(function (b, i) { b.setAttribute('aria-pressed', String(i === pick)); });
  }

  /* ---------- making paths ---------- */
  function line() { return C.makeCurve([[-1, 0, 0], [1, 0, 0]], false, 'Line path'); }
  function curve() { return C.makeCurve([[-1, 0, 0], [-.4, 0, .6], [.4, 0, -.6], [1, 0, 0]], false, 'Path'); }
  function circle() { return window.PJShapes.create('Circle path'); }
  var drawing = null;
  function thin(p, max) { /* keep the dots that carry the shape, drop the rest */
    var L = 0; for (var i = 1; i < p.length; i++) L += p[i].distanceTo(p[i - 1]);
    var run = function (a, b, e, out) { var ab = p[b].clone().sub(p[a]), l2 = ab.lengthSq(), k = -1, best = e; for (var i = a + 1; i < b; i++) { var t = l2 ? Math.max(0, Math.min(1, p[i].clone().sub(p[a]).dot(ab) / l2)) : 0, d = p[i].distanceTo(p[a].clone().addScaledVector(ab, t)); if (d > best) { best = d; k = i; } } if (k > 0) { run(a, k, e, out); out.push(k); run(k, b, e, out); } };
    for (var e = L * .012; ; e *= 1.35) { var out = [0]; run(0, p.length - 1, e, out); out.push(p.length - 1); if (out.length <= max) return { pts: out.map(function (i) { return p[i]; }), len: L }; }
  }
  function draw() {
    if (drawing) return stop();
    drawing = el('div'); drawing.id = 'pjDraw'; drawing.innerHTML = '<svg aria-hidden="true"><path/></svg>'; main.appendChild(drawing);
    var tip = el('div', 'pjBar'); tip.append(el('span', '', 'Draw your path with one finger. End where you began to make a loop.'), btn('Cancel', stop)); bars.appendChild(tip); drawing.tip = tip; sync();
    var pts = null, d = '', pl = null, targets = C.objs.filter(function (o) { return o.visible && o.userData.kind !== 'Curve'; });
    var n = C.cam.getWorldDirection(new T.Vector3()), a = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)], k = a.indexOf(Math.max(a[0], a[1], a[2])), N = new T.Vector3(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0);
    pl = new T.Plane().setFromNormalAndCoplanarPoint(N, k === 1 ? new T.Vector3() : C.orb.t);
    var at = function (e) {
      C.ray.setFromCamera(C.nd(e), C.cam); var h = C.ray.intersectObjects(targets, false)[0];
      if (h) { var q = h.point.clone(); if (h.face) q.addScaledVector(h.face.normal.clone().transformDirection(h.object.matrixWorld), h.face.normal.clone().transformDirection(h.object.matrixWorld).dot(C.ray.ray.direction) > 0 ? -.02 : .02); return q; }
      return C.ray.ray.intersectPlane(pl, new T.Vector3());
    };
    var put = function (e) { var q = at(e), o = drawing.getBoundingClientRect(); d += (d ? 'L' : 'M') + (e.clientX - o.left).toFixed(1) + ' ' + (e.clientY - o.top).toFixed(1); drawing.querySelector('path').setAttribute('d', d); if (q && (!pts.length || q.distanceTo(pts[pts.length - 1]) > 1e-3)) pts.push(q); };
    drawing.addEventListener('pointerdown', function (e) { if (!e.isPrimary) return; e.preventDefault(); e.stopPropagation(); try { drawing.setPointerCapture(e.pointerId); } catch (x) { } pts = []; d = ''; put(e); });
    drawing.addEventListener('pointermove', function (e) { if (pts && e.isPrimary) put(e); });
    drawing.addEventListener('pointercancel', function () { pts = null; });
    drawing.addEventListener('pointerup', function (e) {
      if (!pts || !e.isPrimary) return; var p = pts; pts = null; if (p.length < 3) { C.toast('Too short. Draw a longer line.'); d = ''; return; }
      var r = thin(p, 16), q = r.pts, loop = q.length > 3 && p[0].distanceTo(p[p.length - 1]) < r.len * .08; if (loop) q.pop();
      var c = new T.Vector3(); q.forEach(function (v) { c.add(v); }); c.divideScalar(q.length); stop();
      var m = C.makeCurve(q.map(function (v) { return v.clone().sub(c).toArray(); }), loop, 'Drawn path'); m.position.copy(c); C.select(m); C.toast('Path ready. Drag its dots to change it.');
    });
  }
  function stop() { if (!drawing) return; drawing.tip.remove(); drawing.remove(); drawing = null; sync(); }
  addEventListener('keydown', function (e) { if (e.key === 'Escape' && drawing) stop(); });

  /* path part of Properties */
  function props(p, m) {
    var u = m.userData, h = el('div', 'grp', 'Path'); p.appendChild(h);
    var f = el('label', 'fld'), r = el('input'), o = el('output'); r.type = 'range'; r.min = .005; r.max = .5; r.step = .005; r.value = u.curveR || .025; r.dataset.def = .025; o.textContent = (+r.value).toFixed(3);
    r.addEventListener('pointerdown', function () { C.pushHistory('Path thickness'); }); r.oninput = function () { u.curveR = +r.value; o.textContent = (+r.value).toFixed(3); redraw(m); };
    f.append(el('span', '', 'Thickness'), r, o); p.appendChild(f);
    p.appendChild(el('div', 'empty', 'Drag the dots in the 3D view to bend it. To hide a path that only guides copies, close its eye in the scene list; the copies stay.'));
  }

  /* ---------- the Array card ---------- */
  var KINDS = [['line', 'In a line'], ['round', 'Around a circle'], ['path', 'Along a path']];
  function arrayCard(c, o, d, A) {
    var kd = d.kd || 'line', set = function (label, f) { return function () { A.pushHistory(label); f(); A.drawMods(); }; };
    var g = el('div', 'btns'); g.style.marginTop = '4px';
    KINDS.forEach(function (k) {
      g.append(A.mkb(k[1], set('Array kind', function () {
        d.kd = k[0]; if (d.ax == null) d.ax = -1; if (d.al == null) d.al = 1; if (d.fa == null) d.fa = 360; if (d.rr == null) d.rr = 1; if (d.st == null) d.st = 0; if (d.tg == null) { d.tg = ''; d.tn = ''; }
        if (k[0] !== 'line' && d.n < 4) d.n = 12;
        if (k[0] === 'path') { var t = A.mirTarget(o, d); if (t && !fits(t, A)) { d.tg = ''; d.tn = ''; } var can = A.objs.filter(function (x) { return x !== o && fits(x, A); }); if (!d.tg && can.length === 1) { d.tg = can[0].uuid; d.tn = can[0].name; } }
      }), 'pill' + (kd === k[0] ? ' pri' : '')));
    }); c.append(g);
    /* count: tap to step, type any number, or take a common one */
    var w = el('div', 'pjCount'), num = el('input'); num.type = 'number'; num.inputMode = 'numeric'; num.min = 1; num.max = 500; num.value = d.n; num.setAttribute('aria-label', 'How many copies');
    var to = function (n) { n = Math.max(1, Math.min(500, Math.round(+n) || 1)); if (n === d.n) { num.value = n; return; } A.pushHistory('Array count'); d.n = n; num.value = n; later(); };
    num.onchange = function () { to(num.value); };
    w.append(el('span', '', 'Copies'), A.mkb('−', function () { to(d.n - 1); }, 'mini'), num, A.mkb('+', function () { to(d.n + 1); }, 'mini')); w.children[1].setAttribute('aria-label', 'One less copy'); w.children[3].setAttribute('aria-label', 'One more copy');
    [8, 12, 16, 24, 32, 48].forEach(function (n) { w.append(A.mkb(String(n), function () { to(n); }, 'mini')); }); c.append(w);
    var hint = el('div', 'empty'); hint.style.padding = '4px 0 0';
    var t = kd === 'line' ? null : A.mirTarget(o, d), say = function () {
      var s = '';
      if (kd === 'round') s = t ? (near(o, d, A) ? o.name + ' is sitting right in the middle, so the copies pile up. Move it out to the edge.' : 'Place one, and the rest go around the middle of ' + t.name + '.') : 'Pick a shape to go around, or use Distance to make a ring in open space.';
      if (kd === 'path') s = t ? 'Spread evenly along ' + t.name + '. Turn the first one how you like; the others follow the bends.' : 'Pick a path, or a torus to follow its ring. No path yet? Add one from Add, Path.';
      if (d.sh && d.sh < d.n) s += ' Showing ' + d.sh + ' of ' + d.n + ' while you work, to keep your device fast. Pictures and exports get them all.';
      hint.textContent = s; hint.hidden = !s;
    }, later = function () { setTimeout(function () { if (hint.isConnected) say(); }, 420); };
    if (kd === 'line') { A.S('Offset X', -4, 4, .05, 'dx'); A.S('Offset Y', -4, 4, .05, 'dy'); A.S('Offset Z', -4, 4, .05, 'dz'); say(); c.append(hint); later(); return; }
    var f = el('label', 'fld'), se = el('select'); f.append(el('span', '', kd === 'path' ? 'Follow' : 'Around')); se.setAttribute('aria-label', kd === 'path' ? 'Path to follow' : 'Shape to go around');
    se.style.cssText = 'min-width:0;width:100%;min-height:44px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font:inherit;padding:0 6px';
    var o0 = el('option', '', kd === 'path' ? 'Pick a path' : 'Open space'); o0.value = ''; se.append(o0);
    A.objs.forEach(function (x) { if (x === o || (kd === 'path' && !fits(x, A))) return; var op = el('option', '', x.name); op.value = x.uuid; se.append(op); });
    se.value = t ? t.uuid : ''; se.onchange = set('Array target', function () { var x = A.objs.find(function (q) { return q.uuid === se.value; }); d.tg = x ? x.uuid : ''; d.tn = x ? x.name : ''; });
    f.append(se, A.mkb(A.picking() ? '…' : 'Pick', A.pick, 'mini')); c.append(f);
    if (kd === 'round') {
      if (!t) A.S('Distance', 0, 4, .05, 'rr');
      A.S('How far round', 10, 360, 5, 'fa');
      var ax = el('div', 'btns'); ax.style.marginTop = '4px'; ax.append(el('span', 'empty', 'Turn about')); [['Auto', -1], ['X', 0], ['Y', 1], ['Z', 2]].forEach(function (a) { ax.append(A.mkb(a[0], set('Array axis', function () { d.ax = a[1]; }), 'pill' + ((d.ax == null ? -1 : d.ax) === a[1] ? ' pri' : ''))); }); c.append(ax);
      if (t && A.ringOf(t)) { var b = el('div', 'btns'); b.style.marginTop = '4px'; b.append(A.mkb('Put it on the ring', function () { A.pushHistory('Put on ring'); toRing(o, t, A); C.select(o); A.drawMods(); }, 'pill')); c.append(b); }
    } else {
      A.S('Start', 0, .99, .01, 'st');
      var tb = el('div', 'btns'); tb.style.marginTop = '4px'; tb.append(A.mkb(d.al ? 'Turns with the path: on' : 'Turns with the path: off', set('Array turn', function () { d.al = d.al ? 0 : 1; }), 'pill' + (d.al ? ' pri' : ''))); c.append(tb);
    }
    say(); c.append(hint); later();
  }
  function fits(x, A) { return x.userData.kind === 'Curve' ? !!x.userData.curvePoints : !!A.ringOf(x); }
  function near(o, d, A) { var p = A.pinOf(o, d), q = new T.Vector3().setFromMatrixPosition(o.matrixWorld).sub(p.C); q.addScaledVector(p.N, -q.dot(p.N)); var b = new T.Box3().setFromObject(p.t).getSize(new T.Vector3()).length(); return q.length() < b * .01; }
  function toRing(o, t, A) {
    t.updateWorldMatrix(true, false); var w = new T.Vector3().setFromMatrixPosition(o.matrixWorld), best = null, bd = 1e9;
    A.ringOf(t).forEach(function (v) { t.localToWorld(v); var d = v.distanceTo(w); if (d < bd - 1e-6) { bd = d; best = v; } });
    if (o.parent) o.parent.worldToLocal(best); o.position.copy(best);
  }

  /* ---------- Add ---------- */
  var MAKE = { 'Path': curve, 'Circle path': circle, 'Line path': line, 'Draw a path': draw };
  function hook() {
    var add = $('#add'); if (!add || add.querySelector('[data-pj-path]')) return;
    var old = Array.prototype.find.call(add.querySelectorAll('button'), function (b) { return b.textContent.trim() === 'Curve'; });
    Object.keys(MAKE).forEach(function (k) { var b = btn(k, function () { add.classList.remove('on'); var a = $('#addb'); if (a) a.setAttribute('aria-expanded', 'false'); MAKE[k](); }); b.dataset.pjPath = '1'; if (old) add.insertBefore(b, old); else add.appendChild(b); });
    if (old) old.remove();
  }
  hook(); addEventListener('load', function () { setTimeout(hook, 200); });
  window.PJPaths = { bars: bars, circle: circle, line: line, curve: curve, draw: draw, stop: stop, props: props, arrayCard: arrayCard, addDot: addDot, cutDot: cutDot, join: join, state: function () { return { pick: pick, dots: showing ? showing.userData.curvePoints.length : 0, drawing: !!drawing }; } };
})();
