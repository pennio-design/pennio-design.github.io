/* P & J Studio, fit bones to a body (December 2026).
   Reads where a standing figure's arms, legs, neck and spine really are, so a ready-made skeleton can follow them.
   Pure maths, no scene and no DOM: run scripts/pj-fit/test.js in Node.

   How: the mesh is turned into small blocks and filled. A hand is the end of a long thin tube, wherever the arm points,
   so each hand is found by walking away from the belly through the body, then the arm is walked back from the fingertips
   to the armpit. Legs, neck and spine are read from level slices with the arms taken out.
   Assumes: Y up, facing +Z, standing. What cannot be read is placed by average proportions and named in `guess`. */
(function (root) {
  'use strict';
  var NAMES = ['hips', 'spine', 'chest', 'neck', 'head', 'shoulderL', 'elbowL', 'wristL', 'shoulderR', 'elbowR', 'wristR', 'hipL', 'kneeL', 'ankleL', 'hipR', 'kneeR', 'ankleR'];
  function lerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }

  /* ---------- blocks: the surface, then everything the outside cannot reach ---------- */
  function blocks(P, n, ix, N) {
    var lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], i, a;
    for (i = 0; i < n; i++) for (a = 0; a < 3; a++) { var q = P[3 * i + a]; if (q < lo[a]) lo[a] = q; if (q > hi[a]) hi[a] = q; }
    var H = hi[1] - lo[1]; if (!(H > 0)) return null;
    var c = Math.max(H / N, Math.max(hi[0] - lo[0], hi[2] - lo[2]) / (2 * N)), o = [lo[0] - 1.5 * c, lo[1] - 1.5 * c, lo[2] - 1.5 * c];
    var nx = Math.ceil((hi[0] - o[0]) / c) + 2, ny = Math.ceil((hi[1] - o[1]) / c) + 2, nz = Math.ceil((hi[2] - o[2]) / c) + 2, S = new Uint8Array(nx * ny * nz), sx = 1, sy = nx, sz = nx * ny;
    var m = ix ? ix.length : n;
    for (var t = 0; t + 2 < m; t += 3) {
      var A = 3 * (ix ? ix[t] : t), B = 3 * (ix ? ix[t + 1] : t + 1), C = 3 * (ix ? ix[t + 2] : t + 2), ax = P[A], ay = P[A + 1], az = P[A + 2], ux = P[B] - ax, uy = P[B + 1] - ay, uz = P[B + 2] - az, vx = P[C] - ax, vy = P[C + 1] - ay, vz = P[C + 2] - az;
      var L = Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (ux - vx) * (ux - vx) + (uy - vy) * (uy - vy) + (uz - vz) * (uz - vz))), k = Math.max(1, Math.ceil(L / c * 1.5));
      for (var g = 0; g <= k; g++) for (var h = 0; h <= k - g; h++) { var s = g / k, w = h / k; S[((ax + ux * s + vx * w - o[0]) / c | 0) + sy * ((ay + uy * s + vy * w - o[1]) / c | 0) + sz * ((az + uz * s + vz * w - o[2]) / c | 0)] = 1; }
    }
    /* flood the outside; what is left is inside */
    var Q = new Int32Array(S.length), qh = 0, qt = 1; Q[0] = 0; S[0] = 2;
    while (qh < qt) {
      var p = Q[qh++], x = p % nx, y = (p / nx | 0) % ny, z = p / sz | 0;
      if (x > 0 && !S[p - 1]) { S[p - 1] = 2; Q[qt++] = p - 1; } if (x < nx - 1 && !S[p + 1]) { S[p + 1] = 2; Q[qt++] = p + 1; }
      if (y > 0 && !S[p - sy]) { S[p - sy] = 2; Q[qt++] = p - sy; } if (y < ny - 1 && !S[p + sy]) { S[p + sy] = 2; Q[qt++] = p + sy; }
      if (z > 0 && !S[p - sz]) { S[p - sz] = 2; Q[qt++] = p - sz; } if (z < nz - 1 && !S[p + sz]) { S[p + sz] = 2; Q[qt++] = p + sz; }
    }
    for (i = 0; i < S.length; i++) S[i] = S[i] === 2 ? 0 : 1;
    var G = { S: S, nx: nx, ny: ny, nz: nz, c: c, o: o, H: H, lo: lo, hi: hi, nb: [] };
    for (var dz = -1; dz < 2; dz++) for (var dy = -1; dy < 2; dy++) for (var dx = -1; dx < 2; dx++) if (dx || dy || dz) G.nb.push([dx + sy * dy + sz * dz, [0, 3, 4, 5][Math.abs(dx) + Math.abs(dy) + Math.abs(dz)]]);
    /* keep the biggest joined part: loose eyes and buttons would only confuse the walk */
    var seen = new Uint8Array(S.length), best = [0, 0], st = Q;
    for (i = 0; i < S.length; i++) if (S[i] && !seen[i]) { var cn = 0, sp = 0; st[sp++] = i; seen[i] = 1; while (sp) { p = st[--sp]; cn++; for (a = 0; a < 26; a++) { q = p + G.nb[a][0]; if (S[q] && !seen[q]) { seen[q] = 1; st[sp++] = q; } } } if (cn > best[0]) best = [cn, i]; }
    var K = new Uint8Array(S.length); sp = 0; st[sp++] = best[1]; K[best[1]] = 1; while (sp) { p = st[--sp]; for (a = 0; a < 26; a++) { q = p + G.nb[a][0]; if (S[q] && !K[q]) { K[q] = 1; st[sp++] = q; } } }
    G.S = K; G.count = best[0]; return G;
  }
  function pos(G, p) { return [G.o[0] + (p % G.nx + .5) * G.c, G.o[1] + ((p / G.nx | 0) % G.ny + .5) * G.c, G.o[2] + ((p / (G.nx * G.ny) | 0) + .5) * G.c]; }
  /* steps through the body from one block (3 = one block sideways). Buckets instead of a heap: the costs are 3, 4 and 5. */
  function walk(G, from, max) {
    var D = new Int32Array(G.S.length).fill(-1), B = [typeof from === 'number' ? [from] : from.slice()], order = []; B[0].forEach(function (p) { D[p] = 0; });
    for (var d = 0; d < B.length && d <= max; d++) { var L = B[d]; if (!L) continue; for (var i = 0; i < L.length; i++) { var p = L[i]; if (D[p] !== d) continue; order.push(p); for (var a = 0; a < 26; a++) { var q = p + G.nb[a][0], e = d + G.nb[a][1]; if (G.S[q] && (D[q] < 0 || D[q] > e)) { D[q] = e; (B[e] || (B[e] = [])).push(q); } } } B[d] = null; }
    return { D: D, order: order };
  }
  function nearest(G, w) { var b = -1, bd = 1e9; for (var p = 0; p < G.S.length; p++) if (G.S[p]) { var d = dist(pos(G, p), w); if (d < bd) { bd = d; b = p; } } return b; }

  /* ---------- one arm: from the fingertips to where the tube opens into the body ---------- */
  function tube(G, tip) {
    var c = G.c, H = G.H, W = walk(G, tip, Math.round(.62 * H / c * 3)), sh = [], i, k;
    W.order.forEach(function (p) { k = W.D[p] / 3 | 0; var s = sh[k] || (sh[k] = [0, 0, 0, 0]), q = pos(G, p); s[0]++; s[1] += q[0]; s[2] += q[1]; s[3] += q[2]; });
    var R = [], C = []; for (k = 0; k < sh.length; k++) { if (!sh[k]) break; C.push([sh[k][1] / sh[k][0], sh[k][2] / sh[k][0], sh[k][3] / sh[k][0]]); R.push(Math.sqrt(sh[k][0] / Math.PI) * c); }
    var S = R.map(function (r, i) { var a = 0, n = 0; for (var j = Math.max(0, i - 1); j <= Math.min(R.length - 1, i + 1); j++) { a += R[j]; n++; } return a / n; });
    /* the forearm sets the scale: the thinnest stretch after the hand */
    var a0 = Math.round(.1 * H / c), a1 = Math.min(S.length, Math.round(.24 * H / c)), thin = 1e9; for (i = a0; i < a1; i++) thin = Math.min(thin, S[i]);
    var end = -1; for (i = a0; i < S.length - 3; i++) if (S[i] > thin * 1.7 && S[i + 3] > S[i] * 1.12) { end = i; break; }
    if (end < 0) { end = S.length - 1; if (S.length * c > .55 * H) return null; }
    var L = end * c; return L > .22 * H && thin < .075 * H ? { C: C, R: S, end: end, L: L, D: W.D, tip: C[0], thin: thin } : null;
  }
  function bones(G, T, side, cx, sh) {
    var C = T.C, c = G.c, e = T.end, q = T.R.slice(Math.max(0, e - Math.round(.14 * G.H / c)), Math.max(2, e - 2)).sort(num), r = Math.min(q[q.length >> 1], 1.9 * T.thin); /* an upper arm is never twice as thick as its wrist end, so this cannot be the chest */
    while (e > T.end * .55 && T.R[e] > r * 1.25) e--; /* step back out of the body, to where the tube is still only arm */
    var o = C[Math.max(0, e - Math.round(.09 * G.H / c))], climb = (C[e][1] - o[1]) / (dist(C[e], o) || 1);
    if (climb < .6) while (e > T.end * .55 && side * (C[e][0] - cx) < .1 * G.H + .8 * r) e--; /* a raised arm stays thin well into the chest: no shoulder is nearer the middle than this */
    var back = Math.max(3, Math.round(.09 * G.H / c)), A = C[e], B = C[Math.max(0, e - back)], l = dist(A, B) || 1, u = [(A[0] - B[0]) / l, (A[1] - B[1]) / l, (A[2] - B[2]) / l];
    /* the ball of the shoulder sits inside the body, about one arm-width past the armpit, and never past the collarbone line */
    /* the joint sits about one arm-width under the top of the shoulder: carry on up the arm until that is all that is left above */
    var go = r, S; for (;; go += c * .5) { S = [A[0] + u[0] * go, A[1] + u[1] * go, A[2] + u[2] * go]; if (go > 3.8 * r || side * (S[0] - cx) < .092 * G.H || above(G, S) < 1.05 * r) break; }
    /* sit it between the front and back of the body there: a raised or swung-back arm pulls the line off centre */
    var f = depth(G, S, 1), b0 = depth(G, S, -1); if (f + b0 < .2 * G.H) S[2] += (f - b0) / 4;
    var arc = [0], i; for (i = 1; i <= e; i++) arc.push(arc[i - 1] + dist(C[i], C[i - 1])); var all = arc[e] + go;
    function at(s) { for (var i = 1; i <= e; i++) if (arc[i] >= s) return lerp(C[i - 1], C[i], (s - arc[i - 1]) / (arc[i] - arc[i - 1] || 1)); return lerp(C[e], S, Math.min(1, (s - arc[e]) / (go || 1))); }
    /* wrist: the narrowest place near a hand's length up (average hand is a quarter of the arm) */
    var bw = 1e9, ws = .25 * all; for (i = 0; i <= e; i++) { var t = arc[i] / all; if (t < .19 || t > .33) continue; var v = T.R[i] / T.thin + 6 * Math.pow(t - .255, 2) * 10; if (v < bw) { bw = v; ws = arc[i]; } }
    /* elbow: where two straight bones fit the arm best, held near the average place when the arm is straight */
    var Wp = at(ws), rest = all - ws, be = 1e9, es = 0; for (t = .34; t <= .58; t += .01) { var E = at(ws + rest * t), err = 0, n = 0; for (i = 0; i <= e; i++) if (arc[i] > ws) { err += Math.pow(Math.min(seg(C[i], Wp, E), seg(C[i], E, S)) / G.H, 2); n++; } err = Math.sqrt(err / n) + .05 * Math.pow(t - .45, 2); if (err < be) { be = err; es = ws + rest * t; } }
    return { shoulder: S, elbow: at(es), wrist: Wp, tip: T.tip, r: r };
  }
  function above(G, w) { var x = (w[0] - G.o[0]) / G.c | 0, y = (w[1] - G.o[1]) / G.c | 0, z = (w[2] - G.o[2]) / G.c | 0, n = 0; while (y + n < G.ny && G.S[x + G.nx * (y + n) + G.nx * G.ny * z]) n++; return n * G.c; }
  function depth(G, w, d) { var x = (w[0] - G.o[0]) / G.c | 0, y = (w[1] - G.o[1]) / G.c | 0, z = (w[2] - G.o[2]) / G.c | 0, n = 0; while (z + d * n >= 0 && z + d * n < G.nz && G.S[x + G.nx * y + G.nx * G.ny * (z + d * n)]) n++; return n * G.c; }
  function seg(p, a, b) { var u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = u[0] * u[0] + u[1] * u[1] + u[2] * u[2], t = l ? ((p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1] + (p[2] - a[2]) * u[2]) / l : 0; t = Math.max(0, Math.min(1, t)); return dist(p, [a[0] + u[0] * t, a[1] + u[1] * t, a[2] + u[2] * t]); }

  /* ---------- level slices with the arms taken out: every separate patch, biggest first ---------- */
  function slices(G, off) {
    var out = [], nx = G.nx, ny = G.ny, nz = G.nz, sz = nx * ny, seen = new Uint8Array(G.S.length), st = [];
    for (var y = 0; y < ny; y++) { var L = [];
      for (var z = 0; z < nz; z++) for (var x = 0; x < nx; x++) { var p = x + nx * y + sz * z; if (!G.S[p] || seen[p] || (off && off[p])) continue;
        var s = { n: 0, x: 0, z: 0, x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 }; st.push(p); seen[p] = 1;
        while (st.length) { var q = st.pop(), w = pos(G, q); s.n++; s.x += w[0]; s.z += w[2]; s.x0 = Math.min(s.x0, w[0]); s.x1 = Math.max(s.x1, w[0]); s.z0 = Math.min(s.z0, w[2]); s.z1 = Math.max(s.z1, w[2]);
          for (var dz = -1; dz < 2; dz++) for (var dx = -1; dx < 2; dx++) { var t = q + dx + sz * dz; if (G.S[t] && !seen[t] && !(off && off[t])) { seen[t] = 1; st.push(t); } } }
        s.x /= s.n; s.z /= s.n; s.a = s.n * G.c * G.c; L.push(s); }
      L.sort(function (a, b) { return b.n - a.n; }); L.y = G.o[1] + (y + .5) * G.c; out.push(L); }
    return out;
  }

  /* ---------- the whole figure ---------- */
  /* arms close to the body need finer blocks: only then pay for a second look */
  function human(P, n, ix, opt) { var a = read(P, n, ix, opt || {}); if (a && a.guess.indexOf('arms') >= 0 && !(opt && opt.N)) { var b = read(P, n, ix, { N: 180 }); if (b && b.guess.length < a.guess.length) a = b; } return a; }
  function read(P, n, ix, opt) {
    var G = blocks(P, n, ix, opt.N || 110); if (!G) return null;
    var H = G.H, y0 = G.lo[1], c = G.c, guess = [], J = {}, tips = {}, i, k, s, cx, S0 = slices(G);
    /* the middle: the median centre of the biggest patch between the knees and the head */
    var xs = [], zs = []; S0.forEach(function (L) { var t = (L.y - y0) / H; if (t > .45 && t < .95 && L[0]) { xs.push(L[0].x); zs.push(L[0].z); } }); xs.sort(num); zs.sort(num); if (!xs.length) return null; cx = xs[xs.length >> 1]; var cz = zs[zs.length >> 1];
    /* ends of the body, farthest first */
    var D = walk(G, nearest(G, [cx, y0 + .6 * H, cz]), 1e9), arms = {}, hid = new Uint8Array(G.S.length);
    [1, -1].forEach(function (s) {
      var used = new Uint8Array(G.S.length), tries = 0; for (i = D.order.length - 1; i >= 0 && tries < 7; i--) { var p = D.order[i]; if (used[p]) continue; var q = pos(G, p), x = s * (q[0] - cx); if (x < .06 * H || q[1] < y0 + .2 * H) continue;
        var top = true; for (var a = 0; a < 26 && top; a++) { var b = p + G.nb[a][0]; if (G.S[b] && D.D[b] > D.D[p]) top = false; } if (!top) continue;
        tries++; walk(G, p, Math.round(.1 * H / c * 3)).order.forEach(function (b) { used[b] = 1; }); var T = tube(G, p); if (T && s * (T.C[T.end][0] - cx) > 0) { arms[s] = T; break; } } });
    [1, -1].forEach(function (s) { var T = arms[s]; if (T) for (i = 0; i < hid.length; i++) if (T.D[i] >= 0 && T.D[i] < 3 * T.end) hid[i] = 1; });
    var SL = slices(G, hid), row = function (y) { return SL[Math.max(0, Math.min(SL.length - 1, Math.round((y - G.o[1]) / c - .5)))]; }, mid = function (L) { var b = null; L.forEach(function (s) { if (s.x0 - c <= cx && s.x1 + c >= cx && (!b || s.n > b.n)) b = s; }); return b; };
    var A = {}; [1, -1].forEach(function (s) { if (!arms[s]) return; var b = bones(G, arms[s], s, cx), x = s * (b.shoulder[0] - cx), up = (b.shoulder[1] - y0) / H;
      /* a shoulder in the head, the hips or the middle of the body means it followed the wrong thing */
      if (x > .05 * H && x < .24 * H && up > .5 && up < .9 && dist(b.shoulder, b.wrist) > .12 * H) A[s] = b; else for (i = 0; i < hid.length; i++) hid[i] = 0; });

    /* neck: the narrowest slice between the shoulders and the widest part of the head */
    var top = G.hi[1], from = A[1] || A[-1] ? ((A[1] || A[-1]).shoulder[1] + (A[-1] || A[1]).shoulder[1]) / 2 : y0 + .66 * H; from = Math.min(from, y0 + .84 * H);
    var wid = SL.map(function (L) { var m = mid(L); return m ? m.x1 - m.x0 + c : 0; }), yi = function (y) { return Math.max(0, Math.min(SL.length - 1, Math.round((y - G.o[1]) / c - .5))); }, nk = -1, nw = 1e9;
    for (k = yi(from + .02 * H); k < yi(top - .03 * H); k++) { if (!wid[k]) continue; if (wid[k] < nw - 1e-9) { nw = wid[k]; nk = k; } else if (wid[k] > nw * 1.1 + c && SL[k].y > SL[nk].y + .015 * H) break; }
    var ok = nk > 0 && k < yi(top - .03 * H);
    var nY = ok ? SL[nk].y : (guess.push('neck'), from + .3 * (top - from)), nM = mid(row(nY)) || { x: cx, z: cz };

    /* arms that could not be read hang by the sides at average length */
    var sY = nY - .055 * H;
    [1, -1].forEach(function (s) { if (A[s]) return; var o = A[-s], f = function (p) { return [2 * cx - p[0], p[1], p[2]]; };
      if (o) { A[s] = { shoulder: f(o.shoulder), elbow: f(o.elbow), wrist: f(o.wrist), tip: f(o.tip), r: o.r }; guess.push(s > 0 ? 'left arm' : 'right arm'); return; } if (s < 0) return;
      var m = mid(row(sY - .03 * H)), h = m ? Math.min(.16 * H, (m.x1 - m.x0) / 2) : .13 * H, bl = sY - y0, z = m ? m.z : cz; [1, -1].forEach(function (s) { var x = cx + s * h * .82, X = cx + s * h * .95; A[s] = { shoulder: [x, sY, z], elbow: [X, sY - .23 * bl, z], wrist: [X, sY - .41 * bl, z + .02 * H], tip: [X, sY - .54 * bl, z + .03 * H], r: .035 * H }; }); guess.push('arms'); });

    /* legs: two separate patches, one each side, from the ankles up to where they join */
    var hipMax = y0 + .6 * (nY - y0) / .82, legs = [], join = -1, foot = {}; for (k = yi(y0 + .05 * H); k < yi(y0 + .62 * H); k++) { var l = null, r = null; SL[k].forEach(function (q) { if (q.a < .0004 * H * H) return; if (q.x0 > cx - 2 * c && q.x > cx + .015 * H) l = l || q; else if (q.x1 < cx + 2 * c && q.x < cx - .015 * H) r = r || q; }); if (l && r) legs[k] = { 1: l, '-1': r }; }
    for (k = yi(y0 + .07 * H); k < legs.length; k++) if (legs[k]) { if (join < 0 || k - join < 4) join = k; else break; } else if (join >= 0 && k - join >= 4) break;
    /* thighs that touch are not joined yet: the slice is still pinched in the middle */
    var apart = join >= 0 ? SL[join].y : 0; /* the last height with two clean legs */
    if (join >= 0 && SL[join].y > y0 + .2 * H) while (join < yi(y0 + .6 * H) && pinched(join + 1)) join++;
    function pinched(k) { var mx = 0, md = 1e9, x0 = (cx - G.o[0]) / c | 0, w = Math.round(.12 * H / c); for (var x = Math.max(0, x0 - w); x <= Math.min(G.nx - 1, x0 + w); x++) { var n = 0; for (var z = 0; z < G.nz; z++) { var p = x + G.nx * k + G.nx * G.ny * z; if (G.S[p] && !hid[p]) n++; } if (Math.abs(x - x0) < 2) md = Math.min(md, n); mx = Math.max(mx, n); } return md < .62 * mx; }
    var jY = join >= 0 ? SL[join].y : 0, body = nY - y0, hY, okLegs = jY > y0 + .33 * body && jY < y0 + .72 * body;
    if (okLegs) hY = Math.min(jY + .055 * H, y0 + .68 * body); else { hY = y0 + .62 * body; guess.push(join >= 0 ? 'hips and knees' : 'legs'); }
    var hM = mid(row(hY)) || { x: cx, z: cz, x0: cx - .1 * H, x1: cx + .1 * H, z0: cz, z1: cz }, aY = y0 + .046 * H;
    [1, -1].forEach(function (s) { var at = function (y) { for (var d = 0; d < 6; d++) { var g = legs[yi(y) + d] || legs[yi(y) - d]; if (g) return [g[s].x, y, g[s].z]; } return null; }, N = s > 0 ? 'L' : 'R', an = at(y0 + .085 * H), hx = (hM.x1 - hM.x0) / 2 * .46, th = okLegs ? at(Math.min(jY, apart) - .035 * H) : null;
      if (!an) an = [cx + s * hx * .9, aY, hM.z]; an[1] = aY; if (th && guess.indexOf('arms') >= 0) th = at(aY + (hY - aY) * .5) || th; /* hands resting on the thighs would pull the hips outwards */ var hip = th ? [cx + (th[0] - cx) * .94, hY, th[2] * .7 + hM.z * .3] : [cx + s * Math.min(hx, Math.abs(an[0] - cx) * 1.05 + .01 * H), hY, hM.z], kY = aY + (hY - aY) * .5, kn = okLegs ? at(kY) : null;
      J['hip' + N] = hip; J['knee' + N] = kn || lerp(hip, an, .5); J['knee' + N][1] = kY; J['ankle' + N] = an;
      /* toes: the far end of the lowest slices on this side */
      var z1 = -1e9, z0 = 1e9; for (var q = yi(y0 + .5 * c); q <= yi(y0 + .03 * H); q++) SL[q].forEach(function (g) { if (s * (g.x - cx) > 0) { z1 = Math.max(z1, g.z1); z0 = Math.min(z0, g.z0); } }); foot[s] = [z0 - an[2], z1 - an[2]];
      tips['ankle' + N] = [an[0], y0 + .015 * H, z1 > -1e8 ? an[2] + Math.max(.05 * H, z1 - an[2]) * .9 : an[2] + .1 * H]; });
    /* same on both sides unless the figure is really posed unevenly */
    [1, -1].forEach(function (s) { var N = s > 0 ? 'L' : 'R'; ['shoulder', 'elbow', 'wrist'].forEach(function (b) { J[b + N] = A[s][b].slice(); }); tips['wrist' + N] = A[s].tip.slice(); });
    ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle'].forEach(function (b) { even(J, b); }); even(tips, 'wrist'); even(tips, 'ankle');
    function even(M, b) { var l = M[b + 'L'], r = M[b + 'R'], m = [2 * cx - r[0], r[1], r[2]]; if (dist(l, m) > .05 * H) return; var a = lerp(l, m, .5); M[b + 'L'] = a; M[b + 'R'] = [2 * cx - a[0], a[1], a[2]]; }

    /* the spine runs behind the middle of the body; the neck starts at the shoulders and the head pivots at the skull base */
    var sh = (J.shoulderL[1] + J.shoulderR[1]) / 2, up = Math.max(.02 * H, nY - sh), back = function (y) { var m = mid(row(y)); return m ? m.z - .16 * (m.z1 - m.z0) : cz; };
    J.hips = [cx, hY + .015 * H, (J.hipL[2] + J.hipR[2]) / 2]; J.neck = [cx, Math.max(sh + .25 * up, nY - .035 * H), 0]; J.neck[2] = nM.z; J.head = [cx, Math.max(nY + .012 * H, J.neck[1] + .025 * H), nM.z];
    var len = J.neck[1] - J.hips[1]; J.spine = [cx, J.hips[1] + .2 * len, 0]; J.chest = [cx, J.hips[1] + .55 * len, 0]; J.spine[2] = (back(J.spine[1]) + J.hips[2]) / 2; J.chest[2] = back(J.chest[1]); tips.head = [cx, top, nM.z];

    /* how close a hanging arm may come before it enters the body */
    var arm = dist(J.shoulderL, J.elbowL) + dist(J.elbowL, J.wristL), out = 0; for (k = 1; k <= 12; k++) { var d = arm * (.35 + .75 * k / 12), m = mid(row(J.shoulderL[1] - d)); if (m) out = Math.max(out, Math.atan2(m.x1 + .55 * A[1].r + .02 * H - J.shoulderL[0], d)); }
    var w = [J.shoulderL, J.shoulderR].map(function (S, i) { var E = J[i ? 'elbowR' : 'elbowL']; return Math.atan2(Math.abs(E[0] - S[0]), S[1] - E[1]) * 180 / Math.PI; });
    return { joints: J, tips: tips, guess: guess, clear: Math.min(40, Math.max(0, out * 180 / Math.PI)), out: (w[0] + w[1]) / 2, away: foot[1][1] + foot[1][0] < -.02 * H && foot[-1][1] + foot[-1][0] < -.02 * H, cells: G.count, H: H };
  }
  /* ---------- first skin weights, measured through the body ----------
     A belly can be nearer to the elbow than to the spine in a straight line, so straight lines tear it when the arm lifts.
     Here the distance runs inside the body, and counts in "thicknesses" of the part each bone sits in: a thick trunk reaches further than a thin arm.
     segs[j] = [[a, b], ...] in the same space as P. Gives n x J numbers (bigger = stronger pull) or null when the body cannot be read. */
  function weights(P, n, ix, segs, opt) {
    var nJ = segs.length; if (nJ > 60) return null; var G = blocks(P, n, ix, (opt && opt.N) || 90); if (!G) return null;
    var S = G.S, c = G.c, cell = function (w) { var x = (w[0] - G.o[0]) / c | 0, y = (w[1] - G.o[1]) / c | 0, z = (w[2] - G.o[2]) / c | 0; if (x < 1 || y < 1 || z < 1 || x > G.nx - 2 || y > G.ny - 2 || z > G.nz - 2) return -1; var p = x + G.nx * y + G.nx * G.ny * z; if (S[p]) return p; for (var a = 0; a < 26; a++) if (S[p + G.nb[a][0]]) return p + G.nb[a][0]; return -1; };
    var skinC = [], p, a, i, j, k; for (p = 0; p < S.length; p++) if (S[p]) for (a = 0; a < 26; a++) if (!S[p + G.nb[a][0]]) { skinC.push(p); break; }
    var deep = walk(G, skinC, 1e9).D, at = new Int32Array(n), lost = 0; for (i = 0; i < n; i++) { at[i] = cell([P[3 * i], P[3 * i + 1], P[3 * i + 2]]); if (at[i] < 0) lost++; } if (lost > n * .5) return null;
    var out = new Float32Array(n * nJ), any = false;
    var rad = [], sd = [], raw = new Float32Array(n * nJ).fill(1e9);
    for (j = 0; j < nJ; j++) {
      var seeds = [], had = {}, th = []; segs[j].forEach(function (g) { var m = Math.max(1, Math.ceil(dist(g[0], g[1]) / c)); for (k = 0; k <= m; k++) { var q = cell(lerp(g[0], g[1], k / m)); if (q >= 0 && !had[q]) { had[q] = 1; seeds.push(q); th.push(deep[q]); } } });
      th.sort(num); sd[j] = seeds; rad[j] = seeds.length ? th[th.length >> 1] + 4 /* the skin is one block further out than the last full block */ : 0; }
    /* a hand or a foot is flat, so its own thickness says too little: it reaches at least as far as the limb it hangs from */
    var own = rad.slice(); for (j = 0; j < nJ; j++) if (segs[j].length === 1) for (k = 0; k < nJ; k++) if (k !== j && segs[k].length === 1 && dist(segs[k][0][1], segs[j][0][0]) < c * .01) rad[j] = Math.max(rad[j], own[k]);
    for (j = 0; j < nJ; j++) { if (!sd[j].length) continue; any = true; var D = walk(G, sd[j], 1e9).D;
      for (i = 0; i < n; i++) { var d = at[i] < 0 ? -1 : D[at[i]]; if (d < 0) { d = 1e9; var w = [P[3 * i], P[3 * i + 1], P[3 * i + 2]]; segs[j].forEach(function (g) { d = Math.min(d, 3 * seg(w, g[0], g[1]) / c); }); } raw[n * j + i] = d; } }
    var far = .06 * G.H / c * 3;
    for (i = 0; i < n; i++) { var near = 1e9; for (j = 0; j < nJ; j++) near = Math.min(near, raw[n * j + i]);
      for (j = 0; j < nJ; j++) { d = raw[n * j + i]; if (d > 1e8 || (d > 3 * rad[j] && d > 2.5 * near + far)) continue; /* well past its own thickness, with a much closer bone about */ d = d / rad[j] + .15; d *= d; out[n * j + i] = 1 / (d * d); } }
    /* a bone that pulls less than a sixteenth as hard as the strongest only adds sag */
    for (i = 0; i < n; i++) { var b = 0; for (j = 0; j < nJ; j++) b = Math.max(b, out[n * j + i]); for (j = 0; j < nJ; j++) if (out[n * j + i] < b / 16) out[n * j + i] = 0; }
    return any ? out : null;
  }
  function num(a, b) { return a - b; }

  /* ---------- poses are written for arms that hang straight down; this turns them to fit arms that rest anywhere else ----------
     q = [x,y,z,w]. A bone resting along d reaches the pose when it first turns to "down", then takes the pose. */
  function qmul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
  function qinv(q) { return [-q[0], -q[1], -q[2], q[3]]; }
  function toDown(d) { var l = Math.hypot(d[0], d[1], d[2]) || 1, x = d[0] / l, y = d[1] / l, z = d[2] / l, w = 1 - y; if (w < 1e-5) return [0, 0, 1, 0]; /* cross(d, down) = (z, 0, -x) */ var q = [z, 0, -x, w]; l = Math.hypot(q[0], q[2], q[3]); return [q[0] / l, 0, q[2] / l, w / l]; }
  function armPose(up, fore, Rs, Re) { var a = toDown(up), b = toDown(fore); return [qmul(Rs, a), qmul(qinv(a), qmul(Re, b))]; }
  function armPlain(up, fore, Qs, Qe) { var a = toDown(up), b = toDown(fore); return [qmul(Qs, qinv(a)), qmul(a, qmul(Qe, qinv(b)))]; }

  var api = { NAMES: NAMES, human: human, weights: weights, armPose: armPose, armPlain: armPlain, toDown: toDown, qmul: qmul };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PJFit = api;
})(typeof window !== 'undefined' ? window : this);
