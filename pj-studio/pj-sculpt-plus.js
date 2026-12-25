/* PJ Studio sculpt additions: five brushes (Mask, Elastic, Nudge, Twist,
   Planes), a mask that every brush and filter respects, mask tools, mesh
   filters and voxel remesh. Plugs into the editor through window.__pjCore
   (defined at the end of the main script in index.html).

   The mask lives on the mesh as a vertex attribute "pjMask" (0 free, 1 held),
   so undo snapshots carry it like any other attribute; glTF export keeps it as
   _PJMASK. It is drawn by a child overlay mesh that shares the geometry. */
(() => {
  'use strict';
  const C = window.__pjCore;
  if (!C) { console.warn('pj-sculpt-plus: editor bridge missing'); return; }
  const THREE = C.THREE, V3 = THREE.Vector3;
  const KINDS = ['Mask', 'Elastic', 'Nudge', 'Twist', 'Planes', 'Reduce'];
  const ICON = {
    Mask: 'M6 23L13 7M11 23L18 7M16 23L23 7M21 23L26 12',
    Elastic: 'M2 22C10 22 10 11 16 11S22 22 30 22M16 11V4M13 7L16 4L19 7',
    Nudge: 'M2 21H8C11 21 11 13 16 13S21 21 24 21H30M9 7H23M20 4L23 7L20 10',
    Twist: 'M24 16A8 8 0 1 1 16 8M16 8L20 4M16 8L20 12',
    Planes: 'M2 21H9L12 13H20L23 21H30M7 9H25',
    Reduce: 'M3 8H29M3 16H29M3 24H29M10 5V11M22 13V19M10 21V27'
  };
  const THUMBS = {
    Mask: (x, y, d, b) => b > .02 ? .45 : 0,
    Elastic: (x, y, d) => 1 / Math.pow(1 + d * d * 6, 1.5),
    Nudge: (x, y, d, b) => b * (.55 + .45 * x),
    Twist: (x, y, d, b) => b * (.6 + .4 * Math.sin(Math.atan2(y, x) * 3)),
    Planes: (x, y, d, b) => Math.min(1, b * 3) * .6,
    Reduce: (x, y, d, b) => b > .02 ? .3 + .3 * Math.sin(x * 9) * Math.sin(y * 9) : 0
  };
  const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;

  /* ---------- mask storage ---------- */
  function maskOf(m, create) {
    const g = m && m.geometry; if (!g || !g.attributes.position) return null;
    const n = g.attributes.position.count; let a = g.attributes.pjMask;
    if (a && a.count !== n) { g.deleteAttribute('pjMask'); a = null; }
    if (!a && create) { a = new THREE.BufferAttribute(new Float32Array(n), 1); g.setAttribute('pjMask', a); }
    return a || null;
  }
  const maskValue = (m, c) => { const a = m && m.geometry && m.geometry.attributes.pjMask; return a && c < a.count ? a.array[c] : 0; };

  /* Every write to a sculpt vertex goes through here (the editor's own setC is
     wrapped below): a held vertex keeps (1 - mask) of the move. Grab and Elastic
     measure from the stroke's starting positions so partial masks scale exactly. */
  function held(c, pos, x, y, z) {
    const m = C.sel, k = maskValue(m, c);
    if (!(k > 0)) return [x, y, z];
    const g = C.gb, f = 1 - Math.min(1, k);
    const bx = g && g.base ? g.base[3 * c] : pos[3 * c], by = g && g.base ? g.base[3 * c + 1] : pos[3 * c + 1], bz = g && g.base ? g.base[3 * c + 2] : pos[3 * c + 2];
    return [bx + (x - bx) * f, by + (y - by) * f, bz + (z - bz) * f];
  }
  C.wrap('setC', orig => function (s, pos, c, x, y, z) {
    const m = C.sel;
    if (m && m.geometry && m.geometry.attributes.position.array === pos) [x, y, z] = held(c, pos, x, y, z);
    return orig(s, pos, c, x, y, z);
  });
  function writeC(s, pos, c, x, y, z) {
    [x, y, z] = held(c, pos, x, y, z);
    s.dups[c].forEach(i => { pos[3 * i] = x; pos[3 * i + 1] = y; pos[3 * i + 2] = z; });
  }

  /* Dynamic topology rebuilds the geometry: carry the mask over by position.
     Every old vertex, held or free, keeps its exact value; only vertices the
     rebuild created take the mean of their known neighbours, so the mask never
     creeps outward from one dab to the next. */
  C.wrap('swapGeo', orig => function (m, g) {
    const old = m.geometry, a = old && old.attributes.pjMask;
    let keep = null;
    if (a) {
      let any = false; for (let i = 0; i < a.count; i++) if (a.array[i] > 0) { any = true; break; }
      if (any) {
        keep = new Map(); const p = old.attributes.position.array;
        for (let i = 0; i < a.count; i++) keep.set(p[3 * i] + ',' + p[3 * i + 1] + ',' + p[3 * i + 2], a.array[i]);
      }
    }
    const out = orig(m, g);
    if (keep) {
      const ng = m.geometry, p = ng.attributes.position.array, n = ng.attributes.position.count, A = new Float32Array(n), known = new Uint8Array(n);
      for (let i = 0; i < n; i++) { const v = keep.get(p[3 * i] + ',' + p[3 * i + 1] + ',' + p[3 * i + 2]); if (v !== undefined) { A[i] = v; known[i] = 1; } }
      const idx = ng.index ? ng.index.array : null, T = idx ? idx.length : n, sum = new Float32Array(n), cnt = new Uint16Array(n);
      for (let t = 0; t + 2 < T; t += 3) {
        const v0 = idx ? idx[t] : t, v1 = idx ? idx[t + 1] : t + 1, v2 = idx ? idx[t + 2] : t + 2, V = [v0, v1, v2];
        for (let k = 0; k < 3; k++) { const i = V[k]; if (known[i]) continue; for (let j = 0; j < 3; j++) { const q = V[j]; if (j !== k && known[q]) { sum[i] += A[q]; cnt[i]++; } } }
      }
      for (let i = 0; i < n; i++) if (!known[i] && cnt[i]) A[i] = sum[i] / cnt[i];
      ng.setAttribute('pjMask', new THREE.BufferAttribute(A, 1));
    }
    return out;
  });

  /* ---------- mask overlay ---------- */
  const overlayMat = new THREE.MeshBasicMaterial({ color: 0x0b0b12, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  overlayMat.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute float pjMask;\nvarying float vPjMask;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPjMask = pjMask;');
    sh.fragmentShader = 'varying float vPjMask;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (vPjMask < .004) discard;\ngl_FragColor.a = .7 * clamp(vPjMask, 0., 1.);');
  };
  /* The overlay is a scene-level helper, not a child of the mesh, so cloning
     or exporting the mesh never carries it. userData.keep keeps the view modes
     from swapping its material. It shares the mesh's buffers; before its own
     geometry is dropped the shared attributes are detached, so dispose() never
     frees a buffer the mesh still draws with. It is synced from the scene's
     onBeforeRender, which runs before three.js gathers the frame's objects, so
     it never draws with buffers an undo or remesh has just released. */
  let overlay = null;
  function dropOverlayGeometry(g) {
    for (const k of Object.keys(g.attributes)) g.deleteAttribute(k);
    g.setIndex(null); g.dispose();
  }
  function syncOverlay() {
    const m = C.sel, a = m && m.isMesh ? maskOf(m, false) : null, scene = C.scene;
    const show = !!(a && C.tool === 'sculpt' && m.visible && C.objs.includes(m));
    if (!show) { if (overlay) overlay.visible = false; return; }
    const g = m.geometry;
    if (!overlay) {
      overlay = new THREE.Mesh(new THREE.BufferGeometry(), overlayMat);
      overlay.name = 'Mask overlay'; overlay.userData.keep = true; overlay.userData.pjHelper = true;
      overlay.raycast = () => {}; overlay.renderOrder = 5; overlay.frustumCulled = false; overlay.matrixAutoUpdate = false;
    }
    const og = overlay.geometry;
    if (og.attributes.position !== g.attributes.position || og.attributes.pjMask !== a || og.index !== g.index) {
      const n = new THREE.BufferGeometry();
      n.setAttribute('position', g.attributes.position); n.setAttribute('pjMask', a); if (g.index) n.setIndex(g.index);
      overlay.geometry = n; dropOverlayGeometry(og);
    }
    if (overlay.parent !== scene) scene.add(overlay);
    overlay.matrix.copy(m.matrixWorld); overlay.matrixWorld.copy(m.matrixWorld); overlay.visible = true;
  }
  function hookScene() {
    const scene = C.scene; if (!scene || scene.__pjMaskHook) return;
    const prev = scene.onBeforeRender;
    scene.onBeforeRender = function (...args) { try { syncOverlay(); } catch (e) { console.warn('mask overlay', e); } return prev.apply(this, args); };
    scene.__pjMaskHook = true;
  }
  hookScene();

  /* ---------- brushes ---------- */
  let nudgeLast = null, planeN = null;
  function areaNormal(AL, nor) {
    let x = 0, y = 0, z = 0; AL.forEach(([c, f]) => { x += nor[3 * c] * f; y += nor[3 * c + 1] * f; z += nor[3 * c + 2] * f; });
    const l = Math.hypot(x, y, z); return l > 1e-9 ? new V3(x / l, y / l, z / l) : null;
  }
  function plusDab(k, wp, pressure) {
    if (k === 'Reduce') { C.dynReduce(wp, C.brush.s * (C.brush.pressure ? Math.max(.08, Math.min(1, pressure)) : 1)); return; }
    const m = C.sel; if (!m || !m.geometry) return;
    const s = m.userData.sc || C.prep(m), g = m.geometry, pos = g.attributes.position.array, nor = g.attributes.normal.array, br = C.brush;
    const rl = C.rad(), strength = br.s * (br.pressure ? Math.min(1, Math.max(.08, pressure)) : 1), sign = br.inv ? -1 : 1, centres = C.ctr(wp);
    if (k === 'Mask') {
      const a = maskOf(m, true), A = a.array;
      centres.forEach(([p]) => C.aff(p, rl, s).forEach(([c, f]) => { const v = clamp01(A[c] + sign * strength * f * .6); s.dups[c].forEach(i => { A[i] = v; }); }));
      a.needsUpdate = true; return;
    }
    const acc = new Map(), push = (c, x, y, z) => { const o = acc.get(c) || [0, 0, 0, 0]; o[0] += x; o[1] += y; o[2] += z; o[3]++; acc.set(c, o); };
    if (k === 'Nudge') {
      const p0 = centres[0][0];
      if (!nudgeLast) { nudgeLast = p0.clone(); return; }
      const d = p0.clone().sub(nudgeLast); nudgeLast = p0.clone(); if (d.lengthSq() < 1e-14) return;
      centres.forEach(([p, ms]) => { const AL = C.aff(p, rl, s), n = areaNormal(AL, nor), dd = C.mirrorDelta(d, ms).clone(); if (n) dd.addScaledVector(n, -dd.dot(n));
        AL.forEach(([c, f]) => { const w = f * strength * sign * 1.4; push(c, dd.x * w, dd.y * w, dd.z * w); }); });
    } else if (k === 'Twist') {
      centres.forEach(([p, ms]) => { const AL = C.aff(p, rl, s), n = areaNormal(AL, nor); if (!n) return; const v = new V3();
        AL.forEach(([c, f]) => { v.set(pos[3 * c] - p.x, pos[3 * c + 1] - p.y, pos[3 * c + 2] - p.z); const r = v.clone().applyAxisAngle(n, strength * f * .22 * sign * ms); push(c, r.x - v.x, r.y - v.y, r.z - v.z); }); });
    } else if (k === 'Planes') {
      centres.forEach(([p, ms]) => { const AL = C.aff(p, rl, s), an = areaNormal(AL, nor); if (!an) return; planeN = planeN ? planeN.clone().lerp(C.mirrorDelta(an, ms), .35).normalize() : C.mirrorDelta(an, ms);
        const n = C.mirrorDelta(planeN, ms), q = new V3(); let qw = 0; AL.forEach(([c, f]) => { q.x += pos[3 * c] * f; q.y += pos[3 * c + 1] * f; q.z += pos[3 * c + 2] * f; qw += f; }); if (qw > 0) q.multiplyScalar(1 / qw); else q.copy(p); q.addScaledVector(n, strength * .05 * rl * sign);
        AL.forEach(([c, f]) => { const d = (pos[3 * c] - q.x) * n.x + (pos[3 * c + 1] - q.y) * n.y + (pos[3 * c + 2] - q.z) * n.z, w = Math.min(1, strength * .55 * f); push(c, -n.x * d * w, -n.y * d * w, -n.z * d * w); }); });
    }
    if (!acc.size) return;
    acc.forEach((d, c) => writeC(s, pos, c, pos[3 * c] + d[0] / d[3], pos[3 * c + 1] + d[1] / d[3], pos[3 * c + 2] + d[2] / d[3]));
    g.attributes.position.needsUpdate = true; C.renorm(m, s); g.computeBoundingSphere();
  }
  C.wrap('dab', orig => function (wp, pressure = 1, hitNormal = null) {
    const k = C.brush.k;
    if (KINDS.includes(k) && k !== 'Elastic') return plusDab(k, wp, pressure);
    return orig(wp, pressure, hitNormal);
  });
  /* Elastic is Grab with a soft, unbounded falloff: weight (1 + (r/R)^2)^-1.5,
     so the whole form follows the pull and nothing creases at the brush edge. */
  function elasticList(p, R, s, pos) {
    const out = [], e2 = R * R;
    s.reps.forEach(c => { const x = pos[3 * c] - p.x, y = pos[3 * c + 1] - p.y, z = pos[3 * c + 2] - p.z, w = Math.pow(1 + (x * x + y * y + z * z) / e2, -1.5); if (w > .012) out.push([c, w]); });
    return out;
  }
  C.wrap('sculptStart', orig => function (e) {
    nudgeLast = null; planeN = null;
    const br = C.brush;
    if (br.k !== 'Elastic') return orig(e);
    br.k = 'Grab';
    try { orig(e); } finally { br.k = 'Elastic'; }
    const g = C.gb, m = C.sel; if (!g || !m || !m.userData.sc) return;
    const s = m.userData.sc, pos = m.geometry.attributes.position.array, R = C.rad();
    g.list = C.ctr(g.w0).map(([p, sg]) => ({ sg, l: elasticList(p, R, s, pos) }));
  });
  C.wrap('sculptEnd', orig => function () { nudgeLast = null; planeN = null; return orig(); });

  /* ---------- whole-mesh operations ---------- */
  function target() {
    const m = C.sel;
    if (!m || !m.isMesh || !m.geometry || !m.geometry.attributes.position || !C.objs.includes(m)) { C.toast('Select a mesh first'); return null; }
    return m;
  }
  function neighbours(s) { return s.nb; }
  const MASK_OPS = {
    clear: m => { if (!maskOf(m, false)) return false; m.geometry.deleteAttribute('pjMask'); return true; },
    invert: m => { const a = maskOf(m, true); for (let i = 0; i < a.count; i++) a.array[i] = 1 - a.array[i]; a.needsUpdate = true; return true; },
    grow: m => spread(m, Math.max), shrink: m => spread(m, Math.min),
    smooth: m => { const a = maskOf(m, false); if (!a) return false; const s = C.prep(m), A = a.array, out = A.slice();
      s.reps.forEach(c => { const nb = neighbours(s).get(c); if (!nb || !nb.size) return; let t = A[c]; nb.forEach(j => { t += A[j]; }); const v = t / (nb.size + 1); s.dups[c].forEach(i => { out[i] = v; }); });
      A.set(out); a.needsUpdate = true; return true; }
  };
  function spread(m, pick) {
    const a = maskOf(m, false); if (!a) return false; const s = C.prep(m), A = a.array, out = A.slice();
    s.reps.forEach(c => { const nb = neighbours(s).get(c); if (!nb) return; let v = A[c]; nb.forEach(j => { v = pick(v, A[j]); }); s.dups[c].forEach(i => { out[i] = v; }); });
    A.set(out); a.needsUpdate = true; return true;
  }
  function maskOp(op) {
    const m = target(); if (!m) return;
    if (op !== 'invert' && !maskOf(m, false)) { C.toast(op === 'clear' ? 'Nothing is masked' : 'Paint a mask first (Mask brush)'); return; }
    C.pushHistory('Mask: ' + op);
    MASK_OPS[op](m);
    C.toast({ clear: 'Mask cleared', invert: 'Mask inverted', grow: 'Mask grown', shrink: 'Mask shrunk', smooth: 'Mask smoothed' }[op]);
  }

  const FILTERS = ['Inflate', 'Smooth', 'Sharpen', 'Sphere', 'Randomize', 'Relax'];
  function meshFilter(kind) {
    const m = target(); if (!m) return;
    const g = m.geometry; g.computeBoundingSphere();
    const s = C.prep(m), pos = g.attributes.position.array, nor = g.attributes.normal.array, st = Math.max(.05, C.brush.s), R = g.boundingSphere.radius || 1;
    /* Sphere morphs toward the sphere of the mesh's mean radius about its centroid, so the size holds. */
    const ctr = new V3(); s.reps.forEach(c => { ctr.x += pos[3 * c]; ctr.y += pos[3 * c + 1]; ctr.z += pos[3 * c + 2]; }); ctr.multiplyScalar(1 / Math.max(1, s.reps.length));
    let Rm = 0; s.reps.forEach(c => { Rm += Math.hypot(pos[3 * c] - ctr.x, pos[3 * c + 1] - ctr.y, pos[3 * c + 2] - ctr.z); }); Rm = Rm / Math.max(1, s.reps.length) || R;
    C.pushHistory('Filter: ' + kind);
    const avg = c => { const nb = s.nb.get(c); if (!nb || !nb.size) return null; let x = 0, y = 0, z = 0; nb.forEach(j => { x += pos[3 * j]; y += pos[3 * j + 1]; z += pos[3 * j + 2]; }); return [x / nb.size, y / nb.size, z / nb.size]; };
    let seed = 12345; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; };
    const passes = kind === 'Smooth' || kind === 'Relax' ? 3 : 1;
    for (let it = 0; it < passes; it++) {
      const next = [];
      s.reps.forEach(c => {
        const x = pos[3 * c], y = pos[3 * c + 1], z = pos[3 * c + 2], nx = nor[3 * c], ny = nor[3 * c + 1], nz = nor[3 * c + 2];
        let d = null;
        if (kind === 'Inflate') { const k = R * .02 * st; d = [nx * k, ny * k, nz * k]; }
        else if (kind === 'Randomize') { const k = R * .006 * st * rnd(); d = [nx * k, ny * k, nz * k]; }
        else if (kind === 'Sphere') { const v = new V3(x - ctr.x, y - ctr.y, z - ctr.z), l = v.length() || 1, w = .35 * st; d = [(ctr.x + v.x / l * Rm - x) * w, (ctr.y + v.y / l * Rm - y) * w, (ctr.z + v.z / l * Rm - z) * w]; }
        else { const a = avg(c); if (!a) return; let dx = a[0] - x, dy = a[1] - y, dz = a[2] - z;
          if (kind === 'Relax') { const dn = dx * nx + dy * ny + dz * nz; dx -= nx * dn; dy -= ny * dn; dz -= nz * dn; }
          const w = kind === 'Sharpen' ? -.45 * st : .5 * st; d = [dx * w, dy * w, dz * w]; }
        next.push([c, x + d[0], y + d[1], z + d[2]]);
      });
      next.forEach(([c, x, y, z]) => writeC(s, pos, c, x, y, z));
      g.attributes.position.needsUpdate = true; C.renorm(m, s);
    }
    g.computeBoundingSphere(); g.computeBoundingBox(); C.select(m);
    C.toast(kind + ' filter applied' + (maskOf(m, false) ? ' (masked areas held)' : ''));
  }

  /* ---------- voxel remesh: winding-number voxels, surface nets, exact crossings ---------- */
  function trianglesOf(meshes) {
    const T = []; const v = new V3();
    meshes.forEach(({ m, mat }) => {
      const g = m.geometry, p = g.attributes.position, idx = g.index ? g.index.array : null, n = idx ? idx.length : p.count;
      const P = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (mat) v.applyMatrix4(mat); P[3 * i] = v.x; P[3 * i + 1] = v.y; P[3 * i + 2] = v.z; }
      for (let t = 0; t + 2 < n; t += 3) { const a = idx ? idx[t] : t, b = idx ? idx[t + 1] : t + 1, c = idx ? idx[t + 2] : t + 2; T.push(P[3 * a], P[3 * a + 1], P[3 * a + 2], P[3 * b], P[3 * b + 1], P[3 * b + 2], P[3 * c], P[3 * c + 1], P[3 * c + 2]); }
    });
    return new Float32Array(T);
  }
  function voxelRemesh(tris, res) {
    const nT = tris.length / 9; if (!nT) return null;
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < tris.length; i += 3) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], tris[i + a]); mx[a] = Math.max(mx[a], tris[i + a]); }
    const ext = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1, h = ext / res;
    const o = mn.map(v => v - 2.5 * h), N = [0, 1, 2].map(a => Math.ceil((mx[a] - mn[a]) / h) + 6);
    const [NX, NY, NZ] = N, id = (i, j, k) => (k * NY + j) * NX + i;
    if (NX * NY * NZ > 4.5e6) return null;
    const inside = new Uint8Array(NX * NY * NZ), cross = [new Float32Array(NX * NY * NZ).fill(-1), new Float32Array(NX * NY * NZ).fill(-1), new Float32Array(NX * NY * NZ).fill(-1)];
    /* One pass per axis: cast lines through the grid points along that axis, keep
       the signed crossings (entering or leaving, from the triangle's facing), and
       record where each crossing falls on its grid edge. The x pass also sets
       occupancy. */
    /* Sample lines sit a tiny, unequal distance off the grid, so a line never
       runs exactly through a mesh edge or vertex (a box's face diagonal, say)
       and gets counted by two triangles at once. */
    const EPS = [.0007317 * h, .0012913 * h, .0004771 * h];
    for (let ax = 0; ax < 3; ax++) {
      const u = (ax + 1) % 3, w = (ax + 2) % 3, NU = N[u], NW = N[w], NA = N[ax];
      const bins = new Map();
      for (let t = 0; t < nT; t++) {
        const b = 9 * t; let u0 = Infinity, u1 = -Infinity, w0 = Infinity, w1 = -Infinity;
        for (let q = 0; q < 3; q++) { const pu = (tris[b + 3 * q + u] - o[u] - EPS[u]) / h, pw = (tris[b + 3 * q + w] - o[w] - EPS[w]) / h; u0 = Math.min(u0, pu); u1 = Math.max(u1, pu); w0 = Math.min(w0, pw); w1 = Math.max(w1, pw); }
        for (let jw = Math.max(0, Math.ceil(w0)); jw <= Math.min(NW - 1, Math.floor(w1)); jw++) for (let ju = Math.max(0, Math.ceil(u0)); ju <= Math.min(NU - 1, Math.floor(u1)); ju++) { const key = jw * NU + ju; let L = bins.get(key); if (!L) bins.set(key, L = []); L.push(t); }
      }
      bins.forEach((L, key) => {
        const ju = key % NU, jw = (key - ju) / NU, cu = o[u] + ju * h + EPS[u], cw = o[w] + jw * h + EPS[w], hits = [];
        L.forEach(t => {
          const b = 9 * t, au = tris[b + u] - cu, aw = tris[b + w] - cw, bu = tris[b + 3 + u] - cu, bw = tris[b + 3 + w] - cw, cu2 = tris[b + 6 + u] - cu, cw2 = tris[b + 6 + w] - cw;
          const d0 = bu * cw2 - bw * cu2, d1 = cu2 * aw - cw2 * au, d2 = au * bw - aw * bu, D = d0 + d1 + d2;
          if (Math.abs(D) < 1e-18) return;
          if ((d0 < 0 || d1 < 0 || d2 < 0) && (d0 > 0 || d1 > 0 || d2 > 0)) return;
          const t0 = d0 / D, t1 = d1 / D, t2 = d2 / D, pa = t0 * tris[b + ax] + t1 * tris[b + 3 + ax] + t2 * tris[b + 6 + ax];
          /* D < 0: the triangle faces back along the line, so the line enters the solid there. */
          hits.push([(pa - o[ax]) / h, D < 0 ? 1 : -1]);
        });
        if (!hits.length) return;
        hits.sort((x, y) => x[0] - y[0]);
        /* Non-zero rule: inside wherever the winding count is not zero, so an
           inside-out mesh still fills and overlapping parts merge. */
        let wind = 0, hi = 0;
        for (let i = 0; i < NA; i++) {
          const before = wind !== 0;
          while (hi < hits.length && hits[hi][0] <= i) wind += hits[hi++][1];
          const now = wind !== 0;
          const I = ax === 0 ? id(i, ju, jw) : ax === 1 ? id(jw, i, ju) : id(ju, jw, i);
          if (ax === 0 && now) inside[I] = 1;
          if (i > 0 && before !== now) {
            let lastT = i - .5; for (let q = hi - 1; q >= 0 && hits[q][0] > i - 1; q--) { lastT = hits[q][0]; break; }
            const Ip = ax === 0 ? id(i - 1, ju, jw) : ax === 1 ? id(jw, i - 1, ju) : id(ju, jw, i - 1);
            cross[ax][Ip] = Math.min(1, Math.max(0, lastT - (i - 1)));
          }
        }
      });
    }
    /* Surface nets: one vertex per cell the surface passes through, at the mean
       of its edge crossings; one quad per grid edge whose ends differ. */
    const vid = new Int32Array(NX * NY * NZ).fill(-1), V = [], E = [[0, 0, 0, 1, 0, 0], [0, 1, 0, 1, 1, 0], [0, 0, 1, 1, 0, 1], [0, 1, 1, 1, 1, 1], [0, 0, 0, 0, 1, 0], [1, 0, 0, 1, 1, 0], [0, 0, 1, 0, 1, 1], [1, 0, 1, 1, 1, 1], [0, 0, 0, 0, 0, 1], [1, 0, 0, 1, 0, 1], [0, 1, 0, 0, 1, 1], [1, 1, 0, 1, 1, 1]];
    for (let k = 0; k < NZ - 1; k++) for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (const e of E) {
        const a = inside[id(i + e[0], j + e[1], k + e[2])], b = inside[id(i + e[3], j + e[4], k + e[5])];
        if (a === b) continue;
        const ax = e[3] !== e[0] ? 0 : e[4] !== e[1] ? 1 : 2, I0 = id(i + e[0], j + e[1], k + e[2]);
        let t = cross[ax][I0]; if (t < 0) t = .5;
        sx += i + e[0] + (ax === 0 ? t : 0); sy += j + e[1] + (ax === 1 ? t : 0); sz += k + e[2] + (ax === 2 ? t : 0); n++;
      }
      if (!n) continue;
      vid[id(i, j, k)] = V.length / 3; V.push(o[0] + sx / n * h, o[1] + sy / n * h, o[2] + sz / n * h);
    }
    const F = [];
    for (let k = 1; k < NZ - 1; k++) for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
      const a = inside[id(i, j, k)];
      [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach((d, ax) => {
        if (i + d[0] >= NX || j + d[1] >= NY || k + d[2] >= NZ) return;
        const b = inside[id(i + d[0], j + d[1], k + d[2])]; if (a === b) return;
        let c;
        if (ax === 0) c = [id(i, j - 1, k - 1), id(i, j, k - 1), id(i, j, k), id(i, j - 1, k)];
        else if (ax === 1) c = [id(i - 1, j, k - 1), id(i - 1, j, k), id(i, j, k), id(i, j, k - 1)];
        else c = [id(i - 1, j - 1, k), id(i, j - 1, k), id(i, j, k), id(i - 1, j, k)];
        const q = c.map(x => vid[x]); if (q.some(x => x < 0)) return;
        if (a) F.push(q[0], q[1], q[2], q[0], q[2], q[3]); else F.push(q[0], q[2], q[1], q[0], q[3], q[2]);
      });
    }
    if (!F.length) return null;
    /* Two tangential relax passes take out the voxel steps without shrinking the form. */
    const nV = V.length / 3, nb = Array.from({ length: nV }, () => new Set());
    for (let t = 0; t < F.length; t += 3) for (let q = 0; q < 3; q++) { const a = F[t + q], b = F[t + (q + 1) % 3]; nb[a].add(b); nb[b].add(a); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); geo.setIndex(F); geo.computeVertexNormals();
    for (let pass = 0; pass < 2; pass++) {
      const P = geo.attributes.position.array, Nn = geo.attributes.normal.array, out = P.slice();
      for (let i = 0; i < nV; i++) { if (!nb[i].size) continue; let x = 0, y = 0, z = 0; nb[i].forEach(j => { x += P[3 * j]; y += P[3 * j + 1]; z += P[3 * j + 2]; });
        let dx = x / nb[i].size - P[3 * i], dy = y / nb[i].size - P[3 * i + 1], dz = z / nb[i].size - P[3 * i + 2]; const dn = dx * Nn[3 * i] + dy * Nn[3 * i + 1] + dz * Nn[3 * i + 2];
        dx -= Nn[3 * i] * dn; dy -= Nn[3 * i + 1] * dn; dz -= Nn[3 * i + 2] * dn; out[3 * i] += dx * .5; out[3 * i + 1] += dy * .5; out[3 * i + 2] += dz * .5; }
      P.set(out); geo.attributes.position.needsUpdate = true; geo.computeVertexNormals();
    }
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    return geo;
  }
  const RES = { Coarse: 48, Medium: 80, Fine: 112 };
  function remesh(level, joinVisible) {
    const res = RES[level] || RES.Medium;
    let list;
    if (joinVisible) {
      list = C.objs.filter(o => o.visible && o.isMesh && o.geometry && o.geometry.attributes.position);
      if (list.length < 1) { C.toast('Nothing visible to remesh'); return; }
    } else { const m = target(); if (!m) return; list = [m]; }
    C.toast('Remeshing…');
    setTimeout(() => {
      try {
        list.forEach(o => o.updateMatrixWorld(true));
        const t0 = performance.now();
        const tris = trianglesOf(list.map(m => ({ m, mat: joinVisible ? m.matrixWorld : null })));
        const geo = voxelRemesh(tris, res);
        if (!geo) { C.toast('Remesh failed: the mesh needs to be closed'); return; }
        if (joinVisible) {
          /* add() takes the undo snapshot before it adds; hiding the sources
             afterwards lands in the same step, so one undo brings them back. */
          const m = C.add('Remesh', { geo, name: 'Remesh', p: [0, 0, 0], quiet: true });
          list.forEach(o => { o.visible = false; });
          C.select(m);
        } else {
          const m = list[0];
          C.pushHistory('Voxel remesh');
          m.geometry.dispose(); m.geometry = geo; delete m.userData.sc; C.select(m);
        }
        C.toast('Remeshed: ' + (geo.attributes.position.count).toLocaleString() + ' vertices in ' + Math.round(performance.now() - t0) + ' ms');
      } catch (err) { console.warn('remesh', err); C.toast('Remesh failed: ' + err.message); }
    }, 30);
  }

  /* ---------- UI: rail buttons, brush cards, Sculpt menu, keys ---------- */
  function setBrush(k) {
    /* Same reset as the built-in rail buttons. */
    const br = C.brush; Object.assign(br, { k, preset: '', inv: false, alpha: 'None', dyn: false });
    if (br.tab === 'material') br.tab = 'sculpt';
    document.querySelectorAll('#shelf button[data-k]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === k)));
    C.drawBrush();
  }
  function installUI() {
    KINDS.forEach(k => { if (!C.SCULPT_KINDS.includes(k)) C.SCULPT_KINDS.push(k); });
    const S = window.__pjBrushShelf; if (S && S.THUMB) Object.assign(S.THUMB, THUMBS);
    const shelf = document.getElementById('shelf');
    if (shelf && !shelf.querySelector('[data-k="Mask"]')) KINDS.forEach(k => {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.k = k; b.title = k + ' brush';
      b.innerHTML = '<svg viewBox="0 0 32 30" aria-hidden="true"><path d="' + ICON[k] + '"/></svg><span>' + k + '</span>';
      b.onclick = () => setBrush(k); shelf.appendChild(b);
    });
    const menu = document.getElementById('sculptMenu');
    if (menu && !menu.querySelector('[data-pj-sculpt]')) {
      const head = t => { const p = document.createElement('p'); p.className = 'pj-menu-head'; p.textContent = t; p.setAttribute('aria-hidden', 'true'); menu.appendChild(p); };
      const item = (label, run, key) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.pjSculpt = '1'; b.textContent = label; if (key) { const k = document.createElement('kbd'); k.textContent = key; b.append(' ', k); }
        b.onclick = () => { document.querySelectorAll('.menu-pop').forEach(x => { x.hidden = true; }); document.querySelectorAll('[data-menu]').forEach(x => x.setAttribute('aria-expanded', 'false')); run(); }; menu.appendChild(b); };
      head('Mask');
      item('Mask brush', () => { C.setMode('sculpt'); setBrush('Mask'); }, 'M');
      item('Clear mask', () => maskOp('clear'), 'Alt M'); item('Invert mask', () => maskOp('invert'), 'Ctrl I');
      item('Grow mask', () => maskOp('grow')); item('Shrink mask', () => maskOp('shrink')); item('Smooth mask', () => maskOp('smooth'));
      head('Mesh filter (uses brush strength)');
      FILTERS.forEach(f => item('Filter: ' + f, () => meshFilter(f)));
      head('Voxel remesh');
      Object.keys(RES).forEach(l => item('Remesh selected: ' + l, () => remesh(l, false)));
      item('Remesh visible objects into one', () => remesh('Medium', true));
    }
    if (!document.getElementById('pj-sculpt-plus-css')) {
      const st = document.createElement('style'); st.id = 'pj-sculpt-plus-css';
      st.textContent = '#sculptMenu .pj-menu-head{margin:6px 8px 2px;font-size:10px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--mut)}#sculptMenu kbd{font:inherit;font-size:10px;opacity:.6;margin-left:6px}';
      document.head.appendChild(st);
    }
  }
  addEventListener('keydown', e => {
    if (C.tool !== 'sculpt' || e.defaultPrevented) return;
    const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'm' || e.key === 'M' || e.code === 'KeyM')) { e.preventDefault(); maskOp('clear'); }
    else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'i' || e.key === 'I')) { e.preventDefault(); maskOp('invert'); }
    else if (!e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === 'm' || e.key === 'M')) { e.preventDefault(); setBrush('Mask'); }
  });
  const start = () => setTimeout(installUI, 150);
  if (document.readyState === 'complete') start(); else addEventListener('load', start);

  window.PJSculptPlus = Object.freeze({
    kinds: KINDS.slice(), filters: FILTERS.slice(), remeshLevels: Object.keys(RES),
    setBrush, maskOp, meshFilter, remesh,
    mask: () => { const m = C.sel, a = m && maskOf(m, false); if (!a) return { count: 0, max: 0, sum: 0 }; let mx = 0, sm = 0, n = 0; for (let i = 0; i < a.count; i++) { const v = a.array[i]; if (v > 0) n++; sm += v; if (v > mx) mx = v; } return { count: n, max: mx, sum: sm }; },
    voxelRemesh, trianglesOf
  });
})();
