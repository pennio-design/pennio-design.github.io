#!/usr/bin/env node
/* Fit the PJ Studio cast quad meshes (Tunde, Bola, Ada) to their image-to-3D scans and write
   pj-studio/pj-cast-fit.js, which the cast presets read.

     node scripts/cast-fit/fit.js Tunde=/path/tunde.obj Bola=/path/bola.obj Ada=/path/ada.obj

   The scans are not in the repo. Each must be a triangle OBJ, Y up, facing +Z (as Meshy exports).
   Steps per character:
   1. Build the quad mesh from its preset (the LOOK in the preset decides pose and proportions:
      apose and armLen were set to the scan's arm angle and length).
   2. Scale the scan to the character's height, feet on the floor, centred in X; match the torso's
      mean depth in Z.
   3. Every vertex not tagged as detail casts a ray along its normal, both ways, and takes the nearest
      scan hit within MAX_D whose face looks the same way. Detail vertices (eye, mouth, nostril and ear
      loops, fingers, the head under the hair on Bola and Ada) and vertices with no good hit take the
      offset of their surroundings (a harmonic fill), so the quad layout and the modelled features
      ride on the scan's shape instead of being flattened onto it.
   4. The offset field is smoothed, which also takes out the scan's facets.
   Offsets are stored per vertex in emit order, in tenths of a millimetre (int16), base64. */
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "../..");
const MAX_D = .09, SMOOTH = 3, FILL = 400, PASSES = 3, RELAX = 4;

function loadObj(file) {
  const V = [], T = [];
  fs.readFileSync(file, "utf8").split("\n").forEach(l => {
    if (l.startsWith("v ")) V.push(l.trim().split(/\s+/).slice(1, 4).map(Number));
    else if (l.startsWith("f ")) { const f = l.trim().split(/\s+/).slice(1).map(s => parseInt(s, 10) - 1); for (let i = 1; i < f.length - 1; i++) T.push([f[0], f[i], f[i + 1]]); }
  });
  return { V, T };
}
function buildCast(name) {
  global.window = global.window || {};
  delete require.cache[require.resolve(ROOT + "/pj-studio/pj-script-presets.js")];
  window.PJ_CAST_FIT = {};
  require(ROOT + "/pj-studio/pj-script-presets.js");
  const P = window.PJ_SCRIPT_PRESETS.find(p => p.id === "cast-" + name.toLowerCase());
  let body = null; const pj = { __fit: {}, createMesh(n, o) { if (/ body$/.test(n)) body = o; return "m"; }, setMaterial() {}, group() {} };
  new Function("pj", "console", P.code)(pj, { log() {}, warn() {} });
  const info = pj.__fit[name], V = [], Q = [];
  for (let i = 0; i < body.verts.length; i += 3) V.push([body.verts[i], body.verts[i + 1], body.verts[i + 2]]);
  for (let i = 0; i < body.faces.length;) { const k = body.faces[i]; Q.push(body.faces.slice(i + 1, i + 1 + k)); i += k + 1; }
  return { V, Q, tags: info.tags, sig: info.sig };
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a) || 1; return mul(a, 1 / l); };

