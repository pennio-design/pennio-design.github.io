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
    var groups_;
    function keep(g, id) { groups_ = groups_ || Object.create(null); (groups_[g] = groups_[g] || []).push(id); return id; }
    /* Ellipsoid from a to b: its long axis follows the line. w = half width,
       t = half thickness (toward hint), k scales the length (1 = ends touch a and b). */
    function seg(name, g, a, b, w, t, hint, k) {
      const d = sub(b, a), L = len(d) / 2 * (k || 1);
      return keep(g, pj.createSphere(name, { radius: [w, L, t], pos: lerp(a, b, 0.5), rot: orient(d, hint || [0, 0, 1]) }));
    }
    /* Tapered form from a to b. rings: [t (0 at a, 1 at b), rx, rz, xOff, zOff];
       rz and zOff point toward hint, rx and xOff across it. s = 1 or -1 mirrors xOff. */
    function form(name, g, a, b, rings, hint, opts, s) {
      const d = sub(b, a), L = len(d), o = opts || {};
      return keep(g, pj.createForm(name, { pos: a, rot: orient(d, hint || [0, 0, 1]), power: o.power || 2, caps: o.caps == null ? [1, 1] : o.caps,
        rings: rings.map(r => [r[0] * L, r[1], r[2], (r[3] || 0) * (s || 1), r[4] || 0]) }));
    }
    function blob(name, g, c, r, rot) { return keep(g, pj.createSphere(name, { radius: r, pos: c, rot: rot || [0, 0, 0] })); }
    function box(name, g, c, size, rot) { return keep(g, pj.createBox(name, { size, pos: c, rot: rot || [0, 0, 0] })); }
    function cyl(name, g, a, b, r0, r1, hint) {
      const d = sub(b, a);
      return keep(g, pj.createCylinder(name, { rBottom: r0, rTop: r1 == null ? r0 : r1, height: len(d), pos: lerp(a, b, 0.5), rot: orient(d, hint || [0, 0, 1]) }));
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

  window.PJ_SCRIPT_PRESETS = Object.freeze([
    P("blockout", "Character: primary forms blockout", "The big masses blocked first: tapered forms with clean joint breaks, five fingers and five toes. Male or female.", mannequin),
    P("anatomy", "Character: muscle map", "Male, 8 heads, A-pose. Muscles laid along their fibres, coloured by group.", anatomy),

    P("head", "Character: head planes", "Cranium, brow, sockets, cheekbones, nose wedge, jaw and ears.", headPlanes),
    P("hand", "Character: hand blockout", "Palm, three phalanges per finger, knuckles, thumb.", handBlockout),
    P("lookdev", "Look dev: stage and shader balls", "Floor, wall, sweep, plinths, rough, gloss and metal balls.", lookdevStage),
    P("scatter", "Environment: trees and rocks", "Seeded scatter of low-poly trees and rocks.", scatter),
    P("stairs", "Architecture: spiral staircase", "Steps, column and balusters around a centre.", stairs),
    P("facade", "Architecture: building facade", "Floors, bays, windows, sills, door, parapet.", facade)
  ]);
})();
