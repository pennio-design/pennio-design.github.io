/* PJ Studio: Nerd monitor. View > Panels > Nerd monitor. A live, visual read-out of what the scene costs:
   frame rate, triangles and vertices (scene and selection), geometry memory, JS heap where the browser reports it,
   draw calls, textures. Report downloads as JSON, or one row per object as CSV.
   Budgets are rough comfort levels (phone 150k triangles, desktop 600k): my assumption, not a measured limit; edit BUDGET to suit a device. */
(function () {
  'use strict';
  var C = window.__pjCore; if (!C) return;
  var T = C.THREE, $ = function (s) { return document.querySelector(s); };
  var touch = matchMedia('(pointer:coarse)').matches;
  var BUDGET = { tris: touch ? 150000 : 600000, mem: touch ? 200 : 600 };
  var panel = null, timer = 0, raf = 0, frames = 0, last = performance.now(), fps = 0, fpsHist = [], triHist = [], low = 0, memHist = [];

  function geoStats(g) {
    if (!g || !g.attributes || !g.attributes.position) return { v: 0, t: 0, b: 0 };
    var v = g.attributes.position.count, t = g.index ? g.index.count / 3 : v / 3, b = 0, k;
    for (k in g.attributes) b += g.attributes[k].array.byteLength;
    if (g.index) b += g.index.array.byteLength;
    return { v: v, t: Math.round(t), b: b };
  }
  function meshes() { var a = []; C.scene.traverse(function (o) { if (o.isMesh && o.geometry && o.visible && !o.userData.pjHelper && o.geometry.attributes.position && o.geometry.attributes.position.count > 8) a.push(o); }); return a; }
  function snapshot() {
    var list = meshes(), rows = [], tv = 0, tt = 0, tb = 0;
    list.forEach(function (m) { var s = geoStats(m.geometry); tv += s.v; tt += s.t; tb += s.b; rows.push({ name: m.name || m.type, vertices: s.v, triangles: s.t, memoryKB: Math.round(s.b / 1024), vertexColors: !!m.geometry.attributes.color, selected: m === C.sel }); });
    var sel = C.sel && C.sel.isMesh ? geoStats(C.sel.geometry) : null;
    var inf = C.renderer && C.renderer.info || { render: {}, memory: {} };
    var heap = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
    return { at: new Date().toISOString(), fps: Math.round(fps), objects: list.length, vertices: tv, triangles: tt, geometryMB: +(tb / 1048576).toFixed(2), selected: sel && { name: C.sel.name, vertices: sel.v, triangles: sel.t, memoryKB: Math.round(sel.b / 1024) }, drawCalls: inf.render.calls || 0, rendererGeometries: inf.memory.geometries || 0, rendererTextures: inf.memory.textures || 0, jsHeapMB: heap, device: touch ? 'touch' : 'pointer', budget: BUDGET, screen: innerWidth + 'x' + innerHeight + '@' + (devicePixelRatio || 1), objectsDetail: rows };
  }
  function spark(h, max, col) {
    var w = 120, ht = 28, d = '';
    if (h.length > 1) { var m = max || Math.max.apply(null, h) || 1; d = h.map(function (v, i) { return (i ? 'L' : 'M') + (i * w / (h.length - 1)).toFixed(1) + ' ' + (ht - 2 - Math.min(1, v / m) * (ht - 4)).toFixed(1); }).join(''); }
    return '<svg viewBox="0 0 ' + w + ' ' + ht + '" preserveAspectRatio="none"><path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  }
  function bar(v, max, flat) {
    var p = Math.min(1, v / max), col = flat || (p < .6 ? '#6cc24a' : p < .9 ? '#e8b64a' : '#e8506a');
    return '<div class="nb"><i style="width:' + (p * 100).toFixed(1) + '%;background:' + col + '"></i></div>';
  }
  function n(x) { return Math.round(x).toLocaleString(); }
  function tile(label, val, extra) { return '<div class="nt"><small>' + label + '</small><b>' + val + '</b>' + (extra || '') + '</div>'; }

  function draw() {
    if (!panel || panel.hidden) return;
    var s = snapshot();
    fpsHist.push(s.fps); if (fpsHist.length > 40) fpsHist.shift();
    triHist.push(s.triangles); if (triHist.length > 40) triHist.shift();
    memHist.push(s.geometryMB); if (memHist.length > 40) memHist.shift();
    var fcol = s.fps >= 50 ? '#6cc24a' : s.fps >= 25 ? '#e8b64a' : '#e8506a';
    var top = s.objectsDetail.slice().sort(function (a, b) { return b.triangles - a.triangles; }).slice(0, 5);
    var topMax = top.length ? top[0].triangles || 1 : 1;
    panel.querySelector('.nbody').innerHTML =
      '<div class="ng">' + tile('Frame rate', '<span style="color:' + fcol + '">' + s.fps + '</span> fps', spark(fpsHist, 70, fcol)) +
      tile('Triangles', n(s.triangles), bar(s.triangles, BUDGET.tris) + '<em>' + Math.round(s.triangles / BUDGET.tris * 100) + '% of ' + n(BUDGET.tris) + '</em>') +
      tile('Vertices', n(s.vertices), spark(triHist, 0, '#4a90e8')) +
      tile('Geometry memory', s.geometryMB + ' MB', bar(s.geometryMB, BUDGET.mem) + '<em>' + (s.jsHeapMB != null ? 'JS heap ' + s.jsHeapMB + ' MB' : 'JS heap not reported here') + '</em>') +
      tile('Objects', s.objects, '<em>' + s.drawCalls + ' draw calls · ' + s.rendererTextures + ' textures</em>') +
      tile('Selected', s.selected ? n(s.selected.triangles) + ' tris' : 'none', '<em>' + (s.selected ? (s.selected.name || 'mesh') + ' · ' + n(s.selected.vertices) + ' verts · ' + s.selected.memoryKB + ' KB' : 'Pick an object') + '</em>') + '</div>' +
      '<h4>Heaviest objects</h4>' + (top.length ? top.map(function (r) { return '<div class="nr"><span>' + (r.name || 'mesh').replace(/</g, '&lt;') + '</span><span>' + n(r.triangles) + '</span>' + bar(r.triangles, topMax, '#4a90e8') + '</div>'; }).join('') : '<p class="nn">Nothing in the scene yet.</p>') +
      '<p class="nn">Budgets are rough guesses for this device (' + (touch ? 'touch' : 'desktop') + '), not measured limits.</p>';
  }
  function save(name, text, type) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    if (C.toast) C.toast('Saved ' + name);
  }
  function stamp() { return new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-'); }
  function dlJSON() { save('pj-studio-report-' + stamp() + '.json', JSON.stringify(snapshot(), null, 2), 'application/json'); }
  function dlCSV() {
    var s = snapshot(), q = function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; };
    save('pj-studio-objects-' + stamp() + '.csv', ['name,vertices,triangles,memory_kb,vertex_colors,selected'].concat(s.objectsDetail.map(function (r) { return [q(r.name), r.vertices, r.triangles, r.memoryKB, r.vertexColors, r.selected].join(','); })).join('\n'), 'text/csv');
  }
  function tick(now) {
    frames++;
    if (now - last >= 1000) { fps = frames * 1000 / (now - last); frames = 0; last = now; }
    raf = requestAnimationFrame(tick);
  }
  function build() {
    var st = document.createElement('style');
    st.textContent = '#pjNerd{position:fixed;right:12px;top:64px;width:min(340px,calc(100vw - 24px));max-height:calc(100dvh - 140px);overflow:auto;z-index:60;background:rgba(18,20,26,.94);color:#e8eaf0;border-radius:16px;padding:12px;box-shadow:0 10px 40px rgba(0,0,0,.5);font:12px/1.35 system-ui,sans-serif;backdrop-filter:blur(8px)}#pjNerd[hidden]{display:none}' +
      '#pjNerd .nh{position:sticky;top:-12px;margin:-12px -12px 8px;padding:12px;background:rgba(18,20,26,.98);z-index:1;display:flex;align-items:center;gap:8px;margin-bottom:8px}#pjNerd .nh b{flex:1;font-size:14px}#pjNerd button{min-height:44px;padding:0 12px;border-radius:99px;border:0;background:rgba(255,255,255,.1);color:inherit;font:inherit;cursor:pointer}' +
      '#pjNerd .ng{display:grid;grid-template-columns:1fr 1fr;gap:8px}#pjNerd .nt{background:rgba(255,255,255,.06);border-radius:12px;padding:8px 10px;min-width:0}#pjNerd .nt small{display:block;opacity:.65}#pjNerd .nt b{display:block;font-size:18px;margin:2px 0 4px}#pjNerd .nt em{display:block;font-style:normal;opacity:.65;font-size:11px;margin-top:3px;overflow-wrap:anywhere}#pjNerd svg{width:100%;height:28px;display:block}' +
      '#pjNerd .nb{height:6px;border-radius:99px;background:rgba(255,255,255,.12);overflow:hidden}#pjNerd .nb i{display:block;height:100%;border-radius:99px}#pjNerd h4{margin:12px 0 6px;font-size:12px;opacity:.8}' +
      '#pjNerd .nr{display:grid;grid-template-columns:1fr auto;gap:2px 8px;background:rgba(255,255,255,.06);border-radius:10px;padding:6px 10px;margin-bottom:6px}#pjNerd .nr .nb{grid-column:1/-1}#pjNerd .nr span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#pjNerd .nn{opacity:.6;margin:8px 0 0;font-size:11px}#pjNerd .nf{position:sticky;bottom:-12px;margin:10px -12px -12px;padding:10px 12px 12px;background:rgba(18,20,26,.98);display:flex;gap:8px}#pjNerd .nf button{flex:1}';
    document.head.appendChild(st);
    panel = document.createElement('section'); panel.id = 'pjNerd'; panel.hidden = true; panel.setAttribute('aria-label', 'Nerd monitor');
    panel.innerHTML = '<div class="nh"><b>Nerd monitor</b><button type="button" data-x aria-label="Close">✕</button></div><div class="nbody"></div><div class="nf"><button type="button" data-j>Download report (JSON)</button><button type="button" data-c>Objects (CSV)</button></div>';
    panel.querySelector('[data-x]').onclick = close; panel.querySelector('[data-j]').onclick = dlJSON; panel.querySelector('[data-c]').onclick = dlCSV;
    document.body.appendChild(panel);
  }
  function open() { if (!panel) build(); panel.hidden = false; if (!raf) raf = requestAnimationFrame(tick); draw(); clearInterval(timer); timer = setInterval(draw, 700); }
  function close() { if (panel) panel.hidden = true; clearInterval(timer); timer = 0; cancelAnimationFrame(raf); raf = 0; }
  window.PJNerd = { open: open, close: close, toggle: function () { (panel && !panel.hidden) ? close() : open(); }, snapshot: snapshot };
  if (window.__pjCmd) window.__pjCmd.nerd = open;
})();
