/* PJ Studio box-modeling presets: Tunde, Ada and Bola built the way a modeler does it.
   One seed cube, then only the operations a poly modeler uses: cast to a sphere, taper,
   extrude a patch of faces, round a ring, inset, subdivide. Every face stays a quad, the body
   is one closed mesh, and the keyframes of the build are real meshes you can open
   (STEP = "lineup" lays all 15 out side by side, STEP = 5 builds only step 5).
   The kit below is plain code that runs in the script worker; read it, change it, run it. */
(function () {
  "use strict";

  function boxKit() {
    /* ---------- tiny vector helpers (arrays of 3) ---------- */
    function vsub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
    function vadd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
    function vmul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
    function vdot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    function vcross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
    function vlen(a) { return Math.hypot(a[0], a[1], a[2]); }
    function vunit(a) { const l = vlen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
    function vlerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
    function clampv(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function smooth01(t) { t = clampv(t, 0, 1); return t * t * (3 - 2 * t); }

    /* ---------- the mesh: v = [[x,y,z]], f = [[a,b,c,d]] (quads, counter-clockwise outside), tag = grid cell of a cube face ---------- */
    function newMesh() { return { v: [], f: [], tag: [] }; }

    /* A cube cut into nx x ny x nz cells per side. Tags remember which cell each face is:
       ["y", -1, i, k] is the bottom face in column i, row k. */
    function cubeMesh(nx, ny, nz, sx, sy, sz) {
      const m = newMesh(), key = new Map();
      const vid = (i, j, k) => {
        const s = i + "," + j + "," + k;
        if (!key.has(s)) { key.set(s, m.v.length); m.v.push([(i / nx - .5) * sx, (j / ny - .5) * sy, (k / nz - .5) * sz]); }
        return key.get(s);
      };
      const add = (a, b, c, d, out, tag) => {
        const n = vcross(vsub(m.v[b], m.v[a]), vsub(m.v[c], m.v[a]));
        m.f.push(vdot(n, out) < 0 ? [a, d, c, b] : [a, b, c, d]); m.tag.push(tag);
      };
      for (const i of [0, nx]) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++)
        add(vid(i, j, k), vid(i, j + 1, k), vid(i, j + 1, k + 1), vid(i, j, k + 1), [i ? 1 : -1, 0, 0], ["x", i ? 1 : -1, j, k]);
      for (const j of [0, ny]) for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++)
        add(vid(i, j, k), vid(i + 1, j, k), vid(i + 1, j, k + 1), vid(i, j, k + 1), [0, j ? 1 : -1, 0], ["y", j ? 1 : -1, i, k]);
      for (const k of [0, nz]) for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++)
        add(vid(i, j, k), vid(i + 1, j, k), vid(i + 1, j + 1, k), vid(i, j + 1, k), [0, 0, k ? 1 : -1], ["z", k ? 1 : -1, i, j]);
      return m;
    }
    function faceCenter(m, fi) { const f = m.f[fi]; let x = 0, y = 0, z = 0; f.forEach(i => { x += m.v[i][0]; y += m.v[i][1]; z += m.v[i][2]; }); return [x / f.length, y / f.length, z / f.length]; }
    function faceNormal(m, fi) {
      const f = m.f[fi]; let x = 0, y = 0, z = 0;
      for (let i = 0; i < f.length; i++) {
        const a = m.v[f[i]], b = m.v[f[(i + 1) % f.length]];
        x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]);
      }
      return vunit([x, y, z]);
    }
    /* Faces of a cube side by cell range: pick(m, "z", 1, [lo,hi] of the first cell index, [lo,hi] of the second). */
    function pick(m, axis, sign, a0, a1, b0, b1) {
      const out = [];
      m.tag.forEach((t, i) => { if (t && t[0] === axis && t[1] === sign && t[2] >= a0 && t[2] <= a1 && t[3] >= b0 && t[3] <= b1) out.push(i); });
      return out;
    }
    function selectFaces(m, pred) { const o = []; for (let i = 0; i < m.f.length; i++) if (pred(faceCenter(m, i), faceNormal(m, i), i)) o.push(i); return o; }
    function regionVerts(m, fids) { const s = new Set(); fids.forEach(fi => m.f[fi].forEach(v => s.add(v))); return [...s]; }
    function avgOf(m, ids) { const c = [0, 0, 0]; ids.forEach(i => { c[0] += m.v[i][0]; c[1] += m.v[i][1]; c[2] += m.v[i][2]; }); return vmul(c, 1 / (ids.length || 1)); }
    function vertexNormals(m) {
      const n = m.v.map(() => [0, 0, 0]);
      m.f.forEach((f, fi) => { const fn = faceNormal(m, fi); f.forEach(i => { n[i][0] += fn[0]; n[i][1] += fn[1]; n[i][2] += fn[2]; }); });
      return n.map(vunit);
    }

    /* ---------- shaping tools ---------- */
    /* Pull points toward an ellipsoid: t = 0 leaves them, t = 1 puts them on it. */
    function castTo(m, ids, c, r, t) {
      ids.forEach(i => {
        const p = m.v[i], d = [(p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]], l = vlen(d) || 1;
        const q = [c[0] + d[0] / l * r[0], c[1] + d[1] / l * r[1], c[2] + d[2] / l * r[2]];
        m.v[i] = vlerp(p, q, t);
      });
    }
    function mapVerts(m, ids, fn) { ids.forEach(i => { const q = fn(m.v[i].slice(), i); if (q) m.v[i] = q; }); }
    function relax(m, ids, fixed, iters) {
      const set = new Set(ids), nb = new Map();
      ids.forEach(i => nb.set(i, new Set()));
      m.f.forEach(f => { for (let k = 0; k < 4; k++) { const a = f[k], b = f[(k + 1) % 4]; if (set.has(a)) nb.get(a).add(b); if (set.has(b)) nb.get(b).add(a); } });
      for (let it = 0; it < iters; it++) {
        const nxt = new Map();
        ids.forEach(i => { if (fixed.has(i)) return; const ns = [...nb.get(i)]; if (ns.length) nxt.set(i, avgOf(m, ns)); });
        nxt.forEach((p, i) => { m.v[i] = p; });
      }
    }
    /* Rodrigues turn of points about a pivot. */
    function turnPoints(m, ids, pivot, axis, ang) {
      const k = vunit(axis), c = Math.cos(ang), s = Math.sin(ang);
      ids.forEach(i => { const v = vsub(m.v[i], pivot); const r = vadd(vadd(vmul(v, c), vmul(vcross(k, v), s)), vmul(k, vdot(k, v) * (1 - c))); m.v[i] = vadd(pivot, r); });
    }
    function alignDir(m, ids, pivot, from, to) {
      const a = vunit(from), b = vunit(to), ax = vcross(a, b), l = vlen(ax);
      if (l < 1e-6) return;
      turnPoints(m, ids, pivot, ax, Math.atan2(l, vdot(a, b)));
    }

    /* ---------- boundary loop of a set of faces, in order ---------- */
    function boundaryLoop(m, fids) {
      const cnt = new Map(), dir = new Map();
      fids.forEach(fi => { const f = m.f[fi]; for (let k = 0; k < 4; k++) { const a = f[k], b = f[(k + 1) % 4]; const key = a < b ? a + "_" + b : b + "_" + a; cnt.set(key, (cnt.get(key) || 0) + 1); dir.set(key, [a, b]); } });
      const next = new Map();
      cnt.forEach((n, key) => { if (n === 1) { const [a, b] = dir.get(key); next.set(a, b); } });
      const first = next.keys().next().value, loop = [first];
      let cur = next.get(first), guard = 0;
      while (cur !== first && guard++ < 100000) { loop.push(cur); cur = next.get(cur); }
      return loop;
    }
    function ringBasis(n) {
      const nn = vunit(n);
      let u = Math.abs(nn[2]) > .9 ? [0, 1, 0] : [0, 0, 1];
      u = vunit(vsub(u, vmul(nn, vdot(u, nn))));
      return { n: nn, u, v: vcross(nn, u) };
    }
    function loopNormal(m, loop) {
      let x = 0, y = 0, z = 0;
      for (let i = 0; i < loop.length; i++) { const a = m.v[loop[i]], b = m.v[loop[(i + 1) % loop.length]]; x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]); }
      return [x, y, z];
    }

    /* Make a ring round: the loop goes onto a superellipse with half sizes r = [bigger, smaller]
       (the bigger one goes to the direction the ring is already longer in), spread evenly by
       arc length, so a rectangle of verts becomes a clean round loop with the same vertex count. */
    function roundLoop(m, loop, r, pow, shift, majorU) {
      const c = avgOf(m, loop), B = ringBasis(loopNormal(m, loop)), n = loop.length;
      const q = loop.map(i => { const d = vsub(m.v[i], c); return [vdot(d, B.u), vdot(d, B.v)]; });
      let eu = 0, ev = 0; q.forEach(p => { eu = Math.max(eu, Math.abs(p[0])); ev = Math.max(ev, Math.abs(p[1])); });
      const ru = (majorU || eu >= ev) ? r[0] : r[1], rv = (majorU || eu >= ev) ? r[1] : r[0];   /* majorU: the bigger radius goes on u (world z for a limb ring) whatever the ring was */
      let wind = 0; for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; wind += a[0] * b[1] - a[1] * b[0]; }
      const sg = wind >= 0 ? 1 : -1;
      let st = 0, best = 9;
      /* two vertices equally near the start direction (a ring symmetric about its own axis): take the one nearer the
         body midline, which an X mirror does not change, so the left and right limbs start from mirror images */
      q.forEach((p, i) => { const a = Math.abs(Math.atan2(p[1], p[0]));
        if (a < best - 1e-6 || (a < best + 1e-6 && Math.abs(m.v[loop[i]][0]) < Math.abs(m.v[loop[st]][0]) - 1e-6)) { best = Math.min(a, best); st = i; } });
      const seg = []; let tot = 0;
      for (let i = 0; i < n; i++) { const a = q[(st + i) % n], b = q[(st + i + 1) % n]; seg.push(tot); tot += Math.hypot(b[0] - a[0], b[1] - a[1]); }
      const e = 2 / (pow || 2), ctr = shift ? vadd(c, shift) : c;
      for (let i = 0; i < n; i++) {
        const th = sg * 2 * Math.PI * seg[i] / tot, cs = Math.cos(th), sn = Math.sin(th);
        const x = Math.sign(cs) * Math.pow(Math.abs(cs), e) * ru, y = Math.sign(sn) * Math.pow(Math.abs(sn), e) * rv;
        m.v[loop[(st + i) % n]] = vadd(ctr, vadd(vmul(B.u, x), vmul(B.v, y)));
      }
      return st;
    }

    /* Set a four-vertex ring to a square of the given side, centred on c, square to the axis, keeping its vertex
       order and turning it as little as possible (the four corners go to 90 degree steps nearest where they were). */
    function squareRing(m, loop, c, axis, side) {
      const B = ringBasis(axis), n = loop.length, ang = loop.map(i => { const d = vsub(m.v[i], c); return Math.atan2(vdot(d, B.v), vdot(d, B.u)); });
      let wind = 0; for (let k = 0; k < n; k++) { let dd = ang[(k + 1) % n] - ang[k]; while (dd > Math.PI) dd -= 2 * Math.PI; while (dd < -Math.PI) dd += 2 * Math.PI; wind += dd; }
      const sg = wind >= 0 ? 1 : -1;
      let sx = 0, sy = 0; ang.forEach((a, k) => { const t = 4 * (a - sg * k * Math.PI / 2); sx += Math.cos(t); sy += Math.sin(t); });
      const a0 = Math.atan2(sy, sx) / 4, r = side / Math.SQRT2;
      loop.forEach((i, k) => { const t = a0 + sg * k * Math.PI / 2; m.v[i] = vadd(c, vadd(vmul(B.u, Math.cos(t) * r), vmul(B.v, Math.sin(t) * r))); });
    }

    /* Extrude a patch of faces. The patch lifts off, the gap fills with a ring of new quads.
       to: where the new end's centre goes. dir: direction the end faces. r: [bigger, smaller]
       half sizes, which rounds the new ring. sc: scale about the centre (when r is not used).
       Returns the patch's faces, the ordered ring (loop) and the new side faces in ring order. */
    function ext(m, fids, to, o) {
      o = o || {};
      const cnt = new Map();
      fids.forEach(fi => { const f = m.f[fi]; for (let k = 0; k < 4; k++) { const a = f[k], b = f[(k + 1) % 4]; const key = a < b ? a + "_" + b : b + "_" + a; if (!cnt.has(key)) cnt.set(key, { n: 0, a, b }); cnt.get(key).n++; } });
      const rim = new Set();
      cnt.forEach(e => { if (e.n === 1) { rim.add(e.a); rim.add(e.b); } });
      const dup = new Map();
      rim.forEach(v => { dup.set(v, m.v.length); m.v.push(m.v[v].slice()); });
      fids.forEach(fi => { m.f[fi] = m.f[fi].map(v => dup.has(v) ? dup.get(v) : v); });
      let loop = boundaryLoop(m, fids);
      const rv = regionVerts(m, fids), c0 = avgOf(m, loop);
      const d = vsub(to, c0);
      rv.forEach(i => { m.v[i] = vadd(m.v[i], d); });
      if (o.dir) alignDir(m, rv, to, loopNormal(m, loop), o.dir);
      if (o.sc) rv.forEach(i => { m.v[i] = vadd(to, vmul(vsub(m.v[i], to), o.sc)); });
      /* the ring's side quads, old edge a -> b joined to the new edge */
      const inv = new Map(); dup.forEach((nv, ov) => inv.set(nv, ov));
      const sides = [];
      const start = o.r ? roundLoop(m, loop, o.r, o.pow, o.shift, o.majorU) : (function () {
        const c = avgOf(m, loop), B = ringBasis(loopNormal(m, loop)); let st = 0, best = 9;
        loop.forEach((vi, i) => { const dd = vsub(m.v[vi], c), a = Math.abs(Math.atan2(vdot(dd, B.v), vdot(dd, B.u))); if (a < best - 1e-9) { best = a; st = i; } });
        return st;
      })();
      loop = loop.slice(start).concat(loop.slice(0, start));
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i], b = loop[(i + 1) % loop.length];
        m.f.push([inv.get(a), inv.get(b), b, a]); m.tag.push(null); sides.push(m.f.length - 1);
      }
      if (o.r) {
        const inner = rv.filter(i => !loop.includes(i));
        if (inner.length) relax(m, rv, new Set(loop), 10);
      }
      return { faces: fids, loop, sides };
    }

    /* Open edge strip (hair): pull the boundary edges listed in loopEdges down and out. */
    function dropEdges(m, edges, delta, sc) {
      const dup = new Map(); const pts = [];
      edges.forEach(e => { e.forEach(v => { if (!dup.has(v)) { dup.set(v, m.v.length); m.v.push(m.v[v].slice()); pts.push(v); } }); });
      const cen = avgOf(m, [...dup.values()]);
      dup.forEach((nv, ov) => { const p = vadd(m.v[ov], delta); m.v[nv] = sc ? vadd(cen, [(p[0] - cen[0]) * sc[0], p[1] - cen[1], (p[2] - cen[2]) * sc[2]]) : p; });
      const made = [];
      edges.forEach(e => { m.f.push([e[1], e[0], dup.get(e[0]), dup.get(e[1])]); m.tag.push(null); made.push(m.f.length - 1); });
      const next = []; edges.forEach(e => next.push([dup.get(e[0]), dup.get(e[1])]));
      return { edges: next, faces: made };
    }
    function openEdges(m) {
      const cnt = new Map();
      m.f.forEach(f => { for (let k = 0; k < 4; k++) { const a = f[k], b = f[(k + 1) % 4]; const key = a < b ? a + "_" + b : b + "_" + a; if (!cnt.has(key)) cnt.set(key, { n: 0, a, b }); cnt.get(key).n++; } });
      const out = []; cnt.forEach(e => { if (e.n === 1) out.push([e.a, e.b]); }); return out;
    }
    /* A copy of some faces pushed out along the surface, as a separate open shell (hair). */
    function shellOf(m, fids, off) {
      const vn = vertexNormals(m), s = newMesh(), map = new Map();
      fids.forEach(fi => { m.f[fi].forEach(v => { if (!map.has(v)) { map.set(v, s.v.length); s.v.push(vadd(m.v[v], vmul(vn[v], typeof off === "function" ? off(m.v[v], vn[v]) : off))); } }); });
      const sf = fids.map(fi => m.f[fi].map(v => map.get(v)));
      s.f = sf; s.tag = sf.map(() => null);
      s.src = fids.slice(); s.map = map;
      return s;
    }
    function copyMesh(m) { return { v: m.v.map(p => p.slice()), f: m.f.map(q => q.slice()), tag: m.tag.slice() }; }

    /* Catmull-Clark: every quad becomes four, corners round off. Open edges stay open. */
    function subdivide(m) {
      const F = m.f, V = m.v, nV = V.length;
      const fp = F.map(f => avgOf(m, f));
      const E = new Map();
      F.forEach((f, fi) => { for (let k = 0; k < 4; k++) { const a = f[k], b = f[(k + 1) % 4], key = a < b ? a + "_" + b : b + "_" + a; if (!E.has(key)) E.set(key, { a, b, faces: [] }); E.get(key).faces.push(fi); } });
      const out = newMesh(), eid = new Map();
      const vf = V.map(() => []), ve = V.map(() => []);
      F.forEach((f, fi) => f.forEach(v => vf[v].push(fi)));
      E.forEach((e, key) => { ve[e.a].push(key); ve[e.b].push(key); });
      for (let i = 0; i < nV; i++) {
        const P = V[i], keys = ve[i], bnd = keys.filter(k => E.get(k).faces.length === 1);
        if (bnd.length >= 2) {
          if (bnd.length === 2) { const o1 = E.get(bnd[0]), o2 = E.get(bnd[1]), n1 = V[o1.a === i ? o1.b : o1.a], n2 = V[o2.a === i ? o2.b : o2.a]; out.v.push([(6 * P[0] + n1[0] + n2[0]) / 8, (6 * P[1] + n1[1] + n2[1]) / 8, (6 * P[2] + n1[2] + n2[2]) / 8]); }
          else out.v.push(P.slice());
        } else {
          const n = vf[i].length; let Q = [0, 0, 0], R = [0, 0, 0];
          vf[i].forEach(fi => { Q = vadd(Q, fp[fi]); }); Q = vmul(Q, 1 / n);
          keys.forEach(k => { const e = E.get(k); R = vadd(R, vmul(vadd(V[e.a], V[e.b]), .5)); }); R = vmul(R, 1 / keys.length);
          out.v.push(vmul(vadd(vadd(Q, vmul(R, 2)), vmul(P, n - 3)), 1 / n));
        }
      }
      E.forEach((e, key) => {
        const mid = vmul(vadd(V[e.a], V[e.b]), .5);
        eid.set(key, out.v.length);
        out.v.push(e.faces.length === 2 ? vmul(vadd(vadd(V[e.a], V[e.b]), vadd(fp[e.faces[0]], fp[e.faces[1]])), .25) : mid);
      });
      const fid = fp.map(p => { out.v.push(p); return out.v.length - 1; });
      const ek = (a, b) => eid.get(a < b ? a + "_" + b : b + "_" + a);
      F.forEach((f, fi) => {
        for (let k = 0; k < 4; k++) {
          const a = f[k], b = f[(k + 1) % 4], z = f[(k + 3) % 4];
          out.f.push([a, ek(a, b), fid[fi], ek(z, a)]); out.tag.push(null);
        }
      });
      return out;
    }

    /* Checks the build is what it claims: all quads, every edge shared by two faces, no stray verts. */
    function audit(m) {
      const cnt = new Map(), used = new Set(); let bad = 0, flip = 0;
      m.f.forEach(f => { if (f.length !== 4 || new Set(f).size !== 4) bad++; f.forEach(v => used.add(v)); for (let k = 0; k < 4; k++) { const a = f[k], b = f[(k + 1) % 4]; const key = a + ">" + b; cnt.set(key, (cnt.get(key) || 0) + 1); } });
      let open = 0, nonman = 0;
      cnt.forEach((n, key) => { const [a, b] = key.split(">"); const opp = cnt.get(b + ">" + a) || 0; if (n > 1) flip++; if (!opp) open++; });
      const E = new Map(); m.f.forEach(f => { for (let k = 0; k < 4; k++) { const a = f[k], b = f[(k + 1) % 4], key = a < b ? a + "_" + b : b + "_" + a; E.set(key, (E.get(key) || 0) + 1); } });
      E.forEach(n => { if (n > 2) nonman++; });
      const chi = used.size - E.size + m.f.length;
      return { quads: m.f.length, verts: used.size, edges: E.size, euler: chi, degenerate: bad, flippedEdges: flip, openEdges: open, nonManifold: nonman, unusedVerts: m.v.length - used.size };
    }

    /* ---------- checkpoints, mirror, in-betweens and the acceptance report ---------- */
    /* Bridge two rings with quads only. Both rings run the same way round and A is the old ring (the one the
       side quads already hang off). If B is bigger by 2e, e quads share one A vertex; if B is smaller by 2e,
       e quads share one B vertex. Either way the pole is five-valence and the band is the shortest one found.
       slots: face ids to reuse before pushing new faces. */
    function bridgeRings(m, A, B, slots) {
      const nA = A.length, nB = B.length, grow = nB >= nA, e = Math.abs(nB - nA) / 2;
      if (e !== Math.floor(e)) throw new Error("bridgeRings: ring counts differ by an odd number");
      const d = (a, b) => vlen(vsub(m.v[a], m.v[b]));
      const plan = (p, k) => {
        const at = new Set(); for (let x = 0; x < e; x++) at.add((p + Math.round(x * nA / (e || 1))) % nA);
        const out = []; let i = 0, j = k;
        if (grow) { for (i = 0; i < nA; i++) { if (at.has(i)) { out.push(["BB", i, j]); j += 2; } out.push(["AB", i, j]); j += 1; } }
        else { let t = 0; while (t < nA) { const ix = (p + t) % nA; if (at.has(ix) && t + 2 <= nA) { out.push(["AA", ix, j]); t += 2; } else { out.push(["AB", ix, j]); t += 1; j += 1; } } }   /* walks on from the first pole, so a pole may wrap past the ring's start */
        return out;
      };
      const cost = pl => { let c = 0; pl.forEach(q => { const i = q[1], j = q[2];
        c += (1e-5 * m.v[A[i % nA]][2] + 1e-7 * Math.abs(m.v[A[i % nA]][0]) + 1e-9 * m.v[A[i % nA]][1]) * (q[0] === "AB" ? 0 : 1);   /* equal-cost plans: prefer the pole toward +z, the same on both sides of the mirror */
        if (q[0] === "AB") c += d(A[i % nA], B[j % nB]) + d(A[(i + 1) % nA], B[(j + 1) % nB]);
        else if (q[0] === "BB") c += d(A[i], B[j % nB]) + d(A[i], B[(j + 1) % nB]) + d(A[i], B[(j + 2) % nB]);
        else c += d(A[i], B[j % nB]) + d(A[(i + 2) % nA], B[j % nB]) + d(A[(i + 1) % nA], B[j % nB]) * .5; }); return c; };
      let best = null, bc = 1e9;
      for (let k = 0; k < nB; k++) for (let p = 0; p < nA; p++) {
        const pl = plan(p, k);
        if (!grow && pl.reduce((n, q) => n + (q[0] === "AA" ? 2 : 1), 0) !== nA) continue;
        const c = cost(pl); if (c < bc) { bc = c; best = pl; }
      }
      const made = [];
      const put = f => { if (slots && slots.length) { const id = slots.shift(); m.f[id] = f; made.push(id); } else { m.f.push(f); m.tag.push(null); made.push(m.f.length - 1); } };
      best.forEach(q => {
        const i = q[1], j = q[2];
        if (q[0] === "AB") put([A[i % nA], A[(i + 1) % nA], B[(j + 1) % nB], B[j % nB]]);
        else if (q[0] === "BB") put([A[i], B[(j + 2) % nB], B[(j + 1) % nB], B[j % nB]]);
        else put([A[i], A[(i + 1) % nA], A[(i + 2) % nA], B[j % nB]]);
      });
      return made;
    }

    /* Rebuild a cap as a w x h grid of faces with its own boundary ring: the old cap faces are reused, a quad-only
       band joins the old ring to the new one. Used to step a socket between 8, 12 and back (never a triangle).
       Returns the new cap faces and the new ring. */
    function recap(m, patch, dirOut, w, h, scale, push, axis) {
      const A = boundaryLoop(m, patch), n = vunit(dirOut); let c = avgOf(m, A);
      let u = [0, 0, 0], big = 0, bi = -1;
      /* the longest reach sets the grid's long axis; a square ring ties on every corner, so ties go to the vertex
         highest in z then y (both unchanged by an X mirror), which makes the two mirrored limbs pick mirror images */
      A.forEach(i => { const d = vsub(m.v[i], c), pr = vsub(d, vmul(n, vdot(d, n))), L = vlen(pr);
        const better = L > big + 1e-6 || (L > big - 1e-6 && bi >= 0 && (m.v[i][2] > m.v[bi][2] + 1e-6 || (Math.abs(m.v[i][2] - m.v[bi][2]) <= 1e-6 && m.v[i][1] > m.v[bi][1] + 1e-6)));
        if (better) { big = Math.max(big, L); u = pr; bi = i; } });
      if (axis) u = vsub(axis, vmul(n, vdot(axis, n)));   /* a ring symmetric about its own axis: the caller names the long axis */
      u = vunit(u); const v = vcross(n, u);
      /* centre the grid on the ring's own extent, not on the average of its vertices (a ring with more vertices on one side drags the average) */
      { let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; A.forEach(i => { const d = vsub(m.v[i], c), a = vdot(d, u), b = vdot(d, v); u0 = Math.min(u0, a); u1 = Math.max(u1, a); v0 = Math.min(v0, b); v1 = Math.max(v1, b); });
        c = vadd(c, vadd(vmul(u, (u0 + u1) / 2), vmul(v, (v0 + v1) / 2))); }
      let eu = 0, ev = 0, wind = 0;
      A.forEach((i, k) => { const a = vsub(m.v[i], c), b = vsub(m.v[A[(k + 1) % A.length]], c); eu = Math.max(eu, Math.abs(vdot(a, u))); ev = Math.max(ev, Math.abs(vdot(a, v))); wind += vdot(a, u) * vdot(b, v) - vdot(a, v) * vdot(b, u); });
      const interior = regionVerts(m, patch).filter(i => !A.includes(i));
      const grid = [];
      for (let j = 0; j <= h; j++) { grid.push([]); for (let i = 0; i <= w; i++) {
        const interiorNode = i > 0 && i < w && j > 0 && j < h;
        const pos = vadd(vadd(vadd(c, vmul(n, push)), vmul(u, (i / w - .5) * 2 * eu * scale)), vmul(v, (j / h - .5) * 2 * ev * scale));
        let id;
        if (interiorNode && interior.length) { id = interior.shift(); m.v[id] = pos; } else { id = m.v.length; m.v.push(pos); }
        grid[j].push(id);
      } }
      /* old interior vertices that the new grid has no node for stay behind unused; output drops them (compacted) */
      const ring = [];
      for (let i = 0; i <= w; i++) ring.push(grid[0][i]);
      for (let j = 1; j <= h; j++) ring.push(grid[j][w]);
      for (let i = w - 1; i >= 0; i--) ring.push(grid[h][i]);
      for (let j = h - 1; j >= 1; j--) ring.push(grid[j][0]);
      const B = wind >= 0 ? ring : ring.slice().reverse();
      const slots = patch.slice(), capIds = [];
      for (let cj = 0; cj < h; cj++) for (let ci = 0; ci < w; ci++) {
        const q = [grid[cj][ci], grid[cj][ci + 1], grid[cj + 1][ci + 1], grid[cj + 1][ci]], f = wind >= 0 ? q : q.slice().reverse();
        let id; if (slots.length) { id = slots.shift(); m.f[id] = f; } else { m.f.push(f); m.tag.push(null); id = m.f.length - 1; }
        capIds.push(id);
      }
      bridgeRings(m, A, B, slots);
      if (slots.length) throw new Error("recap: " + slots.length + " cap faces left over");
      return { cap: capIds, ring: B };
    }

    /* Mirror clip: pair every vertex with its X mirror image (mutual nearest, 12 mm at most),
       put both on the average, and put the seam on x = 0. Returns what it could not pair. */
    function symmetrize(m) {
      const n = m.v.length, nn = new Array(n), tol = .012, used = new Set(); m.f.forEach(f => f.forEach(i => used.add(i)));
      for (let i = 0; i < n; i++) {
        if (!used.has(i)) { nn[i] = i; continue; }   /* a vertex no face uses is left alone */
        const a = m.v[i]; let best = 1e9, bj = -1;
        for (let j = 0; j < n; j++) {
          if (!used.has(j)) continue; const b = m.v[j], d = Math.hypot(-a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (d < best) { best = d; bj = j; } }
        nn[i] = best <= tol ? bj : -1;
      }
      let pairs = 0, seam = 0, unpaired = 0; const done = new Set();
      /* second pass: vertices whose nearest mirror was taken by a neighbour pair with the nearest one left over */
      for (let i = 0; i < n; i++) {
        const j = nn[i];
        if (j >= 0 && nn[j] !== i || j < 0 && Math.abs(m.v[i][0]) >= .02) {
          let best = 1e9, bj = -1;
          for (let k = 0; k < n; k++) { if (k === i || nn[k] < 0 || nn[nn[k]] === k) continue; const d = Math.hypot(-m.v[i][0] - m.v[k][0], m.v[i][1] - m.v[k][1], m.v[i][2] - m.v[k][2]); if (d < best) { best = d; bj = k; } }
          if (bj >= 0 && best <= tol * 2) nn[i] = bj;
        }
      }
      for (let i = 0; i < n; i++) {
        if (done.has(i)) continue;
        const j = nn[i];
        if (j < 0 && Math.abs(m.v[i][0]) < .02) { m.v[i][0] = 0; seam++; done.add(i); continue; }   /* a seam vertex a few mm off the plane */
        if (j < 0 || nn[j] !== i) { unpaired++; continue; }
        if (j === i) { m.v[i][0] = 0; seam++; done.add(i); continue; }
        const a = m.v[i], b = m.v[j], x = (a[0] - b[0]) / 2, y = (a[1] + b[1]) / 2, z = (a[2] + b[2]) / 2;
        m.v[i] = [x, y, z]; m.v[j] = [-x, y, z]; done.add(i); done.add(j); pairs++;
      }
      /* last pass: two leftovers on opposite sides that are within 4 cm of each other's mirror image (ring phase) */
      const left = []; for (let i = 0; i < n; i++) if (!done.has(i)) left.push(i);
      left.forEach(i => {
        if (done.has(i)) return;
        let best = .04, bj = -1;
        left.forEach(j => { if (j === i || done.has(j)) return; const d = Math.hypot(-m.v[i][0] - m.v[j][0], m.v[i][1] - m.v[j][1], m.v[i][2] - m.v[j][2]); if (d < best) { best = d; bj = j; } });
        if (bj >= 0) { const a = m.v[i], b = m.v[bj], x = (a[0] - b[0]) / 2, y = (a[1] + b[1]) / 2, z = (a[2] + b[2]) / 2; m.v[i] = [x, y, z]; m.v[bj] = [-x, y, z]; done.add(i); done.add(bj); pairs++; unpaired -= 2; }
      });
      return { pairs: pairs, seam: seam, unpaired: unpaired };
    }

    /* A state between two checkpoints. Vertices keep their index from one checkpoint to the next
       (every operation appends, nothing is renumbered), so the blend is exact for old vertices and
       new vertices grow out of the nearest old one. */
    function inbetween(a, b, t) {
      const n0 = a.v.length, v = [];
      for (let i = 0; i < b.v.length; i++) {
        let from;
        if (i < n0) from = a.v[i];
        else { let best = 1e9, bj = 0; for (let j = 0; j < n0; j++) { const d = vlen(vsub(b.v[j], b.v[i])); if (d < best) { best = d; bj = j; } } from = b.v[bj]; }
        v.push(vlerp(from, b.v[i], t));
      }
      return { v: v, f: b.f };
    }

    /* the same mesh without vertices no face uses (a reduction leaves a few behind) */
    function compacted(m) {
      const map = new Map(), v = [];
      m.f.forEach(f => f.forEach(i => { if (!map.has(i)) { map.set(i, v.length); v.push(m.v[i]); } }));
      return { v: v, f: m.f.map(f => f.map(i => map.get(i))), tag: m.f.map(() => null) };
    }
    function valenceOf(m) { const adj = m.v.map(() => new Set()); m.f.forEach(f => f.forEach((a, k) => { const c = f[(k + 1) % 4]; adj[a].add(c); adj[c].add(a); })); return adj.map(s => s.size); }
    function signedVolume(m) {
      let vol = 0;
      m.f.forEach(f => { const a = m.v[f[0]]; for (let k = 1; k < 3; k++) { const b = m.v[f[k]], c = m.v[f[k + 1]]; vol += vdot(a, vcross(b, c)) / 6; } });
      return vol;
    }
    /* widest x extent per height band: a subdivided body that pinches loses width in a band */
    function widthBands(m, y0, y1, n) {
      const w = new Array(n).fill(0);
      m.v.forEach(p => { const k = Math.floor((p[1] - y0) / (y1 - y0) * n); if (k >= 0 && k < n) w[k] = Math.max(w[k], Math.abs(p[0])); });
      return w;
    }

    /* The acceptance report. Each row is measured on the finished cage; none is decided by eye. */
    function validateCage(m, smoothed, info) {
      const rows = [], row = (name, want, got, ok, note) => rows.push({ name: name, want: want, got: got, ok: ok, note: note || "" });
      const A = audit(m), val = valenceOf(m), vol = signedVolume(m);
      row("Base topology", "100% quads", (A.degenerate ? A.degenerate + " bad" : "all quads"), A.degenerate === 0);
      row("Watertight", "0 open, 0 non-manifold", A.openEdges + " open, " + A.nonManifold + " non-manifold, Euler " + A.euler, A.openEdges === 0 && A.nonManifold === 0 && A.euler === 2);
      row("Normals", "consistent, outward", (A.flippedEdges ? A.flippedEdges + " flipped" : "consistent") + ", volume " + vol.toFixed(3), A.flippedEdges === 0 && vol > 0);
      row("X mirror", "every vertex paired, seam on x=0", info.sym.pairs * 2 + info.sym.seam + " paired, " + info.sym.unpaired + " unpaired", info.sym.unpaired === 0);
      const S = info.sockets, spec = { neck: 12, arm: 12, wrist: 8, thigh: 12, ankle: 8 };
      Object.keys(spec).forEach(k => row("Socket: " + k, spec[k] + " verts", S[k] + " verts", S[k] === spec[k], S[k] === spec[k] ? "" : "documented deviation: ring comes from the patch size"));
      row("Hinge loops", "3 at elbow and knee", "elbow " + info.hinge.elbow + ", knee " + info.hinge.knee, info.hinge.elbow === 3 && info.hinge.knee === 3);
      const lid = [...new Set(info.lidVerts)], capv = [...new Set(info.capVerts)];
      const pf = lid.filter(i => val[i] !== 4).length, pc = capv.filter(i => val[i] !== 4).length;
      row("Poles on the eyelid and lip loops", "0", pf + " of " + lid.length + " loop vertices", pf === 0);
      const orb = [...new Set(info.orbitVerts)], po = orb.filter(i => val[i] !== 4).length;
      row("Poles on the orbital and lip patch outline", "reported", po + " of " + orb.length + " (the four corners of each patch)", true, "a rectangular patch always leaves five-valence corners on its outline, outside the lids");
      row("Poles on the cap boundary", "reported", pc + " of " + capv.length + " (the cap corners: eye corners and mouth corners)", true, "inherent to a closed cap; an open lid with a separate eyeball removes them");
      let worst = 1, at = 0; const b0 = widthBands(m, info.y0, info.y1, 40), b1 = widthBands(smoothed, info.y0, info.y1, 40);
      b0.forEach((w, k) => { if (w > .02) { const r = b1[k] / w; if (r < worst) { worst = r; at = k; } } });
      row("Subdivision pinch", "width kept above 75% in every band", Math.round(worst * 100) + "% worst, at height " + (info.y0 + (at + .5) / 40 * (info.y1 - info.y0)).toFixed(2) + " m", worst >= .75);
      row("Hair or headwear", "separate meshes", info.hairParts + " separate", info.hairParts > 0);
      return rows;
    }
    function reportRows(who, rows) {
      const pass = rows.filter(r => r.ok).length;
      console.log(who + " acceptance: " + pass + " of " + rows.length + " pass");
      rows.forEach(r => console.log("  " + (r.ok ? "PASS " : "FAIL ") + r.name + ": " + r.got + " (spec " + r.want + ")" + (r.note ? " - " + r.note : "")));
    }

    /* ---------- phase contract (the locked ring counts) and the ledger ---------- */
    function ringContract() { return {
      seamTolerance: 1e-4,
      ringTargets: { neckCollar: 12, shoulderSocket: 12, armShaft: 8, elbowHingeRings: 3, wristCuff: 8, palmRim: 12, digitTube: 4, digitCreaseRings: 3, thighSocket: 12, legShaft: 8, kneeHingeRings: 3, ankleCuff: 8, headCollarSeam: 12, orbitalLoop: 8, mouthLoop: 8 },
      phases: {
        A_TORSO_SOCKETS: ["neckCollar", "shoulderSocket", "thighSocket"],
        B_LIMBS_TO_CUFFS: ["armShaft", "elbowHingeRings", "wristCuff", "legShaft", "kneeHingeRings", "ankleCuff"],
        C_EXTREMITIES: ["palmRim", "digitTube", "digitCreaseRings"],
        D_HEAD_AND_FACE: ["headCollarSeam", "orbitalLoop", "mouthLoop"],
        E_SUBSURF_LEVEL_1: []
      }
    }; }
    /* how far a vertex's mirror image is from the nearest vertex: 0 means the half-mesh really is mirrored */
    function mirrorDelta(mesh) {
      let worst = 0; const used = new Set(); mesh.f.forEach(f => f.forEach(i => used.add(i)));
      mesh.v.forEach((a, ai) => { if (!used.has(ai)) return; let best = 1e9; for (let j = 0; j < mesh.v.length; j++) { if (!used.has(j)) continue; const b = mesh.v[j], d = Math.hypot(-a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (d < best) best = d; if (best < 1e-9) break; } if (best > worst) worst = best; });
      return worst;
    }
    function assertPhase(id, mesh, measured, prev) {
      const RC = ringContract(), fails = [], A = audit(mesh), md = mirrorDelta(mesh);
      if (A.degenerate) fails.push("nonQuads=" + A.degenerate);
      if (A.flippedEdges) fails.push("flippedEdges=" + A.flippedEdges);
      if (md > RC.seamTolerance) fails.push("mirrorDelta=" + md.toFixed(5) + " > " + RC.seamTolerance);
      RC.phases[id].forEach(k => { const want = RC.ringTargets[k], got = measured[k]; if (got !== want) fails.push("ring." + k + "=" + (got === undefined ? "missing" : got) + " (expected " + want + ")"); });
      if (prev && A.verts < prev.verts) fails.push("vertexDrop=" + (A.verts - prev.verts) + " with no reset tag");
      return { phase: id, pass: fails.length === 0, verts: A.verts, faces: mesh.f.length, openEdges: A.openEdges, maxMirrorDelta: md, fails: fails };
    }

    /* ---------- costume and prop tools: separate quad meshes built on the finished body ----------
       A garment is modelled the way a modeller does it on a finished cage: a shell lifted off the body's own faces,
       or rings lofted round it, or a tube swept along a path. None of these touch the body mesh. */
    /* the points the faces use (ext leaves no stale vertex in a face, but a replaced cap can leave one unused) */
    function usedPoints(m) { const u = new Set(); m.f.forEach(f => f.forEach(i => u.add(i))); return [...u].map(i => m.v[i]); }
    /* points spread over every face (corners, edge middles, centre for k = 2): a cage's vertices are too far apart to
       measure the surface a garment has to clear, the flat faces between them bulge past any line drawn vertex to vertex */
    function surfacePoints(m, k) {
      k = k || 2; const out = [];
      m.f.forEach(f => { const a = m.v[f[0]], b = m.v[f[1]], c = m.v[f[2]], d = m.v[f[3]];
        for (let i = 0; i <= k; i++) for (let j = 0; j <= k; j++) out.push(vlerp(vlerp(a, b, i / k), vlerp(d, c, i / k), j / k)); });
      return out;
    }
    /* Join rings of points (all the same length) into quads; closedPath joins the last ring to the first.
       Faces turn outward: away from each ring's own centre. */
    function loftRings(rings, closedPath) {
      const s = newMesh(), n = rings[0].length, base = [];
      rings.forEach(r => { base.push(s.v.length); r.forEach(p => s.v.push(p.slice())); });
      const nr = rings.length, segs = closedPath ? nr : nr - 1;
      for (let i = 0; i < segs; i++) { const a = base[i], b = base[(i + 1) % nr];
        for (let k = 0; k < n; k++) { const k2 = (k + 1) % n; s.f.push([a + k, a + k2, b + k2, b + k]); s.tag.push(null); } }
      const cen = rings.map(r => avgOf({ v: r }, r.map((_, i) => i)));
      let score = 0; s.f.forEach((f, fi) => { score += vdot(faceNormal(s, fi), vsub(faceCenter(s, fi), cen[Math.floor(fi / n)])); });
      if (score < 0) s.f = s.f.map(f => [f[0], f[3], f[2], f[1]]);
      return s;
    }
    /* A tube along a path, nv points round each path point. r: a number, [across, out] for a flat band, or a function of the
       point index. up: keeps the section's first axis toward it (a closed ring in a plane: pass the plane's normal, no twist). */
    function sweepTube(path, r, nv, closed, up) {
      const N = path.length, rings = []; let prevU = null;
      for (let i = 0; i < N; i++) {
        const a = path[closed ? (i - 1 + N) % N : Math.max(0, i - 1)], b = path[closed ? (i + 1) % N : Math.min(N - 1, i + 1)];
        const t = vunit(vsub(b, a)), ref = up || prevU || ringBasis(t).u;
        let u = vsub(ref, vmul(t, vdot(ref, t))); if (vlen(u) < 1e-6) u = ringBasis(t).u; u = vunit(u); prevU = u;
        const w = vcross(t, u), rr = typeof r === "function" ? r(i) : r, ru = Array.isArray(rr) ? rr[0] : rr, rw = Array.isArray(rr) ? rr[1] : rr, ring = [];
        for (let k = 0; k < nv; k++) { const th = 2 * Math.PI * (k + .5) / nv; ring.push(vadd(path[i], vadd(vmul(u, Math.cos(th) * ru), vmul(w, Math.sin(th) * rw)))); }
        rings.push(ring);
      }
      return loftRings(rings, closed);
    }
    /* points on a circle: centre, the plane's normal, radius (or [r1, r2] for an ellipse), count */
    function circlePath(c, nrm, R, n) {
      const B = ringBasis(nrm), r1 = Array.isArray(R) ? R[0] : R, r2 = Array.isArray(R) ? R[1] : R, out = [];
      for (let k = 0; k < n; k++) { const th = 2 * Math.PI * k / n; out.push(vadd(c, vadd(vmul(B.u, Math.cos(th) * r1), vmul(B.v, Math.sin(th) * r2)))); }
      return out;
    }
    /* Several meshes as one (a pair of earrings, four bangles): they stay separate shells. */
    function mergeMeshes(list) {
      const s = newMesh(); list.forEach(p => { const o = s.v.length; p.v.forEach(q => s.v.push(q.slice())); p.f.forEach(f => { s.f.push(f.map(i => i + o)); s.tag.push(null); }); });
      return s;
    }
    /* Faces reached from a seed without crossing the edges of the given loops (each loop is a closed ring of vertex ids). */
    function floodFaces(m, seed, loops) {
      const key = (a, b) => a < b ? a + "_" + b : b + "_" + a, wall = new Set(), byEdge = new Map();
      loops.forEach(L => { for (let i = 0; i < L.length; i++) wall.add(key(L[i], L[(i + 1) % L.length])); });
      m.f.forEach((f, fi) => { for (let k = 0; k < 4; k++) { const e = key(f[k], f[(k + 1) % 4]); if (!byEdge.has(e)) byEdge.set(e, []); byEdge.get(e).push(fi); } });
      const seen = new Set([seed]), todo = [seed];
      while (todo.length) { const fi = todo.pop(), f = m.f[fi];
        for (let k = 0; k < 4; k++) { const e = key(f[k], f[(k + 1) % 4]); if (wall.has(e)) continue; (byEdge.get(e) || []).forEach(g => { if (!seen.has(g)) { seen.add(g); todo.push(g); } }); } }
      return [...seen];
    }
    /* Open edges of a shell whose two ends both came from the listed body vertices (a hem, a cuff). */
    function edgesFrom(shell, bodyIds) { const want = new Set(bodyIds.map(i => shell.map.get(i)).filter(i => i !== undefined)); return openEdges(shell).filter(e => want.has(e[0]) && want.has(e[1])); }
    /* Like dropEdges, but the new edge ring grows by one factor in every direction from its own centre (a sleeve that flares along its own axis). */
    function flareEdges(m, edges, delta, sc) {
      const dup = new Map(); edges.forEach(e => e.forEach(v => { if (!dup.has(v)) { dup.set(v, m.v.length); m.v.push(m.v[v].slice()); } }));
      const cen = avgOf(m, [...dup.keys()]);
      dup.forEach((nv, ov) => { m.v[nv] = vadd(vadd(cen, vmul(vsub(m.v[ov], cen), sc)), delta); });
      edges.forEach(e => { m.f.push([e[1], e[0], dup.get(e[0]), dup.get(e[1])]); m.tag.push(null); });
      return edges.map(e => [dup.get(e[0]), dup.get(e[1])]);
    }
    /* the body's outline at a height, from the points within a band: largest |x|, and front and back z, arms left out */
    function bodySlice(P, y, band, xMax, x0, x1) {
      let ax = 0, zf = -1, zb = 1, n = 0;
      P.forEach(p => { if (Math.abs(p[1] - y) > band || Math.abs(p[0]) > xMax) return; if (x0 !== undefined && (p[0] < x0 || p[0] > x1)) return; n++; ax = Math.max(ax, Math.abs(p[0])); zf = Math.max(zf, p[2]); zb = Math.min(zb, p[2]); });
      return n ? { x: ax, zf: zf, zb: zb, n: n } : null;
    }
    /* how far the body reaches from an axis point in one direction (for a necklace or a strap that has to sit on it) */
    function bodyReach(P, c, dir, band, cone) {
      const d = vunit([dir[0], 0, dir[2]]); let best = 0;
      P.forEach(p => { const q = vsub(p, c); if (Math.abs(q[1]) > band) return; const along = q[0] * d[0] + q[2] * d[2]; if (along <= 0) return;
        if (Math.abs(q[0] * d[2] - q[2] * d[0]) <= cone) best = Math.max(best, along); });
      return best;
    }

    /* ---------- showing a stage ---------- */
    function stepNames() {
      return ["1.0 Seed cube", "1.1 Cranium subdivide", "1.3 Jaw and chin taper", "1.4 Neck extrusion", "1.7 Head cage checkpoint",
        "2.0 Collar ring", "2.2 Chest and back extrude", "2.5 Pelvis bridge", "3.0 Arm and leg extrude", "3.6 A-pose limb checkpoint",
        "4.0 Palm mitten", "4.2 Finger and knuckle rings", "4.4 Foot and toe box", "5.1 Orbital and mouth loops", "5.4 Subsurf handoff"];
    }
    function madeList() { madeList.l = madeList.l || []; return madeList.l; }
    /* parts: [{ name, m, flat, color, hi: [face ids to highlight] }] */
    function showStage(n, who, parts, scale, lift, spacing) {
      const lineup = STEP === "lineup", tween = typeof TWEEN === "number" && TWEEN > 0 && TWEEN < 1 && typeof STEP === "number", want = !tween && lineup || !tween && STEP === n || (STEP === "final" && n === (SMOOTH ? 15 : 14));
      if (!want) return;
      const ox = lineup ? (n - 8) * spacing : 0;
      parts.forEach(p => {
        const verts = [], faces = [], pm = compacted(p.m);
        pm.v.forEach(v => verts.push(+(v[0] * scale + ox).toFixed(5), +((v[1] - lift) * scale).toFixed(5), +(v[2] * scale).toFixed(5)));
        pm.f.forEach(f => faces.push(4, f[0], f[1], f[2], f[3]));
        const nm = lineup || STEP !== "final" ? who + ": " + stepNames()[n - 1] + (parts.length > 1 ? " (" + p.name + ")" : "") : who + (p.name === "Body" ? "" : " " + p.name.toLowerCase());
        const id = pj.createMesh(nm, { verts, faces, flat: p.flat !== false, hi: p.hi || [], stage: n });
        pj.setMaterial(id, { color: p.color, roughness: .72, metalness: 0 });
        madeList().push(id);
      });
    }
    function finishRun(who) {
      console.log(who + ": " + madeList().length + " mesh" + (madeList().length === 1 ? "" : "es") + " made. " + (STEP === "lineup" ? "Fifteen stages side by side." : STEP === "final" ? "Finished quad cage." : "Step " + STEP + " only."));
    }
    function inRange(v, a, b) { return v >= a && v <= b; }

    /* ---------- the build ---------- */
    function buildCharacter(C) {
      const who = C.name, S = C.shape;
      const sizeScale = HEIGHT / C.designHeight, spacing = (C.lineupGap || .75) * sizeScale * 1.0;
      const skin = C.skin, hairColor = C.hairColor;
      const st = {};

      /* ---- 1.0 seed cube: 8 cells every way, so every later patch is whole faces ---- */
      const hd = C.head, cy = hd.cy;
      const m = cubeMesh(8, 8, 8, hd.w, hd.h, hd.d);
      m.v.forEach(p => { p[1] += cy; });
      const OPS = [], snaps = {};
      const stage = (n, hi, extra) => {
        const A0 = audit(m), prev = OPS.length ? OPS[OPS.length - 1] : null;
        snaps[n] = copyMesh(m);
        OPS.push({ id: "op-" + (n < 10 ? "0" : "") + n, step: stepNames()[n - 1], quads: A0.quads, verts: A0.verts, added: A0.quads - (prev ? prev.quads : 0), open: A0.openEdges, euler: A0.euler });
        showStage(n, who, [{ name: "Body", m, color: skin, hi }].concat(extra || []), sizeScale, 0, spacing);
      };
      stage(1, selectFaces(m, (c, nn) => nn[0] > .9 && c[0] > hd.w * .3 && false).concat(pick(m, "x", 1, 3, 4, 0, 7)));

      /* ---- 1.1 cranium: cast the box toward an ellipsoid, then relax each ring evenly ---- */
      const all = m.v.map((_, i) => i), ctr = [0, cy, 0];
      castTo(m, all, ctr, [hd.w * .54, hd.h * .55, hd.d * .55], .86);
      stage(2, pick(m, "y", 1, 0, 7, 0, 7));

      /* ---- 1.3 jaw and chin: narrow the lower third, bring the chin forward and up ---- */
      const yJaw = cy - hd.h * .02, yChin = cy - hd.h * .5;
      mapVerts(m, all, p => {
        const t = smooth01((yJaw - p[1]) / (yJaw - yChin));
        const front = clampv(p[2] / (hd.d * .5), 0, 1);
        p[0] *= 1 - (C.jaw || .42) * t;
        p[2] = p[2] * (1 - .16 * t * (p[2] < 0 ? 1 : 0)) + (hd.d * .035 * t * front);
        p[1] += hd.h * .03 * t * front;
        return p;
      });
      /* flatten the face: the front rows come off the dome toward a plane */
      mapVerts(m, all, p => { if (p[2] > 0) { const t = smooth01(p[2] / (hd.d * .5)) * .22; p[2] = p[2] * (1 - t) + hd.d * .5 * .9 * t; } return p; });
      stage(3, pick(m, "y", -1, 0, 7, 0, 7).concat(pick(m, "z", 1, 0, 7, 0, 2)));

      /* ---- 1.4 neck: a 6 x 4 patch under the skull pulled down in rings ---- */
      const neck = pick(m, "y", -1, 2, 5, 2, 3);   /* 4 x 2 faces: a 12 vertex ring */
      const nk = C.neck;
      const rings = {};
      rings.neck1 = ext(m, neck, [0, nk.y1, nk.z], { r: [nk.rx, nk.rz], dir: [0, -1, 0], pow: 2.2 });
      rings.neck2 = ext(m, neck, [0, nk.y2, nk.z * .9], { r: [nk.rx * 1.02, nk.rz * 1.02], dir: [0, -1, 0], pow: 2.2 });
      stage(4, rings.neck1.sides.concat(rings.neck2.sides));

      /* ---- 1.7 head cage checkpoint: nose, brow, ears, lips as patches pulled off the grid ---- */
      const F = C.face;
      const noseF = pick(m, "z", 1, 3, 4, F.noseRow0, F.noseRow1);
      const nc = avgOf(m, regionVerts(m, noseF));
      [[.38, .95, -.001], [.72, .82, -.003], [1, .66, -.005]].forEach(st => ext(m, noseF, vadd(nc, [0, st[2], F.noseOut * st[0]]), { sc: st[1] }));
      const brow = pick(m, "z", 1, 1, 6, F.browRow, F.browRow);
      ext(m, brow, vadd(avgOf(m, regionVerts(m, brow)), [0, .001, F.browOut]), { sc: 1 });
      const earL = [], earR = [];
      for (const sgn of [1, -1]) {
        const e = pick(m, "x", sgn, F.earRow, F.earRow + 1, F.earCol, F.earCol + 1);
        const c0 = avgOf(m, regionVerts(m, e));
        ext(m, e, vadd(c0, [sgn * hd.w * .03, 0, -.002]), { sc: .94, dir: [sgn, 0, -.12] });
        ext(m, e, vadd(c0, [sgn * hd.w * .1, .004, -.006]), { sc: .86, dir: [sgn, 0, -.25] });
        (sgn > 0 ? earL : earR).push(...e);
      }
      let hairParts = [];
      const hairBuild = C.hairBuild;
      if (hairBuild) hairParts = hairBuild(m, hairColor);
      stage(5, noseF.concat(brow, earL, earR), hairParts);

      /* ---- 2.0 collar ring: flare the neck into the base of the shoulders ---- */
      const T = C.trunk, W = C.trunkSteps;
      const cap = neck;
      const trunk = [];
      const stepT = (name, row) => { const R = ext(m, cap, [0, row[0], row[3]], { r: [row[1], row[2]], dir: [0, -1, 0], pow: row[4] || 2.5 }); trunk.push({ name, R, y: row[0] }); return R; };
      stepT("collar", W.collar);
      stage(6, trunk[0].R.sides);

      /* ---- 2.2 chest and back: shoulders, ribcage, waist ---- */
      ["trap", "shoulder", "chest1", "chest2", "under", "waist1", "waist2", "belly"].forEach(k => stepT(k, W[k]));
      /* bust: two patches of the front faces across the chest rows */
      /* the 12 faces of a ring, sorted per side: front two, arm two, back two */
      const bands = (R, sgn) => R.sides.filter(fi => Math.sign(faceCenter(m, fi)[0]) === sgn).sort((p, q) => faceCenter(m, q)[2] - faceCenter(m, p)[2]);
      if (C.bust) {
        const rowsB = [trunk.find(t => t.name === "chest1").R, trunk.find(t => t.name === "chest2").R];
        for (const sgn of [1, -1]) {
          const patch = [].concat(...rowsB.map(R => bands(R, sgn).slice(0, 2)));
          const c0 = avgOf(m, regionVerts(m, patch));
          const drop = C.bustDrop || 0;   /* a fuller or older bust sits lower: the apex moves down, the root stays */
          ext(m, patch, vadd(c0, [sgn * .002, -.004 - drop * .4, C.bust * .8]), { sc: .92 });
          ext(m, patch, vadd(c0, [sgn * .004, -.012 - drop, C.bust * 1.6]), { sc: .66 });
        }
      }
      stage(7, [].concat(...trunk.slice(1, 8).map(t => t.R.sides)));

      /* ---- 2.5 pelvis bridge: hips, then the open end that becomes both legs ---- */
      stepT("hip", W.hip); stepT("pelvis", W.pelvis);
      symmetrize(m);
      stage(8, trunk[trunk.length - 1].R.sides.concat(trunk[trunk.length - 2].R.sides));

      /* ---- 3.0 arms and legs: patches pulled straight out of the trunk ---- */
      const armPoly = C.arm, ad = vunit([Math.sin(armPoly.angle * Math.PI / 180), -Math.cos(armPoly.angle * Math.PI / 180), 0]);
      const armRows = ["shoulder", "chest1", "chest2", "under"].map(k => trunk.find(t => t.name === k).R);   /* 2 x 4 faces: a 12 vertex socket */
      const arms = {}, handFaces = {};
      for (const sgn of [1, -1]) {
        const patch = [];
        armRows.forEach(R => { patch.push(...bands(R, sgn).slice(2, 4)); });
        const dsg = [ad[0] * sgn, ad[1], 0];
        let path = armPoly.path.map(p => [p[0] * sgn, p[1], p[2]]);
        const chain = [];
        let cap = patch;
        path.forEach((p, i) => { const R = armPoly.rings[i]; if (i === 1) { const rc = recap(m, cap, dsg, 2, 2, .8, .006); cap = rc.cap; roundLoop(m, rc.ring, [armPoly.rings[0][0], armPoly.rings[0][1]], 2); } chain.push(ext(m, cap, p, { r: [R[0], R[1]], dir: i < armPoly.elbowAt ? dsg : [armPoly.angle2 ? Math.sin(armPoly.angle2 * Math.PI / 180) * sgn : dsg[0], armPoly.angle2 ? -Math.cos(armPoly.angle2 * Math.PI / 180) : dsg[1], armPoly.z2 || 0], pow: R[2] || 2, majorU: i >= armPoly.elbowAt + 2 })); });   /* the distal forearm is broad front to back in the neutral (palm to thigh) position */
        arms[sgn] = { patch: cap, chain, dsg };
      }
      /* legs: the open pelvis end is split down the middle into two 3 x 4 patches */
      const legs = {};
      const lg = C.leg;
      for (const sgn of [1, -1]) {
        let patch = cap.filter(fi => Math.sign(faceCenter(m, fi)[0]) === sgn);
        { const rc0 = recap(m, patch, [0, -1, 0], 3, 3, 1.0, .03, [0, 0, 1]); patch = rc0.cap;
          roundLoop(m, rc0.ring, [lg.rings[0][0], lg.rings[0][1]], 2); }   /* the square grid becomes a round socket the size of the first thigh ring */   /* the 8 vertex half-cap widens to a 12 vertex thigh socket */
        const chain = [];
        lg.path.forEach((p, i) => { const R = lg.rings[i]; if (i === 2) { const rc1 = recap(m, patch, [0, -1, 0], 2, 2, 1.0, .03, [0, 0, 1]); patch = rc1.cap; roundLoop(m, rc1.ring, [lg.rings[i - 1][0], lg.rings[i - 1][1]], 2); } chain.push(ext(m, patch, [p[0] * sgn, p[1], p[2]], { r: [R[0], R[1]], dir: [0, -1, 0], pow: 2 })); });
        legs[sgn] = { patch, chain };
      }
      const limbHi = [];
      [1, -1].forEach(s => { limbHi.push(...arms[s].chain[0].sides, ...arms[s].chain[1].sides, ...legs[s].chain[0].sides, ...legs[s].chain[1].sides); });
      stage(9, limbHi);
      symmetrize(m);
      stage(10, []);

      /* ---- 4.0 palm mitten: the 8 vertex wrist opens into a flat palm ---- */
      /* anatomical hand defaults, a recipe overrides any of them. Lengths in metres at design height.
         knuckleArc: how far each knuckle node sits back along the hand (little side to index side; the middle knuckle
         is furthest out, the little one about a centimetre back). flex: resting flexion in degrees at MCP, PIP, DIP for
         index, middle, ring, little (the cascade: more toward the little finger). spread: sideways lean toward the thumb
         side. taper: scale of each phalanx section. thumbDirs: along the hand, toward the thumb side, toward the palm,
         for metacarpal, proximal and distal; thumbLen in metres (adult metacarpal about 4.5 cm, phalanges 3.2 and 2.5). */
      const hand = Object.assign({
        knuckleArc: [-.016, -.007, -.001, -.001, -.006],
        flex: [[6, 12, 6], [8, 15, 8], [10, 18, 10], [13, 22, 12]],
        spread: [.07, .01, -.04, -.1],
        taper: [[.84, .93, .8], [.86, .93, .8], [.83, .93, .8], [.78, .93, .8]],
        thumbDirs: [[.92, .25, .1], [.94, .05, .22], [.9, -.12, .3]],
        thumbLen: [.044, .032, .026], thumbTaper: [1, .92, .8], thumbWidth: .022
      }, C.hand);
      if (C.hand.thumbLen && C.hand.thumbLen[0] < .035) hand.thumbLen = [.044, .032, .026];   /* older recipes gave phalanx-only thumb lengths; the thumb now starts at its metacarpal. Resting tip: about 12 cm along the hand, level with the index edge, 2 to 3 cm in front of the palm */
      for (const sgn of [1, -1]) {
        const A = arms[sgn], dw = [hand.dir[0] * sgn, hand.dir[1], hand.dir[2]];
        const wrist = avgOf(m, A.chain[A.chain.length - 1].loop);
        const p1 = vadd(wrist, vmul(dw, hand.palm * .5)), p2 = vadd(wrist, vmul(dw, hand.palm));
        const pr1 = ext(m, A.patch, p1, { r: hand.palmRing1, dir: dw, pow: 2.6, majorU: true });   /* neutral forearm: the palm faces the thigh, broad front to back */
        const pr2 = ext(m, A.patch, p2, { r: hand.palmRing2, dir: dw, pow: 2.6, majorU: true });
        A.palm = [pr1, pr2]; A.dw = dw; A.knuckle = p2;
      }
      stage(11, [].concat(...[1, -1].map(s2 => arms[s2].palm[0].sides.concat(arms[s2].palm[1].sides))));

      /* ---- 4.2 fingers and thumb, anatomically placed ----
         Knuckles: the 8 vertex palm end becomes a 4 x 2 cap (a 12 vertex rim): four columns across the palm, a
         dorsal and a palmar row. Each finger grows from one dorsal cell (a 4 vertex tube); the palmar row stays as
         the pads under the knuckles. The knuckle line is an arc (middle furthest, little finger about a centimetre
         back). Fingers flex toward the palm at rest, more from index to little (the finger cascade), and taper.
         The thumb is not a fifth finger: it grows from the thenar face on the radial palm side near the wrist,
         as metacarpal, proximal and distal phalanx, its square turned a quarter relative to the fingers. */
      const fingerHi = [];
      for (const sgn of [1, -1]) {
        const A = arms[sgn], dw = A.dw, rad = [0, 0, 1];
        A.tips = [];
        const palmN = vmul(vunit(vcross(dw, rad)), sgn);           /* palm faces the thigh */
        const K = recap(m, A.patch, dw, 4, 2, .9, hand.palm * .12, rad);
        A.rimLen = K.ring.length; A.digit = { ring: 0, rings: 0 };
        const kc = avgOf(m, regionVerts(m, K.cap));
        let eu = 0, ev = 0; regionVerts(m, K.cap).forEach(i => { const d = vsub(m.v[i], kc); eu = Math.max(eu, Math.abs(vdot(d, rad))); ev = Math.max(ev, Math.abs(vdot(d, palmN))); });
        /* knuckle arc across the width (t = -1 little side .. +1 index side) and a dorsal row a little thicker than the palmar one */
        const arcT = [-1, -.5, 0, .5, 1], arcV = hand.knuckleArc;
        const arcAt = t => { for (let k = 0; k < 4; k++) if (t <= arcT[k + 1] + 1e-9) { const f = (t - arcT[k]) / (arcT[k + 1] - arcT[k]); return arcV[k] + (arcV[k + 1] - arcV[k]) * f; } return arcV[4]; };
        regionVerts(m, K.cap).forEach(i => { const d = vsub(m.v[i], kc), t = Math.max(-1, Math.min(1, vdot(d, rad) / (eu || 1))), pv = vdot(d, palmN);
          let q = vadd(m.v[i], vmul(dw, arcAt(t)));
          if (Math.abs(pv) < ev * .3) q = vadd(q, vmul(palmN, ev * .18));
          m.v[i] = q; });
        fingerHi.push(...K.cap);
        const dorsal = K.cap.filter(fi => vdot(vsub(faceCenter(m, fi), kc), palmN) < 0).sort((p, q) => faceCenter(m, q)[2] - faceCenter(m, p)[2]);   /* index first */
        if (dorsal.length !== 4) throw new Error("hand: expected four dorsal knuckle cells, got " + dorsal.length);
        dorsal.forEach((fc, ci) => {
          const L = hand.fingers[ci], flex = hand.flex[ci], spread = hand.spread[ci], tap = hand.taper[ci];
          let pos = avgOf(m, m.f[fc]), th = 0, count = 0;
          for (let k = 0; k < 3; k++) {
            th += flex[k] * Math.PI / 180;
            const dk = vunit(vadd(vadd(vmul(dw, Math.cos(th)), vmul(palmN, Math.sin(th))), vmul(rad, spread)));
            pos = vadd(pos, vmul(dk, L * hand.phal[k]));
            const R = ext(m, [fc], pos, { dir: dk, sc: tap[k] });
            fingerHi.push(...R.sides); count++; A.digit.ring = R.loop.length;
          }
          A.digit.rings = count; A.tips.push(pos);
        });
        /* thumb: the side face of the wrist-to-mid-palm band that faces most radial and palmar */
        const want = vunit(vadd(vmul(rad, .8), vmul(palmN, .55)));
        const tf = A.palm[0].sides.slice().sort((p, q) => vdot(faceNormal(m, q), want) - vdot(faceNormal(m, p), want))[0];
        let tpos = avgOf(m, m.f[tf]); const tbase = tpos;
        hand.thumbDirs.forEach((w, k) => {
          const dk = vunit(vadd(vadd(vmul(dw, w[0]), vmul(rad, w[1])), vmul(palmN, w[2])));
          tpos = vadd(tpos, vmul(dk, hand.thumbLen[k]));
          const R = ext(m, [tf], tpos, { dir: dk, sc: hand.thumbTaper[k] });
          if (k === 0) squareRing(m, R.loop, tpos, dk, hand.thumbWidth);   /* the thumb is round in section, not the flat shape of the palm face it grew from */
          fingerHi.push(...R.sides);
        });
      }
      stage(12, fingerHi);

      /* ---- 4.4 foot: the ankle opens into a box with a long sole ---- */
      const ft = C.foot, footHi = [];
      for (const sgn of [1, -1]) {
        const L = legs[sgn], cx = L.chain[L.chain.length - 1].loop;
        const a = avgOf(m, cx);
        const f1 = ext(m, L.patch, [a[0], ft.y1, a[2] + ft.z1], { dir: [0, -1, 0] });
        const verts1 = regionVerts(m, L.patch);
        const zs1 = verts1.map(i => m.v[i][2]), z1lo = Math.min(...zs1), z1hi = Math.max(...zs1);
        mapVerts(m, verts1, p => {
          const t = (p[2] - z1lo) / (z1hi - z1lo || 1);
          const toe = smooth01((t - .55) / .45);
          return [a[0] + (p[0] - a[0]) * ft.w1 + ft.toeIn * t * sgn, ft.y1 - ft.drop * toe, ft.back1 + t * (ft.front1 - ft.back1)];
        });
        const f2 = ext(m, L.patch, [a[0], 0, a[2] + ft.z2], { dir: [0, -1, 0] });
        const verts2 = regionVerts(m, L.patch);
        const zs = verts2.map(i => m.v[i][2]), zmin = Math.min(...zs), zmax = Math.max(...zs);
        mapVerts(m, verts2, p => {
          const t = (p[2] - zmin) / (zmax - zmin || 1), z = ft.heel + t * ft.len;
          const wprof = ft.width[0] + (ft.width[1] - ft.width[0]) * smooth01(t * 1.6) - (ft.width[1] - ft.width[2]) * smooth01((t - .62) * 2.6);
          return [a[0] + (p[0] - a[0]) * wprof + ft.toeIn * t * sgn, 0, z];
        });
        footHi.push(...f1.sides, ...f2.sides);
      }
      symmetrize(m);
      /* props that hang on the hands and feet (bangles, sandals, a held basket): separate meshes, built on the finished limbs */
      const ctx = { arms: arms, legs: legs, trunk: trunk, rings: rings, hand: hand, head: hd };
      const propsX = C.extremityProps ? C.extremityProps(m, ctx) : [];
      stage(13, footHi, propsX);

      /* ---- 5.1 orbital and mouth loops: inset rings around the eyes and mouth ---- */
      /* Three concentric loops round each eye and the mouth: the orbital loop (the grid line round the patch),
         the outer lid, the lid margin, then the eye surface sunk in. Every ring that surrounds the cap has
         four neighbours at each vertex; the cap's own corners are the only poles. */
      const loopHi = [], lidRings = [], capRings = [], orbitRings = [], mouthCap = [];
      const concentric = (patch, centre, steps) => {
        orbitRings.push(boundaryLoop(m, patch));
        let last = null;
        steps.forEach(stp => { const R = ext(m, patch, vadd(centre, stp[0]), { sc: stp[1] }); loopHi.push(...R.sides); if (last) lidRings.push(last.loop); last = R; });
        capRings.push(last.loop); mouthCap.push(last.faces);
      };
      for (const sgn of [1, -1]) {
        const cols0 = sgn > 0 ? F.eyeCols : F.eyeCols.map(c => 7 - c).reverse();
        const eye = pick(m, "z", 1, cols0[0], cols0[1], F.eyeRow - 1, F.eyeRow);   /* 2 x 2 faces: an 8 vertex orbital loop */
        const e0 = avgOf(m, regionVerts(m, eye));
        concentric(eye, e0, [[[0, 0, .002], .82], [[0, 0, -F.eyeSink * .35], .62], [[0, 0, -F.eyeSink], .86]]);
      }
      const mouth = pick(m, "z", 1, F.mouthCols[0], F.mouthCols[1], F.mouthRow, F.mouthRow);
      const m0 = avgOf(m, regionVerts(m, mouth));
      concentric(mouth, m0, [[[0, 0, F.lipOut * .6], .9], [[0, 0, F.lipOut * .2], .72], [[0, 0, -F.lipSink], .5]]);
      /* the opening itself steps from the 10 vertex outline to an 8 vertex lip loop (a 2 x 2 cap): one five-valence
         pole, on the midline, so the mouth stays quad-only and mirror-exact */
      { const lc = capRings.pop(), lastR = mouthCap.pop();
        const rc = recap(m, lastR, [0, 0, 1], 2, 2, .86, 0, [1, 0, 0]); loopHi.push(...rc.cap); capRings.push(rc.ring); }
      const symInfo = symmetrize(m);
      if (hairBuild) hairParts = hairBuild(m, hairColor);
      /* garments over the finished cage (blouse, wrapper, shawl, beads): shells and lofts, the body is not changed */
      const propsG = C.garmentProps ? C.garmentProps(m, ctx) : [];
      const extraParts = propsX.concat(propsG);
      stage(14, loopHi, hairParts.concat(extraParts));

      /* ---- 5.4 subsurf handoff ---- */
      const mc = compacted(m), body2 = subdivide(mc);
      const hairSm = hairParts.concat(extraParts).map(p => ({ name: p.name, m: subdivide(p.m), color: p.color, flat: false }));
      const finalCage = SMOOTH ? body2 : m;
      showStage(15, who, [{ name: "Body", m: body2, color: skin, flat: false }].concat(hairSm), sizeScale, 0, spacing);

      const lastLoop = c => c[c.length - 1].loop.length;
      const kneeAt = C.leg.kneeAt || 3, near = (p, q, tolr) => vlen(vsub(p, q)) < tolr;
      const hingeCount = (path, at) => path.filter(p => near(p, path[at], vlen(vsub(path[1], path[0])) * 1.3)).length;
      const vcheck = validateCage(mc, body2, {
        sym: symInfo,
        sockets: { neck: rings.neck1.loop.length, arm: arms[1].chain[0].loop.length, wrist: lastLoop(arms[1].chain), thigh: legs[1].chain[0].loop.length, ankle: lastLoop(legs[1].chain) },
        hinge: { elbow: hingeCount(armPoly.path, armPoly.elbowAt), knee: hingeCount(C.leg.path, kneeAt) },
        lidVerts: [].concat(...lidRings), orbitVerts: [].concat(...orbitRings), capVerts: [].concat(...capRings), hairParts: hairParts.length,
        y0: Math.min(...m.v.map(p => p[1])), y1: Math.max(...m.v.map(p => p[1]))
      });
      if (typeof TWEEN === "number" && TWEEN > 0 && TWEEN < 1 && typeof STEP === "number") {
        if (snaps[STEP] && snaps[STEP + 1]) {
          const bt = compacted(inbetween(snaps[STEP], snaps[STEP + 1], TWEEN)), verts = [], faces = [];
          bt.v.forEach(v => verts.push(+(v[0] * sizeScale).toFixed(5), +(v[1] * sizeScale).toFixed(5), +(v[2] * sizeScale).toFixed(5)));
          bt.f.forEach(f => faces.push(4, f[0], f[1], f[2], f[3]));
          const id = pj.createMesh(who + ": in-between " + STEP + " to " + (STEP + 1) + " (" + Math.round(TWEEN * 100) + "%)", { verts, faces, flat: true, stage: STEP });
          pj.setMaterial(id, { color: skin, roughness: .72, metalness: 0 }); madeList().push(id);
        } else console.log("TWEEN needs STEP between 1 and 13 (checkpoints run 1 to 14).");
      }
      const meas = {
        neckCollar: rings.neck1.loop.length, shoulderSocket: arms[1].chain[0].loop.length, thighSocket: legs[1].chain[0].loop.length,
        armShaft: arms[1].chain[2].loop.length, elbowHingeRings: hingeCount(armPoly.path, armPoly.elbowAt), wristCuff: lastLoop(arms[1].chain),
        legShaft: legs[1].chain[2].loop.length, kneeHingeRings: hingeCount(C.leg.path, kneeAt), ankleCuff: lastLoop(legs[1].chain),
        palmRim: arms[1].rimLen, digitTube: arms[1].digit.ring, digitCreaseRings: arms[1].digit.rings,
        headCollarSeam: rings.neck1.loop.length, orbitalLoop: orbitRings[0].length, mouthLoop: capRings[capRings.length - 1].length
      };
      const ledger = []; let prevL = null;
      [["A_TORSO_SOCKETS", snaps[8]], ["B_LIMBS_TO_CUFFS", snaps[10]], ["C_EXTREMITIES", snaps[13]], ["D_HEAD_AND_FACE", snaps[14]], ["E_SUBSURF_LEVEL_1", body2]].forEach(ph => {
        const r = assertPhase(ph[0], ph[1], meas, prevL); ledger.push(r); prevL = r;
      });
      console.log(who + " phase ledger:");
      ledger.forEach(r => console.log(r.pass ? "  [PASS] " + r.phase + " | V:" + r.verts + " F:" + r.faces + " open:" + r.openEdges + " maxSymDelta:" + r.maxMirrorDelta.toFixed(6)
        : "  [AUDIT FAIL] " + r.phase + " | V:" + r.verts + " F:" + r.faces + " open:" + r.openEdges + " maxSymDelta:" + r.maxMirrorDelta.toFixed(6) + " | " + r.fails.join(" | ")));
      console.log(who + " operation log:");
      OPS.forEach(o => console.log("  " + o.id + " " + o.step + ": " + o.quads + " quads (+" + o.added + "), " + o.verts + " verts, " + o.open + " open edges, Euler " + o.euler));
      reportRows(who, vcheck);
      const info = audit(m);
      console.log(who + " cage: " + info.quads + " quads, " + info.verts + " verts, " + info.openEdges + " open edges, Euler " + info.euler + ", " + info.degenerate + " bad faces.");
      finishRun(who);
      if (typeof STRICT !== "undefined" && STRICT && ledger.some(r => !r.pass)) throw new Error("[AUDIT FAIL] " + ledger.filter(r => !r.pass).map(r => r.phase + ": " + r.fails.join(", ")).join(" || "));
      return { body: m, hair: hairParts, audit: info, ops: OPS, checks: vcheck, ledger: ledger };
    }
  }

  window.PJ_BOX_KIT = boxKit;

  /* ---------- character recipes (the settings you can edit) ---------- */
  function boxTunde() {
    const WHO = "tunde", STEP = "final", SMOOTH = 0, TWEEN = 0, STRICT = 0, HEIGHT = 1.78;
    /* STEP: "final", "lineup", or 1 to 15. SMOOTH: 1 smooths the finished cage once (step 15). TWEEN: 0.1 to 0.9 with STEP 1 to 13 builds that far between step STEP and the next. STRICT: 1 stops with an error when any phase is off the ring-count contract. HEIGHT in metres. */
    const CHARACTER = {
      name: "Tunde", designHeight: 1.775, skin: "#c8895f", hairColor: "#2a1d17", jaw: .40, bust: 0,
      head: { w: .152, h: .222, d: .195, cy: 1.662 },
      neck: { y1: 1.512, y2: 1.482, z: -.02, rx: .064, rz: .06 },
      face: { noseRow0: 2, noseRow1: 3, noseOut: .017, browRow: 5, browOut: .006, earRow: 3, earCol: 3, eyeCols: [1, 2], eyeRow: 4, eyeSink: .004, mouthCols: [2, 5], mouthRow: 1, lipOut: .004, lipSink: .003 },
      trunkSteps: {
        collar: [1.458, .082, .07, -.014, 2.2], trap: [1.438, .13, .082, -.012, 2.3], shoulder: [1.402, .2, .098, -.01, 2.7], chest1: [1.36, .186, .122, -.004, 2.5], chest2: [1.3, .19, .13, 0, 2.5],
        under: [1.24, .178, .124, 0], waist1: [1.17, .158, .11, -.004], waist2: [1.095, .154, .104, -.008], belly: [1.02, .164, .11, -.01],
        hip: [.94, .18, .122, -.012], pelvis: [.865, .178, .122, -.01]
      },
      arm: {
        angle: 36, angle2: 28, elbowAt: 3,
        path: [[.214, 1.376, 0], [.276, 1.29, 0], [.338, 1.196, .002], [.396, 1.118, .008], [.45, 1.035, .02], [.495, .958, .02], [.524, .895, .02]],
        rings: [[.07, .064], [.06, .056], [.052, .049], [.046, .043], [.047, .043], [.04, .033], [.034, .026]]
      },
      leg: {
        path: [[.094, .785, -.005], [.096, .68, -.002], [.098, .585, .002], [.1, .5, .008], [.101, .415, -.003], [.102, .33, -.012], [.102, .23, -.012], [.102, .105, -.014]],
        rings: [[.108, .1], [.096, .09], [.082, .078], [.07, .066], [.07, .066], [.06, .055], [.05, .047], [.042, .04]]
      },
      hand: {
        dir: [.38, -.92, .0], palm: .1, palmRing1: [.047, .016], palmRing2: [.05, .0145],
        fingers: [.082, .091, .085, .068], phal: [.44, .31, .25], fingerR: [.0108, .0112, .0106, .0098], curl: .25,
        thumbAlong: .5, thumbDrop: -.1, thumbLen: [.032, .028, .024], thumbR: .0145
      },
      foot: { y1: .075, z1: .035, w1: 1.25, drop: .03, back1: -.065, front1: .115, z2: .06, heel: -.085, len: .275, width: [.8, 1.2, 1.0], toeIn: .003 },
      hairBuild: function (m, color) {
        /* crop: the top, the forehead row, the temples and the back of the skull, lifted off as a shell */
        const ids = [].concat(pick(m, "y", 1, 0, 7, 0, 7), pick(m, "z", 1, 0, 7, 7, 7), pick(m, "x", 1, 5, 7, 0, 7), pick(m, "x", -1, 5, 7, 0, 7), pick(m, "z", -1, 0, 7, 4, 7));
        const hair = shellOf(m, ids, .007);
        return [{ name: "Hair", m: hair, color: color, flat: true, hi: [] }];
      },
      lineupGap: .74
    };
    const out = buildCharacter(CHARACTER);
  }
  function boxAda() {
    const WHO = "ada", STEP = "final", SMOOTH = 0, TWEEN = 0, STRICT = 0, HEIGHT = 1.66;
    /* STEP: "final", "lineup", or 1 to 15. SMOOTH: 1 smooths the finished cage once (step 15). TWEEN: 0.1 to 0.9 with STEP 1 to 13 builds that far between step STEP and the next. STRICT: 1 stops with an error when any phase is off the ring-count contract. HEIGHT in metres. */
    const CHARACTER = {
      name: "Ada", designHeight: 1.66, skin: "#b9774f", hairColor: "#1f1814", jaw: .46, bust: .02,
      head: { w: .142, h: .212, d: .186, cy: 1.554 },
      neck: { y1: 1.412, y2: 1.384, z: -.018, rx: .054, rz: .052 },
      face: { noseRow0: 2, noseRow1: 3, noseOut: .014, browRow: 5, browOut: .004, earRow: 3, earCol: 3, eyeCols: [1, 2], eyeRow: 4, eyeSink: .0035, mouthCols: [2, 5], mouthRow: 1, lipOut: .006, lipSink: .003 },
      trunkSteps: {
        collar: [1.364, .07, .062, -.012, 2.2], trap: [1.348, .112, .074, -.01, 2.3], shoulder: [1.318, .168, .088, -.008, 2.7], chest1: [1.27, .164, .112, -.002, 2.5], chest2: [1.214, .166, .118, 0, 2.4],
        under: [1.16, .15, .112, 0], waist1: [1.095, .134, .1, -.003], waist2: [1.03, .13, .094, -.005], belly: [.96, .146, .1, -.006],
        hip: [.885, .172, .116, -.01, 2.4], pelvis: [.815, .17, .116, -.008, 2.4]
      },
      arm: {
        angle: 34, angle2: 27, elbowAt: 3,
        path: [[.198, 1.292, 0], [.252, 1.215, 0], [.308, 1.13, .002], [.36, 1.062, .008], [.408, .99, .018], [.45, .92, .018], [.476, .865, .018]],
        rings: [[.058, .054], [.05, .047], [.044, .041], [.039, .036], [.04, .036], [.033, .028], [.028, .022]]
      },
      leg: {
        path: [[.088, .742, -.004], [.09, .65, -.001], [.092, .56, .003], [.094, .48, .008], [.095, .4, -.003], [.096, .315, -.01], [.096, .22, -.01], [.096, .1, -.012]],
        rings: [[.1, .092], [.088, .082], [.075, .07], [.062, .058], [.062, .058], [.052, .048], [.042, .04], [.034, .032]]
      },
      hand: {
        dir: [.38, -.92, .0], palm: .092, palmRing1: [.042, .0145], palmRing2: [.044, .013],
        fingers: [.074, .083, .078, .062], phal: [.44, .31, .25], fingerR: [.0098, .0102, .0096, .0088], curl: .25,
        thumbAlong: .5, thumbDrop: -.1, thumbLen: [.029, .025, .021], thumbR: .0128
      },
      foot: { y1: .068, z1: .03, w1: 1.2, drop: .028, back1: -.058, front1: .105, z2: .055, heel: -.078, len: .248, width: [.8, 1.2, .98], toeIn: .003 },
      hairBuild: function (m, color) {
        /* long hair: a cap over the skull, then the back edge pulled down in three flaring steps */
        const ids = [].concat(pick(m, "y", 1, 0, 7, 0, 7), pick(m, "z", 1, 0, 7, 7, 7), pick(m, "x", 1, 0, 7, 5, 7), pick(m, "x", -1, 0, 7, 5, 7), pick(m, "z", -1, 0, 7, 0, 7));
        const hair = shellOf(m, ids, .007);
        const back = openEdges(hair).filter(e => e.every(v => hair.v[v][2] < -.02 && hair.v[v][1] < 1.5));
        let edges = back;
        for (let k = 0; k < 3; k++) { const r = dropEdges(hair, edges, [0, -.08 - k * .01, -.014], [1.55, 1, 1.18]); edges = r.edges; }
        return [{ name: "Hair", m: hair, color: color, flat: true, hi: [] }];
      },
      lineupGap: .74
    };
    const out = buildCharacter(CHARACTER);
  }
  function boxBola() {
    const WHO = "bola", STEP = "final", SMOOTH = 0, TWEEN = 0, STRICT = 0, HEIGHT = 1.68;
    /* STEP: "final", "lineup", or 1 to 15. SMOOTH: 1 smooths the finished cage once (step 15). TWEEN: 0.1 to 0.9 with STEP 1 to 13 builds that far between step STEP and the next. STRICT: 1 stops with an error when any phase is off the ring-count contract. HEIGHT in metres. */
    const CHARACTER = {
      name: "Bola", designHeight: 1.68, skin: "#7b4a31", hairColor: "#17110e", jaw: .44, bust: .013,
      head: { w: .146, h: .214, d: .19, cy: 1.572 },
      neck: { y1: 1.428, y2: 1.4, z: -.018, rx: .056, rz: .054 },
      face: { noseRow0: 2, noseRow1: 3, noseOut: .015, browRow: 5, browOut: .004, earRow: 3, earCol: 3, eyeCols: [1, 2], eyeRow: 4, eyeSink: .0035, mouthCols: [2, 5], mouthRow: 1, lipOut: .007, lipSink: .003 },
      trunkSteps: {
        collar: [1.38, .074, .064, -.012, 2.2], trap: [1.364, .118, .076, -.01, 2.3], shoulder: [1.334, .176, .09, -.008, 2.7], chest1: [1.285, .17, .114, -.002, 2.5], chest2: [1.228, .172, .12, 0, 2.4],
        under: [1.172, .158, .114, 0], waist1: [1.105, .142, .102, -.003], waist2: [1.04, .138, .096, -.005], belly: [.968, .152, .102, -.006],
        hip: [.892, .176, .118, -.01, 2.4], pelvis: [.82, .174, .118, -.008, 2.4]
      },
      arm: {
        angle: 35, angle2: 28, elbowAt: 3,
        path: [[.205, 1.306, 0], [.26, 1.226, 0], [.316, 1.14, .002], [.37, 1.07, .008], [.418, .996, .018], [.462, .926, .018], [.488, .87, .018]],
        rings: [[.06, .056], [.052, .049], [.046, .043], [.04, .037], [.041, .037], [.034, .029], [.029, .023]]
      },
      leg: {
        path: [[.09, .748, -.004], [.092, .655, -.001], [.094, .565, .003], [.096, .485, .008], [.097, .405, -.003], [.098, .32, -.01], [.098, .222, -.01], [.098, .1, -.012]],
        rings: [[.104, .096], [.092, .086], [.078, .073], [.065, .061], [.065, .061], [.054, .05], [.044, .042], [.036, .034]]
      },
      hand: {
        dir: [.38, -.92, .0], palm: .094, palmRing1: [.043, .015], palmRing2: [.045, .0135],
        fingers: [.076, .085, .08, .063], phal: [.44, .31, .25], fingerR: [.01, .0104, .0098, .009], curl: .25,
        thumbAlong: .5, thumbDrop: -.1, thumbLen: [.03, .026, .022], thumbR: .013
      },
      foot: { y1: .07, z1: .03, w1: 1.22, drop: .028, back1: -.06, front1: .108, z2: .055, heel: -.08, len: .255, width: [.8, 1.2, .98], toeIn: .003 },
      hairBuild: function (m, color) {
        /* cornrows: a cap over the skull, ridges along the top, and a bun at the nape */
        const ids = [].concat(pick(m, "y", 1, 0, 7, 0, 7), pick(m, "z", 1, 0, 7, 7, 7), pick(m, "x", 1, 0, 7, 5, 7), pick(m, "x", -1, 0, 7, 5, 7), pick(m, "x", 1, 0, 2, 4, 4), pick(m, "x", -1, 0, 2, 4, 4), pick(m, "z", -1, 0, 7, 3, 7));
        const hair = shellOf(m, ids, .006);
        const ridgeHi = [];
        [1, 3, 4, 6].forEach(col => {
          const strip = []; ids.forEach((fi, j) => { const t = m.tag[fi]; if (t && t[0] === "y" && t[1] === 1 && t[2] === col) strip.push(j); });
          let nrm = [0, 0, 0]; strip.forEach(j => { nrm = vadd(nrm, faceNormal(hair, j)); }); nrm = vunit(nrm);
          const c0 = avgOf(hair, regionVerts(hair, strip));
          const r = ext(hair, strip, vadd(c0, vmul(nrm, .006)), { sc: .82 });
          ridgeHi.push(...r.sides);
        });
        const bun = cubeMesh(4, 4, 4, .09, .08, .09);
        castTo(bun, bun.v.map((_, i) => i), [0, 0, 0], [.047, .042, .047], .97);
        bun.v.forEach(p => { p[1] += 1.52; p[2] += -.108; });
        return [{ name: "Hair", m: hair, color: color, flat: true, hi: ridgeHi }, { name: "Bun", m: bun, color: color, flat: true, hi: [] }];
      },
      lineupGap: .74
    };
    const out = buildCharacter(CHARACTER);
  }

  function boxAjoke() {
    const WHO = "ajoke", STEP = "final", SMOOTH = 0, TWEEN = 0, STRICT = 0, HEIGHT = 1.58;
    /* STEP: "final", "lineup", or 1 to 15. SMOOTH: 1 smooths the finished cage once (step 15). TWEEN: 0.1 to 0.9 with STEP 1 to 13 builds that far between step STEP and the next. STRICT: 1 stops with an error when any phase is off the ring-count contract. HEIGHT in metres. */
    /* Ajoké: a short, stout market woman. The body is the same contract as the others (12 / 8 / 4 rings, mirror exact,
       all quads); stoutness is carried by the trunk rings (belly forward, no waist taper, hips widest, buttocks back),
       thicker upper arms, thighs and calves, and a fuller, lower bust. The costume is separate meshes on the finished
       cage: gele and gold hoops with the head (steps 5 and 14); bangles, sandals and the basket on the limbs (step 13);
       buba, iro, ipele and coral beads over the finished body (step 14). She is built in the symmetric A-pose a rig
       needs; the raised greeting hand is a pose for the rig, not the cage. */
    const COL = { gele: "#d9601c", buba: "#ee8a2a", iro: "#b8322a", ipele: "#c49a5e", coral: "#d2402a", gold: "#d4a33a", basket: "#c4924e", nuts: "#7a4626", sandal: "#5b3a24" };
    const CHARACTER = {
      name: "Ajoké", designHeight: 1.58, skin: "#94603e", hairColor: "#1b1410", jaw: .38, bust: .032, bustDrop: .014,
      head: { w: .156, h: .218, d: .195, cy: 1.471 },
      neck: { y1: 1.344, y2: 1.318, z: -.018, rx: .062, rz: .058 },
      face: { noseRow0: 2, noseRow1: 3, noseOut: .014, browRow: 5, browOut: .004, earRow: 3, earCol: 3, eyeCols: [1, 2], eyeRow: 4, eyeSink: .0035, mouthCols: [2, 5], mouthRow: 1, lipOut: .007, lipSink: .003 },
      trunkSteps: {
        collar: [1.302, .082, .072, -.012, 2.2], trap: [1.289, .134, .086, -.01, 2.3], shoulder: [1.258, .186, .1, -.006, 2.7], chest1: [1.209, .182, .128, .002, 2.5], chest2: [1.156, .186, .138, .006, 2.4],
        under: [1.104, .18, .136, .008, 2.4], waist1: [1.042, .182, .14, .014, 2.3], waist2: [.981, .192, .148, .02, 2.3], belly: [.914, .204, .15, .02, 2.3],
        hip: [.843, .216, .152, -.012, 2.4], pelvis: [.776, .21, .145, -.024, 2.4]
      },
      arm: {
        angle: 34, angle2: 27, elbowAt: 3,
        path: [[.214, 1.23, 0], [.268, 1.157, 0], [.324, 1.076, .002], [.376, 1.011, .008], [.424, .943, .018], [.466, .876, .018], [.492, .823, .018]],
        rings: [[.066, .062], [.058, .054], [.05, .047], [.043, .04], [.046, .042], [.038, .032], [.03, .024]]
      },
      leg: {
        path: [[.108, .706, -.004], [.108, .619, -.001], [.106, .533, .003], [.103, .457, .008], [.102, .381, -.003], [.101, .3, -.01], [.1, .209, -.01], [.1, .095, -.012]],
        rings: [[.116, .102], [.104, .096], [.086, .08], [.068, .064], [.068, .064], [.062, .057], [.048, .045], [.037, .035]]
      },
      hand: {
        dir: [.38, -.92, .0], palm: .088, palmRing1: [.043, .0155], palmRing2: [.045, .014],
        fingers: [.071, .079, .075, .059], phal: [.44, .31, .25], fingerR: [.0098, .0102, .0096, .0088], curl: .25,
        thumbLen: [.042, .03, .024], thumbWidth: .021
      },
      foot: { y1: .065, z1: .029, w1: 1.25, drop: .027, back1: -.056, front1: .1, z2: .052, heel: -.075, len: .24, width: [.85, 1.25, 1.02], toeIn: .003 },
      hairBuild: function (m) {
        /* gele: a shell over the skull above the ears, lifted into a tall crown that leans back and fans out, with a fold at each side */
        const ids = [].concat(pick(m, "y", 1, 0, 7, 0, 7), pick(m, "z", 1, 0, 7, 7, 7), pick(m, "x", 1, 5, 7, 0, 7), pick(m, "x", -1, 5, 7, 0, 7), pick(m, "z", -1, 0, 7, 3, 7));
        const g = shellOf(m, ids, .016);
        const top = [], sides = { 1: [], "-1": [] };
        ids.forEach((fi, j) => { const t = m.tag[fi]; if (t[0] === "y") top.push(j); else if (t[0] === "x" && t[2] >= 6 && t[3] >= 2 && t[3] <= 5) sides[t[1]].push(j); });
        const c = avgOf(g, boundaryLoop(g, top)), hi = [];
        [[[0, .014, -.012], 1.2, [0, .9, -.44]], [[0, .028, -.034], 1.5, [0, .72, -.69]], [[0, .032, -.058], 1.26, [0, .5, -.87]]].forEach((s, k) => {
          const R = ext(g, top, vadd(c, s[0]), { sc: s[1], dir: s[2] }); hi.push(...R.sides);
          if (k === 0) { const lc = avgOf(g, R.loop), n = vunit(loopNormal(g, R.loop)); mapVerts(g, regionVerts(g, top), p => vsub(p, vmul(n, vdot(vsub(p, lc), n) * .55))); }   /* the cloth is pulled flat over the crown, not domed like the skull */
        });
        [1, -1].forEach(sgn => { const sp = sides[sgn], cs = avgOf(g, boundaryLoop(g, sp)); hi.push(...ext(g, sp, vadd(cs, [sgn * .026, .01, -.004]), { sc: .8, dir: [sgn, .35, 0] }).sides); });
        /* gold hoops on the lobes: the bottom of each ear patch */
        const hoops = [1, -1].map(sgn => {
          const ev = regionVerts(m, pick(m, "x", sgn, 3, 4, 3, 4)), lo = Math.min(...ev.map(i => m.v[i][1])), ec = avgOf(m, ev);
          return sweepTube(circlePath([ec[0] + sgn * .003, lo - .013, ec[2]], [1, 0, 0], .015, 16), .0018, 4, true, [1, 0, 0]);
        });
        return [{ name: "Gele", m: g, color: COL.gele, flat: true, hi: hi }, { name: "Earrings", m: mergeMeshes(hoops), color: COL.gold, flat: true, hi: [] }];
      },
      extremityProps: function (m, ctx) {
        const P = surfacePoints(m, 2);
        /* bangles: two gold bands on each wrist, loose on the lower forearm */
        const bangles = [];
        [1, -1].forEach(sgn => {
          const A = ctx.arms[sgn], loop = A.chain[A.chain.length - 1].loop, c0 = avgOf(m, loop);
          [-.024, -.008].forEach(o => {
            const c = vadd(c0, vmul(A.dw, o));
            let r = 0; P.forEach(p => { const q = vsub(p, c), a = vdot(q, A.dw); if (Math.abs(a) < .008) { const d = vlen(vsub(q, vmul(A.dw, a))); if (d < .07) r = Math.max(r, d); } });
            bangles.push(sweepTube(circlePath(c, A.dw, r + .005, 16), [.0055, .0028], 4, true, A.dw));
          });
        });
        /* sandals: a sole cut to each footprint (the foot's own outline, 7 mm margin) and a wide strap over the forefoot */
        const sandal = [];
        [1, -1].forEach(sgn => {
          const F = P.filter(p => p[0] * sgn > .02 && Math.abs(p[0]) < .3 && p[1] < .004), zs = F.map(p => p[2]);
          const z0 = Math.min(...zs) - .008, z1 = Math.max(...zs) + .01, rows = [];
          for (let k = 0; k <= 6; k++) { const z = z0 + (z1 - z0) * k / 6, near = F.filter(p => Math.abs(p[2] - z) < (z1 - z0) / 9);
            rows.push(near.length ? [Math.min(...near.map(p => p[0])) - .007, Math.max(...near.map(p => p[0])) + .007] : null); }
          for (let k = 0; k <= 6; k++) if (!rows[k]) rows[k] = (rows[k - 1] || rows[k + 1] || rows.find(r => r)).slice();
          [0, 6].forEach(k => { const mid = (rows[k][0] + rows[k][1]) / 2, hw = (rows[k][1] - rows[k][0]) * .32; rows[k] = [mid - hw, mid + hw]; });   /* round heel and toe */
          const s = cubeMesh(3, 1, 6, 1, 1, 1);
          s.v = s.v.map(p => { const k = Math.round((p[2] + .5) * 6), u = p[0] + .5, R = rows[k]; return [R[0] + (R[1] - R[0]) * u, (p[1] + .5) * .014, z0 + (z1 - z0) * (p[2] + .5)]; });
          sandal.push(s);
          const zs2 = z0 + (z1 - z0) * .64, sec = P.filter(p => p[0] * sgn > .02 && Math.abs(p[0]) < .3 && Math.abs(p[2] - zs2) < .018 && p[1] < .15);
          const cx = sec.reduce((a, p) => a + p[0], 0) / sec.length, ys = sec.map(p => p[1]), cy = (Math.min(...ys) + Math.max(...ys)) / 2, path = [];
          let last = .03;
          for (let k = 0; k < 14; k++) { const a = 2 * Math.PI * k / 14, ca = Math.cos(a), sa = Math.sin(a); let best = 0;
            sec.forEach(p => { const dx = p[0] - cx, dy = p[1] - cy, al = dx * ca + dy * sa; if (al > 0 && Math.abs(dx * sa - dy * ca) < .012) best = Math.max(best, al); });
            if (best) last = best; path.push([cx + ca * (last + .004), Math.max(.007, cy + sa * (last + .004)), zs2]); }
          sandal.push(sweepTube(path, [.009, .0025], 4, true, [0, 0, 1]));
        });
        /* basket: held at the rim by the left hand (+x is her left). A box rounded toward a bowl, the base narrowed,
           the top inset for the rim and pushed down for the hollow; nuts as a low mound inside */
        const A = ctx.arms[1], tips = A.tips, tc = avgOf({ v: tips }, tips.map((_, i) => i)), ylo = Math.min(...tips.map(p => p[1]));
        const R = .125, H = .1, b = cubeMesh(4, 2, 4, 2 * R, H, 2 * R), all = b.v.map((_, i) => i);
        castTo(b, all, [0, 0, 0], [R * 1.08, H * .62, R * 1.08], .5);
        mapVerts(b, all, p => { const t = (p[1] + H / 2) / H, s = .7 + .3 * smooth01(t * 1.3); return [p[0] * s, p[1] < -H * .3 ? -H / 2 : p[1], p[2] * s]; });
        const top = pick(b, "y", 1, 0, 3, 0, 3), cl = avgOf(b, boundaryLoop(b, top));
        ext(b, top, cl, { sc: .9 });
        ext(b, top, vadd(cl, [0, -H * .72, 0]), { sc: .93 });
        const yf = avgOf(b, boundaryLoop(b, top))[1]; mapVerts(b, regionVerts(b, top), p => [p[0], yf, p[2]]);
        const nuts = cubeMesh(4, 1, 4, 2 * R * .8, .04, 2 * R * .8); castTo(nuts, nuts.v.map((_, i) => i), [0, 0, 0], [R * .82, .026, R * .82], .85);
        const bc = [tc[0] - .012 + R, ylo + .012 - H * .5, tc[2]];
        [b, nuts].forEach((q, k) => q.v.forEach(p => { p[0] += bc[0]; p[1] += bc[1] + (k ? H * .5 - .028 : 0); p[2] += bc[2]; }));
        return [{ name: "Bangles", m: mergeMeshes(bangles), color: COL.gold, flat: true, hi: [] }, { name: "Sandals", m: mergeMeshes(sandal), color: COL.sandal, flat: true, hi: [] },
          { name: "Basket", m: b, color: COL.basket, flat: true, hi: [] }, { name: "Nuts", m: nuts, color: COL.nuts, flat: true, hi: [] }];
      },
      garmentProps: function (m, ctx) {
        const P = surfacePoints(m, 2), T = k => ctx.trunk.find(t => t.name === k);
        /* buba: a shell lifted off the body between the collar ring, the hip ring and a ring on each upper arm; looser toward
           the cuffs and over the belly, then the short sleeves flare wide and the hem drops over the wrapper */
        const collar = T("collar").R.loop, hipL = T("hip").R.loop, cuffs = [1, -1].map(s => ctx.arms[s].chain[2].loop), y0 = T("waist1").y;
        let seed = -1, bz = -9; m.f.forEach((f, fi) => { const c = faceCenter(m, fi); if (Math.abs(c[0]) < .12 && Math.abs(c[1] - y0) < .05 && c[2] > bz) { bz = c[2]; seed = fi; } });
        const fids = floodFaces(m, seed, [collar, hipL].concat(cuffs));
        if (fids.length > m.f.length * .5) throw new Error("buba: the blouse region leaked past its rings (" + fids.length + " of " + m.f.length + " faces)");
        const bu = shellOf(m, fids, p => .009 + .013 * smooth01((1.06 - p[1]) / .1) + .022 * smooth01((Math.abs(p[0]) - .2) / .12));
        [1, -1].forEach((s, k) => { let e = edgesFrom(bu, cuffs[k]); const d = ctx.arms[s].dsg; e = flareEdges(bu, e, vmul(d, .022), 1.22); flareEdges(bu, e, vmul(d, .016), 1.08); });
        let he = edgesFrom(bu, hipL); he = flareEdges(bu, he, [0, -.04, 0], 1.05); flareEdges(bu, he, [0, -.03, 0], 1.02);
        /* iro: rings lofted round the body from under the buba hem to the lower calf (it is tied at the waist, the buba covers the tie); below the widest ring it falls straight and narrows a little, as a tied wrapper does */
        const ys = [.8, .76, .7, .63, .55, .46, .37, .29, .21], sl = ys.map(y => bodySlice(P, y, .022, .3) || bodySlice(P, y, .05, .3));
        let wx = 0, wf = -1, wb = 1, yw = ys[0];
        const rings = ys.map((y, i) => {
          const S = sl[i] || sl[i - 1], ease = y > .77 ? -.006 : .013;   /* the top ring hides inside the buba hem (a 12-sided ring): tucked in, not pressed out through its flat sides */ let rx = S.x + ease, zf = S.zf + ease, zb = S.zb - ease;
          if (rx >= wx) { wx = rx; yw = y; }
          const t = clampv((yw - y) / (yw - ys[ys.length - 1]), 0, 1), k = 1 - .2 * t;
          rx = Math.max(rx, wx * k); wf = Math.max(wf, zf); wb = Math.min(wb, zb);
          const zc = (wf + wb) / 2, rz = (wf - wb) / 2 * (1 - .14 * t), out = [];
          for (let j = 0; j < 24; j++) { const a = 2 * Math.PI * j / 24, ca = Math.cos(a), sa = Math.sin(a), e = 2 / 2.4; out.push([Math.sign(ca) * Math.pow(Math.abs(ca), e) * rx, y, zc + Math.sign(sa) * Math.pow(Math.abs(sa), e) * rz]); }
          return out;
        });
        const iro = loftRings(rings, false);
        /* ipele: a folded band over her left shoulder, front to back, each section measured off the body at both edges */
        const off = y => .034 + .02 * smooth01((1 - y) / .12), xs = [.07, .12, .17, .225], th = .008;
        const near = (x, y, z) => P.filter(p => Math.abs(p[0]) < .3 && Math.abs(p[0] - x) < .03 && (y === null || Math.abs(p[1] - y) < .045) && (z === null || Math.abs(p[2] - z) < .035));
        const secs = [], fy = [1.22, 1.15, 1.08, 1.0, .93, .86], ring = (pts, out) => pts.concat(pts.slice().reverse().map(p => vadd(p, out)));
        /* front and back: the band hangs from the highest point it passes, so it bridges the hollow under the bust instead of following it in */
        let run = xs.map(() => -1); const front = fy.map(y => xs.map((x, k) => { run[k] = Math.max(Math.max(...near(x, y, null).map(p => p[2])), run[k] - .025); return [x, y, run[k] + off(y)]; })).reverse();
        run = xs.map(() => 1); const back = fy.map(y => xs.map((x, k) => { run[k] = Math.min(Math.min(...near(x, y, null).map(p => p[2])), run[k] + .025); return [x, y, run[k] - off(y)]; }));
        const topS = [.07, .025, -.02, -.065].map(z => xs.map(x => { const yy = Math.max(...near(x, null, z).filter(p => p[1] > 1.1 && p[1] < 1.33).map(p => p[1])); return [x, yy + off(yy), z]; }));
        front.forEach(s => secs.push(ring(s, [0, 0, th])));
        topS.forEach(s => secs.push(ring(s, [0, th, 0])));
        back.forEach(s => secs.push(ring(s, [0, 0, -th])));
        const ipele = loftRings(secs, false);
        /* coral beads: two strands resting on the neck and chest; each bead centre sits just off the measured body surface */
        const yTop = T("collar").y + .012, strands = [];
        [[.07, .0075, .0045], [.115, .0085, .005]].forEach((st, s) => {
          const path = [];
          for (let k = 0; k < 32; k++) { const a = 2 * Math.PI * k / 32, dir = [Math.sin(a), 0, Math.cos(a)], y = yTop - s * .01 - st[0] * Math.pow(Math.max(0, Math.cos(a)), 2), c = [0, y, -.01];
            path.push(vadd(c, vmul(dir, bodyReach(P, c, dir, .03, .03) + .016 + st[1]))); }
          strands.push(sweepTube(path, i => i % 2 ? st[1] : st[2], 6, true, [0, 1, 0]));
        });
        return [{ name: "Buba", m: bu, color: COL.buba, flat: true, hi: [] }, { name: "Iro", m: iro, color: COL.iro, flat: true, hi: [] },
          { name: "Ipele", m: ipele, color: COL.ipele, flat: true, hi: [] }, { name: "Necklace", m: mergeMeshes(strands), color: COL.coral, flat: true, hi: [] }];
      },
      lineupGap: .82
    };
    const out = buildCharacter(CHARACTER);
  }

  window.PJ_BOX_RECIPES = { boxTunde: boxTunde, boxAda: boxAda, boxBola: boxBola, boxAjoke: boxAjoke };
})();
