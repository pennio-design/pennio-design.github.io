/* Run: node scripts/pj-health/test.js . Builds small meshes with known faults and checks that each is found and fixed. */
const H = require('../../pj-studio/pj-health.js');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
function cube() { const P = new Float32Array([-1,-1,-1, 1,-1,-1, 1,1,-1, -1,1,-1, -1,-1,1, 1,-1,1, 1,1,1, -1,1,1]);
  const I = new Uint32Array([0,2,1, 0,3,2, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 2,3,7, 2,7,6, 1,2,6, 1,6,5, 3,0,4, 3,4,7]); return { P, I }; }
const get = (r, id) => (r.issues.find(x => x.id === id) || { count: 0 }).count;
{ const { P, I } = cube(); const r = H.analyze(P, I); ok(r.watertight && r.errors === 0 && r.issues.length === 0 && r.pieces === 1, 'clean cube: no issues, watertight, one piece'); }
{ const { P, I } = cube(); const J = I.slice(0, 33); const r = H.analyze(P, J); ok(r.watertight === false && get(r, 'holes') === 3, 'cube minus one face: open edges found (' + get(r, 'holes') + ')'); }
{ const { P, I } = cube(); I.set([0,1,2], 0); const r = H.analyze(P, I); ok(get(r, 'flipped') > 0, 'one reversed face: flipped found (' + get(r, 'flipped') + ')');
  const f = H.fix('winding', P, I); const r2 = H.analyze(f.pos, f.index); ok(r2.errors === 0 && r2.watertight, 'winding fix clears it'); }
{ const { P, I } = cube(); const J = new Uint32Array(I.length); for (let i = 0; i < I.length; i += 3) { J[i] = I[i]; J[i + 1] = I[i + 2]; J[i + 2] = I[i + 1]; }
  const r = H.analyze(P, J); ok(get(r, 'inverted') === 1, 'inside-out cube: inverted found'); const f = H.fix('winding', P, J); const r2 = H.analyze(f.pos, f.index); ok(get(r2, 'inverted') === 0 && r2.errors === 0, 'winding fix turns it outside'); }
{ const { P, I } = cube(); const P2 = new Float32Array(P.length + 3); P2.set(P); P2.set([5, 5, 5], P.length); const r = H.analyze(P2, I); ok(get(r, 'loose') === 1, 'unused point found');
  const f = H.fix('loose', P2, I); ok(f.pos.length === 24, 'loose fix removes it'); }
{ const { P, I } = cube(); const J = new Uint32Array(I.length + 3); J.set(I); J.set([0, 0, 1], I.length); const r = H.analyze(P, J); ok(get(r, 'degenerate') === 1, 'zero-area triangle found'); const f = H.fix('degenerate', P, J); ok(f.index.length === 36, 'degenerate fix drops it'); }
{ const { P, I } = cube(); const P2 = new Float32Array(P.length + 3); P2.set(P); P2.set([0, 0, 2], P.length); const J = new Uint32Array(I.length + 3); J.set(I); J.set([0, 1, 8], I.length); const r = H.analyze(P2, J); ok(get(r, 'nonmanifold') >= 1, 'fin on an edge: non-manifold found (' + get(r, 'nonmanifold') + ')'); }
{ const { P, I } = cube(); const P2 = new Float32Array(P.length * 2), J = new Uint32Array(I.length * 2); P2.set(P); for (let i = 0; i < P.length; i++) P2[P.length + i] = P[i] + (i % 3 === 0 ? 5 : 0); J.set(I); for (let i = 0; i < I.length; i++) J[I.length + i] = I[i] + 8; const r = H.analyze(P2, J); ok(r.pieces === 2, 'two cubes: two pieces'); }
{ const { P, I } = cube(); const N = new Float32Array(I.length * 3); for (let i = 0; i < I.length; i++) { N[3*i] = P[3*I[i]]; N[3*i+1] = P[3*I[i]+1]; N[3*i+2] = P[3*I[i]+2]; }
  const r = H.analyze(N, null); ok(get(r, 'split') === 36 - 8 && r.watertight, 'non-indexed cube: 28 repeated points are information, still watertight'); const f = H.fix('weld', N, null); ok(f.pos.length === 24 && f.index.length === 36, 'weld gives 8 points, 12 triangles'); }
{ const n = 600, P = new Float32Array(3 * (n + 1) * (n + 1)), I = new Uint32Array(6 * n * n); let k = 0; for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) { P[k++] = x; P[k++] = y; P[k++] = Math.sin(x * .1) } k = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = y * (n + 1) + x; I[k++] = a; I[k++] = a + 1; I[k++] = a + n + 1; I[k++] = a + 1; I[k++] = a + n + 2; I[k++] = a + n + 1; }
  const t0 = Date.now(); const r = H.analyze(P, I); ok(r.refused === true, '720k triangles refused with a reason'); }
{ const n = 300, P = new Float32Array(3 * (n + 1) * (n + 1)), I = new Uint32Array(6 * n * n); let k = 0; for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) { P[k++] = x; P[k++] = y; P[k++] = 0 } k = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = y * (n + 1) + x; I[k++] = a; I[k++] = a + 1; I[k++] = a + n + 1; I[k++] = a + 1; I[k++] = a + n + 2; I[k++] = a + n + 1; }
  const t0 = Date.now(); const r = H.analyze(P, I); const ms = Date.now() - t0; ok(!r.refused && ms < 1500, '180k triangles checked in ' + ms + ' ms (desktop Node, no throttle)'); }
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
