/* P & J Studio: skin weights. How much each bone pulls each point of the skin.
   Top half: pure maths on { idx, w, nJ } (four bones per point, bytes that always add up to 255). Tested in Node.
   Bottom half: the panel and the brush, on top of the skin engine in index.html (window.__pjSkin).
   A point must always add up to 100%, so taking weight away always hands it to another bone: the other bones on that
   point first, else the next bone up the arm or leg. Nothing is ever left hanging on a random bone. */
(function (root) {
  'use strict';
  var W = {
    get: function (s, i, d) { d.fill(0); for (var k = 0; k < 4; k++) { var x = s.w[4 * i + k]; if (x) d[s.idx[4 * i + k]] += x / 255; } return d; },
    put: function (s, i, d) {
      var id = [0, 0, 0, 0], v = [0, 0, 0, 0], j, k;
      for (j = 0; j < s.nJ; j++) { var x = d[j]; if (!(x > v[3])) continue; k = 3; while (k > 0 && x > v[k - 1]) { v[k] = v[k - 1]; id[k] = id[k - 1]; k--; } v[k] = x; id[k] = j; }
      var sum = v[0] + v[1] + v[2] + v[3]; if (!(sum > 0)) return false;
      var t = 0, q = [0, 0, 0, 0]; for (k = 0; k < 4; k++) { q[k] = Math.round(v[k] / sum * 255); t += q[k]; } q[0] += 255 - t;
      for (k = 0; k < 4; k++) { s.idx[4 * i + k] = id[k]; s.w[4 * i + k] = q[k]; } return true;
    },
    of: function (s, i, j) { var x = 0; for (var k = 0; k < 4; k++) if (s.idx[4 * i + k] === j) x += s.w[4 * i + k]; return x / 255; },
    /* amt > 0 pulls the point towards bone j, amt < 0 hands weight away. lock[j] = this bone's share may not change */
    add: function (s, i, j, amt, lock, heir, d) {
      if (lock && lock[j]) return false; W.get(s, i, d);
      var held = 0, free = 0, n; for (n = 0; n < s.nJ; n++) if (n !== j) { if (lock && lock[n]) held += d[n]; else free += d[n]; }
      var c = d[j], to = Math.max(0, Math.min(1 - held, c + amt)); if (Math.abs(to - c) < 1e-6) return false;
      var left = 1 - held - to;
      if (free > 1e-6) { for (n = 0; n < s.nJ; n++) if (n !== j && !(lock && lock[n])) d[n] *= left / free; }
      else if (left > 1e-6) { if (heir === undefined || heir < 0 || heir === j || (lock && lock[heir])) return false; d[heir] += left; }
      d[j] = to; return W.put(s, i, d);
    },
    /* points that share a place are one point (seams), so the skin never cracks */
    links: function (rest, n, ix, tol) {
      var q = 1 / (tol || 1e-4), m = new Map(), g = new Int32Array(n), i, k;
      for (i = 0; i < n; i++) { k = Math.round(rest[3 * i] * q) + ',' + Math.round(rest[3 * i + 1] * q) + ',' + Math.round(rest[3 * i + 2] * q); var x = m.get(k); if (x === undefined) { x = m.size; m.set(k, x); } g[i] = x; }
      var G = m.size, S = Array.from({ length: G }, function () { return new Set(); }), L = ix ? ix.length : n;
      for (i = 0; i < L; i += 3) { var a = g[ix ? ix[i] : i], b = g[ix ? ix[i + 1] : i + 1], c = g[ix ? ix[i + 2] : i + 2]; if (a !== b) { S[a].add(b); S[b].add(a); } if (b !== c) { S[b].add(c); S[c].add(b); } if (a !== c) { S[a].add(c); S[c].add(a); } }
      var first = new Int32Array(G).fill(-1); for (i = 0; i < n; i++) if (first[g[i]] < 0) first[g[i]] = i;
      return { g: g, n: G, nb: S.map(function (x) { return Int32Array.from(x); }), first: first };
    },
    /* list: [[point, amount 0..1]]; every point moves towards the average of its neighbours */
    smooth: function (s, list, lk, lock) {
      var d = new Float32Array(s.nJ), e = new Float32Array(s.nJ), seen = new Map(), out = [];
      list.forEach(function (p) { var g = lk.g[p[0]], v = seen.get(g); if (v === undefined || p[1] > v) seen.set(g, p[1]); });
      seen.forEach(function (amt, g) {
        var nb = lk.nb[g]; if (!nb.length) return; e.fill(0); for (var q = 0; q < nb.length; q++) { W.get(s, lk.first[nb[q]], d); for (var j = 0; j < s.nJ; j++) e[j] += d[j] / nb.length; }
        W.get(s, lk.first[g], d); var held = 0, free = 0, j2; for (j2 = 0; j2 < s.nJ; j2++) { if (lock && lock[j2]) held += d[j2]; else { d[j2] += (e[j2] - d[j2]) * amt; free += d[j2]; } }
        if (free > 1e-6) for (j2 = 0; j2 < s.nJ; j2++) if (!(lock && lock[j2])) d[j2] *= (1 - held) / free;
        out.push([g, Float32Array.from(d)]);
      });
      var by = new Map(out); if (!s._mem || s._mem.g !== lk.g) { var M = Array.from({ length: lk.n }, function () { return []; }); for (var i = 0; i < lk.g.length; i++) M[lk.g[i]].push(i); s._mem = { g: lk.g, M: M }; }
      by.forEach(function (v, g) { s._mem.M[g].forEach(function (i) { W.put(s, i, v); }); }); return by.size;
    },
    /* copy one side onto the other across x = mid. keep: +1 or -1, the side that stays. pair[j] = the matching bone */
    mirror: function (s, P, n, mid, keep, pair, cell) {
      var H = new Map(), key = function (x, y, z) { return x + ',' + y + ',' + z; }, f = function (v) { return Math.floor(v / cell); }, i, far = 0, done = 0, d = new Float32Array(s.nJ), e = new Float32Array(s.nJ), src = { idx: s.idx.slice(), w: s.w.slice(), nJ: s.nJ }, eps = cell * .02;
      for (i = 0; i < n; i++) { if ((P[3 * i] - mid) * keep < -eps) continue; var k = key(f(P[3 * i]), f(P[3 * i + 1]), f(P[3 * i + 2])); if (!H.has(k)) H.set(k, []); H.get(k).push(i); }
      for (i = 0; i < n; i++) {
        if ((P[3 * i] - mid) * keep >= -eps) continue; var x = 2 * mid - P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2], a = f(x), b = f(y), c = f(z), best = -1, bd = Infinity;
        for (var r = 0; r <= 3; r++) {
          for (var u = -r; u <= r; u++) for (var v = -r; v <= r; v++) for (var t = -r; t <= r; t++) { if (Math.max(Math.abs(u), Math.abs(v), Math.abs(t)) !== r) continue; var L = H.get(key(a + u, b + v, c + t)); if (L) for (var q = 0; q < L.length; q++) { var m = L[q], D = (P[3 * m] - x) * (P[3 * m] - x) + (P[3 * m + 1] - y) * (P[3 * m + 1] - y) + (P[3 * m + 2] - z) * (P[3 * m + 2] - z); if (D < bd) { bd = D; best = m; } } }
          if (best >= 0 && Math.sqrt(bd) <= r * cell) break;
        }
        if (best < 0) { far++; continue; } if (Math.sqrt(bd) > cell) far++;
        W.get(src, best, d); e.fill(0); for (var j = 0; j < s.nJ; j++) if (d[j]) e[pair[j]] += d[j]; W.put(s, i, e); done++;
      }
      return { done: done, far: far };
    },
    segDist: function (px, py, pz, a, b) { var x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], l = x * x + y * y + z * z, t = l > 1e-12 ? Math.max(0, Math.min(1, ((px - a[0]) * x + (py - a[1]) * y + (pz - a[2]) * z) / l)) : 0; return Math.hypot(px - a[0] - x * t, py - a[1] - y * t, pz - a[2] - z * t); },
    /* points that a far-away bone is pulling: segs[j] = [[a,b],…], size = height of the mesh */
    strays: function (s, P, n, segs, size) {
      var out = [], D = new Float32Array(s.nJ);
      for (var i = 0; i < n; i++) { var near = Infinity, j, k; for (j = 0; j < s.nJ; j++) { D[j] = Infinity; segs[j].forEach(function (g) { D[j] = Math.min(D[j], W.segDist(P[3 * i], P[3 * i + 1], P[3 * i + 2], g[0], g[1])); }); near = Math.min(near, D[j]); }
        for (k = 0; k < 4; k++) { var w = s.w[4 * i + k]; if (w > 25 && D[s.idx[4 * i + k]] > 2.5 * near + .12 * size) out.push([i, s.idx[4 * i + k]]); } }
      return out;
    },
    /* first weights by distance let a hanging hand pull the thigh. A point keeps only its nearest bone and the bones joined to it */
    tidy: function (s, P, n, segs, kin) {
      var d = new Float32Array(s.nJ), cut = 0;
      for (var i = 0; i < n; i++) { var near = Infinity, at = 0, j; for (j = 0; j < s.nJ; j++) segs[j].forEach(function (g) { var x = W.segDist(P[3 * i], P[3 * i + 1], P[3 * i + 2], g[0], g[1]); if (x < near) { near = x; at = j; } });
        W.get(s, i, d); var hit = false; for (j = 0; j < s.nJ; j++) if (d[j] && j !== at && kin[at].indexOf(j) < 0) { d[j] = 0; hit = true; } if (!hit) continue; if (!(d[at] > 0)) d[at] = 1; W.put(s, i, d); cut++; }
      return cut;
    },
    heavy: function (s, i) { var b = 0; for (var k = 1; k < 4; k++) if (s.w[4 * i + k] > s.w[4 * i + b]) b = k; return s.idx[4 * i + b]; },
    plain: function (n) { var m = /^(.*?)([LR])$/.exec(n), t = (m ? m[1] : n).replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase(); return m && m[1] ? (m[2] === 'L' ? 'Left ' : 'Right ') + t : t.charAt(0).toUpperCase() + t.slice(1); }
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = W; return; }

  var C, K, T, bar, active = false, tool = 'add', size = .1, str = .5, thru = false, locks = {}, bend = null, bendAx = 'x', bendV = 0, stroke = null, ring = null, passed = new Set(), lk = null, lkFor = null, found = null, raf = 0, B = document.body;
  var TOOLS = [['add', 'Add', 'Rub where this bone should pull the skin. Red follows it fully, blue not at all.'], ['less', 'Take away', 'Rub where this bone should pull less. The weight goes to the next bone, never to a random one.'], ['smooth', 'Smooth', 'Rub over elbows, knees and shoulders so the bend is soft.'], ['pick', 'Pick bone', 'Tap the skin to choose the bone that pulls it most.']];
  var ICON = { add: 'M12 5v14M5 12h14', less: 'M5 12h14', smooth: 'M3 9c3-4 6 4 9 0s6 4 9 0M3 16c3-4 6 4 9 0s6 4 9 0', pick: 'M12 4v4M12 16v4M4 12h4M16 12h4' };
  function skin() { var o = C.sel; return o && o.userData.skin ? o : null; }
  function S(o) { var s = o.userData.skin; s.nJ = s.names.length; return s; }
  function jn() { return K.cur(); }
  function ji(o) { return S(o).names.indexOf(jn()); }
  function lockArr(o) { return S(o).names.map(function (n) { return !!locks[n]; }); }
  function heir(o, j) { var names = S(o).names, J = K.J(), g = J[names[j]], p = g && g.parent; while (p) { for (var n = 0; n < names.length; n++) if (J[names[n]] === p) return n; p = p.parent; } var c = -1; names.forEach(function (n, i) { if (c < 0 && i !== j && J[n] && J[n].parent === g) c = i; }); return c; }
  function links(o) { var s = S(o); if (lkFor !== s.rest) { var ix = o.geometry.index; lk = W.links(s.rest, s.n, ix ? ix.array : null); lkFor = s.rest; delete s._mem; } return lk; }
  function restWorld(o) { var s = S(o), m = s.om, P = new Float32Array(3 * s.n), R = s.rest; for (var i = 0; i < s.n; i++) { var x = R[3 * i], y = R[3 * i + 1], z = R[3 * i + 2]; P[3 * i] = m[0] * x + m[4] * y + m[8] * z + m[12]; P[3 * i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; P[3 * i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]; } return P; }
  function joints0(o) { return S(o).ib.map(function (e) { var p = new T.Vector3().setFromMatrixPosition(new T.Matrix4().fromArray(e).invert()); return p.toArray(); }); }
  function height(P) { var a = Infinity, b = -Infinity; for (var i = 1; i < P.length; i += 3) { if (P[i] < a) a = P[i]; if (P[i] > b) b = P[i]; } return Math.max(1e-6, b - a); }
  function done(o) { K.sync(o, true); K.colors(o); }
  /* one undo step for any change of weights: the state is saved as it was before */
  function step(o, label, f) { var s = S(o), a = s.idx.slice(), w = s.w.slice(), r = f(s); if (r === false) return r; keep(o, label, a, w); done(o); found = null; draw(); return r; }
  function keep(o, label, a, w) { var s = S(o), a2 = s.idx.slice(), w2 = s.w.slice(); s.idx.set(a); s.w.set(w); C.pushHistory(label); s.idx.set(a2); s.w.set(w2); if (typeof window.scheduleProjectAutosave === 'function') window.scheduleProjectAutosave(); }

  /* ---------- actions ---------- */
  function bind(o) { if (!o || !K.rig()) return; straighten(); C.pushHistory('Join skin to bones'); if (K.bind(o)) { tidy(o); C.select(o); if (active) enterMesh(); C.toast(o.name + ' now follows the bones. Test a bend, then fix what looks wrong.'); } }
  function smoothAll() { var o = skin(); if (!o) return; step(o, 'Smooth weights', function (s) { var L = links(o), list = []; for (var i = 0; i < s.n; i++) list.push([i, .6]); return W.smooth(s, list, L, lockArr(o)); }); C.toast('Smoothed'); }
  function mirror(keepL) {
    var o = skin(); if (!o) return; var s = S(o), P = restWorld(o), names = s.names, j0 = joints0(o), pair = names.map(function (n, i) { var m = window.PJPose && PJPose.mirrorName(n), k = m ? names.indexOf(m) : -1; return k < 0 ? i : k; });
    var L = names.findIndex(function (n, i) { return pair[i] !== i && /L$/.test(n); }); if (L < 0) { C.toast('This skeleton has no left and right bones. End their names with L and R.'); return; }
    var a = j0[L][0], b = j0[pair[L]][0], mid = (a + b) / 2, side = Math.sign(a - mid) * (keepL ? 1 : -1), h = height(P), r;
    step(o, 'Mirror weights', function () { r = W.mirror(s, P, s.n, mid, side, pair, h / 40); return r.done > 0; });
    C.toast(r.far > r.done * .05 ? 'Copied, but the two sides differ in shape: check ' + r.far + ' points by eye' : (keepL ? 'Left copied to right' : 'Right copied to left')); return r;
  }
  function segsOf(o) { var s = S(o), j0 = joints0(o), J = K.J(); return s.names.map(function (n, i) { var c = []; s.names.forEach(function (m, k) { if (J[m] && J[n] && J[m].parent === J[n]) c.push([j0[i], j0[k]]); }); if (c.length) return c; var t = K.tip && K.tip(n); /* the hand reaches to the fingertips */ return [[j0[i], t ? new T.Vector3().fromArray(t).applyMatrix4(new T.Matrix4().fromArray(s.ib[i]).invert()).toArray() : j0[i]]]; }); }
  function strays(o) { var s = S(o), P = restWorld(o); return W.strays(s, P, s.n, segsOf(o), height(P)); }
  function tidy(o) { var s = S(o), J = K.J(), kin = s.names.map(function (n) { var L = []; s.names.forEach(function (m, k) { if (J[m] && J[n] && (J[m].parent === J[n] || J[n].parent === J[m])) L.push(k); }); return L; }), all = [], i; if (!s.byBody) W.tidy(s, restWorld(o), s.n, segsOf(o), kin); for (i = 0; i < s.n; i++) all.push([i, .5]); W.smooth(s, all, links(o)); W.smooth(s, all, links(o)); done(o); }
  function check() { var o = skin(); if (!o) return []; found = strays(o); draw(); return found; }
  function fixStrays() { var o = skin(); if (!o) return; var L = found || strays(o); step(o, 'Fix stray weights', function (s) { var d = new Float32Array(s.nJ), by = new Map(); L.forEach(function (p) { if (!by.has(p[0])) by.set(p[0], []); by.get(p[0]).push(p[1]); }); by.forEach(function (js, i) { W.get(s, i, d); js.forEach(function (j) { d[j] = 0; }); W.put(s, i, d); }); return by.size > 0; }); found = strays(o); draw(); C.toast(found.length ? found.length + ' left. Rub those with Take away.' : 'Fixed'); }

  /* ---------- test bend: turns the bone for a look, always puts it back ---------- */
  function setBend(v) { var J = K.J(), n = jn(); if (!J[n]) return; if (!bend || bend.n !== n) { straighten(); var r = J[n].rotation; bend = { n: n, r: [r.x, r.y, r.z] }; } bendV = v; var q = bend.r.slice(); q['xyz'.indexOf(bendAx)] += v * Math.PI / 180; J[n].rotation.set(q[0], q[1], q[2]); C.drawScene(); paintNums(); }
  function straighten() { if (bend) { var g = K.J()[bend.n]; if (g) g.rotation.set(bend.r[0], bend.r[1], bend.r[2]); } bend = null; bendV = 0; }
  function joint(n) { straighten(); K.setJ(n); if (K.mark) K.mark(); var o = skin(); if (o) K.colors(o); draw(); }

  /* ---------- brush ---------- */
  function radius(o) { return size * (o._pjH || (o._pjH = height(restWorld(o)))); }
  function hit(e, o) { C.ray.setFromCamera(C.nd(e), C.cam); return C.ray.intersectObject(o, false)[0] || null; }
  function normalAt(o, h) { return h.face ? h.face.normal.clone().transformDirection(o.matrixWorld) : new T.Vector3(0, 1, 0); }
  function dab(o, h) {
    var s = S(o), j = ji(o); if (j < 0) return 0; var r = radius(o), e = o.matrixWorld.elements, P = o.geometry.attributes.position.array, N = o.geometry.attributes.normal.array, c = h.point, nn = normalAt(o, h), lock = lockArr(o), hr = heir(o, j), d = new Float32Array(s.nJ), list = [], r2 = r * r, cnt = 0;
    for (var i = 0; i < s.n; i++) {
      var x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2], X = e[0] * x + e[4] * y + e[8] * z + e[12] - c.x, Y = e[1] * x + e[5] * y + e[9] * z + e[13] - c.y, Z = e[2] * x + e[6] * y + e[10] * z + e[14] - c.z, q = X * X + Y * Y + Z * Z; if (q > r2) continue;
      if (!thru) { var a = N[3 * i], b = N[3 * i + 1], g = N[3 * i + 2]; if ((e[0] * a + e[4] * b + e[8] * g) * nn.x + (e[1] * a + e[5] * b + e[9] * g) * nn.y + (e[2] * a + e[6] * b + e[10] * g) * nn.z < -.05) continue; }
      var f = 1 - q / r2; f *= f; if (tool === 'smooth') list.push([i, f * str]); else if (W.add(s, i, j, (tool === 'less' ? -1 : 1) * f * str * .3, lock, hr, d)) cnt++;
    }
    return tool === 'smooth' ? W.smooth(s, list, links(o), lock) : cnt;
  }
  function showRing(o, h) {
    if (!ring) { var a = [], i; for (i = 0; i < 48; i++) a.push(Math.cos(i / 24 * Math.PI), Math.sin(i / 24 * Math.PI), 0); var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(a, 3)); ring = new T.LineLoop(g, new T.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true })); ring.renderOrder = 999; ring.raycast = function () {}; ring.userData.pjHelper = 1; ring.userData.keep = 1; C.scene.add(ring); }
    ring.visible = !!h; if (h) { var n = normalAt(o, h); ring.position.copy(h.point).addScaledVector(n, .002); ring.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), n); ring.scale.setScalar(radius(o)); }
  }
  function flush() { raf = 0; if (!stroke || !stroke.q.length) return; var o = stroke.o, c = 0, last = null; stroke.q.splice(0).forEach(function (e) { var h = hit(e, o); if (h) { c += dab(o, h); last = h; } }); if (last) showRing(o, last); if (c) { stroke.n += c; K.sync(o, true); K.colors(o); } }
  function down(e) {
    if (!active || e.target !== C.cv || e.__pjRt) return; var o = skin();
    if (stroke) { if (e.pointerType !== 'mouse') { var k = stroke; stroke = null; var s = S(k.o); s.idx.set(k.a); s.w.set(k.w); done(k.o); hand(k.id, k.x, k.y); passed.add(e.pointerId); } else { e.stopImmediatePropagation(); } return; }
    if (passed.size || !o || (e.pointerType === 'mouse' && (e.button || e.altKey || e.shiftKey || e.ctrlKey || e.metaKey))) { passed.add(e.pointerId); return; }
    var h = hit(e, o); if (!h) { passed.add(e.pointerId); return; }
    e.stopImmediatePropagation(); e.preventDefault(); if (window.PJQuest && PJQuest.arm) PJQuest.arm();
    if (tool === 'pick') { var sk = S(o), f = h.face, n = sk.names[W.heavy(sk, f.a)]; tool = 'add'; joint(n); C.toast(W.plain(n)); return; }
    if (locks[jn()]) { C.toast(W.plain(jn()) + ' is locked. Unlock it to paint.'); return; }
    try { C.cv.setPointerCapture(e.pointerId); } catch (x) {}
    stroke = { id: e.pointerId, o: o, a: S(o).idx.slice(), w: S(o).w.slice(), x: e.clientX, y: e.clientY, q: [{ clientX: e.clientX, clientY: e.clientY }], n: 0 }; if (!raf) raf = requestAnimationFrame(flush);
  }
  function move(e) {
    if (!active) return;
    if (stroke && e.pointerId === stroke.id) { e.stopImmediatePropagation(); if (Math.hypot(e.clientX - stroke.x, e.clientY - stroke.y) < 3) return; stroke.x = e.clientX; stroke.y = e.clientY; stroke.q.push({ clientX: e.clientX, clientY: e.clientY }); if (stroke.q.length > 3) stroke.q.splice(1, 1); if (!raf) raf = requestAnimationFrame(flush); }
    else if (!stroke && e.pointerType === 'mouse' && !e.buttons && e.target === C.cv) { var o = skin(); if (o) { var h = hit(e, o); showRing(o, h); if (ring) C.drawScene(); } }
  }
  function up(e) { passed.delete(e.pointerId); if (!stroke || e.pointerId !== stroke.id) return; e.stopImmediatePropagation(); flush(); var k = stroke; stroke = null; if (k.n) { keep(k.o, tool === 'smooth' ? 'Smooth weights' : 'Paint weights', k.a, k.w); found = null; draw(); } }
  function hand(id, x, y) { passed.add(id); try { var ev = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, composed: true, pointerId: id, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, button: 0, buttons: 1 }); ev.__pjRt = true; C.cv.dispatchEvent(ev); } catch (err) {} }

  /* ---------- panel ---------- */
  function ic(k) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICON[k] + '"/>' + (k === 'pick' ? '<circle cx="12" cy="12" r="5"/>' : '') + '</svg>'; }
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; if (t === 'button') e.type = 'button'; return e; }
  function btn(p, t, f, c, on) { var b = el('button', c, t); b.onclick = f; if (on !== undefined) b.setAttribute('aria-pressed', String(!!on)); p.append(b); return b; }
  function group(p, t) { var g = el('div', 'rt-g'); g.append(el('small', '', t)); p.append(g); return g; }
  function range(p, t, a, b, s, v, fmt, f) { var l = el('label'), h = el('span', '', t + ' '), o = el('output', '', fmt(v)), i = el('input'); i.type = 'range'; i.min = a; i.max = b; i.step = s; i.value = v; i.setAttribute('aria-label', t); i.oninput = function () { o.textContent = fmt(+i.value); f(+i.value); }; h.append(o); l.append(h, i); p.append(l); return i; }
  function paintNums() {}
  function draw() {
    if (!bar || !active) return; var body = bar.querySelector('.rt-body'), sc = [body.scrollTop, body.scrollLeft], js = bar.querySelector('.wt-j'), jx = js ? js.scrollLeft : 0, o = skin(), g, r; body.textContent = ''; bar.dataset.at = o ? 'fix' : 'start';
    if (!K.rig()) { g = group(body, 'First, bones'); g.append(el('p', 'rt-help', 'There is no skeleton yet. Add one, line it up with your character, then come back here.')); btn(g, 'Go to bones', function () { PJModes.tool('Rig'); }, 'rt-done'); return; }
    if (!o) {
      g = group(body, 'Join skin to bones'); var L = C.objs.filter(function (m) { return m.isMesh && m.visible && !m.userData.locked && m.geometry && m.geometry.attributes.position; });
      g.append(el('p', 'rt-help', L.length ? 'Pick the character. Every part of it will follow the closest bones.' : 'Add or show the character mesh first.'));
      L.slice(0, 12).forEach(function (m) { btn(g, m.name, function () { if (m.userData.skin) { C.select(m); enterMesh(); } else bind(m); }, m === C.sel ? 'rt-done' : ''); }); return;
    }
    var s = S(o), n = jn(), tl = el('div', 'rt-tools'); tl.setAttribute('role', 'toolbar');
    TOOLS.forEach(function (t) { var b = el('button'); b.innerHTML = ic(t[0]) + '<span></span>'; b.lastChild.textContent = t[1]; b.setAttribute('aria-pressed', String(tool === t[0])); b.dataset.wt = t[0]; b.onclick = function () { tool = t[0]; draw(); }; tl.append(b); }); body.append(tl);
    js = el('div', 'wt-j'); js.setAttribute('role', 'listbox'); js.setAttribute('aria-label', 'Bone'); s.names.forEach(function (m) { var b = btn(js, (locks[m] ? '\u{1F512} ' : '') + W.plain(m), function () { joint(m); }, '', m === n); b.dataset.j = m; }); body.append(js);
    body.append(el('p', 'rt-help', TOOLS.filter(function (t) { return t[0] === tool; })[0][2]));
    g = group(body, 'Brush'); range(g, 'Size', .02, .4, .01, size, function (v) { return Math.round(v * 100) + '%'; }, function (v) { size = v; }); range(g, 'Strength', .05, 1, .05, str, function (v) { return Math.round(v * 100) + '%'; }, function (v) { str = v; }); btn(g, 'Paint through to the back', function () { thru = !thru; draw(); }, '', thru);
    g = group(body, 'Test a bend: ' + W.plain(n)); r = el('div', 'rt-row'); [['x', 'Nod'], ['y', 'Turn'], ['z', 'Tilt']].forEach(function (a) { btn(r, a[1], function () { var v = bendV; straighten(); bendAx = a[0]; if (v) setBend(v); draw(); }, '', bendAx === a[0]); }); g.append(r); range(g, 'Angle', -120, 120, 1, bendV, function (v) { return v + '°'; }, setBend); btn(g, 'Straighten', function () { straighten(); C.drawScene(); draw(); });
    g = group(body, 'Whole skin'); r = el('div', 'rt-row'); btn(r, 'Left to right', function () { mirror(true); }); btn(r, 'Right to left', function () { mirror(false); }); g.append(r); btn(g, 'Smooth all', smoothAll); btn(g, locks[n] ? 'Unlock ' + W.plain(n) : 'Lock ' + W.plain(n), function () { locks[n] = !locks[n]; draw(); }, '', !!locks[n]); btn(g, 'Start again', function () { bind(o); });
    g = group(body, 'Check'); if (found) { var pts = new Set(found.map(function (p) { return p[0]; })).size; g.append(el('div', 'rt-v ' + (pts ? 'warn' : 'good'), pts ? pts + (pts === 1 ? ' point is' : ' points are') + ' pulled by a far-away bone' : 'Every point follows a bone near it')); if (pts) btn(g, 'Fix them', fixStrays, 'rt-done'); } btn(g, found ? 'Check again' : 'Find wrong pulls', check);
    var u = bar.querySelector('.rt-stat'), c = 0, j = ji(o); for (var i = 0; i < s.n; i++) if (W.of(s, i, j) > .05) c++; u.textContent = W.plain(n) + ' pulls ' + Math.round(c / s.n * 100) + '% of the skin';
    body.scrollTop = sc[0]; body.scrollLeft = sc[1]; js.scrollLeft = jx; var on = js.querySelector('[aria-pressed=true]'); if (on) { if (on.offsetLeft < js.scrollLeft || on.offsetLeft + on.offsetWidth > js.scrollLeft + js.clientWidth) js.scrollLeft = on.offsetLeft - 30; if (on.offsetTop < js.scrollTop || on.offsetTop + on.offsetHeight > js.scrollTop + js.clientHeight) js.scrollTop = on.offsetTop - 30; }
  }
  function build() {
    if (bar) return; bar = el('section'); bar.id = 'pjWeightBar'; bar.setAttribute('aria-label', 'Skin weights'); bar.innerHTML = '<div class="rt-stat" aria-live="polite"></div><div class="rt-body"></div>';
    var base = document.getElementById('pj-retopo-css'), st = el('style'); st.id = 'pj-weights-css';
    st.textContent = (base ? base.textContent.replace(/#pjRetopoBar/g, '#pjWeightBar').replace(/pj-retopo/g, 'pj-weights') : '') +
      '#pjWeightBar .rt-tools{grid-template-columns:repeat(2,minmax(0,1fr))}#pjWeightBar .wt-j{position:relative;display:flex;flex-wrap:wrap;gap:4px;max-height:148px;overflow:auto;scrollbar-width:thin;overscroll-behavior:contain}#pjWeightBar .wt-j button{flex:1 0 auto;min-height:36px;font-size:11px}' +
      '@media (pointer:coarse){#pjWeightBar .wt-j button{min-height:44px}}@media (max-width:760px) and (orientation:portrait),(max-width:760px) and (min-height:541px){#pjWeightBar .rt-tools{grid-template-columns:none}#pjWeightBar .wt-j{flex-wrap:nowrap;max-height:none;overflow:auto hidden;touch-action:pan-x}#pjWeightBar[data-at=fix] .rt-body{max-height:min(214px,27dvh)!important}#pjWeightBar .rt-stat{display:block!important}}';
    document.head.append(st); document.querySelector('#shell').append(bar);
  }
  function enterMesh() { var o = skin(); found = null; if (K.rig()) K.mark(); if (o) { delete o._pjH; if (ji(o) < 0) K.setJ(S(o).names[0]); K.show(true); K.colors(o); } else K.show(false); draw(); }
  function enter() {
    if (active) return; active = true; build(); B.classList.add('pj-weights');
    if (K.rig() && !skin()) { var m = C.objs.filter(function (o) { return o.userData.skin && o.visible && !o.userData.locked; })[0]; if (m) C.select(m); }
    enterMesh(); dispatchEvent(new Event('resize'));
  }
  function leave() { if (!active) return; active = false; stroke = null; straighten(); if (ring) ring.visible = false; K.SK.paint = 0; K.show(false); if (K.rig()) K.mark(); B.classList.remove('pj-weights'); C.drawScene(); dispatchEvent(new Event('resize')); }
  function init() {
    C = window.__pjCore; K = window.__pjSkin; if (!C || !K || !K.colors || !document.querySelector('#shell')) return false; T = C.THREE;
    addEventListener('pointerdown', down, true); addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
    var sel = null; setInterval(function () { if (active && !stroke && C.sel !== sel) { sel = C.sel; enterMesh(); } }, 250);
    var f = function () { if (B.dataset.ws === 'Weights') enter(); else leave(); }; new MutationObserver(f).observe(B, { attributes: true, attributeFilter: ['data-ws'] }); f(); return true;
  }
  root.PJWeights = { maths: W, bind: bind, mirror: mirror, smoothAll: smoothAll, check: check, fix: fixStrays, bend: setBend, straighten: straighten, joint: joint, tool: function (t) { tool = t; draw(); }, brush: function (a, b) { size = a; str = b; draw(); }, lock: function (n, v) { locks[n] = v; draw(); }, refresh: function () { if (active) enterMesh(); /* undo swaps the geometry, so the colour map is built again on the new one */ }, state: function () { return { active: active, tool: tool, joint: K.cur(), found: found && found.length }; } };
  var tries = 0; (function wait() { if (!init() && tries++ < 100) setTimeout(wait, 120); })();
})(typeof window !== 'undefined' ? window : this);
