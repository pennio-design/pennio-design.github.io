/* P & J Studio: viewport areas.
   One engine places the main view and the Front / Right / Top views inside #viewArea.
   - Every divider can be dragged (mouse, finger, or arrow keys when focused). Double-tap a divider to reset it.
   - A pane is never crushed: each has a minimum size, and when the space cannot hold the layout you chose,
     the engine shows the largest layout that fits (quad, then a two-pane split, then one view) and says so.
     Your choice is kept, so rotating the phone or enlarging the window brings the full layout back.
   - Sizes are remembered per layout. The old layout CSS in index.html is left alone but never given a chance
     to act: the layout attributes it sets are removed as soon as they appear.
   The geometry (rects, clamping, fallback) is pure and tested in Node: scripts/pj-areas/test.js. */
(function (root, f) { var api = f(); if (typeof module === 'object' && module.exports) module.exports = api; else { root.PJAreas = api; if (typeof document !== 'undefined') api.boot(root); } })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var KEY = 'pj-areas', GAP = 4, MINW = 140, MINH = 120;
  var DEF = { right: .7, bottom: .7, quad: [.5, .5] };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  /* ---------- geometry (pure) ---------- */
  function needs(layout) { return layout === 'quad' ? [2 * MINW + GAP, 2 * MINH + GAP] : layout === 'right' ? [2 * MINW + GAP, MINH] : layout === 'bottom' ? [MINW, 2 * MINH + GAP] : [1, 1]; }
  function fits(layout, W, H) { var n = needs(layout); return W >= n[0] && H >= n[1]; }
  /* The layout actually shown: what you asked for if it fits, else the next best. */
  function effective(pref, W, H) {
    var order = pref === 'quad' ? ['quad', W >= H ? 'right' : 'bottom', W >= H ? 'bottom' : 'right', 'single'] : pref === 'right' ? ['right', 'bottom', 'single'] : pref === 'bottom' ? ['bottom', 'right', 'single'] : ['single'];
    for (var i = 0; i < order.length; i++) if (fits(order[i], W, H)) return order[i];
    return 'single';
  }
  function ratioLimits(span, min) { var lo = min / span, hi = 1 - (min + GAP) / span; if (hi < lo) { lo = hi = .5; } return [lo, hi]; }
  function clampRatio(layout, r, W, H) {
    if (layout === 'quad') { var a = ratioLimits(W, MINW), b = ratioLimits(H, MINH); return [clamp(r[0], a[0], a[1]), clamp(r[1], b[0], b[1])]; }
    if (layout === 'right') { var c = ratioLimits(W, MINW); return clamp(r, c[0], c[1]); }
    if (layout === 'bottom') { var d = ratioLimits(H, MINH); return clamp(r, d[0], d[1]); }
    return r;
  }
  /* Rectangles for [main, front, right, top] and the dividers. Cells share the gap, so nothing overlaps. */
  function layoutRects(layout, W, H, r) {
    var R = { main: { x: 0, y: 0, w: W, h: H }, views: [null, null, null], dividers: [] }, g = GAP, rr = clampRatio(layout, r, W, H);
    if (layout === 'right') { var x = Math.round(W * rr); R.main = { x: 0, y: 0, w: x - g / 2, h: H }; R.views[0] = { x: x + g / 2, y: 0, w: W - x - g / 2, h: H }; R.dividers.push({ k: 'v', x: x, y: 0, len: H }); }
    else if (layout === 'bottom') { var y = Math.round(H * rr); R.main = { x: 0, y: 0, w: W, h: y - g / 2 }; R.views[0] = { x: 0, y: y + g / 2, w: W, h: H - y - g / 2 }; R.dividers.push({ k: 'h', x: 0, y: y, len: W }); }
    else if (layout === 'quad') {
      var qx = Math.round(W * rr[0]), qy = Math.round(H * rr[1]), lw = qx - g / 2, rw = W - qx - g / 2, th = qy - g / 2, bh = H - qy - g / 2, rx = qx + g / 2, by = qy + g / 2;
      R.main = { x: 0, y: 0, w: lw, h: th }; R.views[0] = { x: rx, y: 0, w: rw, h: th }; R.views[1] = { x: 0, y: by, w: lw, h: bh }; R.views[2] = { x: rx, y: by, w: rw, h: bh };
      R.dividers.push({ k: 'v', x: qx, y: 0, len: H }, { k: 'h', x: 0, y: qy, len: W }, { k: 'c', x: qx, y: qy });
    }
    return R;
  }
  /* Drag: pointer position inside the area to a new ratio. */
  function dragRatio(layout, kind, px, py, W, H, cur) {
    if (layout === 'quad') { var n = cur.slice(); if (kind !== 'h') n[0] = px / W; if (kind !== 'v') n[1] = py / H; return clampRatio('quad', n, W, H); }
    return clampRatio(layout, layout === 'right' ? px / W : py / H, W, H);
  }
  var geo = { GAP: GAP, MINW: MINW, MINH: MINH, DEF: DEF, fits: fits, effective: effective, clampRatio: clampRatio, layoutRects: layoutRects, dragRatio: dragRatio };

  /* ---------- the browser half ---------- */
  function boot(win) {
    var doc = win.document, area, main, side, views = [], pref = 'single', ratios = JSON.parse(JSON.stringify(DEF)), eff = 'single', divEls = [], divKinds = '', tapT = 0, raf = 0, last = '', note = null;
    function load() { try { var s = JSON.parse(win.localStorage.getItem(KEY) || 'null'); if (s && typeof s === 'object') { ['right', 'bottom'].forEach(function (k) { if (Number.isFinite(s[k])) ratios[k] = clamp(s[k], .15, .85); }); if (Array.isArray(s.quad) && s.quad.length === 2 && s.quad.every(Number.isFinite)) ratios.quad = [clamp(s.quad[0], .15, .85), clamp(s.quad[1], .15, .85)]; } } catch (e) { /* first run */ } try { var p = win.localStorage.getItem('pj-viewport-layout'); if (['single', 'right', 'bottom', 'quad'].indexOf(p) >= 0) pref = p; } catch (e) { } }
    function save() { try { win.localStorage.setItem(KEY, JSON.stringify(ratios)); win.localStorage.setItem('pj-viewport-layout', pref); } catch (e) { /* storage blocked: sizes last this visit */ } }

    function css() {
      var st = doc.createElement('style');
      st.textContent = 'html body #viewArea.pj-areas{display:block!important;position:relative!important;overflow:hidden!important;min-height:0!important;min-width:0!important}' +
        'html body #viewArea.pj-areas>#side{display:contents!important}' +
        'html body #viewArea.pj-areas>#main,html body #viewArea.pj-areas>#side>.view{position:absolute!important;margin:0!important;box-sizing:border-box!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;flex:none!important;grid-area:auto!important}' +
        '.pj-div{position:absolute;z-index:6;touch-action:none;display:grid;place-items:center;background:transparent;outline:none}' +
        '.pj-div.v{width:24px;margin-left:-12px;cursor:ew-resize}.pj-div.h{height:24px;margin-top:-12px;cursor:ns-resize}.pj-div.c{width:28px;height:28px;margin:-14px 0 0 -14px;cursor:move;z-index:7}' +
        '.pj-div::after{content:"";background:var(--mut,#9a98c4);opacity:.45;border-radius:99px;transition:opacity .12s,background .12s}' +
        '.pj-div.v::after{width:4px;height:48px}.pj-div.h::after{height:4px;width:48px}.pj-div.c::after{width:12px;height:12px}' +
        '.pj-div:hover::after,.pj-div.on::after,.pj-div:focus-visible::after{opacity:1;background:var(--acc,#7cc4ff)}' +
        '@media (pointer:coarse){.pj-div.v{width:32px;margin-left:-16px}.pj-div.h{height:32px;margin-top:-16px}.pj-div.c{width:40px;height:40px;margin:-20px 0 0 -20px}}' +
        '.pj-anote{position:absolute;left:8px;bottom:8px;z-index:8;max-width:calc(100% - 16px);padding:6px 10px;border-radius:10px;background:rgba(11,15,25,.88);color:#eef1f7;font:12px system-ui,sans-serif;pointer-events:none}';
      doc.head.appendChild(st);
    }
    function place(el, r, display) { var s = el.style, p = function (k, v) { s.setProperty(k, v, 'important'); }; if (!r) { p('display', 'none'); return; } if (display) p('display', display); p('left', Math.round(r.x) + 'px'); p('top', Math.round(r.y) + 'px'); p('width', Math.max(0, Math.round(r.w)) + 'px'); p('height', Math.max(0, Math.round(r.h)) + 'px'); }
    function sizeNow() { return { W: area.clientWidth, H: area.clientHeight }; }
    function apply(force) {
      if (!area) return; var s = sizeNow(); if (!s.W || !s.H) return;
      eff = effective(pref, s.W, s.H);
      var r = layoutRects(eff, s.W, s.H, ratios[eff] != null ? ratios[eff] : DEF[eff]);
      var sig = eff + '|' + s.W + 'x' + s.H + '|' + JSON.stringify(ratios[eff]); if (!force && sig === last) return; last = sig;
      place(main, r.main); main.style.removeProperty('display');
      views.forEach(function (v, i) { place(v, r.views[i], r.views[i] ? 'flex' : null); });
      drawDividers(r.dividers); syncButtons(); syncNote();
      win.dispatchEvent(new Event('resize'));          /* the renderers refit to their new cells */
    }
    function schedule() { if (raf) return; raf = win.requestAnimationFrame(function () { raf = 0; apply(false); }); }

    function drawDividers(list) {
      var kinds = list.map(function (d) { return d.k; }).join(',');
      if (kinds !== divKinds) {            /* a new layout: build the handles once; dragging only moves them, so a held pointer is never lost */
        divEls.forEach(function (d) { d.remove(); }); divEls = []; divKinds = kinds;
        list.forEach(function (d) {
          var e = doc.createElement('div'); e.className = 'pj-div ' + d.k; e.tabIndex = 0; e.setAttribute('role', 'separator');
          e.setAttribute('aria-label', d.k === 'c' ? 'Resize all four views' : d.k === 'v' ? 'Resize views left and right' : 'Resize views up and down');
          if (d.k !== 'c') e.setAttribute('aria-orientation', d.k === 'v' ? 'vertical' : 'horizontal');
          e.dataset.k = d.k; wire(e); area.appendChild(e); divEls.push(e);
        });
      }
      list.forEach(function (d, i) {
        var e = divEls[i];
        if (d.k === 'v') { e.style.left = d.x + 'px'; e.style.top = '0'; e.style.height = d.len + 'px'; }
        else if (d.k === 'h') { e.style.top = d.y + 'px'; e.style.left = '0'; e.style.width = d.len + 'px'; }
        else { e.style.left = d.x + 'px'; e.style.top = d.y + 'px'; }
      });
    }
    function wire(e) {
      var k = e.dataset.k;
      e.addEventListener('pointerdown', function (ev) {
        ev.preventDefault(); ev.stopPropagation(); e.setPointerCapture(ev.pointerId); e.classList.add('on');
        var now = Date.now(); if (now - tapT < 350) { reset(); tapT = 0; return; } tapT = now;
      });
      e.addEventListener('pointermove', function (ev) {
        if (!e.hasPointerCapture(ev.pointerId)) return; var rc = area.getBoundingClientRect(), s = sizeNow();
        var cur = ratios[eff], nv = dragRatio(eff, k, ev.clientX - rc.left, ev.clientY - rc.top, s.W, s.H, Array.isArray(cur) ? cur : [DEF.quad[0], DEF.quad[1]]);
        ratios[eff] = nv; apply(true);
      });
      var up = function (ev) { e.classList.remove('on'); try { e.releasePointerCapture(ev.pointerId); } catch (x) { } save(); };
      e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up);
      e.addEventListener('keydown', function (ev) {
        var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key]; if (!d) { if (ev.key === 'Home') { ev.preventDefault(); reset(); } return; }
        ev.preventDefault(); var s = sizeNow(), step = ev.shiftKey ? 48 : 12, cur = ratios[eff], c = Array.isArray(cur) ? cur : [cur, cur];
        var px = (eff === 'quad' ? c[0] : cur) * s.W + d[0] * step, py = (eff === 'quad' ? c[1] : cur) * s.H + d[1] * step;
        if ((k === 'v' && !d[0]) || (k === 'h' && !d[1])) return;
        ratios[eff] = dragRatio(eff, k, px, py, s.W, s.H, Array.isArray(cur) ? cur : [DEF.quad[0], DEF.quad[1]]); apply(true); save();
        
      });
    }
    function reset() { ratios[eff] = JSON.parse(JSON.stringify(DEF[eff])); apply(true); save(); }

    function syncButtons() { doc.querySelectorAll('[data-vplayout]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.vplayout === pref)); }); doc.body.classList.toggle('solo', eff === 'single'); }
    function syncNote() {
      if (note) { note.remove(); note = null; }
      if (eff !== pref) { note = doc.createElement('div'); note.className = 'pj-anote'; note.setAttribute('role', 'status'); note.textContent = 'Not enough room for ' + (pref === 'quad' ? 'four views' : 'a split') + ' here, so this shows ' + (eff === 'single' ? 'one view' : eff === 'quad' ? 'four views' : 'two views') + '. Make the window bigger or turn the phone sideways.'; area.appendChild(note); }
    }
    function setPref(p) { if (['single', 'right', 'bottom', 'quad'].indexOf(p) < 0) p = 'single'; pref = p; save(); apply(true); }

    function init() {
      area = doc.getElementById('viewArea'); main = doc.getElementById('main'); side = doc.getElementById('side');
      if (!area || !main || !side) return false;
      views = [].slice.call(side.querySelectorAll(':scope > .view')); if (views.length < 3) return false;
      load(); css(); area.classList.add('pj-areas');
      /* the old handler would set layout attributes whose CSS fights this engine: take the clicks, and strip the attributes */
      doc.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-vplayout]'); if (!b) return; e.stopImmediatePropagation(); e.preventDefault(); setPref(b.dataset.vplayout); }, true);
      var strip = function () { [area, doc.getElementById('shell'), doc.getElementById('area')].forEach(function (h) { if (h && h.hasAttribute('data-viewport-layout')) h.removeAttribute('data-viewport-layout'); }); };
      strip(); new MutationObserver(strip).observe(doc.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-viewport-layout'] });
      if (win.ResizeObserver) new ResizeObserver(schedule).observe(area); win.addEventListener('resize', schedule); win.addEventListener('orientationchange', function () { setTimeout(schedule, 150); });
      doc.addEventListener('pj:workspaceChanged', function () { win.requestAnimationFrame(function () { apply(true); }); });
      apply(true); [100, 500, 1500].forEach(function (t) { setTimeout(function () { apply(true); }, t); });
      return true;
    }
    win.PJAreas.set = setPref; win.PJAreas.get = function () { return { pref: pref, shown: eff, ratios: JSON.parse(JSON.stringify(ratios)) }; }; win.PJAreas.reset = reset; win.PJAreas.apply = function () { apply(true); };
    var tries = 0; (function wait() { if (!init() && tries++ < 200) setTimeout(wait, 100); })();
  }
  geo.boot = boot; return geo;
});
