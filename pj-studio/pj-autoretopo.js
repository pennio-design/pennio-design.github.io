/* PJ Studio auto retopology: "Flow quads".

   build(T, opts) turns a triangle soup into an all-quad mesh laid on the same
   surface. Plain JavaScript with no THREE and no DOM, so it runs in the page
   and in Node for tests.

   T      Float32Array, 9 numbers per triangle, world space, outward winding.
   opts   faces    the face count wanted for the whole mesh (the result lands
                   near it, not on it)
          closest  (x, y, z, out) -> index of the triangle of T nearest to the
                   point; writes the nearest point into out[0..2]
          mirror   optional plane x = mirror. If the surface is symmetric about
                   it, only the +x half is built and the cut stays exactly on
                   the plane, so the caller can mirror it.

   Steps
   1. Weld the soup, drop faces on edges shared by more than two faces, split
      bow-tie vertices, make the winding agree.
   2. Curvature per vertex from the edge-dihedral tensor (Cohen-Steiner and
      Morvan), smoothed. It gives a size field (edges shrink where the surface
      bends hard: fingers, ears, the nose) and principal directions. The
      global size is solved so the face count lands near opts.faces.
   3. Symmetric meshes are cut at the plane and only the +x half is kept.
   4. Remesh to the size field: split long edges, collapse short ones, flip
      toward valence 6, relax, project back onto the reference
      (Botsch and Kobbelt's isotropic remeshing loop).
   5. A 4-direction cross field, seeded by the principal directions and
      smoothed by extrinsic averaging (the orientation step of Instant Meshes,
      Jakob et al. 2015). From then on edge length is measured along the field
      (the larger of the two field components), and points are pulled toward a
      square lattice aligned with it, so triangles become halves of squares.
   6. Pair triangles into quads, best aligned first, then free leftovers along
      short alternating paths.
   7. One subdivision step (a quad makes 4, a triangle 3) leaves only quads.
      A last relax evens them out.

   What it does not know: faces, eyes, mouths. Loops go where curvature and the
   size field put them, so a face that will animate still needs hand work. */
