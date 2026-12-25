/* PJ Studio: custom shapes. A shape with sliders for its size and how finely it is divided.
   The object is real the moment the panel opens; moving a slider rebuilds its geometry in place. One undo step. */
(function () {
  'use strict';
  var C = window.__pjCore; if (!C) return;
  var T = C.THREE, $ = function (s) { return document.querySelector(s); };
  /* [key, label, min, max, step, default, kind] kind: 'n' size, 'i' count */
  var SHAPES = {
    'Cube': { p: [['w', 'Width', .1, 4, .05, 1, 'n'], ['h', 'Height', .1, 4, .05, 1, 'n'], ['d', 'Depth', .1, 4, .05, 1, 'n'], ['sx', 'Divisions X', 1, 32, 1, 1, 'i'], ['sy', 'Divisions Y', 1, 32, 1, 1, 'i'], ['sz', 'Divisions Z', 1, 32, 1, 1, 'i']],
      geo: function (v) { return new T.BoxGeometry(v.w, v.h, v.d, v.sx, v.sy, v.sz); },
      faces: function (v) { return [2 * (v.sx * v.sy + v.sy * v.sz + v.sx * v.sz), 0]; } },
    'Sphere': { p: [['r', 'Radius', .1, 3, .05, .6, 'n'], ['div', 'Divisions per edge (all quads)', 1, 48, 1, 8, 'i']],
      geo: function (v) { return window.__pjQuadSphere(v.r, Math.max(1, Math.round(v.div || 8))); },
      faces: function (v) { var n = Math.max(1, Math.round(v.div || 8)); return [6 * n * n, 0]; } },
    'UV Sphere': { p: [['r', 'Radius', .1, 3, .05, .6, 'n'], ['seg', 'Sides', 3, 96, 1, 32, 'i'], ['ring', 'Rings', 2, 64, 1, 20, 'i']],
      geo: function (v) { return new T.SphereGeometry(v.r, v.seg, v.ring); },
      faces: function (v) { return [v.seg * (v.ring - 2), 2 * v.seg]; } },
    'Cylinder': { p: [['rt', 'Top radius', 0, 3, .05, .5, 'n'], ['rb', 'Bottom radius', 0, 3, .05, .5, 'n'], ['h', 'Height', .1, 4, .05, 1.2, 'n'], ['seg', 'Sides', 3, 64, 1, 32, 'i'], ['hs', 'Height rows', 1, 32, 1, 1, 'i'], ['cap', 'Caps (0 off, 1 on)', 0, 1, 1, 1, 'i']],
      geo: function (v) { return new T.CylinderGeometry(v.rt, v.rb, v.h, v.seg, v.hs, !v.cap); },
      faces: function (v) { var apex = (v.rt === 0 ? 1 : 0) + (v.rb === 0 ? 1 : 0), caps = v.cap ? 2 - apex : 0, side = v.seg * v.hs - apex * v.seg, fan = v.seg * (caps + apex);
        /* An even number of sides pairs each cap fan into quads (centre plus three rim points), so only odd counts leave a triangle behind. */
        return v.seg % 2 === 0 ? [side + fan / 2, 0] : [side + (fan - caps) / 2 | 0, fan % 2 + caps]; } },
    'Torus': { p: [['r', 'Ring radius', .1, 3, .05, .5, 'n'], ['t', 'Tube radius', .02, 1.5, .02, .2, 'n'], ['rs', 'Tube sides', 3, 48, 1, 16, 'i'], ['ts', 'Ring sides', 3, 96, 1, 40, 'i']],
      geo: function (v) { return new T.TorusGeometry(v.r, v.t, v.rs, v.ts); },
      faces: function (v) { return [v.rs * v.ts, 0]; } },
    'Plane': { p: [['w', 'Width', .1, 8, .05, 2, 'n'], ['h', 'Height', .1, 8, .05, 2, 'n'], ['sx', 'Divisions X', 1, 64, 1, 1, 'i'], ['sy', 'Divisions Y', 1, 64, 1, 1, 'i']],
      geo: function (v) { return new T.PlaneGeometry(v.w, v.h, v.sx, v.sy); },
      faces: function (v) { return [v.sx * v.sy, 0]; } },
    'Icosphere': { p: [['r', 'Radius', .1, 3, .05, .65, 'n'], ['d', 'Subdivisions', 0, 4, 1, 2, 'i']],
      geo: function (v) { return new T.IcosahedronGeometry(v.r, v.d); },
      faces: function (v) { return [0, 20 * Math.pow(v.d + 1, 2)]; } }
  };
  var cur = null, mesh = null, vals = {}, panel = null, histDone = false;

  function stats(g, shape) {
    var pos = g.attributes.position, seen = new Set(), i, k;
    for (i = 0; i < pos.count; i++) {
      k = Math.round(pos.getX(i) * 1e4) + ',' + Math.round(pos.getY(i) * 1e4) + ',' + Math.round(pos.getZ(i) * 1e4); seen.add(k);
    }
    var f = SHAPES[shape].faces(vals), tris = g.index ? g.index.count / 3 : pos.count / 3;
    return { verts: seen.size, quads: f[0], ftris: f[1], tris: Math.round(tris) };
  }
  function show() {
    if (!panel) return;
    var s = stats(mesh.geometry, cur), o = panel.querySelector('.pn-stats');
    o.innerHTML = '<span><b>' + s.verts.toLocaleString() + '</b> vertices</span><span><b>' + (s.quads + s.ftris).toLocaleString() + '</b> faces</span><span><b>' + s.quads.toLocaleString() + '</b> quads</span><span><b>' + s.ftris.toLocaleString() + '</b> triangles</span><span><b>' + s.tris.toLocaleString() + '</b> render tris</span>';
    var big = s.verts > 20000; o.classList.toggle('hot', big);
  }
  function rebuild() {
    if (!mesh) return;
    var old = mesh.geometry; mesh.geometry = SHAPES[cur].geo(vals); old.dispose();
    mesh.userData.pjParam = { shape: cur, vals: JSON.parse(JSON.stringify(vals)), verts: mesh.geometry.attributes.position.count };
    C.drawScene(); show();
  }
  function startVals(shape, from) {
    vals = {}; SHAPES[shape].p.forEach(function (q) { vals[q[0]] = from && from[q[0]] != null ? from[q[0]] : q[5]; });
  }
  function create(shape) {
    cur = shape; startVals(shape);
    mesh = C.add(shape === 'Icosphere' ? 'Icosphere' : shape, { geo: SHAPES[shape].geo(vals) });
    if (shape === 'Plane') mesh.position.y = .01;
    mesh.userData.pjParam = { shape: shape, vals: JSON.parse(JSON.stringify(vals)), verts: mesh.geometry.attributes.position.count };
    if (panel) { fillSliders(); show(); }
  }
  function adopt(m) {
    var p = m && m.userData && m.userData.pjParam;
    /* only edit an object whose mesh is still the one the sliders made */
    if (!p || !SHAPES[p.shape] || m.geometry.attributes.position.count !== p.verts) return false;
    C.pushHistory('Change shape'); cur = p.shape; startVals(cur, p.vals); mesh = m; return true;
  }
  function fillSliders() {
    var box = panel.querySelector('.pn-sl'); box.innerHTML = '';
    panel.querySelector('select').value = cur;
    SHAPES[cur].p.forEach(function (q) {
      var l = document.createElement('label'), o = document.createElement('output'), r = document.createElement('input');
      r.type = 'range'; r.min = q[2]; r.max = q[3]; r.step = q[4]; r.value = vals[q[0]]; r.setAttribute('aria-label', q[1]);
      o.textContent = fmt(vals[q[0]], q);
      r.oninput = function () { vals[q[0]] = +r.value; o.textContent = fmt(+r.value, q); rebuild(); };
      r.ondblclick = function () { r.value = q[5]; r.oninput(); };
      var s = document.createElement('span'); s.textContent = q[1]; l.append(s, o, r); box.appendChild(l);
    });
  }
  function fmt(v, q) { return q[6] === 'i' ? String(v) : (+v).toFixed(2) + ' m'; }
  function close() { if (panel) panel.hidden = true; mesh = null; }
  function build() {
    var st = document.createElement('style');
    st.textContent = '#pjShape{position:fixed;z-index:60;right:10px;top:64px;width:min(330px,calc(100vw - 20px));max-height:calc(100vh - 150px);overflow:auto;background:var(--panel,#262850);color:var(--ink,#eee);border-radius:16px;padding:14px;box-shadow:0 12px 40px rgba(0,0,0,.4);font:13px/1.4 Inter,system-ui,sans-serif}' +
      '@media(max-width:700px){#pjShape{left:8px;right:8px;top:auto;bottom:76px;width:auto;max-height:40vh;padding:10px}#pjShape label{padding:4px 10px}#pjShape .pn-stats span{padding:2px 8px;font-size:12px}#pjShape select,#pjShape button{min-height:40px}}#pjShape[hidden]{display:none}#pjShape h3{font-size:15px;margin:0 0 8px;display:flex;justify-content:space-between;align-items:center}' +
      '#pjShape select,#pjShape button{min-height:44px;border-radius:12px;border:0;background:rgba(127,127,170,.18);color:inherit;font:inherit;padding:0 12px}' +
      '#pjShape select{width:100%}#pjShape .pn-sl{display:grid;gap:8px;margin:10px 0}#pjShape label{display:grid;grid-template-columns:1fr auto;gap:2px 8px;background:rgba(127,127,170,.1);border-radius:12px;padding:8px 10px}' +
      '#pjShape label input{grid-column:1/3;width:100%;min-height:28px}#pjShape output{color:var(--mut,#aaa);font-variant-numeric:tabular-nums}' +
      '.pn-stats{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 10px}.pn-stats span{background:rgba(127,127,170,.14);border-radius:999px;padding:4px 10px}.pn-stats.hot span:first-child{background:#7a3b2a}' +
      '#pjShape .pn-row{display:flex;gap:8px}#pjShape .pn-row button{flex:1}#pjShape .pn-pri{background:var(--acc,#E2693A);color:var(--accink,#fff);font-weight:700}#pjShape small{color:var(--mut,#aaa)}';
    document.head.appendChild(st);
    panel = document.createElement('section'); panel.id = 'pjShape'; panel.hidden = true; panel.setAttribute('aria-label', 'Custom shape');
    panel.innerHTML = '<h3><span>Custom shape</span><button type="button" class="pn-x" aria-label="Close" style="min-width:44px">×</button></h3>' +
      '<select aria-label="Shape">' + Object.keys(SHAPES).map(function (k) { return '<option>' + k + '</option>'; }).join('') + '</select>' +
      '<div class="pn-stats" aria-live="polite"></div><div class="pn-sl"></div>' +
      '<div class="pn-row"><button type="button" class="pn-more">Add another</button><button type="button" class="pn-pri pn-done">Done</button></div>' +
      '<p><small>Sliders change the object live. Double-tap a slider to reset it. Sculpting or editing the mesh later fixes its shape.</small></p>';
    document.body.appendChild(panel);
    panel.querySelector('select').onchange = function (e) { var m = mesh; if (m) { cur = e.target.value; startVals(cur); fillSliders(); rebuild(); } else create(e.target.value); };
    panel.querySelector('.pn-x').onclick = close; panel.querySelector('.pn-done').onclick = close;
    panel.querySelector('.pn-more').onclick = function () { create(cur); };
  }
  function open(shape) {
    if (!panel) build();
    panel.hidden = false;
    var s = C.sel;
    if (!shape && adopt(s)) { fillSliders(); show(); return; }
    create(shape || 'Sphere');
  }
  window.PJShapes = { open: open, close: close, shapes: Object.keys(SHAPES), state: function () { return { cur: cur, vals: vals, mesh: mesh }; }, set: function (k, v) { vals[k] = v; rebuild(); } };
  if (window.__pjCmd) window.__pjCmd.newobj = function () { open(); };
  /* entry points: Add sheet, Object menu */
  function hook() {
    var add = $('#add');
    if (add && !add.querySelector('[data-pj-shape]')) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Custom shape…'; b.dataset.pjShape = '1'; b.style.gridColumn = '1/-1';
      b.onclick = function () { var a = $('#addb'); if (a) { add.classList.remove('on'); a.setAttribute('aria-expanded', 'false'); } open(); };
      add.insertBefore(b, add.firstChild);
    }
  }
  hook(); window.addEventListener('load', function () { setTimeout(hook, 200); });
})();
