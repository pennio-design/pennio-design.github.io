/* PJ Studio reference images: the pure part (December 2026).

   Plain arrays, no DOM and no THREE, so the same code runs in the page and in
   Node for tests (scripts/ref-images/).

   Images: cut a figure out of its background, from a photo, a render or a
   pencil sketch; find the figures on a sheet; distance fields and row runs for
   the visual hull; surface nets and Taubin smoothing to turn the hull into a
   quad mesh. */
(function (root) {
  'use strict';
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* background: median colour of a 3 px frame, or null when the frame is mostly transparent */
  function bgColour(d, w, h) {
    const H = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)]; let n = 0, tr = 0;
    const take = (x, y) => { const i = 4 * (y * w + x); if (d[i + 3] < 128) { tr++; return; } H[0][d[i]]++; H[1][d[i + 1]]++; H[2][d[i + 2]]++; n++; };
    const f = Math.min(3, w >> 2, h >> 2) || 1;
    for (let y = 0; y < h; y++) for (let k = 0; k < f; k++) { take(k, y); take(w - 1 - k, y); }
    for (let x = f; x < w - f; x++) for (let k = 0; k < f; k++) { take(x, k); take(x, h - 1 - k); }
    if (tr > n) return null;
    return H.map(h1 => { let s = 0; for (let v = 0; v < 256; v++) { s += h1[v]; if (s * 2 >= n) return v; } return 255; });
  }
  /* binary erode/dilate with a (2r+1) square, separable running sums */
  function morph(m, w, h, r, dil) {
    if (r <= 0) return m;
    const t = new Uint8Array(w * h), o = new Uint8Array(w * h), K = 2 * r + 1;
    for (let y = 0; y < h; y++) {
      const row = y * w; let s = 0;
      for (let x = 0; x < r && x < w; x++) s += m[row + x];
      for (let x = 0; x < w; x++) {
        if (x + r < w) s += m[row + x + r];
        if (x - r - 1 >= 0) s -= m[row + x - r - 1];
        t[row + x] = dil ? (s > 0 ? 1 : 0) : (s === K ? 1 : 0);
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = 0; y < r && y < h; y++) s += t[y * w + x];
      for (let y = 0; y < h; y++) {
        if (y + r < h) s += t[(y + r) * w + x];
        if (y - r - 1 >= 0) s -= t[(y - r - 1) * w + x];
        o[y * w + x] = dil ? (s > 0 ? 1 : 0) : (s === K ? 1 : 0);
      }
    }
    return o;
  }
  /* 4-connected components of m == val */
  function label(m, w, h, val) {
    const lab = new Int32Array(w * h), st = new Int32Array(w * h), comps = [null]; let id = 0;
    for (let i = 0; i < w * h; i++) {
      if (m[i] !== val || lab[i]) continue;
      id++; let sp = 0, area = 0, x0 = w, y0 = h, x1 = -1, y1 = -1, border = false;
      st[sp++] = i; lab[i] = id;
      while (sp) {
        const p = st[--sp], x = p % w, y = (p - x) / w; area++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true;
        if (x > 0 && m[p - 1] === val && !lab[p - 1]) { lab[p - 1] = id; st[sp++] = p - 1; }
        if (x < w - 1 && m[p + 1] === val && !lab[p + 1]) { lab[p + 1] = id; st[sp++] = p + 1; }
        if (y > 0 && m[p - w] === val && !lab[p - w]) { lab[p - w] = id; st[sp++] = p - w; }
        if (y < h - 1 && m[p + w] === val && !lab[p + w]) { lab[p + w] = id; st[sp++] = p + w; }
      }
      comps.push({ id, area, x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1, border });
    }
    return { lab, comps };
  }
  /* Pencil sketch on paper: the figure is the region its outline encloses. Strokes darker than mp.line count as outline (faint guide lines and
     light shading do not), gaps up to 2 * mp.close pixels are bridged, everything the border cannot reach is figure, and the bridge is taken off again. */
  function sketchMask(d, w, h, mp, bg) {
    const n = w * h, ln = new Uint8Array(n), T = mp.line;
    for (let i = 0; i < n; i++) {
      const o = 4 * i; if (d[o + 3] < 128) continue;
      const dr = Math.abs(d[o] - bg[0]), dg = Math.abs(d[o + 1] - bg[1]), db_ = Math.abs(d[o + 2] - bg[2]);
      ln[i] = (dr > dg ? (dr > db_ ? dr : db_) : (dg > db_ ? dg : db_)) > T ? 1 : 0;
    }
    const r = mp.close | 0, cl = morph(ln, w, h, r, true), { lab, comps } = label(cl, w, h, 0), out = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const c = lab[i]; out[i] = c && comps[c].border ? 0 : 1; }
    return morph(out, w, h, r, false);
  }
  /* sketch or solid? Compare what a plain threshold finds with what the outline encloses: a drawing encloses far more than it paints. */
  function looksLikeSketch(d, w, h, bg, mp) {
    const n = w * h; let solid = 0, enc = 0;
    const m1 = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const o = 4 * i; if (d[o + 3] < 128) continue; const dr = Math.abs(d[o] - bg[0]), dg = Math.abs(d[o + 1] - bg[1]), db_ = Math.abs(d[o + 2] - bg[2]); if ((dr > dg ? (dr > db_ ? dr : db_) : (dg > db_ ? dg : db_)) > mp.tol) { m1[i] = 1; solid++; } }
    const m2 = sketchMask(d, w, h, Object.assign({}, mp, { close: Math.max(2, mp.close | 0) }), bg);
    for (let i = 0; i < n; i++) enc += m2[i];
    return solid > 0 && enc > solid * 1.6;
  }
  function segment(d, w, h, mp) {
    const bg = bgColour(d, w, h), n = w * h; let m = new Uint8Array(n);
    if (!bg) { for (let i = 0; i < n; i++) m[i] = d[4 * i + 3] >= 128 ? 1 : 0; }
    else {
      let sk = mp.sketch; if (sk === undefined || sk === 'auto') sk = looksLikeSketch(d, w, h, bg, mp);
      if (sk) { m = sketchMask(d, w, h, mp, bg); mp.sketched = true; }
      else {
        mp.sketched = false;
        const tol = mp.tol;
        for (let i = 0; i < n; i++) {
          const o = 4 * i; if (d[o + 3] < 128) continue;
          const dr = Math.abs(d[o] - bg[0]), dg = Math.abs(d[o + 1] - bg[1]), db_ = Math.abs(d[o + 2] - bg[2]);
          m[i] = (dr > dg ? (dr > db_ ? dr : db_) : (dg > db_ ? dg : db_)) > tol ? 1 : 0;
        }
      }
    }
    const r = mp.clean | 0;
    if (r > 0) m = morph(morph(m, w, h, r, false), w, h, r, true);
    m = morph(morph(m, w, h, 1, true), w, h, 1, false);
    return m;
  }
  /* figures: big components (not captions, not thin bars), grouped by horizontal overlap, small parts attached */
  function figures(m, w, h) {
    const { lab, comps } = label(m, w, h, 1), list = comps.slice(1);
    if (!list.length) return { lab, groups: [] };
    let maxA = 0, maxH = 0; list.forEach(c => { if (c.area > maxA) { maxA = c.area; maxH = c.h; } });
    const prim = list.filter(c => c.area >= maxA * .05 && c.h >= maxH * .45 && !(c.w < maxH * .04 && c.area > c.w * c.h * .5));
    prim.sort((a, b) => a.x0 - b.x0);
    const groups = [];
    prim.forEach(c => {
      const g = groups.find(g1 => { const ov = Math.min(g1.x1, c.x1) - Math.max(g1.x0, c.x0); return ov > Math.min(g1.x1 - g1.x0, c.w) * .3; });
      if (g) { g.ids.push(c.id); g.x0 = Math.min(g.x0, c.x0); g.x1 = Math.max(g.x1, c.x1); g.y0 = Math.min(g.y0, c.y0); g.y1 = Math.max(g.y1, c.y1); g.area += c.area; }
      else groups.push({ ids: [c.id], x0: c.x0, x1: c.x1, y0: c.y0, y1: c.y1, area: c.area });
    });
    list.forEach(c => {
      if (prim.includes(c) || c.area < maxA * .0015) return;
      const cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2;
      const g = groups.find(g1 => { const gh = g1.y1 - g1.y0, gw = g1.x1 - g1.x0; return cx >= g1.x0 - gw * .04 && cx <= g1.x1 + gw * .04 && cy >= g1.y0 - gh * .02 && cy <= g1.y1 + gh * .02; });
      if (g) { g.ids.push(c.id); g.x0 = Math.min(g.x0, c.x0); g.x1 = Math.max(g.x1, c.x1); g.y0 = Math.min(g.y0, c.y0); g.y1 = Math.max(g.y1, c.y1); g.area += c.area; }
    });
    return { lab, groups };
  }
  function groupMask(lab, w, h, ids) { const s = new Set(ids), o = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) if (lab[i] && s.has(lab[i])) o[i] = 1; return o; }
  /* fill background pockets that do not touch the image edge and are smaller than maxA pixels */
  function fillHoles(m, w, h, maxA) {
    if (maxA <= 0) return m;
    const { lab, comps } = label(m, w, h, 0), fill = new Uint8Array(comps.length);
    comps.forEach((c, i) => { if (c && !c.border && c.area <= maxA) fill[i] = 1; });
    const o = m.slice(); for (let i = 0; i < w * h; i++) if (lab[i] && fill[lab[i]]) o[i] = 1;
    return o;
  }
  /* exact Euclidean distance transform (Felzenszwalb and Huttenlocher) */
  function dt1(f, n, d, v, z) {
    let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k] && k > 0) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      if (s <= z[k]) { v[0] = q; z[0] = -1e20; z[1] = 1e20; k = 0; continue; }
      k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const r = q - v[k]; d[q] = r * r + f[v[k]]; }
  }
  function edt(m, w, h, target) {
    const g = new Float64Array(w * h), N = Math.max(w, h), f = new Float64Array(N), d = new Float64Array(N), v = new Int32Array(N), z = new Float64Array(N + 1);
    for (let i = 0; i < w * h; i++) g[i] = m[i] === target ? 0 : 1e20;
    for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = g[y * w + x]; dt1(f, h, d, v, z); for (let y = 0; y < h; y++) g[y * w + x] = d[y]; }
    for (let y = 0; y < h; y++) { const o = y * w; for (let x = 0; x < w; x++) f[x] = g[o + x]; dt1(f, w, d, v, z); for (let x = 0; x < w; x++) g[o + x] = d[x]; }
    return g;
  }
  function sdfOf(m, w, h) {
    const din = edt(m, w, h, 0), dout = edt(m, w, h, 1), s = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) s[i] = m[i] ? Math.sqrt(din[i]) - .5 : .5 - Math.sqrt(dout[i]);
    return s;
  }
  function rowRuns(m, w, h) {
    const st = new Int32Array(h + 1), xs = [];
    for (let y = 0; y < h; y++) {
      st[y] = xs.length >> 1; const o = y * w; let x = 0;
      while (x < w) { while (x < w && !m[o + x]) x++; if (x >= w) break; const a = x; while (x < w && m[o + x]) x++; xs.push(a, x - 1); }
    }
    st[h] = xs.length >> 1;
    return { st, xs: Int32Array.from(xs) };
  }
  function bbox(m, w, h) {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return x1 < 0 ? null : { x0, y0, x1, y1 };
  }
  function meanX(m, w, ya, yb) { let s = 0, n = 0; for (let y = Math.max(0, ya | 0); y <= yb; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { s += x; n++; } return n ? s / n : NaN; }
  /* torso width: median of the longest run per row, between 20% and 50% of the figure */
  function torsoWidth(m, w, h, b) {
    const H = b.y1 - b.y0 + 1, ws = [];
    for (let y = Math.round(b.y0 + H * .2); y <= Math.round(b.y0 + H * .5); y++) {
      let best = 0, x = 0; const o = y * w;
      while (x < w) { while (x < w && !m[o + x]) x++; const a = x; while (x < w && m[o + x]) x++; best = Math.max(best, x - a); }
      ws.push(best);
    }
    ws.sort((a, b2) => a - b2); return ws.length ? ws[ws.length >> 1] / H : 0;
  }
  /* toes point forward: compare the feet with the knees */
  function facesRight(m, w, h, b) {
    const H = b.y1 - b.y0 + 1, fx = meanX(m, w, b.y1 - H * .05, b.y1), kx = meanX(m, w, b.y0 + H * .7, b.y0 + H * .8);
    return !(fx < kx);
  }

  function blur3(F, nx, ny, nz) {
    const T = new Float32Array(F.length);
    const pass = (src, dst, s, n, cnt, idx) => { for (let c = 0; c < cnt; c++) { const b = idx(c); for (let i = 0; i < n; i++) { const p = b + i * s, a = i > 0 ? src[p - s] : src[p], z = i < n - 1 ? src[p + s] : src[p]; dst[p] = (a + 2 * src[p] + z) / 4; } } };
    pass(F, T, 1, nx, ny * nz, c => c * nx);
    pass(T, F, nx, ny, nx * nz, c => { const i = c % nx, k = (c - i) / nx; return k * nx * ny + i; });
    pass(F, T, nx * ny, nz, nx * ny, c => c);
    F.set(T);
  }
  /* surface nets: one vertex per cell the surface crosses, one quad per crossed grid edge; inside is f > 0, quads face out */
  function surfaceNets(F, nx, ny, nz, h, x0, y0, z0) {
    const at = (i, j, k) => F[(k * ny + j) * nx + i], cidx = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1), P = [];
    const cell = (i, j, k) => (k * (ny - 1) + j) * (nx - 1) + i;
    const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
    const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const v = new Float32Array(8);
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let mask = 0;
      for (let c = 0; c < 8; c++) { const q = corner[c]; v[c] = at(i + q[0], j + q[1], k + q[2]); if (v[c] > 0) mask |= 1 << c; }
      if (mask === 0 || mask === 255) continue;
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (const [a, b] of edges) {
        if ((v[a] > 0) === (v[b] > 0)) continue;
        const t = v[a] / (v[a] - v[b]), A = corner[a], Bc = corner[b];
        sx += A[0] + (Bc[0] - A[0]) * t; sy += A[1] + (Bc[1] - A[1]) * t; sz += A[2] + (Bc[2] - A[2]) * t; n++;
      }
      cidx[cell(i, j, k)] = P.length / 3;
      P.push(x0 + (i + sx / n) * h, y0 + (j + sy / n) * h, z0 + (k + sz / n) * h);
    }
    const Q = [];
    const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) Q.push(a, d, c, b); else Q.push(a, b, c, d); };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = at(i, j, k) > 0, b = at(i + 1, j, k) > 0; if (a === b) continue;
      quad(cidx[cell(i, j - 1, k - 1)], cidx[cell(i, j, k - 1)], cidx[cell(i, j, k)], cidx[cell(i, j - 1, k)], !a);
    }
    for (let k = 1; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const a = at(i, j, k) > 0, b = at(i, j + 1, k) > 0; if (a === b) continue;
      quad(cidx[cell(i - 1, j, k - 1)], cidx[cell(i - 1, j, k)], cidx[cell(i, j, k)], cidx[cell(i, j, k - 1)], !a);
    }
    for (let k = 0; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const a = at(i, j, k) > 0, b = at(i, j, k + 1) > 0; if (a === b) continue;
      quad(cidx[cell(i - 1, j - 1, k)], cidx[cell(i, j - 1, k)], cidx[cell(i, j, k)], cidx[cell(i - 1, j, k)], !a);
    }
    return { P: Float32Array.from(P), Q: Int32Array.from(Q) };
  }
  /* Taubin lambda/mu smoothing: evens out the voxel steps without shrinking */
  function taubin(P, Q, iters) {
    const n = P.length / 3, nb = Array.from({ length: n }, () => new Set());
    for (let q = 0; q < Q.length; q += 4) for (let e = 0; e < 4; e++) { const a = Q[q + e], b = Q[q + (e + 1) % 4]; nb[a].add(b); nb[b].add(a); }
    const L = nb.map(s => Int32Array.from(s)), D = new Float32Array(P.length);
    const step = lam => {
      for (let i = 0; i < n; i++) {
        const l = L[i]; if (!l.length) { D[3 * i] = D[3 * i + 1] = D[3 * i + 2] = 0; continue; }
        let x = 0, y = 0, z = 0; for (let q = 0; q < l.length; q++) { const j = 3 * l[q]; x += P[j]; y += P[j + 1]; z += P[j + 2]; }
        D[3 * i] = (x / l.length - P[3 * i]) * lam; D[3 * i + 1] = (y / l.length - P[3 * i + 1]) * lam; D[3 * i + 2] = (z / l.length - P[3 * i + 2]) * lam;
      }
      for (let i = 0; i < P.length; i++) P[i] += D[i];
    };
    for (let it = 0; it < iters; it++) { step(.5); step(-.53); }
  }

  const api = { bgColour, morph, label, sketchMask, looksLikeSketch, segment, figures, groupMask, fillHoles, edt, sdfOf, rowRuns, bbox, meanX, torsoWidth, facesRight, blur3, surfaceNets, taubin, version: 1 };
  root.PJRefCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
