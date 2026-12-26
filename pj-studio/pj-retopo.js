/* PJ Studio retopology mode.

   Draw a clean quad mesh over a reference (a sculpt, a scan, a blockout).
   Tools: Draw (tap four points, get a quad), Extend (grow a quad from an open
   edge), Strip (one stroke lays a row of quads), Contour (one stroke across a
   form cuts the reference with a plane and makes the whole ring; the next ring
   joins it), Relax, Tweak, Loop cut, Bridge (join two borders), Fill (close a
   hole with a grid of quads) and Delete. Check colours poles, triangles,
   stretched and flipped quads. Mirror X copies the work across the middle.
   Auto quads builds a first pass from voxels and lays it on the surface.

   How it plugs into the editor (window.__pjCore, defined in index.html):
   - Topology is active exactly while body[data-ws="Retopo"]: the Retopo
     workspace tab, the mode menu and search all lead there. body.pj-retopo
     switches the tool rail (syncRail in index.html) and shows #pjRetopoBar.
   - The result is an ordinary mesh object (kind "Retopo"), so save, export,
     undo, edit mode and sculpt treat it like any other mesh. Every change
     takes one undo snapshot (pushHistory) and swaps in a new geometry; an
     undo swaps the old one back, which this module notices on the next
     frame and reloads.
   - The quads ride along in geometry.userData.pjRetopo with a checksum of the
     positions, so they survive save and load. If something else edits the
     mesh (edit mode, sculpt), the checksum no longer matches and the quads
     are rebuilt from the triangles.
   - Surface queries (ray and closest point) use a uniform grid over the
     reference triangles in world space.
   - While retopology is active the mesh object itself is hidden from the
     cameras and from picking (layer 0 off) and drawn by overlays that sit a
     little in front of the surface. */
