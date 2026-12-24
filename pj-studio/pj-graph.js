/* P & J Studio: curve editor.
   Drag the grip to make it taller. Drag the ruler to scrub, drag empty space to pan, wheel or pinch to zoom, drag a point to change it.
   The curves are drawn through the same ease() the timeline plays, so what you see is what moves.
   Shows the selected object's keys, or the current joint's rotation while posing a rig. Pure maths on top (tested in Node). */
(function (root) {
  'use strict';
  var M = {
    RULER: 20, SPAN: 4,
    /* view {f0,f1,v0,v1} in a w by h box <-> pixels */
    X: function (v, w, f) { return (f - v.f0) / (v.f1 - v.f0) * w; },
    Y: function (v, h, y) { return h - (y - v.v0) / (v.v1 - v.v0) * (h - M.RULER); },
    F: function (v, w, x) { return v.f0 + x / w * (v.f1 - v.f0); },
    V: function (v, h, y) { return v.v0 + (h - y) / (h - M.RULER) * (v.v1 - v.v0); },
    fit: function (keys, get, max, show) {
      var fs = keys.map(function (k) { return k.f; }), vs = [];
      keys.forEach(function (k) { get(k).forEach(function (v, i) { if (!show || show[i]) vs.push(v); }); });
      if (!vs.length) return { f0: 0, f1: max, v0: -1, v1: 1 };
      var a = Math.min.apply(0, fs), b = Math.max.apply(0, fs), lo = Math.min.apply(0, vs), hi = Math.max.apply(0, vs);
      if (b - a < M.SPAN) { a = 0; b = max; } if (hi - lo < 1e-3) { lo -= .5; hi += .5; }
      var pf = (b - a) * .06, pv = (hi - lo) * .15; return { f0: a - pf, f1: b + pf, v0: lo - pv, v1: hi + pv };
    },
    zoom: function (v, f, y, kx, ky) {
      var w = (v.f1 - v.f0) * kx, h = (v.v1 - v.v0) * ky;
      if (w < M.SPAN || w > 2000) kx = 1; if (h < 1e-3 || h > 1e5) ky = 1;
      return { f0: f + (v.f0 - f) * kx, f1: f + (v.f1 - f) * kx, v0: y + (v.v0 - y) * ky, v1: y + (v.v1 - y) * ky };
    },
    step: function (span, n) { var r = span / n, p = Math.pow(10, Math.floor(Math.log10(r))), q = r / p; return (q > 5 ? 10 : q > 2 ? 5 : q > 1 ? 2 : 1) * p; },
    clampH: function (h, room) { return Math.round(Math.max(60, Math.min(h, Math.max(60, room)))); }
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = M; return; }

  var A, box, cv, view = null, prop = 'p', show = [1, 1, 1], pick = null, src = '', running = false, H = 0, ptr = {}, act = null;
  var COL = ['#ff6b70', '#4cc38a', '#6ea8ff'], EASE = [['S', 'Smooth'], ['L', 'Straight'], ['C', 'Hold'], ['I', 'Start slow'], ['O', 'End slow'], ['B', 'Overshoot'], ['E', 'Springy'], ['U', 'Bounce'], ['X', 'Snap']];
  function mk(t, c, txt) { var e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; if (t === 'button') e.type = 'button'; return e; }
  function data() {
    var rig = A.rig(), j = A.joint();
    if (A.pose() && rig && rig.keys.length && j) return { id: 'j' + j, name: j, keys: rig.keys, rot: true, get: function (k) { return k.j[j] || (k.j[j] = [0, 0, 0]); } };
    var o = A.sel(); if (!o) return { id: '', name: '', keys: [], get: function () { return [0, 0, 0]; } };
    return { id: o.uuid + prop, name: o.name, keys: o.userData.keys || [], rot: prop === 'r', get: function (k) { return k[prop]; } };
  }
  function fit() { var d = data(); view = M.fit(d.keys, d.get, A.max(), show); }
  /* the curves may only take height the 3D view can give up: the view keeps its own minimum */
  function room() { var m = document.querySelector('#main'), v = m ? m.getBoundingClientRect().height : 0; return box.hidden || !v ? Math.max(60, innerHeight * .5) : Math.max(60, cv.clientHeight + v - (innerHeight < 520 ? 92 : 156) - spill()); }
  function spill() { var s = document.getElementById('shell'), t = document.getElementById('tl'); if (!s || !t) return 0; var r = t.getBoundingClientRect(); return Math.max(0, cv.getBoundingClientRect().bottom - r.top + 8, r.bottom - innerHeight + 2); }
  function setH(h, save) { H = M.clampH(h, room()); cv.style.setProperty('height', H + 'px', 'important'); if (save) { try { localStorage.setItem('pjGraphH', H); } catch (e) {} } dispatchEvent(new Event('resize')); }
  function build() {
    if (box) return true; box = document.querySelector('#graph'); A = window.__pjGraph; if (!box || !A) { box = null; return false; }
    var st = mk('style'); st.textContent = '#graph .gg{height:24px;margin:-4px 0 0;display:grid;place-items:center;cursor:ns-resize;touch-action:none}#graph .gg::after{content:"";width:46px;height:5px;border-radius:9px;background:var(--mut)}#graph .gg:focus-visible{outline:2px solid var(--acc);border-radius:8px}' +
      '#graph .gh{display:flex;gap:4px;align-items:center;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}#graph .gh>*{flex:none}#graph .gh button,#graph .gh select,#graph .gh input{min-height:36px;border:0;border-radius:10px;padding:0 10px;background:rgba(128,150,190,.16);color:var(--ink);font:600 12px system-ui,sans-serif}#graph .gh input{width:78px}#graph .gh button[aria-pressed=true]{background:var(--acc);color:var(--accink)}#graph .gh .ch[aria-pressed=true]{background:rgba(128,150,190,.3);color:var(--c)}#graph .gh .ch[aria-pressed=false]{opacity:.45}#graph .gh small{color:var(--mut);padding:0 6px}#graph canvas{border-radius:8px;cursor:crosshair}@media(pointer:coarse){#graph .gh button,#graph .gh select,#graph .gh input{min-height:44px;min-width:44px}}';
    document.head.appendChild(st);
    box.textContent = '';
    var g = mk('div', 'gg'); g.tabIndex = 0; g.setAttribute('role', 'separator'); g.setAttribute('aria-orientation', 'horizontal'); g.setAttribute('aria-label', 'Curve editor height');
    var head = box.head = mk('div', 'gh'); cv = mk('canvas'); cv.setAttribute('aria-label', 'Animation curves'); box.append(g, head, cv);
    [['p', 'Move'], ['r', 'Turn'], ['s', 'Size']].forEach(function (a) { var b = mk('button', 'pr', a[1]); b.dataset.p = a[0]; b.onclick = function () { prop = a[0]; pick = null; fit(); head_(); }; head.append(b); });
    ['X', 'Y', 'Z'].forEach(function (n, i) { var b = mk('button', 'ch', n); b.style.setProperty('--c', COL[i]); b.title = 'Show or hide ' + n; b.onclick = function () { show[i] = show[i] ? 0 : 1; if (pick && !show[pick.i]) pick = null; head_(); }; head.append(b); });
    var ft = mk('button', '', 'Fit'); ft.title = 'Show every key'; ft.onclick = fit; head.append(ft);
    var f = box.f = mk('input'), v = box.v = mk('input'), s = box.s = mk('select'); f.type = v.type = 'number'; f.step = 1; v.step = 'any'; f.min = 0; f.setAttribute('aria-label', 'Frame of the picked key'); v.setAttribute('aria-label', 'Value of the picked key'); s.setAttribute('aria-label', 'How it moves after this key');
    EASE.forEach(function (e) { var o = mk('option', '', e[1]); o.value = e[0]; s.append(o); });
    box.info = mk('small'); head.append(f, v, s, box.info);
    f.onchange = function () { var d = data(), n = Math.round(+f.value); if (!pick || !isFinite(n) || n < 0 || n > A.max() || d.keys.some(function (k) { return k !== pick.k && k.f === n; })) { if (pick) A.toast('There is already a key there, or it is off the timeline'); head_(); return; } A.push('Curve edit'); pick.k.f = n; order(d); };
    v.onchange = function () { if (!pick || !isFinite(+v.value) || v.value === '') { head_(); return; } var d = data(); A.push('Curve edit'); d.get(pick.k)[pick.i] = d.rot ? +v.value * Math.PI / 180 : +v.value; A.refresh(); };
    s.onchange = function () { if (!pick) return; A.push('Curve type'); if (s.value === 'S') delete pick.k.i; else pick.k.i = s.value; A.refresh(); };
    var gy = null; g.onpointerdown = function (e) { gy = [e.clientY, H]; g.setPointerCapture(e.pointerId); e.preventDefault(); };
    g.onpointermove = function (e) { if (gy) setH(gy[1] + gy[0] - e.clientY); };
    g.onpointerup = g.onpointercancel = function () { if (gy) { gy = null; setH(H, true); } };
    g.ondblclick = function () { setH(150, true); };
    g.onkeydown = function (e) { var k = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0; if (k) { e.preventDefault(); e.stopPropagation(); setH(H + k * (e.shiftKey ? 60 : 16), true); } };
    var sv = 0; try { sv = +localStorage.getItem('pjGraphH'); } catch (e) {} setH(sv || 150);
    new ResizeObserver(function () { if (!box.hidden && spill() > 0) setH(H, false); }).observe(cv);
    addEventListener('resize', function () { var h = M.clampH(H, room()); if (h !== H) { H = h; cv.style.setProperty('height', h + 'px', 'important'); } });
    pointers(); return true;
  }
  function order(d) { d.keys.sort(function (a, b) { return a.f - b.f; }); A.refresh(); head_(); }
  function head_() {
    var d = data(), live = pick && d.keys.indexOf(pick.k) >= 0; if (!live) pick = null;
    box.querySelectorAll('.pr').forEach(function (b) { b.hidden = d.id[0] === 'j' && A.pose(); b.setAttribute('aria-pressed', String(b.dataset.p === prop)); });
    box.querySelectorAll('.ch').forEach(function (b, i) { b.setAttribute('aria-pressed', String(!!show[i])); });
    [box.f, box.v, box.s].forEach(function (e) { e.hidden = !pick; e.style.display = pick ? '' : 'none'; });
    if (pick) { var v = d.get(pick.k)[pick.i]; if (document.activeElement !== box.f) box.f.value = pick.k.f; if (document.activeElement !== box.v) box.v.value = +(d.rot ? v * 180 / Math.PI : v).toFixed(3); box.s.value = pick.k.i || 'S'; }
    box.info.textContent = d.keys.length ? d.name + (d.rot ? ', degrees' : '') + (pick ? '' : ' · tap a point to change it') : 'Pick an object, then set a key on two frames';
  }
  function hit(x, y) { var d = data(), w = cv.clientWidth, h = cv.clientHeight, best = 22, r = null; d.keys.forEach(function (k) { d.get(k).forEach(function (v, i) { if (!show[i]) return; var q = Math.hypot(M.X(view, w, k.f) - x, M.Y(view, h, v) - y); if (q < best) { best = q; r = { k: k, i: i }; } }); }); return r; }
  function pointers() {
    function at(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    function scrub(x) { A.setFrame(Math.max(0, Math.min(A.max(), Math.round(M.F(view, cv.clientWidth, x))))); }
    cv.onpointerdown = function (e) {
      e.preventDefault(); cv.setPointerCapture(e.pointerId); var q = at(e); ptr[e.pointerId] = q; var ids = Object.keys(ptr);
      if (ids.length === 2) { var a = ptr[ids[0]], b = ptr[ids[1]]; act = { t: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]), v: view }; return; }
      if (q[1] < M.RULER) { act = { t: 'scrub' }; scrub(q[0]); return; }
      var h = hit(q[0], q[1]); if (h) { pick = h; act = { t: 'key', s: q, moved: false }; head_(); return; }
      act = { t: 'pan', s: q, v: view, moved: false };
    };
    cv.onpointermove = function (e) {
      if (!ptr[e.pointerId] || !act) return; var q = ptr[e.pointerId] = at(e), w = cv.clientWidth, h = cv.clientHeight;
      if (act.t === 'pinch') { var p = Object.keys(ptr).map(function (i) { return ptr[i]; }); if (p.length < 2) return; var k = act.d / Math.max(12, Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1])), cx = (p[0][0] + p[1][0]) / 2, cy = (p[0][1] + p[1][1]) / 2; view = M.zoom(act.v, M.F(act.v, w, cx), M.V(act.v, h, cy), k, k); return; }
      if (act.t === 'scrub') return scrub(q[0]);
      if (!act.moved && Math.hypot(q[0] - act.s[0], q[1] - act.s[1]) < 4) return;
      if (act.t === 'pan') { act.moved = true; var df = (q[0] - act.s[0]) / w * (act.v.f1 - act.v.f0), dv = (q[1] - act.s[1]) / (h - M.RULER) * (act.v.v1 - act.v.v0); view = { f0: act.v.f0 - df, f1: act.v.f1 - df, v0: act.v.v0 + dv, v1: act.v.v1 + dv }; return; }
      if (act.t === 'key' && pick) { var d = data(); if (d.keys.indexOf(pick.k) < 0) { act = null; return; } if (!act.moved) { act.moved = true; A.push('Curve edit'); }
        d.get(pick.k)[pick.i] = M.V(view, h, q[1]); var f = Math.max(0, Math.min(A.max(), Math.round(M.F(view, w, q[0])))); if (!d.keys.some(function (o) { return o !== pick.k && o.f === f; })) pick.k.f = f; order(d); }
    };
    cv.onpointerup = cv.onpointercancel = function (e) { delete ptr[e.pointerId]; if (act && act.t === 'pan' && !act.moved) { pick = null; head_(); scrub(act.s[0]); } act = null; };
    cv.addEventListener('wheel', function (e) { e.preventDefault(); e.stopPropagation(); var q = at(e), k = Math.exp(e.deltaY * .0015); view = M.zoom(view, M.F(view, cv.clientWidth, q[0]), M.V(view, cv.clientHeight, q[1]), e.shiftKey ? 1 : k, e.ctrlKey ? 1 : k); }, { passive: false });
  }
  function frame() {
    if (box.hidden) { running = false; return; } requestAnimationFrame(frame);
    var w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return; var d = data(), id = d.id + '|' + (d.keys.length ? 1 : 0);
    if (id !== src || !view) { src = id; pick = null; fit(); head_(); } else if (!act || act.t === 'key') head_();
    var r = Math.min(devicePixelRatio || 1, 2), g = cv.getContext('2d'), W = Math.round(w * r), HH = Math.round(h * r); if (cv.width !== W || cv.height !== HH) { cv.width = W; cv.height = HH; }
    var ink = getComputedStyle(document.body).color, fx = function (f) { return M.X(view, w, f); }, vy = function (v) { return M.Y(view, h, v); };
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); g.font = '10px system-ui,sans-serif'; g.fillStyle = g.strokeStyle = ink; g.lineWidth = 1;
    var s = Math.max(1, M.step(view.f1 - view.f0, Math.max(3, w / 70))), i, x;
    for (i = Math.ceil(view.f0 / s) * s; i <= view.f1; i += s) { x = fx(i); g.globalAlpha = .1; g.fillRect(x, M.RULER, 1, h); if (i >= 0) { g.globalAlpha = .7; g.fillText(String(Math.round(i)), x + 3, 13); } }
    var u = d.rot ? 180 / Math.PI : 1, sv = M.step((view.v1 - view.v0) * u, Math.max(2, h / 40)), y;
    for (i = Math.ceil(view.v0 * u / sv) * sv; i <= view.v1 * u; i += sv) { y = vy(i / u); if (y < M.RULER + 6) continue; g.globalAlpha = Math.abs(i) < sv / 2 ? .35 : .1; g.fillRect(0, y, w, 1); g.globalAlpha = .6; g.fillText(String(+i.toFixed(3)), 4, y - 3); }
    g.save(); g.beginPath(); g.rect(0, M.RULER, w, h); g.clip(); g.globalAlpha = 1;
    COL.forEach(function (c, n) {
      if (!show[n] || !d.keys.length) return; var K = d.keys, a = K[0], b = K[K.length - 1]; g.strokeStyle = g.fillStyle = c; g.lineWidth = 2; g.beginPath(); g.moveTo(0, vy(d.get(a)[n])); g.lineTo(fx(a.f), vy(d.get(a)[n]));
      for (var q = 0; q < K.length - 1; q++) { var p0 = K[q], p1 = K[q + 1], v0 = d.get(p0)[n], v1 = d.get(p1)[n], N = p0.i === 'L' ? 1 : Math.max(8, Math.min(60, Math.round(Math.abs(fx(p1.f) - fx(p0.f)) / 5)));
        if (p0.i === 'C') { g.lineTo(fx(p1.f), vy(v0)); g.lineTo(fx(p1.f), vy(v1)); } else for (var t = 1; t <= N; t++) g.lineTo(fx(p0.f + (p1.f - p0.f) * t / N), vy(v0 + (v1 - v0) * A.ease(p0.i, t / N))); }
      g.lineTo(w, vy(d.get(b)[n])); g.stroke();
      K.forEach(function (k) { var on = pick && pick.k === k && pick.i === n; g.beginPath(); g.arc(fx(k.f), vy(d.get(k)[n]), on ? 7 : 5, 0, 7); g.fill(); if (on) { g.strokeStyle = ink; g.stroke(); g.strokeStyle = c; } });
    });
    g.restore(); g.globalAlpha = 1; g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--acc') || ink; x = fx(A.frame()); g.fillRect(x - 1, 0, 2, h); g.fillRect(x - 5, 0, 10, 6);
  }
  root.PJGraph = { draw: function () { if (!build() || running) return; running = true; frame(); }, fit: fit, height: function (h) { if (build()) setH(h, true); return H; }, state: function () { return { view: view, H: H, pick: pick, prop: prop }; }, hitXY: function (k, i) { var d = data(), r = cv.getBoundingClientRect(); return [r.left + M.X(view, cv.clientWidth, d.keys[k].f), r.top + M.Y(view, cv.clientHeight, d.get(d.keys[k])[i])]; } };
})(typeof window !== 'undefined' ? window : this);