function fit(name, scanFile) {
  const M = buildCast(name), S = loadObj(scanFile), n = M.V.length;
  const h = Math.max(...M.V.map(p => p[1]));
  // align the scan
  const ys = S.V.map(p => p[1]), y0 = Math.min(...ys), s = h / (Math.max(...ys) - y0);
  const xs = S.V.map(p => p[0]), xc = (Math.min(...xs) + Math.max(...xs)) / 2;
  let SV = S.V.map(p => [(p[0] - xc) * s, (p[1] - y0) * s, p[2] * s]);
  // depth: the middle of the torso's front-to-back extent, averaged over slices (vertex means lean towards dense areas)
  const torsoZ = P => { let t = 0, c = 0; for (let y = .5; y <= .76; y += .02) { const z = P.filter(p => Math.abs(p[1] - y * h) < .012 * h && Math.abs(p[0]) < .06 * h).map(p => p[2]); if (z.length > 1) { t += (Math.min(...z) + Math.max(...z)) / 2; c++; } } return t / c; };
  const dz = torsoZ(M.V) - torsoZ(SV); SV = SV.map(p => [p[0], p[1], p[2] + dz]);
  const tris = S.T.map(([a, b, c]) => { const A = SV[a], B = SV[b], C = SV[c]; return { A, e1: sub(B, A), e2: sub(C, A), n: norm(cross(sub(B, A), sub(C, A))), lo: [0, 1, 2].map(i => Math.min(A[i], B[i], C[i])), hi: [0, 1, 2].map(i => Math.max(A[i], B[i], C[i])) }; });
  // neighbours from the quads
  const NB = M.V.map(() => new Set());
  M.Q.forEach(f => f.forEach((i, k) => { NB[i].add(f[(k + 1) % 4]); NB[i].add(f[(k + 3) % 4]); }));
  const nb = NB.map(x => [...x]), avg = (F, i) => { let a = [0, 0, 0]; nb[i].forEach(j => { a = add(a, F[j]); }); return mul(a, 1 / nb[i].length); };
  const normals = P => { const VN = P.map(() => [0, 0, 0]); M.Q.forEach(f => { const Q = f.map(i => P[i]), fn = cross(sub(Q[2], Q[0]), sub(Q[3], Q[1])); f.forEach(i => { VN[i] = add(VN[i], fn); }); }); return VN.map(norm); };
  // the first surface met in each direction counts; a direction is used only if that surface faces the same way
  // (so a hip never skips past the scan's hip onto the outside of the arm hanging beside it)
  const ray = (O, D, maxD) => { let fw = null, bw = null;
    for (const t of tris) {
      if (O[0] + maxD < t.lo[0] || O[0] - maxD > t.hi[0] || O[1] + maxD < t.lo[1] || O[1] - maxD > t.hi[1] || O[2] + maxD < t.lo[2] || O[2] - maxD > t.hi[2]) continue;
      const pv = cross(D, t.e2), det = dot(t.e1, pv); if (Math.abs(det) < 1e-14) continue;
      const tv = sub(O, t.A), u = dot(tv, pv) / det; if (u < 0 || u > 1) continue;
      const qv = cross(tv, t.e1), v = dot(D, qv) / det; if (v < 0 || u + v > 1) continue;
      const d = dot(t.e2, qv) / det; if (Math.abs(d) > maxD) continue;
      const ok = dot(t.n, D) > .25;
      if (d >= 0) { if (!fw || d < fw.d) fw = { d, ok }; } else if (!bw || -d < -bw.d) bw = { d, ok };
    }
    const c = [fw, bw].filter(x => x && x.ok).sort((x, y) => Math.abs(x.d) - Math.abs(y.d));
    return c.length ? c[0].d : null; };
  // passes: snap what can be snapped, fill the rest from the surroundings, smooth, then repeat from the new shape
  let P = M.V.map(p => p.slice()), hits = 0, detail = 0;
  for (let pass = 0; pass < PASSES; pass++) {
    const N = normals(P), off = P.map(() => [0, 0, 0]), known = new Uint8Array(n), maxD = MAX_D * h * (pass ? .3 : 1);
    hits = 0; detail = 0;
    for (let i = 0; i < n; i++) {
      if (M.tags[i]) { detail++; continue; }
      const d = ray(P[i], N[i], maxD); if (d !== null) { off[i] = mul(N[i], d); known[i] = 1; hits++; }
    }
    for (let it = 0; it < FILL; it++) for (let i = 0; i < n; i++) if (!known[i]) off[i] = avg(off, i);
    for (let it = 0; it < SMOOTH; it++) { const o2 = off.map((o, i) => add(mul(o, .5), mul(avg(off, i), .5))); for (let i = 0; i < n; i++) off[i] = o2[i]; }
    P = P.map((p, i) => add(p, off[i]));
    // even out the quads along the surface (not the detail loops), without moving off it
    for (let it = 0; it < RELAX; it++) { const N2 = normals(P), P2 = P.map((p, i) => { if (M.tags[i]) return p; const dlt = sub(avg(P, i), p); return add(p, mul(sub(dlt, mul(N2[i], dot(dlt, N2[i]))), .4)); }); P = P2; }
  }
  const off = P.map((p, i) => sub(p, M.V[i]));
  // check: faces whose normal turns over
  let flips = 0; M.Q.forEach(f => { const P0 = f.map(i => M.V[i]), P1 = f.map(i => add(M.V[i], off[i])); if (dot(cross(sub(P0[2], P0[0]), sub(P0[3], P0[1])), cross(sub(P1[2], P1[0]), sub(P1[3], P1[1]))) < 0) flips++; });
  const q = new Int16Array(n * 3); off.forEach((o, i) => o.forEach((v, a) => { q[3 * i + a] = Math.max(-32767, Math.min(32767, Math.round(v * 1e4))); }));
  const mags = off.map(o => Math.hypot(...o)).sort((a, b) => a - b);
  console.error(name + ": " + n + " vertices, " + hits + " snapped, " + detail + " detail, " + (n - hits - detail) + " filled; offset median " + (mags[n >> 1] * 1000).toFixed(1) + " mm, max " + (mags[n - 1] * 1000).toFixed(1) + " mm; turned faces " + flips);
  return { sig: M.sig, n, d: Buffer.from(q.buffer).toString("base64") };
}

const out = {};
process.argv.slice(2).forEach(a => { const [name, file] = a.split("="); out[name] = fit(name, file); });
const js = "/* Scan fits for the PJ Studio cast presets, made by scripts/cast-fit/fit.js. Do not edit by hand. */\nwindow.PJ_CAST_FIT = " + JSON.stringify(out) + ";\n";
fs.writeFileSync(ROOT + "/pj-studio/pj-cast-fit.js", js);
console.error("wrote pj-studio/pj-cast-fit.js (" + js.length + " bytes)");