(() => {
  'use strict';
  const C = window.__pjCore;
  if (!C) { console.warn('pj-retopo: editor bridge missing'); return; }
  const THREE = C.THREE, V3 = THREE.Vector3;
  const B = document.body, $ = s => document.querySelector(s);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* ---------- tools ---------- */
  const TOOLS = [
    ['contour', 'Ring', 'C', 'Drag a line across an arm, leg or body. You get a full ring around it. Drag the next line and the two rings join. Put three rings close together at every elbow and knee, so it bends well.'],
    ['strip', 'Strip', 'S', 'Drag along the surface to lay a row of faces. End where you began to close it, good for eyes and mouths.'],
    ['extend', 'Grow', 'E', 'Tap beside an open orange edge to add one more face to it.'],
    ['draw', 'Draw', 'Q', 'Tap four points on the surface to make one face. Tap an old point to share it.'],
    ['bridge', 'Join', 'B', 'Tap one orange edge, then the edge it should meet. Both need the same number of points.'],
    ['fill', 'Fill', 'F', 'Tap the edge of a hole to close it. The hole needs an even number of points.'],
    ['tweak', 'Move', 'G', 'Drag points along the surface. Size sets how many move together.'],
    ['relax', 'Smooth', 'R', 'Rub over messy faces to even them out. They stay on the surface.'],
    ['loop', 'Add loop', 'L', 'Tap an edge to cut a new line of faces all the way round.'],
    ['delete', 'Delete', 'X', 'Tap a face or a point to remove it.']
  ];
  const STEP_TOOLS = { build: ['contour', 'strip', 'extend', 'draw', 'bridge', 'fill'], fix: ['tweak', 'relax', 'loop', 'delete'] };
  const STEPS = [['start', 'Start'], ['build', 'Build'], ['fix', 'Fix'], ['check', 'Check']];
  let step = 'start';
  const TOOL = Object.fromEntries(TOOLS.map(t => [t[0], t]));
  const ICON = {
    draw: '<path d="M6 6h12v12H6z"/><circle cx="6" cy="6" r="2" fill="currentColor"/><circle cx="18" cy="6" r="2" fill="currentColor"/><circle cx="18" cy="18" r="2" fill="currentColor"/><circle cx="6" cy="18" r="2" fill="currentColor"/>',
    extend: '<path d="M3 6h7v12H3z"/><path d="M10 6h9v12h-9" stroke-dasharray="2.2 2"/><path d="M13 12h4M15.5 10l2 2-2 2"/>',
    strip: '<path d="M3 17C7 11 17 11 21 17M3 10C7 4 17 4 21 10M7.2 7.4v6.6M12 6.2v6.6M16.8 7.4v6.6"/>',
    relax: '<path d="M3 8c2-2.5 4 2.5 6 0s4 2.5 6 0 4 2.5 6 0M3 16h18"/>',
    tweak: '<circle cx="8.5" cy="15.5" r="3.5"/><path d="M11.5 12.5L20 4M15 4h5v5"/>',
    loop: '<path d="M5 5h14v14H5z"/><path d="M12 2.5v19" stroke-dasharray="2.4 2"/>',
    contour: '<path d="M3 17c4 3 14 3 18 0M3 12c4 3 14 3 18 0M3 7c4 3 14 3 18 0"/><path d="M12 3.5v16" stroke-dasharray="2 2"/>',
    bridge: '<path d="M3 5v14M21 5v14"/><path d="M3 8h18M3 12h18M3 16h18"/><circle cx="3" cy="8" r="1.4" fill="currentColor"/><circle cx="21" cy="16" r="1.4" fill="currentColor"/>',
    fill: '<path d="M4 4h16v16H4z"/><path d="M9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16"/>',
    check: '<circle cx="12" cy="12" r="8"/><path d="M8 12.5l2.7 2.7L16.5 9"/>',
    chain: '<path d="M4 9a5 5 0 0 1 5-5h2M20 15a5 5 0 0 1-5 5h-2M9 15l6-6"/><path d="M4 9a5 5 0 0 0 5 5M20 15a5 5 0 0 0-5-5" stroke-dasharray="2 2"/>',
    delete: '<path d="M5 5h14v14H5z"/><path d="M9 9l6 6M15 9l-6 6"/>',
    mirror: '<path d="M12 3v18" stroke-dasharray="2 2"/><path d="M9 7L4 12l5 5zM15 7l5 5-5 5z"/>',
    relaxAll: '<path d="M3 7c2-2.5 4 2.5 6 0s4 2.5 6 0 4 2.5 6 0M3 12h18M3 17h18"/>',
    snap: '<path d="M6 4v7a6 6 0 0 0 12 0V4h-4v7a2 2 0 0 1-4 0V4z"/><path d="M6 8h4M14 8h4"/>',
    auto: '<path d="M4 6h12v14H4zM4 13h12M10 6v14"/><path d="M19 2.5l.9 1.8 1.8.9-1.8.9-.9 1.8-.9-1.8-1.8-.9 1.8-.9z" fill="currentColor"/>',
    pick: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    all: '<path d="M4 8h7v8H4zM13 5h7v14h-7z"/>',
    clear: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    images: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M4 18l5.5-5.5 4 4 2.5-2.5 4 4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    done: '<path d="M5 12.5l4.5 4.5L19 7"/>'
  };
  const svg = k => '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[k] + '</svg>';

  /* ---------- settings kept on this device ---------- */
  const SKEY = 'pjRetopo';
  const S = { tool: 'draw', size: 60, str: .5, auto: 1500, ring: 12, fresh: true, snap: true, refop: 1, hide: true };
  try { const o = JSON.parse(localStorage.getItem(SKEY) || '{}'); if (TOOL[o.tool]) S.tool = o.tool; ['size', 'str', 'auto', 'ring'].forEach(k => { if (Number.isFinite(o[k])) S[k] = o[k]; }); ['fresh', 'snap', 'hide'].forEach(k => { if (typeof o[k] === 'boolean') S[k] = o[k]; }); if (Number.isFinite(o.refop)) S.refop = clamp(o.refop, .05, 1); } catch (e) { /* defaults */ }
  S.ring = clamp(Math.round(S.ring), 4, 48); S.size = clamp(S.size, 12, 240); S.str = clamp(S.str, .05, 1); S.auto = clamp(S.auto, 300, 8000);
  /* Reference see-through: the slider thins the reference mesh's own materials while Topology is on; every original is put back on exit or when the reference changes. */
  const refMats = new Map();
  function refTargets() { return active ? (refAll ? candidates() : refs) : []; }
  function applyRefOp() {
    const want = new Set();
    refTargets().forEach(o => (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m && want.add(m)));
    refMats.forEach((orig, m) => { if (!want.has(m)) { m.transparent = orig.t; m.opacity = orig.o; m.depthWrite = orig.d; m.needsUpdate = true; refMats.delete(m); } });
    want.forEach(m => {
      if (!refMats.has(m)) refMats.set(m, { t: m.transparent, o: m.opacity, d: m.depthWrite });
      const orig = refMats.get(m), a = S.refop;
      m.transparent = a < 1 || orig.t; m.opacity = orig.o * a; m.depthWrite = a < 1 ? false : orig.d; m.needsUpdate = true;
    });
  }
  const saveS = () => { try { localStorage.setItem(SKEY, JSON.stringify(S)); } catch (e) { /* private mode */ } };

  /* ---------- state ---------- */
  let active = false, bar = null, OV = null;
  let grid = null, gridSig = '', refs = [], refAll = false, picking = false;
  let target = null, lastTarget = null, syncedGeo = null;
  let V = [], F = [], TOPO = null, VN = [], avgEdge = .05, chain = [];
  const M = { on: false, x: 0 };
  let refR = 1;
  const refC = new V3();
  const hidden = new Set();
  const bump = () => { TOPO = null; };
  const ek = (a, b) => (a < b ? a * 2097152 + b : b * 2097152 + a);

  /* ---------- geometry helpers ---------- */
  const _a = new V3(), _b = new V3(), _c = new V3(), _p = new V3();
  const camPos = () => C.cam.getWorldPosition(new V3());
  const camDir = () => C.cam.getWorldDirection(new V3());
  function worldPerPx(p) {
    const cam = C.cam, h = C.cv.clientHeight || 600;
    if (cam.isOrthographicCamera) return (cam.top - cam.bottom) / (cam.zoom || 1) / h;
    const d = Math.max(1e-6, _a.copy(p).sub(camPos()).dot(camDir()));
    return 2 * d * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) / h;
  }
  const brushWorld = p => S.size * worldPerPx(p);
  function newell(pts, out) {
    out.set(0, 0, 0);
    for (let i = 0; i < pts.length; i++) { const v = pts[i], w = pts[(i + 1) % pts.length]; out.x += (v.y - w.y) * (v.z + w.z); out.y += (v.z - w.z) * (v.x + w.x); out.z += (v.x - w.x) * (v.y + w.y); }
    return out;
  }
  const centroid = pts => pts.reduce((s, v) => s.add(v), new V3()).multiplyScalar(1 / pts.length);
  function rayTriV(o, d, A, Bv, Cv) {
    const e1x = Bv.x - A.x, e1y = Bv.y - A.y, e1z = Bv.z - A.z, e2x = Cv.x - A.x, e2y = Cv.y - A.y, e2z = Cv.z - A.z;
    const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x, det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-14) return -1;
    const inv = 1 / det, sx = o.x - A.x, sy = o.y - A.y, sz = o.z - A.z, u = (sx * px + sy * py + sz * pz) * inv;
    if (u < 0 || u > 1) return -1;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (d.x * qx + d.y * qy + d.z * qz) * inv;
    if (v < 0 || u + v > 1) return -1;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    return t > 1e-9 ? t : -1;
  }
  function segDist2(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0; t = clamp(t, 0, 1);
    const x = ax + dx * t - px, y = ay + dy * t - py; return x * x + y * y;
  }

  /* ---------- reference surface: a uniform grid over world-space triangles ---------- */
  function collectTris(meshes) {
    let n = 0;
    meshes.forEach(m => { const g = m.geometry, p = g && g.attributes && g.attributes.position; if (p) n += Math.floor((g.index ? g.index.count : p.count) / 3); });
    const T = new Float32Array(n * 9), v = new V3(); let k = 0;
    meshes.forEach(m => {
      const g = m.geometry, p = g && g.attributes && g.attributes.position; if (!p) return;
      m.updateMatrixWorld(true);
      const W = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); W[3 * i] = v.x; W[3 * i + 1] = v.y; W[3 * i + 2] = v.z; }
      const idx = g.index ? g.index.array : null, cnt = idx ? g.index.count : p.count;
      for (let t = 0; t + 2 < cnt; t += 3) for (let q = 0; q < 3; q++) { const a = idx ? idx[t + q] : t + q; T[k++] = W[3 * a]; T[k++] = W[3 * a + 1]; T[k++] = W[3 * a + 2]; }
    });
    return T;
  }
  let cpx = 0, cpy = 0, cpz = 0;
  /* closest point on triangle (Ericson, Real-Time Collision Detection 5.1.5) */
  function cpTri(px, py, pz, T, b) {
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
  function rayTri(ox, oy, oz, dx, dy, dz, T, b) {
    const e1x = T[b + 3] - T[b], e1y = T[b + 4] - T[b + 1], e1z = T[b + 5] - T[b + 2], e2x = T[b + 6] - T[b], e2y = T[b + 7] - T[b + 1], e2z = T[b + 8] - T[b + 2];
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
    if (det > -1e-18 && det < 1e-18) return -1;
    const inv = 1 / det, sx = ox - T[b], sy = oy - T[b + 1], sz = oz - T[b + 2], u = (sx * px + sy * py + sz * pz) * inv;
    if (u < 0 || u > 1) return -1;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < 0 || u + v > 1) return -1;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    return t > 1e-9 ? t : -1;
  }
  function makeGrid(T) {
    const n = Math.floor(T.length / 9); if (!n) return null;
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n * 9; i += 3) for (let a = 0; a < 3; a++) { const x = T[i + a]; if (x < mn[a]) mn[a] = x; if (x > mx[a]) mx[a] = x; }
    const big = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1, ext = [0, 0, 0];
    for (let a = 0; a < 3; a++) { mn[a] -= big * 1e-3; mx[a] += big * 1e-3; ext[a] = mx[a] - mn[a]; }
    let want = clamp(n, 64, 1e6), D = [1, 1, 1], h = ext.slice(), start = null, items = null;
    for (let tries = 0; tries < 4; tries++) {
      const cs = Math.cbrt(ext[0] * ext[1] * ext[2] / want);
      D = ext.map(e => clamp(Math.ceil(e / cs), 1, 160)); h = ext.map((e, a) => e / D[a]);
      const NC = D[0] * D[1] * D[2], box = new Int32Array(n * 6); let total = 0;
      for (let t = 0; t < n; t++) {
        const b = 9 * t; let vol = 1;
        for (let a = 0; a < 3; a++) {
          const x0 = Math.min(T[b + a], T[b + 3 + a], T[b + 6 + a]), x1 = Math.max(T[b + a], T[b + 3 + a], T[b + 6 + a]);
          const i0 = clamp(Math.floor((x0 - mn[a]) / h[a]), 0, D[a] - 1), i1 = clamp(Math.floor((x1 - mn[a]) / h[a]), 0, D[a] - 1);
          box[6 * t + a] = i0; box[6 * t + 3 + a] = i1; vol *= i1 - i0 + 1;
        }
        total += vol;
      }
      if (total > 2.5e7 && tries < 3) { want /= 4; continue; }
      start = new Int32Array(NC + 1);
      for (let t = 0; t < n; t++) { const o = 6 * t; for (let k = box[o + 2]; k <= box[o + 5]; k++) for (let j = box[o + 1]; j <= box[o + 4]; j++) for (let i = box[o]; i <= box[o + 3]; i++) start[(k * D[1] + j) * D[0] + i + 1]++; }
      for (let c = 0; c < NC; c++) start[c + 1] += start[c];
      items = new Int32Array(start[NC]); const fill = start.slice(0, NC);
      for (let t = 0; t < n; t++) { const o = 6 * t; for (let k = box[o + 2]; k <= box[o + 5]; k++) for (let j = box[o + 1]; j <= box[o + 4]; j++) for (let i = box[o]; i <= box[o + 3]; i++) items[fill[(k * D[1] + j) * D[0] + i]++] = t; }
      break;
    }
    const N = new Float32Array(n * 3), AR = new Float32Array(n);
    for (let t = 0; t < n; t++) {
      const b = 9 * t, ux = T[b + 3] - T[b], uy = T[b + 4] - T[b + 1], uz = T[b + 5] - T[b + 2], vx = T[b + 6] - T[b], vy = T[b + 7] - T[b + 1], vz = T[b + 8] - T[b + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
      AR[t] = l / 2; if (l > 0) { N[3 * t] = nx / l; N[3 * t + 1] = ny / l; N[3 * t + 2] = nz / l; } else N[3 * t + 2] = 1;
    }
    const stamp = new Int32Array(n); let qid = 0;
    const cell = (i, j, k) => (k * D[1] + j) * D[0] + i;
    const cellOf = (x, a) => clamp(Math.floor((x - mn[a]) / h[a]), 0, D[a] - 1);
    function raycast(ox, oy, oz, dx, dy, dz, tMax) {
      const O = [ox, oy, oz], Dd = [dx, dy, dz]; let t0 = 0, t1 = tMax;
      for (let a = 0; a < 3; a++) {
        if (Math.abs(Dd[a]) < 1e-15) { if (O[a] < mn[a] || O[a] > mx[a]) return null; continue; }
        let ta = (mn[a] - O[a]) / Dd[a], tb = (mx[a] - O[a]) / Dd[a]; if (ta > tb) { const s = ta; ta = tb; tb = s; }
        if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) return null;
      }
      const c = [0, 0, 0], step = [0, 0, 0], tn = [0, 0, 0], td = [0, 0, 0];
      for (let a = 0; a < 3; a++) {
        c[a] = cellOf(O[a] + Dd[a] * t0, a);
        if (Dd[a] > 1e-15) { step[a] = 1; tn[a] = (mn[a] + (c[a] + 1) * h[a] - O[a]) / Dd[a]; td[a] = h[a] / Dd[a]; }
        else if (Dd[a] < -1e-15) { step[a] = -1; tn[a] = (mn[a] + c[a] * h[a] - O[a]) / Dd[a]; td[a] = -h[a] / Dd[a]; }
        else { tn[a] = Infinity; td[a] = Infinity; }
      }
      qid++; let best = Infinity, bt = -1;
      for (let guard = 0; guard < 4096; guard++) {
        const ci = cell(c[0], c[1], c[2]);
        for (let q = start[ci], e = start[ci + 1]; q < e; q++) {
          const t = items[q]; if (stamp[t] === qid) continue; stamp[t] = qid;
          const s = rayTri(ox, oy, oz, dx, dy, dz, T, 9 * t); if (s >= 0 && s < best && s <= tMax) { best = s; bt = t; }
        }
        const a = tn[0] < tn[1] ? (tn[0] < tn[2] ? 0 : 2) : (tn[1] < tn[2] ? 1 : 2);
        if (best <= tn[a] || tn[a] > t1) break;
        c[a] += step[a]; if (c[a] < 0 || c[a] >= D[a]) break;
        tn[a] += td[a];
      }
      return bt < 0 ? null : { t: best, tri: bt };
    }
    const hmin = Math.min(h[0], h[1], h[2]), RMAX = Math.max(D[0], D[1], D[2]);
    function closest(px, py, pz, out) {
      const c0 = [cellOf(px, 0), cellOf(py, 1), cellOf(pz, 2)]; qid++;
      let best = Infinity, bt = -1, bx = px, by = py, bz = pz;
      const test = ci => {
        for (let q = start[ci], e = start[ci + 1]; q < e; q++) {
          const t = items[q]; if (stamp[t] === qid) continue; stamp[t] = qid;
          cpTri(px, py, pz, T, 9 * t); const d = (cpx - px) ** 2 + (cpy - py) ** 2 + (cpz - pz) ** 2;
          if (d < best) { best = d; bt = t; bx = cpx; by = cpy; bz = cpz; }
        }
      };
      for (let r = 0; r <= RMAX; r++) {
        const k0 = c0[2] - r, k1 = c0[2] + r, j0 = c0[1] - r, j1 = c0[1] + r, i0 = c0[0] - r, i1 = c0[0] + r;
        for (let k = Math.max(0, k0); k <= Math.min(D[2] - 1, k1); k++) for (let j = Math.max(0, j0); j <= Math.min(D[1] - 1, j1); j++) {
          if (k === k0 || k === k1 || j === j0 || j === j1) { for (let i = Math.max(0, i0); i <= Math.min(D[0] - 1, i1); i++) test(cell(i, j, k)); }
          else { if (i0 >= 0) test(cell(i0, j, k)); if (i1 < D[0] && i1 !== i0) test(cell(i1, j, k)); }
        }
        if (bt >= 0 && best <= (r * hmin) ** 2) break;
        if (k0 <= 0 && j0 <= 0 && i0 <= 0 && k1 >= D[2] - 1 && j1 >= D[1] - 1 && i1 >= D[0] - 1) break;
      }
      if (out) out.set(bx, by, bz);
      return bt;
    }
    /* area-weighted normal of the triangles whose centres lie within rad of p */
    function normalNear(p, rad, out) {
      const lo = [cellOf(p.x - rad, 0), cellOf(p.y - rad, 1), cellOf(p.z - rad, 2)], hi = [cellOf(p.x + rad, 0), cellOf(p.y + rad, 1), cellOf(p.z + rad, 2)];
      if ((hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1) > 600) return null;
      qid++; let nx = 0, ny = 0, nz = 0; const r2 = rad * rad;
      for (let k = lo[2]; k <= hi[2]; k++) for (let j = lo[1]; j <= hi[1]; j++) for (let i = lo[0]; i <= hi[0]; i++) {
        const ci = cell(i, j, k);
        for (let q = start[ci], e = start[ci + 1]; q < e; q++) {
          const t = items[q]; if (stamp[t] === qid) continue; stamp[t] = qid; const b = 9 * t;
          const x = (T[b] + T[b + 3] + T[b + 6]) / 3 - p.x, y = (T[b + 1] + T[b + 4] + T[b + 7]) / 3 - p.y, z = (T[b + 2] + T[b + 5] + T[b + 8]) / 3 - p.z;
          if (x * x + y * y + z * z > r2) continue;
          nx += N[3 * t] * AR[t]; ny += N[3 * t + 1] * AR[t]; nz += N[3 * t + 2] * AR[t];
        }
      }
      const l = Math.hypot(nx, ny, nz); if (l < 1e-12) return null;
      return out.set(nx / l, ny / l, nz / l);
    }
    return { n, T, N, raycast, closest, normalNear, R: Math.hypot(ext[0], ext[1], ext[2]) / 2, center: new V3((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2) };
  }

  /* ---------- references ---------- */
  const isRetopoMesh = o => !!(o && o.geometry && o.geometry.userData && o.geometry.userData.pjRetopo);
  const meshOK = o => !!(o && o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position && o.geometry.attributes.position.count);
  const candidates = () => C.objs.filter(o => meshOK(o) && o.visible && o !== target && !isRetopoMesh(o));
  function ensureIds() { try { window.PJ && window.PJ.SceneService && window.PJ.SceneService.ensureIds(); } catch (e) { /* ids optional */ } }
  function ensureGrid() {
    refs = refAll ? candidates() : refs.filter(o => C.objs.includes(o) && meshOK(o));
    if (!refs.length) { grid = null; gridSig = ''; return null; }
    const sig = refs.map(o => { o.updateMatrixWorld(true); const g = o.geometry, p = g.attributes.position; return g.uuid + ':' + p.version + ':' + p.count + ':' + o.matrixWorld.elements.map(x => x.toFixed(5)).join(','); }).join('|');
    if (grid && sig === gridSig) return grid;
    grid = makeGrid(collectTris(refs)); gridSig = sig;
    if (grid) { refR = grid.R || 1; refC.copy(grid.center); }
    return grid;
  }
  function project(p) { const g = ensureGrid(); if (g) g.closest(p.x, p.y, p.z, p); return p; }
  function setRay(cx, cy) {
    const r = C.cv.getBoundingClientRect();
    C.ray.setFromCamera({ x: (cx - r.left) / r.width * 2 - 1, y: -((cy - r.top) / r.height) * 2 + 1 }, C.cam);
    return C.ray.ray;
  }
  /* snap off: a point on the plane facing the camera through the last point placed (or the reference centre) */
  function freeAt(cx, cy) {
    const last = chain.length ? chain[chain.length - 1] : null;
    const anchor = last ? (last.i !== undefined ? V[last.i] : last.p) : V.length ? V[V.length - 1] : refC;
    const ray = setRay(cx, cy), d = camDir(), den = ray.direction.dot(d); if (Math.abs(den) < 1e-6) return null;
    const t = _p.copy(anchor).sub(ray.origin).dot(d) / den; if (!(t > 0)) return null;
    return { point: ray.origin.clone().addScaledVector(ray.direction, t), normal: d.clone().negate(), t };
  }
  function hitAt(cx, cy) {
    const g = ensureGrid(); if (!g) return null;
    const ray = setRay(cx, cy), o = ray.origin, d = ray.direction, h = g.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 1e9);
    if (!h) return null;
    const n = new V3(g.N[3 * h.tri], g.N[3 * h.tri + 1], g.N[3 * h.tri + 2]); if (n.dot(d) > 0) n.negate();
    return { point: new V3(o.x + d.x * h.t, o.y + d.y * h.t, o.z + d.z * h.t), normal: n, t: h.t };
  }
  /* a point can be seen when the surface does not cover it from the camera */
  function seen(p, slack) {
    const g = grid; if (!g) return true;
    const o = camPos(), d = _b.copy(p).sub(o), L = d.length(); if (L < 1e-9) return true; d.divideScalar(L);
    const h = g.raycast(o.x, o.y, o.z, d.x, d.y, d.z, L * 2);
    return !h || h.t >= L - (L * .012 + refR * .002 + (slack || 0));
  }
  function surfaceNormal(p) {
    const g = ensureGrid(), n = new V3(0, 1, 0); if (!g) return n;
    if (!g.normalNear(p, Math.max(avgEdge * .75, refR * .01), n)) { const q = p.clone(), t = g.closest(p.x, p.y, p.z, q); if (t >= 0) n.set(g.N[3 * t], g.N[3 * t + 1], g.N[3 * t + 2]); }
    if (n.dot(_c.copy(camPos()).sub(p)) < 0) n.negate();
    return n;
  }

  /* ---------- mirror ---------- */
  const seamEps = () => refR * 1e-6 + 1e-9;
  const onSeam = p => M.on && Math.abs(p.x - M.x) <= seamEps();
  function snapSeam(p) { if (M.on && Math.abs(p.x - M.x) <= refR * .012) p.x = M.x; return p; }

  /* ---------- topology ---------- */
  function topo() {
    if (TOPO) return TOPO;
    const nV = V.length, E = new Map(), VF = Array.from({ length: nV }, () => []);
    F.forEach((f, fi) => { for (let k = 0; k < f.length; k++) { const a = f[k], b = f[(k + 1) % f.length], key = ek(a, b); let e = E.get(key); if (!e) E.set(key, e = { a: Math.min(a, b), b: Math.max(a, b), f: [] }); e.f.push(fi); VF[a].push(fi); } });
    const nb = Array.from({ length: nV }, () => []), bnd = new Uint8Array(nV), bnb = Array.from({ length: nV }, () => []);
    E.forEach(e => {
      nb[e.a].push(e.b); nb[e.b].push(e.a);
      e.seam = M.on && onSeam(V[e.a]) && onSeam(V[e.b]);
      e.open = e.f.length === 1 && !e.seam;
      if (e.open) { bnd[e.a] = bnd[e.b] = 1; bnb[e.a].push(e.b); bnb[e.b].push(e.a); }
    });
    return (TOPO = { E, VF, nb, bnd, bnb });
  }
  const faceKey = f => f.slice().sort((a, b) => a - b).join(',');
  /* add a face, oriented to agree with its neighbours (or to face the camera); returns null or a reason */
  function addFace(idx) {
    idx = idx.filter((v, k) => idx.indexOf(v) === k);
    if (idx.length < 3) return 'A face needs three different points';
    const T = topo(), key = faceKey(idx);
    if (idx[0] < T.VF.length && T.VF[idx[0]].some(fi => F[fi].length === idx.length && faceKey(F[fi]) === key)) return 'That face is already there';
    let same = 0, opp = 0;
    for (let k = 0; k < idx.length; k++) {
      const a = idx[k], b = idx[(k + 1) % idx.length], e = T.E.get(ek(a, b));
      if (!e) continue;
      if (e.f.length >= 2) return 'That edge already joins two faces';
      const f = F[e.f[0]], i = f.indexOf(a);
      if (f[(i + 1) % f.length] === b) same++; else opp++;
    }
    if (same > opp) idx.reverse();
    else if (!same && !opp) { const pts = idx.map(i => V[i]), n = newell(pts, _a); if (n.dot(_b.copy(camPos()).sub(centroid(pts))) < 0) idx.reverse(); }
    F.push(idx); bump();
    return null;
  }
  function compact() {
    const used = new Uint8Array(V.length); F.forEach(f => f.forEach(i => { used[i] = 1; }));
    const map = new Int32Array(V.length).fill(-1), NV = [];
    V.forEach((v, i) => { if (used[i]) { map[i] = NV.length; NV.push(v); } });
    V = NV; F = F.map(f => f.map(i => map[i]));
    chain = chain.map(c => (c.i === undefined ? c : map[c.i] >= 0 ? { i: map[c.i] } : null)).filter(Boolean);
    bump(); return map;
  }
  const addV = p => { V.push(p.clone()); bump(); return V.length - 1; };

  /* ---------- bake: authored half plus its mirror ---------- */
  function bake() {
    const nA = V.length, P = new Float32Array((M.on ? 2 : 1) * nA * 3); let k = nA;
    for (let i = 0; i < nA; i++) { P[3 * i] = V[i].x; P[3 * i + 1] = V[i].y; P[3 * i + 2] = V[i].z; }
    const faces = F.map(f => f.slice()); let map = null;
    if (M.on) {
      map = new Int32Array(nA);
      for (let i = 0; i < nA; i++) { if (onSeam(V[i])) map[i] = i; else { map[i] = k; P[3 * k] = 2 * M.x - V[i].x; P[3 * k + 1] = V[i].y; P[3 * k + 2] = V[i].z; k++; } }
      F.forEach(f => { if (!f.every(i => map[i] === i)) faces.push(f.map(i => map[i]).reverse()); });
    }
    return { P: P.subarray(0, k * 3), faces, nA, map };
  }
  function vertexNormals(P, faces) {
    const N = new Float32Array(P.length);
    for (const f of faces) {
      let nx = 0, ny = 0, nz = 0;
      for (let q = 0; q < f.length; q++) { const a = 3 * f[q], b = 3 * f[(q + 1) % f.length]; nx += (P[a + 1] - P[b + 1]) * (P[a + 2] + P[b + 2]); ny += (P[a + 2] - P[b + 2]) * (P[a] + P[b]); nz += (P[a] - P[b]) * (P[a + 1] + P[b + 1]); }
      for (const i of f) { N[3 * i] += nx; N[3 * i + 1] += ny; N[3 * i + 2] += nz; }
    }
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
    return N;
  }
  /* quads split along the longer diagonal, so edit mode (which pairs triangles across their longest edge) finds them again */
  function triangulate(P, faces, out) {
    const I = out || [], d2 = (a, b) => (P[3 * a] - P[3 * b]) ** 2 + (P[3 * a + 1] - P[3 * b + 1]) ** 2 + (P[3 * a + 2] - P[3 * b + 2]) ** 2;
    for (const f of faces) {
      if (f.length === 3) I.push(f[0], f[1], f[2]);
      else if (f.length === 4) { const [a, b, c, d] = f; if (d2(a, c) >= d2(b, d)) I.push(a, b, c, a, c, d); else I.push(b, c, d, b, d, a); }
      else for (let q = 1; q + 1 < f.length; q++) I.push(f[0], f[q], f[q + 1]);
    }
    return I;
  }
  function sigOf(a) { let h = 2166136261 >>> 0; for (let i = 0; i < a.length; i++) h = Math.imul(h ^ (Math.round(a[i] * 1e4) | 0), 16777619) >>> 0; return h + ':' + a.length; }
  const flatten = faces => { const o = []; faces.forEach(f => o.push(f.length, ...f)); return o; };
  const unflatten = a => { const o = []; for (let i = 0; i < a.length;) { const n = a[i++] | 0; if (n < 3 || i + n > a.length) break; o.push(a.slice(i, i + n)); i += n; } return o; };
  /* a small lift off the surface, so the finished mesh does not fight the reference for the same pixels */
  const offsetAmount = () => refR * .0025;
  function geometryFrom(b, inv) {
    const P = b.P, nV = P.length / 3, N = vertexNormals(P, b.faces), off = offsetAmount(), L = new Float32Array(nV * 3), v = new V3();
    for (let i = 0; i < nV; i++) { v.set(P[3 * i] + N[3 * i] * off, P[3 * i + 1] + N[3 * i + 1] * off, P[3 * i + 2] + N[3 * i + 2] * off); if (inv) v.applyMatrix4(inv); L[3 * i] = v.x; L[3 * i + 1] = v.y; L[3 * i + 2] = v.z; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(L, 3));
    g.setIndex(triangulate(P, b.faces));
    g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
    ensureIds();
    g.userData = { pjRetopo: { v: 1, nA: b.nA, faces: flatten(F), mirror: M.on ? M.x : null, off, sig: sigOf(L), refs: refAll ? [] : refs.map(o => o.userData && o.userData.id).filter(Boolean), all: refAll } };
    return g;
  }
  /* Read a mesh back into quads. Ours (checksum matches): exact. Anything else: weld, then pair triangles across their longest edge. */
  function readTarget(t) {
    V = []; F = []; chain = []; resetRing(); bridgeA = null; bump();
    const g = t && t.geometry, pa = g && g.attributes && g.attributes.position;
    if (!pa || !pa.count) return;
    t.updateMatrixWorld(true);
    const mw = t.matrixWorld, nm = new THREE.Matrix3().getNormalMatrix(mw), v = new V3(), nv = new V3();
    const meta = g.userData && g.userData.pjRetopo;
    if (meta && meta.v === 1 && meta.sig === sigOf(pa.array) && Array.isArray(meta.faces) && meta.nA > 0 && meta.nA <= pa.count) {
      const na = g.attributes.normal;
      for (let i = 0; i < meta.nA; i++) {
        v.fromBufferAttribute(pa, i).applyMatrix4(mw);
        if (na && meta.off) { nv.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); v.addScaledVector(nv, -meta.off); }
        V.push(v.clone());
      }
      F = unflatten(meta.faces).filter(f => f.every(i => i >= 0 && i < meta.nA));
      M.on = meta.mirror !== null && meta.mirror !== undefined; if (M.on) M.x = meta.mirror;
      bump(); return;
    }
    const q = Math.max(1e-7, (g.boundingSphere ? g.boundingSphere.radius : 1) * 1e-6), map = new Int32Array(pa.count), key = new Map();
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i).applyMatrix4(mw);
      const k = Math.round(v.x / q) + ',' + Math.round(v.y / q) + ',' + Math.round(v.z / q);
      let j = key.get(k); if (j === undefined) { j = V.length; key.set(k, j); V.push(v.clone()); } map[i] = j;
    }
    const idx = g.index ? g.index.array : null, cnt = idx ? g.index.count : pa.count, tris = [];
    for (let i = 0; i + 2 < cnt; i += 3) { const a = map[idx ? idx[i] : i], b = map[idx ? idx[i + 1] : i + 1], c = map[idx ? idx[i + 2] : i + 2]; if (a !== b && b !== c && a !== c) tris.push([a, b, c]); }
    F = pairTriangles(tris); M.on = false; compact();
  }
  function pairTriangles(tris) {
    const d2 = (a, b) => V[a].distanceToSquared(V[b]), E = new Map();
    tris.forEach((t, i) => { for (let k = 0; k < 3; k++) { const key = ek(t[k], t[(k + 1) % 3]); let l = E.get(key); if (!l) E.set(key, l = []); l.push(i); } });
    const lg = t => { let b = 0, bl = -1; for (let k = 0; k < 3; k++) { const l = d2(t[k], t[(k + 1) % 3]); if (l > bl) { bl = l; b = k; } } return b; };
    const pair = new Int32Array(tris.length).fill(-1);
    tris.forEach((t, i) => {
      if (pair[i] >= 0) return; const k = lg(t), key = ek(t[k], t[(k + 1) % 3]), l = E.get(key); if (!l || l.length !== 2) return;
      const j = l[0] === i ? l[1] : l[0]; if (pair[j] >= 0) return; const u = tris[j], kj = lg(u); if (ek(u[kj], u[(kj + 1) % 3]) !== key) return;
      pair[i] = j; pair[j] = i;
    });
    const out = [], done = new Uint8Array(tris.length);
    tris.forEach((t, i) => {
      if (done[i]) return; done[i] = 1; const j = pair[i]; if (j < 0) { out.push(t.slice()); return; } done[j] = 1;
      out.push(quadOf(t, tris[j]));
    });
    return out;
  }
  /* two consistently wound triangles sharing an edge, as one quad in the same winding */
  function quadOf(t1, t2) {
    for (let k = 0; k < 3; k++) {
      const p = t1[k], q = t1[(k + 1) % 3];
      if (t2.includes(p) && t2.includes(q)) { const r = t1[(k + 2) % 3], w = t2.find(x => x !== p && x !== q); return [q, r, p, w]; }
    }
    return t1.slice();
  }

  /* ---------- the mesh object ---------- */
  function hideObj(o) { if (!o) return; o.layers.disable(0); o.userData.aoSkip = true; hidden.add(o); }
  function unhideAll() { hidden.forEach(o => { o.layers.enable(0); delete o.userData.aoSkip; }); hidden.clear(); }
  function autosave() { try { if (typeof window.scheduleProjectAutosave === 'function') window.scheduleProjectAutosave(); } catch (e) { /* optional */ } }
  function baseName() { return refAll ? 'Scene' : (refs[0] && refs[0].name) || 'Mesh'; }
  function dropTarget() {
    const t = target; if (!t) return;
    const i = C.objs.indexOf(t); if (i >= 0) C.objs.splice(i, 1);
    C.scene.remove(t); target = null;
    if (C.sel === t) C.select(null); else C.drawScene();
  }
  function writeTarget(label) {
    const b = bake();
    if (!b.faces.length) { if (target) { C.pushHistory(label); dropTarget(); syncedGeo = null; } return; }
    if (!target) {
      const geo = geometryFrom(b, null);
      const t = C.add('Retopo', { geo, name: freshName(), p: [0, 0, 0], quiet: true, color: 0xc9ced8 });
      target = lastTarget = t; hideObj(t); syncedGeo = t.geometry; C.drawScene();
    } else {
      target.updateMatrixWorld(true);
      const id = target.matrixWorld.equals(new THREE.Matrix4()), geo = geometryFrom(b, id ? null : target.matrixWorld.clone().invert());
      C.pushHistory(label);
      const old = target.geometry; target.geometry = geo; if (old) old.dispose();
      delete target.userData.sc; target.userData.modSig = null; syncedGeo = geo;
    }
    autosave();
  }
  function freshName() {
    const base = baseName() + ' retopo', n = C.objs.filter(o => o.name === base || o.name.startsWith(base + ' ')).length;
    return n ? base + ' ' + (n + 1) : base;
  }
  /* Finish this object and start another: the finished one stays in the scene as an ordinary mesh. */
  function newObject(quiet) {
    if (target && C.objs.includes(target)) { target.layers.enable(0); delete target.userData.aoSkip; hidden.delete(target); }
    const had = !!target;
    target = null; lastTarget = null; syncedGeo = null; V = []; F = []; chain = []; resetRing(); bridgeA = null; bump(); rebuild(); paintChain(); paintUI();
    if (!quiet) C.toast(had ? 'New piece: the last one is kept. Your next face starts a fresh one.' : 'Your next face starts a fresh piece.');
  }
  /* Join this reference's retopo objects (or every one when All visible is on) into a single mesh. */
  function joinAll() {
    const ids = refs.map(o => o.userData && o.userData.id).filter(Boolean);
    const L = C.objs.filter(o => isRetopoMesh(o) && (refAll || (o.geometry.userData.pjRetopo.refs || []).some(id => ids.includes(id))));
    if (L.length < 2) { C.toast('You need two or more pieces to join. Use New piece to start another.'); return; }
    const J = window.PJSelect; if (!J || !J.join) { C.toast('Join did not load'); return; }
    L.forEach(o => { o.layers.enable(0); delete o.userData.aoSkip; hidden.delete(o); });
    target = null; lastTarget = null; syncedGeo = null; V = []; F = []; chain = []; bump();
    const m = J.join(L, true);
    if (m) { C.toast('Joined ' + L.length + ' pieces into ' + m.name); autosave(); }
    rebuild(); paintUI();
  }
  function adopt(t) { target = lastTarget = t; hideObj(t); readTarget(t); syncedGeo = t.geometry; }
  function findTargetFor(ref) {
    const id = ref && ref.userData && ref.userData.id; if (!id) return null;
    const hits = C.objs.filter(o => isRetopoMesh(o) && (o.geometry.userData.pjRetopo.refs || []).includes(id));
    return hits.length ? hits[hits.length - 1] : null;
  }
  /* one undo step per change: mutate() edits V/F (return false to back out), then the mesh object is rewritten */
  function commit(label, mutate) {
    const kv = V.map(v => v.clone()), kf = F.map(f => f.slice()), km = { on: M.on, x: M.x }, kc = chain.slice();
    let ok = false;
    try { ok = mutate() !== false; } catch (err) { console.warn('pj-retopo', err); ok = false; }
    if (!ok) { V = kv; F = kf; M.on = km.on; M.x = km.x; chain = kc; bump(); rebuild(); return false; }
    bump(); writeTarget(label); rebuild(); paintUI(); return true;
  }
  function finishLive(label) { bump(); writeTarget(label); rebuild(); paintUI(); }

  /* ---------- overlays ---------- */
  const lin = hex => new THREE.Color(hex).convertSRGBToLinear();
  const rgb = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
  const COL = { inner: rgb(0xdfe9ff), open: rgb(0xff8a3d), ghost: rgb(0x7f9ec4), chain: rgb(0xff8a3d), hover: rgb(0xffd166), del: rgb(0xff5a5a), ring: rgb(0xffd166) };
  const PULL = 'if (projectionMatrix[2][3] != 0.0) { float pjd = max(-mvPosition.z, 1e-4); mvPosition.xyz *= 1.0 - min(.5, uRel + uAbs / pjd); } else { mvPosition.z += uAbs + uRel * 10.0; }';
  function pull(mat, rel) {
    const U = { uRel: { value: rel }, uAbs: { value: 0 } }; mat.userData.U = U;
    mat.onBeforeCompile = sh => {
      sh.uniforms.uRel = U.uRel; sh.uniforms.uAbs = U.uAbs;
      sh.vertexShader = 'uniform float uRel;\nuniform float uAbs;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + PULL + '\ngl_Position = projectionMatrix * mvPosition;');
    };
    mat.customProgramCacheKey = () => 'pjRetopoPull';
    return U;
  }
  const LINE_VS = [
    'uniform vec2 uRes;', 'uniform float uW;', 'uniform float uRel;', 'uniform float uAbs;',
    'attribute vec3 pb;', 'attribute vec2 side;', 'attribute vec3 col;', 'varying vec3 vC;',
    'vec4 pjPull(vec4 mv) {',
    '  if (projectionMatrix[2][3] != 0.0) { float d = max(-mv.z, 1e-4); mv.xyz *= 1.0 - min(.5, uRel + uAbs / d); }',
    '  else mv.z += uAbs + uRel * 10.0;',
    '  return mv;',
    '}',
    'void main() {',
    '  vC = col;',
    '  vec4 a = modelViewMatrix * vec4(position, 1.0), b = modelViewMatrix * vec4(pb, 1.0);',
    '  if (projectionMatrix[2][3] != 0.0) {',
    '    float zc = -1.02 * projectionMatrix[3][2] / (projectionMatrix[2][2] - 1.0);',
    '    if (a.z > zc && b.z > zc) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }',
    '    if (a.z > zc) a = mix(a, b, (zc - a.z) / (b.z - a.z));',
    '    else if (b.z > zc) b = mix(b, a, (zc - b.z) / (a.z - b.z));',
    '  }',
    '  a = pjPull(a); b = pjPull(b);',
    '  vec4 A = projectionMatrix * a, Q = projectionMatrix * b;',
    '  vec2 d = (Q.xy / Q.w - A.xy / A.w) * uRes;',
    '  float l = length(d);',
    '  d = l > 1e-5 ? d / l : vec2(1.0, 0.0);',
    '  vec4 P = side.x < .5 ? A : Q;',
    '  P.xy += vec2(-d.y, d.x) * side.y * uW / uRes * P.w;',
    '  gl_Position = P;',
    '}'
  ].join('\n');
  const LINE_FS = 'varying vec3 vC;\nvoid main() { gl_FragColor = vec4(vC, 1.0); }';
  function tag(o) { o.userData.keep = 1; o.userData.pjHelper = 1; o.userData.aoSkip = 1; o.raycast = () => {}; o.frustumCulled = false; o.castShadow = o.receiveShadow = false; return o; }
  /* screen-space thick lines: each segment is a quad widened in the vertex shader (WebGL lines are one pixel wide) */
  function lineSet(width, rel, order) {
    const U = { uRes: { value: new THREE.Vector2(1, 1) }, uW: { value: width }, uRel: { value: rel }, uAbs: { value: 0 } };
    const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: LINE_VS, fragmentShader: LINE_FS, side: THREE.DoubleSide, depthTest: true, depthWrite: false });
    const obj = tag(new THREE.Mesh(new THREE.BufferGeometry(), mat)); obj.renderOrder = order || 12; obj.visible = false;
    const vs = new THREE.Vector2();
    obj.onBeforeRender = r => { r.getDrawingBufferSize(vs); U.uRes.value.copy(vs); U.uW.value = width * r.getPixelRatio(); };
    let cap = 0;
    return {
      obj, U, set(seg, col) {
        const ns = Math.floor(seg.length / 6);
        if (ns > cap || !cap) {
          cap = Math.max(32, Math.ceil(ns * 1.5)); obj.geometry.dispose();
          const g = new THREE.BufferGeometry(), mk = n => new THREE.BufferAttribute(new Float32Array(cap * 4 * n), n).setUsage(THREE.DynamicDrawUsage);
          g.setAttribute('position', mk(3)); g.setAttribute('pb', mk(3)); g.setAttribute('col', mk(3));
          const sd = new Float32Array(cap * 8), ix = new (cap * 4 > 65535 ? Uint32Array : Uint16Array)(cap * 6);
          for (let s = 0; s < cap; s++) { sd.set([0, -1, 0, 1, 1, -1, 1, 1], 8 * s); const o = 4 * s; ix.set([o, o + 2, o + 1, o + 1, o + 2, o + 3], 6 * s); }
          g.setAttribute('side', new THREE.BufferAttribute(sd, 2)); g.setIndex(new THREE.BufferAttribute(ix, 1));
          obj.geometry = g;
        }
        const g = obj.geometry, PA = g.attributes.position.array, PB = g.attributes.pb.array, CL = g.attributes.col.array, one = col.length === 3;
        for (let s = 0; s < ns; s++) for (let q = 0; q < 4; q++) {
          const o = (4 * s + q) * 3, c = one ? 0 : 3 * s;
          PA[o] = seg[6 * s]; PA[o + 1] = seg[6 * s + 1]; PA[o + 2] = seg[6 * s + 2];
          PB[o] = seg[6 * s + 3]; PB[o + 1] = seg[6 * s + 4]; PB[o + 2] = seg[6 * s + 5];
          CL[o] = col[c]; CL[o + 1] = col[c + 1]; CL[o + 2] = col[c + 2];
        }
        g.attributes.position.needsUpdate = g.attributes.pb.needsUpdate = g.attributes.col.needsUpdate = true;
        g.setDrawRange(0, ns * 6); obj.visible = ns > 0;
      }
    };
  }
  let DISC = null;
  function disc() {
    if (DISC) return DISC;
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#17162a'; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill();
    x.fillStyle = '#ffffff'; x.beginPath(); x.arc(32, 32, 20, 0, 7); x.fill();
    DISC = new THREE.CanvasTexture(c); DISC.encoding = THREE.sRGBEncoding; DISC.minFilter = THREE.LinearFilter; DISC.generateMipmaps = false;
    return DISC;
  }
  function pointSet(size, rel, order) {
    const mat = new THREE.PointsMaterial({ size, sizeAttenuation: false, map: disc(), alphaTest: .5, vertexColors: true, depthWrite: false, fog: false });
    const U = pull(mat, rel), obj = tag(new THREE.Points(new THREE.BufferGeometry(), mat)); obj.renderOrder = order || 14; obj.visible = false;
    let cap = 0;
    return {
      obj, U, set(pos, col) {
        const n = Math.floor(pos.length / 3);
        if (n > cap || !cap) {
          cap = Math.max(16, Math.ceil(n * 1.5)); obj.geometry.dispose(); const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage));
          g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage)); obj.geometry = g;
        }
        const g = obj.geometry, P = g.attributes.position.array, K = g.attributes.color.array;
        for (let i = 0; i < n * 3; i++) P[i] = pos[i];
        for (let i = 0; i < n; i++) { const c = col.length === 3 ? 0 : 3 * i; K[3 * i] = col[c]; K[3 * i + 1] = col[c + 1]; K[3 * i + 2] = col[c + 2]; }
        g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true; g.setDrawRange(0, n); obj.visible = n > 0;
      }
    };
  }
  function faceSet(hex, opacity, rel, order) {
    const mat = new THREE.MeshBasicMaterial({ color: lin(hex), transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const U = pull(mat, rel), obj = tag(new THREE.Mesh(new THREE.BufferGeometry(), mat)); obj.renderOrder = order || 10; obj.visible = false;
    let cap = 0;
    return {
      obj, U, mat, set(tri) {
        const n = Math.floor(tri.length / 3);
        if (n > cap || !cap) { cap = Math.max(48, Math.ceil(n * 1.5)); obj.geometry.dispose(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage)); obj.geometry = g; }
        const g = obj.geometry, P = g.attributes.position.array; for (let i = 0; i < n * 3; i++) P[i] = tri[i];
        g.attributes.position.needsUpdate = true; g.setDrawRange(0, n); obj.visible = n > 0;
      }
    };
  }
  const PCOL = { vert: [1, 1, 1], dot: lin(0xff8a3d).toArray(), pick: lin(0xffd166).toArray(), del: lin(0xff5a5a).toArray(), ghost: lin(0xbfd2ea).toArray() };
  function makeOverlays() {
    const grp = tag(new THREE.Group()); grp.name = 'PJ retopology overlay';
    const o = {
      grp,
      faces: faceSet(0x5aa8ff, .2, .002, 10), gfaces: faceSet(0x5aa8ff, .09, .002, 10),
      inner: lineSet(1.5, .0025, 12), ghost: lineSet(1.2, .0025, 11), open: lineSet(2.6, .0025, 13),
      verts: pointSet(8, .003, 14), chainL: lineSet(2.2, .003, 15), dots: pointSet(12, .0035, 16),
      hl: lineSet(2.4, .003, 17), hf: faceSet(0xffd166, .3, .0025, 10), hp: pointSet(15, .004, 18),
      ct: faceSet(0xff3b3b, .55, .0022, 10), cs: faceSet(0xffb020, .5, .0022, 10), cf: faceSet(0xe040fb, .6, .0022, 10)
    };
    ['faces', 'gfaces', 'ct', 'cs', 'cf', 'inner', 'ghost', 'open', 'verts', 'chainL', 'dots', 'hl', 'hf', 'hp'].forEach(k => grp.add(o[k].obj));
    return o;
  }
  /* how far overlays are drawn toward the camera: a little more than a straight edge sags under a curved surface */
  function setPull() {
    if (!OV) return;
    const e = avgEdge;
    [['faces', .12], ['gfaces', .12], ['inner', .14], ['ghost', .14], ['open', .15], ['verts', .17], ['chainL', .16], ['dots', .19], ['hl', .16], ['hf', .14], ['hp', .2], ['ct', .13], ['cs', .13], ['cf', .13]].forEach(([k, f]) => { OV[k].U.uAbs.value = f * e; });
  }
  function flat(list) { const o = new Float32Array(list.length * 3); list.forEach((v, i) => { o[3 * i] = v.x; o[3 * i + 1] = v.y; o[3 * i + 2] = v.z; }); return o; }
  function rebuild() {
    if (!OV) return;
    const T = topo(), b = bake(), P = b.P, N = vertexNormals(P, b.faces);
    VN = V.map((v, i) => new V3(N[3 * i], N[3 * i + 1], N[3 * i + 2]));
    const inner = [], open = [], ghost = []; let sum = 0, cnt = 0;
    T.E.forEach(e => {
      const A = V[e.a], Bv = V[e.b]; (e.open ? open : inner).push(A.x, A.y, A.z, Bv.x, Bv.y, Bv.z); sum += A.distanceTo(Bv); cnt++;
      if (M.on && !e.seam) { const ia = b.map[e.a], ib = b.map[e.b]; ghost.push(P[3 * ia], P[3 * ia + 1], P[3 * ia + 2], P[3 * ib], P[3 * ib + 1], P[3 * ib + 2]); }
    });
    avgEdge = cnt ? sum / cnt : Math.max(refR * .03, 1e-3);
    OV.inner.set(inner, COL.inner); OV.open.set(open, COL.open); OV.ghost.set(ghost, COL.ghost);
    const toTris = (faces) => { const I = triangulate(P, faces), out = new Float32Array(I.length * 3); I.forEach((i, k) => { out[3 * k] = P[3 * i]; out[3 * k + 1] = P[3 * i + 1]; out[3 * k + 2] = P[3 * i + 2]; }); return out; };
    OV.faces.set(toTris(b.faces.slice(0, F.length))); OV.gfaces.set(toTris(b.faces.slice(F.length)));
    OV.verts.obj.material.size = V.length > 2000 ? 4 : V.length > 700 ? 6 : 8;
    OV.verts.set(flat(V), PCOL.vert);
    setPull(); paintChain(); paintCheck();
    try { dispatchEvent(new Event('pjretopo:change')); } catch (e) { /* optional */ }
  }
  const chainPos = () => chain.map(c => (c.i !== undefined ? V[c.i] : c.p)).filter(Boolean);
  function paintChain(cursor) {
    if (!OV) return;
    let pos, close, seg = [];
    if (S.tool === 'contour') { const r = ringPos(); pos = r ? r.pos : []; close = !!(r && r.closed) && pos.length >= 3; cursor = null; }
    else if (S.tool === 'bridge' && bridgeA && bridgeA.v.every(i => V[i])) { pos = bridgeA.v.map(i => V[i]); close = bridgeA.closed; cursor = null; }
    else { pos = chainPos(); close = pos.length >= 3; }
    for (let k = 0; k + 1 < pos.length; k++) seg.push(pos[k].x, pos[k].y, pos[k].z, pos[k + 1].x, pos[k + 1].y, pos[k + 1].z);
    if (cursor && pos.length) { const l = pos[pos.length - 1]; seg.push(l.x, l.y, l.z, cursor.x, cursor.y, cursor.z); }
    if (close) { const l = pos[pos.length - 1], f = pos[0]; seg.push(l.x, l.y, l.z, f.x, f.y, f.z); }
    OV.chainL.set(seg, COL.chain); OV.dots.set(flat(pos), PCOL.dot);
  }
  function clearHover() { if (!OV) return; OV.hl.set([], COL.hover); OV.hf.set([]); OV.hp.set([], PCOL.pick); paintChain(); }
  function ringAt(h) {
    const R = brushWorld(h.point) / 2, n = h.normal, u = new V3().crossVectors(n, Math.abs(n.y) < .9 ? new V3(0, 1, 0) : new V3(1, 0, 0)).normalize(), w = new V3().crossVectors(n, u), pts = [];
    for (let k = 0; k < 48; k++) { const a = k / 48 * Math.PI * 2, p = h.point.clone().addScaledVector(u, Math.cos(a) * R).addScaledVector(w, Math.sin(a) * R); project(p); pts.push(p); }
    const seg = []; pts.forEach((p, k) => { const q = pts[(k + 1) % 48]; seg.push(p.x, p.y, p.z, q.x, q.y, q.z); });
    return seg;
  }

  /* ---------- picking ---------- */
  const _s = new V3();
  function screenOf(p, r) { _s.copy(p).project(C.cam); return _s.z < -1 || _s.z > 1 ? null : [(_s.x + 1) / 2 * r.width + r.left, (1 - _s.y) / 2 * r.height + r.top]; }
  function pickVertex(cx, cy, rad, skip) {
    const r = C.cv.getBoundingClientRect(), c = []; C.cam.updateMatrixWorld();
    for (let i = 0; i < V.length; i++) { if (skip && skip.includes(i)) continue; const s = screenOf(V[i], r); if (!s) continue; const d = (s[0] - cx) ** 2 + (s[1] - cy) ** 2; if (d <= rad * rad) c.push([d, i]); }
    c.sort((a, b) => a[0] - b[0]);
    for (const [, i] of c.slice(0, 8)) if (seen(V[i], avgEdge * .1)) return i;
    return -1;
  }
  function dotAt(cx, cy, rad) {
    const r = C.cv.getBoundingClientRect(); let best = -1, bd = rad * rad;
    chain.forEach((it, k) => { if (!it.p) return; const s = screenOf(it.p, r); if (!s) return; const d = (s[0] - cx) ** 2 + (s[1] - cy) ** 2; if (d <= bd) { bd = d; best = k; } });
    return best;
  }
  function pickEdge(cx, cy, rad, openOnly) {
    const r = C.cv.getBoundingClientRect(), T = topo(), c = []; C.cam.updateMatrixWorld();
    const S2 = V.map(v => screenOf(v, r));
    T.E.forEach((e, key) => {
      if (openOnly && !e.open) return; const a = S2[e.a], b = S2[e.b]; if (!a || !b) return;
      const d = segDist2(cx, cy, a[0], a[1], b[0], b[1]); if (d <= rad * rad) c.push([d, key, e]);
    });
    c.sort((a, b) => a[0] - b[0]);
    for (const [, key, e] of c.slice(0, 8)) { const m = _c.copy(V[e.a]).add(V[e.b]).multiplyScalar(.5); if (seen(m, V[e.a].distanceTo(V[e.b]) * .5)) return key; }
    return null;
  }
  function pickFace(cx, cy) {
    const ray = setRay(cx, cy), o = ray.origin.clone(), d = ray.direction.clone(); let best = Infinity, bf = -1;
    F.forEach((f, fi) => { for (let q = 1; q + 1 < f.length; q++) { const t = rayTriV(o, d, V[f[0]], V[f[q]], V[f[q + 1]]); if (t > 0 && t < best) { best = t; bf = fi; } } });
    if (bf < 0) return -1;
    const g = ensureGrid(), h = g && g.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 1e9);
    return h && best > h.t + avgEdge * .6 ? -1 : bf;
  }
  function snapIndex(p, skip, rad) {
    const r = C.cv.getBoundingClientRect(), s = screenOf(p, r); if (!s) return -1;
    return pickVertex(s[0], s[1], rad || 16, skip);
  }
  function edgeInfo(key) {
    const e = topo().E.get(key); if (!e) return null;
    const f = F[e.f[0]], i = f.indexOf(e.a);
    return { a: e.a, b: e.b, key, ab: f[(i + 1) % f.length] === e.b };
  }

  /* ---------- operations ---------- */
  const r2px = e => (e.pointerType === 'mouse' ? 12 : 22);
  function closeChain() {
    const pos = chainPos(); if (pos.length < 3) return false;
    let order = [0, 1, 2, 3].slice(0, pos.length);
    if (pos.length === 4) {
      /* any tap order: the cyclic order with the shortest outline never crosses itself */
      const per = o => o.reduce((s, i, k) => s + pos[i].distanceTo(pos[o[(k + 1) % 4]]), 0);
      order = [[0, 1, 2, 3], [0, 1, 3, 2], [0, 2, 1, 3]].sort((a, b) => per(a) - per(b))[0];
    }
    const items = order.map(k => chain[k]); let why = null;
    const ok = commit(items.length === 4 ? 'Topology: quad' : 'Topology: triangle', () => {
      const idx = items.map(it => (it.i !== undefined ? it.i : addV(snapSeam(it.p.clone()))));
      why = addFace(idx); return why === null;
    });
    if (ok) { chain = []; paintChain(); } else C.toast(why || 'That face could not be made');
    return ok;
  }
  function drawTap(pk) {
    if (pk.kind === 'dot') {
      if (pk.di === 0 && chain.length === 3) return closeChain();
      chain.splice(pk.di, 1);
    } else if (pk.kind === 'v') {
      const at = chain.findIndex(c => c.i === pk.vi);
      if (at === 0 && chain.length === 3) return closeChain();
      if (at >= 0) chain.splice(at, 1); else chain.push({ i: pk.vi });
    } else if (pk.kind === 'surf') chain.push({ p: snapSeam(pk.hit.point.clone()) });
    if (chain.length >= 4) closeChain();
    paintChain(); paintUI();
    return true;
  }
  function mergeVerts(from, to) {
    F = F.map(f => { const g = f.map(i => (i === from ? to : i)); return g.filter((v, k) => g[(k + 1) % g.length] !== v); })
      .filter(f => f.length >= 3 && new Set(f).size === f.length);
    const seenK = new Set(); F = F.filter(f => { const k = faceKey(f); if (seenK.has(k)) return false; seenK.add(k); return true; });
    compact();
  }
  function extendQuad(ed, hp) {
    const A = V[ed.a], Bv = V[ed.b], e = _a.copy(Bv).sub(A);
    const a2 = snapSeam(project(hp.clone().addScaledVector(e, -.5))), b2 = snapSeam(project(hp.clone().addScaledVector(e, .5)));
    const sa = snapIndex(a2, [ed.a, ed.b]), sb = snapIndex(b2, [ed.a, ed.b, sa]);
    return { ed, a2, b2, sa, sb };
  }
  function commitExtend(q) {
    let why = null;
    const ok = commit('Topology: extend', () => {
      const ia = q.sa >= 0 ? q.sa : addV(q.a2), ib = q.sb >= 0 ? q.sb : addV(q.b2);
      why = addFace(q.ed.ab ? [q.ed.b, q.ed.a, ia, ib] : [q.ed.a, q.ed.b, ib, ia]); return why === null;
    });
    if (!ok) C.toast(why || 'That face could not be made');
  }
  function buildStrip(samples) {
    if (samples.length < 2) { C.toast('Draw a longer stroke across the surface'); return; }
    let L = 0; for (let i = 1; i < samples.length; i++) L += samples[i].distanceTo(samples[i - 1]);
    const w = brushWorld(samples[0]);
    if (L < w * .75) { C.toast('Draw a longer stroke, or make Size smaller'); return; }
    const segs = Math.max(1, Math.round(L / w)), cs = [samples[0].clone()];
    let acc = 0, k = 1, want = L / segs;
    for (let i = 1; i < samples.length && cs.length <= segs; i++) {
      const a = samples[i - 1], b = samples[i], l = a.distanceTo(b);
      while (acc + l >= want * k - 1e-12 && cs.length <= segs) { const t = l > 0 ? (want * k - acc) / l : 0; cs.push(a.clone().lerp(b, clamp(t, 0, 1))); k++; }
      acc += l;
    }
    while (cs.length < segs + 1) cs.push(samples[samples.length - 1].clone());
    const closed = segs >= 3 && L > 3 * w && cs[0].distanceTo(cs[segs]) < w * .9;
    if (closed) cs.pop();
    const m = cs.length, Lr = [], Rr = [];
    for (let i = 0; i < m; i++) {
      const prev = cs[closed ? (i - 1 + m) % m : Math.max(0, i - 1)], next = cs[closed ? (i + 1) % m : Math.min(m - 1, i + 1)];
      const t = next.clone().sub(prev).normalize(), n = surfaceNormal(cs[i]), sd = new V3().crossVectors(t, n).normalize();
      Lr.push(snapSeam(project(cs[i].clone().addScaledVector(sd, w / 2)))); Rr.push(snapSeam(project(cs[i].clone().addScaledVector(sd, -w / 2))));
    }
    let why = null;
    const ok = commit('Topology: strip', () => {
      const iL = [], iR = [];
      for (let i = 0; i < m; i++) {
        const end = !closed && (i === 0 || i === m - 1);
        let a = end ? snapIndex(Lr[i], null, 14) : -1, b = end ? snapIndex(Rr[i], a >= 0 ? [a] : null, 14) : -1;
        iL.push(a >= 0 ? a : addV(Lr[i])); iR.push(b >= 0 ? b : addV(Rr[i]));
      }
      const nq = closed ? m : m - 1;
      for (let q = 0; q < nq; q++) { const a = q, b = (q + 1) % m; why = addFace([iL[a], iR[a], iR[b], iL[b]]); if (why) return false; }
      return true;
    });
    if (!ok) C.toast(why || 'That strip could not be made');
  }
  function ringOf(key) {
    const T = topo(), e0 = T.E.get(key); if (!e0) return null;
    const seenF = new Set(), faces = [];
    let closed = false;
    const walk = (k, fi0) => {
      let cur = k, fi = fi0;
      for (let guard = 0; guard < 100000 && fi !== undefined; guard++) {
        if (seenF.has(fi)) { closed = true; return; }
        const f = F[fi]; if (f.length !== 4) return;
        const e = T.E.get(cur); let i = -1;
        for (let q = 0; q < 4; q++) { const a = f[q], b = f[(q + 1) % 4]; if ((a === e.a && b === e.b) || (a === e.b && b === e.a)) { i = q; break; } }
        if (i < 0) return;
        seenF.add(fi); faces.push({ fi, i });
        const opp = ek(f[(i + 2) % 4], f[(i + 3) % 4]), oe = T.E.get(opp);
        if (!oe) return;
        cur = opp; fi = oe.f.find(x => x !== fi);
      }
    };
    walk(key, e0.f[0]);
    if (!closed && e0.f.length > 1) walk(key, e0.f[1]);
    return faces.length ? faces : null;
  }
  function loopCut(key) {
    const ring = ringOf(key);
    if (!ring) { C.toast('That edge is not on a four-sided face, so a loop cannot run through it.'); return; }
    commit('Topology: loop cut', () => {
      const mid = new Map(), midOf = (a, b) => {
        const k = ek(a, b); let i = mid.get(k);
        if (i === undefined) { const p = project(V[a].clone().add(V[b]).multiplyScalar(.5)); if (onSeam(V[a]) && onSeam(V[b])) p.x = M.x; i = addV(p); mid.set(k, i); }
        return i;
      };
      const drop = new Set(), add = [];
      ring.forEach(({ fi, i }) => {
        const f = F[fi], v0 = f[i], v1 = f[(i + 1) % 4], v2 = f[(i + 2) % 4], v3 = f[(i + 3) % 4], mA = midOf(v0, v1), mB = midOf(v2, v3);
        drop.add(fi); add.push([v0, mA, mB, v3], [mA, v1, v2, mB]);
      });
      F = F.filter((f, fi) => !drop.has(fi)).concat(add);
      return true;
    });
  }
  /* ---------- contour, bridge, fill, check ---------- */
  let pendRing = null, lastRing = null, bridgeA = null, checkOn = false, chkT = 0, chkInfo = null, chkFlip = null;
  const ringOK = r => r && r.idx.length && r.idx.every((i, k) => V[i] && V[i].distanceToSquared(r.pos[k]) <= (refR * 1e-5) ** 2 + 1e-14);
  function liveRing() { if (lastRing && !ringOK(lastRing)) lastRing = null; return lastRing; }
  function resetRing() { pendRing = lastRing = null; }
  const ringPos = () => { const l = liveRing(); return l ? { pos: l.idx.map(i => V[i]), closed: l.closed } : pendRing ? { pos: pendRing.pts, closed: pendRing.closed } : null; };

  /* the best-fit plane through a stroke of surface hits: [normal, d] with normal . p = d */
  function strokePlane(S3) {
    const n = S3.length, c = new V3(); S3.forEach(p => c.add(p)); c.multiplyScalar(1 / n);
    const m = [0, 0, 0, 0, 0, 0]; // xx xy xz yy yz zz
    S3.forEach(p => { const x = p.x - c.x, y = p.y - c.y, z = p.z - c.z; m[0] += x * x; m[1] += x * y; m[2] += x * z; m[3] += y * y; m[4] += y * z; m[5] += z * z; });
    const mul = (M, v) => new V3(M[0] * v.x + M[1] * v.y + M[2] * v.z, M[1] * v.x + M[3] * v.y + M[4] * v.z, M[2] * v.x + M[4] * v.y + M[5] * v.z);
    const power = (M, seed) => { let v = seed.clone().normalize(), l = 0; for (let it = 0; it < 40; it++) { const w = mul(M, v); l = w.length(); if (l < 1e-30) break; v = w.divideScalar(l); } return { v, l }; };
    const e1 = power(m, new V3(1, .37, .21));
    const d = [m[0] - e1.l * e1.v.x * e1.v.x, m[1] - e1.l * e1.v.x * e1.v.y, m[2] - e1.l * e1.v.x * e1.v.z, m[3] - e1.l * e1.v.y * e1.v.y, m[4] - e1.l * e1.v.y * e1.v.z, m[5] - e1.l * e1.v.z * e1.v.z];
    const seed = new V3(.31, .74, .59); seed.addScaledVector(e1.v, -seed.dot(e1.v));
    const e2 = power(d, seed);
    const l3 = Math.max(0, m[0] + m[3] + m[5] - e1.l - e2.l);
    let nrm;
    if (e2.l > e1.l * 1e-3 && l3 < e2.l * .12) nrm = new V3().crossVectors(e1.v, e2.v).normalize();
    else {
      /* a straight stroke: the plane of the stroke and the line of sight, which is where a knife along your line would cut */
      const a = S3[0], b = S3[n - 1], chord = b.clone().sub(a), mid = S3[n >> 1], sight = mid.clone().sub(camPos()).normalize();
      nrm = new V3().crossVectors(chord, sight); if (nrm.lengthSq() < 1e-14) return null; nrm.normalize();
    }
    /* within 8 degrees of level, or of a side or front plane: cut exactly flat, at the height drawn (a perspective view tilts the plane through the eye) */
    const ax = [['x', nrm.x], ['y', nrm.y], ['z', nrm.z]].sort((p, q) => Math.abs(q[1]) - Math.abs(p[1]))[0];
    if (Math.abs(ax[1]) > Math.cos(8 * Math.PI / 180)) { nrm.set(0, 0, 0); nrm[ax[0]] = ax[1] < 0 ? -1 : 1; }
    return { n: nrm, d: nrm.dot(c), c };
  }
  /* every outline where a plane cuts the reference triangles, as {pts, closed} */
  function sectionLoops(nrm, d0) {
    const g = ensureGrid(); if (!g) return [];
    const T = g.T, q = Math.max(1e-7, refR * 1e-5), ids = new Map(), pos = [], adj = [];
    const node = (x, y, z) => { const k = Math.round(x / q) + ',' + Math.round(y / q) + ',' + Math.round(z / q); let i = ids.get(k); if (i === undefined) { i = pos.length; ids.set(k, i); pos.push(new V3(x, y, z)); adj.push([]); } return i; };
    const nx = nrm.x, ny = nrm.y, nz = nrm.z, tmp = [];
    for (let t = 0; t < g.n; t++) {
      const b = 9 * t, da = nx * T[b] + ny * T[b + 1] + nz * T[b + 2] - d0, db = nx * T[b + 3] + ny * T[b + 4] + nz * T[b + 5] - d0, dc = nx * T[b + 6] + ny * T[b + 7] + nz * T[b + 8] - d0;
      const pa = da > 0, pb = db > 0, pc = dc > 0; if (pa === pb && pb === pc) continue;
      tmp.length = 0;
      const cut = (i0, d0_, i1, d1_) => { if ((d0_ > 0) !== (d1_ > 0)) { const s = d0_ / (d0_ - d1_), o = b + 3 * i0, p = b + 3 * i1; tmp.push(node(T[o] + (T[p] - T[o]) * s, T[o + 1] + (T[p + 1] - T[o + 1]) * s, T[o + 2] + (T[p + 2] - T[o + 2]) * s)); } };
      cut(0, da, 1, db); cut(1, db, 2, dc); cut(2, dc, 0, da);
      if (tmp.length === 2 && tmp[0] !== tmp[1]) { adj[tmp[0]].push(tmp[1]); adj[tmp[1]].push(tmp[0]); }
    }
    const used = new Set(), eK = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a), out = [];
    const walk = (start, first) => {
      const path = [start]; let cur = first; used.add(eK(start, first));
      for (let guard = 0; guard < 400000; guard++) {
        path.push(cur); if (cur === start) break;
        const nb = adj[cur].filter(n => !used.has(eK(cur, n))); if (!nb.length) break;
        used.add(eK(cur, nb[0])); cur = nb[0];
      }
      const closed = path.length > 3 && path[path.length - 1] === start; if (closed) path.pop();
      return { pts: path.map(i => pos[i].clone()), closed };
    };
    for (let i = 0; i < pos.length; i++) if (adj[i].length === 1 && !adj[i].every(n => used.has(eK(i, n)))) out.push(walk(i, adj[i][0]));
    for (let i = 0; i < pos.length; i++) { const n = adj[i].find(m => !used.has(eK(i, m))); if (n !== undefined) out.push(walk(i, n)); }
    return out.filter(l => l.pts.length >= 3);
  }
  const polyLen = (pts, closed) => { let L = 0; for (let i = 1; i < pts.length; i++) L += pts[i].distanceTo(pts[i - 1]); if (closed) L += pts[pts.length - 1].distanceTo(pts[0]); return L; };
  /* n points spaced evenly by length along a polyline (closed: n points round, open: both ends kept) */
  function resamplePoly(pts, n, closed) {
    const P = closed ? pts.concat([pts[0]]) : pts, cum = [0];
    for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + P[i].distanceTo(P[i - 1]));
    const L = cum[cum.length - 1]; if (!(L > 0)) return null;
    const out = []; let j = 0;
    for (let k = 0; k < n; k++) {
      const d = closed ? L * k / n : L * k / (n - 1);
      while (j < P.length - 2 && cum[j + 1] < d) j++;
      const seg = cum[j + 1] - cum[j]; out.push(P[j].clone().lerp(P[j + 1], seg > 0 ? clamp((d - cum[j]) / seg, 0, 1) : 0));
    }
    return out;
  }
  /* keep the arc of a loop that lies on one side of the mirror plane, ending exactly on it */
  function clipToSide(pts, closed, sd, near) {
    const s = pts.map(p => sd * (p.x - M.x)), eps = seamEps(), n = pts.length, inn = s.map(v => v >= -eps);
    if (inn.every(Boolean) || !inn.some(Boolean)) return { pts, closed };
    const cross = (i, j) => { const p = pts[i].clone().lerp(pts[j], s[i] / (s[i] - s[j])); p.x = M.x; return p; }, runs = [];
    let cur = null;
    if (closed) {
      const st = inn.indexOf(false);
      for (let k = 1; k <= n; k++) {
        const i = (st + k) % n, pr = (st + k - 1) % n;
        if (inn[i] && !inn[pr]) cur = [cross(pr, i)];
        if (inn[i] && cur) cur.push(pts[i].clone());
        if (!inn[i] && inn[pr] && cur) { cur.push(cross(pr, i)); runs.push(cur); cur = null; }
      }
    } else {
      for (let i = 0; i < n; i++) {
        if (inn[i]) { if (!cur) { cur = i > 0 ? [cross(i - 1, i)] : []; } cur.push(pts[i].clone()); }
        else if (cur) { cur.push(cross(i - 1, i)); runs.push(cur); cur = null; }
      }
      if (cur) runs.push(cur);
    }
    const good = runs.filter(r => r.length >= 3); if (!good.length) return { pts, closed };
    const dist = r => Math.min(...r.map(p => p.distanceToSquared(near)));
    good.sort((x, y) => dist(x) - dist(y));
    return { pts: good[0], closed: false };
  }
  const pointAtLen = (pts, len) => { let a = 0; for (let k = 1; k < pts.length; k++) { const d = pts[k].distanceTo(pts[k - 1]); if (a + d >= len) return pts[k - 1].clone().lerp(pts[k], d > 0 ? (len - a) / d : 0); a += d; } return pts[pts.length - 1].clone(); };
  /* turn a stroke into a ring: the full cross-section of the reference through the stroke, else the stroke itself */
  function contourRing(samples, n) {
    const pl = samples.length >= 3 ? strokePlane(samples) : null, mid = samples[samples.length >> 1], sL = polyLen(samples, false);
    let line = null;
    if (pl) {
      let best = Infinity;
      sectionLoops(pl.n, pl.d).forEach(l => { let d = Infinity; l.pts.forEach(p => { const e = p.distanceToSquared(mid); if (e < d) d = e; }); if (d < best) { best = d; line = l; } });
      if (line && Math.sqrt(best) >= refR * .2) line = null;
    }
    const cut = !!line;
    if (!line) line = { pts: samples.map(p => p.clone()), closed: samples.length > 4 && sL > 0 && samples[0].distanceTo(samples[samples.length - 1]) < sL * .15 };
    let { pts, closed } = line;
    if (cut) {
      if (M.on) { const mx = samples.reduce((t, p) => t + p.x, 0) / samples.length, c = clipToSide(pts, closed, mx >= M.x ? 1 : -1, mid); pts = c.pts; closed = c.closed; }
      /* start where the stroke started and run the way it ran */
      const a0 = samples[0];
      if (closed) {
        let bi = 0, bd = Infinity; pts.forEach((p, i) => { const d = p.distanceToSquared(a0); if (d < bd) { bd = d; bi = i; } });
        pts = pts.slice(bi).concat(pts.slice(0, bi));
        const ell = Math.min(sL * .15, polyLen(pts, true) / 4), want = pointAtLen(samples, ell);
        const rev = [pts[0]].concat(pts.slice(1).reverse());
        if (pointAtLen(rev, ell).distanceToSquared(want) < pointAtLen(pts, ell).distanceToSquared(want)) pts = rev;
      } else if (pts[pts.length - 1].distanceToSquared(a0) < pts[0].distanceToSquared(a0)) pts = pts.slice().reverse();
    }
    const out = resamplePoly(pts, n, closed); if (!out) return null;
    if (!cut) out.forEach(p => project(p));
    if (M.on && !closed) { const e = refR * .035; [0, out.length - 1].forEach(i => { if (Math.abs(out[i].x - M.x) < e) out[i].x = M.x; }); }
    return { pts: out, closed, cut };
  }
  /* pair two rings of vertex indices point for point: the start and direction that keep matching points closest; returns B reordered */
  function alignRing(A, B, closed) {
    const n = A.length; let best = Infinity, bq = null;
    for (const rev of [false, true]) {
      const R = rev ? B.slice().reverse() : B.slice();
      for (let k = 0; k < (closed ? n : 1); k++) {
        let c = 0; for (let i = 0; i < n; i++) c += V[A[i]].distanceToSquared(V[R[(i + k) % n]]);
        if (c < best) { best = c; bq = A.map((_, i) => R[(i + k) % n]); }
      }
    }
    return bq;
  }
  function bridgeRings(A, B, closed) {
    const n = A.length, nq = closed ? n : n - 1;
    for (let i = 0; i < nq; i++) { const j = (i + 1) % n, why = addFace([A[i], A[j], B[j], B[i]]); if (why) return why; }
    return null;
  }
  function buildContour(samples) {
    if (!ensureGrid()) { C.toast('Pick a mesh first'); return; }
    let L = 0; for (let i = 1; i < samples.length; i++) L += samples[i].distanceTo(samples[i - 1]);
    if (samples.length < 3 || L < brushWorld(samples[0]) * .8) { C.toast('Draw a stroke across the form: the ring follows the cut your line makes'); return; }
    const lr = liveRing(), n = lr ? lr.idx.length : pendRing ? pendRing.pts.length : S.ring;
    const ring = contourRing(samples, n); if (!ring) { C.toast('That stroke made no ring. Draw it across the form.'); return; }
    const prevClosed = lr ? lr.closed : pendRing ? pendRing.closed : null;
    if (prevClosed === null || prevClosed !== ring.closed) {
      pendRing = ring; lastRing = null; paintChain(); paintUI();
      C.toast((ring.closed ? 'Ring' : 'Half ring') + ' of ' + n + ' points' + (ring.cut ? '' : ' (from your stroke, no cut found)') + '. Draw the next one to join them.'); return;
    }
    let why = null, idx = null;
    const ok = commit('Topology: contour', () => {
      const A = lr ? lr.idx : pendRing.pts.map(p => addV(p.clone()));
      const B = ring.pts.map(p => addV(p.clone()));
      idx = B; why = bridgeRings(A, alignRing(A, B, ring.closed), ring.closed); return why === null;
    });
    if (ok) { pendRing = null; lastRing = { idx, closed: ring.closed, pos: idx.map(i => V[i].clone()) }; paintChain(); paintUI(); }
    else C.toast(why || 'Those rings could not be joined');
  }

  /* the border (open edges) that holds an edge: {v, closed} walking the boundary */
  function borderChain(key) {
    const T = topo(), e0 = T.E.get(key); if (!e0 || !e0.open) return null;
    const step = (prev, cur) => { const nb = T.bnb[cur]; if (nb.length > 2) return -2; if (nb.length !== 2) return -1; return nb[0] === prev ? nb[1] : nb[0]; };
    const v = [e0.a, e0.b]; let closed = false, complex = false;
    for (let g = 0; g < 200000; g++) {
      const n = step(v[v.length - 2], v[v.length - 1]);
      if (n === -2) { complex = true; break; } if (n === -1) break;
      if (n === v[0]) { closed = true; break; }
      if (v.includes(n)) { complex = true; break; }
      v.push(n);
    }
    if (!closed && !complex) {
      for (let g = 0; g < 200000; g++) {
        const n = step(v[1], v[0]); if (n === -2) { complex = true; break; } if (n === -1) break;
        if (v.includes(n)) { complex = true; break; }
        v.unshift(n);
      }
    }
    return { v, closed, complex };
  }
  const borderSeg = c => { const s = []; for (let i = 0; i < c.v.length - (c.closed ? 0 : 1); i++) { const a = V[c.v[i]], b = V[c.v[(i + 1) % c.v.length]]; s.push(a.x, a.y, a.z, b.x, b.y, b.z); } return s; };
  function bridgeTap(key) {
    const c = borderChain(key); if (!c) return;
    if (c.complex) { C.toast('That edge touches itself or another edge. Delete the faces where they meet, then try again.'); return; }
    if (!bridgeA) { bridgeA = c; paintChain(); C.toast('Border 1: ' + c.v.length + ' points. Now tap the border it should join.'); return; }
    const A = bridgeA;
    if (A.v.some(i => c.v.includes(i))) { C.toast('That is the same border. Tap a different one.'); return; }
    if (A.closed !== c.closed) { C.toast('One border is a closed loop and the other is open. Bridge two loops or two open runs.'); return; }
    if (A.v.length !== c.v.length) { C.toast('The borders have ' + A.v.length + ' and ' + c.v.length + ' points. Make the counts equal first: Loop cut the smaller side or delete a row on the larger.'); return; }
    let why = null;
    const ok = commit('Topology: bridge', () => { why = bridgeRings(A.v, alignRing(A.v, c.v, A.closed), A.closed); return why === null; });
    bridgeA = null; paintChain();
    if (ok) C.toast('Bridged ' + A.v.length + ' points'); else C.toast(why || 'Those borders could not be bridged');
  }
  /* split an even loop of N points into a grid a x b (N = 2a + 2b): the corners where the four sides come out the same length */
  function bestGrid(pts) {
    const N = pts.length, cum = [0]; for (let i = 0; i <= N; i++) cum.push(cum[i] + pts[i % N].distanceTo(pts[(i + 1) % N]));
    const span = (s, k) => { const e = s + k; return e <= N ? cum[e] - cum[s] : cum[N] - cum[s] + cum[e - N]; };
    const cosAt = i => { const p = pts[i], u = pts[(i + N - 1) % N].clone().sub(p).normalize(), w = pts[(i + 1) % N].clone().sub(p).normalize(); return u.dot(w); };
    const co = pts.map((_, i) => cosAt(i)); let best = null;
    for (let a = 1; a <= N / 2 - 1; a++) {
      const b = N / 2 - a; if (b < a) break;
      for (const [x, y] of a === b ? [[a, b]] : [[a, b], [b, a]]) for (let k = 0; k < N; k++) {
        const l = [span(k, x) / x, span(k + x, y) / y, span(k + x + y, x) / x, span(k + 2 * x + y, y) / y], m = (l[0] + l[1] + l[2] + l[3]) / 4;
        let sc = l.reduce((s, v) => s + (v - m) ** 2, 0) / (m * m + 1e-12);
        [k, (k + x) % N, (k + x + y) % N, (k + 2 * x + y) % N].forEach(i => { sc += .3 * co[i] * co[i]; });
        /* the cells should come out square: opposite sides stand about one cell-width per column and one cell-height per row apart */
        const mid = (st, cnt) => pts[(st + (cnt >> 1)) % N].clone().add(pts[(st + ((cnt + 1) >> 1)) % N]).multiplyScalar(.5);
        const d13 = mid(k, x).distanceTo(mid(k + x + y, x)), d24 = mid(k + x, y).distanceTo(mid(k + 2 * x + y, y));
        if (m > 0 && d13 > 0 && d24 > 0) sc += Math.log(d24 / (x * m)) ** 2 + Math.log(d13 / (y * m)) ** 2;
        if (!best || sc < best.sc) best = { sc, a: x, b: y, k };
      }
    }
    return best;
  }
  function fillTap(key) {
    const c = borderChain(key); if (!c) return;
    if (c.complex) { C.toast('That edge touches itself or another edge. Delete the faces where they meet, then try again.'); return; }
    if (!c.closed) { C.toast('That border is not a closed hole. Fill needs a loop of open edges all the way round.'); return; }
    const N = c.v.length;
    if (N < 4) { C.toast('A ' + N + '-point hole cannot be filled neatly. Use Add loop on one edge to make it 4, then Fill.'); return; }
    if (N % 2) { C.toast('This hole has ' + N + ' points. Quads need an even number: add a point with Loop cut or remove one, then Fill.'); return; }
    const pts = c.v.map(i => V[i]), pl = bestGrid(pts), { a, b, k } = pl;
    const L = i => c.v[(k + i) % N], pt = i => V[L(i)];
    let why = null;
    const ok = commit('Topology: fill hole', () => {
      const G = Array.from({ length: a + 1 }, () => new Array(b + 1).fill(-1));
      for (let i = 0; i <= a; i++) { G[i][0] = L(i); G[i][b] = L(2 * a + b - i); }
      for (let j = 0; j <= b; j++) { G[0][j] = L((N - j) % N); G[a][j] = L(a + j); }
      const P00 = pt(0), P10 = pt(a), P11 = pt(a + b), P01 = pt(2 * a + b), inner = [];
      for (let i = 1; i < a; i++) for (let j = 1; j < b; j++) {
        const s = i / a, t = j / b, p = new V3();
        p.addScaledVector(V[G[i][0]], 1 - t).addScaledVector(V[G[i][b]], t).addScaledVector(V[G[0][j]], 1 - s).addScaledVector(V[G[a][j]], s)
          .addScaledVector(P00, -(1 - s) * (1 - t)).addScaledVector(P10, -s * (1 - t)).addScaledVector(P01, -(1 - s) * t).addScaledVector(P11, -s * t);
        project(p); G[i][j] = addV(p); inner.push([i, j]);
      }
      for (let it = 0; it < 8 && inner.length; it++) inner.forEach(([i, j]) => {
        const q = new V3().add(V[G[i - 1][j]]).add(V[G[i + 1][j]]).add(V[G[i][j - 1]]).add(V[G[i][j + 1]]).multiplyScalar(.25); project(q); V[G[i][j]].lerp(q, .6);
      });
      for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) { why = addFace([G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]]); if (why) return false; }
      return true;
    });
    if (ok) C.toast('Filled the ' + N + '-point hole with ' + a * b + ' faces (' + a + ' by ' + b + ')'); else C.toast(why || 'That hole could not be filled');
  }

  /* Check: poles, triangles, stretched and flipped quads, on the baked mesh (both halves) */
  const CHK = { p3: rgb(0x4aa3ff), p5: rgb(0xffb020), p6: rgb(0xff4d4d), p2: rgb(0xe040fb), plain: [1, 1, 1] };
  function runCheck(withFlip) {
    const g = ensureGrid(), b = bake(), P = b.P, faces = b.faces, nv = P.length / 3;
    const E = new Map(), nbs = Array.from({ length: nv }, () => new Set());
    faces.forEach(f => f.forEach((a, k) => { const c = f[(k + 1) % f.length], key = ek(a, c); E.set(key, (E.get(key) || 0) + 1); nbs[a].add(c); nbs[c].add(a); }));
    const bnd = new Uint8Array(nv); E.forEach((c, key) => { if (c === 1) { const a = Math.floor(key / 2097152); bnd[a] = 1; bnd[key - a * 2097152] = 1; } });
    const at = { p6: [], p2: [], tri: [], str: [], flp: [], open: [] }, mid = f => { let x = 0, y = 0, z = 0; f.forEach(i => { x += P[3 * i]; y += P[3 * i + 1]; z += P[3 * i + 2]; }); return [x / f.length, y / f.length, z / f.length]; }, pt = i => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
    const st = { at, strV: new Set(), faces: faces.length, quads: 0, tris: 0, ngons: 0, stretched: 0, flipped: 0, p3: 0, p5: 0, p6: 0, p2: 0, open: 0 };
    const col = new Float32Array(Math.max(1, b.nA) * 3), vp = (i, c) => { col[3 * i] = c[0]; col[3 * i + 1] = c[1]; col[3 * i + 2] = c[2]; };
    for (let i = 0; i < nv; i++) {
      let c = CHK.plain;
      if (bnd[i]) st.open++;
      else { const v = nbs[i].size; if (v === 3) { st.p3++; c = CHK.p3; } else if (v === 5) { st.p5++; c = CHK.p5; } else if (v >= 6) { st.p6++; at.p6.push(pt(i)); c = CHK.p6; } else if (v < 3) { st.p2++; at.p2.push(pt(i)); c = CHK.p2; } }
      if (i < b.nA) vp(i, c);
    }
    const tri = [], str = [], flp = [], push = (arr, f) => { for (let q = 1; q + 1 < f.length; q++) [f[0], f[q], f[q + 1]].forEach(i => arr.push(P[3 * i], P[3 * i + 1], P[3 * i + 2])); };
    const sig = faces.length + ':' + b.nA + ':' + sigOf(P), pv = new V3(), pu = new V3();
    if (withFlip && g) {
      const sg = [], nrm = new V3(), q = new V3(); let pos = 0, neg = 0;
      faces.forEach((f, fi) => {
        const pts = f.map(i => new V3(P[3 * i], P[3 * i + 1], P[3 * i + 2])); newell(pts, nrm); if (nrm.lengthSq() < 1e-20) { sg.push(0); return; }
        nrm.normalize(); const cen = centroid(pts), t = g.closest(cen.x, cen.y, cen.z, q.copy(cen)); if (t < 0) { sg.push(0); return; }
        const d = nrm.x * g.N[3 * t] + nrm.y * g.N[3 * t + 1] + nrm.z * g.N[3 * t + 2]; sg.push(Math.abs(d) < .2 ? 0 : d > 0 ? 1 : -1); if (d > .2) pos++; else if (d < -.2) neg++;
      });
      const maj = pos >= neg ? 1 : -1; chkFlip = { sig, set: new Set(sg.map((s, i) => (s && s !== maj ? i : -1)).filter(i => i >= 0)) };
    }
    const flip = chkFlip && chkFlip.sig === sig ? chkFlip.set : null;
    faces.forEach((f, fi) => {
      if (f.length === 3) { st.tris++; at.tri.push(mid(f)); push(tri, f); } else if (f.length > 4) { st.ngons++; at.tri.push(mid(f)); push(tri, f); } else {
        st.quads++;
        const pts = f.map(i => pv.set(P[3 * i], P[3 * i + 1], P[3 * i + 2]).clone()), el = pts.map((p, k) => p.distanceTo(pts[(k + 1) % 4]));
        let worst = 0; for (let k = 0; k < 4; k++) { const u = pts[(k + 3) % 4].clone().sub(pts[k]).normalize(), w = pts[(k + 1) % 4].clone().sub(pts[k]).normalize(); worst = Math.max(worst, Math.abs(Math.acos(clamp(u.dot(w), -1, 1)) * 180 / Math.PI - 90)); }
        if (Math.max(...el) > 3 * Math.min(...el) + 1e-12 || worst > 38) { st.stretched++; at.str.push(mid(f)); f.forEach(i => { if (i < b.nA) st.strV.add(i); }); push(str, f); }
      }
      if (flip && flip.has(fi)) { st.flipped++; at.flp.push(mid(f)); push(flp, f); }
    });
    /* each separate open border is one gap */
    { const up = new Map(), root = i => { while (up.get(i) !== i) i = up.get(i); return i; }; E.forEach((c, key) => { if (c !== 1) return; const x = Math.floor(key / 2097152), y = key - x * 2097152; [x, y].forEach(i => { if (!up.has(i)) up.set(i, i); }); up.set(root(x), root(y)); }); const seenR = new Set(); up.forEach((v, i) => { const r = root(i); if (!seenR.has(r)) { seenR.add(r); at.open.push(pt(i)); } }); st.gaps = at.open.length; }
    st.flipKnown = !!flip; st.pctQuads = st.faces ? Math.round(1000 * st.quads / st.faces) / 10 : 0; st.poles = st.p3 + st.p5 + st.p6 + st.p2;
    if (OV) { OV.verts.set(flat(V), col.subarray(0, V.length * 3)); OV.ct.set(tri); OV.cs.set(str); OV.cf.set(flp); }
    chkInfo = st; return st;
  }
  function paintCheck() {
    if (!OV) return;
    if (!checkOn) { if (chkInfo) { chkInfo = null; OV.ct.set([]); OV.cs.set([]); OV.cf.set([]); } return; }
    runCheck(false); clearTimeout(chkT); chkT = setTimeout(() => { if (active && checkOn) { runCheck(true); paintUI(); } }, 220);
  }
  function toggleCheck(on) {
    checkOn = on === undefined ? !checkOn : !!on;
    if (!checkOn && OV) { OV.verts.set(flat(V), PCOL.vert); }
    paintCheck(); paintUI();
  }
  /* ---------- check: a list you can act on ---------- */
  const FIND = [
    ['flp', 'Facing inward', 'These faces are back to front and may look black or missing.', 'Turn round', () => fixFlips()],
    ['str', 'Stretched', 'Long or squeezed faces. Paint and bends look wrong on them.', 'Even out', () => fixStretch()],
    ['p2', 'Useless points', 'A point with only two edges does no work and dents the surface.', 'Clean up', () => fixLoose()],
    ['p6', 'Crowded points', 'Six or more edges meet here, so it can pinch. Keep them off elbows, knees and the face.', null],
    ['tri', 'Not four-sided', 'Fine in hidden places. Avoid them where the body bends.', null],
    ['open', 'Open edges', 'A gap or a place that is not finished. Fine for a neck that ends in a collar.', null]
  ];
  const seenAt = {};
  function lookAt(p) {
    const v = new V3(p[0], p[1], p[2]), n = surfaceNormal(v), o = C.orb;
    o.t.copy(v); o.r = Math.max(refR * .9, .05);
    if (n && n.lengthSq() > .1) { o.th = Math.atan2(n.x, n.z); o.ph = clamp(Math.acos(clamp(n.y, -1, 1)), .15, Math.PI - .15); }
    C.updCam(); OV.hp.set(flat([v]), PCOL.pick);
  }
  function showNext(id) { const L = chkInfo && chkInfo.at[id]; if (!L || !L.length) return; seenAt[id] = ((seenAt[id] === undefined ? -1 : seenAt[id]) + 1) % L.length; lookAt(L[seenAt[id]]); paintUI(); }
  function fixFlips() {
    runCheck(true); const bad = chkFlip ? [...chkFlip.set].filter(i => i < F.length) : []; if (!bad.length) return 0;
    commit('Topology: turn faces round', () => { bad.forEach(i => { F[i].reverse(); }); return true; });
    runCheck(true); paintUI(); C.toast(bad.length + (bad.length === 1 ? ' face' : ' faces') + ' turned round'); return bad.length;
  }
  /* a point with two edges sits between two faces that share both of them: those two faces become one */
  function fixLoose() {
    const s0 = runCheck(true), n0 = s0.p2, f0 = F.length; if (!n0) return 0;
    const ok = commit('Topology: remove useless points', () => {
      for (let pass = 0; pass < 200; pass++) {
        const use = V.map(() => []); F.forEach((f, i) => f.forEach(v => use[v].push(i))); let done = false;
        for (let v = 0; v < V.length && !done; v++) {
          const at = f => { const k = f.indexOf(v), n = f.length; return Array.from({ length: n - 1 }, (_, q) => f[(k + 1 + q) % n]); };
          if (use[v].length === 2) {
            const [i, j] = use[v], a = at(F[i]), b = at(F[j]); if (i === j || a[0] !== b[b.length - 1] || a[a.length - 1] !== b[0]) continue;
            const m = a.concat(b.slice(1, -1)); if (m.length < 3 || new Set(m).size !== m.length) continue;
            F[i] = m; F.splice(j, 1); done = true;
          } else if (use[v].length === 1 && M.on && onSeam(V[v]) && F[use[v][0]].length === 4) {
            const f = at(F[use[v][0]]); if (!onSeam(V[f[0]]) || !onSeam(V[f[2]])) continue;
            F[use[v][0]] = f; done = true; /* on the middle line the point goes and the face keeps its other three */
          }
        }
        if (!done) break;
      }
      compact(); bump(); const s1 = runCheck(true);
      return s1.p2 < n0 && s1.gaps <= s0.gaps && s1.flipped <= s0.flipped && f0 - F.length <= n0; /* never trade one fault for a worse one */
    });
    if (!ok) { runCheck(true); paintUI(); C.toast('Could not clean these safely. Delete or redraw them in Fix.'); return 0; }
    const left = runCheck(true).p2; paintUI(); C.toast(left ? (n0 - left) + ' cleaned up, ' + left + ' left. Delete those in Fix.' : 'Cleaned up'); return n0 - left;
  }
  function fixStretch() {
    const n0 = runCheck(false).stretched; if (!n0) return 0; let best = n0;
    commit('Topology: even out stretched faces', () => {
      let keep = snapshot();
      for (let it = 0; it < 14 && best; it++) { const st = runCheck(false), T = topo(), L = new Set(st.strV); st.strV.forEach(i => T.nb[i].forEach(j => L.add(j))); if (!L.size) break; relaxVerts([...L], null, .55); bump(); const n = runCheck(false).stretched; if (n < best) { best = n; keep = snapshot(); } }
      restore(keep); return best < n0;
    });
    runCheck(true); paintUI();
    C.toast(best < n0 ? (n0 - best) + ' evened out' + (best ? ', ' + best + ' left. Use Smooth or Add loop on those.' : '') : 'Smoothing alone will not fix these. Try Add loop, or redraw them.'); return n0 - best;
  }
  function verdict(st) {
    if (!st || !st.faces) return ['', 'Nothing to check yet. Go back to Start or Build.'];
    if (st.flipped || st.p2) return ['bad', 'Fix the red ones first'];
    if (st.pctQuads < 90 || st.stretched > Math.max(2, st.faces * .05)) return ['warn', 'Usable, but could be cleaner'];
    return ['good', 'Clean mesh. Ready for paint and bones.'];
  }
  function paintList() {
    const box = bar.querySelector('.rt-list'); if (step !== 'check') { box.textContent = ''; return; }
    const st = chkInfo, v = verdict(st); box.textContent = '';
    const h = document.createElement('div'); h.className = 'rt-v ' + v[0]; h.textContent = v[1]; box.append(h);
    if (!st || !st.faces) return;
    const q = document.createElement('small'); q.className = 'rt-q'; q.textContent = Math.round(st.pctQuads) + '% four-sided'; box.append(q);
    FIND.forEach(([id, name, why, fix, run]) => {
      const n = st.at[id].length; if (!n) return;
      const r = document.createElement('div'); r.className = 'rt-f' + (id === 'flp' || id === 'p2' ? ' bad' : ''); r.dataset.f = id;
      const t = document.createElement('div'), w = document.createElement('small'), g = document.createElement('div'); t.className = 'rt-ft'; t.textContent = name; const c = document.createElement('b'); c.textContent = n; t.prepend(c); w.textContent = why; g.className = 'rt-row';
      const sb = document.createElement('button'); sb.type = 'button'; sb.textContent = seenAt[id] === undefined || n === 1 ? 'Show me' : 'Next (' + (seenAt[id] + 1) + ' of ' + n + ')'; sb.onclick = e => { e.stopPropagation(); showNext(id); }; g.append(sb);
      if (fix) { const fb = document.createElement('button'); fb.type = 'button'; fb.textContent = fix; fb.onclick = e => { e.stopPropagation(); run(); }; g.append(fb); }
      r.append(t, w, g); box.append(r);
    });
  }
  function setStep(k, quiet) {
    if (!STEPS.some(x => x[0] === k)) return; step = k; chain = []; if (G) cancelG(); clearHover(); FIND.forEach(f => delete seenAt[f[0]]);
    if (STEP_TOOLS[k] && !STEP_TOOLS[k].includes(S.tool)) S.tool = k === 'build' ? 'contour' : 'tweak';
    if ((k === 'check') !== checkOn) toggleCheck(k === 'check'); saveS(); paintUI(); const box = bar && bar.querySelector('.rt-body'); if (box) box.scrollTop = box.scrollLeft = 0;
    const hint = $('#hint'); if (hint && active && STEP_TOOLS[k]) hint.textContent = TOOL[S.tool][3];
    if (!quiet) dispatchEvent(new Event('resize'));
  }
  function finish(next) {
    const rs = refs.slice(), t = target; exit();
    setTimeout(() => {
      if (t && S.hide && rs.length && rs[0] !== t) { C.pushHistory('Topology: hide the sculpt'); rs.forEach(o => { o.visible = false; }); C.select(t); C.drawScene(); C.toast(rs[0].name + ' is hidden, not deleted. Show it again in the Outliner.'); }
      if (next && window.PJModes) PJModes.go(next);
    }, 0);
  }
  function deleteFace(fi) { commit('Topology: delete face', () => { F.splice(fi, 1); compact(); return true; }); }
  function deleteVertex(vi) { commit('Topology: delete point', () => { F = F.filter(f => !f.includes(vi)); compact(); return true; }); }
  function relaxVerts(list, wts, str) {
    const T = topo(), moves = [];
    for (let q = 0; q < list.length; q++) {
      const i = list[q], nb = T.bnd[i] ? T.bnb[i] : T.nb[i]; if (nb.length < 2) continue;
      let x = 0, y = 0, z = 0; nb.forEach(j => { x += V[j].x; y += V[j].y; z += V[j].z; });
      const k = clamp(str * (wts ? wts[q] : 1), 0, 1), v = V[i], p = new V3(v.x + (x / nb.length - v.x) * k, v.y + (y / nb.length - v.y) * k, v.z + (z / nb.length - v.z) * k);
      project(p); if (onSeam(v)) p.x = M.x;
      moves.push([i, p]);
    }
    moves.forEach(([i, p]) => V[i].copy(p));
    return moves.length;
  }
  function brushVerts(center, R) {
    const cp = camPos(), list = [], wts = [], R2 = R * R, pts = [center];
    if (M.on) pts.push(new V3(2 * M.x - center.x, center.y, center.z));
    for (let i = 0; i < V.length; i++) {
      let best = Infinity; pts.forEach(c => { best = Math.min(best, V[i].distanceToSquared(c)); });
      if (best > R2) continue;
      const n = VN[i]; if (n && n.lengthSq() > 0 && n.dot(_a.copy(cp).sub(V[i])) < 0 && !M.on) continue;
      const t = Math.sqrt(best) / R; list.push(i); wts.push((1 - t * t) ** 2);
    }
    return { list, wts };
  }
  function relaxAll() {
    if (!F.length) { C.toast('Nothing to relax yet'); return; }
    commit('Topology: relax all', () => { const all = V.map((v, i) => i); for (let it = 0; it < 3; it++) relaxVerts(all, null, .5); return true; });
    C.toast('Relaxed ' + V.length + ' points');
  }
  function snapAll() {
    if (!V.length) { C.toast('Nothing to snap yet'); return; }
    if (!ensureGrid()) { C.toast('Pick a mesh to snap to first'); return; }
    commit('Topology: snap to surface', () => { V.forEach(v => { const s = onSeam(v); project(v); if (s) v.x = M.x; }); return true; });
    C.toast('Snapped ' + V.length + ' points to the surface');
  }
  function clearAll() {
    if (!F.length && !chain.length) return;
    chain = [];
    if (!F.length) { paintChain(); paintUI(); return; }
    commit('Topology: delete all', () => { V = []; F = []; return true; });
    C.toast('Deleted the new mesh (undo brings it back)');
  }
  function toggleMirror() {
    if (!F.length) {
      M.on = !M.on; if (M.on) M.x = mirrorX(); bump(); rebuild(); paintUI();
      C.toast(M.on ? 'Same on both sides: on. The other side copies what you draw.' : 'Same on both sides: off'); return;
    }
    if (M.on) {
      commit('Topology: apply mirror', () => { const b = bake(); V = []; for (let i = 0; i < b.P.length; i += 3) V.push(new V3(b.P[i], b.P[i + 1], b.P[i + 2])); F = b.faces; M.on = false; return true; });
      C.toast('Mirror applied: both sides are now real and edit on their own');
    } else {
      const mx = mirrorX(), tol = refR * .012, left = V.some(v => v.x < mx - tol), right = V.some(v => v.x > mx + tol);
      commit('Topology: mirror on', () => { M.on = true; M.x = mx; V.forEach(v => { if (Math.abs(v.x - mx) <= tol) v.x = mx; }); return true; });
      C.toast(left && right ? 'You already have faces on both sides, so the copy overlaps. Delete one side first.' : 'Same on both sides: on. The other side copies what you draw.');
    }
  }
  function mirrorX() { const g = ensureGrid(); if (!g) return 0; const x = g.center.x; return Math.abs(x) < g.R * .02 ? 0 : x; }

  /* Auto quads: voxel quads (pj-sculpt-plus surface nets), laid on the surface and relaxed. Grid-aligned, not flow-following. */
  function openEdges(T) {
    const q = Math.max(1e-7, refR * 1e-5), id = new Map(), E = new Map(); let n = 0;
    const vid = (x, y, z) => { const k = Math.round(x / q) + ',' + Math.round(y / q) + ',' + Math.round(z / q); let i = id.get(k); if (i === undefined) id.set(k, i = n++); return i; };
    for (let b = 0; b < T.length; b += 9) {
      const a = vid(T[b], T[b + 1], T[b + 2]), c = vid(T[b + 3], T[b + 4], T[b + 5]), d = vid(T[b + 6], T[b + 7], T[b + 8]);
      if (a === c || c === d || a === d) continue;
      [[a, c], [c, d], [d, a]].forEach(([x, y]) => { const k = ek(x, y); E.set(k, (E.get(k) || 0) + 1); });
    }
    let open = 0; E.forEach(c => { if (c === 1) open++; });
    return { open, edges: E.size };
  }
  function autoQuads() {
    const SP = window.PJSculptPlus;
    if (!SP || !SP.voxelRemesh) { C.toast('This needs the sculpt tools, which did not load'); return; }
    const g = ensureGrid(); if (!g) { C.toast('Pick a mesh first'); return; }
    const oe = openEdges(g.T);
    if (oe.open > Math.max(4, oe.edges * .005)) { C.toast('This shape has holes in it (' + oe.open + ' open edges). Close them first with Check mesh in Model, or draw by hand.'); return; }
    let area = 0; for (let t = 0; t < g.n; t++) { const b = 9 * t; _a.set(g.T[b + 3] - g.T[b], g.T[b + 4] - g.T[b + 1], g.T[b + 5] - g.T[b + 2]); _b.set(g.T[b + 6] - g.T[b], g.T[b + 7] - g.T[b + 1], g.T[b + 8] - g.T[b + 2]); area += _a.cross(_b).length() / 2; }
    const want = S.auto, h = Math.sqrt(1.5 * area / want), ext = g.R * 2 / Math.sqrt(3), res = clamp(Math.round(ext / h), 12, 150);
    C.toast('Building…');
    setTimeout(() => {
      const t0 = performance.now(); let geo = null;
      try { geo = SP.voxelRemesh(g.T, res); } catch (err) { console.warn('pj-retopo auto quads', err); }
      if (!geo) { C.toast('That did not work on this shape. Try fewer faces, or draw by hand.'); return; }
      const P = geo.attributes.position, I = geo.index.array, nv = [], nf = [];
      for (let i = 0; i < P.count; i++) nv.push(new V3().fromBufferAttribute(P, i));
      for (let i = 0; i + 5 < I.length; i += 6) { const q = quadOf([I[i], I[i + 1], I[i + 2]], [I[i + 3], I[i + 4], I[i + 5]]); if (new Set(q).size >= 3) nf.push(q.filter((v, k) => q.indexOf(v) === k)); }
      geo.dispose();
      const wasMirror = M.on;
      commit('Topology: auto quads', () => {
        V = nv; F = nf; M.on = false; chain = []; compact();
        V.forEach(v => project(v));
        const all = V.map((v, i) => i); bump();
        for (let it = 0; it < 3; it++) relaxVerts(all, null, .5);
        return F.length > 0;
      });
      if (F.length) setStep('check');
      C.toast('First version ready: ' + F.length.toLocaleString() + ' faces.' + (wasMirror ? ' Both sides are now separate.' : ''));
    }, 40);
  }

  /* Flow quads: pj-autoretopo.js (curvature-sized remesh, cross field, quad pairing). Follows the surface better than the voxel pass. */
  function flowQuads() {
    const AR = window.PJAutoRetopo;
    if (!AR || !AR.build) { C.toast('The automatic tool did not load'); return; }
    const g = ensureGrid(); if (!g) { C.toast('Pick a mesh first'); return; }
    const oe = openEdges(g.T);
    if (oe.open > Math.max(4, oe.edges * .005)) { C.toast('This shape has holes in it (' + oe.open + ' open edges). Close them first with Check mesh in Model, or draw by hand.'); return; }
    C.toast('Building… big sculpts take a few seconds');
    setTimeout(() => {
      let res = null;
      try { res = AR.build(g.T, { faces: S.auto, mirror: mirrorX() }); } catch (err) { console.warn('pj-retopo flow quads', err); }
      if (!res || res.error || !res.P || !res.F || !res.F.length) { C.toast('That did not work on this shape' + (res && res.error ? ' (' + res.error + ')' : '') + '. Try the blocky version, or draw by hand.'); return; }
      const nv = []; for (let i = 0; i < res.P.length; i += 3) nv.push(new V3(res.P[i], res.P[i + 1], res.P[i + 2]));
      const nf = res.F.map(q => q.slice()), half = res.mirror !== null && res.mirror !== undefined;
      commit('Topology: flow quads', () => {
        V = nv; F = nf; chain = []; compact();
        if (half) { M.on = true; M.x = res.mirror; } else M.on = false;
        return F.length > 0;
      });
      const q = res.stats || {};
      if (F.length) setStep('check');
      C.toast('First version ready: ' + (F.length * (half ? 2 : 1)).toLocaleString() + ' faces. Eyes and mouths still need your hand.');
    }, 40);
  }

  /* ---------- gestures ---------- */
  let G = null, hoverPend = null;
  const passed = new Set();
  const stop = e => { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); };
  function snapshot() { return V.map(v => v.clone()); }
  function restore(s) { if (!s) return; s.forEach((v, i) => { if (V[i]) V[i].copy(v); }); }
  function pickFor(e) {
    if (picking || !ensureGrid()) {
      setRay(e.clientX, e.clientY);
      const h = C.ray.intersectObjects(candidates(), false)[0];
      return h ? { kind: 'ref', obj: h.object } : null;
    }
    if (step === 'start' || step === 'check') return null;
    const t = S.tool, cx = e.clientX, cy = e.clientY, rad = r2px(e);
    if (t === 'draw') {
      const di = dotAt(cx, cy, rad); if (di >= 0) return { kind: 'dot', di };
      const vi = pickVertex(cx, cy, rad); if (vi >= 0) return { kind: 'v', vi };
      const h = S.snap ? hitAt(cx, cy) : freeAt(cx, cy); return h ? { kind: 'surf', hit: h } : null;
    }
    if (t === 'extend') {
      const h = hitAt(cx, cy); if (!h) return null;
      const key = pickEdge(cx, cy, 260, true);
      return key !== null ? { kind: 'ext', hit: h, q: extendQuad(edgeInfo(key), h.point) } : { kind: 'noedge', hit: h };
    }
    if (t === 'strip' || t === 'contour' || t === 'relax' || t === 'tweak') { const h = hitAt(cx, cy); return h ? { kind: 'brush', hit: h } : null; }
    if (t === 'bridge' || t === 'fill') { const key = pickEdge(cx, cy, rad + 14, true); return key !== null ? { kind: 'open', key } : null; }
    if (t === 'loop') { const key = pickEdge(cx, cy, rad + 6); return key !== null ? { kind: 'edge', key } : null; }
    if (t === 'delete') {
      const vi = pickVertex(cx, cy, rad); if (vi >= 0) return { kind: 'v', vi };
      const fi = pickFace(cx, cy); return fi >= 0 ? { kind: 'f', fi } : null;
    }
    return null;
  }
  function onDown(e) {
    if (!active || e.target !== C.cv || e.__pjRt) return;
    if (G) {
      if (e.pointerType !== 'mouse') { const id = G.id, x = G.x, y = G.y, type = G.type; cancelG(); handOver(id, x, y, type); passed.add(e.pointerId); }
      else stop(e);
      return;
    }
    if (passed.size) { passed.add(e.pointerId); return; }
    if (e.pointerType === 'mouse' && (e.button !== 0 || e.altKey || e.shiftKey || e.ctrlKey || e.metaKey)) { passed.add(e.pointerId); return; }
    const pk = pickFor(e);
    if (!pk) { passed.add(e.pointerId); return; }
    stop(e);
    try { C.cv.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events cannot capture */ }
    clearHover();
    G = { id: e.pointerId, type: e.pointerType, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, pk, dragging: false, pend: null, live: null, changed: false };
  }
  function onMove(e) {
    if (G && e.pointerId === G.id) {
      stop(e); G.x = e.clientX; G.y = e.clientY;
      if (!G.dragging && Math.hypot(G.x - G.x0, G.y - G.y0) > (G.type === 'mouse' ? 3 : 7)) {
        G.dragging = true;
        if (dragStart(G) === 'orbit') { const id = G.id, type = G.type; cancelG(); handOver(id, e.clientX, e.clientY, type); return; }
      }
      if (G.dragging) G.pend = { clientX: e.clientX, clientY: e.clientY };
      return;
    }
    if (!G && active && e.pointerType === 'mouse' && !e.buttons && e.target === C.cv) hoverPend = { clientX: e.clientX, clientY: e.clientY, pointerType: 'mouse' };
  }
  function onUp(e) {
    passed.delete(e.pointerId);
    if (!G || e.pointerId !== G.id) return;
    stop(e);
    const g = G; G = null;
    try { C.cv.releasePointerCapture(e.pointerId); } catch (err) { /* already released */ }
    if (e.type !== 'pointerup') { cancelGesture(g); return; }
    if (g.pend) { dragMove(g, g.pend); g.pend = null; }
    if (g.dragging) dragEnd(g, e); else tap(g, e);
  }
  function onLeave(e) { if (e.pointerType === 'mouse' && !G) { hoverPend = null; clearHover(); } }
  /* give a pointer to the editor's own handlers (orbit, pinch), as if it had just landed */
  function handOver(id, x, y, type) {
    passed.add(id);
    let ev;
    try { ev = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, composed: true, pointerId: id, pointerType: type, isPrimary: true, clientX: x, clientY: y, button: 0, buttons: 1, pressure: .5 }); }
    catch (err) { return; }
    ev.__pjRt = true; C.cv.dispatchEvent(ev);
  }
  function cancelG() { if (!G) return; const g = G; G = null; cancelGesture(g); }
  function cancelGesture(g) { if (g.live) { restore(g.live); rebuild(); } clearHover(); paintChain(); }
  function dragStart(g) {
    const pk = g.pk, t = S.tool;
    if (pk.kind === 'ref' || pk.kind === 'surf' || pk.kind === 'noedge' || pk.kind === 'edge' || pk.kind === 'f' || pk.kind === 'open') return 'orbit';
    if (t === 'delete') return 'orbit';
    if (t === 'draw' && pk.kind === 'v') { g.live = snapshot(); g.vi = pk.vi; g.wasSeam = onSeam(V[pk.vi]); return; }
    if (t === 'draw' && pk.kind === 'dot') return;
    if (t === 'strip' || t === 'contour') { g.samples = [pk.hit.point.clone()]; return; }
    if (t === 'relax') { g.live = snapshot(); return; }
    if (t === 'tweak') {
      g.live = snapshot(); const R = brushWorld(pk.hit.point) / 2, bv = brushVerts(pk.hit.point, R);
      g.grab = bv.list.map((i, k) => ({ i, w: bv.wts[k], o: V[i].clone(), mir: M.on && V[i].distanceToSquared(pk.hit.point) > _a.set(2 * M.x - pk.hit.point.x, pk.hit.point.y, pk.hit.point.z).distanceToSquared(V[i]), seam: onSeam(V[i]) }));
      g.p0 = pk.hit.point.clone(); g.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir(), pk.hit.point);
    }
  }
  function dragMove(g, p) {
    const t = S.tool, pk = g.pk;
    if (t === 'draw' && pk.kind === 'v') {
      const h = hitAt(p.clientX, p.clientY); if (!h) return;
      V[g.vi].copy(h.point); if (g.wasSeam) V[g.vi].x = M.x; else snapSeam(V[g.vi]);
      g.changed = true; rebuild();
      const tgt = pickVertex(p.clientX, p.clientY, 14, [g.vi]); OV.hp.set(tgt >= 0 ? flat([V[tgt]]) : [], PCOL.pick); g.merge = tgt;
    } else if (t === 'draw' && pk.kind === 'dot') {
      const h = hitAt(p.clientX, p.clientY); if (h && chain[pk.di]) { chain[pk.di].p.copy(snapSeam(h.point)); paintChain(); }
    } else if (t === 'extend' && pk.kind === 'ext') {
      const h = hitAt(p.clientX, p.clientY); if (h) pk.q = extendQuad(pk.q.ed, h.point); previewExtend(pk.q);
    } else if (t === 'strip' || t === 'contour') {
      const h = hitAt(p.clientX, p.clientY); if (!h) return;
      const last = g.samples[g.samples.length - 1]; if (h.point.distanceTo(last) < brushWorld(h.point) * .08) return;
      g.samples.push(h.point.clone());
      const seg = []; for (let i = 1; i < g.samples.length; i++) { const a = g.samples[i - 1], b = g.samples[i]; seg.push(a.x, a.y, a.z, b.x, b.y, b.z); }
      OV.hl.set(seg, COL.hover);
    } else if (t === 'relax') {
      const h = hitAt(p.clientX, p.clientY); if (!h) return;
      const bv = brushVerts(h.point, brushWorld(h.point) / 2);
      if (bv.list.length && relaxVerts(bv.list, bv.wts, S.str * .6)) { g.changed = true; rebuild(); }
      OV.hl.set(ringAt(h), COL.ring);
    } else if (t === 'tweak' && g.grab) {
      const h = hitAt(p.clientX, p.clientY); let P = h ? h.point : null;
      if (!P) { const ray = setRay(p.clientX, p.clientY), q = new V3(); if (ray.intersectPlane(g.plane, q)) P = q; }
      if (!P) return;
      const d = P.clone().sub(g.p0);
      g.grab.forEach(({ i, w, o, mir, seam }) => { const dd = mir ? new V3(-d.x, d.y, d.z) : d; const q = o.clone().addScaledVector(dd, w); project(q); if (seam) q.x = M.x; V[i].copy(q); });
      g.changed = true; rebuild();
    }
  }
  function dragEnd(g) {
    const t = S.tool, pk = g.pk;
    clearHover();
    if (t === 'draw' && pk.kind === 'v') {
      if (!g.changed) return;
      if (g.merge >= 0) { const from = g.vi, to = g.merge; mergeVerts(from, to); finishLive('Topology: merge points'); C.toast('Points merged'); }
      else finishLive('Topology: move point');
    } else if (t === 'extend' && pk.kind === 'ext') commitExtend(pk.q);
    else if (t === 'strip') buildStrip(g.samples || []);
    else if (t === 'contour') buildContour(g.samples || []);
    else if ((t === 'relax' || t === 'tweak') && g.changed) finishLive(t === 'relax' ? 'Topology: relax' : 'Topology: tweak');
  }
  function tap(g) {
    const pk = g.pk, t = S.tool;
    if (pk.kind === 'ref') { setRefs([pk.obj], false); return; }
    if (t === 'draw') drawTap(pk);
    else if (t === 'extend') { if (pk.kind === 'ext') commitExtend(pk.q); else C.toast(F.length ? 'Tap beside an orange edge to grow a face from it' : 'Extend grows faces from open edges. Make a first quad with Draw or Strip.'); }
    else if (t === 'strip') C.toast('Draw a stroke across the surface to lay a strip of faces');
    else if (t === 'relax') { const bv = brushVerts(pk.hit.point, brushWorld(pk.hit.point) / 2); if (bv.list.length) { relaxVerts(bv.list, bv.wts, S.str * .6); finishLive('Topology: relax'); } }
    else if (t === 'contour') C.toast('Draw a stroke across the form. The ring is the cut your line makes through the reference.');
    else if (t === 'bridge' && pk.kind === 'open') bridgeTap(pk.key);
    else if (t === 'fill' && pk.kind === 'open') fillTap(pk.key);
    else if (t === 'loop' && pk.kind === 'edge') loopCut(pk.key);
    else if (t === 'delete') { if (pk.kind === 'v') deleteVertex(pk.vi); else if (pk.kind === 'f') deleteFace(pk.fi); }
  }
  function previewExtend(q) {
    if (!q) return;
    const A = V[q.ed.a], Bv = V[q.ed.b], a2 = q.sa >= 0 ? V[q.sa] : q.a2, b2 = q.sb >= 0 ? V[q.sb] : q.b2, poly = [A, Bv, b2, a2], seg = [], tri = [];
    poly.forEach((p, k) => { const n = poly[(k + 1) % 4]; seg.push(p.x, p.y, p.z, n.x, n.y, n.z); });
    [[0, 1, 2], [0, 2, 3]].forEach(t => t.forEach(i => tri.push(poly[i].x, poly[i].y, poly[i].z)));
    OV.hl.set(seg, COL.hover); OV.hf.mat.color.copy(lin(0xffd166)); OV.hf.set(tri);
  }
  function hover(e) {
    if (step === 'start' || step === 'check') return;
    clearHover();
    if (picking || !ensureGrid()) return;
    const t = S.tool, cx = e.clientX, cy = e.clientY;
    if (t === 'draw') {
      if (dotAt(cx, cy, 12) >= 0) return;
      const vi = pickVertex(cx, cy, 12);
      if (vi >= 0) { OV.hp.set(flat([V[vi]]), PCOL.pick); if (chain.length) paintChain(V[vi]); return; }
      const h = hitAt(cx, cy); if (!h) return;
      OV.hp.set(flat([h.point]), PCOL.ghost); if (chain.length) paintChain(h.point);
    } else if (t === 'extend') {
      const h = hitAt(cx, cy); if (!h) return; const key = pickEdge(cx, cy, 260, true); if (key === null) return;
      previewExtend(extendQuad(edgeInfo(key), h.point));
    } else if (t === 'contour') {
      const h = hitAt(cx, cy); if (h) OV.hp.set(flat([h.point]), PCOL.ghost);
    } else if (t === 'bridge' || t === 'fill') {
      const key = pickEdge(cx, cy, 24, true); if (key === null) return;
      const c = borderChain(key); if (c && !c.complex) OV.hl.set(borderSeg(c), COL.hover);
    } else if (t === 'strip' || t === 'relax' || t === 'tweak') {
      const h = hitAt(cx, cy); if (h) OV.hl.set(ringAt(h), COL.ring);
    } else if (t === 'loop') {
      const key = pickEdge(cx, cy, 18); if (key === null) return;
      const ring = ringOf(key), seg = [];
      if (ring) ring.forEach(({ fi, i }) => { const f = F[fi], a = _a.copy(V[f[i]]).add(V[f[(i + 1) % 4]]).multiplyScalar(.5), b = _b.copy(V[f[(i + 2) % 4]]).add(V[f[(i + 3) % 4]]).multiplyScalar(.5); seg.push(a.x, a.y, a.z, b.x, b.y, b.z); });
      else { const e = topo().E.get(key); seg.push(V[e.a].x, V[e.a].y, V[e.a].z, V[e.b].x, V[e.b].y, V[e.b].z); }
      OV.hl.set(seg, COL.hover);
    } else if (t === 'delete') {
      const vi = pickVertex(cx, cy, 12); if (vi >= 0) { OV.hp.set(flat([V[vi]]), PCOL.del); return; }
      const fi = pickFace(cx, cy); if (fi < 0) return;
      const f = F[fi], tri = []; for (let q = 1; q + 1 < f.length; q++) [f[0], f[q], f[q + 1]].forEach(i => tri.push(V[i].x, V[i].y, V[i].z));
      OV.hf.mat.color.copy(lin(0xff5a5a)); OV.hf.set(tri);
    }
  }

  /* ---------- frame loop: undo/redo, drags, hover ---------- */
  function tick() {
    if (!active) return;
    requestAnimationFrame(tick);
    try {
      if (target && !C.objs.includes(target)) { target = null; syncedGeo = null; V = []; F = []; chain = []; bump(); rebuild(); paintUI(); }
      else if (!target && lastTarget && C.objs.includes(lastTarget) && isRetopoMesh(lastTarget)) { adopt(lastTarget); rebuild(); paintUI(); }
      else if (target && target.geometry !== syncedGeo) { if (!G) { readTarget(target); syncedGeo = target.geometry; rebuild(); paintUI(); } }
      if (target && (target.layers.mask & 1)) hideObj(target);
      if (G && G.pend && G.dragging) { const p = G.pend; G.pend = null; dragMove(G, p); }
      if (hoverPend && !G) { const e = hoverPend; hoverPend = null; hover(e); }
    } catch (err) { console.warn('pj-retopo', err); }
  }

  /* ---------- keys ---------- */
  function onKey(e) {
    if (!active) return;
    const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    const s = $('#pjSearch'); if (s && !s.hidden) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key, lk = k.length === 1 ? k.toLowerCase() : k;
    const swallow = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    const byKey = { q: 'draw', e: 'extend', s: 'strip', c: 'contour', r: 'relax', g: 'tweak', l: 'loop', b: 'bridge', f: 'fill', x: 'delete' };
    if (byKey[lk]) { setTool(byKey[lk]); swallow(); }
    else if (lk === 'm') { toggleMirror(); swallow(); }
    else if (lk === 'n') { newObject(); swallow(); }
    else if (lk === 'h') { setStep(step === 'check' ? 'fix' : 'check'); swallow(); }
    else if (/^[1-4]$/.test(k)) { setStep(STEPS[+k - 1][0]); swallow(); }
    else if (k === 'Delete' || k === 'Backspace') { if (chain.length) { chain.pop(); paintChain(); paintUI(); } swallow(); }
    else if (k === 'Enter') { if (chain.length >= 3) { closeChain(); swallow(); } }
    else if (k === 'Escape') { if (G) cancelG(); else if (pendRing || lastRing || bridgeA) { resetRing(); bridgeA = null; paintChain(); paintUI(); } else if (chain.length) { chain = []; paintChain(); paintUI(); } else if (picking) { picking = false; paintUI(); } }
    else if (k === '[' || k === ']') { setSize(S.size * (k === ']' ? 1.15 : 1 / 1.15)); swallow(); }
  }

  /* ---------- panel ---------- */
  function setTool(t, say) {
    if (!TOOL[t]) return; S.tool = t; saveS(); if (active) { const k = STEP_TOOLS.build.includes(t) ? 'build' : 'fix'; if (step !== k) setStep(k); } chain = t === 'draw' ? chain : []; picking = false; if (t !== 'bridge') bridgeA = null;
    clearHover(); paintUI();
    const hint = $('#hint'); if (hint && active) hint.textContent = TOOL[t][3];
    if (say) C.toast(TOOL[t][1] + ': ' + TOOL[t][3]);
  }
  function setSize(v) { S.size = clamp(Math.round(v), 12, 240); saveS(); if (bar) { const i = bar.querySelector('[data-rt-k=size]'); if (i) i.value = S.size; } paintUI(); }
  function setRefs(list, all) {
    refAll = !!all; refs = refAll ? candidates() : list.filter(meshOK); picking = false; grid = null; gridSig = '';
    if (!ensureGrid()) { paintUI(); C.toast('Nothing to trace. Add or show a shape first.'); return; }
    if (!target && !S.fresh) { const t = refAll ? null : findTargetFor(refs[0]); if (t) { adopt(t); C.toast('Carrying on with ' + t.name); } }
    rebuild(); paintUI();
    if (!target) C.toast('Tracing over ' + (refAll ? 'every shape you can see' : refs[0].name));
  }
  function buildUI() {
    if (bar) return bar;
    bar = document.createElement('section'); bar.id = 'pjRetopoBar'; bar.setAttribute('aria-label', 'Retopo');
    const btn = (a, icon, label, title, cls) => '<button type="button"' + (cls ? ' class="' + cls + '"' : '') + ' data-rt-a="' + a + '" title="' + (title || label) + '">' + (icon ? svg(icon) : '') + '<span>' + label + '</span></button>';
    const range = (k, label, min, max, st, def, aria, tools) => '<label' + (tools ? ' data-for="' + tools + '"' : '') + '><span>' + label + ' <output data-rt-o="' + k + '"></output></span><input type="range" min="' + min + '" max="' + max + '" step="' + st + '" data-rt-k="' + k + '" data-def="' + def + '" aria-label="' + aria + '"></label>';
    const tools = k => '<div class="rt-tools" role="toolbar">' + STEP_TOOLS[k].map(t => '<button type="button" data-rt="' + t + '" aria-pressed="false" title="' + TOOL[t][1] + ' (' + TOOL[t][2] + ')">' + svg(t) + '<span>' + TOOL[t][1] + '</span></button>').join('') + '</div>';
    bar.innerHTML =
      '<div class="rt-steps" role="tablist" aria-label="Retopo steps">' + STEPS.map((x, i) => '<button type="button" role="tab" data-step="' + x[0] + '"><b>' + (i + 1) + '</b><span>' + x[1] + '</span></button>').join('') + '</div>' +
      '<div class="rt-stat" aria-live="polite"></div>' +
      '<div class="rt-body">' +
      '<div class="rt-pane" data-p="start">' +
        '<div class="rt-g"><small>Trace over</small><span class="rt-ref"></span><div class="rt-row">' + btn('pick', 'pick', 'Pick', 'Tap the shape you want to trace over') + btn('all', 'all', 'All', 'Trace over every shape you can see') + '</div>' + range('refop', 'See-through', .05, 1, .05, 1, 'How see-through the sculpt is') + '</div>' +
        '<div class="rt-g"><small>Let us start it</small>' + range('auto', 'Faces', 300, 8000, 100, 1500, 'How many faces to aim for') + '<div class="rt-row rt-size">' + btn('n800', '', 'Light', 'About 800 faces: background characters, weak phones') + btn('n2500', '', 'Medium', 'About 2,500 faces: a main character in a phone game') + btn('n6000', '', 'Rich', 'About 6,000 faces: close-ups and film') + '</div>' + btn('flow', 'auto', 'Make a first version', 'Faces follow the shape. Needs a closed mesh.', 'rt-done') + btn('auto', 'auto', 'Blocky version', 'Simple even grid. Needs a closed mesh.') + '</div>' +
        '<div class="rt-g"><small>Or do it yourself</small>' + btn('mirror', 'mirror', 'Same on both sides', 'Draw one side, the other side copies it (M)') + btn('hand', 'draw', 'Draw by hand', 'Go to Build') + btn('images', 'images', 'Picture guides', 'Reference pictures to trace') + '</div>' +
        '<div class="rt-g"><small>Object</small>' + btn('newobj', 'plus', 'New piece', 'Keep this one and start another (N)') + btn('joinall', 'bridge', 'Join pieces', 'Make all pieces for this shape into one mesh') + btn('fresh', 'done', 'Always start fresh', 'On: each visit starts a new piece. Off: carry on with the last one.') + '</div>' +
      '</div>' +
      '<div class="rt-pane" data-p="build">' + tools('build') + '</div>' +
      '<div class="rt-pane" data-p="fix">' + tools('fix') + '</div>' +
      '<div class="rt-pane" data-p="check"><div class="rt-list" aria-live="polite"></div>' +
        '<div class="rt-g"><small>Finish</small>' + btn('hide', 'done', 'Hide the sculpt after', 'Hides it, never deletes it') + btn('done', 'done', 'Finish', 'Go back to Model mode') + btn('next', 'auto', 'Next: UV & Paint', 'Finish and start painting it', 'rt-done') + '</div></div>' +
      '<p class="rt-help" data-p2="build fix"></p>' +
      '<div class="rt-g rt-tune" data-p2="build fix"><small>Settings</small>' + range('size', 'Size', 12, 240, 1, 60, 'Brush and strip size in pixels', 'strip relax tweak') + range('str', 'Strength', .05, 1, .05, .5, 'Smooth strength', 'relax') + range('ring', 'Points per ring', 4, 48, 1, 12, 'Points in each ring', 'contour') + '<span data-for="contour bridge">' + btn('newchain', 'chain', 'Start a new chain', 'The next ring will not join the last one (Esc)') + '</span>' + btn('snapon', 'snap', 'Stick to surface', 'On: points land on the sculpt. Off: they float, so you can block out free shapes.') + '</div>' +
      '<div class="rt-g" data-p2="fix"><small>Whole mesh</small><div class="rt-row">' + btn('relaxAll', 'relaxAll', 'Smooth all', 'Even out every face') + btn('snap', 'snap', 'Stick all', 'Put every point back on the sculpt') + '</div>' + btn('clear', 'clear', 'Delete all', 'Delete the whole new mesh. Undo brings it back.') + '</div>' +
      '</div>';
    bar.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.step) { setStep(b.dataset.step); return; }
      if (b.dataset.rt) { setTool(b.dataset.rt, matchMedia('(max-width:760px)').matches); return; }
      const a = b.dataset.rtA;
      if (/^n\d+$/.test(a)) { S.auto = +a.slice(1); bar.querySelector('[data-rt-k=auto]').value = S.auto; saveS(); paintUI(); }
      else if (a === 'hand') setStep('build'); else if (a === 'hide') { S.hide = !S.hide; saveS(); paintUI(); } else if (a === 'next') finish('paint');
      else if (a === 'mirror') toggleMirror(); else if (a === 'relaxAll') relaxAll(); else if (a === 'snap') snapAll(); else if (a === 'clear') clearAll();
      else if (a === 'newobj') newObject(); else if (a === 'joinall') joinAll();
      else if (a === 'fresh') { S.fresh = !S.fresh; saveS(); paintUI(); C.toast(S.fresh ? 'Every session now starts a new object' : 'Sessions carry on with the last object for a mesh'); }
      else if (a === 'snapon') { S.snap = !S.snap; saveS(); chain = []; paintChain(); paintUI(); C.toast(S.snap ? 'Snap on: points land on the surface' : 'Snap off: points float at the depth of the last point'); }
      else if (a === 'newchain') { resetRing(); bridgeA = null; paintChain(); paintUI(); C.toast('New chain: the next ring starts afresh at ' + S.ring + ' points'); }
      else if (a === 'auto') autoQuads(); else if (a === 'flow') flowQuads(); else if (a === 'pick') { picking = true; chain = []; clearHover(); paintUI(); C.toast('Tap the shape to trace over'); }
      else if (a === 'all') setRefs([], true); else if (a === 'images') { if (window.PJRefImages) window.PJRefImages.toggle(); else C.toast('Reference images did not load'); } else if (a === 'done') finish();
    });
    bar.addEventListener('input', e => {
      const k = e.target.dataset && e.target.dataset.rtK; if (!k) return;
      const v = parseFloat(e.target.value); if (!Number.isFinite(v)) return;
      if (k === 'size') S.size = clamp(Math.round(v), 12, 240); else if (k === 'str') S.str = clamp(v, .05, 1); else if (k === 'auto') S.auto = clamp(Math.round(v), 300, 8000); else if (k === 'refop') S.refop = clamp(v, .05, 1); else if (k === 'ring') { S.ring = clamp(Math.round(v), 4, 48); resetRing(); paintChain(); }
      saveS(); paintUI();
    });
    bar.querySelector('[data-rt-k=size]').value = S.size; bar.querySelector('[data-rt-k=str]').value = S.str; bar.querySelector('[data-rt-k=auto]').value = S.auto; bar.querySelector('[data-rt-k=ring]').value = S.ring; bar.querySelector('[data-rt-k=refop]').value = S.refop;
    const shell = $('#shell'); (shell || document.body).append(bar);
    return bar;
  }
  function counts() { const b = bake(); let q = 0, t = 0; b.faces.forEach(f => { if (f.length === 4) q++; else t++; }); return { q, t, v: b.P.length / 3 }; }
  function paintUI() {
    if (!bar) return;
    bar.querySelectorAll('[data-rt]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.rt === S.tool)));
    const c = counts(), txt = c.q || c.t ? (c.q + c.t).toLocaleString() + (c.q + c.t === 1 ? ' face' : ' faces') + (M.on ? ', both sides match' : '') : chain.length ? chain.length + ' of 4 points' : 'No faces yet';
    bar.querySelector('.rt-stat').textContent = txt; bar.dataset.at = step;
    bar.querySelectorAll('[data-step]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.step === step)));
    bar.querySelectorAll('[data-p]').forEach(p => { p.hidden = p.dataset.p !== step; }); bar.querySelectorAll('[data-p2]').forEach(p => { p.hidden = !p.dataset.p2.split(' ').includes(step); });
    bar.querySelectorAll('[data-for]').forEach(p => { p.hidden = !p.dataset.for.split(' ').includes(S.tool); });
    ['800', '2500', '6000'].forEach(n => bar.querySelector('[data-rt-a=n' + n + ']').setAttribute('aria-pressed', String(S.auto === +n))); bar.querySelector('[data-rt-a=hide]').setAttribute('aria-pressed', String(S.hide)); bar.querySelector('[data-rt-a=next]').disabled = !F.length; bar.querySelector('[data-rt-a=flow]').disabled = !refs.length && !refAll; paintList();
    const mb = bar.querySelector('[data-rt-a=mirror]'); mb.setAttribute('aria-pressed', String(M.on));
    bar.querySelector('[data-rt-a=fresh]').setAttribute('aria-pressed', String(S.fresh)); bar.querySelector('[data-rt-a=snapon]').setAttribute('aria-pressed', String(S.snap));
    bar.querySelector('[data-rt-a=newobj]').disabled = !target && !F.length; bar.querySelector('[data-rt-a=joinall]').disabled = C.objs.filter(isRetopoMesh).length < 2;
    bar.querySelector('[data-rt-o=size]').textContent = S.size + ' px'; bar.querySelector('[data-rt-o=str]').textContent = Math.round(S.str * 100) + '%'; bar.querySelector('[data-rt-o=auto]').textContent = S.auto.toLocaleString(); bar.querySelector('[data-rt-o=ring]').textContent = S.ring; bar.querySelector('[data-rt-o=refop]').textContent = Math.round(S.refop * 100) + '%'; applyRefOp();
    bar.querySelector('[data-rt-a=newchain]').disabled = !(pendRing || lastRing || bridgeA);
    const ref = bar.querySelector('.rt-ref'); ref.textContent = picking ? 'Tap a shape…' : refAll ? 'Every shape you can see' : refs.length ? refs.map(o => o.name).join(', ') : 'Nothing yet: tap Pick';
    bar.querySelector('[data-rt-a=pick]').setAttribute('aria-pressed', String(picking)); bar.querySelector('[data-rt-a=all]').setAttribute('aria-pressed', String(refAll));
    bar.querySelector('[data-rt-a=auto]').disabled = !window.PJSculptPlus || !refs.length;
    ['relaxAll', 'snap', 'clear'].forEach(a => { bar.querySelector('[data-rt-a=' + a + ']').disabled = !F.length && !(a === 'clear' && chain.length); });
    bar.querySelector('.rt-help').textContent = picking || !refs.length ? 'Go to Start and pick the shape to trace over.' : TOOL[S.tool][3] + (M.on ? ' Draw on one side only; the other side copies it.' : '');
  }

  /* ---------- enter / leave ---------- */
  const wsBtn = n => [...document.querySelectorAll('#ws button')].find(b => (b.dataset.workspace || b.textContent.trim()) === n);
  const wsIsRetopo = () => B.dataset.ws === 'Retopo';
  function activate() {
    if (active) return;
    active = true;
    if (C.mode === 'edit' || C.mode === 'pose') { try { C.setMode('object'); } catch (e) { /* stay */ } }
    B.classList.add('pj-retopo');
    buildUI(); if (bar.parentElement !== $('#shell') && $('#shell')) $('#shell').append(bar);
    if (!OV) OV = makeOverlays();
    C.scene.add(OV.grp);
    target = null; refs = []; refAll = false; picking = false; V = []; F = []; chain = []; M.on = false; bump();
    const s = C.sel;
    if (s && C.objs.includes(s) && isRetopoMesh(s)) {
      const meta = s.geometry.userData.pjRetopo; refAll = !!meta.all;
      refs = refAll ? [] : (meta.refs || []).map(id => C.objs.find(o => o.userData && o.userData.id === id)).filter(Boolean);
      if (!refAll && !refs.length) { const c = candidates().filter(o => o !== s); if (c.length === 1) refs = c; }
      adopt(s);
    } else if (s && C.objs.includes(s) && meshOK(s)) {
      ensureIds(); refs = [s]; const t = S.fresh ? null : findTargetFor(s); if (t) adopt(t);
    } else {
      const c = candidates(); if (c.length === 1) { ensureIds(); refs = c; const t = S.fresh ? null : findTargetFor(c[0]); if (t) adopt(t); }
    }
    ensureGrid(); if (!M.on) M.x = mirrorX();
    rebuild(); step = ''; setStep(F.length ? 'build' : 'start', true);
    const hint = $('#hint'); if (hint) hint.textContent = refs.length ? TOOL[S.tool][3] : 'Tap the shape to trace over';
    C.toast(refs.length ? target ? 'Carrying on with ' + target.name : 'Tracing over ' + (refAll ? 'every shape you can see' : refs[0].name) : 'Tap Pick, then tap the shape to trace over');
    dispatchEvent(new Event('resize'));
    requestAnimationFrame(tick);
  }
  function deactivate() {
    if (!active) return;
    active = false;
    if (G) cancelG(); hoverPend = null; chain = []; picking = false;
    if (OV) { clearHover(); C.scene.remove(OV.grp); }
    checkOn = false; chkInfo = null; clearTimeout(chkT);
    B.classList.remove('pj-retopo');
    unhideAll(); applyRefOp();
    const t = target && C.objs.includes(target) ? target : null;
    if (t && (!C.sel || refs.includes(C.sel) || !C.objs.includes(C.sel))) C.select(t);
    target = null; refs = []; grid = null; gridSig = ''; V = []; F = []; bump();
    dispatchEvent(new Event('resize'));
  }
  function enter() { if (wsIsRetopo()) { activate(); return; } const b = wsBtn('Retopo'); if (b) b.click(); else { B.dataset.ws = 'Retopo'; } }
  function exit() { if (!wsIsRetopo()) { deactivate(); return; } const b = wsBtn('Model') || wsBtn('Layout'); if (b) b.click(); else { delete B.dataset.ws; deactivate(); } }
  new MutationObserver(() => { if (wsIsRetopo()) activate(); else deactivate(); }).observe(B, { attributes: true, attributeFilter: ['data-ws'] });

  /* listeners: window capture, so they run before the editor's own canvas handlers */
  addEventListener('pointerdown', onDown, true);
  addEventListener('pointermove', onMove, true);
  addEventListener('pointerup', onUp, true);
  addEventListener('pointercancel', onUp, true);
  addEventListener('keydown', onKey, true);
  C.cv.addEventListener('pointerleave', onLeave);

  /* ---------- styles ---------- */
  if (!document.getElementById('pj-retopo-css')) {
    const st = document.createElement('style'); st.id = 'pj-retopo-css';
    st.textContent = [
      '#shell>#pjRetopoBar{display:none}',
      'body.pj-retopo{--pj-rail-w:216px}',
      'html body.pj-retopo #shell>#bench,html body.pj-retopo #shell>#brush:not(.floating-window),html body.pj-retopo #extra>#bopts,html body.pj-retopo #shell>#e8,html body.pj-retopo.pj-rail:not(.classic) #shell>#dock{display:none!important}',
      'html body.pj-retopo.pj-rail:not(.classic) #shell>#pjRetopoBar{grid-area:rail;display:flex;flex-direction:column;gap:8px;min-width:0;min-height:0;padding:6px;overflow:hidden;border-radius:12px;background:var(--panel);color:var(--ink);font-size:12px}',
      '#pjRetopoBar [hidden]{display:none!important}',
      '#pjRetopoBar button{display:flex;align-items:center;justify-content:center;gap:6px;min-width:0;min-height:40px;padding:0 8px;border:0;border-radius:10px;background:color-mix(in srgb,var(--ink) 9%,transparent);color:var(--ink);font:600 12px system-ui,sans-serif;line-height:1.15;cursor:pointer}',
      '#pjRetopoBar button[aria-pressed=true],#pjRetopoBar button[aria-selected=true],#pjRetopoBar .rt-done{background:var(--acc);color:var(--accink)}',
      '#pjRetopoBar button:disabled{opacity:.45;cursor:default}#pjRetopoBar button:focus-visible{outline:2px solid var(--ink);outline-offset:-2px}',
      '#pjRetopoBar svg{width:18px;height:18px;flex:none;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}',
      '#pjRetopoBar .rt-steps{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;flex:none}#pjRetopoBar .rt-steps button{flex-direction:column;gap:1px;min-height:48px;padding:2px}#pjRetopoBar .rt-steps b{font-size:10px;opacity:.7}',
      '#pjRetopoBar .rt-stat{flex:none;padding:0 4px;color:var(--mut);font-variant-numeric:tabular-nums}',
      '#pjRetopoBar .rt-body{display:flex;flex-direction:column;gap:8px;flex:1 1 auto;min-height:0;overflow:hidden auto;overscroll-behavior:contain;scrollbar-width:thin;touch-action:pan-y}#pjRetopoBar .rt-body>*{flex:none}',
      '#pjRetopoBar .rt-pane,#pjRetopoBar .rt-list{display:flex;flex-direction:column;gap:8px;min-width:0}',
      '#pjRetopoBar .rt-tools{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}#pjRetopoBar .rt-tools button{flex-direction:column;gap:3px;min-height:54px;padding:4px 2px;font-size:11px}#pjRetopoBar .rt-tools svg{width:22px;height:22px}#pjRetopoBar [data-p=fix] .rt-tools{grid-template-columns:repeat(2,minmax(0,1fr))}',
      '#pjRetopoBar .rt-g{display:flex;flex-direction:column;gap:6px;min-width:0;padding:8px;border-radius:12px;background:color-mix(in srgb,var(--ink) 5%,transparent)}#pjRetopoBar .rt-g>small{font-size:12px;font-weight:700;color:var(--mut)}#pjRetopoBar .rt-g>span button{width:100%}',
      '#pjRetopoBar label{display:flex;flex-direction:column;gap:1px;min-width:0}#pjRetopoBar label>span{display:flex;justify-content:space-between;gap:4px;color:var(--mut)}#pjRetopoBar output{color:var(--ink);font-variant-numeric:tabular-nums}#pjRetopoBar input[type=range]{width:100%;min-width:0;height:28px;margin:0;accent-color:var(--acc)}',
      '#pjRetopoBar .rt-row{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:4px}#pjRetopoBar .rt-size button{padding:0 2px}',
      '#pjRetopoBar .rt-ref{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700}',
      '#pjRetopoBar .rt-help{margin:0;padding:0 4px;color:var(--mut);line-height:1.4}',
      '#pjRetopoBar .rt-v{padding:9px 10px;border-radius:12px;font-weight:700;line-height:1.3;background:color-mix(in srgb,var(--ink) 8%,transparent)}#pjRetopoBar .rt-v.good{background:#1f7a4d;color:#fff}#pjRetopoBar .rt-v.warn{background:#ffd166;color:#241a00}#pjRetopoBar .rt-v.bad{background:#b3323a;color:#fff}#pjRetopoBar .rt-q{padding:0 4px;color:var(--mut)}',
      '#pjRetopoBar .rt-f{display:flex;flex-direction:column;gap:5px;padding:8px;border-radius:12px;background:color-mix(in srgb,var(--ink) 5%,transparent)}#pjRetopoBar .rt-ft{display:flex;gap:7px;align-items:center;font-weight:700}#pjRetopoBar .rt-ft b{min-width:24px;padding:2px 6px;border-radius:99px;text-align:center;background:color-mix(in srgb,var(--ink) 16%,transparent);font-variant-numeric:tabular-nums}#pjRetopoBar .rt-f.bad .rt-ft b{background:#b3323a;color:#fff}#pjRetopoBar .rt-f small{color:var(--mut);line-height:1.35}',
      '@media (pointer:coarse){#pjRetopoBar button{min-height:44px}}',
      '@media (orientation:landscape) and (max-height:540px){#pjRetopoBar .rt-steps button{min-height:44px}#pjRetopoBar .rt-stat{display:none}}',
      /* small screens: nothing here needs the timeline, the display row or the split-view row, and drawing needs the space */
      '@media (max-width:760px),(max-height:540px){html body.pj-retopo #shell#shell>#tl#tl,html body.pj-retopo #pjBottomBar#pjBottomBar,html body.pj-retopo #shell#shell>#vhead>:not(#nav):not(:has(#nav)){display:none!important}}',
      /* phones held upright: the panel lies under the view, so the view keeps the full width */
      '@media (max-width:760px) and (orientation:portrait),(max-width:760px) and (min-height:541px){',
      ' body.pj-retopo{--pj-rail-w:0px}html body.pj-retopo.pj-rail:not(.classic) #shell#shell{column-gap:0!important}',
      ' html body.pj-retopo.pj-rail:not(.classic) #shell>#pjRetopoBar{grid-area:bset;gap:6px}',
      ' #pjRetopoBar .rt-steps button{min-height:44px;flex-direction:row;gap:6px}#pjRetopoBar .rt-stat{display:none}',
      ' #pjRetopoBar .rt-body{max-height:min(236px,29dvh)}#pjRetopoBar:is([data-at=build],[data-at=fix]) .rt-body{max-height:112px}',
      ' #pjRetopoBar .rt-tools,#pjRetopoBar [data-p=fix] .rt-tools{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr)}#pjRetopoBar .rt-tools button{min-height:52px}',
      '}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ---------- API ---------- */
  function commands() {
    const go = f => () => { enter(); setTimeout(f, 0); };
    return TOOLS.map(([k, l]) => ['Retopo: ' + l, go(() => setTool(k))]).concat([
      ['Retopo: Same on both sides', go(toggleMirror)], ['Retopo: Blocky first version', go(autoQuads)], ['Retopo: Make a first version', go(flowQuads)], ['Retopo: Smooth all', go(relaxAll)],
      ['Retopo: Stick all to the surface', go(snapAll)], ['Retopo: Check the mesh', go(() => setStep('check'))], ['Retopo: Start a new ring chain', go(() => { resetRing(); bridgeA = null; paintChain(); paintUI(); })], ['Retopo: Finish', exit]
    ]);
  }
  window.PJRetopo = Object.freeze({
    enter, exit, commands, setTool, useRef: o => { if (active && o) setRefs([o], false); }, toggleMirror, autoQuads, flowQuads, relaxAll, snapAll, setStep, step: () => step, fixFlips, fixStretch, fixLoose, showNext, finish,
    isActive: () => active,
    state: () => { const c = counts(); return { active, tool: S.tool, size: S.size, mirror: M.on, mirrorX: M.x, verts: V.length, faces: F.length, quads: c.q, tris: c.t, bakedVerts: c.v, chain: chain.length, picking, target: target ? target.name : null, refs: refs.map(o => o.name), refAll, open: [...topo().E.values()].filter(e => e.open).length, avgEdge }; },
    faces: () => F.map(f => f.slice()), verts: () => V.map(v => v.toArray()),
    check: on => { if (on !== undefined) toggleCheck(on); return runCheck(true); },
    /* test hooks: the same paths the gestures use, without a pointer */
    _t: { plane: pts => { const q = strokePlane(pts.map(p => new V3(p[0], p[1], p[2]))); return q && { n: q.n.toArray(), d: q.d }; }, contour: pts => buildContour(pts.map(p => new V3(p[0], p[1], p[2]))), bridge: key => bridgeTap(key), fill: key => fillTap(key), border: key => borderChain(key), openKeys: () => [...topo().E.entries()].filter(([, e]) => e.open).map(([k]) => k), ring: () => ({ pend: pendRing ? pendRing.pts.length : 0, last: liveRing() ? lastRing.idx.length : 0 }) }
  });
})();