(function (root) {
  'use strict';
  const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
  const EK = 4194304;
  const ekey = (a, b) => (a < b ? a * EK + b : b * EK + a);
  const SQ = Math.SQRT1_2;

  /* ---------- 1. weld and clean ---------- */
  function weld(T, nT, R) {
    const q = R * 2e-6 || 1e-9, id = new Map(), X = [], Y = [], Z = [], triV = new Int32Array(nT * 3);
    for (let i = 0; i < nT * 3; i++) {
      const x = T[3 * i], y = T[3 * i + 1], z = T[3 * i + 2];
      const k = Math.round(x / q) + ',' + Math.round(y / q) + ',' + Math.round(z / q);
      let v = id.get(k);
      if (v === undefined) { v = X.length; id.set(k, v); X.push(x); Y.push(y); Z.push(z); }
      triV[i] = v;
    }
    return { X, Y, Z, triV };
  }

  function clean(X, Y, Z, triV, nT) {
    const st = { degenerate: 0, duplicate: 0, nonManifold: 0, bowtie: 0, flipped: 0 };
    let F = [];
    const seen = new Set();
    for (let t = 0; t < nT; t++) {
      const a = triV[3 * t], b = triV[3 * t + 1], c = triV[3 * t + 2];
      if (a === b || b === c || a === c) { st.degenerate++; continue; }
      const s = [a, b, c].sort((p, q) => p - q), k = s[0] + ',' + s[1] + ',' + s[2];
      if (seen.has(k)) { st.duplicate++; continue; }
      seen.add(k); F.push(a, b, c);
    }
    /* faces on an edge used by more than two faces go */
    const cnt = new Map();
    for (let i = 0; i < F.length; i += 3) for (let k = 0; k < 3; k++) { const e = ekey(F[i + k], F[i + (k + 1) % 3]); cnt.set(e, (cnt.get(e) || 0) + 1); }
    const G = [];
    for (let i = 0; i < F.length; i += 3) {
      let bad = false;
      for (let k = 0; k < 3; k++) if (cnt.get(ekey(F[i + k], F[i + (k + 1) % 3])) > 2) bad = true;
      if (bad) st.nonManifold++; else G.push(F[i], F[i + 1], F[i + 2]);
    }
    F = G;
    /* consistent winding, component by component */
    const nF = F.length / 3, EF = new Map();
    for (let f = 0; f < nF; f++) for (let k = 0; k < 3; k++) { const e = ekey(F[3 * f + k], F[3 * f + (k + 1) % 3]); const l = EF.get(e); if (l) l.push(f); else EF.set(e, [f]); }
    const comp = new Int32Array(nF).fill(-1), flip = new Uint8Array(nF), dirOf = (f, a, b) => {
      for (let k = 0; k < 3; k++) if (F[3 * f + k] === a && F[3 * f + (k + 1) % 3] === b) return 1;
      return -1;
    };
    let nc = 0;
    for (let s = 0; s < nF; s++) {
      if (comp[s] >= 0) continue;
      const list = [s], queue = [s]; comp[s] = nc; let open = false;
      while (queue.length) {
        const f = queue.pop();
        for (let k = 0; k < 3; k++) {
          let a = F[3 * f + k], b = F[3 * f + (k + 1) % 3]; if (flip[f]) { const t = a; a = b; b = t; }
          const l = EF.get(ekey(a, b)); if (l.length < 2) { open = true; continue; }
          const g = l[0] === f ? l[1] : l[0];
          if (comp[g] >= 0) continue;
          comp[g] = nc; flip[g] = dirOf(g, a, b) > 0 ? 1 : 0; list.push(g); queue.push(g);
        }
      }
      let fl = 0; list.forEach(f => { fl += flip[f]; });
      let invert = false;
      if (!open) {
        let vol = 0;
        list.forEach(f => {
          let a = F[3 * f], b = F[3 * f + 1], c = F[3 * f + 2]; if (flip[f]) { const t = b; b = c; c = t; }
          vol += X[a] * (Y[b] * Z[c] - Z[b] * Y[c]) - Y[a] * (X[b] * Z[c] - Z[b] * X[c]) + Z[a] * (X[b] * Y[c] - Y[b] * X[c]);
        });
        invert = vol < 0;
      } else invert = fl * 2 > list.length;
      if (invert) list.forEach(f => { flip[f] ^= 1; });
      nc++;
    }
    for (let f = 0; f < nF; f++) if (flip[f]) { const t = F[3 * f + 1]; F[3 * f + 1] = F[3 * f + 2]; F[3 * f + 2] = t; st.flipped++; }
    splitBowties(X, Y, Z, F, st);
    return { X, Y, Z, F, st };
  }

  function vfOf(n, F) {
    const VF = Array.from({ length: n }, () => []);
    for (let f = 0; f < F.length / 3; f++) for (let k = 0; k < 3; k++) VF[F[3 * f + k]].push(f);
    return VF;
  }
  /* a vertex whose faces form more than one fan gets one copy per fan */
  function splitBowties(X, Y, Z, F, st, extra) {
    const VF = vfOf(X.length, F), n0 = X.length;
    for (let v = 0; v < n0; v++) {
      const fl = VF[v]; if (fl.length < 2) continue;
      const par = fl.map((f, i) => i), find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
      const byW = new Map();
      fl.forEach((f, i) => { for (let k = 0; k < 3; k++) { const w = F[3 * f + k]; if (w === v) continue; const j = byW.get(w); if (j === undefined) byW.set(w, i); else par[find(i)] = find(j); } });
      const roots = new Map(); fl.forEach((f, i) => { const r = find(i); if (!roots.has(r)) roots.set(r, []); roots.get(r).push(f); });
      if (roots.size < 2) continue;
      let first = true;
      roots.forEach(group => {
        if (first) { first = false; return; }
        const u = X.length; X.push(X[v]); Y.push(Y[v]); Z.push(Z[v]); if (extra) extra(u, v);
        group.forEach(f => { for (let k = 0; k < 3; k++) if (F[3 * f + k] === v) F[3 * f + k] = u; });
        st.bowtie++;
      });
    }
  }

  /* ---------- 2. curvature tensor per vertex ---------- */
  function faceNormal(X, Y, Z, a, b, c, out) {
    const ux = X[b] - X[a], uy = Y[b] - Y[a], uz = Z[b] - Z[a], vx = X[c] - X[a], vy = Y[c] - Y[a], vz = Z[c] - Z[a];
    out[0] = uy * vz - uz * vy; out[1] = uz * vx - ux * vz; out[2] = ux * vy - uy * vx;
    const l = Math.hypot(out[0], out[1], out[2]);
    if (l > 0) { out[0] /= l; out[1] /= l; out[2] /= l; }
    return l / 2;
  }
  function frame(nx, ny, nz) {
    let tx, ty, tz;
    if (Math.abs(nx) < .6) { tx = 0; ty = nz; tz = -ny; } else { tx = -nz; ty = 0; tz = nx; }
    const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
    return [tx, ty, tz, ny * tz - nz * ty, nz * tx - nx * tz, nx * ty - ny * tx];
  }
  function curvature(M, smoothIt) {
    const { X, Y, Z, F } = M, n = X.length, nF = F.length / 3;
    const Tn = new Float64Array(n * 6), A = new Float64Array(n), N = new Float64Array(n * 3), FN = new Float64Array(nF * 3), fn = [0, 0, 0];
    for (let f = 0; f < nF; f++) {
      const a = F[3 * f], b = F[3 * f + 1], c = F[3 * f + 2], ar = faceNormal(X, Y, Z, a, b, c, fn);
      FN[3 * f] = fn[0]; FN[3 * f + 1] = fn[1]; FN[3 * f + 2] = fn[2];
      [a, b, c].forEach(v => { A[v] += ar / 3; N[3 * v] += fn[0] * ar; N[3 * v + 1] += fn[1] * ar; N[3 * v + 2] += fn[2] * ar; });
    }
    for (let v = 0; v < n; v++) { const l = Math.hypot(N[3 * v], N[3 * v + 1], N[3 * v + 2]) || 1; N[3 * v] /= l; N[3 * v + 1] /= l; N[3 * v + 2] /= l; }
    const EF = new Map();
    for (let f = 0; f < nF; f++) for (let k = 0; k < 3; k++) { const a = F[3 * f + k], b = F[3 * f + (k + 1) % 3], e = ekey(a, b); const l = EF.get(e); if (l) l.push(f, a, b); else EF.set(e, [f, a, b]); }
    let elen = 0, ec = 0;
    EF.forEach(l => {
      const a = l[1], b = l[2], ex = X[b] - X[a], ey = Y[b] - Y[a], ez = Z[b] - Z[a], L = Math.hypot(ex, ey, ez);
      elen += L; ec++;
      if (l.length < 6 || L === 0) return;
      const f1 = l[0], f2 = l[3];
      const n1x = FN[3 * f1], n1y = FN[3 * f1 + 1], n1z = FN[3 * f1 + 2], n2x = FN[3 * f2], n2y = FN[3 * f2 + 1], n2z = FN[3 * f2 + 2];
      const cx = n1y * n2z - n1z * n2y, cy = n1z * n2x - n1x * n2z, cz = n1x * n2y - n1y * n2x;
      const ux = ex / L, uy = ey / L, uz = ez / L;
      /* f1 holds a -> b; convex when n1 x n2 points along a -> b */
      const s = cx * ux + cy * uy + cz * uz, beta = Math.atan2(Math.abs(s) * (s >= 0 ? 1 : -1), n1x * n2x + n1y * n2y + n1z * n2z);
      const w = beta * L / 2;
      [a, b].forEach(v => { const o = 6 * v; Tn[o] += w * ux * ux; Tn[o + 1] += w * ux * uy; Tn[o + 2] += w * ux * uz; Tn[o + 3] += w * uy * uy; Tn[o + 4] += w * uy * uz; Tn[o + 5] += w * uz * uz; });
    });
    for (let v = 0; v < n; v++) { const k = A[v] > 0 ? 1 / A[v] : 0; for (let j = 0; j < 6; j++) Tn[6 * v + j] *= k; }
    /* smooth the tensors (frame-free, so plain averaging is fine) */
    if (smoothIt > 0) {
      const nb = Array.from({ length: n }, () => []);
      EF.forEach(l => { nb[l[1]].push(l[2]); nb[l[2]].push(l[1]); });
      const tmp = new Float64Array(n * 6);
      for (let it = 0; it < smoothIt; it++) {
        for (let v = 0; v < n; v++) {
          const o = 6 * v, m = nb[v].length;
          for (let j = 0; j < 6; j++) { let s = Tn[o + j]; nb[v].forEach(u => { s += Tn[6 * u + j]; }); tmp[o + j] = s / (m + 1); }
        }
        Tn.set(tmp);
      }
    }
    const kap = new Float64Array(n), conf = new Float64Array(n), D = new Float64Array(n * 3);
    for (let v = 0; v < n; v++) {
      const o = 6 * v, nx = N[3 * v], ny = N[3 * v + 1], nz = N[3 * v + 2], fr = frame(nx, ny, nz);
      const m = (x, y, z, p, q, r) => x * (Tn[o] * p + Tn[o + 1] * q + Tn[o + 2] * r) + y * (Tn[o + 1] * p + Tn[o + 3] * q + Tn[o + 4] * r) + z * (Tn[o + 2] * p + Tn[o + 4] * q + Tn[o + 5] * r);
      const a = m(fr[0], fr[1], fr[2], fr[0], fr[1], fr[2]), b = m(fr[0], fr[1], fr[2], fr[3], fr[4], fr[5]), c = m(fr[3], fr[4], fr[5], fr[3], fr[4], fr[5]);
      const mean = (a + c) / 2, d = Math.hypot((a - c) / 2, b), l1 = mean + d, l2 = mean - d, th = .5 * Math.atan2(2 * b, a - c);
      kap[v] = Math.max(Math.abs(l1), Math.abs(l2));
      conf[v] = (l1 - l2) / (Math.abs(l1) + Math.abs(l2) + 1e-12);
      const ct = Math.cos(th), sn = Math.sin(th);
      D[3 * v] = ct * fr[0] + sn * fr[3]; D[3 * v + 1] = ct * fr[1] + sn * fr[4]; D[3 * v + 2] = ct * fr[2] + sn * fr[5];
    }
    return { kap, conf, D, N, A, elen: ec ? elen / ec : 0, EF };
  }

  /* ---------- size field per triangle of T ---------- */
  function sizing(T, nT, triV, M, cv, want) {
    const AR = new Float64Array(nT), KT = new Float64Array(nT);
    let area = 0;
    for (let t = 0; t < nT; t++) {
      const b = 9 * t, ux = T[b + 3] - T[b], uy = T[b + 4] - T[b + 1], uz = T[b + 5] - T[b + 2], vx = T[b + 6] - T[b], vy = T[b + 7] - T[b + 1], vz = T[b + 8] - T[b + 2];
      AR[t] = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; area += AR[t];
      KT[t] = (cv.kap[triV[3 * t]] + cv.kap[triV[3 * t + 1]] + cv.kap[triV[3 * t + 2]]) / 3;
    }
    /* 1.57 / k: about four lattice steps (eight final quads) around a tube of radius 1 / k */
    const Lof = (s, t) => { const k = KT[t], c = k > 0 ? 1.57 / k : s; return c < s / 8 ? s / 8 : c > s ? s : c; };
    const count = s => { let c = 0; for (let t = 0; t < nT; t++) { const L = Lof(s, t); c += AR[t] / (L * L); } return 4 * c; };
    let lo = Math.sqrt(4 * area / want) / 8, hi = Math.sqrt(4 * area / want);
    for (let i = 0; i < 40; i++) { const m = Math.sqrt(lo * hi); if (count(m) > want) lo = m; else hi = m; }
    const s = Math.sqrt(lo * hi), n = M.X.length, LV = new Float64Array(n).fill(Infinity);
    for (let t = 0; t < nT; t++) { const L = Lof(s, t); for (let k = 0; k < 3; k++) { const v = triV[3 * t + k]; if (v < n && L < LV[v]) LV[v] = L; } }
    for (let v = 0; v < n; v++) if (!Number.isFinite(LV[v])) LV[v] = s;
    /* gradation: neighbours may not differ by more than 0.35 of the distance between them */
    const E = []; cv.EF.forEach(l => E.push(l[1], l[2]));
    for (let pass = 0; pass < 6; pass++) {
      let ch = 0;
      for (let i = 0; i < E.length; i += 2) {
        const a = E[i], b = E[i + 1], d = .35 * Math.hypot(M.X[b] - M.X[a], M.Y[b] - M.Y[a], M.Z[b] - M.Z[a]);
        if (LV[a] > LV[b] + d) { LV[a] = LV[b] + d; ch++; } else if (LV[b] > LV[a] + d) { LV[b] = LV[a] + d; ch++; }
      }
      if (!ch) break;
    }
    const Lt = new Float64Array(nT);
    let c = 0;
    for (let t = 0; t < nT; t++) { Lt[t] = (LV[triV[3 * t]] + LV[triV[3 * t + 1]] + LV[triV[3 * t + 2]]) / 3; c += AR[t] / (Lt[t] * Lt[t]); }
    const k = Math.sqrt(4 * c / want);
    for (let t = 0; t < nT; t++) Lt[t] *= k;
    return { Lt, s: s * k, area };
  }

  /* ---------- closest point on T, optionally only on triangles facing a given way ---------- */
  function makeIndex(T, nT) {
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < nT * 9; i += 3) for (let a = 0; a < 3; a++) { const x = T[i + a]; if (x < mn[a]) mn[a] = x; if (x > mx[a]) mx[a] = x; }
    const big = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1, ext = [0, 0, 0];
    for (let a = 0; a < 3; a++) { mn[a] -= big * 1e-3; mx[a] += big * 1e-3; ext[a] = mx[a] - mn[a]; }
    const cs = Math.cbrt(ext[0] * ext[1] * ext[2] / Math.min(Math.max(nT, 64), 4e5));
    const D = ext.map(e => Math.max(1, Math.min(128, Math.ceil(e / cs)))), h = ext.map((e, a) => e / D[a]);
    const cl = (x, a) => { const i = Math.floor((x - mn[a]) / h[a]); return i < 0 ? 0 : i >= D[a] ? D[a] - 1 : i; };
    const NC = D[0] * D[1] * D[2], start = new Int32Array(NC + 1), box = new Int32Array(nT * 6);
    for (let t = 0; t < nT; t++) for (let a = 0; a < 3; a++) {
      const b = 9 * t, x0 = Math.min(T[b + a], T[b + 3 + a], T[b + 6 + a]), x1 = Math.max(T[b + a], T[b + 3 + a], T[b + 6 + a]);
      box[6 * t + a] = cl(x0, a); box[6 * t + 3 + a] = cl(x1, a);
    }
    const each = (t, fn) => { const o = 6 * t; for (let k = box[o + 2]; k <= box[o + 5]; k++) for (let j = box[o + 1]; j <= box[o + 4]; j++) for (let i = box[o]; i <= box[o + 3]; i++) fn((k * D[1] + j) * D[0] + i); };
    for (let t = 0; t < nT; t++) each(t, c => { start[c + 1]++; });
    for (let c = 0; c < NC; c++) start[c + 1] += start[c];
    const items = new Int32Array(start[NC]), fill = start.slice(0, NC);
    for (let t = 0; t < nT; t++) each(t, c => { items[fill[c]++] = t; });
    const N = new Float64Array(nT * 3);
    for (let t = 0; t < nT; t++) {
      const b = 9 * t, ux = T[b + 3] - T[b], uy = T[b + 4] - T[b + 1], uz = T[b + 5] - T[b + 2], vx = T[b + 6] - T[b], vy = T[b + 7] - T[b + 1], vz = T[b + 8] - T[b + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
      N[3 * t] = nx / l; N[3 * t + 1] = ny / l; N[3 * t + 2] = nz / l;
    }
    const stamp = new Int32Array(nT); let qid = 0;
    const hmin = Math.min(h[0], h[1], h[2]), RMAX = Math.max(D[0], D[1], D[2]);
    let cpx = 0, cpy = 0, cpz = 0;
    function cpTri(px, py, pz, b) {
      /* Ericson, Real-Time Collision Detection 5.1.5 */
      const ax = T[b], ay = T[b + 1], az = T[b + 2], bx = T[b + 3], by = T[b + 4], bz = T[b + 5], cx = T[b + 6], cy = T[b + 7], cz = T[b + 8];
      const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
      const apx = px - ax, apy = py - ay, apz = pz - az, d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
      if (d1 <= 0 && d2 <= 0) { cpx = ax; cpy = ay; cpz = az; return; }
      const bpx = px - bx, bpy = py - by, bpz = pz - bz, d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
      if (d3 >= 0 && d4 <= d3) { cpx = bx; cpy = by; cpz = bz; return; }
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); cpx = ax + abx * v; cpy = ay + aby * v; cpz = az + abz * v; return; }
      const qx = px - cx, qy = py - cy, qz = pz - cz, d5 = abx * qx + aby * qy + abz * qz, d6 = acx * qx + acy * qy + acz * qz;
      if (d6 >= 0 && d5 <= d6) { cpx = cx; cpy = cy; cpz = cz; return; }
      const vb = d5 * d2 - d1 * d6;
      if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); cpx = ax + acx * w; cpy = ay + acy * w; cpz = az + acz * w; return; }
      const va = d3 * d6 - d5 * d4;
      if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); cpx = bx + (cx - bx) * w; cpy = by + (cy - by) * w; cpz = bz + (cz - bz) * w; return; }
      const dn = 1 / (va + vb + vc), v = vb * dn, w = vc * dn;
      cpx = ax + abx * v + acx * w; cpy = ay + aby * v + acy * w; cpz = az + abz * v + acz * w;
    }
    /* nearest point on a triangle whose normal has dot >= minDot with (nx, ny, nz); minDot -2 takes any */
    function closest(px, py, pz, out, nx, ny, nz, minDot) {
      const c0 = [cl(px, 0), cl(py, 1), cl(pz, 2)], filt = minDot > -1.5; qid++;
      let best = Infinity, bt = -1;
      for (let r = 0; r <= RMAX; r++) {
        const k0 = c0[2] - r, k1 = c0[2] + r, j0 = c0[1] - r, j1 = c0[1] + r, i0 = c0[0] - r, i1 = c0[0] + r;
        for (let k = Math.max(0, k0); k <= Math.min(D[2] - 1, k1); k++) for (let j = Math.max(0, j0); j <= Math.min(D[1] - 1, j1); j++) {
          const full = k === k0 || k === k1 || j === j0 || j === j1;
          for (let i = Math.max(0, i0); i <= Math.min(D[0] - 1, i1); i++) {
            if (!full && i !== i0 && i !== i1) continue;
            const ci = (k * D[1] + j) * D[0] + i;
            for (let q = start[ci], e = start[ci + 1]; q < e; q++) {
              const t = items[q]; if (stamp[t] === qid) continue; stamp[t] = qid;
              if (filt && N[3 * t] * nx + N[3 * t + 1] * ny + N[3 * t + 2] * nz < minDot) continue;
              cpTri(px, py, pz, 9 * t); const d = (cpx - px) ** 2 + (cpy - py) ** 2 + (cpz - pz) ** 2;
              if (d < best) { best = d; bt = t; out[0] = cpx; out[1] = cpy; out[2] = cpz; }
            }
          }
        }
        if (bt >= 0 && best <= (r * hmin) ** 2) break;
        if (k0 <= 0 && j0 <= 0 && i0 <= 0 && k1 >= D[2] - 1 && j1 >= D[1] - 1 && i1 >= D[0] - 1) break;
      }
      return bt;
    }
    return { closest, N };
  }

  /* ---------- 3. symmetry test and cut ---------- */
  function symmetric(T, nT, cx, R, closest) {
    let tot = 0; const cum = new Float64Array(nT);
    let below = 0, above = 0;
    for (let t = 0; t < nT; t++) {
      const b = 9 * t, ux = T[b + 3] - T[b], uy = T[b + 4] - T[b + 1], uz = T[b + 5] - T[b + 2], vx = T[b + 6] - T[b], vy = T[b + 7] - T[b + 1], vz = T[b + 8] - T[b + 2];
      tot += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; cum[t] = tot;
      const x = (T[b] + T[b + 3] + T[b + 6]) / 3; if (x < cx) below++; else above++;
    }
    if (!below || !above || !tot) return false;
    let s = 12345, ok = 0; const out = [0, 0, 0], S = 400, tol = R * .006;
    const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < S; i++) {
      const r = rnd() * tot; let lo = 0, hi = nT - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; }
      let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const b = 9 * lo, px = T[b] + (T[b + 3] - T[b]) * u + (T[b + 6] - T[b]) * v, py = T[b + 1] + (T[b + 4] - T[b + 1]) * u + (T[b + 7] - T[b + 1]) * v, pz = T[b + 2] + (T[b + 5] - T[b + 2]) * u + (T[b + 8] - T[b + 2]) * v;
      const mx = 2 * cx - px; closest(mx, py, pz, out);
      if (Math.hypot(out[0] - mx, out[1] - py, out[2] - pz) <= tol) ok++;
    }
    return ok >= S * .96;
  }
  /* keep the x >= cx side; cut vertices land exactly on the plane */
  function cut(M, cx, R, TIv) {
    const { X, Y, Z, F } = M, eps = R * 1e-5, n = X.length, s = new Float64Array(n);
    for (let v = 0; v < n; v++) { let d = X[v] - cx; if (Math.abs(d) <= eps) { d = 0; X[v] = cx; } s[v] = d; }
    const mid = new Map(), NF = [];
    const at = (a, b) => {
      const k = ekey(a, b); let m = mid.get(k); if (m !== undefined) return m;
      const t = s[a] / (s[a] - s[b]); m = X.length;
      X.push(cx); Y.push(Y[a] + (Y[b] - Y[a]) * t); Z.push(Z[a] + (Z[b] - Z[a]) * t); s[m] = 0; TIv.push(TIv[a]);
      mid.set(k, m); return m;
    };
    const s2 = i => (i < s.length ? s[i] : 0);
    for (let f = 0; f < F.length / 3; f++) {
      const p = [F[3 * f], F[3 * f + 1], F[3 * f + 2]];
      if (p.every(v => s[v] === 0)) continue;
      if (p.every(v => s[v] >= 0)) { NF.push(p[0], p[1], p[2]); continue; }
      if (p.every(v => s[v] <= 0)) continue;
      const poly = [];
      for (let k = 0; k < 3; k++) {
        const a = p[k], b = p[(k + 1) % 3];
        if (s2(a) >= 0) poly.push(a);
        if ((s2(a) < 0 && s2(b) > 0) || (s2(a) > 0 && s2(b) < 0)) poly.push(at(a, b));
      }
      for (let k = 1; k + 1 < poly.length; k++) if (poly[0] !== poly[k] && poly[k] !== poly[k + 1] && poly[0] !== poly[k + 1]) NF.push(poly[0], poly[k], poly[k + 1]);
    }
    M.F = NF;
    return M;
  }

  /* ---------- the build ---------- */
  function build(T, opt) {
    opt = opt || {};
    const t0 = now(), nT = Math.floor((T && T.length || 0) / 9);
    if (!nT) return { error: 'empty' };
    const want = Math.max(48, Math.round(opt.faces || 1500)), out = [0, 0, 0], corr = opt.corr || .92;
    const IX = makeIndex(T, nT), closest = (x, y, z, o) => IX.closest(x, y, z, o, 0, 0, 0, -2);
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < nT * 9; i += 3) for (let a = 0; a < 3; a++) { const x = T[i + a]; if (x < mn[a]) mn[a] = x; if (x > mx[a]) mx[a] = x; }
    const R = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2 || 1;
    const W = weld(T, nT, R), C0 = clean(W.X, W.Y, W.Z, W.triV, nT);
    if (C0.F.length < 12) return { error: 'nonmanifold', stats: C0.st };
    const st = Object.assign({ inputTris: nT, weldedVerts: W.X.length }, C0.st);
    /* curvature, smoothed over about half the coarse edge length */
    const pre = curvature(C0, 0);
    let area0 = 0; for (let v = 0; v < pre.A.length; v++) area0 += pre.A[v];
    const Lg = 2 * Math.sqrt(area0 / want), it = Math.min(120, Math.round((.5 * Lg / Math.max(pre.elen, 1e-9)) ** 2));
    const cv = it > 0 ? curvature(C0, it) : pre;
    const SZ = sizing(T, nT, W.triV, C0, cv, want);
    const Lt = SZ.Lt;
    /* per triangle of T: the principal direction with the most confidence */
    const DT = new Float64Array(nT * 3), CT = new Float64Array(nT);
    for (let t = 0; t < nT; t++) {
      let best = -1, bv = W.triV[3 * t];
      for (let k = 0; k < 3; k++) { const v = W.triV[3 * t + k]; if (v < cv.conf.length && cv.conf[v] > best) { best = cv.conf[v]; bv = v; } }
      if (bv < cv.conf.length) { DT[3 * t] = cv.D[3 * bv]; DT[3 * t + 1] = cv.D[3 * bv + 1]; DT[3 * t + 2] = cv.D[3 * bv + 2]; CT[t] = Math.max(0, best); }
    }
    /* starting triangle of T for each welded vertex */
    const TIv = new Array(C0.X.length).fill(0);
    for (let t = nT - 1; t >= 0; t--) for (let k = 0; k < 3; k++) { const v = W.triV[3 * t + k]; if (v < TIv.length) TIv[v] = t; }
    let cx = null;
    if (Number.isFinite(opt.mirror) && symmetric(T, nT, opt.mirror, R, closest)) cx = opt.mirror;
    const M0 = { X: C0.X.slice(), Y: C0.Y.slice(), Z: C0.Z.slice(), F: C0.F.slice() };
    if (cx !== null) { cut(M0, cx, R, TIv); splitBowties(M0.X, M0.Y, M0.Z, M0.F, st, (u, v) => { TIv[u] = TIv[v]; }); }
    st.half = cx !== null;
    if (M0.F.length < 6) return { error: 'empty', stats: st };
    /* the cut outline on the plane: seam points are projected onto it, not onto the surface */
    const SEG = [];
    if (cx !== null) {
      const ec = new Map();
      for (let i = 0; i < M0.F.length; i += 3) for (let k = 0; k < 3; k++) { const e = ekey(M0.F[i + k], M0.F[i + (k + 1) % 3]); ec.set(e, (ec.get(e) || 0) + 1); }
      ec.forEach((c, e) => { if (c !== 1) return; const a = Math.floor(e / EK), b = e - a * EK; if (M0.X[a] === cx && M0.X[b] === cx) SEG.push(M0.Y[a], M0.Z[a], M0.Y[b], M0.Z[b], TIv[a]); });
    }
    function seamPoint(y, z, o) {
      let best = Infinity, bt = -1;
      for (let i = 0; i < SEG.length; i += 5) {
        const ay = SEG[i], az = SEG[i + 1], dy = SEG[i + 2] - ay, dz = SEG[i + 3] - az, l = dy * dy + dz * dz;
        let t = l ? ((y - ay) * dy + (z - az) * dz) / l : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const py = ay + dy * t, pz = az + dz * t, d = (py - y) ** 2 + (pz - z) ** 2;
        if (d < best) { best = d; o[1] = py; o[2] = pz; bt = SEG[i + 4]; }
      }
      return bt;
    }

    /* ---------- dynamic triangle mesh ---------- */
    const X = M0.X, Y = M0.Y, Z = M0.Z, FA = M0.F, nF0 = FA.length / 3;
    const FD = new Array(nF0).fill(0), VD = new Array(X.length).fill(0), TI = TIv.slice(0, X.length);
    while (TI.length < X.length) TI.push(0);
    let VF = vfOf(X.length, FA);
    const TAG = new Array(X.length).fill(0), DX = [], DY = [], DZ = [], NX = [], NY = [], NZ = [];
    const Lv = v => Lt[TI[v]] || SZ.s;
    let useField = false;
    function retag() {
      for (let v = 0; v < X.length; v++) TAG[v] = 0;
      const cnt = new Map();
      for (let f = 0; f < FD.length; f++) if (!FD[f]) for (let k = 0; k < 3; k++) { const e = ekey(FA[3 * f + k], FA[3 * f + (k + 1) % 3]); cnt.set(e, (cnt.get(e) || 0) + 1); }
      cnt.forEach((c, e) => {
        if (c !== 1) return;
        const a = Math.floor(e / EK), b = e - a * EK;
        const seam = cx !== null && X[a] === cx && X[b] === cx;
        [a, b].forEach(v => { TAG[v] = Math.max(TAG[v], seam ? 2 : 1); });
      });
      /* a vertex where a seam meets another boundary counts as seam (it stays on the plane) */
    }
    retag();
    const alive = f => !FD[f];
    const facesOf = v => { const l = VF[v]; let w = 0; for (let i = 0; i < l.length; i++) if (!FD[l[i]]) l[w++] = l[i]; l.length = w; return l; };
    function nbrs(v) {
      const s = new Set(); facesOf(v).forEach(f => { for (let k = 0; k < 3; k++) { const u = FA[3 * f + k]; if (u !== v) s.add(u); } });
      return s;
    }
    function edgeFaces(a, b) { const r = []; facesOf(a).forEach(f => { if (FA[3 * f] === b || FA[3 * f + 1] === b || FA[3 * f + 2] === b) r.push(f); }); return r; }
    function third(f, a, b) { for (let k = 0; k < 3; k++) { const v = FA[3 * f + k]; if (v !== a && v !== b) return v; } return -1; }
    function hasDir(f, a, b) { for (let k = 0; k < 3; k++) if (FA[3 * f + k] === a && FA[3 * f + (k + 1) % 3] === b) return true; return false; }
    function project(v) {
      if (cx !== null && TAG[v] === 2 && SEG.length) {
        const t = seamPoint(Y[v], Z[v], out); X[v] = cx; if (t >= 0) { TI[v] = t; Y[v] = out[1]; Z[v] = out[2]; }
        return;
      }
      let nx = NX[v], ny = NY[v], nz = NZ[v];
      if (!(nx * nx + ny * ny + nz * nz > .5)) { const t0 = TI[v]; nx = IX.N[3 * t0]; ny = IX.N[3 * t0 + 1]; nz = IX.N[3 * t0 + 2]; }
      let t = IX.closest(X[v], Y[v], Z[v], out, nx, ny, nz, .1);
      if (t < 0) t = IX.closest(X[v], Y[v], Z[v], out, 0, 0, 0, -2);
      if (t < 0) return;
      TI[v] = t; X[v] = out[0]; Y[v] = out[1]; Z[v] = out[2];
      if (cx !== null && X[v] < cx + Lv(v) * .02) X[v] = cx + Lv(v) * .02;
    }
    function normals() {
      const n = X.length, fn = [0, 0, 0];
      for (let v = 0; v < n; v++) { NX[v] = 0; NY[v] = 0; NZ[v] = 0; }
      for (let f = 0; f < FD.length; f++) {
        if (FD[f]) continue;
        const a = FA[3 * f], b = FA[3 * f + 1], c = FA[3 * f + 2], ar = faceNormal(X, Y, Z, a, b, c, fn);
        [a, b, c].forEach(v => { NX[v] += fn[0] * ar; NY[v] += fn[1] * ar; NZ[v] += fn[2] * ar; });
      }
      for (let v = 0; v < n; v++) { const l = Math.hypot(NX[v], NY[v], NZ[v]); if (l > 0) { NX[v] /= l; NY[v] /= l; NZ[v] /= l; } else { NX[v] = 0; NY[v] = 0; NZ[v] = 0; } }
    }
    /* field: the representative of d_j's four directions closest to (x, y, z) */
    function compat(j, x, y, z, o) {
      const ux = DX[j], uy = DY[j], uz = DZ[j], vx = NY[j] * uz - NZ[j] * uy, vy = NZ[j] * ux - NX[j] * uz, vz = NX[j] * uy - NY[j] * ux;
      const du = ux * x + uy * y + uz * z, dv = vx * x + vy * y + vz * z;
      if (Math.abs(du) >= Math.abs(dv)) { const s = du >= 0 ? 1 : -1; o[0] = ux * s; o[1] = uy * s; o[2] = uz * s; }
      else { const s = dv >= 0 ? 1 : -1; o[0] = vx * s; o[1] = vy * s; o[2] = vz * s; }
      return o;
    }
    function lenM(a, b) {
      const ex = X[b] - X[a], ey = Y[b] - Y[a], ez = Z[b] - Z[a];
      if (!useField) return Math.hypot(ex, ey, ez);
      const ux = DX[a], uy = DY[a], uz = DZ[a], vx = NY[a] * uz - NZ[a] * uy, vy = NZ[a] * ux - NX[a] * uz, vz = NX[a] * uy - NY[a] * ux;
      const lu = Math.abs(ex * ux + ey * uy + ez * uz), lv = Math.abs(ex * vx + ey * vy + ez * vz), ln = Math.abs(ex * NX[a] + ey * NY[a] + ez * NZ[a]);
      return Math.hypot(Math.max(lu, lv), ln);
    }
    function addVertex(x, y, z, ti, tag) {
      const v = X.length; X.push(x); Y.push(y); Z.push(z); TI.push(ti); TAG.push(tag); VD.push(0); VF.push([]);
      DX.push(0); DY.push(0); DZ.push(0); NX.push(0); NY.push(0); NZ.push(0); return v;
    }
    function avgNormal(m, list) {
      let x = 0, y = 0, z = 0; list.forEach(v => { x += NX[v]; y += NY[v]; z += NZ[v]; });
      const l = Math.hypot(x, y, z); if (l > 1e-9) { NX[m] = x / l; NY[m] = y / l; NZ[m] = z / l; }
    }
    function addFace(a, b, c) { const f = FD.length; FA.push(a, b, c); FD.push(0); VF[a].push(f); VF[b].push(f); VF[c].push(f); return f; }
    function edges() {
      const E = new Map();
      for (let f = 0; f < FD.length; f++) if (!FD[f]) for (let k = 0; k < 3; k++) { const a = FA[3 * f + k], b = FA[3 * f + (k + 1) % 3], e = ekey(a, b); E.set(e, (E.get(e) || 0) + 1); }
      const L = []; E.forEach((c, e) => { const a = Math.floor(e / EK); L.push(a, e - a * EK, c); });
      return L;
    }
    const tmpN = [0, 0, 0], tmpO = [0, 0, 0];
    /* would moving these faces (one corner replaced) fold or squash them? */
    function facesOK(list, from, to, px, py, pz, skipWith) {
      for (let i = 0; i < list.length; i++) {
        const f = list[i]; if (skipWith >= 0 && (FA[3 * f] === skipWith || FA[3 * f + 1] === skipWith || FA[3 * f + 2] === skipWith)) continue;
        const a = FA[3 * f], b = FA[3 * f + 1], c = FA[3 * f + 2];
        faceNormal(X, Y, Z, a, b, c, tmpO);
        const P = [a, b, c].map(v => (v === from ? [px, py, pz] : [X[v], Y[v], Z[v]]));
        const ux = P[1][0] - P[0][0], uy = P[1][1] - P[0][1], uz = P[1][2] - P[0][2], vx = P[2][0] - P[0][0], vy = P[2][1] - P[0][1], vz = P[2][2] - P[0][2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
        const e2 = Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (P[2][0] - P[1][0]) ** 2 + (P[2][1] - P[1][1]) ** 2 + (P[2][2] - P[1][2]) ** 2);
        if (l < e2 * .05) return false;
        if ((nx * tmpO[0] + ny * tmpO[1] + nz * tmpO[2]) / l < .35) return false;
      }
      void to; return true;
    }
    function split(a, b) {
      const fs = edgeFaces(a, b); if (!fs.length || fs.length > 2) return -1;
      const bnd = fs.length === 1, tag = bnd ? (TAG[a] === 2 && TAG[b] === 2 ? 2 : 1) : 0;
      const m = addVertex((X[a] + X[b]) / 2, (Y[a] + Y[b]) / 2, (Z[a] + Z[b]) / 2, TI[a], tag);
      avgNormal(m, [a, b]);
      if (useField) { compat(b, DX[a], DY[a], DZ[a], tmpO); DX[m] = DX[a] + tmpO[0]; DY[m] = DY[a] + tmpO[1]; DZ[m] = DZ[a] + tmpO[2]; const l = Math.hypot(DX[m], DY[m], DZ[m]) || 1; DX[m] /= l; DY[m] /= l; DZ[m] /= l; NX[m] = NX[a]; NY[m] = NY[a]; NZ[m] = NZ[a]; }
      fs.forEach(f => {
        const p = hasDir(f, a, b) ? a : b, q = p === a ? b : a, c = third(f, a, b);
        /* f = p -> q -> c becomes p -> m -> c, plus m -> q -> c */
        for (let k = 0; k < 3; k++) if (FA[3 * f + k] === q) FA[3 * f + k] = m;
        VF[m].push(f); VF[q] = VF[q].filter(g => g !== f);
        addFace(m, q, c);
      });
      project(m);
      return m;
    }
    function canCollapse(a, b, px, py, pz) {
      const fs = edgeFaces(a, b); if (!fs.length || fs.length > 2) return false;
      const bnd = fs.length === 1;
      if (TAG[a] && TAG[b] && !bnd) return false;
      if (bnd && TAG[a] !== TAG[b]) return false;
      const Na = nbrs(a), Nb = nbrs(b); let common = 0, bad = false;
      Na.forEach(u => { if (Nb.has(u)) { common++; if (!TAG[u] && nbrs(u).size <= 3) bad = true; } });
      if (bad || common !== (bnd ? 1 : 2)) return false;
      if (Na.size + Nb.size - common - 2 < 3) return false;
      const hiL = 4 / 3 * (Lv(a) + Lv(b)) / 2;
      let tooLong = false;
      const tx = X[b], ty = Y[b], tz = Z[b];
      X[b] = px; Y[b] = py; Z[b] = pz;
      const sx = X[a], sy = Y[a], sz = Z[a]; X[a] = px; Y[a] = py; Z[a] = pz;
      Na.forEach(u => { if (u !== b && lenM(a, u) > hiL) tooLong = true; });
      Nb.forEach(u => { if (u !== a && lenM(a, u) > hiL) tooLong = true; });
      X[a] = sx; Y[a] = sy; Z[a] = sz; X[b] = tx; Y[b] = ty; Z[b] = tz;
      if (tooLong) return false;
      return facesOK(facesOf(a), a, -1, px, py, pz, b) && facesOK(facesOf(b), b, -1, px, py, pz, a);
    }
    function collapse(a, b, px, py, pz) {
      /* b goes, a moves to p */
      edgeFaces(a, b).forEach(f => { FD[f] = 1; });
      facesOf(b).forEach(f => { for (let k = 0; k < 3; k++) if (FA[3 * f + k] === b) FA[3 * f + k] = a; VF[a].push(f); });
      VF[b] = []; VD[b] = 1;
      X[a] = px; Y[a] = py; Z[a] = pz;
      if (TAG[b] > TAG[a]) TAG[a] = TAG[b];
    }
    function valT(v) { return TAG[v] ? 4 : 6; }
    function flipPass() {
      const E = edges(); let n = 0;
      for (let i = 0; i < E.length; i += 3) {
        const a = E[i], b = E[i + 1]; if (E[i + 2] !== 2 || VD[a] || VD[b]) continue;
        const fs = edgeFaces(a, b); if (fs.length !== 2) continue;
        const f1 = hasDir(fs[0], a, b) ? fs[0] : fs[1], f2 = f1 === fs[0] ? fs[1] : fs[0];
        if (!hasDir(f1, a, b) || !hasDir(f2, b, a)) continue;
        const c = third(f1, a, b), d = third(f2, a, b);
        if (c === d || c < 0 || d < 0) continue;
        if (TAG[c] && TAG[d]) continue;
        const Nc = nbrs(c); if (Nc.has(d)) continue;
        const va = nbrs(a).size, vb = nbrs(b).size, vc = Nc.size, vd = nbrs(d).size;
        if (va <= 3 || vb <= 3) continue;
        const before = Math.abs(va - valT(a)) + Math.abs(vb - valT(b)) + Math.abs(vc - valT(c)) + Math.abs(vd - valT(d));
        const after = Math.abs(va - 1 - valT(a)) + Math.abs(vb - 1 - valT(b)) + Math.abs(vc + 1 - valT(c)) + Math.abs(vd + 1 - valT(d));
        let gain = before - after;
        if (useField && gain === 0) {
          /* tie: keep the diagonal that sits nearer 45 degrees to the field, so pairs make squares */
          gain = diagErr(a, b) - diagErr(c, d) > .15 ? 1 : 0;
        }
        if (gain <= 0) continue;
        /* new faces a -> d -> c and d -> b -> c must not fold */
        const n1 = [0, 0, 0], n2 = [0, 0, 0], o1 = [0, 0, 0], o2 = [0, 0, 0];
        const A1 = faceNormal(X, Y, Z, a, d, c, n1), A2 = faceNormal(X, Y, Z, d, b, c, n2);
        faceNormal(X, Y, Z, a, b, c, o1); faceNormal(X, Y, Z, b, a, d, o2);
        const ox = o1[0] + o2[0], oy = o1[1] + o2[1], oz = o1[2] + o2[2];
        if (n1[0] * ox + n1[1] * oy + n1[2] * oz < .5 || n2[0] * ox + n2[1] * oy + n2[2] * oz < .5) continue;
        if (n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2] < .2) continue;
        const L2 = (X[c] - X[d]) ** 2 + (Y[c] - Y[d]) ** 2 + (Z[c] - Z[d]) ** 2;
        if (A1 < L2 * .02 || A2 < L2 * .02) continue;
        FA[3 * f1] = a; FA[3 * f1 + 1] = d; FA[3 * f1 + 2] = c;
        FA[3 * f2] = d; FA[3 * f2 + 1] = b; FA[3 * f2 + 2] = c;
        VF[a] = VF[a].filter(g => g !== f2); VF[b] = VF[b].filter(g => g !== f1);
        VF[c].push(f2); VF[d].push(f1);
        n++;
      }
      return n;
    }
    function diagErr(a, b) {
      const ex = X[b] - X[a], ey = Y[b] - Y[a], ez = Z[b] - Z[a];
      const ux = DX[a], uy = DY[a], uz = DZ[a], vx = NY[a] * uz - NZ[a] * uy, vy = NZ[a] * ux - NX[a] * uz, vz = NX[a] * uy - NY[a] * ux;
      const lu = Math.abs(ex * ux + ey * uy + ez * uz), lv = Math.abs(ex * vx + ey * vy + ez * vz), l = Math.hypot(lu, lv) || 1;
      return Math.abs(Math.max(lu, lv) / l - SQ) / (1 - SQ);
    }
    function splitPass() {
      const E = edges(); let n = 0;
      for (let i = 0; i < E.length; i += 3) {
        const a = E[i], b = E[i + 1]; if (VD[a] || VD[b]) continue;
        if (lenM(a, b) > 4 / 3 * (Lv(a) + Lv(b)) / 2 && split(a, b) >= 0) n++;
      }
      return n;
    }
    function collapsePass() {
      const E = edges(), cand = [];
      for (let i = 0; i < E.length; i += 3) { const a = E[i], b = E[i + 1], L = lenM(a, b), lo = .8 * (Lv(a) + Lv(b)) / 2; if (L < lo) cand.push([L / lo, a, b]); }
      cand.sort((p, q) => p[0] - q[0]);
      let n = 0;
      for (let i = 0; i < cand.length; i++) {
        let a = cand[i][1], b = cand[i][2]; if (VD[a] || VD[b]) continue;
        if (lenM(a, b) >= .8 * (Lv(a) + Lv(b)) / 2) continue;
        let px, py, pz;
        if (TAG[b] > TAG[a]) { const t = a; a = b; b = t; }
        if (TAG[a] && !TAG[b]) { px = X[a]; py = Y[a]; pz = Z[a]; }
        else { px = (X[a] + X[b]) / 2; py = (Y[a] + Y[b]) / 2; pz = (Z[a] + Z[b]) / 2; if (TAG[a] === 2) px = cx; }
        if (!canCollapse(a, b, px, py, pz)) {
          if (!TAG[a] && !TAG[b]) {
            /* try keeping either end in place */
            if (canCollapse(a, b, X[a], Y[a], Z[a])) { collapse(a, b, X[a], Y[a], Z[a]); n++; }
            else if (canCollapse(b, a, X[b], Y[b], Z[b])) { collapse(b, a, X[b], Y[b], Z[b]); n++; }
          }
          continue;
        }
        collapse(a, b, px, py, pz); n++;
      }
      return n;
    }
    function bnbrs(v) {
      /* neighbours along boundary edges */
      const r = []; nbrs(v).forEach(u => { if (TAG[u] && edgeFaces(v, u).length === 1) r.push(u); });
      return r;
    }
    function relaxPass(lattice, w) {
      normals();
      const n = X.length, NXp = new Float64Array(n), NYp = new Float64Array(n), NZp = new Float64Array(n), mv = new Uint8Array(n);
      for (let v = 0; v < n; v++) {
        if (VD[v] || !VF[v].length) continue;
        let tx = 0, ty = 0, tz = 0, k = 0;
        if (TAG[v]) {
          const bn = bnbrs(v); if (bn.length !== 2) continue;
          bn.forEach(u => { tx += X[u]; ty += Y[u]; tz += Z[u]; }); k = 2;
          tx /= k; ty /= k; tz /= k;
          NXp[v] = X[v] + (tx - X[v]) * w * .5; NYp[v] = Y[v] + (ty - Y[v]) * w * .5; NZp[v] = Z[v] + (tz - Z[v]) * w * .5; mv[v] = 1;
          continue;
        }
        const nb = nbrs(v); if (nb.size < 3) continue;
        let cxs = 0, cys = 0, czs = 0;
        nb.forEach(u => { cxs += X[u]; cys += Y[u]; czs += Z[u]; });
        cxs /= nb.size; cys /= nb.size; czs /= nb.size;
        if (lattice) {
          const h = Lv(v), ux = DX[v], uy = DY[v], uz = DZ[v], vx = NY[v] * uz - NZ[v] * uy, vy = NZ[v] * ux - NX[v] * uz, vz = NX[v] * uy - NY[v] * ux;
          nb.forEach(u => {
            const ox = X[v] - X[u], oy = Y[v] - Y[u], oz = Z[v] - Z[u];
            const hh = (h + Lv(u)) / 2;
            let a = (ox * ux + oy * uy + oz * uz) / hh, b = (ox * vx + oy * vy + oz * vz) / hh;
            let ra = Math.round(a), rb = Math.round(b);
            if (!ra && !rb) { if (Math.abs(a) >= Math.abs(b)) ra = a >= 0 ? 1 : -1; else rb = b >= 0 ? 1 : -1; }
            ra = ra > 1 ? 1 : ra < -1 ? -1 : ra; rb = rb > 1 ? 1 : rb < -1 ? -1 : rb;
            tx += X[u] + hh * (ra * ux + rb * vx); ty += Y[u] + hh * (ra * uy + rb * vy); tz += Z[u] + hh * (ra * uz + rb * vz);
          });
          tx /= nb.size; ty /= nb.size; tz /= nb.size;
          tx = .75 * tx + .25 * cxs; ty = .75 * ty + .25 * cys; tz = .75 * tz + .25 * czs;
        } else { tx = cxs; ty = cys; tz = czs; }
        let dx = (tx - X[v]) * w, dy = (ty - Y[v]) * w, dz = (tz - Z[v]) * w;
        const dn = dx * NX[v] + dy * NY[v] + dz * NZ[v]; dx -= dn * NX[v]; dy -= dn * NY[v]; dz -= dn * NZ[v];
        NXp[v] = X[v] + dx; NYp[v] = Y[v] + dy; NZp[v] = Z[v] + dz; mv[v] = 1;
      }
      for (let v = 0; v < n; v++) if (mv[v]) {
        const ox = X[v], oy = Y[v], oz = Z[v];
        X[v] = NXp[v]; Y[v] = NYp[v]; Z[v] = NZp[v]; if (TAG[v] === 2) X[v] = cx;
        project(v);
        /* undo a move that folds a face */
        const px = X[v], py = Y[v], pz = Z[v]; X[v] = ox; Y[v] = oy; Z[v] = oz;
        if (facesOK(facesOf(v), v, -1, px, py, pz, -1)) { X[v] = px; Y[v] = py; Z[v] = pz; }
      }
    }
    function fieldPass(iters, seed) {
      normals();
      const n = X.length, data = new Float64Array(n * 3), cw = new Float64Array(n), fixed = new Uint8Array(n);
      for (let v = 0; v < n; v++) {
        if (VD[v] || !VF[v].length) continue;
        const nx = NX[v], ny = NY[v], nz = NZ[v];
        if (TAG[v]) {
          const bn = bnbrs(v);
          if (bn.length === 2) {
            let tx = X[bn[1]] - X[bn[0]], ty = Y[bn[1]] - Y[bn[0]], tz = Z[bn[1]] - Z[bn[0]]; const dn = tx * nx + ty * ny + tz * nz;
            tx -= dn * nx; ty -= dn * ny; tz -= dn * nz; const l = Math.hypot(tx, ty, tz);
            if (l > 0) { DX[v] = tx / l; DY[v] = ty / l; DZ[v] = tz / l; fixed[v] = 1; continue; }
          }
        }
        const t = TI[v]; let dx = DT[3 * t], dy = DT[3 * t + 1], dz = DT[3 * t + 2];
        const dn = dx * nx + dy * ny + dz * nz; dx -= dn * nx; dy -= dn * ny; dz -= dn * nz;
        let l = Math.hypot(dx, dy, dz);
        if (l < 1e-9) { const fr = frame(nx, ny, nz); dx = fr[0]; dy = fr[1]; dz = fr[2]; l = 1; cw[v] = 0; } else cw[v] = 3 * CT[t] * CT[t];
        data[3 * v] = dx / l; data[3 * v + 1] = dy / l; data[3 * v + 2] = dz / l;
        if (seed || !(DX[v] || DY[v] || DZ[v])) { DX[v] = data[3 * v]; DY[v] = data[3 * v + 1]; DZ[v] = data[3 * v + 2]; }
        else { const dd = DX[v] * nx + DY[v] * ny + DZ[v] * nz; DX[v] -= dd * nx; DY[v] -= dd * ny; DZ[v] -= dd * nz; const m = Math.hypot(DX[v], DY[v], DZ[v]) || 1; DX[v] /= m; DY[v] /= m; DZ[v] /= m; }
      }
      const NB = [];
      for (let v = 0; v < n; v++) NB.push(VD[v] || !VF[v].length ? [] : [...nbrs(v)]);
      const o = [0, 0, 0];
      for (let it = 0; it < iters; it++) {
        for (let q = 0; q < n; q++) {
          const v = it & 1 ? n - 1 - q : q;
          if (fixed[v] || !NB[v].length) continue;
          let ax = DX[v], ay = DY[v], az = DZ[v];
          let sx = 0, sy = 0, sz = 0;
          if (cw[v] > 0) { compat2(data, v, ax, ay, az, o); sx += o[0] * cw[v]; sy += o[1] * cw[v]; sz += o[2] * cw[v]; }
          NB[v].forEach(u => { compat(u, ax, ay, az, o); sx += o[0]; sy += o[1]; sz += o[2]; });
          const dn = sx * NX[v] + sy * NY[v] + sz * NZ[v]; sx -= dn * NX[v]; sy -= dn * NY[v]; sz -= dn * NZ[v];
          const l = Math.hypot(sx, sy, sz); if (l < 1e-12) continue;
          DX[v] = sx / l; DY[v] = sy / l; DZ[v] = sz / l;
        }
      }
      function compat2(arr, v, x, y, z, oo) {
        const ux = arr[3 * v], uy = arr[3 * v + 1], uz = arr[3 * v + 2], vx = NY[v] * uz - NZ[v] * uy, vy = NZ[v] * ux - NX[v] * uz, vz = NX[v] * uy - NY[v] * ux;
        const du = ux * x + uy * y + uz * z, dv = vx * x + vy * y + vz * z;
        if (Math.abs(du) >= Math.abs(dv)) { const s = du >= 0 ? 1 : -1; oo[0] = ux * s; oo[1] = uy * s; oo[2] = uz * s; }
        else { const s = dv >= 0 ? 1 : -1; oo[0] = vx * s; oo[1] = vy * s; oo[2] = vz * s; }
      }
    }
    const liveFaces = () => { let c = 0; for (let f = 0; f < FD.length; f++) if (!FD[f]) c++; return c; };
    function compactAll() {
      /* drop dead faces and vertices so the arrays stay small */
      const map = new Int32Array(X.length).fill(-1), keepF = [];
      for (let f = 0; f < FD.length; f++) if (!FD[f]) { keepF.push(f); for (let k = 0; k < 3; k++) map[FA[3 * f + k]] = 1; }
      let m = 0; const nX = [], nY = [], nZ = [], nT = [], nG = [], nDx = [], nDy = [], nDz = [], nNx = [], nNy = [], nNz = [];
      for (let v = 0; v < X.length; v++) if (map[v] > 0) { map[v] = m++; nX.push(X[v]); nY.push(Y[v]); nZ.push(Z[v]); nT.push(TI[v]); nG.push(TAG[v]); nDx.push(DX[v] || 0); nDy.push(DY[v] || 0); nDz.push(DZ[v] || 0); nNx.push(NX[v] || 0); nNy.push(NY[v] || 0); nNz.push(NZ[v] || 0); }
      const nFA = []; keepF.forEach(f => nFA.push(map[FA[3 * f]], map[FA[3 * f + 1]], map[FA[3 * f + 2]]));
      X.length = Y.length = Z.length = TI.length = TAG.length = 0; DX.length = DY.length = DZ.length = 0; NX.length = NY.length = NZ.length = 0;
      for (let v = 0; v < m; v++) { X.push(nX[v]); Y.push(nY[v]); Z.push(nZ[v]); TI.push(nT[v]); TAG.push(nG[v]); DX.push(nDx[v]); DY.push(nDy[v]); DZ.push(nDz[v]); NX.push(nNx[v]); NY.push(nNy[v]); NZ.push(nNz[v]); }
      FA.length = 0; nFA.forEach(x => FA.push(x));
      FD.length = 0; for (let f = 0; f < nFA.length / 3; f++) FD.push(0);
      VD.length = 0; for (let v = 0; v < m; v++) VD.push(0);
      VF = vfOf(m, FA);
    }

    /* coarsen: split / collapse until the count settles */
    st.startTris = liveFaces();
    let prev = -1;
    for (let pass = 0; pass < 14; pass++) {
      splitPass(); collapsePass(); flipPass(); relaxPass(false, .5);
      const c = liveFaces(); compactAll();
      if (pass >= 2 && prev > 0 && Math.abs(c - prev) < prev * .03) break;
      prev = c;
    }
    for (let pass = 0; pass < 2; pass++) { splitPass(); collapsePass(); flipPass(); relaxPass(false, .5); compactAll(); }
    /* the count drifts from the estimate (thin parts cannot hold their share); rescale once */
    {
      const est = 2 * liveFaces() * (cx !== null ? 2 : 1) * corr;
      if (Math.abs(est - want) > want * .08) {
        const k = Math.sqrt(est / want); for (let t = 0; t < Lt.length; t++) Lt[t] *= k;
        for (let pass = 0; pass < 3; pass++) { splitPass(); collapsePass(); flipPass(); relaxPass(false, .5); compactAll(); }
      }
    }
    /* field-aligned passes */
    normals(); fieldPass(60, true); useField = true;
    for (let pass = 0; pass < 6; pass++) {
      splitPass(); collapsePass(); flipPass(); compactAll();
      fieldPass(20, false);
      relaxPass(true, .6); relaxPass(true, .6);
    }
    for (let pass = 0; pass < 3; pass++) { flipPass(); relaxPass(true, .5); }
    compactAll(); normals(); fieldPass(10, false);
    st.remeshTris = liveFaces();

    /* ---------- 6. pair triangles into quads ---------- */
    const nF = FA.length / 3, mate = new Int32Array(nF).fill(-1), E2 = new Map();
    for (let f = 0; f < nF; f++) for (let k = 0; k < 3; k++) { const e = ekey(FA[3 * f + k], FA[3 * f + (k + 1) % 3]); const l = E2.get(e); if (l) l.push(f); else E2.set(e, [f]); }
    const quadOf = (f, g, a, b) => {
      /* f holds a -> b, g holds b -> a: quad a, d, b, c */
      const c = third(f, a, b), d = third(g, a, b); return [a, d, b, c];
    };
    function quadScore(q) {
      const P = q.map(v => [X[v], Y[v], Z[v]]);
      let nx = 0, ny = 0, nz = 0;
      for (let i = 0; i < 4; i++) { const p = P[i], r = P[(i + 1) % 4]; nx += (p[1] - r[1]) * (p[2] + r[2]); ny += (p[2] - r[2]) * (p[0] + r[0]); nz += (p[0] - r[0]) * (p[1] + r[1]); }
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      let sq = 0;
      for (let i = 0; i < 4; i++) {
        const p = P[i], a = P[(i + 3) % 4], b = P[(i + 1) % 4];
        const ux = b[0] - p[0], uy = b[1] - p[1], uz = b[2] - p[2], vx = a[0] - p[0], vy = a[1] - p[1], vz = a[2] - p[2];
        const cxx = uy * vz - uz * vy, cyy = uz * vx - ux * vz, czz = ux * vy - uy * vx;
        if (cxx * nx + cyy * ny + czz * nz <= 0) return -1;
        sq += Math.abs(ux * vx + uy * vy + uz * vz) / (Math.hypot(ux, uy, uz) * Math.hypot(vx, vy, vz) || 1);
      }
      sq /= 4;
      const v0 = q[0], ux = DX[v0], uy = DY[v0], uz = DZ[v0], vx = NY[v0] * uz - NZ[v0] * uy, vy = NZ[v0] * ux - NX[v0] * uz, vz = NX[v0] * uy - NY[v0] * ux;
      let al = 0;
      for (let i = 0; i < 4; i++) {
        const p = P[i], r = P[(i + 1) % 4], ex = r[0] - p[0], ey = r[1] - p[1], ez = r[2] - p[2];
        const lu = Math.abs(ex * ux + ey * uy + ez * uz), lv = Math.abs(ex * vx + ey * vy + ez * vz), l = Math.hypot(lu, lv) || 1;
        al += (1 - Math.max(lu, lv) / l) / (1 - SQ);
      }
      al /= 4;
      return 1 - (.55 * sq + .45 * al);
    }
    const cand = [];
    E2.forEach(l => {
      if (l.length !== 2) return;
      const f = l[0], g = l[1];
      let a = -1, b = -1;
      for (let k = 0; k < 3; k++) { const p = FA[3 * f + k], r = FA[3 * f + (k + 1) % 3]; if (hasDir(g, r, p)) { a = p; b = r; } }
      if (a < 0) return;
      const n1 = [0, 0, 0], n2 = [0, 0, 0]; faceNormal(X, Y, Z, FA[3 * f], FA[3 * f + 1], FA[3 * f + 2], n1); faceNormal(X, Y, Z, FA[3 * g], FA[3 * g + 1], FA[3 * g + 2], n2);
      if (n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2] < .3) return;
      const s = quadScore(quadOf(f, g, a, b)); if (s < 0) return;
      cand.push([s, f, g, a, b]);
    });
    cand.sort((p, q) => q[0] - p[0]);
    const pairOK = new Map();
    cand.forEach(c => { pairOK.set(c[1] * EK + c[2], c); pairOK.set(c[2] * EK + c[1], c); });
    cand.forEach(c => { if (mate[c[1]] < 0 && mate[c[2]] < 0) { mate[c[1]] = c[2]; mate[c[2]] = c[1]; } });
    /* free leftovers along short alternating paths */
    const adjF = f => { const r = []; for (let k = 0; k < 3; k++) { const l = E2.get(ekey(FA[3 * f + k], FA[3 * f + (k + 1) % 3])); if (l && l.length === 2) { const g = l[0] === f ? l[1] : l[0]; if (pairOK.has(f * EK + g)) r.push(g); } } return r; };
    function aug(t, depth, vis) {
      const nb = adjF(t);
      for (const u of nb) if (mate[u] < 0 && !vis.has(u)) { mate[t] = u; mate[u] = t; return true; }
      if (!depth) return false;
      for (const u of nb) {
        if (vis.has(u)) continue; vis.add(u);
        const m = mate[u]; if (m < 0 || vis.has(m)) continue; vis.add(m);
        mate[u] = -1; mate[m] = -1;
        if (aug(m, depth - 1, vis)) { mate[t] = u; mate[u] = t; return true; }
        mate[u] = m; mate[m] = u;
      }
      return false;
    }
    for (let f = 0; f < nF; f++) if (mate[f] < 0) aug(f, 6, new Set([f]));
    const polys = [];
    let nq = 0, nt = 0;
    for (let f = 0; f < nF; f++) {
      if (mate[f] < 0) { polys.push([FA[3 * f], FA[3 * f + 1], FA[3 * f + 2]]); nt++; continue; }
      const g = mate[f]; if (g < f) continue;
      const c = pairOK.get(f * EK + g); const ff = c[1], gg = c[2];
      polys.push(quadOf(ff, gg, c[3], c[4])); nq++;
    }
    st.pairs = nq; st.leftTris = nt;

    /* ---------- 7. one subdivision step: only quads remain ---------- */
    const mids = new Map(), useCount = new Map();
    polys.forEach(p => { for (let k = 0; k < p.length; k++) { const e = ekey(p[k], p[(k + 1) % p.length]); useCount.set(e, (useCount.get(e) || 0) + 1); } });
    const midOf = (a, b) => {
      const e = ekey(a, b); let m = mids.get(e); if (m !== undefined) return m;
      const bnd = useCount.get(e) === 1, tag = bnd ? (TAG[a] === 2 && TAG[b] === 2 ? 2 : 1) : 0;
      m = addVertex((X[a] + X[b]) / 2, (Y[a] + Y[b]) / 2, (Z[a] + Z[b]) / 2, TI[a], tag); avgNormal(m, [a, b]); project(m); mids.set(e, m); return m;
    };
    const Q = [];
    polys.forEach(p => {
      let x = 0, y = 0, z = 0; p.forEach(v => { x += X[v]; y += Y[v]; z += Z[v]; });
      const c = addVertex(x / p.length, y / p.length, z / p.length, TI[p[0]], 0); avgNormal(c, p); project(c);
      const m = p.map((v, k) => midOf(v, p[(k + 1) % p.length]));
      for (let k = 0; k < p.length; k++) Q.push([p[k], m[k], c, m[(k + p.length - 1) % p.length]]);
    });
    /* final relax over the quads: toward the mean of the neighbouring face centres */
    const nV = X.length, QF = Array.from({ length: nV }, () => []);
    Q.forEach((q, i) => q.forEach(v => QF[v].push(i)));
    const qe = new Map();
    Q.forEach(q => { for (let k = 0; k < 4; k++) { const e = ekey(q[k], q[(k + 1) % 4]); qe.set(e, (qe.get(e) || 0) + 1); } });
    const QB = Array.from({ length: nV }, () => []);
    qe.forEach((c, e) => { if (c !== 1) return; const a = Math.floor(e / EK), b = e - a * EK; QB[a].push(b); QB[b].push(a); });
    const qn = (q, PX, PY, PZ, o) => {
      let x = 0, y = 0, z = 0;
      for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; x += (PY[a] - PY[b]) * (PZ[a] + PZ[b]); y += (PZ[a] - PZ[b]) * (PX[a] + PX[b]); z += (PX[a] - PX[b]) * (PY[a] + PY[b]); }
      const l = Math.hypot(x, y, z) || 1; o[0] = x / l; o[1] = y / l; o[2] = z / l; return o;
    };
    const o1 = [0, 0, 0], o2 = [0, 0, 0];
    for (let it = 0; it < 4; it++) {
      const PX = X.slice(), PY = Y.slice(), PZ = Z.slice();
      for (let v = 0; v < nV; v++) {
        const fl = QF[v]; if (!fl.length) continue;
        let tx = 0, ty = 0, tz = 0, nx = 0, ny = 0, nz = 0;
        fl.forEach(i => { qn(Q[i], PX, PY, PZ, o1); nx += o1[0]; ny += o1[1]; nz += o1[2]; });
        const nl = Math.hypot(nx, ny, nz) || 1; NX[v] = nx / nl; NY[v] = ny / nl; NZ[v] = nz / nl;
        if (QB[v].length) {
          if (QB[v].length !== 2) continue;
          QB[v].forEach(u => { tx += PX[u]; ty += PY[u]; tz += PZ[u]; });
          tx = PX[v] * .5 + tx / 4; ty = PY[v] * .5 + ty / 4; tz = PZ[v] * .5 + tz / 4;
        } else {
          fl.forEach(i => { const q = Q[i]; q.forEach(u => { tx += PX[u]; ty += PY[u]; tz += PZ[u]; }); });
          tx /= fl.length * 4; ty /= fl.length * 4; tz /= fl.length * 4;
          let dx = (tx - PX[v]) * .8, dy = (ty - PY[v]) * .8, dz = (tz - PZ[v]) * .8;
          const dn = dx * NX[v] + dy * NY[v] + dz * NZ[v]; dx -= dn * NX[v]; dy -= dn * NY[v]; dz -= dn * NZ[v];
          tx = PX[v] + dx; ty = PY[v] + dy; tz = PZ[v] + dz;
        }
        const sx = X[v], sy = Y[v], sz = Z[v];
        X[v] = tx; Y[v] = ty; Z[v] = tz;
        if (QB[v].length && TAG[v] === 2) X[v] = cx;
        project(v);
        /* keep the move only if no face around it turns over */
        let ok = true;
        for (let j = 0; j < fl.length && ok; j++) { qn(Q[fl[j]], PX, PY, PZ, o1); qn(Q[fl[j]], X, Y, Z, o2); if (o1[0] * o2[0] + o1[1] * o2[1] + o1[2] * o2[2] < .3) ok = false; }
        if (!ok) { X[v] = sx; Y[v] = sy; Z[v] = sz; }
      }
    }
    /* compact */
    const used = new Int32Array(nV).fill(-1); let k = 0;
    Q.forEach(q => q.forEach(v => { if (used[v] < 0) used[v] = k++; }));
    const P = new Float64Array(k * 3);
    for (let v = 0; v < nV; v++) if (used[v] >= 0) { const i = used[v]; P[3 * i] = X[v]; P[3 * i + 1] = Y[v]; P[3 * i + 2] = Z[v]; if (TAG[v] === 2 && QB[v].length) P[3 * i] = cx; }
    const OF = Q.map(q => q.map(v => used[v]));
    st.quads = OF.length; st.verts = k; st.ms = Math.round(now() - t0);
    st.target = want; st.size = SZ.s;
    return { P, F: OF, mirror: cx, stats: st };
  }

  /* quality numbers for a quad mesh (tests and the toast) */
  function quality(P, F, mirror) {
    const n = P.length / 3, val = new Int32Array(n), E = new Map();
    F.forEach(q => { for (let k = 0; k < 4; k++) { const e = ekey(q[k], q[(k + 1) % 4]); E.set(e, (E.get(e) || 0) + 1); } });
    const bnd = new Uint8Array(n);
    E.forEach((c, e) => { const a = Math.floor(e / EK), b = e - a * EK; val[a]++; val[b]++; if (c === 1) { bnd[a] = 1; bnd[b] = 1; } });
    let inner = 0, reg = 0, open = 0, seamOpen = 0, nonMan = 0;
    E.forEach((c, e) => {
      if (c > 2) nonMan++;
      if (c !== 1) return;
      const a = Math.floor(e / EK), b = e - a * EK;
      if (mirror !== null && mirror !== undefined && P[3 * a] === mirror && P[3 * b] === mirror) seamOpen++; else open++;
    });
    for (let v = 0; v < n; v++) if (!bnd[v]) { inner++; if (val[v] === 4) reg++; }
    let dev = 0, cnt = 0, bad = 0;
    F.forEach(q => {
      for (let k = 0; k < 4; k++) {
        const p = q[k], a = q[(k + 3) % 4], b = q[(k + 1) % 4];
        const ux = P[3 * b] - P[3 * p], uy = P[3 * b + 1] - P[3 * p + 1], uz = P[3 * b + 2] - P[3 * p + 2], vx = P[3 * a] - P[3 * p], vy = P[3 * a + 1] - P[3 * p + 1], vz = P[3 * a + 2] - P[3 * p + 2];
        const c = (ux * vx + uy * vy + uz * vz) / (Math.hypot(ux, uy, uz) * Math.hypot(vx, vy, vz) || 1), ang = Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI;
        dev += Math.abs(ang - 90); cnt++; if (ang < 30 || ang > 150) bad++;
      }
    });
    return { verts: n, quads: F.length, regular: inner ? reg / inner : 0, angleDev: cnt ? dev / cnt : 0, badCorners: bad, open, seamOpen, nonManifold: nonMan };
  }

  const api = { build, quality, version: 1 };
  root.PJAutoRetopo = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
