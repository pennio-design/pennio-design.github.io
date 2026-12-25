/* PJ Studio script presets.
   Each preset is real code for the script worker (pj.createSphere, pj.createBox,
   pj.createCylinder, pj.group, pj.setMaterial, pj.writeVirtualFile, console).
   They are written as functions so the browser checks their syntax; the editor
   receives the function body as text. Edit the CAPITALISED settings at the top
   of a preset, then Run. One run is one undo step. Limit: 500 scene commands. */
(function () {
  "use strict";

  /* Shared helpers, pasted into every preset that uses them. Y is up, the
     figure faces +Z, units are metres. seg() lays an ellipsoid along a line,
     so a muscle's long axis follows its fibres from origin to insertion. */
  function helpers() {
    /* Helpers (function declarations, so the preset above can call them).
       Y is up, the figure faces +Z, units are metres. */
    function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
    function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
    function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
    function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
    function len(a) { return Math.hypot(a[0], a[1], a[2]); }
    function unit(a) { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
    function lerp(a, b, t) { return add(a, mul(sub(b, a), t)); }
    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    /* Rotation (three.js XYZ Euler) that turns local Y into dir and local Z
       toward hint, which is projected off dir first. */
    function orient(dir, hint) {
      const Y = unit(dir);
      let h = sub(hint, mul(Y, dot(hint, Y)));
      if (len(h) < 1e-6) { h = Math.abs(Y[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]; h = sub(h, mul(Y, dot(h, Y))); }
      const Z = unit(h), X = cross(Y, Z);
      const y = Math.asin(clamp(Z[0], -1, 1));
      if (Math.abs(Z[0]) < 0.9999999) return [Math.atan2(-Z[1], Z[2]), y, Math.atan2(-Y[0], X[0])];
      return [Math.atan2(X[1], Y[1]), y, 0];
    }
    var groups_, lp_ = null;
    /* Low poly: after lowpoly(8), every form, blob and cylinder is faceted with
       8 sides (6 chunky, 12 smoother); steps adds rings between the ones given.
       lowpoly(0) goes back to smooth. */
    function lowpoly(sides, steps) { lp_ = sides ? { sides, steps: steps || 1 } : null; }
    function facet(o, kind) {
      if (!lp_) return o;
      const n = lp_.sides;
      o.flat = true;
      o.segments = kind === "form" ? [n, lp_.steps, 2] : kind === "blob" ? [n, Math.max(3, Math.round(n * 0.75))] : n;
      return o;
    }
    function keep(g, id) { groups_ = groups_ || Object.create(null); (groups_[g] = groups_[g] || []).push(id); return id; }
    /* Ellipsoid from a to b: its long axis follows the line. w = half width,
       t = half thickness (toward hint), k scales the length (1 = ends touch a and b). */
    function seg(name, g, a, b, w, t, hint, k) {
      const d = sub(b, a), L = len(d) / 2 * (k || 1);
      return keep(g, pj.createSphere(name, facet({ radius: [w, L, t], pos: lerp(a, b, 0.5), rot: orient(d, hint || [0, 0, 1]) }, "blob")));
    }
    /* Tapered form from a to b. rings: [t (0 at a, 1 at b), rx, rz, xOff, zOff];
       rz and zOff point toward hint, rx and xOff across it. s = 1 or -1 mirrors xOff. */
    function form(name, g, a, b, rings, hint, opts, s) {
      const d = sub(b, a), L = len(d), o = opts || {};
      return keep(g, pj.createForm(name, facet({ pos: a, rot: orient(d, hint || [0, 0, 1]), power: o.power || 2, caps: o.caps == null ? [1, 1] : o.caps,
        rings: rings.map(r => [r[0] * L, r[1], r[2], (r[3] || 0) * (s || 1), r[4] || 0]) }, "form")));
    }
    function blob(name, g, c, r, rot) { return keep(g, pj.createSphere(name, facet({ radius: r, pos: c, rot: rot || [0, 0, 0] }, "blob"))); }
    function box(name, g, c, size, rot) { return keep(g, pj.createBox(name, { size, pos: c, rot: rot || [0, 0, 0] })); }
    function cyl(name, g, a, b, r0, r1, hint) {
      const d = sub(b, a);
      return keep(g, pj.createCylinder(name, facet({ rBottom: r0, rTop: r1 == null ? r0 : r1, height: len(d), pos: lerp(a, b, 0.5), rot: orient(d, hint || [0, 0, 1]) }, "cyl")));
    }
    /* Run f once per side: s = 1 is the figure's left (+X), s = -1 its right. */
    function sides(f) { f(1, "L", p => [p[0], p[1], p[2]]); f(-1, "R", p => [-p[0], p[1], p[2]]); }
    /* One group and one material per colour group. */
    function finish(colours, rootName) {
      const all = groups_ || {}, ids = [];
      Object.keys(all).forEach(g => {
        const gid = pj.group(rootName + " / " + g, all[g]);
        pj.setMaterial(gid, { roughness: 0.6, metalness: 0, ...(colours[g] || { color: "#bbbbbb" }) });
        ids.push(gid);
      });
      return ids;
    }
    /* Mesh building. V is a flat vertex list [x, y, z, ...] and F a flat face
       list [4, a, b, c, d, ...], filled by mbox, mbeam and your own loops, then
       turned into one object by mesh(). One mesh is one scene command, so a wall
       of 600 bricks costs the same as a single box. */
    function mesh(name, g, V, F, flat) { return keep(g, pj.createMesh(name, { verts: V, faces: F, flat: flat !== false })); }
    /* Turn the faces added since index f0 so they face away from point c (inv: toward it). Convex shapes only. */
    function outward(V, F, f0, c, inv) {
      for (let i = f0; i < F.length;) {
        const n = F[i], idx = F.slice(i + 1, i + 1 + n), p = idx.map(k => [V[3 * k], V[3 * k + 1], V[3 * k + 2]]);
        const nrm = cross(sub(p[1], p[0]), sub(p[2], p[0])), m = mul(p.reduce(add, [0, 0, 0]), 1 / n), s = dot(nrm, sub(m, c));
        if (inv ? s > 0 : s < 0) idx.reverse().forEach((k, j) => { F[i + 1 + j] = k; });
        i += n + 1;
      }
    }
    /* Axis box at c with size s, turned ry radians about Y. */
    function mbox(V, F, c, s, ry) {
      const n = V.length / 3, ca = Math.cos(ry || 0), sa = Math.sin(ry || 0), f0 = F.length;
      for (let i = 0; i < 8; i++) {
        const x = ((i & 1) - 0.5) * s[0], y = (((i >> 1) & 1) - 0.5) * s[1], z = (((i >> 2) & 1) - 0.5) * s[2];
        V.push(c[0] + x * ca + z * sa, c[1] + y, c[2] - x * sa + z * ca);
      }
      [[0, 2, 3, 1], [4, 5, 7, 6], [1, 3, 7, 5], [0, 4, 6, 2], [2, 6, 7, 3], [0, 1, 5, 4]].forEach(q => F.push(4, n + q[0], n + q[1], n + q[2], n + q[3]));
      outward(V, F, f0, c);
    }
    /* Square-section beam from a to b, w wide (across) and t deep (toward hint, default up). */
    function mbeam(V, F, a, b, w, t, hint) {
      const d = unit(sub(b, a)); let s = cross(d, hint || [0, 1, 0]); if (len(s) < 1e-6) s = cross(d, [1, 0, 0]);
      s = unit(s); const u = unit(cross(s, d)), n = V.length / 3, f0 = F.length;
      [a, b].forEach(p => [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([i, j]) => { const q = add(p, add(mul(s, i * w / 2), mul(u, j * t / 2))); V.push(q[0], q[1], q[2]); }));
      [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].forEach(q => F.push(4, n + q[0], n + q[1], n + q[2], n + q[3]));
      outward(V, F, f0, lerp(a, b, 0.5));
    }
    /* Smooth value noise in 2D, seeded by reseed(); about 0 to 1. */
    function noise2(x, y) {
      const hash = (i, j) => { let h = (i * 374761393 + j * 668265263 + seed_ * 2654435761) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      return (hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u) * (1 - v) + (hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u) * v;
    }
    /* Turn a profile into a solid of revolution about the vertical axis through c. prof is [[radius, y], ...] run up the
       outside and back down the inside, with the solid on its left; start and end on the axis (radius 0) for a closed
       solid. seg is the number of sides. */
    function lathe(V, F, prof, seg, c) {
      c = c || [0, 0, 0]; const P = prof.length, idx = [];
      for (let k = 0; k < P; k++) {
        const row = [];
        if (prof[k][0] < 1e-6) { V.push(c[0], c[1] + prof[k][1], c[2]); const v = V.length / 3 - 1; for (let j = 0; j < seg; j++) row.push(v); }
        else for (let j = 0; j < seg; j++) { const a = 2 * Math.PI * j / seg; V.push(c[0] + prof[k][0] * Math.cos(a), c[1] + prof[k][1], c[2] + prof[k][0] * Math.sin(a)); row.push(V.length / 3 - 1); }
        idx.push(row);
      }
      for (let k = 0; k < P - 1; k++) for (let j = 0; j < seg; j++) {
        const j1 = (j + 1) % seg, q = [idx[k][j], idx[k + 1][j], idx[k + 1][j1], idx[k][j1]].filter((v, i, a) => v !== a[(i + 1) % a.length]);
        if (q.length >= 3) F.push(q.length, ...q);
      }
    }
    var seed_ = 7;
    function rand() { seed_ = (seed_ * 16807) % 2147483647; return (seed_ - 1) / 2147483646; }
    function rnd(lo, hi) { return lo + (hi - lo) * rand(); }
    function reseed(s) { seed_ = (s % 2147483646) + 1; }
  }

  function anatomy() {
    /* Anatomy blockout: adult male, 8 heads, A-pose.
       Built the way a sculptor blocks a figure: first continuous core forms
       (ribcage, abdomen, pelvis, and one core per limb segment that overlaps
       the joints), then each muscle laid on top from origin to insertion, so
       its long axis runs the way the fibres run and the outline never breaks.
       Colours follow the usual blockout sheet: one colour per muscle group. */
    const HEIGHT = 1.8;      // metres, top of head to floor
    const ARM_ANGLE = 40;    // degrees from the body (0 = arms down, 90 = T-pose)
    const BUILD = 1;         // 0.85 lean, 1 average, 1.15 heavy: scales muscle bulk, not bone

    const u = HEIGHT / 1.8;                    // drawn at 1.8 m, then scaled
    const P = (x, y, z) => [x * u, y * u, z * u];
    const B = v => v * u;                      // bone and core sizes
    const W = v => v * u * BUILD;              // muscle sizes
    const rad = ARM_ANGLE * Math.PI / 180;

    /* Head: cranium, face mass, jaw, brow, nose, chin, ears */
    blob("Cranium", "head", P(0, 1.705, -0.012), [B(0.074), B(0.092), B(0.096)]);
    seg("Face", "head", P(0, 1.70, 0.03), P(0, 1.588, 0.045), B(0.058), B(0.056), [0, 0, 1], 1.05);
    blob("Jaw", "head", P(0, 1.602, 0.022), [B(0.057), B(0.03), B(0.058)]);
    blob("Chin", "head", P(0, 1.586, 0.068), [B(0.022), B(0.018), B(0.016)]);
    seg("Nose", "head", P(0, 1.69, 0.086), P(0, 1.646, 0.104), B(0.012), B(0.012), [0, 0, 1]);
    sides((s, n, m) => {
      blob("Brow " + n, "head", m(P(0.029, 1.704, 0.076)), [B(0.03), B(0.012), B(0.016)], [0, 0, -0.12 * s]);
      blob("Ear " + n, "head", m(P(0.076, 1.668, -0.008)), [B(0.011), B(0.029), B(0.019)], [0.15, 0, -0.1 * s]);
    });

    /* Neck */
    seg("Neck", "neck", P(0, 1.465, -0.005), P(0, 1.625, -0.022), B(0.05), B(0.048), [0, 0, 1], 1.1);
    sides((s, n, m) => seg("Sternocleidomastoid " + n, "neck", m(P(0.058, 1.632, -0.012)), m(P(0.016, 1.478, 0.055)), W(0.015), W(0.013), [s, 0, 0.6]));

    /* Torso cores */
    blob("Ribcage", "base", P(0, 1.315, 0.0), [B(0.135), B(0.165), B(0.105)], [-0.12, 0, 0]);
    blob("Abdomen", "base", P(0, 1.13, 0.02), [B(0.118), B(0.13), B(0.085)]);
    blob("Pelvis", "base", P(0, 0.975, -0.005), [B(0.15), B(0.085), B(0.098)]);

    /* Trunk muscles */
    sides((s, n, m) => {
      seg("Trapezius upper " + n, "traps", m(P(0.03, 1.56, -0.035)), m(P(0.165, 1.468, -0.025)), W(0.03), W(0.026), [0, 1, -0.3]);
      /* Trapezius as a kite: middle fibres run across to the shoulder blade, lower fibres up from mid-spine */
      seg("Trapezius middle " + n, "traps", m(P(0.012, 1.43, -0.1)), m(P(0.15, 1.45, -0.055)), W(0.04), W(0.015), [0.2 * s, 0.3, -1]);
      seg("Trapezius lower " + n, "traps", m(P(0.01, 1.17, -0.1)), m(P(0.11, 1.41, -0.085)), W(0.035), W(0.014), [0.3 * s, 0, -1]);
      blob("Infraspinatus " + n, "back", m(P(0.095, 1.35, -0.088)), [W(0.05), W(0.045), W(0.02)], [0, 0.35 * s, 0]);
      seg("Teres " + n, "back", m(P(0.1, 1.3, -0.08)), m(P(0.165, 1.37, -0.04)), W(0.022), W(0.02), [0, 0, -1]);
      seg("Pectoralis " + n, "pecs", m(P(0.025, 1.345, 0.095)), m(P(0.175, 1.4, 0.04)), W(0.066), W(0.025), [0, 0.15, 1], 1.1);
      seg("Serratus " + n, "obliques", m(P(0.115, 1.32, 0.07)), m(P(0.13, 1.22, 0.06)), W(0.028), W(0.018), [s, 0, 1]);
      seg("External oblique " + n, "obliques", m(P(0.122, 1.21, 0.045)), m(P(0.118, 1.02, 0.035)), W(0.04), W(0.045), [s, 0, 0.6]);
      seg("Latissimus " + n, "back", m(P(0.145, 1.33, -0.05)), m(P(0.07, 1.06, -0.085)), W(0.068), W(0.03), [s * 0.5, 0, -1]);
      seg("Erector spinae " + n, "back", m(P(0.032, 1.28, -0.095)), m(P(0.036, 1.0, -0.1)), W(0.024), W(0.02), [0, 0, -1]);
      seg("Gluteus maximus " + n, "glutes", m(P(0.055, 0.99, -0.095)), m(P(0.115, 0.87, -0.065)), W(0.08), W(0.055), [0.3 * s, 0, -1]);
      seg("Gluteus medius " + n, "glutes", m(P(0.135, 1.02, -0.03)), m(P(0.145, 0.93, -0.03)), W(0.038), W(0.04), [s, 0, 0]);
    });
    /* Rectus abdominis: three flat pairs on the abdomen's surface, then the lower belly */
    [[1.235, 0.092], [1.165, 0.1], [1.095, 0.103]].forEach(([y, z], i) => sides((s, n, m) =>
      blob("Rectus abdominis " + (i + 1) + " " + n, "abs", m(P(0.037, y, z)), [W(0.037), B(0.036), W(0.013)], [0, 0, -0.04 * s])));
    blob("Rectus abdominis lower", "abs", P(0, 1.025, 0.08), [W(0.058), B(0.05), W(0.017)]);

    /* Arms: A-pose, slight bend, palms toward the thighs */
    sides((s, n, m) => {
      const dA = [Math.sin(rad), -Math.cos(rad), 0];
      const dF = unit([Math.sin(rad * 0.9), -Math.cos(rad * 0.9), 0.12]);
      const S = P(0.17, 1.43, 0.0), E = add(S, mul(dA, B(0.29))), Wr = add(E, mul(dF, B(0.25)));
      const front = [0, 0, 1], out = [Math.cos(rad), Math.sin(rad), 0];
      const at = (o, d, t, side, k) => add(add(o, mul(d, B(t))), mul(side, B(k)));
      seg("Upper arm core " + n, "base", m(S), m(E), B(0.04), B(0.042), [0, 0, 1], 1.12);
      seg("Forearm core " + n, "base", m(E), m(Wr), B(0.034), B(0.03), [0, 0, 1], 1.1);
      seg("Deltoid " + n, "delts", m(P(0.162, 1.478, 0.0)), m(add(P(0.162, 1.478, 0.005), mul(dA, B(0.14)))), W(0.055), W(0.058), [s, 0, 0], 1.2);
      seg("Biceps " + n, "arms", m(at(S, dA, 0.07, front, 0.02)), m(at(S, dA, 0.25, front, 0.022)), W(0.036), W(0.03), [0, 0, 1]);
      seg("Triceps " + n, "arms", m(at(S, dA, 0.03, front, -0.022)), m(at(S, dA, 0.27, front, -0.024)), W(0.04), W(0.032), [0, 0, -1]);
      seg("Brachioradialis " + n, "forearms", m(at(S, dA, 0.2, out, 0.02)), m(at(E, dF, 0.16, out, 0.008)), W(0.03), W(0.028), [s * out[0], s * out[1], 0.5]);
      seg("Forearm flexors " + n, "forearms", m(at(E, dF, 0.0, out, -0.018)), m(at(E, dF, 0.17, out, -0.008)), W(0.03), W(0.026), [0, 0, 1]);
      seg("Forearm extensors " + n, "forearms", m(at(E, dF, 0.02, front, -0.018)), m(at(E, dF, 0.17, front, -0.008)), W(0.028), W(0.024), [0, 0, -1]);
      const pn = unit([-out[0] * 0.7, -out[1] * 0.7, 0.7]), PN = [s * pn[0], pn[1], pn[2]];  // palm faces the thigh and a little forward
      const H1 = add(Wr, mul(dF, B(0.1))), H2 = add(Wr, mul(dF, B(0.19)));
      seg("Palm " + n, "hands", m(add(Wr, mul(dF, B(-0.008)))), m(H1), B(0.043), B(0.018), PN, 1.05);
      seg("Fingers " + n, "hands", m(add(H1, mul(dF, B(-0.012)))), m(H2), B(0.04), B(0.013), PN);
      seg("Thumb " + n, "hands", m(at(Wr, dF, 0.03, front, 0.028)), m(at(Wr, dF, 0.11, front, 0.042)), B(0.013), B(0.013), [0, 0, 1]);
    });

    /* Legs: feet a little apart, knees over the second toe */
    sides((s, n, m) => {
      const Hp = P(0.09, 0.92, 0.0), K = P(0.1, 0.5, 0.01), A = P(0.105, 0.085, -0.015);
      seg("Thigh core " + n, "base", m(Hp), m(K), B(0.068), B(0.07), [0, 0, 1], 1.08);
      seg("Shin core " + n, "base", m(K), m(A), B(0.04), B(0.042), [0, 0, 1], 1.06);
      blob("Knee " + n, "base", m(K), [B(0.05), B(0.058), B(0.05)]);
      seg("Rectus femoris " + n, "quads", m(P(0.1, 0.88, 0.05)), m(P(0.1, 0.55, 0.05)), W(0.04), W(0.03), [0, 0, 1]);
      seg("Vastus lateralis " + n, "quads", m(P(0.14, 0.84, 0.01)), m(P(0.13, 0.53, 0.02)), W(0.045), W(0.05), [s, 0, 0.3]);
      seg("Vastus medialis " + n, "quads", m(P(0.065, 0.66, 0.035)), m(P(0.08, 0.53, 0.035)), W(0.038), W(0.032), [-s, 0, 1], 1.1);
      seg("Sartorius " + n, "quads", m(P(0.13, 0.97, 0.065)), m(P(0.065, 0.53, 0.0)), W(0.013), W(0.011), [0, 0, 1]);
      seg("Adductors " + n, "adductors", m(P(0.04, 0.87, 0.015)), m(P(0.075, 0.62, 0.0)), W(0.04), W(0.045), [-s, 0, 0]);
      seg("Biceps femoris " + n, "hamstrings", m(P(0.11, 0.86, -0.055)), m(P(0.13, 0.55, -0.04)), W(0.034), W(0.038), [0.3 * s, 0, -1]);
      seg("Semitendinosus " + n, "hamstrings", m(P(0.07, 0.86, -0.055)), m(P(0.075, 0.55, -0.04)), W(0.033), W(0.038), [-0.3 * s, 0, -1]);
      blob("Patella " + n, "knees", m(P(0.1, 0.5, 0.055)), [B(0.026), B(0.032), B(0.016)]);
      seg("Gastrocnemius medial " + n, "calves", m(P(0.08, 0.47, -0.035)), m(P(0.088, 0.28, -0.045)), W(0.04), W(0.042), [-0.4 * s, 0, -1]);
      seg("Gastrocnemius lateral " + n, "calves", m(P(0.125, 0.47, -0.03)), m(P(0.12, 0.31, -0.04)), W(0.034), W(0.036), [0.4 * s, 0, -1]);
      seg("Soleus " + n, "calves", m(P(0.104, 0.36, -0.025)), m(P(0.108, 0.14, -0.03)), W(0.043), W(0.03), [0, 0, -1]);
      seg("Tibialis anterior " + n, "shins", m(P(0.118, 0.46, 0.035)), m(P(0.11, 0.13, 0.028)), W(0.022), W(0.02), [s, 0, 1]);
      const heel = P(0.105, 0.04, -0.045), ball = P(0.12, 0.032, 0.11), toe = P(0.13, 0.024, 0.17);
      seg("Instep " + n, "feet", m(A), m(ball), B(0.036), B(0.03), [0, 1, 0], 1.08);
      seg("Foot " + n, "feet", m(heel), m(toe), B(0.042), B(0.028), [0, 1, 0]);
      blob("Ankle " + n, "feet", m(A), [B(0.032), B(0.034), B(0.036)]);
    });

    finish({
      base: { color: "#8f9aad" }, head: { color: "#9ccf4a" }, neck: { color: "#d8c15c" },
      traps: { color: "#55b9c9" }, delts: { color: "#4f7fe0" }, pecs: { color: "#7a62d6" },
      abs: { color: "#e2639d" }, obliques: { color: "#e48a5a" }, back: { color: "#4aa58a" },
      glutes: { color: "#c9584f" }, arms: { color: "#5f8fe6" }, forearms: { color: "#d4b24a" },
      hands: { color: "#6cc7a6" }, quads: { color: "#b4d147" }, adductors: { color: "#e0a640" },
      hamstrings: { color: "#c77ad2" }, knees: { color: "#d9d9d9" }, calves: { color: "#8b5fd0" },
      shins: { color: "#e07a7a" }, feet: { color: "#3fb5b0" }
    }, "Anatomy");
    console.log("Anatomy blockout: " + HEIGHT + " m, arms at " + ARM_ANGLE + " degrees. Front, Right and Back views show it best.");
  }

  function mannequin() {
    /* Primary forms blockout: the big masses a figure sculptor blocks first.
       Each mass is one smooth tapered form in one flat colour, with a clean
       break where it meets the next. Placed in head units on a 7.5-head
       figure: chin 1 head down, nipples 2, navel 3, crotch 3.75, knee 5.5,
       wrist level with the crotch. The side view keeps the body's S: chest
       deepest high, lower back hollow, buttocks behind it, neck leaning
       forward into the base of the skull.
       Male: ribcage barrel whose top slopes into the neck as the trapezius,
       waist band, briefs, deltoid caps, ball joints at elbow and knee, glutes
       as the tops of the thighs.
       Female: ribcage with a breast form on each side, trapezius and deltoid
       as one cap, a low belly tucked into the pelvis, glutes in the pelvis.
       Both: jaw and square chin on the skull, ears behind the midline, five
       fingers, five toes. */
    const BODY = "male";      // "male" or "female"
    const HEIGHT = BODY === "female" ? 1.68 : 1.8;   // metres
    const HEADS = 7.5;        // 7 stocky, 7.5 realistic, 8 idealised
    const ARM_ANGLE = 22;     // degrees from the body (0 = arms down, 90 = T-pose)

    const F = BODY === "female", h = HEIGHT / HEADS, a = ARM_ANGLE * Math.PI / 180, v = (HEADS - 1) / 6.5;
    /* k = heads down from the crown, x across (+ is the figure's left), z
       forward, all in heads. Below the chin k stretches with HEADS. G places
       by height above the floor, so soles and toes stay flat on it. */
    const Kk = k => k <= 1 ? k : 1 + (k - 1) * v;
    const P = (x, k, z) => [x * h, HEIGHT - Kk(k) * h, z * h];
    const G = (x, up, z) => [x * h, up * h, z * h];
    const R = rings => rings.map(r => [r[0], r[1] * h, r[2] * h, (r[3] || 0) * h, (r[4] || 0) * h]);
    const crotch = 3.75, knee = 5.55, ankle = 7.2;
    /* Rings are [t, half width, half depth, side offset, front offset], t = 0..1
       along the form. Limbs pass -s, so a positive side offset points away
       from the body. */

    /* Head: the skull's egg, full behind; the jaw narrows from its angle
       under the ear to a square chin. */
    form("Head", "head", P(0, .97, 0), P(0, .3, 0),
      R(F ? [[0, .105, .08, 0, .28], [.1, .15, .14, 0, .245], [.21, .21, .24, 0, .16], [.38, .28, .37, 0, .05], [.6, .32, .42, 0, .01], [.8, .33, .43, 0, -.02], [1, .305, .4, 0, -.045]]
          : [[0, .12, .085, 0, .29], [.1, .17, .15, 0, .25], [.21, .235, .25, 0, .16], [.38, .29, .38, 0, .05], [.6, .325, .43, 0, .01], [.8, .335, .44, 0, -.02], [1, .31, .41, 0, -.045]]),
      [0, 0, 1], { caps: [.3, .85] });
    /* Ears: brow line to the base of the nose, just behind the middle of the head. */
    sides((s, n, m) => blob("Ear " + n, F ? "head" : "neck", m(P(.325, .6, -.06)), [.05 * h, .13 * h, .085 * h], [.15, 0, -.1 * s]));
    /* Neck: leans forward out of the chest and enters the skull behind the jaw. */
    form("Neck", "neck", P(0, 1.55, -.12), P(0, .78, -.07),
      R(F ? [[0, .26, .25], [.45, .235, .225], [1, .225, .215]] : [[0, .31, .3], [.45, .275, .255], [1, .26, .245]]),
      [0, 0, 1], { caps: [.4, .6] });

    if (F) {
      /* Ribcage: waist to shoulders, deepest under the breasts, its top
         sloping into the neck under the shoulder caps. */
      form("Chest", "chest", P(0, 2.75, 0), P(0, 1.32, 0),
        R([[0, .55, .4, 0, .04], [.2, .54, .39, 0, .04], [.4, .58, .42, 0, .04], [.58, .61, .42, 0, .02], [.74, .6, .41, 0, 0], [.87, .46, .34, 0, -.05], [1, .3, .26, 0, -.09]]),
        [0, 0, 1], { power: 2.4, caps: [.2, .45] });
      /* Breasts: a low mound on each side of the ribcage between the armpit
         and the sternum, fullest one head under the chin, turned a little
         outward and down. Most of each ellipsoid sits inside the ribcage. */
      sides((s, n, m) => blob("Breast " + n, "chest", m(P(.38, 2.02, .35)), [.23 * h, .215 * h, .17 * h], [.14, .35 * s, 0]));
      /* Belly: a soft egg low on the abdomen, fullest just below the navel,
         its lower end tucked into the pelvis. */
      form("Belly", "belly", P(0, 3.55, .24), P(0, 2.55, .22),
        R([[0, .08, .1], [.1, .14, .13], [.25, .25, .2, 0, -.005], [.5, .36, .23, 0, -.01], [.75, .4, .22], [1, .38, .2]]),
        [0, 0, 1], { caps: [.6, .4] });
      /* Pelvis: hips and glutes in one mass, narrowing to the crotch. */
      form("Pelvis", "pelvis", P(0, crotch + .1, -.04), P(0, 2.7, .01),
        R([[0, .2, .3], [.16, .52, .45, 0, -.05], [.3, .74, .5, 0, -.09], [.5, .73, .47, 0, -.05], [.76, .63, .4, 0, -.01], [1, .55, .38, 0, -.02]]),
        [0, 0, 1], { power: 2.3, caps: [.5, .2] });
    } else {
      /* Ribcage: a barrel, widest under the arms, deepest at the chest; its
         top slopes into the neck as the trapezius. */
      form("Chest", "chest", P(0, 2.45, 0), P(0, 1.1, 0),
        R([[0, .55, .4, 0, .05], [.207, .64, .46, 0, .05], [.407, .7, .5, 0, .04], [.585, .72, .48, 0, .01], [.719, .72, .43, 0, -.04], [.793, .68, .38, 0, -.06], [.852, .55, .33, 0, -.08], [.911, .4, .29, 0, -.1], [.978, .3, .26, 0, -.11], [1, .28, .25, 0, -.11]]),
        [0, 0, 1], { power: 2.4, caps: [.3, .2] });
      /* Waist: narrowest at the navel, flaring over the hip bones; the lower
         back is hollow between the ribcage and the buttocks. */
      form("Waist", "waist", P(0, 3.1, 0), P(0, 2.3, 0),
        R([[0, .58, .42], [.31, .53, .38, 0, .03], [.69, .52, .39, 0, .04], [1, .56, .41, 0, .05]]), [0, 0, 1], { power: 2.3, caps: [.15, .15] });
      /* Briefs: a V from the hips to the crotch. */
      form("Briefs", "pelvis", P(0, crotch + .05, -.02), P(0, 2.95, 0),
        R([[0, .16, .26], [.25, .36, .38, 0, -.03], [.55, .57, .45, 0, -.04], [.85, .61, .44, 0, -.01], [1, .58, .42, 0, .01]]),
        [0, 0, 1], { power: 2.3, caps: [.5, .25] });
    }

    sides((s, n, m) => {
      /* Arm: shoulder joint, elbow at the waist, wrist level with the crotch. */
      const S = P(F ? .6 : .7, 1.52, -.03), dA = [Math.sin(a), -Math.cos(a), 0];
      const dF = unit([Math.sin(a + .1), -Math.cos(a + .1), .08]);    // the forearm carries a little outward
      const E = add(S, mul(dA, (F ? 1.3 : 1.32) * v * h)), Wr = add(E, mul(dF, (F ? 1.05 : 1.08) * v * h));
      const at = (o, d, k) => add(o, mul(d, k * h));
      if (F) {
        /* Trapezius and deltoid as one cap: thin where it leaves the neck,
           lying on the ribcage, rounding over the shoulder. */
        form("Shoulder " + n, "shoulders", m(P(.14, 1.3, -.08)), m(at(S, dA, .5)),
          R([[0, .07, .16], [.25, .12, .21, .05], [.55, .19, .25, .12], [.82, .2, .25, .06], [1, .17, .22]]), [0, 0, 1], { caps: [.6, .7] }, -s);
        form("Upper arm " + n, "upperarms", m(at(S, dA, .38)), m(E),
          R([[0, .15, .16], [.3, .16, .175, 0, .01], [.8, .14, .15], [1, .13, .14]]), [0, 0, 1], { caps: [.3, .6] }, -s);
        form("Forearm " + n, "forearms", m(at(E, dF, -.06)), m(Wr),
          R([[0, .145, .15], [.22, .16, .15, .015], [.55, .13, .115], [.82, .108, .088], [1, .1, .075]]), [0, 0, 1], { caps: [.7, .6] }, -s);
      } else {
        form("Deltoid " + n, "shoulders", m(at(S, dA, .02)), m(at(S, dA, .62)),
          R([[0, .22, .25], [.4, .25, .27, .02], [1, .18, .2, .01]]), [0, 0, 1], { caps: [.6, .7] }, -s);
        form("Upper arm " + n, "upperarms", m(at(S, dA, .15)), m(at(E, dA, -.1)),
          R([[0, .18, .2], [.4, .2, .22, 0, .015], [.85, .17, .18], [1, .16, .17]]), [0, 0, 1], { caps: [.6, .6] }, -s);
        blob("Elbow " + n, "elbows", m(E), [.16 * h, .16 * h, .16 * h]);
        /* Forearm: full near the elbow on the thumb side, tapering to a flat wrist. */
        form("Forearm " + n, "forearms", m(at(E, dF, .08)), m(Wr),
          R([[0, .16, .16], [.2, .19, .17, .02], [.5, .155, .135, .01], [.8, .128, .1], [1, .12, .085]]), [0, 0, 1], { caps: [.6, .6] }, -s);
      }

      /* Hand: palm widening to the knuckles, four fingers on an arched
         knuckle line (middle longest, little about three quarters), each
         curling a little toward the palm, and a two-part thumb on the front
         edge of the palm, angled away from it. */
      const k = F ? .9 : 1, M = vv => [vv[0] * s, vv[1], vv[2]];
      const inward = [-Math.cos(a + .1), -Math.sin(a + .1), 0], palm = unit(add(mul(inward, .85), [0, 0, .5]));
      let across = unit(cross(dF, palm)); if (across[2] < 0) across = mul(across, -1);   // toward the thumb
      const H1 = at(Wr, dF, .42 * k);
      form("Palm " + n, "hands", m(at(Wr, dF, .03)), m(H1),
        R([[0, .125 * k, .075 * k], [.5, .17 * k, .088 * k], [1, .185 * k, .075 * k]]), M(palm), { power: 2.35, caps: [.45, .3] });
      [["Index", .72, .9], ["Middle", .24, 1], ["Ring", -.24, .93], ["Little", -.72, .74]].forEach(([fn, off, f]) => {
        const base = add(add(H1, mul(across, off * .133 * k * h)), mul(dF, (f - .95) * .05 * h));
        const dir = unit(add(add(dF, mul(across, off * .03)), mul(palm, .12)));
        const L = .36 * k * f * h, wd = .048 * k * (fn === "Little" ? .86 : 1);
        form(fn + " finger " + n, "hands", m(base), m(add(base, mul(dir, L))),
          R([[0, wd, wd * .95], [.4, wd * .92, wd * .88, 0, .018 * f], [.75, wd * .82, wd * .8, 0, .04 * f], [1, wd * .7, wd * .68, 0, .053 * f]]), M(palm), { caps: [.6, .9] });
      });
      const T0 = add(add(at(Wr, dF, .09), mul(across, .098 * k * h)), mul(palm, .044 * h));
      const tDir = unit(add(add(mul(dF, .82), mul(across, .38)), mul(palm, .42)));
      const T1 = add(T0, mul(tDir, .2 * k * h)), T2 = add(T1, mul(unit(add(tDir, mul(palm, .25))), .147 * k * h));
      blob("Thenar " + n, "hands", m(add(add(at(Wr, dF, .17), mul(across, .08 * k * h)), mul(palm, .053 * h))), [.08 * k * h, .115 * k * h, .058 * k * h], orient(M(dF), M(palm)));
      form("Thumb base " + n, "hands", m(T0), m(T1), R([[0, .075 * k, .062 * k], [.6, .067 * k, .058 * k], [1, .053 * k, .049 * k]]), M(palm), { caps: [.6, .5] });
      form("Thumb tip " + n, "hands", m(T1), m(T2), R([[0, .049 * k, .044 * k], [1, .038 * k, .036 * k]]), M(palm), { caps: [.4, .9] });

      /* Leg: the femur angles in to the knee; the thigh is full high on the
         outside; the calf is high outside, low inside. */
      const K = P(F ? .22 : .24, knee, .03), A = P(F ? .22 : .25, ankle, -.07);
      if (F) {
        form("Thigh " + n, "thighs", m(P(.4, crotch - .3, -.02)), m(K),
          R([[0, .37, .4, 0, -.03], [.12, .38, .42, .01, -.03], [.35, .36, .38, .02, .02], [.62, .29, .32, .01, .02], [.88, .21, .24, -.01, .01], [1, .19, .22]]),
          [0, 0, 1], { power: 2.1, caps: [.6, .5] }, -s);
        form("Lower leg " + n, "lowerlegs", m(add(K, [0, .08 * h, -.01 * h])), m(A),
          R([[0, .18, .2], [.17, .2, .24, .02, -.06], [.36, .19, .23, -.015, -.05], [.72, .12, .135, 0, -.01], [1, .105, .115]]),
          [0, 0, 1], { caps: [.5, .6] }, -s);
      } else {
        form("Thigh " + n, "thighs", m(P(.36, crotch - .35, -.02)), m(add(K, [0, .2 * h, 0])),
          R([[0, .33, .4, 0, -.04], [.12, .34, .43, .005, -.08], [.35, .33, .37, .01, 0], [.62, .29, .32, .01, .02], [.86, .215, .24, -.012, .01], [1, .19, .21]]),
          [0, 0, 1], { power: 2.1, caps: [.6, .5] }, -s);
        blob("Knee " + n, "knees", m(add(K, [0, 0, .01 * h])), [.2 * h, .21 * h, .21 * h]);
        form("Lower leg " + n, "lowerlegs", m(add(K, [0, -.18 * h, -.01 * h])), m(A),
          R([[0, .19, .2], [.15, .22, .26, .025, -.07], [.34, .21, .25, -.02, -.06], [.7, .135, .145, 0, -.01], [1, .115, .125]]),
          [0, 0, 1], { caps: [.5, .6] }, -s);
      }

      /* Foot: heel to the ball on a flat sole, then five toes. The big toe is
         the widest and reaches furthest; the tips step back toward the little
         toe, and the outer toes fan out a little. Every ring's height offset
         equals its half height minus the axis height, so all of it stands on
         the floor. */
      const fk = F ? .9 : 1, fy = .1, flat = (rings, y0) => rings.map(r => [r[0], r[1] * fk, r[2] * fk, 0, r[2] * fk - y0]);
      const heel = G(.25, fy, -.2), ball = G(.29, fy, F ? .47 : .5);
      form("Foot " + n, "feet", m(heel), m(ball),
        R(flat([[0, .13, .14], [.27, .15, .2], [.55, .17, .16], [.82, .19, .1], [1, .185, .062]], fy)),
        [0, 1, 0], { power: 2.6, caps: [.6, .6] });
      [["Big toe", -.135, -.01, .3, .058, .058, -.02], ["Second toe", -.04, 0, .27, .035, .04, .03], ["Middle toe", .03, -.03, .25, .033, .038, .06],
        ["Fourth toe", .095, -.07, .23, .031, .036, .09], ["Little toe", .155, -.12, .22, .029, .034, .13]].forEach(([tn, dx, dz, tl, tw, th, fan]) => {
        const y0 = th * fk, b = G(.29 + dx * fk, y0, (F ? .47 : .5) + dz * fk), dir = unit([fan * s, 0, 1]);
        form(tn + " " + n, "feet", m(b), add(m(b), mul(dir, tl * fk * h)),
          R(flat([[0, tw, th], [.4, tw, th * 1.04], [.75, tw * .94, th * .86], [1, tw * .85, th * .62]], y0)), [0, 1, 0], { caps: [.3, .7] });
      });
    });

    const C = hex => ({ color: hex, roughness: .85 });
    finish(F ? { head: C("#e0675e"), neck: C("#55c068"), shoulders: C("#45c3d6"), chest: C("#8a4fd0"), belly: C("#e0609f"),
        pelvis: C("#b2d64e"), upperarms: C("#e2ae38"), forearms: C("#e0554d"), hands: C("#55c068"), thighs: C("#6672d8"),
        lowerlegs: C("#55c068"), feet: C("#e3ad7a") }
      : { head: C("#4f9a86"), neck: C("#b27fa3"), chest: C("#8a5fae"), waist: C("#a978b5"), pelvis: C("#78ad5a"),
        shoulders: C("#a5a24a"), upperarms: C("#9468b0"), elbows: C("#5f86c8"), forearms: C("#5f84c4"), hands: C("#9cc06a"),
        thighs: C("#a3a052"), knees: C("#8662b8"), lowerlegs: C("#4fa79a"), feet: C("#cf8a86") }, "Blockout");
    console.log("Primary forms blockout: " + BODY + ", " + HEIGHT + " m, " + HEADS + " heads (one head = " + h.toFixed(3) + " m). Set BODY to \"" + (F ? "male" : "female") + "\" for the other figure.");
  }

  function headPlanes() {
    /* Head blockout, measured from chin to crown: eyes at half height, the
       nose base and the ear lobe at the same level, the jaw running from under
       the ear to the chin. A start for sculpting a face. */
    const SIZE = 0.23;       // chin to crown in metres
    const k = SIZE / 0.23;
    const P = (x, y, z) => [x * k, y * k + 1.5, z * k];   // y = 0 is the chin
    const r = (a, b, c) => [a * k, b * k, c * k];
    blob("Cranium", "skull", P(0, 0.145, -0.015), r(0.077, 0.09, 0.1));
    blob("Frontal plane", "planes", P(0, 0.168, 0.062), r(0.058, 0.04, 0.02), [-0.4, 0, 0]);
    seg("Midface", "planes", P(0, 0.13, 0.038), P(0, 0.045, 0.048), 0.053 * k, 0.05 * k, [0, 0, 1]);
    blob("Muzzle", "muzzle", P(0, 0.042, 0.068), r(0.037, 0.026, 0.03));
    blob("Upper lip", "muzzle", P(0, 0.047, 0.096), r(0.022, 0.006, 0.009));
    blob("Lower lip", "muzzle", P(0, 0.034, 0.094), r(0.019, 0.006, 0.009));
    blob("Chin", "jaw", P(0, 0.012, 0.07), r(0.02, 0.014, 0.014));
    seg("Nose bridge", "nose", P(0, 0.112, 0.086), P(0, 0.066, 0.108), 0.011 * k, 0.011 * k, [0, 0, 1]);
    blob("Nose tip", "nose", P(0, 0.062, 0.104), r(0.013, 0.011, 0.012));
    sides((s, n, m) => {
      blob("Brow " + n, "planes", m(P(0.03, 0.124, 0.082)), r(0.03, 0.011, 0.014), [0, 0, -0.12 * s]);
      blob("Eye socket " + n, "sockets", m(P(0.032, 0.108, 0.073)), r(0.019, 0.012, 0.01));
      blob("Eyeball " + n, "eyes", m(P(0.032, 0.106, 0.071)), r(0.012, 0.012, 0.012));
      seg("Cheekbone " + n, "planes", m(P(0.045, 0.09, 0.07)), m(P(0.068, 0.1, 0.02)), 0.014 * k, 0.012 * k, [s, -0.3, 0.4]);
      blob("Nose wing " + n, "nose", m(P(0.013, 0.063, 0.094)), r(0.009, 0.008, 0.009));
      seg("Jaw ramus " + n, "jaw", m(P(0.068, 0.095, -0.02)), m(P(0.06, 0.035, -0.008)), 0.009 * k, 0.014 * k, [s, 0, 0]);
      seg("Jaw line " + n, "jaw", m(P(0.06, 0.035, -0.008)), m(P(0.018, 0.008, 0.064)), 0.008 * k, 0.012 * k, [s, -0.4, 0.2]);
      blob("Ear " + n, "ears", m(P(0.078, 0.1, -0.015)), r(0.01, 0.03, 0.018), [0.15, 0, -0.12 * s]);
    });
    seg("Neck", "skull", P(0, -0.1, -0.03), P(0, 0.06, -0.03), 0.052 * k, 0.05 * k, [0, 0, 1], 1.1);
    finish({ skull: { color: "#c8c2b8" }, planes: { color: "#e0a878" }, sockets: { color: "#5a4c48" },
      eyes: { color: "#f2f2ee", roughness: 0.2 }, jaw: { color: "#9ccf4a" }, nose: { color: "#f26522" },
      ears: { color: "#55b9c9" }, muzzle: { color: "#e2639d" } }, "Head planes");
    console.log("Head blockout, chin at y = 1.5 m. Use the Front and Right views to compare with your reference.");
  }

  function handBlockout() {
    /* Hand blockout: palm, metacarpal block, each finger as three phalanges
       with knuckle spheres, thumb from the wrist side. Lengths in proportion
       to the middle finger. */
    const LENGTH = 0.19;     // wrist to middle fingertip, metres
    const SPREAD = 8;        // degrees between fingers
    const CURL = 15;         // degrees each joint bends
    const k = LENGTH / 0.19, base = [0, 1, 0];
    box("Palm", "palm", [0, base[1] + 0.045 * k, 0], [0.085 * k, 0.09 * k, 0.028 * k]);
    const fingers = [["Index", -0.03, 0.95], ["Middle", -0.01, 1], ["Ring", 0.01, 0.94], ["Little", 0.03, 0.76]];
    fingers.forEach(([name, x, r], i) => {
      const ang = (i - 1.5) * SPREAD * Math.PI / 180;
      let p = [x * k, base[1] + 0.09 * k, 0], dir = [Math.sin(ang), Math.cos(ang), 0];
      [0.045, 0.028, 0.022].forEach((l, j) => {
        const c = (CURL * (j + 1)) * Math.PI / 180;
        const d = unit([dir[0], dir[1] * Math.cos(c), Math.sin(c) * 0.9]);
        const q = add(p, mul(d, l * r * k));
        blob(name + " knuckle " + (j + 1), "knuckles", p, [0.011 * k * (1 - j * 0.12), 0.011 * k * (1 - j * 0.12), 0.011 * k * (1 - j * 0.12)]);
        cyl(name + " " + ["proximal", "middle", "distal"][j], "fingers", p, q, 0.009 * k * (1 - j * 0.15), 0.008 * k * (1 - j * 0.15));
        p = q;
      });
    });
    const t0 = [-0.035 * k, base[1] + 0.01 * k, 0.01 * k];
    let tp = t0;
    [[0.04, [-0.6, 0.7, 0.4]], [0.03, [-0.5, 0.8, 0.45]], [0.025, [-0.35, 0.9, 0.4]]].forEach(([l, d], j) => {
      const q = add(tp, mul(unit(d), l * k));
      blob("Thumb joint " + (j + 1), "knuckles", tp, [0.013 * k, 0.013 * k, 0.013 * k]);
      cyl("Thumb " + (j + 1), "fingers", tp, q, 0.012 * k, 0.01 * k);
      tp = q;
    });
    blob("Thenar pad", "palm", [-0.02 * k, base[1] + 0.03 * k, 0.012 * k], [0.022 * k, 0.03 * k, 0.014 * k], [0, 0, 0.4]);
    cyl("Wrist", "palm", [0, base[1] - 0.04 * k, 0], [0, base[1], 0], 0.03 * k, 0.034 * k);
    finish({ palm: { color: "#d9b38c" }, fingers: { color: "#e5c09a" }, knuckles: { color: "#f26522" } }, "Hand");
    console.log("Hand blockout at y = 1 m, palm facing +Z.");
  }

  function lookdevStage() {
    /* Look-dev stage: floor, back wall, a curved sweep between them, three
       plinths and shader balls in rough, glossy and metal finishes. */
    const WIDTH = 4;
    box("Floor", "stage", [0, -0.025, 0.4], [WIDTH, 0.05, 2.6]);
    box("Back wall", "stage", [0, 1.6, -1.5], [WIDTH, 2.6, 0.05]);
    pj.createCylinder("Sweep", { rBottom: 0.6, rTop: 0.6, height: WIDTH, pos: [0, 0.6, -0.9], rot: [0, 0, Math.PI / 2] });
    [[-1.1, 0.5, "Rough ball", { color: "#d8d4cc", roughness: 0.9, metalness: 0 }],
     [0, 0.7, "Gloss ball", { color: "#f26522", roughness: 0.15, metalness: 0 }],
     [1.1, 0.4, "Metal ball", { color: "#c9ccd2", roughness: 0.25, metalness: 1 }]].forEach(([x, hgt, name, mat]) => {
      const plinth = pj.createCylinder("Plinth " + name.split(" ")[0], { rBottom: 0.3, rTop: 0.3, height: hgt, pos: [x, hgt / 2, 0.2] });
      pj.setMaterial(plinth, { color: "#2b2b2e", roughness: 0.7, metalness: 0 });
      const ball = pj.createSphere(name, { radius: [0.25, 0.25, 0.25], pos: [x, hgt + 0.25, 0.2] });
      pj.setMaterial(ball, mat);
    });
    finish({ stage: { color: "#e9e6e0", roughness: 0.95 } }, "Stage");
    console.log("Stage built. The sweep is a cylinder sunk into the floor and wall: hide its back half with the wall, or delete it for a hard corner.");
  }

  function scatter() {
    /* Rocks and low-poly trees, scattered with a seed so the same seed gives
       the same layout. Change SEED for a new arrangement. */
    const SEED = 42, TREES = 14, ROCKS = 24, RADIUS = 6;
    reseed(SEED);
    box("Ground", "ground", [0, -0.05, 0], [RADIUS * 2.4, 0.1, RADIUS * 2.4]);
    const placed = [];
    const spot = min => { for (let i = 0; i < 30; i++) { const a = rnd(0, Math.PI * 2), r = Math.sqrt(rand()) * RADIUS, p = [Math.cos(a) * r, 0, Math.sin(a) * r]; if (placed.every(q => Math.hypot(q[0] - p[0], q[2] - p[2]) > min)) { placed.push(p); return p; } } return null; };
    for (let i = 0; i < TREES; i++) {
      const p = spot(1.1); if (!p) continue;
      const t = rnd(0.8, 1.4);
      cyl("Trunk " + (i + 1), "trunks", p, add(p, [0, 1.1 * t, 0]), 0.09 * t, 0.06 * t);
      keep("leaves", pj.createCylinder("Canopy " + (i + 1), { rBottom: 0.65 * t, rTop: 0.02, height: 1.6 * t, pos: add(p, [0, 1.7 * t, 0]), rot: [0, rnd(0, 3), 0] }));
      if (rand() > 0.4) keep("leaves", pj.createCylinder("Canopy top " + (i + 1), { rBottom: 0.45 * t, rTop: 0.01, height: 1.1 * t, pos: add(p, [0, 2.4 * t, 0]) }));
    }
    for (let i = 0; i < ROCKS; i++) {
      const p = spot(0.5); if (!p) continue;
      const s = rnd(0.12, 0.45);
      blob("Rock " + (i + 1), "rocks", add(p, [0, s * 0.35, 0]), [s * rnd(0.9, 1.4), s * rnd(0.5, 0.8), s * rnd(0.8, 1.2)], [rnd(-0.3, 0.3), rnd(0, 3), rnd(-0.3, 0.3)]);
    }
    finish({ ground: { color: "#5f7a45", roughness: 0.95 }, trunks: { color: "#6b4a32", roughness: 0.9 },
      leaves: { color: "#3f8f4e", roughness: 0.8 }, rocks: { color: "#8d8a84", roughness: 0.85 } }, "Scatter");
    console.log("Scatter: seed " + SEED + ", " + placed.length + " items placed.");
  }

  function stairs() {
    /* Spiral staircase around a central column. */
    const STEPS = 24, TURN = 360, RISE = 0.18, INNER = 0.18, OUTER = 1.1, TREAD = 0.05;
    cyl("Column", "column", [0, 0, 0], [0, STEPS * RISE + 1, 0], INNER, INNER);
    const da = TURN / STEPS * Math.PI / 180, w = OUTER - INNER;
    for (let i = 0; i < STEPS; i++) {
      const a = i * da, r = INNER + w / 2, yy = (i + 1) * RISE;
      box("Step " + (i + 1), "steps", [Math.cos(a) * r, yy, -Math.sin(a) * r], [w, TREAD, 2 * Math.sin(da * 0.62) * OUTER], [0, a, 0]);
      if (i % 2 === 0) cyl("Baluster " + (i + 1), "rail", [Math.cos(a) * (OUTER - 0.05), yy, -Math.sin(a) * (OUTER - 0.05)], [Math.cos(a) * (OUTER - 0.05), yy + 0.9, -Math.sin(a) * (OUTER - 0.05)], 0.015, 0.015);
    }
    finish({ column: { color: "#cfcac2" }, steps: { color: "#8a5a3c", roughness: 0.5 }, rail: { color: "#222222", metalness: 1, roughness: 0.3 } }, "Spiral stairs");
    console.log("Spiral stairs: " + STEPS + " steps, rise " + RISE + " m, total height " + (STEPS * RISE).toFixed(2) + " m.");
  }

  function facade() {
    /* Building facade on a grid: floors, bays, window frames, glass, sills,
       a ground-floor door and a parapet. */
    const FLOORS = 4, BAYS = 5, BAY = 1.4, STOREY = 3, DEPTH = 0.3;
    const W = BAYS * BAY, H = FLOORS * STOREY;
    box("Wall", "wall", [0, H / 2, 0], [W, H, DEPTH]);
    box("Parapet", "trim", [0, H + 0.3, 0.02], [W + 0.2, 0.6, DEPTH + 0.1]);
    for (let f = 0; f < FLOORS; f++) {
      box("Floor band " + (f + 1), "trim", [0, f * STOREY + 0.05, DEPTH / 2 + 0.03], [W + 0.1, 0.12, 0.08]);
      for (let b = 0; b < BAYS; b++) {
        const x = -W / 2 + BAY * (b + 0.5), y0 = f * STOREY + 1.6;
        if (f === 0 && b === Math.floor(BAYS / 2)) {
          box("Door", "glass", [x, 1.15, DEPTH / 2 + 0.01], [1.0, 2.3, 0.04]);
          box("Door frame", "frames", [x, 2.35, DEPTH / 2 + 0.04], [1.15, 0.12, 0.08]);
          continue;
        }
        box("Glass " + (f + 1) + "." + (b + 1), "glass", [x, y0, DEPTH / 2 + 0.005], [0.8, 1.4, 0.02]);
        box("Frame " + (f + 1) + "." + (b + 1), "frames", [x, y0 + 0.75, DEPTH / 2 + 0.03], [0.95, 0.08, 0.06]);
        box("Sill " + (f + 1) + "." + (b + 1), "trim", [x, y0 - 0.75, DEPTH / 2 + 0.06], [1.0, 0.07, 0.14]);
      }
    }
    finish({ wall: { color: "#d6c7b2", roughness: 0.9 }, trim: { color: "#f1ede6" },
      glass: { color: "#26323d", roughness: 0.05, metalness: 0.6 }, frames: { color: "#1d1d1f", metalness: 0.8, roughness: 0.35 } }, "Facade");
    console.log("Facade: " + FLOORS + " floors x " + BAYS + " bays, " + W.toFixed(1) + " m wide, " + H + " m tall.");
  }

  function roomShell() {
    /* Room with a door and windows. Each wall is cut around its openings, so the
       holes are real. Walls, floor, ceiling, skirting, door leaf, glass and frames
       are separate objects grouped by material. Front wall is +Z, back is -Z. */
    const WIDTH = 5, DEPTH = 4, HEIGHT = 2.7, WALL = 0.2;
    const DOOR_W = 0.9, DOOR_H = 2.1, DOOR_AT = 1.0;           // door in the front wall, metres from its left end
    const WINDOWS = 2, WIN_W = 1.3, WIN_H = 1.2, WIN_SILL = 0.9; // spread along the back wall; one more in the left wall
    const CEILING = true, SKIRTING = 0.1;
    function wall(name, cx, cz, length, ry, ops) {
      const ca = Math.cos(ry), sa = Math.sin(ry), at = u => [cx + u * ca, cz - u * sa];
      const piece = (nm, g, u0, u1, y0, y1) => { if (u1 - u0 < 0.005 || y1 - y0 < 0.005) return; const p = at((u0 + u1) / 2); box(nm, g, [p[0], (y0 + y1) / 2, p[1]], [u1 - u0, y1 - y0, WALL], [0, ry, 0]); };
      ops.sort((a, b) => a.u - b.u);
      let cur = -length / 2;
      ops.forEach((o, i) => {
        const a = o.u - o.w / 2, b = o.u + o.w / 2;
        piece(name + " " + (i + 1), "walls", cur, a, 0, HEIGHT);
        piece(name + " lintel " + (i + 1), "walls", a, b, o.y1, HEIGHT);
        piece(name + " sill " + (i + 1), "walls", a, b, 0, o.y0);
        const p = at(o.u);
        if (o.door) {
          box("Door leaf", "door", [p[0], o.y1 / 2, p[1]], [o.w - 0.06, o.y1 - 0.03, 0.04], [0, ry, 0]);
          box("Door frame top", "frames", [p[0], o.y1 - 0.02, p[1]], [o.w, 0.06, WALL + 0.02], [0, ry, 0]);
        } else {
          box("Glass " + (i + 1), "glass", [p[0], (o.y0 + o.y1) / 2, p[1]], [o.w - 0.06, o.y1 - o.y0 - 0.06, 0.02], [0, ry, 0]);
          box("Mullion V " + (i + 1), "frames", [p[0], (o.y0 + o.y1) / 2, p[1]], [0.05, o.y1 - o.y0, 0.06], [0, ry, 0]);
          box("Transom " + (i + 1), "frames", [p[0], (o.y0 + o.y1) / 2, p[1]], [o.w, 0.05, 0.06], [0, ry, 0]);
          box("Cill " + (i + 1), "frames", [p[0], o.y0 - 0.02, p[1]], [o.w + 0.1, 0.04, WALL + 0.08], [0, ry, 0]);
        }
        cur = b;
      });
      piece(name + " end", "walls", cur, length / 2, 0, HEIGHT);
    }
    const L = WIDTH + 2 * WALL;
    wall("Front wall", 0, DEPTH / 2 + WALL / 2, L, 0, [{ u: -WIDTH / 2 + DOOR_AT + DOOR_W / 2, w: DOOR_W, y0: 0, y1: DOOR_H, door: true }]);
    const back = []; for (let i = 0; i < WINDOWS; i++) back.push({ u: -WIDTH / 2 + WIDTH * (i + 1) / (WINDOWS + 1), w: WIN_W, y0: WIN_SILL, y1: WIN_SILL + WIN_H });
    wall("Back wall", 0, -DEPTH / 2 - WALL / 2, L, 0, back);
    wall("Left wall", -WIDTH / 2 - WALL / 2, 0, DEPTH, Math.PI / 2, [{ u: 0, w: WIN_W, y0: WIN_SILL, y1: WIN_SILL + WIN_H }]);
    wall("Right wall", WIDTH / 2 + WALL / 2, 0, DEPTH, Math.PI / 2, []);
    box("Floor", "floor", [0, -0.05, 0], [L, 0.1, DEPTH + 2 * WALL]);
    if (CEILING) box("Ceiling", "ceiling", [0, HEIGHT + 0.05, 0], [L, 0.1, DEPTH + 2 * WALL]);
    [[0, -DEPTH / 2 + 0.01, WIDTH, 0.02], [0, DEPTH / 2 - 0.01, WIDTH, 0.02]].forEach(([x, z, w, d], i) => box("Skirting " + (i + 1), "trim", [x, SKIRTING / 2, z], [w, SKIRTING, d]));
    [-1, 1].forEach((s, i) => box("Skirting side " + (i + 1), "trim", [s * (WIDTH / 2 - 0.01), SKIRTING / 2, 0], [0.02, SKIRTING, DEPTH]));
    finish({ walls: { color: "#e8e3da", roughness: 0.92 }, floor: { color: "#9b7653", roughness: 0.55 }, ceiling: { color: "#f4f2ee", roughness: 0.95 },
      trim: { color: "#f7f5f1", roughness: 0.6 }, door: { color: "#6b4a32", roughness: 0.5 }, frames: { color: "#2a2a2c", roughness: 0.4, metalness: 0.6 },
      glass: { color: "#7fa3b8", roughness: 0.05, metalness: 0.3 } }, "Room");
    console.log("Room " + WIDTH + " x " + DEPTH + " x " + HEIGHT + " m. Hide the ceiling and front wall for an overhead or cutaway view.");
  }

  function gableHouse() {
    /* Simple house: walls, gable roof with overhang, chimney, door, porch step and windows.
       Roof ridge runs along X; the long walls face +Z (front) and -Z. */
    const WIDTH = 9, DEPTH = 6.5, STOREYS = 2, STOREY = 2.8, PITCH = 34, OVERHANG = 0.55, WINDOW_BAYS = 3;
    const WIN_W = 1.1, WIN_H = 1.3, WIN_SILL = 0.9, SLAB = 0.18;
    const H = STOREYS * STOREY, p = PITCH * Math.PI / 180, rise = (DEPTH / 2) * Math.tan(p), ov = DEPTH / 2 + OVERHANG;
    box("Plinth", "stone", [0, 0.15, 0], [WIDTH + 0.3, 0.3, DEPTH + 0.3]);
    box("Walls", "walls", [0, 0.3 + (H - 0.3) / 2, 0], [WIDTH, H - 0.3, DEPTH]);
    for (let f = 1; f < STOREYS; f++) box("Floor band " + f, "trim", [0, f * STOREY, 0], [WIDTH + 0.08, 0.1, DEPTH + 0.08]);
    /* gable fill: a triangular prism on the walls, as one mesh */
    const V = [], F = [];
    V.push(-WIDTH / 2, H, -DEPTH / 2, -WIDTH / 2, H, DEPTH / 2, -WIDTH / 2, H + rise, 0, WIDTH / 2, H, -DEPTH / 2, WIDTH / 2, H, DEPTH / 2, WIDTH / 2, H + rise, 0);
    const f0 = F.length; F.push(3, 0, 1, 2,  3, 3, 5, 4,  4, 0, 3, 4, 1,  4, 3, 0, 2, 5,  4, 4, 1, 2, 5);
    outward(V, F, f0, [0, H + rise / 3, 0]);
    mesh("Gable fill", "walls", V, F);
    const Ls = ov / Math.cos(p), ridge = H + rise, eave = ridge - ov * Math.tan(p);
    [1, -1].forEach(s => box("Roof " + (s > 0 ? "front" : "back"), "roof", [0, (ridge + eave) / 2 + 0.07, s * ov / 2], [WIDTH + 2 * OVERHANG, 0.14, Ls], [s * p, 0, 0]));
    box("Ridge cap", "roof", [0, ridge + 0.12, 0], [WIDTH + 2 * OVERHANG, 0.12, 0.3]);
    box("Chimney", "stone", [WIDTH * 0.28, H + rise * 0.7, -DEPTH * 0.18], [0.7, rise * 1.4 + 0.9, 0.7]);
    box("Chimney cap", "trim", [WIDTH * 0.28, H + rise * 1.4 + 0.5, -DEPTH * 0.18], [0.85, 0.1, 0.85]);
    const win = (nm, x, y, z, ry) => { box(nm + " frame", "frames", [x, y, z], [WIN_W + 0.12, WIN_H + 0.12, 0.05], [0, ry, 0]); box(nm, "glass", [x, y, z], [WIN_W, WIN_H, 0.08], [0, ry, 0]); };
    for (let f = 0; f < STOREYS; f++) {
      const y = f * STOREY + WIN_SILL + WIN_H / 2 + (f === 0 ? 0.2 : 0);
      for (let b = 0; b < WINDOW_BAYS; b++) {
        const x = -WIDTH / 2 + WIDTH * (b + 0.5) / WINDOW_BAYS;
        if (!(f === 0 && b === Math.floor(WINDOW_BAYS / 2))) win("Window F" + (f + 1) + "." + (b + 1), x, y, DEPTH / 2 + 0.01, 0);
        win("Window back " + (f + 1) + "." + (b + 1), x, y, -DEPTH / 2 - 0.01, 0);
      }
      win("Window side " + (f + 1), WIDTH / 2 + 0.01, y, 0, Math.PI / 2);
      win("Window side L" + (f + 1), -WIDTH / 2 - 0.01, y, 0, Math.PI / 2);
    }
    box("Door", "door", [0, 1.1 + 0.3, DEPTH / 2 + 0.02], [1.0, 2.2, 0.08]);
    box("Door canopy", "roof", [0, 2.55, DEPTH / 2 + 0.5], [1.8, 0.1, 1.1]);
    [-1, 1].forEach((s, i) => cyl("Canopy post " + (i + 1), "trim", [s * 0.8, 0.3, DEPTH / 2 + 0.95], [s * 0.8, 2.5, DEPTH / 2 + 0.95], 0.06, 0.06));
    box("Step 1", "stone", [0, 0.1, DEPTH / 2 + 0.55], [1.8, 0.2, 1.1]);
    box("Step 2", "stone", [0, 0.05, DEPTH / 2 + 1.0], [1.8, 0.1, 0.9]);
    finish({ walls: { color: "#e4d8c3", roughness: 0.92 }, stone: { color: "#8d867b", roughness: 0.9 }, trim: { color: "#f2eee6", roughness: 0.6 },
      roof: { color: "#5a4a44", roughness: 0.8 }, frames: { color: "#f2eee6", roughness: 0.5 }, glass: { color: "#34424d", roughness: 0.05, metalness: 0.5 },
      door: { color: "#5b3a29", roughness: 0.5 } }, "House");
    console.log("House " + WIDTH + " x " + DEPTH + " m, " + STOREYS + " storeys, " + PITCH + " degree roof.");
  }

  function colonnade() {
    /* Colonnade with round arches: steps, columns with base and capital, an arch between each pair,
       entablature and cornice. Arches are one mesh. Run along X, front toward +Z. */
    const BAYS = 6, SPAN = 3.4, COL_R = 0.3, COL_H = 5.2, DEPTH = 1.8, STEPS = 3, ARCH_T = 0.38, SEG = 14, SHOW_ARCHES = true;
    const total = BAYS * SPAN, R = (SPAN - 2 * COL_R) / 2, springY = COL_H - R - ARCH_T - 0.1;
    for (let s = 0; s < STEPS; s++) box("Step " + (s + 1), "stone", [0, 0.09 + 0.18 * s, 0], [total + 1.6 + 0.5 * (STEPS - s), 0.18, DEPTH + 1.2 + 0.5 * (STEPS - s)]);
    const y0 = STEPS * 0.18;
    for (let i = 0; i <= BAYS; i++) {
      const x = -total / 2 + i * SPAN;
      box("Plinth " + (i + 1), "stone", [x, y0 + 0.15, 0], [COL_R * 2.7, 0.3, COL_R * 2.7]);
      cyl("Shaft " + (i + 1), "stone", [x, y0 + 0.3, 0], [x, y0 + COL_H - 0.35, 0], COL_R, COL_R * 0.84);
      box("Capital " + (i + 1), "stone", [x, y0 + COL_H - 0.18, 0], [COL_R * 3.1, 0.3, COL_R * 3.1]);
      box("Abacus " + (i + 1), "stone", [x, y0 + COL_H + 0.02, 0], [COL_R * 3.5, 0.1, COL_R * 3.5]);
    }
    if (SHOW_ARCHES) {
      const V = [], F = [], d = COL_R * 2.2;
      for (let b = 0; b < BAYS; b++) {
        const cx = -total / 2 + (b + 0.5) * SPAN, n0 = V.length / 3, f0 = F.length;
        for (let k = 0; k <= SEG; k++) {
          const a = Math.PI * k / SEG, c = Math.cos(a), s = Math.sin(a);
          [d / 2, -d / 2].forEach(z => { V.push(cx + R * c, y0 + springY + R * s, z, cx + (R + ARCH_T) * c, y0 + springY + (R + ARCH_T) * s, z); });
        }
        /* vertices per step k: 0 inner+z, 1 outer+z, 2 inner-z, 3 outer-z */
        const q = (k, j) => n0 + k * 4 + j;
        for (let k = 0; k < SEG; k++) {
          F.push(4, q(k, 0), q(k, 1), q(k + 1, 1), q(k + 1, 0));       // front face (+z)
          F.push(4, q(k + 1, 2), q(k + 1, 3), q(k, 3), q(k, 2));        // back face (-z)
          F.push(4, q(k, 1), q(k, 3), q(k + 1, 3), q(k + 1, 1));        // extrados, faces away from the opening
        }
        outward(V, F, f0, [cx, y0 + springY, 0]);
        const f1 = F.length;
        for (let k = 0; k < SEG; k++) F.push(4, q(k, 0), q(k + 1, 0), q(k + 1, 2), q(k, 2)); // intrados, faces the opening
        outward(V, F, f1, [cx, y0 + springY, 0], true);
      }
      mesh("Arches", "stone", V, F);
    }
    box("Architrave", "stone", [0, y0 + COL_H + 0.4, 0], [total + COL_R * 4, 0.6, DEPTH]);
    box("Frieze", "trim", [0, y0 + COL_H + 0.95, 0], [total + COL_R * 4 - 0.1, 0.5, DEPTH - 0.1]);
    box("Cornice", "stone", [0, y0 + COL_H + 1.35, 0.1], [total + COL_R * 4 + 0.5, 0.3, DEPTH + 0.5]);
    finish({ stone: { color: "#d8cdb8", roughness: 0.9 }, trim: { color: "#cbbfa6", roughness: 0.9 } }, "Colonnade");
    console.log("Colonnade: " + BAYS + " bays of " + SPAN + " m, columns " + COL_H + " m, arch radius " + R.toFixed(2) + " m.");
  }

  function rotunda() {
    /* Rotunda: stepped base, drum, ring of columns with a ring entablature, and a hollow dome with an oculus.
       The dome is one lat-long shell mesh (outer and inner surface, with the oculus and base rims closed). */
    const R = 6, DRUM_H = 5, COLUMNS = 16, COL_H = 5.6, RINGS = 14, SEG = 40, OCULUS = 0.14, SHELL = 0.4, STEPS = 3;
    const Rc = R + 1.6, a0 = OCULUS * Math.PI / 2;
    for (let s = 0; s < STEPS; s++) cyl("Step " + (s + 1), "stone", [0, 0.18 * s, 0], [0, 0.18 * (s + 1), 0], Rc + 1.8 - s * 0.55, Rc + 1.8 - s * 0.55);
    const y0 = STEPS * 0.18;
    cyl("Drum", "stone", [0, y0, 0], [0, y0 + DRUM_H, 0], R, R);
    const V = [], F = [];
    for (let i = 0; i < COLUMNS; i++) {
      const a = Math.PI * 2 * i / COLUMNS, x = Math.cos(a) * Rc, z = Math.sin(a) * Rc, a2 = Math.PI * 2 * (i + 0.5) / COLUMNS;
      cyl("Column " + (i + 1), "stone", [x, y0, z], [x, y0 + COL_H, z], 0.34, 0.28);
      mbox(V, F, [x, y0 + COL_H + 0.1, z], [0.8, 0.2, 0.8], -a);
      mbox(V, F, [Math.cos(a2) * Rc, y0 + COL_H + 0.55, Math.sin(a2) * Rc], [2 * Rc * Math.sin(Math.PI / COLUMNS) + 0.3, 0.7, 0.9], -a2 - Math.PI / 2);
      /* drum window */
      mbox(V, F, [Math.cos(a2) * (R + 0.02), y0 + DRUM_H * 0.55, Math.sin(a2) * (R + 0.02)], [0.9, 1.8, 0.12], -a2 + Math.PI / 2);
    }
    mesh("Ring entablature and windows", "stone", V, F);
    /* dome shell */
    const DV = [], DF = [], top = y0 + DRUM_H, rows = RINGS + 1;
    const at = (k, j, r) => { const pol = a0 + (Math.PI / 2 - a0) * k / RINGS, a = Math.PI * 2 * j / SEG; return [r * Math.sin(pol) * Math.cos(a), top + r * Math.cos(pol), r * Math.sin(pol) * Math.sin(a)]; };
    for (let k = 0; k < rows; k++) for (let j = 0; j < SEG; j++) DV.push(...at(k, j, R + 0.2));
    for (let k = 0; k < rows; k++) for (let j = 0; j < SEG; j++) DV.push(...at(k, j, R + 0.2 - SHELL));
    const oi = (k, j) => k * SEG + (j % SEG), ii = (k, j) => rows * SEG + k * SEG + (j % SEG), c0 = [0, top, 0];
    let f0 = DF.length;
    for (let k = 0; k < RINGS; k++) for (let j = 0; j < SEG; j++) DF.push(4, oi(k, j), oi(k + 1, j), oi(k + 1, j + 1), oi(k, j + 1));
    outward(DV, DF, f0, c0);
    f0 = DF.length;
    for (let k = 0; k < RINGS; k++) for (let j = 0; j < SEG; j++) DF.push(4, ii(k, j), ii(k + 1, j), ii(k + 1, j + 1), ii(k, j + 1));
    outward(DV, DF, f0, c0, true);
    f0 = DF.length;
    for (let j = 0; j < SEG; j++) DF.push(4, oi(0, j), oi(0, j + 1), ii(0, j + 1), ii(0, j));
    outward(DV, DF, f0, [0, top + R * 2, 0], true);       // oculus rim faces the hole (toward the axis, up)
    f0 = DF.length;
    for (let j = 0; j < SEG; j++) DF.push(4, oi(RINGS, j), oi(RINGS, j + 1), ii(RINGS, j + 1), ii(RINGS, j));
    outward(DV, DF, f0, [0, top + 5, 0]);                 // base rim faces down
    mesh("Dome", "dome", DV, DF, false);
    finish({ stone: { color: "#d9d1c1", roughness: 0.9 }, dome: { color: "#7e9c8a", roughness: 0.5, metalness: 0.4 } }, "Rotunda");
    console.log("Rotunda: dome radius " + R + " m on a " + DRUM_H + " m drum, " + COLUMNS + " columns, oculus " + (R * Math.sin(a0)).toFixed(2) + " m radius.");
  }

  function stairFlights() {
    /* Stair with treads, risers, stringers, balusters and handrails. SHAPE is "straight", "L" or "U" (with a landing).
       Starts at the origin and climbs toward +Z. */
    const SHAPE = "U", STEPS = 20, RISE = 0.17, GOING = 0.28, WIDTH = 1.1, TREAD = 0.045, RAIL_H = 0.9, GAP = 0.12, BALUSTER_EVERY = 2;
    const V = [], F = [], SV = [], SF = [], RV = [], RF = [], BV = [], BF = [];
    const n1 = SHAPE === "straight" ? STEPS : Math.ceil(STEPS / 2), n2 = STEPS - n1;
    function flight(p0, d, n, yStart) {
      /* p0 = [x, z] where the first riser sits, d = [dx, dz] unit direction */
      const ry = Math.atan2(d[0], d[1]), side = [d[1], -d[0]];
      for (let i = 0; i < n; i++) {
        const c = (i + 0.5) * GOING, y = yStart + (i + 1) * RISE;
        mbox(V, F, [p0[0] + d[0] * c, y - TREAD / 2, p0[1] + d[1] * c], [WIDTH, TREAD, GOING], ry);
        mbox(V, F, [p0[0] + d[0] * i * GOING, y - RISE / 2, p0[1] + d[1] * i * GOING], [WIDTH - 0.04, RISE, 0.02], ry);
      }
      const a = [p0[0], yStart, p0[1]], b = [p0[0] + d[0] * n * GOING, yStart + n * RISE, p0[1] + d[1] * n * GOING];
      [-1, 1].forEach(s => {
        const off = [side[0] * s * (WIDTH / 2 + 0.03), 0, side[1] * s * (WIDTH / 2 + 0.03)];
        mbeam(SV, SF, add(a, off), add(b, off), 0.05, 0.3, [0, 1, 0]);
        mbeam(RV, RF, add(add(a, off), [0, RAIL_H, 0]), add(add(b, off), [0, RAIL_H, 0]), 0.06, 0.05, [0, 1, 0]);
        for (let i = 0; i <= n; i += BALUSTER_EVERY) {
          const t = i / n, p = add(add(a, mul(sub(b, a), t)), off);
          mbeam(BV, BF, add(p, [0, 0.02, 0]), add(p, [0, RAIL_H, 0]), 0.025, 0.025, [1, 0, 0]);
        }
      });
    }
    const landY = n1 * RISE, z1 = n1 * GOING;
    flight([0, 0], [0, 1], n1, 0);
    if (SHAPE === "U") {
      const xw = WIDTH + GAP;
      mbox(V, F, [xw / 2, landY - TREAD / 2, z1 + WIDTH / 2], [WIDTH + xw, TREAD, WIDTH], 0);
      flight([xw, z1], [0, -1], n2, landY);
    } else if (SHAPE === "L") {
      mbox(V, F, [0, landY - TREAD / 2, z1 + WIDTH / 2], [WIDTH, TREAD, WIDTH], 0);
      flight([WIDTH / 2, z1 + WIDTH / 2], [1, 0], n2, landY);
    }
    mesh("Treads and risers", "wood", V, F);
    mesh("Stringers", "frame", SV, SF);
    mesh("Handrails", "rail", RV, RF);
    mesh("Balusters", "frame", BV, BF);
    finish({ wood: { color: "#a67c52", roughness: 0.5 }, frame: { color: "#26262a", roughness: 0.4, metalness: 0.7 }, rail: { color: "#6b4a32", roughness: 0.45 } }, "Stair");
    console.log("Stair " + SHAPE + ": " + STEPS + " steps, rise " + RISE + " m, going " + GOING + " m, total height " + (STEPS * RISE).toFixed(2) + " m. 2R + G = " + (2 * RISE + GOING).toFixed(2) + " m (comfortable is about 0.63).");
  }

  function trussBridge() {
    /* Warren truss bridge along X: top and bottom chords, diagonals, verticals, cross beams, deck and two abutments.
       All members are one mesh. */
    const SPAN = 28, BAYS = 8, HEIGHT = 3.6, WIDTH = 4.4, MEMBER = 0.2, DECK = 0.3, ABUTMENT = 2.2;
    const V = [], F = [], dx = SPAN / BAYS, z = WIDTH / 2;
    const P = (i, top, zz) => [-SPAN / 2 + i * dx, top ? HEIGHT : 0, zz];
    [z, -z].forEach(zz => {
      for (let i = 0; i < BAYS; i++) {
        mbeam(V, F, P(i, 0, zz), P(i + 1, 0, zz), MEMBER, MEMBER * 1.2, [0, 1, 0]);
        if (i > 0 && i < BAYS - 1) mbeam(V, F, P(i, 1, zz), P(i + 1, 1, zz), MEMBER, MEMBER * 1.2, [0, 1, 0]);
        const up = i % 2 === 0;
        mbeam(V, F, up ? P(i, 0, zz) : P(i, 1, zz), up ? P(i + 1, 1, zz) : P(i + 1, 0, zz), MEMBER * 0.8, MEMBER * 0.8, [0, 0, 1]);
      }
      for (let i = 1; i < BAYS; i++) mbeam(V, F, P(i, 0, zz), P(i, 1, zz), MEMBER * 0.7, MEMBER * 0.7, [0, 0, 1]);
    });
    for (let i = 1; i < BAYS; i++) { mbeam(V, F, P(i, 1, z), P(i, 1, -z), MEMBER * 0.6, MEMBER * 0.6, [0, 1, 0]); }
    for (let i = 0; i <= BAYS; i++) mbeam(V, F, P(i, 0, z), P(i, 0, -z), 0.18, 0.4, [0, 1, 0]);
    mesh("Truss", "steel", V, F);
    box("Deck", "deck", [0, DECK / 2 + 0.2, 0], [SPAN, DECK, WIDTH + 0.6]);
    [-1, 1].forEach((s, i) => { box("Abutment " + (i + 1), "concrete", [s * (SPAN / 2 + 1.2), -ABUTMENT / 2 + 0.2, 0], [2.4, ABUTMENT + 0.4, WIDTH + 1.2]); box("Bearing " + (i + 1), "concrete", [s * (SPAN / 2 - 0.1), -0.05, 0], [0.8, 0.25, WIDTH]); });
    finish({ steel: { color: "#8c1f1f", roughness: 0.55, metalness: 0.6 }, deck: { color: "#3b3b40", roughness: 0.85 }, concrete: { color: "#a9a8a2", roughness: 0.95 } }, "Truss bridge");
    console.log("Truss bridge: " + SPAN + " m span, " + BAYS + " bays, " + HEIGHT + " m deep.");
  }

  function twistTower() {
    /* Tower of stacked floor plates, each turned and scaled slightly from the one below.
       TWIST is degrees per floor; TAPER is how much smaller the top is (0.4 = 60 percent of the base).
       STEPPED turns it into a setback tower: no twist, the plate size drops in four stages. */
    const FLOORS = 44, FLOOR_H = 3.7, PLATE = 28, TWIST = 2.0, TAPER = 0.4, SLAB = 0.45, STEPPED = false, PODIUM = 2;
    const V = [], F = [], G = [], GF = [];
    for (let i = 0; i < FLOORS; i++) {
      const t = i / (FLOORS - 1), s = STEPPED ? 1 - TAPER * Math.floor(t * 4) / 3 : 1 - TAPER * t, ry = STEPPED ? 0 : i * TWIST * Math.PI / 180, y = i * FLOOR_H + PODIUM;
      mbox(V, F, [0, y + SLAB / 2, 0], [PLATE * s, SLAB, PLATE * s * 0.82], ry);
      mbox(G, GF, [0, y + SLAB + (FLOOR_H - SLAB) / 2, 0], [PLATE * s - 0.9, FLOOR_H - SLAB, PLATE * s * 0.82 - 0.9], ry);
    }
    mesh("Floor plates", "slab", V, F);
    mesh("Glazing", "glass", G, GF);
    cyl("Core", "core", [0, 0, 0], [0, FLOORS * FLOOR_H + PODIUM + 5, 0], PLATE * 0.16, PLATE * 0.12);
    box("Podium", "slab", [0, PODIUM / 2, 0], [PLATE * 1.5, PODIUM, PLATE * 1.3]);
    box("Roof plant", "core", [0, FLOORS * FLOOR_H + PODIUM + 1.2, 0], [PLATE * (1 - TAPER) * 0.5, 2.4, PLATE * (1 - TAPER) * 0.4]);
    finish({ slab: { color: "#e9e9e6", roughness: 0.7 }, glass: { color: "#5f86a0", roughness: 0.08, metalness: 0.7 }, core: { color: "#7d7f82", roughness: 0.8 } }, "Tower");
    console.log("Tower: " + FLOORS + " floors, " + (FLOORS * FLOOR_H).toFixed(0) + " m, " + (STEPPED ? "setbacks" : (FLOORS * TWIST).toFixed(0) + " degrees of twist") + ".");
  }

  function brickWall() {
    /* Brick wall as ONE mesh: every brick is modelled, with a mortar slab behind.
       BOND: "running" (each course offset by half a brick), "stack" (joints line up) or "flemish" (stretchers and headers alternate).
       JITTER moves each brick a little so it looks laid by hand. The wall faces +Z. */
    const WIDTH = 4, HEIGHT = 2.4, BRICK_L = 0.215, BRICK_H = 0.065, BRICK_D = 0.1025, MORTAR = 0.01, BOND = "running", JITTER = 0.003, SEED = 11;
    reseed(SEED);
    const V = [], F = [], rows = Math.floor(HEIGHT / (BRICK_H + MORTAR));
    let count = 0;
    for (let r = 0; r < rows; r++) {
      const y = r * (BRICK_H + MORTAR) + BRICK_H / 2;
      let x = -WIDTH / 2, i = 0;
      if (BOND === "running" && r % 2) x -= (BRICK_L + MORTAR) / 2;
      if (BOND === "flemish" && r % 2) x -= (BRICK_L + MORTAR) / 2 - (BRICK_L - MORTAR) / 4;
      while (x < WIDTH / 2) {
        const header = BOND === "flemish" && i % 2 === 1, l = header ? (BRICK_L - MORTAR) / 2 : BRICK_L;
        const a = Math.max(x, -WIDTH / 2), b = Math.min(x + l, WIDTH / 2);
        if (b - a > 0.02) {
          const j = () => rnd(-JITTER, JITTER);
          mbox(V, F, [(a + b) / 2 + j(), y + j(), j() * 2], [b - a - 0.001, BRICK_H, BRICK_D]);
          count++;
        }
        x += l + MORTAR; i++;
      }
    }
    mesh("Bricks", "brick", V, F);
    box("Mortar", "mortar", [0, rows * (BRICK_H + MORTAR) / 2 - MORTAR / 2, -BRICK_D * 0.3], [WIDTH, rows * (BRICK_H + MORTAR) - MORTAR, BRICK_D * 0.7]);
    finish({ brick: { color: "#a4523a", roughness: 0.9 }, mortar: { color: "#bdb7aa", roughness: 1 } }, "Brick wall");
    console.log("Brick wall: " + count + " bricks in " + rows + " courses, " + BOND + " bond, " + WIDTH + " x " + (rows * (BRICK_H + MORTAR)).toFixed(2) + " m.");
  }

  function breezeBlock() {
    /* Breeze-block screen wall as ONE mesh: a grid of square blocks, each with a round or diamond opening.
       PATTERN: "circle" or "diamond". STAGGER offsets every other row by half a block. Faces +Z. */
    const COLS = 12, ROWS = 8, CELL = 0.2, DEPTH = 0.1, HOLE = 0.72, PATTERN = "circle", STAGGER = false, SEG = 16;
    const V = [], F = [], h = CELL / 2;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (STAGGER && r % 2 && c === COLS - 1) continue;
        const cx = (c - (COLS - 1) / 2 + (STAGGER && r % 2 ? 0.5 : 0)) * CELL, cy = r * CELL + h, n0 = V.length / 3, f0 = F.length;
        const ring = [];
        for (let j = 0; j < SEG; j++) {
          const a = 2 * Math.PI * j / SEG, ca = Math.cos(a), sa = Math.sin(a), m = Math.max(Math.abs(ca), Math.abs(sa));
          const rr = PATTERN === "diamond" ? HOLE * h * 1.25 / (Math.abs(ca) + Math.abs(sa)) : HOLE * h;
          ring.push([ca * rr, sa * rr, ca / m * h, sa / m * h]);
        }
        [DEPTH / 2, -DEPTH / 2].forEach(z => ring.forEach(q => V.push(cx + q[0], cy + q[1], z, cx + q[2], cy + q[3], z)));
        const iF = j => n0 + (j % SEG) * 2, oF = j => n0 + (j % SEG) * 2 + 1, iB = j => n0 + SEG * 2 + (j % SEG) * 2, oB = j => n0 + SEG * 2 + (j % SEG) * 2 + 1;
        for (let j = 0; j < SEG; j++) {
          F.push(4, iF(j), oF(j), oF(j + 1), iF(j + 1));
          F.push(4, iB(j + 1), oB(j + 1), oB(j), iB(j));
          F.push(4, oF(j), oB(j), oB(j + 1), oF(j + 1));
        }
        outward(V, F, f0, [cx, cy, 0]);
        const f1 = F.length;
        for (let j = 0; j < SEG; j++) F.push(4, iF(j), iF(j + 1), iB(j + 1), iB(j));
        outward(V, F, f1, [cx, cy, 0], true);
      }
    }
    mesh("Blocks", "block", V, F);
    box("Plinth", "base", [0, -0.05, 0], [COLS * CELL + 0.1, 0.1, DEPTH + 0.1]);
    box("Cap", "base", [0, ROWS * CELL + 0.04, 0], [COLS * CELL + 0.1, 0.08, DEPTH + 0.1]);
    finish({ block: { color: "#d8d2c6", roughness: 0.95 }, base: { color: "#8f8a80", roughness: 0.9 } }, "Breeze-block screen");
    console.log("Breeze-block screen: " + COLS + " x " + ROWS + " blocks of " + (CELL * 100) + " cm, " + PATTERN + " openings.");
  }

  function pergola() {
    /* Pergola or open pavilion: posts, two beam directions and slats, one mesh. ROOF = "slats" or "none".
       Add an ELEV greater than 0 to lift it onto a plinth. */
    const BAYS_X = 3, BAYS_Z = 2, BAY = 2.6, POST = 0.22, HEIGHT = 2.8, BEAM = 0.2, SLATS = 22, SLAT_W = 0.06, ROOF = "slats", ELEV = 0.15, BENCH = true;
    const V = [], F = [], W = BAYS_X * BAY, D = BAYS_Z * BAY, y0 = ELEV;
    box("Plinth", "stone", [0, ELEV / 2, 0], [W + 1, ELEV, D + 1]);
    for (let i = 0; i <= BAYS_X; i++) for (let j = 0; j <= BAYS_Z; j++) {
      const x = -W / 2 + i * BAY, z = -D / 2 + j * BAY;
      mbeam(V, F, [x, y0, z], [x, y0 + HEIGHT, z], POST, POST, [1, 0, 0]);
    }
    for (let j = 0; j <= BAYS_Z; j++) mbeam(V, F, [-W / 2 - 0.4, y0 + HEIGHT + BEAM / 2, -D / 2 + j * BAY], [W / 2 + 0.4, y0 + HEIGHT + BEAM / 2, -D / 2 + j * BAY], BEAM * 0.7, BEAM, [0, 1, 0]);
    for (let i = 0; i <= BAYS_X; i++) mbeam(V, F, [-W / 2 + i * BAY, y0 + HEIGHT + BEAM * 1.4, -D / 2 - 0.4], [-W / 2 + i * BAY, y0 + HEIGHT + BEAM * 1.4, D / 2 + 0.4], BEAM * 0.6, BEAM * 0.8, [0, 1, 0]);
    if (ROOF === "slats") for (let k = 0; k < SLATS; k++) { const x = -W / 2 - 0.4 + (W + 0.8) * (k + 0.5) / SLATS; mbeam(V, F, [x, y0 + HEIGHT + BEAM * 2.1, -D / 2 - 0.5], [x, y0 + HEIGHT + BEAM * 2.1, D / 2 + 0.5], SLAT_W, 0.05, [0, 1, 0]); }
    mesh("Frame", "timber", V, F);
    if (BENCH) { box("Bench seat", "timber", [0, y0 + 0.45, D / 2 - 0.35], [W - 0.6, 0.06, 0.4]); [-1, 1].forEach((s, i) => box("Bench leg " + (i + 1), "timber", [s * (W / 2 - 0.5), y0 + 0.22, D / 2 - 0.35], [0.08, 0.44, 0.36])); }
    finish({ timber: { color: "#9a6b45", roughness: 0.6 }, stone: { color: "#b7b2a8", roughness: 0.9 } }, "Pergola");
    console.log("Pergola " + W.toFixed(1) + " x " + D.toFixed(1) + " m, " + HEIGHT + " m to the beams.");
  }

  function terrain() {
    /* Terrain as ONE mesh: a seeded height field (layered value noise) with a raised island falloff and a water plane.
       Change SEED for another landscape. Size is metres. */
    const SEED = 7, SIZE = 120, GRID = 72, HEIGHT = 26, ROUGH = 0.45, SCALE = 3.2, ISLAND = true, WATER = 1.6, RIDGES = 0.35;
    reseed(SEED);
    const V = [], F = [], n = GRID + 1, hs = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u = i / GRID, v = j / GRID;
      let h = 0, amp = 1, f = SCALE, tot = 0;
      for (let o = 0; o < 5; o++) { const q = noise2(u * f + 11.3, v * f + 5.7); h += (RIDGES ? (1 - RIDGES) * q + RIDGES * (1 - Math.abs(2 * q - 1)) : q) * amp; tot += amp; amp *= ROUGH; f *= 2.05; }
      h /= tot;
      if (ISLAND) { const d = Math.hypot(u - 0.5, v - 0.5) * 2; h *= Math.max(0, 1 - Math.pow(d, 2.2)); }
      hs.push(h);
      V.push((u - 0.5) * SIZE, h * HEIGHT, (v - 0.5) * SIZE);
    }
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const a = j * n + i; F.push(4, a, a + n, a + n + 1, a + 1); }
    /* faces must point up: check one and flip all if not */
    const nrm = cross(sub([V[3 * (n)], V[3 * n + 1], V[3 * n + 2]], [V[0], V[1], V[2]]), sub([V[3], V[4], V[5]], [V[0], V[1], V[2]]));
    if (nrm[1] < 0) for (let i = 0; i < F.length; i += 5) { const t = F[i + 2]; F[i + 2] = F[i + 4]; F[i + 4] = t; }
    mesh("Land", "land", V, F, false);
    box("Water", "water", [0, WATER - 0.05, 0], [SIZE * 1.02, 0.1, SIZE * 1.02]);
    const top = Math.max(...hs) * HEIGHT;
    finish({ land: { color: "#6f8a4f", roughness: 0.95 }, water: { color: "#3f7f9a", roughness: 0.1, metalness: 0.2 } }, "Terrain");
    console.log("Terrain: " + SIZE + " m square, " + (n * n) + " vertices, highest point " + top.toFixed(1) + " m, water at " + WATER + " m. Seed " + SEED + ".");
  }

  function compound() {
    /* Walled residential compound: perimeter wall with pillars, sliding gate, main house with veranda and
       flat roof, gatehouse, water tank on a stand, generator house, paved drive and trees. Gate faces +Z. */
    const LOT_W = 26, LOT_D = 32, WALL_H = 2.6, HOUSE_W = 14, HOUSE_D = 9, HOUSE_H = 3.4, FLOORS = 1, GATE_W = 4.2, SEED = 5;
    reseed(SEED);
    const hw = LOT_W / 2, hd = LOT_D / 2, T = 0.25;
    box("Ground", "ground", [0, -0.05, 0], [LOT_W + 8, 0.1, LOT_D + 8]);
    box("Wall back", "wall", [0, WALL_H / 2, -hd], [LOT_W, WALL_H, T]);
    [-1, 1].forEach((s, i) => box("Wall side " + (i + 1), "wall", [s * hw, WALL_H / 2, 0], [T, WALL_H, LOT_D]));
    const segW = (GATE_W > 0) ? (LOT_W - GATE_W) / 2 : LOT_W;
    [-1, 1].forEach((s, i) => box("Wall front " + (i + 1), "wall", [s * (GATE_W / 2 + segW / 2), WALL_H / 2, hd], [segW, WALL_H, T]));
    for (let k = 0; k <= 8; k++) { const x = -hw + LOT_W * k / 8; box("Pillar back " + k, "pillar", [x, WALL_H / 2 + 0.15, -hd], [0.45, WALL_H + 0.3, 0.45]); }
    for (let k = 1; k < 8; k++) { const z = -hd + LOT_D * k / 8; [-1, 1].forEach((s, i) => box("Pillar side " + k + "." + (i + 1), "pillar", [s * hw, WALL_H / 2 + 0.15, z], [0.45, WALL_H + 0.3, 0.45])); }
    [-1, 1].forEach((s, i) => { box("Gate pillar " + (i + 1), "pillar", [s * (GATE_W / 2 + 0.3), 1.6, hd], [0.6, 3.2, 0.6]); box("Gate pillar cap " + (i + 1), "trim", [s * (GATE_W / 2 + 0.3), 3.3, hd], [0.75, 0.15, 0.75]); });
    box("Gate left", "gate", [-GATE_W / 4, 1.1, hd], [GATE_W / 2 - 0.05, 2.0, 0.08]);
    box("Gate right", "gate", [GATE_W / 4, 1.1, hd], [GATE_W / 2 - 0.05, 2.0, 0.08]);
    for (let k = 1; k < 10; k++) box("Gate bar " + k, "gate", [-GATE_W / 2 + GATE_W * k / 10, 1.1, hd + 0.05], [0.03, 1.9, 0.03]);
    box("Drive", "paving", [0, 0.01, hd / 2 - 1], [GATE_W - 0.6, 0.04, hd + 2]);
    box("Forecourt", "paving", [0, 0.01, -2], [HOUSE_W * 0.7, 0.04, 6]);
    const hz = -hd + HOUSE_D / 2 + 4, H = FLOORS * HOUSE_H;
    box("House", "house", [0, H / 2, hz], [HOUSE_W, H, HOUSE_D]);
    box("House roof slab", "trim", [0, H + 0.1, hz], [HOUSE_W + 0.5, 0.2, HOUSE_D + 0.5]);
    box("Parapet", "trim", [0, H + 0.45, hz], [HOUSE_W + 0.4, 0.5, HOUSE_D + 0.4]);
    box("Veranda slab", "trim", [0, 0.1, hz + HOUSE_D / 2 + 1.1], [HOUSE_W - 2, 0.2, 2.2]);
    box("Veranda roof", "trim", [0, HOUSE_H - 0.2, hz + HOUSE_D / 2 + 1.1], [HOUSE_W - 1.5, 0.2, 2.6]);
    for (let k = 0; k < 6; k++) cyl("Veranda column " + (k + 1), "trim", [-HOUSE_W / 2 + 1.5 + (HOUSE_W - 3) * k / 5, 0.2, hz + HOUSE_D / 2 + 2.1], [-HOUSE_W / 2 + 1.5 + (HOUSE_W - 3) * k / 5, HOUSE_H - 0.3, hz + HOUSE_D / 2 + 2.1], 0.13, 0.13);
    for (let f = 0; f < FLOORS; f++) for (let k = 0; k < 5; k++) box("Window " + (f + 1) + "." + (k + 1), "glass", [-HOUSE_W / 2 + 1.6 + (HOUSE_W - 3.2) * k / 4, f * HOUSE_H + 1.7, hz + HOUSE_D / 2 + 0.02], [1.3, 1.2, 0.06]);
    box("Front door", "door", [0, 1.1, hz + HOUSE_D / 2 + 0.03], [1.2, 2.2, 0.08]);
    box("Gatehouse", "house", [hw - 4, 1.4, hd - 4], [5, 2.8, 3.6]);
    box("Gatehouse roof", "trim", [hw - 4, 2.9, hd - 4], [5.4, 0.2, 4]);
    box("Gatehouse door", "door", [hw - 4, 1.0, hd - 2.17], [0.9, 2.0, 0.06]);
    box("Generator house", "house", [-hw + 2.2, 1.0, -hd + 3], [3, 2, 2.4]);
    box("Generator roof", "trim", [-hw + 2.2, 2.1, -hd + 3], [3.3, 0.15, 2.7]);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b], i) => cyl("Tank leg " + (i + 1), "steel", [-hw + 2.2 + a * 0.6, 0, -hd + 8 + b * 0.6], [-hw + 2.2 + a * 0.6, 2.4, -hd + 8 + b * 0.6], 0.05, 0.05));
    cyl("Water tank", "tank", [-hw + 2.2, 2.4, -hd + 8], [-hw + 2.2, 3.9, -hd + 8], 0.95, 0.85);
    for (let k = 0; k < 6; k++) {
      const x = rnd(-hw + 2, hw - 2), z = rnd(-hd + 3, hd - 5);
      if (Math.abs(x) < HOUSE_W / 2 + 1 && z > hz - HOUSE_D / 2 - 1 && z < hz + HOUSE_D / 2 + 3) continue;
      const t = rnd(0.85, 1.3);
      cyl("Tree trunk " + (k + 1), "trunk", [x, 0, z], [x, 2.2 * t, z], 0.14 * t, 0.1 * t);
      blob("Tree crown " + (k + 1), "leaves", [x, 3.4 * t, z], [1.5 * t, 1.3 * t, 1.5 * t]);
    }
    finish({ ground: { color: "#a58f6a", roughness: 1 }, wall: { color: "#ddd5c4", roughness: 0.95 }, pillar: { color: "#c9bfa9", roughness: 0.9 }, trim: { color: "#f3efe6", roughness: 0.7 },
      gate: { color: "#1f2a33", roughness: 0.5, metalness: 0.7 }, paving: { color: "#8b8a86", roughness: 0.9 }, house: { color: "#efe3cc", roughness: 0.9 }, glass: { color: "#34424d", roughness: 0.05, metalness: 0.5 },
      door: { color: "#5b3a29", roughness: 0.5 }, steel: { color: "#444a50", roughness: 0.5, metalness: 0.8 }, tank: { color: "#1d4f91", roughness: 0.5 }, trunk: { color: "#5e4632", roughness: 0.9 }, leaves: { color: "#3f7d3c", roughness: 0.85 } }, "Compound");
    console.log("Compound " + LOT_W + " x " + LOT_D + " m, gate " + GATE_W + " m on the +Z side.");
  }

  function village() {
    /* Village of round huts with thatched cone roofs, a granary on stilts, a central tree, and a post fence.
       Seeded: the same SEED gives the same layout. */
    const SEED = 21, HUTS = 9, RADIUS = 11, HUT_R_MIN = 1.5, HUT_R_MAX = 2.2, WALL_H = 1.9, FENCE_POSTS = 48, SIDES = 14;
    reseed(SEED);
    lowpoly(SIDES);
    cyl("Ground", "ground", [0, -0.1, 0], [0, 0, 0], RADIUS + 4, RADIUS + 4);
    const placed = [[0, 0, 2.4]];
    for (let i = 0; i < HUTS; i++) {
      let p = null;
      for (let t = 0; t < 60 && !p; t++) {
        const a = rnd(0, Math.PI * 2), r = Math.sqrt(rand()) * (RADIUS - 2.5), x = Math.cos(a) * r, z = Math.sin(a) * r, hr = rnd(HUT_R_MIN, HUT_R_MAX);
        if (placed.every(q => Math.hypot(q[0] - x, q[1] - z) > q[2] + hr + 0.9)) p = [x, z, hr];
      }
      if (!p) continue;
      placed.push(p);
      const [x, z, r] = p, face = Math.atan2(-x, -z);
      cyl("Hut wall " + (i + 1), "mud", [x, 0, z], [x, WALL_H, z], r, r);
      cyl("Thatch " + (i + 1), "thatch", [x, WALL_H, z], [x, WALL_H + r * 0.95 + 0.6, z], r + 0.5, 0.04);
      cyl("Thatch eave " + (i + 1), "thatch", [x, WALL_H - 0.15, z], [x, WALL_H + 0.05, z], r + 0.5, r + 0.5);
      box("Hut door " + (i + 1), "door", [x + Math.sin(face) * (r - 0.02), 0.8, z + Math.cos(face) * (r - 0.02)], [0.7, 1.6, 0.08], [0, face, 0]);
    }
    const gx = RADIUS * 0.55, gz = -RADIUS * 0.35;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b], i) => cyl("Granary stilt " + (i + 1), "wood", [gx + a * 0.6, 0, gz + b * 0.6], [gx + a * 0.6, 0.9, gz + b * 0.6], 0.07, 0.07));
    cyl("Granary", "mud", [gx, 0.9, gz], [gx, 2.3, gz], 1.0, 1.0);
    cyl("Granary roof", "thatch", [gx, 2.3, gz], [gx, 3.3, gz], 1.3, 0.04);
    cyl("Tree trunk", "wood", [0, 0, 0], [0, 3.4, 0], 0.4, 0.28);
    blob("Tree crown", "leaves", [0, 4.8, 0], [3, 1.9, 3]);
    lowpoly(0);
    for (let k = 0; k < FENCE_POSTS; k++) { const a = Math.PI * 2 * k / FENCE_POSTS, x = Math.cos(a) * RADIUS, z = Math.sin(a) * RADIUS; if (k % 12 === 3) continue; cyl("Fence post " + (k + 1), "wood", [x, 0, z], [x, 1.2 + (k % 3) * 0.08, z], 0.06, 0.05); }
    finish({ ground: { color: "#a67f56", roughness: 1 }, mud: { color: "#b5855a", roughness: 0.95 }, thatch: { color: "#c9a85b", roughness: 1 }, door: { color: "#4a3425", roughness: 0.8 },
      wood: { color: "#6b4a32", roughness: 0.9 }, leaves: { color: "#4a7c3a", roughness: 0.85 } }, "Village");
    console.log("Village: " + (placed.length - 1) + " huts placed (seed " + SEED + ").");
  }

  function cityBlock() {
    /* City blocks: a grid of lots with roads, pavements, seeded buildings (height, footprint, setback), floor lines,
       rooftop plant, street lamps and trees. Floor lines and plant are merged into a single mesh. */
    const SEED = 3, BLOCKS_X = 3, BLOCKS_Z = 3, LOT = 22, ROAD = 9, MAX_FLOORS = 22, FLOOR_H = 3.4, LAMP_EVERY = 11;
    reseed(SEED);
    const pitch = LOT + ROAD, W = BLOCKS_X * pitch + ROAD, D = BLOCKS_Z * pitch + ROAD, FV = [], FF = [];
    box("Roads", "road", [0, -0.12, 0], [W, 0.1, D]);
    for (let i = 0; i < BLOCKS_X; i++) for (let j = 0; j < BLOCKS_Z; j++) {
      const cx = (i - (BLOCKS_X - 1) / 2) * pitch, cz = (j - (BLOCKS_Z - 1) / 2) * pitch;
      box("Pavement " + (i + 1) + "." + (j + 1), "pave", [cx, -0.04, cz], [LOT + 3, 0.16, LOT + 3]);
      const parts = rand() > 0.55 ? 2 : 1;
      for (let p = 0; p < parts; p++) {
        const w = parts === 1 ? rnd(LOT * 0.62, LOT * 0.9) : rnd(LOT * 0.38, LOT * 0.5), d = rnd(LOT * 0.55, LOT * 0.9);
        const ox = parts === 1 ? rnd(-1.5, 1.5) : (p ? 1 : -1) * LOT * 0.26, oz = rnd(-1.5, 1.5);
        const fl = Math.max(3, Math.round(Math.pow(rand(), 1.6) * MAX_FLOORS + 3)), h = fl * FLOOR_H, glass = rand() > 0.5;
        const name = "Building " + (i + 1) + "." + (j + 1) + (parts > 1 ? String.fromCharCode(97 + p) : "");
        const tiers = h > 40 && rand() > 0.4 ? 2 : 1, h1 = tiers === 2 ? h * 0.65 : h;
        box(name, glass ? "glass" : "masonry", [cx + ox, h1 / 2, cz + oz], [w, h1, d]);
        if (tiers === 2) box(name + " upper", glass ? "glass" : "masonry", [cx + ox, h1 + (h - h1) / 2, cz + oz], [w * 0.68, h - h1, d * 0.68]);
        for (let f = 1; f < Math.min(fl, 30); f++) mbox(FV, FF, [cx + ox, f * FLOOR_H, cz + oz], [w + 0.05, 0.1, d + 0.05]);
        mbox(FV, FF, [cx + ox + rnd(-w / 4, w / 4), h + 0.6, cz + oz + rnd(-d / 4, d / 4)], [rnd(1.5, 3), 1.2, rnd(1.5, 3)]);
      }
      for (let t = 0; t < 3; t++) { const a = rnd(0, 6.28), r = LOT / 2 + 1.4, x = cx + Math.cos(a) * r * (rand() > 0.5 ? 1 : 0.2), z = cz + Math.sin(a) * r; cyl("Tree trunk " + (i + 1) + "." + (j + 1) + "." + (t + 1), "trunk", [x, 0, z], [x, 2.2, z], 0.12, 0.09); blob("Tree crown " + (i + 1) + "." + (j + 1) + "." + (t + 1), "leaves", [x, 3.2, z], [1.2, 1.1, 1.2]); }
    }
    mesh("Floor lines and rooftop plant", "trim", FV, FF);
    for (let i = 0; i < BLOCKS_X; i++) for (let k = -1; k <= 1; k += 2) { const x = (i - (BLOCKS_X - 1) / 2) * pitch; for (let z = -D / 2 + 3; z < D / 2; z += LAMP_EVERY) { cyl("Lamp " + (i + 1) + "." + (z | 0), "lamp", [x + k * (LOT / 2 + 3.5), 0, z], [x + k * (LOT / 2 + 3.5), 5.5, z], 0.07, 0.05); } }
    finish({ road: { color: "#2b2c30", roughness: 0.9 }, pave: { color: "#9c9a94", roughness: 0.9 }, masonry: { color: "#b8a894", roughness: 0.9 }, glass: { color: "#4f7088", roughness: 0.1, metalness: 0.6 },
      trim: { color: "#d9d6cf", roughness: 0.8 }, trunk: { color: "#5e4632", roughness: 0.9 }, leaves: { color: "#3f7d3c", roughness: 0.85 }, lamp: { color: "#2c2f33", roughness: 0.5, metalness: 0.8 } }, "City block");
    console.log("City block: " + BLOCKS_X + " x " + BLOCKS_Z + " blocks, seed " + SEED + ", " + (W | 0) + " x " + (D | 0) + " m.");
  }

  function diningSet() {
    /* Dining table with chairs, one mesh per kind of part. SEATS per long side; the table grows to fit.
       SHAPE "rect" or "round". Metres, floor at y = 0. */
    const SHAPE = "rect", SEATS = 3, SEAT_GAP = 0.62, WIDTH = 1.0, HEIGHT = 0.76, TOP_T = 0.045, LEG = 0.07, CHAIR_H = 0.46, BACK_H = 0.88, ROUND_R = 0.8;
    const V = [], F = [], C = [], CF = [];
    const L = SHAPE === "round" ? ROUND_R * 2 : SEATS * SEAT_GAP + 0.3;
    if (SHAPE === "round") cyl("Table top", "wood", [0, HEIGHT - TOP_T / 2, 0], [0, HEIGHT + TOP_T / 2, 0], ROUND_R, ROUND_R);
    else mbox(V, F, [0, HEIGHT - TOP_T / 2, 0], [L, TOP_T, WIDTH]);
    if (SHAPE === "round") { cyl("Pedestal", "wood", [0, 0, 0], [0, HEIGHT - TOP_T, 0], 0.09, 0.09); cyl("Foot", "wood", [0, 0, 0], [0, 0.04, 0], 0.4, 0.4); }
    else [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => mbeam(V, F, [a * (L / 2 - 0.1), 0, b * (WIDTH / 2 - 0.1)], [a * (L / 2 - 0.1), HEIGHT - TOP_T, b * (WIDTH / 2 - 0.1)], LEG, LEG, [1, 0, 0]));
    mesh("Table", "wood", V, F);
    function chair(x, z, face) {
      const a = [], b = [], ca = Math.cos(face), sa = Math.sin(face);
      const P = (lx, ly, lz) => [x + lx * ca + lz * sa, ly, z - lx * sa + lz * ca];
      mbox(a, b, P(0, CHAIR_H, 0), [0.42, 0.04, 0.42], face);
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([i, j]) => mbeam(a, b, P(i * 0.18, 0, j * 0.18), P(i * 0.18, CHAIR_H, j * 0.18), 0.04, 0.04, [1, 0, 0]));
      mbox(a, b, P(0, (CHAIR_H + BACK_H) / 2 + 0.05, -0.2), [0.4, BACK_H - CHAIR_H - 0.02, 0.035], face);
      const n = C.length / 3; for (let i = 0; i < a.length; i++) C.push(a[i]); b.forEach((q, i) => CF.push(i === 0 || false ? q : q));
      /* faces refer to local indexes: shift them */
      let i = CF.length - b.length; while (i < CF.length) { const k = CF[i]; for (let j = 1; j <= k; j++) CF[i + j] += n; i += k + 1; }
    }
    if (SHAPE === "round") { const N = SEATS * 2; for (let k = 0; k < N; k++) { const t = 2 * Math.PI * k / N, r = ROUND_R + 0.28; chair(Math.sin(t) * r, Math.cos(t) * r, Math.atan2(-Math.sin(t), -Math.cos(t))); } }
    else for (let k = 0; k < SEATS; k++) { const x = (k - (SEATS - 1) / 2) * SEAT_GAP; chair(x, WIDTH / 2 + 0.28, Math.PI); chair(x, -WIDTH / 2 - 0.28, 0); }
    mesh("Chairs", "chair", C, CF);
    finish({ wood: { color: "#8a5a38", roughness: 0.55 }, chair: { color: "#d9cfbf", roughness: 0.7 } }, "Dining set");
    console.log("Dining set: " + (SHAPE === "round" ? SEATS * 2 : SEATS * 2) + " chairs, " + SHAPE + " table.");
  }

  function livingSet() {
    /* Living room set: sofa (3 seats), armchair, coffee table, rug, floor lamp and TV unit. Facing +Z. One mesh per material. */
    const SEATS = 3, SOFA_W = 2.3, FABRIC = "#4b5e6d", RUG = "#c9b79c", ACCENT = "#d9822b";
    const S = [], SF = [], W = [], WF = [], M = [], MF = [];
    mbox(S, SF, [0, 0.22, 0], [SOFA_W, 0.34, 0.95]);
    for (let i = 0; i < SEATS; i++) mbox(S, SF, [(i - (SEATS - 1) / 2) * (SOFA_W - 0.4) / SEATS, 0.46, 0.07], [(SOFA_W - 0.4) / SEATS - 0.02, 0.16, 0.8]);
    mbox(S, SF, [0, 0.62, -0.38], [SOFA_W, 0.62, 0.18]);
    [-1, 1].forEach(s => mbox(S, SF, [s * (SOFA_W / 2 - 0.1), 0.45, 0.02], [0.2, 0.5, 0.95]));
    mbox(S, SF, [1.8, 0.2, 1.1], [0.8, 0.32, 0.8], -0.5);
    mbox(S, SF, [1.8, 0.4, 1.0], [0.62, 0.14, 0.62], -0.5);
    mbox(S, SF, [1.75, 0.65, 0.78], [0.62, 0.55, 0.15], -0.5);
    mesh("Seating", "fabric", S, SF);
    mbox(W, WF, [0, 0.19, 1.25], [1.1, 0.04, 0.6]);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => mbeam(W, WF, [a * 0.5, 0, 1.25 + b * 0.25], [a * 0.5, 0.19, 1.25 + b * 0.25], 0.05, 0.05, [1, 0, 0]));
    mbox(W, WF, [0, 0.25, 3.4], [1.6, 0.5, 0.4]);
    mbox(W, WF, [0, 1.0, 3.55], [1.25, 0.7, 0.05]);
    mesh("Wood and screen", "wood", W, WF);
    box("Rug", "rug", [0, 0.008, 1.2], [2.8, 0.016, 2.0]);
    cyl("Lamp base", "metal", [-1.6, 0, 0.3], [-1.6, 0.03, 0.3], 0.14, 0.14);
    cyl("Lamp pole", "metal", [-1.6, 0, 0.3], [-1.6, 1.5, 0.3], 0.015, 0.015);
    cyl("Lamp shade", "shade", [-1.6, 1.35, 0.3], [-1.6, 1.7, 0.3], 0.24, 0.15);
    finish({ fabric: { color: FABRIC, roughness: 0.95 }, wood: { color: "#6b4a32", roughness: 0.5 }, rug: { color: RUG, roughness: 1 }, metal: { color: "#2b2b2d", roughness: 0.4, metalness: 0.8 }, shade: { color: ACCENT, roughness: 0.8, emissive: "#ffc477", emissiveIntensity: 1.4 } }, "Living set");
    console.log("Living set: " + SEATS + "-seat sofa, armchair, coffee table, rug, lamp, TV unit.");
  }

  function dollyTrack() {
    /* Camera dolly track with a dolly and a tripod head, for planning a move.
       SHAPE "straight" or "curve". The camera position of the dolly at each T is printed so you can place the
       scene camera. Works along Z (straight) or around an arc about the origin (curve). */
    const SHAPE = "curve", LENGTH = 8, RADIUS = 5, ARC_DEG = 90, GAUGE = 0.75, CAM_HEIGHT = 1.5, T = [0, 0.5, 1];
    const V = [], F = [], pts = [], N = 24;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      if (SHAPE === "straight") pts.push({ p: [0, 0, (u - 0.5) * LENGTH], t: [0, 0, 1] });
      else { const a = (u - 0.5) * ARC_DEG * Math.PI / 180; pts.push({ p: [Math.sin(a) * RADIUS, 0, Math.cos(a) * RADIUS - RADIUS], t: [Math.cos(a), 0, -Math.sin(a)] }); }
    }
    function at(u) { const f = Math.min(N - 1e-6, u * N), i = Math.floor(f); const A = pts[i], B = pts[i + 1], k = f - i; return { p: lerp(A.p, B.p, k), t: unit(lerp(A.t, B.t, k)) }; }
    pts.forEach((q, i) => { if (i === pts.length - 1) return; const r = pts[i + 1]; [-1, 1].forEach(s => { const side = (d) => [d.t[2], 0, -d.t[0]]; const a = add(q.p, mul(side(q), s * GAUGE / 2)), b = add(r.p, mul(side(r), s * GAUGE / 2)); mbeam(V, F, add(a, [0, 0.03, 0]), add(b, [0, 0.03, 0]), 0.05, 0.05, [0, 1, 0]); }); });
    for (let i = 0; i < pts.length; i += 2) { const q = pts[i], s = [q.t[2], 0, -q.t[0]]; mbeam(V, F, add(q.p, mul(s, -GAUGE / 2 - 0.05)), add(q.p, mul(s, GAUGE / 2 + 0.05)), 0.1, 0.03, [0, 1, 0]); }
    mesh("Track", "track", V, F);
    const d = at(0.5), d1 = d.p, ang = Math.atan2(d.t[0], d.t[2]);
    box("Dolly deck", "dolly", add(d1, [0, 0.18, 0]), [0.9, 0.08, 0.7], [0, ang, 0]);
    [-1, 1].forEach((s, i) => [-1, 1].forEach((u, j) => cyl("Wheel " + (i * 2 + j + 1), "rubber", add(d1, add(mul(d.t, u * 0.3), mul([d.t[2], 0, -d.t[0]], s * GAUGE / 2 - s * 0.03))), add(d1, add(mul(d.t, u * 0.3), mul([d.t[2], 0, -d.t[0]], s * GAUGE / 2 + s * 0.03))), 0.1, 0.1)));
    cyl("Column", "dolly", add(d1, [0, 0.22, 0]), add(d1, [0, CAM_HEIGHT - 0.1, 0]), 0.04, 0.04);
    box("Head", "dolly", add(d1, [0, CAM_HEIGHT, 0]), [0.14, 0.08, 0.2], [0, ang, 0]);
    box("Camera body", "camera", add(d1, add([0, CAM_HEIGHT + 0.14, 0], mul(d.t, 0.02))), [0.12, 0.14, 0.2], [0, ang, 0]);
    [0, 0.5, 1].filter(x => T.indexOf(x) >= 0 || true).forEach(u => { const w = at(u); console.log("T " + u + ": camera at [" + w.p[0].toFixed(2) + ", " + CAM_HEIGHT + ", " + w.p[2].toFixed(2) + "], track direction [" + w.t[0].toFixed(2) + ", " + w.t[2].toFixed(2) + "]"); });
    finish({ track: { color: "#4a4d52", roughness: 0.5, metalness: 0.8 }, dolly: { color: "#2e3237", roughness: 0.6, metalness: 0.5 }, rubber: { color: "#151515", roughness: 0.9 }, camera: { color: "#a8abb0", roughness: 0.4, metalness: 0.6 } }, "Dolly track");
  }

  function lightKit() {
    /* Three-point lighting kit for a subject at the origin, as stands, heads, flags and a bounce card.
       It is a planning layout: it places light stands and prints each stand's position and aim so the lights
       in the Lighting panel can be matched to it. Angles are degrees from the camera axis (camera on +Z). */
    const KEY_ANGLE = 40, KEY_HEIGHT = 2.4, KEY_DIST = 3, FILL_ANGLE = -50, FILL_HEIGHT = 1.6, FILL_DIST = 3.6, RIM_ANGLE = 150, RIM_HEIGHT = 2.6, RIM_DIST = 3, BOUNCE = true, FLAG = true;
    box("Floor", "floor", [0, -0.02, 0], [8, 0.04, 8]);
    cyl("Subject mark", "tape", [0, 0, 0], [0, 0.01, 0], 0.18, 0.18);
    function head(name, ang, h, dist, colour) {
      const a = ang * Math.PI / 180, x = Math.sin(a) * dist, z = Math.cos(a) * dist, d = [-x, h - 1.5, -z];
      for (let k = 0; k < 3; k++) { const b = k * 2.094 + 0.4; cyl(name + " leg " + (k + 1), "stand", [x + Math.cos(b) * 0.4, 0, z + Math.sin(b) * 0.4], [x, h - 0.05, z], 0.012, 0.012); }
      cyl(name + " pole", "stand", [x, 0.2, z], [x, h, z], 0.02, 0.02);
      box(name + " head", colour, [x, h + 0.12, z], [0.5, 0.35, 0.18], [0, Math.atan2(-x, -z), 0]);
      console.log(name + ": at [" + x.toFixed(2) + ", " + (h + 0.12).toFixed(2) + ", " + z.toFixed(2) + "], aim at the subject (0, 1.5, 0), " + len([x, h - 1.5, z]).toFixed(2) + " m away.");
      return [x, z];
    }
    const k = head("Key", KEY_ANGLE, KEY_HEIGHT, KEY_DIST, "key"), f = head("Fill", FILL_ANGLE, FILL_HEIGHT, FILL_DIST, "fill"), r = head("Rim", RIM_ANGLE, RIM_HEIGHT, RIM_DIST, "rim");
    if (BOUNCE) { const x = -f[0] * 0.5, z = -0.4; box("Bounce card", "card", [x, 0.8, z], [1.1, 1.6, 0.03], [0, Math.atan2(x, 1), 0]); }
    if (FLAG) { box("Flag", "flag", [r[0] * 0.45 + 0.4, 1.9, r[1] * 0.45], [0.8, 1.0, 0.03], [0, Math.atan2(r[0], r[1]) + 1.2, 0]); }
    finish({ floor: { color: "#3a3b3e", roughness: 0.9 }, tape: { color: "#e8d43a", roughness: 0.8 }, stand: { color: "#222427", roughness: 0.5, metalness: 0.7 }, key: { color: "#f4efe0", roughness: 0.4, emissive: "#fff3d6", emissiveIntensity: 1.2 }, fill: { color: "#bcd3e8", roughness: 0.4, emissive: "#cfe3f5", emissiveIntensity: 0.8 }, rim: { color: "#e8b890", roughness: 0.4, emissive: "#ffd2a8", emissiveIntensity: 1 }, card: { color: "#f2f2f0", roughness: 0.9 }, flag: { color: "#101010", roughness: 1 } }, "Light kit");
  }

  function sahelianMosque() {
    /* Sudano-Sahelian mud-brick mosque, in the manner of the great mud mosques of the Niger bend: a massive front wall
       with tapering pilaster towers capped by finials, rows of protruding palm-wood beams (toron) that masons climb,
       a buttressed side wall and a plastered parapet. A stylised study, not a copy of any one building.
       The front faces +Z. */
    const WIDTH = 26, DEPTH = 18, WALL_H = 9, TOWERS = 7, TOWER_H = 13, BASE_RAISE = 1.6, TORON_ROWS = 4, TORON_EVERY = 1.1, SEED = 9, BUTTRESS_EVERY = 3.2;
    reseed(SEED);
    box("Plinth", "plaster", [0, BASE_RAISE / 2, 0], [WIDTH + 3, BASE_RAISE, DEPTH + 3]);
    box("Hall walls", "mud", [0, BASE_RAISE + WALL_H / 2, -1], [WIDTH, WALL_H, DEPTH - 2]);
    box("Parapet", "plaster", [0, BASE_RAISE + WALL_H + 0.3, -1], [WIDTH + 0.4, 0.6, DEPTH - 1.6]);
    box("Prayer hall roof", "plaster", [0, BASE_RAISE + WALL_H + 0.7, -1], [WIDTH - 1.2, 0.2, DEPTH - 3.2]);
    const V = [], F = [], L = [], LF = [];
    for (let i = 0; i < TOWERS; i++) {
      const x = -WIDTH / 2 + WIDTH * i / (TOWERS - 1), h = TOWER_H + (i === Math.floor(TOWERS / 2) ? 3.5 : (i % 2 ? -1 : 0)), r0 = 1.25;
      cyl("Tower " + (i + 1), "mud", [x, BASE_RAISE, DEPTH / 2 - 0.8], [x, BASE_RAISE + h, DEPTH / 2 - 0.8], r0, r0 * 0.55);
      cyl("Tower cap " + (i + 1), "plaster", [x, BASE_RAISE + h, DEPTH / 2 - 0.8], [x, BASE_RAISE + h + 0.45, DEPTH / 2 - 0.8], r0 * 0.62, r0 * 0.5);
      blob("Finial " + (i + 1), "egg", [x, BASE_RAISE + h + 1.0, DEPTH / 2 - 0.8], [0.34, 0.5, 0.34]);
      for (let r = 0; r < TORON_ROWS; r++) {
        const y = BASE_RAISE + 2.2 + r * ((h - 3) / TORON_ROWS), rr = r0 - (r0 - r0 * 0.55) * ((y - BASE_RAISE) / h);
        for (let k = 0; k < 8; k++) { const a = Math.PI * (k / 7) * 1.0 - Math.PI / 2 + 0.0; const px = x + Math.cos(a + Math.PI / 2) * 0, nx = Math.sin(a), nz = Math.cos(a); mbeam(V, F, [x + nx * rr, y, DEPTH / 2 - 0.8 + nz * rr], [x + nx * (rr + 0.55), y, DEPTH / 2 - 0.8 + nz * (rr + 0.55)], 0.13, 0.13, [0, 1, 0]); }
      }
    }
    for (let x = -WIDTH / 2 + 1; x < WIDTH / 2; x += BUTTRESS_EVERY) { const h = WALL_H - 1.3 + rnd(-0.3, 0.3); mbox(L, LF, [x, BASE_RAISE + h / 2, -DEPTH / 2 - 0.3], [0.9, h, 0.9]); mbox(L, LF, [x, BASE_RAISE + h + 0.25, -DEPTH / 2 - 0.3], [0.7, 0.5, 0.7]); }
    for (let r = 0; r < 3; r++) for (let x = -WIDTH / 2 + 1.5; x < WIDTH / 2; x += TORON_EVERY * 2.2) mbeam(V, F, [x, BASE_RAISE + 3 + r * 2.1, DEPTH / 2 - 2.05], [x, BASE_RAISE + 3 + r * 2.1, DEPTH / 2 - 1.2], 0.12, 0.12, [0, 1, 0]);
    mesh("Toron beams", "wood", V, F);
    mesh("Buttresses", "mud", L, LF);
    [-1, 1].forEach((s, i) => box("Door " + (i + 1), "wood", [s * 2.2, BASE_RAISE + 1.5, DEPTH / 2 + 0.01], [1.5, 3, 0.1]));
    for (let i = 0; i < 5; i++) box("Slit window " + (i + 1), "dark", [-WIDTH / 2 + 3 + i * 5, BASE_RAISE + 6, DEPTH / 2 - 1.5], [0.35, 1.3, 0.6]);
    finish({ mud: { color: "#b58b63", roughness: 1 }, plaster: { color: "#c7a07a", roughness: 1 }, wood: { color: "#6e4b30", roughness: 0.9 }, egg: { color: "#efe6d2", roughness: 0.5 }, dark: { color: "#2a1f18", roughness: 1 } }, "Sahelian mosque");
    console.log("Sahelian mud mosque (stylised): " + TOWERS + " towers, " + WIDTH + " x " + DEPTH + " m, toron beams on every tower.");
  }

  function stoneEnclosure() {
    /* Dry-stone enclosure in the manner of the Zimbabwean stone walls: a curved wall of laid courses that thins as it rises,
       a gap for a passage, a solid conical tower and a short parallel inner wall. Every block is modelled, in one mesh.
       Seeded block sizes and offsets. A stylised study. */
    const RADIUS = 14, SWEEP_DEG = 300, COURSES = 24, COURSE_H = 0.32, THICK_BASE = 3.4, THICK_TOP = 1.5, BLOCK_L = 0.8, SEED = 4, TOWER_R = 2.4, TOWER_H = 5.5, INNER = true;
    reseed(SEED);
    const V = [], F = [], start = (360 - SWEEP_DEG) / 2 * Math.PI / 180, sweep = SWEEP_DEG * Math.PI / 180;
    function wall(R, thick0, thick1, courses, a0, a1, off) {
      for (let c = 0; c < courses; c++) {
        const t = c / (courses - 1), th = thick0 + (thick1 - thick0) * t, y = c * COURSE_H + COURSE_H / 2, rr = R - th / 2 * 0.0 + (R * 0) - (c * 0.01);
        const arc = (a1 - a0) * R, n = Math.max(1, Math.round(arc / BLOCK_L));
        for (let b = 0; b < n; b++) {
          const f0 = (b + (c % 2) * 0.5 + rnd(-0.08, 0.08)) / n, f1 = (b + 1 + (c % 2) * 0.5 + rnd(-0.08, 0.08)) / n; const ma = a0 + (a1 - a0) * Math.max(0, Math.min(1, (f0 + f1) / 2)), w = Math.max(0.2, (f1 - f0) * arc - 0.06);
          if (f1 > 1 + 0.05 && c % 2) continue;
          mbox(V, F, [Math.sin(ma) * rr, y, Math.cos(ma) * rr], [w, COURSE_H - 0.03, th * rnd(0.93, 1)], ma + Math.PI / 2);
        }
      }
    }
    wall(RADIUS, THICK_BASE, THICK_TOP, COURSES, start, start + sweep);
    if (INNER) wall(RADIUS * 0.6, THICK_BASE * 0.7, THICK_TOP * 0.8, Math.round(COURSES * 0.55), Math.PI * 0.2, Math.PI * 0.9);
    mesh("Stone wall", "stone", V, F);
    cyl("Conical tower", "stone", [RADIUS * 0.45, 0, -RADIUS * 0.2], [RADIUS * 0.45, TOWER_H, -RADIUS * 0.2], TOWER_R, TOWER_R * 0.62);
    cyl("Tower cap", "stone", [RADIUS * 0.45, TOWER_H, -RADIUS * 0.2], [RADIUS * 0.45, TOWER_H + 0.7, -RADIUS * 0.2], TOWER_R * 0.55, TOWER_R * 0.3);
    box("Ground", "earth", [0, -0.05, 0], [RADIUS * 3, 0.1, RADIUS * 3]);
    finish({ stone: { color: "#8c8579", roughness: 1 }, earth: { color: "#9a845e", roughness: 1 } }, "Stone enclosure");
    console.log("Stone enclosure: radius " + RADIUS + " m, " + COURSES + " courses tapering from " + THICK_BASE + " to " + THICK_TOP + " m thick.");
  }

  function courtyardHouse() {
    /* Courtyard compound house with an open central court (the impluvium), roofs sloping inward to catch rain, a deep
       veranda on posts all round, a shallow pool in the court and an entrance room. Mud-and-plaster walls with a
       red-brown tin or tile roof. The entrance faces +Z. */
    const COURT_W = 8, COURT_D = 6, RANGE = 4.2, WALL_H = 3.2, VERANDA = 1.8, POST = 0.2, POSTS_EVERY = 2.2, ROOF_T = 0.12, SLOPE = 0.2, POOL = true;
    const OW = COURT_W + 2 * RANGE, OD = COURT_D + 2 * RANGE, V = [], F = [], R = [], RF = [];
    box("Plinth", "plaster", [0, 0.1, 0], [OW + 2 * VERANDA + 0.6, 0.2, OD + 2 * VERANDA + 0.6]);
    box("Court floor", "paving", [0, 0.22, 0], [COURT_W, 0.04, COURT_D]);
    if (POOL) box("Pool", "water", [0, 0.2, 0], [COURT_W * 0.45, 0.05, COURT_D * 0.45]);
    const rooms = [[0, -(COURT_D / 2 + RANGE / 2), OW, RANGE], [0, COURT_D / 2 + RANGE / 2, OW, RANGE], [-(COURT_W / 2 + RANGE / 2), 0, RANGE, COURT_D], [COURT_W / 2 + RANGE / 2, 0, RANGE, COURT_D]];
    const ang = Math.atan(SLOPE), y0 = 0.2 + WALL_H + 0.3, wAcross = (RANGE + VERANDA) / Math.cos(ang);
    rooms.forEach((r, i) => {
      box("Range " + (i + 1), "wall", [r[0], 0.2 + WALL_H / 2, r[1]], [r[2], WALL_H, r[3]]);
      if (i < 2) { const s = i === 0 ? -1 : 1; box("Roof " + (i + 1), "roof", [0, y0, r[1] + s * VERANDA / 2], [OW + 2 * VERANDA, ROOF_T, wAcross], [-s * ang, 0, 0]); }
      else { const s = i === 2 ? -1 : 1; box("Roof " + (i + 1), "roof", [r[0] + s * VERANDA / 2, y0, 0], [wAcross, ROOF_T, COURT_D], [0, 0, s * ang]); }
    });
    for (let x = -OW / 2 - VERANDA + 0.2; x <= OW / 2 + VERANDA; x += POSTS_EVERY) [-1, 1].forEach(s => mbeam(V, F, [x, 0.2, s * (OD / 2 + VERANDA - 0.2)], [x, 0.2 + WALL_H, s * (OD / 2 + VERANDA - 0.2)], POST, POST, [1, 0, 0]));
    for (let z = -OD / 2 - VERANDA + 2; z < OD / 2 + VERANDA - 1; z += POSTS_EVERY) [-1, 1].forEach(s => mbeam(V, F, [s * (OW / 2 + VERANDA - 0.2), 0.2, z], [s * (OW / 2 + VERANDA - 0.2), 0.2 + WALL_H, z], POST, POST, [1, 0, 0]));
    mbeam(V, F, [-OW / 2 - VERANDA, 0.2 + WALL_H + 0.1, OD / 2 + VERANDA - 0.2], [OW / 2 + VERANDA, 0.2 + WALL_H + 0.1, OD / 2 + VERANDA - 0.2], 0.16, 0.2, [0, 1, 0]);
    mbeam(V, F, [-OW / 2 - VERANDA, 0.2 + WALL_H + 0.1, -OD / 2 - VERANDA + 0.2], [OW / 2 + VERANDA, 0.2 + WALL_H + 0.1, -OD / 2 - VERANDA + 0.2], 0.16, 0.2, [0, 1, 0]);
    mesh("Veranda posts", "wood", V, F);
    box("Front door", "wood", [0, 0.2 + 1.2, OD / 2 + 0.02], [1.6, 2.4, 0.1]);
    for (let i = 0; i < 5; i++) { box("Window " + (i + 1), "dark", [-OW / 2 + 3 + i * (OW - 6) / 4, 0.2 + 1.8, OD / 2 + 0.02], [0.9, 1.1, 0.08]); box("Back window " + (i + 1), "dark", [-OW / 2 + 3 + i * (OW - 6) / 4, 0.2 + 1.8, -OD / 2 - 0.02], [0.9, 1.1, 0.08]); }
    finish({ plaster: { color: "#d8c7a8", roughness: 1 }, paving: { color: "#a89b86", roughness: 0.9 }, water: { color: "#4a8aa0", roughness: 0.05, metalness: 0.1 }, wall: { color: "#d9b88b", roughness: 1 }, roof: { color: "#8a4a32", roughness: 0.6, metalness: 0.2 }, wood: { color: "#6a452d", roughness: 0.9 }, dark: { color: "#2a2018", roughness: 1 } }, "Courtyard house");
    console.log("Courtyard house: " + OW + " x " + OD + " m outside, court " + COURT_W + " x " + COURT_D + " m, veranda " + VERANDA + " m.");
  }

  function marketStalls() {
    /* Open-air market: rows of stalls with timber frames, cloth canopies or umbrellas, counters, crates and heaps of produce.
       Seeded, so the same SEED gives the same market. ROWS and PER_ROW set the size. Walkway runs along X. */
    const SEED = 17, ROWS = 2, PER_ROW = 6, STALL_W = 2.6, STALL_D = 2.2, AISLE = 3.2, HEIGHT = 2.4, UMBRELLA_SHARE = 0.35;
    reseed(SEED);
    const V = [], F = [], K = [], KF = [], cloth = ["#c0392b", "#2e86c1", "#d4ac0d", "#1e8449", "#8e44ad", "#e67e22"], mats = {};
    box("Ground", "dirt", [0, -0.03, 0], [PER_ROW * (STALL_W + 0.6) + 6, 0.06, ROWS * (STALL_D + AISLE) + 4]);
    for (let r = 0; r < ROWS; r++) for (let i = 0; i < PER_ROW; i++) {
      const x = (i - (PER_ROW - 1) / 2) * (STALL_W + 0.6), z = (r - (ROWS - 1) / 2) * (STALL_D + AISLE), tag = "cloth" + ((r + i + Math.floor(rand() * 3)) % cloth.length);
      mats[tag] = { color: cloth[parseInt(tag.slice(5))], roughness: 0.95 };
      const umb = rand() < UMBRELLA_SHARE;
      if (umb) { cyl("Umbrella pole " + (r + 1) + "." + (i + 1), "wood", [x, 0, z], [x, HEIGHT + 0.3, z], 0.035, 0.03); cyl("Umbrella " + (r + 1) + "." + (i + 1), tag, [x, HEIGHT, z], [x, HEIGHT + 0.5, z], STALL_W * 0.7, 0.05); }
      else {
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b], k) => mbeam(V, F, [x + a * STALL_W / 2, 0, z + b * STALL_D / 2], [x + a * STALL_W / 2, HEIGHT + (b > 0 ? -0.25 : 0), z + b * STALL_D / 2], 0.07, 0.07, [1, 0, 0]));
        box("Canopy " + (r + 1) + "." + (i + 1), tag, [x, HEIGHT - 0.1, z], [STALL_W + 0.5, 0.04, STALL_D + 0.5], [0.12, 0, 0]);
      }
      mbox(K, KF, [x, 0.4, z + STALL_D / 2 - 0.4], [STALL_W - 0.3, 0.8, 0.7]);
      mbox(K, KF, [x, 0.84, z + STALL_D / 2 - 0.4], [STALL_W - 0.2, 0.06, 0.8]);
      const goods = ["#d35400", "#27ae60", "#c0392b", "#f1c40f", "#8e5a2b"][Math.floor(rand() * 5)], gname = "goods" + goods.slice(1);
      mats[gname] = { color: goods, roughness: 0.9 };
      for (let k = 0; k < 4; k++) blob("Produce " + (r + 1) + "." + (i + 1) + "." + (k + 1), gname, [x + (k - 1.5) * 0.5, 1.02, z + STALL_D / 2 - 0.4 + rnd(-0.1, 0.1)], [0.24, 0.16, 0.24]);
      for (let k = 0; k < 2 + Math.floor(rand() * 3); k++) mbox(V, F, [x + rnd(-STALL_W / 2, STALL_W / 2), 0.15 + 0.3 * (k % 2), z - STALL_D / 2 + 0.3], [0.5, 0.3, 0.4], rnd(-0.3, 0.3));
    }
    mesh("Stall frames and crates", "wood", V, F);
    mesh("Counters", "wood", K, KF);
    mats.dirt = { color: "#9d8860", roughness: 1 }; mats.wood = { color: "#7a5636", roughness: 0.9 };
    finish(mats, "Market");
    console.log("Market: " + (ROWS * PER_ROW) + " stalls, seed " + SEED + ".");
  }

  function clayPots() {
    /* Clay and gourd props turned on a lathe: three water pots, a wide bowl, a calabash with a cut mouth, a mortar and pestle.
       Each is one mesh with real wall thickness. Heights are in metres. SEG is the number of sides (24 is smooth). */
    const SEG = 24, CLAY = "#a8613a", DARK = "#4b2d1e", GOURD = "#c9a45a", WOOD = "#8a6039";
    const A = [], AF = [], B = [], BF = [], C = [], CF = [], D = [], DF = [], E = [], EF = [];
    /* water pot: narrow foot, wide belly, short neck, flared lip; wall thickness 0.012 */
    lathe(A, AF, [[0, 0], [0.11, 0], [0.2, 0.08], [0.29, 0.22], [0.31, 0.34], [0.27, 0.46], [0.18, 0.55], [0.15, 0.62], [0.17, 0.66], [0.19, 0.67], [0.178, 0.67], [0.16, 0.66], [0.138, 0.62], [0.168, 0.55], [0.258, 0.46], [0.298, 0.34], [0.278, 0.22], [0.188, 0.08], [0.098, 0.012], [0, 0.012]], SEG, [-0.7, 0, 0]);
    lathe(A, AF, [[0, 0], [0.08, 0], [0.14, 0.05], [0.21, 0.16], [0.22, 0.26], [0.2, 0.34], [0.12, 0.4], [0.1, 0.44], [0.115, 0.46], [0.103, 0.46], [0.088, 0.44], [0.108, 0.4], [0.188, 0.34], [0.208, 0.26], [0.198, 0.16], [0.128, 0.05], [0.068, 0.012], [0, 0.012]], SEG, [0, 0, 0.1]);
    lathe(A, AF, [[0, 0], [0.12, 0], [0.24, 0.1], [0.32, 0.26], [0.33, 0.4], [0.26, 0.55], [0.17, 0.66], [0.15, 0.78], [0.19, 0.84], [0.17, 0.84], [0.135, 0.78], [0.155, 0.66], [0.248, 0.55], [0.318, 0.4], [0.308, 0.26], [0.228, 0.1], [0.108, 0.012], [0, 0.012]], SEG, [0.75, 0, -0.1]);
    mesh("Water pots", "clay", A, AF);
    lathe(B, BF, [[0, 0], [0.12, 0], [0.22, 0.04], [0.34, 0.14], [0.36, 0.2], [0.346, 0.2], [0.328, 0.14], [0.208, 0.05], [0.108, 0.012], [0, 0.012]], SEG, [0, 0, 0.9]);
    mesh("Wide bowl", "clay", B, BF);
    lathe(C, CF, [[0, 0.02], [0.1, 0.0], [0.22, 0.1], [0.27, 0.24], [0.22, 0.38], [0.1, 0.45], [0.075, 0.5], [0.075, 0.54], [0.06, 0.54], [0.06, 0.5], [0.085, 0.45], [0.21, 0.38], [0.258, 0.24], [0.208, 0.1], [0.09, 0.012], [0, 0.03]], SEG, [-0.7, 0, 0.95]);
    mesh("Calabash", "gourd", C, CF);
    lathe(D, DF, [[0, 0], [0.16, 0], [0.2, 0.04], [0.15, 0.3], [0.17, 0.5], [0.17, 0.5], [0.12, 0.5], [0.1, 0.45], [0.1, 0.1], [0, 0.08]], 16, [0.7, 0, 0.9]);
    lathe(E, EF, [[0, 0], [0.04, 0], [0.04, 0.8], [0.06, 0.82], [0.06, 0.9], [0.04, 0.92], [0.04, 0.9], [0, 0.9]], 12, [0.7, 0.18, 0.9]);
    mesh("Mortar", "wood", D, DF);
    mesh("Pestle", "wood", E, EF);
    finish({ clay: { color: CLAY, roughness: 0.85 }, gourd: { color: GOURD, roughness: 0.6 }, wood: { color: WOOD, roughness: 0.8 } }, "Clay props");
    console.log("Props: 3 water pots, wide bowl, calabash, mortar and pestle on a lathe, " + SEG + " sides.");
  }

  function talkingDrum() {
    /* An hourglass pressure drum in the dùndún family: waisted wooden body, two skins, hoops, a weave of tension cords
       running between them and a curved beater. A simplified study, to be dressed and sculpted further. Upright. */
    const HEIGHT = 0.62, HEAD_R = 0.14, WAIST_R = 0.05, CORDS = 20, SEG = 28, BODY = "#7c4a2b", SKIN = "#e6d3ae", CORD = "#b78a54";
    const A = [], AF = [], Bk = [], BkF = [], C = [], CF = [];
    const pts = [], N = 14;
    for (let i = 0; i <= N; i++) { const t = i / N, u = Math.abs(t * 2 - 1), r = WAIST_R + (HEAD_R - WAIST_R) * Math.pow(u, 1.9); pts.push([r, HEIGHT * t]); }
    const outer = pts.map(p => [p[0] + 0.006, p[1]]), inner = pts.map(p => [Math.max(0.01, p[0] - 0.006), p[1]]).reverse();
    lathe(A, AF, [[0, 0], ...outer, ...inner.slice(0), [0, HEIGHT - 0.003]].map((p, i, a) => p), SEG);
    mesh("Body shell", "wood", A, AF);
    [0, HEIGHT].forEach((y, i) => { lathe(Bk, BkF, [[0, y - (i ? -0.006 : 0.006)], [HEAD_R + 0.01, y - (i ? -0.006 : 0.006)], [HEAD_R + 0.01, y + (i ? 0.006 : -0.006)], [0, y + (i ? 0.006 : -0.006)]].map(p => p), SEG); });
    mesh("Skins", "skin", Bk, BkF);
    const hoop = [[HEAD_R + 0.012, -0.012], [HEAD_R + 0.03, -0.012], [HEAD_R + 0.03, 0.02], [HEAD_R + 0.012, 0.02]];
    [0, HEIGHT - 0.02].forEach(dy => { const P = [[HEAD_R + 0.012, dy], [HEAD_R + 0.034, dy], [HEAD_R + 0.034, dy + 0.026], [HEAD_R + 0.012, dy + 0.026]]; lathe(C, CF, P, SEG); });
    mesh("Hoops", "wood", C, CF);
    const Q = [], QF = [];
    for (let k = 0; k < CORDS; k++) {
      const a0 = 2 * Math.PI * k / CORDS, a1 = a0 + 2 * Math.PI / CORDS * 0.5, R0 = HEAD_R + 0.03;
      const p0 = [Math.cos(a0) * R0, 0.01, Math.sin(a0) * R0], p1 = [Math.cos(a1) * (WAIST_R + 0.016), HEIGHT * 0.5, Math.sin(a1) * (WAIST_R + 0.016)], p2 = [Math.cos(a0 + 2 * Math.PI / CORDS) * R0, HEIGHT - 0.01, Math.sin(a0 + 2 * Math.PI / CORDS) * R0];
      mbeam(Q, QF, p0, p1, 0.005, 0.005, [0, 1, 0]); mbeam(Q, QF, p1, p2, 0.005, 0.005, [0, 1, 0]);
    }
    mesh("Tension cords", "cord", Q, QF);
    const S = [], SF = [];
    for (let i = 0; i < 10; i++) { const t = i / 9, a = t * 1.1; mbeam(S, SF, [0.28 + Math.sin(a) * 0.16, 0.05 + (1 - Math.cos(a)) * 0.14, 0], [0.28 + Math.sin(a + 0.13) * 0.16, 0.05 + (1 - Math.cos(a + 0.13)) * 0.14, 0], 0.012, 0.012, [0, 0, 1]); }
    blob("Beater knob", "wood", [0.45, 0.19, 0], [0.025, 0.025, 0.025]);
    mesh("Beater", "wood", S, SF);
    finish({ wood: { color: BODY, roughness: 0.6 }, skin: { color: SKIN, roughness: 0.7 }, cord: { color: CORD, roughness: 0.8 } }, "Talking drum");
    console.log("Talking drum: " + HEIGHT + " m tall, " + CORDS + " tension cords.");
  }

  /* Stylized low-poly character kit, pasted into the "Stylized" presets.
     toon(LOOK, x) builds a whole figure from plain settings: body type, head
     count, hair, beard, glasses, top, bottom, shoes, pose and extras. Every
     part is its own named, faceted object, grouped and coloured by material,
     so a part can be reshaped, sculpted or swapped on its own. */
  function toonKit() {
    function toon(L, X) {
      X = X || 0;
      const H = L.height, h = H / L.heads, F = L.body === "female", S = L.body === "stocky";
      const C = Object.assign({ skin: "#8a5a3c", hair: "#1b1512", eye: "#f4f1ea", iris: "#22160f", top: "#2f4a8a",
        bottom: "#8c8c8c", wrap: "#2f4a8a", trim: "#c0322e", shoes: "#1c1c1c", sole: "#f2f0ea", metal: "#d4a83a",
        beads: "#e2683a", bag: "#1c1c1c", frames: "#4a4a4f", lips: "#6b3a2e" }, L.colours || {});
      const has = k => (L.extras || []).indexOf(k) >= 0;
      lowpoly(L.sides || 8, 1);
      /* x and z in heads from the figure's centre, y in metres above the floor */
      const V = (x, y, z) => [X + x * h, y, z * h];
      const Rg = r => r.map(q => [q[0], q[1] * h, q[2] * h, (q[3] || 0) * h, (q[4] || 0) * h]);
      const fm = (n, g, a, b, rings, hint, opts, s) => form(n, g, a, b, Rg(rings), hint || [0, 0, 1], opts, s);
      const bl = (n, g, c, r, rot) => blob(n, g, c, [r[0] * h, r[1] * h, r[2] * h], rot);
      const bx = (n, g, c, r, rot) => box(n, g, c, [r[0] * h, r[1] * h, r[2] * h], rot);
      const off = (p, x, y, z) => [p[0] + x * h, p[1] + y * h, p[2] + z * h];

      /* Landmarks: metres above the floor */
      const chin = H - h, hy = t => chin + t * h;            // 0 at the chin, 1 at the crown
      const neckY = chin - (S ? 0.13 : F ? 0.4 : 0.32) * h;  // base of the neck
      const crotch = H * (S ? 0.4 : 0.47), knee = crotch * 0.53;
      const heels = L.shoes === "heels", ankle = H * (heels ? 0.075 : 0.05);
      const waist = crotch + (neckY - crotch) * (F ? 0.42 : 0.36);
      const chest = crotch + (neckY - crotch) * 0.74;
      /* Widths in heads */
      const shX = S ? 0.84 : F ? 0.58 : 0.7;                 // shoulder joint
      const sw = shX + 0.14;                                 // half width across the shoulders
      const ww = S ? 0.98 : F ? 0.44 : 0.58;                 // waist
      const hw = S ? 0.92 : F ? 0.62 : 0.58;                 // hips
      const dz = S ? 0.62 : F ? 0.42 : 0.42;                 // body half depth
      const legX = S ? 0.38 : 0.26, k = S ? 1.35 : F ? 0.85 : 1;
      const fl = S ? 0.8 : F ? 0.72 : 0.9;                   // foot length

      /* Head: round toon skull, full cheeks, soft jaw */
      const hw0 = S ? 1 : F ? 0.86 : 0.9;
      fm("Head", "skin", V(0, hy(0.09), 0.02), V(0, hy(0.8), -0.03),
        [[0, 0.27 * hw0, 0.26, 0, 0.1], [0.22, 0.39 * hw0, 0.42, 0, 0.04], [0.5, 0.44 * hw0, 0.48, 0, 0], [0.8, 0.45 * hw0, 0.49, 0, -0.02], [1, 0.4 * hw0, 0.44, 0, -0.03]],
        [0, 0, 1], { caps: [0.4, 0.55] });
      const ex = 0.165 * hw0, ey = hy(F ? 0.47 : 0.48);
      sides((s, n) => {
        bl("Eye " + n, "eye", V(s * ex, ey, 0.41), [0.085, F ? 0.1 : 0.092, 0.06]);
        bl("Iris " + n, "iris", V(s * ex, ey - 0.005 * h, 0.465), [0.045, 0.052, 0.02]);
        bl("Brow " + n, "hair", V(s * ex, hy(0.63), 0.44), [F ? 0.09 : 0.11, F ? 0.018 : 0.028, 0.035], [0, 0, -s * (F ? 0.22 : 0.12)]);
        bl("Ear " + n, "skin", V(s * 0.43 * hw0, hy(0.44), -0.04), [0.05, 0.1, 0.07], [0, -s * 0.2, 0]);
      });
      bl("Nose", "skin", V(0, hy(0.34), 0.49), F ? [0.055, 0.06, 0.05] : [0.075, 0.08, 0.07]);
      if (F) bl("Lips", "lips", V(0, hy(0.2), 0.42), [0.09, 0.03, 0.04]);

      /* Neck */
      const nr = S ? 0.24 : F ? 0.145 : 0.16;
      fm("Neck", "skin", V(0, neckY - 0.12 * h, -0.02), V(0, hy(0.2), -0.06), [[0, nr * 1.15, nr * 1.1], [1, nr, nr * 0.95]], [0, 0, 1], { caps: [0, 0] });

      /* Arms: shoulder J, elbow E, wrist W, hand end Q */
      const front = L.pose === "front", robe = L.top === "agbada";
      const arm = s => {
        const J = V(s * shX, neckY - (S ? 0.3 : 0.24) * h, -0.03);
        if (front) {
          const E = V(s * (shX + 0.02), waist + 0.04 * h, 0.05);
          const W = V(s * 0.27, waist - 0.24 * h, 0.52);
          return { J, E, W, Q: V(s * 0.07, waist - 0.3 * h, 0.6), hint: [0, 0, 1], thumb: [0, 0.07, 0] };
        }
        const a = (S ? 16 : robe ? 13 : 8) * Math.PI / 180;
        const Ey = waist + (S ? 0.12 : 0) * h, Wy = crotch + (S ? 0.34 : 0.06) * h;
        const Ex = shX + (J[1] - Ey) / h * Math.tan(a), Wx = Ex + (Ey - Wy) / h * Math.tan(a * 0.5);
        const E = V(s * Ex, Ey, -0.06), W = V(s * Wx, Wy, 0.06);
        return { J, E, W, Q: V(s * (Wx + 0.02), Wy - (S ? 0.47 : 0.6) * h, 0.1), hint: [s, 0, 0], thumb: [0, 0, 0.08] };
      };
      const A = { 1: arm(1), "-1": arm(-1) };
      sides((s, n) => {
        const { J, E, W, Q, hint, thumb } = A[s];
        if (!robe) fm("Upper arm " + n, "skin", J, E, [[0, 0.15 * k, 0.15 * k], [0.45, 0.14 * k, 0.14 * k], [1, 0.1 * k, 0.1 * k]], [0, 0, 1], { caps: [0.6, 0.6] });
        fm("Forearm " + n, "skin", robe ? lerp(E, W, 0.25) : E, W, [[0, 0.1 * k, 0.1 * k], [0.3, 0.115 * k, 0.11 * k], [1, 0.075 * k, 0.07 * k]], [0, 0, 1], { caps: [0.5, 0.4] });
        const hk = S ? 1.15 : 1;
        fm("Hand " + n, "skin", W, Q, [[0, 0.075 * hk, 0.05 * hk], [0.35, 0.11 * hk, 0.055 * hk], [0.8, 0.1 * hk, 0.05 * hk], [1, 0.06 * hk, 0.035 * hk]], hint, { caps: [0.3, 0.8] });
        fm("Thumb " + n, "skin", off(lerp(W, Q, 0.12), thumb[0], thumb[1], thumb[2]), off(lerp(W, Q, 0.5), thumb[0] * 1.3, thumb[1] * 1.3, thumb[2] * 1.3),
          [[0, 0.04 * hk, 0.035 * hk], [1, 0.03 * hk, 0.028 * hk]], [0, 0, 1], { caps: [0.5, 0.8] });
        if (s === 1 && has("watch")) cyl("Watch", "metal", lerp(E, W, 0.84), lerp(E, W, 0.96), (0.075 * k + 0.025) * h);
      });

      /* Tops */
      const sleeve = (n, a, b, r0, r1, g) => fm(n, g || "top", a, b, [[0, r0, r0 * 0.95], [1, r1, r1 * 0.92]], [0, 0, 1], { caps: [0.5, 0] });
      if (L.top === "tee") {
        fm("Tee", "top", V(0, crotch + 0.12 * h, 0.03), V(0, neckY + 0.03 * h, 0),
          [[0, hw + 0.02, dz * 0.9, 0, S ? 0.06 : 0.02], [0.3, Math.max(ww, hw) + 0.04, dz * 0.98, 0, S ? 0.08 : 0.03], [0.62, sw + 0.02, dz * 0.9, 0, 0.03], [0.88, sw - 0.02, dz * 0.72], [1, 0.4 * sw, 0.3 * dz / 0.62, 0, -0.02]],
          [0, 0, 1], { power: 3, caps: [0.12, 0.2] });
        sides((s, n) => { const { J, E } = A[s]; sleeve("Sleeve " + n, off(lerp(J, E, 0.02), -s * 0.04, 0, 0), off(lerp(J, E, 0.58), s * 0.05, 0, 0), 0.22 * k / 1.35 + 0.1, 0.2 * k / 1.35 + 0.1); });
      } else if (L.top === "buba") {
        fm("Buba", "top", V(0, crotch + 0.05 * h, 0), V(0, neckY + 0.03 * h, 0),
          [[0, hw + 0.1, dz + 0.08], [0.4, hw + 0.1, dz + 0.08], [0.72, sw + 0.02, dz + 0.04, 0, 0.03], [0.9, sw, dz * 0.9], [1, 0.3, 0.24]],
          [0, 0, 1], { power: 2.2, caps: [0.1, 0.25] });
        sides((s, n) => { const { J, E } = A[s]; sleeve("Sleeve " + n, lerp(J, E, 0.02), lerp(J, E, 1.08), 0.2, 0.4); });
      } else if (L.top === "dress") {
        fm("Bodice", "top", V(0, waist - 0.06 * h, 0), V(0, neckY - 0.02 * h, 0),
          [[0, ww, dz * 0.72], [0.35, ww + 0.07, dz * 0.92, 0, 0.04], [0.62, sw - 0.06, dz, 0, 0.06], [0.86, sw - 0.02, dz * 0.82], [1, 0.3, 0.22]],
          [0, 0, 1], { power: 2.2, caps: [0, 0.3] });
        sides((s, n) => bl("Puff sleeve " + n, "top", V(s * (shX + 0.02), neckY - 0.2 * h, -0.02), [0.24, 0.21, 0.24]));
        fm("Belt", "trim", V(0, waist - 0.05 * h, 0), V(0, waist + 0.05 * h, 0), [[0, ww + 0.02, dz * 0.74], [1, ww + 0.02, dz * 0.74]], [0, 0, 1], { caps: [0, 0] });
      } else if (robe) {
        const r = sw / 0.84;
        /* The robe falls from the shoulders to mid-shin; each sleeve is a wide
           wing from the shoulder past the wrist, so the hands show below it. */
        fm("Agbada", "top", V(0, H * 0.21, -0.02), V(0, neckY + 0.04 * h, 0),
          [[0, 1.14 * r, 0.64], [0.35, 0.96 * r, 0.58], [0.62, 0.88 * r, 0.52], [0.88, 0.9 * r, 0.47], [1, 0.42, 0.32]],
          [0, 0, 1], { power: 2.4, caps: [0, 0.2] });
        sides((s, n) => { const { J, W } = A[s];
          fm("Agbada sleeve " + n, "top", off(J, -s * 0.14, 0.14, 0), off(W, s * 0.36, -0.06, 0.04),
            [[0, 0.3, 0.28], [0.45, 0.56, 0.24], [0.85, 0.74, 0.2], [1, 0.72, 0.18]], [0, 0, 1], { power: 2.6, caps: [0.4, 0] }); });
        fm("Embroidery", "trim", V(0, chest - 0.75 * h, 0.66), V(0, neckY - 0.02 * h, 0.4), [[0, 0.05, 0.03], [0.45, 0.24, 0.035], [0.85, 0.3, 0.035], [1, 0.22, 0.03]], [0, 0, 1], { caps: [0.4, 0.2] });
      }

      /* Bottoms and legs */
      const shin = (s, n) => fm("Shin " + n, "skin", V(s * legX * 0.97, knee + 0.05 * h, 0.03), V(s * legX * 0.92, ankle + 0.03 * h, -0.03),
        [[0, 0.15 * k, 0.16 * k], [0.3, 0.16 * k, 0.17 * k, 0, -0.02], [1, 0.085 * k, 0.095 * k]], [0, 0, 1], { caps: [0.5, 0.4] });
      if (L.bottom === "shorts") {
        fm("Shorts", "bottom", V(0, crotch - 0.05 * h, 0), V(0, crotch + 0.45 * h, 0.02), [[0, hw - 0.12, dz * 0.82], [0.5, hw - 0.04, dz * 0.9, 0, 0.02], [1, hw - 0.06, dz * 0.9, 0, 0.04]], [0, 0, 1], { power: 2.4, caps: [0.4, 0] });
        sides((s, n) => { fm("Shorts leg " + n, "bottom", V(s * legX, crotch + 0.05 * h, 0), V(s * (legX + 0.03), knee + 0.14 * h, 0.02), [[0, 0.3 * k, 0.3 * k], [1, 0.27 * k, 0.27 * k]], [0, 0, 1], { caps: [0.5, 0] }); shin(s, n); });
      } else if (L.bottom === "trousers") {
        sides((s, n) => fm("Trouser leg " + n, "bottom", V(s * legX, crotch + 0.12 * h, 0), V(s * legX * 0.95, ankle + 0.07 * h, -0.01), [[0, 0.26, 0.26], [0.45, 0.2, 0.2], [1, 0.165, 0.165]], [0, 0, 1], { caps: [0.5, 0] }));
      } else if (L.bottom === "iro") {
        fm("Iro", "bottom", V(0, ankle + 0.04 * h, 0), V(0, waist + 0.06 * h, 0), [[0, 0.56, 0.46], [0.35, 0.6, 0.47], [0.7, hw + 0.03, 0.48, 0, -0.03], [0.88, hw + 0.04, 0.47, 0, -0.04], [1, ww + 0.06, dz * 0.86]], [0, 0, 1], { power: 2.2, caps: [0, 0.3] });
        sides(shin);
      } else if (L.bottom === "dress") {
        fm("Skirt", "top", V(0, H * 0.13, 0), V(0, waist, 0), [[0, 0.36, 0.3], [0.25, 0.31, 0.27], [0.55, hw - 0.14, 0.4, 0, -0.04], [0.8, hw - 0.02, 0.47, 0, -0.06], [1, ww - 0.02, dz * 0.72]], [0, 0, 1], { power: 2, caps: [0, 0] });
        sides(shin);
      }

      /* Shoes: the foot runs heel to toe along +z, turned out a little */
      sides((s, n) => {
        const x = s * legX * 0.92, z0 = -0.25 * fl, z1 = 0.75 * fl;
        if (L.shoes === "sneakers") {
          fm("Sole " + n, "sole", V(x, 0.05 * h, z0 + 0.05), V(x, 0.05 * h, z1 - 0.03), [[0, 0.16, 0.05], [0.3, 0.185, 0.05], [0.7, 0.19, 0.05], [1, 0.15, 0.045]], [0, 1, 0], { power: 3, caps: [0.3, 0.3] });
          fm("Sneaker " + n, "shoes", V(x, 0.3 * h, z0 + 0.05), V(x, 0.16 * h, z1 - 0.07), [[0, 0.17, 0.16], [0.4, 0.19, 0.14, 0, -0.02], [0.75, 0.18, 0.09, 0, -0.06], [1, 0.13, 0.06, 0, -0.07]], [0, 1, 0], { caps: [0.6, 0.6] });
          fm("Collar " + n, "trim", V(x, 0.3 * h, z0 + 0.12), V(x, 0.56 * h, z0 + 0.14), [[0, 0.19, 0.2], [1, 0.17, 0.18]], [0, 0, 1], { caps: [0, 0] });
          bl("Toe cap " + n, "sole", V(x, 0.15 * h, z1 - 0.15), [0.15, 0.07, 0.12]);
          if (L.bottom === "shorts") fm("Sock " + n, "sole", V(x, 0.54 * h, z0 + 0.14), V(x, 0.8 * h, z0 + 0.16), [[0, 0.15 * k / 1.35, 0.16 * k / 1.35], [1, 0.14 * k / 1.35, 0.15 * k / 1.35]], [0, 0, 1], { caps: [0, 0] });
        } else if (L.shoes === "loafers") {
          fm("Shoe " + n, "shoes", V(x, 0.15 * h, z0), V(x, 0.1 * h, z1), [[0, 0.14, 0.13], [0.4, 0.16, 0.12, 0, -0.01], [0.8, 0.14, 0.07, 0, -0.04], [1, 0.09, 0.05, 0, -0.05]], [0, 1, 0], { caps: [0.6, 0.6] });
        } else {
          const hh = ankle - 0.06 * h;
          fm("Foot " + n, "skin", V(x, ankle + 0.04 * h, z0 + 0.1), V(x, 0.06 * h, z1), [[0, 0.1, 0.09], [0.45, 0.1, 0.06], [0.8, 0.11, 0.045], [1, 0.08, 0.035]], [0, 1, 0], { caps: [0.5, 0.6] });
          fm("Sole " + n, "shoes", V(x, hh, z0), V(x, 0.02 * h, z1 + 0.05), [[0, 0.1, 0.025], [0.5, 0.1, 0.02], [1, 0.11, 0.02]], [0, 1, 0], { caps: [0.3, 0.3] });
          cyl("Heel " + n, "shoes", V(x, 0, z0 + 0.02), V(x, hh, z0 + 0.02), 0.03 * h, 0.04 * h);
          bl("Strap " + n, "shoes", V(x, 0.1 * h, z1 - 0.2), [0.12, 0.04, 0.06]);
          fm("Ankle strap " + n, "shoes", V(x, ankle + 0.02 * h, z0 + 0.12), V(x, ankle + 0.08 * h, z0 + 0.12), [[0, 0.11, 0.11], [1, 0.11, 0.11]], [0, 0, 1], { caps: [0, 0] });
        }
      });

      /* Hair and head wear: the groom, blocked as masses */
      if (L.hair === "long") {
        bl("Hair cap", "hair", V(0, hy(0.66), -0.05), [0.44 * hw0 / 0.86, 0.42, 0.5]);
        fm("Hair back", "hair", V(0, hy(0.75), -0.22), V(0, hy(-2.3), -0.36), [[0, 0.4, 0.3], [0.25, 0.46, 0.24, 0, -0.03], [0.6, 0.44, 0.16, 0, -0.06], [1, 0.36, 0.08, 0, -0.06]], [0, 0, 1], { power: 2.4, caps: [0.5, 0.4] });
        sides((s, n) => fm("Lock " + n, "hair", V(s * 0.36, hy(0.5), 0.12), V(s * 0.44, hy(-1.4), 0.28), [[0, 0.12, 0.1], [0.4, 0.13, 0.07], [1, 0.08, 0.04]], [0, 0, 1], { caps: [0.5, 0.6] }, s));
        bl("Fringe", "hair", V(-0.1, hy(0.84), 0.3), [0.34, 0.13, 0.16], [0, 0, -0.35]);
      } else if (L.hair === "gele") {
        bl("Bun", "hair", V(0, hy(0.45), -0.5), [0.2, 0.24, 0.18]);
        /* Gele: one big wrapped mass tilted back, two wrap ridges that cross
           it on a slant, and the tucked end at the back. */
        fm("Gele", "wrap", V(0, hy(0.52), -0.04), V(0, hy(1.2), -0.3), [[0, 0.43, 0.49], [0.3, 0.53, 0.57, 0, -0.03], [0.65, 0.61, 0.63, 0, -0.08], [1, 0.5, 0.54, 0, -0.14]], [0, 0, 1], { power: 2.3, caps: [0, 0.6] });
        fm("Gele wrap 1", "wrap", V(0, hy(0.6), -0.05), V(0.07, hy(0.77), -0.13), [[0, 0.5, 0.56], [1, 0.56, 0.61]], [0, 0, 1], { caps: [0, 0] });
        fm("Gele wrap 2", "wrap", V(0.05, hy(0.88), -0.13), V(-0.07, hy(1.04), -0.24), [[0, 0.61, 0.64], [1, 0.58, 0.61]], [0, 0, 1], { caps: [0, 0] });
        bl("Gele knot", "wrap", V(0, hy(0.72), -0.62), [0.22, 0.2, 0.16]);
      } else if (L.hair === "fila") {
        fm("Fila", "wrap", V(0, hy(0.7), -0.05), V(0.12, hy(1.14), -0.12), [[0, 0.45, 0.5], [0.5, 0.47, 0.51], [1, 0.4, 0.44, 0.1, 0]], [0, 0, 1], { power: 2.2, caps: [0, 0.5] });
        fm("Fila band", "trim", V(0, hy(0.66), -0.05), V(0, hy(0.73), -0.05), [[0, 0.47, 0.52], [1, 0.475, 0.525]], [0, 0, 1], { caps: [0, 0] });
      }
      if (L.beard === "full") {
        bl("Beard", "hair", V(0, hy(0.12), 0.16), [0.4 * hw0, 0.3, 0.36]);
        bl("Mustache", "hair", V(0, hy(0.29), 0.45), [0.17, 0.05, 0.07]);
        sides((s, n) => fm("Sideburn " + n, "hair", V(s * 0.4 * hw0, hy(0.58), 0), V(s * 0.36 * hw0, hy(0.22), 0.1), [[0, 0.06, 0.08], [1, 0.08, 0.1]], [0, 0, 1], { caps: [0.5, 0.5] }));
      } else if (L.beard === "short") {
        bl("Beard", "hair", V(0, hy(0.1), 0.2), [0.32 * hw0, 0.18, 0.28]);
        bl("Mustache", "hair", V(0, hy(0.27), 0.44), [0.14, 0.035, 0.05]);
      }
      if (L.glasses) {
        const gy = ey + 0.01 * h, gz = 0.52;
        sides((s, n) => {
          bx("Frame top " + n, "frames", V(s * ex, gy + 0.09 * h, gz), [0.26, 0.024, 0.024]);
          bx("Frame bottom " + n, "frames", V(s * ex, gy - 0.08 * h, gz), [0.24, 0.022, 0.022]);
          bx("Frame outer " + n, "frames", V(s * (ex + 0.125), gy, gz - 0.01), [0.024, 0.18, 0.024]);
          bx("Frame inner " + n, "frames", V(s * (ex - 0.125), gy, gz), [0.022, 0.17, 0.022]);
          bx("Temple " + n, "frames", V(s * (ex + 0.27), gy + 0.05 * h, 0.2), [0.022, 0.022, 0.62], [0, -s * 0.18, 0]);
        });
        bx("Bridge", "frames", V(0, gy + 0.03 * h, gz + 0.01), [0.1, 0.022, 0.022]);
      }

      /* Extras */
      if (has("earrings")) sides((s, n) => bl("Earring " + n, "metal", V(s * 0.42 * hw0, hy(0.32), -0.02), [0.05, 0.05, 0.025]));
      if (has("drops")) sides((s, n) => { bl("Earring top " + n, "metal", V(s * 0.42 * hw0, hy(0.33), 0), [0.03, 0.03, 0.03]); bl("Earring drop " + n, "metal", V(s * 0.43 * hw0, hy(0.18), 0), [0.05, 0.085, 0.04]); });
      if (has("beads")) {
        const N = 16;
        [[nr + 0.08, 0.02, 0.1], [nr + 0.14, -0.06, 0.2]].forEach(([r, y0, drop], strand) => {
          for (let i = 0; i < N; i++) {
            const t = i / N * Math.PI * 2, c = Math.cos(t);
            bl("Bead " + (strand + 1) + "." + (i + 1), "beads", V(r * Math.sin(t), neckY + (y0 - drop * (1 + c) / 2) * h, r * c * 1.08), [0.045, 0.045, 0.045]);
          }
        });
      }
      if (has("clutch")) bx("Clutch", "bag", V(0, waist - 0.32 * h, 0.64), [0.62, 0.3, 0.1]);
      if (has("handbag")) {
        const Q = A[-1].Q, top = off(Q, 0, -0.02, 0), c = off(top, 0, -0.17, 0);
        bx("Handbag", "bag", c, [0.42, 0.32, 0.16]);
        cyl("Handle front", "bag", off(top, 0, -0.03, 0.06), off(Q, 0, 0.02, 0.06), 0.012 * h);
        cyl("Handle back", "bag", off(top, 0, -0.03, -0.06), off(Q, 0, 0.02, -0.06), 0.012 * h);
      }

      /* Colours are written as they should look. The viewport brightens stored
         colours (it outputs sRGB without converting them), so store them in
         linear light and they display as written. */
      const lin = hex => "#" + [1, 3, 5].map(i => { const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        const v = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        return Math.round(v * 255).toString(16).padStart(2, "0"); }).join("");
      const M = (c, r, m) => ({ color: lin(c), roughness: r, metalness: m || 0 });
      finish({ skin: M(C.skin, 0.62), hair: M(C.hair, 0.8), eye: M(C.eye, 0.3), iris: M(C.iris, 0.2), top: M(C.top, 0.85),
        bottom: M(C.bottom, 0.85), wrap: M(C.wrap, 0.75), trim: M(C.trim, 0.6), shoes: M(C.shoes, 0.45), sole: M(C.sole, 0.6),
        metal: M(C.metal, 0.3, 1), beads: M(C.beads, 0.35), bag: M(C.bag, 0.4), frames: M(C.frames, 0.4, 0.3), lips: M(C.lips, 0.5) }, L.name);
      groups_ = null;
      lowpoly(0);
    }
  }

  function toonStocky() {
    /* Stylized low-poly blockout: a stocky toon build, about four and a half
       heads tall. Bald, full beard, glasses, boxy tee, shorts, chunky
       high-top sneakers, a watch. Change LOOK and Run again: fewer heads
       makes the head bigger, sides sets the facets (6 chunky, 12 smoother). */
    const LOOK = {
      name: "Stocky guy",
      height: 1.55,            // metres
      heads: 4.4,              // 4 to 5 toon, 6 to 7 stylized
      body: "stocky",          // "stocky", "slim" or "female"
      hair: "none",            // "none", "long", "gele" or "fila"
      beard: "full",           // "none", "full" or "short"
      glasses: true,
      top: "tee",              // "tee", "agbada", "buba" or "dress"
      bottom: "shorts",        // "shorts", "trousers", "iro" or "dress"
      shoes: "sneakers",       // "sneakers", "loafers" or "heels"
      pose: "down",            // "down" or "front" (hands together at the waist)
      extras: ["watch"],       // "watch", "earrings", "drops", "beads", "clutch", "handbag"
      sides: 8,
      colours: { skin: "#8a5a3c", hair: "#17120f", top: "#253e78", bottom: "#74767b", shoes: "#1b1b1d", sole: "#f2f0ea", trim: "#c0322e", metal: "#d4a83a" }
    };
    toon(LOOK, 0);
    console.log(LOOK.name + ": " + LOOK.heads + " heads, " + LOOK.height + " m. Every part is its own faceted object, grouped by colour.");
  }

  function toonAgbada() {
    /* Stylized low-poly blockout: a tall, slim man in agbada and fila.
       The agbada is blocked as one wide robe with two sleeve wings that fall
       to the wrists, an embroidered chest panel, trousers below the hem,
       loafers, a short beard and a fila leaning to one side. */
    const LOOK = {
      name: "Agbada and fila",
      height: 1.85, heads: 6.6, body: "slim",
      hair: "fila", beard: "short", glasses: false,
      top: "agbada", bottom: "trousers", shoes: "loafers", pose: "down",
      extras: ["watch"], sides: 8,
      colours: { skin: "#6b4128", hair: "#141010", top: "#232c6e", bottom: "#1c2360", wrap: "#232b66", trim: "#d8cfa8", shoes: "#141414", metal: "#b9bcc2" }
    };
    toon(LOOK, 0);
    console.log(LOOK.name + ": " + LOOK.heads + " heads, " + LOOK.height + " m. Every part is its own faceted object, grouped by colour.");
  }

  function toonGele() {
    /* Stylized low-poly blockout: a woman in buba, iro and gele, holding a
       clutch at the waist. Coral beads in two strands, round earrings,
       heeled sandals; braids gathered in a bun under the gele. */
    const LOOK = {
      name: "Buba, iro and gele",
      height: 1.7, heads: 6.4, body: "female",
      hair: "gele", beard: "none", glasses: false,
      top: "buba", bottom: "iro", shoes: "heels", pose: "front",
      extras: ["earrings", "beads", "clutch"], sides: 8,
      colours: { skin: "#74462c", hair: "#2a1a14", top: "#7d1846", bottom: "#7d1846", wrap: "#8a1d50", trim: "#c9a24a", shoes: "#c79a5a", metal: "#d9a93c", beads: "#e2683a", bag: "#d7b56d", lips: "#5a2a24" }
    };
    toon(LOOK, 0);
    console.log(LOOK.name + ": " + LOOK.heads + " heads, " + LOOK.height + " m. Every part is its own faceted object, grouped by colour.");
  }

  function toonLong() {
    /* Stylized low-poly blockout: a woman with long straight hair and a
       side-swept fringe, in a fitted dress with puff sleeves and a belt,
       heels, drop earrings and a handbag. */
    const LOOK = {
      name: "Long hair, fitted dress",
      height: 1.7, heads: 6.4, body: "female",
      hair: "long", beard: "none", glasses: false,
      top: "dress", bottom: "dress", shoes: "heels", pose: "down",
      extras: ["drops", "handbag"], sides: 8,
      colours: { skin: "#9a6141", hair: "#e3c77d", top: "#1c2654", trim: "#c39a4a", shoes: "#c8a052", metal: "#d9a93c", bag: "#191919", lips: "#8c4a3c" }
    };
    toon(LOOK, 0);
    console.log(LOOK.name + ": " + LOOK.heads + " heads, " + LOOK.height + " m. Every part is its own faceted object, grouped by colour.");
  }

  function toonLineup() {
    /* Stylized low-poly lineup: the four stylized blockouts side by side,
       spaced by SPACING metres. Each LOOK is the same as its own preset. */
    const SPACING = 1.25;
    const LOOKS = [
      { name: "Stocky guy", height: 1.55, heads: 4.4, body: "stocky", hair: "none", beard: "full", glasses: true, top: "tee", bottom: "shorts", shoes: "sneakers", pose: "down", extras: ["watch"], sides: 8,
        colours: { skin: "#8a5a3c", hair: "#17120f", top: "#253e78", bottom: "#74767b", shoes: "#1b1b1d", sole: "#f2f0ea", trim: "#c0322e", metal: "#d4a83a" } },
      { name: "Agbada and fila", height: 1.85, heads: 6.6, body: "slim", hair: "fila", beard: "short", glasses: false, top: "agbada", bottom: "trousers", shoes: "loafers", pose: "down", extras: ["watch"], sides: 8,
        colours: { skin: "#6b4128", hair: "#141010", top: "#232c6e", bottom: "#1c2360", wrap: "#232b66", trim: "#d8cfa8", shoes: "#141414", metal: "#b9bcc2" } },
      { name: "Buba, iro and gele", height: 1.7, heads: 6.4, body: "female", hair: "gele", beard: "none", glasses: false, top: "buba", bottom: "iro", shoes: "heels", pose: "front", extras: ["earrings", "beads", "clutch"], sides: 8,
        colours: { skin: "#74462c", hair: "#2a1a14", top: "#7d1846", bottom: "#7d1846", wrap: "#8a1d50", trim: "#c9a24a", shoes: "#c79a5a", metal: "#d9a93c", beads: "#e2683a", bag: "#d7b56d", lips: "#5a2a24" } },
      { name: "Long hair, fitted dress", height: 1.7, heads: 6.4, body: "female", hair: "long", beard: "none", glasses: false, top: "dress", bottom: "dress", shoes: "heels", pose: "down", extras: ["drops", "handbag"], sides: 8,
        colours: { skin: "#9a6141", hair: "#e3c77d", top: "#1c2654", trim: "#c39a4a", shoes: "#c8a052", metal: "#d9a93c", bag: "#191919", lips: "#8c4a3c" } }
    ];
    LOOKS.forEach((L, i) => toon(L, (i - (LOOKS.length - 1) / 2) * SPACING));
    console.log("Lineup: " + LOOKS.length + " stylized low-poly blockouts, " + SPACING + " m apart.");
  }

  function castKit() {
    /* The cast kit: one figure builder shared by Tunde, Bola and Ada.
       The body is the primary-forms blockout (S-curve, five fingers, five
       toes) faceted like a low-poly sculpt, with mannequin joint breaks; the
       head is a stylized sculpt; hair is blocked as masses. All in one clay
       grey so the forms read, as on a turnaround sheet. */
    function cast(L, X) {
      X = X || 0;
      lowpoly(L.sides || 10, 1);
      /* Run f per side; m mirrors a point across this figure's centre line. */
      function both(f) { f(1, "L", p => [p[0], p[1], p[2]]); f(-1, "R", p => [2 * X - p[0], p[1], p[2]]); }
      const F = L.body === "female", HEIGHT = L.height, HEADS = L.heads, h = HEIGHT / HEADS, a = L.arm * Math.PI / 180, v = (HEADS - 1) / 6.5;
      /* k = heads down from the crown, x across (+ is the figure's left), z
         forward, all in heads. Below the chin k stretches with HEADS. G places
         by height above the floor, so soles and toes stay flat on it. */
      const Kk = k => k <= 1 ? k : 1 + (k - 1) * v;
      const P = (x, k, z) => [X + x * h, HEIGHT - Kk(k) * h, z * h];
      const G = (x, up, z) => [X + x * h, up * h, z * h];
      const R = rings => rings.map(r => [r[0], r[1] * h, r[2] * h, (r[3] || 0) * h, (r[4] || 0) * h]);
      const crotch = 3.75, knee = 5.55, ankle = 7.2;
      /* Rings are [t, half width, half depth, side offset, front offset], t = 0..1
         along the form. Limbs pass -s, so a positive side offset points away
         from the body. */

      /* Neck: leans forward out of the chest and enters the skull behind the jaw. */
      form("Neck", "neck", P(0, 1.55, -.12), P(0, .78, -.07),
        R(F ? [[0, .26, .25], [.45, .235, .225], [1, .225, .215]] : [[0, .31, .3], [.45, .275, .255], [1, .26, .245]]),
        [0, 0, 1], { caps: [.4, .6] });

      if (F) {
        /* Ribcage: waist to shoulders, deepest under the breasts, its top
           sloping into the neck under the shoulder caps. */
        form("Chest", "chest", P(0, 2.75, 0), P(0, 1.32, 0),
          R([[0, .55, .4, 0, .04], [.2, .54, .39, 0, .04], [.4, .58, .42, 0, .04], [.58, .61, .42, 0, .02], [.74, .6, .41, 0, 0], [.87, .46, .34, 0, -.05], [1, .3, .26, 0, -.09]]),
          [0, 0, 1], { power: 2.4, caps: [.2, .45] });
        /* Breasts: a low mound on each side of the ribcage between the armpit
           and the sternum, fullest one head under the chin, turned a little
           outward and down. Most of each ellipsoid sits inside the ribcage. */
        both((s, n, m) => blob("Breast " + n, "chest", m(P(.36, 2.02, .29)), [.21 * h, .19 * h, .13 * h], [.2, .3 * s, 0]));
        /* Belly: a soft egg low on the abdomen, fullest just below the navel,
           its lower end tucked into the pelvis. */
        form("Belly", "belly", P(0, 3.55, .24), P(0, 2.55, .22),
          R([[0, .08, .1], [.1, .14, .13], [.25, .25, .2, 0, -.005], [.5, .36, .23, 0, -.01], [.75, .4, .22], [1, .38, .2]]),
          [0, 0, 1], { caps: [.6, .4] });
        /* Pelvis: hips and glutes in one mass, narrowing to the crotch. */
        form("Pelvis", "pelvis", P(0, crotch + .1, -.04), P(0, 2.7, .01),
          R([[0, .2, .3], [.16, .52, .45, 0, -.05], [.3, .74, .5, 0, -.09], [.5, .73, .47, 0, -.05], [.76, .63, .4, 0, -.01], [1, .55, .38, 0, -.02]]),
          [0, 0, 1], { power: 2.3, caps: [.5, .2] });
      } else {
        /* Ribcage: a barrel, widest under the arms, deepest at the chest; its
           top slopes into the neck as the trapezius. */
        form("Chest", "chest", P(0, 2.45, 0), P(0, 1.1, 0),
          R([[0, .55, .4, 0, .05], [.207, .64, .46, 0, .05], [.407, .7, .5, 0, .04], [.585, .72, .48, 0, .01], [.719, .72, .43, 0, -.04], [.793, .68, .38, 0, -.06], [.852, .55, .33, 0, -.08], [.911, .4, .29, 0, -.1], [.978, .3, .26, 0, -.11], [1, .28, .25, 0, -.11]]),
          [0, 0, 1], { power: 2.4, caps: [.3, .2] });
        /* Waist: narrowest at the navel, flaring over the hip bones; the lower
           back is hollow between the ribcage and the buttocks. */
        form("Waist", "waist", P(0, 3.1, 0), P(0, 2.3, 0),
          R([[0, .58, .42], [.31, .53, .38, 0, .03], [.69, .52, .39, 0, .04], [1, .56, .41, 0, .05]]), [0, 0, 1], { power: 2.3, caps: [.15, .15] });
        /* Briefs: a V from the hips to the crotch. */
        form("Briefs", "pelvis", P(0, crotch + .05, -.02), P(0, 2.95, 0),
          R([[0, .16, .26], [.25, .36, .38, 0, -.03], [.55, .57, .45, 0, -.04], [.85, .61, .44, 0, -.01], [1, .58, .42, 0, .01]]),
          [0, 0, 1], { power: 2.3, caps: [.5, .25] });
      }

      both((s, n, m) => {
        /* Arm: shoulder joint, elbow at the waist, wrist level with the crotch. */
        const S = P(F ? .6 : .7, 1.52, -.03), dA = [Math.sin(a), -Math.cos(a), 0];
        const dF = unit([Math.sin(a + .1), -Math.cos(a + .1), .08]);    // the forearm carries a little outward
        const E = add(S, mul(dA, (F ? 1.3 : 1.32) * v * h)), Wr = add(E, mul(dF, (F ? 1.05 : 1.08) * v * h));
        const at = (o, d, k) => add(o, mul(d, k * h));
        /* Joint breaks, as on an artist's mannequin: a ball in the shoulder,
           a bead at the wrist (and at the elbow on the slimmer figure). */
        blob("Shoulder ball " + n, "joints", m(at(S, dA, .06)), [(F ? .17 : .21) * h, (F ? .17 : .21) * h, (F ? .17 : .21) * h]);
        blob("Wrist " + n, "joints", m(at(Wr, dF, .01)), [(F ? .085 : .1) * h, (F ? .07 : .08) * h, (F ? .075 : .085) * h], orient([dF[0] * s, dF[1], dF[2]], [0, 0, 1]));
        if (F) blob("Elbow " + n, "joints", m(E), [.12 * h, .12 * h, .12 * h]);
        if (F) {
          /* Trapezius and deltoid as one cap: thin where it leaves the neck,
             lying on the ribcage, rounding over the shoulder. */
          form("Shoulder " + n, "shoulders", m(P(.14, 1.3, -.08)), m(at(S, dA, .5)),
            R([[0, .07, .16], [.25, .12, .21, .05], [.55, .19, .25, .12], [.82, .2, .25, .06], [1, .17, .22]]), [0, 0, 1], { caps: [.6, .7] }, -s);
          form("Upper arm " + n, "upperarms", m(at(S, dA, .38)), m(E),
            R([[0, .15, .16], [.3, .16, .175, 0, .01], [.8, .14, .15], [1, .13, .14]]), [0, 0, 1], { caps: [.3, .6] }, -s);
          form("Forearm " + n, "forearms", m(at(E, dF, -.06)), m(Wr),
            R([[0, .145, .15], [.22, .16, .15, .015], [.55, .13, .115], [.82, .108, .088], [1, .1, .075]]), [0, 0, 1], { caps: [.7, .6] }, -s);
        } else {
          form("Deltoid " + n, "shoulders", m(at(S, dA, .02)), m(at(S, dA, .62)),
            R([[0, .22, .25], [.4, .25, .27, .02], [1, .18, .2, .01]]), [0, 0, 1], { caps: [.6, .7] }, -s);
          form("Upper arm " + n, "upperarms", m(at(S, dA, .15)), m(at(E, dA, -.1)),
            R([[0, .18, .2], [.4, .2, .22, 0, .015], [.85, .17, .18], [1, .16, .17]]), [0, 0, 1], { caps: [.6, .6] }, -s);
          blob("Elbow " + n, "elbows", m(E), [.16 * h, .16 * h, .16 * h]);
          /* Forearm: full near the elbow on the thumb side, tapering to a flat wrist. */
          form("Forearm " + n, "forearms", m(at(E, dF, .08)), m(Wr),
            R([[0, .16, .16], [.2, .19, .17, .02], [.5, .155, .135, .01], [.8, .128, .1], [1, .12, .085]]), [0, 0, 1], { caps: [.6, .6] }, -s);
        }

        /* Hand: palm widening to the knuckles, four fingers on an arched
           knuckle line (middle longest, little about three quarters), each
           curling a little toward the palm, and a two-part thumb on the front
           edge of the palm, angled away from it. */
        const k = F ? .9 : 1, M = vv => [vv[0] * s, vv[1], vv[2]];
        const inward = [-Math.cos(a + .1), -Math.sin(a + .1), 0], palm = unit(add(mul(inward, .85), [0, 0, .5]));
        let across = unit(cross(dF, palm)); if (across[2] < 0) across = mul(across, -1);   // toward the thumb
        const H1 = at(Wr, dF, .42 * k);
        form("Palm " + n, "hands", m(at(Wr, dF, .03)), m(H1),
          R([[0, .125 * k, .075 * k], [.5, .17 * k, .088 * k], [1, .185 * k, .075 * k]]), M(palm), { power: 2.35, caps: [.45, .3] });
        [["Index", .72, .9], ["Middle", .24, 1], ["Ring", -.24, .93], ["Little", -.72, .74]].forEach(([fn, off, f]) => {
          const base = add(add(H1, mul(across, off * .133 * k * h)), mul(dF, (f - .95) * .05 * h));
          const dir = unit(add(add(dF, mul(across, off * .03)), mul(palm, .12)));
          const L = .36 * k * f * h, wd = .048 * k * (fn === "Little" ? .86 : 1);
          form(fn + " finger " + n, "hands", m(base), m(add(base, mul(dir, L))),
            R([[0, wd, wd * .95], [.4, wd * .92, wd * .88, 0, .018 * f], [.75, wd * .82, wd * .8, 0, .04 * f], [1, wd * .7, wd * .68, 0, .053 * f]]), M(palm), { caps: [.6, .9] });
        });
        const T0 = add(add(at(Wr, dF, .09), mul(across, .098 * k * h)), mul(palm, .044 * h));
        const tDir = unit(add(add(mul(dF, .82), mul(across, .38)), mul(palm, .42)));
        const T1 = add(T0, mul(tDir, .2 * k * h)), T2 = add(T1, mul(unit(add(tDir, mul(palm, .25))), .147 * k * h));
        blob("Thenar " + n, "hands", m(add(add(at(Wr, dF, .17), mul(across, .08 * k * h)), mul(palm, .053 * h))), [.08 * k * h, .115 * k * h, .058 * k * h], orient(M(dF), M(palm)));
        form("Thumb base " + n, "hands", m(T0), m(T1), R([[0, .075 * k, .062 * k], [.6, .067 * k, .058 * k], [1, .053 * k, .049 * k]]), M(palm), { caps: [.6, .5] });
        form("Thumb tip " + n, "hands", m(T1), m(T2), R([[0, .049 * k, .044 * k], [1, .038 * k, .036 * k]]), M(palm), { caps: [.4, .9] });

        /* Leg: the femur angles in to the knee; the thigh is full high on the
           outside; the calf is high outside, low inside. */
        const K = P(F ? .22 : .24, knee, .03), A = P(F ? .22 : .25, ankle, -.07);
        blob("Ankle " + n, "joints", m(add(A, [0, -.04 * h, 0])), [(F ? .1 : .115) * h, (F ? .1 : .115) * h, (F ? .11 : .125) * h]);
        if (F) blob("Knee " + n, "joints", m(add(K, [0, -.02 * h, .02 * h])), [.16 * h, .17 * h, .17 * h]);
        if (F) {
          form("Thigh " + n, "thighs", m(P(.4, crotch - .3, -.02)), m(K),
            R([[0, .37, .4, 0, -.03], [.12, .38, .42, .01, -.03], [.35, .36, .38, .02, .02], [.62, .29, .32, .01, .02], [.88, .21, .24, -.01, .01], [1, .19, .22]]),
            [0, 0, 1], { power: 2.1, caps: [.6, .5] }, -s);
          form("Lower leg " + n, "lowerlegs", m(add(K, [0, .08 * h, -.01 * h])), m(A),
            R([[0, .18, .2], [.17, .2, .24, .02, -.06], [.36, .19, .23, -.015, -.05], [.72, .12, .135, 0, -.01], [1, .105, .115]]),
            [0, 0, 1], { caps: [.5, .6] }, -s);
        } else {
          form("Thigh " + n, "thighs", m(P(.36, crotch - .35, -.02)), m(add(K, [0, .2 * h, 0])),
            R([[0, .33, .4, 0, -.04], [.12, .34, .43, .005, -.08], [.35, .33, .37, .01, 0], [.62, .29, .32, .01, .02], [.86, .215, .24, -.012, .01], [1, .19, .21]]),
            [0, 0, 1], { power: 2.1, caps: [.6, .5] }, -s);
          blob("Knee " + n, "knees", m(add(K, [0, 0, .01 * h])), [.2 * h, .21 * h, .21 * h]);
          form("Lower leg " + n, "lowerlegs", m(add(K, [0, -.18 * h, -.01 * h])), m(A),
            R([[0, .19, .2], [.15, .22, .26, .025, -.07], [.34, .21, .25, -.02, -.06], [.7, .135, .145, 0, -.01], [1, .115, .125]]),
            [0, 0, 1], { caps: [.5, .6] }, -s);
        }

        /* Foot: heel to the ball on a flat sole, then five toes. The big toe is
           the widest and reaches furthest; the tips step back toward the little
           toe, and the outer toes fan out a little. Every ring's height offset
           equals its half height minus the axis height, so all of it stands on
           the floor. */
        const fk = F ? .9 : 1, fy = .1, flat = (rings, y0) => rings.map(r => [r[0], r[1] * fk, r[2] * fk, 0, r[2] * fk - y0]);
        const heel = G(.25, fy, -.2), ball = G(.29, fy, F ? .47 : .5);
        form("Foot " + n, "feet", m(heel), m(ball),
          R(flat([[0, .13, .14], [.27, .15, .2], [.55, .17, .16], [.82, .19, .1], [1, .185, .062]], fy)),
          [0, 1, 0], { power: 2.6, caps: [.6, .6] });
        [["Big toe", -.135, -.01, .3, .058, .058, -.02], ["Second toe", -.04, 0, .27, .035, .04, .03], ["Middle toe", .03, -.03, .25, .033, .038, .06],
          ["Fourth toe", .095, -.07, .23, .031, .036, .09], ["Little toe", .155, -.12, .22, .029, .034, .13]].forEach(([tn, dx, dz, tl, tw, th, fan]) => {
          const y0 = th * fk, b = G(.29 + dx * fk, y0, (F ? .47 : .5) + dz * fk), dir = unit([fan * s, 0, 1]);
          form(tn + " " + n, "feet", m(b), add(m(b), mul(dir, tl * fk * h)),
            R(flat([[0, tw, th], [.4, tw, th * 1.04], [.75, tw * .94, th * .86], [1, tw * .85, th * .62]], y0)), [0, 1, 0], { caps: [.3, .7] });
        });
      });


      /* ---- Head: a stylized sculpt on the same landmarks (k = heads down
         from the crown, 1 at the chin). The skull and jaw are one form; the
         blockout stops at primary and secondary forms: the skull, the jaw,
         the nose and the ears. Eyes, lids, brows, lips and other tertiary
         detail are left for sculpting on top. */
      const hs = L.headScale || 1, J = L.jaw || 1;
      const HP = (x, k, z) => { const c = P(0, .55, 0); return [c[0] + x * hs * h, c[1] + (.55 - k) * hs * h, c[2] + z * hs * h]; };
      const hr = r => [r[0] * hs * h, r[1] * hs * h, r[2] * hs * h];
      const HR = rings => rings.map(r => [r[0], r[1] * hs * h, r[2] * hs * h, (r[3] || 0) * hs * h, (r[4] || 0) * hs * h]);
      const hb = (n, g, c, r, rot) => blob(n, g, c, hr(r), rot);
      /* face blob: its pole points out of the face, so a flat feature facets
         into a rounded plate rather than stacked bands. tilt turns it in the
         face plane, yaw follows the face round to the side. */
      const fb = (n, g, c, r, tilt, yaw) => blob(n, g, c, hr([r[0], r[2], r[1]]), [Math.PI / 2, tilt || 0, -(yaw || 0)]);
      const HEAD = F ? [[0, .14, .08, 0, .29], [.1, .2, .14, 0, .25], [.21, .26, .25, 0, .16], [.38, .31, .37, 0, .06], [.6, .335, .43, 0, .01], [.8, .345, .44, 0, -.02], [1, .315, .41, 0, -.045]]
        : [[0, .16 * J, .09, 0, .28], [.1, .23 * J, .15, 0, .24], [.21, .28 * J, .25, 0, .15], [.38, .31, .37, 0, .06], [.6, .33, .43, 0, .01], [.8, .34, .44, 0, -.02], [1, .315, .41, 0, -.045]];
      form("Head", "head", HP(0, .97, 0), HP(0, .3, 0), HR(HEAD), [0, 0, 1], { caps: [.3, .85] });
      /* front of the face at (x, k), read from the same rings */
      const fz = (x, k) => {
        const t = clamp((.97 - k) / .67, 0, 1); let i = 0; while (i < HEAD.length - 2 && HEAD[i + 1][0] < t) i++;
        const A = HEAD[i], B = HEAD[i + 1], u = (t - A[0]) / (B[0] - A[0]), rx = A[1] + (B[1] - A[1]) * u, rz = A[2] + (B[2] - A[2]) * u, oz = A[4] + (B[4] - A[4]) * u;
        return oz + rz * Math.sqrt(Math.max(0, 1 - (x / rx) * (x / rx))) * .96;
      };
      const on = (x, k, out) => HP(x, k, fz(x, k) + out);   /* out: + in front of the surface, - into it */
      const ex = F ? .158 : .152, ey = .505, ew = F ? .105 : .092, eh = F ? .068 : .052;
      both((s, n, m) => {
        if (!F) hb("Jaw " + n, "head", m(HP(.235 * J, .84, .07)), [.08, .12, .19], [.2, .25 * s, .12 * s]);
        blob("Ear " + n, "head", m(HP(.325, .58, -.06)), hr([.05, .13, .085]), [.15, 0, -.1 * s]);
      });
      const nt = fz(0, .67);
      form("Nose", "head", on(0, .5, -.045), HP(0, .675, nt + (F ? .055 : .065)), HR(F ? [[0, .028, .03], [.6, .04, .04], [1, .055, .045]] : [[0, .035, .035], [.6, .05, .048], [1, .07, .055]]), [0, 0, 1], { caps: [.5, .9] });

      /* ---- Hair, blocked as masses (the groom comes later). The skull is
         treated as an ellipsoid; a hair shell is that ellipsoid a little
         larger, raised and pushed back, so it rises off the forehead and
         comes down to the nape. */
      lowpoly(28, 1);   /* smoother shells, so the hairline is an even curve */
      const SK = { c: HP(0, .5, -.02), r: [.345 * hs * h, .5 * hs * h, .45 * hs * h] };
      const shell = (n, g, sc, up, back, tilt, dx) => blob(n, g, add(SK.c, [(dx || 0) * hs * h, up * hs * h, -back * hs * h]), [SK.r[0] * sc[0], SK.r[1] * sc[1], SK.r[2] * sc[2]], [tilt, 0, 0]);
      const onSkull = (x, th, lift) => {   /* x in heads across; th: 0 = top, + toward the face, - toward the back (radians) */
        const xr = clamp(x * hs * h / SK.r[0], -.98, .98), q = Math.sqrt(1 - xr * xr), e = 1 + (lift || 0);
        return [SK.c[0] + x * hs * h * e, SK.c[1] + SK.r[1] * q * Math.cos(th) * e, SK.c[2] + SK.r[2] * q * Math.sin(th) * e];
      };
      if (L.hair === "short") {
        shell("Hair", "hair", [1.055, .97, 1.04], .1, .055, -.26);
      } else if (L.hair === "cornrows") {
        shell("Hair cap", "hair", [1.03, .97, 1.025], .095, .05, -.28);
        lowpoly(8, 1);
        const ROWS = L.rows || 7;
        for (let i = 0; i < ROWS; i++) {
          const x0 = (i - (ROWS - 1) / 2) * (.58 / (ROWS - 1)), pts = [];
          const NS = 14;
          for (let t = 0; t <= NS; t++) { const u = t / NS, th = 1.0 - u * 2.55; pts.push(onSkull(x0 * (1 - .5 * u * u), th, .065)); }
          for (let t = 0; t < NS; t++) seg("Cornrow " + (i + 1) + "." + (t + 1), "hair", pts[t], pts[t + 1], .026 * hs * h, .026 * hs * h, unit(sub(pts[t], SK.c)), 1.35);
        }
        const bun = L.bun === "side" ? HP(.25, .66, -.36) : HP(0, .68, -.5);
        hb("Bun", "hair", bun, [.18, .16, .13]);
        for (let c = 0; c < 7; c++) { const t = c / 7 * Math.PI * 2, r = .12 * hs * h;
          seg("Bun coil " + (c + 1), "hair", add(bun, [Math.cos(t) * r, Math.sin(t) * r * .85, -.07 * hs * h]), add(bun, [Math.cos(t + .9) * r, Math.sin(t + .9) * r * .85, -.07 * hs * h]), .055 * hs * h, .05 * hs * h, [0, 0, -1], 1.25); }
      } else if (L.hair === "long") {
        /* centre part: two shells meeting on the midline */
        both((s, n) => shell("Hair " + n, "hair", [.98, .98, 1.06], .09, .035, -.2, .035 * s));
        lowpoly(L.sides || 10, 1);
        both((s, n, m) => form("Front lock " + n, "hair", m(HP(.29, .4, .16)), m(P(.5, 1.7, -.1)), R([[0, .13, .15], [.3, .17, .11, .02], [.7, .19, .08, .03, -.02], [1, .15, .05, .02, -.03]]), [0, 0, 1], { power: 2.2, caps: [.4, .6] }, s));
        form("Hair back", "hair", HP(0, .3, -.26), P(0, L.hairLength || 3, -.44), R([[0, .4, .28], [.12, .47, .26, 0, -.03], [.3, .5, .2, 0, -.05], [.6, .5, .14, 0, -.02], [.9, .44, .1], [1, .38, .07]]), [0, 0, 1], { power: 2.6, caps: [.5, .5] });
      }
      if (L.beard === "strap") {
        /* Chin strap and moustache: a thin band along the jaw */
        both((s, n, m) => {
          const a1 = m(HP(.31, .5, .0)), a2 = m(HP(.285 * J, .8, .1)), a3 = m(on(.12, .93, -.01)), a4 = on(0, .97, -.01);
          seg("Sideburn " + n, "hair", a1, a2, .03 * hs * h, .035 * hs * h, [s, 0, .3], 1.15);
          seg("Jaw strap " + n, "hair", a2, a3, .03 * hs * h, .035 * hs * h, [s, -.5, .5], 1.12);
          seg("Chin strap " + n, "hair", a3, a4, .03 * hs * h, .04 * hs * h, [0, -.7, .7], 1.12);
        });
      }

      lowpoly(L.sides || 10, 1);
      const lin = hex => "#" + [1, 3, 5].map(i => { const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        const v = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        return Math.round(v * 255).toString(16).padStart(2, "0"); }).join("");
      const clay = { color: lin(L.clay || "#a9a9a9"), roughness: .82 }, cols = {};
      Object.keys(groups_ || {}).forEach(g => { cols[g] = clay; });
      cols.hair = { color: lin(L.hairClay || "#8e8e8e"), roughness: .9 };
      cols.eyes = { color: lin(L.eyeClay || "#c4c4c4"), roughness: .5 };
      finish(cols, L.name);
      groups_ = null;
      lowpoly(0);
    }
  }

  function meshKit() {
    /* One continuous all-quad body per character, modelled ring by ring:
       16 around the torso, neck and head, 10 around each arm and leg, 4
       around each finger. Mannequin joints are groove loops (a pinched ring
       between two full ones) at the shoulder, elbow, wrist, waist, knee and
       ankle. Hair and beard are separate closed quad shells over the head.
       Everything is in fractions of the height (h) or of the head (Hh). */
    function castMesh(L, X) {
      const h = L.height, Hh = h / L.heads, fem = L.body === "female";
      const HS = L.headScale || 1, JAW = L.jaw || 1, AP = (L.apose || 40) * Math.PI / 180, AL = L.armLen || 1;
      const B = newMesh();
      const N = 24, TAU = Math.PI * 2;
      const cr = (p0, p1, p2, p3, t) => .5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
      // insert a Catmull-Rom midpoint row between neighbours, except between rows listed in keep
      const densify = (rows, keep) => { const out = [], at = [];
        rows.forEach((r, i) => { at.push(out.length); out.push(r);
          if (i < rows.length - 1 && !(keep && keep(i))) { const a = rows[Math.max(i - 1, 0)], b = rows[i + 1], c = rows[Math.min(i + 2, rows.length - 1)]; out.push(r.map((v, k) => cr(a[k], v, b[k], c[k], .5))); } });
        return { out, at }; };

      /* ---- torso: rings from the crotch to the neck base ---- */
      const yc = .78 * h, ru = (fem ? .031 : .036) * h, rf = (fem ? .03 : .034) * h, xs = (fem ? .094 : .108) * h;
      const sA = yc - .809 * ru, sB = yc - .309 * ru, sC = yc + .309 * ru, sD = yc + .809 * ru;
      // y, half width, front depth, back depth, z centre, bust (all x h except y)
      const T0 = fem ? [
        [.475, .088, .045, .058, 0, 0], [.505, .103, .054, .07, -.004, 0], [.54, .099, .055, .064, 0, 0],
        [.578, .085, .05, .052, 0, 0], [.603, .077, .047, .048, 0, 0], [.615, .072, .044, .045, 0, 0], [.627, .077, .047, .048, 0, 0],
        [.664, .083, .052, .05, 0, .008], [.703, .088, .056, .052, 0, .02], [sA / h, .09, .055, .052, 0, .012],
        [sB / h, .09, .052, .052, 0, 0], [sC / h, .087, .048, .05, 0, 0], [sD / h, .08, .042, .046, 0, 0],
        [.822, .058, .03, .04, -.004, 0], [.835, .031, .026, .03, -.006, 0]
      ] : [
        [.47, .085, .045, .055, 0, 0], [.5, .097, .055, .064, -.002, 0], [.535, .096, .056, .061, 0, 0],
        [.575, .088, .055, .053, 0, 0], [.6, .084, .052, .05, 0, 0], [.612, .079, .049, .047, 0, 0], [.624, .084, .052, .05, 0, 0],
        [.665, .096, .061, .055, 0, .004], [.712, .103, .067, .06, 0, .007], [sA / h, .104, .066, .06, 0, .004],
        [sB / h, .104, .062, .06, 0, 0], [sC / h, .1, .057, .058, 0, 0], [sD / h, .092, .05, .055, 0, 0],
        [.823, .066, .034, .045, -.004, 0], [.836, .035, .029, .033, -.006, 0]
      ];
      const dT = densify(T0, i => i >= 9 && i < 12), T = dT.out;   // the four shoulder rings stay as they are
      const iA = dT.at[9], iB = iA + 1, iC = iA + 2, iD = iA + 3, yGl = T0[1][0];
      const ring = [];
      T.forEach((r) => {
        const pts = superRing(r[0] * h, r[1] * h, r[2] * h, r[3] * h, r[4] * h, 2.5, N, (P, k) => {
          const c = Math.cos(k * TAU / N), ax = Math.abs(P[0]), y = P[1];
          if (r[5] && c > .2) {                                       // chest: soft bust or pectoral plane
            const g = Math.exp(-Math.pow((ax - .045 * h) / (.032 * h), 2));
            P[2] += r[5] * h * g;
          }
          if (c < -.3) P[2] -= .006 * h * Math.abs(Math.sin(k * TAU / N) * 2) * Math.exp(-Math.pow((y / h - yGl) / .018, 2)); // glutes
          if (c < -.55) P[2] += .004 * h * Math.exp(-Math.pow(P[0] / (.016 * h), 2)) * smooth(.53, .58, y / h) * (1 - smooth(.79, .82, y / h)); // spine groove
          if (c < -.2) P[2] -= .005 * h * Math.exp(-Math.pow((ax - .05 * h) / (.026 * h), 2) - Math.pow((y / h - .755) / .03, 2));         // shoulder blades
          if (c > .4) P[2] += .003 * h * Math.exp(-Math.pow((y / h - .805) / .01, 2)) * smooth(.015 * h, .03 * h, ax);                     // collarbones
        });
        ring.push(pts.map(P => B.v(P)));
      });
      // shoulder holes: the 10-vertex loop of each arm, replacing columns k5..k7 on rings sA..sD
      const K = 5;
      const holePos = m => { const t = m * TAU / 10; return [xs, yc + ru * Math.cos(t), rf * Math.sin(t)]; };
      const HOLE = [[iD, K + 1], [iD, K], [iC, K], [iB, K], [iA, K], [iA, K + 1], [iA, K + 2], [iB, K + 2], [iC, K + 2], [iD, K + 2]];
      const holeL = [], holeR = [];
      HOLE.forEach(([ri, k], m) => {
        const p = holePos(m);
        B.set(ring[ri][k], p); B.set(ring[ri][N - k], [-p[0], p[1], p[2]]);
        holeL.push(ring[ri][k]); holeR.push(ring[ri][N - k]);
      });
      for (let i = 0; i < ring.length - 1; i++) for (let k = 0; k < N; k++) {
        const hole = i >= iA && i < iD && (k === K || k === K + 1 || k === N - K - 2 || k === N - K - 1);
        if (!hole) B.q(ring[i][k], ring[i][(k + 1) % N], ring[i + 1][(k + 1) % N], ring[i + 1][k]);
      }

      /* ---- arms and hands (built on the left, mirrored for the right) ---- */
      const d = [Math.sin(AP), -Math.cos(AP), 0], P0 = [xs + .016 * h, yc - .024 * h, 0];
      const armFrame = (g) => ({ u: [Math.cos(g), Math.sin(g), 0], f: [0, 0, 1] });
      const roundRing = (c, g, a, b) => { const { u, f } = armFrame(g); return range(10).map(m => { const t = m * TAU / 10; return add3(c, add3(mul3(u, a * Math.cos(t)), mul3(f, b * Math.sin(t)))); }); };
      const AR = densify(fem ? [[.016, .033, .031], [.055, .029, .028], [.1, .026, .027], [.14, .024, .024], [.156, .022, .022], [.165, .019, .019], [.174, .021, .022],
        [.2, .023, .025], [.24, .02, .022], [.272, .016, .019], [.284, .015, .018], [.291, .0135, .0155], [.298, .0145, .0175]]
        : [[.02, .037, .035], [.06, .033, .032], [.1, .031, .033], [.14, .028, .028], [.162, .026, .026], [.172, .0225, .0225], [.182, .025, .026],
        [.21, .027, .029], [.25, .024, .026], [.285, .019, .021], [.298, .0175, .02], [.306, .0155, .0175], [.314, .017, .02]]).out;
      const AH = fem ? [[.315, .011, .03], [.337, .0105, .034], [.358, .0095, .035]] : [[.335, .013, .034], [.36, .012, .039], [.385, .011, .041]];
      const handRing = (c, T, W) => { const { u, f } = armFrame(AP), pos = [];
        const row = [0, 1, 2, 3, 4].map(i => -W + i * W / 2);
        const BK = [8, 9, 0, 1, 2], PM = [7, 6, 5, 4, 3];
        for (let i = 0; i < 5; i++) {
          const bulge = 1 + .25 * (1 - Math.pow(row[i] / W, 2));
          pos[BK[i]] = add3(c, add3(mul3(u, T * bulge), mul3(f, row[i])));
          pos[PM[i]] = add3(c, add3(mul3(u, -T * bulge * .9), mul3(f, row[i])));
        }
        return pos; };
      function buildArm(loop, side) {
        const mir = p => side < 0 ? [-p[0], p[1], p[2]] : p;
        const rings = [roundRing([xs + .014 * h, yc - .005 * h, 0], AP + (Math.PI / 2 - AP) * .55, .039 * h, .037 * h)];
        AR.forEach(([s, a, b]) => rings.push(roundRing(add3(P0, mul3(d, s * h * AL)), AP, a * h, b * h)));
        AH.forEach(([s, T, W]) => rings.push(handRing(add3(P0, mul3(d, s * h * AL)), T * h, W * h)));
        const idx = B.loft(loop, rings.map(r => r.map(mir)));
        B.mark(B.V.length - 10 * (AH.length + 4), B.V.length);               // the wrist and hand rings are detail for a scan fit
        const kn = idx[idx.length - 1], hb0 = idx[idx.length - 3], hb1 = idx[idx.length - 2];
        // thumb from the face on the front edge of the palm
        B.drop(hb0[2], hb0[3], hb1[3], hb1[2]);
        const f0 = B.V.length;
        const { u, f } = armFrame(AP), td = mir(norm3(add3(add3(mul3(d, .55), mul3(f, .75)), mul3(u, -.35))));
        B.extrude([hb0[2], hb1[2], hb1[3], hb0[3]], td, [[.012, .9], [.026, .8], [.04, .7], [.05, .55]].map(([o, s]) => [o * h * (fem ? .9 : 1) * AL, s]));
        // fingers from the four faces of the knuckle ring: pinky to index
        const BK = [8, 9, 0, 1, 2], PM = [7, 6, 5, 4, 3], LEN = [.033, .041, .045, .042];
        for (let i = 0; i < 4; i++) {
          const lp = [kn[BK[i]], kn[BK[i + 1]], kn[PM[i + 1]], kn[PM[i]]], len = LEN[i] * h * (fem ? .92 : 1) * AL;
          const curl = mir(norm3(add3(d, mul3(u, -.12))));
          B.extrude(lp, curl, [[.004, .82], [len * .3 / h, .8], [len * .5 / h, .78], [len * .75 / h, .74], [len / h, .6]].map(([o, s]) => [o * h, s]));
        }
        B.mark(f0, B.V.length);
      }
      buildArm(holeL, 1); buildArm(holeR, -1);

      /* ---- legs and feet: 14 around, from half of the crotch ring ---- */
      const R0 = ring[0], cr0 = B.v([0, T[0][0] * h - .014 * h, -.004 * h]), NL = N / 2 + 2;
      const LG0 = fem ? [[.452, .054, -.003, .056, .062], [.41, .051, .002, .05, .055], [.37, .049, .004, .044, .048], [.33, .047, .004, .038, .041],
        [.302, .046, .004, .034, .036], [.288, .046, .004, .03, .032], [.275, .046, .004, .032, .034], [.24, .046, -.003, .032, .036],
        [.2, .046, -.002, .029, .032], [.15, .046, 0, .023, .025], [.1, .046, 0, .018, .02], [.07, .046, 0, .017, .019], [.06, .046, 0, .015, .017], [.05, .046, 0, .017, .02]]
        : [[.448, .053, -.002, .056, .06], [.41, .052, .002, .05, .054], [.37, .05, .004, .045, .048], [.33, .049, .004, .039, .041],
        [.3, .048, .004, .035, .036], [.285, .048, .004, .031, .032], [.272, .048, .004, .033, .034], [.24, .048, -.003, .034, .038],
        [.2, .048, -.002, .031, .034], [.15, .048, 0, .025, .027], [.1, .048, 0, .02, .022], [.07, .048, 0, .019, .02], [.06, .048, 0, .0165, .018], [.05, .048, 0, .019, .021]];
      const LG = densify(LG0).out, yKnee = LG0[5][0];
      function buildLeg(loop, side) {
        const mir = p => side < 0 ? [-p[0], p[1], p[2]] : p;
        const lx = LG[0][1] * h, phL = loop.map(i => { const p = B.get(i); return Math.atan2(p[2], side * p[0] - lx); });
        const even = m => ((NL / 2 - 1 - m) * 360 / NL - 180 / NL) * Math.PI / 180;
        const rings = LG.map(([y, cx, cz, rx, rz], j) => {
          const bl = Math.min(1, (j + 1) / 4);
          return range(NL).map(m => {
            const ph = lerpAng(phL[m], even(m), bl);
            let x = cx * h + rx * h * Math.cos(ph), z = cz * h + rz * h * Math.sin(ph), yy = y * h;
            if (Math.sin(ph) > .4) z += .004 * h * Math.exp(-Math.pow((y - yKnee) / .008, 2));   // kneecap
            if (j === 0 && Math.sin(ph) < -.3) yy -= .006 * h * -Math.sin(ph);                   // glute fold
            return mir([x, yy, z]);
          });
        });
        // the foot bends forward: rings turn from facing down to facing front
        const FT = [[30, .034, .002, .022, .034], [50, .03, .016, .024, .032], [65, .025, .036, .027, .028], [80, .021, .06, .029, .022], [90, .017, .092, .03, .017], [90, .012, .118, .027, .012]];
        FT.forEach(([bd, cy, cz, rx, rz]) => {
          const be = bd * Math.PI / 180, ez = [0, Math.sin(be), Math.cos(be)];
          rings.push(range(NL).map(m => {
            const ph = even(m); let p = [LG[0][1] * h * .98 + rx * h * Math.cos(ph), cy * h, cz * h];
            p = add3(p, mul3(ez, rz * h * Math.sin(ph)));
            if (bd < 50 && Math.sin(ph) < 0) { p[2] -= .012 * h * -Math.sin(ph); p[1] -= .004 * h * -Math.sin(ph); }
            p[1] = Math.max(0, p[1]);
            return mir(p);
          }));
        });
        const idx = B.loft(loop, rings), toe = idx[idx.length - 1];
        // cap the toe: the top half of the ring against the bottom half
        const top = [NL - 1].concat(range(NL / 2 - 1)), bot = range(NL / 2).map(i => NL - 2 - i);
        for (let i = 0; i < NL / 2 - 1; i++) B.q(toe[top[i]], toe[top[i + 1]], toe[bot[i + 1]], toe[bot[i]]);
      }
      buildLeg(range(N / 2 + 1).map(k => R0[k]).concat([cr0]), 1);
      buildLeg(range(N / 2 + 1).map(k => R0[(N - k) % N]).concat([cr0]), -1);

      /* ---- neck and head: 24 columns, denser across the face ---- */
      const chin = h - Hh, HZ = .012 * h, U = Hh * HS;
      // the head in its own units: rings k0 (front centre) to k8 (back centre), 22.5 degrees apart, [x, t, z] in heads above the chin
      const HD = [
        [[0, -.09, .2], [.075, -.09, .19], [.15, -.09, .15], [.2, -.085, .075], [.22, -.08, -.02], [.205, -.07, -.12], [.155, -.06, -.2], [.075, -.05, -.23], [0, -.05, -.24]],
        [[0, .02, .3], [.08, .03, .28], [.15, .06, .22], [.21, .1, .12], [.235, .13, 0], [.21, .13, -.13], [.16, .12, -.23], [.08, .11, -.28], [0, .11, -.29]],
        [[0, .065, .38], [.075, .07, .36], [.15, .11, .3], [.225, .17, .17], [.255, .22, .02], [.245, .24, -.15], [.19, .25, -.29], [.1, .25, -.35], [0, .25, -.36]],
        [[0, .2, .4], [.08, .2, .385], [.16, .22, .325], [.25, .26, .2], [.28, .3, .03], [.28, .33, -.18], [.22, .35, -.34], [.12, .36, -.41], [0, .36, -.42]],
        [[0, .31, .41], [.07, .32, .395], [.17, .34, .355], [.27, .37, .23], [.3, .4, .03], [.3, .42, -.2], [.24, .44, -.37], [.13, .45, -.45], [0, .45, -.46]],
        [[0, .43, .4], [.07, .43, .38], [.18, .45, .35], [.29, .47, .24], [.32, .5, .04], [.32, .52, -.2], [.26, .54, -.38], [.14, .55, -.46], [0, .55, -.47]],
        [[0, .52, .405], [.09, .52, .36], [.195, .515, .32], [.3, .53, .24], [.33, .58, .04], [.33, .6, -.2], [.27, .62, -.38], [.14, .63, -.46], [0, .63, -.47]],
        [[0, .61, .42], [.09, .62, .405], [.2, .625, .375], [.3, .62, .25], [.335, .66, .04], [.335, .68, -.2], [.28, .7, -.37], [.14, .71, -.45], [0, .71, -.46]],
        [[0, .76, .39], [.1, .76, .37], [.21, .76, .31], [.3, .77, .2], [.32, .79, .02], [.31, .8, -.18], [.26, .81, -.34], [.13, .82, -.42], [0, .82, -.43]],
        [[0, .9, .3], [.085, .9, .285], [.175, .905, .24], [.25, .91, .15], [.27, .92, .01], [.26, .925, -.14], [.215, .93, -.27], [.11, .935, -.33], [0, .935, -.34]]
      ];
      const half = (j, k) => { j = Math.max(0, Math.min(9, j)); const p = HD[j][k < 0 ? -k : k > 8 ? 16 - k : k]; return k < 0 || k > 8 ? [-p[0], p[1], p[2]] : p; };
      const rowPt = (j, kf) => { const k1 = Math.max(0, Math.min(7, Math.floor(kf))), t = kf - k1; return [0, 1, 2].map(a => cr(half(j, k1 - 1)[a], half(j, k1)[a], half(j, k1 + 1)[a], half(j, k1 + 2)[a], t)); };
      // the nose, added to the plain head: bridge to tip, the underside and the wings
      const nose = (ax, t) => {
        const H = t < .32 ? .13 * smooth(.24, .33, t) : (.13 - .1 * smooth(.33, .6, t)) * (1 - smooth(.58, .66, t));
        const w = .026 + .036 * (1 - smooth(.3, .46, t));
        return H * Math.exp(-Math.pow(ax / w, 2)) + .03 * Math.exp(-Math.pow((ax - .056) / .026, 2) - Math.pow((t - .285) / .03, 2));
      };
      const fx = fem ? .93 : 1, jawV = fem ? .92 : JAW;
      const headPt = (phi, jf) => {
        const kf = Math.abs(phi) / 22.5, j1 = Math.max(0, Math.min(8, Math.floor(jf))), t = jf - j1;
        const R = [-1, 0, 1, 2].map(o => rowPt(j1 + o, kf)), p = [0, 1, 2].map(a => cr(R[0][a], R[1][a], R[2][a], R[3][a], t));
        if (phi < 0) p[0] = -p[0];
        p[2] += nose(Math.abs(p[0]), p[1]) * smooth(.15, .3, p[2]);
        const jaw = jawV + (1 - jawV) * smooth(3, 4, jf), jz = fem ? .96 + .04 * smooth(2, 3, jf) : 1;
        return [p[0] * U * fx * jaw, chin + p[1] * U + (HS - 1) * Hh * .3, HZ + p[2] * U * jz];
      };
      const tOf = P => (P[1] - chin - (HS - 1) * Hh * .3) / U, phiOf = P => Math.atan2(Math.abs(P[0]) / fx, P[2] - HZ) * 180 / Math.PI;
      // rows by their height at the front centre; columns by angle, close together over the face
      const HT = [-.09, -.01, .05, .1, .15, .2, .225, .25, .29, .32, .37, .43, .48, .53, .58, .63, .69, .76, .83, .9];
      const CT = HD.map(r => r[0][1]), jfOf = t => { for (let j = 0; j < 9; j++) if (t <= CT[j + 1]) return j + (t - CT[j]) / (CT[j + 1] - CT[j]); return 9; };
      const PH = [0, 6, 13, 21, 31, 43, 57, 72, 88, 106, 126, 152, 180], AW = [0, .5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, .66, .33, 0];
      const headRings = HT.map((t, r) => range(N).map(k => {
        const kh = k <= N / 2 ? k : N - k, a = (1 - AW[r]) * kh * 15 + AW[r] * PH[kh];
        return headPt(k <= N / 2 ? a : -a, jfOf(t));
      }));
      const hIdx = B.loft(ring[ring.length - 1], headRings);
      const hr = hIdx.slice(1), headTop = hr[hr.length - 1];
      B.gridCap(headTop, chin + (HS * Hh) + (HS - 1) * Hh * .3);

      /* ---- face loops: each feature replaces a rectangle of the head grid with concentric edge loops
         that keep its border's vertex count, closed by a row of quads along the lid line, the lip
         seam, the nostril and the concha. ---- */
      const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const headC = [0, chin + .5 * U, HZ];
      function patch(jA, jB, kA, kB) {
        const st = kB > kA ? 1 : -1, ks = []; for (let k = kA; k !== kB + st; k += st) ks.push((k + N) % N);
        const jm = (jA + jB) / 2, faces = [], Lp = [], last = ks.length - 1;
        for (let j = jA; j < jB; j++) for (let i = 0; i < last; i++) faces.push([hr[j][ks[i]], hr[j][ks[i + 1]], hr[j + 1][ks[i + 1]], hr[j + 1][ks[i]]]);
        for (let j = jm; j > jA; j--) Lp.push(hr[j][ks[0]]);
        ks.forEach(k => Lp.push(hr[jA][k]));
        for (let j = jA + 1; j <= jB; j++) Lp.push(hr[j][ks[last]]);
        for (let i = last - 1; i >= 0; i--) Lp.push(hr[jB][ks[i]]);
        for (let j = jB - 1; j > jm; j--) Lp.push(hr[j][ks[0]]);
        const Vp = i => B.get(i), mc = ks[last >> 1];
        let u = norm3(sub3(Vp(hr[jm][ks[last]]), Vp(hr[jm][ks[0]])));
        const v0 = sub3(Vp(hr[jB][mc]), Vp(hr[jA][mc])), v = norm3(sub3(v0, mul3(u, dot3(v0, u))));
        const E = Lp.reduce((a, i) => add3(a, Vp(i)), [0, 0, 0]).map(x => x / Lp.length);
        let n = cross3(u, v); if (dot3(n, sub3(E, headC)) < 0) n = mul3(n, -1);
        return { faces, Lp, u, v, n, E };
      }
      // spec rows: [half width, height above, height below, depth above, depth below, outer-corner lift, back flare, bow] in heads
      function loopsAt(P, spec, capDz, cu, cv, sa) {
        const { faces, Lp, u, v, n } = P, M = Lp.length, hM = M / 2;
        const E = add3(P.E, add3(mul3(u, (cu || 0) * U), mul3(v, (cv || 0) * U)));
        const tris = []; faces.forEach(f => { const q = f.map(i => B.get(i)); tris.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]); });
        const surf = O => { let best = null; tris.forEach(([a, b, c]) => {          // where the line through O along n meets the patch
          const e1 = sub3(b, a), e2 = sub3(c, a), pv = cross3(n, e2), det = dot3(e1, pv); if (Math.abs(det) < 1e-12) return;
          const tv = sub3(O, a), uu = dot3(tv, pv) / det; if (uu < -1e-6 || uu > 1 + 1e-6) return;
          const qv = cross3(tv, e1), vv = dot3(n, qv) / det; if (vv < -1e-6 || uu + vv > 1 + 1e-6) return;
          const t = dot3(e2, qv) / det; if (best === null || Math.abs(t) < Math.abs(best)) best = t; }); return best; };
        faces.forEach(f => B.drop(...f));
        const v0 = B.V.length;
        let prev = Lp;
        spec.forEach(([a, up, dn, dzU, dzL, tilt, flare, bow]) => {
          const cur = range(M).map(m => {
            const th = Math.PI + m * TAU / M, c = Math.cos(th), s = Math.sin(th);
            const pu = a * (sa || 1) * c, pv = (s > 0 ? up : dn) * s + (tilt || 0) * a * c - (bow && s > 0 ? bow * Math.exp(-Math.pow(c / .14, 2)) : 0);
            const O = add3(E, add3(mul3(u, pu * U), mul3(v, pv * U)));
            let base = surf(O);
            if (base === null) { const Bm = B.get(Lp[m]); base = dot3(sub3(Bm, O), n); }
            const mid = (dzU + dzL) / 2, dz = (s > 0 ? mid + (dzU - mid) * s : mid + (dzL - mid) * -s) + (flare || 0) * (1 + c) / 2;
            return B.v(add3(O, mul3(n, base + dz * U)));
          });
          for (let m = 0; m < M; m++) B.q(prev[m], prev[(m + 1) % M], cur[(m + 1) % M], cur[m]);
          prev = cur;
        });
        const Lr = prev, bot = range(hM - 1).map(i => Lr[1 + i]), top = range(hM - 1).map(i => Lr[M - 1 - i]);
        const mid = [Lr[0]].concat(range(hM - 3).map(i => B.v(add3(mul3(add3(B.get(bot[i + 1]), B.get(top[i + 1])), .5), mul3(n, capDz * U)))), [Lr[hM]]);
        for (let i = 0; i < hM - 2; i++) { B.q(bot[i], bot[i + 1], mid[i + 1], mid[i]); B.q(mid[i], mid[i + 1], top[i + 1], top[i]); }
        B.mark(v0, B.V.length);
      }
      // eyes: 16 a loop; socket, lid crease, lid crest, lid margin, the lid's inner edge, then two loops over the eyeball
      const EYE = [[.084, .066, .062, -.01, -.008, 0], [.075, .056, .048, .0, -.004, .05], [.066, .046, .037, .014, .005, .07],
        [.058, .041, .033, .016, .007, .075], [.054, .037, .029, .008, .003, .075], [.046, .03, .024, .016, .012, .06], [.032, .021, .017, .028, .024, .03]];
      loopsAt(patch(11, 15, 3, 7), EYE, .036, .006, 0, fx);
      loopsAt(patch(11, 15, -3, -7), EYE, .036, .006, 0, fx);
      // mouth: 28 a loop; muzzle, the lip border with a bow in the upper lip, the lip's fullest line, its inner edge, then the seam
      const mw = fx * jawV;                                                // the jaw setting widens the mouth with the face
      const LIP = fem ? [[.13, .042, .088, 0, 0, 0], [.106, .026, .05, .016, .018, 0, 0, .006], [.095, .017, .034, .032, .034, 0, 0, .004], [.086, .006, .01, .024, .024]]
        : [[.134, .042, .088, 0, 0, 0], [.11, .024, .046, .014, .016, 0, 0, .005], [.099, .015, .03, .028, .03, 0, 0, .003], [.09, .005, .008, .02, .02]];
      loopsAt(patch(3, 7, -5, 5), LIP, .006, 0, -.004, mw);
      // nostrils: 8 a loop; the groove round the wing, the wing's rim, then into the nose
      const NOS = [[.034, .042, .04, 0, 0, 0], [.025, .03, .026, .006, .004, 0]];
      loopsAt(patch(7, 9, 0, 2), NOS, -.022, .008, -.006);
      loopsAt(patch(7, 9, 0, -2), NOS, -.022, .008, -.006);
      // ears: 16 a loop; the root on the head, the back of the helix, its rim, the scapha, the concha
      const EAR = [[.055, .12, .1, .004, .004, 0, 0], [.064, .15, .125, .03, .03, 0, .035], [.054, .134, .108, .048, .042, 0, .04],
        [.042, .108, .08, .038, .032, 0, .03], [.026, .06, .04, .012, .012, 0, .012]];
      loopsAt(patch(8, 14, 8, 10), EAR, -.012, .015, 0);
      loopsAt(patch(8, 14, -8, -10), EAR, -.012, .015, 0);
      /* ---- shape from a scan: per-vertex offsets fitted to the character's image-to-3D scan
         (see castFit at the bottom). Only applied when the LOOK matches the one the fit was made for. ---- */
      const hairScan = L.hair === "cornrows" || L.hair === "long";        // the scan's head is hair there, not skull
      hr.forEach(row => row.forEach(i => { const P = B.get(i); if (phiOf(P) < 62 && tOf(P) > .04 && tOf(P) < .68) B.T[i] = 1; }));  // the face keeps its modelled forms
      if (hairScan) { const HL = [[0, .7], [60, .66], [85, .6], [110, .2], [180, .1]];
        hr.forEach(row => row.forEach(i => { const P = B.get(i), ph = phiOf(P), t = tOf(P); let lim = HL[HL.length - 1][1];
          for (let a = 0; a < HL.length - 1; a++) if (ph <= HL[a + 1][0]) { lim = HL[a][1] + (HL[a + 1][1] - HL[a][1]) * (ph - HL[a][0]) / (HL[a + 1][0] - HL[a][0]); break; }
          if (t > lim) B.T[i] = 1; }));
        B.capFaces.forEach(f => f.forEach(i => { B.T[i] = 1; }));
      }
      const ord = B.order(), sig = [L.body, L.height, L.heads, L.apose, L.headScale || 1, L.jaw || 1, AL].join("|");
      if (pj.__fit) pj.__fit[L.name] = { sig, tags: ord.map(i => B.T[i] ? 1 : 0) };
      const FIT = L.fit === false ? null : (castFit()[L.name] || null);
      if (FIT && FIT.sig === sig && FIT.n === ord.length) {
        const raw = atob(FIT.d), q = new Int16Array(raw.length >> 1);
        for (let i = 0; i < q.length; i++) q[i] = (raw.charCodeAt(2 * i) | raw.charCodeAt(2 * i + 1) << 8) << 16 >> 16;
        ord.forEach((vi, n) => { const P = B.V[vi]; for (let a = 0; a < 3; a++) P[a] += q[3 * n + a] * 1e-4; });
      } else if (FIT) console.warn(L.name + ": the scan fit was made for different settings, so the plain mesh is shown.");
      B.orient();
      const body = B.emit(L.name + " body", X);
      pj.setMaterial(body, { color: L.clay || "#a9a9a9", roughness: .7, metalness: 0 });

      /* ---- hair and beard: separate closed shells over the head grid ---- */
      const centre = [0, chin + .55 * Hh * HS, HZ - .03 * Hh];
      const faceAt = (j, k) => [hr[j][k], hr[j][(k + 1) % N], hr[j + 1][(k + 1) % N], hr[j + 1][k]];
      const lerpTab = (tab, x) => { for (let i = 0; i < tab.length - 1; i++) if (x <= tab[i + 1][0]) return tab[i][1] + (tab[i + 1][1] - tab[i][1]) * (x - tab[i][0]) / (tab[i + 1][0] - tab[i][0]); return tab[tab.length - 1][1]; };
      const faceInfo = f => { const c = f.reduce((a, i) => add3(a, B.get(i)), [0, 0, 0]).map(x => x / 4); return { t: tOf(c), phi: phiOf(c) }; };
      // faces above a hairline given as [degrees from the front, height in heads]
      const above = (line) => { const out = []; for (let j = 0; j < hr.length - 1; j++) for (let k = 0; k < N; k++) { const f = faceAt(j, k), { t, phi } = faceInfo(f); if (t > lerpTab(line, phi)) out.push(f); } return out.concat(B.capFaces); };
      const CROP = [[0, .735], [40, .73], [62, .7], [82, .64], [128, .64], [146, .34], [165, .27], [180, .25]];
      const hairId = [];
      if (L.hair === "short") hairId.push(shellMesh(B, above(CROP), centre, .028 * Hh, .004 * Hh, L.name + " hair"));
      if (L.hair === "cornrows") {
        const H2 = newMesh();
        shellInto(H2, B, above(CROP), centre, .012 * Hh, .002 * Hh);
        const rows = L.rows || 7, tris = [];
        B.F.forEach(f => { const P = f.map(k => B.V[k]); if (P.every(p => p[1] > chin + .1 * Hh)) tris.push([P[0], P[1], P[2]], [P[0], P[2], P[3]]); });
        // distance from the head centre to the head surface along D (ray against the head's own faces)
        const surfR = D => { let best = 0; tris.forEach(([a, b, c]) => { const e1 = sub3(b, a), e2 = sub3(c, a), pv = cross3(D, e2), det = e1[0] * pv[0] + e1[1] * pv[1] + e1[2] * pv[2]; if (Math.abs(det) < 1e-12) return;
          const tv = sub3(centre, a), u = (tv[0] * pv[0] + tv[1] * pv[1] + tv[2] * pv[2]) / det; if (u < 0 || u > 1) return; const qv = cross3(tv, e1), v = (D[0] * qv[0] + D[1] * qv[1] + D[2] * qv[2]) / det; if (v < 0 || u + v > 1) return;
          const t = (e2[0] * qv[0] + e2[1] * qv[1] + e2[2] * qv[2]) / det; if (t > best) best = t; }); return best || .45 * Hh; };
        for (let r = 0; r < rows; r++) {
          const s = (r - (rows - 1) / 2) / ((rows - 1) / 2) * .82, path = [];
          for (let i = 0; i <= 18; i++) {
            const a = .95 - i / 18 * 2.6, conv = 1 - .7 * smooth(0, 1, i / 18);
            const D = norm3([s * conv * .95, Math.cos(a), Math.sin(a)]);
            path.push(add3(centre, mul3(D, surfR(D) + .02 * Hh)));
          }
          tubeInto(H2, path, .021 * Hh, .015 * Hh, 8, centre);
        }
        // the bun: a wrapped coil, wider than tall, at the nape
        const bc = add3(centre, [0, -.3 * Hh, -.5 * Hh]);
        blobInto(H2, bc, [.16 * Hh, .14 * Hh, .13 * Hh], 16, 10, (p, a, y) => { p[1] += .012 * Hh * Math.sin(a * 3 + y * 6); });
        H2.orient(); hairId.push(H2.emit(L.name + " hair", X));
      }
      if (L.hair === "long") {
        const H2 = newMesh();
        shellInto(H2, B, above([[0, .77], [45, .755], [70, .58], [90, .4], [110, .24], [180, .22]]), centre, .03 * Hh, .004 * Hh, P => {
          const part = Math.exp(-Math.pow(P[0] / (.03 * Hh), 2)) * (P[2] > centre[2] - .2 * Hh ? 1 : 0);
          return -part * .02 * Hh;
        });
        // the fall: a curved slab from the temples round the back, hanging past the shoulders
        const len = (L.hairLength || 3) * Hh, rows = [];
        for (let r = 0; r <= 12; r++) {
          const t = r / 12, y = chin + .82 * Hh * HS - t * (len + .2 * Hh), row = [];
          for (let c = 0; c <= 18; c++) {
            const a = (-115 + c / 18 * 230) * Math.PI / 180;               // 0 is straight back
            const flare = .9 + .5 * smooth(.1, .45, t), rx = .36 * Hh * HS * flare, rz = .47 * Hh * HS * (1 + .1 * smooth(.1, .45, t));
            row.push([Math.sin(a) * rx, y, centre[2] - Math.cos(a) * rz - .02 * Hh]);
          }
          rows.push(row);
        }
        slabInto(H2, rows, .035 * Hh, centre);
        H2.orient(); hairId.push(H2.emit(L.name + " hair", X));
      }
      if (L.beard === "strap") {
        const f = []; for (let j = 0; j < 14; j++) for (let k = 0; k < N; k++) {
          const q = faceAt(j, k), { t, phi } = faceInfo(q);
          if ((t > -.01 && t < .1 && phi < 100) || (phi > 48 && phi < 100 && t < .25 && t > -.02) || (phi > 72 && phi < 87 && t < .55 && t > -.02)) f.push(q);  // chin, along the jaw, sideburns
        }
        hairId.push(shellMesh(B, f, centre, .016 * Hh, .002 * Hh, L.name + " beard"));
      }
      hairId.forEach(id => pj.setMaterial(id, { color: L.hairClay || "#8a8a8a", roughness: .8, metalness: 0 }));
      pj.group(L.name, [body].concat(hairId));
      return body;
    }

    /* ---- a small quad mesh builder ---- */
    function newMesh() {
      const V = [], F = [], T = [], M = {
        V, F, T, capFaces: [],
        v(p) { V.push(p.slice()); return V.length - 1; },
        // tag vertices [a, b) as detail: a scan fit moves them with their surroundings instead of snapping them
        mark(a, b) { for (let i = a; i < b; i++) T[i] = 1; },
        // vertex indices in the order emit writes them
        order() { const seen = new Set(), out = []; F.forEach(f => f.forEach(i => { if (!seen.has(i)) { seen.add(i); out.push(i); } })); return out; },
        get(i) { return V[i]; }, set(i, p) { V[i] = p.slice(); },
        q(a, b, c, d) { F.push([a, b, c, d]); },
        drop(a, b, c, d) { const s = [a, b, c, d].sort().join(); const i = F.findIndex(f => f && f.slice().sort().join() === s); if (i < 0) throw new Error("drop: no such face"); F.splice(i, 1); },
        loft(loop, rings) {
          let prev = loop; const out = [loop];
          rings.forEach(r => { const cur = r.map(p => M.v(p)); for (let m = 0; m < cur.length; m++) { const n = (m + 1) % cur.length; M.q(prev[m], prev[n], cur[n], cur[m]); } out.push(cur); prev = cur; });
          return out;
        },
        // extrude a loop along dir: steps are [distance, scale] about its centroid
        extrude(loop, dir, steps) {
          const c0 = loop.reduce((a, i) => add3(a, V[i]), [0, 0, 0]).map(x => x / loop.length);
          const rings = steps.map(([o, s]) => loop.map(i => add3(add3(c0, mul3(dir, o)), mul3(sub3(V[i], c0), s))));
          const idx = M.loft(loop, rings), e = idx[idx.length - 1];
          M.q(e[0], e[1], e[2], e[3]);
          return idx;
        },
        // push a patch of faces out along dir: offsets and scales per step
        patchOut(faces, dir, offs, scales) {
          faces.forEach(f => M.drop(...f));
          const ek = (a, b) => a + "_" + b, cnt = new Map();
          faces.forEach(f => f.forEach((a, i) => { const b = f[(i + 1) % 4], k = a < b ? ek(a, b) : ek(b, a); cnt.set(k, (cnt.get(k) || 0) + 1); }));
          const vs = [...new Set(faces.flat())], c0 = vs.reduce((a, i) => add3(a, V[i]), [0, 0, 0]).map(x => x / vs.length), D = norm3(dir);
          let prev = new Map(vs.map(i => [i, i]));
          offs.forEach((o, s) => {
            const cur = new Map(vs.map(i => [i, M.v(add3(add3(c0, mul3(D, o)), mul3(sub3(V[i], c0), scales[s])))]));
            faces.forEach(f => f.forEach((a, i) => { const b = f[(i + 1) % 4], k = a < b ? ek(a, b) : ek(b, a); if (cnt.get(k) === 1) M.q(prev.get(a), prev.get(b), cur.get(b), cur.get(a)); }));
            prev = cur;
          });
          faces.forEach(f => M.q(...f.map(i => prev.get(i))));
        },
        // an n/4 x n/4 grid over a ring of n (n a multiple of 8), domed to the crown
        gridCap(r, crownY) {
          const n = r.length, S = n / 4, o = n / 8, g = range(S + 1).map(() => []);
          for (let i = 0; i <= S; i++) { g[i][0] = r[(o + 3 * S + i) % n]; g[S][i] = r[o + i]; g[S - i][S] = r[o + S + i]; g[0][S - i] = r[(o + 2 * S + i) % n]; }
          const P = (i, j) => V[g[i][j]], avgY = r.reduce((a, i) => a + V[i][1], 0) / n;
          for (let i = 1; i < S; i++) for (let j = 1; j < S; j++) {
            const u = i / S, w = j / S, p = [0, 0, 0];
            for (let a = 0; a < 3; a++) p[a] = (1 - w) * P(i, 0)[a] + w * P(i, S)[a] + (1 - u) * P(0, j)[a] + u * P(S, j)[a]
              - ((1 - u) * (1 - w) * P(0, 0)[a] + u * (1 - w) * P(S, 0)[a] + (1 - u) * w * P(0, S)[a] + u * w * P(S, S)[a]);
            const dome = Math.sin(Math.PI * u) * Math.sin(Math.PI * w);
            p[1] += (crownY - avgY) * Math.pow(dome, .6);
            p[0] *= 1 + .08 * dome; p[2] *= 1 + .02 * dome;
            g[i][j] = M.v(p);
          }
          for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) { const f = [g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]]; M.q(...f); M.capFaces.push(f); }
        },
        // consistent winding per connected part, outward by signed volume
        orient() {
          const ek = (a, b) => a < b ? a + "_" + b : b + "_" + a, E = new Map();
          F.forEach((f, fi) => f.forEach((a, i) => { const k = ek(a, f[(i + 1) % 4]); (E.get(k) || E.set(k, []).get(k)).push(fi); }));
          const seen = new Uint8Array(F.length);
          for (let s = 0; s < F.length; s++) {
            if (seen[s]) continue; const part = [s], st = [s]; seen[s] = 1;
            while (st.length) {
              const fi = st.pop(), f = F[fi];
              f.forEach((a, i) => { const b = f[(i + 1) % 4]; (E.get(ek(a, b)) || []).forEach(gi => {
                if (seen[gi]) return; const g = F[gi], j = g.indexOf(a);
                if (g[(j + 1) % 4] === b) g.reverse();              // same direction: flip the neighbour
                seen[gi] = 1; part.push(gi); st.push(gi);
              }); });
            }
            let vol = 0; part.forEach(fi => { const f = F[fi]; [[0, 1, 2], [0, 2, 3]].forEach(([a, b, c]) => { const A = V[f[a]], Bv = V[f[b]], C = V[f[c]]; vol += A[0] * (Bv[1] * C[2] - Bv[2] * C[1]) - A[1] * (Bv[0] * C[2] - Bv[2] * C[0]) + A[2] * (Bv[0] * C[1] - Bv[1] * C[0]); }); });
            if (vol < 0) part.forEach(fi => F[fi].reverse());
          }
        },
        emit(name, X) {
          const used = new Map(), verts = [], faces = [];
          F.forEach(f => { faces.push(4); f.forEach(i => { if (!used.has(i)) { used.set(i, used.size); verts.push(V[i][0] + X, V[i][1], V[i][2]); } faces.push(used.get(i)); }); });
          return pj.createMesh(name, { verts: verts.map(n => +n.toFixed(5)), faces, flat: true });
        }
      };
      return M;
    }
    // a closed shell over some faces of mesh S: an outer copy, an inner copy and a rim
    function shellInto(M, S, faces, c, tOut, tIn, push) {
      const vs = [...new Set(faces.flat())], out = new Map(), inn = new Map();
      const nrm = i => { const p = S.V[i]; return norm3([(p[0] - c[0]) * 1.3, p[1] - c[1], p[2] - c[2]]); };
      vs.forEach(i => { const p = S.V[i], n = nrm(i), e = push ? push(p) : 0; out.set(i, M.v(add3(p, mul3(n, tOut + e)))); inn.set(i, M.v(add3(p, mul3(n, tIn)))); });
      const ek = (a, b) => a < b ? a + "_" + b : b + "_" + a, cnt = new Map();
      faces.forEach(f => f.forEach((a, i) => { const k = ek(a, f[(i + 1) % 4]); cnt.set(k, (cnt.get(k) || 0) + 1); }));
      faces.forEach(f => { M.q(...f.map(i => out.get(i))); M.q(...f.map(i => inn.get(i)).reverse());
        f.forEach((a, i) => { const b = f[(i + 1) % 4]; if (cnt.get(ek(a, b)) === 1) M.q(out.get(a), inn.get(a), inn.get(b), out.get(b)); }); });
    }
    function shellMesh(S, faces, c, tOut, tIn, name) { const M = newMesh(); shellInto(M, S, faces, c, tOut, tIn); M.orient(); return M.emit(name, S.__X || 0); }
    // a tube along a path, n sides, radii across and up, capped both ends
    function tubeInto(M, path, a, b, n, tubeC) {
      let prev = null, first = null;
      path.forEach((p, i) => {
        const t = norm3(sub3(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)])), up = norm3(sub3(p, tubeC)), side = norm3(cross3(t, up)), nu = cross3(side, t);
        const taper = i === 0 || i === path.length - 1 ? .55 : 1;
        const cur = range(n).map(m => { const th = m * Math.PI * 2 / n; return M.v(add3(p, add3(mul3(side, a * taper * Math.cos(th)), mul3(nu, b * taper * Math.sin(th))))); });
        if (prev) for (let m = 0; m < n; m++) M.q(prev[m], prev[(m + 1) % n], cur[(m + 1) % n], cur[m]); else first = cur;
        prev = cur;
      });
      stripCap(M, first); stripCap(M, prev);
    }
    function stripCap(M, r) { const n = r.length / 2 - 1; for (let i = 0; i < n; i++) M.q(r[i], r[i + 1], r[r.length - 2 - i], r[r.length - 1 - i]); }
    // a rounded blob: rings of n around, strip-capped
    function blobInto(M, c, R, n, rings, mod) {
      let prev = null, first = null;
      for (let j = 0; j < rings; j++) {
        const a = -Math.PI / 2 + (j + .5) / rings * Math.PI, y = Math.sin(a), s = Math.cos(a);
        const cur = range(n).map(m => { const t = m * Math.PI * 2 / n, p = [c[0] + R[0] * s * Math.cos(t), c[1] + R[1] * y, c[2] + R[2] * s * Math.sin(t)]; if (mod) mod(p, t, y); return M.v(p); });
        if (prev) for (let m = 0; m < n; m++) M.q(prev[m], prev[(m + 1) % n], cur[(m + 1) % n], cur[m]); else first = cur;
        prev = cur;
      }
      stripCap(M, first); stripCap(M, prev);
    }
    // a thick sheet from a grid of points (rows x columns), closed all round
    function slabInto(M, rows, t, c) {
      const R = rows.length, C = rows[0].length, o = [], n = [];
      rows.forEach((row, r) => { o.push([]); n.push([]); row.forEach((p, k) => {
        const d = norm3([p[0] - c[0], 0, p[2] - c[2]]);
        o[r].push(M.v(add3(p, mul3(d, t * .5)))); n[r].push(M.v(add3(p, mul3(d, -t * .5)))); }); });
      for (let r = 0; r < R - 1; r++) for (let k = 0; k < C - 1; k++) { M.q(o[r][k], o[r][k + 1], o[r + 1][k + 1], o[r + 1][k]); M.q(n[r][k], n[r + 1][k], n[r + 1][k + 1], n[r][k + 1]); }
      for (let k = 0; k < C - 1; k++) { M.q(o[0][k], n[0][k], n[0][k + 1], o[0][k + 1]); M.q(o[R - 1][k], o[R - 1][k + 1], n[R - 1][k + 1], n[R - 1][k]); }
      for (let r = 0; r < R - 1; r++) { M.q(o[r][0], o[r + 1][0], n[r + 1][0], n[r][0]); M.q(o[r][C - 1], n[r][C - 1], n[r + 1][C - 1], o[r + 1][C - 1]); }
    }
    function superRing(y, W, Fd, Bd, zc, p, n, mod) {
      const out = [], e = 2 / p;
      for (let k = 0; k < n; k++) {
        const a = k * Math.PI * 2 / n, s = Math.sin(a), c = Math.cos(a);
        const P = [W * Math.sign(s) * Math.pow(Math.abs(s), e), y, zc + (c >= 0 ? Fd : Bd) * Math.sign(c) * Math.pow(Math.abs(c), e)];
        if (Math.abs(P[0]) < 1e-9) P[0] = 0;
        if (mod) mod(P, k); out.push(P);
      }
      return out;
    }
    function range(n) { return Array.from({ length: n }, (_, i) => i); }
    function add3(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
    function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
    function mul3(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
    function cross3(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
    function norm3(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
    function smooth(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
    function lerpAng(a, b, t) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * t; }
    /* Scan fits: per-vertex offsets in tenths of a millimetre (int16, base64), made by
       scripts/cast-fit/fit.js from each character's image-to-3D scan. */
    function castFit() { return __CAST_FIT__; }
  }

  function meshTunde() {
    /* Tunde as one continuous all-quad mesh: tall and lean, about 7.3 heads,
       square jaw, short crop with a squared hairline and a chin strap. The
       body is one closed quad mesh (no separate parts); hair and beard are
       their own closed quad shells. Change LOOK and Run again: apose is the
       arm angle from the body in degrees, armLen scales the arms, headScale
       and jaw shape the head. The body takes its shape from Tunde's
       image-to-3D scan while these settings match the fit; set fit: false
       for the plain modelled mesh. */
    const LOOK = {
      name: "Tunde", body: "male", height: 1.85, heads: 7.3, apose: 8, armLen: .85,
      headScale: 1.08, jaw: 1.12, hair: "short", beard: "strap",
      clay: "#a9a9a9", hairClay: "#8a8a8a"
    };
    castMesh(LOOK, 0);
    console.log(LOOK.name + ": one quad mesh, " + LOOK.heads + " heads, " + LOOK.height + " m. Hair and beard are separate shells.");
  }

  function meshBola() {
    /* Bola as one continuous all-quad mesh, about 7 heads: cornrows from the
       hairline over the crown into a bun at the nape. ROWS in LOOK sets the
       number of cornrows. */
    const LOOK = {
      name: "Bola", body: "female", height: 1.66, heads: 7, apose: 7, armLen: .82,
      headScale: 1.1, hair: "cornrows", rows: 7,
      clay: "#a9a9a9", hairClay: "#8e8e8e"
    };
    castMesh(LOOK, 0);
    console.log(LOOK.name + ": one quad mesh, " + LOOK.heads + " heads, " + LOOK.rows + " cornrows into a bun.");
  }

  function meshAda() {
    /* Ada as one continuous all-quad mesh, about 7.2 heads: long straight
       hair with a centre part. hairLength is how far the hair falls below the
       temples, in heads. */
    const LOOK = {
      name: "Ada", body: "female", height: 1.7, heads: 7.2, apose: 7, armLen: .81,
      headScale: 1.08, hair: "long", hairLength: 3,
      clay: "#a9a9a9", hairClay: "#8e8e8e"
    };
    castMesh(LOOK, 0);
    console.log(LOOK.name + ": one quad mesh, " + LOOK.heads + " heads, long hair.");
  }

  function meshLineup() {
    /* Tunde, Bola and Ada side by side, SPACING metres apart, each one quad mesh. */
    const SPACING = 1.6;
    const LOOKS = [
      { name: "Tunde", body: "male", height: 1.85, heads: 7.3, apose: 8, armLen: .85, headScale: 1.08, jaw: 1.12, hair: "short", beard: "strap", clay: "#a9a9a9", hairClay: "#8a8a8a" },
      { name: "Bola", body: "female", height: 1.66, heads: 7, apose: 7, armLen: .82, headScale: 1.1, hair: "cornrows", rows: 7, clay: "#a9a9a9", hairClay: "#8e8e8e" },
      { name: "Ada", body: "female", height: 1.7, heads: 7.2, apose: 7, armLen: .81, headScale: 1.08, hair: "long", hairLength: 3, clay: "#a9a9a9", hairClay: "#8e8e8e" }
    ];
    LOOKS.forEach((L, i) => castMesh(L, (i - 1) * SPACING));
    console.log("Cast: " + LOOKS.map(L => L.name).join(", ") + ", one quad mesh each, " + SPACING + " m apart.");
  }

  function castLineup() {
    /* Tunde, Bola and Ada side by side, SPACING metres apart, each with the
       same LOOK as its own preset. */
    const SPACING = 1.1;
    const LOOKS = [
      { name: "Tunde", body: "male", height: 1.85, heads: 7.3, arm: 10, headScale: 1.08, jaw: 1.12, hair: "short", beard: "strap", sides: 10, clay: "#a9a9a9", hairClay: "#8a8a8a" },
      { name: "Bola", body: "female", height: 1.66, heads: 7, arm: 9, headScale: 1.1, hair: "cornrows", rows: 7, bun: "back", sides: 10, clay: "#a9a9a9", hairClay: "#8e8e8e" },
      { name: "Ada", body: "female", height: 1.7, heads: 7.2, arm: 9, headScale: 1.08, hair: "long", hairLength: 3.2, sides: 10, clay: "#a9a9a9", hairClay: "#8e8e8e" }
    ];
    LOOKS.forEach((L, i) => cast(L, (i - (LOOKS.length - 1) / 2) * SPACING));
    console.log("Cast: " + LOOKS.map(L => L.name).join(", ") + ", " + SPACING + " m apart.");
  }

  /* Turn a function into editor text: its body, dedented, with the shared
     helpers in front when it calls them. */
  function body(fn) {
    const src = String(fn), text = src.slice(src.indexOf("{") + 1, src.lastIndexOf("}"));
    const lines = text.replace(/^\n+|\s+$/g, "").split("\n");
    const pad = Math.min(...lines.filter(l => l.trim()).map(l => l.match(/^ */)[0].length));
    return lines.map(l => l.slice(pad)).join("\n");
  }
  /* Settings first, helpers at the bottom (they are hoisted function declarations). */
  const H = body(helpers);
  const P = (id, name, desc, fn) => ({ id, name, desc, code: body(fn) + "\n\n" + H + "\n" });
  /* Stylized presets carry the toon kit between their settings and the helpers. */
  const TK = body(toonKit);
  const PT = (id, name, desc, fn) => ({ id, name, desc, code: body(fn) + "\n\n" + TK + "\n\n" + H + "\n" });
  const CK = body(castKit);
  const PC = (id, name, desc, fn) => ({ id, name, desc, code: body(fn) + "\n\n" + CK + "\n\n" + H + "\n" });
  /* Quad-mesh cast: the mesh kit is self-contained (no shared helpers). */
  const MK = body(meshKit).replace("__CAST_FIT__", JSON.stringify(window.PJ_CAST_FIT || {}));
  const PM = (id, name, desc, fn) => ({ id, name, desc, code: body(fn) + "\n\n" + MK + "\n" });

  /* Figures are switched off until there are production-quality models (December 2026, Paul's call).
     Set to false to bring back the blockouts, cast meshes and stylised figures. */
  const HIDE_FIGURES = true;
  /* Box-modelling recipes (pj-box-model.js): one all-quad body built in the 15 poly-modelling steps. */
  const BK = window.PJ_BOX_KIT ? body(window.PJ_BOX_KIT) : "";
  const BR = window.PJ_BOX_RECIPES || {};
  const PB = (id, name, desc, fn, preview) => ({ id, name, desc, preview, code: body(fn) + "\n\n" + BK + "\n" });
  const BOX_PRESETS = window.PJ_BOX_KIT ? [
    PB("box-tunde", "Box model: Tunde (male)", "Seed cube to a clean all-quad body in 15 steps: cranium, jaw, neck, collar, chest, pelvis, limbs, hands, feet, face loops, subsurf. Set STEP to 1 to 15 for one keyframe, \"lineup\" for all 15, SMOOTH for the subdivided result, TWEEN (0.1 to 0.9) for a state between two steps. The console prints the operation log and a pass/fail acceptance report.", BR.boxTunde, "art/box/tunde.jpg"),
    PB("box-ada", "Box model: Ada (female)", "The same 15 box-modelling steps with a fuller bust, hips and a back curtain of long hair. STEP, \"lineup\" and SMOOTH work as in Tunde.", BR.boxAda, "art/box/ada.jpg"),
    PB("box-bola", "Box model: Bola (female, cornrows)", "The 15 box-modelling steps with cornrow ridges and a bun at the nape. STEP, \"lineup\" and SMOOTH work as in Tunde.", BR.boxBola, "art/box/bola.jpg"),
    PB("box-ajoke", "Box model: Ajok\u00e9 (female, stout, buba and gele)", "A short, stout market woman on the same 15 steps and ring contract: belly forward, hips widest, fuller and lower bust. Her costume is separate quad meshes on the finished cage: gele and gold hoops (steps 5 and 14), bangles, sandals and a basket of nuts in her left hand (step 13), buba, iro, ipele and two coral strands (step 14). Built in the symmetric A-pose; the raised greeting hand is a pose for the rig. STEP, \"lineup\" and SMOOTH work as in Tunde.", BR.boxAjoke, "art/box/ajoke.jpg")
  ].filter(p => p.code.length > 50 && BR) : [];
  const ALL_PRESETS = [
    ...BOX_PRESETS,
    P("blockout", "Character: primary forms blockout", "The big masses blocked first: tapered forms with clean joint breaks, five fingers and five toes. Male or female.", mannequin),
    PM("cast-tunde", "Cast: Tunde (quad mesh)", "One continuous all-quad body, 7.3 heads: square jaw, short crop, chin strap. Hair and beard are separate shells.", meshTunde),
    PM("cast-bola", "Cast: Bola (quad mesh)", "One continuous all-quad body, 7 heads: cornrows into a bun at the nape.", meshBola),
    PM("cast-ada", "Cast: Ada (quad mesh)", "One continuous all-quad body, 7.2 heads: long straight hair with a centre part.", meshAda),
    PM("cast-lineup", "Cast: Tunde, Bola and Ada (quad meshes)", "The three quad-mesh bodies side by side for turnarounds.", meshLineup),
    PC("cast-parts", "Cast: blockout in parts", "The earlier clay blockout of all three, built from separate faceted forms.", castLineup),
    PT("toon-stocky", "Stylized: stocky guy, tee and shorts", "Low-poly toon blockout, about 4.4 heads: bald, full beard, glasses, boxy tee, shorts, high-top sneakers.", toonStocky),
    PT("toon-agbada", "Stylized: agbada and fila", "Low-poly blockout of a tall man in agbada and fila, short beard, trousers, loafers.", toonAgbada),
    PT("toon-gele", "Stylized: buba, iro and gele", "Low-poly blockout of a woman in buba, iro and gele, coral beads, clutch, heels.", toonGele),
    PT("toon-long", "Stylized: long hair, fitted dress", "Low-poly blockout of a woman with long straight hair, fitted dress, heels, handbag.", toonLong),
    PT("toon-lineup", "Stylized: lineup of all four", "The four stylized low-poly blockouts side by side.", toonLineup),
    P("anatomy", "Character: muscle map", "Male, 8 heads, A-pose. Muscles laid along their fibres, coloured by group.", anatomy),

    P("head", "Character: head planes", "Cranium, brow, sockets, cheekbones, nose wedge, jaw and ears.", headPlanes),
    P("hand", "Character: hand blockout", "Palm, three phalanges per finger, knuckles, thumb.", handBlockout),
    P("arch-room", "Architecture: room shell", "Four walls cut around a door and windows, floor slab, ceiling and skirting.", roomShell),
    P("arch-house", "Architecture: gable house", "Walls, gable roof, chimney, windows, door and step. Pitch and size are settings.", gableHouse),
    P("arch-colonnade", "Architecture: arcade and colonnade", "Columns, arches as one mesh, entablature and steps.", colonnade),
    P("arch-rotunda", "Architecture: rotunda", "Drum, ring of columns, dome shell with an oculus.", rotunda),
    P("arch-stairs", "Architecture: stair flights", "Straight, L or U stairs with treads, stringers, rail and balusters.", stairFlights),
    P("arch-bridge", "Architecture: truss bridge", "Warren truss as one mesh, deck and abutments.", trussBridge),
    P("arch-tower", "Architecture: twisting tower", "Stacked rotated floor plates, glazing, core and podium.", twistTower),
    P("arch-brick", "Architecture: brick wall", "Every brick modelled in one mesh: running, stack or flemish bond.", brickWall),
    P("arch-breeze", "Architecture: breeze-block screen", "Square blocks with round or diamond openings, in one mesh.", breezeBlock),
    P("arch-pergola", "Architecture: pergola", "Posts, beams, slats and a bench on a plinth.", pergola),
    P("arch-compound", "Architecture: walled compound", "Perimeter wall, gate, house with veranda, gatehouse, water tank, trees.", compound),
    P("arch-village", "Environment: round-hut village", "Seeded huts with thatched cones, granary on stilts, central tree, post fence.", village),
    P("arch-city", "Architecture: city blocks", "Roads, pavements, seeded buildings, floor lines, lamps and trees.", cityBlock),
    P("env-terrain", "Environment: terrain", "Seeded height-field landscape as one mesh, with water.", terrain),
    P("int-dining", "Interior: dining set", "Table and chairs, rectangular or round.", diningSet),
    P("int-living", "Interior: living room set", "Sofa, armchair, coffee table, rug, lamp and TV unit.", livingSet),
    P("film-dolly", "Film: dolly track", "Straight or curved track with dolly; prints the camera position at each point of the move.", dollyTrack),
    P("film-lights", "Film: three-point light kit", "Key, fill and rim stands with bounce and flag; prints each stand's position.", lightKit),
    P("afr-mosque", "African architecture: Sahelian mud mosque", "Buttressed mud-brick hall, tapering towers with finials, rows of toron beams. A stylised study.", sahelianMosque),
    P("afr-stone", "African architecture: dry-stone enclosure", "Curved stone wall that thins as it rises, passage gap, conical tower, inner wall. Every block modelled.", stoneEnclosure),
    P("afr-courtyard", "African architecture: courtyard house", "Rooms round an open court with inward roofs, deep veranda on posts and a shallow pool.", courtyardHouse),
    P("env-market", "Environment: open-air market", "Seeded stalls with canopies or umbrellas, counters, crates and produce.", marketStalls),
    P("prop-pots", "Props: clay pots, calabash, mortar and pestle", "Lathe-turned vessels with real wall thickness, one mesh each.", clayPots),
    P("prop-drum", "Props: talking drum", "Hourglass pressure drum with skins, hoops, tension cords and beater.", talkingDrum),
    P("lookdev", "Look dev: stage and shader balls", "Floor, wall, sweep, plinths, rough, gloss and metal balls.", lookdevStage),
    P("scatter", "Environment: trees and rocks", "Seeded scatter of low-poly trees and rocks.", scatter),
    P("stairs", "Architecture: spiral staircase", "Steps, column and balusters around a centre.", stairs),
    P("facade", "Architecture: building facade", "Floors, bays, windows, sills, door, parapet.", facade)
  ];
  const isFigure = p => /^(Character|Cast|Stylized):/.test(p.name);
  window.PJ_SCRIPT_PRESETS = Object.freeze(HIDE_FIGURES ? ALL_PRESETS.filter(p => !isFigure(p)) : ALL_PRESETS);
})();
