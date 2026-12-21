/* PJ Studio mesh health (December 2026).
   Pure typed-array code with no THREE and no DOM, so it runs in the page, in a worker and in Node tests.
   One topology pass (welded points, edges with their two faces, components) feeds every check and every fix, and is the base
   that decimation, UV and baking tools reuse (PJHealth.topo).
   Budget: one pass, no per-face objects; over MAX_TRIS it refuses and says why, so a phone is never frozen by a check. */
(function (root) {
  'use strict';
  var MAX_TRIS = 250000;

  /* pos: Float32Array xyz. index: Uint32Array|Uint16Array|null (null: every 3 points are a triangle). uv: optional Float32Array (keeps seams when welding). */
  function topo(pos, index, uv, tolRel) {
    var n = pos.length / 3, L = index ? index.length : n, nt = (L / 3) | 0, i, k;
    var mnx = 1e30, mny = 1e30, mnz = 1e30, mxx = -1e30, mxy = -1e30, mxz = -1e30;
    for (i = 0; i < n; i++) {
      var x = pos[3 * i], y = pos[3 * i + 1], z = pos[3 * i + 2];
      if (x < mnx) mnx = x; if (x > mxx) mxx = x; if (y < mny) mny = y; if (y > mxy) mxy = y; if (z < mnz) mnz = z; if (z > mxz) mxz = z;
    }
    var diag = Math.hypot(mxx - mnx, mxy - mny, mxz - mnz) || 1, q = diag * (tolRel || 1e-6), inv = 1 / q;
    /* weld by position (and by uv when given, so texture seams stay) */
    var map = new Uint32Array(n), rep = [], H = new Map(), nw = 0;
    for (i = 0; i < n; i++) {
      var key = Math.round(pos[3 * i] * inv) + ',' + Math.round(pos[3 * i + 1] * inv) + ',' + Math.round(pos[3 * i + 2] * inv);
      if (uv) key += ',' + Math.round(uv[2 * i] * 1e5) + ',' + Math.round(uv[2 * i + 1] * 1e5);
      var w = H.get(key);
      if (w === undefined) { w = nw++; H.set(key, w); rep.push(i); }
      map[i] = w;
    }
    var T = [], degenerate = [], f, a, b, c;
    for (f = 0; f < nt; f++) {
      a = map[index ? index[3 * f] : 3 * f]; b = map[index ? index[3 * f + 1] : 3 * f + 1]; c = map[index ? index[3 * f + 2] : 3 * f + 2];
      var ra = rep[a] * 3, rb = rep[b] * 3, rc = rep[c] * 3;
      var ux = pos[rb] - pos[ra], uy = pos[rb + 1] - pos[ra + 1], uz = pos[rb + 2] - pos[ra + 2], vx = pos[rc] - pos[ra], vy = pos[rc + 1] - pos[ra + 1], vz = pos[rc + 2] - pos[ra + 2];
      var cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx, area2 = Math.sqrt(cx * cx + cy * cy + cz * cz);
      if (a === b || b === c || a === c || area2 < q * q) { degenerate.push(f); continue; }
      T.push(a, b, c, f);                    /* welded ids, then the original face number */
    }
    var nf = T.length / 4;
    /* edges: key a*nw+b with a<b; up to two faces stored, a third counts as non-manifold */
    var E = new Map(), ea = [], eb = [], ec = [], ef0 = [], ef1 = [], ed0 = [], ed1 = [], e;
    for (f = 0; f < nf; f++) {
      for (k = 0; k < 3; k++) {
        a = T[4 * f + k]; b = T[4 * f + (k + 1) % 3];
        var lo = a < b ? a : b, hi = a < b ? b : a, fwd = a < b ? 1 : 0, kk = lo * nw + hi;
        e = E.get(kk);
        if (e === undefined) { e = ea.length; E.set(kk, e); ea.push(lo); eb.push(hi); ec.push(1); ef0.push(f); ef1.push(-1); ed0.push(fwd); ed1.push(0); }
        else { if (ec[e] === 1) { ef1[e] = f; ed1[e] = fwd; } ec[e]++; }
      }
    }
    /* components by union-find over faces that share an edge */
    var par = new Int32Array(nf); for (f = 0; f < nf; f++) par[f] = f;
    var find = function (x) { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    for (e = 0; e < ea.length; e++) if (ef1[e] >= 0) { var r1 = find(ef0[e]), r2 = find(ef1[e]); if (r1 !== r2) par[r1] = r2; }
    var comp = new Int32Array(nf), cid = new Map(), nc = 0;
    for (f = 0; f < nf; f++) { var r = find(f); var g = cid.get(r); if (g === undefined) { g = nc++; cid.set(r, g); } comp[f] = g; }
    return { n: n, nw: nw, map: map, rep: rep, T: T, nf: nf, nt: nt, degenerate: degenerate, ea: ea, eb: eb, ec: ec, ef0: ef0, ef1: ef1, ed0: ed0, ed1: ed1, comp: comp, nc: nc, diag: diag, q: q, pos: pos };
  }

  function volumes(t) {
    var v = new Float64Array(t.nc), p = t.pos, rep = t.rep, T = t.T;
    for (var f = 0; f < t.nf; f++) {
      var a = rep[T[4 * f]] * 3, b = rep[T[4 * f + 1]] * 3, c = rep[T[4 * f + 2]] * 3;
      v[t.comp[f]] += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6;
    }
    return v;
  }

  /* The report. Every issue has an id, a plain label, a count, a severity and, where there is one, the fix that clears it.
     "split" (points repeated at one place) is information, not an error: flat-shaded and UV-seamed meshes have them on purpose. */
  function analyze(pos, index, uv, opts) {
    opts = opts || {};
    var nTris = index ? index.length / 3 : pos.length / 9;
    if (nTris > (opts.maxTris || MAX_TRIS)) return { refused: true, tris: nTris, reason: 'Too dense to check on this device (' + Math.round(nTris / 1000) + 'k triangles; limit ' + Math.round((opts.maxTris || MAX_TRIS) / 1000) + 'k). Reduce it first or check a part.' };
    var t = topo(pos, index, null), ne = t.ea.length, i, f;   /* faults are judged by position only: a UV seam is not a hole */
    var nonMan = [], boundary = [], flipped = [], used = new Uint8Array(t.nw);
    for (f = 0; f < t.nf; f++) { used[t.T[4 * f]] = used[t.T[4 * f + 1]] = used[t.T[4 * f + 2]] = 1; }
    for (i = 0; i < ne; i++) {
      if (t.ec[i] > 2) nonMan.push(i);
      else if (t.ec[i] === 1) boundary.push(i);
      else if (t.ed0[i] === t.ed1[i]) flipped.push(i);      /* two faces walk the shared edge the same way: one is turned the wrong way round */
    }
    var loose = [], splitCount = t.n - t.nw;
    /* points that no triangle uses (after welding) */
    var usedOrig = new Uint8Array(t.n);
    for (f = 0; f < t.nf; f++) { var o = t.T[4 * f + 3]; for (var k = 0; k < 3; k++) usedOrig[index ? index[3 * o + k] : 3 * o + k] = 1; }
    for (i = 0; i < t.n; i++) if (!usedOrig[i] && t.rep[t.map[i]] === i) loose.push(i);
    var vol = volumes(t), closed = new Uint8Array(t.nc).fill(1);
    for (i = 0; i < boundary.length; i++) closed[t.comp[t.ef0[boundary[i]]]] = 0;
    for (i = 0; i < nonMan.length; i++) closed[t.comp[t.ef0[nonMan[i]]]] = 0;
    var inverted = [], cc;
    for (cc = 0; cc < t.nc; cc++) if (closed[cc] && vol[cc] < -t.q * t.q * t.q) inverted.push(cc);
    var minE = 1e30, maxE = 0, p = t.pos;
    for (i = 0; i < ne; i++) { var a = t.rep[t.ea[i]] * 3, b = t.rep[t.eb[i]] * 3, d = Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]); if (d < minE) minE = d; if (d > maxE) maxE = d; }
    var issues = [];
    var add = function (id, label, count, sev, fix, hint) { if (count) issues.push({ id: id, label: label, count: count, severity: sev, fix: fix || null, hint: hint || '' }); };
    add('nonmanifold', 'Edges shared by 3 or more faces', nonMan.length, 'error', null, 'Fins and T-joins break subdivision, UV unwrap and baking. Delete or split the extra faces.');
    add('degenerate', 'Zero-area triangles', t.degenerate.length, 'error', 'degenerate', 'Triangles with no area shade wrongly and stop decimation.');
    add('flipped', 'Faces turned the wrong way round', flipped.length, 'error', 'winding', 'Neighbouring faces disagree on which side is outside.');
    add('inverted', 'Closed pieces turned inside out', inverted.length, 'error', 'winding', 'The whole piece faces inward, so lighting and booleans come out backwards.');
    add('loose', 'Unused points', loose.length, 'warn', 'loose', 'Points that belong to no face. Safe to delete.');
    add('holes', 'Open edges (holes or seams)', boundary.length, 'warn', null, 'Fine for a plane or a cut-open shell; a problem for a solid you want to print or bake.');
    add('pieces', 'Separate pieces', t.nc > 1 ? t.nc : 0, 'info', null, 'More than one connected piece in this object.');
    add('split', 'Points repeated at the same place', splitCount > 0 ? splitCount : 0, 'info', 'weld', 'Normal for flat shading or UV seams. Welding merges them (UV seams are kept).');
    if (t.nc === 1 && !boundary.length && !nonMan.length && vol[0] >= 0) { /* watertight */ }
    return {
      refused: false, tris: t.nf, points: t.nw, pieces: t.nc, watertight: !boundary.length && !nonMan.length && t.nf > 0,
      edgeMin: minE === 1e30 ? 0 : minE, edgeMax: maxE, edgeRatio: minE > 0 && minE !== 1e30 ? maxE / minE : 0,
      issues: issues, errors: issues.filter(function (x) { return x.severity === 'error'; }).length, warnings: issues.filter(function (x) { return x.severity === 'warn'; }).length,
      /* positions to show on the model, as original point numbers (pairs for edges) */
      show: {
        nonmanifold: edgePairs(t, nonMan), holes: edgePairs(t, boundary), flipped: edgePairs(t, flipped), loose: loose,
        degenerate: t.degenerate, inverted: faceList(t, inverted, comp0(t))
      }
    };
  }
  function comp0(t) { return t.comp; }
  function edgePairs(t, list) { var o = []; for (var i = 0; i < list.length; i++) { o.push(t.rep[t.ea[list[i]]], t.rep[t.eb[list[i]]]); } return o; }
  function faceList(t, comps, comp) { var s = {}, o = [], i, f; for (i = 0; i < comps.length; i++) s[comps[i]] = 1; for (f = 0; f < t.nf; f++) if (s[comp[f]]) o.push(t.T[4 * f + 3]); return o; }

  /* ---- fixes: each returns { pos, index, uv } for a fresh indexed mesh, never touching the input ---- */
  function rebuild(t, pos, uv, tris) {
    /* tris: flat welded-id triples; keep only used points, in first-use order */
    var remap = new Int32Array(t.nw).fill(-1), np = 0, i;
    for (i = 0; i < tris.length; i++) if (remap[tris[i]] < 0) remap[tris[i]] = np++;
    var P = new Float32Array(3 * np), U = uv ? new Float32Array(2 * np) : null, I = new Uint32Array(tris.length);
    for (i = 0; i < t.nw; i++) if (remap[i] >= 0) { var o = t.rep[i]; P[3 * remap[i]] = pos[3 * o]; P[3 * remap[i] + 1] = pos[3 * o + 1]; P[3 * remap[i] + 2] = pos[3 * o + 2]; if (U) { U[2 * remap[i]] = uv[2 * o]; U[2 * remap[i] + 1] = uv[2 * o + 1]; } }
    for (i = 0; i < tris.length; i++) I[i] = remap[tris[i]];
    return { pos: P, index: I, uv: U };
  }
  function keptTris(t) { var o = []; for (var f = 0; f < t.nf; f++) o.push(t.T[4 * f], t.T[4 * f + 1], t.T[4 * f + 2]); return o; }

  var FIX = {
    /* merge repeated points and drop zero-area triangles and unused points in one go */
    weld: function (pos, index, uv) { var t = topo(pos, index, uv); return rebuild(t, pos, uv, keptTris(t)); },
    degenerate: function (pos, index, uv) { var t = topo(pos, index, uv); return rebuild(t, pos, uv, keptTris(t)); },
    loose: function (pos, index, uv) { var t = topo(pos, index, uv); return rebuild(t, pos, uv, keptTris(t)); },
    /* one consistent outside per connected piece, then closed pieces that enclose negative volume are turned over */
    winding: function (pos, index, uv) {
      var t = topo(pos, index, uv), nf = t.nf, flip = new Int8Array(nf).fill(-1), i, f;
      /* adjacency per face through edges that have exactly two faces */
      var adj = new Array(nf); for (f = 0; f < nf; f++) adj[f] = [];
      for (i = 0; i < t.ea.length; i++) if (t.ec[i] === 2) { adj[t.ef0[i]].push([t.ef1[i], t.ed0[i] === t.ed1[i] ? 1 : 0]); adj[t.ef1[i]].push([t.ef0[i], t.ed0[i] === t.ed1[i] ? 1 : 0]); }
      for (var s = 0; s < nf; s++) {
        if (flip[s] >= 0) continue; flip[s] = 0; var st = [s];
        while (st.length) { var x = st.pop(); for (i = 0; i < adj[x].length; i++) { var y = adj[x][i][0], need = flip[x] ^ adj[x][i][1]; if (flip[y] < 0) { flip[y] = need; st.push(y); } } }
      }
      var tris = []; for (f = 0; f < nf; f++) { if (flip[f]) tris.push(t.T[4 * f], t.T[4 * f + 2], t.T[4 * f + 1]); else tris.push(t.T[4 * f], t.T[4 * f + 1], t.T[4 * f + 2]); }
      /* signed volume per piece on the corrected faces */
      var vol = new Float64Array(t.nc), p = pos, rep = t.rep;
      for (f = 0; f < nf; f++) { var a = rep[tris[3 * f]] * 3, b = rep[tris[3 * f + 1]] * 3, c = rep[tris[3 * f + 2]] * 3; vol[t.comp[f]] += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]); }
      var closed = new Uint8Array(t.nc).fill(1); for (i = 0; i < t.ea.length; i++) if (t.ec[i] !== 2) closed[t.comp[t.ef0[i]]] = 0;
      for (f = 0; f < nf; f++) if (closed[t.comp[f]] && vol[t.comp[f]] < 0) { var tmp = tris[3 * f + 1]; tris[3 * f + 1] = tris[3 * f + 2]; tris[3 * f + 2] = tmp; }
      return rebuild(t, pos, uv, tris);
    }
  };

  root.PJHealth = { topo: topo, analyze: analyze, fix: function (id, pos, index, uv) { return FIX[id] ? FIX[id](pos, index, uv) : null; }, MAX_TRIS: MAX_TRIS };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.PJHealth;
})(typeof self !== 'undefined' ? self : this);
